// Integration tests for Track 1, 2 & 3 upgrades: deep health check, Brotli compression,
// photo filter & soundscape persistence, countdown unlock, passcode lock, and recipient replies.

import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { request } from 'node:http';
import { join } from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';
import { brotliDecompressSync } from 'node:zlib';
import { assetsOf, docWithPicture, firstInCollection, helloDoc, newUser, samplePng, startTestApp, upload, type TestApp } from './helpers.ts';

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

      // Batched endpoint also returns premium illustrations in ALL_FREE mode
      const batch = await c.get(`/api/assets-batch?ids=${encodeURIComponent(prem.id)}`);
      assert.equal(batch.status, 200, batch.text);
      assert.equal(batch.json.assets[prem.id]?.id, prem.id);
    } finally {
      await freeApp.close();
    }
  });
});

const fakeWebm = (extra = 64): Buffer => Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0xf7, 0x81, 0x01, 0x42, 0xf2, 0x81]), Buffer.alloc(extra, 0x22)]);
const fakeOgg = (): Buffer => Buffer.concat([Buffer.from('OggS'), Buffer.alloc(32, 0x01)]);
const fakeMp4 = (): Buffer => Buffer.concat([Buffer.from([0x00, 0x00, 0x00, 0x18]), Buffer.from('ftypM4A '), Buffer.alloc(32, 0x02)]);
const fakeMp3 = (): Buffer => Buffer.concat([Buffer.from('ID3'), Buffer.alloc(32, 0x03)]);
const fakeWav = (): Buffer => Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x24, 0x00, 0x00, 0x00]), Buffer.from('WAVE'), Buffer.alloc(32, 0x04)]);

describe('batched illustration endpoint (/api/assets-batch)', () => {
  test('returns entitled and free illustrations, omits locked and unknown ids, and enforces max 40 ids', async () => {
    const c = await t.client();
    const frees = assetsOf(t).filter((a) => a.tier === 'free' && a.kind !== 'envelope').slice(0, 2);
    const prem = firstInCollection(t, 'botanical-flowers');
    assert.equal(frees.length, 2);

    const r = await c.get(`/api/assets-batch?ids=${encodeURIComponent([frees[0]!.id, frees[1]!.id, prem.id, 'no.such-asset', '../bad'].join(','))}`);
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(Object.keys(r.json.assets).sort(), [frees[0]!.id, frees[1]!.id].sort());
    assert.equal(r.headers.get('cache-control'), 'private, max-age=600');
    assert.ok(!r.text.includes(prem.id), 'locked premium asset is omitted');

    // All-free batch is publicly cacheable with ETag
    const freeOnly = await c.get(`/api/assets-batch?ids=${encodeURIComponent(frees[0]!.id)}`);
    assert.equal(freeOnly.status, 200);
    assert.equal(freeOnly.headers.get('cache-control'), 'public, max-age=86400');
    const etag = freeOnly.headers.get('etag') as string;
    assert.ok(etag);
    assert.equal((await c.get(`/api/assets-batch?ids=${encodeURIComponent(frees[0]!.id)}`, { headers: { 'if-none-match': etag } })).status, 304);

    // Rejects more than 40 ids
    const tooMany = Array.from({ length: 41 }, (_, i) => `a.${i}`).join(',');
    assert.equal((await c.get(`/api/assets-batch?ids=${tooMany}`)).status, 400);
  });
});

describe('scratch-to-reveal and voiceId project persistence', () => {
  test('saves and reloads scratch foil settings, voiceId, and new soundscapes cleanly', async () => {
    const c = await t.client();
    const doc = helloDoc('Surprise reveal');
    doc.sound = 'birthday-box';
    doc.scratch = { enabled: true, foil: 'rose', label: 'Scratch to reveal your surprise' };
    doc.voiceId = 'v_AbCd1234EfGh5678';

    const p = await c.createProject();
    const saved = await c.put(`/api/projects/${p.id}`, { rev: p.rev, doc });
    assert.equal(saved.status, 200, saved.text);

    const loaded = await c.get(`/api/projects/${p.id}`);
    assert.equal(loaded.status, 200);
    assert.equal(loaded.json.doc.sound, 'birthday-box');
    assert.deepEqual(loaded.json.doc.scratch, { enabled: true, foil: 'rose', label: 'Scratch to reveal your surprise' });
    assert.equal(loaded.json.doc.voiceId, 'v_AbCd1234EfGh5678');

    // Rejects invalid voiceId and foil
    const badVoice = structuredClone(doc);
    badVoice.voiceId = '../escape';
    assert.equal((await c.put(`/api/projects/${p.id}`, { rev: loaded.json.rev, doc: badVoice })).status, 400);

    const badFoil = structuredClone(doc);
    (badFoil.scratch as { foil: string }).foil = 'platinum';
    assert.equal((await c.put(`/api/projects/${p.id}`, { rev: loaded.json.rev, doc: badFoil })).status, 400);
  });
});

describe('voice notes (/api/voice and /v/:publicId)', () => {
  test('validates magic bytes, supports owner streaming/range/delete, and respects public wish locks', async () => {
    const owner = await t.client();
    const stranger = await t.client();

    // Rejects unsupported mime and mismatched magic bytes
    const badMime = await owner.post('/api/voice', undefined, { raw: fakeWebm(), contentType: 'text/plain' });
    assert.equal(badMime.status, 415);
    const badMagic = await owner.post('/api/voice', undefined, { raw: Buffer.from('not really webm audio data here'), contentType: 'audio/webm;codecs=opus' });
    assert.equal(badMagic.status, 415);

    // Accepts all supported audio formats
    for (const [mime, buf] of [
      ['audio/ogg;codecs=opus', fakeOgg()],
      ['audio/mp4', fakeMp4()],
      ['audio/mpeg', fakeMp3()],
      ['audio/wav', fakeWav()],
    ] as const) {
      const up = await owner.post('/api/voice', undefined, { raw: buf, contentType: mime });
      assert.equal(up.status, 200, `${mime}: ${up.text}`);
      assert.equal((await owner.del(`/api/voice/${up.json.id}`)).status, 200);
    }

    // Upload a WebM voice note
    const sample = fakeWebm(128);
    const up = await owner.post('/api/voice', undefined, { raw: sample, contentType: 'audio/webm;codecs=opus' });
    assert.equal(up.status, 200, up.text);
    assert.match(up.json.id, /^v_[A-Za-z0-9_-]{4,32}$/);
    assert.equal(up.json.mime, 'audio/webm');
    assert.equal(up.json.bytes, sample.length);
    assert.equal(up.json.url, `/api/voice/${up.json.id}`);

    // Owner can stream full and ranged bytes; stranger cannot
    const ownGet = await owner.get(up.json.url);
    assert.equal(ownGet.status, 200);
    assert.equal(ownGet.headers.get('content-type'), 'audio/webm');
    assert.equal(ownGet.headers.get('accept-ranges'), 'bytes');
    assert.equal(ownGet.headers.get('cache-control'), 'private, max-age=3600');
    assert.ok(ownGet.buffer.equals(sample));

    const ranged = await owner.get(up.json.url, { headers: { range: 'bytes=0-15' } });
    assert.equal(ranged.status, 206);
    assert.equal(ranged.buffer.length, 16);

    assert.equal((await stranger.get(up.json.url)).status, 404);
    assert.equal((await stranger.del(up.json.url)).status, 404);

    // Attach to a passcode-protected wish and publish
    const doc = helloDoc('Voice greeting wish');
    doc.voiceId = up.json.id;
    const proj = await owner.createProject(doc);
    const pub = await owner.post(`/api/projects/${proj.id}/publish`, { passcode: 'sunshine', passcodeHint: 'Bright day' });
    assert.equal(pub.status, 200, pub.text);

    // Stranger trying to reference owner's voiceId in their own publication cannot expose it
    const thiefDoc = helloDoc('Stolen voice attempt');
    thiefDoc.voiceId = up.json.id;
    const thiefProj = await stranger.createProject(thiefDoc);
    const thiefPub = await stranger.post(`/api/projects/${thiefProj.id}/publish`, {});
    assert.equal(thiefPub.status, 200);
    const thiefView = await stranger.get(`/api/public/${thiefPub.json.publicId}`);
    assert.equal(thiefView.json.hasVoice, false);
    assert.equal(thiefView.json.voiceUrl, null);
    assert.equal((await stranger.get(`/v/${thiefPub.json.publicId}`)).status, 404);

    // Recipient cannot stream /v/:publicId before unlocking passcode
    const visitor = await t.client();
    assert.equal((await visitor.get(`/v/${pub.json.publicId}`)).status, 403);

    // Unlocking reveals hasVoice + voiceUrl and allows streaming /v/:publicId
    const unlocked = await visitor.post(`/api/public/${pub.json.publicId}/unlock`, { passcode: 'sunshine' });
    assert.equal(unlocked.status, 200);
    assert.equal(unlocked.json.hasVoice, true);
    assert.equal(unlocked.json.voiceUrl, `/v/${pub.json.publicId}`);

    const streamed = await visitor.get(`/v/${pub.json.publicId}`);
    assert.equal(streamed.status, 200);
    assert.equal(streamed.headers.get('content-type'), 'audio/webm');
    assert.ok(streamed.buffer.equals(sample));

    // Owner deleting the voice note removes it from DB and disk
    const del = await owner.del(up.json.url);
    assert.equal(del.status, 200);
    assert.equal((await owner.get(up.json.url)).status, 404);
    assert.equal((await visitor.get(`/v/${pub.json.publicId}`)).status, 404);
  });

  test('enforces the 20 voice note quota per principal', async () => {
    const c = await t.client();
    for (let i = 0; i < 20; i++) {
      const r = await c.post('/api/voice', undefined, { raw: fakeWebm(16), contentType: 'audio/webm' });
      assert.equal(r.status, 200, `upload ${i}: ${r.text}`);
    }
    const over = await c.post('/api/voice', undefined, { raw: fakeWebm(16), contentType: 'audio/webm' });
    assert.equal(over.status, 409);
  });
});

describe('group signing (/api/sign/:signToken) and account erasure cleanup', () => {
  test('friends can sign an enabled wish, signatures appear on public view, and account deletion erases voice and signatures', async () => {
    const owner = await newUser(t, 'group-sign-owner@example.com');
    const voiceUp = await owner.post('/api/voice', undefined, { raw: fakeWebm(48), contentType: 'audio/webm' });
    assert.equal(voiceUp.status, 200, voiceUp.text);
    const voiceRow = t.running.app.db.get<{ file: string }>('SELECT file FROM voice_notes WHERE id = ?', voiceUp.json.id);
    assert.ok(voiceRow, 'voice note row exists');
    const voicePath = join(t.dir, 'voice', voiceRow.file);
    assert.ok(existsSync(voicePath), 'voice file exists on disk');

    const doc = helloDoc('Happy Birthday Maya');
    doc.recipient = 'Maya';
    doc.sender = 'Alex';
    doc.voiceId = voiceUp.json.id;
    const proj = await owner.createProject(doc);

    const pub = await owner.post(`/api/projects/${proj.id}/publish`, { allowSigning: true });
    assert.equal(pub.status, 200, pub.text);
    assert.equal(pub.json.allowSigning, true);
    assert.ok(typeof pub.json.signToken === 'string' && pub.json.signToken.length >= 16);
    assert.equal(pub.json.signUrl, `${t.base}/sign/${pub.json.signToken}`);
    assert.equal(pub.json.signatureCount, 0);

    // Friend opens the signing page and signs the card
    const friend = await t.client();
    const info = await friend.get(`/api/sign/${pub.json.signToken}`);
    assert.equal(info.status, 200, info.text);
    assert.equal(info.json.title, 'Happy Birthday Maya');
    assert.equal(info.json.recipient, 'Maya');
    assert.equal(info.json.sender, 'Alex');
    assert.deepEqual(info.json.signatures, []);

    // Rejects invalid sticker and empty fields
    assert.equal((await friend.post(`/api/sign/${pub.json.signToken}`, { signerName: '', sticker: 'heart', message: 'Hi' })).status, 400);
    assert.equal((await friend.post(`/api/sign/${pub.json.signToken}`, { signerName: 'Sam', sticker: 'invalid', message: 'Hi' })).status, 400);

    const signed = await friend.post(`/api/sign/${pub.json.signToken}`, {
      signerName: 'Sam',
      sticker: 'party',
      message: 'Wishing you the brightest year ahead!',
    });
    assert.equal(signed.status, 200, signed.text);
    assert.equal(signed.json.signerName, 'Sam');
    assert.equal(signed.json.sticker, 'party');
    assert.equal(signed.json.message, 'Wishing you the brightest year ahead!');

    // Owner sees incremented signatureCount
    const ownerCheck = await owner.get(`/api/publications/${pub.json.id}`);
    assert.equal(ownerCheck.json.signatureCount, 1);

    // Public wish payload includes the signature and voiceUrl
    const viewer = await t.client();
    const publicRes = await viewer.get(`/api/public/${pub.json.publicId}`);
    assert.equal(publicRes.status, 200);
    assert.equal(publicRes.json.hasVoice, true);
    assert.equal(publicRes.json.voiceUrl, `/v/${pub.json.publicId}`);
    assert.equal(publicRes.json.signatures.length, 1);
    assert.equal(publicRes.json.signatures[0].signerName, 'Sam');

    // Disabling allowSigning closes the signing link (410) and hides signUrl; re-enabling preserves signToken
    const closed = await owner.patch(`/api/publications/${pub.json.id}`, { allowSigning: false });
    assert.equal(closed.status, 200);
    assert.equal(closed.json.allowSigning, false);
    assert.equal(closed.json.signUrl, null);
    assert.equal((await friend.get(`/api/sign/${pub.json.signToken}`)).status, 410);
    assert.equal((await friend.post(`/api/sign/${pub.json.signToken}`, { signerName: 'Pat', sticker: 'star', message: 'Late note' })).status, 410);

    const reopened = await owner.patch(`/api/publications/${pub.json.id}`, { allowSigning: true });
    assert.equal(reopened.status, 200);
    assert.equal(reopened.json.signToken, pub.json.signToken);
    assert.equal((await friend.get(`/api/sign/${pub.json.signToken}`)).status, 200);

    // Deleting the owner's account erases voice notes (DB + disk) and publication signatures
    const del = await owner.post('/api/account/delete', { password: 'a-long-test-password-1' });
    assert.equal(del.status, 200, del.text);
    assert.equal(existsSync(voicePath), false, 'voice file removed from disk');
    assert.equal(t.running.app.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM voice_notes WHERE id = ?', voiceUp.json.id)?.n, 0);
    assert.equal(t.running.app.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM publication_signatures WHERE publication_id = ?', pub.json.id)?.n, 0);
    assert.equal((await friend.get(`/api/sign/${pub.json.signToken}`)).status, 404);
  });
});
