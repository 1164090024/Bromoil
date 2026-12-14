// main.tsx — boot: theme, language, interface scale, keys, menu, session.

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './motion/motion.css';
import './styles/theme.css';
import { MotionProvider } from './motion/MotionProvider';
import { TooltipProvider } from './design/primitives';
import { setLanguage } from './i18n';
import { settingsStore } from './state/settings';
import { boot } from './state/session';
import { App } from './app/App';
import { installKeys } from './windows/keys';
import { MENU_CHORDS, installMenu } from './windows/menus';
import { inTauri } from './host/transport';
import { useSettings } from './state/settings';
import { applySetting, refreshDensity, refreshUiScale, watchUiScale } from './state/uiScale';

function applySettings() {
  const s = settingsStore.getState();
  setLanguage(s.language);
  applySetting(s.interfaceScale);
}
applySettings();
void refreshUiScale(settingsStore.getState().interfaceScale);
watchUiScale(() => settingsStore.getState().interfaceScale);
window.addEventListener('resize', refreshDensity);

let lastLanguage = settingsStore.getState().language;
let lastScale = settingsStore.getState().interfaceScale;
settingsStore.subscribe((s) => {
  applySettings();
  if (s.interfaceScale !== lastScale) {
    lastScale = s.interfaceScale;
    void refreshUiScale(s.interfaceScale);
  }
  if (s.language !== lastLanguage) {
    lastLanguage = s.language;
    if (inTauri()) void installMenu().catch((e) => console.error('menu', e));
  }
});

installKeys(inTauri() ? MENU_CHORDS : new Set());
if (inTauri()) void installMenu().catch((e) => console.error('menu', e));

// The webview's own context menu (Reload / Inspect) is not the app's.
if (import.meta.env.PROD) window.addEventListener('contextmenu', (e) => e.preventDefault());

function Root() {
  // Re-render everything on a language change: strings are looked up at render.
  useSettings((s) => s.language);
  return <App />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionProvider>
      <TooltipProvider>
        <Root />
      </TooltipProvider>
    </MotionProvider>
  </StrictMode>,
);

void boot();

// For the layout harness and for debugging from the webview inspector.
import { sessionStore } from './state/session';
import { frameImages } from './state/frames';
(window as unknown as Record<string, unknown>).__spk = { sessionStore, settingsStore, frameImages };
