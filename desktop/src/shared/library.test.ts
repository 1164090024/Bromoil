// library.test.ts — which frames the filmstrip shows, and the mark decoder.

import { describe, expect, it } from 'vitest';
import { decodeMarks, visibleFrames } from './library';

const frames = [
  { path: '/a', name: 'b.nef', mtime_ms: 1 },
  { path: '/b', name: 'a.nef', mtime_ms: 3 },
  { path: '/c', name: 'c.nef', mtime_ms: 2 },
];
const marks = {
  '/a': { rating: 5, flag: 'pick' as const },
  '/b': { rating: 2, flag: 'none' as const },
  '/c': { rating: 0, flag: 'reject' as const },
};
const view = (over: Partial<{ minRating: number; flag: 'all' | 'none' | 'pick' | 'reject'; sort: 'name' | 'date' | 'rating' }> = {}) => ({
  minRating: 0,
  flag: 'all' as const,
  sort: 'name' as const,
  ...over,
});

describe('the filmstrip view', () => {
  it('sorts by name by default, numerically', () => {
    expect(visibleFrames(frames, marks, view()).map((f) => f.name)).toEqual(['a.nef', 'b.nef', 'c.nef']);
  });
  it('filters by stars and flag', () => {
    expect(visibleFrames(frames, marks, view({ minRating: 2 })).map((f) => f.path)).toEqual(['/b', '/a']);
    expect(visibleFrames(frames, marks, view({ flag: 'pick' })).map((f) => f.path)).toEqual(['/a']);
    expect(visibleFrames(frames, marks, view({ flag: 'reject' })).map((f) => f.path)).toEqual(['/c']);
    expect(visibleFrames(frames, marks, view({ flag: 'none' })).map((f) => f.path)).toEqual(['/b']);
  });
  it('orders by rating then name, and by date', () => {
    expect(visibleFrames(frames, marks, view({ sort: 'rating' })).map((f) => f.path)).toEqual(['/a', '/b', '/c']);
    expect(visibleFrames(frames, marks, view({ sort: 'date' })).map((f) => f.path)).toEqual(['/b', '/c', '/a']);
  });
  it('a frame without a mark counts as unrated and unflagged', () => {
    expect(visibleFrames(frames, {}, view({ flag: 'none' }))).toHaveLength(3);
    expect(visibleFrames(frames, {}, view({ minRating: 1 }))).toHaveLength(0);
  });
});

describe('decoding the marks file', () => {
  it('clamps stars and keeps only real entries', () => {
    const m = decodeMarks({
      '/a': { rating: 9, flag: 'pick' },
      '/b': { rating: -1, flag: 'none' },
      '/c': { rating: 0, flag: 'reject' },
      '/d': 'nope',
      '/e': { rating: 'x', flag: 'pick' },
    });
    expect(m['/a']).toEqual({ rating: 5, flag: 'pick' });
    expect(m['/b']).toBeUndefined();
    expect(m['/c']).toEqual({ rating: 0, flag: 'reject' });
    expect(m['/d']).toBeUndefined();
    expect(m['/e']).toEqual({ rating: 0, flag: 'pick' });
  });
  it('a non-object is empty, not a crash', () => {
    expect(decodeMarks(null)).toEqual({});
    expect(decodeMarks('x')).toEqual({});
  });
});
