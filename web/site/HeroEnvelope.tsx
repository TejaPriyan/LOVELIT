// The first thing on the home page: an envelope on a table that opens by itself, and a letter that rises out
// of it. It is drawn by the same engine the studio and the viewer use, so it is also a small proof that what
// people make looks like this. With reduced motion it simply shows the opened envelope.

import { useEffect, useMemo, useState } from 'react';
import { ENVELOPE_TIMING, envelopeState } from '../../shared/anim.ts';
import { blankDoc, newTextObject } from '../../shared/scene.ts';
import type { EmbeddedAsset, ProjectDoc } from '../../shared/types.ts';
import { loadFontsFor } from '../lib/draw.ts';
import { Icon } from '../lib/icons.tsx';
import { EnvelopeSvg } from '../lib/PageSvg.tsx';
import { useReducedMotion } from '../lib/use.ts';

/** The part of the scene that is shown: the table, the envelope low in the frame, room above for the letter to rise. */
const CAMERA = { x: -30, y: -262, w: 540, h: 647 };
/** the letter is lifted a little higher than in the viewer, so its first lines clear the pocket */
const LIFT = 1.25;
const END = ENVELOPE_TIMING.hold + ENVELOPE_TIMING.flap + ENVELOPE_TIMING.rise;

function heroDoc(): ProjectDoc {
  const doc = blankDoc({ title: 'A note for you', occasion: 'love-letter', mode: 'letter', format: 'portrait' });
  doc.letter = { envelope: 'env.blush', colors: {}, seal: 'heart', sealColor: '#C98799', label: '' };
  const page = doc.pages[0]!;
  page.bg = { kind: 'solid', color: '#FFFBF5' };
  page.border = { style: 'line', color: '#E8CFC6', width: 3, inset: 44 };
  page.objects = [
    newTextObject({ text: 'Dear Maya,', font: 'chorus', size: 128, color: '#8B4F63', x: 110, y: 110, w: 860, h: 190, role: 'title', name: 'Greeting' }),
    newTextObject({
      text: 'I could have sent a message. I wanted you to have something to open.',
      font: 'lora',
      size: 54,
      color: '#30262C',
      x: 120,
      y: 310,
      w: 840,
      h: 300,
      lineHeight: 1.4,
      name: 'Message',
    }),
    newTextObject({ text: 'Always, Nina', font: 'chorus', size: 96, color: '#8B4F63', x: 420, y: 900, w: 560, h: 150, align: 'right', role: 'signature', name: 'Signature' }),
  ];
  return doc;
}

export function HeroEnvelope({ art }: { art: Record<string, EmbeddedAsset> | null }) {
  const reduced = useReducedMotion();
  const doc = useMemo(heroDoc, []);
  const [t, setT] = useState(0);
  const [run, setRun] = useState(0);
  const [fontsReady, setFontsReady] = useState(false);

  useEffect(() => {
    let alive = true;
    void loadFontsFor(doc, 2500).then(() => alive && setFontsReady(true));
    return () => {
      alive = false;
    };
  }, [doc]);

  const ready = fontsReady && art !== null && Boolean(art['env.blush']);
  useEffect(() => {
    if (!ready) return;
    if (reduced) {
      setT(END);
      return;
    }
    let raf = 0;
    let start = 0;
    const step = (now: number) => {
      if (!start) start = now;
      const elapsed = Math.min(now - start, END);
      setT(elapsed);
      if (elapsed < END) raf = requestAnimationFrame(step);
    };
    setT(0);
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [ready, reduced, run]);

  const s = envelopeState(t);
  const done = t >= END;
  return (
    <div className="hero-art">
      <div className="hero-stage" style={{ aspectRatio: `${CAMERA.w} / ${CAMERA.h}` }}>
        {art ? (
          <EnvelopeSvg
            doc={doc}
            assets={art}
            state={{ flap: s.flap, rise: s.rise * LIFT, fill: 0 }}
            camera={CAMERA}
            prefix="hero"
            label="An envelope on a table. Its flap opens and a letter rises out. The letter begins: Dear Maya, I could have sent a message. I wanted you to have something to open."
          />
        ) : null}
      </div>
      <button type="button" className="btn btn-quiet btn-small hero-replay" onClick={() => setRun((n) => n + 1)} disabled={!ready || (!done && !reduced)} aria-label="Play the envelope opening again">
        <Icon name="refresh" size={16} /> Open it again
      </button>
    </div>
  );
}
