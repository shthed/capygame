import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, it } from 'node:test';

const REPO_ROOT = process.cwd();
const SW_PATH = path.resolve(REPO_ROOT, 'public/sw.js');
const PWA_SERVICE_PATH = path.resolve(REPO_ROOT, 'src/services/PwaService.ts');

interface MockCacheEntry {
  url: string;
  response: Response;
}

class MockCache {
  public readonly entries = new Map<string, MockCacheEntry>();

  private resolveKey(req: Request | string): string {
    return typeof req === 'string' ? req : req.url;
  }

  async put(req: Request | string, res: Response): Promise<void> {
    const key = this.resolveKey(req);
    this.entries.set(key, { url: key, response: res.clone() });
  }

  async match(
    req: Request | string,
    opts?: { ignoreSearch?: boolean; ignoreVary?: boolean }
  ): Promise<Response | undefined> {
    const key = this.resolveKey(req);
    const direct = this.entries.get(key);
    if (direct) return direct.response.clone();
    if (opts?.ignoreSearch) {
      const stripped = key.split('?')[0];
      for (const [k, entry] of this.entries.entries()) {
        if (k.split('?')[0] === stripped) {
          return entry.response.clone();
        }
      }
    }
    return undefined;
  }
}

class MockCacheStorage {
  public readonly stores = new Map<string, MockCache>();

  async open(name: string): Promise<MockCache> {
    let cache = this.stores.get(name);
    if (!cache) {
      cache = new MockCache();
      this.stores.set(name, cache);
    }
    return cache;
  }

  async keys(): Promise<string[]> {
    return Array.from(this.stores.keys());
  }

  async delete(name: string): Promise<boolean> {
    return this.stores.delete(name);
  }
}

interface SwHarness {
  listeners: Map<string, Array<(event: any) => void>>;
  caches: MockCacheStorage;
  claimed: boolean;
  skippedWaiting: boolean;
  navPreloadEnabled: boolean;
  dispatchInstall: () => Promise<void>;
  dispatchActivate: () => Promise<void>;
  dispatchFetch: (
    url: string,
    opts?: { method?: string; mode?: string; preloadResponse?: Promise<Response | undefined> }
  ) => Promise<Response | null>;
  dispatchMessage: (data: unknown) => void;
}

function loadServiceWorkerHarness(
  scriptUrl: string,
  fetchImpl: (input: Request | string, init?: RequestInit) => Promise<Response>
): SwHarness {
  const swCode = fs.readFileSync(SW_PATH, 'utf8');
  const listeners = new Map<string, Array<(event: any) => void>>();
  const caches = new MockCacheStorage();
  const state = {
    claimed: false,
    skippedWaiting: false,
    navPreloadEnabled: false,
  };

  const parsedScriptUrl = new URL(scriptUrl);
  const selfObj: Record<string, unknown> = {
    location: parsedScriptUrl,
    addEventListener(type: string, fn: (event: any) => void) {
      const arr = listeners.get(type) ?? [];
      arr.push(fn);
      listeners.set(type, arr);
    },
    skipWaiting() {
      state.skippedWaiting = true;
      return Promise.resolve();
    },
    clients: {
      async claim() {
        state.claimed = true;
      },
    },
    registration: {
      navigationPreload: {
        async enable() {
          state.navPreloadEnabled = true;
        },
      },
    },
  };

  const sandbox = {
    self: selfObj,
    caches,
    fetch: fetchImpl,
    URL,
    Response,
    Headers,
    Request,
    console: {
      log: () => {},
      warn: () => {},
      error: () => {},
    },
  };

  vm.runInNewContext(swCode, sandbox, { filename: 'public/sw.js' });

  const dispatchLifecycle = async (type: 'install' | 'activate') => {
    const fns = listeners.get(type) ?? [];
    const promises: Promise<unknown>[] = [];
    for (const fn of fns) {
      fn({
        waitUntil(p: Promise<unknown>) {
          promises.push(p);
        },
      });
    }
    await Promise.all(promises);
  };

  const dispatchFetch = async (
    url: string,
    opts?: { method?: string; mode?: string; preloadResponse?: Promise<Response | undefined> }
  ): Promise<Response | null> => {
    const fns = listeners.get('fetch') ?? [];
    let responsePromise: Promise<Response> | null = null;
    const req = {
      url,
      method: opts?.method ?? 'GET',
      mode: opts?.mode ?? 'cors',
    };
    for (const fn of fns) {
      fn({
        request: req,
        preloadResponse: opts?.preloadResponse,
        respondWith(p: Promise<Response>) {
          responsePromise = p;
        },
      });
    }
    return responsePromise ? await responsePromise : null;
  };

  const dispatchMessage = (data: unknown) => {
    const fns = listeners.get('message') ?? [];
    for (const fn of fns) {
      fn({ data });
    }
  };

  return {
    listeners,
    caches,
    get claimed() {
      return state.claimed;
    },
    get skippedWaiting() {
      return state.skippedWaiting;
    },
    get navPreloadEnabled() {
      return state.navPreloadEnabled;
    },
    dispatchInstall: () => dispatchLifecycle('install'),
    dispatchActivate: () => dispatchLifecycle('activate'),
    dispatchFetch,
    dispatchMessage,
  };
}

describe('public/sw.js — Runtime lifecycle, cache purging, warmup defense, and offline fallbacks', () => {
  it('syncs CACHE_GENERATION identically between public/sw.js and PwaService.ts', () => {
    const swSrc = fs.readFileSync(SW_PATH, 'utf8');
    const pwaSrc = fs.readFileSync(PWA_SERVICE_PATH, 'utf8');
    const swMatch = swSrc.match(/const\s+CACHE_GENERATION\s*=\s*['"]([^'"]+)['"]/);
    assert.ok(swMatch, 'public/sw.js must declare CACHE_GENERATION');
    const swGen = swMatch[1];
    assert.ok(
      pwaSrc.includes(`capygame-cache-${swGen}:\${scopePath}`),
      `PwaService.ts must warm capygame-cache-${swGen}:\${scopePath} to match public/sw.js`
    );
  });

  it('activates v4 cache, purges stale same-scope v2/v3 & legacy caches, preserves sibling scopes, and claims clients', async () => {
    const sw = loadServiceWorkerHarness('https://capyboop.com/sw.js', async () => new Response('ok'));
    await sw.caches.open('capygame-cache-v2:/');
    await sw.caches.open('capygame-cache-v3:/');
    await sw.caches.open('capygame-cache-v4:/');
    await sw.caches.open('capy-cache-legacy-0');
    await sw.caches.open('capygame-cache-v4:/other-scope/');

    await sw.dispatchActivate();

    const remaining = await sw.caches.keys();
    assert.deepEqual(remaining.sort(), [
      'capygame-cache-v4:/',
      'capygame-cache-v4:/other-scope/',
    ]);
    assert.equal(sw.claimed, true);
    assert.equal(sw.navPreloadEnabled, true);
  });

  it('blocks Nginx warmup/auth HTML from poisoning cache storage during install and navigation', async () => {
    const fetchImpl = async (input: Request | string): Promise<Response> => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.endsWith('/index.html')) {
        return new Response('<html><title>Starting Server...</title></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        });
      }
      if (url.endsWith('/manifest.webmanifest')) {
        return new Response('{"name":"CapyGame"}', {
          status: 200,
          headers: { 'Content-Type': 'application/manifest+json' },
        });
      }
      return new Response('ok', { status: 200, headers: { 'Content-Type': 'text/plain' } });
    };

    const sw = loadServiceWorkerHarness('https://capyboop.com/sw.js', fetchImpl);
    await sw.dispatchInstall();

    const cache = await sw.caches.open('capygame-cache-v4:/');
    assert.equal(await cache.match('https://capyboop.com/index.html'), undefined);
    assert.ok(await cache.match('https://capyboop.com/manifest.webmanifest'));

    // Navigation returning __aistudio_warmup_failed HTML must pass through without caching
    const sw2 = loadServiceWorkerHarness('https://capyboop.com/sw.js', async () => {
      return new Response('<html><body>__aistudio_warmup_failed</body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      });
    });
    const navRes = await sw2.dispatchFetch('https://capyboop.com/', { mode: 'navigate' });
    assert.ok(navRes);
    const cache2 = await sw2.caches.open('capygame-cache-v4:/');
    assert.equal(await cache2.match('https://capyboop.com/'), undefined);
  });

  it('serves /data/capytorio/ catalog manifests network-first online and falls back to cache offline', async () => {
    let online = true;
    let version = 1;
    const sw = loadServiceWorkerHarness('https://capyboop.com/sw.js', async () => {
      if (!online) throw new Error('offline');
      return new Response(JSON.stringify({ schemaVersion: version }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    // 1. Online fetch caches fresh response
    const r1 = await sw.dispatchFetch(
      'https://capyboop.com/data/capytorio/catalog-manifest.json?v=1'
    );
    assert.ok(r1);
    assert.equal((await r1.json()).schemaVersion, 1);

    // 2. Subsequent online fetch updates from network (network-first, not stale cache)
    version = 2;
    const r2 = await sw.dispatchFetch(
      'https://capyboop.com/data/capytorio/catalog-manifest.json?v=2'
    );
    assert.ok(r2);
    assert.equal((await r2.json()).schemaVersion, 2);

    // 3. Offline fetch with different query string falls back cleanly via ignoreSearch
    online = false;
    const r3 = await sw.dispatchFetch(
      'https://capyboop.com/data/capytorio/catalog-manifest.json?v=3'
    );
    assert.ok(r3);
    assert.ok([1, 2].includes((await r3.json()).schemaVersion));
  });

  it('bypasses install/fetch caching on /pull/ and /beta/ preview scopes and handles SKIP_WAITING', async () => {
    let fetchCalls = 0;
    const sw = loadServiceWorkerHarness(
      'https://example-owner.github.io/capygame/pull/157/sw.js',
      async () => {
        fetchCalls++;
        return new Response('ok', { status: 200 });
      }
    );

    await sw.caches.open('capygame-cache-v4:/capygame/pull/157/');
    await sw.dispatchInstall();
    assert.equal(fetchCalls, 0);

    const handled = await sw.dispatchFetch(
      'https://example-owner.github.io/capygame/pull/157/index.html',
      { mode: 'navigate' }
    );
    assert.equal(handled, null, 'Preview scope must not intercept fetch requests');

    await sw.dispatchActivate();
    assert.equal(
      (await sw.caches.keys()).includes('capygame-cache-v4:/capygame/pull/157/'),
      false,
      'Preview scope activate must purge its own scope cache'
    );

    sw.dispatchMessage({ type: 'SKIP_WAITING' });
    assert.equal(sw.skippedWaiting, true);

    let betaFetchCalls = 0;
    const betaSw = loadServiceWorkerHarness(
      'https://example-owner.github.io/capygame/beta/sw.js',
      async () => {
        betaFetchCalls++;
        return new Response('ok', { status: 200 });
      }
    );
    await betaSw.dispatchInstall();
    assert.equal(betaFetchCalls, 0);
    assert.equal(
      await betaSw.dispatchFetch('https://example-owner.github.io/capygame/beta/index.html', {
        mode: 'navigate',
      }),
      null,
      'Beta scope must not intercept fetch requests'
    );
  });

  it('never intercepts /api/ routes, cross-origin URLs, or POST requests', async () => {
    const sw = loadServiceWorkerHarness('https://capyboop.com/sw.js', async () => {
      return new Response('ok', { status: 200 });
    });

    assert.equal(await sw.dispatchFetch('https://capyboop.com/api/analytics'), null);
    assert.equal(await sw.dispatchFetch('https://example.com/script.js'), null);
    assert.equal(
      await sw.dispatchFetch('https://capyboop.com/index.html', { method: 'POST' }),
      null
    );
  });
});

describe('PwaService — Install prompt, SW registration, update lifecycle, and preview unregistration', () => {
  it('handles beforeinstallprompt, promptInstall, update detection, applyUpdate, and cache warming in v4', async () => {
    const origWindow = (globalThis as any).window;
    const origNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const origDocument = (globalThis as any).document;
    const origCaches = (globalThis as any).caches;
    const origFetch = (globalThis as any).fetch;

    const winListeners = new Map<string, Array<(e: any) => void>>();
    const swListeners = new Map<string, Array<(e: any) => void>>();
    const regListeners = new Map<string, Array<(e: any) => void>>();
    const mockCaches = new MockCacheStorage();
    let reloadCount = 0;
    const waitingMessages: unknown[] = [];
    const scheduledTimers: ReturnType<typeof setTimeout>[] = [];

    const mockWaitingWorker = {
      postMessage(msg: unknown) {
        waitingMessages.push(msg);
      },
    };
    const mockRegistration = {
      scope: 'https://capyboop.com/',
      waiting: mockWaitingWorker,
      installing: null as any,
      addEventListener(type: string, fn: (e: any) => void) {
        const arr = regListeners.get(type) ?? [];
        arr.push(fn);
        regListeners.set(type, arr);
      },
      async unregister() {
        return true;
      },
    };

    try {
      (globalThis as any).caches = mockCaches;
      (globalThis as any).fetch = async () =>
        new Response('console.log("ok")', { status: 200 });
      (globalThis as any).document = {
        readyState: 'complete',
        referrer: '',
        querySelectorAll: () => [{ src: 'https://capyboop.com/assets/app.js' }],
      };
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        writable: true,
        value: {
          onLine: true,
          serviceWorker: {
            controller: {},
            ready: Promise.resolve(mockRegistration),
            register: async () => mockRegistration,
            getRegistrations: async () => [mockRegistration],
            addEventListener(type: string, fn: (e: any) => void) {
              const arr = swListeners.get(type) ?? [];
              arr.push(fn);
              swListeners.set(type, arr);
            },
          },
        },
      });
      (globalThis as any).window = {
        location: {
          href: 'https://capyboop.com/',
          hostname: 'capyboop.com',
          pathname: '/',
          origin: 'https://capyboop.com',
          reload: () => {
            reloadCount++;
          },
        },
        caches: mockCaches,
        matchMedia: () => ({ matches: false }),
        requestIdleCallback: (cb: () => void) => {
          cb();
          return 1;
        },
        setTimeout: (cb: () => void, ms: number) => {
          const id = setTimeout(cb, ms);
          id.unref?.();
          scheduledTimers.push(id);
          return id;
        },
        addEventListener(type: string, fn: (e: any) => void) {
          const arr = winListeners.get(type) ?? [];
          arr.push(fn);
          winListeners.set(type, arr);
        },
      };

      const mod = await import(`./PwaService.ts?t=${Date.now()}`);
      const pwa = mod.PwaService;
      let notifyCount = 0;
      const unsub = pwa.subscribe(() => {
        notifyCount++;
      });

      // Wait for async registerServiceWorker + cache warm promise
      await new Promise((r) => setTimeout(r, 20));
      await pwa.waitUntilOfflineReady();

      // Verify cache warming wrote into capygame-cache-v4:/ (NOT stale v2!)
      const v4Cache = mockCaches.stores.get('capygame-cache-v4:/');
      assert.ok(v4Cache, 'PwaService must warm capygame-cache-v4:/');
      assert.equal(mockCaches.stores.has('capygame-cache-v2:/'), false);
      assert.ok(await v4Cache.match('https://capyboop.com/assets/app.js'));

      // Update should be surfaced from reg.waiting + controller
      assert.equal(pwa.isUpdateAvailable, true);

      // Fire beforeinstallprompt and accept install
      let prevented = false;
      let prompted = false;
      for (const fn of winListeners.get('beforeinstallprompt') ?? []) {
        fn({
          preventDefault() {
            prevented = true;
          },
          platforms: ['web'],
          prompt: async () => {
            prompted = true;
          },
          userChoice: Promise.resolve({ outcome: 'accepted', platform: 'web' }),
        });
      }
      assert.equal(prevented, true);
      assert.equal(pwa.isInstallable, true);
      const accepted = await pwa.promptInstall();
      assert.equal(prompted, true);
      assert.equal(accepted, true);
      assert.equal(pwa.isInstallable, false);
      assert.ok(notifyCount >= 2);

      // applyUpdate posts SKIP_WAITING and reloads on controllerchange
      pwa.applyUpdate();
      assert.deepEqual(waitingMessages, [{ type: 'SKIP_WAITING' }]);
      for (const fn of swListeners.get('controllerchange') ?? []) {
        fn({});
      }
      assert.equal(reloadCount, 1);
      unsub();
    } finally {
      for (const id of scheduledTimers) clearTimeout(id);
      if (origWindow === undefined) delete (globalThis as any).window;
      else (globalThis as any).window = origWindow;
      if (origNavDesc) Object.defineProperty(globalThis, 'navigator', origNavDesc);
      else delete (globalThis as any).navigator;
      if (origDocument === undefined) delete (globalThis as any).document;
      else (globalThis as any).document = origDocument;
      if (origCaches === undefined) delete (globalThis as any).caches;
      else (globalThis as any).caches = origCaches;
      if (origFetch === undefined) delete (globalThis as any).fetch;
      else (globalThis as any).fetch = origFetch;
    }
  });

  it('guards lazy ForestMicroDioramaBuilder dynamic import with a .catch() fallback for offline reloads', () => {
    const simPath = path.resolve(
      process.cwd(),
      'src/capygame/universe/SeamlessUniverseSimulator.ts'
    );
    const simSrc = fs.readFileSync(simPath, 'utf8');
    const importIdx = simSrc.indexOf("import('./ForestMicroDioramaBuilder')");
    assert.ok(importIdx >= 0, 'Expected lazy ForestMicroDioramaBuilder dynamic import');
    const windowSlice = simSrc.slice(importIdx, importIdx + 600);
    assert.ok(
      windowSlice.includes('.catch('),
      'Lazy ForestMicroDioramaBuilder import must attach a .catch() fallback so offline loads never emit unhandled rejections'
    );
  });
});

