// persistence.test.ts — the debounced sidecar save: coalesces quick edits,
// serialises writes and never loses a save made while an earlier one is in flight.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  sidecarSave: vi.fn<(image: string, sidecar: unknown) => Promise<string>>(),
  log: vi.fn(),
}));

vi.mock('../../platform', () => ({
  platform: () => ({ sidecarSave: mocks.sidecarSave, log: mocks.log }),
}));
vi.mock('../../i18n', () => ({ tz: (en: string) => en }));

import { newSidecar } from '@shared/sidecar';
import { get, set } from './store';
import { flushSave, scheduleSave } from './persistence';

function edit(mutate: (sc: ReturnType<typeof newSidecar>) => void) {
  const sc = get().sidecar;
  mutate(sc);
  set({ sidecar: { ...sc } });
  scheduleSave();
}

beforeEach(() => {
  vi.useFakeTimers();
  mocks.sidecarSave.mockReset();
  mocks.sidecarSave.mockResolvedValue('');
  mocks.log.mockReset();
  set({
    selection: '/x/a.nef',
    sidecar: newSidecar(),
    savedGeometry: {},
    lastError: null,
    status: '',
  });
});

afterEach(async () => {
  vi.useRealTimers();
});

describe('sidecar persistence', () => {
  it('coalesces a quick run of edits into one write, and waits on flush', async () => {
    edit((sc) => {
      sc.params.filmStock = 'kodak_gold_200';
    });
    await vi.advanceTimersByTimeAsync(200);
    edit((sc) => {
      sc.params.filmStock = 'kodak_portra_400';
    });
    await vi.advanceTimersByTimeAsync(499);
    expect(mocks.sidecarSave).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await flushSave();
    expect(mocks.sidecarSave).toHaveBeenCalledTimes(1);
    expect(mocks.sidecarSave.mock.calls[0]![0]).toBe('/x/a.nef');
    expect((mocks.sidecarSave.mock.calls[0]![1] as { params: { filmStock: string } }).params.filmStock).toBe('kodak_portra_400');
  });

  it('serialises writes: an edit during a slow write is written after it, newest last', async () => {
    let release!: () => void;
    mocks.sidecarSave.mockImplementationOnce(() => new Promise<string>((resolve) => (release = () => resolve(''))));
    edit((sc) => {
      sc.params.filmStock = 'one';
      sc.geometry = { ...sc.geometry, crop: { x: 0, y: 0, width: 0.5, height: 0.5 } };
    });
    await vi.advanceTimersByTimeAsync(500);
    expect(mocks.sidecarSave).toHaveBeenCalledTimes(1);

    edit((sc) => {
      sc.params.filmStock = 'two';
      sc.geometry = { ...sc.geometry, crop: { x: 0, y: 0, width: 0.3, height: 0.3 } };
    });
    edit((sc) => {
      sc.params.filmStock = 'three';
      sc.geometry = { ...sc.geometry, crop: { x: 0, y: 0, width: 0.25, height: 0.25 } };
    });
    const flushed = flushSave();
    expect(mocks.sidecarSave).toHaveBeenCalledTimes(1);
    release();
    await flushed;
    expect(mocks.sidecarSave).toHaveBeenCalledTimes(2);
    const saved = mocks.sidecarSave.mock.calls[1]![1] as { params: { filmStock: string } };
    expect(saved.params.filmStock).toBe('three');
    expect(get().savedGeometry['/x/a.nef']?.crop.width).toBe(0.25);
  });

  it('reports a failed write without looping or blocking the next save', async () => {
    mocks.sidecarSave.mockRejectedValueOnce(new Error('disk full'));
    edit((sc) => {
      sc.params.filmStock = 'one';
    });
    await vi.advanceTimersByTimeAsync(500);
    await flushSave();
    expect(get().lastError).toContain('disk full');
    expect(mocks.log).toHaveBeenCalled();

    edit((sc) => {
      sc.params.filmStock = 'two';
    });
    await vi.advanceTimersByTimeAsync(500);
    await flushSave();
    expect(mocks.sidecarSave).toHaveBeenCalledTimes(2);
  });

  it('does not write when nothing was scheduled', async () => {
    await flushSave();
    expect(mocks.sidecarSave).not.toHaveBeenCalled();
  });
});
