// "Preview": watch the wish the way the person who receives it will, full screen, with the envelope, the
// animations and the page turns. It plays the wish as it is right now, including changes not yet shared.

import { useEffect, useMemo, useRef, useState } from 'react';
import { usedAssetIds } from '../../../shared/scene.ts';
import { drawingsStore, loadDrawings } from '../../lib/catalog.ts';
import { useReturnFocus } from '../../lib/dialog.tsx';
import { Icon } from '../../lib/icons.tsx';
import { messageOf } from '../../lib/api.ts';
import { Player } from '../../viewer/Player.tsx';
import { useStudio } from '../context.tsx';
import { useMediaMap } from '../hooks.ts';

export default function PreviewDialog({ onClose }: { onClose: () => void }) {
  const { editor } = useStudio();
  const ref = useRef<HTMLDialogElement>(null);
  // the wish as it is when the preview opens; changes made later do not move the picture under the viewer
  const doc = useMemo(() => editor.state().doc, [editor]);
  const media = useMediaMap();
  const drawings = drawingsStore.use();
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useReturnFocus();
  useEffect(() => {
    ref.current?.showModal();
  }, []);

  useEffect(() => {
    let alive = true;
    const ids = [...usedAssetIds(doc)];
    if (doc.mode === 'letter') ids.push(doc.letter.envelope);
    loadDrawings(ids).then(
      () => alive && setReady(true),
      (e: unknown) => {
        if (!alive) return;
        setProblem(messageOf(e));
        setReady(true);
      },
    );
    return () => {
      alive = false;
    };
  }, [doc]);

  return (
    <dialog
      ref={ref}
      className="preview"
      aria-label="Preview of your wish"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="preview-bar">
        <h2>Preview</h2>
        <button type="button" className="btn btn-secondary btn-small" onClick={onClose} autoFocus>
          <Icon name="close" size={16} /> Close preview
        </button>
      </div>
      <div className="preview-body">
        {ready ? (
          <Player doc={doc} assets={drawings} media={media} prefix="pv" />
        ) : (
          <div className="viewer-state" role="status">
            <span className="spinner" aria-hidden="true" />
            <span className="sr-only">Getting the preview ready</span>
          </div>
        )}
      </div>
      {problem ? (
        <p className="panel-note" role="alert" style={{ textAlign: 'center', padding: '0 16px 12px' }}>
          {problem}
        </p>
      ) : null}
    </dialog>
  );
}
