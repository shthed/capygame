import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { AppErrorBoundary, attemptStaleChunkAutoRecovery } from './components/AppErrorBoundary';
import { PwaService } from './services/PwaService';
import './index.css';

if (typeof window !== 'undefined') {
  (window as unknown as Record<string, unknown>).capyPwa = PwaService;
  window.addEventListener('vite:preloadError', (event: Event) => {
    const payload =
      (event as Event & { payload?: unknown }).payload ??
      'Failed to fetch dynamically imported module';
    if (attemptStaleChunkAutoRecovery(payload)) {
      event.preventDefault();
    }
  });
}

const rootElement = document.getElementById('root');
if (rootElement) {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    </React.StrictMode>
  );
  if (typeof window !== 'undefined') {
    (window as unknown as Record<string, unknown>).__capyBooted = true;
  }
}
