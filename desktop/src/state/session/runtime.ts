// runtime.ts — the mutable state the scheduler, the decoder and the open path
// share. It is deliberately not in the store: these are in-flight facts (what
// was sent, which generation is wanted), not something the interface renders.

import type { FilmParams } from '@shared/params';

export interface ActiveRender {
  session: string;
  /** Sent as the host's `progress_id`, so a superseded render can be cancelled. */
  progressId: string;
  kind: 'live' | 'full';
}

export const runtime = {
  /** The params the engine session was last sent. */
  sentParams: null as FilmParams | null,
  /** The newest render generation; a landing render older than this is dropped. */
  wantedGen: 0,
  /** A gesture ended while the live frame was coarse; the refine render waits here. */
  refineTimer: null as ReturnType<typeof setTimeout> | null,
  /** The render currently in flight, with the token that lets us cancel it. */
  inFlight: null as ActiveRender | null,
  fullTimer: null as ReturnType<typeof setTimeout> | null,
  decodeTimer: null as ReturnType<typeof setTimeout> | null,
  /** The wire decode the engine session was last decoded with. */
  sentDecode: null as string | null,
  /** The preview_long_edge the host session was last sent. */
  sentPreviewEdge: null as number | null,
  /** When the last interactive edit asked for a render (live-cancel pacing). */
  lastRequestAt: 0,
  /** Recent interactive request times (burst detection for the full render). */
  editTimes: [] as number[],
  /** Guards an open that was superseded by a newer one. */
  openGen: 0,
  /**
   * The canvas is showing the unfiltered camera original (a fresh open or an
   * undo to the original step); no film pass may run until an edit clears it.
   */
  holdRenders: false,
};

/** The full-resolution render waits this long after a single settled edit. */
export const FULL_DELAY_MS = 400;
/** The refine live frame after a drag lifts; shorter than any full render. */
export const REFINE_DELAY_MS = 90;
/** Under a burst of edits (browsing films), wait longer before the native pass. */
export const FULL_BURST_DELAY_MS = 1200;
/** How many recent edits make a burst. */
export const BURST_WINDOW_MS = 3000;
/** A discrete edit after this quiet gap may cancel an in-flight live render. */
export const LIVE_CANCEL_GAP_MS = 80;
/** Viewport resizes settle this long before a new preview edge is requested. */
export const VIEWPORT_SETTLE_MS = 180;
/** A decode runs once the white-balance drag settles. */
export const REDECODE_DELAY_MS = 350;
