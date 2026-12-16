// The animation engine. Everything here is a pure function of time: given the same document and the
// same millisecond, it returns the same poses and particles. The studio preview, the public viewer,
// the picture export and the video renderer all call these functions, so they cannot disagree.

import { between, rng } from './random.ts';
import type { AnimSpec, Direction, Ease, FxSpec, ObjType, Page } from './types.ts';

export type PresetKind = 'entrance' | 'ambient' | 'fx';

export interface AnimPreset {
  id: string;
  label: string;
  kind: PresetKind;
  blurb: string;
  /** which kinds of object it suits (entrance and ambient presets) */
  targets: ObjType[];
  collection: string | null;
  duration: number;
  ease: Ease;
  directional?: boolean;
}

const ALL: ObjType[] = ['text', 'image', 'asset', 'shape'];

export const PRESETS: AnimPreset[] = [
  { id: 'fade', label: 'Fade in', kind: 'entrance', blurb: 'Appears gently.', targets: ALL, collection: null, duration: 900, ease: 'out' },
  { id: 'slide', label: 'Slide in', kind: 'entrance', blurb: 'Glides in from the side.', targets: ALL, collection: null, duration: 1000, ease: 'out', directional: true },
  { id: 'zoom', label: 'Zoom in', kind: 'entrance', blurb: 'Grows into place.', targets: ALL, collection: null, duration: 900, ease: 'out' },
  { id: 'typewriter', label: 'Typewriter', kind: 'entrance', blurb: 'Types the words out, one letter at a time.', targets: ['text'], collection: null, duration: 2400, ease: 'linear' },
  { id: 'bloom', label: 'Flower bloom', kind: 'entrance', blurb: 'Opens from a bud with a little turn.', targets: ['asset', 'shape', 'image'], collection: null, duration: 1400, ease: 'spring' },
  { id: 'pop-in', label: 'Cute pop', kind: 'entrance', blurb: 'Bounces joyfully into place with a playful tilt.', targets: ALL, collection: null, duration: 1000, ease: 'spring' },
  { id: 'letter-drop', label: 'Gentle drop', kind: 'entrance', blurb: 'Floats down softly like a note landing on a desk.', targets: ALL, collection: null, duration: 1400, ease: 'out' },
  { id: 'unfold', label: 'Paper unfold', kind: 'entrance', blurb: 'Unfurls softly from the centre with warm light.', targets: ALL, collection: null, duration: 1300, ease: 'inOut' },
  { id: 'twinkle-in', label: 'Starry shimmer', kind: 'entrance', blurb: 'Rises out of a soft golden sparkle.', targets: ALL, collection: null, duration: 1500, ease: 'out' },
  { id: 'swirl-in', label: 'Blossom swirl', kind: 'entrance', blurb: 'Spirals playfully into place like a flower.', targets: ['asset', 'shape', 'image'], collection: null, duration: 1350, ease: 'spring' },
  { id: 'photo-reveal', label: 'Photo reveal', kind: 'entrance', blurb: 'Opens from the middle, like a curtain.', targets: ['image', 'asset', 'shape'], collection: null, duration: 1300, ease: 'inOut' },
  { id: 'float', label: 'Gentle float', kind: 'ambient', blurb: 'Bobs softly, all the time.', targets: ['asset', 'image', 'shape', 'text'], collection: null, duration: 4000, ease: 'linear' },
  { id: 'sway', label: 'Sway', kind: 'ambient', blurb: 'Rocks a little, like a leaf in the wind.', targets: ['asset', 'image', 'shape'], collection: null, duration: 3200, ease: 'linear' },
  { id: 'heartbeat', label: 'Warm heartbeat', kind: 'ambient', blurb: 'Pulses softly in a gentle double beat.', targets: ALL, collection: null, duration: 1800, ease: 'linear' },
  { id: 'wiggle', label: 'Playful wiggle', kind: 'ambient', blurb: 'Gives a happy little tilt and hop now and then.', targets: ['asset', 'shape', 'image'], collection: null, duration: 2800, ease: 'linear' },
  { id: 'sparkle-pulse', label: 'Soft shimmer', kind: 'ambient', blurb: 'Breathes gently inside a warm golden glow.', targets: ALL, collection: null, duration: 3400, ease: 'linear' },
  { id: 'butterfly-land', label: 'Butterfly lands', kind: 'entrance', blurb: 'Flutters in from a corner and settles.', targets: ['asset', 'image'], collection: 'butterfly-animation', duration: 2600, ease: 'out' },
  { id: 'ribbon-reveal', label: 'Ribbon reveal', kind: 'entrance', blurb: 'A ribbon unrolls across and uncovers it.', targets: ALL, collection: 'cinematic-animation', duration: 1800, ease: 'inOut' },
  { id: 'final-reveal', label: 'Final reveal', kind: 'entrance', blurb: 'Rises out of a golden glow.', targets: ALL, collection: 'cinematic-animation', duration: 2200, ease: 'out' },

  { id: 'hearts', label: 'Floating hearts', kind: 'fx', blurb: 'Pastel hearts drift softly upward across the wish.', targets: [], collection: null, duration: 0, ease: 'linear' },
  { id: 'sakura', label: 'Cherry blossoms', kind: 'fx', blurb: 'Delicate pink blossoms and petals float on a spring breeze.', targets: [], collection: null, duration: 0, ease: 'linear' },
  { id: 'petals', label: 'Floating petals', kind: 'fx', blurb: 'Petals drift down the page.', targets: [], collection: null, duration: 0, ease: 'linear' },
  { id: 'butterflies', label: 'Butterflies', kind: 'fx', blurb: 'A few butterflies wander across.', targets: [], collection: null, duration: 0, ease: 'linear' },
  { id: 'fireflies', label: 'Glowing fireflies', kind: 'fx', blurb: 'Warm golden fireflies wander and twinkle softly.', targets: [], collection: null, duration: 0, ease: 'linear' },
  { id: 'bubbles', label: 'Pastel bubbles', kind: 'fx', blurb: 'Luminous soap bubbles float gently upward.', targets: [], collection: null, duration: 0, ease: 'linear' },
  { id: 'balloons', label: 'Festive balloons', kind: 'fx', blurb: 'Cheerful pastel balloons rise softly with ribbons.', targets: [], collection: null, duration: 0, ease: 'linear' },
  { id: 'lights', label: 'Light particles', kind: 'fx', blurb: 'Soft sparkles that twinkle.', targets: [], collection: null, duration: 0, ease: 'linear' },
  { id: 'confetti', label: 'Confetti', kind: 'fx', blurb: 'Paper confetti tumbling down.', targets: [], collection: null, duration: 0, ease: 'linear' },
  { id: 'snowflakes', label: 'Gentle snow', kind: 'fx', blurb: 'Delicate snowflakes drift down softly.', targets: [], collection: null, duration: 0, ease: 'linear' },
  { id: 'butterfly-flock', label: 'Butterfly flock', kind: 'fx', blurb: 'A flock drifts across the page.', targets: [], collection: 'butterfly-animation', duration: 0, ease: 'linear' },
  { id: 'butterfly-trail', label: 'Butterfly trail', kind: 'fx', blurb: 'A butterfly follows a winding path, leaving sparkles.', targets: [], collection: 'butterfly-animation', duration: 0, ease: 'linear' },
  { id: 'golden-dust', label: 'Golden dust', kind: 'fx', blurb: 'Warm specks rise slowly.', targets: [], collection: 'cinematic-animation', duration: 0, ease: 'linear' },
  { id: 'light-leak', label: 'Light leak', kind: 'fx', blurb: 'Soft warm light that drifts across, like old film.', targets: [], collection: 'cinematic-animation', duration: 0, ease: 'linear' },
];

export const PRESET_BY_ID: Record<string, AnimPreset> = Object.fromEntries(PRESETS.map((p) => [p.id, p]));
export const ENTRANCE_PRESETS = PRESETS.filter((p) => p.kind === 'entrance' || p.kind === 'ambient');
export const FX_PRESETS = PRESETS.filter((p) => p.kind === 'fx');

export const presetCollection = (id: string): string | null => PRESET_BY_ID[id]?.collection ?? null;

export function presetsFor(type: ObjType): AnimPreset[] {
  return ENTRANCE_PRESETS.filter((p) => p.targets.includes(type));
}

export function newAnim(preset: string, start = 0, textLength = 0): AnimSpec {
  const p = PRESET_BY_ID[preset];
  let duration = p?.duration ?? 900;
  if (preset === 'typewriter' && textLength > 0) duration = Math.round(Math.min(9000, Math.max(1200, textLength * 55)));
  return { preset, start, duration, ease: p?.ease ?? 'out', direction: 'up' };
}

// ---- easing ------------------------------------------------------------------------------------------------

export function ease(kind: Ease, p: number): number {
  const x = p <= 0 ? 0 : p >= 1 ? 1 : p;
  switch (kind) {
    case 'linear':
      return x;
    case 'out':
      return 1 - (1 - x) ** 3;
    case 'inOut':
      return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
    case 'spring':
      return x >= 1 ? 1 : 1 - Math.exp(-6.5 * x) * Math.cos(11 * x);
  }
}

// ---- object poses ---------------------------------------------------------------------------------------

export interface Pose {
  opacity: number;
  dx: number;
  dy: number;
  scale: number;
  rot: number;
  /** how much of the object is uncovered by a wipe; 1 means all of it */
  wipe: number;
  wipeMode: 'none' | 'x' | 'y-center';
  /** how much of a text has been typed, 0 to 1 */
  chars: number;
  /** 0 to 1, a golden glow around the object */
  glow: number;
  /** draw a ribbon at the leading edge of the wipe */
  ribbon: boolean;
}

export const IDENTITY: Pose = { opacity: 1, dx: 0, dy: 0, scale: 1, rot: 0, wipe: 1, wipeMode: 'none', chars: 1, glow: 0, ribbon: false };

const TRAVEL: Record<Direction, { x: number; y: number }> = {
  up: { x: 0, y: 1 },
  down: { x: 0, y: -1 },
  left: { x: 1, y: 0 },
  right: { x: -1, y: 0 },
};

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** The pose of an object at time t (milliseconds from the start of its page). */
export function poseAt(spec: AnimSpec | null | undefined, t: number): Pose {
  if (!spec) return IDENTITY;
  const preset = PRESET_BY_ID[spec.preset];
  if (!preset) return IDENTITY;

  if (preset.kind === 'ambient') {
    const s = (t - spec.start) / 1000;
    if (spec.preset === 'float') return { ...IDENTITY, dy: Math.sin((s * Math.PI * 2) / 4) * 12, rot: Math.sin((s * Math.PI * 2) / 5.3) * 1.6 };
    if (spec.preset === 'heartbeat') {
      const cycle = ((s % 1.8) + 1.8) % 1.8 / 1.8;
      let beat = 0;
      if (cycle < 0.18) beat = Math.sin((cycle / 0.18) * Math.PI) * 0.075;
      else if (cycle >= 0.22 && cycle < 0.4) beat = Math.sin(((cycle - 0.22) / 0.18) * Math.PI) * 0.055;
      return { ...IDENTITY, scale: 1 + beat };
    }
    if (spec.preset === 'wiggle') {
      const cycle = ((s % 2.8) + 2.8) % 2.8;
      if (cycle >= 0.78) return IDENTITY;
      const u = cycle / 0.78;
      return { ...IDENTITY, rot: Math.sin(u * Math.PI * 4) * 5.5 * (1 - u), dy: -Math.sin(u * Math.PI) * 8 };
    }
    if (spec.preset === 'sparkle-pulse') {
      const pulse = 0.5 + 0.5 * Math.sin((s * Math.PI * 2) / 3.4);
      return { ...IDENTITY, scale: 0.985 + pulse * 0.035, glow: 0.12 + pulse * 0.42 };
    }
    return { ...IDENTITY, rot: Math.sin((s * Math.PI * 2) / 3.2) * 3.6 };
  }
  if (preset.kind !== 'entrance') return IDENTITY;

  const raw = (t - spec.start) / Math.max(1, spec.duration);
  if (raw <= 0) {
    const wiped = spec.preset === 'ribbon-reveal' || spec.preset === 'photo-reveal' || spec.preset === 'unfold';
    const wipeMode = spec.preset === 'ribbon-reveal' ? 'x' : spec.preset === 'photo-reveal' || spec.preset === 'unfold' ? 'y-center' : 'none';
    return { ...IDENTITY, opacity: 0, chars: 0, wipe: wiped ? 0 : 1, wipeMode };
  }
  const p = clamp01(raw);
  const e = ease(spec.ease, p);
  switch (spec.preset) {
    case 'fade':
      return { ...IDENTITY, opacity: e };
    case 'slide': {
      const d = TRAVEL[spec.direction] ?? TRAVEL.up;
      return { ...IDENTITY, opacity: clamp01(e * 1.5), dx: d.x * 90 * (1 - e), dy: d.y * 90 * (1 - e) };
    }
    case 'zoom':
      return { ...IDENTITY, opacity: e, scale: 0.7 + 0.3 * e };
    case 'typewriter':
      return { ...IDENTITY, chars: e };
    case 'bloom':
      return { ...IDENTITY, opacity: clamp01(p * 5), scale: Math.max(0.01, e), rot: -18 * (1 - clamp01(e)) };
    case 'pop-in':
      return { ...IDENTITY, opacity: clamp01(p * 4), scale: Math.max(0.01, 0.25 + 0.75 * e), dy: 32 * (1 - e), rot: Math.sin(p * Math.PI * 2) * 8 * (1 - p) };
    case 'letter-drop':
      return { ...IDENTITY, opacity: clamp01(p * 3.5), dx: Math.sin(p * Math.PI * 2.5) * 38 * (1 - e), dy: -160 * (1 - e), scale: 0.92 + 0.08 * e, rot: Math.sin(p * Math.PI * 3) * 10 * (1 - e) };
    case 'unfold':
      return { ...IDENTITY, opacity: clamp01(p * 4), scale: 0.94 + 0.06 * e, wipe: e, wipeMode: 'y-center', glow: Math.sin(p * Math.PI) * 0.55 };
    case 'twinkle-in':
      return { ...IDENTITY, opacity: clamp01(e * 1.15), dy: 28 * (1 - e), scale: 0.85 + 0.15 * e, glow: Math.sin(p * Math.PI) * 0.85 };
    case 'swirl-in':
      return { ...IDENTITY, opacity: clamp01(p * 4), scale: Math.max(0.01, 0.2 + 0.8 * e), rot: -42 * (1 - e) };
    case 'photo-reveal':
      return { ...IDENTITY, opacity: clamp01(p * 3), scale: 1.12 - 0.12 * e, wipe: e, wipeMode: 'y-center' };
    case 'butterfly-land': {
      const wob = Math.sin(p * Math.PI * 5) * 34 * (1 - e);
      return { ...IDENTITY, opacity: clamp01(p * 4), dx: 280 * (1 - e) + wob, dy: -340 * (1 - e) + Math.cos(p * Math.PI * 4) * 18 * (1 - e), scale: 1.35 - 0.35 * e, rot: Math.sin(p * Math.PI * 6) * 14 * (1 - e) };
    }
    case 'ribbon-reveal':
      return { ...IDENTITY, opacity: clamp01(p * 10), wipe: e, wipeMode: 'x', ribbon: p < 1 };
    case 'final-reveal':
      return { ...IDENTITY, opacity: e, scale: 0.86 + 0.14 * e, glow: Math.sin(p * Math.PI) };
    default:
      return IDENTITY;
  }
}

export const entranceEnd = (spec: AnimSpec | null | undefined): number => {
  if (!spec) return 0;
  const preset = PRESET_BY_ID[spec.preset];
  return preset?.kind === 'entrance' ? spec.start + spec.duration : 0;
};

/** how long a page plays before it is at rest, plus the time it is held */
export function pageDuration(page: Pick<Page, 'objects' | 'fx' | 'hold'>): number {
  let end = 0;
  for (const o of page.objects) end = Math.max(end, entranceEnd(o.anim));
  for (const f of page.fx) end = Math.max(end, f.start + 1500);
  return Math.max(2000, end + page.hold);
}

/** the moment at which every entrance on the page has finished */
export function pageRestTime(page: Pick<Page, 'objects'>): number {
  let end = 0;
  for (const o of page.objects) end = Math.max(end, entranceEnd(o.anim));
  return end;
}

// ---- page-wide effects ----------------------------------------------------------------------------------

export interface Particle {
  kind: 'petal' | 'butterfly' | 'spark' | 'dot' | 'confetti' | 'glow' | 'heart' | 'sakura' | 'firefly' | 'bubble' | 'snowflake' | 'balloon';
  x: number;
  y: number;
  rot: number;
  scale: number;
  opacity: number;
  /** picks a colour or a shape in the renderer */
  variant: number;
  /** wing opening for butterflies, 0 (closed) to 1 (open) */
  flap: number;
}

const TAU = Math.PI * 2;

export const FX_LIMIT = 80;

/** All the particles of one effect at time t. `w` and `h` are the page size. */
export function fxParticles(fx: FxSpec, t: number, w: number, h: number): Particle[] {
  const T = (t - fx.start) / 1000;
  if (T < 0) return [];
  const fade = clamp01(T / 1.2);
  const d = Math.min(5, Math.max(1, Math.round(fx.density)));
  const scaleK = Math.min(w, h) / 1080;
  const out: Particle[] = [];
  const seed = (i: number) => rng((fx.seed * 9301 + i * 49297 + 1) >>> 0);

  switch (fx.preset) {
    case 'petals': {
      const n = 5 + d * 5;
      for (let i = 0; i < n; i++) {
        const r = seed(i);
        const speed = between(r, 30, 66) * scaleK;
        const cycle = h + 240;
        const ph = r();
        const x0 = r() * w;
        const sway = between(r, 30, 100) * scaleK;
        const freq = between(r, 0.4, 0.9);
        const spin = between(r, -70, 70);
        const rot0 = r() * 360;
        out.push({ kind: 'petal', x: x0 + Math.sin(T * freq + ph * TAU) * sway, y: ((ph * cycle + T * speed) % cycle) - 120, rot: rot0 + spin * T, scale: between(r, 0.7, 1.3) * scaleK, opacity: fade * 0.92, variant: Math.floor(r() * 3), flap: 0 });
      }
      break;
    }
    case 'confetti': {
      const n = 18 + d * 16;
      for (let i = 0; i < n; i++) {
        const r = seed(i);
        const speed = between(r, 90, 190) * scaleK;
        const cycle = h + 200;
        const ph = r();
        out.push({ kind: 'confetti', x: r() * w + Math.sin(T * between(r, 0.8, 1.8) + ph * TAU) * 40 * scaleK, y: ((ph * cycle + T * speed) % cycle) - 100, rot: r() * 360 + between(r, -260, 260) * T, scale: between(r, 0.7, 1.3) * scaleK, opacity: fade, variant: Math.floor(r() * 10), flap: 0 });
      }
      break;
    }
    case 'lights': {
      const n = 10 + d * 10;
      for (let i = 0; i < n; i++) {
        const r = seed(i);
        const x = r() * w;
        const y = r() * h;
        const tw = 0.5 + 0.5 * Math.sin(T * between(r, 0.8, 2.2) + r() * TAU);
        out.push({ kind: r() < 0.35 ? 'spark' : 'dot', x: x + Math.sin(T * 0.3 + i) * 14 * scaleK, y: y + Math.cos(T * 0.25 + i) * 10 * scaleK, rot: 0, scale: between(r, 0.5, 1.4) * (0.6 + 0.6 * tw) * scaleK, opacity: fade * (0.15 + 0.85 * tw * tw), variant: Math.floor(r() * 3), flap: 0 });
      }
      break;
    }
    case 'butterflies': {
      const n = 2 + d;
      for (let i = 0; i < n; i++) {
        const r = seed(i);
        const cx = w * between(r, 0.2, 0.8);
        const cy = h * between(r, 0.2, 0.8);
        const ax = w * between(r, 0.12, 0.3);
        const ay = h * between(r, 0.06, 0.16);
        const fx1 = between(r, 0.22, 0.4);
        const fy1 = between(r, 0.3, 0.55);
        const p1 = r() * TAU;
        const p2 = r() * TAU;
        const px = (tt: number) => cx + ax * Math.sin(tt * fx1 + p1);
        const py = (tt: number) => cy + ay * Math.sin(tt * fy1 + p2) + ay * 0.5 * Math.sin(tt * fx1 * 2.3);
        const vx = px(T + 0.05) - px(T);
        const vy = py(T + 0.05) - py(T);
        out.push({ kind: 'butterfly', x: px(T), y: py(T), rot: (Math.atan2(vy, vx) * 180) / Math.PI + 90, scale: between(r, 0.8, 1.15) * scaleK, opacity: fade, variant: Math.floor(r() * 4), flap: 0.5 + 0.5 * Math.sin(T * between(r, 11, 15) + r() * TAU) });
      }
      break;
    }
    case 'butterfly-flock': {
      const n = 4 + d * 3;
      for (let i = 0; i < n; i++) {
        const r = seed(i);
        const speed = between(r, 60, 120) * scaleK;
        const cycle = w + 420;
        const ph = r();
        const y0 = h * between(r, 0.1, 0.9);
        const amp = h * between(r, 0.02, 0.07);
        const fr = between(r, 0.5, 1.1);
        const x = ((ph * cycle + T * speed) % cycle) - 210;
        const y = y0 + amp * Math.sin(T * fr + ph * TAU);
        const dy = amp * fr * Math.cos(T * fr + ph * TAU);
        out.push({ kind: 'butterfly', x, y, rot: 90 + (Math.atan2(dy, speed) * 180) / Math.PI, scale: between(r, 0.55, 0.95) * scaleK, opacity: fade, variant: Math.floor(r() * 4), flap: 0.5 + 0.5 * Math.sin(T * between(r, 12, 17) + r() * TAU) });
      }
      break;
    }
    case 'butterfly-trail': {
      const n = Math.min(3, Math.ceil(d / 2));
      const path = (tt: number) => ({ x: w * (0.5 + 0.36 * Math.sin(tt * 0.31)), y: h * (0.5 + 0.3 * Math.sin(tt * 0.62 + 0.8)) });
      for (let i = 0; i < n; i++) {
        const off = i * 1.6;
        const a = path(T - off);
        const b = path(T - off + 0.05);
        out.push({ kind: 'butterfly', x: a.x, y: a.y, rot: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI + 90, scale: (1.1 - i * 0.15) * scaleK, opacity: fade, variant: i % 4, flap: 0.5 + 0.5 * Math.sin(T * 13 + i) });
        for (let k = 1; k <= 10; k++) {
          const q = path(T - off - k * 0.09);
          out.push({ kind: 'spark', x: q.x + Math.sin(k * 7 + i) * 8 * scaleK, y: q.y + Math.cos(k * 5 + i) * 8 * scaleK, rot: 0, scale: (1 - k / 11) * 0.9 * scaleK, opacity: fade * (1 - k / 11) * 0.9, variant: 0, flap: 0 });
        }
      }
      break;
    }
    case 'golden-dust': {
      const n = 24 + d * 12;
      for (let i = 0; i < n; i++) {
        const r = seed(i);
        const speed = between(r, 12, 34) * scaleK;
        const cycle = h + 120;
        const ph = r();
        const tw = 0.5 + 0.5 * Math.sin(T * between(r, 1, 2.6) + r() * TAU);
        out.push({ kind: 'dot', x: r() * w + Math.sin(T * 0.4 + ph * TAU) * 24 * scaleK, y: h + 60 - ((ph * cycle + T * speed) % cycle), rot: 0, scale: between(r, 0.4, 1.3) * scaleK, opacity: fade * (0.25 + 0.75 * tw), variant: 3, flap: 0 });
      }
      break;
    }
    case 'light-leak': {
      for (let i = 0; i < 3; i++) {
        const r = seed(i);
        const x = w * (0.5 + 0.55 * Math.sin(T * between(r, 0.07, 0.13) + r() * TAU));
        const y = h * (0.5 + 0.45 * Math.sin(T * between(r, 0.06, 0.11) + r() * TAU));
        out.push({ kind: 'glow', x, y, rot: 0, scale: between(r, 0.7, 1.1) * scaleK, opacity: fade * (0.28 + 0.1 * Math.sin(T * 0.5 + i)), variant: i, flap: 0 });
      }
      break;
    }
    case 'hearts': {
      const n = 7 + d * 6;
      for (let i = 0; i < n; i++) {
        const r = seed(i);
        const speed = between(r, 28, 68) * scaleK;
        const cycle = h + 220;
        const ph = r();
        const x0 = r() * w;
        const sway = between(r, 24, 72) * scaleK;
        const freq = between(r, 0.55, 1.15);
        const baseScale = between(r, 0.65, 1.3) * scaleK;
        const pulse = 0.94 + 0.08 * Math.sin(T * 2.4 + i);
        const y = h + 110 - ((ph * cycle + T * speed) % cycle);
        const edgeFade = clamp01(Math.min((y + 80) / 140, (h + 90 - y) / 140));
        out.push({
          kind: 'heart',
          x: x0 + Math.sin(T * freq + ph * TAU) * sway,
          y,
          rot: Math.sin(T * freq + ph * TAU) * 14,
          scale: baseScale * pulse,
          opacity: fade * edgeFade * between(r, 0.55, 0.9),
          variant: Math.floor(r() * 4),
          flap: 0,
        });
      }
      break;
    }
    case 'sakura': {
      const n = 7 + d * 6;
      for (let i = 0; i < n; i++) {
        const r = seed(i);
        const speedY = between(r, 26, 62) * scaleK;
        const driftX = between(r, 18, 48) * scaleK;
        const cycleY = h + 220;
        const cycleX = w + 220;
        const phY = r();
        const phX = r();
        const sway = between(r, 18, 54) * scaleK;
        const freq = between(r, 0.5, 1.0);
        const spin = between(r, -55, 55);
        const rot0 = r() * 360;
        const isFlower = r() < 0.45;
        out.push({
          kind: isFlower ? 'sakura' : 'petal',
          x: ((phX * cycleX + T * driftX) % cycleX) - 110 + Math.sin(T * freq + phY * TAU) * sway,
          y: ((phY * cycleY + T * speedY) % cycleY) - 110,
          rot: rot0 + spin * T,
          scale: between(r, isFlower ? 0.65 : 0.7, isFlower ? 1.15 : 1.25) * scaleK,
          opacity: fade * 0.9,
          variant: Math.floor(r() * 3),
          flap: 0,
        });
      }
      break;
    }
    case 'fireflies': {
      const n = 8 + d * 6;
      for (let i = 0; i < n; i++) {
        const r = seed(i);
        const cx = w * between(r, 0.1, 0.9);
        const cy = h * between(r, 0.1, 0.9);
        const ax = w * between(r, 0.05, 0.16);
        const ay = h * between(r, 0.05, 0.14);
        const fx = between(r, 0.22, 0.52);
        const fy = between(r, 0.28, 0.58);
        const p1 = r() * TAU;
        const p2 = r() * TAU;
        const tw = 0.5 + 0.5 * Math.sin(T * between(r, 0.9, 2.1) + r() * TAU);
        out.push({
          kind: 'firefly',
          x: cx + Math.sin(T * fx + p1) * ax,
          y: cy + Math.cos(T * fy + p2) * ay,
          rot: 0,
          scale: between(r, 0.65, 1.35) * (0.75 + 0.4 * tw) * scaleK,
          opacity: fade * (0.16 + 0.84 * tw * tw),
          variant: Math.floor(r() * 3),
          flap: 0,
        });
      }
      break;
    }
    case 'bubbles': {
      const n = 6 + d * 5;
      for (let i = 0; i < n; i++) {
        const r = seed(i);
        const speed = between(r, 24, 58) * scaleK;
        const cycle = h + 240;
        const ph = r();
        const x0 = r() * w;
        const sway = between(r, 20, 62) * scaleK;
        const freq = between(r, 0.45, 0.95);
        const y = h + 120 - ((ph * cycle + T * speed) % cycle);
        out.push({
          kind: 'bubble',
          x: x0 + Math.sin(T * freq + ph * TAU) * sway,
          y,
          rot: 0,
          scale: between(r, 0.65, 1.45) * scaleK,
          opacity: fade * between(r, 0.5, 0.82),
          variant: Math.floor(r() * 4),
          flap: 0,
        });
      }
      break;
    }
    case 'snowflakes': {
      const n = 12 + d * 10;
      for (let i = 0; i < n; i++) {
        const r = seed(i);
        const speed = between(r, 22, 56) * scaleK;
        const cycle = h + 200;
        const ph = r();
        const x0 = r() * w;
        const sway = between(r, 18, 60) * scaleK;
        const freq = between(r, 0.35, 0.8);
        const spin = between(r, -28, 28);
        const isFlake = r() < 0.55;
        out.push({
          kind: isFlake ? 'snowflake' : 'dot',
          x: x0 + Math.sin(T * freq + ph * TAU) * sway,
          y: ((ph * cycle + T * speed) % cycle) - 100,
          rot: isFlake ? r() * 60 + spin * T : 0,
          scale: between(r, isFlake ? 0.55 : 0.6, isFlake ? 1.15 : 1.3) * scaleK,
          opacity: fade * between(r, 0.55, 0.92),
          variant: 0,
          flap: 0,
        });
      }
      break;
    }
    case 'balloons': {
      const n = 3 + d * 2;
      for (let i = 0; i < n; i++) {
        const r = seed(i);
        const speed = between(r, 30, 62) * scaleK;
        const cycle = h + 320;
        const ph = r();
        const x0 = w * between(r, 0.08, 0.92);
        const sway = between(r, 16, 44) * scaleK;
        const freq = between(r, 0.4, 0.8);
        const y = h + 160 - ((ph * cycle + T * speed) % cycle);
        out.push({
          kind: 'balloon',
          x: x0 + Math.sin(T * freq + ph * TAU) * sway,
          y,
          rot: Math.sin(T * freq + ph * TAU) * 7,
          scale: between(r, 0.72, 1.18) * scaleK,
          opacity: fade * 0.9,
          variant: Math.floor(r() * 5),
          flap: 0,
        });
      }
      break;
    }
    default:
      break;
  }
  return out.slice(0, FX_LIMIT * 2);
}

// ---- the envelope opening (letters) ------------------------------------------------------------------------

export const ENVELOPE_TIMING = { hold: 700, flap: 1200, rise: 1400, settle: 900 } as const;
export const ENVELOPE_TOTAL = ENVELOPE_TIMING.hold + ENVELOPE_TIMING.flap + ENVELOPE_TIMING.rise + ENVELOPE_TIMING.settle;

export interface EnvelopeState {
  /** 0 closed, 1 fully open */
  flap: number;
  /** 0 letter inside, 1 letter lifted out */
  rise: number;
  /** 0 envelope fills the view, 1 the letter fills it */
  fill: number;
  done: boolean;
}

/** t is milliseconds since the person pressed "Open" */
export function envelopeState(t: number): EnvelopeState {
  const a = ENVELOPE_TIMING.hold;
  const b = a + ENVELOPE_TIMING.flap;
  const c = b + ENVELOPE_TIMING.rise;
  return {
    flap: ease('inOut', (t - a) / ENVELOPE_TIMING.flap),
    rise: ease('inOut', (t - b) / ENVELOPE_TIMING.rise),
    fill: ease('inOut', (t - c) / ENVELOPE_TIMING.settle),
    done: t >= ENVELOPE_TOTAL,
  };
}

// ---- turning a page (scrapbooks) ------------------------------------------------------------------------------

export const TURN_MS = 900;

/** the transform values for a page that is turning over its left edge, p from 0 to 1 */
export function turnTransform(p: number): { angle: number; shade: number } {
  const e = ease('inOut', p);
  return { angle: -180 * e, shade: Math.sin(e * Math.PI) };
}
