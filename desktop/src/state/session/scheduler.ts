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
import { bumpCounter, noteFrameReady, recordEvent, recordSpan } from '@shared/perfTrace';
import { frameImages, makeThumbFromPrint } from '../frames';
import { HostCallError, host } from '../../host/client';
import { tz } from '../../i18n';
import { platform } from '../../platform';
import { previewCache, previewCacheKey } from '../previewCache';
import { settingsStore } from '../settings';
import { thumbs } from '../thumbs';
import { INTERACTION_QUIET_MS, isInteracting, msSinceActivity, onActivity } from './activity';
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

/** Full-resolution refinement only starts after every kind of UI activity is quiet. */
export const FULL_UI_QUIET_MS = 650;
/** While an overlay is open or a modal page is up, re-check at this cadence. */
const FULL_DEFER_RETRY_MS = 160;
/**
 * The live preview never exceeds this edge while the user is editing; the
 * settled refine after quiet restores the viewport-sized preview. At 24 MP the
 * engine's live pass is ~950 ms at 2560 but ~300 ms at 1440 before the adaptive
 * controller trims it further.
 */
const INTERACTIVE_MAX_EDGE = 1440;

/** The drag-resolution controller: measured end-to-end frame cost, not a fixed guess. */
const previewFlow = new PreviewFlow();
let flowSession: string | null = null;
/** The edge the last landed live frame was drawn at; null until one lands. */
let lastLiveEdge: number | null = null;
/** A full pass is in flight and a user gesture has asked it to yield. */
let fullCancelRequested = false;
/** The full timer stopped because the window is hidden; resume on visibility. */
let fullWaitingVisibility = false;
/** A settle-to-base-edge request is in flight (handed across cancels/retries). */
let settlePending = false;

/** The current controller state for diagnostics and tests. */
export function previewFlowSnapshot() {
  return { level: previewFlow.level(), scale: previewFlow.scale(), emaMs: previewFlow.ema(), clean: previewFlow.interactiveClean() };
}

/** Reset the controller (tests, or a deliberate restart). */
export function resetPreviewFlow() {
  previewFlow.reset();
  flowSession = null;
  lastLiveEdge = null;
  settlePending = false;
  clearRefineTimer();
  clearFullTimer();
}

/** The live preview long edge for an interactive edit (before the settle refine). */
export function livePreviewEdge(): number {
  const base = previewEdge();
  const compat = currentCompat();
  if (!compat.enabled('adaptive_preview')) return base;
  const floor = compat.number('graphics.previewMinEdge');
  const cap = Math.min(base, INTERACTIVE_MAX_EDGE);
  return previewFlow.interactiveEdge(cap, floor);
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
  if (!s.engineSession || s.batchExporting || runtime.holdRenders) return;
  const base = previewEdge();
  if (lastLiveEdge === null || lastLiveEdge >= base) return;
  const delay = compat.number('graphics.previewRefineDelayMs');
  const run = () => {
    runtime.refineTimer = null;
    if (isGestureOpen() || runtime.holdRenders) return;
    const now = get();
    if (!now.engineSession || now.batchExporting) return;
    if (lastLiveEdge === null || lastLiveEdge >= previewEdge()) return;
    // A hover sweep or scroll after releasing the slider must not pull a
    // high-resolution upload into the middle of that interaction.
    const quietLeft = INTERACTION_QUIET_MS - msSinceActivity();
    if (quietLeft > 0) {
      runtime.refineTimer = setTimeout(run, Math.min(Math.ceil(quietLeft), INTERACTION_QUIET_MS));
      return;
    }
    void requestPrint({ settle: true });
  };
  runtime.refineTimer = setTimeout(run, delay || REFINE_DELAY_MS);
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

/** Whether the frame stays on the unfiltered camera original. */
export function setRenderHold(hold: boolean) {
  runtime.holdRenders = hold;
  if (hold) {
    clearRefineTimer();
    clearFullTimer();
  }
}

/**
 * Drop whatever render is running or queued and stop the loop from retrying:
 * used when going back to the unfiltered original, where the canvas shows the
 * camera image and the film pipeline must not land on top of it.
 */
/** Cancel a pending full-refine timer (not an in-flight render). */
function clearFullTimer() {
  if (runtime.fullTimer) {
    clearTimeout(runtime.fullTimer);
    runtime.fullTimer = null;
  }
  fullWaitingVisibility = false;
}

export function abandonRenders() {
  runtime.wantedGen++;
  settlePending = false;
  clearRefineTimer();
  clearFullTimer();
  if (runtime.decodeTimer) {
    clearTimeout(runtime.decodeTimer);
    runtime.decodeTimer = null;
  }
  const active = runtime.inFlight;
  if (active) void host().cancel(active.session, active.progressId).catch(() => {});
}

/**
 * The live render loop. A superseded result is cached for a later revisit but
 * never painted: the canvas only ever uploads the newest wanted generation.
 */
export async function requestPrint(opts: { settle?: boolean } = {}): Promise<void> {
  if (runtime.holdRenders) {
    clearRefineTimer();
    return;
  }
  const settle = opts.settle === true;
  settlePending = settle;
  const now = performance.now();
  runtime.wantedGen++;
  clearRefineTimer();
  clearFullTimer();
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
  let paintedEdge = 0;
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
      // An interactive edit draws at the fast/capped edge; the settle pass
      // after quiet restores the viewport-sized preview. A settle request that
      // arrived while this loop was busy rides along via settlePending.
      const edge = settle || settlePending ? baseEdge : livePreviewEdge();
      let edgeChanged = false;
      if (!runtime.sentParams) {
        // `wireParams` carries the settled edge from an open; this first live
        // request must carry the interactive edge instead.
        d.delta.preview_long_edge = edge;
        edgeChanged = edge !== baseEdge;
      } else if (edge !== runtime.sentPreviewEdge) {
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
      if (cached && cacheExact) {
        if (gen !== runtime.wantedGen) {
          bumpCounter('render.staleDropped');
          recordEvent('render.stale', { kind: 'cache' });
          continue;
        }
        endRenderProgress();
        frameImages.print = cached;
        frameImages.full = null;
        noteFrameReady();
        set({ renderPerf: noteCacheHit(get().renderPerf), imageVersion: get().imageVersion + 1, badge: 'preview', status: '' });
        recordSpan('render.cacheHit', 0, { width: cached.width, height: cached.height, edge });
        platform().log('info', `session: preview cache hit ${cached.width}x${cached.height} (no host live render)`);
        completed = true;
        paintedEdge = edge;
        break;
      }
      const reprint = !edgeChanged && d.layers.size === 1 && d.layers.has('print');
      const startedAt = performance.now();
      const r = await host().render(sid, 'live', { reprint, progressId: op.progressId });
      if (get().engineSession !== sid) {
        superseded = true;
        return;
      }
      // The frame may have gone back to its original while this pass ran.
      if (runtime.holdRenders) {
        superseded = true;
        return;
      }
      const sample = {
        kind: 'live' as const,
        width: r.width,
        height: r.height,
        edge,
        totalMs: r.ms,
        engineMs: r.engineMs,
        renderMs: r.renderMs,
        transformMs: r.transformMs,
        reprinted: r.reprinted,
        negativeWasCached: r.negativeWasCached,
      };
      if (gen !== runtime.wantedGen) {
        // Keep the result for a later revisit, but never paint it over a newer
        // edit: intermediate film clicks would flash through stale frames.
        previewCache.set(cacheKey, r);
        recordSample(sample);
        recordSpan('render.live.stale', r.ms, { width: r.width, height: r.height, edge });
        bumpCounter('render.staleDropped');
        continue;
      }
      lastLiveEdge = edge;
      previewFlow.markClean(edge >= baseEdge);
      // Every landed live frame teaches the controller, whether it came from a
      // drag, a rapid film click, or the settle pass (which measures the base
      // edge cost before the next interaction starts).
      if (currentCompat().enabled('adaptive_preview')) {
        const changed = previewFlow.onFrame(performance.now() - startedAt);
        if (changed) {
          const f = previewFlowSnapshot();
          platform().log('info', `session: preview rate ${Math.round(f.scale * 100)}% (ema ${Math.round(f.emaMs)} ms, edge ${edge})`);
        }
      }
      frameImages.print = r;
      frameImages.full = null;
      previewCache.set(cacheKey, r);
      markDeveloped();
      recordSample(sample);
      recordSpan('render.live', r.ms, {
        width: r.width,
        height: r.height,
        edge,
        engineMs: Math.round(r.engineMs),
        renderMs: Math.round(r.renderMs),
        transformMs: Math.round(r.transformMs),
      });
      noteFrameReady();
      set({ imageVersion: get().imageVersion + 1, badge: 'preview', status: '' });
      completed = true;
      paintedEdge = edge;
      break;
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
        if (retry) void requestPrint(settlePending ? { settle: true } : opts);
        else if (completed || !retry) scheduleFull();
        if (completed && paintedEdge >= previewEdge()) settlePending = false;
        // An interactive frame is smaller than the settled preview: schedule
        // one high-quality pass once the user has been quiet long enough.
        if (completed && paintedEdge > 0 && paintedEdge < previewEdge()) schedulePreviewRefine();
      }
    }
  }
}

/** Why the full-resolution refine must wait right now, if anything. */
function fullBlockReason(): string | null {
  if (runtime.holdRenders) return 'hold';
  if (isGestureOpen()) return 'gesture';
  const s = get();
  if (s.batchExporting) return 'export';
  if (!s.engineSession) return 'session';
  if (s.settingsOpen || s.aboutOpen || s.shortcutsOpen || s.exportOpen) return 'overlay';
  if (typeof document !== 'undefined') {
    if (document.visibilityState === 'hidden') return 'hidden';
    // Radix leaves data-state=open on menus, popovers and dialogs.
    if (document.querySelector('[role="menu"][data-state="open"], [role="dialog"][data-state="open"]')) return 'overlay';
  }
  return null;
}

function scheduleFull() {
  clearFullTimer();
  // An export run renders the frame itself, at the file's own resolution.
  if (get().batchExporting || !get().engineSession || runtime.holdRenders) return;
  const now = performance.now();
  pruneEditTimes(now);
  const burst = runtime.editTimes.length >= 3;
  const baseDelay = burst ? FULL_BURST_DELAY_MS : FULL_DELAY_MS;
  const gen = runtime.wantedGen;
  let lastDefer = '';
  const arm = (delay: number) => {
    runtime.fullTimer = setTimeout(() => {
      runtime.fullTimer = null;
      if (gen !== runtime.wantedGen) return;
      const cur = performance.now();
      const blocked = fullBlockReason();
      if (blocked === 'hidden') {
        fullWaitingVisibility = true;
        recordEvent('full.defer', { reason: 'hidden' });
        return;
      }
      if (blocked) {
        if (blocked === 'hold' || blocked === 'export' || blocked === 'session') return;
        if (lastDefer !== blocked) {
          lastDefer = blocked;
          recordEvent('full.defer', { reason: blocked });
          bumpCounter('full.deferred');
        }
        arm(FULL_DEFER_RETRY_MS);
        return;
      }
      const quietLeft = Math.max(0, FULL_UI_QUIET_MS - msSinceActivity(cur));
      if (quietLeft > 2) {
        if (lastDefer !== 'interaction') {
          lastDefer = 'interaction';
          recordEvent('full.defer', { reason: 'interaction', waitMs: Math.round(quietLeft) });
          bumpCounter('full.deferred');
        }
        arm(Math.min(Math.max(16, quietLeft + 8), 250));
        return;
      }
      lastDefer = '';
      void renderFull(gen);
    }, Math.max(0, delay));
  };
  const quietLeft = Math.max(0, FULL_UI_QUIET_MS - msSinceActivity(now));
  arm(Math.max(baseDelay, quietLeft > 0 ? quietLeft + 16 : 0));
}

async function renderFull(gen: number) {
  const s = get();
  const sid = s.engineSession;
  if (!sid || runtime.inFlight || gen !== runtime.wantedGen) return;
  if (runtime.holdRenders) return;
  if (fullBlockReason()) {
    scheduleFull();
    return;
  }
  if (isInteracting(FULL_UI_QUIET_MS)) {
    scheduleFull();
    return;
  }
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
  fullCancelRequested = false;
  beginRenderProgress('full', 'preparing');
  let superseded = false;
  let interrupted = false;
  try {
    const r = await host().renderTiles(sid, { progressId: op.progressId });
    // Dropped when the generation, selection or session moved (ARCHITECTURE §7.3).
    if (gen !== runtime.wantedGen || get().engineSession !== sid || runtime.holdRenders) {
      superseded = true;
      return;
    }
    // The native pixels stay in the host; the canvas fetches visible tiles.
    frameImages.full = {
      session: sid,
      width: r.width,
      height: r.height,
      tileSize: r.tileSize,
      token: r.tileToken,
      colorSpace: r.colorSpace,
    };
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
    recordSpan('render.full', r.ms, {
      width: r.width,
      height: r.height,
      engineMs: Math.round(r.engineMs),
      renderMs: Math.round(r.renderMs),
      transformMs: Math.round(r.transformMs),
    });
    // A half-size session is re-decoded at native size for this render; the
    // layout follows the pixels it now has, so 100% stays one pixel per pixel.
    noteFrameReady();
    set({ imageVersion: get().imageVersion + 1, badge: 'full', nativeSize: { width: r.width, height: r.height } });
    // The viewport-sized preview is more than enough for a 320 px filmstrip
    // thumb; refresh it in the background after the render operation has
    // ended so a user interaction during thumbnail encoding is not mistaken
    // for a cancelled full pass (and never delays the next live edit).
    void refreshThumb(frameImages.print);
  } catch (e) {
    if (cancelled(e)) {
      recordCancel();
      if (fullCancelRequested && gen === runtime.wantedGen && !runtime.holdRenders) {
        interrupted = true;
        recordEvent('full.interrupted');
      }
    } else noteError(tz('Full render', '全尺寸渲染'), e);
    if (get().engineSession !== sid) superseded = true;
  } finally {
    if (runtime.inFlight === op) {
      runtime.inFlight = null;
      fullCancelRequested = false;
      endRenderProgress();
      if (!superseded && get().engineSession === sid) {
        if (interrupted) {
          bumpCounter('full.deferred');
          scheduleFull();
        } else if (gen !== runtime.wantedGen && !runtime.decodeTimer && !runtime.holdRenders) {
          void requestPrint(settlePending ? { settle: true } : {});
        }
      }
    }
  }
}

onActivity(() => {
  // Any pointer, key, wheel or scroll activity makes a running full pass step
  // aside; a fresh pass starts after the UI is quiet again.
  const active = runtime.inFlight;
  if (active?.kind === 'full' && !fullCancelRequested) {
    fullCancelRequested = true;
    bumpCounter('full.cancelRequested');
    recordEvent('full.cancel', { reason: 'interaction' });
    void host()
      .cancel(active.session, active.progressId)
      .then((running) => bumpCounter(running ? 'full.canceledByUi' : 'full.cancelMissed'))
      .catch(() => bumpCounter('full.cancelMissed'));
  }
});

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && fullWaitingVisibility) {
      fullWaitingVisibility = false;
      scheduleFull();
    }
  });
}

async function refreshThumb(img = frameImages.print) {
  const s = get();
  if (!s.selection || !img) return;
  const url = await makeThumbFromPrint(img);
  if (url && get().selection === s.selection) {
    thumbs.setPrint(s.selection, url);
    set({ thumbVersion: get().thumbVersion + 1 });
  }
}
