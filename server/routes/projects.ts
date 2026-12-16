// A person's projects: create (blank or from a template), list, open, save, duplicate, delete.
// Saving is optimistic: the browser says which revision it started from, and a save from an
// out-of-date tab is refused instead of silently overwriting newer work.

import { z } from 'zod';
import { COLLECTION_BY_ID } from '../../shared/collections.ts';
import { OCCASION_BY_ID } from '../../shared/occasions.ts';
import { blankDoc, LIMITS } from '../../shared/scene.ts';
import { formatSize } from '../../shared/formats.ts';
import type { FormatId, Mode, OccasionId, ProjectDoc } from '../../shared/types.ts';
import { A } from '../app-types.ts';
import { audit } from '../audit.ts';
import { entitledCollections } from '../entitlements.ts';
import type { Ctx, Router } from '../http.ts';
import { E } from '../http.ts';
import { MAX_DOC_BYTES, parseDoc } from '../schema.ts';
import { newId } from '../security.ts';
import { needsOf } from '../snapshot.ts';

export const MAX_PROJECTS = 100;

interface ProjectRow {
  id: string;
  owner_id: string;
  title: string;
  occasion: string;
  mode: string;
  doc: string;
  rev: number;
  template_id: string | null;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
}

const summary = (r: ProjectRow) => ({ id: r.id, title: r.title, occasion: r.occasion, mode: r.mode, rev: r.rev, templateId: r.template_id, createdAt: r.created_at, updatedAt: r.updated_at });

function loadOwned(ctx: Ctx, id: string): ProjectRow {
  const r = ctx.db.get<ProjectRow>('SELECT * FROM projects WHERE id = ? AND owner_id = ? AND deleted_at IS NULL', id, ctx.principal!.id);
  if (!r) throw E.notFound('That project does not exist.');
  return r;
}

function countProjects(ctx: Ctx): number {
  return ctx.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM projects WHERE owner_id = ? AND deleted_at IS NULL', ctx.principal!.id)?.n ?? 0;
}

export function installProjects(router: Router): void {
  router.get('/api/projects', (ctx) => {
    const rows = ctx.db.all<ProjectRow>('SELECT id, owner_id, title, occasion, mode, rev, template_id, created_at, updated_at, deleted_at, \'\' AS doc FROM projects WHERE owner_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC', ctx.principal!.id);
    const pubs = ctx.db.all<{ project_id: string; public_id: string; status: string; expires_at: number | null }>("SELECT project_id, public_id, status, expires_at FROM publications WHERE owner_id = ? AND status <> 'revoked'", ctx.principal!.id);
    const byProject = new Map(pubs.map((p) => [p.project_id, p]));
    return {
      limit: MAX_PROJECTS,
      projects: rows.map((r) => {
        const p = byProject.get(r.id);
        const live = p && p.status === 'active' && (p.expires_at === null || p.expires_at > Date.now());
        return { ...summary(r), shared: !!live };
      }),
    };
  }, { auth: 'session' });

  router.post(
    '/api/projects',
    async (ctx) => {
      const body = await ctx.json(
        z.object({
          title: z.string().trim().max(LIMITS.MAX_TITLE_CHARS).optional(),
          occasion: z.string().optional(),
          mode: z.enum(['card', 'letter', 'scrapbook']).optional(),
          format: z.enum(['square', 'portrait', 'landscape', 'story']).optional(),
          templateId: z.string().max(60).optional(),
        }),
      );
      if (countProjects(ctx) >= MAX_PROJECTS) throw E.conflict(`You have ${MAX_PROJECTS} projects. Delete one you no longer need to start another.`);
      const content = A(ctx).content;
      let doc: ProjectDoc;
      let templateId: string | null = null;
      if (body.templateId) {
        const t = content.templates.get(body.templateId);
        if (!t) throw E.notFound('That template does not exist.');
        if (t.tier === 'premium' && !(t.collection && entitledCollections(ctx.db, ctx.principal!.id, ctx.cfg.allFree).has(t.collection))) {
          throw E.payment(`${COLLECTION_BY_ID[t.collection ?? '']?.name ?? 'This template'} is a premium collection. Add it from the shop to use it.`, { collection: t.collection, templateId: t.id });
        }
        doc = structuredClone(t.doc);
        doc.templateId = t.id;
        templateId = t.id;
        if (body.occasion && body.occasion in OCCASION_BY_ID) doc.occasion = body.occasion as OccasionId;
        else if (!(doc.occasion in OCCASION_BY_ID)) doc.occasion = t.occasions[0] ?? 'just-because';
      } else {
        const occasion = (body.occasion && body.occasion in OCCASION_BY_ID ? body.occasion : 'just-because') as OccasionId;
        doc = blankDoc({ occasion, ...(body.mode ? { mode: body.mode as Mode } : {}), ...(body.format ? { format: body.format as FormatId } : {}) });
      }
      if (body.title) doc.title = body.title;
      if (body.format && body.templateId === undefined) {
        const s = formatSize(body.format);
        doc.format = body.format;
        doc.width = s.w;
        doc.height = s.h;
      }
      const { doc: valid, json } = parseDoc(doc);
      const id = newId('prj', 12);
      const now = Date.now();
      ctx.db.run('INSERT INTO projects (id, owner_id, title, occasion, mode, doc, rev, template_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)', id, ctx.principal!.id, valid.title, valid.occasion, valid.mode, json, templateId, now, now);
      return { ...summary(ctx.db.get<ProjectRow>('SELECT * FROM projects WHERE id = ?', id)!), doc: valid };
    },
    { auth: 'session', rate: { name: 'project-create', windowMs: 600_000, max: 40, by: 'principal' } },
  );

  router.get('/api/projects/:id', (ctx) => {
    const r = loadOwned(ctx, ctx.params.id as string);
    const content = A(ctx).content;
    const doc = JSON.parse(r.doc) as ProjectDoc;
    // premium content the person does not own is reported, so the studio can explain it
    const owned = entitledCollections(ctx.db, ctx.principal!.id, ctx.cfg.allFree);
    const lacking = [...needsOf(content, doc).collections].filter((c) => !owned.has(c));
    return { ...summary(r), doc, lockedCollections: lacking.map((id) => ({ id, name: COLLECTION_BY_ID[id]?.name ?? id })) };
  }, { auth: 'session' });

  router.put(
    '/api/projects/:id',
    async (ctx) => {
      const body = await ctx.json(z.object({ rev: z.number().int().min(1), doc: z.unknown() }), MAX_DOC_BYTES + 100_000);
      const r = loadOwned(ctx, ctx.params.id as string);
      if (body.rev !== r.rev) throw E.conflict('This project was changed in another tab or on another device. Reload to see the latest version.', { currentRev: r.rev });
      let parsed;
      try {
        parsed = parseDoc(body.doc);
      } catch (err) {
        const e = err as Error;
        if (e.name === 'DocTooLarge') throw E.tooLarge(e.message);
        throw E.badRequest(e.message);
      }
      const missing = needsOf(A(ctx).content, parsed.doc).missing;
      if (missing.length) throw E.badRequest(`This project uses an illustration that does not exist (${missing[0]}).`, { assetId: missing[0] });
      const now = Date.now();
      const res = ctx.db.run('UPDATE projects SET doc = ?, title = ?, occasion = ?, mode = ?, rev = rev + 1, updated_at = ? WHERE id = ? AND rev = ?', parsed.json, parsed.doc.title || 'Untitled', parsed.doc.occasion, parsed.doc.mode, now, r.id, r.rev);
      if (res.changes !== 1) throw E.conflict('This project was changed in another tab or on another device. Reload to see the latest version.');
      return { rev: r.rev + 1, updatedAt: now };
    },
    { auth: 'session', maxBody: MAX_DOC_BYTES + 100_000, rate: { name: 'project-save', windowMs: 60_000, max: 120, by: 'principal' } },
  );

  router.post('/api/projects/:id/duplicate', (ctx) => {
    const r = loadOwned(ctx, ctx.params.id as string);
    if (countProjects(ctx) >= MAX_PROJECTS) throw E.conflict(`You have ${MAX_PROJECTS} projects. Delete one you no longer need to start another.`);
    const doc = JSON.parse(r.doc) as ProjectDoc;
    doc.title = `${doc.title} copy`.slice(0, LIMITS.MAX_TITLE_CHARS);
    const id = newId('prj', 12);
    const now = Date.now();
    ctx.db.run('INSERT INTO projects (id, owner_id, title, occasion, mode, doc, rev, template_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)', id, ctx.principal!.id, doc.title, doc.occasion, doc.mode, JSON.stringify(doc), r.template_id, now, now);
    return summary(ctx.db.get<ProjectRow>('SELECT * FROM projects WHERE id = ?', id)!);
  }, { auth: 'session', rate: { name: 'project-create', windowMs: 600_000, max: 40, by: 'principal' } });

  router.del('/api/projects/:id', (ctx) => {
    const r = loadOwned(ctx, ctx.params.id as string);
    const now = Date.now();
    ctx.db.tx(() => {
      // a deleted project must not stay reachable through an old link
      ctx.db.run("UPDATE publications SET status = 'revoked', revoked_at = ?, revoked_by = ?, revoked_reason = 'project deleted' WHERE project_id = ? AND status <> 'revoked'", now, ctx.principal!.id, r.id);
      ctx.db.run('UPDATE projects SET deleted_at = ? WHERE id = ?', now, r.id);
    });
    const render = A(ctx).render;
    for (const job of render.list(r.id, ctx.principal!.id)) render.remove(job.id, ctx.principal!.id);
    audit(ctx.db, ctx.cfg.secret, ctx, { action: 'project.deleted', targetType: 'project', targetId: r.id });
    return { ok: true };
  }, { auth: 'session' });
}
