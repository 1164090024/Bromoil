// previewCache.ts — a small LRU of rendered previews, keyed by the exact
// parameters/decode/masks/file identity that produced them. Switching back to
// a film/paper/preset (or re-opening a frame) shows the cached preview at once
// while the host still renders the authoritative replacement. Full-resolution
// frames are too large for this cache and are rejected by the byte budget.

import type { RgbaImage } from '../host/client';
import type { FilmParams } from '@shared/params';
import type { DecodeSettings } from '@shared/sidecar';
import type { MaskLayer } from '@shared/masks';

export interface FrameStamp {
  path: string;
  size: number;
  mtime_ms: number;
}

export const PREVIEW_CACHE_MAX_BYTES = 48 * 1024 * 1024;
export const PREVIEW_CACHE_MAX_ENTRIES = 8;

export function previewCacheKey(
  path: string | null,
  frames: readonly FrameStamp[],
  params: FilmParams,
  decode: DecodeSettings,
  masks: MaskLayer[],
): string {
  if (!path) return '';
  const f = frames.find((x) => x.path === path);
  const stamp = f ? `${f.size}:${f.mtime_ms}` : '';
  return `${path}|${stamp}|${JSON.stringify(params)}|${JSON.stringify(decode)}|${JSON.stringify(masks)}`;
}

export class PreviewCache {
  private entries = new Map<string, { image: RgbaImage; bytes: number }>();
  private bytes = 0;

  constructor(
    private readonly maxBytes = PREVIEW_CACHE_MAX_BYTES,
    private readonly maxEntries = PREVIEW_CACHE_MAX_ENTRIES,
  ) {}

  get(key: string): RgbaImage | null {
    if (!key) return null;
    const e = this.entries.get(key);
    if (!e) return null;
    // Refresh recency.
    this.entries.delete(key);
    this.entries.set(key, e);
    return e.image;
  }

  set(key: string, image: RgbaImage): void {
    if (!key) return;
    const bytes = image.data.byteLength;
    if (bytes > this.maxBytes) return;
    const old = this.entries.get(key);
    if (old) {
      this.bytes -= old.bytes;
      this.entries.delete(key);
    }
    this.entries.set(key, { image, bytes });
    this.bytes += bytes;
    while (this.entries.size > this.maxEntries || this.bytes > this.maxBytes) {
      const first = this.entries.entries().next().value as [string, { image: RgbaImage; bytes: number }] | undefined;
      if (!first) break;
      this.entries.delete(first[0]);
      this.bytes -= first[1].bytes;
    }
  }

  clear(): void {
    this.entries.clear();
    this.bytes = 0;
  }

  get size(): number {
    return this.entries.size;
  }

  get totalBytes(): number {
    return this.bytes;
  }
}

export const previewCache = new PreviewCache();
