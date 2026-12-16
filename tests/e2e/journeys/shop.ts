// Buying a pack with the payment simulator, the way a person would, and the ways it must not work: a price sent
// from the browser, a payment claimed by the browser, an abandoned or failed checkout, a second payment for the
// same order, and another person asking for what was bought. The real provider is never contacted. What the
// Razorpay adapter does with signed webhooks, replays and wrong amounts is tested in tests/integration/razorpay.test.ts.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { csrfOf, type Journey, type Watched } from '../harness.ts';

interface ProductRow {
  id: string;
  name: string;
  pricePaise: number;
}
interface OrderRow {
  id: string;
  status: string;
  totalPaise: number;
  items: { productId: string; pricePaise: number }[];
}

const PASSWORD = 'a-long-test-password-1';

export const shop: Journey = {
  name: 'shop',
  async run(j) {
    const buyer = await j.open();
    const { page } = buyer;
    const email = `buyer-${Date.now()}@example.test`;
    let products: ProductRow[] = [];
    let orderId = '';
    let secondOrderId = '';

    const json = async <T>(w: Watched, method: 'get' | 'post' | 'delete', path: string, data?: unknown): Promise<{ status: number; body: T }> => {
      const headers: Record<string, string> = method === 'get' ? {} : { 'x-csrf-token': await csrfOf(w, j.base) };
      const r = await w.page.request[method](`${j.base}${path}`, { headers, ...(data !== undefined ? { data } : {}) });
      const text = await r.text();
      let body: unknown = null;
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
      return { status: r.status(), body: body as T };
    };
    const byName = (name: string): ProductRow => products.find((p) => p.name === name)!;
    const rupees = (paise: number) => `₹${paise / 100}`;
    // the studio opens with the Art drawer already showing, and the button in the rail toggles it
    const openArt = async () => {
      const button = page.locator('.rail-button', { hasText: /^Art$/ });
      if ((await button.getAttribute('aria-pressed')) !== 'true') await button.click();
      await page.getByLabel('Search illustrations').waitFor();
    };
    const orderOf = async (id: string): Promise<OrderRow> => (await json<OrderRow>(buyer, 'get', `/api/shop/orders/${id}`)).body;
    const library = async (w: Watched) => (await json<{ collections: { id: string }[] }>(w, 'get', '/api/library')).body.collections.map((c) => c.id);

    // ---- looking around -------------------------------------------------------------------------------

    await j.step('the shelf lists the six packs at the server\'s prices, and every picture loads', async () => {
      await page.goto(`${j.base}/shop`);
      await page.waitForSelector('.product');
      assert.equal(await page.locator('.product').count(), 6);
      products = (await json<{ products: ProductRow[] }>(buyer, 'get', '/api/shop/products')).body.products;
      assert.equal(products.length, 6);
      const shown = (await page.locator('.product .price').allInnerTexts()).map((t) => t.replace(/\s+/g, ''));
      assert.deepEqual([...shown].sort(), products.map((p) => rupees(p.pricePaise)).sort(), 'the prices on the page are the prices the server sells at');
      assert.deepEqual(products.map((p) => p.pricePaise).sort((a, b) => a - b), [1900, 2900, 3900, 4900, 7900, 9900]);
      await page.waitForTimeout(700);
      const broken = await page.evaluate(() => [...document.querySelectorAll('.product img')].filter((i) => (i as HTMLImageElement).naturalWidth === 0).length);
      assert.equal(broken, 0, 'no picture is broken');
    });

    await j.step('a pack\'s page says what is inside, and Add to cart works without an account', async () => {
      await page.locator('.product-name a', { hasText: 'Botanical flower pack' }).click();
      await page.waitForSelector('.tiles .tile');
      assert.ok((await page.locator('.tiles .tile').count()) >= 1, 'the pieces are listed');
      assert.ok((await page.locator('.detail-info').innerText()).includes('₹19'));
      await page.getByRole('button', { name: 'Add to cart' }).click();
      await page.waitForSelector('text=In your cart');
      assert.equal(await page.locator('.cart-count').innerText(), '1');
    });

    await j.step('premium drawings are locked in the studio and refused as files before anything is bought', async () => {
      const peony = await json<unknown>(buyer, 'get', '/api/assets/flora.peony/download.svg');
      assert.ok(peony.status === 402 || peony.status === 403, `the file is refused (${peony.status})`);
      assert.ok(!String(typeof peony.body === 'string' ? peony.body : JSON.stringify(peony.body)).includes('<svg'), 'no drawing comes back with the refusal');
      const asset = await json<{ markup?: string; layers?: unknown }>(buyer, 'get', '/api/assets/flora.peony');
      assert.ok(asset.status === 402 || asset.status === 403, `the drawing itself is withheld (${asset.status})`);

      await page.goto(`${j.base}/templates/blooming-garden`);
      await page.getByRole('button', { name: 'Use this template' }).click();
      await page.waitForURL(/\/studio\/prj_/);
      await page.waitForSelector('.stage-page');
      await openArt();
      await page.getByLabel('Search illustrations').fill('peony');
      const tile = page.locator('button.art-tile.is-locked').first();
      await tile.waitFor();
      assert.match((await tile.getAttribute('aria-label')) ?? '', /premium\. Not in your library yet/);
      // choosing it explains what unlocks it, and puts nothing on the page
      const draft = page.url().split('/studio/')[1]!;
      const countObjects = async () => (await json<{ doc: { pages: { objects: unknown[] }[] } }>(buyer, 'get', `/api/projects/${draft}`)).body.doc.pages[0]!.objects.length;
      const before = await countObjects();
      await tile.click();
      await page.locator('.lock-note').waitFor();
      assert.match(await page.locator('.lock-note').innerText(), /part of the Botanical flower pack/);
      await page.waitForTimeout(500);
      assert.equal(await countObjects(), before, 'the locked drawing was not added');
    });

    // ---- the cart -------------------------------------------------------------------------------------

    await j.step('the cart total is the server\'s sum, and a price sent along from the browser changes nothing', async () => {
      const second = byName('Vintage envelope collection');
      const third = byName('Butterfly animation pack');
      let r = await json<{ items: unknown[]; totalPaise: number }>(buyer, 'post', '/api/shop/cart', { productId: second.id });
      assert.equal(r.status, 200);
      // the same request with a price of its own: it is either refused or the price is ignored, never believed
      r = await json(buyer, 'post', '/api/shop/cart', { productId: third.id, pricePaise: 1, price: 1, totalPaise: 1, name: 'Free' });
      assert.ok(r.status === 200 || r.status === 400, `answered ${r.status}`);
      if (r.status === 400) await json(buyer, 'post', '/api/shop/cart', { productId: third.id });
      const cart = (await json<{ items: { productId: string; pricePaise: number }[]; totalPaise: number }>(buyer, 'get', '/api/shop/cart')).body;
      assert.equal(cart.items.length, 3);
      assert.equal(cart.totalPaise, 1900 + 2900 + 3900, 'the total is the sum of the real prices');
      for (const i of cart.items) assert.equal(i.pricePaise, products.find((p) => p.id === i.productId)!.pricePaise);

      await page.goto(`${j.base}/cart`);
      await page.waitForSelector('.cart-row');
      assert.equal(await page.locator('.cart-row').count(), 3);
      assert.ok((await page.locator('.cart-layout').innerText()).replace(/\s+/g, '').includes(rupees(8700)), 'the page shows the same total');
    });

    await j.step('an item can be removed from the cart, and the total follows', async () => {
      await page.getByRole('button', { name: 'Remove Butterfly animation pack' }).click();
      await page.waitForFunction(() => document.querySelectorAll('.cart-row').length === 2);
      const cart = (await json<{ totalPaise: number }>(buyer, 'get', '/api/shop/cart')).body;
      assert.equal(cart.totalPaise, 4800);
    });

    await j.step('a guest is asked to create an account before checking out, and the cart comes along', async () => {
      assert.match(await page.locator('.cart-layout').innerText(), /Sign in or create an account to check out/);
      await page.getByRole('link', { name: 'Create an account' }).click();
      await page.waitForURL(/\/register/);
      await page.fill('#rg-name', 'Asha');
      await page.fill('#rg-email', email);
      await page.fill('#rg-password', PASSWORD);
      await page.getByRole('button', { name: 'Create account' }).click();
      await page.waitForSelector('.account-button');
      await page.goto(`${j.base}/cart`);
      await page.waitForSelector('.cart-row');
      assert.equal(await page.locator('.cart-row').count(), 2, 'both packs are still in the cart');
    });

    // ---- checking out -----------------------------------------------------------------------------------

    await j.step('Check out makes an order priced by the server, labelled as simulated, with nothing unlocked yet', async () => {
      await page.getByRole('button', { name: 'Check out' }).click();
      await page.waitForURL(/\/checkout\/ord_/);
      await page.waitForSelector('.sim-panel');
      orderId = page.url().split('/').pop()!;
      assert.equal(await page.locator('.sim-flag').first().isVisible(), true, 'the simulator says it is a simulator');
      assert.ok((await page.locator('.sim-panel').innerText()).includes('Simulated payment'));
      const order = (await orderOf(orderId));
      assert.equal(order.totalPaise, 4800);
      assert.notEqual(order.status, 'paid');
      assert.deepEqual(await library(buyer), [], 'nothing is unlocked before a verified payment');
    });

    await j.step('leaving without paying leaves the order unpaid and the packs locked (an abandoned checkout)', async () => {
      await page.goto(`${j.base}/library`);
      await page.getByRole('heading', { name: 'You do not own a pack yet' }).waitFor();
      await page.goto(`${j.base}/orders`);
      await page.waitForSelector('.order');
      const text = await page.locator('.order').first().innerText();
      assert.match(text, /Not paid yet|Waiting for confirmation/);
      assert.ok(!/Paid\b/.test(text.replace(/Not paid yet/, '')), 'it is not shown as paid');
      await page.goto(`${j.base}/shop`);
      await page.waitForSelector('.product');
      assert.equal(await page.locator('.product', { hasText: 'In your collections' }).count(), 0);
      const session = (await json<{ entitlements: string[] }>(buyer, 'get', '/api/session')).body;
      assert.deepEqual(session.entitlements, []);
    });

    await j.step('a payment claimed by the browser is not believed: forged "paid" messages unlock nothing', async () => {
      const claims: [string, unknown][] = [
        [`/api/shop/orders/${orderId}/confirm`, { status: 'paid', paid: true }],
        [`/api/shop/orders/${orderId}/confirm`, { razorpay_payment_id: 'pay_forged', razorpay_order_id: 'order_forged', razorpay_signature: 'f'.repeat(64) }],
        [`/api/shop/orders/${orderId}/confirm`, {}],
      ];
      for (const [path, body] of claims) {
        const r = await json<{ order?: OrderRow }>(buyer, 'post', path, body);
        assert.ok(r.status < 500, `answered ${r.status}`);
        if (r.status === 200) {
          assert.ok(r.body.order, 'the answer carries the order');
          assert.notEqual(r.body.order.status, 'paid', 'the order is not marked paid on the browser\'s word');
        }
      }
      // an invented webhook carries no valid signature and is turned away
      const hook = await buyer.page.request.post(`${j.base}/api/webhooks/razorpay`, { data: { event: 'payment.captured', payload: { payment: { entity: { id: 'pay_forged', order_id: 'order_x', amount: 4800, status: 'captured' } } } }, headers: { 'x-razorpay-signature': 'f'.repeat(64) } });
      assert.ok([400, 401, 403, 404, 503].includes(hook.status()), `an unsigned webhook is refused (${hook.status()})`);
      const order = (await orderOf(orderId));
      assert.notEqual(order.status, 'paid');
      assert.deepEqual(await library(buyer), []);
    });

    await j.step('a failed payment is explained and unlocks nothing', async () => {
      await page.goto(`${j.base}/checkout/${orderId}`);
      await page.waitForSelector('.sim-panel');
      await page.getByRole('button', { name: 'Simulate a failed payment' }).click();
      await page.waitForSelector('text=The payment did not go through');
      assert.deepEqual(await library(buyer), []);
      const order = (await orderOf(orderId));
      assert.equal(order.status, 'failed');
    });

    await j.step('after a failure the same order can be paid; the receipt says it was simulated', async () => {
      await page.getByRole('button', { name: 'Simulate a successful payment' }).click();
      await page.waitForSelector('text=Payment received');
      const order = (await orderOf(orderId));
      assert.equal(order.status, 'paid');
      const receipt = await page.request.get(`${j.base}/api/shop/orders/${orderId}/receipt`);
      assert.equal(receipt.status(), 200);
      assert.match(await receipt.text(), /Simulated order/);
    });

    await j.step('the packs are in My collections, still there after a reload, and the files can be downloaded', async () => {
      await page.goto(`${j.base}/library`);
      await page.waitForSelector('.library-collection');
      assert.equal(await page.locator('.library-collection').count(), 2);
      await page.reload();
      await page.waitForSelector('.library-collection');
      assert.equal(await page.locator('.library-collection').count(), 2, 'a reload does not lose them');
      const [download] = await Promise.all([page.waitForEvent('download'), page.locator('.tile-action').first().click()]);
      assert.match(download.suggestedFilename(), /\.svg$/);
      const file = join(j.out, download.suggestedFilename());
      await download.saveAs(file);
      const text = readFileSync(file, 'utf8');
      assert.match(text, /^<\?xml|^<svg/);
      assert.ok(text.includes('</svg>'));
    });

    await j.step('the shelf, the orders page and the studio all know about the purchase', async () => {
      await page.goto(`${j.base}/shop`);
      await page.waitForSelector('.product');
      assert.equal(await page.locator('.product', { hasText: 'In your collections' }).count(), 2);
      await page.goto(`${j.base}/orders`);
      await page.waitForSelector('.order');
      assert.match(await page.locator('.order').first().innerText(), /Paid/);

      await page.goto(`${j.base}/templates/blooming-garden`);
      await page.getByRole('button', { name: 'Use this template' }).click();
      await page.waitForURL(/\/studio\/prj_/);
      await page.waitForSelector('.stage-page');
      await openArt();
      await page.getByLabel('Search illustrations').fill('peony');
      const open = page.locator('button.art-tile[aria-label="Add Peony"]');
      await open.waitFor();
      assert.equal(await page.locator('button.art-tile.is-locked[aria-label^="Peony"]').count(), 0, 'the peony is no longer locked');
      assert.ok((await page.locator('button.art-tile.is-locked').count()) > 0, 'drawings from packs that were not bought are still locked');
      const draft = page.url().split('/studio/')[1]!;
      const countObjects = async () => (await json<{ doc: { pages: { objects: unknown[] }[] } }>(buyer, 'get', `/api/projects/${draft}`)).body.doc.pages[0]!.objects.length;
      const before = await countObjects();
      await open.click();
      // the drawing is fetched, placed, and then saved a moment later: wait for the saved draft to show it
      let after = before;
      for (let i = 0; i < 40 && after === before; i++) {
        await page.waitForTimeout(250);
        after = await countObjects();
      }
      assert.equal(after, before + 1, 'the premium flower can now be placed on a page');
    });

    await j.step('paying for the same order a second time grants nothing twice', async () => {
      const again = await json<{ order?: OrderRow }>(buyer, 'post', `/api/shop/orders/${orderId}/simulate`, { outcome: 'success' });
      assert.ok(again.status < 500, `answered ${again.status}`);
      const ids = await library(buyer);
      assert.equal(ids.length, 2, `still two collections: ${ids.join(', ')}`);
      assert.equal(new Set(ids).size, ids.length);
      const orders = (await json<{ orders: OrderRow[] }>(buyer, 'get', '/api/shop/orders')).body.orders;
      assert.equal(orders.filter((o) => o.status === 'paid').length, 1, 'one paid order');
    });

    // ---- a second order that is cancelled ------------------------------------------------------------------

    await j.step('an order can be cancelled before it is paid, and nothing is charged or unlocked', async () => {
      const extra = byName('Cinematic animation pack');
      await json(buyer, 'post', '/api/shop/cart', { productId: extra.id });
      await page.goto(`${j.base}/cart`);
      await page.waitForSelector('.cart-row');
      await page.getByRole('button', { name: 'Check out' }).click();
      await page.waitForURL(/\/checkout\/ord_/);
      secondOrderId = page.url().split('/').pop()!;
      assert.notEqual(secondOrderId, orderId);
      await page.getByRole('button', { name: 'Cancel this order' }).click();
      await page.locator('dialog[open]').getByRole('button', { name: 'Cancel order' }).click();
      await page.getByRole('heading', { name: 'This order was cancelled' }).waitFor();
      const order = (await orderOf(secondOrderId));
      assert.equal(order.status, 'cancelled');
      assert.equal((await library(buyer)).length, 2, 'still only what was paid for');
      assert.equal(await page.locator('.sim-panel').count(), 0, 'a cancelled order offers no way to pay');
      const retry = await json<unknown>(buyer, 'post', `/api/shop/orders/${secondOrderId}/pay`);
      assert.equal(retry.status, 409, 'a new payment cannot be started on a cancelled order');
      assert.equal((await library(buyer)).length, 2);
    });

    // ---- somebody else ------------------------------------------------------------------------------------

    await j.step('another person cannot see the order, its receipt, the collections, or the premium files', async () => {
      const other = await j.open();
      other.allow(401, '/api/');
      other.allow(402, '/api/assets/');
      other.allow(403, '/api/assets/');
      other.allow(404, '/api/shop/orders/');
      assert.equal((await other.page.request.get(`${j.base}/api/session`)).status(), 200);
      const order = await json<unknown>(other, 'get', `/api/shop/orders/${orderId}`);
      assert.equal(order.status, 404, 'another person\'s order is not found');
      const receipt = await other.page.request.get(`${j.base}/api/shop/orders/${orderId}/receipt`);
      assert.equal(receipt.status(), 404);
      assert.equal(await json<{ orders: unknown[] }>(other, 'get', '/api/shop/orders').then((r) => r.body.orders.length), 0);
      assert.deepEqual(await library(other), []);
      const file = await json<unknown>(other, 'get', '/api/assets/flora.peony/download.svg');
      assert.ok(file.status === 402 || file.status === 403, `the premium file is refused (${file.status})`);
      const theirPay = await json<unknown>(other, 'post', `/api/shop/orders/${secondOrderId}/simulate`, { outcome: 'success' });
      assert.ok(theirPay.status >= 400, `nobody can pay someone else's order (${theirPay.status})`);
      assert.deepEqual((await json<{ items: unknown[] }>(other, 'get', '/api/shop/cart')).body.items, [], 'and the cart is their own');
      // the buyer, in contrast, gets the file
      const mine = await buyer.page.request.get(`${j.base}/api/assets/flora.peony/download.svg`);
      assert.equal(mine.status(), 200);
      assert.match(mine.headers()['content-type'] ?? '', /image\/svg\+xml/);
    });

    await j.step('a different signed-in person sending prices of their own still pays the server\'s price', async () => {
      const other = await j.open();
      const csrf = await csrfOf(other, j.base);
      const reg = await other.page.request.post(`${j.base}/api/auth/register`, { data: { email: `other-${Date.now()}@example.test`, password: PASSWORD }, headers: { 'x-csrf-token': csrf } });
      assert.equal(reg.status(), 200);
      const target = byName('Premium birthday templates');
      await json(other, 'post', '/api/shop/cart', { productId: target.id });
      const created = await json<{ order: OrderRow }>(other, 'post', '/api/shop/orders', { totalPaise: 1, pricePaise: 1, items: [{ productId: target.id, pricePaise: 1 }], currency: 'USD' });
      assert.ok(created.status === 200 || created.status === 400, `answered ${created.status}`);
      if (created.status === 200) {
        assert.equal(created.body.order.totalPaise, target.pricePaise, 'the order is for the real price');
        assert.equal(created.body.order.items[0]!.pricePaise, target.pricePaise);
      }
    });

    // ---- small screens ----------------------------------------------------------------------------------------

    await j.step('the shop pages do not scroll sideways on a phone', async () => {
      const phone = await j.open({ phone: true });
      for (const path of ['/shop', '/shop/botanical-flower-pack', '/cart', '/orders', '/library']) {
        await phone.page.goto(`${j.base}${path}`);
        await phone.page.waitForSelector('h1');
        await phone.page.waitForTimeout(300);
        assert.equal(await phone.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false, `${path} fits 390 px`);
      }
      j.expectQuiet(phone);
    });

    await j.step('nothing unexpected went wrong in the buyer\'s browser', () => {
      j.expectQuiet(buyer);
    });
  },
};
