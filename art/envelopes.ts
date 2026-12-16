// Envelopes. Each one is four layers so the viewer can open it: the inside back, the lining of the
// flap, the front pocket (drawn over the letter) and the outside of the flap. All share one
// geometry (480 x 320, the flap hinged along the top edge, its tip 168 down), so any envelope can
// replace any other without moving the letter or the seal.

import { art, at, c, circle, defs, envelope, ellipse, group, path, radial, seeded, stroke, url, type Draft } from './kit.ts';
import { blossom } from './leaves.ts';

const W = 480;
const H = 320;
const TIP = 168;
const FLAP = `M4 0H476Q480 0 478 4L246 ${TIP - 4}Q240 ${TIP + 2} 234 ${TIP - 4}L2 4Q0 0 4 0Z`;
const POCKET = `M0 4Q0 0 4 0L234 ${TIP - 4}Q240 ${TIP + 2} 246 ${TIP - 4}L476 0Q480 0 480 4V312Q480 320 472 320H8Q0 320 0 312Z`;
const BACK = `M8 0H472Q480 0 480 8V312Q480 320 472 320H8Q0 320 0 312V8Q0 0 8 0Z`;

const star = (cx: number, cy: number, r: number, points = 5): string => {
  let d = '';
  for (let i = 0; i < points * 2; i++) {
    const a = (Math.PI * i) / points - Math.PI / 2;
    const rr = i % 2 ? r * 0.42 : r;
    d += `${i ? 'L' : 'M'}${Math.round((cx + Math.cos(a) * rr) * 100) / 100} ${Math.round((cy + Math.sin(a) * rr) * 100) / 100}`;
  }
  return `${d}Z`;
};

interface Style {
  id: string;
  name: string;
  tags: string[];
  slots: [string, string, string][];
  collection?: string;
  /** shared definitions (gradients, patterns) */
  defs?: string;
  /** the colour tokens used for the main paper and the lining */
  paper: string;
  lining: string;
  /** extra drawing over each layer */
  backExtra?: string;
  linerExtra?: string;
  frontExtra?: string;
  flapExtra?: string;
  /** outline colour */
  edge?: string;
  /** a path that replaces the straight flap edge, for scalloped and decorative styles */
  flapPath?: string;
}

function build(s: Style): Draft {
  const edge = s.edge ?? c('paper', 'd', 26);
  const defsText = s.defs ?? '';
  // shared shading: the pocket's folds, and a soft shadow under the flap
  const folds =
    stroke(`M2 318L${240 - 3} ${TIP + 2}`, c('paper', 'd', 18), 1.1, 'stroke-opacity="0.55"') +
    stroke(`M478 318L${240 + 3} ${TIP + 2}`, c('paper', 'd', 18), 1.1, 'stroke-opacity="0.55"') +
    path(`M0 4L${240 - 6} ${TIP - 2}L0 312Z`, c('paper', 'd', 6), 'fill-opacity="0.35"') +
    path(`M${W} 4L${240 + 6} ${TIP - 2}L${W} 312Z`, c('paper', 'd', 6), 'fill-opacity="0.35"') +
    path(`M2 318L${240 - 3} ${TIP + 2}L${240 + 3} ${TIP + 2}L478 318Z`, c('paper', 'l', 10), 'fill-opacity="0.35"');
  const flapShape = s.flapPath ?? FLAP;
  return envelope({
    id: s.id,
    name: s.name,
    tags: s.tags,
    w: W,
    h: H,
    slots: s.slots,
    ...(s.collection ? { collection: s.collection } : {}),
    layers: {
      back: defsText + path(BACK, s.lining.replace('}}', '|d8}}').replace('||', '|'), `stroke="${edge}" stroke-width="1.2"`) + (s.backExtra ?? ''),
      liner: path(flapShape, s.lining, `stroke="${edge}" stroke-width="1.2" stroke-linejoin="round"`) + (s.linerExtra ?? ''),
      front: path(POCKET, s.paper, `stroke="${edge}" stroke-width="1.3" stroke-linejoin="round"`) + folds + (s.frontExtra ?? '') + stroke(`M4 2L${234} ${TIP - 5}Q240 ${TIP + 1} 246 ${TIP - 5}L476 2`, c('paper', 'd', 30), 1.2, 'stroke-opacity="0.6"'),
      flapOuter: path(flapShape, s.paper, `stroke="${edge}" stroke-width="1.3" stroke-linejoin="round"`) + path(`M10 6L${236} ${TIP - 12}L244 ${TIP - 12}L470 6Z`, c('paper', 'l', 12), 'fill-opacity="0.25"') + (s.flapExtra ?? ''),
      hingeY: 0,
      flapH: TIP,
      seal: { x: 240, y: TIP - 8 },
    },
  });
}

/** a dotted line along the flap's two edges and the pocket's top, like stitching */
const stitch = (key: string): string => stroke(`M12 9L${236} ${TIP - 18}M${244} ${TIP - 18}L468 9`, c(key, 'd', 30), 1.2, 'stroke-dasharray="4 4" stroke-opacity="0.7"');

export function freeEnvelopes(): Draft[] {
  const out: Draft[] = [];

  out.push(
    build({
      id: 'env.ivory',
      name: 'Ivory envelope',
      tags: ['envelope', 'classic', 'ivory', 'letter'],
      slots: [['paper', 'Paper', '#F6EBDD'], ['lining', 'Lining', '#E9C3CC'], ['dots', 'Lining pattern', '#F7DDE3']],
      paper: c('paper'),
      lining: c('lining'),
      linerExtra: [...Array(14)].map((_, i) => circle(60 + i * 28, 20 + (i % 3) * 22, 3.2, c('dots'), 'fill-opacity="0.8"')).join(''),
      backExtra: [...Array(10)].map((_, i) => circle(30 + i * 48, 250 + (i % 2) * 22, 3.6, c('dots'), 'fill-opacity="0.8"')).join(''),
      flapExtra: stitch('paper'),
    }),
  );

  {
    const r = seeded('kraft-env');
    const fiberList: string[] = [];
    for (let i = 0; i < 90; i++) {
      const x = r() * W;
      const y = r() * H;
      fiberList.push(stroke(`M${x.toFixed(1)} ${y.toFixed(1)}l${(r() * 16 - 8).toFixed(1)} ${(r() * 6 - 3).toFixed(1)}`, c('paper', 'd', 22), 1, 'stroke-opacity="0.3"'));
    }
    const fibers = fiberList.join('');
    out.push(
      build({
        id: 'env.kraft',
        name: 'Kraft envelope',
        tags: ['envelope', 'kraft', 'rustic', 'brown'],
        slots: [['paper', 'Paper', '#C9A27A'], ['lining', 'Lining', '#F6EBDD'], ['dots', 'Lining pattern', '#E4C9B8']],
        paper: c('paper'),
        lining: c('lining'),
        linerExtra: [...Array(12)].map((_, i) => circle(50 + i * 34, 24 + (i % 2) * 26, 4, c('dots'))).join(''),
        frontExtra: fibers + stroke('M14 306H466', c('paper', 'd', 34), 1.4, 'stroke-dasharray="7 6" stroke-opacity="0.6"'),
        flapExtra: fiberList.slice(0, 30).join('') + stitch('paper'),
      }),
    );
  }

  {
    const pearls = (y: number): string => [...Array(15)].map((_, i) => circle(30 + i * 30, y, 2.6, c('trim'))).join('');
    out.push(
      build({
        id: 'env.blush',
        name: 'Blush envelope',
        tags: ['envelope', 'blush', 'romantic', 'pink'],
        slots: [['paper', 'Paper', '#F4DCE3'], ['lining', 'Lining', '#E9E0F4'], ['trim', 'Trim', '#FFF8F1']],
        paper: c('paper'),
        lining: c('lining'),
        linerExtra: path('M30 10L240 140L450 10', 'none', `stroke="${c('trim')}" stroke-width="2.4" stroke-dasharray="1 7" stroke-linecap="round"`),
        frontExtra: pearls(300),
        flapExtra: path('M30 14L240 146L450 14', 'none', `stroke="${c('trim')}" stroke-width="2.6" stroke-dasharray="1 8" stroke-linecap="round"`),
      }),
    );
  }

  return out;
}

export function premiumEnvelopes(): Draft[] {
  const collection = 'vintage-envelopes';
  const out: Draft[] = [];

  // airmail: a striped border
  {
    const frame = `M0 0H${W}V${H}H0Z M16 16V${H - 16}H${W - 16}V16Z`;
    const stripes = defs(
      `<pattern id="@@air" width="34" height="34" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="17" height="34" fill="${c('red')}"/><rect x="17" width="17" height="34" fill="${c('blue')}"/></pattern>`,
    );
    out.push(
      build({
        id: 'env.airmail',
        name: 'Airmail envelope',
        tags: ['envelope', 'airmail', 'travel', 'vintage'],
        collection,
        slots: [['paper', 'Paper', '#FBF6EC'], ['lining', 'Lining', '#DDE8F4'], ['red', 'Red stripes', '#D9534F'], ['blue', 'Blue stripes', '#3F6FB5']],
        defs: stripes,
        paper: c('paper'),
        lining: c('lining'),
        frontExtra: path(frame, url('air'), 'fill-rule="evenodd" fill-opacity="0.92"') + path(`M16 16H${W - 16}V${H - 16}H16Z`, 'none', `stroke="${c('paper', 'd', 24)}" stroke-width="1"`),
        flapExtra: path(`M0 0H${W}L${W - 18} 22H18Z`, url('air'), 'fill-opacity="0.92"') + path(`M0 0L18 22L${240 - 6} ${TIP - 24}L${240} ${TIP - 4}L${240 - 18} ${TIP - 30}L10 8Z`, url('air'), 'fill-opacity="0.92"') + path(`M${W} 0L${W - 18} 22L${240 + 6} ${TIP - 24}L${240} ${TIP - 4}L${240 + 18} ${TIP - 30}L${W - 10} 8Z`, url('air'), 'fill-opacity="0.92"'),
        linerExtra: path(`M0 0H${W}L${W - 18} 22H18Z`, c('blue'), 'fill-opacity="0.5"'),
      }),
    );
  }

  // victorian lace: a scalloped flap and a lace border
  {
    let scallop = 'M4 0';
    const n = 8;
    // scalloped edges: small arcs along the two diagonals
    const pts: [number, number][] = [];
    for (let i = 0; i <= n; i++) pts.push([4 + (236 * i) / n, (TIP * i) / n]);
    for (let i = 1; i <= n; i++) pts.push([240 + (236 * i) / n, TIP - (TIP * i) / n]);
    scallop = `M4 0H476`;
    const rightDown: [number, number][] = [];
    for (let i = 0; i <= n; i++) rightDown.push([476 - (236 * i) / n, (TIP * i) / n]);
    scallop += rightDown.slice(1).map(([x, y], i) => `A15 15 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}`).join('');
    const leftUp: [number, number][] = [];
    for (let i = 0; i <= n; i++) leftUp.push([240 - (236 * i) / n, TIP - (TIP * i) / n]);
    scallop += leftUp.slice(1).map(([x, y]) => `A15 15 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}`).join('') + 'Z';
    const lace = (y: number): string => [...Array(15)].map((_, i) => at(30 + i * 30, y, circle(0, 0, 5, 'none', `stroke="${c('lace', 'd', 12)}" stroke-width="1.2"`) + circle(0, 0, 1.6, c('lace', 'd', 12)))).join('');
    out.push(
      build({
        id: 'env.lace',
        name: 'Victorian lace envelope',
        tags: ['envelope', 'lace', 'victorian', 'romantic'],
        collection,
        slots: [['paper', 'Paper', '#FBF3EA'], ['lining', 'Lining', '#C98799'], ['lace', 'Lace', '#E9D9C6']],
        paper: c('paper'),
        lining: c('lining'),
        flapPath: scallop,
        frontExtra: lace(24) + lace(300),
        flapExtra: [...Array(5)].map((_, i) => circle(150 + i * 45, 48 + Math.abs(2 - i) * -6 + 24, 3, 'none', `stroke="${c('lace', 'd', 14)}" stroke-width="1.2"`)).join('') + path('M120 28C180 70 300 70 360 28', 'none', `stroke="${c('lace', 'd', 14)}" stroke-width="1.2" stroke-dasharray="2 5"`),
        linerExtra: [...Array(9)].map((_, i) => path(star(60 + i * 45, 22 + (i % 2) * 28, 6, 8), c('lace', 'l', 20), 'fill-opacity="0.55"')).join(''),
      }),
    );
  }

  // old parchment
  {
    const shade = radial('pg', 240, 160, 330, [[0, c('paper', 'l', 10), 0], [0.55, c('paper', 'd', 12), 0.25], [1, c('paper', 'd', 48), 0.85]]);
    const stain = ellipse(110, 220, 46, 30, c('paper', 'd', 30), 'fill-opacity="0.18"', -20) + ellipse(380, 120, 34, 22, c('paper', 'd', 30), 'fill-opacity="0.16"', 30) + ellipse(300, 260, 28, 16, c('paper', 'd', 36), 'fill-opacity="0.18"', 10);
    out.push(
      build({
        id: 'env.parchment',
        name: 'Old parchment envelope',
        tags: ['envelope', 'parchment', 'antique', 'story'],
        collection,
        slots: [['paper', 'Parchment', '#E5D2A8'], ['lining', 'Lining', '#C9A27A']],
        defs: defs(shade),
        paper: c('paper'),
        lining: c('lining'),
        frontExtra: path(POCKET, url('pg'), 'fill-opacity="1"') + stain + stroke('M60 280C90 262 120 292 150 270M330 300C360 286 392 304 430 284', c('paper', 'd', 46), 1.2, 'stroke-opacity="0.5"'),
        flapExtra: path(FLAP, url('pg')) + ellipse(140, 40, 30, 14, c('paper', 'd', 34), 'fill-opacity="0.18"', 15) + stroke('M100 24C140 60 190 80 240 120', c('paper', 'd', 46), 1, 'stroke-opacity="0.4"'),
      }),
    );
  }

  // pressed garden: dried blossoms and leaves under the paper
  {
    let front = '';
    const sprig = (x: number, y: number, deg: number, s: number, id: string): string =>
      at(
        x,
        y,
        stroke('M0 0C4 -20 -4 -40 2 -58', c('leaf', 'd', 6), 1.6, 'stroke-opacity="0.8"') +
          path('M2 -22C14 -26 22 -20 24 -12C14 -10 6 -14 2 -22Z', c('leaf'), 'fill-opacity="0.75"') +
          path('M0 -36C-12 -42 -20 -36 -22 -28C-12 -26 -4 -30 0 -36Z', c('leaf'), 'fill-opacity="0.75"') +
          blossom(id, 2, -62, 11, 'petal', 'centre', 5, 0),
        deg,
        s,
      );
    front += sprig(70, 300, -10, 1.1, 'pg1') + sprig(410, 300, 8, 1.0, 'pg2') + sprig(240, 306, 0, 0.9, 'pg3');
    out.push(
      build({
        id: 'env.pressed-garden',
        name: 'Pressed garden envelope',
        tags: ['envelope', 'pressed', 'flowers', 'garden'],
        collection,
        slots: [['paper', 'Paper', '#FAF3E6'], ['lining', 'Lining', '#DDE8D6'], ['petal', 'Blossoms', '#E9A2B1'], ['centre', 'Centres', '#F2C14E'], ['leaf', 'Leaves', '#7DA177']],
        paper: c('paper'),
        lining: c('lining'),
        frontExtra: front,
        flapExtra: sprig(150, 58, 40, 0.9, 'pg4') + sprig(330, 58, -40, 0.9, 'pg5'),
        linerExtra: [...Array(10)].map((_, i) => at(46 + i * 43, 20 + (i % 2) * 26, path('M0 0C6 -6 12 -2 10 6C4 8 0 6 0 0Z', c('leaf'), 'fill-opacity="0.55"'), i * 40)).join(''),
      }),
    );
  }

  // midnight stars
  {
    const r = seeded('midnight-env');
    let stars = '';
    for (let i = 0; i < 26; i++) stars += path(star(10 + r() * (W - 20), 190 + r() * 120, 2 + r() * 5, 5), c('gold'), `fill-opacity="${(0.55 + r() * 0.4).toFixed(2)}"`);
    let flapStars = '';
    for (let i = 0; i < 12; i++) flapStars += path(star(40 + r() * (W - 80), 14 + r() * 80, 2 + r() * 4, 5), c('gold'), `fill-opacity="${(0.55 + r() * 0.4).toFixed(2)}"`);
    out.push(
      build({
        id: 'env.midnight',
        name: 'Midnight stars envelope',
        tags: ['envelope', 'midnight', 'stars', 'night'],
        collection,
        slots: [['paper', 'Paper', '#26335A'], ['lining', 'Lining', '#F3E3B8'], ['gold', 'Stars', '#F2C14E']],
        paper: c('paper'),
        lining: c('lining'),
        edge: c('paper', 'd', 40),
        frontExtra: stars + path('M392 232A26 26 0 1 0 392 284A20 20 0 1 1 392 232Z', c('gold'), 'fill-opacity="0.9"'),
        flapExtra: flapStars,
        linerExtra: [...Array(9)].map((_, i) => path(star(60 + i * 45, 22 + (i % 2) * 30, 5, 5), c('paper'), 'fill-opacity="0.35"')).join(''),
      }),
    );
  }

  return out;
}

export { group };
