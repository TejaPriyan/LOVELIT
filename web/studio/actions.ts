// The few things in the studio that need several parts to agree: putting things on the page, uploading
// pictures and deciding where they go, and deleting one. Panels call these; they do not know how it is done.

import { LIMITS, newAssetObject, newImageObject } from '../../shared/scene.ts';
import type { ImageObj, Obj } from '../../shared/types.ts';
import { api, messageOf } from '../lib/api.ts';
import { catalogStore, drawingsStore, loadDrawings } from '../lib/catalog.ts';
import { confirmAction } from '../lib/dialog.tsx';
import { sessionStore } from '../lib/session.ts';
import { createStore, type Store } from '../lib/store.ts';
import { toast } from '../lib/toast.tsx';
import type { StudioActions, MediaItem, UiState } from './context.tsx';
import { currentPage, selectedObjects, type Editor } from './editor.ts';
import { selectAllOnEdit } from './hooks.ts';
import * as ops from './ops.ts';

const PICTURE_TYPE = /^image\/(jpeg|png|webp|gif|avif)$/;
const PICTURE_NAME = /\.(jpe?g|png|webp|gif|avif)$/i;

/** The picture as it will be sent: as it is when it is small enough, otherwise drawn again smaller. */
export async function prepareUpload(file: File, maxBytes: number): Promise<Blob> {
  if (file.size <= maxBytes && PICTURE_TYPE.test(file.type)) return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('This picture could not be read. Save it as a JPG or PNG and try again.');
  }
  const k = Math.min(1, 3000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * k));
  canvas.height = Math.max(1, Math.round(bitmap.height * k));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This picture could not be made smaller in your browser. Try a smaller one.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
  if (!blob) throw new Error('This picture could not be made smaller in your browser. Try a smaller one.');
  if (blob.size > maxBytes) throw new Error(`This picture is still larger than ${Math.round(maxBytes / 1_000_000)} MB after making it smaller. Try a smaller one.`);
  return blob;
}

export function makeActions(editor: Editor, ui: Store<UiState>, media: Store<MediaItem[]>, uploading: Store<number>, locked: { id: string; name: string }[]): StudioActions {
  /** on a narrow screen the tool panel covers the page; once something is added the page is what to look at */
  const closeSheet = () => ui.set((s) => (s.sheet === 'panel' ? { ...s, sheet: null } : s));

  const openPhotos = (forId?: string) => ui.set((s) => ({ ...s, panel: 'photos', pickFor: forId ?? null, sheet: 'panel' }));

  const addObjects = (objs: Obj[], opts: { place?: boolean; edit?: boolean } = {}): string[] => {
    const ids = editor.add(objs, opts.place === undefined ? {} : { place: opts.place });
    if (ids.length === 0) {
      if (objs.length > 0) toast.error(`This page already holds ${LIMITS.MAX_OBJECTS_PER_PAGE} things. Remove some to add more.`);
      return [];
    }
    closeSheet();
    const first = ids[0];
    if (opts.edit && first) {
      selectAllOnEdit.add(first);
      editor.startEditing(first);
    }
    return ids;
  };

  const addAsset = async (assetId: string): Promise<void> => {
    try {
      await loadDrawings([assetId]);
    } catch (e) {
      toast.error(messageOf(e));
      return;
    }
    const drawing = drawingsStore.get()[assetId];
    if (!drawing) {
      toast.error('This illustration is part of a premium pack. Add the pack from the shop to use it.');
      return;
    }
    const meta = catalogStore.get().assetById.get(assetId);
    const doc = editor.state().doc;
    const size = ops.fitInside(doc, drawing.w, drawing.h, meta?.category === 'borders' ? 0.9 : 0.4);
    addObjects([newAssetObject({ asset: assetId, w: size.w, h: size.h, name: meta?.name ?? 'Illustration' })]);
  };

  /** Empty picture frames on this page, in the order a person reads them. */
  const emptyFrames = (): ImageObj[] =>
    currentPage(editor.state())
      .objects.filter((o): o is ImageObj => o.type === 'image' && !o.mediaId && !o.hidden && !o.locked)
      .sort((a, b) => Math.round(a.y / 40) - Math.round(b.y / 40) || a.x - b.x);

  /**
   * Put pictures on the page. The frame the person chose (or has selected, if it is empty) gets the first one;
   * the others go into the page's remaining empty frames in reading order; whatever is left becomes new pictures.
   */
  const place = (items: MediaItem[], forId?: string, at?: { x: number; y: number }): void => {
    if (items.length === 0) return;
    const s = editor.state();
    const page = currentPage(s);
    const chosen = forId ?? ui.get().pickFor ?? undefined;
    const sel = selectedObjects(s);
    const selectedEmpty = sel.length === 1 && sel[0]?.type === 'image' && !sel[0].mediaId ? sel[0].id : undefined;
    const targets: string[] = [];
    const first = chosen ?? selectedEmpty;
    if (first && page.objects.some((o) => o.id === first && o.type === 'image')) targets.push(first);
    for (const f of emptyFrames()) if (!targets.includes(f.id)) targets.push(f.id);

    const fills: { id: string; item: MediaItem }[] = [];
    const extra: MediaItem[] = [];
    items.forEach((item, i) => {
      const target = targets[i];
      if (target) fills.push({ id: target, item });
      else extra.push(item);
    });

    if (fills.length > 0) {
      editor.commit((doc) => fills.reduce((d, f) => ops.patchObjects(d, s.page, [f.id], { mediaId: f.item.id, zoom: 1, panX: 0, panY: 0 }), doc));
      editor.select(fills.map((f) => f.id));
    }
    if (extra.length > 0) {
      const doc = editor.state().doc;
      const objs = extra.map((item, i) => {
        const size = ops.fitInside(doc, item.width, item.height, 0.5);
        const x = at ? at.x - size.w / 2 : (doc.width - size.w) / 2 + 36 * i;
        const y = at ? at.y - size.h / 2 : (doc.height - size.h) / 2 + 36 * i;
        return newImageObject({ mediaId: item.id, w: size.w, h: size.h, x: Math.round(x), y: Math.round(y) });
      });
      const ids = editor.add(objs, { place: false });
      if (ids.length === 0) toast.error(`This page already holds ${LIMITS.MAX_OBJECTS_PER_PAGE} things. Remove some to add more.`);
    }
    ui.set((u) => (u.pickFor ? { ...u, pickFor: null } : u));
    closeSheet();
  };

  const usePhoto = (item: MediaItem): void => place([item]);

  const addFiles = async (files: File[], at?: { x: number; y: number }, forId?: string): Promise<void> => {
    const accepted = files.filter((f) => PICTURE_TYPE.test(f.type) || PICTURE_NAME.test(f.name));
    if (accepted.length === 0) {
      toast.error('Choose a JPG, PNG, WebP or GIF picture.');
      return;
    }
    if (accepted.length < files.length) toast.info(`${files.length - accepted.length} of those ${files.length - accepted.length === 1 ? 'was' : 'were'} not a picture the studio can use, so ${files.length - accepted.length === 1 ? 'it was' : 'they were'} left out.`);
    const limits = sessionStore.get().payload?.limits;
    const room = limits ? limits.maxMedia - media.get().length : accepted.length;
    if (room <= 0) {
      toast.error(`You have reached the limit of ${limits?.maxMedia ?? 0} saved photos. Remove some you no longer need, then try again.`);
      return;
    }
    const batch = accepted.slice(0, room);
    if (batch.length < accepted.length) toast.info(`Only ${batch.length} of ${accepted.length} photos fit in your library. Remove some to add the rest.`);
    uploading.set((n) => n + batch.length);
    const done: MediaItem[] = [];
    for (const file of batch) {
      try {
        const blob = await prepareUpload(file, limits?.uploadMaxBytes ?? 10_000_000);
        const item = await api.post<MediaItem>('/api/media', undefined, { body: blob, contentType: blob.type || 'application/octet-stream' });
        media.set((list) => [item, ...list.filter((m) => m.id !== item.id)]);
        done.push(item);
      } catch (e) {
        toast.error(`${file.name}: ${messageOf(e)}`);
      } finally {
        uploading.set((n) => Math.max(0, n - 1));
      }
    }
    place(done, forId, at);
  };

  const removePhoto = async (item: MediaItem): Promise<void> => {
    const ok = await confirmAction({
      title: 'Remove this photo?',
      message: 'It is deleted from your library. Any frame in this wish that holds it becomes empty again. If it is in a wish you have shared, unpublish that wish first.',
      confirmLabel: 'Remove photo',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await api.del(`/api/media/${encodeURIComponent(item.id)}`);
      media.set((list) => list.filter((m) => m.id !== item.id));
      editor.commit((doc) => ops.clearMedia(doc, item.id));
      toast.success('Photo removed.');
    } catch (e) {
      toast.error(messageOf(e));
    }
  };

  return { openPhotos, addObjects, addAsset, usePhoto, addFiles, media, uploading, removePhoto, locked };
}

export const createMediaStore = (initial: MediaItem[]): Store<MediaItem[]> => createStore<MediaItem[]>(initial);
