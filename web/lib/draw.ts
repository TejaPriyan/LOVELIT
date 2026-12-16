// What the browser adds to the shared drawing engine: measuring text with the real fonts, and waiting for
// those fonts before anything is laid out. The studio, the viewer, the exporter, the video page and the
// template preview tool all use these two, so a line breaks in the same place everywhere.

import { cssFont, nearestStyle } from '../../shared/fonts.ts';
import type { Measure } from '../../shared/textlayout.ts';
import type { ProjectDoc } from '../../shared/types.ts';
import { createStore } from './store.ts';

let canvas: CanvasRenderingContext2D | null = null;
let current = '';
const cache = new Map<string, number>();
const CACHE_LIMIT = 40_000;

/** Forget measured widths. Call it when more fonts have finished loading: earlier numbers used a fallback face. */
export function resetMeasureCache(): void {
  cache.clear();
}

export const canvasMeasure: Measure = (text, f) => {
  const font = cssFont(f.key, f.weight, f.italic, f.size);
  const key = `${font}|${text}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  if (!canvas) {
    canvas = document.createElement('canvas').getContext('2d');
    if (!canvas) return text.length * f.size * 0.55;
  }
  if (current !== font) {
    canvas.font = font;
    current = font;
  }
  const w = canvas.measureText(text).width;
  if (cache.size > CACHE_LIMIT) cache.clear();
  cache.set(key, w);
  return w;
};

/** Every combination of font, weight and style a document's text uses, plus the ones the engine adds itself. */
export function facesUsed(doc: ProjectDoc): { key: string; weight: number; italic: boolean; sample: string }[] {
  const seen = new Map<string, { key: string; weight: number; italic: boolean; sample: string }>();
  const add = (key: string, weight: number, italic: boolean, sample: string) => {
    const s = nearestStyle(key, weight, italic);
    const id = `${key}|${s.weight}|${s.italic}`;
    if (!seen.has(id)) seen.set(id, { key, weight: s.weight, italic: s.italic, sample: sample.slice(0, 80) });
  };
  add('sans', 400, false, 'Add a photo');
  for (const p of doc.pages) {
    for (const o of p.objects) {
      if (o.type === 'text') add(o.font, o.weight, o.italic, o.text);
      else if (o.type === 'image' && o.frame === 'polaroid') add('chorus', 400, false, o.caption);
    }
  }
  if (doc.mode === 'letter' && doc.letter.label) add('chorus', 400, false, doc.letter.label);
  return [...seen.values()];
}

/**
 * Loads the font files a document needs. Resolves when they are ready, or after `timeoutMs` so a slow
 * connection never leaves a page blank: text is then drawn with the fallback face and re-laid out later.
 */
export async function loadFontsFor(doc: ProjectDoc, timeoutMs = 4000): Promise<boolean> {
  if (!('fonts' in document)) return true;
  const loads = facesUsed(doc).map((f) => document.fonts.load(cssFont(f.key, f.weight, f.italic, 20), f.sample || 'Aa'));
  const done = Promise.all(loads).then(() => true as const);
  const late = new Promise<false>((resolve) => setTimeout(() => resolve(false), timeoutMs));
  try {
    const ok = await Promise.race([done, late]);
    if (ok) resetMeasureCache();
    return ok;
  } catch {
    return false;
  }
}

/** Goes up by one every time a font finishes loading. Anything that lays out text depends on it, so it is drawn again. */
export const fontsVersion = createStore(0);

if (typeof document !== 'undefined' && 'fonts' in document) {
  document.fonts.addEventListener('loadingdone', () => {
    resetMeasureCache();
    fontsVersion.set((v) => v + 1);
  });
}

export const useFontsVersion = (): number => fontsVersion.use();
