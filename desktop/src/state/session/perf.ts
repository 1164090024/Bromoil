// perf.ts — the session's render timing ledger (P0 measurement).
//
// One sample per landed render, split into the host's own stages
// (`timings_ms.engine` / `render` / `transform`) plus the webview round trip,
// so a slow film/paper change can be attributed to film development, print
// or output transform instead of guessed at.

export type RenderKind = 'live' | 'full';

export interface RenderSample {
  kind: RenderKind;
  width: number;
  height: number;
  /** The live preview long edge sent with this render (0 for full). */
  edge: number;
  /** Webview round trip, including host queue and IPC pixel copy. */
  totalMs: number;
  engineMs: number;
  renderMs: number;
  transformMs: number;
  reprinted: boolean;
  negativeWasCached: boolean;
}

export interface RenderPerf {
  renders: number;
  liveRenders: number;
  fullRenders: number;
  cancelled: number;
  cacheHits: number;
  liveTotalMs: number;
  liveMaxMs: number;
  fullTotalMs: number;
  fullMaxMs: number;
  last: RenderSample | null;
}

export const EMPTY_RENDER_PERF: RenderPerf = {
  renders: 0,
  liveRenders: 0,
  fullRenders: 0,
  cancelled: 0,
  cacheHits: 0,
  liveTotalMs: 0,
  liveMaxMs: 0,
  fullTotalMs: 0,
  fullMaxMs: 0,
  last: null,
};

export function addRenderSample(perf: RenderPerf, sample: RenderSample): RenderPerf {
  const live = sample.kind === 'live';
  return {
    ...perf,
    renders: perf.renders + 1,
    liveRenders: perf.liveRenders + (live ? 1 : 0),
    fullRenders: perf.fullRenders + (live ? 0 : 1),
    liveTotalMs: perf.liveTotalMs + (live ? sample.totalMs : 0),
    liveMaxMs: Math.max(perf.liveMaxMs, live ? sample.totalMs : 0),
    fullTotalMs: perf.fullTotalMs + (live ? 0 : sample.totalMs),
    fullMaxMs: Math.max(perf.fullMaxMs, live ? 0 : sample.totalMs),
    last: sample,
  };
}

export function noteCancelledRender(perf: RenderPerf): RenderPerf {
  return { ...perf, cancelled: perf.cancelled + 1 };
}

export function noteCacheHit(perf: RenderPerf): RenderPerf {
  return { ...perf, cacheHits: perf.cacheHits + 1 };
}

export function averageRenderMs(perf: RenderPerf, kind: RenderKind): number {
  const count = kind === 'live' ? perf.liveRenders : perf.fullRenders;
  if (!count) return 0;
  return (kind === 'live' ? perf.liveTotalMs : perf.fullTotalMs) / count;
}

/** The single log line per render: the breakdown used to measure P0/P1. */
export function formatRenderSample(s: RenderSample): string {
  const other = Math.max(0, s.totalMs - s.renderMs - s.transformMs);
  const parts = [
    `${s.kind} ${s.width}x${s.height}`,
    `${Math.round(s.totalMs)} ms`,
    `engine=${Math.round(s.engineMs)}`,
    `host=${Math.round(s.renderMs)}`,
    `transform=${Math.round(s.transformMs)}`,
    `ipc/queue=${Math.round(other)}`,
  ];
  if (s.kind === 'live') parts.push(`edge=${s.edge}`);
  if (s.negativeWasCached) parts.push('cached-negative');
  if (s.reprinted) parts.push('reprint');
  return parts.join(' · ');
}
