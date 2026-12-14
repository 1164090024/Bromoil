// Collapse.tsx — a section that opens and closes on a grid track.
//
// The track goes 1fr <-> 0fr, so the height is the content's real height and
// the browser interpolates it; no measuring, no scale (which would squash the
// text). The content stays mounted: state and scroll position survive a close,
// while `inert` keeps it out of the tab order.

import type { ReactNode } from 'react';

export interface CollapseProps {
  open: boolean;
  children: ReactNode;
  id?: string;
  className?: string;
}

export function Collapse({ open, children, id, className }: CollapseProps) {
  return (
    <div id={id} className={`motion-collapse${open ? '' : ' is-closed'}${className ? ` ${className}` : ''}`}>
      <div className="motion-collapse-inner" inert={!open}>
        {children}
      </div>
    </div>
  );
}
