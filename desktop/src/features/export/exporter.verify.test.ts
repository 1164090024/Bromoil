import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  exportImage: vi.fn(async () => {
    throw new Error('export verification failed (jpeg): JPEG missing EOI');
  }),
}));

vi.mock('../../host/client', () => ({
  host: () => ({ exportImage: mocks.exportImage, transport: { request: vi.fn() } }),
}));
vi.mock('../../platform', () => ({
  baseName: (p: string) => p.split(/[\\/]/).pop() ?? p,
  dirName: (p: string) => p,
  joinPath: (d: string, n: string) => `${d}/${n}`,
  platform: () => ({
    ensureDir: async () => {},
    pathExists: async () => false,
  }),
}));

import { ADJUSTMENTS_DEFAULT } from '@shared/adjustments';
import { GEOMETRY_DEFAULT } from '@shared/geometry';
import { FILM_PARAMS_DEFAULT } from '@shared/params';
import { exportFrame } from './exporter';
import { DEFAULT_RECIPES } from './recipes';

describe('export outcome honesty', () => {
  it('a host verification failure is reported as failed, never written', async () => {
    const outcome = await exportFrame(
      DEFAULT_RECIPES[0]!,
      {
        path: 'C:/photos/a.png',
        session: 's1',
        params: FILM_PARAMS_DEFAULT,
        adjustments: ADJUSTMENTS_DEFAULT,
        geometry: GEOMETRY_DEFAULT,
        native: { width: 64, height: 48 },
      },
      { stock: (id: string) => ({ name: id }) } as never,
      undefined,
    );
    expect(outcome.kind).toBe('failed');
    if (outcome.kind === 'failed') expect(outcome.message).toContain('export verification failed');
  });
});
