// Leaves, sprigs and the botanical borders built from them (free).

import { along, art, at, c, circle, curve, ellipse, group, head, leafAt, path, seeded, stroke, type Draft } from './kit.ts';
import { stemMarks } from './flowers.ts';

const leafFill = (key = 'leaf', tone = 0): string => (tone > 0 ? c(key, 'l', tone) : tone < 0 ? c(key, 'd', -tone) : c(key));
const edgeOf = (key = 'leaf'): string => c(key, 'd', 28);
const ribOf = (key = 'leaf'): string => c(key, 'd', 20);

/** a blossom of `count` rounded petals, small enough to sit in a border */
export function blossom(id: string, x: number, y: number, size: number, petalKey = 'petal', centreKey = 'centre', count = 5, deg = 0): string {
  return at(
    x,
    y,
    head(id, 0, 0, [{ count, len: size, wid: size * 0.5, kind: 'round', fill: c(petalKey), edge: c(petalKey, 'd', 24), wobble: 0.05 }]) + circle(0, 0, size * 0.26, c(centreKey), `stroke="${c(centreKey, 'd', 30)}" stroke-width="0.8"`),
    deg,
  );
}

/** an arc of leaves in pairs along a circle, for wreaths: angles in degrees measured from straight down */
function wreathLeaves(cx: number, cy: number, radius: number, from: number, to: number, steps: number, len: number, wid: number, key: string, side: 1 | -1): string {
  let m = '';
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = ((from + (to - from) * t) * Math.PI) / 180;
    const x = cx + Math.sin(a) * radius * side;
    const y = cy + Math.cos(a) * radius;
    // direction of travel along the circle, turned out and in
    const travel = (Math.atan2(Math.cos(a) * -1, Math.sin(a) * -1 * side) * 180) / Math.PI + 90;
    const size = 0.8 + 0.35 * Math.sin(t * Math.PI);
    m += leafAt(x, y, travel + 38 * side, len * size, wid * size, leafFill(key, i % 2 ? 5 : 0), edgeOf(key), ribOf(key));
    m += leafAt(x, y, travel - 38 * side, len * size * 0.92, wid * size * 0.92, leafFill(key, i % 2 ? 0 : -6), edgeOf(key), ribOf(key));
  }
  return m;
}

export function leaves(): Draft[] {
  const out: Draft[] = [];

  // a plain sprig of paired leaves
  {
    let m = stemMarks('leaf', curve(100, 332, 116, 40, 22), 3.4);
    for (let i = 0; i < 7; i++) {
      const t = 0.14 + i * 0.12;
      const p = along(100, 332, 116, 40, 22, t);
      const len = 70 - i * 6;
      m += leafAt(p.x, p.y, p.deg - 58, len, len * 0.27, leafFill('leaf', i % 2 ? 6 : 0), edgeOf(), ribOf());
      m += leafAt(p.x, p.y, p.deg + 58, len * 0.95, len * 0.26, leafFill('leaf', i % 2 ? 0 : -6), edgeOf(), ribOf());
    }
    m += leafAt(116, 40, 4, 58, 15, leafFill(), edgeOf(), ribOf());
    out.push(art({ id: 'leaf.sprig', name: 'Leafy sprig', category: 'leaves', tags: ['leaf', 'sprig', 'green', 'botanical'], w: 220, h: 340, slots: [['leaf', 'Leaves', '#6E9C6B']], markup: m }));
  }

  // a fern frond
  {
    let m = stroke(curve(70, 334, 150, 40, 34), c('leaf', 'd', 22), 4);
    for (let i = 0; i < 17; i++) {
      const t = 0.06 + i * 0.054;
      const p = along(70, 334, 150, 40, 34, t);
      const len = 62 * Math.sin(Math.PI * (0.25 + 0.7 * (1 - t)) ) + 8;
      for (const side of [-1, 1]) m += leafAt(p.x, p.y, p.deg + side * 66, len, Math.max(4, len * 0.17), leafFill('leaf', side === 1 ? 4 : -2), edgeOf(), ribOf());
    }
    m += leafAt(150, 40, 8, 26, 6, leafFill(), edgeOf(), ribOf());
    out.push(art({ id: 'leaf.fern', name: 'Fern frond', category: 'leaves', tags: ['fern', 'woodland', 'green', 'frond'], w: 240, h: 340, slots: [['leaf', 'Fronds', '#5F9568']], markup: m }));
  }

  // eucalyptus: round, dusty leaves in pairs
  {
    let m = stemMarks('stem', curve(100, 332, 110, 36, -24), 3);
    for (let i = 0; i < 7; i++) {
      const t = 0.16 + i * 0.12;
      const p = along(100, 332, 110, 36, -24, t);
      const r = 25 - i * 2;
      for (const side of [-1, 1]) {
        m += at(
          p.x,
          p.y,
          stroke(`M0 0L0 -8`, c('stem', 'd', 20), 2) +
            ellipse(0, -8 - r, r * 0.88, r, side === 1 ? c('leaf') : c('leaf', 'l', 8), `stroke="${edgeOf()}" stroke-width="1"`) +
            stroke(`M0 -10L0 ${-6 - r * 1.8}`, ribOf(), 1, 'stroke-opacity="0.55"'),
          p.deg + side * 62,
        );
      }
    }
    m += at(110, 36, ellipse(0, -16, 14, 18, c('leaf'), `stroke="${edgeOf()}" stroke-width="1"`), 4);
    out.push(art({ id: 'leaf.eucalyptus', name: 'Eucalyptus branch', category: 'leaves', tags: ['eucalyptus', 'wedding', 'dusty', 'branch'], w: 220, h: 340, slots: [['leaf', 'Leaves', '#8DB09A'], ['stem', 'Stem', '#8C7A62']], markup: m }));
  }

  // olive branch with olives
  {
    const r = seeded('olive');
    let m = stemMarks('stem', curve(40, 320, 190, 70, 50), 3.4);
    for (let i = 0; i < 9; i++) {
      const t = 0.12 + i * 0.1;
      const p = along(40, 320, 190, 70, 50, t);
      const len = 64 - i * 2.5;
      m += leafAt(p.x, p.y, p.deg + (i % 2 ? 50 : -50), len, 7.5, leafFill('leaf', i % 3 === 0 ? 8 : 0), edgeOf(), ribOf());
      m += leafAt(p.x, p.y, p.deg + (i % 2 ? -62 : 62), len * 0.85, 7, leafFill('leaf', -4), edgeOf(), ribOf());
    }
    for (const t of [0.34, 0.5, 0.66]) {
      const p = along(40, 320, 190, 70, 50, t);
      m += stroke(`M${p.x} ${p.y}q${r() > 0.5 ? 14 : -14} 18 ${r() > 0.5 ? 10 : -10} 30`, c('stem'), 1.8);
      m += ellipse(p.x + (t > 0.5 ? -4 : 8), p.y + 36, 8.5, 12.5, c('olive'), `stroke="${c('olive', 'd', 30)}" stroke-width="1"`, 14);
      m += ellipse(p.x + (t > 0.5 ? -7 : 5), p.y + 31, 2.6, 4.2, c('olive', 'l', 40), 'fill-opacity="0.7"', 14);
    }
    out.push(art({ id: 'leaf.olive', name: 'Olive branch', category: 'leaves', tags: ['olive', 'peace', 'mediterranean', 'branch'], w: 240, h: 340, slots: [['leaf', 'Leaves', '#7C9A6B'], ['stem', 'Branch', '#8C7A62'], ['olive', 'Olives', '#6B7B45']], markup: m }));
  }

  // ginkgo: a fan with fine veins
  {
    let m = stroke('M100 316L100 214', c('stem'), 3.6);
    m += path('M100 218L92 206C44 196 28 138 54 104C66 118 82 116 100 106C118 116 134 118 146 104C172 138 156 196 108 206Z', c('leaf'), `stroke="${edgeOf()}" stroke-width="1.4" stroke-linejoin="round"`);
    m += path('M100 218L92 206C44 196 28 138 54 104C66 118 82 116 100 106Z', c('leaf', 'l', 10), 'fill-opacity="0.45"');
    for (let i = -6; i <= 6; i++) m += stroke(`M100 214L${100 + i * 8.4} ${i % 2 ? 124 : 130}`, ribOf(), 1, 'stroke-opacity="0.45"');
    m += stroke('M100 106L100 124', edgeOf(), 1.4);
    out.push(art({ id: 'leaf.ginkgo', name: 'Ginkgo leaf', category: 'leaves', tags: ['ginkgo', 'autumn', 'single', 'fan'], w: 200, h: 330, slots: [['leaf', 'Leaf', '#D9B64B'], ['stem', 'Stem', '#8C7A62']], markup: m }));
  }

  // laurel sprig
  {
    let m = stemMarks('stem', curve(60, 330, 150, 50, 48), 3);
    for (let i = 0; i < 8; i++) {
      const t = 0.1 + i * 0.105;
      const p = along(60, 330, 150, 50, 48, t);
      m += leafAt(p.x, p.y, p.deg - 52, 56 - i * 3, 12.5, leafFill('leaf', i % 2 ? 6 : 0), edgeOf(), ribOf());
      m += leafAt(p.x, p.y, p.deg + 52, 56 - i * 3, 12.5, leafFill('leaf', i % 2 ? 0 : -6), edgeOf(), ribOf());
    }
    m += leafAt(150, 50, 12, 52, 12, leafFill(), edgeOf(), ribOf());
    out.push(art({ id: 'leaf.laurel', name: 'Laurel sprig', category: 'leaves', tags: ['laurel', 'victory', 'classic', 'sprig'], w: 240, h: 340, slots: [['leaf', 'Leaves', '#6B9A63'], ['stem', 'Stem', '#8C7A62']], markup: m }));
  }

  return out;
}

export function borders(): Draft[] {
  const out: Draft[] = [];

  // a vine that runs along the top and down the left side of a card
  const cornerVine = (id: string, withBlossoms: boolean): string => {
    const r = seeded(id);
    let m = '';
    const arms: [number, number, number, number, number][] = [
      [48, 48, 282, 66, 24],
      [48, 48, 66, 282, -24],
    ];
    for (const [x1, y1, x2, y2, bow] of arms) {
      m += stemMarks('stem', curve(x1, y1, x2, y2, bow), 3.2);
      for (let i = 0; i < 7; i++) {
        const t = 0.1 + i * 0.13;
        const p = along(x1, y1, x2, y2, bow, t);
        const len = 36 - i * 2.4;
        const flip = i % 2 ? 1 : -1;
        m += leafAt(p.x, p.y, p.deg + flip * 58, len, len * 0.3, leafFill('leaf', i % 2 ? 6 : 0), edgeOf(), ribOf());
        if (withBlossoms && i % 3 === 1) m += blossom(`${id}${x2}${i}`, p.x - flip * 14, p.y + flip * 4 + (x2 > y2 ? 14 : 0), 12, 'petal', 'centre', 5, r() * 60);
      }
    }
    if (withBlossoms) {
      m += blossom(`${id}-c1`, 58, 58, 26, 'petal', 'centre', 6, 12);
      m += blossom(`${id}-c2`, 94, 44, 16, 'petal', 'centre', 5, 30);
      m += blossom(`${id}-c3`, 44, 96, 16, 'petal', 'centre', 5, 5);
    } else {
      m += circle(48, 48, 7, c('stem', 'd', 10), `stroke="${c('stem', 'd', 32)}" stroke-width="1"`);
      m += leafAt(48, 48, -40, 40, 12, leafFill('leaf', 8), edgeOf(), ribOf());
    }
    return m;
  };
  out.push(
    art({ id: 'border.vine-corner', name: 'Vine corner', category: 'borders', tags: ['border', 'corner', 'vine', 'frame'], w: 300, h: 300, slots: [['leaf', 'Leaves', '#6E9C6B'], ['stem', 'Vine', '#7A8F5E']], markup: cornerVine('vine-corner', false) }),
    art({ id: 'border.floral-corner', name: 'Floral corner', category: 'borders', tags: ['border', 'corner', 'flowers', 'frame'], w: 300, h: 300, slots: [['leaf', 'Leaves', '#6E9C6B'], ['stem', 'Vine', '#7A8F5E'], ['petal', 'Blossoms', '#F0B4C0'], ['centre', 'Centres', '#F2C14E']], markup: cornerVine('floral-corner', true) }),
  );

  // wreaths
  {
    let m = '';
    for (const side of [1, -1] as const) m += wreathLeaves(150, 150, 108, 12, 150, 10, 46, 12, 'leaf', side);
    for (const side of [1, -1] as const) {
      m += circle(150 + side * 4, 258, 5, c('berry'), `stroke="${c('berry', 'd', 30)}" stroke-width="1"`);
    }
    out.push(art({ id: 'border.laurel-wreath', name: 'Laurel wreath', category: 'borders', tags: ['wreath', 'laurel', 'circle', 'frame', 'victory'], w: 300, h: 300, slots: [['leaf', 'Leaves', '#6B9A63'], ['berry', 'Berries', '#C98799']], markup: m }));
  }
  {
    let m = '';
    for (const side of [1, -1] as const) m += wreathLeaves(150, 150, 110, 16, 156, 8, 44, 11, 'leaf', side);
    const spots: [number, number, number][] = [[28, 38, 34], [250, 74, 30], [52, 200, 26], [232, 214, 36], [150, 262, 30], [24, 128, 22], [262, 150, 22]];
    spots.forEach(([x, y, s], i) => {
      m += blossom(`wreath${i}`, x, y, s * 0.7, 'petal', 'centre', 5 + (i % 2), i * 17);
    });
    out.push(art({ id: 'border.floral-wreath', name: 'Floral wreath', category: 'borders', tags: ['wreath', 'flowers', 'circle', 'frame', 'spring'], w: 300, h: 300, slots: [['leaf', 'Leaves', '#6E9C6B'], ['petal', 'Blossoms', '#F0B4C0'], ['centre', 'Centres', '#F2C14E']], markup: m }));
  }

  // a long vine, for the top or bottom of a page
  {
    const r = seeded('vine-strip');
    let m = '';
    const d = 'M10 56C70 18 120 96 190 56S310 18 380 56S500 96 560 56S620 30 632 50';
    m += stroke(d, c('stem', 'd', 28), 5.2);
    m += stroke(d, c('stem'), 3.4);
    for (let i = 0; i < 12; i++) {
      const x = 40 + i * 48;
      const y = 56 + Math.sin(i * 0.9) * 22 * (i % 2 ? 1 : -1) * 0.35;
      const flip = i % 2 ? 1 : -1;
      m += leafAt(x, y, flip * 62 + (r() - 0.5) * 16, 34 + r() * 8, 10, leafFill('leaf', i % 3 === 0 ? 8 : 0), edgeOf(), ribOf());
      if (i % 4 === 2) m += blossom(`strip${i}`, x + 10, y - flip * 20, 12, 'petal', 'centre', 5, i * 20);
    }
    out.push(art({ id: 'border.vine-strip', name: 'Vine strip', category: 'borders', tags: ['border', 'strip', 'vine', 'divider'], w: 640, h: 110, slots: [['leaf', 'Leaves', '#6E9C6B'], ['stem', 'Vine', '#7A8F5E'], ['petal', 'Blossoms', '#F0B4C0'], ['centre', 'Centres', '#F2C14E']], markup: m }));
  }

  // an ornamental divider drawn with one line
  {
    const half = 'M240 45C220 45 214 28 200 28C186 28 186 46 198 48C214 50 214 30 196 26C176 22 168 52 140 52C112 52 100 38 78 38C58 38 48 52 62 58C74 62 76 46 64 44M240 45C224 45 214 62 198 62C184 62 176 48 160 48';
    let m = stroke(half, c('ink'), 2.4);
    m += group(stroke(half, c('ink'), 2.4), 'translate(480 0) scale(-1 1)');
    m += path('M240 33L249 45L240 57L231 45Z', c('ink'), `stroke="${c('ink', 'd', 20)}" stroke-width="1"`);
    m += circle(14, 52, 3, c('ink')) + circle(466, 52, 3, c('ink'));
    out.push(art({ id: 'border.flourish', name: 'Flourish divider', category: 'borders', tags: ['divider', 'flourish', 'ornament', 'line'], w: 480, h: 90, slots: [['ink', 'Line', '#8B4F63']], markup: m }));
  }

  return out;
}

