// Ribbons and bows (free).

import { art, at, c, circle, defs, group, linear, path, stroke, url, type Draft } from './kit.ts';

const EDGE = (key: string): string => c(key, 'd', 28);

/** a satin band: fill, a lighter sheen down the middle and a darker edge */
function band(d: string, key: string, sheen = true): string {
  return path(d, c(key), `stroke="${EDGE(key)}" stroke-width="1.3" stroke-linejoin="round"`) + (sheen ? path(d, c(key, 'l', 30), 'fill-opacity="0.18" transform="translate(2 -2)"') : '');
}

export function ribbons(): Draft[] {
  const out: Draft[] = [];

  // a wavy streamer
  out.push(
    art({
      id: 'ribbon.wave',
      name: 'Wavy ribbon',
      category: 'ribbons',
      tags: ['ribbon', 'wave', 'streamer', 'gift'],
      w: 520,
      h: 120,
      slots: [['ribbon', 'Ribbon', '#E8A1B3']],
      markup:
        defs(linear('rg', 0, 0, 520, 0, [[0, c('ribbon', 'd', 10)], [0.5, c('ribbon', 'l', 8)], [1, c('ribbon', 'd', 10)]])) +
        path('M8 70C60 10 120 10 170 54S280 100 340 56S450 6 512 50L512 82C450 36 392 70 340 100S220 130 170 86S64 46 8 100Z', url('rg'), `stroke="${EDGE('ribbon')}" stroke-width="1.3" stroke-linejoin="round"`) +
        stroke('M20 82C64 36 120 36 168 72S280 114 340 76S444 28 500 66', c('ribbon', 'l', 30), 1.6, 'stroke-opacity="0.55"'),
    }),
  );

  // a banner with swallow-tail ends, big enough to hold a short line of text
  out.push(
    art({
      id: 'ribbon.banner',
      name: 'Banner ribbon',
      category: 'ribbons',
      tags: ['banner', 'ribbon', 'label', 'title'],
      w: 520,
      h: 160,
      slots: [['ribbon', 'Ribbon', '#C98799'], ['fold', 'Folded ends', '#A66B7E']],
      markup:
        path('M20 60L76 60L76 120L20 120L44 90Z', c('fold'), `stroke="${EDGE('fold')}" stroke-width="1.3" stroke-linejoin="round"`) +
        path('M500 60L444 60L444 120L500 120L476 90Z', c('fold'), `stroke="${EDGE('fold')}" stroke-width="1.3" stroke-linejoin="round"`) +
        path('M76 112L76 128L98 120Z', c('fold', 'd', 22)) +
        path('M444 112L444 128L422 120Z', c('fold', 'd', 22)) +
        path('M64 36C150 52 370 52 456 36L456 98C370 114 150 114 64 98Z', c('ribbon'), `stroke="${EDGE('ribbon')}" stroke-width="1.3" stroke-linejoin="round"`) +
        path('M64 36C150 52 370 52 456 36L456 54C370 70 150 70 64 54Z', c('ribbon', 'l', 24), 'fill-opacity="0.3"'),
    }),
  );

  // curling ribbon, as on a parcel
  {
    let m = '';
    const curls = ['M30 20C90 60 20 100 70 130C120 160 70 190 110 230', 'M70 14C130 54 60 94 110 124C160 154 110 184 150 224', 'M110 12C170 52 100 92 150 122C200 152 150 182 190 222'];
    curls.forEach((d, i) => {
      m += stroke(d, EDGE(i === 1 ? 'ribbon2' : 'ribbon'), 9, 'stroke-opacity="0.9"');
      m += stroke(d, c(i === 1 ? 'ribbon2' : 'ribbon'), 6.4);
      m += stroke(d, c(i === 1 ? 'ribbon2' : 'ribbon', 'l', 34), 1.4, 'stroke-opacity="0.6" transform="translate(-1 -1)"');
    });
    out.push(art({ id: 'ribbon.curl', name: 'Curling ribbon', category: 'ribbons', tags: ['curl', 'ribbon', 'parcel', 'gift'], w: 220, h: 250, slots: [['ribbon', 'Ribbon', '#E8A1B3'], ['ribbon2', 'Second ribbon', '#F2C14E']], markup: m }));
  }

  // two hanging tails with a notch cut in each end
  out.push(
    art({
      id: 'ribbon.tails',
      name: 'Hanging ribbon tails',
      category: 'ribbons',
      tags: ['ribbon', 'tails', 'hanging', 'drape'],
      w: 200,
      h: 320,
      slots: [['ribbon', 'Ribbon', '#8B4F63']],
      markup:
        band('M98 8C84 90 52 170 34 296L58 280L78 304C96 200 112 110 108 8Z', 'ribbon') +
        band('M92 8C112 90 148 168 170 296L146 282L124 304C108 200 96 110 94 8Z', 'ribbon') +
        circle(100, 18, 17, c('ribbon', 'd', 8), `stroke="${EDGE('ribbon')}" stroke-width="1.3"`) +
        stroke('M90 14C96 8 106 10 110 18', c('ribbon', 'l', 30), 1.6, 'stroke-opacity="0.6"'),
    }),
  );

  return out;
}

function bowLoops(loopKey: string, tailKey: string, scale = 1): string {
  return (
    path('M120 110C100 126 94 168 106 190L120 168L134 190C146 168 140 126 120 110Z', c(tailKey), `stroke="${EDGE(tailKey)}" stroke-width="1.3" stroke-linejoin="round" transform="translate(-26 8) rotate(14 120 110)"`) +
    path('M120 110C100 126 94 168 106 190L120 168L134 190C146 168 140 126 120 110Z', c(tailKey), `stroke="${EDGE(tailKey)}" stroke-width="1.3" stroke-linejoin="round" transform="translate(26 8) rotate(-14 120 110)"`) +
    at(
      0,
      0,
      path('M120 104C96 64 36 56 24 90C18 116 62 132 120 108Z', c(loopKey), `stroke="${EDGE(loopKey)}" stroke-width="1.3" stroke-linejoin="round"`) +
        path('M120 104C144 64 204 56 216 90C222 116 178 132 120 108Z', c(loopKey), `stroke="${EDGE(loopKey)}" stroke-width="1.3" stroke-linejoin="round"`) +
        path('M120 104C96 74 56 70 40 88C60 94 90 100 120 104Z', c(loopKey, 'l', 26), 'fill-opacity="0.5"') +
        path('M120 104C144 74 184 70 200 88C180 94 150 100 120 104Z', c(loopKey, 'l', 26), 'fill-opacity="0.5"') +
        stroke('M44 96C70 108 96 110 114 108M196 96C170 108 144 110 126 108', c(loopKey, 'd', 22), 1.2, 'stroke-opacity="0.6"') +
        path('M108 96C108 90 132 90 132 96L134 118C134 124 106 124 106 118Z', c(loopKey, 'd', 8), `stroke="${EDGE(loopKey)}" stroke-width="1.3" stroke-linejoin="round"`),
      0,
      scale,
    )
  );
}

export function bows(): Draft[] {
  return [
    art({ id: 'bow.satin', name: 'Satin bow', category: 'bows', tags: ['bow', 'ribbon', 'gift', 'satin'], w: 240, h: 200, slots: [['bow', 'Bow', '#E8A1B3'], ['tail', 'Tails', '#D98BA0']], markup: bowLoops('bow', 'tail') }),
    art({ id: 'bow.gift', name: 'Gift bow', category: 'bows', tags: ['bow', 'gift', 'present', 'party'], w: 240, h: 200, slots: [['bow', 'Bow', '#C98799'], ['tail', 'Tails', '#A66B7E']], markup: group(bowLoops('bow', 'tail'), 'translate(120 100) scale(1.0) translate(-120 -100)') }),
    art({
      id: 'bow.knot',
      name: 'Hair-ribbon knot',
      category: 'bows',
      tags: ['bow', 'knot', 'hair', 'sweet'],
      w: 240,
      h: 170,
      slots: [['bow', 'Bow', '#8B4F63']],
      markup:
        path('M120 84C92 40 34 36 26 74C22 108 74 118 120 92Z', c('bow'), `stroke="${EDGE('bow')}" stroke-width="1.3" stroke-linejoin="round"`) +
        path('M120 84C148 40 206 36 214 74C218 108 166 118 120 92Z', c('bow'), `stroke="${EDGE('bow')}" stroke-width="1.3" stroke-linejoin="round"`) +
        path('M120 88C100 100 84 126 76 156L98 148L110 160C114 136 118 112 120 88Z', c('bow', 'd', 8), `stroke="${EDGE('bow')}" stroke-width="1.3" stroke-linejoin="round"`) +
        path('M120 88C140 100 156 126 164 156L142 148L130 160C126 136 122 112 120 88Z', c('bow', 'd', 8), `stroke="${EDGE('bow')}" stroke-width="1.3" stroke-linejoin="round"`) +
        path('M120 84C96 52 60 48 40 68C66 74 96 82 120 88Z', c('bow', 'l', 24), 'fill-opacity="0.4"') +
        circle(120, 88, 13, c('bow', 'd', 4), `stroke="${EDGE('bow')}" stroke-width="1.3"`) +
        stroke('M112 82C116 78 124 78 128 82', c('bow', 'l', 34), 1.6, 'stroke-opacity="0.6"'),
    }),
  ];
}
