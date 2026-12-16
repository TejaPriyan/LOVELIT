// What a stored or published project document may contain. Everything a browser sends is validated
// here before it is saved: numbers are finite and bounded, text has a length, colours are real
// colours, fonts and effects exist, and unknown keys are dropped. A project that passes can be
// drawn by the viewer without any further trust in the sender.

import { z } from 'zod';
import { COLOR_PATTERN } from '../shared/color.ts';
import { FONT_BY_KEY } from '../shared/fonts.ts';
import { ID_PATTERN } from '../shared/ids.ts';
import { LIMITS } from '../shared/scene.ts';
import { PRESET_BY_ID } from '../shared/anim.ts';
import { PATTERN_BY_ID, TEXTURE_BY_ID } from '../shared/backgrounds.ts';
import { MAX_SIDE, MIN_SIDE } from '../shared/formats.ts';
import { OCCASION_BY_ID } from '../shared/occasions.ts';
import type { ProjectDoc } from '../shared/types.ts';

export const MAX_DOC_BYTES = LIMITS.MAX_DOC_BYTES;
export const MAX_PAGES = LIMITS.MAX_PAGES;
export const MAX_OBJECTS_PER_PAGE = LIMITS.MAX_OBJECTS_PER_PAGE;

const id = z.string().regex(ID_PATTERN, 'Invalid id.');
const color = z.string().regex(COLOR_PATTERN, 'Colours must look like #C98799.');
const num = (min: number, max: number) => z.number().finite().min(min).max(max);
const coord = num(-LIMITS.COORD, LIMITS.COORD);
const length = num(1, LIMITS.COORD);
const str = (max: number) => z.string().max(max);

const anim = z.object({
  preset: z.string().max(40).refine((p) => p in PRESET_BY_ID, 'That animation does not exist.'),
  start: num(0, 600_000),
  duration: num(0, 120_000),
  ease: z.enum(['linear', 'out', 'inOut', 'spring']),
  direction: z.enum(['up', 'down', 'left', 'right']),
});

const base = {
  id,
  x: coord,
  y: coord,
  w: length,
  h: length,
  rot: num(-3600, 3600),
  opacity: num(0, 1),
  locked: z.boolean(),
  hidden: z.boolean(),
  name: str(80),
  shadow: z.boolean(),
  anim: anim.nullable(),
};

const textObj = z.object({
  ...base,
  type: z.literal('text'),
  text: str(LIMITS.MAX_TEXT_CHARS),
  font: z.string().refine((k) => k in FONT_BY_KEY, 'That font is not available.'),
  size: num(4, 1200),
  weight: z.number().int().min(100).max(900),
  italic: z.boolean(),
  color,
  align: z.enum(['left', 'center', 'right']),
  letterSpacing: num(-200, 1000),
  lineHeight: num(0.6, 4),
  fill: color.nullable(),
  padding: num(0, 400),
  radius: num(0, 1000),
  role: z.enum(['body', 'title', 'signature', 'date', 'location', 'caption']),
});

const imageObj = z.object({
  ...base,
  type: z.literal('image'),
  mediaId: z.union([z.literal(''), id]),
  fit: z.enum(['cover', 'contain']),
  zoom: num(1, 8),
  panX: num(-1, 1),
  panY: num(-1, 1),
  frame: z.enum(['none', 'polaroid', 'round', 'arch', 'soft', 'tape']),
  filter: z.enum(['none', 'warm', 'vintage', 'bw', 'dreamy', 'golden']).optional(),
  border: color.nullable(),
  borderWidth: num(0, 120),
  radius: num(0, 1000),
  caption: str(200),
  alt: str(300),
});

const assetObj = z.object({
  ...base,
  type: z.literal('asset'),
  asset: z.string().regex(/^[a-z0-9.-]{1,60}$/, 'Invalid illustration.'),
  flipX: z.boolean(),
  colors: z.record(z.string().regex(/^[a-z0-9-]{1,30}$/), color).refine((r) => Object.keys(r).length <= 16, 'Too many colour overrides.'),
});

const shapeObj = z.object({
  ...base,
  type: z.literal('shape'),
  shape: z.enum(['rect', 'ellipse', 'heart', 'star', 'line', 'arch', 'blob']),
  fill: color.nullable(),
  stroke: color.nullable(),
  strokeWidth: num(0, 200),
  radius: num(0, 1000),
});

const obj = z.discriminatedUnion('type', [textObj, imageObj, assetObj, shapeObj]);

const background = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('solid'), color }),
  z.object({ kind: z.literal('gradient'), from: color, to: color, angle: num(-360, 360) }),
  z.object({ kind: z.literal('texture'), id: z.string().refine((t) => t in TEXTURE_BY_ID, 'That texture does not exist.'), base: color, strength: num(0, 1) }),
  z.object({ kind: z.literal('pattern'), id: z.string().refine((p) => p in PATTERN_BY_ID, 'That pattern does not exist.'), color, base: color, scale: num(0.3, 4) }),
  z.object({ kind: z.literal('image'), mediaId: z.union([z.literal(''), id]), fit: z.enum(['cover', 'contain']), dim: num(0, 0.8) }),
]);

const border = z.object({ style: z.enum(['none', 'line', 'double', 'dashed', 'dotted']), color, width: num(0, 80), inset: num(0, 400) });

const fx = z.object({
  id,
  preset: z.string().max(40).refine((p) => PRESET_BY_ID[p]?.kind === 'fx', 'That effect does not exist.'),
  density: num(1, 5),
  seed: z.number().int().min(0).max(2 ** 31),
  start: num(0, 600_000),
  color: color.nullable(),
});

const page = z.object({
  id,
  name: str(60),
  bg: background,
  border,
  cornerRadius: num(0, 400),
  objects: z.array(obj).max(MAX_OBJECTS_PER_PAGE, `A page can hold at most ${MAX_OBJECTS_PER_PAGE} items.`),
  fx: z.array(fx).max(6),
  caption: str(300),
  closing: z.boolean(),
  hold: num(0, 60_000),
});

export const docSchema = z.object({
  v: z.literal(1),
  title: str(LIMITS.MAX_TITLE_CHARS),
  occasion: z.string().refine((o) => o in OCCASION_BY_ID, 'Choose one of the listed occasions.'),
  mode: z.enum(['card', 'letter', 'scrapbook']),
  format: z.enum(['square', 'portrait', 'landscape', 'story', 'custom']),
  width: num(MIN_SIDE, MAX_SIDE),
  height: num(MIN_SIDE, MAX_SIDE),
  templateId: z.string().max(60).nullable(),
  recipient: str(80),
  sender: str(80),
  pages: z.array(page).min(1, 'A project needs at least one page.').max(MAX_PAGES, `A project can have at most ${MAX_PAGES} pages.`),
  letter: z.object({
    envelope: z.string().regex(/^[a-z0-9.-]{1,60}$/),
    colors: z.record(z.string().regex(/^[a-z0-9-]{1,30}$/), color).refine((r) => Object.keys(r).length <= 16),
    seal: z.enum(['heart', 'wax', 'flower', 'none']),
    sealColor: color,
    label: str(80),
  }),
  transition: z.enum(['page-turn', 'fade', 'slide']),
  sound: z
    .enum([
      'none',
      'music-box',
      'warm-piano',
      'starlight-chimes',
      'garden-breeze',
      'birthday-box',
      'rain-piano',
      'warm-guitar',
      'lullaby-bells',
    ])
    .optional(),
  scratch: z
    .object({
      enabled: z.boolean(),
      foil: z.enum(['gold', 'rose', 'silver']),
      label: str(100),
    })
    .optional(),
  voiceId: z.union([z.literal(''), z.string().regex(/^v_[A-Za-z0-9_-]{4,32}$/, 'Invalid voice note id.')]).nullable().optional(),
});

export type ValidDoc = z.infer<typeof docSchema>;

/** Parses a document and enforces the size limit. Returns the cleaned document and its JSON. */
export function parseDoc(input: unknown): { doc: ProjectDoc; json: string } {
  const r = docSchema.safeParse(input);
  if (!r.success) {
    const issue = r.error.issues[0];
    const where = issue && issue.path.length ? ` (${issue.path.slice(0, 5).join(' > ')})` : '';
    const err = new Error(`${issue?.message ?? 'This project is not valid.'}${where}`);
    err.name = 'DocInvalid';
    throw err;
  }
  const json = JSON.stringify(r.data);
  if (Buffer.byteLength(json) > MAX_DOC_BYTES) {
    const err = new Error('This project is too large to save. Remove a few items or pictures and try again.');
    err.name = 'DocTooLarge';
    throw err;
  }
  return { doc: r.data as ProjectDoc, json };
}
