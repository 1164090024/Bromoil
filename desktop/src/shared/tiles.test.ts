import { describe, expect, it } from 'vitest';
import { GEOMETRY_DEFAULT } from './geometry';
import { TILE_SLOTS, visibleTileCells, visibleSourceBounds, type TileView } from './tiles';

function view(partial: Partial<TileView> = {}): TileView {
  return {
    viewport: { width: 2000, height: 1200 },
    offset: { x: 0, y: 0 },
    outSize: { width: 6000, height: 4000 },
    display: GEOMETRY_DEFAULT,
    native: { width: 6000, height: 4000 },
    ...partial,
  };
}

describe('visible tiles', () => {
  it('selects only the cells under the viewport at 100 %', () => {
    const cells = visibleTileCells(view(), 6000, 4000, 1024);
    expect(cells.map((c) => c.key).sort()).toEqual(['0,0', '0,1', '1,0', '1,1']);
  });

  it('moves the cell selection when panned', () => {
    const cells = visibleTileCells(view({ offset: { x: -3100, y: -1700 } }), 6000, 4000, 1024);
    expect(cells.map((c) => c.key).sort()).toEqual(['3,1', '3,2', '4,1', '4,2']);
  });

  it('returns nothing when the picture is outside the viewport', () => {
    expect(visibleTileCells(view({ offset: { x: 4000, y: 0 } }), 6000, 4000, 1024)).toEqual([]);
    expect(visibleSourceBounds(view({ offset: { x: 4000, y: 0 } }))).toBeNull();
  });

  it('clamps edge cells and respects the slot limit', () => {
    const cells = visibleTileCells(
      view({ viewport: { width: 5000, height: 5000 }, offset: { x: 0, y: 0 }, outSize: { width: 6000, height: 6000 }, native: { width: 6000, height: 6000 } }),
      6000,
      6000,
      1024,
      6,
    );
    expect(cells).toHaveLength(6);
    expect(cells.every((c) => c.cx <= 5 && c.cy <= 5)).toBe(true);
    expect(new Set(cells.map((c) => c.key)).size).toBe(6);
    expect(TILE_SLOTS).toBe(16);
  });

  it('covers rotated views with source-space cells', () => {
    const cells = visibleTileCells(
      view({ display: { ...GEOMETRY_DEFAULT, quarterTurns: 1 }, outSize: { width: 4000, height: 6000 }, viewport: { width: 2000, height: 2000 } }),
      6000,
      4000,
      1024,
    );
    expect(cells.length).toBeGreaterThan(0);
    expect(cells.every((c) => c.cx >= 0 && c.cx <= 5 && c.cy >= 0 && c.cy <= 3)).toBe(true);
  });
});
