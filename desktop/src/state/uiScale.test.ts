import { describe, expect, it } from 'vitest';
import { scaleForPhysicalWidth } from './uiScale';

describe('auto interface scale', () => {
  it('targets the same physical size on 4K and 5K panels', () => {
    expect(scaleForPhysicalWidth(3840, 1)).toBe(1.75);
    expect(scaleForPhysicalWidth(3840, 1.5)).toBe(1.15);
    expect(scaleForPhysicalWidth(5120, 1)).toBe(2);
    expect(scaleForPhysicalWidth(5120, 1.5)).toBe(1.55);
    expect(scaleForPhysicalWidth(5120, 2)).toBe(1.15);
  });

  it('never shrinks below 115 % or grows past 200 %', () => {
    expect(scaleForPhysicalWidth(1920, 1)).toBe(1.15);
    expect(scaleForPhysicalWidth(7680, 1)).toBe(2);
    expect(scaleForPhysicalWidth(0, 0)).toBe(1.15);
  });
});
