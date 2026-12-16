// A small picture of one page, for the page strip and the pages panel. It redraws a moment after the last
// change rather than on every drag, and only when that page itself changed.

import { useMemo } from 'react';
import type { ProjectDoc } from '../../shared/types.ts';
import { drawingsStore } from '../lib/catalog.ts';
import { PageSvg } from '../lib/PageSvg.tsx';
import { useDebounced } from '../lib/use.ts';
import { useMediaMap } from './hooks.ts';

export function PageThumb({ doc, index }: { doc: ProjectDoc; index: number }) {
  const drawings = drawingsStore.use();
  const media = useMediaMap(true);
  const page = doc.pages[index];
  const single = useMemo(() => (page ? { ...doc, pages: [page] } : doc), [page, doc.width, doc.height]);
  const shown = useDebounced(single, 250);
  return (
    <div className="thumb" style={{ aspectRatio: `${doc.width} / ${doc.height}` }} aria-hidden="true">
      <PageSvg doc={shown} assets={drawings} media={media} page={0} prefix={`th${index}`} />
    </div>
  );
}
