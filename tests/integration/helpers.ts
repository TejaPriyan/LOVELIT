// Shared helpers for the integration tests: start the real application on a temporary database
// and talk to it over HTTP exactly like a browser would (cookies, CSRF header, JSON).

import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { createApp, type RunningApp } from '../../server/app.ts';
import { loadConfig, type Config } from '../../server/config.ts';
import type { AssetFull } from '../../shared/types.ts';
import { Client, registerUser } from './client.ts';

export { Client, docWithAsset, docWithPicture, helloDoc, registerUser, type Res } from './client.ts';

export interface TestApp {
  running: RunningApp;
  cfg: Config;
  base: string;
  dir: string;
  close(): Promise<void>;
  client(): Promise<Client>;
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const port = (s.address() as { port: number }).port;
      s.close(() => resolve(port));
    });
  });
}

export async function startTestApp(env: Record<string, string> = {}): Promise<TestApp> {
  const dir = mkdtempSync(join(tmpdir(), 'lovelit-test-'));
  const port = await freePort();
  const cfg = loadConfig(
    {},
    { NODE_ENV: 'test', DATA_DIR: dir, PORT: String(port), HOST: '127.0.0.1', PUBLIC_BASE_URL: `http://127.0.0.1:${port}`, PAYMENTS_PROVIDER: 'simulator', LOG_LEVEL: 'silent', RENDER_ENABLED: 'false', ...env },
  );
  const running = await createApp(cfg);
  const base = `http://127.0.0.1:${port}`;
  const app: TestApp = {
    running,
    cfg,
    base,
    dir,
    async close() {
      await running.close();
      rmSync(dir, { recursive: true, force: true });
    },
    async client() {
      const c = new Client(base);
      await c.init();
      return c;
    },
  };
  return app;
}

/** A registered, signed-in person (a guest upgraded in place, like on the real sign-up page). */
export async function newUser(t: TestApp, email: string, password = 'a-long-test-password-1'): Promise<Client> {
  const c = await t.client();
  const r = await registerUser(c, email, password);
  if (r.status !== 200) throw new Error(`could not register ${email}: ${r.status} ${r.text}`);
  return c;
}

/**
 * An administrator. The website has no way to make one (that is the point), so the test promotes the
 * account in the database, the way the command line tool does; cli.test.ts covers the tool itself.
 */
export async function makeAdmin(t: TestApp, email = 'admin@example.com', password = 'an-admin-password-12'): Promise<Client> {
  await newUser(t, email, password);
  t.running.app.db.run("UPDATE users SET role = 'admin' WHERE email = ?", email);
  // a fresh sign-in, so the session the test holds is exactly what an administrator would have
  const c = new Client(t.base);
  await c.init();
  const r = await c.post('/api/auth/login', { email, password });
  if (r.status !== 200) throw new Error(`could not sign in the administrator: ${r.status} ${r.text}`);
  c.csrf = r.json.csrf;
  c.session = r.json;
  return c;
}

/** Buys a product through the shop with the simulator, the way a person would. Returns the paid order. */
export async function purchase(c: Client, productId: string): Promise<any> {
  const add = await c.post('/api/shop/cart', { productId });
  if (add.status !== 200) throw new Error(`could not add ${productId} to the cart: ${add.status} ${add.text}`);
  const order = await c.post('/api/shop/orders');
  if (order.status !== 200) throw new Error(`could not create the order: ${order.status} ${order.text}`);
  const paid = await c.post(`/api/shop/orders/${order.json.order.id}/simulate`, { outcome: 'success' });
  if (paid.status !== 200 || paid.json.order.status !== 'paid') throw new Error(`the simulated payment did not complete: ${paid.status} ${paid.text}`);
  return paid.json.order;
}

/** The catalogue as the server holds it, for choosing a free or a premium drawing. */
export function assetsOf(t: TestApp): AssetFull[] {
  return [...t.running.app.content.assets.values()];
}
export const firstFree = (t: TestApp): AssetFull => assetsOf(t).find((a) => a.tier === 'free' && a.kind !== 'envelope') as AssetFull;
export const firstInCollection = (t: TestApp, collection: string): AssetFull => assetsOf(t).find((a) => a.collection === collection) as AssetFull;

/** A real PNG picture to upload. */
export function samplePng(width = 600, height = 400, colour = '#C98799'): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: colour } }).png().toBuffer();
}

export async function upload(c: Client, bytes: Buffer, contentType = 'image/png') {
  return c.request('POST', '/api/media', undefined, { raw: bytes, contentType });
}
