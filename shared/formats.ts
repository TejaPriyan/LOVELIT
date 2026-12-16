// The canvas sizes a project can have. Sizes are in document units, which are the pixels of the
// exported picture (a 1080 x 1350 portrait exports as a 1080 x 1350 picture).

import type { FormatId } from './types.ts';

export interface FormatDef {
  id: Exclude<FormatId, 'custom'>;
  label: string;
  w: number;
  h: number;
  note: string;
}

export const FORMATS: FormatDef[] = [
  { id: 'square', label: 'Square', w: 1080, h: 1080, note: 'Feeds and chats' },
  { id: 'portrait', label: 'Portrait', w: 1080, h: 1350, note: 'Cards and letters' },
  { id: 'landscape', label: 'Landscape', w: 1920, h: 1080, note: 'Screens and slides' },
  { id: 'story', label: 'Story', w: 1080, h: 1920, note: 'Phone stories' },
];

export const MIN_SIDE = 320;
export const MAX_SIDE = 4000;
/** a video frame or picture larger than this is refused (about 4K) */
export const MAX_PIXELS = 8_300_000;

export function formatSize(format: FormatId, custom?: { w: number; h: number }): { w: number; h: number } {
  if (format === 'custom') return clampSize(custom?.w ?? 1080, custom?.h ?? 1080);
  const f = FORMATS.find((x) => x.id === format) ?? (FORMATS[1] as FormatDef);
  return { w: f.w, h: f.h };
}

export function clampSize(w: number, h: number): { w: number; h: number } {
  let cw = Math.round(Math.min(MAX_SIDE, Math.max(MIN_SIDE, Number.isFinite(w) ? w : 1080)));
  let ch = Math.round(Math.min(MAX_SIDE, Math.max(MIN_SIDE, Number.isFinite(h) ? h : 1080)));
  if (cw * ch > MAX_PIXELS) {
    const k = Math.sqrt(MAX_PIXELS / (cw * ch));
    cw = Math.floor(cw * k);
    ch = Math.floor(ch * k);
  }
  return { w: cw, h: ch };
}

export function formatLabel(w: number, h: number): string {
  const f = FORMATS.find((x) => x.w === w && x.h === h);
  return f ? f.label : `Custom ${w} x ${h}`;
}
