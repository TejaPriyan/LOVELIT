// The shop: products, cart, orders, payment, receipts and the purchased library.
//
// The browser never decides money. Prices come from the products table, the total is added up on the
// server, and an order only becomes paid when a verified fact from the payment provider says so
// (payments/pipeline.ts). A browser redirect, a button press or a query string proves nothing.

import { z } from 'zod';
import { PRESETS } from '../../shared/anim.ts';
import { COLLECTION_BY_ID } from '../../shared/collections.ts';
import { fontFaceCss, fontStack } from '../../shared/fonts.ts';
import { resolveMarkup } from '../../shared/markup.ts';
import { formatPaise } from '../../shared/money.ts';
import type { AssetFull } from '../../shared/types.ts';
import { A } from '../app-types.ts';
import { audit } from '../audit.ts';
import type { Content } from '../content.ts';
import { ALL_COLLECTION_IDS, entitledCollections } from '../entitlements.ts';
import type { Ctx, Router } from '../http.ts';
import { E } from '../http.ts';
import { PaymentConfigError } from '../payments/service.ts';
import { ProviderError } from '../payments/types.ts';
import { newId } from '../security.ts';

export interface ProductRow {
  id: string;
  name: string;
  blurb: string;
  price_paise: number;
  currency: string;
  category: string;
  collections: string;
  preview_asset: string | null;
  license: string;
  active: number;
  sort: number;
  updated_at: number;
}

interface OrderRow {
  id: string;
  principal_id: string;
  status: string;
  total_paise: number;
  currency: string;
  created_at: number;
  paid_at: number | null;
  receipt_no: string | null;
}

const ORDER_COLUMNS = 'id, principal_id, status, total_paise, currency, created_at, paid_at, receipt_no';

export function collectionsOf(p: Pick<ProductRow, 'collections'>): string[] {
  try {
    const v: unknown = JSON.parse(p.collections);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

const fullyOwned = (cols: string[], owned: Set<string>): boolean => cols.length > 0 && cols.every((c) => owned.has(c));

const previewOf = (content: Content, id: string | null): string | null => (id ? content.assets.get(id)?.previewUrl ?? content.templates.get(id)?.previewUrl ?? null : null);

export interface ContentItem {
  id: string;
  name: string;
  kind: 'illustration' | 'template' | 'animation';
  previewUrl: string | null;
}

/** What is inside some collections, for the product page and the library. Never includes drawings. */
export function productContents(content: Content, cols: string[], limit = 14): { total: number; items: ContentItem[] } {
  const items: ContentItem[] = [];
  for (const c of cols) {
    const kind = COLLECTION_BY_ID[c]?.kind;
    if (kind === 'templates') {
      for (const t of content.templateMetas) if (t.collection === c) items.push({ id: t.id, name: t.name, kind: 'template', previewUrl: t.previewUrl });
    } else if (kind === 'animations') {
      for (const p of PRESETS) if (p.collection === c) items.push({ id: p.id, name: p.label, kind: 'animation', previewUrl: null });
    } else {
      for (const a of content.assets.values()) if (a.collection === c) items.push({ id: a.id, name: a.name, kind: 'illustration', previewUrl: a.previewUrl });
    }
  }
  return { total: items.length, items: items.slice(0, limit) };
}

function productView(ctx: Ctx, p: ProductRow, owned: Set<string>, inCart: Set<string>) {
  const cols = collectionsOf(p);
  const content = A(ctx).content;
  return {
    id: p.id,
    name: p.name,
    blurb: p.blurb,
    pricePaise: p.price_paise,
    currency: p.currency,
    category: p.category,
    license: p.license,
    previewUrl: previewOf(content, p.preview_asset),
    collections: cols.map((c) => ({ id: c, name: COLLECTION_BY_ID[c]?.name ?? c, kind: COLLECTION_BY_ID[c]?.kind ?? 'assets' })),
    contents: productContents(content, cols),
    state: {
      owned: fullyOwned(cols, owned),
      partlyOwned: !fullyOwned(cols, owned) && cols.some((c) => owned.has(c)),
      ownedCollections: cols.filter((c) => owned.has(c)),
      inCart: inCart.has(p.id),
    },
  };
}

function orderView(ctx: Ctx, o: OrderRow) {
  const items = ctx.db.all<{ product_id: string; name: string; price_paise: number }>('SELECT product_id, name, price_paise FROM order_items WHERE order_id = ?', o.id);
  const pay = ctx.db.get<{ provider: string; status: string; simulated: number }>('SELECT provider, status, simulated FROM payments WHERE order_id = ? ORDER BY created_at DESC LIMIT 1', o.id);
  return {
    id: o.id,
    status: o.status,
    totalPaise: o.total_paise,
    currency: o.currency,
    createdAt: o.created_at,
    paidAt: o.paid_at,
    receiptNo: o.receipt_no,
    simulated: pay ? !!pay.simulated : false,
    payment: pay ? { provider: pay.provider, status: pay.status } : null,
    items: items.map((i) => ({ productId: i.product_id, name: i.name, pricePaise: i.price_paise })),
  };
}

const loadOrderById = (ctx: Ctx, id: string): OrderRow => ctx.db.get<OrderRow>(`SELECT ${ORDER_COLUMNS} FROM orders WHERE id = ?`, id) as OrderRow;

function loadOrder(ctx: Ctx): OrderRow {
  const o = ctx.db.get<OrderRow>(`SELECT ${ORDER_COLUMNS} FROM orders WHERE id = ? AND principal_id = ?`, ctx.params.id as string, ctx.principal!.id);
  if (!o) throw E.notFound('That order does not exist.');
  return o;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

function receiptHtml(ctx: Ctx, o: OrderRow): string {
  const v = orderView(ctx, o);
  const m = ctx.cfg.merchant;
  const when = (t: number) => new Date(t).toLocaleString('en-IN', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
  const rows = v.items.map((i) => `<tr><td>${esc(i.name)}</td><td class="n">${esc(formatPaise(i.pricePaise))}</td></tr>`).join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Receipt ${esc(o.receipt_no ?? o.id)} - LOVELIT</title>
<style>
${fontFaceCss('/fonts/')}
  body{margin:0;background:#FFF8F1;color:#30262C;font:16px/1.55 ${fontStack('sans')}}
  main{max-width:640px;margin:32px auto;padding:32px;background:#fff;border:1px solid #EAD9C5;border-radius:6px}
  h1{font:400 38px/1.1 ${fontStack('pagella')};margin:0 0 4px;color:#8B4F63}
  p{margin:4px 0}.muted{color:#5f4f57;font-size:14px}
  table{width:100%;border-collapse:collapse;margin:24px 0}td,th{padding:10px 0;border-bottom:1px solid #EAD9C5;text-align:left}
  .n{text-align:right;white-space:nowrap}tfoot td{font-weight:700;border-bottom:0}
  .sim{border:2px dashed #8B4F63;color:#8B4F63;padding:10px 14px;margin:16px 0;font-weight:700}
</style></head><body><main>
<h1>LOVELIT</h1>
<p class="muted">Receipt for digital goods</p>
${v.simulated ? '<p class="sim">Simulated order. This was made in development with the payment simulator. No money moved, and this is not a tax document.</p>' : ''}
<p><strong>Receipt number</strong> ${esc(o.receipt_no ?? 'not issued')}</p>
<p><strong>Order</strong> ${esc(o.id)}</p>
<p><strong>Status</strong> ${esc(o.status)}${o.paid_at ? ` on ${esc(when(o.paid_at))}` : ''}</p>
<p><strong>Seller</strong> ${esc(m.name)}</p><p class="muted">${esc(m.address)}${m.taxId ? `<br>Tax ID: ${esc(m.taxId)}` : ''}</p>
<table><thead><tr><th>Item</th><th class="n">Price</th></tr></thead><tbody>${rows}</tbody>
<tfoot><tr><td>Total (${esc(v.currency)})</td><td class="n">${esc(formatPaise(v.totalPaise))}</td></tr></tfoot></table>
<p class="muted">The content in this order is now in your LOVELIT library. Keep this page for your records.</p>
</main></body></html>`;
}

function headersOf(ctx: Ctx): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(ctx.req.headers)) out[k.toLowerCase()] = Array.isArray(v) ? v[0] : v;
  return out;
}

/** A standalone SVG of an illustration in its default colours, for download from the library. */
export function standaloneSvg(a: AssetFull): string {
  const defaults = Object.fromEntries(a.slots.map((s) => [s.key, s.default]));
  let inner: string;
  if (a.kind === 'envelope' && a.layers) {
    const l = a.layers;
    inner = [l.back, l.liner, l.front, l.flapOuter]
      .filter(Boolean)
      .map((x) => `<g>${x}</g>`)
      .join('');
  } else {
    inner = a.markup ?? '';
  }
  const body = resolveMarkup(inner, undefined, defaults, 'dl');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${a.w} ${a.h}" width="${a.w}" height="${a.h}">${body}</svg>`;
}

export function installShop(router: Router): void {
  const cartIds = (ctx: Ctx): Set<string> => new Set(ctx.principal ? ctx.db.all<{ product_id: string }>('SELECT product_id FROM cart_items WHERE principal_id = ?', ctx.principal.id).map((r) => r.product_id) : []);
  const ownedBy = (ctx: Ctx): Set<string> => (ctx.cfg.allFree ? new Set(ALL_COLLECTION_IDS) : ctx.principal ? entitledCollections(ctx.db, ctx.principal.id) : new Set<string>());

  // ---- products ----------------------------------------------------------------------------------
  router.get('/api/shop/products', (ctx) => {
    const owned = ownedBy(ctx);
    const inCart = cartIds(ctx);
    const rows = ctx.db.all<ProductRow>('SELECT * FROM products WHERE active = 1 ORDER BY sort, name');
    const pay = A(ctx).payments;
    return { currency: 'INR', purchasesEnabled: !ctx.cfg.allFree && pay.canPurchase, simulated: !ctx.cfg.allFree && pay.simulated, allFree: ctx.cfg.allFree, products: rows.map((p) => productView(ctx, p, owned, inCart)) };
  });

  router.get('/api/shop/products/:id', (ctx) => {
    const p = ctx.db.get<ProductRow>('SELECT * FROM products WHERE id = ? AND active = 1', ctx.params.id as string);
    if (!p) throw E.notFound('That product does not exist.');
    return productView(ctx, p, ownedBy(ctx), cartIds(ctx));
  });

  // ---- cart ----------------------------------------------------------------------------------------
  const cartView = (ctx: Ctx) => {
    const owned = entitledCollections(ctx.db, ctx.principal!.id);
    const rows = ctx.db.all<ProductRow>('SELECT p.* FROM cart_items c JOIN products p ON p.id = c.product_id WHERE c.principal_id = ? ORDER BY c.added_at', ctx.principal!.id);
    const content = A(ctx).content;
    const items = rows.map((p) => ({
      productId: p.id,
      name: p.name,
      pricePaise: p.price_paise,
      available: !!p.active && !fullyOwned(collectionsOf(p), owned),
      previewUrl: previewOf(content, p.preview_asset),
    }));
    // the total counts only what can still be bought; the server adds it up again at checkout
    const totalPaise = items.filter((i) => i.available).reduce((s, i) => s + i.pricePaise, 0);
    return { items, totalPaise, currency: 'INR' };
  };

  router.get('/api/shop/cart', (ctx) => cartView(ctx), { auth: 'session' });

  router.post(
    '/api/shop/cart',
    async (ctx) => {
      const body = await ctx.json(z.object({ productId: z.string().min(1).max(80) }));
      const p = ctx.db.get<ProductRow>('SELECT * FROM products WHERE id = ? AND active = 1', body.productId);
      if (!p) throw E.notFound('That product is not available.');
      if (fullyOwned(collectionsOf(p), entitledCollections(ctx.db, ctx.principal!.id))) throw E.conflict('You already own everything in this product.');
      const count = ctx.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM cart_items WHERE principal_id = ?', ctx.principal!.id)?.n ?? 0;
      if (count >= 20) throw E.conflict('Your cart is full. Check out or remove something first.');
      ctx.db.run('INSERT OR IGNORE INTO cart_items (principal_id, product_id, added_at) VALUES (?, ?, ?)', ctx.principal!.id, p.id, Date.now());
      return cartView(ctx);
    },
    { auth: 'session', rate: { name: 'cart', windowMs: 60_000, max: 60, by: 'principal' } },
  );

  router.del(
    '/api/shop/cart/:productId',
    (ctx) => {
      ctx.db.run('DELETE FROM cart_items WHERE principal_id = ? AND product_id = ?', ctx.principal!.id, ctx.params.productId as string);
      return cartView(ctx);
    },
    { auth: 'session' },
  );

  // ---- orders and payment ----------------------------------------------------------------------------
  router.post(
    '/api/shop/orders',
    async (ctx) => {
      const app = A(ctx);
      if (!app.payments.canPurchase) throw E.unavailable('Purchases are not switched on for this site yet. Everything free keeps working.');
      const pid = ctx.principal!.id;
      const owned = entitledCollections(ctx.db, pid);
      const rows = ctx.db.all<ProductRow>('SELECT p.* FROM cart_items c JOIN products p ON p.id = c.product_id WHERE c.principal_id = ? ORDER BY p.sort', pid);
      const stale = rows.filter((p) => !p.active || fullyOwned(collectionsOf(p), owned));
      if (stale.length) {
        for (const p of stale) ctx.db.run('DELETE FROM cart_items WHERE principal_id = ? AND product_id = ?', pid, p.id);
        throw E.conflict('Something in your cart is no longer available or is already yours. We removed it. Review your cart and check out again.', { removed: stale.map((p) => p.id) });
      }
      if (rows.length === 0) throw E.badRequest('Your cart is empty. Add something from the shop first.');
      const total = rows.reduce((s, p) => s + p.price_paise, 0);
      if (total <= 0) throw E.badRequest('There is nothing to pay for in this cart.');

      const orderId = newId('ord', 10);
      const now = Date.now();
      ctx.db.tx(() => {
        // tidy up abandoned attempts; a "pending" order stays, because the provider may still confirm it
        ctx.db.run("UPDATE orders SET status = 'cancelled' WHERE principal_id = ? AND status IN ('created', 'failed')", pid);
        ctx.db.run("INSERT INTO orders (id, principal_id, status, total_paise, currency, created_at) VALUES (?, ?, 'created', ?, 'INR', ?)", orderId, pid, total, now);
        for (const p of rows) ctx.db.run('INSERT INTO order_items (order_id, product_id, name, price_paise, collections) VALUES (?, ?, ?, ?, ?)', orderId, p.id, p.name, p.price_paise, p.collections);
      });
      let started;
      try {
        started = await app.payments.beginPayment({ id: orderId, totalPaise: total, description: rows.map((r) => r.name).join(', ').slice(0, 250) });
      } catch (err) {
        ctx.db.run("UPDATE orders SET status = 'cancelled' WHERE id = ?", orderId);
        if (err instanceof ProviderError || err instanceof PaymentConfigError) throw E.unavailable(err.message);
        throw err;
      }
      audit(ctx.db, ctx.cfg.secret, ctx, { action: 'order.create', targetType: 'order', targetId: orderId, detail: { totalPaise: total, provider: started.provider, simulated: started.simulated } });
      return { order: orderView(ctx, loadOrderById(ctx, orderId)), payment: { provider: started.provider, simulated: started.simulated, checkout: started.checkout } };
    },
    { auth: 'session', rate: { name: 'order-create', windowMs: 3_600_000, max: 30, by: 'principal' } },
  );

  router.get(
    '/api/shop/orders',
    (ctx) => {
      const rows = ctx.db.all<OrderRow>(`SELECT ${ORDER_COLUMNS} FROM orders WHERE principal_id = ? ORDER BY created_at DESC LIMIT 100`, ctx.principal!.id);
      return { orders: rows.map((o) => orderView(ctx, o)) };
    },
    { auth: 'session' },
  );

  router.get('/api/shop/orders/:id', (ctx) => orderView(ctx, loadOrder(ctx)), { auth: 'session' });

  // A new payment attempt for an order that is still waiting (for example after a failure).
  router.post(
    '/api/shop/orders/:id/pay',
    async (ctx) => {
      const app = A(ctx);
      const o = loadOrder(ctx);
      if (!['created', 'pending', 'failed'].includes(o.status)) throw E.conflict('This order cannot be paid any more.');
      try {
        const started = await app.payments.beginPayment({ id: o.id, totalPaise: o.total_paise, description: 'LOVELIT order' });
        return { order: orderView(ctx, loadOrder(ctx)), payment: { provider: started.provider, simulated: started.simulated, checkout: started.checkout } };
      } catch (err) {
        if (err instanceof ProviderError || err instanceof PaymentConfigError) throw E.unavailable(err.message);
        throw err;
      }
    },
    { auth: 'session', rate: { name: 'order-pay', windowMs: 600_000, max: 20, by: 'principal' } },
  );

  // After the browser reports success, ask the provider. The browser's word is never enough.
  router.post(
    '/api/shop/orders/:id/confirm',
    async (ctx) => {
      const app = A(ctx);
      const o = loadOrder(ctx);
      let checked = true;
      if (o.status !== 'paid' && app.payments.providerId !== 'simulator' && app.payments.canPurchase) {
        try {
          await app.payments.confirmOrder(o.id);
        } catch (err) {
          if (!(err instanceof ProviderError)) throw err;
          checked = false;
        }
      }
      return { checked, order: orderView(ctx, loadOrder(ctx)) };
    },
    { auth: 'session', rate: { name: 'order-confirm', windowMs: 60_000, max: 30, by: 'principal' } },
  );

  router.post(
    '/api/shop/orders/:id/cancel',
    (ctx) => {
      const o = loadOrder(ctx);
      if (o.status === 'paid' || o.status === 'refunded') throw E.conflict('A paid order cannot be cancelled.');
      ctx.db.run("UPDATE orders SET status = 'cancelled' WHERE id = ? AND status NOT IN ('paid', 'refunded')", o.id);
      return orderView(ctx, loadOrder(ctx));
    },
    { auth: 'session' },
  );

  // Development only: stands in for the gateway. It does not exist unless the simulator is the configured provider.
  router.post(
    '/api/shop/orders/:id/simulate',
    async (ctx) => {
      const app = A(ctx);
      if (app.payments.providerId !== 'simulator') throw E.notFound('No such endpoint.');
      const body = await ctx.json(z.object({ outcome: z.enum(['success', 'failure']) }));
      const o = loadOrder(ctx);
      try {
        const result = app.payments.simulate(o.id, body.outcome);
        audit(ctx.db, ctx.cfg.secret, ctx, { action: 'order.simulate', targetType: 'order', targetId: o.id, detail: { outcome: body.outcome, result: result.outcome } });
        return { result: { outcome: result.outcome, granted: result.granted }, order: orderView(ctx, loadOrder(ctx)) };
      } catch (err) {
        if (err instanceof PaymentConfigError) throw E.conflict(err.message);
        throw err;
      }
    },
    { auth: 'session', rate: { name: 'order-simulate', windowMs: 60_000, max: 30, by: 'principal' } },
  );

  router.get(
    '/api/shop/orders/:id/receipt',
    async (ctx) => {
      const o = loadOrder(ctx);
      if (o.status !== 'paid' && o.status !== 'refunded') throw E.conflict('A receipt is issued once an order is paid.');
      await ctx.html(200, receiptHtml(ctx, o), { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' });
    },
    { auth: 'session' },
  );

  // ---- webhooks: no session and no CSRF token; the signature over the raw body is the authentication -----
  router.post(
    '/api/webhooks/:provider',
    async (ctx) => {
      const app = A(ctx);
      const provider = ctx.params.provider as string;
      if (!app.payments.acceptsWebhooksFrom(provider)) throw E.notFound('No such endpoint.');
      const raw = await ctx.raw(256_000);
      const result = app.payments.handleWebhook(provider, raw, headersOf(ctx));
      if (!result) {
        audit(ctx.db, ctx.cfg.secret, null, { action: 'webhook.rejected', targetType: 'provider', targetId: provider });
        throw E.badRequest('The webhook could not be verified.');
      }
      if (result.outcome === 'captured' || result.outcome === 'refunded' || result.outcome.endsWith('mismatch') || result.outcome === 'duplicate_capture') {
        audit(ctx.db, ctx.cfg.secret, null, { action: `webhook.${result.outcome}`, targetType: 'order', ...(result.orderId ? { targetId: result.orderId } : {}) });
      }
      return { ok: true, outcome: result.outcome };
    },
    { csrf: false, maxBody: 256_000, rate: { name: 'webhook', windowMs: 60_000, max: 600 } },
  );

  // ---- the purchased library ----------------------------------------------------------------------------------
  router.get(
    '/api/library',
    (ctx) => {
      const content = A(ctx).content;
      const ents = ctx.db.all<{ collection_id: string; granted_at: number; source: string; order_id: string | null; product_id: string | null }>(
        'SELECT collection_id, granted_at, source, order_id, product_id FROM entitlements WHERE principal_id = ? AND revoked_at IS NULL ORDER BY granted_at DESC',
        ctx.principal!.id,
      );
      return {
        collections: ents.map((e) => {
          const info = COLLECTION_BY_ID[e.collection_id];
          const product = e.product_id ? ctx.db.get<{ name: string }>('SELECT name FROM products WHERE id = ?', e.product_id) : undefined;
          return {
            id: e.collection_id,
            name: info?.name ?? e.collection_id,
            kind: info?.kind ?? 'assets',
            blurb: info?.blurb ?? '',
            grantedAt: e.granted_at,
            source: e.source,
            orderId: e.order_id,
            productName: product?.name ?? null,
            contents: productContents(content, [e.collection_id], Number.MAX_SAFE_INTEGER),
          };
        }),
      };
    },
    { auth: 'session' },
  );

  // An illustration as a standalone SVG: free ones for anyone, premium ones for the people who own the pack.
  router.get('/api/assets/:id/download.svg', async (ctx) => {
    const a = A(ctx).content.assets.get(ctx.params.id as string);
    if (!a) throw E.notFound('That illustration does not exist.');
    if (a.tier === 'premium' && !(a.collection && ownedBy(ctx).has(a.collection))) throw E.payment('Add this pack from the shop to download it.', { collection: a.collection ?? null });
    await ctx.send(200, standaloneSvg(a), 'image/svg+xml', { 'Cache-Control': 'private, no-store', 'Content-Disposition': `attachment; filename="${a.id.replace(/[^\w.-]/g, '_')}.svg"` });
  });
}
