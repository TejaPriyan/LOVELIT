// Makes public/brand/og-default.jpg: the picture a link to the site shows when it is shared and has no wish of
// its own to show. It is drawn from the brand's own mark and bundled fonts, so it can be remade whenever the
// brand changes:  npm run brand-image   (needs Playwright and its Chromium)

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const font = (file: string): string => `data:font/woff;base64,${readFileSync(join(ROOT, 'public', 'fonts', file)).toString('base64')}`;

const html = `<!doctype html>
<html><head><meta charset="utf-8"><style>
@font-face { font-family: 'P'; src: url(${font('pagella.woff')}) format('woff'); }
@font-face { font-family: 'C'; src: url(${font('chorus.woff')}) format('woff'); }
@font-face { font-family: 'L'; src: url(${font('lora-italic.woff')}) format('woff'); font-style: italic; }
* { box-sizing: border-box; margin: 0; }
body { width: 1200px; height: 630px; overflow: hidden; background: #FFF8F1; position: relative; color: #30262C; }
.wash { position: absolute; border-radius: 50%; }
.w1 { width: 760px; height: 760px; right: -200px; top: -170px; background: radial-gradient(circle at 40% 40%, #F4DCE3 0%, rgba(244,220,227,0) 68%); }
.w2 { width: 620px; height: 620px; left: -220px; bottom: -330px; background: radial-gradient(circle at 60% 40%, #DDE8D6 0%, rgba(221,232,214,0) 70%); }
.w3 { width: 420px; height: 420px; left: 360px; top: -260px; background: radial-gradient(circle, #E9E0F4 0%, rgba(233,224,244,0) 70%); }
.card { position: absolute; inset: 34px; border: 2px solid #C98799; border-radius: 10px 36px 10px 36px; }
.card::after { content: ''; position: absolute; inset: 9px; border: 1px dashed rgba(201,135,153,.7); border-radius: 6px 30px 6px 30px; }
.text { position: absolute; left: 96px; top: 150px; width: 700px; }
.word { font-family: 'P'; font-size: 92px; letter-spacing: .2em; color: #8B4F63; line-height: 1; }
.tag { font-family: 'C'; font-size: 64px; line-height: 1.2; color: #8B4F63; margin-top: 44px; }
.sub { font-family: 'L'; font-style: italic; font-size: 30px; color: #5a4a52; margin-top: 30px; }
.mark { position: absolute; right: 118px; top: 148px; width: 300px; height: 300px; transform: rotate(-5deg); filter: drop-shadow(0 18px 18px rgba(139,79,99,.25)); }
</style></head><body>
<div class="wash w1"></div><div class="wash w2"></div><div class="wash w3"></div>
<div class="card"></div>
<div class="text"><div class="word">LOVELIT</div><div class="tag">Some feelings deserve more than a message.</div><div class="sub">Make something they will remember.</div></div>
<svg class="mark" viewBox="0 0 32 32" aria-hidden="true">
${readFileSync(join(ROOT, 'public', 'favicon.svg'), 'utf8').replace(/^[\s\S]*?<title>.*?<\/title>/, '').replace('</svg>', '')}
</svg>
</body></html>`;

const { chromium } = await import('playwright');
const dir = join(tmpdir(), 'lovelit-brand');
mkdirSync(dir, { recursive: true });
const page = join(dir, 'og.html');
writeFileSync(page, html);

const browser = await chromium.launch({ args: process.getuid?.() === 0 ? ['--no-sandbox'] : [] });
try {
  const p = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await p.goto(`file://${page}`);
  await p.evaluate(() => document.fonts.ready);
  mkdirSync(join(ROOT, 'public', 'brand'), { recursive: true });
  await p.screenshot({ path: join(ROOT, 'public', 'brand', 'og-default.jpg'), type: 'jpeg', quality: 88 });
  console.log('Wrote public/brand/og-default.jpg (1200 x 630).');
} finally {
  await browser.close();
}
