// What is on the screen at one moment of a wish: the envelope opening, a page at some point of its animation,
// or one page turning over another. It only draws what it is told. The live player (the preview and the public
// page) decides what the moment is from what the person does; the video renderer decides it from the clock.
// Both draw it through this component, so a video looks like what the recipient sees.

import type { CSSProperties } from 'react';
import { REST, type RenderContext } from '../../shared/render.ts';
import { turnTransform } from '../../shared/anim.ts';
import type { EmbeddedAsset, ProjectDoc } from '../../shared/types.ts';
import { EnvelopeSvg, PageSvg } from '../lib/PageSvg.tsx';
import { FxCanvas, type BurstEvent } from './FxCanvas.tsx';

export type Transition = ProjectDoc['transition'];

export type SceneState =
  | { kind: 'envelope'; flap: number; rise: number; fill: number }
  | { kind: 'page'; page: number; t: number }
  /**
   * `top` is the page that turns away (or comes back), `under` the one it uncovers. `p` is how far `top` has
   * gone: 0 lying flat, 1 completely turned away. Going forward, p rises from 0 to 1; going back it falls.
   */
  | { kind: 'turn'; top: number; under: number; p: number; transition: Transition };

export interface SceneProps {
  doc: ProjectDoc;
  assets: Record<string, EmbeddedAsset>;
  media: RenderContext['media'];
  state: SceneState;
  /** keeps the ids inside the drawings apart from every other drawing on the screen */
  prefix: string;
  /** read out by screen readers; each page of a turn is described by its own words */
  label?: string;
  labels?: { top: string; under: string };
  /** when set, continuous particle effects and tap bursts run on a 60fps HTML5 canvas overlay instead of rebuilding SVG */
  liveFx?: { startOffsetMs: number; runKey: number; paused?: boolean; burst?: BurstEvent | null };
}

const ease = (p: number): number => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);

export function Scene({ doc, assets, media, state, prefix, label, labels, liveFx }: SceneProps) {
  if (state.kind === 'envelope') {
    return (
      <div className="scene">
        <EnvelopeSvg doc={doc} assets={assets} media={media} state={{ flap: state.flap, rise: state.rise, fill: state.fill }} prefix={`${prefix}-env`} {...(label ? { label } : {})} />
        {liveFx && !liveFx.paused ? (
          <FxCanvas docWidth={doc.width} docHeight={doc.height} startOffsetMs={0} runKey={liveFx.runKey} drawPageFx={false} burst={liveFx.burst ?? null} />
        ) : null}
      </div>
    );
  }
  if (state.kind === 'page') {
    const pg = doc.pages[Math.max(0, Math.min(doc.pages.length - 1, state.page))];
    const useCanvasFx = Boolean(liveFx && pg && pg.fx.length > 0 && !liveFx.paused);
    return (
      <div className="scene">
        <PageSvg doc={doc} assets={assets} media={media} page={state.page} t={state.t} includeFx={!useCanvasFx} prefix={`${prefix}-p${state.page}`} {...(label ? { label } : {})} />
        {liveFx && !liveFx.paused ? (
          <FxCanvas page={pg ?? null} docWidth={doc.width} docHeight={doc.height} startOffsetMs={liveFx.startOffsetMs} runKey={liveFx.runKey} drawPageFx={useCanvasFx} burst={liveFx.burst ?? null} />
        ) : null}
      </div>
    );
  }

  // two pages at once: the one that is turning, and the one under it
  const forward = state.under > state.top;
  const p = Math.min(1, Math.max(0, state.p));
  // the page that is revealed starts from its first moment, so its entrances play once the turn has ended
  const underT = forward ? 0 : REST;
  const turning = turnTransform(p);
  let top: CSSProperties = {};
  let under: CSSProperties = {};
  let shade = 0;
  if (state.transition === 'fade') {
    top = { opacity: 1 - ease(p) };
  } else if (state.transition === 'slide') {
    top = { transform: `translate3d(${-ease(p) * 100}%, 0, 0)` };
    under = { transform: `translate3d(${(1 - ease(p)) * 100}%, 0, 0)` };
  } else {
    top = { transform: `rotateY(${turning.angle}deg)`, boxShadow: `0 0 ${Math.round(46 * turning.shade)}px rgba(48, 38, 44, ${(0.35 * turning.shade).toFixed(3)})` };
    shade = turning.shade;
  }
  return (
    <div className={state.transition === 'page-turn' ? 'scene scene-turning' : 'scene scene-sliding'}>
      <div className="scene-layer" style={under} aria-hidden={true}>
        <PageSvg doc={doc} assets={assets} media={media} page={state.under} t={underT} prefix={`${prefix}-u${state.under}`} {...(labels ? { label: labels.under } : {})} />
      </div>
      <div className="scene-layer scene-top" style={top} aria-hidden={true}>
        <PageSvg doc={doc} assets={assets} media={media} page={state.top} t={REST} prefix={`${prefix}-t${state.top}`} {...(labels ? { label: labels.top } : {})} />
        {shade > 0 ? <div className="scene-shade" style={{ opacity: shade * 0.6 }} /> : null}
      </div>
    </div>
  );
}
