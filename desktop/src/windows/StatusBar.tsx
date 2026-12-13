// StatusBar.tsx — the window's quiet bottom line: what the engine is doing on
// the left, the open frame's own facts on the right. A click copies the line
// (the top bar used to carry this text; it belongs here now).

import { useState } from 'react';
import { ChevronDown, ChevronUp } from '../controls/icons';
import { tz } from '../i18n';
import { baseName } from '../platform';
import { useSession } from '../state/session';
import { settingsStore, useSettings } from '../state/settings';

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
  const [copied, setCopied] = useState(false);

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
    void written.then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    });
  };

  return (
    <div className="status-bar" data-testid="status-bar">
      <button type="button" className="status-text" title={message} onClick={copy}>
        {copied ? tz('Copied', '已复制') : `${developing ? '⏳ ' : ''}${message}`}
      </button>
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
