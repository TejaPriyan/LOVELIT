// Draws a picture of every built-in template with a real browser, so the gallery shows what each one
// actually looks like (not an illustration of it). Needs Playwright and its Chromium:
//
//   node scripts/template-previews.ts                       writes public/previews/templates/<id>.webp, then run "npm run assets"
//   node scripts/template-previews.ts --sheet out.png       also writes a contact sheet of the first page of each template
//   node scripts/template-previews.ts --sheet out.png --pages     the sheet shows every page of every template
//   node scripts/template-previews.ts --no-write birthday-surprise     only the sheet, only these templates
//
// It bundles scripts/preview-entry.ts and a throw-away static server for public/ (fonts, textures). The
// pictures are drawn by shared/render.ts, the same code the studio, viewer and video renderer use.

import { createServer, type Server } from 'node:http';
import { mkdirSync, readFileSync, readdirSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import sharp, { type OverlayOptions } from 'sharp';
import { fontFaceCss } from '../shared/fonts.ts';
import type { AssetFull, ProjectDoc, TemplateMeta } from '../shared/types.ts';
import type { PreviewJob } from './preview-entry.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = join(ROOT, 'public');
const OUT = join(PUBLIC, 'previews', 'templates');
const WIDTH = 640;

const args = process.argv.slice(2);
const flagValue = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const sheetPath = flagValue('--sheet');
const everyPage = args.includes('--pages');
const writeFiles = !args.includes('--no-write');
const wanted = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--sheet');

interface Template extends TemplateMeta {
  doc: ProjectDoc;
}

function loadTemplates(): Template[] {
  const dir = join(ROOT, 'content', 'templates');
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Template)
    .filter((t) => wanted.length === 0 || wanted.includes(t.id));
}

function loadAssets(): Map<string, AssetFull> {
  const catalog = JSON.parse(readFileSync(join(ROOT, 'content', 'catalog.json'), 'utf8')) as { assets: AssetFull[] };
  return new Map(catalog.assets.map((a) => [a.id, a]));
}

const TYPES: Record<string, string> = { '.woff': 'font/woff', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.js': 'text/javascript', '.html': 'text/html; charset=utf-8' };

function serve(bundle: string): Promise<{ server: Server; port: number }> {
  const html = `<!doctype html><meta charset="utf-8"><style>${fontFaceCss('/fonts/')}html,body{margin:0;background:#fff}#stage{display:block}</style><div id="stage"></div><script src="/preview.js"></script>`;
  const server = createServer((req, res) => {
    const path = decodeURIComponent((req.url ?? '/').split('?')[0] as string);
    if (path === '/') {
      res.writeHead(200, { 'content-type': TYPES['.html'] as string }).end(html);
      return;
    }
    if (path === '/preview.js') {
      res.writeHead(200, { 'content-type': TYPES['.js'] as string }).end(bundle);
      return;
    }
    const file = normalize(join(PUBLIC, path));
    if (!file.startsWith(PUBLIC) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404).end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, port: (server.address() as { port: number }).port })));
}

function assetsFor(doc: ProjectDoc, all: Map<string, AssetFull>): PreviewJob['assets'] {
  const ids = new Set<string>();
  for (const p of doc.pages) for (const o of p.objects) if (o.type === 'asset') ids.add(o.asset);
  if (doc.mode === 'letter') ids.add(doc.letter.envelope);
  const out: PreviewJob['assets'] = {};
  for (const id of ids) {
    const a = all.get(id);
    if (a) out[id] = { id: a.id, w: a.w, h: a.h, kind: a.kind, slots: a.slots, ...(a.markup !== undefined ? { markup: a.markup } : {}), ...(a.layers ? { layers: a.layers } : {}) };
  }
  return out;
}

async function main(): Promise<void> {
  let chromium: typeof import('playwright').chromium;
  try {
    ({ chromium } = await import('playwright'));
  } catch {
    console.error('Playwright is not installed, so the pictures cannot be drawn. Install it with "npm install" (it is an optional dependency) and run "npx playwright install chromium".');
    process.exit(1);
  }

  const templates = loadTemplates();
  if (templates.length === 0) {
    console.error(`No template matches: ${wanted.join(', ')}`);
    process.exit(1);
  }
  const assets = loadAssets();
  const bundled = await build({ entryPoints: [join(ROOT, 'scripts', 'preview-entry.ts')], bundle: true, format: 'iife', platform: 'browser', target: 'es2022', write: false, logLevel: 'error' });
  const { server, port } = await serve(bundled.outputFiles[0]!.text);
  const browser = await chromium.launch(process.getuid?.() === 0 ? { args: ['--no-sandbox'] } : {});
  const sheetCells: { label: string; png: Buffer }[] = [];
  let problems = 0;
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 1800 }, deviceScaleFactor: 1 });
    const failures: string[] = [];
    page.on('pageerror', (e) => failures.push(String(e)));
    page.on('requestfailed', (r) => failures.push(`could not load ${r.url()}`));
    page.on('response', (r) => {
      if (r.status() >= 400) failures.push(`${r.status()} ${r.url()}`);
    });
    await page.goto(`http://127.0.0.1:${port}/`);
    if (writeFiles) mkdirSync(OUT, { recursive: true });

    for (const t of templates) {
      const jobs: { label: string; job: PreviewJob; primary: boolean }[] = [];
      if (t.doc.mode === 'letter') jobs.push({ label: `${t.id} (envelope)`, job: { doc: t.doc, assets: assetsFor(t.doc, assets), page: 0, kind: 'envelope', width: WIDTH, mode: 'edit' }, primary: true });
      const pageCount = everyPage || t.doc.mode !== 'letter' ? (everyPage ? t.doc.pages.length : 1) : 1;
      for (let i = 0; i < pageCount; i++) {
        jobs.push({ label: `${t.id} p${i + 1}`, job: { doc: t.doc, assets: assetsFor(t.doc, assets), page: i, kind: 'page', width: WIDTH, mode: 'edit' }, primary: t.doc.mode !== 'letter' && i === 0 });
      }
      for (const { label, job, primary } of jobs) {
        const before = failures.length;
        const info = await page.evaluate((j) => window.__preview.draw(j), job);
        if (!info.fontsReady) {
          console.error(`  ${label}: the fonts were not ready, so the picture would use the wrong letters`);
          problems++;
        }
        const png = await page.locator('#stage').screenshot({ type: 'png' });
        for (const f of failures.slice(before)) {
          console.error(`  ${label}: ${f}`);
          problems++;
        }
        if (primary && writeFiles) {
          const webp = await sharp(png).resize({ width: WIDTH }).webp({ quality: 82, effort: 5 }).toBuffer();
          writeFileSync(join(OUT, `${t.id}.webp`), webp);
          console.log(`  ${t.id.padEnd(28)} ${String(info.width)} x ${String(info.height)}  ${(webp.length / 1024).toFixed(0)} kB`);
        }
        if (sheetPath) sheetCells.push({ label, png });
      }
    }
  } finally {
    await browser.close();
    server.close();
  }

  if (sheetPath && sheetCells.length > 0) {
    const cell = 360;
    const labelH = 24;
    const cols = Math.min(5, sheetCells.length);
    const tiles = await Promise.all(sheetCells.map(async (c) => ({ label: c.label, buf: await sharp(c.png).resize({ width: cell, height: Math.round(cell * 1.4), fit: 'inside' }).png().toBuffer() })));
    const rowH = Math.round(cell * 1.4) + labelH + 12;
    const rows = Math.ceil(tiles.length / cols);
    const composites: OverlayOptions[] = [];
    tiles.forEach((t, i) => {
      const x = 12 + (i % cols) * (cell + 12);
      const y = 12 + Math.floor(i / cols) * rowH;
      composites.push({ input: t.buf, left: x, top: y });
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cell}" height="${labelH}"><text x="0" y="17" font-family="sans-serif" font-size="14" fill="#30262C">${t.label.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text></svg>`;
      composites.push({ input: Buffer.from(svg), left: x, top: y + Math.round(cell * 1.4) + 2 });
    });
    await sharp({ create: { width: cols * (cell + 12) + 12, height: rows * rowH + 12, channels: 3, background: '#d9d4cf' } }).composite(composites).png().toFile(sheetPath);
    console.log(`Contact sheet: ${sheetPath}`);
  }
  if (problems > 0) {
    console.error(`${problems} problem(s) while drawing. Fix them before relying on the pictures.`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
