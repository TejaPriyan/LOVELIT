// Turning a page of a wish into a picture file, in the browser. The page is drawn by the same renderer as
// everywhere else; to make a file, everything it refers to (the fonts, the paper textures, the photos) is put
// inside the drawing first, because a drawing that is turned into a picture cannot load anything from outside.

import { REST, renderEnvelopeSvg, renderPageSvg, type RenderContext } from '../../shared/render.ts';
import { faceFor, fontDef } from '../../shared/fonts.ts';
import type { Background, EmbeddedAsset, ProjectDoc } from '../../shared/types.ts';
import { facesUsed, loadFontsFor } from './draw.ts';
import { matteOf } from './export-options.ts';
import { contextFor } from './PageSvg.tsx';

export { EXPORT_SIZES, MAX_EXPORT_SIDE, MIN_EXPORT_SIDE, fileSlug, matteOf, sizeFor, sizeProblem, type ExportSizeId, type ExportSizeOption } from './export-options.ts';

export interface ExportInput {
  doc: ProjectDoc;
  assets: Record<string, EmbeddedAsset>;
  media: RenderContext['media'];
}

export type ExportScene = { kind: 'page'; page: number } | { kind: 'envelope' };

export class ExportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExportError';
  }
}

const decodeEntities = (s: string): string => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('read failed'));
    r.readAsDataURL(blob);
  });
}

const cache = new Map<string, Promise<string>>();
const EXPORT_CACHE_MAX = 30;

/** Clears cached data URLs (for example after photos change). */
export function clearExportCache(): void {
  cache.clear();
}

/** A file from this site as a data URL. Large pictures are made smaller first: the file never needs more than a page's worth. */
function dataUrlOf(url: string, maxEdge: number): Promise<string> {
  const key = `${url}|${maxEdge}`;
  let hit = cache.get(key);
  if (hit) {
    // refresh LRU order
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  hit = (async () => {
    const res = await fetch(url, { credentials: 'same-origin' });
    if (!res.ok) throw new Error(`${res.status}`);
    let blob = await res.blob();
    if (maxEdge > 0 && /^image\/(jpeg|png|webp)$/.test(blob.type)) {
      try {
        const bitmap = await createImageBitmap(blob);
        const k = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
        if (k < 1) {
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(bitmap.width * k));
          c.height = Math.max(1, Math.round(bitmap.height * k));
          c.getContext('2d')?.drawImage(bitmap, 0, 0, c.width, c.height);
          const type = blob.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
          const smaller = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, type, 0.92));
          if (smaller) blob = smaller;
        }
        bitmap.close();
      } catch {
        // keep the original: it will be drawn at full size
      }
    }
    return blobToDataUrl(blob);
  })();
  if (cache.size >= EXPORT_CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, hit);
  hit.catch(() => cache.delete(key));
  return hit;
}

async function fontCss(doc: ProjectDoc): Promise<string> {
  const rules: string[] = [];
  const done = new Set<string>();
  for (const f of facesUsed(doc)) {
    const face = faceFor(f.key, f.weight, f.italic);
    if (!face || done.has(face.file)) continue;
    done.add(face.file);
    try {
      const data = await dataUrlOf(`/fonts/${face.file}`, 0);
      const w = Array.isArray(face.weight) ? `${face.weight[0]} ${face.weight[1]}` : String(face.weight);
      rules.push(`@font-face{font-family:'${fontDef(f.key).family}';font-style:${face.italic ? 'italic' : 'normal'};font-weight:${w};src:url(${data}) format('woff')}`);
    } catch {
      // the picture is still made; that face is drawn with the next one in its stack
    }
  }
  return rules.join('');
}

/** The drawing of a page or envelope as one self-contained SVG, and anything that could not be included. */
export async function svgFor(input: ExportInput, scene: ExportScene): Promise<{ svg: string; warnings: string[] }> {
  const { doc, assets, media } = input;
  await loadFontsFor(doc, 6000);
  const rc = contextFor(doc, assets, media, 'ex', 'view');
  let svg = scene.kind === 'page' ? renderPageSvg(rc, scene.page, REST) : renderEnvelopeSvg(rc, { flap: 0, rise: 0, fill: 0 });

  const urls = new Set<string>();
  for (const m of svg.matchAll(/<image\b[^>]*?\bhref="([^"]+)"/g)) if (m[1]) urls.add(decodeEntities(m[1]));
  const inlined = new Map<string, string>();
  let missing = 0;
  await Promise.all(
    [...urls].map(async (u) => {
      try {
        inlined.set(u, await dataUrlOf(u, 2600));
      } catch {
        missing += 1;
        // a transparent pixel: the picture is left out and the rest of the page is still made
        inlined.set(u, 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7');
      }
    }),
  );
  svg = svg.replace(/(<image\b[^>]*?\bhref=")([^"]+)(")/g, (_all, a: string, u: string, b: string) => `${a}${inlined.get(decodeEntities(u)) ?? u}${b}`);
  const css = await fontCss(doc);
  if (css) svg = svg.replace('<defs>', `<defs><style>${css}</style>`);
  const warnings = missing > 0 ? [`${missing} ${missing === 1 ? 'picture' : 'pictures'} could not be loaded and ${missing === 1 ? 'is' : 'are'} missing from the file.`] : [];
  return { svg, warnings };
}

export interface RenderOptions {
  size: { w: number; h: number };
  /** fill behind the page; leave out to keep the space around a page with rounded corners (or a different shape) transparent */
  matte?: string;
}

export async function renderToCanvas(input: ExportInput, scene: ExportScene, opts: RenderOptions): Promise<{ canvas: HTMLCanvasElement; warnings: string[] }> {
  const { doc } = input;
  const { svg, warnings } = await svgFor(input, scene);
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch {
      throw new ExportError('The page could not be drawn by this browser. Try again, or use a different browser.');
    }
    const { w, h } = opts.size;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext('2d');
    if (!g) throw new ExportError('This browser could not make a picture of that size. Try a smaller one.');
    if (opts.matte) {
      g.fillStyle = opts.matte;
      g.fillRect(0, 0, w, h);
    }
    const k = Math.min(w / doc.width, h / doc.height);
    const dw = doc.width * k;
    const dh = doc.height * k;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
    return { canvas, warnings };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function canvasToBlob(canvas: HTMLCanvasElement, type: 'image/png' | 'image/jpeg', quality = 0.92): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new ExportError('This browser could not save that picture. Try a smaller size.'))), type, quality);
  });
}

/** The picture shown when the link is shared in a message: the first page, or the closed envelope for a letter. */
export async function sharePreview(input: ExportInput): Promise<string> {
  const first = input.doc.pages[0];
  const scene: ExportScene = input.doc.mode === 'letter' ? { kind: 'envelope' } : { kind: 'page', page: 0 };
  const { canvas } = await renderToCanvas(input, scene, { size: { w: 1200, h: 630 }, matte: first ? matteOf(first.bg) : '#FFF8F1' });
  const blob = await canvasToBlob(canvas, 'image/jpeg', 0.86);
  return blobToDataUrl(blob);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
