// What counts as an emoji or a pictograph in this project, where none are allowed. The file scan
// (tests/unit/no-emoji.test.ts) and the page scan in the browser journeys use the same definition.
//
// Characters are built from code points, so this file contains no emoji itself.

const ch = (...codes: number[]) => String.fromCodePoint(...codes);
const VARIATION_SELECTOR = ch(0xfe0f);
const JOINER = ch(0x200d);

const range = (from: number, to: number) => `${ch(from)}-${ch(to)}`;
/**
 * Whole symbol blocks, not only what a given Unicode version marks as emoji: Miscellaneous Symbols,
 * Dingbats, Miscellaneous Symbols and Arrows, the emoji planes, and the tag characters. A star or a
 * check mark drawn as text counts as a pictograph here even when it is not formally an emoji.
 */
const BLOCKS = [range(0x2600, 0x27bf), range(0x2b00, 0x2bff), range(0x1f000, 0x1faff), range(0xe0020, 0xe007f)].join('');

/** emoji, the invisible characters that build emoji sequences, and the other pictographs */
export const PICTOGRAPH = new RegExp(`[${VARIATION_SELECTOR}${JOINER}${BLOCKS}]|${String.raw`\p{Extended_Pictographic}|\p{Emoji_Presentation}`}`, 'gu');

/** the copyright, registered and trademark signs are ordinary legal punctuation */
export const ALLOWED = new Set([ch(0xa9), ch(0xae), ch(0x2122)]);

/** every disallowed pictograph in a piece of text, as written like U+2605 */
export function pictographsIn(text: string): string[] {
  const found: string[] = [];
  for (const m of text.matchAll(PICTOGRAPH)) {
    if (!ALLOWED.has(m[0])) found.push(`U+${(m[0].codePointAt(0) as number).toString(16).toUpperCase().padStart(4, '0')}`);
  }
  return found;
}
