// diag.ts — the shareable support report.
//
// A support report must answer "which build, GPU, driver, capabilities and
// preview plan produced this?" without carrying paths, URIs, filenames or
// pixels. Every field is either a value we computed or a value from a small
// allow-list; free-form error text passes through redactText, and safe() is the
// second gate before a report is copied or sent.
//
// Pure on purpose: tests build reports from literals and assert both the shape
// and that nothing path-shaped survives.

export const DIAG_MAGIC = 'BROMOIL-DIAG 1';
export const DIAG_MAX_BYTES = 6 * 1024;

export interface DiagHello {
  host_version?: string;
  build_info?: string;
  mock?: boolean;
  backend?: {
    api?: string;
    device_name?: string;
    driver?: string;
    vram_mb?: number;
    available?: boolean;
    error?: string;
    math_mode?: string;
    render_core?: string;
  };
  capabilities?: Record<string, unknown> | null;
}

export interface DiagPerf {
  renders?: number;
  liveRenders?: number;
  fullRenders?: number;
  cancelled?: number;
  cacheHits?: number;
  liveTotalMs?: number;
  liveMaxMs?: number;
  fullTotalMs?: number;
  fullMaxMs?: number;
  last?: { kind?: string; width?: number; height?: number; totalMs?: number } | null;
}

export interface DiagCompat {
  rev?: number;
  plan?: string;
  fired?: string[];
}

export interface DiagFrame {
  kind?: string;
  width?: number;
  height?: number;
  sourceWidth?: number;
  sourceHeight?: number;
  previewLongEdge?: number;
  previewLevel?: number;
  previewEmaMs?: number;
  film?: string;
  paper?: string;
}

export interface DiagInput {
  appVersion?: string;
  os?: string;
  hostPhase?: string;
  hostError?: string;
  hello?: DiagHello | null;
  perf?: DiagPerf | null;
  settings?: { previewLongEdge?: number; renderDevice?: number | null; interfaceScale?: string; language?: string };
  compat?: DiagCompat | null;
  frame?: DiagFrame | null;
  trace?: string;
  notes?: string[];
}

const PATH_WIN = /[A-Za-z]:[\\/][^\r\n"'<>|]*/g;
const PATH_URI = /\b(?:file|content|https?):\/\/[^\s"'<>]+/gi;
const PATH_POSIX = /(^|[\s=(])\/(?:[^\s"'<>/]+\/)+[^\s"'<>)]*/g;
const BLOB = /[A-Za-z0-9+/]{120,}={0,2}/g;

/** Remove path-shaped, URI-shaped and blob-shaped content from one string. */
export function redactText(text: string): string {
  return text
    .replace(PATH_URI, '<uri>')
    .replace(PATH_WIN, '<path>')
    .replace(PATH_POSIX, '$1<path>')
    .replace(BLOB, '<blob>');
}

/** True when a string still looks like it carries a path, URI or blob. */
export function leaks(text: string): boolean {
  if (PATH_URI.test(text)) {
    PATH_URI.lastIndex = 0;
    return true;
  }
  PATH_URI.lastIndex = 0;
  if (PATH_WIN.test(text)) {
    PATH_WIN.lastIndex = 0;
    return true;
  }
  PATH_WIN.lastIndex = 0;
  if (PATH_POSIX.test(text)) {
    PATH_POSIX.lastIndex = 0;
    return true;
  }
  PATH_POSIX.lastIndex = 0;
  if (BLOB.test(text)) {
    BLOB.lastIndex = 0;
    return true;
  }
  BLOB.lastIndex = 0;
  return false;
}

function clean(value: unknown, max = 200): string {
  if (value === null || value === undefined) return '';
  let text = typeof value === 'string' ? value : typeof value === 'object' ? JSON.stringify(value) : String(value);
  text = redactText(text).replace(/[\r\n\t]+/g, ' ').trim();
  if (text.length > max) text = text.slice(0, max - 1) + '…';
  return text;
}

function scalar(value: unknown): string {
  if (Array.isArray(value)) return value.map((v) => clean(v, 80)).filter(Boolean).join(',');
  return clean(value);
}

function flatten(value: unknown, prefix: string, out: [string, string][], depth: number, maxDepth: number) {
  if (depth > maxDepth) return;
  if (value === null || value === undefined) return;
  if (Array.isArray(value) || typeof value !== 'object') {
    out.push([prefix, scalar(value)]);
    return;
  }
  for (const key of Object.keys(value as Record<string, unknown>).sort()) {
    const child = (value as Record<string, unknown>)[key];
    const name = key.replace(/[^A-Za-z0-9_.-]/g, '_');
    flatten(child, prefix ? `${prefix}.${name}` : name, out, depth + 1, maxDepth);
  }
}

function avg(total: number | undefined, count: number | undefined): number {
  if (!count || !total) return 0;
  return Math.round(total / count);
}

/** Build the fixed-shape support text. Safe to display and copy. */
export function buildDiag(input: DiagInput): string {
  const lines: string[] = [DIAG_MAGIC];
  const push = (key: string, value: unknown, max = 200) => {
    const v = clean(value, max);
    if (v) lines.push(`${key}=${v}`);
  };

  push('build', input.appVersion || 'unknown');
  push('os', input.os || 'unknown');
  push('host_phase', input.hostPhase || 'unknown');
  if (input.hostError) push('host_error', input.hostError, 200);
  const h = input.hello;
  if (h) {
    push('host', `${h.host_version ?? '?'} (${h.build_info ?? '?'})${h.mock ? ' mock' : ''}`);
    const b = h.backend;
    if (b) {
      push('gpu', b.device_name || '?');
      push('gpu_api', b.api || '?');
      if (b.driver) push('gpu_driver', b.driver);
      if (typeof b.vram_mb === 'number') push('gpu_vram_mb', b.vram_mb);
      if (typeof b.available === 'boolean') push('gpu_available', b.available);
      if (b.error) push('gpu_error', b.error);
      if (b.math_mode) push('gpu_math', b.math_mode);
      if (b.render_core) push('render_core', b.render_core);
    }
    if (h.capabilities) {
      const caps: [string, string][] = [];
      flatten(h.capabilities, 'caps', caps, 0, 3);
      for (const [k, v] of caps) push(k, v, 160);
    }
  }

  if (input.settings) {
    const s = input.settings;
    if (typeof s.previewLongEdge === 'number') push('preview_setting_edge', s.previewLongEdge);
    if (s.renderDevice !== undefined) push('render_device', s.renderDevice === null ? 'auto' : s.renderDevice);
    if (s.language) push('language', s.language);
    if (s.interfaceScale) push('interface_scale', s.interfaceScale);
  }

  const f = input.frame;
  if (f) {
    const parts = [
      f.kind || 'unknown',
      f.width && f.height ? `${f.width}x${f.height}` : 'size=?',
      f.sourceWidth && f.sourceHeight ? `source=${f.sourceWidth}x${f.sourceHeight}` : '',
      typeof f.previewLongEdge === 'number' ? `preview=${f.previewLongEdge}` : '',
      typeof f.previewLevel === 'number' ? `level=${f.previewLevel}` : '',
      typeof f.previewEmaMs === 'number' && f.previewEmaMs > 0 ? `ema=${Math.round(f.previewEmaMs)}ms` : '',
      f.film ? `film=${f.film}` : '',
      f.paper ? `paper=${f.paper}` : '',
    ].filter(Boolean);
    push('frame', parts.join(' '), 240);
  }

  const p = input.perf;
  if (p && (p.renders || p.last)) {
    const bits = [
      `renders=${p.renders ?? 0}`,
      `live=${p.liveRenders ?? 0}`,
      `full=${p.fullRenders ?? 0}`,
      `cancelled=${p.cancelled ?? 0}`,
      `cache_hits=${p.cacheHits ?? 0}`,
      `live_avg=${avg(p.liveTotalMs, p.liveRenders)}ms`,
      `live_max=${Math.round(p.liveMaxMs ?? 0)}ms`,
      `full_avg=${avg(p.fullTotalMs, p.fullRenders)}ms`,
      `full_max=${Math.round(p.fullMaxMs ?? 0)}ms`,
    ];
    if (p.last) bits.push(`last=${p.last.kind ?? '?'} ${p.last.width ?? 0}x${p.last.height ?? 0} ${Math.round(p.last.totalMs ?? 0)}ms`);
    push('perf', bits.join(' '), 320);
  }

  if (input.trace) push('trace', input.trace, 1000);

  if (input.compat) {
    const c = input.compat;
    const bits = [`rev=${c.rev ?? 0}`];
    if (c.plan) bits.push(c.plan);
    if (c.fired && c.fired.length) bits.push(`fired=${c.fired.join(',')}`);
    else bits.push('fired=none');
    push('compat', bits.join(' '), 320);
  }

  if (input.notes && input.notes.length) {
    for (const note of input.notes.slice(0, 40)) push('note', note, 200);
  }

  let out = lines.join('\n') + '\n';
  if (new TextEncoder().encode(out).length > DIAG_MAX_BYTES) {
    const cut = new TextEncoder().encode(out).slice(0, DIAG_MAX_BYTES - 32);
    out = new TextDecoder().decode(cut);
    out = out.slice(0, out.lastIndexOf('\n') + 1) + 'truncated=1\n';
  }
  return out;
}

/** True when the report starts with the magic line and carries no leaked shape. */
export function safe(report: string): boolean {
  return !!report && report.startsWith(DIAG_MAGIC + '\n') && !leaks(report);
}
