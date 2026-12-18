import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const BASE_URL = process.env.TEST_URL || 'http://127.0.0.1:3000/';
const OUT_DIR = path.resolve('docs/gallery');

const CHROME_CANDIDATES = [
  process.env.PLAYWRIGHT_CHROME_PATH,
  '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell',
  '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell',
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

function parseArgs(argv) {
  let onlySet = null;
  let listOnly = false;
  for (const arg of argv.slice(2)) {
    if (arg === '--list') {
      listOnly = true;
    } else if (arg.startsWith('--only=')) {
      const items = arg
        .slice('--only='.length)
        .split(',')
        .map((s) => s.trim().replace(/\.png$/i, ''))
        .filter(Boolean);
      if (items.length > 0) onlySet = new Set(items);
    }
  }
  return { onlySet, listOnly };
}

function savePng(filename, buffer) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const target = path.join(OUT_DIR, filename);
  fs.writeFileSync(target, buffer);
  console.log(`[CAPTURED] ${filename} (${Math.round(buffer.length / 1024)} KB)`);
}

async function captureCdpPng(cdp) {
  const { data } = await cdp.send('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
  });
  return Buffer.from(data, 'base64');
}

async function waitFrames(page, renderTicks = 4, simSteps = 12, dt = 0.05) {
  await page.evaluate(
    ({ rTicks, sSteps, step }) => {
      const mgr = window.__capyManager;
      if (!mgr) return;
      const eng = mgr.capytorioEngine;
      for (let i = 0; i < sSteps; i++) {
        eng?.step?.(step);
      }
      for (let i = 0; i < rTicks; i++) {
        mgr.tick(step, step);
      }
    },
    { rTicks: renderTicks, sSteps: simSteps, step: dt }
  );
  await page.waitForTimeout(140);
}

async function resetDiorama(page, { theme = 'bio', planet = 'capys_world', cameraMode = 'oblique', zoomDist = 1.0, heroX = 0, heroZ = 6 } = {}) {
  await page.evaluate(
    async ({ theme, planet, cameraMode, zoomDist, heroX, heroZ }) => {
      const mgr = window.__capyManager;
      if (!mgr) throw new Error('window.__capyManager unavailable');
      mgr.stopCapytorioStarterTutorial?.(false);
      mgr.exitCapytorioRemoteView?.();
      mgr.setCapytorioCameraMode?.(cameraMode);
      mgr.updateSettings({
        ...mgr.settings,
        capytorioVisualTheme: theme,
        capytorioPeacefulSausageDogs: false,
        cameraDistance: zoomDist,
      });
      await mgr.ensureCapytorioLoaded();
      const ctrl = mgr.getCapytorioController?.();
      await ctrl?.ensureRailsTierAttachedAsync?.();
      await ctrl?.ensureSpaceTierAttachedAsync?.();
      mgr.applyActiveCapytorioPlanetSurface(planet);
      const engine = mgr.capytorioEngine;
      if (!engine) throw new Error('capytorioEngine unavailable');
      engine.resetToBlankStarterField();
      engine.freeBuildMode = true;
      engine.solarOutput01 = 0.92;
      if (typeof engine.setAltMode === 'function') {
        engine.setAltMode(true);
      }
      mgr.setCapytorioLocation?.(heroX, heroZ);
      if (typeof mgr.capytorioObliqueZoomDist === 'number') {
        mgr.capytorioObliqueZoomDist = zoomDist;
      }
      mgr.tick(0.05, 0.05);
    },
    { theme, planet, cameraMode, zoomDist, heroX, heroZ }
  );
  await page.waitForTimeout(120);
}

const ALL_SCENES = [
  {
    id: 'capytorio_3d_chase',
    label: 'Bio-World 3D Chase Camera across active Capys World factory',
    async run(page, cdp) {
      await resetDiorama(page, { theme: 'bio', planet: 'capys_world', cameraMode: 'chase', heroX: 0, heroZ: 7 });
      await page.evaluate(() => {
        const mgr = window.__capyManager;
        const eng = mgr.capytorioEngine;
        const p = (id, gx, gz, dir = 0, recipe) => eng.placeMachine(id, gx, gz, dir, recipe);
        // Mining + Smelting + Belt logistics + Assembling + Steam + Research
        p('electric_mining_drill', -6, -4, 2);
        p('electric_mining_drill', -2, -4, 2);
        for (let z = -2; z <= 3; z++) p('transport_belt', -6, z, 2);
        for (let z = -2; z <= 3; z++) p('fast_transport_belt', -2, z, 2);
        p('splitter', -4, 1, 2);
        p('stone_furnace', -8, 1, 0, 'iron_plate');
        p('steel_furnace', -8, 4, 0, 'iron_plate');
        p('electric_furnace', -4, -1, 0, 'copper_plate');
        p('inserter', -7, 1, 3);
        p('fast_inserter', -7, 4, 3);
        p('assembling_machine_1', 2, -1, 0, 'iron_gear_wheel');
        p('assembling_machine_2', 6, -1, 0, 'electronic_circuit');
        p('assembling_machine_3', 2, 3, 0, 'automation_science_pack');
        p('bulk_inserter', 0, -1, 1);
        p('lab', 6, 3, 0);
        p('boiler', -10, -4, 0);
        p('steam_engine', -10, -8, 0);
        p('solar_panel', 10, -2, 0);
        p('accumulator', 10, 2, 0);
        p('medium_electric_pole', 0, 1, 0);
        p('medium_electric_pole', -5, 0, 0);
        p('medium_electric_pole', 5, 1, 0);
        p('wooden_chest', -4, 4, 0);
        p('requester_chest', 0, 3, 0);
        // Prime active crafting & fuel so workshop dogs and steam puffs animate
        for (const m of eng.machines.values()) {
          m.fuelTimer = 25;
          m.craftProgress = 0.45;
          if (m.variantItemId === 'accumulator') m.accumulatorEnergyMj = 4.2;
        }
        eng.powerEfficiency = 1.0;
        mgr.heroYaw = Math.PI;
        mgr.setCapytorioCameraMode('chase');
      });
      await waitFrames(page, 4, 14, 0.05);
      savePng('capytorio_3d_chase.png', await captureCdpPng(cdp));
    },
  },
  {
    id: 'capytorio_autopilot_tutorial',
    label: 'Bio-World Autopilot Tutorial Director building Starter Factory',
    async run(page, cdp) {
      await resetDiorama(page, { theme: 'bio', planet: 'capys_world', cameraMode: 'oblique', zoomDist: 1.12, heroX: 0, heroZ: 2 });
      await page.evaluate(async () => {
        const mgr = window.__capyManager;
        mgr.capytorioEngine.freeBuildMode = false;
        await mgr.startCapytorioStarterTutorial('starter_factory');
        mgr.setCapytorioStarterTutorialSpeed?.(8);
        for (let i = 0; i < 220; i++) {
          mgr.capytorioStarterTutorial?.tick?.(0.2);
          mgr.capytorioEngine?.step?.(0.05);
        }
        mgr.emitCapytorioSnapshot?.();
      });
      await waitFrames(page, 4, 4, 0.05);
      await page.getByTestId('capytorio-autopilot-bar').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(200);
      savePng('capytorio_autopilot_tutorial.png', await captureCdpPng(cdp));
      await page.evaluate(() => window.__capyManager?.stopCapytorioStarterTutorial?.(false));
    },
  },
  {
    id: 'capytorio_rails_vehicles',
    label: 'Bio-World 16-Direction Ground & Elevated Railways, Trains & Vehicles',
    async run(page, cdp) {
      await resetDiorama(page, { theme: 'bio', planet: 'capys_world', cameraMode: 'oblique', zoomDist: 1.65, heroX: 0, heroZ: 1 });
      await page.evaluate(() => {
        const mgr = window.__capyManager;
        const eng = mgr.capytorioEngine;
        const rn = eng.railNetwork;
        // Ground straight east-west main line (dir16 = 4)
        for (let x = -16; x <= 16; x += 2) {
          rn.placeRail(x, 0, 4, false, 'straight');
        }
        // Parallel elevated viaduct bridge running east-west
        for (let x = -12; x <= 12; x += 2) {
          rn.placeRail(x, -6, 4, true, 'straight');
        }
        // Rail supports under elevated line + ramp
        eng.placeMachine('rail_support', -8, -6, 0);
        eng.placeMachine('rail_support', 0, -6, 0);
        eng.placeMachine('rail_support', 8, -6, 0);
        eng.placeMachine('rail_ramp', -16, -6, 1);
        // Whistle-stop station + single and twin-cap signals
        eng.placeMachine('train_stop', 8, 2, 1);
        eng.placeMachine('rail_signal', -2, 2, 1);
        eng.placeMachine('rail_chain_signal', 4, 2, 1);
        // Articulated 4-car Bio train (Caterpillar Loco + Acorn Cargo + Honeypot Fluid + Acorn Artillery)
        rn.placeRollingStock('locomotive', 7, 0, false);
        rn.placeRollingStock('cargo_wagon', 1, 0, false);
        rn.placeRollingStock('fluid_wagon', -5, 0, false);
        rn.placeRollingStock('artillery_wagon', -11, 0, false);
        // Drivable Bio vehicles parked along the meadow apron
        const vs = eng.vehicleSystem;
        if (vs) {
          vs.placeVehicle('car', -10, 12, 0.45);
          vs.placeVehicle('tank', 0, 12, -0.35);
          vs.placeVehicle('capytron', 10, 12, -0.6);
        }
        // Framing poles & snail
        eng.placeMachine('small_electric_pole', -6, 4, 0);
        eng.placeMachine('medium_electric_pole', 6, 4, 0);
        eng.placeMachine('steel_chest', 10, 4, 0);
      });
      await waitFrames(page, 4, 14, 0.05);
      savePng('capytorio_rails_vehicles.png', await captureCdpPng(cdp));
    },
  },
  {
    id: 'capytorio_nuclear_bots',
    label: 'Bio-World Nuclear Reactors, Heat Pipes, Oil Refinery, Combinators & Beeports',
    async run(page, cdp) {
      await resetDiorama(page, { theme: 'bio', planet: 'capys_world', cameraMode: 'oblique', zoomDist: 1.65, heroX: 0, heroZ: 2 });
      await page.evaluate(() => {
        const mgr = window.__capyManager;
        const eng = mgr.capytorioEngine;
        const p = (id, gx, gz, dir = 0, recipe, flipped, qual) => eng.placeMachine(id, gx, gz, dir, recipe, flipped, qual);
        // Paired 5x5 Heartwood Nuclear Reactors + Ember-Root Heat Pipes + Hot-Spring Exchangers + Steam Turbines
        p('nuclear_reactor', -8, -4, 0);
        p('nuclear_reactor', -3, -4, 0);
        for (let x = -8; x <= 4; x++) p('heat_pipe', x, 0, 0);
        p('heat_exchanger', -1, 2, 0);
        p('heat_exchanger', 3, 2, 0);
        p('steam_turbine', -1, 6, 0);
        p('steam_turbine', 3, 6, 0);
        // Alchemist Oil Refinery + Mushroom-Cauldron Chem Plants + Nautilus Centrifuge
        p('oil_refinery', 9, -4, 0);
        p('chemical_plant', 8, 2, 0);
        p('centrifuge', 12, 2, 0);
        p('storage_tank', 14, -4, 0);
        for (let z = -1; z <= 1; z++) p('pipe', 9, z, 0);
        // Mycelium Logic-Stone Combinators + Power Switch + Lamp + Speaker
        p('constant_combinator', -12, 3, 0);
        p('arithmetic_combinator', -10, 3, 0);
        p('decider_combinator', -8, 3, 0);
        p('selector_combinator', -6, 3, 0);
        p('power_switch', -10, 6, 0);
        p('small_lamp', -7, 6, 0);
        p('programmable_speaker', -5, 6, 0);
        // Golden Beehive Beeport (Legendary crown!) + Logistic Snails + Substation + Firefly Jars
        p('beeport', 10, 7, 0, undefined, false, 'legendary');
        p('active_provider_chest', 6, 9, 0);
        p('passive_provider_chest', 8, 9, 0);
        p('storage_chest', 10, 9, 0);
        p('buffer_chest', 12, 9, 0);
        p('requester_chest', 14, 9, 0);
        p('substation', -13, -1, 0, undefined, false, 'epic');
        p('beacon', 3, -5, 0, undefined, false, 'rare');
        p('accumulator', -13, -5, 0);
        p('accumulator', -13, -7, 0);
        for (const m of eng.machines.values()) {
          m.fuelTimer = 40;
          m.craftProgress = 0.55;
          m.steamSupplyMw = 5.8;
          if (m.variantItemId === 'accumulator') m.accumulatorEnergyMj = 4.8;
          if (m.variantItemId === 'beeport') {
            m.botCount = 12;
          }
          if (m.variantItemId === 'nuclear_reactor' || m.variantItemId === 'heat_exchanger' || m.variantItemId === 'heat_pipe') {
            eng.heatNetwork?.setMachineTemperatureForTest?.(m.id, 780);
          }
        }
        eng.powerEfficiency = 1.0;
      });
      await waitFrames(page, 4, 14, 0.05);
      savePng('capytorio_nuclear_bots.png', await captureCdpPng(cdp));
    },
  },
  {
    id: 'capytorio_sausage_dogs',
    label: 'Bio-World Meadow Sausage Dogs approaching Walls, Gates & Turrets',
    async run(page, cdp) {
      await resetDiorama(page, { theme: 'bio', planet: 'capys_world', cameraMode: 'oblique', zoomDist: 1.25, heroX: 0, heroZ: 0 });
      await page.evaluate(() => {
        const mgr = window.__capyManager;
        const eng = mgr.capytorioEngine;
        const p = (id, gx, gz, dir = 0) => eng.placeMachine(id, gx, gz, dir);
        // Briar wall fortification line with Vine-Trellis Gate
        for (let x = -8; x <= 8; x++) {
          p(x >= -1 && x <= 1 ? 'gate' : 'stone_wall', x, -2, 0);
        }
        // Botanical Boop Turrets behind wall
        p('gun_turret', -6, 1, 0);
        p('laser_turret', -3, 1, 0);
        p('flamethrower_turret', 0, 1, 0);
        p('laser_turret', 3, 1, 0);
        p('gun_turret', 6, 1, 0);
        // Ammo Sausage-Dog belt + Frog inserters + Mycelium power + Radar + Kennel
        for (let x = -7; x <= 7; x++) p('fast_transport_belt', x, 4, 1);
        p('fast_inserter', -6, 3, 0);
        p('fast_inserter', 6, 3, 0);
        p('radar', -9, 3, 0);
        p('dog_shift_kennel', 10, 2, 0);
        p('substation', 0, 5, 0);
        eng.powerEfficiency = 1.0;
        // Spawn lively Sausage Dog pack approaching from north (-Z)
        const dogCtx = { isTileWater: () => false, isTileSolidForDogs: () => false };
        eng.sausageDogSystem?.spawnTestRaid?.(-4, -6, dogCtx);
        eng.sausageDogSystem?.spawnTestRaid?.(4, -6, dogCtx);
        for (let i = 0; i < 24; i++) eng.step(0.05);
      });
      await waitFrames(page, 4, 8, 0.05);
      savePng('capytorio_sausage_dogs.png', await captureCdpPng(cdp));
    },
  },
  {
    id: 'capytorio_tech_tree',
    label: '275-Node Interactive Visual DAG Tech Tree',
    async run(page, cdp) {
      await resetDiorama(page, { theme: 'bio', planet: 'capys_world', cameraMode: 'oblique', zoomDist: 1.1 });
      await page.getByTestId('capytorio-drawer-tech-btn').click({ force: true });
      await page.getByTestId('capytorio-drawer-tech').waitFor({ state: 'visible', timeout: 8000 });
      const dagBtn = page.getByTestId('capytorio-tech-view-dag');
      if (await dagBtn.isVisible().catch(() => false)) {
        await dagBtn.click({ force: true });
      }
      await page.waitForTimeout(350);
      savePng('capytorio_tech_tree.png', await captureCdpPng(cdp));
      await page.keyboard.press('Escape');
      await page.waitForTimeout(120);
    },
  },
  {
    id: 'capytorio_crafting_menu',
    label: 'Character Inventory and Factorio-Style Crafting Menu',
    async run(page, cdp) {
      await resetDiorama(page, { theme: 'bio', planet: 'capys_world', cameraMode: 'oblique', zoomDist: 1.1 });
      await page.getByTestId('capytorio-drawer-inventory-btn').click({ force: true });
      await page.getByTestId('capytorio-unified-inventory-grid').waitFor({ state: 'visible', timeout: 8000 });
      await page.waitForTimeout(250);
      savePng('capytorio_crafting_menu.png', await captureCdpPng(cdp));
      await page.keyboard.press('Escape');
      await page.waitForTimeout(120);
    },
  },
  {
    id: 'capytorio_stats_graphs',
    label: 'Power and Production Statistics Modal',
    async run(page, cdp) {
      await resetDiorama(page, { theme: 'bio', planet: 'capys_world', cameraMode: 'oblique', zoomDist: 1.1 });
      await page.evaluate(() => {
        const mgr = window.__capyManager;
        const eng = mgr.capytorioEngine;
        eng.placeMachine('solar_panel', -4, -2, 0);
        eng.placeMachine('solar_panel', 0, -2, 0);
        eng.placeMachine('accumulator', 4, -2, 0);
        eng.placeMachine('assembling_machine_2', -2, 3, 0, 'iron_gear_wheel');
        eng.placeMachine('assembling_machine_3', 2, 3, 0, 'electronic_circuit');
        eng.placeMachine('substation', 0, 1, 0);
        for (let i = 0; i < 40; i++) eng.step(0.1);
        mgr.tick(0.05, 0.05);
      });
      await page.keyboard.press('p');
      await page.getByTestId('capytorio-graphs-modal').waitFor({ state: 'visible', timeout: 8000 });
      await page.waitForTimeout(280);
      savePng('capytorio_stats_graphs.png', await captureCdpPng(cdp));
      await page.keyboard.press('Escape');
      await page.waitForTimeout(120);
    },
  },
  {
    id: 'capytorio_lava_world',
    label: 'Bio-World Volcanic Lava World Outpost',
    async run(page, cdp) {
      await resetDiorama(page, { theme: 'bio', planet: 'lava_world', cameraMode: 'oblique', zoomDist: 1.4, heroX: 0, heroZ: 5 });
      await page.evaluate(() => {
        const mgr = window.__capyManager;
        const eng = mgr.capytorioEngine;
        const p = (id, gx, gz, dir = 0) => eng.placeMachine(id, gx, gz, dir);
        p('rocket_silo', 0, -6, 0);
        p('foundry', -9, -1, 0);
        p('foundry', 9, -1, 0);
        p('big_mining_drill', -9, 6, 1);
        p('artillery_turret', 9, 6, 0);
        for (let x = -5; x <= 5; x++) p('turbo_transport_belt', x, 3, 1);
        p('turbo_splitter', 0, 5, 1);
        p('substation', -4, 0, 0);
        p('substation', 4, 0, 0);
        for (const m of eng.machines.values()) {
          m.craftProgress = 0.5;
          if (m.variantItemId === 'rocket_silo') {
            m.siloState = { phase: 'ready', rocketPartsBuilt: 50, launchAnimTimer: 0 };
          }
        }
        eng.powerEfficiency = 1.0;
      });
      await waitFrames(page, 4, 14, 0.05);
      savePng('capytorio_lava_world.png', await captureCdpPng(cdp));
    },
  },
  {
    id: 'capytorio_zappy_world',
    label: 'Bio-World Stormy Zappy World Scrap Outpost',
    async run(page, cdp) {
      await resetDiorama(page, { theme: 'bio', planet: 'zappy_world', cameraMode: 'oblique', zoomDist: 1.35, heroX: 0, heroZ: 4 });
      await page.evaluate(() => {
        const mgr = window.__capyManager;
        const eng = mgr.capytorioEngine;
        const p = (id, gx, gz, dir = 0) => eng.placeMachine(id, gx, gz, dir);
        p('electromagnetic_plant', -6, -3, 0);
        p('electromagnetic_plant', 4, -3, 0);
        p('recycler', -9, 3, 0);
        p('recycler', -5, 3, 0);
        p('lightning_collector', 0, -1, 0);
        p('lightning_rod', -11, -3, 0);
        p('lightning_rod', 10, -3, 0);
        p('tesla_turret', 8, 4, 0);
        for (let x = -2; x <= 4; x += 2) p('accumulator', x, 4, 0);
        for (let x = -7; x <= 4; x++) p('express_transport_belt', x, 1, 1);
        p('substation', 0, 2, 0);
        for (const m of eng.machines.values()) {
          m.craftProgress = 0.55;
          if (m.variantItemId === 'accumulator') m.accumulatorEnergyMj = 4.6;
        }
        eng.powerEfficiency = 1.0;
      });
      await waitFrames(page, 4, 14, 0.05);
      savePng('capytorio_zappy_world.png', await captureCdpPng(cdp));
    },
  },
  {
    id: 'capytorio_swamp_world',
    label: 'Bio-World Living Swamp World Bio-Outpost',
    async run(page, cdp) {
      await resetDiorama(page, { theme: 'bio', planet: 'swamp_world', cameraMode: 'oblique', zoomDist: 1.35, heroX: 0, heroZ: 4 });
      await page.evaluate(() => {
        const mgr = window.__capyManager;
        const eng = mgr.capytorioEngine;
        const p = (id, gx, gz, dir = 0) => eng.placeMachine(id, gx, gz, dir);
        p('agricultural_tower', -8, -4, 0);
        p('agricultural_tower', 8, -4, 0);
        p('biochamber', -4, -1, 0);
        p('biochamber', 0, -1, 0);
        p('biolab', 0, -6, 0);
        p('captive_sausage_dog_kennel', 7, 3, 0);
        p('rocket_turret', -8, 3, 0);
        p('tesla_turret', -3, 5, 0);
        for (let x = -6; x <= 4; x++) p('fast_transport_belt', x, 2, 1);
        p('stack_inserter', -4, 1, 2);
        p('stack_inserter', 0, 1, 2);
        p('substation', 4, -1, 0);
        for (const m of eng.machines.values()) m.craftProgress = 0.55;
        eng.powerEfficiency = 1.0;
      });
      await waitFrames(page, 4, 14, 0.05);
      savePng('capytorio_swamp_world.png', await captureCdpPng(cdp));
    },
  },
  {
    id: 'capytorio_penguin_world',
    label: 'Bio-World Frozen Penguin World Fusion Outpost',
    async run(page, cdp) {
      await resetDiorama(page, { theme: 'bio', planet: 'penguin_world', cameraMode: 'oblique', zoomDist: 1.4, heroX: 0, heroZ: 5 });
      await page.evaluate(() => {
        const mgr = window.__capyManager;
        const eng = mgr.capytorioEngine;
        const p = (id, gx, gz, dir = 0) => eng.placeMachine(id, gx, gz, dir);
        p('fusion_reactor', -6, -4, 0);
        p('fusion_generator', 2, -4, 0);
        p('fusion_generator', 6, -4, 0);
        p('cryogenic_plant', -7, 4, 0);
        p('railgun_turret', 8, 4, 0);
        p('heating_tower', 0, 2, 0);
        for (let x = -8; x <= 8; x++) p('heat_pipe', x, 0, 0);
        for (let x = -4; x <= 6; x++) p('turbo_transport_belt', x, 6, 1);
        p('substation', -1, 5, 0);
        for (const m of eng.machines.values()) {
          m.craftProgress = 0.55;
          m.fuelTimer = 40;
          m.steamSupplyMw = 12.0;
          if (m.variantItemId === 'heating_tower' || m.variantItemId === 'heat_pipe') {
            eng.heatNetwork?.setMachineTemperatureForTest?.(m.id, 650);
          }
        }
        eng.powerEfficiency = 1.0;
      });
      await waitFrames(page, 4, 14, 0.05);
      savePng('capytorio_penguin_world.png', await captureCdpPng(cdp));
    },
  },
  {
    id: 'capytorio_space_platform',
    label: 'Bio-World Orbital Space Platform in Remote View',
    async run(page, cdp) {
      await resetDiorama(page, { theme: 'bio', planet: 'capys_world', cameraMode: 'oblique', zoomDist: 1.35, heroX: 0, heroZ: 0 });
      await page.evaluate(() => {
        const mgr = window.__capyManager;
        const uni = mgr.capytorioUniverse;
        const ctrl = mgr.getCapytorioController?.();
        const rt = ctrl?.runtime ?? mgr.capytorioRuntime;
        const spaceEng = uni?.spacePlatformEngine;
        let platId = uni?.getSpacePlatformSurfaceIds?.()?.[0];
        if (!platId && spaceEng && uni) {
          const capysEngine = uni.getSurfaceEngine?.('capys_world') ?? mgr.capytorioEngine;
          const factoryFn = ctrl?.createPlatformSurfaceEngineFactory
            ? ctrl.createPlatformSurfaceEngineFactory(capysEngine, uni, rt)
            : null;
          if (factoryFn) {
            const created = spaceEng.createPlatformFromStarterPack(
              'capys_world',
              uni,
              factoryFn,
              'Capy Express I',
              mgr.capytorioStepCallbacks
            );
            platId = created?.snapshot?.surfaceId;
          }
        }
        if (platId) {
          mgr.openCapytorioRemoteViewSurface(platId);
          const platEng = uni.getSurfaceEngine(platId);
          if (platEng) {
            platEng.freeBuildMode = true;
            // Expand foundation deck nicely for showcase
            for (let gx = -9; gx <= 9; gx++) {
              for (let gz = -7; gz <= 9; gz++) {
                spaceEng.placeFoundationTile(platId, gx, gz);
              }
            }
            platEng.placeMachine('cargo_bay', -6, -1, 0);
            platEng.placeMachine('cargo_bay', 6, -1, 0);
            platEng.placeMachine('asteroid_collector', -6, -6, 0);
            platEng.placeMachine('asteroid_collector', 6, -6, 0);
            platEng.placeMachine('crusher', -6, 3, 0);
            platEng.placeMachine('solar_panel', 6, 3, 0);
            platEng.placeMachine('thruster', -3, 7, 0);
            platEng.placeMachine('thruster', 3, 7, 0);
            for (const m of platEng.machines.values()) m.craftProgress = 0.5;
            platEng.powerEfficiency = 1.0;
          }
        }
      });
      await waitFrames(page, 4, 14, 0.05);
      savePng('capytorio_space_platform.png', await captureCdpPng(cdp));
      await page.evaluate(() => window.__capyManager?.exitCapytorioRemoteView?.());
    },
  },
  {
    id: 'capytorio_classic_factory',
    label: 'Classic Mechanical Theme — Upgraded Core Factory, Logistics, Power, Combinators & Viaduct Rail',
    async run(page, cdp) {
      await resetDiorama(page, { theme: 'classic', planet: 'capys_world', cameraMode: 'oblique', zoomDist: 1.65, heroX: 0, heroZ: 2 });
      await page.evaluate(() => {
        const mgr = window.__capyManager;
        const eng = mgr.capytorioEngine;
        const p = (id, gx, gz, dir = 0, recipe) => eng.placeMachine(id, gx, gz, dir, recipe);
        // Upgraded Classic Power & Fluids: Boiler (steam puffs), Steam Engine, Pumpjack, Centrifuge, Oil Refinery, Solar, Accumulator
        p('boiler', -11, -5, 0);
        p('steam_engine', -11, -9, 0);
        p('pumpjack', -6, -6, 0);
        p('centrifuge', -2, -6, 0);
        p('oil_refinery', 4, -7, 0);
        p('storage_tank', 9, -6, 0);
        p('solar_panel', 12, -2, 0);
        p('accumulator', 9, -2, 0);
        p('beacon', 1, -1, 0);
        // Tier-distinct Assemblers 1/2/3, Furnaces, Lab, Beeport, 4-Tier Belts + Stack Inserter
        p('assembling_machine_1', -7, -1, 0, 'iron_gear_wheel');
        p('assembling_machine_2', -3, -1, 0, 'electronic_circuit');
        p('assembling_machine_3', 5, -1, 0, 'automation_science_pack');
        p('stone_furnace', -11, -1, 0, 'iron_plate');
        p('steel_furnace', -11, 2, 0, 'iron_plate');
        p('electric_furnace', -7, 3, 0, 'copper_plate');
        p('lab', 9, 2, 0);
        p('beeport', 13, 3, 0);
        for (let x = -4; x <= 4; x++) p('transport_belt', x, 2, 1);
        for (let x = -4; x <= 4; x++) p('fast_transport_belt', x, 3, 1);
        for (let x = -4; x <= 4; x++) p('express_transport_belt', x, 4, 1);
        for (let x = -4; x <= 4; x++) p('turbo_transport_belt', x, 5, 1);
        p('burner_inserter', -4, 1, 2);
        p('bulk_inserter', 0, 1, 2);
        p('stack_inserter', 4, 1, 2);
        // 5 Color-coded Logistic Chests + Wooden Chest + 4 Combinators + Hinged Power Switch + Lamp + Speaker
        p('wooden_chest', -10, 5, 0);
        p('active_provider_chest', -8, 5, 0);
        p('passive_provider_chest', -6, 5, 0);
        p('storage_chest', -8, 6, 0);
        p('buffer_chest', -6, 6, 0);
        p('requester_chest', -10, 6, 0);
        p('constant_combinator', 6, 3, 0);
        p('arithmetic_combinator', 6, 5, 0);
        p('decider_combinator', 8, 5, 0);
        p('selector_combinator', 10, 5, 0);
        p('power_switch', 12, 6, 0);
        p('small_lamp', 7, 2, 0);
        p('programmable_speaker', 10, 2, 0);
        // Ballasted Rail + Viaduct + Crimson Artillery Wagon + Distinct Rail Chain Signal
        const rn = eng.railNetwork;
        for (let x = -16; x <= 14; x += 2) rn.placeRail(x, 8, 4, false, 'straight');
        rn.placeRollingStock('locomotive', 4, 8, false);
        rn.placeRollingStock('fluid_wagon', -2, 8, false);
        rn.placeRollingStock('artillery_wagon', -8, 8, false);
        p('rail_signal', 8, 10, 1);
        p('rail_chain_signal', 11, 10, 1);
        p('substation', 0, -2, 0);
        for (const m of eng.machines.values()) {
          m.fuelTimer = 40;
          m.craftProgress = 0.55;
          m.steamSupplyMw = 5.0;
          if (m.variantItemId === 'accumulator') m.accumulatorEnergyMj = 4.5;
          if (m.variantItemId === 'power_switch') m.powerSwitchClosed = false;
        }
        eng.powerEfficiency = 1.0;
      });
      await waitFrames(page, 4, 14, 0.05);
      savePng('capytorio_classic_factory.png', await captureCdpPng(cdp));
    },
  },
  {
    id: 'capytorio_classic_planets',
    label: 'Classic Mechanical Theme — Upgraded Space Age & Orbital Structures Showcase',
    async run(page, cdp) {
      await resetDiorama(page, { theme: 'classic', planet: 'lava_world', cameraMode: 'oblique', zoomDist: 1.9, heroX: 0, heroZ: 2 });
      await page.evaluate(async () => {
        const mgr = window.__capyManager;
        const ctrl = mgr.getCapytorioController?.();
        // Hydrate all 4 lazy planet model registries so every Space Age building uses its custom 3D model
        for (const pid of ['lava_world', 'zappy_world', 'swamp_world', 'penguin_world']) {
          await ctrl?.ensurePlanetTierAttachedAsync?.(pid);
        }
        const eng = mgr.capytorioEngine;
        const p = (id, gx, gz, dir = 0) => eng.placeMachine(id, gx, gz, dir);
        // Row 1 (North): Lava World + Zappy World
        p('foundry', -12, -6, 0);
        p('big_mining_drill', -5, -6, 0);
        p('electromagnetic_plant', 1, -6, 0);
        p('recycler', 6, -6, 0);
        p('lightning_collector', 11, -6, 0);
        // Row 2 (Mid): Artillery + Orbital Structures + Tesla
        p('artillery_turret', -13, 0, 0);
        p('cargo_bay', -8, 0, 0);
        p('asteroid_collector', -3, 0, 0);
        p('crusher', 2, 0, 0);
        p('thruster', 7, 0, 0);
        p('tesla_turret', 13, 0, 0);
        // Row 3 (South-Mid): Swamp World + Cryogenic Plant + Rocket Turret
        p('agricultural_tower', -12, 5, 0);
        p('biochamber', -7, 5, 0);
        p('biolab', -2, 5, 0);
        p('cryogenic_plant', 5, 5, 0);
        p('rocket_turret', 12, 5, 0);
        // Row 4 (South): Penguin Fusion + Railgun + Glass-Domed Space Platform Hub
        p('fusion_reactor', -10, 10, 0);
        p('fusion_generator', -3, 10, 0);
        p('railgun_turret', 2, 10, 0);
        p('space_platform_hub', 9, 10, 0);
        for (const m of eng.machines.values()) {
          m.craftProgress = 0.55;
          m.fuelTimer = 40;
          m.steamSupplyMw = 10.0;
        }
        eng.powerEfficiency = 1.0;
      });
      await waitFrames(page, 4, 14, 0.05);
      savePng('capytorio_classic_planets.png', await captureCdpPng(cdp));
    },
  },
];

async function run() {
  const { onlySet, listOnly } = parseArgs(process.argv);
  if (listOnly) {
    console.log('Available Capytorio gallery scenes:');
    for (const s of ALL_SCENES) console.log(`  - ${s.id}: ${s.label}`);
    process.exit(0);
  }
  const scenes = onlySet ? ALL_SCENES.filter((s) => onlySet.has(s.id)) : ALL_SCENES;
  if (scenes.length === 0) {
    console.error('[FAIL] No matching scene IDs. Run with --list to see valid names.');
    process.exit(1);
  }

  const executablePath = resolveBrowserExecutable();
  console.log(
    `[Capytorio Gallery] Capturing ${scenes.length} scene(s) against ${BASE_URL}` +
      (executablePath ? ` using ${executablePath}` : '')
  );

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

  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);

    await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 30000 });
    await page.getByTestId('unified-top-bar').waitFor({ state: 'visible', timeout: 15000 });

    // Enter Capytorio mode once so all lazy 3D/Bio/Classic modules hydrate cleanly
    await page.evaluate(async () => {
      const mgr = window.__capyManager;
      if (!mgr) throw new Error('window.__capyManager missing');
      mgr.stats.unlockedModes = ['sanctuary', 'spore', 'capytorio', 'runner', 'fallguys'];
      mgr.setCosmicStage('playing');
      mgr.switchMode('capytorio', false);
      await mgr.ensureCapytorioLoaded();
      for (let i = 0; i < 8; i++) mgr.tick(0.05, 0.05);
    });
    await page.waitForTimeout(300);

    for (const scene of scenes) {
      console.log(`[SCENE] ${scene.id} — ${scene.label}`);
      await scene.run(page, cdp);
    }

    console.log(`[SUCCESS] Captured ${scenes.length} Capytorio gallery PNG(s) into ${OUT_DIR}`);
  } finally {
    await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 1500))]);
  }
  process.exit(0);
}

run().catch((err) => {
  console.error('[FAIL]', err);
  process.exit(1);
});
