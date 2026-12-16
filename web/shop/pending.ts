// The payment window's details for an order that was just made, kept in memory only so the checkout page
// can use them straight away. After a reload they are asked for again, which starts a fresh payment attempt.

const pending = new Map<string, Record<string, unknown> | null>();

export function rememberCheckout(orderId: string, checkout: Record<string, unknown> | null): void {
  pending.set(orderId, checkout);
}

/** Takes the details out: each set of them opens one payment window. */
export function takeCheckout(orderId: string): Record<string, unknown> | null | undefined {
  const c = pending.get(orderId);
  pending.delete(orderId);
  return c;
}
