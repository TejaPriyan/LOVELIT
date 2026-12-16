// Changes to a project, as plain functions: each takes a document and returns a new one, sharing everything
// that did not change. Nothing here touches the page or the network, so the editor, the tests and anything
// else can use the same rules. Every function returns the very same document when there is nothing to do,
// which is how the editor knows not to add an undo step.

import { alignDelta, boundsOf, unionBounds, type AlignTo, type Rect } from '../../shared/geometry.ts';
import { clampSize, formatSize } from '../../shared/formats.ts';
import { uid } from '../../shared/ids.ts';
import { LIMITS, blankPage, duplicateObject, duplicatePage, moveItem, reorder, type ZMove } from '../../shared/scene.ts';
import { layoutText, type Measure } from '../../shared/textlayout.ts';
import type { FormatId, Obj, Page, ProjectDoc, TextObj } from '../../shared/types.ts';

export type ObjPatch = Record<string, unknown>;

export function mapPage(doc: ProjectDoc, index: number, fn: (page: Page) => Page): ProjectDoc {
  const page = doc.pages[index];
  if (!page) return doc;
  const next = fn(page);
  if (next === page) return doc;
  return { ...doc, pages: doc.pages.map((p, i) => (i === index ? next : p)) };
}

/** Apply `fn` to the chosen objects of one page. `ids` of `null` means every object. */
export function mapObjects(doc: ProjectDoc, index: number, ids: readonly string[] | null, fn: (o: Obj) => Obj): ProjectDoc {
  const chosen = ids ? new Set(ids) : null;
  return mapPage(doc, index, (page) => {
    let changed = false;
    const objects = page.objects.map((o) => {
      if (chosen && !chosen.has(o.id)) return o;
      const next = fn(o);
      if (next !== o) changed = true;
      return next;
    });
    return changed ? { ...page, objects } : page;
  });
}

const sameValue = (a: unknown, b: unknown): boolean => a === b || (typeof a === 'object' && a !== null && JSON.stringify(a) === JSON.stringify(b));

/** Set some fields on the chosen objects. Nothing changes when every field already has that value. */
export function patchObjects(doc: ProjectDoc, index: number, ids: readonly string[], patch: ObjPatch): ProjectDoc {
  return mapObjects(doc, index, ids, (o) => {
    const rec = o as unknown as Record<string, unknown>;
    if (Object.entries(patch).every(([k, v]) => sameValue(rec[k], v))) return o;
    return { ...o, ...patch } as Obj;
  });
}

export function setPageProps(doc: ProjectDoc, index: number, patch: Partial<Page>): ProjectDoc {
  return mapPage(doc, index, (page) => {
    const rec = page as unknown as Record<string, unknown>;
    if (Object.entries(patch).every(([k, v]) => sameValue(rec[k], v))) return page;
    return { ...page, ...patch };
  });
}

export const canAddObject = (doc: ProjectDoc, index: number, count = 1): boolean => (doc.pages[index]?.objects.length ?? 0) + count <= LIMITS.MAX_OBJECTS_PER_PAGE;

export function addObjects(doc: ProjectDoc, index: number, objs: Obj[]): ProjectDoc {
  if (objs.length === 0 || !canAddObject(doc, index, objs.length)) return doc;
  return mapPage(doc, index, (page) => ({ ...page, objects: [...page.objects, ...objs] }));
}

export function removeObjects(doc: ProjectDoc, index: number, ids: readonly string[]): ProjectDoc {
  const gone = new Set(ids);
  return mapPage(doc, index, (page) => {
    const objects = page.objects.filter((o) => !gone.has(o.id));
    return objects.length === page.objects.length ? page : { ...page, objects };
  });
}

export function reorderObjects(doc: ProjectDoc, index: number, ids: readonly string[], move: ZMove): ProjectDoc {
  return mapPage(doc, index, (page) => {
    const objects = reorder(page.objects, [...ids], move);
    return objects.every((o, i) => o === page.objects[i]) ? page : { ...page, objects };
  });
}

/** Move an object to a given place in the stacking order (used by the layer list). */
export function moveObjectTo(doc: ProjectDoc, index: number, id: string, to: number): ProjectDoc {
  return mapPage(doc, index, (page) => {
    const from = page.objects.findIndex((o) => o.id === id);
    if (from < 0) return page;
    const objects = moveItem(page.objects, from, to);
    return objects === page.objects ? page : { ...page, objects };
  });
}

export function duplicateObjects(doc: ProjectDoc, index: number, ids: readonly string[]): { doc: ProjectDoc; ids: string[] } {
  const page = doc.pages[index];
  if (!page) return { doc, ids: [] };
  const chosen = new Set(ids);
  const copies = page.objects.filter((o) => chosen.has(o.id)).map((o) => duplicateObject(o));
  if (copies.length === 0 || !canAddObject(doc, index, copies.length)) return { doc, ids: [] };
  return { doc: addObjects(doc, index, copies), ids: copies.map((c) => c.id) };
}

/** Move whole objects by an amount. Locked objects stay where they are. */
export function moveObjects(doc: ProjectDoc, index: number, ids: readonly string[], dx: number, dy: number): ProjectDoc {
  if (dx === 0 && dy === 0) return doc;
  return mapObjects(doc, index, ids, (o) => (o.locked ? o : { ...o, x: o.x + dx, y: o.y + dy }));
}

export function alignObjects(doc: ProjectDoc, index: number, ids: readonly string[], to: AlignTo, toPage: boolean): ProjectDoc {
  const page = doc.pages[index];
  if (!page) return doc;
  const chosen = page.objects.filter((o) => ids.includes(o.id) && !o.locked);
  if (chosen.length === 0) return doc;
  const frame: Rect = toPage || chosen.length === 1 ? { x: 0, y: 0, w: doc.width, h: doc.height } : (unionBounds(chosen.map((o) => boundsOf(o))) as Rect);
  const deltas = new Map(chosen.map((o) => [o.id, alignDelta(boundsOf(o), to, frame)]));
  return mapObjects(doc, index, [...deltas.keys()], (o) => {
    const d = deltas.get(o.id);
    return d && (d.x !== 0 || d.y !== 0) ? { ...o, x: o.x + d.x, y: o.y + d.y } : o;
  });
}

/** Evenly spaces 3 or more unlocked objects between the outermost two along an axis. */
export function distributeObjects(doc: ProjectDoc, index: number, ids: readonly string[], axis: 'x' | 'y'): ProjectDoc {
  const page = doc.pages[index];
  if (!page) return doc;
  const chosen = page.objects.filter((o) => ids.includes(o.id) && !o.locked);
  if (chosen.length < 3) return doc;
  const items = chosen
    .map((o) => ({ o, b: boundsOf(o) }))
    .sort((a, b) => (axis === 'x' ? a.b.x + a.b.w / 2 - (b.b.x + b.b.w / 2) : a.b.y + a.b.h / 2 - (b.b.y + b.b.h / 2)));
  const first = items[0]!;
  const last = items[items.length - 1]!;
  const totalSpan = axis === 'x' ? last.b.x + last.b.w - first.b.x : last.b.y + last.b.h - first.b.y;
  const sumSize = items.reduce((s, it) => s + (axis === 'x' ? it.b.w : it.b.h), 0);
  const gap = (totalSpan - sumSize) / (items.length - 1);
  let cursor = axis === 'x' ? first.b.x + first.b.w + gap : first.b.y + first.b.h + gap;
  const deltas = new Map<string, { x: number; y: number }>();
  for (let i = 1; i < items.length - 1; i++) {
    const it = items[i]!;
    if (axis === 'x') {
      deltas.set(it.o.id, { x: Math.round((cursor - it.b.x) * 10) / 10, y: 0 });
      cursor += it.b.w + gap;
    } else {
      deltas.set(it.o.id, { x: 0, y: Math.round((cursor - it.b.y) * 10) / 10 });
      cursor += it.b.h + gap;
    }
  }
  return mapObjects(doc, index, [...deltas.keys()], (o) => {
    const d = deltas.get(o.id);
    return d && (d.x !== 0 || d.y !== 0) ? { ...o, x: o.x + d.x, y: o.y + d.y } : o;
  });
}

/** Where to put a new object so it sits in the middle of the page, stepping aside from what is already there. */
export function placeInMiddle(doc: ProjectDoc, index: number, o: Obj): Obj {
  const page = doc.pages[index];
  let x = (doc.width - o.w) / 2;
  let y = (doc.height - o.h) / 2;
  let step = 0;
  while (page && step < 8 && page.objects.some((p) => Math.abs(p.x - x) < 8 && Math.abs(p.y - y) < 8)) {
    x += 36;
    y += 36;
    step++;
  }
  return { ...o, x: Math.round(x), y: Math.round(y) };
}

/** Largest size (keeping the shape) that fits in a fraction of the page. */
export function fitInside(doc: ProjectDoc, w: number, h: number, fraction = 0.5): { w: number; h: number } {
  const k = Math.min((doc.width * fraction) / w, (doc.height * fraction) / h);
  return { w: Math.max(24, Math.round(w * k)), h: Math.max(24, Math.round(h * k)) };
}

// ---- text ------------------------------------------------------------------------------------------------

/** The box height a text object needs for its words. */
export const textHeight = (o: TextObj, measure: Measure): number => Math.ceil(layoutText(o, measure).height);

/** Grow a text box when its words no longer fit. It never shrinks a box the person made taller on purpose. */
export function growToFit(o: TextObj, measure: Measure): TextObj {
  const need = textHeight(o, measure);
  return need > o.h + 0.5 ? { ...o, h: need } : o;
}

// ---- pages -----------------------------------------------------------------------------------------------

export function addPageAfter(doc: ProjectDoc, index: number): { doc: ProjectDoc; index: number } {
  if (doc.pages.length >= LIMITS.MAX_PAGES) return { doc, index };
  const base = doc.pages[index];
  const page = blankPage(`Page ${doc.pages.length + 1}`);
  // a new page starts with the same look as the one before it, but empty
  if (base) {
    page.bg = structuredClone(base.bg);
    page.border = structuredClone(base.border);
    page.cornerRadius = base.cornerRadius;
  }
  const pages = [...doc.pages.slice(0, index + 1), page, ...doc.pages.slice(index + 1)];
  return { doc: { ...doc, pages }, index: index + 1 };
}

export function duplicatePageAt(doc: ProjectDoc, index: number): { doc: ProjectDoc; index: number } {
  const page = doc.pages[index];
  if (!page || doc.pages.length >= LIMITS.MAX_PAGES) return { doc, index };
  const pages = [...doc.pages.slice(0, index + 1), duplicatePage(page), ...doc.pages.slice(index + 1)];
  return { doc: { ...doc, pages }, index: index + 1 };
}

export function removePageAt(doc: ProjectDoc, index: number): { doc: ProjectDoc; index: number } {
  if (doc.pages.length <= 1 || !doc.pages[index]) return { doc, index };
  const pages = doc.pages.filter((_, i) => i !== index);
  return { doc: { ...doc, pages }, index: Math.min(index, pages.length - 1) };
}

export function movePage(doc: ProjectDoc, from: number, to: number): ProjectDoc {
  const pages = moveItem(doc.pages, from, to);
  return pages === doc.pages ? doc : { ...doc, pages };
}

/** Copy one page's look (background, border, corners) to every page. */
export function applyLookToAll(doc: ProjectDoc, index: number): ProjectDoc {
  const from = doc.pages[index];
  if (!from) return doc;
  return { ...doc, pages: doc.pages.map((p) => (p === from ? p : { ...p, bg: structuredClone(from.bg), border: structuredClone(from.border), cornerRadius: from.cornerRadius })) };
}

// ---- size ------------------------------------------------------------------------------------------------

/**
 * Change the size of the page. Everything is scaled by the same amount (so shapes keep their proportions)
 * and the composition is centred on the new page; backgrounds simply fill it.
 */
export function resizePage(doc: ProjectDoc, format: FormatId, custom?: { w: number; h: number }): ProjectDoc {
  const size = format === 'custom' ? clampSize(custom?.w ?? doc.width, custom?.h ?? doc.height) : formatSize(format);
  if (size.w === doc.width && size.h === doc.height && format === doc.format) return doc;
  const s = Math.min(size.w / doc.width, size.h / doc.height);
  const ox = (size.w - doc.width * s) / 2;
  const oy = (size.h - doc.height * s) / 2;
  const r = (v: number) => Math.round(v * 10) / 10;
  const scaleObj = (o: Obj): Obj => {
    const next = { ...o, x: r(o.x * s + ox), y: r(o.y * s + oy), w: r(o.w * s), h: r(o.h * s) } as Obj;
    if (next.type === 'text') {
      next.size = r(next.size * s);
      next.padding = r(next.padding * s);
      next.radius = r(next.radius * s);
    } else if (next.type === 'image') {
      next.borderWidth = r(next.borderWidth * s);
      next.radius = r(next.radius * s);
    } else if (next.type === 'shape') {
      next.strokeWidth = r(next.strokeWidth * s);
      next.radius = r(next.radius * s);
    }
    return next;
  };
  return {
    ...doc,
    format,
    width: size.w,
    height: size.h,
    pages: doc.pages.map((p) => ({
      ...p,
      objects: p.objects.map(scaleObj),
      cornerRadius: r(p.cornerRadius * s),
      border: { ...p.border, width: r(p.border.width * s), inset: r(p.border.inset * s) },
    })),
  };
}

/** A page's objects with fresh ids (for pasting into another page, or the same one again). */
export function cloneObjects(objs: readonly Obj[], offset = 0): Obj[] {
  return objs.map((o) => ({ ...structuredClone(o), id: uid('o'), x: o.x + offset, y: o.y + offset }));
}

/** After a picture is deleted: every frame on every page that held it becomes an empty frame again. */
export function clearMedia(doc: ProjectDoc, mediaId: string): ProjectDoc {
  let changed = false;
  const pages = doc.pages.map((p) => {
    let touched = false;
    const bg = p.bg.kind === 'image' && p.bg.mediaId === mediaId ? ((touched = true), { ...p.bg, mediaId: '' }) : p.bg;
    const objects = p.objects.map((o) => (o.type === 'image' && o.mediaId === mediaId ? ((touched = true), { ...o, mediaId: '' }) : o));
    if (!touched) return p;
    changed = true;
    return { ...p, bg, objects };
  });
  return changed ? { ...doc, pages } : doc;
}
