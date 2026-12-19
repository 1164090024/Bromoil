// previewFlow.ts — how many pixels a moving slider is worth.
//
// The live preview edge follows the fit viewport (scheduler.adaptivePreviewEdge),
// which is right for the picture but knows nothing about the machine drawing
// it. On an integrated GPU or a large RAW a drag can sit two or three frames
// behind the pointer while a discrete card finishes the same work easily.
//
// This controller closes that loop with the only number the user feels: the
// real end-to-end cost of a drag frame. It is deliberately pure (no threads,
// no host, no views) so the thresholds can be tested like arithmetic.
//
//   - levels are fractions of the viewport edge; 1.00 is capped by the
//     interactive edge (the scheduler keeps live edits below the settled edge)
//   - a slow frame immediately chooses the level whose pixel count fits the
//     frame budget; recovery waits for consecutive fast frames
//   - the edge is quantised, because changing preview_long_edge rebuilds the
//     engine's live tier and cached negative; a 3 px cursor wobble must not.

export const PREVIEW_LEVELS = [0.55, 0.7, 0.82, 0.92, 1.0] as const;

/** Below this an EMA has budget left in a 60 Hz frame; step up. */
export const PREVIEW_FAST_MS = 18;
/** Above this the frame is more than two refreshes behind the pointer; step down. */
export const PREVIEW_SLOW_MS = 34;
/** The interactive frame budget: a slow frame aims its next scale at this cost. */
export const PREVIEW_TARGET_MS = 33;
/** One sample may not move the average by more than this. */
export const PREVIEW_SAMPLE_CLAMP_MS = 220;
/** Floor in viewport pixels: below 720 a 3:4 frame reads soft. */
export const PREVIEW_MIN_EDGE = 720;
/** The edge only changes in these steps, aligned to 8 px (120 is 15 x 8). */
export const PREVIEW_EDGE_QUANTUM = 120;
/** A refine live frame is scheduled this long after the pointer lifts. */
export const PREVIEW_REFINE_DELAY_MS = 90;

/** Snap a computed edge to a stable, engine-friendly bucket, never above base. */
export function quantizePreviewEdge(raw: number, baseEdge: number, floor = PREVIEW_MIN_EDGE): number {
  if (!(raw > 0) || !(baseEdge > 0)) return Math.max(1, Math.round(baseEdge || 1));
  if (raw >= baseEdge) return baseEdge;
  const min = Math.min(baseEdge, Math.max(1, floor));
  const quantum = Math.max(8, Math.round(raw / PREVIEW_EDGE_QUANTUM) * PREVIEW_EDGE_QUANTUM);
  const aligned = Math.max(8, Math.round(quantum / 8) * 8);
  return Math.min(baseEdge, Math.max(min, aligned));
}

export class PreviewFlow {
  private levelIndex = PREVIEW_LEVELS.length - 1;
  private emaMs = 0;
  private agree = 0;
  private lastWant = -1;
  private clean = false;

  /** The fraction of the viewport a moving drag should be drawn at. */
  scale(): number {
    return PREVIEW_LEVELS[this.levelIndex]!;
  }

  level(): number {
    return this.levelIndex;
  }

  ema(): number {
    return this.emaMs;
  }

  /** The long edge for a drag frame at the current level. */
  interactiveEdge(baseEdge: number, floor = PREVIEW_MIN_EDGE): number {
    const scale = this.scale();
    if (scale >= 1) return baseEdge;
    return quantizePreviewEdge(baseEdge * scale, baseEdge, floor);
  }

  /**
   * One rendered live frame's real end-to-end cost.
   *
   * A frame over `PREVIEW_SLOW_MS` reacts on that frame: render cost is roughly
   * proportional to pixel count (scale²), so the level is chosen so the next
   * frame targets `PREVIEW_TARGET_MS` instead of spending three seconds inching
   * down one step while the user watches a one-second preview. Recovery still
   * needs consecutive fast frames so a single quiet render does not jump the
   * scale back up.
   * @returns true when the level changed (worth logging / refreshing diagnostics).
   */
  onFrame(ms: number): boolean {
    if (!(ms > 0)) return false;
    const sample = Math.min(ms, PREVIEW_SAMPLE_CLAMP_MS);
    this.emaMs = this.emaMs === 0 ? sample : this.emaMs * 0.65 + sample * 0.35;

    if (sample > PREVIEW_SLOW_MS) {
      const targetScale = this.scale() * Math.sqrt(PREVIEW_TARGET_MS / sample);
      let target = 0;
      for (let i = PREVIEW_LEVELS.length - 1; i >= 0; i--) {
        if (PREVIEW_LEVELS[i]! <= targetScale + 1e-9) {
          target = i;
          break;
        }
      }
      // A slow frame never leaves the scale where it was.
      if (target >= this.levelIndex) target = Math.max(0, this.levelIndex - 1);
      this.agree = 0;
      this.lastWant = -1;
      if (target === this.levelIndex) return false;
      this.levelIndex = target;
      this.clean = false;
      return true;
    }

    if (this.emaMs <= PREVIEW_FAST_MS) {
      const want = Math.min(PREVIEW_LEVELS.length - 1, this.levelIndex + 1);
      if (want === this.levelIndex) {
        this.agree = 0;
        this.lastWant = -1;
        return false;
      }
      if (want === this.lastWant) ++this.agree;
      else {
        this.lastWant = want;
        this.agree = 0;
      }
      if (this.agree < 2) return false;
      this.levelIndex = want;
      this.agree = 0;
      this.lastWant = -1;
      this.clean = false;
      return true;
    }

    this.agree = 0;
    this.lastWant = -1;
    return false;
  }

  /** The frame on screen was drawn at 100 % of the viewport. */
  markClean(on: boolean): void {
    this.clean = on;
  }

  /** On screen is already the whole-picture frame; release can skip the refine. */
  interactiveClean(): boolean {
    return this.clean && this.levelIndex === PREVIEW_LEVELS.length - 1;
  }

  /** A new photograph, session or host: start measured from scratch. */
  reset(): void {
    this.levelIndex = PREVIEW_LEVELS.length - 1;
    this.emaMs = 0;
    this.agree = 0;
    this.lastWant = -1;
    this.clean = false;
  }

  /**
   * Only a coarse frame is worth fading into its replacement. At or above 85 %
   * the two sizes read as the same picture, and a fade would only soften it.
   */
  static worthCrossFade(fromWidth: number, toWidth: number): boolean {
    if (!(fromWidth > 0) || !(toWidth > 0)) return false;
    return fromWidth < toWidth * 0.85;
  }
}
