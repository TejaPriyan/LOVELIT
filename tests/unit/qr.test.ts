// The QR encoder is checked two ways: its structure is inspected here, and the finished picture is read
// back by OpenCV's QR decoder (an independent implementation). If the decoder reads a different text,
// or no text, the code is wrong.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import { encodeQr, qrSvg } from '../../shared/qr.ts';

const DECODER = ['import sys, cv2', 'img = cv2.imread(sys.argv[1], cv2.IMREAD_GRAYSCALE)', 'text, pts, _ = cv2.QRCodeDetector().detectAndDecode(img)', 'sys.stdout.write(text)'].join('\n');

const haveDecoder = spawnSync('python3', ['-I', '-c', 'import cv2'], { encoding: 'utf8' }).status === 0;

async function decode(text: string, opts: { margin?: number } = {}): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), 'qr-'));
  try {
    const qr = encodeQr(text);
    const png = await sharp(Buffer.from(qrSvg(qr, { margin: opts.margin ?? 4 })), { density: 144 }).flatten({ background: '#ffffff' }).png().toBuffer();
    const file = join(dir, 'code.png');
    writeFileSync(file, png);
    const r = spawnSync('python3', ['-I', '-c', DECODER, file], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('the smallest version that fits is chosen, and sizes follow the standard', () => {
  assert.equal(encodeQr('hi').version, 1);
  assert.equal(encodeQr('hi').size, 21);
  assert.equal(encodeQr('x'.repeat(14)).version, 1); // version 1 at level M holds 14 bytes
  assert.equal(encodeQr('x'.repeat(15)).version, 2);
  assert.equal(encodeQr('x'.repeat(213)).version, 10);
  assert.equal(encodeQr('x'.repeat(214)).version, 11);
  assert.equal(encodeQr('x'.repeat(14)).size, 21);
  assert.equal(encodeQr('x'.repeat(100)).size, 17 + 4 * encodeQr('x'.repeat(100)).version);
});

test('text that is too long is refused with a clear message', () => {
  assert.throws(() => encodeQr('x'.repeat(400)), /too long/);
});

test('the three finder patterns and the timing lines are where the standard puts them', () => {
  const qr = encodeQr('https://example.org/w/abc');
  const m = qr.modules;
  const finder = (x0: number, y0: number) => {
    for (let dy = 0; dy < 7; dy++) {
      for (let dx = 0; dx < 7; dx++) {
        const ring = Math.max(Math.abs(dx - 3), Math.abs(dy - 3));
        const dark = ring !== 2;
        assert.equal(m[y0 + dy]![x0 + dx], dark, `finder at ${x0},${y0} module ${dx},${dy}`);
      }
    }
  };
  finder(0, 0);
  finder(qr.size - 7, 0);
  finder(0, qr.size - 7);
  for (let i = 8; i < qr.size - 8; i++) {
    assert.equal(m[6]![i], i % 2 === 0, `horizontal timing at ${i}`);
    assert.equal(m[i]![6], i % 2 === 0, `vertical timing at ${i}`);
  }
  assert.equal(m[qr.size - 8]![8], true, 'the fixed dark module');
});

test('the same text always gives the same code', () => {
  assert.deepEqual(encodeQr('https://example.org/w/abc').modules, encodeQr('https://example.org/w/abc').modules);
});

test('the svg is one path, with a quiet zone, and carries no script', () => {
  const svg = qrSvg(encodeQr('https://example.org/w/abc'), { title: 'A <b>link</b>' });
  assert.match(svg, /^<svg [^>]*viewBox="0 0 \d+ \d+"/);
  assert.equal((svg.match(/<path /g) ?? []).length, 1);
  assert.doesNotMatch(svg, /<script|onload|<b>/);
});

for (const text of [
  'https://lovelit.example/w/Ab3dEf9hJkLmNpQrStUv',
  'http://127.0.0.1:3000/w/k7Hq2mXz9PvTnR4sWbYc8dGa',
  'https://wishes.example.com/w/abcdefghijklmnopqrstuvwx?utm_source=qr&utm_medium=print&utm_campaign=wedding-2026',
  'Hello, éè ₹ and a longer piece of text so that the symbol grows to a larger version than the smallest, up to version eight or so, 1234567890',
  'x'.repeat(200),
]) {
  test(`an independent decoder reads back: ${text.slice(0, 48)}${text.length > 48 ? '...' : ''} (${text.length} chars)`, { skip: haveDecoder ? false : 'python3 with OpenCV (cv2) is not installed here, so this check could not run' }, async () => {
    assert.equal(await decode(text), text);
  });
}
