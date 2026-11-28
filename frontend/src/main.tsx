import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/base.css';
import './styles/app.css';
import { App } from './App';

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js');
  });
}

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element missing');
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>
);
