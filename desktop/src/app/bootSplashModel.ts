// bootSplashModel.ts — the boot splash's stage scale and copy.
//
// Kept free of React so the mapping (stage -> rail fraction -> readout ->
// label) can be unit-tested without mounting the overlay.

import type { BootStage } from '../state/session';

/** Rail fractions for the four startup stages; monotonic and ending at 1. */
export const BOOT_FRACTION: Record<BootStage, number> = {
  starting: 0,
  catalog: 0.35,
  engine: 0.75,
  ready: 1,
};

export function bootPercent(stage: BootStage): number {
  return Math.round(BOOT_FRACTION[stage] * 100);
}

export function bootReadout(stage: BootStage): string {
  return String(bootPercent(stage)).padStart(3, '0');
}

export function bootStageLabel(stage: BootStage, tz: (en: string, zh: string) => string): string {
  switch (stage) {
    case 'starting':
      return tz('Waking the darkroom…', '正在点亮暗房…');
    case 'catalog':
      return tz('Loading film and paper profiles…', '正在载入胶片与相纸…');
    case 'engine':
      return tz('Starting the render engine…', '正在唤醒渲染引擎…');
    case 'ready':
      return tz('Ready', '就绪');
  }
}
