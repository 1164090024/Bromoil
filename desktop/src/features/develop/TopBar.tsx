// TopBar.tsx — the Develop window's bar, in three groups:
//   file    ◧ · open · export
//   tools   select · crop
//   view    original (hold) · before/after · zoom % · zoom out/in
//   act     [Process] · ◨
// The document's facts and the engine's status moved to the bottom status bar
// so the bar stays a set of actions rather than a readout.

import { IconButton, Menu } from '../../design/primitives';
import { BeforeAfter, ClipWarning, Crop, Cursor, Export, Import, SidebarLeft, SidebarRight, ZoomIn, ZoomOut } from '../../controls/icons';
import { t, tz } from '../../i18n';
import { currentFitZoom, setOriginal, setPages, setTool, solveNow, toggleCompare, useSession, zoomStep, zoomTo, zoomToFit } from '../../state/session';
import { settingsStore, useSettings } from '../../state/settings';
import { useUiScale } from '../../state/uiScale';
import { openDialog } from '../../app/actions';
import { ModuleSwitch } from '../../app/ModuleSwitch';
import { AppMenuButton, DragRegion, WindowControls } from '../../app/WindowChrome';

export function TopBar() {
  const leftCollapsed = useSettings((s) => s.leftCollapsed);
  const rightCollapsed = useSettings((s) => s.rightCollapsed);
  const tool = useSession((s) => s.tool);
  const selection = useSession((s) => s.selection);
  const engine = useSession((s) => s.engineSession);
  const developing = useSession((s) => s.developing);
  const original = useSession((s) => s.showingOriginal);
  const clipWarn = useSettings((s) => s.clipWarn);
  const comparing = useSession((s) => s.comparing);
  const view = useSession((s) => s.view);
  const zoomLocked = tool === 'crop';
  const fitZoom = useSession((s) => s.fitZoom);
  const pct = Math.round((view.fit ? fitZoom : view.zoom) * 100);
  const scale = useUiScale();

  return (
    <div className="topbar" data-testid="topbar">
      <AppMenuButton />
      <ModuleSwitch />
      <span className="topbar-sep" />
      {/* file */}
      <IconButton label={leftCollapsed ? t('helpDevelopRailShow') : t('helpDevelopRailHide')} onClick={() => settingsStore.getState().set('leftCollapsed', !leftCollapsed)}>
        <SidebarLeft />
      </IconButton>
      <span className="topbar-sep" />
      <IconButton label={t('helpOpen')} title={t('helpOpen') + ' (Ctrl+O)'} onClick={() => void openDialog()} data-testid="open-button">
        <Import />
      </IconButton>
      <IconButton label={t('helpExport')} title={t('helpExport') + ' (Ctrl+E)'} disabled={!selection} onClick={() => setPages({ exportOpen: true })} data-testid="export-button">
        <Export />
      </IconButton>

      {/* tools */}
      <span className="topbar-sep" />
      <IconButton label={t('helpSelect')} title={t('helpSelect') + ' (V)'} active={tool === 'select'} dim={tool !== 'select'} onClick={() => setTool('select')}>
        <Cursor />
      </IconButton>
      <IconButton label={tz('Crop', '裁剪')} title={tz('Crop (C)', '裁剪（C）')} active={tool === 'crop'} dim={tool !== 'crop'} onClick={() => setTool(tool === 'crop' ? 'select' : 'crop')} data-testid="crop-tool">
        <Crop />
      </IconButton>

      <DragRegion className="topbar-gap" />

      {/* view */}
      <button className={'action-pill' + (original ? ' active' : '')} disabled={!selection} onClick={() => setOriginal(!original)} title={tz('Show the camera’s own rendering, before any film simulation (Space, while held).', '显示相机自身的渲染，未经胶片模拟（按住空格键）。')}>
        {t('actionOriginal')}
      </button>
      <IconButton label={t('helpBeforeAfter')} title={t('helpBeforeAfter') + ' (Y)'} active={comparing} style={{ width: 34 * scale }} disabled={!selection} onClick={toggleCompare}>
        <BeforeAfter />
      </IconButton>
      <IconButton
        label={tz('Clipping warnings', '剪切警告')}
        title={tz('Clipping warnings (J)', '剪切警告（J）')}
        active={clipWarn}
        dim={!clipWarn}
        disabled={!selection}
        onClick={() => settingsStore.getState().set('clipWarn', !clipWarn)}
        data-testid="clip-warn"
      >
        <ClipWarning />
      </IconButton>
      <Menu.Root>
        <Menu.Trigger asChild disabled={zoomLocked}>
          <button className="zoom-pill" title={view.fit ? tz('Fitted to the window (,)', '适合窗口（,）') : tz('Zoom', '缩放')} data-testid="zoom-pill">
            {selection ? `${pct} %` : '—'}
          </button>
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content sideOffset={4}>
            <Menu.Item onSelect={zoomToFit}>
              <Menu.Check checked={view.fit} />
              {t('helpFit')}
            </Menu.Item>
            {[0.25, 0.5, 1, 2, 4].map((f) => (
              <Menu.Item key={f} onSelect={() => zoomTo(f)}>
                <Menu.Check checked={!view.fit && view.zoom === f} />
                {f * 100} %
              </Menu.Item>
            ))}
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      <IconButton label={t('helpZoomOut')} title={t('helpZoomOut') + ' (Ctrl+−)'} disabled={zoomLocked || !selection} onClick={() => zoomStep(-1, currentFitZoom)}>
        <ZoomOut />
      </IconButton>
      <IconButton label={t('helpZoomIn')} title={t('helpZoomIn') + ' (Ctrl++)'} disabled={zoomLocked || !selection} onClick={() => zoomStep(1, currentFitZoom)}>
        <ZoomIn />
      </IconButton>

      {/* act */}
      <span className="topbar-sep" />
      <button
        className="top-action"
        disabled={!engine || developing}
        onClick={() => void solveNow()}
        title={tz('Auto-exposure and the enlarger filter pack for this paper — print this frame.', '自动曝光并为这张相纸求解放大机滤色——印放这张照片。')}
        data-testid="process"
      >
        {developing ? '⏳ ' : ''}
        {t('actionSolve')}
      </button>
      <span className="topbar-sep" />
      <IconButton label={rightCollapsed ? t('helpEditRailShow') : t('helpEditRailHide')} onClick={() => settingsStore.getState().set('rightCollapsed', !rightCollapsed)}>
        <SidebarRight />
      </IconButton>
      <WindowControls />
    </div>
  );
}
