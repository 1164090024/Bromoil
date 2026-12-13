// masks.test.ts — the coverage plane the engine receives from each shape.

import { describe, expect, it } from 'vitest';
import { decodeMasks, maskLogGain, newMask, planeSize, rasterizeMask, MAX_MASKS } from './masks';

describe('mask planes', () => {
  it('sizes the plane to 256 on the long side', () => {
    expect(planeSize(6000, 4000)).toEqual({ width: 256, height: 171 });
    expect(planeSize(4000, 6000)).toEqual({ width: 171, height: 256 });
  });

  it('a radial mask is full at the centre, empty outside', () => {
    const m = newMask('radial', 0, 1.5);
    m.shape = { kind: 'radial', centre: { x: 0.5, y: 0.5 }, rx: 0.25, ry: 0.375, feather: 0.2 };
    const plane = rasterizeMask(m, 64, 64);
    expect(plane[32 * 64 + 32]).toBe(65535);
    expect(plane[0]).toBe(0);
  });

  it('invert flips the plane', () => {
    const m = newMask('linear', 0, 1.5);
    m.shape = { kind: 'linear', from: { x: 0.5, y: 0.2 }, to: { x: 0.5, y: 0.8 }, feather: 0.2 };
    const normal = rasterizeMask(m, 32, 32);
    m.invert = true;
    const inverted = rasterizeMask(m, 32, 32);
    expect(normal[0]).toBe(0);
    expect(inverted[0]).toBe(65535);
    expect(normal[31 * 32 + 16]).toBe(65535);
    expect(inverted[31 * 32 + 16]).toBe(0);
  });

  it('a linear mask runs from empty at `from` to full at `to`', () => {
    const m = newMask('linear', 0, 1.5);
    m.shape = { kind: 'linear', from: { x: 0.5, y: 0.2 }, to: { x: 0.5, y: 0.8 }, feather: 0.4 };
    const plane = rasterizeMask(m, 32, 32);
    expect(plane[2 * 32 + 16]).toBeLessThan(1000); // above from
    expect(plane[28 * 32 + 16]).toBeGreaterThan(64535); // below to
  });

  it('log gain is natural log, a stop at a time', () => {
    expect(maskLogGain(1)[0]).toBeCloseTo(Math.LN2, 12);
    expect(maskLogGain(-1)[0]).toBeCloseTo(-Math.LN2, 12);
    expect(maskLogGain(99)[0]).toBeCloseTo(4 * Math.LN2, 12);
  });

  it('decodes stored masks, clamps and caps them', () => {
    const out = decodeMasks(
      Array.from({ length: MAX_MASKS + 3 }, (_, i) => ({
        id: `m${i}`,
        name: `M${i}`,
        shape: { kind: 'radial', centre: { x: 2, y: -1 }, rx: 0.3, ry: 0.2, feather: 3 },
        coverage: 2,
        stops: 99,
        invert: true,
        visible: false,
      })),
    );
    expect(out).toHaveLength(MAX_MASKS);
    expect(out[0]!.shape.kind === 'radial' ? out[0]!.shape.centre : null).toEqual({ x: 1, y: 0 });
    expect(out[0]!.shape.feather).toBe(1);
    expect(out[0]!.coverage).toBe(1);
    expect(out[0]!.stops).toBe(4);
    expect(out[0]!.visible).toBe(false);
    expect(out[0]!.invert).toBe(true);
  });
});
