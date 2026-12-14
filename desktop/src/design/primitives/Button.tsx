// Button.tsx — the two button weights the interface has.
//
// `secondary` is the default pill with a hairline; `primary` is the accent and
// belongs to one action per surface. Anything more specific (a pill menu, a tab)
// is its own primitive, not a variant of this.

import type { ComponentPropsWithRef } from 'react';

export interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: 'secondary' | 'primary';
}

export function Button({ variant = 'secondary', className, ...rest }: ButtonProps) {
  return <button className={['btn', variant === 'primary' ? 'primary' : '', className].filter(Boolean).join(' ')} {...rest} />;
}
