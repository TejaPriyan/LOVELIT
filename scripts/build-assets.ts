// Builds the generated content that the server reads at start-up:
//   content/catalog.json          every illustration (drawings included) and the category list
//   content/templates/<id>.json   every template: its details and its project document
//   public/previews/assets/*.webp a small picture of every illustration (what the library shows)
//
// Illustrations are drawn by code (art/*.ts) and templates are written as code (scripts/templates.ts), so this
// is deterministic: the same sources always give the same files. Template pictures
// (public/previews/templates/*.webp) are not made here, because they need a browser and the bundled fonts;
// `npm run template-previews` makes them. A template without a picture is listed without one rather than
// with a broken image.
//
//   node scripts/build-assets.ts

import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { allDrafts } from '../art/index.ts';
import { standalone } from '../art/render.ts';
import { docSchema } from '../server/schema.ts';
import type { AssetCategoryId, AssetFull } from '../shared/types.ts';
import { buildTemplates } from './templates.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CONTENT = join(ROOT, 'content');
const PREVIEWS = join(ROOT, 'public', 'previews', 'assets');
const TEMPLATE_PREVIEWS = join(ROOT, 'public', 'previews', 'templates');

export const CATEGORIES: { id: AssetCategoryId; label: string }[] = [
  { id: 'flowers', label: 'Flowers' },
  { id: 'leaves', label: 'Leaves and sprigs' },
  { id: 'borders', label: 'Borders and wreaths' },
  { id: 'butterflies', label: 'Butterflies' },
  { id: 'ribbons', label: 'Ribbons' },
  { id: 'bows', label: 'Bows' },
  { id: 'envelopes', label: 'Envelopes' },
  { id: 'stamps', label: 'Stamps and seals' },
  { id: 'frames', label: 'Frames' },
  { id: 'paper', label: 'Paper and tape' },
  { id: 'characters', label: 'Little friends' },
  { id: 'celebration', label: 'Celebration' },
  { id: 'light', label: 'Light and sky' },
  { id: 'illustrations', label: 'Small drawings' },
];

async function main(): Promise<void> {
  mkdirSync(join(CONTENT, 'templates'), { recursive: true });
  mkdirSync(PREVIEWS, { recursive: true });
  mkdirSync(TEMPLATE_PREVIEWS, { recursive: true });

  // ---- illustrations ----
  for (const f of readdirSync(PREVIEWS)) if (f.endsWith('.webp')) rmSync(join(PREVIEWS, f));
  const drafts = allDrafts();
  const assets: AssetFull[] = [];
  for (const d of drafts) {
    // premium pictures are shown small: enough to see what the pack holds, not enough to use
    const side = d.tier === 'premium' ? 168 : 224;
    const svg = standalone(d, 'closed', 'pv');
    await sharp(Buffer.from(svg), { density: 192 }).resize(side, side, { fit: 'inside' }).webp({ quality: 84, alphaQuality: 90 }).toFile(join(PREVIEWS, `${d.id}.webp`));
    const full: AssetFull = {
      id: d.id,
      name: d.name,
      category: d.category,
      tags: d.tags,
      w: d.w,
      h: d.h,
      kind: d.kind,
      tier: d.tier,
      collection: d.collection,
      slots: d.slots,
      previewUrl: `/previews/assets/${d.id}.webp`,
      ...(d.markup !== undefined ? { markup: d.markup } : {}),
      ...(d.layers ? { layers: d.layers } : {}),
    };
    assets.push(full);
  }
  writeFileSync(join(CONTENT, 'catalog.json'), `${JSON.stringify({ version: 1, categories: CATEGORIES, assets })}\n`);

  // ---- templates ----
  for (const f of readdirSync(join(CONTENT, 'templates'))) if (f.endsWith('.json')) rmSync(join(CONTENT, 'templates', f));
  const known = new Set(assets.map((a) => a.id));
  let templateCount = 0;
  for (const t of buildTemplates()) {
    // a template must be a valid project and must only use drawings that exist
    const parsed = docSchema.safeParse(t.doc);
    if (!parsed.success) throw new Error(`Template ${t.meta.id} is not a valid project: ${parsed.error.issues[0]?.message} (${parsed.error.issues[0]?.path.join(' > ')})`);
    for (const p of t.doc.pages) for (const o of p.objects) if (o.type === 'asset' && !known.has(o.asset)) throw new Error(`Template ${t.meta.id} uses a missing illustration: ${o.asset}`);
    const hasPicture = existsSync(join(TEMPLATE_PREVIEWS, `${t.meta.id}.webp`));
    const meta = { ...t.meta, previewUrl: hasPicture ? `/previews/templates/${t.meta.id}.webp` : '' };
    writeFileSync(join(CONTENT, 'templates', `${t.meta.id}.json`), `${JSON.stringify({ ...meta, doc: t.doc })}\n`);
    templateCount += 1;
  }

  const free = assets.filter((a) => a.tier === 'free').length;
  console.log(`Built ${assets.length} illustrations (${free} free, ${assets.length - free} premium) and ${templateCount} templates.`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
