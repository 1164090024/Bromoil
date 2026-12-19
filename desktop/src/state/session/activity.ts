// activity.ts — whether the user is actively driving the interface right now.
// Expensive, interruptible work (histogram readback, high-resolution texture
// uploads, the full-resolution refine render, sidecar writes) waits for a
// short quiet gap instead of landing in the middle of a drag, wheel, scroll or
// held shortcut.

let lastActiveAt = -Infinity;
const listeners = new Set<() => void>();

export const INTERACTION_QUIET_MS = 140;

export function noteActivity(now = performance.now()) {
  lastActiveAt = now;
  for (const fn of listeners) fn();
}

export function lastActivityAt(): number {
  return lastActiveAt;
}

/** Milliseconds since the last user input; Infinity before any input. */
export function msSinceActivity(now = performance.now()): number {
  return now - lastActiveAt;
}

/** Subscribe to the first moments of user activity (full-render yielding). */
export function onActivity(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function isInteracting(quietMs = INTERACTION_QUIET_MS, now = performance.now()): boolean {
  return now - lastActiveAt < quietMs;
}

export function resetActivity(): void {
  lastActiveAt = -Infinity;
}

/** Mark pointer drags, wheel zoom, scrolling and keys as activity. */
export function installActivityTracking(target: Window = window): () => void {
  const onPointer = () => noteActivity();
  const onPointerMove = (e: PointerEvent) => {
    if (e.buttons !== 0) noteActivity();
  };
  const onWheel = () => noteActivity();
  const onScroll = () => noteActivity();
  const onKey = () => noteActivity();
  target.addEventListener('pointerdown', onPointer, { capture: true, passive: true });
  target.addEventListener('pointerup', onPointer, { capture: true, passive: true });
  target.addEventListener('pointercancel', onPointer, { capture: true, passive: true });
  target.addEventListener('pointermove', onPointerMove, { capture: true, passive: true });
  target.addEventListener('wheel', onWheel, { capture: true, passive: true });
  target.addEventListener('scroll', onScroll, { capture: true, passive: true });
  target.addEventListener('keydown', onKey, { capture: true, passive: true });
  return () => {
    target.removeEventListener('pointerdown', onPointer, true);
    target.removeEventListener('pointerup', onPointer, true);
    target.removeEventListener('pointercancel', onPointer, true);
    target.removeEventListener('pointermove', onPointerMove, true);
    target.removeEventListener('wheel', onWheel, true);
    target.removeEventListener('scroll', onScroll, true);
    target.removeEventListener('keydown', onKey, true);
  };
}
