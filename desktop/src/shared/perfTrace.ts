// perfTrace.ts — lightweight main-thread and render-path instrumentation.
//
// Phase 0 of the smoothness work: record where a render loses time without
// turning every frame into a heavy profiling session. Events stay in a small
// ring, spans are aggregated per name, and a requestAnimationFrame sampler
// tracks gaps plus PerformanceObserver long tasks where the engine supports
// them. The summary is exposed on `window.__spk.perf` and copied into the
// diagnostics report (numbers only; no paths, no pixels).

export interface TraceEvent {
  /** Milliseconds since the trace origin. */
  at: number;
  name: string;
  ms?: number;
  data?: Record<string, number | string | boolean>;
}

export interface SpanSummary {
  count: number;
  totalMs: number;
  maxMs: number;
  lastMs: number;
}

export interface FrameHealth {
  frames: number;
  lastGapMs: number;
  maxGapMs: number;
  over25: number;
  over50: number;
}

export interface LongTaskHealth {
  count: number;
  totalMs: number;
  maxMs: number;
}

export interface PerfSnapshot {
  sinceMs: number;
  frames: FrameHealth;
  longTasks: LongTaskHealth;
  spans: Record<string, SpanSummary>;
  counters: Record<string, number>;
  /** Chromium's JS heap usage when the engine exposes it; null elsewhere. */
  heapMB: number | null;
  events: TraceEvent[];
}

const MAX_EVENTS = 600;
const MAX_GAP_MS = 1000;

let origin = now();
let events: TraceEvent[] = [];
let spans: Record<string, SpanSummary> = {};
let counters: Record<string, number> = {};
let frames: FrameHealth = { frames: 0, lastGapMs: 0, maxGapMs: 0, over25: 0, over50: 0 };
let longTasks: LongTaskHealth = { count: 0, totalMs: 0, maxMs: 0 };
let frameReadyAt = 0;
let monitorStarted = false;
let rafId = 0;
let lastFrameAt = 0;

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

export function recordEvent(name: string, data?: Record<string, number | string | boolean>): void {
  const at = round(now() - origin);
  events.push(data ? { at, name, data } : { at, name });
  if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS);
}

export function bumpCounter(name: string, by = 1): void {
  counters[name] = (counters[name] ?? 0) + by;
}

/** Record a completed timed operation in both the span table and the ring. */
export function recordSpan(name: string, ms: number, data?: Record<string, number | string | boolean>): void {
  if (!Number.isFinite(ms) || ms < 0) return;
  const prev = spans[name];
  spans[name] = {
    count: (prev?.count ?? 0) + 1,
    totalMs: (prev?.totalMs ?? 0) + ms,
    maxMs: Math.max(prev?.maxMs ?? 0, ms),
    lastMs: ms,
  };
  recordEvent(name, data ? { ms: round(ms), ...data } : { ms: round(ms) });
}

/** A frame's pixels are ready; the draw effect measures how soon it starts. */
export function noteFrameReady(at = now()): void {
  frameReadyAt = at;
}

/** Start of the canvas draw effect: records the schedule-to-draw delay once. */
export function noteDrawStart(at = now()): void {
  if (frameReadyAt > 0) {
    recordSpan('paint.delay', at - frameReadyAt);
    frameReadyAt = 0;
  }
}

function heapMB(): number | null {
  const mem = (performance as unknown as { memory?: { usedJSHeapSize?: number } }).memory;
  const used = mem?.usedJSHeapSize;
  return typeof used === 'number' && used > 0 ? Math.round(used / (1024 * 1024)) : null;
}

export function snapshotPerfTrace(): PerfSnapshot {
  return {
    sinceMs: round(now() - origin),
    frames: { ...frames },
    longTasks: { ...longTasks },
    spans: Object.fromEntries(Object.entries(spans).map(([k, v]) => [k, { ...v }])),
    counters: { ...counters },
    heapMB: heapMB(),
    events: events.map((e) => ({ ...e, ...(e.data ? { data: { ...e.data } } : {}) })),
  };
}

export function resetPerfTrace(): void {
  origin = now();
  events = [];
  spans = {};
  counters = {};
  frames = { frames: 0, lastGapMs: 0, maxGapMs: 0, over25: 0, over50: 0 };
  longTasks = { count: 0, totalMs: 0, maxMs: 0 };
  frameReadyAt = 0;
  lastFrameAt = 0;
}

/** Start the frame-gap and long-task observers once. Safe without a DOM. */
export function installPerfMonitor(): void {
  if (monitorStarted || typeof window === 'undefined') return;
  monitorStarted = true;

  if (typeof requestAnimationFrame === 'function') {
    const tick = (ts: number) => {
      rafId = requestAnimationFrame(tick);
      const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
      if (hidden) {
        lastFrameAt = 0;
        return;
      }
      if (lastFrameAt > 0) {
        const gap = ts - lastFrameAt;
        if (gap > 0 && gap < MAX_GAP_MS) {
          frames.frames++;
          frames.lastGapMs = gap;
          frames.maxGapMs = Math.max(frames.maxGapMs, gap);
          if (gap > 25) frames.over25++;
          if (gap > 50) frames.over50++;
        }
      }
      lastFrameAt = ts;
    };
    rafId = requestAnimationFrame(tick);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        lastFrameAt = 0;
      });
    }
  }

  try {
    const PO = (globalThis as { PerformanceObserver?: typeof PerformanceObserver }).PerformanceObserver;
    if (PO && (PO as unknown as { supportedEntryTypes?: string[] }).supportedEntryTypes?.includes('longtask')) {
      const observer = new PO((list) => {
        for (const entry of list.getEntries()) {
          const ms = entry.duration;
          longTasks.count++;
          longTasks.totalMs += ms;
          longTasks.maxMs = Math.max(longTasks.maxMs, ms);
          recordSpan('main.longtask', ms, { entry: String(entry.name || 'longtask') });
        }
      });
      observer.observe({ entryTypes: ['longtask'] });
    }
  } catch {
    // Long-task timing is an observability extra; WebKitGTK does not expose it.
  }
}

export function uninstallPerfMonitorForTests(): void {
  if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
  rafId = 0;
  monitorStarted = false;
  lastFrameAt = 0;
}

/** A compact, path-free summary for the diagnostics report / log line. */
export function formatPerfSummary(snap: PerfSnapshot = snapshotPerfTrace()): string {
  const spans = Object.entries(snap.spans)
    .map(([name, s]) => `${name}:${Math.round(s.lastMs)}/${Math.round(s.maxMs)}ms x${s.count}`)
    .join(' ');
  const counters = Object.entries(snap.counters)
    .map(([name, n]) => `${name}=${n}`)
    .join(' ');
  const frames = `frames=${snap.frames.frames} gapMax=${Math.round(snap.frames.maxGapMs)}ms >25=${snap.frames.over25} >50=${snap.frames.over50}`;
  const long = `longtasks=${snap.longTasks.count} max=${Math.round(snap.longTasks.maxMs)}ms total=${Math.round(snap.longTasks.totalMs)}ms`;
  const heap = snap.heapMB !== null ? `heap=${snap.heapMB}MB` : '';
  return [frames, long, heap, spans ? `spans[${spans}]` : '', counters ? `counters[${counters}]` : ''].filter(Boolean).join('; ');
}

const TRAIL_EVENT = /^(main\.longtask|render\.|full\.|ipc\.|gl\.(?:upload|tiles|output)$|canvas\.output$|paint\.delay$)/;

/** The last few notable events with relative timestamps for long-task attribution. */
export function formatPerfTrail(limit = 12, snap: PerfSnapshot = snapshotPerfTrace()): string {
  return snap.events
    .filter((e) => TRAIL_EVENT.test(e.name))
    .slice(-limit)
    .map((e) => {
      const ms = e.ms !== undefined ? `:${Math.round(e.ms)}ms` : '';
      return `${(e.at / 1000).toFixed(1)}s ${e.name}${ms}`;
    })
    .join(' | ');
}
