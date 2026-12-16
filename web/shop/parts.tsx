// Pieces the shop pages share: putting a pack in the cart, the little pictures of what a pack holds, and the
// facts about whether buying is switched on.

import { useState } from 'react';
import { api, messageOf } from '../lib/api.ts';
import { cartStore, setCart } from '../lib/cart.ts';
import { formatPaise } from '../lib/format.ts';
import { Icon } from '../lib/icons.tsx';
import { Link } from '../lib/router.tsx';
import { sessionStore } from '../lib/session.ts';
import { toast } from '../lib/toast.tsx';
import type { CartView, Product, ProductContents, ProductsPayload } from '../lib/types.ts';
import { useLoad } from '../lib/use.ts';
import { inCartNow, mosaicPieces } from './labels.ts';

export { contentsLabel } from './labels.ts';

/** What the session says about payments. While it is still loading, buying is assumed to be on: the server has the last word. */
export function usePayments(): { canPurchase: boolean; simulated: boolean; provider: string } {
  const s = sessionStore.use();
  const p = s.payload?.capabilities.payments;
  return { canPurchase: p ? p.canPurchase : true, simulated: p ? p.simulator : false, provider: p ? p.provider : 'none' };
}

/** The shop's products, read again when the person's collections change (after a purchase, or signing in). */
export function useProducts() {
  const s = sessionStore.use();
  return useLoad((signal) => api.get<ProductsPayload>('/api/shop/products', { signal }), [s.user?.kind, s.user?.email, s.entitlements.join(',')]);
}

export async function addToCart(productId: string): Promise<boolean> {
  try {
    setCart(await api.post<CartView>('/api/shop/cart', { productId }));
    toast.success('Added to cart');
    return true;
  } catch (e) {
    toast.error(messageOf(e));
    return false;
  }
}

/** A row of small pictures that stands for a pack on its card. */
export function Mosaic({ product }: { product: Pick<Product, 'name' | 'previewUrl' | 'contents'> }) {
  const shown = mosaicPieces(product);
  if (shown.length === 0) {
    return (
      <span className="mosaic mosaic-none" aria-hidden="true">
        <Icon name="sparkle" size={40} />
      </span>
    );
  }
  return (
    <span className={`mosaic mosaic-${shown.length}`} aria-hidden="true">
      {shown.map((i) => (
        <span key={`${i.kind}-${i.id}`} className="mosaic-tile">
          <img src={i.previewUrl ?? ''} alt="" width={120} height={120} loading="lazy" decoding="async" />
        </span>
      ))}
    </span>
  );
}

/** Everything a pack holds, each piece with its name. */
export function Tiles({ contents, label }: { contents: ProductContents; label: string }) {
  return (
    <ul className="tiles" aria-label={label}>
      {contents.items.map((i) => (
        <li key={`${i.kind}-${i.id}`} className="tile">
          <span className="tile-art">{i.previewUrl ? <img src={i.previewUrl} alt="" width={120} height={120} loading="lazy" decoding="async" /> : <Icon name="sparkle" size={30} />}</span>
          <span className="tile-name">{i.name}</span>
        </li>
      ))}
    </ul>
  );
}

/** "Add to cart", then "In your cart" once it is there. Owned packs do not get a button. */
export function BuyButton({ product, enabled, onAdded, large = false }: { product: Product; enabled: boolean; onAdded: (id: string) => void; large?: boolean }) {
  const [busy, setBusy] = useState(false);
  const cart = cartStore.use();
  const size = large ? 'btn-large' : 'btn-small';
  if (inCartNow(cart, product)) {
    return (
      <Link to="/cart" className={`btn btn-secondary ${size}`}>
        <Icon name="bag" size={large ? 20 : 16} /> In your cart
      </Link>
    );
  }
  if (!enabled) {
    return (
      <button type="button" className={`btn btn-secondary ${size}`} disabled>
        Not on sale yet
      </button>
    );
  }
  return (
    <button
      type="button"
      className={`btn btn-primary ${size}`}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        if (await addToCart(product.id)) onAdded(product.id);
        setBusy(false);
      }}
    >
      <Icon name="bag" size={large ? 20 : 16} /> Add to cart
    </button>
  );
}

export const PriceLine = ({ product }: { product: Pick<Product, 'pricePaise' | 'state'> }) => (
  <span className="price">{product.state.owned ? 'In your collections' : formatPaise(product.pricePaise)}</span>
);
