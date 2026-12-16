// settings.ts — the app's own preferences (the macOS `UserDefaults` `ui2.*`).
//
// Per-viewer conveniences live in the webview's localStorage, which Tauri
// keeps in the app's data directory. The store takes its `Storage` as an
// argument (AGENTS.md trap 24): tests inject a throwaway one and never read
// the shared store.

import { createStore, type StoreApi } from 'zustand/vanilla';
import { useStore } from 'zustand';
import type { LanguageSetting } from '../i18n';
import type { SideUnit } from '@shared/params';
import { type CatalogSort, type MarkFlag, type SortOrder, CATALOG_SORTS, SORT_ORDERS } from '@shared/library';

export type ManualInterfaceScale = 100 | 115 | 130 | 150 | 175 | 200;
export type InterfaceScale = 'auto' | ManualInterfaceScale;
export const INTERFACE_SCALES: ManualInterfaceScale[] = [100, 115, 130, 150, 175, 200];
export const INTERFACE_SCALE_OPTIONS: InterfaceScale[] = ['auto', ...INTERFACE_SCALES];
export const PREVIEW_EDGES = [3840, 2560, 1920, 1080] as const;

/** What the left rail shows under its navigator. */
export type LeftTab = 'film' | 'scene' | 'masks' | 'presets' | 'history';
export const LEFT_TAB_ORDER: LeftTab[] = ['film', 'scene', 'masks', 'presets', 'history'];

/** The crop tool's guide. */
export type CropGrid = 'thirds' | 'golden' | 'center' | 'none';
export const CROP_GRIDS: CropGrid[] = ['thirds', 'golden', 'center', 'none'];

/** The rails and the filmstrip are draggable; these are the clamps (CSS px). */
export const LEFT_WIDTH: [number, number] = [240, 380];
export const RIGHT_WIDTH: [number, number] = [280, 460];
export const FILMSTRIP_HEIGHT: [number, number] = [150, 240];
const clampTo = (v: unknown, [lo, hi]: [number, number], fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : fallback;

export interface Settings {
  language: LanguageSetting;
  interfaceScale: InterfaceScale;
  previewLongEdge: number;
  sideUnit: SideUnit;
  decoupleEffects: boolean;
  recalculateEffectsAfterCrop: boolean;
  diBlueCompensation: boolean;
  /** Vulkan device index, or null for auto. */
  renderDevice: number | null;
  parametersTab: 'preDev' | 'postDev';
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  filmstripCollapsed: boolean;
  leftWidth: number;
  rightWidth: number;
  filmstripHeight: number;
  leftTab: LeftTab;
  cropGrid: CropGrid;
  /** Mark clipped highlights (red) and shadows (blue) on the canvas. */
  clipWarn: boolean;
  /** The module the app opens in: the catalog or the darkroom. */
  module: 'develop' | 'library';
  /** Filmstrip view: stars, flags and order. */
  minRating: number;
  flagFilter: MarkFlag | 'all';
  sortOrder: SortOrder;
  /** Catalog view: the same three filters, kept apart from the filmstrip's. */
  libraryMinRating: number;
  libraryFlag: MarkFlag | 'all';
  librarySort: CatalogSort;
  /** Folders the app has opened, newest first; the catalog can re-add them. */
  recentFolders: string[];
  collapsedSections: Record<string, boolean>;
  lastFolder: string | null;
  settingsPage: 'general' | 'rendering' | 'diagnostics';
}

export const SETTINGS_DEFAULT: Settings = {
  language: 'system',
  interfaceScale: 'auto',
  previewLongEdge: 2560,
  sideUnit: 'mm',
  decoupleEffects: false,
  recalculateEffectsAfterCrop: false,
  diBlueCompensation: false,
  renderDevice: null,
  parametersTab: 'preDev',
  leftCollapsed: false,
  rightCollapsed: false,
  filmstripCollapsed: false,
  leftWidth: 300,
  rightWidth: 340,
  filmstripHeight: 180,
  leftTab: 'film',
  cropGrid: 'thirds',
  clipWarn: false,
  module: 'develop',
  minRating: 0,
  flagFilter: 'all',
  sortOrder: 'name',
  libraryMinRating: 0,
  libraryFlag: 'all',
  librarySort: 'name',
  recentFolders: [],
  collapsedSections: {},
  lastFolder: null,
  settingsPage: 'general',
};

const KEY = 'ui2.settings';

export function loadSettings(storage: Pick<Storage, 'getItem'> | null): Settings {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return SETTINGS_DEFAULT;
    const o = JSON.parse(raw) as Partial<Settings>;
    const out = { ...SETTINGS_DEFAULT } as Record<string, unknown>;
    for (const k of Object.keys(SETTINGS_DEFAULT) as (keyof Settings)[]) {
      const v = o[k];
      const d = SETTINGS_DEFAULT[k];
      if (v !== undefined && (typeof v === typeof d || d === null)) out[k] = v;
    }
    const s = out as unknown as Settings;
    const rawScale = o.interfaceScale;
    if (rawScale === 'auto' || (typeof rawScale === 'number' && INTERFACE_SCALES.includes(rawScale as ManualInterfaceScale))) {
      s.interfaceScale = rawScale as InterfaceScale;
    } else {
      s.interfaceScale = SETTINGS_DEFAULT.interfaceScale;
    }
    if (!(PREVIEW_EDGES as readonly number[]).includes(s.previewLongEdge)) s.previewLongEdge = SETTINGS_DEFAULT.previewLongEdge;
    if (s.renderDevice !== null && (typeof s.renderDevice !== 'number' || s.renderDevice < 0)) s.renderDevice = null;
    // Safelight widens the rails for the 14 px ramp: move the old untouched
    // defaults to the new ones, keep any deliberate custom size.
    if (s.leftWidth === 254) s.leftWidth = SETTINGS_DEFAULT.leftWidth;
    if (s.rightWidth === 288) s.rightWidth = SETTINGS_DEFAULT.rightWidth;
    if (s.filmstripHeight === 132) s.filmstripHeight = SETTINGS_DEFAULT.filmstripHeight;
    s.leftWidth = clampTo(s.leftWidth, LEFT_WIDTH, SETTINGS_DEFAULT.leftWidth);
    s.rightWidth = clampTo(s.rightWidth, RIGHT_WIDTH, SETTINGS_DEFAULT.rightWidth);
    s.filmstripHeight = clampTo(s.filmstripHeight, FILMSTRIP_HEIGHT, SETTINGS_DEFAULT.filmstripHeight);
    if (!LEFT_TAB_ORDER.includes(s.leftTab)) s.leftTab = SETTINGS_DEFAULT.leftTab;
    if (!CROP_GRIDS.includes(s.cropGrid)) s.cropGrid = SETTINGS_DEFAULT.cropGrid;
    s.minRating = clampTo(s.minRating, [0, 5], SETTINGS_DEFAULT.minRating);
    if (!['all', 'none', 'pick', 'reject'].includes(s.flagFilter)) s.flagFilter = SETTINGS_DEFAULT.flagFilter;
    if (!SORT_ORDERS.includes(s.sortOrder)) s.sortOrder = SETTINGS_DEFAULT.sortOrder;
    s.libraryMinRating = clampTo(s.libraryMinRating, [0, 5], SETTINGS_DEFAULT.libraryMinRating);
    if (!['all', 'none', 'pick', 'reject'].includes(s.libraryFlag)) s.libraryFlag = SETTINGS_DEFAULT.libraryFlag;
    if (!CATALOG_SORTS.includes(s.librarySort)) s.librarySort = SETTINGS_DEFAULT.librarySort;
    if (!Array.isArray(s.recentFolders)) s.recentFolders = [];
    s.recentFolders = [...new Set(s.recentFolders.filter((p): p is string => typeof p === 'string' && p.trim() !== ''))].slice(0, 8);
    if (s.module !== 'develop' && s.module !== 'library') s.module = SETTINGS_DEFAULT.module;
    return s;
  } catch {
    return SETTINGS_DEFAULT;
  }
}

export interface SettingsStore extends Settings {
  set<K extends keyof Settings>(key: K, value: Settings[K]): void;
  toggleSection(key: string): void;
}

export function createSettingsStore(storage: Pick<Storage, 'getItem' | 'setItem'> | null): StoreApi<SettingsStore> {
  return createStore<SettingsStore>((set, get) => ({
    ...loadSettings(storage),
    set(key, value) {
      set({ [key]: value } as Partial<SettingsStore>);
      persist(get());
    },
    toggleSection(key) {
      const c = { ...get().collapsedSections };
      c[key] = !c[key];
      set({ collapsedSections: c });
      persist(get());
    },
  }));
  function persist(s: SettingsStore) {
    queueMicrotask(() => {
      try {
        const out: Record<string, unknown> = {};
        for (const k of Object.keys(SETTINGS_DEFAULT)) out[k] = (s as unknown as Record<string, unknown>)[k];
        storage?.setItem(KEY, JSON.stringify(out));
      } catch {
        /* private window, blocked storage: the setting lasts the session */
      }
    });
  }
}

function defaultStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export const settingsStore = createSettingsStore(defaultStorage());
export function useSettings<T>(sel: (s: SettingsStore) => T): T {
  return useStore(settingsStore, sel);
}
