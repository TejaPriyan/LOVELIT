import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { canBold, canItalic, FONT_BY_KEY, FONTS, fontFaceCss, fontStack, nearestStyle } from '../../shared/fonts.ts';
import { resolveMarkup, slotDefaults } from '../../shared/markup.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

test('every font face in the registry has its file on disk, and a licence is shipped', () => {
  for (const f of FONTS) for (const face of f.faces) assert.ok(existsSync(join(ROOT, 'public', 'fonts', face.file)), `${f.key}: ${face.file}`);
  assert.ok(existsSync(join(ROOT, 'public', 'fonts', 'licenses', 'OFL-1.1.txt')));
  assert.ok(existsSync(join(ROOT, 'public', 'fonts', 'licenses', 'GUST-FONT-LICENSE.txt')));
});

test('only real faces are offered: no bold or italic is ever faked', () => {
  assert.equal(canBold('pagella', false), false);
  assert.equal(canItalic('pagella', 400), true);
  assert.equal(canBold('sans', false), true);
  assert.equal(canBold('sans', true), false, 'there is no bold italic file for the sans');
  assert.equal(canBold('lora', false), true);
  assert.equal(canItalic('lora', 700), true);
  assert.equal(canItalic('chorus', 400), false);
  assert.deepEqual(nearestStyle('chorus', 700, true), { weight: 400, italic: false });
  assert.deepEqual(nearestStyle('sans', 700, true), { weight: 700, italic: false });
});

test('font-face css lists every face and every stack ends in a generic family', () => {
  const css = fontFaceCss('/fonts/');
  for (const f of FONTS) for (const face of f.faces) assert.ok(css.includes(`/fonts/${face.file}`), face.file);
  for (const f of FONTS) assert.match(fontStack(f.key), /(serif|sans-serif|monospace)$/);
  assert.ok(FONT_BY_KEY.lora);
});

test('markup: slots, shades and unique ids', () => {
  const out = resolveMarkup('<g id="@@a"><path fill="{{petal}}"/><path fill="{{petal|d20}}"/><path fill="{{leaf|l50}}"/><use href="#@@a"/></g>', { petal: '#ff0000', leaf: 'not a colour' }, { petal: '#000000', leaf: '#00ff00' }, 'x1');
  assert.match(out, /id="x1-a"/);
  assert.match(out, /href="#x1-a"/);
  assert.match(out, /fill="#ff0000"/);
  assert.match(out, /fill="#cc0000"/);
  assert.match(out, /fill="#80ff80"/, 'an invalid override is ignored and the default is used');
  assert.doesNotMatch(out, /\{\{|@@/);
  assert.deepEqual(slotDefaults([{ key: 'a', default: '#111111' }]), { a: '#111111' });
});

test('markup: a prefix cannot inject attributes', () => {
  assert.doesNotMatch(resolveMarkup('id="@@x"', undefined, {}, 'a" onload="x'), /onload="x/);
});
