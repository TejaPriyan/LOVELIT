// Extracts a harmonious pastel palette from a photo in the browser so the page background,
// accent border and readable ink text complement the picture automatically.

import { darken, lighten } from '../../shared/color.ts';

export interface MagicPalette {
  /** light soft background start colour */
  bgFrom: string;
  /** slightly warmer/deeper background end colour */
  bgTo: string;
  /** accent border / decoration colour */
  accent: string;
  /** high-contrast readable ink colour */
  ink: string;
}

const hex = (r: number, g: number, b: number): string =>
  `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase()}`;

function saturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

/** Reads pixels from a same-origin image URL and derives a soft LOVELIT-ready colour palette. */
export async function extractPaletteFromUrl(url: string): Promise<MagicPalette> {
  const res = await fetch(url, { credentials: 'same-origin' });
  if (!res.ok) throw new Error('Could not read the photo.');
  const blob = await res.blob();
  const bitmap = await createImageBitmap(blob);
  try {
    const size = 48;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');
    ctx.drawImage(bitmap, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size).data;

    // Quantise pixels into coarse RGB buckets, weighting mildly saturated mid-tones higher for accents
    const buckets = new Map<string, { r: number; g: number; b: number; w: number }>();
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3] ?? 255;
      if (a < 128) continue;
      const r = data[i] ?? 0;
      const g = data[i + 1] ?? 0;
      const b = data[i + 2] ?? 0;
      const key = `${r >> 5},${g >> 5},${b >> 5}`;
      const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      const sat = saturation(r, g, b);
      // Avoid pure black/white dominating the accent colour
      const weight = 0.4 + sat * 2.2 * (1 - Math.abs(lum - 0.5) * 1.4);
      const cur = buckets.get(key);
      if (cur) {
        cur.r += r * weight;
        cur.g += g * weight;
        cur.b += b * weight;
        cur.w += weight;
      } else {
        buckets.set(key, { r: r * weight, g: g * weight, b: b * weight, w: weight });
      }
    }

    const sorted = [...buckets.values()].filter((x) => x.w > 0).sort((a, b) => b.w - a.w);
    const top = sorted[0];
    if (!top) {
      return { bgFrom: '#FFF8F1', bgTo: '#F4DCE3', accent: '#C98799', ink: '#30262C' };
    }
    const primary = hex(top.r / top.w, top.g / top.w, top.b / top.w);
    const second = sorted.find((b) => {
      const dr = b.r / b.w - top.r / top.w;
      const dg = b.g / b.w - top.g / top.w;
      const db = b.b / b.w - top.b / top.w;
      return Math.hypot(dr, dg, db) > 65;
    });
    const secondary = second ? hex(second.r / second.w, second.g / second.w, second.b / second.w) : primary;

    return {
      bgFrom: lighten(primary, 0.86),
      bgTo: lighten(secondary, 0.74),
      accent: darken(primary, 0.08),
      ink: darken(primary, 0.76),
    };
  } finally {
    bitmap.close();
  }
}
