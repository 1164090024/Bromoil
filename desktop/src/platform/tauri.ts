import type { CatalogCollection, CatalogPhoto, CatalogRoot, CatalogScanEvent } from './index';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { ask, message, open, save } from '@tauri-apps/plugin-dialog';
import { error as logError, info as logInfo, warn as logWarn } from '@tauri-apps/plugin-log';
import { openUrl, revealItemInDir } from '@tauri-apps/plugin-opener';
import type { AppPaths, FileEntry, Platform } from './index';

export function tauriPlatform(): Platform {
  return {
    kind: 'tauri',
    listImages: (dir) => invoke<FileEntry[]>('list_images', { dir }),
    expandPaths: (paths) => invoke<FileEntry[]>('expand_paths', { paths }),
    sidecarLoad: (image) => invoke<unknown | null>('sidecar_load', { image }),
    sidecarLoadMany: (paths) => invoke<Record<string, unknown>>('sidecar_load_many', { paths }),
    sidecarSave: (image, sidecar, stamp) =>
      invoke<string>('sidecar_save', { image, sidecar, size: stamp?.size ?? null }),
    sidecarPath: (image) => invoke<string>('sidecar_path', { image }),
    thumbCacheRead: (path, stamp) =>
      invoke<ArrayBuffer>('thumb_cache_read', { path, size: stamp?.size ?? null, mtimeNs: stamp?.mtime_ns ?? null }),
    thumbCacheWrite: (path, data_b64, stamp) =>
      invoke<void>('thumb_cache_write', {
        path,
        dataB64: data_b64,
        size: stamp?.size ?? null,
        mtimeNs: stamp?.mtime_ns ?? null,
      }),
    storeRead: (area, name) => invoke<unknown | null>('store_read', { area, name }),
  catalogRoots: () => invoke<CatalogRoot[]>('catalog_roots'),
  catalogFacets: () => invoke<{ makes: string[]; lenses: string[] }>('catalog_facets'),
  catalogCollections: () => invoke<CatalogCollection[]>('catalog_collections'),
  catalogCreateCollection: (name) => invoke<number>('catalog_create_collection', { name }),
  catalogDeleteCollection: (id) => invoke<void>('catalog_delete_collection', { id }),
  catalogCollectionAdd: (id, photos) => invoke<number>('catalog_collection_add', { id, photos }),
  catalogCollectionRemove: (id, photos) => invoke<number>('catalog_collection_remove', { id, photos }),
  catalogAddRoot: (path) => invoke<number>('catalog_add_root', { path }),
  catalogRemoveRoot: (id) => invoke<void>('catalog_remove_root', { id }),
  catalogRelink: (id, path) => invoke<number>('catalog_relink', { id, path }),
  catalogRemovePhoto: (id) => invoke<void>('catalog_remove_photo', { id }),
  catalogRemoveMissing: (root_id) => invoke<number>('catalog_remove_missing', { rootId: root_id ?? null }),
  catalogScan: (root_id) => invoke<void>('catalog_scan', { rootId: root_id ?? null }),
  catalogQuery: (query) => invoke<{ photos: CatalogPhoto[]; total: number }>('catalog_query', { query }),
  catalogSetMarks: (paths, rating, flag) => invoke<number>('catalog_set_marks', { paths, rating: rating ?? null, flag: flag ?? null }),
  catalogMarks: (paths) => invoke<Record<string, { rating: number; flag: string }>>('catalog_marks', { paths }),
  catalogThumb: (id) => invoke<ArrayBuffer>('catalog_thumb', { id }),
  catalogStoreThumb: (id, format, dataB64) => invoke<string>('catalog_store_thumb', { id, format, dataB64 }),
  onCatalogScan: (cb) => {
    let un: (() => void) | null = null;
    void listen<CatalogScanEvent>('catalog-scan', (e) => cb(e.payload)).then((f) => {
      un = f;
    });
    return () => un?.();
  },
    storeWrite: (area, name, value) => invoke<void>('store_write', { area, name, value }),
    takeLaunchPaths: () => invoke<string[]>('take_launch_paths'),
    pathExists: (path) => invoke<boolean>('path_exists', { path }),
    ensureDir: (path) => invoke<void>('ensure_dir', { path }),
    appPaths: () => invoke<AppPaths>('app_paths'),
    async pickFolder(title) {
      const r = await open({ directory: true, multiple: false, title });
      return typeof r === 'string' ? r : null;
    },
    async pickFiles(title) {
      const r = await open({
        multiple: true,
        title,
        filters: [
          {
            name: 'Photographs',
            extensions: ['nef', 'NEF', 'arw', 'ARW', 'cr2', 'CR2', 'cr3', 'CR3', 'raf', 'RAF', 'dng', 'DNG', 'orf', 'ORF', 'rw2', 'RW2', 'pef', 'PEF', 'srw', 'SRW', 'tif', 'tiff', 'TIF', 'TIFF', 'jpg', 'jpeg', 'JPG', 'JPEG', 'png', 'PNG'],
          },
          { name: 'All files', extensions: ['*'] },
        ],
      });
      if (Array.isArray(r)) return r;
      return typeof r === 'string' ? [r] : [];
    },
    async pickSave(title, defaultPath, ext) {
      const r = await save({ title, defaultPath, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
      return r ?? null;
    },
    reveal: (path) => revealItemInDir(path),
    openUrl: (url) => openUrl(url),
    async message(title, text, kind = 'info') {
      await message(text, { title, kind });
    },
    confirm: (title, text) => ask(text, { title, kind: 'warning' }),
    onOpenPaths(cb) {
      const un = listen<string[]>('open-paths', (e) => cb(e.payload));
      return () => void un.then((f) => f());
    },
    onDrop(cb) {
      const un = getCurrentWebview().onDragDropEvent((e) => {
        if (e.payload.type === 'drop') cb(e.payload.paths);
      });
      return () => void un.then((f) => f());
    },
    setTitle: (title) => getCurrentWindow().setTitle(title),
    log(level, msg) {
      void (level === 'error' ? logError(msg) : level === 'warn' ? logWarn(msg) : logInfo(msg)).catch(() => {});
    },
    async toggleFullscreen() {
      const w = getCurrentWindow();
      await w.setFullscreen(!(await w.isFullscreen()));
    },
    windowMinimize: () => getCurrentWindow().minimize(),
    async windowToggleMaximize() {
      const w = getCurrentWindow();
      await w.toggleMaximize();
      return w.isMaximized();
    },
    windowClose: () => getCurrentWindow().close(),
    windowStartDragging: () => getCurrentWindow().startDragging(),
    windowIsMaximized: () => getCurrentWindow().isMaximized(),
    onWindowState(cb) {
      const w = getCurrentWindow();
      let last = '';
      const report = () => {
        void Promise.all([w.isMaximized(), w.isFullscreen()]).then(([maximized, fullscreen]) => {
          const key = `${maximized}:${fullscreen}`;
          if (key === last) return;
          last = key;
          cb(maximized, fullscreen);
        });
      };
      report();
      const un = w.onResized(report);
      return () => void un.then((f) => f());
    },
  };
}
