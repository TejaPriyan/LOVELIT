// What happens to work that nobody can reach any more.
//
// A guest has no email address, so the browser's cookie is the only way back to their work. When that
// session is gone (it expired, or the person signed in to an account and chose to leave the guest work
// behind) nobody can open, change, unpublish or delete it. Once such a guest has not been seen for
// GUEST_GRACE_DAYS, their work is erased and so is every link they shared, rather than staying on the
// server for good with no owner able to take it down. The wish page then says the link was removed.
//
// Guests who paid for something keep their order and access records (they are financial records);
// only the content is erased.

import type { AppT } from './app-types.ts';
import { eraseContent } from './erase.ts';

export const GUEST_GRACE_DAYS = 30;
const BATCH = 100;

export interface PurgeResult {
  /** guests whose pictures, drafts, links and videos were erased */
  erased: number;
  /** empty guest records removed */
  removed: number;
}

export function purgeAbandonedGuests(app: AppT, now = Date.now(), graceDays = GUEST_GRACE_DAYS): PurgeResult {
  const { db } = app;
  const cutoff = now - graceDays * 86_400_000;
  // A guest is abandoned when no session can reach them (expired sessions are deleted by the housekeeping run).
  const idle = `p.kind = 'guest' AND p.last_seen_at < ? AND NOT EXISTS (SELECT 1 FROM sessions s WHERE s.principal_id = p.id AND s.expires_at > ?)`;

  const withContent = db.all<{ id: string }>(
    `SELECT p.id FROM principals p
      WHERE ${idle}
        AND ( EXISTS (SELECT 1 FROM projects x WHERE x.owner_id = p.id AND x.deleted_at IS NULL)
           OR EXISTS (SELECT 1 FROM media x WHERE x.owner_id = p.id AND x.deleted_at IS NULL)
           OR EXISTS (SELECT 1 FROM voice_notes x WHERE x.owner_id = p.id)
           OR EXISTS (SELECT 1 FROM publications x WHERE x.owner_id = p.id AND (x.status <> 'revoked' OR x.snapshot <> '{}'))
           OR EXISTS (SELECT 1 FROM render_jobs x WHERE x.owner_id = p.id) )
      LIMIT ${BATCH}`,
    cutoff,
    now,
  );
  for (const g of withContent) eraseContent(app, g.id);

  // a guest with nothing left that refers to them is only a row
  const removed = db.run(
    `DELETE FROM principals AS p
      WHERE ${idle}
        AND NOT EXISTS (SELECT 1 FROM projects x WHERE x.owner_id = p.id)
        AND NOT EXISTS (SELECT 1 FROM media x WHERE x.owner_id = p.id)
        AND NOT EXISTS (SELECT 1 FROM voice_notes x WHERE x.owner_id = p.id)
        AND NOT EXISTS (SELECT 1 FROM publications x WHERE x.owner_id = p.id)
        AND NOT EXISTS (SELECT 1 FROM render_jobs x WHERE x.owner_id = p.id)
        AND NOT EXISTS (SELECT 1 FROM orders x WHERE x.principal_id = p.id)
        AND NOT EXISTS (SELECT 1 FROM entitlements x WHERE x.principal_id = p.id)`,
    cutoff,
    now,
  ).changes;

  return { erased: withContent.length, removed };
}
