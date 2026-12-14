// LayoutList.tsx — rows that make room for each other.
//
// AnimatePresence keeps a leaving row mounted until its exit ends; the other
// rows animate `layout="position"` (position only: a size animation would
// stretch the row's contents). Give every LayoutItem a stable `key` at the call
// site; that key is what tells a reorder from a removal.

import { AnimatePresence, motion } from 'framer-motion';
import type { ReactNode } from 'react';
import { itemIn, itemOut } from '../transitions';

export function LayoutList({ children }: { children: ReactNode }) {
  return (
    <AnimatePresence initial={false} mode="popLayout">
      {children}
    </AnimatePresence>
  );
}

export function LayoutItem({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div
      layout="position"
      className={className}
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, transition: itemOut }}
      transition={itemIn}
    >
      {children}
    </motion.div>
  );
}
