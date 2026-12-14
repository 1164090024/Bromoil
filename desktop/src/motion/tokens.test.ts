// tokens.test.ts — keeps motion.css honest against motion/tokens.ts.
//
// The two sides cannot import each other (CSS cannot read TypeScript), so the
// test parses the mirror and compares every value. A change on one side without
// the other fails here instead of drifting silently.

/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { motionTokens, physical, staggerDelay } from './tokens';

const css = readFileSync(new URL('./motion.css', import.meta.url), 'utf8');

function declared(name: string): string {
  const match = css.match(new RegExp(`--${name}:\\s*([^;]+);`));
  if (!match?.[1]) throw new Error(`motion.css declares no --${name}`);
  return match[1].trim();
}

const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

describe('motion tokens', () => {
  it('mirrors every duration in CSS', () => {
    for (const [name, seconds] of Object.entries(motionTokens.duration)) {
      // hold is JS only: nothing in CSS fills for 800 ms.
      if (name === 'hold') continue;
      expect(declared(`motion-duration-${name}`), name).toBe(`${seconds * 1000}ms`);
    }
  });

  it('mirrors every bezier in CSS', () => {
    for (const [name, curve] of Object.entries(motionTokens.ease)) {
      expect(declared(`motion-ease-${kebab(name)}`), name).toBe(`cubic-bezier(${curve.join(', ')})`);
    }
  });

  it('mirrors the spring as a 44-point linear()', () => {
    const value = declared('motion-ease-spring');
    expect(value.startsWith('linear(')).toBe(true);
    expect(value.endsWith(')')).toBe(true);
    expect(value.slice('linear('.length, -1).split(',').length).toBe(44);
  });

  it('never overshoots: every spring is critically damped', () => {
    for (const [name, spring] of Object.entries(motionTokens.spring)) {
      expect(spring.bounce, name).toBe(0);
      expect(physical(spring).damping).toBeCloseTo(2 * Math.sqrt(physical(spring).stiffness));
    }
  });

  it('leaves faster than it arrives', () => {
    expect(motionTokens.duration.exit).toBeLessThan(motionTokens.duration.standard);
    expect(motionTokens.duration.exit).toBeLessThan(motionTokens.duration.considered);
  });

  it('caps a stagger', () => {
    expect(staggerDelay(0)).toBe(0);
    expect(staggerDelay(100)).toBe(motionTokens.stagger.cap);
  });
});
