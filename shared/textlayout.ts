// Lays text out inside its box: wraps words to the width, places each line's baseline, and reports
// how tall the text is. It needs a way to measure a piece of text; in the browser that is the canvas,
// in tests a rough estimate (see approxMeasure).

import { fontDef } from './fonts.ts';
import type { TextObj } from './types.ts';

export interface FontSpec {
  key: string;
  weight: number;
  italic: boolean;
  size: number;
}

/** width of `text` in pixels at the given font, without letter spacing */
export type Measure = (text: string, font: FontSpec) => number;

export interface LaidLine {
  text: string;
  /** distance from the left edge of the content area, which depends on the alignment */
  x: number;
  width: number;
  /** distance from the top of the box (padding included) down to this line's baseline */
  baseline: number;
}

export interface TextLayout {
  lines: LaidLine[];
  /** the box height the text needs, padding included */
  height: number;
  lineHeight: number;
  /** number of characters across all lines (for the typing animation) */
  chars: number;
  letterSpacing: number;
}

type LayoutInput = Pick<TextObj, 'text' | 'font' | 'size' | 'weight' | 'italic' | 'align' | 'letterSpacing' | 'lineHeight' | 'padding' | 'w'>;

const graphemes = (s: string): string[] => {
  const seg = (globalThis as { Intl?: { Segmenter?: typeof Intl.Segmenter } }).Intl?.Segmenter;
  return seg ? [...new seg(undefined, { granularity: 'grapheme' }).segment(s)].map((x) => x.segment) : [...s];
};

/** a rough width, good enough for tests and for the moment before fonts have loaded */
export const approxMeasure: Measure = (text, f) => {
  const d = fontDef(f.key);
  // every character of a typewriter face is the same width, capitals and spaces included
  if (d.kind === 'mono') return [...text].length * d.avg * f.size;
  let w = 0;
  for (const ch of text) {
    if (ch === ' ') w += 0.28;
    else if (/[A-Z]/.test(ch)) w += d.avg * 1.2;
    else if (/[iljtf.,;:'!|]/.test(ch)) w += d.avg * 0.55;
    else if (/[mw]/.test(ch)) w += d.avg * 1.45;
    else w += d.avg;
  }
  return w * f.size * (f.weight >= 600 ? 1.05 : 1);
};

export function layoutText(o: LayoutInput, measure: Measure): TextLayout {
  const font: FontSpec = { key: o.font, weight: o.weight, italic: o.italic, size: o.size };
  const d = fontDef(o.font);
  const ls = (o.letterSpacing / 1000) * o.size;
  const lh = Math.max(o.size * 0.8, o.lineHeight * o.size);
  const avail = Math.max(1, o.w - o.padding * 2);
  const width = (s: string) => measure(s, font) + ls * graphemes(s).length;

  const lines: string[] = [];
  for (const para of o.text.split('\n')) {
    if (para.trim() === '') {
      lines.push('');
      continue;
    }
    let current = '';
    for (const word of para.split(/(?<=\s)/)) {
      // `word` keeps its trailing space so spaces are measured where they fall
      const candidate = current + word;
      if (current === '' || width(candidate.trimEnd()) <= avail) {
        current = candidate;
        if (width(current.trimEnd()) > avail) {
          // a single word wider than the box: break it between characters
          const parts: string[] = [];
          let piece = '';
          for (const g of graphemes(current)) {
            if (piece !== '' && width(piece + g) > avail) {
              parts.push(piece);
              piece = g;
            } else piece += g;
          }
          current = piece;
          lines.push(...parts);
        }
      } else {
        lines.push(current.trimEnd());
        current = word;
        if (width(current.trimEnd()) > avail) {
          const parts: string[] = [];
          let piece = '';
          for (const g of graphemes(current)) {
            if (piece !== '' && width(piece + g) > avail) {
              parts.push(piece);
              piece = g;
            } else piece += g;
          }
          current = piece;
          lines.push(...parts);
        }
      }
    }
    lines.push(current.trimEnd());
  }
  if (lines.length === 0) lines.push('');

  const half = (lh - (d.asc + d.desc) * o.size) / 2;
  let chars = 0;
  const laid = lines.map((text, i) => {
    const w = text === '' ? 0 : width(text) - ls; // no spacing after the last letter
    const x = o.align === 'left' ? 0 : o.align === 'center' ? (avail - w) / 2 : avail - w;
    chars += graphemes(text).length;
    return { text, x: o.padding + x, width: w, baseline: o.padding + i * lh + half + d.asc * o.size };
  });
  return { lines: laid, height: Math.ceil(o.padding * 2 + lines.length * lh), lineHeight: lh, chars, letterSpacing: ls };
}

/** the part of each line that has been typed after `fraction` (0 to 1) of the text */
export function typedLines(layout: TextLayout, fraction: number): string[] {
  if (fraction >= 1) return layout.lines.map((l) => l.text);
  let left = Math.floor(layout.chars * Math.max(0, fraction));
  return layout.lines.map((l) => {
    if (left <= 0) return '';
    const g = graphemes(l.text);
    const take = Math.min(left, g.length);
    left -= take;
    return g.slice(0, take).join('');
  });
}
