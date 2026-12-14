// HistoryPanel.tsx — the open frame's edit steps, newest first. A row jumps
// the document to that state; rows after the current one are the redo path.

import { Reset } from '../../../controls/icons';
import { IconButton } from '../../../design/primitives';
import { tz } from '../../../i18n';
import { clearHistory, jumpTo, useSession } from '../../../state/session';
import { useUiScale } from '../../../state/uiScale';

export function HistoryPanel() {
  const history = useSession((s) => s.history);
  const index = useSession((s) => s.historyIndex);
  const selection = useSession((s) => s.selection);
  const scale = useUiScale();
  if (!selection || history.length === 0) {
    return <p className="rail-empty">{tz('Open a frame to keep a history of its edits.', '打开一张照片后记录编辑历史。')}</p>;
  }
  return (
    <div className="panel-section" data-testid="history-panel">
      <div className="panel-head">
        <span className="panel-title">{tz('History', '历史')}</span>
        <IconButton
          label={tz('Clear the history', '清除历史')}
          style={{ width: 20 * scale, height: 18 * scale }}
          disabled={history.length <= 1}
          onClick={clearHistory}
          data-testid="history-clear"
        >
          <Reset />
        </IconButton>
      </div>
      <div className="history-list" role="listbox" aria-label={tz('History', '历史')}>
        {history
          .map((h, i) => (
            <button
              key={`${i}-${h.label}`}
              className={'history-row' + (i === index ? ' current' : '') + (i > index ? ' future' : '')}
              onClick={() => jumpTo(i)}
              title={h.label}
              data-step={i}
            >
              <span className="history-dot" />
              <span className="history-label">{h.label}</span>
              {i === index && <span className="history-now">{tz('current', '当前')}</span>}
            </button>
          ))
          .reverse()}
      </div>
    </div>
  );
}
