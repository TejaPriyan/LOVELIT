// Little hand-drawn animal characters (free). They share one face: two dot eyes with a glint, a tiny nose,
// a soft cheek, so they feel like a set.

import { art, at, c, circle, ellipse, groundShadow, HEART, leafAt, path, petalPath, rect, spin, stroke, twinkle, type Draft } from './kit.ts';
import { blossom } from './leaves.ts';

const INK = '#30262C';
const NOSE = '#4A3038';
const EDGE = (key: string): string => c(key, 'd', 28);

const shape = (cx: number, cy: number, rx: number, ry: number, key: string, deg = 0): string => ellipse(cx, cy, rx, ry, c(key), `stroke="${EDGE(key)}" stroke-width="1.3"`, deg);
const eye = (x: number, y: number, r = 5): string => circle(x, y, r, INK) + circle(x - r * 0.32, y - r * 0.36, r * 0.34, '#FFFFFF');
const cheek = (x: number, y: number, r = 9, key = 'accent'): string => ellipse(x, y, r, r * 0.72, c(key), 'fill-opacity="0.45"');
const sheen = (x: number, y: number, rx: number, ry: number, key: string, deg = -20): string => ellipse(x, y, rx, ry, c(key, 'l', 30), 'fill-opacity="0.4"', deg);
const mouth = (x: number, y: number, w = 9): string => stroke(`M${x} ${y}V${y + 4}M${x} ${y + 4}Q${x - w / 2} ${y + 11} ${x - w} ${y + 5}M${x} ${y + 4}Q${x + w / 2} ${y + 11} ${x + w} ${y + 5}`, NOSE, 1.7);

export function characters(): Draft[] {
  const out: Draft[] = [];

  // a bear holding a heart
  {
    const heart = (key: string): string =>
      at(130, 204, path('M0 34C-44 6 -40 -34 0 -16C40 -34 44 6 0 34Z', c(key), `stroke="${EDGE(key)}" stroke-width="1.4" stroke-linejoin="round"`) + stroke('M-26 -14C-34 -6 -32 6 -22 14', c(key, 'l', 36), 3, 'stroke-opacity="0.6"'), 0, 1.18);
    out.push(
      art({
        id: 'char.bear-hug',
        name: 'Bear with a heart',
        category: 'characters',
        tags: ['bear', 'teddy', 'hug', 'heart', 'love', 'cute', 'animal'],
        w: 260,
        h: 282,
        slots: [['fur', 'Fur', '#C99A78'], ['belly', 'Belly and muzzle', '#F3E2CF'], ['accent', 'Heart and cheeks', '#D9788F']],
        markup:
          groundShadow(130, 270, 84, 9) +
          shape(86, 250, 32, 20, 'fur', -10) +
          shape(174, 250, 32, 20, 'fur', 10) +
          ellipse(84, 252, 16, 10, c('belly', 'd', 8), '', -10) +
          ellipse(176, 252, 16, 10, c('belly', 'd', 8), '', 10) +
          shape(130, 188, 72, 76, 'fur') +
          ellipse(130, 200, 45, 49, c('belly'), 'fill-opacity="0.95"') +
          shape(78, 48, 25, 25, 'fur') +
          shape(182, 48, 25, 25, 'fur') +
          circle(78, 50, 13, c('belly', 'd', 10)) +
          circle(182, 50, 13, c('belly', 'd', 10)) +
          shape(130, 96, 66, 58, 'fur') +
          sheen(100, 66, 24, 9, 'fur') +
          ellipse(130, 114, 28, 21, c('belly')) +
          path('M119 104Q130 97 141 104Q139 114 130 116Q121 114 119 104Z', NOSE) +
          mouth(130, 116, 9) +
          eye(104, 90, 5.4) +
          eye(156, 90, 5.4) +
          cheek(88, 110) +
          cheek(172, 110) +
          at(82, 172, shape(0, 0, 18, 40, 'fur'), -14) +
          at(178, 172, shape(0, 0, 18, 40, 'fur'), 14) +
          heart('accent') +
          shape(96, 200, 15, 14, 'fur', -20) +
          shape(164, 200, 15, 14, 'fur', 20) +
          circle(92, 203, 4, c('belly', 'd', 10), 'fill-opacity="0.8"') +
          circle(168, 203, 4, c('belly', 'd', 10), 'fill-opacity="0.8"'),
      }),
    );
  }

  // a rabbit with a flower
  out.push(
    art({
      id: 'char.bunny',
      name: 'Rabbit with a flower',
      category: 'characters',
      tags: ['rabbit', 'bunny', 'flower', 'spring', 'cute', 'animal'],
      w: 220,
      h: 300,
      slots: [['fur', 'Fur', '#F3EADF'], ['belly', 'Belly', '#FFFFFF'], ['ear', 'Inner ears', '#F2C1CB'], ['accent', 'Nose and cheeks', '#E8A1B3'], ['petal', 'Flower', '#F2C14E'], ['leaf', 'Leaves', '#7C9A6D']],
      markup:
        groundShadow(110, 290, 70, 8) +
        at(84, 64, shape(0, 0, 18, 58, 'fur') + ellipse(0, 4, 8, 42, c('ear')), -8) +
        at(138, 60, shape(0, 0, 18, 58, 'fur') + ellipse(0, 4, 8, 42, c('ear')), 12) +
        shape(80, 274, 28, 14, 'fur') +
        shape(140, 274, 28, 14, 'fur') +
        ellipse(80, 276, 13, 6, c('ear')) +
        ellipse(140, 276, 13, 6, c('ear')) +
        shape(110, 220, 58, 64, 'fur') +
        ellipse(110, 236, 34, 40, c('belly'), 'fill-opacity="0.9"') +
        shape(110, 136, 51, 45, 'fur') +
        sheen(90, 116, 20, 8, 'fur') +
        cheek(78, 152, 9) +
        cheek(142, 152, 9) +
        eye(92, 132, 4.8) +
        eye(128, 132, 4.8) +
        path('M104 142Q110 138 116 142Q114 148 110 149Q106 148 104 142Z', c('accent', 'd', 10)) +
        mouth(110, 149, 8) +
        stroke('M110 254C110 236 110 222 110 208', c('leaf'), 3) +
        leafAt(110, 242, -52, 26, 9, c('leaf'), c('leaf', 'd', 26), c('leaf', 'd', 20)) +
        leafAt(110, 230, 52, 24, 8, c('leaf', 'l', 8), c('leaf', 'd', 26), c('leaf', 'd', 20)) +
        blossom('bunny-flower', 110, 200, 21, 'petal', 'ear', 6, 8) +
        at(90, 220, shape(0, 0, 13, 18, 'fur'), -22) +
        at(130, 220, shape(0, 0, 13, 18, 'fur'), 22),
    }),
  );

  // a cat with its tail curled round
  out.push(
    art({
      id: 'char.cat',
      name: 'Sitting cat',
      category: 'characters',
      tags: ['cat', 'kitten', 'pet', 'cozy', 'cute', 'animal'],
      w: 270,
      h: 264,
      slots: [['fur', 'Fur', '#E3B78D'], ['belly', 'Chest', '#FBEFE2'], ['accent', 'Nose and cheeks', '#D98BA0']],
      markup:
        groundShadow(135, 254, 90, 8) +
        stroke('M184 236C262 240 262 156 232 148', EDGE('fur'), 25) +
        stroke('M184 236C262 240 262 156 232 148', c('fur'), 22) +
        stroke('M236 156C246 166 248 190 240 206', c('fur', 'd', 14), 3, 'stroke-opacity="0.6"') +
        path('M132 112C86 112 64 172 68 214C70 240 98 248 132 248C166 248 194 240 196 214C200 172 178 112 132 112Z', c('fur'), `stroke="${EDGE('fur')}" stroke-width="1.3" stroke-linejoin="round"`) +
        ellipse(132, 208, 33, 40, c('belly'), 'fill-opacity="0.95"') +
        shape(108, 242, 15, 10, 'fur') +
        shape(156, 242, 15, 10, 'fur') +
        path('M84 74L78 32Q78 26 84 28L118 54Z', c('fur'), `stroke="${EDGE('fur')}" stroke-width="1.3" stroke-linejoin="round"`) +
        path('M180 74L186 32Q186 26 180 28L146 54Z', c('fur'), `stroke="${EDGE('fur')}" stroke-width="1.3" stroke-linejoin="round"`) +
        path('M88 64L85 42L106 56Z', c('accent'), 'fill-opacity="0.55"') +
        path('M176 64L179 42L158 56Z', c('accent'), 'fill-opacity="0.55"') +
        shape(132, 104, 58, 47, 'fur') +
        sheen(106, 80, 22, 8, 'fur') +
        stroke('M132 62V74M118 64L120 74M146 64L144 74', c('fur', 'd', 24), 3, 'stroke-opacity="0.65"') +
        eye(110, 102, 5.6) +
        eye(154, 102, 5.6) +
        cheek(94, 118, 9) +
        cheek(170, 118, 9) +
        path('M126 113Q132 109 138 113Q136 120 132 121Q128 120 126 113Z', c('accent', 'd', 12)) +
        mouth(132, 121, 9) +
        stroke('M98 116L64 110M98 122L62 124M98 128L66 138M166 116L200 110M166 122L202 124M166 128L198 138', c('fur', 'd', 32), 1.3, 'stroke-opacity="0.7"'),
    }),
  );

  // a fox with a big tail
  out.push(
    art({
      id: 'char.fox',
      name: 'Sitting fox',
      category: 'characters',
      tags: ['fox', 'woodland', 'forest', 'cute', 'animal', 'autumn'],
      w: 270,
      h: 282,
      slots: [['fur', 'Fur', '#E0925F'], ['belly', 'Chest and tail tip', '#FFF3E4'], ['dark', 'Ears and socks', '#5B4A52']],
      markup:
        groundShadow(130, 272, 92, 8) +
        path('M172 238C258 254 272 148 218 124C222 168 198 190 168 198Z', c('fur'), `stroke="${EDGE('fur')}" stroke-width="1.3" stroke-linejoin="round"`) +
        path('M246 172C258 152 244 132 218 124C228 140 232 156 226 174Z', c('belly'), `stroke="${EDGE('belly')}" stroke-width="1" stroke-linejoin="round"`) +
        shape(120, 214, 58, 60, 'fur') +
        path('M120 164C96 180 92 214 104 248C112 256 128 256 136 248C148 214 144 180 120 164Z', c('belly')) +
        shape(98, 256, 17, 12, 'dark') +
        shape(142, 256, 17, 12, 'dark') +
        path('M70 80L58 20Q58 12 66 16L106 50Z', c('fur'), `stroke="${EDGE('fur')}" stroke-width="1.3" stroke-linejoin="round"`) +
        path('M170 80L182 20Q182 12 174 16L134 50Z', c('fur'), `stroke="${EDGE('fur')}" stroke-width="1.3" stroke-linejoin="round"`) +
        path('M72 68L66 34L92 54Z', c('dark')) +
        path('M168 68L174 34L148 54Z', c('dark')) +
        path('M60 98C60 66 90 46 120 46C150 46 180 66 180 98C180 122 150 146 120 154C90 146 60 122 60 98Z', c('fur'), `stroke="${EDGE('fur')}" stroke-width="1.3" stroke-linejoin="round"`) +
        path('M60 98C80 112 98 130 120 154C100 152 76 140 60 98Z', c('belly')) +
        path('M180 98C160 112 142 130 120 154C140 152 164 140 180 98Z', c('belly')) +
        sheen(98, 68, 22, 8, 'fur') +
        eye(98, 100, 5.2) +
        eye(142, 100, 5.2) +
        ellipse(120, 140, 7.5, 5.4, NOSE) +
        stroke('M120 145V150M120 150Q114 155 108 151M120 150Q126 155 132 151', NOSE, 1.6) +
        circle(84, 118, 8, '#E8A1B3', 'fill-opacity="0.35"') +
        circle(156, 118, 8, '#E8A1B3', 'fill-opacity="0.35"'),
    }),
  );

  // a songbird on a twig
  out.push(
    art({
      id: 'char.bird',
      name: 'Songbird on a twig',
      category: 'characters',
      tags: ['bird', 'songbird', 'twig', 'spring', 'sweet', 'animal', 'nature'],
      w: 250,
      h: 232,
      slots: [['bird', 'Feathers', '#9DB7D5'], ['belly', 'Breast', '#FBEFE2'], ['accent', 'Beak and cheek', '#F0B35C'], ['branch', 'Twig', '#8C6B52'], ['leaf', 'Leaves', '#7C9A6D']],
      markup:
        stroke('M8 196C70 186 150 184 238 170', EDGE('branch'), 8.5) +
        stroke('M8 196C70 186 150 184 238 170', c('branch'), 6.5) +
        leafAt(196, 176, 48, 34, 12, c('leaf'), c('leaf', 'd', 26), c('leaf', 'd', 20)) +
        leafAt(204, 174, -10, 30, 11, c('leaf', 'l', 8), c('leaf', 'd', 26), c('leaf', 'd', 20)) +
        leafAt(44, 192, -62, 32, 11, c('leaf'), c('leaf', 'd', 26), c('leaf', 'd', 20)) +
        stroke('M104 164V187M126 163V186', c('branch', 'd', 12), 2.6) +
        path('M70 126L12 160L34 176L82 152Z', c('bird', 'd', 12), `stroke="${EDGE('bird')}" stroke-width="1.3" stroke-linejoin="round"`) +
        ellipse(118, 120, 62, 48, c('bird'), `stroke="${EDGE('bird')}" stroke-width="1.3"`, -8) +
        ellipse(128, 140, 42, 28, c('belly'), 'fill-opacity="0.95"', -8) +
        circle(164, 84, 31, c('bird'), `stroke="${EDGE('bird')}" stroke-width="1.3"`) +
        path('M188 78L216 88L188 98Z', c('accent'), `stroke="${EDGE('accent')}" stroke-width="1" stroke-linejoin="round"`) +
        eye(172, 80, 4.6) +
        circle(176, 96, 7, '#E8A1B3', 'fill-opacity="0.5"') +
        stroke('M150 58C152 48 160 46 166 50M160 56C164 48 172 48 176 54', c('bird', 'd', 20), 2.4, 'stroke-opacity="0.8"') +
        path('M106 108C84 96 66 120 74 144C98 152 132 144 142 122C128 118 114 118 106 108Z', c('bird', 'd', 10), `stroke="${EDGE('bird')}" stroke-width="1.2" stroke-linejoin="round"`) +
        stroke('M92 124C100 130 112 132 124 128M88 136C100 142 114 142 128 136', c('bird', 'd', 30), 1.2, 'stroke-opacity="0.6"'),
    }),
  );

  // a patchwork teddy bear holding a stitched heart with a bow tie
  {
    const pawDots = (cx: number, cy: number): string =>
      ellipse(cx, cy + 4, 11, 8, c('muzzle', 'd', 8)) +
      circle(cx - 8, cy - 6, 3.2, c('muzzle', 'd', 8)) +
      circle(cx, cy - 9, 3.4, c('muzzle', 'd', 8)) +
      circle(cx + 8, cy - 6, 3.2, c('muzzle', 'd', 8));
    out.push(
      art({
        id: 'char.teddy-heart',
        name: 'Teddy holding heart',
        category: 'characters',
        tags: ['teddy', 'bear', 'heart', 'plush', 'cute', 'love', 'birthday', 'sticker'],
        w: 264,
        h: 286,
        slots: [['fur', 'Fur', '#D9AE8C'], ['muzzle', 'Muzzle and paws', '#FBF0E4'], ['heart', 'Heart', '#E6869C'], ['ribbon', 'Bow tie', '#9DB7D5']],
        markup:
          groundShadow(132, 274, 86, 9) +
          shape(86, 250, 30, 22, 'fur', -12) +
          shape(178, 250, 30, 22, 'fur', 12) +
          pawDots(84, 252) +
          pawDots(180, 252) +
          shape(132, 192, 68, 72, 'fur') +
          ellipse(132, 200, 42, 46, c('muzzle'), 'fill-opacity="0.95"') +
          stroke('M132 156V242', c('fur', 'd', 24), 1.1, 'stroke-dasharray="4 5" stroke-opacity="0.5"') +
          shape(82, 54, 24, 24, 'fur') +
          shape(182, 54, 24, 24, 'fur') +
          circle(82, 56, 13, c('muzzle', 'd', 6)) +
          circle(182, 56, 13, c('muzzle', 'd', 6)) +
          shape(132, 98, 62, 54, 'fur') +
          sheen(104, 70, 22, 8, 'fur') +
          ellipse(132, 114, 26, 20, c('muzzle')) +
          path('M122 104Q132 98 142 104Q140 113 132 115Q124 113 122 104Z', NOSE) +
          mouth(132, 115, 8.5) +
          eye(107, 92, 5.2) +
          eye(157, 92, 5.2) +
          cheek(91, 110, 9.5, 'heart') +
          cheek(173, 110, 9.5, 'heart') +
          // pastel bow tie under chin
          path('M132 152C116 140 102 146 104 156C106 164 120 162 132 154Z', c('ribbon'), `stroke="${EDGE('ribbon')}" stroke-width="1.2" stroke-linejoin="round"`) +
          path('M132 152C148 140 162 146 160 156C158 164 144 162 132 154Z', c('ribbon'), `stroke="${EDGE('ribbon')}" stroke-width="1.2" stroke-linejoin="round"`) +
          circle(132, 153, 6.5, c('ribbon', 'd', 8), `stroke="${EDGE('ribbon')}" stroke-width="1.1"`) +
          // chubby arms hugging a stitched pastel heart
          at(84, 182, shape(0, 0, 17, 36, 'fur'), -18) +
          at(180, 182, shape(0, 0, 17, 36, 'fur'), 18) +
          at(
            132,
            208,
            path(HEART, c('heart'), `stroke="${EDGE('heart')}" stroke-width="1.4" stroke-linejoin="round"`) +
              path(HEART, 'none', `stroke="${c('heart', 'l', 34)}" stroke-width="1.3" stroke-dasharray="4 5" transform="scale(0.82)"`) +
              stroke('M-24 -12C-30 -4 -28 6 -19 14', c('heart', 'l', 38), 2.6, 'stroke-opacity="0.65"'),
            0,
            1.14,
          ) +
          shape(98, 206, 15, 13, 'fur', -18) +
          shape(166, 206, 15, 13, 'fur', 18) +
          at(44, 72, twinkle(10, 'heart')) +
          at(222, 66, twinkle(11, 'ribbon')),
      }),
    );
  }

  // a lop-eared fluffy bunny cradling a bright daisy
  {
    const daisy =
      spin(12, 0, 0, () => path(petalPath(34, 7.5, 'strap'), c('petal'), `stroke="${EDGE('petal')}" stroke-width="1"`)) +
      circle(0, 0, 11.5, c('centre'), `stroke="${EDGE('centre')}" stroke-width="1.2"`) +
      circle(-3, -3, 4.5, c('centre', 'l', 28), 'fill-opacity="0.6"');
    out.push(
      art({
        id: 'char.bunny-flower',
        name: 'Bunny with daisy',
        category: 'characters',
        tags: ['bunny', 'rabbit', 'daisy', 'flower', 'cute', 'spring', 'sticker'],
        w: 248,
        h: 288,
        slots: [['fur', 'Fur', '#FAF2E8'], ['ear', 'Inner ears', '#F4C4CF'], ['petal', 'Daisy petals', '#FFFDF8'], ['centre', 'Daisy centre', '#F2C14E'], ['leaf', 'Stem and leaves', '#7C9A6D']],
        markup:
          groundShadow(124, 276, 76, 8) +
          // fluffy tail puff on the left
          circle(66, 232, 16, c('fur', 'l', 10), `stroke="${EDGE('fur')}" stroke-width="1.2"`) +
          // one upright ear and one cute lop ear
          at(92, 62, shape(0, 0, 17, 52, 'fur') + ellipse(0, 4, 8, 36, c('ear')), -16) +
          at(172, 114, shape(0, 0, 16, 46, 'fur') + ellipse(0, 4, 7.5, 30, c('ear')), 38) +
          // tiny daisy blossom tucked by ear
          at(144, 88, daisy, 15, 0.36) +
          // feet
          shape(94, 262, 26, 13, 'fur', -6) +
          shape(152, 262, 26, 13, 'fur', 6) +
          ellipse(94, 264, 12, 6, c('ear'), '', -6) +
          ellipse(152, 264, 12, 6, c('ear'), '', 6) +
          // body & head
          shape(122, 210, 56, 60, 'fur') +
          ellipse(122, 224, 34, 38, c('fur', 'l', 22), 'fill-opacity="0.9"') +
          shape(122, 128, 50, 44, 'fur') +
          sheen(102, 108, 19, 7, 'fur') +
          cheek(90, 142, 8.5, 'ear') +
          cheek(154, 142, 8.5, 'ear') +
          eye(104, 124, 4.8) +
          eye(140, 124, 4.8) +
          path('M116 134Q122 130 128 134Q126 140 122 141Q118 140 116 134Z', c('ear', 'd', 24)) +
          mouth(122, 141, 8) +
          // cheerful daisy on curved stem held in paws
          stroke('M124 252C122 232 134 210 144 192', c('leaf', 'd', 24), 4.6) +
          stroke('M124 252C122 232 134 210 144 192', c('leaf'), 3.2) +
          leafAt(130, 236, -54, 28, 9.5, c('leaf'), c('leaf', 'd', 26), c('leaf', 'd', 20)) +
          leafAt(136, 224, 52, 26, 9, c('leaf', 'l', 8), c('leaf', 'd', 26), c('leaf', 'd', 20)) +
          at(146, 184, daisy, 10, 0.96) +
          at(100, 210, shape(0, 0, 13, 18, 'fur'), -28) +
          at(144, 214, shape(0, 0, 13, 18, 'fur'), 26),
      }),
    );
  }

  // a curled-up sleepy cat napping beside a sealed love letter
  out.push(
    art({
      id: 'char.cat-envelope',
      name: 'Sleepy cat with letter',
      category: 'characters',
      tags: ['cat', 'sleepy', 'letter', 'envelope', 'cozy', 'cute', 'love', 'sticker'],
      w: 286,
      h: 246,
      slots: [['fur', 'Fur', '#E8C5A5'], ['stripe', 'Stripes', '#C6956E'], ['paper', 'Envelope', '#FFF9F0'], ['seal', 'Heart seal', '#D9788F']],
      markup:
        groundShadow(143, 228, 114, 10) +
        // curled tabby tail
        stroke('M72 204C22 208 20 144 52 134', EDGE('fur'), 22) +
        stroke('M72 204C22 208 20 144 52 134', c('fur'), 19) +
        stroke('M38 153L48 157M34 172L45 174M44 191L53 186', c('stripe'), 3.2, 'stroke-opacity="0.75"') +
        // curled loaf body
        ellipse(122, 174, 72, 48, c('fur'), `stroke="${EDGE('fur')}" stroke-width="1.3"`) +
        stroke('M92 138C98 150 96 164 90 174M112 132C118 146 116 162 110 172M132 134C138 148 136 162 130 172', c('stripe'), 5, 'stroke-opacity="0.65"') +
        // pointed ears
        path('M76 92L66 52Q66 46 73 48L104 72Z', c('fur'), `stroke="${EDGE('fur')}" stroke-width="1.3" stroke-linejoin="round"`) +
        path('M162 92L172 52Q172 46 165 48L134 72Z', c('fur'), `stroke="${EDGE('fur')}" stroke-width="1.3" stroke-linejoin="round"`) +
        path('M80 84L74 62L95 75Z', c('seal', 'l', 18), 'fill-opacity="0.65"') +
        path('M158 84L164 62L143 75Z', c('seal', 'l', 18), 'fill-opacity="0.65"') +
        // sleepy round cat head
        shape(119, 118, 54, 44, 'fur') +
        sheen(96, 94, 20, 7, 'fur') +
        stroke('M119 78V90M107 80L109 90M131 80L129 90', c('stripe'), 3, 'stroke-opacity="0.75"') +
        // peaceful closed crescent eyes
        stroke('M92 118Q100 126 108 118', INK, 2.4) +
        stroke('M130 118Q138 126 146 118', INK, 2.4) +
        cheek(86, 130, 8.5, 'seal') +
        cheek(152, 130, 8.5, 'seal') +
        path('M114 126Q119 122 124 126Q122 132 119 133Q116 132 114 126Z', c('seal', 'd', 8)) +
        mouth(119, 133, 7.5) +
        stroke('M88 128L58 124M88 134L58 136M150 128L180 124M150 134L180 136', c('stripe', 'd', 16), 1.3, 'stroke-opacity="0.7"') +
        // tilted mini love letter tucked beside paws
        at(
          208,
          184,
          rect(-48, -32, 96, 64, c('paper'), `stroke="${EDGE('paper')}" stroke-width="1.4"`, 6) +
            path('M-46 -30L0 6L46 -30', c('paper', 'd', 6), `stroke="${EDGE('paper')}" stroke-width="1.2" stroke-linejoin="round"`) +
            stroke('M-46 30L-14 0M46 30L14 0', EDGE('paper'), 1.1, 'stroke-opacity="0.6"') +
            at(0, 6, path(HEART, c('seal'), `stroke="${EDGE('seal')}" stroke-width="1.1"`), 0, 0.34),
          -10,
        ) +
        // front paws resting softly near letter
        shape(118, 206, 17, 11, 'fur', -6) +
        shape(156, 202, 17, 11, 'fur', 10) +
        // floating sleepy dream heart & twinkle
        at(194, 72, path(HEART, c('seal', 'l', 8), `stroke="${EDGE('seal')}" stroke-width="1.1"`), 12, 0.42) +
        at(228, 98, twinkle(10, 'seal')),
    }),
  );

  // two pastel lovebirds snuggled on a blossoming branch
  out.push(
    art({
      id: 'char.lovebirds',
      name: 'Two lovebirds on branch',
      category: 'characters',
      tags: ['lovebirds', 'birds', 'couple', 'love', 'anniversary', 'romance', 'branch', 'sticker'],
      w: 300,
      h: 240,
      slots: [['bird-a', 'Left bird', '#F1B5C3'], ['bird-b', 'Right bird', '#A7C7E7'], ['beak', 'Beaks and heart', '#E88B8C'], ['branch', 'Branch', '#8C6B52'], ['leaf', 'Leaves', '#7C9A6D']],
      markup:
        // curved branch with gouache leaves and buds
        stroke('M14 196C96 178 202 178 286 192', EDGE('branch'), 9.5) +
        stroke('M14 196C96 178 202 178 286 192', c('branch'), 7.2) +
        leafAt(42, 190, -56, 34, 12, c('leaf'), c('leaf', 'd', 26), c('leaf', 'd', 20)) +
        leafAt(52, 188, -8, 28, 10, c('leaf', 'l', 8), c('leaf', 'd', 26), c('leaf', 'd', 20)) +
        leafAt(258, 188, 56, 34, 12, c('leaf'), c('leaf', 'd', 26), c('leaf', 'd', 20)) +
        leafAt(248, 186, 10, 28, 10, c('leaf', 'l', 8), c('leaf', 'd', 26), c('leaf', 'd', 20)) +
        blossom('lb-fl-a', 34, 166, 9, 'bird-a', 'beak', 5, 12) +
        blossom('lb-fl-b', 266, 164, 9, 'bird-b', 'beak', 5, 36) +
        // perched feet
        stroke('M95 168V184M111 168V183M189 168V183M205 168V184', c('branch', 'd', 14), 2.4) +
        // left bird (blush) facing right
        path('M71 148L33 174L49 184L85 164Z', c('bird-a', 'd', 12), `stroke="${EDGE('bird-a')}" stroke-width="1.2" stroke-linejoin="round"`) +
        ellipse(103, 134, 42, 36, c('bird-a'), `stroke="${EDGE('bird-a')}" stroke-width="1.3"`, 10) +
        ellipse(111, 146, 26, 22, c('bird-a', 'l', 30), 'fill-opacity="0.9"', 10) +
        circle(120, 98, 26, c('bird-a'), `stroke="${EDGE('bird-a')}" stroke-width="1.3"`) +
        path('M93 122C75 118 67 138 75 154C93 156 113 146 117 130Z', c('bird-a', 'd', 10), `stroke="${EDGE('bird-a')}" stroke-width="1.2" stroke-linejoin="round"`) +
        eye(128, 94, 4.2) +
        cheek(122, 106, 6.5, 'beak') +
        path('M141 95L150 100L141 105Z', c('beak'), `stroke="${EDGE('beak')}" stroke-width="1" stroke-linejoin="round"`) +
        // right bird (sky blue) facing left
        path('M229 148L267 174L251 184L215 164Z', c('bird-b', 'd', 12), `stroke="${EDGE('bird-b')}" stroke-width="1.2" stroke-linejoin="round"`) +
        ellipse(197, 134, 42, 36, c('bird-b'), `stroke="${EDGE('bird-b')}" stroke-width="1.3"`, -10) +
        ellipse(189, 146, 26, 22, c('bird-b', 'l', 30), 'fill-opacity="0.9"', -10) +
        circle(180, 98, 26, c('bird-b'), `stroke="${EDGE('bird-b')}" stroke-width="1.3"`) +
        path('M207 122C225 118 233 138 225 154C207 156 187 146 183 130Z', c('bird-b', 'd', 10), `stroke="${EDGE('bird-b')}" stroke-width="1.2" stroke-linejoin="round"`) +
        eye(172, 94, 4.2) +
        cheek(178, 106, 6.5, 'beak') +
        path('M159 95L150 100L159 105Z', c('beak'), `stroke="${EDGE('beak')}" stroke-width="1" stroke-linejoin="round"`) +
        // floating heart & sparkles above the pair
        at(
          150,
          48,
          path(HEART, c('beak'), `stroke="${EDGE('beak')}" stroke-width="1.3" stroke-linejoin="round"`) +
            stroke('M-22 -12C-28 -5 -26 5 -18 12', c('beak', 'l', 36), 2.4, 'stroke-opacity="0.65"'),
          0,
          0.62,
        ) +
        at(104, 48, twinkle(9, 'bird-a')) +
        at(196, 48, twinkle(9, 'bird-b')),
    }),
  );

  return out;
}
