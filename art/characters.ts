// Little hand-drawn animal characters (free). They share one face: two dot eyes with a glint, a tiny nose,
// a soft cheek, so they feel like a set.

import { art, at, c, circle, ellipse, groundShadow, leafAt, path, stroke, type Draft } from './kit.ts';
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

  return out;
}
