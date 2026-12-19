// scheduler.test.ts — render supersession: a long full render is cancelled on
// the host when an edit or a frame switch supersedes it, and a cancelled
// render is not an error.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  log: vi.fn(),
  setParams: vi.fn(async (_sid: string, _delta: Record<string, unknown>) => ({})),
  render: vi.fn(),
  renderTiles: vi.fn(),
  cancel: vi.fn(async () => true),
  close: vi.fn(async () => undefined),
}));

vi.mock('../../platform', () => ({
  platform: () => ({ log: mocks.log, sidecarSave: async () => '' }),
  baseName: (p: string) => p.split(/[\\/]/).pop() ?? p,
  dirName: (p: string) => p,
}));
vi.mock('../../i18n', () => ({ tz: (en: string) => en }));
vi.mock('../../host/client', () => {
  class HostCallError extends Error {
    code: string;
    constructor(_method: string, code: string, message: string) {
      super(message);
      this.code = code;
    }
  }
  return { HostCallError, host: () => mocks };
});

import { ALL_FEATURES } from '@shared/params';
import { newSidecar } from '@shared/sidecar';
import { frameImages } from '../frames';
import { previewCache, previewCacheKey } from '../previewCache';
import { EMPTY_RENDER_PERF } from './perf';
import { runtime, VIEWPORT_SETTLE_MS } from './runtime';
import {
  adaptivePreviewEdge,
  cancelActiveRender,
  FULL_UI_QUIET_MS,
  livePreviewEdge,
  noteViewportChanged,
  previewFlowSnapshot,
  requestPrint,
  resetPreviewFlow,
} from './scheduler';
import { noteActivity, resetActivity } from './activity';
import { beginGesture, endGesture } from './history';
import { get, set } from './store';

const reply = (tier: 'live' | 'full') => ({
  width: tier === 'full' ? 60 : 4,
  height: tier === 'full' ? 40 : 4,
  data: new Uint8Array(4 * 4 * 4),
  colorSpace: 'sRGB',
  tier,
  reprinted: false,
  negativeWasCached: false,
  ms: 1,
  engineMs: 1,
  renderMs: 1,
  transformMs: 0,
});

function reset() {
  if (runtime.fullTimer) clearTimeout(runtime.fullTimer);
  if (runtime.decodeTimer) clearTimeout(runtime.decodeTimer);
  if (runtime.refineTimer) clearTimeout(runtime.refineTimer);
  runtime.fullTimer = null;
  runtime.decodeTimer = null;
  runtime.refineTimer = null;
  resetPreviewFlow();
  runtime.inFlight = null;
  runtime.wantedGen = 0;
  runtime.sentParams = null;
  runtime.sentPreviewEdge = null;
  runtime.lastRequestAt = 0;
  runtime.editTimes = [];
  runtime.holdRenders = false;
  resetActivity();
  frameImages.print = null;
  frameImages.full = null;
  previewCache.clear();
  mocks.log.mockReset();
  mocks.setParams.mockReset();
  mocks.setParams.mockResolvedValue({});
  mocks.render.mockReset();
  mocks.renderTiles.mockReset();
  mocks.renderTiles.mockImplementation(async (sid: string, opts: { progressId?: string } = {}) => {
    const r = await mocks.render(sid, 'full', opts);
    return { ...r, data: null, tileToken: 't1', tileSize: 1024 };
  });
  mocks.cancel.mockReset();
  mocks.cancel.mockResolvedValue(true);
  mocks.close.mockReset();
  const sc = newSidecar();
  set({
    selection: '/x/a.nef',
    engineSession: 's1',
    sourceSize: { width: 6000, height: 4000 },
    nativeSize: { width: 6000, height: 4000 },
    sidecar: sc,
    gate: ALL_FEATURES,
    batchExporting: false,
    imageVersion: 0,
    badge: 'preview',
    renderProgress: null,
    status: '',
    lastError: null,
    renderPerf: EMPTY_RENDER_PERF,
    canvasPx: { width: 1, height: 1 },
    history: [],
    historyIndex: 0,
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  reset();
});

afterEach(() => {
  endGesture();
  if (runtime.fullTimer) clearTimeout(runtime.fullTimer);
  if (runtime.refineTimer) clearTimeout(runtime.refineTimer);
  runtime.fullTimer = null;
  runtime.refineTimer = null;
  runtime.inFlight = null;
  runtime.editTimes = [];
  vi.useRealTimers();
});

describe('the render scheduler', () => {
  it('cancels a full render in flight when an edit arrives, then lands the live pass', async () => {
    let rejectFull!: (e: unknown) => void;
    mocks.render.mockImplementation(async (_sid: string, tier: string) => {
      if (tier === 'full') {
        return await new Promise((_resolve, reject) => {
          rejectFull = reject;
        });
      }
      return reply('live');
    });

    await requestPrint({ settle: true });
    expect(get().imageVersion).toBe(1);
    // The full pass starts 400 ms after the last edit settled.
    await vi.advanceTimersByTimeAsync(400);
    expect(mocks.render).toHaveBeenCalledTimes(2);
    const fullCall = mocks.render.mock.calls.find((c) => c[1] === 'full')!;
    const fullProgress = (fullCall[2] as { progressId: string }).progressId;
    expect(fullProgress).toContain('full-');

    // A new edit moves what is wanted and cancels the long full pass.
    set({ sidecar: { ...get().sidecar, params: { ...get().sidecar.params, exposureCompensationEV: 1 } } });
    await requestPrint();
    expect(mocks.cancel).toHaveBeenCalledWith('s1', fullProgress);

    // The host answers the cancelled request with a `cancelled` error.
    const { HostCallError } = await import('../../host/client');
    rejectFull(new HostCallError('render', 'cancelled', 'cancelled'));
    for (let i = 0; i < 12; i++) await Promise.resolve();
    expect(mocks.render.mock.calls.filter((c) => c[1] === 'live')).toHaveLength(2);
    expect(get().lastError).toBeNull();
    expect(mocks.log).not.toHaveBeenCalledWith('error', expect.anything());
    expect(get().badge).toBe('preview');
  });

  it('marks a new frame as developed when its first render lands', async () => {
    mocks.render.mockResolvedValue(reply('live'));
    expect(get().sidecar.state).toBe('unprocessed');
    await requestPrint();
    expect(get().sidecar.state).toBe('processed');
  });

  it('shows render progress while a film change renders, then clears it', async () => {
    let resolveRender!: (r: unknown) => void;
    mocks.render.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRender = resolve;
        }),
    );
    const p = requestPrint();
    for (let i = 0; i < 8; i++) await Promise.resolve();
    expect(get().renderProgress?.kind).toBe('live');
    expect(get().renderProgress?.stage).toBe('preparing');
    expect(get().renderProgress?.fraction).toBeNull();
    resolveRender(reply('live'));
    await p;
    expect(get().renderProgress).toBeNull();
  });

  it('a cancelled live render is quiet and leaves the scheduler idle', async () => {
    const { HostCallError } = await import('../../host/client');
    mocks.render.mockRejectedValueOnce(new HostCallError('render', 'cancelled', 'cancelled'));
    await requestPrint();
    expect(get().lastError).toBeNull();
    expect(mocks.log).not.toHaveBeenCalledWith('error', expect.anything());
    expect(runtime.inFlight).toBeNull();
  });

  it('cancelActiveRender sends the progress id of the render in flight', async () => {
    runtime.inFlight = { session: 's1', progressId: 'full-42', kind: 'full' };
    cancelActiveRender('live');
    expect(mocks.cancel).not.toHaveBeenCalled();
    cancelActiveRender('full');
    expect(mocks.cancel).toHaveBeenCalledWith('s1', 'full-42');
    expect(runtime.inFlight?.progressId).toBe('full-42');
  });

  it('caps the preview edge to the fit viewport and snaps to a ladder', () => {
    // 1050 px wide fit window on a 3:2 frame -> 1155 with headroom -> 1440.
    expect(adaptivePreviewEdge(2560, { width: 1050, height: 700 }, { width: 3000, height: 2000 })).toBe(1440);
    // Never above the user's setting.
    expect(adaptivePreviewEdge(1080, { width: 2000, height: 1200 }, { width: 3000, height: 2000 })).toBe(1080);
    // A small crop needs more full-frame preview pixels to stay sharp.
    expect(adaptivePreviewEdge(2560, { width: 1050, height: 700 }, { width: 1500, height: 1000 }, 0.5)).toBe(2560);
    // A portrait frame uses the viewport height as its on-screen long edge.
    expect(adaptivePreviewEdge(2560, { width: 1200, height: 800 }, { width: 2000, height: 3000 })).toBe(1080);
    // Unmeasured canvas / unknown output falls back to the setting.
    expect(adaptivePreviewEdge(2560, { width: 1, height: 1 }, { width: 3000, height: 2000 })).toBe(2560);
    expect(adaptivePreviewEdge(2560, { width: 1200, height: 800 }, null)).toBe(2560);
  });

  it('a delayed discrete edit cancels a slow live pass and restarts with the newest params', async () => {
    let rejectFirst!: (e: unknown) => void;
    mocks.render.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectFirst = reject;
        }),
    );
    const first = requestPrint();
    for (let i = 0; i < 8; i++) await Promise.resolve();
    expect(mocks.render).toHaveBeenCalledTimes(1);
    const firstProgress = (mocks.render.mock.calls[0]![2] as { progressId: string }).progressId;

    await vi.advanceTimersByTimeAsync(120);
    set({ sidecar: { ...get().sidecar, params: { ...get().sidecar.params, filmStock: 'kodak_gold_200' } } });
    await requestPrint();
    expect(mocks.cancel).toHaveBeenCalledWith('s1', firstProgress);

    const { HostCallError } = await import('../../host/client');
    mocks.render.mockResolvedValueOnce({ ...reply('live'), width: 6, height: 4 });
    rejectFirst(new HostCallError('render', 'cancelled', 'cancelled'));
    await first;
    for (let i = 0; i < 12; i++) await Promise.resolve();
    expect(mocks.render.mock.calls.filter((c) => c[1] === 'live')).toHaveLength(2);
    expect(get().imageVersion).toBe(1);
    expect(frameImages.print?.width).toBe(6);
    expect(get().renderPerf.cancelled).toBe(1);
    expect(get().renderPerf.liveRenders).toBe(1);
  });

  it('rapid drag edits leave the live pass to catch up and paint only the newest frame', async () => {
    let resolveFirst!: (r: unknown) => void;
    mocks.render.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
    );
    const first = requestPrint();
    for (let i = 0; i < 8; i++) await Promise.resolve();
    await vi.advanceTimersByTimeAsync(16);
    set({ sidecar: { ...get().sidecar, params: { ...get().sidecar.params, exposureCompensationEV: 0.5 } } });
    await requestPrint();
    expect(mocks.cancel).not.toHaveBeenCalled();

    mocks.render.mockResolvedValueOnce({ ...reply('live'), width: 7, height: 4 });
    resolveFirst(reply('live'));
    await first;
    for (let i = 0; i < 12; i++) await Promise.resolve();
    expect(mocks.render.mock.calls.filter((c) => c[1] === 'live')).toHaveLength(2);
    expect(frameImages.print?.width).toBe(7);
    // The superseded first pass is cached but never painted — no stale flash.
    expect(get().imageVersion).toBe(1);
  });

  it('backs the full pass off while a burst of edits is still settling', async () => {
    mocks.render.mockImplementation(async (_sid: string, tier: string) => reply(tier as 'live' | 'full'));
    await requestPrint({ settle: true });
    await vi.advanceTimersByTimeAsync(50);
    set({ sidecar: { ...get().sidecar, params: { ...get().sidecar.params, filmStock: 'kodak_gold_200' } } });
    await requestPrint({ settle: true });
    await vi.advanceTimersByTimeAsync(50);
    set({ sidecar: { ...get().sidecar, params: { ...get().sidecar.params, filmStock: 'kodak_portra_160' } } });
    await requestPrint({ settle: true });
    expect(mocks.render.mock.calls.filter((c) => c[1] === 'full')).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(400);
    expect(mocks.render.mock.calls.filter((c) => c[1] === 'full')).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(800);
    expect(mocks.render.mock.calls.filter((c) => c[1] === 'full')).toHaveLength(1);
  });

  it('requests a new preview edge once a viewport resize settles', async () => {
    mocks.render.mockImplementation(async (_sid: string, tier: string) => reply(tier as 'live' | 'full'));
    set({
      canvasPx: { width: 1200, height: 800 },
      sourceSize: { width: 3000, height: 2000 },
      nativeSize: { width: 3000, height: 2000 },
    });
    await requestPrint();
    expect(mocks.setParams).toHaveBeenCalledWith('s1', expect.objectContaining({ preview_long_edge: 1440 }));

    set({ canvasPx: { width: 800, height: 600 } });
    noteViewportChanged();
    await vi.advanceTimersByTimeAsync(VIEWPORT_SETTLE_MS);
    for (let i = 0; i < 12; i++) await Promise.resolve();
    expect(mocks.setParams).toHaveBeenCalledWith('s1', expect.objectContaining({ preview_long_edge: 1080 }));
    expect(mocks.render.mock.calls.filter((c) => c[1] === 'live')).toHaveLength(2);
  });

  it('keeps the native render beside the preview until the canvas needs 1:1 detail', async () => {
    mocks.render.mockImplementation(async (_sid: string, tier: string) => reply(tier as 'live' | 'full'));
    await requestPrint({ settle: true });
    expect(frameImages.print?.width).toBe(4);
    await vi.advanceTimersByTimeAsync(400);
    for (let i = 0; i < 8; i++) await Promise.resolve();

    // The full render marks the frame complete, but does not replace the
    // viewport-sized preview on the canvas or force a texture upload at fit.
    expect(get().badge).toBe('full');
    expect(frameImages.print?.width).toBe(4);
    expect(frameImages.full?.width).toBe(60);

    // A new edit invalidates the native image with the preview it replaces.
    set({ sidecar: { ...get().sidecar, params: { ...get().sidecar.params, exposureCompensationEV: 1 } } });
    await requestPrint();
    expect(frameImages.full).toBeNull();
    expect(frameImages.print?.width).toBe(4);
  });

  it('records a render sample with the host timings breakdown', async () => {
    mocks.render.mockResolvedValueOnce({
      ...reply('live'),
      ms: 42,
      engineMs: 30,
      renderMs: 36,
      transformMs: 4,
      negativeWasCached: true,
      reprinted: true,
    });
    await requestPrint();
    const perf = get().renderPerf;
    expect(perf.liveRenders).toBe(1);
    expect(perf.last?.totalMs).toBe(42);
    expect(perf.last?.engineMs).toBe(30);
    expect(perf.last?.negativeWasCached).toBe(true);
    expect(mocks.log).toHaveBeenCalledWith('info', expect.stringContaining('engine=30'));
    const s = get();
    const key = previewCacheKey(s.selection, s.frames, s.sidecar.params, s.sidecar.decode, s.sidecar.masks);
    expect(previewCache.get(key)?.width).toBe(4);
  });

  it('reuses an exact cached preview instead of a redundant host live render', async () => {
    set({ sourceSize: { width: 4, height: 4 }, nativeSize: { width: 4, height: 4 } });
    mocks.render.mockImplementation(async (_sid: string, tier: string) => reply(tier as 'live' | 'full'));
    await requestPrint();
    expect(mocks.render.mock.calls.filter((c) => c[1] === 'live')).toHaveLength(1);

    const original = get().sidecar.params;
    set({ sidecar: { ...get().sidecar, params: { ...original, filmStock: 'kodak_gold_200' } } });
    await requestPrint();
    expect(mocks.render.mock.calls.filter((c) => c[1] === 'live')).toHaveLength(2);

    set({ sidecar: { ...get().sidecar, params: original } });
    await requestPrint();
    // The third click is answered from the preview cache at the same edge.
    expect(mocks.render.mock.calls.filter((c) => c[1] === 'live')).toHaveLength(2);
    expect(get().renderPerf.cacheHits).toBe(1);
    expect(mocks.log).toHaveBeenCalledWith('info', expect.stringContaining('preview cache hit'));
    expect(frameImages.print?.width).toBe(4);
  });

  it('a live render for a new session runs while the old session is being closed', async () => {
    let releaseOld!: () => void;
    mocks.render.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          releaseOld = () => resolve(reply('live'));
        }),
    );
    const first = requestPrint();
    for (let i = 0; i < 6; i++) await Promise.resolve();
    expect(mocks.render).toHaveBeenCalledTimes(1);
    expect(runtime.inFlight?.session).toBe('s1');

    set({ engineSession: 's2' });
    mocks.render.mockResolvedValueOnce({ ...reply('live'), width: 5, height: 5 });
    await requestPrint();
    expect(get().imageVersion).toBe(1);
    expect(frameImages.print?.width).toBe(5);

    // The old request's late resolution must not clear the new one's state or
    // overwrite the frame.
    releaseOld();
    await first;
    for (let i = 0; i < 6; i++) await Promise.resolve();
    expect(get().imageVersion).toBe(1);
    expect(frameImages.print?.width).toBe(5);
  });

  it('a full refine yields to UI activity and resumes after the quiet period', async () => {
    let rejectFull!: (e: unknown) => void;
    mocks.render.mockImplementation((_sid: string, tier: string) => {
      if (tier === 'full') return new Promise((_resolve, reject) => (rejectFull = reject));
      return Promise.resolve(reply('live'));
    });
    await requestPrint({ settle: true });
    await vi.advanceTimersByTimeAsync(400);
    expect(mocks.render.mock.calls.filter((c) => c[1] === 'full')).toHaveLength(1);

    // Any user input cancels the running full pass instead of blocking the UI.
    noteActivity();
    expect(mocks.cancel).toHaveBeenCalledTimes(1);
    const { HostCallError } = await import('../../host/client');
    rejectFull(new HostCallError('render', 'cancelled', 'cancelled'));
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(get().renderProgress).toBeNull();

    // It waits out the full quiet period before trying again.
    await vi.advanceTimersByTimeAsync(FULL_UI_QUIET_MS - 150);
    expect(mocks.render.mock.calls.filter((c) => c[1] === 'full')).toHaveLength(1);
    mocks.render.mockImplementation(async (_sid: string, tier: string) => reply(tier as 'live' | 'full'));
    await vi.advanceTimersByTimeAsync(200);
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(mocks.render.mock.calls.filter((c) => c[1] === 'full')).toHaveLength(2);
  });

  it('draws an interactive edit at the capped edge and settles to the base edge after quiet', async () => {
    mocks.render.mockImplementation(async (_sid: string, tier: string) => reply(tier as 'live' | 'full'));
    set({ canvasPx: { width: 2000, height: 1500 }, sourceSize: { width: 6000, height: 4000 }, nativeSize: { width: 6000, height: 4000 } });
    await requestPrint();
    const edges = () => mocks.setParams.mock.calls.map((c) => (c[1] as { preview_long_edge?: number }).preview_long_edge).filter((v) => typeof v === 'number');
    expect(edges()[0]).toBe(1440);
    expect(mocks.render.mock.calls.filter((c) => c[1] === 'live')).toHaveLength(1);

    // After the gesture/drag quiet window the settle pass restores the full viewport edge.
    await vi.advanceTimersByTimeAsync(90);
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(mocks.render.mock.calls.filter((c) => c[1] === 'live')).toHaveLength(2);
    expect(edges()).toContain(2560);
  });

  it('lowers the live edge on a slow drag and refines at full edge when the gesture ends', async () => {
    vi.useRealTimers();
    mocks.render.mockImplementation(async (_sid: string, tier: string) => {
      await new Promise((r) => setTimeout(r, 45));
      return reply(tier as 'live' | 'full');
    });
    beginGesture('Exposure');
    await requestPrint();
    await requestPrint();
    await requestPrint();
    expect(previewFlowSnapshot().scale).toBeLessThan(1);
    expect(livePreviewEdge()).toBeLessThan(2560);

    // The next drag frame carries the reduced edge to the engine.
    mocks.render.mockImplementation(async (_sid: string, tier: string) => reply(tier as 'live' | 'full'));
    await requestPrint();
    const deltas = mocks.setParams.mock.calls.map((c) => c[1] as { preview_long_edge?: number });
    const reduced = deltas.find((d) => typeof d.preview_long_edge === 'number' && d.preview_long_edge < 2560);
    expect(reduced?.preview_long_edge).toBeDefined();
    expect((reduced!.preview_long_edge as number) % 120).toBe(0);

    // Releasing the slider schedules a refine frame at the full viewport edge.
    endGesture();
    for (let i = 0; i < 40; i++) {
      const all = mocks.setParams.mock.calls.map((c) => c[1] as { preview_long_edge?: number });
      if (all.some((d) => d.preview_long_edge === 2560)) break;
      await new Promise((r) => setTimeout(r, 20));
    }
    const after = mocks.setParams.mock.calls.map((c) => c[1] as { preview_long_edge?: number });
    expect(after.some((d) => d.preview_long_edge === 2560)).toBe(true);
  });
});
