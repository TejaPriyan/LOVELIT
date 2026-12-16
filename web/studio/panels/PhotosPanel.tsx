// The person's own pictures. Uploading, placing a picture on the page (or into the empty frame it is meant
// for), removing one, and adding empty frames to fill later.

import { useRef } from 'react';
import { newImageObject } from '../../../shared/scene.ts';
import type { ImageFrame } from '../../../shared/types.ts';
import { Icon } from '../../lib/icons.tsx';
import { sessionStore } from '../../lib/session.ts';
import { useStudio } from '../context.tsx';
import { PanelHead } from './common.tsx';

const FRAMES: { value: ImageFrame; label: string; w: number; h: number }[] = [
  { value: 'none', label: 'Plain', w: 0.42, h: 0.32 },
  { value: 'polaroid', label: 'Polaroid', w: 0.4, h: 0.47 },
  { value: 'round', label: 'Round', w: 0.36, h: 0.36 },
  { value: 'arch', label: 'Arch', w: 0.34, h: 0.46 },
  { value: 'soft', label: 'Soft edge', w: 0.42, h: 0.32 },
  { value: 'tape', label: 'Taped', w: 0.4, h: 0.4 },
];

export function PhotosPanel() {
  const { editor, ui, actions } = useStudio();
  const media = actions.media.use();
  const uploading = actions.uploading.use();
  const { pickFor } = ui.use();
  const session = sessionStore.use();
  const input = useRef<HTMLInputElement | null>(null);
  const limits = session.payload?.limits;
  const maxMb = limits ? Math.max(1, Math.round(limits.uploadMaxBytes / 1_000_000)) : 10;

  const addFrame = (f: (typeof FRAMES)[number]) => {
    const doc = editor.state().doc;
    const side = Math.min(doc.width, doc.height);
    actions.addObjects([newImageObject({ frame: f.value, name: `${f.label} frame`, w: Math.round(side * f.w), h: Math.round(side * f.h), ...(f.value === 'polaroid' ? { border: null } : {}) })]);
  };

  return (
    <div className="panel-body">
      <PanelHead title="Photos">Your photos stay private to you until you share a wish that uses them.</PanelHead>
      {pickFor ? (
        <div className="pick-note" role="status">
          <span>Choose a photo for the empty frame.</span>
          <button type="button" className="link-button" onClick={() => ui.set((s) => ({ ...s, pickFor: null }))}>
            Cancel
          </button>
        </div>
      ) : null}
      <button type="button" className="btn btn-primary btn-block" disabled={uploading > 0} onClick={() => input.current?.click()}>
        <Icon name="upload" size={18} /> {uploading > 0 ? `Uploading ${uploading} ${uploading === 1 ? 'photo' : 'photos'}` : 'Upload photos'}
      </button>
      <input
        ref={input}
        type="file"
        className="sr-only"
        tabIndex={-1}
        accept="image/jpeg,image/png,image/webp,image/gif"
        multiple
        aria-label="Choose photos to upload"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length) void actions.addFiles(files);
        }}
      />
      <p className="panel-note">
        JPG, PNG, WebP or GIF, up to {maxMb} MB each. You can also drop photos onto the page or paste them.
        {limits ? ` ${media.length} of ${limits.maxMedia} saved.` : ''}
      </p>

      {media.length === 0 ? (
        <div className="panel-empty">
          <p>No photos yet. Upload a few and they will wait here, ready to place.</p>
        </div>
      ) : (
        <ul className="photo-grid">
          {media.map((m, i) => (
            <li key={m.id}>
              <button type="button" className="photo-tile" onClick={() => actions.usePhoto(m)} aria-label={`Use photo ${i + 1}`}>
                <img src={m.thumbUrl} alt="" width={m.width} height={m.height} loading="lazy" decoding="async" />
              </button>
              <button type="button" className="photo-remove" aria-label={`Remove photo ${i + 1} from your library`} onClick={() => void actions.removePhoto(m)}>
                <Icon name="trash" size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <h3 className="panel-subhead">Empty frames to fill later</h3>
      <div className="chip-row">
        {FRAMES.map((f) => (
          <button key={f.value} type="button" className="chip" onClick={() => addFrame(f)}>
            {f.label}
          </button>
        ))}
      </div>
    </div>
  );
}
