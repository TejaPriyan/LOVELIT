// The creation studio: a page in the middle, tools on the left, the settings of whatever is selected on the
// right, the pages of the wish along the bottom. This file loads the project, starts the editor (which saves
// by itself), and lays the parts out. The parts themselves live next to it.

import { Suspense, lazy, useEffect, useMemo, useState, type ReactNode } from 'react';
import { usedAssetIds } from '../../shared/scene.ts';
import { LIMITS } from '../../shared/scene.ts';
import type { ProjectDoc } from '../../shared/types.ts';
import { api, isApiError } from '../lib/api.ts';
import { loadDrawings, useCatalog } from '../lib/catalog.ts';
import { Modal, confirmAction } from '../lib/dialog.tsx';
import { canvasMeasure, loadFontsFor } from '../lib/draw.ts';
import { Icon, type IconName } from '../lib/icons.tsx';
import { Link } from '../lib/router.tsx';
import { createStore, useSelector } from '../lib/store.ts';
import { toast } from '../lib/toast.tsx';
import type { ProjectFull } from '../lib/types.ts';
import { useDocumentTitle, useLoad } from '../lib/use.ts';
import { createMediaStore, makeActions } from './actions.ts';
import { Canvas } from './Canvas.tsx';
import { StudioCtx, createUi, useStudio, type MediaItem, type PanelId, type StudioContextValue } from './context.tsx';
import { SaveFailure, createEditor, type Editor, type SaveResult } from './editor.ts';
import { isTypingTarget } from './hooks.ts';
import { Inspector } from './Inspector.tsx';
import { PageThumb } from './PageThumb.tsx';
import { AnimatePanel } from './panels/AnimatePanel.tsx';
import { ArtPanel } from './panels/ArtPanel.tsx';
import { BackgroundPanel } from './panels/BackgroundPanel.tsx';
import { LayersPanel } from './panels/LayersPanel.tsx';
import { LetterPanel } from './panels/LetterPanel.tsx';
import { PagesPanel } from './panels/PagesPanel.tsx';
import { PhotosPanel } from './panels/PhotosPanel.tsx';
import { ShapesPanel } from './panels/ShapesPanel.tsx';
import { TextPanel } from './panels/TextPanel.tsx';
import { stopPreview } from './preview.ts';

const PreviewDialog = lazy(() => import('./dialogs/PreviewDialog.tsx'));
const ShareDialog = lazy(() => import('./dialogs/ShareDialog.tsx'));
const ExportDialog = lazy(() => import('./dialogs/ExportDialog.tsx'));

type Loaded = { ok: true; project: ProjectFull; media: MediaItem[] } | { ok: false; status: number; message: string };

const RAIL: { id: PanelId; label: string; icon: IconName }[] = [
  { id: 'text', label: 'Text', icon: 'text' },
  { id: 'photos', label: 'Photos', icon: 'image' },
  { id: 'art', label: 'Art', icon: 'sprig' },
  { id: 'shapes', label: 'Shapes', icon: 'shapes' },
  { id: 'background', label: 'Page', icon: 'brush' },
  { id: 'animate', label: 'Animate', icon: 'sparkle' },
  { id: 'pages', label: 'Pages', icon: 'pages' },
  { id: 'letter', label: 'Envelope', icon: 'envelope' },
  { id: 'layers', label: 'Layers', icon: 'layers' },
];

const PANEL_LABEL: Record<PanelId, string> = { text: 'Text tools', photos: 'Photos', art: 'Illustrations', shapes: 'Shapes', background: 'Page background and border', animate: 'Animation', pages: 'Pages', letter: 'Envelope', layers: 'Layers' };

function PanelHost({ id }: { id: PanelId }) {
  switch (id) {
    case 'text':
      return <TextPanel />;
    case 'photos':
      return <PhotosPanel />;
    case 'art':
      return <ArtPanel />;
    case 'shapes':
      return <ShapesPanel />;
    case 'background':
      return <BackgroundPanel />;
    case 'animate':
      return <AnimatePanel />;
    case 'pages':
      return <PagesPanel />;
    case 'letter':
      return <LetterPanel />;
    case 'layers':
      return <LayersPanel />;
  }
}

// ---- loading ---------------------------------------------------------------------------------------------

export default function Studio({ id }: { id: string }) {
  useCatalog();
  const load = useLoad<Loaded>(
    async (signal) => {
      try {
        const project = await api.get<ProjectFull>(`/api/projects/${encodeURIComponent(id)}`, { signal });
        const media = await api
          .get<{ media: MediaItem[] }>('/api/media', { signal })
          .then((r) => r.media)
          .catch(() => [] as MediaItem[]);
        // fonts and drawings are ready before the first draw, so lines break where the real letters need
        await Promise.all([loadDrawings(usedAssetIds(project.doc)).catch(() => {}), loadFontsFor(project.doc, 3000).catch(() => {})]);
        return { ok: true as const, project, media };
      } catch (e) {
        if (isApiError(e)) return { ok: false as const, status: e.status, message: e.message };
        throw e;
      }
    },
    [id],
  );
  useDocumentTitle(load.data && load.data.ok ? `${load.data.project.title} - Studio` : 'Studio');

  if (load.loading && !load.data) {
    return (
      <div className="studio-state" role="status">
        <span className="spinner" aria-hidden="true" />
        <p>Opening your wish</p>
      </div>
    );
  }
  if (load.error || !load.data) {
    return (
      <div className="studio-state" role="alert">
        <h1>The studio could not open this wish</h1>
        <p>{load.error ?? 'Something went wrong.'} Check your connection and try again.</p>
        <button type="button" className="btn btn-primary" onClick={load.reload}>
          Try again
        </button>
      </div>
    );
  }
  if (!load.data.ok) {
    const missing = load.data.status === 404 || load.data.status === 403;
    return (
      <div className="studio-state" role="alert">
        <h1>{missing ? 'This wish is not here' : 'The studio could not open this wish'}</h1>
        <p>{missing ? 'It may have been deleted, or it belongs to someone else. Your own creations are all in one place.' : load.data.message}</p>
        <Link to="/my" className="btn btn-primary">
          Go to my creations
        </Link>
      </div>
    );
  }
  return <StudioView key={load.data.project.id} project={load.data.project} initialMedia={load.data.media} />;
}

// ---- the editor ------------------------------------------------------------------------------------------

function StudioView({ project, initialMedia }: { project: ProjectFull; initialMedia: MediaItem[] }) {
  const [editor, setEditor] = useState<Editor | null>(null);
  const [ui] = useState(() => createUi());
  const [media] = useState(() => createMediaStore(initialMedia));
  const [uploading] = useState(() => createStore<number>(0));

  // Made in an effect (not during render) so it is torn down and rebuilt cleanly if React mounts twice.
  useEffect(() => {
    const ed = createEditor({
      id: project.id,
      doc: project.doc,
      rev: project.rev,
      measure: canvasMeasure,
      save: async (rev, doc): Promise<SaveResult> => {
        try {
          return await api.put<SaveResult>(`/api/projects/${encodeURIComponent(project.id)}`, { rev, doc });
        } catch (e) {
          if (isApiError(e)) {
            if (e.status === 409) throw new SaveFailure('conflict', 'This wish was changed somewhere else.', typeof e.extra.currentRev === 'number' ? e.extra.currentRev : null);
            if (e.status === 0) throw new SaveFailure('offline', 'You are offline. Your changes are kept here and will be saved when you are back.');
            throw new SaveFailure('other', e.message);
          }
          throw e;
        }
      },
      reload: async () => {
        const fresh = await api.get<ProjectFull>(`/api/projects/${encodeURIComponent(project.id)}`);
        await Promise.all([loadDrawings(usedAssetIds(fresh.doc)).catch(() => {}), loadFontsFor(fresh.doc, 3000).catch(() => {})]);
        return { doc: fresh.doc, rev: fresh.rev };
      },
    });
    setEditor(ed);
    return () => {
      void ed.flush();
      ed.dispose();
    };
  }, [project.id]);

  const actions = useMemo(() => (editor ? makeActions(editor, ui, media, uploading, project.lockedCollections ?? []) : null), [editor, ui, media, uploading, project.lockedCollections]);
  const value = useMemo<StudioContextValue | null>(() => (editor && actions ? { editor, ui, actions } : null), [editor, ui, actions]);

  if (!value) {
    return (
      <div className="studio-state" role="status">
        <span className="spinner" aria-hidden="true" />
        <p>Opening your wish</p>
      </div>
    );
  }
  return (
    <StudioCtx.Provider value={value}>
      <StudioShell />
    </StudioCtx.Provider>
  );
}

// ---- the screen ------------------------------------------------------------------------------------------

function StudioShell() {
  const { editor, ui, actions } = useStudio();
  const u = ui.use();
  const page = useSelector(editor.store, (s) => s.page);
  const hasSelection = useSelector(editor.store, (s) => s.selection.length > 0);
  const [dropping, setDropping] = useState(false);

  // moving to another page ends any animation preview
  useEffect(() => {
    stopPreview(ui);
  }, [ui, page]);

  // a person who closes the tab with unsaved changes is warned; one who switches away has them saved at once
  useEffect(() => {
    const before = (e: BeforeUnloadEvent) => {
      const s = editor.state();
      if (s.version !== s.savedVersion) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    const hide = () => {
      if (document.visibilityState === 'hidden') void editor.flush();
    };
    window.addEventListener('beforeunload', before);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.removeEventListener('beforeunload', before);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [editor]);

  // shortcuts that belong to the whole studio, and pasting (pictures from the clipboard, or copied things)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || document.querySelector('dialog[open]')) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void editor.flush().then((ok) => (ok ? toast.success('Saved.') : toast.error('Your changes could not be saved yet. They are kept here and the studio keeps trying.')));
      } else if (e.key === '?') {
        ui.set((s) => ({ ...s, dialog: 'shortcuts' }));
      }
    };
    const paste = (e: ClipboardEvent) => {
      if (isTypingTarget(e.target) || document.querySelector('dialog[open]')) return;
      const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
      e.preventDefault();
      if (files.length > 0) void actions.addFiles(files);
      else editor.paste();
    };
    window.addEventListener('keydown', key);
    window.addEventListener('paste', paste);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('paste', paste);
    };
  }, [editor, ui, actions]);

  const choose = (id: PanelId) =>
    ui.set((s) => {
      const narrow = window.matchMedia('(max-width: 860px)').matches;
      if (narrow) return s.panel === id && s.sheet === 'panel' ? { ...s, sheet: null } : { ...s, panel: id, sheet: 'panel' };
      return s.panel === id ? { ...s, panel: null } : { ...s, panel: id };
    });

  const openDialog = async (name: 'preview' | 'share' | 'export') => {
    if (name !== 'preview') {
      // sharing and downloading use the saved copy, so make sure it is up to date first
      const ok = await editor.flush();
      if (!ok) {
        toast.error('Your latest changes are not saved yet, so this cannot continue. Check your connection and try again.');
        return;
      }
    }
    ui.set((s) => ({ ...s, dialog: name }));
  };
  const closeDialog = () => ui.set((s) => ({ ...s, dialog: null }));

  return (
    <div className="studio" data-sheet={u.sheet ?? 'none'} data-panel={u.panel ?? 'none'}>
      <TopBar onOpen={openDialog} />
      <Banners />
      <div className="studio-body">
        <nav className="rail" aria-label="Tools">
          {RAIL.map((r) => (
            <button key={r.id} type="button" className="rail-button" aria-pressed={u.panel === r.id && (u.sheet === 'panel' || !window.matchMedia('(max-width: 860px)').matches)} onClick={() => choose(r.id)}>
              <Icon name={r.icon} size={22} />
              <span>{r.label}</span>
            </button>
          ))}
        </nav>
        {u.panel ? (
          <aside className="panel" aria-label={PANEL_LABEL[u.panel]}>
            <button type="button" className="sheet-close" aria-label="Close this panel" onClick={() => ui.set((s) => ({ ...s, sheet: null }))}>
              <Icon name="down" size={20} />
            </button>
            <PanelHost id={u.panel} />
          </aside>
        ) : null}
        <div className="studio-main">
          <main
            className={dropping ? 'canvas-wrap is-dropping' : 'canvas-wrap'}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes('Files')) {
                e.preventDefault();
                setDropping(true);
              }
            }}
            onDragLeave={(e) => {
              if (e.currentTarget === e.target) setDropping(false);
            }}
            onDrop={(e) => {
              setDropping(false);
              const files = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'));
              if (files.length === 0) return;
              e.preventDefault();
              void actions.addFiles(files);
            }}
          >
            <Canvas />
            {dropping ? <div className="drop-note">Drop photos to put them on this page</div> : null}
          </main>
          <Filmstrip />
        </div>
        <aside className="inspector" aria-label="Settings for the selection">
          <button type="button" className="sheet-close" aria-label="Close the settings" onClick={() => ui.set((s) => ({ ...s, sheet: null }))}>
            <Icon name="down" size={20} />
          </button>
          <Inspector />
        </aside>
      </div>
      {hasSelection && u.sheet === null ? (
        <button type="button" className="sheet-open" onClick={() => ui.set((s) => ({ ...s, sheet: 'inspector' }))}>
          <Icon name="sliders" size={18} /> Edit settings
        </button>
      ) : null}

      <Suspense fallback={null}>
        {u.dialog === 'preview' ? <PreviewDialog onClose={closeDialog} /> : null}
        {u.dialog === 'share' ? <ShareDialog onClose={closeDialog} /> : null}
        {u.dialog === 'export' ? <ExportDialog onClose={closeDialog} /> : null}
      </Suspense>
      <ShortcutsDialog open={u.dialog === 'shortcuts'} onClose={closeDialog} />
    </div>
  );
}

// ---- top bar ---------------------------------------------------------------------------------------------

function SaveStatus() {
  const { editor } = useStudio();
  const save = useSelector(editor.store, (s) => s.save);
  const message = useSelector(editor.store, (s) => s.saveMessage);
  let text = 'Saved';
  if (save === 'saving' || save === 'unsaved') text = 'Saving';
  else if (save === 'offline') text = 'Offline';
  else if (save === 'error') text = 'Not saved';
  else if (save === 'conflict') text = 'Not saved';
  return (
    <div className={`save-status save-${save}`} role="status" aria-live="polite" title={message || undefined}>
      <span className="save-dot" aria-hidden="true" />
      <span>{text}</span>
      {save === 'offline' || save === 'error' ? (
        <button type="button" className="link-button" onClick={() => editor.retrySave()}>
          Try now
        </button>
      ) : null}
    </div>
  );
}

function TopBar({ onOpen }: { onOpen: (name: 'preview' | 'share' | 'export') => void }) {
  const { editor, ui } = useStudio();
  const title = useSelector(editor.store, (s) => s.doc.title);
  const canUndo = useSelector(editor.store, (s) => s.past.length > 0);
  const canRedo = useSelector(editor.store, (s) => s.future.length > 0);
  const u = ui.use();
  const pct = Math.round(u.scale * 100);
  const zoomTo = (z: number) => ui.set((s) => ({ ...s, zoom: Math.min(4, Math.max(0.1, z)) }));
  return (
    <header className="studio-bar">
      <Link to="/my" className="bar-back" aria-label="Back to my creations">
        <Icon name="left" size={18} />
        <span className="bar-back-text">My creations</span>
      </Link>
      <input id="studio-project-title" name="projectTitle" className="bar-title" type="text" aria-label="Name of this wish" value={title} maxLength={LIMITS.MAX_TITLE_CHARS} placeholder="Name this wish" onChange={(e) => editor.commit((d) => (d.title === e.target.value ? d : { ...d, title: e.target.value }), 'title')} />
      <div className="bar-group" role="group" aria-label="History">
        <button type="button" className="icon-button" aria-label="Undo" title="Undo (Ctrl or Cmd + Z)" disabled={!canUndo} onClick={() => editor.undo()}>
          <Icon name="undo" size={18} />
        </button>
        <button type="button" className="icon-button" aria-label="Redo" title="Redo (Ctrl or Cmd + Shift + Z)" disabled={!canRedo} onClick={() => editor.redo()}>
          <Icon name="redo" size={18} />
        </button>
      </div>
      <div className="bar-group bar-zoom" role="group" aria-label="Zoom">
        <button type="button" className="icon-button" aria-label="Zoom out" disabled={u.scale <= 0.1} onClick={() => zoomTo(u.scale / 1.25)}>
          <Icon name="minus" size={18} />
        </button>
        <span className="zoom-value" aria-live="polite">
          {pct}%
        </span>
        <button type="button" className="icon-button" aria-label="Zoom in" disabled={u.scale >= 4} onClick={() => zoomTo(u.scale * 1.25)}>
          <Icon name="plus" size={18} />
        </button>
        <button type="button" className="icon-button" aria-label="Fit the page in the window" aria-pressed={u.zoom === 'fit'} onClick={() => ui.set((s) => ({ ...s, zoom: 'fit' }))}>
          <Icon name="fit" size={18} />
        </button>
      </div>
      <button type="button" className="icon-button bar-keys" aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)" onClick={() => ui.set((s) => ({ ...s, dialog: 'shortcuts' }))}>
        <Icon name="keyboard" size={18} />
      </button>
      <SaveStatus />
      <div className="bar-group bar-actions">
        <button type="button" className="btn btn-quiet btn-small" aria-label="Preview" onClick={() => onOpen('preview')}>
          <Icon name="play" size={16} />
          <span>Preview</span>
        </button>
        <button type="button" className="btn btn-secondary btn-small" aria-label="Download" onClick={() => onOpen('export')}>
          <Icon name="download" size={16} />
          <span>Download</span>
        </button>
        <button type="button" className="btn btn-primary btn-small" aria-label="Share" onClick={() => onOpen('share')}>
          <Icon name="share" size={16} />
          <span>Share</span>
        </button>
      </div>
    </header>
  );
}

function Banners() {
  const { editor, actions } = useStudio();
  const save = useSelector(editor.store, (s) => s.save);
  const names = actions.locked.map((c) => c.name);
  return (
    <>
      {save === 'conflict' ? (
        <div className="banner banner-warn" role="alert">
          <p>
            <strong>This wish was changed somewhere else.</strong> A newer version was saved from another tab or device. Choose which one to keep.
          </p>
          <div className="banner-actions">
            <button type="button" className="btn btn-secondary btn-small" onClick={() => void editor.resolveConflict('keep')}>
              Keep what I see here
            </button>
            <button
              type="button"
              className="btn btn-quiet btn-small"
              onClick={async () => {
                const ok = await confirmAction({ title: 'Load the newer version?', message: 'What you changed here since the last save will be replaced.', confirmLabel: 'Load the newer version', tone: 'danger' });
                if (ok) await editor.resolveConflict('reload');
              }}
            >
              Load the newer version
            </button>
          </div>
        </div>
      ) : null}
      {names.length > 0 ? (
        <div className="banner" role="status">
          <p>
            <strong>Some illustrations are hidden.</strong> This wish uses the {names.join(' and the ')}, which {names.length === 1 ? 'is' : 'are'} not in your library. Add {names.length === 1 ? 'it' : 'them'} from the shop to see and use {names.length === 1 ? 'it' : 'them'}.
          </p>
          <div className="banner-actions">
            <Link to="/shop" className="btn btn-secondary btn-small">
              Open the shop
            </Link>
          </div>
        </div>
      ) : null}
    </>
  );
}

// ---- page strip ------------------------------------------------------------------------------------------

function Filmstrip() {
  const { editor } = useStudio();
  const state = editor.store.use();
  const { doc } = state;
  const full = doc.pages.length >= LIMITS.MAX_PAGES;
  return (
    <nav className="filmstrip" aria-label="Pages of this wish">
      <ol>
        {doc.pages.map((p, i) => (
          <li key={p.id}>
            <button type="button" className={i === state.page ? 'film is-current' : 'film'} aria-current={i === state.page ? 'true' : undefined} aria-label={`${p.name || `Page ${i + 1}`}, page ${i + 1} of ${doc.pages.length}`} onClick={() => editor.gotoPage(i)}>
              <PageThumb doc={doc} index={i} />
              <span className="film-number">{i + 1}</span>
            </button>
          </li>
        ))}
      </ol>
      <button type="button" className="film-add" disabled={full} onClick={() => editor.addPage()}>
        <Icon name="plus" size={18} />
        <span>Add page</span>
      </button>
    </nav>
  );
}

// ---- shortcuts -------------------------------------------------------------------------------------------

const SHORTCUTS: { keys: string; what: string }[] = [
  { keys: 'Click', what: 'Select. Shift and click adds to the selection.' },
  { keys: 'Drag on empty space', what: 'Select everything inside the box you draw.' },
  { keys: 'Double-click, or Enter', what: 'Type on a text box, or move a photo inside its frame.' },
  { keys: 'Escape', what: 'Finish typing, or clear the selection.' },
  { keys: 'Arrow keys', what: 'Nudge by one pixel. Hold Shift for ten.' },
  { keys: 'Shift while resizing', what: 'Switch between keeping the proportions and not.' },
  { keys: 'Shift while turning', what: 'Turn in steps of 15 degrees.' },
  { keys: 'Alt while dragging', what: 'Turn off snapping to guides.' },
  { keys: 'Ctrl or Cmd + Z', what: 'Undo. Add Shift to redo.' },
  { keys: 'Ctrl or Cmd + C, X, V', what: 'Copy, cut and paste. You can paste photos too.' },
  { keys: 'Ctrl or Cmd + D', what: 'Duplicate.' },
  { keys: 'Ctrl or Cmd + A', what: 'Select everything on the page.' },
  { keys: 'Ctrl or Cmd + ] and [', what: 'Bring forward and send back. Add Shift to go all the way.' },
  { keys: 'Delete', what: 'Remove the selection.' },
  { keys: 'Ctrl or Cmd + scroll', what: 'Zoom the page. Pinch with two fingers on touchscreens.' },
  { keys: 'Space + drag', what: 'Pan around a zoomed-in page.' },
  { keys: 'Right-click on an item', what: 'Quick actions: duplicate, order, lock, or remove.' },
  { keys: 'Ctrl or Cmd + S', what: 'Save now. The studio also saves by itself.' },
];

function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }): ReactNode {
  return (
    <Modal open={open} onClose={onClose} title="Keyboard shortcuts" size="md">
      <dl className="shortcut-list">
        {SHORTCUTS.map((s) => (
          <div key={s.keys}>
            <dt>{s.keys}</dt>
            <dd>{s.what}</dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}

export type { ProjectDoc };
