import { describe, expect, it } from 'vitest';
import {
  FILM_PARAMS_DEFAULT,
  aeMethodOf,
  applyAEMethod,
  fullDelta,
  wire,
  type FilmParams,
} from './params';

describe('metering and scanner extensions', () => {
  it('accepts the new metering intents and exposes all of them on the wire', () => {
    for (const m of ['highlight_weighted', 'center_weighted', 'average', 'median'] as const) {
      const p = applyAEMethod(FILM_PARAMS_DEFAULT, m);
      expect(aeMethodOf(p)).toBe(m);
      expect(fullDelta(p).auto_exposure_method).toBe(m);
    }
  });

  it('sends scanner white/black correction and lens blur in the print layer', () => {
    const p: FilmParams = {
      ...FILM_PARAMS_DEFAULT,
      scannerWhiteCorrection: true,
      scannerBlackCorrection: true,
      scannerLensBlur: 1.5,
    };
    const fields = wire(p);
    for (const name of ['scanner_white_correction', 'scanner_black_correction', 'scanner_lens_blur']) {
      expect(fields.find((f) => f.name === name)?.layer).toBe('print');
    }
    const d = fullDelta(p);
    expect(d.scanner_white_correction).toBe(true);
    expect(d.scanner_black_correction).toBe(true);
    expect(d.scanner_lens_blur).toBe(1.5);
  });

  it('sends the half-frame pair only for the 135 half gate', () => {
    const base: FilmParams = {
      ...FILM_PARAMS_DEFAULT,
      filmEdge: { ...FILM_PARAMS_DEFAULT.filmEdge, active: true, format: '135_half', pair: true },
    };
    expect(fullDelta(base).overscan_pair).toBe(true);
    const other: FilmParams = { ...base, filmEdge: { ...base.filmEdge, format: '135' } };
    expect(fullDelta(other).overscan_pair).toBe(false);
  });
});
