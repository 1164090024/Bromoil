// App.tsx — which module is on top, and the overlays both modules share.
//
// The `.window` element is keyed by the module so the opacity entrance replays
// on a switch. Dialogs are hoisted out of it: Radix portals them to the body,
// so their position in the tree has no layout meaning.

import { ExportPage } from '../export/ExportPage';
import { LibraryPage } from '../library/LibraryPage';
import { useSession } from '../state/session';
import { AboutDialog, SettingsDialog } from '../windows/Dialogs';
import { DevelopWorkspace } from './DevelopWorkspace';

export function App() {
  const module = useSession((s) => s.module);
  return (
    <>
      <div className="window module-view" key={module}>
        {module === 'library' ? <LibraryPage /> : <DevelopWorkspace />}
      </div>
      <SettingsDialog />
      <AboutDialog />
      {module === 'develop' && <ExportPage />}
    </>
  );
}
