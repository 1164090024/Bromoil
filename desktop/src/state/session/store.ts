// store.ts — the one session store, and the only place it is created.

import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import { ALL_FEATURES } from '@shared/params';
import { newSidecar } from '@shared/sidecar';
import { EMPTY_CATALOG } from '@shared/stocks';
import { CLIPBOARD_GROUPS } from '@shared/clipboard';
import { settingsStore } from '../settings';
import { EMPTY_RENDER_PERF } from './perf';
import type { SessionState } from './types';

const INITIAL: SessionState = {
  module: settingsStore.getState().module,
  bootStage: 'starting',
  bootDone: false,
  hostState: { phase: 'starting' },
  hello: null,
  gate: ALL_FEATURES,
  unsupported: [],
  catalog: EMPTY_CATALOG,
  folder: null,
  frames: [],
  selection: null,
  picked: [],
  savedGeometry: {},
  marks: {},
  thumbVersion: 0,
  sidecar: newSidecar(),
  engineSession: null,
  nativeSize: null,
  sourceSize: null,
  metadata: null,
  frameKind: null,
  redecoding: false,
  pickingWB: false,
  selectedMask: null,
  straightenLine: false,
  imageVersion: 0,
  badge: null,
  renderProgress: null,
  developing: false,
  status: '',
  lastError: null,
  renderPerf: EMPTY_RENDER_PERF,
  history: [],
  historyIndex: -1,
  tool: 'select',
  fitZoom: 1,
  canvasPx: { width: 1, height: 1 },
  cursorPixel: null,
  view: { fit: true, zoom: 1, cx: 0.5, cy: 0.5 },
  showingOriginal: false,
  comparing: false,
  comparePosition: 0.5,
  clipboard: null,
  clipboardGroups: [...CLIPBOARD_GROUPS],
  exportOpen: false,
  settingsOpen: false,
  aboutOpen: false,
  shortcutsOpen: false,
  batchExporting: false,
};

export const sessionStore = createStore<SessionState>(() => INITIAL);
export const useSession = <T>(sel: (s: SessionState) => T): T => useStore(sessionStore, sel);
export const get = () => sessionStore.getState();
export const set = (p: Partial<SessionState>) => sessionStore.setState(p);

/** For tests and the export run. */
export function _internals() {
  return { get, set };
}
