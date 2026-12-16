// perf.test.ts — the render timing ledger: averages, max, cancellation count
// and the one-line breakdown that attributes time to engine / host / transform / IPC.

import { describe, expect, it } from 'vitest';
import { EMPTY_RENDER_PERF, addRenderSample, averageRenderMs, formatRenderSample, noteCacheHit, noteCancelledRender } from './perf';

const live = {
  kind: 'live' as const,
  width: 1440,
  height: 960,
  edge: 1440,
  totalMs: 220,
  engineMs: 150,
  renderMs: 190,
  transformMs: 20,
  reprinted: false,
  negativeWasCached: false,
};
const full = {
  kind: 'full' as const,
  width: 6000,
  height: 4000,
  edge: 0,
  totalMs: 1800,
  engineMs: 1400,
  renderMs: 1600,
  transformMs: 160,
  reprinted: false,
  negativeWasCached: false,
};

describe('render performance ledger', () => {
  it('keeps separate live/full averages, maxima and the last sample', () => {
    let p = addRenderSample(EMPTY_RENDER_PERF, live);
    p = addRenderSample(p, { ...live, totalMs: 320 });
    p = addRenderSample(p, full);
    p = noteCancelledRender(noteCacheHit(p));
    expect(p.cacheHits).toBe(1);
    expect(p.renders).toBe(3);
    expect(p.cancelled).toBe(1);
    expect(p.liveRenders).toBe(2);
    expect(p.fullRenders).toBe(1);
    expect(p.cancelled).toBe(1);
    expect(averageRenderMs(p, 'live')).toBe(270);
    expect(averageRenderMs(p, 'full')).toBe(1800);
    expect(p.liveMaxMs).toBe(320);
    expect(p.fullMaxMs).toBe(1800);
    expect(p.last).toEqual(full);
  });

  it('formats the breakdown with edge, cache and IPC overhead', () => {
    const s = formatRenderSample({ ...live, negativeWasCached: true, reprinted: true });
    expect(s).toContain('live 1440x960');
    expect(s).toContain('engine=150');
    expect(s).toContain('host=190');
    expect(s).toContain('transform=20');
    expect(s).toContain('ipc/queue=10');
    expect(s).toContain('edge=1440');
    expect(s).toContain('cached-negative');
    expect(s).toContain('reprint');
  });
});
