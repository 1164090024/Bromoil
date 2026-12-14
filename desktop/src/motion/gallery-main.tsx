// gallery-main.tsx — the dev-only entry for the motion gallery.

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './motion.css';
import '../styles/theme.css';
import { MotionProvider } from './MotionProvider';
import { MotionGallery } from './MotionGallery';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionProvider>
      <MotionGallery />
    </MotionProvider>
  </StrictMode>,
);
