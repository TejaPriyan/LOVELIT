// Interactive metallic foil scratch-to-reveal overlay. Coats page 1 in shimmering gold, rose or
// silver foil that recipients rub away with mouse or touch. Tracks cleared coverage on a lightweight
// grid and melts away into a celebration burst once enough foil is scratched off.

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { ScratchFoil } from '../../shared/types.ts';
import { Icon } from '../lib/icons.tsx';
import { playChime, playTapSparkle } from '../lib/sound.ts';

export type { ScratchFoil };

export interface ScratchCoverProps {
  foil: ScratchFoil;
  label?: string;
  width: number;
  height: number;
  cornerRadius?: number;
  reducedMotion?: boolean;
  /** Fired right as the foil crosses the reveal threshold (good time for a celebration burst). */
  onRevealStart?: () => void;
  /** Fired once the foil has faded away so the page underneath becomes interactive. */
  onRevealed: () => void;
}

interface FoilPalette {
  stops: readonly [string, string, string, string, string];
  sheenLight: string;
  sheenDark: string;
  frame: string;
  ink: string;
  pillBg: string;
  sparkle: string;
}

const FOIL_PALETTES: Record<ScratchFoil, FoilPalette> = {
  gold: {
    stops: ['#D9B462', '#F6E3AB', '#C59642', '#F8E7B8', '#B88735'],
    sheenLight: 'rgba(255, 250, 232, 0.42)',
    sheenDark: 'rgba(130, 88, 22, 0.16)',
    frame: 'rgba(104, 68, 16, 0.34)',
    ink: '#5A3A10',
    pillBg: 'rgba(255, 249, 234, 0.72)',
    sparkle: '#FFFDF2',
  },
  rose: {
    stops: ['#DCA0B0', '#F7D4DE', '#C2788D', '#FBE0E7', '#B3677C'],
    sheenLight: 'rgba(255, 246, 249, 0.44)',
    sheenDark: 'rgba(116, 46, 68, 0.16)',
    frame: 'rgba(102, 42, 62, 0.32)',
    ink: '#5B2537',
    pillBg: 'rgba(255, 247, 250, 0.74)',
    sparkle: '#FFF9FB',
  },
  silver: {
    stops: ['#C8CFD9', '#EEF2F7', '#A5B0BE', '#F4F7FA', '#949FAD'],
    sheenLight: 'rgba(255, 255, 255, 0.5)',
    sheenDark: 'rgba(54, 64, 78, 0.15)',
    frame: 'rgba(56, 66, 80, 0.3)',
    ink: '#2E3743',
    pillBg: 'rgba(250, 252, 255, 0.76)',
    sparkle: '#FFFFFF',
  },
};

const GRID_COLS = 32;
const GRID_ROWS = 32;
const REVEAL_THRESHOLD = 0.45;
const FADE_MS = 480;
const SPARKLE_THROTTLE_MS = 180;

/** Tiny deterministic generator so foil sparkles and micro-grain never flicker on redraw. */
function makePrng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let line = words[0] as string;
  for (let i = 1; i < words.length; i++) {
    const next = `${line} ${words[i]}`;
    if (ctx.measureText(next).width <= maxWidth) {
      line = next;
    } else {
      lines.push(line);
      line = words[i] as string;
      if (lines.length === maxLines - 1) {
        const rest = words.slice(i).join(' ');
        lines.push(rest);
        return lines;
      }
    }
  }
  lines.push(line);
  return lines.slice(0, maxLines);
}

function drawFourPointSparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.closePath();
  ctx.fill();
}

function paintFoil(ctx: CanvasRenderingContext2D, w: number, h: number, foil: ScratchFoil, label: string): void {
  const pal = FOIL_PALETTES[foil] ?? FOIL_PALETTES.gold;
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';

  // 1. Primary diagonal metallic gradient
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, pal.stops[0]);
  grad.addColorStop(0.26, pal.stops[1]);
  grad.addColorStop(0.52, pal.stops[2]);
  grad.addColorStop(0.78, pal.stops[3]);
  grad.addColorStop(1, pal.stops[4]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // 2. Soft cross-specular sheen band
  const sheen = ctx.createLinearGradient(w * 0.15, h, w * 0.85, 0);
  sheen.addColorStop(0, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.42, pal.sheenLight);
  sheen.addColorStop(0.54, 'rgba(255,255,255,0.06)');
  sheen.addColorStop(0.68, pal.sheenDark);
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);

  // 3. Fine brushed metallic foil texture lines
  const rand = makePrng(foil === 'gold' ? 104729 : foil === 'rose' ? 224737 : 350377);
  ctx.lineWidth = Math.max(0.75, Math.min(w, h) * 0.0018);
  for (let i = 0; i < 110; i++) {
    const x0 = (rand() * 1.4 - 0.2) * w;
    const y0 = rand() * h;
    const len = (0.14 + rand() * 0.28) * Math.min(w, h);
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.16)' : 'rgba(60, 42, 34, 0.07)';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + len * 0.72, y0 - len * 0.42);
    ctx.stroke();
  }

  // 4. Delicate foil grain & metallic sparkle glints
  for (let i = 0; i < 190; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = (0.5 + rand() * 1.5) * Math.max(0.8, Math.min(w, h) / 480);
    ctx.fillStyle = pal.sparkle;
    ctx.globalAlpha = 0.18 + rand() * 0.42;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 22; i++) {
    const x = (0.08 + rand() * 0.84) * w;
    const y = (0.08 + rand() * 0.84) * h;
    const r = (3.5 + rand() * 5.5) * Math.max(0.75, Math.min(w, h) / 460);
    ctx.fillStyle = pal.sparkle;
    ctx.globalAlpha = 0.5 + rand() * 0.4;
    drawFourPointSparkle(ctx, x, y, r);
  }
  ctx.globalAlpha = 1;

  // 5. Delicate inner ornamental double border
  const inset1 = Math.max(12, Math.round(Math.min(w, h) * 0.036));
  const inset2 = inset1 + Math.max(5, Math.round(Math.min(w, h) * 0.012));
  const rad1 = Math.max(8, Math.round(Math.min(w, h) * 0.025));
  ctx.strokeStyle = pal.frame;
  ctx.lineWidth = Math.max(1.2, Math.min(w, h) * 0.0028);
  ctx.beginPath();
  ctx.roundRect(inset1, inset1, w - inset1 * 2, h - inset1 * 2, rad1);
  ctx.stroke();

  ctx.save();
  ctx.setLineDash([5, 5]);
  ctx.lineWidth = Math.max(1, Math.min(w, h) * 0.002);
  ctx.beginPath();
  ctx.roundRect(inset2, inset2, w - inset2 * 2, h - inset2 * 2, Math.max(4, rad1 - 4));
  ctx.stroke();
  ctx.restore();

  // 6. Center invitation badge + custom scratch prompt
  const text = label.trim() || 'Scratch to reveal your surprise';
  const baseFont = Math.max(17, Math.min(30, Math.round(Math.min(w, h) * 0.056)));
  const subFont = Math.max(11, Math.min(15, Math.round(baseFont * 0.56)));
  const maxTextW = Math.max(140, w * 0.72);
  ctx.font = `600 ${baseFont}px Georgia, "Times New Roman", serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lines = wrapLines(ctx, text, maxTextW, 3);
  const lineH = baseFont * 1.28;
  const blockH = lines.length * lineH + subFont * 2.1 + 30;
  const boxW = Math.min(w * 0.84, Math.max(maxTextW * 0.78, ...lines.map((l) => ctx.measureText(l).width + 52)));
  const boxX = (w - boxW) / 2;
  const boxY = (h - blockH) / 2 - Math.min(h * 0.04, 18);

  ctx.fillStyle = pal.pillBg;
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, blockH, 16);
  ctx.fill();

  ctx.strokeStyle = pal.frame;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, blockH, 16);
  ctx.stroke();

  ctx.fillStyle = pal.ink;
  const firstLineY = boxY + 20 + lineH / 2;
  lines.forEach((l, idx) => {
    ctx.fillText(l, w / 2, firstLineY + idx * lineH);
  });

  ctx.font = `600 ${subFont}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  ctx.globalAlpha = 0.8;
  ctx.fillText('Rub gently with your finger or mouse', w / 2, boxY + blockH - 18);
  ctx.restore();
}

export function ScratchCover({
  foil,
  label = 'Scratch to reveal your surprise',
  width,
  height,
  cornerRadius = 0,
  reducedMotion = false,
  onRevealStart,
  onRevealed,
}: ScratchCoverProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gridRef = useRef<Uint8Array>(new Uint8Array(GRID_COLS * GRID_ROWS));
  const clearedRef = useRef(0);
  const draggingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);
  const lastSparkleRef = useRef(0);
  const revealedRef = useRef(false);
  const fadeTimerRef = useRef(0);
  const [revealing, setRevealing] = useState(false);

  const finish = useCallback(() => {
    if (revealedRef.current) return;
    revealedRef.current = true;
    draggingRef.current = false;
    lastPtRef.current = null;
    playChime([523.25, 659.25, 783.99, 1046.5]);
    onRevealStart?.();
    if (reducedMotion) {
      onRevealed();
      return;
    }
    setRevealing(true);
    fadeTimerRef.current = window.setTimeout(() => {
      onRevealed();
    }, FADE_MS);
  }, [onRevealStart, onRevealed, reducedMotion]);

  useEffect(
    () => () => {
      window.clearTimeout(fadeTimerRef.current);
    },
    [],
  );

  // Paint the metallic foil whenever dimensions or foil settings change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || width < 20 || height < 20) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pw = Math.max(1, Math.round(width * dpr));
    const ph = Math.max(1, Math.round(height * dpr));
    canvas.width = pw;
    canvas.height = ph;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paintFoil(ctx, width, height, foil, label);

    // Re-apply already cleared grid cells if the stage resized mid-scratch
    const grid = gridRef.current;
    if (clearedRef.current > 0) {
      const cw = width / GRID_COLS;
      const ch = height / GRID_ROWS;
      const r = Math.max(cw, ch) * 0.9;
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      for (let gy = 0; gy < GRID_ROWS; gy++) {
        for (let gx = 0; gx < GRID_COLS; gx++) {
          if (!grid[gy * GRID_COLS + gx]) continue;
          const cx = (gx + 0.5) * cw;
          const cy = (gy + 0.5) * ch;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }, [foil, label, width, height]);

  const stamp = useCallback(
    (ctx: CanvasRenderingContext2D, x: number, y: number, brushR: number) => {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      const grad = ctx.createRadialGradient(x, y, brushR * 0.25, x, y, brushR);
      grad.addColorStop(0, 'rgba(0, 0, 0, 1)');
      grad.addColorStop(0.7, 'rgba(0, 0, 0, 0.95)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, brushR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const grid = gridRef.current;
      const cw = width / GRID_COLS;
      const ch = height / GRID_ROWS;
      const hitR = brushR * 0.85;
      const hitR2 = hitR * hitR;
      const minX = Math.max(0, Math.floor((x - hitR) / cw));
      const maxX = Math.min(GRID_COLS - 1, Math.floor((x + hitR) / cw));
      const minY = Math.max(0, Math.floor((y - hitR) / ch));
      const maxY = Math.min(GRID_ROWS - 1, Math.floor((y + hitR) / ch));
      let newlyCleared = 0;
      for (let gy = minY; gy <= maxY; gy++) {
        const cy = (gy + 0.5) * ch;
        const dy = cy - y;
        for (let gx = minX; gx <= maxX; gx++) {
          const idx = gy * GRID_COLS + gx;
          if (grid[idx]) continue;
          const cx = (gx + 0.5) * cw;
          const dx = cx - x;
          if (dx * dx + dy * dy <= hitR2) {
            grid[idx] = 1;
            clearedRef.current += 1;
            newlyCleared += 1;
          }
        }
      }
      return newlyCleared;
    },
    [width, height],
  );

  const scratchTo = useCallback(
    (clientX: number, clientY: number) => {
      if (revealedRef.current) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const x = ((clientX - rect.left) / rect.width) * width;
      const y = ((clientY - rect.top) / rect.height) * height;
      const brushR = Math.max(22, Math.min(46, Math.min(width, height) * 0.095));
      const dpr = canvas.width / Math.max(1, width);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      let newlyCleared = 0;
      const prev = lastPtRef.current;
      if (!prev) {
        newlyCleared += stamp(ctx, x, y, brushR);
      } else {
        const dx = x - prev.x;
        const dy = y - prev.y;
        const dist = Math.hypot(dx, dy);
        const step = Math.max(4, brushR * 0.35);
        const count = Math.max(1, Math.ceil(dist / step));
        for (let i = 1; i <= count; i++) {
          const k = i / count;
          newlyCleared += stamp(ctx, prev.x + dx * k, prev.y + dy * k, brushR);
        }
      }
      lastPtRef.current = { x, y };

      if (newlyCleared > 0) {
        const now = performance.now();
        if (now - lastSparkleRef.current >= SPARKLE_THROTTLE_MS) {
          lastSparkleRef.current = now;
          playTapSparkle();
        }
      }

      if (clearedRef.current / (GRID_COLS * GRID_ROWS) >= REVEAL_THRESHOLD) {
        finish();
      }
    },
    [width, height, stamp, finish],
  );

  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    if (revealedRef.current) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    draggingRef.current = true;
    lastPtRef.current = null;
    scratchTo(e.clientX, e.clientY);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    if (!draggingRef.current || revealedRef.current) return;
    scratchTo(e.clientX, e.clientY);
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    draggingRef.current = false;
    lastPtRef.current = null;
  };

  const radiusStyle = cornerRadius > 0 ? { borderRadius: `${cornerRadius}px` } : undefined;

  return (
    <div
      className={revealing ? 'scratch-cover is-revealing' : 'scratch-cover'}
      style={radiusStyle}
      role="region"
      aria-label={label.trim() || 'Scratch to reveal your surprise'}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <canvas
        ref={canvasRef}
        className="scratch-canvas"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        aria-hidden="true"
      />
      <div className="scratch-actions">
        <button
          type="button"
          className="scratch-reveal-btn"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            finish();
          }}
        >
          <Icon name="sparkle" size={14} /> Reveal now
        </button>
      </div>
    </div>
  );
}
