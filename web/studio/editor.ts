// The editor's brain: the document being edited, its undo history, what is selected, and saving. It has no
// idea what the screen looks like; panels and the canvas read its state and call its methods. Saving and text
// measuring are passed in, so the tests can run all of this without a browser or a server.

import type { AlignTo } from '../../shared/geometry.ts';
import { normalizeDoc, type ZMove } from '../../shared/scene.ts';
import type { Measure } from '../../shared/textlayout.ts';
import type { Obj, ProjectDoc } from '../../shared/types.ts';
import { createStore, type Store } from '../lib/store.ts';
import * as ops from './ops.ts';

export type SaveState = 'saved' | 'saving' | 'unsaved' | 'offline' | 'error' | 'conflict';

export interface EditorState {
  doc: ProjectDoc;
  past: ProjectDoc[];
  future: ProjectDoc[];
  page: number;
  selection: string[];
  /** the text object being typed into on the canvas */
  editing: string | null;
  /** the picture being moved inside its frame */
  cropping: string | null;
  /** the server's revision this document was last saved as */
  rev: number;
  /** goes up with every change; `savedVersion` is the one the server has */
  version: number;
  savedVersion: number;
  save: SaveState;
  saveMessage: string;
  lastSavedAt: number | null;
  /** the server's newer revision, when saving found a conflict */
  currentRev: number | null;
}

export interface SaveResult {
  rev: number;
  updatedAt: number;
}

export class SaveFailure extends Error {
  readonly kind: 'conflict' | 'offline' | 'other';
  readonly currentRev: number | null;
  constructor(kind: 'conflict' | 'offline' | 'other', message: string, currentRev: number | null = null) {
    super(message);
    this.kind = kind;
    this.currentRev = currentRev;
  }
}

export interface EditorOptions {
  id: string;
  doc: ProjectDoc;
  rev: number;
  measure: Measure;
  /** write the document to the server; throw a SaveFailure when it cannot */
  save: (rev: number, doc: ProjectDoc) => Promise<SaveResult>;
  /** fetch the server's current copy, used to resolve a conflict by reloading */
  reload: () => Promise<{ doc: ProjectDoc; rev: number }>;
  /** milliseconds to wait after the last change before saving */
  saveDelay?: number;
  now?: () => number;
}

const HISTORY_LIMIT = 100;
const COALESCE_MS = 900;
const LAYOUT_KEYS = new Set(['text', 'font', 'size', 'weight', 'italic', 'letterSpacing', 'lineHeight', 'padding', 'w', 'align']);

let clipboard: Obj[] = [];
let pastes = 0;

export function createEditor(opts: EditorOptions) {
  const now = opts.now ?? (() => Date.now());
  const doc0 = normalizeDoc(opts.doc);
  const store: Store<EditorState> = createStore<EditorState>({
    doc: doc0,
    past: [],
    future: [],
    page: 0,
    selection: [],
    editing: null,
    cropping: null,
    rev: opts.rev,
    version: 0,
    savedVersion: 0,
    save: 'saved',
    saveMessage: '',
    lastSavedAt: null,
    currentRev: null,
  });
  const get = () => store.get();
  const set = (fn: (s: EditorState) => EditorState) => store.set(fn);

  let lastKey = '';
  let lastAt = 0;
  let base: ProjectDoc | null = null; // the document as it was when a drag began
  let timer: ReturnType<typeof setTimeout> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let retries = 0;
  let saving: Promise<boolean> | null = null;
  let disposed = false;
  /** when the oldest unsaved change was made: a person who never pauses still gets their work saved */
  let dirtySince: number | null = null;
  let seenVersion = 0;

  // ---- changing the document -----------------------------------------------------------------------

  const prune = (s: EditorState, doc: ProjectDoc): Pick<EditorState, 'selection' | 'editing' | 'cropping' | 'page'> => {
    const page = Math.max(0, Math.min(doc.pages.length - 1, s.page));
    const ids = new Set((doc.pages[page]?.objects ?? []).map((o) => o.id));
    return {
      page,
      selection: page === s.page ? s.selection.filter((id) => ids.has(id)) : [],
      editing: page === s.page && s.editing && ids.has(s.editing) ? s.editing : null,
      cropping: page === s.page && s.cropping && ids.has(s.cropping) ? s.cropping : null,
    };
  };

  /** Make `next` the document and remember the old one for undo. Same-key changes close together are one step. */
  function commit(fn: (doc: ProjectDoc) => ProjectDoc, key = ''): boolean {
    const s = get();
    const next = fn(s.doc);
    if (next === s.doc) return false;
    const t = now();
    const merge = key !== '' && key === lastKey && t - lastAt < COALESCE_MS && s.past.length > 0;
    lastKey = key;
    lastAt = t;
    set((c) => ({
      ...c,
      ...prune(c, next),
      doc: next,
      past: merge ? c.past : [...c.past, c.doc].slice(-HISTORY_LIMIT),
      future: [],
      version: c.version + 1,
      save: c.save === 'conflict' ? 'conflict' : 'unsaved',
    }));
    return true;
  }

  const gesture = {
    /** Start a drag or a slider: nothing is added to the undo history until it ends. */
    begin(): void {
      base = get().doc;
    },
    /** Show the result of the drag so far. `fn` always starts from the document as it was at `begin`. */
    preview(fn: (doc: ProjectDoc) => ProjectDoc): void {
      if (!base) return;
      const next = fn(base);
      set((s) => ({ ...s, doc: next }));
    },
    end(): void {
      const start = base;
      base = null;
      if (!start) return;
      const s = get();
      if (s.doc === start) return;
      lastKey = '';
      set((c) => ({ ...c, ...prune(c, c.doc), past: [...c.past, start].slice(-HISTORY_LIMIT), future: [], version: c.version + 1, save: c.save === 'conflict' ? 'conflict' : 'unsaved' }));
    },
    cancel(): void {
      const start = base;
      base = null;
      if (start) set((s) => ({ ...s, doc: start }));
    },
  };

  function undo(): void {
    const s = get();
    const prev = s.past[s.past.length - 1];
    if (!prev) return;
    lastKey = '';
    set((c) => ({ ...c, ...prune(c, prev), doc: prev, past: c.past.slice(0, -1), future: [c.doc, ...c.future], version: c.version + 1, save: c.save === 'conflict' ? 'conflict' : 'unsaved' }));
  }
  function redo(): void {
    const s = get();
    const next = s.future[0];
    if (!next) return;
    lastKey = '';
    set((c) => ({ ...c, ...prune(c, next), doc: next, past: [...c.past, c.doc].slice(-HISTORY_LIMIT), future: c.future.slice(1), version: c.version + 1, save: c.save === 'conflict' ? 'conflict' : 'unsaved' }));
  }

  // ---- selection and pages -------------------------------------------------------------------------

  const select = (ids: string[]) => set((s) => (s.selection.length === ids.length && s.selection.every((id, i) => id === ids[i]) ? s : { ...s, selection: ids, editing: null, cropping: null }));
  const toggle = (id: string) => set((s) => ({ ...s, selection: s.selection.includes(id) ? s.selection.filter((x) => x !== id) : [...s.selection, id], editing: null, cropping: null }));
  const selectAll = () => set((s) => ({ ...s, selection: (s.doc.pages[s.page]?.objects ?? []).filter((o) => !o.hidden).map((o) => o.id), editing: null, cropping: null }));
  const clear = () => select([]);
  const gotoPage = (i: number) => set((s) => (i === s.page || i < 0 || i >= s.doc.pages.length ? s : { ...s, page: i, selection: [], editing: null, cropping: null }));

  const startEditing = (id: string) => set((s) => ({ ...s, selection: [id], editing: id, cropping: null }));
  const stopEditing = () => set((s) => (s.editing ? { ...s, editing: null } : s));
  const startCropping = (id: string) => set((s) => ({ ...s, selection: [id], cropping: id, editing: null }));
  const stopCropping = () => set((s) => (s.cropping ? { ...s, cropping: null } : s));

  // ---- editing objects -----------------------------------------------------------------------------

  /** Set fields on objects. Text boxes grow when their words need more room. */
  function patch(ids: readonly string[], fields: ops.ObjPatch, key = ''): void {
    const layoutChange = Object.keys(fields).some((k) => LAYOUT_KEYS.has(k));
    commit((doc) => {
      const page = get().page;
      let next = ops.patchObjects(doc, page, ids, fields);
      if (layoutChange) next = ops.mapObjects(next, page, ids, (o) => (o.type === 'text' ? ops.growToFit(o, opts.measure) : o));
      return next;
    }, key);
  }
  const patchSelected = (fields: ops.ObjPatch, key = '') => patch(get().selection, fields, key);

  /**
   * Make every text box on this page tall enough for its words again, for example once a font has finished
   * loading. It is a correction, not an edit of the person's, so it adds nothing to the undo history.
   */
  function refitText(): void {
    const s = get();
    const next = ops.mapObjects(s.doc, s.page, null, (o) => (o.type === 'text' ? ops.growToFit(o, opts.measure) : o));
    if (next === s.doc) return;
    set((c) => ({ ...c, doc: next, version: c.version + 1, save: c.save === 'conflict' ? 'conflict' : 'unsaved' }));
  }

  function add(objs: Obj[], opts2: { place?: boolean } = {}): string[] {
    const s = get();
    const placed = opts2.place === false ? objs : objs.map((o) => ops.placeInMiddle(s.doc, s.page, o));
    const sized = placed.map((o) => (o.type === 'text' ? ops.growToFit(o, opts.measure) : o));
    if (!ops.canAddObject(s.doc, s.page, sized.length)) return [];
    commit((doc) => ops.addObjects(doc, get().page, sized));
    const ids = sized.map((o) => o.id);
    select(ids);
    return ids;
  }

  function removeSelected(): void {
    const ids = get().selection.filter((id) => !(get().doc.pages[get().page]?.objects.find((o) => o.id === id)?.locked ?? false));
    if (ids.length === 0) return;
    commit((doc) => ops.removeObjects(doc, get().page, ids));
  }

  function duplicateSelected(): void {
    const s = get();
    const result = ops.duplicateObjects(s.doc, s.page, s.selection);
    if (result.ids.length === 0) return;
    commit(() => result.doc);
    select(result.ids);
  }

  function copy(): void {
    const s = get();
    const chosen = (s.doc.pages[s.page]?.objects ?? []).filter((o) => s.selection.includes(o.id));
    if (chosen.length === 0) return;
    clipboard = structuredClone(chosen);
    pastes = 0;
  }
  function paste(): void {
    if (clipboard.length === 0) return;
    pastes += 1;
    const copies = ops.cloneObjects(clipboard, 36 * pastes);
    add(copies, { place: false });
  }
  function cut(): void {
    copy();
    removeSelected();
  }

  const reorderSelected = (move: ZMove) => commit((doc) => ops.reorderObjects(doc, get().page, get().selection, move));
  const nudge = (dx: number, dy: number) => commit((doc) => ops.moveObjects(doc, get().page, get().selection, dx, dy), `nudge:${get().selection.join(',')}`);
  const align = (to: AlignTo, toPage = true) => commit((doc) => ops.alignObjects(doc, get().page, get().selection, to, toPage));
  const distribute = (axis: 'x' | 'y') => commit((doc) => ops.distributeObjects(doc, get().page, get().selection, axis));

  // ---- pages ----------------------------------------------------------------------------------------

  function addPage(): void {
    const s = get();
    const r = ops.addPageAfter(s.doc, s.page);
    if (r.doc === s.doc) return;
    commit(() => r.doc);
    gotoPage(r.index);
  }
  function duplicatePageHere(index = get().page): void {
    const s = get();
    const r = ops.duplicatePageAt(s.doc, index);
    if (r.doc === s.doc) return;
    commit(() => r.doc);
    gotoPage(r.index);
  }
  function removePage(index = get().page): void {
    const s = get();
    const r = ops.removePageAt(s.doc, index);
    if (r.doc === s.doc) return;
    commit(() => r.doc);
    set((c) => ({ ...c, page: r.index, selection: [] }));
  }
  function movePage(from: number, to: number): void {
    commit((doc) => ops.movePage(doc, from, to));
    set((c) => ({ ...c, page: Math.max(0, Math.min(c.doc.pages.length - 1, to)), selection: [] }));
  }

  // ---- saving ----------------------------------------------------------------------------------------

  const MAX_WAIT_MS = 8000;
  function schedule(delay = opts.saveDelay ?? 1200): void {
    if (disposed) return;
    clearTimeout(timer);
    dirtySince ??= now();
    const wait = Math.max(0, Math.min(delay, MAX_WAIT_MS - (now() - dirtySince)));
    timer = setTimeout(() => void flush(), wait);
  }

  /** Save now if there is anything to save. Resolves true when the server has everything. */
  function flush(): Promise<boolean> {
    clearTimeout(timer);
    clearTimeout(retry);
    if (saving) return saving.then(() => flush());
    const s = get();
    if (s.version === s.savedVersion) return Promise.resolve(s.save !== 'conflict');
    if (s.save === 'conflict') return Promise.resolve(false);
    const sent = s.version;
    const sentDoc = s.doc;
    dirtySince = null;
    set((c) => ({ ...c, save: 'saving', saveMessage: '' }));
    saving = opts
      .save(s.rev, sentDoc)
      .then((res) => {
        retries = 0;
        set((c) => ({ ...c, rev: res.rev, savedVersion: sent, lastSavedAt: res.updatedAt, save: c.version === sent ? 'saved' : 'unsaved', saveMessage: '', currentRev: null }));
        return true;
      })
      .catch((e: unknown) => {
        const f = e instanceof SaveFailure ? e : new SaveFailure('other', e instanceof Error ? e.message : 'The wish could not be saved.');
        if (f.kind === 'conflict') set((c) => ({ ...c, save: 'conflict', saveMessage: f.message, currentRev: f.currentRev }));
        else if (f.kind === 'offline') {
          retries += 1;
          set((c) => ({ ...c, save: 'offline', saveMessage: f.message }));
          retry = setTimeout(() => void flush(), Math.min(30_000, 2000 * 2 ** Math.min(retries, 4)));
        } else set((c) => ({ ...c, save: 'error', saveMessage: f.message }));
        return false;
      })
      .finally(() => {
        saving = null;
        const c = get();
        if (!disposed && c.version !== c.savedVersion && (c.save === 'unsaved' || c.save === 'saved')) schedule();
      });
    return saving;
  }

  /** After a conflict: keep what is on this screen (replacing the newer copy) or take the newer copy. */
  async function resolveConflict(choice: 'keep' | 'reload'): Promise<void> {
    if (choice === 'keep') {
      const rev = get().currentRev;
      if (rev === null) return;
      set((c) => ({ ...c, rev, save: 'unsaved', saveMessage: '', currentRev: null }));
      await flush();
      return;
    }
    const fresh = await opts.reload();
    const doc = normalizeDoc(fresh.doc);
    set((c) => ({ ...c, ...prune({ ...c, selection: [], editing: null, cropping: null }, doc), doc, past: [], future: [], rev: fresh.rev, version: c.version + 1, savedVersion: c.version + 1, save: 'saved', saveMessage: '', currentRev: null }));
  }

  /** Try again after a failed save. */
  function retrySave(): void {
    set((c) => (c.save === 'error' || c.save === 'offline' ? { ...c, save: 'unsaved' } : c));
    void flush();
  }

  const unsubscribe = store.subscribe(() => {
    const s = get();
    if (s.version === seenVersion) return;
    seenVersion = s.version;
    if (s.version !== s.savedVersion && s.save === 'unsaved') schedule();
  });
  const dispose = () => {
    disposed = true;
    clearTimeout(timer);
    clearTimeout(retry);
    unsubscribe();
  };

  return {
    id: opts.id,
    store,
    measure: opts.measure,
    state: get,
    commit,
    gesture,
    undo,
    redo,
    select,
    toggle,
    selectAll,
    clear,
    gotoPage,
    startEditing,
    stopEditing,
    startCropping,
    stopCropping,
    patch,
    patchSelected,
    refitText,
    add,
    removeSelected,
    duplicateSelected,
    copy,
    cut,
    paste,
    reorderSelected,
    nudge,
    align,
    distribute,
    addPage,
    duplicatePage: duplicatePageHere,
    removePage,
    movePage,
    flush,
    resolveConflict,
    retrySave,
    dispose,
  };
}

export type Editor = ReturnType<typeof createEditor>;

/** The current page of the editor's document. */
export const currentPage = (s: EditorState) => s.doc.pages[s.page] ?? (s.doc.pages[0] as ProjectDoc['pages'][number]);
export const selectedObjects = (s: EditorState): Obj[] => currentPage(s).objects.filter((o) => s.selection.includes(o.id));
