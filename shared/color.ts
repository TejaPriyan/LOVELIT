// Small colour helpers. Colours in documents are always '#rrggbb' or '#rrggbbaa'.

export const COLOR_PATTERN = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/;

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

export function isColor(v: unknown): v is string {
  return typeof v === 'string' && COLOR_PATTERN.test(v);
}

export function parseColor(hex: string): Rgba {
  const h = hex.replace('#', '');
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
  return { r: n(0), g: n(2), b: n(4), a: h.length >= 8 ? n(6) / 255 : 1 };
}

const two = (v: number) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');

export function toHex({ r, g, b, a }: Rgba): string {
  return `#${two(r)}${two(g)}${two(b)}${a < 1 ? two(a * 255) : ''}`;
}

/** t = 0 gives a, t = 1 gives b */
export function mix(a: string, b: string, t: number): string {
  const x = parseColor(a);
  const y = parseColor(b);
  return toHex({ r: x.r + (y.r - x.r) * t, g: x.g + (y.g - x.g) * t, b: x.b + (y.b - x.b) * t, a: x.a + (y.a - x.a) * t });
}

export const lighten = (c: string, t: number) => mix(c, '#ffffff', t);
export const darken = (c: string, t: number) => mix(c, '#000000', t);

export function withAlpha(c: string, a: number): string {
  const p = parseColor(c);
  return toHex({ ...p, a: Math.max(0, Math.min(1, a)) });
}

/** WCAG relative luminance */
export function luminance(c: string): number {
  const { r, g, b } = parseColor(c);
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** dark ink on a light colour, ivory on a dark one */
export function readableOn(bg: string, ink = '#30262C', paper = '#FFF8F1'): string {
  return contrast(bg, ink) >= contrast(bg, paper) ? ink : paper;
}

/** hue shift and saturation scale, for generating tints of a palette colour */
export function tone(c: string, opts: { lightness?: number; saturation?: number } = {}): string {
  const { r, g, b, a } = parseColor(c);
  const mx = Math.max(r, g, b) / 255;
  const mn = Math.min(r, g, b) / 255;
  let l = (mx + mn) / 2;
  const d = mx - mn;
  let s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d !== 0) {
    if (mx === r / 255) h = (((g - b) / 255 / d) % 6 + 6) % 6;
    else if (mx === g / 255) h = (b - r) / 255 / d + 2;
    else h = (r - g) / 255 / d + 4;
    h *= 60;
  }
  l = Math.max(0, Math.min(1, l + (opts.lightness ?? 0)));
  s = Math.max(0, Math.min(1, s * (1 + (opts.saturation ?? 0))));
  const c2 = (1 - Math.abs(2 * l - 1)) * s;
  const x = c2 * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c2 / 2;
  const [r1, g1, b1] = h < 60 ? [c2, x, 0] : h < 120 ? [x, c2, 0] : h < 180 ? [0, c2, x] : h < 240 ? [0, x, c2] : h < 300 ? [x, 0, c2] : [c2, 0, x];
  return toHex({ r: (r1 + m) * 255, g: (g1 + m) * 255, b: (b1 + m) * 255, a });
}

/** the palette every part of LOVELIT starts from */
export const PALETTE = {
  ivory: '#FFF8F1',
  blush: '#F4DCE3',
  dustyRose: '#C98799',
  deepRose: '#8B4F63',
  sage: '#DDE8D6',
  lavender: '#E9E0F4',
  paper: '#EAD9C5',
  ink: '#30262C',
} as const;
