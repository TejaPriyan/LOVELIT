// Everything on the page, front to back. This is where a hidden thing is brought back, a locked thing is
// picked, and the stacking order is changed by dragging (or with the arrow buttons, for those who cannot drag).

import { useState } from 'react';
import type { IconName } from '../../lib/icons.tsx';
import { Icon } from '../../lib/icons.tsx';
import type { Obj } from '../../../shared/types.ts';
import { useStudio } from '../context.tsx';
import { currentPage } from '../editor.ts';
import * as ops from '../ops.ts';
import { PanelHead } from './common.tsx';

const ICON: Record<Obj['type'], IconName> = { text: 'text', image: 'image', asset: 'sprig', shape: 'shapes' };

const labelOf = (o: Obj): string => {
  if (o.type === 'text') {
    const t = o.text.replace(/\s+/g, ' ').trim();
    return t ? (t.length > 34 ? `${t.slice(0, 34)}...` : t) : o.name;
  }
  return o.name;
};

export function LayersPanel() {
  const { editor } = useStudio();
  const state = editor.store.use();
  const page = currentPage(state);
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<number | null>(null);
  // front to back, as a person reads a list of layers
  const rows = [...page.objects].reverse();
  const n = page.objects.length;

  const moveTo = (id: string, displayIndex: number) => editor.commit((doc) => ops.moveObjectTo(doc, editor.state().page, id, n - 1 - displayIndex));

  return (
    <div className="panel-body">
      <PanelHead title="Layers">The top of the list is in front. Drag to change the order.</PanelHead>
      {rows.length === 0 ? (
        <div className="panel-empty">
          <p>Nothing is on this page yet. Add some words, a photo or an illustration from the tools on the left.</p>
        </div>
      ) : (
        <ul className="layer-list">
          {rows.map((o, i) => {
            const selected = state.selection.includes(o.id);
            return (
              <li
                key={o.id}
                className={`layer${selected ? ' is-selected' : ''}${over === i && dragId !== o.id ? ' is-over' : ''}${o.hidden ? ' is-hidden' : ''}`}
                draggable
                onDragStart={(e) => {
                  setDragId(o.id);
                  e.dataTransfer.setData('text/plain', o.id);
                  e.dataTransfer.effectAllowed = 'move';
                }}
                onDragOver={(e) => {
                  if (!dragId) return;
                  e.preventDefault();
                  setOver(i);
                }}
                onDragLeave={() => setOver((v) => (v === i ? null : v))}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragId && dragId !== o.id) moveTo(dragId, i);
                  setDragId(null);
                  setOver(null);
                }}
                onDragEnd={() => {
                  setDragId(null);
                  setOver(null);
                }}
              >
                <button
                  type="button"
                  className="layer-main"
                  aria-pressed={selected}
                  onClick={(e) => {
                    if (e.shiftKey || e.metaKey || e.ctrlKey) editor.toggle(o.id);
                    else editor.select([o.id]);
                  }}
                >
                  <Icon name={ICON[o.type]} size={18} />
                  <span className="layer-name">{labelOf(o)}</span>
                </button>
                <span className="layer-tools">
                  <button type="button" className="icon-button icon-button-small" aria-label={`Move ${labelOf(o)} forward`} disabled={i === 0} onClick={() => moveTo(o.id, i - 1)}>
                    <Icon name="up" size={16} />
                  </button>
                  <button type="button" className="icon-button icon-button-small" aria-label={`Move ${labelOf(o)} back`} disabled={i === rows.length - 1} onClick={() => moveTo(o.id, i + 1)}>
                    <Icon name="down" size={16} />
                  </button>
                  <button type="button" className="icon-button icon-button-small" aria-pressed={o.hidden} aria-label={o.hidden ? `Show ${labelOf(o)}` : `Hide ${labelOf(o)}`} onClick={() => editor.patch([o.id], { hidden: !o.hidden }, `hide:${o.id}`)}>
                    <Icon name={o.hidden ? 'eye-off' : 'eye'} size={16} />
                  </button>
                  <button type="button" className="icon-button icon-button-small" aria-pressed={o.locked} aria-label={o.locked ? `Unlock ${labelOf(o)}` : `Lock ${labelOf(o)}`} onClick={() => editor.patch([o.id], { locked: !o.locked }, `lock:${o.id}`)}>
                    <Icon name={o.locked ? 'lock' : 'unlock'} size={16} />
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
