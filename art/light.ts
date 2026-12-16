// Light and sky: glows, sparkles, stars, a moon, a lantern, fairy lights and sun rays (free).

import { art, at, c, circle, defs, ellipse, path, radial, rect, spin, starPath, stroke, twinkle, url, type Draft } from './kit.ts';

const EDGE = (key: string): string => c(key, 'd', 28);
const outline = (key: string, w = 1.3): string => `stroke="${EDGE(key)}" stroke-width="${w}" stroke-linejoin="round"`;

export function light(): Draft[] {
  const out: Draft[] = [];

  // a soft warm glow, for behind a title or a lantern
  out.push(
    art({
      id: 'light.glow-gold',
      name: 'Golden glow',
      category: 'light',
      tags: ['glow', 'gold', 'light', 'warm', 'soft', 'halo'],
      w: 300,
      h: 300,
      slots: [['glow', 'Glow', '#F6D58A']],
      markup:
        defs(
          radial('gg', 150, 150, 150, [[0, c('glow', 'l', 24), 0.95], [0.22, c('glow'), 0.62], [0.55, c('glow'), 0.22], [1, c('glow'), 0]]) +
            radial('gc', 150, 150, 46, [[0, '#FFFFFF', 0.85], [1, c('glow', 'l', 30), 0]]),
        ) +
        circle(150, 150, 150, url('gg')) +
        circle(150, 150, 46, url('gc')),
    }),
  );

  // a single sparkle with smaller ones around it
  out.push(
    art({
      id: 'light.sparkle',
      name: 'Sparkle',
      category: 'light',
      tags: ['sparkle', 'twinkle', 'shine', 'magic', 'star', 'glitter'],
      w: 200,
      h: 200,
      slots: [['spark', 'Sparkle', '#F2C14E'], ['glint', 'Glint', '#FFF3C4']],
      markup:
        at(96, 100, twinkle(84, 'spark')) +
        at(96, 100, twinkle(52, 'glint'), 45) +
        circle(96, 100, 6, '#FFFFFF', 'fill-opacity="0.9"') +
        at(160, 40, twinkle(18, 'spark')) +
        at(44, 158, twinkle(14, 'spark')) +
        circle(168, 148, 5, c('spark')) +
        circle(30, 44, 3.4, c('spark')),
    }),
  );

  // a small cluster of stars
  {
    const star = (x: number, y: number, r: number, deg: number): string =>
      at(
        x,
        y,
        path(starPath(r, r * 0.45), c('star'), `stroke="${EDGE('star')}" stroke-width="${Math.max(2, r * 0.12)}" stroke-linejoin="round"`) + path(starPath(r * 0.5, r * 0.22), c('glint'), 'fill-opacity="0.55"'),
        deg,
      );
    out.push(
      art({
        id: 'light.stars',
        name: 'Stars',
        category: 'light',
        tags: ['stars', 'night', 'sky', 'wish', 'twinkle', 'constellation'],
        w: 310,
        h: 210,
        slots: [['star', 'Stars', '#F2C14E'], ['glint', 'Highlights', '#FFF3C4']],
        markup:
          star(110, 104, 46, -8) +
          star(216, 62, 27, 12) +
          star(246, 146, 20, -14) +
          star(50, 160, 16, 8) +
          at(58, 52, twinkle(16, 'star')) +
          at(172, 158, twinkle(14, 'star')) +
          at(282, 90, twinkle(10, 'star')) +
          circle(170, 30, 3.4, c('star')) +
          circle(22, 100, 3, c('star')) +
          circle(288, 36, 2.6, c('star')),
      }),
    );
  }

  // a crescent moon with a halo
  out.push(
    art({
      id: 'light.moon',
      name: 'Crescent moon',
      category: 'light',
      tags: ['moon', 'night', 'crescent', 'sleep', 'sky', 'dream'],
      w: 230,
      h: 240,
      slots: [['moon', 'Moon', '#F6E3A8'], ['star', 'Stars', '#F2C14E']],
      markup:
        defs(radial('mh', 100, 120, 118, [[0.55, c('moon'), 0.4], [1, c('moon'), 0]]) + radial('mg', 60, 70, 150, [[0, c('moon', 'l', 24)], [1, c('moon', 'd', 6)]])) +
        circle(100, 120, 118, url('mh')) +
        path('M148 42A90 90 0 1 0 148 198A78 78 0 1 1 148 42Z', url('mg'), outline('moon')) +
        ellipse(52, 150, 7, 5, c('moon', 'd', 12), 'fill-opacity="0.5"', 20) +
        ellipse(70, 100, 5, 4, c('moon', 'd', 12), 'fill-opacity="0.5"') +
        ellipse(66, 184, 4, 3, c('moon', 'd', 12), 'fill-opacity="0.45"') +
        stroke('M34 96C36 76 44 62 58 50', '#FFFFFF', 3, 'stroke-opacity="0.5"') +
        at(176, 78, twinkle(16, 'star')) +
        at(190, 150, twinkle(10, 'star')) +
        circle(150, 34, 3, c('star')) +
        circle(200, 112, 2.6, c('star')),
    }),
  );

  // a paper lantern that glows from inside
  out.push(
    art({
      id: 'light.lantern',
      name: 'Paper lantern',
      category: 'light',
      tags: ['lantern', 'festival', 'diwali', 'lamp', 'glow', 'paper', 'light'],
      w: 190,
      h: 310,
      slots: [['lantern', 'Lantern', '#E58E6F'], ['glow', 'Inner glow', '#FFE3A3'], ['trim', 'Trim and tassel', '#8B4F63']],
      markup:
        defs(
          radial('lh', 95, 134, 112, [[0.3, c('glow'), 0.5], [1, c('glow'), 0]]) +
            radial('lg', 95, 136, 84, [[0, c('glow'), 1], [0.5, c('lantern', 'l', 22)], [1, c('lantern')]]),
        ) +
        circle(95, 134, 112, url('lh')) +
        stroke('M95 0V30', c('trim'), 2) +
        path('M66 44C20 74 20 188 66 218H124C170 188 170 74 124 44Z', url('lg'), outline('lantern')) +
        stroke('M95 44V218M80 44C52 96 52 168 80 218M110 44C138 96 138 168 110 218M68 46C34 100 34 164 68 216M122 46C156 100 156 164 122 216', c('lantern', 'd', 24), 1.3, 'stroke-opacity="0.5"') +
        rect(62, 28, 66, 16, c('trim'), outline('trim', 1), 4) +
        rect(62, 216, 66, 16, c('trim'), outline('trim', 1), 4) +
        stroke('M95 232V262', c('trim'), 2) +
        path('M86 262H104L108 298H82Z', c('trim'), outline('trim', 1)) +
        stroke('M89 268V296M95 268V298M101 268V296', c('trim', 'l', 24), 1.1, 'stroke-opacity="0.7"') +
        stroke('M52 90C44 120 46 156 56 188', '#FFFFFF', 3, 'stroke-opacity="0.35"'),
    }),
  );

  // a strand of fairy lights
  {
    const P0 = [12, 20] as const;
    const C = [220, 112] as const;
    const P1 = [428, 20] as const;
    const pt = (t: number): { x: number; y: number } => ({
      x: (1 - t) * (1 - t) * P0[0] + 2 * (1 - t) * t * C[0] + t * t * P1[0],
      y: (1 - t) * (1 - t) * P0[1] + 2 * (1 - t) * t * C[1] + t * t * P1[1],
    });
    const keys = ['bulb-a', 'bulb-b', 'bulb-c'];
    let halos = '';
    let bulbs = '';
    for (let i = 0; i < 9; i++) {
      const p = pt(0.06 + (i * 0.88) / 8);
      const key = keys[i % 3]!;
      const cy = p.y + 24;
      halos += defs(radial(`h${i}`, p.x, cy, 26, [[0, c(key), 0.65], [1, c(key), 0]])) + circle(p.x, cy, 26, url(`h${i}`));
      bulbs +=
        rect(p.x - 3, p.y, 6, 10, c('wire'), '', 1.5) +
        path(`M${p.x - 3.5} ${p.y + 9}C${p.x - 12} ${p.y + 18} ${p.x - 9} ${p.y + 36} ${p.x} ${p.y + 36}C${p.x + 9} ${p.y + 36} ${p.x + 12} ${p.y + 18} ${p.x + 3.5} ${p.y + 9}Z`, c(key), outline(key, 1)) +
        ellipse(p.x - 3.5, p.y + 20, 2.2, 4.2, '#FFFFFF', 'fill-opacity="0.65"', 12);
    }
    out.push(
      art({
        id: 'light.string-lights',
        name: 'Fairy lights',
        category: 'light',
        tags: ['lights', 'fairy', 'string', 'night', 'party', 'festive', 'glow'],
        w: 440,
        h: 150,
        slots: [['wire', 'Wire', '#6B5560'], ['bulb-a', 'First bulb colour', '#F6D58A'], ['bulb-b', 'Second bulb colour', '#F4B8C5'], ['bulb-c', 'Third bulb colour', '#CDBBE6']],
        markup: halos + stroke(`M${P0[0]} ${P0[1]}Q${C[0]} ${C[1]} ${P1[0]} ${P1[1]}`, c('wire'), 2) + bulbs,
      }),
    );
  }

  // rays fanning out from a point, for behind a sun or a title
  out.push(
    art({
      id: 'light.sun-rays',
      name: 'Sun rays',
      category: 'light',
      tags: ['rays', 'sunburst', 'sun', 'shine', 'burst', 'radiate'],
      w: 300,
      h: 300,
      slots: [['ray', 'Rays', '#F6D58A']],
      markup:
        defs(radial('sr', 150, 150, 150, [[0, c('ray'), 0.95], [1, c('ray'), 0.06]])) +
        spin(24, 150, 150, (i) => path(`M143 150L150 ${i % 2 ? 40 : 4}L157 150Z`, url('sr'), 'stroke-linejoin="round"')) +
        circle(150, 150, 30, c('ray', 'l', 24), 'fill-opacity="0.9"'),
    }),
  );

  return out;
}
