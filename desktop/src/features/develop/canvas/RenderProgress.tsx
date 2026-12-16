// RenderProgress.tsx — a quiet progress card over the picture while the
// engine develops a film/paper change. Appears only after the render outlives
// a short delay, so fast cache hits and slider drags do not flash.

import { useEffect, useState } from 'react';
import { useI18n } from '../../../i18n';
import { useSession, type RenderProgress } from '../../../state/session';

const SHOW_DELAY_MS = 120;

function stageLabel(progress: RenderProgress, tz: (en: string, zh: string) => string): string {
  const stage = progress.stage;
  if (stage === 'opening') return tz('Opening the photograph…', '正在打开照片…');
  if (stage === 'preparing' || stage === 'render' || stage === 'queued') {
    return progress.kind === 'full'
      ? tz('Rendering full resolution…', '正在渲染全尺寸…')
      : tz('Loading film filter…', '正在加载滤镜…');
  }
  if (stage === 'transform' || stage === 'encode') return tz('Finishing the picture…', '正在完成画面…');
  if (stage.startsWith('filming.expose')) return tz('Exposing the film…', '胶片曝光中…');
  if (stage.startsWith('filming.develop')) return tz('Developing the film…', '胶片显影中…');
  if (stage.startsWith('printing.expose')) return tz('Exposing the print…', '相纸曝光中…');
  if (stage.startsWith('printing.develop')) return tz('Developing the print…', '相纸显影中…');
  if (stage.startsWith('printing')) return tz('Printing on paper…', '相纸成像中…');
  if (stage.startsWith('scanning')) return tz('Scanning the print…', '正在扫描相纸…');
  if (stage.startsWith('preprocess')) return tz('Preparing the frame…', '正在准备画面…');
  return tz('Rendering…', '正在渲染…');
}

export function RenderProgressOverlay({ progress }: { progress: RenderProgress }) {
  const { tz } = useI18n();
  const film = useSession((s) => s.sidecar.params.filmStock);
  const paper = useSession((s) => s.sidecar.params.printStock);
  const catalog = useSession((s) => s.catalog);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setShown(true), SHOW_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);

  if (!shown) return null;
  const label = stageLabel(progress, tz);
  const percent = progress.fraction === null ? null : Math.round(progress.fraction * 100);
  const filmName = catalog.stock(film)?.name;
  const paperName = catalog.stock(paper)?.name;
  const detail =
    progress.stage === 'opening' || progress.stage === 'queued'
      ? ''
      : [filmName, paperName].filter(Boolean).join(' · ');

  return (
    <div
      className="render-progress"
      role="status"
      aria-live="polite"
      data-testid="render-progress"
      data-stage={progress.stage}
      data-kind={progress.kind}
    >
      <div className="render-progress-head">
        <span className="working-lamp render-progress-lamp" data-motion="essential" aria-hidden="true" />
        <span className="render-progress-spinner" aria-hidden="true" />
        <span className="render-progress-label">{label}</span>
        <span className="render-progress-pct num" data-testid="render-progress-pct">
          {percent === null ? '' : `${percent} %`}
        </span>
      </div>
      {detail && <div className="render-progress-detail">{detail}</div>}
      <div
        className={'render-progress-track' + (percent === null ? ' indeterminate' : '')}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent ?? undefined}
        aria-label={label}
      >
        <span
          className="render-progress-bar"
          style={percent === null ? undefined : { width: `${Math.max(4, Math.min(100, percent))}%` }}
        />
      </div>
    </div>
  );
}
