// progress.ts — the visible progress of the engine's live/full render.
//
// The scheduler owns the active progress id; the host engine reports node
// boundaries through `progress` events. Keeping this in the store lets the
// canvas show a focused indicator while a film/paper change is developing,
// without coupling the host transport to any component.

import { runtime } from './runtime';
import { get, set } from './store';

export interface RenderProgress {
  kind: 'live' | 'full';
  /** 0..1 from the engine, or null while the engine is still preparing. */
  fraction: number | null;
  /** Raw host/engine stage name. The UI maps it to a readable label. */
  stage: string;
}

export function beginRenderProgress(kind: 'live' | 'full', stage = 'preparing') {
  set({ renderProgress: { kind, fraction: null, stage } });
}

export function endRenderProgress() {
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
  if (current && current.fraction !== null && fraction !== null && fraction + 1e-9 < current.fraction) return;
  const stage = typeof event.stage === 'string' && event.stage ? event.stage : current?.stage || 'render';
  set({ renderProgress: { kind: active.kind, fraction, stage } });
}
