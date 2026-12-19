// client.ts — the host's methods (HOST-PROTOCOL.md §3) as typed calls.
//
// Everything above this file speaks in these types; nothing above it knows
// whether the host is the C++ engine, the stdio mock or the in-page shim.

import type {
  FileMetadata,
  HelloResult,
  HostState,
  ImageInfo,
  OpenResult,
  ParamsSchema,
  ProbeResult,
  Tier,
  WhiteBalancePick,
  WireParams,
} from '@shared/protocol';
import { browserTransport } from './browserShim';
import { tauriTransport } from './tauriTransport';
import { HostCallError, inTauri, type Transport } from './transport';

export { HostCallError };

/** Pixels as the canvas takes them: rgba8, top row first. */
export interface RgbaImage {
  width: number;
  height: number;
  data: Uint8Array;
  colorSpace: string;
}

export interface RenderReply extends RgbaImage {
  tier: Tier;
  reprinted: boolean;
  /** Whether the print came from the session's cached negative (reprint path). */
  negativeWasCached: boolean;
  /** Round trip from the webview (includes host queue + IPC copy). */
  ms: number;
  /** Engine-reported `timings_ms` from the host (0 when an older host omits it). */
  engineMs: number;
  renderMs: number;
  transformMs: number;
}

export interface TileImage extends RgbaImage {
  x: number;
  y: number;
}

export interface TiledRenderReply extends Omit<RenderReply, 'data'> {
  data: null;
  tileToken: string;
  tileSize: number;
}

export interface GpuDevice {
  index: number;
  name: string;
  type: string;
  vram_mb: number;
}

function rgba8(info: ImageInfo, payload: Uint8Array): RgbaImage {
  if (info.format !== 'rgba8') throw new HostCallError('render', 'bad_request', `expected rgba8, got ${info.format}`);
  const tight = info.width * 4;
  let data = payload;
  if (info.row_bytes && info.row_bytes !== tight) {
    data = new Uint8Array(tight * info.height);
    for (let y = 0; y < info.height; y++)
      data.set(payload.subarray(y * info.row_bytes, y * info.row_bytes + tight), y * tight);
  }
  return { width: info.width, height: info.height, data, colorSpace: info.color_space };
}

export class Host {
  readonly transport: Transport;
  constructor(t: Transport) {
    this.transport = t;
  }

  get kind() {
    return this.transport.kind;
  }

  private async call<T>(method: string, params: Record<string, unknown> = {}, timeoutMs?: number) {
    const r = await this.transport.request(method, params, { timeoutMs });
    return { result: r.result as T, payload: r.payload };
  }

  state(): Promise<HostState> {
    return this.transport.state();
  }
  onState(cb: (s: HostState) => void) {
    return this.transport.onState(cb);
  }
  onEvent(cb: (e: Record<string, unknown>) => void) {
    return this.transport.onEvent(cb);
  }
  restart(device?: number | null) {
    return this.transport.restart(device);
  }
  diagnostics() {
    return this.transport.diagnostics();
  }

  async hello(): Promise<HelloResult> {
    return (await this.call<HelloResult>('hello')).result;
  }
  async devices(): Promise<{ available: boolean; selected: number | null; devices: GpuDevice[]; error?: string }> {
    return (
      await this.call<{ available: boolean; selected: number | null; devices: GpuDevice[]; error?: string }>('devices')
    ).result;
  }
  async paramsSchema(): Promise<ParamsSchema> {
    return (await this.call<ParamsSchema>('params_schema')).result;
  }
  async probe(path: string): Promise<ProbeResult> {
    return (await this.call<ProbeResult>('probe', { path })).result;
  }
  async thumbnail(path: string, longEdge: number, opts: { cacheSource?: boolean } = {}): Promise<RgbaImage> {
    const r = await this.call<{ image: ImageInfo; orientation?: number }>(
      'thumbnail',
      { path, long_edge: longEdge, cache_source: opts.cacheSource ? true : undefined },
      60_000,
    );
    return rgba8(r.result.image, r.payload);
  }
  async open(path: string, params: WireParams, decode?: object | null): Promise<OpenResult> {
    return (await this.call<OpenResult>('open', decode ? { path, params, decode } : { path, params }, 300_000)).result;
  }
  /** Decode the session's file again with other decode settings; params are kept (R2). */
  /** RFC-052 scene layers: the planes travel as one binary payload. */
  async sceneLayers(
    session: string,
    stamp: string,
    layers: { width: number; height: number; log_gain: [number, number, number]; coverage: number; plane: Uint16Array }[],
  ): Promise<unknown> {
    let bytes = 0;
    for (const l of layers) bytes += l.plane.byteLength;
    const payload = new Uint8Array(bytes);
    let at = 0;
    for (const l of layers) {
      payload.set(new Uint8Array(l.plane.buffer, l.plane.byteOffset, l.plane.byteLength), at);
      at += l.plane.byteLength;
    }
    const body = layers.map(({ plane: _plane, ...rest }) => rest);
    return (await this.transport.request('scene_layers', { session, stamp, layers: body }, { payload, timeoutMs: 60_000 })).result;
  }

  async wbPick(session: string, x: number, y: number): Promise<WhiteBalancePick> {
    return (await this.call<WhiteBalancePick>('wb_pick', { session, x, y }, 120_000)).result;
  }

  async redecode(session: string, decode: object): Promise<OpenResult> {
    return (await this.call<OpenResult>('redecode', { session, decode }, 300_000)).result;
  }
  async close(session: string): Promise<void> {
    await this.call('close', { session });
  }
  async setParams(session: string, delta: WireParams): Promise<WireParams> {
    return (await this.call<{ params: WireParams }>('set_params', { session, delta })).result.params;
  }
  async solve(session: string, target = 'both'): Promise<Record<string, unknown>> {
    return (await this.call<Record<string, unknown>>('solve', { session, target }, 120_000)).result;
  }
  async render(session: string, tier: Tier, opts: { reprint?: boolean; progressId?: string } = {}): Promise<RenderReply> {
    const t0 = performance.now();
    const r = await this.call<{
      image: ImageInfo;
      tier: Tier;
      reprinted: boolean;
      negative_was_cached?: boolean;
      timings_ms?: { engine?: number; render?: number; transform?: number };
    }>(
      'render',
      { session, tier, reprint: opts.reprint ?? false, format: 'rgba8', display: 'srgb', progress_id: opts.progressId },
      tier === 'full' ? 900_000 : 180_000,
    );
    const timings = r.result.timings_ms ?? {};
    return {
      ...rgba8(r.result.image, r.payload),
      tier: r.result.tier ?? tier,
      reprinted: !!r.result.reprinted,
      negativeWasCached: !!r.result.negative_was_cached,
      ms: performance.now() - t0,
      engineMs: Number(timings.engine ?? 0),
      renderMs: Number(timings.render ?? 0),
      transformMs: Number(timings.transform ?? 0),
    };
  }
  /**
   * A full render whose pixels stay in the host. The reply carries no image
   * payload; `tile()` fetches the visible source rectangles afterwards.
   */
  async renderTiles(session: string, opts: { progressId?: string } = {}): Promise<TiledRenderReply> {
    const t0 = performance.now();
    const r = await this.call<{
      image: ImageInfo;
      tier: Tier;
      reprinted: boolean;
      negative_was_cached?: boolean;
      timings_ms?: { engine?: number; render?: number; transform?: number };
      tiles?: { token?: string; size?: number };
    }>(
      'render',
      { session, tier: 'full', format: 'rgba8', display: 'srgb', delivery: 'tiles', progress_id: opts.progressId, background: true },
      900_000,
    );
    const timings = r.result.timings_ms ?? {};
    const token = r.result.tiles?.token;
    if (!token) throw new HostCallError('render', 'internal', 'the host returned no tile token for the full render');
    return {
      data: null,
      width: r.result.image.width,
      height: r.result.image.height,
      colorSpace: r.result.image.color_space,
      tier: r.result.tier ?? 'full',
      reprinted: !!r.result.reprinted,
      negativeWasCached: !!r.result.negative_was_cached,
      ms: performance.now() - t0,
      engineMs: Number(timings.engine ?? 0),
      renderMs: Number(timings.render ?? 0),
      transformMs: Number(timings.transform ?? 0),
      tileToken: token,
      tileSize: Number(r.result.tiles?.size ?? 1024),
    };
  }

  async tile(session: string, token: string, x: number, y: number, width: number, height: number): Promise<TileImage> {
    const r = await this.call<{ image: ImageInfo; token: string; x: number; y: number }>(
      'tile',
      { session, token, x, y, width, height },
      60_000,
    );
    return { ...rgba8(r.result.image, r.payload), x: Number(r.result.x), y: Number(r.result.y) };
  }

  async sceneLatitude(session: string, request: Record<string, unknown>): Promise<Record<string, unknown>> {
    return (await this.call<Record<string, unknown>>('scene_latitude', { session, request })).result;
  }
  /** True when the request carrying `progressId` was running (else it is refused when it reaches the worker). */
  async cancel(session: string, progressId: string): Promise<boolean> {
    return !!(await this.call<{ was_running?: boolean }>('cancel', { session, progress_id: progressId })).result?.was_running;
  }
  async exportImage(params: {
    session: string;
    path: string;
    format: 'tiff16' | 'tiff16_linear' | 'tiff8' | 'jpeg' | 'png' | 'dng16';
    quality?: number;
    color_space?: 'sRGB' | 'display-p3' | 'prophoto';
    long_edge?: number;
    overwrite?: boolean;
  }): Promise<{ path: string; width: number; height: number; bytes: number }> {
    return (await this.call<{ path: string; width: number; height: number; bytes: number }>('export_image', params, 1_800_000)).result;
  }
  async exportCube(printStock: string, path: string, size?: number): Promise<{ path: string }> {
    return (await this.call<{ path: string }>('export_cube', { print_stock: printStock, path, size }, 600_000)).result;
  }
  async exportDi(session: string, printStock: string, path: string): Promise<{ path: string }> {
    return (await this.call<{ path: string }>('export_di', { session, print_stock: printStock, path }, 1_800_000)).result;
  }
}

export type { FileMetadata };

let instance: Host | null = null;
/** The one host connection for this webview. */
export function host(): Host {
  if (!instance) instance = new Host(inTauri() ? tauriTransport() : browserTransport());
  return instance;
}
