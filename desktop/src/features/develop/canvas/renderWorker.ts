// renderWorker.ts — the canvas GL surface on its own thread.
//
// Everything expensive on the GPU path happens here: OffscreenCanvas WebGL2
// context creation, preview/original texture uploads, tile array texture
// uploads, draw calls, renderOutput readback and PBO pixel sampling. The UI
// thread only sends draw state and receives small results (or a compact
// output image), so pointer/React/animation work is no longer queued behind
// driver calls or readbacks.

import { TILE_SLOTS, visibleTileCells } from '@shared/tiles';
import { GLRenderer, type DrawState, type TileUpload } from './glRenderer';
import type { TileCellRequest, TileSource, WorkerRequest, WorkerResponse } from './renderProtocol';

type DrawMessage = Extract<WorkerRequest, { type: 'draw' }>;

interface Tel {
  postMessage(message: WorkerResponse, transfer?: Transferable[]): void;
}

const scope = self as unknown as Tel & { onmessage: ((ev: MessageEvent<WorkerRequest>) => void) | null };

const TILE_CACHE_LIMIT = TILE_SLOTS + 8;

let renderer: GLRenderer | null = null;
let canvas: OffscreenCanvas | null = null;
let lastDraw: DrawMessage | null = null;

let tileToken = '';
let tileCache = new Map<string, { x: number; y: number; width: number; height: number; data: Uint8Array }>();
const tileSlots: Array<{ key: string; cx: number; cy: number } | null> = Array.from({ length: TILE_SLOTS }, () => null);
const tileInflight = new Set<string>();
const tileFailed = new Set<string>();

let pendingSample: { id: number; x: number; y: number } | null = null;
let queuedSample: { id: number; x: number; y: number } | null = null;

function resetTileState() {
  tileToken = '';
  tileCache = new Map();
  tileSlots.fill(null);
  tileInflight.clear();
  tileFailed.clear();
}

function getCachedTile(key: string) {
  const t = tileCache.get(key);
  if (!t) return undefined;
  // LRU refresh.
  tileCache.delete(key);
  tileCache.set(key, t);
  return t;
}

function reconcileSlots(cells: { key: string; cx: number; cy: number }[]) {
  const wanted = new Set(cells.map((c) => c.key));
  for (let i = 0; i < tileSlots.length; i++) {
    const slot = tileSlots[i];
    if (slot && !wanted.has(slot.key)) tileSlots[i] = null;
  }
  for (const cell of cells) {
    if (tileSlots.some((s) => s?.key === cell.key)) continue;
    const free = tileSlots.findIndex((s) => s === null);
    if (free < 0) break;
    tileSlots[free] = { key: cell.key, cx: cell.cx, cy: cell.cy };
  }
}

/** Keep the OffscreenCanvas backing store matched to the device viewport. */
function syncCanvasSize(state: DrawState) {
  if (!canvas) return;
  const w = Math.max(1, Math.round(state.viewport.width));
  const h = Math.max(1, Math.round(state.viewport.height));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
}

function updateTiles(msg: DrawMessage) {
  if (!renderer) return;
  const full: TileSource | null = msg.full;
  if (!full) {
    if (tileToken) {
      resetTileState();
      renderer.syncTiles(null, []);
    }
    return;
  }
  const meta = { token: full.token, width: full.width, height: full.height, tileSize: full.tileSize };
  if (tileToken !== full.token) {
    resetTileState();
    tileToken = full.token;
    renderer.syncTiles(meta, []);
  }
  // A gesture keeps the already-loaded cells; main sends allowTiles again
  // after the quiet settle and only then requests/upload missing cells.
  if (!msg.wantNative || !msg.allowTiles) return;

  const view = {
    viewport: msg.state.viewport,
    offset: msg.state.offset,
    outSize: msg.state.outSize,
    display: msg.state.display,
    native: msg.state.sourceSize,
  };
  const cells = visibleTileCells(view, full.width, full.height, full.tileSize, TILE_SLOTS);
  reconcileSlots(cells);

  const uploads: TileUpload[] = [];
  const requests: TileCellRequest[] = [];
  for (let layer = 0; layer < tileSlots.length; layer++) {
    const slot = tileSlots[layer];
    if (!slot) continue;
    const cached = getCachedTile(slot.key);
    if (cached) {
      uploads.push({
        layer,
        key: `${full.token}:${slot.key}`,
        x: cached.x,
        y: cached.y,
        width: cached.width,
        height: cached.height,
        data: cached.data,
      });
      continue;
    }
    if (tileInflight.has(slot.key) || tileFailed.has(slot.key)) continue;
    tileInflight.add(slot.key);
    const x = slot.cx * full.tileSize;
    const y = slot.cy * full.tileSize;
    requests.push({
      cx: slot.cx,
      cy: slot.cy,
      x,
      y,
      width: Math.min(full.tileSize, full.width - x),
      height: Math.min(full.tileSize, full.height - y),
    });
  }
  renderer.syncTiles(meta, uploads);
  if (requests.length) {
    scope.postMessage({ type: 'tileRequest', session: full.session, token: full.token, cells: requests });
  }
}

function renderDraw(msg: DrawMessage) {
  if (!renderer) return;
  syncCanvasSize(msg.state);
  updateTiles(msg);
  renderer.draw(msg.state);
}

function pollSample() {
  if (!renderer) return;
  const current = pendingSample;
  let result: { rgb: [number, number, number] } | 'pending' | null = null;
  if (current) {
    result = renderer.pollSample();
    if (result === 'pending') {
      setTimeout(pollSample, 16);
      return;
    }
  }
  if (current) scope.postMessage({ type: 'sample', id: current.id, rgb: result && result.rgb ? result.rgb : null });
  pendingSample = null;
  if (queuedSample) {
    const next = queuedSample;
    queuedSample = null;
    startSample(next);
  }
}

function startSample(req: { id: number; x: number; y: number }) {
  if (!renderer) {
    scope.postMessage({ type: 'sample', id: req.id, rgb: null });
    return;
  }
  const gl = renderer.gl;
  const px = Math.round(req.x);
  const py = Math.round(req.y);
  if (px < 0 || py < 0 || px >= gl.drawingBufferWidth || py >= gl.drawingBufferHeight) {
    scope.postMessage({ type: 'sample', id: req.id, rgb: null });
    return;
  }
  if (pendingSample) {
    queuedSample = req;
    return;
  }
  pendingSample = req;
  if (!renderer.queueSample(req.x, req.y)) {
    // A fence from an earlier request is still pending; retry next tick.
    setTimeout(() => {
      if (!renderer || !pendingSample) return;
      if (renderer.queueSample(pendingSample.x, pendingSample.y)) {
        setTimeout(pollSample, 16);
      } else {
        scope.postMessage({ type: 'sample', id: pendingSample.id, rgb: null });
        pendingSample = null;
      }
    }, 16);
    return;
  }
  setTimeout(pollSample, 16);
}

scope.onmessage = (ev: MessageEvent<WorkerRequest>) => {
  const msg = ev.data;
  if (msg.type === 'init') {
    try {
      canvas = msg.canvas;
      renderer = new GLRenderer(canvas);
      scope.postMessage({ type: 'ready' });
    } catch (e) {
      scope.postMessage({ type: 'initError', message: (e as Error).message });
    }
    return;
  }
  if (!renderer) return;
  switch (msg.type) {
    case 'image':
      if (msg.slot === 'print') renderer.setImage(msg.image);
      else renderer.setOriginal(msg.image);
      break;
    case 'draw':
      lastDraw = msg;
      renderDraw(msg);
      break;
    case 'clear': {
      resetTileState();
      lastDraw = null;
      renderer.syncTiles(null, []);
      const gl = renderer.gl;
      if (canvas) syncCanvasSize({ viewport: { width: canvas.width, height: canvas.height } } as DrawState);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      // Matches --ground (0x07/255).
      gl.clearColor(0x07 / 255, 0x07 / 255, 0x07 / 255, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      break;
    }
    case 'tile': {
      if (msg.token !== tileToken) break;
      const key = `${msg.cx},${msg.cy}`;
      tileInflight.delete(key);
      const data = new Uint8Array(msg.buffer, msg.byteOffset, msg.byteLength);
      tileCache.set(key, { x: msg.x, y: msg.y, width: msg.width, height: msg.height, data });
      while (tileCache.size > TILE_CACHE_LIMIT) {
        const oldest = tileCache.keys().next().value as string | undefined;
        if (oldest === undefined) break;
        tileCache.delete(oldest);
      }
      // Upload and redraw from the latest draw state right away, off the UI thread.
      if (lastDraw) renderDraw(lastDraw);
      break;
    }
    case 'tileFailed':
      if (msg.token !== tileToken) break;
      tileInflight.delete(`${msg.cx},${msg.cy}`);
      tileFailed.add(`${msg.cx},${msg.cy}`);
      break;
    case 'output': {
      const px = renderer.renderOutput(msg.state, msg.width, msg.height);
      // renderOutput leaves its FBO bound; restore the visible canvas.
      if (lastDraw) renderer.draw(lastDraw.state);
      if (px) scope.postMessage({ type: 'output', id: msg.id, width: msg.width, height: msg.height, data: px.buffer as ArrayBuffer }, [px.buffer as ArrayBuffer]);
      else scope.postMessage({ type: 'outputError', id: msg.id });
      break;
    }
    case 'sample':
      startSample(msg);
      break;
  }
};
