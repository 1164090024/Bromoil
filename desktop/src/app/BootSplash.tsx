// BootSplash.tsx — the Safelight instrument as the opening screen.
//
// A full-screen ground plane with the ink-B mark and script wordmark over a
// miniature of the signature ScrubSlider: the lamp breathes while the app
// boots, the rail and fader step through four real startup stages (catalog →
// engine → ready), the readout shows the stage percent, and the overlay fades
// out when boot is done.

import { useEffect, useRef, useState } from 'react';
import { BromoilMark, BromoilWordmark } from '../design/brand/BromoilBrand';
import { useI18n } from '../i18n';
import { motionTokens } from '../motion/tokens';
import { useSession } from '../state/session';
import { BOOT_FRACTION, bootPercent, bootReadout, bootStageLabel } from './bootSplashModel';

const TICKS = [0, 12.5, 25, 37.5, 50, 62.5, 75, 87.5, 100] as const;
/** Keep the opening on screen long enough to read on a fast machine. */
const MIN_SHOW_MS = 650;
/** Let "Ready" register before the fade starts. */
const READY_HOLD_MS = 220;
const EXIT_MS = motionTokens.duration.exit * 1000;

type Phase = 'visible' | 'leaving' | 'gone';

export function BootSplash() {
  const stage = useSession((s) => s.bootStage);
  const done = useSession((s) => s.bootDone);
  const { tz } = useI18n();
  const [phase, setPhase] = useState<Phase>('visible');
  const shownAt = useRef(Date.now());

  useEffect(() => {
    if (!done || phase !== 'visible') return;
    // A failed host leaves at once so the error banner is what appears;
    // a normal boot honours the minimum show and the short "Ready" hold.
    const elapsed = Date.now() - shownAt.current;
    const wait = stage === 'ready' ? Math.max(0, MIN_SHOW_MS - elapsed) + READY_HOLD_MS : 0;
    const timer = window.setTimeout(() => setPhase('leaving'), wait);
    return () => window.clearTimeout(timer);
  }, [done, stage, phase]);

  useEffect(() => {
    if (phase !== 'leaving') return;
    const timer = window.setTimeout(() => setPhase('gone'), EXIT_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);

  if (phase === 'gone') return null;
  const frac = BOOT_FRACTION[stage];
  const label = bootStageLabel(stage, tz);

  return (
    <div
      className={'boot-splash' + (phase === 'leaving' ? ' is-leaving' : '')}
      data-testid="boot-splash"
      data-stage={stage}
      role="status"
      aria-live="polite"
    >
      <div className="boot-splash-inner">
        <div className="boot-splash-brand">
          <BromoilMark className="boot-splash-mark" />
          <BromoilWordmark className="boot-splash-wordmark" />
          <span className="sr-only">Bromoil</span>
        </div>
        <div className="boot-splash-sub">Film &amp; print studio</div>
        <div className="boot-splash-instrument" aria-hidden="true">
          <span className="working-lamp boot-splash-lamp" data-motion="essential" />
          <div className="boot-rail">
            <div className="boot-fill" style={{ width: `${frac * 100}%` }} />
            <div className="boot-ticks">
              {TICKS.map((tick, i) => (
                <span
                  key={tick}
                  className={'boot-tick' + (i % 2 === 0 ? ' major' : '') + (tick <= bootPercent(stage) ? ' lit' : '')}
                  style={{ left: `${tick}%` }}
                />
              ))}
            </div>
            <div className="boot-fader" style={{ left: `${frac * 100}%` }} />
          </div>
          <div className="boot-readout num">{bootReadout(stage)}</div>
        </div>
        <div className="boot-stage">{label}</div>
      </div>
    </div>
  );
}
