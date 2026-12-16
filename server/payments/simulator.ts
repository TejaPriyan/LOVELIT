// A development-only stand-in for a payment gateway, so the whole shop (cart, orders, receipts,
// entitlements, library) can be exercised without money or credentials.
//
// It is deliberately NOT a shortcut around the payment pipeline. A "payment" produces an event that
// is signed with a key derived from the server secret and then goes through exactly the same
// verification and processing code that a real gateway's webhooks go through.
//
// Safety rules, enforced in several independent places:
//   * the provider refuses to be constructed in production
//   * configuration refuses PAYMENTS_PROVIDER=simulator in production (server/config.ts)
//   * the database refuses to open in production if it holds simulated payments (server/db.ts)
//   * the pipeline rejects simulator events for non-simulated payments and in production
//   * it is chosen only by server configuration; no URL parameter, header or browser flag selects it
//   * everything it creates is marked simulated in the database and on receipts

import type { Config } from '../config.ts';
import { hmacHex, randomToken, safeEqual, sha256hex } from '../security.ts';
import type { CreateOrderInput, PaymentProvider, ProviderOrder, VerifiedEvent } from './types.ts';

export const SIMULATOR_SIGNATURE_HEADER = 'x-lovelit-signature';
const MAX_AGE_MS = 10 * 60_000;

const signingKey = (secret: string) => `lovelit-payment-simulator:${secret}`;

export interface SimulatedEventBody {
  eventId: string;
  type: 'payment.captured' | 'payment.failed' | 'refund.processed';
  orderRef: string;
  paymentRef: string;
  amountPaise: number;
  currency: string;
  ts: number;
}

/** Builds a signed simulator event. The signature covers the exact body bytes. */
export function signSimulatorEvent(secret: string, e: Omit<SimulatedEventBody, 'eventId' | 'ts' | 'paymentRef'> & Partial<Pick<SimulatedEventBody, 'eventId' | 'ts' | 'paymentRef'>>): { body: string; signature: string } {
  const full: SimulatedEventBody = {
    eventId: e.eventId ?? `sim_evt_${randomToken(10)}`,
    type: e.type,
    orderRef: e.orderRef,
    paymentRef: e.paymentRef ?? `sim_pay_${randomToken(10)}`,
    amountPaise: e.amountPaise,
    currency: e.currency,
    ts: e.ts ?? Date.now(),
  };
  const body = JSON.stringify(full);
  return { body, signature: hmacHex(signingKey(secret), body) };
}

export function createSimulatorProvider(cfg: Pick<Config, 'secret' | 'isProd'>): PaymentProvider {
  if (cfg.isProd) throw new Error('The payment simulator cannot be created in production.');
  return {
    id: 'simulator',
    simulated: true,

    async createOrder(input: CreateOrderInput): Promise<ProviderOrder> {
      return {
        providerOrderRef: `sim_order_${randomToken(12)}`,
        checkout: { provider: 'simulator', simulated: true, amount: input.amountPaise, currency: input.currency, description: input.description },
      };
    },

    verifyWebhook(rawBody, headers): VerifiedEvent | null {
      const sig = headers[SIMULATOR_SIGNATURE_HEADER];
      if (!sig) return null;
      if (!safeEqual(hmacHex(signingKey(cfg.secret), rawBody), sig)) return null;
      let b: Partial<SimulatedEventBody>;
      try {
        b = JSON.parse(rawBody.toString('utf8')) as Partial<SimulatedEventBody>;
      } catch {
        return null;
      }
      if (typeof b.eventId !== 'string' || typeof b.orderRef !== 'string' || typeof b.amountPaise !== 'number' || typeof b.currency !== 'string' || typeof b.ts !== 'number') return null;
      if (b.type !== 'payment.captured' && b.type !== 'payment.failed' && b.type !== 'refund.processed') return null;
      if (Math.abs(Date.now() - b.ts) > MAX_AGE_MS) return null; // stale or from the future: a replay
      return {
        provider: 'simulator',
        eventId: b.eventId,
        type: b.type,
        providerOrderRef: b.orderRef,
        providerPaymentRef: typeof b.paymentRef === 'string' ? b.paymentRef : null,
        amountPaise: Number.isSafeInteger(b.amountPaise) ? b.amountPaise : null,
        currency: b.currency,
        accountId: null,
        occurredAtMs: b.ts,
        payloadSha256: sha256hex(rawBody),
      };
    },

    // the simulator has no remote state to ask
    async fetchOrderPayments(): Promise<VerifiedEvent[]> {
      return [];
    },
  };
}

