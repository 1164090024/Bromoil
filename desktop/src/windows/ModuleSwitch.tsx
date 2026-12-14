// ModuleSwitch.tsx — Library vs Develop (G / D), the one piece of chrome both
// modules share.

import { tz } from '../i18n';
import { SelectionGroup, SelectionIndicator } from '../motion/primitives';
import { setModule, useSession } from '../state/session';

export function ModuleSwitch() {
  const module = useSession((s) => s.module);
  const tabs = [
    { id: 'library', label: tz('Library', '图库'), title: tz('Library (G)', '图库（G）') },
    { id: 'develop', label: tz('Develop', '显影'), title: tz('Develop (D)', '显影（D）') },
  ] as const;
  return (
    <SelectionGroup>
      <div className="module-switch" role="tablist" aria-label={tz('Module', '模块')}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={module === tab.id}
            className={'motion-indicator-host' + (module === tab.id ? ' on' : '')}
            title={tab.title}
            onClick={() => setModule(tab.id)}
          >
            <SelectionIndicator active={module === tab.id} className="motion-indicator" />
            {tab.label}
          </button>
        ))}
      </div>
    </SelectionGroup>
  );
}
