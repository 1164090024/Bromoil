// exporter.ts — write the open frame through a recipe (`Export/Exporter.swift`).
//
// The file is the canvas's frame (trap 33): the engine's print, Layer 2, then
// the geometry. With the host's `write_image` (PROTOCOL-REQUESTS R1) the app
// renders `full` as rgba16 in the recipe's space, grades and crops it here —
// the same arithmetic as the canvas shader (`layer2Pixel`, `sourcePoint`) —
// and hands the pixels to the host, which embeds the ICC profile and lands
// the file whole. Without it, `export_image` writes the engine's print and the
// page says that the crop and the grade are not in the file.

import { type Adjustments, PROPHOTO_MID_GREY, SRGB_MID_GREY, curveTables, isNeutral, layer2PixelOut, layer2Uniforms } from '@shared/adjustments';
import { type Geometry, isIdentity, outputSize, sourcePoint } from '@shared/geometry';
import type { FilmParams } from '@shared/params';
import type { StockCatalog } from '@shared/stocks';
import { host } from '../../host/client';
import { baseName, dirName, joinPath, platform } from '../../platform';
import { type ExportRecipe, extensionOf, hostFormat, resolveTarget, stem, stockToken } from './recipes';

export interface FrameToExport {
  path: string;
  session: string;
  params: FilmParams;
  adjustments: Adjustments;
  geometry: Geometry;
  native: { width: number; height: number };
  dateTaken?: string;
}

export type ExportOutcome =
  | { kind: 'written'; path: string; width: number; height: number; carriesEdits: boolean }
  | { kind: 'skipped'; path: string }
  | { kind: 'failed'; message: string };

export function hostWrites(methods: readonly string[] | undefined): boolean {
  return !!methods?.includes('write_image');
}

export async function targetFor(r: ExportRecipe, f: FrameToExport, catalog: StockCatalog) {
  const dir0 = r.folder.kind === 'fixed' ? r.folder.path : dirName(f.path);
  const dir = r.subfolder.trim() ? joinPath(dir0, r.subfolder.trim()) : dir0;
  const name = baseName(f.path).replace(/\.[^.]+$/, '');
  const date = f.dateTaken ? new Date(f.dateTaken) : new Date();
  const base = stem(r, {
    originalName: name,
    filmStock: stockToken(catalog.stock(f.params.filmStock)?.name ?? f.params.filmStock),
    printStock: f.params.scanFilm ? 'Scan' : stockToken(catalog.stock(f.params.printStock)?.name ?? f.params.printStock),
    date: Number.isFinite(date.getTime()) ? date : new Date(),
  });
  return { dir, base };
}

/**
 * The file's pixels: the print (rgba16) → geometry → Layer 2, at `out` size.
 *
 * `sourcePoint` is affine in the output coordinate, so the per-pixel map is
 * folded into two increments instead of two object allocations per pixel; the
 * identity + neutral case is a direct copy. This is the full-resolution export
 * path (tens of millions of pixels), so the inner loop allocates nothing.
 */
export function filePixels(
  src: Uint16Array,
  srcSize: { width: number; height: number },
  g: Geometry,
  a: Adjustments,
  out: { width: number; height: number },
  midGrey: number,
): Uint16Array {
  const u = layer2Uniforms(a, midGrey);
  const tables = u.curvesActive ? curveTables(a.curves) : null;
  const W = srcSize.width;
  const H = srcSize.height;
  const OW = out.width;
  const OH = out.height;
  const res = new Uint16Array(OW * OH * 4);
  const k = 1 / 65535;
  const neutral = !u.enabled || isNeutral(a);

  if (neutral && isIdentity(g) && OW === W && OH === H) {
    const total = W * H * 4;
    for (let i = 0; i < total; i += 4) {
      res[i] = Math.round(src[i]! * k * 65535);
      res[i + 1] = Math.round(src[i + 1]! * k * 65535);
      res[i + 2] = Math.round(src[i + 2]! * k * 65535);
      res[i + 3] = 65535;
    }
    return res;
  }

  const p00 = sourcePoint(g, { x: 0, y: 0 }, srcSize);
  const p10 = sourcePoint(g, { x: 1, y: 0 }, srcSize);
  const p01 = sourcePoint(g, { x: 0, y: 1 }, srcSize);
  const ax = (p10.x - p00.x) / OW;
  const bx = (p01.x - p00.x) / OH;
  const ay = (p10.y - p00.y) / OW;
  const by = (p01.y - p00.y) / OH;
  const xBase = p00.x + ax * 0.5 + bx * 0.5;
  const yBase = p00.y + ay * 0.5 + by * 0.5;
  const pixel: [number, number, number] = [0, 0, 0];

  for (let y = 0; y < OH; y++) {
    const rowX = xBase + bx * y;
    const rowY = yBase + by * y;
    const outRow = y * OW;
    for (let x = 0; x < OW; x++) {
      const sxn = rowX + ax * x;
      const syn = rowY + ay * x;
      const fxRaw = sxn * W - 0.5;
      const fx = fxRaw < 0 ? 0 : fxRaw > W - 1 ? W - 1 : fxRaw;
      const fyRaw = syn * H - 0.5;
      const fy = fyRaw < 0 ? 0 : fyRaw > H - 1 ? H - 1 : fyRaw;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const x1 = Math.min(x0 + 1, W - 1);
      const y1 = Math.min(y0 + 1, H - 1);
      const tx = fx - x0;
      const ty = fy - y0;
      const tx0 = 1 - tx;
      const ty0 = 1 - ty;
      const row0 = y0 * W;
      const row1 = y1 * W;
      const i00 = (row0 + x0) * 4;
      const i01 = (row0 + x1) * 4;
      const i10 = (row1 + x0) * 4;
      const i11 = (row1 + x1) * 4;
      const r = ((src[i00]! * tx0 + src[i01]! * tx) * ty0 + (src[i10]! * tx0 + src[i11]! * tx) * ty) * k;
      const gg = ((src[i00 + 1]! * tx0 + src[i01 + 1]! * tx) * ty0 + (src[i10 + 1]! * tx0 + src[i11 + 1]! * tx) * ty) * k;
      const b = ((src[i00 + 2]! * tx0 + src[i01 + 2]! * tx) * ty0 + (src[i10 + 2]! * tx0 + src[i11 + 2]! * tx) * ty) * k;
      let ro = r;
      let go = gg;
      let bo = b;
      if (!neutral) {
        layer2PixelOut(r, gg, b, u, tables, sxn, syn, pixel);
        ro = pixel[0];
        go = pixel[1];
        bo = pixel[2];
      }
      const o = (outRow + x) * 4;
      res[o] = Math.round(ro * 65535);
      res[o + 1] = Math.round(go * 65535);
      res[o + 2] = Math.round(bo * 65535);
      res[o + 3] = 65535;
    }
  }
  return res;
}

export function outputFor(r: ExportRecipe, g: Geometry, native: { width: number; height: number }) {
  const o = outputSize(g, native);
  if (!r.longEdge || r.longEdge >= Math.max(o.width, o.height)) return o;
  const k = r.longEdge / Math.max(o.width, o.height);
  return { width: Math.max(1, Math.round(o.width * k)), height: Math.max(1, Math.round(o.height * k)) };
}

export async function exportFrame(r: ExportRecipe, f: FrameToExport, catalog: StockCatalog, methods: readonly string[] | undefined): Promise<ExportOutcome> {
  try {
    const { dir, base } = await targetFor(r, f, catalog);
    await platform().ensureDir(dir);
    const target = await resolveTarget(dir, base, extensionOf(r), r.existing, (p) => platform().pathExists(p), joinPath);
    if (!target) return { kind: 'skipped', path: joinPath(dir, `${base}.${extensionOf(r)}`) };
    if (r.format === 'di') {
      const res = await host().exportDi(f.session, f.params.printStock, target.path);
      return { kind: 'written', path: res.path, width: 0, height: 0, carriesEdits: false };
    }
    const edited = !isIdentity(f.geometry) || (f.adjustments.enabled && !isNeutral(f.adjustments));
    if (hostWrites(methods)) {
      const display = r.colorSpace === 'sRGB' ? 'srgb' : r.colorSpace;
      const rr = await host().transport.request(
        'render',
        { session: f.session, tier: 'full', format: 'rgba16', display },
        { timeoutMs: 1_800_000 },
      );
      const info = rr.result.image as { width: number; height: number; row_bytes: number };
      const src = new Uint16Array(rr.payload.buffer.slice(rr.payload.byteOffset, rr.payload.byteOffset + info.width * info.height * 8));
      const out = outputFor(r, f.geometry, { width: info.width, height: info.height });
      const midGrey = r.colorSpace === 'prophoto' ? PROPHOTO_MID_GREY : SRGB_MID_GREY;
      const px = filePixels(src, { width: info.width, height: info.height }, f.geometry, f.adjustments, out, midGrey);
      const w = await host().transport.request(
        'write_image',
        {
          path: target.path,
          format: hostFormat(r),
          quality: r.format === 'jpeg' ? r.quality : undefined,
          color_space: r.colorSpace,
          width: out.width,
          height: out.height,
          overwrite: target.overwrite,
          source_path: f.path,
        },
        { payload: new Uint8Array(px.buffer), timeoutMs: 600_000 },
      );
      return { kind: 'written', path: String(w.result.path), width: out.width, height: out.height, carriesEdits: true };
    }
    const res = await host().exportImage({
      session: f.session,
      path: target.path,
      format: hostFormat(r),
      quality: r.format === 'jpeg' ? r.quality : undefined,
      color_space: r.colorSpace,
      long_edge: r.longEdge || undefined,
      overwrite: target.overwrite,
    });
    return { kind: 'written', path: res.path, width: res.width, height: res.height, carriesEdits: !edited };
  } catch (e) {
    return { kind: 'failed', message: (e as Error).message };
  }
}

export async function exportCube(printStock: string, suggested: string): Promise<string | null> {
  const p = await platform().pickSave('Export .cube', suggested, 'cube');
  if (!p) return null;
  const r = await host().exportCube(printStock, p);
  return r.path;
}
