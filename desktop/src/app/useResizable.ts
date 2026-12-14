// useResizable.ts — the live preview of a pane drag.
//
// A rail's width is stored in design units and written once, on release. While
// a handle is down the grid follows a local value, so the drag is 1:1 and a
// pointer move does not persist anything. The three panes each kept a copy of
// this state in EditorWindow; this is the one copy.

import { useCallback, useState } from 'react';

export interface ResizableOptions {
  value: number;
  min: number;
  max: number;
  onCommit: (value: number) => void;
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

export function useResizable({ value, min, max, onCommit }: ResizableOptions): Resizable {
  const [live, setLive] = useState<number | null>(null);

  const preview = useCallback((next: number) => setLive(clampPane(next, min, max)), [max, min]);

  const commit = useCallback(
    (next: number) => {
      setLive(null);
      onCommit(clampPane(next, min, max));
    },
    [max, min, onCommit],
  );

  return { value: live ?? value, dragging: live !== null, preview, commit };
}
