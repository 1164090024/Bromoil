// thumbs.ts — the filmstrip's pictures: the on-disk thumbnail cache, else the
// host's `thumbnail` (the embedded preview) encoded once and stored back. Once
// the frame has been printed in this session its print replaces it. Uncropped
// on purpose (ARCHITECTURE §7.7): each surface applies geometry.

import { host } from '../host/client';
import { platform, type FileEntry, type FileStamp } from '../platform';
import { THUMB_EDGE, blobToBase64, rgbaToBlob } from './frames';

interface Entry {
  url: string;
  print: boolean;
}

const MAX_CONCURRENT = 2;

class ThumbCache {
  private map = new Map<string, Entry>();
  private queue: string[] = [];
  private pending = new Set<string>();
  private running = 0;
  private listeners = new Set<() => void>();
  private failed = new Set<string>();
  /** Folder-listing stamps so cache lookups never stat an SMB photo. */
  private stamps = new Map<string, FileStamp>();
  /** Bumped on reset so results from the old folder cannot repopulate the map. */
  private generation = 0;

  setStamps(files: readonly FileEntry[]) {
    this.stamps.clear();
    for (const f of files) this.stamps.set(f.path, { size: f.size, mtime_ns: f.mtime_ns });
  }

  get(path: string): string | null {
    const e = this.map.get(path);
    if (e) return e.url;
    if (!this.pending.has(path) && !this.failed.has(path)) {
      this.pending.add(path);
      this.queue.push(path);
      this.pump();
    }
    return null;
  }

  setPrint(path: string, url: string) {
    const old = this.map.get(path);
    if (old && old.url !== url) URL.revokeObjectURL(old.url);
    this.map.set(path, { url, print: true });
    this.emit();
  }

  reset() {
    this.generation++;
    for (const e of this.map.values()) URL.revokeObjectURL(e.url);
    this.map.clear();
    this.queue = [];
    this.pending.clear();
    this.failed.clear();
    this.stamps.clear();
  }

  onChange(cb: () => void) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private emit() {
    for (const l of this.listeners) l();
  }

  private pump() {
    while (this.running < MAX_CONCURRENT && this.queue.length) {
      const path = this.queue.shift()!;
      const gen = this.generation;
      const stamp = this.stamps.get(path);
      this.running++;
      void (async () => {
        let url: string | null = null;
        try {
          const cached = await platform().thumbCacheRead(path, stamp).catch(() => new ArrayBuffer(0));
          if (gen !== this.generation) return;
          const bytes = cached ? new Uint8Array(cached) : null;
          const validJpeg = !!bytes && bytes.byteLength > 2 && bytes[0] === 0xff && bytes[1] === 0xd8;
          if (validJpeg) {
            url = URL.createObjectURL(new Blob([bytes!], { type: 'image/jpeg' }));
          } else {
            const img = await host().thumbnail(path, THUMB_EDGE);
            if (gen !== this.generation) return;
            const blob = await rgbaToBlob(img, THUMB_EDGE);
            if (gen !== this.generation) return;
            if (blob) {
              url = URL.createObjectURL(blob);
              void blobToBase64(blob)
                .then((b64) => platform().thumbCacheWrite(path, b64, stamp))
                .catch(() => {});
            }
          }
          if (url && !this.map.get(path)?.print) {
            const old = this.map.get(path);
            if (old && old.url !== url) URL.revokeObjectURL(old.url);
            this.map.set(path, { url, print: false });
          } else {
            if (url) URL.revokeObjectURL(url);
            if (!url) this.failed.add(path);
          }
        } catch {
          if (gen === this.generation) this.failed.add(path);
        } finally {
          if (gen === this.generation) this.pending.delete(path);
          this.running--;
          this.emit();
          this.pump();
        }
      })();
    }
  }
}

export const thumbs = new ThumbCache();
