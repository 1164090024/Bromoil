import { useEffect, useRef } from 'react';
import { createFrameQueue, type FrameQueue } from '@shared/frameQueue';

/** A stable frame queue that always calls the latest apply closure. */
export function useFrameQueue<T>(apply: (value: T) => void): FrameQueue<T> {
  const applyRef = useRef(apply);
  applyRef.current = apply;
  const queue = useRef<FrameQueue<T> | null>(null);
  if (!queue.current) queue.current = createFrameQueue<T>((value) => applyRef.current(value));
  useEffect(() => () => queue.current?.cancel(), []);
  return queue.current;
}
