// Resizer.tsx — the drag handle between a rail and the canvas, and above the
// filmstrip. The value is CSS px; the owner keeps a live preview while the
// pointer is down and persists on release (Pointer Events, so the drag keeps
// working over the canvas).

import { useRef } from 'react';
import { useFrameQueue } from '../../app/useFrameQueue';

export interface ResizerProps {
  orientation: 'vertical' | 'horizontal';
  value: number;
  min: number;
  max: number;
  /** Double-click returns to this. */
  reset: number;
  label: string;
  /** Growing the value means dragging toward the start of the axis (right rail, filmstrip). */
  inverted?: boolean;
  /** The rail is hidden; the handle collapses with it and leaves the tab order. */
  collapsed?: boolean;
  /** CSS px per design unit; the stored value stays in design units. */
  scale?: number;
  onPreview: (value: number) => void;
  onCommit: (value: number) => void;
}

export function Resizer({ orientation, value, min, max, reset, label, inverted = false, collapsed = false, scale = 1, onPreview, onCommit }: ResizerProps) {
  const drag = useRef<{ at: number; base: number; last: number } | null>(null);
  const preview = useFrameQueue<number>(onPreview);
  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v)));
  const axis = (e: { clientX: number; clientY: number }) => (orientation === 'vertical' ? e.clientX : e.clientY);
  const grow = orientation === 'vertical' ? (inverted ? 'ArrowLeft' : 'ArrowRight') : inverted ? 'ArrowUp' : 'ArrowDown';
  const shrink = orientation === 'vertical' ? (inverted ? 'ArrowRight' : 'ArrowLeft') : inverted ? 'ArrowDown' : 'ArrowUp';

  return (
    <div
      className={'resizer ' + orientation + (collapsed ? ' collapsed' : '')}
      role="separator"
      aria-orientation={orientation}
      aria-label={label}
      aria-hidden={collapsed || undefined}
      aria-valuenow={Math.round(value)}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={collapsed ? -1 : 0}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        preview.cancel();
        drag.current = { at: axis(e), base: value, last: value };
        e.preventDefault();
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        const delta = (axis(e) - drag.current.at) / scale;
        const next = clamp(drag.current.base + (inverted ? -delta : delta));
        drag.current.last = next;
        preview.push(next);
      }}
      onPointerUp={(e) => {
        if (!drag.current) return;
        preview.cancel();
        const total = (axis(e) - drag.current.at) / scale;
        const base = drag.current.base;
        drag.current = null;
        e.currentTarget.releasePointerCapture(e.pointerId);
        onCommit(clamp(base + (inverted ? -total : total)));
      }}
      onPointerCancel={() => {
        const d = drag.current;
        preview.cancel();
        drag.current = null;
        if (d) onCommit(d.last);
      }}
      onDoubleClick={() => onCommit(clamp(reset))}
      onKeyDown={(e) => {
        if (e.key !== grow && e.key !== shrink) return;
        e.preventDefault();
        const step = e.shiftKey ? 24 : 8;
        onCommit(clamp(value + (e.key === grow ? step : -step)));
      }}
    />
  );
}
