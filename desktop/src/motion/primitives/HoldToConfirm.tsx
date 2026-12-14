// HoldToConfirm.tsx — a destructive action that fills while held.
//
// Two confirmation shapes, never both on one action: hold when the point is
// "don't hit it by accident", a dialog when the user must first read the
// consequence. 800 ms, linear, and the fill retracts if the pointer or key
// leaves. Reduced motion keeps the fill (it carries the meaning) and makes the
// retract instant.

import { useCallback, useEffect, useRef, useState } from 'react';
import { motionTokens } from '../tokens';
import { useReducedFlag } from '../useReducedFlag';

export interface HoldToConfirmProps {
  label: string;
  onConfirm: () => void;
  /** Seconds; defaults to the hold token. */
  hold?: number;
  disabled?: boolean;
}

export function HoldToConfirm({ label, onConfirm, hold = motionTokens.duration.hold, disabled }: HoldToConfirmProps) {
  const [holding, setHolding] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reduced = useReducedFlag();

  const cancel = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
  }, []);

  const start = useCallback(() => {
    if (disabled || timer.current) return;
    setHolding(true);
    timer.current = setTimeout(() => {
      timer.current = null;
      setHolding(false);
      onConfirm();
    }, hold * 1000);
  }, [disabled, hold, onConfirm]);

  useEffect(() => cancel, [cancel]);

  return (
    <button
      type="button"
      className={`motion-hold${holding ? ' is-holding' : ''}`}
      disabled={disabled}
      data-holding={holding || undefined}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        start();
      }}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
          e.preventDefault();
          start();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === 'Enter' || e.key === ' ') cancel();
      }}
      onBlur={cancel}
    >
      <span
        className="motion-hold-fill"
        data-motion="essential"
        style={{ transitionDuration: holding ? `${hold * 1000}ms` : reduced ? '0ms' : undefined }}
        aria-hidden
      />
      <span className="motion-hold-label">{label}</span>
    </button>
  );
}
