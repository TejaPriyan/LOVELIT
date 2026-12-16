// One template in a list: its real preview picture, its name, and what kind of gift it makes.

import type { TemplateMeta } from '../../shared/types.ts';
import { Icon } from '../lib/icons.tsx';
import { Link } from '../lib/router.tsx';

export const MODE_LABEL: Record<TemplateMeta['mode'], string> = { card: 'Card', letter: 'Letter', scrapbook: 'Scrapbook' };

export function TemplateCard({ t, owned = false, compact = false, allFree = false }: { t: TemplateMeta; owned?: boolean; compact?: boolean; allFree?: boolean }) {
  const locked = !allFree && t.tier === 'premium' && !owned;
  return (
    <Link to={`/templates/${encodeURIComponent(t.id)}`} className={compact ? 'tcard tcard-compact' : 'tcard'}>
      <span className="tcard-frame" style={{ aspectRatio: `${t.width} / ${t.height}` }}>
        <img src={t.previewUrl} alt={`${t.name}, a ${MODE_LABEL[t.mode].toLowerCase()} template`} width={t.width} height={t.height} loading="lazy" decoding="async" />
        {!allFree && t.tier === 'premium' ? (
          <span className="badge badge-premium tcard-badge">
            <Icon name={locked ? 'lock' : 'check'} size={13} />
            {locked ? 'Premium' : 'Owned'}
          </span>
        ) : null}
      </span>
      <span className="tcard-name">{t.name}</span>
      <span className="tcard-meta">
        {MODE_LABEL[t.mode]}
        {t.animated ? ', animated' : ''}
        {t.pages > 1 ? `, ${t.pages} pages` : ''}
      </span>
    </Link>
  );
}
