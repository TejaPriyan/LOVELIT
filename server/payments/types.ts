// The payment provider contract. LOVELIT never talks to a gateway except through this interface,
// so a gateway can be replaced without touching orders, entitlements or the shop.
//
// Rules the whole payment layer follows:
//  * The browser can never prove a payment. A checkout "success" in the browser only makes the
//    server ask the provider; fulfilment happens when the server has a VERIFIED provider fact.
//  * A verified fact is either a webhook whose signature checks out against the RAW request body,
//    or the provider's own API answering a request that the server authenticated with its secret.
//  * Money amounts are integer paise. A fact is only accepted when order, amount, currency and
//    merchant all match what the server stored when it created the order.

export type EventType = 'payment.captured' | 'payment.failed' | 'refund.processed' | 'ignored';

export interface VerifiedEvent {
  provider: string;
  /** unique per provider event; the idempotency key */
  eventId: string;
  type: EventType;
  providerOrderRef: string | null;
  providerPaymentRef: string | null;
  amountPaise: number | null;
  currency: string | null;
  /** merchant/account identifier carried by the event, when the provider has one */
  accountId: string | null;
  occurredAtMs: number | null;
  /** hash of the exact bytes that were verified, kept for forensics (the payload itself is not stored) */
  payloadSha256: string;
}

export interface CreateOrderInput {
  orderId: string;
  receipt: string;
  amountPaise: number;
  currency: 'INR';
  description: string;
}

export interface ProviderOrder {
  providerOrderRef: string;
  /** non-secret values the browser needs to open the provider's checkout */
  checkout: Record<string, unknown>;
}

export interface PaymentProvider {
  readonly id: 'simulator' | 'razorpay';
  /** true when no real money can move (development only) */
  readonly simulated: boolean;
  createOrder(input: CreateOrderInput): Promise<ProviderOrder>;
  /** Returns a verified event, or null when the signature or body does not check out. Never throws for hostile input. */
  verifyWebhook(rawBody: Buffer, headers: Record<string, string | undefined>): VerifiedEvent | null;
  /** Asks the provider (server to server) what happened to an order. */
  fetchOrderPayments(providerOrderRef: string): Promise<VerifiedEvent[]>;
}

export class ProviderError extends Error {
  status: number | null;
  constructor(message: string, status: number | null = null) {
    super(message);
    this.status = status;
  }
}
