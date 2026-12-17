// presetText.ts — a look that travels as text.
//
// The format is a version line, a name line and one JSON look line. Import
// runs the same decoders as a sidecar, so a preset from an older/newer build
// is repaired to the current defaults instead of smuggling partial fields into
// the editor.
import { decodeAdjustments, type Adjustments } from './adjustments';
import { decodeFilmParams, type FilmParams } from './params';

export const PRESET_MAGIC = 'BROMOIL-PRESET 1';
const MAX_TEXT = 200 * 1024;
const MAX_NAME = 64;

export function encodePresetText(name: string, params: FilmParams, adjustments: Adjustments): string {
  const clean = name.replace(/[\r\n\t]+/g, ' ').trim().slice(0, MAX_NAME) || 'Untitled look';
  return `${PRESET_MAGIC}\nname=${clean}\nlook=${JSON.stringify({ params, adjustments })}\n`;
}

export type PresetParseError = 'empty' | 'magic' | 'line' | 'no-look' | 'json' | 'shape' | 'params' | 'adjustments' | 'read';

export type PresetParse =
  | { ok: true; name: string; params: FilmParams; adjustments: Adjustments }
  | { ok: false; error: PresetParseError };

export function parsePresetText(text: string): PresetParse {
  if (!text || text.length > MAX_TEXT) return { ok: false, error: 'empty' };
  const lines = text.replace(/\r\n?/g, '\n').trim().split('\n');
  if (lines[0]?.trim() !== PRESET_MAGIC) return { ok: false, error: 'magic' };
  let name = 'Imported look';
  let lookLine: string | null = null;
  for (const raw of lines.slice(1)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('name=')) name = line.slice(5).trim().slice(0, MAX_NAME) || name;
    else if (line.startsWith('look=')) lookLine = line.slice(5);
    else return { ok: false, error: 'line' };
  }
  if (!lookLine) return { ok: false, error: 'no-look' };
  let decoded: unknown;
  try {
    decoded = JSON.parse(lookLine);
  } catch {
    return { ok: false, error: 'json' };
  }
  if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded))
    return { ok: false, error: 'shape' };
  const o = decoded as Record<string, unknown>;
  if (!o.params || typeof o.params !== 'object' || Array.isArray(o.params))
    return { ok: false, error: 'params' };
  if (!o.adjustments || typeof o.adjustments !== 'object' || Array.isArray(o.adjustments))
    return { ok: false, error: 'adjustments' };
  try {
    return {
      ok: true,
      name,
      params: decodeFilmParams(o.params),
      adjustments: decodeAdjustments(o.adjustments),
    };
  } catch {
    return { ok: false, error: 'read' };
  }
}
