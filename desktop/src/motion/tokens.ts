// tokens.ts — the single source of truth for motion.
//
// Every duration, curve and spring lives here. `motion.css` mirrors the values
// for the CSS side (hover, press, Radix data-state) and `tokens.test.ts` fails
// when the two drift apart. Raw numbers in a component are the bug this file
// exists to prevent.
//
// Discipline (DESIGN.md, Motion):
//   - transform/layout animate with a spring; opacity/colour/filter with a tween
//   - an exit is always shorter than the entrance it replaces
//   - loops (spin, pulse) use `linear`, never a transition curve

export const motionTokens = {
  /** Seconds. The CSS mirror converts to milliseconds. */
  duration: {
    /** Press feedback, checkbox, switch, focus ring. */
    instant: 0.12,
    /** Hover, colour, tooltip, badge swap. */
    fast: 0.16,
    /** Panels, menus, dialogs: the default. */
    standard: 0.2,
    /** Leaving. Always shorter than the entrance. */
    exit: 0.15,
    /** A large panel, a chart, a layout shift, a number roll. */
    considered: 0.4,
    /** One spinner revolution; pair with `linear`. */
    spin: 1.5,
    /** One breathing cycle; pair with `linear`. */
    pulse: 2,
    /** A one-shot highlight. */
    flash: 1.2,
    /** Hold-to-confirm fill. JS only: there is no CSS mirror. */
    hold: 0.8,
  },
  /** cubic-bezier control points. */
  ease: {
    enter: [0.16, 1, 0.3, 1],
    standard: [0.22, 1, 0.36, 1],
    exit: [0.7, 0, 0.84, 0],
    inOut: [0.65, 0, 0.35, 1],
  },
  /** Critical damping only: a spring never overshoots. */
  spring: {
    snappy: { type: 'spring', visualDuration: 0.26, bounce: 0 },
    smooth: { type: 'spring', visualDuration: 0.4, bounce: 0 },
    morph: { type: 'spring', visualDuration: 0.42, bounce: 0 },
  } as const,
  stagger: { item: 0.035, cap: 0.3 },
  blur: { subtle: 2 },
} as const;

export type MotionDuration = keyof typeof motionTokens.duration;
export type MotionEase = keyof typeof motionTokens.ease;
export type MotionSpring = keyof typeof motionTokens.spring;

export type Bezier = readonly [number, number, number, number];

/** The token curve as the tuple framer-motion's `ease` accepts. */
export function motionEase(name: MotionEase): [number, number, number, number] {
  const [a, b, c, d] = motionTokens.ease[name];
  return [a, b, c, d];
}

/** A stagger index, capped so a long list does not take a second to appear. */
export function staggerDelay(index: number, cap = motionTokens.stagger.cap): number {
  return Math.min(index * motionTokens.stagger.item, cap);
}

/**
 * A spring as stiffness/damping, for retargeting mid-flight with the current
 * velocity (passing a duration spring again would restart from zero and the
 * motion would visibly hitch). Mass is 1.
 */
export function physical(spring: { visualDuration: number; bounce: number }): {
  type: 'spring';
  stiffness: number;
  damping: number;
} {
  // Critical damping for mass 1: omega = 2*pi/visualDuration.
  const omega = (2 * Math.PI) / spring.visualDuration;
  return { type: 'spring', stiffness: omega * omega, damping: 2 * omega };
}
