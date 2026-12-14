// IconButton.tsx — a square, icon-only button with a real accessible name.
//
// `label` is both the aria-label and the native tooltip; `title` overrides the
// tooltip when the hint is longer than the name. `active` and `dim` are the two
// states the top bar and the rails use.

import type { ComponentPropsWithRef } from 'react';

export interface IconButtonProps extends Omit<ComponentPropsWithRef<'button'>, 'title'> {
  label: string;
  title?: string;
  active?: boolean;
  dim?: boolean;
}

export function IconButton({ label, title, active, dim, className, children, ...rest }: IconButtonProps) {
  return (
    <button
      className={['icon-btn', active ? 'active' : '', dim ? 'dim' : '', className].filter(Boolean).join(' ')}
      aria-label={label}
      title={title ?? label}
      {...rest}
    >
      {children}
    </button>
  );
}
