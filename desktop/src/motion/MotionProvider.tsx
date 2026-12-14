// MotionProvider.tsx — the one place the app configures framer-motion.
//
// `reducedMotion="user"` is the second of the three reduced-motion layers: the
// global CSS query covers CSS transitions, this covers declarative motion, and
// useReducedFlag covers imperative animation.

import { MotionConfig } from 'framer-motion';
import type { ReactNode } from 'react';
import { motionEase, motionTokens } from './tokens';

export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <MotionConfig
      reducedMotion="user"
      transition={{ duration: motionTokens.duration.standard, ease: motionEase('standard') }}
    >
      {children}
    </MotionConfig>
  );
}
