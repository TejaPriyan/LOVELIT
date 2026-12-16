// The player: how a finished wish is experienced. Letters open from a wax-sealed envelope; cards and
// scrapbooks unwrap from a satin ribbon gift cover. Clicking opens the wish, starts the chosen music,
// bursts cute hearts and blossoms, and plays every animation smoothly. Tapping anywhere on the wish
// sends out sparkles, and pages turn smoothly by button, dots, arrow keys or swipe.

import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { ENVELOPE_TIMING, ENVELOPE_TOTAL, PRESET_BY_ID, TURN_MS, envelopeState, pageRestTime } from '../../shared/anim.ts';
import { isColor, lighten } from '../../shared/color.ts';
import { REST, type RenderContext } from '../../shared/render.ts';
import type { EmbeddedAsset, Page, ProjectDoc } from '../../shared/types.ts';
import { loadFontsFor } from '../lib/draw.ts';
import { Icon } from '../lib/icons.tsx';
import { playChime, playTapSparkle, startSoundscape, type SoundHandle } from '../lib/sound.ts';
import { useElementSize, useEventListener, useReducedMotion } from '../lib/use.ts';
import { describeEnvelope, describePage } from './describe.ts';
import { FxCanvas, type BurstEvent } from './FxCanvas.tsx';
import { Scene, type SceneState } from './Scene.tsx';

export interface PlayerProps {
  doc: ProjectDoc;
  assets: Record<string, EmbeddedAsset>;
  media: RenderContext['media'];
  /** keeps the drawing ids of this player apart from any other on the screen */
  prefix: string;
  /** more controls, placed at the end of the bar under the page */
  extra?: ReactNode;
}

type Phase = 'sealed' | 'opening' | 'reading';

interface Motion {
  /** ambient object motions (float/sway/heartbeat/wiggle/sparkle-pulse) that still need SVG updates after entrances finish */
  ambientObjects: boolean;
  /** floating petals, hearts, sakura, bubbles and so on (drawn at 60fps on FxCanvas without re-parsing SVG) */
  hasFx: boolean;
  /** when the last entrance has finished */
  rest: number;
  animated: boolean;
}

const GIFT_UNWRAP_MS = 820;

function motionOf(page: Page): Motion {
  const ambientObjects = page.objects.some((o) => !o.hidden && o.anim && PRESET_BY_ID[o.anim.preset]?.kind === 'ambient');
  const hasFx = page.fx.length > 0;
  const animated = hasFx || page.objects.some((o) => !o.hidden && o.anim);
  return { ambientObjects, hasFx, rest: pageRestTime(page), animated };
}

/** the largest picture of the given shape that fits the space, in whole pixels */
function fit(w: number, h: number, aspect: number): { w: number; h: number } | null {
  if (w < 40 || h < 40) return null;
  let width = w;
  let height = width / aspect;
  if (height > h) {
    height = h;
    width = height * aspect;
  }
  return { w: Math.floor(width), h: Math.floor(height) };
}

function giftPaletteOf(doc: ProjectDoc): { paper: string; paperSoft: string; ribbon: string } {
  const bg = doc.pages[0]?.bg;
  let paper = '#FFF8F1';
  let paperSoft = '#F6E7EC';
  if (bg?.kind === 'gradient') {
    paper = isColor(bg.from) ? bg.from : paper;
    paperSoft = isColor(bg.to) ? bg.to : paperSoft;
  } else if (bg?.kind === 'solid' && isColor(bg.color)) {
    paper = bg.color;
    paperSoft = lighten(bg.color, 0.08);
  } else if (bg?.kind === 'texture' && isColor(bg.base)) {
    paper = bg.base;
    paperSoft = lighten(bg.base, 0.08);
  }
  const ribbon = isColor(doc.letter.sealColor) ? doc.letter.sealColor : '#C98799';
  return { paper, paperSoft, ribbon };
}

function GiftCover({ doc, opening, onOpen }: { doc: ProjectDoc; opening: boolean; onOpen: (nx: number, ny: number) => void }) {
  const pal = useMemo(() => giftPaletteOf(doc), [doc]);
  const title = doc.recipient.trim() ? `For ${doc.recipient.trim()}` : doc.title.trim() || 'A wish for you';
  const sub = doc.sender.trim() ? `From ${doc.sender.trim()}` : 'Made with warmth, just for you';
  const eyebrow = doc.mode === 'scrapbook' ? 'A keepsake scrapbook' : 'A handmade wish';
  const style = {
    '--gift-paper': pal.paper,
    '--gift-paper-soft': pal.paperSoft,
    '--gift-ribbon': pal.ribbon,
  } as CSSProperties;

  return (
    <div
      className={opening ? 'gift-cover is-unwrapping' : 'gift-cover'}
      style={style}
      role="button"
      tabIndex={0}
      aria-label={`${title}. Tap to unwrap your wish.`}
      onClick={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const nx = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
        const ny = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.5;
        onOpen(nx, ny);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(0.5, 0.5);
        }
      }}
    >
      <div className="gift-border" aria-hidden="true" />
      <div className="gift-sparkles" aria-hidden="true">
        <span className="gift-star s1" />
        <span className="gift-star s2" />
        <span className="gift-star s3" />
        <span className="gift-star s4" />
      </div>
      <div className="gift-ribbon gift-ribbon-v" aria-hidden="true" />
      <div className="gift-ribbon gift-ribbon-h" aria-hidden="true" />
      <div className="gift-card-top">
        <span className="gift-eyebrow">{eyebrow}</span>
        <strong className="gift-title">{title}</strong>
      </div>
      <div className="gift-seal-wrap" aria-hidden="true">
        <span className="gift-seal-ring" />
        <span className="gift-seal">
          <Icon name="heart" size={28} strokeWidth={1.7} />
        </span>
      </div>
      <div className="gift-card-bottom">
        <span className="gift-from">{sub}</span>
        <span className="gift-hint">
          <Icon name="sparkle" size={14} /> Tap to unwrap
        </span>
      </div>
    </div>
  );
}

export function Player({ doc, assets, media, prefix, extra }: PlayerProps) {
  const reduced = useReducedMotion();
  const envelopeReady = doc.mode === 'letter' && Boolean(assets[doc.letter.envelope]?.layers);
  const openKind: 'envelope' | 'gift' = envelopeReady ? 'envelope' : 'gift';
  const [phase, setPhase] = useState<Phase>('sealed');
  const [page, setPage] = useState(0);
  const [t, setT] = useState<number>(0);
  const [env, setEnv] = useState(0);
  const [turn, setTurn] = useState<{ top: number; under: number; p: number } | null>(null);
  const [run, setRun] = useState(0);
  const [fontsReady, setFontsReady] = useState(false);
  const [announce, setAnnounce] = useState('');
  const [musicOn, setMusicOn] = useState(false);
  const [burst, setBurst] = useState<BurstEvent | null>(null);
  const burstSeq = useRef(0);
  const soundHandle = useRef<SoundHandle | null>(null);
  const soundId = doc.sound ?? 'none';
  /** the page's own clock, and the envelope or page turn that is playing: two loops that must not cancel each other */
  const clockRaf = useRef(0);
  const animRaf = useRef(0);
  const giftTimer = useRef(0);
  /** the page just arrived already finished (it was seen while the envelope opened, or turned back to) */
  const arrivedDone = useRef(false);
  const [areaRef, area] = useElementSize<HTMLDivElement>();
  const controlsRef = useRef<HTMLDivElement>(null);
  const keyboardOnControls = useRef(false);
  const holdKeyboard = () => {
    keyboardOnControls.current = controlsRef.current?.contains(document.activeElement) ?? false;
  };

  const pages = doc.pages;
  const current = pages[Math.min(page, pages.length - 1)] as Page;
  const motion = useMemo(() => motionOf(current), [current]);
  const stage = fit(area.w, area.h, doc.width / doc.height);

  const emitBurst = (nx: number, ny: number, kind: BurstEvent['kind']) => {
    if (reduced) return;
    burstSeq.current += 1;
    setBurst({ id: burstSeq.current, nx, ny, kind });
  };

  const stopClock = () => {
    cancelAnimationFrame(clockRaf.current);
    clockRaf.current = 0;
  };
  const stopAnim = () => {
    cancelAnimationFrame(animRaf.current);
    animRaf.current = 0;
    window.clearTimeout(giftTimer.current);
    giftTimer.current = 0;
  };
  useEffect(
    () => () => {
      cancelAnimationFrame(clockRaf.current);
      cancelAnimationFrame(animRaf.current);
      window.clearTimeout(giftTimer.current);
      soundHandle.current?.stop();
      soundHandle.current = null;
    },
    [],
  );

  const toggleMusic = () => {
    if (musicOn) {
      soundHandle.current?.stop();
      soundHandle.current = null;
      setMusicOn(false);
    } else if (soundId !== 'none') {
      soundHandle.current?.stop();
      soundHandle.current = startSoundscape(soundId);
      if (soundHandle.current) setMusicOn(true);
    }
  };

  useEffect(() => {
    let alive = true;
    void loadFontsFor(doc, 3000).then(() => alive && setFontsReady(true));
    return () => {
      alive = false;
    };
  }, [doc]);

  const [fxStartOffset, setFxStartOffset] = useState(0);
  // ---- the page's own clock: entrances + ambient object motion (continuous FX runs independently on FxCanvas at 60fps) ----
  useEffect(() => {
    if (phase !== 'reading' || turn !== null || !fontsReady) return;
    if (reduced || !motion.animated) {
      setT(REST);
      return;
    }
    const startAt = arrivedDone.current ? motion.rest : 0;
    arrivedDone.current = false;
    setFxStartOffset(startAt);
    if (!motion.ambientObjects && startAt >= motion.rest) {
      setT(REST);
      return;
    }
    const begin = performance.now() - startAt;
    let last = 0;
    const step = (now: number) => {
      const elapsed = now - begin;
      if (!motion.ambientObjects && elapsed >= motion.rest + 50) {
        setT(REST);
        return;
      }
      if (now - last >= (motion.ambientObjects && elapsed > motion.rest ? 32 : 15)) {
        last = now;
        setT(elapsed);
      }
      clockRaf.current = requestAnimationFrame(step);
    };
    setT(startAt);
    clockRaf.current = requestAnimationFrame(step);
    return stopClock;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, page, turn === null, reduced, run, motion, fontsReady]);

  // ---- announce a new page to screen readers (not the first one: the person has just arrived) ----
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (phase === 'reading') setAnnounce(describePage(doc, page));
  }, [page, phase, doc]);

  // ---- opening the envelope or unwrapping the gift cover ----
  const finishOpening = () => {
    holdKeyboard();
    stopAnim();
    setEnv(ENVELOPE_TOTAL);
    // Letters already revealed page 1 during the envelope rise; cards/scrapbooks play page 1 entrances fresh from t = 0
    arrivedDone.current = openKind === 'envelope';
    setPhase('reading');
    setAnnounce(describePage(doc, 0));
    emitBurst(0.5, 0.38, 'celebrate');
  };

  const open = (nx = 0.5, ny = 0.5) => {
    if (phase !== 'sealed') return;
    holdKeyboard();
    stopAnim();
    playChime([523.25, 659.25, 783.99, 1046.5]);
    if (soundId !== 'none' && !musicOn) {
      soundHandle.current?.stop();
      soundHandle.current = startSoundscape(soundId);
      if (soundHandle.current) setMusicOn(true);
    }
    emitBurst(nx, ny, 'unwrap');
    if (reduced) {
      finishOpening();
      return;
    }
    setPhase('opening');
    if (openKind === 'gift') {
      giftTimer.current = window.setTimeout(() => {
        finishOpening();
      }, GIFT_UNWRAP_MS);
      return;
    }
    // the person has just pressed Open, so the pause before the flap moves is mostly gone
    const from = ENVELOPE_TIMING.hold * 0.3;
    const begin = performance.now();
    setEnv(from);
    const step = (now: number) => {
      const elapsed = from + (now - begin);
      if (elapsed >= ENVELOPE_TOTAL) {
        finishOpening();
        return;
      }
      setEnv(elapsed);
      animRaf.current = requestAnimationFrame(step);
    };
    animRaf.current = requestAnimationFrame(step);
  };

  useEffect(() => {
    if (!keyboardOnControls.current) return;
    keyboardOnControls.current = false;
    if (document.activeElement && document.activeElement !== document.body) return;
    controlsRef.current?.querySelector<HTMLElement>('button:not(:disabled):not([aria-disabled="true"])')?.focus();
  }, [phase]);

  // ---- turning pages ----
  const go = (n: number) => {
    if (turn !== null || phase !== 'reading') return;
    const target = Math.max(0, Math.min(pages.length - 1, n));
    if (target === page) return;
    stopClock();
    stopAnim();
    playTapSparkle();
    const forward = target > page;
    arrivedDone.current = !forward;
    if (reduced) {
      setPage(target);
      return;
    }
    const top = forward ? page : target;
    const under = forward ? target : page;
    const begin = performance.now();
    setTurn({ top, under, p: forward ? 0 : 1 });
    const step = (now: number) => {
      const k = Math.min(1, (now - begin) / TURN_MS);
      if (k >= 1) {
        setPage(target);
        setT(forward ? 0 : REST);
        setTurn(null);
        if (forward && target === pages.length - 1) emitBurst(0.5, 0.36, 'celebrate');
        return;
      }
      setTurn({ top, under, p: forward ? k : 1 - k });
      animRaf.current = requestAnimationFrame(step);
    };
    animRaf.current = requestAnimationFrame(step);
  };

  useEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || phase !== 'reading') return;
    const el = e.target as HTMLElement | null;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') go(page + 1);
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(page - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(pages.length - 1);
    else return;
    e.preventDefault();
  });

  // ---- swiping and cute tap-for-sparkles ----
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    swipe.current = { x: e.clientX, y: e.clientY };
  };
  const up = (e: ReactPointerEvent<HTMLDivElement>) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s || phase !== 'reading' || turn !== null) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      go(page + (dx < 0 ? 1 : -1));
      return;
    }
    if (Math.abs(dx) < 12 && Math.abs(dy) < 12) {
      const rect = e.currentTarget.getBoundingClientRect();
      const nx = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
      const ny = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.5;
      emitBurst(nx, ny, 'tap');
      playTapSparkle();
    }
  };

  const state: SceneState =
    openKind === 'envelope' && phase !== 'reading'
      ? (() => {
          const s = phase === 'sealed' ? { flap: 0, rise: 0, fill: 0 } : envelopeState(env);
          return { kind: 'envelope', flap: s.flap, rise: s.rise, fill: s.fill } as const;
        })()
      : turn
        ? { kind: 'turn', top: turn.top, under: turn.under, p: turn.p, transition: doc.transition }
        : { kind: 'page', page, t };

  const label = phase === 'reading' ? describePage(doc, page) : openKind === 'envelope' ? describeEnvelope(doc) : `${doc.title || 'A wish for you'}, wrapped and ready to open`;
  const labels = turn ? { top: describePage(doc, turn.top), under: describePage(doc, turn.under) } : undefined;
  const multi = pages.length > 1;
  const showGiftCover = openKind === 'gift' && phase !== 'reading';

  return (
    <div className="player" data-phase={phase} data-open-kind={openKind}>
      <div className="player-area">
        <div className="player-fit" ref={areaRef}>
          {stage && fontsReady ? (
            <div
              className={`player-stage${phase === 'sealed' ? ' is-sealed-float' : ''}`}
              style={{ width: stage.w, height: stage.h }}
              onPointerDown={down}
              onPointerUp={up}
              onPointerCancel={() => (swipe.current = null)}
              {...(phase === 'sealed' && openKind === 'envelope'
                ? {
                    onClick: (e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const nx = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
                      const ny = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.52;
                      open(nx, ny);
                    },
                  }
                : {})}
            >
              {showGiftCover ? (
                <div className="scene">
                  <GiftCover doc={doc} opening={phase === 'opening'} onOpen={(nx, ny) => open(nx, ny)} />
                  {!reduced ? <FxCanvas docWidth={doc.width} docHeight={doc.height} startOffsetMs={0} runKey={run} drawPageFx={false} burst={burst} /> : null}
                </div>
              ) : (
                <>
                  <Scene
                    doc={doc}
                    assets={assets}
                    media={media}
                    state={state}
                    prefix={prefix}
                    label={label}
                    {...(labels ? { labels } : {})}
                    liveFx={{ startOffsetMs: fxStartOffset, runKey: run * 100 + page, paused: reduced, burst }}
                  />
                  {phase === 'sealed' && openKind === 'envelope' ? (
                    <span className="envelope-tap-pill" aria-hidden="true">
                      <Icon name="sparkle" size={14} /> Tap the seal to open
                    </span>
                  ) : null}
                </>
              )}
            </div>
          ) : (
            <span className="spinner" role="status" aria-label="Getting it ready" />
          )}
        </div>
      </div>

      {phase === 'reading' && multi && current.caption.trim() ? <p className="player-caption">{current.caption}</p> : null}
      {phase === 'reading' && !reduced ? (
        <p className="player-tip" aria-hidden="true">
          {multi ? 'Tap anywhere for sparkles · Use arrows or swipe to turn pages' : 'Tap anywhere on the wish for sparkles'}
        </p>
      ) : null}

      <div className="player-controls" ref={controlsRef}>
        {phase === 'sealed' ? (
          <button type="button" className="btn btn-primary btn-large" onClick={() => open(0.5, 0.5)} disabled={!fontsReady}>
            <Icon name={openKind === 'envelope' ? 'envelope' : 'gift'} size={20} /> {openKind === 'envelope' ? 'Open the letter' : 'Unwrap your wish'}
          </button>
        ) : null}
        {phase === 'opening' ? (
          <button type="button" className="btn btn-quiet" onClick={finishOpening}>
            Skip the animation
          </button>
        ) : null}
        {phase === 'reading' ? (
          <>
            {multi ? (
              <div className="player-nav" role="group" aria-label="Pages">
                <button type="button" className="icon-button" aria-label="Previous page" aria-disabled={page === 0 || turn !== null} onClick={() => go(page - 1)}>
                  <Icon name="left" />
                </button>
                <div className="player-dots" role="tablist" aria-label="Jump to page">
                  {pages.map((pg, i) => (
                    <button
                      key={pg.id}
                      type="button"
                      className={i === page ? 'player-dot is-active' : 'player-dot'}
                      aria-label={`Page ${i + 1} of ${pages.length}`}
                      aria-current={i === page ? 'page' : undefined}
                      onClick={() => go(i)}
                    />
                  ))}
                </div>
                <span className="player-count" aria-hidden="true">
                  {page + 1} / {pages.length}
                </span>
                <button type="button" className="icon-button" aria-label="Next page" aria-disabled={page >= pages.length - 1 || turn !== null} onClick={() => go(page + 1)}>
                  <Icon name="right" />
                </button>
              </div>
            ) : null}
            {multi && page < pages.length - 1 ? (
              <button type="button" className="btn btn-primary btn-small" disabled={turn !== null} onClick={() => go(page + 1)}>
                Next page <Icon name="right" size={16} />
              </button>
            ) : null}
            {!reduced ? (
              <button
                type="button"
                className="btn btn-quiet btn-small"
                onClick={() => {
                  emitBurst(0.5, 0.45, 'celebrate');
                  playChime([659.25, 783.99, 1046.5]);
                }}
              >
                <Icon name="sparkle" size={16} /> Send sparkles
              </button>
            ) : null}
            {motion.animated && !reduced ? (
              <button
                type="button"
                className="btn btn-quiet btn-small"
                disabled={turn !== null}
                onClick={() => {
                  arrivedDone.current = false;
                  setRun((n) => n + 1);
                }}
              >
                <Icon name="refresh" size={16} /> Replay
              </button>
            ) : null}
            {soundId !== 'none' ? (
              <button type="button" className="btn btn-quiet btn-small" aria-pressed={musicOn} onClick={toggleMusic}>
                <Icon name={musicOn ? 'mute' : 'music'} size={16} /> {musicOn ? 'Mute music' : 'Play music'}
              </button>
            ) : null}
          </>
        ) : null}
        {extra}
      </div>
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
    </div>
  );
}
