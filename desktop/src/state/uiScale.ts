// uiScale.ts — the one place that resolves the interface scale.
//
// The setting has an Auto mode; Auto targets a *physical* width, so a 4K panel
// at 100% OS scaling gets a larger multiplier than the same panel at 150%.
// The monitor is read through Tauri when available and through `screen` in the
// browser harness. CSS consumes the result as `--ui-scale`; components that do
// layout maths (the library grid, the rails) subscribe with `useUiScale`.

import { useSyncExternalStore } from 'react';
import { currentMonitor, getCurrentWindow, LogicalSize } from '@tauri-apps/api/window';
import { inTauri } from '../host/transport';
import type { InterfaceScale } from './settings';

/** The physical width the design is calibrated against (a 5K panel = 2×). */
export const BASE_PHYSICAL_WIDTH = 2200;
export const MIN_UI_SCALE = 1.15;
export const MAX_UI_SCALE = 2;

let current = 1;
let auto = 1;
let physicalWidth = 0;
let dpr = 1;
/** The scale the native minimum size was last applied for; 0 forces the first call. */
let minScale = 0;
const listeners = new Set<() => void>();

const clamp = (v: number) => Math.min(MAX_UI_SCALE, Math.max(MIN_UI_SCALE, v));
/** Keep Auto readable: 5% steps avoid 133.333% in the settings label. */
const round = (v: number) => Math.round(clamp(v) * 20) / 20;

export function scaleForPhysicalWidth(width: number, scaleFactor: number): number {
  if (!(width > 0) || !(scaleFactor > 0)) return MIN_UI_SCALE;
  return round(width / (BASE_PHYSICAL_WIDTH * scaleFactor));
}

export function uiScale(): number {
  return current;
}

export function useUiScale(): number {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    uiScale,
    uiScale,
  );
}

function apply(next: number) {
  const changed = current !== next;
  current = next;
  const root = document.documentElement;
  root.style.setProperty('--ui-scale', String(next));
  const effective = window.innerWidth / next;
  root.dataset.density = effective < 1180 ? 'compact' : effective > 1900 ? 'wide' : 'regular';
  if (inTauri() && next !== minScale) {
    // Only a real scale change touches the native minimum: applying it on every
    // setting change moved a maximized/fullscreen window when a tab was clicked.
    minScale = next;
    // The design has a 1100 × 680 minimum; at 2× that minimum is 2200 × 1360.
    // Never ask for more than the screen can show (a 1366 × 768 laptop).
    const maxW = window.screen?.availWidth ?? 1100;
    const maxH = window.screen?.availHeight ?? 680;
    void getCurrentWindow()
      .setMinSize(new LogicalSize(Math.min(1100 * next, maxW), Math.min(680 * next, maxH)))
      .catch(() => {});
  }
  if (changed) for (const cb of listeners) cb();
}

/** A synchronous first paint from `screen`; Tauri's monitor replaces it below. */
export function applySetting(setting: InterfaceScale): number {
  if (setting !== 'auto') {
    apply(setting / 100);
    return current;
  }
  const width = (window.screen?.width ?? window.innerWidth) * (window.devicePixelRatio || 1);
  dpr = window.devicePixelRatio || 1;
  physicalWidth = width;
  auto = scaleForPhysicalWidth(width, dpr);
  apply(auto);
  return auto;
}

async function monitor(): Promise<{ width: number; dpr: number }> {
  if (inTauri()) {
    try {
      const m = await currentMonitor();
      if (m) return { width: m.size.width, dpr: m.scaleFactor };
    } catch {
      /* fall back to the browser's screen */
    }
  }
  const width = (window.screen?.width ?? window.innerWidth) * (window.devicePixelRatio || 1);
  return { width, dpr: window.devicePixelRatio || 1 };
}

/** Resolve Auto from the current monitor and apply it. Manual settings are exact. */
export async function refreshUiScale(setting: InterfaceScale): Promise<number> {
  if (setting !== 'auto') {
    apply(setting / 100);
    return current;
  }
  const m = await monitor();
  physicalWidth = m.width;
  dpr = m.dpr;
  auto = scaleForPhysicalWidth(m.width, m.dpr);
  apply(auto);
  return auto;
}

export function uiScaleInfo(): { scale: number; auto: number; physicalWidth: number; dpr: number } {
  return { scale: current, auto, physicalWidth, dpr };
}

/** Recompute density after a resize without touching the scale. */
export function refreshDensity(): void {
  const effective = window.innerWidth / current;
  document.documentElement.dataset.density = effective < 1180 ? 'compact' : effective > 1900 ? 'wide' : 'regular';
}

/** Watch resizes/monitor moves; Auto may resolve to a different step there. */
export function watchUiScale(getSetting: () => InterfaceScale): void {
  let timer = 0;
  const kick = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      refreshDensity();
      if (getSetting() === 'auto') void refreshUiScale('auto');
    }, 120);
  };
  window.addEventListener('resize', kick);
  if (inTauri()) {
    void getCurrentWindow()
      .onMoved(kick)
      .catch(() => {});
    void getCurrentWindow()
      .onScaleChanged(kick)
      .catch(() => {});
  }
}
