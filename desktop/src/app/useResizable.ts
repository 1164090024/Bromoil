// useResizable.ts — the live preview of a pane drag.
//
// A rail's width is stored in design units and written once, on release. While
// a handle is down the grid follows a local value, so the drag is 1:1 and a
// pointer move does not persist anything. The three panes each kept a copy of
// this state in EditorWindow; this is the one copy.

import { useCallback, useRef, useState } from 'react';

export interface ResizableOptions {
  value: number;
  min: number;
  max: number;
  onCommit: (value: number) => void;
  /**
   * Paint the live width without a React update (a CSS custom property). A
   * rail drag then moves only the grid track; the canvas settles its backing
   * store once, instead of re-rendering the whole workspace on every frame.
   */
  onPreview?: (value: number) => void;
}

export interface Resizable {
  /** The value to lay out with: the live preview while dragging, else the stored one. */
  value: number;
  dragging: boolean;
  preview: (value: number) => void;
  commit: (value: number) => void;
}

export function clampPane(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function useResizable({ value, min, max, onCommit, onPreview }: ResizableOptions): Resizable {
  const [live, setLive] = useState<number | null>(null);
  const painting = useRef(false);

  const preview = useCallback(
    (next: number) => {
      const v = clampPane(next, min, max);
      if (onPreview) {
        if (!painting.current) {
          painting.current = true;
          setLive(v); // flips `.resizing` once; pointer moves paint the CSS variable
        }
        onPreview(v);
      } else {
        setLive(v);
      }
    },
    [max, min, onPreview],
  );

  const commit = useCallback(
    (next: number) => {
      const v = clampPane(next, min, max);
      // A cancelled trailing frame may have left the CSS variable one frame
      // behind the pointer; paint the committed value before React takes over.
      if (onPreview) onPreview(v);
      painting.current = false;
      setLive(null);
      onCommit(v);
    },
    [max, min, onCommit, onPreview],
  );

  const dragging = live !== null;
  return { value: live ?? value, dragging, preview, commit };
}
