// The store's edit doors, against a stand-in host and platform: what makes an
// undo step and what does not.

import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: string[] = [];
vi.mock('../host/client', () => {
  class HostCallError extends Error {
    code = 'internal';
  }
  const h = {
    setParams: vi.fn(async () => {
      calls.push('set_params');
      return {};
    }),
    render: vi.fn(async (_sid: string, tier: string) => {
      calls.push(`render:${tier}`);
      return {
        width: 4,
        height: 4,
        data: new Uint8Array(64),
        colorSpace: 'sRGB',
        tier,
        reprinted: false,
        negativeWasCached: false,
        ms: 1,
        engineMs: 1,
        renderMs: 1,
        transformMs: 0,
      };
    }),
    cancel: vi.fn(async () => true),
    sceneLayers: vi.fn(async () => ({ stamp: 'm-test', count: 1, plane_bytes: 1 })),
    redecode: vi.fn(async (_sid: string, decode: object) => {
      calls.push('redecode:' + JSON.stringify(decode));
      return { session: 's1', width: 6000, height: 4000, kind: 'raw', metadata: { orientation: 1 }, params: {} };
    }),
  };
  return { HostCallError, host: () => h };
});
vi.mock('../platform', () => ({
  platform: () => ({ log: () => {}, sidecarSave: async () => '', storeRead: async () => null, storeWrite: async () => {}, catalogMarks: async () => ({}), catalogSetMarks: async () => 0 }),
  baseName: (p: string) => p.split(/[\\/]/).pop() ?? p,
  dirName: (p: string) => p,
}));

import { applyLook, beginGesture, endGesture, flagSelection, jumpTo, rateSelection, recomputeFilmFormat, resetPreviewFlow, sessionStore, setDecode, setGeometry, setMasks, setParams, toggleAdjustments, undo, wireParams } from './session';
import { EMPTY_CATALOG, StockCatalog } from '@shared/stocks';
import { previewCache } from './previewCache';
import { EMPTY_RENDER_PERF } from './session/perf';
import { newMask } from '@shared/masks';
import type { HelloResult } from '@shared/protocol';
import { settingsStore } from './settings';
import { newSidecar } from '@shared/sidecar';
import { runtime } from './session/runtime';
import { frameImages } from './frames';

// Undo steps coalesce within 500 ms; each case starts well past the last one.
let clock = 0;
beforeEach(() => {
  clock += 10_000;
  vi.spyOn(performance, 'now').mockReturnValue(clock);
  calls.length = 0;
  previewCache.clear();
  if (runtime.fullTimer) clearTimeout(runtime.fullTimer);
  if (runtime.refineTimer) clearTimeout(runtime.refineTimer);
  if (runtime.decodeTimer) clearTimeout(runtime.decodeTimer);
  runtime.fullTimer = null;
  runtime.refineTimer = null;
  runtime.decodeTimer = null;
  runtime.inFlight = null;
  runtime.wantedGen = 0;
  runtime.sentParams = null;
  runtime.sentPreviewEdge = null;
  runtime.lastRequestAt = 0;
  runtime.editTimes = [];
  runtime.holdRenders = false;
  resetPreviewFlow();
  frameImages.original = null;
  frameImages.print = null;
  frameImages.full = null;
  const opened = newSidecar();
  sessionStore.setState({
    selection: '/x/a.cr2',
    engineSession: 's1',
    nativeSize: { width: 6000, height: 4000 },
    sidecar: opened,
    history: [
      { label: 'Open', params: opened.params, adjustments: opened.adjustments, geometry: opened.geometry, decode: opened.decode, masks: opened.masks },
    ],
    historyIndex: 0,
    marks: {},
    catalog: EMPTY_CATALOG,
    renderPerf: EMPTY_RENDER_PERF,
    renderProgress: null,
    batchExporting: false,
  });
  settingsStore.getState().set('recalculateEffectsAfterCrop', true);
});

describe('the derived film format', () => {
  it('is written without an undo step', () => {
    const before = sessionStore.getState().sidecar.params.filmFormatMM;
    sessionStore.setState({ sidecar: { ...newSidecar(), params: { ...newSidecar().params, filmFormatMM: before + 7 } } });
    recomputeFilmFormat();
    const s = sessionStore.getState();
    expect(s.sidecar.params.filmFormatMM).toBeCloseTo(before, 3);
    expect(s.history).toHaveLength(1);
  });

  it('rides along with the crop that moved it: one undo step, and undo restores both', async () => {
    const mm0 = sessionStore.getState().sidecar.params.filmFormatMM;
    setGeometry((g) => ({ ...g, crop: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 } }));
    const s = sessionStore.getState();
    expect(s.history).toHaveLength(2);
    expect(s.sidecar.params.filmFormatMM).not.toBeCloseTo(mm0, 3);
    undo();
    const u = sessionStore.getState();
    expect(u.sidecar.geometry.crop.width).toBe(1);
    expect(u.sidecar.params.filmFormatMM).toBeCloseTo(mm0, 3);
    await vi.waitFor(() => expect(calls).toContain('render:live'));
  });

  it('a real edit still makes an undo step', () => {
    setParams((p) => ({ ...p, exposureCompensationEV: 1 }));
    expect(sessionStore.getState().history).toHaveLength(2);
  });
});

describe('white balance at decode (R2)', () => {
  const hello = { methods: ['open', 'redecode', 'render'] } as unknown as HelloResult;

  it('a decode edit is one undo step and re-decodes the session, then renders', async () => {
    sessionStore.setState({ hello, frameKind: 'raw' });
    setDecode((d) => ({ ...d, whiteBalance: 'Custom', temperature: 3200, tint: 0 }));
    expect(sessionStore.getState().history).toHaveLength(2);
    await vi.waitFor(() => expect(calls).toContain('redecode:{"white_balance":{"mode":"custom","temperature_k":3200,"tint":0},"half_size":true}'));
    await vi.waitFor(() => expect(calls.indexOf('render:live')).toBeGreaterThan(calls.findIndex((c) => c.startsWith('redecode'))));
    calls.length = 0;
    undo();
    expect(sessionStore.getState().sidecar.decode.whiteBalance).toBe('As Shot');
    await vi.waitFor(() => expect(calls).toContain('redecode:{"white_balance":{"mode":"as_shot"},"half_size":true}'));
  });

  it('a raster frame is not re-decoded', async () => {
    sessionStore.setState({ hello, frameKind: 'tiff', selection: '/x/a.tif' });
    setDecode((d) => ({ ...d, whiteBalance: 'Custom', temperature: 3200 }));
    await vi.waitFor(() => expect(calls).toContain('render:live'));
    expect(calls.some((c) => c.startsWith('redecode'))).toBe(false);
  });
});

describe('the history', () => {
  it('coalesces a gesture into one step, and jumpTo walks both ways', () => {
    beginGesture('Exposure');
    setParams((p) => ({ ...p, exposureCompensationEV: 0.2 }));
    setParams((p) => ({ ...p, exposureCompensationEV: 0.4 }));
    endGesture();
    let s = sessionStore.getState();
    expect(s.history).toHaveLength(2);
    expect(s.history[1]!.label).toBe('Exposure');

    setParams((p) => ({ ...p, filmStock: 'kodak_ektar_100' }));
    s = sessionStore.getState();
    expect(s.history).toHaveLength(3);
    expect(s.historyIndex).toBe(2);

    jumpTo(0);
    expect(sessionStore.getState().sidecar.params.exposureCompensationEV).toBe(0);
    expect(sessionStore.getState().historyIndex).toBe(0);

    jumpTo(2);
    expect(sessionStore.getState().sidecar.params.filmStock).toBe('kodak_ektar_100');
    expect(sessionStore.getState().historyIndex).toBe(2);
  });

  it('a new edit after stepping back drops the future', () => {
    setParams((p) => ({ ...p, exposureCompensationEV: 1 }));
    setParams((p) => ({ ...p, exposureCompensationEV: 2 }));
    jumpTo(1);
    beginGesture('Contrast');
    setParams((p) => ({ ...p, exposureCompensationEV: 3 }));
    endGesture();
    const s = sessionStore.getState();
    expect(s.history).toHaveLength(3);
    expect(s.historyIndex).toBe(2);
  });

  it('undo back to the unfiltered open shows the original instead of rendering the default film', async () => {
    const opened = newSidecar();
    const original = { width: 2048, height: 1365, data: new Uint8Array(4), colorSpace: 'sRGB' };
    frameImages.original = original;
    sessionStore.setState({
      sidecar: opened,
      history: [
        {
          label: 'Open',
          params: opened.params,
          adjustments: opened.adjustments,
          geometry: opened.geometry,
          decode: opened.decode,
          masks: opened.masks,
          unfiltered: true,
        },
      ],
      historyIndex: 0,
    });
    // The placeholder first film is also the default stock: picking it must
    // still leave the original view and render the film.
    setParams((p) => ({ ...p, filmStock: opened.params.filmStock }));
    expect(sessionStore.getState().history).toHaveLength(2);
    expect(sessionStore.getState().history[1]!.unfiltered).toBe(false);
    await vi.waitFor(() => expect(sessionStore.getState().sidecar.state).toBe('processed'));
    undo();
    const s = sessionStore.getState();
    expect(s.historyIndex).toBe(0);
    expect(s.sidecar.state).toBe('unprocessed');
    expect(runtime.holdRenders).toBe(true);
    expect(frameImages.print).toBe(original);
    jumpTo(1);
    expect(sessionStore.getState().sidecar.state).toBe('processed');
    expect(runtime.holdRenders).toBe(false);
  });
});

describe('a saved look', () => {
  it('changes both layers in one history step', () => {
    const before = sessionStore.getState().sidecar.params.filmStock;
    const params = { ...sessionStore.getState().sidecar.params, filmStock: 'kodak_ektar_100' };
    const adjustments = { ...sessionStore.getState().sidecar.adjustments, enabled: true };
    applyLook('Warm light', params, adjustments);
    const s = sessionStore.getState();
    expect(s.history.at(-1)!.label).toBe('Warm light');
    expect(s.historyIndex).toBe(s.history.length - 1);
    expect(s.sidecar.params.filmStock).toBe('kodak_ektar_100');
    undo();
    expect(sessionStore.getState().sidecar.params.filmStock).toBe(before);
  });
});

describe('stars and flags', () => {
  it('apply to the picked set, else the open frame', () => {
    sessionStore.setState({ picked: [] });
    rateSelection(4);
    expect(sessionStore.getState().marks['/x/a.cr2']?.rating).toBe(4);
    flagSelection('pick');
    expect(sessionStore.getState().marks['/x/a.cr2']?.flag).toBe('pick');

    sessionStore.setState({ picked: ['/x/a.cr2', '/x/b.cr2'] });
    rateSelection(2);
    expect(sessionStore.getState().marks['/x/b.cr2']?.rating).toBe(2);
    expect(sessionStore.getState().marks['/x/a.cr2']?.rating).toBe(2);

    rateSelection(0);
    flagSelection('none');
    expect(sessionStore.getState().marks['/x/a.cr2']).toBeUndefined();
  });
});

describe('slide film handling', () => {
  const slideCatalog = new StockCatalog([
    {
      id: 'kodak_ektachrome_100',
      name: 'Kodak Ektachrome 100',
      stage: 'filming',
      use: 'still',
      type: 'positive',
      targetPrint: null,
      hasPreviewLUT: false,
    },
    {
      id: 'kodak_portra_400',
      name: 'Kodak Portra 400',
      stage: 'filming',
      use: 'still',
      type: 'negative',
      targetPrint: 'kodak_supra_endura',
      hasPreviewLUT: false,
    },
  ]);

  it('a slide edit forces scanFilm even when the sidecar said false', () => {
    sessionStore.setState({ catalog: slideCatalog });
    setParams((p) => ({ ...p, filmStock: 'kodak_ektachrome_100', scanFilm: false, digitalIntermediate: true }));
    const s = sessionStore.getState();
    expect(s.sidecar.params.scanFilm).toBe(true);
    expect(s.sidecar.params.digitalIntermediate).toBe(false);
    expect(s.history.at(-1)!.params.scanFilm).toBe(true);
  });

  it('the wire normalises a slide to direct scan even from a stale state', () => {
    sessionStore.setState({ catalog: slideCatalog });
    const stale = { ...sessionStore.getState().sidecar.params, filmStock: 'kodak_ektachrome_100', scanFilm: false };
    expect(wireParams(stale).scan_film).toBe(true);
  });
});

describe('bypassing the grade', () => {
  it('is a named, undoable and saved edit', () => {
    settingsStore.getState().set('recalculateEffectsAfterCrop', false);
    toggleAdjustments();
    let s = sessionStore.getState();
    expect(s.sidecar.adjustments.enabled).toBe(false);
    expect(s.history.at(-1)!.label).toBe('Bypass Adjustments');
    expect(s.history).toHaveLength(2);
    undo();
    s = sessionStore.getState();
    expect(s.sidecar.adjustments.enabled).toBe(true);
  });
});

describe('masks', () => {
  it('a mask edit is a history step, and undo removes it', () => {
    beginGesture('Add a mask');
    setMasks(() => [newMask('linear', 0, 1.5)], 'Add a mask');
    endGesture();
    let s = sessionStore.getState();
    expect(s.sidecar.masks).toHaveLength(1);
    expect(s.history.at(-1)!.masks).toHaveLength(1);
    undo();
    s = sessionStore.getState();
    expect(s.sidecar.masks).toHaveLength(0);
    expect(s.history[s.historyIndex]!.masks).toHaveLength(0);
  });
});
