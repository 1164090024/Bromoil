// ModuleSwitch.tsx — Library vs Develop (G / D), the one piece of chrome both
// modules share.

import { tz } from '../i18n';
import { setModule, useSession } from '../state/session';

export function ModuleSwitch() {
  const module = useSession((s) => s.module);
  return (
    <div className="module-switch" role="tablist" aria-label={tz('Module', '模块')}>
      <button role="tab" aria-selected={module === 'library'} className={module === 'library' ? 'on' : ''} title={tz('Library (G)', '图库（G）')} onClick={() => setModule('library')}>
        {tz('Library', '图库')}
      </button>
      <button role="tab" aria-selected={module === 'develop'} className={module === 'develop' ? 'on' : ''} title={tz('Develop (D)', '显影（D）')} onClick={() => setModule('develop')}>
        {tz('Develop', '显影')}
      </button>
    </div>
  );
}
