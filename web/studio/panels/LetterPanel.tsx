// The envelope a letter arrives in: which envelope, its colours, the seal on the flap and the words on the
// front. Premium envelopes are shown with a lock until the collection is in the person's library.

import { useEffect, useState } from 'react';
import type { AssetMeta, LetterSettings } from '../../../shared/types.ts';
import { drawingsStore, loadDrawings, useCatalog } from '../../lib/catalog.ts';
import { Icon } from '../../lib/icons.tsx';
import { Link } from '../../lib/router.tsx';
import { sessionStore } from '../../lib/session.ts';
import { toast } from '../../lib/toast.tsx';
import { messageOf } from '../../lib/api.ts';
import { Choice, ColorField, TextField } from '../fields.tsx';
import { useStudio } from '../context.tsx';
import { PanelHead } from './common.tsx';

export function LetterPanel() {
  const { editor, ui } = useStudio();
  const { doc } = editor.store.use();
  const cat = useCatalog();
  const drawings = drawingsStore.use();
  const session = sessionStore.use();
  const [note, setNote] = useState<AssetMeta | null>(null);
  const envelopes = (cat.data?.assets ?? []).filter((a) => a.category === 'envelopes');
  const letter = doc.letter;
  const asset = drawings[letter.envelope];
  const allFree = Boolean(session.payload?.capabilities.allFree);
  const owns = (a: AssetMeta) => allFree || a.tier === 'free' || (a.collection !== null && session.entitlements.includes(a.collection));
  const set = (patch: Partial<LetterSettings>, key: string) => editor.commit((d) => ({ ...d, letter: { ...d.letter, ...patch } }), `letter-${key}`);

  useEffect(() => {
    void loadDrawings([letter.envelope]).catch(() => {});
  }, [letter.envelope]);

  const choose = async (a: AssetMeta) => {
    if (!owns(a)) {
      setNote(a);
      return;
    }
    setNote(null);
    try {
      await loadDrawings([a.id]);
      set({ envelope: a.id, colors: {} }, 'envelope');
    } catch (e) {
      toast.error(messageOf(e));
    }
  };

  if (doc.mode !== 'letter') {
    return (
      <div className="panel-body">
        <PanelHead title="Envelope">A letter arrives in an envelope that opens on the recipient's screen.</PanelHead>
        <button type="button" className="btn btn-primary btn-block" onClick={() => editor.commit((d) => ({ ...d, mode: 'letter' }), 'mode')}>
          <Icon name="envelope" size={18} /> Send this as a letter
        </button>
        <p className="panel-note">Your pages stay exactly as they are. The envelope opens first, then the letter is read.</p>
      </div>
    );
  }

  return (
    <div className="panel-body">
      <PanelHead title="Envelope">Choose the envelope your letter arrives in.</PanelHead>
      <ul className="env-grid">
        {envelopes.map((a) => {
          const ok = owns(a);
          return (
            <li key={a.id}>
              <button type="button" className={ok ? 'env-tile' : 'env-tile is-locked'} aria-pressed={letter.envelope === a.id} title={a.name} onClick={() => void choose(a)}>
                <img src={a.previewUrl} alt="" width={120} height={Math.round((120 * a.h) / a.w)} loading="lazy" decoding="async" />
                <span className="env-name">{a.name}</span>
                {ok ? null : (
                  <span className="art-lock" aria-hidden="true">
                    <Icon name="lock" size={14} />
                  </span>
                )}
                {ok ? null : <span className="sr-only">Premium. Not in your library yet.</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {note ? (
        <div className="lock-note" role="status">
          <p>
            <strong>{note.name}</strong> is part of the {cat.data?.collections.find((c) => c.id === note.collection)?.name ?? 'premium collection'}. Add that pack from the shop to use it.
          </p>
          <div className="lock-note-actions">
            <Link to="/shop" className="btn btn-primary btn-small">
              See the pack
            </Link>
            <button type="button" className="btn btn-quiet btn-small" onClick={() => setNote(null)}>
              Not now
            </button>
          </div>
        </div>
      ) : null}

      {asset && asset.slots.length > 0 ? (
        <>
          <h3 className="panel-subhead">Envelope colours</h3>
          {asset.slots.map((slot) => (
            <ColorField key={slot.key} label={slot.label} value={letter.colors[slot.key] ?? slot.default} onChange={(c) => c && set({ colors: { ...letter.colors, [slot.key]: c } }, `colour-${slot.key}`)} />
          ))}
          {Object.keys(letter.colors).length > 0 ? (
            <button type="button" className="btn btn-quiet btn-small" onClick={() => set({ colors: {} }, 'colours')}>
              <Icon name="refresh" size={16} /> Back to the original colours
            </button>
          ) : null}
        </>
      ) : null}

      <h3 className="panel-subhead">Seal on the flap</h3>
      <Choice
        label="Seal"
        wrap
        value={letter.seal}
        onChange={(v) => set({ seal: v }, 'seal')}
        options={[
          { value: 'heart', label: 'Heart' },
          { value: 'wax', label: 'Wax' },
          { value: 'flower', label: 'Flower' },
          { value: 'none', label: 'No seal' },
        ]}
      />
      {letter.seal !== 'none' ? <ColorField label="Seal colour" value={letter.sealColor} onChange={(c) => c && set({ sealColor: c }, 'sealcolor')} /> : null}

      <h3 className="panel-subhead">On the front</h3>
      <TextField label="Words on the envelope" value={letter.label} maxLength={60} placeholder={doc.recipient ? `For ${doc.recipient}` : 'For someone special'} hint="Leave it empty to show nothing." onChange={(v) => set({ label: v }, 'label')} />

      <button type="button" className="btn btn-secondary btn-block" onClick={() => ui.set((s) => ({ ...s, dialog: 'preview' }))}>
        <Icon name="play" size={18} /> Watch it open
      </button>
    </div>
  );
}
