// Puts the shop's products into the database. Existing products are left exactly as they are, so a
// price an administrator has changed is never overwritten by a restart.

import { PRODUCT_SEEDS } from '../shared/collections.ts';
import type { Db } from './db.ts';

export const PRODUCT_LICENSE =
  'LOVELIT original artwork. Use it in your own wishes, picture exports, videos and published pages. You may not resell, redistribute or upload the artwork files themselves.';

/** Returns how many products were added. */
export function seedProducts(db: Db): number {
  const now = Date.now();
  let added = 0;
  db.tx(() => {
    for (const p of PRODUCT_SEEDS) {
      const r = db.run(
        "INSERT OR IGNORE INTO products (id, name, blurb, price_paise, currency, category, collections, preview_asset, license, active, sort, updated_at) VALUES (?, ?, ?, ?, 'INR', ?, ?, ?, ?, 1, ?, ?)",
        p.id,
        p.name,
        p.blurb,
        p.pricePaise,
        p.category,
        JSON.stringify(p.collections),
        p.previewAsset,
        PRODUCT_LICENSE,
        p.sort,
        now,
      );
      added += r.changes;
    }
  });
  return added;
}
