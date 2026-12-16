// The cart. Prices are shown from the server; checking out makes an order the server prices again on its own.

import { useState } from 'react';
import { api, isApiError, messageOf } from '../lib/api.ts';
import { setCart } from '../lib/cart.ts';
import { formatPaise, plural } from '../lib/format.ts';
import { Icon } from '../lib/icons.tsx';
import { Link, navigate } from '../lib/router.tsx';
import { sessionStore } from '../lib/session.ts';
import { toast } from '../lib/toast.tsx';
import type { BeginPaymentResult, CartView } from '../lib/types.ts';
import { useDocumentTitle, useLoad } from '../lib/use.ts';
import { usePayments } from './parts.tsx';
import { rememberCheckout } from './pending.ts';

const EMPTY: CartView = { items: [], totalPaise: 0, currency: 'INR' };

export default function Cart() {
  useDocumentTitle('Your cart');
  const session = sessionStore.use();
  const pay = usePayments();
  const hasSession = Boolean(session.user);
  const cart = useLoad(async (signal): Promise<CartView> => {
    if (!hasSession) return EMPTY;
    const c = await api.get<CartView>('/api/shop/cart', { signal });
    setCart(c);
    return c;
  }, [hasSession, session.user?.kind]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const items = cart.data?.items ?? [];
  const signedIn = session.user?.kind === 'user';
  const buyable = items.filter((i) => i.available);

  const remove = async (id: string) => {
    setBusy(id);
    setError('');
    try {
      const next = await api.del<CartView>(`/api/shop/cart/${encodeURIComponent(id)}`);
      setCart(next);
      cart.setData(next);
      toast.success('Removed');
    } catch (e) {
      toast.error(messageOf(e));
    }
    setBusy('');
  };

  const checkOut = async () => {
    setBusy('checkout');
    setError('');
    try {
      const r = await api.post<BeginPaymentResult>('/api/shop/orders');
      rememberCheckout(r.order.id, r.payment.checkout);
      navigate(`/checkout/${encodeURIComponent(r.order.id)}`);
    } catch (e) {
      setError(messageOf(e));
      if (isApiError(e) && e.status === 409) cart.reload();
      setBusy('');
    }
  };

  return (
    <div className="container page">
      <header className="page-head">
        <h1>Your cart</h1>
      </header>

      {cart.error ? (
        <div className="state" role="alert">
          <p>{cart.error}</p>
          <button type="button" className="btn btn-secondary" onClick={cart.reload}>
            Try again
          </button>
        </div>
      ) : cart.loading && !cart.data ? (
        <div className="state" role="status">
          <span className="spinner" aria-hidden="true" />
          <span>Loading your cart</span>
        </div>
      ) : items.length === 0 ? (
        <div className="state">
          <h2>Your cart is empty</h2>
          <p>Packs you add from the shop wait here until you check out.</p>
          <Link to="/shop" className="btn btn-primary">
            Browse the collections
          </Link>
        </div>
      ) : (
        <div className="cart-layout">
          <ul className="cart-list">
            {items.map((i) => (
              <li key={i.productId} className={`cart-row${i.available ? '' : ' is-unavailable'}`}>
                <span className="cart-thumb" aria-hidden="true">
                  {i.previewUrl ? <img src={i.previewUrl} alt="" width={72} height={72} loading="lazy" decoding="async" /> : <Icon name="gift" size={28} />}
                </span>
                <div className="cart-info">
                  <h2 className="cart-name">
                    <Link to={`/shop/${encodeURIComponent(i.productId)}`}>{i.name}</Link>
                  </h2>
                  {i.available ? null : <p className="small muted">You already own this, or it is no longer sold. It is not counted in the total. Remove it to continue.</p>}
                </div>
                <span className="price">{formatPaise(i.pricePaise)}</span>
                <button type="button" className="link-button" disabled={busy !== ''} onClick={() => remove(i.productId)} aria-label={`Remove ${i.name}`}>
                  Remove
                </button>
              </li>
            ))}
          </ul>

          <aside className="summary" aria-labelledby="summary-title">
            <h2 id="summary-title">Order summary</h2>
            <dl className="summary-lines">
              <div>
                <dt>{plural(buyable.length, 'pack')}</dt>
                <dd>{formatPaise(cart.data?.totalPaise ?? 0)}</dd>
              </div>
              <div className="summary-total">
                <dt>Total</dt>
                <dd>{formatPaise(cart.data?.totalPaise ?? 0)}</dd>
              </div>
            </dl>
            <p className="small muted">Prices are in Indian rupees. Packs are digital: nothing is posted, and they appear in your collections once the payment is confirmed.</p>
            {error ? (
              <p className="form-error" role="alert">
                {error}
              </p>
            ) : null}
            {!signedIn ? (
              <div className="account-gate">
                <p>Sign in or create an account to check out, so what you buy stays with you on any device. Your cart comes with you.</p>
                <div className="gate-actions">
                  <Link to="/register?next=/cart" className="btn btn-primary">
                    Create an account
                  </Link>
                  <Link to="/sign-in?next=/cart" className="btn btn-secondary">
                    Sign in
                  </Link>
                </div>
              </div>
            ) : (
              <button type="button" className="btn btn-primary btn-large btn-block" disabled={busy !== '' || buyable.length === 0 || !pay.canPurchase} onClick={checkOut}>
                {busy === 'checkout' ? 'Starting checkout' : 'Check out'}
              </button>
            )}
            {!pay.canPurchase ? <p className="small muted">Buying is not switched on for this site yet.</p> : null}
            {pay.simulated && signedIn ? <p className="small muted">Payments on this site are simulated. Nothing is charged.</p> : null}
          </aside>
        </div>
      )}
    </div>
  );
}
