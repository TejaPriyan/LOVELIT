// Assembles the application: database, content, services, routes and static files.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Server } from 'node:http';
import type { Config } from './config.ts';
import { ROOT } from './config.ts';
import { openDatabase } from './db.ts';
import { loadContent } from './content.ts';
import { makeLogger, resolveUnder, Router, sendFile, startServer, type Ctx } from './http.ts';
import { RateLimiter } from './security.ts';
import { createPaymentService } from './payments/service.ts';
import { createRenderService } from './render/service.ts';
import { installAuth } from './auth.ts';
import { installCatalog } from './routes/catalog.ts';
import { installProjects } from './routes/projects.ts';
import { installMedia } from './routes/media.ts';
import { installVoice } from './routes/voice.ts';
import { installPublications, effectiveStatus } from './routes/publications.ts';
import { installShop } from './routes/shop.ts';
import { installRender } from './routes/render.ts';
import { installAdmin } from './routes/admin.ts';
import { seedProducts } from './seed.ts';
import { purgeAbandonedGuests } from './retention.ts';
import type { AppT } from './app-types.ts';

export interface RunningApp {
  app: AppT;
  router: Router;
  server: Server | null;
  /** the port actually bound (useful when PORT=0) */
  port: number;
  close(): Promise<void>;
}

const escAttr = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

const MISSING_BUILD = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>LOVELIT</title></head><body style="font-family:system-ui;padding:2rem"><h1>LOVELIT</h1><p>The web app has not been built yet. Run <code>npm run build</code> and reload.</p></body></html>';

/** The built single-page shell, with optional per-page head tags (social previews, robots). */
function shell(head: string, title?: string): string {
  const file = join(ROOT, 'dist', 'index.html');
  let html = existsSync(file) ? readFileSync(file, 'utf8') : MISSING_BUILD;
  if (title) html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${escAttr(title)}</title>`);
  if (!head) return html;
  // a page with its own head tags replaces the site-wide description and social preview, so a
  // crawler never finds two answers (and the generic one first)
  html = html.replace(/<meta (?:property="og:[^"]*"|name="description")[^>]*>\n?/g, '');
  return html.replace('</head>', `${head}\n</head>`);
}

export async function createApp(cfg: Config, opts: { listen?: boolean } = {}): Promise<RunningApp> {
  const log = makeLogger(cfg.logLevel);
  const db = openDatabase(cfg);
  seedProducts(db);
  const content = loadContent(cfg);
  const payments = createPaymentService({ cfg, db });
  const render = createRenderService({ cfg, db, log });
  const limiter = new RateLimiter();
  const app: AppT = { cfg, db, log, limiter, content, payments, render };
  const router = new Router(app);

  installAuth(router);
  installCatalog(router);
  installProjects(router);
  installMedia(router);
  installVoice(router);
  installPublications(router);
  installRender(router);
  installShop(router);
  installAdmin(router);

  // ---- public wish page: the shell carries the social preview tags for this specific wish --------
  router.get('/w/:publicId', async (ctx: Ctx) => {
    const id = ctx.params.publicId as string;
    const row = /^[A-Za-z0-9_-]{16,64}$/.test(id)
      ? db.get<{ title: string; description: string; status: 'active' | 'unpublished' | 'revoked' | 'expired'; expires_at: number | null; preview_file: string | null }>('SELECT title, description, status, expires_at, preview_file FROM publications WHERE public_id = ?', id)
      : undefined;
    const active = row && effectiveStatus(row) === 'active';
    const robots = '<meta name="robots" content="noindex, nofollow, noarchive">';
    let head = robots;
    let title = 'A wish for you - LOVELIT';
    if (row && active) {
      const url = `${cfg.baseUrl}/w/${id}`;
      const desc = row.description || 'Someone made this for you. Open it to see.';
      title = `${row.title || 'A wish for you'} - LOVELIT`;
      head += `
<meta property="og:type" content="website"><meta property="og:site_name" content="LOVELIT">
<meta property="og:title" content="${escAttr(row.title || 'A wish for you')}"><meta property="og:description" content="${escAttr(desc)}">
<meta property="og:url" content="${escAttr(url)}"><meta property="og:image" content="${escAttr(`${url}/preview.jpg`)}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${escAttr(row.title || 'A wish for you')}">
<meta name="twitter:description" content="${escAttr(desc)}"><meta name="twitter:image" content="${escAttr(`${url}/preview.jpg`)}">
<meta name="description" content="${escAttr(desc)}">`;
    }
    const html = shell(head, title);
    // a wish that is gone answers 410 (not 404), with the same shell so the page can explain kindly
    await ctx.html(row && !active ? 410 : row ? 200 : 404, html, { 'X-Robots-Tag': 'noindex, nofollow, noarchive', 'Cache-Control': 'no-cache' });
  });

  // ---- static files and the single-page app ------------------------------------------------------
  router.fallback = async (ctx: Ctx): Promise<boolean> => {
    const path = ctx.url.pathname;
    if (path.startsWith('/api/') || path.startsWith('/m/') || path.startsWith('/v/')) return false;
    const hasExt = /\.[A-Za-z0-9]{1,12}$/.test(path);
    if (path !== '/') {
      for (const [root, cache] of [
        [join(ROOT, 'dist'), /^\/assets\//.test(path) ? 'public, max-age=31536000, immutable' : 'public, max-age=300'],
        [cfg.publicDir, 'public, max-age=86400'],
      ] as const) {
        const file = resolveUnder(root, path);
        // a path that climbs out of the folder, names a hidden file or is not valid text is never the app
        if (!file) return false;
        if (await sendFile(ctx, file, { cache })) return true;
      }
    }
    if (hasExt) return false; // a missing file is a 404, not the app
    // the video renderer's page carries a one-time key in its address: never index it or pass it on
    const rendererPage: Record<string, string> = path.startsWith('/render/')
      ? { 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' }
      : path.startsWith('/sign/')
        ? { 'X-Robots-Tag': 'noindex, nofollow, noarchive' }
        : {};
    await ctx.html(200, shell(path.startsWith('/sign/') ? '<meta name="robots" content="noindex, nofollow, noarchive">' : ''), { 'Cache-Control': 'no-cache', ...rendererPage });
    return true;
  };

  let server: Server | null = null;
  let port = cfg.port;
  if (opts.listen !== false) {
    server = await startServer(router, cfg);
    const addr = server.address();
    if (addr && typeof addr === 'object') port = addr.port;
    // the headless browser that draws video frames reaches this server over the loopback address
    const loop = cfg.host === '0.0.0.0' || cfg.host === '' ? '127.0.0.1' : cfg.host === '::' ? '[::1]' : cfg.host.includes(':') ? `[${cfg.host}]` : cfg.host;
    render.attach(`http://${loop}:${port}`);
  }

  // ---- housekeeping -------------------------------------------------------------------------------------
  const sweep = () => {
    try {
      const now = Date.now();
      db.run('DELETE FROM sessions WHERE expires_at < ?', now);
      db.run("UPDATE publications SET status = 'expired' WHERE status = 'active' AND expires_at IS NOT NULL AND expires_at <= ?", now);
      // work that no session can reach any more is erased after a grace period (server/retention.ts)
      const purged = purgeAbandonedGuests(app, now);
      if (purged.erased > 0) log.info(`erased the work of ${purged.erased} abandoned guest${purged.erased === 1 ? '' : 's'}`);
      db.checkpoint();
    } catch (err) {
      log.error('housekeeping failed', err);
    }
  };
  sweep();
  const timer = setInterval(sweep, 10 * 60_000);
  timer.unref();

  await render.ready;

  return {
    app,
    router,
    server,
    port,
    async close() {
      clearInterval(timer);
      await render.shutdown();
      if (server) {
        await new Promise<void>((resolve) => {
          server!.close(() => resolve());
          server!.closeAllConnections();
        });
      }
      db.checkpoint();
      db.close();
    },
  };
}
