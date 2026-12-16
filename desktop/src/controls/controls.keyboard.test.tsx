// @vitest-environment jsdom
// ToggleRow is a div role=switch: it must be reachable by Tab and flipped by
// Space/Enter like a native control, not only by pointer click.

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../state/session', () => ({
  beginGesture: vi.fn(),
  endGesture: vi.fn(),
  noteEdit: vi.fn(),
}));

import { ToggleRow } from './controls';

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('ToggleRow keyboard', () => {
  it('is focusable and flips on Space and Enter', () => {
    const onChange = vi.fn();
    act(() => {
      root.render(<ToggleRow label="Grain" on={false} onChange={onChange} />);
    });
    const sw = host.querySelector<HTMLElement>('[role="switch"]')!;
    expect(sw.tabIndex).toBe(0);
    expect(sw.getAttribute('aria-checked')).toBe('false');
    sw.focus();
    expect(document.activeElement).toBe(sw);

    act(() => {
      sw.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    });
    expect(onChange).toHaveBeenCalledWith(true);

    act(() => {
      sw.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    });
    expect(onChange).toHaveBeenLastCalledWith(true);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('is not tabbable while disabled and ignores keys', () => {
    const onChange = vi.fn();
    act(() => {
      root.render(<ToggleRow label="Grain" on={false} onChange={onChange} disabled reason="not available" />);
    });
    const sw = host.querySelector<HTMLElement>('[role="switch"]')!;
    expect(sw.tabIndex).toBe(-1);
    expect(sw.getAttribute('aria-disabled')).toBe('true');
    act(() => {
      sw.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    });
    expect(onChange).not.toHaveBeenCalled();
  });
});
