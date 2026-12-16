// A real, small version of the studio on the home page: type a name and a message and the birthday card
// redraws as you type. It uses the same drawing engine as everything else, so nothing here is a picture of
// a card: it is the card.

import { useEffect, useMemo, useState } from 'react';
import type { EmbeddedAsset, ProjectDoc } from '../../shared/types.ts';
import { loadFontsFor } from '../lib/draw.ts';
import { PageSvg } from '../lib/PageSvg.tsx';
import { Link } from '../lib/router.tsx';

interface Demo {
  doc: ProjectDoc;
  assets: Record<string, EmbeddedAsset>;
}

const DEMO_ID = 'birthday-surprise';

function personalise(doc: ProjectDoc, name: string, from: string, message: string): ProjectDoc {
  const next = structuredClone(doc);
  for (const page of next.pages) {
    for (const o of page.objects) {
      if (o.type !== 'text') continue;
      if (o.id === 't3') o.text = name.trim() ? `for ${name.trim()}` : 'for someone who makes ordinary days brighter';
      if (o.id === 't11') o.text = name.trim() ? `Dear ${name.trim()},` : 'Dear friend,';
      if (o.id === 't12') o.text = message.trim() || 'Write a few words here.';
      if (o.id === 't14') o.text = from.trim() || 'Your name';
    }
  }
  return next;
}

export function LiveDemo() {
  const [demo, setDemo] = useState<Demo | null>(null);
  const [failed, setFailed] = useState(false);
  const [name, setName] = useState('Maya');
  const [from, setFrom] = useState('Nina');
  const [message, setMessage] = useState('Another year, and I am still glad you are in mine. Thank you for every ordinary day you made brighter.');
  const [page, setPage] = useState(0);

  useEffect(() => {
    let alive = true;
    import('../generated/home-demo.json')
      .then((m) => {
        if (!alive) return;
        const data = m.default as unknown as Demo;
        setDemo(data);
        void loadFontsFor(data.doc);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);

  const doc = useMemo(() => (demo ? personalise(demo.doc, name, from, message) : null), [demo, name, from, message]);

  return (
    <div className="demo">
      <form className="demo-form" onSubmit={(e) => e.preventDefault()} aria-label="Change the card">
        <div className="field">
          <label className="field-label" htmlFor="demo-name">
            Who is it for?
          </label>
          <input id="demo-name" className="input" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} autoComplete="off" />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="demo-message">
            Your message
          </label>
          <textarea id="demo-message" className="textarea" rows={4} value={message} maxLength={170} onChange={(e) => setMessage(e.target.value)} />
          <span className="field-hint">{170 - message.length} characters left</span>
        </div>
        <div className="field">
          <label className="field-label" htmlFor="demo-from">
            Signed
          </label>
          <input id="demo-from" className="input" value={from} maxLength={24} onChange={(e) => setFrom(e.target.value)} autoComplete="off" />
        </div>
        <p className="muted small">Birthday surprise is one of the free templates. In the studio you can change everything on it: the words, the fonts, the pictures and the animation.</p>
        <Link to={`/templates/${DEMO_ID}`} className="btn btn-primary">
          Make your own
        </Link>
      </form>

      <div className="demo-stage">
        <div className="demo-tabs segmented" role="group" aria-label="Which page to show">
          <button type="button" aria-pressed={page === 0} onClick={() => setPage(0)}>
            Cover
          </button>
          <button type="button" aria-pressed={page === 1} onClick={() => setPage(1)}>
            Message
          </button>
        </div>
        <div className="demo-card">
          {doc && demo ? (
            <PageSvg doc={doc} assets={demo.assets} page={page} prefix="demo" label={page === 0 ? `Birthday card cover for ${name}` : `Birthday card message from ${from}`} />
          ) : failed ? (
            <p className="state">The preview could not load. Reload the page to try again.</p>
          ) : (
            <div className="demo-wait" aria-busy="true">
              <span className="spinner" aria-hidden="true" />
              <span className="sr-only">Loading the card</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
