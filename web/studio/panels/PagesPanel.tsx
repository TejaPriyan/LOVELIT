// The pages of a wish: see them all, put them in order, add, copy or remove one, and choose how the person
// turns from one to the next.

import { useState } from 'react';
import { LIMITS } from '../../../shared/scene.ts';
import { Icon } from '../../lib/icons.tsx';
import { confirmAction } from '../../lib/dialog.tsx';
import { Choice } from '../fields.tsx';
import { useStudio } from '../context.tsx';
import { PageThumb } from '../PageThumb.tsx';
import { PanelHead } from './common.tsx';

export function PagesPanel() {
  const { editor } = useStudio();
  const state = editor.store.use();
  const { doc } = state;
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const full = doc.pages.length >= LIMITS.MAX_PAGES;
  const nameOf = (i: number) => doc.pages[i]?.name || `Page ${i + 1}`;

  const remove = async (i: number) => {
    const page = doc.pages[i];
    if (!page) return;
    if (page.objects.length > 0) {
      const ok = await confirmAction({ title: `Delete ${nameOf(i)}?`, message: 'Everything on it goes with it. You can undo this straight afterwards.', confirmLabel: 'Delete the page', tone: 'danger' });
      if (!ok) return;
    }
    editor.removePage(i);
  };

  return (
    <div className="panel-body">
      <PanelHead title="Pages">{doc.mode === 'scrapbook' ? 'Each page is one memory. Drag to put them in order.' : 'A wish can have several pages. They are turned in this order.'}</PanelHead>
      <ul className="page-list">
        {doc.pages.map((p, i) => (
          <li
            key={p.id}
            className={`page-item${i === state.page ? ' is-current' : ''}${over === i && dragIndex !== i ? ' is-over' : ''}`}
            draggable
            onDragStart={(e) => {
              setDragIndex(i);
              e.dataTransfer.setData('text/plain', String(i));
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragOver={(e) => {
              if (dragIndex === null) return;
              e.preventDefault();
              setOver(i);
            }}
            onDragLeave={() => setOver((v) => (v === i ? null : v))}
            onDrop={(e) => {
              e.preventDefault();
              if (dragIndex !== null && dragIndex !== i) editor.movePage(dragIndex, i);
              setDragIndex(null);
              setOver(null);
            }}
            onDragEnd={() => {
              setDragIndex(null);
              setOver(null);
            }}
          >
            <button type="button" className="page-main" aria-current={i === state.page ? 'true' : undefined} onClick={() => editor.gotoPage(i)}>
              <PageThumb doc={doc} index={i} />
              <span className="page-name">{nameOf(i)}</span>
              <span className="page-count">{p.objects.length} {p.objects.length === 1 ? 'item' : 'items'}</span>
            </button>
            <span className="page-tools">
              <button type="button" className="icon-button icon-button-small" aria-label={`Move ${nameOf(i)} earlier`} disabled={i === 0} onClick={() => editor.movePage(i, i - 1)}>
                <Icon name="up" size={16} />
              </button>
              <button type="button" className="icon-button icon-button-small" aria-label={`Move ${nameOf(i)} later`} disabled={i === doc.pages.length - 1} onClick={() => editor.movePage(i, i + 1)}>
                <Icon name="down" size={16} />
              </button>
              <button type="button" className="icon-button icon-button-small" aria-label={`Make a copy of ${nameOf(i)}`} disabled={full} onClick={() => editor.duplicatePage(i)}>
                <Icon name="copy" size={16} />
              </button>
              <button type="button" className="icon-button icon-button-small" aria-label={`Delete ${nameOf(i)}`} disabled={doc.pages.length <= 1} onClick={() => void remove(i)}>
                <Icon name="trash" size={16} />
              </button>
            </span>
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn-secondary btn-block" disabled={full} onClick={() => editor.addPage()}>
        <Icon name="plus" size={18} /> Add a page
      </button>
      {full ? <p className="panel-note">A wish can have up to {LIMITS.MAX_PAGES} pages.</p> : null}

      {doc.pages.length > 1 ? (
        <>
          <h3 className="panel-subhead">Turning pages</h3>
          <Choice
            label="How one page gives way to the next"
            value={doc.transition}
            onChange={(v) => editor.commit((d) => ({ ...d, transition: v }), 'transition')}
            options={[
              { value: 'page-turn', label: 'Page turn' },
              { value: 'fade', label: 'Fade' },
              { value: 'slide', label: 'Slide' },
            ]}
          />
        </>
      ) : null}
    </div>
  );
}
