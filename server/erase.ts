// Erasing what a person made. Used when an account is deleted and when the work of an abandoned
// guest is cleared (server/retention.ts).

import { rmSync } from 'node:fs';
import { join } from 'node:path';
import type { AppT } from './app-types.ts';

/**
 * Removes a principal's pictures, wishes, drafts, videos, cart and sessions, and the files behind them.
 * Orders and payment records are not touched: they are financial records and hold no personal content.
 * `alsoInTransaction` runs in the same database transaction, so a caller can change the account row
 * together with its content and never leave one half done. Safe to run again on the same principal.
 */
export function eraseContent(app: AppT, principalId: string, alsoInTransaction?: () => void): void {
  const { db, cfg } = app;
  const media = db.all<{ file: string; thumb_file: string }>('SELECT file, thumb_file FROM media WHERE owner_id = ?', principalId);
  const voices = db.all<{ file: string }>('SELECT file FROM voice_notes WHERE owner_id = ?', principalId);
  // the share-preview pictures are made from the wish itself, so they go with it
  const previews = db.all<{ preview_file: string }>('SELECT preview_file FROM publications WHERE owner_id = ? AND preview_file IS NOT NULL', principalId);
  // stops anything being made and removes the finished video files
  app.render.removeAllFor(principalId);
  const now = Date.now();
  db.tx(() => {
    // a link that is erased keeps its row, so a visitor is told it was taken down rather than "not found"
    db.run("UPDATE publications SET status = 'revoked', revoked_at = COALESCE(revoked_at, ?), revoked_reason = COALESCE(revoked_reason, 'removed with its owner''s work'), snapshot = '{}', preview_file = NULL, unlock_at = NULL, passcode_hint = '', passcode_hash = NULL, allow_signing = 0, sign_token = NULL WHERE owner_id = ?", now, principalId);
    db.run('DELETE FROM publication_media WHERE publication_id IN (SELECT id FROM publications WHERE owner_id = ?)', principalId);
    db.run('DELETE FROM publication_replies WHERE publication_id IN (SELECT id FROM publications WHERE owner_id = ?)', principalId);
    db.run('DELETE FROM publication_signatures WHERE publication_id IN (SELECT id FROM publications WHERE owner_id = ?)', principalId);
    db.run('DELETE FROM voice_notes WHERE owner_id = ?', principalId);
    db.run("UPDATE projects SET deleted_at = COALESCE(deleted_at, ?), doc = '{}', title = '' WHERE owner_id = ?", now, principalId);
    db.run('UPDATE media SET deleted_at = COALESCE(deleted_at, ?) WHERE owner_id = ?', now, principalId);
    db.run('DELETE FROM cart_items WHERE principal_id = ?', principalId);
    db.run('DELETE FROM sessions WHERE principal_id = ?', principalId);
    alsoInTransaction?.();
  });
  for (const m of media) {
    for (const f of [m.file, m.thumb_file]) rmSync(join(cfg.mediaDir, f), { force: true });
  }
  for (const v of voices) rmSync(join(cfg.dataDir, 'voice', v.file), { force: true });
  for (const p of previews) rmSync(join(cfg.previewsDir, p.preview_file), { force: true });
}
