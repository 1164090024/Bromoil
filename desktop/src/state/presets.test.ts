// presets.test.ts — the named looks persist, update in place and never let a
// corrupt storage entry take the panel down.

import { describe, expect, it } from 'vitest';
import { createPresetsStore } from './presets';
import type { Adjustments } from '@shared/adjustments';
import type { FilmParams } from '@shared/params';

const KEY = 'ui2.presets';

function memory(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    dump: () => map,
  };
}

const params = { filmStock: 'kodak_portra_400' } as unknown as FilmParams;
const adjustments = { enabled: true, exposure: 0.3 } as unknown as Adjustments;

describe('presets', () => {
  it('saves, persists and reloads a look', async () => {
    const storage = memory();
    const store = createPresetsStore(storage);
    store.getState().save('Warm summer', params, adjustments);
    await Promise.resolve();
    expect(store.getState().items).toHaveLength(1);
    const reloaded = createPresetsStore(storage);
    expect(reloaded.getState().items[0]?.name).toBe('Warm summer');
    expect(reloaded.getState().items[0]?.params).toEqual(params);
    expect(JSON.parse(storage.dump().get(KEY)!)).toHaveLength(1);
  });

  it('a duplicate name updates that preset instead of adding another', async () => {
    const storage = memory();
    const store = createPresetsStore(storage);
    store.getState().save('Look', params, adjustments);
    const id = store.getState().items[0]!.id;
    store.getState().save('look', params, { ...adjustments, exposure: 1 } as unknown as Adjustments);
    await Promise.resolve();
    expect(store.getState().items).toHaveLength(1);
    expect(store.getState().items[0]!.id).toBe(id);
    expect((store.getState().items[0]!.adjustments as unknown as { exposure: number }).exposure).toBe(1);
  });

  it('renames, overwrites and removes', async () => {
    const storage = memory();
    const store = createPresetsStore(storage);
    store.getState().save('One', params, adjustments);
    const id = store.getState().items[0]!.id;
    store.getState().rename(id, 'Two');
    expect(store.getState().items[0]!.name).toBe('Two');
    const next = { filmStock: 'kodak_ektar_100' } as unknown as FilmParams;
    store.getState().overwrite(id, next, adjustments);
    expect(store.getState().items[0]!.params).toEqual(next);
    store.getState().remove(id);
    await Promise.resolve();
    expect(store.getState().items).toHaveLength(0);
  });

  it('a blank name is refused', () => {
    const store = createPresetsStore(memory());
    store.getState().save('   ', params, adjustments);
    expect(store.getState().items).toHaveLength(0);
  });

  it('corrupt or partial storage is ignored', () => {
    expect(createPresetsStore(memory({ [KEY]: '{nope' })).getState().items).toHaveLength(0);
    const mixed = JSON.stringify([{ name: 'no id', params: {}, adjustments: {} }, { id: 'a', name: 'ok', params: {}, adjustments: {} }]);
    expect(createPresetsStore(memory({ [KEY]: mixed })).getState().items.map((p) => p.name)).toEqual(['ok']);
  });
});
