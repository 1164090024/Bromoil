// useResizable.test.ts — the pane clamp, the one rule every handle shares.

import { describe, expect, it } from 'vitest';
import { clampPane } from './useResizable';

describe('clampPane', () => {
  it('keeps a value inside the pane range', () => {
    expect(clampPane(120, 200, 360)).toBe(200);
    expect(clampPane(999, 200, 360)).toBe(360);
    expect(clampPane(254, 200, 360)).toBe(254);
  });

  it('rounds to whole design units', () => {
    expect(clampPane(254.6, 200, 360)).toBe(255);
  });
});
