// Party things: cake, champagne, mortarboard, balloons, gift box, hat, cupcake, bunting and confetti (free).

import { art, at, c, circle, defs, ellipse, groundShadow, path, radial, rect, seeded, spin, starPath, stroke, twinkle, url, type Draft } from './kit.ts';

const EDGE = (key: string): string => c(key, 'd', 28);
const outline = (key: string, w = 1.3): string => `stroke="${EDGE(key)}" stroke-width="${w}" stroke-linejoin="round"`;

/** a band of frosting with drips hanging from it */
function frosted(x: number, y: number, w: number, drips: number[], lens: number[]): string {
  let out = rect(x - 4, y, w + 8, 20, c('frosting'), outline('frosting'), 10);
  drips.forEach((dx, i) => {
    const len = lens[i % lens.length]!;
    out += rect(x + dx - 7, y + 8, 14, len, c('frosting'), outline('frosting'), 7);
  });
  // a small highlight along the top
  out += stroke(`M${x + 8} ${y + 6}H${x + w - 8}`, c('frosting', 'l', 30), 2, 'stroke-opacity="0.8"');
  return out;
}

/** one champagne flute standing on (0, 0), 150 tall */
function flute(): string {
  const bowl = 'M-4 -52C-14 -64 -18 -92 -16 -150H16C18 -92 14 -64 4 -52Z';
  const liquid = 'M-16.5 -124H16.5C15.4 -94 12 -68 4 -52H-4C-12 -68 -15.4 -94 -16.5 -124Z';
  return (
    ellipse(0, -2, 22, 5, c('glass', 'd', 14), `fill-opacity="0.9" stroke="${EDGE('glass')}" stroke-width="1"`) +
    rect(-3, -54, 6, 52, c('glass', 'd', 6), `fill-opacity="0.9" stroke="${EDGE('glass')}" stroke-width="1"`) +
    path(bowl, c('glass'), `fill-opacity="0.4" stroke="${EDGE('glass')}" stroke-width="1.3" stroke-linejoin="round"`) +
    path(liquid, c('wine'), 'fill-opacity="0.92"') +
    ellipse(0, -124, 16.5, 3.5, c('wine', 'l', 20), 'fill-opacity="0.9"') +
    ellipse(0, -150, 16, 4, 'none', `stroke="${EDGE('glass')}" stroke-width="1.3"`) +
    stroke('M-10 -140C-12 -110 -9 -80 -3 -62', '#FFFFFF', 2.4, 'stroke-opacity="0.7"') +
    circle(-4, -100, 2, '#FFFFFF', 'fill-opacity="0.8"') +
    circle(5, -88, 1.6, '#FFFFFF', 'fill-opacity="0.8"') +
    circle(-1, -76, 1.4, '#FFFFFF', 'fill-opacity="0.8"') +
    circle(6, -108, 1.4, '#FFFFFF', 'fill-opacity="0.8"')
  );
}

export function celebration(): Draft[] {
  const out: Draft[] = [];

  // a two-tier cake with candles
  {
    const candle = (x: number): string =>
      rect(x - 3.5, 70, 7, 40, c('candle'), outline('candle', 1)) +
      stroke(`M${x - 3.5} 80L${x + 3.5} 76M${x - 3.5} 92L${x + 3.5} 88M${x - 3.5} 104L${x + 3.5} 100`, c('accent'), 2.2, 'stroke-opacity="0.85"') +
      path(`M${x} 46C${x + 9} 56 ${x + 9} 66 ${x} 70C${x - 9} 66 ${x - 9} 56 ${x} 46Z`, c('flame'), outline('flame', 1)) +
      path(`M${x} 56C${x + 4} 61 ${x + 4} 66 ${x} 68C${x - 4} 66 ${x - 4} 61 ${x} 56Z`, c('flame', 'l', 40));
    let sprinkles = '';
    const rnd = seeded('cake-sprinkles');
    for (let i = 0; i < 16; i++) {
      const x = 58 + rnd() * 144;
      sprinkles += at(x, 162 + rnd() * 10, rect(-3.5, -1.2, 7, 2.4, i % 3 === 0 ? c('accent') : i % 3 === 1 ? c('flame') : '#FFFFFF', '', 1.2), rnd() * 180);
    }
    let pearls = '';
    for (let x = 62; x <= 198; x += 17) pearls += circle(x, 226, 3.6, c('frosting', 'l', 8), `stroke="${EDGE('frosting')}" stroke-width="0.8"`);
    out.push(
      art({
        id: 'party.cake',
        name: 'Birthday cake',
        category: 'celebration',
        tags: ['cake', 'birthday', 'candles', 'dessert', 'party', 'celebrate'],
        w: 260,
        h: 262,
        slots: [['sponge', 'Sponge', '#EBCB9E'], ['frosting', 'Frosting', '#F9E5EA'], ['accent', 'Candle stripes', '#C98799'], ['candle', 'Candles', '#FFFDF8'], ['flame', 'Flames', '#F5BE4F'], ['plate', 'Plate', '#EAD9C5']],
        markup:
          ellipse(130, 240, 114, 14, c('plate'), outline('plate')) +
          ellipse(130, 238, 94, 9, c('plate', 'l', 12), 'fill-opacity="0.8"') +
          rect(46, 164, 168, 74, c('sponge'), outline('sponge'), 10) +
          rect(78, 114, 104, 54, c('sponge'), outline('sponge'), 8) +
          stroke('M58 206C90 198 170 214 202 204', c('sponge', 'd', 16), 1.6, 'stroke-opacity="0.5"') +
          pearls +
          frosted(46, 154, 168, [20, 50, 84, 116, 148], [22, 14, 26, 16, 20]) +
          frosted(78, 104, 104, [16, 44, 76, 96], [18, 12, 22, 14]) +
          sprinkles +
          candle(104) +
          candle(130) +
          candle(156),
      }),
    );
  }

  // two champagne glasses touching
  out.push(
    art({
      id: 'party.champagne',
      name: 'Champagne glasses',
      category: 'celebration',
      tags: ['champagne', 'toast', 'cheers', 'glasses', 'celebrate', 'wedding', 'anniversary'],
      w: 264,
      h: 262,
      slots: [['glass', 'Glass', '#DCE6F0'], ['wine', 'Champagne', '#F3D58A'], ['spark', 'Sparkles', '#F2C14E']],
      markup:
        groundShadow(98, 240, 34, 5) +
        groundShadow(166, 240, 34, 5) +
        at(98, 238, flute(), 9) +
        at(166, 238, flute(), -9) +
        at(132, 66, twinkle(20, 'spark')) +
        at(92, 82, twinkle(10, 'spark')) +
        at(176, 78, twinkle(12, 'spark')) +
        circle(110, 44, 3, c('wine'), 'fill-opacity="0.9"') +
        circle(158, 40, 2.4, c('wine'), 'fill-opacity="0.9"') +
        circle(132, 28, 2, c('wine'), 'fill-opacity="0.9"'),
    }),
  );

  // a graduation cap
  out.push(
    art({
      id: 'party.grad-cap',
      name: 'Graduation cap',
      category: 'celebration',
      tags: ['graduation', 'cap', 'mortarboard', 'school', 'achievement', 'congratulations'],
      w: 264,
      h: 214,
      slots: [['cap', 'Cap', '#3E3440'], ['tassel', 'Tassel', '#E3B65C']],
      markup:
        groundShadow(132, 196, 92, 7) +
        path('M62 110V150C62 176 202 176 202 150V110L132 138Z', c('cap', 'd', 6), outline('cap')) +
        stroke('M70 152C100 168 164 168 194 152', c('cap', 'l', 24), 1.4, 'stroke-opacity="0.5"') +
        path('M14 86L132 134L250 86V96L132 146L14 96Z', c('cap', 'd', 14), outline('cap')) +
        path('M132 38L250 86L132 134L14 86Z', c('cap'), outline('cap')) +
        path('M132 38L250 86L132 134Z', '#FFFFFF', 'fill-opacity="0.07"') +
        stroke('M60 78L132 50', c('cap', 'l', 30), 1.6, 'stroke-opacity="0.5"') +
        stroke('M132 86C172 88 214 92 230 106V152', c('tassel', 'd', 10), 3.2) +
        circle(132, 86, 7, c('cap', 'l', 10), outline('cap', 1)) +
        circle(230, 152, 6, c('tassel'), outline('tassel', 1)) +
        path('M222 156H238L241 192H219Z', c('tassel'), outline('tassel', 1)) +
        stroke('M224 162V190M230 162V192M235 162V190', c('tassel', 'd', 26), 1.2, 'stroke-opacity="0.8"'),
    }),
  );

  // three balloons on strings
  {
    const balloon = (id: string, key: string, cx: number, cy: number, deg: number): string =>
      defs(radial(`${id}g`, cx - 16, cy - 22, 86, [[0, c(key, 'l', 26)], [0.6, c(key)], [1, c(key, 'd', 14)]])) +
      at(
        cx,
        cy,
        ellipse(0, 0, 46, 56, url(`${id}g`), `stroke="${EDGE(key)}" stroke-width="1.3"`) +
          path('M-6 55L6 55L0 66Z', c(key, 'd', 14), outline(key, 1)) +
          ellipse(-16, -26, 8, 15, '#FFFFFF', 'fill-opacity="0.45"', 24),
        deg,
      );
    out.push(
      art({
        id: 'party.balloons',
        name: 'Balloons',
        category: 'celebration',
        tags: ['balloons', 'party', 'birthday', 'celebrate', 'festive'],
        w: 250,
        h: 340,
        slots: [['balloon-a', 'First balloon', '#E8A1B3'], ['balloon-b', 'Second balloon', '#CDBBE6'], ['balloon-c', 'Third balloon', '#B7D0B0'], ['string', 'String', '#8E7F88']],
        markup:
          stroke('M96 158C100 220 118 270 128 326', c('string'), 1.4) +
          stroke('M160 144C150 210 136 270 128 326', c('string'), 1.4) +
          stroke('M126 226C126 262 128 296 128 326', c('string'), 1.4) +
          balloon('ba', 'balloon-a', 92, 98, -8) +
          balloon('bb', 'balloon-b', 158, 86, 7) +
          balloon('bc', 'balloon-c', 126, 168, 0),
      }),
    );
  }

  // a wrapped gift
  out.push(
    art({
      id: 'party.gift-box',
      name: 'Gift box',
      category: 'celebration',
      tags: ['gift', 'present', 'box', 'ribbon', 'birthday', 'surprise'],
      w: 230,
      h: 244,
      slots: [['box', 'Box', '#B7C9A8'], ['ribbon', 'Ribbon', '#C98799']],
      markup:
        groundShadow(115, 232, 88, 8) +
        rect(30, 112, 170, 112, c('box'), outline('box'), 4) +
        rect(30, 112, 170, 10, c('box', 'd', 14), 'fill-opacity="0.5"') +
        rect(103, 112, 24, 112, c('ribbon'), outline('ribbon', 1)) +
        rect(22, 86, 186, 34, c('box', 'l', 6), outline('box'), 4) +
        rect(103, 86, 24, 34, c('ribbon', 'l', 6), outline('ribbon', 1)) +
        path('M115 84C84 42 40 52 56 80C66 94 98 90 115 85Z', c('ribbon'), outline('ribbon')) +
        path('M115 84C146 42 190 52 174 80C164 94 132 90 115 85Z', c('ribbon'), outline('ribbon')) +
        path('M115 84C98 62 74 58 64 72C84 76 100 80 115 84Z', c('ribbon', 'l', 24), 'fill-opacity="0.45"') +
        circle(115, 84, 11, c('ribbon', 'd', 6), outline('ribbon', 1.2)) +
        stroke('M110 80C113 77 118 77 121 80', c('ribbon', 'l', 40), 1.6, 'stroke-opacity="0.6"'),
    }),
  );

  // a party hat
  {
    const cone = 'M100 24L176 212Q100 238 24 212Z';
    let stripes = '';
    for (let i = -2; i < 9; i++) stripes += `<path d="M${-20 + i * 36} 250L${60 + i * 36} 10" fill="none" stroke="${c('stripe')}" stroke-width="14" stroke-opacity="0.9"/>`;
    let fluff = '';
    fluff += spin(12, 100, 24, () => circle(100, 6, 6, c('pom', 'l', 6)));
    out.push(
      art({
        id: 'party.party-hat',
        name: 'Party hat',
        category: 'celebration',
        tags: ['hat', 'party', 'birthday', 'cone', 'celebrate'],
        w: 200,
        h: 250,
        slots: [['hat', 'Hat', '#E8A1B3'], ['stripe', 'Stripes', '#FFF8F1'], ['pom', 'Pom-pom', '#F2C14E']],
        markup:
          defs(`<clipPath id="@@hc"><path d="${cone}"/></clipPath>`) +
          groundShadow(100, 232, 76, 7) +
          path(cone, c('hat')) +
          `<g clip-path="${url('hc')}">${stripes}</g>` +
          path(cone, 'none', outline('hat')) +
          stroke('M96 44L50 190', c('hat', 'l', 30), 3, 'stroke-opacity="0.35"') +
          fluff +
          circle(100, 24, 14, c('pom'), outline('pom', 1)) +
          circle(95, 19, 4, c('pom', 'l', 40), 'fill-opacity="0.8"'),
      }),
    );
  }

  // a cupcake with a cherry
  {
    let pleats = '';
    for (let x = 62; x <= 138; x += 15) {
      const xb = 100 + (x - 100) * 0.78;
      pleats += stroke(`M${x} 134L${xb} 226`, c('wrapper', 'd', 18), 1.3, 'stroke-opacity="0.6"');
    }
    let sprinkles = '';
    const rnd = seeded('cupcake-sprinkles');
    for (let i = 0; i < 12; i++) {
      const x = 62 + rnd() * 76;
      const y = 60 + rnd() * 62;
      sprinkles += at(x, y, rect(-3.4, -1.2, 6.8, 2.4, i % 2 ? c('sprinkle-a') : c('sprinkle-b'), '', 1.2), rnd() * 180);
    }
    out.push(
      art({
        id: 'party.cupcake',
        name: 'Cupcake',
        category: 'celebration',
        tags: ['cupcake', 'dessert', 'sweet', 'birthday', 'treat', 'cherry'],
        w: 200,
        h: 246,
        slots: [['wrapper', 'Wrapper', '#CDBBE6'], ['frosting', 'Frosting', '#F6D3DC'], ['cherry', 'Cherry', '#B5465E'], ['sprinkle-a', 'Sprinkles', '#F2C14E'], ['sprinkle-b', 'More sprinkles', '#9DB7D5']],
        markup:
          groundShadow(100, 236, 64, 6) +
          path('M42 130H158L144 224Q142 234 132 234H68Q58 234 56 224Z', c('wrapper'), outline('wrapper')) +
          pleats +
          ellipse(100, 122, 64, 24, c('frosting'), outline('frosting')) +
          ellipse(100, 94, 50, 22, c('frosting', 'l', 5), outline('frosting')) +
          ellipse(100, 68, 34, 17, c('frosting', 'l', 10), outline('frosting')) +
          path('M100 36C112 46 112 54 100 58C88 54 88 46 100 36Z', c('frosting', 'l', 14), outline('frosting')) +
          stroke('M50 124C72 134 128 134 150 124M62 96C80 104 120 104 138 96M78 70C90 76 110 76 122 70', c('frosting', 'd', 16), 1.4, 'stroke-opacity="0.5"') +
          sprinkles +
          stroke('M104 34C106 16 116 8 130 10', c('cherry', 'd', 20), 2.4) +
          circle(104, 40, 13, c('cherry'), outline('cherry')) +
          circle(99, 35, 4, '#FFFFFF', 'fill-opacity="0.6"'),
      }),
    );
  }

  // a string of bunting
  {
    const P0 = [14, 22] as const;
    const C = [210, 112] as const;
    const P1 = [406, 22] as const;
    const pt = (t: number): { x: number; y: number; deg: number } => {
      const x = (1 - t) * (1 - t) * P0[0] + 2 * (1 - t) * t * C[0] + t * t * P1[0];
      const y = (1 - t) * (1 - t) * P0[1] + 2 * (1 - t) * t * C[1] + t * t * P1[1];
      const dx = 2 * (1 - t) * (C[0] - P0[0]) + 2 * t * (P1[0] - C[0]);
      const dy = 2 * (1 - t) * (C[1] - P0[1]) + 2 * t * (P1[1] - C[1]);
      return { x, y, deg: (Math.atan2(dy, dx) * 180) / Math.PI };
    };
    const keys = ['flag-a', 'flag-b', 'flag-c'];
    let flags = '';
    for (let i = 0; i < 8; i++) {
      const p = pt(0.07 + (i * 0.86) / 7);
      const key = keys[i % 3]!;
      flags += at(p.x, p.y, path('M-24 0H24L0 58Z', c(key), outline(key, 1.2)) + stroke('M-16 8L0 40', c(key, 'l', 30), 1.6, 'stroke-opacity="0.5"'), p.deg);
    }
    out.push(
      art({
        id: 'party.bunting',
        name: 'Bunting',
        category: 'celebration',
        tags: ['bunting', 'flags', 'banner', 'party', 'garland', 'decoration'],
        w: 420,
        h: 150,
        slots: [['flag-a', 'First flag colour', '#E8A1B3'], ['flag-b', 'Second flag colour', '#F2C14E'], ['flag-c', 'Third flag colour', '#9DB7D5'], ['string', 'String', '#8E7F88']],
        markup: stroke(`M${P0[0]} ${P0[1]}Q${C[0]} ${C[1]} ${P1[0]} ${P1[1]}`, c('string'), 2) + flags + circle(P0[0], P0[1], 4, c('string')) + circle(P1[0], P1[1], 4, c('string')),
      }),
    );
  }

  // scattered confetti
  {
    const rnd = seeded('confetti');
    const keys = ['conf-a', 'conf-b', 'conf-c', 'conf-d'];
    const placed: [number, number][] = [];
    let m = '';
    for (let i = 0, tries = 0; placed.length < 38 && tries < 2000; tries++) {
      const x = 14 + rnd() * 232;
      const y = 14 + rnd() * 232;
      if (placed.some(([px, py]) => Math.hypot(px - x, py - y) < 30)) continue;
      placed.push([x, y]);
      const key = keys[i % keys.length]!;
      const deg = rnd() * 360;
      const kind = i % 4;
      if (kind === 0) m += at(x, y, rect(-6, -3, 12, 6, c(key), '', 1.2), deg);
      else if (kind === 1) m += circle(x, y, 3.6 + rnd() * 1.6, c(key));
      else if (kind === 2) m += at(x, y, stroke('M-9 0C-5 -7 -2 7 2 0S7 -6 9 0', c(key), 2.4), deg);
      else m += at(x, y, path('M0 -7L7 5H-7Z', c(key), 'stroke-linejoin="round"'), deg);
      i++;
    }
    out.push(
      art({
        id: 'party.confetti',
        name: 'Confetti',
        category: 'celebration',
        tags: ['confetti', 'party', 'sprinkle', 'celebrate', 'festive', 'scatter'],
        w: 260,
        h: 260,
        slots: [['conf-a', 'First colour', '#E8A1B3'], ['conf-b', 'Second colour', '#F2C14E'], ['conf-c', 'Third colour', '#9DB7D5'], ['conf-d', 'Fourth colour', '#B7C9A8']],
        markup: m,
      }),
    );
  }

  // pedestal birthday cake topped with berries and five glowing candles
  {
    const candleX = [82, 108, 134, 160, 186];
    const candleTop = [82, 74, 68, 74, 82];
    let candles = '';
    candleX.forEach((x, i) => {
      const top = candleTop[i]!;
      const h = 132 - top;
      candles +=
        circle(x, top - 14, 22, url('ccglow')) +
        rect(x - 3.5, top, 7, h, c('candle'), outline('candle', 1), 2) +
        stroke(`M${x - 3.5} ${top + 12}L${x + 3.5} ${top + 8}M${x - 3.5} ${top + 26}L${x + 3.5} ${top + 22}M${x - 3.5} ${top + 40}L${x + 3.5} ${top + 36}`, c('berry', 'l', 14), 2, 'stroke-opacity="0.85"') +
        path(`M${x} ${top - 26}C${x + 9} ${top - 15} ${x + 9} ${top - 4} ${x} ${top}C${x - 9} ${top - 4} ${x - 9} ${top - 15} ${x} ${top - 26}Z`, c('flame'), outline('flame', 0.9)) +
        path(`M${x} ${top - 16}C${x + 4} ${top - 10} ${x + 4} ${top - 4} ${x} ${top - 2}C${x - 4} ${top - 4} ${x - 4} ${top - 10} ${x} ${top - 16}Z`, c('flame', 'l', 45));
    });
    let pearls = '';
    for (let x = 62; x <= 206; x += 16) pearls += circle(x, 224, 4.2, c('frosting', 'l', 10), outline('frosting', 0.9));
    let berries = '';
    for (const bx of [66, 95, 121, 147, 173, 202]) {
      berries += circle(bx, 129, 8.5, c('berry'), outline('berry', 1)) + circle(bx - 2.6, 126.4, 2.5, '#FFFFFF', 'fill-opacity="0.65"');
    }
    out.push(
      art({
        id: 'party.cake-candles',
        name: 'Birthday cake with glowing candles',
        category: 'celebration',
        tags: ['cake', 'birthday', 'candles', 'glow', 'wish', 'celebrate', 'party', 'sticker'],
        w: 268,
        h: 288,
        slots: [['sponge', 'Cake', '#F3D4B0'], ['frosting', 'Frosting', '#FBE4EC'], ['berry', 'Berries', '#D6657D'], ['candle', 'Candles', '#C4D7ED'], ['flame', 'Candle glow', '#F7C95C'], ['stand', 'Cake stand', '#EADCD0']],
        markup:
          defs(`<radialGradient id="@@ccglow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="${c('flame', 'l', 30)}" stop-opacity="0.65"/><stop offset="0.55" stop-color="${c('flame')}" stop-opacity="0.22"/><stop offset="1" stop-color="${c('flame')}" stop-opacity="0"/></radialGradient>`) +
          groundShadow(134, 276, 86, 8) +
          // pedestal stand
          ellipse(134, 270, 56, 10, c('stand', 'd', 6), outline('stand')) +
          path('M118 242H150L144 268H124Z', c('stand'), outline('stand')) +
          ellipse(134, 236, 114, 14, c('stand', 'l', 6), outline('stand')) +
          ellipse(134, 233, 94, 8, c('stand', 'l', 18), 'fill-opacity="0.75"') +
          // sponge body with cream filling band
          rect(52, 134, 164, 94, c('sponge'), outline('sponge'), 12) +
          rect(53, 178, 162, 12, c('frosting'), 'fill-opacity="0.92"') +
          stroke('M54 184H214', c('berry', 'l', 22), 1.6, 'stroke-opacity="0.55"') +
          pearls +
          // frosted top glaze + drips
          frosted(52, 126, 164, [18, 48, 82, 116, 146], [26, 16, 30, 18, 24]) +
          berries +
          candles +
          at(44, 62, twinkle(10, 'flame')) +
          at(224, 58, twinkle(12, 'flame')) +
          at(134, 22, twinkle(9, 'flame')),
      }),
    );
  }

  // twinkling draped star garland banner
  {
    const P0 = [16, 30] as const;
    const C = [220, 126] as const;
    const P1 = [424, 30] as const;
    const pt = (t: number): { x: number; y: number } => ({
      x: (1 - t) * (1 - t) * P0[0] + 2 * (1 - t) * t * C[0] + t * t * P1[0],
      y: (1 - t) * (1 - t) * P0[1] + 2 * (1 - t) * t * C[1] + t * t * P1[1],
    });
    const keys = ['star-a', 'star-b', 'star-c'];
    let stars = '';
    for (let i = 0; i < 7; i++) {
      const t = 0.08 + (i * 0.84) / 6;
      const p = pt(t);
      const drop = i % 2 === 0 ? 32 : 44;
      const key = keys[i % 3]!;
      const deg = (i - 3) * 5;
      const outer = i % 2 === 0 ? 26 : 22;
      const inner = outer * 0.46;
      stars +=
        stroke(`M${p.x} ${p.y}V${p.y + drop}`, c('string'), 1.5, 'stroke-opacity="0.8"') +
        circle(p.x, p.y + drop, outer + 8, c(key, 'l', 26), 'fill-opacity="0.22"') +
        at(
          p.x,
          p.y + drop,
          path(starPath(outer, inner), c(key), outline(key, 1.2)) +
            path(starPath(outer * 0.52, inner * 0.52), c(key, 'l', 34), 'fill-opacity="0.55"'),
          deg,
        );
    }
    let sparks = '';
    for (let i = 0; i < 6; i++) {
      const p = pt(0.15 + (i * 0.7) / 5);
      const key = keys[(i + 1) % 3]!;
      sparks += at(p.x, p.y + 18, twinkle(8.5, key)) + circle(p.x, p.y, 3.2, c(key));
    }
    out.push(
      art({
        id: 'party.garland-stars',
        name: 'Twinkling star garland',
        category: 'celebration',
        tags: ['garland', 'stars', 'twinkle', 'banner', 'birthday', 'party', 'celebrate', 'sticker'],
        w: 440,
        h: 168,
        slots: [['star-a', 'Gold stars', '#F4C95D'], ['star-b', 'Blush stars', '#EFA8BA'], ['star-c', 'Lavender stars', '#C7B8E6'], ['string', 'Cord', '#9A8892']],
        markup:
          stroke(`M${P0[0]} ${P0[1]}Q220 96 ${P1[0]} ${P1[1]}`, c('string'), 1.3, 'stroke-dasharray="2 7" stroke-opacity="0.6"') +
          stroke(`M${P0[0]} ${P0[1]}Q${C[0]} ${C[1]} ${P1[0]} ${P1[1]}`, c('string'), 2.2) +
          circle(P0[0], P0[1], 4.5, c('string')) +
          circle(P1[0], P1[1], 4.5, c('string')) +
          sparks +
          stars,
      }),
    );
  }

  return out;
}
