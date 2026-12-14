// Swap.tsx — a value that changed, acknowledging its arrival.
//
// One text node, animated in place: the old value is replaced and the new one
// fades in with a short lift and a two-pixel defocus. A two-copy handoff (old
// leaves while new arrives) looks better but puts both strings in the
// accessibility tree; this keeps one. For badges and status text only, never
// for a slider value or the photograph.

import { motion, useAnimationControls } from 'framer-motion';
import { useEffect, useRef, type ReactNode } from 'react';
import { motionTokens } from '../tokens';
import { quickFade } from '../transitions';
import { useReducedFlag } from '../useReducedFlag';

export interface SwapProps {
  /** Identity of the value: a change starts the gesture. */
  value: string | number;
  children: ReactNode;
  className?: string;
}

export function Swap({ value, children, className }: SwapProps) {
  const controls = useAnimationControls();
  const reduced = useReducedFlag();
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    void controls.start({
      opacity: [0.25, 1],
      ...(reduced
        ? {}
        : {
            y: [3, 0],
            filter: [`blur(${motionTokens.blur.subtle}px)`, 'blur(0px)'],
          }),
      transition: quickFade,
    });
  }, [value, controls, reduced]);

  return (
    <motion.span className={className} animate={controls}>
      {children}
    </motion.span>
  );
}
