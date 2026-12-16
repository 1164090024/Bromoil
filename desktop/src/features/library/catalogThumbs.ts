// catalogThumbs.ts — the Library grid's pictures. The catalog keeps a 320 px
// JPEG beside the database (Catalog/Thumbs/<id>.jpg); a photo without one is
// generated from the host's thumbnail once, encoded here and stored back, so
// the next session opens the grid without asking the engine again.

import { host } from '../../host/client';
import { platform, type CatalogPhoto } from '../../platform';

class CatalogThumbs {
  private urls = new Map<number, string>();
  private pending = new Set<number>();
  private failed = new Set<number>();
  private queue: CatalogPhoto[] = [];
  private running = 0;
  private listeners = new Set<() => void>();

  get(photo: CatalogPhoto): string | null {
    if (photo.missing) return null;
    const url = this.urls.get(photo.id);
    if (url) return url;
    if (!this.pending.has(photo.id) && !this.failed.has(photo.id)) {
      this.pending.add(photo.id);
      this.queue.push(photo);
      this.pump();
    }
    return null;
  }

  onChange(cb: () => void) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  /** A scan or refresh may have made a thumbnail available: drop old failures. */
  clearFailed() {
    this.failed.clear();
  }

  private emit() {
    for (const l of this.listeners) l();
  }

  private pump() {
    while (this.running < 2 && this.queue.length) {
      const photo = this.queue.shift()!;
      this.running++;
      void this.load(photo)
        .catch(() => this.failed.add(photo.id))
        .finally(() => {
          this.pending.delete(photo.id);
          this.running--;
          this.emit();
          this.pump();
        });
    }
  }

  private async load(photo: CatalogPhoto): Promise<void> {
    if (photo.thumb) {
      const buf = await platform().catalogThumb(photo.id);
      if (buf && buf.byteLength) {
        this.set(photo.id, new Blob([buf], { type: 'image/jpeg' }));
        return;
      }
    }
    const img = await host().thumbnail(photo.path, 320);
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no 2D canvas');
    ctx.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
    if (!blob) throw new Error('the thumbnail could not be encoded');
    this.set(photo.id, blob);
    void platform()
      .catalogStoreThumb(photo.id, 'jpg', await toBase64(blob))
      .catch(() => {});
  }

  private set(id: number, blob: Blob) {
    const old = this.urls.get(id);
    if (old) URL.revokeObjectURL(old);
    this.urls.set(id, URL.createObjectURL(blob));
  }
}

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let out = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    out += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(out);
}

export const catalogThumbs = new CatalogThumbs();
