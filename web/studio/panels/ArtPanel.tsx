// The illustration library: hand-drawn flowers, leaves, ribbons, butterflies, frames, stamps and more.
// A premium illustration shows a lock until its collection is in the person's library, and says what
// unlocks it; it is never added to the page without that.

import { useMemo, useState } from 'react';
import type { AssetCategoryId, AssetMeta } from '../../../shared/types.ts';
import { useCatalog } from '../../lib/catalog.ts';
import { Icon } from '../../lib/icons.tsx';
import { Link } from '../../lib/router.tsx';
import { sessionStore } from '../../lib/session.ts';
import { useDebounced } from '../../lib/use.ts';
import { useStudio } from '../context.tsx';
import { PanelHead } from './common.tsx';

export function ArtPanel() {
  const { actions } = useStudio();
  const cat = useCatalog();
  const session = sessionStore.use();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<AssetCategoryId | 'all'>('all');
  const [locked, setLocked] = useState<AssetMeta | null>(null);
  const q = useDebounced(query.trim().toLowerCase(), 120);

  const allFree = Boolean(session.payload?.capabilities.allFree);
  const owns = (a: AssetMeta) => allFree || a.tier === 'free' || (a.collection !== null && session.entitlements.includes(a.collection));
  const list = useMemo(() => {
    const all = cat.data?.assets ?? [];
    return all.filter((a) => (category === 'all' || a.category === category) && (!q || `${a.name} ${a.tags.join(' ')} ${a.category}`.toLowerCase().includes(q)));
  }, [cat.data, category, q]);
  const collectionName = (a: AssetMeta) => cat.data?.collections.find((c) => c.id === a.collection)?.name ?? 'a premium collection';

  return (
    <div className="panel-body">
      <PanelHead title="Illustrations">Hand-drawn flowers, ribbons, butterflies and more. Tap one to add it.</PanelHead>
      <div className="search-box">
        <Icon name="search" size={18} />
        <input id="art-search" name="artSearch" type="search" className="input" aria-label="Search illustrations" placeholder="Search illustrations" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {cat.data ? (
        <select id="art-category" name="artCategory" className="select" aria-label="Kind of illustration" value={category} onChange={(e) => setCategory(e.target.value as AssetCategoryId | 'all')}>
          <option value="all">All illustrations</option>
          {cat.data.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      ) : null}

      {locked ? (
        <div className="lock-note" role="status">
          <p>
            <strong>{locked.name}</strong> is part of the {collectionName(locked)}. Add that pack from the shop to use it.
          </p>
          <div className="lock-note-actions">
            <Link to="/shop" className="btn btn-primary btn-small">
              See the pack
            </Link>
            <button type="button" className="btn btn-quiet btn-small" onClick={() => setLocked(null)}>
              Not now
            </button>
          </div>
        </div>
      ) : null}

      {cat.status === 'failed' ? (
        <div className="panel-empty" role="alert">
          <p>The illustrations could not be loaded. Check your connection and reload the page.</p>
        </div>
      ) : cat.status !== 'ready' ? (
        <div className="panel-empty" role="status">
          <span className="spinner" aria-hidden="true" />
          <span className="sr-only">Loading illustrations</span>
        </div>
      ) : list.length === 0 ? (
        <div className="panel-empty">
          <p>Nothing matches that. Try a different word, or choose All.</p>
        </div>
      ) : (
        <ul className="art-grid">
          {list.map((a) => {
            const ok = owns(a);
            return (
              <li key={a.id}>
                <button
                  type="button"
                  className={ok ? 'art-tile' : 'art-tile is-locked'}
                  title={a.name}
                  aria-label={ok ? `Add ${a.name}` : `${a.name}, premium. Not in your library yet`}
                  onClick={() => (ok ? void actions.addAsset(a.id) : setLocked(a))}
                >
                  <img src={a.previewUrl} alt="" width={96} height={Math.round((96 * a.h) / a.w)} loading="lazy" decoding="async" />
                  {ok ? null : (
                    <span className="art-lock" aria-hidden="true">
                      <Icon name="lock" size={14} />
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
