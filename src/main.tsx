import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import { invoke } from '@tauri-apps/api/core';

// Unter Windows liegt Mica/Acrylic hinter dem Fenster; dann werden die Flächen durchscheinend.
invoke<string>('window_material').then((m) => (document.documentElement.dataset.material = m)).catch(() => {});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
