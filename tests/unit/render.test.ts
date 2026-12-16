// The drawing engine. Everything a person sees of a page goes through renderPageSvg, so these checks
// are about what must never go wrong: nothing a person typed can break out of the markup, the same
// document always gives the same picture, every built-in template draws, and the output is well-formed
// (it is rasterised with a real SVG parser, not just matched against patterns).

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import sharp from 'sharp';
import { loadConfig } from '../../server/config.ts';
import { loadContent, type Content } from '../../server/content.ts';
import { ENVELOPE_TOTAL, envelopeState, newAnim } from '../../shared/anim.ts';
import { PALETTE } from '../../shared/color.ts';
import { resolveMarkup, slotDefaults } from '../../shared/markup.ts';
import { envelopeCamera, esc, fontsUsed, objectTransform, REST, renderEnvelopeSvg, renderPageSvg, type RenderContext } from '../../shared/render.ts';
import { blankDoc, newAssetObject, newImageObject, newShapeObject, newTextObject, usedAssetIds, usedMediaIds } from '../../shared/scene.ts';
import { approxMeasure } from '../../shared/textlayout.ts';
import type { ProjectDoc } from '../../shared/types.ts';

// a one-pixel picture, so rasterising a page with photos in it never needs the network
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

let dir: string;
let content: Content;
before(() => {
  dir = mkdtempSync(join(tmpdir(), 'lovelit-render-'));
  content = loadContent(loadConfig({}, { NODE_ENV: 'test', DATA_DIR: dir, PORT: '0', HOST: '127.0.0.1', PUBLIC_BASE_URL: 'http://127.0.0.1:1', PAYMENTS_PROVIDER: 'simulator', LOG_LEVEL: 'silent', RENDER_ENABLED: 'false' }));
});
after(() => {
  rmSync(dir, { recursive: true, force: true });
});

function contextFor(doc: ProjectDoc, mode: 'view' | 'edit' = 'view', prefix = 'r'): RenderContext {
  const ids = new Set(usedAssetIds(doc));
  if (doc.mode === 'letter') ids.add(doc.letter.envelope);
  const assets: RenderContext['assets'] = {};
  for (const id of ids) {
    const a = content.assets.get(id);
    if (a) assets[id] = { id: a.id, w: a.w, h: a.h, kind: a.kind, slots: a.slots, ...(a.markup !== undefined ? { markup: a.markup } : {}), ...(a.layers ? { layers: a.layers } : {}) };
  }
  const media: RenderContext['media'] = {};
  for (const id of usedMediaIds(doc)) media[id] = { url: PIXEL, width: 1200, height: 800 };
  return { doc, assets, media, measure: approxMeasure, textureUrl: () => PIXEL, prefix, mode };
}

const templateDocs = () => [...content.templates.values()].map((t) => ({ id: t.id, doc: t.doc }));
const idsIn = (svg: string): string[] => [...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1] as string);
const raster = async (svg: string, w = 400) => sharp(Buffer.from(svg), { density: 72 }).resize({ width: w }).png().toBuffer();

describe('escaping and safety', () => {
  const nasty = '</text><script>alert(1)</script>"\'&<img src=x onerror=alert(2)>';

  test('text a person types is escaped, never interpreted', () => {
    const doc = blankDoc({ mode: 'card' });
    doc.pages[0]!.objects = [newTextObject({ text: nasty, w: 800, h: 400 })];
    const svg = renderPageSvg(contextFor(doc), 0);
    assert.ok(!svg.includes('<script'), 'a script tag got through');
    assert.ok(!svg.includes('<img'), 'an image tag got through');
    assert.ok(svg.includes('&lt;') && svg.includes('&amp;'));
  });

  test('names, alt text, captions and addresses cannot break out of an attribute', () => {
    const doc = blankDoc({ mode: 'card' });
    const bad = '" onload="alert(1)" x="';
    doc.pages[0]!.objects = [
      newImageObject({ id: 'i1', mediaId: 'm1', alt: bad, caption: bad, frame: 'polaroid', name: bad }),
      newTextObject({ id: 't1', name: bad, text: 'hello' }),
    ];
    const ctx = contextFor(doc);
    ctx.media['m1'] = { url: `${PIXEL}" onload="alert(3)`, width: 100, height: 100 };
    const svg = renderPageSvg(ctx, 0);
    // the words may appear inside an attribute value (escaped), but never after a real closing quote
    assert.ok(!/"\s*on[a-z]+=/i.test(svg), 'an attribute was injected');
    assert.ok(svg.includes('&quot;'), 'the quotes in the values were not escaped');
  });

  test('a value that is not a plain hex colour never reaches the output', () => {
    const doc = blankDoc({ mode: 'card' });
    const evil = 'red" onclick="alert(1)';
    doc.pages[0]!.bg = { kind: 'solid', color: evil };
    doc.pages[0]!.border = { style: 'line', color: evil, width: 6, inset: 30 };
    doc.pages[0]!.objects = [newTextObject({ color: evil, fill: evil }), newShapeObject({ fill: evil, stroke: evil, strokeWidth: 3 }), newAssetObject({ asset: 'does.not.matter', colors: { petal: evil } })];
    const svg = renderPageSvg(contextFor(doc), 0);
    assert.ok(!svg.includes('onclick'), 'a colour value was written into the picture unchecked');
    assert.ok(!svg.includes('red"'));
  });

  test('esc handles every character that matters in markup', () => {
    assert.equal(esc(`<>&"'`), '&lt;&gt;&amp;&quot;&#39;');
  });

  test('object ids are escaped where they are written as data-oid', () => {
    const doc = blankDoc({ mode: 'card' });
    doc.pages[0]!.objects = [newTextObject({ id: 'a"b<c' })];
    const svg = renderPageSvg(contextFor(doc), 0);
    assert.ok(svg.includes('data-oid="a&quot;b&lt;c"'));
  });

  test('output never contains the words NaN, Infinity or undefined, whatever the document holds', () => {
    const doc = blankDoc({ mode: 'card' });
    doc.pages[0]!.objects = [newTextObject({ size: Number.NaN, w: Number.POSITIVE_INFINITY }), newShapeObject({ w: 0, h: 0, shape: 'heart', fill: PALETTE.blush }), newImageObject({ mediaId: 'm', zoom: Number.NaN, panX: Number.POSITIVE_INFINITY })];
    const ctx = contextFor(doc);
    ctx.media['m'] = { url: PIXEL, width: 0, height: 0 };
    for (const t of [0, 400, REST]) {
      const svg = renderPageSvg(ctx, 0, t);
      assert.ok(!/NaN|Infinity|undefined/.test(svg), `bad number at t=${t}`);
    }
  });
});

describe('what a page contains', () => {
  test('is the same every time, and only the prefix changes between two copies', () => {
    const { doc } = templateDocs()[0]!;
    const a = renderPageSvg(contextFor(doc, 'view', 'x'), 0);
    const b = renderPageSvg(contextFor(doc, 'view', 'x'), 0);
    assert.equal(a, b);
    const c = renderPageSvg(contextFor(doc, 'view', 'y'), 0);
    assert.notEqual(a, c);
    assert.equal(a.replaceAll('x-', 'y-'), c.replaceAll('x-', 'y-'));
    assert.equal(a.replaceAll('"x-', '"y-').replaceAll('(#x-', '(#y-').replaceAll('#x-', '#y-'), c);
  });

  test('hidden objects are left out and the rest keep their order', () => {
    const doc = blankDoc({ mode: 'card' });
    doc.pages[0]!.objects = [newTextObject({ id: 'one', text: 'first' }), newTextObject({ id: 'two', text: 'second', hidden: true }), newTextObject({ id: 'three', text: 'third' })];
    const svg = renderPageSvg(contextFor(doc), 0);
    assert.ok(!svg.includes('second'));
    assert.ok(svg.indexOf('first') < svg.indexOf('third'));
    assert.ok(!svg.includes('data-oid="two"'));
  });

  test('a photo place with no photo shows a placeholder while editing and nothing when viewing', () => {
    const doc = blankDoc({ mode: 'card' });
    doc.pages[0]!.objects = [newImageObject({ id: 'p', mediaId: '' })];
    assert.ok(renderPageSvg(contextFor(doc, 'edit'), 0).includes('Add a photo'));
    const viewing = renderPageSvg(contextFor(doc, 'view'), 0);
    assert.ok(!viewing.includes('Add a photo'));
    assert.ok(!viewing.includes('data-oid="p"'));
  });

  test('a picture that is not available is said so while editing, and omitted when viewing', () => {
    const doc = blankDoc({ mode: 'card' });
    doc.pages[0]!.objects = [newImageObject({ id: 'p', mediaId: 'gone' })];
    const editing = contextFor(doc, 'edit');
    const viewing = contextFor(doc, 'view');
    delete editing.media['gone'];
    delete viewing.media['gone'];
    assert.ok(renderPageSvg(editing, 0).includes('Picture not available'));
    assert.ok(!renderPageSvg(viewing, 0).includes('data-oid="p"'));
  });

  test('a drawing that is missing from the catalogue is not drawn as a broken box when viewing', () => {
    const doc = blankDoc({ mode: 'card' });
    doc.pages[0]!.objects = [newAssetObject({ id: 'a', asset: 'nothing.here' })];
    assert.ok(!renderPageSvg(contextFor(doc, 'view'), 0).includes('data-oid="a"'));
    assert.ok(renderPageSvg(contextFor(doc, 'edit'), 0).includes('data-oid="a"'));
  });

  test('every font a page uses is reported, so an export can embed exactly those', () => {
    const doc = blankDoc({ mode: 'card' });
    doc.pages[0]!.objects = [newTextObject({ font: 'chorus' }), newTextObject({ font: 'pagella' })];
    const keys = fontsUsed(doc);
    assert.ok(keys.includes('chorus') && keys.includes('pagella') && keys.includes('sans'));
    assert.ok(!keys.includes('cursor'));
  });

  test('a long text is wrapped into several lines inside its box', () => {
    const doc = blankDoc({ mode: 'card' });
    doc.pages[0]!.objects = [newTextObject({ w: 300, h: 400, size: 40, text: 'one two three four five six seven eight nine ten eleven twelve' })];
    const svg = renderPageSvg(contextFor(doc), 0);
    assert.ok((svg.match(/<text /g) ?? []).length >= 3);
  });
});

describe('time', () => {
  const doc = (): ProjectDoc => {
    const d = blankDoc({ mode: 'card' });
    d.pages[0]!.objects = [newTextObject({ id: 'late', text: 'arrives late', anim: newAnim('fade', 3000) }), newTextObject({ id: 'typed', text: 'typed out slowly please', w: 3000, size: 30, anim: newAnim('typewriter', 0, 23) })];
    return d;
  };

  test('before its entrance starts an object is not there, and at rest it is', () => {
    const early = renderPageSvg(contextFor(doc()), 0, 100);
    assert.ok(!early.includes('data-oid="late"'));
    assert.ok(renderPageSvg(contextFor(doc()), 0, REST).includes('data-oid="late"'));
    assert.ok(renderPageSvg(contextFor(doc()), 0, 20_000).includes('data-oid="late"'));
  });

  test('a typewriter text shows part of its words midway and all of them at rest', () => {
    const d = doc();
    const spec = d.pages[0]!.objects[1]!.anim!;
    const mid = renderPageSvg(contextFor(d), 0, spec.start + spec.duration * 0.4);
    assert.ok(mid.includes('data-oid="typed"'));
    assert.ok(!mid.includes('typed out slowly please'));
    assert.ok(renderPageSvg(contextFor(d), 0, REST).includes('typed out slowly please'));
  });

  test('the picture at a time is a pure function of that time', () => {
    const d = doc();
    for (const t of [0, 250, 1000, 3500, 9000]) assert.equal(renderPageSvg(contextFor(d), 0, t), renderPageSvg(contextFor(d), 0, t));
  });

  test('effects drift between two moments and are drawn at rest too', () => {
    const d = blankDoc({ mode: 'card' });
    d.pages[0]!.fx = [{ id: 'fx1', preset: 'petals', density: 3, seed: 7, start: 0, color: null }];
    const a = renderPageSvg(contextFor(d), 0, 1500);
    const b = renderPageSvg(contextFor(d), 0, 2500);
    assert.notEqual(a, b);
    assert.ok(a.includes('aria-hidden="true"'));
    assert.ok(renderPageSvg(contextFor(d), 0, REST).includes('aria-hidden="true"'));
  });
});

describe('placement', () => {
  test('objectTransform turns the centre of the box into the point it rotates around', () => {
    assert.equal(objectTransform({ x: 100, y: 50, w: 200, h: 100, rot: 0 }), 'translate(200 100) translate(-100 -50)');
    assert.equal(objectTransform({ x: 100, y: 50, w: 200, h: 100, rot: 30 }), 'translate(200 100) rotate(30) translate(-100 -50)');
  });

  test('a pose adds to the object, it does not replace it', () => {
    const t = objectTransform({ x: 0, y: 0, w: 100, h: 100, rot: 10 }, { opacity: 1, dx: 5, dy: -5, scale: 2, rot: 20, wipe: 1, wipeMode: 'none', chars: 1, glow: 0, ribbon: false });
    assert.equal(t, 'translate(55 45) rotate(30) scale(2) translate(-50 -50)');
  });
});

describe('every built-in template', () => {
  test('draws at rest, in the editor and in the viewer, with unique ids, no stray scripts and no bad numbers', () => {
    for (const { id, doc } of templateDocs()) {
      for (const mode of ['view', 'edit'] as const) {
        doc.pages.forEach((_p, i) => {
          const svg = renderPageSvg(contextFor(doc, mode, `t${i}`), i);
          const ids = idsIn(svg);
          assert.equal(new Set(ids).size, ids.length, `${id} page ${i} (${mode}) repeats an id: ${ids.filter((x, j) => ids.indexOf(x) !== j).slice(0, 3).join(', ')}`);
          assert.ok(!/NaN|Infinity|undefined|\[object/.test(svg), `${id} page ${i} has a bad value`);
          assert.ok(!/<script|javascript:|\son[a-z]+=/i.test(svg), `${id} page ${i} has script-like content`);
          assert.ok(svg.length < 900_000, `${id} page ${i} is very large (${svg.length})`);
        });
      }
    }
  });

  test('draws at several moments of its timeline without a bad value', () => {
    for (const { id, doc } of templateDocs()) {
      for (const t of [0, 300, 1200, 2600, 5000, 12_000]) {
        const svg = renderPageSvg(contextFor(doc, 'view', 'm'), 0, t);
        assert.ok(!/NaN|Infinity|undefined/.test(svg), `${id} at ${t} ms has a bad value`);
      }
    }
  });

  test('is well-formed enough that a real SVG parser can draw every page', async () => {
    for (const { id, doc } of templateDocs()) {
      for (let i = 0; i < doc.pages.length; i++) {
        const svg = renderPageSvg(contextFor(doc, 'view', 'p'), i);
        const png = await raster(svg, 200);
        assert.ok(png.length > 500, `${id} page ${i} drew nothing`);
      }
    }
  });

  test('is not blank: the drawing differs from an empty page of the same background', async () => {
    for (const { id, doc } of templateDocs()) {
      const empty = structuredClone(doc);
      empty.pages[0]!.objects = [];
      empty.pages[0]!.fx = [];
      const a = await sharp(await raster(renderPageSvg(contextFor(doc, 'view', 'p'), 0), 200)).raw().toBuffer();
      const b = await sharp(await raster(renderPageSvg(contextFor(empty, 'view', 'p'), 0), 200)).raw().toBuffer();
      let diff = 0;
      for (let i = 0; i < a.length; i += 4) if (Math.abs((a[i] as number) - (b[i] as number)) > 12) diff++;
      assert.ok(diff > 200, `${id} looks empty (${diff} pixels differ)`);
    }
  });
});

describe('the envelope of a letter', () => {
  const letter = (): ProjectDoc => {
    const t = templateDocs().find((x) => x.doc.mode === 'letter');
    assert.ok(t, 'the catalogue has a letter template');
    return structuredClone(t.doc);
  };

  test('draws at every moment of its opening, with unique ids and nothing malformed', async () => {
    const doc = letter();
    const ctx = contextFor(doc, 'view', 'e');
    for (let t = 0; t <= ENVELOPE_TOTAL; t += 300) {
      const svg = renderEnvelopeSvg(ctx, envelopeState(t));
      const ids = idsIn(svg);
      assert.equal(new Set(ids).size, ids.length, `ids repeat at ${t} ms`);
      assert.ok(!/NaN|Infinity|undefined/.test(svg), `bad value at ${t} ms`);
      assert.ok((await raster(svg, 160)).length > 400, `nothing drawn at ${t} ms`);
    }
  });

  test('shows the outside of the flap and the seal while closed, and the lining of the flap once it is open', () => {
    const doc = letter();
    doc.letter.seal = 'wax';
    const env = content.assets.get(doc.letter.envelope);
    assert.ok(env && env.layers);
    const L = env.layers;
    // the scene gives each layer its own id prefix (prefix + a letter), so the resolved drawing can be found in the output
    const drawn = (markup: string, tag: string) => resolveMarkup(markup, doc.letter.colors, slotDefaults(env.slots), `e-${tag}`);
    const outside = drawn(L.flapOuter, 'o');
    const lining = drawn(L.liner, 'i');
    assert.notEqual(outside, lining, 'the two sides of the flap should not be the same drawing');
    const WAX = 'M0 -29C12 -31';

    const ctx = contextFor(doc, 'view', 'e');
    const closed = renderEnvelopeSvg(ctx, { flap: 0, rise: 0, fill: 0 });
    const open = renderEnvelopeSvg(ctx, { flap: 1, rise: 0.5, fill: 0 });
    assert.ok(closed.includes(outside) && !closed.includes(lining), 'closed: the outside of the flap, not its lining');
    assert.ok(open.includes(lining) && !open.includes(outside), 'open: the lining of the flap, not its outside');
    assert.ok(closed.includes(WAX), 'the seal is on a closed envelope');
    assert.ok(!open.includes(WAX), 'the seal does not float over an open envelope');
  });

  test('a seal of none draws no seal', () => {
    const doc = letter();
    doc.letter.seal = 'none';
    const svg = renderEnvelopeSvg(contextFor(doc, 'view', 'e'), { flap: 0, rise: 0, fill: 0 });
    assert.ok(!svg.includes('M0 -29C12 -31'));
  });

  test('the letter inside is the first page of the document, drawn once', () => {
    const doc = letter();
    const svg = renderEnvelopeSvg(contextFor(doc, 'view', 'e'), { flap: 1, rise: 1, fill: 1 });
    const first = doc.pages[0]!.objects.find((o) => o.type === 'text' && o.text.trim() !== '');
    assert.ok(first && first.type === 'text');
    const word = esc(first.text.trim().split(/\s+/)[0] as string);
    assert.ok(svg.includes(word), `the letter's own words (${word}) are not in the scene`);
  });

  test('the camera starts on the whole envelope and ends on the letter, moving smoothly between', () => {
    const doc = { width: 1080, height: 1350 };
    const a = envelopeCamera(doc, 0);
    const z = envelopeCamera(doc, 1);
    const mid = envelopeCamera(doc, 0.5);
    assert.ok(a.w > 480, 'the first frame should have room around the envelope');
    assert.ok(z.w < a.w);
    assert.ok(Math.abs(z.w / z.h - doc.width / doc.height) < 1e-9, 'the last frame matches the letter shape');
    assert.ok(mid.w < a.w && mid.w > z.w);
    assert.deepEqual(envelopeCamera(doc, -3), a);
    assert.deepEqual(envelopeCamera(doc, 9), z);
  });

  test('an envelope that is missing from the catalogue draws an empty scene rather than failing', () => {
    const doc = letter();
    doc.letter.envelope = 'env.does-not-exist';
    const svg = renderEnvelopeSvg(contextFor(doc, 'view', 'e'), { flap: 0, rise: 0, fill: 0 });
    assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'));
  });
});
