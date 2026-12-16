// previewCache.test.ts — the preview LRU: exact key identity, recency and byte budget.

import { describe, expect, it } from 'vitest';
import { newSidecar } from '@shared/sidecar';
import { PreviewCache, previewCacheKey } from './previewCache';
import type { RgbaImage } from '../host/client';

const img = (bytes: number): RgbaImage => ({
  width: bytes / 4,
  height: 1,
  data: new Uint8Array(bytes),
  colorSpace: 'sRGB',
});

describe('preview cache', () => {
  it('keys on path, file stamp, params, decode and masks', () => {
    const sc = newSidecar();
    const frames = [{ path: '/x/a.nef', size: 10, mtime_ms: 20 }];
    const base = previewCacheKey('/x/a.nef', frames, sc.params, sc.decode, sc.masks);
    expect(base).not.toBe('');
    expect(previewCacheKey(null, frames, sc.params, sc.decode, sc.masks)).toBe('');
    expect(previewCacheKey('/x/a.nef', frames, { ...sc.params, filmStock: 'kodak_gold_200' }, sc.decode, sc.masks)).not.toBe(base);
    expect(previewCacheKey('/x/a.nef', frames, sc.params, { ...sc.decode, whiteBalance: 'Custom' }, sc.masks)).not.toBe(base);
    expect(previewCacheKey('/x/a.nef', frames, sc.params, sc.decode, sc.masks)).toBe(base);
    // A file changed on disk changes the stamp.
    expect(previewCacheKey('/x/a.nef', [{ path: '/x/a.nef', size: 11, mtime_ms: 20 }], sc.params, sc.decode, sc.masks)).not.toBe(base);
  });

  it('evicts the least recently used entry and enforces the byte budget', () => {
    const cache = new PreviewCache(20, 3);
    const a = img(4);
    const b = img(4);
    const c = img(4);
    const big = img(24);
    cache.set('a', a);
    cache.set('b', b);
    cache.set('c', c);
    expect(cache.get('a')).toBe(a); // a becomes most recent
    cache.set('d', img(4)); // evicts b
    expect(cache.get('b')).toBeNull();
    expect(cache.get('a')).toBe(a);
    expect(cache.size).toBe(3);
    expect(cache.totalBytes).toBe(12);

    cache.set('big', big);
    expect(cache.get('big')).toBeNull();
    expect(cache.size).toBe(3);

    cache.set('e', img(12)); // 12 + 12 = 24 > 20 -> evicts oldest until fit
    expect(cache.totalBytes).toBeLessThanOrEqual(20);
    expect(cache.get('e')).not.toBeNull();
  });

  it('clears all entries', () => {
    const cache = new PreviewCache(100, 8);
    cache.set('a', img(4));
    cache.clear();
    expect(cache.size).toBe(0);
    expect(cache.totalBytes).toBe(0);
  });
});
