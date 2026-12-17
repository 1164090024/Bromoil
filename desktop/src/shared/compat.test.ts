import { describe, expect, it } from 'vitest';
import { COMPAT_KEYS, installCompat, resolveCompat, resetCompat, currentCompat } from './compat';

describe('the compat policy layer', () => {
  it('empty config equals the shipped defaults and enables every feature', () => {
    const c = resolveCompat({ schema: 1, rev: 7, rules: [], kill: {} });
    expect(c.rev).toBe(7);
    expect(c.values['graphics.previewMinEdge']).toBe(COMPAT_KEYS['graphics.previewMinEdge'].default);
    expect(c.values['graphics.previewRefineDelayMs']).toBe(COMPAT_KEYS['graphics.previewRefineDelayMs'].default);
    expect(c.enabled('adaptive_preview')).toBe(true);
    expect(c.enabled('preview_refine')).toBe(true);
    expect(c.fired).toEqual([]);
    expect(c.plan).toContain('previewMinEdge=720');
    expect(c.plan).toContain('fired=none');
  });

  it('matches exact, alternation, regex, wildcard and numeric forms', () => {
    const rules = [
      { id: 'exact', priority: 1, match: { gpu: 'Intel Arc A770' }, set: { 'graphics.previewMinEdge': 800 } },
      { id: 'list', priority: 2, match: { os: 'linux|win32' }, set: { 'graphics.previewMinEdge': 840 } },
      { id: 'regex', priority: 3, match: { gpu: '~^intel' }, set: { 'graphics.previewMinEdge': 960 } },
      { id: 'wild', priority: 4, match: { driver: '*' }, set: { 'graphics.previewRefineDelayMs': 120 } },
      { id: 'num', priority: 5, match: { build: '>=1000' }, set: { 'graphics.previewRefineDelayMs': 150 } },
    ];
    const sig = { gpu: 'Intel Arc A770', driver: '24.1', os: 'win32', build: 1100 };
    const c = resolveCompat({ schema: 1, rev: 2, rules, kill: {} }, sig);
    expect(c.values['graphics.previewMinEdge']).toBe(960);
    expect(c.values['graphics.previewRefineDelayMs']).toBe(150);
    expect(c.fired).toEqual(['exact', 'list', 'regex', 'wild', 'num']);
  });

  it('merges in priority then id order so two runs agree', () => {
    const rules = [
      { id: 'b', priority: 5, match: { gpu: '*' }, set: { 'graphics.previewMinEdge': 900 } },
      { id: 'a', priority: 5, match: { gpu: '*' }, set: { 'graphics.previewMinEdge': 1000 } },
      { id: 'first', priority: 1, match: { gpu: '*' }, set: { 'graphics.previewMinEdge': 760 } },
    ];
    const c = resolveCompat({ schema: 1, rev: 1, rules, kill: {} }, { gpu: 'anything' });
    expect(c.fired).toEqual(['first', 'a', 'b']);
    expect(c.values['graphics.previewMinEdge']).toBe(900);
  });

  it('drops bad keys and values without throwing the whole rule away', () => {
    const c = resolveCompat(
      {
        schema: 1,
        rev: 1,
        rules: [
          {
            id: 'mixed',
            match: { gpu: 'x' },
            set: { 'graphics.previewMinEdge': 'not-a-number', 'graphics.unknown': 1, 'graphics.previewRefineDelayMs': 100 },
          },
          { id: 'cross-domain', domain: 'ui', match: { gpu: 'x' }, set: { 'graphics.previewMinEdge': 900 } },
          { id: 'bad-range', match: { gpu: 'x' }, set: { 'graphics.previewMinEdge': 99 } },
        ],
        kill: {},
      },
      { gpu: 'x' },
    );
    expect(c.values['graphics.previewMinEdge']).toBe(720);
    expect(c.values['graphics.previewRefineDelayMs']).toBe(100);
    expect(c.fired).toEqual(['mixed']);
    expect(c.notes.some((n) => n.includes('unknown key'))).toBe(true);
    expect(c.notes.some((n) => n.includes('cross-domain'))).toBe(true);
    expect(c.notes.some((n) => n.includes('invalid value'))).toBe(true);
  });

  it('drops a rule with an unknown match field instead of matching everyone', () => {
    const c = resolveCompat(
      {
        schema: 1,
        rev: 1,
        rules: [
          { id: 'typo', match: { gpuVendor: 'amd' }, set: { 'graphics.previewMinEdge': 900 } },
          { id: 'empty-match', match: {}, set: { 'graphics.previewMinEdge': 900 } },
          { id: 'bad-regex', match: { gpu: '~[' }, set: { 'graphics.previewMinEdge': 900 } },
        ],
        kill: {},
      },
      { gpu: 'amd' },
    );
    expect(c.fired).toEqual([]);
    expect(c.values['graphics.previewMinEdge']).toBe(720);
    expect(c.notes.filter((n) => n.includes('dropped')).length).toBe(3);
  });

  it('keeps the first duplicate id and expires rules after maxBuild', () => {
    const cOld = resolveCompat(
      {
        schema: 1,
        rev: 3,
        rules: [
          { id: 'dup', priority: 1, match: { gpu: '*' }, set: { 'graphics.previewMinEdge': 800 } },
          { id: 'dup', priority: 0, match: { gpu: '*' }, set: { 'graphics.previewMinEdge': 900 } },
          { id: 'old', maxBuild: 100, match: { gpu: '*' }, set: { 'graphics.previewRefineDelayMs': 200 } },
        ],
        kill: {},
      },
      { gpu: 'x', build: 150 },
    );
    expect(cOld.fired).toEqual(['dup']);
    expect(cOld.values['graphics.previewMinEdge']).toBe(800);
    expect(cOld.values['graphics.previewRefineDelayMs']).toBe(90);
    expect(cOld.notes.some((n) => n.includes('duplicate'))).toBe(true);
  });

  it('separates kill switches from rules and lets them expire', () => {
    const raw = {
      schema: 1,
      rev: 1,
      rules: [{ id: 'try', match: { gpu: '*' }, set: { 'graphics.previewMinEdge': 900 } }],
      kill: {
        adaptive_preview: { enabled: false, maxBuild: 500, reason: 'preview glitch' },
        preview_refine: false,
        unknown_feature: false,
      },
    };
    const old = resolveCompat(raw, { gpu: 'x', build: 400 });
    expect(old.enabled('adaptive_preview')).toBe(false);
    expect(old.enabled('preview_refine')).toBe(false);
    expect(old.kill.reasons).toContain('adaptive_preview: preview glitch');
    expect(old.notes.some((n) => n.includes('unknown kill feature'))).toBe(true);
    expect(old.values['graphics.previewMinEdge']).toBe(900);

    const fresh = resolveCompat(raw, { gpu: 'x', build: 600 });
    expect(fresh.enabled('adaptive_preview')).toBe(true);
    expect(fresh.enabled('preview_refine')).toBe(false);
  });

  it('ignores malformed, wrong-schema or oversized configs', () => {
    expect(resolveCompat(null).rev).toBe(0);
    expect(resolveCompat({ schema: 2, rev: 9, rules: [] }).rev).toBe(0);
    const huge = { schema: 1, rev: 4, rules: [], kill: {}, pad: 'x'.repeat(70 * 1024) };
    const c = resolveCompat(huge);
    expect(c.rev).toBe(0);
    expect(c.values['graphics.previewMinEdge']).toBe(720);
    expect(c.notes.some((n) => n.includes('oversized'))).toBe(true);
  });

  it('installCompat updates the process current state and reset restores defaults', () => {
    installCompat({ schema: 1, rev: 5, rules: [{ id: 'x', match: { gpu: 'Test GPU' }, set: { 'graphics.previewMinEdge': 880 } }], kill: {} }, { gpu: 'Test GPU' });
    expect(currentCompat().rev).toBe(5);
    expect(currentCompat().number('graphics.previewMinEdge')).toBe(880);
    resetCompat();
    expect(currentCompat().rev).toBe(1);
    expect(currentCompat().number('graphics.previewMinEdge')).toBe(720);
  });
});
