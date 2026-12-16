// The botanical flower pack: eight flowers drawn in the same soft gouache style as the free ones.

import { disc, petalGrad } from './flowers.ts';
import { art, at, c, circle, curve, defs, dots, ellipse, head, leafAt, path, seeded, spin, stroke, url, type Draft } from './kit.ts';

const COLLECTION = 'botanical-flowers';

function peonyHead(id: string): string {
  const edge = c('petal', 'd', 22);
  return (
    defs(petalGrad(`${id}g`, 'petal', 20, 10)) +
    head(id, 0, 0, [
      { count: 8, len: 92, wid: 38, kind: 'ruffle', fill: url(`${id}g`), edge, dist: 2, wobble: 0.05 },
      { count: 8, len: 78, wid: 34, kind: 'ruffle', fill: url(`${id}g`), edge, start: 22, dist: 2, wobble: 0.05 },
      { count: 7, len: 64, wid: 30, kind: 'ruffle', fill: url(`${id}g`), edge, start: 9, dist: 2, wobble: 0.06 },
      { count: 6, len: 50, wid: 27, kind: 'ruffle', fill: url(`${id}g`), edge, start: 31, dist: 1, wobble: 0.06 },
      { count: 5, len: 36, wid: 23, kind: 'ruffle', fill: url(`${id}g`), edge, start: 14, wobble: 0.07 },
    ]) +
    circle(0, 0, 14, c('petal', 'd', 14), `stroke="${edge}" stroke-width="1"`) +
    stroke('M-6 4C4 8 10 0 4 -7C-3 -12 -11 -5 -7 1', c('petal', 'd', 38), 1.8) +
    dots(`${id}-s`, 0, 0, 16, 26, 1.6, c('centre'), 0.9)
  );
}

function dahliaHead(id: string): string {
  const edge = c('petal', 'd', 26);
  return (
    defs(petalGrad(`${id}g`, 'petal', 26, 8)) +
    head(id, 0, 0, [
      { count: 16, len: 92, wid: 14, kind: 'point', fill: url(`${id}g`), edge, wobble: 0.04, vein: c('petal', 'd', 20) },
      { count: 16, len: 80, wid: 14, kind: 'point', fill: url(`${id}g`), edge, start: 11.25, wobble: 0.04 },
      { count: 14, len: 66, wid: 13.5, kind: 'point', fill: url(`${id}g`), edge, start: 4, wobble: 0.04 },
      { count: 12, len: 52, wid: 12.5, kind: 'point', fill: url(`${id}g`), edge, start: 17, wobble: 0.05 },
      { count: 10, len: 38, wid: 11, kind: 'point', fill: url(`${id}g`), edge, start: 6, wobble: 0.05 },
      { count: 8, len: 25, wid: 9, kind: 'point', fill: url(`${id}g`), edge, start: 20, wobble: 0.06 },
    ]) +
    circle(0, 0, 8, c('petal', 'd', 34))
  );
}

function ranunculusHead(id: string): string {
  const edge = c('petal', 'd', 22);
  const rings: { count: number; len: number; wid: number; start: number }[] = [
    { count: 12, len: 66, wid: 32, start: 0 },
    { count: 11, len: 58, wid: 29, start: 14 },
    { count: 10, len: 50, wid: 26, start: 6 },
    { count: 9, len: 42, wid: 23, start: 22 },
    { count: 8, len: 34, wid: 20, start: 10 },
    { count: 7, len: 26, wid: 16, start: 30 },
    { count: 6, len: 18, wid: 12, start: 4 },
  ];
  return (
    defs(petalGrad(`${id}g`, 'petal', 22, 8)) +
    head(
      id,
      0,
      0,
      rings.map((r) => ({ ...r, kind: 'round' as const, fill: url(`${id}g`), edge, dist: 0, wobble: 0.05 })),
    ) +
    circle(0, 0, 6, c('heart'), `stroke="${c('heart', 'd', 30)}" stroke-width="0.8"`)
  );
}

function anemoneHead(id: string): string {
  const edge = c('petal', 'd', 22);
  return (
    defs(petalGrad(`${id}g`, 'petal', 10, 4)) +
    head(id, 0, 0, [{ count: 7, len: 76, wid: 33, kind: 'cup', fill: url(`${id}g`), edge, wobble: 0.04, vein: c('petal', 'd', 16) }]) +
    circle(0, 0, 17, c('heart'), `stroke="${c('heart', 'l', 20)}" stroke-width="1"`) +
    spin(34, 0, 0, () => `<path d="M0 -15L0 -29" stroke="${c('heart')}" stroke-width="1.4" stroke-linecap="round"/><circle cx="0" cy="-31" r="2.6" fill="${c('heart')}"/>`) +
    circle(-4, -5, 6, c('heart', 'l', 35), 'fill-opacity="0.5"')
  );
}

function camelliaHead(id: string): string {
  const edge = c('petal', 'd', 24);
  return (
    defs(petalGrad(`${id}g`, 'petal', 20, 8)) +
    head(id, 0, 0, [
      { count: 6, len: 86, wid: 38, kind: 'cup', fill: url(`${id}g`), edge, wobble: 0.04 },
      { count: 6, len: 72, wid: 34, kind: 'cup', fill: url(`${id}g`), edge, start: 30, wobble: 0.04 },
      { count: 5, len: 58, wid: 30, kind: 'cup', fill: url(`${id}g`), edge, start: 12, wobble: 0.05 },
      { count: 5, len: 44, wid: 26, kind: 'cup', fill: url(`${id}g`), edge, start: 36, wobble: 0.05 },
    ]) +
    circle(0, 0, 19, c('petal', 'd', 8), `stroke="${edge}" stroke-width="1"`) +
    spin(28, 0, 0, () => `<path d="M0 -4L0 -17" stroke="${c('stamen', 'd', 18)}" stroke-width="1.3" stroke-linecap="round"/><circle cx="0" cy="-19" r="2.4" fill="${c('stamen')}"/>`) +
    circle(0, 0, 5, c('stamen', 'd', 12))
  );
}

function hydrangea(id: string): string {
  const r = seeded(id);
  let m = '';
  for (const [x, y, deg] of [[86, 196, -58], [154, 196, 58], [120, 226, 6]] as [number, number, number][]) m += leafAt(x, y, deg, 56, 22, c('leaf'), c('leaf', 'd', 28), c('leaf', 'd', 20));
  const tint = ['', 'l8', 'l16', 'd8', 'l24'];
  const florets: { x: number; y: number; z: number }[] = [];
  for (let i = 0; i < 70; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * 78;
    florets.push({ x: 120 + Math.cos(a) * d, y: 108 + Math.sin(a) * d * 0.92, z: r() });
  }
  florets.sort((a, b) => a.y - b.y);
  for (const f of florets) {
    const t = tint[Math.floor(f.z * tint.length) % tint.length] ?? '';
    const mode = t ? (t[0] as 'l' | 'd') : undefined;
    const amount = t ? Number(t.slice(1)) : 0;
    m += at(
      f.x,
      f.y,
      head(`${id}${f.x}`, 0, 0, [{ count: 4, len: 15, wid: 8.6, kind: 'round', fill: c('bloom', mode, amount), edge: c('bloom', 'd', 26), wobble: 0.08 }]) + circle(0, 0, 2.4, c('centre')),
      r() * 90,
      0.9 + f.z * 0.4,
    );
  }
  return m;
}

function magnoliaHead(id: string): string {
  const edge = c('petal', 'd', 20);
  return (
    defs(
      `<linearGradient id="@@${id}g" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${c('blush')}"/><stop offset="0.45" stop-color="${c('petal', 'd', 2)}"/><stop offset="1" stop-color="${c('petal', 'l', 20)}"/></linearGradient>`,
    ) +
    head(id, 0, 0, [
      { count: 3, len: 92, wid: 36, kind: 'cup', fill: url(`${id}g`), edge, start: 60, wobble: 0.03 },
      { count: 3, len: 90, wid: 37, kind: 'cup', fill: url(`${id}g`), edge, start: 0, wobble: 0.03, vein: c('blush', 'd', 10) },
      { count: 3, len: 74, wid: 32, kind: 'cup', fill: url(`${id}g`), edge, start: 30, wobble: 0.04 },
    ]) +
    path('M-9 -4C-8 -26 8 -26 9 -4C4 6 -4 6 -9 -4Z', c('core'), `stroke="${c('core', 'd', 26)}" stroke-width="1"`) +
    dots(`${id}-st`, 0, -4, 14, 22, 1.6, c('anther'), 0.9)
  );
}

function wisteria(id: string): string {
  const r = seeded(id);
  let m = '';
  m += stroke('M20 26C70 4 150 6 204 40', c('vine', 'd', 25), 7);
  m += stroke('M20 26C70 4 150 6 204 40', c('vine'), 4.6);
  for (const [x, y, deg] of [[52, 12, -36], [96, 8, 24], [140, 12, -30], [180, 28, 34], [76, 14, 46]] as [number, number, number][]) m += leafAt(x, y, deg + 180, 38, 11, c('leaf'), c('leaf', 'd', 28), c('leaf', 'd', 20));
  // each raceme hangs from the vine and tapers to a point
  const racemes: [number, number, number, number][] = [
    [64, 16, 230, 0.4],
    [110, 10, 290, 0],
    [152, 16, 250, -0.3],
    [188, 32, 190, -0.5],
  ];
  for (const [x, y, len, sway] of racemes) {
    const count = Math.round(len / 7);
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const px = x + sway * 26 * t * t + (r() - 0.5) * (22 * (1 - t) + 4);
      const py = y + 10 + t * len;
      const size = 11 - 6 * t;
      const tone = i % 3 === 0 ? 'l' : i % 3 === 1 ? 'd' : undefined;
      const amount = tone === 'l' ? 14 : tone === 'd' ? 8 : 0;
      m += at(
        px,
        py,
        ellipse(0, 0, size * 0.62, size * 0.85, c('bloom', tone, amount), `stroke="${c('bloom', 'd', 26)}" stroke-width="0.8"`) + ellipse(0, -size * 0.35, size * 0.4, size * 0.45, c('bloom', 'l', 30), 'fill-opacity="0.6"'),
        (r() - 0.5) * 50,
      );
    }
  }
  return m;
}

export function premiumFlowers(): Draft[] {
  return [
    art({
      id: 'flora.peony',
      name: 'Peony',
      category: 'flowers',
      collection: COLLECTION,
      tags: ['peony', 'luxe', 'head', 'wedding'],
      w: 220,
      h: 220,
      slots: [['petal', 'Petals', '#F2AEC0'], ['centre', 'Stamens', '#F2C14E']],
      markup: at(110, 110, peonyHead('peony'), 0, 1.08),
    }),
    art({
      id: 'flora.dahlia',
      name: 'Dahlia',
      category: 'flowers',
      collection: COLLECTION,
      tags: ['dahlia', 'autumn', 'head', 'bold'],
      w: 220,
      h: 220,
      slots: [['petal', 'Petals', '#E27D60']],
      markup: at(110, 110, dahliaHead('dahlia'), 0, 1.08),
    }),
    art({
      id: 'flora.ranunculus',
      name: 'Ranunculus',
      category: 'flowers',
      collection: COLLECTION,
      tags: ['ranunculus', 'spring', 'head', 'layered'],
      w: 200,
      h: 200,
      slots: [['petal', 'Petals', '#F5B07A'], ['heart', 'Heart', '#7B8F4E']],
      markup: at(100, 100, ranunculusHead('ranunculus'), 0, 1.35),
    }),
    art({
      id: 'flora.anemone',
      name: 'Anemone',
      category: 'flowers',
      collection: COLLECTION,
      tags: ['anemone', 'wedding', 'head', 'monochrome'],
      w: 200,
      h: 200,
      slots: [['petal', 'Petals', '#FBF3E6'], ['heart', 'Heart', '#33293A']],
      markup: at(100, 100, anemoneHead('anemone'), 0, 1.2),
    }),
    art({
      id: 'flora.camellia',
      name: 'Camellia',
      category: 'flowers',
      collection: COLLECTION,
      tags: ['camellia', 'winter', 'head', 'elegant'],
      w: 200,
      h: 200,
      slots: [['petal', 'Petals', '#E88AA0'], ['stamen', 'Stamens', '#F2C14E']],
      markup: at(100, 100, camelliaHead('camellia'), 0, 1.1),
    }),
    art({
      id: 'flora.hydrangea',
      name: 'Hydrangea',
      category: 'flowers',
      collection: COLLECTION,
      tags: ['hydrangea', 'summer', 'cluster', 'blue'],
      w: 240,
      h: 260,
      slots: [['bloom', 'Blossoms', '#8FA9E0'], ['centre', 'Centres', '#F3E3A0'], ['leaf', 'Leaves', '#6E9C6B']],
      markup: hydrangea('hydrangea'),
    }),
    art({
      id: 'flora.magnolia',
      name: 'Magnolia',
      category: 'flowers',
      collection: COLLECTION,
      tags: ['magnolia', 'spring', 'head', 'graceful'],
      w: 220,
      h: 220,
      slots: [['petal', 'Petals', '#FBF1EC'], ['blush', 'Petal bases', '#E9A9BC'], ['core', 'Centre', '#C5D56A'], ['anther', 'Stamens', '#E59A3C']],
      markup: at(110, 110, magnoliaHead('magnolia'), 0, 1.1),
    }),
    art({
      id: 'flora.wisteria',
      name: 'Hanging wisteria',
      category: 'flowers',
      collection: COLLECTION,
      tags: ['wisteria', 'garden', 'hanging', 'purple'],
      w: 224,
      h: 330,
      slots: [['bloom', 'Blossoms', '#A98BD6'], ['vine', 'Vine', '#8A6B4F'], ['leaf', 'Leaves', '#6E9C6B']],
      markup: wisteria('wisteria'),
    }),
  ];
}

export { disc, curve };
