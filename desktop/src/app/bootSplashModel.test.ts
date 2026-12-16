import { describe, expect, it } from 'vitest';
import { BOOT_FRACTION, bootPercent, bootReadout, bootStageLabel } from './bootSplashModel';

describe('boot splash model', () => {
  it('advances monotonically through the four stages and ends at full', () => {
    const stages = ['starting', 'catalog', 'engine', 'ready'] as const;
    const fractions = stages.map((s) => BOOT_FRACTION[s]);
    for (let i = 1; i < fractions.length; ++i) expect(fractions[i]!).toBeGreaterThan(fractions[i - 1]!);
    expect(fractions.at(-1)).toBe(1);
    expect(stages.map(bootPercent)).toEqual([0, 35, 75, 100]);
    expect(stages.map(bootReadout)).toEqual(['000', '035', '075', '100']);
  });

  it('gives every stage a distinct label in both languages', () => {
    const stages = ['starting', 'catalog', 'engine', 'ready'] as const;
    const en = stages.map((s) => bootStageLabel(s, (e) => e));
    const zh = stages.map((s) => bootStageLabel(s, (_e, z) => z));
    expect(new Set(en).size).toBe(4);
    expect(new Set(zh).size).toBe(4);
    expect(en.at(-1)).toBe('Ready');
    expect(zh.at(-1)).toBe('就绪');
  });
});
