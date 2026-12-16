// Paper: notes, tags, tape and labels (free) and the scrapbook ephemera pack (premium).

import { art, at, c, circle, defs, ellipse, leafAt, n, path, rect, seeded, stroke, url, type Draft } from './kit.ts';
import { blossom } from './leaves.ts';

const EDGE = (key: string): string => c(key, 'd', 28);
const SHADOW = '#30262C';
const COLLECTION = 'scrapbook-ephemera';

/** points along a straight edge with a little sideways wobble, for torn paper; the start point is not included */
function torn(id: string, x1: number, y1: number, x2: number, y2: number, amp: number, step: number): string {
  const rnd = seeded(id);
  const len = Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.max(4, Math.round(len / step));
  const nx = -(y2 - y1) / len;
  const ny = (x2 - x1) / len;
  let d = '';
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const off = (rnd() - 0.5) * 2 * amp;
    d += `L${n(x1 + (x2 - x1) * t + nx * off)} ${n(y1 + (y2 - y1) * t + ny * off)}`;
  }
  return `${d}L${n(x2)} ${n(y2)}`;
}

/** a rectangle with half-circle scallops along every edge, `kx` across and `ky` down */
function scallopRect(x: number, y: number, w: number, h: number, kx: number, ky: number): string {
  const sx = w / kx;
  const sy = h / ky;
  let d = `M${n(x)} ${n(y)}`;
  for (let i = 0; i < kx; i++) d += `A${n(sx / 2)} ${n(sx / 2)} 0 0 1 ${n(x + sx * (i + 1))} ${n(y)}`;
  for (let i = 0; i < ky; i++) d += `A${n(sy / 2)} ${n(sy / 2)} 0 0 1 ${n(x + w)} ${n(y + sy * (i + 1))}`;
  for (let i = 0; i < kx; i++) d += `A${n(sx / 2)} ${n(sx / 2)} 0 0 1 ${n(x + w - sx * (i + 1))} ${n(y + h)}`;
  for (let i = 0; i < ky; i++) d += `A${n(sy / 2)} ${n(sy / 2)} 0 0 1 ${n(x)} ${n(y + h - sy * (i + 1))}`;
  return `${d}Z`;
}

/** a circular hole as path text, for evenodd cut-outs */
const hole = (cx: number, cy: number, r: number): string => `M${n(cx - r)} ${n(cy)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`;

/** a rounded rectangular hole */
function slot(x: number, y: number, w: number, h: number, r: number): string {
  return `M${n(x + r)} ${n(y)}H${n(x + w - r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + w)} ${n(y + r)}V${n(y + h - r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + w - r)} ${n(y + h)}H${n(x + r)}A${n(r)} ${n(r)} 0 0 1 ${n(x)} ${n(y + h - r)}V${n(y + r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + r)} ${n(y)}Z`;
}

const shadowOf = (d: string, dx = 3, dy = 4, opacity = 0.13): string => path(d, SHADOW, `fill-rule="evenodd" fill-opacity="${opacity}" transform="translate(${dx} ${dy})"`);

/** a five-point star centred on (0, 0) */
function star(outer: number, inner: number): string {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI * i) / 5 - Math.PI / 2;
    d += `${i === 0 ? 'M' : 'L'}${n(Math.cos(a) * r)} ${n(Math.sin(a) * r)}`;
  }
  return `${d}Z`;
}

/** a strip of washi tape: notched ends, a pattern clipped to the strip */
function washi(id: string, w: number, h: number, pattern: string): string {
  const z = 5;
  const teeth = 5;
  let d = `M0 0H${w}`;
  for (let i = 0; i < teeth; i++) d += `L${w - z} ${n((h * (i + 0.5)) / teeth)}L${w} ${n((h * (i + 1)) / teeth)}`;
  d += `L0 ${h}`;
  for (let i = teeth - 1; i >= 0; i--) d += `L${z} ${n((h * (i + 0.5)) / teeth)}L0 ${n((h * i) / teeth)}`;
  d += 'Z';
  return (
    defs(`<clipPath id="@@${id}c"><path d="${d}"/></clipPath>`) +
    shadowOf(d, 2, 3, 0.1) +
    path(d, c('tape'), 'fill-opacity="0.92"') +
    `<g clip-path="${url(`${id}c`)}">${pattern}</g>` +
    path(d, 'none', `stroke="${EDGE('tape')}" stroke-width="0.9" stroke-opacity="0.6" stroke-linejoin="round"`)
  );
}

export function freePaper(): Draft[] {
  const out: Draft[] = [];

  // a ruled page torn from a notebook
  {
    const d = `M12 20${torn('note', 12, 20, 252, 20, 4.5, 9)}L252 292L12 292Z`;
    let rules = '';
    for (let y = 70; y <= 270; y += 28) rules += stroke(`M12 ${y}H252`, c('rule'), 1.2, 'stroke-opacity="0.75"');
    out.push(
      art({
        id: 'paper.torn-note',
        name: 'Torn notebook page',
        category: 'paper',
        tags: ['note', 'notebook', 'torn', 'page', 'letter', 'paper'],
        w: 264,
        h: 304,
        slots: [['paper', 'Paper', '#FFFDF8'], ['rule', 'Rules', '#B9C9DD'], ['margin', 'Margin line', '#E8A1B3']],
        markup: shadowOf(d, 3, 4) + path(d, c('paper'), `stroke="${c('paper', 'd', 16)}" stroke-width="1" stroke-linejoin="round"`) + rules + stroke('M48 26V290', c('margin'), 1.4, 'stroke-opacity="0.8"'),
      }),
    );
  }

  // a luggage tag with a string
  {
    const d = 'M70 24L120 62V240Q120 246 114 246H26Q20 246 20 240V62Z';
    out.push(
      art({
        id: 'paper.kraft-tag',
        name: 'Gift tag',
        category: 'paper',
        tags: ['tag', 'gift', 'label', 'kraft', 'string'],
        w: 140,
        h: 262,
        slots: [['tag', 'Tag', '#CDA97F'], ['string', 'String', '#A66B7E']],
        markup:
          shadowOf(`${d}${hole(70, 62, 8)}`, 3, 4) +
          path(`${d}${hole(70, 62, 8)}`, c('tag'), `fill-rule="evenodd" stroke="${EDGE('tag')}" stroke-width="1.3" stroke-linejoin="round"`) +
          circle(70, 62, 14, 'none', `stroke="${c('tag', 'd', 20)}" stroke-width="3"`) +
          path('M34 90H106V230H34Z', 'none', `stroke="${c('tag', 'd', 26)}" stroke-width="1.3" stroke-dasharray="5 4" stroke-linecap="round" stroke-opacity="0.8"`) +
          stroke('M40 100L52 100M96 220L104 220M44 216L52 224', c('tag', 'd', 20), 1.2, 'stroke-opacity="0.5"') +
          stroke('M70 62C46 30 40 6 68 6C98 6 96 34 72 60', c('string'), 3) +
          stroke('M70 62C84 44 104 28 128 34', c('string'), 3) +
          stroke('M70 62C84 44 104 28 128 34', c('string', 'l', 24), 1, 'stroke-opacity="0.6"'),
      }),
    );
  }

  // two lengths of washi tape
  {
    let stripes = '';
    for (let x = -60; x < 300; x += 24) stripes += `<path d="M${x} 64L${x + 64} 0" fill="none" stroke="${c('stripe')}" stroke-width="9" stroke-opacity="0.85"/>`;
    out.push(
      art({
        id: 'paper.washi-stripe',
        name: 'Striped washi tape',
        category: 'paper',
        tags: ['washi', 'tape', 'stripe', 'scrapbook', 'sticker'],
        w: 304,
        h: 66,
        slots: [['tape', 'Tape', '#E8A1B3'], ['stripe', 'Stripes', '#FFF8F1']],
        markup: at(2, 1, washi('wst', 300, 64, stripes)),
      }),
    );
    const rnd = seeded('washi-dots');
    let dots = '';
    for (let row = 0; row < 4; row++) for (let col = 0; col < 16; col++) dots += circle(col * 20 + (row % 2 ? 10 : 0) + 4, row * 18 + 8, 4 + rnd() * 0.8, c('stripe'), 'fill-opacity="0.9"');
    out.push(
      art({
        id: 'paper.washi-dots',
        name: 'Dotted washi tape',
        category: 'paper',
        tags: ['washi', 'tape', 'dots', 'scrapbook', 'sticker'],
        w: 304,
        h: 66,
        slots: [['tape', 'Tape', '#B7C9A8'], ['stripe', 'Dots', '#FFF8F1']],
        markup: at(2, 1, washi('wdt', 300, 64, dots)),
      }),
    );
  }

  // a sticky note with a turned-up corner
  {
    const d = 'M10 10H214V160L160 214H10Z';
    out.push(
      art({
        id: 'paper.sticky-note',
        name: 'Sticky note',
        category: 'paper',
        tags: ['sticky', 'note', 'memo', 'reminder', 'paper'],
        w: 226,
        h: 226,
        slots: [['note', 'Note', '#F6E6A2']],
        markup:
          shadowOf(d, 3, 5, 0.14) +
          path(d, c('note'), `stroke="${EDGE('note')}" stroke-width="1" stroke-linejoin="round"`) +
          rect(10, 10, 204, 24, c('note', 'd', 5), 'fill-opacity="0.55"') +
          stroke('M10 34H214', c('note', 'd', 22), 1, 'stroke-opacity="0.5"') +
          path('M214 160L160 214L160 160Z', c('note', 'd', 12), `stroke="${EDGE('note')}" stroke-width="1" stroke-linejoin="round"`) +
          path('M214 160L160 214L186 187Z', c('note', 'l', 22), 'fill-opacity="0.35"'),
      }),
    );
  }

  // an index card
  {
    let rules = '';
    for (let y = 76; y <= 176; y += 25) rules += stroke(`M18 ${y}H292`, c('rule'), 1.2, 'stroke-opacity="0.75"');
    out.push(
      art({
        id: 'paper.lined-card',
        name: 'Index card',
        category: 'paper',
        tags: ['card', 'index', 'lined', 'note', 'recipe', 'paper'],
        w: 316,
        h: 214,
        slots: [['paper', 'Card', '#FFFDF8'], ['rule', 'Rules', '#B9C9DD'], ['head', 'Top line', '#E39AA8']],
        markup:
          path('M13 14H307V204H13Z', SHADOW, 'fill-opacity="0.13" transform="translate(0 0)"') +
          rect(10, 8, 296, 192, c('paper'), `stroke="${c('paper', 'd', 18)}" stroke-width="1"`, 7) +
          stroke('M18 50H292', c('head'), 1.6, 'stroke-opacity="0.85"') +
          rules,
      }),
    );
  }

  // a scalloped label
  {
    const d = scallopRect(10, 10, 240, 120, 12, 6);
    out.push(
      art({
        id: 'paper.scalloped-label',
        name: 'Scalloped label',
        category: 'paper',
        tags: ['label', 'scallop', 'title', 'sticker', 'caption'],
        w: 262,
        h: 142,
        slots: [['label', 'Label', '#FFFDF8'], ['border', 'Stitching', '#C98799']],
        markup:
          shadowOf(d, 3, 4, 0.12) +
          path(d, c('label'), `stroke="${c('label', 'd', 22)}" stroke-width="1.2" stroke-linejoin="round"`) +
          rect(24, 24, 212, 92, 'none', `stroke="${c('border')}" stroke-width="1.4" stroke-dasharray="5 4" stroke-linecap="round" stroke-opacity="0.85"`, 8),
      }),
    );
  }

  return out;
}

export function premiumPaper(): Draft[] {
  const out: Draft[] = [];

  // a ticket stub with a perforation
  {
    const d = 'M10 10H203A9 9 0 0 0 221 10H290V50A12 12 0 0 0 290 80V120H221A9 9 0 0 0 203 120H10V80A12 12 0 0 0 10 50Z';
    out.push(
      art({
        id: 'paper.ticket',
        name: 'Ticket stub',
        category: 'paper',
        tags: ['ticket', 'stub', 'admit', 'cinema', 'concert', 'memory'],
        w: 304,
        h: 134,
        slots: [['ticket', 'Ticket', '#F6E7C1'], ['band', 'Stripes', '#C98799'], ['ink', 'Ink', '#6B5560']],
        collection: COLLECTION,
        markup:
          shadowOf(d, 3, 4) +
          path(d, c('ticket'), `stroke="${c('ticket', 'd', 26)}" stroke-width="1.3" stroke-linejoin="round"`) +
          rect(10, 10, 193, 12, c('band'), 'fill-opacity="0.9"') +
          rect(10, 108, 193, 12, c('band'), 'fill-opacity="0.9"') +
          rect(24, 34, 166, 62, 'none', `stroke="${c('ink')}" stroke-width="1.2" stroke-dasharray="4 3" stroke-opacity="0.55"`, 4) +
          at(107, 65, path(star(24, 10), c('band'), `stroke="${c('band', 'd', 28)}" stroke-width="1.2" stroke-linejoin="round"`)) +
          at(56, 65, path(star(9, 4), c('band', 'l', 8), 'fill-opacity="0.9"')) +
          at(158, 65, path(star(9, 4), c('band', 'l', 8), 'fill-opacity="0.9"')) +
          stroke('M212 24V106', c('ink'), 1.6, 'stroke-dasharray="3 5" stroke-opacity="0.6"') +
          circle(252, 65, 20, 'none', `stroke="${c('ink')}" stroke-width="1.4" stroke-opacity="0.6"`) +
          at(252, 65, path(star(11, 5), c('band'), 'fill-opacity="0.9"')),
      }),
    );
  }

  // a lace doily
  {
    const R = 118;
    const N = 28;
    const chord = 2 * R * Math.sin(Math.PI / N);
    let d = '';
    for (let i = 0; i <= N; i++) {
      const a = (Math.PI * 2 * i) / N - Math.PI / 2;
      const x = 130 + Math.cos(a) * R;
      const y = 130 + Math.sin(a) * R;
      d += i === 0 ? `M${n(x)} ${n(y)}` : `A${n(chord / 2)} ${n(chord / 2)} 0 0 1 ${n(x)} ${n(y)}`;
    }
    d += 'Z';
    let holes = '';
    for (let i = 0; i < 28; i++) holes += hole(130 + Math.cos((Math.PI * 2 * i) / 28) * 100, 130 + Math.sin((Math.PI * 2 * i) / 28) * 100, 4.5);
    for (let i = 0; i < 14; i++) holes += hole(130 + Math.cos((Math.PI * 2 * i) / 14 + 0.2) * 78, 130 + Math.sin((Math.PI * 2 * i) / 14 + 0.2) * 78, 9);
    for (let i = 0; i < 14; i++) holes += hole(130 + Math.cos((Math.PI * 2 * i) / 14 + 0.2) * 52, 130 + Math.sin((Math.PI * 2 * i) / 14 + 0.2) * 52, 4);
    for (let i = 0; i < 8; i++) holes += hole(130 + Math.cos((Math.PI * 2 * i) / 8) * 26, 130 + Math.sin((Math.PI * 2 * i) / 8) * 26, 8);
    holes += hole(130, 130, 6);
    const full = `${d}${holes}`;
    out.push(
      art({
        id: 'paper.doily',
        name: 'Lace doily',
        category: 'paper',
        tags: ['doily', 'lace', 'vintage', 'tea', 'scrapbook'],
        w: 262,
        h: 262,
        slots: [['lace', 'Lace', '#FFFDF8']],
        collection: COLLECTION,
        markup: shadowOf(full, 2, 3, 0.12) + path(full, c('lace'), `fill-rule="evenodd" stroke="${c('lace', 'd', 22)}" stroke-width="1" stroke-linejoin="round"`) + circle(130, 130, 108, 'none', `stroke="${c('lace', 'd', 14)}" stroke-width="1" stroke-opacity="0.6"`),
      }),
    );
  }

  // a glassine envelope
  out.push(
    art({
      id: 'paper.glassine',
      name: 'Glassine envelope',
      category: 'paper',
      tags: ['glassine', 'envelope', 'translucent', 'sleeve', 'scrapbook'],
      w: 290,
      h: 214,
      slots: [['glass', 'Paper', '#E9E0F4'], ['seal', 'Seal', '#C98799']],
      collection: COLLECTION,
      markup:
        path('M14 44H278V204H14Z', SHADOW, 'fill-opacity="0.08" transform="translate(3 4)"') +
        rect(10, 40, 266, 160, c('glass'), `fill-opacity="0.55" stroke="${c('glass', 'd', 34)}" stroke-width="1.3" stroke-opacity="0.85"`, 3) +
        path('M10 40L143 112L276 40Z', c('glass', 'l', 20), `fill-opacity="0.6" stroke="${c('glass', 'd', 34)}" stroke-width="1.2" stroke-opacity="0.85" stroke-linejoin="round"`) +
        stroke('M10 200L110 124M276 200L176 124', c('glass', 'd', 30), 1, 'stroke-opacity="0.55"') +
        stroke('M30 60L60 150M240 70L226 120M96 170L180 176', '#FFFFFF', 2, 'stroke-opacity="0.55"') +
        circle(143, 112, 12, c('seal'), `stroke="${c('seal', 'd', 28)}" stroke-width="1.2"`) +
        stroke('M138 112L142 116L149 107', c('seal', 'l', 40), 1.6, 'stroke-opacity="0.8"'),
    }),
  );

  // a torn piece of map
  {
    const d = `M14 22${torn('map-a', 14, 22, 280, 14, 4, 11)}${torn('map-b', 280, 14, 288, 214, 4, 11)}${torn('map-c', 288, 214, 22, 224, 4, 11)}${torn('map-d', 22, 224, 14, 22, 4, 11)}Z`;
    out.push(
      art({
        id: 'paper.torn-map',
        name: 'Torn map',
        category: 'paper',
        tags: ['map', 'travel', 'torn', 'route', 'adventure', 'journey'],
        w: 304,
        h: 240,
        slots: [['map', 'Paper', '#EFE0C5'], ['water', 'Water', '#B9D2E3'], ['park', 'Parks', '#CADDB9'], ['route', 'Route', '#C98799']],
        collection: COLLECTION,
        markup:
          defs(`<clipPath id="@@mc"><path d="${d}"/></clipPath>`) +
          shadowOf(d, 3, 4) +
          path(d, c('map'), `stroke="${c('map', 'd', 22)}" stroke-width="1" stroke-linejoin="round"`) +
          `<g clip-path="${url('mc')}">` +
          path('M30 60C70 40 110 80 150 60S230 40 270 70L270 20L30 20Z', c('park'), 'fill-opacity="0.85"') +
          path('M180 200C200 160 240 170 262 150L290 150L290 230L180 230Z', c('park'), 'fill-opacity="0.85"') +
          stroke('M-10 150C50 130 90 170 150 150S240 110 320 130', c('water'), 14, 'stroke-opacity="0.95"') +
          stroke('M30 220C60 170 100 120 140 20', c('map', 'd', 22), 3, 'stroke-opacity="0.8"') +
          stroke('M0 100C80 110 160 90 320 120', c('map', 'd', 22), 3, 'stroke-opacity="0.8"') +
          stroke('M200 10C190 70 220 120 210 230', c('map', 'd', 22), 2, 'stroke-opacity="0.7"') +
          stroke('M60 170L110 190L170 176L214 130L244 90', c('route'), 3, 'stroke-dasharray="2 8" stroke-opacity="0.95"') +
          `</g>` +
          stroke('M236 82L252 98M252 82L236 98', c('route', 'd', 12), 4.2) +
          path(d, 'none', `stroke="${c('map', 'd', 30)}" stroke-width="0.9" stroke-opacity="0.8" stroke-linejoin="round"`),
      }),
    );
  }

  // a strip of film with three see-through frames
  {
    let d = slot(4, 4, 392, 132, 6);
    for (let x = 16; x <= 372; x += 22) {
      d += slot(x, 14, 11, 9, 2.5);
      d += slot(x, 117, 11, 9, 2.5);
    }
    for (const x of [26, 148, 270]) d += slot(x, 34, 104, 72, 4);
    out.push(
      art({
        id: 'paper.film-strip',
        name: 'Film strip',
        category: 'paper',
        tags: ['film', 'strip', 'photo', 'cinema', 'negative', 'frames'],
        w: 404,
        h: 146,
        slots: [['film', 'Film', '#3B3036']],
        collection: COLLECTION,
        markup:
          shadowOf(d, 3, 4, 0.16) +
          path(d, c('film'), `fill-rule="evenodd" stroke="${c('film', 'd', 30)}" stroke-width="1"`) +
          stroke('M10 30H394M10 110H394', c('film', 'l', 22), 1, 'stroke-opacity="0.45"'),
      }),
    );
  }

  // a botanical specimen card
  {
    const sprig =
      stroke('M115 232C112 190 118 150 114 98', c('leaf'), 3) +
      leafAt(114, 200, -50, 30, 10, c('leaf'), c('leaf', 'd', 26), c('leaf', 'd', 20)) +
      leafAt(114, 178, 52, 30, 10, c('leaf', 'l', 8), c('leaf', 'd', 26), c('leaf', 'd', 20)) +
      leafAt(114, 150, -48, 26, 9, c('leaf'), c('leaf', 'd', 26), c('leaf', 'd', 20)) +
      leafAt(114, 126, 46, 24, 9, c('leaf', 'l', 8), c('leaf', 'd', 26), c('leaf', 'd', 20)) +
      blossom('spec-a', 114, 92, 18, 'petal', 'centre', 5, 5) +
      blossom('spec-b', 96, 112, 12, 'petal', 'centre', 5, 30) +
      blossom('spec-c', 132, 110, 12, 'petal', 'centre', 5, 60);
    out.push(
      art({
        id: 'paper.specimen-card',
        name: 'Specimen card',
        category: 'paper',
        tags: ['specimen', 'botanical', 'pressed', 'card', 'herbarium', 'flower'],
        w: 236,
        h: 306,
        slots: [['card', 'Card', '#F5ECD9'], ['ink', 'Lines', '#8B6F5A'], ['leaf', 'Leaves', '#7C9A6D'], ['petal', 'Flowers', '#E8A1B3'], ['centre', 'Flower centres', '#F2C14E']],
        collection: COLLECTION,
        markup:
          path('M16 16H228V298H16Z', SHADOW, 'fill-opacity="0.13"') +
          rect(10, 10, 212, 284, c('card'), `stroke="${c('card', 'd', 20)}" stroke-width="1"`, 3) +
          rect(22, 22, 188, 214, 'none', `stroke="${c('ink')}" stroke-width="1.2" stroke-opacity="0.55"`) +
          sprig +
          at(88, 236, path('M-18 -4H18V6H-18Z', '#E3A9B8', 'fill-opacity="0.8"'), -14) +
          at(140, 236, path('M-18 -4H18V6H-18Z', '#E3A9B8', 'fill-opacity="0.8"'), 12) +
          stroke('M34 258H150M34 272H190', c('ink'), 1.2, 'stroke-opacity="0.4"'),
      }),
    );
  }

  // four dark photo corners, open in the middle
  {
    const W = 300;
    const H = 230;
    const tri = (x: number, y: number, sx: number, sy: number): string => `<g transform="translate(${x} ${y}) scale(${sx} ${sy})">${path('M0 0H48L0 48Z', c('corner'), `stroke="${c('corner', 'd', 30)}" stroke-width="1" stroke-linejoin="round"`)}${stroke('M8 7H40', c('corner', 'l', 40), 1.2, 'stroke-opacity="0.5"')}</g>`;
    out.push(
      art({
        id: 'paper.photo-corners',
        name: 'Photo corners',
        category: 'paper',
        tags: ['photo', 'corners', 'album', 'mount', 'scrapbook'],
        w: W,
        h: H,
        slots: [['corner', 'Corners', '#4A3A42']],
        collection: COLLECTION,
        markup: tri(8, 8, 1, 1) + tri(W - 8, 8, -1, 1) + tri(8, H - 8, 1, -1) + tri(W - 8, H - 8, -1, -1),
      }),
    );
  }

  // a paper clip and a drawing pin
  {
    const pin =
      ellipse(0, 26, 11, 3.2, SHADOW, 'fill-opacity="0.18"') +
      stroke('M0 4L0 28', '#8E8896', 2.4) +
      path('M-11 -6L-13 6H13L11 -6Z', c('pin', 'd', 10), `stroke="${EDGE('pin')}" stroke-width="1" stroke-linejoin="round"`) +
      path('M-17 -8H17V-2H-17Z', c('pin', 'd', 6), `stroke="${EDGE('pin')}" stroke-width="1" stroke-linejoin="round"`) +
      path('M-12 -8C-12 -30 12 -30 12 -8Z', c('pin'), `stroke="${EDGE('pin')}" stroke-width="1" stroke-linejoin="round"`) +
      stroke('M-6 -12C-6 -20 -1 -23 4 -23', c('pin', 'l', 40), 2.4, 'stroke-opacity="0.7"');
    out.push(
      art({
        id: 'paper.clip-pin',
        name: 'Paper clip and pin',
        category: 'paper',
        tags: ['clip', 'pin', 'paperclip', 'pushpin', 'office', 'scrapbook'],
        w: 200,
        h: 230,
        slots: [['clip', 'Paper clip', '#A9A3B5'], ['pin', 'Pin', '#C98799']],
        collection: COLLECTION,
        markup:
          stroke('M62 30V168A30 30 0 0 0 122 168V52A20 20 0 0 0 82 52V148', c('clip', 'd', 12), 7) +
          stroke('M62 30V168A30 30 0 0 0 122 168V52A20 20 0 0 0 82 52V148', c('clip'), 4.6) +
          stroke('M66 40V160', c('clip', 'l', 40), 1.4, 'stroke-opacity="0.7"') +
          at(150, 120, pin, 18, 1.6),
      }),
    );
  }

  return out;
}
