// frames.ts — the pixels on the canvas, outside the reactive store (a 45 MP
// frame is 180 MB; the store carries a version number instead).

import type { RgbaImage } from '../host/client';

/**
 * A native render held by the host. No pixels live on the JS heap: the canvas
 * asks the tile module for the source cells it actually displays.
 */
export interface FullFrameTiles {
  session: string;
  width: number;
  height: number;
  tileSize: number;
  token: string;
  colorSpace: string;
}

export const frameImages: {
  /** The latest rendered or cached preview (sRGB-encoded rgba8). */
  print: RgbaImage | null;
  /** The retained native frame, fetched as visible tiles when 1:1 detail is needed. */
  full: FullFrameTiles | null;
  /** The decode as the camera's embedded preview shows it (Original, Before). */
  original: RgbaImage | null;
} = { print: null, full: null, original: null };

export const THUMB_EDGE = 320;

/** rgba8 → a small JPEG blob (for object URLs and the on-disk cache). */
export async function rgbaToBlob(img: RgbaImage, longEdge = THUMB_EDGE): Promise<Blob | null> {
  try {
    const s = Math.min(1, longEdge / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * s));
    const h = Math.max(1, Math.round(img.height * s));
    const src = new ImageData(new Uint8ClampedArray(img.data.buffer as ArrayBuffer, img.data.byteOffset, img.width * img.height * 4), img.width, img.height);
    const bmp = await createImageBitmap(src, { resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' });
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bmp.close();
      return null;
    }
    ctx.drawImage(bmp, 0, 0);
    bmp.close();
    return await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
  } catch {
    return null;
  }
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let out = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) out += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(out);
}

/** rgba8 → a small JPEG object URL (for an <img>). */
export async function rgbaToURL(img: RgbaImage, longEdge = THUMB_EDGE): Promise<string | null> {
  const blob = await rgbaToBlob(img, longEdge);
  return blob ? URL.createObjectURL(blob) : null;
}

export const makeThumbFromPrint = (img: RgbaImage) => rgbaToURL(img);
