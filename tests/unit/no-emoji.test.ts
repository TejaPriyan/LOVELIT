// LOVELIT does not use emoji anywhere: not in the interface, the illustrations, the templates, the
// sample text, the documents or the code. Every picture is drawn, every symbol is a drawn icon.
// This test reads every text file in the project so a stray emoji cannot arrive unnoticed.
//
// Characters are built from code points below, so this file contains no emoji itself.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ALLOWED, PICTOGRAPH, pictographsIn } from '../tools/pictograph.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SKIP_DIRS = new Set(['node_modules', 'dist', 'data', 'output', '.git', 'fonts', 'previews', 'textures', '_recovered']);
const TEXT = new Set(['.ts', '.tsx', '.css', '.html', '.json', '.md', '.svg', '.txt', '.py', '.example', '.js', '.cjs', '.mjs', '']);

const ch = (...codes: number[]) => String.fromCodePoint(...codes);

function* files(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const path = join(dir, name);
    const info = statSync(path);
    if (info.isDirectory()) yield* files(path);
    else if (TEXT.has(extname(name)) && info.size < 5_000_000) yield path;
  }
}

test('no file in the project contains an emoji or a pictograph', () => {
  const found: string[] = [];
  let scanned = 0;
  for (const file of files(ROOT)) {
    scanned++;
    const text = readFileSync(file, 'utf8');
    if (pictographsIn(text).length === 0) continue;
    for (const m of text.matchAll(PICTOGRAPH)) {
      if (ALLOWED.has(m[0])) continue;
      const line = text.slice(0, m.index).split('\n').length;
      found.push(`${relative(ROOT, file)}:${line} ${pictographsIn(m[0])[0]}`);
    }
  }
  assert.ok(scanned > 20, `only ${scanned} files were scanned, so the scan is not looking in the right place`);
  assert.deepEqual(found, [], `Emoji or pictographs found:\n  ${found.slice(0, 20).join('\n  ')}`);
});

test('the scan would catch an emoji (it is not silently matching nothing)', () => {
  const emoji = [
    `party ${ch(0x1f389)}`,
    `heart ${ch(0x2764, 0xfe0f)}`,
    `star ${ch(0x2605)}`,
    `check ${ch(0x2714)}`,
    `joined ${ch(0x1f469, 0x200d, 0x1f4bb)}`,
  ];
  for (const sample of emoji) assert.ok(sample.match(PICTOGRAPH)?.some((c) => !ALLOWED.has(c)), sample);
  const ordinary = [`${ch(0xa9)} 2026`, `Lovelit${ch(0x2122)}`, `${ch(0x20b9)}19`, `caf${ch(0xe9)}`, ch(0x928, 0x92e, 0x938, 0x94d, 0x924, 0x947)];
  for (const sample of ordinary) assert.ok(!sample.match(PICTOGRAPH)?.some((c) => !ALLOWED.has(c)), sample);
});
