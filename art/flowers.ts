// Flowers and bouquets (free). Premium flowers are in flowers-premium.ts and share these helpers.

import { art, at, c, circle, curve, along, defs, dots, ellipse, group, head, leafAt, leafShape, path, petalPath, radial, seeded, spin, stroke, url, type Draft } from './kit.ts';

/** a petal-length gradient: darker at the base, lighter at the tip (works inside any rotation) */
export const petalGrad = (id: string, key: string, base = 14, tip = 10): string =>
  `<linearGradient id="@@${id}" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${c(key, 'd', base)}"/><stop offset="0.55" stop-color="${c(key)}"/><stop offset="1" stop-color="${c(key, 'l', tip)}"/></linearGradient>`;

/** the middle of a daisy-like flower: a domed disc with a few darker flecks */
export function disc(id: string, cx: number, cy: number, r: number, key: string): string {
  return (
    circle(cx, cy, r, c(key), `stroke="${c(key, 'd', 28)}" stroke-width="1.2"`) +
    circle(cx - r * 0.22, cy - r * 0.25, r * 0.55, c(key, 'l', 28), 'fill-opacity="0.55"') +
    dots(`${id}-d`, cx, cy, r * 0.78, Math.round(r * 1.1), Math.max(0.9, r * 0.06), c(key, 'd', 40), 0.7)
  );
}

export function daisyHead(id: string, key: string, cKey: string): string {
  return (
    defs(petalGrad(`${id}g`, key, 12, 4)) +
    head(id, 0, 0, [
      { count: 17, len: 78, wid: 11.5, kind: 'strap', fill: url(`${id}g`), edge: c(key, 'd', 20), vein: c(key, 'd', 16), wobble: 0.06 },
      { count: 17, len: 68, wid: 11, kind: 'strap', fill: url(`${id}g`), edge: c(key, 'd', 20), start: 10.6, wobble: 0.06 },
    ]) +
    disc(id, 0, 0, 21, cKey)
  );
}

function cosmosHead(id: string, key: string, cKey: string): string {
  return (
    defs(petalGrad(`${id}g`, key, 20, 6)) +
    head(id, 0, 0, [{ count: 8, len: 82, wid: 29, kind: 'notch', fill: url(`${id}g`), edge: c(key, 'd', 24), vein: c(key, 'd', 22), wobble: 0.05 }]) +
    circle(0, 0, 14, c(cKey), `stroke="${c(cKey, 'd', 28)}" stroke-width="1.2"`) +
    spin(14, 0, 0, () => `<path d="M0 -10L0 -17" stroke="${c(cKey, 'd', 35)}" stroke-width="2" stroke-linecap="round"/>`) +
    circle(-3, -4, 6, c(cKey, 'l', 35), 'fill-opacity="0.55"')
  );
}

function poppyHead(id: string, key: string, heartKey: string): string {
  return (
    defs(petalGrad(`${id}g`, key, 24, 8)) +
    head(id, 0, 0, [
      { count: 4, len: 78, wid: 40, kind: 'wide', fill: url(`${id}g`), edge: c(key, 'd', 28), start: 22, wobble: 0.06 },
      { count: 4, len: 70, wid: 36, kind: 'wide', fill: url(`${id}g`), edge: c(key, 'd', 28), start: 67, wobble: 0.06 },
    ]) +
    circle(0, 0, 16, c(heartKey), `stroke="${c(heartKey, 'l', 20)}" stroke-width="1"`) +
    spin(18, 0, 0, () => `<path d="M0 -17L0 -27" stroke="${c(heartKey)}" stroke-width="1.6" stroke-linecap="round"/><circle cx="0" cy="-29" r="2.2" fill="${c(heartKey)}"/>`) +
    circle(-4, -5, 5, c(heartKey, 'l', 35), 'fill-opacity="0.5"')
  );
}

function roseHead(id: string, key: string): string {
  const edge = c(key, 'd', 24);
  return (
    defs(petalGrad(`${id}g`, key, 22, 8)) +
    head(id, 0, 0, [
      { count: 5, len: 84, wid: 40, kind: 'round', fill: url(`${id}g`), edge, dist: 4, wobble: 0.05 },
      { count: 5, len: 68, wid: 36, kind: 'round', fill: url(`${id}g`), edge, start: 36, dist: 3, wobble: 0.05 },
      { count: 4, len: 50, wid: 30, kind: 'cup', fill: url(`${id}g`), edge, start: 14, dist: 2, wobble: 0.05 },
    ]) +
    circle(0, 0, 22, c(key, 'd', 6), `stroke="${edge}" stroke-width="1.1"`) +
    stroke('M-2 2C9 0 13 9 4 14C-7 18 -17 8 -13 -4C-9 -17 9 -20 17 -9', c(key, 'd', 38), 2.2) +
    stroke('M2 -2C7 -2 9 3 4 6C-1 8 -6 4 -4 -1', c(key, 'd', 38), 1.8) +
    path('M-14 -14C-6 -22 8 -22 15 -14', 'none', `stroke="${c(key, 'l', 40)}" stroke-width="2" stroke-linecap="round" stroke-opacity="0.7"`)
  );
}

function lilyHead(id: string, key: string, throatKey: string, freckleKey: string, antherKey: string): string {
  const edge = c(key, 'd', 22);
  const stamens = spin(
    6,
    0,
    0,
    (i) => {
      const len = 40 + (i % 2) * 4;
      return `<path d="M0 -6Q${i % 2 ? 6 : -6} ${-len * 0.55} 0 ${-len}" fill="none" stroke="${c(throatKey, 'd', 20)}" stroke-width="1.6" stroke-linecap="round"/><ellipse cx="0" cy="${-len - 2}" rx="3.2" ry="6.5" fill="${c(antherKey)}" stroke="${c(antherKey, 'd', 30)}" stroke-width="0.8"/>`;
    },
    12,
  );
  const freckles = spin(6, 0, 0, (i) => dots(`${id}-f${i}`, 0, -34, 7, 6, 1.5, c(freckleKey), 0.8), 0);
  return (
    defs(petalGrad(`${id}g`, key, 10, 6)) +
    head(id, 0, 0, [
      { count: 3, len: 92, wid: 24, kind: 'point', fill: url(`${id}g`), edge, start: 60, wobble: 0.03 },
      { count: 3, len: 92, wid: 26, kind: 'point', fill: url(`${id}g`), edge, start: 0, wobble: 0.03, vein: c(key, 'd', 22) },
    ]) +
    spin(6, 0, 0, () => `<path d="M0 -4L0 -42" stroke="${c(throatKey)}" stroke-width="5" stroke-linecap="round" stroke-opacity="0.55"/>`, 30) +
    freckles +
    circle(0, 0, 7, c(throatKey, 'd', 10)) +
    stamens
  );
}

function sunflowerHead(id: string, key: string, cKey: string): string {
  return (
    defs(petalGrad(`${id}g`, key, 22, 8)) +
    head(id, 0, 0, [
      { count: 22, len: 86, wid: 12, kind: 'point', fill: url(`${id}g`), edge: c(key, 'd', 30), wobble: 0.07 },
      { count: 22, len: 72, wid: 12, kind: 'point', fill: url(`${id}g`), edge: c(key, 'd', 30), start: 8, wobble: 0.07 },
    ]) +
    circle(0, 0, 33, c(cKey), `stroke="${c(cKey, 'd', 30)}" stroke-width="1.5"`) +
    circle(0, 0, 25, c(cKey, 'd', 12), 'fill-opacity="0.8"') +
    dots(`${id}-seed`, 0, 0, 29, 90, 1.7, c(cKey, 'l', 30), 0.55) +
    dots(`${id}-seed2`, 0, 0, 27, 60, 1.4, c(cKey, 'd', 45), 0.6) +
    circle(-9, -11, 12, c(cKey, 'l', 30), 'fill-opacity="0.25"')
  );
}

/** one tulip standing at (0, 0) and rising about 90 high */
function tulip(key: string, id: string): string {
  const edge = c(key, 'd', 26);
  return (
    defs(`<linearGradient id="@@${id}" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${c(key, 'd', 16)}"/><stop offset="0.6" stop-color="${c(key)}"/><stop offset="1" stop-color="${c(key, 'l', 14)}"/></linearGradient>`) +
    path('M0 0C-28 -4 -34 -48 -22 -84C-9 -62 -3 -34 0 0Z', c(key, 'd', 12), `stroke="${edge}" stroke-width="1.1" stroke-linejoin="round"`) +
    path('M0 0C28 -4 34 -48 22 -84C9 -62 3 -34 0 0Z', c(key, 'd', 12), `stroke="${edge}" stroke-width="1.1" stroke-linejoin="round"`) +
    path('M-22 -6C-31 -42 -12 -74 0 -90C12 -74 31 -42 22 -6C10 5 -10 5 -22 -6Z', url(id), `stroke="${edge}" stroke-width="1.2" stroke-linejoin="round"`) +
    stroke('M-6 -16C-9 -38 -5 -56 -1 -70', c(key, 'l', 30), 2, 'stroke-opacity="0.6"')
  );
}

const stemMarks = (key: string, d: string, w: number): string => stroke(d, c(key, 'd', 28), w + 1.6) + stroke(d, c(key), w);

// ---------------------------------------------------------------------------------------------------

export function freeFlowers(): Draft[] {
  const out: Draft[] = [];

  out.push(
    art({
      id: 'flora.daisy',
      name: 'Daisy',
      category: 'flowers',
      tags: ['daisy', 'meadow', 'friendship', 'head'],
      w: 200,
      h: 200,
      slots: [['petal', 'Petals', '#FBF3E6'], ['centre', 'Centre', '#F2B84B']],
      markup: at(100, 100, daisyHead('daisy', 'petal', 'centre')),
    }),
    art({
      id: 'flora.daisy-stem',
      name: 'Daisy on a stem',
      category: 'flowers',
      tags: ['daisy', 'stem', 'meadow'],
      w: 200,
      h: 330,
      slots: [['petal', 'Petals', '#FBF3E6'], ['centre', 'Centre', '#F2B84B'], ['stem', 'Stem and leaves', '#6E9C6B']],
      markup:
        stemMarks('stem', curve(100, 322, 100, 120, 14), 5) +
        leafAt(103, 250, 46, 62, 15, c('stem'), c('stem', 'd', 28), c('stem', 'd', 20)) +
        leafAt(98, 210, -52, 54, 13, c('stem', 'l', 6), c('stem', 'd', 28), c('stem', 'd', 20)) +
        at(100, 108, daisyHead('daisy-stem', 'petal', 'centre'), 0, 0.92),
    }),
    art({
      id: 'flora.cosmos',
      name: 'Cosmos',
      category: 'flowers',
      tags: ['cosmos', 'wildflower', 'head', 'summer'],
      w: 200,
      h: 200,
      slots: [['petal', 'Petals', '#E88EAA'], ['centre', 'Centre', '#F2C14E']],
      markup: at(100, 100, cosmosHead('cosmos', 'petal', 'centre'), 0, 1.04),
    }),
    art({
      id: 'flora.poppy',
      name: 'Poppy',
      category: 'flowers',
      tags: ['poppy', 'wildflower', 'head', 'red'],
      w: 200,
      h: 200,
      slots: [['petal', 'Petals', '#E2574C'], ['heart', 'Heart', '#3A2B33']],
      markup: at(100, 100, poppyHead('poppy', 'petal', 'heart'), 0, 1.02),
    }),
    art({
      id: 'flora.rose-blush',
      name: 'Blush rose',
      category: 'flowers',
      tags: ['rose', 'love', 'romantic', 'head'],
      w: 200,
      h: 200,
      slots: [['petal', 'Petals', '#F0B4C0']],
      markup: at(100, 100, roseHead('rose-blush', 'petal'), 0, 1.05),
    }),
    art({
      id: 'flora.rose-cream',
      name: 'Cream rose',
      category: 'flowers',
      tags: ['rose', 'wedding', 'sympathy', 'head'],
      w: 200,
      h: 200,
      slots: [['petal', 'Petals', '#F5E4C8']],
      markup: at(100, 100, roseHead('rose-cream', 'petal'), 24, 1.05),
    }),
    art({
      id: 'flora.lily',
      name: 'Lily',
      category: 'flowers',
      tags: ['lily', 'elegant', 'head', 'condolence'],
      w: 200,
      h: 200,
      slots: [['petal', 'Petals', '#FCEFF1'], ['throat', 'Throat', '#C5D56A'], ['freckle', 'Freckles', '#B5546F'], ['anther', 'Anthers', '#E59A3C']],
      markup: at(100, 100, lilyHead('lily', 'petal', 'throat', 'freckle', 'anther'), 0, 1.0),
    }),
    art({
      id: 'flora.lily-blush',
      name: 'Blush lily',
      category: 'flowers',
      tags: ['lily', 'pink', 'head', 'wedding'],
      w: 200,
      h: 200,
      slots: [['petal', 'Petals', '#F3B3C5'], ['throat', 'Throat', '#D7E08A'], ['freckle', 'Freckles', '#A8405F'], ['anther', 'Anthers', '#E4883A']],
      markup: at(100, 100, lilyHead('lily-blush', 'petal', 'throat', 'freckle', 'anther'), 18, 1.0),
    }),
    art({
      id: 'flora.sunflower',
      name: 'Sunflower',
      category: 'flowers',
      tags: ['sunflower', 'summer', 'happy', 'head'],
      w: 220,
      h: 220,
      slots: [['petal', 'Petals', '#F4B731'], ['centre', 'Centre', '#6B4226']],
      markup: at(110, 110, sunflowerHead('sunflower', 'petal', 'centre'), 0, 1.08),
    }),
  );

  // forget-me-not: a curved sprig with small five-petal blossoms
  {
    const id = 'forget-me-not';
    const r = seeded(id);
    let m = '';
    const main = { x1: 96, y1: 322, x2: 118, y2: 70, bow: -34 };
    m += stemMarks('stem', curve(main.x1, main.y1, main.x2, main.y2, main.bow), 3.6);
    const branches: [number, number, number, number, number][] = [
      [0.45, 28, 150, -38, 60],
      [0.6, -34, 120, 26, 40],
      [0.3, -30, 190, -20, 80],
      [0.74, 30, 92, 20, 30],
    ];
    const blossoms: { x: number; y: number; s: number }[] = [{ x: main.x2, y: main.y2, s: 1.15 }];
    for (const [t, dx, ty, bow, rise] of branches) {
      const p = along(main.x1, main.y1, main.x2, main.y2, main.bow, t);
      const x2 = p.x + dx * 1.6;
      const y2 = ty - rise * 0.2;
      m += stemMarks('stem', curve(p.x, p.y, x2, y2, bow), 2.6);
      blossoms.push({ x: x2, y: y2, s: 1 });
    }
    for (const t of [0.12, 0.22, 0.38]) {
      const p = along(main.x1, main.y1, main.x2, main.y2, main.bow, t);
      m += leafAt(p.x, p.y, (r() > 0.5 ? 1 : -1) * (48 + r() * 12), 46 + r() * 10, 9, c('stem'), c('stem', 'd', 28), c('stem', 'd', 20));
    }
    for (const b of blossoms) {
      m += at(
        b.x,
        b.y,
        head(`${id}${b.x}`, 0, 0, [{ count: 5, len: 17, wid: 8.4, kind: 'round', fill: c('petal'), edge: c('petal', 'd', 22), wobble: 0.04 }]) + circle(0, 0, 4.6, c('centre'), `stroke="${c('centre', 'd', 30)}" stroke-width="0.8"`),
        r() * 70,
        b.s,
      );
    }
    for (const [bx, by] of [[150, 128], [64, 168], [136, 188]] as [number, number][]) m += circle(bx, by, 4.4, c('petal', 'l', 6), `stroke="${c('petal', 'd', 22)}" stroke-width="0.9"`);
    out.push(
      art({
        id: 'flora.forget-me-not',
        name: 'Forget-me-not sprig',
        category: 'flowers',
        tags: ['forget-me-not', 'wildflower', 'missing-you', 'sprig'],
        w: 220,
        h: 340,
        slots: [['petal', 'Petals', '#8FB3E6'], ['centre', 'Centres', '#F6D56A'], ['stem', 'Stem and leaves', '#6E9C6B']],
        markup: m,
      }),
    );
  }

  // lavender: a stem with whorls of tiny buds
  {
    const id = 'lavender';
    const r = seeded(id);
    let m = stemMarks('stem', curve(100, 330, 104, 60, 8), 3.4);
    for (let i = 0; i < 18; i++) {
      const t = 0.42 + (i / 17) * 0.54;
      const p = along(100, 330, 104, 60, 8, t);
      const size = 15 - (i / 17) * 7;
      for (const side of [-1, 1]) {
        m += at(p.x + side * 3, p.y, ellipse(side * size * 0.45, 0, size * 0.42, size * 0.8, c('blossom', i % 3 === 0 ? 'l' : undefined, i % 3 === 0 ? 14 : 0), `stroke="${c('blossom', 'd', 28)}" stroke-width="0.9"`), side * (22 + r() * 10));
      }
    }
    m += ellipse(104, 54, 5.6, 11, c('blossom'), `stroke="${c('blossom', 'd', 28)}" stroke-width="0.9"`);
    for (const [t, deg] of [[0.1, -38], [0.16, 36], [0.24, -30]] as [number, number][]) {
      const p = along(100, 330, 104, 60, 8, t);
      m += leafAt(p.x, p.y, deg, 74, 6, c('stem'), c('stem', 'd', 28), c('stem', 'd', 20));
    }
    out.push(
      art({
        id: 'flora.lavender',
        name: 'Lavender sprig',
        category: 'flowers',
        tags: ['lavender', 'wildflower', 'calm', 'sprig'],
        w: 200,
        h: 340,
        slots: [['blossom', 'Blossoms', '#A58AD3'], ['stem', 'Stem and leaves', '#7DA177']],
        markup: m,
      }),
    );
  }

  // baby's breath: branching hair-fine stems with tiny blossoms
  {
    const id = 'babys-breath';
    const r = seeded(id);
    let m = '';
    const tips: [number, number][] = [];
    const branch = (x: number, y: number, ang: number, len: number, depth: number): void => {
      const x2 = x + Math.sin(ang) * len;
      const y2 = y - Math.cos(ang) * len;
      m += stroke(curve(x, y, x2, y2, (r() - 0.5) * 8), c('stem'), depth === 0 ? 3 : 1.6);
      if (depth >= 3) {
        tips.push([x2, y2]);
        return;
      }
      const kids = depth === 0 ? 4 : 3;
      for (let k = 0; k < kids; k++) branch(x + (x2 - x) * (0.5 + 0.12 * k), y + (y2 - y) * (0.5 + 0.12 * k), ang + (k - (kids - 1) / 2) * 0.55 + (r() - 0.5) * 0.2, len * 0.55, depth + 1);
    };
    branch(110, 336, 0.02, 150, 0);
    for (const [x, y] of tips) {
      m += at(x, y, head(`${id}${x}`, 0, 0, [{ count: 5, len: 11, wid: 5.2, kind: 'round', fill: c('blossom'), edge: c('blossom', 'd', 22), wobble: 0.1 }]) + circle(0, 0, 2.6, c('centre')));
    }
    out.push(
      art({
        id: 'flora.babys-breath',
        name: "Baby's breath",
        category: 'flowers',
        tags: ['gypsophila', 'wedding', 'filler', 'sprig'],
        w: 220,
        h: 340,
        slots: [['blossom', 'Blossoms', '#FBF3E6'], ['centre', 'Centres', '#E8D58A'], ['stem', 'Stems', '#8DAE86']],
        markup: m,
      }),
    );
  }

  // tulip bouquet wrapped in paper and tied with a ribbon
  {
    const id = 'bouquet-tulips';
    const tulips: [number, number, number, string, number][] = [
      [70, 150, -16, 'tulip-a', 0.95],
      [162, 146, 15, 'tulip-c', 0.95],
      [116, 112, 0, 'tulip-b', 1.08],
      [92, 166, -6, 'tulip-c', 1.0],
      [140, 164, 7, 'tulip-a', 1.0],
    ];
    let m = '';
    for (const [x, y, deg] of [[78, 212, -22], [160, 212, 20], [118, 198, 4]] as [number, number, number][]) m += leafAt(x, y + 20, deg, 120, 18, c('leaf'), c('leaf', 'd', 28), c('leaf', 'd', 20));
    tulips.forEach(([x, y, deg, key, s], i) => {
      m += stroke(`M${x} ${y} L ${120 + (x - 120) * 0.25} 262`, c('leaf'), 4.6);
      m += at(x, y, tulip(key, `${id}${i}`), deg, s);
    });
    // wrapping paper: a cone with a folded front edge
    m += path('M52 206C80 196 156 196 188 206L136 322C126 330 112 330 102 322Z', c('paper'), `stroke="${c('paper', 'd', 24)}" stroke-width="1.4" stroke-linejoin="round"`);
    m += path('M52 206C76 214 104 226 128 236L100 322C98 326 104 326 102 322Z', c('paper', 'd', 8), 'fill-opacity="0.55"');
    m += stroke('M70 212L112 316M118 214L122 322M168 212L128 316', c('paper', 'd', 22), 1.2, 'stroke-opacity="0.5"');
    m += path('M96 244C108 252 132 252 144 244L140 260C130 266 110 266 100 260Z', c('ribbon'), `stroke="${c('ribbon', 'd', 24)}" stroke-width="1.2" stroke-linejoin="round"`);
    m += path('M120 254C100 238 84 250 92 264C100 270 114 262 120 254Z', c('ribbon', 'l', 8), `stroke="${c('ribbon', 'd', 24)}" stroke-width="1.2"`);
    m += path('M120 254C140 238 156 250 148 264C140 270 126 262 120 254Z', c('ribbon', 'l', 8), `stroke="${c('ribbon', 'd', 24)}" stroke-width="1.2"`);
    m += circle(120, 256, 6, c('ribbon', 'd', 10), `stroke="${c('ribbon', 'd', 30)}" stroke-width="1"`);
    out.push(
      art({
        id: 'flora.bouquet-tulips',
        name: 'Tulip bouquet',
        category: 'flowers',
        tags: ['bouquet', 'tulip', 'spring', 'gift'],
        w: 240,
        h: 340,
        slots: [['tulip-a', 'Tulips', '#E9788E'], ['tulip-b', 'Centre tulip', '#F4B63F'], ['tulip-c', 'Soft tulips', '#F5A9BB'], ['leaf', 'Leaves and stems', '#6E9C6B'], ['paper', 'Wrapping paper', '#EAD9C5'], ['ribbon', 'Ribbon', '#C98799']],
        markup: m,
      }),
    );
  }

  // rose posy: three roses, small blossoms and leaves tied with a ribbon
  {
    const id = 'rose-posy';
    let m = '';
    // stems gather to one point under the bow
    for (const [x, y] of [[62, 150], [178, 150], [120, 104], [86, 130], [154, 130]] as [number, number][]) m += stroke(`M${x} ${y}L120 280`, c('leaf'), 4.5);
    for (const [x, y, deg, len] of [[104, 236, -70, 78], [136, 236, 70, 78], [96, 200, -48, 64], [144, 200, 48, 64], [120, 150, 0, 70]] as [number, number, number, number][]) m += leafAt(x, y, deg, len, 22, c('leaf'), c('leaf', 'd', 28), c('leaf', 'd', 20));
    for (const [x, y] of [[40, 112], [200, 108], [120, 34], [66, 56], [176, 58]] as [number, number][]) {
      m += stroke(`M${x} ${y}L${120 + (x - 120) * 0.2} 280`, c('leaf'), 2.4);
    }
    for (const [x, y] of [[40, 112], [200, 108], [120, 34], [66, 56], [176, 58]] as [number, number][]) {
      m += at(x, y, head(`${id}b${x}`, 0, 0, [{ count: 5, len: 17, wid: 8.6, kind: 'round', fill: c('blossom'), edge: c('blossom', 'd', 22) }]) + circle(0, 0, 4.2, c('centre'), `stroke="${c('centre', 'd', 30)}" stroke-width="0.8"`), x * 3);
    }
    for (const [x, y, s, i] of [[66, 150, 0.7, 1], [174, 150, 0.7, 2], [120, 104, 0.86, 3]] as [number, number, number, number][]) m += at(x, y, roseHead(`${id}${i}`, 'rose'), i * 20, s);
    // the ribbon: two tails, two loops and a knot
    m += path('M118 268C104 286 94 304 90 326L104 320L112 332L124 284Z', c('ribbon', 'd', 6), `stroke="${c('ribbon', 'd', 28)}" stroke-width="1.2" stroke-linejoin="round"`);
    m += path('M122 268C136 286 146 304 150 326L136 320L128 332L116 284Z', c('ribbon', 'd', 6), `stroke="${c('ribbon', 'd', 28)}" stroke-width="1.2" stroke-linejoin="round"`);
    m += path('M120 270C98 250 76 262 84 280C94 288 112 282 120 270Z', c('ribbon', 'l', 6), `stroke="${c('ribbon', 'd', 28)}" stroke-width="1.2" stroke-linejoin="round"`);
    m += path('M120 270C142 250 164 262 156 280C146 288 128 282 120 270Z', c('ribbon', 'l', 6), `stroke="${c('ribbon', 'd', 28)}" stroke-width="1.2" stroke-linejoin="round"`);
    m += circle(120, 272, 7.5, c('ribbon', 'd', 12), `stroke="${c('ribbon', 'd', 32)}" stroke-width="1.1"`);
    out.push(
      art({
        id: 'flora.rose-posy',
        name: 'Rose posy',
        category: 'flowers',
        tags: ['bouquet', 'rose', 'posy', 'love'],
        w: 240,
        h: 340,
        slots: [['rose', 'Roses', '#E9A2B1'], ['blossom', 'Small blossoms', '#FBF3E6'], ['centre', 'Centres', '#F2C14E'], ['leaf', 'Leaves', '#6E9C6B'], ['ribbon', 'Ribbon', '#8B4F63']],
        markup: m,
      }),
    );
  }

  // heart-shaped rose bouquet wrapped in cream paper and tied with a satin bow
  {
    const id = 'heart-bouquet';
    let m = '';
    // paper collar behind the heart of roses
    m += path(
      'M140 244C82 204 28 154 34 102C40 58 82 38 118 54C128 58 135 66 140 74C145 66 152 58 162 54C198 38 240 58 246 102C252 154 198 204 140 244Z',
      c('paper'),
      `stroke="${c('paper', 'd', 24)}" stroke-width="1.4" stroke-linejoin="round"`,
    );
    // botanical leaves framing the outer heart contour
    const foliage: [number, number, number, number][] = [
      [88, 60, -32, 46],
      [54, 96, -68, 48],
      [56, 144, -108, 46],
      [94, 190, -138, 44],
      [192, 60, 32, 46],
      [226, 96, 68, 48],
      [224, 144, 108, 46],
      [186, 190, 138, 44],
      [140, 74, 0, 38],
    ];
    foliage.forEach(([x, y, deg, len], i) => {
      m += leafAt(x, y, deg, len, 14, i % 2 === 0 ? c('leaf') : c('leaf', 'l', 8), c('leaf', 'd', 28), c('leaf', 'd', 20));
    });
    // wrapped paper cone beneath the heart
    m += path('M94 202Q140 226 186 202L152 304Q140 312 128 304Z', c('paper', 'd', 4), `stroke="${c('paper', 'd', 24)}" stroke-width="1.4" stroke-linejoin="round"`);
    m += stroke('M112 214L134 298M140 218V302M168 214L146 298', c('paper', 'd', 22), 1.2, 'stroke-opacity="0.55"');
    // nine roses arranged into a lush heart shape
    const roses: [number, number, number, 'rose-a' | 'rose-b', number][] = [
      [94, 84, 0.44, 'rose-a', -14],
      [186, 84, 0.44, 'rose-a', 14],
      [66, 120, 0.41, 'rose-b', -24],
      [214, 120, 0.41, 'rose-b', 24],
      [140, 102, 0.43, 'rose-b', 8],
      [92, 160, 0.43, 'rose-a', -10],
      [188, 160, 0.43, 'rose-a', 10],
      [140, 194, 0.42, 'rose-b', 18],
      [140, 146, 0.5, 'rose-a', 0],
    ];
    roses.forEach(([x, y, s, key, deg], i) => {
      m += at(x, y, roseHead(`${id}-r${i}`, key), deg, s);
    });
    // tiny baby's-breath pearls tucked between roses
    for (const [bx, by] of [[116, 118], [164, 118], [114, 178], [166, 178], [76, 142], [204, 142]] as [number, number][]) {
      m += circle(bx, by, 4.4, c('rose-b', 'l', 18), `stroke="${c('rose-b', 'd', 20)}" stroke-width="0.8"`);
    }
    // satin ribbon band, bow loops and flowing tails
    m += path('M116 240Q140 248 164 240L160 254Q140 262 120 254Z', c('ribbon'), `stroke="${c('ribbon', 'd', 26)}" stroke-width="1.2" stroke-linejoin="round"`);
    m += path('M136 250C122 272 110 292 106 312L120 304L128 316L142 262Z', c('ribbon', 'd', 6), `stroke="${c('ribbon', 'd', 28)}" stroke-width="1.2" stroke-linejoin="round"`);
    m += path('M144 250C158 272 170 292 174 312L160 304L152 316L138 262Z', c('ribbon', 'd', 6), `stroke="${c('ribbon', 'd', 28)}" stroke-width="1.2" stroke-linejoin="round"`);
    m += path('M140 248C116 228 94 242 104 260C114 268 132 260 140 248Z', c('ribbon', 'l', 8), `stroke="${c('ribbon', 'd', 28)}" stroke-width="1.2" stroke-linejoin="round"`);
    m += path('M140 248C164 228 186 242 176 260C166 268 148 260 140 248Z', c('ribbon', 'l', 8), `stroke="${c('ribbon', 'd', 28)}" stroke-width="1.2" stroke-linejoin="round"`);
    m += circle(140, 250, 7.5, c('ribbon', 'd', 12), `stroke="${c('ribbon', 'd', 32)}" stroke-width="1.1"`);
    out.push(
      art({
        id: 'flora.heart-bouquet',
        name: 'Heart-shaped rose bouquet',
        category: 'flowers',
        tags: ['bouquet', 'heart', 'rose', 'flowers', 'love', 'anniversary', 'romantic', 'sticker'],
        w: 280,
        h: 320,
        slots: [['rose-a', 'Blush roses', '#EC9FB1'], ['rose-b', 'Cream roses', '#F9E6D2'], ['leaf', 'Foliage', '#729B6F'], ['paper', 'Wrapping', '#F6ECE0'], ['ribbon', 'Ribbon', '#C47389']],
        markup: m,
      }),
    );
  }

  return out;
}

export { cosmosHead, poppyHead, roseHead, lilyHead, sunflowerHead, tulip, stemMarks, group, leafShape, petalPath, radial };
