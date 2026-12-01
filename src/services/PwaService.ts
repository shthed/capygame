// PwaService - Progressive Web App Lifecycle, Service Worker Registration & Install Prompt Management

import { resolveCapyGameReleaseChannel } from '../capygame/config/appVersion';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt(): Promise<void>;
}

type PwaListener = () => void;

class PwaServiceClass {
  private deferredPrompt: BeforeInstallPromptEvent | null = null;
  private listeners: Set<PwaListener> = new Set();
  private registration: ServiceWorkerRegistration | null = null;
  private cacheWarmPromise: Promise<void> | null = null;
  private hasUpdate = false;

  constructor() {
    if (typeof window !== 'undefined') {
      this.init();
    }
  }

  private init() {
    try {
      // 1. Listen for the browser install prompt event
      window.addEventListener('beforeinstallprompt', (e: Event) => {
        // Prevent automatic mini-infobar on mobile Chrome
        e.preventDefault();
        this.deferredPrompt = e as BeforeInstallPromptEvent;
        this.notifyListeners();
      });

      // 2. Listen for successful installation
      window.addEventListener('appinstalled', () => {
        this.deferredPrompt = null;
        this.notifyListeners();
      });

      // 3. Register Service Worker (web environment only, bypassing native Android wrapper, Cloud Run preview proxy, and beta/PR preview branches)
      let swSupported = false;
      try {
        swSupported = 'serviceWorker' in navigator && Boolean(navigator.serviceWorker);
      } catch {
        swSupported = false;
      }

      const host = window.location.hostname || '';
      const isCloudRunPreview = host.endsWith('.run.app');
      if (isCloudRunPreview) {
        try {
          sessionStorage.removeItem('warmup_start_time');
          sessionStorage.removeItem('warmup_last_reload_time');
          sessionStorage.removeItem('warmup_failed_sent');
        } catch {
          // Ignore storage restrictions
        }
        if (swSupported) {
          navigator.serviceWorker
            .getRegistrations()
            .then((regs) => Promise.allSettled(regs.map((r) => r.unregister())))
            .catch(() => {});
        }
        return;
      }

      // Beta and PR preview branches (/beta/, /pull/<num>/) redeploy frequently with new Vite chunk hashes.
      // Never pin them in a Service Worker cache; proactively unregister any stale SW and purge scope-local caches
      // without touching sibling Production caches.
      const releaseChannel = resolveCapyGameReleaseChannel();
      if (releaseChannel.isBetaOrPreview) {
        const ownScopeUrl = new URL('./', window.location.href);
        const ownScopeHref = ownScopeUrl.href;
        const ownScopePath = ownScopeUrl.pathname;
        if (swSupported) {
          navigator.serviceWorker
            .getRegistrations()
            .then((regs) =>
              Promise.allSettled(
                regs.filter((r) => r.scope === ownScopeHref).map((r) => r.unregister())
              )
            )
            .catch(() => {});
        }
        if ('caches' in window && window.caches) {
          window.caches
            .keys()
            .then((keys) =>
              Promise.allSettled(
                keys
                  .filter((k) => k.startsWith('capygame-cache-') && k.endsWith(`:${ownScopePath}`))
                  .map((k) => window.caches.delete(k))
              )
            )
            .catch(() => {});
        }
        return;
      }

      if (swSupported) {
        const scheduleSwRegistration = () => {
          const win = window as Window & {
            requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
          };
          if (typeof win.requestIdleCallback === 'function') {
            win.requestIdleCallback(
              () => {
                this.registerServiceWorker();
              },
              { timeout: 1500 }
            );
          } else {
            window.setTimeout(() => {
              this.registerServiceWorker();
            }, 1500);
          }
        };
        if (document.readyState === 'complete') {
          scheduleSwRegistration();
        } else {
          window.addEventListener('load', scheduleSwRegistration, { once: true });
        }
      }
    } catch (err) {
      console.warn('[PWA] Initialization skipped due to restricted browser context:', err);
    }
  }

  private async registerServiceWorker() {
    try {
      // Relative registration maintains invariance across GitHub Pages root, PR previews, and local dev
      const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
      this.registration = reg;

      // Warm scope-isolated cache with active DOM scripts, stylesheets, and loaded module resources
      if ('caches' in window) {
        this.cacheWarmPromise = (async () => {
          try {
            if (typeof navigator !== 'undefined' && navigator.onLine === false) {
              return;
            }
            await navigator.serviceWorker.ready;
            if (typeof navigator !== 'undefined' && navigator.onLine === false) {
              return;
            }
            const scopePath = new URL('./', window.location.href).pathname;
            const cacheName = `capygame-cache-v2:${scopePath}`;
            const cache = await caches.open(cacheName);
            const urlSet = new Set<string>();

            const shouldCacheUrl = (u: string) => {
              if (!u) return false;
              let parsed: URL;
              try {
                parsed = new URL(u, window.location.href);
              } catch {
                return false;
              }
              return (
                parsed.origin === window.location.origin &&
                !parsed.pathname.includes('/__vite_ping') &&
                !parsed.pathname.includes('/__aistudio') &&
                !parsed.pathname.includes('/_aistudio') &&
                !parsed.pathname.includes('/__cookie_check') &&
                !parsed.pathname.endsWith('/sw.js') &&
                !parsed.pathname.endsWith('/warmup.html') &&
                !parsed.pathname.endsWith('/forbidden.html')
              );
            };

            document.querySelectorAll('script[src], link[rel="stylesheet"]').forEach((el) => {
              const src = 'src' in el ? (el as HTMLScriptElement).src : (el as HTMLLinkElement).href;
              if (shouldCacheUrl(src)) urlSet.add(src);
            });

            if (typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function') {
              for (const entry of performance.getEntriesByType('resource')) {
                if (shouldCacheUrl(entry.name)) {
                  urlSet.add(entry.name);
                }
              }
            }

            await Promise.allSettled(
              Array.from(urlSet).map(async (u) => {
                if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                  return;
                }
                const existing = await cache.match(u, { ignoreVary: true });
                if (existing) return;
                const resp = await fetch(u, { cache: 'force-cache' });
                if (resp && resp.status === 200) {
                  await cache.put(u, resp);
                }
              })
            );
          } catch {
            // Ignored
          }
        })();
      }

      // Surface an already-waiting service worker update immediately
      if (reg.waiting && navigator.serviceWorker.controller) {
        this.hasUpdate = true;
        this.notifyListeners();
      }

      // Handle updates found
      reg.addEventListener('updatefound', () => {
        const newWorker = reg.installing;
        if (!newWorker) return;

        newWorker.addEventListener('statechange', () => {
          try {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              this.hasUpdate = true;
              this.notifyListeners();
            }
          } catch {
            // Ignored
          }
        });
      });
    } catch (err) {
      console.warn('[PWA] Service worker registration error:', err);
    }
  }

  public async waitUntilOfflineReady(): Promise<void> {
    if (this.cacheWarmPromise) {
      await this.cacheWarmPromise;
    }
  }

  public get isInstallable(): boolean {
    return this.deferredPrompt !== null;
  }

  public get isStandalone(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      return (
        window.matchMedia('(display-mode: standalone)').matches ||
        (navigator as any).standalone === true ||
        document.referrer.includes('android-app://')
      );
    } catch {
      return false;
    }
  }

  public get isUpdateAvailable(): boolean {
    return this.hasUpdate;
  }

  public async promptInstall(): Promise<boolean> {
    if (!this.deferredPrompt) {
      return false;
    }

    try {
      await this.deferredPrompt.prompt();
      const choice = await this.deferredPrompt.userChoice;
      this.deferredPrompt = null;
      this.notifyListeners();
      return choice.outcome === 'accepted';
    } catch (err) {
      console.warn('[PWA] Install prompt failed:', err);
      this.deferredPrompt = null;
      this.notifyListeners();
      return false;
    }
  }

  public applyUpdate() {
    if (this.registration && this.registration.waiting) {
      let reloaded = false;
      const doReload = () => {
        if (reloaded) return;
        reloaded = true;
        window.location.reload();
      };
      if ('serviceWorker' in navigator && navigator.serviceWorker) {
        navigator.serviceWorker.addEventListener('controllerchange', doReload, { once: true });
      }
      this.registration.waiting.postMessage({ type: 'SKIP_WAITING' });
      window.setTimeout(doReload, 1500);
    }
  }

  public subscribe(listener: PwaListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notifyListeners() {
    this.listeners.forEach((listener) => {
      try {
        listener();
      } catch (err) {
        console.error('[PWA] Listener notification failed:', err);
      }
    });
  }
}

export const PwaService = new PwaServiceClass();
