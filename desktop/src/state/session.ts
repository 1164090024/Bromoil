// session.ts — the one session (the Mac's `Model/Session.swift`, reduced to
// what this port carries): the library, the open frame and its edits, the
// engine session behind it, undo, the clipboard and the view.
//
// Three kinds of edit, three costs (ARCHITECTURE.md §7.1):
//   params      → a `set_params` delta and a render (reprint if print-only)
//   adjustments → Layer 2 in the canvas shader, no host call
//   geometry    → applied when the canvas samples, no host call
//
// Pixels do not live in this store: `frames.ts` holds them, and the store
// carries a version number the canvas watches.

import { createStore } from 'zustand/vanilla';
import { useStore } from 'zustand';
import type { HelloResult, HostState, FileMetadata, Tier } from '@shared/protocol';
import {
  type FeatureGate,
  type FilmParams,
  type FilmSide,
  ALL_FEATURES,
  FILM_FRAME_CUSTOM,
  delta as paramsDelta,
  featureGate,
  filmFormatMM,
  filmFrameNamed,
  fullDelta,
  jsonEqual,
  clamp,
} from '@shared/params';
import { type Adjustments, ADJUSTMENTS_DEFAULT } from '@shared/adjustments';
import { type Geometry, GEOMETRY_DEFAULT, outputSize } from '@shared/geometry';
import { type DecodeSettings, type Sidecar, decodeSidecar, encodeSidecar, newSidecar } from '@shared/sidecar';
import { type FrameMark, type MarkFlag, MARK_DEFAULT, decodeMarks } from '@shared/library';
import { type MaskLayer, MAX_MASKS, maskLogGain, planeSize, rasterizeMask } from '@shared/masks';
import { decodeWire, isRawPath, modeOf } from '@shared/whiteBalance';
import { type ClipboardGroup, type SettingsClip, CLIPBOARD_GROUPS, applyClip, clipChanges } from '@shared/clipboard';
import { EMPTY_CATALOG, type StockCatalog, loadCatalog } from '@shared/stocks';
import { HostCallError, host } from '../host/client';
import { type FileEntry, baseName, dirName, platform } from '../platform';
import { settingsStore } from './settings';
import { frameImages, makeThumbFromPrint } from './frames';
import { thumbs } from './thumbs';
import { tz } from '../i18n';

export type Tool = 'select' | 'hand' | 'crop';

export interface ViewState {
  /** Fit the output to the canvas; when false, `zoom` is native px → device px. */
  fit: boolean;
  zoom: number;
  /** Pan: the output point (0…1) at the canvas centre. */
  cx: number;
  cy: number;
}

export interface EditSnapshot {
  params: FilmParams;
  adjustments: Adjustments;
  geometry: Geometry;
  decode: DecodeSettings;
  masks: MaskLayer[];
}

/** One step of the editing history: the state after the step, with its name. */
export interface HistoryStep extends EditSnapshot {
  label: string;
}

export type Module = 'develop' | 'library';

export interface SessionState {
  /** Which window is on top: the catalog or the darkroom. */
  module: Module;
  // host
  hostState: HostState;
  hello: HelloResult | null;
  gate: FeatureGate;
  unsupported: string[];
  catalog: StockCatalog;
  // library
  folder: string | null;
  frames: FileEntry[];
  selection: string | null;
  picked: string[];
  savedGeometry: Record<string, Geometry>;
  /** Stars and picks, by image path (the Library store, not the sidecar). */
  marks: Record<string, FrameMark>;
  thumbVersion: number;
  // the open frame
  sidecar: Sidecar;
  engineSession: string | null;
  nativeSize: { width: number; height: number } | null;
  /** The file's own pixel size (a half-size decode makes `nativeSize` half of it). */
  sourceSize: { width: number; height: number } | null;
  metadata: FileMetadata | null;
  /** The open frame's kind as the host decoded it (`raw`, `tiff`, …); null until it lands. */
  frameKind: string | null;
  /** A decode-setting change (white balance) is being re-decoded. */
  redecoding: boolean;
  /** The next canvas click picks a white balance instead of moving the view. */
  pickingWB: boolean;
  /** The mask whose handles are on the canvas. */
  selectedMask: string | null;
  imageVersion: number;
  badge: Tier | null;
  developing: boolean;
  status: string;
  lastError: string | null;
  // view
  tool: Tool;
  view: ViewState;
  fitZoom: number;
  /** The canvas in device px (the navigator draws the visible part from it). */
  canvasPx: { width: number; height: number };
  /** The displayed sRGB pixel under the cursor, for the status bar's readout. */
  cursorPixel: { r: number; g: number; b: number } | null;
  showingOriginal: boolean;
  comparing: boolean;
  comparePosition: number;
  // edits
  history: HistoryStep[];
  historyIndex: number;
  clipboard: SettingsClip | null;
  clipboardGroups: ClipboardGroup[];
  // pages
  exportOpen: boolean;
  settingsOpen: boolean;
  aboutOpen: boolean;
  batchExporting: boolean;
}

const INITIAL: SessionState = {
  module: settingsStore.getState().module,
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
  imageVersion: 0,
  badge: null,
  developing: false,
  status: '',
  lastError: null,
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
  batchExporting: false,
};

export const sessionStore = createStore<SessionState>(() => INITIAL);
export const useSession = <T>(sel: (s: SessionState) => T): T => useStore(sessionStore, sel);
const get = () => sessionStore.getState();
const set = (p: Partial<SessionState>) => sessionStore.setState(p);

// ------------------------------------------------------------ the scheduler
//
// "Sent vs wanted" (`RenderScheduler.swift`): one render in flight; edits
// made while it runs only move what is wanted, and the loop catches up with
// the newest state when it lands. The original-resolution render starts
// 400 ms after the last edit and is dropped if anything moved meanwhile.

let sentParams: FilmParams | null = null;
let wantedGen = 0;
let inFlight = false;
let fullTimer: ReturnType<typeof setTimeout> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
// One history step per gesture or quick run of the same edit; `kind` is the
// field that changed, so two different sliders never merge.
let editGroup: { kind: string; label: string; at: number; step: number } | null = null;
let gestureOpen = false;
let pendingLabel: string | null = null;
/** The label the next state change should carry (a control's own caption). */
export function noteEdit(label: string) {
  pendingLabel = label;
}
let openGen = 0;
const FULL_DELAY_MS = 400;

function noteError(op: string, e: unknown) {
  const msg = e instanceof HostCallError ? `${e.message} (${e.code})` : e instanceof Error ? e.message : String(e);
  platform().log('error', `${op}: ${msg}`);
  set({ lastError: `${op}: ${msg}`, status: tz(`${op} failed: ${msg}`, `${op} 失败：${msg}`) });
}

function previewEdge() {
  return settingsStore.getState().previewLongEdge;
}

function wireParams(p: FilmParams) {
  return { ...fullDelta(p, get().gate), preview_long_edge: previewEdge() };
}

/**
 * As Shot keeps the camera's pair in the sidecar too, once a decode reported
 * it (the Mac does the same when the decode lands). Derived: no undo step.
 */
function noteAsShot() {
  const s = get();
  const shot = s.metadata?.as_shot;
  const d = s.sidecar.decode;
  if (!shot || modeOf(d) !== 'As Shot') return;
  if (d.temperature === shot.temperature_k && d.tint === shot.tint) return;
  set({ sidecar: { ...s.sidecar, decode: { ...d, temperature: shot.temperature_k, tint: shot.tint } } });
  scheduleSave();
}

export async function requestPrint(): Promise<void> {
  wantedGen++;
  if (fullTimer) clearTimeout(fullTimer);
  if (inFlight) return;
  const sid = get().engineSession;
  if (!sid) return;
  inFlight = true;
  try {
    for (;;) {
      const gen = wantedGen;
      const s = get();
      if (s.engineSession !== sid) return;
      const want = s.sidecar.params;
      const d = sentParams ? paramsDelta(want, sentParams, s.gate) : { delta: wireParams(want), layers: new Set(['shoot']) };
      if (Object.keys(d.delta).length) {
        await host().setParams(sid, d.delta);
        sentParams = want;
      }
      const reprint = d.layers.size === 1 && d.layers.has('print');
      const r = await host().render(sid, 'live', { reprint });
      if (get().engineSession !== sid) return;
      frameImages.print = r;
      set({ imageVersion: get().imageVersion + 1, badge: 'preview', status: '' });
      if (gen === wantedGen) break;
    }
  } catch (e) {
    noteError(tz('Render', '渲染'), e);
  } finally {
    inFlight = false;
  }
  scheduleFull();
}

function scheduleFull() {
  if (fullTimer) clearTimeout(fullTimer);
  // An export run renders the frame itself, at the file's own resolution.
  if (get().batchExporting) return;
  const gen = wantedGen;
  fullTimer = setTimeout(() => void renderFull(gen), FULL_DELAY_MS);
}

async function renderFull(gen: number) {
  const s = get();
  const sid = s.engineSession;
  if (!sid || inFlight || gen !== wantedGen) return;
  const native = s.sourceSize ?? s.nativeSize;
  // A frame no larger than the preview edge is already at its own size. The
  // comparison is against the file's size: after a half-size decode
  // `nativeSize` is half of it, and skipping here would keep the session half.
  if (native && Math.max(native.width, native.height) <= previewEdge()) {
    set({ badge: 'full' });
    await refreshThumb();
    return;
  }
  inFlight = true;
  try {
    const t0 = performance.now();
    const r = await host().render(sid, 'full');
    // Dropped when the generation, selection or session moved (ARCHITECTURE §7.3).
    if (gen !== wantedGen || get().engineSession !== sid) return;
    frameImages.print = r;
    platform().log('info', `session: full render ${r.width}x${r.height} landed in ${Math.round(performance.now() - t0)} ms`);
    // A half-size session is re-decoded at native size for this render; the
    // layout follows the pixels it now has, so 100% stays one pixel per pixel.
    set({ imageVersion: get().imageVersion + 1, badge: 'full', nativeSize: { width: r.width, height: r.height } });
    await refreshThumb();
  } catch (e) {
    noteError(tz('Full render', '全尺寸渲染'), e);
  } finally {
    inFlight = false;
    if (gen !== wantedGen) void requestPrint();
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

// -------------------------------------------------------------- persistence

function scheduleSave() {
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

function firstChangedKey(a: object, b: object): string {
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (!jsonEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])) return k;
  }
  return '';
}

/** A readable fallback when the control did not name the edit itself. */
function fallbackLabel(key: string): string {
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
function recordStep(kind: string, label: string, next: EditSnapshot) {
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
  gestureOpen = false;
  editGroup = null;
  pendingLabel = null;
}

function takeLabel(fallback: string): string {
  const label = pendingLabel || fallback;
  if (!gestureOpen) pendingLabel = null;
  return label;
}

/** The single door for a Layer 1 edit. */
export function setParams(fn: (p: FilmParams) => FilmParams) {
  const s = get();
  if (s.batchExporting) return;
  const next = fn(s.sidecar.params);
  if (jsonEqual(next, s.sidecar.params)) return;
  const key = firstChangedKey(s.sidecar.params, next) || 'params';
  recordStep(
    'params:' + key,
    takeLabel(fallbackLabel(key)),
    { params: next, adjustments: s.sidecar.adjustments, geometry: s.sidecar.geometry, decode: s.sidecar.decode, masks: s.sidecar.masks },
  );
  set({ sidecar: { ...get().sidecar, params: next, state: get().sidecar.state === 'processed' ? 'stale' : get().sidecar.state } });
  scheduleSave();
  void requestPrint();
}

/** A Layer 2 edit: one draw. */
export function setAdjustments(fn: (a: Adjustments) => Adjustments) {
  const s = get();
  const next = fn(s.sidecar.adjustments);
  if (jsonEqual(next, s.sidecar.adjustments)) return;
  const key = firstChangedKey(s.sidecar.adjustments, next) || 'adjustments';
  recordStep(
    'adjust:' + key,
    takeLabel(fallbackLabel(key)),
    { params: s.sidecar.params, adjustments: next, geometry: s.sidecar.geometry, decode: s.sidecar.decode, masks: s.sidecar.masks },
  );
  set({ sidecar: { ...s.sidecar, adjustments: next } });
  scheduleSave();
}

/** A geometry edit: one draw (and the film format, when a crop re-maps it). */
export function setGeometry(fn: (g: Geometry) => Geometry, opts: { coalesce?: boolean } = {}) {
  const s = get();
  const next = fn(s.sidecar.geometry);
  if (jsonEqual(next, s.sidecar.geometry)) return;
  const key = firstChangedKey(s.sidecar.geometry, next) || 'geometry';
  if (opts.coalesce) gestureOpen = true;
  recordStep(
    'geometry:' + key,
    takeLabel(fallbackLabel(key)),
    { params: s.sidecar.params, adjustments: s.sidecar.adjustments, geometry: next, decode: s.sidecar.decode, masks: s.sidecar.masks },
  );
  if (opts.coalesce) gestureOpen = false;
  set({ sidecar: { ...s.sidecar, geometry: next }, savedGeometry: s.selection ? { ...s.savedGeometry, [s.selection]: next } : s.savedGeometry });
  scheduleSave();
  if (settingsStore.getState().recalculateEffectsAfterCrop) recomputeFilmFormat();
}

/**
 * A decode edit (camera white balance): the host decodes the file again
 * (`redecode`, R2) and the frame re-renders with the same params. Debounced:
 * a decode is the slow part of an open, so a drag decodes once it settles.
 */
export function setDecode(fn: (d: DecodeSettings) => DecodeSettings) {
  const s = get();
  if (s.batchExporting) return;
  const next = fn(s.sidecar.decode);
  if (jsonEqual(next, s.sidecar.decode)) return;
  recordStep(
    'decode',
    takeLabel(tz('White balance', '白平衡')),
    { params: s.sidecar.params, adjustments: s.sidecar.adjustments, geometry: s.sidecar.geometry, decode: next, masks: s.sidecar.masks },
  );
  set({ sidecar: { ...get().sidecar, decode: next, state: get().sidecar.state === 'processed' ? 'stale' : get().sidecar.state } });
  scheduleSave();
  scheduleRedecode();
}

/** Whether this host can re-decode (it lists `redecode` in `hello.methods`). */
export function hostRedecodes(methods: readonly string[] | undefined): boolean {
  return !!methods?.includes('redecode');
}

let decodeTimer: ReturnType<typeof setTimeout> | null = null;
/** The wire decode the engine session was last decoded with. */
let sentDecode: string | null = null;
const REDECODE_DELAY_MS = 350;

function scheduleRedecode() {
  if (decodeTimer) clearTimeout(decodeTimer);
  // Whatever full render was coming would show the old decode.
  if (fullTimer) clearTimeout(fullTimer);
  wantedGen++;
  decodeTimer = setTimeout(() => void redecodeNow(), REDECODE_DELAY_MS);
}

async function redecodeNow() {
  decodeTimer = null;
  const s = get();
  const sid = s.engineSession;
  if (!sid || !s.selection) return;
  const wire = decodeWire(s.sidecar.decode, isRawFrame());
  const key = JSON.stringify(wire);
  if (!wire || key === sentDecode || !hostRedecodes(s.hello?.methods)) {
    void requestPrint();
    return;
  }
  set({ redecoding: true, status: tz('Decoding with the new white balance…', '正在以新的白平衡解码…') });
  try {
    const r = await host().redecode(sid, wire);
    if (get().engineSession !== sid) return;
    sentDecode = key;
    set({
      nativeSize: { width: r.width, height: r.height },
      sourceSize: r.source_width && r.source_height ? { width: r.source_width, height: r.source_height } : { width: r.width, height: r.height },
      metadata: r.metadata ?? get().metadata,
      status: '',
    });
    if (get().sidecar.masks.length) await sendMasksForSession();
    void requestPrint();
  } catch (e) {
    noteError(tz('White balance', '白平衡'), e);
  } finally {
    set({ redecoding: false });
  }
}

function isRawFrame(): boolean {
  const s = get();
  if (s.frameKind) return s.frameKind === 'raw';
  return !!s.selection && isRawPath(s.selection);
}

function restore(e: HistoryStep) {
  const s = get();
  const decodeMoved = !jsonEqual(e.decode, s.sidecar.decode);
  const masksMoved = !jsonEqual(e.masks, s.sidecar.masks);
  set({ sidecar: { ...s.sidecar, params: e.params, adjustments: e.adjustments, geometry: e.geometry, decode: e.decode, masks: e.masks } });
  scheduleSave();
  if (decodeMoved) scheduleRedecode();
  else if (masksMoved) scheduleMaskSync();
  else void requestPrint();
}

/** Go to a step of the history (the panel's rows are these indices). */
export function jumpTo(index: number) {
  const s = get();
  if (s.batchExporting || !s.selection || s.history.length === 0) return;
  const i = Math.max(0, Math.min(s.history.length - 1, index));
  if (i === s.historyIndex) return;
  gestureOpen = false;
  editGroup = null;
  const step = s.history[i]!;
  set({ historyIndex: i, status: tz(`History: ${step.label}`, `历史：${step.label}`) });
  restore(step);
}

export function undo() {
  const s = get();
  jumpTo(s.historyIndex - 1);
}

export function redo() {
  const s = get();
  jumpTo(s.historyIndex + 1);
}

/** Fold the past into the current state: one row, nothing to step back to. */
export function clearHistory() {
  const s = get();
  if (!s.selection) return;
  set({
    history: [
      {
        label: tz('Current', '当前'),
        params: s.sidecar.params,
        adjustments: s.sidecar.adjustments,
        geometry: s.sidecar.geometry,
        decode: s.sidecar.decode,
        masks: s.sidecar.masks,
      },
    ],
    historyIndex: 0,
  });
  editGroup = null;
  gestureOpen = false;
}

/** A preset or another whole-look change: both layers, one step. */
export function applyLook(label: string, params: FilmParams, adjustments: Adjustments) {
  const s = get();
  if (s.batchExporting || !s.selection) return;
  if (jsonEqual(params, s.sidecar.params) && jsonEqual(adjustments, s.sidecar.adjustments)) return;
  recordStep('look', label, { params, adjustments, geometry: s.sidecar.geometry, decode: s.sidecar.decode, masks: s.sidecar.masks });
  set({
    sidecar: { ...s.sidecar, params, adjustments, state: s.sidecar.state === 'processed' ? 'stale' : s.sidecar.state },
    status: tz(`Applied ${label}`, `已应用：${label}`),
  });
  scheduleSave();
  void requestPrint();
}

// ------------------------------------------------------------ film format

function aspectOf(): number {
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

function derived(side: FilmSide, mm: number) {
  return filmFormatMM(side, mm, aspectOf(), cropScale());
}

export function recomputeFilmFormat() {
  const p = get().sidecar.params;
  const mm = derived(p.filmSide, p.sideLengthMM);
  // Derived, not an edit: no undo step (the Mac writes it before the open).
  if (Math.abs(mm - p.filmFormatMM) > 0.001) {
    set({ sidecar: { ...get().sidecar, params: { ...get().sidecar.params, filmFormatMM: mm } } });
    scheduleSave();
    void requestPrint();
  }
}

export function setFilmFrame(id: string) {
  setParams((p) => {
    const f = filmFrameNamed(id);
    const side = id === FILM_FRAME_CUSTOM.id ? p.sideLengthMM : p.filmSide === 'short' ? f.short : f.long;
    return { ...p, filmFrame: f.id, sideLengthMM: side, filmFormatMM: derived(p.filmSide, side) };
  });
}
export function setFilmSide(side: FilmSide) {
  setParams((p) => {
    const mm = p.filmFrame !== FILM_FRAME_CUSTOM.id ? (side === 'short' ? filmFrameNamed(p.filmFrame).short : filmFrameNamed(p.filmFrame).long) : p.sideLengthMM;
    return { ...p, filmSide: side, sideLengthMM: mm, filmFormatMM: derived(side, mm) };
  });
}
export function setSideLengthMM(mm: number) {
  setParams((p) => {
    const v = clamp(mm, 1, 500);
    return { ...p, filmFrame: FILM_FRAME_CUSTOM.id, sideLengthMM: v, filmFormatMM: derived(p.filmSide, v) };
  });
}

// ------------------------------------------------------------------ library

export async function openFolder(dir: string) {
  if (get().batchExporting) return;
  try {
    const files = await platform().listImages(dir);
    await setLibrary(dir, files);
    settingsStore.getState().set('lastFolder', dir);
    if (files[0]) await select(files[0].path);
  } catch (e) {
    noteError(tz('Opening the folder', '打开文件夹'), e);
  }
}

/** One door for dropped, argv and dialog paths (`Session.dropped(files:)`). */
export async function openPaths(paths: string[]) {
  if (get().batchExporting || !paths.length) return;
  try {
    const entries = await platform().expandPaths(paths);
    if (!entries.length) {
      set({ status: tz('Nothing there Bromoil can open.', '没有 Bromoil 能打开的文件。') });
      return;
    }
    // One file is "edit this": its folder comes along around it.
    if (entries.length === 1 && paths.length === 1 && paths[0] === entries[0]!.path) {
      const dir = dirName(entries[0]!.path);
      const all = await platform().listImages(dir).catch(() => entries);
      await setLibrary(dir, all.length ? all : entries);
      await select(entries[0]!.path);
      return;
    }
    const known = new Set(get().frames.map((f) => f.path));
    if (entries.every((e) => known.has(e.path))) {
      await select(entries[0]!.path);
      return;
    }
    const folder = paths.length === 1 ? paths[0]! : dirName(entries[0]!.path);
    await setLibrary(folder, entries);
    await select(entries[0]!.path);
  } catch (e) {
    noteError(tz('Opening', '打开'), e);
  }
}

/** The catalog's "Recent folders" row: newest first, at most eight. */
function rememberFolder(folder: string) {
  const s = settingsStore.getState();
  const next = [folder, ...s.recentFolders.filter((p) => p !== folder)].slice(0, 8);
  if (next.length !== s.recentFolders.length || next[0] !== s.recentFolders[0]) {
    s.set('recentFolders', next);
  }
}

async function setLibrary(folder: string, files: FileEntry[]) {
  rememberFolder(folder);
  await flushSave();
  await closeEngineSession();
  thumbs.reset();
  frameImages.print = null;
  frameImages.original = null;
  set({ folder, frames: files, selection: null, picked: [], savedGeometry: {}, marks: {}, thumbVersion: get().thumbVersion + 1, imageVersion: get().imageVersion + 1, badge: null });
  void platform().setTitle(`Bromoil — ${baseName(folder)}`);
  void platform()
    .storeRead('Library', 'marks.json')
    // A mark the user made while the store read was in flight wins.
    .then((raw) => set({ marks: { ...decodeMarks(raw), ...get().marks } }))
    .catch(() => {});
  // The catalog is authoritative once a folder is in it; the JSON is the
  // fallback for folders that were never added as a root.
  void platform()
    .catalogMarks(files.map((f) => f.path))
    .then((found) => {
      const fromCatalog: Record<string, FrameMark> = {};
      for (const [path, mark] of Object.entries(found)) {
        fromCatalog[path] = { rating: mark.rating, flag: (mark.flag as MarkFlag) ?? 'none' };
      }
      set({ marks: { ...get().marks, ...fromCatalog } });
    })
    .catch(() => {});
  // The thumbnails' crop masks come from each frame's saved geometry.
  void Promise.all(
    files.map(async (f) => {
      const raw = await platform().sidecarLoad(f.path).catch(() => null);
      return raw ? ([f.path, decodeSidecar(raw).geometry] as const) : null;
    }),
  ).then((rows) => {
    const g: Record<string, Geometry> = {};
    for (const r of rows) if (r) g[r[0]] = r[1];
    set({ savedGeometry: { ...g, ...get().savedGeometry } });
  });
}

async function closeEngineSession() {
  const sid = get().engineSession;
  set({ engineSession: null });
  sentParams = null;
  sentDecode = null;
  wantedGen++;
  if (fullTimer) clearTimeout(fullTimer);
  if (decodeTimer) clearTimeout(decodeTimer);
  decodeTimer = null;
  if (sid) await host().close(sid).catch(() => {});
}

/** A plain click: picks exactly this frame and opens it (`Session.click`). */
export function click(path: string, additive = false) {
  const s = get();
  if (s.batchExporting) return;
  if (!additive) {
    set({ picked: [path] });
    void select(path);
    return;
  }
  togglePick(path);
}

export function togglePick(path: string) {
  const s = get();
  if (s.batchExporting) return;
  if (!s.picked.includes(path)) set({ picked: [...s.picked, path] });
  else if (path !== s.selection) set({ picked: s.picked.filter((p) => p !== path) });
}

export function selectAllFrames() {
  const s = get();
  if (s.batchExporting || !s.frames.length) return;
  set({ picked: s.frames.map((f) => f.path) });
  if (!s.selection) void select(s.frames[0]!.path);
}

export function selectRelative(delta: number) {
  const s = get();
  if (s.batchExporting || !s.selection) return;
  const i = s.frames.findIndex((f) => f.path === s.selection);
  const j = clamp(i + delta, 0, s.frames.length - 1);
  if (i >= 0 && j !== i) click(s.frames[j]!.path);
}

/**
 * Put a frame on the canvas. **Not guarded by `batchExporting`**: it is the
 * export run's own door (AGENTS.md trap 34). Everything a person does goes
 * through `click`/`openPaths`, which are.
 */
export async function select(path: string): Promise<void> {
  if (path === get().selection && get().engineSession) return;
  const gen = ++openGen;
  await flushSave();
  await closeEngineSession();
  frameImages.print = null;
  frameImages.original = null;
  const raw = await platform().sidecarLoad(path).catch(() => null);
  if (gen !== openGen) return;
  const sidecar = raw ? decodeSidecar(raw) : newSidecar();
  set({
    selection: path,
    picked: get().picked.includes(path) ? get().picked : [path],
    sidecar,
    nativeSize: null,
    sourceSize: null,
    metadata: null,
    frameKind: null,
    redecoding: false,
    pickingWB: false,
    selectedMask: null,
    badge: null,
    cursorPixel: null,
    history: [
      {
        label: tz('Open', '打开'),
        params: sidecar.params,
        adjustments: sidecar.adjustments,
        geometry: sidecar.geometry,
        decode: sidecar.decode,
        masks: sidecar.masks,
      },
    ],
    historyIndex: 0,
    imageVersion: get().imageVersion + 1,
    view: { fit: true, zoom: 1, cx: 0.5, cy: 0.5 },
    showingOriginal: false,
    status: tz(`Opening ${baseName(path)}…`, `正在打开 ${baseName(path)}…`),
  });
  void loadOriginal(path, gen);
  await develop(path, gen);
}

async function loadOriginal(path: string, gen: number) {
  try {
    const img = await host().thumbnail(path, 2048);
    if (gen !== openGen) return;
    frameImages.original = img;
    set({ imageVersion: get().imageVersion + 1 });
  } catch {
    /* no original to compare against; the print still shows */
  }
}

async function develop(path: string, gen: number) {
  if (get().hostState.phase !== 'ready') {
    set({ status: tz('Waiting for the engine…', '正在等待引擎…') });
    return;
  }
  set({ developing: true });
  try {
    const t0 = performance.now();
    const params = get().sidecar.params;
    const decode = decodeWire(get().sidecar.decode, isRawPath(path));
    let r;
    try {
      r = await host().open(path, wireParams(params), decode);
    } catch (e) {
      // A host without R2 refuses the decode key: open with the camera's own.
      if (!(decode && e instanceof HostCallError && e.code === 'unsupported')) throw e;
      r = await host().open(path, wireParams(params));
    }
    if (gen !== openGen) {
      void host().close(r.session).catch(() => {});
      return;
    }
    sentParams = params;
    sentDecode = JSON.stringify(decode);
    set({
      engineSession: r.session,
      nativeSize: { width: r.width, height: r.height },
      sourceSize: r.source_width && r.source_height ? { width: r.source_width, height: r.source_height } : { width: r.width, height: r.height },
      metadata: r.metadata,
      frameKind: r.kind ?? (isRawPath(path) ? 'raw' : null),
    });
    noteAsShot();
    platform().log(
      'info',
      `session: open path (ms): decode ${r.timings_ms?.decode ?? '?'} · open ${r.timings_ms?.open ?? '?'} · TOTAL ${Math.round(performance.now() - t0)} · core=${get().hello?.capabilities?.backend?.render_core ?? '?'}`,
    );
    recomputeFilmFormat();
    // A new engine session has no layers: hand the frame's masks over first.
    if (get().sidecar.masks.length) await sendMasksForSession();
    // `recomputeFilmFormat` may have queued a render already.
    if (!inFlight) await requestPrint();
    const sc = get().sidecar;
    if (sc.state === 'unprocessed') {
      set({ sidecar: { ...sc, state: 'processed' } });
      scheduleSave();
    }
  } catch (e) {
    noteError(tz(`Opening ${baseName(path)}`, `打开 ${baseName(path)}`), e);
  } finally {
    if (gen === openGen) set({ developing: false });
  }
}

/** Process: auto-exposure and the enlarger's filter pack for this paper. */
export async function solveNow() {
  const s = get();
  if (!s.engineSession || s.developing) return;
  set({ developing: true, status: tz('Solving…', '正在配光…') });
  try {
    await host().solve(s.engineSession, 'both');
    // The pack is the engine's now; the user's shifts return to neutral.
    sentParams = null;
    setParams((p) => ({ ...p, yFilterShift: 0, mFilterShift: 0 }));
    void requestPrint();
    set({ status: tz('Solved.', '配光完成。') });
  } catch (e) {
    noteError(tz('Process', '配光'), e);
  } finally {
    set({ developing: false });
  }
}

export function resetParams() {
  setParams((p) => ({
    ...p,
    exposureCompensationEV: 0,
    autoExposure: true,
    autoExposureMethod: 'balanced',
    printBrightnessStops: 0,
    yFilterShift: 0,
    mFilterShift: 0,
    preflashExposure: 0,
  }));
}
export function resetAdjustments() {
  setAdjustments(() => ({ ...ADJUSTMENTS_DEFAULT }));
}
export function resetCrop() {
  setGeometry(() => GEOMETRY_DEFAULT);
}

// ---------------------------------------------------------------- clipboard

export function copySettings() {
  const s = get();
  if (!s.selection || !s.clipboardGroups.length) return;
  set({
    clipboard: { groups: s.clipboardGroups, settings: s.sidecar, sourceName: baseName(s.selection) },
    status: tz(`Copied ${s.clipboardGroups.length} groups from ${baseName(s.selection)}.`, `已从 ${baseName(s.selection)} 拷贝 ${s.clipboardGroups.length} 组设置。`),
  });
}

async function pasteOffline(clip: SettingsClip, path: string): Promise<boolean> {
  const raw = await platform().sidecarLoad(path).catch(() => null);
  const target = raw ? decodeSidecar(raw) : newSidecar();
  if (!clipChanges(clip, target)) return false;
  const next = applyClip(clip, target);
  await platform().sidecarSave(path, encodeSidecar({ ...next, state: next.state === 'processed' ? 'stale' : next.state }));
  return true;
}

export async function pasteSettings() {
  const s = get();
  const clip = s.clipboard;
  if (!clip || !s.selection || s.batchExporting) return;
  const targets = s.picked.length ? s.picked : [s.selection];
  let written = 0;
  for (const p of targets) if (p !== s.selection && (await pasteOffline(clip, p))) written++;
  if (targets.includes(s.selection) && clipChanges(clip, get().sidecar)) {
    const next = applyClip(clip, get().sidecar);
    setParams(() => next.params);
    const decodeMoved = !jsonEqual(next.decode, get().sidecar.decode);
    set({ sidecar: { ...get().sidecar, decode: next.decode, placementNeedsFit: next.placementNeedsFit } });
    if (decodeMoved) scheduleRedecode();
    written++;
  }
  set({
    status:
      written === 0
        ? tz('Nothing to paste — the frames already have these settings.', '无需粘贴——这些照片已经是这些设置。')
        : tz(`Pasted ${clip.groups.length} groups onto ${written} frames.`, `已将 ${clip.groups.length} 组设置粘贴到 ${written} 张照片。`),
  });
}

export async function syncSettings() {
  const s = get();
  if (s.batchExporting || !s.selection) return;
  const clip = { groups: s.clipboardGroups, settings: s.sidecar, sourceName: baseName(s.selection) };
  let written = 0;
  for (const p of s.picked) if (p !== s.selection && (await pasteOffline(clip, p))) written++;
  set({ status: tz(`Synced to ${written} frames.`, `已同步到 ${written} 张照片。`) });
}

// --------------------------------------------------------------------- view

export const ZOOM_STEPS = [0.0625, 0.125, 0.25, 0.333, 0.5, 0.667, 1, 2, 3, 4, 8, 16];

let markTimer: ReturnType<typeof setTimeout> | null = null;
function saveMarks() {
  if (markTimer) clearTimeout(markTimer);
  markTimer = setTimeout(() => {
    markTimer = null;
    void platform().storeWrite('Library', 'marks.json', get().marks).catch(() => {});
  }, 400);
}

/** The frames a mark applies to: the picked set, else the open one. */
export function markTargets(): string[] {
  const s = get();
  return s.picked.length ? s.picked : s.selection ? [s.selection] : [];
}

export function rateSelection(rating: number) {
  const targets = markTargets();
  if (!targets.length) return;
  const n = Math.max(0, Math.min(5, Math.round(rating)));
  const marks = { ...get().marks };
  for (const p of targets) marks[p] = { ...(marks[p] ?? MARK_DEFAULT), rating: n };
  set({ marks, status: n ? tz(`Rated ${n}`, `评为 ${n} 星`) : tz('Rating cleared', '已清除评级') });
  saveMarks();
  void platform().catalogSetMarks(targets, n, undefined).catch(() => {});
}

export function flagSelection(flag: MarkFlag) {
  const targets = markTargets();
  if (!targets.length) return;
  const marks = { ...get().marks };
  for (const p of targets) {
    const next = { ...(marks[p] ?? MARK_DEFAULT), flag };
    if (next.rating === 0 && next.flag === 'none') delete marks[p];
    else marks[p] = next;
  }
  set({
    marks,
    status: flag === 'pick' ? tz('Picked', '已标记保留') : flag === 'reject' ? tz('Rejected', '已标记排除') : tz('Flag cleared', '已清除旗标'),
  });
  saveMarks();
  void platform().catalogSetMarks(targets, undefined, flag).catch(() => {});
}

let maskTimer: ReturnType<typeof setTimeout> | null = null;
let maskGen = 0;

function scheduleMaskSync() {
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

/** A mask edit: one history step, saved, re-sent to the engine and rendered. */
export function setSelectedMask(id: string | null) {
  set({ selectedMask: id });
}

export function setMasks(fn: (masks: MaskLayer[]) => MaskLayer[], label: string) {
  const s = get();
  if (s.batchExporting) return;
  const next = fn(s.sidecar.masks).slice(0, MAX_MASKS);
  if (jsonEqual(next, s.sidecar.masks)) return;
  recordStep(
    'masks',
    takeLabel(label),
    { params: s.sidecar.params, adjustments: s.sidecar.adjustments, geometry: s.sidecar.geometry, decode: s.sidecar.decode, masks: next },
  );
  const selectedMask = s.selectedMask && next.some((m) => m.id === s.selectedMask) ? s.selectedMask : null;
  set({ sidecar: { ...s.sidecar, masks: next }, selectedMask, status: tz('Local adjustment', '局部调整') });
  scheduleSave();
  scheduleMaskSync();
}

/** Masks are part of the sidecar; a session that just decoded must get them again. */
async function sendMasksForSession() {
  const s = get();
  if (!s.engineSession || !s.sidecar.masks.length) return;
  await syncMasks();
}

export function setPickingWB(on: boolean) {
  set({ pickingWB: on });
}

/** Ask the host for the white balance that makes the point at (x, y) neutral. */
export async function pickWhiteBalanceAt(x: number, y: number) {
  const s = get();
  const sid = s.engineSession;
  if (!sid || !s.selection) return;
  set({ pickingWB: false, status: tz('Picking a white balance…', '正在拾取白平衡…') });
  try {
    const r = await host().wbPick(sid, x, y);
    const d = get().sidecar.decode;
    setDecode(() => ({
      ...d,
      whiteBalance: 'Custom',
      temperature: Math.round(r.temperature_k * 10) / 10,
      tint: Math.round(r.tint * 10) / 10,
    }));
    set({ status: tz(`White balance ${Math.round(r.temperature_k)} K`, `白平衡 ${Math.round(r.temperature_k)} K`) });
  } catch (e) {
    noteError(tz('White balance picker', '白平衡吸管'), e);
    set({ pickingWB: false });
  }
}

export function setModule(module: Module) {
  set({ module });
  settingsStore.getState().set('module', module);
}

export function setCursorPixel(p: { r: number; g: number; b: number } | null) {
  set({ cursorPixel: p });
}

export function setView(v: Partial<ViewState>) {
  set({ view: { ...get().view, ...v } });
}
export function zoomToFit() {
  setView({ fit: true, cx: 0.5, cy: 0.5 });
}
export function zoomTo(zoom: number) {
  setView({ fit: false, zoom });
}
/** `fitZoom` is the zoom the fit currently implies (the canvas knows it). */
export function zoomStep(dir: 1 | -1, fitZoom: number) {
  const cur = get().view.fit ? fitZoom : get().view.zoom;
  const next = dir > 0 ? ZOOM_STEPS.find((z) => z > cur * 1.001) : [...ZOOM_STEPS].reverse().find((z) => z < cur * 0.999);
  if (next) setView({ fit: false, zoom: next });
}
export let currentFitZoom = 1;
export function noteCanvasPx(width: number, height: number) {
  const c = get().canvasPx;
  if (c.width !== width || c.height !== height) set({ canvasPx: { width, height } });
}
export function noteFitZoom(z: number) {
  currentFitZoom = z;
  if (Math.abs(get().fitZoom - z) > 1e-4) set({ fitZoom: z });
}

export function setTool(tool: Tool) {
  set({ tool });
}
export function setOriginal(on: boolean) {
  set({ showingOriginal: on });
}
export function toggleCompare() {
  set({ comparing: !get().comparing });
}
export function setComparePosition(p: number) {
  const v = clamp(p, 0, 1);
  if (v !== get().comparePosition) set({ comparePosition: v });
}

export function setPages(p: Partial<Pick<SessionState, 'exportOpen' | 'settingsOpen' | 'aboutOpen' | 'batchExporting' | 'clipboardGroups'>>) {
  set(p);
}
export function setStatus(status: string) {
  set({ status });
}

// --------------------------------------------------------------------- boot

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
    // A new host (first start or a restart): re-open the frame from its sidecar.
    if (lastReadyHello !== st.hello) {
      lastReadyHello = st.hello;
      const sel = get().selection;
      if (sel && !get().engineSession) {
        const gen = ++openGen;
        void develop(sel, gen);
      } else if (sel) {
        set({ engineSession: null });
        sentParams = null;
        const gen = ++openGen;
        void develop(sel, gen);
      }
    }
  } else if (st.phase === 'restarting' || st.phase === 'failed') {
    set({ engineSession: null, status: st.phase === 'failed' ? st.reason : tz('Restarting the engine…', '正在重启引擎…') });
    sentParams = null;
  }
}

export async function boot() {
  host().onState(takeHostState);
  void loadCatalog().then((catalog) => set({ catalog }));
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
  // A device pinned in Settings survives a restart: apply it once the first
  // host is up (the Rust side does not read the webview's storage).
  const pinned = settingsStore.getState().renderDevice;
  if (pinned !== null && get().hostState.phase === 'ready') void host().restart(pinned);
  platform().onOpenPaths((paths) => void openPaths(paths));
  platform().onDrop((paths) => void openPaths(paths));
  const launch = await platform().takeLaunchPaths();
  if (launch.length) await openPaths(launch);
  window.addEventListener('beforeunload', () => void flushSave());
}

/** For tests and the export run. */
export function _internals() {
  return { get, set };
}
