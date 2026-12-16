// Small hooks the studio uses.

import { useMemo } from 'react';
import type { RenderContext } from '../../shared/render.ts';
import { useStudio } from './context.tsx';

export { useElementSize } from '../lib/use.ts';

/** True when the keyboard focus is somewhere that typing should go to, so shortcuts must stay out of the way. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

/** Text boxes just created from a placeholder: when typing starts, the placeholder is selected so it is replaced. */
export const selectAllOnEdit = new Set<string>();

/** Where the renderer finds each of the person's pictures. `small` uses the little copies, for thumbnails. */
export function useMediaMap(small = false): RenderContext['media'] {
  const { actions } = useStudio();
  const items = actions.media.use();
  return useMemo(() => Object.fromEntries(items.map((m) => [m.id, { url: small ? m.thumbUrl : m.url, width: m.width, height: m.height }])), [items, small]);
}
