// history.ts — the edit ledger: one step per gesture or quick run of the same
// edit, with the label the control gave it.
//
// `kind` is the field that changed, so two different sliders never merge. The
// navigation (undo/redo/jump) lives in edits.ts because restoring a step can
// re-send masks and a decode.

import { jsonEqual } from '@shared/params';
import { tz } from '../../i18n';
import { get, set } from './store';
import type { EditSnapshot } from './types';

let editGroup: { kind: string; label: string; at: number; step: number } | null = null;
let gestureOpen = false;
let pendingLabel: string | null = null;
const gestureEndListeners = new Set<() => void>();

/** Whether a pointer gesture (slider drag, crop handle, mask drag) is open. */
export function isGestureOpen(): boolean {
  return gestureOpen;
}

/** Subscribe to a gesture finishing: the scheduler's release-refine hook. */
export function onGestureEnd(fn: () => void): () => void {
  gestureEndListeners.add(fn);
  return () => gestureEndListeners.delete(fn);
}

function notifyGestureEnd() {
  for (const fn of gestureEndListeners) fn();
}

/** The label the next state change should carry (a control's own caption). */
export function noteEdit(label: string) {
  pendingLabel = label;
}

export function firstChangedKey(a: object, b: object): string {
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (!jsonEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])) return k;
  }
  return '';
}

/** A readable fallback when the control did not name the edit itself. */
export function fallbackLabel(key: string): string {
  if (/^(film|print|scanFilm|digitalIntermediate|noPrintProfile|edr)/i.test(key)) return tz('Film & paper', '胶片与相纸');
  if (/^(printExposure|exposure|autoExposure|enlarger)/i.test(key)) return tz('Exposure', '曝光');
  if (/^(grain|halation|leak|diffusion|lens|scanner|filter)/i.test(key)) return tz('Film effects', '胶片效果');
  if (/^(sceneLatitude|camera|m_filter|y_filter|c_filter|dir_couplers)/i.test(key)) return tz('Scene', '场景');
  return tz('Edit', '调整');
}

/**
 * Append (or extend) the history step for a change that has just been
 * computed. Within one gesture, or the same field within 600ms, the step is
 * replaced so a drag stays one undo step.
 */
export function recordStep(kind: string, label: string, next: EditSnapshot) {
  const s = get();
  const now = performance.now();
  const atEnd = s.historyIndex === s.history.length - 1;
  const join = atEnd && editGroup && editGroup.kind === kind && (gestureOpen || now - editGroup.at < 600);
  if (join && editGroup) {
    const history = s.history.slice();
    history[editGroup.step] = { label, ...next };
    set({ history, historyIndex: editGroup.step });
    editGroup.at = now;
    return;
  }
  const history = s.history.slice(0, s.historyIndex + 1);
  history.push({ label, ...next });
  let index = history.length - 1;
  if (history.length > 80) {
    history.shift();
    index -= 1;
  }
  set({ history, historyIndex: index });
  editGroup = { kind, label, at: now, step: index };
}

/** A change is starting: label it and begin a new step. */
export function beginGesture(label?: string) {
  gestureOpen = true;
  editGroup = null;
  if (label) pendingLabel = label;
}

/** The change ended (pointer up, commit): the next edit starts a new step. */
export function endGesture() {
  const wasOpen = gestureOpen;
  gestureOpen = false;
  editGroup = null;
  pendingLabel = null;
  if (wasOpen) notifyGestureEnd();
}

export function takeLabel(fallback: string): string {
  const label = pendingLabel || fallback;
  if (!gestureOpen) pendingLabel = null;
  return label;
}

/** A jump or a cleared history closes whatever run was open. */
export function resetEditState() {
  gestureOpen = false;
  editGroup = null;
  pendingLabel = null;
}

/** A coalesced run without a pointer behind it (a geometry op). */
export function setGestureOpen(open: boolean) {
  gestureOpen = open;
}
