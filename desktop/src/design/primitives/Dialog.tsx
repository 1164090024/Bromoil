// Dialog.tsx — the one modal shell: overlay, titled content, a footer with the
// caller's actions and the Done close.
//
// Radix owns focus trapping and escape; this owns the app's structure so every
// dialog looks and behaves the same. `doneLabel` is the caller's because the
// primitive does not know the language.

import * as RadixDialog from '@radix-ui/react-dialog';
import type { ReactNode } from 'react';
import { Button } from './Button';

export interface DialogProps {
  open: boolean;
  onClose?: () => void;
  title: string;
  children: ReactNode;
  actions?: ReactNode;
  /** The primary close label. Omit it when the dialog has no Done action. */
  doneLabel?: string;
  testId?: string;
}

export function Dialog({ open, onClose, title, children, actions, doneLabel, testId }: DialogProps) {
  return (
    <RadixDialog.Root open={open} onOpenChange={(o) => !o && onClose?.()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="dialog-overlay" />
        <RadixDialog.Content className="dialog" data-testid={testId} aria-describedby={undefined}>
          <RadixDialog.Title asChild>
            <h2>{title}</h2>
          </RadixDialog.Title>
          {children}
          {(actions || doneLabel) && (
            <div className="dialog-actions">
              {actions}
              {doneLabel && (
                <RadixDialog.Close asChild>
                  <Button variant="primary">{doneLabel}</Button>
                </RadixDialog.Close>
              )}
            </div>
          )}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
