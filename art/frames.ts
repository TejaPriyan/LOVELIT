// Frames: decorative surrounds with a see-through window, so a photograph placed behind shows through (free).
// Each frame draws its own shadow as an offset copy of the same outline, so the window stays clear and
// the frame casts a thin shadow onto whatever sits behind it.

import { art, at, c, circle, defs, ellipse, leafAt, linear, n, path, stroke, url, type Draft } from './kit.ts';
import { blossom } from './leaves.ts';

const EDGE = (key: string): string => c(key, 'd', 28);
const SHADOW = '#30262C';

/** the shadow of an outline: the same hollow shape, nudged down and to the right */
const shadowOf = (d: string, dx = 4, dy = 5, opacity = 0.14): string => path(d, SHADOW, `fill-rule="evenodd" fill-opacity="${opacity}" transform="translate(${dx} ${dy})"`);

/** a scalloped square outline made of outward-bulging arcs, `k` per side */
function scalloped(x: number, y: number, w: number, h: number, k: number): string {
  const sx = w / k;
  const sy = h / k;
  const rx = sx / 2;
  const ry = sy / 2;
  let d = `M${n(x)} ${n(y)}`;
  for (let i = 0; i < k; i++) d += `A${n(rx)} ${n(rx)} 0 0 1 ${n(x + sx * (i + 1))} ${n(y)}`;
  for (let i = 0; i < k; i++) d += `A${n(ry)} ${n(ry)} 0 0 1 ${n(x + w)} ${n(y + sy * (i + 1))}`;
  for (let i = 0; i < k; i++) d += `A${n(rx)} ${n(rx)} 0 0 1 ${n(x + w - sx * (i + 1))} ${n(y + h)}`;
  for (let i = 0; i < k; i++) d += `A${n(ry)} ${n(ry)} 0 0 1 ${n(x)} ${n(y + h - sy * (i + 1))}`;
  return `${d}Z`;
}

/** a rounded rectangle as path text, for cut-out windows */
function roundRect(x: number, y: number, w: number, h: number, r: number): string {
  return `M${n(x + r)} ${n(y)}H${n(x + w - r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + w)} ${n(y + r)}V${n(y + h - r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + w - r)} ${n(y + h)}H${n(x + r)}A${n(r)} ${n(r)} 0 0 1 ${n(x)} ${n(y + h - r)}V${n(y + r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + r)} ${n(y)}Z`;
}

/** a strip of washi tape with notched ends, centred on (0, 0) */
function tapePiece(len: number, wid: number, key: string): string {
  const L = len / 2;
  const W = wid / 2;
  const d = `M${-L} ${-W}L${-L + 4} ${-W / 2}L${-L} 0L${-L + 4} ${W / 2}L${-L} ${W}L${L} ${W}L${L - 4} ${W / 2}L${L} 0L${L - 4} ${-W / 2}L${L} ${-W}Z`;
  return path(d, c(key), `fill-opacity="0.86" stroke="${EDGE(key)}" stroke-width="0.9" stroke-opacity="0.7" stroke-linejoin="round"`) + stroke(`M${-L + 8} ${-W * 0.35}H${L - 8}`, c(key, 'l', 34), 1.6, 'stroke-opacity="0.5"');
}

export function frames(): Draft[] {
  const out: Draft[] = [];

  // an instant-photo card
  {
    const d = 'M6 6H230V282H6ZM22 22V214H214V22Z';
    out.push(
      art({
        id: 'frame.polaroid',
        name: 'Instant photo frame',
        category: 'frames',
        tags: ['polaroid', 'photo', 'frame', 'instant', 'memory'],
        w: 240,
        h: 290,
        slots: [['card', 'Card', '#FFFDF8']],
        markup:
          shadowOf(d, 3, 4, 0.16) +
          path(d, c('card'), `fill-rule="evenodd" stroke="${c('card', 'd', 14)}" stroke-width="1"`) +
          path('M22 22H214V214H22Z', 'none', `stroke="${c('card', 'd', 22)}" stroke-width="1.4" stroke-opacity="0.8"`) +
          stroke('M12 12H224', c('card', 'l', 20), 1.4, 'stroke-opacity="0.8"'),
      }),
    );
  }

  // an arched window
  {
    const d = 'M10 320V120A110 110 0 0 1 230 120V320ZM36 296V122A84 84 0 0 1 204 122V296Z';
    out.push(
      art({
        id: 'frame.arch',
        name: 'Arched window frame',
        category: 'frames',
        tags: ['arch', 'window', 'frame', 'wedding', 'portrait'],
        w: 240,
        h: 330,
        slots: [['frame', 'Frame', '#E2CBAE']],
        markup:
          defs(linear('ag', 0, 0, 240, 330, [[0, c('frame', 'l', 10)], [1, c('frame', 'd', 8)]])) +
          shadowOf(d, 4, 5, 0.14) +
          path(d, url('ag'), `fill-rule="evenodd" stroke="${EDGE('frame')}" stroke-width="1.4" stroke-linejoin="round"`) +
          path('M36 296V122A84 84 0 0 1 204 122V296Z', 'none', `stroke="${c('frame', 'd', 24)}" stroke-width="3"`) +
          path('M18 312V121A102 102 0 0 1 222 121V312', 'none', `stroke="${c('frame', 'l', 30)}" stroke-width="1.4" stroke-opacity="0.7"`) +
          path('M120 28L128 38L120 48L112 38Z', c('frame', 'd', 14), `stroke="${EDGE('frame')}" stroke-width="1"`),
      }),
    );
  }

  // an oval gilt frame
  {
    const d = 'M12 165a118 152 0 1 0 236 0a118 152 0 1 0 -236 0ZM36 165a94 128 0 1 0 188 0a94 128 0 1 0 -188 0Z';
    const crest =
      at(130, 20, path('M0 0C-14 -4 -24 4 -28 14C-18 12 -8 10 0 0Z', c('gold', 'd', 6), `stroke="${EDGE('gold')}" stroke-width="1"`)) +
      at(130, 20, path('M0 0C14 -4 24 4 28 14C18 12 8 10 0 0Z', c('gold', 'd', 6), `stroke="${EDGE('gold')}" stroke-width="1"`)) +
      circle(130, 14, 9, c('gold', 'l', 8), `stroke="${EDGE('gold')}" stroke-width="1.2"`);
    out.push(
      art({
        id: 'frame.oval-gold',
        name: 'Oval gilt frame',
        category: 'frames',
        tags: ['oval', 'gold', 'frame', 'portrait', 'vintage'],
        w: 260,
        h: 330,
        slots: [['gold', 'Gilding', '#D9B36C']],
        markup:
          defs(linear('og', 20, 10, 240, 320, [[0, c('gold', 'l', 26)], [0.45, c('gold')], [1, c('gold', 'd', 18)]])) +
          shadowOf(d, 4, 5, 0.12) +
          path(d, url('og'), `fill-rule="evenodd" stroke="${EDGE('gold')}" stroke-width="1.4"`) +
          ellipse(130, 165, 94, 128, 'none', `stroke="${c('gold', 'd', 26)}" stroke-width="2.6"`) +
          ellipse(130, 165, 104, 138, 'none', `stroke="${c('gold', 'd', 12)}" stroke-width="4" stroke-dasharray="0.1 8" stroke-linecap="round"`) +
          ellipse(130, 165, 114, 148, 'none', `stroke="${c('gold', 'l', 34)}" stroke-width="1.2" stroke-opacity="0.7"`) +
          crest,
      }),
    );
  }

  // a scalloped mat with stitching
  {
    const d = `${scalloped(20, 20, 230, 230, 10)}${roundRect(56, 56, 158, 158, 14)}`;
    out.push(
      art({
        id: 'frame.scallop',
        name: 'Scalloped mat',
        category: 'frames',
        tags: ['scallop', 'mat', 'frame', 'sweet', 'photo'],
        w: 270,
        h: 270,
        slots: [['mat', 'Mat', '#F4DCE3']],
        markup:
          shadowOf(d, 3, 4, 0.12) +
          path(d, c('mat'), `fill-rule="evenodd" stroke="${EDGE('mat')}" stroke-width="1.3" stroke-linejoin="round"`) +
          path(roundRect(60, 60, 150, 150, 11), 'none', `stroke="${c('mat', 'd', 24)}" stroke-width="1.4" stroke-opacity="0.8"`) +
          path(roundRect(38, 38, 194, 194, 14), 'none', `stroke="${c('mat', 'd', 26)}" stroke-width="1.3" stroke-dasharray="5 4" stroke-linecap="round" stroke-opacity="0.8"`),
      }),
    );
  }

  // a plain wooden window with flowers growing across two corners
  {
    const d = 'M16 16H284V234H16ZM40 40V210H260V40Z';
    const cluster = (id: string): string =>
      leafAt(0, 0, 75, 50, 15, c('leaf'), c('leaf', 'd', 26), c('leaf', 'd', 20)) +
      leafAt(0, 0, 118, 54, 16, c('leaf', 'l', 8), c('leaf', 'd', 26), c('leaf', 'd', 20)) +
      leafAt(0, 0, 160, 46, 14, c('leaf'), c('leaf', 'd', 26), c('leaf', 'd', 20)) +
      blossom(`${id}a`, 6, 4, 19, 'petal', 'centre', 5, 10) +
      blossom(`${id}b`, 32, 12, 15, 'petal', 'centre', 5, 40) +
      blossom(`${id}c`, 10, 34, 14, 'petal', 'centre', 5, 70) +
      circle(26, -6, 4, c('petal', 'l', 10), `stroke="${c('petal', 'd', 24)}" stroke-width="0.8"`) +
      circle(44, 0, 3.4, c('petal', 'l', 10), `stroke="${c('petal', 'd', 24)}" stroke-width="0.8"`);
    out.push(
      art({
        id: 'frame.floral-window',
        name: 'Window with flowers',
        category: 'frames',
        tags: ['floral', 'window', 'frame', 'garden', 'photo'],
        w: 300,
        h: 250,
        slots: [['frame', 'Frame', '#D7BE9E'], ['petal', 'Flowers', '#E8A1B3'], ['centre', 'Flower centres', '#F2C14E'], ['leaf', 'Leaves', '#7C9A6D']],
        markup:
          shadowOf(d, 4, 5, 0.13) +
          path(d, c('frame'), `fill-rule="evenodd" stroke="${EDGE('frame')}" stroke-width="1.4" stroke-linejoin="round"`) +
          path('M40 40H260V210H40Z', 'none', `stroke="${c('frame', 'd', 24)}" stroke-width="2.4"`) +
          stroke('M24 24H276', c('frame', 'l', 30), 1.4, 'stroke-opacity="0.7"') +
          at(32, 34, cluster('fa'), 0, 1.3) +
          at(268, 216, cluster('fb'), 180, 1.3),
      }),
    );
  }

  // four strips of tape holding a picture at its corners
  {
    const W = 300;
    const H = 230;
    const m = 36;
    const piece = (x: number, y: number, deg: number): string => at(x, y, tapePiece(70, 24, 'tape'), deg);
    out.push(
      art({
        id: 'frame.tape-corners',
        name: 'Taped corners',
        category: 'frames',
        tags: ['tape', 'washi', 'corners', 'scrapbook', 'photo'],
        w: W,
        h: H,
        slots: [['tape', 'Tape', '#E3A9B8']],
        markup: piece(m, m, -45) + piece(W - m, m, 45) + piece(m, H - m, 45) + piece(W - m, H - m, -45),
      }),
    );
  }

  return out;
}
