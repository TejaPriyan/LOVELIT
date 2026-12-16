// Public catalogue, asset delivery (entitlement-checked) and templates.

import { z } from 'zod';
import { COLLECTION_BY_ID } from '../../shared/collections.ts';
import type { AssetFull } from '../../shared/types.ts';
import { A } from '../app-types.ts';
import { ALL_COLLECTION_IDS, entitledCollections } from '../entitlements.ts';
import type { Ctx, Router } from '../http.ts';
import { E } from '../http.ts';
import { sha256hex } from '../security.ts';

function entitlementsOf(ctx: Ctx): Set<string> {
  if (ctx.cfg.allFree) return new Set(ALL_COLLECTION_IDS);
  return ctx.principal ? entitledCollections(ctx.db, ctx.principal.id) : new Set();
}

const canUse = (a: AssetFull, owned: Set<string>) => a.tier === 'free' || (a.collection !== null && owned.has(a.collection));

/** The asset if this person may use it; throws 402 for locked premium content. */
function assetFor(ctx: Ctx, id: string, owned: Set<string>): AssetFull {
  const a = A(ctx).content.assets.get(id);
  if (!a) throw E.notFound('That illustration does not exist.');
  if (!canUse(a, owned)) {
    const c = a.collection ? COLLECTION_BY_ID[a.collection] : undefined;
    throw E.payment(`${c?.name ?? 'This pack'} is a premium collection. Add it from the shop to use it.`, { collection: a.collection ?? null, assetId: id });
  }
  return a;
}

export function installCatalog(router: Router): void {
  router.get('/api/health', (ctx) => {
    try {
      const row = ctx.db.get<{ ok: number }>('SELECT 1 AS ok');
      if (row?.ok !== 1) throw new Error('db');
    } catch {
      throw E.unavailable('Database check failed.');
    }
    return { ok: true, db: 'ok', time: Date.now(), environment: ctx.cfg.isProd ? 'production' : 'development' };
  });

  router.get('/api/catalog', async (ctx) => {
    const app = A(ctx);
    const etag = `"${sha256hex(app.content.catalogJson).slice(0, 20)}"`;
    if (ctx.header('if-none-match') === etag) {
      ctx.res.writeHead(304, { ETag: etag });
      ctx.res.end();
      return;
    }
    await ctx.send(200, app.content.catalogJson, 'application/json; charset=utf-8', { ETag: etag, 'Cache-Control': 'public, max-age=300' });
  });

  router.get('/api/assets-batch', async (ctx) => {
    const rawIds = (ctx.query('ids') ?? '').trim();
    const unique = [...new Set(rawIds.split(',').map((s) => s.trim()).filter(Boolean))];
    if (unique.length > 40) throw E.badRequest('Request at most 40 illustrations at a time.');
    const owned = entitlementsOf(ctx);
    const content = A(ctx).content;
    const assets: Record<string, AssetFull> = {};
    let allPublic = true;
    for (const id of unique) {
      if (!/^[a-z0-9.-]{1,60}$/.test(id)) continue;
      const a = content.assets.get(id);
      if (!a) continue;
      if (a.tier !== 'free') allPublic = false;
      if (canUse(a, owned)) assets[id] = a;
    }
    const body = JSON.stringify({ assets });
    const etag = `"${sha256hex(body).slice(0, 20)}"`;
    const cache = allPublic ? 'public, max-age=86400' : 'private, max-age=600';
    if (ctx.header('if-none-match') === etag) {
      ctx.res.writeHead(304, { ETag: etag, 'Cache-Control': cache });
      ctx.res.end();
      return;
    }
    await ctx.send(200, body, 'application/json; charset=utf-8', { ETag: etag, 'Cache-Control': cache });
  });

  router.get('/api/assets/:id', async (ctx) => {
    const a = assetFor(ctx, ctx.params.id as string, entitlementsOf(ctx));
    const body = JSON.stringify(a);
    const etag = `"${sha256hex(body).slice(0, 20)}"`;
    const cache = a.tier === 'free' ? 'public, max-age=86400' : 'private, max-age=600';
    if (ctx.header('if-none-match') === etag) {
      ctx.res.writeHead(304, { ETag: etag, 'Cache-Control': cache });
      ctx.res.end();
      return;
    }
    await ctx.send(200, body, 'application/json; charset=utf-8', { ETag: etag, 'Cache-Control': cache });
  });

  // Several drawings in one request, for example everything a project uses. Pieces the person may
  // not use are listed under `locked` (never sent), and unknown ids under `missing`.
  router.post('/api/assets/bundle', async (ctx) => {
    const body = await ctx.json(z.object({ ids: z.array(z.string().regex(/^[a-z0-9.-]{1,60}$/)).min(1).max(120) }));
    const owned = entitlementsOf(ctx);
    const content = A(ctx).content;
    const assets: Record<string, AssetFull> = {};
    const locked: { id: string; collection: string | null }[] = [];
    const missing: string[] = [];
    for (const id of new Set(body.ids)) {
      const a = content.assets.get(id);
      if (!a) missing.push(id);
      else if (canUse(a, owned)) assets[id] = a;
      else locked.push({ id, collection: a.collection });
    }
    return { assets, locked, missing };
  }, { auth: 'session' });

  // A template's full document. Premium templates need the matching purchase.
  router.get('/api/templates/:id', (ctx) => {
    const t = A(ctx).content.templates.get(ctx.params.id as string);
    if (!t) throw E.notFound('That template does not exist.');
    if (t.tier === 'premium' && !(t.collection && entitlementsOf(ctx).has(t.collection))) {
      const c = t.collection ? COLLECTION_BY_ID[t.collection] : undefined;
      throw E.payment(`${c?.name ?? 'This template'} is a premium collection. Add it from the shop to use it.`, { collection: t.collection ?? null, templateId: t.id });
    }
    return t;
  });
}
