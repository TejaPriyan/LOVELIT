// Drawing helpers for the illustration generators. Everything here returns SVG text that uses the
// catalogue's two placeholder kinds (see shared/markup.ts): colour slots ({{petal}}, {{petal|d20}},
// {{petal|l35}}) and the `@@` prefix that keeps ids unique when one drawing is placed twice.
//
// The house style is soft gouache: flat shapes with a slightly darker edge, a lighter highlight, and
// a few hand-placed marks, never a hard black outline.

import { hashSeed, rng, type Rng } from '../shared/random.ts';
import type { AssetCategoryId, AssetSlot, EnvelopeLayers } from '../shared/types.ts';

export interface Draft {
  id: string;
  name: string;
  category: AssetCategoryId;
  tags: string[];
  w: number;
  h: number;
  kind: 'art' | 'envelope';
  tier: 'free' | 'premium';
  collection: string | null;
  slots: AssetSlot[];
  markup?: string;
  layers?: EnvelopeLayers;
}

export type SlotSpec = [key: string, label: string, color: string];
export const slots = (...s: SlotSpec[]): AssetSlot[] => s.map(([key, label, color]) => ({ key, label, default: color }));

export interface ArtInput {
  id: string;
  name: string;
  category: AssetCategoryId;
  tags: string[];
  w: number;
  h: number;
  slots: SlotSpec[];
  markup: string;
  /** the premium collection that unlocks it; leave out for a free illustration */
  collection?: string;
}

export function art(a: ArtInput): Draft {
  return {
    id: a.id,
    name: a.name,
    category: a.category,
    tags: a.tags,
    w: a.w,
    h: a.h,
    kind: 'art',
    tier: a.collection ? 'premium' : 'free',
    collection: a.collection ?? null,
    slots: slots(...a.slots),
    markup: a.markup,
  };
}

export interface EnvelopeInput {
  id: string;
  name: string;
  tags: string[];
  w: number;
  h: number;
  slots: SlotSpec[];
  layers: EnvelopeLayers;
  collection?: string;
}

export function envelope(e: EnvelopeInput): Draft {
  return {
    id: e.id,
    name: e.name,
    category: 'envelopes',
    tags: e.tags,
    w: e.w,
    h: e.h,
    kind: 'envelope',
    tier: e.collection ? 'premium' : 'free',
    collection: e.collection ?? null,
    slots: slots(...e.slots),
    layers: e.layers,
  };
}

/** a number as short SVG text */
export const n = (v: number): string => String(Math.round(v * 100) / 100);

/** the colour token for a slot, optionally darkened (d) or lightened (l) by a percentage */
export const c = (key: string, mode?: 'd' | 'l', amount = 0): string => `{{${key}${mode ? `|${mode}${amount}` : ''}}}`;

// ---- basic shapes ----------------------------------------------------------------------------------

export const path = (d: string, fill: string, extra = ''): string => `<path d="${d}" fill="${fill}"${extra ? ` ${extra}` : ''}/>`;
export const stroke = (d: string, color: string, width: number, extra = ''): string =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${n(width)}" stroke-linecap="round" stroke-linejoin="round"${extra ? ` ${extra}` : ''}/>`;
export const circle = (cx: number, cy: number, r: number, fill: string, extra = ''): string => `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}" fill="${fill}"${extra ? ` ${extra}` : ''}/>`;
export const ellipse = (cx: number, cy: number, rx: number, ry: number, fill: string, extra = '', deg = 0): string =>
  `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(rx)}" ry="${n(ry)}" fill="${fill}"${deg ? ` transform="rotate(${n(deg)} ${n(cx)} ${n(cy)})"` : ''}${extra ? ` ${extra}` : ''}/>`;
export const rect = (x: number, y: number, w: number, h: number, fill: string, extra = '', rx = 0): string =>
  `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"${rx ? ` rx="${n(rx)}"` : ''} fill="${fill}"${extra ? ` ${extra}` : ''}/>`;
export const group = (inner: string, transform = '', extra = ''): string => `<g${transform ? ` transform="${transform}"` : ''}${extra ? ` ${extra}` : ''}>${inner}</g>`;

/** place `inner` at (x, y), turned by `deg` and scaled by `s` */
export const at = (x: number, y: number, inner: string, deg = 0, s = 1): string =>
  `<g transform="translate(${n(x)} ${n(y)})${deg ? ` rotate(${n(deg)})` : ''}${s !== 1 ? ` scale(${n(s)})` : ''}">${inner}</g>`;

/** `count` copies around (cx, cy), each made by `make(i)` and turned an equal step apart */
export function spin(count: number, cx: number, cy: number, make: (i: number) => string, startDeg = 0): string {
  let out = '';
  for (let i = 0; i < count; i++) out += `<g transform="rotate(${n(startDeg + (360 * i) / count)} ${n(cx)} ${n(cy)})">${make(i)}</g>`;
  return out;
}

export const defs = (inner: string): string => `<defs>${inner}</defs>`;
export const linear = (id: string, x1: number, y1: number, x2: number, y2: number, stops: [number, string, number?][]): string =>
  `<linearGradient id="@@${id}" gradientUnits="userSpaceOnUse" x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}">${stops.map(([o, col, a]) => `<stop offset="${o}" stop-color="${col}"${a !== undefined ? ` stop-opacity="${a}"` : ''}/>`).join('')}</linearGradient>`;
export const radial = (id: string, cx: number, cy: number, r: number, stops: [number, string, number?][]): string =>
  `<radialGradient id="@@${id}" gradientUnits="userSpaceOnUse" cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}">${stops.map(([o, col, a]) => `<stop offset="${o}" stop-color="${col}"${a !== undefined ? ` stop-opacity="${a}"` : ''}/>`).join('')}</radialGradient>`;
export const url = (id: string): string => `url(#@@${id})`;

/** a small seeded random source so every build draws exactly the same picture */
export const seeded = (id: string): Rng => rng(hashSeed(id));

// ---- petals and leaves ----------------------------------------------------------------------------------

export type PetalKind = 'round' | 'point' | 'notch' | 'wide' | 'strap' | 'cup' | 'ruffle';

/** the outline of a petal whose base is at (0, 0) and whose tip points up, `len` tall and `wid` wide each side */
export function petalPath(len: number, wid: number, kind: PetalKind = 'round'): string {
  const L = len;
  const W = wid;
  switch (kind) {
    case 'point':
      return `M0 0C${n(-W)} ${n(-L * 0.35)} ${n(-W * 0.55)} ${n(-L * 0.8)} 0 ${n(-L)}C${n(W * 0.55)} ${n(-L * 0.8)} ${n(W)} ${n(-L * 0.35)} 0 0Z`;
    case 'notch':
      return `M0 0C${n(-W * 1.1)} ${n(-L * 0.25)} ${n(-W * 1.25)} ${n(-L * 0.85)} ${n(-W * 0.32)} ${n(-L)}Q0 ${n(-L * 0.88)} ${n(W * 0.32)} ${n(-L)}C${n(W * 1.25)} ${n(-L * 0.85)} ${n(W * 1.1)} ${n(-L * 0.25)} 0 0Z`;
    case 'wide':
      return `M0 0C${n(-W * 1.5)} ${n(-L * 0.1)} ${n(-W * 1.55)} ${n(-L * 0.98)} 0 ${n(-L)}C${n(W * 1.55)} ${n(-L * 0.98)} ${n(W * 1.5)} ${n(-L * 0.1)} 0 0Z`;
    case 'strap':
      return `M${n(-W * 0.45)} 0C${n(-W * 1.05)} ${n(-L * 0.45)} ${n(-W * 1.0)} ${n(-L * 0.92)} 0 ${n(-L)}C${n(W * 1.0)} ${n(-L * 0.92)} ${n(W * 1.05)} ${n(-L * 0.45)} ${n(W * 0.45)} 0Z`;
    case 'cup':
      return `M${n(-W * 0.4)} 0C${n(-W * 1.3)} ${n(-L * 0.1)} ${n(-W * 1.2)} ${n(-L * 0.85)} 0 ${n(-L)}C${n(W * 1.2)} ${n(-L * 0.85)} ${n(W * 1.3)} ${n(-L * 0.1)} ${n(W * 0.4)} 0Z`;
    case 'ruffle':
      return `M0 0C${n(-W * 1.1)} ${n(-L * 0.2)} ${n(-W * 1.3)} ${n(-L * 0.7)} ${n(-W * 0.7)} ${n(-L * 0.92)}Q${n(-W * 0.35)} ${n(-L * 1.02)} 0 ${n(-L * 0.94)}Q${n(W * 0.35)} ${n(-L * 1.02)} ${n(W * 0.7)} ${n(-L * 0.92)}C${n(W * 1.3)} ${n(-L * 0.7)} ${n(W * 1.1)} ${n(-L * 0.2)} 0 0Z`;
    case 'round':
    default:
      return `M0 0C${n(-W * 0.95)} ${n(-L * 0.2)} ${n(-W * 1.1)} ${n(-L * 0.8)} 0 ${n(-L)}C${n(W * 1.1)} ${n(-L * 0.8)} ${n(W * 0.95)} ${n(-L * 0.2)} 0 0Z`;
  }
}

export interface Ring {
  count: number;
  len: number;
  wid: number;
  kind?: PetalKind;
  /** a colour or url(#gradient) for the fill */
  fill: string;
  /** the edge colour */
  edge?: string;
  /** turn the whole ring by this many degrees */
  start?: number;
  /** how far from the middle each petal starts */
  dist?: number;
  /** a lighter centre line on each petal */
  vein?: string;
  /** how much each petal's size and angle may wander (0 to about 0.12) */
  wobble?: number;
  opacity?: number;
}

/** A flower seen from the front: rings of petals around (cx, cy), the outer ring first. */
export function head(id: string, cx: number, cy: number, rings: Ring[]): string {
  const r = seeded(id);
  let out = '';
  for (const ring of rings) {
    for (let i = 0; i < ring.count; i++) {
      const w = ring.wobble ?? 0.05;
      const jit = (r() - 0.5) * 2 * w;
      const jitAngle = (r() - 0.5) * 2 * w * 60;
      const deg = (ring.start ?? 0) + (360 * i) / ring.count + jitAngle;
      const len = ring.len * (1 + jit);
      const wid = ring.wid * (1 + (r() - 0.5) * w);
      const shape = petalPath(len, wid, ring.kind);
      let inner = path(shape, ring.fill, `${ring.edge ? `stroke="${ring.edge}" stroke-width="1.1" stroke-linejoin="round" ` : ''}${ring.opacity !== undefined ? `fill-opacity="${ring.opacity}"` : ''}`.trim());
      if (ring.vein) inner += stroke(`M0 ${n(-len * 0.1)}Q${n(wid * 0.1)} ${n(-len * 0.5)} 0 ${n(-len * 0.72)}`, ring.vein, 1, 'stroke-opacity="0.55"');
      out += `<g transform="translate(${n(cx)} ${n(cy)}) rotate(${n(deg)}) translate(0 ${n(-(ring.dist ?? 0))})">${inner}</g>`;
    }
  }
  return out;
}

/** a leaf whose base is at (0, 0) pointing up, with a midrib */
export function leafShape(len: number, wid: number, fill: string, edge: string, rib: string): string {
  const L = len;
  const W = wid;
  const d = `M0 0C${n(-W * 1.05)} ${n(-L * 0.25)} ${n(-W * 0.95)} ${n(-L * 0.72)} 0 ${n(-L)}C${n(W * 0.95)} ${n(-L * 0.72)} ${n(W * 1.05)} ${n(-L * 0.25)} 0 0Z`;
  return path(d, fill, `stroke="${edge}" stroke-width="1" stroke-linejoin="round"`) + stroke(`M0 ${n(-L * 0.04)}L0 ${n(-L * 0.82)}`, rib, 1, 'stroke-opacity="0.6"');
}

/** a leaf placed at (x, y), turned `deg` degrees from straight up */
export const leafAt = (x: number, y: number, deg: number, len: number, wid: number, fill: string, edge: string, rib: string): string => at(x, y, leafShape(len, wid, fill, edge, rib), deg);

/** a gently curved stem from (x1, y1) to (x2, y2), bowed sideways by `bow` */
export function curve(x1: number, y1: number, x2: number, y2: number, bow = 0): string {
  const mx = (x1 + x2) / 2 + bow;
  const my = (y1 + y2) / 2;
  return `M${n(x1)} ${n(y1)}Q${n(mx)} ${n(my)} ${n(x2)} ${n(y2)}`;
}

/** a point on a quadratic curve, for placing things along a stem */
export function along(x1: number, y1: number, x2: number, y2: number, bow: number, t: number): { x: number; y: number; deg: number } {
  const mx = (x1 + x2) / 2 + bow;
  const my = (y1 + y2) / 2;
  const x = (1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * mx + t * t * x2;
  const y = (1 - t) * (1 - t) * y1 + 2 * (1 - t) * t * my + t * t * y2;
  const dx = 2 * (1 - t) * (mx - x1) + 2 * t * (x2 - mx);
  const dy = 2 * (1 - t) * (my - y1) + 2 * t * (y2 - my);
  return { x, y, deg: (Math.atan2(dy, dx) * 180) / Math.PI + 90 };
}

/** a soft contact shadow under a standing object */
export const groundShadow = (cx: number, cy: number, rx: number, ry: number): string => ellipse(cx, cy, rx, ry, '#30262C', 'fill-opacity="0.12"');

/** the small cross-hatch of dots used for seed heads and pollen */
export function dots(id: string, cx: number, cy: number, radius: number, count: number, size: number, fill: string, opacity = 1): string {
  const r = seeded(id);
  let out = '';
  for (let i = 0; i < count; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * radius;
    out += circle(cx + Math.cos(a) * d, cy + Math.sin(a) * d, size * (0.7 + r() * 0.6), fill, opacity < 1 ? `fill-opacity="${opacity}"` : '');
  }
  return out;
}

/** a four-point sparkle with curved sides, centred on (0, 0) */
export const twinkle = (r: number, key: string): string =>
  path(`M0 ${n(-r)}C${n(r * 0.08)} ${n(-r * 0.3)} ${n(r * 0.3)} ${n(-r * 0.08)} ${n(r)} 0C${n(r * 0.3)} ${n(r * 0.08)} ${n(r * 0.08)} ${n(r * 0.3)} 0 ${n(r)}C${n(-r * 0.08)} ${n(r * 0.3)} ${n(-r * 0.3)} ${n(r * 0.08)} ${n(-r)} 0C${n(-r * 0.3)} ${n(-r * 0.08)} ${n(-r * 0.08)} ${n(-r * 0.3)} 0 ${n(-r)}Z`, c(key));

/** the outline of a five-point star centred on (0, 0) */
export function starPath(outer: number, inner: number): string {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI * i) / 5 - Math.PI / 2;
    d += `${i === 0 ? 'M' : 'L'}${n(Math.cos(a) * r)} ${n(Math.sin(a) * r)}`;
  }
  return `${d}Z`;
}

/** a heart about 88 wide and 68 tall with its middle at (0, 0) */
export const HEART = 'M0 34C-44 6 -40 -34 0 -16C40 -34 44 6 0 34Z';
