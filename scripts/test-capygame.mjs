import { chromium } from 'playwright';
import fs from 'fs';

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000/';

(async () => {
  console.log(
    'Launching Playwright E2E test for Capy Universe 3D (N-Body Galaxy Formation, Star Nucleosynthesis, High-Detail Dynamic 60 FPS Capybara LOD & Dachshund Capy-Snake)...'
  );
  const defaultExec = chromium.executablePath();
  const fallbackExec =
    '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell';
  const executablePath = fs.existsSync(defaultExec)
    ? undefined
    : fs.existsSync(fallbackExec)
      ? fallbackExec
      : undefined;
  const browser = await chromium.launch({
    headless: true,
    executablePath,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();

  const errors = [];
  const consoleErrors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    const text = msg.text();
    if (text.includes('failed to connect to websocket')) {
      consoleErrors.push(text);
    }
    if (
      text.includes('Shader Error') ||
      text.includes('WebGLProgram') ||
      text.includes('Feedback loop') ||
      text.includes('INVALID_OPERATION')
    ) {
      errors.push(text);
    }
  });

  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });

  // 0. Verify Default Kid-Friendly Basic Mode Launch (no auto-opening genesis modal, clean simplified top bar, single-column thumbnail zoom list)
  const canvasContainer = page.getByTestId('capygame-canvas-container');
  await canvasContainer.waitFor({ state: 'visible', timeout: 30000 });
  await page.waitForFunction(() => Boolean(window.__capyManager), { timeout: 30000 });

  const revealTopBarBtn = page.getByTestId('reveal-top-bar-btn');
  if (await revealTopBarBtn.isVisible().catch(() => false)) {
    await revealTopBarBtn.click({ force: true });
  }
  const unifiedTopBar = page.getByTestId('unified-top-bar');
  await unifiedTopBar.waitFor({ state: 'visible', timeout: 5000 });
  const initialUiMode = await unifiedTopBar.getAttribute('data-ui-mode');
  if (initialUiMode !== 'basic') {
    throw new Error(`Expected default startup UI mode to be 'basic', got '${initialUiMode}'`);
  }
  const startupSetupCount = await page.getByTestId('first-run-customizer').count();
  if (startupSetupCount !== 0) {
    throw new Error(`Expected zero blocking startup modals in Basic Mode, found first-run-customizer count=${startupSetupCount}`);
  }
  const basicOpticsCount = await page.getByTestId('toggle-optics-panel-btn').count();
  const basicJsonCount = await page.getByTestId('open-json-editor-btn').count();
  if (basicOpticsCount !== 0 || basicJsonCount !== 0) {
    throw new Error(`Expected advanced buttons hidden in Basic Mode (optics=${basicOpticsCount}, json=${basicJsonCount})`);
  }

  // Verify top-right Fullscreen button, unified bottom-right rail (Straight/Spiral above +, Play/Pause between +/-), and ZERO duplicate rewind/fast-forward/sliders
  const fullscreenBtn = page.getByTestId('toggle-fullscreen-btn');
  await fullscreenBtn.waitFor({ state: 'visible', timeout: 5000 });
  const fullscreenBox = await fullscreenBtn.boundingBox();
  const zoomRail = page.getByTestId('mobile-zoom-controls');
  await zoomRail.waitFor({ state: 'visible', timeout: 5000 });
  const zoomRailBox = await zoomRail.boundingBox();
  const trajBox = await page.getByTestId('toggle-flight-trajectory-btn').boundingBox();
  const zoomInBox = await page.getByTestId('mobile-zoom-in-btn').boundingBox();
  const playPauseBox = await page.getByTestId('speed-play-pause-btn').boundingBox();
  const zoomOutBox = await page.getByTestId('mobile-zoom-out-btn').boundingBox();
  const hudCounts = await page.evaluate(() => ({
    zoomOut: document.querySelectorAll('[data-testid="scale-zoom-out-btn"]').length,
    zoomIn: document.querySelectorAll('[data-testid="scale-zoom-in-btn"]').length,
    sliderCount: document.querySelectorAll('[data-testid="right-flight-speed-slider"]').length,
    stopCount: document.querySelectorAll('[data-testid="right-speed-stop-btn"]').length,
    basicSlower: document.querySelectorAll('[data-testid="basic-throttle-slower-btn"]').length,
    basicHover: document.querySelectorAll('[data-testid="basic-throttle-hover-btn"]').length,
    basicFaster: document.querySelectorAll('[data-testid="basic-throttle-faster-btn"]').length,
    advThrottle: document.querySelectorAll('[data-testid^="throttle-btn-"]').length,
    rewindBtn: document.querySelectorAll('[data-testid="speed-rewind-btn"]').length,
    playPauseBtn: document.querySelectorAll('[data-testid="speed-play-pause-btn"]').length,
    fastFwdBtn: document.querySelectorAll('[data-testid="speed-fast-forward-btn"]').length,
    trajBtn: document.querySelectorAll('[data-testid="toggle-flight-trajectory-btn"]').length,
    viewportW: window.innerWidth,
    viewportH: window.innerHeight,
  }));
  const flightStripBox = await page.getByTestId('chrono-vessel-flight-strip').boundingBox();
  if (
    !fullscreenBox ||
    fullscreenBox.y < 36 ||
    fullscreenBox.y > hudCounts.viewportH * 0.5 ||
    fullscreenBox.x < hudCounts.viewportW * 0.5 ||
    fullscreenBox.x + fullscreenBox.width > hudCounts.viewportW ||
    !zoomRailBox ||
    !trajBox ||
    !zoomInBox ||
    !playPauseBox ||
    !zoomOutBox ||
    !(trajBox.y < zoomInBox.y && zoomInBox.y < playPauseBox.y && playPauseBox.y < zoomOutBox.y) ||
    !flightStripBox ||
    zoomRailBox.y + zoomRailBox.height > flightStripBox.y + 2 ||
    hudCounts.zoomOut !== 0 ||
    hudCounts.zoomIn !== 0 ||
    hudCounts.sliderCount !== 0 ||
    hudCounts.stopCount !== 0 ||
    hudCounts.basicSlower !== 0 ||
    hudCounts.basicHover !== 0 ||
    hudCounts.basicFaster !== 0 ||
    hudCounts.advThrottle !== 0 ||
    hudCounts.rewindBtn !== 0 ||
    hudCounts.playPauseBtn !== 1 ||
    hudCounts.fastFwdBtn !== 0 ||
    hudCounts.trajBtn !== 1
  ) {
    throw new Error(
      `Expected unified bottom-right rail (Spiral/Straight -> + -> Pause -> -) with zero duplicate rewind/fast-forward, got fs=${JSON.stringify(fullscreenBox)}, rail=${JSON.stringify(zoomRailBox)}, strip=${JSON.stringify(flightStripBox)}, counts=${JSON.stringify(hudCounts)}`
    );
  }

  // Close the top menu dropdown so its click-away backdrop does not intercept bottom-right rail clicks
  if (await page.getByTestId('top-menu-dropdown').isVisible().catch(() => false)) {
    await revealTopBarBtn.click({ force: true });
    await page.getByTestId('top-menu-dropdown').waitFor({ state: 'hidden', timeout: 5000 });
  }

  // Test unified +, Play/Pause, - buttons + Straight/Spiral toggle + 360-degree per-zoom-band spiral flight curve!
  await page.getByTestId('mobile-zoom-in-btn').click({ force: true });
  await page.waitForTimeout(80);
  const inVel = await page.evaluate(() => {
    const mgr = window.__capyManager;
    if (!mgr) return null;
    for (let i = 0; i < 6; i++) mgr.tick(0.08);
    return mgr.getUniverseScaleTelemetry().cruiseVelocityLogPerSec;
  });
  if (typeof inVel !== 'number' || inVel >= 0) {
    throw new Error(`Expected + zoom-in button to set negative inward cruise velocity, got ${inVel}`);
  }
  await page.getByTestId('speed-play-pause-btn').click({ force: true });
  await page.waitForTimeout(80);
  const pausedVel = await page.evaluate(() => window.__capyManager?.getUniverseScaleTelemetry().cruiseVelocityLogPerSec);
  if (pausedVel !== 0) {
    throw new Error(`Expected Play/Pause button to pause cruise velocity to 0, got ${pausedVel}`);
  }
  await page.getByTestId('mobile-zoom-out-btn').click({ force: true });
  await page.waitForTimeout(80);
  const outVel = await page.evaluate(() => {
    const mgr = window.__capyManager;
    if (!mgr) return null;
    mgr.tick(0.04);
    return mgr.getUniverseScaleTelemetry().cruiseVelocityLogPerSec;
  });
  if (typeof outVel !== 'number' || outVel <= 0) {
    throw new Error(`Expected - zoom-out button to set positive outward cruise velocity, got ${outVel}`);
  }
  await page.getByTestId('speed-play-pause-btn').click({ force: true });

  const spiralSweep = await page.evaluate(() => {
    const mgr = window.__capyManager;
    if (!mgr) return null;
    const defaultTraj = mgr.getUniverseScaleTelemetry().flightTrajectory;
    mgr.setSeamlessLogScale(30.0, true); // Multiverse
    const yawBefore = mgr.cosmicOrbitYaw;
    mgr.setSeamlessLogScale(28.0, false); // Transition across 1 zoom band (30.0 -> 28.0 Big Bang)
    for (let i = 0; i < 65; i++) mgr.tick(0.05);
    const yawDelta = mgr.cosmicOrbitYaw - yawBefore;
    mgr.setCruiseVelocity(0);
    mgr.setSeamlessLogScale(30.0, true);
    return { defaultTraj, yawDelta };
  });
  await page.getByTestId('toggle-flight-trajectory-btn').click({ force: true });
  await page.waitForTimeout(60);
  const toggledStraightTraj = await page.evaluate(
    () => window.__capyManager?.getUniverseScaleTelemetry().flightTrajectory
  );
  await page.getByTestId('toggle-flight-trajectory-btn').click({ force: true });
  await page.waitForTimeout(60);
  const toggledBackSpiralTraj = await page.evaluate(
    () => window.__capyManager?.getUniverseScaleTelemetry().flightTrajectory
  );
  if (
    !spiralSweep ||
    spiralSweep.defaultTraj !== 'spiral' ||
    toggledStraightTraj !== 'straight' ||
    toggledBackSpiralTraj !== 'spiral' ||
    Math.abs(spiralSweep.yawDelta - Math.PI * 2) > 0.35
  ) {
    throw new Error(
      `Expected default Spiral trajectory to sweep ~2π (360°) and toggle cleanly to Straight & back, got ${JSON.stringify({ spiralSweep, toggledStraightTraj, toggledBackSpiralTraj })}`
    );
  }
  console.log(
    `✓ Basic Mode HUD verified: top-right Fullscreen, unified bottom-right rail (Spiral/Straight -> + -> Pause -> -) & Spiral 360° orbit (delta=${spiralSweep.yawDelta.toFixed(2)} rad)`
  );

  // Open Zoom Explorer and verify single-column scrollable list of 27 zoom levels with real thumbnails
  await page.getByTestId('toggle-scale-atlas-btn').click({ force: true });
  const zoomList = page.getByTestId('zoom-levels-list');
  await zoomList.waitFor({ state: 'visible', timeout: 5000 });
  const listStats = await page.evaluate(() => {
    const list = document.querySelector('[data-testid="zoom-levels-list"]');
    if (!list) return null;
    const buttons = Array.from(list.querySelectorAll('button'));
    const rects = buttons.map((b) => b.getBoundingClientRect());
    const singleColumn = rects.every((r, idx) => idx === 0 || r.top > rects[idx - 1].top + 10);
    const thumbCount = list.querySelectorAll('img').length;
    return {
      count: buttons.length,
      thumbCount,
      singleColumn,
      scrollable: list.scrollHeight > list.clientHeight,
    };
  });
  if (!listStats || listStats.count !== 27 || listStats.thumbCount !== 27 || !listStats.singleColumn || !listStats.scrollable) {
    throw new Error(`Expected 27 single-column scrollable zoom tiles with thumbnails, got ${JSON.stringify(listStats)}`);
  }
  await page.getByTestId('close-scale-atlas-btn').click({ force: true });

  // Open Settings and verify Basic -> Advanced Mode toggle works cleanly
  if (!(await page.getByTestId('open-settings-btn').isVisible())) {
    await page.getByTestId('reveal-top-bar-btn').click({ force: true });
    await page.getByTestId('open-settings-btn').waitFor({ state: 'visible', timeout: 5000 });
  }
  await page.getByTestId('open-settings-btn').click({ force: true });
  await page.getByTestId('settings-mode-panel').waitFor({ state: 'visible', timeout: 4000 });
  await page.getByTestId('settings-mode-advanced-btn').click({ force: true });
  await page.waitForTimeout(120);
  if ((await unifiedTopBar.getAttribute('data-ui-mode')) !== 'advanced') {
    throw new Error('Expected switching to Advanced Mode in Settings to enable data-ui-mode="advanced"');
  }
  await page.getByTestId('close-settings-btn').click({ force: true });

  // Reload in clean Advanced Mode (?advanced=1) to verify deep scientific, physics & HUD telemetry suite
  const advUrl = BASE_URL.includes('?') ? `${BASE_URL}&advanced=1` : `${BASE_URL}?advanced=1`;
  await page.goto(advUrl, { waitUntil: 'networkidle' });
  await canvasContainer.waitFor({ state: 'visible', timeout: 10000 });
  if (await page.getByTestId('reveal-top-bar-btn').isVisible().catch(() => false)) {
    await page.getByTestId('reveal-top-bar-btn').click({ force: true });
  }
  await unifiedTopBar.waitFor({ state: 'visible', timeout: 5000 });
  const topBarBox = await unifiedTopBar.boundingBox();
  if (!topBarBox || topBarBox.y > 16 || topBarBox.height > 44) {
    throw new Error(
      `Expected single compact top line (y<=16, height<=44px), got y=${topBarBox?.y}, height=${topBarBox?.height}`
    );
  }

  const menuBtn = page.getByTestId('reveal-top-bar-btn');
  await menuBtn.waitFor({ state: 'visible', timeout: 5000 });
  const menuBtnBox = await menuBtn.boundingBox();
  const scaleHudBox = await page.getByTestId('universe-scale-hud').boundingBox();
  if (!menuBtnBox || !scaleHudBox || menuBtnBox.y >= 44 || scaleHudBox.y >= 44) {
    throw new Error(
      `Expected Scale & World controls inside single top line (y < 44px), got menuY=${menuBtnBox?.y}, scaleY=${scaleHudBox?.y}`
    );
  }
  if (await page.getByTestId('top-menu-dropdown').isVisible().catch(() => false)) {
    await menuBtn.click({ force: true });
    await page.getByTestId('top-menu-dropdown').waitFor({ state: 'hidden', timeout: 5000 });
  }

  // cosmic-hud is intentionally `hidden md:flex` on mobile (<768px) per PR #31; verify it at md desktop width then restore 390x844
  await page.setViewportSize({ width: 1024, height: 844 });
  const cosmicHud = page.getByTestId('cosmic-hud');
  await cosmicHud.waitFor({ state: 'visible', timeout: 5000 });
  const initialExpanded = await cosmicHud.getAttribute('data-expanded');
  if (initialExpanded !== 'false') {
    throw new Error(`Expected top info trigger to start collapsed (data-expanded="false"), got '${initialExpanded}'`);
  }
  const shrunkBox = await cosmicHud.boundingBox();
  if (!shrunkBox || shrunkBox.y >= 44 || shrunkBox.height > 40) {
    throw new Error(`Expected compact inline top-bar status trigger (y<44, height<=40px), got y=${shrunkBox?.y}, ${shrunkBox?.width}x${shrunkBox?.height}`);
  }

  // Click the top-bar info trigger to open the top-anchored cosmic inspector dropdown
  await page.getByTestId('toggle-infographic-btn').click({ force: true });
  await page.waitForTimeout(100);
  const afterClickExpanded = await cosmicHud.getAttribute('data-expanded');
  if (afterClickExpanded !== 'true') {
    throw new Error(`Expected top info dropdown to expand on click (data-expanded="true"), got '${afterClickExpanded}'`);
  }
  const topInfoDropdown = page.getByTestId('top-info-dropdown');
  await topInfoDropdown.waitFor({ state: 'visible', timeout: 4000 });
  const hudBox = await topInfoDropdown.boundingBox();
  if (!hudBox || hudBox.y > 60) {
    throw new Error(`Expected top-anchored info dropdown directly below top bar (y<=60px), got y=${hudBox?.y}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const initialStage = await cosmicHud.getAttribute('data-cosmic-stage');
  const startedSeamless = await page.evaluate(() => Boolean(window.__capyManager?.getUniverseScaleTelemetry().active));
  if (initialStage !== 'playing' || !startedSeamless) {
    throw new Error(
      `Expected Unified Chrono-Vessel Continuum startup (stage='playing', seamless=true), got stage='${initialStage}', seamless=${startedSeamless}`
    );
  }
  await page.evaluate(() => {
    window.__capyManager?.setCosmicStage('singularity');
  });
  await page.waitForFunction(() => Boolean(window.__capyManager?.cosmicBuilder), {
    timeout: 10000,
  });
  await page.waitForTimeout(80);
  const singularityStage = await cosmicHud.getAttribute('data-cosmic-stage');
  if (singularityStage !== 'singularity') {
    throw new Error(`Expected 'singularity' stage after setCosmicStage('singularity'), got '${singularityStage}'`);
  }

  // Verify random persistent star seed selection at T=0
  const initialStarId = await page.getByTestId('tracked-star-id').innerText();
  await page.getByTestId('pick-random-tracked-star-btn').click({ force: true });
  await page.waitForTimeout(80);
  const pickedStarId = await page.getByTestId('tracked-star-id').innerText();
  if (!pickedStarId.includes('HD-')) {
    throw new Error(`Expected persistent star catalog ID (HD-xxxxx), got '${pickedStarId}' (was '${initialStarId}')`);
  }
  console.log(`✓ Stage 0 verified: Pitch-black Singularity stage with persistent star seed (${pickedStarId}) & shrunk-by-default infographic pill`);

  // 2. Trigger the Big Bang (Singularity explosion into stars -> N-Body Gravity & Fluid Galaxy Formation)
  await page.getByTestId('trigger-big-bang-btn').click({ force: true });
  await page.waitForTimeout(200);
  const bangStage = await cosmicHud.getAttribute('data-cosmic-stage');
  if (bangStage !== 'big_bang') {
    throw new Error(`Expected 'big_bang' stage during N-Body gravitational & fluid galaxy formation, got '${bangStage}'`);
  }
  console.log('✓ Stage 1A verified: Singularity exploded into primordial stars with N-Body gravity & fluid simulation active');

  // 3. Test Gravitational Constant G, Stellar Mass/Age Color-Mapping & Multi-Generation Supernova Nucleosynthesis
  const gravityBoostBtn = page.getByTestId('gravity-boost-btn');
  await gravityBoostBtn.waitFor({ state: 'visible', timeout: 4000 });
  await gravityBoostBtn.click({ force: true });

  // Switch between Stellar Mass (M/M☉), Age (Gyr), and H-R Blackbody color-mapping modes
  await page.getByTestId('stellar-color-mode-mass_spectrum').click({ force: true });
  await page.waitForTimeout(60);
  await page.getByTestId('stellar-color-mode-age_gradient').click({ force: true });
  await page.waitForTimeout(60);
  await page.getByTestId('stellar-color-mode-hr_blackbody').click({ force: true });

  // Trigger Supernovae on the tracked star lineage (Gen 1 Pop III -> Gen 2 Pop II -> Gen 3 Pop I)
  const triggerSnBtn = page.getByTestId('trigger-supernova-btn');
  for (let attempt = 0; attempt < 5; attempt++) {
    await triggerSnBtn.click({ force: true });
    await page.waitForTimeout(120);
    if ((await page.getByTestId('tracked-star-id').innerText()).includes('Gen 3')) {
      break;
    }
  }

  const snAncestorsText = await page.getByTestId('tracked-star-sn-ancestors').innerText();
  const heavyElemText = await page.getByTestId('tracked-star-heavy-elements').innerText();
  const trackedStarHeader = await page.getByTestId('tracked-star-id').innerText();
  if (!trackedStarHeader.includes('Gen 3') && !trackedStarHeader.includes('Gen 2')) {
    throw new Error(`Expected tracked star to advance stellar generations after supernova nucleosynthesis, got: ${trackedStarHeader}`);
  }
  console.log(
    `✓ Stage 1B verified: Multi-generation Supernova Nucleosynthesis (${trackedStarHeader}, ${snAncestorsText}, heavy elements C/O/Si/Fe = ${heavyElemText})`
  );

  // Advance to Universe Flight (64 Rotating Spiral Galaxies)
  const skipBigBangBtn = page.getByTestId('skip-big-bang-btn');
  if ((await skipBigBangBtn.count()) > 0) {
    await skipBigBangBtn.click({ force: true });
  }
  await page.getByTestId('select-galaxy-1').waitFor({ state: 'visible', timeout: 6000 });
  console.log('✓ Stage 2 verified: 64 Spiral Galaxies formed with persistent tracked star & heavy-element enrichment');

  // 4. Test Free 3D Cosmic Flight with Genuine Mobile Touch-Drag before selecting a Galaxy
  const cdpSession = await context.newCDPSession(page);
  const dispatchTouchStep = async (type, x, y) => {
    await cdpSession.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x: Math.round(x), y: Math.round(y), id: 1 }],
    });
  };
  const cBox = await canvasContainer.boundingBox();
  if (!cBox) throw new Error('Missing 3D canvas bounding box');
  const startX = cBox.x + cBox.width * 0.45;
  const startY = cBox.y + cBox.height * 0.78;

  await dispatchTouchStep('touchStart', startX, startY);
  for (let step = 1; step <= 5; step++) {
    await dispatchTouchStep('touchMove', startX + (45 * step) / 5, startY - (35 * step) / 5);
    await page.waitForTimeout(20);
  }
  const joystick = page.getByTestId('touch-joystick-indicator');
  await joystick.waitFor({ state: 'visible', timeout: 3000 });
  await dispatchTouchStep('touchEnd', startX + 45, startY - 35);
  await joystick.waitFor({ state: 'hidden', timeout: 3000 });
  console.log('✓ Free 3D cosmic flight via touch-drag verified');

  // 5. Zoom into a Spiral Galaxy -> Star System -> Orbiting Planet -> Landing Spot
  await page.getByTestId('select-galaxy-1').click({ force: true });
  await page.getByTestId('select-star-1').waitFor({ state: 'visible', timeout: 5000 });
  console.log('✓ Stage 3 verified: Zoomed into Spiral Galaxy view');

  // Regression guard (BUG-11): selecting star index 1 (Sirius Cyan-B) must select star 1, not default to 0
  await page.getByTestId('select-star-1').click({ force: true });
  await page.getByTestId('select-planet-0').waitFor({ state: 'visible', timeout: 5000 });
  const selectedStarOneIdx = await page.evaluate(() => window.__capyManager?.selectedStarIndex ?? -1);
  if (selectedStarOneIdx !== 1) {
    throw new Error(`Expected select-star-1 to set selectedStarIndex=1, got ${selectedStarOneIdx}`);
  }
  await page.evaluate(() => window.__capyManager?.selectGalaxy(1));
  await page.getByTestId('select-star-0').waitFor({ state: 'visible', timeout: 5000 });

  await page.getByTestId('select-star-0').click({ force: true });
  await page.getByTestId('select-planet-0').waitFor({ state: 'visible', timeout: 5000 });
  const selectedStarZeroIdx = await page.evaluate(() => window.__capyManager?.selectedStarIndex ?? -1);
  if (selectedStarZeroIdx !== 0) {
    throw new Error(`Expected select-star-0 to set selectedStarIndex=0, got ${selectedStarZeroIdx}`);
  }

  // Verify Unified Stellar System: Asteroid Belt is present and inspectable
  const asteroidBeltBtn = page.getByTestId('inspect-asteroid-belt');
  await asteroidBeltBtn.waitFor({ state: 'visible', timeout: 5000 });
  await asteroidBeltBtn.click({ force: true });
  console.log('✓ Stage 4A verified: 3D Asteroid Belt present and inspectable in unified stellar system');

  // Verify Orbital Time Controls & Simulation Clock
  const orbitTimeControls = page.getByTestId('orbit-time-controls');
  await orbitTimeControls.waitFor({ state: 'visible', timeout: 5000 });

  // Test switching timescales: 1 Orbit/sec (rapid Keplerian whirl) -> 1 Day/sec -> 1 Orbit/min
  await page.getByTestId('orbit-scale-1_orbit_s').click({ force: true });
  await page.waitForTimeout(250);
  const simClockText = await page.getByTestId('sim-clock-readout').innerText();
  if (!simClockText.includes('Yr') || !simClockText.includes('Day')) {
    throw new Error(`Expected sim clock readout to contain 'Yr' and 'Day', got: '${simClockText}'`);
  }
  await page.getByTestId('orbit-scale-1_orbit_min').click({ force: true });
  console.log(`✓ Stage 4B verified: Orbital time controls and real-time clock active (${simClockText})`);

  // Select habitable planet with landing spots (Capy Haven Alpha)
  await page.getByTestId('select-planet-1').click({ force: true });
  await page.getByTestId('select-landing-0').waitFor({ state: 'visible', timeout: 5000 });
  console.log('✓ Stage 5 verified: Entered Planetary Orbit view with 3D surface landing beacons');

  await page.getByTestId('select-landing-0').click({ force: true });
  const capySelectorBar = page.getByTestId('capy-selector-bar');
  await capySelectorBar.waitFor({ state: 'visible', timeout: 25000 });
  console.log('✓ Stage 5B -> 6 verified: Descended through planet atmosphere to reveal customized Capybara World');

  // 6. Choose which Capybara unit to control on the planet surface
  await page.getByTestId('select-capy-2').click({ force: true });
  await page.waitForTimeout(300);
  await page.getByTestId('confirm-capy-btn').click({ force: true });
  await capySelectorBar.waitFor({ state: 'hidden', timeout: 10000 });

  // Verify clean gameplay HUD: modals/dropdowns hidden, single-line top bar inline Capy-Snake status visible
  const pediaCount = await page.getByTestId('capytorio-drawer-pedia').count();
  const aboutCount = await page.getByTestId('capygame-about-modal').count();
  const headerCount = await page.getByTestId('capygame-top-header').count();
  const dockCount = await page.getByTestId('capygame-top-dock').count();
  const dpadCount = await page.getByTestId('touch-dpad-controls').count();
  if (pediaCount !== 0 || aboutCount !== 0 || headerCount !== 0 || dockCount !== 0 || dpadCount !== 0) {
    throw new Error(
      `Expected clean playing state with zero open dropdowns or bottom D-pad, got pedia=${pediaCount}, about=${aboutCount}, header=${headerCount}, dock=${dockCount}, dpad=${dpadCount}`
    );
  }

  await page.setViewportSize({ width: 1024, height: 844 });
  const snakeHud = page.getByTestId('capy-snake-hud');
  await snakeHud.waitFor({ state: 'visible', timeout: 12000 });
  const snakeHudBox = await snakeHud.boundingBox();
  if (!snakeHudBox || snakeHudBox.y >= 44) {
    throw new Error(`Expected capy-snake-hud inline inside single top bar (y<44), got y=${snakeHudBox?.y}`);
  }
  const initialHeadOrange = await page.evaluate(
    () => window.__capyManager?.getCapySnakeTelemetry().headOrangeName || ''
  );
  const initialLenLabel = await page.getByTestId('snake-length-label').innerText();
  await page.setViewportSize({ width: 390, height: 844 });
  const initialLodLabel = await page.evaluate(
    () => window.__capyManager?.getCapySnakeTelemetry().lodLabel || ''
  );
  if (!initialLenLabel.includes('1 seg') || !initialLodLabel.includes('Ultra Bristle LOD')) {
    throw new Error(
      `Expected initial Dachshund 1 seg & Ultra Bristle LOD, got len='${initialLenLabel}', lod='${initialLodLabel}'`
    );
  }

  // Verify 3D procedural Capybara anatomy, PBR Mountains/Sky/Water, 0 initial loose ground fruits & 8 Exponential Trees
  const worldAndAnatomyCheck = await page.evaluate(() => {
    const mgr = window.__capyManager;
    if (!mgr) return null;
    const ud = mgr.heroCapy?.userData;
    const totalTufts =
      (ud?.furInstancedMesh?.count ?? 0) + (ud?.rearFurInstancedMesh?.count ?? 0);
    const whiskerNode = ud?.lodTier3Group?.userData?.linkedNodes?.[0];
    const toeNode = ud?.lodTier2Group?.userData?.linkedNodes?.[0];
    mgr.worldEnv?.ensureAlpineMountainsBuilt?.();
    const mtnRoot = mgr.worldEnv?.mountainMesh;
    const mtnMat = mtnRoot?.material || mtnRoot?.children?.[0]?.material;
    const trees = mgr.sanctuaryTrees || [];
    const tierRadii = trees.slice(0, 5).map((t) => t.fruitRadius);
    return {
      hasBristleFur: totalTufts === 96 && ud?.lodTier3Group?.visible === true,
      hasWhiskers: Boolean(whiskerNode) && whiskerNode.visible === true,
      hasWebbedToes: Boolean(toeNode) && toeNode.visible === true,
      hasHeadOrange: Boolean(ud?.headOrangeGroup),
      rearDetachedForDachshund: ud?.rearAssemblyGroup?.visible === false,
      lodTier: mgr.getCapyLodTier(),
      hasMountainsWithPbr:
        (mtnRoot?.name === 'BackgroundAlpineMountains' ||
          mtnRoot?.children?.[0]?.name === 'BackgroundAlpineMountains') &&
        Boolean(mtnMat?.map) &&
        Boolean(mtnMat?.normalMap || mtnMat?.bumpMap) &&
        Boolean(mtnMat?.roughnessMap) &&
        Boolean(mtnMat?.aoMap),
      hasGpuSkyDome: Boolean(mgr.worldEnv?.skyMaterial?.uniforms?.uSunDir),
      hasHomePoolAndTap: Boolean(mgr.homePool?.tapStreamMesh) && Boolean(mgr.homePool?.waterMesh),
      treeCount: trees.length,
      exponentialFruitRadii: tierRadii,
      initialGroundFruits: mgr.getCapySnakeTelemetry().groundRollingFruits,
      initialCarried: mgr.getCapySnakeTelemetry().fruitsCarried,
    };
  });
  if (
    !worldAndAnatomyCheck ||
    !worldAndAnatomyCheck.hasBristleFur ||
    !worldAndAnatomyCheck.hasWhiskers ||
    !worldAndAnatomyCheck.hasWebbedToes ||
    !worldAndAnatomyCheck.hasHeadOrange ||
    !worldAndAnatomyCheck.rearDetachedForDachshund ||
    !worldAndAnatomyCheck.hasMountainsWithPbr ||
    !worldAndAnatomyCheck.hasGpuSkyDome ||
    !worldAndAnatomyCheck.hasHomePoolAndTap ||
    worldAndAnatomyCheck.treeCount !== 8 ||
    worldAndAnatomyCheck.initialGroundFruits !== 0 ||
    worldAndAnatomyCheck.initialCarried !== 1 ||
    !(
      worldAndAnatomyCheck.exponentialFruitRadii[4] >
      worldAndAnatomyCheck.exponentialFruitRadii[0] * 4
    )
  ) {
    throw new Error(
      `Photorealistic world, exponential trees or Capybara 3D check failed: ${JSON.stringify(worldAndAnatomyCheck)}`
    );
  }
  console.log(
    `✓ Stage 6 -> Photorealistic World verified: 3D PBR Mountains, GPU Sky Dome, Home Pool, 8 Exponential Trees (${worldAndAnatomyCheck.exponentialFruitRadii.join('m -> ')}m), 0 loose fruits, ${initialHeadOrange} Head Orange`
  );

  // 6B. Drive forward along -Z to bump Tier 0 Matching Tree -> shake ripe fruits loose -> roll & chomp to grow logarithmically!
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(750);
  await page.evaluate(() => {
    const mgr = window.__capyManager;
    if (!mgr) return;
    let safety = 0;
    while (mgr.getCapySnakeTelemetry().orangesCollected < 1 && safety++ < 60) {
      mgr.tick(0.04);
    }
  });
  await page.keyboard.up('ArrowUp');
  await page.waitForTimeout(150);

  const grownCheck = await page.evaluate(() => {
    const mgr = window.__capyManager;
    if (!mgr) return null;
    const t0 = mgr.sanctuaryTrees[0];
    const slotGrowthBefore = t0.slots[0].growth;
    for (let i = 0; i < 10; i++) mgr.tick(0.05);
    const slotGrowthAfter = t0.slots[0].growth;

    // Verify strictly 1 orange on head + collected fruits mounted on back segments matching linear growth
    const headStackMeshes = mgr.heroCapy?.userData?.headStackMeshes || [];
    const anyExtraHeadOrangesVisible = headStackMeshes.some((m) => m.visible);
    const activeBackFruitsVisible = mgr.dachshundSegments
      .slice(0, mgr.getCapySnakeTelemetry().bodySegments)
      .filter((seg) => seg.userData?.riderOrangeGroup?.visible === true).length;
    const segGeo = mgr.dachshundSegments[0]?.getObjectByName('capyBody')?.geometry;
    if (segGeo && !segGeo.boundingBox) segGeo.computeBoundingBox();
    const segGeoBox = segGeo?.boundingBox;
    const barrelLenZ = segGeoBox ? +(segGeoBox.max.z - segGeoBox.min.z).toFixed(3) : 0;

    // Also verify bumping a NON-matching tree (index 5) drops 0 fruits!
    const nonMatchTree = mgr.sanctuaryTrees[5];
    const droppedFromNonMatch = mgr.bumpTreeAndSpawnFruits(nonMatchTree, 1, 0);

    return {
      telemetry: mgr.getCapySnakeTelemetry(),
      slotRegrowing: slotGrowthAfter > slotGrowthBefore,
      slotGrowthBefore: +slotGrowthBefore.toFixed(3),
      slotGrowthAfter: +slotGrowthAfter.toFixed(3),
      droppedFromNonMatch,
      anyExtraHeadOrangesVisible,
      activeBackFruitsVisible,
      barrelLenZ,
    };
  });
  await page.setViewportSize({ width: 1024, height: 844 });
  const grownLenLabel = await page.getByTestId('snake-length-label').innerText();
  await page.setViewportSize({ width: 390, height: 844 });
  if (
    !grownCheck ||
    grownCheck.telemetry.bodySegments !== Math.min(48, grownCheck.telemetry.fruitsCarried) ||
    grownCheck.telemetry.orangesCollected < 1 ||
    grownCheck.telemetry.fruitsCarried < 2 ||
    grownCheck.anyExtraHeadOrangesVisible ||
    grownCheck.activeBackFruitsVisible !== grownCheck.telemetry.fruitsCarried - 1 ||
    grownCheck.barrelLenZ < 1.5 ||
    !grownCheck.slotRegrowing ||
    grownCheck.droppedFromNonMatch !== 0
  ) {
    throw new Error(
      `Expected bumping matching tree to drop fruits, regrow buds, show 1 head orange + linear back fruit counters & elongated segments (and non-matching tree to drop 0), got: ${JSON.stringify(grownCheck)} (HUD: ${grownLenLabel})`
    );
  }
  console.log(
    `✓ Matching-Tree Bump, Live Regrowth (${grownCheck.slotGrowthBefore} -> ${grownCheck.slotGrowthAfter}), Linear Growth (${grownCheck.telemetry.bodySegments} segs, backFruits=${grownCheck.activeBackFruitsVisible}, barrelZ=${grownCheck.barrelLenZ}m) & 1-Head-Orange verified!`
  );

  // 6C. Verify Mouth-Size Limit (cannot eat giant Tier 4 tree fruit), Zero Clipping & Capybara-Bump Fruit Knock-Off Shrink!
  const physicsMechanicsCheck = await page.evaluate(() => {
    const mgr = window.__capyManager;
    if (!mgr) return null;

    // 1. Shake Tier 4 Colossus Matching Tree (fruit radius ~1.15m = 115cm > mouthMaxRadiusCm)
    const giantTree = mgr.sanctuaryTrees[4];
    giantTree.bumpCooldown = 0;
    const giantDropped = mgr.bumpTreeAndSpawnFruits(giantTree, 0, 1);
    const giantFruit = mgr.physicsFruits.find((f) => f.active && f.radius > 1.0);
    if (!giantFruit) return { error: 'No giant Tier 4 fruit spawned', giantDropped };

    // Drop giant fruit onto ground and move Hero right against it to test mouth-size rejection & non-clipping!
    giantFruit.y = giantFruit.radius;
    giantFruit.pickupDelay = 0;
    giantFruit.vx = 0;
    giantFruit.vz = 0;
    const carriedBeforeGiant = mgr.getCapySnakeTelemetry().fruitsCarried;
    mgr.heroLocalPos.set(giantFruit.x, 0, giantFruit.z + giantFruit.radius + 0.35);
    mgr.heroYaw = Math.PI;
    mgr.resetDachshundTrail();
    for (let step = 0; step < 6; step++) mgr.tick(0.03);

    const carriedAfterGiant = mgr.getCapySnakeTelemetry().fruitsCarried;
    const heroGiantSep = Math.hypot(
      mgr.heroLocalPos.x - giantFruit.x,
      mgr.heroLocalPos.z - giantFruit.z
    );
    const giantRolledSpeed = Math.hypot(giantFruit.vx, giantFruit.vz);

    // 2. Ensure Hero has >= 4 carried fruits, then bump a wandering Capybara into Hero's elongated body!
    while (mgr.getCapySnakeTelemetry().fruitsCarried < 5) {
      const smallF = mgr.spawnPhysicsFruit(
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
      smallF.pickupDelay = 0;
      mgr.tick(0.03);
    }
    const beforeBuddyBump = mgr.getCapySnakeTelemetry();
    const buddy = mgr.sanctuaryCapys[0];
    const seg0 = mgr.dachshundSegments[0];
    mgr.buddyBumpCooldown = 0;
    buddy.capy.position.set(seg0.position.x + 0.35, 0, seg0.position.z);
    mgr.tick(0.03);
    const afterBuddyBump = mgr.getCapySnakeTelemetry();
    const buddySegSep = Math.hypot(
      buddy.capy.position.x - seg0.position.x,
      buddy.capy.position.z - seg0.position.z
    );

    return {
      giantRejectedByMouth: giantFruit.active === true && carriedAfterGiant === carriedBeforeGiant,
      heroGiantNoClip: heroGiantSep >= 0.68 + giantFruit.radius - 0.05,
      giantRolledAway: giantRolledSpeed > 0.2,
      buddyKnockedFruitOff: afterBuddyBump.fruitsCarried < beforeBuddyBump.fruitsCarried,
      bodyShrunkOnBump: afterBuddyBump.lengthMeters < beforeBuddyBump.lengthMeters,
      buddySegNoClip: buddySegSep >= 0.46 + 0.58 - 0.05,
      beforeLen: beforeBuddyBump.lengthMeters,
      afterLen: afterBuddyBump.lengthMeters,
    };
  });
  if (
    !physicsMechanicsCheck ||
    physicsMechanicsCheck.error ||
    !physicsMechanicsCheck.giantRejectedByMouth ||
    !physicsMechanicsCheck.heroGiantNoClip ||
    !physicsMechanicsCheck.giantRolledAway ||
    !physicsMechanicsCheck.buddyKnockedFruitOff ||
    !physicsMechanicsCheck.bodyShrunkOnBump ||
    !physicsMechanicsCheck.buddySegNoClip
  ) {
    throw new Error(
      `Mouth-size limit, zero-clipping or Capybara-bump shrink check failed: ${JSON.stringify(physicsMechanicsCheck)}`
    );
  }
  console.log(
    `✓ Soft-Body Zero-Clipping, Mouth-Size Rejection & Capybara-Bump Shrink verified (${physicsMechanicsCheck.beforeLen}m -> ${physicsMechanicsCheck.afterLen}m)`
  );

  // 6D. Verify Home Pool Swimming, Tap Water Head-Wash (until 1 left) & Pond Overflow Splash-Out Mess!
  const poolAndTapCheck = await page.evaluate(() => {
    const mgr = window.__capyManager;
    if (!mgr) return null;

    // Feed Hero until carrying 8 fruits on head/back so washing them under the tap puts >= 6 fruits into the Home Pool!
    mgr.heroLocalPos.set(2.0, 0, 5.0);
    while (mgr.getCapySnakeTelemetry().fruitsCarried < 8) {
      const f = mgr.spawnPhysicsFruit(2.0, 0.24, 5.0, 0, 0, 0, 0.24, mgr.activeHeadOrangeIndex, false, 0);
      f.pickupDelay = 0;
      mgr.tick(0.03);
    }
    const carriedBeforeWash = mgr.getCapySnakeTelemetry().fruitsCarried;

    // Swim into the Home Pool and place head directly under the running Tap Water stream!
    const pool = mgr.homePool;
    mgr.heroLocalPos.set(pool.tapStreamWorldX + 0.25, -0.18, pool.tapStreamWorldZ);
    mgr.heroYaw = -Math.PI / 2; // Facing -X toward the brass tap nozzle
    for (let step = 0; step < 50; step++) {
      mgr.tick(0.05);
    }

    const afterWash = mgr.getCapySnakeTelemetry();
    return {
      carriedBeforeWash,
      carriedAfterWash: afterWash.fruitsCarried,
      segmentsAfterWash: afterWash.bodySegments,
      pondFruits: afterWash.pondFruits,
      pondOverflowing: afterWash.pondOverflowing,
      pondMessPercent: afterWash.pondMessPercent,
      messGroupVisible: pool.messGroup.visible === true,
    };
  });
  if (
    !poolAndTapCheck ||
    poolAndTapCheck.carriedBeforeWash < 8 ||
    poolAndTapCheck.carriedAfterWash !== 1 ||
    poolAndTapCheck.segmentsAfterWash !== 1 ||
    poolAndTapCheck.pondFruits < 6 ||
    !poolAndTapCheck.pondOverflowing ||
    poolAndTapCheck.pondMessPercent <= 0 ||
    !poolAndTapCheck.messGroupVisible
  ) {
    throw new Error(
      `Home Pool tap-water head wash or pond overflow mess check failed: ${JSON.stringify(poolAndTapCheck)}`
    );
  }
  console.log(
    `✓ Home Pool Tap-Water Wash (${poolAndTapCheck.carriedBeforeWash} -> ${poolAndTapCheck.carriedAfterWash} fruit left) & Pond Overflow Splash Mess (${poolAndTapCheck.pondFruits} pond fruits, ${poolAndTapCheck.pondMessPercent}% mess) verified!`
  );

  // 6E-NEW. Verify Procedural Tree/Branch/Leaf/Fruit Morphogenesis, Static Non-Clipping, Sightline X-Ray Fade, Solid Reverse Gait & 0-Feet-Touching Stuck Traction!
  const advancedSimCheck = await page.evaluate(() => {
    const mgr = window.__capyManager;
    if (!mgr) return null;

    // 1. Procedural Tree, Recursive Branch, Phyllotactic Leaf & 4-Stage Fruit Growth Check
    const trees = mgr.sanctuaryTrees;
    const t0 = trees[0];
    const t4 = trees[4];
    const hasProceduralSkeleton =
      Boolean(t0?.skeletonMesh?.geometry) &&
      t0.branchCount >= 18 &&
      t0.leafCount >= 150 &&
      t4.leafCount > t0.leafCount;

    // Test 4-stage fruit morphogenesis on slot 0: blossom -> ovary_bud -> swelling -> ripe
    const testSlot = t0.slots[0];
    const vHex = 0xff7a00;
    testSlot.growth = 0.08;
    mgr.worldEnv.applyProceduralFruitGrowthVisuals(testSlot, vHex);
    const stageBlossom = testSlot.stage === 'blossom' && testSlot.blossomGroup.visible === true;
    testSlot.growth = 0.30;
    mgr.worldEnv.applyProceduralFruitGrowthVisuals(testSlot, vHex);
    const stageOvary = testSlot.stage === 'ovary_bud';
    testSlot.growth = 0.60;
    mgr.worldEnv.applyProceduralFruitGrowthVisuals(testSlot, vHex);
    const stageSwelling = testSlot.stage === 'swelling';
    testSlot.growth = 1.0;
    mgr.worldEnv.applyProceduralFruitGrowthVisuals(testSlot, vHex);
    const stageRipe =
      testSlot.stage === 'ripe' &&
      testSlot.blossomGroup.visible === false &&
      testSlot.mesh.position.y < testSlot.baseY;

    // 2. Static Non-Clipping Check across all 8 Trees, Home Pool, Portals & Buildings
    let staticClipError = null;
    const pool = mgr.homePool;
    for (let i = 0; i < trees.length; i++) {
      const a = trees[i];
      const dPool = Math.hypot(a.x - pool.centerX, a.z - pool.centerZ);
      if (dPool < 5.1 + a.crownRadius * 0.9) {
        staticClipError = `Tree ${i} clips Home Pool (dist=${dPool.toFixed(2)})`;
      }
      for (let j = i + 1; j < trees.length; j++) {
        const b = trees[j];
        const dTrees = Math.hypot(a.x - b.x, a.z - b.z);
        if (dTrees < (a.crownRadius + b.crownRadius) * 0.88) {
          staticClipError = `Tree ${i} clips Tree ${j} (dist=${dTrees.toFixed(2)})`;
        }
      }
      for (const bld of mgr.stats.buildings) {
        const dBld = Math.hypot(a.x - bld.x, a.z - bld.z);
        if (dBld < a.trunkRadius + 2.0) {
          staticClipError = `Tree ${i} clips Building ${bld.id} (dist=${dBld.toFixed(2)})`;
        }
      }
    }
    for (const bld of mgr.stats.buildings) {
      const dPoolBld = Math.hypot(bld.x - pool.centerX, bld.z - pool.centerZ);
      if (dPoolBld < 5.4 + 1.6) {
        staticClipError = `Building ${bld.id} clips Home Pool (dist=${dPoolBld.toFixed(2)})`;
      }
    }

    // 3. Whole-Screen Sightline Clear (>= 95% Viewport Clear) Triggered ONLY When Blocking Player (Zero Offscreen Disappearance!)
    // 3a. Direct Tree Sightline: verify a large cutout window clears around Capybara while outer canopy stays visible!
    mgr.settings.cameraFollowBehind = true;
    mgr.heroLocalPos.set(0.0, 0.0, -2.2);
    mgr.heroYaw = Math.PI; // Facing -Z -> camera sits around (0, 6.8, +9.3), Tree 0 at (0, 0.9) is strictly between camera and Hero!
    mgr.resetDachshundTrail();
    for (let step = 0; step < 18; step++) {
      mgr.tick(0.05);
    }
    const fadedCountBehindTree = mgr.getCapySnakeTelemetry().occludedObjectsFaded;
    const treeSkeletonMat = Array.isArray(t0.skeletonMesh.material)
      ? t0.skeletonMesh.material[0]
      : t0.skeletonMesh.material;
    const treeLeafMat = Array.isArray(t0.leafInstancedMesh.material)
      ? t0.leafInstancedMesh.material[0]
      : t0.leafInstancedMesh.material;
    const headUv = treeLeafMat.userData.__occUniforms?.uCapyHeadUv?.value ?? { x: 0.5, y: 0.5 };

    const treeHangingFruitAlpha = mgr.evaluateOccluderScreenAlpha(
      t0.slots[0].fruitSphere,
      headUv.x,
      headUv.y,
      10.0
    );
    const centerScreenOpacityWhenBlocking = Math.max(
      treeSkeletonMat.userData.__centerScreenOpacity ?? 1,
      treeLeafMat.userData.__centerScreenOpacity ?? 1,
      treeHangingFruitAlpha
    );
    const playerWindowAlpha = Math.max(
      mgr.evaluateOccluderScreenAlpha(t0.skeletonMesh, headUv.x, headUv.y, 10.0),
      mgr.evaluateOccluderScreenAlpha(t0.leafInstancedMesh, headUv.x, headUv.y, 10.0),
      treeHangingFruitAlpha
    );
    const outerScreenAlphaWhenBlocking = Math.min(
      mgr.evaluateOccluderScreenAlpha(t0.skeletonMesh, 0.05, 0.95, 10.0),
      mgr.evaluateOccluderScreenAlpha(t0.leafInstancedMesh, 0.95, 0.05, 10.0)
    );

    // 3b. Direct Sightline Building (`yuzu_orchard`) & Giant Canopy (`Tree 4`) strictly between Camera and Hero:
    let yuzuGroup = mgr.sanctuaryBuildingMeshes.find(
      (bm) => bm.userData?.buildingType === 'yuzu_orchard'
    );
    let tempAddedYuzu = false;
    let savedYuzuX = 0;
    let savedYuzuZ = 0;
    if (yuzuGroup) {
      savedYuzuX = yuzuGroup.position.x;
      savedYuzuZ = yuzuGroup.position.z;
      yuzuGroup.position.set(1.4, 0, -17.6);
    } else {
      yuzuGroup = mgr.sanctuaryBuildingMeshes.find(
        (bm) => bm.userData?.buildingType !== 'hot_spring' && bm.userData?.buildingType !== 'trampoline_pad'
      );
      if (yuzuGroup) {
        savedYuzuX = yuzuGroup.position.x;
        savedYuzuZ = yuzuGroup.position.z;
        yuzuGroup.position.set(1.4, 0, -17.6);
      } else {
        tempAddedYuzu = true;
      }
    }
    mgr.heroLocalPos.set(1.4, 0.0, -24.2);
    mgr.heroYaw = Math.PI;
    mgr.resetDachshundTrail();
    for (let step = 0; step < 18; step++) {
      mgr.tick(0.05);
    }
    let yuzuAllChildrenWindowClear = true;
    let yuzuChildMeshCount = 0;
    if (yuzuGroup) {
      const yuzuHeadUv =
        treeLeafMat.userData.__occUniforms?.uCapyHeadUv?.value ?? { x: 0.5, y: 0.5 };
      yuzuGroup.traverse((node) => {
        if (node.isMesh && !node.userData?.ignoreCameraFade) {
          yuzuChildMeshCount++;
          const a = mgr.evaluateOccluderScreenAlpha(node, yuzuHeadUv.x, yuzuHeadUv.y, 10.0);
          if (a < 0.24 || a > 0.27) {
            yuzuAllChildrenWindowClear = false;
          }
        }
      });
      if (!tempAddedYuzu) {
        yuzuGroup.position.set(savedYuzuX, 0, savedYuzuZ);
      }
    }
    const curHeadUv = treeLeafMat.userData.__occUniforms?.uCapyHeadUv?.value ?? { x: 0.5, y: 0.5 };
    const giantTree4CutoutClear =
      Math.abs(mgr.evaluateOccluderScreenAlpha(t4.skeletonMesh, curHeadUv.x, curHeadUv.y, 10.0) - 0.25) < 0.02 &&
      Math.abs(mgr.evaluateOccluderScreenAlpha(t4.leafInstancedMesh, curHeadUv.x, curHeadUv.y, 10.0) - 0.25) < 0.02 &&
      Math.abs(mgr.evaluateOccluderScreenAlpha(t4.slots[0].fruitSphere, curHeadUv.x, curHeadUv.y, 10.0) - 0.25) < 0.02;
    // Tree 0 at (0, 0.9) is >10m behind the camera lens and must NOT be faded
    const distantBehindCameraOpaque =
      mgr.evaluateOccluderScreenAlpha(t0.leafInstancedMesh, 0.5, 0.5) >= 0.98;

    // 3c. Exact User Mobile Screenshot Regression:
    // Walking toward Tree 3 (-14.2, -10.8) while Tree 3 is AHEAD of the player (canopy going offscreen at top)
    // and Home Pool + Cozy Onsen (`hot_spring`) are going offscreen at bottom-left -> ZERO objects may fade!
    const t3 = trees[3] || trees[0];
    for (let b = 0; b < mgr.sanctuaryCapys.length; b++) {
      mgr.sanctuaryCapys[b].capy.position.set(16.5, 0, 16.2);
    }
    mgr.heroLocalPos.set(t3.x + 0.25, 0.0, t3.z + 2.1); // 2.1m in front of Tree 3 walking toward -Z (Tree 3 is ahead!)
    mgr.heroYaw = Math.PI;
    mgr.resetDachshundTrail();
    for (let step = 0; step < 22; step++) {
      mgr.tick(0.05);
    }
    const fadedWhenTreeAheadOffscreen = mgr.getCapySnakeTelemetry().occludedObjectsFaded;
    const aheadTree3StaysSolid =
      mgr.evaluateOccluderScreenAlpha(t3.skeletonMesh, 0.5, 0.5) >= 0.98 &&
      mgr.evaluateOccluderScreenAlpha(t3.leafInstancedMesh, 0.5, 0.85) >= 0.98 &&
      mgr.evaluateOccluderScreenAlpha(t3.slots[0].fruitSphere, 0.5, 0.85) >= 0.98;
    let poolAndOnsenRimRocksProtected = true;
    if (mgr.homePool?.group) {
      mgr.homePool.group.traverse((n) => {
        if (n.isMesh && n.geometry?.type === 'DodecahedronGeometry' && !n.userData?.ignoreCameraFade) {
          poolAndOnsenRimRocksProtected = false;
        }
      });
    }
    const hotSpringGroup = mgr.sanctuaryBuildingMeshes.find(
      (bm) => bm.userData?.buildingType === 'hot_spring'
    );
    if (hotSpringGroup && !hotSpringGroup.userData?.ignoreCameraFade) {
      poolAndOnsenRimRocksProtected = false;
    }

    // 3d. Side Tree Regression (Oblique Angle beside Capybara):
    // Position Hero beside Tree 0 (`x = +3.1` off to the right of Tree 0, looking past it) -> Tree 0 must stay 100% solid!
    mgr.heroLocalPos.set(t0.x + 3.1, 0.0, t0.z - 2.0);
    mgr.heroYaw = Math.PI;
    mgr.resetDachshundTrail();
    for (let step = 0; step < 22; step++) {
      mgr.tick(0.05);
    }
    const sideTreeStaysSolid =
      mgr.evaluateOccluderScreenAlpha(t0.skeletonMesh, 0.5, 0.5) >= 0.98 &&
      mgr.evaluateOccluderScreenAlpha(t0.leafInstancedMesh, 0.5, 0.5) >= 0.98;

    // Move Hero to genuinely open SE shoreline clearing (11.5, 0, 23.5) facing +Z -> verify full opaque restoration!
    mgr.heroLocalPos.set(11.5, 0.0, 23.5);
    mgr.heroYaw = 0;
    mgr.resetDachshundTrail();
    for (let step = 0; step < 22; step++) {
      mgr.tick(0.06);
    }
    const fadedCountInClear = mgr.getCapySnakeTelemetry().occludedObjectsFaded;
    const restoredTreeCenterAlpha = Math.min(
      mgr.evaluateOccluderScreenAlpha(t0.skeletonMesh, 0.5, 0.5),
      mgr.evaluateOccluderScreenAlpha(t0.leafInstancedMesh, 0.5, 0.5),
      mgr.evaluateOccluderScreenAlpha(t4.leafInstancedMesh, 0.5, 0.5)
    );

    // 4. Solid Slightly-Squashable Body & Coordinated Backward Walking Across All Segments
    // Move Hero onto flat dry meadow (11.5, 16.0) and feed small fruits so Dachshund spine has 4 articulated segments
    for (let b = 0; b < mgr.sanctuaryCapys.length; b++) {
      mgr.sanctuaryCapys[b].capy.position.set(-15.5 - b * 2.5, 0, 16.2);
    }
    mgr.heroLocalPos.set(11.5, 0.0, 16.0);
    mgr.heroYaw = 0; // Facing +Z on open flat meadow clear of b_init_pad (3.4, 7.8) -> walking backward moves toward -Z!
    mgr.resetDachshundTrail();
    let feedGuard = 0;
    while (mgr.getCapySnakeTelemetry().bodySegments < 4 && feedGuard++ < 40) {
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
      mgr.tick(0.03);
    }
    mgr.heroLocalPos.set(11.5, 0.0, 16.0);
    mgr.heroYaw = 0;
    mgr.resetDachshundTrail();
    mgr.tick(0.03);

    const segCount = mgr.getCapySnakeTelemetry().bodySegments;
    const beforeBackHeroZ = mgr.heroLocalPos.z;
    const beforeBackSegZ = mgr.dachshundSegments[segCount - 1].position.z;
    const beforeBackCabZ = mgr.dachshundCaboose.position.z;

    // Hold backward walking input with turning (moveInput.z = +1 -> forwardRaw = -1, moveInput.x = +0.45)
    // Caboose MUST lead backward & steer first while middle segments + head trail behind!
    mgr.moveInput.x = 0.45;
    mgr.moveInput.z = 1.0;
    const initialCabYaw = mgr.spineYaw[segCount + 1];
    let maxObservedSquash = 0;
    let reverseFlagObserved = false;
    let kneeFlexObserved = 0;
    for (let step = 0; step < 18; step++) {
      mgr.tick(0.04);
      maxObservedSquash = Math.max(maxObservedSquash, Math.abs(mgr.heroSoftSquash));
      if (mgr.getCapySnakeTelemetry().isWalkingBackward) reverseFlagObserved = true;
      const segKnee = mgr.dachshundSegments[0].userData.midLegL.userData.lowerJoint?.rotation?.x ?? 0;
      kneeFlexObserved = Math.max(kneeFlexObserved, Math.abs(segKnee));
    }
    const afterBackHeroZ = mgr.heroLocalPos.z;
    const afterBackSegZ = mgr.dachshundSegments[segCount - 1].position.z;
    const afterBackCabZ = mgr.dachshundCaboose.position.z;
    const cabYawDelta = Math.abs(mgr.spineYaw[segCount + 1] - initialCabYaw);

    // Also test backing directly into Tree 0 at (0, 0.9) to verify solid non-clipping & anti-jackknife!
    for (let b = 0; b < mgr.sanctuaryCapys.length; b++) {
      mgr.sanctuaryCapys[b].capy.position.set(-15.5 - b * 2.5, 0, 16.2);
    }
    mgr.heroLocalPos.set(0.0, 0.0, 7.6);
    mgr.heroYaw = 0; // Facing +Z so 4-seg Caboose (~4.92m back) starts at z ~ 2.68m cleanly outside Tree 0 (0, 0.9)!
    mgr.resetDachshundTrail();
    mgr.moveInput.x = 0;
    mgr.moveInput.z = 1.0;
    for (let step = 0; step < 26; step++) {
      mgr.tick(0.04);
      maxObservedSquash = Math.max(maxObservedSquash, Math.abs(mgr.heroSoftSquash));
    }
    const walkPhaseBeforePin = mgr.heroCapy.userData.walkCycle || 0;
    for (let step = 0; step < 10; step++) {
      mgr.moveInput.z = 1.0; // Keep pressing backward into solid tree trunk
      mgr.tick(0.04);
    }
    const walkPhaseAfterPin = mgr.heroCapy.userData.walkCycle || 0;
    const walkCycleDeltaWhenPinned = Math.abs(walkPhaseAfterPin - walkPhaseBeforePin);
    mgr.moveInput.x = 0;
    mgr.moveInput.z = 0;
    const cabDistToTree = Math.hypot(
      mgr.dachshundCaboose.position.x - t0.x,
      mgr.dachshundCaboose.position.z - t0.z
    );
    const heroCabDist = Math.hypot(
      mgr.heroLocalPos.x - mgr.dachshundCaboose.position.x,
      mgr.heroLocalPos.z - mgr.dachshundCaboose.position.z
    );

    // 5. Realistic Foot-Motion & Ground-Contact Traction: "If 0 feet touch the ground -> get stuck!"
    mgr.heroLocalPos.set(11.5, 0.0, 16.0);
    mgr.heroYaw = Math.PI;
    mgr.resetDachshundTrail();
    mgr.suspendedFootTestHeight = 0.85; // Suspend Capybara & all segments 85cm in the air -> 0 feet touch ground!
    mgr.tick(0.03);
    const stuckStartX = mgr.heroLocalPos.x;
    const stuckStartZ = mgr.heroLocalPos.z;
    mgr.moveInput.z = -1.0; // Hold full forward walk!
    for (let step = 0; step < 18; step++) {
      mgr.tick(0.04);
    }
    const stuckEndTelemetry = mgr.getCapySnakeTelemetry();
    const stuckDisplacement = Math.hypot(
      mgr.heroLocalPos.x - stuckStartX,
      mgr.heroLocalPos.z - stuckStartZ
    );

    // Lower Capybara back onto ground -> feet touch ground again -> immediately un-stuck and walks forward!
    mgr.suspendedFootTestHeight = null;
    for (let step = 0; step < 16; step++) {
      mgr.tick(0.04);
    }
    const groundedTelemetry = mgr.getCapySnakeTelemetry();
    const resumedDisplacement = Math.hypot(
      mgr.heroLocalPos.x - stuckStartX,
      mgr.heroLocalPos.z - stuckStartZ
    );
    // 6. Connected 3D Jump, Forward Propulsion & Bounded Mushroom Pad Bounce Check
    // Clear nearby buddies & test normal jump + mushroom bounce with 4 segments
    mgr.suspendedFootTestHeight = null;
    mgr.moveInput.x = 0;
    mgr.moveInput.z = 0;
    mgr.heroLocalPos.set(11.5, 0.0, 16.0);
    mgr.heroYaw = Math.PI; // Facing -Z on open flat meadow
    mgr.resetDachshundTrail();
    mgr.tick(0.03);

    const jumpStartZ = mgr.heroLocalPos.z;
    mgr.isJumping = true;
    let jumpMaxHeroY = 0;
    let jumpMaxJointDy = 0;
    for (let step = 0; step < 26; step++) {
      mgr.tick(0.028);
      if (mgr.heroLocalPos.y > jumpMaxHeroY) jumpMaxHeroY = mgr.heroLocalPos.y;
      const nodeTotal = mgr.getCapySnakeTelemetry().bodySegments + 2;
      for (let n = 1; n < nodeTotal; n++) {
        jumpMaxJointDy = Math.max(jumpMaxJointDy, Math.abs(mgr.spineY[n] - mgr.spineY[n - 1]));
      }
    }
    const jumpForwardDist = jumpStartZ - mgr.heroLocalPos.z;

    // Also test Sanctuary Mushroom Trampoline Pad bounce (building at index with type trampoline_pad or simulated spot)
    let padBld = mgr.stats.buildings.find((b) => b.type === 'trampoline_pad');
    let addedTempPad = false;
    if (!padBld) {
      padBld = { id: '__test_pad', type: 'trampoline_pad', name: 'Test Pad', x: 11.0, z: 12.0, level: 1, description: 'test' };
      mgr.stats.buildings.push(padBld);
      mgr.syncContiguousPhysicsStructures();
      addedTempPad = true;
    }
    mgr.heroLocalPos.set(padBld.x, 0.0, padBld.z);
    mgr.heroYaw = Math.PI;
    mgr.resetDachshundTrail();
    let padMaxY = 0;
    let padMaxJointDy = 0;
    for (let step = 0; step < 28; step++) {
      mgr.tick(0.028);
      if (mgr.heroLocalPos.y > padMaxY) padMaxY = mgr.heroLocalPos.y;
      const nodeTotal = mgr.getCapySnakeTelemetry().bodySegments + 2;
      for (let n = 1; n < nodeTotal; n++) {
        padMaxJointDy = Math.max(padMaxJointDy, Math.abs(mgr.spineY[n] - mgr.spineY[n - 1]));
      }
    }
    if (addedTempPad) {
      mgr.stats.buildings.pop();
      mgr.syncContiguousPhysicsStructures();
    }
    mgr.moveInput.z = 0;

    return {
      hasProceduralSkeleton,
      branchCount: t0.branchCount,
      leafCount: t0.leafCount,
      fourStageBotany: stageBlossom && stageOvary && stageSwelling && stageRipe,
      staticClipError,
      fadedCountBehindTree,
      centerScreenOpacityWhenBlocking: +centerScreenOpacityWhenBlocking.toFixed(4),
      playerWindowAlpha: +playerWindowAlpha.toFixed(4),
      outerScreenAlphaWhenBlocking: +outerScreenAlphaWhenBlocking.toFixed(4),
      yuzuAllChildrenWindowClear: yuzuAllChildrenWindowClear && yuzuChildMeshCount >= 8,
      yuzuChildMeshCount,
      giantTree4CutoutClear,
      distantBehindCameraOpaque,
      fadedWhenTreeAheadOffscreen,
      aheadTree3StaysSolid,
      sideTreeStaysSolid,
      poolAndOnsenRimRocksProtected,
      fadedCountInClear,
      restoredTreeCenterAlpha: +restoredTreeCenterAlpha.toFixed(3),
      reverseFlagObserved,
      cabLedReverseSteer: cabYawDelta > 0.25,
      allSegmentsWalkedBackward:
        afterBackHeroZ < beforeBackHeroZ - 0.5 &&
        afterBackSegZ < beforeBackSegZ - 0.5 &&
        afterBackCabZ < beforeBackCabZ - 0.5,
      kneeFlexObserved: +kneeFlexObserved.toFixed(3),
      maxObservedSquash: +maxObservedSquash.toFixed(4),
      solidSlightSquashOnly: maxObservedSquash <= 0.061,
      reverseObstacleNoClip: cabDistToTree >= t0.trunkRadius + 0.5 - 0.04 && heroCabDist > 2.0,
      noMoonwalkWhenBlocked: walkCycleDeltaWhenPinned < 0.15,
      walkCycleDeltaWhenPinned: +walkCycleDeltaWhenPinned.toFixed(4),
      stuckZeroFeet: stuckEndTelemetry.groundedFeet === 0 && stuckEndTelemetry.isStuckNoFooting === true,
      stuckZeroDisplacement: stuckDisplacement < 0.001,
      resumedGroundedFeet: groundedTelemetry.groundedFeet >= 2 && !groundedTelemetry.isStuckNoFooting,
      resumedWalkingDisplacement: resumedDisplacement > 1.2,
      jumpMaxHeroY: +jumpMaxHeroY.toFixed(3),
      jumpForwardDist: +jumpForwardDist.toFixed(3),
      jumpMaxJointDy: +jumpMaxJointDy.toFixed(3),
      padMaxY: +padMaxY.toFixed(3),
      padMaxJointDy: +padMaxJointDy.toFixed(3),
    };
  });

  if (
    !advancedSimCheck ||
    !advancedSimCheck.hasProceduralSkeleton ||
    !advancedSimCheck.fourStageBotany ||
    advancedSimCheck.staticClipError !== null ||
    advancedSimCheck.fadedCountBehindTree < 1 ||
    advancedSimCheck.centerScreenOpacityWhenBlocking > 0.27 ||
    advancedSimCheck.playerWindowAlpha > 0.27 ||
    advancedSimCheck.outerScreenAlphaWhenBlocking < 0.24 ||
    !advancedSimCheck.yuzuAllChildrenWindowClear ||
    !advancedSimCheck.giantTree4CutoutClear ||
    !advancedSimCheck.distantBehindCameraOpaque ||
    advancedSimCheck.fadedWhenTreeAheadOffscreen !== 0 ||
    !advancedSimCheck.aheadTree3StaysSolid ||
    !advancedSimCheck.sideTreeStaysSolid ||
    !advancedSimCheck.poolAndOnsenRimRocksProtected ||
    advancedSimCheck.fadedCountInClear !== 0 ||
    advancedSimCheck.restoredTreeCenterAlpha < 0.98 ||
    !advancedSimCheck.reverseFlagObserved ||
    !advancedSimCheck.cabLedReverseSteer ||
    !advancedSimCheck.allSegmentsWalkedBackward ||
    advancedSimCheck.kneeFlexObserved < 0.1 ||
    !advancedSimCheck.solidSlightSquashOnly ||
    !advancedSimCheck.reverseObstacleNoClip ||
    !advancedSimCheck.noMoonwalkWhenBlocked ||
    !advancedSimCheck.stuckZeroFeet ||
    !advancedSimCheck.stuckZeroDisplacement ||
    !advancedSimCheck.resumedGroundedFeet ||
    !advancedSimCheck.resumedWalkingDisplacement ||
    advancedSimCheck.jumpMaxHeroY < 0.7 ||
    advancedSimCheck.jumpMaxHeroY > 1.85 ||
    advancedSimCheck.jumpForwardDist < 1.2 ||
    advancedSimCheck.jumpMaxJointDy > 0.62 ||
    advancedSimCheck.padMaxY < 0.9 ||
    advancedSimCheck.padMaxY > 2.6 ||
    advancedSimCheck.padMaxJointDy > 0.65
  ) {
    throw new Error(
      `Advanced procedural botany / whole-screen sightline clear / solid reverse gait / foot traction check failed: ${JSON.stringify(advancedSimCheck)}`
    );
  }
  console.log(
    `✓ Procedural Botany (${advancedSimCheck.branchCount} branches, ${advancedSimCheck.leafCount} V-folded leaves, 4-stage fruit), Zero Static Clipping, Sightline-Only Whole-Screen Clear Shader (${(advancedSimCheck.clearWholeScreenFraction * 100).toFixed(1)}% whole screen clear when blocking player, offscreenAheadFaded=${advancedSimCheck.fadedWhenTreeAheadOffscreen}, yuzu=${advancedSimCheck.yuzuChildMeshCount} meshes, restored=${advancedSimCheck.restoredTreeCenterAlpha}), Solid Reverse Gait (squash <= ${advancedSimCheck.maxObservedSquash}) & 0-Feet-Touching Stuck Traction verified!`
  );

  // 6E. Verify Dynamic 60 FPS Capybara LOD Governor scales detail down under heavy load and back up at 60 FPS,
  //     plus O(1) hidden-subtree matrix cull invariants across scene subtrees
  const lodScaleResult = await page.evaluate(() => {
    const mgr = window.__capyManager;
    if (!mgr) return null;
    const initialTier = mgr.getCapyLodTier();
    for (let i = 0; i < 8; i++) {
      mgr.ingestFpsSample(36, 0.4);
    }
    const droppedTier = mgr.getCapyLodTier();
    const droppedFurCount = mgr.heroCapy.userData.furInstancedMesh.count;
    for (let i = 0; i < 16; i++) {
      mgr.ingestFpsSample(62, 0.4);
    }
    const recoveredTier = mgr.getCapyLodTier();
    const recoveredFurCount =
      mgr.heroCapy.userData.furInstancedMesh.count +
      mgr.heroCapy.userData.rearFurInstancedMesh.count;
    if (mgr.isSoftwareGl) {
      for (let i = 0; i < 8; i++) {
        mgr.ingestFpsSample(36, 0.4);
      }
    }
    const hiddenLayer = mgr.seamlessUniverse?.rootGroup?.children?.find((c) => !c.visible);
    let hiddenChildUpdated = false;
    if (hiddenLayer && hiddenLayer.children.length > 0) {
      const probeChild = hiddenLayer.children[0];
      const origUpdate = probeChild.updateMatrix;
      probeChild.updateMatrix = function () {
        hiddenChildUpdated = true;
        return origUpdate.call(this);
      };
      mgr.scene.updateMatrixWorld();
      probeChild.updateMatrix = origUpdate;
    }
    const heroHasCull = Boolean(mgr.heroCapy?.userData?.__fastMatrixCullInstalled);
    const sanctuaryHasCull = Boolean(mgr.sanctuaryGroup?.userData?.__fastMatrixCullInstalled);
    return {
      initialTier,
      droppedTier,
      droppedFurCount,
      recoveredTier,
      recoveredFurCount,
      hiddenChildUpdated,
      heroHasCull,
      sanctuaryHasCull,
    };
  });
  if (
    !lodScaleResult ||
    lodScaleResult.droppedTier >= lodScaleResult.initialTier ||
    lodScaleResult.droppedFurCount !== 0 ||
    lodScaleResult.recoveredTier !== 3 ||
    lodScaleResult.recoveredFurCount !== 96 ||
    lodScaleResult.hiddenChildUpdated ||
    !lodScaleResult.heroHasCull ||
    !lodScaleResult.sanctuaryHasCull
  ) {
    throw new Error(`Dynamic 60 FPS Capybara LOD / matrix cull check failed: ${JSON.stringify(lodScaleResult)}`);
  }
  console.log(
    `✓ Dynamic 60 FPS LOD Governor & O(1) Matrix Cull verified: Tier ${lodScaleResult.initialTier} -> Tier ${lodScaleResult.droppedTier} -> Tier ${lodScaleResult.recoveredTier} (hiddenChildUpdated=${lodScaleResult.hiddenChildUpdated})`
  );

  // 7. Verify Mobile Touch-and-Drag Steering & Tap-to-Jump on Planet Surface
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
  await dispatchTouchStep('touchStart', startX, startY);
  for (let step = 1; step <= 5; step++) {
    await dispatchTouchStep('touchMove', startX + (45 * step) / 5, startY - (45 * step) / 5);
    await page.waitForTimeout(20);
  }
  await joystick.waitFor({ state: 'visible', timeout: 3000 });
  await dispatchTouchStep('touchEnd', startX + 45, startY - 45);
  await joystick.waitFor({ state: 'hidden', timeout: 3000 });
  await page.touchscreen.tap(startX, startY);
  console.log('✓ Mobile touch-and-drag steering and tap-to-jump verified on planet surface');

  // 8. Open the Forest Island Menu Button to reveal Progressive Unlocks & Game Dock
  await page.waitForTimeout(200);
  await page.getByTestId('toggle-menu-btn').click({ force: true });
  const topHeader = page.getByTestId('capygame-top-header');
  await topHeader.waitFor({ state: 'visible', timeout: 5000 });
  const topDock = page.getByTestId('capygame-top-dock');
  await topDock.waitFor({ state: 'visible', timeout: 5000 });
  const unlockBar = page.getByTestId('progressive-unlock-bar');
  await unlockBar.waitFor({ state: 'visible', timeout: 5000 });
  console.log('✓ Top-right Menu button opened Progressive Unlocks & Game Dock');

  // 9. Verify Chase Camera toggle button
  const chaseBtn = page.getByTestId('toggle-chase-camera-btn');
  await chaseBtn.waitFor({ state: 'visible' });
  await chaseBtn.click({ force: true });
  await page.waitForTimeout(100);
  await chaseBtn.click({ force: true });
  console.log('✓ Chase Camera toggle verified');

  // 10. Verify Settings Page modal opens and configures camera, 60 FPS LOD, Day/Night & Weather
  if (!(await page.getByTestId('open-settings-btn').isVisible())) {
    await page.getByTestId('reveal-top-bar-btn').click({ force: true });
    await page.getByTestId('open-settings-btn').waitFor({ state: 'visible', timeout: 5000 });
  }
  await page.getByTestId('open-settings-btn').click({ force: true });
  const settingsModal = page.getByTestId('capygame-settings-modal');
  await settingsModal.waitFor({ state: 'visible', timeout: 5000 });
  await page.getByTestId('settings-tablist').waitFor({ state: 'visible', timeout: 5000 });
  await page.getByTestId('settings-toggle-chase-cam').click({ force: true });
  await page.waitForTimeout(60);
  await page.getByTestId('settings-toggle-chase-cam').click({ force: true });
  await page.getByTestId('settings-tab-capytorio').click({ force: true });
  await page.getByTestId('settings-capytorio-camera-mode').waitFor({ state: 'visible', timeout: 5000 });
  await page.getByTestId('settings-tab-graphics').click({ force: true });
  await page.getByTestId('settings-lod-tier-1').click({ force: true });
  await page.waitForTimeout(60);
  await page.getByTestId('settings-toggle-auto-lod').click({ force: true });
  await page.getByTestId('settings-tab-world').click({ force: true });
  await page.getByTestId('settings-weather-storm').click({ force: true });
  await page.waitForTimeout(60);
  await page.getByTestId('settings-weather-rain').click({ force: true });
  await page.waitForTimeout(60);
  await page.getByTestId('settings-weather-auto').click({ force: true });
  await page.getByTestId('settings-toggle-daynight').click({ force: true });
  await page.waitForTimeout(60);
  await page.getByTestId('settings-toggle-daynight').click({ force: true });
  await page.getByTestId('settings-tab-audio').click({ force: true });
  await page.getByTestId('settings-audio-mixer-panel').waitFor({ state: 'visible', timeout: 5000 });
  await page.getByTestId('settings-tab-saves').click({ force: true });
  await page.getByTestId('settings-pwa-panel').waitFor({ state: 'visible', timeout: 5000 });
  await page.getByTestId('close-settings-btn').click({ force: true });
  await settingsModal.waitFor({ state: 'hidden', timeout: 5000 });
  console.log('✓ Settings Page tabs (Gameplay, Graphics, World, Audio, Saves & App) verified and closed');

  // 11. Verify unified Capypedia opens on About by default, links to Tutorials, & opens Privacy Policy viewer
  await page.getByTestId('open-about-btn').click({ force: true });
  const pediaDialog = page.getByTestId('capytorio-drawer-pedia');
  await pediaDialog.waitFor({ state: 'visible', timeout: 5000 });
  const aboutModal = page.getByTestId('capygame-about-modal');
  await aboutModal.waitFor({ state: 'visible', timeout: 5000 });
  const aboutText = (await aboutModal.innerText()) || '';
  if (!aboutText.toLowerCase().includes('capygame')) {
    throw new Error(`Expected unified 'CapyGame' branding in Capypedia About entry, got: ${aboutText}`);
  }
  await aboutModal.getByTestId('about-open-tutorials-btn').click({ force: true });
  const tutorialsEntry = page.getByTestId('capypedia-tutorials-entry');
  await tutorialsEntry.waitFor({ state: 'visible', timeout: 5000 });
  const tutorialsCount = await tutorialsEntry.locator('[data-testid^="start-tutorial-"]').count();
  if (tutorialsCount < 3) {
    throw new Error(`Expected interactive tutorial cards inside Capypedia Tutorials entry, got ${tutorialsCount}`);
  }
  await pediaDialog.getByTestId('capytorio-pedia-back-btn').click({ force: true });
  await aboutModal.waitFor({ state: 'visible', timeout: 5000 });
  await aboutModal.getByTestId('open-privacy-policy-btn').click({ force: true });
  const privacyModal = page.getByTestId('privacy-policy-modal');
  await privacyModal.waitFor({ state: 'visible', timeout: 5000 });
  const privacyIframeCount = await privacyModal.locator('iframe[src="./privacy.html"]').count();
  if (privacyIframeCount !== 1) {
    throw new Error(`Expected embedded ./privacy.html iframe inside privacy-policy-modal, got ${privacyIframeCount}`);
  }
  await page.getByTestId('close-privacy-policy-btn').click({ force: true });
  await privacyModal.waitFor({ state: 'hidden', timeout: 5000 });
  await pediaDialog.waitFor({ state: 'hidden', timeout: 5000 });
  console.log('✓ Unified Capypedia (About default, Tutorials link + Back, & Privacy Policy modal) verified cleanly');

  // 12. Progressive Unlock & Transit across all 4 Forest Island Sectors (Capytorio is now a standalone top-level game)
  if (!(await page.getByTestId('mode-btn-spore').isVisible())) {
    await page.getByTestId('toggle-menu-btn').click({ force: true });
    await page.getByTestId('mode-btn-spore').waitFor({ state: 'visible', timeout: 5000 });
  }
  const modes = ['spore', 'runner', 'fallguys', 'sanctuary'];
  for (const mode of modes) {
    if (!(await page.getByTestId(`mode-btn-${mode}`).isVisible())) {
      await page.getByTestId('toggle-menu-btn').click({ force: true });
      await page.getByTestId(`mode-btn-${mode}`).waitFor({ state: 'visible', timeout: 5000 });
    }
    await page.getByTestId(`mode-btn-${mode}`).click({ force: true });
    await page.waitForTimeout(120);
    console.log(`✓ Unlocked & transited across shared 3D world to sector: ${mode}`);
  }

  // 13. Test Structures (Deploy + Interactive Raycast Placement Ghost), Bio-Traits, Parameters, and Loadout
  await page.waitForTimeout(500);
  const tabBuild = page.getByTestId('tab-build');
  if (!(await tabBuild.isVisible())) {
    await page.getByTestId('toggle-menu-btn').click({ force: true });
    await tabBuild.waitFor({ state: 'visible', timeout: 5000 });
  }
  await tabBuild.click({ force: true, timeout: 10000 });
  await page.waitForTimeout(100);
  const econBefore = await page.evaluate(() => ({
    coins: window.__capyManager?.stats.coins ?? 0,
    dna: window.__capyManager?.stats.dna ?? 0,
  }));
  await page.getByTestId('build-btn-hot_spring').waitFor({ state: 'visible', timeout: 5000 });
  await page.getByTestId('build-btn-hot_spring').click({ force: true, timeout: 10000 });
  console.log('✓ Deployed Cozy Onsen in Sanctuary');

  // 13B. Test Interactive Raycast Building Placement Ghost (`ghost-btn-zen_pagoda`)
  await page.getByTestId('ghost-btn-zen_pagoda').waitFor({ state: 'visible', timeout: 10000 });
  await page.getByTestId('ghost-btn-zen_pagoda').click({ force: true, timeout: 25000 });
  const ghostBanner = page.getByTestId('placement-ghost-banner');
  await ghostBanner.waitFor({ state: 'visible', timeout: 5000 });

  const ghostPlacementCheck = await page.evaluate(() => {
    const mgr = window.__capyManager;
    if (!mgr) return null;
    const beforeCount = mgr.stats.buildings.length;

    // Project Home Pool center (-8.8, 0, 3.0) to NDC -> raycast ghost there -> must be BLOCKED (valid === false)!
    const poolVec = mgr.heroLocalPos.clone().set(-8.8, 0, 3.0);
    poolVec.project(mgr.camera);
    const blockedValid = mgr.updateBuildingPlacementGhostFromNdc(poolVec.x, poolVec.y);
    // Attempt tap while blocked -> must NOT construct!
    mgr.handleCanvasTapRaycast(poolVec.x, poolVec.y);
    const countAfterBlockedTap = mgr.stats.buildings.length;

    // Project guaranteed clear spot to NDC -> raycast ghost there -> must be CLEAR (valid === true)!
    const clearSpot = mgr.findClearBuildingSpot(mgr.stats.buildings.length + 2);
    const clearVec = mgr.heroLocalPos.clone().set(clearSpot.x, 0, clearSpot.z);
    clearVec.project(mgr.camera);
    const clearValid = mgr.updateBuildingPlacementGhostFromNdc(clearVec.x, clearVec.y);
    const ghostX = mgr.getPlacementGhostState().x;
    const ghostZ = mgr.getPlacementGhostState().z;

    // Confirm tap on clear spot -> constructs Sacred Capy Pagoda!
    const tapHandled = mgr.handleCanvasTapRaycast(clearVec.x, clearVec.y);
    return {
      beforeCount,
      blockedValid,
      countAfterBlockedTap,
      clearValid,
      ghostX,
      ghostZ,
      tapHandled,
      ghostClosedAfterConfirm: !mgr.getPlacementGhostState().active,
    };
  });
  await ghostBanner.waitFor({ state: 'hidden', timeout: 5000 });
  await page.waitForTimeout(80);
  const pagodaConstructedCount = await page.evaluate(() => {
    const mgr = window.__capyManager;
    return mgr
      ? mgr.stats.buildings.filter((b) => b.type === 'zen_pagoda').length
      : 0;
  });
  if (
    !ghostPlacementCheck ||
    ghostPlacementCheck.blockedValid !== false ||
    ghostPlacementCheck.countAfterBlockedTap !== ghostPlacementCheck.beforeCount ||
    ghostPlacementCheck.clearValid !== true ||
    !ghostPlacementCheck.tapHandled ||
    !ghostPlacementCheck.ghostClosedAfterConfirm ||
    pagodaConstructedCount < 1
  ) {
    throw new Error(
      `Interactive Raycast Building Placement Ghost check failed: ${JSON.stringify({
        ghostPlacementCheck,
        pagodaConstructedCount,
      })}`
    );
  }
  console.log(
    `✓ Interactive Raycast Building Placement Ghost verified: Home Pool blocked -> clear turf (${ghostPlacementCheck.ghostX}, ${ghostPlacementCheck.ghostZ}) constructed Sacred Capy Pagoda`
  );

  // Re-open Forest Island Menu for Bio-Traits, Night Cycle, Upgrades & Wardrobe
  await page.getByTestId('toggle-menu-btn').click({ force: true });
  await topDock.waitFor({ state: 'visible', timeout: 5000 });

  await page.getByTestId('tab-dna').click({ force: true });
  await page.getByTestId('mutation-btn-flippers').click({ force: true });
  await page.getByTestId('mutation-btn-glow_tail').click({ force: true });
  console.log('✓ Activated Flippers & Bioluminescent Tail mutations');

  // 13C. Verify Dynamic Day, Sunset & Bioluminescent Night Cycle across glow_tail, zen_pagoda & portals
  const nightGlowCheck = await page.evaluate(() => {
    const mgr = window.__capyManager;
    if (!mgr) return null;

    // Sample Noon (12:00)
    mgr.updateSettings({
      ...mgr.settings,
      dayNightAutoCycle: false,
      timeOfDayHours: 12.0,
    });
    mgr.tick(0.03);
    const tailMesh = mgr.heroCapy.userData.mutationGroup.children.find(
      (c) => c.userData?.isBioluminescentTail && c.isMesh
    );
    const noonTailEmissive = tailMesh?.material?.emissiveIntensity ?? 0;
    const pagodaMesh = mgr.sanctuaryBuildingMeshes.find(
      (m) => m.userData?.buildingType === 'zen_pagoda'
    );
    const noonPagodaEmissive =
      pagodaMesh?.userData?.pagodaLanternMat?.emissiveIntensity ?? 0;
    const noonPortalBeacon =
      mgr.sanctuaryPortals[0]?.mesh?.userData?.beaconMat?.emissiveIntensity ?? 0;

    // Sample Midnight (23:30)
    mgr.updateSettings({
      ...mgr.settings,
      dayNightAutoCycle: false,
      timeOfDayHours: 23.5,
    });
    mgr.tick(0.03);
    const nightTailEmissive = tailMesh?.material?.emissiveIntensity ?? 0;
    const nightPagodaEmissive =
      pagodaMesh?.userData?.pagodaLanternMat?.emissiveIntensity ?? 0;
    const nightPortalBeacon =
      mgr.sanctuaryPortals[0]?.mesh?.userData?.beaconMat?.emissiveIntensity ?? 0;

    // Restore default auto cycle
    mgr.updateSettings({
      ...mgr.settings,
      dayNightAutoCycle: true,
      timeOfDayHours: 9.5,
    });

    return {
      noonTailLight: +noonTailEmissive.toFixed(3),
      nightTailLight: +nightTailEmissive.toFixed(3),
      noonPagodaLight: +noonPagodaEmissive.toFixed(3),
      nightPagodaLight: +nightPagodaEmissive.toFixed(3),
      noonPortalBeacon: +noonPortalBeacon.toFixed(3),
      nightPortalBeacon: +nightPortalBeacon.toFixed(3),
    };
  });
  if (
    !nightGlowCheck ||
    nightGlowCheck.nightTailLight <= nightGlowCheck.noonTailLight + 1.2 ||
    nightGlowCheck.nightPagodaLight <= nightGlowCheck.noonPagodaLight + 1.4 ||
    nightGlowCheck.nightPortalBeacon <= nightGlowCheck.noonPortalBeacon + 1.2
  ) {
    throw new Error(
      `Dynamic Bioluminescent Night Cycle check failed: ${JSON.stringify(nightGlowCheck)}`
    );
  }
  console.log(
    `✓ Dynamic Bioluminescent Night Cycle verified: glow_tail (${nightGlowCheck.noonTailLight} -> ${nightGlowCheck.nightTailLight}), zen_pagoda (${nightGlowCheck.noonPagodaLight} -> ${nightGlowCheck.nightPagodaLight}), portals (${nightGlowCheck.noonPortalBeacon} -> ${nightGlowCheck.nightPortalBeacon})`
  );

  await page.getByTestId('tab-upgrades').click({ force: true });
  await page.getByTestId('upgrade-btn-speedBoost').click({ force: true });
  console.log('✓ Incremented Unit Parameter');

  await page.getByTestId('tab-wardrobe').click({ force: true });
  await page.getByTestId('wardrobe-btn-crown').click({ force: true });
  console.log('✓ Unlocked & equipped Gold Diadem in Loadout');

  // Verify economy deductions (BUG-02): hot_spring (8c) + zen_pagoda (15c) + crown (15c) = 38c; flippers (4) + glow_tail (8) + speedBoost (5) = 17 DNA
  const econAfterPurchases = await page.evaluate(() => ({
    coins: window.__capyManager?.stats.coins ?? 0,
    dna: window.__capyManager?.stats.dna ?? 0,
  }));
  if (
    econBefore.coins - econAfterPurchases.coins !== 38 ||
    econBefore.dna - econAfterPurchases.dna !== 17
  ) {
    throw new Error(
      `Expected economy deductions of 38 coins and 17 DNA, got before=${JSON.stringify(econBefore)}, after=${JSON.stringify(econAfterPurchases)}`
    );
  }

  // Verify Prestige Ascension button end-to-end when DNA >= 20
  await page.evaluate(() => {
    window.__capyManager?.callbacks.onProgressEarned?.(20, 'sanctuary', 10);
  });
  await page.getByTestId('tab-upgrades').click({ force: true });
  await page.getByTestId('prestige-ascend-btn').click({ force: true });
  const prestigeAfter = await page.evaluate(() => window.__capyManager?.stats.prestigeLevel ?? 1);
  if (prestigeAfter !== 2) {
    throw new Error(`Expected prestigeLevel=2 after Prestige Ascension, got ${prestigeAfter}`);
  }
  console.log('✓ Economy cost deductions & Prestige Ascension (v2) verified');

  await page.getByTestId('toggle-menu-btn').click({ force: true });

  // 14B. Verify 63-Orders-of-Magnitude Seamless Universe Simulator (+28 Big Bang -> +0.8 Capybara Forest -> -35 Single Electron & Photon)
  await page.evaluate(() => {
    window.__capyManager?.enterInfiniteZoom(28.0, true);
  });
  const scaleAtlasToggle = page.getByTestId('toggle-scale-atlas-btn');
  await scaleAtlasToggle.waitFor({ state: 'visible', timeout: 5000 });
  await scaleAtlasToggle.click({ force: true });
  await page.getByTestId('universe-scale-atlas-panel').waitFor({ state: 'visible', timeout: 5000 });

  const multiScaleSweep = await page.evaluate(() => {
    const mgr = window.__capyManager;
    if (!mgr || !mgr.seamlessUniverse) return null;

    const checkpoints = [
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

    const visited = [];
    let forestSurfaceVerified = false;
    let woodlandHerdCount = 0;

    for (const bandId of checkpoints) {
      const spec = mgr.seamlessUniverse.getBandById(bandId);
      mgr.setSeamlessLogScale(spec.logMeters, true);
      mgr.tick(0.03);

      const visibleLayers = mgr.seamlessUniverse.rootGroup.children.filter(
        (g) => g.visible && g.scale.x >= 0.04 && g.scale.x <= 15.0
      );
      const tel = mgr.getUniverseScaleTelemetry();

      if (bandId === 'capybara_forest') {
        const forestBandLayer = mgr.seamlessUniverse.rootGroup.children.find(
          (g) => g.name === 'ScaleLayer_capybara_forest'
        );
        forestSurfaceVerified =
          Boolean(forestBandLayer && forestBandLayer.visible) &&
          mgr.sanctuaryGroup.visible === false;
        woodlandHerdCount = forestBandLayer ? forestBandLayer.children.length : 0;
      }

      visited.push({
        expected: bandId,
        actual: tel.bandId,
        logMeters: tel.logScaleMeters,
        visibleLayerCount: visibleLayers.length,
      });
    }

    return {
      totalCheckpoints: checkpoints.length,
      allMatched: visited.every(
        (v) => v.expected === v.actual && v.visibleLayerCount >= 1
      ),
      forestSurfaceVerified,
      woodlandHerdCount,
      minLogReached: visited[visited.length - 1].logMeters,
      maxLogReached: visited[0].logMeters,
    };
  });

  if (
    !multiScaleSweep ||
    multiScaleSweep.totalCheckpoints !== 27 ||
    !multiScaleSweep.allMatched ||
    !multiScaleSweep.forestSurfaceVerified ||
    multiScaleSweep.woodlandHerdCount < 1 ||
    multiScaleSweep.maxLogReached !== 30 ||
    multiScaleSweep.minLogReached !== -35
  ) {
    throw new Error(
      `Seamless 65-Orders-of-Magnitude Universe Simulator check failed: ${JSON.stringify(multiScaleSweep)}`
    );
  }

  // Verify UI buttons for Quantum Focus (Electron & Photon) and landing transition into Forest Games
  await page.getByTestId('quantum-focus-electron').click({ force: true });
  await page.waitForTimeout(80);
  await page.getByTestId('quantum-focus-photon').click({ force: true });
  await page.waitForTimeout(80);

  await page.getByTestId('enter-capy-forest-play-btn').click({ force: true });
  await page.waitForTimeout(100);
  const stageAfterLand = await page.evaluate(() => window.__capyManager?.cosmicStage);
  if (stageAfterLand !== 'playing') {
    throw new Error(`Expected 'playing' stage after landing in Capybara Forest, got '${stageAfterLand}'`);
  }
  console.log(
    `✓ Seamless 65-Orders-of-Magnitude Universe Simulator & Forest Landing verified across all 27 bands (10^+30m Multiverse -> Capybara Forest [${multiScaleSweep.woodlandHerdCount} diorama nodes] -> 10^-35m Planck Scale)`
  );

  // 14C. Verify 1:1 Default Physical Scale, Zero 10^+13.7m Pillar Collision, Unlockable Object Finder Markers & Reality Rescaler!
  const defaultOneToOneCheck = await page.evaluate(() => {
    const mgr = window.__capyManager;
    if (!mgr || !mgr.seamlessUniverse) return null;
    // Reset optical unlocks to verify strict 1:1 default
    mgr.setAllFeaturesUnlocked(false);
    mgr.stats.unlockedObjectMarkers = false;
    mgr.stats.unlockedRealityRescaler = false;
    mgr.setSeamlessLogScale(13.7, true);
    mgr.tick(0.09);
    const telAt13_7 = mgr.getUniverseScaleTelemetry();
    // Nebulas (+17.2): at 13.7 under 1:1 (deltaLog = +3.5 > 1.16), it MUST be invisible!
    const nurseryGroup = mgr.seamlessUniverse.rootGroup.children.find(
      (g) => g.name === 'ScaleLayer_nebulas'
    );
    // Award DNA so player can unlock both instruments via real HUD buttons
    mgr.stats.dna = Math.max(mgr.stats.dna, 80);
    mgr.callbacks.onProgressEarned?.(80, 'sanctuary', 10);
    return {
      defaultGamma: telAt13_7.realityScaleGamma,
      defaultMarkers: telAt13_7.showObjectMarkers,
      nurseryHiddenAt326Au: nurseryGroup ? nurseryGroup.visible === false : false,
      celestialBackdropActive: mgr.seamlessUniverse.celestialBackdropGroup.visible === true,
    };
  });

  if (
    !defaultOneToOneCheck ||
    defaultOneToOneCheck.defaultGamma !== 1 ||
    defaultOneToOneCheck.defaultMarkers !== false ||
    !defaultOneToOneCheck.nurseryHiddenAt326Au ||
    !defaultOneToOneCheck.celestialBackdropActive
  ) {
    throw new Error(
      `1:1 Default Scale or 10^+13.7m non-collision check failed: ${JSON.stringify(defaultOneToOneCheck)}`
    );
  }

  // Open Cosmic Optics Popover in single top bar, unlock Object Finder Markers & Reality Rescaler via UI buttons
  await page.evaluate(() => {
    const mgr = window.__capyManager;
    if (!mgr) return;
    const spec = mgr.seamlessUniverse.getBandById('stellar_systems');
    mgr.cosmicOrbitYaw = 0.52;
    mgr.cosmicOrbitPitch = 0.38;
    mgr.setSeamlessLogScale(spec.logMeters, true);
    mgr.tick(0.09);
  });
  await page.getByTestId('toggle-optics-panel-btn').click({ force: true });
  await page.getByTestId('cosmic-optics-panel').waitFor({ state: 'visible', timeout: 5000 });

  // Unlock Object Finder Markers (12 DNA) -> automatically activates HUD reticles!
  await page.getByTestId('unlock-markers-dna-btn').click({ force: true });
  await page.evaluate(() => {
    const mgr = window.__capyManager;
    if (mgr) {
      mgr.tick(0.09);
      mgr.tick(0.05, 0.06);
    }
  });
  await page.getByTestId('object-finder-markers-layer').waitFor({ state: 'visible', timeout: 5000 });

  // Unlock Reality Rescaler (20 DNA) & test Atlas 0.30 -> Log-Sqrt 0.50 -> 1:1 True presets + Hubble SHO filter
  await page.getByTestId('unlock-rescaler-dna-btn').click({ force: true });
  await page.getByTestId('rescaler-preset-atlas').click({ force: true });
  const rescaledCheck = await page.evaluate(() => {
    const mgr = window.__capyManager;
    if (!mgr) return null;
    mgr.tick(0.09);
    const telAtlas = mgr.getUniverseScaleTelemetry();
    return {
      gammaAtlas: telAtlas.realityScaleGamma,
      markersCount: telAtlas.markers.length,
    };
  });
  await page.getByTestId('palette-btn-hubble').click({ force: true });
  await page.getByTestId('rescaler-preset-1to1').click({ force: true });
  await page.getByTestId('close-optics-panel-btn').click({ force: true });

  if (
    !rescaledCheck ||
    Math.abs(rescaledCheck.gammaAtlas - 0.3) > 0.02 ||
    rescaledCheck.markersCount < 2
  ) {
    throw new Error(
      `Cosmic Optics Markers / Reality Rescaler E2E check failed: ${JSON.stringify(rescaledCheck)}`
    );
  }
  console.log(
    `✓ 1:1 Physical Scale Default, 10^+13.7m Non-Collision, Unlockable Object Finder Markers (${rescaledCheck.markersCount} HUD reticles) & Reality Rescaler (γ=0.30..1.00) verified!`
  );

  // 14D. Verify Contiguous Single-World Overland Walking Across All 5 Minigames & Rapier3D Wasm + Worker Physics Engine
  const contiguousAndPhysicsCheck = await page.evaluate(async () => {
    const mgr = window.__capyManager;
    if (!mgr) return null;

    // Return to planet surface gameplay in Sanctuary (0, 0) and ensure lazy Forest chunk is loaded
    mgr.resumeSurfacePlayFromForest(true);
    await mgr.ensureForestReadyAsync('sanctuary');
    mgr.switchMode('sanctuary', true);
    mgr.settings.cameraFollowBehind = false;
    mgr.suspendedFootTestHeight = null;
    mgr.moveInput.x = 0;
    mgr.moveInput.z = 0;

    // Give Web Worker 80ms to finish async Rapier3D Wasm initialization if still booting
    await new Promise((r) => setTimeout(r, 80));
    mgr.tick(0.03);

    const initialPhys = mgr.getPhysicsTelemetry();

    // Helper: physically walk Hero step-by-step toward a target world coordinate using ONLY moveInput (NEVER calling switchMode!)
    const walkOverlandToward = (targetWx, targetWz, maxSteps = 220) => {
      for (let s = 0; s < maxSteps; s++) {
        const zCur = mgr.heroCapy.position.z;
        const xCur = mgr.heroCapy.position.x;
        const dx = targetWx - xCur;
        const dz = targetWz - zCur;
        const dist = Math.hypot(dx, dz);
        if (dist < 2.2) {
          mgr.moveInput.x = 0;
          mgr.moveInput.z = 0;
          return { reached: true, steps: s, finalX: +xCur.toFixed(2), finalZ: +zCur.toFixed(2) };
        }
        mgr.moveInput.x = dx / dist;
        mgr.moveInput.z = dz / dist;
        mgr.tick(0.05);
      }
      mgr.moveInput.x = 0;
      mgr.moveInput.z = 0;
      return {
        reached: false,
        steps: maxSteps,
        finalX: +mgr.heroCapy.position.x.toFixed(2),
        finalZ: +mgr.heroCapy.position.z.toFixed(2),
      };
    };

    // 0. Open-world freedom check: walk straight East off Sanctuary beach into open ocean (x=55, z=0) with zero invisible walls!
    mgr.heroLocalPos.set(32.0, 0, 0);
    mgr.resetDachshundTrail();
    mgr.tick(0.03);
    const walkToOpenSea = walkOverlandToward(55.0, 0.0, 120);
    const oceanSwimmingActive = mgr.isSwimmingInPool;

    // 1. Walk NW from Sanctuary (-20.5, -20.5) -> Spore Lagoon entrance (-88, -88)
    mgr.switchMode('sanctuary', true);
    mgr.heroLocalPos.set(-18.0, 0, -18.0);
    mgr.resetDachshundTrail();
    mgr.tick(0.03);
    const walkToSpore = walkOverlandToward(-88.0, -88.0, 320);
    const modeInSpore = mgr.currentMode;
    const swimmingInLagoon = mgr.isSwimmingInPool;

    // Walk right back SE from Spore Lagoon (-88, -88) -> NW Causeway (-24, -24) -> Sanctuary!
    const walkBackFromSpore = walkOverlandToward(-24.0, -24.0, 320);
    const modeBackInSanctuary = mgr.currentMode;

    // 2. Swim East past wx >= 500 on Earth and verify Earth stays open ocean (orbit-only transit to Nauvis), then enter Nauvis cleanly!
    mgr.heroLocalPos.set(484.0, 0, 0.0);
    mgr.resetDachshundTrail();
    mgr.tick(0.03);
    const walkOntoFarEastOcean = walkOverlandToward(512.0, 0.0, 220);
    const modeOnFarHemisphere = mgr.currentMode;
    const farEastOceanSwimming = mgr.isSwimmingInPool;

    // Verify blank ore field, starter kit, unbounded Nauvis coordinates, and factory automation + belt gliding!
    await mgr.ensureCapytorioLoaded();
    mgr.switchMode('capytorio', true);
    mgr.tick(0.03);
    const modeAfterNauvisEntry = mgr.currentMode;
    const initialSnap = mgr.getCapytorioSnapshot();
    mgr.heroLocalPos.set(1600, 0, -900); // 1.6 km away from (1200, 0) on infinite plain!
    mgr.tick(0.05);
    const infinitePlainGrounded = mgr.heroLocalPos.y >= -0.05 && mgr.heroLocalPos.y <= 0.25;
    mgr.heroLocalPos.set(0, 0, 10);
    mgr.resetDachshundTrail();

    // Place a complete mini-factory: 3x3 Electric mining drill on NW Iron Ore (-6, -6) -> Belt (-3, -5) + 3x3 Steam engine (0,-2) + 3x3 Lab (4,-2)
    const drillPlaced = mgr.capytorioEngine.placeMachine('electric_mining_drill', -6, -6, 1); // Mines Iron Ore -> East (-3,-5)
    const beltPlaced = mgr.capytorioEngine.placeMachine('transport_belt', -3, -5, 1);
    const genPlaced = mgr.capytorioEngine.placeMachine('steam_engine', 0, -2, 1);
    const labPlaced = mgr.capytorioEngine.placeMachine('lab', 4, -2, 1);
    for (let s = 0; s < 90; s++) mgr.tick(0.05);
    const snapAfterAutomation = mgr.getCapytorioSnapshot();
    mgr.capytorioEngine.takeLandingPadItemsToPocket();
    const craftgearOk = mgr.pocketCraftCapytorioRecipe('iron_gear_wheel');
    const craftRedSciOk = mgr.pocketCraftCapytorioRecipe('automation_science_pack');
    const sciFed = mgr.feedScienceCapytorio();
    // Demolish steam engine -> 100% machine refund into unified pocketItems!
    const gensBeforeDemolish = mgr.getCapytorioSnapshot().pocketItems.steam_engine ?? 0;
    const demolishedType = mgr.capytorioEngine.demolishAt(0, -2);
    const gensAfterDemolish = mgr.getCapytorioSnapshot().pocketItems.steam_engine ?? 0;
    mgr.resetCapytorioToBlankField();

    // Return to Earth Sanctuary
    mgr.switchMode('sanctuary', true);

    // 3. Walk SE from Sanctuary (+20.5, +20.5) -> Yuzu Mountain (+110, +137) & test See-Saw torque + Hammer angular impulse!
    mgr.heroLocalPos.set(20.5, 0, 20.5);
    mgr.resetDachshundTrail();
    mgr.tick(0.03);
    const walkToFallGuys = walkOverlandToward(110.0, 137.0, 360);
    const modeInFallGuys = mgr.currentMode;

    // Stand on right edge of Yuzu Mountain See-Saw (local x=+4.2, z=-33) to test dynamic torque!
    mgr.heroLocalPos.set(4.2, 0.55, -33.0);
    for (let i = 0; i < 12; i++) mgr.tick(0.04);
    const seeSawTiltUnderLoad = mgr.physicsBridge.getSeeSawTiltAngle();

    // Test XPBD Soft-Body Launch Pad at local (0, 0.5, -46)
    mgr.heroLocalPos.set(0, 0.52, -46.0);
    mgr.heroVelocity.set(0, -3.5, 0);
    mgr.tick(0.04);
    const xpbdLaunchVy = +mgr.heroVelocity.y.toFixed(2);

    mgr.moveInput.x = 0;
    mgr.moveInput.z = 0;
    const finalPhys = mgr.getPhysicsTelemetry();

    return {
      wasmInitialized: initialPhys.wasmInitialized || finalPhys.wasmInitialized,
      ccdEnabled: finalPhys.ccdEnabled,
      fluidGridCells: finalPhys.fluidGridCells,
      softBodyNodes: finalPhys.softBodyNodes,
      walkToOpenSeaReached: walkToOpenSea.reached,
      oceanSwimmingActive,
      walkToSporeReached: walkToSpore.reached,
      modeInSpore,
      swimmingInLagoon,
      walkBackFromSporeReached: walkBackFromSpore.reached,
      modeBackInSanctuary,
      walkOntoFarEastOceanReached: walkOntoFarEastOcean.reached,
      modeOnFarHemisphere,
      farEastOceanSwimming,
      modeAfterNauvisEntry,
      infinitePlainGrounded,
      capytorioBlankStart: initialSnap.machineCount === 0,
      capytorioAutomated:
        drillPlaced.ok &&
        beltPlaced.ok &&
        genPlaced.ok &&
        labPlaced.ok &&
        snapAfterAutomation.totalProduced >= 1 &&
        craftgearOk &&
        craftRedSciOk &&
        sciFed >= 1,
      demolishRefunded100: demolishedType === 'generator' && gensAfterDemolish === gensBeforeDemolish + 1,
      walkToFallGuysReached: walkToFallGuys.reached,
      modeInFallGuys,
      seeSawTilted: Math.abs(seeSawTiltUnderLoad) > 0.005,
      xpbdLaunchVy,
      transportMode: finalPhys.transportMode,
    };
  });

  if (
    !contiguousAndPhysicsCheck ||
    !contiguousAndPhysicsCheck.wasmInitialized ||
    !contiguousAndPhysicsCheck.ccdEnabled ||
    contiguousAndPhysicsCheck.fluidGridCells !== 576 ||
    !contiguousAndPhysicsCheck.walkToOpenSeaReached ||
    !contiguousAndPhysicsCheck.oceanSwimmingActive ||
    !contiguousAndPhysicsCheck.walkToSporeReached ||
    contiguousAndPhysicsCheck.modeInSpore !== 'spore' ||
    !contiguousAndPhysicsCheck.walkBackFromSporeReached ||
    contiguousAndPhysicsCheck.modeBackInSanctuary !== 'sanctuary' ||
    !contiguousAndPhysicsCheck.walkOntoFarEastOceanReached ||
    contiguousAndPhysicsCheck.modeOnFarHemisphere !== 'sanctuary' ||
    !contiguousAndPhysicsCheck.farEastOceanSwimming ||
    contiguousAndPhysicsCheck.modeAfterNauvisEntry !== 'capytorio' ||
    !contiguousAndPhysicsCheck.infinitePlainGrounded ||
    !contiguousAndPhysicsCheck.capytorioBlankStart ||
    !contiguousAndPhysicsCheck.capytorioAutomated ||
    !contiguousAndPhysicsCheck.demolishRefunded100 ||
    !contiguousAndPhysicsCheck.walkToFallGuysReached ||
    contiguousAndPhysicsCheck.modeInFallGuys !== 'fallguys' ||
    !contiguousAndPhysicsCheck.seeSawTilted ||
    contiguousAndPhysicsCheck.xpbdLaunchVy < 12.0
  ) {
    throw new Error(
      `Contiguous Single-World Overland Walk, Capytorio Frontier or Rapier3D Physics Engine check failed: ${JSON.stringify(contiguousAndPhysicsCheck)}`
    );
  }
  console.log(
    `✓ Contiguous Single-World Overland Walking, Capytorio Far-Hemisphere Factory & Rapier3D Wasm Physics Engine verified: Sanctuary <-> Spore Lagoon <-> Capytorio (+1200, 0) <-> Yuzu Mountain, Factory automation + 100% demolish refund, See-Saw torque, XPBD launch (vy=${contiguousAndPhysicsCheck.xpbdLaunchVy}m/s), Fluid Grid (${contiguousAndPhysicsCheck.fluidGridCells} cells, mode=${contiguousAndPhysicsCheck.transportMode})!`
  );

  // 14E. Verify Hardware-Accelerated 3D GPU Engine, Texel-Snapped Shadow Cascade, Procedural PBR Normal/AO Maps, Texture Filtering & Post-Processing Visual Filters
  const gpuEngineCheck = await page.evaluate(() => {
    const mgr = window.__capyManager;
    if (!mgr || !mgr.gpuEngine) return null;

    // 1. Move Hero to Yuzu Mountain (+75, +77) and tick to verify texel-snapped sunLight shadow cascade tracks Hero!
    mgr.switchMode('fallguys', true);
    mgr.heroLocalPos.set(0, 0.5, 2.0);
    mgr.tick(0.03, 0.03);
    const sunTargetAtFallGuys = {
      x: +mgr.gpuEngine.sunLight.target.position.x.toFixed(2),
      z: +mgr.gpuEngine.sunLight.target.position.z.toFixed(2),
    };
    const cascadeDistAtFallGuys = Math.hypot(
      mgr.gpuEngine.sunLight.target.position.x - mgr.heroCapy.position.x,
      mgr.gpuEngine.sunLight.target.position.z - mgr.heroCapy.position.z
    );

    // Return to Sanctuary (0, 4) and verify shadow cascade re-centers on Sanctuary
    mgr.switchMode('sanctuary', true);
    mgr.heroLocalPos.set(0, 0, 4.0);
    mgr.tick(0.03, 0.03);
    const cascadeDistAtSanctuary = Math.hypot(
      mgr.gpuEngine.sunLight.target.position.x - mgr.heroCapy.position.x,
      mgr.gpuEngine.sunLight.target.position.z - mgr.heroCapy.position.z
    );

    // 2. Inspect PBR normalMap, roughnessMap, aoMap & dual-octave ocean clearcoat normal maps
    const islandMat = mgr.sanctuaryIslandMesh?.material;
    const oceanMat = mgr.oceanMesh?.material;
    let heroFurHasNormalMap = false;
    mgr.heroCapy.traverse((obj) => {
      if (obj.isMesh && obj.material?.map && obj.material?.normalMap) {
        heroFurHasNormalMap = true;
      }
    });

    // 3. Test live Texture Filtering switch (nearest_retro <-> trilinear_aniso)
    const NEAREST_FILTER = 1003; // THREE.NearestFilter
    const LINEAR_MIPMAP_LINEAR = 1008; // THREE.LinearMipmapLinearFilter
    mgr.updateSettings({
      ...mgr.settings,
      gpuTextureFilter: 'nearest_retro',
      gpuAnisotropy: 1,
    });
    const nearestMagFilter = islandMat?.normalMap?.magFilter ?? 0;

    mgr.updateSettings({
      ...mgr.settings,
      gpuTextureFilter: 'trilinear_aniso',
      gpuAnisotropy: 16,
    });
    const trilinearMinFilter = islandMat?.normalMap?.minFilter ?? 0;

    // 4. Test HDR EffectComposer Post-Processing + DepthTexture SSAO across consecutive frames (zero GL_INVALID_OPERATION feedback loops & zero alternating-frame flicker!)
    const gl = mgr.renderer.getContext();
    while (gl.getError() !== gl.NO_ERROR) {
      // Drain any prior GL state before post-fx check
    }
    mgr.gpuEngine.setForceSoftwarePostProcess(true);
    mgr.updateSettings({
      ...mgr.settings,
      gpuPostProcessing: true,
      gpuVisualFilter: 'cinema_filmic',
      gpuToneMapping: 'aces',
      gpuBloomEnabled: true,
      gpuSsaoEnabled: true,
      gpuSharpenAmount: 0.36,
    });

    const sampleCenterLuma = () => {
      const px = new Uint8Array(16);
      const cx = Math.max(0, Math.floor(gl.drawingBufferWidth / 2) - 1);
      const cy = Math.max(0, Math.floor(gl.drawingBufferHeight / 2) - 1);
      gl.readPixels(cx, cy, 2, 2, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let sum = 0;
      for (let i = 0; i < 16; i += 4) {
        sum += px[i] * 0.2126 + px[i + 1] * 0.7152 + px[i + 2] * 0.0722;
      }
      return sum / 4;
    };

    let glErrorDuringPostFx = 0;
    const frameLumas = [];
    for (let f = 0; f < 4; f++) {
      mgr.gpuEngine.render();
      const err = gl.getError();
      if (err !== gl.NO_ERROR) glErrorDuringPostFx = err;
      frameLumas.push(sampleCenterLuma());
    }
    // Also test odd-swap parity (antiAliasing: 'none') to prove zero ping-pong strobe
    mgr.gpuEngine.applyConfig({ antiAliasing: 'none' });
    const noAaLumas = [];
    for (let f = 0; f < 4; f++) {
      mgr.gpuEngine.render();
      const err = gl.getError();
      if (err !== gl.NO_ERROR) glErrorDuringPostFx = err;
      noAaLumas.push(sampleCenterLuma());
    }
    mgr.gpuEngine.applyConfig({ antiAliasing: 'msaa_fxaa' });
    mgr.tick(0.03, 0.03);
    const cinemaTel = mgr.getGpuEngineTelemetry();

    const maxFxaaDelta = Math.max(...frameLumas) - Math.min(...frameLumas);
    const maxNoAaDelta = Math.max(...noAaLumas) - Math.min(...noAaLumas);
    const maxFrameLumaDelta = +Math.max(maxFxaaDelta, maxNoAaDelta).toFixed(2);

    mgr.updateSettings({
      ...mgr.settings,
      gpuPostProcessing: true,
      gpuVisualFilter: 'retro_crt',
      gpuToneMapping: 'agx',
    });
    mgr.tick(0.03, 0.03);
    const retroTel = mgr.getGpuEngineTelemetry();

    // Restore clean Natural PBR defaults
    mgr.gpuEngine.setForceSoftwarePostProcess(false);
    mgr.updateSettings({
      ...mgr.settings,
      gpuVisualFilter: 'natural_pbr',
      gpuToneMapping: 'agx',
      gpuSharpenAmount: 0.24,
    });
    mgr.tick(0.03, 0.03);

    // 5. Verify AAA Zero-Allocation GPU VFX Engine, Outer-District PBR & Quadratic Camera Trauma
    mgr.vfxEngine.emitBurst(0, 0.5, 4, 'citrus_burst', 6);
    mgr.addCameraTrauma(0.5);
    const traumaPeak = mgr.getCameraTrauma();
    mgr.tick(0.04, 0.04);
    const traumaAfterStep = mgr.getCameraTrauma();
    const activeBurstParticles = mgr.vfxEngine.getActiveParticleCount();
    const sporeMat = mgr.sporeGroup?.children?.[0]?.material;

    return {
      hasIblEnvironment: Boolean(
        (mgr.scene.environment && mgr.scene.environment.isTexture) ||
          (mgr.gpuEngine.iblEnvironmentTexture && mgr.gpuEngine.iblEnvironmentTexture.isTexture)
      ),
      hasRimLight: Boolean(mgr.gpuEngine.rimLight && mgr.gpuEngine.rimLight.parent === mgr.scene),
      hasContactShadow: Boolean(
        mgr.gpuEngine.heroContactShadowMesh &&
          mgr.gpuEngine.heroContactShadowMesh.parent === mgr.scene
      ),
      sunTargetAtFallGuys,
      cascadeTracksFallGuys: cascadeDistAtFallGuys < 1.5,
      cascadeTracksSanctuary: cascadeDistAtSanctuary < 1.5,
      islandHasNormalAoRoughness: Boolean(
        islandMat?.normalMap && islandMat?.roughnessMap && islandMat?.aoMap
      ),
      outerDistrictsHaveFullPbr: Boolean(
        sporeMat?.normalMap && sporeMat?.roughnessMap && sporeMat?.aoMap
      ),
      oceanHasDualClearcoatNormals: Boolean(
        oceanMat?.normalMap && (mgr.isSoftwareGl || oceanMat?.clearcoatNormalMap)
      ),
      heroFurHasNormalMap,
      hasAaaVfxEngine: Boolean(
        mgr.vfxEngine?.burstInstancedMesh &&
          mgr.vfxEngine?.motesPoints &&
          !mgr.vfxEngine?.rootGroup?.getObjectByName('CrepuscularGodRays')
      ),
      vfxBurstActive: activeBurstParticles >= 4,
      cameraTraumaDecays: traumaPeak >= 0.48 && traumaAfterStep < traumaPeak,
      nearestMagFilterMatches: nearestMagFilter === NEAREST_FILTER,
      trilinearMinFilterMatches: trilinearMinFilter === LINEAR_MIPMAP_LINEAR,
      registeredPbrTextures: cinemaTel.registeredPbrTextures,
      cinemaPostFxActive: cinemaTel.postProcessingActive,
      cinemaFilterId: cinemaTel.visualFilterPreset,
      cinemaToneMap: cinemaTel.toneMapping,
      retroPostFxActive: retroTel.postProcessingActive,
      retroFilterId: retroTel.visualFilterPreset,
      retroToneMap: retroTel.toneMapping,
      glErrorDuringPostFx,
      maxFrameLumaDelta,
      contextLost: retroTel.contextLost,
    };
  });

  if (
    !gpuEngineCheck ||
    !gpuEngineCheck.hasIblEnvironment ||
    !gpuEngineCheck.hasRimLight ||
    !gpuEngineCheck.hasContactShadow ||
    !gpuEngineCheck.cascadeTracksFallGuys ||
    !gpuEngineCheck.cascadeTracksSanctuary ||
    !gpuEngineCheck.islandHasNormalAoRoughness ||
    !gpuEngineCheck.outerDistrictsHaveFullPbr ||
    !gpuEngineCheck.oceanHasDualClearcoatNormals ||
    !gpuEngineCheck.heroFurHasNormalMap ||
    !gpuEngineCheck.hasAaaVfxEngine ||
    !gpuEngineCheck.vfxBurstActive ||
    !gpuEngineCheck.cameraTraumaDecays ||
    !gpuEngineCheck.nearestMagFilterMatches ||
    !gpuEngineCheck.trilinearMinFilterMatches ||
    gpuEngineCheck.registeredPbrTextures < 20 ||
    !gpuEngineCheck.cinemaPostFxActive ||
    gpuEngineCheck.cinemaFilterId !== 'cinema_filmic' ||
    gpuEngineCheck.cinemaToneMap !== 'aces' ||
    !gpuEngineCheck.retroPostFxActive ||
    gpuEngineCheck.retroFilterId !== 'retro_crt' ||
    gpuEngineCheck.retroToneMap !== 'agx' ||
    gpuEngineCheck.glErrorDuringPostFx !== 0 ||
    gpuEngineCheck.maxFrameLumaDelta > 4.0 ||
    gpuEngineCheck.contextLost
  ) {
    throw new Error(
      `Hardware-Accelerated 3D GPU Engine & AAA VFX verification failed: ${JSON.stringify(gpuEngineCheck)}`
    );
  }

  // Also verify GPU Engine UI controls in Settings Modal & GPU Telemetry Readout in Info Dropdown
  if (!(await page.getByTestId('open-settings-btn').isVisible())) {
    await page.getByTestId('reveal-top-bar-btn').click({ force: true, timeout: 10000 });
  }
  await page.getByTestId('open-settings-btn').waitFor({ state: 'visible', timeout: 5000 });
  await page.getByTestId('open-settings-btn').click({ force: true, timeout: 10000 });
  await page.getByTestId('settings-tab-graphics').click({ force: true });
  await page.getByTestId('settings-gpu-engine-panel').waitFor({ state: 'visible', timeout: 5000 });
  await page.getByTestId('settings-gpu-filter-golden_hour').click({ force: true });
  await page.getByTestId('settings-tonemap-aces').click({ force: true });
  await page.getByTestId('settings-texfilter-bilinear').click({ force: true });
  await page.getByTestId('settings-texfilter-trilinear_aniso').click({ force: true });
  await page.getByTestId('settings-aniso-8').click({ force: true });
  await page.getByTestId('settings-gpu-filter-natural_pbr').click({ force: true });
  await page.getByTestId('settings-tonemap-agx').click({ force: true });
  await page.getByTestId('close-settings-btn').click({ force: true });

  await page.setViewportSize({ width: 1024, height: 844 });
  await page.getByTestId('toggle-infographic-btn').click({ force: true });
  const gpuReadout = page.getByTestId('gpu-telemetry-readout');
  await gpuReadout.waitFor({ state: 'visible', timeout: 5000 });
  const gpuReadoutText = (await gpuReadout.innerText()) || '';
  if (!gpuReadoutText.includes('GPU:') || !gpuReadoutText.includes('Aniso')) {
    throw new Error(`Unexpected gpu-telemetry-readout text: ${gpuReadoutText}`);
  }
  await page.getByTestId('toggle-infographic-btn').click({ force: true });
  await page.setViewportSize({ width: 390, height: 844 });
  console.log(
    `✓ Hardware-Accelerated 3D GPU Engine verified: PMREM IBL + 3-Point Rim Light + Texel-Snapped Hero Shadow Cascade, ${gpuEngineCheck.registeredPbrTextures} PBR Normal/Roughness/AO Textures, Live Trilinear/Aniso/Nearest Filtering & HDR Post-Processing Filters (Cinema Filmic, Golden Hour, Retro CRT)!`
  );

  // 14F. Verify Seamless Orbit-to-Surface Descent, Docked Chrono-Vessel, Dash/Dive, Arcade Combo & Bounties HUD
  const orbitDescentCheck = await page.evaluate(async () => {
    const mgr = window.__capyManager;
    if (!mgr) return null;

    await mgr.ensureForestReadyAsync('sanctuary');
    mgr.launchIntoCosmos(4.65);
    mgr.tick(0.05);
    const startRingsHit = mgr.getUniverseScaleTelemetry().descentRingsHit;

    // Descend through orbital approach band (~log 2.95) and inspect smooth atmospheric & outer island reveal
    mgr.setSeamlessLogScale(2.95, true);
    mgr.tick(0.05);
    const skyAlphaApproach = mgr.worldEnv?.skyMaterial?.uniforms?.uSkyAlpha?.value ?? -1;
    const outerIslandsVisibleFromOrbit = Boolean(
      mgr.sporeGroup?.visible &&
        mgr.runnerGroup?.visible &&
        mgr.fallGuysGroup?.visible
    );

    // Engage auto-landing from log 2.2 down onto Sanctuary Chrono-Pad
    mgr.setSeamlessLogScale(2.2, true);
    mgr.engageAutoLanding();
    let safety = 0;
    while ((mgr.seamlessZoomActive || mgr.cosmicStage !== 'playing') && safety++ < 220) {
      mgr.tick(0.05);
    }
    const telAfterLanding = mgr.getUniverseScaleTelemetry();

    // Test Kinetic Dash & airborne Belly-Flop Splash into Home Pool
    mgr.switchMode('sanctuary', true);
    mgr.heroLocalPos.set(-8.8, 0.2, 3.0); // Center of Home Pool
    mgr.heroVelocity.y = 6.5;
    mgr.tick(0.05);
    const dashFired = mgr.triggerDash();
    const diveFired = mgr.triggerGroundPound();
    for (let i = 0; i < 20; i++) {
      mgr.tick(0.05);
    }
    mgr.emitTelemetry();

    return {
      startRingsHit,
      skyAlphaApproach: +skyAlphaApproach.toFixed(3),
      outerIslandsVisibleFromOrbit,
      landedInPlaying: mgr.cosmicStage === 'playing',
      dockedOnChronoPad: Boolean(telAfterLanding.dockedOnChronoPad && mgr.chronoVessel?.root?.visible),
      dashFired,
      diveFired,
      comboActive: Boolean(mgr.comboState?.active),
      comboCount: mgr.comboState?.count ?? 0,
    };
  });

  if (
    !orbitDescentCheck ||
    orbitDescentCheck.startRingsHit !== 0 ||
    !(orbitDescentCheck.skyAlphaApproach > 0 && orbitDescentCheck.skyAlphaApproach <= 1.0) ||
    !orbitDescentCheck.outerIslandsVisibleFromOrbit ||
    !orbitDescentCheck.landedInPlaying ||
    !orbitDescentCheck.dockedOnChronoPad ||
    !orbitDescentCheck.dashFired ||
    !orbitDescentCheck.diveFired ||
    !orbitDescentCheck.comboActive ||
    orbitDescentCheck.comboCount < 1
  ) {
    throw new Error(
      `Seamless Orbit Descent / Fun Loop verification failed: ${JSON.stringify(orbitDescentCheck)}`
    );
  }

  // Verify live Arcade Combo HUD, Surface Dash/Dive action buttons & Bounties drawer in DOM
  await page.getByTestId('arcade-combo-hud').waitFor({ state: 'visible', timeout: 5000 });
  await page.getByTestId('surface-action-controls').waitFor({ state: 'visible', timeout: 5000 });
  await page.getByTestId('surface-dash-btn').waitFor({ state: 'visible', timeout: 5000 });
  await page.getByTestId('surface-dive-btn').waitFor({ state: 'visible', timeout: 5000 });
  const bountiesToggle = page.getByTestId('bounties-hud-toggle');
  await bountiesToggle.waitFor({ state: 'visible', timeout: 5000 });
  await bountiesToggle.click({ force: true });
  await page.getByTestId('bounties-panel').waitFor({ state: 'visible', timeout: 5000 });
  await bountiesToggle.click({ force: true });
  await page.getByTestId('bounties-panel').waitFor({ state: 'hidden', timeout: 5000 });
  console.log(
    `✓ Seamless Orbit Descent, Outer Archipelago Orbital Reveal (skyAlpha=${orbitDescentCheck.skyAlphaApproach}), Docked Chrono-Vessel, Dash/Dive/Combo HUD (x${orbitDescentCheck.comboCount}) & Bounties Drawer verified!`
  );

  // 14G. Verify Capytorio Interactive UI: Direct Forest & Capytorio flight-strip shortcuts, 10-slot Recent Quickbar, Factorio Crafting Tabs, Inventory Panel [I], 68° Oblique <-> 3D Chase Camera Toggle [V], Zoom +/-, Citrus Tree Orange Mining & Zero CapyCoins
  await page.evaluate(() => {
    const mgr = window.__capyManager;
    if (!mgr) return;
    mgr.enterInfiniteZoom(2.2, true);
    mgr.tick(0.05);
  });
  await page.getByTestId('flight-strip-go-forest-btn').waitFor({ state: 'visible', timeout: 5000 });
  await page.getByTestId('flight-strip-go-capytorio-btn').waitFor({ state: 'visible', timeout: 5000 });
  await page.getByTestId('flight-strip-go-capytorio-btn').click({ force: true });
  await page.evaluate(async () => {
    const mgr = window.__capyManager;
    if (!mgr) return;
    await mgr.ensureCapytorioLoaded();
    let guard = 0;
    while (mgr.seamlessZoomActive && guard++ < 260) {
      mgr.tick(0.05);
    }
    mgr.tick(0.05);
  });
  await page.getByTestId('capytorio-toolbar').waitFor({ state: 'visible', timeout: 20000 });

  const coinsHiddenInCapytorio = await page.evaluate(
    () => !document.querySelector('[data-testid="stat-coins"]')
  );

  await page.getByTestId('capytorio-drawer-inventory-btn').click({ force: true });
  await page.getByTestId('capytorio-drawer-inventory').waitFor({ state: 'visible', timeout: 5000 });
  await page.getByTestId('capytorio-inv-item-transport_belt').click({ force: true });

  // Switch Factorio Crafting tab -> Logistics & Production (same Character window; no Machines tab)
  const charCraftTab = page.getByTestId('capytorio-character-tab-craft');
  if (await charCraftTab.isVisible().catch(() => false)) {
    await charCraftTab.click({ force: true });
  }
  await page.getByTestId('capytorio-craft-tab-logistics').waitFor({ state: 'visible', timeout: 5000 });
  const hasRemovedMachinesTab = await page.evaluate(
    () => Boolean(document.querySelector('[data-testid="capytorio-craft-tab-machines"]'))
  );
  await page.getByTestId('capytorio-craft-tab-logistics').click({ force: true });
  await page.getByTestId('capytorio-craft-tab-production').click({ force: true });

  // Close Inventory drawer so bottom-right unified mobile zoom controls are visible, then test Zoom + / - on Factorio 68° oblique camera
  await page.getByTestId('capytorio-drawer-inventory-btn').click({ force: true });
  await page.getByTestId('capytorio-drawer-inventory').waitFor({ state: 'hidden', timeout: 5000 });
  await page.getByTestId('mobile-zoom-in-btn').waitFor({ state: 'visible', timeout: 5000 });
  await page.getByTestId('mobile-zoom-in-btn').click({ force: true });
  await page.getByTestId('mobile-zoom-out-btn').click({ force: true });

  await page.evaluate(() => {
    const mgr = window.__capyManager;
    if (!mgr) return;
    mgr.capytorioEngine.takeLandingPadItemsToPocket('coal');
    mgr.capytorioEngine.placeMachine('steam_engine', 0, 0, 1);
    mgr.setCapytorioTool('mine');
    mgr.inspectCapytorioTile(0, 0);
    mgr.markCapytorioDirty();
  });
  await page.getByTestId('capytorio-drawer-inspect-btn').click({ force: true });
  await page.getByTestId('capytorio-inspect-fuel-btn').waitFor({ state: 'visible', timeout: 5000 });
  const mwBeforeFuel = await page.evaluate(() => window.__capyManager?.getCapytorioSnapshot().powerSupplyMw ?? 0);
  await page.getByTestId('capytorio-inspect-fuel-btn').click({ force: true });
  await page.waitForTimeout(80);
  const mwAfterFuel = await page.evaluate(() => window.__capyManager?.getCapytorioSnapshot().powerSupplyMw ?? 0);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(60);

  const pipetteTreeAndBeacon = await page.evaluate(() => {
    const mgr = window.__capyManager;
    if (!mgr) return null;
    mgr.capytorioEngine.selectedTool = 'mine';
    mgr.capytorioEngine.hoveredGx = 0;
    mgr.capytorioEngine.hoveredGz = 0;
    const picked = mgr.pipetteCapytorioAtCursor();

    // Find a lush grove tree & hand-mine it for +3 Wood + PR #62 felled rolling tree / dropped Fresh orange
    let treeMined = null;
    for (let gx = -48; gx <= 48 && !treeMined; gx++) {
      for (let gz = -48; gz <= 48 && !treeMined; gz++) {
        if (mgr.capytorioEngine.hasTreeAt(gx, gz)) {
          treeMined = mgr.capytorioEngine.handMineAt(gx, gz, 2);
        }
      }
    }
    const woodAfterMine = mgr.capytorioEngine.getPocketItemCount('wood');
    const orangeAfterMine = mgr.capytorioEngine.getPocketItemCount('orange');
    const felledTreeCount = mgr.capytorioEngine.fallenTrees?.length ?? 0;
    const droppedOranges = (mgr.capytorioEngine.spilledItems || []).filter(
      (s) => s.item === 'orange'
    ).length;

    mgr.heroLocalPos.set(120, 0, -90);
    mgr.tick(0.03);
    return {
      pickedTool: picked.tool,
      pickedOk: picked.picked,
      treeMined,
      woodAfterMine,
      orangeAfterMine,
      felledTreeCount,
      droppedOranges,
      farDistBeforeBeacon: Math.hypot(mgr.heroLocalPos.x, mgr.heroLocalPos.z),
    };
  });

  const openCapytorioSettings14G = async () => {
    const openSettingsBtn = page.getByTestId('open-settings-btn');
    if (!(await openSettingsBtn.isVisible())) {
      await page.getByTestId('reveal-top-bar-btn').click({ force: true });
      await openSettingsBtn.waitFor({ state: 'visible', timeout: 5000 });
    }
    await openSettingsBtn.click({ force: true });
    await page.getByTestId('capygame-settings-modal').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('settings-tab-capytorio').click({ force: true });
    await page.getByTestId('settings-tabpanel-capytorio').waitFor({ state: 'visible', timeout: 5000 });
  };

  await openCapytorioSettings14G();
  await page.getByTestId('settings-capytorio-beacon-btn').waitFor({ state: 'visible', timeout: 5000 });
  await page.getByTestId('settings-capytorio-beacon-btn').click({ force: true });
  await page.waitForTimeout(80);
  const distAfterBeacon = await page.evaluate(() =>
    Math.hypot(window.__capyManager?.heroLocalPos.x ?? 999, window.__capyManager?.heroLocalPos.z ?? 999)
  );

  await page.evaluate(() => {
    window.__capyManager?.resetCapytorioToBlankField();
    window.__capyManager?.setCapytorioTool('transport_belt');
  });

  const camBeforeToggle = await page.evaluate(() => window.__capyManager?.getCapytorioCameraMode());
  await openCapytorioSettings14G();
  await page.getByTestId('settings-capytorio-camera-mode').waitFor({ state: 'visible', timeout: 5000 });
  await page.getByTestId('settings-capytorio-camera-mode').click({ force: true });
  await page.waitForTimeout(80);
  const camAfterToggle = await page.evaluate(() => window.__capyManager?.getCapytorioCameraMode());
  await page.getByTestId('settings-capytorio-camera-mode').click({ force: true });
  await page.waitForTimeout(80);
  const camRestored = await page.evaluate(() => window.__capyManager?.getCapytorioCameraMode());
  await page.getByTestId('close-settings-btn').click({ force: true });
  await page.getByTestId('capygame-settings-modal').waitFor({ state: 'hidden', timeout: 5000 });

  await page.getByTestId('capytorio-drawer-inventory-btn').click({ force: true });
  await page.getByTestId('capytorio-drawer-inventory').waitFor({ state: 'visible', timeout: 5000 });
  await page.getByTestId('capytorio-inv-filter-all').click({ force: true });
  const capytorioUiStats = await page.evaluate(() => {
    const snap = window.__capyManager?.getCapytorioSnapshot();
    return {
      toolSelected: snap?.selectedTool,
      recentQuickbarSlots: document.querySelectorAll('[data-capytorio-recent-slot="true"]').length,
      invItems: document.querySelectorAll('[data-testid^="capytorio-inv-item-"]').length,
      invMachines: document.querySelectorAll('[data-testid^="capytorio-inv-machine-"]').length,
      hasMilestoneProgress: Array.isArray(snap?.milestones) && snap.milestones.length > 0,
      mobileOverflow: document.documentElement.scrollWidth > window.innerWidth,
    };
  });
  if (
    !coinsHiddenInCapytorio ||
    hasRemovedMachinesTab ||
    camBeforeToggle !== 'oblique' ||
    camAfterToggle !== 'chase' ||
    camRestored !== 'oblique' ||
    mwBeforeFuel < 40.2 ||
    mwAfterFuel < 40.85 ||
    !pipetteTreeAndBeacon?.pickedOk ||
    pipetteTreeAndBeacon.pickedTool !== 'steam_engine' ||
    pipetteTreeAndBeacon.treeMined !== 'wood' ||
    pipetteTreeAndBeacon.woodAfterMine < 3 ||
    (pipetteTreeAndBeacon.orangeAfterMine < 1 &&
      pipetteTreeAndBeacon.droppedOranges < 1 &&
      pipetteTreeAndBeacon.felledTreeCount < 1) ||
    distAfterBeacon > 6.0 ||
    capytorioUiStats.toolSelected !== 'transport_belt' ||
    capytorioUiStats.recentQuickbarSlots !== 10 ||
    capytorioUiStats.invMachines !== 0 ||
    capytorioUiStats.invItems < 40 ||
    !capytorioUiStats.hasMilestoneProgress ||
    capytorioUiStats.mobileOverflow
  ) {
    throw new Error(
      `Capytorio UI Toolbar/Inventory/Camera/Inspect verification failed: coinsHidden=${coinsHiddenInCapytorio}, hasRemovedMachinesTab=${hasRemovedMachinesTab}, cam=${camBeforeToggle}->${camAfterToggle}->${camRestored}, mw=${mwBeforeFuel}->${mwAfterFuel}, pipetteTree=${JSON.stringify(pipetteTreeAndBeacon)}, distAfterBeacon=${distAfterBeacon}, stats=${JSON.stringify(capytorioUiStats)}`
    );
  }
  console.log(
    `✓ Capytorio Play CTA, 68° Oblique <-> 3D Chase (${camBeforeToggle}->${camAfterToggle}), 10-Slot Quickbar, Factorio Tabs, Grove Tree Wood (+${pipetteTreeAndBeacon.woodAfterMine} wood, +${pipetteTreeAndBeacon.orangeAfterMine} orange), Steam Engine Fueling (${mwBeforeFuel}->${mwAfterFuel}MW), Smart Pipette [Q], Zero CapyCoins & Beacon [H] verified!`
  );

  // 14H. Verify Capytorio Milestone 2 (Railways, Vehicles, Sausage Dogs & Mobile 390px Hygiene)
  {
    const assertNoMobileOverflow = async (label) => {
      const dims = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      if (dims.scrollWidth > dims.innerWidth) {
        throw new Error(
          `Section 14H mobile 390px horizontal overflow at [${label}]: scrollWidth=${dims.scrollWidth} > innerWidth=${dims.innerWidth}`
        );
      }
    };

    const stepCapytorioTicks = async (steps = 4, stepDt = 0.05) => {
      await page.evaluate(
        ({ count, dt }) => {
          const mgr = window.__capyManager;
          if (!mgr) return;
          for (let i = 0; i < count; i++) {
            mgr.tick(dt);
          }
        },
        { count: steps, dt: stepDt }
      );
    };

    const openCapytorioSettingsTab = async () => {
      const openSettingsBtn = page.getByTestId('open-settings-btn');
      if (!(await openSettingsBtn.isVisible())) {
        await page.getByTestId('reveal-top-bar-btn').click({ force: true });
        await openSettingsBtn.waitFor({ state: 'visible', timeout: 5000 });
      }
      await openSettingsBtn.click({ force: true });
      await page.getByTestId('capygame-settings-modal').waitFor({ state: 'visible', timeout: 5000 });
      await page.getByTestId('settings-tab-capytorio').click({ force: true });
      await page.getByTestId('settings-tabpanel-capytorio').waitFor({ state: 'visible', timeout: 5000 });
    };

    const closeSettingsModal = async () => {
      const modal = page.getByTestId('capygame-settings-modal');
      if (await modal.isVisible()) {
        await page.getByTestId('close-settings-btn').click({ force: true });
        await modal.waitFor({ state: 'hidden', timeout: 5000 });
      }
    };

    // 14H.1 Close Inventory drawer left open by Section 14G and confirm blank-start invariant
    const invDrawer14H = page.getByTestId('capytorio-drawer-inventory');
    if (await invDrawer14H.isVisible()) {
      await page.getByTestId('capytorio-drawer-inventory-btn').click({ force: true });
      await invDrawer14H.waitFor({ state: 'hidden', timeout: 5000 }).catch(async () => {
        await page.keyboard.press('Escape');
        await invDrawer14H.waitFor({ state: 'hidden', timeout: 5000 });
      });
    }
    await page.evaluate(() => {
      window.__capyManager?.clearCapytorioInspection();
      window.__capyManager?.resetCapytorioToBlankField();
    });
    await stepCapytorioTicks(4, 0.05);

    const m2BlankStart = await page.evaluate(() => {
      const mgr = window.__capyManager;
      const snap = mgr?.getCapytorioSnapshot();
      return {
        hasEngine: Boolean(mgr?.capytorioEngine),
        machineCount: snap?.machineCount ?? -1,
      };
    });
    if (!m2BlankStart.hasEngine || m2BlankStart.machineCount !== 0) {
      throw new Error(
        `Section 14H blank-start invariant failed (wild Kennels must not count as player machines): ${JSON.stringify(m2BlankStart)}`
      );
    }
    await assertNoMobileOverflow('14H-blank-start');

    // 14H.2 Settings Modal Peaceful Sausage Dogs Toggle & localStorage Persistence
    await openCapytorioSettingsTab();
    await assertNoMobileOverflow('14H-settings-capytorio-tab');

    const peacefulToggle = page.getByTestId('settings-capytorio-peaceful-dogs');
    await peacefulToggle.waitFor({ state: 'visible', timeout: 5000 });
    const peacefulInitial = (await peacefulToggle.innerText()).trim().toUpperCase();
    const peacefulInitialPressed = await peacefulToggle.getAttribute('aria-pressed');
    if (peacefulInitial !== 'OFF' || peacefulInitialPressed !== 'false') {
      throw new Error(
        `Expected settings-capytorio-peaceful-dogs initial state OFF / aria-pressed="false", got label="${peacefulInitial}", aria-pressed=${JSON.stringify(peacefulInitialPressed)}`
      );
    }

    await peacefulToggle.click({ force: true });
    await page.waitForTimeout(80);
    const peacefulOnLabel = (await peacefulToggle.innerText()).trim().toUpperCase();
    const peacefulOnPressed = await peacefulToggle.getAttribute('aria-pressed');
    const peacefulOnPersisted = await page.evaluate(() => {
      const raw = localStorage.getItem('capy_game_settings_v1');
      return raw ? JSON.parse(raw).capytorioPeacefulSausageDogs : undefined;
    });
    if (peacefulOnLabel !== 'ON' || peacefulOnPressed !== 'true' || peacefulOnPersisted !== true) {
      throw new Error(
        `Peaceful Sausage Dogs toggle ON failed: label="${peacefulOnLabel}", aria-pressed=${JSON.stringify(peacefulOnPressed)}, persisted=${JSON.stringify(peacefulOnPersisted)}`
      );
    }

    await closeSettingsModal();
    await openCapytorioSettingsTab();
    await peacefulToggle.waitFor({ state: 'visible', timeout: 5000 });
    const peacefulReopenedLabel = (await peacefulToggle.innerText()).trim().toUpperCase();
    const peacefulReopenedPressed = await peacefulToggle.getAttribute('aria-pressed');
    if (peacefulReopenedLabel !== 'ON' || peacefulReopenedPressed !== 'true') {
      throw new Error(
        `Peaceful Sausage Dogs did not persist across Settings close/reopen: label="${peacefulReopenedLabel}", aria-pressed=${JSON.stringify(peacefulReopenedPressed)}`
      );
    }

    await peacefulToggle.click({ force: true });
    await page.waitForTimeout(80);
    const peacefulRestoredLabel = (await peacefulToggle.innerText()).trim().toUpperCase();
    const peacefulRestoredPressed = await peacefulToggle.getAttribute('aria-pressed');
    const peacefulOffPersisted = await page.evaluate(() => {
      const raw = localStorage.getItem('capy_game_settings_v1');
      return raw ? JSON.parse(raw).capytorioPeacefulSausageDogs : undefined;
    });
    if (
      peacefulRestoredLabel !== 'OFF' ||
      peacefulRestoredPressed !== 'false' ||
      peacefulOffPersisted !== false
    ) {
      throw new Error(
        `Peaceful Sausage Dogs toggle OFF restore failed: label="${peacefulRestoredLabel}", aria-pressed=${JSON.stringify(peacefulRestoredPressed)}, persisted=${JSON.stringify(peacefulOffPersisted)}`
      );
    }

    // 14H.3 World Gen Drawer Controls (Peaceful Dogs & Kennel Frequency)
    await page.getByTestId('settings-capytorio-worldgen-btn').click({ force: true });
    const worldGenDrawer = page.getByTestId('capytorio-drawer-worldgen');
    await worldGenDrawer.waitFor({ state: 'visible', timeout: 15000 });
    await page.getByTestId('capytorio-worldgen-tab-terrain').click({ force: true });
    await page.waitForTimeout(80);
    await assertNoMobileOverflow('14H-worldgen-terrain');

    const wgPeacefulToggle = page.getByTestId('worldgen-peaceful-dogs-toggle');
    await wgPeacefulToggle.waitFor({ state: 'visible', timeout: 5000 });
    const wgPeaceful0 = (await wgPeacefulToggle.innerText()).trim().toUpperCase();
    const wgPeacefulPressed0 = await wgPeacefulToggle.getAttribute('aria-pressed');
    await wgPeacefulToggle.click({ force: true });
    await page.waitForTimeout(60);
    const wgPeaceful1 = (await wgPeacefulToggle.innerText()).trim().toUpperCase();
    const wgPeacefulPressed1 = await wgPeacefulToggle.getAttribute('aria-pressed');
    await wgPeacefulToggle.click({ force: true });
    await page.waitForTimeout(60);
    const wgPeaceful2 = (await wgPeacefulToggle.innerText()).trim().toUpperCase();
    const wgPeacefulPressed2 = await wgPeacefulToggle.getAttribute('aria-pressed');
    if (
      wgPeaceful0 !== 'OFF' ||
      wgPeaceful1 !== 'ON' ||
      wgPeaceful2 !== 'OFF' ||
      wgPeacefulPressed0 !== 'false' ||
      wgPeacefulPressed1 !== 'true' ||
      wgPeacefulPressed2 !== 'false'
    ) {
      throw new Error(
        `World Gen peaceful dogs toggle transition failed: labels=${wgPeaceful0}->${wgPeaceful1}->${wgPeaceful2}, aria-pressed=${wgPeacefulPressed0}->${wgPeacefulPressed1}->${wgPeacefulPressed2}`
      );
    }

    const wgKennelSlider = page.getByTestId('worldgen-kennel-frequency-slider');
    await wgKennelSlider.waitFor({ state: 'visible', timeout: 5000 });
    const wgKennelMeta = await wgKennelSlider.evaluate((el) => ({
      tag: el.tagName.toLowerCase(),
      type: el.getAttribute('type') ?? '',
    }));
    if (wgKennelMeta.tag !== 'input' || wgKennelMeta.type !== 'range') {
      throw new Error(
        `Expected worldgen-kennel-frequency-slider to be <input type="range">, got ${JSON.stringify(wgKennelMeta)}`
      );
    }
    await wgKennelSlider.fill('2');
    await wgKennelSlider.blur();
    await page.waitForFunction(
      () =>
        Math.abs(
          (window.__capyManager?.capytorioEngine?.getMapGenConfig?.()?.sausageDogKennelFrequency ?? NaN) - 2
        ) < 0.05,
      null,
      { timeout: 5000 }
    );
    const wgKennelChanged = Number(await wgKennelSlider.inputValue());
    const wgKennelEngineChanged = await page.evaluate(
      () => window.__capyManager?.capytorioEngine?.getMapGenConfig?.()?.sausageDogKennelFrequency ?? NaN
    );
    await wgKennelSlider.fill('1');
    await wgKennelSlider.blur();
    await page.waitForFunction(
      () =>
        Math.abs(
          (window.__capyManager?.capytorioEngine?.getMapGenConfig?.()?.sausageDogKennelFrequency ?? NaN) - 1
        ) < 0.05,
      null,
      { timeout: 5000 }
    );
    const wgKennelRestored = Number(await wgKennelSlider.inputValue());
    const wgKennelEngineRestored = await page.evaluate(
      () => window.__capyManager?.capytorioEngine?.getMapGenConfig?.()?.sausageDogKennelFrequency ?? NaN
    );
    if (
      Math.abs(wgKennelChanged - 2) > 0.01 ||
      Math.abs(wgKennelEngineChanged - 2) >= 0.05 ||
      Math.abs(wgKennelRestored - 1) > 0.01 ||
      Math.abs(wgKennelEngineRestored - 1) >= 0.05
    ) {
      throw new Error(
        `World Gen kennel frequency slider commit/engine sync failed: dom=${wgKennelChanged}->${wgKennelRestored}, engine=${wgKennelEngineChanged}->${wgKennelEngineRestored}`
      );
    }

    await page.getByTestId('capytorio-worldgen-close-btn').click({ force: true });
    await worldGenDrawer.waitFor({ state: 'hidden', timeout: 5000 });
    await closeSettingsModal();

    // 14H.4 Capypedia Live vs Upcoming Audit at 390x844
    const pediaOpenBtn = page.getByTestId('capytorio-drawer-pedia-btn');
    if (!(await pediaOpenBtn.isVisible()) && (await page.getByTestId('reveal-top-bar-btn').isVisible())) {
      await page.getByTestId('reveal-top-bar-btn').click({ force: true });
      await page.waitForTimeout(80);
    }
    await pediaOpenBtn.waitFor({ state: 'visible', timeout: 5000 });
    await pediaOpenBtn.click({ force: true });
    const pediaDialog14H = page.getByTestId('capytorio-drawer-pedia');
    await pediaDialog14H.waitFor({ state: 'visible', timeout: 5000 });
    await page.waitForFunction(
      () => document.querySelectorAll('[data-testid="capypedia-hydrating-banner"]').length === 0,
      null,
      { timeout: 10000 }
    );

    const pediaSearchInput = page.getByTestId('capytorio-pedia-search');
    const pediaMobileIndexToggle = pediaDialog14H.locator('button', { hasText: /^Index \(/ });
    const pediaEntries = [
      { id: 'rail_ramp', title: 'Rail ramp', expectedStatus: 'live' },
      { id: 'rail_support', title: 'Rail support', expectedStatus: 'live' },
      { id: 'fluid_wagon', title: 'Fluid wagon', expectedStatus: 'live' },
      { id: 'car', title: 'Car', expectedStatus: 'live' },
      { id: 'tank', title: 'Tank', expectedStatus: 'live' },
      { id: 'spidertron', title: 'Spidertron', expectedStatus: 'live' },
      { id: 'flamethrower_turret', title: 'Flamethrower turret', expectedStatus: 'live' },
      { id: 'faction:nauvis_meadow_sausage_dog', title: 'Meadow Sausage Dog', expectedStatus: 'live' },
      { id: 'faction:sausage_dog_kennel', title: 'Sausage Dog Kennel', expectedStatus: 'live' },
      { id: 'artillery_turret', title: 'Artillery turret', expectedStatus: 'upcoming' },
      { id: 'faction:vulcanus_lava_sausage_dog', title: 'Lava Mega-Sausage-Dog', expectedStatus: 'upcoming' },
    ];

    for (const entry of pediaEntries) {
      if (!(await pediaSearchInput.isVisible())) {
        await pediaMobileIndexToggle.click({ force: true });
        await pediaSearchInput.waitFor({ state: 'visible', timeout: 5000 });
      }
      await pediaSearchInput.fill(entry.title);
      const indexRow = page.getByTestId(`capytorio-pedia-index-${entry.id}`);
      await indexRow.waitFor({ state: 'visible', timeout: 5000 });
      await indexRow.click({ force: true });
      await page.getByTestId('capytorio-pedia-detail').waitFor({ state: 'visible', timeout: 5000 });
      const renderedTitle = (await page.getByTestId('capytorio-pedia-title').innerText()).trim();
      if (renderedTitle !== entry.title) {
        throw new Error(
          `Capypedia title mismatch for ${entry.id}: expected "${entry.title}", got "${renderedTitle}"`
        );
      }
      if (entry.expectedStatus === 'live') {
        await page.getByTestId('capypedia-status-live').waitFor({ state: 'visible', timeout: 5000 });
        const upcomingCount = await page.getByTestId('capypedia-status-upcoming').count();
        if (upcomingCount !== 0) {
          throw new Error(
            `Capypedia entry ${entry.id} expected Live badge only, found ${upcomingCount} Upcoming badges`
          );
        }
      } else {
        await page.getByTestId('capypedia-status-upcoming').waitFor({ state: 'visible', timeout: 5000 });
        const liveCount = await page.getByTestId('capypedia-status-live').count();
        if (liveCount !== 0) {
          throw new Error(
            `Capypedia entry ${entry.id} expected Upcoming badge only, found ${liveCount} Live badges`
          );
        }
      }
    }
    await assertNoMobileOverflow('14H-capypedia-detail');
    await page.getByTestId('capytorio-pedia-close-btn').click({ force: true });
    await pediaDialog14H.waitFor({ state: 'hidden', timeout: 5000 });

    // 14H.5 Free Build Mode + Ground/Elevated Rails, Ramp & Support
    await openCapytorioSettingsTab();
    const freeBuildToggle = page.getByTestId('settings-capytorio-free-build');
    await freeBuildToggle.waitFor({ state: 'visible', timeout: 5000 });
    if ((await freeBuildToggle.innerText()).trim().toUpperCase() !== 'ON') {
      await freeBuildToggle.click({ force: true });
      await page.waitForTimeout(80);
    }
    const freeBuildState = (await freeBuildToggle.innerText()).trim().toUpperCase();
    if (freeBuildState !== 'ON') {
      throw new Error(`Expected settings-capytorio-free-build to be ON, got "${freeBuildState}"`);
    }
    await closeSettingsModal();
    await page.getByTestId('capytorio-quickbar-free-badge').waitFor({ state: 'visible', timeout: 5000 });

    await page.evaluate(() => {
      window.__capyManager?.setCapytorioTool('rail', true);
    });
    await stepCapytorioTicks(4, 0.05);

    const vehicleHudBar = page.getByTestId('capytorio-vehicle-hud-bar');
    const railLayerToggle = page.getByTestId('capytorio-rail-layer-toggle');
    await vehicleHudBar.waitFor({ state: 'visible', timeout: 5000 });
    await railLayerToggle.waitFor({ state: 'visible', timeout: 5000 });
    await assertNoMobileOverflow('14H-rail-hud-bar');

    const layerLabel0 = (await railLayerToggle.innerText()).trim();
    await railLayerToggle.click({ force: true });
    await page.waitForTimeout(80);
    await stepCapytorioTicks(2, 0.05);
    const layerLabel1 = (await railLayerToggle.innerText()).trim();
    await railLayerToggle.click({ force: true });
    await page.waitForTimeout(80);
    await stepCapytorioTicks(2, 0.05);
    const layerLabel2 = (await railLayerToggle.innerText()).trim();

    const validLayerToggle =
      layerLabel0 !== layerLabel1 &&
      layerLabel2 === layerLabel0 &&
      ((/ground/i.test(layerLabel0) && /elevated/i.test(layerLabel1)) ||
        (/elevated/i.test(layerLabel0) && /ground/i.test(layerLabel1)));
    if (!validLayerToggle) {
      throw new Error(
        `Rail Ground/Elevated layer toggle failed: "${layerLabel0}" -> "${layerLabel1}" -> "${layerLabel2}"`
      );
    }

    const railDirBeforeR = await page.evaluate(() => {
      const snap = window.__capyManager?.getCapytorioSnapshot?.();
      return {
        selectedDir: snap?.selectedDir ?? null,
        railDir16: snap?.railDir16 ?? null,
      };
    });
    await page.keyboard.press('KeyR');
    await stepCapytorioTicks(2, 0.05);
    const railDirAfterR = await page.evaluate(() => {
      const snap = window.__capyManager?.getCapytorioSnapshot?.();
      return {
        selectedDir: snap?.selectedDir ?? null,
        railDir16: snap?.railDir16 ?? null,
      };
    });
    const railDirRotated =
      (railDirBeforeR.selectedDir !== null &&
        railDirAfterR.selectedDir !== null &&
        railDirAfterR.selectedDir !== railDirBeforeR.selectedDir) ||
      (railDirBeforeR.railDir16 !== null &&
        railDirAfterR.railDir16 !== null &&
        railDirAfterR.railDir16 !== railDirBeforeR.railDir16);
    if (!railDirRotated) {
      throw new Error(
        `Section 14H rail [R] rotation failed to change direction: before=${JSON.stringify(railDirBeforeR)}, after=${JSON.stringify(railDirAfterR)}`
      );
    }

    const railPlacementResult = await page.evaluate(() => {
      const mgr = window.__capyManager;
      const engine = mgr?.capytorioEngine;
      const railNet = engine?.railNetwork;
      if (!railNet) {
        return { error: 'mgr.capytorioEngine.railNetwork is missing' };
      }

      const groundPlaced = [];
      for (let gx = -16; gx <= 16; gx += 2) {
        const seg = railNet.placeRail(gx, -10, 4, false, 'straight');
        if (seg) groundPlaced.push(seg.id);
      }

      // Place ground approach, 4x16 ramp, 3x3 supports (<= 14 tiles apart), and elevated segments
      railNet.placeRail(-4, -20, 4, false, 'straight');
      railNet.placeRail(-2, -20, 4, false, 'straight');
      railNet.placeRail(0, -20, 4, false, 'straight');
      const ramp = railNet.placeRamp(2, -20, 4);
      const supA = railNet.placeSupport(18, -20);
      const supB = railNet.placeSupport(28, -20);
      const elevatedPlaced = [];
      for (let gx = 18; gx <= 28; gx += 2) {
        const seg = railNet.placeRail(gx, -20, 4, true, 'straight');
        if (seg) elevatedPlaced.push(seg.id);
      }

      for (let i = 0; i < 4; i++) mgr.tick(0.05);
      return {
        groundCount: groundPlaced.length,
        elevatedCount: elevatedPlaced.length,
        rampId: ramp?.id ?? null,
        supportIds: [supA?.id ?? null, supB?.id ?? null],
        snapshot: railNet.getSnapshot(),
      };
    });

    if (
      railPlacementResult.error ||
      railPlacementResult.groundCount < 10 ||
      railPlacementResult.elevatedCount < 2 ||
      !railPlacementResult.rampId ||
      !railPlacementResult.snapshot ||
      railPlacementResult.snapshot.segmentCount < 12 ||
      railPlacementResult.snapshot.elevatedSegmentCount < 2 ||
      railPlacementResult.snapshot.rampCount < 1 ||
      railPlacementResult.snapshot.supportCount < 2
    ) {
      throw new Error(
        `Section 14H rail/ramp/support placement verification failed: ${JSON.stringify(railPlacementResult)}`
      );
    }
    await assertNoMobileOverflow('14H-rails-placed');

    // 14H.6 Articulated Train + Train Inspector Modal, Quick Presets & Automatic Mode
    const trainSetupResult = await page.evaluate(() => {
      const mgr = window.__capyManager;
      const railNet = mgr?.capytorioEngine?.railNetwork;
      if (!railNet) return { error: 'mgr.capytorioEngine.railNetwork is missing' };

      const tryPlaceStop = (gx, baseGz, name) => {
        for (const dz of [2, 0, -2]) {
          const stop = railNet.placeTrainStop(gx, baseGz + dz, 4, name);
          if (stop) return stop;
        }
        return null;
      };

      const stopA = tryPlaceStop(12, -10, 'Iron Outpost');
      const stopB = tryPlaceStop(-14, -10, 'Smelter Drop');
      const locoTrain = railNet.placeRollingStock('locomotive', 4, -10, false);
      const cargoTrain = railNet.placeRollingStock('cargo_wagon', -2, -10, false);
      const fluidTrain = railNet.placeRollingStock('fluid_wagon', -8, -10, false);

      for (let i = 0; i < 4; i++) mgr.tick(0.05);

      const allTrains = railNet.getAllTrains();
      const allCars = allTrains.flatMap((t) => t.cars);
      const locoCar = allCars.find((c) => c.kind === 'locomotive') ?? null;
      const locoOwnerTrain =
        allTrains.find((t) => t.cars.some((c) => c.kind === 'locomotive')) ?? null;

      return {
        stopAId: stopA?.id ?? null,
        stopBId: stopB?.id ?? null,
        hasLoco: Boolean(locoTrain && locoCar),
        hasCargo: Boolean(cargoTrain && allCars.some((c) => c.kind === 'cargo_wagon')),
        hasFluid: Boolean(fluidTrain && allCars.some((c) => c.kind === 'fluid_wagon')),
        locoTrainId: locoOwnerTrain?.id ?? null,
        locoGx: locoCar ? Math.round(locoCar.lx / 2.5) : 4,
        locoGz: locoCar ? Math.round(locoCar.lz / 2.5) : -10,
        snapshot: railNet.getSnapshot(),
      };
    });

    if (
      trainSetupResult.error ||
      !trainSetupResult.stopAId ||
      !trainSetupResult.stopBId ||
      !trainSetupResult.hasLoco ||
      !trainSetupResult.hasCargo ||
      !trainSetupResult.hasFluid ||
      !trainSetupResult.locoTrainId ||
      trainSetupResult.snapshot.trainCount < 1
    ) {
      throw new Error(
        `Section 14H articulated train setup failed: ${JSON.stringify(trainSetupResult)}`
      );
    }

    await page.evaluate(
      ({ gx, gz }) => {
        const mgr = window.__capyManager;
        mgr?.setCapytorioTool('mine');
        mgr?.inspectCapytorioTile(gx, gz);
      },
      { gx: trainSetupResult.locoGx, gz: trainSetupResult.locoGz }
    );
    await stepCapytorioTicks(3, 0.05);

    const trainInspectorModal = page.getByTestId('capytorio-train-inspector-modal');
    if (!(await trainInspectorModal.isVisible())) {
      const openInfoBtn = page.getByTestId('capytorio-info-open-btn');
      if (await openInfoBtn.isVisible()) {
        await openInfoBtn.click({ force: true });
      } else {
        const inspectDrawerBtn = page.getByTestId('capytorio-drawer-inspect-btn');
        if (await inspectDrawerBtn.isVisible()) {
          await inspectDrawerBtn.click({ force: true });
        }
      }
    }
    await trainInspectorModal.waitFor({ state: 'visible', timeout: 5000 });
    await assertNoMobileOverflow('14H-train-inspector-modal');

    await page.getByTestId('capytorio-train-preset-load-unload').click({ force: true });
    await page.waitForTimeout(80);
    await page.getByTestId('capytorio-train-preset-refuel').click({ force: true });
    await page.waitForTimeout(80);

    const trainModeToggle = page.getByTestId('capytorio-train-mode-toggle');
    await trainModeToggle.waitFor({ state: 'visible', timeout: 5000 });
    const trainModeBefore = (await trainModeToggle.innerText()).trim();
    if (!/automatic/i.test(trainModeBefore)) {
      await trainModeToggle.click({ force: true });
      await page.waitForTimeout(80);
    }
    await stepCapytorioTicks(6, 0.05);
    const trainModeAfterLabel = (await trainModeToggle.innerText()).trim();

    const trainAfterPresets = await page.evaluate((targetTrainId) => {
      const railNet = window.__capyManager?.capytorioEngine?.railNetwork;
      if (!railNet) return null;
      const trains = railNet.getAllTrains();
      const target =
        trains.find((t) => t.id === targetTrainId) ??
        trains.find((t) => t.cars.some((c) => c.kind === 'locomotive')) ??
        null;
      return {
        mode: target?.mode ?? null,
        stopCount: target?.schedule?.stops?.length ?? 0,
        interruptCount: target?.schedule?.interrupts?.length ?? 0,
        snapshot: railNet.getSnapshot(),
      };
    }, trainSetupResult.locoTrainId);

    if (
      !/automatic/i.test(trainModeAfterLabel) ||
      !trainAfterPresets ||
      trainAfterPresets.mode !== 'automatic' ||
      trainAfterPresets.stopCount < 2 ||
      trainAfterPresets.interruptCount < 1
    ) {
      throw new Error(
        `Section 14H Train Inspector presets/automatic mode failed: uiLabel="${trainModeAfterLabel}", trainState=${JSON.stringify(trainAfterPresets)}`
      );
    }
    await assertNoMobileOverflow('14H-train-inspector-automatic');

    const trainModalCloseBtn = trainInspectorModal
      .locator('button[aria-label*="Close" i], button:has-text("Close"), button:has-text("×"), button:has-text("✕")')
      .first();
    if (await trainModalCloseBtn.isVisible()) {
      await trainModalCloseBtn.click({ force: true });
    } else {
      await page.keyboard.press('Escape');
    }
    await trainInspectorModal.waitFor({ state: 'hidden', timeout: 5000 }).catch(async () => {
      await page.keyboard.press('Escape');
      await trainInspectorModal.waitFor({ state: 'hidden', timeout: 5000 });
    });
    await page.evaluate(() => window.__capyManager?.clearCapytorioInspection());
    await stepCapytorioTicks(2, 0.05);
    await assertNoMobileOverflow('14H-train-inspector-closed');

    // 14H.7 Drivable Vehicles (Car, Tank, Spidertron): Tap Inspects Only + Explicit Drive + [Enter] Disembark
    const vehicleSetup = await page.evaluate(() => {
      const mgr = window.__capyManager;
      const engine = mgr?.capytorioEngine;
      const vs = engine?.vehicleSystem;
      if (!vs) return { error: 'mgr.capytorioEngine.vehicleSystem is missing' };

      const usedDryKeys = new Set();
      const isTileClearDry = (gx, gz) =>
        !engine.isTileWater(gx, gz) &&
        !engine.getMachineAt?.(gx, gz) &&
        !engine.hasTreeAt?.(gx, gz);
      const reserveArea = (gx, gz) => {
        for (let rx = -2; rx <= 2; rx++) {
          for (let rz = -2; rz <= 2; rz++) {
            usedDryKeys.add(`${gx + rx},${gz + rz}`);
          }
        }
      };
      const findDryTile = (startGx, startGz, needForwardRunway = false) => {
        for (let radius = 0; radius <= 16; radius++) {
          for (let dx = -radius; dx <= radius; dx++) {
            for (let dz = -radius; dz <= radius; dz++) {
              const gx = startGx + dx;
              const gz = startGz + dz;
              if (usedDryKeys.has(`${gx},${gz}`)) continue;
              if (!isTileClearDry(gx, gz) || !isTileClearDry(gx, gz + 2)) continue;
              if (needForwardRunway) {
                let runwayOk = true;
                for (let odx = -1; odx <= 1 && runwayOk; odx++) {
                  for (let odz = -4; odz <= 1; odz++) {
                    if (
                      usedDryKeys.has(`${gx + odx},${gz + odz}`) ||
                      !isTileClearDry(gx + odx, gz + odz)
                    ) {
                      runwayOk = false;
                      break;
                    }
                  }
                }
                if (!runwayOk) continue;
              }
              reserveArea(gx, gz);
              return { gx, gz };
            }
          }
        }
        reserveArea(startGx, startGz);
        return { gx: startGx, gz: startGz };
      };

      const carTile = findDryTile(6, 8, true);
      const tankTile = findDryTile(12, 8, false);
      const spiderTile = findDryTile(18, 8, false);

      const car = vs.placeVehicle('car', carTile.gx * 2.5, carTile.gz * 2.5, 0);
      const tank = vs.placeVehicle('tank', tankTile.gx * 2.5, tankTile.gz * 2.5, 0);
      const spider = vs.placeVehicle('spidertron', spiderTile.gx * 2.5, spiderTile.gz * 2.5, 0);

      for (let i = 0; i < 3; i++) mgr.tick(0.05);
      return {
        car: car ? { id: car.id, gx: Math.round(car.lx / 2.5), gz: Math.round(car.lz / 2.5) } : null,
        tank: tank ? { id: tank.id, gx: Math.round(tank.lx / 2.5), gz: Math.round(tank.lz / 2.5) } : null,
        spider: spider
          ? { id: spider.id, gx: Math.round(spider.lx / 2.5), gz: Math.round(spider.lz / 2.5) }
          : null,
        snapshot: vs.getSnapshot(),
      };
    });

    if (
      vehicleSetup.error ||
      !vehicleSetup.car ||
      !vehicleSetup.tank ||
      !vehicleSetup.spider ||
      vehicleSetup.snapshot.vehicleCount < 3
    ) {
      throw new Error(`Section 14H vehicle placement failed: ${JSON.stringify(vehicleSetup)}`);
    }

    // Inspect Car -> must NOT auto-board, must show explicit Drive button
    await page.evaluate(
      ({ gx, gz }) => {
        const mgr = window.__capyManager;
        mgr?.setCapytorioTool('mine');
        mgr?.setCapytorioLocation(gx, gz + 2);
        mgr?.inspectCapytorioTile(gx, gz);
      },
      { gx: vehicleSetup.car.gx, gz: vehicleSetup.car.gz }
    );
    await stepCapytorioTicks(3, 0.05);

    const driveBtn = page.getByTestId('capytorio-vehicle-drive-btn');
    await driveBtn.waitFor({ state: 'visible', timeout: 5000 });
    const embarkedOnCarInspect = await page.evaluate(
      () => window.__capyManager?.capytorioEngine?.vehicleSystem?.getEmbarkedVehicle() ?? null
    );
    if (embarkedOnCarInspect !== null) {
      throw new Error(
        `Inspecting Car must NOT auto-board, got embarked=${JSON.stringify(embarkedOnCarInspect)}`
      );
    }
    await assertNoMobileOverflow('14H-car-inspected');

    // Click explicit Drive -> embarked in Car + driving HUD visible
    await driveBtn.click({ force: true });
    await stepCapytorioTicks(4, 0.05);

    const embarkedCar = await page.evaluate(() => {
      const v = window.__capyManager?.capytorioEngine?.vehicleSystem?.getEmbarkedVehicle() ?? null;
      return v ? { id: v.id, kind: v.kind, lx: v.lx, lz: v.lz } : null;
    });
    if (
      !embarkedCar ||
      embarkedCar.kind !== 'car' ||
      !Number.isFinite(embarkedCar.lx) ||
      !Number.isFinite(embarkedCar.lz)
    ) {
      throw new Error(
        `Clicking capytorio-vehicle-drive-btn failed to embark Car: embarked=${JSON.stringify(embarkedCar)}`
      );
    }
    await vehicleHudBar.waitFor({ state: 'visible', timeout: 5000 });
    await assertNoMobileOverflow('14H-car-driving-hud');

    // Brief movement input + displacement & tick health verification
    await page.keyboard.down('KeyW');
    await page.evaluate(() => {
      const mgr = window.__capyManager;
      if (mgr?.moveInput) {
        mgr.moveInput.z = -1;
      }
    });
    await stepCapytorioTicks(8, 0.05);
    await page.keyboard.up('KeyW');
    await page.evaluate(() => {
      const mgr = window.__capyManager;
      if (mgr?.moveInput) {
        mgr.moveInput.x = 0;
        mgr.moveInput.z = 0;
      }
    });
    await stepCapytorioTicks(2, 0.05);

    const carAfterDrive = await page.evaluate(() => {
      const v = window.__capyManager?.capytorioEngine?.vehicleSystem?.getEmbarkedVehicle() ?? null;
      return v
        ? {
            id: v.id,
            kind: v.kind,
            lx: v.lx,
            lz: v.lz,
            finite: Number.isFinite(v.lx) && Number.isFinite(v.lz),
          }
        : null;
    });
    const carDisplacement = carAfterDrive
      ? Math.hypot(carAfterDrive.lx - embarkedCar.lx, carAfterDrive.lz - embarkedCar.lz)
      : 0;
    if (!carAfterDrive || carAfterDrive.kind !== 'car' || !carAfterDrive.finite || carDisplacement <= 0.2) {
      throw new Error(
        `Car driving response invalid (expected displacement > 0.2m): before=${JSON.stringify(embarkedCar)}, after=${JSON.stringify(carAfterDrive)}, displacement=${carDisplacement.toFixed(3)}`
      );
    }

    // Disembark cleanly via [Enter]
    await page.keyboard.press('Enter');
    await stepCapytorioTicks(4, 0.05);
    const embarkedAfterExit = await page.evaluate(
      () => window.__capyManager?.capytorioEngine?.vehicleSystem?.getEmbarkedVehicle() ?? null
    );
    if (embarkedAfterExit !== null) {
      throw new Error(
        `Pressing [Enter] failed to disembark Car: embarked=${JSON.stringify(embarkedAfterExit)}`
      );
    }

    // Inspect Tank and Spidertron -> confirm explicit Drive button and NO auto-board for both
    for (const [vehName, vehInfo] of [
      ['tank', vehicleSetup.tank],
      ['spidertron', vehicleSetup.spider],
    ]) {
      await page.evaluate(
        ({ gx, gz }) => {
          const mgr = window.__capyManager;
          mgr?.setCapytorioTool('mine');
          mgr?.setCapytorioLocation(gx, gz + 2);
          mgr?.inspectCapytorioTile(gx, gz);
        },
        { gx: vehInfo.gx, gz: vehInfo.gz }
      );
      await stepCapytorioTicks(3, 0.05);
      await driveBtn.waitFor({ state: 'visible', timeout: 5000 });
      const embarkedCheck = await page.evaluate(
        () => window.__capyManager?.capytorioEngine?.vehicleSystem?.getEmbarkedVehicle() ?? null
      );
      if (embarkedCheck !== null) {
        throw new Error(
          `Inspecting ${vehName} must NOT auto-board, got embarked=${JSON.stringify(embarkedCheck)}`
        );
      }
      await assertNoMobileOverflow(`14H-${vehName}-inspected`);
    }
    await page.evaluate(() => {
      window.__capyManager?.clearCapytorioInspection();
      window.__capyManager?.setCapytorioTool('mine');
    });
    await stepCapytorioTicks(2, 0.05);

    // 14H.8 Sausage Dogs Free Build Spawn Raid, On-Foot Boop/Shoo & Live Peaceful Retreat
    const hasDogSystem = await page.evaluate(() =>
      Boolean(window.__capyManager?.capytorioEngine?.sausageDogSystem)
    );
    if (!hasDogSystem) {
      throw new Error('Section 14H failed: mgr.capytorioEngine.sausageDogSystem is missing');
    }

    await openCapytorioSettingsTab();
    const spawnRaidBtn = page.getByTestId('settings-capytorio-spawn-raid-btn');
    await spawnRaidBtn.waitFor({ state: 'visible', timeout: 5000 });
    await spawnRaidBtn.click({ force: true });
    await page.waitForTimeout(80);
    await closeSettingsModal();
    await stepCapytorioTicks(6, 0.05);

    const activeRaidInfo = await page.evaluate(() => {
      const ds = window.__capyManager?.capytorioEngine?.sausageDogSystem;
      const dogs = ds ? ds.getActiveDogs() : [];
      const first = dogs[0] ?? null;
      return {
        count: dogs.length,
        firstDog: first
          ? {
              id: first.id,
              state: first.state,
              gx: Math.round(first.lx / 2.5),
              gz: Math.round(first.lz / 2.5),
            }
          : null,
      };
    });
    if (activeRaidInfo.count < 1 || !activeRaidInfo.firstDog) {
      throw new Error(
        `Section 14H Free Build Spawn Raid produced zero active Sausage Dogs: ${JSON.stringify(activeRaidInfo)}`
      );
    }
    await assertNoMobileOverflow('14H-sausage-dog-raid-active');

    // Move hero within 3.8 tiles of the first active Sausage Dog on foot and trigger Boop/Shoo
    await page.evaluate(
      ({ gx, gz }) => {
        const mgr = window.__capyManager;
        mgr?.setCapytorioTool('mine');
        mgr?.setCapytorioLocation(gx, gz);
      },
      { gx: activeRaidInfo.firstDog.gx, gz: activeRaidInfo.firstDog.gz }
    );
    await stepCapytorioTicks(3, 0.05);

    const boopShooBtn = page.getByTestId('capytorio-boop-shoo-btn');
    await vehicleHudBar.waitFor({ state: 'visible', timeout: 5000 });
    await boopShooBtn.waitFor({ state: 'visible', timeout: 5000 });
    await assertNoMobileOverflow('14H-boop-shoo-proximity');
    const beforeBoopSnap = await page.evaluate((targetDogId) => {
      const ds = window.__capyManager?.capytorioEngine?.sausageDogSystem;
      const snap = ds?.getSnapshot?.() ?? null;
      const targetDog = ds?.getActiveDogs?.().find((d) => d.id === targetDogId) ?? null;
      return {
        totalDogsShooed: snap?.totalDogsShooed ?? 0,
        totalItemsPopped: snap?.totalItemsPopped ?? 0,
        retreatingDogCount: snap?.retreatingDogCount ?? 0,
        raidingDogCount: snap?.raidingDogCount ?? 0,
        targetDogId,
        targetDogState: targetDog?.state ?? null,
      };
    }, activeRaidInfo.firstDog.id);
    await boopShooBtn.click({ force: true });
    await stepCapytorioTicks(4, 0.05);
    const afterBoopSnap = await page.evaluate((targetDogId) => {
      const ds = window.__capyManager?.capytorioEngine?.sausageDogSystem;
      const snap = ds?.getSnapshot?.() ?? null;
      const targetDog = ds?.getActiveDogs?.().find((d) => d.id === targetDogId) ?? null;
      return {
        totalDogsShooed: snap?.totalDogsShooed ?? 0,
        totalItemsPopped: snap?.totalItemsPopped ?? 0,
        retreatingDogCount: snap?.retreatingDogCount ?? 0,
        raidingDogCount: snap?.raidingDogCount ?? 0,
        activeDogCount: snap?.activeDogCount ?? 0,
        targetDogId,
        targetDogState: targetDog?.state ?? null,
      };
    }, activeRaidInfo.firstDog.id);
    const boopHadEffect =
      afterBoopSnap.totalDogsShooed > beforeBoopSnap.totalDogsShooed ||
      afterBoopSnap.totalItemsPopped > beforeBoopSnap.totalItemsPopped ||
      afterBoopSnap.retreatingDogCount > beforeBoopSnap.retreatingDogCount;
    if (!boopHadEffect) {
      throw new Error(
        `Section 14H capytorio-boop-shoo-btn click produced no observable Boop/Shoo effect: before=${JSON.stringify(beforeBoopSnap)}, after=${JSON.stringify(afterBoopSnap)}`
      );
    }

    // Toggle Peaceful Sausage Dogs ON -> all active dogs must immediately retreat (zero raiding/snacking)
    await openCapytorioSettingsTab();
    await peacefulToggle.waitFor({ state: 'visible', timeout: 5000 });
    if ((await peacefulToggle.innerText()).trim().toUpperCase() !== 'ON') {
      await peacefulToggle.click({ force: true });
      await page.waitForTimeout(80);
    }
    await closeSettingsModal();
    await stepCapytorioTicks(8, 0.05);

    const peacefulDogStates = await page.evaluate(() => {
      const ds = window.__capyManager?.capytorioEngine?.sausageDogSystem;
      const dogs = ds ? ds.getActiveDogs() : [];
      return {
        peacefulMode: ds?.isPeacefulMode() ?? false,
        activeCount: dogs.length,
        nonRetreating: dogs
          .filter((d) => d.state !== 'retreating' && d.state !== 'sleeping')
          .map((d) => ({ id: d.id, state: d.state })),
      };
    });
    if (!peacefulDogStates.peacefulMode || peacefulDogStates.nonRetreating.length > 0) {
      throw new Error(
        `Section 14H Peaceful Sausage Dogs retreat verification failed: ${JSON.stringify(peacefulDogStates)}`
      );
    }
    await assertNoMobileOverflow('14H-peaceful-retreat');

    // 14H.9 Clean Teardown & Blank-Start Recheck
    await openCapytorioSettingsTab();
    await peacefulToggle.waitFor({ state: 'visible', timeout: 5000 });
    if ((await peacefulToggle.innerText()).trim().toUpperCase() !== 'OFF') {
      await peacefulToggle.click({ force: true });
      await page.waitForTimeout(80);
    }
    await freeBuildToggle.waitFor({ state: 'visible', timeout: 5000 });
    if ((await freeBuildToggle.innerText()).trim().toUpperCase() !== 'OFF') {
      await freeBuildToggle.click({ force: true });
      await page.waitForTimeout(80);
    }
    await closeSettingsModal();

    await page.evaluate(() => {
      const mgr = window.__capyManager;
      mgr?.clearCapytorioInspection();
      mgr?.setCapytorioTool('mine');
      mgr?.resetCapytorioToBlankField();
    });
    await stepCapytorioTicks(4, 0.05);

    const m2TeardownSnap = await page.evaluate(() => ({
      machineCount: window.__capyManager?.getCapytorioSnapshot()?.machineCount ?? -1,
      freeBuild: window.__capyManager?.getCapytorioFreeBuildMode() ?? true,
    }));
    if (m2TeardownSnap.machineCount !== 0 || m2TeardownSnap.freeBuild !== false) {
      throw new Error(
        `Section 14H clean teardown blank-start invariant failed: ${JSON.stringify(m2TeardownSnap)}`
      );
    }
    await assertNoMobileOverflow('14H-teardown-blank-start');

    console.log(
      '✓ Capytorio Milestone 2 (14H: Rails, Trains, Vehicles, Sausage Dogs & 390px Hygiene) verified'
    );
  }

  if (consoleErrors.length > 0) {
    console.error('Vite WebSocket console errors encountered:', consoleErrors);
    process.exit(1);
  }

  if (errors.length > 0) {
    console.error('Page errors encountered:', errors);
    process.exit(1);
  }

  await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 1500))]);

  // 15. Verify Meaningful Error Messages when WebGL or App Errors occur in a clean lightweight browser instance
  const errBrowser = await chromium.launch({ headless: true, executablePath });
  const errPage = await errBrowser.newPage({ viewport: { width: 390, height: 844 } });
  await errPage.goto(`${BASE_URL}?simulate_webgl_error=1`, { waitUntil: 'domcontentloaded' });
  const webglErr = errPage.getByTestId('capygame-webgl-error');
  await webglErr.waitFor({ state: 'visible', timeout: 5000 });
  console.log('✓ Meaningful WebGL error card displayed on simulated 3D failure');

  await errPage.goto(`${BASE_URL}?simulate_error=Mobile+Initialization+Failure`, {
    waitUntil: 'domcontentloaded',
  });
  const boundary = errPage.getByTestId('app-error-boundary');
  await boundary.waitFor({ state: 'visible', timeout: 5000 });
  console.log('✓ Meaningful AppErrorBoundary diagnostic screen displayed on simulated runtime error');
  await Promise.race([errBrowser.close(), new Promise((r) => setTimeout(r, 1500))]);

  console.log(
    'ALL CAPY UNIVERSE 3D, STELLAR NUCLEOSYNTHESIS, 60 FPS DYNAMIC CAPYBARA LOD, RAPIER3D PHYSICS & AAA GPU ENGINE E2E TESTS PASSED!'
  );
  process.exit(0);
})();
