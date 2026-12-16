// view.ts — the viewport, the tool, and the small pieces of chrome state.
//
// `currentFitZoom` is a live module binding: the canvas writes it on every
// resize, the top bar reads it for the zoom pill without a store round-trip.

import { clamp } from '@shared/params';
import { settingsStore } from '../settings';
import { noteViewportChanged } from './scheduler';
import { get, set } from './store';
import type { Module, SessionState, Tool, ViewState } from './types';

export const ZOOM_STEPS = [0.0625, 0.125, 0.25, 0.333, 0.5, 0.667, 1, 2, 3, 4, 8, 16];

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
  if (c.width !== width || c.height !== height) {
    set({ canvasPx: { width, height } });
    noteViewportChanged();
  }
}
export function noteFitZoom(z: number) {
  currentFitZoom = z;
  if (Math.abs(get().fitZoom - z) > 1e-4) set({ fitZoom: z });
}

export function setTool(tool: Tool) {
  set({ tool, straightenLine: tool === 'crop' ? get().straightenLine : false });
}
export function setStraightenLine(on: boolean) {
  set({ tool: 'crop', straightenLine: on });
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

export function setModule(module: Module) {
  set({ module });
  settingsStore.getState().set('module', module);
}

export function setCursorPixel(p: { r: number; g: number; b: number } | null) {
  set({ cursorPixel: p });
}

export function setPages(
  p: Partial<Pick<SessionState, 'exportOpen' | 'settingsOpen' | 'aboutOpen' | 'shortcutsOpen' | 'batchExporting' | 'clipboardGroups'>>,
) {
  set(p);
}
export function setStatus(status: string) {
  set({ status });
}
