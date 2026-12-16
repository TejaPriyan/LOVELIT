// Building and changing project documents. Pure functions only: nothing here touches the DOM, the
// network or the database, so the studio, the server and the tests share exactly the same rules.

import { PALETTE } from './color.ts';
import { DEFAULT_BODY_FONT } from './fonts.ts';
import { formatSize } from './formats.ts';
import { uid } from './ids.ts';
import { OCCASION_BY_ID } from './occasions.ts';
import type { AssetObj, Background, Border, FormatId, ImageObj, LetterSettings, Mode, Obj, OccasionId, Page, ProjectDoc, ShapeObj, TextObj } from './types.ts';

export const LIMITS = {
  MAX_PAGES: 30,
  MAX_OBJECTS_PER_PAGE: 200,
  MAX_TEXT_CHARS: 5000,
  MAX_TITLE_CHARS: 120,
  /** the whole saved document, as JSON */
  MAX_DOC_BYTES: 1_800_000,
  /** the page coordinate range that is accepted (objects may sit partly outside the page) */
  COORD: 20_000,
} as const;

export const defaultBackground = (): Background => ({ kind: 'solid', color: PALETTE.ivory });
export const defaultBorder = (): Border => ({ style: 'none', color: PALETTE.dustyRose, width: 4, inset: 36 });

export const defaultLetter = (): LetterSettings => ({ envelope: 'env.ivory', colors: {}, seal: 'heart', sealColor: PALETTE.dustyRose, label: '' });

export function blankPage(name = 'Page 1'): Page {
  return { id: uid('pg'), name, bg: defaultBackground(), border: defaultBorder(), cornerRadius: 0, objects: [], fx: [], caption: '', closing: false, hold: 1500 };
}

export function blankDoc(opts: { title?: string; occasion?: OccasionId; mode?: Mode; format?: FormatId } = {}): ProjectDoc {
  const occasion = opts.occasion ?? 'just-because';
  const mode = opts.mode ?? OCCASION_BY_ID[occasion]?.suggestedMode ?? 'card';
  const format = opts.format ?? (mode === 'letter' ? 'portrait' : mode === 'scrapbook' ? 'portrait' : 'square');
  const { w, h } = formatSize(format);
  return {
    v: 1,
    title: (opts.title ?? OCCASION_BY_ID[occasion]?.greeting ?? 'Untitled').slice(0, LIMITS.MAX_TITLE_CHARS),
    occasion,
    mode,
    format,
    width: w,
    height: h,
    templateId: null,
    recipient: '',
    sender: '',
    pages: [blankPage()],
    letter: defaultLetter(),
    transition: 'page-turn',
  };
}

const baseObj = (name: string) => ({ id: uid('o'), x: 0, y: 0, w: 400, h: 200, rot: 0, opacity: 1, locked: false, hidden: false, name, shadow: false, anim: null });

export function newTextObject(p: Partial<TextObj> = {}): TextObj {
  return {
    ...baseObj('Text'),
    type: 'text',
    text: 'Your words',
    font: DEFAULT_BODY_FONT,
    size: 56,
    weight: 400,
    italic: false,
    color: PALETTE.ink,
    align: 'left',
    letterSpacing: 0,
    lineHeight: 1.35,
    fill: null,
    padding: 0,
    radius: 0,
    role: 'body',
    ...p,
  };
}

export function newImageObject(p: Partial<ImageObj> = {}): ImageObj {
  return { ...baseObj('Photo'), w: 520, h: 520, type: 'image', mediaId: '', fit: 'cover', zoom: 1, panX: 0, panY: 0, frame: 'none', border: null, borderWidth: 0, radius: 0, caption: '', alt: '', ...p };
}

export function newAssetObject(p: Partial<AssetObj> & { asset: string }): AssetObj {
  return { ...baseObj('Illustration'), w: 320, h: 320, type: 'asset', flipX: false, colors: {}, ...p };
}

export function newShapeObject(p: Partial<ShapeObj> = {}): ShapeObj {
  return { ...baseObj('Shape'), w: 300, h: 300, type: 'shape', shape: 'rect', fill: PALETTE.blush, stroke: null, strokeWidth: 0, radius: 0, ...p };
}

/** A copy with a fresh id, nudged so it does not hide the original. */
export function duplicateObject(o: Obj, offset = 36): Obj {
  const c = structuredClone(o);
  c.id = uid('o');
  c.x += offset;
  c.y += offset;
  c.name = o.name;
  return c;
}

export function duplicatePage(p: Page): Page {
  const c = structuredClone(p);
  c.id = uid('pg');
  c.name = `${p.name} copy`.slice(0, 60);
  c.objects = c.objects.map((o) => ({ ...o, id: uid('o') }));
  c.fx = c.fx.map((f) => ({ ...f, id: uid('fx') }));
  return c;
}

// ---- what a document uses ------------------------------------------------------------------------------------

export function usedAssetIds(doc: ProjectDoc): string[] {
  const ids = new Set<string>();
  for (const p of doc.pages) for (const o of p.objects) if (o.type === 'asset') ids.add(o.asset);
  if (doc.mode === 'letter') ids.add(doc.letter.envelope);
  return [...ids];
}

export function usedMediaIds(doc: ProjectDoc): string[] {
  const ids = new Set<string>();
  for (const p of doc.pages) {
    if (p.bg.kind === 'image' && p.bg.mediaId) ids.add(p.bg.mediaId);
    for (const o of p.objects) if (o.type === 'image' && o.mediaId) ids.add(o.mediaId);
  }
  return [...ids];
}

export function usedPresetIds(doc: ProjectDoc): string[] {
  const ids = new Set<string>();
  for (const p of doc.pages) {
    for (const o of p.objects) if (o.anim) ids.add(o.anim.preset);
    for (const f of p.fx) ids.add(f.preset);
  }
  return [...ids];
}

export function objectCount(doc: ProjectDoc): number {
  return doc.pages.reduce((n, p) => n + p.objects.length, 0);
}

// ---- ordering ---------------------------------------------------------------------------------------------------

export type ZMove = 'front' | 'back' | 'forward' | 'backward';

/** Moves the objects with the given ids in the stacking order (the last item is on top). */
export function reorder(objects: Obj[], ids: string[], move: ZMove): Obj[] {
  const chosen = new Set(ids);
  const picked = objects.filter((o) => chosen.has(o.id));
  if (picked.length === 0) return objects;
  const rest = objects.filter((o) => !chosen.has(o.id));
  if (move === 'front') return [...rest, ...picked];
  if (move === 'back') return [...picked, ...rest];
  const out = objects.slice();
  if (move === 'forward') {
    for (let i = out.length - 2; i >= 0; i--) {
      if (chosen.has((out[i] as Obj).id) && !chosen.has((out[i + 1] as Obj).id)) [out[i], out[i + 1]] = [out[i + 1] as Obj, out[i] as Obj];
    }
  } else {
    for (let i = 1; i < out.length; i++) {
      if (chosen.has((out[i] as Obj).id) && !chosen.has((out[i - 1] as Obj).id)) [out[i], out[i - 1]] = [out[i - 1] as Obj, out[i] as Obj];
    }
  }
  return out;
}

export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= list.length) return list;
  const out = list.slice();
  const [item] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(out.length, to)), 0, item as T);
  return out;
}

/** Fill in anything a stored document might be missing (older saves, hand edits). */
export function normalizeDoc(doc: ProjectDoc): ProjectDoc {
  const d = structuredClone(doc);
  d.letter = Object.assign(defaultLetter(), d.letter);
  d.transition = d.transition ?? 'page-turn';
  d.recipient = d.recipient ?? '';
  d.sender = d.sender ?? '';
  d.pages = d.pages.map((p) => ({ ...blankPage(p.name), ...p, objects: p.objects ?? [], fx: p.fx ?? [] }));
  return d;
}
