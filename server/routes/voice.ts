// Voice note greetings: short audio recordings attached to a wish.
// Private to their owner until the wish referencing them is published and unlocked.

import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { audit } from '../audit.ts';
import type { Router } from '../http.ts';
import { E, sendFile } from '../http.ts';
import { newId } from '../security.ts';
import { effectiveStatus, hasUnlockCookie, type Status } from './publications.ts';

export const MAX_VOICE_BYTES = 3_500_000;
export const MAX_VOICE_PER_PRINCIPAL = 20;
export const VOICE_ID_PATTERN = /^v_[A-Za-z0-9_-]{4,32}$/;

const MIME_EXT: Record<string, string> = {
  'audio/webm': '.webm',
  'audio/ogg': '.ogg',
  'audio/mp4': '.m4a',
  'audio/mpeg': '.mp3',
  'audio/wav': '.wav',
};

interface VoiceRow {
  id: string;
  owner_id: string;
  file: string;
  mime: string;
  bytes: number;
  created_at: number;
}

interface PubVoiceRow {
  id: string;
  public_id: string;
  owner_id: string;
  status: Status;
  expires_at: number | null;
  unlock_at: number | null;
  passcode_hash: string | null;
  snapshot: string;
}

export const voiceDir = (dataDir: string): string => join(dataDir, 'voice');

/** Extracts the base MIME type without parameters such as `;codecs=opus`. */
function normalizeAudioMime(header: string | undefined): string {
  return (header ?? '').split(';')[0]!.trim().toLowerCase();
}

/** Verifies basic audio container magic bytes so non-audio uploads are rejected. */
export function hasValidAudioMagic(mime: string, buf: Buffer): boolean {
  if (buf.length < 12) return false;
  switch (mime) {
    case 'audio/webm':
      // EBML header: 0x1A 0x45 0xDF 0xA3
      return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
    case 'audio/ogg':
      // Ogg capture pattern: 'OggS'
      return buf.subarray(0, 4).toString('ascii') === 'OggS';
    case 'audio/mp4':
      // ISO BMFF box type 'ftyp' at byte offset 4
      return buf.subarray(4, 8).toString('ascii') === 'ftyp';
    case 'audio/mpeg':
      // ID3 tag header or MPEG audio frame sync (0xFF followed by 0xE0..0xFF)
      return (
        (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) ||
        (buf[0] === 0xff && ((buf[1] as number) & 0xe0) === 0xe0)
      );
    case 'audio/wav':
      // RIFF....WAVE
      return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WAVE';
    default:
      return false;
  }
}

export function installVoice(router: Router): void {
  router.post(
    '/api/voice',
    async (ctx) => {
      const mime = normalizeAudioMime(ctx.header('content-type'));
      const ext = MIME_EXT[mime];
      if (!ext) {
        throw E.unsupported('Unsupported audio format. Record or upload WebM, Ogg, MP4, MP3 or WAV audio.');
      }
      const count = ctx.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM voice_notes WHERE owner_id = ?', ctx.principal!.id)?.n ?? 0;
      if (count >= MAX_VOICE_PER_PRINCIPAL) {
        throw E.conflict(`You already have ${MAX_VOICE_PER_PRINCIPAL} voice notes. Remove one before recording another.`);
      }
      const body = await ctx.raw(MAX_VOICE_BYTES);
      if (body.length < 16) throw E.badRequest('That voice recording is empty.');
      if (!hasValidAudioMagic(mime, body)) {
        throw E.unsupported('That file does not look like valid audio for its content type.');
      }

      const id = newId('v', 16);
      const file = `${id}${ext}`;
      const dir = voiceDir(ctx.cfg.dataDir);
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, file), body, { mode: 0o640 });
      ctx.db.run(
        'INSERT INTO voice_notes (id, owner_id, file, mime, bytes, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        id,
        ctx.principal!.id,
        file,
        mime,
        body.length,
        Date.now(),
      );
      return { id, mime, bytes: body.length, url: `/api/voice/${id}` };
    },
    { auth: 'session', maxBody: MAX_VOICE_BYTES, rate: { name: 'voice-upload', windowMs: 600_000, max: 30, by: 'principal' } },
  );

  // private: owner-only playback
  router.get(
    '/api/voice/:id',
    async (ctx) => {
      const row = ctx.db.get<VoiceRow>('SELECT * FROM voice_notes WHERE id = ? AND owner_id = ?', ctx.params.id as string, ctx.principal!.id);
      if (!row) throw E.notFound('That voice note does not exist.');
      const ok = await sendFile(ctx, join(voiceDir(ctx.cfg.dataDir), row.file), {
        cache: 'private, max-age=3600',
        type: row.mime,
      });
      if (!ok) throw E.notFound('That voice note is missing.');
    },
    { auth: 'session' },
  );

  router.del(
    '/api/voice/:id',
    async (ctx) => {
      const id = ctx.params.id as string;
      const row = ctx.db.get<VoiceRow>('SELECT * FROM voice_notes WHERE id = ? AND owner_id = ?', id, ctx.principal!.id);
      if (!row) throw E.notFound('That voice note does not exist.');
      ctx.db.run('DELETE FROM voice_notes WHERE id = ? AND owner_id = ?', id, ctx.principal!.id);
      await rm(join(voiceDir(ctx.cfg.dataDir), row.file), { force: true });
      audit(ctx.db, ctx.cfg.secret, ctx, { action: 'voice.deleted', targetType: 'voice', targetId: id });
      return { ok: true };
    },
    { auth: 'session' },
  );

  // public: streams the voice greeting attached to an active, unlocked wish
  router.get('/v/:publicId', async (ctx) => {
    const publicId = ctx.params.publicId as string;
    const pub = /^[A-Za-z0-9_-]{16,64}$/.test(publicId)
      ? ctx.db.get<PubVoiceRow>(
          'SELECT id, public_id, owner_id, status, expires_at, unlock_at, passcode_hash, snapshot FROM publications WHERE public_id = ?',
          publicId,
        )
      : undefined;
    const now = Date.now();
    if (!pub || effectiveStatus(pub, now) !== 'active') throw E.notFound('That voice note is not available.');
    if (pub.unlock_at && pub.unlock_at > now) throw E.forbidden('This wish is not open yet.');
    if (pub.passcode_hash && !hasUnlockCookie(ctx, pub.public_id, pub.passcode_hash)) {
      throw E.forbidden('Unlock this wish to listen to its voice note.');
    }

    let voiceId: unknown = null;
    try {
      const snap = JSON.parse(pub.snapshot) as { doc?: { voiceId?: unknown } };
      voiceId = snap.doc?.voiceId ?? null;
    } catch {
      voiceId = null;
    }
    if (typeof voiceId !== 'string' || !VOICE_ID_PATTERN.test(voiceId)) {
      throw E.notFound('That voice note is not available.');
    }

    const row = ctx.db.get<VoiceRow>('SELECT * FROM voice_notes WHERE id = ? AND owner_id = ?', voiceId, pub.owner_id);
    if (!row) throw E.notFound('That voice note is not available.');

    ctx.res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    const ok = await sendFile(ctx, join(voiceDir(ctx.cfg.dataDir), row.file), {
      cache: pub.passcode_hash ? 'private, no-store' : 'public, max-age=300',
      type: row.mime,
    });
    if (!ok) throw E.notFound('That voice note is not available.');
  });
}
