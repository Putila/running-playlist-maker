import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
// Imported for the side effect of configuring i18next before anything renders.
import './i18n/index.ts';
import App from './App.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
