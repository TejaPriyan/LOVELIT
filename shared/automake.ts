// Auto-designer for Quick Make: turns names, a heartfelt message and optional photos into a
// finished, floral-decorated card, wax-sealed letter or multi-page scrapbook with zero manual editing.
// Pure functions only, so both the browser preview and automated tests run the exact same layout logic.

import { newAnim } from './anim.ts';
import { PALETTE } from './color.ts';
import { formatSize } from './formats.ts';
import { uid } from './ids.ts';
import { OCCASION_BY_ID } from './occasions.ts';
import { hashSeed } from './random.ts';
import { defaultBorder, defaultLetter, newAssetObject, newImageObject, newShapeObject, newTextObject } from './scene.ts';
import { approxMeasure, layoutText } from './textlayout.ts';
import type { Background, Border, ImageFilter, ImageFrame, LetterSettings, Mode, Obj, OccasionId, Page, ProjectDoc, ScratchReveal, SoundscapeId, TextObj } from './types.ts';

export type AutoThemeId = 'blush-garden' | 'botanical-sage' | 'golden-hour' | 'starlit-lavender' | 'warm-parchment' | 'celebration-bloom';

export interface AutoThemeDef {
  id: AutoThemeId;
  name: string;
  blurb: string;
  swatches: [string, string, string];
  bg: Background;
  border: Border;
  titleColor: string;
  inkColor: string;
  softColor: string;
  accentColor: string;
  envelope: string;
  seal: LetterSettings['seal'];
  sealColor: string;
  /** free illustration IDs used automatically around corners and headings */
  cornerTop: string;
  cornerBottom: string;
  centerpiece: string;
  accentArt: string;
  stamp: string;
  frame: ImageFrame;
  fxPreset: string;
  fxColor: string | null;
  defaultSound: SoundscapeId;
}

export const AUTO_THEMES: AutoThemeDef[] = [
  {
    id: 'blush-garden',
    name: 'Blush roses',
    blurb: 'Soft ivory paper, blush roses, eucalyptus sprigs and drifting petals.',
    swatches: ['#FFF8F1', '#F4DCE3', '#8B4F63'],
    bg: { kind: 'gradient', from: '#FFFDF9', to: '#F7E7EC', angle: 165 },
    border: { style: 'double', color: '#C98799', width: 3, inset: 42 },
    titleColor: '#8B4F63',
    inkColor: '#30262C',
    softColor: '#675760',
    accentColor: '#C98799',
    envelope: 'env.blush',
    seal: 'wax',
    sealColor: '#8B4F63',
    cornerTop: 'border.floral-corner',
    cornerBottom: 'flora.rose-posy',
    centerpiece: 'border.floral-wreath',
    accentArt: 'wing.monarch',
    stamp: 'stamp.wax-rose',
    frame: 'polaroid',
    fxPreset: 'petals',
    fxColor: null,
    defaultSound: 'music-box',
  },
  {
    id: 'botanical-sage',
    name: 'Botanical garden',
    blurb: 'Pressed tulips, sage leaves, laurel wreath and a gentle garden mood.',
    swatches: ['#EAF1E3', '#DDE8D6', '#4E6B47'],
    bg: { kind: 'gradient', from: '#F5F9F1', to: '#E3EDDC', angle: 170 },
    border: { style: 'line', color: '#8AA880', width: 3, inset: 42 },
    titleColor: '#4E6B47',
    inkColor: '#2B332A',
    softColor: '#566454',
    accentColor: '#8AA880',
    envelope: 'env.ivory',
    seal: 'flower',
    sealColor: '#6E8F64',
    cornerTop: 'leaf.eucalyptus',
    cornerBottom: 'flora.bouquet-tulips',
    centerpiece: 'border.laurel-wreath',
    accentArt: 'wing.blue',
    stamp: 'stamp.postage-flower',
    frame: 'arch',
    fxPreset: 'petals',
    fxColor: '#DDE8D6',
    defaultSound: 'garden-breeze',
  },
  {
    id: 'golden-hour',
    name: 'Golden sunshine',
    blurb: 'Warm honey paper, sunflowers, sunbeams and glowing sparkles.',
    swatches: ['#FFFBF0', '#F6D58A', '#8B5A3C'],
    bg: { kind: 'gradient', from: '#FFFDF5', to: '#F7E7CA', angle: 150 },
    border: { style: 'double', color: '#D9B25F', width: 3, inset: 42 },
    titleColor: '#8B4F63',
    inkColor: '#3B2D24',
    softColor: '#6B5849',
    accentColor: '#D9B25F',
    envelope: 'env.ivory',
    seal: 'wax',
    sealColor: '#C48B3B',
    cornerTop: 'flora.sunflower',
    cornerBottom: 'flora.daisy-stem',
    centerpiece: 'light.glow-gold',
    accentArt: 'light.sparkle',
    stamp: 'stamp.wax-heart',
    frame: 'polaroid',
    fxPreset: 'lights',
    fxColor: '#F6D58A',
    defaultSound: 'warm-piano',
  },
  {
    id: 'starlit-lavender',
    name: 'Starlit lavender',
    blurb: 'Dreamy lavender paper, forget-me-nots, crescent moon and gentle stars.',
    swatches: ['#F3EEF9', '#B7A3D6', '#5D4787'],
    bg: { kind: 'gradient', from: '#F7F3FC', to: '#E9E0F4', angle: 175 },
    border: { style: 'dashed', color: '#A48EC8', width: 3, inset: 44 },
    titleColor: '#5D4787',
    inkColor: '#2E253B',
    softColor: '#5D5170',
    accentColor: '#A48EC8',
    envelope: 'env.ivory',
    seal: 'heart',
    sealColor: '#7C65A8',
    cornerTop: 'flora.lavender',
    cornerBottom: 'flora.forget-me-not',
    centerpiece: 'light.stars',
    accentArt: 'light.moon',
    stamp: 'stamp.postage-heart',
    frame: 'soft',
    fxPreset: 'lights',
    fxColor: '#B7A3D6',
    defaultSound: 'starlight-chimes',
  },
  {
    id: 'warm-parchment',
    name: 'Vintage stationery',
    blurb: 'Handmade cream paper, olive sprigs, classic postmarks and kraft envelope.',
    swatches: ['#F7EFE4', '#EAD9C5', '#6E4B32'],
    bg: { kind: 'texture', id: 'handmade', base: '#F7EFE4', strength: 0.65 },
    border: { style: 'double', color: '#B08A5E', width: 3, inset: 44 },
    titleColor: '#6E4B32',
    inkColor: '#3B2D24',
    softColor: '#6E5A4B',
    accentColor: '#B08A5E',
    envelope: 'env.kraft',
    seal: 'wax',
    sealColor: '#8B4F63',
    cornerTop: 'leaf.olive',
    cornerBottom: 'flora.rose-cream',
    centerpiece: 'border.flourish',
    accentArt: 'stamp.postmark',
    stamp: 'stamp.wax-rose',
    frame: 'tape',
    fxPreset: 'petals',
    fxColor: '#EAD9C5',
    defaultSound: 'warm-piano',
  },
  {
    id: 'celebration-bloom',
    name: 'Festive bloom',
    blurb: 'Playful polka dots, daisies, cosmos flowers and celebratory confetti.',
    swatches: ['#FFF8F1', '#F4DCE3', '#F2C14E'],
    bg: { kind: 'pattern', id: 'dots', color: '#F0CAD6', base: '#FFFBF6', scale: 1.3 },
    border: { style: 'line', color: '#E8B7C4', width: 4, inset: 38 },
    titleColor: '#8B4F63',
    inkColor: '#30262C',
    softColor: '#675760',
    accentColor: '#C98799',
    envelope: 'env.blush',
    seal: 'heart',
    sealColor: '#C98799',
    cornerTop: 'flora.cosmos',
    cornerBottom: 'flora.daisy',
    centerpiece: 'party.bunting',
    accentArt: 'party.confetti',
    stamp: 'stamp.postage-heart',
    frame: 'polaroid',
    fxPreset: 'confetti',
    fxColor: null,
    defaultSound: 'music-box',
  },
];

export const AUTO_THEME_BY_ID: Record<string, AutoThemeDef> = Object.fromEntries(AUTO_THEMES.map((t) => [t.id, t]));

/** Default theme recommendation per occasion so the form opens with an ideal look right away. */
export const OCCASION_DEFAULT_THEME: Record<OccasionId, AutoThemeId> = {
  birthday: 'celebration-bloom',
  friendship: 'golden-hour',
  anniversary: 'blush-garden',
  'love-letter': 'blush-garden',
  'family-appreciation': 'warm-parchment',
  'mothers-day': 'botanical-sage',
  'fathers-day': 'warm-parchment',
  graduation: 'starlit-lavender',
  congratulations: 'celebration-bloom',
  'thank-you': 'botanical-sage',
  apology: 'starlit-lavender',
  'get-well-soon': 'botanical-sage',
  farewell: 'warm-parchment',
  'long-distance-friendship': 'starlit-lavender',
  'just-because': 'golden-hour',
};

export const OCCASION_DEFAULT_FX: Record<OccasionId, string> = {
  birthday: 'balloons',
  friendship: 'butterflies',
  anniversary: 'hearts',
  'love-letter': 'hearts',
  'family-appreciation': 'sakura',
  'mothers-day': 'sakura',
  'fathers-day': 'fireflies',
  graduation: 'confetti',
  congratulations: 'balloons',
  'thank-you': 'petals',
  apology: 'sakura',
  'get-well-soon': 'butterflies',
  farewell: 'fireflies',
  'long-distance-friendship': 'fireflies',
  'just-because': 'bubbles',
};

export const QUICK_FX_OPTIONS: { id: string; label: string }[] = [
  { id: 'auto', label: 'Auto match' },
  { id: 'hearts', label: 'Floating hearts' },
  { id: 'sakura', label: 'Cherry blossoms' },
  { id: 'butterflies', label: 'Butterflies' },
  { id: 'fireflies', label: 'Fireflies' },
  { id: 'bubbles', label: 'Pastel bubbles' },
  { id: 'balloons', label: 'Balloons' },
  { id: 'petals', label: 'Rose petals' },
  { id: 'confetti', label: 'Confetti' },
  { id: 'snowflakes', label: 'Gentle snow' },
  { id: 'lights', label: 'Starlight' },
  { id: 'none', label: 'None' },
];

export type AutoAnimStyle = 'playful' | 'dreamy' | 'gentle';

/** One-tap warm message starters for people who do not know how to begin their letter. */
export const MESSAGE_STARTERS: Record<OccasionId, { label: string; text: string }[]> = {
  birthday: [
    { label: 'Warm & heartfelt', text: 'Another year, and I am still so grateful you are in my life. Thank you for every laugh, every honest conversation and every ordinary day you have made brighter. Wishing you a year full of peace, joy and good surprises.' },
    { label: 'Short & cheerful', text: 'Wishing you the happiest birthday! May today bring good company, your favourite cake and a whole year ahead filled with reasons to smile.' },
    { label: 'Best friend', text: 'Happy birthday to the person who always knows how to make me laugh. Thank you for sticking by me through everything. Here is to many more memories together.' },
  ],
  anniversary: [
    { label: 'Romantic', text: 'Every year with you feels like the best one yet. Thank you for the quiet mornings, the shared laughter and the steady warmth you bring to my life every single day.' },
    { label: 'Short & sweet', text: 'Happy anniversary! Still choosing you, still laughing with you, and still grateful for every chapter we have built together.' },
  ],
  'love-letter': [
    { label: 'Deep & honest', text: 'I have been trying to find the right way to say this: you make ordinary afternoons feel like somewhere I never want to leave. Thank you for being my favourite person in every room.' },
    { label: 'Gentle note', text: 'Just a quiet reminder that you are deeply loved, appreciated more than I say out loud, and on my mind more often than you know.' },
  ],
  friendship: [
    { label: 'Grateful friend', text: 'I never say it often enough, so here it is in writing: thank you for always picking up, listening without judgement and turning ordinary days into stories we still tell.' },
    { label: 'Just appreciating you', text: 'Life is simply lighter and funnier with you in it. Thank you for being the kind of friend everyone hopes to find.' },
  ],
  'mothers-day': [
    { label: 'Heartfelt thanks', text: 'Everything steady, generous and kind in me, I learned by watching you. Thank you for every quiet worry you carried and every warm home you built for us.' },
    { label: 'Warm & brief', text: 'Happy Mother\'s Day! Thank you for loving us so fiercely and making everything feel possible. I hope today brings you rest and joy.' },
  ],
  'fathers-day': [
    { label: 'Respect & warmth', text: 'You taught me most of the important things without ever raising your voice. Thank you for your patience, your humour and the steady example you set every day.' },
    { label: 'Short tribute', text: 'Happy Father\'s Day! Thank you for always showing up, having my back and being the calmest voice whenever I need advice.' },
  ],
  'family-appreciation': [
    { label: 'Warm gratitude', text: 'You never ask for thanks, so I am saying it anyway. Thank you for holding everything together, keeping the table warm and cheering me on through every season.' },
    { label: 'Thinking of home', text: 'No matter how busy life gets, knowing I have you in my corner means everything. Thank you for always being home.' },
  ],
  graduation: [
    { label: 'Proud milestone', text: 'All the late nights, quiet persistence and hard work led straight to today. I am so proud of who you are becoming and excited for every door opening next.' },
    { label: 'Cheerful congrats', text: 'You did it! Take a deep breath, celebrate properly, and step boldly into this brand-new chapter. The best is still ahead.' },
  ],
  congratulations: [
    { label: 'Big celebration', text: 'I could not be happier for you! You earned every bit of this wonderful news, and I cannot wait to cheer you on as this new chapter unfolds.' },
    { label: 'Short toast', text: 'Well deserved! Good news like yours deserves a proper celebration. Raising a glass to you today.' },
  ],
  'thank-you': [
    { label: 'Sincere thanks', text: 'What you did mattered more than you know. Thank you for taking the time, showing such kindness and making a real difference when it counted.' },
    { label: 'Warm note', text: 'A small bouquet of gratitude for your generosity and thoughtfulness. I truly appreciate you.' },
  ],
  apology: [
    { label: 'Honest & gentle', text: 'I was wrong, and you deserved better from me. I am not writing to make excuses, only to say clearly that I am sorry and I care deeply about making things right.' },
    { label: 'Quiet olive branch', text: 'I am truly sorry for how I handled things. Whenever you are ready to talk, I am here to listen.' },
  ],
  'get-well-soon': [
    { label: 'Warm comfort', text: 'Rest well and take each day slowly. Everything else can wait while you recover. Thinking of you and sending warm tea and bright days ahead.' },
    { label: 'Short & kind', text: 'Sending you comfort, strength and gentle company from afar. Wishing you a smooth and speedy recovery.' },
  ],
  farewell: [
    { label: 'Warm goodbye', text: 'This place will not be the same without you, though I could not be happier for the adventure ahead. Stay in touch, take lots of photos and come back to visit.' },
    { label: 'Next chapter', text: 'Until we meet again! Thank you for all the memories we shared here, and wishing you every happiness in your next chapter.' },
  ],
  'long-distance-friendship': [
    { label: 'Across the miles', text: 'Same moon, different sky, and you have been on my mind all week. Even with miles and busy calendars between us, you are still one of my favourite people to talk to.' },
    { label: 'Quick check-in', text: 'Distance never changes how much you mean to me. Counting down until our next proper catch-up in person.' },
  ],
  'just-because': [
    { label: 'No reason needed', text: 'Nothing special happened today — I simply paused and wanted you to know how glad I am that you are in my life.' },
    { label: 'Little sunshine', text: 'Just sending a little warmth and a few flowers your way to brighten your week.' },
  ],
};

export interface AutoPhoto {
  mediaId: string;
  width: number;
  height: number;
  caption?: string;
}

export interface AutoPaletteOverride {
  bgFrom: string;
  bgTo: string;
  accent: string;
  ink: string;
}

export interface AutoWishInput {
  occasion: OccasionId;
  mode: Mode;
  theme: AutoThemeId;
  recipient: string;
  sender: string;
  headline?: string;
  message: string;
  closingLine?: string;
  photos: AutoPhoto[];
  photoFilter?: ImageFilter;
  sound?: SoundscapeId;
  /** 'auto' picks an occasion-matched effect, 'none' disables particles, or any FX preset id */
  fxPreset?: string;
  animationStyle?: AutoAnimStyle;
  palette?: AutoPaletteOverride | null;
  envelope?: string;
  seal?: LetterSettings['seal'];
  sealColor?: string;
  scratch?: ScratchReveal;
  voiceId?: string | null;
}

/** Aspect-preserving size helper using real illustration dimensions (fallback square). */
const ART_RATIO: Record<string, number> = {
  'border.floral-corner': 1,
  'border.floral-wreath': 1,
  'border.laurel-wreath': 1,
  'border.flourish': 0.25,
  'flora.rose-posy': 1,
  'flora.bouquet-tulips': 1.18,
  'flora.sunflower': 1.15,
  'flora.daisy-stem': 1.25,
  'flora.daisy': 1,
  'flora.cosmos': 1,
  'flora.lavender': 1.45,
  'flora.forget-me-not': 1,
  'flora.rose-cream': 1,
  'leaf.eucalyptus': 1.3,
  'leaf.olive': 1.25,
  'wing.monarch': 0.85,
  'wing.blue': 0.85,
  'stamp.wax-rose': 1,
  'stamp.wax-heart': 1,
  'stamp.postage-flower': 1.15,
  'stamp.postage-heart': 1.15,
  'stamp.postmark': 0.65,
  'light.glow-gold': 1,
  'light.sparkle': 1,
  'light.stars': 0.72,
  'light.moon': 1,
  'party.bunting': 0.32,
  'party.confetti': 0.75,
};

function makeArt(asset: string, cx: number, cy: number, w: number, opts: { rot?: number; flipX?: boolean; opacity?: number; anim?: Obj['anim'] } = {}): Obj {
  const h = Math.max(40, Math.round(w * (ART_RATIO[asset] ?? 1)));
  return newAssetObject({
    id: uid('o'),
    asset,
    x: Math.round(cx - w / 2),
    y: Math.round(cy - h / 2),
    w: Math.round(w),
    h,
    rot: opts.rot ?? 0,
    flipX: opts.flipX ?? false,
    opacity: opts.opacity ?? 1,
    anim: opts.anim ?? null,
    name: asset.split('.').pop() ?? 'Decoration',
  });
}

function makeFittedText(opts: Partial<TextObj> & { text: string; x: number; y: number; w: number }): TextObj {
  const obj = newTextObject({
    id: uid('o'),
    font: 'lora',
    size: 42,
    lineHeight: 1.55,
    align: 'center',
    color: PALETTE.ink,
    ...opts,
  });
  const lay = layoutText(obj, approxMeasure);
  obj.h = Math.ceil(lay.height + (lay.lines.length > 1 ? obj.size * 0.35 : obj.size * 0.15));
  return obj;
}

function makeFx(preset: string, density: number, seedKey: string, start: number, color: string | null) {
  return { id: uid('fx'), preset, density, seed: hashSeed(seedKey) % 100000, start, color };
}

/** Builds a complete, floral-decorated, animated ProjectDoc with zero manual canvas editing required. */
export function buildAutoWish(input: AutoWishInput): ProjectDoc {
  const occ = OCCASION_BY_ID[input.occasion] ?? OCCASION_BY_ID['just-because']!;
  const baseTheme = AUTO_THEME_BY_ID[input.theme] ?? AUTO_THEMES[0]!;
  const pal = input.palette ?? null;

  const bg: Background = pal ? { kind: 'gradient', from: pal.bgFrom, to: pal.bgTo, angle: 160 } : structuredClone(baseTheme.bg);
  const border: Border = pal ? { ...baseTheme.border, color: pal.accent } : { ...baseTheme.border };
  const titleColor = pal ? pal.ink : baseTheme.titleColor;
  const inkColor = pal ? pal.ink : baseTheme.inkColor;
  const softColor = pal ? pal.ink : baseTheme.softColor;
  const accentColor = pal ? pal.accent : baseTheme.accentColor;

  const format = 'portrait';
  const { w: W, h: H } = formatSize(format);
  const recipient = input.recipient.trim();
  const sender = input.sender.trim();
  const headline = (input.headline ?? '').trim() || (recipient ? `${occ.greeting}, ${recipient}` : occ.greeting);
  const bodyText = input.message.trim() || occ.opening;
  const closingLine = (input.closingLine ?? '').trim() || (input.occasion === 'apology' ? 'Hoping we can talk,' : input.occasion === 'congratulations' || input.occasion === 'graduation' ? 'So proud of you,' : 'With love,');
  const filter = input.photoFilter ?? 'none';
  const animStyle: AutoAnimStyle = input.animationStyle ?? 'playful';
  const chosenFx = !input.fxPreset || input.fxPreset === 'auto' ? (OCCASION_DEFAULT_FX[input.occasion] ?? baseTheme.fxPreset) : input.fxPreset;
  const pageFx = (density: number, seedKey: string, start: number) =>
    chosenFx === 'none' ? [] : [makeFx(chosenFx, density, seedKey, start, chosenFx === baseTheme.fxPreset ? baseTheme.fxColor : null)];
  const titleAnim = (start: number) => newAnim(animStyle === 'playful' ? 'pop-in' : animStyle === 'dreamy' ? 'twinkle-in' : 'letter-drop', start);
  const flowerAnim = (start: number) => newAnim(animStyle === 'playful' ? 'swirl-in' : 'bloom', start);
  const accentAmbient = () => newAnim(animStyle === 'playful' ? 'wiggle' : animStyle === 'dreamy' ? 'sparkle-pulse' : 'float', 0);
  const stampAnim = () => newAnim(animStyle === 'playful' ? 'heartbeat' : 'sway', 0);
  const photos = input.photos.slice(0, 6);
  const pages: Page[] = [];

  // Choose body font size gracefully so both short notes and long heartfelt letters fit cleanly without overflow
  const bodySize = bodyText.length > 520 ? 31 : bodyText.length > 340 ? 35 : bodyText.length > 200 ? 39 : 43;
  const coverTitleSize = headline.length > 26 ? 94 : headline.length > 18 ? 112 : 132;

  // ---- Page 1: Cover / Hero (with hero photo if card/scrapbook and photo provided) ----
  const useHeroPhoto = photos.length > 0 && input.mode !== 'letter';
  const remainingPhotos = useHeroPhoto ? photos.slice(1) : photos;

  const coverObjects: Obj[] = [];
  if (baseTheme.id === 'celebration-bloom') {
    coverObjects.push(makeArt('party.bunting', W / 2, 130, W + 40, { anim: newAnim('fade', 0) }));
  } else {
    coverObjects.push(makeArt(baseTheme.cornerTop, 175, 195, 250, { rot: -10, anim: newAnim('bloom', 100) }));
    coverObjects.push(makeArt(baseTheme.cornerTop, W - 175, 195, 250, { flipX: true, rot: 10, anim: newAnim('bloom', 250) }));
  }

  if (useHeroPhoto && photos[0]) {
    const hero = photos[0];
    coverObjects.push(
      makeFittedText({
        x: 100,
        y: 190,
        w: W - 200,
        text: headline,
        font: 'chorus',
        size: coverTitleSize,
        lineHeight: 1.08,
        color: titleColor,
        role: 'title',
        anim: titleAnim(350),
      }),
    );
    coverObjects.push(
      newImageObject({
        id: uid('o'),
        x: 190,
        y: 410,
        w: 700,
        h: 720,
        rot: -1.5,
        mediaId: hero.mediaId,
        fit: 'cover',
        frame: baseTheme.frame,
        filter,
        border: baseTheme.frame === 'arch' || baseTheme.frame === 'soft' ? '#FFFDF9' : null,
        borderWidth: baseTheme.frame === 'arch' || baseTheme.frame === 'soft' ? 10 : 0,
        caption: hero.caption?.trim() || (recipient ? `For ${recipient}` : ''),
        alt: hero.caption?.trim() || 'Shared memory photo',
        shadow: true,
        anim: newAnim('photo-reveal', 700),
      }),
    );
    coverObjects.push(makeArt(baseTheme.cornerBottom, 165, H - 170, 220, { rot: -12, anim: flowerAnim(1100) }));
    coverObjects.push(makeArt(baseTheme.accentArt, W - 175, H - 220, 165, { rot: 12, anim: accentAmbient() }));
  } else {
    if (baseTheme.centerpiece === 'border.floral-wreath' || baseTheme.centerpiece === 'border.laurel-wreath') {
      coverObjects.push(makeArt(baseTheme.centerpiece, W / 2, 620, 860, { anim: flowerAnim(100) }));
      coverObjects.push(
        makeFittedText({
          x: 240,
          y: 470,
          w: W - 480,
          text: headline,
          font: 'chorus',
          size: Math.min(coverTitleSize, 114),
          lineHeight: 1.08,
          color: titleColor,
          role: 'title',
          anim: titleAnim(650),
        }),
      );
      coverObjects.push(
        makeFittedText({
          x: 260,
          y: 740,
          w: W - 520,
          text: occ.blurb,
          font: 'lora',
          size: 34,
          italic: true,
          color: softColor,
          anim: newAnim('fade', 1200),
        }),
      );
    } else {
      if (baseTheme.centerpiece === 'light.glow-gold') {
        coverObjects.push(makeArt('light.glow-gold', W / 2, 540, 820, { opacity: 0.48, anim: newAnim('sparkle-pulse', 0) }));
      } else if (baseTheme.centerpiece === 'light.stars') {
        coverObjects.push(makeArt('light.stars', W / 2, 340, 440, { anim: newAnim('sparkle-pulse', 0) }));
      } else if (baseTheme.centerpiece === 'border.flourish') {
        coverObjects.push(makeArt('border.flourish', W / 2, 420, 420, { anim: newAnim('unfold', 200) }));
      }
      coverObjects.push(
        makeFittedText({
          x: 110,
          y: 455,
          w: W - 220,
          text: headline,
          font: 'chorus',
          size: coverTitleSize,
          lineHeight: 1.08,
          color: titleColor,
          role: 'title',
          anim: titleAnim(450),
        }),
      );
      coverObjects.push(
        makeFittedText({
          x: 170,
          y: 715,
          w: W - 340,
          text: occ.blurb,
          font: 'lora',
          size: 38,
          italic: true,
          color: softColor,
          anim: newAnim('fade', 1100),
        }),
      );
    }
    coverObjects.push(makeArt(baseTheme.cornerBottom, W / 2, H - 225, 290, { anim: flowerAnim(950) }));
    coverObjects.push(makeArt(baseTheme.accentArt, W - 200, 390, 155, { rot: 12, anim: accentAmbient() }));
  }

  // In 'letter' mode, put the personal letter right on page 1 so opening the envelope immediately reveals the letter!
  const makeLetterPage = (name: string, closing: boolean): Page => {
    const objs: Obj[] = [
      makeArt(baseTheme.cornerTop, 175, 185, 225, { rot: -10, anim: flowerAnim(100) }),
      makeArt(baseTheme.stamp, W - 180, 195, 135, { rot: 8, anim: stampAnim() }),
      makeFittedText({
        x: 130,
        y: 230,
        w: W - 280,
        align: 'left',
        text: recipient ? `Dear ${recipient},` : 'Dear you,',
        font: 'chorus',
        size: 112,
        color: titleColor,
        role: 'title',
        anim: titleAnim(450),
      }),
      newShapeObject({
        id: uid('o'),
        x: 130,
        y: 380,
        w: 180,
        h: 3,
        shape: 'rect',
        fill: accentColor,
        opacity: 0.75,
        anim: newAnim('unfold', 700),
        name: 'Divider',
      }),
      makeFittedText({
        x: 130,
        y: 425,
        w: W - 260,
        align: 'left',
        text: bodyText,
        font: 'lora',
        size: bodySize,
        lineHeight: 1.62,
        color: inkColor,
        anim: newAnim('fade', 900),
      }),
      makeFittedText({
        x: 340,
        y: H - 310,
        w: W - 470,
        align: 'right',
        text: closingLine,
        font: 'lora',
        size: 36,
        italic: true,
        color: softColor,
        anim: newAnim('fade', 1700),
      }),
      makeFittedText({
        x: 320,
        y: H - 255,
        w: W - 450,
        align: 'right',
        text: sender || 'With love',
        font: 'chorus',
        size: 94,
        color: titleColor,
        role: 'signature',
        anim: newAnim('twinkle-in', 2000),
      }),
      makeArt(baseTheme.cornerBottom, 200, H - 200, 235, { rot: -10, anim: flowerAnim(1400) }),
    ];
    return {
      id: uid('pg'),
      name,
      bg: structuredClone(bg),
      border: { ...border },
      cornerRadius: 0,
      objects: objs,
      fx: pageFx(3, `${input.theme}-letter-${recipient}`, 400),
      caption: '',
      closing,
      hold: 3400,
    };
  };

  const makePhotoPages = (list: AutoPhoto[]): Page[] => {
    const out: Page[] = [];
    for (let i = 0; i < list.length; i += 2) {
      const a = list[i]!;
      const b = list[i + 1];
      const pageNum = Math.floor(i / 2) + 1;
      const objs: Obj[] = [
        makeArt(baseTheme.cornerTop, 165, 175, 210, { rot: -12, anim: newAnim('fade', 100) }),
        makeArt(baseTheme.accentArt, W - 175, 195, 150, { rot: 14, anim: newAnim('float', 0) }),
        makeFittedText({
          x: 140,
          y: 110,
          w: W - 280,
          text: pageNum === 1 ? 'Memories together' : 'More favourite moments',
          font: 'chorus',
          size: 98,
          color: titleColor,
          role: 'title',
          anim: newAnim('fade', 250),
        }),
      ];
      if (!b) {
        objs.push(
          newImageObject({
            id: uid('o'),
            x: 165,
            y: 280,
            w: 750,
            h: 800,
            rot: -1,
            mediaId: a.mediaId,
            fit: 'cover',
            frame: baseTheme.frame,
            filter,
            border: baseTheme.frame === 'arch' || baseTheme.frame === 'soft' ? '#FFFDF9' : null,
            borderWidth: baseTheme.frame === 'arch' || baseTheme.frame === 'soft' ? 10 : 0,
            caption: a.caption?.trim() || '',
            alt: a.caption?.trim() || 'Uploaded photo',
            shadow: true,
            anim: newAnim('photo-reveal', 600),
          }),
        );
      } else {
        objs.push(
          newImageObject({
            id: uid('o'),
            x: 95,
            y: 270,
            w: 445,
            h: 520,
            rot: -2.5,
            mediaId: a.mediaId,
            fit: 'cover',
            frame: 'polaroid',
            filter,
            caption: a.caption?.trim() || '',
            alt: a.caption?.trim() || 'Uploaded photo',
            shadow: true,
            anim: newAnim('photo-reveal', 550),
          }),
        );
        objs.push(
          newImageObject({
            id: uid('o'),
            x: 540,
            y: 525,
            w: 445,
            h: 520,
            rot: 2.5,
            mediaId: b.mediaId,
            fit: 'cover',
            frame: 'polaroid',
            filter,
            caption: b.caption?.trim() || '',
            alt: b.caption?.trim() || 'Uploaded photo',
            shadow: true,
            anim: newAnim('photo-reveal', 950),
          }),
        );
      }
      objs.push(makeArt(baseTheme.cornerBottom, 195, H - 180, 215, { rot: -10, anim: flowerAnim(1200) }));
      out.push({
        id: uid('pg'),
        name: `Memories ${pageNum}`,
        bg: structuredClone(bg),
        border: { ...border },
        cornerRadius: 0,
        objects: objs,
        fx: pageFx(2, `${input.theme}-photo-${pageNum}`, 600),
        caption: [a.caption, b?.caption].filter(Boolean).join(' / '),
        closing: false,
        hold: 3000,
      });
    }
    return out;
  };

  if (input.mode === 'letter') {
    pages.push(makeLetterPage('My letter', remainingPhotos.length === 0));
    pages.push(...makePhotoPages(remainingPhotos));
  } else {
    pages.push({
      id: uid('pg'),
      name: 'Cover',
      bg: structuredClone(bg),
      border: { ...border },
      cornerRadius: 0,
      objects: coverObjects,
      fx: pageFx(3, `${input.theme}-cover-${recipient}`, 350),
      caption: '',
      closing: false,
      hold: 2600,
    });
    if (input.mode === 'scrapbook') {
      pages.push(...makePhotoPages(remainingPhotos));
      pages.push(makeLetterPage('A note for you', true));
    } else {
      pages.push(makeLetterPage('A few words', remainingPhotos.length === 0));
      pages.push(...makePhotoPages(remainingPhotos));
    }
  }

  return {
    v: 1,
    title: headline.slice(0, 120),
    occasion: input.occasion,
    mode: input.mode,
    format,
    width: W,
    height: H,
    templateId: null,
    recipient: recipient.slice(0, 80),
    sender: sender.slice(0, 80),
    pages,
    letter: {
      ...defaultLetter(),
      envelope: input.envelope || baseTheme.envelope,
      seal: input.seal ?? baseTheme.seal,
      sealColor: input.sealColor ?? (pal ? pal.accent : baseTheme.sealColor),
      label: (recipient ? `For ${recipient}` : 'For you').slice(0, 80),
    },
    transition: 'page-turn',
    sound: input.sound ?? baseTheme.defaultSound,
    ...(input.scratch?.enabled
      ? {
          scratch: {
            enabled: true,
            foil: input.scratch.foil,
            label: (input.scratch.label.trim() || 'Scratch to reveal your surprise').slice(0, 80),
          },
        }
      : {}),
    ...(input.voiceId ? { voiceId: input.voiceId } : {}),
  };
}

export interface TemplatePersonalizeInput {
  recipient: string;
  sender: string;
  headline?: string;
  message?: string;
  photos: AutoPhoto[];
  photoFilter?: ImageFilter;
  sound?: SoundscapeId;
  fxPreset?: string;
  envelope?: string;
  seal?: LetterSettings['seal'];
  sealColor?: string;
  scratch?: ScratchReveal;
  voiceId?: string | null;
}

const SALUTATION_RE = /^(dear\s+[^,\n]+|my\s+(dearest|love)|to\s+my\s+family|well\s+deserved|sending\s+warmth|congratulations)\s*,?$/i;

/**
 * Takes any existing built-in template and fills in names, custom message and uploaded photos automatically.
 * Extra photos beyond the template's empty slots become matching floral photo pages appended cleanly.
 */
export function personalizeTemplate(templateDoc: ProjectDoc, input: TemplatePersonalizeInput): ProjectDoc {
  const doc = structuredClone(templateDoc);
  const recipient = input.recipient.trim();
  const sender = input.sender.trim();
  const headline = (input.headline ?? '').trim();
  const message = (input.message ?? '').trim();
  const filter = input.photoFilter ?? 'none';

  doc.recipient = recipient.slice(0, 80);
  doc.sender = sender.slice(0, 80);
  if (headline) doc.title = headline.slice(0, 120);
  else if (recipient) doc.title = `${doc.title}, ${recipient}`.slice(0, 120);
  if (recipient) doc.letter.label = `For ${recipient}`.slice(0, 80);
  if (input.envelope) doc.letter.envelope = input.envelope;
  if (input.seal) doc.letter.seal = input.seal;
  if (input.sealColor) doc.letter.sealColor = input.sealColor;
  if (input.sound) doc.sound = input.sound;
  if (input.scratch?.enabled) {
    doc.scratch = {
      enabled: true,
      foil: input.scratch.foil,
      label: (input.scratch.label.trim() || 'Scratch to reveal your surprise').slice(0, 80),
    };
  } else if (input.scratch && !input.scratch.enabled) {
    delete doc.scratch;
  }
  if (input.voiceId !== undefined) {
    if (input.voiceId) doc.voiceId = input.voiceId;
    else delete doc.voiceId;
  }
  if (input.fxPreset && input.fxPreset !== 'auto') {
    for (let pi = 0; pi < doc.pages.length; pi++) {
      const pg = doc.pages[pi]!;
      pg.fx = input.fxPreset === 'none' ? [] : [makeFx(input.fxPreset, 3, `tpl-${doc.templateId ?? 'p'}-${pi}-${input.fxPreset}`, 400, null)];
    }
  }

  let replacedTitle = false;
  let replacedBody = false;
  let photoCursor = 0;

  for (const page of doc.pages) {
    for (const o of page.objects) {
      if (o.type === 'text') {
        if (o.role === 'signature' && sender) {
          o.text = sender;
        } else if (o.role === 'title') {
          if (SALUTATION_RE.test(o.text.trim()) && recipient) {
            o.text = `Dear ${recipient},`;
          } else if (!replacedTitle && headline) {
            o.text = headline;
            replacedTitle = true;
          }
        } else if (o.role === 'body' && message && !replacedBody && o.text.length >= 60) {
          o.text = message;
          const lay = layoutText(o, approxMeasure);
          if (lay.height > o.h) o.h = Math.ceil(lay.height + o.size * 0.3);
          replacedBody = true;
        }
      } else if (o.type === 'image' && o.mediaId === '' && photoCursor < input.photos.length) {
        const pic = input.photos[photoCursor++]!;
        o.mediaId = pic.mediaId;
        o.filter = filter;
        if (pic.caption?.trim()) o.caption = pic.caption.trim();
        o.alt = pic.caption?.trim() || 'Shared memory photo';
      }
    }
  }

  // If the user uploaded photos and the template had fewer (or zero) photo slots, add matching keepsake pages!
  if (photoCursor < input.photos.length) {
    const extra = input.photos.slice(photoCursor);
    const refPage = doc.pages[doc.pages.length - 1] ?? doc.pages[0]!;
    const W = doc.width;
    const H = doc.height;
    for (let i = 0; i < extra.length; i += 2) {
      const a = extra[i]!;
      const b = extra[i + 1];
      const objs: Obj[] = [
        makeArt('border.floral-corner', 155, 165, Math.round(W * 0.2), { rot: -8, anim: newAnim('bloom', 150) }),
        makeArt('flora.rose-posy', W - 165, H - 165, Math.round(W * 0.2), { rot: 10, anim: newAnim('bloom', 750) }),
      ];
      if (!b) {
        const fw = Math.round(W * 0.68);
        const fh = Math.round(H * 0.66);
        objs.push(
          newImageObject({
            id: uid('o'),
            x: Math.round((W - fw) / 2),
            y: Math.round((H - fh) / 2),
            w: fw,
            h: fh,
            rot: -1,
            mediaId: a.mediaId,
            fit: 'cover',
            frame: 'polaroid',
            filter,
            caption: a.caption?.trim() || '',
            alt: a.caption?.trim() || 'Uploaded photo',
            shadow: true,
            anim: newAnim('photo-reveal', 450),
          }),
        );
      } else {
        const fw = Math.round(W * 0.42);
        const fh = Math.round(H * 0.46);
        objs.push(
          newImageObject({
            id: uid('o'),
            x: Math.round(W * 0.08),
            y: Math.round(H * 0.16),
            w: fw,
            h: fh,
            rot: -2.5,
            mediaId: a.mediaId,
            fit: 'cover',
            frame: 'polaroid',
            filter,
            caption: a.caption?.trim() || '',
            alt: a.caption?.trim() || 'Uploaded photo',
            shadow: true,
            anim: newAnim('photo-reveal', 450),
          }),
        );
        objs.push(
          newImageObject({
            id: uid('o'),
            x: Math.round(W * 0.5),
            y: Math.round(H * 0.36),
            w: fw,
            h: fh,
            rot: 2.5,
            mediaId: b.mediaId,
            fit: 'cover',
            frame: 'polaroid',
            filter,
            caption: b.caption?.trim() || '',
            alt: b.caption?.trim() || 'Uploaded photo',
            shadow: true,
            anim: newAnim('photo-reveal', 850),
          }),
        );
      }
      doc.pages.push({
        id: uid('pg'),
        name: `Photos ${Math.floor(i / 2) + 1}`,
        bg: structuredClone(refPage.bg),
        border: { ...defaultBorder(), ...refPage.border },
        cornerRadius: refPage.cornerRadius,
        objects: objs,
        fx: [],
        caption: [a.caption, b?.caption].filter(Boolean).join(' / ').slice(0, 300),
        closing: false,
        hold: 2800,
      });
    }
    if (doc.mode === 'card' && doc.pages.length > 1) doc.mode = 'scrapbook';
  }

  return doc;
}
