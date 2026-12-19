import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ tile: vi.fn() }));

vi.mock('../host/client', () => {
  class HostCallError extends Error {
    code: string;
    constructor(_method: string, code: string, message: string) {
      super(message);
      this.code = code;
    }
  }
  return { HostCallError, host: () => mocks };
});

import type { FullFrameTiles } from './frames';
import { activateTiles, releaseTiles, requestTile, resetTileCacheForTests, subscribeTiles, tileAt } from './fullTiles';

const source = (token = 't1'): FullFrameTiles => ({
  session: 's1',
  token,
  width: 2048,
  height: 1024,
  tileSize: 1024,
  colorSpace: 'sRGB',
});

const image = (x: number, y: number) => ({
  x,
  y,
  width: 1024,
  height: 1024,
  data: new Uint8Array(16),
  colorSpace: 'sRGB',
});

describe('full-frame tile cache', () => {
  let changed = 0;
  let unsubscribe = () => {};
  beforeEach(() => {
    resetTileCacheForTests();
    mocks.tile.mockReset();
    changed = 0;
    unsubscribe = subscribeTiles(() => changed++);
  });
  afterEach(() => unsubscribe());

  it('deduplicates concurrent requests and exposes the loaded cell', async () => {
    let resolve!: (v: unknown) => void;
    mocks.tile.mockReturnValue(new Promise((r) => (resolve = r)));
    const src = source();
    activateTiles(src);
    requestTile(src, 0, 0);
    requestTile(src, 0, 0);
    expect(mocks.tile).toHaveBeenCalledTimes(1);
    expect(mocks.tile).toHaveBeenCalledWith('s1', 't1', 0, 0, 1024, 1024);
    expect(tileAt(src, 0, 0)).toBeUndefined();

    resolve(image(0, 0));
    await Promise.resolve();
    await Promise.resolve();
    expect(changed).toBe(1);
    expect(tileAt(src, 0, 0)?.x).toBe(0);
    requestTile(src, 0, 0);
    expect(mocks.tile).toHaveBeenCalledTimes(1);
  });

  it('clamps edge cells to the image bounds', () => {
    mocks.tile.mockResolvedValue(image(1024, 0));
    const src = { ...source(), width: 1800 };
    activateTiles(src);
    requestTile(src, 1, 0);
    expect(mocks.tile).toHaveBeenCalledWith('s1', 't1', 1024, 0, 776, 1024);
  });

  it('drops the old token, its cache and late responses', async () => {
    let resolve!: (v: unknown) => void;
    mocks.tile.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const first = source('t1');
    activateTiles(first);
    requestTile(first, 0, 0);
    const second = source('t2');
    activateTiles(second);
    resolve(image(0, 0));
    await Promise.resolve();
    await Promise.resolve();
    expect(changed).toBe(0);
    expect(tileAt(first, 0, 0)).toBeUndefined();
    expect(tileAt(second, 0, 0)).toBeUndefined();

    mocks.tile.mockResolvedValueOnce(image(0, 0));
    requestTile(second, 0, 0);
    expect(mocks.tile).toHaveBeenLastCalledWith('s1', 't2', 0, 0, 1024, 1024);
    releaseTiles();
    await Promise.resolve();
    await Promise.resolve();
    expect(tileAt(second, 0, 0)).toBeUndefined();
  });
});
