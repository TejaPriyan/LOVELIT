// The fonts LOVELIT ships with. Every family is open-licensed and self-hosted as WOFF in
// public/fonts, with its licence in public/fonts/licenses. They are what was available when the
// project was built; the families named in the original brief (Cormorant Garamond, DM Sans, Caveat,
// Dancing Script, ...) could not be downloaded there. To add a family: put its WOFF files in
// public/fonts and add one entry below. Nothing else needs to change.
//
// Only real faces are listed. A weight or style that has no file is not offered in the studio,
// so the browser never fakes a bold or an italic.

export type FontKind = 'serif' | 'sans' | 'script' | 'mono';

export interface FontFaceDef {
  /** a single weight, or the range a variable font covers */
  weight: number | [number, number];
  italic: boolean;
  file: string;
}

export interface FontDef {
  key: string;
  /** the name used in @font-face and in exported SVG */
  family: string;
  label: string;
  kind: FontKind;
  /** CSS fallback stack after the family itself */
  fallback: string;
  faces: FontFaceDef[];
  /** vertical metrics in em, from the font's own tables */
  asc: number;
  desc: number;
  /** typical width of a letter in em (the whole advance of a character, for a monospaced face), fitted to what a browser measures with scripts/measure-fonts.ts; used only when a real measurement is unavailable */
  avg: number;
  note: string;
}

// the rupee sign is only in the sans, so every stack ends with it before the generic family
const SERIF_TAIL = "'Lovelit Sans', Georgia, 'Times New Roman', serif";
const SANS_TAIL = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

export const FONTS: FontDef[] = [
  {
    key: 'pagella',
    family: 'Pagella',
    label: 'Pagella',
    kind: 'serif',
    fallback: SERIF_TAIL,
    faces: [
      { weight: 400, italic: false, file: 'pagella.woff' },
      { weight: 400, italic: true, file: 'pagella-italic.woff' },
    ],
    asc: 0.726,
    desc: 0.281,
    avg: 0.52,
    note: 'A classic book serif for titles and letters',
  },
  {
    key: 'lora',
    family: 'Lora',
    label: 'Lora',
    kind: 'serif',
    fallback: SERIF_TAIL,
    faces: [
      { weight: [400, 700], italic: false, file: 'lora.woff' },
      { weight: [400, 700], italic: true, file: 'lora-italic.woff' },
    ],
    asc: 1.006,
    desc: 0.274,
    avg: 0.547,
    note: 'A soft, brushed serif that reads well in long letters',
  },
  {
    key: 'chorus',
    family: 'Chorus',
    label: 'Chorus',
    kind: 'script',
    fallback: "'Pagella', Georgia, serif",
    faces: [{ weight: 400, italic: false, file: 'chorus.woff' }],
    asc: 1.027,
    desc: 0.288,
    avg: 0.4,
    note: 'Calligraphy for names, greetings and signatures',
  },
  {
    key: 'adventor',
    family: 'Adventor',
    label: 'Adventor',
    kind: 'sans',
    fallback: `'Lovelit Sans', ${SANS_TAIL}`,
    faces: [{ weight: 400, italic: false, file: 'adventor.woff' }],
    asc: 0.739,
    desc: 0.192,
    avg: 0.571,
    note: 'Round and geometric, friendly at large sizes',
  },
  {
    key: 'sans',
    family: 'Lovelit Sans',
    label: 'Lovelit Sans',
    kind: 'sans',
    fallback: SANS_TAIL,
    faces: [
      { weight: 400, italic: false, file: 'lovelit-sans.woff' },
      { weight: 400, italic: true, file: 'lovelit-sans-italic.woff' },
      { weight: 700, italic: false, file: 'lovelit-sans-bold.woff' },
    ],
    asc: 0.952,
    desc: 0.2686,
    avg: 0.462,
    note: 'A warm, quiet sans for captions and small details',
  },
  {
    key: 'cursor',
    family: 'Typewriter',
    label: 'Typewriter',
    kind: 'mono',
    fallback: "'Courier New', Courier, monospace",
    faces: [{ weight: 400, italic: false, file: 'cursor.woff' }],
    asc: 0.951,
    desc: 0.25,
    avg: 0.6,
    note: 'Typewriter letters, lovely with the typing animation',
  },
];

export const FONT_BY_KEY: Record<string, FontDef> = Object.fromEntries(FONTS.map((f) => [f.key, f]));
export const DEFAULT_FONT = 'pagella';
export const DEFAULT_BODY_FONT = 'lora';
export const UI_FONT = 'sans';

export function fontDef(key: string): FontDef {
  return FONT_BY_KEY[key] ?? (FONT_BY_KEY[DEFAULT_FONT] as FontDef);
}

export function fontStack(key: string): string {
  const f = fontDef(key);
  return `'${f.family}', ${f.fallback}`;
}

function covers(face: FontFaceDef, weight: number): boolean {
  return Array.isArray(face.weight) ? weight >= face.weight[0] && weight <= face.weight[1] : face.weight === weight;
}

/** the face the browser will use for this weight and style, if one exists */
export function faceFor(key: string, weight: number, italic: boolean): FontFaceDef | null {
  const f = fontDef(key);
  return f.faces.find((x) => x.italic === italic && covers(x, weight)) ?? null;
}

/** can this family be set bold (700) in the current style? Turning bold off is always possible. */
export const canBold = (key: string, italic: boolean): boolean => faceFor(key, 700, italic) !== null;

/** can this family be set italic at the current weight? Turning italic off is always possible. */
export const canItalic = (key: string, weight: number): boolean => faceFor(key, weight, true) !== null;

/** the closest weight and style that really exist, used when a font is switched */
export function nearestStyle(key: string, weight: number, italic: boolean): { weight: number; italic: boolean } {
  if (faceFor(key, weight, italic)) return { weight, italic };
  if (faceFor(key, weight, false)) return { weight, italic: false };
  if (faceFor(key, 400, italic)) return { weight: 400, italic };
  return { weight: 400, italic: false };
}

/** @font-face rules for every face, served from `base` (for example "/fonts/") */
export function fontFaceCss(base = '/fonts/'): string {
  const rules: string[] = [];
  for (const f of FONTS) {
    for (const face of f.faces) {
      const w = Array.isArray(face.weight) ? `${face.weight[0]} ${face.weight[1]}` : String(face.weight);
      rules.push(`@font-face{font-family:'${f.family}';font-style:${face.italic ? 'italic' : 'normal'};font-weight:${w};font-display:swap;src:url('${base}${face.file}') format('woff')}`);
    }
  }
  return rules.join('\n');
}

/** the CSS `font` shorthand for canvas measuring and loading */
export function cssFont(key: string, weight: number, italic: boolean, sizePx: number): string {
  return `${italic ? 'italic ' : ''}${weight} ${sizePx}px ${fontStack(key)}`;
}
