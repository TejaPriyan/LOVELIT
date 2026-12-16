// "My collections": the packs this person owns, what is in each, and downloads of the illustrations.

import { api } from '../lib/api.ts';
import { formatDate } from '../lib/format.ts';
import { Icon } from '../lib/icons.tsx';
import { Link } from '../lib/router.tsx';
import { sessionStore } from '../lib/session.ts';
import type { LibraryCollection } from '../lib/types.ts';
import { useDocumentTitle, useLoad } from '../lib/use.ts';

const SOURCE: Record<string, string> = { purchase: 'Bought', simulated: 'Simulated purchase', admin: 'Added by the shop owner' };

export default function Library() {
  useDocumentTitle('My collections');
  const session = sessionStore.use();
  const hasSession = Boolean(session.user);
  const list = useLoad(async (signal): Promise<{ collections: LibraryCollection[] }> => (hasSession ? api.get<{ collections: LibraryCollection[] }>('/api/library', { signal }) : { collections: [] }), [hasSession, session.user?.email]);
  const collections = list.data?.collections ?? [];

  return (
    <div className="container page">
      <header className="page-head">
        <h1>My collections</h1>
        <p className="lede">The packs you own. They appear in the studio&rsquo;s panels next to the free pieces, and in every wish you make.</p>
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
          <span>Loading your collections</span>
        </div>
      ) : collections.length === 0 ? (
        <div className="state">
          <h2>You do not own a pack yet</h2>
          <p>Everything free is already in the studio. When you buy a pack, it is kept here.</p>
          <Link to="/shop" className="btn btn-primary">
            Browse the collections
          </Link>
        </div>
      ) : (
        <div className="library">
          {collections.map((c) => (
            <section key={c.id} className="library-collection" aria-labelledby={`lib-${c.id}`}>
              <header className="library-head">
                <h2 id={`lib-${c.id}`}>{c.name}</h2>
                <p className="small muted">
                  {SOURCE[c.source] ?? 'Added'} {formatDate(c.grantedAt)}.{' '}
                  {c.orderId ? <Link to={`/checkout/${encodeURIComponent(c.orderId)}`}>See the order</Link> : null}
                </p>
              </header>
              {c.blurb ? <p className="library-blurb">{c.blurb}</p> : null}
              <ul className="tiles tiles-library" aria-label={`In ${c.name}`}>
                {c.contents.items.map((i) => (
                  <li key={`${i.kind}-${i.id}`} className="tile">
                    <span className="tile-art">{i.previewUrl ? <img src={i.previewUrl} alt="" width={120} height={120} loading="lazy" decoding="async" /> : <Icon name="sparkle" size={30} />}</span>
                    <span className="tile-name">{i.name}</span>
                    {i.kind === 'illustration' ? (
                      <a className="tile-action" href={`/api/assets/${encodeURIComponent(i.id)}/download.svg`} download aria-label={`Download ${i.name} as SVG`}>
                        <Icon name="download" size={16} /> SVG
                      </a>
                    ) : i.kind === 'template' ? (
                      <Link className="tile-action" to={`/templates/${encodeURIComponent(i.id)}`} aria-label={`Open the ${i.name} template`}>
                        Open
                      </Link>
                    ) : null}
                  </li>
                ))}
              </ul>
              <p>
                <Link to="/create" className="btn btn-secondary btn-small">
                  Make a wish with it
                </Link>
              </p>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
