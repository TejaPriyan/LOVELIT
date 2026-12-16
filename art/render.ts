// Turns a drawing into a standalone SVG, for the preview pictures and the contact sheets.

import { resolveMarkup, slotDefaults } from '../shared/markup.ts';
import type { Draft } from './kit.ts';

/** the markup with every colour slot filled with its default */
export function resolved(d: Draft, prefix = 'p'): string {
  const defaults = slotDefaults(d.slots);
  if (d.kind === 'envelope' && d.layers) return resolveMarkup(d.layers.back + d.layers.front + d.layers.flapOuter, undefined, defaults, prefix);
  return resolveMarkup(d.markup ?? '', undefined, defaults, prefix);
}

/** an envelope with its flap open, to see the inside */
export function resolvedOpen(d: Draft, prefix = 'p'): string {
  if (!d.layers) return resolved(d, prefix);
  const defaults = slotDefaults(d.slots);
  const l = d.layers;
  const flipped = `<g transform="translate(0 ${2 * l.hingeY}) scale(1 -1)">${l.liner}</g>`;
  return resolveMarkup(l.back + flipped + l.front, undefined, defaults, prefix);
}

export function standalone(d: Draft, state: 'closed' | 'open' = 'closed', prefix = 'p'): string {
  const body = state === 'open' ? resolvedOpen(d, prefix) : resolved(d, prefix);
  // an open flap reaches above the envelope, so give the picture room for it
  const extra = state === 'open' && d.layers ? d.layers.flapH : 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${-extra} ${d.w} ${d.h + extra}" width="${d.w}" height="${d.h + extra}">${body}</svg>`;
}
