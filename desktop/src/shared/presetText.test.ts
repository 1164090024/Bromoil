import { describe, expect, it } from 'vitest';
import { ADJUSTMENTS_DEFAULT } from './adjustments';
import { FILM_PARAMS_DEFAULT } from './params';
import { PRESET_MAGIC, encodePresetText, parsePresetText } from './presetText';

describe('preset text sharing', () => {
  it('round-trips a look and repairs nothing when complete', () => {
    const params = { ...FILM_PARAMS_DEFAULT, filmStock: 'kodak_portra_400', printStock: 'kodak_portra_endura' };
    const adjustments = { ...ADJUSTMENTS_DEFAULT, enabled: true, exposure: 0.4, contrast: 12 };
    const text = encodePresetText('Warm summer', params, adjustments);
    expect(text.startsWith(PRESET_MAGIC + '\n')).toBe(true);
    const parsed = parsePresetText(text);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.name).toBe('Warm summer');
      expect(parsed.params.filmStock).toBe('kodak_portra_400');
      expect(parsed.params.printStock).toBe('kodak_portra_endura');
      expect(parsed.adjustments.exposure).toBe(0.4);
      expect(parsed.adjustments.contrast).toBe(12);
    }
  });

  it('accepts CRLF and blank lines and sanitises the name', () => {
    const text = encodePresetText('  Line\nbreak  ', FILM_PARAMS_DEFAULT, ADJUSTMENTS_DEFAULT).replace(/\n/g, '\r\n');
    const parsed = parsePresetText('\r\n' + text);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.name).toBe('Line break');
  });

  it('rejects foreign text, wrong magic, missing look, bad JSON and missing objects', () => {
    expect(parsePresetText('')).toMatchObject({ ok: false });
    expect(parsePresetText('{"params":{}}')).toMatchObject({ ok: false });
    expect(parsePresetText('BROMOIL-PRESET 2\nlook={}')).toMatchObject({ ok: false });
    expect(parsePresetText(PRESET_MAGIC + '\nname=x')).toMatchObject({ ok: false });
    expect(parsePresetText(PRESET_MAGIC + '\nlook=nope')).toMatchObject({ ok: false });
    expect(parsePresetText(PRESET_MAGIC + '\nlook=[]')).toMatchObject({ ok: false });
    expect(parsePresetText(PRESET_MAGIC + '\nlook={"params":{}}')).toMatchObject({ ok: false });
    expect(parsePresetText(PRESET_MAGIC + '\nwat=x\nlook={}')).toMatchObject({ ok: false });
    expect(parsePresetText(PRESET_MAGIC + '\nlook={"params":{},"adjustments":{}}')).toMatchObject({ ok: true });
  });

  it('fills missing fields from the current defaults', () => {
    const old = PRESET_MAGIC + '\nname=Old\nlook=' + JSON.stringify({ params: { filmStock: 'kodak_gold_200' }, adjustments: { contrast: 20 } });
    const parsed = parsePresetText(old);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.params.filmStock).toBe('kodak_gold_200');
      expect(parsed.params.printStock).toBe(FILM_PARAMS_DEFAULT.printStock);
      expect(parsed.adjustments.contrast).toBe(20);
      expect(parsed.adjustments.enabled).toBe(ADJUSTMENTS_DEFAULT.enabled);
    }
  });
});
