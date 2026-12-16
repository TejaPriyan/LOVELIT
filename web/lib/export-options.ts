// The choices and rules behind exporting a page as a picture, with nothing that touches the browser: how big
// the picture may be, what to put around the page when the shapes differ, and how to name the file. They live
// apart from export.ts so they can be tested without a browser.

import type { Background, ProjectDoc } from '../../shared/types.ts';

export type ExportSizeId = 'page' | 'square' | 'portrait' | 'landscape' | 'story' | 'custom';

export interface ExportSizeOption {
  id: ExportSizeId;
  label: string;
  note: string;
  w?: number;
  h?: number;
}

export const EXPORT_SIZES: ExportSizeOption[] = [
  { id: 'page', label: 'Same as the page', note: 'Exactly as it looks in the studio' },
  { id: 'square', label: 'Square', note: '1080 x 1080 pixels', w: 1080, h: 1080 },
  { id: 'portrait', label: 'Portrait', note: '1080 x 1350 pixels', w: 1080, h: 1350 },
  { id: 'landscape', label: 'Landscape', note: '1920 x 1080 pixels', w: 1920, h: 1080 },
  { id: 'story', label: 'Story', note: '1080 x 1920 pixels', w: 1080, h: 1920 },
  { id: 'custom', label: 'Custom', note: 'Choose the size yourself' },
];

export const MIN_EXPORT_SIDE = 64;
export const MAX_EXPORT_SIDE = 4096;
/** a canvas bigger than this fails in some browsers, and the file would be enormous */
const MAX_EXPORT_PIXELS = 16_000_000;

export function sizeFor(id: ExportSizeId, doc: ProjectDoc, custom?: { w: number; h: number }): { w: number; h: number } {
  if (id === 'page') return { w: doc.width, h: doc.height };
  if (id === 'custom') return { w: Math.round(custom?.w ?? doc.width), h: Math.round(custom?.h ?? doc.height) };
  const o = EXPORT_SIZES.find((s) => s.id === id);
  return { w: o?.w ?? doc.width, h: o?.h ?? doc.height };
}

/** null when the size is fine, otherwise what to change */
export function sizeProblem(size: { w: number; h: number }): string | null {
  if (!Number.isFinite(size.w) || !Number.isFinite(size.h)) return 'Enter the width and height in pixels.';
  if (size.w < MIN_EXPORT_SIDE || size.h < MIN_EXPORT_SIDE) return `Each side must be at least ${MIN_EXPORT_SIDE} pixels.`;
  if (size.w > MAX_EXPORT_SIDE || size.h > MAX_EXPORT_SIDE) return `Each side can be at most ${MAX_EXPORT_SIDE} pixels.`;
  if (size.w * size.h > MAX_EXPORT_PIXELS) return 'That picture would be too large for a browser to make. Choose a smaller size.';
  return null;
}

/** the colour that fills the space around the page when the picture has a different shape */
export function matteOf(bg: Background): string {
  switch (bg.kind) {
    case 'solid':
      return bg.color;
    case 'gradient':
      return bg.from;
    case 'texture':
    case 'pattern':
      return bg.base;
    default:
      return '#FFF8F1';
  }
}

export function fileSlug(title: string): string {
  const s = title
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return s || 'wish';
}
