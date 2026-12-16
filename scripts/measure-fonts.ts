// Compares the rough text-width estimate in shared/textlayout.ts (used by tests and as a first guess before
// fonts load) with what a real browser measures for each bundled font, and suggests the `avg` to put in
// shared/fonts.ts. Run it after adding or swapping a font file:
//
//   node scripts/measure-fonts.ts
//
// Needs Playwright and its Chromium. It does not change any file.

import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FONTS, fontFaceCss, cssFont } from '../shared/fonts.ts';
import { approxMeasure } from '../shared/textlayout.ts';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const SAMPLE = [
  'Happy birthday to someone who makes ordinary days brighter.',
  'I have been trying to find the right way to say this, and every draft sounds smaller than what I mean.',
  'For the quiet kindnesses, the ones nobody asked for and almost nobody noticed. It meant more than I can say.',
  'Wherever you are tonight, look up. The same moon that is in my window is in yours.',
  'Pressed between the pages so they last. Add a few lines about this day, the way you would tell it to a friend.',
  'With love, always. Thank you for being in my story. Kept, always. Make a wish, then blow out the candles.',
].join(' ');

async function main(): Promise<void> {
  let chromium: typeof import('playwright').chromium;
  try {
    ({ chromium } = await import('playwright'));
  } catch {
    console.error('Playwright is not installed.');
    process.exit(1);
  }
  const html = `<!doctype html><meta charset="utf-8"><style>${fontFaceCss('/fonts/')}</style><body>x</body>`;
  const server = createServer((req, res) => {
    const path = decodeURIComponent((req.url ?? '/').split('?')[0] as string);
    if (path === '/') return void res.writeHead(200, { 'content-type': 'text/html' }).end(html);
    const file = normalize(join(PUBLIC, path));
    if (!file.startsWith(PUBLIC) || !existsSync(file) || !statSync(file).isFile()) return void res.writeHead(404).end();
    res.writeHead(200, { 'content-type': 'font/woff' }).end(readFileSync(file));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const port = (server.address() as { port: number }).port;
  const browser = await chromium.launch(process.getuid?.() === 0 ? { args: ['--no-sandbox'] } : {});
  try {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${port}/`);
    console.log('font          weight  estimate  browser  ratio   suggested avg (now)');
    for (const f of FONTS) {
      for (const face of f.faces.filter((x) => !x.italic)) {
        const weight = Array.isArray(face.weight) ? 400 : face.weight;
        const css = cssFont(f.key, weight, false, 100);
        const measured = await page.evaluate(
          async ({ css: font, text }) => {
            await document.fonts.load(font, text);
            const c = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
            c.font = font;
            return c.measureText(text).width;
          },
          { css, text: SAMPLE },
        );
        const estimate = approxMeasure(SAMPLE, { key: f.key, weight, italic: false, size: 100 });
        // the estimate is linear in avg except for spaces, so solve for the avg that would match
        const spaces = [...SAMPLE].filter((ch) => ch === ' ').length;
        const wide = estimate / 100 - 0.28 * spaces;
        const fitted = f.avg * ((measured / 100 - 0.28 * spaces) / wide);
        console.log(`${f.key.padEnd(12)}  ${String(weight).padEnd(6)}  ${(estimate / 100).toFixed(1).padStart(8)}  ${(measured / 100).toFixed(1).padStart(7)}  ${(measured / estimate).toFixed(3)}   ${fitted.toFixed(3)} (${f.avg})`);
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
