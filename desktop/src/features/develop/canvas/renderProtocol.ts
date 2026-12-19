// renderProtocol.ts — messages between the canvas UI and the GL render worker.
//
// The main thread owns React, pointer geometry and the DOM overlays; the
// worker owns the OffscreenCanvas WebGL2 context, texture uploads, tile array
// texture, renderOutput readbacks and async pixel sampling. Only small draw
// state and compact results cross the boundary; preview/tile images cross once
// and are uploaded off the UI thread.

import type { DrawState } from './glRenderer';

export interface TileSource {
  session: string;
  width: number;
  height: number;
  tileSize: number;
  token: string;
  colorSpace: string;
}

export interface WorkerImage {
  width: number;
  height: number;
  data: Uint8Array;
}

export interface TileCellRequest {
  cx: number;
  cy: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export type WorkerRequest =
  | { type: 'init'; canvas: OffscreenCanvas }
  | { type: 'image'; slot: 'print' | 'original'; image: WorkerImage | null }
  | { type: 'draw'; state: DrawState; full: TileSource | null; allowTiles: boolean; wantNative: boolean }
  | { type: 'clear' }
  | { type: 'output'; id: number; state: DrawState; width: number; height: number }
  | { type: 'sample'; id: number; x: number; y: number }
  | {
      type: 'tile';
      token: string;
      cx: number;
      cy: number;
      x: number;
      y: number;
      width: number;
      height: number;
      buffer: ArrayBuffer;
      byteOffset: number;
      byteLength: number;
    }
  | { type: 'tileFailed'; token: string; cx: number; cy: number };

export type WorkerResponse =
  | { type: 'ready' }
  | { type: 'initError'; message: string }
  | { type: 'output'; id: number; width: number; height: number; data: ArrayBuffer }
  | { type: 'outputError'; id: number }
  | { type: 'sample'; id: number; rgb: [number, number, number] | null }
  | { type: 'tileRequest'; session: string; token: string; cells: TileCellRequest[] };
