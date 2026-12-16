// The administrator's tools. These tests check who can reach them, that what they show is true, and that
// every change is written to the activity log with the person who made it.

import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';
import { Client, docWithPicture, helloDoc, makeAdmin, newUser, purchase, samplePng, startTestApp, upload, type TestApp } from './helpers.ts';

let t: TestApp;
let admin: Client;

before(async () => {
  t = await startTestApp();
  admin = await makeAdmin(t, 'admin@example.com');
});
after(async () => {
  await t.close();
});
beforeEach(() => {
  t.running.app.limiter.reset();
});

const db = () => t.running.app.db;
const principalOf = (email: string): string => (db().get<{ principal_id: string }>('SELECT principal_id FROM users WHERE email = ?', email) as { principal_id: string }).principal_id;
const anonymous = () => new Client(t.base);
const entries = async (prefix = '', limit = 200): Promise<any[]> => (await admin.get(`/api/admin/audit?action=${encodeURIComponent(prefix)}&limit=${limit}`)).json.entries;

describe('who can reach the administrator tools', () => {
  test('a visitor, a signed-in person and an administrator get three different answers', async () => {
    const guest = await t.client();
    const asGuest = await guest.get('/api/admin/summary');
    assert.equal(asGuest.status, 401);
    assert.equal(asGuest.json.error.message, 'Sign in to continue.');

    const person = await newUser(t, 'person@example.com');
    const asPerson = await person.get('/api/admin/summary');
    assert.equal(asPerson.status, 403);
    assert.equal(asPerson.json.error.message, 'This area is for administrators.');

    assert.equal((await admin.get('/api/admin/summary')).status, 200);
  });

  test('nobody becomes an administrator through the website', async () => {
    const c = await t.client();
    const r = await c.post('/api/auth/register', { email: 'sneaky@example.com', password: 'a-long-test-password-1', role: 'admin', isAdmin: true });
    assert.equal(r.status, 200);
    assert.equal(r.json.user.role, 'user', 'a role in the sign-up request is ignored');
    c.csrf = r.json.csrf;

    const p = await c.patch('/api/auth/profile', { displayName: 'Sneaky', role: 'admin' });
    assert.equal(p.status, 200);
    assert.equal(p.json.user.role, 'user', 'a role in a profile change is ignored');

    const login = await anonymous().post('/api/auth/login', { email: 'sneaky@example.com', password: 'a-long-test-password-1', role: 'admin' }, { csrf: false }).catch(() => null);
    assert.ok(login === null || login.status !== 200 || login.json.user.role !== 'admin');

    assert.equal(db().get<{ role: string }>('SELECT role FROM users WHERE email = ?', 'sneaky@example.com')?.role, 'user');
    assert.equal((await c.get('/api/admin/summary')).status, 403);
  });

  test('an administrator is signed out the moment their account is disabled', async () => {
    const second = await makeAdmin(t, 'second-admin@example.com');
    assert.equal((await second.get('/api/admin/summary')).status, 200);
    const off = await admin.post(`/api/admin/users/${principalOf('second-admin@example.com')}/disable`);
    assert.equal(off.status, 200);
    const after = await second.get('/api/admin/summary');
    assert.equal(after.status, 401);
    assert.equal(after.json.error.message, 'Your session has expired. Reload the page to continue.');
    // and cannot sign back in
    const again = await anonymous().post('/api/auth/login', { email: 'second-admin@example.com', password: 'an-admin-password-12' }, { csrf: false });
    assert.notEqual(again.status, 200);
  });
});

describe('summary', () => {
  let s: TestApp;
  let a: Client;
  before(async () => {
    s = await startTestApp();
    a = await makeAdmin(s, 'boss@example.com');
  });
  after(async () => {
    await s.close();
  });
  beforeEach(() => {
    s.running.app.limiter.reset();
  });
  const summary = async () => (await a.get('/api/admin/summary')).json;

  test('begins with one administrator and nothing else', async () => {
    const x = await summary();
    assert.equal(x.users, 1);
    assert.equal(x.admins, 1);
    assert.equal(x.guests, 0, 'the sign-in page visitor who became the administrator is not a guest any more');
    assert.equal(x.projects, 0);
    assert.equal(x.pictures, 0);
    assert.deepEqual(x.publications, { active: 0, total: 0 });
    assert.deepEqual(x.orders, { paid: 0, pending: 0, failed: 0, total: 0 });
    assert.equal(x.revenuePaise, 0);
    assert.equal(x.simulatedPaise, 0);
    assert.deepEqual(x.videos, { done: 0, failed: 0 });
  });

  test('says which seller settings still hold their placeholder text, and stops saying it once they are set', async () => {
    assert.deepEqual((await summary()).seller, { missing: ['MERCHANT_NAME', 'MERCHANT_ADDRESS'] });

    const half = await startTestApp({ MERCHANT_NAME: 'Rose & Paper Studio' });
    try {
      assert.deepEqual((await (await makeAdmin(half, 'half@example.com')).get('/api/admin/summary')).json.seller, { missing: ['MERCHANT_ADDRESS'] });
    } finally {
      await half.close();
    }

    const done = await startTestApp({ MERCHANT_NAME: 'Rose & Paper Studio', MERCHANT_ADDRESS: '12 Example Lane, Pune 411001' });
    try {
      assert.deepEqual((await (await makeAdmin(done, 'done@example.com')).get('/api/admin/summary')).json.seller, { missing: [] });
    } finally {
      await done.close();
    }
  });

  test('counts people, drafts, pictures, shared wishes and orders as they appear', async () => {
    const g1 = await s.client();
    await s.client();
    const u1 = await newUser(s, 'one@example.com');
    const u2 = await newUser(s, 'two@example.com');
    let x = await summary();
    assert.equal(x.users, 3);
    assert.equal(x.admins, 1);
    assert.equal(x.guests, 2, 'two visitors with a guest session');

    const a1 = await u1.createProject(helloDoc('One A'));
    const a2 = await u1.createProject(helloDoc('One B'));
    const b1 = await g1.createProject(helloDoc('Guest'));
    assert.equal((await u1.del(`/api/projects/${a2.id}`)).status, 200);
    assert.equal((await upload(u1, await samplePng())).status, 200);
    x = await summary();
    assert.equal(x.projects, 2, 'a deleted draft is not counted');
    assert.equal(x.pictures, 1);

    const pa = (await u1.post(`/api/projects/${a1.id}/publish`, {})).json;
    const pb = (await g1.post(`/api/projects/${b1.id}/publish`, {})).json;
    x = await summary();
    assert.deepEqual(x.publications, { active: 2, total: 2 });
    await u1.post(`/api/publications/${pa.id}/unpublish`);
    await g1.post(`/api/publications/${pb.id}/revoke`, {});
    x = await summary();
    assert.deepEqual(x.publications, { active: 0, total: 1 }, 'a hidden link still exists; a revoked one does not count');

    const paid = await purchase(u1, 'botanical-flower-pack');
    await u2.post('/api/shop/cart', { productId: 'vintage-envelope-collection' });
    const o2 = (await u2.post('/api/shop/orders')).json.order;
    await u2.post(`/api/shop/orders/${o2.id}/simulate`, { outcome: 'failure' });
    x = await summary();
    assert.deepEqual(x.orders, { paid: 1, pending: 0, failed: 1, total: 2 });

    assert.equal(x.simulatedPaise, 1900, 'a simulated payment is shown, but as practice money');
    assert.equal(x.revenuePaise, 0, 'and never as revenue');
    // The real-money side needs a real payment provider, which this machine cannot reach. Flipping the flag
    // on the stored payment checks that the two sums are kept apart by the payment itself, not by the order.
    s.running.app.db.run('UPDATE payments SET simulated = 0 WHERE order_id = ?', paid.id);
    x = await summary();
    assert.equal(x.revenuePaise, 1900);
    assert.equal(x.simulatedPaise, 0);
  });

  test('says how payments and video are set up, and which environment this is', async () => {
    const x = await summary();
    assert.deepEqual(x.payments, { provider: 'simulator', simulated: true, canPurchase: true });
    assert.equal(x.rendering.available, false);
    assert.match(x.rendering.reason, /switched off/);
    assert.equal(x.environment, 'development');
    assert.equal(x.baseUrl, s.base);
    assert.ok(Math.abs(x.generatedAt - Date.now()) < 5000);
  });

  test('says plainly when purchases are off', async () => {
    const off = await startTestApp({ PAYMENTS_PROVIDER: 'none' });
    try {
      const c = await makeAdmin(off);
      const x = (await c.get('/api/admin/summary')).json;
      assert.deepEqual(x.payments, { provider: 'none', simulated: false, canPurchase: false });
    } finally {
      await off.close();
    }
  });
});

describe('people', () => {
  before(async () => {
    await newUser(t, 'maya.rao@example.com');
    await newUser(t, 'under_score@example.com');
    await newUser(t, 'plain@example.com');
  });

  test('lists registered people with what an administrator needs, and nothing secret', async () => {
    const r = await admin.get('/api/admin/users?q=maya');
    assert.equal(r.status, 200);
    assert.equal(r.json.users.length, 1);
    const u = r.json.users[0];
    assert.deepEqual(Object.keys(u).sort(), ['createdAt', 'disabledAt', 'displayName', 'email', 'id', 'projects', 'role']);
    assert.equal(u.email, 'maya.rao@example.com');
    assert.equal(u.role, 'user');
    assert.equal(u.disabledAt, null);
    assert.equal(u.id, principalOf('maya.rao@example.com'));
    assert.ok(!/password|hash|token|csrf/i.test(r.text), 'no credential of any kind in the answer');
  });

  test('guests are not listed, because they have no account to manage', async () => {
    await t.client();
    const all = (await admin.get('/api/admin/users?limit=200')).json.users as { email: string }[];
    assert.ok(all.length >= 4);
    assert.ok(all.every((u) => u.email.includes('@')));
  });

  test('search ignores case and treats % and _ as ordinary characters', async () => {
    assert.equal((await admin.get('/api/admin/users?q=MAYA.RAO')).json.users.length, 1);
    assert.equal((await admin.get(`/api/admin/users?q=${encodeURIComponent('%')}`)).json.users.length, 0, '% is not a wildcard');
    const under = (await admin.get(`/api/admin/users?q=${encodeURIComponent('_')}`)).json.users as { email: string }[];
    assert.deepEqual(under.map((u) => u.email), ['under_score@example.com'], '_ is not a wildcard');
    assert.equal((await admin.get(`/api/admin/users?q=${encodeURIComponent("' OR 1=1 --")}`)).json.users.length, 0);
  });

  test('the limit is honoured, and a bad limit falls back to the default instead of failing', async () => {
    assert.equal((await admin.get('/api/admin/users?limit=2')).json.users.length, 2);
    for (const bad of ['abc', '0', '-5', '1.5', '']) {
      const r = await admin.get(`/api/admin/users?limit=${bad}`);
      assert.equal(r.status, 200, `limit=${bad}`);
      assert.ok(r.json.users.length >= 4);
    }
    assert.equal((await admin.get('/api/admin/users?limit=100000')).status, 200);
  });

  test('counts each person\'s drafts and leaves out the deleted ones', async () => {
    const c = await newUser(t, 'drafts@example.com');
    const one = await c.createProject(helloDoc('One'));
    await c.createProject(helloDoc('Two'));
    await c.del(`/api/projects/${one.id}`);
    const u = (await admin.get('/api/admin/users?q=drafts@')).json.users[0];
    assert.equal(u.projects, 1);
  });

  test('disabling an account ends its sessions, blocks sign-in, and enabling brings it back', async () => {
    const email = 'switch@example.com';
    const c = await newUser(t, email, 'switch-password-123');
    const id = principalOf(email);
    assert.equal((await c.get('/api/projects')).status, 200);

    const off = await admin.post(`/api/admin/users/${id}/disable`);
    assert.deepEqual(off.json, { ok: true });
    const blocked = await c.get('/api/projects');
    assert.equal(blocked.status, 401, 'the session the person already had stops working');
    const login = await anonymous().post('/api/auth/login', { email, password: 'switch-password-123' }, { csrf: false });
    assert.notEqual(login.status, 200);
    const listed = (await admin.get('/api/admin/users?q=switch@')).json.users[0];
    assert.ok(listed.disabledAt > 0);

    const on = await admin.post(`/api/admin/users/${id}/enable`);
    assert.deepEqual(on.json, { ok: true });
    assert.equal((await c.get('/api/projects')).status, 401, 'enabling does not revive the session that was open when the account was disabled');
    const fresh = new Client(t.base);
    await fresh.init();
    const back = await fresh.post('/api/auth/login', { email, password: 'switch-password-123' });
    assert.equal(back.status, 200, 'the same password works again');
    assert.equal((await admin.get('/api/admin/users?q=switch@')).json.users[0].disabledAt, null);
  });

  test('an administrator cannot disable themselves, and an unknown account is a clear error', async () => {
    const me = principalOf('admin@example.com');
    const self = await admin.post(`/api/admin/users/${me}/disable`);
    assert.equal(self.status, 409);
    assert.equal(self.json.error.message, 'You cannot disable your own account.');
    assert.equal((await admin.get('/api/admin/summary')).status, 200, 'and is still signed in');
    const none = await admin.post('/api/admin/users/p_doesnotexist/disable');
    assert.equal(none.status, 404);
    assert.equal(none.json.error.message, 'That account does not exist.');
    assert.equal((await admin.post('/api/admin/users/p_doesnotexist/enable')).status, 404);
  });

  test('both changes are written to the activity log with who did them', async () => {
    const email = 'logged@example.com';
    await newUser(t, email);
    const id = principalOf(email);
    await admin.post(`/api/admin/users/${id}/disable`);
    await admin.post(`/api/admin/users/${id}/enable`);
    const log = (await entries('admin.user_')).filter((e) => e.targetId === id);
    assert.deepEqual(log.map((e) => e.action), ['admin.user_enabled', 'admin.user_disabled'], 'newest first');
    for (const e of log) {
      assert.equal(e.actorId, principalOf('admin@example.com'));
      assert.equal(e.actorRole, 'admin');
      assert.equal(e.targetType, 'user');
    }
  });
});

describe('shared wishes', () => {
  const dataUrl = async (): Promise<string> => `data:image/png;base64,${(await samplePng(1600, 900, '#8B4F63')).toString('base64')}`;
  async function share(c: Client, title: string, extra: Record<string, unknown> = {}) {
    const project = await c.createProject(helloDoc(title));
    const r = await c.post(`/api/projects/${project.id}/publish`, extra);
    assert.equal(r.status, 200);
    return { project, pub: r.json };
  }
  const listed = async (query = ''): Promise<any[]> => (await admin.get(`/api/admin/publications?limit=200${query}`)).json.publications;

  test('lists every shared wish with its owner and its real address, and none of its content', async () => {
    const owner = await newUser(t, 'sharer@example.com');
    const guest = await t.client();
    const mine = await share(owner, 'Listed by owner');
    const theirs = await share(guest, 'Listed by guest');
    const all = await listed();
    const a = all.find((p) => p.id === mine.pub.id);
    const b = all.find((p) => p.id === theirs.pub.id);
    assert.ok(a && b);
    assert.equal(a.ownerEmail, 'sharer@example.com');
    assert.equal(a.ownerId, principalOf('sharer@example.com'));
    assert.equal(a.url, mine.pub.url);
    assert.equal(a.url, `${t.base}/w/${mine.pub.publicId}`);
    assert.equal(a.status, 'active');
    assert.equal(a.views, 0);
    assert.equal(b.ownerEmail, null, 'a guest has no email address');
    assert.deepEqual(Object.keys(a).sort(), ['expiresAt', 'id', 'ownerEmail', 'ownerId', 'publishedAt', 'revokedReason', 'status', 'title', 'url', 'views']);
  });

  test('the status filter and the status shown agree, including for a link that has just expired', async () => {
    const owner = await newUser(t, 'expiring@example.com');
    const { pub } = await share(owner, 'Expiring soon', { expiresAt: Date.now() + 120_000 });
    assert.ok((await listed('&status=active')).some((p) => p.id === pub.id));
    // the housekeeping run has not recorded it yet: the stored status is still "active"
    db().run('UPDATE publications SET expires_at = ? WHERE id = ?', Date.now() - 1000, pub.id);
    assert.equal(db().get<{ status: string }>('SELECT status FROM publications WHERE id = ?', pub.id)?.status, 'active');
    const expired = await listed('&status=expired');
    assert.ok(expired.some((p) => p.id === pub.id));
    assert.equal(expired.find((p) => p.id === pub.id).status, 'expired');
    assert.ok(!(await listed('&status=active')).some((p) => p.id === pub.id), 'not listed as active');
    assert.equal((await listed('&status=nonsense')).length, 0);
  });

  test('a takedown turns the link off for everyone, removes its picture and share preview, and says why', async () => {
    const owner = await newUser(t, 'taken@example.com');
    const picture = await upload(owner, await samplePng());
    const project = await owner.createProject(docWithPicture(picture.json.id, 'Taken down'));
    const pub = (await owner.post(`/api/projects/${project.id}/publish`, { preview: await dataUrl() })).json;
    const visitor = anonymous();
    assert.equal((await visitor.get(`/api/public/${pub.publicId}`)).status, 200);
    assert.equal((await visitor.get(`/m/${pub.publicId}/${picture.json.id}`)).status, 200);
    assert.equal((await visitor.get(`/w/${pub.publicId}/preview.jpg`)).status, 200);
    assert.ok(existsSync(join(t.cfg.previewsDir, `${pub.publicId}.jpg`)));

    const r = await admin.post(`/api/admin/publications/${pub.id}/takedown`, { reason: 'Reported as abusive' });
    assert.deepEqual(r.json, { ok: true });

    const gone = await visitor.get(`/api/public/${pub.publicId}`);
    assert.equal(gone.status, 410);
    assert.equal(gone.json.error.status, 'revoked');
    assert.ok(!/person who made it/.test(gone.json.error.message), 'the message does not blame the owner for an administrator action');
    assert.equal((await visitor.get(`/w/${pub.publicId}`)).status, 410);
    assert.equal((await visitor.get(`/m/${pub.publicId}/${picture.json.id}`)).status, 404);
    assert.equal((await visitor.get(`/w/${pub.publicId}/preview.jpg`)).status, 404);
    assert.ok(!existsSync(join(t.cfg.previewsDir, `${pub.publicId}.jpg`)), 'the preview is gone from disk');

    const mine = (await owner.get(`/api/publications/${pub.id}`)).json;
    assert.equal(mine.status, 'revoked');
    assert.equal(mine.revokedReason, 'Taken down by an administrator: Reported as abusive');
    assert.equal((await owner.post(`/api/publications/${pub.id}/unpublish`)).status, 409, 'the owner cannot undo it');
    assert.equal((await owner.patch(`/api/publications/${pub.id}`, { expiresAt: null })).status, 409);

    const row = (await listed('&status=revoked')).find((p) => p.id === pub.id);
    assert.equal(row.revokedReason, 'Taken down by an administrator: Reported as abusive');

    const log = (await entries('admin.publication_takedown')).find((e) => e.targetId === pub.id);
    assert.ok(log);
    assert.deepEqual(log.detail, { reason: 'Reported as abusive' });
    assert.equal(log.actorId, principalOf('admin@example.com'));
  });

  test('a takedown needs a reason and an existing wish, and a refused one changes nothing', async () => {
    const owner = await newUser(t, 'kept@example.com');
    const { pub } = await share(owner, 'Stays up');
    for (const body of [{}, { reason: '' }, { reason: '  ab  ' }, { reason: 'x'.repeat(201) }, { reason: 12 }]) {
      const r = await admin.post(`/api/admin/publications/${pub.id}/takedown`, body);
      assert.equal(r.status, 400, JSON.stringify(body).slice(0, 40));
    }
    assert.equal((await admin.post(`/api/admin/publications/${pub.id}/takedown`, { reason: '  ab  ' })).json.error.message, 'Say why it is being taken down.');
    assert.equal((await anonymous().get(`/api/public/${pub.publicId}`)).status, 200, 'still live');
    const none = await admin.post('/api/admin/publications/pub_doesnotexist/takedown', { reason: 'No such wish' });
    assert.equal(none.status, 404);
    assert.equal(none.json.error.message, 'That shared wish does not exist.');
    assert.equal((await admin.post(`/api/admin/publications/${pub.id}/takedown`, { reason: 'x'.repeat(200) })).status, 200, 'the longest allowed reason works');
  });
});

describe('products and prices', () => {
  const productsAdmin = async (): Promise<any[]> => (await admin.get('/api/admin/products')).json.products;
  const productAdmin = async (id: string) => (await productsAdmin()).find((p) => p.id === id);
  const patch = (id: string, body: unknown) => admin.patch(`/api/admin/products/${id}`, body);

  test('lists all six products with their price in paise and how many people own each', async () => {
    const list = await productsAdmin();
    assert.equal(list.length, 6);
    assert.deepEqual(list.map((p) => p.pricePaise).sort((x, y) => x - y), [1900, 2900, 3900, 4900, 7900, 9900]);
    for (const p of list) {
      assert.ok(Number.isInteger(p.pricePaise));
      assert.ok(Array.isArray(p.collections) && p.collections.length >= 1);
      assert.equal(p.active, true);
      assert.ok(Number.isInteger(p.owners) && p.owners >= 0);
    }
    const owner = await newUser(t, 'owner-count@example.com');
    const before = (await productAdmin('vintage-envelope-collection')).owners;
    await purchase(owner, 'vintage-envelope-collection');
    assert.equal((await productAdmin('vintage-envelope-collection')).owners, before + 1);
  });

  test('a new price applies to new orders only, and an order already made keeps the price it was made at', async () => {
    const early = await newUser(t, 'early-buyer@example.com');
    await early.post('/api/shop/cart', { productId: 'butterfly-animation-pack' });
    const made = (await early.post('/api/shop/orders')).json;
    assert.equal(made.order.totalPaise, 3900);

    const r = await patch('butterfly-animation-pack', { pricePaise: 5000 });
    assert.deepEqual(r.json, { ok: true });
    try {
      const shop = (await anonymous().get('/api/shop/products')).json.products.find((p: any) => p.id === 'butterfly-animation-pack');
      assert.equal(shop.pricePaise, 5000, 'the shop shows the new price at once');

      assert.equal((await early.get(`/api/shop/orders/${made.order.id}`)).json.totalPaise, 3900, 'the order made earlier is unchanged');
      const paid = await early.post(`/api/shop/orders/${made.order.id}/simulate`, { outcome: 'success' });
      assert.equal(paid.json.order.status, 'paid');
      assert.equal(paid.json.order.totalPaise, 3900, 'and is paid at the price it showed');

      const late = await newUser(t, 'late-buyer@example.com');
      await late.post('/api/shop/cart', { productId: 'butterfly-animation-pack' });
      const second = (await late.post('/api/shop/orders')).json;
      assert.equal(second.order.totalPaise, 5000);
      assert.equal(second.payment.checkout.amount, 5000);
    } finally {
      await patch('butterfly-animation-pack', { pricePaise: 3900 });
    }
    assert.equal((await productAdmin('butterfly-animation-pack')).pricePaise, 3900);
  });

  test('a price must be whole paise within a sensible range', async () => {
    for (const bad of [1900.5, -1, '1900', null, 100_000_001, Number.NaN, {}]) {
      const r = await patch('botanical-flower-pack', { pricePaise: bad });
      assert.equal(r.status, 400, `pricePaise ${JSON.stringify(bad)}`);
    }
    const fractional = (await patch('botanical-flower-pack', { pricePaise: 1900.5 })).json.error;
    assert.equal(fractional.message, 'Enter the price in whole paise.', 'a sentence written for people stands alone');
    assert.equal(fractional.field, 'pricePaise', 'and the field comes back separately for the form');
    const wrongType = (await patch('botanical-flower-pack', { pricePaise: '1900' })).json.error;
    assert.match(wrongType.message, /^pricePaise: /, 'the validation library\'s own wording keeps the field name so it makes sense');
    assert.equal((await productAdmin('botanical-flower-pack')).pricePaise, 1900, 'nothing changed');
    assert.equal((await patch('botanical-flower-pack', { pricePaise: 1900 })).status, 200);
    assert.equal((await patch('does-not-exist', { pricePaise: 100 })).status, 404);
  });

  test('a product that is switched off disappears from the shop and cannot be bought, and comes back when switched on', async () => {
    const id = 'cinematic-animation-pack';
    assert.equal((await patch(id, { active: false })).status, 200);
    try {
      const shop = (await anonymous().get('/api/shop/products')).json.products as { id: string }[];
      assert.ok(!shop.some((p) => p.id === id));
      assert.equal((await anonymous().get(`/api/shop/products/${id}`)).status, 404);
      const buyer = await newUser(t, 'off-switch@example.com');
      const add = await buyer.post('/api/shop/cart', { productId: id });
      assert.equal(add.status, 404);
      assert.equal((await productAdmin(id)).active, false, 'the administrator still sees it');
    } finally {
      await patch(id, { active: true });
    }
    assert.ok(((await anonymous().get('/api/shop/products')).json.products as { id: string }[]).some((p) => p.id === id));
  });

  test('the name and description can be changed, but not emptied', async () => {
    const id = 'complete-scrapbook-bundle';
    const before = await productAdmin(id);
    assert.equal((await patch(id, { name: '' })).status, 400);
    assert.equal((await patch(id, { blurb: '   ' })).status, 400);
    assert.equal((await patch(id, { name: 'x'.repeat(81) })).status, 400);
    assert.equal((await patch(id, { name: 'The whole scrapbook' })).status, 200);
    try {
      assert.equal((await anonymous().get(`/api/shop/products/${id}`)).json.name, 'The whole scrapbook');
    } finally {
      await patch(id, { name: before.name, blurb: before.blurb });
    }
    assert.equal((await productAdmin(id)).name, before.name);
  });

  test('every change is logged with the old and the new value', async () => {
    const id = 'premium-birthday-templates';
    await patch(id, { pricePaise: 5500 });
    await patch(id, { pricePaise: 4900 });
    const log = (await entries('admin.product_updated')).filter((e) => e.targetId === id);
    assert.equal(log.length, 2);
    assert.deepEqual(log[0].detail.before, { pricePaise: 5500, active: true, name: 'Premium birthday templates' });
    assert.deepEqual(log[0].detail.after, { pricePaise: 4900, active: true, name: 'Premium birthday templates' });
    assert.equal(log[1].detail.before.pricePaise, 4900);
    assert.equal(log[1].detail.after.pricePaise, 5500);
    assert.equal(log[0].targetType, 'product');
  });
});

describe('orders and payment events', () => {
  test('lists orders with the buyer, the items, and whether the payment was only practice', async () => {
    const buyer = await newUser(t, 'orders-buyer@example.com');
    const paid = await purchase(buyer, 'botanical-flower-pack');
    const guest = await t.client();
    await guest.post('/api/shop/cart', { productId: 'vintage-envelope-collection' });
    const open = (await guest.post('/api/shop/orders')).json.order;

    const all = (await admin.get('/api/admin/orders?limit=200')).json.orders as any[];
    const a = all.find((o) => o.id === paid.id);
    const b = all.find((o) => o.id === open.id);
    assert.ok(a && b);
    assert.equal(a.email, 'orders-buyer@example.com');
    assert.equal(a.status, 'paid');
    assert.equal(a.totalPaise, 1900);
    assert.equal(a.items, 1);
    assert.equal(a.simulated, true);
    assert.match(a.receiptNo, /^SIM-\d{4}-\d{6}$/);
    assert.ok(a.paidAt > 0);
    assert.equal(b.email, null, 'a guest has no email address');
    assert.equal(b.paidAt, null);
    assert.equal(b.receiptNo, null);
    assert.ok(all.indexOf(b) < all.indexOf(a), 'newest first');
  });

  test('the status filter and the limit work', async () => {
    const paidOnly = (await admin.get('/api/admin/orders?status=paid&limit=200')).json.orders as { status: string }[];
    assert.ok(paidOnly.length >= 1);
    assert.ok(paidOnly.every((o) => o.status === 'paid'));
    assert.equal((await admin.get('/api/admin/orders?limit=1')).json.orders.length, 1);
    assert.deepEqual((await admin.get('/api/admin/orders?status=nonsense')).json.orders, []);
  });

  test('lists the payment events the shop has recorded, newest first', async () => {
    const buyer = await newUser(t, 'events-buyer@example.com');
    const paid = await purchase(buyer, 'vintage-envelope-collection');
    const r = await admin.get('/api/admin/payment-events');
    assert.equal(r.status, 200);
    const events = r.json.events as any[];
    assert.ok(events.length >= 1);
    assert.deepEqual(Object.keys(events[0]).sort(), ['eventId', 'id', 'outcome', 'provider', 'receivedAt', 'type']);
    assert.equal(events[0].provider, 'simulator');
    assert.equal(events[0].outcome, 'captured', 'the payment that was just made is the newest event');
    for (let i = 1; i < events.length; i++) assert.ok(events[i - 1].id > events[i].id);
    assert.ok(paid.id);
    assert.equal((await admin.get('/api/admin/payment-events?limit=1')).json.events.length, 1);
  });
});

describe('access grants', () => {
  const grant = (email: string, collectionId: string) => admin.post('/api/admin/entitlements', { email, collectionId });
  const revoke = (email: string, collectionId: string) => admin.post('/api/admin/entitlements/revoke', { email, collectionId });

  test('granting a collection unlocks it for that person, once, and it shows in their library as a gift', async () => {
    const email = 'gifted@example.com';
    const c = await newUser(t, email);
    const premium = [...t.running.app.content.assets.values()].find((a) => a.collection === 'butterfly-animation')!;
    assert.equal((await c.get(`/api/assets/${premium.id}/download.svg`)).status, 402, 'locked first');

    const first = await grant(email, 'butterfly-animation');
    assert.deepEqual(first.json, { ok: true, added: true });
    const again = await grant(email, 'butterfly-animation');
    assert.deepEqual(again.json, { ok: true, added: false }, 'a second grant adds nothing');

    assert.equal((await c.get(`/api/assets/${premium.id}/download.svg`)).status, 200, 'unlocked');
    const lib = (await c.get('/api/library')).json.collections as { id: string; source: string }[];
    assert.deepEqual(lib.filter((l) => l.id === 'butterfly-animation').map((l) => l.source), ['admin']);
    assert.ok((await c.get('/api/session')).json.entitlements.includes('butterfly-animation'));
    assert.equal(db().get<{ n: number }>("SELECT COUNT(*) AS n FROM entitlements WHERE principal_id = ? AND collection_id = 'butterfly-animation' AND revoked_at IS NULL", principalOf(email))?.n, 1);
  });

  test('the email is matched without regard to case or surrounding spaces', async () => {
    await newUser(t, 'mixed.case@example.com');
    const r = await grant('  Mixed.Case@Example.COM ', 'vintage-envelopes');
    assert.deepEqual(r.json, { ok: true, added: true });
  });

  test('refuses an unknown person, a disabled person, an unknown collection and a malformed request', async () => {
    const unknown = await grant('nobody@example.com', 'botanical-flowers');
    assert.equal(unknown.status, 404);
    assert.equal(unknown.json.error.message, 'No active account has that email address.');

    await newUser(t, 'disabled-grant@example.com');
    await admin.post(`/api/admin/users/${principalOf('disabled-grant@example.com')}/disable`);
    assert.equal((await grant('disabled-grant@example.com', 'botanical-flowers')).status, 404);

    await newUser(t, 'real-person@example.com');
    const badCollection = await grant('real-person@example.com', 'not-a-collection');
    assert.equal(badCollection.status, 400);
    assert.equal(badCollection.json.error.message, 'That collection does not exist.');
    for (const body of [{}, { email: 'real-person@example.com' }, { collectionId: 'botanical-flowers' }, { email: 'not an email', collectionId: 'botanical-flowers' }, { email: 'real-person@example.com', collectionId: '' }]) {
      assert.equal((await admin.post('/api/admin/entitlements', body)).status, 400, JSON.stringify(body));
    }
  });

  test('revoking takes the collection away again and says whether anything was removed', async () => {
    const email = 'revoked@example.com';
    const c = await newUser(t, email);
    await grant(email, 'botanical-flowers');
    const flower = [...t.running.app.content.assets.values()].find((a) => a.collection === 'botanical-flowers')!;
    assert.equal((await c.get(`/api/assets/${flower.id}/download.svg`)).status, 200);

    const first = await revoke(email, 'botanical-flowers');
    assert.deepEqual(first.json, { ok: true, removed: true });
    assert.deepEqual((await revoke(email, 'botanical-flowers')).json, { ok: true, removed: false });
    assert.equal((await c.get(`/api/assets/${flower.id}/download.svg`)).status, 402, 'locked again');
    assert.ok(!(await c.get('/api/session')).json.entitlements.includes('botanical-flowers'));

    // and a collection can be granted again after it was revoked
    assert.deepEqual((await grant(email, 'botanical-flowers')).json, { ok: true, added: true });
    assert.equal((await c.get(`/api/assets/${flower.id}/download.svg`)).status, 200);
  });

  test('both are logged, with the collection and whether anything changed', async () => {
    const email = 'grant-log@example.com';
    await newUser(t, email);
    await grant(email, 'scrapbook-ephemera');
    await grant(email, 'scrapbook-ephemera');
    await revoke(email, 'scrapbook-ephemera');
    const id = principalOf(email);
    const log = (await entries('admin.entitlement_')).filter((e) => e.targetId === id);
    assert.deepEqual(
      log.map((e) => [e.action, e.detail.added ?? e.detail.removed]),
      [['admin.entitlement_revoked', true], ['admin.entitlement_granted', false], ['admin.entitlement_granted', true]],
    );
    assert.ok(log.every((e) => e.detail.collectionId === 'scrapbook-ephemera'));
  });
});

describe('the activity log', () => {
  test('an administrator signing in is recorded, and a failed attempt is too', async () => {
    const c = anonymous();
    await c.init();
    const bad = await c.post('/api/auth/login', { email: 'admin@example.com', password: 'not the password' });
    assert.equal(bad.status, 401);
    const failed = (await entries('auth.login_failed'))[0];
    assert.equal(failed.detail.email, 'admin@example.com');
    assert.equal(failed.actorRole, 'guest', 'the attempt was made by a visitor who was not signed in');
    assert.notEqual(failed.actorId, principalOf('admin@example.com'));
    const mine = principalOf('admin@example.com');
    const ok = (await entries('auth.admin_login')).find((e) => e.targetId === mine);
    assert.ok(ok, 'the sign-in that made this administrator session is recorded');
    assert.equal(ok.actorId, mine);
    assert.equal(ok.actorRole, 'admin');
    assert.ok((await entries('auth.admin_login')).every((e) => e.actorRole === 'admin'), 'and only administrators appear under that name');
  });

  test('keeps no raw address: each entry carries a short tag, and the answer has no IP address in it', async () => {
    const r = await admin.get('/api/admin/audit?limit=200');
    assert.ok(r.json.entries.length > 5);
    for (const e of r.json.entries as { ipTag: string | null }[]) {
      if (e.ipTag !== null) assert.match(e.ipTag, /^[0-9a-f]{16}$/);
    }
    assert.ok(!r.text.includes('127.0.0.1'));
    assert.ok(!r.text.includes('::1'));
  });

  test('filters by the start of the action name, and takes % and _ literally', async () => {
    const admins = await entries('admin.');
    assert.ok(admins.length > 0);
    assert.ok(admins.every((e) => e.action.startsWith('admin.')));
    assert.equal((await entries('%')).length, 0);
    assert.equal((await entries('_')).length, 0);
    const everything = await entries('');
    assert.ok(everything.length > admins.length);
  });

  test('is read a page at a time, newest first, without gaps or repeats', async () => {
    const all = await entries('', 200);
    assert.ok(all.length >= 6);
    for (let i = 1; i < all.length; i++) assert.ok(all[i - 1].id > all[i].id, 'newest first');
    const first = (await admin.get('/api/admin/audit?limit=3')).json;
    assert.equal(first.entries.length, 3);
    assert.equal(first.next, first.entries[2].id);
    const second = (await admin.get(`/api/admin/audit?limit=3&before=${first.next}`)).json;
    assert.deepEqual(
      [...first.entries, ...second.entries].map((e: { id: number }) => e.id),
      all.slice(0, 6).map((e) => e.id),
    );
    const last = (await admin.get('/api/admin/audit?limit=200')).json;
    assert.equal(last.next, last.entries.length === 200 ? last.entries[199].id : null, 'no next page when everything fit');
    assert.equal((await admin.get('/api/admin/audit?before=abc')).status, 200, 'a bad cursor falls back to the first page');
  });

  test('has no route to change or delete an entry', async () => {
    for (const [method, path] of [['DELETE', '/api/admin/audit'], ['PUT', '/api/admin/audit'], ['PATCH', '/api/admin/audit/1'], ['DELETE', '/api/admin/audit/1'], ['POST', '/api/admin/audit']] as const) {
      const r = await admin.request(method, path, method === 'DELETE' ? undefined : {});
      assert.ok([404, 405].includes(r.status), `${method} ${path} answered ${r.status}`);
    }
    assert.ok((await entries('')).length > 0);
  });
});
