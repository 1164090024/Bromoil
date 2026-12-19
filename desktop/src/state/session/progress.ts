// progress.ts — the visible progress of the engine's live/full render.
//
// The scheduler owns the active progress id; the host engine reports node
// boundaries through `progress` events. Keeping this in the store lets the
// canvas show a focused indicator while a film/paper change is developing,
// without coupling the host transport to any component.
//
// A full refine can emit twenty node-boundary events in a few hundred ms.
// Writing each one into the store re-renders every progress subscriber, so
// updates are coalesced to at most one store commit per PROGRESS_INTERVAL_MS:
// the first event after a quiet gap lands immediately, later ones merge.

import { runtime } from './runtime';
import { get, set } from './store';

export interface RenderProgress {
  kind: 'live' | 'full';
  /** 0..1 from the engine, or null while the engine is still preparing. */
  fraction: number | null;
  /** Raw host/engine stage name. The UI maps it to a readable label. */
  stage: string;
}

/** Minimum gap between two progress store commits. */
export const PROGRESS_INTERVAL_MS = 50;

let pending: RenderProgress | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let lastWriteAt = -Infinity;

function clearFlush() {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  pending = null;
}

function writeProgress(p: RenderProgress) {
  lastWriteAt = performance.now();
  set({ renderProgress: p });
}

function flushPending() {
  flushTimer = null;
  const p = pending;
  pending = null;
  if (!p) return;
  const cur = get().renderProgress;
  if (!cur) return;
  writeProgress(p);
}

export function beginRenderProgress(kind: 'live' | 'full', stage = 'preparing') {
  clearFlush();
  writeProgress({ kind, fraction: null, stage });
}

export function endRenderProgress() {
  clearFlush();
  if (get().renderProgress !== null) set({ renderProgress: null });
}

/** Apply a host `progress` event, ignoring stale/superseded renders. */
export function noteHostProgress(event: {
  session?: unknown;
  progress_id?: unknown;
  fraction?: unknown;
  stage?: unknown;
}) {
  const active = runtime.inFlight;
  if (!active) return;
  if (String(event.session ?? '') !== active.session) return;
  if (String(event.progress_id ?? '') !== active.progressId) return;
  const raw = Number(event.fraction);
  const fraction = Number.isFinite(raw) ? Math.min(1, Math.max(0, raw)) : null;
  const current = get().renderProgress;
  const seen = pending ?? current;
  if (seen && seen.fraction !== null && fraction !== null && fraction + 1e-9 < seen.fraction) return;
  const stage = typeof event.stage === 'string' && event.stage ? event.stage : current?.stage || 'render';
  const next: RenderProgress = { kind: active.kind, fraction, stage };
  if (current && current.kind === next.kind && current.fraction === next.fraction && current.stage === next.stage) return;
  const now = performance.now();
  if (!flushTimer && now - lastWriteAt >= PROGRESS_INTERVAL_MS) {
    writeProgress(next);
    return;
  }
  pending = next;
  if (!flushTimer) {
    const delay = Math.max(1, PROGRESS_INTERVAL_MS - Math.max(0, now - lastWriteAt));
    flushTimer = setTimeout(flushPending, delay);
  }
}
