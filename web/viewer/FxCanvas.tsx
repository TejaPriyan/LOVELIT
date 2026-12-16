// Live 60fps HTML5 canvas overlay for page-wide particle effects (petals, hearts, sakura, butterflies,
// fireflies, bubbles, balloons, snowflakes, sparkles, confetti, golden dust, light leaks) PLUS joyful
// interactive tap & unwrap celebration bursts. Uses the exact same deterministic fxParticles() maths
// and palettes as shared/render.ts so playback matches exports while avoiding per-frame SVG rebuilds.

import { useEffect, useRef } from 'react';
import { fxParticles, type Particle } from '../../shared/anim.ts';
import { darken, isColor, lighten } from '../../shared/color.ts';
import type { Page } from '../../shared/types.ts';

const PETAL_COLORS = ['#F4DCE3', '#E8B7C4', '#FFF1F4'];
const HEART_COLORS = ['#E88FA6', '#D46B84', '#F4B8C7', '#C98799'];
const SAKURA_COLORS = ['#FADCE6', '#F4BFD0', '#FFF1F6'];
const FIREFLY_COLORS = ['#FFE58F', '#FFD666', '#FFF3BF'];
const BUBBLE_COLORS = ['#E8D6F5', '#D6EEF5', '#FADCE6', '#F8EBD2'];
const BALLOON_COLORS = ['#E8A2B6', '#F4CB72', '#B9A6DC', '#9FC499', '#F2B8A2'];
const WING_COLORS = ['#C98799', '#B7A0D6', '#9FBF98', '#E9B949'];
const CONFETTI_COLORS = ['#C98799', '#F2C14E', '#B7A0D6', '#9FBF98', '#E8B7C4', '#FFF8F1'];
const DOT_COLORS = ['#FFFFFF', '#F4DCE3', '#F2C14E', '#F2C14E'];
const GLOW_COLORS = ['#F6D58E', '#F4B9A0', '#E8B7C4'];

const RAD = Math.PI / 180;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export interface BurstEvent {
  id: number;
  /** normalized 0..1 coordinates across the stage */
  nx: number;
  ny: number;
  kind: 'tap' | 'unwrap' | 'celebrate';
}

interface LiveBurstParticle {
  kind: 'heart' | 'spark' | 'petal' | 'sakura' | 'confetti';
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  rot: number;
  vrot: number;
  scale: number;
  variant: number;
  born: number;
  life: number;
}

function drawWing(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath();
  ctx.moveTo(0, -4);
  ctx.bezierCurveTo(16, -30, 40, -24, 36, -4);
  ctx.bezierCurveTo(34, 10, 16, 12, 0, 2);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, 2);
  ctx.bezierCurveTo(14, 6, 28, 18, 20, 30);
  ctx.bezierCurveTo(14, 38, 4, 28, 0, 8);
  ctx.closePath();
  ctx.fill();
}

function drawHeartPath(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath();
  ctx.moveTo(0, 13);
  ctx.bezierCurveTo(-14, 4, -17, -6, -11, -12);
  ctx.bezierCurveTo(-6, -16, 0, -13, 0, -7);
  ctx.bezierCurveTo(0, -13, 6, -16, 11, -12);
  ctx.bezierCurveTo(17, -6, 14, 4, 0, 13);
  ctx.closePath();
}

function drawParticle(ctx: CanvasRenderingContext2D, pt: Particle, color: string | null): void {
  const op = clamp(pt.opacity, 0, 1);
  if (op <= 0.005) return;
  ctx.save();
  ctx.globalAlpha = op;
  ctx.translate(pt.x, pt.y);
  if (pt.kind !== 'glow' && pt.kind !== 'firefly' && pt.kind !== 'bubble' && pt.rot) ctx.rotate(pt.rot * RAD);
  if (pt.scale !== 1) ctx.scale(pt.scale, pt.scale);

  switch (pt.kind) {
    case 'petal': {
      ctx.fillStyle = color ?? (PETAL_COLORS[pt.variant % 3] as string);
      ctx.beginPath();
      ctx.moveTo(0, -16);
      ctx.bezierCurveTo(11, -11, 11, 9, 0, 18);
      ctx.bezierCurveTo(-11, 9, -11, -11, 0, -16);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'heart': {
      ctx.fillStyle = color ?? (HEART_COLORS[pt.variant % HEART_COLORS.length] as string);
      drawHeartPath(ctx);
      ctx.fill();
      break;
    }
    case 'sakura': {
      const fill = color ?? (SAKURA_COLORS[pt.variant % SAKURA_COLORS.length] as string);
      ctx.fillStyle = fill;
      for (let i = 0; i < 5; i++) {
        ctx.save();
        ctx.rotate((i * 72) * RAD);
        ctx.beginPath();
        ctx.moveTo(0, -3);
        ctx.bezierCurveTo(-5, -11, -4, -19, 0, -16);
        ctx.bezierCurveTo(4, -19, 5, -11, 0, -3);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = darken(fill, 0.22);
      ctx.beginPath();
      ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'firefly': {
      const fill = color ?? (FIREFLY_COLORS[pt.variant % FIREFLY_COLORS.length] as string);
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 18);
      grad.addColorStop(0, '#FFFDF5');
      grad.addColorStop(0.28, `${fill}CC`);
      grad.addColorStop(1, `${fill}00`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'bubble': {
      const tint = color ?? (BUBBLE_COLORS[pt.variant % BUBBLE_COLORS.length] as string);
      ctx.fillStyle = `${tint}38`;
      ctx.strokeStyle = `${tint}D8`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, 11, Math.PI * 1.15, Math.PI * 1.45);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.beginPath();
      ctx.arc(6, 6, 2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'snowflake': {
      const stroke = color ?? '#FFFFFF';
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -13);
      ctx.lineTo(0, 13);
      ctx.moveTo(-11.2, -6.5);
      ctx.lineTo(11.2, 6.5);
      ctx.moveTo(-11.2, 6.5);
      ctx.lineTo(11.2, -6.5);
      ctx.stroke();
      ctx.fillStyle = stroke;
      ctx.beginPath();
      ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'balloon': {
      const fill = color ?? (BALLOON_COLORS[pt.variant % BALLOON_COLORS.length] as string);
      const hi = lighten(fill, 0.35);
      const line = darken(fill, 0.3);
      ctx.strokeStyle = line;
      ctx.lineWidth = 1.5;
      ctx.lineCap = 'round';
      ctx.save();
      ctx.globalAlpha = op * 0.75;
      ctx.beginPath();
      ctx.moveTo(0, 24);
      ctx.quadraticCurveTo(-6, 36, 2, 48);
      ctx.quadraticCurveTo(7, 58, -2, 68);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.ellipse(0, 0, 18, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-3, 21);
      ctx.lineTo(0, 25);
      ctx.lineTo(3, 21);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = hi;
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-9, -9);
      ctx.bezierCurveTo(-7, -15, -3, -17, 0, -17);
      ctx.stroke();
      break;
    }
    case 'butterfly': {
      const fill = color ?? (WING_COLORS[pt.variant % 4] as string);
      const open = 0.22 + 0.78 * clamp(pt.flap, 0, 1);
      ctx.fillStyle = fill;
      ctx.save();
      ctx.globalAlpha = op * 0.92;
      ctx.scale(open, 1);
      drawWing(ctx);
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = op * 0.92;
      ctx.scale(-open, 1);
      drawWing(ctx);
      ctx.restore();
      ctx.fillStyle = darken(fill, 0.45);
      ctx.beginPath();
      ctx.ellipse(0, 2, 2.6, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'spark': {
      ctx.fillStyle = color ?? '#FFF3C4';
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.bezierCurveTo(1.2, -3, 3, -1.2, 10, 0);
      ctx.bezierCurveTo(3, 1.2, 1.2, 3, 0, 10);
      ctx.bezierCurveTo(-1.2, 3, -3, 1.2, -10, 0);
      ctx.bezierCurveTo(-3, -1.2, -1.2, -3, 0, -10);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'dot': {
      ctx.fillStyle = color ?? (DOT_COLORS[pt.variant % 4] as string);
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'confetti': {
      ctx.fillStyle = color ?? (CONFETTI_COLORS[pt.variant % 6] as string);
      const shape = pt.variant % 3;
      if (shape === 0) {
        ctx.fillRect(-6, -3, 12, 6);
      } else if (shape === 1) {
        ctx.beginPath();
        ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(0, -6);
        ctx.lineTo(6, 5);
        ctx.lineTo(-6, 5);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'glow': {
      const c = color ?? (GLOW_COLORS[pt.variant % GLOW_COLORS.length] as string);
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 460);
      grad.addColorStop(0, `${c}8C`);
      grad.addColorStop(1, `${c}00`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 460, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
  }
  ctx.restore();
}

function spawnBurst(ev: BurstEvent, docWidth: number, docHeight: number, now: number): LiveBurstParticle[] {
  const cx = clamp(ev.nx, 0.05, 0.95) * docWidth;
  const cy = clamp(ev.ny, 0.05, 0.95) * docHeight;
  const scaleK = Math.min(docWidth, docHeight) / 1080;
  const count = ev.kind === 'unwrap' ? 28 : ev.kind === 'celebrate' ? 22 : 14;
  const kinds: LiveBurstParticle['kind'][] =
    ev.kind === 'unwrap'
      ? ['heart', 'sakura', 'spark', 'petal', 'confetti']
      : ev.kind === 'celebrate'
        ? ['heart', 'spark', 'sakura', 'confetti']
        : ['heart', 'spark', 'sakura', 'petal'];
  const out: LiveBurstParticle[] = [];
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
    const speed = (ev.kind === 'unwrap' ? 180 + Math.random() * 290 : 120 + Math.random() * 220) * scaleK;
    const kind = kinds[i % kinds.length] as LiveBurstParticle['kind'];
    out.push({
      kind,
      x: cx + (Math.random() - 0.5) * 18 * scaleK,
      y: cy + (Math.random() - 0.5) * 18 * scaleK,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - (ev.kind === 'tap' ? 110 : 150) * scaleK,
      gravity: (kind === 'heart' ? 75 : kind === 'spark' ? 40 : 140) * scaleK,
      rot: Math.random() * 360,
      vrot: (Math.random() - 0.5) * 260,
      scale: (0.7 + Math.random() * 0.65) * scaleK,
      variant: Math.floor(Math.random() * 6),
      born: now,
      life: 1050 + Math.random() * 650,
    });
  }
  return out;
}

export interface FxCanvasProps {
  page?: Page | null;
  docWidth: number;
  docHeight: number;
  /** initial clock offset in ms (for example when arriving at a page already at rest) */
  startOffsetMs: number;
  /** changing this key restarts the animation clock */
  runKey: number;
  paused?: boolean;
  /** interactive tap/unwrap celebration bursts */
  burst?: BurstEvent | null;
  /** override whether continuous page FX should be drawn (e.g. false while rendering only bursts on top of envelope) */
  drawPageFx?: boolean;
}

/** Draws continuous page-wide effects and interactive celebration bursts on a smooth 60fps canvas. */
export function FxCanvas({ page, docWidth, docHeight, startOffsetMs, runKey, paused = false, burst = null, drawPageFx = true }: FxCanvasProps) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const liveBursts = useRef<LiveBurstParticle[]>([]);
  const lastBurstId = useRef<number>(0);
  const wakeRef = useRef<(() => void) | null>(null);

  const hasPageFx = Boolean(drawPageFx && page && page.fx.length > 0);

  // Enqueue any new burst event without restarting the page FX clock
  useEffect(() => {
    if (!burst || burst.id === lastBurstId.current || paused) return;
    lastBurstId.current = burst.id;
    const spawned = spawnBurst(burst, docWidth, docHeight, performance.now());
    liveBursts.current = [...liveBursts.current, ...spawned].slice(-120);
    wakeRef.current?.();
  }, [burst, docWidth, docHeight, paused]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let running = false;
    const begin = performance.now() - startOffsetMs;
    let cw = 1;
    let ch = 1;

    const syncSize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(rect.width * dpr));
      const h = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      cw = canvas.width;
      ch = canvas.height;
    };
    syncSize();

    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(syncSize) : null;
    ro?.observe(canvas);

    const drawFrame = (now: number, tMs: number) => {
      ctx.clearRect(0, 0, cw, ch);
      ctx.save();
      ctx.scale(cw / docWidth, ch / docHeight);
      if (page && page.cornerRadius > 0 && drawPageFx) {
        const r = Math.min(page.cornerRadius, docWidth / 2, docHeight / 2);
        ctx.beginPath();
        ctx.roundRect(0, 0, docWidth, docHeight, r);
        ctx.clip();
      }
      if (hasPageFx && page) {
        for (const fx of page.fx) {
          const color = fx.color && isColor(fx.color) ? fx.color : null;
          for (const pt of fxParticles(fx, tMs, docWidth, docHeight)) {
            drawParticle(ctx, pt, color);
          }
        }
      }
      if (liveBursts.current.length > 0) {
        const alive: LiveBurstParticle[] = [];
        for (const b of liveBursts.current) {
          const age = now - b.born;
          if (age >= b.life) continue;
          alive.push(b);
          const sec = age / 1000;
          const p = age / b.life;
          const drag = Math.exp(-1.7 * sec);
          const x = b.x + (b.vx * (1 - drag)) / 1.7;
          const y = b.y + (b.vy * (1 - drag)) / 1.7 + 0.5 * b.gravity * sec * sec;
          const fadeIn = clamp(p * 8, 0, 1);
          const fadeOut = 1 - Math.pow(p, 2.2);
          const popScale = p < 0.15 ? 0.4 + (p / 0.15) * 0.75 : 1.15 - p * 0.25;
          drawParticle(
            ctx,
            {
              kind: b.kind,
              x,
              y,
              rot: b.rot + b.vrot * sec,
              scale: b.scale * popScale,
              opacity: fadeIn * fadeOut * 0.96,
              variant: b.variant,
              flap: 0,
            },
            null,
          );
        }
        liveBursts.current = alive;
      }
      ctx.restore();
    };

    const tick = (now: number) => {
      drawFrame(now, now - begin);
      if (hasPageFx || liveBursts.current.length > 0) {
        raf = requestAnimationFrame(tick);
      } else {
        running = false;
      }
    };

    const startLoop = () => {
      if (running || paused) return;
      running = true;
      raf = requestAnimationFrame(tick);
    };

    wakeRef.current = startLoop;

    if (paused) {
      if (hasPageFx) drawFrame(performance.now(), startOffsetMs);
    } else if (hasPageFx || liveBursts.current.length > 0) {
      startLoop();
    }

    return () => {
      wakeRef.current = null;
      cancelAnimationFrame(raf);
      ro?.disconnect();
    };
  }, [page, hasPageFx, drawPageFx, docWidth, docHeight, startOffsetMs, runKey, paused]);

  return <canvas ref={ref} className="fx-canvas" aria-hidden="true" />;
}
