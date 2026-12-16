// Butterflies: four free, three in the butterfly pack. Each is drawn as one right wing pair and its
// mirror, with a small body on top, so they stay symmetrical when recoloured.

import { art, at, c, circle, defs, ellipse, group, path, radial, stroke, url, type Draft } from './kit.ts';

const FORE = 'M5 -3C26 -58 88 -84 114 -56C124 -38 108 -10 72 4C42 10 16 6 5 0Z';
const HIND = 'M5 3C34 4 76 14 82 42C84 66 54 78 34 62C18 48 9 26 5 3Z';
const TAILED_HIND = 'M5 3C34 4 74 8 86 36C92 54 80 70 70 100L58 90C54 80 44 78 34 62C18 48 9 26 5 3Z';

function bodyOf(key: string): string {
  return (
    ellipse(0, 24, 3.6, 21, c(key), `stroke="${c(key, 'l', 20)}" stroke-width="0.6"`) +
    ellipse(0, -3, 5.6, 14, c(key)) +
    circle(0, -20, 5.4, c(key)) +
    stroke('M-2 -23C-8 -40 -20 -50 -30 -49', c(key), 1.5) +
    stroke('M2 -23C8 -40 20 -50 30 -49', c(key), 1.5) +
    circle(-30, -49, 2.2, c(key)) +
    circle(30, -49, 2.2, c(key))
  );
}

/**
 * The right half drawn once, then mirrored for the left. The gradients are declared once and used by both
 * halves (they are in user space, so the mirror flips them with the wing): an id may appear only once in a page.
 */
function butterfly(right: string, bodyKey: string): string {
  const DEFS = /<defs>[\s\S]*?<\/defs>/g;
  const shared = (right.match(DEFS) ?? []).join('');
  const drawing = right.replace(DEFS, '');
  return at(120, 108, shared + group(drawing, 'scale(-1 1)') + drawing + bodyOf(bodyKey));
}

const gradient = (id: string, key: string, tipKey = key): string =>
  radial(id, 4, 0, 118, [
    [0, c(key, 'l', 14)],
    [0.62, c(key)],
    [1, c(tipKey, 'd', 8)],
  ]);

const veins = (pts: [number, number][], key: string, w = 1.2, o = 0.7): string => pts.map(([x, y]) => stroke(`M7 -1L${x} ${y}`, c(key), w, `stroke-opacity="${o}"`)).join('');

export function freeButterflies(): Draft[] {
  const out: Draft[] = [];

  // monarch
  {
    const wings = defs(gradient('mg', 'wing')) + path(HIND, url('mg'), `stroke="${c('edge')}" stroke-width="3.4" stroke-linejoin="round"`) + path(FORE, url('mg'), `stroke="${c('edge')}" stroke-width="3.4" stroke-linejoin="round"`);
    const lines = veins([[108, -50], [100, -28], [84, -8], [62, 2]], 'edge', 1.5, 0.85) + veins([[74, 38], [56, 56], [38, 58]], 'edge', 1.5, 0.85);
    const dots = [[112, -46], [104, -30], [92, -12], [74, -2], [82, 40], [70, 56], [52, 64]].map(([x, y]) => circle(x as number, y as number, 2.4, c('spot'))).join('');
    out.push(art({ id: 'wing.monarch', name: 'Monarch butterfly', category: 'butterflies', tags: ['butterfly', 'monarch', 'orange', 'spring'], w: 240, h: 200, slots: [['wing', 'Wings', '#E8832F'], ['edge', 'Edges and body', '#2E2428'], ['spot', 'Spots', '#FFF8F1']], markup: butterfly(wings + lines + dots, 'edge') }));
  }

  // blue
  {
    const wings =
      defs(radial('bg', 4, 0, 118, [[0, c('wing', 'd', 20)], [0.4, c('wing')], [0.85, c('wing', 'l', 22)], [1, c('wing', 'l', 40)]])) +
      path(HIND, url('bg'), `stroke="${c('edge')}" stroke-width="2.6" stroke-linejoin="round"`) +
      path(FORE, url('bg'), `stroke="${c('edge')}" stroke-width="2.6" stroke-linejoin="round"`);
    const lines = veins([[108, -50], [96, -26], [78, -6]], 'edge', 1, 0.45) + veins([[74, 38], [54, 56]], 'edge', 1, 0.45);
    const shine = path('M30 -20C54 -44 84 -56 100 -48C84 -30 60 -16 34 -12Z', '#ffffff', 'fill-opacity="0.22"');
    const fringe = [[112, -48], [118, -38], [112, -22], [96, -4], [80, 6], [80, 46], [70, 62], [56, 68]].map(([x, y]) => circle(x as number, y as number, 1.8, '#FFF8F1')).join('');
    out.push(art({ id: 'wing.blue', name: 'Blue butterfly', category: 'butterflies', tags: ['butterfly', 'blue', 'morpho', 'calm'], w: 240, h: 200, slots: [['wing', 'Wings', '#5C8FD6'], ['edge', 'Edges and body', '#2A3556']], markup: butterfly(wings + lines + shine + fringe, 'edge') }));
  }

  // swallowtail
  {
    const wings =
      defs(radial('sg', 4, 0, 118, [[0, c('wing', 'l', 18)], [0.7, c('wing')], [1, c('wing', 'd', 6)]])) +
      path(TAILED_HIND, url('sg'), `stroke="${c('edge')}" stroke-width="3" stroke-linejoin="round"`) +
      path(FORE, url('sg'), `stroke="${c('edge')}" stroke-width="3" stroke-linejoin="round"`);
    const bands =
      path('M12 -10C34 -40 72 -60 108 -52C112 -46 112 -42 108 -38C70 -42 40 -22 18 0Z', c('edge'), 'fill-opacity="0.9"') +
      path('M46 -2C66 -14 86 -12 100 -26C100 -16 90 -4 70 4Z', c('edge'), 'fill-opacity="0.9"') +
      path('M14 8C40 10 66 18 76 36C54 34 30 24 14 14Z', c('edge'), 'fill-opacity="0.85"') +
      circle(72, 50, 5, c('spot'), `stroke="${c('edge')}" stroke-width="1.4"`) +
      circle(62, 68, 3.4, c('spot'), `stroke="${c('edge')}" stroke-width="1.2"`);
    out.push(art({ id: 'wing.swallowtail', name: 'Swallowtail butterfly', category: 'butterflies', tags: ['butterfly', 'swallowtail', 'yellow', 'garden'], w: 240, h: 220, slots: [['wing', 'Wings', '#F2D14B'], ['edge', 'Stripes and body', '#2E2428'], ['spot', 'Spots', '#6DA7E0']], markup: at(0, 0, butterfly(wings + bands, 'edge')) }));
  }

  // cabbage white
  {
    const wings =
      defs(radial('wg', 4, 0, 118, [[0, c('wing', 'd', 6)], [0.35, c('wing')], [1, c('wing', 'l', 4)]])) +
      path(HIND, url('wg'), `stroke="${c('tip', 'l', 20)}" stroke-width="2" stroke-linejoin="round"`) +
      path(FORE, url('wg'), `stroke="${c('tip', 'l', 20)}" stroke-width="2" stroke-linejoin="round"`);
    const marks = path('M80 -76C98 -76 116 -66 118 -52C122 -40 112 -26 104 -26C108 -44 100 -60 80 -76Z', c('tip'), 'fill-opacity="0.8"') + circle(62, -26, 5.4, c('tip', 'd', 20)) + circle(84, -10, 4.4, c('tip', 'd', 20)) + veins([[104, -48], [92, -26], [76, -6]], 'tip', 1, 0.45) + veins([[76, 38], [56, 56]], 'tip', 1, 0.4);
    out.push(art({ id: 'wing.white', name: 'White butterfly', category: 'butterflies', tags: ['butterfly', 'white', 'delicate', 'garden'], w: 240, h: 200, slots: [['wing', 'Wings', '#FBF4E8'], ['tip', 'Wing tips and body', '#6B6469']], markup: butterfly(wings + marks, 'tip') }));
  }

  return out;
}

export function premiumButterflies(): Draft[] {
  const COLLECTION = 'butterfly-animation';
  const out: Draft[] = [];

  // peacock: four large eye spots
  {
    const eye = (x: number, y: number, r: number): string =>
      circle(x, y, r, c('rim'), `stroke="${c('edge')}" stroke-width="1.2"`) + circle(x, y, r * 0.72, c('edge')) + circle(x, y, r * 0.5, c('eyeblue')) + circle(x, y, r * 0.24, c('edge')) + circle(x - r * 0.15, y - r * 0.18, r * 0.1, '#ffffff', 'fill-opacity="0.8"');
    const wings =
      defs(radial('pg', 4, 0, 118, [[0, c('wing', 'l', 8)], [0.6, c('wing')], [1, c('wing', 'd', 24)]])) +
      path(HIND, url('pg'), `stroke="${c('edge')}" stroke-width="3" stroke-linejoin="round"`) +
      path(FORE, url('pg'), `stroke="${c('edge')}" stroke-width="3" stroke-linejoin="round"`);
    const trim = path('M62 -70C88 -78 112 -62 114 -50C108 -56 88 -62 62 -70Z', c('rim'), 'fill-opacity="0.6"');
    out.push(art({ id: 'wing.peacock', name: 'Peacock butterfly', category: 'butterflies', collection: COLLECTION, tags: ['butterfly', 'peacock', 'eyes', 'bold'], w: 240, h: 200, slots: [['wing', 'Wings', '#9A4338'], ['edge', 'Edges and body', '#2A1F26'], ['rim', 'Eye rim', '#F2C14E'], ['eyeblue', 'Eye centre', '#4F7FC9']], markup: butterfly(wings + trim + eye(88, -34, 17) + eye(56, 42, 12) + veins([[100, -20], [70, 0]], 'edge', 1, 0.5), 'edge') }));
  }

  // glasswing: clear panes in dark frames
  {
    const wings =
      path(HIND, c('wing'), `fill-opacity="0.22" stroke="${c('edge')}" stroke-width="3.4" stroke-linejoin="round"`) +
      path(FORE, c('wing'), `fill-opacity="0.22" stroke="${c('edge')}" stroke-width="3.4" stroke-linejoin="round"`) +
      veins([[108, -50], [100, -30], [86, -10], [66, 2], [34, 6]], 'edge', 1.3, 0.7) +
      veins([[74, 38], [56, 56], [38, 58], [20, 40]], 'edge', 1.3, 0.7) +
      path('M60 -66C86 -76 110 -64 114 -52C108 -58 86 -62 60 -66Z', c('rim'), 'fill-opacity="0.85"') +
      path('M30 -22C54 -44 84 -56 100 -48C84 -30 60 -16 34 -12Z', '#ffffff', 'fill-opacity="0.35"');
    out.push(art({ id: 'wing.glasswing', name: 'Glasswing butterfly', category: 'butterflies', collection: COLLECTION, tags: ['butterfly', 'glasswing', 'clear', 'delicate'], w: 240, h: 200, slots: [['wing', 'Glass', '#BFE0E8'], ['edge', 'Frames and body', '#4A3B3F'], ['rim', 'Wing edge', '#C98799']], markup: butterfly(wings, 'edge') }));
  }

  // sunset: orange fading to violet
  {
    const wings =
      defs(
        `<linearGradient id="@@sg" gradientUnits="userSpaceOnUse" x1="4" y1="-40" x2="110" y2="60"><stop offset="0" stop-color="${c('warm')}"/><stop offset="0.55" stop-color="${c('mid')}"/><stop offset="1" stop-color="${c('cool')}"/></linearGradient>`,
      ) +
      path(HIND, url('sg'), `stroke="${c('edge')}" stroke-width="2.6" stroke-linejoin="round"`) +
      path(FORE, url('sg'), `stroke="${c('edge')}" stroke-width="2.6" stroke-linejoin="round"`);
    const lines = veins([[108, -50], [98, -28], [82, -8]], 'edge', 1, 0.4) + veins([[74, 38], [54, 56]], 'edge', 1, 0.4);
    const sheen = path('M28 -18C54 -46 84 -56 100 -48C84 -30 60 -16 32 -10Z', '#ffffff', 'fill-opacity="0.24"');
    out.push(art({ id: 'wing.sunset', name: 'Sunset butterfly', category: 'butterflies', collection: COLLECTION, tags: ['butterfly', 'sunset', 'gradient', 'warm'], w: 240, h: 200, slots: [['warm', 'Inner wing', '#F2A65A'], ['mid', 'Middle', '#E5718B'], ['cool', 'Outer wing', '#7A5CB5'], ['edge', 'Edges and body', '#3A2A3A']], markup: butterfly(wings + lines + sheen, 'edge') }));
  }

  return out;
}
