// settings.test.ts — the workspace persists, and a corrupt or out-of-range
// value cannot take the window apart.

import { describe, expect, it } from 'vitest';
import {
  createSettingsStore,
  FILMSTRIP_HEIGHT,
  LEFT_WIDTH,
  loadSettings,
  RIGHT_WIDTH,
  SETTINGS_DEFAULT,
  settingsStore,
} from './settings';

function memory(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    dump: () => map,
  };
}

const KEY = 'ui2.settings';

describe('workspace settings', () => {
  it('defaults when nothing is stored', () => {
    expect(loadSettings(null)).toEqual(SETTINGS_DEFAULT);
  });

  it('a corrupt value falls back to the defaults', () => {
    expect(loadSettings(memory({ [KEY]: '{not json' }))).toEqual(SETTINGS_DEFAULT);
  });

  it('clamps the rails and the filmstrip instead of trusting the stored number', () => {
    const s = loadSettings(
      memory({
        [KEY]: JSON.stringify({ leftWidth: 9000, rightWidth: 5, filmstripHeight: 9000, leftTab: 'nowhere' }),
      }),
    );
    expect(s.leftWidth).toBe(LEFT_WIDTH[1]);
    expect(s.rightWidth).toBe(RIGHT_WIDTH[0]);
    expect(s.filmstripHeight).toBe(FILMSTRIP_HEIGHT[1]);
    expect(s.leftTab).toBe('film');
  });

  it('keeps a valid width and tab', () => {
    const s = loadSettings(memory({ [KEY]: JSON.stringify({ leftWidth: 300, rightWidth: 320, filmstripHeight: 160, leftTab: 'scene' }) }));
    expect([s.leftWidth, s.rightWidth, s.filmstripHeight, s.leftTab]).toEqual([300, 320, 160, 'scene']);
  });

  it('an unknown crop guide falls back to thirds', () => {
    expect(loadSettings(memory({ [KEY]: JSON.stringify({ cropGrid: 'spiral' }) })).cropGrid).toBe('thirds');
  });

  it('clamps the star filter and rejects unknown library views', () => {
    const s = loadSettings(memory({ [KEY]: JSON.stringify({ minRating: 9, flagFilter: 'maybe', sortOrder: 'sideways' }) }));
    expect([s.minRating, s.flagFilter, s.sortOrder]).toEqual([5, 'all', 'name']);
  });

  it('keeps old numeric interface scales and falls back to Auto', () => {
    expect(loadSettings(memory({ [KEY]: JSON.stringify({ interfaceScale: 130 }) })).interfaceScale).toBe(130);
    expect(loadSettings(memory({ [KEY]: JSON.stringify({ interfaceScale: 175 }) })).interfaceScale).toBe(175);
    expect(loadSettings(memory({ [KEY]: JSON.stringify({ interfaceScale: 999 }) })).interfaceScale).toBe('auto');
    expect(loadSettings(memory({ [KEY]: JSON.stringify({ interfaceScale: 'auto' }) })).interfaceScale).toBe('auto');
  });

  it('keeps the catalog view separate and cleans the recent folders', () => {
    const s = loadSettings(
      memory({
        [KEY]: JSON.stringify({
          libraryMinRating: 9,
          libraryFlag: 'maybe',
          librarySort: 'sideways',
          recentFolders: ['D:\\roll', 'D:\\roll', '', 4, 'D:\\other'],
        }),
      }),
    );
    expect([s.libraryMinRating, s.libraryFlag, s.librarySort, s.recentFolders]).toEqual([
      5,
      'all',
      'name',
      ['D:\\roll', 'D:\\other'],
    ]);
    const kept = loadSettings(
      memory({ [KEY]: JSON.stringify({ libraryMinRating: 3, libraryFlag: 'pick', librarySort: 'added', recentFolders: ['D:\\roll'] }) }),
    );
    expect([kept.libraryMinRating, kept.libraryFlag, kept.librarySort, kept.recentFolders]).toEqual([3, 'pick', 'added', ['D:\\roll']]);
  });

  it('persists a width and a section fold', async () => {
    const storage = memory();
    const store = createSettingsStore(storage);
    store.getState().set('leftWidth', 300);
    store.getState().toggleSection('crop');
    await Promise.resolve();
    const stored = JSON.parse(storage.dump().get(KEY)!);
    expect(stored.leftWidth).toBe(300);
    expect(stored.collapsedSections.crop).toBe(true);
    // A fresh store sees them; the shared singleton is not touched above.
    expect(createSettingsStore(storage).getState().leftWidth).toBe(300);
  });

  it('the singleton starts from a valid workspace', () => {
    const s = settingsStore.getState();
    expect(s.leftWidth).toBeGreaterThanOrEqual(LEFT_WIDTH[0]);
    expect(s.leftWidth).toBeLessThanOrEqual(LEFT_WIDTH[1]);
    expect(['film', 'scene']).toContain(s.leftTab);
  });
});
