// Menu.tsx — the dropdown menu, styled once.
//
// Radix keeps the behaviour (focus, typeahead, collision); this wrapper supplies
// the app's classes so a call site writes Menu.Item, not
// className="menu-item". Menu.Check is the leading tick a selectable item uses.

import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import type { ComponentProps } from 'react';

function cx(...parts: (string | false | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

type ContentProps = ComponentProps<typeof DropdownMenu.Content>;
type ItemProps = ComponentProps<typeof DropdownMenu.Item>;
type LabelProps = ComponentProps<typeof DropdownMenu.Label>;
type SubTriggerProps = ComponentProps<typeof DropdownMenu.SubTrigger>;
type SubContentProps = ComponentProps<typeof DropdownMenu.SubContent>;

export const Menu = {
  Root: DropdownMenu.Root,
  Trigger: DropdownMenu.Trigger,
  Portal: DropdownMenu.Portal,
  Sub: DropdownMenu.Sub,

  Content({ className, ...rest }: ContentProps) {
    return <DropdownMenu.Content className={cx('menu', className)} {...rest} />;
  },

  SubTrigger({ className, ...rest }: SubTriggerProps) {
    return <DropdownMenu.SubTrigger className={cx('menu-item', 'menu-sub-trigger', className)} {...rest} />;
  },

  SubContent({ className, ...rest }: SubContentProps) {
    return <DropdownMenu.SubContent className={cx('menu', 'menu-sub-content', className)} {...rest} />;
  },

  Item({ className, ...rest }: ItemProps) {
    return <DropdownMenu.Item className={cx('menu-item', className)} {...rest} />;
  },

  Label({ className, ...rest }: LabelProps) {
    return <DropdownMenu.Label className={cx('menu-label', className)} {...rest} />;
  },

  Separator() {
    return <DropdownMenu.Separator className="menu-sep" />;
  },

  Check({ checked }: { checked?: boolean }) {
    return <span className="check">{checked ? '✓' : ''}</span>;
  },
};
