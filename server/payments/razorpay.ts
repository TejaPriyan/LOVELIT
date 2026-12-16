// Razorpay adapter, written from Razorpay's public documentation (Orders API, Standard Checkout,
// webhook validation). STATUS: NOT TESTED against Razorpay. It is exercised in this repository only
// against a local test double that mimics the documented request and response shapes, which proves
// the adapter's own logic and nothing about Razorpay. Before taking real payments, run Razorpay's
// own test-mode flow with your test keys (see docs/PAYMENTS.md).
//
// What the documentation says, and what this file does about it:
//   * Orders: POST /v1/orders with HTTP Basic auth (key id : key secret), amount in paise,
//     currency, optional receipt (max 40 characters, unique). One order per payment attempt.
//   * Checkout opens in the browser with the order id and the PUBLIC key id only. The key secret
//     never leaves the server.
//   * Webhooks: header X-Razorpay-Signature is the hex HMAC-SHA256 of the RAW body using the
//     webhook secret; header X-Razorpay-Event-Id is unique per event and is the deduplication key.
//     Events can repeat and can arrive out of order, and a payment.failed can be followed by a
//     payment.captured (for example a UPI retry), which the pipeline's state machine allows.
//   * Payment signature returned to the browser (HMAC of order_id|payment_id with the key secret)
//     is NOT used as proof here. After the browser reports success, the server asks Razorpay's API
//     for the order's payments (GET /v1/orders/{id}/payments) and processes what the API says.

import { hmacHex, safeEqual, sha256hex } from '../security.ts';
import type { CreateOrderInput, PaymentProvider, ProviderOrder, VerifiedEvent } from './types.ts';
import { ProviderError } from './types.ts';

export interface RazorpayCredentials {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  accountId: string;
}

export interface RazorpayOptions {
  merchantName: string;
  /** only tests change this, to point the adapter at a local test double */
  apiBase?: string;
}

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 && v.length <= 200 ? v : null);
const int = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null);

export function createRazorpayProvider(creds: RazorpayCredentials, opts: RazorpayOptions): PaymentProvider {
  const base = (opts.apiBase ?? 'https://api.razorpay.com/v1').replace(/\/+$/, '');
  const basic = `Basic ${Buffer.from(`${creds.keyId}:${creds.keySecret}`).toString('base64')}`;

  async function call(path: string, init: { method: 'GET' | 'POST'; body?: unknown }): Promise<Json> {
    let res: Response;
    try {
      res = await fetch(`${base}${path}`, {
        method: init.method,
        headers: { Authorization: basic, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: AbortSignal.timeout(15_000),
        redirect: 'error',
      });
    } catch {
      throw new ProviderError('The payment provider could not be reached. Please try again in a moment.');
    }
    if (!res.ok) throw new ProviderError(`The payment provider rejected the request (HTTP ${res.status}).`, res.status);
    let data: unknown;
    try {
      data = await res.json();
    } catch {
      throw new ProviderError('The payment provider returned an unreadable answer.', res.status);
    }
    if (!isObj(data)) throw new ProviderError('The payment provider returned an unexpected answer.', res.status);
    return data;
  }

  const eventFromPayment = (p: Json, eventId: string, type: VerifiedEvent['type'], payloadHash: string, at: number | null, accountId: string | null): VerifiedEvent => ({
    provider: 'razorpay',
    eventId,
    type,
    providerOrderRef: str(p.order_id),
    providerPaymentRef: str(p.id),
    amountPaise: int(p.amount),
    currency: str(p.currency),
    accountId,
    occurredAtMs: at,
    payloadSha256: payloadHash,
  });

  return {
    id: 'razorpay',
    simulated: false,

    async createOrder(input: CreateOrderInput): Promise<ProviderOrder> {
      const data = await call('/orders', {
        method: 'POST',
        body: { amount: input.amountPaise, currency: input.currency, receipt: input.receipt.slice(0, 40), notes: { lovelit_order: input.orderId } },
      });
      const id = str(data.id);
      if (!id || !id.startsWith('order_')) throw new ProviderError('The payment provider returned an order without an id.');
      if (int(data.amount) !== input.amountPaise || data.currency !== input.currency) throw new ProviderError('The payment provider created an order with a different amount. Nothing was charged.');
      return {
        providerOrderRef: id,
        checkout: { provider: 'razorpay', key: creds.keyId, order_id: id, amount: input.amountPaise, currency: input.currency, name: opts.merchantName, description: input.description },
      };
    },

    verifyWebhook(rawBody, headers): VerifiedEvent | null {
      const sig = headers['x-razorpay-signature'];
      if (!sig || !/^[0-9a-f]{64}$/i.test(sig)) return null;
      if (!safeEqual(hmacHex(creds.webhookSecret, rawBody), sig.toLowerCase())) return null;

      let body: unknown;
      try {
        body = JSON.parse(rawBody.toString('utf8'));
      } catch {
        return null;
      }
      if (!isObj(body)) return null;
      const hash = sha256hex(rawBody);
      const eventId = str(headers['x-razorpay-event-id']) ?? `body:${hash}`;
      const name = str(body.event) ?? '';
      const account = str(body.account_id);
      const at = int(body.created_at);
      const payload = isObj(body.payload) ? body.payload : {};
      const payEntity = isObj(payload.payment) && isObj(payload.payment.entity) ? payload.payment.entity : null;
      const refundEntity = isObj(payload.refund) && isObj(payload.refund.entity) ? payload.refund.entity : null;
      const atMs = at === null ? null : at * 1000;
      const ignored: VerifiedEvent = { provider: 'razorpay', eventId, type: 'ignored', providerOrderRef: null, providerPaymentRef: null, amountPaise: null, currency: null, accountId: account, occurredAtMs: atMs, payloadSha256: hash };

      if (name === 'payment.captured' && payEntity) return eventFromPayment(payEntity, eventId, 'payment.captured', hash, atMs, account);
      if (name === 'payment.failed' && payEntity) return eventFromPayment(payEntity, eventId, 'payment.failed', hash, atMs, account);
      if (name === 'refund.processed' && payEntity && refundEntity) {
        // only a refund of the full amount revokes access; partial refunds are left to an administrator
        const full = int(refundEntity.amount) !== null && int(refundEntity.amount) === int(payEntity.amount);
        if (!full) return ignored;
        return { ...eventFromPayment(payEntity, eventId, 'refund.processed', hash, atMs, account), providerPaymentRef: str(refundEntity.payment_id) ?? str(payEntity.id) };
      }
      return ignored;
    },

    async fetchOrderPayments(providerOrderRef: string): Promise<VerifiedEvent[]> {
      if (!/^order_[A-Za-z0-9]+$/.test(providerOrderRef)) throw new ProviderError('That is not a valid provider order reference.');
      const data = await call(`/orders/${providerOrderRef}/payments`, { method: 'GET' });
      const items = Array.isArray(data.items) ? data.items : [];
      const out: VerifiedEvent[] = [];
      for (const it of items) {
        if (!isObj(it)) continue;
        const status = str(it.status);
        const id = str(it.id);
        if (!id || !status) continue;
        const type: VerifiedEvent['type'] = status === 'captured' ? 'payment.captured' : status === 'failed' ? 'payment.failed' : 'ignored';
        // this answer came from an API call authenticated with OUR key, so it is for our account
        out.push(eventFromPayment(it, `api:${id}:${status}`, type, sha256hex(JSON.stringify(it)), int(it.created_at) === null ? null : (int(it.created_at) as number) * 1000, creds.accountId || null));
      }
      return out;
    },
  };
}

