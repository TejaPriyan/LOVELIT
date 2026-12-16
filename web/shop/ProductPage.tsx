// One pack: what is inside, what it costs, and what you may do with it.

import { api } from '../lib/api.ts';
import { formatPaise } from '../lib/format.ts';
import { Icon } from '../lib/icons.tsx';
import { Link } from '../lib/router.tsx';
import { sessionStore } from '../lib/session.ts';
import type { Product } from '../lib/types.ts';
import { useDocumentTitle, useLoad } from '../lib/use.ts';
import { BuyButton, Tiles, contentsLabel, usePayments } from './parts.tsx';

export default function ProductPage({ id }: { id: string }) {
  const s = sessionStore.use();
  const pay = usePayments();
  const item = useLoad((signal) => api.get<Product>(`/api/shop/products/${encodeURIComponent(id)}`, { signal }), [id, s.user?.kind, s.user?.email, s.entitlements.join(',')]);
  const p = item.data;
  useDocumentTitle(p ? p.name : 'Collection');

  if (item.error && !p) {
    return (
      <div className="container page">
        <div className="state" role="alert">
          <h1>This pack is not here</h1>
          <p>{item.error}</p>
          <Link to="/shop" className="btn btn-primary">
            Back to the collections
          </Link>
        </div>
      </div>
    );
  }
  if (!p) {
    return (
      <div className="container page">
        <div className="state" role="status">
          <span className="spinner" aria-hidden="true" />
          <span>Loading</span>
        </div>
      </div>
    );
  }
  const more = p.contents.total - p.contents.items.length;
  return (
    <div className="container page">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/shop">Collections</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{p.name}</span>
      </nav>
      <div className="detail">
        <section className="product-gallery" aria-labelledby="inside-title">
          <h2 id="inside-title" className="gallery-title">
            What is inside
          </h2>
          <Tiles contents={p.contents} label={`What is inside ${p.name}`} />
          {more > 0 ? <p className="small muted">And {more} more.</p> : null}
        </section>

        <div className="detail-info">
          <h1>{p.name}</h1>
          <p className="lede">{p.blurb}</p>
          <ul className="facts">
            <li>
              <Icon name="layers" size={18} /> {contentsLabel(p)}
            </li>
            <li>
              <Icon name="gift" size={18} /> One payment, yours to keep
            </li>
          </ul>

          {p.state.owned ? (
            <div className="owned">
              <p>
                <Icon name="check" size={18} /> You own this pack. It is ready to use in the studio.
              </p>
              <div className="detail-actions">
                <Link to="/library" className="btn btn-secondary">
                  Open my collections
                </Link>
                <Link to="/create" className="btn btn-primary">
                  Make a wish with it
                </Link>
              </div>
            </div>
          ) : (
            <>
              <p className="price price-large">{formatPaise(p.pricePaise)}</p>
              {p.state.partlyOwned ? <p className="notice">You already own part of this pack. The price stays the same, and the rest is added to your collections.</p> : null}
              <div className="detail-actions">
                <BuyButton product={p} enabled={pay.canPurchase} large onAdded={() => item.setData((d) => (d ? { ...d, state: { ...d.state, inCart: true } } : d))} />
                {!pay.canPurchase ? <p className="small muted">Buying is not switched on for this site yet.</p> : null}
                <p className="small muted">Your collections are updated as soon as the payment is confirmed.</p>
              </div>
            </>
          )}

          <details className="license">
            <summary>Licence</summary>
            <p>{p.license}</p>
          </details>
        </div>
      </div>
    </div>
  );
}
