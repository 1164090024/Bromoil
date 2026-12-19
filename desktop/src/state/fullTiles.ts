// fullTiles.ts — a small client-side cache of host-retained native tiles.
// The full image never lives on the JS heap; Canvas asks for the cells it can
// actually show, and this module deduplicates those requests, keeps a bounded
// LRU and notifies the canvas as each tile lands.

import { HostCallError, host, type TileImage } from '../host/client';
import type { FullFrameTiles } from './frames';
import { TILE_SLOTS } from '@shared/tiles';

// Only the visible cells need to live on the JS heap; panning evicts cells
// rather than keeping a second screenful (64 MB less transient memory).
const CACHE_LIMIT = TILE_SLOTS;

let active: FullFrameTiles | null = null;
let generation = 0;
const cache = new Map<string, TileImage>();
const inflight = new Set<string>();
const failed = new Set<string>();
const listeners = new Set<() => void>();

const keyOf = (cx: number, cy: number) => `${cx},${cy}`;

function notify() {
  for (const fn of listeners) fn();
}

/** Start a new source, dropping every tile of the previous one. */
export function activateTiles(src: FullFrameTiles) {
  if (active && active.session === src.session && active.token === src.token) {
    active = src;
    return;
  }
  generation++;
  active = src;
  cache.clear();
  inflight.clear();
  failed.clear();
}

/** Forget the retained frame and release its tile payloads. */
export function releaseTiles() {
  if (!active && cache.size === 0 && inflight.size === 0 && failed.size === 0) return;
  generation++;
  active = null;
  cache.clear();
  inflight.clear();
  failed.clear();
}

export function subscribeTiles(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** A loaded tile, refreshing its LRU position. */
export function tileAt(src: FullFrameTiles, cx: number, cy: number): TileImage | undefined {
  if (!active || active.session !== src.session || active.token !== src.token) return undefined;
  const k = keyOf(cx, cy);
  const img = cache.get(k);
  if (img) {
    cache.delete(k);
    cache.set(k, img);
  }
  return img;
}

/** Ask the host for one visible cell; duplicate and failed requests are ignored. */
export function requestTile(src: FullFrameTiles, cx: number, cy: number): void {
  if (!active || active.session !== src.session || active.token !== src.token) return;
  const cols = Math.ceil(src.width / src.tileSize);
  const rows = Math.ceil(src.height / src.tileSize);
  if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) return;
  const k = keyOf(cx, cy);
  if (cache.has(k) || inflight.has(k) || failed.has(k)) return;
  inflight.add(k);
  const gen = generation;
  const x = cx * src.tileSize;
  const y = cy * src.tileSize;
  const width = Math.min(src.tileSize, src.width - x);
  const height = Math.min(src.tileSize, src.height - y);
  void host()
    .tile(src.session, src.token, x, y, width, height)
    .then((img) => {
      if (gen !== generation) return;
      inflight.delete(k);
      cache.set(k, img);
      while (cache.size > CACHE_LIMIT) {
        const oldest = cache.keys().next().value as string | undefined;
        if (oldest === undefined) break;
        cache.delete(oldest);
      }
      notify();
    })
    .catch((e) => {
      if (gen !== generation) return;
      inflight.delete(k);
      // An expired token will never succeed; keep the preview fallback instead
      // of retrying on every draw. Transient failures may be retried later.
      if (e instanceof HostCallError && (e.code === 'not_found' || e.code === 'bad_request' || e.code === 'unsupported')) failed.add(k);
    });
}

export function resetTileCacheForTests() {
  generation++;
  active = null;
  cache.clear();
  inflight.clear();
  failed.clear();
  listeners.clear();
}
