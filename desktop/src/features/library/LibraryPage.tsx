// LibraryPage.tsx — the catalog's grid: roots and collections on the left, a
// virtualised photograph grid in the middle, the selected frame's facts on the
// right. Double-click opens the frame in Develop; the marks here are the
// catalog's. A missing photograph stays in the index until it is relinked or
// removed, so a moved file does not silently lose its stars.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { PillMenu } from '../../controls/controls';
import { useFrameQueue } from '../../app/useFrameQueue';
import { Button } from '../../design/primitives';
import { tz } from '../../i18n';
import {
  baseName,
  platform,
  type CatalogCollection,
  type CatalogFacets,
  type CatalogPhoto,
  type CatalogRoot,
  type CatalogScanEvent,
} from '../../platform';
import { openPaths, setModule, useSession } from '../../state/session';
import { settingsStore, useSettings } from '../../state/settings';
import { useUiScale } from '../../state/uiScale';
import type { CatalogSort, MarkFlag } from '@shared/library';
import { catalogThumbs } from './catalogThumbs';
import { ModuleSwitch } from '../../app/ModuleSwitch';
import { AppMenuButton, DragRegion, WindowControls } from '../../app/WindowChrome';

const BASE_PAD = 18;
const BASE_GAP = 12;
const BASE_CELL_W = 168;
const BASE_CAPTION_H = 34;
/** One catalog query page; the status bar offers the next one. */
const PAGE = 500;

type FlagFilter = MarkFlag | 'all';

let version = 0;
catalogThumbs.onChange(() => version++);
const thumbVersion = () => version;

function useCatalogThumb(photo: CatalogPhoto): string | null {
  useSyncExternalStore(
    (cb) => catalogThumbs.onChange(cb),
    () => thumbVersion(),
  );
  return catalogThumbs.get(photo);
}

function GridThumb({ photo }: { photo: CatalogPhoto }) {
  const url = useCatalogThumb(photo);
  const [shown, setShown] = useState(false);
  useEffect(() => setShown(false), [url]);
  if (photo.missing) {
    return (
      <div className="grid-thumb">
        <span className="grid-missing">{tz('Missing', '缺失')}</span>
      </div>
    );
  }
  return (
    <div className="grid-thumb">
      {url ? (
        <img className={shown ? 'shown' : undefined} src={url} alt="" draggable={false} onLoad={() => setShown(true)} />
      ) : (
        <span className="grid-missing">{tz('Preview…', '预览…')}</span>
      )}
    </div>
  );
}

export function LibraryPage() {
  const selection = useSession((s) => s.selection);
  const minRating = useSettings((s) => s.libraryMinRating);
  const flag = useSettings((s) => s.libraryFlag);
  const sort = useSettings((s) => s.librarySort);
  const recent = useSettings((s) => s.recentFolders);
  const scale = useUiScale();
  const PAD = Math.round(BASE_PAD * scale);
  const GAP = Math.round(BASE_GAP * scale);
  const CELL_W = Math.round(BASE_CELL_W * scale);
  const CAPTION_H = Math.round(BASE_CAPTION_H * scale);
  const ROW_H = Math.round((CELL_W * 2) / 3) + CAPTION_H + GAP;
  const [roots, setRoots] = useState<CatalogRoot[]>([]);
  const [facets, setFacets] = useState<CatalogFacets>({ makes: [], lenses: [] });
  const [collections, setCollections] = useState<CatalogCollection[]>([]);
  const [rootId, setRootId] = useState<number | null>(null);
  const [collectionId, setCollectionId] = useState<number | null>(null);
  const [missingOnly, setMissingOnly] = useState(false);
  const [missingCount, setMissingCount] = useState(0);
  const [newCollection, setNewCollection] = useState('');
  const [search, setSearch] = useState('');
  const [make, setMake] = useState('');
  const [lens, setLens] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [photos, setPhotos] = useState<CatalogPhoto[]>([]);
  const [total, setTotal] = useState(0);
  const [picked, setPicked] = useState<number[]>([]);
  const [cursor, setCursor] = useState<number | null>(null);
  const [anchor, setAnchor] = useState<number | null>(null);
  const [scan, setScan] = useState<CatalogScanEvent | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [viewport, setViewport] = useState({ width: 800, height: 600 });
  const [scrollTop, setScrollTop] = useState(0);
  const scrollFrame = useFrameQueue<number>(setScrollTop);
  const main = useRef<HTMLDivElement>(null);
  /** Invalidates responses from a filter/selection the user has already moved past. */
  const querySeq = useRef(0);

  const setSetting = settingsStore.getState().set;

  const rememberFolder = useCallback((path: string) => {
    const s = settingsStore.getState();
    s.set('recentFolders', [path, ...s.recentFolders.filter((p) => p !== path)].slice(0, 8));
  }, []);

  const refreshRoots = useCallback(() => {
    void platform()
      .catalogRoots()
      .then(setRoots)
      .catch(() => setRoots([]));
  }, []);

  const refreshFacets = useCallback(() => {
    void platform()
      .catalogFacets()
      .then(setFacets)
      .catch(() => setFacets({ makes: [], lenses: [] }));
  }, []);

  const refreshCollections = useCallback(() => {
    void platform()
      .catalogCollections()
      .then(setCollections)
      .catch(() => setCollections([]));
  }, []);

  const refreshMissingCount = useCallback(() => {
    void platform()
      .catalogQuery({ missing: true, limit: 1 })
      .then((r) => setMissingCount(r.total))
      .catch(() => setMissingCount(0));
  }, []);

  const refresh = useCallback(() => {
    const seq = ++querySeq.current;
    setLoading(true);
    setLoadingMore(false);
    void platform()
      .catalogQuery({
        root: rootId,
        collection: collectionId,
        search,
        make: make || undefined,
        lens: lens || undefined,
        from: from || undefined,
        to: to || undefined,
        min_rating: minRating,
        flag: flag === 'all' ? undefined : flag,
        sort,
        missing: missingOnly || undefined,
        limit: PAGE,
        offset: 0,
      })
      .then((r) => {
        if (seq !== querySeq.current) return;
        setPhotos(r.photos);
        setTotal(r.total);
        setPicked((p) => p.filter((id) => r.photos.some((x) => x.id === id)));
      })
      .catch(() => {
        if (seq !== querySeq.current) return;
        setPhotos([]);
        setTotal(0);
      })
      .finally(() => {
        if (seq === querySeq.current) setLoading(false);
      });
  }, [rootId, collectionId, search, make, lens, from, to, minRating, flag, sort, missingOnly]);

  const loadMore = useCallback(() => {
    if (loading || loadingMore || photos.length >= total) return;
    const seq = querySeq.current;
    setLoadingMore(true);
    void platform()
      .catalogQuery({
        root: rootId,
        collection: collectionId,
        search,
        make: make || undefined,
        lens: lens || undefined,
        from: from || undefined,
        to: to || undefined,
        min_rating: minRating,
        flag: flag === 'all' ? undefined : flag,
        sort,
        missing: missingOnly || undefined,
        limit: PAGE,
        offset: photos.length,
      })
      .then((r) => {
        if (seq !== querySeq.current) return;
        setPhotos((prev) => {
          const known = new Set(prev.map((p) => p.id));
          return [...prev, ...r.photos.filter((p) => !known.has(p.id))];
        });
        setTotal(r.total);
      })
      .catch(() => {})
      .finally(() => setLoadingMore(false));
  }, [rootId, collectionId, search, make, lens, from, to, minRating, flag, sort, missingOnly, photos.length, total, loading, loadingMore]);

  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  useEffect(() => {
    refreshRoots();
    refreshFacets();
    refreshCollections();
    refreshMissingCount();
    return platform().onCatalogScan((e) => {
      setScan(e);
      if (e.phase === 'root-done' || e.phase === 'done') {
        catalogThumbs.clearFailed();
        refreshRoots();
        refreshFacets();
        refreshCollections();
        refreshMissingCount();
        refreshRef.current();
      }
    });
  }, [refreshRoots, refreshFacets, refreshCollections, refreshMissingCount]);

  useEffect(() => {
    const t = setTimeout(refresh, 180);
    return () => clearTimeout(t);
  }, [refresh]);

  useEffect(() => {
    const el = main.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewport({ width: el.clientWidth, height: el.clientHeight }));
    ro.observe(el);
    setViewport({ width: el.clientWidth, height: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const cols = Math.max(1, Math.floor((viewport.width - 2 * PAD + GAP) / (CELL_W + GAP)));
  const rows = Math.max(1, Math.ceil(photos.length / cols));
  const totalHeight = rows * ROW_H + 2 * PAD;
  const firstRow = Math.max(0, Math.floor((scrollTop - PAD) / ROW_H) - 2);
  const lastRow = Math.min(rows - 1, Math.ceil((scrollTop + viewport.height - PAD) / ROW_H) + 2);
  const visible = useMemo(() => {
    const out: { photo: CatalogPhoto; index: number; x: number; y: number }[] = [];
    for (let r = firstRow; r <= lastRow; ++r) {
      for (let c = 0; c < cols; ++c) {
        const index = r * cols + c;
        if (index >= photos.length) break;
        out.push({ photo: photos[index]!, index, x: PAD + c * (CELL_W + GAP), y: PAD + r * ROW_H });
      }
    }
    return out;
  }, [firstRow, lastRow, cols, photos, PAD, CELL_W, GAP, ROW_H]);

  const marked = new Set(picked);
  const current = cursor != null ? (photos.find((p) => p.id === cursor) ?? null) : null;

  const mark = (rating: number, nextFlag?: 'pick' | 'reject' | 'none') => {
    const targets = new Set(picked.length ? picked : cursor != null ? [cursor] : []);
    if (!targets.size) return;
    const paths = photos.filter((p) => targets.has(p.id)).map((p) => p.path);
    setPhotos((list) =>
      list.map((p) =>
        targets.has(p.id)
          ? { ...p, rating: nextFlag === undefined ? rating : p.rating, flag: nextFlag ?? p.flag }
          : p,
      ),
    );
    void platform()
      .catalogSetMarks(paths, nextFlag === undefined ? rating : undefined, nextFlag)
      .catch(() => refreshRef.current());
  };

  const openInDevelop = async (photo: CatalogPhoto) => {
    if (photo.missing) return;
    // Enter the darkroom at once; opening the engine session and rendering
    // the first preview happen behind the visible loading state.
    setModule('develop');
    await openPaths([photo.path]);
  };

  const click = (photo: CatalogPhoto, index: number, e: React.MouseEvent) => {
    setCursor(photo.id);
    if (e.shiftKey && anchor != null) {
      const from = photos.findIndex((p) => p.id === anchor);
      if (from >= 0) {
        const [a, b] = from <= index ? [from, index] : [index, from];
        setPicked(photos.slice(a, b + 1).map((p) => p.id));
        return;
      }
    }
    setAnchor(photo.id);
    if (e.ctrlKey || e.metaKey) {
      setPicked((p) => (p.includes(photo.id) ? p.filter((id) => id !== photo.id) : [...p, photo.id]));
    } else {
      setPicked([photo.id]);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && !e.altKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setPicked(photos.map((p) => p.id));
        if (!cursor && photos[0]) {
          setCursor(photos[0].id);
          setAnchor(photos[0].id);
        }
        return;
      }
      if (ctrl || e.altKey) return;
      if (/^[0-5]$/.test(e.key)) {
        mark(Number(e.key));
        e.preventDefault();
      } else if (e.key === 'p') {
        mark(-1, 'pick');
        e.preventDefault();
      } else if (e.key === 'x') {
        mark(-1, 'reject');
        e.preventDefault();
      } else if (e.key === 'u') {
        mark(-1, 'none');
        e.preventDefault();
      } else if (e.key === 'Enter' && cursor != null) {
        const photo = photos.find((p) => p.id === cursor);
        if (photo) {
          e.preventDefault();
          void openInDevelop(photo);
        }
      } else if (e.key === 'Escape') {
        setPicked((p) => (cursor != null ? [cursor] : p.length ? [] : p));
      } else if (photos.length && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
        e.preventDefault();
        const cur = cursor != null ? photos.findIndex((p) => p.id === cursor) : -1;
        let next = cur;
        if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = photos.length - 1;
        else if (e.key === 'ArrowLeft') next = cur < 0 ? 0 : Math.max(0, cur - 1);
        else if (e.key === 'ArrowRight') next = cur < 0 ? 0 : Math.min(photos.length - 1, cur + 1);
        else if (e.key === 'ArrowUp') next = cur < 0 ? 0 : Math.max(0, cur - cols);
        else if (e.key === 'ArrowDown') next = cur < 0 ? 0 : Math.min(photos.length - 1, cur + cols);
        const photo = photos[next];
        if (!photo) return;
        setCursor(photo.id);
        if (e.shiftKey && anchor != null) {
          const from = photos.findIndex((p) => p.id === anchor);
          if (from >= 0) {
            const [a, b] = from <= next ? [from, next] : [next, from];
            setPicked(photos.slice(a, b + 1).map((p) => p.id));
            return;
          }
        }
        setAnchor(photo.id);
        setPicked([photo.id]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const addToCollection = (id: number) => {
    const targets = picked.length ? picked : cursor != null ? [cursor] : [];
    if (!targets.length) return;
    void platform()
      .catalogCollectionAdd(id, targets)
      .then(() => {
        refreshCollections();
        if (collectionId === id) refresh();
      })
      .catch(() => {});
  };

  const removeFromCollection = (id: number) => {
    const targets = picked.length ? picked : cursor != null ? [cursor] : [];
    if (!targets.length) return;
    void platform()
      .catalogCollectionRemove(id, targets)
      .then(() => {
        refreshCollections();
        refresh();
      })
      .catch(() => {});
  };

  const createCollection = async () => {
    const name = newCollection.trim();
    if (!name) return;
    const id = await platform().catalogCreateCollection(name);
    setNewCollection('');
    refreshCollections();
    setCollectionId(id);
    setRootId(null);
    setMissingOnly(false);
  };

  const addRoot = async () => {
    const dir = await platform().pickFolder(tz('Add a folder to the library', '把文件夹加入图库'));
    if (!dir) return;
    setRootId(await platform().catalogAddRoot(dir));
    setCollectionId(null);
    setMissingOnly(false);
    rememberFolder(dir);
    refreshRoots();
  };

  const openRecent = async (path: string) => {
    rememberFolder(path);
    const root = roots.find((r) => r.path === path);
    if (root) {
      setRootId(root.id);
      setCollectionId(null);
      setMissingOnly(false);
      return;
    }
    try {
      const id = await platform().catalogAddRoot(path);
      setRootId(id);
      setCollectionId(null);
      setMissingOnly(false);
      refreshRoots();
    } catch {
      // The folder is gone; keep the list honest instead of retrying it.
      setSetting('recentFolders', recent.filter((p) => p !== path));
    }
  };

  const removeRoot = async (root: CatalogRoot) => {
    if (!(await platform().confirm(tz('Remove the root?', '移除这个根目录？'), tz('Its photographs leave the catalog; the files are not touched.', '照片会从图库索引移除，磁盘文件不受影响。')))) return;
    await platform().catalogRemoveRoot(root.id);
    if (rootId === root.id) setRootId(null);
    refreshRoots();
    refreshMissingCount();
    refresh();
  };

  const locateMissing = async (photo: CatalogPhoto) => {
    const paths = await platform().pickFiles(tz('Locate the missing photograph', '为缺失照片重新定位'));
    if (!paths.length) return;
    try {
      const id = await platform().catalogRelink(photo.id, paths[0]!);
      setCursor(id);
      setPicked([id]);
      refreshRoots();
      refreshMissingCount();
      refresh();
    } catch (e) {
      await platform().message(tz('The photograph could not be linked', '无法重新定位照片'), String(e), 'error');
    }
  };

  const forgetMissing = async (photo: CatalogPhoto) => {
    if (!(await platform().confirm(tz('Remove from the catalog?', '从图库移除？'), tz('The row leaves the index; the file is not touched.', '只会从图库索引移除，磁盘文件不受影响。')))) return;
    await platform().catalogRemovePhoto(photo.id);
    setPicked((p) => p.filter((id) => id !== photo.id));
    if (cursor === photo.id) setCursor(null);
    refreshRoots();
    refreshMissingCount();
    refresh();
  };

  const removeAllMissing = async () => {
    if (
      !(await platform().confirm(
        tz('Remove every missing photograph?', '移除所有缺失照片？'),
        tz('The rows leave the index; no files are touched.', '只会从图库索引移除，不会改动磁盘文件。'),
      ))
    )
      return;
    await platform().catalogRemoveMissing(rootId ?? undefined);
    setPicked([]);
    setCursor(null);
    refreshRoots();
    refreshMissingCount();
    refresh();
  };

  const scanning = scan && (scan.phase === 'start' || scan.phase === 'scan');
  const enriching = scan?.phase === 'enrich';
  const busy = !!scanning || enriching;
  const activeFilters = [make, lens, from, to].filter(Boolean).length;
  const clearFilters = () => {
    setMake('');
    setLens('');
    setFrom('');
    setTo('');
  };
  const status = scanning
    ? tz(`Scanning ${scan?.scanned ?? 0}…`, `正在扫描 ${scan?.scanned ?? 0} 张…`)
    : enriching
      ? tz(
          `Reading metadata ${scan?.enriched ?? 0}/${scan?.total ?? 0}…`,
          `正在读取元数据 ${scan?.enriched ?? 0}/${scan?.total ?? 0}…`,
        )
      : loading
        ? tz('Reading the catalog…', '正在读取图库…')
        : missingOnly
          ? tz(`${total} missing photograph${total === 1 ? '' : 's'}`, `${total} 张缺失照片`)
          : tz(
              `${photos.length}${total > photos.length ? ` of ${total}` : ''} photographs`,
              `${photos.length}${total > photos.length ? ` / ${total}` : ''} 张照片`,
            );
  const collectionName = collections.find((c) => c.id === collectionId)?.name;

  return (
    <div className="library" data-testid="library-page">
      <div className="library-top">
        <AppMenuButton />
        <ModuleSwitch />
        <span className="library-sep" />
        <input
          className="library-search"
          value={search}
          placeholder={tz('Search file names', '搜索文件名')}
          onChange={(e) => setSearch(e.target.value)}
          aria-label={tz('Search', '搜索')}
        />
        <PillMenu
          value={minRating}
          options={[0, 1, 2, 3, 4, 5].map((n) => ({ value: n, label: n === 0 ? tz('All stars', '全部星级') : '★'.repeat(n) }))}
          onChange={(v) => setSetting('libraryMinRating', v)}
        />
        <PillMenu
          value={flag}
          options={[
            { value: 'all', label: tz('All flags', '全部旗标') },
            { value: 'pick', label: tz('Picks', '保留') },
            { value: 'reject', label: tz('Rejects', '排除') },
            { value: 'none', label: tz('Unflagged', '无旗标') },
          ]}
          onChange={(v) => setSetting('libraryFlag', v as FlagFilter)}
        />
        <PillMenu
          value={sort}
          options={[
            { value: 'name', label: tz('Name', '文件名') },
            { value: 'date', label: tz('Date', '日期') },
            { value: 'rating', label: tz('Rating', '评分') },
            { value: 'added', label: tz('Added', '入库时间') },
          ]}
          onChange={(v) => setSetting('librarySort', v as CatalogSort)}
        />
        {collections.length > 0 && (picked.length > 0 || cursor != null) && (
          <PillMenu
            value={0}
            options={collections.map((c) => ({ value: c.id, label: c.name }))}
            onChange={(id) => addToCollection(id)}
            display={tz('Add to collection…', '加入集合…')}
          />
        )}
        <DragRegion className="library-gap" />
        <Button variant={activeFilters ? 'primary' : 'secondary'} onClick={() => setShowFilters((v) => !v)}>
          {tz('Filters', '筛选')}
          {activeFilters ? ` ${activeFilters}` : ''}
        </Button>
        <Button onClick={() => void addRoot()}>
          {tz('Add folder…', '添加文件夹…')}
        </Button>
        <Button disabled={!roots.length || busy} onClick={() => void platform().catalogScan(rootId ?? undefined)}>
          {tz('Refresh', '刷新')}
        </Button>
        <WindowControls />
      </div>

      {showFilters && (
        <div className="library-filters">
          <PillMenu
            value={make}
            options={[{ value: '', label: tz('Any camera', '任何相机') }, ...facets.makes.map((m) => ({ value: m, label: m }))]}
            onChange={(v) => setMake(v)}
          />
          <PillMenu
            value={lens}
            options={[{ value: '', label: tz('Any lens', '任何镜头') }, ...facets.lenses.map((l) => ({ value: l, label: l }))]}
            onChange={(v) => setLens(v)}
          />
          <label className="library-date">
            <span>{tz('From', '从')}</span>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label={tz('Captured from', '拍摄日期从')} />
          </label>
          <label className="library-date">
            <span>{tz('To', '到')}</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label={tz('Captured to', '拍摄日期到')} />
          </label>
          {activeFilters > 0 && (
            <Button onClick={clearFilters}>
              {tz('Clear filters', '清除筛选')}
            </Button>
          )}
        </div>
      )}

      <div className="library-body">
        <aside className="library-side" aria-label={tz('Library roots', '图库根目录')}>
          <h3>{tz('Folders', '文件夹')}</h3>
          <button
            className={'root-row' + (rootId === null && collectionId === null && !missingOnly ? ' on' : '')}
            onClick={() => {
              setRootId(null);
              setCollectionId(null);
              setMissingOnly(false);
            }}
          >
            <span className="root-name">{tz('All photographs', '全部照片')}</span>
            <span className="root-count">{roots.reduce((n, r) => n + r.photos, 0)}</span>
          </button>
          <button
            className={'root-row' + (missingOnly ? ' on' : '')}
            onClick={() => {
              setMissingOnly(true);
              setRootId(null);
              setCollectionId(null);
            }}
          >
            <span className="root-name">{tz('Missing', '缺失')}</span>
            <span className="root-count">{missingCount}</span>
          </button>
          {roots.map((r) => (
            <div key={r.id} className={'root-row' + (rootId === r.id ? ' on' : '')}>
              <button
                className="root-name"
                title={r.path}
                onClick={() => {
                  setRootId(r.id);
                  setCollectionId(null);
                  setMissingOnly(false);
                }}
              >
                {baseName(r.path)}
              </button>
              <span className="root-count">{r.photos}</span>
              <button className="root-remove" title={tz('Remove', '移除')} onClick={() => void removeRoot(r)}>
                ×
              </button>
            </div>
          ))}
          {!roots.length && <p className="rail-empty">{tz('Add a folder and the catalog scans it in the background.', '添加文件夹后，图库会在后台建立索引。')}</p>}

          {recent.length > 0 && (
            <>
              <h3 style={{ marginTop: 16 }}>{tz('Recent', '最近')}</h3>
              {recent.slice(0, 5).map((p) => (
                <div key={p} className={'root-row' + (roots.some((r) => r.path === p && r.id === rootId) ? ' on' : '')}>
                  <button className="root-name" title={p} onClick={() => void openRecent(p)}>
                    {baseName(p)}
                  </button>
                </div>
              ))}
            </>
          )}

          <h3 style={{ marginTop: 16 }}>{tz('Collections', '集合')}</h3>
          {collections.map((c) => (
            <div key={c.id} className={'root-row' + (collectionId === c.id ? ' on' : '')}>
              <button
                className="root-name"
                onClick={() => {
                  setCollectionId(c.id);
                  setRootId(null);
                  setMissingOnly(false);
                }}
              >
                {c.name}
              </button>
              <span className="root-count">{c.photos}</span>
              <button
                className="root-remove"
                title={tz('Delete', '删除')}
                onClick={() => {
                  void platform()
                    .catalogDeleteCollection(c.id)
                    .then(() => {
                      if (collectionId === c.id) setCollectionId(null);
                      refreshCollections();
                    })
                    .catch(() => {});
                }}
              >
                ×
              </button>
            </div>
          ))}
          <div className="preset-save" style={{ marginTop: 6 }}>
            <input
              className="rail-input"
              value={newCollection}
              maxLength={48}
              placeholder={tz('New collection', '新集合')}
              onChange={(e) => setNewCollection(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void createCollection();
              }}
              aria-label={tz('New collection', '新集合')}
            />
            <Button disabled={!newCollection.trim()} onClick={() => void createCollection()}>
              +
            </Button>
          </div>
        </aside>

        <main className="library-main" ref={main} aria-busy={loading || busy || undefined} onScroll={(e) => scrollFrame.push(e.currentTarget.scrollTop)}>
          {!roots.length && !missingCount ? (
            <div className="library-empty">
              <p>{tz('The library is empty.', '图库还是空的。')}</p>
              <Button variant="primary" onClick={() => void addRoot()}>
                {tz('Add photographs', '添加照片文件夹')}
              </Button>
            </div>
          ) : loading && photos.length === 0 ? (
            <div className="library-skeleton" data-testid="library-loading" aria-hidden="true">
              {Array.from({ length: 12 }, (_, i) => (
                <div className="skeleton-cell" key={i}>
                  <div className="skeleton-thumb" />
                  <div className="skeleton-line" />
                </div>
              ))}
            </div>
          ) : photos.length === 0 ? (
            <div className="library-empty">
              {missingOnly
                ? activeFilters || search
                  ? tz('No missing photograph matches this filter.', '没有符合筛选的缺失照片。')
                  : tz('No missing photographs.', '没有缺失的照片。')
                : total === 0 && missingCount > 0
                  ? tz('Every photograph here is missing; open Missing to relink them.', '这里的照片都已缺失，请打开“缺失”重新定位。')
                  : tz('No photograph matches this filter.', '没有符合筛选的照片。')}
              {!missingOnly && (search || activeFilters > 0) && (
                <Button
                  onClick={() => {
                    setSearch('');
                    clearFilters();
                  }}
                >
                  {tz('Clear search and filters', '清除搜索与筛选')}
                </Button>
              )}
            </div>
          ) : (
            <div className="library-grid" style={{ height: totalHeight, position: 'relative' }}>
              {visible.map(({ photo, index, x, y }) => (
                <div
                  key={photo.id}
                  className={
                    'grid-cell' +
                    (marked.has(photo.id) ? ' on' : '') +
                    (cursor === photo.id ? ' cursor' : '') +
                    (photo.missing ? ' missing' : '')
                  }
                  style={{ left: x, top: y, width: CELL_W }}
                  onClick={(e) => click(photo, index, e)}
                  onDoubleClick={() => void openInDevelop(photo)}
                  title={photo.path}
                  data-photo={photo.id}
                >
                  <GridThumb photo={photo} />
                  {marked.has(photo.id) && (
                    <span className="grid-picked" aria-hidden="true">
                      ✓
                    </span>
                  )}
                  <div className="grid-caption">
                    <span className="grid-index">{String(index + 1).padStart(2, '0')}</span>
                    <span className="grid-name">{photo.name}</span>
                    <span className="grid-marks">
                      {photo.missing && <span className="grid-flag reject">×</span>}
                      {photo.flag === 'pick' && <span className="grid-flag pick">●</span>}
                      {photo.flag === 'reject' && <span className="grid-flag reject">×</span>}
                      {photo.rating > 0 && <span className="grid-stars">{'★'.repeat(photo.rating)}</span>}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </main>

        <aside className="library-inspector" aria-label={tz('Information', '信息')}>
          {current ? (
            <>
              <h3>{current.name}</h3>
              <dl className="inspector">
                <dt>{tz('Camera', '相机')}</dt>
                <dd>{[current.make, current.model].filter(Boolean).join(' ') || '—'}</dd>
                <dt>{tz('Lens', '镜头')}</dt>
                <dd>{current.lens || '—'}</dd>
                <dt>{tz('Dimensions', '尺寸')}</dt>
                <dd>{current.width && current.height ? `${current.width} × ${current.height}` : '—'}</dd>
                <dt>{tz('Captured', '拍摄时间')}</dt>
                <dd>{current.captured_at || '—'}</dd>
                <dt>{tz('Exposure', '曝光')}</dt>
                <dd>
                  {[current.iso ? `ISO ${Math.round(current.iso)}` : '', current.shutter ? `${current.shutter}s` : '', current.aperture ? `f/${current.aperture}` : '']
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </dd>
                <dt>{tz('Path', '路径')}</dt>
                <dd className="mono" style={{ userSelect: 'text' }}>
                  {current.dir}
                </dd>
              </dl>
              <div className="row">
                <span className="row-label">{tz('Stars', '星级')}</span>
                <span className="inspector-stars">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button key={n} className={'star' + (current.rating >= n ? ' on' : '')} onClick={() => mark(current.rating === n ? 0 : n)}>
                      ★
                    </button>
                  ))}
                </span>
              </div>
              {current.missing ? (
                <>
                  <Button variant="primary" style={{ marginTop: 10 }} onClick={() => void locateMissing(current)}>
                    {tz('Locate…', '重新定位…')}
                  </Button>
                  <Button style={{ marginTop: 6 }} onClick={() => void forgetMissing(current)}>
                    {tz('Remove from catalog', '从图库移除')}
                  </Button>
                </>
              ) : (
                <>
                  <Button variant="primary" style={{ marginTop: 10 }} onClick={() => void openInDevelop(current)}>
                    {tz('Open in Develop', '在显影中打开')}
                  </Button>
                  {collectionId != null && (
                    <Button style={{ marginTop: 6 }} onClick={() => removeFromCollection(collectionId)}>
                      {tz('Remove from collection', '移出集合')}
                    </Button>
                  )}
                </>
              )}
            </>
          ) : (
            <div className="library-inspector-empty">
              <p className="rail-empty">{tz('Select a photograph to see its facts.', '选择一张照片查看信息。')}</p>
              <span className="caption">{tz('Camera, lens, exposure and the file’s path appear here.', '相机、镜头、曝光参数与文件路径会显示在这里。')}</span>
            </div>
          )}
        </aside>
      </div>

      <div className="library-status" data-testid="library-status">
        {(busy || loading) && <span className="working-lamp" data-motion="essential" aria-hidden />}
        <span>{status}</span>
        {collectionName && (
          <span className="caption">
            {tz('Collection', '集合')}: {collectionName}
          </span>
        )}
        <span className="library-gap" />
        {missingOnly && missingCount > 0 && (
          <Button onClick={() => void removeAllMissing()}>
            {tz('Remove all missing', '移除全部缺失')}
          </Button>
        )}
        {!missingOnly && photos.length < total && (
          <Button disabled={loading || loadingMore} onClick={loadMore}>
            {loadingMore
              ? tz('Loading…', '正在加载…')
              : tz(`Load ${Math.min(PAGE, total - photos.length)} more`, `再加载 ${Math.min(PAGE, total - photos.length)} 张`)}
          </Button>
        )}
        {picked.length > 1 && <span>{tz(`${picked.length} selected`, `已选 ${picked.length} 张`)}</span>}
        {selection && (
          <span className="caption">
            {tz('Develop holds', '显影中')}: {baseName(selection)}
          </span>
        )}
      </div>
    </div>
  );
}
