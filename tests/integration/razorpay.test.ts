// The Razorpay adapter against a LOCAL TEST DOUBLE.
//
// What this proves: the adapter's own logic, meaning how it calls the Orders API, how it verifies a
// webhook signature over the raw body, how it turns events and API answers into facts for the payment
// pipeline, and that the pipeline refuses wrong amounts, currencies, accounts and replays.
//
// What this does NOT prove: anything about the real Razorpay. The double is written from Razorpay's
// public documentation by the same person who wrote the adapter, so a misunderstanding of that
// documentation would be in both. Before taking real payments, run Razorpay's own test-mode flow with
// your test keys, as docs/PAYMENTS.md describes. The keys below are obviously fake.

import assert from 'node:assert/strict';
import { createServer, type Server, type ServerResponse } from 'node:http';
import { after, before, beforeEach, describe, test } from 'node:test';
import { hmacHex } from '../../server/security.ts';
import { Client, startTestApp, type TestApp } from './helpers.ts';

const KEY_ID = 'rzp_test_DOUBLEKEY0001';
const KEY_SECRET = 'double_key_secret_for_tests_only_000';
const WEBHOOK_SECRET = 'double_webhook_secret_tests_only_000';
const ACCOUNT = 'acc_DOUBLEACCT0001';

type Mode = 'ok' | 'error' | 'wrong-amount' | 'drop';
interface Seen {
  method: string;
  path: string;
  authorization: string;
  body: any;
}
interface Double {
  server: Server;
  base: string;
  mode: Mode;
  seen: Seen[];
  orders: Map<string, { amount: number; currency: string }>;
  payments: Map<string, Record<string, unknown>[]>;
  close(): Promise<void>;
}

async function startDouble(): Promise<Double> {
  const expected = `Basic ${Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64')}`;
  const d = { mode: 'ok' as Mode, seen: [] as Seen[], orders: new Map<string, { amount: number; currency: string }>(), payments: new Map<string, Record<string, unknown>[]>() } as Double;
  const send = (res: ServerResponse, status: number, body: unknown) => {
    const text = JSON.stringify(body);
    res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) });
    res.end(text);
  };
  let n = 0;
  d.server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      d.seen.push({ method: req.method ?? '', path: req.url ?? '', authorization: req.headers.authorization ?? '', body: raw ? JSON.parse(raw) : null });
      if (d.mode === 'drop') return void req.socket.destroy();
      if (d.mode === 'error') return send(res, 500, { error: { description: 'The double was asked to fail.' } });
      if (req.headers.authorization !== expected) return send(res, 401, { error: { description: 'Authentication failed' } });
      if (req.method === 'POST' && req.url === '/v1/orders') {
        const body = JSON.parse(raw) as { amount: number; currency: string; receipt: string };
        const id = `order_Double${String(++n).padStart(4, '0')}`;
        d.orders.set(id, { amount: body.amount, currency: body.currency });
        return send(res, 200, { id, entity: 'order', amount: d.mode === 'wrong-amount' ? body.amount + 1 : body.amount, currency: body.currency, receipt: body.receipt, status: 'created' });
      }
      const m = /^\/v1\/orders\/(order_[A-Za-z0-9]+)\/payments$/.exec(req.url ?? '');
      if (req.method === 'GET' && m) {
        const items = d.payments.get(m[1] as string) ?? [];
        return send(res, 200, { entity: 'collection', count: items.length, items });
      }
      return send(res, 404, { error: { description: 'No such route in the test double.' } });
    });
  });
  await new Promise<void>((resolve) => d.server.listen(0, '127.0.0.1', resolve));
  const port = (d.server.address() as { port: number }).port;
  d.base = `http://127.0.0.1:${port}/v1`;
  d.close = () =>
    new Promise<void>((resolve) => {
      d.server.close(() => resolve());
      d.server.closeAllConnections();
    });
  return d;
}

let t: TestApp;
let dbl: Double;
before(async () => {
  dbl = await startDouble();
  t = await startTestApp({ PAYMENTS_PROVIDER: 'razorpay', RAZORPAY_KEY_ID: KEY_ID, RAZORPAY_KEY_SECRET: KEY_SECRET, RAZORPAY_WEBHOOK_SECRET: WEBHOOK_SECRET, RAZORPAY_ACCOUNT_ID: ACCOUNT, RAZORPAY_API_BASE: dbl.base });
});
after(async () => {
  await t.close();
  await dbl.close();
});
beforeEach(() => {
  t.running.app.limiter.reset();
  dbl.mode = 'ok';
  dbl.seen.length = 0;
});

const db = () => t.running.app.db;
const entitlementsOf = (orderId: string): string[] => db().all<{ collection_id: string }>('SELECT collection_id FROM entitlements WHERE order_id = ? AND revoked_at IS NULL', orderId).map((r) => r.collection_id);
const eventCount = (eventId: string): number => db().get<{ n: number }>('SELECT COUNT(*) AS n FROM payment_events WHERE provider = ? AND event_id = ?', 'razorpay', eventId)?.n ?? 0;
let seq = 0;

async function startOrder(c: Client, product = 'botanical-flower-pack') {
  assert.equal((await c.post('/api/shop/cart', { productId: product })).status, 200);
  const r = await c.post('/api/shop/orders');
  assert.equal(r.status, 200, r.text);
  const providerOrder = r.json.payment.checkout.order_id as string;
  return { orderId: r.json.order.id as string, providerOrder, amount: r.json.order.totalPaise as number, response: r };
}

const payEntity = (o: { orderId?: string | null; amount: number; currency?: string; id?: string; status?: string }) => ({
  id: o.id ?? `pay_Double${++seq}`,
  entity: 'payment',
  amount: o.amount,
  currency: o.currency ?? 'INR',
  status: o.status ?? 'captured',
  ...(o.orderId === null ? {} : { order_id: o.orderId }),
  method: 'upi',
});

interface EventOpts {
  event?: string;
  account?: string | null;
  payment?: ReturnType<typeof payEntity>;
  refund?: { amount: number; payment_id: string };
  extraPayload?: Record<string, unknown>;
}
function eventBody(o: EventOpts): string {
  const payload: Record<string, unknown> = { ...(o.payment ? { payment: { entity: o.payment } } : {}), ...(o.refund ? { refund: { entity: { id: `rfnd_Double${++seq}`, entity: 'refund', ...o.refund } } } : {}), ...(o.extraPayload ?? {}) };
  return JSON.stringify({ entity: 'event', account_id: o.account === undefined ? ACCOUNT : o.account, event: o.event ?? 'payment.captured', contains: Object.keys(payload), payload, created_at: Math.floor(Date.now() / 1000) });
}

async function deliver(body: string, opts: { secret?: string; eventId?: string | null; signature?: string | null; extra?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { ...(opts.extra ?? {}) };
  const signature = opts.signature === undefined ? hmacHex(opts.secret ?? WEBHOOK_SECRET, body) : opts.signature;
  if (signature !== null) headers['x-razorpay-signature'] = signature;
  const eventId = opts.eventId === undefined ? `evt_Double${++seq}` : opts.eventId;
  if (eventId !== null) headers['x-razorpay-event-id'] = eventId;
  // no cookie and no page token: a payment provider has neither
  return new Client(t.base).request('POST', '/api/webhooks/razorpay', undefined, { raw: body, contentType: 'application/json', csrf: false, headers });
}

describe('starting a payment', () => {
  test('the shop and the session report a real provider, not the simulator', async () => {
    const c = await t.client();
    const list = await c.get('/api/shop/products');
    assert.equal(list.json.purchasesEnabled, true);
    assert.equal(list.json.simulated, false);
    assert.deepEqual((await c.get('/api/session')).json.capabilities.payments, { provider: 'razorpay', simulator: false, canPurchase: true });
  });

  test('the order is created at the provider with the server total, using basic auth, and the browser gets only public values', async () => {
    const c = await t.client();
    const o = await startOrder(c, 'vintage-envelope-collection');
    const call = dbl.seen.find((s) => s.method === 'POST' && s.path === '/v1/orders');
    assert.ok(call, 'the adapter called POST /orders');
    assert.equal(call.authorization, `Basic ${Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64')}`);
    assert.deepEqual(call.body, { amount: 2900, currency: 'INR', receipt: o.orderId, notes: { lovelit_order: o.orderId } });
    assert.deepEqual(o.response.json.payment, {
      provider: 'razorpay',
      simulated: false,
      checkout: { provider: 'razorpay', key: KEY_ID, order_id: o.providerOrder, amount: 2900, currency: 'INR', name: 'Your business name', description: 'Vintage envelope collection' },
    });
    assert.equal(o.response.json.order.simulated, false);
    assert.equal(o.response.json.order.status, 'pending');
    for (const secret of [KEY_SECRET, WEBHOOK_SECRET]) assert.ok(!o.response.text.includes(secret), 'a secret reached the browser');
  });

  test('no response or page ever carries a secret', async () => {
    const c = await t.client();
    await startOrder(c);
    for (const path of ['/api/session', '/api/shop/products', '/api/shop/cart', '/api/shop/orders', '/api/library']) {
      const r = await c.get(path);
      for (const secret of [KEY_SECRET, WEBHOOK_SECRET]) assert.ok(!r.text.includes(secret), `${path} leaked a secret`);
    }
  });

  test('the checkout script and frame are allowed in the page policy only because Razorpay is configured', async () => {
    const csp = (await new Client(t.base).get('/api/health')).headers.get('content-security-policy') ?? '';
    assert.match(csp, /script-src 'self' https:\/\/checkout\.razorpay\.com/);
    assert.match(csp, /frame-src https:\/\/api\.razorpay\.com https:\/\/checkout\.razorpay\.com/);
    const plain = await startTestApp();
    try {
      const other = (await new Client(plain.base).get('/api/health')).headers.get('content-security-policy') ?? '';
      assert.ok(!other.includes('razorpay'), 'a site without Razorpay does not trust it');
      assert.match(other, /frame-src 'none'/);
    } finally {
      await plain.close();
    }
  });

  test('there is no simulator endpoint when Razorpay is the provider', async () => {
    const c = await t.client();
    const o = await startOrder(c);
    assert.equal((await c.post(`/api/shop/orders/${o.orderId}/simulate`, { outcome: 'success' })).status, 404);
    assert.equal((await new Client(t.base).post('/api/webhooks/simulator', {}, { csrf: false })).status, 404);
  });

  test('if the provider is down or refuses, the person is told, the order is cancelled and the cart is kept', async () => {
    const c = await t.client();
    await c.post('/api/shop/cart', { productId: 'botanical-flower-pack' });
    for (const [mode, pattern] of [['error', /rejected the request \(HTTP 500\)/], ['drop', /could not be reached/], ['wrong-amount', /different amount/]] as const) {
      dbl.mode = mode;
      const r = await c.post('/api/shop/orders');
      assert.equal(r.status, 503, mode);
      assert.match(r.json.error.message, pattern);
    }
    const orders = (await c.get('/api/shop/orders')).json.orders;
    assert.ok(orders.length >= 3 && orders.every((x: { status: string }) => x.status === 'cancelled'), 'nothing is left waiting for money');
    assert.equal((await c.get('/api/shop/cart')).json.items.length, 1);
    assert.equal(db().get<{ n: number }>('SELECT COUNT(*) AS n FROM payments')?.n ?? 0, db().get<{ n: number }>("SELECT COUNT(*) AS n FROM payments WHERE provider = 'razorpay'")?.n, 'no payment record is kept for a failed start');
  });
});

describe('webhooks: signature over the raw body', () => {
  test('a correctly signed capture pays the order, grants the pack, and issues a real (not simulated) receipt', async () => {
    const c = await t.client();
    const o = await startOrder(c);
    const r = await deliver(eventBody({ payment: payEntity({ orderId: o.providerOrder, amount: o.amount }) }));
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, { ok: true, outcome: 'captured' });
    const order = (await c.get(`/api/shop/orders/${o.orderId}`)).json;
    assert.equal(order.status, 'paid');
    assert.match(order.receiptNo, /^LL-\d{4}-\d{6}$/);
    assert.equal(order.simulated, false);
    assert.deepEqual(entitlementsOf(o.orderId), ['botanical-flowers']);
    assert.equal((await c.get('/api/library')).json.collections[0].source, 'purchase');
    const receipt = await c.get(`/api/shop/orders/${o.orderId}/receipt`);
    assert.equal(receipt.status, 200);
    assert.ok(!receipt.text.includes('Simulated order'), 'a real order is not labelled simulated');
  });

  test('the signature must match the exact bytes: any change, another secret or no header is rejected', async () => {
    const c = await t.client();
    const o = await startOrder(c);
    const body = eventBody({ payment: payEntity({ orderId: o.providerOrder, amount: o.amount }) });
    const good = hmacHex(WEBHOOK_SECRET, body);
    const cases: [string, Parameters<typeof deliver>[1]][] = [
      ['wrong secret', { secret: KEY_SECRET }],
      ['the key secret instead of the webhook secret', { signature: hmacHex(KEY_SECRET, body) }],
      ['signature of another body', { signature: hmacHex(WEBHOOK_SECRET, `${body} `) }],
      ['no header', { signature: null }],
      ['empty', { signature: '' }],
      ['not hex', { signature: 'z'.repeat(64) }],
      ['too short', { signature: good.slice(0, 40) }],
      ['too long', { signature: `${good}00` }],
    ];
    for (const [label, opts] of cases) {
      const r = await deliver(body, opts);
      assert.equal(r.status, 400, label);
      assert.match(r.json.error.message, /could not be verified/);
    }
    const altered = await deliver(body.replace(String(o.amount), '1'), { signature: good });
    assert.equal(altered.status, 400, 'a body changed after signing');
    assert.equal((await c.get(`/api/shop/orders/${o.orderId}`)).json.status, 'pending');
    assert.deepEqual(entitlementsOf(o.orderId), []);
  });

  test('an uppercase hex signature is accepted: only the bytes matter', async () => {
    const c = await t.client();
    const o = await startOrder(c);
    const body = eventBody({ payment: payEntity({ orderId: o.providerOrder, amount: o.amount }) });
    const r = await deliver(body, { signature: hmacHex(WEBHOOK_SECRET, body).toUpperCase() });
    assert.equal(r.json.outcome, 'captured');
  });

  test('an event id makes delivery idempotent, and a body with no event id is deduplicated by its hash', async () => {
    const c = await t.client();
    const o = await startOrder(c);
    const body = eventBody({ payment: payEntity({ orderId: o.providerOrder, amount: o.amount }) });
    assert.equal((await deliver(body, { eventId: 'evt_same' })).json.outcome, 'captured');
    assert.equal((await deliver(body, { eventId: 'evt_same' })).json.outcome, 'duplicate');
    assert.equal(eventCount('evt_same'), 1);
    // a different event id for a payment already captured grants nothing new
    assert.equal((await deliver(body, { eventId: 'evt_other' })).json.outcome, 'already_captured');
    assert.deepEqual(entitlementsOf(o.orderId), ['botanical-flowers']);

    const o2 = await startOrder(c, 'butterfly-animation-pack');
    const body2 = eventBody({ payment: payEntity({ orderId: o2.providerOrder, amount: o2.amount }) });
    assert.equal((await deliver(body2, { eventId: null })).json.outcome, 'captured');
    assert.equal((await deliver(body2, { eventId: null })).json.outcome, 'duplicate');
  });

  test('simultaneous deliveries of one event grant once', async () => {
    const c = await t.client();
    const o = await startOrder(c, 'cinematic-animation-pack');
    const body = eventBody({ payment: payEntity({ orderId: o.providerOrder, amount: o.amount }) });
    const all = await Promise.all([1, 2, 3, 4].map(() => deliver(body, { eventId: 'evt_race' })));
    assert.deepEqual(all.map((r) => r.json.outcome).sort(), ['captured', 'duplicate', 'duplicate', 'duplicate']);
    assert.deepEqual(entitlementsOf(o.orderId), ['cinematic-animation']);
  });
});

describe('webhooks: what the event says must match what the server stored', () => {
  test('the wrong amount, currency or account is recorded and refused', async () => {
    const c = await t.client();
    const o = await startOrder(c);
    const outcome = async (body: string) => (await deliver(body)).json.outcome;
    assert.equal(await outcome(eventBody({ payment: payEntity({ orderId: o.providerOrder, amount: 100 }) })), 'amount_mismatch');
    assert.equal(await outcome(eventBody({ payment: payEntity({ orderId: o.providerOrder, amount: o.amount + 1 }) })), 'amount_mismatch');
    assert.equal(await outcome(eventBody({ payment: payEntity({ orderId: o.providerOrder, amount: o.amount, currency: 'USD' }) })), 'currency_mismatch');
    assert.equal(await outcome(eventBody({ account: 'acc_SomeoneElse0001', payment: payEntity({ orderId: o.providerOrder, amount: o.amount }) })), 'merchant_mismatch');
    assert.equal(await outcome(eventBody({ account: null, payment: payEntity({ orderId: o.providerOrder, amount: o.amount }) })), 'merchant_mismatch', 'an event with no account is not ours');
    assert.equal((await c.get(`/api/shop/orders/${o.orderId}`)).json.status, 'pending');
    assert.deepEqual(entitlementsOf(o.orderId), []);
  });

  test('an order this server never made, or an event with no order, grants nothing', async () => {
    assert.equal((await deliver(eventBody({ payment: payEntity({ orderId: 'order_NeverSeen0001', amount: 1900 }) }))).json.outcome, 'unknown_order');
    assert.equal((await deliver(eventBody({ payment: payEntity({ orderId: null, amount: 1900 }) }))).json.outcome, 'unknown_order');
  });

  test('events we do not act on are acknowledged and ignored', async () => {
    const c = await t.client();
    const o = await startOrder(c);
    assert.equal((await deliver(eventBody({ event: 'order.paid', payment: payEntity({ orderId: o.providerOrder, amount: o.amount }) }))).json.outcome, 'ignored');
    assert.equal((await deliver(eventBody({ event: 'payment.authorized', payment: payEntity({ orderId: o.providerOrder, amount: o.amount, status: 'authorized' }) }))).json.outcome, 'ignored');
    assert.equal((await deliver(eventBody({ event: 'payment.captured' }))).json.outcome, 'ignored', 'a capture with no payment in it');
    assert.equal((await deliver('{"event":"payment.captured"}')).json.outcome, 'ignored');
    assert.equal((await c.get(`/api/shop/orders/${o.orderId}`)).json.status, 'pending');
  });

  test('a body that is not JSON, or not an object, is refused even when correctly signed', async () => {
    assert.equal((await deliver('this is not json')).status, 400);
    assert.equal((await deliver('[1,2,3]')).status, 400);
    assert.equal((await deliver('null')).status, 400);
  });

  test('a payment that failed can still succeed on a retry, and a failure after success changes nothing', async () => {
    const c = await t.client();
    const o = await startOrder(c);
    const failed = await deliver(eventBody({ event: 'payment.failed', payment: payEntity({ orderId: o.providerOrder, amount: o.amount, status: 'failed' }) }));
    assert.equal(failed.json.outcome, 'failed');
    assert.equal((await c.get(`/api/shop/orders/${o.orderId}`)).json.status, 'failed');
    assert.deepEqual(entitlementsOf(o.orderId), []);

    const retry = await deliver(eventBody({ payment: payEntity({ orderId: o.providerOrder, amount: o.amount }) }));
    assert.equal(retry.json.outcome, 'captured');
    assert.equal((await c.get(`/api/shop/orders/${o.orderId}`)).json.status, 'paid');

    const late = await deliver(eventBody({ event: 'payment.failed', payment: payEntity({ orderId: o.providerOrder, amount: o.amount, status: 'failed' }) }));
    assert.equal(late.json.outcome, 'late_failure_ignored');
    assert.equal((await c.get(`/api/shop/orders/${o.orderId}`)).json.status, 'paid');
    assert.deepEqual(entitlementsOf(o.orderId), ['botanical-flowers']);
  });

  test('a full refund revokes access; a partial refund is left for a person to decide', async () => {
    const c = await t.client();
    const o = await startOrder(c, 'vintage-envelope-collection');
    const pay = payEntity({ orderId: o.providerOrder, amount: o.amount });
    assert.equal((await deliver(eventBody({ payment: pay }))).json.outcome, 'captured');

    const partial = await deliver(eventBody({ event: 'refund.processed', payment: pay, refund: { amount: 500, payment_id: pay.id } }));
    assert.equal(partial.json.outcome, 'ignored');
    assert.equal((await c.get(`/api/shop/orders/${o.orderId}`)).json.status, 'paid');
    assert.deepEqual(entitlementsOf(o.orderId), ['vintage-envelopes']);

    const full = await deliver(eventBody({ event: 'refund.processed', payment: pay, refund: { amount: o.amount, payment_id: pay.id } }));
    assert.equal(full.json.outcome, 'refunded');
    assert.equal((await c.get(`/api/shop/orders/${o.orderId}`)).json.status, 'refunded');
    assert.deepEqual(entitlementsOf(o.orderId), []);
  });
});

describe('confirming after the browser says it paid', () => {
  const apiPayment = (o: { providerOrder: string; amount: number }, extra: Record<string, unknown> = {}) => ({ id: `pay_Api${++seq}`, entity: 'payment', amount: o.amount, currency: 'INR', status: 'captured', order_id: o.providerOrder, created_at: Math.floor(Date.now() / 1000), ...extra });

  test('the server asks the provider; with no captured payment there, nothing changes whatever the browser claims', async () => {
    const c = await t.client();
    const o = await startOrder(c);
    const r = await c.post(`/api/shop/orders/${o.orderId}/confirm`, { razorpay_payment_id: 'pay_Fake', razorpay_order_id: o.providerOrder, razorpay_signature: 'a'.repeat(64), status: 'paid' });
    assert.equal(r.status, 200);
    assert.equal(r.json.checked, true);
    assert.equal(r.json.order.status, 'pending');
    assert.ok(dbl.seen.some((s) => s.method === 'GET' && s.path === `/v1/orders/${o.providerOrder}/payments`), 'the provider was asked');
    assert.deepEqual(entitlementsOf(o.orderId), []);
  });

  test('when the provider reports a captured payment of the right amount, the order is paid, once', async () => {
    const c = await t.client();
    const o = await startOrder(c, 'butterfly-animation-pack');
    const pay = apiPayment(o);
    dbl.payments.set(o.providerOrder, [pay]);
    const first = await c.post(`/api/shop/orders/${o.orderId}/confirm`);
    assert.equal(first.json.order.status, 'paid');
    assert.match(first.json.order.receiptNo, /^LL-/);
    const second = await c.post(`/api/shop/orders/${o.orderId}/confirm`);
    assert.equal(second.json.order.status, 'paid');
    assert.equal(eventCount(`api:${pay.id}:captured`), 1, 'the same fact is recorded once');
    assert.deepEqual(entitlementsOf(o.orderId), ['butterfly-animation']);
  });

  test('a captured payment with the wrong amount in the provider answer is refused', async () => {
    const c = await t.client();
    const o = await startOrder(c);
    dbl.payments.set(o.providerOrder, [apiPayment(o, { amount: 100 })]);
    const r = await c.post(`/api/shop/orders/${o.orderId}/confirm`);
    assert.equal(r.json.order.status, 'pending');
    assert.deepEqual(entitlementsOf(o.orderId), []);
  });

  test('authorized-only payments are ignored, and a failed one fails the order', async () => {
    const c = await t.client();
    const o = await startOrder(c);
    dbl.payments.set(o.providerOrder, [apiPayment(o, { status: 'authorized' })]);
    assert.equal((await c.post(`/api/shop/orders/${o.orderId}/confirm`)).json.order.status, 'pending');
    dbl.payments.set(o.providerOrder, [apiPayment(o, { status: 'failed' })]);
    assert.equal((await c.post(`/api/shop/orders/${o.orderId}/confirm`)).json.order.status, 'failed');
  });

  test('if the provider cannot be reached the answer says it could not check, and nothing is granted', async () => {
    const c = await t.client();
    const o = await startOrder(c);
    dbl.mode = 'error';
    const r = await c.post(`/api/shop/orders/${o.orderId}/confirm`);
    assert.equal(r.status, 200);
    assert.equal(r.json.checked, false);
    assert.equal(r.json.order.status, 'pending');
    dbl.mode = 'ok';
    dbl.payments.set(o.providerOrder, [apiPayment(o)]);
    assert.equal((await c.post(`/api/shop/orders/${o.orderId}/confirm`)).json.order.status, 'paid', 'and it succeeds when the provider is back');
  });

  test("someone else's payment for a different order cannot pay this one", async () => {
    const c = await t.client();
    const a = await startOrder(c, 'botanical-flower-pack');
    const other = await t.client();
    const b = await startOrder(other, 'botanical-flower-pack');
    dbl.payments.set(b.providerOrder, [apiPayment(b)]);
    // the provider answers only for the order asked about, and the server asks only about this order's own reference
    assert.equal((await c.post(`/api/shop/orders/${a.orderId}/confirm`)).json.order.status, 'pending');
    assert.equal((await other.post(`/api/shop/orders/${b.orderId}/confirm`)).json.order.status, 'paid');
  });
});

describe('the pipeline does not mix simulated and real payments', () => {
  test('a real provider event for a payment record marked simulated is refused', async () => {
    const c = await t.client();
    const o = await startOrder(c);
    db().run('UPDATE payments SET simulated = 1 WHERE order_id = ?', o.orderId);
    const r = await deliver(eventBody({ payment: payEntity({ orderId: o.providerOrder, amount: o.amount }) }));
    assert.equal(r.json.outcome, 'simulated_mismatch');
    assert.equal((await c.get(`/api/shop/orders/${o.orderId}`)).json.status, 'pending');
    assert.deepEqual(entitlementsOf(o.orderId), []);
  });

  test('a simulator-signed event cannot reach this provider (its webhook address does not exist)', async () => {
    const c = await t.client();
    const o = await startOrder(c);
    const r = await new Client(t.base).request('POST', '/api/webhooks/simulator', undefined, { raw: '{}', contentType: 'application/json', csrf: false, headers: { 'x-lovelit-signature': 'abc' } });
    assert.equal(r.status, 404);
    assert.equal((await c.get(`/api/shop/orders/${o.orderId}`)).json.status, 'pending');
  });
});
