// EditorWindow.tsx — three regions and a filmstrip (ARCHITECTURE §7.1):
// Film and Print (left) | top bar + canvas + filmstrip | Parameters (right).
// The rails and the filmstrip are draggable; their widths/heights live in the
// settings store, so a restart puts the workspace back as it was.

import { useState } from 'react';
import { Canvas } from '../canvas/Canvas';
import { LeftRail } from '../panels/LeftRail';
import { RightRail } from '../panels/RightRail';
import { FILMSTRIP_HEIGHT, LEFT_WIDTH, RIGHT_WIDTH, SETTINGS_DEFAULT, settingsStore, useSettings } from '../state/settings';
import { useSession } from '../state/session';
import { tz } from '../i18n';
import { Filmstrip } from './Filmstrip';
import { Resizer } from './Resizer';
import { StatusBar } from './StatusBar';
import { TopBar } from './TopBar';
import { AboutDialog, HostFailure, SettingsDialog } from './Dialogs';
import { ExportPage } from '../export/ExportPage';
import { LibraryPage } from '../library/LibraryPage';

export function EditorWindow() {
  const left = useSettings((s) => s.leftCollapsed);
  const right = useSettings((s) => s.rightCollapsed);
  const strip = useSettings((s) => s.filmstripCollapsed);
  const leftWidth = useSettings((s) => s.leftWidth);
  const rightWidth = useSettings((s) => s.rightWidth);
  const stripHeight = useSettings((s) => s.filmstripHeight);
  const batch = useSession((s) => s.batchExporting);
  const module = useSession((s) => s.module);
  // While a handle is down the grid follows the pointer; the store is written once on release.
  const [liveLeft, setLiveLeft] = useState<number | null>(null);
  const [liveRight, setLiveRight] = useState<number | null>(null);
  const [liveStrip, setLiveStrip] = useState<number | null>(null);
  const lw = liveLeft ?? leftWidth;
  const rw = liveRight ?? rightWidth;
  const sh = liveStrip ?? stripHeight;
  const set = settingsStore.getState().set;

  if (module === 'library') {
    return (
      <div className="window">
        <LibraryPage />
        <SettingsDialog />
        <AboutDialog />
      </div>
    );
  }

  return (
    <div className="window">
      <div
        className="editor"
        style={
          {
            ['--left-col' as string]: left ? '0px' : `${lw}px`,
            ['--right-col' as string]: right ? '0px' : `${rw}px`,
            ['--left-handle' as string]: left ? '0px' : '5px',
            ['--right-handle' as string]: right ? '0px' : '5px',
            ['--filmstrip-height' as string]: `${sh}px`,
            pointerEvents: batch ? 'none' : undefined,
          } as React.CSSProperties
        }
        data-testid="editor"
      >
        {left ? <div /> : <LeftRail />}
        {left ? (
          <div />
        ) : (
          <Resizer
            orientation="vertical"
            value={lw}
            min={LEFT_WIDTH[0]}
            max={LEFT_WIDTH[1]}
            reset={SETTINGS_DEFAULT.leftWidth}
            label={tz('Resize the film rail', '调整胶片栏宽度')}
            onPreview={setLiveLeft}
            onCommit={(v) => {
              setLiveLeft(null);
              set('leftWidth', v);
            }}
          />
        )}
        <main className="centre" style={{ position: 'relative' }}>
          <TopBar />
          <Canvas />
          {!strip && (
            <Resizer
              orientation="horizontal"
              inverted
              value={sh}
              min={FILMSTRIP_HEIGHT[0]}
              max={FILMSTRIP_HEIGHT[1]}
              reset={SETTINGS_DEFAULT.filmstripHeight}
              label={tz('Resize the filmstrip', '调整胶片条高度')}
              onPreview={setLiveStrip}
              onCommit={(v) => {
                setLiveStrip(null);
                set('filmstripHeight', v);
              }}
            />
          )}
          {!strip && <Filmstrip />}
          <HostFailure />
        </main>
        {right ? (
          <div />
        ) : (
          <Resizer
            orientation="vertical"
            inverted
            value={rw}
            min={RIGHT_WIDTH[0]}
            max={RIGHT_WIDTH[1]}
            reset={SETTINGS_DEFAULT.rightWidth}
            label={tz('Resize the adjustments rail', '调整参数栏宽度')}
            onPreview={setLiveRight}
            onCommit={(v) => {
              setLiveRight(null);
              set('rightWidth', v);
            }}
          />
        )}
        {right ? <div /> : <RightRail />}
      </div>
      <StatusBar />
      <SettingsDialog />
      <AboutDialog />
      <ExportPage />
    </div>
  );
}
