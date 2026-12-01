import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { AppErrorBoundary, attemptStaleChunkAutoRecovery } from './components/AppErrorBoundary';
import {
  MERGED_PREVIEW_QUERY_PARAM,
  setPendingMergedPreviewNotice,
} from './capygame/config/appVersion';
import { PwaService } from './services/PwaService';
import './index.css';

if (typeof window !== 'undefined') {
  (window as unknown as Record<string, unknown>).capyPwa = PwaService;
  try {
    const bootUrl = new URL(window.location.href);
    let urlChanged = false;
    const mergedPreviewId = bootUrl.searchParams.get(MERGED_PREVIEW_QUERY_PARAM);
    if (mergedPreviewId !== null) {
      setPendingMergedPreviewNotice(mergedPreviewId);
      bootUrl.searchParams.delete(MERGED_PREVIEW_QUERY_PARAM);
      urlChanged = true;
    }
    if (bootUrl.searchParams.has('_cb')) {
      bootUrl.searchParams.delete('_cb');
      urlChanged = true;
    }
    if (urlChanged) {
      window.history.replaceState(null, '', bootUrl.toString());
    }
  } catch {
    // Ignored
  }
  window.addEventListener('vite:preloadError', (event: Event) => {
    const payload =
      (event as Event & { payload?: unknown }).payload ??
      'Failed to fetch dynamically imported module';
    if (attemptStaleChunkAutoRecovery(payload)) {
      event.preventDefault();
    }
  });
  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    if (attemptStaleChunkAutoRecovery(event.reason)) {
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
