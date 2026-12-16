// What every part of the studio shares: the editor, the screen state (which panel is open, zoom, the
// preview clock), the person's uploaded pictures, and the few actions that need several parts to agree
// (opening the photo picker, adding an illustration).

import { createContext, useContext } from 'react';
import { REST } from '../../shared/render.ts';
import type { MediaRef, Obj } from '../../shared/types.ts';
import { createStore, type Store } from '../lib/store.ts';
import type { Editor } from './editor.ts';

export type PanelId = 'text' | 'photos' | 'art' | 'shapes' | 'background' | 'animate' | 'pages' | 'letter' | 'layers';

export interface UiState {
  /** the panel open on the left; null when closed */
  panel: PanelId | null;
  zoom: 'fit' | number;
  /** the zoom actually in use (the canvas reports it, because "fit" depends on the space available) */
  scale: number;
  /** the moment of the page's animation being shown; REST means the finished page */
  t: number;
  playing: boolean;
  snap: boolean;
  /** when set, the next photo chosen fills this picture slot */
  pickFor: string | null;
  /** on a narrow screen, which sheet is open over the page: a tool panel or the properties of the selection */
  sheet: 'panel' | 'inspector' | null;
  /** the dialog open over the studio, if any */
  dialog: 'preview' | 'share' | 'export' | 'shortcuts' | null;
}

export const createUi = (): Store<UiState> => createStore<UiState>({ panel: 'art', zoom: 'fit', scale: 0.3, t: REST, playing: false, snap: true, pickFor: null, sheet: null, dialog: null });

export interface MediaItem extends MediaRef {
  createdAt?: number;
  bytes?: number;
}

export interface StudioActions {
  /** open the Photos panel; a picture chosen there fills the slot `forId`, if given */
  openPhotos(forId?: string): void;
  /** put new things on the page; says so when the page is full. Returns the ids that were added. */
  addObjects(objs: Obj[], opts?: { place?: boolean; edit?: boolean }): string[];
  /** put an illustration on the page */
  addAsset(id: string): Promise<void>;
  /** put an uploaded picture on the page, in the empty frame it is meant for if there is one */
  usePhoto(item: MediaItem): void;
  /** upload pictures and put them on the page (at a point, when dropped) or into a slot */
  addFiles(files: File[], at?: { x: number; y: number }, forId?: string): Promise<void>;
  /** the lists of pictures, kept in step with uploads and deletions */
  media: Store<MediaItem[]>;
  /** how many pictures are being uploaded right now */
  uploading: Store<number>;
  /** delete a picture from the library (after asking); frames that held it become empty */
  removePhoto(item: MediaItem): Promise<void>;
  /** the collections the project uses but the person does not own */
  locked: { id: string; name: string }[];
}

export interface StudioContextValue {
  editor: Editor;
  ui: Store<UiState>;
  actions: StudioActions;
}

export const StudioCtx = createContext<StudioContextValue | null>(null);

export function useStudio(): StudioContextValue {
  const v = useContext(StudioCtx);
  if (!v) throw new Error('useStudio was used outside the studio');
  return v;
}
