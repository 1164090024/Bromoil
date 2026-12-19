// types.ts — the session's data shape.
//
// Actions are plain functions in the domain modules, not methods on the
// store, so the whole state stays one flat interface and every slice shares
// this type instead of composing its own.

import type { HelloResult, HostState, FileMetadata, Tier } from '@shared/protocol';
import type { FeatureGate, FilmParams } from '@shared/params';
import type { Adjustments } from '@shared/adjustments';
import type { Geometry } from '@shared/geometry';
import type { DecodeSettings, Sidecar } from '@shared/sidecar';
import type { FrameMark } from '@shared/library';
import type { MaskLayer } from '@shared/masks';
import type { ClipboardGroup, SettingsClip } from '@shared/clipboard';
import type { StockCatalog } from '@shared/stocks';
import type { FileEntry } from '../../platform';
import type { RenderPerf } from './perf';
import type { RenderProgress } from './progress';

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
  /**
   * A state from before any film/print render: the canvas shows the camera
   * original and no film pass runs. Edits made after a film is chosen clear it.
   */
  unfiltered?: boolean;
}

/** One step of the editing history: the state after the step, with its name. */
export interface HistoryStep extends EditSnapshot {
  label: string;
}

export type Module = 'develop' | 'library';

/** Startup stages surfaced by the boot splash: starting → catalog → engine → ready. */
export type BootStage = 'starting' | 'catalog' | 'engine' | 'ready';

export interface SessionState {
  /** Which window is on top: the catalog or the darkroom. */
  module: Module;
  /** Startup progress for the splash overlay; `bootDone` lets it leave. */
  bootStage: BootStage;
  bootDone: boolean;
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
  /** Crop tool sub-mode: drag a line along a horizon/vertical to level the crop. */
  straightenLine: boolean;
  imageVersion: number;
  badge: Tier | null;
  /** A live/full render's progress while it is in flight; null when idle. */
  renderProgress: RenderProgress | null;
  developing: boolean;
  status: string;
  lastError: string | null;
  /** P0 render timing rollup, shown in Settings ▸ Diagnostics and the log. */
  renderPerf: RenderPerf;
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
  shortcutsOpen: boolean;
  batchExporting: boolean;
}
