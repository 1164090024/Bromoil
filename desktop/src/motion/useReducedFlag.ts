// useReducedFlag.ts — the reduced-motion guard for imperative animation.
//
// MotionConfig covers declarative framer-motion (it only shortens transforms),
// and the global CSS media query covers CSS transitions. A path that animates
// by hand (animate(), a number roll, a blur) has neither, so it asks here.
// Hydration-safe: the first render already reads the media query, and there is
// no server render in this app.

import { useEffect, useState } from 'react';

export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function prefersReduced(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

export function useReducedFlag(): boolean {
  const [reduced, setReduced] = useState(prefersReduced);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(REDUCED_MOTION_QUERY);
    const onChange = () => setReduced(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return reduced;
}
