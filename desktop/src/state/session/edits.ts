// edits.ts — every door an edit goes through, and the history navigation that
// restores one.
//
// Three kinds of edit, three costs (ARCHITECTURE.md §7.1):
//   params      → a `set_params` delta and a render (reprint if print-only)
//   adjustments → Layer 2 in the canvas shader, no host call
//   geometry    → applied when the canvas samples, no host call
// A decode edit is the slow one: it re-decodes the file.

import { ADJUSTMENTS_DEFAULT, type Adjustments } from '@shared/adjustments';
import { GEOMETRY_DEFAULT, type Geometry } from '@shared/geometry';
import { FILM_FRAME_CUSTOM, clamp, filmFrameNamed, jsonEqual, normalizePositiveFilm, type FilmParams, type FilmSide } from '@shared/params';
import { decodeSidecar, encodeSidecar, newSidecar, type DecodeSettings } from '@shared/sidecar';
import { host, type RgbaImage } from '../../host/client';
import { tz } from '../../i18n';
import { platform } from '../../platform';
import { frameImages } from '../frames';
import { previewCache, previewCacheKey } from '../previewCache';
import { settingsStore } from '../settings';
import { scheduleRedecode } from './decode';
import { derived, recomputeFilmFormat } from './filmFormat';
import { fallbackLabel, firstChangedKey, noteEdit, recordStep, resetEditState, setGestureOpen, takeLabel } from './history';
import { scheduleMaskSync } from './masks';
import { scheduleSave } from './persistence';
import { runtime } from './runtime';
import { abandonRenders, requestPrint, setRenderHold } from './scheduler';
import { get, set } from './store';
import { noteError } from './errors';
import type { HistoryStep } from './types';

/** Paint a cached preview for a state we have rendered before (no host wait). */
function showCachedPreview(path: string | null, sidecar: ReturnType<typeof get>['sidecar']) {
  const s = get();
  const cached = previewCache.get(previewCacheKey(path, s.frames, sidecar.params, sidecar.decode, sidecar.masks));
  if (!cached || frameImages.print === cached) return;
  frameImages.print = cached;
  frameImages.full = null;
  set({ imageVersion: s.imageVersion + 1, badge: 'preview' });
}

/** The single door for a Layer 1 edit. */
export function setParams(fn: (p: FilmParams) => FilmParams) {
  const s = get();
  if (s.batchExporting) return;
  const raw = fn(s.sidecar.params);
  // A slide is direct-scanned whatever door changed the film (picker, preset,
  // clipboard, old sidecar); keep `scan_film` honest at the one edit door.
  const next = normalizePositiveFilm(raw, s.catalog.isPositive(raw.filmStock));
  // Choosing the film that matches the placeholder params while the frame is
  // still unfiltered is still an edit: it must leave the original view.
  const wasUnfiltered = s.sidecar.state === 'unprocessed';
  if (!wasUnfiltered && jsonEqual(next, s.sidecar.params)) return;
  const key = firstChangedKey(s.sidecar.params, next) || 'params';
  recordStep(
    'params:' + key,
    takeLabel(fallbackLabel(key)),
    { params: next, adjustments: s.sidecar.adjustments, geometry: s.sidecar.geometry, decode: s.sidecar.decode, masks: s.sidecar.masks, unfiltered: false },
  );
  set({ sidecar: { ...get().sidecar, params: next, state: get().sidecar.state === 'processed' ? 'stale' : get().sidecar.state } });
  showCachedPreview(get().selection, get().sidecar);
  scheduleSave();
  // A film edit leaves the original view and may start rendering.
  setRenderHold(false);
  void requestPrint();
}

/** A Layer 2 edit: one draw. */
export function setAdjustments(fn: (a: Adjustments) => Adjustments) {
  const s = get();
  const next = fn(s.sidecar.adjustments);
  if (jsonEqual(next, s.sidecar.adjustments)) return;
  const key = firstChangedKey(s.sidecar.adjustments, next) || 'adjustments';
  recordStep(
    'adjust:' + key,
    takeLabel(fallbackLabel(key)),
    {
      params: s.sidecar.params,
      adjustments: next,
      geometry: s.sidecar.geometry,
      decode: s.sidecar.decode,
      masks: s.sidecar.masks,
      unfiltered: s.sidecar.state === 'unprocessed',
    },
  );
  set({ sidecar: { ...s.sidecar, adjustments: next } });
  scheduleSave();
}

/** A geometry edit: one draw (and the film format, when a crop re-maps it). */
export function setGeometry(fn: (g: Geometry) => Geometry, opts: { coalesce?: boolean } = {}) {
  const s = get();
  const next = fn(s.sidecar.geometry);
  if (jsonEqual(next, s.sidecar.geometry)) return;
  const key = firstChangedKey(s.sidecar.geometry, next) || 'geometry';
  if (opts.coalesce) setGestureOpen(true);
  recordStep(
    'geometry:' + key,
    takeLabel(fallbackLabel(key)),
    {
      params: s.sidecar.params,
      adjustments: s.sidecar.adjustments,
      geometry: next,
      decode: s.sidecar.decode,
      masks: s.sidecar.masks,
      unfiltered: s.sidecar.state === 'unprocessed',
    },
  );
  if (opts.coalesce) setGestureOpen(false);
  set({ sidecar: { ...s.sidecar, geometry: next }, savedGeometry: s.selection ? { ...s.savedGeometry, [s.selection]: next } : s.savedGeometry });
  scheduleSave();
  if (settingsStore.getState().recalculateEffectsAfterCrop) recomputeFilmFormat();
}

/**
 * A decode edit (camera white balance): the host decodes the file again
 * (`redecode`, R2) and the frame re-renders with the same params. Debounced:
 * a decode is the slow part of an open, so a drag decodes once it settles.
 */
export function setDecode(fn: (d: DecodeSettings) => DecodeSettings) {
  const s = get();
  if (s.batchExporting) return;
  const next = fn(s.sidecar.decode);
  if (jsonEqual(next, s.sidecar.decode)) return;
  recordStep(
    'decode',
    takeLabel(tz('White balance', '白平衡')),
    {
      params: s.sidecar.params,
      adjustments: s.sidecar.adjustments,
      geometry: s.sidecar.geometry,
      decode: next,
      masks: s.sidecar.masks,
      unfiltered: s.sidecar.state === 'unprocessed',
    },
  );
  set({ sidecar: { ...get().sidecar, decode: next, state: get().sidecar.state === 'processed' ? 'stale' : get().sidecar.state } });
  showCachedPreview(get().selection, get().sidecar);
  scheduleSave();
  scheduleRedecode();
}

/** Put the camera original back on the canvas for an unfiltered history state. */
function showOriginal(selection: string | null) {
  const show = (img: RgbaImage) => {
    const s = get();
    if (s.selection !== selection || s.sidecar.state !== 'unprocessed') return;
    frameImages.original = img;
    frameImages.print = img;
    frameImages.full = null;
    set({ imageVersion: s.imageVersion + 1, badge: null });
  };
  if (frameImages.original) {
    show(frameImages.original);
    return;
  }
  frameImages.print = null;
  frameImages.full = null;
  set({ imageVersion: get().imageVersion + 1, badge: null });
  if (!selection) return;
  // Older sessions may have let the original thumbnail expire; fetch it once.
  void host()
    .thumbnail(selection, 2048)
    .then(show)
    .catch(() => {});
}

function restore(e: HistoryStep) {
  const s = get();
  const unfiltered = e.unfiltered === true;
  const decodeMoved = !jsonEqual(e.decode, s.sidecar.decode);
  const masksMoved = !jsonEqual(e.masks, s.sidecar.masks);
  set({
    sidecar: {
      ...s.sidecar,
      params: e.params,
      adjustments: e.adjustments,
      geometry: e.geometry,
      decode: e.decode,
      masks: e.masks,
      state: unfiltered ? 'unprocessed' : 'processed',
    },
  });
  scheduleSave();
  if (unfiltered) {
    // Nothing may land on top of the original: drop any film pass in flight
    // and let the canvas show the camera image.
    setRenderHold(true);
    abandonRenders();
    showOriginal(s.selection);
    if (decodeMoved) scheduleRedecode();
    return;
  }
  setRenderHold(false);
  showCachedPreview(s.selection, get().sidecar);
  if (decodeMoved) scheduleRedecode();
  else if (masksMoved) scheduleMaskSync();
  else void requestPrint();
}

/** Go to a step of the history (the panel's rows are these indices). */
export function jumpTo(index: number) {
  const s = get();
  if (s.batchExporting || !s.selection || s.history.length === 0) return;
  const i = Math.max(0, Math.min(s.history.length - 1, index));
  if (i === s.historyIndex) return;
  resetEditState();
  const step = s.history[i]!;
  set({ historyIndex: i, status: tz(`History: ${step.label}`, `历史：${step.label}`) });
  restore(step);
}

export function undo() {
  const s = get();
  jumpTo(s.historyIndex - 1);
}

export function redo() {
  const s = get();
  jumpTo(s.historyIndex + 1);
}

/** Fold the past into the current state: one row, nothing to step back to. */
export function clearHistory() {
  const s = get();
  if (!s.selection) return;
  set({
    history: [
      {
        label: tz('Current', '当前'),
        params: s.sidecar.params,
        adjustments: s.sidecar.adjustments,
        geometry: s.sidecar.geometry,
        decode: s.sidecar.decode,
        masks: s.sidecar.masks,
        unfiltered: s.sidecar.state === 'unprocessed',
      },
    ],
    historyIndex: 0,
  });
  resetEditState();
}

/** A preset applied to the picked frames too: their sidecars get the look, the open frame updates live. */
export async function applyLookToPicked(label: string, params: FilmParams, adjustments: Adjustments) {
  const s = get();
  if (s.batchExporting || !s.selection) return;
  const others = s.picked.filter((p) => p !== s.selection);
  let written = 0;
  for (const path of others) {
    try {
      const raw = await platform().sidecarLoad(path).catch(() => null);
      const loaded = raw ? decodeSidecar(raw) : newSidecar();
      const normalized = normalizePositiveFilm(params, s.catalog.isPositive(params.filmStock));
      const next = { ...loaded, params: normalized, adjustments, state: loaded.state === 'processed' ? ('stale' as const) : loaded.state };
      const frame = s.frames.find((f) => f.path === path);
      const stamp = frame ? { size: frame.size, mtime_ns: frame.mtime_ns } : undefined;
      await platform().sidecarSave(path, encodeSidecar(next), stamp);
      written++;
    } catch {
      /* one unwritable sidecar must not hide the others */
    }
  }
  applyLook(label, params, adjustments);
  if (written) set({ status: tz(`Applied ${label} to ${written} more frames.`, `已将「${label}」套用到另外 ${written} 张照片。`) });
}

/** A preset or another whole-look change: both layers, one step. */
export function applyLook(label: string, params: FilmParams, adjustments: Adjustments) {
  const s = get();
  if (s.batchExporting || !s.selection) return;
  const nextParams = normalizePositiveFilm(params, s.catalog.isPositive(params.filmStock));
  if (jsonEqual(nextParams, s.sidecar.params) && jsonEqual(adjustments, s.sidecar.adjustments)) return;
  recordStep('look', label, {
    params: nextParams,
    adjustments,
    geometry: s.sidecar.geometry,
    decode: s.sidecar.decode,
    masks: s.sidecar.masks,
    unfiltered: false,
  });
  set({
    sidecar: { ...s.sidecar, params: nextParams, adjustments, state: s.sidecar.state === 'processed' ? 'stale' : s.sidecar.state },
    status: tz(`Applied ${label}`, `已应用：${label}`),
  });
  showCachedPreview(get().selection, get().sidecar);
  scheduleSave();
  setRenderHold(false);
  void requestPrint();
}

export function setFilmFrame(id: string) {
  setParams((p) => {
    const f = filmFrameNamed(id);
    const side = id === FILM_FRAME_CUSTOM.id ? p.sideLengthMM : p.filmSide === 'short' ? f.short : f.long;
    return { ...p, filmFrame: f.id, sideLengthMM: side, filmFormatMM: derived(p.filmSide, side) };
  });
}
export function setFilmSide(side: FilmSide) {
  setParams((p) => {
    const mm = p.filmFrame !== FILM_FRAME_CUSTOM.id ? (side === 'short' ? filmFrameNamed(p.filmFrame).short : filmFrameNamed(p.filmFrame).long) : p.sideLengthMM;
    return { ...p, filmSide: side, sideLengthMM: mm, filmFormatMM: derived(side, mm) };
  });
}
export function setSideLengthMM(mm: number) {
  setParams((p) => {
    const v = clamp(mm, 1, 500);
    return { ...p, filmFrame: FILM_FRAME_CUSTOM.id, sideLengthMM: v, filmFormatMM: derived(p.filmSide, v) };
  });
}

/** Process: auto-exposure and the enlarger's filter pack for this paper. */
export async function solveNow() {
  const s = get();
  if (!s.engineSession || s.developing) return;
  set({ developing: true, status: tz('Solving…', '正在配光…') });
  try {
    await host().solve(s.engineSession, 'both');
    // The pack is the engine's now; the user's shifts return to neutral.
    runtime.sentParams = null;
    setParams((p) => ({ ...p, yFilterShift: 0, mFilterShift: 0 }));
    void requestPrint();
    set({ status: tz('Solved.', '配光完成。') });
  } catch (e) {
    noteError(tz('Process', '配光'), e);
  } finally {
    set({ developing: false });
  }
}

export function resetParams() {
  setParams((p) => ({
    ...p,
    exposureCompensationEV: 0,
    autoExposure: true,
    autoExposureMethod: 'balanced',
    printBrightnessStops: 0,
    yFilterShift: 0,
    mFilterShift: 0,
    preflashExposure: 0,
  }));
}
export function resetAdjustments() {
  setAdjustments(() => ({ ...ADJUSTMENTS_DEFAULT }));
}

/** Bypass or restore the Post-Dev grade: a normal undoable, saved edit. */
export function toggleAdjustments() {
  const s = get();
  if (s.batchExporting || !s.selection) return;
  noteEdit(s.sidecar.adjustments.enabled ? tz('Bypass Adjustments', '停用调整') : tz('Restore Adjustments', '恢复调整'));
  setAdjustments((a) => ({ ...a, enabled: !a.enabled }));
}
export function resetCrop() {
  setGeometry(() => GEOMETRY_DEFAULT);
}

export function setPickingWB(on: boolean) {
  set({ pickingWB: on });
}

/** Ask the host for the white balance that makes the point at (x, y) neutral. */
export async function pickWhiteBalanceAt(x: number, y: number) {
  const s = get();
  const sid = s.engineSession;
  if (!sid || !s.selection) return;
  set({ pickingWB: false, status: tz('Picking a white balance…', '正在拾取白平衡…') });
  try {
    const r = await host().wbPick(sid, x, y);
    const d = get().sidecar.decode;
    setDecode(() => ({
      ...d,
      whiteBalance: 'Custom',
      temperature: Math.round(r.temperature_k * 10) / 10,
      tint: Math.round(r.tint * 10) / 10,
    }));
    set({ status: tz(`White balance ${Math.round(r.temperature_k)} K`, `白平衡 ${Math.round(r.temperature_k)} K`) });
  } catch (e) {
    noteError(tz('White balance picker', '白平衡吸管'), e);
    set({ pickingWB: false });
  }
}
