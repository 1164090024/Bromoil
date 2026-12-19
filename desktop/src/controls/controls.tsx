// controls.tsx — the rails' building blocks (`Controls/*.swift`):
// a collapsible section, the one slider (ScrubSlider), a toggle row, a pill
// menu, a unit field and the Pre-Dev / Post-Dev switch.
//
// ScrubSlider semantics, as on the Mac: drag anywhere on the track; Alt for
// ×0.25 sensitivity; Shift snaps to `snap`; double-click resets to `zero`; the
// value is an editable field (Enter commits, Esc cancels). `onChange` runs
// while dragging; `onCommit` on release.

import { type ReactNode, useEffect, useRef, useState } from 'react';
import { clamp } from '@shared/params';
import { IconButton, Menu } from '../design/primitives';
import { Collapse, SelectionGroup, SelectionIndicator } from '../motion/primitives';
import { settingsStore, useSettings } from '../state/settings';
import { beginGesture, endGesture, noteEdit } from '../state/session';
import { useFrameQueue } from '../app/useFrameQueue';
import { Disclosure, Ellipsis, Reset } from './icons';

// ------------------------------------------------------------------ Section

export interface SectionProps {
  id: string;
  title: string;
  children: ReactNode;
  trailing?: ReactNode;
  onReset?: () => void;
  resetHelp?: string;
  resetEnabled?: boolean;
  menu?: { label: string; onSelect: () => void; disabled?: boolean; checked?: boolean }[];
  /** A feature the host cannot do: shown, greyed, with the reason. */
  unsupported?: string | null;
}

export function Section({ id, title, children, trailing, onReset, resetHelp, resetEnabled = true, menu, unsupported }: SectionProps) {
  const collapsed = useSettings((s) => !!s.collapsedSections[id]);
  return (
    <section className={'section' + (unsupported ? ' unsupported' : '') + (collapsed ? ' collapsed' : '')} data-section={id}>
      <div className="section-header">
        <button className={'disclosure' + (collapsed ? ' closed' : '')} onClick={() => settingsStore.getState().toggleSection(id)} aria-label={title}>
          <Disclosure />
        </button>
        <span className="title" onDoubleClick={() => settingsStore.getState().toggleSection(id)}>
          {title}
        </span>
        {trailing && <span className="trailing">{trailing}</span>}
        {onReset && (
          <IconButton
            label={resetHelp ?? title}
            disabled={!resetEnabled || !!unsupported}
            onClick={() => {
              noteEdit(title);
              onReset();
            }}
          >
            <Reset />
          </IconButton>
        )}
        {menu && menu.length > 0 && (
          <Menu.Root>
            <Menu.Trigger asChild>
              <IconButton label="More" disabled={!!unsupported}>
                <Ellipsis />
              </IconButton>
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Content align="end" sideOffset={4}>
                {menu.map((m) => (
                  <Menu.Item
                    key={m.label}
                    disabled={m.disabled}
                    onSelect={() => {
                      noteEdit(m.label);
                      m.onSelect();
                    }}
                  >
                    {m.checked !== undefined && <Menu.Check checked={m.checked} />}
                    {m.label}
                  </Menu.Item>
                ))}
              </Menu.Content>
            </Menu.Portal>
          </Menu.Root>
        )}
      </div>
      <Collapse open={!collapsed}>
        {unsupported && !collapsed && (
          <div className="unsupported-note" title={unsupported}>
            {unsupported}
          </div>
        )}
        <div className="section-body" title={unsupported ?? undefined} aria-disabled={!!unsupported}>
          {children}
        </div>
      </Collapse>
    </section>
  );
}

// ------------------------------------------------------------- ScrubSlider

export interface ScrubSliderProps {
  label: string;
  sublabel?: ReactNode;
  value: number;
  range: [number, number];
  zero?: number;
  snap?: number;
  format?: (v: number) => string;
  parse?: (s: string) => number | null;
  onChange: (v: number) => void;
  onCommit?: (v: number) => void;
  disabled?: boolean;
  reason?: string;
  blocked?: [number, number] | null;
  /** A coloured track (temperature, tint, the filter axes). */
  gradient?: string;
  testId?: string;
}

/** Ticks at 12.5 % steps; every other one is major (0 / 25 / 50 / 75 / 100 %). */
const TICKS = [0, 12.5, 25, 37.5, 50, 62.5, 75, 87.5, 100] as const;

export function ScrubSlider(p: ScrubSliderProps) {
  const { label, sublabel, value, range, zero = 0, snap, format = (v) => v.toFixed(2), onChange, onCommit, disabled, reason, blocked, gradient } = p;
  const track = useRef<HTMLDivElement>(null);
  const [text, setText] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [detent, setDetent] = useState(false);
  const [flashKey, setFlashKey] = useState(0);
  const drag = useRef<{ x: number; v: number; w: number } | null>(null);
  const latest = useRef({ value, detent: false });
  // A high-rate mouse delivers several moves per frame; apply only the newest.
  const updates = useFrameQueue<{ value: number; detent: boolean }>((u) => {
    setDetent(u.detent);
    onChange(u.value);
  });
  const [lo, hi] = range;
  const frac = (v: number) => (clamp(v, lo, hi) - lo) / (hi - lo || 1);
  const hasZero = zero > lo && zero < hi;
  // Soft detent: 4 px around a meaningful zero, never while Alt (fine) is held.
  const nearZero = (v: number, width: number, fine: boolean) => hasZero && !fine && width > 0 && Math.abs(v - zero) <= (4 / width) * (hi - lo);
  const snapTo = (v: number, shift: boolean, fine = false, width = 1) => {
    let out = clamp(v, lo, hi);
    if (shift && snap) out = Math.round(out / snap) * snap;
    if (nearZero(out, width, fine)) out = zero;
    return out;
  };
  const resetToZero = () => {
    if (disabled) return;
    updates.cancel();
    latest.current = { value: zero, detent: false };
    beginGesture(label);
    onChange(zero);
    onCommit?.(zero);
    setDetent(false);
    // Remount the zero tick so its one-shot flash restarts on every reset.
    setFlashKey((n) => n + 1);
    endGesture();
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (disabled || e.button !== 0) return;
    const el = track.current!;
    el.setPointerCapture(e.pointerId);
    const r = el.getBoundingClientRect();
    beginGesture(label);
    // Click on the track jumps there; then the drag is relative.
    const raw = lo + clamp((e.clientX - r.left) / r.width, 0, 1) * (hi - lo);
    const start = e.detail > 1 ? value : snapTo(raw, e.shiftKey, e.altKey, r.width);
    drag.current = { x: e.clientX, v: start, w: r.width };
    if (e.detail <= 1) {
      updates.cancel();
      const d = hasZero && !e.altKey && start === zero && nearZero(raw, r.width, false);
      latest.current = { value: start, detent: d };
      onChange(start);
      setDetent(d);
    }
    setDragging(true);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const k = e.altKey ? 0.25 : 1;
    const raw = d.v + ((e.clientX - d.x) / d.w) * (hi - lo) * k;
    const v = snapTo(raw, e.shiftKey, e.altKey, d.w);
    const near = hasZero && !e.altKey && v === zero && nearZero(raw, d.w, false);
    latest.current = { value: v, detent: near };
    updates.push({ value: v, detent: near });
  };
  const onPointerUp = () => {
    const hadDrag = drag.current !== null;
    updates.flush();
    if (hadDrag) onCommit?.(latest.current.value);
    drag.current = null;
    setDragging(false);
    endGesture();
  };
  const onSliderKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    const step = (snap ?? (hi - lo) / 100) * (e.shiftKey ? 10 : 1) * (e.altKey ? 0.25 : 1);
    let next: number | null = null;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = value - step;
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = value + step;
    else if (e.key === 'Home') next = lo;
    else if (e.key === 'End') next = hi;
    else if (e.key === 'Enter' && hasZero) {
      e.preventDefault();
      e.stopPropagation();
      resetToZero();
      return;
    }
    if (next == null) return;
    e.preventDefault();
    // The global arrow shortcuts switch frames; a focused slider owns them.
    e.stopPropagation();
    next = clamp(next, lo, hi);
    noteEdit(label);
    onChange(next);
  };
  const fillFrom = frac(clamp(zero, lo, hi));
  const fillTo = frac(value);

  const commitText = () => {
    if (text == null) return;
    const n = p.parse ? p.parse(text) : Number.parseFloat(text.replace(',', '.').replace(/[^0-9.+-eE]/g, ''));
    setText(null);
    if (n != null && Number.isFinite(n)) {
      noteEdit(label);
      onChange(clamp(n, lo, hi));
      onCommit?.(clamp(n, lo, hi));
    }
  };

  return (
    <div
      className={'row scrub-row' + (disabled ? ' disabled' : '') + (dragging ? ' dragging' : '') + (detent ? ' detent' : '')}
      title={disabled ? reason : undefined}
      data-testid={p.testId}
      data-dragging={dragging || undefined}
      data-detent={detent || undefined}
    >
      <span className="row-label">
        {label}
        {sublabel && <span className="sub">{sublabel}</span>}
      </span>
      <div
        ref={track}
        className="scrub"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={resetToZero}
        onKeyDown={onSliderKeyDown}
        role="slider"
        aria-label={label}
        aria-valuemin={lo}
        aria-valuemax={hi}
        aria-valuenow={value}
        aria-valuetext={format(value)}
        aria-disabled={disabled || undefined}
        tabIndex={disabled ? -1 : 0}
      >
        <div className={'track' + (gradient ? ' gradient' : '')} style={gradient ? { background: gradient } : undefined} />
        {!gradient && (
          <div className="fill" style={{ left: `${Math.min(fillFrom, fillTo) * 100}%`, width: `${Math.abs(fillTo - fillFrom) * 100}%` }} />
        )}
        <div className="ticks" aria-hidden>
          {TICKS.map((t, i) => (
            <span key={t} className={'tick' + (i % 2 === 0 ? ' major' : '')} style={{ left: `${t}%` }} />
          ))}
        </div>
        {blocked && <div className="blocked" style={{ left: `${frac(blocked[0]) * 100}%`, width: `${(frac(blocked[1]) - frac(blocked[0])) * 100}%` }} />}
        {hasZero && (
          <div key={flashKey} className={'zero' + (flashKey > 0 ? ' flash' : '')} style={{ left: `${frac(zero) * 100}%` }} />
        )}
        <div className="knob" style={{ left: `${frac(value) * 100}%` }} />
      </div>
      <input
        className="value-field"
        value={text ?? format(value)}
        disabled={disabled}
        onFocus={(e) => {
          setText(format(value));
          e.currentTarget.select();
        }}
        onChange={(e) => setText(e.target.value)}
        onBlur={commitText}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') {
            setText(null);
            (e.target as HTMLInputElement).blur();
          }
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const step = snap ?? (hi - lo) / 100;
            noteEdit(label);
            const v = clamp(value + (e.key === 'ArrowUp' ? step : -step), lo, hi);
            onChange(v);
            setText(format(v));
          }
        }}
        aria-label={label + ' value'}
      />
    </div>
  );
}

export const signed = (digits: number) => (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(digits);
export const parseSigned = (s: string) => {
  const n = Number.parseFloat(s.replace('−', '-').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

// ---------------------------------------------------------------- ToggleRow

export function ToggleRow(p: { label: string; sublabel?: string; on: boolean; onChange: (v: boolean) => void; disabled?: boolean; reason?: string; testId?: string }) {
  const toggle = () => {
    if (p.disabled) return;
    noteEdit(p.label);
    p.onChange(!p.on);
  };
  return (
    <div
      className={'row toggle-row' + (p.disabled ? ' disabled' : '')}
      title={p.disabled ? p.reason : undefined}
      onClick={toggle}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          toggle();
        }
      }}
      role="switch"
      aria-checked={p.on}
      aria-label={p.label}
      aria-disabled={p.disabled || undefined}
      tabIndex={p.disabled ? -1 : 0}
      data-testid={p.testId}
    >
      <span className="row-label">
        {p.label}
        {p.sublabel && <span className="sub">{p.sublabel}</span>}
      </span>
      <span className={'checkbox' + (p.on ? ' on' : '')} />
    </div>
  );
}

export function Checkbox(p: { on: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  return (
    <button
      className={'checkbox' + (p.on ? ' on' : '')}
      disabled={p.disabled}
      onClick={() => {
        if (p.label) noteEdit(p.label);
        p.onChange(!p.on);
      }}
      aria-label={p.label}
      role="checkbox"
      aria-checked={p.on}
    />
  );
}

// ----------------------------------------------------------------- PillMenu

export interface PillOption<T> {
  value: T;
  label: string;
  badge?: string;
  disabled?: boolean;
  group?: string;
}

export function PillMenu<T extends string | number>(p: {
  label?: string;
  options: PillOption<T>[];
  value: T;
  onChange: (v: T) => void;
  fill?: boolean;
  disabled?: boolean;
  reason?: string;
  testId?: string;
  display?: string;
}) {
  const cur = p.options.find((o) => o.value === p.value);
  let lastGroup: string | undefined;
  const pill = (
    <Menu.Root>
      <Menu.Trigger asChild disabled={p.disabled}>
        <button className={'pill-menu' + (p.fill ? ' fill' : '')} data-testid={p.testId} title={p.disabled ? p.reason : undefined}>
          <span>{p.display ?? cur?.label ?? String(p.value)}</span>
          <svg width="12" height="8" viewBox="0 0 12 8" aria-hidden>
            <path d="M1.5 2L6 6.5 10.5 2" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="start" sideOffset={4}>
          {p.options.map((o) => {
            const header = o.group && o.group !== lastGroup ? o.group : null;
            lastGroup = o.group;
            return (
              <div key={String(o.value)}>
                {header && <Menu.Label>{header}</Menu.Label>}
                <Menu.Item
                  disabled={o.disabled}
                  onSelect={() => {
                    if (p.label) noteEdit(p.label);
                    p.onChange(o.value);
                  }}
                >
                  <Menu.Check checked={o.value === p.value} />
                  {o.label}
                  {o.badge && (
                    <span className="cine-pill" style={{ marginLeft: 8 }}>
                      {o.badge}
                    </span>
                  )}
                </Menu.Item>
              </div>
            );
          })}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
  if (!p.label) return pill;
  return (
    <div className={'row' + (p.disabled ? ' disabled' : '')} title={p.disabled ? p.reason : undefined}>
      <span className="row-label">{p.label}</span>
      {pill}
    </div>
  );
}

// ---------------------------------------------------------------- UnitField

export function NumberField(p: { value: number; decimals: number; onCommit: (v: number) => void; disabled?: boolean; width?: number; label?: string }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => setText(null), [p.value]);
  return (
    <input
      className="unit-field"
      style={p.width ? { width: p.width } : undefined}
      value={text ?? p.value.toFixed(p.decimals)}
      disabled={p.disabled}
      aria-label={p.label}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        if (text != null) {
          const n = Number.parseFloat(text.replace(',', '.'));
          if (Number.isFinite(n)) {
            if (p.label) noteEdit(p.label);
            p.onCommit(n);
          }
          setText(null);
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') {
          setText(null);
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}

// ----------------------------------------------------------- SegmentedSwitch

export function SegmentedSwitch<T extends string>(p: { options: { value: T; label: string; marked?: boolean; markHelp?: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <SelectionGroup>
      <div className="segmented" role="tablist">
        {p.options.map((o) => {
          const active = o.value === p.value;
          return (
            <button
              key={o.value}
              className={'motion-indicator-host' + (active ? ' on' : '')}
              role="tab"
              aria-selected={active}
              onClick={() => {
                noteEdit(o.label);
                p.onChange(o.value);
              }}
            >
              <SelectionIndicator active={active} className="motion-indicator" />
              {o.label}
              {o.marked && <span className="mark" title={o.markHelp} />}
            </button>
          );
        })}
      </div>
    </SelectionGroup>
  );
}
