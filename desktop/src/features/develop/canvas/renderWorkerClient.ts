// renderWorkerClient.ts — main-thread handle for the GL worker.
//
// Pixel uploads, tile array-texture uploads, draws, renderOutput readbacks and
// pixel sampling stay in the worker (see renderWorker.ts). This client sends
// compact state messages, transfers tile buffers to the worker zero-copy and
// collects the small results. Everything here is asynchronous and off the
// render GL path, so a slow draw or readback never blocks React/pointer work.

import { recordSpan } from '@shared/perfTrace';
import { host } from '../../../host/client';
import type { RgbaImage } from '../../../host/client';
import type { DrawState } from './glRenderer';
import type { TileSource, WorkerRequest, WorkerResponse } from './renderProtocol';

export function workerRenderSupported(): boolean {
  if (typeof window === 'undefined' || typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof HTMLCanvasElement === 'undefined') return false;
  if (!('transferControlToOffscreen' in HTMLCanvasElement.prototype)) return false;
  try {
    // Debug / harness escape hatch for the main-thread fallback.
    if (window.localStorage?.getItem('bromoil.renderWorker') === 'off') return false;
  } catch {
    /* storage blocked: keep the worker */
  }
  return true;
}

export class RenderWorkerClient {
  private worker: Worker;
  private disposed = false;
  private nextId = 1;
  private pendingOutput = new Map<number, (px: Uint8Array | null) => void>();
  private pendingSample = new Map<number, (rgb: [number, number, number] | null) => void>();
  readonly ready: Promise<void>;

  constructor(canvas: HTMLCanvasElement) {
    this.worker = new Worker(new URL('./renderWorker.ts', import.meta.url), { type: 'module', name: 'bromoil-render' });
    let settle!: { resolve: () => void; reject: (e: Error) => void };
    this.ready = new Promise<void>((resolve, reject) => {
      settle = { resolve, reject };
    });
    let ready = false;
    this.worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
      const msg = ev.data;
      switch (msg.type) {
        case 'ready':
          ready = true;
          settle.resolve();
          break;
        case 'initError':
          settle.reject(new Error(msg.message));
          break;
        case 'output': {
          const done = this.pendingOutput.get(msg.id);
          this.pendingOutput.delete(msg.id);
          done?.(new Uint8Array(msg.data));
          break;
        }
        case 'outputError': {
          const done = this.pendingOutput.get(msg.id);
          this.pendingOutput.delete(msg.id);
          done?.(null);
          break;
        }
        case 'sample': {
          const done = this.pendingSample.get(msg.id);
          this.pendingSample.delete(msg.id);
          done?.(msg.rgb);
          break;
        }
        case 'tileRequest':
          if (this.disposed) break;
          for (const cell of msg.cells) {
            const t0 = performance.now();
            void host()
              .tile(msg.session, msg.token, cell.x, cell.y, cell.width, cell.height)
              .then((img) => {
                recordSpan('surface.tile', performance.now() - t0, { bytes: img.width * img.height * 4 });
                if (this.disposed) return;
                const data = img.data;
                const buffer = data.buffer as ArrayBuffer;
                // The tile reply owns its backing buffer; transfer it whole
                // with the exact view range so no 4 MB copy happens on the UI thread.
                this.worker.postMessage(
                  {
                    type: 'tile',
                    token: msg.token,
                    cx: cell.cx,
                    cy: cell.cy,
                    x: img.x,
                    y: img.y,
                    width: img.width,
                    height: img.height,
                    buffer,
                    byteOffset: data.byteOffset,
                    byteLength: data.byteLength,
                  } satisfies WorkerRequest,
                  [buffer],
                );
              })
              .catch(() => {
                if (!this.disposed) this.worker.postMessage({ type: 'tileFailed', token: msg.token, cx: cell.cx, cy: cell.cy } satisfies WorkerRequest);
              });
          }
          break;
      }
    };
    this.worker.onerror = (ev) => {
      if (!ready) settle.reject(new Error(ev.message || 'render worker failed to start'));
      else if (!this.disposed) console.error('render worker error', ev.message);
    };
    const offscreen = canvas.transferControlToOffscreen();
    this.post({ type: 'init', canvas: offscreen }, [offscreen]);
  }

  private post(msg: WorkerRequest, transfer?: Transferable[]) {
    if (this.disposed) return;
    if (transfer) this.worker.postMessage(msg, transfer);
    else this.worker.postMessage(msg);
  }

  setImage(slot: 'print' | 'original', image: RgbaImage | null) {
    const t0 = performance.now();
    const bytes = image ? image.width * image.height * 4 : 0;
    this.post({
      type: 'image',
      slot,
      image: image ? { width: image.width, height: image.height, data: image.data } : null,
    });
    if (bytes > 0) recordSpan('surface.image', performance.now() - t0, { bytes, slot });
  }

  draw(state: DrawState, full: TileSource | null, allowTiles: boolean, wantNative: boolean) {
    this.post({ type: 'draw', state, full, allowTiles, wantNative });
  }

  clear() {
    this.post({ type: 'clear' });
  }

  output(state: DrawState, width: number, height: number): Promise<Uint8Array | null> {
    if (this.disposed) return Promise.resolve(null);
    const id = this.nextId++;
    const t0 = performance.now();
    return new Promise((resolve) => {
      this.pendingOutput.set(id, (px) => {
        recordSpan('surface.output', performance.now() - t0, { width, height });
        resolve(px);
      });
      this.post({ type: 'output', id, state, width, height });
    });
  }

  sample(x: number, y: number): Promise<[number, number, number] | null> {
    if (this.disposed) return Promise.resolve(null);
    const id = this.nextId++;
    return new Promise((resolve) => {
      this.pendingSample.set(id, resolve);
      this.post({ type: 'sample', id, x, y });
    });
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const done of this.pendingOutput.values()) done(null);
    this.pendingOutput.clear();
    for (const done of this.pendingSample.values()) done(null);
    this.pendingSample.clear();
    this.worker.terminate();
  }
}
