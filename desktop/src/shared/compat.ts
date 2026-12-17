// compat.ts — device/driver differences as data, not scattered `if (gpu === ...)`.
//
// A rule can only move keys whitelisted in COMPAT_KEYS, with a fixed domain,
// type and range. The built-in config is empty and every default equals the
// behaviour before compat existed. Unknown keys or bad values drop that key;
// an unknown match field drops the whole rule (a rule that meant to narrow but
// became "match everyone" is worse than none). Kill switches are separate from
// rules and can never be re-enabled by a rule; they are allowed only for
// features that are actually wired.
//
// No remote download: the config ships with the app and is resolved against
// the connected GPU. A local override can be passed to resolveCompat in tests.

import builtinRaw from './compat.json';

export type CompatDomain = 'graphics' | 'ui' | 'feature';

export interface CompatKeySpec {
  domain: CompatDomain;
  type: 'int' | 'float' | 'bool' | 'enum' | 'str';
  default: number | boolean | string;
  min?: number;
  max?: number;
  values?: readonly string[];
}

/** The whitelist. Add a key only when a real consumer reads it. */
export const COMPAT_KEYS = {
  'graphics.previewMinEdge': { domain: 'graphics', type: 'int', default: 720, min: 240, max: 4096 },
  'graphics.previewRefineDelayMs': { domain: 'graphics', type: 'int', default: 90, min: 0, max: 1000 },
} as const satisfies Record<string, CompatKeySpec>;

export type CompatKey = keyof typeof COMPAT_KEYS;
type CompatScalar = number | boolean | string;

/** Kill switches are only useful for features that actually check them. */
export const COMPAT_FEATURES = ['adaptive_preview', 'preview_refine'] as const;
export type CompatFeature = (typeof COMPAT_FEATURES)[number];

export interface DeviceSignature {
  gpu?: string;
  driver?: string;
  api?: string;
  os?: string;
  arch?: string;
  appVersion?: string;
  build?: number;
}

const MATCH_FIELDS = new Set(['gpu', 'driver', 'api', 'os', 'arch', 'appVersion', 'build']);
const MAX_CONFIG_BYTES = 64 * 1024;
const MAX_RULES = 128;
const MAX_ID = 64;
const MAX_MATCH = 200;
const MAX_REGEX = 64;

interface ParsedRule {
  id: string;
  priority: number;
  maxBuild?: number;
  match: [string, unknown][];
  set: [CompatKey, CompatScalar][];
}

interface KillState {
  adaptive_preview: boolean;
  preview_refine: boolean;
  reasons: string[];
}

export class CompatState {
  readonly rev: number;
  readonly values: Record<CompatKey, CompatScalar>;
  readonly fired: string[];
  readonly notes: string[];
  readonly kill: KillState;
  readonly plan: string;

  constructor(rev: number, values: Record<CompatKey, CompatScalar>, fired: string[], notes: string[], kill: KillState) {
    this.rev = rev;
    this.values = values;
    this.fired = fired;
    this.notes = notes;
    this.kill = kill;
    const graphics = (Object.keys(COMPAT_KEYS) as CompatKey[])
      .filter((k) => COMPAT_KEYS[k].domain === 'graphics')
      .map((k) => `${k.split('.')[1]}=${values[k]}`)
      .join(' ');
    const off = COMPAT_FEATURES.filter((f) => !kill[f]);
    const parts = [`rev=${rev}`, `graphics ${graphics}`];
    if (off.length) parts.push(`kill=${off.join(',')}`);
    if (!fired.length) parts.push('fired=none');
    this.plan = parts.join(' | ');
  }

  number(key: CompatKey): number {
    const v = this.values[key];
    return typeof v === 'number' ? v : 0;
  }

  bool(key: CompatKey): boolean {
    const v = this.values[key];
    return typeof v === 'boolean' ? v : false;
  }

  enabled(feature: CompatFeature): boolean {
    return this.kill[feature];
  }
}

function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function checkValue(spec: CompatKeySpec, value: unknown): CompatScalar | null {
  switch (spec.type) {
    case 'int': {
      if (typeof value !== 'number' || !Number.isInteger(value)) return null;
      if (typeof spec.min === 'number' && value < spec.min) return null;
      if (typeof spec.max === 'number' && value > spec.max) return null;
      return value;
    }
    case 'float': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return null;
      if (typeof spec.min === 'number' && value < spec.min) return null;
      if (typeof spec.max === 'number' && value > spec.max) return null;
      return value;
    }
    case 'bool':
      return typeof value === 'boolean' ? value : null;
    case 'enum':
      return typeof value === 'string' && spec.values?.includes(value) ? value : null;
    case 'str':
      return typeof value === 'string' && value.length <= 200 ? value : null;
  }
}

function validPattern(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value !== 'string' || !value || value.length > MAX_MATCH) return false;
  if (value === '*' || value.includes('|')) {
    return value
      .split('|')
      .every((part) => part === '*' || validPattern(part));
  }
  if (value.startsWith('~')) {
    const src = value.slice(1);
    if (!src || src.length > MAX_REGEX) return false;
    try {
      new RegExp(src, 'i');
      return true;
    } catch {
      return false;
    }
  }
  // Numeric forms, including comparisons and ranges, are validated lazily.
  return true;
}

function matchPattern(pattern: unknown, actual: unknown): boolean {
  if (pattern === '*') return true;
  if (actual === undefined || actual === null) return false;
  const text = String(actual);
  if (typeof pattern === 'number') {
    const n = Number(actual);
    return Number.isFinite(n) && n === pattern;
  }
  if (typeof pattern !== 'string') return false;
  if (pattern.includes('|')) return pattern.split('|').some((p) => matchPattern(p, actual));
  if (pattern.startsWith('~')) {
    try {
      return new RegExp(pattern.slice(1), 'i').test(text);
    } catch {
      return false;
    }
  }
  // Numeric comparison/range patterns (e.g. ">=33", "14..16", "33+").
  const numeric = /^(>=|<=|>|<)?(-?\d+(?:\.\d+)?)(?:\.\.(-?\d+(?:\.\d+)?))?\+?$/.exec(pattern);
  if (numeric && (numeric[1] || pattern.includes('..') || pattern.endsWith('+'))) {
    const n = Number(actual);
    if (!Number.isFinite(n)) return false;
    const lo = Number(numeric[2]);
    if (pattern.endsWith('+') && !numeric[1] && !pattern.includes('..')) return n >= lo;
    if (pattern.includes('..')) {
      const hi = Number(numeric[3]);
      return n >= lo && n <= hi;
    }
    if (numeric[1] === '>=') return n >= lo;
    if (numeric[1] === '<=') return n <= lo;
    if (numeric[1] === '>') return n > lo;
    if (numeric[1] === '<') return n < lo;
    return n === lo;
  }
  return text.toLowerCase() === pattern.toLowerCase();
}

function defaults(): Record<CompatKey, CompatScalar> {
  const out = {} as Record<CompatKey, CompatScalar>;
  for (const key of Object.keys(COMPAT_KEYS) as CompatKey[]) out[key] = COMPAT_KEYS[key].default;
  return out;
}

export function resolveCompat(raw: unknown, signature: DeviceSignature = {}): CompatState {
  const values = defaults();
  const fired: string[] = [];
  const notes: string[] = [];
  const kill: KillState = { adaptive_preview: true, preview_refine: true, reasons: [] };

  let size = 0;
  try {
    size = new TextEncoder().encode(JSON.stringify(raw)).length;
  } catch {
    size = MAX_CONFIG_BYTES + 1;
  }
  if (!isObject(raw) || raw.schema !== 1 || size > MAX_CONFIG_BYTES) {
    notes.push('compat: invalid or oversized config ignored');
    return new CompatState(0, values, fired, notes, kill);
  }
  const rev = typeof raw.rev === 'number' && Number.isFinite(raw.rev) && raw.rev >= 0 ? Math.floor(raw.rev) : 0;

  // --- rules ---
  const rulesRaw = Array.isArray(raw.rules) ? raw.rules.slice(0, MAX_RULES) : [];
  if (Array.isArray(raw.rules) && raw.rules.length > MAX_RULES) notes.push('compat: rule list truncated');
  const seen = new Set<string>();
  const parsed: ParsedRule[] = [];
  for (const item of rulesRaw) {
    if (!isObject(item)) {
      notes.push('compat: non-object rule dropped');
      continue;
    }
    const id = item.id;
    if (typeof id !== 'string' || !id || id.length > MAX_ID) {
      notes.push('compat: rule without a valid id dropped');
      continue;
    }
    if (seen.has(id)) {
      notes.push(`compat: duplicate rule ${id} kept first`);
      continue;
    }
    seen.add(id);
    const activeBuild = signature.build;
    const maxBuild =
      typeof item.maxBuild === 'number' && Number.isFinite(item.maxBuild) && item.maxBuild >= 0
        ? Math.floor(item.maxBuild)
        : undefined;
    if (maxBuild !== undefined && activeBuild !== undefined && activeBuild > maxBuild) continue;

    const matchRaw = item.match;
    if (!isObject(matchRaw)) {
      notes.push(`compat: rule ${id} has no match object`);
      continue;
    }
    const match: [string, unknown][] = [];
    let badMatch = false;
    for (const [field, pattern] of Object.entries(matchRaw)) {
      if (!MATCH_FIELDS.has(field)) {
        badMatch = true;
        break;
      }
      if (!validPattern(pattern)) {
        badMatch = true;
        break;
      }
      match.push([field, pattern]);
    }
    if (badMatch || match.length === 0) {
      notes.push(`compat: rule ${id} dropped (unknown/invalid match)`);
      continue;
    }

    const setRaw = item.set;
    if (!isObject(setRaw)) {
      notes.push(`compat: rule ${id} has no set object`);
      continue;
    }
    const domain = typeof item.domain === 'string' ? item.domain : undefined;
    const sets: [CompatKey, CompatScalar][] = [];
    for (const [key, value] of Object.entries(setRaw)) {
      const spec = (COMPAT_KEYS as Record<string, CompatKeySpec>)[key];
      if (!spec) {
        notes.push(`compat: rule ${id} unknown key ${key}`);
        continue;
      }
      if (domain && spec.domain !== domain) {
        notes.push(`compat: rule ${id} cross-domain key ${key}`);
        continue;
      }
      const checked = checkValue(spec, value);
      if (checked === null) {
        notes.push(`compat: rule ${id} invalid value for ${key}`);
        continue;
      }
      sets.push([key as CompatKey, checked]);
    }
    if (!sets.length) {
      notes.push(`compat: rule ${id} dropped (no valid keys)`);
      continue;
    }
    parsed.push({
      id,
      priority: typeof item.priority === 'number' && Number.isFinite(item.priority) ? item.priority : 0,
      ...(maxBuild !== undefined ? { maxBuild } : {}),
      match,
      set: sets,
    });
  }

  parsed.sort((a, b) => a.priority - b.priority || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const rule of parsed) {
    if (!rule.match.every(([field, pattern]) => matchPattern(pattern, signature[field as keyof DeviceSignature]))) continue;
    fired.push(rule.id);
    for (const [key, value] of rule.set) values[key] = value;
  }

  // --- kill switches ---
  if (isObject(raw.kill)) {
    for (const [feature, spec] of Object.entries(raw.kill)) {
      if (!(COMPAT_FEATURES as readonly string[]).includes(feature)) {
        notes.push(`compat: unknown kill feature ${feature}`);
        continue;
      }
      let enabled: boolean | undefined;
      let maxBuild: number | undefined;
      let reason = '';
      if (typeof spec === 'boolean') enabled = spec;
      else if (isObject(spec)) {
        if (typeof spec.enabled === 'boolean') enabled = spec.enabled;
        if (typeof spec.maxBuild === 'number' && Number.isFinite(spec.maxBuild)) maxBuild = Math.floor(spec.maxBuild);
        if (typeof spec.reason === 'string') reason = spec.reason.slice(0, 120);
      }
      if (enabled !== false) continue;
      if (maxBuild !== undefined && signature.build !== undefined && signature.build > maxBuild) continue;
      kill[feature as CompatFeature] = false;
      if (reason) kill.reasons.push(`${feature}: ${reason}`);
    }
  }

  return new CompatState(rev, values, fired, notes, kill);
}

export const BUILTIN_COMPAT: unknown = builtinRaw;

let current = resolveCompat(BUILTIN_COMPAT, {});

/** Install the resolved config for the connected GPU / host. */
export function installCompat(raw: unknown, signature: DeviceSignature = {}): CompatState {
  current = resolveCompat(raw, signature);
  return current;
}

/** Reset to the shipped config (tests, or after a host restart before hello). */
export function resetCompat(signature: DeviceSignature = {}): CompatState {
  current = resolveCompat(BUILTIN_COMPAT, signature);
  return current;
}

export function currentCompat(): CompatState {
  return current;
}
