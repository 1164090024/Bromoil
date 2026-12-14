// TabStrip.tsx — the one tab strip, in its three visual families.
//
// The rail's segmented box, the module switch and a dialog's tabs differ only
// in their class and their labels; the active indicator (one shared element
// sliding between owners) is the same. Keeping that mechanism here means no
// call site has to remember LayoutGroup scoping or the indicator markup.

import { Fragment, type ReactNode } from 'react';
import { SelectionGroup, SelectionIndicator } from '../../motion/primitives';
import { Tooltip } from './Tooltip';

export interface TabItem<T extends string> {
  id: T;
  label: ReactNode;
  /** The tooltip; the label is the accessible name. */
  title?: string;
}

export type TabVariant = 'rail' | 'module' | 'dialog';

const VARIANT_CLASS: Record<TabVariant, string> = {
  rail: 'rail-tabs',
  module: 'module-switch',
  dialog: 'tabs',
};

export interface TabStripProps<T extends string> {
  items: readonly TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  variant: TabVariant;
  ariaLabel?: string;
}

export function TabStrip<T extends string>({ items, value, onChange, variant, ariaLabel }: TabStripProps<T>) {
  return (
    <SelectionGroup>
      <div className={VARIANT_CLASS[variant]} role="tablist" aria-label={ariaLabel}>
        {items.map((item) => {
          const active = item.id === value;
          const button = (
            <button
              key={item.id}
              role="tab"
              aria-selected={active}
              className={'motion-indicator-host' + (active ? ' on' : '')}
              onClick={() => onChange(item.id)}
            >
              <SelectionIndicator active={active} className="motion-indicator" />
              {item.label}
            </button>
          );
          return item.title ? (
            <Tooltip key={item.id} label={item.title}>
              {button}
            </Tooltip>
          ) : (
            <Fragment key={item.id}>{button}</Fragment>
          );
        })}
      </div>
    </SelectionGroup>
  );
}
