// Draws a contact sheet of illustrations so they can be looked at together.
//   node scripts/sheet.ts <out.png> [id | prefix* | category:name ...] [--open] [--cols=6] [--cell=220]
// With no filter every illustration is drawn. `--open` shows envelopes with their flap open.

import { writeFileSync } from 'node:fs';
import sharp, { type OverlayOptions } from 'sharp';
import { allDrafts } from '../art/index.ts';
import { standalone } from '../art/render.ts';

const args = process.argv.slice(2);
const out = args.find((a) => !a.startsWith('--') && a.endsWith('.png'));
if (!out) {
  console.error('Usage: node scripts/sheet.ts <out.png> [id | prefix* | category:name ...] [--open] [--cols=6] [--cell=220]');
  process.exit(1);
}
const flag = (name: string, def: number): number => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? Number(hit.split('=')[1]) : def;
};
const cols = flag('cols', 6);
const cell = flag('cell', 220);
const open = args.includes('--open');
const filters = args.filter((a) => !a.startsWith('--') && a !== out);

const all = allDrafts();
const picked = filters.length
  ? all.filter((d) =>
      filters.some((f) => (f.startsWith('category:') ? d.category === f.slice(9) : f.endsWith('*') ? d.id.startsWith(f.slice(0, -1)) : d.id === f)),
    )
  : all;

const label = 22;
const pad = 10;
const rows = Math.ceil(picked.length / cols);
const W = cols * (cell + pad) + pad;
const H = rows * (cell + label + pad) + pad;

const composites: OverlayOptions[] = [];
for (let i = 0; i < picked.length; i++) {
  const d = picked[i]!;
  const x = pad + (i % cols) * (cell + pad);
  const y = pad + Math.floor(i / cols) * (cell + label + pad);
  const svg = standalone(d, open ? 'open' : 'closed', `s${i}`);
  const img = await sharp(Buffer.from(svg), { density: 144 }).resize(cell - 16, cell - 16, { fit: 'inside' }).png().toBuffer();
  const meta = await sharp(img).metadata();
  composites.push({ input: img, left: x + Math.round((cell - (meta.width ?? 0)) / 2), top: y + Math.round((cell - (meta.height ?? 0)) / 2) });
  const tag = `${d.id}${d.tier === 'premium' ? ' *' : ''}`;
  const text = `<svg xmlns="http://www.w3.org/2000/svg" width="${cell}" height="${label}"><text x="${cell / 2}" y="15" font-family="DejaVu Sans, sans-serif" font-size="12" fill="#5f4f57" text-anchor="middle">${tag}</text></svg>`;
  composites.push({ input: Buffer.from(text), left: x, top: y + cell });
}

const frames = picked.map((_, i) => {
  const x = pad + (i % cols) * (cell + pad);
  const y = pad + Math.floor(i / cols) * (cell + label + pad);
  return `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="6" fill="#ffffff" stroke="#EAD9C5"/>`;
});
const base = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#FFF8F1"/>${frames.join('')}</svg>`);
// frames go under the pictures, so draw them first
const sheet = await sharp(base).composite(composites).png().toBuffer();
writeFileSync(out, sheet);
console.log(`${picked.length} illustrations -> ${out} (${W}x${H})`);
