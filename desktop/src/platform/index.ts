// platform — everything the app asks of the operating system, behind one
// interface: Tauri commands and plugins in the app, an in-memory stand-in in
// the browser (layout harness, plain `vite`).

import { inTauri } from '../host/transport';
import { browserPlatform } from './browser';
import { tauriPlatform } from './tauri';

export interface FileEntry {
  path: string;
  name: string;
  size: number;
  mtime_ms: number;
  /** Exact mtime in ns as a decimal string, to key local caches without a remote stat. */
  mtime_ns?: string;
}

/** Folder-listing stamp passed to cache/save commands to avoid SMB metadata calls. */
export interface FileStamp {
  size: number;
  mtime_ns?: string;
}

export interface CatalogRoot {
  id: number;
  path: string;
  added_at: number;
  last_scan: number | null;
  photos: number;
}

export interface CatalogPhoto {
  id: number;
  path: string;
  name: string;
  dir: string;
  ext: string;
  size: number;
  mtime_ms: number;
  width: number | null;
  height: number | null;
  make: string | null;
  model: string | null;
  lens: string | null;
  iso: number | null;
  shutter: number | null;
  aperture: number | null;
  focal: number | null;
  captured_at: string | null;
  orientation: number | null;
  rating: number;
  flag: string;
  missing: boolean;
  thumb: boolean;
}

export interface CatalogCollection {
  id: number;
  name: string;
  created_at: number;
  photos: number;
}

/** Distinct EXIF values for the catalog's filter menus. */
export interface CatalogFacets {
  makes: string[];
  lenses: string[];
}

export interface CatalogQuery {
  root?: number | null;
  collection?: number | null;
  dir?: string | null;
  search?: string;
  min_rating?: number;
  flag?: string;
  /** Only rows whose file has disappeared. */
  missing?: boolean;
  make?: string;
  model?: string;
  lens?: string;
  from?: string;
  to?: string;
  sort?: string;
  limit?: number;
  offset?: number;
}

export interface CatalogScanEvent {
  phase: 'start' | 'scan' | 'enrich' | 'root-done' | 'done' | 'error';
  root?: number;
  scanned?: number;
  added?: number;
  updated?: number;
  missing?: number;
  enriched?: number;
  total?: number;
  message?: string;
}

export interface AppPaths {
  appData: string;
  sidecars: string;
  logs: string;
  home: string;
  pictures: string;
  os: string;
  version: string;
}

export interface Platform {
  readonly kind: 'tauri' | 'browser';
  listImages(dir: string): Promise<FileEntry[]>;
  expandPaths(paths: string[]): Promise<FileEntry[]>;
  sidecarLoad(image: string): Promise<unknown | null>;
  /** Local sidecars for a folder batch (no remote recovery probes). */
  sidecarLoadMany(paths: string[]): Promise<Record<string, unknown>>;
  sidecarSave(image: string, sidecar: unknown, stamp?: FileStamp): Promise<string>;
  sidecarPath(image: string): Promise<string>;
  /** The develop filmstrip's cached JPEG for a frame path + file identity. */
  thumbCacheRead(path: string, stamp?: FileStamp): Promise<ArrayBuffer>;
  thumbCacheWrite(path: string, dataB64: string, stamp?: FileStamp): Promise<void>;
  storeRead(area: string, name: string): Promise<unknown | null>;
  storeWrite(area: string, name: string, value: unknown): Promise<void>;
  catalogRoots(): Promise<CatalogRoot[]>;
  catalogFacets(): Promise<CatalogFacets>;
  catalogCollections(): Promise<CatalogCollection[]>;
  catalogCreateCollection(name: string): Promise<number>;
  catalogDeleteCollection(id: number): Promise<void>;
  catalogCollectionAdd(id: number, photos: number[]): Promise<number>;
  catalogCollectionRemove(id: number, photos: number[]): Promise<number>;
  catalogAddRoot(path: string): Promise<number>;
  catalogRemoveRoot(id: number): Promise<void>;
  /** Point a missing row at the file's new path; returns the surviving id. */
  catalogRelink(id: number, path: string): Promise<number>;
  catalogRemovePhoto(id: number): Promise<void>;
  catalogRemoveMissing(rootId?: number): Promise<number>;
  catalogScan(rootId?: number): Promise<void>;
  catalogQuery(query: CatalogQuery): Promise<{ photos: CatalogPhoto[]; total: number }>;
  catalogSetMarks(paths: string[], rating?: number, flag?: string): Promise<number>;
  catalogThumb(id: number): Promise<ArrayBuffer>;
  catalogStoreThumb(id: number, format: string, dataB64: string): Promise<string>;
  catalogMarks(paths: string[]): Promise<Record<string, { rating: number; flag: string }>>;
  onCatalogScan(cb: (event: CatalogScanEvent) => void): () => void;
  takeLaunchPaths(): Promise<string[]>;
  pathExists(path: string): Promise<boolean>;
  ensureDir(path: string): Promise<void>;
  appPaths(): Promise<AppPaths>;
  pickFolder(title: string): Promise<string | null>;
  pickFiles(title: string): Promise<string[]>;
  pickSave(title: string, defaultPath: string, ext: string): Promise<string | null>;
  reveal(path: string): Promise<void>;
  openUrl(url: string): Promise<void>;
  message(title: string, text: string, kind?: 'info' | 'warning' | 'error'): Promise<void>;
  confirm(title: string, text: string): Promise<boolean>;
  onOpenPaths(cb: (paths: string[]) => void): () => void;
  onDrop(cb: (paths: string[]) => void): () => void;
  setTitle(title: string): Promise<void>;
  log(level: 'info' | 'warn' | 'error', message: string): void;
  toggleFullscreen(): Promise<void>;
  // Custom window chrome (frameless Tauri window).
  windowMinimize(): Promise<void>;
  windowToggleMaximize(): Promise<boolean>;
  windowClose(): Promise<void>;
  windowStartDragging(): Promise<void>;
  windowIsMaximized(): Promise<boolean>;
  onWindowState(cb: (maximized: boolean, fullscreen: boolean) => void): () => void;
}

let instance: Platform | null = null;
export function platform(): Platform {
  if (!instance) instance = inTauri() ? tauriPlatform() : browserPlatform();
  return instance;
}

/** The path's last component, whichever separator the OS uses. */
export const baseName = (p: string) => p.split(/[\\/]/).pop() ?? p;
export const dirName = (p: string) => {
  const i = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\'));
  return i > 0 ? p.slice(0, i) : p;
};
export const joinPath = (dir: string, name: string) => {
  const sep = dir.includes('\\') && !dir.includes('/') ? '\\' : '/';
  return dir.endsWith(sep) ? dir + name : dir + sep + name;
};
