// "Orders": everything the person has tried to buy, with a receipt for what was paid.

import { api } from '../lib/api.ts';
import { formatDateTime, formatPaise } from '../lib/format.ts';
import { Icon } from '../lib/icons.tsx';
import { Link } from '../lib/router.tsx';
import { sessionStore } from '../lib/session.ts';
import type { OrderView } from '../lib/types.ts';
import { useDocumentTitle, useLoad } from '../lib/use.ts';

const STATUS: Record<OrderView['status'], { label: string; tone: string }> = {
  created: { label: 'Not paid yet', tone: 'badge-warn' },
  pending: { label: 'Waiting for confirmation', tone: 'badge-warn' },
  paid: { label: 'Paid', tone: 'badge-success' },
  failed: { label: 'Payment failed', tone: 'badge-danger' },
  cancelled: { label: 'Cancelled', tone: 'badge-quiet' },
  refunded: { label: 'Refunded', tone: 'badge-quiet' },
};

export default function Orders() {
  useDocumentTitle('Orders');
  const session = sessionStore.use();
  const hasSession = Boolean(session.user);
  const list = useLoad(async (signal): Promise<{ orders: OrderView[] }> => (hasSession ? api.get<{ orders: OrderView[] }>('/api/shop/orders', { signal }) : { orders: [] }), [hasSession, session.user?.email]);
  const orders = list.data?.orders ?? [];

  return (
    <div className="container page">
      <header className="page-head">
        <h1>Orders</h1>
        <p className="lede">What you have bought, and a receipt for each paid order.</p>
      </header>
      {list.error ? (
        <div className="state" role="alert">
          <p>{list.error}</p>
          <button type="button" className="btn btn-secondary" onClick={list.reload}>
            Try again
          </button>
        </div>
      ) : (list.loading && !list.data) || session.status === 'loading' ? (
        <div className="state" role="status">
          <span className="spinner" aria-hidden="true" />
          <span>Loading your orders</span>
        </div>
      ) : orders.length === 0 ? (
        <div className="state">
          <h2>No orders yet</h2>
          <p>When you buy a pack, the order and its receipt appear here.</p>
          <Link to="/shop" className="btn btn-primary">
            Browse the collections
          </Link>
        </div>
      ) : (
        <ul className="order-list">
          {orders.map((o) => {
            const st = STATUS[o.status] ?? { label: o.status, tone: 'badge-quiet' };
            const payable = o.status === 'created' || o.status === 'pending' || o.status === 'failed';
            return (
              <li key={o.id} className="order">
                <div className="order-head">
                  <h2 className="order-title">
                    <Link to={`/checkout/${encodeURIComponent(o.id)}`}>{formatDateTime(o.paidAt ?? o.createdAt)}</Link>
                  </h2>
                  <span className={`badge ${st.tone}`}>{st.label}</span>
                  {o.simulated ? <span className="badge badge-quiet">Simulated</span> : null}
                </div>
                <ul className="order-items">
                  {o.items.map((i) => (
                    <li key={i.productId}>
                      <span>{i.name}</span>
                      <span className="price">{formatPaise(i.pricePaise)}</span>
                    </li>
                  ))}
                </ul>
                <div className="order-foot">
                  <span className="price">Total {formatPaise(o.totalPaise)}</span>
                  <span className="order-actions">
                    {o.receiptNo ? <span className="small muted">Receipt {o.receiptNo}</span> : null}
                    {o.status === 'paid' || o.status === 'refunded' ? (
                      <a className="btn btn-quiet btn-small" href={`/api/shop/orders/${encodeURIComponent(o.id)}/receipt`} target="_blank" rel="noopener">
                        <Icon name="receipt" size={16} /> Open receipt
                      </a>
                    ) : null}
                    {payable ? (
                      <Link to={`/checkout/${encodeURIComponent(o.id)}`} className="btn btn-secondary btn-small">
                        Continue to payment
                      </Link>
                    ) : null}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
