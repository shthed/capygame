import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { verifyLoreCleanliness } from './verify-lore-cleanliness.mjs';

const ROOT = process.cwd();
const errors = [];
const warnings = [];

function assertCond(cond, message) {
  if (!cond) {
    errors.push(message);
  }
}

function readJson(relPath) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) {
    errors.push(`Missing required file: ${relPath}`);
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(full, 'utf8'));
  } catch (err) {
    errors.push(`Invalid JSON in ${relPath}: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}

const pkg = readJson('package.json');
const manifest = readJson('public/manifest.webmanifest');
const twa = readJson('twa-manifest.json');
const assetlinks = readJson('public/.well-known/assetlinks.json');

// 1. Validate Web App Manifest
if (manifest) {
  assertCond(manifest.name === 'CapyGame', 'manifest.webmanifest name must be "CapyGame"');
  assertCond(manifest.display === 'standalone', 'manifest.webmanifest display must be "standalone"');
  assertCond(manifest.start_url === './', 'manifest.webmanifest start_url must stay relative "./"');
  assertCond(Array.isArray(manifest.icons) && manifest.icons.length >= 3, 'manifest.webmanifest must declare at least 3 icons');
  assertCond(
    manifest.icons.some((i) => i.purpose === 'maskable' && i.sizes === '512x512'),
    'manifest.webmanifest must include a 512x512 maskable icon'
  );
  assertCond(
    Array.isArray(manifest.screenshots) && manifest.screenshots.length >= 4,
    'manifest.webmanifest must include wide and narrow screenshots'
  );
  assertCond(
    Array.isArray(manifest.shortcuts) && manifest.shortcuts.length >= 3,
    'manifest.webmanifest must include 3 mode shortcuts'
  );

  for (const icon of manifest.icons || []) {
    const p = path.join(ROOT, 'public', icon.src);
    assertCond(fs.existsSync(p), `Missing manifest icon file: public/${icon.src}`);
  }
  for (const shot of manifest.screenshots || []) {
    const p = path.join(ROOT, 'public', shot.src);
    assertCond(fs.existsSync(p), `Missing manifest screenshot file: public/${shot.src}`);
  }
}

// 2. Validate TWA Manifest
if (twa && pkg) {
  assertCond(twa.packageId === 'com.capyboop.capygame', 'twa-manifest.json packageId mismatch');
  assertCond(
    twa.appVersionName === pkg.version,
    `twa-manifest.json appVersionName (${twa.appVersionName}) does not match package.json version (${pkg.version})`
  );
  assertCond(
    typeof twa.appVersionCode === 'number' && twa.appVersionCode >= 100,
    'twa-manifest.json appVersionCode must be a positive integer >= 100'
  );
  assertCond(twa.minSdkVersion >= 24, 'twa-manifest.json minSdkVersion must be >= 24');
}

// 3. Validate Digital Asset Links
if (Array.isArray(assetlinks)) {
  const entry = assetlinks[0];
  assertCond(
    entry?.target?.package_name === 'com.capyboop.capygame',
    'assetlinks.json package_name must be com.capyboop.capygame'
  );
  const fps = entry?.target?.sha256_cert_fingerprints || [];
  assertCond(Array.isArray(fps) && fps.length > 0, 'assetlinks.json must contain sha256_cert_fingerprints');
  if (fps.some((fp) => String(fp).includes('REPLACE_WITH'))) {
    warnings.push(
      'public/.well-known/assetlinks.json still contains placeholder SHA-256 fingerprint (replace with Play App Signing SHA-256 before Play Store launch).'
    );
  }
}

// 4. Validate Privacy Policy, Terms of Service & Store Feature Graphic
assertCond(fs.existsSync(path.join(ROOT, 'public/privacy.html')), 'Missing public/privacy.html');
assertCond(fs.existsSync(path.join(ROOT, 'public/terms.html')), 'Missing public/terms.html');
assertCond(
  fs.existsSync(path.join(ROOT, 'public/assets/feature-graphic-1024x500.png')),
  'Missing public/assets/feature-graphic-1024x500.png'
);
assertCond(fs.existsSync(path.join(ROOT, '.env.example')), 'Missing .env.example');

// 5. Validate Built dist/ Artifacts & Cold-Boot Preload Diet (if dist/ exists)
const distIndexPath = path.join(ROOT, 'dist/index.html');
if (fs.existsSync(distIndexPath)) {
  const html = fs.readFileSync(distIndexPath, 'utf8');
  assertCond(
    !html.includes('vendor-three'),
    'Cold-boot regression: dist/index.html eagerly preloads vendor-three'
  );
  assertCond(
    !html.includes('feature-universe'),
    'Cold-boot regression: dist/index.html eagerly preloads feature-universe'
  );
  assertCond(
    !html.includes('feature-capytorio'),
    'Cold-boot regression: dist/index.html eagerly preloads feature-capytorio'
  );
  assertCond(
    !html.includes('vendor-firebase'),
    'Cold-boot regression: dist/index.html eagerly preloads vendor-firebase'
  );
  assertCond(
    !html.includes('accounts.google.com/gsi/client'),
    'Cold-boot regression: dist/index.html eagerly loads Google Identity Services script'
  );
  assertCond(
    fs.existsSync(path.join(ROOT, 'dist/.well-known/assetlinks.json')),
    'Missing dist/.well-known/assetlinks.json in production build output'
  );
  assertCond(
    fs.existsSync(path.join(ROOT, 'dist/privacy.html')),
    'Missing dist/privacy.html in production build output'
  );
  assertCond(
    fs.existsSync(path.join(ROOT, 'dist/terms.html')),
    'Missing dist/terms.html in production build output'
  );
  assertCond(
    fs.existsSync(path.join(ROOT, 'dist/manifest.webmanifest')),
    'Missing dist/manifest.webmanifest in production build output'
  );
  assertCond(
    fs.existsSync(path.join(ROOT, 'dist/robots.txt')),
    'Missing dist/robots.txt in production build output'
  );
  assertCond(
    fs.existsSync(path.join(ROOT, 'dist/sitemap.xml')),
    'Missing dist/sitemap.xml in production build output'
  );
  const distAssetsDir = path.join(ROOT, 'dist/assets');
  if (fs.existsSync(distAssetsDir)) {
    const assetFiles = fs.readdirSync(distAssetsDir).filter((f) => f.endsWith('.js'));
    for (const file of assetFiles) {
      if (file.startsWith('vendor-') || file.startsWith('physics.worker')) continue;
      const bytes = fs.statSync(path.join(distAssetsDir, file)).size;
      assertCond(
        bytes <= 500 * 1024,
        `Feature chunk budget exceeded (>500 KB): dist/assets/${file} is ${(bytes / 1024).toFixed(1)} KB`
      );
    }

    // 7a. Static ES chunk-boundary & global DAG cycle guard:
    // - feature-capytorio-mapgen must remain a pure DAG leaf (never statically importing 3D/sim/save/controller/hud).
    // - Zero Rollup circular chunk cycles across ALL emitted dist/assets/*.js chunks (main & worker).
    const staticImportRe = /\b(?:from|import)\s*["']\.\/([^"']+\.js)["']/g;
    const chunkImportGraph = new Map();
    for (const jsFile of assetFiles) {
      if (!jsFile.endsWith('.js') || jsFile.startsWith('physics.worker')) continue;
      const source = fs.readFileSync(path.join(distAssetsDir, jsFile), 'utf8');
      const deps = new Set();
      let match;
      while ((match = staticImportRe.exec(source))) {
        const dep = match[1];
        if (dep !== jsFile) deps.add(dep);
      }
      chunkImportGraph.set(jsFile, [...deps]);
    }
    for (const mapgenFile of assetFiles.filter(
      (f) => f.startsWith('feature-capytorio-mapgen-') && !f.includes('mapgen-data')
    )) {
      const deps = chunkImportGraph.get(mapgenFile) ?? [];
      const forbiddenMapgenImports = [
        'feature-capytorio-3d-',
        'feature-capytorio-sim-',
        'feature-capytorio-save-',
        'feature-capytorio-controller-',
        'feature-capytorio-hud-',
      ];
      for (const badPrefix of forbiddenMapgenImports) {
        assertCond(
          !deps.some((dep) => dep.startsWith(badPrefix)),
          `Circular chunk hazard: dist/assets/${mapgenFile} statically imports ${badPrefix}*`
        );
      }
    }
    const visitState = new Map(); // 0/undefined = unvisited, 1 = on stack, 2 = done
    const reportedCycleKeys = new Set();
    const walkChunkDag = (node, stackPath) => {
      visitState.set(node, 1);
      for (const dep of chunkImportGraph.get(node) ?? []) {
        if (!chunkImportGraph.has(dep)) continue;
        const st = visitState.get(dep);
        if (st === 1) {
          const cycle = [...stackPath.slice(stackPath.indexOf(dep)), dep];
          const key = cycle.join(' -> ');
          if (!reportedCycleKeys.has(key)) {
            reportedCycleKeys.add(key);
            errors.push(`Rollup circular chunk detected in dist/assets/: ${key}`);
          }
        } else if (!st) {
          walkChunkDag(dep, [...stackPath, dep]);
        }
      }
      visitState.set(node, 2);
    };
    for (const jsFile of chunkImportGraph.keys()) {
      if (!visitState.get(jsFile)) {
        walkChunkDag(jsFile, [jsFile]);
      }
    }

    // 7b. Isolated V8 ESM evaluation smoke across every critical lazy feature & worker chunk.
    // Catches Rollup circular-chunk TDZ ReferenceErrors (e.g., "Cannot access 'X' before initialization")
    // regardless of which entry chunk triggers module-graph evaluation first.
    const esmSmokePrefixes = [
      'capy-shared-core-',
      'capy-world-renderer-',
      'feature-capytorio-mapgen-',
      'feature-capytorio-3d-',
      'feature-capytorio-sim-',
      'feature-capytorio-sim-steps-',
      'feature-capytorio-belt-planner-',
      'feature-capytorio-save-',
      'feature-capytorio-controller-',
      'feature-capytorio-hud-',
      'feature-capytorio-blueprints-',
      'feature-capytorio-dogs-',
      'feature-capytorio-bio-3d-',
      'feature-capytorio-bio-sim-',
      'feature-capytorio-bio-models-',
      'feature-capytorio-bio-extended-models-',
      'feature-capytorio-bio-industry-models-',
      'feature-capytorio-bio-frontier-models-',
      'feature-capytorio-rails-',
      'feature-capytorio-space-',
      'feature-capytorio-planet-lava-',
      'feature-capytorio-planet-zappy-',
      'feature-capytorio-planet-swamp-',
      'feature-capytorio-planet-penguin-',
      'feature-capytorio-catalog-',
      'feature-capytorio-networks-',
      'feature-capytorio-icons-',
      'feature-capytorio-thermal-quality-',
      'feature-capytorio-circuits-bots-',
      'feature-capytorio-dag-graphs-',
      'feature-capytorio-pedia-',
      'feature-capytorio-simlab-',
      'feature-capytorio-simlab-ui-',
      'feature-capytorio-tutorial-core-',
      'feature-capytorio-tutorial-layout-',
      'feature-capytorio-tutorial-starter-',
      'feature-capytorio-tutorial-coal-',
      'feature-capytorio-tutorial-science-',
      'feature-capytorio-tutorial-systems-',
      'feature-capytorio-tutorial-planet-lava-',
      'feature-capytorio-tutorial-planet-zappy-',
      'feature-capytorio-tutorial-planet-swamp-',
      'feature-capytorio-tutorial-planet-penguin-',
      'feature-capytorio-tutorial-spaceship-',
      'feature-capytorio-tutorial-endgame-',
      'feature-capytorio-tutorial-bio-',
      'CapytorioBlueprintParamModal-',
      'CapytorioModuleLoader-',
      'PlayStyleManager-',
      'feature-universe-',
      'worker-capytorio-shared-',
      'worker-capytorio-catalog-',
      'worker-capytorio-networks-',
      'worker-capytorio-rails-',
      'worker-capytorio-planet-lava-',
      'worker-capytorio-planet-zappy-',
      'worker-capytorio-planet-swamp-',
      'worker-capytorio-planet-penguin-',
      'worker-capytorio-sim-',
      'worker-capytorio-sim-steps-',
      'worker-capytorio-save-',
      'worker-capytorio-mapgen-',
      'worker-capytorio-blueprints-',
      'worker-capytorio-dogs-',
      'worker-capytorio-bio-sim-',
      'capytorioBackgroundSim.worker-',
      'capytorioTerrain.worker-',
      'factorySave.worker-',
      'capytorioDogPhysics.worker-',
      'pbrTextureBaker.worker-',
    ];
    const esmTargets = [];
    for (const prefix of esmSmokePrefixes) {
      for (const file of assetFiles) {
        if (file.startsWith(prefix) && !file.includes('mapgen-data')) {
          esmTargets.push(file);
        }
      }
    }
    const esmProbeWorkerCode = `
      import { parentPort, workerData } from 'node:worker_threads';
      globalThis.window ??= globalThis;
      globalThis.self ??= globalThis;
      globalThis.addEventListener ??= () => {};
      globalThis.removeEventListener ??= () => {};
      globalThis.dispatchEvent ??= () => true;
      globalThis.document ??= {
        createElement: () => ({ getContext: () => null, style: {}, setAttribute: () => {}, addEventListener: () => {}, width: 0, height: 0 }),
        createElementNS: () => ({ style: {}, setAttribute: () => {} }),
        head: { appendChild: () => {} },
        body: { appendChild: () => {}, classList: { add() {}, remove() {}, toggle() {} } },
        documentElement: { style: {}, classList: { add() {}, remove() {}, toggle() {} } },
        addEventListener: () => {},
        removeEventListener: () => {},
        querySelector: () => null,
        querySelectorAll: () => [],
        getElementById: () => null,
        createTextNode: () => ({}),
      };
      globalThis.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
      globalThis.sessionStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
      globalThis.location ??= { href: 'https://capyboop.com/', hash: '', pathname: '/', search: '', origin: 'https://capyboop.com' };
      globalThis.matchMedia ??= () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} });
      globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
      globalThis.IntersectionObserver ??= class { observe() {} unobserve() {} disconnect() {} };
      globalThis.MutationObserver ??= class { observe() {} disconnect() {} takeRecords() { return []; } };
      globalThis.requestAnimationFrame ??= () => 0;
      globalThis.cancelAnimationFrame ??= () => {};
      globalThis.Image ??= class {};
      globalThis.OffscreenCanvas ??= class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return null; } };
      globalThis.HTMLCanvasElement ??= class {};
      globalThis.AudioContext ??= class {};
      globalThis.Worker ??= class { postMessage() {} terminate() {} addEventListener() {} };
      try {
        await import(workerData.url);
        parentPort.postMessage({ ok: true, file: workerData.file });
      } catch (err) {
        parentPort.postMessage({
          ok: false,
          file: workerData.file,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    `;
    let targetIdx = 0;
    const workerCount = Math.min(4, esmTargets.length);
    const runProbePool = async () => {
      while (targetIdx < esmTargets.length) {
        const file = esmTargets[targetIdx++];
        const url = pathToFileURL(path.join(distAssetsDir, file)).href;
        const result = await new Promise((resolve) => {
          const worker = new Worker(esmProbeWorkerCode, { eval: true, workerData: { url, file } });
          let settled = false;
          const finish = (outcome) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            worker.terminate().catch(() => {});
            resolve(outcome);
          };
          const timer = setTimeout(() => {
            finish({ ok: false, file, error: 'Timed out (>15s) evaluating ESM module' });
          }, 15000);
          timer.unref?.();
          worker.once('message', (msg) => finish(msg));
          worker.once('error', (err) =>
            finish({ ok: false, file, error: err instanceof Error ? err.message : String(err) })
          );
          worker.once('exit', (code) => {
            finish({
              ok: false,
              file,
              error: `Worker exited prematurely (code ${code}) without reporting ESM probe result`,
            });
          });
        });
        assertCond(
          result.ok,
          `Built ESM chunk failed top-level V8 evaluation (TDZ/circular chunk bug): dist/assets/${result.file} -> ${result.error}`
        );
      }
    };
    await Promise.all(Array.from({ length: workerCount }, () => runProbePool()));
  }
} else {
  warnings.push('dist/index.html not found yet; run npm run build to validate production bundle output.');
}

// 8. Capytorio clean-room lore hygiene guard
const loreViolations = verifyLoreCleanliness(ROOT);
if (loreViolations.length > 0) {
  errors.push(
    `Lore cleanliness violation (${loreViolations.length} found; first 10 shown): ${loreViolations
      .slice(0, 10)
      .join(' | ')}`
  );
}

if (warnings.length > 0) {
  console.log('[PlayStore Preflight] Warnings:');
  for (const w of warnings) {
    console.log(`  - ${w}`);
  }
}

if (errors.length > 0) {
  console.error('[PlayStore Preflight] FAILED:');
  for (const e of errors) {
    console.error(`  - ${e}`);
  }
  process.exit(1);
}

console.log('[PlayStore Preflight] PASSED all Play Store packaging, cold-boot, ESM chunk TDZ, and lore cleanliness checks.');
