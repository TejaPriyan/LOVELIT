// The page that scripts/template-previews.ts loads in a browser. It draws one template page, or the closed
// envelope of a letter, with the same renderer and fonts the app uses, then waits for the browser to finish.
// It is bundled on the fly and never served by the app.

import { renderEnvelopeSvg, renderPageSvg, REST, type RenderContext } from '../shared/render.ts';
import type { ProjectDoc } from '../shared/types.ts';
import { canvasMeasure, loadFontsFor } from '../web/lib/draw.ts';

export interface PreviewJob {
  doc: ProjectDoc;
  assets: RenderContext['assets'];
  /** which page to draw (ignored for an envelope) */
  page: number;
  /** "page" draws the page as it ends up; "envelope" draws the envelope of a letter, part way open */
  kind: 'page' | 'envelope';
  width: number;
  /** "edit" also draws the places where a photo goes, so a template that is built around photos does not look empty */
  mode?: 'view' | 'edit';
  /** a moment in the page's animation in milliseconds; omit for the finished page */
  at?: number;
}

declare global {
  interface Window {
    __preview: { draw: (job: PreviewJob) => Promise<{ width: number; height: number; fontsReady: boolean }> };
  }
}

window.__preview = {
  async draw(job) {
    const fontsReady = await loadFontsFor(job.doc, 8000);
    const ctx: RenderContext = {
      doc: job.doc,
      assets: job.assets,
      media: {},
      measure: canvasMeasure,
      textureUrl: (id) => `/textures/${id}.png`,
      prefix: 'pv',
      mode: job.mode ?? 'view',
    };
    const svg = job.kind === 'envelope' ? renderEnvelopeSvg(ctx, { flap: 1, rise: 0.5, fill: 0 }) : renderPageSvg(ctx, job.page, job.at ?? REST);
    const stage = document.getElementById('stage') as HTMLElement;
    stage.style.width = `${job.width}px`;
    stage.innerHTML = svg;
    const el = stage.querySelector('svg') as SVGSVGElement;
    el.style.display = 'block';
    el.style.width = '100%';
    el.style.height = 'auto';
    // textures are images inside the picture: wait until the browser has them
    await Promise.all(
      [...el.querySelectorAll('image')].map(
        (img) =>
          new Promise<void>((resolve) => {
            const src = img.getAttribute('href') ?? '';
            if (!src) return resolve();
            const probe = new Image();
            probe.onload = () => resolve();
            probe.onerror = () => resolve();
            probe.src = src;
          }),
      ),
    );
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const box = stage.getBoundingClientRect();
    return { width: Math.round(box.width), height: Math.round(box.height), fontsReady };
  },
};
