// boot.ts — the host handshake, and re-opening the frame after a restart.
//
// The host can reach ready before the webview's subscription is live, so the
// snapshot is polled until it leaves `starting`; a first run that works and a
// second that hangs is that race, not the image.

import type { HostState } from '@shared/protocol';
import { BUILTIN_COMPAT, installCompat, resetCompat } from '@shared/compat';
import { featureGate } from '@shared/params';
import { loadCatalog } from '@shared/stocks';
import { host } from '../../host/client';
import { tz } from '../../i18n';
import { noteHostProgress } from './progress';
import { platform } from '../../platform';
import { settingsStore } from '../settings';
import { develop, openPaths } from './library';
import { flushSave } from './persistence';
import { runtime } from './runtime';
import { get, set } from './store';

let lastReadyHello: unknown = null;

function takeHostState(st: HostState) {
  // The host answers but its engine could not start (no Vulkan device): the
  // files still list and thumbnail, nothing develops. Shown as a failure with
  // the host's own words.
  if (st.phase === 'ready' && st.hello.backend?.available === false) {
    set({
      hello: st.hello,
      hostState: { phase: 'failed', reason: st.hello.backend.error || tz('The engine has no GPU device to render on.', '引擎没有可用于渲染的 GPU 设备。'), detail: st.hello.build_info },
    });
    return;
  }
  set({ hostState: st });
  if (st.phase === 'ready') {
    const unsupported = (st.hello.capabilities?.backend?.unsupported_features as string[] | undefined) ?? [];
    set({
      hello: st.hello,
      unsupported,
      gate: featureGate(unsupported, settingsStore.getState().diBlueCompensation),
    });
    installCompat(BUILTIN_COMPAT, {
      gpu: st.hello.backend?.device_name,
      driver: st.hello.backend?.driver,
      api: st.hello.backend?.api,
    });
    // A new host (first start or a restart): re-open the frame from its sidecar.
    if (lastReadyHello !== st.hello) {
      lastReadyHello = st.hello;
      const sel = get().selection;
      if (sel && !get().engineSession) {
        const gen = ++runtime.openGen;
        void develop(sel, gen);
      } else if (sel) {
        set({ engineSession: null });
        runtime.sentParams = null;
        const gen = ++runtime.openGen;
        void develop(sel, gen);
      }
    }
  } else if (st.phase === 'restarting' || st.phase === 'failed') {
    set({ engineSession: null, renderProgress: null, status: st.phase === 'failed' ? st.reason : tz('Restarting the engine…', '正在重启引擎…') });
    resetCompat();
    runtime.sentParams = null;
    runtime.sentDecode = null;
    runtime.sentPreviewEdge = null;
    runtime.lastRequestAt = 0;
    runtime.editTimes = [];
    runtime.inFlight = null;
    runtime.wantedGen++;
    if (runtime.fullTimer) {
      clearTimeout(runtime.fullTimer);
      runtime.fullTimer = null;
    }
    if (runtime.refineTimer) {
      clearTimeout(runtime.refineTimer);
      runtime.refineTimer = null;
    }
  }
}

export async function boot() {
  host().onState(takeHostState);
  // Engine node-boundary progress arrives as host events for the render's
  // `progress_id`; the scheduler starts/clears the visible state.
  host().onEvent((e) => {
    if (e && e.event === 'progress') noteHostProgress(e);
  });
  // The catalogue tells slides from negatives (`positive` -> direct scan);
  // load it before any frame can open so the first wire already knows.
  set({ catalog: await loadCatalog() });
  set({ bootStage: 'catalog' });
  // `listen()` inside onState is asynchronous: the host can reach ready before
  // the subscription is live, and the snapshot taken here can still say
  // starting. Poll until it leaves starting, so a fast engine does not leave
  // the canvas waiting for an event that was already delivered.
  for (let attempt = 0; attempt < 40; ++attempt) {
    const st = await host().state();
    takeHostState(st);
    if (st.phase !== 'starting') break;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  set({ bootStage: 'engine' });
  // A device pinned in Settings survives a restart: apply it once the first
  // host is up (the Rust side does not read the webview's storage).
  const pinned = settingsStore.getState().renderDevice;
  if (pinned !== null && get().hostState.phase === 'ready') void host().restart(pinned);
  platform().onOpenPaths((paths) => void openPaths(paths));
  platform().onDrop((paths) => void openPaths(paths));
  const launch = await platform().takeLaunchPaths();
  // A failed host lets the splash leave immediately so the failure banner is
  // what the user sees; otherwise show "Ready" briefly and reveal the app
  // while launch paths keep opening behind their own progress card.
  if (get().hostState.phase === 'failed') set({ bootDone: true });
  else set({ bootStage: 'ready', bootDone: true });
  if (launch.length) await openPaths(launch);
  window.addEventListener('beforeunload', () => void flushSave());
}
