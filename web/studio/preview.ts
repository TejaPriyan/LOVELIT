// Playing a page's animation inside the studio. The clock lives in the studio's screen state (`ui.t`); while it
// is anything other than REST the canvas shows the page at that moment and stops accepting edits.

import { pageDuration } from '../../shared/anim.ts';
import { REST } from '../../shared/render.ts';
import type { Page } from '../../shared/types.ts';
import type { Store } from '../lib/store.ts';
import type { UiState } from './context.tsx';

let frame = 0;

/** Go back to the finished page and the editing tools. */
export function stopPreview(ui: Store<UiState>): void {
  cancelAnimationFrame(frame);
  ui.set((s) => (s.playing || s.t !== REST ? { ...s, playing: false, t: REST } : s));
}

/** Play the page from the beginning, once. */
export function playPreview(ui: Store<UiState>, page: Page): void {
  cancelAnimationFrame(frame);
  const end = pageDuration(page);
  const start = performance.now();
  ui.set((s) => ({ ...s, playing: true, t: 0 }));
  const step = (now: number) => {
    const elapsed = now - start;
    if (elapsed >= end) {
      ui.set((s) => ({ ...s, playing: false, t: REST }));
      return;
    }
    ui.set((s) => ({ ...s, t: elapsed }));
    frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
}

/** Show the page at one moment (the slider under the timeline). */
export function scrubPreview(ui: Store<UiState>, ms: number): void {
  cancelAnimationFrame(frame);
  ui.set((s) => ({ ...s, playing: false, t: Math.max(0, ms) }));
}
