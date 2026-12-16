// The shop as the administrator sees it: what is on sale and at what price, who ordered what, who has been
// given access to a pack, and what the payment provider has told the server.

import { useState } from 'react';
import { COLLECTIONS } from '../../shared/collections.ts';
import { api, messageOf } from '../lib/api.ts';
import { Modal } from '../lib/dialog.tsx';
import { formatDateTime, formatPaise } from '../lib/format.ts';
import { toast } from '../lib/toast.tsx';
import { useLoad } from '../lib/use.ts';
import { Failed, Loading } from './parts.tsx';
import type { AdminOrder, AdminProduct, PaymentEventRow } from './types.ts';

const ORDER_STATUS: Record<string, { label: string; tone: string }> = {
  created: { label: 'Not paid yet', tone: 'badge-warn' },
  pending: { label: 'Waiting for payment', tone: 'badge-warn' },
  paid: { label: 'Paid', tone: 'badge-success' },
  failed: { label: 'Failed', tone: 'badge-danger' },
  cancelled: { label: 'Cancelled', tone: 'badge-quiet' },
  refunded: { label: 'Refunded', tone: 'badge-quiet' },
};

export default function ShopAdmin() {
  return (
    <div className="admin-shop">
      <Products />
      <Orders />
      <Access />
      <Events />
    </div>
  );
}

// ---- products ----------------------------------------------------------------------------------------------------------------

function Products() {
  const list = useLoad((signal) => api.get<{ products: AdminProduct[] }>('/api/admin/products', { signal }), []);
  const [editing, setEditing] = useState<AdminProduct | null>(null);
  const [rupees, setRupees] = useState('');
  const [name, setName] = useState('');
  const [blurb, setBlurb] = useState('');
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const open = (p: AdminProduct) => {
    setEditing(p);
    setRupees((p.pricePaise / 100).toFixed(2));
    setName(p.name);
    setBlurb(p.blurb);
    setActive(p.active);
    setError('');
  };
  const close = () => setEditing(null);

  const save = async (e: { preventDefault(): void }) => {
    e.preventDefault();
    if (!editing) return;
    const value = Number(rupees);
    if (!Number.isFinite(value) || value < 0) {
      setError('Enter the price in rupees, for example 49 or 49.50.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.patch(`/api/admin/products/${encodeURIComponent(editing.id)}`, { pricePaise: Math.round(value * 100), name: name.trim(), blurb: blurb.trim(), active });
      toast.success('Saved');
      close();
      list.reload();
    } catch (err) {
      setError(messageOf(err));
    }
    setBusy(false);
  };

  return (
    <section className="admin-block" aria-labelledby="adm-products">
      <h2 id="adm-products">Packs on sale</h2>
      {list.error && !list.data ? (
        <Failed message={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Loading what="the packs" />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">Packs, in the order the shop shows them</caption>
            <thead>
              <tr>
                <th scope="col">Pack</th>
                <th scope="col" className="num">
                  Price
                </th>
                <th scope="col" className="num">
                  Owners
                </th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className="sr-only">Action</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.data.products.map((p) => (
                <tr key={p.id}>
                  <td>{p.name}</td>
                  <td className="num">{formatPaise(p.pricePaise)}</td>
                  <td className="num">{p.owners}</td>
                  <td>{p.active ? <span className="badge badge-success">On sale</span> : <span className="badge badge-quiet">Hidden</span>}</td>
                  <td>
                    <button type="button" className="btn btn-quiet btn-small" onClick={() => open(p)}>
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="small muted">A new price applies to new orders only. The server prices every order itself, so the price a browser sends never matters.</p>

      <Modal
        open={editing !== null}
        onClose={close}
        title={editing ? `Edit ${editing.name}` : 'Edit pack'}
        size="md"
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={close} disabled={busy}>
              Cancel
            </button>
            <button type="submit" form="product-form" className="btn btn-primary" disabled={busy}>
              {busy ? 'Saving' : 'Save'}
            </button>
          </>
        }
      >
        <form id="product-form" className="form-stack" onSubmit={save}>
          <div className="field">
            <label className="field-label" htmlFor="pr-name">
              Name
            </label>
            <input id="pr-name" className="input" type="text" maxLength={80} required value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="pr-blurb">
              Description
            </label>
            <textarea id="pr-blurb" className="textarea" maxLength={400} required value={blurb} onChange={(e) => setBlurb(e.target.value)} />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="pr-price">
              Price in rupees
            </label>
            <input id="pr-price" className="input" type="number" min={0} max={1000000} step="0.01" inputMode="decimal" required value={rupees} onChange={(e) => setRupees(e.target.value)} />
            <span className="field-hint">Whole rupees or paise, for example 49 or 49.50.</span>
          </div>
          <label className="check">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            <span>On sale in the shop</span>
          </label>
          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}
        </form>
      </Modal>
    </section>
  );
}

// ---- orders ------------------------------------------------------------------------------------------------------------------

function Orders() {
  const [status, setStatus] = useState('');
  const list = useLoad((signal) => api.get<{ orders: AdminOrder[] }>(`/api/admin/orders?limit=100${status ? `&status=${status}` : ''}`, { signal }), [status]);
  return (
    <section className="admin-block" aria-labelledby="adm-orders">
      <h2 id="adm-orders">Orders</h2>
      <div className="admin-filter">
        <label className="field-label" htmlFor="adm-order-status">
          Show
        </label>
        <select id="adm-order-status" className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All orders</option>
          {Object.entries(ORDER_STATUS).map(([id, s]) => (
            <option key={id} value={id}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      {list.error && !list.data ? (
        <Failed message={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Loading what="orders" />
      ) : list.data.orders.length === 0 ? (
        <div className="state">
          <p>No orders match.</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">Orders, newest first</caption>
            <thead>
              <tr>
                <th scope="col">Order</th>
                <th scope="col">Customer</th>
                <th scope="col">Status</th>
                <th scope="col" className="num">
                  Packs
                </th>
                <th scope="col" className="num">
                  Total
                </th>
                <th scope="col">Placed</th>
                <th scope="col">Receipt</th>
              </tr>
            </thead>
            <tbody>
              {list.data.orders.map((o) => {
                const st = ORDER_STATUS[o.status] ?? { label: o.status, tone: 'badge-quiet' };
                return (
                  <tr key={o.id}>
                    <td className="mono small">{o.id}</td>
                    <td>{o.email ?? <span className="muted">Guest</span>}</td>
                    <td>
                      <span className={`badge ${st.tone}`}>{st.label}</span> {o.simulated ? <span className="badge badge-quiet">Simulated</span> : null}
                    </td>
                    <td className="num">{o.items}</td>
                    <td className="num">{formatPaise(o.totalPaise)}</td>
                    <td className="nowrap">{formatDateTime(o.createdAt)}</td>
                    <td className="mono small">{o.receiptNo ?? ''}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// ---- access ------------------------------------------------------------------------------------------------------------------

function Access() {
  const [email, setEmail] = useState('');
  const [collection, setCollection] = useState(COLLECTIONS[0]?.id ?? '');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const run = async (kind: 'grant' | 'revoke') => {
    setBusy(kind);
    setError('');
    try {
      const r = await api.post<{ added?: boolean; removed?: number }>(kind === 'grant' ? '/api/admin/entitlements' : '/api/admin/entitlements/revoke', { email, collectionId: collection });
      if (kind === 'grant') toast.success(r.added ? 'Access given' : 'They already had it');
      else toast.success(r.removed ? 'Access removed' : 'They did not have it');
    } catch (e) {
      setError(messageOf(e));
    }
    setBusy('');
  };

  return (
    <section className="admin-block" aria-labelledby="adm-access">
      <h2 id="adm-access">Give or remove access</h2>
      <p className="small muted">Gives an account a collection without a purchase, for a gift or to put right a problem, or takes one away. It is logged either way.</p>
      <form
        className="admin-access"
        onSubmit={(e) => {
          e.preventDefault();
          void run('grant');
        }}
      >
        <div className="field">
          <label className="field-label" htmlFor="ac-email">
            Account email
          </label>
          <input id="ac-email" className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="ac-collection">
            Collection
          </label>
          <select id="ac-collection" className="select" value={collection} onChange={(e) => setCollection(e.target.value)}>
            {COLLECTIONS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="admin-access-actions">
          <button type="submit" className="btn btn-primary" disabled={busy !== '' || !email}>
            {busy === 'grant' ? 'Giving access' : 'Give access'}
          </button>
          <button type="button" className="btn btn-secondary" disabled={busy !== '' || !email} onClick={() => void run('revoke')}>
            {busy === 'revoke' ? 'Removing access' : 'Remove access'}
          </button>
        </div>
      </form>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}

// ---- payment events ----------------------------------------------------------------------------------------------------------

function Events() {
  const list = useLoad((signal) => api.get<{ events: PaymentEventRow[] }>('/api/admin/payment-events?limit=50', { signal }), []);
  return (
    <section className="admin-block" aria-labelledby="adm-events">
      <h2 id="adm-events">Payment messages</h2>
      <p className="small muted">What the payment provider has told the server, newest first. Each message is checked and recorded once; a repeat is noted and does nothing.</p>
      {list.error && !list.data ? (
        <Failed message={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Loading what="payment messages" />
      ) : list.data.events.length === 0 ? (
        <div className="state">
          <p>No payment messages have arrived yet.</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">Payment messages</caption>
            <thead>
              <tr>
                <th scope="col">Received</th>
                <th scope="col">Provider</th>
                <th scope="col">Message</th>
                <th scope="col">What the server did</th>
              </tr>
            </thead>
            <tbody>
              {list.data.events.map((e) => (
                <tr key={e.id}>
                  <td className="nowrap">{formatDateTime(e.receivedAt)}</td>
                  <td>{e.provider}</td>
                  <td className="mono small">{e.type}</td>
                  <td>{e.outcome}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
