// The illustration and template catalogue. The list (names, categories, previews, prices) is one small
// request; a drawing is only fetched when something on a page needs it, and then kept.

import { useEffect } from 'react';
import type { AssetMeta, EmbeddedAsset, TemplateMeta } from '../../shared/types.ts';
import { api, isApiError } from './api.ts';
import { createStore } from './store.ts';
import type { CatalogPayload } from './types.ts';

export interface CatalogState {
  status: 'idle' | 'loading' | 'ready' | 'failed';
  data: CatalogPayload | null;
  assetById: Map<string, AssetMeta>;
  templateById: Map<string, TemplateMeta>;
}

export const catalogStore = createStore<CatalogState>({ status: 'idle', data: null, assetById: new Map(), templateById: new Map() });

let loading: Promise<void> | null = null;

export function loadCatalog(): Promise<void> {
  if (catalogStore.get().status === 'ready') return Promise.resolve();
  loading ??= (async () => {
    catalogStore.set((s) => ({ ...s, status: 'loading' }));
    try {
      const data = await api.get<CatalogPayload>('/api/catalog');
      catalogStore.set({ status: 'ready', data, assetById: new Map(data.assets.map((a) => [a.id, a])), templateById: new Map(data.templates.map((t) => [t.id, t])) });
    } catch (e) {
      catalogStore.set((s) => ({ ...s, status: 'failed' }));
      throw e;
    } finally {
      loading = null;
    }
  })();
  return loading;
}

/** The catalogue, loaded the first time a page asks for it. A failed load is not retried by itself: see `loadCatalog`. */
export function useCatalog(): CatalogState {
  const state = catalogStore.use();
  useEffect(() => {
    if (catalogStore.get().status === 'idle') loadCatalog().catch(() => {});
  }, []);
  return state;
}

// ---- drawings ---------------------------------------------------------------------------------------

/** Drawings fetched so far, by id. A new object each time something is added, so components can depend on it. */
export const drawingsStore = createStore<Record<string, EmbeddedAsset>>({});
/** Illustrations the person may not use yet, and the pack that unlocks each. */
export const lockedStore = createStore<Record<string, string | null>>({});

const inFlight = new Map<string, Promise<void>>();

/** Add drawings that are already in hand (for example those that came with a published wish). */
export function addDrawings(assets: Record<string, EmbeddedAsset>): void {
  drawingsStore.set((d) => ({ ...d, ...assets }));
}

const BATCH_LIMIT = 40;

function toEmbedded(a: EmbeddedAsset): EmbeddedAsset {
  return {
    id: a.id,
    w: a.w,
    h: a.h,
    kind: a.kind,
    slots: a.slots,
    ...(a.markup !== undefined ? { markup: a.markup } : {}),
    ...(a.layers ? { layers: a.layers } : {}),
  };
}

/**
 * Make sure the drawings for these ids are loaded. Free drawings are public; a premium one comes back
 * only for a person who owns its pack, and is otherwise recorded as locked.
 */
export async function loadDrawings(ids: string[]): Promise<void> {
  const have = drawingsStore.get();
  const locked = lockedStore.get();
  const want = [...new Set(ids)].filter((id) => !have[id] && !(id in locked)).sort();
  if (want.length === 0) return;
  const key = want.join(',');
  const running = inFlight.get(key);
  if (running) return running;
  const job = (async () => {
    const found: Record<string, EmbeddedAsset> = {};
    const lockedNow: Record<string, string | null> = {};
    const one = async (id: string) => {
      try {
        const a = await api.get<EmbeddedAsset>(`/api/assets/${encodeURIComponent(id)}`);
        found[id] = toEmbedded(a);
      } catch (e) {
        if (isApiError(e) && e.status === 402) lockedNow[id] = typeof e.extra.collection === 'string' ? e.extra.collection : null;
        else if (!isApiError(e) || e.status !== 404) throw e;
      }
    };
    if (want.length >= 2) {
      for (let i = 0; i < want.length; i += BATCH_LIMIT) {
        const part = want.slice(i, i + BATCH_LIMIT);
        try {
          const r = await api.get<{ assets: Record<string, EmbeddedAsset> }>(`/api/assets-batch?ids=${part.map(encodeURIComponent).join(',')}`);
          const returned = r.assets ?? {};
          for (const [id, a] of Object.entries(returned)) found[id] = toEmbedded(a);
          const catalog = catalogStore.get().assetById;
          for (const id of part) {
            if (id in found) continue;
            const meta = catalog.get(id);
            if (meta && meta.tier === 'premium') lockedNow[id] = meta.collection;
          }
        } catch {
          await Promise.all(part.map(one));
        }
      }
    } else {
      await one(want[0]!);
    }
    if (Object.keys(found).length) drawingsStore.set((d) => ({ ...d, ...found }));
    if (Object.keys(lockedNow).length) lockedStore.set((l) => ({ ...l, ...lockedNow }));
  })().finally(() => inFlight.delete(key));
  inFlight.set(key, job);
  return job;
}

/** Forget what is locked, for example after a purchase unlocks a pack. */
export function resetLocked(): void {
  lockedStore.set({});
}
