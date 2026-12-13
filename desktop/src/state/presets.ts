// presets.ts — named looks (film + paper + the grade), separate from the
// export recipes. They are the user's own data, so they live in their own
// localStorage key rather than in ui2.settings, and survive a layout reset.

import { createStore, type StoreApi } from 'zustand/vanilla';
import { useStore } from 'zustand';
import type { Adjustments } from '@shared/adjustments';
import type { FilmParams } from '@shared/params';

export interface Preset {
  id: string;
  name: string;
  params: FilmParams;
  adjustments: Adjustments;
  updatedAt: number;
}

export interface PresetsStore {
  items: Preset[];
  /** Save the current look; a name that already exists is updated in place. */
  save(name: string, params: FilmParams, adjustments: Adjustments): void;
  remove(id: string): void;
  rename(id: string, name: string): void;
  overwrite(id: string, params: FilmParams, adjustments: Adjustments): void;
}

const KEY = 'ui2.presets';
const LIMIT = 100;

const id = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

function load(storage: Pick<Storage, 'getItem'> | null): Preset[] {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (p): p is Preset =>
          !!p &&
          typeof p === 'object' &&
          typeof (p as Preset).id === 'string' &&
          typeof (p as Preset).name === 'string' &&
          !!(p as Preset).params &&
          typeof (p as Preset).params === 'object' &&
          !!(p as Preset).adjustments &&
          typeof (p as Preset).adjustments === 'object',
      )
      .slice(-LIMIT);
  } catch {
    return [];
  }
}

export function createPresetsStore(storage: Pick<Storage, 'getItem' | 'setItem'> | null): StoreApi<PresetsStore> {
  const store = createStore<PresetsStore>((set, get) => {
    const commit = (items: Preset[]) => {
      set({ items: items.slice(-LIMIT) });
      queueMicrotask(() => {
        try {
          storage?.setItem(KEY, JSON.stringify(get().items));
        } catch {
          /* blocked storage: the presets last the session */
        }
      });
    };
    return {
      items: load(storage),
      save(name, params, adjustments) {
        const clean = name.trim();
        if (!clean) return;
        const now = Date.now();
        const items = get().items.slice();
        const at = items.findIndex((p) => p.name.toLowerCase() === clean.toLowerCase());
        if (at >= 0) items[at] = { ...items[at]!, name: clean, params, adjustments, updatedAt: now };
        else items.push({ id: id(), name: clean, params, adjustments, updatedAt: now });
        commit(items);
      },
      remove(presetId) {
        commit(get().items.filter((p) => p.id !== presetId));
      },
      rename(presetId, name) {
        const clean = name.trim();
        if (!clean) return;
        commit(get().items.map((p) => (p.id === presetId ? { ...p, name: clean, updatedAt: Date.now() } : p)));
      },
      overwrite(presetId, params, adjustments) {
        commit(get().items.map((p) => (p.id === presetId ? { ...p, params, adjustments, updatedAt: Date.now() } : p)));
      },
    };
  });
  return store;
}

function defaultStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export const presetsStore = createPresetsStore(defaultStorage());
export function usePresets<T>(sel: (s: PresetsStore) => T): T {
  return useStore(presetsStore, sel);
}
