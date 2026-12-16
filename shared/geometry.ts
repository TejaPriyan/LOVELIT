// Geometry for the studio: where an object really is once it is rotated, what a click hits, how a
// resize handle changes a box, and where a moving object should snap to.

export interface Pt {
  x: number;
  y: number;
}
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
}
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const RAD = Math.PI / 180;

export const center = (b: Rect): Pt => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

export function rotatePoint(p: Pt, c: Pt, deg: number): Pt {
  const s = Math.sin(deg * RAD);
  const k = Math.cos(deg * RAD);
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  return { x: c.x + dx * k - dy * s, y: c.y + dx * s + dy * k };
}

export function corners(b: Box): [Pt, Pt, Pt, Pt] {
  const c = center(b);
  return [
    rotatePoint({ x: b.x, y: b.y }, c, b.rot),
    rotatePoint({ x: b.x + b.w, y: b.y }, c, b.rot),
    rotatePoint({ x: b.x + b.w, y: b.y + b.h }, c, b.rot),
    rotatePoint({ x: b.x, y: b.y + b.h }, c, b.rot),
  ];
}

/** the smallest upright rectangle that contains the rotated box */
export function boundsOf(b: Box): Rect {
  if (b.rot % 360 === 0) return { x: b.x, y: b.y, w: b.w, h: b.h };
  const pts = corners(b);
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

export function unionBounds(list: Rect[]): Rect | null {
  if (list.length === 0) return null;
  const x = Math.min(...list.map((r) => r.x));
  const y = Math.min(...list.map((r) => r.y));
  const x2 = Math.max(...list.map((r) => r.x + r.w));
  const y2 = Math.max(...list.map((r) => r.y + r.h));
  return { x, y, w: x2 - x, h: y2 - y };
}

export function pointInBox(p: Pt, b: Box): boolean {
  const local = rotatePoint(p, center(b), -b.rot);
  return local.x >= b.x && local.x <= b.x + b.w && local.y >= b.y && local.y <= b.y + b.h;
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

export const MIN_BOX = 24;

/**
 * Resizes a box by dragging one of its handles by (dx, dy) in page coordinates. The opposite side
 * stays where it is, also when the box is rotated. `keepAspect` is used by corner handles on pictures.
 */
export function resizeBox(b: Box, handle: Handle, dx: number, dy: number, opts: { keepAspect?: boolean; minW?: number; minH?: number } = {}): Box {
  const local = rotatePoint({ x: dx, y: dy }, { x: 0, y: 0 }, -b.rot);
  const west = handle.includes('w');
  const east = handle.includes('e');
  const north = handle.includes('n');
  const south = handle.includes('s');
  const minW = opts.minW ?? MIN_BOX;
  const minH = opts.minH ?? MIN_BOX;

  let w = b.w + (east ? local.x : west ? -local.x : 0);
  let h = b.h + (south ? local.y : north ? -local.y : 0);
  if (opts.keepAspect && (east || west) && (north || south)) {
    const aspect = b.w / b.h;
    // follow whichever axis the pointer moved further
    if (Math.abs(w - b.w) / b.w > Math.abs(h - b.h) / b.h) h = w / aspect;
    else w = h * aspect;
  }
  w = Math.max(minW, w);
  h = Math.max(minH, h);
  const dw = w - b.w;
  const dh = h - b.h;
  // the centre moves by half of each change, along the box's own axes, towards the dragged side
  const shift = rotatePoint({ x: (east ? dw : west ? -dw : 0) / 2, y: (south ? dh : north ? -dh : 0) / 2 }, { x: 0, y: 0 }, b.rot);
  const c = center(b);
  const nc = { x: c.x + shift.x, y: c.y + shift.y };
  return { x: nc.x - w / 2, y: nc.y - h / 2, w, h, rot: b.rot };
}

/** the angle (degrees) to give a box when its rotate handle is dragged to `p` */
export function angleToward(c: Pt, p: Pt, snap: boolean): number {
  let deg = (Math.atan2(p.y - c.y, p.x - c.x) / RAD) + 90;
  deg = ((deg % 360) + 540) % 360 - 180;
  if (snap) deg = Math.round(deg / 15) * 15;
  return Math.round(deg * 10) / 10;
}

export interface SnapResult {
  dx: number;
  dy: number;
  /** x and y positions of guide lines to draw */
  guides: { x: number[]; y: number[] };
}

/**
 * Moves `moving` by (dx, dy) and pulls it onto nearby alignment lines: the page's edges and middle,
 * and the edges and middles of the other objects. `threshold` is in page units.
 */
export function snapMove(moving: Rect, dx: number, dy: number, others: Rect[], page: { w: number; h: number }, threshold: number): SnapResult {
  const nx = moving.x + dx;
  const ny = moving.y + dy;
  const xs = [nx, nx + moving.w / 2, nx + moving.w];
  const ys = [ny, ny + moving.h / 2, ny + moving.h];
  const targetsX = [0, page.w / 2, page.w];
  const targetsY = [0, page.h / 2, page.h];
  for (const o of others) {
    targetsX.push(o.x, o.x + o.w / 2, o.x + o.w);
    targetsY.push(o.y, o.y + o.h / 2, o.y + o.h);
  }
  let bestX: { d: number; at: number } | null = null;
  let bestY: { d: number; at: number } | null = null;
  for (const t of targetsX) for (const x of xs) if (Math.abs(t - x) <= threshold && (!bestX || Math.abs(t - x) < Math.abs(bestX.d))) bestX = { d: t - x, at: t };
  for (const t of targetsY) for (const y of ys) if (Math.abs(t - y) <= threshold && (!bestY || Math.abs(t - y) < Math.abs(bestY.d))) bestY = { d: t - y, at: t };
  return {
    dx: dx + (bestX?.d ?? 0),
    dy: dy + (bestY?.d ?? 0),
    guides: { x: bestX ? [bestX.at] : [], y: bestY ? [bestY.at] : [] },
  };
}

/** align a set of boxes to each other or to the page */
export type AlignTo = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

export function alignDelta(b: Rect, to: AlignTo, frame: Rect): Pt {
  switch (to) {
    case 'left': return { x: frame.x - b.x, y: 0 };
    case 'center': return { x: frame.x + frame.w / 2 - (b.x + b.w / 2), y: 0 };
    case 'right': return { x: frame.x + frame.w - (b.x + b.w), y: 0 };
    case 'top': return { x: 0, y: frame.y - b.y };
    case 'middle': return { x: 0, y: frame.y + frame.h / 2 - (b.y + b.h / 2) };
    case 'bottom': return { x: 0, y: frame.y + frame.h - (b.y + b.h) };
  }
}
