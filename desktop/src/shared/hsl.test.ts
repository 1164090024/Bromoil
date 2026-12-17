import { describe, expect, it } from 'vitest';
import {
  ADJUSTMENTS_DEFAULT,
  decodeAdjustments,
  hslDefault,
  isNeutral,
  layer2Pixel,
  layer2Uniforms,
  SRGB_MID_GREY,
  type Adjustments,
} from './adjustments';

function withBand(index: number, patch: { hue?: number; saturation?: number; luminance?: number }): Adjustments {
  const hsl = hslDefault();
  hsl[index] = { ...hsl[index]!, ...patch };
  return { ...ADJUSTMENTS_DEFAULT, hsl };
}

describe('the eight-band colour mixer', () => {
  it('defaults to eight neutral bands and keeps old sidecars neutral', () => {
    expect(ADJUSTMENTS_DEFAULT.hsl).toHaveLength(8);
    expect(isNeutral(ADJUSTMENTS_DEFAULT)).toBe(true);
    const decoded = decodeAdjustments({ exposure: 0, hsl: [{ hue: 200, saturation: -500 }] });
    expect(decoded.hsl).toHaveLength(8);
    expect(decoded.hsl[0]).toEqual({ hue: 100, saturation: -100, luminance: 0 });
    expect(decoded.hsl[7]).toEqual({ hue: 0, saturation: 0, luminance: 0 });
    expect(decodeAdjustments({}).hsl).toEqual(hslDefault());
  });

  it('desaturates only the matching hue band and flips neutrality', () => {
    const a = withBand(0, { saturation: -100 });
    expect(isNeutral(a)).toBe(false);
    const u = layer2Uniforms(a, SRGB_MID_GREY);
    expect(u.hslActive).toBe(true);
    const red = layer2Pixel([0.8, 0.2, 0.2], u, null, 0.5, 0.5);
    expect(Math.abs(red[0] - red[1])).toBeLessThan(0.01);
    // Green is far from the red band center, so it stays chromatic.
    const green = layer2Pixel([0.2, 0.8, 0.2], u, null, 0.5, 0.5);
    expect(green[1] - green[0]).toBeGreaterThan(0.3);
  });

  it('shifts hue and lifts luminance pointwise', () => {
    const shifted = layer2Pixel([0.8, 0.2, 0.2], layer2Uniforms(withBand(0, { hue: 100 }), SRGB_MID_GREY), null, 0.5, 0.5);
    const plain = layer2Pixel([0.8, 0.2, 0.2], layer2Uniforms(ADJUSTMENTS_DEFAULT, SRGB_MID_GREY), null, 0.5, 0.5);
    expect(shifted[1]).toBeGreaterThan(plain[1]);
    const lifted = layer2Pixel([0.8, 0.2, 0.2], layer2Uniforms(withBand(0, { luminance: 100 }), SRGB_MID_GREY), null, 0.5, 0.5);
    expect(lifted[0]).toBeGreaterThan(plain[0]);
  });
});
