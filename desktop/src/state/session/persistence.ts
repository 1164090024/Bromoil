// persistence.ts — the debounced sidecar save.
//
// Every edit marks the sidecar dirty; 500 ms later it is written once. Writes
// are serialised and always take the newest snapshot, so a quick edit during a
// slow disk write can neither land out of order nor be lost. `flushSave` waits
// for the queue to empty — a frame switch never leaves the previous frame's
// last edit behind.

import { encodeSidecar } from '@shared/sidecar';
import { tz } from '../../i18n';
import { platform } from '../../platform';
import { noteError } from './errors';
import { get, set } from './store';

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let dirty = false;
let drainPromise: Promise<void> | null = null;

export function scheduleSave() {
  dirty = true;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    void drain();
  }, 500);
}

export async function flushSave(): Promise<void> {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (drainPromise) await drainPromise;
  // An edit made while the last write was in flight sets `dirty` again.
  if (dirty) await drain();
}

function drain(): Promise<void> {
  if (drainPromise) return drainPromise;
  drainPromise = (async () => {
    try {
      while (dirty) {
        dirty = false;
        const s = get();
        const selection = s.selection;
        if (!selection) continue;
        const geometry = s.sidecar.geometry;
        const frame = s.frames.find((f) => f.path === selection);
        const stamp = frame ? { size: frame.size, mtime_ns: frame.mtime_ns } : undefined;
        try {
          await platform().sidecarSave(selection, encodeSidecar(s.sidecar), stamp);
          set({ savedGeometry: { ...get().savedGeometry, [selection]: geometry } });
        } catch (e) {
          noteError(tz('Saving settings', '保存设置'), e);
        }
      }
    } finally {
      drainPromise = null;
    }
  })();
  return drainPromise;
}
