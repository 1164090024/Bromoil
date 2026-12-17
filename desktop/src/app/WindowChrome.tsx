// WindowChrome.tsx — the frameless window's own chrome, living inside the
// top-bar cards: the Bromoil application menu, the drag region, and the
// minimize / maximize / close controls.
//
// The browser harness has no native frame to replace, so WindowControls
// renders nothing outside Tauri; the menu and drag area are safe no-ops there.

import { useEffect, useState } from 'react';
import { ChevronDown, WindowClose, WindowMaximize, WindowMinimize, WindowRestore } from '../controls/icons';
import { BromoilMark, BromoilWordmark } from '../design/brand/BromoilBrand';
import { Menu } from '../design/primitives';
import { inTauri } from '../host/transport';
import { tz } from '../i18n';
import { platform } from '../platform';
import { appMenuModel, shortcutLabel } from './menus';

export function AppMenuButton() {
  const groups = appMenuModel();
  return (
    <Menu.Root>
      <Menu.Trigger asChild>
        <button type="button" className="app-menu-trigger" data-testid="app-menu" aria-label={tz('Bromoil menu', 'Bromoil 菜单')}>
          <BromoilMark className="app-menu-mark" />
          <BromoilWordmark className="app-menu-wordmark" />
          <span className="sr-only">Bromoil</span>
          <ChevronDown size={15} className="app-menu-chevron" />
        </button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="start" sideOffset={6} className="app-menu-root" data-testid="app-menu-content">
          {groups.map((group) => (
            <Menu.Sub key={group.id}>
              <Menu.SubTrigger className="app-menu-group" data-testid={`app-menu-${group.id}`}>
                {group.label}
              </Menu.SubTrigger>
              <Menu.Portal>
                <Menu.SubContent className="app-menu-sub" sideOffset={6} alignOffset={-6}>
                  {group.items.map((entry, i) =>
                    entry.kind === 'separator' ? (
                      <Menu.Separator key={`sep-${i}`} />
                    ) : (
                      <Menu.Item key={entry.label} className="plain app-menu-item" onSelect={entry.action}>
                        <span>{entry.label}</span>
                        {entry.accelerator && <span className="menu-shortcut">{shortcutLabel(entry.accelerator)}</span>}
                      </Menu.Item>
                    ),
                  )}
                </Menu.SubContent>
              </Menu.Portal>
            </Menu.Sub>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

export function DragRegion({ className = '' }: { className?: string }) {
  return (
    <div
      className={'drag-region' + (className ? ` ${className}` : '')}
      data-testid="drag-region"
      aria-hidden="true"
      onMouseDown={(e) => {
        if (e.button !== 0 || e.detail !== 1) return;
        if (inTauri()) void platform().windowStartDragging();
      }}
      onDoubleClick={() => {
        if (inTauri()) void platform().windowToggleMaximize();
      }}
    />
  );
}

export function WindowControls() {
  const tauri = inTauri();
  const [maximized, setMaximized] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    if (!tauri) return;
    return platform().onWindowState((m, f) => {
      setMaximized(m);
      setFullscreen(f);
    });
  }, [tauri]);

  if (!tauri || fullscreen) return null;

  const restoreLabel = maximized ? tz('Restore', '还原') : tz('Maximize', '最大化');
  return (
    <div className="window-controls" data-testid="window-controls">
      <button type="button" className="window-control" aria-label={tz('Minimize', '最小化')} title={tz('Minimize', '最小化')} onClick={() => void platform().windowMinimize()}>
        <WindowMinimize />
      </button>
      <button
        type="button"
        className="window-control"
        aria-label={restoreLabel}
        title={restoreLabel}
        onClick={() => void platform().windowToggleMaximize().then(setMaximized)}
      >
        {maximized ? <WindowRestore /> : <WindowMaximize />}
      </button>
      <button type="button" className="window-control close" aria-label={tz('Close', '关闭')} title={tz('Close', '关闭')} onClick={() => void platform().windowClose()}>
        <WindowClose />
      </button>
    </div>
  );
}
