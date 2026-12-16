// A page of a project as a picture. The studio canvas, the viewer, the thumbnails and the demos all draw
// through this one component, which calls the shared renderer (shared/render.ts) with the browser's own
// font measuring. It draws again when fonts finish loading, so lines break where the real letters need.

import { useMemo } from 'react';
import { REST, renderEnvelopeSvg, renderPageSvg, type RenderContext, type SceneEnvelopeState } from '../../shared/render.ts';
import type { EmbeddedAsset, ProjectDoc } from '../../shared/types.ts';
import { canvasMeasure, useFontsVersion } from './draw.ts';

export const textureUrl = (id: string): string => `/textures/${encodeURIComponent(id)}.png`;

export interface PageSvgProps {
  doc: ProjectDoc;
  assets: Record<string, EmbeddedAsset>;
  /** where each picture can be loaded from */
  media?: RenderContext['media'];
  page?: number;
  /** a moment in the page's animation, in milliseconds; leave out for the finished page */
  t?: number;
  mode?: 'view' | 'edit';
  /** keeps the ids of this picture apart from others on the same page */
  prefix: string;
  className?: string;
  /** read out by screen readers */
  label?: string;
  /** set false when continuous page FX are drawn on a separate 60fps canvas layer */
  includeFx?: boolean;
}

const EMPTY = {};

export function contextFor(doc: ProjectDoc, assets: Record<string, EmbeddedAsset>, media: RenderContext['media'], prefix: string, mode: 'view' | 'edit', includeFx = true): RenderContext {
  return { doc, assets, media, measure: canvasMeasure, textureUrl, prefix, mode, includeFx };
}

export function PageSvg({ doc, assets, media = EMPTY, page = 0, t = REST, mode = 'view', prefix, className, label, includeFx = true }: PageSvgProps) {
  const fonts = useFontsVersion();
  const svg = useMemo(
    () => renderPageSvg(contextFor(doc, assets, media, prefix, mode, includeFx), page, t),
    // fonts: draw again once the real letters are available
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [doc, assets, media, page, t, mode, prefix, fonts, includeFx],
  );
  return <div className={className ? `page-svg ${className}` : 'page-svg'} role="img" aria-label={label ?? doc.title} dangerouslySetInnerHTML={{ __html: svg }} />;
}

export interface EnvelopeSvgProps {
  doc: ProjectDoc;
  assets: Record<string, EmbeddedAsset>;
  media?: RenderContext['media'];
  state: SceneEnvelopeState;
  camera?: { x: number; y: number; w: number; h: number };
  prefix: string;
  className?: string;
  label?: string;
}

export function EnvelopeSvg({ doc, assets, media = EMPTY, state, camera, prefix, className, label }: EnvelopeSvgProps) {
  const fonts = useFontsVersion();
  const svg = useMemo(
    () => renderEnvelopeSvg(contextFor(doc, assets, media, prefix, 'view'), state, camera),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [doc, assets, media, state.flap, state.rise, state.fill, camera?.x, camera?.y, camera?.w, camera?.h, prefix, fonts],
  );
  return <div className={className ? `page-svg ${className}` : 'page-svg'} role="img" aria-label={label ?? 'An envelope that opens to show a letter'} dangerouslySetInnerHTML={{ __html: svg }} />;
}
