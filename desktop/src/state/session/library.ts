// library.ts — the folder, the filmstrip and the open frame.
//
// One door for dropped, argv and dialog paths; one door for putting a frame on
// the canvas. `select` is deliberately not guarded by `batchExporting`: it is
// the export run's own door (AGENTS.md trap 34), while everything a person does
// goes through `click` / `openPaths`.

import { type Geometry } from '@shared/geometry';
import { decodeMarks, type FrameMark, type MarkFlag } from '@shared/library';
import { clamp, normalizePositiveFilm } from '@shared/params';
import { decodeSidecar, newSidecar } from '@shared/sidecar';
import { decodeWire, isRawPath, modeOf } from '@shared/whiteBalance';
import { frameImages } from '../frames';
import { previewCache, previewCacheKey } from '../previewCache';
import { HostCallError, host } from '../../host/client';
import { tz } from '../../i18n';
import { baseName, dirName, platform, type FileEntry } from '../../platform';
import { settingsStore } from '../settings';
import { thumbs } from '../thumbs';
import { noteError } from './errors';
import { recomputeFilmFormat } from './filmFormat';
import { sendMasksForSession } from './masks';
import { flushSave, scheduleSave } from './persistence';
import { runtime } from './runtime';
import { cancelActiveRender, previewEdge, requestPrint, setRenderHold, wireParams } from './scheduler';
import { beginRenderProgress, endRenderProgress } from './progress';
import { get, set } from './store';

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
  thumbs.setStamps(files);
  previewCache.clear();
  frameImages.print = null;
  frameImages.full = null;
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
  // The thumbnails' crop masks come from each frame's saved geometry. One
  // local-only Rust call reads the sidecars in a batch; no remote filename
  // recovery and no per-frame IPC round trip.
  void platform()
    .sidecarLoadMany(files.map((f) => f.path))
    .then((found) => {
      if (!found) return;
      const g: Record<string, Geometry> = {};
      for (const [path, raw] of Object.entries(found)) g[path] = decodeSidecar(raw).geometry;
      set({ savedGeometry: { ...g, ...get().savedGeometry } });
    })
    .catch(() => {});
}

async function closeEngineSession() {
  const sid = get().engineSession;
  set({ engineSession: null });
  runtime.sentParams = null;
  runtime.sentDecode = null;
  runtime.sentPreviewEdge = null;
  runtime.lastRequestAt = 0;
  runtime.editTimes = [];
  runtime.wantedGen++;
  cancelActiveRender();
  if (runtime.fullTimer) {
    clearTimeout(runtime.fullTimer);
    runtime.fullTimer = null;
  }
  if (runtime.decodeTimer) clearTimeout(runtime.decodeTimer);
  runtime.decodeTimer = null;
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
  const gen = ++runtime.openGen;
  set({ status: tz(`Opening ${baseName(path)}…`, `正在打开 ${baseName(path)}…`) });
  await flushSave();
  const raw = await platform().sidecarLoad(path).catch(() => null);
  if (gen !== runtime.openGen) return;
  const loaded = raw ? decodeSidecar(raw) : newSidecar();
  // Repair an older sidecar that stored a slide with `scanFilm: false`.
  const params = normalizePositiveFilm(loaded.params, get().catalog.isPositive(loaded.params.filmStock));
  const sidecar = params === loaded.params ? loaded : { ...loaded, params };
  const unfiltered = sidecar.state === 'unprocessed';
  frameImages.print = null;
  frameImages.full = null;
  frameImages.original = null;
  const openShot = {
    params: sidecar.params,
    adjustments: sidecar.adjustments,
    geometry: sidecar.geometry,
    decode: sidecar.decode,
    masks: sidecar.masks,
  };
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
    // A saved, developed frame still offers the camera original as the first
    // history step, so undo can always take the film look back off.
    history: unfiltered
      ? [{ label: tz('Open', '打开'), ...openShot, unfiltered: true }]
      : [
          { label: tz('Original', '原图'), ...openShot, unfiltered: true },
          { label: tz('Open', '打开'), ...openShot, unfiltered: false },
        ],
    historyIndex: unfiltered ? 0 : 1,
    imageVersion: get().imageVersion + 1,
    view: { fit: true, zoom: 1, cx: 0.5, cy: 0.5 },
    showingOriginal: false,
    status: tz(`Opening ${baseName(path)}…`, `正在打开 ${baseName(path)}…`),
  });
  if (!unfiltered) {
    const cached = previewCache.get(previewCacheKey(path, get().frames, sidecar.params, sidecar.decode, sidecar.masks));
    if (cached) {
      frameImages.print = cached;
      set({ imageVersion: get().imageVersion + 1, badge: 'preview' });
    }
  }
  if (params !== loaded.params) scheduleSave();
  // An unfiltered open stays on the camera original; only a film edit may
  // release the render hold (and undo back to the original re-applies it).
  setRenderHold(unfiltered);
  beginRenderProgress('live', 'opening');
  const original = loadOriginal(path, gen, unfiltered);
  await closeEngineSession();
  // A newer click while the old engine session closed supersedes this open.
  if (gen !== runtime.openGen) return;
  // The host open and original preview load together: on the host they
  // single-flight the same source read, and neither waits on the other's
  // decode/thumbnail work.
  await Promise.all([original, develop(path, gen)]);
}

async function loadOriginal(path: string, gen: number, asPrint = false) {
  try {
    const img = await host().thumbnail(path, 2048, { cacheSource: true });
    if (gen !== runtime.openGen) return;
    frameImages.original = img;
    const s = get();
    if (asPrint && !frameImages.print && s.sidecar.state === 'unprocessed' && s.history.length <= 1)
      frameImages.print = img;
    set({ imageVersion: get().imageVersion + 1 });
  } catch {
    /* no original to compare against; the print still shows */
  }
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

export async function develop(path: string, gen: number) {
  if (get().hostState.phase !== 'ready') {
    set({ status: tz('Waiting for the engine…', '正在等待引擎…') });
    return;
  }
  set({ developing: true });
  beginRenderProgress('live', 'opening');
  let opened = false;
  let unfiltered = get().sidecar.state === 'unprocessed';
  try {
    const t0 = performance.now();
    const params = get().sidecar.params;
    const decode = decodeWire(get().sidecar.decode, isRawPath(path));
    const edge = previewEdge();
    let r;
    try {
      r = await host().open(path, wireParams(params), decode);
    } catch (e) {
      // A host without R2 refuses the decode key: open with the camera's own.
      if (!(decode && e instanceof HostCallError && e.code === 'unsupported')) throw e;
      r = await host().open(path, wireParams(params));
    }
    if (gen !== runtime.openGen) {
      void host().close(r.session).catch(() => {});
      return;
    }
    runtime.sentParams = params;
    runtime.sentPreviewEdge = edge;
    runtime.sentDecode = JSON.stringify(decode);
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
    // A new photograph opens the camera's own image: no film filter is applied
    // until the user chooses one (or has saved edits in its sidecar). This
    // keeps entering Develop instant and leaves the original on the canvas.
    unfiltered = get().sidecar.state === 'unprocessed';
    const editedWhileOpening = get().history.length > 1;
    recomputeFilmFormat({ render: !unfiltered || editedWhileOpening });
    // A new engine session has no layers: hand the frame's masks over first.
    if (get().sidecar.masks.length) await sendMasksForSession();
    // `recomputeFilmFormat` may have queued a render already. A render left
    // over from the previous session is being cancelled and must not block us.
    if ((!unfiltered || editedWhileOpening) &&
        (!runtime.inFlight || runtime.inFlight.session !== get().engineSession)) {
      void requestPrint();
    }
    if (unfiltered && !editedWhileOpening) set({ status: '' });
    opened = true;
  } catch (e) {
    noteError(tz(`Opening ${baseName(path)}`, `打开 ${baseName(path)}`), e);
  } finally {
    if (gen === runtime.openGen) {
      set({ developing: false });
      const active = runtime.inFlight;
      if (!active || active.session !== get().engineSession) endRenderProgress();
      if (!opened) endRenderProgress();
    }
  }
}
