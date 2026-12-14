// StatusBar.tsx — the window's quiet bottom line: what the engine is doing on
// the left, the open frame's own facts on the right. A click copies the line
// (the top bar used to carry this text; it belongs here now).

import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { ChevronDown, ChevronUp, Funnel } from '../controls/icons';
import { tz } from '../i18n';
import { CopyStateIcon, useCopyFeedback } from '../motion/primitives';
import { baseName } from '../platform';
import { flagSelection, rateSelection, useSession } from '../state/session';
import { settingsStore, useSettings } from '../state/settings';
import { type MarkFlag, type SortOrder, markOf, visibleFrames } from '@shared/library';

export function StatusBar() {
  const selection = useSession((s) => s.selection);
  const status = useSession((s) => s.status);
  const developing = useSession((s) => s.developing);
  const native = useSession((s) => s.sourceSize ?? s.nativeSize);
  const view = useSession((s) => s.view);
  const fitZoom = useSession((s) => s.fitZoom);
  const badge = useSession((s) => s.badge);
  const hello = useSession((s) => s.hello);
  const stripCollapsed = useSettings((s) => s.filmstripCollapsed);
  const pixel = useSession((s) => s.cursorPixel);
  const frames = useSession((s) => s.frames);
  const marks = useSession((s) => s.marks);
  const minRating = useSettings((s) => s.minRating);
  const flagFilter = useSettings((s) => s.flagFilter);
  const sortOrder = useSettings((s) => s.sortOrder);
  const shown = visibleFrames(frames, marks, { minRating, flag: flagFilter, sort: sortOrder }).length;
  const filtered = minRating > 0 || flagFilter !== 'all';
  const set = settingsStore.getState().set;
  const { copied, flash } = useCopyFeedback(1200);

  const pct = Math.round((view.fit ? fitZoom : view.zoom) * 100);
  const busy = developing ? status || tz('Developing…', '正在配光…') : status;
  const message = busy || (selection ? tz('Ready', '就绪') : tz('No frame open — open a file or drop a folder', '未打开照片——打开文件或拖入文件夹'));
  const facts = selection
    ? [baseName(selection), native ? `${native.width}×${native.height}` : '', hello?.mock ? 'mock host' : 'sRGB', `${pct} %`, badge ?? ''].filter(Boolean).join(' · ')
    : '';

  const copy = () => {
    const text = [message, facts].filter(Boolean).join(' — ');
    const written = navigator.clipboard?.writeText(text);
    if (!written) return;
    void written.then(flash);
  };

  return (
    <div className="status-bar" data-testid="status-bar">
      <button type="button" className="status-text" title={message} onClick={copy}>
        {copied ? (
          <>
            <CopyStateIcon copied /> {tz('Copied', '已复制')}
          </>
        ) : (
          `${developing ? '⏳ ' : ''}${message}`
        )}
      </button>
      {selection && (
        <span className="status-marks" data-testid="status-marks">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              className={'star' + (markOf(marks, selection).rating >= n ? ' on' : '')}
              title={tz(`${n} star${n === 1 ? '' : 's'}`, `${n} 星`)}
              onClick={() => rateSelection(markOf(marks, selection).rating === n ? 0 : n)}
            >
              ★
            </button>
          ))}
          <button
            className={'mark-flag pick' + (markOf(marks, selection).flag === 'pick' ? ' on' : '')}
            title={tz('Pick (P)', '保留（P）')}
            onClick={() => flagSelection(markOf(marks, selection).flag === 'pick' ? 'none' : 'pick')}
          >
            ●
          </button>
          <button
            className={'mark-flag reject' + (markOf(marks, selection).flag === 'reject' ? ' on' : '')}
            title={tz('Reject (X)', '排除（X）')}
            onClick={() => flagSelection(markOf(marks, selection).flag === 'reject' ? 'none' : 'reject')}
          >
            ×
          </button>
        </span>
      )}
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild disabled={!frames.length}>
          <button
            type="button"
            className={'status-filter' + (filtered ? ' active' : '')}
            title={tz('Filter and sort the filmstrip', '筛选与排序胶片条')}
            data-testid="library-filter"
          >
            <Funnel />
            <span className="num">{filtered ? `${shown}/${frames.length}` : frames.length}</span>
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content className="menu" sideOffset={6} align="end">
            <DropdownMenu.Label className="menu-label">{tz('Stars', '星级')}</DropdownMenu.Label>
            {[0, 1, 2, 3, 4, 5].map((n) => (
              <DropdownMenu.Item key={n} className="menu-item" onSelect={() => set('minRating', n)}>
                <span className="check">{minRating === n ? '✓' : ''}</span>
                {n === 0 ? tz('All ratings', '全部星级') : tz(`${n} stars or more`, `${n} 星及以上`)}
              </DropdownMenu.Item>
            ))}
            <DropdownMenu.Separator className="menu-sep" />
            <DropdownMenu.Label className="menu-label">{tz('Flag', '旗标')}</DropdownMenu.Label>
            {([
              ['all', tz('All flags', '全部旗标')],
              ['pick', tz('Picks only', '仅保留')],
              ['reject', tz('Rejects only', '仅排除')],
              ['none', tz('Unflagged only', '仅无旗标')],
            ] as const).map(([value, label]) => (
              <DropdownMenu.Item key={value} className="menu-item" onSelect={() => set('flagFilter', value as MarkFlag | 'all')}>
                <span className="check">{flagFilter === value ? '✓' : ''}</span>
                {label}
              </DropdownMenu.Item>
            ))}
            <DropdownMenu.Separator className="menu-sep" />
            <DropdownMenu.Label className="menu-label">{tz('Order', '排序')}</DropdownMenu.Label>
            {([
              ['name', tz('File name', '文件名')],
              ['date', tz('Date', '日期')],
              ['rating', tz('Rating', '评分')],
            ] as const).map(([value, label]) => (
              <DropdownMenu.Item key={value} className="menu-item" onSelect={() => set('sortOrder', value as SortOrder)}>
                <span className="check">{sortOrder === value ? '✓' : ''}</span>
                {label}
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      {pixel && (
        <span className="status-pixel num" data-testid="pixel-readout" title={tz('Displayed sRGB pixel under the cursor', '光标处显示像素（sRGB）')}>
          R {pixel.r} · G {pixel.g} · B {pixel.b}
        </span>
      )}
      <span className="status-meta num" title={facts || undefined}>
        {facts}
      </span>
      <button
        type="button"
        className="status-toggle"
        aria-pressed={!stripCollapsed}
        title={stripCollapsed ? tz('Show the filmstrip (Ctrl+Shift+F)', '显示胶片条（Ctrl+Shift+F）') : tz('Hide the filmstrip (Ctrl+Shift+F)', '隐藏胶片条（Ctrl+Shift+F）')}
        onClick={() => settingsStore.getState().set('filmstripCollapsed', !stripCollapsed)}
        data-testid="filmstrip-toggle"
      >
        {stripCollapsed ? <ChevronUp /> : <ChevronDown />}
      </button>
    </div>
  );
}
