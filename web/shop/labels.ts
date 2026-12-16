// The short words and picks the shop pages use to describe a pack.

import type { CartView, Product, ProductContents } from '../lib/types.ts';

/** "8 illustrations", "4 templates", "5 animation styles" */
export function contentsLabel(p: Pick<Product, 'collections' | 'contents'>): string {
  const kinds = new Set(p.collections.map((c) => c.kind));
  const n = p.contents.total;
  if (kinds.size === 1) {
    const kind = [...kinds][0];
    if (kind === 'templates') return `${n} ${n === 1 ? 'template' : 'templates'}`;
    if (kind === 'animations') return `${n} animation ${n === 1 ? 'style' : 'styles'}`;
    return `${n} ${n === 1 ? 'illustration' : 'illustrations'}`;
  }
  return `${n} ${n === 1 ? 'piece' : 'pieces'}`;
}

type Piece = ProductContents['items'][number];

/**
 * The pieces to draw on a pack's card: up to four that have a picture, spread through the pack so a bundle
 * shows more than its first collection. A pack with no picture of its own pieces falls back to its cover.
 */
export function mosaicPieces(product: Pick<Product, 'name' | 'previewUrl' | 'contents'>): Piece[] {
  const pictured = product.contents.items.filter((i) => i.previewUrl);
  const shown = pictured.length <= 4 ? [...pictured] : [0, 1, 2, 3].map((k) => pictured[Math.floor((k * pictured.length) / 4)]!);
  if (shown.length === 0 && product.previewUrl) shown.push({ id: 'preview', name: product.name, kind: 'illustration', previewUrl: product.previewUrl });
  return shown;
}

/**
 * Is this pack in the cart right now? The cart the page holds is the newer truth once it has been read: the pack's
 * own record was fetched when the page opened and says "in your cart" or not as of then. Until the cart has been
 * read, the pack's record is all there is.
 */
export function inCartNow(cart: CartView | null, product: Pick<Product, 'id' | 'state'>): boolean {
  return cart ? cart.items.some((i) => i.productId === product.id) : product.state.inCart;
}
