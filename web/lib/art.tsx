// Small pieces for showing illustrations: a drawing drawn inline (so its colours can follow the page), and
// the catalogue's ready-made preview picture for places that only need to show what something looks like.

import { useMemo } from 'react';
import { resolveMarkup, slotDefaults } from '../../shared/markup.ts';
import type { AssetMeta, EmbeddedAsset } from '../../shared/types.ts';

export interface ArtProps {
  asset: EmbeddedAsset;
  /** overrides for the drawing's colour slots */
  colors?: Record<string, string>;
  /** keeps this drawing's gradient and clip ids apart from others on the page */
  uid: string;
  className?: string;
  /** a description for screen readers; leave out when the drawing is only decoration */
  label?: string;
  flip?: boolean;
}

/** One illustration, drawn inline. Decoration unless a `label` is given. */
export function Art({ asset, colors, uid, className, label, flip }: ArtProps) {
  const inner = useMemo(() => {
    const defaults = slotDefaults(asset.slots);
    if (asset.kind === 'envelope' && asset.layers) {
      const parts = [asset.layers.back, asset.layers.front, asset.layers.flapOuter].map((x) => `<g>${x}</g>`).join('');
      return resolveMarkup(parts, colors, defaults, uid);
    }
    return resolveMarkup(asset.markup ?? '', colors, defaults, uid);
  }, [asset, colors, uid]);
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };
  return (
    <svg
      className={className}
      viewBox={`0 0 ${asset.w} ${asset.h}`}
      xmlns="http://www.w3.org/2000/svg"
      focusable="false"
      style={flip ? { transform: 'scaleX(-1)' } : undefined}
      {...a11y}
      dangerouslySetInnerHTML={{ __html: inner }}
    />
  );
}

export interface PreviewProps {
  asset: Pick<AssetMeta, 'previewUrl' | 'name' | 'w' | 'h'>;
  className?: string;
  /** set when the picture adds meaning; otherwise it is hidden from screen readers */
  decorative?: boolean;
  size?: number;
  eager?: boolean;
}

/** The small picture of an illustration from the catalogue. */
export function Preview({ asset, className, decorative = false, size, eager = false }: PreviewProps) {
  const ratio = asset.w && asset.h ? asset.w / asset.h : 1;
  const h = size ?? 160;
  return (
    <img
      className={className}
      src={asset.previewUrl}
      alt={decorative ? '' : asset.name}
      width={Math.round(h * ratio)}
      height={h}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
    />
  );
}
