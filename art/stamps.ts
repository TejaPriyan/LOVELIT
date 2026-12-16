// Stamps: wax seals, postage stamps and a postmark (free).

import { art, at, c, circle, defs, head, leafAt, linear, n, path, radial, rect, seeded, stroke, url, type Draft } from './kit.ts';

const EDGE = (key: string): string => c(key, 'd', 28);

/** a closed, smooth, slightly uneven outline, like poured wax */
function blob(id: string, cx: number, cy: number, r: number, jitter: number, count = 14): string {
  const rnd = seeded(id);
  const pts: [number, number][] = [];
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count;
    const rr = r * (1 + (rnd() - 0.5) * 2 * jitter);
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  const mid = (a: [number, number], b: [number, number]): string => `${n((a[0] + b[0]) / 2)} ${n((a[1] + b[1]) / 2)}`;
  let d = `M${mid(pts[count - 1]!, pts[0]!)}`;
  for (let i = 0; i < count; i++) {
    const p = pts[i]!;
    const q = pts[(i + 1) % count]!;
    d += `Q${n(p[0])} ${n(p[1])} ${mid(p, q)}`;
  }
  return `${d}Z`;
}

/** a rectangle whose edges are punched with half-circle notches, like the perforations of a postage stamp */
function perforated(x: number, y: number, w: number, h: number, step: number, r: number): string {
  const nx = Math.max(2, Math.round(w / step));
  const ny = Math.max(2, Math.round(h / step));
  const sx = w / nx;
  const sy = h / ny;
  let d = `M${n(x)} ${n(y)}`;
  for (let i = 0; i < nx; i++) {
    const cx = x + sx * (i + 0.5);
    d += `L${n(cx - r)} ${n(y)}A${n(r)} ${n(r)} 0 0 0 ${n(cx + r)} ${n(y)}`;
  }
  d += `L${n(x + w)} ${n(y)}`;
  for (let i = 0; i < ny; i++) {
    const cy = y + sy * (i + 0.5);
    d += `L${n(x + w)} ${n(cy - r)}A${n(r)} ${n(r)} 0 0 0 ${n(x + w)} ${n(cy + r)}`;
  }
  d += `L${n(x + w)} ${n(y + h)}`;
  for (let i = nx - 1; i >= 0; i--) {
    const cx = x + sx * (i + 0.5);
    d += `L${n(cx + r)} ${n(y + h)}A${n(r)} ${n(r)} 0 0 0 ${n(cx - r)} ${n(y + h)}`;
  }
  d += `L${n(x)} ${n(y + h)}`;
  for (let i = ny - 1; i >= 0; i--) {
    const cy = y + sy * (i + 0.5);
    d += `L${n(x)} ${n(cy + r)}A${n(r)} ${n(r)} 0 0 0 ${n(x)} ${n(cy - r)}`;
  }
  return `${d}Z`;
}

/** the wax disc with its pressed ring; `motif` is drawn in the middle, centred on (90, 90) */
function seal(id: string, motif: string): string {
  return (
    defs(radial(`${id}r`, 70, 66, 110, [[0, c('wax', 'l', 16)], [0.65, c('wax')], [1, c('wax', 'd', 8)]])) +
    path(blob(id, 90, 91, 68, 0.032, 18), url(`${id}r`), `stroke="${EDGE('wax')}" stroke-width="1.4"`) +
    circle(90, 91, 51, 'none', `stroke="${c('wax', 'd', 24)}" stroke-width="2.4" stroke-opacity="0.6"`) +
    circle(90, 91, 51, 'none', `stroke="${c('wax', 'l', 30)}" stroke-width="1.1" stroke-opacity="0.55" transform="translate(1.4 1.4)"`) +
    motif +
    stroke('M38 78A56 56 0 0 1 80 38', c('wax', 'l', 38), 3, 'stroke-opacity="0.55"') +
    stroke('M104 144A56 56 0 0 0 140 120', c('wax', 'd', 30), 3, 'stroke-opacity="0.35"')
  );
}

const WAX = [['wax', 'Wax', '#A8445C']] as [string, string, string][];

export function stamps(): Draft[] {
  const out: Draft[] = [];

  // a wax seal pressed with a rose
  {
    const rose =
      head('seal-rose', 90, 91, [
        { count: 6, len: 40, wid: 19, kind: 'round', fill: c('wax', 'l', 14), edge: c('wax', 'd', 40), start: 15, wobble: 0.03 },
        { count: 5, len: 29, wid: 14.5, kind: 'round', fill: c('wax', 'l', 20), edge: c('wax', 'd', 40), start: 40, wobble: 0.03 },
        { count: 3, len: 16, wid: 9, kind: 'round', fill: c('wax', 'l', 26), edge: c('wax', 'd', 40), start: 70, wobble: 0.03 },
      ]) + stroke('M90 91C96 87 100 93 96 98C90 103 83 97 86 90', c('wax', 'd', 40), 1.6);
    out.push(art({ id: 'stamp.wax-rose', name: 'Wax seal with a rose', category: 'stamps', tags: ['wax', 'seal', 'rose', 'letter', 'envelope'], w: 180, h: 180, slots: WAX, markup: seal('wsr', rose) }));
  }

  // a wax seal pressed with a heart
  {
    const heart =
      at(90, 91, path('M0 30C-38 4 -34 -30 0 -13C34 -30 38 4 0 30Z', c('wax', 'l', 18), `stroke="${c('wax', 'd', 40)}" stroke-width="1.6" stroke-linejoin="round"`) + stroke('M-22 -12C-28 -4 -26 6 -18 14', c('wax', 'l', 36), 2.4, 'stroke-opacity="0.6"'));
    out.push(art({ id: 'stamp.wax-heart', name: 'Wax seal with a heart', category: 'stamps', tags: ['wax', 'seal', 'heart', 'love', 'letter'], w: 180, h: 180, slots: WAX, markup: seal('wsh', heart) }));
  }

  // a postage stamp with a single flower
  {
    const g = 'M85 190C85 160 88 130 85 104';
    const flower =
      stroke(g, c('leaf'), 4.2) +
      leafAt(86, 162, -55, 34, 12, c('leaf'), c('leaf', 'd', 26), c('leaf', 'd', 20)) +
      leafAt(86, 146, 55, 30, 11, c('leaf', 'l', 8), c('leaf', 'd', 26), c('leaf', 'd', 20)) +
      head('stamp-flower', 85, 98, [
        { count: 8, len: 34, wid: 14, kind: 'round', fill: c('petal'), edge: c('petal', 'd', 24), wobble: 0.05 },
        { count: 8, len: 24, wid: 11, kind: 'round', fill: c('petal', 'l', 10), edge: c('petal', 'd', 20), start: 22, wobble: 0.05 },
      ]) +
      circle(85, 98, 9, c('centre'), `stroke="${c('centre', 'd', 30)}" stroke-width="1"`);
    const markup =
      path(perforated(4, 4, 158, 188, 14, 3.6), c('paper'), `stroke="${c('paper', 'd', 22)}" stroke-width="1"`) +
      rect(17, 17, 132, 162, c('ground'), `stroke="${c('ground', 'd', 20)}" stroke-width="1.2"`) +
      rect(22, 22, 122, 152, 'none', `stroke="${c('ground', 'd', 16)}" stroke-width="0.9" stroke-opacity="0.7"`) +
      flower;
    out.push(
      art({
        id: 'stamp.postage-flower',
        name: 'Postage stamp, flower',
        category: 'stamps',
        tags: ['postage', 'stamp', 'flower', 'mail', 'letter'],
        w: 170,
        h: 200,
        slots: [['paper', 'Paper', '#FFFDF8'], ['ground', 'Picture background', '#DDE8D6'], ['petal', 'Flower', '#E8A1B3'], ['centre', 'Flower centre', '#F2C14E'], ['leaf', 'Leaves', '#7C9A6D']],
        markup,
      }),
    );
  }

  // a postage stamp with a heart
  {
    const heart = (x: number, y: number, s: number): string => at(x, y, path('M0 30C-38 4 -34 -30 0 -13C34 -30 38 4 0 30Z', c('heart'), `stroke="${c('heart', 'd', 26)}" stroke-width="1.4" stroke-linejoin="round"`) + stroke('M-20 -12C-26 -4 -24 6 -17 13', c('heart', 'l', 34), 2.2, 'stroke-opacity="0.6"'), 0, s);
    const dotsRing = Array.from({ length: 16 }, (_, i) => {
      const a = (Math.PI * 2 * i) / 16;
      return circle(100 + Math.cos(a) * 52, 80 + Math.sin(a) * 52, 2, c('ground', 'd', 18), 'fill-opacity="0.8"');
    }).join('');
    const markup =
      path(perforated(4, 4, 200, 160, 14, 3.6), c('paper'), `stroke="${c('paper', 'd', 22)}" stroke-width="1"`) +
      rect(17, 17, 174, 134, c('ground'), `stroke="${c('ground', 'd', 20)}" stroke-width="1.2"`) +
      dotsRing +
      heart(104, 82, 1.05) +
      stroke('M30 134H78M130 134H178', c('ground', 'd', 24), 1.4, 'stroke-opacity="0.6"') +
      circle(104, 134, 3, c('heart'));
    out.push(
      art({
        id: 'stamp.postage-heart',
        name: 'Postage stamp, heart',
        category: 'stamps',
        tags: ['postage', 'stamp', 'heart', 'love', 'mail'],
        w: 210,
        h: 170,
        slots: [['paper', 'Paper', '#FFFDF8'], ['ground', 'Picture background', '#F4DCE3'], ['heart', 'Heart', '#C98799']],
        markup,
      }),
    );
  }

  // a round postmark with wavy cancelling lines
  {
    const ink = c('ink');
    const worn = 'stroke-dasharray="52 3 34 2 70 4 28 3" stroke-opacity="0.8"';
    let waves = '';
    for (let i = 0; i < 5; i++) {
      const y = 38 + i * 16;
      waves += stroke(`M134 ${y}Q150 ${y - 9} 166 ${y}T198 ${y}T230 ${y}T262 ${y}T294 ${y}T326 ${y}`, ink, 3, worn);
    }
    const markup =
      circle(72, 72, 60, 'none', `stroke="${ink}" stroke-width="3.2" ${worn}`) +
      circle(72, 72, 47, 'none', `stroke="${ink}" stroke-width="1.8" ${worn}`) +
      at(72, 74, path('M0 18C-24 2 -22 -20 0 -8C22 -20 24 2 0 18Z', ink, 'fill-opacity="0.75"')) +
      stroke('M20 72H34M110 72H124', ink, 2, 'stroke-opacity="0.7"') +
      waves;
    out.push(art({ id: 'stamp.postmark', name: 'Postmark', category: 'stamps', tags: ['postmark', 'mail', 'cancel', 'letter', 'travel'], w: 340, h: 144, slots: [['ink', 'Ink', '#5B4A52']], markup }));
  }

  return out;
}
