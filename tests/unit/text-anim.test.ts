import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ENVELOPE_TOTAL, envelopeState, fxParticles, newAnim, pageDuration, poseAt, PRESETS, PRESET_BY_ID, presetsFor } from '../../shared/anim.ts';
import { layoutText, typedLines, type Measure } from '../../shared/textlayout.ts';
import { newTextObject } from '../../shared/scene.ts';
import type { FxSpec } from '../../shared/types.ts';

const tenPerChar: Measure = (text) => text.length * 10;
const box = (over: Parameters<typeof newTextObject>[0]) => newTextObject({ size: 10, lineHeight: 1.5, w: 100, align: 'left', ...over });

test('text wraps at word boundaries and keeps explicit line breaks', () => {
  const l = layoutText(box({ text: 'one two three\nfour' }), tenPerChar);
  assert.deepEqual(l.lines.map((x) => x.text), ['one two', 'three', 'four']);
  assert.equal(l.chars, 'one two'.length + 'three'.length + 'four'.length);
});

test('a word wider than the box is broken between letters, never lost', () => {
  const l = layoutText(box({ text: 'abcdefghijklmnopqrstuvwxyz ok' }), tenPerChar);
  assert.deepEqual(l.lines.map((x) => x.text), ['abcdefghij', 'klmnopqrst', 'uvwxyz ok']);
  assert.ok(l.lines.every((x) => x.width <= 100), 'every line fits');
});

test('alignment, padding, line height and total height', () => {
  const c = layoutText(box({ text: 'abcd', align: 'center', padding: 8, w: 100 }), tenPerChar);
  assert.equal(c.lines[0]!.x, 8 + (84 - 40) / 2);
  const r = layoutText(box({ text: 'abcd', align: 'right', padding: 0 }), tenPerChar);
  assert.equal(r.lines[0]!.x, 60);
  const two = layoutText(box({ text: 'a\nb', padding: 4 }), tenPerChar);
  assert.equal(two.lineHeight, 15);
  assert.equal(two.height, 4 * 2 + 2 * 15);
  assert.ok(two.lines[1]!.baseline > two.lines[0]!.baseline);
  assert.ok(Math.abs(two.lines[1]!.baseline - two.lines[0]!.baseline - 15) < 1e-9);
});

test('empty text still has one line, so an empty box can be selected and typed into', () => {
  const l = layoutText(box({ text: '' }), tenPerChar);
  assert.equal(l.lines.length, 1);
  assert.equal(l.height, 15);
});

test('the typing animation reveals letters across lines in order', () => {
  const l = layoutText(box({ text: 'one two three' }), tenPerChar);
  assert.deepEqual(typedLines(l, 0), ['', '']);
  assert.deepEqual(typedLines(l, 1), ['one two', 'three']);
  const half = typedLines(l, 0.5).join('|');
  assert.ok(half.startsWith('one') && half.length < 13, half);
});

test('every preset has a label and a duration, and premium ones name their pack', () => {
  assert.ok(PRESETS.length >= 18);
  for (const p of PRESETS) {
    assert.ok(p.label && p.blurb, p.id);
    if (p.kind === 'entrance') assert.ok(p.duration > 0, p.id);
  }
  const packs = new Set(PRESETS.map((p) => p.collection).filter(Boolean));
  assert.deepEqual([...packs].sort(), ['butterfly-animation', 'cinematic-animation']);
  assert.ok(presetsFor('text').some((p) => p.id === 'typewriter'));
  assert.ok(!presetsFor('asset').some((p) => p.id === 'typewriter'));
});

test('an entrance is hidden before it starts, complete after it ends, and fades in between', () => {
  const a = newAnim('fade', 1000);
  assert.equal(poseAt(a, 0).opacity, 0);
  assert.equal(poseAt(a, 1000).opacity, 0);
  const mid = poseAt(a, 1000 + a.duration / 2).opacity;
  assert.ok(mid > 0 && mid < 1);
  assert.deepEqual(poseAt(a, 1000 + a.duration), poseAt(a, 99999));
  assert.equal(poseAt(a, 99999).opacity, 1);
  assert.equal(poseAt(null, 5).opacity, 1);
});

test('every entrance preset ends at rest (fully visible, unmoved, unclipped)', () => {
  for (const p of PRESETS.filter((x) => x.kind === 'entrance')) {
    const done = poseAt(newAnim(p.id, 200), 200 + p.duration + 50);
    assert.equal(done.opacity, 1, p.id);
    assert.ok(Math.abs(done.dx) < 0.5 && Math.abs(done.dy) < 0.5, p.id);
    assert.equal(done.scale, 1, p.id);
    assert.ok(Math.abs(done.rot) < 0.5, p.id);
    assert.equal(done.wipe, 1, p.id);
    assert.equal(done.chars, 1, p.id);
    assert.equal(done.ribbon, false, p.id);
  }
});

test('the typewriter reveals text gradually, and wipes grow from nothing', () => {
  const t = newAnim('typewriter', 0, 40);
  assert.equal(poseAt(t, 0).chars, 0);
  assert.ok(poseAt(t, t.duration / 2).chars > 0.3 && poseAt(t, t.duration / 2).chars < 0.7);
  const w = newAnim('ribbon-reveal', 0);
  assert.equal(poseAt(w, 0).wipe, 0);
  assert.ok(poseAt(w, w.duration / 2).ribbon);
});

test('ambient presets move forever and never hide the object', () => {
  for (const id of ['float', 'sway', 'heartbeat', 'wiggle', 'sparkle-pulse']) {
    const a = newAnim(id, 0);
    const seen = new Set<string>();
    for (let t = 0; t < 8000; t += 83) {
      const p = poseAt(a, t);
      assert.equal(p.opacity, 1, id);
      seen.add(`${p.dy.toFixed(2)},${p.rot.toFixed(2)},${p.scale.toFixed(3)},${p.glow.toFixed(2)}`);
    }
    assert.ok(seen.size > 3, `${id} should animate across time`);
  }
});

test('page duration covers the last entrance plus the hold, and has a floor', () => {
  const o = { ...newTextObject(), anim: newAnim('fade', 3000) };
  assert.equal(pageDuration({ objects: [o], fx: [], hold: 1000 }), 3000 + o.anim.duration + 1000);
  assert.equal(pageDuration({ objects: [], fx: [], hold: 0 }), 2000);
});

const fx = (preset: string, density = 3, seed = 7): FxSpec => ({ id: 'f', preset, density, seed, start: 0, color: null });

test('effects are deterministic and stay in a sensible count', () => {
  for (const id of ['petals', 'butterflies', 'lights', 'confetti', 'butterfly-flock', 'butterfly-trail', 'golden-dust', 'light-leak', 'hearts', 'sakura', 'fireflies', 'bubbles', 'snowflakes', 'balloons']) {
    const a = fxParticles(fx(id), 4321, 1080, 1350);
    const b = fxParticles(fx(id), 4321, 1080, 1350);
    assert.deepEqual(a, b, id);
    assert.ok(a.length > 0 && a.length <= 160, `${id}: ${a.length}`);
    for (const p of a) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && p.opacity >= 0 && p.opacity <= 1.001, id);
    assert.ok(PRESET_BY_ID[id], id);
  }
  assert.equal(fxParticles(fx('petals'), -1, 1080, 1350).length, 0, 'nothing before the effect starts');
  assert.ok(fxParticles(fx('petals', 5), 1000, 1080, 1350).length > fxParticles(fx('petals', 1), 1000, 1080, 1350).length);
  assert.notDeepEqual(fxParticles(fx('petals', 3, 1), 3000, 1080, 1350), fxParticles(fx('petals', 3, 2), 3000, 1080, 1350));
});

test('the envelope opens in order: flap first, then the letter rises, then it fills the view', () => {
  assert.deepEqual(envelopeState(0), { flap: 0, rise: 0, fill: 0, done: false });
  const mid = envelopeState(700 + 600);
  assert.ok(mid.flap > 0 && mid.flap < 1 && mid.rise === 0);
  const later = envelopeState(700 + 1200 + 700);
  assert.equal(later.flap, 1);
  assert.ok(later.rise > 0 && later.rise < 1);
  const end = envelopeState(ENVELOPE_TOTAL);
  assert.deepEqual(end, { flap: 1, rise: 1, fill: 1, done: true });
});
