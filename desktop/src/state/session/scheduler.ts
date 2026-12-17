// scheduler.ts — "sent vs wanted": one render in flight per session.
//
// Edits made while it runs only move what is wanted, and the loop catches up
// with the newest state when it lands. A discrete edit (a film pick) cancels
// a slow live pass and immediately starts the newest; a continuous drag
// leaves the in-flight pass to catch up. The original-resolution render starts
// after the edit settles (longer in a burst), and is dropped/cancelled if
// anything moved meanwhile.
//
// The live preview edge follows what the canvas actually displays at fit
// (bounded by the user's Preview setting, snapped to a ladder so resizing a
// few pixels does not rebuild the engine's live tier). Full renders still use
// the file's own resolution.

import { currentCompat } from '@shared/compat';
import { outputSize } from '@shared/geometry';
import { delta as paramsDelta, fullDelta, normalizePositiveFilm, type FilmParams } from '@shared/params';
import { frameImages, makeThumbFromPrint } from '../frames';
import { HostCallError, host } from '../../host/client';
import { tz } from '../../i18n';
import { platform } from '../../platform';
import { previewCache, previewCacheKey } from '../previewCache';
import { settingsStore } from '../settings';
import { thumbs } from '../thumbs';
import { noteError } from './errors';
import { addRenderSample, formatRenderSample, noteCacheHit, noteCancelledRender } from './perf';
import { isGestureOpen, onGestureEnd } from './history';
import { PreviewFlow } from './previewFlow';
import {
  BURST_WINDOW_MS,
  FULL_BURST_DELAY_MS,
  FULL_DELAY_MS,
  LIVE_CANCEL_GAP_MS,
  REFINE_DELAY_MS,
  VIEWPORT_SETTLE_MS,
  runtime,
} from './runtime';
import { get, set } from './store';
import { beginRenderProgress, endRenderProgress } from './progress';
import { scheduleSave } from './persistence';

let renderSeq = 0;
const nextProgressId = (kind: 'live' | 'full') => `${kind}-${Date.now().toString(36)}-${++renderSeq}`;

/** The drag-resolution controller: measured end-to-end frame cost, not a fixed guess. */
const previewFlow = new PreviewFlow();
let flowSession: string | null = null;
/** The edge the last landed live frame was drawn at; null until one lands. */
let lastLiveEdge: number | null = null;

/** The current controller state for diagnostics and tests. */
export function previewFlowSnapshot() {
  return { level: previewFlow.level(), scale: previewFlow.scale(), emaMs: previewFlow.ema(), clean: previewFlow.interactiveClean() };
}

/** Reset the controller (tests, or a deliberate restart). */
export function resetPreviewFlow() {
  previewFlow.reset();
  flowSession = null;
  lastLiveEdge = null;
  clearRefineTimer();
}

/** The live preview long edge for the frame about to be requested. */
export function livePreviewEdge(): number {
  const base = previewEdge();
  const compat = currentCompat();
  if (!compat.enabled('adaptive_preview') || !isGestureOpen()) return base;
  return previewFlow.interactiveEdge(base, compat.number('graphics.previewMinEdge'));
}

function clearRefineTimer() {
  if (!runtime.refineTimer) return;
  clearTimeout(runtime.refineTimer);
  runtime.refineTimer = null;
}

function schedulePreviewRefine() {
  clearRefineTimer();
  const s = get();
  const compat = currentCompat();
  if (!compat.enabled('preview_refine')) return;
  if (!s.engineSession || s.batchExporting) return;
  if (previewFlow.interactiveClean()) return;
  const base = previewEdge();
  if (lastLiveEdge === null || lastLiveEdge >= base) return;
  const delay = compat.number('graphics.previewRefineDelayMs');
  runtime.refineTimer = setTimeout(() => {
    runtime.refineTimer = null;
    if (isGestureOpen()) return;
    const now = get();
    if (!now.engineSession || now.batchExporting) return;
    void requestPrint();
  }, delay || REFINE_DELAY_MS);
}

onGestureEnd(() => schedulePreviewRefine());

function cancelled(e: unknown): boolean {
  return e instanceof HostCallError && e.code === 'cancelled';
}

export const PREVIEW_LADDER = [800, 1080, 1440, 1920, 2560, 3840] as const;

/**
 * The live preview's long edge. At fit view the canvas only shows the output
 * at its on-screen size (device px), so rendering more pixels than that is
 * wasted until the full tier lands; zoomed views still get the native full
 * render. A tiny headroom keeps fit sharp through rounding, and the ladder
 * avoids resetting the engine's live tier on small window resizes.
 */
export function adaptivePreviewEdge(
  userEdge: number,
  canvas: { width: number; height: number },
  out: { width: number; height: number } | null,
  cropFraction = 1,
): number {
  if (!out || out.width <= 0 || out.height <= 0 || canvas.width < 2 || canvas.height < 2) return userEdge;
  const aspect = out.width / out.height;
  const vw = canvas.width;
  const vh = canvas.height;
  const displayLong = aspect >= 1 ? Math.min(vw, vh * aspect) : Math.min(vh, vw / aspect);
  if (!(displayLong > 0)) return userEdge;
  // The engine preview is the whole frame; a crop samples only `cropFraction`
  // of it, so the full-frame edge must be larger to keep the crop sharp.
  const frac = Math.min(1, Math.max(cropFraction > 0 ? cropFraction : 1, 0.05));
  const need = Math.ceil((displayLong / frac) * 1.1);
  const bucket = PREVIEW_LADDER.find((x) => x >= need) ?? PREVIEW_LADDER[PREVIEW_LADDER.length - 1]!;
  return Math.min(userEdge, bucket);
}

/** The current live preview edge (viewport-aware, capped by Settings). */
export function previewEdge(): number {
  const s = get();
  const dims = s.sourceSize ?? s.nativeSize;
  const g = s.sidecar.geometry;
  const out = dims ? outputSize(g, dims) : null;
  const cropFraction = Math.max(g.crop.width, g.crop.height);
  return adaptivePreviewEdge(settingsStore.getState().previewLongEdge, s.canvasPx, out, cropFraction);
}

export function wireParams(p: FilmParams) {
  const normalized = normalizePositiveFilm(p, get().catalog.isPositive(p.filmStock));
  const out = fullDelta(normalized, get().gate);
  out.preview_long_edge = previewEdge();
  return out;
}

/** Ask the host to stop an in-flight render (optionally only one kind). */
export function cancelActiveRender(kind?: 'live' | 'full') {
  const active = runtime.inFlight;
  if (!active || (kind && active.kind !== kind)) return;
  void host().cancel(active.session, active.progressId).catch(() => {});
}

function recordSample(sample: Parameters<typeof addRenderSample>[1]) {
  set({ renderPerf: addRenderSample(get().renderPerf, sample) });
  platform().log('info', `session: render ${formatRenderSample(sample)}`);
}

function recordCancel() {
  set({ renderPerf: noteCancelledRender(get().renderPerf) });
}

// The first completed render turns an unprocessed new frame into a developed
// one; the next open restores its chosen film filter.
function markDeveloped() {
  const s = get();
  if (s.sidecar.state !== 'unprocessed') return;
  set({ sidecar: { ...s.sidecar, state: 'processed' } });
  scheduleSave();
}

function pruneEditTimes(now: number) {
  while (runtime.editTimes.length && now - runtime.editTimes[0]! > BURST_WINDOW_MS) runtime.editTimes.shift();
}

let viewportTimer: ReturnType<typeof setTimeout> | null = null;

/** A viewport resize changed the on-screen output size: re-render once it settles. */
export function noteViewportChanged() {
  if (viewportTimer) clearTimeout(viewportTimer);
  viewportTimer = setTimeout(() => {
    viewportTimer = null;
    const s = get();
    if (!s.engineSession || s.batchExporting) return;
    // An unprocessed photograph stays on the camera's original; resizing the
    // window must not start the film render the user has not asked for.
    if (s.sidecar.state === 'unprocessed') return;
    if (runtime.inFlight?.kind === 'full') return;
    const edge = previewEdge();
    if (runtime.sentPreviewEdge !== null && runtime.sentPreviewEdge !== edge) void requestPrint();
  }, VIEWPORT_SETTLE_MS);
}

export async function requestPrint(): Promise<void> {
  const now = performance.now();
  runtime.wantedGen++;
  if (runtime.fullTimer) {
    clearTimeout(runtime.fullTimer);
    runtime.fullTimer = null;
  }
  const sid = get().engineSession;
  if (!sid) return;
  if (flowSession !== sid) {
    previewFlow.reset();
    flowSession = sid;
    lastLiveEdge = null;
    clearRefineTimer();
  }
  runtime.editTimes.push(now);
  pruneEditTimes(now);
  const active = runtime.inFlight;
  const sinceLast = now - runtime.lastRequestAt;
  runtime.lastRequestAt = now;
  if (active && active.session === sid) {
    if (active.kind === 'full') {
      // A long full pass always yields to a newer edit.
      void host().cancel(active.session, active.progressId).catch(() => {});
    } else if (sinceLast >= LIVE_CANCEL_GAP_MS) {
      // A discrete edit (film/paper pick) supersedes a slow live pass. Rapid
      // drag edits (< gap) leave the current live pass to catch up in its loop.
      void host().cancel(active.session, active.progressId).catch(() => {});
    }
    return;
  }
  const op = { session: sid, progressId: nextProgressId('live'), kind: 'live' as const };
  runtime.inFlight = op;
  let superseded = false;
  let retry = false;
  let lastGen = runtime.wantedGen;
  let completed = false;
  try {
    for (;;) {
      const gen = runtime.wantedGen;
      lastGen = gen;
      const s = get();
      if (s.engineSession !== sid) {
        superseded = true;
        return;
      }
      beginRenderProgress('live', 'preparing');
      const want = s.sidecar.params;
      const cacheKey = previewCacheKey(s.selection, s.frames, want, s.sidecar.decode, s.sidecar.masks);
      const d = runtime.sentParams
        ? paramsDelta(want, runtime.sentParams, s.gate)
        : { delta: wireParams(want), layers: new Set(['shoot']) };
      const baseEdge = previewEdge();
      const edge = livePreviewEdge();
      let edgeChanged = false;
      if (runtime.sentParams && edge !== runtime.sentPreviewEdge) {
        d.delta.preview_long_edge = edge;
        edgeChanged = true;
        if (!d.layers.has('shoot')) d.layers.add('print');
      }
      if (Object.keys(d.delta).length) {
        await host().setParams(sid, d.delta);
        runtime.sentParams = want;
        runtime.sentPreviewEdge = edge;
      } else if (runtime.sentPreviewEdge === null) {
        runtime.sentPreviewEdge = edge;
      }
      // A preview we already rendered at this exact state and live edge is the
      // same pixels the host would return. Paint it without a host round trip;
      // the params delta above has already kept the engine session aligned, and
      // the native full pass is still scheduled below.
      const cached = previewCache.get(cacheKey);
      const cap = s.nativeSize ? Math.max(s.nativeSize.width, s.nativeSize.height) : edge;
      const expectedLong = Math.min(edge, cap);
      const cacheExact = !!cached && Math.abs(Math.max(cached.width, cached.height) - expectedLong) <= 1;
      if (cacheExact && cached) {
        endRenderProgress();
        frameImages.print = cached;
        set({ renderPerf: noteCacheHit(get().renderPerf), imageVersion: get().imageVersion + 1, badge: 'preview', status: '' });
        platform().log('info', `session: preview cache hit ${cached.width}x${cached.height} (no host live render)`);
        if (gen === runtime.wantedGen) {
          completed = true;
          break;
        }
        continue;
      }
      const reprint = !edgeChanged && d.layers.size === 1 && d.layers.has('print');
      const dragging = isGestureOpen();
      const startedAt = performance.now();
      const r = await host().render(sid, 'live', { reprint, progressId: op.progressId });
      if (get().engineSession !== sid) {
        superseded = true;
        return;
      }
      lastLiveEdge = edge;
      previewFlow.markClean(edge >= baseEdge);
      if (dragging && currentCompat().enabled('adaptive_preview')) {
        const changed = previewFlow.onFrame(performance.now() - startedAt);
        if (changed) {
          const f = previewFlowSnapshot();
          platform().log('info', `session: preview rate ${Math.round(f.scale * 100)}% (ema ${Math.round(f.emaMs)} ms, edge ${edge})`);
        }
      }
      frameImages.print = r;
      previewCache.set(cacheKey, r);
      markDeveloped();
      recordSample({
        kind: 'live',
        width: r.width,
        height: r.height,
        edge,
        totalMs: r.ms,
        engineMs: r.engineMs,
        renderMs: r.renderMs,
        transformMs: r.transformMs,
        reprinted: r.reprinted,
        negativeWasCached: r.negativeWasCached,
      });
      set({ imageVersion: get().imageVersion + 1, badge: 'preview', status: '' });
      if (gen === runtime.wantedGen) {
        completed = true;
        break;
      }
    }
  } catch (e) {
    if (cancelled(e)) {
      recordCancel();
      if (get().engineSession === sid && runtime.wantedGen !== lastGen) retry = true;
    } else noteError(tz('Render', '渲染'), e);
  } finally {
    if (runtime.inFlight === op) {
      runtime.inFlight = null;
      endRenderProgress();
      if (!superseded && get().engineSession === sid) {
        if (retry) void requestPrint();
        else if (completed || !retry) scheduleFull();
      }
    }
  }
}

function scheduleFull() {
  if (runtime.fullTimer) clearTimeout(runtime.fullTimer);
  // An export run renders the frame itself, at the file's own resolution.
  if (get().batchExporting || !get().engineSession) return;
  const now = performance.now();
  pruneEditTimes(now);
  const burst = runtime.editTimes.length >= 3;
  const delay = burst ? FULL_BURST_DELAY_MS : FULL_DELAY_MS;
  const gen = runtime.wantedGen;
  runtime.fullTimer = setTimeout(() => {
    runtime.fullTimer = null;
    void renderFull(gen);
  }, delay);
}

async function renderFull(gen: number) {
  const s = get();
  const sid = s.engineSession;
  if (!sid || runtime.inFlight || gen !== runtime.wantedGen) return;
  const native = s.sourceSize ?? s.nativeSize;
  // A frame no larger than the live preview edge is already at its own size.
  // The comparison is against the file's size: after a half-size decode
  // `nativeSize` is half of it, and skipping here would keep the session half.
  if (native && Math.max(native.width, native.height) <= previewEdge()) {
    set({ badge: 'full' });
    await refreshThumb();
    return;
  }
  const op = { session: sid, progressId: nextProgressId('full'), kind: 'full' as const };
  runtime.inFlight = op;
  beginRenderProgress('full', 'preparing');
  let superseded = false;
  try {
    const r = await host().render(sid, 'full', { progressId: op.progressId });
    // Dropped when the generation, selection or session moved (ARCHITECTURE §7.3).
    if (gen !== runtime.wantedGen || get().engineSession !== sid) {
      superseded = true;
      return;
    }
    frameImages.print = r;
    previewCache.set(previewCacheKey(s.selection, s.frames, s.sidecar.params, s.sidecar.decode, s.sidecar.masks), r);
    markDeveloped();
    recordSample({
      kind: 'full',
      width: r.width,
      height: r.height,
      edge: 0,
      totalMs: r.ms,
      engineMs: r.engineMs,
      renderMs: r.renderMs,
      transformMs: r.transformMs,
      reprinted: r.reprinted,
      negativeWasCached: r.negativeWasCached,
    });
    // A half-size session is re-decoded at native size for this render; the
    // layout follows the pixels it now has, so 100% stays one pixel per pixel.
    set({ imageVersion: get().imageVersion + 1, badge: 'full', nativeSize: { width: r.width, height: r.height } });
    await refreshThumb();
  } catch (e) {
    if (cancelled(e)) recordCancel();
    else noteError(tz('Full render', '全尺寸渲染'), e);
    if (get().engineSession !== sid) superseded = true;
  } finally {
    if (runtime.inFlight === op) {
      runtime.inFlight = null;
      endRenderProgress();
      if (!superseded && gen !== runtime.wantedGen && !runtime.decodeTimer) void requestPrint();
    }
  }
}

async function refreshThumb() {
  const s = get();
  if (!s.selection || !frameImages.print) return;
  const url = await makeThumbFromPrint(frameImages.print);
  if (url && get().selection === s.selection) {
    thumbs.setPrint(s.selection, url);
    set({ thumbVersion: get().thumbVersion + 1 });
  }
}
