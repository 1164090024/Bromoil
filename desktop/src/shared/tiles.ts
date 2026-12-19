// tiles.ts — which native-resolution cells of the source are on screen.
// Pure geometry: the canvas uses it to request only visible tiles, and the
// unit tests pin the viewport → source-cell mapping.

import { sourcePoint, type Geometry } from './geometry';

/** GPU layers in the tile array texture. 16 × 1K covers a 5K viewport. */
export const TILE_SLOTS = 16;

export interface TileCell {
  cx: number;
  cy: number;
  key: string;
}

export interface TileView {
  viewport: { width: number; height: number };
  offset: { x: number; y: number };
  outSize: { width: number; height: number };
  display: Geometry;
  native: { width: number; height: number };
}

const key = (cx: number, cy: number) => `${cx},${cy}`;

/** Source-pixel bounds (x0,y0)-(x1,y1) visible in the canvas, or null. */
export function visibleSourceBounds(view: TileView): { x0: number; y0: number; x1: number; y1: number } | null {
  const { viewport, offset, outSize } = view;
  if (outSize.width <= 0 || outSize.height <= 0) return null;
  // Clip the viewport rectangle to the output rectangle before mapping.
  const u0 = Math.max(0, (0 - offset.x) / outSize.width);
  const u1 = Math.min(1, (viewport.width - offset.x) / outSize.width);
  const v0 = Math.max(0, (0 - offset.y) / outSize.height);
  const v1 = Math.min(1, (viewport.height - offset.y) / outSize.height);
  if (u0 >= u1 || v0 >= v1) return null;
  let minX = 1, minY = 1, maxX = 0, maxY = 0;
  for (const [u, v] of [
    [u0, v0],
    [u1, v0],
    [u1, v1],
    [u0, v1],
  ] as const) {
    const p = sourcePoint(view.display, { x: u, y: v }, view.native);
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  minX = Math.min(1, Math.max(0, minX));
  maxX = Math.min(1, Math.max(0, maxX));
  minY = Math.min(1, Math.max(0, minY));
  maxY = Math.min(1, Math.max(0, maxY));
  if (minX >= maxX || minY >= maxY) return null;
  return {
    x0: minX * view.native.width,
    y0: minY * view.native.height,
    x1: maxX * view.native.width,
    y1: maxY * view.native.height,
  };
}

/**
 * Cells intersecting the visible source area, nearest the viewport centre
 * first. At most `maxSlots` are returned; the shader falls back to the
 * preview for every cell without a slot.
 */
export function visibleTileCells(
  view: TileView,
  width: number,
  height: number,
  tileSize: number,
  maxSlots = TILE_SLOTS,
): TileCell[] {
  if (!(tileSize > 0) || !(width > 0) || !(height > 0)) return [];
  const b = visibleSourceBounds(view);
  if (!b) return [];
  const cols = Math.ceil(width / tileSize);
  const rows = Math.ceil(height / tileSize);
  const cx0 = Math.min(cols - 1, Math.max(0, Math.floor(b.x0 / tileSize)));
  const cy0 = Math.min(rows - 1, Math.max(0, Math.floor(b.y0 / tileSize)));
  const cx1 = Math.min(cols - 1, Math.max(0, Math.floor((b.x1 - 1e-4) / tileSize)));
  const cy1 = Math.min(rows - 1, Math.max(0, Math.floor((b.y1 - 1e-4) / tileSize)));
  const midX = (b.x0 + b.x1) / 2 / tileSize;
  const midY = (b.y0 + b.y1) / 2 / tileSize;
  const out: { cell: TileCell; d: number }[] = [];
  for (let cy = cy0; cy <= cy1; cy++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      const dx = cx + 0.5 - midX;
      const dy = cy + 0.5 - midY;
      out.push({ cell: { cx, cy, key: key(cx, cy) }, d: dx * dx + dy * dy });
    }
  }
  out.sort((a, b) => a.d - b.d || a.cell.cy - b.cell.cy || a.cell.cx - b.cell.cx);
  return out.slice(0, maxSlots).map((x) => x.cell);
}
