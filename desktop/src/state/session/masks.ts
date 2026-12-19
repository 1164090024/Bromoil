// masks.ts — local adjustments as engine scene layers.
//
// A mask edit is a history step and a sidecar write like any other, but it
// reaches the engine as rasterised coverage planes, debounced 120 ms. A
// decode or a full-size upgrade replaces the engine session, which loses the
// layers: the host keeps the last set so the desktop can send them again.

import { MAX_MASKS, maskLogGain, planeSize, rasterizeMask, type MaskLayer } from '@shared/masks';
import { jsonEqual } from '@shared/params';
import { host } from '../../host/client';
import { tz } from '../../i18n';
import { frameImages } from '../frames';
import { previewCache, previewCacheKey } from '../previewCache';
import { noteError } from './errors';
import { recordStep, takeLabel } from './history';
import { scheduleSave } from './persistence';
import { requestPrint } from './scheduler';
import { get, set } from './store';

let maskTimer: ReturnType<typeof setTimeout> | null = null;
let maskGen = 0;

export function scheduleMaskSync() {
  if (maskTimer) clearTimeout(maskTimer);
  maskTimer = setTimeout(() => {
    maskTimer = null;
    void syncMasks();
  }, 120);
}

/** Hand the engine this frame's masks (or clear them), then render. */
export async function syncMasks(): Promise<void> {
  const s = get();
  const sid = s.engineSession;
  if (!sid) return;
  const gen = ++maskGen;
  const masks = s.sidecar.masks.filter((m) => m.visible);
  try {
    if (!masks.length) {
      await host().sceneLayers(sid, '', []);
      if (gen !== maskGen) return;
      await host().setParams(sid, { scene_layers: '' });
      void requestPrint();
      return;
    }
    const aspect = s.nativeSize ? s.nativeSize.width / s.nativeSize.height : 1.5;
    const longSide = s.nativeSize ? Math.max(s.nativeSize.width, s.nativeSize.height) : 4000;
    const size = planeSize(longSide, Math.round(longSide / aspect));
    const stamp = `m${Date.now().toString(36)}-${gen}`;
    const layers = masks.map((m) => ({
      width: size.width,
      height: size.height,
      log_gain: maskLogGain(m.stops),
      coverage: m.coverage,
      plane: rasterizeMask(m, size.width, size.height),
    }));
    const r = await host().sceneLayers(sid, stamp, layers);
    if (gen !== maskGen) return;
    const wireStamp = String((r as { stamp?: unknown }).stamp ?? stamp);
    await host().setParams(sid, { scene_layers: wireStamp });
    void requestPrint();
  } catch (e) {
    noteError(tz('Local adjustments', '局部调整'), e);
  }
}

export function setSelectedMask(id: string | null) {
  set({ selectedMask: id });
}

/** A mask edit: one history step, saved, re-sent to the engine and rendered. */
export function setMasks(fn: (masks: MaskLayer[]) => MaskLayer[], label: string) {
  const s = get();
  if (s.batchExporting) return;
  const next = fn(s.sidecar.masks).slice(0, MAX_MASKS);
  if (jsonEqual(next, s.sidecar.masks)) return;
  recordStep(
    'masks',
    takeLabel(label),
    {
      params: s.sidecar.params,
      adjustments: s.sidecar.adjustments,
      geometry: s.sidecar.geometry,
      decode: s.sidecar.decode,
      masks: next,
      unfiltered: s.sidecar.state === 'unprocessed',
    },
  );
  const selectedMask = s.selectedMask && next.some((m) => m.id === s.selectedMask) ? s.selectedMask : null;
  set({ sidecar: { ...s.sidecar, masks: next }, selectedMask, status: tz('Local adjustment', '局部调整') });
  const cached = previewCache.get(previewCacheKey(s.selection, s.frames, s.sidecar.params, s.sidecar.decode, next));
  if (cached && frameImages.print !== cached) {
    frameImages.print = cached;
    frameImages.full = null;
    set({ imageVersion: get().imageVersion + 1, badge: 'preview' });
  }
  scheduleSave();
  scheduleMaskSync();
}

/** Masks are part of the sidecar; a session that just decoded must get them again. */
export async function sendMasksForSession() {
  const s = get();
  if (!s.engineSession || !s.sidecar.masks.length) return;
  await syncMasks();
}
