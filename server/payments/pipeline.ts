// The one place where a verified payment fact changes the shop's state.
//
// Everything below runs inside a single SQLite transaction, with no awaits, so either the event
// is recorded AND its effect is applied, or neither happens (and the provider's retry is handled
// normally). The event table's UNIQUE(provider, event_id) makes delivery idempotent: replaying
// an event, or delivering it twice at once, cannot grant anything twice.
//
// Checks before money becomes access:
//   * the provider order reference must be one WE created and stored
//   * amount and currency in the event must equal what we stored for that payment attempt, and
//     that must equal the order total computed on the server
//   * the merchant/account in the event must be ours (when the provider supplies one)
//   * simulated payments and real providers can never mix, and simulated ones never exist in production

import type { Db } from '../db.ts';
import { metaGet, metaSet } from '../db.ts';
import type { Config } from '../config.ts';
import { grantCollection } from '../entitlements.ts';
import type { VerifiedEvent } from './types.ts';

export type Outcome =
  | 'captured'
  | 'failed'
  | 'refunded'
  | 'duplicate'
  | 'ignored'
  | 'unknown_order'
  | 'amount_mismatch'
  | 'currency_mismatch'
  | 'merchant_mismatch'
  | 'simulated_mismatch'
  | 'already_captured'
  | 'duplicate_capture'
  | 'late_failure_ignored'
  | 'stale';

export interface ProcessResult {
  outcome: Outcome;
  orderId: string | null;
  /** collections that this event newly granted */
  granted: string[];
}

interface PaymentRow {
  id: string;
  order_id: string;
  provider: string;
  provider_order_ref: string;
  amount_paise: number;
  currency: string;
  status: 'created' | 'captured' | 'failed' | 'refunded';
  simulated: number;
}

interface OrderRow {
  id: string;
  principal_id: string;
  status: string;
  total_paise: number;
  currency: string;
}

function nextReceiptNumber(db: Db, simulated: boolean): string {
  const n = Number(metaGet(db, 'receipt_seq') ?? '0') + 1;
  metaSet(db, 'receipt_seq', String(n));
  const year = new Date().getUTCFullYear();
  return `${simulated ? 'SIM' : 'LL'}-${year}-${String(n).padStart(6, '0')}`;
}

function parseCollections(json: string): string[] {
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function processPaymentEvent(db: Db, cfg: Pick<Config, 'payments' | 'isProd'>, ev: VerifiedEvent): ProcessResult {
  return db.tx((): ProcessResult => {
    const ins = db.run(
      'INSERT OR IGNORE INTO payment_events (provider, event_id, type, payload_sha256, received_at, outcome) VALUES (?, ?, ?, ?, ?, ?)',
      ev.provider,
      ev.eventId,
      ev.type,
      ev.payloadSha256,
      Date.now(),
      'processing',
    );
    if (ins.changes === 0) return { outcome: 'duplicate', orderId: null, granted: [] };
    const eventRowId = ins.lastInsertRowid;
    const finish = (outcome: Outcome, orderId: string | null = null, granted: string[] = []): ProcessResult => {
      db.run('UPDATE payment_events SET outcome = ? WHERE id = ?', outcome, eventRowId);
      return { outcome, orderId, granted };
    };

    if (ev.type === 'ignored') return finish('ignored');
    if (!ev.providerOrderRef) return finish('unknown_order');

    const pay = db.get<PaymentRow>('SELECT * FROM payments WHERE provider = ? AND provider_order_ref = ?', ev.provider, ev.providerOrderRef);
    if (!pay) return finish('unknown_order');
    const order = db.get<OrderRow>('SELECT id, principal_id, status, total_paise, currency FROM orders WHERE id = ?', pay.order_id);
    if (!order) return finish('unknown_order');

    // simulated and real payments never mix, and nothing simulated exists in production
    const eventIsSimulated = ev.provider === 'simulator';
    if (Boolean(pay.simulated) !== eventIsSimulated || (eventIsSimulated && cfg.isProd)) return finish('simulated_mismatch', order.id);

    const expectedAccount = cfg.payments.razorpay?.accountId;
    if (ev.provider === 'razorpay' && expectedAccount && ev.accountId !== expectedAccount) return finish('merchant_mismatch', order.id);

    const now = Date.now();

    if (ev.type === 'payment.captured') {
      if (ev.currency !== pay.currency || pay.currency !== order.currency) return finish('currency_mismatch', order.id);
      if (ev.amountPaise !== pay.amount_paise || pay.amount_paise !== order.total_paise) return finish('amount_mismatch', order.id);
      if (pay.status === 'captured') return finish('already_captured', order.id);
      if (pay.status === 'refunded') return finish('stale', order.id);

      db.run("UPDATE payments SET status = 'captured', provider_payment_ref = COALESCE(?, provider_payment_ref), captured_at = ?, updated_at = ? WHERE id = ? AND status IN ('created', 'failed')", ev.providerPaymentRef, now, now, pay.id);

      if (order.status === 'paid') {
        // a second attempt for the same order also went through: keep the record, grant nothing again,
        // and leave it for an administrator to refund
        return finish('duplicate_capture', order.id);
      }
      if (order.status === 'refunded') return finish('stale', order.id);

      db.run("UPDATE orders SET status = 'paid', paid_at = ?, receipt_no = ? WHERE id = ?", now, nextReceiptNumber(db, eventIsSimulated), order.id);
      const items = db.all<{ product_id: string; collections: string }>('SELECT product_id, collections FROM order_items WHERE order_id = ?', order.id);
      const granted: string[] = [];
      for (const it of items) {
        for (const c of parseCollections(it.collections)) {
          if (grantCollection(db, order.principal_id, c, { productId: it.product_id, orderId: order.id, source: eventIsSimulated ? 'simulated' : 'purchase' })) granted.push(c);
        }
        db.run('DELETE FROM cart_items WHERE principal_id = ? AND product_id = ?', order.principal_id, it.product_id);
      }
      return finish('captured', order.id, granted);
    }

    if (ev.type === 'payment.failed') {
      if (pay.status !== 'created') return finish('late_failure_ignored', order.id);
      db.run("UPDATE payments SET status = 'failed', updated_at = ? WHERE id = ? AND status = 'created'", now, pay.id);
      const open = db.get<{ n: number }>("SELECT COUNT(*) AS n FROM payments WHERE order_id = ? AND status = 'created'", order.id)?.n ?? 0;
      if (open === 0 && (order.status === 'created' || order.status === 'pending')) db.run("UPDATE orders SET status = 'failed' WHERE id = ?", order.id);
      return finish('failed', order.id);
    }

    // refund
    if (pay.status !== 'captured') return finish('stale', order.id);
    db.run("UPDATE payments SET status = 'refunded', updated_at = ? WHERE id = ?", now, pay.id);
    db.run("UPDATE orders SET status = 'refunded' WHERE id = ?", order.id);
    db.run('UPDATE entitlements SET revoked_at = ? WHERE order_id = ? AND revoked_at IS NULL', now, order.id);
    return finish('refunded', order.id);
  });
}

