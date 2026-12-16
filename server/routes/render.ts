// Video export: ask for a video of a project, watch it being made, download it, remove it.
// The last two routes are for the headless browser that draws the frames. They have no session:
// each job carries a one-time key that works only while that job runs.

import { join } from 'node:path';
import { z } from 'zod';
import type { ProjectDoc } from '../../shared/types.ts';
import { A } from '../app-types.ts';
import type { Ctx, Router } from '../http.ts';
import { E, sendFile } from '../http.ts';
import { buildSnapshot } from '../snapshot.ts';

function ownedProject(ctx: Ctx, id: string): ProjectDoc {
  const r = ctx.db.get<{ doc: string }>('SELECT doc FROM projects WHERE id = ? AND owner_id = ? AND deleted_at IS NULL', id, ctx.principal!.id);
  if (!r) throw E.notFound('That project does not exist.');
  return JSON.parse(r.doc) as ProjectDoc;
}

export function installRender(router: Router): void {
  router.post(
    '/api/projects/:id/render',
    async (ctx) => {
      const body = await ctx.json(z.object({ quality: z.enum(['standard', 'high']).optional() }));
      const app = A(ctx);
      const doc = ownedProject(ctx, ctx.params.id as string);
      // what this server can do comes first, so the message is about the server and not the wish
      const cap = app.render.capability();
      if (!cap.available) throw E.unavailable(cap.reason ?? 'Video export is not available on this server.');
      const { snapshot } = buildSnapshot(ctx.db, app.content, ctx.principal!.id, doc, ctx.cfg.allFree);
      return app.render.enqueue({ ownerId: ctx.principal!.id, projectId: ctx.params.id as string, quality: body.quality ?? 'standard', wish: snapshot });
    },
    { auth: 'session', rate: { name: 'render', windowMs: 600_000, max: 10, by: 'principal' } },
  );

  router.get(
    '/api/projects/:id/renders',
    (ctx) => {
      ownedProject(ctx, ctx.params.id as string);
      return { capability: A(ctx).render.capability(), jobs: A(ctx).render.list(ctx.params.id as string, ctx.principal!.id) };
    },
    { auth: 'session' },
  );

  router.get(
    '/api/render/:id',
    (ctx) => {
      const job = A(ctx).render.get(ctx.params.id as string, ctx.principal!.id);
      if (!job) throw E.notFound('That video does not exist.');
      return job;
    },
    { auth: 'session' },
  );

  router.del(
    '/api/render/:id',
    (ctx) => {
      if (!A(ctx).render.remove(ctx.params.id as string, ctx.principal!.id)) throw E.notFound('That video does not exist.');
      return { ok: true };
    },
    { auth: 'session' },
  );

  router.get(
    '/api/render/:id/file',
    async (ctx) => {
      const f = A(ctx).render.fileFor(ctx.params.id as string, ctx.principal!.id);
      if (!f) throw E.notFound('That video is not ready, or it was removed from the server.');
      if (!(await sendFile(ctx, f.path, { type: 'video/mp4', cache: 'private, no-store', download: f.name }))) throw E.notFound('That video was removed from the server.');
    },
    { auth: 'session' },
  );

  // ---- for the headless browser ------------------------------------------------------------------------------
  router.get('/api/render-feed/:id', (ctx) => {
    const feed = A(ctx).render.feed(ctx.params.id as string, ctx.query('t') ?? '');
    if (!feed) throw E.notFound('Nothing to draw.');
    return feed;
  });

  router.get('/api/render-feed/:id/media/:mediaId', async (ctx) => {
    const allowed = A(ctx).render.feedAllowsMedia(ctx.params.id as string, ctx.query('t') ?? '', ctx.params.mediaId as string);
    if (!allowed) throw E.notFound('Nothing to draw.');
    const m = ctx.db.get<{ file: string }>('SELECT file FROM media WHERE id = ? AND owner_id = ? AND deleted_at IS NULL', ctx.params.mediaId as string, allowed.ownerId);
    if (!m || !(await sendFile(ctx, join(ctx.cfg.mediaDir, m.file), { cache: 'no-store', type: 'image/webp' }))) throw E.notFound('That picture is missing.');
  });
}
