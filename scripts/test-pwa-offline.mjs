// test-pwa-offline.mjs - Automated Playwright Test for CapyGame PWA & Offline Support
import { chromium } from 'playwright';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const CHROMIUM_CANDIDATES = [
  process.env.CAPY_CHROME_BIN,
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell',
].filter(Boolean);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.lua': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function resolveChromeExecutable() {
  for (const candidate of CHROMIUM_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return undefined;
}

function readExpectedCacheGeneration() {
  const swPath = path.resolve(process.cwd(), 'public/sw.js');
  const swSrc = fs.readFileSync(swPath, 'utf8');
  const match = swSrc.match(/const\s+CACHE_GENERATION\s*=\s*['"]([^'"]+)['"]/);
  if (!match || !match[1]) {
    throw new Error('Could not parse CACHE_GENERATION from public/sw.js');
  }
  return match[1];
}

async function startDistStaticServer(distDir) {
  const distRoot = path.resolve(distDir);
  const distPrefix = distRoot.endsWith(path.sep) ? distRoot : `${distRoot}${path.sep}`;
  const indexHtml = path.join(distRoot, 'index.html');
  if (!fs.existsSync(indexHtml)) {
    throw new Error(
      `Missing ${indexHtml}. Run "npm run build:vite" before "npm run test:pwa" (or set CAPY_PWA_URL).`
    );
  }
  const server = http.createServer((req, res) => {
    const rawUrl = (req.url || '/').split('?')[0];
    let decodedPath;
    try {
      decodedPath = decodeURIComponent(rawUrl);
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }
    const rel = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
    const full = path.resolve(distRoot, rel);
    if (!full.startsWith(distPrefix) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(full).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    fs.createReadStream(full).pipe(res);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  server.unref?.();
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 3000;
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

async function runPwaOfflineTest() {
  console.log('[PWA Test] Starting CapyGame PWA & Offline Verification...');
  const expectedCacheGen = readExpectedCacheGeneration();
  const externalUrl = (process.env.CAPY_PWA_URL || '').trim().replace(/\/+$/, '');
  const hosted = externalUrl
    ? { server: null, baseUrl: externalUrl }
    : await startDistStaticServer(path.resolve(process.cwd(), 'dist'));

  const scopePath = new URL(`${hosted.baseUrl}/`).pathname;
  const expectedCacheName = `capygame-cache-${expectedCacheGen}:${scopePath}`;

  let browser = null;
  try {
    browser = await chromium.launch({
      headless: true,
      executablePath: resolveChromeExecutable(),
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
      ],
    });

    const context = await browser.newContext({
      viewport: { width: 412, height: 915 },
      hasTouch: true,
      isMobile: true,
    });

    const page = await context.newPage();

    const consoleErrors = [];
    const failedRequests = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    page.on('pageerror', (err) => {
      consoleErrors.push(err.message);
    });

    page.on('requestfailed', (req) => {
      failedRequests.push(`${req.url()} (${req.failure()?.errorText || 'failed'})`);
    });

    console.log(`1. Fetching and validating ${hosted.baseUrl}/manifest.webmanifest...`);
    const manifestResponse = await page.goto(`${hosted.baseUrl}/manifest.webmanifest`);
    if (!manifestResponse || manifestResponse.status() !== 200) {
      throw new Error(`Failed to load manifest.webmanifest (status: ${manifestResponse?.status()})`);
    }
    const manifestJson = JSON.parse(await manifestResponse.text());
    if (manifestJson.name !== 'CapyGame' || manifestJson.short_name !== 'CapyGame') {
      throw new Error(`Unexpected manifest name/short_name: ${manifestJson.name} / ${manifestJson.short_name}`);
    }
    if (manifestJson.display !== 'standalone') {
      throw new Error(`Unexpected manifest display: ${manifestJson.display}`);
    }
    if (!manifestJson.icons || manifestJson.icons.length < 3) {
      throw new Error(`Expected at least 3 icons in manifest, found ${manifestJson.icons?.length}`);
    }
    console.log('   Manifest validation passed.');

    console.log(`2. Navigating to ${hosted.baseUrl}/ and waiting for Service Worker...`);
    await page.goto(`${hosted.baseUrl}/`, { waitUntil: 'networkidle' });
    await page.getByTestId('unified-top-bar').waitFor({ state: 'visible', timeout: 20000 });
    await page.getByTestId('capygame-canvas-container').waitFor({ state: 'visible', timeout: 20000 });

    const swRegistered = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return false;
      const reg = await navigator.serviceWorker.ready;
      if (window.capyPwa && typeof window.capyPwa.waitUntilOfflineReady === 'function') {
        await window.capyPwa.waitUntilOfflineReady();
      }
      return Boolean(reg && reg.active);
    });
    if (!swRegistered) {
      throw new Error('Service Worker did not become ready/active.');
    }
    console.log('   Service Worker registered and active.');

    // Wait for lazy 3D runtime chunks (PlayStyleManager / Three.js / Universe / first-frame micro diorama)
    // to finish fetching & caching before switching the context offline.
    await page.waitForFunction(() => Boolean(window.__capyManager), null, { timeout: 25000 });
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve(undefined)))
        )
    );
    await page.waitForLoadState('networkidle');

    // Warm-fetch unhashed Capytorio catalog manifest so network-first cache holds an offline fallback copy
    const warmManifestOk = await page.evaluate(async () => {
      const resp = await fetch('./data/capytorio/catalog-manifest.json');
      if (!resp.ok) return false;
      const data = await resp.json();
      return Boolean(data && typeof data.schemaVersion === 'number');
    });
    if (!warmManifestOk) {
      throw new Error('Warm fetch of ./data/capytorio/catalog-manifest.json failed.');
    }

    console.log(`3. Inspecting Cache Storage (expecting ${expectedCacheName})...`);
    const cacheDetails = await page.evaluate(async (expectedName) => {
      const cacheNames = await caches.keys();
      const hasCapyCache = cacheNames.includes(expectedName);
      if (!hasCapyCache) return { hasCapyCache: false, cacheNames, count: 0 };
      const cache = await caches.open(expectedName);
      const requests = await cache.keys();
      return {
        hasCapyCache: true,
        cacheName: expectedName,
        count: requests.length,
      };
    }, expectedCacheName);
    if (!cacheDetails.hasCapyCache || cacheDetails.count === 0) {
      throw new Error(
        `Expected ${expectedCacheName} to contain cached assets, got: ${JSON.stringify(cacheDetails)}`
      );
    }
    console.log(`   Cache Storage populated (${cacheDetails.cacheName}: ${cacheDetails.count} entries).`);

    console.log('4. Disconnecting network and reloading completely offline...');
    await page.waitForTimeout(300);
    await context.setOffline(true);
    await page.reload({ waitUntil: 'load' });
    await page.getByTestId('unified-top-bar').waitFor({ state: 'visible', timeout: 20000 });
    await page.getByTestId('capygame-canvas-container').waitFor({ state: 'visible', timeout: 20000 });

    const offlineManifestOk = await page.evaluate(async () => {
      const resp = await fetch('./data/capytorio/catalog-manifest.json');
      if (!resp.ok) return false;
      const data = await resp.json();
      return Boolean(data && typeof data.schemaVersion === 'number');
    });
    if (!offlineManifestOk) {
      throw new Error('Offline fallback fetch for ./data/capytorio/catalog-manifest.json failed.');
    }
    await page.waitForTimeout(300);
    console.log('   CapyGame HUD, WebGL canvas, and Capytorio manifest loaded offline via Service Worker.');

    await context.setOffline(false);
    if (consoleErrors.length > 0) {
      throw new Error(
        `Console errors recorded during PWA test: ${JSON.stringify(consoleErrors)} (failedRequests: ${JSON.stringify(failedRequests)})`
      );
    }
    console.log('[PWA Test] PASSED.');
  } finally {
    if (browser) {
      await browser.close();
    }
    if (hosted.server) {
      hosted.server.closeAllConnections?.();
      hosted.server.close();
    }
  }
}

runPwaOfflineTest().catch((err) => {
  console.error('[PWA Test] FAILED:', err);
  process.exit(1);
});
