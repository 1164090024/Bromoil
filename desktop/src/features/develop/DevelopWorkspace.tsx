// DevelopWorkspace.tsx — the darkroom: the top bar, the three-region editor
// grid, the filmstrip and the status bar. The rails and the filmstrip are
// draggable; their widths/heights live in the settings store, so a restart puts
// the workspace back as it was.

import { useRef } from 'react';
import { Canvas } from './canvas/Canvas';
import { tz } from '../../i18n';
import { LeftRail } from './panels/LeftRail';
import { RightRail } from './panels/RightRail';
import { useSession } from '../../state/session';
import { FILMSTRIP_HEIGHT, LEFT_WIDTH, RIGHT_WIDTH, SETTINGS_DEFAULT, settingsStore, useSettings } from '../../state/settings';
import { useUiScale } from '../../state/uiScale';
import { HostFailure } from '../../app/Dialogs';
import { Filmstrip } from './Filmstrip';
import { Resizer } from './Resizer';
import { StatusBar } from './StatusBar';
import { TopBar } from './TopBar';
import { useResizable } from '../../app/useResizable';

export function DevelopWorkspace() {
  const left = useSettings((s) => s.leftCollapsed);
  const right = useSettings((s) => s.rightCollapsed);
  const strip = useSettings((s) => s.filmstripCollapsed);
  const leftWidth = useSettings((s) => s.leftWidth);
  const rightWidth = useSettings((s) => s.rightWidth);
  const stripHeight = useSettings((s) => s.filmstripHeight);
  const scale = useUiScale();
  const batch = useSession((s) => s.batchExporting);
  const set = settingsStore.getState().set;
  const editor = useRef<HTMLDivElement>(null);
  const paint = (name: string, value: number) => editor.current?.style.setProperty(name, `${value * scale}px`);

  const leftPane = useResizable({
    value: leftWidth,
    min: LEFT_WIDTH[0],
    max: LEFT_WIDTH[1],
    onCommit: (v) => set('leftWidth', v),
    onPreview: (v) => paint('--left-col', v),
  });
  const rightPane = useResizable({
    value: rightWidth,
    min: RIGHT_WIDTH[0],
    max: RIGHT_WIDTH[1],
    onCommit: (v) => set('rightWidth', v),
    onPreview: (v) => paint('--right-col', v),
  });
  const stripPane = useResizable({
    value: stripHeight,
    min: FILMSTRIP_HEIGHT[0],
    max: FILMSTRIP_HEIGHT[1],
    onCommit: (v) => set('filmstripHeight', v),
    onPreview: (v) => paint('--filmstrip-height', v),
  });
  // While a handle is down the grid follows the pointer; the store is written once on release.
  const resizing = leftPane.dragging || rightPane.dragging || stripPane.dragging;

  return (
    <>
      <TopBar />
      <div
        ref={editor}
        className={'editor' + (resizing ? ' resizing' : '')}
        style={
          {
            ['--left-col' as string]: left ? '0px' : `${leftPane.value * scale}px`,
            ['--right-col' as string]: right ? '0px' : `${rightPane.value * scale}px`,
            ['--left-handle' as string]: left ? '0px' : `${8 * scale}px`,
            ['--right-handle' as string]: right ? '0px' : `${8 * scale}px`,
            ['--filmstrip-height' as string]: `${stripPane.value * scale}px`,
            pointerEvents: batch ? 'none' : undefined,
          } as React.CSSProperties
        }
        data-testid="editor"
      >
        <LeftRail collapsed={left} />
        <Resizer
          orientation="vertical"
          value={leftPane.value}
          min={LEFT_WIDTH[0]}
          max={LEFT_WIDTH[1]}
          reset={SETTINGS_DEFAULT.leftWidth}
          label={tz('Resize the film rail', '调整胶片栏宽度')}
          collapsed={left}
          scale={scale}
          onPreview={leftPane.preview}
          onCommit={leftPane.commit}
        />
        <main className="centre" style={{ position: 'relative' }}>
          <Canvas />
          <Resizer
            orientation="horizontal"
            inverted
            value={stripPane.value}
            min={FILMSTRIP_HEIGHT[0]}
            max={FILMSTRIP_HEIGHT[1]}
            reset={SETTINGS_DEFAULT.filmstripHeight}
            label={tz('Resize the filmstrip', '调整胶片条高度')}
            collapsed={strip}
            scale={scale}
            onPreview={stripPane.preview}
            onCommit={stripPane.commit}
          />
          <Filmstrip collapsed={strip} />
          <HostFailure />
        </main>
        <Resizer
          orientation="vertical"
          inverted
          value={rightPane.value}
          min={RIGHT_WIDTH[0]}
          max={RIGHT_WIDTH[1]}
          reset={SETTINGS_DEFAULT.rightWidth}
          label={tz('Resize the adjustments rail', '调整参数栏宽度')}
          collapsed={right}
          scale={scale}
          onPreview={rightPane.preview}
          onCommit={rightPane.commit}
        />
        <RightRail collapsed={right} />
      </div>
      <StatusBar />
    </>
  );
}
