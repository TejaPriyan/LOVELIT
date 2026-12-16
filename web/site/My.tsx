// "My creations": the person's drafts and published wishes. Guests see their own work too, with a gentle note
// that an account keeps it safe across devices.

import { useState } from 'react';
import { OCCASION_BY_ID, occasionLabel } from '../../shared/occasions.ts';
import { api, messageOf } from '../lib/api.ts';
import { Preview } from '../lib/art.tsx';
import { useCatalog } from '../lib/catalog.ts';
import { confirmAction } from '../lib/dialog.tsx';
import { relativeTime } from '../lib/format.ts';
import { Icon } from '../lib/icons.tsx';
import { Link, navigate } from '../lib/router.tsx';
import { sessionStore } from '../lib/session.ts';
import { toast } from '../lib/toast.tsx';
import type { ProjectSummary } from '../lib/types.ts';
import { useDocumentTitle, useLoad } from '../lib/use.ts';
import { MODE_LABEL } from './TemplateCard.tsx';

interface ProjectList {
  limit: number;
  projects: ProjectSummary[];
}

export default function My() {
  useDocumentTitle('My creations');
  const session = sessionStore.use();
  const cat = useCatalog();
  const hasSession = Boolean(session.user);
  const list = useLoad(async (signal): Promise<ProjectList> => (hasSession ? api.get<ProjectList>('/api/projects', { signal }) : { limit: 100, projects: [] }), [hasSession]);
  const [busy, setBusy] = useState('');
  const projects = list.data?.projects ?? [];

  const duplicate = async (p: ProjectSummary) => {
    setBusy(p.id);
    try {
      const copy = await api.post<ProjectSummary>(`/api/projects/${p.id}/duplicate`);
      toast.success('Duplicated');
      navigate(`/studio/${copy.id}`);
    } catch (e) {
      toast.error(messageOf(e));
      setBusy('');
    }
  };
  const remove = async (p: ProjectSummary) => {
    const ok = await confirmAction({
      title: `Delete "${p.title}"?`,
      message: p.shared ? 'Its link will stop working straight away, and the wish cannot be recovered.' : 'The wish and its pictures will be deleted and cannot be recovered.',
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;
    setBusy(p.id);
    try {
      await api.del(`/api/projects/${p.id}`);
      list.setData((d) => (d ? { ...d, projects: d.projects.filter((x) => x.id !== p.id) } : d));
      toast.success('Deleted');
    } catch (e) {
      toast.error(messageOf(e));
    }
    setBusy('');
  };

  return (
    <div className="container page">
      <header className="page-head page-head-row">
        <div>
          <h1>My creations</h1>
          <p className="lede">Your drafts and the wishes you have shared.</p>
        </div>
        <Link to="/create" className="btn btn-primary">
          <Icon name="plus" size={18} /> Create a wish
        </Link>
      </header>

      {session.user?.kind === 'guest' && projects.length > 0 ? (
        <p className="notice">
          You are working as a guest, so these are saved in this browser only. <Link to="/register">Create an account</Link> to keep them safe and open them on any device. What you have made now comes with you.
        </p>
      ) : null}

      {list.error ? (
        <div className="state" role="alert">
          <p>{list.error}</p>
          <button type="button" className="btn btn-secondary" onClick={list.reload}>
            Try again
          </button>
        </div>
      ) : list.loading || session.status === 'loading' ? (
        <div className="state" role="status">
          <span className="spinner" aria-hidden="true" />
          <span>Loading your creations</span>
        </div>
      ) : projects.length === 0 ? (
        <div className="state">
          <h2>Nothing here yet</h2>
          <p>Pick an occasion and a template, and your first wish will appear here as a draft.</p>
          <Link to="/create" className="btn btn-primary">
            Create a wish
          </Link>
        </div>
      ) : (
        <ul className="project-list">
          {projects.map((p) => {
            const o = OCCASION_BY_ID[p.occasion];
            const art = o ? cat.assetById.get(o.art) : undefined;
            return (
              <li key={p.id} className="project">
                <Link to={`/studio/${p.id}`} className="project-art" style={{ background: o?.accent }} aria-label={`Open ${p.title}`}>
                  {art ? <Preview asset={art} decorative size={90} /> : <Icon name="heart" size={32} />}
                </Link>
                <div className="project-body">
                  <h2 className="project-title">
                    <Link to={`/studio/${p.id}`}>{p.title || 'Untitled'}</Link>
                  </h2>
                  <p className="muted small">
                    {occasionLabel(p.occasion)}, {MODE_LABEL[p.mode].toLowerCase()}. Edited {relativeTime(p.updatedAt)}.
                  </p>
                  {p.shared ? (
                    <span className="badge badge-success">
                      <Icon name="link" size={13} /> Shared
                    </span>
                  ) : (
                    <span className="badge badge-quiet">Draft</span>
                  )}
                </div>
                <div className="project-actions">
                  <Link to={`/studio/${p.id}`} className="btn btn-secondary btn-small">
                    Open
                  </Link>
                  <button type="button" className="icon-button" aria-label={`Duplicate ${p.title}`} title="Duplicate" onClick={() => duplicate(p)} disabled={busy === p.id}>
                    <Icon name="copy" size={18} />
                  </button>
                  <button type="button" className="icon-button" aria-label={`Delete ${p.title}`} title="Delete" onClick={() => remove(p)} disabled={busy === p.id}>
                    <Icon name="trash" size={18} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
