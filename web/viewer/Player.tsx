// The player: how a finished wish is experienced. Letters open from a wax-sealed envelope; cards and
// scrapbooks unwrap from a satin ribbon gift cover. Clicking opens the wish, starts the chosen music
// and optional voice note, reveals any scratch-off metallic foil surprise, bursts cute hearts and
// blossoms, and turns smoothly through pages and any group-signing wish wall.

import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { ENVELOPE_TIMING, ENVELOPE_TOTAL, PRESET_BY_ID, TURN_MS, envelopeState, pageRestTime } from '../../shared/anim.ts';
import { isColor, lighten } from '../../shared/color.ts';
import { REST, type RenderContext } from '../../shared/render.ts';
import type { EmbeddedAsset, Page, ProjectDoc } from '../../shared/types.ts';
import { loadFontsFor } from '../lib/draw.ts';
import { Icon, type IconName } from '../lib/icons.tsx';
import { playChime, playTapSparkle, startSoundscape, type SoundHandle } from '../lib/sound.ts';
import type { SignatureItem, SignatureSticker } from '../lib/types.ts';
import { useElementSize, useEventListener, useReducedMotion } from '../lib/use.ts';
import { describeEnvelope, describePage } from './describe.ts';
import { FxCanvas, type BurstEvent } from './FxCanvas.tsx';
import { Scene, type SceneState } from './Scene.tsx';
import { ScratchCover } from './ScratchCover.tsx';

export interface PlayerProps {
  doc: ProjectDoc;
  assets: Record<string, EmbeddedAsset>;
  media: RenderContext['media'];
  /** keeps the drawing ids of this player apart from any other on the screen */
  prefix: string;
  /** optional recorded voice note URL played on open and toggleable in controls */
  voiceUrl?: string | null;
  /** optional friend signatures displayed as a warm final stationery spread */
  signatures?: SignatureItem[];
  /** optional callback notified whenever the active real page index changes */
  onPageChange?: (pageIndex: number) => void;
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

const STICKER_ICON: Record<SignatureSticker, IconName> = {
  heart: 'heart',
  flower: 'sprig',
  star: 'star',
  party: 'gift',
  sparkle: 'sparkle',
};

const NOTE_TILTS = [-2.1, 1.7, -1.2, 2.2, -1.6, 1.2];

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

function WishWall({ doc, signatures }: { doc: ProjectDoc; signatures: SignatureItem[] }) {
  const pal = useMemo(() => giftPaletteOf(doc), [doc]);
  const recipient = doc.recipient.trim();
  const heading = recipient ? `Signed for ${recipient}` : 'Signed by everyone';
  const countLabel = `${signatures.length} ${signatures.length === 1 ? 'note' : 'notes'} of warmth`;
  const style = {
    '--wall-paper': pal.paper,
    '--wall-paper-soft': pal.paperSoft,
    '--wall-accent': pal.ribbon,
  } as CSSProperties;

  return (
    <section className="wish-wall" style={style} aria-label={`Signed by everyone. ${countLabel}.`}>
      <div className="wish-wall-frame" aria-hidden="true" />
      <header className="wish-wall-head">
        <span className="wish-wall-eyebrow">Signed by everyone</span>
        <h2 className="wish-wall-title">{heading}</h2>
        <p className="wish-wall-sub">{countLabel}</p>
      </header>
      <div className="wish-wall-grid">
        {signatures.map((sig, i) => {
          const tilt = NOTE_TILTS[i % NOTE_TILTS.length] ?? 0;
          const icon = STICKER_ICON[sig.sticker] ?? 'heart';
          return (
            <article
              key={sig.id}
              className={`wish-note wish-note-tone-${i % 5}`}
              style={{ '--note-tilt': `${tilt}deg` } as CSSProperties}
            >
              <span className={`wish-note-sticker sticker-${sig.sticker}`} aria-hidden="true">
                <Icon name={icon} size={15} strokeWidth={1.8} />
              </span>
              <p className="wish-note-msg">{sig.message}</p>
              <footer className="wish-note-author">- {sig.signerName}</footer>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function Player({ doc, assets, media, prefix, voiceUrl = null, signatures, onPageChange, extra }: PlayerProps) {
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
  const [voicePlaying, setVoicePlaying] = useState(false);
  const [scratchRevealed, setScratchRevealed] = useState(false);
  const [burst, setBurst] = useState<BurstEvent | null>(null);
  const burstSeq = useRef(0);
  const soundHandle = useRef<SoundHandle | null>(null);
  const voiceRef = useRef<HTMLAudioElement | null>(null);
  const soundId = doc.sound ?? 'none';
  const scratch = doc.scratch?.enabled ? doc.scratch : null;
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
  const sigs = signatures ?? [];
  const hasWall = sigs.length > 0;
  const wallIndex = pages.length;
  const totalPages = pages.length + (hasWall ? 1 : 0);
  const onWall = hasWall && page === wallIndex;
  const realPageIndex = Math.min(page, pages.length - 1);
  const current = pages[realPageIndex] as Page;
  const motion = useMemo(() => motionOf(current), [current]);
  const stage = fit(area.w, area.h, doc.width / doc.height);
  const scratchPending = phase === 'reading' && page === 0 && Boolean(scratch) && !scratchRevealed;

  useEffect(() => {
    onPageChange?.(realPageIndex);
  }, [realPageIndex, onPageChange]);

  useEffect(() => {
    setScratchRevealed(false);
  }, [doc]);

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
      voiceRef.current?.pause();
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

  const toggleVoice = () => {
    const audio = voiceRef.current;
    if (!audio || !voiceUrl) return;
    if (voicePlaying) {
      audio.pause();
    } else {
      if (audio.ended || (Number.isFinite(audio.duration) && audio.duration > 0 && audio.currentTime >= audio.duration - 0.1)) {
        audio.currentTime = 0;
      }
      void audio.play().catch(() => {});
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
    if (phase !== 'reading' || turn !== null || !fontsReady || onWall) return;
    if (scratchPending) {
      setT(REST);
      return;
    }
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
  }, [phase, page, turn === null, reduced, run, motion, fontsReady, onWall, scratchPending]);

  // ---- announce a new page to screen readers (not the first one: the person has just arrived) ----
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (phase !== 'reading') return;
    if (onWall) {
      setAnnounce(`Signed by everyone. ${sigs.length} ${sigs.length === 1 ? 'note' : 'notes'} from friends.`);
    } else if (scratchPending) {
      setAnnounce(scratch?.label.trim() || 'Scratch to reveal your surprise.');
    } else {
      setAnnounce(describePage(doc, page));
    }
  }, [page, phase, doc, onWall, sigs.length, scratchPending, scratch]);

  // ---- opening the envelope or unwrapping the gift cover ----
  const finishOpening = () => {
    holdKeyboard();
    stopAnim();
    setEnv(ENVELOPE_TOTAL);
    // Letters already revealed page 1 during the envelope rise; cards/scrapbooks play page 1 entrances fresh from t = 0
    arrivedDone.current = openKind === 'envelope';
    setPhase('reading');
    if (scratch && !scratchRevealed) {
      setAnnounce(scratch.label.trim() || 'Scratch to reveal your surprise.');
    } else {
      setAnnounce(describePage(doc, 0));
      emitBurst(0.5, 0.38, 'celebrate');
    }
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
    if (voiceUrl && voiceRef.current) {
      const audio = voiceRef.current;
      audio.currentTime = 0;
      void audio.play().catch(() => {});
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
    const target = Math.max(0, Math.min(totalPages - 1, n));
    if (target === page) return;
    stopClock();
    stopAnim();
    playTapSparkle();
    const forward = target > page;
    arrivedDone.current = !forward;
    // The group signing wish wall is a virtual slide outside doc.pages, so switch to/from it cleanly without SVG page-turn
    if (reduced || target === wallIndex || page === wallIndex) {
      setPage(target);
      setT(forward ? 0 : REST);
      if (forward && target === totalPages - 1) emitBurst(0.5, 0.36, 'celebrate');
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
        if (forward && target === totalPages - 1) emitBurst(0.5, 0.36, 'celebrate');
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
    else if (e.key === 'End') go(totalPages - 1);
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
    if (!s || phase !== 'reading' || turn !== null || scratchPending) return;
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
        : { kind: 'page', page: realPageIndex, t };

  const label = phase === 'reading' ? (onWall ? 'Signed by everyone' : describePage(doc, realPageIndex)) : openKind === 'envelope' ? describeEnvelope(doc) : `${doc.title || 'A wish for you'}, wrapped and ready to open`;
  const labels = turn ? { top: describePage(doc, turn.top), under: describePage(doc, turn.under) } : undefined;
  const multi = totalPages > 1;
  const showGiftCover = openKind === 'gift' && phase !== 'reading';
  const scratchCornerRadius = stage ? Math.round((pages[0]?.cornerRadius ?? 0) * (stage.w / doc.width)) : 0;

  return (
    <div className="player" data-phase={phase} data-open-kind={openKind}>
      {voiceUrl ? (
        <audio
          ref={voiceRef}
          src={voiceUrl}
          preload="metadata"
          onPlay={() => setVoicePlaying(true)}
          onPause={() => setVoicePlaying(false)}
          onEnded={() => setVoicePlaying(false)}
        />
      ) : null}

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
              ) : onWall && phase === 'reading' ? (
                <div className="scene">
                  <WishWall doc={doc} signatures={sigs} />
                  {!reduced ? <FxCanvas docWidth={doc.width} docHeight={doc.height} startOffsetMs={0} runKey={run * 100 + page} drawPageFx={false} burst={burst} /> : null}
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
                    liveFx={{ startOffsetMs: fxStartOffset, runKey: run * 100 + realPageIndex, paused: reduced, burst }}
                  />
                  {scratchPending && scratch ? (
                    <ScratchCover
                      foil={scratch.foil}
                      label={scratch.label}
                      width={stage.w}
                      height={stage.h}
                      cornerRadius={scratchCornerRadius}
                      reducedMotion={reduced}
                      onRevealStart={() => emitBurst(0.5, 0.45, 'celebrate')}
                      onRevealed={() => {
                        setScratchRevealed(true);
                        arrivedDone.current = false;
                        setRun((n) => n + 1);
                        setAnnounce(describePage(doc, 0));
                      }}
                    />
                  ) : null}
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

      {phase === 'reading' && !onWall && multi && current.caption.trim() ? <p className="player-caption">{current.caption}</p> : null}
      {phase === 'reading' && !reduced ? (
        <p className="player-tip" aria-hidden="true">
          {scratchPending
            ? 'Rub the metallic foil to reveal your surprise'
            : multi
              ? 'Tap anywhere for sparkles · Use arrows or swipe to turn pages'
              : 'Tap anywhere on the wish for sparkles'}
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
                      aria-label={`Page ${i + 1} of ${totalPages}`}
                      aria-current={i === page ? 'page' : undefined}
                      onClick={() => go(i)}
                    />
                  ))}
                  {hasWall ? (
                    <button
                      key="wish-wall"
                      type="button"
                      className={onWall ? 'player-dot is-active is-wall-dot' : 'player-dot is-wall-dot'}
                      aria-label={`Signed by everyone, page ${totalPages} of ${totalPages}`}
                      aria-current={onWall ? 'page' : undefined}
                      onClick={() => go(wallIndex)}
                    />
                  ) : null}
                </div>
                <span className="player-count" aria-hidden="true">
                  {page + 1} / {totalPages}
                </span>
                <button type="button" className="icon-button" aria-label="Next page" aria-disabled={page >= totalPages - 1 || turn !== null} onClick={() => go(page + 1)}>
                  <Icon name="right" />
                </button>
              </div>
            ) : null}
            {multi && page < totalPages - 1 ? (
              <button type="button" className="btn btn-primary btn-small" disabled={turn !== null} onClick={() => go(page + 1)}>
                {hasWall && page === pages.length - 1 ? 'Signed by everyone' : 'Next page'} <Icon name="right" size={16} />
              </button>
            ) : null}
            {!reduced && !scratchPending ? (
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
            {!onWall && !scratchPending && motion.animated && !reduced ? (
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
            {voiceUrl ? (
              <button
                type="button"
                className={voicePlaying ? 'btn btn-quiet btn-small player-voice-btn is-playing' : 'btn btn-quiet btn-small player-voice-btn'}
                aria-pressed={voicePlaying}
                onClick={toggleVoice}
              >
                <Icon name={voicePlaying ? 'pause' : 'play'} size={16} /> {voicePlaying ? 'Pause voice' : 'Play voice'}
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
