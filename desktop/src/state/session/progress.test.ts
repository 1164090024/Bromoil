import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { get, set } from './store';
import { runtime } from './runtime';
import { beginRenderProgress, endRenderProgress, noteHostProgress, PROGRESS_INTERVAL_MS } from './progress';

describe('render progress', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
  });
  afterEach(() => {
    runtime.inFlight = null;
    vi.useRealTimers();
  });

  it('coalesces host progress events, stays monotonic and clears', () => {
    runtime.inFlight = { session: 's1', progressId: 'live-1', kind: 'live' };
    set({ renderProgress: null });

    beginRenderProgress('live');
    expect(get().renderProgress).toEqual({ kind: 'live', fraction: null, stage: 'preparing' });

    // The first event lands in a trailing window; a burst of node events in
    // the same window only commits the newest stage/fraction.
    noteHostProgress({ session: 's1', progress_id: 'live-1', fraction: 0.25, stage: 'filming.develop.grain' });
    noteHostProgress({ session: 's1', progress_id: 'live-1', fraction: 0.4, stage: 'filming.expose' });
    expect(get().renderProgress).toEqual({ kind: 'live', fraction: null, stage: 'preparing' });
    vi.advanceTimersByTime(PROGRESS_INTERVAL_MS);
    expect(get().renderProgress).toEqual({ kind: 'live', fraction: 0.4, stage: 'filming.expose' });

    // A stale lower fraction from a coalesced pass is ignored.
    noteHostProgress({ session: 's1', progress_id: 'live-1', fraction: 0.1, stage: 'filming.expose.halation' });
    vi.advanceTimersByTime(PROGRESS_INTERVAL_MS);
    expect(get().renderProgress?.fraction).toBe(0.4);

    // A superseded progress id is ignored.
    noteHostProgress({ session: 's1', progress_id: 'live-old', fraction: 0.9, stage: 'transform' });
    vi.advanceTimersByTime(PROGRESS_INTERVAL_MS);
    expect(get().renderProgress?.fraction).toBe(0.4);

    noteHostProgress({ session: 's1', progress_id: 'live-1', fraction: 0.9, stage: 'transform' });
    vi.advanceTimersByTime(PROGRESS_INTERVAL_MS);
    expect(get().renderProgress?.stage).toBe('transform');
    expect(get().renderProgress?.fraction).toBe(0.9);

    endRenderProgress();
    expect(get().renderProgress).toBeNull();
    runtime.inFlight = null;
  });

  it('marks a full render as full and ignores events while no render is active', () => {
    runtime.inFlight = { session: 's1', progressId: 'full-2', kind: 'full' };
    beginRenderProgress('full');
    expect(get().renderProgress?.kind).toBe('full');
    noteHostProgress({ session: 's1', progress_id: 'full-2', fraction: 0.5 });
    vi.advanceTimersByTime(PROGRESS_INTERVAL_MS);
    expect(get().renderProgress).toEqual({ kind: 'full', fraction: 0.5, stage: 'preparing' });
    endRenderProgress();
    runtime.inFlight = null;
    noteHostProgress({ session: 's1', progress_id: 'full-2', fraction: 0.8, stage: 'transform' });
    vi.advanceTimersByTime(PROGRESS_INTERVAL_MS);
    expect(get().renderProgress).toBeNull();
  });
});
