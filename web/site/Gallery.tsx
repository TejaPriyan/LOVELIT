// The template gallery: every template, with filters that live in the address (so a filtered list can be
// shared or bookmarked) and a search box.

import { useEffect, useMemo, useState } from 'react';
import { OCCASIONS, occasionLabel } from '../../shared/occasions.ts';
import type { TemplateMeta } from '../../shared/types.ts';
import { loadCatalog, useCatalog } from '../lib/catalog.ts';
import { Icon } from '../lib/icons.tsx';
import { navigate, setQuery, useQuery } from '../lib/router.tsx';
import { sessionStore } from '../lib/session.ts';
import { useDebounced, useDocumentTitle } from '../lib/use.ts';
import { TemplateCard } from './TemplateCard.tsx';

const MODES = [
  { id: '', label: 'All' },
  { id: 'card', label: 'Cards' },
  { id: 'letter', label: 'Letters' },
  { id: 'scrapbook', label: 'Scrapbooks' },
];
const TIERS = [
  { id: '', label: 'All' },
  { id: 'free', label: 'Free' },
  { id: 'premium', label: 'Premium' },
];

function matches(t: TemplateMeta, words: string[]): boolean {
  if (words.length === 0) return true;
  const hay = `${t.name} ${t.blurb} ${t.tags.join(' ')} ${t.occasions.map(occasionLabel).join(' ')} ${t.mode}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

export default function Gallery() {
  useDocumentTitle('Templates');
  const cat = useCatalog();
  const session = sessionStore.use();
  const q = useQuery();
  const occasion = q.get('occasion') ?? '';
  const mode = q.get('mode') ?? '';
  const tier = q.get('tier') ?? '';
  const text = q.get('q') ?? '';
  const [search, setSearch] = useState(text);
  const debounced = useDebounced(search, 200);
  useEffect(() => {
    if (debounced.trim() !== text.trim()) setQuery({ q: debounced.trim() });
  }, [debounced]);
  useEffect(() => setSearch(text), [text]);

  const allFree = Boolean(session.payload?.capabilities.allFree);
  const words = useMemo(() => text.toLowerCase().split(/\s+/).filter(Boolean), [text]);
  const all = cat.data?.templates ?? [];
  const shown = useMemo(
    () => all.filter((t) => (!occasion || (t.occasions as string[]).includes(occasion)) && (!mode || t.mode === mode) && (allFree || !tier || t.tier === tier) && matches(t, words)),
    [all, occasion, mode, tier, words, allFree],
  );
  const filtered = Boolean(occasion || mode || (!allFree && tier) || text);
  const clear = () => {
    setSearch('');
    navigate('/templates', { replace: true, keepScroll: true });
  };
  const owned = (t: TemplateMeta) => allFree || t.tier === 'free' || (t.collection !== null && session.entitlements.includes(t.collection));

  return (
    <div className="container page">
      <header className="page-head">
        <h1>Templates</h1>
        <p className="lede">Finished designs for every occasion. Pick one, change the words and pictures, and it is yours.</p>
      </header>

      <form className="filters" role="search" aria-label="Filter templates" onSubmit={(e) => e.preventDefault()}>
        <div className="filter-search">
          <Icon name="search" size={18} />
          <label htmlFor="template-search" className="sr-only">
            Search templates
          </label>
          <input id="template-search" className="input" type="search" placeholder="Search by name, mood or occasion" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="filter-group">
          <label htmlFor="template-occasion" className="field-label">
            Occasion
          </label>
          <select id="template-occasion" className="select" value={occasion} onChange={(e) => setQuery({ occasion: e.target.value })}>
            <option value="">All occasions</option>
            {OCCASIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <div className="filter-group">
          <span className="field-label" id="mode-label">
            Kind
          </span>
          <div className="segmented" role="group" aria-labelledby="mode-label">
            {MODES.map((m) => (
              <button key={m.id} type="button" aria-pressed={mode === m.id} onClick={() => setQuery({ mode: m.id })}>
                {m.label}
              </button>
            ))}
          </div>
        </div>
        {!allFree ? (
          <div className="filter-group">
            <span className="field-label" id="tier-label">
              Price
            </span>
            <div className="segmented" role="group" aria-labelledby="tier-label">
              {TIERS.map((m) => (
                <button key={m.id} type="button" aria-pressed={tier === m.id} onClick={() => setQuery({ tier: m.id })}>
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </form>

      <p className="result-count" aria-live="polite">
        {cat.status === 'ready' ? `${shown.length} ${shown.length === 1 ? 'template' : 'templates'}${filtered ? ' match' : ''}` : ''}
        {filtered && cat.status === 'ready' ? (
          <button type="button" className="link-button" onClick={clear}>
            Clear filters
          </button>
        ) : null}
      </p>

      {cat.status === 'failed' ? (
        <div className="state" role="alert">
          <p>The templates could not be loaded. Check your connection and try again.</p>
          <button type="button" className="btn btn-secondary" onClick={() => void loadCatalog().catch(() => {})}>
            Try again
          </button>
        </div>
      ) : cat.status !== 'ready' ? (
        <div className="state" role="status">
          <span className="spinner" aria-hidden="true" />
          <span>Loading templates</span>
        </div>
      ) : shown.length === 0 ? (
        <div className="state">
          <h2>No templates match</h2>
          <p>Try fewer words, or a different occasion.</p>
          <button type="button" className="btn btn-secondary" onClick={clear}>
            Show all templates
          </button>
        </div>
      ) : (
        <ul className="gallery-grid">
          {shown.map((t) => (
            <li key={t.id}>
              <TemplateCard t={t} owned={owned(t)} allFree={allFree} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
