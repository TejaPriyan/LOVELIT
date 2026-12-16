// The shop: premium packs of flowers, envelopes, animation styles and templates. Everything in the studio's
// free collection stays free; these only add to it.

import { formatPaise } from '../lib/format.ts';
import { Link } from '../lib/router.tsx';
import { sessionStore } from '../lib/session.ts';
import { useDocumentTitle } from '../lib/use.ts';
import { BuyButton, Mosaic, PriceLine, contentsLabel, usePayments, useProducts } from './parts.tsx';

export default function Shop() {
  useDocumentTitle('Collections');
  const session = sessionStore.use();
  const allFree = Boolean(session.payload?.capabilities.allFree);
  const list = useProducts();
  const pay = usePayments();
  const products = list.data?.products ?? [];

  if (allFree) {
    return (
      <div className="container page">
        <header className="page-head">
          <h1>Everything is free</h1>
          <p className="lede">Every illustration, envelope, animation pack and template in LOVELIT is unlocked for everyone with no payment needed.</p>
        </header>
        <div className="state">
          <h2>All 115 illustrations and all templates are ready to use</h2>
          <p>Start with Quick make to auto-design a gift in seconds, or open the studio for full creative control.</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', justifyContent: 'center' }}>
            <Link to="/quick" className="btn btn-primary btn-large">
              Quick make a wish
            </Link>
            <Link to="/templates" className="btn btn-secondary btn-large">
              Browse all templates
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container page">
      <header className="page-head">
        <h1>Collections</h1>
        <p className="lede">The studio&rsquo;s free pieces stay free. These packs add more flowers, envelopes, animation styles and templates, and they are yours to use in every wish you make.</p>
      </header>

      {pay.simulated ? (
        <p className="notice" role="note">
          Payments on this site are simulated. Nothing you buy here costs money, and there is no card or UPI step.
        </p>
      ) : null}
      {!pay.canPurchase ? (
        <p className="notice" role="note">
          Buying is not switched on for this site yet. You can look at every pack, and everything free keeps working.
        </p>
      ) : null}

      {list.error ? (
        <div className="state" role="alert">
          <p>{list.error}</p>
          <button type="button" className="btn btn-secondary" onClick={list.reload}>
            Try again
          </button>
        </div>
      ) : list.loading && !list.data ? (
        <div className="state" role="status">
          <span className="spinner" aria-hidden="true" />
          <span>Loading the collections</span>
        </div>
      ) : products.length === 0 ? (
        <div className="state">
          <h2>No packs are on sale right now</h2>
          <p>Everything in the free studio is still there to use.</p>
          <Link to="/templates" className="btn btn-primary">
            Browse free templates
          </Link>
        </div>
      ) : (
        <ul className="product-grid">
          {products.map((p) => (
            <li key={p.id} className="product">
              <Link to={`/shop/${encodeURIComponent(p.id)}`} className="product-window" aria-label={`${p.name}, see what is inside`}>
                <Mosaic product={p} />
              </Link>
              <div className="product-body">
                <h2 className="product-name">
                  <Link to={`/shop/${encodeURIComponent(p.id)}`}>{p.name}</Link>
                </h2>
                <p className="product-blurb">{p.blurb}</p>
                <p className="product-count">{contentsLabel(p)}</p>
                <div className="product-foot">
                  <PriceLine product={p} />
                  {p.state.owned ? (
                    <Link to="/library" className="btn btn-secondary btn-small">
                      Open collection
                    </Link>
                  ) : (
                    <BuyButton
                      product={p}
                      enabled={pay.canPurchase}
                      onAdded={(id) => list.setData((d) => (d ? { ...d, products: d.products.map((x) => (x.id === id ? { ...x, state: { ...x.state, inCart: true } } : x)) } : d))}
                    />
                  )}
                </div>
                {p.state.partlyOwned ? <p className="small muted">You already own part of this. The price stays {formatPaise(p.pricePaise)}.</p> : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
