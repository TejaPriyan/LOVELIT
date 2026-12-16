// One template: a live preview of every page (drawn by the same engine as the studio), what it is, and the
// button that starts a project from it. A premium template the person does not own shows its picture and
// says what unlocks it; the server refuses to hand over its design until it is bought.

import { useEffect, useMemo, useRef, useState } from 'react';
import { pageDuration } from '../../shared/anim.ts';
import { occasionLabel } from '../../shared/occasions.ts';
import { REST } from '../../shared/render.ts';
import { usedAssetIds } from '../../shared/scene.ts';
import type { ProjectDoc } from '../../shared/types.ts';
import { api, isApiError, messageOf } from '../lib/api.ts';
import { drawingsStore, loadDrawings, useCatalog } from '../lib/catalog.ts';
import { loadFontsFor } from '../lib/draw.ts';
import { Icon } from '../lib/icons.tsx';
import { PageSvg } from '../lib/PageSvg.tsx';
import { Link, navigate } from '../lib/router.tsx';
import { refreshSession, sessionStore } from '../lib/session.ts';
import { toast } from '../lib/toast.tsx';
import type { CreateProjectBody, ProjectFull } from '../lib/types.ts';
import { useDocumentTitle, useLoad, useReducedMotion } from '../lib/use.ts';
import { MODE_LABEL, TemplateCard } from './TemplateCard.tsx';

/** Starts a project from a template and opens it in the studio. Shared by the detail page and the chooser. */
export async function startProject(body: CreateProjectBody): Promise<void> {
  try {
    const project = await api.post<ProjectFull>('/api/projects', body);
    navigate(`/studio/${project.id}`);
  } catch (e) {
    toast.error(messageOf(e));
    throw e;
  }
}

function Preview({ doc }: { doc: ProjectDoc }) {
  const drawings = drawingsStore.use();
  const reduced = useReducedMotion();
  const [page, setPage] = useState(0);
  const [t, setT] = useState<number>(REST);
  const raf = useRef(0);

  useEffect(() => {
    void loadDrawings(usedAssetIds(doc));
    void loadFontsFor(doc);
  }, [doc]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const play = () => {
    cancelAnimationFrame(raf.current);
    const end = pageDuration(doc.pages[page] as ProjectDoc['pages'][number]);
    const start = performance.now();
    const step = (now: number) => {
      const el = now - start;
      if (el >= end) {
        setT(REST);
        return;
      }
      setT(el);
      raf.current = requestAnimationFrame(step);
    };
    setT(0);
    raf.current = requestAnimationFrame(step);
  };
  const go = (n: number) => {
    cancelAnimationFrame(raf.current);
    setT(REST);
    setPage(Math.max(0, Math.min(doc.pages.length - 1, n)));
  };
  const animated = doc.pages[page]?.objects.some((o) => o.anim) || (doc.pages[page]?.fx.length ?? 0) > 0;
  return (
    <div className="detail-preview">
      <div className="detail-page" style={{ aspectRatio: `${doc.width} / ${doc.height}` }}>
        <PageSvg doc={doc} assets={drawings} page={page} t={t} prefix="detail" label={`${doc.title}, page ${page + 1} of ${doc.pages.length}`} />
      </div>
      <div className="detail-controls">
        <button type="button" className="icon-button" aria-label="Previous page" disabled={page === 0} onClick={() => go(page - 1)}>
          <Icon name="left" />
        </button>
        <span className="muted small" aria-live="polite">
          Page {page + 1} of {doc.pages.length}
        </span>
        <button type="button" className="icon-button" aria-label="Next page" disabled={page >= doc.pages.length - 1} onClick={() => go(page + 1)}>
          <Icon name="right" />
        </button>
        {animated && !reduced ? (
          <button type="button" className="btn btn-quiet btn-small" onClick={play}>
            <Icon name="play" size={16} /> Play the animation
          </button>
        ) : null}
      </div>
    </div>
  );
}

export default function TemplateDetail({ id }: { id: string }) {
  const cat = useCatalog();
  const session = sessionStore.use();
  const allFree = Boolean(session.payload?.capabilities.allFree);
  const meta = cat.templateById.get(id);
  useDocumentTitle(meta?.name ?? 'Template');
  const owned = meta ? allFree || meta.tier === 'free' || (meta.collection !== null && session.entitlements.includes(meta.collection)) : false;
  const full = useLoad(
    async (signal) => {
      if (!meta || !owned) return null;
      return api.get<{ doc: ProjectDoc }>(`/api/templates/${encodeURIComponent(id)}`, { signal });
    },
    [id, owned, meta?.id],
  );
  const [busy, setBusy] = useState(false);
  const related = useMemo(() => (meta ? (cat.data?.templates ?? []).filter((t) => t.id !== meta.id && t.occasions.some((o) => meta.occasions.includes(o))).slice(0, 4) : []), [cat.data, meta]);

  if (cat.status === 'failed') {
    return (
      <div className="container page">
        <div className="state" role="alert">
          <p>This template could not be loaded. Check your connection and reload the page.</p>
        </div>
      </div>
    );
  }
  if (cat.status !== 'ready') {
    return (
      <div className="container page">
        <div className="state" role="status">
          <span className="spinner" aria-hidden="true" />
        </div>
      </div>
    );
  }
  if (!meta) {
    return (
      <div className="container page">
        <div className="state">
          <h1>That template is not here</h1>
          <p>It may have been renamed. Browse the gallery to find it again.</p>
          <Link to="/templates" className="btn btn-primary">
            See all templates
          </Link>
        </div>
      </div>
    );
  }

  const use = async () => {
    setBusy(true);
    try {
      await startProject({ templateId: meta.id, occasion: meta.occasions[0], mode: meta.mode });
    } catch (e) {
      if (isApiError(e) && e.status === 402) await refreshSession().catch(() => {});
      setBusy(false);
    }
  };

  return (
    <div className="container page">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/templates">Templates</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{meta.name}</span>
      </nav>
      <div className="detail">
        {owned && full.data?.doc ? (
          <Preview doc={full.data.doc} />
        ) : (
          <div className="detail-preview">
            <div className="detail-page" style={{ aspectRatio: `${meta.width} / ${meta.height}` }}>
              <img src={meta.previewUrl} alt={`${meta.name}, preview of the first page`} width={meta.width} height={meta.height} />
            </div>
            {owned && full.loading ? (
              <p className="muted small" role="status">
                Loading every page
              </p>
            ) : null}
          </div>
        )}
        <div className="detail-info">
          <h1>{meta.name}</h1>
          <p className="lede">{meta.blurb}</p>
          <ul className="facts">
            <li>
              <Icon name={meta.mode === 'letter' ? 'envelope' : meta.mode === 'scrapbook' ? 'pages' : 'paper'} size={18} /> {MODE_LABEL[meta.mode]}
            </li>
            <li>
              <Icon name="layers" size={18} /> {meta.pages} {meta.pages === 1 ? 'page' : 'pages'}
            </li>
            {meta.animated ? (
              <li>
                <Icon name="sparkle" size={18} /> Animated
              </li>
            ) : null}
            <li>
              <Icon name="gift" size={18} /> {allFree || meta.tier === 'free' ? 'Free' : 'Premium'}
            </li>
          </ul>
          <div className="swatches" role="img" aria-label={`Colours used: ${meta.palette.join(', ')}`}>
            {meta.palette.map((c) => (
              <span key={c} style={{ background: c }} />
            ))}
          </div>
          <div className="chip-row">
            {meta.occasions.map((o) => (
              <Link key={o} className="chip" to={`/templates?occasion=${o}`}>
                {occasionLabel(o)}
              </Link>
            ))}
          </div>
          <div className="detail-actions">
            {owned ? (
              <>
                <Link to={`/quick?template=${encodeURIComponent(meta.id)}`} className="btn btn-primary btn-large">
                  <Icon name="sparkle" size={18} /> Quick personalize (no editing)
                </Link>
                <button type="button" className="btn btn-secondary btn-large" onClick={use} disabled={busy}>
                  {busy ? 'Starting' : 'Customize in studio'}
                </button>
              </>
            ) : (
              <>
                <Link to="/shop" className="btn btn-primary btn-large">
                  <Icon name="lock" size={18} /> Unlock in the shop
                </Link>
                <p className="muted small">This is part of a premium collection. You can look at the first page here; the full design opens in the studio once you own the pack.</p>
              </>
            )}
            <Link to={`/create?occasion=${meta.occasions[0] ?? ''}`} className="btn btn-quiet">
              Start from a blank page instead
            </Link>
          </div>
        </div>
      </div>

      {related.length ? (
        <section className="related" aria-labelledby="related-title">
          <h2 id="related-title">More for the same occasion</h2>
          <ul className="gallery-grid gallery-grid-small">
            {related.map((t) => (
              <li key={t.id}>
                <TemplateCard t={t} owned={allFree || t.tier === 'free' || (t.collection !== null && session.entitlements.includes(t.collection))} allFree={allFree} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
