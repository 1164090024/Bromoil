import { beforeEach, describe, expect, it } from 'vitest';

import {
  bumpCounter,
  formatPerfSummary,
  noteDrawStart,
  noteFrameReady,
  recordEvent,
  recordSpan,
  resetPerfTrace,
  snapshotPerfTrace,
} from './perfTrace';

describe('performance trace', () => {
  beforeEach(() => resetPerfTrace());

  it('aggregates spans and counters and formats a path-free summary', () => {
    recordSpan('gl.upload', 4, { width: 640, height: 480 });
    recordSpan('gl.upload', 11, { width: 640, height: 480 });
    recordEvent('render.stale');
    bumpCounter('render.staleDropped', 2);
    const snap = snapshotPerfTrace();
    expect(snap.spans['gl.upload']).toEqual({ count: 2, totalMs: 15, maxMs: 11, lastMs: 11 });
    expect(snap.counters['render.staleDropped']).toBe(2);
    expect(snap.events.map((e) => e.name)).toContain('render.stale');
    const text = formatPerfSummary(snap);
    expect(text).toContain('gl.upload:11/11ms x2');
    expect(text).toContain('render.staleDropped=2');
  });

  it('records the delay between a frame becoming ready and the draw effect', () => {
    noteFrameReady(100);
    noteDrawStart(104);
    expect(snapshotPerfTrace().spans['paint.delay']?.lastMs).toBe(4);
    // Only one delay is paired per ready frame.
    noteDrawStart(200);
    expect(snapshotPerfTrace().spans['paint.delay']?.count).toBe(1);
  });

  it('keeps a compact trail of render and long-task events for diagnostics', async () => {
    const { formatPerfTrail } = await import('./perfTrace');
    recordSpan('canvas.draw', 3);
    recordSpan('render.live', 120, { edge: 1440 });
    recordSpan('main.longtask', 55, { entry: 'self' });
    const trail = formatPerfTrail(8);
    expect(trail).toContain('render.live');
    expect(trail).toContain('main.longtask');
    expect(trail).not.toContain('canvas.draw');
  });
});
