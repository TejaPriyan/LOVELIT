// Publishing: a wish becomes a frozen snapshot behind an unguessable link. These tests walk the whole
// life of a link (publish, edit, republish, unpublish, revoke, expire), what a visitor can and
// cannot see, premium rules, pictures, QR codes and the preview that social sites show.

import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';
import sharp from 'sharp';
import { ROOT } from '../../server/config.ts';
import { GONE_TEXT, MAX_ACTIVE_PUBLICATIONS } from '../../server/routes/publications.ts';
import { newAnim } from '../../shared/anim.ts';
import { encodeQr, qrSvg } from '../../shared/qr.ts';
import { newImageObject, newTextObject } from '../../shared/scene.ts';
import { Client, docWithAsset, docWithPicture, firstInCollection, helloDoc, purchase, samplePng, startTestApp, upload, type TestApp } from './helpers.ts';

let t: TestApp;
before(async () => {
  t = await startTestApp();
});
after(async () => {
  await t.close();
});
beforeEach(() => {
  t.running.app.limiter.reset();
});

const anonymous = () => new Client(t.base);
const ownerOf = (projectId: string): string => (t.running.app.db.get<{ owner_id: string }>('SELECT owner_id FROM projects WHERE id = ?', projectId) as { owner_id: string }).owner_id;
const HOUR = 3_600_000;

describe('publishing a wish', () => {
  test('gives back an unguessable link and an owner view', async () => {
    const c = await t.client();
    const p = await c.createProject(helloDoc('Birthday'));
    const r = await c.post(`/api/projects/${p.id}/publish`, {});
    assert.equal(r.status, 200);
    assert.match(r.json.publicId, /^[A-Za-z0-9_-]{22}$/, '16 random bytes, URL-safe');
    assert.equal(r.json.url, `${t.base}/w/${r.json.publicId}`);
    assert.equal(r.json.status, 'active');
    assert.equal(r.json.version, 1);
    assert.equal(r.json.expiresAt, null);
    assert.equal(r.json.views, 0);
    assert.equal(r.json.hasPreview, false);
    assert.equal(r.json.qrSvgUrl, `/api/publications/${r.json.id}/qr.svg`);
    assert.ok(!r.json.publicId.includes(p.id.slice(4)), 'the link is not derived from the project id');
    const second = await c.post(`/api/projects/${(await c.createProject()).id}/publish`, {});
    assert.notEqual(second.json.publicId, r.json.publicId);
  });

  test('a visitor with no account sees the wish, and nothing that identifies its owner', async () => {
    const c = await t.client();
    const p = await c.createProject(helloDoc('Birthday'));
    const pub = (await c.post(`/api/projects/${p.id}/publish`, {})).json;
    const r = await anonymous().get(`/api/public/${pub.publicId}`);
    assert.equal(r.status, 200);
    assert.deepEqual(Object.keys(r.json).sort(), ['expiresAt', 'hasVoice', 'publicId', 'publishedAt', 'signatures', 'version', 'voiceUrl', 'wish']);
    assert.deepEqual(Object.keys(r.json.wish).sort(), ['assets', 'doc', 'media', 'title', 'v']);
    assert.equal(r.json.wish.title, 'Birthday');
    assert.equal(r.json.wish.doc.pages[0].objects[0].text, 'Happy birthday, Maya');
    assert.ok(!r.text.includes(p.id), 'the project id is not in the public copy');
    assert.ok(!r.text.includes(ownerOf(p.id)), 'the owner id is not in the public copy');
    assert.match(r.headers.get('x-robots-tag') ?? '', /noindex/);
    assert.equal(r.headers.get('cache-control'), 'no-cache');
    assert.ok(r.headers.get('etag'));
  });

  test('a repeat visit with the same ETag costs nothing', async () => {
    const c = await t.client();
    const pub = (await c.post(`/api/projects/${(await c.createProject()).id}/publish`, {})).json;
    const first = await anonymous().get(`/api/public/${pub.publicId}`);
    const again = await anonymous().get(`/api/public/${pub.publicId}`, { headers: { 'if-none-match': first.headers.get('etag') as string } });
    assert.equal(again.status, 304);
  });

  test('editing the project changes nothing public until it is published again', async () => {
    const c = await t.client();
    const p = await c.createProject(helloDoc('Draft'));
    const pub = (await c.post(`/api/projects/${p.id}/publish`, {})).json;
    const first = await anonymous().get(`/api/public/${pub.publicId}`);

    const edited = structuredClone(p.doc);
    (edited.pages[0]!.objects[0] as { text: string }).text = 'Edited in private';
    assert.equal((await c.put(`/api/projects/${p.id}`, { rev: p.rev, doc: edited })).status, 200);
    const stillOld = await anonymous().get(`/api/public/${pub.publicId}`);
    assert.equal(stillOld.json.wish.doc.pages[0].objects[0].text, 'Happy birthday, Maya');

    const again = await c.post(`/api/projects/${p.id}/publish`, {});
    assert.equal(again.json.publicId, pub.publicId, 'the same link keeps working');
    assert.equal(again.json.version, 2);
    const fresh = await anonymous().get(`/api/public/${pub.publicId}`, { headers: { 'if-none-match': first.headers.get('etag') as string } });
    assert.equal(fresh.status, 200, 'the old ETag no longer matches');
    assert.equal(fresh.json.wish.doc.pages[0].objects[0].text, 'Edited in private');
  });

  test('hidden items, empty photo slots and layer names stay in the editor', async () => {
    const c = await t.client();
    const doc = helloDoc('Clean copy');
    const shown = doc.pages[0]!.objects[0]!;
    shown.name = 'My secret layer name';
    shown.locked = true;
    doc.pages[0]!.objects.push(newTextObject({ text: 'Hidden draft words', hidden: true, x: 10, y: 10, w: 400, h: 80 }));
    doc.pages[0]!.objects.push(newImageObject({ mediaId: '', x: 100, y: 700, w: 400, h: 300 }));
    const p = await c.createProject(doc);
    const pub = (await c.post(`/api/projects/${p.id}/publish`, {})).json;
    const r = await anonymous().get(`/api/public/${pub.publicId}`);
    const objects = r.json.wish.doc.pages[0].objects;
    assert.equal(objects.length, 1);
    assert.equal(objects[0].name, '');
    assert.equal(objects[0].locked, false);
    assert.ok(!r.text.includes('Hidden draft words') && !r.text.includes('My secret layer name'));
  });

  test('without a session, or without the page token, nothing is published', async () => {
    const c = await t.client();
    const p = await c.createProject();
    assert.equal((await new Client(t.base).post(`/api/projects/${p.id}/publish`, {}, { csrf: false })).status, 401);
    assert.equal((await c.post(`/api/projects/${p.id}/publish`, {}, { csrf: false })).status, 403);
    assert.deepEqual((await c.get(`/api/projects/${p.id}/publication`)).json, { publication: null });
  });
});

describe('premium content is checked when a wish is published', () => {
  test('a premium drawing needs its pack; the refusal names the pack and nothing is published', async () => {
    const c = await t.client();
    const premium = firstInCollection(t, 'botanical-flowers');
    const p = await c.createProject(docWithAsset(premium.id));
    const r = await c.post(`/api/projects/${p.id}/publish`, {});
    assert.equal(r.status, 402);
    assert.deepEqual(r.json.error.collections, ['botanical-flowers']);
    assert.match(r.json.error.message, /Botanical flower pack/);
    assert.deepEqual((await c.get(`/api/projects/${p.id}/publication`)).json, { publication: null });
  });

  test('after buying the pack the wish publishes with its drawing embedded, and anyone can open it', async () => {
    const c = await t.client();
    const premium = firstInCollection(t, 'botanical-flowers');
    const p = await c.createProject(docWithAsset(premium.id));
    await purchase(c, 'botanical-flower-pack');
    const pub = await c.post(`/api/projects/${p.id}/publish`, {});
    assert.equal(pub.status, 200);
    const visitor = await anonymous().get(`/api/public/${pub.json.publicId}`);
    assert.equal(visitor.status, 200);
    const drawing = visitor.json.wish.assets[premium.id];
    assert.ok(drawing && typeof drawing.markup === 'string', 'the complete drawing travels with the wish');
    assert.ok(!('tier' in drawing) && !('collection' in drawing), 'and not its shop details');
  });

  test('animations are premium too: a butterfly entrance, a flock, a ribbon reveal', async () => {
    const c = await t.client();
    const doc = helloDoc('Animated');
    (doc.pages[0]!.objects[0] as { anim: unknown }).anim = newAnim('butterfly-land', 0, 0);
    doc.pages[0]!.fx.push({ id: 'fx1', preset: 'butterfly-flock', density: 2, seed: 7, start: 0, color: null });
    let p = await c.createProject(doc);
    let r = await c.post(`/api/projects/${p.id}/publish`, {});
    assert.equal(r.status, 402);
    assert.deepEqual(r.json.error.collections, ['butterfly-animation']);

    const doc2 = helloDoc('Cinematic');
    (doc2.pages[0]!.objects[0] as { anim: unknown }).anim = newAnim('ribbon-reveal', 0, 0);
    doc2.pages[0]!.fx.push({ id: 'fx2', preset: 'butterfly-trail', density: 1, seed: 3, start: 0, color: null });
    p = await c.createProject(doc2);
    r = await c.post(`/api/projects/${p.id}/publish`, {});
    assert.equal(r.status, 402);
    assert.deepEqual([...r.json.error.collections].sort(), ['butterfly-animation', 'cinematic-animation']);
    assert.match(r.json.error.message, /those packs/);
  });

  test('free animations and effects never need a purchase', async () => {
    const c = await t.client();
    const doc = helloDoc('Free motion');
    (doc.pages[0]!.objects[0] as { anim: unknown }).anim = newAnim('typewriter', 0, 20);
    doc.pages[0]!.fx.push({ id: 'fx1', preset: 'petals', density: 3, seed: 11, start: 0, color: null });
    const p = await c.createProject(doc);
    assert.equal((await c.post(`/api/projects/${p.id}/publish`, {})).status, 200);
  });
});

describe('pictures in a published wish', () => {
  test('are public only while the wish is live, and only through that wish', async () => {
    const c = await t.client();
    const up = await upload(c, await samplePng());
    assert.equal(up.status, 200);
    const mediaId = up.json.id as string;
    const p = await c.createProject(docWithPicture(mediaId));

    const before = anonymous();
    assert.equal((await before.get(`/m/anything-at-all-here/${mediaId}`)).status, 404, 'private until published');
    assert.equal((await before.get(`/api/media/${mediaId}`)).status, 401, 'and the direct address needs the owner');

    const pub = (await c.post(`/api/projects/${p.id}/publish`, {})).json;
    const open = await anonymous().get(`/m/${pub.publicId}/${mediaId}`);
    assert.equal(open.status, 200);
    assert.equal(open.headers.get('content-type'), 'image/webp');
    assert.equal((await anonymous().get(`/m/${pub.publicId}/m_notinthiswish`)).status, 404);
    assert.equal((await anonymous().get(`/m/${'x'.repeat(22)}/${mediaId}`)).status, 404, 'a different link does not reach it');
    const wish = (await anonymous().get(`/api/public/${pub.publicId}`)).json.wish;
    assert.deepEqual(wish.media[mediaId], { w: 600, h: 400 });

    await c.post(`/api/publications/${pub.id}/unpublish`);
    assert.equal((await anonymous().get(`/m/${pub.publicId}/${mediaId}`)).status, 404, 'hidden again with the wish');
    assert.equal((await c.get(`/api/media/${mediaId}`)).status, 200, 'the owner still has it');
  });

  test('a picture cannot be removed while it is shared, and the wish cannot outlive its removal', async () => {
    const c = await t.client();
    const mediaId = (await upload(c, await samplePng())).json.id as string;
    const p = await c.createProject(docWithPicture(mediaId));
    const pub = (await c.post(`/api/projects/${p.id}/publish`, {})).json;
    const blocked = await c.del(`/api/media/${mediaId}`);
    assert.equal(blocked.status, 409);
    assert.match(blocked.json.error.message, /shared right now/);

    await c.post(`/api/publications/${pub.id}/unpublish`);
    assert.equal((await c.del(`/api/media/${mediaId}`)).status, 200);
    const again = await c.post(`/api/projects/${p.id}/publish`, {});
    assert.equal(again.status, 409);
    assert.match(again.json.error.message, /no longer in your library/);
  });

  test("someone else's picture cannot be put in your wish", async () => {
    const owner = await t.client();
    const thief = await t.client();
    const mediaId = (await upload(owner, await samplePng())).json.id as string;
    const p = await thief.createProject(docWithPicture(mediaId));
    const r = await thief.post(`/api/projects/${p.id}/publish`, {});
    assert.equal(r.status, 409);
    assert.equal(r.json.error.mediaId, mediaId);
  });
});

describe('the life of a link', () => {
  test('unpublish hides the wish with a clear reason, and publishing again brings the same link back', async () => {
    const c = await t.client();
    const p = await c.createProject(helloDoc('Hide and show'));
    const pub = (await c.post(`/api/projects/${p.id}/publish`, {})).json;

    const off = await c.post(`/api/publications/${pub.id}/unpublish`);
    assert.equal(off.status, 200);
    assert.equal(off.json.status, 'unpublished');
    const gone = await anonymous().get(`/api/public/${pub.publicId}`);
    assert.equal(gone.status, 410);
    assert.equal(gone.json.error.code, 'gone');
    assert.equal(gone.json.error.status, 'unpublished');
    assert.equal(gone.json.error.message, GONE_TEXT.unpublished);
    const page = await anonymous().get(`/w/${pub.publicId}`);
    assert.equal(page.status, 410, 'the page itself also says it is gone');
    assert.match(page.headers.get('content-type') ?? '', /text\/html/);

    const on = await c.post(`/api/projects/${p.id}/publish`, {});
    assert.equal(on.json.publicId, pub.publicId);
    assert.equal(on.json.status, 'active');
    assert.equal(on.json.version, 2);
    assert.equal((await anonymous().get(`/api/public/${pub.publicId}`)).status, 200);
  });

  test('revoking turns the link off for good; a new publish gets a new link', async () => {
    const c = await t.client();
    const p = await c.createProject(helloDoc('Revoke me'));
    const pub = (await c.post(`/api/projects/${p.id}/publish`, {})).json;

    const revoked = await c.post(`/api/publications/${pub.id}/revoke`, { reason: 'sent to the wrong person' });
    assert.equal(revoked.status, 200);
    assert.equal(revoked.json.status, 'revoked');
    assert.equal(revoked.json.revokedReason, 'sent to the wrong person');
    const gone = await anonymous().get(`/api/public/${pub.publicId}`);
    assert.equal(gone.status, 410);
    assert.equal(gone.json.error.status, 'revoked');

    assert.equal((await c.post(`/api/publications/${pub.id}/unpublish`)).status, 409);
    assert.equal((await c.patch(`/api/publications/${pub.id}`, { description: 'x' })).status, 409);
    assert.equal((await c.get(`/api/publications/${pub.id}/qr.svg`)).status, 409);

    const next = await c.post(`/api/projects/${p.id}/publish`, {});
    assert.equal(next.status, 200);
    assert.notEqual(next.json.publicId, pub.publicId);
    assert.equal(next.json.version, 1);
    assert.equal((await anonymous().get(`/api/public/${pub.publicId}`)).status, 410, 'the old link stays dead');
    assert.equal((await anonymous().get(`/api/public/${next.json.publicId}`)).status, 200);
    assert.equal((await c.get(`/api/projects/${p.id}/publication`)).json.publication.publicId, next.json.publicId);
    assert.ok(!(await c.get('/api/publications')).json.publications.some((x: { id: string }) => x.id === pub.id), 'revoked links are not listed');
  });

  test('"new link" replaces the address and revokes the old one', async () => {
    const c = await t.client();
    const p = await c.createProject(helloDoc('Fresh address'));
    const first = (await c.post(`/api/projects/${p.id}/publish`, {})).json;
    const second = (await c.post(`/api/projects/${p.id}/publish`, { newLink: true })).json;
    assert.notEqual(second.publicId, first.publicId);
    assert.equal((await anonymous().get(`/api/public/${first.publicId}`)).status, 410);
    assert.equal((await anonymous().get(`/api/public/${second.publicId}`)).status, 200);
    const row = t.running.app.db.get<{ status: string; revoked_reason: string }>('SELECT status, revoked_reason FROM publications WHERE id = ?', first.id);
    assert.equal(row?.status, 'revoked');
    assert.equal(row?.revoked_reason, 'replaced by a new link');
  });

  test('other people cannot see or change a link that is not theirs', async () => {
    const owner = await t.client();
    const stranger = await t.client();
    const pub = (await owner.post(`/api/projects/${(await owner.createProject()).id}/publish`, {})).json;
    assert.equal((await stranger.get(`/api/publications/${pub.id}`)).status, 404);
    assert.equal((await stranger.post(`/api/publications/${pub.id}/unpublish`)).status, 404);
    assert.equal((await stranger.post(`/api/publications/${pub.id}/revoke`, {})).status, 404);
    assert.equal((await stranger.patch(`/api/publications/${pub.id}`, { description: 'mine now' })).status, 404);
    assert.equal((await stranger.get(`/api/publications/${pub.id}/qr.svg`)).status, 404);
    assert.equal((await stranger.get(`/api/publications/${pub.id}/qr.png`)).status, 404);
    assert.deepEqual((await stranger.get('/api/publications')).json.publications, []);
    assert.equal((await anonymous().get(`/api/public/${pub.publicId}`)).status, 200, 'and it was never touched');
  });

  test('a link that was never made, or is not a link at all, is a plain 404', async () => {
    const c = anonymous();
    const unknown = await c.get(`/api/public/${'a'.repeat(22)}`);
    assert.equal(unknown.status, 404);
    assert.match(unknown.json.error.message, /could not be found/);
    assert.equal((await c.get('/api/public/short')).status, 404);
    assert.equal((await c.get(`/api/public/${'a'.repeat(22)}%00`)).status, 404);
    assert.equal((await c.get(`/w/${'a'.repeat(22)}`)).status, 404);
    assert.equal((await c.get('/w/short')).status, 404);
  });

  test('the number of visits counts a person once an hour, not every reload', async () => {
    const c = await t.client();
    const pub = (await c.post(`/api/projects/${(await c.createProject()).id}/publish`, {})).json;
    for (let i = 0; i < 4; i++) assert.equal((await anonymous().get(`/api/public/${pub.publicId}`)).status, 200);
    assert.equal((await c.get(`/api/publications/${pub.id}`)).json.views, 1);
  });

  test('a person can share only so many wishes at once', async () => {
    const c = await t.client();
    const filler = await c.createProject();
    const owner = ownerOf(filler.id);
    const now = Date.now();
    for (let i = 0; i < MAX_ACTIVE_PUBLICATIONS; i++) {
      t.running.app.db.run(
        "INSERT INTO publications (id, public_id, project_id, owner_id, title, description, status, snapshot, version, created_at, published_at) VALUES (?, ?, ?, ?, 'x', '', 'active', '{}', 1, ?, ?)",
        `pub_fill${i}`,
        `fill_public_id_${String(i).padStart(4, '0')}`,
        filler.id,
        owner,
        now,
        now,
      );
    }
    const next = await c.createProject(helloDoc('One too many'));
    const r = await c.post(`/api/projects/${next.id}/publish`, {});
    assert.equal(r.status, 409);
    assert.match(r.json.error.message, /Unpublish one/);
    t.running.app.db.run("UPDATE publications SET status = 'unpublished' WHERE id = 'pub_fill0'");
    assert.equal((await c.post(`/api/projects/${next.id}/publish`, {})).status, 200);
  });
});

describe('expiry', () => {
  test('an expiry must be between a few minutes and five years away', async () => {
    const c = await t.client();
    const p = await c.createProject();
    const now = Date.now();
    for (const expiresAt of [now - 1000, now + 30_000, now + 6 * 365 * 24 * HOUR, 1.5]) {
      const r = await c.post(`/api/projects/${p.id}/publish`, { expiresAt });
      assert.equal(r.status, 400, String(expiresAt));
    }
    assert.equal((await c.post(`/api/projects/${p.id}/publish`, { expiresAt: 'tomorrow' })).status, 400);
    assert.deepEqual((await c.get(`/api/projects/${p.id}/publication`)).json, { publication: null }, 'nothing was published by the refused calls');
  });

  test('a link with an expiry opens until then, and after it everything says so', async () => {
    const c = await t.client();
    const mediaId = (await upload(c, await samplePng())).json.id as string;
    const p = await c.createProject(docWithPicture(mediaId));
    const expiresAt = Date.now() + HOUR;
    const pub = (await c.post(`/api/projects/${p.id}/publish`, { expiresAt })).json;
    assert.equal(pub.expiresAt, expiresAt);
    const live = await anonymous().get(`/api/public/${pub.publicId}`);
    assert.equal(live.status, 200);
    assert.equal(live.json.expiresAt, expiresAt);

    // time passes
    t.running.app.db.run('UPDATE publications SET expires_at = ? WHERE id = ?', Date.now() - 1000, pub.id);
    const gone = await anonymous().get(`/api/public/${pub.publicId}`);
    assert.equal(gone.status, 410);
    assert.equal(gone.json.error.status, 'expired');
    assert.equal(gone.json.error.message, GONE_TEXT.expired);
    assert.equal((await anonymous().get(`/w/${pub.publicId}`)).status, 410);
    assert.equal((await anonymous().get(`/m/${pub.publicId}/${mediaId}`)).status, 404, 'its pictures close too');
    assert.equal((await c.get(`/api/publications/${pub.id}`)).json.status, 'expired');
    assert.equal((await c.get(`/api/publications/${pub.id}/qr.svg`)).status, 409, 'no QR code for a dead link');
    assert.equal((await c.get('/api/projects')).json.projects.find((x: { id: string }) => x.id === p.id).shared, false);
  });

  test('moving the expiry forward brings an expired link back, and clearing it lets it stay open', async () => {
    const c = await t.client();
    const p = await c.createProject();
    const pub = (await c.post(`/api/projects/${p.id}/publish`, { expiresAt: Date.now() + HOUR })).json;
    t.running.app.db.run('UPDATE publications SET expires_at = ? WHERE id = ?', Date.now() - 1000, pub.id);
    assert.equal((await anonymous().get(`/api/public/${pub.publicId}`)).status, 410);

    const revived = await c.patch(`/api/publications/${pub.id}`, { expiresAt: Date.now() + 2 * HOUR });
    assert.equal(revived.status, 200);
    assert.equal(revived.json.status, 'active');
    assert.equal((await anonymous().get(`/api/public/${pub.publicId}`)).status, 200);

    const open = await c.patch(`/api/publications/${pub.id}`, { expiresAt: null });
    assert.equal(open.json.expiresAt, null);
    assert.equal((await c.patch(`/api/publications/${pub.id}`, { expiresAt: Date.now() - 5 })).status, 400);
  });

  test('the description is limited and can be changed', async () => {
    const c = await t.client();
    const pub = (await c.post(`/api/projects/${(await c.createProject()).id}/publish`, { description: 'First words' })).json;
    assert.equal(pub.description, 'First words');
    assert.equal((await c.patch(`/api/publications/${pub.id}`, { description: 'Second words' })).json.description, 'Second words');
    assert.equal((await c.patch(`/api/publications/${pub.id}`, { description: 'x'.repeat(161) })).status, 400);
    assert.equal((await c.post(`/api/projects/${(await c.createProject()).id}/publish`, { description: 'x'.repeat(161) })).status, 400);
  });
});

describe('QR codes', () => {
  test('the SVG encodes the real published address, not a placeholder', async () => {
    const c = await t.client();
    const pub = (await c.post(`/api/projects/${(await c.createProject()).id}/publish`, {})).json;
    const r = await c.get(pub.qrSvgUrl);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'image/svg+xml');
    assert.equal(r.headers.get('cache-control'), 'private, no-store');
    assert.equal(r.text, qrSvg(encodeQr(`${t.base}/w/${pub.publicId}`), { title: 'QR code that opens your wish' }));
    const other = await c.post(`/api/projects/${(await c.createProject()).id}/publish`, {});
    assert.notEqual((await c.get(other.json.qrSvgUrl)).text, r.text, 'each wish has its own code');
  });

  test('the PNG is crisp, large, and holds exactly the same modules', async () => {
    const c = await t.client();
    const pub = (await c.post(`/api/projects/${(await c.createProject()).id}/publish`, {})).json;
    const r = await c.get(pub.qrPngUrl);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'image/png');
    const { data, info } = await sharp(r.buffer).raw().toBuffer({ resolveWithObject: true });
    const qr = encodeQr(`${t.base}/w/${pub.publicId}`);
    const total = qr.size + 8;
    const scale = Math.max(4, Math.ceil(1024 / total));
    assert.equal(info.width, total * scale);
    assert.equal(info.height, total * scale);
    assert.ok(info.width >= 1024, 'printable');
    const at = (px: number, py: number) => (data[(py * info.width + px) * info.channels] as number) < 128;
    for (let y = 0; y < qr.size; y++) {
      for (let x = 0; x < qr.size; x++) {
        const dark = at((x + 4) * scale + (scale >> 1), (y + 4) * scale + (scale >> 1));
        assert.equal(dark, qr.modules[y]![x], `module ${x},${y}`);
      }
    }
    assert.equal(at(1, 1), false, 'the quiet zone is white');
  });

  test('a download request names the file', async () => {
    const c = await t.client();
    const pub = (await c.post(`/api/projects/${(await c.createProject()).id}/publish`, {})).json;
    assert.equal((await c.get(`${pub.qrSvgUrl}?download=1`)).headers.get('content-disposition'), 'attachment; filename="lovelit-wish-qr.svg"');
    assert.equal((await c.get(`${pub.qrPngUrl}?download=1`)).headers.get('content-disposition'), 'attachment; filename="lovelit-wish-qr.png"');
    assert.equal((await c.get(pub.qrSvgUrl)).headers.get('content-disposition'), null);
  });

  test('there is no code for a wish that is not live', async () => {
    const c = await t.client();
    const pub = (await c.post(`/api/projects/${(await c.createProject()).id}/publish`, {})).json;
    await c.post(`/api/publications/${pub.id}/unpublish`);
    const r = await c.get(pub.qrSvgUrl);
    assert.equal(r.status, 409);
    assert.match(r.json.error.message, /Publish this wish first/);
    assert.equal((await c.get(pub.qrPngUrl)).status, 409);
  });
});

describe('share previews and social tags', () => {
  const dataUrl = async (w = 1600, h = 900): Promise<string> => `data:image/png;base64,${(await samplePng(w, h, '#8B4F63')).toString('base64')}`;

  test('a preview picture is cropped to the standard size and served from the wish address', async () => {
    const c = await t.client();
    const p = await c.createProject();
    const pub = (await c.post(`/api/projects/${p.id}/publish`, { preview: await dataUrl() })).json;
    assert.equal(pub.hasPreview, true);
    const img = await anonymous().get(`/w/${pub.publicId}/preview.jpg`);
    assert.equal(img.status, 200);
    assert.equal(img.headers.get('content-type'), 'image/jpeg');
    assert.equal(img.headers.get('cache-control'), 'public, max-age=300');
    const meta = await sharp(img.buffer).metadata();
    assert.deepEqual([meta.width, meta.height, meta.format], [1200, 630, 'jpeg']);
  });

  test('publishing again without a preview removes the old one, so a stale picture never shows', async () => {
    const c = await t.client();
    const p = await c.createProject();
    const pub = (await c.post(`/api/projects/${p.id}/publish`, { preview: await dataUrl() })).json;
    assert.ok(existsSync(join(t.cfg.previewsDir, `${pub.publicId}.jpg`)));
    const again = (await c.post(`/api/projects/${p.id}/publish`, {})).json;
    assert.equal(again.hasPreview, false);
    assert.ok(!existsSync(join(t.cfg.previewsDir, `${pub.publicId}.jpg`)), 'the file is gone from disk');
  });

  test('a preview that is not a picture is refused', async () => {
    const c = await t.client();
    const p = await c.createProject();
    for (const preview of ['not a data url', 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', 'data:image/png;base64,AAAA', 'data:text/html;base64,PGI+']) {
      const r = await c.post(`/api/projects/${p.id}/publish`, { preview });
      assert.equal(r.status, 400, preview.slice(0, 30));
    }
    assert.deepEqual((await c.get(`/api/projects/${p.id}/publication`)).json, { publication: null });
  });

  test('revoking removes the preview file from disk', async () => {
    const c = await t.client();
    const pub = (await c.post(`/api/projects/${(await c.createProject()).id}/publish`, { preview: await dataUrl() })).json;
    await c.post(`/api/publications/${pub.id}/revoke`, {});
    assert.ok(!readdirSync(t.cfg.previewsDir).includes(`${pub.publicId}.jpg`));
    assert.equal((await anonymous().get(`/w/${pub.publicId}/preview.jpg`)).status, 404);
  });

  test('a wish without its own preview falls back to the site picture, or says there is none', {
    skip: !existsSync(join(ROOT, 'public', 'brand', 'og-default.jpg')) && 'public/brand/og-default.jpg has not been generated yet',
  }, async () => {
    const c = await t.client();
    const pub = (await c.post(`/api/projects/${(await c.createProject()).id}/publish`, {})).json;
    const r = await anonymous().get(`/w/${pub.publicId}/preview.jpg`);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'image/jpeg');
  });

  test('the wish page carries escaped social tags for this wish only, and tells crawlers to stay away', async () => {
    const c = await t.client();
    const p = await c.createProject(helloDoc('Maya "the <best>" & more'));
    const pub = (await c.post(`/api/projects/${p.id}/publish`, { description: 'A little <something> for you' })).json;
    const page = await anonymous().get(`/w/${pub.publicId}`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type') ?? '', /text\/html/);
    assert.match(page.headers.get('x-robots-tag') ?? '', /noindex/);
    const url = `${t.base}/w/${pub.publicId}`;
    assert.ok(page.text.includes('<meta property="og:title" content="Maya &quot;the &lt;best&gt;&quot; &amp; more">'), 'title is escaped');
    assert.ok(page.text.includes('content="A little &lt;something&gt; for you"'), 'description is escaped');
    assert.ok(page.text.includes(`<meta property="og:url" content="${url}">`));
    assert.ok(page.text.includes(`<meta property="og:image" content="${url}/preview.jpg">`));
    assert.ok(page.text.includes('<meta name="twitter:card" content="summary_large_image">'));
    assert.ok(page.text.includes('<meta name="robots" content="noindex, nofollow, noarchive">'));
    assert.ok(!page.text.includes('<best>') && !page.text.includes('<something>'), 'nothing is injected as markup');
    assert.ok((page.text.match(/property="og:title"/g) ?? []).length === 1, 'exactly one og:title');
  });

  test('a wish that is gone shows no social tags at all', async () => {
    const c = await t.client();
    const pub = (await c.post(`/api/projects/${(await c.createProject(helloDoc('Secret title'))).id}/publish`, {})).json;
    await c.post(`/api/publications/${pub.id}/unpublish`);
    const page = await anonymous().get(`/w/${pub.publicId}`);
    assert.equal(page.status, 410);
    assert.ok(!page.text.includes('og:title') && !page.text.includes('Secret title'));
    assert.match(page.text, /noindex/);
  });
});
