// The built-in content: the illustration catalogue and the 13 templates. These checks protect what a
// person sees first (every template opens, uses only what it may use, and never needs a purchase it
// does not name) and what the page puts into the DOM (illustration markup is trusted, so it must be tame).

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import sharp from 'sharp';
import { loadConfig } from '../../server/config.ts';
import { loadContent, type Content } from '../../server/content.ts';
import { standaloneSvg } from '../../server/routes/shop.ts';
import { parseDoc } from '../../server/schema.ts';
import { needsOf } from '../../server/snapshot.ts';
import { ENTRANCE_PRESETS, PRESET_BY_ID } from '../../shared/anim.ts';
import { PATTERN_BY_ID, TEXTURE_BY_ID } from '../../shared/backgrounds.ts';
import { COLLECTION_BY_ID, PRODUCT_SEEDS } from '../../shared/collections.ts';
import { contrast, isColor } from '../../shared/color.ts';
import { FONT_BY_KEY } from '../../shared/fonts.ts';
import { OCCASION_BY_ID, OCCASIONS } from '../../shared/occasions.ts';
import { LIMITS, usedAssetIds, usedMediaIds, usedPresetIds } from '../../shared/scene.ts';
import type { AssetFull, Background, ProjectDoc } from '../../shared/types.ts';

let dir: string;
let content: Content;
before(() => {
  dir = mkdtempSync(join(tmpdir(), 'lovelit-content-'));
  content = loadContent(loadConfig({}, { NODE_ENV: 'test', DATA_DIR: dir, PORT: '0', HOST: '127.0.0.1', PUBLIC_BASE_URL: 'http://127.0.0.1:1', PAYMENTS_PROVIDER: 'simulator', LOG_LEVEL: 'silent', RENDER_ENABLED: 'false' }));
});
after(() => {
  rmSync(dir, { recursive: true, force: true });
});

const assets = (): AssetFull[] => [...content.assets.values()];
const drawing = (a: AssetFull): string => (a.kind === 'envelope' && a.layers ? Object.values(a.layers).filter((v) => typeof v === 'string').join('') : (a.markup ?? ''));

describe('the illustration catalogue', () => {
  test('has the expected size and every id is unique, lowercase and safe to put in a document', () => {
    assert.equal(content.assets.size, 123);
    const ids = assets().map((a) => a.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const id of ids) assert.match(id, /^[a-z0-9.-]{1,60}$/, id);
  });

  test('has fourteen categories, each with enough in it to be worth opening', () => {
    assert.equal(content.categories.length, 14);
    for (const c of content.categories) {
      const n = assets().filter((a) => a.category === c.id).length;
      assert.ok(n >= 3, `${c.id} has only ${n}`);
      assert.ok(c.label.length > 0);
    }
    for (const a of assets()) assert.ok(content.categories.some((c) => c.id === a.category), `${a.id} is in an unknown category`);
  });

  test('keeps free and premium apart: premium needs a real asset pack, free needs none', () => {
    for (const a of assets()) {
      if (a.tier === 'free') assert.equal(a.collection, null, `${a.id} is free but names a pack`);
      else {
        assert.ok(a.collection, `${a.id} is premium but names no pack`);
        const pack = COLLECTION_BY_ID[a.collection as string];
        assert.ok(pack, `${a.id} names a pack that does not exist`);
        // an animation pack (butterflies, cinematic light) can carry drawings along with its motion
        assert.notEqual(pack.kind, 'templates', `${a.id} belongs to a templates pack`);
      }
    }
    assert.equal(assets().filter((a) => a.tier === 'free').length, 99);
    assert.equal(assets().filter((a) => a.tier === 'premium').length, 24);
  });

  test('every pack that is sold has something in it, and every product points at real packs', () => {
    for (const p of PRODUCT_SEEDS) {
      assert.ok(p.collections.length >= 1, p.id);
      for (const c of p.collections) assert.ok(COLLECTION_BY_ID[c], `${p.id} names the missing pack ${c}`);
      assert.ok(Number.isInteger(p.pricePaise) && p.pricePaise > 0, `${p.id} has a price that is not whole paise`);
    }
    for (const c of Object.values(COLLECTION_BY_ID)) {
      if (c.kind === 'assets') assert.ok(assets().some((a) => a.collection === c.id), `the pack ${c.id} has no illustrations`);
      if (c.kind === 'templates') assert.ok([...content.templates.values()].some((t) => t.collection === c.id), `the pack ${c.id} has no templates`);
      if (c.kind === 'animations') assert.ok(Object.values(PRESET_BY_ID).some((p) => p.collection === c.id), `the pack ${c.id} has no animations`);
    }
  });

  test('colour slots are named in lowercase with hyphens, start as real colours, and are all used', () => {
    for (const a of assets()) {
      const keys = new Set<string>();
      for (const s of a.slots) {
        assert.match(s.key, /^[a-z0-9-]{1,30}$/, `${a.id}: ${s.key}`);
        assert.ok(isColor(s.default), `${a.id}.${s.key} starts as ${s.default}`);
        assert.ok(s.label.length > 0 && s.label.length <= 30, `${a.id}.${s.key} has no usable label`);
        assert.ok(!keys.has(s.key), `${a.id} has the slot ${s.key} twice`);
        keys.add(s.key);
      }
      const used = new Set([...drawing(a).matchAll(/\{\{([a-z0-9-]+)(?:\|[dl]\d{1,3})?\}\}/g)].map((m) => m[1] as string));
      for (const k of used) assert.ok(keys.has(k), `${a.id} draws with {{${k}}}, which is not a declared slot`);
      for (const k of keys) assert.ok(used.has(k), `${a.id} declares the slot ${k} but never uses it, so the colour picker would do nothing`);
    }
  });

  test('an illustration has a drawing and a size, and an envelope has all of its layers', () => {
    for (const a of assets()) {
      assert.ok(Number.isFinite(a.w) && Number.isFinite(a.h) && a.w > 0 && a.h > 0, a.id);
      assert.ok(a.name.length > 0 && a.tags.length >= 1, `${a.id} needs a name and at least one search word`);
      if (a.kind === 'envelope') {
        assert.equal(a.category, 'envelopes', a.id);
        const l = a.layers;
        assert.ok(l && l.back && l.liner && l.front && l.flapOuter, `${a.id} is missing a layer`);
        // the flap folds along the top edge (y = 0) and its tip reaches down into the envelope
        assert.ok(l.hingeY >= 0 && l.hingeY < a.h && l.flapH > 0 && l.hingeY + l.flapH <= a.h, `${a.id} has a flap that does not fit the envelope`);
        assert.ok(l.seal.x >= 0 && l.seal.x <= a.w && l.seal.y >= 0 && l.seal.y <= a.h, `${a.id} has a seal off the envelope`);
      } else {
        assert.ok(a.markup && a.markup.length > 20, `${a.id} has no drawing`);
      }
    }
    assert.ok(assets().filter((a) => a.kind === 'envelope').length >= 8, 'the envelope collection');
  });

  test('the markup is tame, because it goes into the page as it is: no scripts, handlers, outside links or styles', () => {
    for (const a of assets()) {
      const m = drawing(a);
      assert.ok(!/<script/i.test(m), `${a.id}: script`);
      assert.ok(!/\bon[a-z]+\s*=/i.test(m), `${a.id}: event handler`);
      assert.ok(!/javascript:/i.test(m), `${a.id}: javascript address`);
      assert.ok(!/<(foreignObject|iframe|object|embed|image|style|a)\b/i.test(m), `${a.id}: element that can load or restyle things`);
      assert.ok(!/\b(?:xlink:)?href\s*=\s*["'](?!#)/i.test(m), `${a.id}: link to somewhere else`);
      assert.ok(!/url\(\s*["']?(?!#)/i.test(m), `${a.id}: url() to somewhere else`);
      assert.ok(!/&#|<!\[CDATA|<!ENTITY|<!DOCTYPE/i.test(m), `${a.id}: entity or doctype tricks`);
      // ids are made unique per copy with @@, never written out, so two copies on a page cannot clash
      for (const [, id] of m.matchAll(/\bid="([^"]*)"/g)) assert.ok((id as string).startsWith('@@'), `${a.id}: id "${id}" is not made unique`);
    }
  });

  test('no drawing declares the same id twice, because an id may appear only once in a page', () => {
    for (const a of assets()) {
      // an envelope is drawn as separate layers, each with its own prefix, so each layer stands on its own
      const parts = a.kind === 'envelope' && a.layers ? [a.layers.back, a.layers.liner, a.layers.front, a.layers.flapOuter] : [a.markup ?? ''];
      for (const part of parts) {
        const ids = [...part.matchAll(/\bid="([^"]*)"/g)].map((m) => m[1] as string);
        const repeated = ids.filter((id, i) => ids.indexOf(id) !== i);
        assert.deepEqual(repeated, [], `${a.id} declares ${repeated.join(', ')} more than once`);
      }
    }
  });

  test('every drawing is real: it draws something, and nothing is empty or off the page', async () => {
    for (const a of assets()) {
      const { data, info } = await sharp(Buffer.from(standaloneSvg(a)), { density: 36 }).resize(96, 96, { fit: 'inside' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      let inked = 0;
      for (let i = 3; i < data.length; i += 4) if ((data[i] as number) > 8) inked++;
      const share = inked / (info.width * info.height);
      assert.ok(share > 0.01, `${a.id} draws almost nothing (${(share * 100).toFixed(2)} per cent of its area)`);
    }
  });

  test('previews exist for everything, and the catalogue the browser gets carries no drawings', () => {
    const json = JSON.parse(content.catalogJson) as { assets: Record<string, unknown>[]; templates: Record<string, unknown>[] };
    assert.equal(json.assets.length, 123);
    for (const a of json.assets) {
      assert.ok(!('markup' in a) && !('layers' in a), `${String(a.id)} leaks its drawing into the public catalogue`);
      assert.match(String(a.previewUrl), /^\/previews\/assets\/[a-z0-9.-]+\.webp$/);
    }
    for (const t of json.templates) assert.ok(!('doc' in t), `${String(t.id)} leaks its document into the public catalogue`);
  });
});

describe('the templates', () => {
  const templates = () => [...content.templates.values()];

  test('there are twenty-five: twenty-one free and four birthday collection ones, named as promised', () => {
    assert.equal(templates().length, 25);
    assert.deepEqual(
      templates().filter((t) => t.tier === 'free').map((t) => t.id).sort(),
      [
        'birthday-surprise',
        'blooming-garden',
        'cheers-congratulations',
        'cozy-storybook',
        'family-warmth-letter',
        'farewell-keepsake',
        'fathers-day-classic',
        'festival-lanterns',
        'golden-anniversary',
        'graduation-horizon',
        'memory-lane',
        'midnight-constellation',
        'miles-apart-postcard',
        'minimal-botanical',
        'mothers-day-bouquet',
        'pressed-flower-scrapbook',
        'sunny-friendship-scrapbook',
        'tea-and-sunshine',
        'vintage-love-letter',
        'warm-apology-note',
        'wax-seal-love-letter',
      ],
    );
    assert.deepEqual(
      templates().filter((t) => t.tier === 'premium').map((t) => t.id).sort(),
      ['confetti-pop-birthday', 'garden-party-birthday', 'golden-hour-birthday', 'starlit-birthday'],
    );
    for (const t of templates().filter((x) => x.tier === 'premium')) assert.equal(t.collection, 'birthday-premium', t.id);
    for (const t of templates().filter((x) => x.tier === 'free')) assert.equal(t.collection, null, t.id);
    assert.ok(templates().filter((t) => t.tier === 'premium').every((t) => t.occasions.includes('birthday')));
  });

  test('each one passes the same validation as a saved project, and says what it is', () => {
    for (const t of templates()) {
      const { doc } = parseDoc(t.doc);
      assert.equal(doc.templateId, t.id, `${t.id} names itself`);
      assert.equal(doc.mode, t.mode, `${t.id} mode`);
      assert.equal(doc.width, t.width, `${t.id} width`);
      assert.equal(doc.height, t.height, `${t.id} height`);
      assert.equal(doc.pages.length, t.pages, `${t.id} page count`);
      assert.ok(t.name.length >= 3 && t.blurb.length >= 20, `${t.id} needs a name and a sentence about it`);
      assert.ok(t.occasions.length >= 1 && t.occasions.every((o) => o in OCCASION_BY_ID), `${t.id} occasions`);
      assert.ok(t.tags.length >= 3, `${t.id} needs search words`);
      assert.ok(t.palette.length >= 3 && t.palette.every(isColor), `${t.id} palette`);
      assert.ok(doc.pages.length <= LIMITS.MAX_PAGES);
      assert.ok(JSON.stringify(t.doc).length < 300_000, `${t.id} is a very large document`);
    }
  });

  test('each one uses only things that exist, and everything it uses is free or comes from its own pack', () => {
    for (const t of templates()) {
      const needs = needsOf(content, t.doc);
      assert.deepEqual(needs.missing, [], `${t.id} uses an illustration that does not exist`);
      const extra = [...needs.collections].filter((c) => c !== t.collection);
      assert.deepEqual(extra, [], `${t.id} needs ${extra.join(', ')}, which a person who bought only its own pack would not have`);
      if (t.tier === 'free') assert.equal(needs.collections.size, 0, `${t.id} is free and must use nothing that costs money`);
    }
  });

  test('free templates use only free illustrations and free animations, so choosing one can never lead to a paywall', () => {
    for (const t of templates().filter((x) => x.tier === 'free')) {
      for (const id of usedAssetIds(t.doc)) assert.equal(content.assets.get(id)?.tier, 'free', `${t.id} uses the premium drawing ${id}`);
      for (const id of usedPresetIds(t.doc)) {
        assert.ok(PRESET_BY_ID[id], `${t.id} uses an animation that does not exist: ${id}`);
        assert.equal(PRESET_BY_ID[id]?.collection, null, `${t.id} uses the premium animation ${id}`);
      }
    }
  });

  test('photo places are empty, because a template never ships somebody\'s picture', () => {
    for (const t of templates()) {
      assert.deepEqual(usedMediaIds(t.doc), [], `${t.id} holds a picture`);
      for (const p of t.doc.pages) {
        const bg: Background = p.bg;
        if (bg.kind === 'image') assert.equal(bg.mediaId, '', `${t.id} has a picture background`);
      }
    }
  });

  test('has words to replace on every page that carries a message, in fonts that are bundled', () => {
    for (const t of templates()) {
      const texts = t.doc.pages.flatMap((p) => p.objects.filter((o) => o.type === 'text'));
      assert.ok(texts.length >= 1, `${t.id} has no text to edit`);
      for (const o of texts) {
        if (o.type !== 'text') continue;
        assert.ok(o.font in FONT_BY_KEY, `${t.id}: font ${o.font} is not bundled`);
        assert.ok(o.size >= 14, `${t.id}: text smaller than 14 is hard to read`);
        assert.ok(o.opacity > 0, `${t.id}: invisible text`);
      }
      const hasPhotoPlace = t.doc.pages.some((p) => p.objects.some((o) => o.type === 'image'));
      if (t.mode === 'scrapbook') assert.ok(hasPhotoPlace, `${t.id} is a scrapbook and should hold photos`);
    }
  });

  test('the text on a plain background can be read: at least 3 to 1 against the page for large type, 4.5 to 1 for small', () => {
    for (const t of templates()) {
      for (const p of t.doc.pages) {
        if (p.bg.kind !== 'solid') continue;
        for (const o of p.objects) {
          if (o.type !== 'text' || o.fill || o.opacity < 1) continue;
          const need = o.size >= 40 || (o.size >= 28 && o.weight >= 700) ? 3 : 4.5;
          assert.ok(contrast(o.color, p.bg.color) >= need, `${t.id} / ${p.name}: "${o.text.slice(0, 24)}" is ${contrast(o.color, p.bg.color).toFixed(2)} to 1, needs ${need}`);
        }
      }
    }
  });

  test('backgrounds, textures and patterns are ones that exist', () => {
    for (const t of templates()) {
      for (const p of t.doc.pages) {
        if (p.bg.kind === 'texture') assert.ok(TEXTURE_BY_ID[p.bg.id], `${t.id}: texture ${p.bg.id}`);
        if (p.bg.kind === 'pattern') assert.ok(PATTERN_BY_ID[p.bg.id], `${t.id}: pattern ${p.bg.id}`);
      }
    }
  });

  test('"animated" is true exactly when something moves, and every animation has a usable length', () => {
    for (const t of templates()) {
      const moves = t.doc.pages.some((p) => p.fx.length > 0 || p.objects.some((o) => o.anim !== null));
      assert.equal(t.animated, moves, `${t.id}: the card says ${t.animated} but the document says ${moves}`);
      for (const p of t.doc.pages) {
        for (const o of p.objects) if (o.anim) assert.ok(o.anim.duration >= 200 && o.anim.start + o.anim.duration <= 30_000, `${t.id}: animation timing on ${o.name}`);
        for (const f of p.fx) assert.ok(PRESET_BY_ID[f.preset]?.kind === 'fx', `${t.id}: ${f.preset} is not an effect`);
        for (const o of p.objects) if (o.anim) assert.ok(ENTRANCE_PRESETS.some((e) => e.id === o.anim?.preset), `${t.id}: ${o.anim?.preset} is not an object animation`);
      }
    }
  });

  test('a letter template has an envelope that exists, and a scrapbook has a closing page', () => {
    for (const t of templates()) {
      if (t.mode === 'letter') {
        const env = content.assets.get(t.doc.letter.envelope);
        assert.equal(env?.kind, 'envelope', `${t.id}: ${t.doc.letter.envelope} is not an envelope`);
        assert.ok(t.doc.letter.seal.length > 0);
      }
      if (t.mode === 'scrapbook') assert.ok(t.doc.pages.length >= 3, `${t.id}: a scrapbook needs several pages`);
    }
    assert.ok(templates().some((t) => t.mode === 'letter'), 'at least one letter');
    assert.ok(templates().some((t) => t.mode === 'scrapbook'), 'at least one scrapbook');
  });

  test('every occasion has a way in: either templates for it, or the blank start the gallery offers', () => {
    const covered = new Set(templates().flatMap((t) => t.occasions));
    const uncovered = OCCASIONS.filter((o) => !covered.has(o.id)).map((o) => o.id);
    // not a failure: an occasion with no template is shown honestly, with a blank start, by the gallery
    assert.ok(covered.size >= 5, `templates cover only ${[...covered].join(', ')}`);
    assert.ok(uncovered.length < OCCASIONS.length);
    assert.equal(OCCASIONS.length, 15);
  });

  test('every template can be turned into a project with a different title and recipient without breaking', () => {
    for (const t of templates()) {
      const copy = structuredClone(t.doc) as ProjectDoc;
      copy.title = 'A different title';
      copy.recipient = 'Someone else';
      assert.doesNotThrow(() => parseDoc(copy), t.id);
    }
  });
});
