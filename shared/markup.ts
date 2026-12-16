// Illustrations are SVG fragments with two kinds of placeholder, so one drawing can be recoloured and
// placed on a page many times without its parts colliding:
//
//   {{petal}}       the colour of the slot called "petal" (the person's choice, or the default)
//   {{petal|d20}}   the same colour darkened by 20 per cent;  {{petal|l35}} lightened by 35 per cent
//   @@              replaced by a prefix that is unique to this copy, for ids (id="@@g1", url(#@@g1))
//
// The markup always comes from LOVELIT's own catalogue, never from a person's input.

import { darken, isColor, lighten } from './color.ts';

const TOKEN = /\{\{([a-z0-9-]+)(?:\|([dl])(\d{1,3}))?\}\}/g;

export function resolveMarkup(markup: string, overrides: Record<string, string> | undefined, defaults: Record<string, string>, prefix: string): string {
  const safe = prefix.replace(/[^A-Za-z0-9_-]/g, '');
  return markup
    .replace(TOKEN, (_all, key: string, mode: string | undefined, amount: string | undefined) => {
      const given = overrides?.[key];
      const base = given !== undefined && isColor(given) ? given : defaults[key] ?? '#000000';
      if (!mode || !amount) return base;
      const t = Math.min(100, Number(amount)) / 100;
      return mode === 'd' ? darken(base, t) : lighten(base, t);
    })
    .replace(/@@/g, `${safe}-`);
}

/** the slot colours an illustration starts with */
export function slotDefaults(slots: { key: string; default: string }[]): Record<string, string> {
  return Object.fromEntries(slots.map((s) => [s.key, s.default]));
}
