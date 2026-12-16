// Picture uploads. Every upload is decoded and re-encoded (WebP, orientation applied, metadata
// stripped, size capped), so the stored file is never the bytes the client sent: embedded
// scripts, odd containers and GPS tags do not survive. SVG is not accepted.
// Pictures are private to their owner until a publication that uses them is active.

import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { audit } from '../audit.ts';
import type { Ctx, Router } from '../http.ts';
import { E, sendFile } from '../http.ts';
import { newId, sha256hex } from '../security.ts';
import { hasUnlockCookie } from './publications.ts';

const ALLOWED = new Set(['jpeg', 'png', 'webp', 'gif', 'avif']);
const MAX_SIDE = 3200;
const THUMB_SIDE = 480;

interface MediaRow {
  id: string;
  owner_id: string;
  mime: string;
  bytes: number;
  width: number;
  height: number;
  sha256: string;
  file: string;
  thumb_file: string;
  created_at: number;
  deleted_at: number | null;
}

export async function processUpload(input: Buffer): Promise<{ main: Buffer; thumb: Buffer; width: number; height: number }> {
  let meta;
  try {
    meta = await sharp(input, { limitInputPixels: 60_000_000, failOn: 'error' }).metadata();
  } catch {
    throw E.unsupported('That file could not be read as a picture. Use a JPG, PNG, WebP or GIF.');
  }
  if (!meta.format || !ALLOWED.has(meta.format)) throw E.unsupported('Only JPG, PNG, WebP and GIF pictures can be used.');
  if (!meta.width || !meta.height || meta.width < 8 || meta.height < 8) throw E.badRequest('That picture is too small to use.');
  const base = () => sharp(input, { limitInputPixels: 60_000_000, failOn: 'error', animated: false }).rotate();
  try {
    const { data, info } = await base()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 86, alphaQuality: 92 })
      .toBuffer({ resolveWithObject: true });
    const thumb = await base()
      .resize({ width: THUMB_SIDE, height: THUMB_SIDE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 78 })
      .toBuffer();
    return { main: data, thumb, width: info.width, height: info.height };
  } catch {
    throw E.unsupported('That picture could not be processed. Try saving it again as a JPG or PNG.');
  }
}

export function installMedia(router: Router): void {
  router.post(
    '/api/media',
    async (ctx) => {
      const cfg = ctx.cfg;
      const type = (ctx.header('content-type') ?? '').toLowerCase();
      if (!type.startsWith('image/')) throw E.unsupported('Upload the picture as an image file.');
      const count = ctx.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM media WHERE owner_id = ? AND deleted_at IS NULL', ctx.principal!.id)?.n ?? 0;
      if (count >= cfg.maxMediaPerPrincipal) throw E.conflict(`You have ${cfg.maxMediaPerPrincipal} pictures already. Remove some you no longer use.`);
      const body = await ctx.raw(cfg.uploadMaxBytes);
      if (body.length < 100) throw E.badRequest('That file is empty.');
      const out = await processUpload(body);
      const id = newId('m', 16);
      await mkdir(cfg.mediaDir, { recursive: true });
      const file = `${id}.webp`;
      const thumbFile = `${id}.t.webp`;
      await Promise.all([
        writeFile(join(cfg.mediaDir, file), out.main, { mode: 0o640 }),
        writeFile(join(cfg.mediaDir, thumbFile), out.thumb, { mode: 0o640 }),
      ]);
      ctx.db.run(
        'INSERT INTO media (id, owner_id, mime, bytes, width, height, sha256, file, thumb_file, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        id,
        ctx.principal!.id,
        'image/webp',
        out.main.length,
        out.width,
        out.height,
        sha256hex(out.main),
        file,
        thumbFile,
        Date.now(),
      );
      return { id, width: out.width, height: out.height, url: `/api/media/${id}`, thumbUrl: `/api/media/${id}?thumb=1` };
    },
    // the picture limit is a setting (UPLOAD_MAX_BYTES); the announced body may be a little larger than the picture
    { auth: 'session', maxBody: (cfg) => cfg.uploadMaxBytes + 2_000_000, rate: { name: 'media-upload', windowMs: 600_000, max: 60, by: 'principal' } },
  );

  router.get(
    '/api/media',
    (ctx) => {
      const rows = ctx.db.all<MediaRow>('SELECT id, width, height, bytes, created_at FROM media WHERE owner_id = ? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 500', ctx.principal!.id);
      return { media: rows.map((m) => ({ id: m.id, width: m.width, height: m.height, bytes: m.bytes, createdAt: m.created_at, url: `/api/media/${m.id}`, thumbUrl: `/api/media/${m.id}?thumb=1` })) };
    },
    { auth: 'session' },
  );

  // private: only the owner can fetch an uploaded picture directly
  router.get(
    '/api/media/:id',
    async (ctx) => {
      const m = ctx.db.get<MediaRow>('SELECT * FROM media WHERE id = ? AND owner_id = ? AND deleted_at IS NULL', ctx.params.id as string, ctx.principal!.id);
      if (!m) throw E.notFound('That picture does not exist.');
      const thumb = ctx.query('thumb') === '1';
      const ok = await sendFile(ctx, join(ctx.cfg.mediaDir, thumb ? m.thumb_file : m.file), { cache: 'private, max-age=3600', type: 'image/webp' });
      if (!ok) throw E.notFound('That picture is missing.');
    },
    { auth: 'session' },
  );

  router.del(
    '/api/media/:id',
    async (ctx) => {
      const id = ctx.params.id as string;
      const m = ctx.db.get<MediaRow>('SELECT * FROM media WHERE id = ? AND owner_id = ? AND deleted_at IS NULL', id, ctx.principal!.id);
      if (!m) throw E.notFound('That picture does not exist.');
      const live = ctx.db.get("SELECT 1 FROM publication_media pm JOIN publications p ON p.id = pm.publication_id WHERE pm.media_id = ? AND p.status = 'active' AND (p.expires_at IS NULL OR p.expires_at > ?)", id, Date.now());
      if (live) throw E.conflict('This picture is part of a wish that is shared right now. Unpublish that wish first.');
      ctx.db.run('UPDATE media SET deleted_at = ? WHERE id = ?', Date.now(), id);
      await Promise.all([
        rm(join(ctx.cfg.mediaDir, m.file), { force: true }),
        rm(join(ctx.cfg.mediaDir, m.thumb_file), { force: true }),
      ]);
      audit(ctx.db, ctx.cfg.secret, ctx, { action: 'media.deleted', targetType: 'media', targetId: id });
      return { ok: true };
    },
    { auth: 'session' },
  );

  // public: a picture that belongs to a wish that is shared right now
  router.get('/m/:publicId/:mediaId', async (ctx) => {
    await servePublicMedia(ctx, ctx.params.publicId as string, ctx.params.mediaId as string);
  });
}

/** Serves a picture that belongs to an active publication. Used by the public /m/ route. */
export async function servePublicMedia(ctx: Ctx, publicId: string, mediaId: string): Promise<void> {
  const row = ctx.db.get<{ file: string; status: string; expires_at: number | null; unlock_at: number | null; passcode_hash: string | null }>(
    `SELECT m.file, p.status, p.expires_at, p.unlock_at, p.passcode_hash
       FROM publications p
       JOIN publication_media pm ON pm.publication_id = p.id
       JOIN media m ON m.id = pm.media_id
      WHERE p.public_id = ? AND m.id = ? AND m.deleted_at IS NULL`,
    publicId,
    mediaId,
  );
  const now = Date.now();
  const live = row && row.status === 'active' && (row.expires_at === null || row.expires_at > now);
  if (!row || !live) throw E.notFound('That picture is not available.');
  if (row.unlock_at && row.unlock_at > now) throw E.forbidden('This wish is not open yet.');
  if (row.passcode_hash && !hasUnlockCookie(ctx, publicId, row.passcode_hash)) throw E.forbidden('Unlock this wish to view its pictures.');
  const ok = await sendFile(ctx, join(ctx.cfg.mediaDir, row.file), { cache: row.passcode_hash ? 'private, no-store' : 'public, max-age=300', type: 'image/webp' });
  if (!ok) throw E.notFound('That picture is not available.');
}
