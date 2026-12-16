// Picture uploads: every upload is decoded and re-encoded, so what is stored is never the bytes that
// were sent. Pictures are private to their owner, limited in size and number, and removable.

import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';
import sharp from 'sharp';
import { crc32, deflateSync } from 'node:zlib';
import { Client, newUser, samplePng, startTestApp, upload, type TestApp } from './helpers.ts';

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

const mediaFiles = (app: TestApp = t): string[] => (existsSync(app.cfg.mediaDir) ? readdirSync(app.cfg.mediaDir) : []);

/** A PNG whose header claims a huge picture, with almost no data behind it. */
function pixelBomb(width = 30_000, height = 30_000): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: RGB
  // a text chunk pads the file past the "is it empty" check, so it is the picture size that is judged
  const note = chunk('tEXt', Buffer.from(`Comment\0${'a harmless note '.repeat(12)}`, 'latin1'));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), note, chunk('IDAT', deflateSync(Buffer.alloc(64))), chunk('IEND', Buffer.alloc(0))]);
}

describe('accepting a picture', () => {
  test('a PNG is stored as WebP, with a small thumbnail, and described back', async () => {
    const c = await t.client();
    const r = await upload(c, await samplePng(600, 400));
    assert.equal(r.status, 200);
    assert.match(r.json.id, /^m_[\w-]{20,}$/);
    assert.equal(r.json.width, 600);
    assert.equal(r.json.height, 400);
    assert.equal(r.json.url, `/api/media/${r.json.id}`);
    assert.equal(r.json.thumbUrl, `/api/media/${r.json.id}?thumb=1`);

    const full = await c.get(r.json.url);
    assert.equal(full.status, 200);
    assert.equal(full.headers.get('content-type'), 'image/webp');
    assert.equal(full.headers.get('cache-control'), 'private, max-age=3600');
    assert.equal((await sharp(full.buffer).metadata()).format, 'webp');

    const thumb = await c.get(r.json.thumbUrl);
    const meta = await sharp(thumb.buffer).metadata();
    assert.equal(meta.format, 'webp');
    assert.ok((meta.width as number) <= 480 && (meta.height as number) <= 480);
    assert.ok(thumb.buffer.length < full.buffer.length || (meta.width as number) <= 480);
  });

  test('JPEG and GIF are accepted too', async () => {
    const c = await t.client();
    const jpeg = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#8B4F63' } }).jpeg().toBuffer();
    const gif = await sharp({ create: { width: 120, height: 80, channels: 3, background: '#DDE8D6' } }).gif().toBuffer();
    assert.equal((await upload(c, jpeg, 'image/jpeg')).status, 200);
    assert.equal((await upload(c, gif, 'image/gif')).status, 200);
  });

  test('transparency survives', async () => {
    const c = await t.client();
    const png = await sharp({ create: { width: 200, height: 200, channels: 4, background: { r: 201, g: 135, b: 153, alpha: 0.3 } } }).png().toBuffer();
    const r = await upload(c, png);
    assert.equal(r.status, 200);
    assert.equal((await sharp((await c.get(r.json.url)).buffer).metadata()).hasAlpha, true);
  });

  test('a very large picture is scaled down to 3200 pixels on its longest side', async () => {
    const c = await t.client();
    const big = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: '#F4DCE3' } }).jpeg().toBuffer();
    const r = await upload(c, big, 'image/jpeg');
    assert.equal(r.status, 200);
    assert.deepEqual([r.json.width, r.json.height], [3200, 2400]);
  });

  test('metadata is stripped and the orientation is applied: no location, no copyright, no tilt', async () => {
    const c = await t.client();
    const tagged = await sharp({ create: { width: 400, height: 200, channels: 3, background: '#C98799' } })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .withExif({ IFD0: { Copyright: 'tester-secret-copyright' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '51/1 30/1 3230/100', GPSLongitudeRef: 'W', GPSLongitude: '0/1 7/1 4366/100' } } as never)
      .toBuffer();
    assert.ok(tagged.includes(Buffer.from('tester-secret-copyright')), 'the test picture really carries the tag');
    const r = await upload(c, tagged, 'image/jpeg');
    assert.equal(r.status, 200);
    assert.deepEqual([r.json.width, r.json.height], [200, 400], 'turned upright');
    const stored = (await c.get(r.json.url)).buffer;
    assert.equal((await sharp(stored).metadata()).exif, undefined);
    assert.ok(!stored.includes(Buffer.from('tester-secret-copyright')));
    assert.ok(!stored.includes(Buffer.from('GPS')));
  });

  test('what is stored is never the bytes that were sent, and its name never comes from the client', async () => {
    const c = await t.client();
    const png = await samplePng(64, 64);
    const before = new Set(mediaFiles());
    const r = await c.request('POST', '/api/media', undefined, { raw: png, contentType: 'image/png', headers: { 'content-disposition': 'attachment; filename="../../evil.png"', 'x-filename': '../../evil.png' } });
    assert.equal(r.status, 200);
    const added = mediaFiles().filter((f) => !before.has(f)).sort();
    assert.deepEqual(added, [`${r.json.id}.t.webp`, `${r.json.id}.webp`].sort());
    const row = t.running.app.db.get<{ mime: string; sha256: string; bytes: number }>('SELECT mime, sha256, bytes FROM media WHERE id = ?', r.json.id);
    assert.equal(row?.mime, 'image/webp');
    assert.ok(!(await c.get(r.json.url)).buffer.equals(png));
  });
});

describe('refusing what is not a safe picture', () => {
  test('SVG is refused whatever it is labelled, because it can carry scripts', async () => {
    const c = await t.client();
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><script>alert(1)</script><rect width="200" height="200" fill="#c98799"/></svg>');
    const before = mediaFiles().length;
    for (const type of ['image/svg+xml', 'image/png', 'image/jpeg']) {
      const r = await upload(c, svg, type);
      assert.equal(r.status, 415, type);
      assert.match(r.json.error.message, /Only JPG, PNG, WebP and GIF/);
    }
    assert.equal(mediaFiles().length, before, 'nothing was stored');
  });

  test('files that only claim to be pictures are refused', async () => {
    const c = await t.client();
    const fakes: [string, Buffer][] = [
      ['text', Buffer.from('this is just a sentence, padded so that it is long enough to pass the empty-file check '.repeat(3))],
      ['a program', Buffer.concat([Buffer.from('MZ'), randomBytes(400)])],
      ['a PDF', Buffer.from(`%PDF-1.4\n${'x'.repeat(300)}\n%%EOF`)],
      ['a zip', Buffer.concat([Buffer.from('PK\x03\x04'), randomBytes(300)])],
      ['a script', Buffer.from(`<script>alert(1)</script>${' '.repeat(200)}`)],
      ['half a PNG', (await samplePng(300, 300)).subarray(0, 60)],
    ];
    for (const [label, bytes] of fakes) {
      const r = await upload(c, bytes, 'image/png');
      assert.ok([400, 415].includes(r.status), `${label} answered ${r.status}`);
    }
    assert.equal((await upload(c, fakes[0]![1], 'image/png')).json.error.code, 'unsupported_media_type');
  });

  test('a request that is not labelled as an image is refused', async () => {
    const c = await t.client();
    const png = await samplePng(100, 100);
    for (const type of ['application/octet-stream', 'text/plain', 'application/json', 'multipart/form-data']) {
      const r = await upload(c, png, type);
      assert.equal(r.status, 415, type);
      assert.equal(r.json.error.message, 'Upload the picture as an image file.');
    }
    const none = await c.request('POST', '/api/media', undefined, { raw: png, contentType: '' });
    assert.equal(none.status, 415);
  });

  test('an empty or tiny file is refused with a clear reason', async () => {
    const c = await t.client();
    const empty = await upload(c, Buffer.alloc(0));
    assert.equal(empty.status, 400);
    assert.equal(empty.json.error.message, 'That file is empty.');
    const noise = await sharp(randomBytes(6 * 6 * 3), { raw: { width: 6, height: 6, channels: 3 } }).png().toBuffer();
    assert.ok(noise.length > 100);
    const small = await upload(c, noise);
    assert.equal(small.status, 400);
    assert.match(small.json.error.message, /too small/);
  });

  test('a picture that claims to be enormous is refused instead of being unpacked', async () => {
    const c = await t.client();
    const r = await upload(c, pixelBomb());
    assert.equal(r.status, 415);
    assert.match(r.json.error.message, /could not be read/);
    assert.equal((await upload(c, pixelBomb(8000, 8000))).status, 415, 'just over the pixel limit');
  });

  test('a file over the size limit is refused', async () => {
    const small = await startTestApp({ UPLOAD_MAX_BYTES: '100000' });
    try {
      const c = await small.client();
      const noise = await sharp(randomBytes(300 * 300 * 3), { raw: { width: 300, height: 300, channels: 3 } }).png().toBuffer();
      assert.ok(noise.length > 100_000);
      const r = await upload(c, noise);
      assert.equal(r.status, 413);
      assert.equal(mediaFiles(small).length, 0);
      assert.equal((await upload(c, await samplePng(100, 100))).status, 200, 'a smaller one is fine');
    } finally {
      await small.close();
    }
  });

  test('the limit is a setting: a 13 MB picture is refused by default and accepted when the setting is raised', async () => {
    // random pixels in an uncompressed PNG: about 13.2 MB, over the default 10 MB and over any fixed cap on the request
    const big = await sharp(randomBytes(2200 * 2000 * 3), { raw: { width: 2200, height: 2000, channels: 3 } }).png({ compressionLevel: 0 }).toBuffer();
    assert.ok(big.length > 13_000_000, `test picture is ${big.length} bytes`);
    assert.equal((await upload(await t.client(), big)).status, 413, 'the default limit is 10 MB');

    const roomy = await startTestApp({ UPLOAD_MAX_BYTES: '30000000' });
    try {
      const r = await upload(await roomy.client(), big);
      assert.equal(r.status, 200, JSON.stringify(r.json));
      assert.equal(r.json.width, 2200);
      assert.equal(r.json.height, 2000);
    } finally {
      await roomy.close();
    }
  });
});

describe('limits per person', () => {
  test('there is a ceiling on how many pictures one person keeps, and removing one makes room', async () => {
    const capped = await startTestApp({ MAX_MEDIA_PER_PRINCIPAL: '2' });
    try {
      const c = await capped.client();
      const a = await upload(c, await samplePng(50, 50));
      assert.equal(a.status, 200);
      assert.equal((await upload(c, await samplePng(51, 51))).status, 200);
      const third = await upload(c, await samplePng(52, 52));
      assert.equal(third.status, 409);
      assert.match(third.json.error.message, /2 pictures already/);
      assert.equal((await c.del(`/api/media/${a.json.id}`)).status, 200);
      assert.equal((await upload(c, await samplePng(52, 52))).status, 200);
    } finally {
      await capped.close();
    }
  });

  test('uploads are rate limited per person', async () => {
    const c = await t.client();
    const tiny = await samplePng(16, 16);
    for (let i = 0; i < 60; i++) assert.equal((await upload(c, tiny)).status, 200, `upload ${i}`);
    const r = await upload(c, tiny);
    assert.equal(r.status, 429);
    assert.ok(Number(r.headers.get('retry-after')) >= 1);
  });
});

describe('privacy and removal', () => {
  test('a picture can be read only by its owner', async () => {
    const owner = await newUser(t, 'media.owner@example.com');
    const other = await t.client();
    const up = await upload(owner, await samplePng(80, 80));
    const id = up.json.id as string;
    assert.equal((await owner.get(`/api/media/${id}`)).status, 200);
    assert.equal((await other.get(`/api/media/${id}`)).status, 404);
    assert.equal((await other.get(`/api/media/${id}?thumb=1`)).status, 404);
    assert.equal((await other.del(`/api/media/${id}`)).status, 404);
    assert.equal((await new Client(t.base).get(`/api/media/${id}`)).status, 401);
    assert.equal((await owner.get(`/m/anything-here-at-all/${id}`)).status, 404, 'and no public address exists until a wish that uses it is shared');
    assert.equal((await owner.get('/api/media/..%2F..%2Fserver%2Fconfig.ts')).status, 404);
  });

  test("a person's list holds only their own pictures, and only safe fields", async () => {
    const a = await t.client();
    const b = await t.client();
    const first = await upload(a, await samplePng(60, 60));
    const second = await upload(a, await samplePng(70, 70));
    await upload(b, await samplePng(90, 90));
    const list = (await a.get('/api/media')).json.media;
    assert.deepEqual(list.map((m: { id: string }) => m.id), [second.json.id, first.json.id], 'newest first');
    for (const m of list) assert.deepEqual(Object.keys(m).sort(), ['bytes', 'createdAt', 'height', 'id', 'thumbUrl', 'url', 'width']);
    assert.equal((await b.get('/api/media')).json.media.length, 1);
  });

  test('deleting removes the files from disk, and deleting twice is a 404', async () => {
    const c = await t.client();
    const up = await upload(c, await samplePng(90, 90));
    const id = up.json.id as string;
    assert.ok(mediaFiles().includes(`${id}.webp`) && mediaFiles().includes(`${id}.t.webp`));
    const del = await c.del(`/api/media/${id}`);
    assert.deepEqual(del.json, { ok: true });
    assert.ok(!mediaFiles().includes(`${id}.webp`) && !mediaFiles().includes(`${id}.t.webp`), 'both files are gone');
    assert.equal((await c.get(`/api/media/${id}`)).status, 404);
    assert.ok(!(await c.get('/api/media')).json.media.some((m: { id: string }) => m.id === id));
    assert.equal((await c.del(`/api/media/${id}`)).status, 404);
    assert.ok((t.running.app.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'media.deleted' AND target_id = ?", id)?.n ?? 0) === 1, 'the removal is logged');
  });
});
