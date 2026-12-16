// The one drawing engine. A page of a project becomes an SVG string, and everything that shows a page
// uses it: the editor canvas, page thumbnails, the public viewer, the PNG/JPG export, the template
// previews and the video renderer. Because they all call this function, what a person edits is what the
// recipient sees and what the video contains.
//
// It is a pure function of (document, page, time): no clock, no randomness, no browser. Text is laid out
// with a measuring function that the caller supplies (the canvas in a browser, an estimate in tests).
//
// Safety: every value that reaches the output is either escaped text, a number, a colour that was
// checked against the colour pattern, a key from a fixed list, or an address chosen by the caller.

import { ease, fxParticles, IDENTITY, poseAt, type Particle, type Pose } from './anim.ts';
import { gradientLine, patternSvg, TEXTURE_SIZE } from './backgrounds.ts';
import { darken, isColor, lighten, PALETTE } from './color.ts';
import { fontStack, nearestStyle } from './fonts.ts';
import { resolveMarkup, slotDefaults } from './markup.ts';
import { layoutText, typedLines, type Measure } from './textlayout.ts';
import type { EmbeddedAsset, Obj, Page, ProjectDoc, TextObj, ImageObj, AssetObj, ShapeObj } from './types.ts';

export interface RenderMedia {
  url: string;
  width: number;
  height: number;
}

export interface RenderContext {
  doc: ProjectDoc;
  /** the drawings of the illustrations the document uses, by id */
  assets: Record<string, Pick<EmbeddedAsset, 'id' | 'w' | 'h' | 'kind' | 'slots' | 'markup' | 'layers'>>;
  /** the pictures the document uses, by id */
  media: Record<string, RenderMedia>;
  measure: Measure;
  /** the address of a paper texture tile */
  textureUrl: (id: string) => string;
  /** makes every id in this SVG unique, so several can sit in one HTML page */
  prefix: string;
  /** "edit" shows placeholders for empty photo places and missing drawings; "view" leaves them out */
  mode: 'view' | 'edit';
  /** set to false when the caller draws page-wide FX on a live 60fps canvas overlay instead of inside SVG */
  includeFx?: boolean;
}

/** Pass as the time to draw a page at rest: every entrance finished, effects caught mid-flow. */
export const REST = Number.POSITIVE_INFINITY;
const REST_FX_MS = 4200;

// ---- small helpers -----------------------------------------------------------------------------------------

const AMP = /[&<>"']/g;
const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s: string): string => s.replace(AMP, (c) => ESCAPES[c] as string);

/** a number with at most three decimals, and never "NaN" or "Infinity" in the output */
const n = (v: number): string => {
  if (!Number.isFinite(v)) return '0';
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? '0' : String(r);
};
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const safeColor = (c: string | null | undefined, fallback: string): string => (c && isColor(c) ? c : fallback);
const idPart = (s: string): string => s.replace(/[^A-Za-z0-9_-]/g, '');

interface Parts {
  defs: string[];
  body: string[];
}

// ---- object placement -----------------------------------------------------------------------------------------

/** The SVG transform that puts an object's own coordinates (0,0 at its top left corner) onto the page. */
export function objectTransform(o: Pick<Obj, 'x' | 'y' | 'w' | 'h' | 'rot'>, pose: Pose = IDENTITY): string {
  const cx = o.x + o.w / 2 + pose.dx;
  const cy = o.y + o.h / 2 + pose.dy;
  const rot = o.rot + pose.rot;
  return `translate(${n(cx)} ${n(cy)})${rot ? ` rotate(${n(rot)})` : ''}${pose.scale !== 1 ? ` scale(${n(pose.scale)})` : ''} translate(${n(-o.w / 2)} ${n(-o.h / 2)})`;
}

// ---- backgrounds and borders ------------------------------------------------------------------------------------

function backgroundParts(ctx: RenderContext, page: Page, p: string, parts: Parts): void {
  const { width: W, height: H } = ctx.doc;
  const bg = page.bg;
  switch (bg.kind) {
    case 'solid':
      parts.body.push(`<rect width="${n(W)}" height="${n(H)}" fill="${safeColor(bg.color, PALETTE.ivory)}"/>`);
      break;
    case 'gradient': {
      const g = gradientLine(bg.angle, W, H);
      parts.defs.push(`<linearGradient id="${p}-bg" gradientUnits="userSpaceOnUse" x1="${n(g.x1)}" y1="${n(g.y1)}" x2="${n(g.x2)}" y2="${n(g.y2)}"><stop offset="0" stop-color="${safeColor(bg.from, PALETTE.ivory)}"/><stop offset="1" stop-color="${safeColor(bg.to, PALETTE.blush)}"/></linearGradient>`);
      parts.body.push(`<rect width="${n(W)}" height="${n(H)}" fill="url(#${p}-bg)"/>`);
      break;
    }
    case 'texture': {
      parts.defs.push(`<pattern id="${p}-bg" patternUnits="userSpaceOnUse" width="${TEXTURE_SIZE}" height="${TEXTURE_SIZE}"><image href="${esc(ctx.textureUrl(bg.id))}" width="${TEXTURE_SIZE}" height="${TEXTURE_SIZE}"/></pattern>`);
      parts.body.push(`<rect width="${n(W)}" height="${n(H)}" fill="${safeColor(bg.base, PALETTE.ivory)}"/>`);
      parts.body.push(`<rect width="${n(W)}" height="${n(H)}" fill="url(#${p}-bg)" opacity="${n(clamp(bg.strength, 0, 1))}"/>`);
      break;
    }
    case 'pattern': {
      const pat = patternSvg(bg.id, safeColor(bg.color, PALETTE.blush), safeColor(bg.base, PALETTE.ivory), bg.scale, `${p}-bg`);
      parts.defs.push(pat.defs);
      parts.body.push(`<rect width="${n(W)}" height="${n(H)}" fill="${pat.baseFill}"/>`);
      parts.body.push(`<rect width="${n(W)}" height="${n(H)}" fill="${pat.fill}"/>`);
      break;
    }
    case 'image': {
      parts.body.push(`<rect width="${n(W)}" height="${n(H)}" fill="${PALETTE.paper}"/>`);
      const m = ctx.media[bg.mediaId];
      if (m) {
        parts.body.push(`<image href="${esc(m.url)}" width="${n(W)}" height="${n(H)}" preserveAspectRatio="${bg.fit === 'contain' ? 'xMidYMid meet' : 'xMidYMid slice'}"/>`);
        if (bg.dim > 0) parts.body.push(`<rect width="${n(W)}" height="${n(H)}" fill="#30262C" opacity="${n(clamp(bg.dim, 0, 0.8))}"/>`);
      } else if (ctx.mode === 'edit' && bg.mediaId !== '') {
        parts.body.push(`<rect width="${n(W)}" height="${n(H)}" fill="${PALETTE.blush}"/>`);
      }
      break;
    }
  }
}

function borderBody(ctx: RenderContext, page: Page): string {
  const b = page.border;
  if (b.style === 'none' || b.width <= 0) return '';
  const { width: W, height: H } = ctx.doc;
  const color = safeColor(b.color, PALETTE.dustyRose);
  const ring = (inset: number, width: number, extra = ''): string => {
    const r = Math.max(0, page.cornerRadius - inset);
    return `<rect x="${n(inset)}" y="${n(inset)}" width="${n(Math.max(1, W - inset * 2))}" height="${n(Math.max(1, H - inset * 2))}" rx="${n(r)}" fill="none" stroke="${color}" stroke-width="${n(width)}"${extra}/>`;
  };
  switch (b.style) {
    case 'line':
      return ring(b.inset, b.width);
    case 'double':
      return ring(b.inset, b.width) + ring(b.inset + b.width * 3, Math.max(1, b.width / 2));
    case 'dashed':
      return ring(b.inset, b.width, ` stroke-dasharray="${n(b.width * 3)} ${n(b.width * 2)}"`);
    case 'dotted':
      return ring(b.inset, b.width, ` stroke-dasharray="0 ${n(b.width * 2.2)}" stroke-linecap="round"`);
  }
}

// ---- objects --------------------------------------------------------------------------------------------------------

function placeholderBox(o: Obj, label: string): string {
  const w = o.w;
  const h = o.h;
  const size = clamp(Math.min(w, h) * 0.09, 14, 34);
  return (
    `<rect x="2" y="2" width="${n(Math.max(1, w - 4))}" height="${n(Math.max(1, h - 4))}" rx="14" fill="${PALETTE.blush}" fill-opacity=".45" stroke="${PALETTE.dustyRose}" stroke-width="3" stroke-dasharray="14 10"/>` +
    `<g fill="none" stroke="${PALETTE.deepRose}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity=".75" transform="translate(${n(w / 2)} ${n(h / 2 - size * 0.9)}) scale(${n(size / 22)})">` +
    `<rect x="-26" y="-20" width="52" height="40" rx="6"/><circle cx="-10" cy="-6" r="5"/><path d="M-26 14L-8 -2L6 10L14 4L26 14"/></g>` +
    `<text x="${n(w / 2)}" y="${n(h / 2 + size * 1.5)}" text-anchor="middle" font-family="${esc(fontStack('sans'))}" font-size="${n(size)}" fill="${PALETTE.deepRose}">${esc(label)}</text>`
  );
}

function textBody(ctx: RenderContext, o: TextObj, pose: Pose): string {
  const style = nearestStyle(o.font, o.weight, o.italic);
  const norm: TextObj = { ...o, weight: style.weight, italic: style.italic };
  const layout = layoutText(norm, ctx.measure);
  const lines = pose.chars < 1 ? typedLines(layout, pose.chars) : layout.lines.map((l) => l.text);
  let out = '';
  if (o.fill) out += `<rect width="${n(o.w)}" height="${n(Math.max(o.h, layout.height))}" rx="${n(o.radius)}" fill="${safeColor(o.fill, PALETTE.ivory)}"/>`;
  const attrs =
    `font-family="${esc(fontStack(o.font))}" font-size="${n(o.size)}" font-weight="${n(style.weight)}"${style.italic ? ' font-style="italic"' : ''} fill="${safeColor(o.color, PALETTE.ink)}"` +
    (layout.letterSpacing ? ` letter-spacing="${n(layout.letterSpacing)}"` : '') +
    ' xml:space="preserve"';
  layout.lines.forEach((l, i) => {
    const text = lines[i] ?? '';
    if (text === '') return;
    out += `<text x="${n(l.x)}" y="${n(l.baseline)}" ${attrs}>${esc(text)}</text>`;
  });
  return out;
}

function frameShape(frame: ImageObj['frame'], w: number, h: number, radius: number): { clip: string; area: { x: number; y: number; w: number; h: number }; extraBefore: string; extraAfter: string } {
  const full = { x: 0, y: 0, w, h };
  switch (frame) {
    case 'polaroid': {
      const m = Math.max(6, Math.min(w, h) * 0.06);
      const bottom = m * 3.4;
      const area = { x: m, y: m, w: Math.max(1, w - m * 2), h: Math.max(1, h - m - bottom) };
      return {
        clip: `<rect x="${n(area.x)}" y="${n(area.y)}" width="${n(area.w)}" height="${n(area.h)}"/>`,
        area,
        extraBefore: `<rect width="${n(w)}" height="${n(h)}" rx="4" fill="#FFFDF9" stroke="${PALETTE.paper}" stroke-width="1.5"/>`,
        extraAfter: '',
      };
    }
    case 'round':
      return { clip: `<ellipse cx="${n(w / 2)}" cy="${n(h / 2)}" rx="${n(w / 2)}" ry="${n(h / 2)}"/>`, area: full, extraBefore: '', extraAfter: '' };
    case 'arch': {
      const r = Math.min(w / 2, h);
      return { clip: `<path d="M0 ${n(h)}V${n(r)}A${n(r)} ${n(r)} 0 0 1 ${n(w)} ${n(r)}V${n(h)}Z"/>`, area: full, extraBefore: '', extraAfter: '' };
    }
    case 'soft': {
      const r = radius > 0 ? radius : Math.min(w, h) * 0.12;
      return { clip: `<rect width="${n(w)}" height="${n(h)}" rx="${n(r)}"/>`, area: full, extraBefore: '', extraAfter: '' };
    }
    case 'tape': {
      const tw = Math.min(w, h) * 0.26;
      const th = tw * 0.36;
      const tape = (x: number, y: number, rot: number) => `<rect x="${n(-tw / 2)}" y="${n(-th / 2)}" width="${n(tw)}" height="${n(th)}" fill="#F2DDA8" fill-opacity=".78" stroke="#E0C98A" stroke-width="1" transform="translate(${n(x)} ${n(y)}) rotate(${n(rot)})"/>`;
      return { clip: `<rect width="${n(w)}" height="${n(h)}" rx="${n(radius)}"/>`, area: full, extraBefore: '', extraAfter: tape(w * 0.12, h * 0.02, -34) + tape(w * 0.88, h * 0.02, 34) };
    }
    default:
      return { clip: `<rect width="${n(w)}" height="${n(h)}" rx="${n(radius)}"/>`, area: full, extraBefore: '', extraAfter: '' };
  }
}

/** The part of a picture's box that the photo itself fills (a polaroid keeps a margin). The studio uses it to pan a photo. */
export function imageArea(o: Pick<ImageObj, 'frame' | 'w' | 'h' | 'radius'>): { x: number; y: number; w: number; h: number } {
  return frameShape(o.frame, o.w, o.h, o.radius).area;
}

const PHOTO_FILTER_MATRIX: Record<Exclude<NonNullable<ImageObj['filter']>, 'none'>, string> = {
  warm: '1.08 0.05 0 0 0.02  0.02 1.02 0 0 0.01  0 0 0.90 0 0  0 0 0 1 0',
  vintage: '0.92 0.16 0.08 0 0.03  0.08 0.86 0.08 0 0.02  0.05 0.08 0.72 0 0.04  0 0 0 1 0',
  bw: '0.30 0.59 0.11 0 0  0.30 0.59 0.11 0 0  0.30 0.59 0.11 0 0  0 0 0 1 0',
  dreamy: '1.04 0.04 0.06 0 0.05  0.02 1.00 0.05 0 0.04  0.05 0.04 1.06 0 0.06  0 0 0 1 0',
  golden: '1.14 0.08 0 0 0.03  0.04 1.04 0 0 0.02  0 0.02 0.80 0 -0.02  0 0 0 1 0',
};

function imageBody(ctx: RenderContext, o: ImageObj, key: string, parts: Parts): string {
  const m = o.mediaId ? ctx.media[o.mediaId] : undefined;
  if (!m) {
    if (ctx.mode !== 'edit') return '';
    return placeholderBox(o, o.mediaId ? 'Picture not available' : 'Add a photo');
  }
  const f = frameShape(o.frame, o.w, o.h, o.radius);
  const clipId = `${ctx.prefix}-c${key}`;
  parts.defs.push(`<clipPath id="${clipId}">${f.clip}</clipPath>`);
  let filterAttr = '';
  if (o.filter && o.filter !== 'none' && o.filter in PHOTO_FILTER_MATRIX) {
    const fId = `${ctx.prefix}-pf${key}`;
    parts.defs.push(`<filter id="${fId}"><feColorMatrix type="matrix" values="${PHOTO_FILTER_MATRIX[o.filter]}"/></filter>`);
    filterAttr = ` filter="url(#${fId})"`;
  }
  const a = f.area;
  const zoom = clamp(o.zoom, 0.2, 6);
  const k = (o.fit === 'contain' ? Math.min(a.w / m.width, a.h / m.height) : Math.max(a.w / m.width, a.h / m.height)) * zoom;
  const dw = m.width * k;
  const dh = m.height * k;
  const px = clamp(o.panX, -1, 1);
  const py = clamp(o.panY, -1, 1);
  const dx = a.x + (a.w - dw) * (0.5 + px / 2);
  const dy = a.y + (a.h - dh) * (0.5 + py / 2);
  let out = f.extraBefore;
  out += `<g clip-path="url(#${clipId})">`;
  if (o.fit === 'contain') out += `<rect x="${n(a.x)}" y="${n(a.y)}" width="${n(a.w)}" height="${n(a.h)}" fill="${PALETTE.paper}"/>`;
  out += `<image href="${esc(m.url)}" x="${n(dx)}" y="${n(dy)}" width="${n(dw)}" height="${n(dh)}" preserveAspectRatio="none"${filterAttr}/></g>`;
  if (o.border && o.borderWidth > 0) out += `<g fill="none" stroke="${safeColor(o.border, PALETTE.ivory)}" stroke-width="${n(o.borderWidth * 2)}" clip-path="url(#${clipId})">${f.clip}</g>`;
  out += f.extraAfter;
  if (o.frame === 'polaroid' && o.caption) {
    const size = clamp(a.w * 0.07, 14, 40);
    out += `<text x="${n(o.w / 2)}" y="${n(a.y + a.h + (o.h - a.y - a.h) * 0.62)}" text-anchor="middle" font-family="${esc(fontStack('chorus'))}" font-size="${n(size)}" fill="${PALETTE.ink}">${esc(o.caption)}</text>`;
  }
  return out;
}

function assetInner(a: RenderContext['assets'][string], colors: Record<string, string> | undefined, uid: string): string {
  const defaults = slotDefaults(a.slots);
  let inner = a.markup ?? '';
  if (a.kind === 'envelope' && a.layers) inner = [a.layers.back, a.layers.front, a.layers.flapOuter].map((x) => `<g>${x}</g>`).join('');
  return resolveMarkup(inner, colors, defaults, uid);
}

function assetBody(ctx: RenderContext, o: AssetObj, key: string): string {
  const a = ctx.assets[o.asset];
  if (!a) return ctx.mode === 'edit' ? placeholderBox(o, 'Loading drawing') : '';
  const sx = o.w / a.w;
  const sy = o.h / a.h;
  const flip = o.flipX ? `translate(${n(a.w)} 0) scale(-1 1)` : '';
  return `<g transform="scale(${n(sx)} ${n(sy)})${flip ? ` ${flip}` : ''}">${assetInner(a, o.colors, `${ctx.prefix}-${key}`)}</g>`;
}

const HEART = (w: number, h: number) =>
  `M${n(w * 0.5)} ${n(h * 0.93)}C${n(w * 0.08)} ${n(h * 0.62)} ${n(w * -0.02)} ${n(h * 0.28)} ${n(w * 0.12)} ${n(h * 0.12)}C${n(w * 0.26)} ${n(h * -0.04)} ${n(w * 0.45)} ${n(h * 0.04)} ${n(w * 0.5)} ${n(h * 0.22)}C${n(w * 0.55)} ${n(h * 0.04)} ${n(w * 0.74)} ${n(h * -0.04)} ${n(w * 0.88)} ${n(h * 0.12)}C${n(w * 1.02)} ${n(h * 0.28)} ${n(w * 0.92)} ${n(h * 0.62)} ${n(w * 0.5)} ${n(h * 0.93)}Z`;

const BLOB = (w: number, h: number) =>
  `M${n(w * 0.52)} ${n(h * 0.02)}C${n(w * 0.78)} 0 ${n(w * 0.98)} ${n(h * 0.2)} ${n(w * 0.98)} ${n(h * 0.48)}C${n(w * 0.98)} ${n(h * 0.76)} ${n(w * 0.78)} ${n(h * 0.99)} ${n(w * 0.5)} ${n(h * 0.98)}C${n(w * 0.2)} ${n(h * 0.98)} ${n(w * 0.02)} ${n(h * 0.78)} ${n(w * 0.02)} ${n(h * 0.5)}C${n(w * 0.02)} ${n(h * 0.24)} ${n(w * 0.24)} ${n(h * 0.04)} ${n(w * 0.52)} ${n(h * 0.02)}Z`;

function starPath(w: number, h: number): string {
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) / 2;
  let d = '';
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rr = i % 2 === 0 ? r : r * 0.42;
    d += `${i ? 'L' : 'M'}${n(cx + Math.cos(a) * rr)} ${n(cy + Math.sin(a) * rr)}`;
  }
  return `${d}Z`;
}

/** The drawing of a shape, as SVG markup in the shape's own box (also used for the studio's shape picker). */
export function shapeBody(o: ShapeObj): string {
  const fill = o.fill && isColor(o.fill) ? o.fill : 'none';
  const stroke = o.stroke && isColor(o.stroke) && o.strokeWidth > 0 ? ` stroke="${o.stroke}" stroke-width="${n(o.strokeWidth)}" stroke-linejoin="round"` : '';
  const { w, h } = o;
  switch (o.shape) {
    case 'rect':
      return `<rect width="${n(w)}" height="${n(h)}" rx="${n(o.radius)}" fill="${fill}"${stroke}/>`;
    case 'ellipse':
      return `<ellipse cx="${n(w / 2)}" cy="${n(h / 2)}" rx="${n(w / 2)}" ry="${n(h / 2)}" fill="${fill}"${stroke}/>`;
    case 'heart':
      return `<path d="${HEART(w, h)}" fill="${fill}"${stroke}/>`;
    case 'star':
      return `<path d="${starPath(w, h)}" fill="${fill}"${stroke}/>`;
    case 'blob':
      return `<path d="${BLOB(w, h)}" fill="${fill}"${stroke}/>`;
    case 'arch': {
      const r = Math.min(w / 2, h);
      return `<path d="M0 ${n(h)}V${n(r)}A${n(r)} ${n(r)} 0 0 1 ${n(w)} ${n(r)}V${n(h)}Z" fill="${fill}"${stroke}/>`;
    }
    case 'line': {
      const colour = o.stroke && isColor(o.stroke) ? o.stroke : o.fill && isColor(o.fill) ? o.fill : PALETTE.dustyRose;
      return `<path d="M0 ${n(h / 2)}H${n(w)}" fill="none" stroke="${colour}" stroke-width="${n(Math.max(1, o.strokeWidth || 4))}" stroke-linecap="round"/>`;
    }
  }
}

function ribbonBody(w: number, h: number, wipe: number): string {
  const x = -40 + (w + 80) * wipe;
  return `<g opacity="${n(clamp(wipe * 8, 0, 1) * clamp((1 - wipe) * 8, 0, 1))}"><rect x="${n(x - 13)}" y="-40" width="26" height="${n(h + 80)}" fill="#C98799"/><rect x="${n(x - 13)}" y="-40" width="8" height="${n(h + 80)}" fill="#E8B7C4"/><rect x="${n(x + 8)}" y="-40" width="5" height="${n(h + 80)}" fill="#8B4F63" fill-opacity=".5"/></g>`;
}

function objectSvg(ctx: RenderContext, o: Obj, t: number, parts: Parts, shadowId: string, glowId: string): string {
  if (o.hidden) return '';
  const rest = !Number.isFinite(t);
  const pose = rest ? IDENTITY : poseAt(o.anim, t);
  if (pose.opacity <= 0.001 && o.opacity > 0) return '';
  const key = idPart(o.id);
  let inner: string;
  let label = '';
  switch (o.type) {
    case 'text':
      inner = textBody(ctx, o, pose);
      break;
    case 'image':
      inner = imageBody(ctx, o, key, parts);
      label = o.alt ? ` role="img" aria-label="${esc(o.alt)}"` : '';
      break;
    case 'asset':
      inner = assetBody(ctx, o, key);
      break;
    case 'shape':
      inner = shapeBody(o);
      break;
  }
  if (inner === '') return '';

  let content = inner;
  if (pose.wipeMode !== 'none' && pose.wipe < 1) {
    const clipId = `${ctx.prefix}-w${key}`;
    const rect =
      pose.wipeMode === 'x'
        ? `<rect x="-40" y="-40" width="${n((o.w + 80) * pose.wipe)}" height="${n(o.h + 80)}"/>`
        : `<rect x="-40" y="${n(-40 + ((o.h + 80) * (1 - pose.wipe)) / 2)}" width="${n(o.w + 80)}" height="${n((o.h + 80) * pose.wipe)}"/>`;
    parts.defs.push(`<clipPath id="${clipId}">${rect}</clipPath>`);
    content = `<g clip-path="url(#${clipId})">${content}</g>`;
  }
  if (pose.ribbon) content += ribbonBody(o.w, o.h, pose.wipe);
  const glow = pose.glow > 0.01 ? `<ellipse cx="${n(o.w / 2)}" cy="${n(o.h / 2)}" rx="${n(o.w * 0.8)}" ry="${n(o.h * 0.8)}" fill="url(#${glowId})" opacity="${n(pose.glow)}"/>` : '';
  const opacity = clamp(o.opacity * pose.opacity, 0, 1);
  const attrs = `data-oid="${esc(o.id)}" transform="${objectTransform(o, pose)}"${opacity < 1 ? ` opacity="${n(opacity)}"` : ''}${o.shadow ? ` filter="url(#${shadowId})"` : ''}${label}`;
  return `<g ${attrs}>${glow}${content}</g>`;
}

// ---- page-wide effects --------------------------------------------------------------------------------------------------

const PETAL_COLORS = ['#F4DCE3', '#E8B7C4', '#FFF1F4'];
const HEART_COLORS = ['#E88FA6', '#D46B84', '#F4B8C7', '#C98799'];
const SAKURA_COLORS = ['#FADCE6', '#F4BFD0', '#FFF1F6'];
const FIREFLY_COLORS = ['#FFE58F', '#FFD666', '#FFF3BF'];
const BUBBLE_COLORS = ['#E8D6F5', '#D6EEF5', '#FADCE6', '#F8EBD2'];
const BALLOON_COLORS = ['#E8A2B6', '#F4CB72', '#B9A6DC', '#9FC499', '#F2B8A2'];
const WING_COLORS = ['#C98799', '#B7A0D6', '#9FBF98', '#E9B949'];
const CONFETTI_COLORS = ['#C98799', '#F2C14E', '#B7A0D6', '#9FBF98', '#E8B7C4', '#FFF8F1'];
const DOT_COLORS = ['#FFFFFF', '#F4DCE3', '#F2C14E', '#F2C14E'];
const GLOW_COLORS = ['#F6D58E', '#F4B9A0', '#E8B7C4'];

function particleSvg(pt: Particle, color: string | null, glowIds: string[]): string {
  const base = `translate(${n(pt.x)} ${n(pt.y)}) rotate(${n(pt.rot)}) scale(${n(pt.scale)})`;
  const op = n(clamp(pt.opacity, 0, 1));
  switch (pt.kind) {
    case 'petal': {
      const fill = color ?? (PETAL_COLORS[pt.variant % 3] as string);
      return `<path transform="${base}" opacity="${op}" fill="${fill}" d="M0 -16C11 -11 11 9 0 18C-11 9 -11 -11 0 -16Z"/>`;
    }
    case 'butterfly': {
      const fill = color ?? (WING_COLORS[pt.variant % 4] as string);
      const open = 0.22 + 0.78 * clamp(pt.flap, 0, 1);
      const wing = `<path d="M0 -4C16 -30 40 -24 36 -4C34 10 16 12 0 2Z M0 2C14 6 28 18 20 30C14 38 4 28 0 8Z" fill="${fill}" fill-opacity=".92"/>`;
      return `<g transform="${base}" opacity="${op}"><g transform="scale(${n(open)} 1)">${wing}</g><g transform="scale(${n(-open)} 1)">${wing}</g><ellipse cx="0" cy="2" rx="2.6" ry="15" fill="${darken(fill, 0.45)}"/></g>`;
    }
    case 'spark': {
      const fill = color ?? '#FFF3C4';
      return `<path transform="${base}" opacity="${op}" fill="${fill}" d="M0 -10C1.2 -3 3 -1.2 10 0C3 1.2 1.2 3 0 10C-1.2 3 -3 1.2 -10 0C-3 -1.2 -1.2 -3 0 -10Z"/>`;
    }
    case 'dot': {
      const fill = color ?? (DOT_COLORS[pt.variant % 4] as string);
      return `<circle transform="${base}" opacity="${op}" r="4" fill="${fill}"/>`;
    }
    case 'confetti': {
      const fill = color ?? (CONFETTI_COLORS[pt.variant % 6] as string);
      const shape = pt.variant % 3;
      const body = shape === 0 ? `<rect x="-6" y="-3" width="12" height="6" rx="1" fill="${fill}"/>` : shape === 1 ? `<circle r="4.5" fill="${fill}"/>` : `<path d="M0 -6L6 5L-6 5Z" fill="${fill}"/>`;
      return `<g transform="${base}" opacity="${op}">${body}</g>`;
    }
    case 'glow': {
      const id = glowIds[pt.variant % glowIds.length] as string;
      return `<circle transform="translate(${n(pt.x)} ${n(pt.y)}) scale(${n(pt.scale)})" opacity="${op}" r="460" fill="url(#${id})"/>`;
    }
    case 'heart': {
      const fill = color ?? (HEART_COLORS[pt.variant % HEART_COLORS.length] as string);
      return `<path transform="${base}" opacity="${op}" fill="${fill}" d="M0 13C-14 4 -17 -6 -11 -12C-6 -16 0 -13 0 -7C0 -13 6 -16 11 -12C17 -6 14 4 0 13Z"/>`;
    }
    case 'sakura': {
      const fill = color ?? (SAKURA_COLORS[pt.variant % SAKURA_COLORS.length] as string);
      const center = darken(fill, 0.22);
      let petals = '';
      for (let i = 0; i < 5; i++) petals += `<path d="M0 -3C-5 -11 -4 -19 0 -16C4 -19 5 -11 0 -3Z" fill="${fill}" transform="rotate(${i * 72})"/>`;
      return `<g transform="${base}" opacity="${op}">${petals}<circle r="2.6" fill="${center}"/></g>`;
    }
    case 'firefly': {
      const fill = color ?? (FIREFLY_COLORS[pt.variant % FIREFLY_COLORS.length] as string);
      return `<g transform="translate(${n(pt.x)} ${n(pt.y)}) scale(${n(pt.scale)})" opacity="${op}"><circle r="16" fill="${fill}" opacity=".22"/><circle r="8" fill="${fill}" opacity=".45"/><circle r="3.2" fill="#FFFDF5"/></g>`;
    }
    case 'bubble': {
      const tint = color ?? (BUBBLE_COLORS[pt.variant % BUBBLE_COLORS.length] as string);
      return `<g transform="translate(${n(pt.x)} ${n(pt.y)}) scale(${n(pt.scale)})" opacity="${op}"><circle r="16" fill="${tint}" fill-opacity=".22" stroke="${tint}" stroke-width="1.6" stroke-opacity=".85"/><path d="M-9 -6A11 11 0 0 1 -2 -11" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" opacity=".9"/><circle cx="6" cy="6" r="2" fill="#FFFFFF" opacity=".6"/></g>`;
    }
    case 'snowflake': {
      const stroke = color ?? '#FFFFFF';
      return `<g transform="${base}" opacity="${op}" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round" fill="none"><path d="M0 -13V13M-11.2 -6.5L11.2 6.5M-11.2 6.5L11.2 -6.5"/><circle r="2.2" fill="${stroke}" stroke="none"/></g>`;
    }
    case 'balloon': {
      const fill = color ?? (BALLOON_COLORS[pt.variant % BALLOON_COLORS.length] as string);
      const hi = lighten(fill, 0.35);
      const line = darken(fill, 0.3);
      return `<g transform="${base}" opacity="${op}"><path d="M0 24Q-6 36 2 48Q7 58 -2 68" fill="none" stroke="${line}" stroke-width="1.5" stroke-linecap="round" opacity=".75"/><ellipse cx="0" cy="0" rx="18" ry="22" fill="${fill}"/><path d="M-3 21L0 25L3 21Z" fill="${fill}"/><path d="M-9 -9C-7 -15 -3 -17 0 -17" fill="none" stroke="${hi}" stroke-width="2.6" stroke-linecap="round" opacity=".85"/></g>`;
    }
  }
}

function fxBody(ctx: RenderContext, page: Page, t: number, parts: Parts): string {
  if (page.fx.length === 0) return '';
  const rest = !Number.isFinite(t);
  const time = rest ? REST_FX_MS : t;
  const glowIds = GLOW_COLORS.map((c, i) => {
    const id = `${ctx.prefix}-fg${i}`;
    parts.defs.push(`<radialGradient id="${id}"><stop offset="0" stop-color="${c}" stop-opacity=".55"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`);
    return id;
  });
  // A page that is standing still (a picture, a thumbnail, the finished page) must never have a petal lying
  // across its words. While it plays, things drift past text, which is fine; at rest they keep clear of it.
  const clear = rest ? page.objects.filter((o) => o.type === 'text' && !o.hidden && o.text.trim() !== '') : [];
  const overText = (x: number, y: number): boolean => clear.some((o) => x > o.x - 30 && x < o.x + o.w + 30 && y > o.y - 30 && y < o.y + o.h + 30);
  let out = '';
  for (const fx of page.fx) {
    const color = fx.color && isColor(fx.color) ? fx.color : null;
    for (const pt of fxParticles(fx, time, ctx.doc.width, ctx.doc.height)) if (!overText(pt.x, pt.y)) out += particleSvg(pt, color, glowIds);
  }
  return out ? `<g aria-hidden="true" pointer-events="none">${out}</g>` : '';
}

// ---- a whole page --------------------------------------------------------------------------------------------------------------

/** The definitions and the drawing of one page, for placing inside an SVG of the caller's own. */
export function renderPageParts(ctx: RenderContext, pageIndex: number, t: number = REST): { defs: string; body: string } {
  const page = ctx.doc.pages[clamp(pageIndex, 0, ctx.doc.pages.length - 1)] as Page;
  const p = idPart(ctx.prefix);
  const parts: Parts = { defs: [], body: [] };
  const { width: W, height: H } = ctx.doc;
  const shadowId = `${p}-sh`;
  const glowId = `${p}-gl`;

  const needsShadow = page.objects.some((o) => o.shadow && !o.hidden);
  if (needsShadow) parts.defs.push(`<filter id="${shadowId}" x="-25%" y="-25%" width="150%" height="160%"><feDropShadow dx="0" dy="7" stdDeviation="9" flood-color="#30262C" flood-opacity=".24"/></filter>`);
  parts.defs.push(`<radialGradient id="${glowId}"><stop offset="0" stop-color="#F6D58E" stop-opacity=".9"/><stop offset="1" stop-color="#F6D58E" stop-opacity="0"/></radialGradient>`);

  const inner: string[] = [];
  const innerParts: Parts = { defs: parts.defs, body: inner };
  backgroundParts(ctx, page, p, innerParts);
  for (const o of page.objects) inner.push(objectSvg({ ...ctx, prefix: p }, o, t, parts, shadowId, glowId));
  if (ctx.includeFx !== false) inner.push(fxBody({ ...ctx, prefix: p }, page, t, parts));
  inner.push(borderBody(ctx, page));

  const clipId = `${p}-page`;
  let body: string;
  if (page.cornerRadius > 0) {
    parts.defs.push(`<clipPath id="${clipId}"><rect width="${n(W)}" height="${n(H)}" rx="${n(page.cornerRadius)}"/></clipPath>`);
    body = `<g clip-path="url(#${clipId})">${inner.join('')}</g>`;
  } else {
    body = inner.join('');
  }
  return { defs: parts.defs.join(''), body };
}

/** One page as a complete SVG string. Pass REST (the default) for the finished look, or a time in milliseconds. */
export function renderPageSvg(ctx: RenderContext, pageIndex: number, t: number = REST): string {
  const { defs, body } = renderPageParts(ctx, pageIndex, t);
  const { width: W, height: H } = ctx.doc;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${n(W)} ${n(H)}" width="${n(W)}" height="${n(H)}" role="img"><defs>${defs}</defs>${body}</svg>`;
}

// ---- the envelope of a letter ----------------------------------------------------------------------------------------------------

export interface SceneEnvelopeState {
  flap: number;
  rise: number;
  fill: number;
}

/** how far the letter rises out of the envelope, in the envelope's own units */
const RISE = 210;
const LETTER_INSET = 20;

function sealSvg(kind: 'heart' | 'wax' | 'flower' | 'none', color: string, x: number, y: number): string {
  if (kind === 'none') return '';
  const c = safeColor(color, PALETTE.dustyRose);
  const dark = darken(c, 0.25);
  const light = lighten(c, 0.35);
  const g = (inner: string) => `<g transform="translate(${n(x)} ${n(y)})">${inner}</g>`;
  switch (kind) {
    case 'heart':
      return g(`<g transform="translate(-27 -27) scale(54)"><path d="${HEART(1, 1)}" fill="${c}" stroke="${dark}" stroke-width=".03"/><path d="M0.3 0.2C0.34 0.12 0.44 0.12 0.47 0.2" fill="none" stroke="${light}" stroke-width=".04" stroke-linecap="round"/></g>`);
    case 'flower': {
      let petals = '';
      for (let i = 0; i < 6; i++) petals += `<ellipse cx="0" cy="-15" rx="10" ry="15" fill="${c}" stroke="${dark}" stroke-width="1" transform="rotate(${i * 60})"/>`;
      return g(`${petals}<circle r="8" fill="${light}" stroke="${dark}" stroke-width="1"/>`);
    }
    default:
      return g(`<path d="M0 -29C12 -31 20 -26 26 -16C31 -7 30 6 25 16C19 26 8 31 -2 29C-14 28 -26 20 -29 8C-32 -4 -28 -18 -18 -25C-12 -28 -6 -29 0 -29Z" fill="${c}" stroke="${dark}" stroke-width="1.5"/><circle r="19" fill="none" stroke="${dark}" stroke-width="2" stroke-opacity=".6"/><circle r="19" fill="none" stroke="${light}" stroke-width="1" stroke-opacity=".6" transform="translate(-1 -1)"/><path d="M-9 -2C-5 -10 5 -10 9 -2C5 8 -5 8 -9 -2Z" fill="${dark}" fill-opacity=".55"/>`);
  }
}

/** The camera at a given moment: the view box that frames the envelope, then the letter filling the stage. */
export function envelopeCamera(doc: Pick<ProjectDoc, 'width' | 'height'>, fill: number): { x: number; y: number; w: number; h: number } {
  const aspect = doc.width / doc.height;
  const startW = 480 / 0.6;
  const startH = startW / aspect;
  const start = { x: 240 - startW / 2, y: 150 - startH / 2 - 10, w: startW, h: startH };
  const letterW = 480 - LETTER_INSET * 2;
  const letterH = letterW / aspect;
  const end = { x: LETTER_INSET, y: 36 - RISE, w: letterW, h: letterH };
  const e = clamp(fill, 0, 1);
  return { x: start.x + (end.x - start.x) * e, y: start.y + (end.y - start.y) * e, w: start.w + (end.w - start.w) * e, h: start.h + (end.h - start.h) * e };
}

/**
 * The envelope scene of a letter: a closed envelope, its flap opening, the letter rising out, and the camera
 * moving in until the letter fills the stage. `state` comes from envelopeState() in anim.ts. A page that only
 * wants to show the envelope (the home page) can pass its own `camera` to frame it tightly.
 */
export function renderEnvelopeSvg(ctx: RenderContext, state: SceneEnvelopeState, camera?: { x: number; y: number; w: number; h: number }): string {
  const envId = ctx.doc.letter.envelope;
  const env = ctx.assets[envId];
  const cam = camera ?? envelopeCamera(ctx.doc, state.fill);
  const head = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(cam.x)} ${n(cam.y)} ${n(cam.w)} ${n(cam.h)}" width="${n(ctx.doc.width)}" height="${n(ctx.doc.height)}" role="img" aria-label="An envelope that is opening">`;
  if (!env || !env.layers) return `${head}</svg>`;
  const L = env.layers;
  const p = idPart(ctx.prefix);
  const colors = ctx.doc.letter.colors;
  const layer = (markup: string, tag: string) => `<g>${resolveMarkup(markup, colors, slotDefaults(env.slots), `${p}-${tag}`)}</g>`;

  const letter = renderPageParts({ ...ctx, prefix: `${p}-l` }, 0, REST);
  const letterW = 480 - LETTER_INSET * 2;
  const k = letterW / ctx.doc.width;
  const letterY = 36 - state.rise * RISE;
  const open = state.flap >= 0.5;
  const sy = Math.cos(Math.PI * clamp(state.flap, 0, 1));
  const flapT = `translate(0 ${n(L.hingeY)}) scale(1 ${n(Math.abs(sy) < 0.001 ? 0.001 : sy)}) translate(0 ${n(-L.hingeY)})`;

  const letterSvg =
    `<g clip-path="url(#${p}-below)"><g transform="translate(${LETTER_INSET} ${n(letterY)}) scale(${n(k)})">` +
    `<g filter="url(#${p}-lsh)">${letter.body}</g></g></g>`;
  const seal = sealSvg(ctx.doc.letter.seal, ctx.doc.letter.sealColor, L.seal.x, L.seal.y);
  const label = ctx.doc.letter.label
    ? `<text x="240" y="${n(L.hingeY + L.flapH + 60)}" text-anchor="middle" font-family="${esc(fontStack('chorus'))}" font-size="34" fill="${darken(safeColor(ctx.doc.letter.colors.paper ?? null, '#F6EBDD'), 0.55)}" opacity="${n(1 - clamp(state.flap * 3, 0, 1))}">${esc(ctx.doc.letter.label)}</text>`
    : '';

  const defs =
    `<radialGradient id="${p}-table" gradientUnits="userSpaceOnUse" cx="240" cy="170" r="560"><stop offset="0" stop-color="#FBF2E8"/><stop offset="1" stop-color="#E6D3C0"/></radialGradient>` +
    `<filter id="${p}-blur" x="-20%" y="-300%" width="140%" height="700%"><feGaussianBlur stdDeviation="11"/></filter>` +
    `<clipPath id="${p}-below"><rect x="-4000" y="-4000" width="8000" height="${n(4000 + 316)}"/></clipPath>` +
    `<filter id="${p}-lsh" x="-5%" y="-5%" width="110%" height="115%"><feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="#30262C" flood-opacity=".28"/></filter>` +
    letter.defs;

  // a table to lay the envelope on, and its soft shadow, so the scene reads as an object on a surface
  const table = `<rect x="-4000" y="-4000" width="8480" height="8320" fill="url(#${p}-table)"/><ellipse cx="240" cy="328" rx="232" ry="20" fill="#30262C" opacity=".3" filter="url(#${p}-blur)"/>`;
  const order = open
    ? `${layer(L.back, 'b')}<g transform="${flapT}">${layer(L.liner, 'i')}</g>${letterSvg}${layer(L.front, 'f')}`
    : `${layer(L.back, 'b')}${letterSvg}${layer(L.front, 'f')}<g transform="${flapT}">${layer(L.flapOuter, 'o')}${seal}</g>${label}`;
  return `${head}<defs>${defs}</defs>${table}${order}</svg>`;
}

// ---- helpers for callers --------------------------------------------------------------------------------------------------------------

/** All the fonts a page's text uses, so an export knows which to embed. */
export function fontsUsed(doc: ProjectDoc): string[] {
  const keys = new Set<string>(['sans']);
  for (const p of doc.pages) for (const o of p.objects) if (o.type === 'text') keys.add(o.font);
  for (const p of doc.pages) for (const o of p.objects) if (o.type === 'image' && o.frame === 'polaroid') keys.add('chorus');
  if (doc.mode === 'letter' && doc.letter.label) keys.add('chorus');
  return [...keys];
}

export { ease };
