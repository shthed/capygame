import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:3000/';
const CHROME_CANDIDATES = [
  process.env.PLAYWRIGHT_CHROME_PATH,
  '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell',
  '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);

function resolveBrowserExecutable() {
  try {
    const pwExec = chromium.executablePath();
    if (pwExec && fs.existsSync(pwExec)) return undefined;
  } catch {
    // Fall through to system browser candidates
  }
  for (const candidate of CHROME_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return undefined;
}

const GALLERY_DIRS = [
  path.resolve('docs/gallery'),
];

const ZOOM_GALLERY_DIRS = [
  path.resolve('docs/gallery/zoom_levels'),
];

const ZOOM_THUMB_DIR = path.resolve('public/assets/zoom_thumbs');

const ALL_SCALE_BANDS = [
  'multiverse',
  'big_bang',
  'universe',
  'observable',
  'cosmic_web',
  'filament',
  'supercluster',
  'cluster',
  'galaxy',
  'spiral_arms',
  'nebulas',
  'stellar_systems',
  'planetary_system',
  'planet',
  'atmosphere',
  'land_masses',
  'ecosystems',
  'capybara_forest',
  'leaf_fur_micro',
  'biological_cells',
  'dna_molecules',
  'atomic_orbitals',
  'atomic_nucleus',
  'quarks_gluons',
  'single_electron',
  'single_photon',
  'planck_quantum_foam',
];

function ensureCleanDirs() {
  for (const dir of GALLERY_DIRS) {
    fs.mkdirSync(dir, { recursive: true });
  }
  for (const dir of ZOOM_GALLERY_DIRS) {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.mkdirSync(ZOOM_THUMB_DIR, { recursive: true });
}

function saveToZoomGalleries(buffer, filename) {
  for (const dir of ZOOM_GALLERY_DIRS) {
    fs.writeFileSync(path.join(dir, filename), buffer);
  }
}

function saveToGalleries(buffer, filename) {
  for (const dir of GALLERY_DIRS) {
    fs.writeFileSync(path.join(dir, filename), buffer);
  }
}

async function captureCdpPng(cdp) {
  const { data } = await cdp.send('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
  });
  return Buffer.from(data, 'base64');
}

(async () => {
  ensureCleanDirs();
  console.log('Launching Playwright to capture all 27 zoom levels + cosmic scenes...');
  const executablePath = resolveBrowserExecutable();
  const browser = await chromium.launch({
    headless: true,
    executablePath,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
    ],
  });

  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  const shaderErrors = [];
  page.on('pageerror', (err) => shaderErrors.push(`PageError: ${err.message}`));
  page.on('console', (msg) => {
    const text = msg.text();
    if (text.includes('Shader Error') || text.includes('WebGLProgram')) {
      shaderErrors.push(text);
    }
  });
  const cdp = await context.newCDPSession(page);

  const url = BASE_URL.includes('?') ? `${BASE_URL}&app=game&advanced=1` : `${BASE_URL}?app=game&advanced=1`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('unified-top-bar').waitFor({ state: 'visible', timeout: 30000 });
  await page.waitForFunction(() => Boolean(window.__capyManager), { timeout: 30000 });
  await page.waitForTimeout(250);

  // 1. Capture every single one of the 27 logarithmic zoom levels (+30 Multiverse -> +0.8 Forest -> -35 Planck)
  const capturedManifest = [];
  for (let i = 0; i < ALL_SCALE_BANDS.length; i++) {
    const bandId = ALL_SCALE_BANDS[i];
    const meta = await page.evaluate((id) => {
      const mgr = window.__capyManager;
      if (!mgr || !mgr.seamlessUniverse) return null;
      const spec = mgr.seamlessUniverse.getBandById(id);
      if (id === 'single_electron') {
        mgr.quantumFocusMode = 'electron';
      } else if (id === 'single_photon') {
        mgr.quantumFocusMode = 'photon';
      } else {
        mgr.quantumFocusMode = 'auto';
      }
      mgr.cosmicOrbitYaw = id === 'capybara_forest' ? 0.36 : 0.44;
      mgr.cosmicOrbitPitch = id === 'capybara_forest' ? 0.28 : 0.32;
      mgr.setSeamlessLogScale(spec.logMeters, true);
      mgr.tick(0.05);
      mgr.tick(0.05, 0.06);

      // Export compact 256x160 JPEG thumbnail directly from the WebGL canvas after render
      let thumbBase64 = null;
      const src = mgr.renderer?.domElement;
      if (src && src.width > 0 && src.height > 0) {
        const c = document.createElement('canvas');
        c.width = 256;
        c.height = 160;
        const ctx = c.getContext('2d');
        if (ctx) {
          const targetAspect = 256 / 160;
          const srcAspect = src.width / src.height;
          let sx = 0;
          let sy = 0;
          let sw = src.width;
          let sh = src.height;
          if (srcAspect > targetAspect) {
            sw = Math.round(src.height * targetAspect);
            sx = Math.round((src.width - sw) * 0.5);
          } else if (srcAspect < targetAspect) {
            sh = Math.round(src.width / targetAspect);
            sy = Math.round((src.height - sh) * 0.5);
          }
          ctx.drawImage(src, sx, sy, sw, sh, 0, 0, 256, 160);
          thumbBase64 = c.toDataURL('image/jpeg', 0.82).replace(/^data:image\/jpeg;base64,/, '');
        }
      }

      return {
        telemetry: mgr.getUniverseScaleTelemetry(),
        thumbBase64,
      };
    }, bandId);

    await page.waitForTimeout(55);
    const tInfo = meta?.telemetry;
    const idxStr = String(i + 1).padStart(2, '0');
    const expVal = tInfo?.logScaleMeters ?? 0;
    const expSlug = expVal >= 0 ? `pos${expVal}` : `neg${Math.abs(expVal)}`;
    const filename = `zoom_${idxStr}_${bandId}_10e_${expSlug}m.png`;
    const png = await captureCdpPng(cdp);
    saveToZoomGalleries(png, filename);
    if (meta?.thumbBase64) {
      fs.writeFileSync(path.join(ZOOM_THUMB_DIR, `${bandId}.jpg`), Buffer.from(meta.thumbBase64, 'base64'));
    }

    capturedManifest.push({
      index: i + 1,
      bandId,
      filename,
      scientificLabel: tInfo?.scientificLabel || '',
      scaleFormatted: tInfo?.scaleFormatted || '',
      bandTitle: tInfo?.bandTitle || bandId,
      bandSubtitle: tInfo?.bandSubtitle || '',
    });
    console.log(`Captured [${idxStr}/${ALL_SCALE_BANDS.length}] ${filename} (${tInfo?.scientificLabel} — ${tInfo?.bandTitle})`);
  }

  // 1B. Capture Unified Stellar System Architecture (Rocky Planets, 3D Main Asteroid Belt, Gas Giants & Orbit Controls)
  await page.evaluate(() => {
    const mgr = window.__capyManager;
    if (!mgr) return;
    mgr.selectedGalaxyIndex = 0;
    mgr.selectStarSystem(0);
    mgr.cosmicOrbitYaw = 0.65;
    mgr.cosmicOrbitPitch = 0.42;
    mgr.cosmicZoomMultiplier = 1.05;
    mgr.setOrbitTimeScale('1_orbit_min');
    mgr.tick(0.08);
    mgr.tick(0.05, 0.06);
  });
  await page.waitForTimeout(140);
  saveToGalleries(await captureCdpPng(cdp), 'cosmic_star_system_unified.png');
  console.log('Captured unified stellar system: cosmic_star_system_unified.png');

  // Fast-Forward Orbital Timescale (1 Orbit/sec Keplerian whirl)
  await page.evaluate(() => {
    const mgr = window.__capyManager;
    if (!mgr) return;
    mgr.setOrbitTimeScale('1_orbit_s');
    for (let s = 0; s < 12; s++) mgr.tick(0.05);
    mgr.tick(0.05, 0.06);
  });
  await page.waitForTimeout(100);
  saveToGalleries(await captureCdpPng(cdp), 'cosmic_fastforward_orbits.png');
  console.log('Captured fast-forward orbits: cosmic_fastforward_orbits.png');

  // Ringed Gas Giant View (Azure Ringworld Kronos)
  await page.evaluate(() => {
    const mgr = window.__capyManager;
    if (!mgr) return;
    mgr.selectPlanet(3);
    mgr.cosmicOrbitYaw = 0.52;
    mgr.cosmicOrbitPitch = 0.28;
    mgr.tick(0.05);
    mgr.tick(0.05, 0.06);
  });
  await page.waitForTimeout(120);
  saveToGalleries(await captureCdpPng(cdp), 'cosmic_gas_giant_rings.png');
  console.log('Captured ringed gas giant: cosmic_gas_giant_rings.png');

  // 2. Capture Active Surface Gameplay across all 5 Sectors + Compact Single-Line Top Bar Dropdown Showcase
  await page.evaluate(() => {
    const mgr = window.__capyManager;
    if (!mgr) return;
    mgr.stats.unlockedModes = ['sanctuary', 'spore', 'capytorio', 'runner', 'fallguys'];
    mgr.resumeSurfacePlayFromForest(true);
    mgr.switchMode('sanctuary', false);
    for (let k = 0; k < 4; k++) {
      const f = mgr.spawnPhysicsFruit(
        mgr.heroLocalPos.x,
        0.24,
        mgr.heroLocalPos.z,
        0,
        0,
        0,
        0.24,
        mgr.activeHeadOrangeIndex,
        false,
        0
      );
      f.pickupDelay = 0;
      mgr.tick(0.04);
    }
    mgr.heroLocalPos.set(3.2, 0, 8.6);
    mgr.heroYaw = Math.PI * 0.92;
    mgr.resetDachshundTrail();
    for (let s = 0; s < 10; s++) mgr.tick(0.05);
    mgr.tick(0.05, 0.06);
  });
  await page.waitForTimeout(160);
  saveToGalleries(await captureCdpPng(cdp), 'capygame_sanctuary.png');
  console.log('Captured gameplay showcase: capygame_sanctuary.png');

  // Capture Contiguous Grand Promenade Causeway Overland Walk + Rapier3D Physics Telemetry Popover
  await page.evaluate(() => {
    const mgr = window.__capyManager;
    if (!mgr) return;
    mgr.setCosmicStage('playing');
    mgr.switchMode('sanctuary', false);
    mgr.heroLocalPos.set(34.0, 0.2, 34.0);
    mgr.heroYaw = Math.PI * 0.25;
    mgr.resetDachshundTrail();
    for (let s = 0; s < 14; s++) {
      mgr.moveInput.x = Math.SQRT1_2;
      mgr.moveInput.z = Math.SQRT1_2;
      mgr.tick(0.04);
    }
    mgr.moveInput.x = 0;
    mgr.moveInput.z = 0;
    mgr.tick(0.05, 0.06);
  });
  await page.getByTestId('toggle-infographic-btn').click({ force: true });
  await page.waitForTimeout(160);
  saveToGalleries(await captureCdpPng(cdp), 'capygame_contiguous_promenade.png');
  await page.getByTestId('close-infographic-btn').click({ force: true });
  console.log('Captured contiguous promenade + physics telemetry: capygame_contiguous_promenade.png');

  const outerModes = [
    { id: 'spore', file: 'capygame_spore.png' },
    { id: 'capytorio', file: 'capygame_capytorio.png' },
    { id: 'runner', file: 'capygame_runner.png' },
    { id: 'fallguys', file: 'capygame_fallguys.png' },
  ];
  for (const m of outerModes) {
    await page.evaluate((modeId) => {
      const mgr = window.__capyManager;
      if (!mgr) return;
      mgr.stats.unlockedModes = ['sanctuary', 'spore', 'capytorio', 'runner', 'fallguys'];
      mgr.setCosmicStage('playing');
      mgr.switchMode(modeId, false);
      for (let s = 0; s < 8; s++) mgr.tick(0.05);
      mgr.tick(0.05, 0.06);
    }, m.id);
    await page.waitForTimeout(130);
    saveToGalleries(await captureCdpPng(cdp), m.file);
    console.log(`Captured gameplay showcase: ${m.file}`);
  }

  await page.evaluate(() => {
    const mgr = window.__capyManager;
    if (!mgr) return;
    mgr.jumpToScaleBand('galaxy', true);
    mgr.tick(0.05, 0.06);
  });
  await page.getByTestId('toggle-scale-atlas-btn').click({ force: true });
  await page.waitForTimeout(120);
  saveToGalleries(await captureCdpPng(cdp), 'capygame_dna_lab.png');
  console.log('Captured top-bar Scale Atlas dropdown showcase: capygame_dna_lab.png');

  for (const dir of ZOOM_GALLERY_DIRS) {
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(capturedManifest, null, 2));
  }

  if (shaderErrors.length > 0) {
    console.error('WebGL Shader / Runtime Errors detected:', shaderErrors);
    await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 1000))]);
    process.exit(1);
  }

  await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 1500))]);
  console.log('All 25 zoom-level screenshots + Optics & gameplay showcases saved cleanly (0 shader errors).');
  process.exit(0);
})();
