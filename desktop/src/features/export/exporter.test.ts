// exporter.test.ts — the full-resolution pixel loop matches the reference
// arithmetic (geometry map + Layer 2), including the identity fast path.

import { describe, expect, it } from 'vitest';
import {
  ADJUSTMENTS_DEFAULT,
  SRGB_MID_GREY,
  type Adjustments,
  curveTables,
  layer2Pixel,
  layer2Uniforms,
} from '@shared/adjustments';
import { GEOMETRY_DEFAULT, type Geometry, outputSize, sourcePoint } from '@shared/geometry';
import { filePixels } from './exporter';

function rng(seed: number) {
  let s = seed;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

function picture(width: number, height: number, seed: number): Uint16Array {
  const r = rng(seed);
  const px = new Uint16Array(width * height * 4);
  for (let i = 0; i < px.length; i += 4) {
    // Include extremes as well as random values.
    const k = i / 4;
    px[i] = k === 0 ? 0 : k === 1 ? 65535 : Math.floor(r() * 65536);
    px[i + 1] = Math.floor(r() * 65536);
    px[i + 2] = Math.floor(r() * 65536);
    px[i + 3] = 65535;
  }
  return px;
}

/** The original per-pixel implementation, kept here as the reference. */
function reference(
  src: Uint16Array,
  srcSize: { width: number; height: number },
  g: Geometry,
  a: Adjustments,
  out: { width: number; height: number },
  midGrey: number,
): Uint16Array {
  const u = layer2Uniforms(a, midGrey);
  const tables = u.curvesActive ? curveTables(a.curves) : null;
  const W = srcSize.width;
  const H = srcSize.height;
  const res = new Uint16Array(out.width * out.height * 4);
  const k = 1 / 65535;
  for (let y = 0; y < out.height; y++) {
    for (let x = 0; x < out.width; x++) {
      const s = sourcePoint(g, { x: (x + 0.5) / out.width, y: (y + 0.5) / out.height }, srcSize);
      const fx = Math.min(Math.max(s.x * W - 0.5, 0), W - 1);
      const fy = Math.min(Math.max(s.y * H - 0.5, 0), H - 1);
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const x1 = Math.min(x0 + 1, W - 1);
      const y1 = Math.min(y0 + 1, H - 1);
      const tx = fx - x0;
      const ty = fy - y0;
      const c: [number, number, number] = [0, 0, 0];
      for (let ch = 0; ch < 3; ch++) {
        const p00 = src[(y0 * W + x0) * 4 + ch]!;
        const p01 = src[(y0 * W + x1) * 4 + ch]!;
        const p10 = src[(y1 * W + x0) * 4 + ch]!;
        const p11 = src[(y1 * W + x1) * 4 + ch]!;
        c[ch] = ((p00 * (1 - tx) + p01 * tx) * (1 - ty) + (p10 * (1 - tx) + p11 * tx) * ty) * k;
      }
      const [r, gg, b] = layer2Pixel(c, u, tables, s.x, s.y);
      const o = (y * out.width + x) * 4;
      res[o] = Math.round(r * 65535);
      res[o + 1] = Math.round(gg * 65535);
      res[o + 2] = Math.round(b * 65535);
      res[o + 3] = 65535;
    }
  }
  return res;
}

function maxDiff(a: Uint16Array, b: Uint16Array) {
  expect(a.length).toBe(b.length);
  let max = 0;
  let mismatches = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i]! - b[i]!);
    if (d > max) max = d;
    if (d) mismatches++;
  }
  return { max, mismatches };
}

const graded: Adjustments = {
  ...ADJUSTMENTS_DEFAULT,
  temperature: 20,
  tint: -10,
  exposure: 0.4,
  contrast: 18,
  brightness: 5,
  saturation: 12,
  highlights: -20,
  shadows: 15,
  blackPoint: 0.05,
  whitePoint: 0.05,
  curves: {
    ...ADJUSTMENTS_DEFAULT.curves,
    rgb: {
      points: [
        [0, 0],
        [0.4, 0.52],
        [1, 1],
      ],
    },
  },
  colorBalance: {
    ...ADJUSTMENTS_DEFAULT.colorBalance,
    midtones: { hue: 30, saturation: 0.4, luminance: 0.1 },
  },
  vignette: { amount: 30, midpoint: 40 },
};

describe('filePixels', () => {
  it('identity geometry + neutral grade is an exact copy with opaque alpha', () => {
    const src = picture(9, 7, 1);
    const out = filePixels(src, { width: 9, height: 7 }, GEOMETRY_DEFAULT, ADJUSTMENTS_DEFAULT, { width: 9, height: 7 }, SRGB_MID_GREY);
    expect(out.length).toBe(src.length);
    for (let i = 0; i < src.length; i += 4) {
      expect(out[i]).toBe(src[i]);
      expect(out[i + 1]).toBe(src[i + 1]);
      expect(out[i + 2]).toBe(src[i + 2]);
      expect(out[i + 3]).toBe(65535);
    }
  });

  it('matches the reference through crop, rotation, flips and the full grade', () => {
    const srcSize = { width: 13, height: 9 };
    const src = picture(srcSize.width, srcSize.height, 2);
    const g: Geometry = {
      ...GEOMETRY_DEFAULT,
      crop: { x: 0.1, y: 0.15, width: 0.65, height: 0.55 },
      angle: 12,
      quarterTurns: 2,
      flipH: true,
    };
    const out = outputSize(g, srcSize);
    const got = filePixels(src, srcSize, g, graded, out, SRGB_MID_GREY);
    const want = reference(src, srcSize, g, graded, out, SRGB_MID_GREY);
    const { max, mismatches } = maxDiff(got, want);
    // Affine folding can move a last-bit rounding boundary by one 16-bit step.
    expect(max).toBeLessThanOrEqual(1);
    expect(mismatches / got.length).toBeLessThan(0.01);
  });

  it('honours a resized output and a turned portrait frame', () => {
    const srcSize = { width: 10, height: 8 };
    const src = picture(srcSize.width, srcSize.height, 3);
    const g: Geometry = { ...GEOMETRY_DEFAULT, quarterTurns: 1, crop: { x: 0.05, y: 0.05, width: 0.8, height: 0.7 } };
    const out = { width: 7, height: 9 };
    const got = filePixels(src, srcSize, g, { ...ADJUSTMENTS_DEFAULT, enabled: false }, out, SRGB_MID_GREY);
    const want = reference(src, srcSize, g, { ...ADJUSTMENTS_DEFAULT, enabled: false }, out, SRGB_MID_GREY);
    const { max } = maxDiff(got, want);
    expect(max).toBeLessThanOrEqual(1);
    for (let i = 3; i < got.length; i += 4) expect(got[i]).toBe(65535);
  });

  it('neutral resize still matches the reference (bilinear path, no grade)', () => {
    const srcSize = { width: 11, height: 9 };
    const src = picture(srcSize.width, srcSize.height, 4);
    const g: Geometry = { ...GEOMETRY_DEFAULT, crop: { x: 0.2, y: 0.1, width: 0.6, height: 0.7 } };
    const out = { width: 6, height: 7 };
    const got = filePixels(src, srcSize, g, ADJUSTMENTS_DEFAULT, out, SRGB_MID_GREY);
    const want = reference(src, srcSize, g, ADJUSTMENTS_DEFAULT, out, SRGB_MID_GREY);
    const { max } = maxDiff(got, want);
    expect(max).toBeLessThanOrEqual(1);
  });
});
