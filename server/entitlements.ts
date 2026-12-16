// Entitlements: which premium collections a person owns. Purchases and admin grants write rows;
// everything that serves premium content reads them from here, on the server, every time.

import { COLLECTIONS } from '../shared/collections.ts';
import type { Db } from './db.ts';
import { newId } from './security.ts';

export const ALL_COLLECTION_IDS: readonly string[] = COLLECTIONS.map((c) => c.id);

export function entitledCollections(db: Db, principalId: string, allFree = false): Set<string> {
  if (allFree) return new Set(ALL_COLLECTION_IDS);
  const rows = db.all<{ collection_id: string }>('SELECT collection_id FROM entitlements WHERE principal_id = ? AND revoked_at IS NULL', principalId);
  return new Set(rows.map((r) => r.collection_id));
}

/** Grants a collection once. The unique index makes a repeated grant a no-op. Returns true when new. */
export function grantCollection(db: Db, principalId: string, collectionId: string, meta: { productId?: string; orderId?: string; source: 'purchase' | 'admin' | 'simulated' }): boolean {
  const r = db.run(
    'INSERT OR IGNORE INTO entitlements (id, principal_id, collection_id, product_id, order_id, source, granted_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    newId('ent'),
    principalId,
    collectionId,
    meta.productId ?? null,
    meta.orderId ?? null,
    meta.source,
    Date.now(),
  );
  return r.changes > 0;
}

export function revokeCollection(db: Db, principalId: string, collectionId: string): boolean {
  return db.run('UPDATE entitlements SET revoked_at = ? WHERE principal_id = ? AND collection_id = ? AND revoked_at IS NULL', Date.now(), principalId, collectionId).changes > 0;
}
