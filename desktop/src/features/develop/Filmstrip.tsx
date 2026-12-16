// Filmstrip.tsx — one cell per frame (`Panels/Filmstrip.swift`). Each shows
// the **whole** photograph, turned and flipped, with the outside of the crop
// under an 82 % mask (Capture One's behaviour; ARCHITECTURE §7.7): the live
// geometry for the open frame, the saved one for the rest.
//
// Click opens (and collapses the picked set); Ctrl/Cmd-click toggles one
// frame in the set and leaves the canvas where it is.

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ChevronLeft, ChevronRight } from '../../controls/icons';
import { click, selectRelative, useSession } from '../../state/session';
import { thumbs } from '../../state/thumbs';
import { type Geometry, GEOMETRY_DEFAULT } from '@shared/geometry';
import { thumbnailGeometryPlan } from '@shared/surfaces';
import { t, tz } from '../../i18n';
import { markOf, visibleFrames } from '@shared/library';
import { useSettings } from '../../state/settings';
import { useUiScale } from '../../state/uiScale';

export function Filmstrip({ collapsed = false }: { collapsed?: boolean }) {
  const frames = useSession((s) => s.frames);
  const marks = useSession((s) => s.marks);
  const selection = useSession((s) => s.selection);
  const picked = useSession((s) => s.picked);
  const live = useSession((s) => s.sidecar.geometry);
  const saved = useSession((s) => s.savedGeometry);
  const batch = useSession((s) => s.batchExporting);
  const minRating = useSettings((s) => s.minRating);
  const flagFilter = useSettings((s) => s.flagFilter);
  const sortOrder = useSettings((s) => s.sortOrder);
  const scale = useUiScale();
  const cellHeight = CELL_H * scale;
  const shown = visibleFrames(frames, marks, { minRating, flag: flagFilter, sort: sortOrder });
  // Contact-sheet frame numbers follow the roll, not the filtered order.
  const numbered = shown.map((frame) => ({ frame, number: frames.findIndex((x) => x.path === frame.path) + 1 }));
  useSyncExternalStore(
    (cb) => thumbs.onChange(cb),
    () => thumbVersion(),
  );
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = strip.current?.querySelector('.thumb.open');
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selection]);
  return (
    <div className={'filmstrip' + (collapsed ? ' collapsed' : '')} aria-hidden={collapsed || undefined} data-testid="filmstrip">
      <button className="strip-chevron" onClick={() => selectRelative(-1)} disabled={batch} aria-label="Previous">
        <ChevronLeft />
      </button>
      <div className="filmstrip-cells" ref={strip}>
        {frames.length === 0 && <span className="caption">{t('statusEmptyFilmstrip').replace('⌘O', 'Ctrl+O')}</span>}
        {frames.length > 0 && shown.length === 0 && (
          <span className="caption">{tz('No frame matches the filter.', '没有符合筛选的照片。')}</span>
        )}
        {numbered.map(({ frame: f, number }) => {
          const mark = markOf(marks, f.path);
          return (
            <div
              key={f.path}
              className={'thumb' + (f.path === selection ? ' open' : '') + (picked.includes(f.path) ? ' picked' : '')}
              onClick={(e) => click(f.path, e.ctrlKey || e.metaKey)}
              title={f.name}
              data-path={f.path}
            >
              <div className="thumb-head">
                <span className="thumb-index" aria-hidden>
                  {String(number).padStart(2, '0')}
                </span>
                {(mark.rating > 0 || mark.flag !== 'none') && (
                  <span className="thumb-mark" aria-label={tz('Rating and flag', '评分与旗标')}>
                    {mark.flag === 'pick' && <span className="thumb-flag pick">●</span>}
                    {mark.flag === 'reject' && <span className="thumb-flag reject">×</span>}
                    {mark.rating > 0 && <span className="thumb-stars">{'★'.repeat(mark.rating)}</span>}
                  </span>
                )}
              </div>
              <div className="thumb-frame">
                <Thumb path={f.path} geometry={f.path === selection ? live : (saved[f.path] ?? GEOMETRY_DEFAULT)} height={cellHeight} />
              </div>
              <span className="thumb-name">{f.name}</span>
            </div>
          );
        })}
      </div>
      <button className="strip-chevron" onClick={() => selectRelative(1)} disabled={batch} aria-label="Next">
        <ChevronRight />
      </button>
    </div>
  );
}

let version = 0;
thumbs.onChange(() => version++);
const thumbVersion = () => version;

const CELL_H = 104;

export function Thumb({ path, geometry, height = CELL_H }: { path: string; geometry: Geometry; height?: number }) {
  const url = thumbs.get(path);
  const ref = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!url) {
      setImg(null);
      return;
    }
    let live = true;
    const i = new Image();
    i.onload = () => {
      if (live) setImg(i);
    };
    i.src = url;
    return () => {
      live = false;
    };
  }, [url]);
  useEffect(() => {
    const c = ref.current;
    if (!c || !img) return;
    const plan = thumbnailGeometryPlan(geometry, { width: img.naturalWidth, height: img.naturalHeight }, height);
    c.width = plan.width;
    c.height = plan.height;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(...plan.imageTransform);
    ctx.drawImage(img, 0, 0);
    if (plan.cropPolygon) {
      // Darken outside the crop: whole cell minus the crop polygon.
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      // Mirrors --card (#12171d) at --scrim-floating opacity: a 2D canvas
      // cannot read a CSS token directly.
      ctx.fillStyle = 'rgba(18,23,29,0.82)';
      ctx.beginPath();
      ctx.rect(0, 0, plan.width, plan.height);
      const pts = plan.cropPolygon;
      ctx.moveTo(pts[0]!.x, pts[0]!.y);
      for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
      ctx.closePath();
      ctx.fill('evenodd');
    }
    // The first draw settles the cell in; later redraws (crop, rotation) are
    // immediate and must not flash the thumbnail again.
    setShown(true);
  }, [img, geometry, height]);
  if (!url) return <div className="placeholder" />;
  return <canvas ref={ref} className={'thumb-canvas' + (shown ? ' shown' : '')} />;
}
