// Integration tests for Track 1, 2 & 3 upgrades: deep health check, Brotli compression,
// photo filter & soundscape persistence, countdown unlock, passcode lock, and recipient replies.

import assert from 'node:assert/strict';
import { request } from 'node:http';
import { after, before, beforeEach, describe, test } from 'node:test';
import { brotliDecompressSync } from 'node:zlib';
import { docWithPicture, firstInCollection, helloDoc, newUser, samplePng, startTestApp, upload, type TestApp } from './helpers.ts';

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

describe('health check and brotli compression', () => {
  test('health endpoint verifies database connectivity', async () => {
    const c = await t.client();
    const r = await c.get('/api/health');
    assert.equal(r.status, 200);
    assert.equal(r.json.ok, true);
    assert.equal(r.json.db, 'ok');
  });

  test('negotiates brotli compression for compressible payloads when requested', async () => {
    const port = Number(new URL(t.base).port);
    const res = await new Promise<{ status: number; encoding: string | undefined; raw: Buffer }>((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port, method: 'GET', path: '/api/catalog', headers: { 'accept-encoding': 'br, gzip' } }, (r) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => resolve({ status: r.statusCode ?? 0, encoding: r.headers['content-encoding'], raw: Buffer.concat(chunks) }));
      });
      req.on('error', reject);
      req.end();
    });
    assert.equal(res.status, 200);
    assert.equal(res.encoding, 'br');
    const decoded = JSON.parse(brotliDecompressSync(res.raw).toString('utf8')) as { assets: unknown[] };
    assert.ok(decoded.assets.length > 50);
  });
});

describe('photo filters and ambient soundscapes', () => {
  test('a project saves and reloads photo filters and ambient music cleanly', async () => {
    const c = await t.client();
    const pic = await upload(c, await samplePng());
    const doc = docWithPicture(pic.json.id, 'Music card');
    doc.sound = 'music-box';
    const imgObj = doc.pages[0]!.objects.find((o) => o.type === 'image') as { filter?: string };
    assert.ok(imgObj, 'fixture includes an image object');
    imgObj.filter = 'golden';

    const p = await c.createProject();
    const saved = await c.put(`/api/projects/${p.id}`, { rev: p.rev, doc });
    assert.equal(saved.status, 200);

    const loaded = await c.get(`/api/projects/${p.id}`);
    assert.equal(loaded.json.doc.sound, 'music-box');
    const savedImg = loaded.json.doc.pages[0].objects.find((o: { type: string }) => o.type === 'image');
    assert.equal(savedImg.filter, 'golden');
  });
});

describe('countdown unlock, passcode lock, and recipient replies', () => {
  test('countdown envelope hides wish content and media until unlockAt passes', async () => {
    const owner = await t.client();
    const pic = await upload(owner, await samplePng());
    const p = await owner.createProject(docWithPicture(pic.json.id, 'Birthday surprise'));
    const unlockAt = Date.now() + 3_600_000;

    const pub = await owner.post(`/api/projects/${p.id}/publish`, { unlockAt });
    assert.equal(pub.status, 200);
    assert.equal(pub.json.unlockAt, unlockAt);

    const visitor = await t.client();
    const locked = await visitor.get(`/api/public/${pub.json.publicId}`);
    assert.equal(locked.status, 200);
    assert.equal(locked.json.locked, 'countdown');
    assert.equal(locked.json.wish, undefined, 'snapshot is never sent before unlockAt');

    const blockedMedia = await visitor.get(`/m/${pub.json.publicId}/${pic.json.id}`);
    assert.equal(blockedMedia.status, 403, 'photos stay private before unlockAt');

    // Simulate the scheduled time arriving
    t.running.app.db.run('UPDATE publications SET unlock_at = ? WHERE id = ?', Date.now() - 1000, pub.json.id);

    const opened = await visitor.get(`/api/public/${pub.json.publicId}`);
    assert.equal(opened.status, 200);
    assert.equal(opened.json.locked, undefined);
    assert.equal(opened.json.wish.title, 'Birthday surprise');

    const mediaOk = await visitor.get(`/m/${pub.json.publicId}/${pic.json.id}`);
    assert.equal(mediaOk.status, 200);
  });

  test('passcode lock protects wish and media until the right answer unlocks it', async () => {
    const owner = await t.client();
    const pic = await upload(owner, await samplePng());
    const p = await owner.createProject(docWithPicture(pic.json.id, 'Secret letter'));

    const pub = await owner.post(`/api/projects/${p.id}/publish`, {
      passcodeHint: 'Where did we first meet?',
      passcode: 'Corner Library',
    });
    assert.equal(pub.status, 200);
    assert.equal(pub.json.hasPasscode, true);
    assert.equal(pub.json.passcodeHint, 'Where did we first meet?');

    const visitor = await t.client();
    const gated = await visitor.get(`/api/public/${pub.json.publicId}`);
    assert.equal(gated.status, 200);
    assert.equal(gated.json.locked, 'passcode');
    assert.equal(gated.json.passcodeHint, 'Where did we first meet?');
    assert.equal(gated.json.wish, undefined);

    const blockedMedia = await visitor.get(`/m/${pub.json.publicId}/${pic.json.id}`);
    assert.equal(blockedMedia.status, 403);

    const wrong = await visitor.post(`/api/public/${pub.json.publicId}/unlock`, { passcode: 'coffee shop' });
    assert.equal(wrong.status, 403);

    // Case-insensitive unlock succeeds and sets the signed unlock cookie
    const unlocked = await visitor.post(`/api/public/${pub.json.publicId}/unlock`, { passcode: '  corner library ' });
    assert.equal(unlocked.status, 200);
    assert.equal(unlocked.json.wish.title, 'Secret letter');

    const mediaAfterUnlock = await visitor.get(`/m/${pub.json.publicId}/${pic.json.id}`);
    assert.equal(mediaAfterUnlock.status, 200);

    // Subsequent GET with the same cookie stays unlocked
    const again = await visitor.get(`/api/public/${pub.json.publicId}`);
    assert.equal(again.status, 200);
    assert.equal(again.json.wish.title, 'Secret letter');
  });

  test('recipients can leave thank-you notes visible only to the wish owner, and account deletion erases them', async () => {
    const owner = await newUser(t, 'replies-owner@example.com');
    const stranger = await newUser(t, 'replies-stranger@example.com');
    const p = await owner.createProject(helloDoc('Thank you test'));
    const pub = await owner.post(`/api/projects/${p.id}/publish`, {});
    assert.equal(pub.status, 200);

    const recipient = await t.client();
    const sent = await recipient.post(`/api/public/${pub.json.publicId}/replies`, {
      senderName: 'Maya',
      reaction: 'heart',
      message: 'This made my whole week!',
    });
    assert.equal(sent.status, 200);
    assert.equal(sent.json.senderName, 'Maya');
    assert.equal(sent.json.reaction, 'heart');

    // Owner sees the reply count and message
    const ownerPub = await owner.get(`/api/publications/${pub.json.id}`);
    assert.equal(ownerPub.json.replyCount, 1);

    const list = await owner.get(`/api/publications/${pub.json.id}/replies`);
    assert.equal(list.status, 200);
    assert.equal(list.json.replies.length, 1);
    assert.equal(list.json.replies[0].message, 'This made my whole week!');

    // Another user cannot read the owner's replies
    const denied = await stranger.get(`/api/publications/${pub.json.id}/replies`);
    assert.equal(denied.status, 404);

    // Republishing without expiresAt preserves an existing expiry
    const future = Date.now() + 7 * 86_400_000;
    await owner.patch(`/api/publications/${pub.json.id}`, { expiresAt: future });
    const repub = await owner.post(`/api/projects/${p.id}/publish`, {});
    assert.equal(repub.status, 200);
    assert.equal(repub.json.expiresAt, future, 'republishing without expiresAt preserves the existing expiry');

    // Deleting the owner's account erases replies too
    const del = await owner.post('/api/account/delete', { password: 'a-long-test-password-1' });
    assert.equal(del.status, 200);
    const left = t.running.app.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM publication_replies WHERE publication_id = ?', pub.json.id)?.n ?? 0;
    assert.equal(left, 0);
  });
});

describe('ALL_FREE mode unlocks every template and illustration without payment', () => {
  test('grants all collections automatically and lets guests open premium templates and art freely', async () => {
    const freeApp = await startTestApp({ ALL_FREE: 'true', PAYMENTS_PROVIDER: 'none' });
    try {
      const c = await freeApp.client();
      assert.equal(c.session.capabilities.allFree, true);
      assert.equal(c.session.capabilities.payments.canPurchase, false);
      assert.ok(c.session.entitlements.length >= 6, 'all collections are granted automatically');

      // Can create and publish a previously premium template without purchasing
      const created = await c.post('/api/projects', { templateId: 'starlit-birthday' });
      assert.equal(created.status, 200, created.text);
      const published = await c.post(`/api/projects/${created.json.id}/publish`, {});
      assert.equal(published.status, 200, published.text);

      // Can fetch premium SVG asset markup directly
      const prem = firstInCollection(freeApp, 'botanical-flowers');
      const art = await c.get(`/api/assets/${prem.id}`);
      assert.equal(art.status, 200, art.text);
      assert.equal(art.json.id, prem.id);
      assert.ok(typeof art.json.markup === 'string' && art.json.markup.length > 50, 'premium illustration is unlocked');
    } finally {
      await freeApp.close();
    }
  });
});
