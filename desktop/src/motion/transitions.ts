// transitions.ts — the named presets built from the tokens.
//
// Framer-motion variants read these, so a surface says `panelIn` rather than
// spelling out a duration. A transform uses a spring and opacity a tween: a
// spring on opacity overshoots past 1 and the browser drops the frame.

import { motionEase, motionTokens, staggerDelay } from './tokens';

export interface Tween {
  duration: number;
  ease: [number, number, number, number];
  delay?: number;
}

export const fade: Tween = { duration: motionTokens.duration.standard, ease: motionEase('standard') };
export const fadeIn: Tween = { duration: motionTokens.duration.standard, ease: motionEase('enter') };
export const fadeOut: Tween = { duration: motionTokens.duration.exit, ease: motionEase('exit') };
export const quickFade: Tween = { duration: motionTokens.duration.fast, ease: motionEase('standard') };

/** A floating panel: it rises and settles while the opacity fades. */
export const panelIn = {
  opacity: fadeIn,
  y: { ...motionTokens.spring.smooth },
  scale: { ...motionTokens.spring.smooth },
};

/** Leaving is shorter than entering, and only fades and lifts. */
export const panelOut = {
  opacity: fadeOut,
  y: { ...motionTokens.spring.snappy },
};

/** A row joining or leaving a list. */
export const itemIn = {
  opacity: quickFade,
  y: { ...motionTokens.spring.snappy },
};

export const itemOut = { opacity: fadeOut };

/** A shared indicator gliding between its owners. */
export const glide = { ...motionTokens.spring.morph };

/** A block inside a panel, staggered by its index. */
export function sectionTransition(index: number): Tween {
  return { ...fade, delay: staggerDelay(index) };
}

export { staggerDelay };
