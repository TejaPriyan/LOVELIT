// A small toolkit for writing the built-in templates as code. Each helper returns a finished object of
// the document model (shared/types.ts), with ids that are the same on every build, so the generated
// JSON only changes when a template really changes.

import { allDrafts } from '../art/index.ts';
import { newAnim } from '../shared/anim.ts';
import { PALETTE } from '../shared/color.ts';
import { DEFAULT_BODY_FONT } from '../shared/fonts.ts';
import { formatSize } from '../shared/formats.ts';
import { hashSeed } from '../shared/random.ts';
import { defaultBorder, defaultLetter, newAssetObject, newImageObject, newShapeObject, newTextObject } from '../shared/scene.ts';
import { approxMeasure, layoutText } from '../shared/textlayout.ts';
import type { AnimSpec, Align, AssetObj, Background, Border, Ease, FormatId, FxSpec, ImageFrame, ImageObj, LetterSettings, Mode, Obj, OccasionId, Page, ProjectDoc, ShapeObj, TemplateMeta, TextObj, TextRole } from '../shared/types.ts';

const DRAFTS = new Map(allDrafts().map((d) => [d.id, d]));

export const C = { ...PALETTE, butter: '#F2C14E', leaf: '#7C9A6D', night: '#1F2347', plum: '#2E1F2B', gold: '#F6D58A', coral: '#E58E6F', cream: '#FFFDF8' };

/** Hands out ids that are unique inside one document and the same on every build. */
export class Ctx {
  private n = 0;
  readonly tid: string;
  readonly W: number;
  readonly H: number;
  constructor(tid: string, W: number, H: number) {
    this.tid = tid;
    this.W = W;
    this.H = H;
  }
  id(kind: string): string {
    this.n += 1;
    return `${kind}${this.n}`;
  }
}

export function an(preset: string, start: number, o: { duration?: number; ease?: Ease; direction?: AnimSpec['direction']; textLength?: number } = {}): AnimSpec {
  const a = newAnim(preset, start, o.textLength ?? 0);
  return { ...a, ...(o.duration !== undefined ? { duration: o.duration } : {}), ...(o.ease ? { ease: o.ease } : {}), ...(o.direction ? { direction: o.direction } : {}) };
}

interface Common {
  rot?: number;
  opacity?: number;
  anim?: AnimSpec | null;
  name?: string;
  shadow?: boolean;
}

export interface TextOpts extends Common {
  x?: number;
  y: number;
  w?: number;
  text: string;
  font?: string;
  size?: number;
  weight?: number;
  italic?: boolean;
  color?: string;
  align?: Align;
  ls?: number;
  lh?: number;
  role?: TextRole;
  fill?: string | null;
  padding?: number;
  radius?: number;
}

/** a text box; when `x` is left out the box is centred on the page */
export function text(c: Ctx, o: TextOpts): TextObj {
  const w = o.w ?? Math.round(c.W * 0.78);
  const x = o.x ?? Math.round((c.W - w) / 2);
  const t = newTextObject({
    id: c.id('t'),
    x,
    y: o.y,
    w,
    text: o.text,
    font: o.font ?? DEFAULT_BODY_FONT,
    size: o.size ?? 44,
    weight: o.weight ?? 400,
    italic: o.italic ?? false,
    color: o.color ?? C.ink,
    align: o.align ?? 'center',
    letterSpacing: o.ls ?? 0,
    lineHeight: o.lh ?? 1.4,
    fill: o.fill ?? null,
    padding: o.padding ?? 0,
    radius: o.radius ?? 0,
    role: o.role ?? 'body',
    rot: o.rot ?? 0,
    opacity: o.opacity ?? 1,
    anim: o.anim ?? null,
    name: o.name ?? (o.role === 'title' ? 'Title' : o.role === 'signature' ? 'Signature' : 'Text'),
    shadow: o.shadow ?? false,
  });
  const lay = layoutText(t, approxMeasure);
  t.h = Math.ceil(lay.height + (lay.lines.length > 1 ? t.size * 0.3 : t.size * 0.1));
  return t;
}

export interface ArtOpts extends Common {
  /** the middle of the picture */
  cx: number;
  cy: number;
  w: number;
  flip?: boolean;
  colors?: Record<string, string>;
}

export function art(c: Ctx, asset: string, o: ArtOpts): AssetObj {
  const d = DRAFTS.get(asset);
  if (!d) throw new Error(`Template ${c.tid} uses an illustration that does not exist: ${asset}`);
  const h = Math.round((o.w * d.h) / d.w);
  return newAssetObject({
    id: c.id('a'),
    asset,
    x: Math.round(o.cx - o.w / 2),
    y: Math.round(o.cy - h / 2),
    w: Math.round(o.w),
    h,
    rot: o.rot ?? 0,
    opacity: o.opacity ?? 1,
    flipX: o.flip ?? false,
    colors: o.colors ?? {},
    anim: o.anim ?? null,
    name: o.name ?? d.name,
    shadow: o.shadow ?? false,
  });
}

export interface PhotoOpts extends Common {
  x: number;
  y: number;
  w: number;
  h: number;
  frame?: ImageFrame;
  border?: string | null;
  borderWidth?: number;
  radius?: number;
  caption?: string;
  alt?: string;
}

/** an empty photo slot, waiting for the sender's picture */
export function photo(c: Ctx, o: PhotoOpts): ImageObj {
  return newImageObject({
    id: c.id('p'),
    x: o.x,
    y: o.y,
    w: o.w,
    h: o.h,
    rot: o.rot ?? 0,
    opacity: o.opacity ?? 1,
    frame: o.frame ?? 'none',
    border: o.border ?? null,
    borderWidth: o.borderWidth ?? 0,
    radius: o.radius ?? 0,
    caption: o.caption ?? '',
    alt: o.alt ?? '',
    anim: o.anim ?? null,
    name: o.name ?? 'Photo',
    shadow: o.shadow ?? true,
  });
}

export interface ShapeOpts extends Common {
  x: number;
  y: number;
  w: number;
  h: number;
  shape?: ShapeObj['shape'];
  fill?: string | null;
  stroke?: string | null;
  strokeWidth?: number;
  radius?: number;
}

export function shape(c: Ctx, o: ShapeOpts): ShapeObj {
  return newShapeObject({
    id: c.id('s'),
    x: o.x,
    y: o.y,
    w: o.w,
    h: o.h,
    rot: o.rot ?? 0,
    opacity: o.opacity ?? 1,
    shape: o.shape ?? 'rect',
    fill: o.fill === undefined ? C.blush : o.fill,
    stroke: o.stroke ?? null,
    strokeWidth: o.strokeWidth ?? 0,
    radius: o.radius ?? 0,
    anim: o.anim ?? null,
    name: o.name ?? 'Shape',
    shadow: o.shadow ?? false,
  });
}

/** a thin horizontal rule */
export const rule = (c: Ctx, cx: number, y: number, w: number, color: string, thickness = 3, o: Common = {}): ShapeObj =>
  shape(c, { x: Math.round(cx - w / 2), y, w, h: thickness, shape: 'rect', fill: color, ...o, name: o.name ?? 'Divider' });

export function fx(c: Ctx, preset: string, density: number, start = 0, color: string | null = null): FxSpec {
  const id = c.id('fx');
  return { id, preset, density, seed: hashSeed(`${c.tid}-${id}`) % 100000, start, color };
}

export interface PageOpts {
  name: string;
  bg: Background;
  objects: Obj[];
  fx?: FxSpec[];
  border?: Partial<Border>;
  cornerRadius?: number;
  caption?: string;
  closing?: boolean;
  hold?: number;
}

export function page(c: Ctx, o: PageOpts): Page {
  return {
    id: c.id('pg'),
    name: o.name,
    bg: o.bg,
    border: { ...defaultBorder(), style: 'none', ...o.border },
    cornerRadius: o.cornerRadius ?? 0,
    objects: o.objects,
    fx: o.fx ?? [],
    caption: o.caption ?? '',
    closing: o.closing ?? false,
    hold: o.hold ?? 2000,
  };
}

export const solid = (color: string): Background => ({ kind: 'solid', color });
export const gradient = (from: string, to: string, angle = 180): Background => ({ kind: 'gradient', from, to, angle });
export const texture = (id: string, base: string, strength = 0.7): Background => ({ kind: 'texture', id, base, strength });
export const pattern = (id: string, color: string, base: string, scale = 1): Background => ({ kind: 'pattern', id, color, base, scale });

export interface DocOpts {
  title: string;
  occasion: OccasionId;
  mode: Mode;
  format: FormatId;
  pages: Page[];
  letter?: Partial<LetterSettings>;
  transition?: ProjectDoc['transition'];
}

export function doc(c: Ctx, o: DocOpts): ProjectDoc {
  const { w, h } = formatSize(o.format);
  return {
    v: 1,
    title: o.title,
    occasion: o.occasion,
    mode: o.mode,
    format: o.format,
    width: w,
    height: h,
    templateId: c.tid,
    recipient: '',
    sender: '',
    pages: o.pages,
    letter: { ...defaultLetter(), ...o.letter },
    transition: o.transition ?? 'page-turn',
  };
}

export interface TemplateDef {
  meta: Pick<TemplateMeta, 'id' | 'name' | 'blurb' | 'mode' | 'occasions' | 'tier' | 'collection' | 'tags' | 'palette'>;
  build: (c: Ctx) => ProjectDoc;
  size: { w: number; h: number };
}

export function finish(def: TemplateDef): { meta: TemplateMeta; doc: ProjectDoc } {
  const c = new Ctx(def.meta.id, def.size.w, def.size.h);
  const d = def.build(c);
  const animated = d.pages.some((p) => p.fx.length > 0 || p.objects.some((o) => o.anim));
  return {
    meta: { ...def.meta, pages: d.pages.length, animated, previewUrl: '', width: d.width, height: d.height },
    doc: d,
  };
}
