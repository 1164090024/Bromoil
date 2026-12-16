// filmFormat.ts — the film format derived from the frame's aspect.
//
// It is derived state, not an edit: when the aspect changes (a crop, a new
// frame) the format is recomputed and written without an undo step, exactly
// as the Mac writes it before an open.

import { outputSize } from '@shared/geometry';
import { filmFormatMM, type FilmSide } from '@shared/params';
import { settingsStore } from '../settings';
import { scheduleSave } from './persistence';
import { requestPrint } from './scheduler';
import { get, set } from './store';

export function aspectOf(): number {
  const n = get().nativeSize;
  if (!n) return 1.5;
  const g = get().sidecar.geometry;
  if (settingsStore.getState().recalculateEffectsAfterCrop) {
    const o = outputSize(g, n);
    return Math.max(o.width, o.height) / Math.min(o.width, o.height);
  }
  return Math.max(n.width, n.height) / Math.max(1, Math.min(n.width, n.height));
}

function cropScale(): number {
  if (!settingsStore.getState().recalculateEffectsAfterCrop) return 1;
  const c = get().sidecar.geometry.crop;
  return 1 / Math.max(Math.max(c.width, c.height), 1e-3);
}

export function derived(side: FilmSide, mm: number) {
  return filmFormatMM(side, mm, aspectOf(), cropScale());
}

export function recomputeFilmFormat(options: { render?: boolean } = {}) {
  const p = get().sidecar.params;
  const mm = derived(p.filmSide, p.sideLengthMM);
  // Derived, not an edit: no undo step (the Mac writes it before the open).
  if (Math.abs(mm - p.filmFormatMM) > 0.001) {
    set({ sidecar: { ...get().sidecar, params: { ...get().sidecar.params, filmFormatMM: mm } } });
    scheduleSave();
    if (options.render !== false) void requestPrint();
  }
}
