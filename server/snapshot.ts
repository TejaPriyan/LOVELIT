// The snapshot of a wish: the document with editor-only parts removed, the illustrations it uses
// (as complete drawings, so the viewer needs no catalogue), and the size of each picture.
//
// Publishing stores it behind a public link and the video renderer hands it to a headless browser.
// Both must apply the same rules, so the checks live here once: premium content needs the matching
// purchase, every illustration must still exist, and every picture must belong to the person
// asking and still be in their library.

import { PRESET_BY_ID } from '../shared/anim.ts';
import { COLLECTION_BY_ID } from '../shared/collections.ts';
import { usedAssetIds, usedMediaIds } from '../shared/scene.ts';
import type { EmbeddedAsset, ProjectDoc } from '../shared/types.ts';
import type { Content } from './content.ts';
import { entitledCollections } from './entitlements.ts';
import type { Db } from './db.ts';
import { E } from './http.ts';
import { parseDoc } from './schema.ts';

export interface PublishedWish {
  v: 1;
  title: string;
  doc: ProjectDoc;
  assets: Record<string, EmbeddedAsset>;
  media: Record<string, { w: number; h: number }>;
}

export const MAX_SNAPSHOT_BYTES = 8_000_000;

export function packNames(ids: Iterable<string>): string {
  return [...ids].map((c) => COLLECTION_BY_ID[c]?.name ?? c).join(', ');
}

/** The premium collections a document needs, and the illustrations it names that do not exist. */
export function needsOf(content: Content, doc: ProjectDoc): { collections: Set<string>; missing: string[] } {
  const collections = new Set<string>();
  const missing: string[] = [];
  for (const id of usedAssetIds(doc)) {
    const a = content.assets.get(id);
    if (!a) missing.push(id);
    else if (a.tier === 'premium' && a.collection) collections.add(a.collection);
  }
  for (const p of doc.pages) {
    for (const o of p.objects) if (o.anim) addPreset(collections, o.anim.preset);
    for (const f of p.fx) addPreset(collections, f.preset);
  }
  return { collections, missing };
}

function addPreset(into: Set<string>, preset: string): void {
  const c = PRESET_BY_ID[preset]?.collection;
  if (c) into.add(c);
}

/**
 * Checks a document for use in a public page or a video and builds its snapshot.
 * Throws an HttpError that says what to fix.
 */
export function buildSnapshot(db: Db, content: Content, principalId: string, input: unknown, allFree = false): { snapshot: PublishedWish; json: string } {
  let doc: ProjectDoc;
  try {
    doc = parseDoc(input).doc;
  } catch (err) {
    throw E.badRequest(err instanceof Error ? err.message : 'This project is not valid.');
  }

  const needs = needsOf(content, doc);
  if (needs.missing.length) throw E.conflict(`This project uses an illustration that no longer exists (${needs.missing[0]}). Replace or delete it and try again.`, { assetId: needs.missing[0] });
  const owned = entitledCollections(db, principalId, allFree);
  const lacking = [...needs.collections].filter((c) => !owned.has(c));
  if (lacking.length) throw E.payment(`This project uses content from ${packNames(lacking)}. Add ${lacking.length > 1 ? 'those packs' : 'that pack'} from the shop to share or export it.`, { collections: lacking });

  // pictures: each must be the sender's own, and still in their library
  const media: PublishedWish['media'] = {};
  for (const id of usedMediaIds(doc)) {
    const row = db.get<{ width: number; height: number }>('SELECT width, height FROM media WHERE id = ? AND owner_id = ? AND deleted_at IS NULL', id, principalId);
    if (!row) throw E.conflict('A picture in this project is no longer in your library. Replace it and try again.', { mediaId: id });
    media[id] = { w: row.width, h: row.height };
  }

  // editor-only parts do not leave the editor: hidden items, empty picture slots, layer names
  const clean: ProjectDoc = structuredClone(doc);
  for (const page of clean.pages) {
    page.objects = page.objects
      .filter((o) => !o.hidden && !(o.type === 'image' && o.mediaId === ''))
      .map((o) => ({ ...o, name: '', locked: false }));
  }

  const assets: PublishedWish['assets'] = {};
  for (const id of usedAssetIds(clean)) {
    const a = content.assets.get(id);
    if (!a) continue;
    assets[id] = { id: a.id, w: a.w, h: a.h, kind: a.kind, slots: a.slots, ...(a.markup !== undefined ? { markup: a.markup } : {}), ...(a.layers ? { layers: a.layers } : {}) };
  }

  const snapshot: PublishedWish = { v: 1, title: clean.title, doc: clean, assets, media };
  const json = JSON.stringify(snapshot);
  if (Buffer.byteLength(json) > MAX_SNAPSHOT_BYTES) throw E.tooLarge('This project is too large to share. Remove a few items or pictures and try again.');
  return { snapshot, json };
}
