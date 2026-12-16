// Canvas.tsx — the picture: WebGL2 draw, fit / 100 % / zoom / pan, the crop
// tool's overlay, the before/after split, the histogram and the tier badge.
//
// Gestures (Capture One's, as the Mac app has them): wheel zooms about the
// pointer; drag pans with the Hand tool (H), with the middle button, or with
// the Select tool while zoomed in; Space held shows the original. Zoom is in
// *native* pixels per device pixel, so "100 %" is the frame's own pixels
// whatever tier is on the canvas (§7.3: zoom selects no tier).

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type Geometry,
  type Point,
  GEOMETRY_DEFAULT,
  centre,
  handleAt,
  moved,
  outputPoint,
  outputSize,
  resized,
  sourcePoint,
  type CropHandle,
  handlePosition,
  CROP_HANDLES,
  isCorner,
  rotated,
  straightenAngle,
  straightened,
} from '@shared/geometry';
import { clamp } from '@shared/params';
import type { MaskLayer } from '@shared/masks';
import { GLRenderer, type DrawState } from './glRenderer';
import { Swap } from '../../../motion/primitives';
import { frameImages } from '../../../state/frames';
import {
  beginGesture,
  endGesture,
  noteFitZoom,
  noteCanvasPx,
  pickWhiteBalanceAt,
  sessionStore,
  setCursorPixel,
  setComparePosition,
  setGeometry,
  setMasks,
  setOriginal,
  setStraightenLine,
  setView,
  useSession,
} from '../../../state/session';
import { HistogramOverlay, histogramOf, type Histogram } from './histogram';
import { publishOutput } from './output';
import { RenderProgressOverlay } from './RenderProgress';
import { useSettings, type CropGrid } from '../../../state/settings';
import { useUiScale } from '../../../state/uiScale';
import { useI18n } from '../../../i18n';

// Matches --ground (#06080a): the space around the print in the Safelight palette.
const SURROUND = 0x07 / 255;

export interface Layout {
  viewport: { width: number; height: number };
  offset: { x: number; y: number };
  outSize: { width: number; height: number };
  out: { width: number; height: number };
  zoom: number;
  fitZoom: number;
  display: Geometry;
  native: { width: number; height: number };
}

export function displayGeometry(g: Geometry, cropping: boolean): Geometry {
  return cropping ? { ...GEOMETRY_DEFAULT, quarterTurns: g.quarterTurns, flipH: g.flipH, flipV: g.flipV } : g;
}

export function computeLayout(
  viewport: { width: number; height: number },
  native: { width: number; height: number },
  g: Geometry,
  cropping: boolean,
  view: { fit: boolean; zoom: number; cx: number; cy: number },
  margin: number,
): Layout {
  const display = displayGeometry(g, cropping);
  const out = outputSize(display, native);
  const fitZoom = Math.min((viewport.width - 2 * margin) / out.width, (viewport.height - 2 * margin) / out.height);
  const zoom = view.fit || cropping ? fitZoom : view.zoom;
  const outSize = { width: out.width * zoom, height: out.height * zoom };
  const cx = view.fit || cropping ? 0.5 : view.cx;
  const cy = view.fit || cropping ? 0.5 : view.cy;
  let ox = viewport.width / 2 - cx * outSize.width;
  let oy = viewport.height / 2 - cy * outSize.height;
  // Smaller than the canvas: centred on that axis.
  if (outSize.width <= viewport.width) ox = (viewport.width - outSize.width) / 2;
  if (outSize.height <= viewport.height) oy = (viewport.height - outSize.height) / 2;
  return { viewport, offset: { x: ox, y: oy }, outSize, out, zoom, fitZoom, display, native };
}

export function Canvas() {
  const { tz } = useI18n();
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const gl = useRef<GLRenderer | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0, dpr: 1 });
  const [glError, setGlError] = useState<string | null>(null);
  const [histogram, setHistogram] = useState<Histogram | null>(null);
  const uploaded = useRef({ print: null as unknown, original: null as unknown });

  const imageVersion = useSession((s) => s.imageVersion);
  const geometry = useSession((s) => s.sidecar.geometry);
  const adjustments = useSession((s) => s.sidecar.adjustments);
  const nativeSize = useSession((s) => s.nativeSize);
  const view = useSession((s) => s.view);
  const tool = useSession((s) => s.tool);
  const comparing = useSession((s) => s.comparing);
  const comparePosition = useSession((s) => s.comparePosition);
  const showingOriginal = useSession((s) => s.showingOriginal);
  const badge = useSession((s) => s.badge);
  const renderProgress = useSession((s) => s.renderProgress);
  const cropGrid = useSettings((s) => s.cropGrid);
  const clipWarn = useSettings((s) => s.clipWarn);
  const uiScale = useUiScale();
  const picking = useSession((s) => s.pickingWB);
  const masks = useSession((s) => s.sidecar.masks);
  const selectedMask = useSession((s) => s.selectedMask);
  const selection = useSession((s) => s.selection);
  const batch = useSession((s) => s.batchExporting);
  const exportOpen = useSession((s) => s.exportOpen);
  const straightenLine = useSession((s) => s.straightenLine);
  const [straightenDraft, setStraightenDraft] = useState<{ a: Point; b: Point } | null>(null);
  const cropping = tool === 'crop';

  useEffect(() => {
    if (!canvas.current) return;
    try {
      gl.current = new GLRenderer(canvas.current);
    } catch (e) {
      setGlError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize({ width: r.width, height: r.height, dpr: window.devicePixelRatio || 1 });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const native = nativeSize ?? (frameImages.print ? { width: frameImages.print.width, height: frameImages.print.height } : null);
  const layout =
    native && size.width > 0
      ? computeLayout(
          { width: Math.round(size.width * size.dpr), height: Math.round(size.height * size.dpr) },
          native,
          geometry,
          cropping,
          view,
          cropping ? 24 * size.dpr : 0,
        )
      : null;
  useEffect(() => {
    if (layout) {
      noteFitZoom(layout.fitZoom);
      noteCanvasPx(layout.viewport.width, layout.viewport.height);
    }
  });

  // The frame's textures, uploaded once per image. Both the draw and the
  // output (navigator, histogram) need them; the output must not depend on the
  // draw having run first, which it has not while the canvas is unmeasured --
  // a histogram computed from no image then never came back.
  const ensureUploaded = (r: GLRenderer) => {
    if (uploaded.current.print !== frameImages.print) {
      r.setImage(frameImages.print);
      uploaded.current.print = frameImages.print;
    }
    if (uploaded.current.original !== frameImages.original) {
      r.setOriginal(frameImages.original);
      uploaded.current.original = frameImages.original;
    }
  };

  // Draw.
  useEffect(() => {
    const r = gl.current;
    const c = canvas.current;
    if (!r || !c || size.width === 0) return;
    const vw = Math.round(size.width * size.dpr);
    const vh = Math.round(size.height * size.dpr);
    if (c.width !== vw || c.height !== vh) {
      c.width = vw;
      c.height = vh;
    }
    ensureUploaded(r);
    if (!layout) {
      const g = r.gl;
      g.viewport(0, 0, vw, vh);
      g.clearColor(SURROUND, SURROUND, SURROUND, 1);
      g.clear(g.COLOR_BUFFER_BIT);
      return;
    }
    const state: DrawState = {
      viewport: layout.viewport,
      offset: layout.offset,
      outSize: layout.outSize,
      display: layout.display,
      editingCrop: cropping ? geometry : null,
      sourceSize: layout.native,
      adjustments,
      compare: showingOriginal ? 2 : comparing ? 1 : 0,
      split: comparePosition,
      surround: SURROUND,
      clipWarn,
    };
    r.draw(state);
  }, [imageVersion, layout?.zoom, layout?.offset.x, layout?.offset.y, size, geometry, adjustments, cropping, comparing, comparePosition, showingOriginal, layout, clipWarn]);

  // The output, small: navigator and histogram (the canvas's frame, trap 33).
  useEffect(() => {
    const r = gl.current;
    if (!r || !native || !frameImages.print) {
      publishOutput(null);
      setHistogram(null);
      return;
    }
    const t = setTimeout(() => {
      const out = outputSize(geometry, native);
      // Small for the navigator and the histogram; larger while the export
      // page shows it as the proof.
      const k = (sessionStore.getState().exportOpen ? 1400 : 256) / Math.max(out.width, out.height);
      const w = Math.max(1, Math.round(out.width * k));
      const h = Math.max(1, Math.round(out.height * k));
      const state: DrawState = {
        viewport: { width: w, height: h },
        offset: { x: 0, y: 0 },
        outSize: { width: w, height: h },
        display: geometry,
        editingCrop: null,
        sourceSize: native,
        adjustments,
        compare: 0,
        split: 0.5,
        surround: SURROUND,
        clipWarn: false,
      };
      ensureUploaded(r);
      const px = r.renderOutput(state, w, h);
      publishOutput(px ? { width: w, height: h, data: px } : null);
      if (px) void histogramOf(px).then(setHistogram);
      else setHistogram(null);
      // `renderOutput` leaves the default framebuffer bound but the canvas
      // must be redrawn with its own viewport.
      if (layout)
        r.draw({
          viewport: layout.viewport,
          offset: layout.offset,
          outSize: layout.outSize,
          display: layout.display,
          editingCrop: cropping ? geometry : null,
          sourceSize: layout.native,
          adjustments,
          compare: showingOriginal ? 2 : comparing ? 1 : 0,
          split: comparePosition,
          surround: SURROUND,
          clipWarn: false,
        });
    }, 60);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageVersion, geometry, adjustments, native?.width, native?.height, exportOpen]);

  // ---- pointer
  const drag = useRef<
    | null
    | { kind: 'pan'; x: number; y: number; cx: number; cy: number }
    | { kind: 'crop'; handle: CropHandle; start: Point; g: Geometry }
    | { kind: 'straighten'; a: Point; b: Point }
    | { kind: 'mask'; mask: string; handle: string }
    | { kind: 'split' }
  >(null);

  const toSource = useCallback(
    (clientX: number, clientY: number): Point | null => {
      if (!layout || !wrap.current) return null;
      const rect = wrap.current.getBoundingClientRect();
      const px = (clientX - rect.left) * size.dpr;
      const py = (clientY - rect.top) * size.dpr;
      const ouv = { x: (px - layout.offset.x) / layout.outSize.width, y: (py - layout.offset.y) / layout.outSize.height };
      return sourcePoint(layout.display, ouv, layout.native);
    },
    [layout, size.dpr],
  );

  const onPointerDown = (e: React.PointerEvent) => {
    if (!layout || batch) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    if (picking && e.button === 0) {
      const s = toSource(e.clientX, e.clientY);
      if (s) void pickWhiteBalanceAt(s.x, s.y);
      return;
    }
    if (mask && !cropping && e.button === 0 && wrap.current) {
      const rect = wrap.current.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const hit = maskHandles.find((h) => Math.hypot(h.x - px, h.y - py) <= 10);
      if (hit) {
        beginGesture(tz('Move mask', '移动蒙版'));
        drag.current = { kind: 'mask', mask: mask.id, handle: hit.id };
        return;
      }
    }
    if (cropping && straightenLine && e.button === 0) {
      const s = toSource(e.clientX, e.clientY);
      if (!s) return;
      beginGesture(tz('Straighten', '校正水平'));
      drag.current = { kind: 'straighten', a: s, b: s };
      setStraightenDraft({ a: s, b: s });
      return;
    }
    if (cropping && e.button === 0) {
      const s = toSource(e.clientX, e.clientY);
      if (!s) return;
      const tol = (12 * size.dpr) / layout.zoom;
      const h = handleAt(geometry, s, layout.native, tol);
      if (h) {
        beginGesture();
        drag.current = { kind: 'crop', handle: h, start: s, g: geometry };
      }
      return;
    }
    const zoomedIn = layout.outSize.width > layout.viewport.width + 1 || layout.outSize.height > layout.viewport.height + 1;
    if (e.button === 1 || tool === 'hand' || (tool === 'select' && zoomedIn)) {
      const s = sessionStore.getState().view;
      const cx = s.fit ? 0.5 : s.cx;
      const cy = s.fit ? 0.5 : s.cy;
      if (s.fit) setView({ fit: false, zoom: layout.zoom, cx, cy });
      drag.current = { kind: 'pan', x: e.clientX, y: e.clientY, cx, cy };
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !layout) return;
    if (d.kind === 'mask') {
      const src = toSource(e.clientX, e.clientY);
      if (!src) return;
      const next = dragMask(masks, d.mask, d.handle, src);
      if (next) setMasks(() => next, tz('Move mask', '移动蒙版'));
      return;
    }
    if (d.kind === 'straighten') {
      const src = toSource(e.clientX, e.clientY);
      if (!src) return;
      d.b = src;
      setStraightenDraft({ a: d.a, b: src });
      return;
    }
    if (d.kind === 'pan') {
      const dx = ((e.clientX - d.x) * size.dpr) / layout.outSize.width;
      const dy = ((e.clientY - d.y) * size.dpr) / layout.outSize.height;
      setView({ cx: clamp(d.cx - dx, 0, 1), cy: clamp(d.cy - dy, 0, 1) });
    } else if (d.kind === 'crop') {
      const s = toSource(e.clientX, e.clientY);
      if (!s) return;
      if (d.handle === 'body') {
        setGeometry(() => moved(d.g, { x: s.x - d.start.x, y: s.y - d.start.y }, layout.native), { coalesce: true });
      } else {
        setGeometry(() => resized(d.g, d.handle, s, layout.native), { coalesce: true });
      }
    } else if (d.kind === 'split' && wrap.current) {
      const rect = wrap.current.getBoundingClientRect();
      const px = (e.clientX - rect.left) * size.dpr;
      setComparePosition((px - layout.offset.x) / layout.outSize.width);
    }
  };

  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.kind === 'straighten') {
      if (layout) {
        const angle = straightenAngle(d.a, d.b, layout.native);
        if (angle != null) {
          setGeometry((g) => straightened(g, angle, layout.native));
          setStraightenLine(false);
        }
      }
      setStraightenDraft(null);
    }
    endGesture();
  };

  // The displayed pixel under the pointer, for the status bar. Throttled: a
  // readback waits for the GPU once per 40 ms, not per pointer event.
  const lastSample = useRef(0);
  const samplePixel = (clientX: number, clientY: number) => {
    if (!layout || !gl.current || !wrap.current) return;
    const now = performance.now();
    if (now - lastSample.current < 40) return;
    lastSample.current = now;
    const rect = wrap.current.getBoundingClientRect();
    const px = (clientX - rect.left) * size.dpr;
    const py = (clientY - rect.top) * size.dpr;
    const inside =
      px >= layout.offset.x &&
      py >= layout.offset.y &&
      px < layout.offset.x + layout.outSize.width &&
      py < layout.offset.y + layout.outSize.height;
    const rgb = inside ? gl.current.sample(px, py) : null;
    setCursorPixel(rgb ? { r: rgb[0], g: rgb[1], b: rgb[2] } : null);
  };

  const onWheel = (e: React.WheelEvent) => {
    if (!layout || cropping || !wrap.current) return;
    const rect = wrap.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) * size.dpr;
    const py = (e.clientY - rect.top) * size.dpr;
    const ou = { x: (px - layout.offset.x) / layout.outSize.width, y: (py - layout.offset.y) / layout.outSize.height };
    const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
    const zoom = clamp(layout.zoom * factor, Math.min(layout.fitZoom, 0.05), 16);
    const outW = layout.out.width * zoom;
    const outH = layout.out.height * zoom;
    // Keep the output point under the pointer where it is.
    const cx = clamp(ou.x - (px - layout.viewport.width / 2) / outW, 0, 1);
    const cy = clamp(ou.y - (py - layout.viewport.height / 2) / outH, 0, 1);
    if (zoom <= layout.fitZoom * 1.0001 && factor < 1) setView({ fit: true, cx: 0.5, cy: 0.5 });
    else setView({ fit: false, zoom, cx, cy });
  };

  // Space held: the original (one draw). A key released while the window is
  // not focused never arrives, so losing focus also puts the print back.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat && !isTyping(e.target)) {
        e.preventDefault();
        setOriginal(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') setOriginal(false);
    };
    const release = () => setOriginal(false);
    const onHidden = () => {
      if (document.hidden) release();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', release);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', release);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, []);

  const mask = selectedMask ? (masks.find((m) => m.id === selectedMask) ?? null) : null;
  const maskHandles = mask && layout ? handlesOf(mask, layout, size.dpr) : [];
  const cursor = picking || cropping ? 'crosshair' : tool === 'hand' ? 'grab' : 'default';
  const css = (v: number) => v / size.dpr;

  return (
    <div
      ref={wrap}
      className="canvas-wrap"
      style={{ cursor }}
      onPointerDown={onPointerDown}
      onPointerMove={(e) => {
        onPointerMove(e);
        samplePixel(e.clientX, e.clientY);
      }}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={() => setCursorPixel(null)}
      onWheel={onWheel}
      data-testid="canvas"
    >
      <canvas ref={canvas} className="canvas-gl" />
      {glError && <div className="canvas-message">{tz('This display cannot draw the picture (WebGL2): ', '此显示无法绘制画面（WebGL2）：') + glError}</div>}
      {!selection && !glError && <div className="canvas-message">{tz('Open a folder or drop photographs here (Ctrl+O).', '打开文件夹或把照片拖到这里（Ctrl+O）。')}</div>}
      {layout && mask && !cropping && <MasksOverlay layout={layout} mask={mask} dpr={size.dpr} scale={uiScale} />}
      {layout && cropping && <CropOverlay layout={layout} geometry={geometry} dpr={size.dpr} grid={cropGrid} scale={uiScale} />}
      {layout && cropping && straightenLine && straightenDraft && <StraightenOverlay layout={layout} line={straightenDraft} dpr={size.dpr} />}
      {layout && comparing && !cropping && (
        <div
          className="compare-line"
          style={{ left: css(layout.offset.x + layout.outSize.width * comparePosition), top: Math.max(0, css(layout.offset.y)), height: Math.min(size.height, css(layout.outSize.height)) }}
          onPointerDown={(e) => {
            e.stopPropagation();
            (e.target as Element).setPointerCapture?.(e.pointerId);
            drag.current = { kind: 'split' };
          }}
        >
          <span className="compare-label left">{tz('Before', '之前')}</span>
          <span className="compare-label right">{tz('After', '之后')}</span>
          <span className="compare-handle" />
        </div>
      )}
      {renderProgress && <RenderProgressOverlay progress={renderProgress} />}
      <div className="canvas-corner">
        {histogram && <HistogramOverlay h={histogram} width={150 * uiScale} height={44 * uiScale} />}
        {badge && selection && (
          <span className={'tier-badge ' + badge} data-testid="tier-badge" title={badge === 'full' ? tz('The frame at its own resolution', '照片自身分辨率') : tz('Preview resolution — the frame’s own is on its way', '预览分辨率——全尺寸正在渲染')}>
            <Swap value={badge}>{badge === 'full' ? 'full' : 'preview'}</Swap>
          </span>
        )}
      </div>
    </div>
  );
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function viewOf(layout: Layout, dpr: number) {
  return (p: Point) => {
    const o = outputPoint(layout.display, p, layout.native);
    return { x: (layout.offset.x + o.x * layout.outSize.width) / dpr, y: (layout.offset.y + o.y * layout.outSize.height) / dpr };
  };
}

/** The draggable points of a mask, in CSS px inside the canvas. */
function handlesOf(mask: MaskLayer, layout: Layout, dpr: number): { id: string; x: number; y: number }[] {
  const at = viewOf(layout, dpr);
  if (mask.shape.kind === 'linear') {
    const a = at(mask.shape.from);
    const b = at(mask.shape.to);
    return [{ id: 'a', ...a }, { id: 'b', ...b }];
  }
  const c = mask.shape.centre;
  const { rx, ry } = mask.shape;
  return [
    { id: 'c', ...at(c) },
    { id: 'e', ...at({ x: c.x + rx, y: c.y }) },
    { id: 'w', ...at({ x: c.x - rx, y: c.y }) },
    { id: 'n', ...at({ x: c.x, y: c.y - ry }) },
    { id: 's', ...at({ x: c.x, y: c.y + ry }) },
  ];
}

/** A dragged handle moved to `src` (source-normalised), or null when nothing changed. */
function dragMask(masks: MaskLayer[], id: string, handle: string, src: Point): MaskLayer[] | null {
  let changed = false;
  const next = masks.map((m) => {
    if (m.id !== id) return m;
    const x = clamp01(src.x);
    const y = clamp01(src.y);
    if (m.shape.kind === 'linear') {
      if (handle === 'a') {
        changed = true;
        return { ...m, shape: { ...m.shape, from: { x, y } } };
      }
      if (handle === 'b') {
        changed = true;
        return { ...m, shape: { ...m.shape, to: { x, y } } };
      }
      return m;
    }
    if (handle === 'c') {
      changed = true;
      return { ...m, shape: { ...m.shape, centre: { x, y } } };
    }
    if (handle === 'e' || handle === 'w') {
      changed = true;
      return { ...m, shape: { ...m.shape, rx: Math.max(0.01, Math.abs(x - m.shape.centre.x)) } };
    }
    if (handle === 'n' || handle === 's') {
      changed = true;
      return { ...m, shape: { ...m.shape, ry: Math.max(0.01, Math.abs(y - m.shape.centre.y)) } };
    }
    return m;
  });
  return changed ? next : null;
}

function MasksOverlay({ layout, mask, dpr, scale = 1 }: { layout: Layout; mask: MaskLayer; dpr: number; scale?: number }) {
  const at = viewOf(layout, dpr);
  const handles = handlesOf(mask, layout, dpr);
  let shape;
  if (mask.shape.kind === 'linear') {
    const a = at(mask.shape.from);
    const b = at(mask.shape.to);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const px = (-dy / len) * 40;
    const py = (dx / len) * 40;
    shape = (
      <>
        <line x1={a.x - px} y1={a.y - py} x2={a.x + px} y2={a.y + py} stroke="var(--accent)" strokeOpacity={0.55} strokeWidth={1} />
        <line x1={b.x - px} y1={b.y - py} x2={b.x + px} y2={b.y + py} stroke="var(--accent)" strokeOpacity={0.55} strokeWidth={1} />
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--accent)" strokeWidth={1.2} strokeDasharray="4 3" />
      </>
    );
  } else {
    const c = mask.shape.centre;
    const points: string[] = [];
    for (let i = 0; i < 48; ++i) {
      const t = (i / 48) * Math.PI * 2;
      const p = at({ x: c.x + Math.cos(t) * mask.shape.rx, y: c.y + Math.sin(t) * mask.shape.ry });
      points.push(`${p.x},${p.y}`);
    }
    shape = <polygon points={points.join(' ')} fill="none" stroke="var(--accent)" strokeWidth={1.2} strokeDasharray="4 3" />;
  }
  return (
    <svg className="mask-overlay" width="100%" height="100%" aria-hidden="true">
      {shape}
      {handles.map((h) => (
        <circle key={h.id} cx={h.x} cy={h.y} r={4 * scale} fill="var(--selection-frame)" stroke="var(--accent)" strokeWidth={1.2} />
      ))}
      {mask.invert && <text x={handles[0]!.x + 8 * scale} y={handles[0]!.y - 8 * scale} fill="var(--accent)" fontSize={12 * scale} fontWeight={600}>invert</text>}
    </svg>
  );
}

export function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === 'TEXTAREA') return true;
  if (el.tagName === 'INPUT') {
    const type = (el as HTMLInputElement).type;
    return !['checkbox', 'radio', 'button', 'range', 'submit'].includes(type);
  }
  return false;
}

function StraightenOverlay({ layout, line, dpr }: { layout: Layout; line: { a: Point; b: Point }; dpr: number }) {
  const at = viewOf(layout, dpr);
  const a = at(line.a);
  const b = at(line.b);
  return (
    <svg className="crop-overlay" width="100%" height="100%" aria-hidden="true">
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="6 4" />
      <circle cx={a.x} cy={a.y} r={3} fill="var(--accent)" />
      <circle cx={b.x} cy={b.y} r={3} fill="var(--accent)" />
    </svg>
  );
}

function CropOverlay({ layout, geometry, dpr, grid, scale = 1 }: { layout: Layout; geometry: Geometry; dpr: number; grid: CropGrid; scale?: number }) {
  const toView = (s: Point) => {
    const o = outputPoint(layout.display, s, layout.native);
    return { x: (layout.offset.x + o.x * layout.outSize.width) / dpr, y: (layout.offset.y + o.y * layout.outSize.height) / dpr };
  };
  const g = geometry;
  const at = (fx: number, fy: number) => toView(rotated(g, { x: g.crop.x + g.crop.width * fx, y: g.crop.y + g.crop.height * fy }, layout.native));
  const corners = [at(0, 0), at(1, 0), at(1, 1), at(0, 1)];
  const guide = grid === 'golden' ? [0.382, 0.618] : grid === 'center' ? [0.5] : [1 / 3, 2 / 3];
  const lines: [Point, Point][] = [];
  if (grid !== 'none') {
    for (const t of guide) lines.push([at(t, 0), at(t, 1)], [at(0, t), at(1, t)]);
  }
  void centre;
  return (
    <svg className="crop-overlay" width="100%" height="100%">
      <polygon points={corners.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="var(--selection-frame)" strokeWidth={1} />
      {lines.map(([a, b], i) => (
        <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--selection-frame)" strokeOpacity={0.35} strokeWidth={0.5} />
      ))}
      {CROP_HANDLES.map((h) => {
        const pos = handlePosition(h);
        const p = at(pos.x, pos.y);
        const horiz = pos.y !== 0.5 && !isCorner(h);
        const w = (isCorner(h) ? 11 : horiz ? 22 : 4) * scale;
        const hh = (isCorner(h) ? 11 : horiz ? 4 : 22) * scale;
        return <rect key={h} x={p.x - w / 2} y={p.y - hh / 2} width={w} height={hh} fill="var(--selection-frame)" />;
      })}
    </svg>
  );
}
