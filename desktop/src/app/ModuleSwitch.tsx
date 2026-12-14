// ModuleSwitch.tsx — Library vs Develop (G / D), the one piece of chrome both
// modules share.

import { TabStrip } from '../design/primitives';
import { tz } from '../i18n';
import { setModule, useSession } from '../state/session';

export function ModuleSwitch() {
  const module = useSession((s) => s.module);
  const items = [
    { id: 'library', label: tz('Library', '图库'), title: tz('Library (G)', '图库（G）') },
    { id: 'develop', label: tz('Develop', '显影'), title: tz('Develop (D)', '显影（D）') },
  ] as const;
  return <TabStrip items={items} value={module} onChange={setModule} variant="module" ariaLabel={tz('Module', '模块')} />;
}
