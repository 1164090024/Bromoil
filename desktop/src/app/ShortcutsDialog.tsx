// ShortcutsDialog.tsx — the discoverable keyboard map (? or F1, Help menu).

import { Dialog } from '../design/primitives';
import { tz } from '../i18n';
import { setPages, useSession } from '../state/session';

interface Group {
  title: string;
  rows: { keys: string; label: string }[];
}

function groups(): Group[] {
  const row = (keys: string, en: string, zh: string) => ({ keys, label: tz(en, zh) });
  return [
    {
      title: tz('File', '文件'),
      rows: [
        row('Ctrl+O', 'Open folder', '打开文件夹'),
        row('Ctrl+Shift+O', 'Open photographs', '打开照片'),
        row('Ctrl+E', 'Export', '导出'),
        row('Ctrl+,', 'Settings', '设置'),
      ],
    },
    {
      title: tz('Edit', '编辑'),
      rows: [
        row('Ctrl+Z', 'Undo', '撤销'),
        row('Ctrl+Shift+Z / Ctrl+Y', 'Redo', '重做'),
        row('Ctrl+Shift+C', 'Copy settings', '拷贝设置'),
        row('Ctrl+Shift+V', 'Paste settings', '粘贴设置'),
        row('Ctrl+Shift+B', 'Bypass / restore adjustments', '停用 / 恢复调整'),
      ],
    },
    {
      title: tz('View', '显示'),
      rows: [
        row('Ctrl++ / Ctrl+−', 'Zoom in / out', '放大 / 缩小'),
        row(',  or  Ctrl+0', 'Fit to window', '适合窗口'),
        row('.', 'Zoom to 100 %', '缩放到 100%'),
        row('Space (hold)', 'Show the original', '按住显示原片'),
        row('Y', 'Before / after split', '前后对比'),
        row('J', 'Clipping warnings', '剪切警告'),
        row('Ctrl+B', 'Toggle side panels', '显示 / 隐藏侧栏'),
        row('Ctrl+Shift+F', 'Toggle filmstrip', '显示 / 隐藏胶片条'),
        row('F11', 'Full screen', '全屏'),
      ],
    },
    {
      title: tz('Tools and frame', '工具与照片'),
      rows: [
        row('V / H / C', 'Select / Hand / Crop', '选择 / 抓手 / 裁剪'),
        row('W', 'White-balance picker', '白平衡吸管'),
        row('← / →', 'Previous / next frame', '上一张 / 下一张'),
        row('0–5', 'Star rating', '星级'),
        row('P / X / U', 'Pick / reject / clear flag', '保留 / 排除 / 清除旗标'),
        row('G / D', 'Library / Develop', '图库 / 显影'),
        row('Ctrl+Alt+[ / ]', 'Rotate left / right', '向左 / 向右旋转'),
        row('Ctrl+Alt+R', 'Restart the render service', '重启渲染服务'),
      ],
    },
    {
      title: tz('Library', '图库'),
      rows: [
        row('Arrows', 'Move through photographs', '在照片间移动'),
        row('Shift+Arrows', 'Extend the selection', '扩展选择'),
        row('Ctrl+A', 'Select all loaded photographs', '选择已加载的全部照片'),
        row('Enter', 'Open in Develop', '在显影中打开'),
        row('0–5, P, X, U', 'Rate / flag', '评分 / 旗标'),
      ],
    },
    {
      title: tz('Help', '帮助'),
      rows: [
        row('?  or  F1', 'This shortcut list', '此快捷键列表'),
        row('Esc', 'Cancel tool, close dialog', '取消工具、关闭对话框'),
      ],
    },
  ];
}

export function ShortcutsDialog() {
  const open = useSession((s) => s.shortcutsOpen);
  const list = groups();
  return (
    <Dialog
      open={open}
      onClose={() => setPages({ shortcutsOpen: false })}
      title={tz('Keyboard Shortcuts', '键盘快捷键')}
      testId="shortcuts"
      doneLabel={tz('Done', '完成')}
    >
      <div className="dialog-body shortcuts-body">
        {list.map((g) => (
          <section key={g.title} className="shortcut-group">
            <h3>{g.title}</h3>
            <dl className="shortcut-list">
              {g.rows.map((r) => (
                <div key={r.keys + r.label} className="shortcut-row">
                  <dt>
                    <kbd>{r.keys}</kbd>
                  </dt>
                  <dd>{r.label}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
