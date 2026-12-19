// tauriTransport.ts — the Tauri core's `host_request` and its events.

import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { decodeFrame, encodeFrame } from '@shared/framing';
import { recordSpan } from '@shared/perfTrace';
import type { HostState } from '@shared/protocol';
import { HostCallError, type Reply, type RequestOptions, type Transport } from './transport';

function unpack(method: string, buf: ArrayBuffer): Reply {
  const t0 = performance.now();
  const { header, payload } = decodeFrame(new Uint8Array(buf));
  if (buf.byteLength > 1024 || method === 'render') {
    recordSpan('ipc.unpack', performance.now() - t0, { bytes: buf.byteLength, method });
  }
  const h = header as { ok: boolean; result?: Record<string, unknown>; error?: { code: string; message: string } };
  if (!h.ok) throw new HostCallError(method, h.error?.code ?? 'internal', h.error?.message ?? 'unknown error');
  return { result: h.result ?? {}, payload };
}

export function tauriTransport(): Transport {
  return {
    kind: 'tauri',
    async request(method, params, opts: RequestOptions = {}) {
      if (opts.payload) {
        const body = encodeFrame({ method, params, timeout_ms: opts.timeoutMs }, opts.payload);
        const buf = await invoke<ArrayBuffer>('host_request_upload', body);
        return unpack(method, buf);
      }
      const t0 = performance.now();
      const buf = await invoke<ArrayBuffer>('host_request', { method, params, timeoutMs: opts.timeoutMs });
      const reply = unpack(method, buf);
      if (buf.byteLength > 1024 || method === 'render' || method === 'tile') {
        recordSpan('ipc.roundtrip', performance.now() - t0, { bytes: buf.byteLength, method });
      }
      return reply;
    },
    state: () => invoke<HostState>('host_state'),
    onState(cb) {
      const un = listen<HostState>('host-state', (e) => cb(e.payload));
      return () => void un.then((f) => f());
    },
    onEvent(cb) {
      const un = listen<Record<string, unknown>>('host-event', (e) => cb(e.payload));
      return () => void un.then((f) => f());
    },
    restart: (device) => invoke('host_restart', { device: device ?? null }),
    diagnostics: () => invoke('host_diagnostics'),
  };
}
