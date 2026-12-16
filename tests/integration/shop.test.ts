// The shop with the development simulator as the payment provider: products, cart, orders, payment
// events, entitlements, receipts and the library. The simulator signs events and sends them through
// the same verification and processing code a real gateway's webhooks use, so these tests also
// cover the pipeline's rules: replay, tampering, wrong amounts, refunds.
//
// Nothing here proves anything about a real payment provider. razorpay.test.ts uses a local test
// double for the Razorpay adapter, and docs/PAYMENTS.md says what still has to be checked with the
// provider's own test mode.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, before, beforeEach, describe, test } from 'node:test';
import { signSimulatorEvent, SIMULATOR_SIGNATURE_HEADER } from '../../server/payments/simulator.ts';
import { grantCollection } from '../../server/entitlements.ts';
import { formatPaise } from '../../shared/money.ts';
import { PRODUCT_SEEDS } from '../../shared/collections.ts';
import { Client, firstInCollection, purchase, startTestApp, type TestApp } from './helpers.ts';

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

const db = () => t.running.app.db;
const providerRef = (orderId: string): string => (db().get<{ provider_order_ref: string }>('SELECT provider_order_ref FROM payments WHERE order_id = ? ORDER BY created_at DESC', orderId) as { provider_order_ref: string }).provider_order_ref;
const activeEntitlements = (pid: string): string[] => db().all<{ collection_id: string }>('SELECT collection_id FROM entitlements WHERE principal_id = ? AND revoked_at IS NULL ORDER BY collection_id', pid).map((r) => r.collection_id);
const principalOf = (c: Client): string => (db().get<{ principal_id: string }>('SELECT principal_id FROM sessions WHERE token_hash = ?', hashOf(c)) as { principal_id: string }).principal_id;
const hashOf = (c: Client): string => {
  const token = decodeURIComponent((c.cookie.split('; ').find((x) => x.startsWith('ll_sid=')) ?? '').slice('ll_sid='.length));
  return createHash('sha256').update(token).digest('hex');
};

/** Starts an order for one product and returns the order JSON. */
async function startOrder(c: Client, ...productIds: string[]) {
  for (const id of productIds) assert.equal((await c.post('/api/shop/cart', { productId: id })).status, 200);
  const r = await c.post('/api/shop/orders');
  assert.equal(r.status, 200, r.text);
  return r.json as { order: { id: string; status: string; totalPaise: number; simulated: boolean; items: { productId: string; name: string; pricePaise: number }[]; receiptNo: string | null }; payment: { provider: string; simulated: boolean; checkout: Record<string, unknown> } };
}

/** Sends a signed simulator webhook with no cookie and no page token, like a payment provider would. */
async function webhook(body: string, signature: string | null, extraHeaders: Record<string, string> = {}, provider = 'simulator') {
  const caller = new Client(t.base);
  const headers: Record<string, string> = { ...extraHeaders };
  if (signature !== null) headers[SIMULATOR_SIGNATURE_HEADER] = signature;
  return caller.request('POST', `/api/webhooks/${provider}`, undefined, { raw: body, contentType: 'application/json', csrf: false, headers });
}

describe('products', () => {
  test('six products at the server-set prices, in whole paise', async () => {
    const c = await t.client();
    const r = await c.get('/api/shop/products');
    assert.equal(r.status, 200);
    assert.equal(r.json.currency, 'INR');
    assert.equal(r.json.purchasesEnabled, true);
    assert.equal(r.json.simulated, true);
    assert.deepEqual(
      r.json.products.map((p: { id: string; pricePaise: number }) => [p.id, p.pricePaise]),
      [
        ['botanical-flower-pack', 1900],
        ['vintage-envelope-collection', 2900],
        ['butterfly-animation-pack', 3900],
        ['premium-birthday-templates', 4900],
        ['cinematic-animation-pack', 7900],
        ['complete-scrapbook-bundle', 9900],
      ],
    );
    assert.ok(r.json.products.every((p: { pricePaise: number }) => Number.isInteger(p.pricePaise)));
    assert.deepEqual(r.json.products.map((p: { id: string }) => p.id), PRODUCT_SEEDS.map((p) => p.id));
  });

  test('each product says what is inside it, and never includes a drawing', async () => {
    const c = await t.client();
    const r = await c.get('/api/shop/products');
    const by = Object.fromEntries(r.json.products.map((p: { id: string }) => [p.id, p]));
    const flowers = by['botanical-flower-pack'];
    assert.equal(flowers.contents.total, 8);
    assert.ok(flowers.contents.items.every((i: { kind: string; previewUrl: string }) => i.kind === 'illustration' && i.previewUrl.startsWith('/previews/assets/')));
    assert.deepEqual(by['premium-birthday-templates'].contents.items.map((i: { kind: string }) => i.kind), ['template', 'template', 'template', 'template']);
    assert.ok(by['butterfly-animation-pack'].contents.items.every((i: { kind: string }) => i.kind === 'animation'));
    assert.ok(by['complete-scrapbook-bundle'].contents.total > flowers.contents.total);
    assert.ok(!r.text.includes('<path') && !r.text.includes('"markup"'), 'no drawing in the shop listing');
    assert.ok(r.json.products.every((p: { license: string }) => /not resell/i.test(p.license)), 'the licence is stated');
  });

  test('one product by id, and a 404 for an unknown or switched-off one', async () => {
    const c = await t.client();
    const one = await c.get('/api/shop/products/butterfly-animation-pack');
    assert.equal(one.status, 200);
    assert.equal(one.json.state.owned, false);
    assert.equal((await c.get('/api/shop/products/nope')).status, 404);
    db().run("UPDATE products SET active = 0 WHERE id = 'butterfly-animation-pack'");
    try {
      assert.equal((await c.get('/api/shop/products/butterfly-animation-pack')).status, 404);
      assert.ok(!(await c.get('/api/shop/products')).json.products.some((p: { id: string }) => p.id === 'butterfly-animation-pack'));
      assert.equal((await c.post('/api/shop/cart', { productId: 'butterfly-animation-pack' })).status, 404);
    } finally {
      db().run("UPDATE products SET active = 1 WHERE id = 'butterfly-animation-pack'");
    }
  });
});

describe('the cart', () => {
  test('starts empty, adds once, removes, and totals on the server', async () => {
    const c = await t.client();
    assert.deepEqual((await c.get('/api/shop/cart')).json, { items: [], totalPaise: 0, currency: 'INR' });
    const one = await c.post('/api/shop/cart', { productId: 'botanical-flower-pack' });
    assert.equal(one.json.totalPaise, 1900);
    const twice = await c.post('/api/shop/cart', { productId: 'botanical-flower-pack' });
    assert.equal(twice.json.items.length, 1, 'adding the same thing again changes nothing');
    const two = await c.post('/api/shop/cart', { productId: 'vintage-envelope-collection' });
    assert.equal(two.json.totalPaise, 4800);
    const removed = await c.del('/api/shop/cart/botanical-flower-pack');
    assert.deepEqual(removed.json.items.map((i: { productId: string }) => i.productId), ['vintage-envelope-collection']);
    assert.equal(removed.json.totalPaise, 2900);
  });

  test('an amount sent by the browser is ignored', async () => {
    const c = await t.client();
    const r = await c.post('/api/shop/cart', { productId: 'botanical-flower-pack', pricePaise: 1, totalPaise: 1, price: 0.01 });
    assert.equal(r.status, 200);
    assert.equal(r.json.totalPaise, 1900);
  });

  test('an unknown product or a malformed request is refused', async () => {
    const c = await t.client();
    assert.equal((await c.post('/api/shop/cart', { productId: 'free-everything' })).status, 404);
    assert.equal((await c.post('/api/shop/cart', {})).status, 400);
    assert.equal((await c.post('/api/shop/cart', { productId: 5 })).status, 400);
  });

  test('a cart belongs to one person', async () => {
    const a = await t.client();
    const b = await t.client();
    await a.post('/api/shop/cart', { productId: 'cinematic-animation-pack' });
    assert.deepEqual((await b.get('/api/shop/cart')).json.items, []);
  });
});

describe('orders and the simulator', () => {
  test('an empty cart cannot be checked out', async () => {
    const c = await t.client();
    const r = await c.post('/api/shop/orders');
    assert.equal(r.status, 400);
    assert.match(r.json.error.message, /cart is empty/);
  });

  test('the server adds up the order, and the order says it is simulated', async () => {
    const c = await t.client();
    const started = await startOrder(c, 'botanical-flower-pack', 'vintage-envelope-collection');
    assert.equal(started.order.totalPaise, 4800);
    assert.equal(started.order.status, 'pending');
    assert.equal(started.order.simulated, true);
    assert.deepEqual(started.order.items.map((i) => [i.productId, i.pricePaise]), [['botanical-flower-pack', 1900], ['vintage-envelope-collection', 2900]]);
    assert.equal(started.payment.provider, 'simulator');
    assert.equal(started.payment.simulated, true);
    assert.deepEqual(started.payment.checkout, { provider: 'simulator', simulated: true, amount: 4800, currency: 'INR', description: 'Botanical flower pack, Vintage envelope collection' });
    assert.equal((await c.get('/api/shop/orders')).json.orders[0].id, started.order.id);
  });

  test('amounts in the request are ignored, and a price changed later does not touch an order already made', async () => {
    const c = await t.client();
    await c.post('/api/shop/cart', { productId: 'botanical-flower-pack' });
    const first = await c.post('/api/shop/orders', { totalPaise: 1, items: [{ productId: 'botanical-flower-pack', pricePaise: 1 }] });
    assert.equal(first.json.order.totalPaise, 1900);
    db().run("UPDATE products SET price_paise = 2500 WHERE id = 'botanical-flower-pack'");
    try {
      const old = (await c.get(`/api/shop/orders/${first.json.order.id}`)).json;
      assert.equal(old.totalPaise, 1900);
      assert.equal(old.items[0].pricePaise, 1900);
      await c.post(`/api/shop/orders/${first.json.order.id}/cancel`);
      const again = await c.post('/api/shop/orders');
      assert.equal(again.json.order.totalPaise, 2500, 'a new order uses the new price');
    } finally {
      db().run("UPDATE products SET price_paise = 1900 WHERE id = 'botanical-flower-pack'");
    }
  });

  test('a successful payment grants the pack, issues a labelled receipt number and empties the cart of it', async () => {
    const c = await t.client();
    const started = await startOrder(c, 'botanical-flower-pack');
    const done = await c.post(`/api/shop/orders/${started.order.id}/simulate`, { outcome: 'success' });
    assert.equal(done.status, 200);
    assert.deepEqual(done.json.result, { outcome: 'captured', granted: ['botanical-flowers'] });
    assert.equal(done.json.order.status, 'paid');
    assert.match(done.json.order.receiptNo, /^SIM-\d{4}-\d{6}$/);
    assert.equal(typeof done.json.order.paidAt, 'number');
    assert.deepEqual(done.json.order.payment, { provider: 'simulator', status: 'captured' });

    assert.deepEqual((await c.get('/api/shop/cart')).json.items, []);
    assert.deepEqual((await c.get('/api/session')).json.entitlements, ['botanical-flowers']);
    const lib = (await c.get('/api/library')).json.collections;
    assert.equal(lib.length, 1);
    assert.equal(lib[0].id, 'botanical-flowers');
    assert.equal(lib[0].source, 'simulated');
    assert.equal(lib[0].orderId, started.order.id);
    assert.equal(lib[0].productName, 'Botanical flower pack');
    assert.equal(lib[0].contents.total, 8);
    assert.ok(!JSON.stringify(lib).includes('"markup"'), 'the library lists drawings by name, not by content');
    const product = (await c.get('/api/shop/products/botanical-flower-pack')).json;
    assert.equal(product.state.owned, true);
    const unlocked = firstInCollection(t, 'botanical-flowers');
    assert.equal((await c.get(`/api/assets/${unlocked.id}`)).status, 200);
  });

  test('paying twice cannot happen: the second attempt finds nothing open', async () => {
    const c = await t.client();
    const started = await startOrder(c, 'vintage-envelope-collection');
    assert.equal((await c.post(`/api/shop/orders/${started.order.id}/simulate`, { outcome: 'success' })).status, 200);
    const again = await c.post(`/api/shop/orders/${started.order.id}/simulate`, { outcome: 'success' });
    assert.equal(again.status, 409);
    assert.match(again.json.error.message, /no open simulated payment/i);
    assert.equal((await c.post(`/api/shop/orders/${started.order.id}/pay`)).status, 409, 'a paid order cannot be paid again');
    assert.equal(activeEntitlements(principalOf(c)).length, 1);
  });

  test('a failed payment grants nothing, keeps the cart, and can be tried again on the same order', async () => {
    const c = await t.client();
    const started = await startOrder(c, 'butterfly-animation-pack');
    const failed = await c.post(`/api/shop/orders/${started.order.id}/simulate`, { outcome: 'failure' });
    assert.equal(failed.json.result.outcome, 'failed');
    assert.equal(failed.json.order.status, 'failed');
    assert.deepEqual(activeEntitlements(principalOf(c)), []);
    assert.equal((await c.get('/api/shop/cart')).json.items.length, 1, 'the cart is still there');
    assert.equal((await c.get(`/api/shop/orders/${started.order.id}/receipt`)).status, 409);

    const retry = await c.post(`/api/shop/orders/${started.order.id}/pay`);
    assert.equal(retry.status, 200);
    assert.equal(retry.json.order.status, 'pending');
    const paid = await c.post(`/api/shop/orders/${started.order.id}/simulate`, { outcome: 'success' });
    assert.equal(paid.json.order.status, 'paid');
    assert.deepEqual(activeEntitlements(principalOf(c)), ['butterfly-animation']);
  });

  test('starting a new order tidies up failed attempts but leaves a pending one that may still be confirmed', async () => {
    const c = await t.client();
    const failedOrder = await startOrder(c, 'cinematic-animation-pack');
    await c.post(`/api/shop/orders/${failedOrder.order.id}/simulate`, { outcome: 'failure' });
    const pendingOrder = await c.post('/api/shop/orders');
    assert.equal(pendingOrder.status, 200);
    const status = (id: string) => c.get(`/api/shop/orders/${id}`).then((r) => r.json.status);
    assert.equal(await status(failedOrder.order.id), 'cancelled');
    const next = await c.post('/api/shop/orders');
    assert.equal(next.status, 200);
    assert.equal(await status(pendingOrder.json.order.id), 'pending', 'an order that may still be paid is kept');
  });

  test('cancelling works until an order is paid', async () => {
    const c = await t.client();
    const started = await startOrder(c, 'botanical-flower-pack');
    const cancelled = await c.post(`/api/shop/orders/${started.order.id}/cancel`);
    assert.equal(cancelled.json.status, 'cancelled');
    assert.equal((await c.post(`/api/shop/orders/${started.order.id}/pay`)).status, 409, 'a cancelled order cannot be paid');

    const paid = await startOrder(c, 'botanical-flower-pack');
    await c.post(`/api/shop/orders/${paid.order.id}/simulate`, { outcome: 'success' });
    assert.equal((await c.post(`/api/shop/orders/${paid.order.id}/cancel`)).status, 409);
  });

  test('a verified payment that arrives after the person cancelled is honoured: the money was taken, so the pack is granted, once', async () => {
    // the payment window can still be open in another tab when "Cancel" is pressed; the provider's confirmation is the
    // truth about money, and cancelling is only the person giving up on waiting
    const c = await t.client();
    const status = (id: string) => c.get(`/api/shop/orders/${id}`).then((r) => r.json.status);
    const started = await startOrder(c, 'butterfly-animation-pack');
    assert.equal((await c.post(`/api/shop/orders/${started.order.id}/cancel`)).json.status, 'cancelled');
    assert.equal((await c.post(`/api/shop/orders/${started.order.id}/pay`)).status, 409, 'but no new payment can be started on it');
    assert.deepEqual(activeEntitlements(principalOf(c)), [], 'nothing is unlocked by cancelling');

    const arrived = await c.post(`/api/shop/orders/${started.order.id}/simulate`, { outcome: 'success' });
    assert.equal(arrived.status, 200);
    assert.equal(arrived.json.result.outcome, 'captured');
    assert.equal(await status(started.order.id), 'paid');
    assert.deepEqual(activeEntitlements(principalOf(c)), ['butterfly-animation']);

    const again = await c.post(`/api/shop/orders/${started.order.id}/simulate`, { outcome: 'success' });
    assert.equal(again.status, 409, 'a second confirmation finds no open payment');
    assert.deepEqual(activeEntitlements(principalOf(c)), ['butterfly-animation']);
  });

  test('the browser saying "paid" proves nothing: confirm asks the provider, and the simulator has nothing to say', async () => {
    const c = await t.client();
    const started = await startOrder(c, 'premium-birthday-templates');
    const r = await c.post(`/api/shop/orders/${started.order.id}/confirm`, { status: 'paid', paymentId: 'pay_x', signature: 'abc', razorpay_payment_id: 'pay_x' });
    assert.equal(r.status, 200);
    assert.equal(r.json.order.status, 'pending');
    assert.deepEqual(activeEntitlements(principalOf(c)), []);
    assert.equal((await c.get('/api/shop/products/premium-birthday-templates')).json.state.owned, false);
  });
});

describe('what a person may buy', () => {
  test('something already owned cannot be added again', async () => {
    const c = await t.client();
    await purchase(c, 'botanical-flower-pack');
    const r = await c.post('/api/shop/cart', { productId: 'botanical-flower-pack' });
    assert.equal(r.status, 409);
    assert.match(r.json.error.message, /already own/);
  });

  test('a cart that went stale is cleaned and the person is told, instead of being charged for what they own', async () => {
    const c = await t.client();
    await c.post('/api/shop/cart', { productId: 'vintage-envelope-collection' });
    grantCollection(db(), principalOf(c), 'vintage-envelopes', { source: 'admin' });
    const r = await c.post('/api/shop/orders');
    assert.equal(r.status, 409);
    assert.deepEqual(r.json.error.removed, ['vintage-envelope-collection']);
    assert.deepEqual((await c.get('/api/shop/cart')).json.items, []);
  });

  test('a product switched off after it was added is dropped at checkout', async () => {
    const c = await t.client();
    await c.post('/api/shop/cart', { productId: 'butterfly-animation-pack' });
    db().run("UPDATE products SET active = 0 WHERE id = 'butterfly-animation-pack'");
    try {
      const r = await c.post('/api/shop/orders');
      assert.equal(r.status, 409);
      assert.deepEqual(r.json.error.removed, ['butterfly-animation-pack']);
    } finally {
      db().run("UPDATE products SET active = 1 WHERE id = 'butterfly-animation-pack'");
    }
  });

  test('the bundle can be bought when only part of it is owned, and grants only the missing parts', async () => {
    const c = await t.client();
    await purchase(c, 'botanical-flower-pack');
    const view = (await c.get('/api/shop/products/complete-scrapbook-bundle')).json;
    assert.equal(view.state.owned, false);
    assert.equal(view.state.partlyOwned, true);
    assert.deepEqual(view.state.ownedCollections, ['botanical-flowers']);
    const started = await startOrder(c, 'complete-scrapbook-bundle');
    const done = await c.post(`/api/shop/orders/${started.order.id}/simulate`, { outcome: 'success' });
    assert.deepEqual([...done.json.result.granted].sort(), ['scrapbook-ephemera', 'vintage-envelopes']);
    assert.deepEqual(activeEntitlements(principalOf(c)), ['botanical-flowers', 'scrapbook-ephemera', 'vintage-envelopes']);
    assert.equal((await c.get('/api/shop/products/complete-scrapbook-bundle')).json.state.owned, true);
  });
});

describe('receipts', () => {
  test('no receipt until the order is paid; after that a labelled, private page', async () => {
    const c = await t.client();
    const started = await startOrder(c, 'botanical-flower-pack');
    const early = await c.get(`/api/shop/orders/${started.order.id}/receipt`);
    assert.equal(early.status, 409);
    assert.match(early.json.error.message, /once an order is paid/);

    const paid = await c.post(`/api/shop/orders/${started.order.id}/simulate`, { outcome: 'success' });
    const r = await c.get(`/api/shop/orders/${started.order.id}/receipt`);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type') ?? '', /text\/html/);
    assert.equal(r.headers.get('cache-control'), 'private, no-store');
    assert.match(r.headers.get('x-robots-tag') ?? '', /noindex/);
    assert.ok(r.text.includes('Simulated order'), 'it says plainly that no money moved');
    assert.ok(r.text.includes(paid.json.order.receiptNo));
    assert.ok(r.text.includes('Botanical flower pack'));
    assert.ok(r.text.includes(formatPaise(1900)));
    assert.ok(r.text.includes(started.order.id));
  });

  test('a receipt shows only the seller details that are configured, escaped', async () => {
    const custom = await startTestApp({ MERCHANT_NAME: 'Rose & <Paper> Studio', MERCHANT_ADDRESS: '12 Garden Road, Kochi', MERCHANT_TAX_ID: 'GSTIN-TEST-0001' });
    try {
      const c = await custom.client();
      const order = await purchase(c, 'vintage-envelope-collection');
      const r = await c.get(`/api/shop/orders/${order.id}/receipt`);
      assert.ok(r.text.includes('Rose &amp; &lt;Paper&gt; Studio'));
      assert.ok(!r.text.includes('<Paper>'));
      assert.ok(r.text.includes('12 Garden Road, Kochi'));
      assert.ok(r.text.includes('Tax ID: GSTIN-TEST-0001'));
    } finally {
      await custom.close();
    }
  });

  test('receipt numbers run in order and never repeat', async () => {
    const c = await t.client();
    const a = await purchase(c, 'botanical-flower-pack');
    const b = await purchase(c, 'vintage-envelope-collection');
    const num = (r: string) => Number(r.split('-')[2]);
    assert.equal(num(b.receiptNo), num(a.receiptNo) + 1);
  });
});

describe('orders belong to one person', () => {
  test('another person cannot see, pay, cancel, confirm or read the receipt of an order', async () => {
    const owner = await t.client();
    const stranger = await t.client();
    const order = await purchase(owner, 'butterfly-animation-pack');
    for (const [method, path] of [
      ['GET', `/api/shop/orders/${order.id}`],
      ['GET', `/api/shop/orders/${order.id}/receipt`],
      ['POST', `/api/shop/orders/${order.id}/pay`],
      ['POST', `/api/shop/orders/${order.id}/cancel`],
      ['POST', `/api/shop/orders/${order.id}/confirm`],
      ['POST', `/api/shop/orders/${order.id}/simulate`],
    ] as const) {
      const r = await stranger.request(method, path, method === 'POST' ? { outcome: 'success' } : undefined);
      assert.equal(r.status, 404, `${method} ${path}`);
    }
    assert.deepEqual((await stranger.get('/api/shop/orders')).json.orders, []);
    assert.deepEqual((await stranger.get('/api/library')).json.collections, []);
    assert.deepEqual((await stranger.get('/api/session')).json.entitlements, []);
  });
});

describe('payment events (webhook) are verified, exact and applied once', () => {
  async function pendingOrder(c: Client, product = 'botanical-flower-pack') {
    const started = await startOrder(c, product);
    return { id: started.order.id, ref: providerRef(started.order.id), amount: started.order.totalPaise };
  }
  const signed = (o: { type?: 'payment.captured' | 'payment.failed' | 'refund.processed'; ref: string; amount: number; currency?: string; ts?: number; eventId?: string }) =>
    signSimulatorEvent(t.cfg.secret, { type: o.type ?? 'payment.captured', orderRef: o.ref, amountPaise: o.amount, currency: o.currency ?? 'INR', ...(o.ts !== undefined ? { ts: o.ts } : {}), ...(o.eventId ? { eventId: o.eventId } : {}) });

  test('a correctly signed event pays the order without any cookie or page token', async () => {
    const c = await t.client();
    const o = await pendingOrder(c);
    const ev = signed(o);
    const r = await webhook(ev.body, ev.signature);
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, { ok: true, outcome: 'captured' });
    assert.equal((await c.get(`/api/shop/orders/${o.id}`)).json.status, 'paid');
    assert.deepEqual(activeEntitlements(principalOf(c)), ['botanical-flowers']);
  });

  test('delivering the same event again changes nothing', async () => {
    const c = await t.client();
    const o = await pendingOrder(c);
    const ev = signed(o);
    assert.equal((await webhook(ev.body, ev.signature)).json.outcome, 'captured');
    assert.equal((await webhook(ev.body, ev.signature)).json.outcome, 'duplicate');
    assert.equal(activeEntitlements(principalOf(c)).length, 1);
    assert.equal(db().get<{ n: number }>('SELECT COUNT(*) AS n FROM payment_events WHERE event_id = ?', JSON.parse(ev.body).eventId)?.n, 1);
  });

  test('the same event delivered twice at the same moment is still applied once', async () => {
    const c = await t.client();
    const o = await pendingOrder(c, 'cinematic-animation-pack');
    const ev = signed(o);
    const results = await Promise.all([webhook(ev.body, ev.signature), webhook(ev.body, ev.signature), webhook(ev.body, ev.signature)]);
    assert.deepEqual(results.map((r) => r.json.outcome).sort(), ['captured', 'duplicate', 'duplicate']);
    assert.deepEqual(activeEntitlements(principalOf(c)), ['cinematic-animation']);
  });

  test('a wrong, missing or malformed signature is rejected and grants nothing', async () => {
    const c = await t.client();
    const o = await pendingOrder(c);
    const ev = signed(o);
    const flipped = ev.signature.slice(0, -1) + (ev.signature.endsWith('0') ? '1' : '0');
    for (const [label, sig] of [['one character off', flipped], ['missing', null], ['empty', ''], ['not hex', 'zzzz'], ['truncated', ev.signature.slice(0, 32)]] as const) {
      const r = await webhook(ev.body, sig);
      assert.equal(r.status, 400, label);
      assert.match(r.json.error.message, /could not be verified/);
    }
    assert.equal((await c.get(`/api/shop/orders/${o.id}`)).json.status, 'pending');
    assert.deepEqual(activeEntitlements(principalOf(c)), []);
    assert.ok((db().get<{ n: number }>("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'webhook.rejected'")?.n ?? 0) >= 5, 'every rejection is logged');
  });

  test('a body changed after signing is rejected, even when only the amount is lowered', async () => {
    const c = await t.client();
    const o = await pendingOrder(c);
    const ev = signed(o);
    const tampered = ev.body.replace(String(o.amount), '100');
    assert.notEqual(tampered, ev.body);
    assert.equal((await webhook(tampered, ev.signature)).status, 400);
    assert.equal((await c.get(`/api/shop/orders/${o.id}`)).json.status, 'pending');
  });

  test('an event signed with another key is rejected', async () => {
    const c = await t.client();
    const o = await pendingOrder(c);
    const forged = signSimulatorEvent('a-different-secret-entirely-0123456789', { type: 'payment.captured', orderRef: o.ref, amountPaise: o.amount, currency: 'INR' });
    assert.equal((await webhook(forged.body, forged.signature)).status, 400);
    assert.equal((await c.get(`/api/shop/orders/${o.id}`)).json.status, 'pending');
  });

  test('an old or future-dated event is rejected as a replay', async () => {
    const c = await t.client();
    const o = await pendingOrder(c);
    for (const ts of [Date.now() - 11 * 60_000, Date.now() + 11 * 60_000]) {
      const ev = signed({ ...o, ts });
      assert.equal((await webhook(ev.body, ev.signature)).status, 400, String(ts));
    }
    assert.equal((await c.get(`/api/shop/orders/${o.id}`)).json.status, 'pending');
  });

  test('a correctly signed event with the wrong amount is recorded and refused: the order stays unpaid', async () => {
    const c = await t.client();
    const o = await pendingOrder(c);
    const ev = signed({ ...o, amount: 100 });
    const r = await webhook(ev.body, ev.signature);
    assert.equal(r.status, 200);
    assert.equal(r.json.outcome, 'amount_mismatch');
    assert.equal((await c.get(`/api/shop/orders/${o.id}`)).json.status, 'pending');
    assert.deepEqual(activeEntitlements(principalOf(c)), []);
    assert.equal(db().get<{ outcome: string }>('SELECT outcome FROM payment_events WHERE event_id = ?', JSON.parse(ev.body).eventId)?.outcome, 'amount_mismatch');
    assert.ok((db().get<{ n: number }>("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'webhook.amount_mismatch'")?.n ?? 0) >= 1);
  });

  test('the wrong currency is refused', async () => {
    const c = await t.client();
    const o = await pendingOrder(c);
    const ev = signed({ ...o, currency: 'USD' });
    assert.equal((await webhook(ev.body, ev.signature)).json.outcome, 'currency_mismatch');
    assert.equal((await c.get(`/api/shop/orders/${o.id}`)).json.status, 'pending');
  });

  test('an event for an order this server never created grants nothing', async () => {
    const ev = signed({ ref: 'sim_order_neverseen', amount: 1900 });
    const r = await webhook(ev.body, ev.signature);
    assert.equal(r.json.outcome, 'unknown_order');
  });

  test('a failure that arrives after the payment went through is ignored', async () => {
    const c = await t.client();
    const o = await pendingOrder(c);
    const ok = signed(o);
    await webhook(ok.body, ok.signature);
    const late = signed({ ...o, type: 'payment.failed' });
    assert.equal((await webhook(late.body, late.signature)).json.outcome, 'late_failure_ignored');
    assert.equal((await c.get(`/api/shop/orders/${o.id}`)).json.status, 'paid');
    assert.deepEqual(activeEntitlements(principalOf(c)), ['botanical-flowers']);
  });

  test('a refund takes the access away again, and the receipt stays available', async () => {
    const c = await t.client();
    const o = await pendingOrder(c);
    const ok = signed(o);
    await webhook(ok.body, ok.signature);
    const premium = firstInCollection(t, 'botanical-flowers');
    assert.equal((await c.get(`/api/assets/${premium.id}`)).status, 200);

    const refund = signed({ ...o, type: 'refund.processed' });
    assert.equal((await webhook(refund.body, refund.signature)).json.outcome, 'refunded');
    assert.equal((await c.get(`/api/shop/orders/${o.id}`)).json.status, 'refunded');
    assert.deepEqual(activeEntitlements(principalOf(c)), []);
    assert.equal((await c.get(`/api/assets/${premium.id}`)).status, 402);
    assert.equal((await c.get(`/api/shop/orders/${o.id}/receipt`)).status, 200);
    assert.equal((await c.post(`/api/shop/orders/${o.id}/cancel`)).status, 409);
    // and it can be bought again
    assert.equal((await c.post('/api/shop/cart', { productId: 'botanical-flower-pack' })).status, 200);
  });

  test('a refund for a payment that was never captured does nothing', async () => {
    const c = await t.client();
    const o = await pendingOrder(c);
    const refund = signed({ ...o, type: 'refund.processed' });
    assert.equal((await webhook(refund.body, refund.signature)).json.outcome, 'stale');
    assert.equal((await c.get(`/api/shop/orders/${o.id}`)).json.status, 'pending');
  });

  test('only the configured provider has a webhook address; the endpoint takes POST only and small bodies', async () => {
    const ev = signed({ ref: 'x', amount: 1 });
    assert.equal((await webhook(ev.body, ev.signature, {}, 'razorpay')).status, 404, 'razorpay is not the provider here');
    assert.equal((await webhook(ev.body, ev.signature, {}, 'stripe')).status, 404);
    const get = await new Client(t.base).get('/api/webhooks/simulator');
    assert.equal(get.status, 405);
    assert.equal(get.headers.get('allow'), 'POST');
    const big = await webhook('x'.repeat(300_000), 'abc');
    assert.equal(big.status, 413);
  });
});

describe('with no payment provider configured', () => {
  test('products can be browsed, purchases are off, and nothing pretends otherwise', async () => {
    const off = await startTestApp({ PAYMENTS_PROVIDER: 'none' });
    try {
      const c = await off.client();
      const list = await c.get('/api/shop/products');
      assert.equal(list.json.purchasesEnabled, false);
      assert.equal(list.json.simulated, false);
      assert.equal(list.json.products.length, 6);
      assert.deepEqual((await c.get('/api/session')).json.capabilities.payments, { provider: 'none', simulator: false, canPurchase: false });

      await c.post('/api/shop/cart', { productId: 'botanical-flower-pack' });
      const order = await c.post('/api/shop/orders');
      assert.equal(order.status, 503);
      assert.match(order.json.error.message, /not switched on/);
      assert.deepEqual((await c.get('/api/shop/orders')).json.orders, []);

      assert.equal((await off.client().then((x) => x.post('/api/webhooks/simulator', {}, { csrf: false }))).status, 404);
    } finally {
      await off.close();
    }
  });

  test('the simulator cannot be switched on from the browser: not by address, header, body or cookie', async () => {
    const off = await startTestApp({ PAYMENTS_PROVIDER: 'none' });
    try {
      const c = await off.client();
      c.cookie += '; payments=simulator; simulator=1'; // a cookie is no more able to switch it on than a header
      await c.post('/api/shop/cart', { productId: 'botanical-flower-pack' });
      const attempts = [
        c.post('/api/shop/orders/ord_x/simulate?provider=simulator&simulate=1', { outcome: 'success', provider: 'simulator' }, { headers: { 'x-payments-provider': 'simulator', 'x-simulate': '1' } }),
        c.post('/api/shop/orders?provider=simulator', { provider: 'simulator', simulated: true }),
        c.get('/api/shop/products?provider=simulator&simulated=1'),
      ];
      const [sim, order, list] = await Promise.all(attempts);
      assert.equal(sim?.status, 404);
      assert.equal(order?.status, 503);
      assert.equal(list?.json.simulated, false);
      assert.equal(list?.json.purchasesEnabled, false);
    } finally {
      await off.close();
    }
  });
});
