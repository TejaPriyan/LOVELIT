// The payment service: starts payments with the configured provider and feeds verified facts into
// the pipeline. Routes talk to this, never to a provider directly.

import type { Config } from '../config.ts';
import type { Db } from '../db.ts';
import { metaGet } from '../db.ts';
import { newId } from '../security.ts';
import { processPaymentEvent, type ProcessResult } from './pipeline.ts';
import { createRazorpayProvider } from './razorpay.ts';
import { createSimulatorProvider, signSimulatorEvent, SIMULATOR_SIGNATURE_HEADER } from './simulator.ts';
import type { PaymentProvider, VerifiedEvent } from './types.ts';

export interface StartedPayment {
  paymentId: string;
  provider: 'simulator' | 'razorpay';
  simulated: boolean;
  checkout: Record<string, unknown>;
}

export interface PaymentService {
  readonly providerId: 'none' | 'simulator' | 'razorpay';
  readonly canPurchase: boolean;
  readonly simulated: boolean;
  /** Creates a payment attempt for an order that is waiting for payment. */
  beginPayment(order: { id: string; totalPaise: number; description: string }): Promise<StartedPayment>;
  /** Verifies a provider webhook delivery. Returns null when the signature does not verify. */
  handleWebhook(providerId: string, raw: Buffer, headers: Record<string, string | undefined>): ProcessResult | null;
  /** After the browser says it paid, ask the provider and process whatever it confirms. */
  confirmOrder(orderId: string): Promise<ProcessResult[]>;
  /** Development only. Produces a signed event and sends it through the normal pipeline. */
  simulate(orderId: string, outcome: 'success' | 'failure'): ProcessResult;
  /** Which provider ids may deliver webhooks. */
  acceptsWebhooksFrom(providerId: string): boolean;
}

export class PaymentConfigError extends Error {}

export function createPaymentService(deps: { cfg: Config; db: Db }): PaymentService {
  const { cfg, db } = deps;
  let provider: PaymentProvider | null = null;

  if (cfg.payments.provider === 'simulator') {
    if (cfg.isProd) throw new PaymentConfigError('The payment simulator cannot run in production.');
    provider = createSimulatorProvider(cfg);
  } else if (cfg.payments.provider === 'razorpay') {
    const rz = cfg.payments.razorpay;
    if (!rz) throw new PaymentConfigError('Razorpay credentials are missing.');
    provider = createRazorpayProvider(rz, { merchantName: cfg.merchant.name, apiBase: rz.apiBase });
  }

  const requireProvider = (): PaymentProvider => {
    if (!provider) throw new PaymentConfigError('Payments are not configured on this server.');
    return provider;
  };

  return {
    providerId: cfg.payments.provider,
    canPurchase: provider !== null,
    simulated: provider?.simulated ?? false,

    async beginPayment(order) {
      const p = requireProvider();
      const created = await p.createOrder({ orderId: order.id, receipt: order.id.slice(0, 40), amountPaise: order.totalPaise, currency: 'INR', description: order.description });
      const paymentId = newId('pay', 12);
      const now = Date.now();
      db.tx(() => {
        db.run(
          "INSERT INTO payments (id, order_id, provider, provider_order_ref, amount_paise, currency, status, simulated, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'INR', 'created', ?, ?, ?)",
          paymentId,
          order.id,
          p.id,
          created.providerOrderRef,
          order.totalPaise,
          p.simulated,
          now,
          now,
        );
        db.run("UPDATE orders SET status = 'pending' WHERE id = ? AND status IN ('created', 'pending', 'failed')", order.id);
      });
      return { paymentId, provider: p.id, simulated: p.simulated, checkout: created.checkout };
    },

    acceptsWebhooksFrom: (id) => provider !== null && provider.id === id,

    handleWebhook(providerId, raw, headers) {
      if (!provider || provider.id !== providerId) return null;
      const ev: VerifiedEvent | null = provider.verifyWebhook(raw, headers);
      if (!ev) return null;
      return processPaymentEvent(db, cfg, ev);
    },

    async confirmOrder(orderId) {
      const p = requireProvider();
      const refs = db.all<{ provider_order_ref: string }>('SELECT provider_order_ref FROM payments WHERE order_id = ? AND provider = ? ORDER BY created_at DESC LIMIT 5', orderId, p.id);
      const results: ProcessResult[] = [];
      for (const r of refs) {
        for (const ev of await p.fetchOrderPayments(r.provider_order_ref)) results.push(processPaymentEvent(db, cfg, ev));
      }
      return results;
    },

    simulate(orderId, outcome) {
      const p = requireProvider();
      // three independent guards: configuration, environment, and the database's own record of what it is
      if (p.id !== 'simulator' || cfg.payments.provider !== 'simulator') throw new PaymentConfigError('The simulator is not the active payment provider.');
      if (cfg.isProd || metaGet(db, 'environment') !== 'development') throw new PaymentConfigError('The simulator is available in development only.');
      const pay = db.get<{ provider_order_ref: string; amount_paise: number; currency: string }>(
        "SELECT provider_order_ref, amount_paise, currency FROM payments WHERE order_id = ? AND provider = 'simulator' AND status = 'created' ORDER BY created_at DESC LIMIT 1",
        orderId,
      );
      if (!pay) throw new PaymentConfigError('There is no open simulated payment for this order.');
      const signed = signSimulatorEvent(cfg.secret, {
        type: outcome === 'success' ? 'payment.captured' : 'payment.failed',
        orderRef: pay.provider_order_ref,
        amountPaise: pay.amount_paise,
        currency: pay.currency,
      });
      const ev = p.verifyWebhook(Buffer.from(signed.body), { [SIMULATOR_SIGNATURE_HEADER]: signed.signature });
      if (!ev) throw new PaymentConfigError('The simulated event did not verify.');
      return processPaymentEvent(db, cfg, ev);
    },
  };
}

