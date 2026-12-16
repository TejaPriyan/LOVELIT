// The page the server's headless browser opens to make a video. It draws the wish at whatever moment it is
// asked for, through the same Scene the viewer uses, and tells the renderer when it is ready. Nobody is meant
// to visit it: its address carries a key that only works while the video is being made.
//
// The renderer's side of the conversation is in server/render/worker.ts:
//   window.__lovelit.ready     true once every page and picture has been drawn once
//   window.__lovelit.error     a sentence, when it could not get ready
//   window.__lovelit.totalMs   how long the wish plays
//   window.__lovelit.seek(ms)  draw the wish as it looks ms from the start; resolves when the frame is on screen

import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { envelopeState, pageRestTime } from '../../shared/anim.ts';
import { REST } from '../../shared/render.ts';
import type { EmbeddedAsset, ProjectDoc } from '../../shared/types.ts';
import { buildTimeline, momentAt } from '../../shared/video.ts';
import { loadFontsFor } from '../lib/draw.ts';
import { Scene, type SceneState } from './Scene.tsx';

interface LovelitHook {
  ready: boolean;
  error: string | null;
  totalMs: number;
  seek: (ms: number) => Promise<void>;
}

declare global {
  interface Window {
    __lovelit?: LovelitHook;
  }
}

interface Loaded {
  doc: ProjectDoc;
  assets: Record<string, EmbeddedAsset>;
  media: Record<string, { url: string; width: number; height: number }>;
}

const frames = (n: number): Promise<void> =>
  new Promise((resolve) => {
    const step = (left: number) => (left <= 0 ? resolve() : requestAnimationFrame(() => step(left - 1)));
    step(n);
  });

async function load(jobId: string, token: string): Promise<Loaded> {
  const res = await fetch(`/api/render-feed/${encodeURIComponent(jobId)}?t=${encodeURIComponent(token)}`, { cache: 'no-store' });
  if (!res.ok) throw new Error('This video is no longer being made.');
  const feed = (await res.json()) as { wish: { doc: ProjectDoc; assets: Record<string, EmbeddedAsset>; media: Record<string, { w: number; h: number }> } };
  const media: Loaded['media'] = {};
  // each picture is fetched once and drawn from memory, so a frame never waits for the network
  for (const [id, size] of Object.entries(feed.wish.media)) {
    const r = await fetch(`/api/render-feed/${encodeURIComponent(jobId)}/media/${encodeURIComponent(id)}?t=${encodeURIComponent(token)}`, { cache: 'no-store' });
    if (!r.ok) throw new Error('A picture of this wish could not be loaded.');
    const url = URL.createObjectURL(await r.blob());
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => {});
    media[id] = { url, width: size.w, height: size.h };
  }
  return { doc: feed.wish.doc, assets: feed.wish.assets, media };
}

export default function RenderPage({ jobId }: { jobId: string }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [scene, setScene] = useState<SceneState>({ kind: 'page', page: 0, t: REST });
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const hook: LovelitHook = { ready: false, error: null, totalMs: 0, seek: async () => {} };
    window.__lovelit = hook;
    const token = new URLSearchParams(window.location.search).get('t') ?? '';
    void (async () => {
      try {
        const loaded = await load(jobId, token);
        const { doc } = loaded;
        await loadFontsFor(doc, 20_000);
        flushSync(() => setData(loaded));
        const timeline = buildTimeline(doc);
        const stateAt = (ms: number): SceneState => {
          const m = momentAt(timeline, ms);
          if (m.segment.kind === 'envelope') {
            const s = envelopeState(m.envelopeT);
            return { kind: 'envelope', flap: s.flap, rise: s.rise, fill: s.fill };
          }
          if (m.segment.kind === 'turn') return { kind: 'turn', top: m.page, under: m.nextPage, p: m.turn, transition: doc.transition };
          const first = doc.mode === 'letter' && m.page === 0;
          // the letter was already seen complete as the envelope opened; it is not drawn in again
          const page = doc.pages[m.page];
          return { kind: 'page', page: m.page, t: first && page ? pageRestTime(page) + m.pageT : m.pageT };
        };
        hook.seek = async (ms: number) => {
          flushSync(() => setScene(stateAt(ms)));
          await frames(2);
        };
        // draw everything once, so that every picture and texture is in the browser's memory before frame one
        for (let i = 0; i < doc.pages.length; i++) {
          flushSync(() => setScene({ kind: 'page', page: i, t: REST }));
          await frames(3);
        }
        if (doc.mode === 'letter') {
          flushSync(() => setScene({ kind: 'envelope', flap: 0, rise: 0, fill: 0 }));
          await frames(3);
        }
        hook.totalMs = timeline.total;
        hook.ready = true;
      } catch (e) {
        hook.error = e instanceof Error ? e.message : 'The wish could not be drawn for rendering.';
      }
    })();
  }, [jobId]);

  return <div className="render-root">{data ? <Scene doc={data.doc} assets={data.assets} media={data.media} state={scene} prefix="rv" /> : null}</div>;
}
