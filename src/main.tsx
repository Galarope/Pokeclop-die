import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App, pageLoaders } from './App';
import { whenIdle } from './lib/idle';
import { initSettings } from './lib/settings';
import './styles/global.css';

initSettings();
whenIdle(() => Object.values(pageLoaders).forEach((load) => load().catch(() => undefined)));

// En production, #root contient déjà le squelette pré-rendu (scripts/prerender.tsx) : le premier rendu réutilise ces
// nœuds au lieu de les recréer, sans clignotement.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
