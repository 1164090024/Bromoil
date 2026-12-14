// scheduler.ts — "sent vs wanted": one render in flight.
//
// Edits made while it runs only move what is wanted, and the loop catches up
// with the newest state when it lands. The original-resolution render starts
// 400 ms after the last edit and is dropped if anything moved meanwhile.

import { delta as paramsDelta, fullDelta, type FilmParams } from '@shared/params';
import { frameImages, makeThumbFromPrint } from '../frames';
import { host } from '../../host/client';
import { tz } from '../../i18n';
import { platform } from '../../platform';
import { settingsStore } from '../settings';
import { thumbs } from '../thumbs';
import { noteError } from './errors';
import { FULL_DELAY_MS, runtime } from './runtime';
import { get, set } from './store';

export function previewEdge() {
  return settingsStore.getState().previewLongEdge;
}

export function wireParams(p: FilmParams) {
  return { ...fullDelta(p, get().gate), preview_long_edge: previewEdge() };
}

export async function requestPrint(): Promise<void> {
  runtime.wantedGen++;
  if (runtime.fullTimer) clearTimeout(runtime.fullTimer);
  if (runtime.inFlight) return;
  const sid = get().engineSession;
  if (!sid) return;
  runtime.inFlight = true;
  try {
    for (;;) {
      const gen = runtime.wantedGen;
      const s = get();
      if (s.engineSession !== sid) return;
      const want = s.sidecar.params;
      const d = runtime.sentParams ? paramsDelta(want, runtime.sentParams, s.gate) : { delta: wireParams(want), layers: new Set(['shoot']) };
      if (Object.keys(d.delta).length) {
        await host().setParams(sid, d.delta);
        runtime.sentParams = want;
      }
      const reprint = d.layers.size === 1 && d.layers.has('print');
      const r = await host().render(sid, 'live', { reprint });
      if (get().engineSession !== sid) return;
      frameImages.print = r;
      set({ imageVersion: get().imageVersion + 1, badge: 'preview', status: '' });
      if (gen === runtime.wantedGen) break;
    }
  } catch (e) {
    noteError(tz('Render', '渲染'), e);
  } finally {
    runtime.inFlight = false;
  }
  scheduleFull();
}

function scheduleFull() {
  if (runtime.fullTimer) clearTimeout(runtime.fullTimer);
  // An export run renders the frame itself, at the file's own resolution.
  if (get().batchExporting) return;
  const gen = runtime.wantedGen;
  runtime.fullTimer = setTimeout(() => void renderFull(gen), FULL_DELAY_MS);
}

async function renderFull(gen: number) {
  const s = get();
  const sid = s.engineSession;
  if (!sid || runtime.inFlight || gen !== runtime.wantedGen) return;
  const native = s.sourceSize ?? s.nativeSize;
  // A frame no larger than the preview edge is already at its own size. The
  // comparison is against the file's size: after a half-size decode
  // `nativeSize` is half of it, and skipping here would keep the session half.
  if (native && Math.max(native.width, native.height) <= previewEdge()) {
    set({ badge: 'full' });
    await refreshThumb();
    return;
  }
  runtime.inFlight = true;
  try {
    const t0 = performance.now();
    const r = await host().render(sid, 'full');
    // Dropped when the generation, selection or session moved (ARCHITECTURE §7.3).
    if (gen !== runtime.wantedGen || get().engineSession !== sid) return;
    frameImages.print = r;
    platform().log('info', `session: full render ${r.width}x${r.height} landed in ${Math.round(performance.now() - t0)} ms`);
    // A half-size session is re-decoded at native size for this render; the
    // layout follows the pixels it now has, so 100% stays one pixel per pixel.
    set({ imageVersion: get().imageVersion + 1, badge: 'full', nativeSize: { width: r.width, height: r.height } });
    await refreshThumb();
  } catch (e) {
    noteError(tz('Full render', '全尺寸渲染'), e);
  } finally {
    runtime.inFlight = false;
    if (gen !== runtime.wantedGen) void requestPrint();
  }
}

async function refreshThumb() {
  const s = get();
  if (!s.selection || !frameImages.print) return;
  const url = await makeThumbFromPrint(frameImages.print);
  if (url && get().selection === s.selection) {
    thumbs.setPrint(s.selection, url);
    set({ thumbVersion: get().thumbVersion + 1 });
  }
}
