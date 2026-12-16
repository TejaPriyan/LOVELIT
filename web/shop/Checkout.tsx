// Paying for an order. The page never decides that money arrived: when the payment window says it is done,
// the page asks the server, and the server asks the payment provider. Only what the server reports is shown as paid.

import { useEffect, useRef, useState } from 'react';
import { api, isApiError, messageOf } from '../lib/api.ts';
import { loadCart } from '../lib/cart.ts';
import { resetLocked } from '../lib/catalog.ts';
import { confirmAction } from '../lib/dialog.tsx';
import { formatDateTime, formatPaise } from '../lib/format.ts';
import { Icon } from '../lib/icons.tsx';
import { Link } from '../lib/router.tsx';
import { refreshSession, sessionStore } from '../lib/session.ts';
import { toast } from '../lib/toast.tsx';
import type { BeginPaymentResult, OrderView } from '../lib/types.ts';
import { useDocumentTitle, useInterval, useLoad } from '../lib/use.ts';
import { usePayments } from './parts.tsx';
import { takeCheckout } from './pending.ts';
import { openRazorpay } from './razorpay.ts';

/** how many times the page asks again while it waits for the provider (3 seconds apart) */
const MAX_CHECKS = 40;

export default function Checkout({ id }: { id: string }) {
  useDocumentTitle('Checkout');
  const session = sessionStore.use();
  const pay = usePayments();
  const order = useLoad((signal) => api.get<OrderView>(`/api/shop/orders/${encodeURIComponent(id)}`, { signal }), [id, session.user?.email]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [exhausted, setExhausted] = useState(false);
  const checks = useRef(0);
  const o = order.data;
  const announced = useRef(false);

  // a purchase changes what the person may use, so the rest of the site is told once
  useEffect(() => {
    if (o?.status === 'paid' && !announced.current) {
      announced.current = true;
      setWaiting(false);
      resetLocked();
      void refreshSession().catch(() => {});
      void loadCart();
    }
  }, [o?.status]);

  const confirm = async (manual = false): Promise<void> => {
    if (manual) {
      checks.current = 0;
      setExhausted(false);
    }
    checks.current += 1;
    try {
      const r = await api.post<{ checked: boolean; order: OrderView }>(`/api/shop/orders/${encodeURIComponent(id)}/confirm`);
      order.setData(r.order);
      if (r.order.status !== 'pending' && r.order.status !== 'created') setWaiting(false);
    } catch (e) {
      setError(messageOf(e));
    }
    if (checks.current >= MAX_CHECKS) {
      setWaiting(false);
      setExhausted(true);
    }
  };
  // ask while the payment window has reported success, or while a Razorpay payment for this order is under way
  useInterval(() => void confirm(), (waiting || (pay.provider === 'razorpay' && o?.status === 'pending')) && !exhausted ? 3000 : null);

  const startRazorpay = async () => {
    setBusy('window');
    setError('');
    checks.current = 0;
    setExhausted(false);
    try {
      let checkout = takeCheckout(id);
      if (!checkout) {
        const r = await api.post<BeginPaymentResult>(`/api/shop/orders/${encodeURIComponent(id)}/pay`);
        order.setData(r.order);
        checkout = r.payment.checkout;
      }
      if (!checkout) throw new Error('no checkout');
      await openRazorpay(checkout, {
        onCompleted: () => {
          setWaiting(true);
          void confirm();
        },
        onDismissed: () => void confirm(),
      });
    } catch (e) {
      setError(isApiError(e) ? e.message : 'The payment window could not be opened. Check your connection and try again.');
    }
    setBusy('');
  };

  const simulate = async (outcome: 'success' | 'failure') => {
    setBusy(`sim-${outcome}`);
    setError('');
    try {
      // after a failed attempt the order needs a new attempt before anything else can happen to it
      if (o?.status === 'failed') await api.post<BeginPaymentResult>(`/api/shop/orders/${encodeURIComponent(id)}/pay`);
      const r = await api.post<{ result: { outcome: string; granted: boolean }; order: OrderView }>(`/api/shop/orders/${encodeURIComponent(id)}/simulate`, { outcome });
      order.setData(r.order);
    } catch (e) {
      setError(messageOf(e));
    }
    setBusy('');
  };

  const cancel = async () => {
    const ok = await confirmAction({ title: 'Cancel this order?', message: 'Nothing has been charged for it. Your cart is not changed, so you can check out again later.', confirmLabel: 'Cancel order', cancelLabel: 'Keep it', tone: 'danger' });
    if (!ok) return;
    setBusy('cancel');
    try {
      order.setData(await api.post<OrderView>(`/api/shop/orders/${encodeURIComponent(id)}/cancel`));
      toast.success('Order cancelled');
    } catch (e) {
      setError(messageOf(e));
    }
    setBusy('');
  };

  if (order.error && !o) {
    return (
      <div className="container page">
        <div className="state" role="alert">
          <h1>This order is not here</h1>
          <p>{order.error}</p>
          <Link to="/orders" className="btn btn-primary">
            See your orders
          </Link>
        </div>
      </div>
    );
  }
  if (!o) {
    return (
      <div className="container page">
        <div className="state" role="status">
          <span className="spinner" aria-hidden="true" />
          <span>Loading your order</span>
        </div>
      </div>
    );
  }

  const open = o.status === 'created' || o.status === 'pending' || o.status === 'failed';
  const simulatedOrder = o.simulated || pay.simulated;

  return (
    <div className="container page">
      <header className="page-head">
        <h1>Checkout</h1>
        <p className="muted small">Order {o.id}</p>
      </header>

      <div className="cart-layout">
        <div className="checkout-main">
          {o.status === 'paid' ? (
            <section className="outcome outcome-paid" aria-labelledby="outcome-title" role="status">
              <h2 id="outcome-title">
                <Icon name="check" size={24} /> Payment received
              </h2>
              <p>
                {o.simulated ? 'This was a simulated payment, so no money moved. ' : ''}
                Your collections are ready to use in the studio.
                {o.paidAt ? ` Paid ${formatDateTime(o.paidAt)}.` : ''}
              </p>
              <div className="pay-actions">
                <Link to="/library" className="btn btn-primary">
                  Open my collections
                </Link>
                <Link to="/create" className="btn btn-secondary">
                  Make a wish
                </Link>
                <a className="btn btn-quiet" href={`/api/shop/orders/${encodeURIComponent(o.id)}/receipt`} target="_blank" rel="noopener">
                  <Icon name="receipt" size={18} /> Open receipt
                </a>
              </div>
            </section>
          ) : null}

          {o.status === 'cancelled' ? (
            <section className="outcome" role="status">
              <h2>This order was cancelled</h2>
              <p>Nothing was charged. Packs you wanted are still in your cart if you want to check out again.</p>
              <Link to="/cart" className="btn btn-primary">
                Go to your cart
              </Link>
            </section>
          ) : null}

          {o.status === 'refunded' ? (
            <section className="outcome" role="status">
              <h2>This order was refunded</h2>
              <p>The payment was returned, and the packs are no longer in your collections.</p>
              <Link to="/shop" className="btn btn-primary">
                Browse the collections
              </Link>
            </section>
          ) : null}

          {open && o.status === 'failed' ? (
            <p className="form-error" role="alert">
              The payment did not go through. You can try again below.
            </p>
          ) : null}

          {open && waiting ? (
            <section className="outcome" role="status">
              <h2>
                <span className="spinner" aria-hidden="true" /> Waiting for confirmation
              </h2>
              <p>{exhausted ? 'The payment provider still has not confirmed this payment. ' : 'The payment provider has not confirmed this payment yet. This usually takes under a minute. '}You can leave this page; your collections are updated as soon as it is confirmed.</p>
              <button type="button" className="btn btn-secondary" disabled={busy !== ''} onClick={() => void confirm(true)}>
                Check again
              </button>
            </section>
          ) : null}

          {open && !waiting ? (
            pay.provider === 'simulator' ? (
              <section className="sim-panel" aria-labelledby="sim-title">
                <p className="sim-flag">
                  <Icon name="warning" size={16} /> Simulated payment
                </p>
                <h2 id="sim-title">Payment simulator</h2>
                <p>This site is running with a stand-in for a payment provider, for testing. No money is charged and no card or UPI details are asked for. Choose what should happen to this order.</p>
                <div className="pay-actions">
                  <button type="button" className="btn btn-primary" disabled={busy !== ''} onClick={() => void simulate('success')}>
                    {busy === 'sim-success' ? 'Working' : 'Simulate a successful payment'}
                  </button>
                  <button type="button" className="btn btn-secondary" disabled={busy !== ''} onClick={() => void simulate('failure')}>
                    {busy === 'sim-failure' ? 'Working' : 'Simulate a failed payment'}
                  </button>
                </div>
              </section>
            ) : pay.provider === 'razorpay' ? (
              <section className="pay-panel" aria-labelledby="pay-title">
                <h2 id="pay-title">Pay with Razorpay</h2>
                <p>A payment window from Razorpay opens on top of this page. LOVELIT never sees your card number, UPI PIN or OTP. Your collections are added once Razorpay confirms the payment to our server.</p>
                <button type="button" className="btn btn-primary btn-large" disabled={busy !== '' || !pay.canPurchase} onClick={() => void startRazorpay()}>
                  {busy === 'window' ? 'Opening the payment window' : `Pay ${formatPaise(o.totalPaise)}`}
                </button>
                {o.status === 'pending' ? <p className="small muted">A payment for this order has been started. If you already paid, this page updates when Razorpay confirms it.</p> : null}
              </section>
            ) : (
              <section className="outcome" role="status">
                <h2>Payments are not switched on</h2>
                <p>This site has no payment provider set up yet, so this order cannot be paid. Nothing was charged.</p>
                <Link to="/shop" className="btn btn-secondary">
                  Back to the collections
                </Link>
              </section>
            )
          ) : null}

          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}
          {open ? (
            <p>
              <button type="button" className="link-button" disabled={busy !== ''} onClick={() => void cancel()}>
                Cancel this order
              </button>
            </p>
          ) : null}
        </div>

        <aside className="summary" aria-labelledby="order-title">
          <h2 id="order-title">Your order</h2>
          {simulatedOrder ? <p className="sim-flag sim-flag-inline">Simulated, no money moves</p> : null}
          <ul className="summary-items">
            {o.items.map((i) => (
              <li key={i.productId}>
                <span>{i.name}</span>
                <span className="price">{formatPaise(i.pricePaise)}</span>
              </li>
            ))}
          </ul>
          <dl className="summary-lines">
            <div className="summary-total">
              <dt>Total</dt>
              <dd>{formatPaise(o.totalPaise)}</dd>
            </div>
          </dl>
        </aside>
      </div>
    </div>
  );
}
