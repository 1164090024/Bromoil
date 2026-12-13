// masks.ts — local-adjustment masks as the wire describes them (RFC-052):
// a shape in the decoded frame's normalised coordinates, rasterised to a
// 16-bit coverage plane, with a gain on the cone responses under it. Sixteen
// bit planes stay small: 256 px on the long side is 128 KB at 24 MP.

export interface MaskPoint {
  x: number;
  y: number;
}

export type MaskShape =
  | { kind: 'linear'; from: MaskPoint; to: MaskPoint; feather: number }
  | { kind: 'radial'; centre: MaskPoint; rx: number; ry: number; feather: number };

export interface MaskLayer {
  id: string;
  name: string;
  shape: MaskShape;
  invert: boolean;
  /** 0..1; the engine's coverage. */
  coverage: number;
  /** Stops on the cone responses, the same on all three (neutral exposure). */
  stops: number;
  /** Draw the shape on the canvas (it still applies when off). */
  visible: boolean;
}

export const MAX_MASKS = 8;

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

export function newMask(kind: 'linear' | 'radial', index: number, aspect: number, name?: string): MaskLayer {
  const id = `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    name: name ?? `${kind === 'linear' ? 'Linear' : 'Radial'} ${index + 1}`,
    shape:
      kind === 'radial'
        ? { kind: 'radial', centre: { x: 0.5, y: 0.5 }, rx: 0.25, ry: 0.25 * aspect, feather: 0.5 }
        : { kind: 'linear', from: { x: 0.5, y: 0.15 }, to: { x: 0.5, y: 0.85 }, feather: 0.6 },
    invert: false,
    coverage: 1,
    stops: 0.5,
    visible: true,
  };
}

export function decodeMasks(raw: unknown): MaskLayer[] {
  if (!Array.isArray(raw)) return [];
  const out: MaskLayer[] = [];
  for (const item of raw.slice(0, MAX_MASKS)) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const shape = o.shape as Record<string, unknown> | undefined;
    if (!shape) continue;
    let cleaned: MaskShape | null = null;
    if (shape.kind === 'radial') {
      const c = shape.centre as Record<string, unknown> | undefined;
      cleaned = {
        kind: 'radial',
        centre: { x: clamp01(num(c?.x, 0.5)), y: clamp01(num(c?.y, 0.5)) },
        rx: Math.max(0.01, num(shape.rx, 0.25)),
        ry: Math.max(0.01, num(shape.ry, 0.25)),
        feather: clamp01(num(shape.feather, 0.5)),
      };
    } else if (shape.kind === 'linear') {
      const f = shape.from as Record<string, unknown> | undefined;
      const t = shape.to as Record<string, unknown> | undefined;
      cleaned = {
        kind: 'linear',
        from: { x: clamp01(num(f?.x, 0.5)), y: clamp01(num(f?.y, 0.15)) },
        to: { x: clamp01(num(t?.x, 0.5)), y: clamp01(num(t?.y, 0.85)) },
        feather: clamp01(num(shape.feather, 0.6)),
      };
    }
    if (!cleaned) continue;
    out.push({
      id: typeof o.id === 'string' && o.id ? o.id : `m${out.length}`,
      name: typeof o.name === 'string' && o.name ? o.name : `Mask ${out.length + 1}`,
      shape: cleaned,
      invert: o.invert === true,
      coverage: clamp01(num(o.coverage, 1)),
      stops: Math.min(4, Math.max(-4, num(o.stops, 0))),
      visible: o.visible !== false,
    });
  }
  return out;
}

/** The plane's pixel size: 256 on the long side, the frame's aspect. */
export function planeSize(width: number, height: number): { width: number; height: number } {
  if (!(width > 0 && height > 0)) return { width: 256, height: 170 };
  const long = 256;
  if (width >= height) return { width: long, height: Math.max(2, Math.round((long * height) / width)) };
  return { width: Math.max(2, Math.round((long * width) / height)), height: long };
}

const smoothstep = (a: number, b: number, x: number) => {
  if (a === b) return x < a ? 0 : 1;
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** One mask as a coverage plane, row-major, top row first, 0..65535. */
export function rasterizeMask(mask: MaskLayer, width: number, height: number): Uint16Array {
  const plane = new Uint16Array(width * height);
  const shape = mask.shape;
  if (shape.kind === 'linear') {
    const dx = shape.to.x - shape.from.x;
    const dy = shape.to.y - shape.from.y;
    const len2 = dx * dx + dy * dy;
    const half = Math.max(1e-3, shape.feather) / 2;
    for (let py = 0; py < height; ++py) {
      const v = (py + 0.5) / height;
      for (let px = 0; px < width; ++px) {
        const u = (px + 0.5) / width;
        const t = len2 > 1e-9 ? ((u - shape.from.x) * dx + (v - shape.from.y) * dy) / len2 : u;
        let c = smoothstep(0.5 - half, 0.5 + half, t);
        if (mask.invert) c = 1 - c;
        plane[py * width + px] = Math.round(c * 65535);
      }
    }
  } else {
    const rx = Math.max(1e-4, shape.rx);
    const ry = Math.max(1e-4, shape.ry);
    const inner = 1 - Math.max(1e-4, shape.feather);
    for (let py = 0; py < height; ++py) {
      const v = (py + 0.5) / height;
      const ny = (v - shape.centre.y) / ry;
      for (let px = 0; px < width; ++px) {
        const u = (px + 0.5) / width;
        const nx = (u - shape.centre.x) / rx;
        const d = Math.sqrt(nx * nx + ny * ny);
        let c = 1 - smoothstep(inner, 1, d);
        if (mask.invert) c = 1 - c;
        plane[py * width + px] = Math.round(c * 65535);
      }
    }
  }
  return plane;
}

/** The engine's log gain: natural log of a gain on the cone responses. */
export function maskLogGain(stops: number): [number, number, number] {
  const g = Math.max(-4, Math.min(4, stops)) * Math.LN2;
  return [g, g, g];
}
