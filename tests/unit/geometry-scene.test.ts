import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alignDelta, angleToward, boundsOf, corners, pointInBox, resizeBox, rotatePoint, snapMove, unionBounds } from '../../shared/geometry.ts';
import { blankDoc, duplicateObject, duplicatePage, moveItem, newAssetObject, newImageObject, newShapeObject, newTextObject, normalizeDoc, objectCount, reorder, usedAssetIds, usedMediaIds, usedPresetIds } from '../../shared/scene.ts';
import { newAnim } from '../../shared/anim.ts';
import { buildTimeline, momentAt, videoSize } from '../../shared/video.ts';
import { clampSize, formatSize } from '../../shared/formats.ts';
import { formatPaise, parseRupees } from '../../shared/money.ts';
import { contrast, mix, readableOn, tone } from '../../shared/color.ts';
import { rng } from '../../shared/random.ts';
import { COLLECTION_BY_ID, PRODUCT_SEEDS } from '../../shared/collections.ts';
import { OCCASIONS } from '../../shared/occasions.ts';

const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} is not near ${b}`);

test('rotating a point about a centre', () => {
  const p = rotatePoint({ x: 10, y: 0 }, { x: 0, y: 0 }, 90);
  near(p.x, 0);
  near(p.y, 10);
});

test('a rotated box has a larger upright bound, and hit testing follows the rotation', () => {
  const b = { x: 100, y: 100, w: 200, h: 100, rot: 45 };
  const bound = boundsOf(b);
  assert.ok(bound.w > 200 && bound.h > 100);
  assert.ok(pointInBox({ x: 200, y: 150 }, b));
  // a point inside the unrotated rectangle's corner that the rotation has moved away from
  assert.ok(!pointInBox({ x: 101, y: 101 }, b));
  assert.equal(corners({ ...b, rot: 0 })[2].x, 300);
  assert.deepEqual(unionBounds([{ x: 0, y: 0, w: 10, h: 10 }, { x: 20, y: 5, w: 10, h: 10 }]), { x: 0, y: 0, w: 30, h: 15 });
  assert.equal(unionBounds([]), null);
});

test('resizing keeps the opposite corner where it was, even when rotated', () => {
  for (const rot of [0, 30, 90, 200]) {
    const b = { x: 300, y: 200, w: 240, h: 160, rot };
    const before = corners(b)[0];
    const next = resizeBox(b, 'se', 60, 40);
    const after = corners(next)[0];
    near(after.x, before.x, 1e-6);
    near(after.y, before.y, 1e-6);
    assert.ok(next.w > b.w - 1 && next.h > b.h - 1 || rot !== 0);
  }
  const small = resizeBox({ x: 0, y: 0, w: 100, h: 100, rot: 0 }, 'e', -500, 0);
  assert.equal(small.w, 24, 'a box cannot be dragged smaller than the minimum');
  const kept = resizeBox({ x: 0, y: 0, w: 200, h: 100, rot: 0 }, 'se', 100, 0, { keepAspect: true });
  near(kept.w / kept.h, 2, 1e-9);
});

test('the rotate handle gives an angle, with optional snapping to 15 degrees', () => {
  assert.equal(angleToward({ x: 0, y: 0 }, { x: 0, y: -100 }, false), 0);
  assert.equal(angleToward({ x: 0, y: 0 }, { x: 100, y: 0 }, false), 90);
  assert.equal(angleToward({ x: 0, y: 0 }, { x: 100, y: -60 }, true), 60);
  assert.equal(angleToward({ x: 0, y: 0 }, { x: 100, y: -60 }, false), 59);
});

test('moving snaps to the page middle and to other objects, and reports guide lines', () => {
  const page = { w: 1000, h: 1000 };
  const r = snapMove({ x: 400, y: 100, w: 190, h: 100 }, 6, 0, [], page, 10);
  assert.equal(r.dx + 400, 405, 'the middle of the box (x + 95) sits on the page middle');
  assert.deepEqual(r.guides.x, [500]);
  const o = snapMove({ x: 0, y: 0, w: 100, h: 100 }, 297, 2, [{ x: 400, y: 0, w: 100, h: 50 }], page, 10);
  assert.equal(o.dx, 300, 'the right edge snaps to the neighbour\'s left edge');
  const none = snapMove({ x: 0, y: 0, w: 100, h: 100 }, 123, 321, [], page, 10);
  assert.deepEqual(none.guides, { x: [], y: [] });
  assert.deepEqual(alignDelta({ x: 10, y: 10, w: 100, h: 50 }, 'center', { x: 0, y: 0, w: 1000, h: 1000 }), { x: 440, y: 0 });
});

test('a new document, objects and the rules for changing them', () => {
  const d = blankDoc({ occasion: 'love-letter' });
  assert.equal(d.mode, 'letter');
  assert.equal(d.pages.length, 1);
  assert.equal(d.title, 'My dearest');
  assert.equal(blankDoc({ mode: 'card' }).width, 1080);
  const a = newTextObject({ text: 'a' });
  const b = newShapeObject();
  const c = newImageObject({ mediaId: 'm1' });
  const e = newAssetObject({ asset: 'flora.rose-blush' });
  const ids = new Set([a.id, b.id, c.id, e.id]);
  assert.equal(ids.size, 4);
  const list = [a, b, c, e];
  assert.deepEqual(reorder(list, [a.id], 'front').map((o) => o.id), [b.id, c.id, e.id, a.id]);
  assert.deepEqual(reorder(list, [e.id], 'back').map((o) => o.id), [e.id, a.id, b.id, c.id]);
  assert.deepEqual(reorder(list, [b.id], 'forward').map((o) => o.id), [a.id, c.id, b.id, e.id]);
  assert.deepEqual(reorder(list, [c.id], 'backward').map((o) => o.id), [a.id, c.id, b.id, e.id]);
  assert.deepEqual(reorder(list, [e.id], 'forward').map((o) => o.id), list.map((o) => o.id), 'already on top');
  assert.deepEqual(moveItem([1, 2, 3, 4], 0, 2), [2, 3, 1, 4]);
  const dup = duplicateObject(a);
  assert.notEqual(dup.id, a.id);
  assert.equal(dup.x, a.x + 36);
});

test('what a document uses: illustrations, pictures and animation presets', () => {
  const d = blankDoc({ mode: 'letter' });
  const p = d.pages[0]!;
  p.objects.push(newAssetObject({ asset: 'flora.daisy' }), newImageObject({ mediaId: 'm9' }), { ...newTextObject(), anim: newAnim('typewriter') });
  p.fx.push({ id: 'f1', preset: 'petals', density: 2, seed: 1, start: 0, color: null });
  p.bg = { kind: 'image', mediaId: 'm10', fit: 'cover', dim: 0 };
  assert.deepEqual(usedAssetIds(d).sort(), ['env.ivory', 'flora.daisy']);
  assert.deepEqual(usedMediaIds(d).sort(), ['m10', 'm9']);
  assert.deepEqual(usedPresetIds(d).sort(), ['petals', 'typewriter']);
  assert.equal(objectCount(d), 3);
  const copy = duplicatePage(p);
  assert.notEqual(copy.id, p.id);
  assert.ok(copy.objects.every((o, i) => o.id !== p.objects[i]!.id));
  const old = structuredClone(d) as any;
  delete old.letter;
  delete old.transition;
  assert.equal(normalizeDoc(old).letter.envelope, 'env.ivory');
});

test('the timeline puts the envelope first, then each page, with a turn between pages', () => {
  const d = blankDoc({ mode: 'letter' });
  d.pages.push({ ...d.pages[0]!, id: 'p2' });
  const tl = buildTimeline(d);
  assert.deepEqual(tl.segments.map((s) => s.kind), ['envelope', 'page', 'turn', 'page']);
  assert.equal(tl.total, tl.segments.at(-1)!.end);
  assert.equal(momentAt(tl, 0).segment.kind, 'envelope');
  const turn = tl.segments[2]!;
  const m = momentAt(tl, (turn.start + turn.end) / 2);
  assert.equal(m.segment.kind, 'turn');
  assert.equal(m.nextPage, 1);
  near(m.turn, 0.5, 0.01);
  assert.equal(buildTimeline(blankDoc({ mode: 'card' })).segments[0]!.kind, 'page');
});

test('video sizes are even, never larger than the limits, and keep the shape', () => {
  assert.deepEqual(videoSize(1080, 1350), { w: 1080, h: 1350 });
  assert.deepEqual(videoSize(1920, 1080), { w: 1920, h: 1080 });
  const big = videoSize(4000, 3000);
  assert.ok(big.w % 2 === 0 && big.h % 2 === 0 && big.w * big.h <= 2_304_000 && Math.max(big.w, big.h) <= 1920);
  near(big.w / big.h, 4 / 3, 0.01);
  const odd = clampSize(10, 99999);
  assert.equal(odd.w, 320);
  assert.ok(odd.h <= 4000 && odd.w * odd.h <= 8_300_000);
  assert.equal(formatSize('story').h, 1920);
});

test('money is whole paise, grouped the Indian way, and parsing refuses anything odd', () => {
  assert.equal(formatPaise(1900), '₹19');
  assert.equal(formatPaise(1950), '₹19.50');
  assert.equal(formatPaise(0), '₹0');
  assert.equal(formatPaise(123456700), '₹12,34,567');
  assert.equal(formatPaise(12.5), 'unknown price');
  assert.equal(parseRupees('49'), 4900);
  assert.equal(parseRupees('49.5'), 4950);
  assert.equal(parseRupees('1e3'), null);
  assert.equal(parseRupees('-4'), null);
});

test('colour helpers', () => {
  assert.equal(mix('#000000', '#ffffff', 0.5), '#808080');
  assert.ok(contrast('#000000', '#ffffff') > 20);
  assert.equal(readableOn('#30262C'), '#FFF8F1');
  assert.equal(readableOn('#FFF8F1'), '#30262C');
  assert.match(tone('#C98799', { lightness: 0.1 }), /^#[0-9a-f]{6}$/);
});

test('the seeded generator repeats exactly', () => {
  const a = rng(5);
  const b = rng(5);
  for (let i = 0; i < 5; i++) assert.equal(a(), b());
  assert.notEqual(rng(5)(), rng(6)());
});

test('collections and products agree, and occasions are complete', () => {
  for (const p of PRODUCT_SEEDS) for (const c of p.collections) assert.ok(COLLECTION_BY_ID[c], `${p.id} -> ${c}`);
  assert.deepEqual(PRODUCT_SEEDS.map((p) => p.pricePaise), [1900, 2900, 3900, 4900, 7900, 9900]);
  assert.equal(OCCASIONS.length, 15);
  assert.equal(new Set(OCCASIONS.map((o) => o.id)).size, 15);
  for (const o of OCCASIONS) assert.ok(o.label && o.blurb && o.greeting && o.opening && o.art, o.id);
});
