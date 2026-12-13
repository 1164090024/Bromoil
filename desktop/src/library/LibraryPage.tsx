// LibraryPage.tsx — the catalog's grid: roots on the left, a virtualised
// photograph grid in the middle, the selected frame's facts on the right.
// Double-click opens the frame in Develop; the marks here are the catalog's.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { PillMenu } from '../controls/controls';
import { tz } from '../i18n';
import { baseName, platform, type CatalogPhoto, type CatalogRoot, type CatalogScanEvent } from '../platform';
import { openPaths, setModule, useSession } from '../state/session';
import { thumbs } from '../state/thumbs';
import { ModuleSwitch } from '../windows/ModuleSwitch';

const PAD = 18;
const GAP = 12;
const CELL_W = 168;
const CAPTION_H = 34;
const ROW_H = Math.round((CELL_W * 2) / 3) + CAPTION_H + GAP;

type FlagFilter = 'all' | 'none' | 'pick' | 'reject';

function useThumb(path: string): string | null {
  useSyncExternalStore(
    (cb) => thumbs.onChange(cb),
    () => thumbVersion(),
  );
  return thumbs.get(path);
}

let version = 0;
thumbs.onChange(() => version++);
const thumbVersion = () => version;

function GridThumb({ path }: { path: string }) {
  const url = useThumb(path);
  return (
    <div className="grid-thumb">
      {url ? <img src={url} alt="" draggable={false} /> : <span className="grid-missing">{tz('Preview…', '预览…')}</span>}
    </div>
  );
}

export function LibraryPage() {
  const selection = useSession((s) => s.selection);
  const [roots, setRoots] = useState<CatalogRoot[]>([]);
  const [rootId, setRootId] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [minRating, setMinRating] = useState(0);
  const [flag, setFlag] = useState<FlagFilter>('all');
  const [sort, setSort] = useState<'name' | 'date' | 'rating' | 'added'>('name');
  const [photos, setPhotos] = useState<CatalogPhoto[]>([]);
  const [total, setTotal] = useState(0);
  const [picked, setPicked] = useState<number[]>([]);
  const [cursor, setCursor] = useState<number | null>(null);
  const [anchor, setAnchor] = useState<number | null>(null);
  const [scan, setScan] = useState<CatalogScanEvent | null>(null);
  const [loading, setLoading] = useState(false);
  const [viewport, setViewport] = useState({ width: 800, height: 600 });
  const [scrollTop, setScrollTop] = useState(0);
  const main = useRef<HTMLDivElement>(null);

  const refreshRoots = useCallback(() => {
    void platform()
      .catalogRoots()
      .then(setRoots)
      .catch(() => setRoots([]));
  }, []);

  const refresh = useCallback(() => {
    setLoading(true);
    void platform()
      .catalogQuery({
        root: rootId,
        search,
        min_rating: minRating,
        flag: flag === 'all' ? undefined : flag,
        sort,
        limit: 2000,
      })
      .then((r) => {
        setPhotos(r.photos);
        setTotal(r.total);
        setPicked((p) => p.filter((id) => r.photos.some((x) => x.id === id)));
      })
      .catch(() => {
        setPhotos([]);
        setTotal(0);
      })
      .finally(() => setLoading(false));
  }, [rootId, search, minRating, flag, sort]);

  useEffect(() => {
    refreshRoots();
    return platform().onCatalogScan((e) => {
      setScan(e);
      if (e.phase === 'root-done' || e.phase === 'done') {
        refreshRoots();
        refresh();
      }
    });
  }, [refresh, refreshRoots]);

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
  }, [firstRow, lastRow, cols, photos]);

  const marked = new Set(picked);
  const current = cursor != null ? (photos.find((p) => p.id === cursor) ?? null) : null;

  const mark = (rating: number, nextFlag?: 'pick' | 'reject' | 'none') => {
    const targets = picked.length ? picked : cursor != null ? [cursor] : [];
    if (!targets.length) return;
    const paths = photos.filter((p) => targets.includes(p.id)).map((p) => p.path);
    setPhotos((list) =>
      list.map((p) =>
        targets.includes(p.id)
          ? { ...p, rating: nextFlag === undefined ? rating : p.rating, flag: nextFlag ?? p.flag }
          : p,
      ),
    );
    void platform()
      .catalogSetMarks(paths, nextFlag === undefined ? rating : undefined, nextFlag)
      .catch(() => {});
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key >= '0' && e.key <= '5') {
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
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const openInDevelop = async (photo: CatalogPhoto) => {
    await openPaths([photo.path]);
    setModule('develop');
  };

  const click = (photo: CatalogPhoto, index: number, e: React.MouseEvent) => {
    setCursor(photo.id);
    if (e.shiftKey && anchor != null) {
      const from = photos.findIndex((p) => p.id === anchor);
      const [a, b] = from <= index ? [from, index] : [index, from];
      setPicked(photos.slice(a, b + 1).map((p) => p.id));
      return;
    }
    setAnchor(photo.id);
    if (e.ctrlKey || e.metaKey) {
      setPicked((p) => (p.includes(photo.id) ? p.filter((id) => id !== photo.id) : [...p, photo.id]));
    } else {
      setPicked([photo.id]);
    }
  };

  const addRoot = async () => {
    const dir = await platform().pickFolder(tz('Add a folder to the library', '把文件夹加入图库'));
    if (!dir) return;
    setRootId(await platform().catalogAddRoot(dir));
    refreshRoots();
  };

  const removeRoot = async (root: CatalogRoot) => {
    if (!(await platform().confirm(tz('Remove the root?', '移除这个根目录？'), tz('Its photographs leave the catalog; the files are not touched.', '照片会从图库索引移除，磁盘文件不受影响。')))) return;
    await platform().catalogRemoveRoot(root.id);
    if (rootId === root.id) setRootId(null);
    refreshRoots();
    refresh();
  };

  const scanning = scan && (scan.phase === 'start' || scan.phase === 'scan');
  const status = scanning
    ? tz(`Scanning ${scan?.scanned ?? 0}…`, `正在扫描 ${scan?.scanned ?? 0} 张…`)
    : loading
      ? tz('Reading the catalog…', '正在读取图库…')
      : tz(`${photos.length}${total > photos.length ? ` of ${total}` : ''} photographs`, `${photos.length}${total > photos.length ? ` / ${total}` : ''} 张照片`);

  return (
    <div className="library" data-testid="library-page">
      <div className="library-top">
        <ModuleSwitch />
        <span className="library-sep" />
        <input className="library-search" value={search} placeholder={tz('Search file names', '搜索文件名')} onChange={(e) => setSearch(e.target.value)} aria-label={tz('Search', '搜索')} />
        <PillMenu
          value={minRating}
          options={[0, 1, 2, 3, 4, 5].map((n) => ({ value: n, label: n === 0 ? tz('All stars', '全部星级') : '★'.repeat(n) }))}
          onChange={(v) => setMinRating(v)}
        />
        <PillMenu
          value={flag}
          options={[
            { value: 'all', label: tz('All flags', '全部旗标') },
            { value: 'pick', label: tz('Picks', '保留') },
            { value: 'reject', label: tz('Rejects', '排除') },
            { value: 'none', label: tz('Unflagged', '无旗标') },
          ]}
          onChange={(v) => setFlag(v)}
        />
        <PillMenu
          value={sort}
          options={[
            { value: 'name', label: tz('Name', '文件名') },
            { value: 'date', label: tz('Date', '日期') },
            { value: 'rating', label: tz('Rating', '评分') },
            { value: 'added', label: tz('Added', '入库时间') },
          ]}
          onChange={(v) => setSort(v)}
        />
        <span className="library-gap" />
        <button className="btn" onClick={() => void addRoot()}>
          {tz('Add folder…', '添加文件夹…')}
        </button>
        <button className="btn" disabled={!roots.length || !!scanning} onClick={() => void platform().catalogScan(rootId ?? undefined)}>
          {tz('Refresh', '刷新')}
        </button>
      </div>

      <div className="library-body">
        <aside className="library-side" aria-label={tz('Library roots', '图库根目录')}>
          <h3>{tz('Folders', '文件夹')}</h3>
          <button className={'root-row' + (rootId === null ? ' on' : '')} onClick={() => setRootId(null)}>
            <span className="root-name">{tz('All photographs', '全部照片')}</span>
            <span className="root-count">{roots.reduce((n, r) => n + r.photos, 0)}</span>
          </button>
          {roots.map((r) => (
            <div key={r.id} className={'root-row' + (rootId === r.id ? ' on' : '')}>
              <button className="root-name" title={r.path} onClick={() => setRootId(r.id)}>
                {baseName(r.path)}
              </button>
              <span className="root-count">{r.photos}</span>
              <button className="root-remove" title={tz('Remove', '移除')} onClick={() => void removeRoot(r)}>
                ×
              </button>
            </div>
          ))}
          {!roots.length && <p className="rail-empty">{tz('Add a folder and the catalog scans it in the background.', '添加文件夹后，图库会在后台建立索引。')}</p>}
        </aside>

        <main className="library-main" ref={main} onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}>
          {!roots.length ? (
            <div className="library-empty">
              <p>{tz('The library is empty.', '图库还是空的。')}</p>
              <button className="btn primary" onClick={() => void addRoot()}>
                {tz('Add photographs', '添加照片文件夹')}
              </button>
            </div>
          ) : photos.length === 0 && !loading ? (
            <div className="library-empty">{tz('No photograph matches this filter.', '没有符合筛选的照片。')}</div>
          ) : (
            <div className="library-grid" style={{ height: totalHeight, position: 'relative' }}>
              {visible.map(({ photo, index, x, y }) => (
                <div
                  key={photo.id}
                  className={'grid-cell' + (marked.has(photo.id) ? ' on' : '') + (cursor === photo.id ? ' cursor' : '')}
                  style={{ left: x, top: y, width: CELL_W }}
                  onClick={(e) => click(photo, index, e)}
                  onDoubleClick={() => void openInDevelop(photo)}
                  title={photo.path}
                  data-photo={photo.id}
                >
                  <GridThumb path={photo.path} />
                  <div className="grid-caption">
                    <span className="grid-name">{photo.name}</span>
                    <span className="grid-marks">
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
                <dd>{[current.iso ? `ISO ${Math.round(current.iso)}` : '', current.shutter ? `${current.shutter}s` : '', current.aperture ? `f/${current.aperture}` : ''].filter(Boolean).join(' · ') || '—'}</dd>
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
              <button className="btn primary" style={{ marginTop: 10 }} onClick={() => void openInDevelop(current)}>
                {tz('Open in Develop', '在显影中打开')}
              </button>
            </>
          ) : (
            <p className="rail-empty">{tz('Select a photograph to see its facts.', '选择一张照片查看信息。')}</p>
          )}
        </aside>
      </div>

      <div className="library-status" data-testid="library-status">
        <span>{status}</span>
        <span className="library-gap" />
        {picked.length > 1 && <span>{tz(`${picked.length} selected`, `已选 ${picked.length} 张`)}</span>}
        {selection && <span className="caption">{tz('Develop holds', '显影中')}: {baseName(selection)}</span>}
      </div>
    </div>
  );
}
