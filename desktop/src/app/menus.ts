// menus.ts — the in-app application menu (formerly the native Tauri menu bar).
//
// The window is frameless and its chrome is one card: the Bromoil menu in the
// top bar reads this model and renders the same seven groups with the same
// actions and shortcuts. Ctrl shortcuts are handled by keys.ts (the webview
// owns them now); single-key shortcuts are named in the label only — see
// keys.ts for why they must never be modifiers (trap 32).

import { tz } from '../i18n';
import { openDialog, openExport, openFilesDialog, restartHost, revealSettings } from './actions';
import {
  copySettings,
  currentFitZoom,
  pasteSettings,
  redo,
  resetAdjustments,
  resetCrop,
  resetParams,
  selectAllFrames,
  selectRelative,
  setGeometry,
  setPages,
  setTool,
  syncSettings,
  toggleAdjustments,
  toggleCompare,
  undo,
  zoomStep,
  zoomTo,
  zoomToFit,
} from '../state/session';
import { settingsStore } from '../state/settings';
import { turned } from '@shared/geometry';
import { platform } from '../platform';

export type MenuEntry = { kind: 'item'; label: string; action: () => void; accelerator?: string } | { kind: 'separator' };

export interface AppMenuModel {
  id: string;
  label: string;
  items: MenuEntry[];
}

const item = (label: string, action: () => void, accelerator?: string): MenuEntry => ({ kind: 'item', label, action, accelerator });
const sep = (): MenuEntry => ({ kind: 'separator' });

/** Display form of a CmdOrCtrl accelerator, e.g. `Ctrl+Shift+O`. */
export function shortcutLabel(accelerator: string): string {
  return accelerator.replace('CmdOrCtrl', 'Ctrl');
}

export function appMenuModel(): AppMenuModel[] {
  return [
    {
      id: 'file',
      label: tz('File', '文件'),
      items: [
        item(tz('Open Folder…', '打开文件夹…'), () => void openDialog(), 'CmdOrCtrl+O'),
        item(tz('Open Photographs…', '打开照片…'), () => void openFilesDialog(), 'CmdOrCtrl+Shift+O'),
        item(tz('Export…', '导出…'), openExport, 'CmdOrCtrl+E'),
        sep(),
        item(tz('Settings…', '设置…'), () => setPages({ settingsOpen: true }), 'CmdOrCtrl+,'),
        sep(),
        item(tz('Quit', '退出'), () => void platform().windowClose(), 'CmdOrCtrl+Q'),
      ],
    },
    {
      id: 'edit',
      label: tz('Edit', '编辑'),
      items: [
        item(tz('Undo', '撤销'), undo, 'CmdOrCtrl+Z'),
        item(tz('Redo', '重做'), redo, 'CmdOrCtrl+Shift+Z'),
        sep(),
        item(tz('Copy Settings', '拷贝设置'), copySettings, 'CmdOrCtrl+Shift+C'),
        item(tz('Paste Settings', '粘贴设置'), () => void pasteSettings(), 'CmdOrCtrl+Shift+V'),
        sep(),
        item(tz('Select All Photos', '选择全部照片'), selectAllFrames, 'CmdOrCtrl+A'),
        item(tz('Sync Settings', '同步设置'), () => void syncSettings()),
      ],
    },
    {
      id: 'view',
      label: tz('View', '显示'),
      items: [
        item(tz('Zoom In', '放大'), () => zoomStep(1, currentFitZoom), 'CmdOrCtrl+='),
        item(tz('Zoom Out', '缩小'), () => zoomStep(-1, currentFitZoom), 'CmdOrCtrl+-'),
        item(tz('Zoom to Fit  ( , )', '适合窗口  ( , )'), zoomToFit, 'CmdOrCtrl+0'),
        item(tz('Zoom to 100 %  ( . )', '缩放到 100 %  ( . )'), () => zoomTo(1)),
        sep(),
        item(
          tz('Toggle Side Panels', '显示/隐藏侧栏'),
          () => {
            const s = settingsStore.getState();
            const c = !(s.leftCollapsed && s.rightCollapsed);
            s.set('leftCollapsed', c);
            s.set('rightCollapsed', c);
          },
          'CmdOrCtrl+B',
        ),
        item(tz('Toggle Filmstrip', '显示/隐藏胶片条'), () => settingsStore.getState().set('filmstripCollapsed', !settingsStore.getState().filmstripCollapsed), 'CmdOrCtrl+Shift+F'),
        // Single-key shortcuts are named in the label only, never accelerators (trap 32).
        item(tz('Clipping Warnings  (J)', '剪切警告  (J)'), () => settingsStore.getState().set('clipWarn', !settingsStore.getState().clipWarn)),
        item(tz('Full Screen', '全屏'), () => void platform().toggleFullscreen(), 'F11'),
        sep(),
        item(tz('Bypass / Restore Adjustments', '停用 / 恢复调整'), toggleAdjustments, 'CmdOrCtrl+Shift+B'),
        item(tz('Before / After  (Y)', '前后对比  (Y)'), toggleCompare),
        sep(),
        item(tz('Restart Render Service', '重启渲染服务'), () => void restartHost(), 'CmdOrCtrl+Alt+R'),
      ],
    },
    {
      id: 'frame',
      label: tz('Frame', '照片'),
      items: [
        item(tz('Previous  (←)', '上一张  (←)'), () => selectRelative(-1)),
        item(tz('Next  (→)', '下一张  (→)'), () => selectRelative(1)),
        sep(),
        item(tz('Reset Film, Paper, Camera and Enlarger', '重置胶片、相纸、相机与放大机'), resetParams),
        item(tz('Reset Adjustments', '重置调整'), resetAdjustments),
        item(tz('Reveal Settings in File Manager', '在文件管理器中显示设置'), () => void revealSettings()),
      ],
    },
    {
      id: 'crop',
      label: tz('Crop', '裁剪'),
      items: [
        item(tz('Rotate Left', '向左旋转'), () => setGeometry((g) => turned(g, -1)), 'CmdOrCtrl+Alt+['),
        item(tz('Rotate Right', '向右旋转'), () => setGeometry((g) => turned(g, 1)), 'CmdOrCtrl+Alt+]'),
        item(tz('Flip Horizontally', '水平翻转'), () => setGeometry((g) => ({ ...g, flipH: !g.flipH }))),
        item(tz('Flip Vertically', '垂直翻转'), () => setGeometry((g) => ({ ...g, flipV: !g.flipV }))),
        sep(),
        item(tz('Reset Crop', '重置裁剪'), resetCrop),
      ],
    },
    {
      id: 'tool',
      label: tz('Tool', '工具'),
      items: [
        item(tz('Select  (V)', '选择  (V)'), () => setTool('select')),
        item(tz('Hand  (H)', '抓手  (H)'), () => setTool('hand')),
        item(tz('Crop  (C)', '裁剪  (C)'), () => setTool('crop')),
      ],
    },
    {
      id: 'help',
      label: tz('Help', '帮助'),
      items: [
        item(tz('Keyboard Shortcuts…', '键盘快捷键…'), () => setPages({ shortcutsOpen: true }), 'F1'),
        item(tz('About Bromoil', '关于 Bromoil'), () => setPages({ aboutOpen: true })),
        item(tz('Show Logs', '显示日志'), () => void platform().appPaths().then((p) => platform().reveal(p.logs))),
      ],
    },
  ];
}
