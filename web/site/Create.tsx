// "Create a wish": pick the occasion, then how to begin, either a blank card, letter or scrapbook, or one of the
// templates. Starting anything makes a private draft and opens it in the studio.

import { useMemo, useState } from 'react';
import { OCCASIONS, OCCASION_BY_ID } from '../../shared/occasions.ts';
import type { Mode } from '../../shared/types.ts';
import { Preview } from '../lib/art.tsx';
import { loadCatalog, useCatalog } from '../lib/catalog.ts';
import { Icon, type IconName } from '../lib/icons.tsx';
import { Link, setQuery, useQuery } from '../lib/router.tsx';
import { sessionStore } from '../lib/session.ts';
import { useDocumentTitle } from '../lib/use.ts';
import { TemplateCard } from './TemplateCard.tsx';
import { startProject } from './TemplateDetail.tsx';

const BLANKS: { mode: Mode; title: string; text: string; icon: IconName; art: string }[] = [
  { mode: 'card', title: 'A card', text: 'One or more pages with your words, pictures and illustrations. You choose how everything moves.', icon: 'paper', art: 'party.gift-box' },
  { mode: 'letter', title: 'A letter', text: 'Written on paper and sealed in an envelope that opens on the screen of whoever you send it to.', icon: 'envelope', art: 'env.blush' },
  { mode: 'scrapbook', title: 'A scrapbook', text: 'Pages of photos and captions that turn one at a time, ending with a closing page.', icon: 'pages', art: 'frame.polaroid' },
];

export default function Create() {
  useDocumentTitle('Create a wish');
  const cat = useCatalog();
  const session = sessionStore.use();
  const q = useQuery();
  const occasionId = q.get('occasion') ?? '';
  const occasion = OCCASION_BY_ID[occasionId];
  const [busy, setBusy] = useState('');

  const templates = useMemo(() => {
    const all = cat.data?.templates ?? [];
    if (!occasion) return all;
    const fits = all.filter((t) => (t.occasions as string[]).includes(occasion.id));
    return [...fits, ...all.filter((t) => !fits.includes(t))];
  }, [cat.data, occasion]);

  const begin = async (mode: Mode) => {
    setBusy(mode);
    try {
      await startProject({ occasion: occasion?.id ?? 'just-because', mode });
    } catch {
      setBusy('');
    }
  };

  const allFree = Boolean(session.payload?.capabilities.allFree);
  return (
    <div className="container page">
      <header className="page-head">
        <h1>Create a wish</h1>
        <p className="lede">Choose the occasion, then how you would like to begin. Everything starts as a private draft that only you can see.</p>
      </header>

      <section className="quick-banner" aria-label="Quick make without editing">
        <div>
          <h2>Do not want to design from scratch?</h2>
          <p>Just enter names, write a few lines, and drop in photos. LOVELIT automatically adds flowers, frames, borders, animations and music so you can share it right away.</p>
        </div>
        <Link to={occasion ? `/quick?occasion=${occasion.id}` : '/quick'} className="btn btn-primary btn-large">
          <Icon name="sparkle" size={18} /> Quick make (no editing)
        </Link>
      </section>

      <section className="create-block" aria-labelledby="occasion-title">
        <h2 id="occasion-title">What is the occasion?</h2>
        <div className="chip-row" role="group" aria-labelledby="occasion-title">
          {OCCASIONS.map((o) => (
            <button key={o.id} type="button" className="chip" aria-pressed={o.id === occasionId} onClick={() => setQuery({ occasion: o.id === occasionId ? '' : o.id })}>
              {o.label}
            </button>
          ))}
        </div>
        <p className="muted occasion-note" aria-live="polite">
          {occasion ? `${occasion.blurb} A ${occasion.suggestedMode} suits this one, but any kind works.` : 'Not sure yet? Skip this. You can change the occasion later in the studio.'}
        </p>
      </section>

      <section className="create-block" aria-labelledby="blank-title">
        <h2 id="blank-title">Begin with a blank page</h2>
        <div className="blank-grid">
          {BLANKS.map((b) => {
            const art = cat.assetById.get(b.art);
            const suggested = occasion?.suggestedMode === b.mode;
            return (
              <button key={b.mode} type="button" className="blank" onClick={() => begin(b.mode)} disabled={busy !== ''}>
                <span className="blank-art">{art ? <Preview asset={art} decorative size={96} eager /> : <Icon name={b.icon} size={40} />}</span>
                <span className="blank-title">
                  {busy === b.mode ? 'Starting' : b.title}
                  {suggested ? <span className="badge">Suggested</span> : null}
                </span>
                <span className="blank-text">{b.text}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="create-block" aria-labelledby="template-title">
        <h2 id="template-title">Or begin with a template</h2>
        {cat.status === 'failed' ? (
          <div className="state" role="alert">
            <p>The templates could not be loaded.</p>
            <button type="button" className="btn btn-secondary" onClick={() => void loadCatalog().catch(() => {})}>
              Try again
            </button>
          </div>
        ) : (
          <ul className="gallery-grid gallery-grid-small">
            {templates.map((t) => (
              <li key={t.id}>
                <TemplateCard t={t} owned={allFree || t.tier === 'free' || (t.collection !== null && session.entitlements.includes(t.collection))} allFree={allFree} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
