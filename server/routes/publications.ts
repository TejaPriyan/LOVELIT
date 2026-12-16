// Publishing. A published wish is a frozen snapshot of a project behind an unguessable address
// (/w/<id>). The snapshot is what recipients see: editing the project afterwards changes nothing
// until it is published again. A wish can be unpublished (kept, hidden), given an expiry, or have
// its link revoked for good. Unknown, unpublished, expired and revoked links never show content.

import { createHmac } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { z } from 'zod';
import { encodeQr, qrSvg, type QrCode } from '../../shared/qr.ts';
import type { ProjectDoc } from '../../shared/types.ts';
import { A } from '../app-types.ts';
import { audit } from '../audit.ts';
import type { Ctx, Router } from '../http.ts';
import { E, parseCookies, sendFile, serializeCookie } from '../http.ts';
import { hashPassword, newId, randomToken, safeEqual, sha256hex, verifyPassword } from '../security.ts';
import { buildSnapshot } from '../snapshot.ts';

export type Status = 'active' | 'unpublished' | 'revoked' | 'expired';

export const FIVE_YEARS = 5 * 365 * 24 * 3600 * 1000;
export const MAX_ACTIVE_PUBLICATIONS = 50;

export const GONE_TEXT: Record<Exclude<Status, 'active'>, string> = {
  unpublished: 'This wish is not shared right now. The person who made it may have hidden it for a while.',
  // true for every way a link is turned off (its owner, an administrator, a deleted account), so it names none
  revoked: 'This link has been turned off, so it no longer opens anything.',
  expired: 'This wish was shared for a limited time, and that time has passed.',
};

const EXPIRY_TEXT = 'Choose an expiry date between a few minutes and five years from now.';
const UNLOCK_TEXT = 'Choose an unlock date between a minute and five years from now.';
const MAX_REPLIES_PER_PUB = 200;
const MAX_SIGNATURES_PER_PUB = 100;
const VOICE_ID_RE = /^v_[A-Za-z0-9_-]{4,32}$/;

export type ReactionKind = 'heart' | 'smile' | 'tears' | 'keepsake';
export type SignatureSticker = 'heart' | 'flower' | 'star' | 'party' | 'sparkle';

interface PubRow {
  id: string;
  public_id: string;
  project_id: string;
  owner_id: string;
  title: string;
  description: string;
  status: Status;
  snapshot: string;
  preview_file: string | null;
  version: number;
  created_at: number;
  published_at: number;
  expires_at: number | null;
  unlock_at: number | null;
  passcode_hint: string;
  passcode_hash: string | null;
  allow_signing: number;
  sign_token: string | null;
  unpublished_at: number | null;
  revoked_at: number | null;
  revoked_by: string | null;
  revoked_reason: string | null;
  views: number;
}

interface ReplyRow {
  id: string;
  publication_id: string;
  sender_name: string;
  reaction: ReactionKind;
  message: string;
  created_at: number;
}

interface SignatureRow {
  id: string;
  publication_id: string;
  signer_name: string;
  sticker: SignatureSticker;
  message: string;
  created_at: number;
}

const unlockCookieName = (publicId: string, secure: boolean): string => `${secure ? '__Host-' : ''}ll_u_${sha256hex(publicId).slice(0, 12)}`;

function unlockCookieToken(secret: string, publicId: string, passcodeHash: string): string {
  return createHmac('sha256', secret).update(`unlock:${publicId}:${passcodeHash}`).digest('base64url');
}

export function hasUnlockCookie(ctx: Ctx, publicId: string, passcodeHash: string | null): boolean {
  if (!passcodeHash) return true;
  const raw = parseCookies(ctx.header('cookie'))[unlockCookieName(publicId, ctx.cfg.secureCookies)];
  if (!raw) return false;
  return safeEqual(raw, unlockCookieToken(ctx.cfg.secret, publicId, passcodeHash));
}

function setUnlockCookie(ctx: Ctx, publicId: string, passcodeHash: string): void {
  ctx.setCookie(
    serializeCookie(unlockCookieName(publicId, ctx.cfg.secureCookies), unlockCookieToken(ctx.cfg.secret, publicId, passcodeHash), {
      maxAgeSec: 86_400,
      secure: ctx.cfg.secureCookies,
      httpOnly: true,
      sameSite: 'Lax',
      path: '/',
    }),
  );
}

/** The status a visitor should see: an active link past its expiry is expired, whatever the row says. */
export function effectiveStatus(r: { status: Status; expires_at: number | null }, now = Date.now()): Status {
  return r.status === 'active' && r.expires_at !== null && r.expires_at <= now ? 'expired' : r.status;
}

/** Like effectiveStatus, and also records the expiry so the row and the page agree. */
function lazyExpire(ctx: Ctx, r: PubRow): Status {
  const status = effectiveStatus(r);
  if (status === 'expired' && r.status === 'active') ctx.db.run("UPDATE publications SET status = 'expired' WHERE id = ? AND status = 'active'", r.id);
  return status;
}

export const publicUrl = (ctx: Ctx, publicId: string): string => `${ctx.cfg.baseUrl}/w/${publicId}`;

function signaturesFor(db: Ctx['db'], publicationId: string) {
  const rows = db.all<SignatureRow>(
    'SELECT id, publication_id, signer_name, sticker, message, created_at FROM publication_signatures WHERE publication_id = ? ORDER BY created_at ASC LIMIT 100',
    publicationId,
  );
  return rows.map((s) => ({
    id: s.id,
    signerName: s.signer_name,
    sticker: s.sticker,
    message: s.message,
    createdAt: s.created_at,
  }));
}

function hasOwnedVoice(db: Ctx['db'], r: PubRow): boolean {
  let voiceId: unknown = null;
  try {
    const snap = JSON.parse(r.snapshot) as { doc?: { voiceId?: unknown } };
    voiceId = snap.doc?.voiceId ?? null;
  } catch {
    return false;
  }
  if (typeof voiceId !== 'string' || !VOICE_ID_RE.test(voiceId)) return false;
  return Boolean(db.get('SELECT 1 FROM voice_notes WHERE id = ? AND owner_id = ?', voiceId, r.owner_id));
}

function ownerView(ctx: Ctx, r: PubRow) {
  const replyCount = ctx.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM publication_replies WHERE publication_id = ?', r.id)?.n ?? 0;
  const signatureCount = ctx.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM publication_signatures WHERE publication_id = ?', r.id)?.n ?? 0;
  const allowSigning = Boolean(r.allow_signing);
  const signToken = r.sign_token ?? null;
  return {
    id: r.id,
    projectId: r.project_id,
    publicId: r.public_id,
    url: publicUrl(ctx, r.public_id),
    status: effectiveStatus(r),
    title: r.title,
    description: r.description,
    version: r.version,
    publishedAt: r.published_at,
    expiresAt: r.expires_at,
    unlockAt: r.unlock_at ?? null,
    hasPasscode: Boolean(r.passcode_hash),
    passcodeHint: r.passcode_hint ?? '',
    allowSigning,
    signToken,
    signUrl: allowSigning && signToken ? `${ctx.cfg.baseUrl}/sign/${signToken}` : null,
    signatureCount,
    replyCount,
    unpublishedAt: r.unpublished_at,
    revokedAt: r.revoked_at,
    revokedReason: r.revoked_reason,
    views: r.views,
    hasPreview: r.preview_file !== null,
    qrSvgUrl: `/api/publications/${r.id}/qr.svg`,
    qrPngUrl: `/api/publications/${r.id}/qr.png`,
  };
}

function loadOwned(ctx: Ctx): PubRow {
  const r = ctx.db.get<PubRow>('SELECT * FROM publications WHERE id = ? AND owner_id = ?', ctx.params.id as string, ctx.principal!.id);
  if (!r) throw E.notFound('That shared wish does not exist.');
  return r;
}

function loadOwnedDoc(ctx: Ctx, id: string): { id: string; doc: ProjectDoc } {
  const r = ctx.db.get<{ id: string; doc: string }>('SELECT id, doc FROM projects WHERE id = ? AND owner_id = ? AND deleted_at IS NULL', id, ctx.principal!.id);
  if (!r) throw E.notFound('That project does not exist.');
  return { id: r.id, doc: JSON.parse(r.doc) as ProjectDoc };
}

function decodePreview(dataUrl: string): Buffer {
  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) throw E.badRequest('The share preview must be a PNG, JPEG or WebP data URL.');
  return Buffer.from(m[2] as string, 'base64');
}

async function buildPreview(buf: Buffer): Promise<Buffer> {
  try {
    const meta = await sharp(buf, { limitInputPixels: 16_000_000 }).metadata();
    if (!meta.width || !meta.height || meta.width > 4000 || meta.height > 4000) throw new Error('size');
    return await sharp(buf).resize(1200, 630, { fit: 'cover', position: 'centre' }).flatten({ background: '#FFF8F1' }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  } catch {
    throw E.badRequest('The share preview picture could not be read.');
  }
}

/** The code as a crisp PNG: whole-pixel modules, at least `minPx` wide, quiet zone included. */
async function qrPng(qr: QrCode, margin = 4, minPx = 1024): Promise<Buffer> {
  const total = qr.size + margin * 2;
  const scale = Math.max(4, Math.ceil(minPx / total));
  const px = total * scale;
  const pixels = Buffer.alloc(px * px, 255);
  for (let y = 0; y < qr.size; y++) {
    const row = qr.modules[y] as boolean[];
    for (let x = 0; x < qr.size; x++) {
      if (!row[x]) continue;
      for (let dy = 0; dy < scale; dy++) {
        const start = ((y + margin) * scale + dy) * px + (x + margin) * scale;
        pixels.fill(0x2a, start, start + scale);
      }
    }
  }
  return sharp(pixels, { raw: { width: px, height: px, channels: 1 } }).png({ compressionLevel: 9 }).toBuffer();
}

const noindex = { 'X-Robots-Tag': 'noindex, nofollow, noarchive' };

export function installPublications(router: Router): void {
  // ---- publish ----------------------------------------------------------------------------------
  router.post(
    '/api/projects/:id/publish',
    async (ctx) => {
      const body = await ctx.json(
        z.object({
          expiresAt: z.number().int().nullable().optional(),
          unlockAt: z.number().int().nullable().optional(),
          passcode: z.string().trim().max(80).nullable().optional(),
          passcodeHint: z.string().trim().max(120).optional(),
          allowSigning: z.boolean().optional(),
          description: z.string().trim().max(160).optional(),
          preview: z.string().max(3_000_000).optional(),
          newLink: z.boolean().optional(),
        }),
        3_500_000,
      );
      const project = loadOwnedDoc(ctx, ctx.params.id as string);
      const now = Date.now();
      if (body.expiresAt !== undefined && body.expiresAt !== null && (body.expiresAt <= now + 60_000 || body.expiresAt > now + FIVE_YEARS)) throw E.badRequest(EXPIRY_TEXT);
      if (body.unlockAt !== undefined && body.unlockAt !== null && (body.unlockAt <= now + 30_000 || body.unlockAt > now + FIVE_YEARS)) throw E.badRequest(UNLOCK_TEXT);

      // premium content, missing illustrations and pictures are all checked while the snapshot is built
      const { snapshot, json: snapshotJson } = buildSnapshot(ctx.db, A(ctx).content, ctx.principal!.id, project.doc, ctx.cfg.allFree);
      const cleanDoc = snapshot.doc;
      const media = snapshot.media;
      const previewBuf = body.preview ? await buildPreview(decodePreview(body.preview)) : null;

      const existing = ctx.db.get<PubRow>("SELECT * FROM publications WHERE project_id = ? AND status <> 'revoked' ORDER BY published_at DESC LIMIT 1", project.id);
      const activeCount = ctx.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM publications WHERE owner_id = ? AND status = 'active'", ctx.principal!.id)?.n ?? 0;

      const description = body.description ?? existing?.description ?? '';
      const expiresAt = body.expiresAt !== undefined ? body.expiresAt : (existing?.expires_at ?? null);
      const unlockAt = body.unlockAt !== undefined ? body.unlockAt : (existing?.unlock_at ?? null);
      if (unlockAt !== null && expiresAt !== null && unlockAt >= expiresAt) throw E.badRequest('The unlock time must be earlier than when the link expires.');
      let passcodeHash: string | null = existing?.passcode_hash ?? null;
      let passcodeHint = body.passcodeHint !== undefined ? body.passcodeHint : (existing?.passcode_hint ?? '');
      if (body.passcode !== undefined) {
        if (body.passcode === null || body.passcode === '') {
          passcodeHash = null;
          passcodeHint = '';
        } else {
          passcodeHash = await hashPassword(body.passcode.trim().toLowerCase());
        }
      }
      const reuse = existing !== undefined && !body.newLink;
      const allowSigning = body.allowSigning !== undefined ? body.allowSigning : Boolean(existing?.allow_signing);
      const signToken = allowSigning
        ? reuse && existing.sign_token
          ? existing.sign_token
          : randomToken(16)
        : reuse
          ? (existing.sign_token ?? null)
          : null;
      // the link being updated or replaced is already counted, and stops counting as itself
      const counted = activeCount - (existing?.status === 'active' ? 1 : 0);
      if (counted >= MAX_ACTIVE_PUBLICATIONS) throw E.conflict('You are sharing a lot of wishes. Unpublish one before sharing another.');
      const pubId = reuse ? existing.id : newId('pub', 12);
      const publicId = reuse ? existing.public_id : randomToken(16);
      const version = reuse ? existing.version + 1 : 1;
      const title = cleanDoc.title || 'A wish for you';

      ctx.db.tx(() => {
        if (existing && body.newLink) {
          ctx.db.run("UPDATE publications SET status = 'revoked', revoked_at = ?, revoked_by = ?, revoked_reason = 'replaced by a new link' WHERE id = ?", now, ctx.principal!.id, existing.id);
        }
        if (reuse) {
          ctx.db.run(
            "UPDATE publications SET snapshot = ?, title = ?, description = ?, status = 'active', version = ?, published_at = ?, expires_at = ?, unlock_at = ?, passcode_hint = ?, passcode_hash = ?, allow_signing = ?, sign_token = ?, unpublished_at = NULL WHERE id = ?",
            snapshotJson,
            title,
            description,
            version,
            now,
            expiresAt,
            unlockAt,
            passcodeHint,
            passcodeHash,
            allowSigning,
            signToken,
            pubId,
          );
        } else {
          ctx.db.run(
            "INSERT INTO publications (id, public_id, project_id, owner_id, title, description, status, snapshot, version, created_at, published_at, expires_at, unlock_at, passcode_hint, passcode_hash, allow_signing, sign_token) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)",
            pubId,
            publicId,
            project.id,
            ctx.principal!.id,
            title,
            description,
            snapshotJson,
            now,
            now,
            expiresAt,
            unlockAt,
            passcodeHint,
            passcodeHash,
            allowSigning,
            signToken,
          );
        }
        ctx.db.run('DELETE FROM publication_media WHERE publication_id = ?', pubId);
        for (const m of Object.keys(media)) ctx.db.run('INSERT INTO publication_media (publication_id, media_id) VALUES (?, ?)', pubId, m);
      });

      // The preview is made from the wish as it is now. A preview from an earlier version would show
      // content the owner may just have removed, so it goes when no new one comes with the publish.
      await mkdir(ctx.cfg.previewsDir, { recursive: true });
      const file = `${publicId}.jpg`;
      if (previewBuf) {
        await writeFile(join(ctx.cfg.previewsDir, file), previewBuf);
        ctx.db.run('UPDATE publications SET preview_file = ? WHERE id = ?', file, pubId);
      } else {
        await rm(join(ctx.cfg.previewsDir, file), { force: true });
        ctx.db.run('UPDATE publications SET preview_file = NULL WHERE id = ?', pubId);
      }
      if (existing && body.newLink && existing.preview_file) await rm(join(ctx.cfg.previewsDir, existing.preview_file), { force: true });

      audit(ctx.db, ctx.cfg.secret, ctx, { action: reuse ? 'publication.republish' : 'publication.publish', targetType: 'publication', targetId: pubId, detail: { version, expiresAt } });
      return ownerView(ctx, ctx.db.get<PubRow>('SELECT * FROM publications WHERE id = ?', pubId) as PubRow);
    },
    { auth: 'session', maxBody: 3_700_000, rate: { name: 'publish', windowMs: 600_000, max: 30, by: 'principal' } },
  );

  // ---- owner management --------------------------------------------------------------------------
  router.get(
    '/api/projects/:id/publication',
    (ctx) => {
      loadOwnedDoc(ctx, ctx.params.id as string);
      const r = ctx.db.get<PubRow>("SELECT * FROM publications WHERE project_id = ? AND status <> 'revoked' ORDER BY published_at DESC LIMIT 1", ctx.params.id as string);
      return { publication: r ? ownerView(ctx, r) : null };
    },
    { auth: 'session' },
  );

  router.get(
    '/api/publications',
    (ctx) => {
      const rows = ctx.db.all<PubRow>("SELECT * FROM publications WHERE owner_id = ? AND status <> 'revoked' ORDER BY published_at DESC LIMIT 100", ctx.principal!.id);
      return { publications: rows.map((r) => ownerView(ctx, r)) };
    },
    { auth: 'session' },
  );

  router.get('/api/publications/:id', (ctx) => ownerView(ctx, loadOwned(ctx)), { auth: 'session' });

  router.post(
    '/api/publications/:id/unpublish',
    (ctx) => {
      const r = loadOwned(ctx);
      if (r.status === 'revoked') throw E.conflict('This link was revoked and cannot be changed.');
      ctx.db.run("UPDATE publications SET status = 'unpublished', unpublished_at = ? WHERE id = ? AND status <> 'revoked'", Date.now(), r.id);
      audit(ctx.db, ctx.cfg.secret, ctx, { action: 'publication.unpublish', targetType: 'publication', targetId: r.id });
      return ownerView(ctx, loadOwned(ctx));
    },
    { auth: 'session' },
  );

  router.post(
    '/api/publications/:id/revoke',
    async (ctx) => {
      const body = await ctx.json(z.object({ reason: z.string().trim().max(200).optional() }));
      const r = loadOwned(ctx);
      ctx.db.run("UPDATE publications SET status = 'revoked', revoked_at = ?, revoked_by = ?, revoked_reason = ? WHERE id = ?", Date.now(), ctx.principal!.id, body.reason || 'revoked by owner', r.id);
      if (r.preview_file) {
        await rm(join(ctx.cfg.previewsDir, r.preview_file), { force: true });
        ctx.db.run('UPDATE publications SET preview_file = NULL WHERE id = ?', r.id);
      }
      audit(ctx.db, ctx.cfg.secret, ctx, { action: 'publication.revoke', targetType: 'publication', targetId: r.id });
      return ownerView(ctx, loadOwned(ctx));
    },
    { auth: 'session' },
  );

  router.patch(
    '/api/publications/:id',
    async (ctx) => {
      const body = await ctx.json(
        z.object({
          expiresAt: z.number().int().nullable().optional(),
          unlockAt: z.number().int().nullable().optional(),
          passcode: z.string().trim().max(80).nullable().optional(),
          passcodeHint: z.string().trim().max(120).optional(),
          allowSigning: z.boolean().optional(),
          description: z.string().trim().max(160).optional(),
        }),
      );
      const r = loadOwned(ctx);
      if (r.status === 'revoked') throw E.conflict('This link was revoked and cannot be changed.');
      const now = Date.now();
      if (body.expiresAt !== undefined && body.expiresAt !== null && (body.expiresAt <= now + 60_000 || body.expiresAt > now + FIVE_YEARS)) throw E.badRequest(EXPIRY_TEXT);
      if (body.unlockAt !== undefined && body.unlockAt !== null && (body.unlockAt <= now + 30_000 || body.unlockAt > now + FIVE_YEARS)) throw E.badRequest(UNLOCK_TEXT);
      const nextExpires = body.expiresAt !== undefined ? body.expiresAt : r.expires_at;
      const nextUnlock = body.unlockAt !== undefined ? body.unlockAt : r.unlock_at;
      if (nextUnlock !== null && nextExpires !== null && nextUnlock >= nextExpires) throw E.badRequest('The unlock time must be earlier than when the link expires.');

      if (body.expiresAt !== undefined) {
        // moving the expiry into the future brings an expired link back to life
        ctx.db.run("UPDATE publications SET expires_at = ?, status = CASE WHEN status = 'expired' THEN 'active' ELSE status END WHERE id = ?", body.expiresAt, r.id);
      }
      if (body.unlockAt !== undefined) ctx.db.run('UPDATE publications SET unlock_at = ? WHERE id = ?', body.unlockAt, r.id);
      if (body.passcode !== undefined) {
        if (body.passcode === null || body.passcode === '') {
          ctx.db.run("UPDATE publications SET passcode_hash = NULL, passcode_hint = '' WHERE id = ?", r.id);
        } else {
          const hash = await hashPassword(body.passcode.trim().toLowerCase());
          ctx.db.run('UPDATE publications SET passcode_hash = ?, passcode_hint = ? WHERE id = ?', hash, body.passcodeHint ?? r.passcode_hint, r.id);
        }
      } else if (body.passcodeHint !== undefined) {
        ctx.db.run('UPDATE publications SET passcode_hint = ? WHERE id = ?', body.passcodeHint, r.id);
      }
      if (body.description !== undefined) ctx.db.run('UPDATE publications SET description = ? WHERE id = ?', body.description, r.id);
      if (body.allowSigning !== undefined) {
        if (body.allowSigning) {
          ctx.db.run('UPDATE publications SET allow_signing = 1, sign_token = COALESCE(sign_token, ?) WHERE id = ?', randomToken(16), r.id);
        } else {
          ctx.db.run('UPDATE publications SET allow_signing = 0 WHERE id = ?', r.id);
        }
      }
      audit(ctx.db, ctx.cfg.secret, ctx, { action: 'publication.update', targetType: 'publication', targetId: r.id, detail: { expiresAt: body.expiresAt, unlockAt: body.unlockAt, allowSigning: body.allowSigning } });
      return ownerView(ctx, loadOwned(ctx));
    },
    { auth: 'session' },
  );

  router.get(
    '/api/publications/:id/replies',
    (ctx) => {
      const r = loadOwned(ctx);
      const rows = ctx.db.all<ReplyRow>('SELECT * FROM publication_replies WHERE publication_id = ? ORDER BY created_at DESC LIMIT 100', r.id);
      return {
        replies: rows.map((x) => ({
          id: x.id,
          senderName: x.sender_name,
          reaction: x.reaction,
          message: x.message,
          createdAt: x.created_at,
        })),
      };
    },
    { auth: 'session' },
  );

  // QR codes are drawn from the REAL published address of a link that is live right now.
  const qrFor = (ctx: Ctx) => {
    const r = loadOwned(ctx);
    if (effectiveStatus(r) !== 'active') throw E.conflict('Publish this wish first. A QR code only works for a link that is live.');
    return { qr: encodeQr(publicUrl(ctx, r.public_id)), url: publicUrl(ctx, r.public_id) };
  };
  const qrHeaders = (ctx: Ctx, name: string): Record<string, string> => ({
    'Cache-Control': 'private, no-store',
    ...(ctx.query('download') === '1' ? { 'Content-Disposition': `attachment; filename="${name}"` } : {}),
  });

  router.get(
    '/api/publications/:id/qr.svg',
    async (ctx) => {
      const { qr } = qrFor(ctx);
      await ctx.send(200, qrSvg(qr, { title: 'QR code that opens your wish' }), 'image/svg+xml', qrHeaders(ctx, 'lovelit-wish-qr.svg'));
    },
    { auth: 'session' },
  );

  router.get(
    '/api/publications/:id/qr.png',
    async (ctx) => {
      const { qr } = qrFor(ctx);
      await ctx.send(200, await qrPng(qr), 'image/png', qrHeaders(ctx, 'lovelit-wish-qr.png'));
    },
    { auth: 'session' },
  );

  // ---- public ----------------------------------------------------------------------------------------
  const loadPublicActive = (ctx: Ctx): PubRow => {
    const id = ctx.params.publicId as string;
    const r = /^[A-Za-z0-9_-]{16,64}$/.test(id) ? ctx.db.get<PubRow>('SELECT * FROM publications WHERE public_id = ?', id) : undefined;
    if (!r) throw E.notFound('This wish could not be found. Check that the link is complete.');
    const status = lazyExpire(ctx, r);
    if (status !== 'active') throw E.gone(GONE_TEXT[status as Exclude<Status, 'active'>], { status });
    return r;
  };

  const sendPublicWish = async (ctx: Ctx, r: PubRow, cacheable: boolean): Promise<void> => {
    const signatures = signaturesFor(ctx.db, r.id);
    const hasVoice = hasOwnedVoice(ctx.db, r);
    const voiceUrl = hasVoice ? `/v/${r.public_id}` : null;
    const sigStamp = signatures.length ? `${signatures.length}-${signatures[signatures.length - 1]!.id}` : '0';
    const etag = `"${r.version}-${sha256hex(`${r.public_id}:${r.published_at}:${sigStamp}:${hasVoice ? 1 : 0}`).slice(0, 12)}"`;
    if (cacheable && ctx.header('if-none-match') === etag) {
      ctx.res.writeHead(304, { ETag: etag, 'Cache-Control': 'no-cache', ...noindex });
      ctx.res.end();
      return;
    }
    // a person reloading the page is not a new view: one visit per address per hour is counted
    const hit = ctx.app.limiter.hit({ name: 'view', windowMs: 3_600_000, max: 1 }, `${ctx.ip}:${r.id}`);
    if (hit.ok) ctx.db.run('UPDATE publications SET views = views + 1 WHERE id = ?', r.id);
    const out = `{"publicId":${JSON.stringify(r.public_id)},"version":${r.version},"publishedAt":${r.published_at},"expiresAt":${r.expires_at ?? 'null'},"hasVoice":${hasVoice},"voiceUrl":${JSON.stringify(voiceUrl)},"signatures":${JSON.stringify(signatures)},"wish":${r.snapshot}}`;
    await ctx.send(200, out, 'application/json; charset=utf-8', { ...(cacheable ? { ETag: etag, 'Cache-Control': 'no-cache' } : { 'Cache-Control': 'private, no-store' }), ...noindex });
  };

  router.get('/api/public/:publicId', async (ctx) => {
    const r = loadPublicActive(ctx);
    const now = Date.now();
    if (r.unlock_at && r.unlock_at > now) {
      await ctx.sendJson(
        200,
        {
          publicId: r.public_id,
          version: r.version,
          publishedAt: r.published_at,
          expiresAt: r.expires_at,
          locked: 'countdown',
          unlockAt: r.unlock_at,
          serverNow: now,
          title: r.title,
          description: r.description,
        },
        { 'Cache-Control': 'no-store', ...noindex },
      );
      return;
    }
    if (r.passcode_hash && !hasUnlockCookie(ctx, r.public_id, r.passcode_hash)) {
      await ctx.sendJson(
        200,
        {
          publicId: r.public_id,
          version: r.version,
          publishedAt: r.published_at,
          expiresAt: r.expires_at,
          locked: 'passcode',
          passcodeHint: r.passcode_hint,
          title: r.title,
          description: r.description,
        },
        { 'Cache-Control': 'private, no-store', ...noindex },
      );
      return;
    }
    await sendPublicWish(ctx, r, !r.passcode_hash && !r.unlock_at);
  });

  router.post(
    '/api/public/:publicId/unlock',
    async (ctx) => {
      const body = await ctx.json(z.object({ passcode: z.string().trim().min(1, 'Enter the secret answer.').max(80) }));
      const r = loadPublicActive(ctx);
      if (r.unlock_at && r.unlock_at > Date.now()) throw E.forbidden('This wish is still sealed until its scheduled time.');
      if (!r.passcode_hash) {
        await sendPublicWish(ctx, r, false);
        return;
      }
      const ok = await verifyPassword(body.passcode.trim().toLowerCase(), r.passcode_hash);
      if (!ok) throw E.forbidden('That answer did not match. Try again.');
      setUnlockCookie(ctx, r.public_id, r.passcode_hash);
      await sendPublicWish(ctx, r, false);
    },
    { auth: 'session', rate: { name: 'pub-unlock', windowMs: 600_000, max: 15 } },
  );

  router.post(
    '/api/public/:publicId/replies',
    async (ctx) => {
      const body = await ctx.json(
        z.object({
          senderName: z.string().trim().max(60).optional(),
          reaction: z.enum(['heart', 'smile', 'tears', 'keepsake']),
          message: z.string().trim().max(500).optional(),
        }),
      );
      const r = loadPublicActive(ctx);
      if (r.unlock_at && r.unlock_at > Date.now()) throw E.forbidden('Wait until the wish opens before replying.');
      if (r.passcode_hash && !hasUnlockCookie(ctx, r.public_id, r.passcode_hash)) throw E.forbidden('Unlock the wish first.');
      const count = ctx.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM publication_replies WHERE publication_id = ?', r.id)?.n ?? 0;
      if (count >= MAX_REPLIES_PER_PUB) throw E.conflict('This wish has reached its note limit.');
      const id = newId('rep', 12);
      const now = Date.now();
      const senderName = body.senderName || 'Someone special';
      const message = body.message ?? '';
      ctx.db.run('INSERT INTO publication_replies (id, publication_id, sender_name, reaction, message, created_at) VALUES (?, ?, ?, ?, ?, ?)', id, r.id, senderName, body.reaction, message, now);
      return { id, senderName, reaction: body.reaction, message, createdAt: now };
    },
    { auth: 'session', rate: { name: 'pub-reply', windowMs: 600_000, max: 10 } },
  );

  // ---- group signing ("Pass the Card") -----------------------------------------------------------
  const loadSignable = (ctx: Ctx): PubRow => {
    const token = ctx.params.signToken as string;
    const r = /^[A-Za-z0-9_-]{16,64}$/.test(token) ? ctx.db.get<PubRow>('SELECT * FROM publications WHERE sign_token = ?', token) : undefined;
    if (!r) throw E.notFound('This signing link could not be found. Check that the link is complete.');
    const status = lazyExpire(ctx, r);
    if (status !== 'active') throw E.gone(GONE_TEXT[status as Exclude<Status, 'active'>], { status });
    if (!r.allow_signing) throw E.gone('Signing is closed for this wish.', { status: 'closed' });
    return r;
  };

  router.get('/api/sign/:signToken', async (ctx) => {
    const r = loadSignable(ctx);
    let doc: Partial<ProjectDoc> = {};
    try {
      doc = (JSON.parse(r.snapshot) as { doc?: ProjectDoc }).doc ?? {};
    } catch {
      doc = {};
    }
    await ctx.sendJson(
      200,
      {
        title: r.title || doc.title || 'A wish for you',
        recipient: doc.recipient ?? '',
        sender: doc.sender ?? '',
        occasion: doc.occasion ?? 'just-because',
        signatures: signaturesFor(ctx.db, r.id),
      },
      { 'Cache-Control': 'no-store', ...noindex },
    );
  });

  router.post(
    '/api/sign/:signToken',
    async (ctx) => {
      const body = await ctx.json(
        z.object({
          signerName: z.string().trim().min(1, 'Enter your name.').max(60, 'Name is too long.'),
          sticker: z.enum(['heart', 'flower', 'star', 'party', 'sparkle']),
          message: z.string().trim().min(1, 'Write a short note to sign the card.').max(400, 'Keep your note under 400 characters.'),
        }),
      );
      const r = loadSignable(ctx);
      const count = ctx.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM publication_signatures WHERE publication_id = ?', r.id)?.n ?? 0;
      if (count >= MAX_SIGNATURES_PER_PUB) throw E.conflict('This card has reached its signature limit.');
      const id = newId('sig', 12);
      const now = Date.now();
      ctx.db.run(
        'INSERT INTO publication_signatures (id, publication_id, signer_name, sticker, message, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        id,
        r.id,
        body.signerName,
        body.sticker,
        body.message,
        now,
      );
      return { id, signerName: body.signerName, sticker: body.sticker, message: body.message, createdAt: now };
    },
    { auth: 'session', rate: { name: 'pub-sign', windowMs: 600_000, max: 15 } },
  );

  router.get('/w/:publicId/preview.jpg', async (ctx) => {
    const r = ctx.db.get<PubRow>('SELECT public_id, status, expires_at, unlock_at, passcode_hash, preview_file FROM publications WHERE public_id = ?', ctx.params.publicId as string);
    if (!r || effectiveStatus(r) !== 'active') throw E.notFound('No preview.');
    // a wish that is sealed by a countdown or passcode never reveals its content in social previews
    const sealed = Boolean(r.passcode_hash || (r.unlock_at && r.unlock_at > Date.now()));
    const own = !sealed && r.preview_file ? join(ctx.cfg.previewsDir, r.preview_file) : null;
    const fallback = join(ctx.cfg.publicDir, 'brand', 'og-default.jpg');
    const opts = { cache: sealed ? 'no-cache' : 'public, max-age=300', type: 'image/jpeg' };
    if (own && (await sendFile(ctx, own, opts))) return;
    if (await sendFile(ctx, fallback, opts)) return;
    throw E.notFound('No preview.');
  });
}
