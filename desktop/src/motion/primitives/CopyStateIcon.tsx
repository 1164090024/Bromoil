// CopyStateIcon.tsx — the copy gesture: a check that draws itself, then resets.
//
// useCopyFeedback owns the timer so every copy surface resets the same way. The
// check is a pathLength animation (the SVG draws itself); the clipboard icon
// fades out under it. aria-hidden: the button's label carries the state.

import { motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { motionEase, motionTokens } from '../tokens';

export function useCopyFeedback(resetAfter = 1400): { copied: boolean; flash: () => void } {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flash = () => {
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), resetAfter);
  };
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return { copied, flash };
}

export function CopyStateIcon({ copied }: { copied: boolean }) {
  const draw = { duration: motionTokens.duration.fast, ease: motionEase('standard') };
  return (
    <span className="motion-copy" aria-hidden>
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <motion.path d="M5.5 2.5h7a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Z" animate={{ opacity: copied ? 0 : 1 }} transition={draw} />
        <motion.path d="M2.5 11.5v-7a1 1 0 0 1 1-1h7" animate={{ opacity: copied ? 0 : 1 }} transition={draw} />
        <motion.path d="M4.5 8.5 7 11l4.5-5" initial={false} animate={{ pathLength: copied ? 1 : 0, opacity: copied ? 1 : 0 }} transition={draw} />
      </svg>
    </span>
  );
}
