// HistoryPanel.tsx — the open frame's edit steps, newest first. A row jumps
// the document to that state; rows after the current one are the redo path.

import { Ellipsis, Redo, Reset } from '../../../controls/icons';
import { IconButton, Menu } from '../../../design/primitives';
import { tz } from '../../../i18n';
import { LayoutItem, LayoutList } from '../../../motion/primitives';
import { clearHistory, jumpTo, redo, undo, useSession } from '../../../state/session';

export function HistoryPanel() {
  const history = useSession((s) => s.history);
  const index = useSession((s) => s.historyIndex);
  const selection = useSession((s) => s.selection);
  if (!selection || history.length === 0) {
    return <p className="rail-empty">{tz('Open a frame to keep a history of its edits.', '打开一张照片后记录编辑历史。')}</p>;
  }
  const previous = index > 0 ? history[index - 1] : null;
  const next = index < history.length - 1 ? history[index + 1] : null;
  return (
    <div className="panel-section" data-testid="history-panel">
      <div className="panel-head">
        <span className="panel-title">{tz('History', '历史')}</span>
        <div className="history-actions">
          <IconButton
            label={tz('Undo (Ctrl+Z)', '撤销 (Ctrl+Z)')}
            title={previous ? tz(`Undo: ${previous.label}`, `撤销：${previous.label}`) : tz('Nothing to undo', '没有可撤销的操作')}
            disabled={!previous}
            onClick={undo}
            data-testid="history-undo"
          >
            <Reset />
          </IconButton>
          <IconButton
            label={tz('Redo (Ctrl+Shift+Z)', '重做 (Ctrl+Shift+Z)')}
            title={next ? tz(`Redo: ${next.label}`, `重做：${next.label}`) : tz('Nothing to redo', '没有可重做的操作')}
            disabled={!next}
            onClick={redo}
            data-testid="history-redo"
          >
            <Redo />
          </IconButton>
          <Menu.Root>
            <Menu.Trigger asChild>
              <IconButton label={tz('History actions', '历史操作')} data-testid="history-actions">
                <Ellipsis />
              </IconButton>
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Content align="end" sideOffset={4}>
                <Menu.Item disabled={history.length <= 1} onSelect={clearHistory} data-testid="history-clear">
                  <Menu.Check />
                  {tz('Clear the history', '清除历史')}
                </Menu.Item>
              </Menu.Content>
            </Menu.Portal>
          </Menu.Root>
        </div>
      </div>
      <div className="history-list" role="listbox" aria-label={tz('History', '历史')}>
        <LayoutList>
          {history
            .map((h, i) => ({ h, i }))
            .reverse()
            .map(({ h, i }) => (
              <LayoutItem key={`${i}-${h.label}`}>
                <button
                  className={'history-row' + (i === index ? ' current' : '') + (i > index ? ' future' : '')}
                  onClick={() => jumpTo(i)}
                  title={h.label}
                  data-step={i}
                >
                  <span className="history-dot" />
                  <span className="history-label">{h.label}</span>
                  {i === index && <span className="history-now">{tz('current', '当前')}</span>}
                </button>
              </LayoutItem>
            ))}
        </LayoutList>
      </div>
    </div>
  );
}
