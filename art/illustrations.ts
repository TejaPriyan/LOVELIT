// Small spot illustrations: hearts, a mug, a tea cup, a paper plane, a camera, a key, a book, a rainbow, a
// cloud, a cottage, a sun and a music note (free).

import { art, at, c, circle, defs, ellipse, groundShadow, HEART, leafAt, path, radial, rect, spin, stroke, twinkle, url, type Draft } from './kit.ts';
import { blossom } from './leaves.ts';

const EDGE = (key: string): string => c(key, 'd', 28);
const outline = (key: string, w = 1.3): string => `stroke="${EDGE(key)}" stroke-width="${w}" stroke-linejoin="round"`;

const heartShape = (key: string): string => path(HEART, c(key), outline(key, 1.4)) + stroke('M-26 -14C-34 -6 -32 6 -22 14', c(key, 'l', 36), 2, 'stroke-opacity="0.6"');

/** a flat-bottomed cloud centred on (0, 0): edge pass first, then fill, so the outline only shows round the outside */
function cloudShape(key: string): string {
  const puffs: [number, number, number][] = [[-52, 14, 28], [-20, -8, 36], [22, 0, 32], [54, 14, 26]];
  const edge = puffs.map(([x, y, r]) => circle(x, y, r + 1.4, EDGE(key))).join('') + rect(-53, 12, 108, 33.4, EDGE(key), '', 16);
  const fill = puffs.map(([x, y, r]) => circle(x, y, r, c(key))).join('') + rect(-52, 14, 106, 30, c(key), '', 15);
  return edge + fill + stroke('M-44 -18C-34 -34 -14 -42 6 -38', '#FFFFFF', 3, 'stroke-opacity="0.6"');
}

const steam = (x: number, y: number, key: string): string => stroke(`M${x} ${y}C${x - 9} ${y - 12} ${x + 9} ${y - 20} ${x} ${y - 34}`, c(key), 4, 'stroke-opacity="0.7"');

export function illustrations(): Draft[] {
  const out: Draft[] = [];

  // two hearts
  out.push(
    art({
      id: 'art.heart-pair',
      name: 'Two hearts',
      category: 'illustrations',
      tags: ['heart', 'hearts', 'love', 'romance', 'valentine', 'anniversary'],
      w: 270,
      h: 230,
      slots: [['heart-a', 'Large heart', '#C98799'], ['heart-b', 'Small heart', '#F4B8C5'], ['spark', 'Sparkles', '#F2C14E']],
      markup:
        at(108, 128, heartShape('heart-a'), -9, 2.0) +
        at(196, 76, heartShape('heart-b'), 14, 1.15) +
        at(232, 164, twinkle(12, 'spark')) +
        at(46, 52, twinkle(10, 'spark')) +
        circle(228, 34, 3, c('spark')),
    }),
  );

  // a mug with a heart on it
  out.push(
    art({
      id: 'art.mug',
      name: 'Mug',
      category: 'illustrations',
      tags: ['mug', 'coffee', 'cocoa', 'warm', 'cosy', 'morning', 'drink'],
      w: 230,
      h: 230,
      slots: [['mug', 'Mug', '#E9E0F4'], ['accent', 'Heart', '#C98799'], ['drink', 'Drink', '#8B5E4B'], ['steam', 'Steam', '#B9A9C3']],
      markup:
        groundShadow(104, 216, 72, 7) +
        stroke('M160 102C204 96 208 158 158 162', EDGE('mug'), 16) +
        stroke('M160 102C204 96 208 158 158 162', c('mug'), 12) +
        path('M44 84H162V172Q162 210 126 210H80Q44 210 44 172Z', c('mug'), outline('mug')) +
        ellipse(103, 84, 59, 12, c('mug', 'd', 12), outline('mug')) +
        ellipse(103, 86, 52, 8, c('drink')) +
        at(103, 148, path(HEART, c('accent'), outline('accent', 1.2)), 0, 0.9) +
        stroke('M56 100V172', '#FFFFFF', 4, 'stroke-opacity="0.5"') +
        steam(82, 66, 'steam') +
        steam(104, 62, 'steam') +
        steam(126, 66, 'steam'),
    }),
  );

  // a tea cup on a saucer
  out.push(
    art({
      id: 'art.tea-cup',
      name: 'Tea cup',
      category: 'illustrations',
      tags: ['tea', 'cup', 'saucer', 'afternoon', 'cosy', 'china', 'drink'],
      w: 270,
      h: 232,
      slots: [['cup', 'Porcelain', '#FFFDF8'], ['trim', 'Trim', '#C98799'], ['tea', 'Tea', '#C98C5A'], ['steam', 'Steam', '#B9A9C3']],
      markup:
        groundShadow(116, 218, 100, 6) +
        ellipse(116, 202, 100, 17, c('cup', 'd', 6), outline('cup')) +
        ellipse(116, 198, 68, 10, c('cup', 'd', 14), 'fill-opacity="0.7"') +
        stroke('M174 110C220 102 222 160 170 164', EDGE('cup'), 13) +
        stroke('M174 110C220 102 222 160 170 164', c('cup'), 9.5) +
        path('M54 98H178C178 160 160 194 116 194C72 194 54 160 54 98Z', c('cup'), outline('cup')) +
        stroke('M55 112H177', c('trim'), 5) +
        blossom('tc-a', 84, 142, 10, 'trim', 'tea', 5, 10) +
        blossom('tc-b', 116, 156, 11, 'trim', 'tea', 5, 40) +
        blossom('tc-c', 148, 142, 10, 'trim', 'tea', 5, 70) +
        ellipse(116, 98, 62, 11, c('cup', 'd', 8), outline('cup')) +
        ellipse(116, 100, 56, 8, c('tea')) +
        stroke('M64 118C66 140 74 164 90 176', '#FFFFFF', 3.4, 'stroke-opacity="0.6"') +
        steam(98, 80, 'steam') +
        steam(122, 76, 'steam'),
    }),
  );

  // a paper aeroplane with a dotted trail
  out.push(
    art({
      id: 'art.paper-plane',
      name: 'Paper plane',
      category: 'illustrations',
      tags: ['plane', 'paper', 'airplane', 'travel', 'message', 'send', 'adventure'],
      w: 276,
      h: 204,
      slots: [['plane', 'Paper', '#FFFDF8'], ['trail', 'Trail', '#C98799']],
      markup:
        stroke('M8 150C44 192 104 190 116 152C124 126 94 114 100 140', c('trail'), 3, 'stroke-dasharray="0.1 9" stroke-opacity="0.9"') +
        path('M22 100L254 38L130 126Z', c('plane'), outline('plane')) +
        path('M130 126L254 38L158 178Z', c('plane', 'd', 10), outline('plane')) +
        path('M22 100L130 126L110 142Z', c('plane', 'd', 16), outline('plane')) +
        path('M130 126L158 178L140 140Z', c('plane', 'd', 22), outline('plane')) +
        stroke('M130 126L254 38', c('plane', 'd', 34), 1.2, 'stroke-opacity="0.7"') +
        stroke('M60 94L204 56', '#FFFFFF', 2, 'stroke-opacity="0.6"'),
    }),
  );

  // a vintage camera
  out.push(
    art({
      id: 'art.camera',
      name: 'Camera',
      category: 'illustrations',
      tags: ['camera', 'photo', 'photograph', 'memory', 'vintage', 'snapshot'],
      w: 252,
      h: 204,
      slots: [['body', 'Body', '#E9E0F4'], ['band', 'Leather', '#8B4F63'], ['lens', 'Lens', '#4A3A42'], ['ring', 'Lens ring', '#CFC8DA']],
      markup:
        defs(radial('cl', 118, 112, 26, [[0, c('lens', 'l', 34)], [1, c('lens', 'd', 8)]])) +
        groundShadow(126, 192, 92, 7) +
        rect(44, 38, 46, 24, c('body', 'd', 8), outline('body'), 4) +
        rect(168, 38, 38, 26, c('body', 'd', 8), outline('body'), 4) +
        rect(176, 44, 22, 14, '#FFF3C4', 'stroke="#D9C58A" stroke-width="1"', 2) +
        rect(112, 40, 26, 14, c('ring'), outline('ring'), 4) +
        rect(18, 56, 216, 126, c('body'), outline('body'), 16) +
        rect(18, 88, 216, 68, c('band'), outline('band', 1)) +
        circle(125, 122, 50, c('lens', 'd', 6), outline('lens')) +
        circle(125, 122, 42, 'none', `stroke="${c('ring')}" stroke-width="6"`) +
        circle(125, 122, 31, c('lens'), outline('lens', 1)) +
        circle(125, 122, 24, url('cl')) +
        circle(115, 112, 6, '#FFFFFF', 'fill-opacity="0.75"') +
        circle(136, 134, 3, '#FFFFFF', 'fill-opacity="0.4"') +
        circle(48, 72, 5, c('band', 'l', 20), outline('band', 1)) +
        stroke('M28 66H70', c('body', 'l', 30), 1.6, 'stroke-opacity="0.8"'),
    }),
  );

  // an old key with a heart-shaped bow
  out.push(
    art({
      id: 'art.key',
      name: 'Old key',
      category: 'illustrations',
      tags: ['key', 'heart', 'vintage', 'home', 'secret', 'lock', 'love'],
      w: 262,
      h: 112,
      slots: [['key', 'Brass', '#D9B36C']],
      markup:
        defs(`<linearGradient id="@@kg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c('key', 'l', 26)}"/><stop offset="1" stop-color="${c('key', 'd', 8)}"/></linearGradient>`) +
        at(52, 56, path('M0 44C-56 8 -52 -44 0 -20C52 -44 56 8 0 44ZM0 26C-28 6 -26 -20 0 -8C26 -20 28 6 0 26Z', url('kg'), `fill-rule="evenodd" ${outline('key')}`), -90, 0.95) +
        rect(92, 49, 140, 13, url('kg'), outline('key'), 6) +
        rect(100, 42, 9, 27, c('key', 'd', 8), outline('key', 1), 3) +
        rect(114, 44, 7, 23, c('key', 'd', 8), outline('key', 1), 3) +
        path('M198 62V90H211V78H219V90H232V62Z', c('key'), outline('key')) +
        stroke('M126 53H224', c('key', 'l', 36), 1.6, 'stroke-opacity="0.7"'),
    }),
  );

  // an open book with a ribbon marker
  {
    let leftLines = '';
    let rightLines = '';
    for (let i = 0; i < 6; i++) {
      const y = 74 + i * 15;
      leftLines += stroke(`M30 ${y}C58 ${y - 8} 94 ${y - 4} 114 ${y + 6}`, c('page', 'd', 18), 1.2, 'stroke-opacity="0.6"');
      if (i !== 2 && i !== 3) rightLines += stroke(`M146 ${y + 6}C166 ${y - 4} 202 ${y - 8} 230 ${y}`, c('page', 'd', 18), 1.2, 'stroke-opacity="0.6"');
    }
    out.push(
      art({
        id: 'art.book',
        name: 'Open book',
        category: 'illustrations',
        tags: ['book', 'story', 'read', 'library', 'diary', 'journal', 'pages'],
        w: 262,
        h: 220,
        slots: [['cover', 'Cover', '#C98799'], ['page', 'Pages', '#FFFDF8'], ['mark', 'Ribbon', '#F2C14E'], ['accent', 'Heart', '#E8A1B3']],
        markup:
          groundShadow(131, 208, 100, 7) +
          path('M6 46V184C46 168 100 170 131 190C162 170 216 168 256 184V46Z', c('cover'), outline('cover')) +
          path('M131 54C100 38 52 36 16 48V172C52 162 100 164 131 182Z', c('page'), outline('page')) +
          path('M131 54C162 38 210 36 246 48V172C210 162 162 164 131 182Z', c('page'), outline('page')) +
          stroke('M16 176C52 166 100 168 131 186M246 176C210 166 162 168 131 186', c('page', 'd', 16), 1.2, 'stroke-opacity="0.7"') +
          leftLines +
          rightLines +
          at(188, 112, path(HEART, c('accent')), 0, 0.5) +
          stroke('M131 56V184', c('page', 'd', 26), 1.4, 'stroke-opacity="0.8"') +
          path('M140 180V212L148 204L156 212V184Z', c('mark'), outline('mark', 1)),
      }),
    );
  }

  // a rainbow resting on two clouds
  {
    const keys = ['band-a', 'band-b', 'band-c', 'band-d', 'band-e'];
    let arcs = '';
    keys.forEach((key, i) => {
      const r = 126 - i * 14;
      arcs += `<path d="M${150 - r} 172A${r} ${r} 0 0 1 ${150 + r} 172" fill="none" stroke="${c(key)}" stroke-width="14"/>`;
    });
    out.push(
      art({
        id: 'art.rainbow',
        name: 'Rainbow',
        category: 'illustrations',
        tags: ['rainbow', 'sky', 'hope', 'happy', 'weather', 'colour'],
        w: 300,
        h: 196,
        slots: [['band-a', 'Outer band', '#E8A1B3'], ['band-b', 'Second band', '#F4C99A'], ['band-c', 'Third band', '#F2E2A0'], ['band-d', 'Fourth band', '#B7D0B0'], ['band-e', 'Inner band', '#9DB7D5'], ['cloud', 'Clouds', '#F4EFFA']],
        markup: arcs + at(52, 158, cloudShape('cloud'), 0, 0.56) + at(248, 158, cloudShape('cloud'), 0, 0.56),
      }),
    );
  }

  // a fluffy cloud
  out.push(
    art({
      id: 'art.cloud',
      name: 'Cloud',
      category: 'illustrations',
      tags: ['cloud', 'sky', 'weather', 'dream', 'soft', 'fluffy'],
      w: 264,
      h: 170,
      slots: [['cloud', 'Cloud', '#DCE6F2']],
      markup: at(132, 86, cloudShape('cloud'), 0, 1.5),
    }),
  );

  // a small cottage with a heart in the gable
  out.push(
    art({
      id: 'art.house',
      name: 'Cottage',
      category: 'illustrations',
      tags: ['house', 'home', 'cottage', 'new home', 'housewarming', 'family'],
      w: 252,
      h: 250,
      slots: [['wall', 'Walls', '#F4DCE3'], ['roof', 'Roof', '#8B4F63'], ['door', 'Door', '#C98799'], ['glow', 'Windows', '#F6D58A'], ['leaf', 'Bushes', '#7C9A6D'], ['petal', 'Flowers', '#E8A1B3']],
      markup:
        groundShadow(126, 238, 104, 8) +
        stroke('M178 52C170 40 188 34 178 20', '#B9AEB6', 4, 'stroke-opacity="0.6"') +
        rect(166, 58, 24, 50, c('roof', 'd', 8), outline('roof')) +
        circle(46, 216, 21, c('leaf'), outline('leaf')) +
        circle(66, 224, 16, c('leaf', 'l', 8), outline('leaf')) +
        circle(206, 216, 21, c('leaf'), outline('leaf')) +
        circle(186, 224, 16, c('leaf', 'l', 8), outline('leaf')) +
        rect(52, 122, 148, 104, c('wall'), outline('wall'), 3) +
        path('M32 130L126 52L220 130Z', c('roof'), outline('roof')) +
        stroke('M48 126L126 60', c('roof', 'l', 24), 2, 'stroke-opacity="0.5"') +
        at(126, 98, path(HEART, c('petal')), 0, 0.4) +
        rect(64, 148, 32, 32, c('glow'), outline('glow'), 3) +
        stroke('M80 148V180M64 164H96', c('roof'), 2.2) +
        rect(156, 148, 32, 32, c('glow'), outline('glow'), 3) +
        stroke('M172 148V180M156 164H188', c('roof'), 2.2) +
        path('M108 226V178Q108 156 126 156Q144 156 144 178V226Z', c('door'), outline('door')) +
        circle(137, 194, 2.4, c('glow')) +
        rect(104, 226, 44, 6, c('wall', 'd', 14), '', 2) +
        blossom('ho-a', 80, 232, 9, 'petal', 'glow', 5, 10) +
        blossom('ho-b', 172, 232, 9, 'petal', 'glow', 5, 30) +
        leafAt(96, 232, -20, 14, 5, c('leaf'), c('leaf', 'd', 26), c('leaf', 'd', 20)) +
        leafAt(156, 232, 20, 14, 5, c('leaf'), c('leaf', 'd', 26), c('leaf', 'd', 20)),
    }),
  );

  // a sun
  out.push(
    art({
      id: 'art.sun',
      name: 'Sun',
      category: 'illustrations',
      tags: ['sun', 'sunshine', 'summer', 'warm', 'happy', 'day'],
      w: 240,
      h: 240,
      slots: [['sun', 'Sun', '#F2C14E'], ['ray', 'Rays', '#F6D58A']],
      markup:
        defs(radial('sg', 104, 102, 70, [[0, c('sun', 'l', 24)], [0.7, c('sun')], [1, c('sun', 'd', 8)]])) +
        spin(12, 120, 120, (i) => path(`M110 58L120 ${i % 2 ? 30 : 14}L130 58Z`, c('ray'), outline('ray', 1.1))) +
        circle(120, 120, 52, url('sg'), outline('sun')) +
        stroke('M86 104C90 90 102 80 116 78', '#FFFFFF', 4, 'stroke-opacity="0.55"'),
    }),
  );

  // two joined music notes
  out.push(
    art({
      id: 'art.music-note',
      name: 'Music notes',
      category: 'illustrations',
      tags: ['music', 'note', 'song', 'playlist', 'melody', 'dance'],
      w: 206,
      h: 240,
      slots: [['note', 'Notes', '#8B4F63']],
      markup:
        rect(80, 62, 8, 132, c('note')) +
        rect(172, 40, 8, 130, c('note')) +
        path('M80 62L180 38V68L80 94Z', c('note'), outline('note', 1)) +
        at(62, 194, ellipse(0, 0, 27, 19, c('note'), outline('note', 1)), -22) +
        at(154, 172, ellipse(0, 0, 27, 19, c('note'), outline('note', 1)), -22) +
        ellipse(53, 188, 9, 4.5, c('note', 'l', 40), 'fill-opacity="0.6"', -26) +
        ellipse(145, 166, 9, 4.5, c('note', 'l', 40), 'fill-opacity="0.6"', -26) +
        stroke('M86 72L176 49', c('note', 'l', 40), 1.4, 'stroke-opacity="0.5"'),
    }),
  );

  // twin tilted polaroid frames taped together with floating hearts
  out.push(
    art({
      id: 'art.polaroid-hearts',
      name: 'Twin polaroid & hearts',
      category: 'illustrations',
      tags: ['polaroid', 'photo', 'memories', 'hearts', 'scrapbook', 'keepsake', 'sticker'],
      w: 288,
      h: 256,
      slots: [['frame', 'Photo frame', '#FFFDF8'], ['sky', 'Sky backdrop', '#CFE2F3'], ['meadow', 'Hill and leaves', '#9DB892'], ['heart', 'Hearts', '#E2849B'], ['tape', 'Washi tape', '#F3D289']],
      markup:
        groundShadow(144, 238, 108, 9) +
        // left instant photo with pastel meadow & sun
        at(
          104,
          136,
          rect(-60, -72, 120, 144, c('frame'), outline('frame', 1.4), 5) +
            rect(-50, -60, 100, 92, c('sky'), `stroke="${EDGE('sky')}" stroke-width="1"`, 2) +
            circle(24, -36, 13, c('tape', 'l', 8)) +
            circle(-22, -38, 10, c('frame'), 'fill-opacity="0.88"') +
            circle(-11, -36, 8, c('frame'), 'fill-opacity="0.88"') +
            path('M-50 8C-24 -12 8 -6 32 10L50 4V32H-50Z', c('meadow')) +
            path('M-50 18C-18 6 16 10 50 22V32H-50Z', c('meadow', 'd', 12)) +
            stroke('M-34 50H18M-34 60H6', c('frame', 'd', 26), 1.8, 'stroke-opacity="0.65"') +
            at(-22, -72, rect(-24, -8, 48, 16, c('tape'), 'fill-opacity="0.82"', 2), -12),
          -11,
        ) +
        // right instant photo with pastel heart & botanical sprig
        at(
          184,
          144,
          rect(-56, -68, 120, 144, '#30262C', 'fill-opacity="0.09"', 5) +
            rect(-60, -72, 120, 144, c('frame'), outline('frame', 1.4), 5) +
            rect(-50, -60, 100, 92, c('heart', 'l', 34), `stroke="${EDGE('heart')}" stroke-width="1"`, 2) +
            leafAt(-24, 16, -24, 30, 9, c('meadow'), c('meadow', 'd', 24), c('meadow', 'd', 18)) +
            leafAt(24, 16, 24, 30, 9, c('meadow', 'l', 6), c('meadow', 'd', 24), c('meadow', 'd', 18)) +
            at(0, -14, heartShape('heart'), 0, 0.72) +
            stroke('M-30 50H24M-18 60H12', c('frame', 'd', 26), 1.8, 'stroke-opacity="0.65"') +
            at(20, -72, rect(-24, -8, 48, 16, c('tape', 'd', 6), 'fill-opacity="0.82"', 2), 14),
          9,
        ) +
        // floating mini hearts and sparkles
        at(148, 44, heartShape('heart'), -8, 0.48) +
        at(42, 62, path(HEART, c('heart', 'l', 14), outline('heart', 1)), -18, 0.34) +
        at(254, 72, twinkle(11, 'tape')) +
        at(38, 196, twinkle(9, 'tape')),
    }),
  );

  return out;
}
