// The shopping cart, shared by the header (its count) and the shop pages.

import { api } from './api.ts';
import { createStore } from './store.ts';
import type { CartView } from './types.ts';

export const cartStore = createStore<CartView | null>(null);

// Reads and changes of the cart can be on their way at the same time: the first thing a new visitor does is often
// to add a pack, which starts their session, which makes the header read the cart while the add is still being
// answered. Every change made by this page bumps the counter, and a read that began before the change is not
// allowed to replace it with what the cart looked like a moment earlier.
let changes = 0;

/** Read the cart from the server. Quietly does nothing if it cannot: the header then shows no count. */
export async function loadCart(): Promise<void> {
  const startedAt = changes;
  try {
    const cart = await api.get<CartView>('/api/shop/cart');
    if (changes === startedAt) cartStore.set(cart);
  } catch {
    // no count to show
  }
}

export const setCart = (cart: CartView | null): void => {
  changes++;
  cartStore.set(cart);
};
export const cartCount = (cart: CartView | null): number => cart?.items.length ?? 0;
