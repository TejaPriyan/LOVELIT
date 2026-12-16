// The thirteen built-in templates: nine free and four premium birthday designs. They are written as code
// (using scripts/template-kit.ts) and built into content/templates/*.json by scripts/build-assets.ts.
//
// Rules every template follows, checked by tests/unit/templates.test.ts:
//   - it only uses free illustrations and free animation presets, so a premium template can be published
//     by anyone who bought the template pack, without also needing a flower or animation pack;
//   - its text is plain, specific copy the sender is expected to replace;
//   - its photo slots are empty, so nothing of anyone's is ever inside a template.

import { an, art, C, doc, finish, fx, gradient, page, pattern, photo, rule, shape, solid, text, texture, type TemplateDef } from './template-kit.ts';

const SCRIPT = 'chorus';
const SERIF = 'pagella';
const BODY = 'lora';
const TYPEWRITER = 'cursor';

const INK_SOFT = '#4A3A42';
const CREAM = '#FFF8F1';

// ---- free templates ------------------------------------------------------------------------------------

const birthdaySurprise: TemplateDef = {
  meta: {
    id: 'birthday-surprise',
    name: 'Birthday surprise',
    blurb: 'Bunting, balloons and a cake that pops up when the card opens.',
    mode: 'card',
    occasions: ['birthday', 'just-because'],
    tier: 'free',
    collection: null,
    tags: ['birthday', 'cake', 'balloons', 'confetti', 'cheerful'],
    palette: ['#F4DCE3', '#E9E0F4', '#F2C14E', '#8B4F63'],
  },
  size: { w: 1080, h: 1080 },
  build: (c) => {
    const bg = pattern('dots', '#F0CAD6', C.ivory, 1.3);
    const p1 = page(c, {
      name: 'Surprise',
      bg,
      hold: 2600,
      objects: [
        art(c, 'party.bunting', { cx: 540, cy: 130, w: 1120, anim: an('fade', 0) }),
        text(c, { y: 310, w: 960, text: 'Happy birthday', font: SCRIPT, size: 170, color: C.deepRose, role: 'title', anim: an('slide', 350, { direction: 'down' }) }),
        text(c, { y: 520, w: 760, text: 'to someone who makes ordinary days brighter', size: 40, italic: true, color: INK_SOFT, anim: an('fade', 1200) }),
        art(c, 'party.balloons', { cx: 150, cy: 770, w: 230, rot: -4, anim: an('float', 0) }),
        art(c, 'party.balloons', { cx: 935, cy: 790, w: 210, flip: true, rot: 4, anim: an('float', 400) }),
        art(c, 'party.cake', { cx: 540, cy: 810, w: 440, anim: an('zoom', 1600) }),
      ],
      fx: [fx(c, 'confetti', 3, 900)],
    });
    const p2 = page(c, {
      name: 'A few words',
      bg,
      hold: 3200,
      objects: [
        art(c, 'party.party-hat', { cx: 150, cy: 170, w: 200, rot: -16, anim: an('zoom', 200) }),
        art(c, 'party.confetti', { cx: 900, cy: 170, w: 300, rot: 12, anim: an('fade', 400) }),
        text(c, { y: 210, text: 'Dear friend,', font: SCRIPT, size: 112, color: C.deepRose, role: 'title', anim: an('fade', 300) }),
        text(c, { y: 400, w: 820, text: 'Another year, and I am still glad you are in mine. Thank you for every laugh, every late-night call and every ordinary day you made better. I hope this one is full of cake, good company and exactly the surprises you like.', size: 44, lh: 1.55, color: C.ink, anim: an('fade', 1000) }),
        text(c, { x: 480, y: 850, w: 480, align: 'right', text: 'With love,', size: 40, italic: true, color: INK_SOFT, anim: an('fade', 2000) }),
        text(c, { x: 400, y: 900, w: 560, align: 'right', text: 'Your name', font: SCRIPT, size: 96, color: C.deepRose, role: 'signature', anim: an('fade', 2300) }),
        art(c, 'party.cupcake', { cx: 150, cy: 900, w: 190, anim: an('zoom', 1800) }),
      ],
      fx: [fx(c, 'confetti', 2, 600)],
    });
    return doc(c, { title: 'Happy birthday', occasion: 'birthday', mode: 'card', format: 'square', pages: [p1, p2] });
  },
};

const bloomingGarden: TemplateDef = {
  meta: {
    id: 'blooming-garden',
    name: 'Blooming garden',
    blurb: 'A wreath of flowers, drifting petals and a butterfly, for saying thank you.',
    mode: 'card',
    occasions: ['mothers-day', 'thank-you', 'friendship', 'just-because'],
    tier: 'free',
    collection: null,
    tags: ['flowers', 'wreath', 'thank you', 'spring', 'petals', 'butterfly'],
    palette: ['#DDE8D6', '#F4DCE3', '#7C9A6D', '#8B4F63'],
  },
  size: { w: 1080, h: 1350 },
  build: (c) => {
    const bg = gradient('#EAF1E3', CREAM, 180);
    const p1 = page(c, {
      name: 'Cover',
      bg,
      hold: 2600,
      objects: [
        art(c, 'border.floral-wreath', { cx: 540, cy: 660, w: 1000, anim: an('zoom', 0, { duration: 1400 }) }),
        text(c, { y: 456, w: 440, text: 'With\nthanks', font: SCRIPT, size: 140, lh: 1.0, color: C.deepRose, role: 'title', anim: an('fade', 900) }),
        text(c, { y: 770, w: 380, text: 'for everything that grew because of you', size: 34, italic: true, lh: 1.4, color: INK_SOFT, anim: an('fade', 1700) }),
        art(c, 'wing.blue', { cx: 880, cy: 280, w: 190, rot: 14, anim: an('float', 0) }),
      ],
      fx: [fx(c, 'petals', 3, 600)],
    });
    const p2 = page(c, {
      name: 'A few words',
      bg,
      hold: 3400,
      border: { style: 'line', color: C.dustyRose, width: 3, inset: 44 },
      objects: [
        art(c, 'leaf.sprig', { cx: 900, cy: 200, w: 210, rot: 24, anim: an('fade', 0) }),
        art(c, 'flora.bouquet-tulips', { cx: 200, cy: 1040, w: 410, anim: an('slide', 300, { direction: 'up' }) }),
        text(c, { y: 190, text: 'Dear you,', font: SCRIPT, size: 130, color: C.deepRose, role: 'title', anim: an('fade', 500) }),
        text(c, { x: 390, y: 410, w: 600, align: 'left', text: 'You never ask for thanks, so I am saying it anyway. The way you notice the small things, the way you make room for everyone, the way you keep turning up. It has shaped more of my life than you know.', size: 40, lh: 1.55, anim: an('fade', 1200) }),
        text(c, { x: 390, y: 1090, w: 600, align: 'right', text: 'With love,', size: 40, italic: true, color: INK_SOFT, anim: an('fade', 2400) }),
        text(c, { x: 390, y: 1140, w: 600, align: 'right', text: 'Your name', font: SCRIPT, size: 100, color: C.deepRose, role: 'signature', anim: an('fade', 2700) }),
      ],
      fx: [fx(c, 'petals', 2, 1000)],
    });
    return doc(c, { title: 'With thanks', occasion: 'thank-you', mode: 'card', format: 'portrait', pages: [p1, p2] });
  },
};

const cozyStorybook: TemplateDef = {
  meta: {
    id: 'cozy-storybook',
    name: 'Cozy storybook',
    blurb: 'A four-page story with a cottage cover, your photos and a gentle ending.',
    mode: 'scrapbook',
    occasions: ['family-appreciation', 'friendship', 'get-well-soon', 'farewell', 'just-because'],
    tier: 'free',
    collection: null,
    tags: ['storybook', 'photos', 'scrapbook', 'cosy', 'family'],
    palette: ['#F3E6D4', '#8B4F63', '#CDA97F', '#DDE8D6'],
  },
  size: { w: 1080, h: 1350 },
  build: (c) => {
    const bg = texture('linen', '#F3E6D4', 0.6);
    const border = { style: 'double' as const, color: C.deepRose, width: 4, inset: 50 };
    const cover = page(c, {
      name: 'Cover',
      bg,
      border,
      caption: 'The cover',
      hold: 2400,
      objects: [
        art(c, 'art.house', { cx: 520, cy: 500, w: 540, anim: an('zoom', 200) }),
        art(c, 'char.bird', { cx: 800, cy: 300, w: 220, rot: 8, anim: an('float', 0) }),
        text(c, { y: 800, w: 800, text: 'Our little\nstory', font: SCRIPT, size: 130, lh: 1.0, color: C.deepRose, role: 'title', anim: an('fade', 900) }),
        text(c, { y: 1140, w: 700, text: 'a few pages, told with love', size: 38, italic: true, color: INK_SOFT, anim: an('fade', 1700) }),
      ],
      fx: [fx(c, 'lights', 2, 800)],
    });
    const first = page(c, {
      name: 'Where it began',
      bg,
      border,
      caption: 'Chapter one',
      hold: 2400,
      objects: [
        photo(c, { x: 210, y: 180, w: 660, h: 760, frame: 'polaroid', rot: -3, anim: an('photo-reveal', 200) }),
        art(c, 'paper.washi-stripe', { cx: 540, cy: 185, w: 330, rot: -6, colors: { tape: '#E8A1B3' }, anim: an('fade', 900) }),
        text(c, { y: 1010, w: 800, text: 'Where it all began', font: SCRIPT, size: 92, color: C.deepRose, rot: -2, role: 'caption', anim: an('fade', 1200) }),
        text(c, { y: 1140, w: 720, text: 'Add a few lines about this day, the way you would tell it to a friend.', size: 36, lh: 1.5, color: INK_SOFT, anim: an('fade', 1900) }),
      ],
    });
    const second = page(c, {
      name: 'Then and now',
      bg,
      border,
      caption: 'Chapter two',
      hold: 2400,
      objects: [
        photo(c, { x: 100, y: 190, w: 430, h: 540, frame: 'soft', rot: -2, anim: an('photo-reveal', 200) }),
        photo(c, { x: 560, y: 250, w: 420, h: 540, frame: 'arch', rot: 2, anim: an('photo-reveal', 700) }),
        art(c, 'paper.washi-stripe', { cx: 320, cy: 190, w: 260, rot: 8, colors: { tape: '#B7C9A8' }, anim: an('fade', 1100) }),
        text(c, { y: 850, w: 800, text: 'Then, and now', font: SERIF, size: 66, italic: true, color: C.deepRose, role: 'caption', anim: an('fade', 1300) }),
        text(c, { y: 960, w: 800, text: 'Some things changed a great deal. The best of them stayed exactly as they were.', size: 38, lh: 1.55, anim: an('fade', 1900) }),
      ],
    });
    const closing = page(c, {
      name: 'The end',
      bg,
      border,
      closing: true,
      hold: 3600,
      objects: [
        art(c, 'char.bear-hug', { cx: 540, cy: 520, w: 520, anim: an('zoom', 300) }),
        text(c, { y: 860, w: 800, text: 'Thank you for\nbeing in my story', font: SCRIPT, size: 112, lh: 1.05, color: C.deepRose, role: 'title', anim: an('fade', 1100) }),
        text(c, { y: 1150, w: 640, text: 'With love, always', size: 38, italic: true, color: INK_SOFT, anim: an('fade', 2000) }),
      ],
      fx: [fx(c, 'lights', 2, 1000)],
    });
    return doc(c, { title: 'Our little story', occasion: 'family-appreciation', mode: 'scrapbook', format: 'portrait', pages: [cover, first, second, closing], transition: 'page-turn' });
  },
};

const festivalLanterns: TemplateDef = {
  meta: {
    id: 'festival-lanterns',
    name: 'Festival lanterns',
    blurb: 'Paper lanterns glowing against a night sky, with warm lights strung overhead.',
    mode: 'card',
    occasions: ['congratulations', 'family-appreciation', 'long-distance-friendship', 'just-because'],
    tier: 'free',
    collection: null,
    tags: ['lanterns', 'festival', 'night', 'glow', 'celebration'],
    palette: ['#2B2230', '#E58E6F', '#F6D58A', '#C98799'],
  },
  size: { w: 1920, h: 1080 },
  build: (c) => {
    const bg = gradient('#2B2230', '#4B2F40', 180);
    const lanterns: [number, number, number][] = [
      [200, 30, 200],
      [520, 100, 250],
      [960, 0, 310],
      [1400, 90, 240],
      [1730, 30, 190],
    ];
    const hung = lanterns.map(([cx, top, w], i) => art(c, 'light.lantern', { cx, cy: top + (w * 310) / 190 / 2, w, anim: an('float', i * 300) }));
    const p1 = page(c, {
      name: 'Lanterns',
      bg,
      hold: 2600,
      objects: [
        art(c, 'light.glow-gold', { cx: 960, cy: 520, w: 1400, opacity: 0.5, anim: an('fade', 0, { duration: 1600 }) }),
        art(c, 'light.string-lights', { cx: 480, cy: 150, w: 960, opacity: 0.9, anim: an('fade', 300) }),
        art(c, 'light.string-lights', { cx: 1440, cy: 150, w: 960, flip: true, opacity: 0.9, anim: an('fade', 500) }),
        ...hung,
        text(c, { y: 640, w: 1500, text: 'Wishing you light', font: SCRIPT, size: 170, color: C.gold, role: 'title', anim: an('fade', 1100, { duration: 1400 }) }),
        text(c, { y: 870, w: 1100, text: 'and every good thing that follows', size: 52, italic: true, color: CREAM, anim: an('fade', 2000) }),
      ],
      fx: [fx(c, 'lights', 4, 600, C.gold)],
    });
    const p2 = page(c, {
      name: 'A few words',
      bg,
      hold: 3600,
      objects: [
        art(c, 'light.glow-gold', { cx: 500, cy: 540, w: 1100, opacity: 0.45 }),
        art(c, 'light.lantern', { cx: 480, cy: 520, w: 420, anim: an('float', 0) }),
        text(c, { x: 940, y: 220, w: 860, align: 'left', text: 'Dear friend,', font: SCRIPT, size: 130, color: C.gold, role: 'title', anim: an('fade', 400) }),
        text(c, { x: 940, y: 420, w: 860, align: 'left', text: 'Whatever the season brings, I hope it finds you warm, well and surrounded by people who are glad you exist. I am one of them, and I am cheering for you.', size: 46, lh: 1.6, color: CREAM, anim: an('fade', 1200) }),
        text(c, { x: 940, y: 840, w: 860, align: 'left', text: 'Your name', font: SCRIPT, size: 100, color: C.gold, role: 'signature', anim: an('fade', 2600) }),
      ],
      fx: [fx(c, 'lights', 3, 800, C.gold)],
    });
    return doc(c, { title: 'Wishing you light', occasion: 'congratulations', mode: 'card', format: 'landscape', pages: [p1, p2] });
  },
};

const memoryLane: TemplateDef = {
  meta: {
    id: 'memory-lane',
    name: 'Memory lane',
    blurb: 'Instant-photo prints taped to kraft paper, with handwritten captions.',
    mode: 'scrapbook',
    occasions: ['friendship', 'anniversary', 'farewell', 'long-distance-friendship'],
    tier: 'free',
    collection: null,
    tags: ['photos', 'polaroid', 'kraft', 'scrapbook', 'memories'],
    palette: ['#E8D6BD', '#FFFDF8', '#C98799', '#B7C9A8'],
  },
  size: { w: 1080, h: 1350 },
  build: (c) => {
    const bg = texture('kraft', '#E8D6BD', 0.7);
    const cover = page(c, {
      name: 'Cover',
      bg,
      caption: 'Memory lane',
      hold: 2400,
      objects: [
        art(c, 'paper.torn-note', { cx: 540, cy: 440, w: 560, rot: -2, anim: an('slide', 100, { direction: 'down' }) }),
        art(c, 'paper.washi-stripe', { cx: 540, cy: 160, w: 300, rot: -4, anim: an('fade', 700) }),
        text(c, { y: 360, w: 460, text: 'Memory\nlane', font: SERIF, size: 112, lh: 1.0, color: C.ink, role: 'title', rot: -2, anim: an('fade', 900) }),
        text(c, { y: 610, w: 440, text: 'a few of our favourite days', size: 36, italic: true, color: INK_SOFT, rot: -2, anim: an('fade', 1600) }),
        photo(c, { x: 80, y: 880, w: 300, h: 360, frame: 'polaroid', rot: -6, anim: an('zoom', 1900) }),
        photo(c, { x: 390, y: 920, w: 300, h: 360, frame: 'polaroid', rot: 3, anim: an('zoom', 2200) }),
        photo(c, { x: 700, y: 870, w: 300, h: 360, frame: 'polaroid', rot: -2, anim: an('zoom', 2500) }),
      ],
    });
    const big = page(c, {
      name: 'The big one',
      bg,
      caption: 'The one I keep coming back to',
      hold: 2400,
      objects: [
        photo(c, { x: 170, y: 170, w: 740, h: 860, frame: 'polaroid', rot: 2, anim: an('photo-reveal', 200) }),
        art(c, 'paper.washi-stripe', { cx: 250, cy: 190, w: 260, rot: -38, colors: { tape: '#B7C9A8' }, anim: an('fade', 900) }),
        art(c, 'paper.washi-stripe', { cx: 830, cy: 190, w: 260, rot: 38, anim: an('fade', 1100) }),
        text(c, { y: 1085, w: 940, text: 'The one I keep coming back to', font: SCRIPT, size: 74, color: C.deepRose, rot: -2, role: 'caption', anim: an('fade', 1300) }),
        text(c, { y: 1230, w: 700, text: 'Write what happened just outside the frame.', size: 34, italic: true, color: INK_SOFT, anim: an('fade', 2000) }),
      ],
    });
    const grid = page(c, {
      name: 'More of us',
      bg,
      caption: 'More of us',
      hold: 2400,
      objects: [
        photo(c, { x: 70, y: 180, w: 520, h: 640, frame: 'polaroid', rot: -2, anim: an('photo-reveal', 200) }),
        photo(c, { x: 630, y: 170, w: 380, h: 330, frame: 'tape', rot: 3, anim: an('photo-reveal', 600) }),
        photo(c, { x: 640, y: 520, w: 380, h: 330, frame: 'tape', rot: -3, anim: an('photo-reveal', 1000) }),
        art(c, 'paper.sticky-note', { cx: 270, cy: 1050, w: 330, rot: -5, anim: an('zoom', 1400) }),
        text(c, { x: 130, y: 975, w: 280, rot: -5, text: 'Never\nforget this\nday', font: SCRIPT, size: 64, lh: 1.05, color: C.deepRose, role: 'caption', anim: an('fade', 1800) }),
        art(c, 'paper.washi-dots', { cx: 780, cy: 1020, w: 360, rot: 4, anim: an('fade', 1600) }),
        text(c, { x: 600, y: 1080, w: 400, text: 'Add a caption for each of these.', size: 34, italic: true, color: INK_SOFT, anim: an('fade', 2000) }),
      ],
    });
    const closing = page(c, {
      name: 'Until next time',
      bg,
      closing: true,
      hold: 3600,
      objects: [
        art(c, 'paper.lined-card', { cx: 540, cy: 500, w: 820, rot: -2, anim: an('slide', 200, { direction: 'up' }) }),
        text(c, { y: 380, w: 640, text: 'To many more days like these', font: SCRIPT, size: 100, lh: 1.05, color: C.deepRose, rot: -2, role: 'title', anim: an('fade', 1000) }),
        art(c, 'flora.daisy', { cx: 200, cy: 960, w: 240, rot: -12, anim: an('bloom', 1500) }),
        art(c, 'flora.daisy', { cx: 540, cy: 1060, w: 190, rot: 10, anim: an('bloom', 1800) }),
        art(c, 'art.camera', { cx: 860, cy: 1000, w: 300, rot: 8, anim: an('zoom', 2100) }),
      ],
    });
    return doc(c, { title: 'Memory lane', occasion: 'friendship', mode: 'scrapbook', format: 'portrait', pages: [cover, big, grid, closing] });
  },
};

const midnightConstellation: TemplateDef = {
  meta: {
    id: 'midnight-constellation',
    name: 'Midnight constellation',
    blurb: 'A deep blue letter under a crescent moon, for someone who shares your sky.',
    mode: 'letter',
    occasions: ['love-letter', 'anniversary', 'long-distance-friendship', 'apology'],
    tier: 'free',
    collection: null,
    tags: ['night', 'stars', 'moon', 'love letter', 'long distance'],
    palette: ['#1E2547', '#3A2F5B', '#F6D58A', '#FFF8F1'],
  },
  size: { w: 1080, h: 1350 },
  build: (c) => {
    const bg = gradient('#1E2547', '#3A2F5B', 180);
    const p1 = page(c, {
      name: 'The letter',
      bg,
      hold: 3800,
      objects: [
        art(c, 'light.stars', { cx: 250, cy: 220, w: 430, anim: an('fade', 300, { duration: 1400 }) }),
        art(c, 'light.moon', { cx: 850, cy: 260, w: 300, anim: an('float', 0) }),
        art(c, 'light.sparkle', { cx: 560, cy: 150, w: 90, anim: an('zoom', 1200) }),
        text(c, { y: 490, w: 920, text: 'Under the same sky', font: SCRIPT, size: 128, color: C.gold, role: 'title', anim: an('fade', 900, { duration: 1400 }) }),
        text(c, { y: 700, w: 780, text: 'Wherever you are tonight, look up. The same moon that is in my window is in yours. I think of you every time it appears.', size: 44, lh: 1.6, color: CREAM, anim: an('fade', 1900) }),
        text(c, { x: 300, y: 1080, w: 480, align: 'right', text: 'Always,', size: 40, italic: true, color: '#D9D2E8', anim: an('fade', 3000) }),
        text(c, { x: 240, y: 1130, w: 540, align: 'right', text: 'Your name', font: SCRIPT, size: 100, color: C.gold, role: 'signature', anim: an('fade', 3300) }),
      ],
      fx: [fx(c, 'lights', 4, 500, C.gold)],
    });
    return doc(c, {
      title: 'Under the same sky',
      occasion: 'long-distance-friendship',
      mode: 'letter',
      format: 'portrait',
      pages: [p1],
      letter: { envelope: 'env.ivory', colors: { paper: '#2A3358', lining: '#3B4670', dots: '#566190' }, seal: 'wax', sealColor: '#C98799', label: 'For you' },
    });
  },
};

const minimalBotanical: TemplateDef = {
  meta: {
    id: 'minimal-botanical',
    name: 'Minimal botanical',
    blurb: 'Quiet and spacious: two sprigs, a thin frame and room for your words.',
    mode: 'card',
    occasions: ['thank-you', 'apology', 'get-well-soon', 'just-because', 'congratulations'],
    tier: 'free',
    collection: null,
    tags: ['minimal', 'botanical', 'elegant', 'simple', 'leaves'],
    palette: ['#FFF8F1', '#DDE8D6', '#C98799', '#30262C'],
  },
  size: { w: 1080, h: 1350 },
  build: (c) => {
    const p1 = page(c, {
      name: 'Card',
      bg: solid(C.ivory),
      border: { style: 'line', color: C.dustyRose, width: 2, inset: 56 },
      hold: 3600,
      objects: [
        art(c, 'leaf.eucalyptus', { cx: 190, cy: 250, w: 300, rot: -28, anim: an('fade', 0, { duration: 1400 }) }),
        art(c, 'leaf.olive', { cx: 905, cy: 1150, w: 300, rot: 152, anim: an('fade', 300, { duration: 1400 }) }),
        text(c, { y: 470, w: 860, text: 'Thank you', font: SERIF, size: 150, color: C.ink, role: 'title', anim: an('fade', 800, { duration: 1300 }) }),
        rule(c, 540, 690, 120, C.dustyRose, 3, { anim: an('photo-reveal', 1500) }),
        text(c, { y: 750, w: 700, text: 'For the quiet kindnesses, the ones nobody asked for and almost nobody noticed. I noticed. It meant more than I can say.', size: 40, lh: 1.6, color: INK_SOFT, anim: an('fade', 1800) }),
        text(c, { y: 1010, w: 700, text: 'Your name', font: SCRIPT, size: 96, color: C.deepRose, role: 'signature', anim: an('fade', 2700) }),
      ],
    });
    return doc(c, { title: 'Thank you', occasion: 'thank-you', mode: 'card', format: 'portrait', pages: [p1] });
  },
};

const pressedFlowerScrapbook: TemplateDef = {
  meta: {
    id: 'pressed-flower-scrapbook',
    name: 'Pressed flower scrapbook',
    blurb: 'Dried-flower pages on handmade paper, with a taped photo on each.',
    mode: 'scrapbook',
    occasions: ['friendship', 'mothers-day', 'anniversary', 'family-appreciation'],
    tier: 'free',
    collection: null,
    tags: ['flowers', 'pressed', 'scrapbook', 'photos', 'handmade'],
    palette: ['#EFE3D3', '#E8A1B3', '#7C9A6D', '#B9A4D6'],
  },
  size: { w: 1080, h: 1350 },
  build: (c) => {
    const bg = texture('handmade', '#EFE3D3', 0.8);
    const first = page(c, {
      name: 'Pressed between pages',
      bg,
      caption: 'Pressed between the pages',
      hold: 2400,
      objects: [
        photo(c, { x: 250, y: 250, w: 580, h: 700, frame: 'tape', rot: -2, anim: an('photo-reveal', 200) }),
        art(c, 'flora.cosmos', { cx: 160, cy: 290, w: 270, rot: -15, anim: an('bloom', 900) }),
        art(c, 'flora.lavender', { cx: 920, cy: 400, w: 220, rot: 14, anim: an('bloom', 1200) }),
        art(c, 'flora.forget-me-not', { cx: 170, cy: 900, w: 230, rot: 8, anim: an('bloom', 1500) }),
        art(c, 'flora.daisy', { cx: 930, cy: 930, w: 250, rot: -8, anim: an('bloom', 1800) }),
        text(c, { y: 1030, w: 940, text: 'Pressed between the pages', font: SCRIPT, size: 86, color: C.deepRose, role: 'caption', anim: an('fade', 2100) }),
        text(c, { y: 1180, w: 700, text: 'Say what this picture reminds you of.', size: 36, italic: true, color: INK_SOFT, anim: an('fade', 2800) }),
      ],
    });
    const second = page(c, {
      name: 'Two seasons',
      bg,
      caption: 'Two seasons',
      hold: 2400,
      objects: [
        photo(c, { x: 90, y: 200, w: 430, h: 560, frame: 'soft', rot: -2, anim: an('photo-reveal', 200) }),
        photo(c, { x: 560, y: 300, w: 430, h: 560, frame: 'soft', rot: 2, anim: an('photo-reveal', 700) }),
        art(c, 'flora.poppy', { cx: 540, cy: 220, w: 240, rot: 6, anim: an('bloom', 1200) }),
        art(c, 'leaf.fern', { cx: 110, cy: 1190, w: 280, rot: 40, anim: an('fade', 1500) }),
        art(c, 'flora.lily', { cx: 950, cy: 1170, w: 240, rot: -10, anim: an('bloom', 1700) }),
        text(c, { y: 950, w: 700, text: 'Each one is a little different. Each one is yours.', font: SERIF, size: 54, italic: true, lh: 1.3, color: C.deepRose, anim: an('fade', 2000) }),
      ],
    });
    const closing = page(c, {
      name: 'Kept',
      bg,
      closing: true,
      hold: 3600,
      objects: [
        art(c, 'flora.sunflower', { cx: 540, cy: 430, w: 430, rot: -6, anim: an('bloom', 300) }),
        text(c, { y: 740, w: 800, text: 'Kept, always', font: SCRIPT, size: 150, color: C.deepRose, role: 'title', anim: an('fade', 1200) }),
        text(c, { y: 960, w: 720, text: 'Some things you press between the pages so they last. This is one of them.', size: 42, lh: 1.55, color: INK_SOFT, anim: an('fade', 2000) }),
        text(c, { y: 1180, w: 700, text: 'Your name', font: SCRIPT, size: 96, color: C.deepRose, role: 'signature', anim: an('fade', 2900) }),
      ],
      fx: [fx(c, 'petals', 2, 1200)],
    });
    return doc(c, { title: 'Pressed flowers', occasion: 'friendship', mode: 'scrapbook', format: 'portrait', pages: [first, second, closing] });
  },
};

const vintageLoveLetter: TemplateDef = {
  meta: {
    id: 'vintage-love-letter',
    name: 'Vintage love letter',
    blurb: 'Typewriter text on aged paper, with a postmark, a stamp and a wax seal.',
    mode: 'letter',
    occasions: ['love-letter', 'anniversary', 'apology', 'farewell'],
    tier: 'free',
    collection: null,
    tags: ['vintage', 'typewriter', 'wax seal', 'postage', 'love letter'],
    palette: ['#E6D3B8', '#8B4F63', '#A8445C', '#4A3A42'],
  },
  size: { w: 1080, h: 1350 },
  build: (c) => {
    const p1 = page(c, {
      name: 'The letter',
      bg: texture('old-letter', '#E6D3B8', 0.85),
      border: { style: 'double', color: C.deepRose, width: 3, inset: 54 },
      hold: 3800,
      objects: [
        art(c, 'stamp.postmark', { cx: 690, cy: 240, w: 340, rot: -8, opacity: 0.8, anim: an('fade', 900) }),
        art(c, 'stamp.postage-heart', { cx: 880, cy: 200, w: 200, rot: 6, anim: an('zoom', 600) }),
        text(c, { x: 120, y: 340, w: 760, align: 'left', text: 'My dearest,', font: SCRIPT, size: 134, color: C.deepRose, role: 'title', anim: an('fade', 500) }),
        text(c, { x: 130, y: 560, w: 820, align: 'left', text: 'I have been trying to find the right way to say this, and every draft sounds smaller than what I mean. So I will keep it simple. You are the best part of my days, and I wanted you to have it in writing.', font: TYPEWRITER, size: 37, lh: 1.7, color: INK_SOFT, anim: an('typewriter', 1000, { textLength: 215 }) }),
        text(c, { x: 130, y: 1000, w: 800, align: 'left', text: 'Yours,', font: TYPEWRITER, size: 38, color: INK_SOFT, anim: an('fade', 5200) }),
        text(c, { x: 130, y: 1040, w: 800, align: 'left', text: 'Your name', font: SCRIPT, size: 110, color: C.deepRose, role: 'signature', anim: an('fade', 5500) }),
        art(c, 'stamp.wax-rose', { cx: 880, cy: 1130, w: 200, rot: 8, anim: an('zoom', 5800) }),
      ],
    });
    return doc(c, {
      title: 'My dearest',
      occasion: 'love-letter',
      mode: 'letter',
      format: 'portrait',
      pages: [p1],
      letter: { envelope: 'env.kraft', colors: {}, seal: 'wax', sealColor: '#A8445C', label: 'My dearest' },
    });
  },
};

// ---- premium birthday templates ----------------------------------------------------------------------------

const confettiPopBirthday: TemplateDef = {
  meta: {
    id: 'confetti-pop-birthday',
    name: 'Confetti pop',
    blurb: 'A tall, bright story with confetti, balloons and a party hat that pops in.',
    mode: 'card',
    occasions: ['birthday'],
    tier: 'premium',
    collection: 'birthday-premium',
    tags: ['birthday', 'confetti', 'story', 'bright', 'party'],
    palette: ['#FFE3EA', '#E9E0F4', '#F2C14E', '#8B4F63'],
  },
  size: { w: 1080, h: 1920 },
  build: (c) => {
    const bg = gradient('#FFE3EA', '#E9E0F4', 170);
    const p1 = page(c, {
      name: 'Pop',
      bg,
      hold: 3000,
      objects: [
        art(c, 'party.bunting', { cx: 540, cy: 190, w: 1200, anim: an('fade', 0) }),
        art(c, 'party.party-hat', { cx: 870, cy: 500, w: 300, rot: 14, anim: an('zoom', 700, { ease: 'spring' }) }),
        text(c, { y: 590, w: 980, text: 'Happy\nbirthday', font: SCRIPT, size: 230, lh: 0.98, color: C.deepRose, role: 'title', anim: an('slide', 400, { direction: 'down' }) }),
        text(c, { y: 1110, w: 760, text: 'Today is all yours', size: 56, italic: true, color: INK_SOFT, anim: an('fade', 1500) }),
        art(c, 'party.balloons', { cx: 210, cy: 1450, w: 380, rot: -5, anim: an('float', 0) }),
        art(c, 'party.balloons', { cx: 880, cy: 1480, w: 340, flip: true, rot: 5, anim: an('float', 500) }),
        art(c, 'party.cupcake', { cx: 540, cy: 1480, w: 300, anim: an('zoom', 1900, { ease: 'spring' }) }),
        art(c, 'party.gift-box', { cx: 540, cy: 1760, w: 250, anim: an('zoom', 2300, { ease: 'spring' }) }),
      ],
      fx: [fx(c, 'confetti', 5, 400)],
    });
    const p2 = page(c, {
      name: 'A few words',
      bg,
      hold: 3600,
      objects: [
        art(c, 'party.confetti', { cx: 540, cy: 330, w: 920, opacity: 0.9, anim: an('fade', 100) }),
        text(c, { y: 560, text: 'Dear friend,', font: SCRIPT, size: 140, color: C.deepRose, role: 'title', anim: an('fade', 400) }),
        text(c, { y: 790, w: 880, text: 'You turn ordinary days into small celebrations without even trying. So today it is my turn. I hope the cake is enormous, the company is loud and somebody remembers to take a photo.', size: 52, lh: 1.55, anim: an('typewriter', 1200, { textLength: 190 }) }),
        text(c, { x: 340, y: 1440, w: 640, align: 'right', text: 'Your name', font: SCRIPT, size: 112, color: C.deepRose, role: 'signature', anim: an('fade', 5600) }),
        art(c, 'party.cupcake', { cx: 180, cy: 1620, w: 240, anim: an('zoom', 5000) }),
      ],
      fx: [fx(c, 'confetti', 3, 600)],
    });
    return doc(c, { title: 'Happy birthday', occasion: 'birthday', mode: 'card', format: 'story', pages: [p1, p2] });
  },
};

const gardenPartyBirthday: TemplateDef = {
  meta: {
    id: 'garden-party-birthday',
    name: 'Garden party',
    blurb: 'Tea cups, tulips and a cake on a lawn, with butterflies drifting by.',
    mode: 'card',
    occasions: ['birthday'],
    tier: 'premium',
    collection: 'birthday-premium',
    tags: ['birthday', 'garden', 'tea party', 'flowers', 'butterflies'],
    palette: ['#E9F0E2', '#F9E8EC', '#7C9A6D', '#C98799'],
  },
  size: { w: 1080, h: 1350 },
  build: (c) => {
    const bg = gradient('#E9F0E2', '#F9E8EC', 180);
    const p1 = page(c, {
      name: 'Invitation',
      bg,
      hold: 3000,
      objects: [
        art(c, 'party.bunting', { cx: 540, cy: 130, w: 1040, anim: an('fade', 0) }),
        art(c, 'flora.rose-posy', { cx: 110, cy: 780, w: 210, rot: -6, anim: an('bloom', 800) }),
        art(c, 'flora.bouquet-tulips', { cx: 975, cy: 800, w: 210, rot: 6, anim: an('bloom', 1100) }),
        text(c, { y: 380, w: 700, text: 'Happy\nbirthday', font: SCRIPT, size: 170, lh: 0.98, color: C.deepRose, role: 'title', anim: an('fade', 600, { duration: 1300 }) }),
        text(c, { y: 790, w: 660, text: 'a garden party in your honour', size: 40, italic: true, color: INK_SOFT, anim: an('fade', 1700) }),
        art(c, 'art.tea-cup', { cx: 290, cy: 1060, w: 400, anim: an('zoom', 2000) }),
        art(c, 'party.cake', { cx: 790, cy: 1040, w: 420, anim: an('zoom', 2400) }),
        art(c, 'wing.monarch', { cx: 900, cy: 330, w: 170, rot: 14, anim: an('float', 0) }),
      ],
      fx: [fx(c, 'butterflies', 2, 900), fx(c, 'petals', 2, 1200)],
    });
    const p2 = page(c, {
      name: 'A few words',
      bg,
      border: { style: 'line', color: C.dustyRose, width: 3, inset: 44 },
      hold: 3600,
      objects: [
        art(c, 'border.floral-corner', { cx: 150, cy: 150, w: 300, anim: an('fade', 0) }),
        art(c, 'border.floral-corner', { cx: 930, cy: 1200, w: 300, rot: 180, anim: an('fade', 200) }),
        text(c, { y: 270, text: 'Dear you,', font: SCRIPT, size: 130, color: C.deepRose, role: 'title', anim: an('fade', 500) }),
        text(c, { y: 470, w: 780, text: 'There is a seat saved for you at the long table, a pot of tea going cold because we are talking too much, and a cake with far too many candles. Happy birthday. I am so glad you were born.', size: 42, lh: 1.6, anim: an('fade', 1200) }),
        text(c, { x: 340, y: 1030, w: 600, align: 'right', text: 'Your name', font: SCRIPT, size: 104, color: C.deepRose, role: 'signature', anim: an('fade', 2700) }),
        art(c, 'wing.white', { cx: 200, cy: 1020, w: 200, rot: -12, anim: an('float', 0) }),
      ],
      fx: [fx(c, 'butterflies', 2, 800)],
    });
    return doc(c, { title: 'Happy birthday', occasion: 'birthday', mode: 'card', format: 'portrait', pages: [p1, p2] });
  },
};

const goldenHourBirthday: TemplateDef = {
  meta: {
    id: 'golden-hour-birthday',
    name: 'Golden hour',
    blurb: 'A wide, sunset-lit scene: a glowing cake, rays of light and warm sparkles.',
    mode: 'card',
    occasions: ['birthday'],
    tier: 'premium',
    collection: 'birthday-premium',
    tags: ['birthday', 'sunset', 'golden', 'warm', 'landscape'],
    palette: ['#FFE2BF', '#F7B7A3', '#F6D58A', '#8B4F63'],
  },
  size: { w: 1920, h: 1080 },
  build: (c) => {
    const bg = gradient('#FFE6C8', '#F6B3A0', 180);
    const p1 = page(c, {
      name: 'Golden hour',
      bg,
      hold: 3000,
      objects: [
        art(c, 'light.sun-rays', { cx: 1380, cy: 540, w: 1300, opacity: 0.75, anim: an('sway', 0) }),
        art(c, 'light.glow-gold', { cx: 1380, cy: 540, w: 1000, opacity: 0.7, anim: an('fade', 0, { duration: 1600 }) }),
        art(c, 'party.cake', { cx: 1380, cy: 600, w: 560, anim: an('zoom', 1500, { ease: 'spring' }) }),
        text(c, { x: 100, y: 250, w: 900, align: 'left', text: 'Happy\nbirthday', font: SCRIPT, size: 230, lh: 0.98, color: C.deepRose, role: 'title', anim: an('slide', 400, { direction: 'right' }) }),
        text(c, { x: 110, y: 790, w: 800, align: 'left', text: 'may this year be warm and golden', size: 52, italic: true, color: INK_SOFT, anim: an('fade', 1400) }),
        art(c, 'party.gift-box', { cx: 1790, cy: 900, w: 240, rot: 6, anim: an('zoom', 2200) }),
        art(c, 'party.cupcake', { cx: 960, cy: 900, w: 200, rot: -6, anim: an('zoom', 2500) }),
      ],
      fx: [fx(c, 'lights', 3, 600, C.gold)],
    });
    const p2 = page(c, {
      name: 'A few words',
      bg,
      hold: 3600,
      objects: [
        art(c, 'art.sun', { cx: 1560, cy: 460, w: 560, anim: an('sway', 0) }),
        art(c, 'party.champagne', { cx: 1560, cy: 760, w: 300, anim: an('zoom', 1400) }),
        text(c, { x: 120, y: 210, w: 1000, align: 'left', text: 'Dear friend,', font: SCRIPT, size: 140, color: C.deepRose, role: 'title', anim: an('fade', 400) }),
        text(c, { x: 130, y: 430, w: 1000, align: 'left', text: 'Some people make every room feel like the last hour of sunlight: warm, slow and a little golden. You are one of them. Happy birthday, and thank you for the light.', size: 50, lh: 1.55, anim: an('fade', 1200) }),
        text(c, { x: 130, y: 870, w: 900, align: 'left', text: 'Your name', font: SCRIPT, size: 110, color: C.deepRose, role: 'signature', anim: an('fade', 2700) }),
      ],
      fx: [fx(c, 'lights', 3, 800, C.gold)],
    });
    return doc(c, { title: 'Happy birthday', occasion: 'birthday', mode: 'card', format: 'landscape', pages: [p1, p2] });
  },
};

const starlitBirthday: TemplateDef = {
  meta: {
    id: 'starlit-birthday',
    name: 'Starlit',
    blurb: 'A night-sky birthday: moon, fairy lights and a cake glowing with candles.',
    mode: 'card',
    occasions: ['birthday'],
    tier: 'premium',
    collection: 'birthday-premium',
    tags: ['birthday', 'night', 'stars', 'moon', 'candles', 'fairy lights'],
    palette: ['#1F2347', '#3C2E59', '#F6D58A', '#FFF8F1'],
  },
  size: { w: 1080, h: 1350 },
  build: (c) => {
    const bg = gradient('#1F2347', '#3C2E59', 180);
    const p1 = page(c, {
      name: 'Make a wish',
      bg,
      hold: 3000,
      objects: [
        art(c, 'light.string-lights', { cx: 540, cy: 160, w: 1040, anim: an('fade', 0) }),
        art(c, 'light.moon', { cx: 860, cy: 430, w: 280, anim: an('float', 0) }),
        art(c, 'light.stars', { cx: 230, cy: 460, w: 360, anim: an('fade', 500, { duration: 1400 }) }),
        text(c, { y: 590, w: 900, text: 'Make a wish', font: SCRIPT, size: 170, color: C.gold, role: 'title', anim: an('fade', 900, { duration: 1400 }) }),
        text(c, { y: 790, w: 700, text: 'then blow out the candles', size: 48, italic: true, color: CREAM, anim: an('fade', 1800) }),
        art(c, 'light.glow-gold', { cx: 540, cy: 1060, w: 900, opacity: 0.45, anim: an('fade', 1200, { duration: 1600 }) }),
        art(c, 'party.cake', { cx: 540, cy: 1070, w: 500, anim: an('zoom', 2200, { ease: 'spring' }) }),
      ],
      fx: [fx(c, 'lights', 5, 400, C.gold)],
    });
    const p2 = page(c, {
      name: 'A few words',
      bg,
      hold: 3600,
      objects: [
        art(c, 'light.stars', { cx: 300, cy: 200, w: 420, anim: an('fade', 100, { duration: 1400 }) }),
        art(c, 'light.lantern', { cx: 910, cy: 330, w: 190, anim: an('float', 0) }),
        text(c, { y: 440, text: 'Dear friend,', font: SCRIPT, size: 136, color: C.gold, role: 'title', anim: an('fade', 500) }),
        text(c, { y: 660, w: 780, text: 'I hope tonight has a little magic in it: good company, a long table, a sky full of stars you did not have to wait for. Happy birthday. The world is brighter with you in it.', size: 44, lh: 1.6, color: CREAM, anim: an('fade', 1200) }),
        text(c, { x: 340, y: 1130, w: 600, align: 'right', text: 'Your name', font: SCRIPT, size: 104, color: C.gold, role: 'signature', anim: an('fade', 2700) }),
        shape(c, { x: 130, y: 1010, w: 90, h: 3, fill: C.gold, opacity: 0.7, name: 'Divider', anim: an('photo-reveal', 2400) }),
      ],
      fx: [fx(c, 'lights', 4, 600, C.gold)],
    });
    return doc(c, { title: 'Make a wish', occasion: 'birthday', mode: 'card', format: 'portrait', pages: [p1, p2] });
  },
};

const goldenAnniversary: TemplateDef = {
  meta: {
    id: 'golden-anniversary',
    name: 'Golden anniversary',
    blurb: 'A three-page keepsake with a laurel wreath, twin memory photos and a quiet toast.',
    mode: 'scrapbook',
    occasions: ['anniversary', 'love-letter'],
    tier: 'free',
    collection: null,
    tags: ['anniversary', 'gold', 'wreath', 'scrapbook', 'couple', 'photos'],
    palette: ['#FFF8F1', '#F4DCE3', '#C98799', '#D9B25F'],
  },
  size: { w: 1080, h: 1350 },
  build: (c) => {
    const bg = gradient('#FFFDF8', '#F6EAE0', 165);
    const p1 = page(c, {
      name: 'Cover',
      bg,
      border: { style: 'double', color: '#D9B25F', width: 3, inset: 46 },
      hold: 2600,
      objects: [
        art(c, 'border.laurel-wreath', { cx: 540, cy: 590, w: 920, anim: an('zoom', 0, { duration: 1400 }) }),
        art(c, 'art.heart-pair', { cx: 540, cy: 365, w: 155, anim: an('bloom', 500) }),
        text(c, { y: 480, w: 520, text: 'Happy\nanniversary', font: SCRIPT, size: 104, lh: 1.04, color: C.deepRose, role: 'title', anim: an('fade', 850) }),
        text(c, { y: 1055, w: 600, text: 'Another year side by side', size: 38, italic: true, color: INK_SOFT, anim: an('fade', 1500) }),
        art(c, 'flora.rose-blush', { cx: 195, cy: 1135, w: 220, rot: -16, anim: an('bloom', 1100) }),
        art(c, 'flora.rose-cream', { cx: 885, cy: 1135, w: 220, flip: true, rot: 14, anim: an('bloom', 1300) }),
      ],
      fx: [fx(c, 'petals', 2, 700), fx(c, 'lights', 2, 900, C.gold)],
    });
    const p2 = page(c, {
      name: 'Our memories',
      bg,
      caption: 'Two moments I still love returning to.',
      hold: 3000,
      objects: [
        art(c, 'leaf.olive', { cx: 150, cy: 180, w: 220, rot: -20, anim: an('fade', 0) }),
        art(c, 'leaf.olive', { cx: 930, cy: 1170, w: 220, flip: true, rot: 18, anim: an('fade', 300) }),
        text(c, { y: 110, w: 720, text: 'Through every season', font: SCRIPT, size: 108, color: C.deepRose, role: 'title', anim: an('fade', 300) }),
        photo(c, { x: 110, y: 270, w: 460, h: 520, rot: -3, frame: 'polaroid', caption: 'Where it began', anim: an('photo-reveal', 700) }),
        photo(c, { x: 520, y: 540, w: 460, h: 520, rot: 3, frame: 'polaroid', caption: 'Right here today', anim: an('photo-reveal', 1200) }),
        art(c, 'stamp.wax-heart', { cx: 230, cy: 960, w: 120, rot: -10, anim: an('zoom', 1600) }),
      ],
      fx: [fx(c, 'lights', 2, 1000, C.gold)],
    });
    const p3 = page(c, {
      name: 'A toast to us',
      bg,
      closing: true,
      border: { style: 'line', color: C.dustyRose, width: 3, inset: 48 },
      hold: 3400,
      objects: [
        art(c, 'border.flourish', { cx: 540, cy: 190, w: 420, anim: an('fade', 200) }),
        text(c, { y: 260, text: 'My love,', font: SCRIPT, size: 126, color: C.deepRose, role: 'title', anim: an('fade', 450) }),
        text(c, { y: 455, w: 780, text: 'Every year with you feels like the best one yet. Thank you for the quiet mornings, the shared laughter and the steady kindness you bring to our home.', size: 42, lh: 1.6, anim: an('fade', 1000) }),
        text(c, { x: 320, y: 1030, w: 620, align: 'right', text: 'Forever yours,', size: 38, italic: true, color: INK_SOFT, anim: an('fade', 2000) }),
        text(c, { x: 320, y: 1085, w: 620, align: 'right', text: 'Your name', font: SCRIPT, size: 98, color: C.deepRose, role: 'signature', anim: an('fade', 2300) }),
        art(c, 'flora.rose-posy', { cx: 210, cy: 1120, w: 260, anim: an('bloom', 1600) }),
      ],
      fx: [fx(c, 'petals', 2, 800)],
    });
    return doc(c, { title: 'Happy anniversary', occasion: 'anniversary', mode: 'scrapbook', format: 'portrait', pages: [p1, p2, p3] });
  },
};

const waxSealLoveLetter: TemplateDef = {
  meta: {
    id: 'wax-seal-love-letter',
    name: 'Wax-sealed love letter',
    blurb: 'Opens from a blush envelope with pressed roses, a satin bow and a private letter inside.',
    mode: 'letter',
    occasions: ['love-letter', 'anniversary', 'just-because'],
    tier: 'free',
    collection: null,
    tags: ['love', 'letter', 'envelope', 'roses', 'romantic', 'wax seal'],
    palette: ['#FFF8F1', '#F4DCE3', '#C98799', '#8B4F63'],
  },
  size: { w: 1080, h: 1350 },
  build: (c) => {
    const bg = texture('linen', '#FFF8F1', 0.6);
    const p1 = page(c, {
      name: 'The letter',
      bg,
      border: { style: 'double', color: C.dustyRose, width: 3, inset: 48 },
      hold: 3400,
      objects: [
        art(c, 'border.floral-corner', { cx: 185, cy: 195, w: 280, anim: an('fade', 100) }),
        art(c, 'border.floral-corner', { cx: 895, cy: 1155, w: 280, flip: true, rot: 180, anim: an('fade', 300) }),
        art(c, 'stamp.wax-rose', { cx: 880, cy: 200, w: 135, rot: 10, anim: an('zoom', 400) }),
        text(c, { x: 130, y: 235, w: 720, align: 'left', text: 'My dearest,', font: SCRIPT, size: 126, color: C.deepRose, role: 'title', anim: an('fade', 500) }),
        text(c, { x: 130, y: 420, w: 820, align: 'left', text: 'I have been trying to find the right way to say this. You turn ordinary afternoons into places I never want to leave. Thank you for being my favourite person in every room.', size: 42, lh: 1.65, anim: an('fade', 1000) }),
        rule(c, 540, 960, 260, C.dustyRose, 2, { anim: an('fade', 1700) }),
        text(c, { x: 340, y: 1015, w: 600, align: 'right', text: 'Always yours,', size: 38, italic: true, color: INK_SOFT, anim: an('fade', 2000) }),
        text(c, { x: 340, y: 1070, w: 600, align: 'right', text: 'Your name', font: SCRIPT, size: 102, color: C.deepRose, role: 'signature', anim: an('fade', 2300) }),
      ],
      fx: [fx(c, 'petals', 2, 600)],
    });
    const p2 = page(c, {
      name: 'Keepsake photo',
      bg,
      border: { style: 'line', color: C.dustyRose, width: 2, inset: 48 },
      hold: 2800,
      objects: [
        art(c, 'bow.satin', { cx: 540, cy: 155, w: 230, anim: an('zoom', 200) }),
        photo(c, { x: 200, y: 255, w: 680, h: 740, frame: 'arch', border: '#FFFDF9', borderWidth: 10, anim: an('photo-reveal', 500) }),
        text(c, { y: 1055, w: 760, text: 'A moment I keep close', font: SCRIPT, size: 88, color: C.deepRose, anim: an('fade', 1300) }),
        art(c, 'flora.babys-breath', { cx: 190, cy: 1120, w: 220, rot: -18, anim: an('fade', 900) }),
        art(c, 'flora.babys-breath', { cx: 890, cy: 1120, w: 220, flip: true, rot: 18, anim: an('fade', 900) }),
      ],
      fx: [fx(c, 'petals', 2, 800)],
    });
    return doc(c, {
      title: 'My dearest',
      occasion: 'love-letter',
      mode: 'letter',
      format: 'portrait',
      letter: { envelope: 'env.blush', seal: 'wax', sealColor: C.deepRose, label: 'For you' },
      pages: [p1, p2],
    });
  },
};

const mothersDayBouquet: TemplateDef = {
  meta: {
    id: 'mothers-day-bouquet',
    name: "Mother's Day bouquet",
    blurb: 'Tulips, eucalyptus sprigs and a warm sealed letter thanking your mother.',
    mode: 'letter',
    occasions: ['mothers-day', 'family-appreciation', 'thank-you'],
    tier: 'free',
    collection: null,
    tags: ['mother', 'mom', 'tulips', 'bouquet', 'letter', 'family', 'gratitude'],
    palette: ['#FFF8F1', '#F4DCE3', '#DDE8D6', '#8B4F63'],
  },
  size: { w: 1080, h: 1350 },
  build: (c) => {
    const bg = gradient('#FFF8F1', '#F5ECE5', 180);
    const p1 = page(c, {
      name: 'For Mom',
      bg,
      border: { style: 'line', color: '#9DB894', width: 3, inset: 44 },
      hold: 3200,
      objects: [
        art(c, 'leaf.eucalyptus', { cx: 180, cy: 200, w: 250, rot: -20, anim: an('fade', 100) }),
        art(c, 'leaf.eucalyptus', { cx: 900, cy: 200, w: 250, flip: true, rot: 20, anim: an('fade', 200) }),
        text(c, { y: 175, w: 820, text: "Happy Mother's Day", font: SCRIPT, size: 118, color: C.deepRose, role: 'title', anim: an('fade', 450) }),
        art(c, 'flora.bouquet-tulips', { cx: 540, cy: 620, w: 460, anim: an('bloom', 750) }),
        text(c, { y: 940, w: 760, text: 'Everything steady and kind in me, I learned by watching you.', size: 40, italic: true, lh: 1.5, color: INK_SOFT, anim: an('fade', 1500) }),
        art(c, 'wing.monarch', { cx: 830, cy: 520, w: 155, rot: 12, anim: an('float', 0) }),
      ],
      fx: [fx(c, 'petals', 3, 600)],
    });
    const p2 = page(c, {
      name: 'With gratitude',
      bg,
      border: { style: 'line', color: C.dustyRose, width: 3, inset: 44 },
      hold: 3400,
      objects: [
        photo(c, { x: 120, y: 120, w: 380, h: 430, rot: -2, frame: 'polaroid', caption: 'Always grateful', anim: an('photo-reveal', 300) }),
        text(c, { x: 540, y: 165, w: 430, align: 'left', text: 'Dear Mom,', font: SCRIPT, size: 108, color: C.deepRose, role: 'title', anim: an('fade', 450) }),
        text(c, { x: 540, y: 315, w: 430, align: 'left', text: 'Thank you for every small care no one noticed and every big worry you carried quietly.', size: 36, lh: 1.55, anim: an('fade', 900) }),
        text(c, { x: 130, y: 635, w: 820, align: 'left', text: 'You made a home where everyone felt safe to grow. I hope today gives you rest, laughter and flowers that last.', size: 40, lh: 1.6, anim: an('fade', 1400) }),
        text(c, { x: 340, y: 1055, w: 600, align: 'right', text: 'With all my love,', size: 38, italic: true, color: INK_SOFT, anim: an('fade', 2000) }),
        text(c, { x: 340, y: 1110, w: 600, align: 'right', text: 'Your name', font: SCRIPT, size: 96, color: C.deepRose, role: 'signature', anim: an('fade', 2300) }),
        art(c, 'flora.lily-blush', { cx: 195, cy: 1120, w: 210, rot: -12, anim: an('bloom', 1600) }),
      ],
      fx: [fx(c, 'petals', 2, 900)],
    });
    return doc(c, {
      title: "Happy Mother's Day",
      occasion: 'mothers-day',
      mode: 'letter',
      format: 'portrait',
      letter: { envelope: 'env.blush', seal: 'flower', sealColor: C.deepRose, label: 'For Mom' },
      pages: [p1, p2],
    });
  },
};

const fathersDayClassic: TemplateDef = {
  meta: {
    id: 'fathers-day-classic',
    name: 'Warm cup for Dad',
    blurb: 'Kraft envelope, linen stationery, a warm mug and an honest thank-you note for Dad.',
    mode: 'letter',
    occasions: ['fathers-day', 'family-appreciation', 'thank-you'],
    tier: 'free',
    collection: null,
    tags: ['father', 'dad', 'mug', 'classic', 'kraft', 'letter', 'family'],
    palette: ['#F7EFE4', '#EAD9C5', '#8B6B4A', '#30262C'],
  },
  size: { w: 1080, h: 1350 },
  build: (c) => {
    const bg = texture('handmade', '#F7EFE4', 0.65);
    const p1 = page(c, {
      name: 'For Dad',
      bg,
      border: { style: 'double', color: '#B08A5E', width: 3, inset: 48 },
      hold: 3200,
      objects: [
        art(c, 'stamp.postmark', { cx: 880, cy: 190, w: 190, rot: 8, opacity: 0.75, anim: an('fade', 200) }),
        art(c, 'leaf.ginkgo', { cx: 185, cy: 205, w: 195, rot: -18, anim: an('fade', 150) }),
        text(c, { y: 270, w: 860, text: "Happy Father's Day", font: SERIF, size: 88, weight: 700, color: '#3B2D24', role: 'title', anim: an('slide', 400, { direction: 'down' }) }),
        rule(c, 540, 415, 220, '#B08A5E', 3, { anim: an('photo-reveal', 700) }),
        art(c, 'art.mug', { cx: 540, cy: 675, w: 330, anim: an('zoom', 850) }),
        text(c, { y: 950, w: 760, text: 'For every lesson you taught without raising your voice, and every time you showed up.', size: 40, lh: 1.55, color: '#4A3A30', anim: an('fade', 1400) }),
        art(c, 'leaf.olive', { cx: 880, cy: 1150, w: 220, flip: true, rot: 14, anim: an('fade', 1100) }),
      ],
    });
    const p2 = page(c, {
      name: 'A quiet thank-you',
      bg,
      border: { style: 'line', color: '#B08A5E', width: 3, inset: 48 },
      hold: 3400,
      objects: [
        photo(c, { x: 130, y: 120, w: 820, h: 460, frame: 'tape', anim: an('photo-reveal', 300) }),
        text(c, { x: 130, y: 650, w: 820, align: 'left', text: 'Dear Dad,', font: SCRIPT, size: 108, color: '#6E4B32', role: 'title', anim: an('fade', 700) }),
        text(c, { x: 130, y: 800, w: 820, align: 'left', text: 'I may not say it often enough, so here it is plainly: thank you for your patience, your humour and the steady example you set every single day.', size: 39, lh: 1.6, color: '#3B2D24', anim: an('fade', 1200) }),
        text(c, { x: 340, y: 1110, w: 610, align: 'right', text: 'Your name', font: SCRIPT, size: 96, color: '#6E4B32', role: 'signature', anim: an('fade', 2000) }),
      ],
    });
    return doc(c, {
      title: "Happy Father's Day",
      occasion: 'fathers-day',
      mode: 'letter',
      format: 'portrait',
      letter: { envelope: 'env.kraft', seal: 'wax', sealColor: '#8B5A3C', label: 'For Dad' },
      pages: [p1, p2],
    });
  },
};

const graduationHorizon: TemplateDef = {
  meta: {
    id: 'graduation-horizon',
    name: 'Graduation horizon',
    blurb: 'Cap, stars, celebratory confetti and proud words for the road opening next.',
    mode: 'card',
    occasions: ['graduation', 'congratulations'],
    tier: 'free',
    collection: null,
    tags: ['graduation', 'degree', 'congratulations', 'cap', 'stars', 'proud'],
    palette: ['#E9E0F4', '#FFF8F1', '#7C65A8', '#D9B25F'],
  },
  size: { w: 1080, h: 1080 },
  build: (c) => {
    const bg = gradient('#F4EFFB', '#FFF8F1', 155);
    const p1 = page(c, {
      name: 'You did it',
      bg,
      border: { style: 'double', color: '#B7A3D6', width: 3, inset: 38 },
      hold: 2600,
      objects: [
        art(c, 'light.stars', { cx: 200, cy: 200, w: 260, anim: an('fade', 200) }),
        art(c, 'light.stars', { cx: 880, cy: 210, w: 240, flip: true, anim: an('fade', 350) }),
        art(c, 'party.grad-cap', { cx: 540, cy: 270, w: 360, anim: an('zoom', 300, { ease: 'spring' }) }),
        text(c, { y: 455, w: 900, text: 'You did it', font: SCRIPT, size: 158, color: '#5D4787', role: 'title', anim: an('slide', 700, { direction: 'up' }) }),
        text(c, { y: 665, w: 760, text: 'Every late night and quiet push brought you to this day.', size: 40, italic: true, lh: 1.45, color: INK_SOFT, anim: an('fade', 1400) }),
        art(c, 'leaf.laurel', { cx: 240, cy: 890, w: 230, rot: -14, anim: an('fade', 1100) }),
        art(c, 'leaf.laurel', { cx: 840, cy: 890, w: 230, flip: true, rot: 14, anim: an('fade', 1100) }),
      ],
      fx: [fx(c, 'confetti', 3, 900)],
    });
    const p2 = page(c, {
      name: 'So proud',
      bg,
      border: { style: 'line', color: '#B7A3D6', width: 3, inset: 38 },
      hold: 3200,
      objects: [
        text(c, { y: 150, text: 'Congratulations,', font: SCRIPT, size: 120, color: '#5D4787', role: 'title', anim: an('fade', 300) }),
        text(c, { y: 345, w: 820, text: 'Watching how hard you worked to reach this milestone has been inspiring. Take a breath, celebrate properly, and step boldly into what comes next.', size: 42, lh: 1.6, anim: an('fade', 900) }),
        text(c, { x: 380, y: 790, w: 560, align: 'right', text: 'So proud of you,', size: 38, italic: true, color: INK_SOFT, anim: an('fade', 1800) }),
        text(c, { x: 380, y: 845, w: 560, align: 'right', text: 'Your name', font: SCRIPT, size: 96, color: '#5D4787', role: 'signature', anim: an('fade', 2100) }),
        art(c, 'light.sparkle', { cx: 185, cy: 870, w: 150, anim: an('float', 0) }),
      ],
      fx: [fx(c, 'lights', 3, 700, C.gold)],
    });
    return doc(c, { title: 'You did it', occasion: 'graduation', mode: 'card', format: 'square', pages: [p1, p2] });
  },
};

const warmApologyNote: TemplateDef = {
  meta: {
    id: 'warm-apology-note',
    name: 'Gentle apology',
    blurb: 'Forget-me-nots on quiet paper, sealed gently for honest words that matter.',
    mode: 'letter',
    occasions: ['apology', 'friendship', 'love-letter'],
    tier: 'free',
    collection: null,
    tags: ['apology', 'sorry', 'forget-me-not', 'honest', 'gentle', 'letter'],
    palette: ['#F4F6F8', '#E9E0F4', '#9DB894', '#4A3A42'],
  },
  size: { w: 1080, h: 1350 },
  build: (c) => {
    const bg = gradient('#F8F7FA', '#EFEBF4', 180);
    const p1 = page(c, {
      name: 'I am sorry',
      bg,
      border: { style: 'line', color: '#B7A3D6', width: 2, inset: 52 },
      hold: 3400,
      objects: [
        art(c, 'flora.forget-me-not', { cx: 540, cy: 220, w: 230, anim: an('bloom', 200) }),
        text(c, { y: 375, w: 800, text: 'I am truly sorry', font: SCRIPT, size: 124, color: '#5D4B6E', role: 'title', anim: an('fade', 650) }),
        rule(c, 540, 535, 180, '#B7A3D6', 2, { anim: an('fade', 950) }),
        text(c, { x: 145, y: 590, w: 790, align: 'left', text: 'I got this wrong, and you deserved better from me. I am not writing to make excuses, only to say clearly that I care about you and I want to make things right whenever you are ready.', size: 41, lh: 1.65, color: C.ink, anim: an('fade', 1200) }),
        text(c, { x: 340, y: 1075, w: 590, align: 'right', text: 'Hoping we can talk,', size: 36, italic: true, color: INK_SOFT, anim: an('fade', 2200) }),
        text(c, { x: 340, y: 1128, w: 590, align: 'right', text: 'Your name', font: SCRIPT, size: 94, color: '#5D4B6E', role: 'signature', anim: an('fade', 2500) }),
        art(c, 'leaf.sprig', { cx: 205, cy: 1140, w: 200, rot: -18, anim: an('fade', 1600) }),
      ],
    });
    return doc(c, {
      title: 'I am sorry',
      occasion: 'apology',
      mode: 'letter',
      format: 'portrait',
      letter: { envelope: 'env.ivory', seal: 'flower', sealColor: '#9882B8', label: 'A quiet note' },
      pages: [p1],
    });
  },
};

const teaAndSunshine: TemplateDef = {
  meta: {
    id: 'tea-and-sunshine',
    name: 'Tea and sunshine',
    blurb: 'A warm teacup, daisies and soft sunbeams to send comfort from afar.',
    mode: 'card',
    occasions: ['get-well-soon', 'just-because', 'friendship'],
    tier: 'free',
    collection: null,
    tags: ['get well', 'tea', 'sunshine', 'daisies', 'comfort', 'warm'],
    palette: ['#FFF8EA', '#DDE8D6', '#F2C14E', '#5D7A56'],
  },
  size: { w: 1080, h: 1080 },
  build: (c) => {
    const bg = gradient('#FFFBEF', '#EAF1E3', 165);
    const p1 = page(c, {
      name: 'Rest well',
      bg,
      border: { style: 'line', color: '#9DB894', width: 3, inset: 40 },
      hold: 2600,
      objects: [
        art(c, 'light.sun-rays', { cx: 540, cy: 190, w: 420, opacity: 0.65, anim: an('fade', 100) }),
        art(c, 'art.tea-cup', { cx: 540, cy: 430, w: 330, anim: an('zoom', 400) }),
        text(c, { y: 635, w: 860, text: 'Get well soon', font: SCRIPT, size: 142, color: '#4E6B47', role: 'title', anim: an('fade', 850) }),
        text(c, { y: 825, w: 720, text: 'Warm tea, soft blankets and no rush at all.', size: 38, italic: true, color: INK_SOFT, anim: an('fade', 1400) }),
        art(c, 'flora.daisy', { cx: 170, cy: 860, w: 175, rot: -12, anim: an('bloom', 1000) }),
        art(c, 'flora.daisy', { cx: 910, cy: 860, w: 175, flip: true, rot: 12, anim: an('bloom', 1200) }),
      ],
      fx: [fx(c, 'lights', 2, 700, C.gold)],
    });
    const p2 = page(c, {
      name: 'Thinking of you',
      bg,
      border: { style: 'line', color: '#9DB894', width: 3, inset: 40 },
      hold: 3200,
      objects: [
        art(c, 'flora.sunflower', { cx: 890, cy: 190, w: 220, rot: 14, anim: an('bloom', 300) }),
        text(c, { x: 120, y: 180, w: 680, align: 'left', text: 'Sending warmth,', font: SCRIPT, size: 110, color: '#4E6B47', role: 'title', anim: an('fade', 400) }),
        text(c, { x: 120, y: 360, w: 840, align: 'left', text: 'Everything else can wait while you rest and recover. Take each day slowly, and know that I am only a call away whenever you want company or soup.', size: 42, lh: 1.6, anim: an('fade', 1000) }),
        text(c, { x: 380, y: 815, w: 580, align: 'right', text: 'Your name', font: SCRIPT, size: 96, color: '#4E6B47', role: 'signature', anim: an('fade', 1900) }),
        art(c, 'char.bunny', { cx: 195, cy: 850, w: 185, anim: an('slide', 1400, { direction: 'up' }) }),
      ],
      fx: [fx(c, 'petals', 2, 900, '#F6DF98')],
    });
    return doc(c, { title: 'Get well soon', occasion: 'get-well-soon', mode: 'card', format: 'square', pages: [p1, p2] });
  },
};

const farewellKeepsake: TemplateDef = {
  meta: {
    id: 'farewell-keepsake',
    name: 'Until we meet again',
    blurb: 'A three-page farewell scrapbook with butterflies, shared photo slots and warm goodbyes.',
    mode: 'scrapbook',
    occasions: ['farewell', 'long-distance-friendship', 'friendship'],
    tier: 'free',
    collection: null,
    tags: ['farewell', 'goodbye', 'scrapbook', 'butterfly', 'photos', 'memories'],
    palette: ['#FFF8F1', '#EAD9C5', '#DDE8D6', '#8B4F63'],
  },
  size: { w: 1080, h: 1350 },
  build: (c) => {
    const bg = gradient('#FFF8F1', '#EFE3D4', 170);
    const p1 = page(c, {
      name: 'Cover',
      bg,
      border: { style: 'line', color: '#B08A5E', width: 3, inset: 46 },
      hold: 2600,
      objects: [
        art(c, 'wing.monarch', { cx: 790, cy: 300, w: 220, rot: 14, anim: an('float', 0) }),
        art(c, 'wing.swallowtail', { cx: 260, cy: 360, w: 190, rot: -16, anim: an('float', 450) }),
        text(c, { y: 495, w: 860, text: 'Until we\nmeet again', font: SCRIPT, size: 138, lh: 1.05, color: C.deepRose, role: 'title', anim: an('fade', 600) }),
        text(c, { y: 845, w: 720, text: 'For everything we shared, and the new chapter waiting for you.', size: 39, italic: true, lh: 1.5, color: INK_SOFT, anim: an('fade', 1300) }),
        art(c, 'flora.lavender', { cx: 540, cy: 1125, w: 260, rot: 90, anim: an('fade', 1000) }),
      ],
      fx: [fx(c, 'butterflies', 2, 700)],
    });
    const p2 = page(c, {
      name: 'Favourite moments',
      bg,
      caption: 'Moments we are keeping in our pocket.',
      hold: 3000,
      objects: [
        text(c, { y: 110, w: 760, text: 'We will miss you', font: SCRIPT, size: 110, color: C.deepRose, role: 'title', anim: an('fade', 300) }),
        photo(c, { x: 120, y: 265, w: 410, h: 480, rot: -2, frame: 'polaroid', caption: 'Good times', anim: an('photo-reveal', 650) }),
        photo(c, { x: 555, y: 315, w: 410, h: 480, rot: 2, frame: 'polaroid', caption: 'Always cheering you on', anim: an('photo-reveal', 1100) }),
        art(c, 'art.camera', { cx: 225, cy: 1030, w: 200, rot: -8, anim: an('zoom', 1500) }),
        art(c, 'flora.cosmos', { cx: 840, cy: 1030, w: 215, anim: an('bloom', 1600) }),
      ],
      fx: [fx(c, 'petals', 2, 1000)],
    });
    const p3 = page(c, {
      name: 'Bon voyage',
      bg,
      closing: true,
      border: { style: 'double', color: '#B08A5E', width: 3, inset: 46 },
      hold: 3400,
      objects: [
        art(c, 'art.paper-plane', { cx: 830, cy: 220, w: 220, rot: -10, anim: an('slide', 200, { direction: 'left' }) }),
        text(c, { x: 130, y: 260, w: 720, align: 'left', text: 'Dear friend,', font: SCRIPT, size: 120, color: C.deepRose, role: 'title', anim: an('fade', 500) }),
        text(c, { x: 130, y: 455, w: 820, align: 'left', text: 'The place will not be the same without you, though we could not be happier for the adventure ahead. Write often, take lots of photos, and come back to visit soon.', size: 41, lh: 1.6, anim: an('fade', 1100) }),
        text(c, { x: 340, y: 1020, w: 600, align: 'right', text: 'Cheering for you,', size: 38, italic: true, color: INK_SOFT, anim: an('fade', 2000) }),
        text(c, { x: 340, y: 1078, w: 600, align: 'right', text: 'Your name', font: SCRIPT, size: 96, color: C.deepRose, role: 'signature', anim: an('fade', 2300) }),
      ],
      fx: [fx(c, 'butterflies', 2, 800)],
    });
    return doc(c, { title: 'Until we meet again', occasion: 'farewell', mode: 'scrapbook', format: 'portrait', pages: [p1, p2, p3] });
  },
};

const milesApartPostcard: TemplateDef = {
  meta: {
    id: 'miles-apart-postcard',
    name: 'Across the miles',
    blurb: 'Paper plane, postage stamp and starry lavender paper for long-distance friends.',
    mode: 'letter',
    occasions: ['long-distance-friendship', 'friendship', 'just-because'],
    tier: 'free',
    collection: null,
    tags: ['long distance', 'paper plane', 'stamp', 'friendship', 'letter', 'stars'],
    palette: ['#E9E0F4', '#FFF8F1', '#7C65A8', '#C98799'],
  },
  size: { w: 1080, h: 1350 },
  build: (c) => {
    const bg = gradient('#F3EEF9', '#FFF8F1', 175);
    const p1 = page(c, {
      name: 'Thinking of you',
      bg,
      border: { style: 'dashed', color: '#B7A3D6', width: 3, inset: 48 },
      hold: 3400,
      objects: [
        art(c, 'stamp.postage-heart', { cx: 880, cy: 205, w: 155, rot: 7, anim: an('zoom', 200) }),
        art(c, 'art.paper-plane', { cx: 215, cy: 210, w: 220, rot: -8, anim: an('slide', 250, { direction: 'left' }) }),
        text(c, { y: 365, w: 840, text: 'Miles apart, still close', font: SCRIPT, size: 112, color: '#5D4787', role: 'title', anim: an('fade', 650) }),
        text(c, { x: 135, y: 555, w: 810, align: 'left', text: 'Same moon, different sky, and you have been on my mind all week. Even when calendars and time zones get in the way, you are still one of the first people I want to tell good news to.', size: 41, lh: 1.62, anim: an('fade', 1100) }),
        text(c, { x: 340, y: 1045, w: 600, align: 'right', text: 'Miss you lots,', size: 38, italic: true, color: INK_SOFT, anim: an('fade', 2000) }),
        text(c, { x: 340, y: 1100, w: 600, align: 'right', text: 'Your name', font: SCRIPT, size: 96, color: '#5D4787', role: 'signature', anim: an('fade', 2300) }),
        art(c, 'light.moon', { cx: 195, cy: 1120, w: 160, anim: an('float', 0) }),
      ],
      fx: [fx(c, 'lights', 3, 800, '#B7A3D6')],
    });
    return doc(c, {
      title: 'Thinking of you',
      occasion: 'long-distance-friendship',
      mode: 'letter',
      format: 'portrait',
      letter: { envelope: 'env.ivory', seal: 'heart', sealColor: '#8A70B5', label: 'Across the miles' },
      pages: [p1],
    });
  },
};

const cheersCongratulations: TemplateDef = {
  meta: {
    id: 'cheers-congratulations',
    name: 'Cheers to you',
    blurb: 'Champagne flutes, golden sparkles and confetti for big wins and happy milestones.',
    mode: 'card',
    occasions: ['congratulations', 'graduation', 'birthday'],
    tier: 'free',
    collection: null,
    tags: ['congratulations', 'champagne', 'cheers', 'confetti', 'gold', 'celebration'],
    palette: ['#FFF8EA', '#F6D58A', '#F4DCE3', '#8B4F63'],
  },
  size: { w: 1080, h: 1080 },
  build: (c) => {
    const bg = gradient('#FFFBF0', '#F8E9D2', 145);
    const p1 = page(c, {
      name: 'Cheers',
      bg,
      border: { style: 'double', color: '#D9B25F', width: 3, inset: 38 },
      hold: 2600,
      objects: [
        art(c, 'light.glow-gold', { cx: 540, cy: 420, w: 720, opacity: 0.45, anim: an('fade', 100) }),
        art(c, 'party.champagne', { cx: 540, cy: 365, w: 320, anim: an('zoom', 300, { ease: 'spring' }) }),
        text(c, { y: 585, w: 920, text: 'Congratulations!', font: SCRIPT, size: 132, color: C.deepRose, role: 'title', anim: an('slide', 750, { direction: 'up' }) }),
        text(c, { y: 765, w: 740, text: 'Good news like yours deserves a proper cheer.', size: 40, italic: true, color: INK_SOFT, anim: an('fade', 1400) }),
        art(c, 'party.confetti', { cx: 195, cy: 210, w: 230, rot: -15, anim: an('fade', 450) }),
        art(c, 'party.confetti', { cx: 885, cy: 210, w: 230, flip: true, rot: 15, anim: an('fade', 550) }),
      ],
      fx: [fx(c, 'confetti', 4, 700)],
    });
    const p2 = page(c, {
      name: 'Raising a glass',
      bg,
      border: { style: 'line', color: '#D9B25F', width: 3, inset: 38 },
      hold: 3200,
      objects: [
        text(c, { y: 155, text: 'Well deserved,', font: SCRIPT, size: 118, color: C.deepRose, role: 'title', anim: an('fade', 300) }),
        text(c, { y: 345, w: 820, text: 'I could not be happier for you. You earned every bit of this moment, and I cannot wait to see all the wonderful things it opens up next.', size: 43, lh: 1.6, anim: an('fade', 900) }),
        text(c, { x: 380, y: 790, w: 560, align: 'right', text: 'Cheers,', size: 38, italic: true, color: INK_SOFT, anim: an('fade', 1800) }),
        text(c, { x: 380, y: 845, w: 560, align: 'right', text: 'Your name', font: SCRIPT, size: 96, color: C.deepRose, role: 'signature', anim: an('fade', 2100) }),
        art(c, 'light.sparkle', { cx: 190, cy: 855, w: 160, anim: an('float', 0) }),
      ],
      fx: [fx(c, 'lights', 3, 600, C.gold)],
    });
    return doc(c, { title: 'Congratulations', occasion: 'congratulations', mode: 'card', format: 'square', pages: [p1, p2] });
  },
};

const sunnyFriendshipScrapbook: TemplateDef = {
  meta: {
    id: 'sunny-friendship-scrapbook',
    name: 'Best friend memory book',
    blurb: 'Sunflowers, daisies, taped photo pages and warm laughs made for your closest friend.',
    mode: 'scrapbook',
    occasions: ['friendship', 'birthday', 'just-because'],
    tier: 'free',
    collection: null,
    tags: ['friendship', 'best friend', 'sunflower', 'daisy', 'scrapbook', 'photos'],
    palette: ['#FFF8EA', '#F4DCE3', '#DDE8D6', '#8B4F63'],
  },
  size: { w: 1080, h: 1350 },
  build: (c) => {
    const bg = pattern('dots', '#EED8C2', '#FFFBF2', 1.35);
    const p1 = page(c, {
      name: 'For my friend',
      bg,
      border: { style: 'line', color: '#E8B7C4', width: 4, inset: 42 },
      hold: 2600,
      objects: [
        art(c, 'flora.sunflower', { cx: 210, cy: 230, w: 240, rot: -12, anim: an('bloom', 100) }),
        art(c, 'flora.daisy-stem', { cx: 880, cy: 245, w: 220, flip: true, rot: 10, anim: an('bloom', 300) }),
        text(c, { y: 420, w: 840, text: 'For my\nfavourite friend', font: SCRIPT, size: 126, lh: 1.05, color: C.deepRose, role: 'title', anim: an('slide', 600, { direction: 'up' }) }),
        text(c, { y: 765, w: 740, text: 'For the person who always picks up, laughs too loud and stays.', size: 39, italic: true, lh: 1.5, color: INK_SOFT, anim: an('fade', 1300) }),
        art(c, 'char.bear-hug', { cx: 540, cy: 1085, w: 300, anim: an('zoom', 1100) }),
      ],
      fx: [fx(c, 'petals', 2, 700)],
    });
    const p2 = page(c, {
      name: 'Our snapshots',
      bg,
      caption: 'Proof that life is better with you in it.',
      hold: 3000,
      objects: [
        photo(c, { x: 130, y: 125, w: 820, h: 520, frame: 'tape', anim: an('photo-reveal', 350) }),
        photo(c, { x: 160, y: 715, w: 360, h: 420, rot: -3, frame: 'polaroid', caption: 'Best laughs', anim: an('photo-reveal', 850) }),
        photo(c, { x: 560, y: 735, w: 360, h: 420, rot: 3, frame: 'polaroid', caption: 'Good days', anim: an('photo-reveal', 1200) }),
        art(c, 'wing.blue', { cx: 890, cy: 655, w: 150, rot: 16, anim: an('float', 0) }),
      ],
    });
    const p3 = page(c, {
      name: 'Thank you for being you',
      bg,
      closing: true,
      border: { style: 'line', color: '#E8B7C4', width: 4, inset: 42 },
      hold: 3400,
      objects: [
        text(c, { y: 205, text: 'Dear friend,', font: SCRIPT, size: 124, color: C.deepRose, role: 'title', anim: an('fade', 350) }),
        text(c, { y: 405, w: 800, text: 'I never say it often enough, so here it is in writing: thank you for showing up, listening without judging and turning ordinary days into stories we still tell.', size: 42, lh: 1.6, anim: an('fade', 950) }),
        text(c, { x: 340, y: 1015, w: 600, align: 'right', text: 'So glad you are mine,', size: 38, italic: true, color: INK_SOFT, anim: an('fade', 1900) }),
        text(c, { x: 340, y: 1072, w: 600, align: 'right', text: 'Your name', font: SCRIPT, size: 96, color: C.deepRose, role: 'signature', anim: an('fade', 2200) }),
        art(c, 'flora.rose-posy', { cx: 200, cy: 1110, w: 235, anim: an('bloom', 1500) }),
      ],
      fx: [fx(c, 'petals', 2, 800)],
    });
    return doc(c, { title: 'For my friend', occasion: 'friendship', mode: 'scrapbook', format: 'portrait', pages: [p1, p2, p3] });
  },
};

const familyWarmthLetter: TemplateDef = {
  meta: {
    id: 'family-warmth-letter',
    name: 'Home and family',
    blurb: 'A cosy house illustration, botanical borders and heartfelt words for the people who raised you.',
    mode: 'letter',
    occasions: ['family-appreciation', 'mothers-day', 'fathers-day', 'thank-you'],
    tier: 'free',
    collection: null,
    tags: ['family', 'home', 'warmth', 'letter', 'gratitude', 'house'],
    palette: ['#FFF8F1', '#EAD9C5', '#DDE8D6', '#8B4F63'],
  },
  size: { w: 1080, h: 1350 },
  build: (c) => {
    const bg = texture('linen', '#FBF4EC', 0.55);
    const p1 = page(c, {
      name: 'To my family',
      bg,
      border: { style: 'double', color: '#C9A882', width: 3, inset: 46 },
      hold: 3400,
      objects: [
        art(c, 'art.house', { cx: 540, cy: 235, w: 260, anim: an('zoom', 200) }),
        text(c, { y: 400, w: 820, text: 'To my family,', font: SCRIPT, size: 122, color: C.deepRose, role: 'title', anim: an('fade', 650) }),
        text(c, { x: 135, y: 585, w: 810, align: 'left', text: 'You never ask for thanks, so I am saying it anyway. Thank you for holding everything together, keeping the table warm and cheering me on through every season.', size: 41, lh: 1.62, anim: an('fade', 1100) }),
        text(c, { x: 340, y: 1045, w: 600, align: 'right', text: 'Always grateful,', size: 38, italic: true, color: INK_SOFT, anim: an('fade', 2000) }),
        text(c, { x: 340, y: 1100, w: 600, align: 'right', text: 'Your name', font: SCRIPT, size: 96, color: C.deepRose, role: 'signature', anim: an('fade', 2300) }),
        art(c, 'leaf.fern', { cx: 195, cy: 1120, w: 220, rot: -15, anim: an('fade', 1500) }),
      ],
      fx: [fx(c, 'lights', 2, 900, C.gold)],
    });
    return doc(c, {
      title: 'To my family',
      occasion: 'family-appreciation',
      mode: 'letter',
      format: 'portrait',
      letter: { envelope: 'env.ivory', seal: 'heart', sealColor: C.deepRose, label: 'To my family' },
      pages: [p1],
    });
  },
};

export const TEMPLATES: TemplateDef[] = [
  birthdaySurprise,
  bloomingGarden,
  cozyStorybook,
  festivalLanterns,
  memoryLane,
  midnightConstellation,
  minimalBotanical,
  pressedFlowerScrapbook,
  vintageLoveLetter,
  goldenAnniversary,
  waxSealLoveLetter,
  mothersDayBouquet,
  fathersDayClassic,
  graduationHorizon,
  warmApologyNote,
  teaAndSunshine,
  farewellKeepsake,
  milesApartPostcard,
  cheersCongratulations,
  sunnyFriendshipScrapbook,
  familyWarmthLetter,
  confettiPopBirthday,
  gardenPartyBirthday,
  goldenHourBirthday,
  starlitBirthday,
];

export const buildTemplates = () => TEMPLATES.map(finish);

