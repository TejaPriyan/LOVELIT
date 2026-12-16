// A backup is only worth having if it can be restored. This test makes a backup of a running
// server that has real content (an account, a wish, a picture, a shared page and a paid order),
// then starts a second server from the backup alone and checks that all of it is there.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { createApp } from '../../server/app.ts';
import { loadConfig } from '../../server/config.ts';
import { BackupError, makeBackup } from '../../scripts/backup.ts';
import { Client, helloDoc, registerUser, startTestApp, type TestApp } from './helpers.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

let t: TestApp;
let where: string;
before(async () => {
  t = await startTestApp();
  where = mkdtempSync(join(tmpdir(), 'lovelit-backup-'));
});
after(async () => {
  await t.close();
  rmSync(where, { recursive: true, force: true });
});

const freePort = () =>
  new Promise<number>((resolvePort, reject) => {
    const s = createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const port = (s.address() as { port: number }).port;
      s.close(() => resolvePort(port));
    });
  });

describe('backup and restore', () => {
  const email = 'keeper@example.com';
  const password = 'a-long-test-password-1';
  let pictureId = '';
  let publicId = '';
  let projectId = '';
  let backupFolder = '';
  let pictureBytes: Buffer = Buffer.alloc(0);

  test('a running server with real content can be backed up with the command line tool', async () => {
    const c = new Client(t.base);
    await c.init();
    assert.equal((await registerUser(c, email, password)).status, 200);

    const png = await sharp({ create: { width: 64, height: 48, channels: 3, background: '#c98799' } }).png().toBuffer();
    const up = await c.post('/api/media', undefined, { raw: png, contentType: 'image/png' });
    assert.equal(up.status, 200, up.text);
    pictureId = up.json.id;
    pictureBytes = (await c.get(up.json.url)).buffer;

    const project = await c.createProject(helloDoc('Kept safe'));
    projectId = project.id;
    const published = await c.post(`/api/projects/${project.id}/publish`, {});
    assert.equal(published.status, 200, published.text);
    publicId = published.json.publicId;

    // a paid (simulated) order, so the shop's records are in the backup too
    const products = (await c.get('/api/shop/products')).json.products as { id: string }[];
    assert.ok(products.length > 0);
    assert.equal((await c.post('/api/shop/cart', { productId: products[0]?.id })).status, 200);
    const order = await c.post('/api/shop/orders', {});
    assert.equal(order.status, 200, order.text);
    const paid = await c.post(`/api/shop/orders/${order.json.order.id}/simulate`, { outcome: 'success' });
    assert.equal(paid.status, 200, paid.text);

    const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: 'test', DATA_DIR: t.dir, PAYMENTS_PROVIDER: 'simulator', LOG_LEVEL: 'silent' };
    delete env.SESSION_SECRET;
    const ran = spawnSync(process.execPath, ['scripts/backup.ts', where], { cwd: ROOT, env, encoding: 'utf8' });
    assert.equal(ran.status, 0, `${ran.stdout}${ran.stderr}`);
    assert.match(ran.stdout, /Backup written to /);
    assert.match(ran.stdout, /integrity check ok/);

    const made = readdirSync(where).filter((n) => n.startsWith('lovelit-backup-'));
    assert.equal(made.length, 1);
    backupFolder = join(where, made[0] as string);
    for (const name of ['lovelit.test.db', 'backup.json', 'media']) assert.ok(existsSync(join(backupFolder, name)), `${name} is in the backup`);
  });

  test('the manifest says what was saved, and holds no secret', () => {
    const text = readFileSync(join(backupFolder, 'backup.json'), 'utf8');
    const m = JSON.parse(text);
    assert.equal(m.format, 1);
    assert.equal(m.integrityCheck, 'ok');
    assert.equal(m.environment, 'development');
    assert.deepEqual(m.migrations, ['001_init.sql', '002_enhancements.sql', '003_signatures_voice.sql']);
    assert.equal(m.counts.users, 1);
    assert.equal(m.counts.projects, 1);
    assert.equal(m.counts.publications, 1);
    assert.equal(m.counts.paidOrders, 1);
    assert.equal(m.counts.pictures, 1);
    assert.equal(m.files.pictures, 2, 'a picture and its thumbnail');
    assert.match(m.databaseSha256, /^[0-9a-f]{64}$/);
    assert.ok(!text.includes(t.cfg.secret), 'the server secret is not in the backup');
    assert.ok(!existsSync(join(backupFolder, '.dev-secret')), 'the development secret file is not copied');
  });

  test('a server started from the backup alone has the account, wish, picture, link and order', async () => {
    const port = await freePort();
    const cfg = loadConfig(
      {},
      { NODE_ENV: 'test', DATA_DIR: backupFolder, PORT: String(port), HOST: '127.0.0.1', PUBLIC_BASE_URL: `http://127.0.0.1:${port}`, PAYMENTS_PROVIDER: 'simulator', LOG_LEVEL: 'silent', RENDER_ENABLED: 'false' },
    );
    const restored = await createApp(cfg);
    try {
      const base = `http://127.0.0.1:${port}`;
      const c = new Client(base);
      await c.init();
      const login = await c.post('/api/auth/login', { email, password });
      assert.equal(login.status, 200, login.text);
      c.csrf = login.json.csrf;

      const projects = await c.get('/api/projects');
      assert.deepEqual((projects.json.projects as { id: string }[]).map((p) => p.id), [projectId]);

      const picture = await c.get(`/api/media/${pictureId}`);
      assert.equal(picture.status, 200);
      assert.ok(picture.buffer.equals(pictureBytes), 'the picture is byte for byte the same');

      const pub = await new Client(base).get(`/api/public/${publicId}`);
      assert.equal(pub.status, 200, 'the shared link still works at the same address');
      assert.equal(pub.json.wish.title, 'Kept safe');

      const orders = await c.get('/api/shop/orders');
      assert.equal(orders.json.orders.length, 1);
      assert.equal(orders.json.orders[0].status, 'paid');
      assert.match(orders.json.orders[0].receiptNo, /^SIM-/);
      const library = await c.get('/api/library');
      assert.ok(library.json.collections.length >= 1, 'what the order unlocked is still unlocked');
    } finally {
      await restored.close();
    }
  });

  test('the live server carries on as before while and after it is backed up', async () => {
    const c = new Client(t.base);
    await c.init();
    const login = await c.post('/api/auth/login', { email, password });
    assert.equal(login.status, 200);
    c.csrf = login.json.csrf;
    assert.equal((await c.get('/api/projects')).json.projects.length, 1);
    assert.ok((await c.get(`/api/media/${pictureId}`)).buffer.equals(pictureBytes));
    assert.equal((await new Client(t.base).get(`/api/public/${publicId}`)).status, 200);
  });

  test('a backup is never written over another, and never into the data folder', () => {
    const now = new Date('2026-11-16T07:30:00Z');
    const first = makeBackup(t.cfg, where, now);
    assert.match(first.folder, /lovelit-backup-20261116-073000Z$/);
    assert.throws(() => makeBackup(t.cfg, where, now), (e: unknown) => e instanceof BackupError && /already exists/.test(e.message));
    assert.throws(() => makeBackup(t.cfg, t.dir), (e: unknown) => e instanceof BackupError && /outside the data folder/.test(e.message));
    assert.throws(() => makeBackup(t.cfg, join(t.dir, 'media')), (e: unknown) => e instanceof BackupError && /outside the data folder/.test(e.message));
  });

  test('with no database there is nothing to back up, and it says so', () => {
    const empty = mkdtempSync(join(tmpdir(), 'lovelit-empty-'));
    try {
      const cfg = { dbPath: join(empty, 'lovelit.db'), dataDir: empty, mediaDir: join(empty, 'media'), previewsDir: join(empty, 'share-previews') };
      assert.throws(() => makeBackup(cfg, where), (e: unknown) => e instanceof BackupError && /nothing to back up/.test(e.message));
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });

  test('the command line tool without a folder prints the usage', () => {
    const r = spawnSync(process.execPath, ['scripts/backup.ts'], { cwd: ROOT, env: { ...process.env, NODE_ENV: 'test', DATA_DIR: t.dir }, encoding: 'utf8' });
    assert.notEqual(r.status, 0);
    assert.match(`${r.stdout}${r.stderr}`, /Usage: node scripts\/backup\.ts/);
  });
});
