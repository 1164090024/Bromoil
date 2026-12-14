// SelectionIndicator.tsx — one shared indicator that slides between owners.
//
// Every owner that can be active renders the indicator when it is. The
// `layoutId` is scoped to the group (LayoutGroup id), because two mounted
// elements with the same layoutId fight over the projection. The label itself
// only changes colour.

import { LayoutGroup, motion } from 'framer-motion';
import { createContext, useContext, useId, type CSSProperties, type ReactNode } from 'react';
import { glide } from '../transitions';

const Scope = createContext<string | null>(null);

export interface SelectionGroupProps {
  children: ReactNode;
  /** Share a scope with another group, or leave it to useId. */
  id?: string;
}

export function SelectionGroup({ children, id }: SelectionGroupProps) {
  const auto = useId();
  const scope = id ?? auto;
  return (
    <Scope.Provider value={scope}>
      <LayoutGroup id={scope}>{children}</LayoutGroup>
    </Scope.Provider>
  );
}

export interface SelectionIndicatorProps {
  active: boolean;
  className?: string;
  style?: CSSProperties;
}

export function SelectionIndicator({ active, className, style }: SelectionIndicatorProps) {
  const scope = useContext(Scope);
  if (!active || !scope) return null;
  return <motion.span aria-hidden layoutId={scope} className={className} style={style} transition={glide} />;
}
