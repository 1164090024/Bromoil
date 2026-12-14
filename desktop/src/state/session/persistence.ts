// persistence.ts — the debounced sidecar save.
//
// Every edit marks the sidecar dirty; 500 ms later it is written once. The
// store's geometry cache follows the write, so the filmstrip's masks stay in
// step with what is on disk.

import { encodeSidecar } from '@shared/sidecar';
import { tz } from '../../i18n';
import { platform } from '../../platform';
import { noteError } from './errors';
import { get, set } from './store';

let saveTimer: ReturnType<typeof setTimeout> | null = null;

export function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void flushSave(), 500);
}

export async function flushSave(): Promise<void> {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  } else return;
  const s = get();
  if (!s.selection) return;
  try {
    await platform().sidecarSave(s.selection, encodeSidecar(s.sidecar));
    set({ savedGeometry: { ...get().savedGeometry, [s.selection]: s.sidecar.geometry } });
  } catch (e) {
    noteError(tz('Saving settings', '保存设置'), e);
  }
}
