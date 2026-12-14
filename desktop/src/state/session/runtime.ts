// runtime.ts — the mutable state the scheduler, the decoder and the open path
// share. It is deliberately not in the store: these are in-flight facts (what
// was sent, which generation is wanted), not something the interface renders.

import type { FilmParams } from '@shared/params';

export const runtime = {
  /** The params the engine session was last sent. */
  sentParams: null as FilmParams | null,
  /** The newest render generation; a landing render older than this is dropped. */
  wantedGen: 0,
  inFlight: false,
  fullTimer: null as ReturnType<typeof setTimeout> | null,
  decodeTimer: null as ReturnType<typeof setTimeout> | null,
  /** The wire decode the engine session was last decoded with. */
  sentDecode: null as string | null,
  /** Guards an open that was superseded by a newer one. */
  openGen: 0,
};

/** The full-resolution render waits this long after the last edit. */
export const FULL_DELAY_MS = 400;
/** A decode runs once the white-balance drag settles. */
export const REDECODE_DELAY_MS = 350;
