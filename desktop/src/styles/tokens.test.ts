// tokens.test.ts — guards the Safelight contract that is easy to regress
// silently: contrast floors, no literal colours outside tokens.css, spacing on
// the token scale, and no legacy type aliases coming back.

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const tokensCss = readFileSync(join(here, 'tokens.css'), 'utf8');

function token(name: string): string {
  const m = tokensCss.match(new RegExp(`--${name}:\\s*([^;]+);`));
  if (!m) throw new Error(`missing token --${name}`);
  return m[1]!.trim();
}

function hex(name: string): string {
  const v = token(name);
  if (!/^#[0-9a-fA-F]{6}$/.test(v)) throw new Error(`--${name} is not a 6-digit hex: ${v}`);
  return v;
}

function luminance(color: string): number {
  const h = color.replace('#', '');
  const channel = (i: number) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const stylesheets = readdirSync(here)
  .filter((f) => f.endsWith('.css') && f !== 'tokens.css')
  .map((f) => ({ f, text: readFileSync(join(here, f), 'utf8') }));

describe('Safelight tokens', () => {
  it('keeps text and control boundaries above their contrast floors', () => {
    const surfaces = ['card', 'well', 'field', 'ground', 'pill'];
    for (const s of surfaces) {
      expect(contrast(hex('text'), hex(s)), `--text on --${s}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(hex('dim'), hex(s)), `--dim on --${s}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(hex('secondary-text'), hex(s)), `--secondary-text on --${s}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(hex('accent'), hex('card'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(hex('readout'), hex('card'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(hex('on-accent'), hex('accent'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(hex('on-danger'), hex('danger'))).toBeGreaterThanOrEqual(4.5);
    // Interactive boundaries (WCAG 1.4.11 non-text contrast).
    expect(contrast(hex('control-border'), hex('card'))).toBeGreaterThanOrEqual(3);
    expect(contrast(hex('control-border'), hex('field'))).toBeGreaterThanOrEqual(3);
    expect(contrast(hex('rule-strong'), hex('card'))).toBeGreaterThanOrEqual(3);
  });

  it('keeps hover surfaces visibly apart from the surface they sit on', () => {
    expect(contrast(hex('pill-hover'), hex('card'))).toBeGreaterThanOrEqual(1.5);
    expect(contrast(hex('pill-hover'), hex('well'))).toBeGreaterThanOrEqual(1.4);
    // Dark surfaces sit only a few steps apart, but a card must still read
    // above the ground, and an inset well must read darker than its card.
    expect(contrast(hex('card'), hex('ground'))).toBeGreaterThanOrEqual(1.1);
    expect(contrast(hex('card'), hex('field'))).toBeGreaterThanOrEqual(1.05);
    expect(contrast(hex('well'), hex('card'))).toBeGreaterThanOrEqual(1.05);
  });

  it('keeps every colour and shadow literal inside tokens.css', () => {
    for (const { f, text } of stylesheets) {
      const stripped = text.replace(/\/\*[\s\S]*?\*\//g, '');
      expect(stripped.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [], `hex literal in ${f}`).toEqual([]);
      expect(stripped.match(/rgba?\(/g) ?? [], `rgb/rgba literal in ${f}`).toEqual([]);
    }
  });

  it('uses spacing, radius and type tokens instead of ad-hoc values', () => {
    for (const name of ['2xs', 'xs', 'sm', 'md', 'lg', 'xl', '2xl']) {
      const used = stylesheets.some(({ text }) => text.includes(`var(--space-${name})`));
      expect(used, `--space-${name} is unused`).toBe(true);
    }
    for (const { f, text } of stylesheets) {
      expect(text, `literal border-radius in ${f}`).not.toMatch(/border-radius:\s*\d+(\.\d+)?px/);
      const fontSizeCalc = text.match(/font-size:\s*calc\(/g) ?? [];
      expect(fontSizeCalc, `raw calc font-size in ${f}`).toEqual([]);
      for (const alias of ['rail-title', 'left-section', 'right-section', 'small', 'action']) {
        expect(text, `legacy --fs-${alias} in ${f}`).not.toContain(`--fs-${alias}`);
      }
    }
    expect(tokensCss).not.toMatch(/--fs-(rail-title|left-section|right-section|small|action):/);
  });
});
