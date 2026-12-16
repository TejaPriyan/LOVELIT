// The public catalogue, premium gating of drawings and templates, and what a purchase unlocks.

import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import sharp from 'sharp';
import { ROOT } from '../../server/config.ts';
import { PATTERNS, TEXTURES } from '../../shared/backgrounds.ts';
import { assetsOf, Client, firstFree, firstInCollection, purchase, startTestApp, type TestApp } from './helpers.ts';

let t: TestApp;
before(async () => {
  t = await startTestApp();
});
after(async () => {
  await t.close();
});

describe('health and catalogue', () => {
  test('the health check answers without a session and is never cached', async () => {
    const r = await fetch(`${t.base}/api/health`);
    assert.equal(r.status, 200);
    const body = (await r.json()) as { ok: boolean; environment: string };
    assert.equal(body.ok, true);
    assert.equal(body.environment, 'development');
    assert.equal(r.headers.get('cache-control'), 'no-store');
  });

  test('the public catalogue lists details and previews, never a drawing', async () => {
    const c = await t.client();
    const r = await c.get('/api/catalog');
    assert.equal(r.status, 200);
    const cat = r.json;
    const content = t.running.app.content;
    assert.equal(cat.assets.length, content.assets.size);
    assert.equal(cat.templates.length, content.templates.size);
    assert.equal(cat.categories.length, 14);
    assert.deepEqual(cat.textures.map((x: { id: string }) => x.id), TEXTURES.map((x) => x.id));
    assert.deepEqual(cat.patterns.map((x: { id: string }) => x.id), PATTERNS.map((x) => x.id));
    for (const a of cat.assets) {
      assert.ok(!('markup' in a), `${a.id} must not carry its drawing`);
      assert.ok(!('layers' in a), `${a.id} must not carry its layers`);
    }
    for (const tpl of cat.templates) assert.ok(!('doc' in tpl), `${tpl.id} must not carry its document`);
    assert.ok(!r.text.includes('<path') && !r.text.includes('<svg') && !r.text.includes('<g '), 'no SVG anywhere in the public catalogue');
    assert.equal(r.headers.get('cache-control'), 'public, max-age=300');
  });

  test('every category has illustrations, and every illustration has a preview picture on disk', async () => {
    const c = await t.client();
    const cat = (await c.get('/api/catalog')).json;
    for (const category of cat.categories) {
      const inCategory = cat.assets.filter((a: { category: string }) => a.category === category.id);
      assert.ok(inCategory.length >= 3, `${category.label} has only ${inCategory.length} illustrations`);
    }
    for (const a of cat.assets) assert.ok(existsSync(join(ROOT, 'public', a.previewUrl)), `missing preview picture for ${a.id}`);
  });

  test('a template shows a picture only when its preview file really exists', async () => {
    const c = await t.client();
    const cat = (await c.get('/api/catalog')).json;
    for (const tpl of cat.templates) {
      if (tpl.previewUrl !== '') assert.ok(existsSync(join(ROOT, 'public', tpl.previewUrl)), `${tpl.id} points at a preview that does not exist`);
    }
  });

  test('the catalogue supports conditional requests', async () => {
    const c = await t.client();
    const first = await c.get('/api/catalog');
    const etag = first.headers.get('etag');
    assert.ok(etag, 'an ETag is sent');
    const again = await c.get('/api/catalog', { headers: { 'if-none-match': etag } });
    assert.equal(again.status, 304);
    assert.equal(again.buffer.length, 0);
  });

  test('twenty-five templates: twenty-one free, four birthday collection designs', async () => {
    const c = await t.client();
    const { templates } = (await c.get('/api/catalog')).json;
    assert.equal(templates.length, 25);
    const premium = templates.filter((x: { tier: string }) => x.tier === 'premium');
    assert.deepEqual(
      premium.map((x: { id: string }) => x.id).sort(),
      ['confetti-pop-birthday', 'garden-party-birthday', 'golden-hour-birthday', 'starlit-birthday'],
    );
    for (const p of premium) assert.equal(p.collection, 'birthday-premium');
  });
});

describe('drawings are delivered only to people who may use them', () => {
  test('a free drawing is public and cacheable', async () => {
    const c = await t.client();
    const free = firstFree(t);
    const r = await c.get(`/api/assets/${free.id}`);
    assert.equal(r.status, 200);
    assert.equal(r.json.id, free.id);
    assert.ok(typeof r.json.markup === 'string' && r.json.markup.length > 50, 'the drawing is included');
    assert.equal(r.headers.get('cache-control'), 'public, max-age=86400');
    const etag = r.headers.get('etag') as string;
    assert.equal((await c.get(`/api/assets/${free.id}`, { headers: { 'if-none-match': etag } })).status, 304);
  });

  test('an envelope arrives as layers', async () => {
    const c = await t.client();
    const env = assetsOf(t).find((a) => a.kind === 'envelope' && a.tier === 'free');
    assert.ok(env, 'there is a free envelope');
    const r = await c.get(`/api/assets/${env.id}`);
    assert.equal(r.status, 200);
    for (const key of ['back', 'front', 'flapOuter', 'hingeY', 'flapH']) assert.ok(r.json.layers && key in r.json.layers, `layer ${key} is present`);
  });

  test('an unknown illustration is a 404 and a path-like id finds nothing', async () => {
    const c = await t.client();
    assert.equal((await c.get('/api/assets/no.such-thing')).status, 404);
    assert.equal((await c.get('/api/assets/..%2F..%2Fserver%2Fconfig.ts')).status, 404);
  });

  test('a premium drawing is refused (402) with the pack named, and none of it is sent', async () => {
    const c = await t.client();
    const premium = firstInCollection(t, 'botanical-flowers');
    const r = await c.get(`/api/assets/${premium.id}`);
    assert.equal(r.status, 402);
    assert.equal(r.json.error.code, 'payment_required');
    assert.equal(r.json.error.collection, 'botanical-flowers');
    assert.match(r.json.error.message, /Botanical flower pack/);
    const escaped = JSON.stringify(premium.markup).slice(1, 41);
    assert.ok(!r.text.includes(escaped), 'the drawing is not in the answer');
  });

  test('the standalone download follows the same rule', async () => {
    const c = await t.client();
    const premium = firstInCollection(t, 'botanical-flowers');
    assert.equal((await c.get(`/api/assets/${premium.id}/download.svg`)).status, 402);

    const free = firstFree(t);
    const ok = await c.get(`/api/assets/${free.id}/download.svg`);
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get('content-type'), 'image/svg+xml');
    assert.match(ok.headers.get('content-disposition') ?? '', /^attachment; filename="[\w.-]+\.svg"$/);
    assert.ok(ok.text.startsWith('<svg'), 'it is an SVG document');
    assert.ok(!ok.text.includes('{{') && !ok.text.includes('@@'), 'colour slots and ids are resolved');
    const png = await sharp(Buffer.from(ok.text)).png().toBuffer();
    assert.ok(png.length > 200, 'the download is a drawing a viewer can open');
  });

  test('buying the pack unlocks its drawings for that person only', async () => {
    const buyer = await t.client();
    const other = await t.client();
    const premium = firstInCollection(t, 'botanical-flowers');
    await purchase(buyer, 'botanical-flower-pack');

    const mine = await buyer.get(`/api/assets/${premium.id}`);
    assert.equal(mine.status, 200);
    assert.ok(typeof mine.json.markup === 'string');
    assert.equal(mine.headers.get('cache-control'), 'private, max-age=600');
    assert.equal((await buyer.get(`/api/assets/${premium.id}/download.svg`)).status, 200);

    assert.equal((await other.get(`/api/assets/${premium.id}`)).status, 402, 'someone else still cannot have it');
    const anonymous = new Client(t.base);
    assert.equal((await anonymous.get(`/api/assets/${premium.id}`)).status, 402, 'neither can a visitor with no session');
  });

  test('the bundle call sorts drawings into usable, locked and missing', async () => {
    const c = await t.client();
    const free = firstFree(t);
    const premium = firstInCollection(t, 'vintage-envelopes');
    const r = await c.post('/api/assets/bundle', { ids: [free.id, premium.id, 'no.such-thing'] });
    assert.equal(r.status, 200);
    assert.deepEqual(Object.keys(r.json.assets), [free.id]);
    assert.deepEqual(r.json.locked, [{ id: premium.id, collection: 'vintage-envelopes' }]);
    assert.deepEqual(r.json.missing, ['no.such-thing']);
    assert.ok(!r.text.includes(JSON.stringify(premium.layers ? premium.layers.back : premium.markup ?? '').slice(1, 41)), 'locked drawings are never sent');
  });

  test('the bundle call refuses malformed ids and empty lists', async () => {
    const c = await t.client();
    assert.equal((await c.post('/api/assets/bundle', { ids: ['UPPER.case'] })).status, 400);
    assert.equal((await c.post('/api/assets/bundle', { ids: [] })).status, 400);
    assert.equal((await c.post('/api/assets/bundle', { ids: 'flora.daisy-stem' })).status, 400);
    assert.equal((await c.post('/api/assets/bundle', { ids: Array.from({ length: 121 }, (_, i) => `a.${i}`) })).status, 400);
  });
});

describe('templates', () => {
  test('a free template arrives as a complete project document', async () => {
    const c = await t.client();
    const r = await c.get('/api/templates/birthday-surprise');
    assert.equal(r.status, 200);
    assert.equal(r.json.id, 'birthday-surprise');
    assert.equal(r.json.tier, 'free');
    assert.equal(r.json.doc.v, 1);
    assert.equal(r.json.doc.pages.length, r.json.pages);
  });

  test('a premium template is refused until the pack is bought, then opens', async () => {
    const c = await t.client();
    const locked = await c.get('/api/templates/garden-party-birthday');
    assert.equal(locked.status, 402);
    assert.equal(locked.json.error.collection, 'birthday-premium');
    assert.ok(!locked.text.includes('"pages"'), 'no part of the document is sent');

    await purchase(c, 'premium-birthday-templates');
    const open = await c.get('/api/templates/garden-party-birthday');
    assert.equal(open.status, 200);
    assert.ok(open.json.doc.pages.length >= 1);
  });

  test('an unknown template is a 404', async () => {
    const c = await t.client();
    assert.equal((await c.get('/api/templates/not-a-template')).status, 404);
  });
});
