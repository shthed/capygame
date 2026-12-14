import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  CAPYTORIO_MAP_PRESETS,
  DEFAULT_CAPYTORIO_MAP_GEN_CONFIG,
  FACTORIO_RESOURCE_IDS,
  areCapytorioMapGenConfigsEqual,
  cloneCapytorioMapGenConfig,
  computeCrc32,
  createCapytorioMapPreset,
  decodeFactorioMapExchangeString,
  encodeFactorioMapExchangeString,
  sanitizeCapytorioMapGenConfig,
  type ApplyCapytorioMapGenOptions,
  type CapytorioMapGenConfig,
} from '../core/CapytorioMapExchangeCodec';
import {
  bakeCapytorioGameplayChunkForWorker,
  getActiveCapytorioMapGen,
  getActiveCapytorioPlanet,
  getCapytorioChunkCliffTileIndices,
  getCapytorioMapGenRevision,
  getFactorioMapGenDiagnostics,
  getOrBakeCapytorioClipmapChunkRGBA,
  hasCachedCapytorioGameplayChunk,
  injectPrebakedCapytorioGameplayChunk,
  renderCapytorioPlanetPreviewRgba,
  resetActiveCapytorioMapGenToDefault,
  sampleCapytorioBaseResource,
  sampleCapytorioTerrainDetail,
  sampleCapytorioTreeAt,
  sampleCapytorioTreeDetail,
  setActiveCapytorioMapGen,
  setActiveCapytorioPlanet,
} from './CapytorioTerrainGen';
import {
  WORLDGEN_SLIDER_DEBOUNCE_MS,
  createWorldGenActiveSyncState,
  createWorldGenSliderDebouncer,
  recordWorldGenSelfApply,
  reconcileWorldGenActiveProp,
  type WorldGenTimerHandle,
} from '../ui/CapytorioWorldGenSync';
import {
  CAPYTORIO_CLIPMAP_RINGS,
  CAPYTORIO_CLIPMAP_RINGS_ULTRA,
  CAPYTORIO_CLOUD_LOWER_Y,
  CAPYTORIO_CLOUD_UPPER_Y,
  CAPYTORIO_PLANET_GLOBE_ACTIVATE_M,
  computeContiguousBakedRadiusUv,
  createCapytorioAltitudeLodState,
  evaluateCapytorioAltitudeLod,
  evaluateClipmapRingAlpha,
  getCapytorioMachineProxyColorHex,
  getCapytorioMachineProxyFootprintInset,
  getCapytorioMachineProxyHeight,
  computeProjectionPixelsPerMeterAt1m,
  resolveCapytorioClipmapRings,
  resolveEffectiveCapytorioTerrainQuality,
} from './CapytorioOrbitalLodMath';
import {
  CAPYTORIO_MAX_VIEW_RADIUS_TILES,
  computeCapytorioVisibleTileRadius,
  createCapytorioAdaptiveLodState,
  resolveCapytorioTargetFps,
  snapDisplayRefreshRateHz,
  stepCapytorioAdaptiveLod,
} from '../render/CapytorioAdaptiveLod';
import { DEFAULT_CAPYTORIO_LOD_SETTINGS } from '../../types';
import {
  bakeCapytorioMacroClipmapChunkRGBA,
  bakeNauvisOrbitalPyramidLevel,
  bakeNauvisPlanetEquirectangularMap,
  bakePlanetEquirectangularMap,
} from './CapytorioMacroTerrainKernel';
import {
  CAPYTORIO_PLANET_IDS,
  type CapytorioPlanetId,
} from '../../engine/OrbitalFlightPhysics';
import {
  CapytorioTerrainWorkerBridge,
  renderCapytorioPlanetPreviewRgbaAsync,
} from './CapytorioTerrainWorkerBridge';
import { CapytorioPlanetarySurfaceLayer } from './CapytorioPlanetarySurfaceLayer';
import { SeamlessUniverseSimulator } from '@universe/SeamlessUniverseSimulator';
import * as THREE from 'three';
import { sanitizeCapytorioStateShallow } from '../CapytorioStateGuard';
import {
  CapytorioFactoryEngine,
  sanitizeCapytorioState,
} from '../sim/CapytorioFactoryEngine';
import {
  CAPYTORIO_FUEL_ENERGY_MJ,
  CAPYTORIO_RECIPES,
  getCapytorioLegacyGeneratorFuelDurationSec,
} from '../core/CapytorioData';
import { Capytorio3DRenderer } from '../render/CapytorioMeshBuilder';

function buildSyntheticFactorio11ExchangeString(seed: number): string {
  const chunks: Buffer[] = [];
  const pushU8 = (v: number) => chunks.push(Buffer.from([v & 0xff]));
  const pushBool = (v: boolean) => pushU8(v ? 1 : 0);
  const pushU16 = (v: number) => {
    const b = Buffer.alloc(2);
    b.writeUInt16LE(v, 0);
    chunks.push(b);
  };
  const pushI16 = (v: number) => {
    const b = Buffer.alloc(2);
    b.writeInt16LE(v, 0);
    chunks.push(b);
  };
  const pushU32 = (v: number) => {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(v >>> 0, 0);
    chunks.push(b);
  };
  const pushF32 = (v: number) => {
    const b = Buffer.alloc(4);
    b.writeFloatLE(v, 0);
    chunks.push(b);
  };
  const pushF64 = (v: number) => {
    const b = Buffer.alloc(8);
    b.writeDoubleLE(v, 0);
    chunks.push(b);
  };
  const pushStr = (s: string) => {
    const sb = Buffer.from(s, 'utf8');
    pushU8(sb.length);
    chunks.push(sb);
  };

  // Version 1.1.110.0 + version_extra
  pushU16(1);
  pushU16(1);
  pushU16(110);
  pushU16(0);
  pushU8(0);

  // terrain_segmentation, water
  pushF32(1.5);
  pushF32(2.0);

  // autoplace_controls (1 entry: iron-ore)
  pushU8(1);
  pushStr('iron-ore');
  pushF32(0.5);
  pushF32(2.5);
  pushF32(3.0);

  // autoplace_settings (0)
  pushU8(0);
  // default_enable_all_autoplace_controls
  pushBool(true);
  // seed, width, height
  pushU32(seed);
  pushU32(0);
  pushU32(0);
  // area_to_generate_at_start (2 delta pos + 4 extra bytes)
  pushI16(0);
  pushI16(0);
  pushI16(0);
  pushI16(0);
  chunks.push(Buffer.from([0, 0, 1, 0x80]));
  // starting_area, peaceful_mode
  pushF32(1.5);
  pushBool(false);
  // starting_points (0)
  pushU8(0);
  // property_expression_names (2 entries: legacy 1.1 keys)
  pushU8(2);
  pushStr('elevation');
  pushStr('0_17-island');
  pushStr('control-setting:moisture:bias');
  pushStr('-0.25');
  // cliff_settings (1.1)
  pushStr('cliff');
  pushF32(10);
  pushF32(40);
  pushF32(1);

  // map_settings (1.1): 12 pollution + 8 steering + 4 evolution + 13 expansion + 13 unit_group + 33 path_finder = 83 optional booleans (all false)
  for (let i = 0; i < 83; i++) pushBool(false);
  // bare: max_failed_behavior_count (u32) + difficulty_settings (u8, u8, f64, u8)
  pushU32(3);
  pushU8(0);
  pushU8(0);
  pushF64(1.0);
  pushU8(0);

  const body = Buffer.concat(chunks);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32LE(computeCrc32(body), 0);
  const compressed = zlib.deflateSync(Buffer.concat([body, crcBuf]));
  return `>>>${compressed.toString('base64')}<<<`;
}

test('CapytorioMapExchangeCodec: round-trips custom v2.0 exchange strings, imports v1.1 & numeric seeds, and rejects corrupted strings', async () => {
  const custom = createCapytorioMapPreset('desert_frontier', 13379001);
  custom.preset = 'custom';
  custom.mapType = 'island';
  custom.waterScale = 1.4;
  custom.waterCoverage = 0.85;
  custom.startingArea = 1.75;
  custom.moistureScale = 1.2;
  custom.moistureBias = -0.32;
  custom.auxScale = 0.9;
  custom.auxBias = 0.28;
  custom.treesFrequency = 0.75;
  custom.treesSize = 0.5;
  custom.resources.iron_ore = { frequency: 0.5, size: 2.0, richness: 2.5 };
  custom.resources.crude_oil = { frequency: 1.5, size: 1.75, richness: 3.0 };
  custom.resources.uranium_ore = { frequency: 1.0, size: 0, richness: 1.5 };

  const encoded = await encodeFactorioMapExchangeString(custom);
  assert.ok(encoded.startsWith('>>>') && encoded.endsWith('<<<'), 'Valid Factorio wrapper');

  const decoded = await decodeFactorioMapExchangeString(encoded);
  assert.equal(decoded.ok, true, `Expected clean decode, got error: ${decoded.error}`);
  assert.ok(decoded.config);
  assert.match(decoded.sourceVersion ?? '', /^Factorio 2\.0\./);

  const cfg = decoded.config!;
  assert.equal(cfg.seed, 13379001);
  assert.equal(cfg.mapType, 'island');
  assert.ok(Math.abs(cfg.waterScale - 1.4) < 1e-3);
  assert.ok(Math.abs(cfg.waterCoverage - 0.85) < 1e-3);
  assert.ok(Math.abs(cfg.startingArea - 1.75) < 1e-3);
  assert.ok(Math.abs(cfg.moistureBias - -0.32) < 1e-3);
  assert.ok(Math.abs(cfg.auxBias - 0.28) < 1e-3);
  assert.ok(Math.abs(cfg.treesSize - 0.5) < 1e-3);
  assert.ok(Math.abs(cfg.resources.iron_ore.richness - 2.5) < 1e-3);
  assert.ok(Math.abs(cfg.resources.crude_oil.richness - 3.0) < 1e-3);
  assert.equal(cfg.resources.uranium_ore.size, 0, 'Disabled resource size=0 preserved');

  // Factorio 1.1 exchange string import + migration
  const str11 = buildSyntheticFactorio11ExchangeString(777555);
  const res11 = await decodeFactorioMapExchangeString(str11);
  assert.equal(res11.ok, true, `Factorio 1.1 decode failed: ${res11.error}`);
  assert.equal(res11.sourceVersion, 'Factorio 1.1.110');
  assert.equal(res11.config?.seed, 777555);
  assert.equal(res11.config?.mapType, 'island');
  assert.ok(Math.abs((res11.config?.waterScale ?? 0) - 1.5) < 1e-3);
  assert.ok(Math.abs((res11.config?.waterCoverage ?? 0) - 2.0) < 1e-3);
  assert.ok(Math.abs((res11.config?.moistureBias ?? 0) - -0.25) < 1e-3);
  assert.ok(Math.abs((res11.config?.resources.iron_ore.richness ?? 0) - 3.0) < 1e-3);

  // Numeric seed shorthand
  const numRes = await decodeFactorioMapExchangeString('987654321');
  assert.equal(numRes.ok, true);
  assert.equal(numRes.sourceVersion, 'Numeric Seed');
  assert.equal(numRes.config?.seed, 987654321);

  // Error cases: empty, bad wrapper, invalid Base64, tampered CRC
  assert.equal((await decodeFactorioMapExchangeString('')).ok, false);
  assert.equal((await decodeFactorioMapExchangeString('not-a-map-string')).ok, false);
  assert.equal((await decodeFactorioMapExchangeString('>>>!!!invalid!!!<<<')).ok, false);

  const tamperedBody = encoded.slice(3, -3);
  const mid = Math.floor(tamperedBody.length / 2);
  const flippedChar = tamperedBody[mid] === 'A' ? 'B' : 'A';
  const corrupted = `>>>${tamperedBody.slice(0, mid)}${flippedChar}${tamperedBody.slice(mid + 1)}<<<`;
  const corruptRes = await decodeFactorioMapExchangeString(corrupted);
  assert.equal(corruptRes.ok, false, 'Corrupted exchange string must fail cleanly');
});

test('CapytorioTerrainGen (factorio-mapgen): deterministic Capys World tiles, Island & Desert presets, trees, water exclusion, and all 6 Factorio resources', () => {
  try {
    assert.equal(CAPYTORIO_MAP_PRESETS.length, 5);

    // 1. Default Capys World determinism + genuine Factorio tile prototypes + all 6 resources + trees
    resetActiveCapytorioMapGenToDefault();
    const diag = getFactorioMapGenDiagnostics();
    assert.ok(diag.tileCount >= 21, `Expected all 21 Capys World tile prototypes, got ${diag.tileCount}`);

    const foundResources = new Set<string>();
    const foundTreeStyles = new Set<number>();
    let waterTiles = 0;
    let treeTiles = 0;
    // Scan genuine Capys World starting + mid-frontier ring (crude-oil & uranium spawn outside starting area ~180..480 tiles)
    for (let gx = -128; gx <= 128; gx += 2) {
      for (let gz = -128; gz <= 128; gz += 2) {
        const t = sampleCapytorioTerrainDetail(gx, gz);
        const r = sampleCapytorioBaseResource(gx, gz);
        if (t.isWater) {
          waterTiles++;
          assert.equal(r, null, `No resource may spawn on water tile (${gx},${gz})`);
          assert.equal(sampleCapytorioTreeAt(gx, gz), false, `No tree on water tile (${gx},${gz})`);
        }
        if (r) foundResources.add(r.resource);
        const td = sampleCapytorioTreeDetail(gx, gz);
        if (td.hasTree) {
          treeTiles++;
          foundTreeStyles.add(td.style);
          assert.ok(td.offsetX >= -0.5 && td.offsetX <= 0.5);
          assert.ok(td.offsetZ >= -0.5 && td.offsetZ <= 0.5);
        }
      }
    }
    // Verify outer frontier spawns genuine crude-oil & uranium-ore (exact Capys World spot-noise radius)
    for (let gx = -480; gx <= 480 && (foundResources.size < 6); gx += 3) {
      for (let gz = -480; gz <= 480 && (foundResources.size < 6); gz += 3) {
        if (Math.abs(gx) < 280 && Math.abs(gz) < 280) continue;
        const r = sampleCapytorioBaseResource(gx, gz);
        if (r) foundResources.add(r.resource);
      }
    }
    // Crude oil wells are 1x1 tiles, so scan one outer frontier strip at step 1 if stride-3 stepped over them
    if (!foundResources.has('crude_oil')) {
      for (let gx = -480; gx <= 480 && !foundResources.has('crude_oil'); gx++) {
        for (let gz = -480; gz <= 480 && !foundResources.has('crude_oil'); gz++) {
          if (Math.abs(gx) < 260 && Math.abs(gz) < 260) continue;
          const r = sampleCapytorioBaseResource(gx, gz);
          if (r?.resource === 'crude_oil') foundResources.add('crude_oil');
        }
      }
    }
    assert.ok(waterTiles > 100, 'Default Capys World world includes water basins');
    assert.ok(treeTiles > 200, `Default Capys World world includes genuine forests, got ${treeTiles}`);
    assert.ok(foundTreeStyles.size >= 2, 'Capys World generates multiple Factorio tree species styles');
    for (const id of FACTORIO_RESOURCE_IDS) {
      assert.equal(foundResources.has(id), true, `Expected Factorio resource "${id}" to spawn`);
    }

    // 2. Different seed changes terrain deterministically and produces all 4 starter resources
    const revBefore = getCapytorioMapGenRevision();
    const altSeedCfg = createCapytorioMapPreset('default', 99887766);
    setActiveCapytorioMapGen(altSeedCfg);
    assert.equal(getCapytorioMapGenRevision(), revBefore + 1);
    const sampleA = sampleCapytorioTerrainDetail(32, -28).factorioTileName;
    setActiveCapytorioMapGen(altSeedCfg);
    assert.equal(sampleCapytorioTerrainDetail(32, -28).factorioTileName, sampleA);

    const customStarterFound = new Set<string>();
    for (let gx = -128; gx <= 128; gx += 2) {
      for (let gz = -128; gz <= 128; gz += 2) {
        const res = sampleCapytorioBaseResource(gx, gz);
        if (res) customStarterFound.add(res.resource);
      }
    }
    for (const starter of ['iron_ore', 'copper_ore', 'coal', 'stone']) {
      assert.equal(
        customStarterFound.has(starter),
        true,
        `Custom seed must guarantee Capys World starter patch for ${starter}`
      );
    }

    // 3. Island preset (elevation_island) surrounds dry central continent with deep ocean
    setActiveCapytorioMapGen(createCapytorioMapPreset('island', 54321));
    assert.equal(sampleCapytorioTerrainDetail(0, 0).isWater, false, 'Island center is dry');
    let outerOceanCount = 0;
    for (let deg = 0; deg < 360; deg += 15) {
      const rad = (deg * Math.PI) / 180;
      const gx = Math.round(Math.cos(rad) * 1280);
      const gz = Math.round(Math.sin(rad) * 1280);
      if (sampleCapytorioTerrainDetail(gx, gz).isWater) outerOceanCount++;
    }
    assert.ok(outerOceanCount >= 22, `Island outer ring should be ocean, got ${outerOceanCount}/24`);

    // 4. Desert Frontier preset shifts Capys World moisture/aux toward arid terrain
    setActiveCapytorioMapGen(createCapytorioMapPreset('desert_frontier', 54321));
    let aridCount = 0;
    let lushCount = 0;
    for (let gx = -96; gx <= 96; gx += 4) {
      for (let gz = -96; gz <= 96; gz += 4) {
        const t = sampleCapytorioTerrainDetail(gx, gz);
        if (t.type === 'red_desert' || t.type === 'sand' || t.type === 'dirt') aridCount++;
        if (t.type === 'lush_grass') lushCount++;
      }
    }
    assert.ok(aridCount > lushCount * 3, `Desert Frontier should be arid (${aridCount} arid vs ${lushCount} lush)`);

    // 5. Setting resource size=0 disables that resource completely in factorio-mapgen
    const noIron = createCapytorioMapPreset('default', 421337);
    noIron.resources.iron_ore.size = 0;
    setActiveCapytorioMapGen(noIron);
    for (let gx = -128; gx <= 128; gx += 2) {
      for (let gz = -128; gz <= 128; gz += 2) {
        assert.notEqual(
          sampleCapytorioBaseResource(gx, gz)?.resource,
          'iron_ore',
          'size=0 must disable iron_ore in factorio-mapgen'
        );
      }
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioAdaptiveLod: full unrestricted view distance at healthy FPS, 6-tier progressive shedding on low FPS, high-refresh targets, and clean recovery', () => {
  const lod = createCapytorioAdaptiveLodState();
  // Default: unrestricted max distance (168 tiles at zoomed-out view), full shadows, fruits & dog paws
  assert.equal(lod.qualityTier, 0);
  assert.equal(lod.viewDistanceScale, 1.0);
  assert.equal(lod.enableTreeFruits, true);
  assert.equal(lod.enableTreeShadows, true);
  assert.equal(lod.enableDogIntermediatePaws, true);
  assert.equal(computeCapytorioVisibleTileRadius(240, lod), CAPYTORIO_MAX_VIEW_RADIUS_TILES);

  // Refresh-rate bucket snapping and target FPS resolution
  assert.equal(snapDisplayRefreshRateHz(59.94), 60);
  assert.equal(snapDisplayRefreshRateHz(119.8), 120);
  assert.equal(snapDisplayRefreshRateHz(143.9), 144);
  assert.equal(snapDisplayRefreshRateHz(165.2), 165);
  assert.equal(resolveCapytorioTargetFps('auto', 143.8), 144);
  assert.equal(resolveCapytorioTargetFps(120, 60), 120);
  assert.equal(resolveCapytorioTargetFps(undefined, 60), 60);

  // Healthy 60 FPS for 3 seconds must NEVER reduce quality or view distance
  for (let i = 0; i < 180; i++) {
    stepCapytorioAdaptiveLod(lod, 1 / 60);
  }
  assert.equal(lod.qualityTier, 0, 'Healthy 60 FPS never degrades quality');
  assert.equal(lod.viewDistanceScale, 1.0);

  // Sustained low FPS (20 FPS) steps down progressively: fruits/shadows/paws -> terrain -> wires -> belts/items -> machines -> dogs/rails
  let sawTier1 = false;
  let sawTier3 = false;
  for (let i = 0; i < 120; i++) {
    stepCapytorioAdaptiveLod(lod, 1 / 20);
    const tier: number = lod.qualityTier;
    if (tier === 1) {
      sawTier1 = true;
      assert.equal(lod.enableTreeFruits, false);
      assert.equal(lod.enableTreeShadows, false);
      assert.equal(lod.enableDogIntermediatePaws, false);
      assert.equal(lod.machinesScale, 1.0, 'Tier 1 keeps factory models at 100%');
      assert.equal(lod.dogsRailsScale, 1.0, 'Tier 1 keeps sausage dogs at 100%');
    }
    if (tier === 3) {
      sawTier3 = true;
      assert.ok(lod.wiresPipesScale < 1.0, 'Tier 3 trims wires/pipes');
      assert.equal(lod.beltsItemsScale, 1.0, 'Tier 3 still keeps belt items at 100%');
    }
  }
  assert.ok(sawTier1, 'Progressive governor must pass through Tier 1 first');
  assert.ok(sawTier3, 'Progressive governor must pass through Tier 3 before trimming belts/machines');
  assert.ok(lod.qualityTier >= 5, `Sustained 20 FPS degrades to deep relief (tier ${lod.qualityTier})`);
  assert.ok(lod.viewDistanceScale < 1.0);
  assert.ok(computeCapytorioVisibleTileRadius(240, lod) < CAPYTORIO_MAX_VIEW_RADIUS_TILES);

  // Disabling dynamicFpsScaling immediately restores and locks Tier 0 even at 20 FPS
  stepCapytorioAdaptiveLod(lod, 1 / 20, { dynamicFpsScaling: false, targetFps: 60 });
  assert.equal(lod.qualityTier, 0, 'Disabling dynamicFpsScaling restores Tier 0 immediately');
  for (let i = 0; i < 60; i++) {
    stepCapytorioAdaptiveLod(lod, 1 / 20, { dynamicFpsScaling: false, targetFps: 60 });
  }
  assert.equal(lod.qualityTier, 0, 'Dynamic FPS OFF keeps Tier 0 locked under low FPS');

  // Re-enabling dynamicFpsScaling at 120 Hz target degrades when running at 80 FPS
  const hiRefreshLod = createCapytorioAdaptiveLodState();
  for (let i = 0; i < 200; i++) {
    stepCapytorioAdaptiveLod(hiRefreshLod, 1 / 80, {
      dynamicFpsScaling: true,
      targetFps: 'auto',
      detectedRefreshHz: 120,
    });
  }
  assert.equal(hiRefreshLod.effectiveTargetFps, 120);
  assert.ok(hiRefreshLod.qualityTier >= 1, '80 FPS under 120 Hz auto target triggers adaptive shedding');

  // Sustained recovery at 60 FPS brings quality & view distance all the way back to full tier 0
  for (let i = 0; i < 120; i++) {
    stepCapytorioAdaptiveLod(lod, 1 / 20, { dynamicFpsScaling: true, targetFps: 60 });
  }
  assert.ok(lod.qualityTier >= 3);
  for (let i = 0; i < 700; i++) {
    stepCapytorioAdaptiveLod(lod, 1 / 60, { dynamicFpsScaling: true, targetFps: 60 });
  }
  assert.equal(lod.qualityTier, 0, 'Sustained 60 FPS recovers full quality tier 0');
  assert.equal(lod.viewDistanceScale, 1.0);
  assert.equal(lod.enableTreeFruits, true);
  assert.equal(lod.enableTreeShadows, true);
  assert.equal(lod.enableDogIntermediatePaws, true);
});

test('CapytorioFactoryEngine: Pumpjack oil extraction, Uranium & Oil recipes/fuels, v3 mapGen persistence, and legacy v1 save removal', async () => {
  try {
    // Use high oil/uranium frequency seed so test locates both wells quickly without scanning 1M tiles
    const testCfg = createCapytorioMapPreset('rich_resources', 421337);
    testCfg.startingArea = 0.25;
    testCfg.resources.crude_oil.frequency = 4;
    testCfg.resources.crude_oil.size = 4;
    testCfg.resources.uranium_ore.frequency = 4;
    testCfg.resources.uranium_ore.size = 4;
    const engine = new CapytorioFactoryEngine();
    engine.applyMapGenConfig(testCfg);

    let oilTile: [number, number] | null = null;
    let uraniumTile: [number, number] | null = null;
    let ironTile: [number, number] | null = null;
    for (let gx = -260; gx <= 260 && (!oilTile || !uraniumTile || !ironTile); gx++) {
      for (let gz = -260; gz <= 260 && (!oilTile || !uraniumTile || !ironTile); gz++) {
        const res = sampleCapytorioBaseResource(gx, gz);
        if (!oilTile && res?.resource === 'crude_oil') oilTile = [gx, gz];
        if (!uraniumTile && res?.resource === 'uranium_ore') uraniumTile = [gx, gz];
        if (!ironTile && res?.resource === 'iron_ore') ironTile = [gx, gz];
      }
    }
    assert.ok(oilTile, 'Found crude_oil well on Capys World map');
    assert.ok(uraniumTile, 'Found uranium_ore deposit on Capys World map');
    assert.ok(ironTile, 'Found iron_ore deposit on Capys World map');

    // Pumpjack cannot be placed on solid iron ore or empty ground
    engine.addPocketItem('pumpjack', 4);
    assert.equal(engine.placeMachine('pumpjack', 0, 0, 0).ok, false, 'Pumpjack rejected on empty ground');
    assert.equal(
      engine.placeMachine('pumpjack', ironTile![0], ironTile![1], 0).ok,
      false,
      'Pumpjack rejected on iron_ore'
    );

    // Standard mining drill cannot be placed on crude_oil
    const [oilX, oilZ] = oilTile!;
    // Find a valid dry 3x3 footprint covering (oilX, oilZ)
    let pumpAnchor: [number, number] | null = null;
    for (let ox = -2; ox <= 0 && !pumpAnchor; ox++) {
      for (let oz = -2; oz <= 0 && !pumpAnchor; oz++) {
        let dry3x3 = true;
        for (let dx = 0; dx < 3 && dry3x3; dx++) {
          for (let dz = 0; dz < 3 && dry3x3; dz++) {
            if (sampleCapytorioTerrainDetail(oilX + ox + dx, oilZ + oz + dz).isWater) dry3x3 = false;
          }
        }
        if (dry3x3) pumpAnchor = [oilX + ox, oilZ + oz];
      }
    }
    assert.ok(pumpAnchor, 'Found dry 3x3 footprint for pumpjack');
    const [px, pz] = pumpAnchor!;

    const drillOnOil = engine.placeMachine('electric_mining_drill', px, pz, 0);
    assert.equal(drillOnOil.ok, false, 'Standard mining drill rejected on crude_oil');
    assert.match(drillOnOil.reason ?? '', /pumpjack/i);

    const pumpRes = engine.placeMachine('pumpjack', px, pz, 0);
    assert.equal(pumpRes.ok, true, `Pumpjack should place on crude_oil: ${pumpRes.reason}`);

    // Power the oil outpost with a local Steam Engine (3x5) + Substation on dry ground near the Pumpjack
    let genX = 0;
    let genZ = 0;
    let foundGenSpot = false;
    for (let dxSearch = -8; dxSearch <= 8 && !foundGenSpot; dxSearch++) {
      for (let dzSearch = -8; dzSearch <= 8 && !foundGenSpot; dzSearch++) {
        const gx = px + dxSearch;
        const gz = pz + dzSearch;
        let ok3x5 = true;
        for (let dx = 0; dx < 3 && ok3x5; dx++) {
          for (let dz = 0; dz < 5 && ok3x5; dz++) {
            if (
              sampleCapytorioTerrainDetail(gx + dx, gz + dz).isWater ||
              engine.getMachineAt(gx + dx, gz + dz)
            ) {
              ok3x5 = false;
            }
          }
        }
        if (ok3x5) {
          genX = gx;
          genZ = gz;
          foundGenSpot = true;
        }
      }
    }
    assert.equal(foundGenSpot, true, 'Found dry 3x5 spot near oil well for steam engine');
    const genPlace = engine.placeMachine('steam_engine', genX, genZ, 0);
    assert.equal(genPlace.ok, true, `Steam engine placement failed: ${genPlace.reason}`);
    engine.addPocketItem('substation', 1);
    let polePlaced = false;
    for (let dxSearch = -5; dxSearch <= 5 && !polePlaced; dxSearch++) {
      for (let dzSearch = -5; dzSearch <= 5 && !polePlaced; dzSearch++) {
        const subX = px + dxSearch;
        const subZ = pz + dzSearch;
        if (engine.placeMachine('substation', subX, subZ, 0).ok) {
          polePlaced = true;
        }
      }
    }
    assert.equal(polePlaced, true, 'Placed Substation to power the oil outpost');
    engine.insertPocketFuelToGenerator(genX, genZ, 4);
    for (let i = 0; i < 120; i++) engine.step(0.05);
    const pumpMachine = engine.getMachineAt(px, pz)!;
    const pumpSnaps = engine.fluidNetwork.getMachineFluidSnapshots(pumpMachine.id);
    assert.ok(
      pumpSnaps[0]?.fluidId === 'crude_oil' && (pumpSnaps[0]?.amount ?? 0) >= 1,
      'Pumpjack extracts fluid crude_oil into its output fluidbox'
    );

    // Verify full Factorio Oil & Uranium recipes and high-energy fuel burn times
    assert.ok(CAPYTORIO_RECIPES.some((r) => r.id === 'pumpjack'));
    assert.ok(CAPYTORIO_RECIPES.some((r) => r.id === 'centrifuge'));
    assert.ok(CAPYTORIO_RECIPES.some((r) => r.id === 'basic_oil_processing'));
    assert.ok(CAPYTORIO_RECIPES.some((r) => r.id === 'solid_fuel_from_petroleum_gas'));
    assert.ok(CAPYTORIO_RECIPES.some((r) => r.id === 'uranium_processing'));
    assert.ok(CAPYTORIO_RECIPES.some((r) => r.id === 'uranium_fuel_cell'));
    assert.ok(CAPYTORIO_FUEL_ENERGY_MJ.solid_fuel > CAPYTORIO_FUEL_ENERGY_MJ.coal);
    assert.ok(
      getCapytorioLegacyGeneratorFuelDurationSec('uranium_fuel_cell') >
        getCapytorioLegacyGeneratorFuelDurationSec('solid_fuel')
    );
    assert.equal(CAPYTORIO_FUEL_ENERGY_MJ.wood, CAPYTORIO_FUEL_ENERGY_MJ.coal * 0.5);

    // Steam engine burns uranium_fuel_cell for extended duration
    engine.addPocketItem('uranium_fuel_cell', 2);
    const gen = engine.getMachineAt(genX, genZ)!;
    gen.fuelTimer = 0;
    gen.inputBuffer = { uranium_fuel_cell: 1 };
    engine.step(0.1);
    assert.ok(gen.fuelTimer > 40, `Expected extended uranium fuel cell burn timer, got ${gen.fuelTimer}`);

    // Legacy v1, v2, v3, and v4 saves are cleanly dropped (no legacy migration)
    const legacyV1 = {
      version: 1,
      score: 500,
      machines: [{ id: 1, type: 'belt', gx: 0, gz: 0, dir: 1 }],
    };
    assert.equal(sanitizeCapytorioStateShallow(legacyV1), undefined, 'Shallow guard drops v1 saves');
    assert.equal(sanitizeCapytorioState(legacyV1), undefined, 'Full serializer drops v1 saves');

    const customMap: CapytorioMapGenConfig = createCapytorioMapPreset('rail_world', 654321);
    const legacyV2 = {
      version: 2,
      score: 500,
      mapGen: customMap,
      machines: [{ id: 1, type: 'belt', gx: 0, gz: 0, dir: 1 }],
    };
    assert.equal(sanitizeCapytorioStateShallow(legacyV2), undefined, 'Shallow guard drops legacy v2 saves');
    assert.equal(sanitizeCapytorioState(legacyV2), undefined, 'Full serializer drops legacy v2 saves');

    const legacyV4 = {
      version: 4,
      score: 500,
      mapGen: customMap,
      machines: [{ id: 1, type: 'belt', gx: 0, gz: 0, dir: 1 }],
    };
    assert.equal(sanitizeCapytorioStateShallow(legacyV4), undefined, 'Shallow guard drops legacy v4 saves');
    assert.equal(sanitizeCapytorioState(legacyV4), undefined, 'Full serializer drops legacy v4 saves');

    // v5 save persists mapGen and restores it cleanly on hydration + updates 3D renderer immediately
    const rev0 = getCapytorioMapGenRevision();
    engine.applyMapGenConfig(customMap, true);
    assert.equal(engine.machines.size, 0, 'applyMapGenConfig(..., true) starts a fresh factory');
    assert.equal(engine.getMapGenConfig().seed, 654321);
    assert.equal(engine.getMapGenConfig().preset, 'rail_world');
    assert.ok(getCapytorioMapGenRevision() > rev0);

    const savedEnv = engine.serialize();
    assert.equal(savedEnv.format, 'capytorio-save-envelope');
    assert.equal(savedEnv.schemaVersion, 2);
    assert.equal(savedEnv.surfaces.capys_world.mapGen?.seed, 654321);
    assert.equal(savedEnv.surfaces.capys_world.mapGen?.preset, 'rail_world');
    assert.ok(sanitizeCapytorioStateShallow(savedEnv), 'Shallow guard accepts Envelope v1 saves');
    const legacyV7 = {
      version: 7,
      mapGen: savedEnv.surfaces.capys_world.mapGen,
      machines: [],
      pocketItems: {},
      unlockedTechs: [],
    };
    assert.equal(sanitizeCapytorioStateShallow(legacyV7), undefined, 'Shallow guard drops legacy v7 saves');
    assert.equal(sanitizeCapytorioState(legacyV7), undefined, 'Full serializer drops legacy v7 saves');
    const legacyV6 = { ...legacyV7, version: 6 };
    assert.equal(sanitizeCapytorioStateShallow(legacyV6), undefined, 'Shallow guard drops legacy v6 saves');
    assert.equal(sanitizeCapytorioState(legacyV6), undefined, 'Full serializer drops legacy v6 saves');

    // Sausage Dogs MapGen sanitization, equality & Factorio Map Exchange String round-trip
    const dogCfgA = sanitizeCapytorioMapGenConfig({
      ...customMap,
      peacefulSausageDogs: true,
      sausageDogKennelFrequency: 2.5,
    });
    assert.equal(dogCfgA.peacefulSausageDogs, true);
    assert.equal(dogCfgA.sausageDogKennelFrequency, 2.5);
    const dogCfgB = sanitizeCapytorioMapGenConfig({
      ...customMap,
      peacefulSausageDogs: false,
      sausageDogKennelFrequency: 2.5,
    });
    assert.equal(areCapytorioMapGenConfigsEqual(dogCfgA, dogCfgB), false);
    const dogCfgClamped = sanitizeCapytorioMapGenConfig({
      ...customMap,
      sausageDogKennelFrequency: 99,
    });
    assert.equal(dogCfgClamped.sausageDogKennelFrequency, 6);
    const encodedDogs = await encodeFactorioMapExchangeString(dogCfgA);
    const decodedDogs = await decodeFactorioMapExchangeString(encodedDogs);
    assert.equal(decodedDogs.ok, true);
    assert.equal(decodedDogs.config?.peacefulSausageDogs, true);
    assert.ok(Math.abs((decodedDogs.config?.sausageDogKennelFrequency ?? 0) - 2.5) < 0.01);

    // Lossless round-trip for { peacefulSausageDogs: false, sausageDogKennelFrequency: 0 }
    const noKennelsNonPeaceful = createCapytorioMapPreset('default', 998877);
    noKennelsNonPeaceful.preset = 'custom';
    noKennelsNonPeaceful.peacefulSausageDogs = false;
    noKennelsNonPeaceful.sausageDogKennelFrequency = 0;
    const encodedNoKennels = await encodeFactorioMapExchangeString(noKennelsNonPeaceful);
    const decodedNoKennels = await decodeFactorioMapExchangeString(encodedNoKennels);
    assert.equal(decodedNoKennels.ok, true);
    assert.equal(decodedNoKennels.config?.peacefulSausageDogs, false);
    assert.equal(decodedNoKennels.config?.sausageDogKennelFrequency, 0);
    assert.equal(
      areCapytorioMapGenConfigsEqual(noKennelsNonPeaceful, decodedNoKennels.config!),
      true,
      '{ peacefulSausageDogs: false, sausageDogKennelFrequency: 0 } must round-trip losslessly'
    );

    // Factorio 2.0 exchange string with peaceful_mode=false, no_enemies_mode=true, and enemy-base={1,1,1}
    const baseV2Cfg = createCapytorioMapPreset('default', 424242);
    baseV2Cfg.preset = 'custom';
    const baseV2Str = await encodeFactorioMapExchangeString(baseV2Cfg);
    const baseV2Raw = zlib.inflateSync(Buffer.from(baseV2Str.slice(3, -3), 'base64'));
    const baseV2Body = Buffer.from(baseV2Raw.subarray(0, baseV2Raw.length - 4));
    const seedMarker = Buffer.alloc(4);
    seedMarker.writeUInt32LE(424242, 0);
    const seedOffset = baseV2Body.indexOf(seedMarker);
    assert.ok(seedOffset >= 0, 'Located seed bytes in encoded Factorio 2.0 exchange string');
    // Offset +40 = peaceful_mode (0=false), +41 = no_enemies_mode (1=true) while enemy-base control remains {1,1,1}
    baseV2Body[seedOffset + 40] = 0;
    baseV2Body[seedOffset + 41] = 1;
    const patchedCrc = Buffer.alloc(4);
    patchedCrc.writeUInt32LE(computeCrc32(baseV2Body), 0);
    const patchedExchange = `>>>${zlib.deflateSync(Buffer.concat([baseV2Body, patchedCrc])).toString('base64')}<<<`;
    const decodedPatched = await decodeFactorioMapExchangeString(patchedExchange);
    assert.equal(decodedPatched.ok, true);
    assert.equal(
      decodedPatched.config?.peacefulSausageDogs,
      false,
      'no_enemies_mode=true must not flip peacefulSausageDogs to true when peaceful_mode=false'
    );
    assert.equal(
      decodedPatched.config?.sausageDogKennelFrequency,
      0,
      'no_enemies_mode=true must override enemy-base frequency to 0'
    );

    // Strict === true sanitization rejects malformed truthy non-boolean values
    for (const malformed of ['false', 'abc', 42, {}, []]) {
      const sanitized = sanitizeCapytorioMapGenConfig({
        ...customMap,
        peacefulSausageDogs: malformed as unknown as boolean,
      });
      assert.equal(
        sanitized.peacefulSausageDogs,
        false,
        `Malformed peacefulSausageDogs value ${JSON.stringify(malformed)} must sanitize to false`
      );
    }

    // Hydrating into a fresh engine restores mapGen and updates active kernel
    resetActiveCapytorioMapGenToDefault();
    assert.equal(getActiveCapytorioMapGen().seed, DEFAULT_CAPYTORIO_MAP_GEN_CONFIG.seed);
    const restoredEngine = new CapytorioFactoryEngine(savedEnv);
    assert.equal(restoredEngine.getMapGenConfig().seed, 654321);
    assert.equal(getActiveCapytorioMapGen().seed, 654321);

    // 3D Renderer immediately rebuilds terrain deck when mapGen changes
    const renderer = new Capytorio3DRenderer();
    try {
      renderer.sync(restoredEngine, 0, 0, 0.016, 1.0, true, 32);
      restoredEngine.applyMapGenConfig(createCapytorioMapPreset('desert_frontier', 112233), true);
      renderer.sync(restoredEngine, 0, 0, 0.016, 1.1, true, 32);
      assert.equal(
        sanitizeCapytorioMapGenConfig(restoredEngine.getUiSnapshot().mapGen).preset,
        'desert_frontier'
      );
    } finally {
      renderer.dispose();
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioOrbitalLodMath: screen-pixel ceilings, Auto vs Classic presets, custom caps, continuous coverage 10 m - 234 km & waterDeck depth invariant', () => {
  const lod = createCapytorioAltitudeLodState();

  // Ground tier (26 m)
  evaluateCapytorioAltitudeLod(26, lod);
  assert.equal(lod.groundDeckAlpha, 1);
  assert.equal(lod.waterDeckAlpha, 1);
  assert.equal(lod.useDetailedMachines, true);
  assert.equal(lod.useProxyMachines, false);
  assert.equal(lod.useDetailedBelts, true);
  assert.equal(lod.useProxyBelts, false);
  assert.equal(lod.renderBeltItems, true);
  assert.equal(lod.showSausageDogs, true);
  assert.equal(lod.showDetailedTrees, true);
  assert.equal(lod.showOreCrystals, true);
  assert.equal(lod.clipmapOpacity, 1);
  assert.equal(lod.cloudLayer1Opacity, 0);
  assert.equal(lod.planetGlobeActive, false);

  // Default Auto (Full) at 600 m (1080p, 58 deg FOV, healthy FPS):
  // Factory models, belts, belt items, sausage dogs, and trees STAY in full 3D!
  evaluateCapytorioAltitudeLod(600, lod, {
    fovDeg: 58,
    viewportHeightPx: 1080,
    lodSettings: DEFAULT_CAPYTORIO_LOD_SETTINGS,
  });
  assert.equal(lod.useDetailedMachines, true, 'Auto preset keeps detailed machines at 600 m');
  assert.equal(lod.useDetailedBelts, true, 'Auto preset keeps detailed belts at 600 m');
  assert.equal(lod.renderBeltItems, true, 'Auto preset keeps belt items visible at 600 m');
  assert.equal(lod.showSausageDogs, true, 'Auto preset keeps sausage dogs visible at 600 m');
  assert.ok(lod.maxDogCullDistM > 800, `Expanded dog horizontal draw distance at 600 m (${lod.maxDogCullDistM} m)`);

  // Higher resolution (4K) extends screen-pixel ceilings even further than 1080p
  assert.ok(
    computeProjectionPixelsPerMeterAt1m(58, 2160) > computeProjectionPixelsPerMeterAt1m(58, 1080) * 1.9
  );
  const lod1080 = evaluateCapytorioAltitudeLod(1_400, createCapytorioAltitudeLodState(), {
    fovDeg: 58,
    viewportHeightPx: 1080,
    lodSettings: DEFAULT_CAPYTORIO_LOD_SETTINGS,
  });
  const lod4k = evaluateCapytorioAltitudeLod(1_400, createCapytorioAltitudeLodState(), {
    fovDeg: 58,
    viewportHeightPx: 2160,
    lodSettings: DEFAULT_CAPYTORIO_LOD_SETTINGS,
  });
  assert.equal(lod1080.renderBeltItems, false, '1080p belt items become sub-pixel by 1,400 m');
  assert.equal(lod4k.renderBeltItems, true, '4K belt items remain visible at 1,400 m');

  // Custom Advanced per-category altitude caps override Auto cleanly
  const lodCustom = evaluateCapytorioAltitudeLod(500, createCapytorioAltitudeLodState(), {
    fovDeg: 58,
    viewportHeightPx: 1080,
    lodSettings: {
      ...DEFAULT_CAPYTORIO_LOD_SETTINGS,
      preset: 'custom',
      maxFactoryAltitudeM: 400,
      maxSausageDogsAltitudeM: 2_000,
    },
  });
  assert.equal(lodCustom.useDetailedMachines, false, 'Custom 400 m factory cap hands off at 500 m');
  assert.equal(lodCustom.useProxyMachines, true);
  assert.equal(lodCustom.showSausageDogs, true, 'Custom 2,000 m dog cap stays visible at 500 m');

  // Critical mid-zoom crossfade invariant across ALL presets:
  // waterDeck MUST be completely hidden (0) before groundDeck disables depthWrite (groundDeckAlpha < 1)
  for (const preset of ['auto', 'high', 'balanced', 'classic'] as const) {
    for (let alt = 120; alt <= 1_450; alt += 15) {
      evaluateCapytorioAltitudeLod(alt, lod, {
        fovDeg: 58,
        viewportHeightPx: 1080,
        lodSettings: { ...DEFAULT_CAPYTORIO_LOD_SETTINGS, preset },
      });
      if (lod.groundDeckAlpha < 0.999) {
        assert.equal(
          lod.waterDeckAlpha,
          0,
          `waterDeckAlpha must be 0 at ${alt} m (preset=${preset}, groundDeckAlpha=${lod.groundDeckAlpha})`
        );
      }
    }
  }

  // Classic preset at 400 m: canopy-only 3D trees still tapering before 460 m Ring 0 handoff
  evaluateCapytorioAltitudeLod(400, lod, {
    fovDeg: 58,
    viewportHeightPx: 1080,
    lodSettings: { ...DEFAULT_CAPYTORIO_LOD_SETTINGS, preset: 'classic' },
  });
  assert.equal(lod.showDetailedTrees, false);
  assert.equal(lod.showCanopyOnlyTrees, true);

  // Classic preset at 600 m: groundDeck, 3D canopies, ore plates & cliffs handed off to directional Ring 0..2
  evaluateCapytorioAltitudeLod(600, lod, {
    fovDeg: 58,
    viewportHeightPx: 1080,
    lodSettings: { ...DEFAULT_CAPYTORIO_LOD_SETTINGS, preset: 'classic' },
  });
  assert.equal(lod.groundDeckAlpha, 0);
  assert.equal(lod.waterDeckAlpha, 0);
  assert.equal(lod.orePlateScale, 0);
  assert.equal(lod.useDetailedMachines, false);
  assert.equal(lod.useProxyMachines, true);
  assert.equal(lod.useDetailedBelts, false);
  assert.equal(lod.useProxyBelts, true);
  assert.equal(lod.showDetailedTrees, false);
  assert.equal(lod.showCanopyOnlyTrees, false);
  assert.equal(lod.cliffHeightScale, 0);
  assert.equal(lod.clipmapOpacity, 1);
  assert.ok(lod.hazeStrength > 0.005 && lod.hazeStrength < 0.25);
  assert.equal(lod.planetGlobeActive, false);

  // High regional altitude (3,000 m) under Auto preset also hands off cleanly to proxies
  evaluateCapytorioAltitudeLod(3_000, lod, {
    fovDeg: 58,
    viewportHeightPx: 1080,
    lodSettings: DEFAULT_CAPYTORIO_LOD_SETTINGS,
  });
  assert.equal(lod.useDetailedMachines, false);
  assert.equal(lod.useProxyMachines, true);
  assert.equal(lod.useDetailedBelts, false);
  assert.equal(lod.useProxyBelts, true);

  // Clouds remain disabled across all ground, regional, stratospheric, and orbital altitudes
  for (const clearAlt of [
    1_800,
    CAPYTORIO_CLOUD_LOWER_Y / 0.96,
    6_500,
    CAPYTORIO_CLOUD_UPPER_Y / 0.96,
    18_000,
    100_000,
    260_000,
  ]) {
    const clearLod = evaluateCapytorioAltitudeLod(clearAlt, createCapytorioAltitudeLodState());
    assert.equal(clearLod.cloudLayer1Opacity, 0, `Lower clouds must remain disabled at ${clearAlt} m`);
    assert.equal(clearLod.cloudLayer2Opacity, 0, `Upper clouds must remain disabled at ${clearAlt} m`);
  }

  // High orbit (32 km -> 220 km): planet globe activates at 32 km underneath Ring 5 while clipmap dissolves smoothly
  assert.equal(CAPYTORIO_PLANET_GLOBE_ACTIVATE_M, 32_000);
  evaluateCapytorioAltitudeLod(CAPYTORIO_PLANET_GLOBE_ACTIVATE_M + 2_000, lod);
  assert.equal(lod.planetGlobeActive, true);
  assert.ok(lod.clipmapOpacity > 0.85, 'Clipmap remains crisp past 34 km before orbital dissolve');
  assert.ok(lod.hazeStrength > 0.08 && lod.hazeStrength <= 0.22, 'Calibrated gentle Rayleigh haze keeps high-altitude land crisp');

  // Continuous non-zero clipmap ring coverage at every sampled altitude from 12 m to 200 km
  const testAltitudes = [12, 48, 180, 420, 1_200, 3_500, 12_000, 35_000, 90_000, 180_000];
  for (const alt of testAltitudes) {
    evaluateCapytorioAltitudeLod(alt, lod);
    let maxRingAlpha = 0;
    for (const ring of CAPYTORIO_CLIPMAP_RINGS) {
      maxRingAlpha = Math.max(maxRingAlpha, evaluateClipmapRingAlpha(ring, alt, lod.clipmapOpacity));
    }
    assert.ok(
      maxRingAlpha > 0.05,
      `Expected active clipmap ring coverage at altitude ${alt} m, got ${maxRingAlpha}`
    );
  }

  // Machine proxy palette & heights
  assert.notEqual(getCapytorioMachineProxyColorHex('assembler'), getCapytorioMachineProxyColorHex('furnace'));
  assert.notEqual(
    getCapytorioMachineProxyColorHex('belt', 'fast_transport_belt'),
    getCapytorioMachineProxyColorHex('belt')
  );
  assert.ok(getCapytorioMachineProxyHeight('assembler') > getCapytorioMachineProxyHeight('belt'));
});

test('Multi-scale clipmap chunk baking (scales 1..256) and live factory pixel stamping in Capytorio3DRenderer', () => {
  resetActiveCapytorioMapGenToDefault();
  try {
    // Verify genuine factorio-mapgen chunk baking across all 5 clipmap scales
    for (const scale of [1, 4, 16, 64, 256]) {
      const chunk = getOrBakeCapytorioClipmapChunkRGBA(scale, 0, 0);
      assert.equal(chunk.length, 32 * 32 * 4, `Scale ${scale} must produce 32x32 RGBA chunk`);
      const uniqueColors = new Set<number>();
      for (let i = 0; i < chunk.length; i += 4) {
        assert.equal(chunk[i + 3], 255);
        uniqueColors.add((chunk[i] << 16) | (chunk[i + 1] << 8) | chunk[i + 2]);
      }
      assert.ok(
        uniqueColors.size >= 4,
        `Scale ${scale} chunk should contain rich multi-tone Capys World terrain/forest/ore variation (got ${uniqueColors.size})`
      );
    }

    // Verify Capytorio3DRenderer stamps live built machines into Ring 0..4 and swaps cleanly to 3D proxies
    const engine = new CapytorioFactoryEngine();
    const renderer = new Capytorio3DRenderer();
    try {
      // Find buildable dry tile near origin and place an assembler + belt
      let placeX = 0;
      let placeZ = 0;
      outer: for (let r = 2; r <= 24; r++) {
        for (let dx = -r; dx <= r; dx++) {
          for (let dz = -r; dz <= r; dz++) {
            let ok = true;
            for (let ox = 0; ox < 3 && ok; ox++) {
              for (let oz = 0; oz < 3 && ok; oz++) {
                if (sampleCapytorioTerrainDetail(dx + ox, dz + oz).isWater) ok = false;
              }
            }
            if (ok) {
              placeX = dx;
              placeZ = dz;
              break outer;
            }
          }
        }
      }

      engine.addPocketItem('assembling_machine_1', 2);
      engine.addPocketItem('transport_belt', 4);
      const placed = engine.placeMachine('assembling_machine_1', placeX, placeZ, 0);
      assert.ok(placed, 'Assembler should place cleanly on dry Capys World land');

      const camX = 1200 + placeX * 2.5;
      const camZ = placeZ * 2.5;

      // Sync at regional altitude (520 m): simplified 3D proxy active & Ring 0..2 visible
      renderer.sync(engine, camX, camZ, 0.016, 1.0, true, 520);
      renderer.planetarySurfaceLayer.flushVisibleRings(engine);

      const ring0 = renderer.planetarySurfaceLayer.getRingDebugInfo(0);
      assert.ok(ring0 && ring0.visible, 'Ring 0 should be active at 520 m');
      const px = placeX - ring0.originTileX;
      const py = placeZ - ring0.originTileZ;
      assert.ok(
        px >= 0 && px < ring0.texSize && py >= 0 && py < ring0.texSize,
        'Placed machine inside Ring 0 bounds'
      );
      const pOff = (py * ring0.texSize + px) * 4;
      // Assembler proxy color is realistic industrial steel-blue (0x3e6f9e -> B > R + 40)
      assert.ok(
        ring0.displayPixels[pOff + 2] > ring0.displayPixels[pOff] + 40,
        `Expected stamped blue assembler pixel at (${px},${py}), got rgb(${ring0.displayPixels[pOff]},${ring0.displayPixels[pOff + 1]},${ring0.displayPixels[pOff + 2]})`
      );

      // Sync at high orbit (42 km): Ring 7 (scale 128, 163.84 km) active with live factory still stamped
      renderer.sync(engine, camX, camZ, 0.016, 2.0, true, 42_000);
      renderer.planetarySurfaceLayer.flushVisibleRings(engine);
      const ring7 = renderer.planetarySurfaceLayer.getRingDebugInfo(7);
      assert.ok(ring7 && ring7.visible, 'Ring 7 (163.84 km continent clipmap) should be active at 42 km');
      const px7 = Math.floor((placeX - ring7.originTileX) / ring7.scale);
      const py7 = Math.floor((placeZ - ring7.originTileZ) / ring7.scale);
      assert.ok(px7 >= 0 && px7 < ring7.texSize && py7 >= 0 && py7 < ring7.texSize);
      const pOff7 = (py7 * ring7.texSize + px7) * 4;
      assert.ok(
        ring7.displayPixels[pOff7 + 2] > ring7.displayPixels[pOff7] + 30,
        'Live factory pixel remains unmistakably stamped even on 163.84 km orbital Ring 7'
      );
    } finally {
      renderer.dispose();
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('areCapytorioMapGenConfigsEqual compares all fields and float tolerance accurately', () => {
  const base = createCapytorioMapPreset('default', 123456);
  const clone = cloneCapytorioMapGenConfig(base);
  assert.equal(areCapytorioMapGenConfigsEqual(base, clone), true);

  // Within default epsilon (0.001)
  const near = cloneCapytorioMapGenConfig(base);
  near.waterScale += 0.0005;
  near.resources.iron_ore.richness -= 0.0005;
  assert.equal(areCapytorioMapGenConfigsEqual(base, near), true);

  // Outside epsilon or changed discrete fields
  const mutateAndExpectDiff = (label: string, mutator: (cfg: CapytorioMapGenConfig) => void) => {
    const mutated = cloneCapytorioMapGenConfig(base);
    mutator(mutated);
    assert.equal(
      areCapytorioMapGenConfigsEqual(base, mutated),
      false,
      `Expected inequality when mutating ${label}`
    );
  };

  mutateAndExpectDiff('seed', (c) => {
    c.seed += 1;
  });
  mutateAndExpectDiff('preset', (c) => {
    c.preset = 'custom';
  });
  mutateAndExpectDiff('mapType', (c) => {
    c.mapType = 'island';
  });
  mutateAndExpectDiff('waterScale', (c) => {
    c.waterScale += 0.01;
  });
  mutateAndExpectDiff('waterCoverage', (c) => {
    c.waterCoverage += 0.01;
  });
  mutateAndExpectDiff('startingArea', (c) => {
    c.startingArea += 0.01;
  });
  mutateAndExpectDiff('moistureScale', (c) => {
    c.moistureScale += 0.01;
  });
  mutateAndExpectDiff('moistureBias', (c) => {
    c.moistureBias += 0.01;
  });
  mutateAndExpectDiff('auxScale', (c) => {
    c.auxScale += 0.01;
  });
  mutateAndExpectDiff('auxBias', (c) => {
    c.auxBias += 0.01;
  });
  mutateAndExpectDiff('treesFrequency', (c) => {
    c.treesFrequency += 0.01;
  });
  mutateAndExpectDiff('treesSize', (c) => {
    c.treesSize += 0.01;
  });
  for (const resId of FACTORIO_RESOURCE_IDS) {
    mutateAndExpectDiff(`${resId}.frequency`, (c) => {
      c.resources[resId].frequency += 0.01;
    });
    mutateAndExpectDiff(`${resId}.size`, (c) => {
      c.resources[resId].size += 0.01;
    });
    mutateAndExpectDiff(`${resId}.richness`, (c) => {
      c.resources[resId].richness += 0.01;
    });
  }

  // Non-finite values (NaN / Infinity / -Infinity) must NEVER compare equal
  const nonFiniteTerrainA = cloneCapytorioMapGenConfig(base);
  const nonFiniteTerrainB = cloneCapytorioMapGenConfig(base);
  nonFiniteTerrainA.waterScale = Number.NaN;
  nonFiniteTerrainB.waterScale = Number.NaN;
  assert.equal(areCapytorioMapGenConfigsEqual(base, nonFiniteTerrainA), false, 'NaN vs finite terrain must be false');
  assert.equal(areCapytorioMapGenConfigsEqual(nonFiniteTerrainA, nonFiniteTerrainB), false, 'NaN vs NaN terrain must be false');

  const infTerrainA = cloneCapytorioMapGenConfig(base);
  const infTerrainB = cloneCapytorioMapGenConfig(base);
  infTerrainA.moistureBias = Number.POSITIVE_INFINITY;
  infTerrainB.moistureBias = Number.POSITIVE_INFINITY;
  assert.equal(areCapytorioMapGenConfigsEqual(base, infTerrainA), false, 'Infinity vs finite terrain must be false');
  assert.equal(areCapytorioMapGenConfigsEqual(infTerrainA, infTerrainB), false, 'Infinity vs Infinity terrain must be false');

  const negInfTerrainA = cloneCapytorioMapGenConfig(base);
  const negInfTerrainB = cloneCapytorioMapGenConfig(base);
  negInfTerrainA.auxBias = Number.NEGATIVE_INFINITY;
  negInfTerrainB.auxBias = Number.NEGATIVE_INFINITY;
  assert.equal(areCapytorioMapGenConfigsEqual(negInfTerrainA, negInfTerrainB), false, '-Infinity vs -Infinity must be false');

  const nanResA = cloneCapytorioMapGenConfig(base);
  const nanResB = cloneCapytorioMapGenConfig(base);
  nanResA.resources.iron_ore.richness = Number.NaN;
  nanResB.resources.iron_ore.richness = Number.NaN;
  assert.equal(areCapytorioMapGenConfigsEqual(base, nanResA), false, 'NaN vs finite resource must be false');
  assert.equal(areCapytorioMapGenConfigsEqual(nanResA, nanResB), false, 'NaN vs NaN resource must be false');

  const infResA = cloneCapytorioMapGenConfig(base);
  const infResB = cloneCapytorioMapGenConfig(base);
  infResA.resources.copper_ore.frequency = Number.POSITIVE_INFINITY;
  infResB.resources.copper_ore.frequency = Number.POSITIVE_INFINITY;
  assert.equal(areCapytorioMapGenConfigsEqual(base, infResA), false, 'Infinity vs finite resource must be false');
  assert.equal(areCapytorioMapGenConfigsEqual(infResA, infResB), false, 'Infinity vs Infinity resource must be false');

  const nanSeedA = cloneCapytorioMapGenConfig(base);
  const nanSeedB = cloneCapytorioMapGenConfig(base);
  nanSeedA.seed = Number.NaN;
  nanSeedB.seed = Number.NaN;
  assert.equal(areCapytorioMapGenConfigsEqual(base, nanSeedA), false, 'NaN vs finite seed must be false');
  assert.equal(areCapytorioMapGenConfigsEqual(nanSeedA, nanSeedB), false, 'NaN vs NaN seed must be false');
});

test('CapytorioWorldGenSync: telemetry invariance, self-echo suppression, and external sync', () => {
  const initial = createCapytorioMapPreset('default', 421337);
  const syncState = createWorldGenActiveSyncState(initial);

  // Repeated 10 Hz telemetry clones with identical values must NOT trigger draft reset
  for (let tick = 0; tick < 5; tick++) {
    const res = reconcileWorldGenActiveProp(syncState, cloneCapytorioMapGenConfig(initial));
    assert.equal(res.shouldSyncDraft, false);
    assert.equal(res.wasSelfEcho, false);
  }

  // Mid-drag self-initiated preview echoes must NOT snap draft backward
  const midDragA = cloneCapytorioMapGenConfig(initial);
  midDragA.preset = 'custom';
  midDragA.waterCoverage = 1.45;
  recordWorldGenSelfApply(syncState, midDragA);

  const midDragB = cloneCapytorioMapGenConfig(midDragA);
  midDragB.waterCoverage = 1.95;
  recordWorldGenSelfApply(syncState, midDragB);

  const echoA = reconcileWorldGenActiveProp(syncState, cloneCapytorioMapGenConfig(midDragA));
  assert.equal(echoA.shouldSyncDraft, false);
  assert.equal(echoA.wasSelfEcho, true);

  const echoB = reconcileWorldGenActiveProp(syncState, cloneCapytorioMapGenConfig(midDragB));
  assert.equal(echoB.shouldSyncDraft, false);
  assert.equal(echoB.wasSelfEcho, true);

  // After self-echoes are drained, an external restore back to the original config MUST sync
  const externalRestore = reconcileWorldGenActiveProp(
    syncState,
    cloneCapytorioMapGenConfig(initial)
  );
  assert.equal(externalRestore.shouldSyncDraft, true);
  assert.equal(externalRestore.wasSelfEcho, false);
  if (externalRestore.shouldSyncDraft) {
    assert.equal(areCapytorioMapGenConfigsEqual(externalRestore.syncedConfig, initial), true);
  }

  // Genuine external switch to another preset MUST sync
  const railWorld = createCapytorioMapPreset('rail_world', 998877);
  const externalSwitch = reconcileWorldGenActiveProp(syncState, railWorld);
  assert.equal(externalSwitch.shouldSyncDraft, true);
  if (externalSwitch.shouldSyncDraft) {
    assert.equal(externalSwitch.syncedConfig.seed, 998877);
    assert.equal(externalSwitch.syncedConfig.preset, 'rail_world');
  }

  // Round-trip drag (initial -> C1 -> initial) coalesced telemetry MUST drain inFlightSelfApplies
  // so a subsequent external restore to C1 is NOT swallowed as a stale self-echo.
  const rtState = createWorldGenActiveSyncState(initial);
  const dragC1 = cloneCapytorioMapGenConfig(initial);
  dragC1.preset = 'custom';
  dragC1.waterScale = 2.25;
  recordWorldGenSelfApply(rtState, dragC1);

  // Stale telemetry tick still showing `initial` while [C1] is in flight must NOT drop C1
  const staleInitialTick = reconcileWorldGenActiveProp(rtState, cloneCapytorioMapGenConfig(initial));
  assert.equal(staleInitialTick.shouldSyncDraft, false);
  assert.equal(staleInitialTick.wasSelfEcho, false);
  assert.equal(rtState.inFlightSelfApplies.length, 1, 'Stale initial tick must NOT drop pending C1');

  // Now user drags back to initial before C1 telemetry arrives -> inFlight is [C1, initial]
  recordWorldGenSelfApply(rtState, cloneCapytorioMapGenConfig(initial));
  assert.equal(rtState.inFlightSelfApplies.length, 2);

  // Coalesced telemetry delivers `initial` -> must match latest `initial` and splice both [C1, initial]
  const coalescedBack = reconcileWorldGenActiveProp(rtState, cloneCapytorioMapGenConfig(initial));
  assert.equal(coalescedBack.shouldSyncDraft, false);
  assert.equal(coalescedBack.wasSelfEcho, true);
  assert.equal(rtState.inFlightSelfApplies.length, 0, 'Round-trip coalesced echo must drain stale C1');

  // Subsequent external restore to C1 must sync cleanly
  const laterExternalC1 = reconcileWorldGenActiveProp(rtState, cloneCapytorioMapGenConfig(dragC1));
  assert.equal(laterExternalC1.shouldSyncDraft, true, 'External restore to C1 must sync after round-trip drain');
  assert.equal(laterExternalC1.wasSelfEcho, false);
  if (laterExternalC1.shouldSyncDraft) {
    assert.equal(areCapytorioMapGenConfigsEqual(laterExternalC1.syncedConfig, dragC1), true);
  }

  // Stale initial tick while [C1] is in flight followed by actual C1 echo drains C1 cleanly
  const staleThenC1State = createWorldGenActiveSyncState(initial);
  recordWorldGenSelfApply(staleThenC1State, dragC1);
  const staleTick = reconcileWorldGenActiveProp(staleThenC1State, cloneCapytorioMapGenConfig(initial));
  assert.equal(staleTick.shouldSyncDraft, false);
  assert.equal(staleTick.wasSelfEcho, false);
  assert.equal(staleThenC1State.inFlightSelfApplies.length, 1);
  const c1Echo = reconcileWorldGenActiveProp(staleThenC1State, cloneCapytorioMapGenConfig(dragC1));
  assert.equal(c1Echo.shouldSyncDraft, false);
  assert.equal(c1Echo.wasSelfEcho, true);
  assert.equal(staleThenC1State.inFlightSelfApplies.length, 0);
});

test('CapytorioWorldGenSync: 200ms slider debouncer coalesces drags, flushes on release, and cancels cleanly', () => {
  assert.equal(WORLDGEN_SLIDER_DEBOUNCE_MS, 200);

  let nowMs = 0;
  let nextHandleId = 1;
  const scheduled = new Map<number, { fireAt: number; fn: () => void }>();
  const appliedCalls: Array<{ config: CapytorioMapGenConfig; options: ApplyCapytorioMapGenOptions }> =
    [];

  const advanceTime = (deltaMs: number) => {
    nowMs += deltaMs;
    for (const [id, task] of Array.from(scheduled.entries())) {
      if (task.fireAt <= nowMs) {
        scheduled.delete(id);
        task.fn();
      }
    }
  };

  const debouncer = createWorldGenSliderDebouncer({
    onApply: (config, options) => {
      appliedCalls.push({ config: cloneCapytorioMapGenConfig(config), options: { ...options } });
    },
    setTimer: (fn, delayMs) => {
      const id = nextHandleId++;
      scheduled.set(id, { fireAt: nowMs + delayMs, fn });
      return id as unknown as WorldGenTimerHandle;
    },
    clearTimer: (handle) => {
      scheduled.delete(handle as unknown as number);
    },
  });

  // Idle flush is a clean no-op
  assert.equal(debouncer.hasPending(), false);
  assert.equal(debouncer.flush(), false);
  assert.equal(appliedCalls.length, 0);

  // Rapid burst of 10 slider drag ticks (18ms apart) coalesces into 1 silent debounced apply at +200ms after last tick
  const base = createCapytorioMapPreset('default', 421337);
  for (let i = 1; i <= 10; i++) {
    const next = cloneCapytorioMapGenConfig(base);
    next.preset = 'custom';
    next.waterScale = 0.5 + i * 0.15;
    debouncer.schedule(next);
    if (i < 10) {
      advanceTime(18);
    }
  }
  assert.equal(debouncer.hasPending(), true);
  assert.equal(appliedCalls.length, 0, 'Must not apply before trailing 200ms debounce window');

  advanceTime(199);
  assert.equal(appliedCalls.length, 0, 'Must not fire early at 199ms');

  advanceTime(1);
  assert.equal(appliedCalls.length, 1, 'Must fire exactly once at 200ms');
  assert.equal(debouncer.hasPending(), false);
  assert.ok(Math.abs(appliedCalls[0].config.waterScale - 2.0) < 0.001);
  assert.deepEqual(appliedCalls[0].options, { silent: true, flushAutosave: false });

  // Pointer release flush applies immediately with flushAutosave: true and does not double-fire
  const releaseCfg = cloneCapytorioMapGenConfig(base);
  releaseCfg.preset = 'custom';
  releaseCfg.treesSize = 2.4;
  debouncer.schedule(releaseCfg);
  advanceTime(50);
  assert.equal(appliedCalls.length, 1);

  assert.equal(debouncer.flush(), true);
  assert.equal(debouncer.hasPending(), false);
  assert.equal(appliedCalls.length, 2);
  assert.ok(Math.abs(appliedCalls[1].config.treesSize - 2.4) < 0.001);
  assert.deepEqual(appliedCalls[1].options, { silent: true, flushAutosave: true });

  // Advancing well past 200ms must not double-fire
  advanceTime(500);
  assert.equal(appliedCalls.length, 2);

  // Cancel (unmount, drawer close, discrete click, or machineCount > 0) suppresses pending apply
  const cancelledCfg = cloneCapytorioMapGenConfig(base);
  cancelledCfg.preset = 'custom';
  cancelledCfg.moistureBias = 0.4;
  debouncer.schedule(cancelledCfg);
  assert.equal(debouncer.hasPending(), true);
  assert.equal(debouncer.cancel(), true);
  assert.equal(debouncer.hasPending(), false);
  advanceTime(500);
  assert.equal(appliedCalls.length, 2);

  // Stale/racing callback from a cancelled T1 must NEVER prematurely fire a newly rescheduled T2
  const capturedCallbacks: Array<() => void> = [];
  const raceApplied: Array<{ config: CapytorioMapGenConfig; options: ApplyCapytorioMapGenOptions }> = [];
  const raceDebouncer = createWorldGenSliderDebouncer({
    onApply: (config, options) => {
      raceApplied.push({ config: cloneCapytorioMapGenConfig(config), options: { ...options } });
    },
    setTimer: (fn) => {
      capturedCallbacks.push(fn);
      return capturedCallbacks.length as unknown as WorldGenTimerHandle;
    },
    clearTimer: () => {
      // Simulate a racing host timer where T1 callback fires despite clearTimer
    },
  });
  const cfgT1 = cloneCapytorioMapGenConfig(base);
  cfgT1.preset = 'custom';
  cfgT1.waterScale = 1.7;
  const cfgT2 = cloneCapytorioMapGenConfig(base);
  cfgT2.preset = 'custom';
  cfgT2.waterScale = 2.9;

  raceDebouncer.schedule(cfgT1);
  raceDebouncer.cancel();
  raceDebouncer.schedule(cfgT2);
  assert.equal(capturedCallbacks.length, 2);
  // Invoke stale T1 callback -> must be ignored by timerGeneration guard
  capturedCallbacks[0]();
  assert.equal(raceApplied.length, 0, 'Stale T1 callback after cancel()+schedule(c2) must NOT fire c2');
  assert.equal(raceDebouncer.hasPending(), true, 'Pending c2 must remain scheduled after stale T1');
  // Invoke live T2 callback -> applies c2 cleanly
  capturedCallbacks[1]();
  assert.equal(raceApplied.length, 1);
  assert.ok(Math.abs(raceApplied[0].config.waterScale - 2.9) < 0.001);
  assert.equal(raceDebouncer.hasPending(), false);
});

test('CapytorioWorldGenDrawer, PlayStyleManager, and CapyGameView wire value-sync and silent debounce options', () => {
  const root = process.cwd();
  const drawerSrc = fs.readFileSync(
    path.resolve(root, 'src/capygame/capytorio/ui/CapytorioWorldGenDrawer.tsx'),
    'utf8'
  );
  const managerSrc =
    fs.readFileSync(
      path.resolve(root, 'src/capygame/engine/PlayStyleManager.ts'),
      'utf8'
    ) +
    '\n' +
    fs.readFileSync(
      path.resolve(root, 'src/capygame/capytorio/sim/CapytorioPlayController.ts'),
      'utf8'
    );
  const viewSrc = fs.readFileSync(
    path.resolve(root, 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );

  assert.ok(
    drawerSrc.includes('areCapytorioMapGenConfigsEqual') &&
      drawerSrc.includes('reconcileWorldGenActiveProp') &&
      drawerSrc.includes('createWorldGenSliderDebouncer'),
    'CapytorioWorldGenDrawer must wire value-equality reconciliation and slider debouncer'
  );
  for (const evt of ['onPointerUp', 'onPointerCancel', 'onTouchEnd', 'onKeyUp', 'onBlur']) {
    assert.ok(
      drawerSrc.includes(evt),
      `CapytorioWorldGenDrawer sliders must wire release/commit handler ${evt}`
    );
  }
  assert.ok(
    drawerSrc.includes("window.addEventListener('pointerup'") &&
      drawerSrc.includes('cancelPendingSliderApply'),
    'CapytorioWorldGenDrawer must wire window release fallback and unmount/close/factory-build cancellation'
  );
  assert.ok(
    managerSrc.includes('const silent = options?.silent === true;') &&
      managerSrc.includes('const flushAutosave = options?.flushAutosave ?? !silent;') &&
      managerSrc.includes('markCapytorioDirty();') &&
      managerSrc.includes('if (flushAutosave)') &&
      managerSrc.includes('if (!silent)'),
    'PlayStyleManager/CapytorioPlayController.applyCapytorioMapGenConfig must gate autosave flush and click SFX while keeping dirty mark unconditional'
  );
  assert.ok(
    viewSrc.includes('if (applied && !options?.silent)'),
    'CapyGameView onApplyMapGen must suppress toast spam for silent live slider previews'
  );
});

test('CapytorioTerrainGen: same-config fast-path, 6-entry LRU kernel cache, heap-reset gating, and deterministic re-sampling', () => {
  try {
    const cfgA = createCapytorioMapPreset('default', 701111);
    const cfgB = createCapytorioMapPreset('rail_world', 702222);
    const cfgC = createCapytorioMapPreset('island', 703333);
    const cfgD = createCapytorioMapPreset('desert_frontier', 704444);
    const cfgE = createCapytorioMapPreset('rich_resources', 705555);
    const cfgF = createCapytorioMapPreset('default', 706666);
    const cfgG = createCapytorioMapPreset('rail_world', 707777);

    // Compile A (miss)
    setActiveCapytorioMapGen(cfgA);
    const revAfterA = getCapytorioMapGenRevision();
    const diagAfterA = getFactorioMapGenDiagnostics();
    assert.equal(diagAfterA.maxCachedKernels, 6);
    assert.ok(diagAfterA.cachedKernels <= 6);

    // 1. Same-config fast-path: cloned AND unsanitized-equivalent (-0, clamped, extra key) must no-op
    setActiveCapytorioMapGen(cloneCapytorioMapGenConfig(cfgA));
    const unsanitizedEquiv = {
      ...cloneCapytorioMapGenConfig(cfgA),
      moistureBias: -0,
      waterScale: cfgA.waterScale,
      resources: {
        ...cloneCapytorioMapGenConfig(cfgA).resources,
        iron_ore: { ...cfgA.resources.iron_ore, size: 1 },
      },
      extraIgnoredProp: 999,
    } as CapytorioMapGenConfig;
    setActiveCapytorioMapGen(unsanitizedEquiv);

    const diagAfterSame = getFactorioMapGenDiagnostics();
    assert.equal(
      getCapytorioMapGenRevision(),
      revAfterA,
      'Same sanitized config must NOT increment mapGenRevision'
    );
    assert.equal(
      diagAfterSame.heapResets,
      diagAfterA.heapResets,
      'Same sanitized config must NOT call FactorioNoise.resetHeap()'
    );
    assert.equal(
      diagAfterSame.kernelCacheMisses,
      diagAfterA.kernelCacheMisses,
      'Same sanitized config must NOT trigger a cache miss'
    );
    assert.equal(
      diagAfterSame.kernelSameConfigSkips,
      diagAfterA.kernelSameConfigSkips + 2,
      'Same sanitized config must increment kernelSameConfigSkips'
    );

    // 2. Preset metadata sensitivity: switching preset label updates active config & bumps revision
    const cfgACustomLabel = cloneCapytorioMapGenConfig(cfgA);
    cfgACustomLabel.preset = 'custom';
    setActiveCapytorioMapGen(cfgACustomLabel);
    assert.equal(getActiveCapytorioMapGen().preset, 'custom');
    assert.equal(getCapytorioMapGenRevision(), revAfterA + 1);

    // Switch back to cfgA (now cache HIT since cfgA is still in the 6-entry cache)
    const diagBeforeHitA0 = getFactorioMapGenDiagnostics();
    setActiveCapytorioMapGen(cfgA);
    assert.equal(getActiveCapytorioMapGen().preset, 'default');
    assert.equal(getCapytorioMapGenRevision(), revAfterA + 2);
    assert.equal(getFactorioMapGenDiagnostics().heapResets, diagBeforeHitA0.heapResets);

    // Sample baseline cached tiles & clipmap on cfgA before compiling B..F
    const baseA00 = sampleCapytorioTerrainDetail(0, 0).factorioTileName;
    const baseA3m2 = sampleCapytorioTerrainDetail(96, -64).factorioTileName;
    const baseAClip00 = Uint8Array.from(getOrBakeCapytorioClipmapChunkRGBA(1, 0, 0));

    // Compile B, C, D, E, F to fill all 6 slots: [A, B, C, D, E, F]
    const diagBeforeB = getFactorioMapGenDiagnostics();
    const revBeforeB = getCapytorioMapGenRevision();
    setActiveCapytorioMapGen(cfgB);
    const diagAfterB = getFactorioMapGenDiagnostics();
    assert.equal(diagAfterB.heapResets, diagBeforeB.heapResets + 1);
    assert.equal(diagAfterB.kernelCacheMisses, diagBeforeB.kernelCacheMisses + 1);
    assert.equal(getCapytorioMapGenRevision(), revBeforeB + 1);

    const revBeforeC = getCapytorioMapGenRevision();
    setActiveCapytorioMapGen(cfgC);
    const diagAfterC = getFactorioMapGenDiagnostics();
    assert.equal(diagAfterC.heapResets, diagAfterB.heapResets + 1);
    assert.equal(diagAfterC.kernelCacheMisses, diagAfterB.kernelCacheMisses + 1);
    assert.equal(getCapytorioMapGenRevision(), revBeforeC + 1);

    setActiveCapytorioMapGen(cfgD);
    setActiveCapytorioMapGen(cfgE);
    setActiveCapytorioMapGen(cfgF);
    const diagAfterF = getFactorioMapGenDiagnostics();
    assert.equal(diagAfterF.cachedKernels, 6, 'LRU cache must hold [A, B, C, D, E, F]');

    // 3. Switch back to A -> LRU cache HIT: NO resetHeap(), YES mapGenRevision++!
    const revBeforeHitA = getCapytorioMapGenRevision();
    setActiveCapytorioMapGen(cfgA);
    const diagAfterHitA = getFactorioMapGenDiagnostics();
    assert.equal(
      diagAfterHitA.kernelCacheHits,
      diagAfterF.kernelCacheHits + 1,
      'Switching back to A must hit the LRU kernel cache'
    );
    assert.equal(
      diagAfterHitA.heapResets,
      diagAfterF.heapResets,
      'LRU cache hit must NOT call FactorioNoise.resetHeap()'
    );
    assert.equal(
      diagAfterHitA.kernelCacheMisses,
      diagAfterF.kernelCacheMisses,
      'LRU cache hit must NOT increment kernelCacheMisses'
    );
    assert.equal(
      getCapytorioMapGenRevision(),
      revBeforeHitA + 1,
      'LRU cache hit MUST increment mapGenRevision so 3D ground deck and clipmap repaint'
    );

    // Verify cached chunks AND brand-new uncached chunks/clipmap after intermediate resetHeap()
    assert.equal(sampleCapytorioTerrainDetail(0, 0).factorioTileName, baseA00);
    assert.equal(sampleCapytorioTerrainDetail(96, -64).factorioTileName, baseA3m2);
    assert.deepEqual(
      Array.from(getOrBakeCapytorioClipmapChunkRGBA(1, 0, 0)),
      Array.from(baseAClip00)
    );

    // Sample brand-new uncached chunk (6, -5) and overview clipmaps scale 16 & scale 64 on cache-hit A
    const hitUncachedTiles: Array<string | undefined> = [];
    for (let dy = 0; dy < 8; dy++) {
      for (let dx = 0; dx < 8; dx++) {
        hitUncachedTiles.push(
          sampleCapytorioTerrainDetail(6 * 32 + dx * 4, -5 * 32 + dy * 4).factorioTileName
        );
      }
    }
    const hitUncachedClip16 = Uint8Array.from(getOrBakeCapytorioClipmapChunkRGBA(16, 1, -1));
    const hitUncachedClip64 = Uint8Array.from(getOrBakeCapytorioClipmapChunkRGBA(64, 0, 0));

    // 4. LRU eviction order: cache order is currently [B, C, D, E, F, A]; compiling G evicts oldest (B)
    const diagBeforeG = getFactorioMapGenDiagnostics();
    setActiveCapytorioMapGen(cfgG);
    const diagAfterG = getFactorioMapGenDiagnostics();
    assert.equal(diagAfterG.heapResets, diagBeforeG.heapResets + 1);
    assert.equal(diagAfterG.cachedKernels, 6, 'LRU cache must never exceed 6 entries');

    // C and A must still be warm HITs (zero heapResets)
    setActiveCapytorioMapGen(cfgC);
    assert.equal(getFactorioMapGenDiagnostics().heapResets, diagAfterG.heapResets);
    setActiveCapytorioMapGen(cfgA);
    assert.equal(getFactorioMapGenDiagnostics().heapResets, diagAfterG.heapResets);

    // B was evicted -> switching to B must be a MISS (heapResets + 1)
    const diagBeforeMissB = getFactorioMapGenDiagnostics();
    setActiveCapytorioMapGen(cfgB);
    const diagAfterMissB = getFactorioMapGenDiagnostics();
    assert.equal(
      diagAfterMissB.heapResets,
      diagBeforeMissB.heapResets + 1,
      'Evicted oldest entry B must trigger a cache miss and resetHeap()'
    );
    assert.equal(diagAfterMissB.kernelCacheMisses, diagBeforeMissB.kernelCacheMisses + 1);

    // Force fresh compile of A (evict A by pushing 6 other configs) and verify bit-identical match
    setActiveCapytorioMapGen(cfgC);
    setActiveCapytorioMapGen(cfgD);
    setActiveCapytorioMapGen(cfgE);
    setActiveCapytorioMapGen(cfgF);
    setActiveCapytorioMapGen(cfgG);
    setActiveCapytorioMapGen(createCapytorioMapPreset('island', 708888));
    setActiveCapytorioMapGen(cfgA);
    const freshUncachedTiles: Array<string | undefined> = [];
    for (let dy = 0; dy < 8; dy++) {
      for (let dx = 0; dx < 8; dx++) {
        freshUncachedTiles.push(
          sampleCapytorioTerrainDetail(6 * 32 + dx * 4, -5 * 32 + dy * 4).factorioTileName
        );
      }
    }
    const freshUncachedClip16 = Uint8Array.from(getOrBakeCapytorioClipmapChunkRGBA(16, 1, -1));
    const freshUncachedClip64 = Uint8Array.from(getOrBakeCapytorioClipmapChunkRGBA(64, 0, 0));
    assert.deepEqual(
      hitUncachedTiles,
      freshUncachedTiles,
      'Cache-hit kernel must produce bit-identical uncached full-chunk tiles after intermediate resetHeap()'
    );
    assert.deepEqual(
      Array.from(hitUncachedClip16),
      Array.from(freshUncachedClip16),
      'Cache-hit kernel must produce bit-identical uncached scale-16 overview clipmap RGBA after intermediate resetHeap()'
    );
    assert.deepEqual(
      Array.from(hitUncachedClip64),
      Array.from(freshUncachedClip64),
      'Cache-hit kernel must produce bit-identical uncached scale-64 overview clipmap RGBA after intermediate resetHeap()'
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioTerrainGen: quantized cache key absorbs IEEE-754 float noise and Factorio f32 exchange-string round-trips while separating distinct slider steps', async () => {
  try {
    // 1. IEEE-754 0.1 + 0.2 vs 0.3 hits the same-config fast-path cleanly
    const cfg03 = createCapytorioMapPreset('default', 811223);
    cfg03.preset = 'custom';
    cfg03.moistureBias = 0.3;
    setActiveCapytorioMapGen(cfg03);
    const revBeforeNoise = getCapytorioMapGenRevision();
    const diagBeforeNoise = getFactorioMapGenDiagnostics();

    const cfg01Plus02 = cloneCapytorioMapGenConfig(cfg03);
    cfg01Plus02.moistureBias = 0.1 + 0.2; // 0.30000000000000004
    setActiveCapytorioMapGen(cfg01Plus02);
    const diagAfterNoise = getFactorioMapGenDiagnostics();
    assert.equal(getCapytorioMapGenRevision(), revBeforeNoise, '0.1+0.2 vs 0.3 must NOT bump mapGenRevision');
    assert.equal(diagAfterNoise.heapResets, diagBeforeNoise.heapResets, '0.1+0.2 vs 0.3 must NOT reset WASM heap');
    assert.equal(
      diagAfterNoise.kernelSameConfigSkips,
      diagBeforeNoise.kernelSameConfigSkips + 1,
      '0.1+0.2 vs 0.3 must hit same-config fast-path'
    );

    // Distinct slider step (0.01) MUST still produce a distinct key and bump revision
    const cfgDistinctStep = cloneCapytorioMapGenConfig(cfg03);
    cfgDistinctStep.moistureBias = 0.31;
    setActiveCapytorioMapGen(cfgDistinctStep);
    assert.equal(
      getCapytorioMapGenRevision(),
      revBeforeNoise + 1,
      'Distinct 0.01 slider step must remain distinct and bump mapGenRevision'
    );

    // 2. Factorio f32 exchange-string encode -> decode round-trip on desert_frontier & rail_world
    for (const presetId of ['desert_frontier', 'rail_world'] as const) {
      const customBase = createCapytorioMapPreset(presetId, presetId === 'desert_frontier' ? 812345 : 813456);
      customBase.preset = 'custom';
      setActiveCapytorioMapGen(customBase);
      const revBeforeRoundTrip = getCapytorioMapGenRevision();
      const diagBeforeRoundTrip = getFactorioMapGenDiagnostics();

      const encoded = await encodeFactorioMapExchangeString(customBase);
      const decoded = await decodeFactorioMapExchangeString(encoded);
      assert.equal(decoded.ok, true, `${presetId} exchange string must decode cleanly`);
      assert.ok(decoded.config, `${presetId} decoded config must exist`);
      assert.equal(
        areCapytorioMapGenConfigsEqual(customBase, decoded.config),
        true,
        `${presetId} decoded config must equal base config`
      );

      setActiveCapytorioMapGen(decoded.config);
      const diagAfterRoundTrip = getFactorioMapGenDiagnostics();
      assert.equal(
        getCapytorioMapGenRevision(),
        revBeforeRoundTrip,
        `${presetId} f32 exchange round-trip must NOT bump mapGenRevision`
      );
      assert.equal(
        diagAfterRoundTrip.heapResets,
        diagBeforeRoundTrip.heapResets,
        `${presetId} f32 exchange round-trip must NOT reset WASM heap`
      );
      assert.equal(
        diagAfterRoundTrip.kernelSameConfigSkips,
        diagBeforeRoundTrip.kernelSameConfigSkips + 1,
        `${presetId} f32 exchange round-trip must hit same-config fast-path`
      );
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('3-channel macro WASM kernel samples O(1) far-field terrain up to Ring 5 (327.68 km) and planetary scales', () => {
  resetActiveCapytorioMapGenToDefault();
  try {
    // Verify 10-ring strict 2x dyadic clipmap includes outermost Ring 9 at scale 512 (327.68 km span)
    assert.equal(CAPYTORIO_CLIPMAP_RINGS.length, 10);
    const outerRing = CAPYTORIO_CLIPMAP_RINGS[CAPYTORIO_CLIPMAP_RINGS.length - 1];
    assert.equal(outerRing.scale, 512);
    assert.equal(outerRing.worldSpanMeters, 327_680);
    assert.equal(outerRing.renderOrder, -19);

    const cfg = getActiveCapytorioMapGen();
    // Verify far-field arbitrary scale sampling (64..16384 tiles/px = 41 km .. 10,486 km)
    for (const scale of [64, 256, 512, 4096, 16384]) {
      const rgba = bakeCapytorioMacroClipmapChunkRGBA(cfg, scale, 0, 0);
      assert.equal(rgba.length, 32 * 32 * 4);
      const uniqueColors = new Set<number>();
      for (let i = 0; i < rgba.length; i += 4) {
        assert.equal(rgba[i + 3], 255);
        uniqueColors.add((rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2]);
      }
      assert.ok(
        uniqueColors.size >= 4,
        `Macro kernel at scale ${scale} must produce multi-tone Capys World biomes (got ${uniqueColors.size})`
      );
    }

    // Verify getOrBakeCapytorioClipmapChunkRGBA routes scale >= 64 cleanly including Ring 5 (512)
    const ring5Chunk = getOrBakeCapytorioClipmapChunkRGBA(512, 0, 0);
    assert.equal(ring5Chunk.length, 32 * 32 * 4);
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Seed-faithful equirectangular Capys World planet map differentiates presets and binds cleanly to SeamlessUniverseSimulator', () => {
  resetActiveCapytorioMapGenToDefault();
  try {
    const defaultCfg = createCapytorioMapPreset('default', 424242);
    const islandCfg = createCapytorioMapPreset('island', 424242);
    const desertCfg = createCapytorioMapPreset('desert_frontier', 424242);

    const defaultMap = bakeNauvisPlanetEquirectangularMap(defaultCfg, 64, 32);
    const islandMap = bakeNauvisPlanetEquirectangularMap(islandCfg, 64, 32);
    const desertMap = bakeNauvisPlanetEquirectangularMap(desertCfg, 64, 32);

    assert.equal(defaultMap.rgba.length, 64 * 32 * 4);
    assert.ok(defaultMap.landFraction > 0.25 && defaultMap.landFraction < 0.95);
    assert.ok(
      islandMap.landFraction < defaultMap.landFraction * 0.5,
      `Island preset must produce a water-dominated ocean planet (${islandMap.landFraction.toFixed(3)} < ${defaultMap.landFraction.toFixed(3)})`
    );

    // Alpha encodes smooth landMask (0=ocean .. 255=land)
    let hasOceanAlpha = false;
    let hasLandAlpha = false;
    for (let i = 3; i < defaultMap.rgba.length; i += 4) {
      if (defaultMap.rgba[i] < 64) hasOceanAlpha = true;
      if (defaultMap.rgba[i] > 190) hasLandAlpha = true;
    }
    assert.ok(hasOceanAlpha && hasLandAlpha, 'Planet map alpha must encode both ocean and dry land masks');

    // Desert frontier average planet tint is warmer (higher R - G delta) than default lush Capys World
    const defR = (defaultMap.avgColorHex >> 16) & 0xff;
    const defG = (defaultMap.avgColorHex >> 8) & 0xff;
    const desR = (desertMap.avgColorHex >> 16) & 0xff;
    const desG = (desertMap.avgColorHex >> 8) & 0xff;
    assert.ok(
      desR - desG > defR - defG,
      `Desert frontier planet tint (0x${desertMap.avgColorHex.toString(16)}) should be warmer than default Capys World (0x${defaultMap.avgColorHex.toString(16)})`
    );

    // Worker bridge sync fallback & revision invalidation (zero hanging timers/workers in Node.js)
    const bridge = new CapytorioTerrainWorkerBridge();
    try {
      bridge.syncConfig(1, defaultCfg, false);
      const baked1 = bridge.requestPlanetMap(64, 32, true);
      assert.ok(baked1 && baked1.revision === 1);
      assert.equal(bridge.getBakedPlanetMap()?.revision, 1);

      // Advancing revision invalidates cached planet map cleanly
      bridge.syncConfig(2, desertCfg, false);
      assert.equal(bridge.getBakedPlanetMap(), null);
      const baked2 = bridge.requestPlanetMap(64, 32, true);
      assert.ok(baked2 && baked2.revision === 2);
      assert.notEqual(baked1.avgColorHex, baked2.avgColorHex);
    } finally {
      bridge.dispose();
    }

    // Verify SeamlessUniverseSimulator keeps Earth free of Capys World mapgen and binds Capys World on its own planet
    const prevDocument = (globalThis as unknown as { document?: unknown }).document;
    (globalThis as unknown as { document: unknown }).document = {
      createElement: () => ({
        width: 64,
        height: 64,
        getContext: () => ({
          createRadialGradient: () => ({ addColorStop: () => {} }),
          fillStyle: '',
          fillRect: () => {},
        }),
      }),
    };
    const sim = new SeamlessUniverseSimulator(true);
    try {
      sim.setCapytorioPlanetSurfaceMap(
        desertMap.rgba,
        desertMap.width,
        desertMap.height,
        desertMap.avgColorHex
      );
      const focal = new THREE.Vector3(0, 0, 0);
      const skyOut = new THREE.Color();

      // Default focus is Earth (Forest Games home world): Capys World map upload must NOT stamp Earth
      sim.updateForLogScale(6.5, 0.016, 'auto', focal, skyOut, 1.0, false, 'natural', false, false, 'forest');
      const earthDefaultState = sim.getCapysWorldPlanetSurfaceDebugState();
      assert.equal(earthDefaultState.focusedPlanetId, 'earth');
      assert.equal(earthDefaultState.hasMap, false);
      assert.equal(earthDefaultState.globeBlend, 0.0);

      // Focus Capys World at planetary orbit scale (logScale 6.5): uCapysWorldBlend = 1.0
      sim.setFocusedOrbitalPlanet('capys_world');
      const regionalLevel = bakeNauvisOrbitalPyramidLevel(desertCfg, 4096, 32, 0, 0);
      const continentalLevel = bakeNauvisOrbitalPyramidLevel(desertCfg, 16384, 32, 0, 0);
      assert.equal(regionalLevel.rgba.length, 32 * 32 * 4);
      assert.equal(continentalLevel.rgba.length, 32 * 32 * 4);
      sim.setCapytorioPlanetSurfaceMap(
        desertMap.rgba,
        desertMap.width,
        desertMap.height,
        desertMap.avgColorHex,
        {
          regionalSize: regionalLevel.size,
          regionalSpanTiles: regionalLevel.spanTiles,
          regionalRgba: regionalLevel.rgba,
          continentalSize: continentalLevel.size,
          continentalSpanTiles: continentalLevel.spanTiles,
          continentalRgba: continentalLevel.rgba,
        }
      );
      const dummyDetailTex = new THREE.DataTexture(new Uint8Array(16), 2, 2, THREE.RGBAFormat);
      sim.setCapytorioDetailSurfaceTexture(dummyDetailTex, 0, 0, 131_072, 0, 0);

      sim.updateForLogScale(6.5, 0.016, 'auto', focal, skyOut, 1.0, false, 'natural', true, true, 'capytorio');
      const capyState = sim.getCapysWorldPlanetSurfaceDebugState();
      assert.equal(capyState.focusedPlanetId, 'capys_world');
      assert.equal(capyState.hasMap, true);
      assert.equal(capyState.width, 64);
      assert.equal(capyState.height, 32);
      assert.equal(capyState.avgColorHex, desertMap.avgColorHex);
      assert.equal(capyState.globeBlend, 1.0);
      assert.equal(capyState.hasRegionalPyramid, true);
      assert.equal(capyState.hasContinentalPyramid, true);
      assert.equal(capyState.detailSpanTiles, 131_072);
      assert.equal(capyState.planetCloudsVisible, false, 'Orbital planet cloud layers must stay hidden');

      // High-altitude Capytorio surface zoom (260 km, logAlt ~5.415) with forceSurfaceTangentLock=true
      // must keep the globe strictly tangent at y = 0 (blend === 1.0) so the camera never goes underground
      // inside the backface-culled sphere, with zero clouds and zero additive blue Rayleigh washout!
      sim.updateForLogScale(5.415, 0.016, 'auto', focal, skyOut, 1.0, false, 'natural', true, true, 'capytorio', true);
      const lockedState = sim.getCapysWorldPlanetSurfaceDebugState();
      assert.equal(lockedState.planetSurfaceFocusBlend, 1.0, 'High-altitude surface zoom must keep planet surface tangent-locked at blend=1.0');
      assert.equal(lockedState.planetCloudsVisible, false, 'High-altitude planet globe must have zero clouds');
      assert.equal(lockedState.planetRayleighVisible, false, 'Additive Rayleigh shell must be suppressed below 630 km while looking down');
      assert.ok(lockedState.detailTierFade > 0.85, `Detail tier should stay strong at 260 km (got ${lockedState.detailTierFade})`);
      assert.equal(lockedState.regionalTierFade, 1.0, 'Regional tier must stay at 1.0 at 260 km');
      assert.equal(lockedState.continentalTierFade, 1.0, 'Continental tier must stay at 1.0 at 260 km');

      // Mid-orbit (1,200 km, logAlt ~6.079): Ring 9 detail is fully dissolved (0) to avoid central gray coin,
      // while Regional is smoothly mid-fade and Continental remains active
      sim.updateForLogScale(6.079, 0.016, 'auto', focal, skyOut, 1.0, false, 'natural', true, true, 'capytorio', true);
      const midOrbitState = sim.getCapysWorldPlanetSurfaceDebugState();
      assert.equal(midOrbitState.detailTierFade, 0, 'Ring 9 detail must dissolve completely before 1,200 km');
      assert.ok(
        midOrbitState.regionalTierFade > 0.1 && midOrbitState.regionalTierFade < 0.9,
        `Regional tier should be smoothly mid-fade at 1,200 km (got ${midOrbitState.regionalTierFade})`
      );
      assert.equal(midOrbitState.continentalTierFade, 1.0, 'Continental tier should stay active at 1,200 km');

      // Deep orbital globe (4,854 km -> 12,610 km, logAlt 6.686..7.10): all 3 inner pyramid tiers fade to 0
      // so the unified 1024x512 planetary globe renders with zero concentric texture circles!
      sim.updateForLogScale(6.686, 0.016, 'auto', focal, skyOut, 1.0, false, 'natural', true, true, 'capytorio', true);
      const deep4854State = sim.getCapysWorldPlanetSurfaceDebugState();
      assert.equal(deep4854State.detailTierFade, 0, 'Detail tier must be 0 at 4,854 km');
      assert.equal(deep4854State.regionalTierFade, 0, 'Regional tier must be 0 at 4,854 km');
      assert.equal(deep4854State.continentalTierFade, 0, 'Continental tier must be 0 at 4,854 km');

      // Continuing smoothly out to full low-orbit globe view (~12,610 km, logAlt 7.10) keeps tangent lock
      // at blend === 1.0, zero clouds, and fades in the sapphire Rayleigh atmospheric limb around the curved horizon
      sim.updateForLogScale(7.10, 0.016, 'auto', focal, skyOut, 1.0, false, 'natural', true, true, 'capytorio', true);
      const lowOrbitState = sim.getCapysWorldPlanetSurfaceDebugState();
      assert.equal(lowOrbitState.planetSurfaceFocusBlend, 1.0, 'Low-orbit on-foot view must keep planet surface tangent-locked');
      assert.equal(lowOrbitState.planetCloudsVisible, false, 'Low-orbit globe must remain cloud-free');
      assert.equal(lowOrbitState.planetRayleighVisible, true, 'Curved low-orbit horizon should show sapphire Rayleigh limb glow');
      assert.equal(lowOrbitState.detailTierFade, 0);
      assert.equal(lowOrbitState.regionalTierFade, 0);
      assert.equal(lowOrbitState.continentalTierFade, 0);
      dummyDetailTex.dispose();

      // Switching orbital focus to Earth (Forest Games): uCapysWorldBlend resets to 0.0 so Earth stays untouched
      sim.setFocusedOrbitalPlanet('earth');
      sim.updateForLogScale(6.5, 0.016, 'auto', focal, skyOut, 1.0, false, 'natural', false, false, 'forest');
      const earthReturnState = sim.getCapysWorldPlanetSurfaceDebugState();
      assert.equal(earthReturnState.focusedPlanetId, 'earth');
      assert.equal(earthReturnState.hasMap, false);
      assert.equal(earthReturnState.globeBlend, 0.0);
    } finally {
      sim.dispose();
      if (prevDocument === undefined) {
        delete (globalThis as unknown as { document?: unknown }).document;
      } else {
        (globalThis as unknown as { document: unknown }).document = prevDocument;
      }
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Space Age multi-planet WASM mapgen generates all 5 planets (Capys World, Lava World, Swamp World, Zappy World, Penguin World) and binds 3D orbital globes', () => {
  const prevDocument = (globalThis as unknown as { document?: unknown }).document;
  try {
    const cfg = cloneCapytorioMapGenConfig(DEFAULT_CAPYTORIO_MAP_GEN_CONFIG);
    cfg.seed = 424242;
    setActiveCapytorioMapGen(cfg, 'capys_world');

    const avgColors = new Map<CapytorioPlanetId, number>();
    const expectedTilePrefixes: Record<CapytorioPlanetId, string[]> = {
      capys_world: ['grass-', 'dirt-', 'sand-', 'red-desert-', 'water', 'deepwater', 'dry-dirt'],
      lava_world: ['volcanic-', 'lava'],
      swamp_world: ['swamp-', 'wetland-', 'lowland-', 'midland-', 'highland-', 'natural-'],
      zappy_world: ['zappy-', 'oil-ocean-'],
      penguin_world: ['snow-', 'ice-', 'brash-ice', 'ammoniacal-ocean'],
    };

    (globalThis as unknown as { document: unknown }).document = {
      createElement: () => ({
        width: 64,
        height: 64,
        getContext: () => ({
          createRadialGradient: () => ({ addColorStop: () => {} }),
          fillStyle: '',
          fillRect: () => {},
        }),
      }),
    };
    const sim = new SeamlessUniverseSimulator(true);
    try {
      for (const pid of CAPYTORIO_PLANET_IDS) {
        setActiveCapytorioPlanet(pid);
        assert.equal(getActiveCapytorioPlanet(), pid);

        // 1. Spawn pad at (0, 0) is always solid dry land so UFO lands safely on every planet
        const spawnTile = sampleCapytorioTerrainDetail(0, 0);
        assert.equal(spawnTile.isWater, false, `${pid} spawn tile (0,0) must be solid for UFO touchdown`);

        // 2. Sample a grid to confirm genuine Factorio planet tile names & distinct terrain
        const seenTiles = new Set<string>();
        for (let gz = -48; gz <= 48; gz += 8) {
          for (let gx = -48; gx <= 48; gx += 8) {
            const s = sampleCapytorioTerrainDetail(gx, gz);
            if (s.factorioTileName) seenTiles.add(s.factorioTileName);
          }
        }
        assert.ok(seenTiles.size >= 2, `${pid} must generate varied Factorio tiles, got ${[...seenTiles].join(', ')}`);
        const matchesExpected = [...seenTiles].some((tn) =>
          expectedTilePrefixes[pid].some((pre) => tn.startsWith(pre))
        );
        assert.ok(
          matchesExpected,
          `${pid} sampled tiles must match authentic Factorio ${pid} prototypes, got ${[...seenTiles].join(', ')}`
        );

        // 3. Macro clipmap chunk & equirectangular globe bake cleanly via WASM SIMD
        const macroChunk = bakeCapytorioMacroClipmapChunkRGBA(cfg, 64, 0, 0, pid);
        assert.equal(macroChunk.length, 32 * 32 * 4);

        const planetMap = bakePlanetEquirectangularMap(pid, cfg, 64, 32, false);
        assert.equal(planetMap.planetId, pid);
        assert.equal(planetMap.rgba.length, 64 * 32 * 4);
        avgColors.set(pid, planetMap.avgColorHex);

        // 4. 2D World Gen preview helper renders opaque pixels for every planet
        const preview = renderCapytorioPlanetPreviewRgba(pid, cfg, 4, 2);
        assert.equal(preview.size, 64);
        assert.equal(preview.rgba.length, 64 * 64 * 4);
        assert.equal(preview.rgba[3], 255);

        // 5. Bind onto SeamlessUniverseSimulator's 3D Solar System & close-up orbital globe
        sim.setCapytorioPlanetSurfaceMap(
          planetMap.rgba,
          planetMap.width,
          planetMap.height,
          planetMap.avgColorHex,
          planetMap,
          pid
        );
      }

      // All 5 planets must produce distinct planetary albedo signatures
      assert.equal(new Set(avgColors.values()).size, 5, 'All 5 Space Age planets should have distinct average colors');

      // Focusing each planet switches SeamlessUniverseSimulator cleanly and updates debug state
      const focal = new THREE.Vector3(0, 0, 0);
      const skyOut = new THREE.Color();
      for (const pid of CAPYTORIO_PLANET_IDS) {
        sim.setFocusedCapytorioPlanet(pid);
        sim.updateForLogScale(7.1, 0.016, 'auto', focal, skyOut, 1.0, false, 'natural', true, true, 'capytorio');
        const dbg = sim.getCapysWorldPlanetSurfaceDebugState();
        assert.equal(dbg.focusedPlanetId, pid);
        assert.equal(dbg.bakedPlanetCount, 5);
        assert.equal(dbg.hasMap, true);
        assert.equal(dbg.globeBlend, 1.0);
        assert.equal(dbg.avgColorHex, avgColors.get(pid));
      }

      // Smooth interplanetary solar-system focus interpolation works without throwing
      sim.setInterplanetarySolarFocus('capys_world', 'lava_world', 0.5, true);
      sim.updateForLogScale(11.45, 0.016, 'auto', focal, skyOut, 1.0, false, 'natural', true, true, 'capytorio');
      sim.setInterplanetarySolarFocus('lava_world', 'lava_world', 1.0, false);
    } finally {
      sim.dispose();
      if (prevDocument === undefined) {
        delete (globalThis as unknown as { document?: unknown }).document;
      } else {
        (globalThis as unknown as { document: unknown }).document = prevDocument;
      }
    }
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Off-thread gameplay chunk bake, cache injection parity, stale-revision rejection, and async WorldGen preview', async () => {
  resetActiveCapytorioMapGenToDefault();
  const cfg = createCapytorioMapPreset('default', 246810);
  try {
    setActiveCapytorioPlanet('capys_world');
    setActiveCapytorioMapGen(cfg);

    // Target a chunk far enough from origin so it is not yet cached
    const testCx = 7;
    const testCy = -5;
    assert.equal(hasCachedCapytorioGameplayChunk(testCx, testCy), false);

    // Bake chunk via the pure worker helper (returns transferable owned TypedArrays)
    const baked = bakeCapytorioGameplayChunkForWorker('capys_world', cfg, testCx, testCy);
    assert.equal(baked.cx, testCx);
    assert.equal(baked.cy, testCy);
    assert.equal(baked.tileIds.length, 32 * 32);
    assert.equal(baked.resKind.length, 32 * 32);
    assert.equal(baked.resAmount.length, 32 * 32);
    assert.equal(baked.treeStyle.length, 32 * 32);
    assert.equal(baked.treeOffX.length, 32 * 32);
    assert.equal(baked.treeOffZ.length, 32 * 32);

    // Evict the 6-entry kernel LRU to simulate receiving `baked` from a separate worker thread
    const flushKernelLru = () => {
      for (let s = 1; s <= 7; s++) {
        setActiveCapytorioMapGen(createCapytorioMapPreset('desert_frontier', 980000 + s));
      }
      setActiveCapytorioMapGen(cfg);
    };
    flushKernelLru();
    const freshRev = getCapytorioMapGenRevision();
    assert.equal(hasCachedCapytorioGameplayChunk(testCx, testCy), false);

    // Stale revision or mismatched planet MUST be rejected cleanly
    assert.equal(injectPrebakedCapytorioGameplayChunk(freshRev - 1, 'capys_world', baked), false);
    assert.equal(injectPrebakedCapytorioGameplayChunk(freshRev, 'lava_world', baked), false);
    assert.equal(hasCachedCapytorioGameplayChunk(testCx, testCy), false);

    // Matching revision + planet hydrates directly into the gameplay chunk cache
    assert.equal(injectPrebakedCapytorioGameplayChunk(freshRev, 'capys_world', baked), true);
    assert.equal(hasCachedCapytorioGameplayChunk(testCx, testCy), true);

    // Sample injected tiles, resources, and trees
    const injectedSamples: Array<{ tileId: string; resKind: string | null; resAmount: number; tree: boolean }> = [];
    for (let ly = 0; ly < 32; ly += 4) {
      for (let lx = 0; lx < 32; lx += 4) {
        const gx = testCx * 32 + lx;
        const gz = testCy * 32 + ly;
        const t = sampleCapytorioTerrainDetail(gx, gz);
        const r = sampleCapytorioBaseResource(gx, gz);
        const tr = sampleCapytorioTreeDetail(gx, gz);
        injectedSamples.push({
          tileId: t.factorioTileName ?? t.type,
          resKind: r ? r.resource : null,
          resAmount: r ? r.initialAmount : 0,
          tree: tr.hasTree,
        });
      }
    }

    // Flush kernel LRU and sample synchronously -> must match bit-for-bit
    flushKernelLru();
    assert.equal(hasCachedCapytorioGameplayChunk(testCx, testCy), false);
    let idx = 0;
    for (let ly = 0; ly < 32; ly += 4) {
      for (let lx = 0; lx < 32; lx += 4) {
        const gx = testCx * 32 + lx;
        const gz = testCy * 32 + ly;
        const t = sampleCapytorioTerrainDetail(gx, gz);
        const r = sampleCapytorioBaseResource(gx, gz);
        const tr = sampleCapytorioTreeDetail(gx, gz);
        const expected = injectedSamples[idx++];
        assert.equal(t.factorioTileName ?? t.type, expected.tileId, `Tile parity mismatch at (${gx},${gz})`);
        assert.equal(r ? r.resource : null, expected.resKind, `Resource kind mismatch at (${gx},${gz})`);
        assert.equal(r ? r.initialAmount : 0, expected.resAmount, `Resource amount mismatch at (${gx},${gz})`);
        assert.equal(tr.hasTree, expected.tree, `Tree presence mismatch at (${gx},${gz})`);
      }
    }

    // Async WorldGen preview falls back deterministically in Node and matches synchronous render
    const syncPreview = renderCapytorioPlanetPreviewRgba('capys_world', cfg, 4, 2);
    const asyncPreview = await renderCapytorioPlanetPreviewRgbaAsync('capys_world', cfg, 4, 2);
    assert.equal(asyncPreview.size, syncPreview.size);
    assert.deepEqual(asyncPreview.rgba, syncPreview.rgba);

    // Bridge prefetch in non-Worker Node environment is a safe zero-throw no-op
    const bridge = new CapytorioTerrainWorkerBridge();
    bridge.syncConfig(getCapytorioMapGenRevision(), cfg, false, 'capys_world');
    bridge.prefetchGameplayChunksAround(0, 0, 2);
    assert.equal(bridge.getGameplayChunksHydratedCount(), 0);
    bridge.dispose();
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Strict 2x dyadic 10-ring clipmap ladder, Ultra 1024px mode & progressive factory LOD transition math', () => {
  // Standard 512px: Rings 0..8 use 512x512 textures; outermost Ring 9 keeps 327.68 km orbital coverage
  assert.equal(CAPYTORIO_CLIPMAP_RINGS.length, 10);
  for (let i = 0; i <= 8; i++) {
    assert.equal(CAPYTORIO_CLIPMAP_RINGS[i].texSize, 512, `Standard Ring ${i} must be 512x512`);
    if (i > 0) {
      assert.equal(
        CAPYTORIO_CLIPMAP_RINGS[i].scale,
        CAPYTORIO_CLIPMAP_RINGS[i - 1].scale * 2,
        `Strict 2x dyadic step required at Ring ${i}`
      );
    }
  }
  assert.equal(CAPYTORIO_CLIPMAP_RINGS[9].scale, 512);
  assert.equal(CAPYTORIO_CLIPMAP_RINGS[0].worldSpanMeters, 1_280, 'Standard Ring 0 spans 1.28 km');
  assert.equal(CAPYTORIO_CLIPMAP_RINGS[1].worldSpanMeters, 2_560, 'Standard Ring 1 spans 2.56 km');
  assert.equal(CAPYTORIO_CLIPMAP_RINGS[2].worldSpanMeters, 5_120, 'Standard Ring 2 (scale 4) spans 5.12 km');
  assert.equal(CAPYTORIO_CLIPMAP_RINGS[9].worldSpanMeters, 327_680, 'Ring 9 preserves 327.68 km coverage');

  // Ultra 1024px: Rings 0..3 double linear resolution so Ring 0 spans 2.56 km at 1 tile/texel
  assert.equal(CAPYTORIO_CLIPMAP_RINGS_ULTRA.length, 10);
  assert.equal(resolveCapytorioClipmapRings('ultra'), CAPYTORIO_CLIPMAP_RINGS_ULTRA);
  assert.equal(resolveCapytorioClipmapRings('standard'), CAPYTORIO_CLIPMAP_RINGS);
  for (let i = 0; i <= 3; i++) {
    assert.equal(CAPYTORIO_CLIPMAP_RINGS_ULTRA[i].texSize, 1024, `Ultra Ring ${i} must be 1024x1024`);
  }
  assert.equal(CAPYTORIO_CLIPMAP_RINGS_ULTRA[0].worldSpanMeters, 2_560, 'Ultra Ring 0 spans 2.56 km at 2.5 m/texel');
  assert.equal(CAPYTORIO_CLIPMAP_RINGS_ULTRA[9].worldSpanMeters, 327_680, 'Ultra Ring 9 preserves 327.68 km coverage');

  // At 1.7 km altitude: Ultra keeps Ring 0 (2.5 m/texel) at 100% alpha; Standard keeps Ring 1 (5 m/texel) & Ring 2 (10 m/texel) at 100%
  assert.equal(evaluateClipmapRingAlpha(CAPYTORIO_CLIPMAP_RINGS_ULTRA[0], 1_700, 1.0), 1.0);
  assert.equal(evaluateClipmapRingAlpha(CAPYTORIO_CLIPMAP_RINGS[1], 1_700, 1.0), 1.0);
  assert.equal(evaluateClipmapRingAlpha(CAPYTORIO_CLIPMAP_RINGS[2], 1_700, 1.0), 1.0);

  // Hardware-adaptive terrain quality resolver
  assert.equal(resolveEffectiveCapytorioTerrainQuality('ultra', { isSoftwareGl: true }), 'ultra');
  assert.equal(resolveEffectiveCapytorioTerrainQuality('standard', { hardwareConcurrency: 16 }), 'standard');
  assert.equal(
    resolveEffectiveCapytorioTerrainQuality('auto', {
      isSoftwareGl: false,
      maxTextureSize: 8192,
      hardwareConcurrency: 8,
      deviceMemoryGb: 8,
      isMobileDevice: false,
    }),
    'ultra'
  );
  assert.equal(
    resolveEffectiveCapytorioTerrainQuality('auto', {
      isSoftwareGl: true,
      maxTextureSize: 8192,
      hardwareConcurrency: 8,
      deviceMemoryGb: 8,
    }),
    'standard'
  );
  assert.equal(
    resolveEffectiveCapytorioTerrainQuality('auto', {
      isSoftwareGl: false,
      maxTextureSize: 4096,
      hardwareConcurrency: 8,
      deviceMemoryGb: 4,
      isMobileDevice: true,
    }),
    'standard'
  );

  // Progressive detail transition: close altitude has Infinity; inside [0.74..1.0]*cap it shrinks smoothly; above cap it reaches 0
  const capSettings = {
    ...DEFAULT_CAPYTORIO_LOD_SETTINGS,
    preset: 'custom' as const,
    maxFactoryAltitudeM: 1_000,
  };
  const lodClose = evaluateCapytorioAltitudeLod(600, createCapytorioAltitudeLodState(), {
    fovDeg: 58,
    viewportHeightPx: 1080,
    lodSettings: capSettings,
  });
  const lodMid = evaluateCapytorioAltitudeLod(860, createCapytorioAltitudeLodState(), {
    fovDeg: 58,
    viewportHeightPx: 1080,
    lodSettings: capSettings,
  });
  const lodHigh = evaluateCapytorioAltitudeLod(1_100, createCapytorioAltitudeLodState(), {
    fovDeg: 58,
    viewportHeightPx: 1080,
    lodSettings: capSettings,
  });
  assert.equal(lodClose.detailTransitionRadiusM, Infinity, 'Below transition band all machines render detailed');
  assert.ok(
    Number.isFinite(lodMid.detailTransitionRadiusM) && lodMid.detailTransitionRadiusM > 0,
    `Inside transition band detailTransitionRadiusM must be finite > 0 (got ${lodMid.detailTransitionRadiusM})`
  );
  assert.equal(lodHigh.detailTransitionRadiusM, 0, 'Above factory cap detailTransitionRadiusM completes handoff to stepped proxies');
  assert.equal(lodClose.beltItemScale, 1, 'Belt items stay full scale well below item ceiling');
  const lodItemTaper = evaluateCapytorioAltitudeLod(1_100, createCapytorioAltitudeLodState(), {
    fovDeg: 58,
    viewportHeightPx: 1080,
  });
  assert.ok(
    lodItemTaper.beltItemScale > 0.5 && lodItemTaper.beltItemScale < 1,
    `Belt item scale must taper smoothly approaching item ceiling (got ${lodItemTaper.beltItemScale})`
  );

  // Continuous prop & cliff scale tapers smoothly transition (0 < scale < 1) before hiding (zero 1-frame snap)
  const terrainCapSettings = {
    ...DEFAULT_CAPYTORIO_LOD_SETTINGS,
    preset: 'custom' as const,
    maxTerrainAltitudeM: 1_000,
  };
  const lodTrunkMid = evaluateCapytorioAltitudeLod(880, createCapytorioAltitudeLodState(), {
    fovDeg: 58,
    viewportHeightPx: 1080,
    lodSettings: terrainCapSettings,
  });
  assert.ok(
    lodTrunkMid.treeTrunkScale > 0 && lodTrunkMid.treeTrunkScale < 1,
    `treeTrunkScale must taper smoothly (got ${lodTrunkMid.treeTrunkScale})`
  );
  const lodCliffMid = evaluateCapytorioAltitudeLod(1_250, createCapytorioAltitudeLodState(), {
    fovDeg: 58,
    viewportHeightPx: 1080,
    lodSettings: terrainCapSettings,
  });
  assert.ok(
    lodCliffMid.cliffHeightScale > 0 && lodCliffMid.cliffHeightScale < 1,
    `cliffHeightScale must taper smoothly (got ${lodCliffMid.cliffHeightScale})`
  );

  // Default Auto preset hands off ore plates (~390 m), ore crystals (~520 m), trees (~660 m) & cliffs (~680 m)
  // cleanly into directional-shaded Ring 0-2 while keeping factory machines crisp at 600 m
  const lodAuto450 = evaluateCapytorioAltitudeLod(450, createCapytorioAltitudeLodState(), {
    fovDeg: 58,
    viewportHeightPx: 1080,
    devicePixelRatio: 2,
    lodSettings: DEFAULT_CAPYTORIO_LOD_SETTINGS,
  });
  assert.equal(lodAuto450.orePlateScale, 0, 'Flat ore plates dissolve completely by 450 m to prevent dark squares over Ring 0');
  const lodAuto700 = evaluateCapytorioAltitudeLod(700, createCapytorioAltitudeLodState(), {
    fovDeg: 58,
    viewportHeightPx: 1080,
    devicePixelRatio: 2,
    lodSettings: DEFAULT_CAPYTORIO_LOD_SETTINGS,
  });
  assert.equal(lodAuto700.treeCanopyScale, 0, '3D trees finish handing off to Ring 0-2 by 700 m');
  assert.equal(lodAuto700.cliffHeightScale, 0, '3D cliffs finish handing off to directional Ring 0-2 by 700 m');
  assert.equal(lodAuto700.useDetailedMachines, true, 'Factory buildings stay detailed at 700 m');

  // Per-archetype proxy footprint insets preserve realistic inter-building gaps instead of merging into blocky walls
  assert.ok(getCapytorioMachineProxyFootprintInset('assembler', 'assembling_machine_1') <= 0.8);
  assert.ok(getCapytorioMachineProxyFootprintInset('chest', 'small_electric_pole') <= 0.35);
  assert.ok(getCapytorioMachineProxyFootprintInset('inserter', 'inserter') <= 0.45);
});

test('computeContiguousBakedRadiusUv and CapytorioPlanetarySurfaceLayer prevent rectangular outlines and black-RGB recenter bleed', () => {
  const n = 16;
  const texSize = 512;
  const baked = new Uint8Array(n * n);
  // Empty grid -> radius 0
  assert.equal(computeContiguousBakedRadiusUv(baked, n, texSize, 4), 0);

  // Bake innermost 2x2 center chunks (slots 7..8, 7..8)
  for (let sy = 7; sy <= 8; sy++) {
    for (let sx = 7; sx <= 8; sx++) baked[sy * n + sx] = 1;
  }
  const r2x2 = computeContiguousBakedRadiusUv(baked, n, texSize, 4);
  assert.ok(r2x2 > 0.08 && r2x2 < 0.125, `2x2 center baked radius must stay strictly inset inside 0.125 (got ${r2x2})`);

  // Bake 4x4 center chunks (slots 6..9, 6..9) -> radius grows strictly monotonically
  for (let sy = 6; sy <= 9; sy++) {
    for (let sx = 6; sx <= 9; sx++) baked[sy * n + sx] = 1;
  }
  const r4x4 = computeContiguousBakedRadiusUv(baked, n, texSize, 4);
  assert.ok(r4x4 > r2x2 && r4x4 < 0.25, `4x4 center baked radius must exceed 2x2 and stay inset inside 0.25 (got ${r4x4})`);

  // All chunks baked -> full 1.0 radius
  baked.fill(1);
  assert.equal(computeContiguousBakedRadiusUv(baked, n, texSize, 4), 1.0);

  // Verify live standard <-> ultra switch & zero (0,0,0,0) pure-black unbaked pixels after recenter
  resetActiveCapytorioMapGenToDefault();
  const engine = new CapytorioFactoryEngine();
  const layer = new CapytorioPlanetarySurfaceLayer();
  try {
    assert.equal(layer.getTerrainQualityMode(), 'standard');
    assert.equal(layer.setTerrainQualityMode('ultra'), true);
    assert.equal(layer.getTerrainQualityMode(), 'ultra');
    const lod = evaluateCapytorioAltitudeLod(1_700, createCapytorioAltitudeLodState());
    layer.sync(engine, 1200, 0, 0.016, 1_700, lod, true);
    const ring0Before = layer.getRingDebugInfo(0)!;
    assert.equal(ring0Before.texSize, 1024, 'Ultra mode upgrades Ring 0 to 1024x1024');
    assert.equal(ring0Before.visible, true, 'Ultra Ring 0 remains visible at 1.7 km');

    // Trigger a 1-chunk pan recenter and verify unbaked alpha=0 pixels NEVER hold pure-black (0,0,0) RGB
    layer.sync(engine, 1200 + 80, 0, 0.2, 1_700, lod, true);
    const ring0After = layer.getRingDebugInfo(0)!;
    let pureBlackTransparentCount = 0;
    let transparentCount = 0;
    for (let p = 0; p < ring0After.displayPixels.length; p += 4) {
      if (ring0After.displayPixels[p + 3] === 0) {
        transparentCount++;
        if (
          ring0After.displayPixels[p] === 0 &&
          ring0After.displayPixels[p + 1] === 0 &&
          ring0After.displayPixels[p + 2] === 0
        ) {
          pureBlackTransparentCount++;
        }
      }
    }
    assert.ok(transparentCount > 0, 'Partial recenter must retain unbaked border slots for verification');
    assert.equal(
      pureBlackTransparentCount,
      0,
      'Unbaked clipmap border pixels must never be pure black (0,0,0,0) after recenterRing'
    );

    // Live toggle back to Standard must immediately hide resized Ring 0 before any synchronous render
    assert.equal(layer.setTerrainQualityMode('standard'), true);
    const ring0Hidden = layer.getRingDebugInfo(0)!;
    assert.equal(
      ring0Hidden.visible,
      false,
      'Resized clipmap ring must be hidden immediately upon quality toggle until sync() reallocates its texture'
    );
    layer.sync(engine, 1200 + 80, 0, 0.016, 400, evaluateCapytorioAltitudeLod(400, createCapytorioAltitudeLodState()), true);
    const ring0Standard = layer.getRingDebugInfo(0)!;
    assert.equal(ring0Standard.texSize, 512, 'Ring 0 reallocates cleanly at 512x512 after live toggle back to standard');
    assert.equal(ring0Standard.visible, true, 'Ring 0 resumes visibility cleanly after reallocation');
  } finally {
    layer.dispose();
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Seed 190201735 directional 3D-shaded cliffs bake cleanly into Ring 0 (scale 1) and Ring 1 (scale 2)', () => {
  resetActiveCapytorioMapGenToDefault();
  try {
    setActiveCapytorioMapGen({
      ...DEFAULT_CAPYTORIO_MAP_GEN_CONFIG,
      seed: 190201735,
      cliffRichness: 1,
    });
    // Find a chunk outside the ~150-tile starting sanctuary that contains real cliffs on Seed 190201735
    let cliffCx = 0;
    let cliffCy = 0;
    let foundCliffChunk = false;
    search: for (let r = 3; r <= 12; r++) {
      for (let cy = -r; cy <= r; cy += 2) {
        for (let cx = -r; cx <= r; cx += 2) {
          if (Math.max(Math.abs(cx), Math.abs(cy)) !== r) continue;
          if (getCapytorioChunkCliffTileIndices(cx, cy).length > 0) {
            cliffCx = cx;
            cliffCy = cy;
            foundCliffChunk = true;
            break search;
          }
        }
      }
    }
    assert.ok(foundCliffChunk, 'Seed 190201735 must generate cliffs outside starting sanctuary');

    const r1Cx = Math.floor(cliffCx / 2);
    const r1Cy = Math.floor(cliffCy / 2);
    const r0WithCliffs = new Uint8Array(getOrBakeCapytorioClipmapChunkRGBA(1, cliffCx, cliffCy));
    const r1WithCliffs = new Uint8Array(getOrBakeCapytorioClipmapChunkRGBA(2, r1Cx, r1Cy));

    setActiveCapytorioMapGen({
      ...DEFAULT_CAPYTORIO_MAP_GEN_CONFIG,
      seed: 190201735,
      cliffRichness: 0,
    });
    const r0NoCliffs = getOrBakeCapytorioClipmapChunkRGBA(1, cliffCx, cliffCy);
    const r1NoCliffs = getOrBakeCapytorioClipmapChunkRGBA(2, r1Cx, r1Cy);

    let r0DiffPx = 0;
    for (let i = 0; i < r0WithCliffs.length; i += 4) {
      assert.equal(r0WithCliffs[i + 3], 255);
      if (
        Math.abs(r0WithCliffs[i] - r0NoCliffs[i]) +
          Math.abs(r0WithCliffs[i + 1] - r0NoCliffs[i + 1]) +
          Math.abs(r0WithCliffs[i + 2] - r0NoCliffs[i + 2]) >=
        18
      ) {
        r0DiffPx++;
      }
    }
    let r1DiffPx = 0;
    for (let i = 0; i < r1WithCliffs.length; i += 4) {
      assert.equal(r1WithCliffs[i + 3], 255);
      if (
        Math.abs(r1WithCliffs[i] - r1NoCliffs[i]) +
          Math.abs(r1WithCliffs[i + 1] - r1NoCliffs[i + 1]) +
          Math.abs(r1WithCliffs[i + 2] - r1NoCliffs[i + 2]) >=
        18
      ) {
        r1DiffPx++;
      }
    }
    assert.ok(r0DiffPx > 10, `Expected directional Ring 0 cliff relief pixels on Seed 190201735 chunk (${cliffCx},${cliffCy}) (got ${r0DiffPx})`);
    assert.ok(r1DiffPx > 10, `Expected directional Ring 1 cliff relief pixels on Seed 190201735 chunk (${r1Cx},${r1Cy}) (got ${r1DiffPx})`);
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioWorldGenDrawer puts World Preset inline with Seed above tappable preview and hosts pan/zoom & Map Exchange modals', () => {
  const drawerPath = path.resolve(
    process.cwd(),
    'src/capygame/capytorio/ui/CapytorioWorldGenDrawer.tsx'
  );
  const modalPath = path.resolve(
    process.cwd(),
    'src/capygame/capytorio/ui/CapytorioWorldGenPreviewModal.tsx'
  );
  const drawerSrc = fs.readFileSync(drawerPath, 'utf8');
  const modalSrc = fs.readFileSync(modalPath, 'utf8');

  // 1. Combined 3-tab structure (Worlds & Seed, Terrain, Ores) with no separate seed tab
  assert.ok(drawerSrc.includes("type WorldGenSubTab = 'planets' | 'terrain' | 'resources';"));
  assert.ok(drawerSrc.includes("{ id: 'planets', label: 'Worlds & Seed' }"));
  assert.equal(drawerSrc.includes("{ id: 'seed'"), false);

  // 2. World Preset dropdown sits on the same inline row as Map Seed, Set, and Random above the preview canvas
  const rowStart = drawerSrc.indexOf('data-testid="capytorio-worldgen-seed-preset-row"');
  const previewExpandIdx = drawerSrc.indexOf('data-testid="worldgen-planet-preview-expand-btn"');
  const previewCanvasIdx = drawerSrc.indexOf('data-testid="worldgen-planet-preview-canvas"');
  assert.ok(rowStart > 0 && previewExpandIdx > rowStart && previewCanvasIdx > previewExpandIdx);
  const rowSlice = drawerSrc.slice(rowStart, previewExpandIdx);
  assert.ok(rowSlice.includes('<select'));
  assert.ok(rowSlice.includes('data-testid="capytorio-worldgen-preset-select"'));
  assert.ok(rowSlice.includes('data-testid="capytorio-worldgen-seed-input"'));
  assert.ok(rowSlice.includes('data-testid="capytorio-worldgen-apply-seed-btn"'));
  assert.ok(rowSlice.includes('data-testid="capytorio-worldgen-randomize-btn"'));
  assert.equal(drawerSrc.includes('data-testid={`capytorio-worldgen-preset-${preset.id}`}'), false);

  // 3. Map Exchange String field lives in a separate native <dialog> popup modal with light-dismiss
  const modalStart = drawerSrc.indexOf('<dialog');
  const modalEnd = drawerSrc.indexOf('</dialog>', modalStart);
  assert.ok(modalStart > 0 && modalEnd > modalStart, 'Must render a native <dialog> popup modal');
  const modalSlice = drawerSrc.slice(modalStart, modalEnd);
  assert.ok(drawerSrc.includes('data-testid="capytorio-worldgen-open-exchange-modal-btn"'));
  assert.ok(modalSlice.includes('data-testid="capytorio-worldgen-exchange-modal"'));
  assert.ok(modalSlice.includes('data-testid="capytorio-worldgen-exchange-input"'));
  assert.ok(modalSlice.includes('data-testid="capytorio-worldgen-import-btn"'));
  assert.ok(modalSlice.includes('data-testid="capytorio-worldgen-export-btn"'));
  assert.ok(modalSlice.includes("closedby: 'any'"));
  assert.ok(drawerSrc.includes('dlg.showModal()'));

  // 4. Tapping preview opens large interactive pan/zoom native <dialog> modal
  assert.ok(drawerSrc.includes('<CapytorioWorldGenPreviewModal'));
  assert.ok(modalSrc.includes('data-testid="capytorio-worldgen-preview-modal"'));
  assert.ok(modalSrc.includes('data-testid="worldgen-preview-modal-viewport"'));
  assert.ok(modalSrc.includes('data-testid="worldgen-preview-zoom-in-btn"'));
  assert.ok(modalSrc.includes('data-testid="worldgen-preview-zoom-out-btn"'));
  assert.ok(modalSrc.includes('data-testid="worldgen-preview-reset-btn"'));
  assert.ok(modalSrc.includes("closedby: 'any'"));
  assert.ok(modalSrc.includes('dlg.showModal()'));
});

test('CapytorioWorldGenPreviewMath & offset-chunk renderCapytorioPlanetPreviewRgba preserve anchor coordinates and pan cleanly', async () => {
  const math = await import('../ui/CapytorioWorldGenPreviewMath');
  const cam0 = math.createDefaultWorldGenPreviewCamera(384);
  assert.equal(cam0.centerTileX, 0);
  assert.equal(cam0.centerTileZ, 0);
  assert.equal(cam0.tilesPerCssPx, 2);

  // Panning right (+50px) shifts camera center west (-100 tiles at 2 tiles/px)
  const panned = math.panWorldGenPreviewCamera(cam0, 50, -25);
  assert.equal(panned.centerTileX, -100);
  assert.equal(panned.centerTileZ, 50);

  // Zooming around an off-center anchor keeps the world tile under the anchor stationary
  const anchorX = 300;
  const anchorY = 120;
  const vpW = 400;
  const vpH = 400;
  const worldBeforeX = panned.centerTileX + (anchorX - vpW * 0.5) * panned.tilesPerCssPx;
  const worldBeforeZ = panned.centerTileZ + (anchorY - vpH * 0.5) * panned.tilesPerCssPx;
  const zoomed = math.zoomWorldGenPreviewCamera(panned, 0.5, anchorX, anchorY, vpW, vpH);
  const worldAfterX = zoomed.centerTileX + (anchorX - vpW * 0.5) * zoomed.tilesPerCssPx;
  const worldAfterZ = zoomed.centerTileZ + (anchorY - vpH * 0.5) * zoomed.tilesPerCssPx;
  assert.ok(Math.abs(worldAfterX - worldBeforeX) < 1e-6);
  assert.ok(Math.abs(worldAfterZ - worldBeforeZ) < 1e-6);

  // Scale selection picks finer scales when zoomed in and coarser scales when zoomed out
  assert.equal(math.selectWorldGenPreviewScale(400, 0.4, 8), 1);
  assert.equal(math.selectWorldGenPreviewScale(400, 2.0, 8), 4);
  assert.equal(math.selectWorldGenPreviewScale(400, 8.0, 8), 16);

  // Transform alignment places offset-chunk buffers at exact sub-pixel world offset
  const targetChunk = math.computeWorldGenPreviewTargetChunk(panned, 4);
  const meta = { size: 256, scale: 4 as const, ...targetChunk };
  const xform = math.computeWorldGenPreviewCanvasTransform(panned, meta);
  assert.equal(xform.cssSize, (256 * 4) / panned.tilesPerCssPx);
  const expectedOffsetX = (targetChunk.centerChunkX * 32 * 4 - panned.centerTileX) / panned.tilesPerCssPx;
  assert.ok(Math.abs(xform.offsetX - expectedOffsetX) < 1e-6);

  // Offset-chunk WASM preview renders valid distinct pixels from origin and matches overlap cleanly
  const cfg = createCapytorioMapPreset('default', 190201735);
  const originPreview = renderCapytorioPlanetPreviewRgba('capys_world', cfg, 4, 2, 0, 0);
  const shiftedPreview = renderCapytorioPlanetPreviewRgba('capys_world', cfg, 4, 2, 1, 0);
  assert.equal(originPreview.size, 64);
  assert.equal(shiftedPreview.size, 64);
  // Right half (chunk cx=0) of originPreview (cx in [-1, 0]) must match left half (chunk cx=0) of shiftedPreview (cx in [0, 1])!
  let matchedOverlap = 0;
  let totalOverlap = 0;
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 32; x++) {
      const iOrig = (y * 64 + (x + 32)) * 4;
      const iShift = (y * 64 + x) * 4;
      totalOverlap++;
      if (
        originPreview.rgba[iOrig] === shiftedPreview.rgba[iShift] &&
        originPreview.rgba[iOrig + 1] === shiftedPreview.rgba[iShift + 1] &&
        originPreview.rgba[iOrig + 2] === shiftedPreview.rgba[iShift + 2]
      ) {
        matchedOverlap++;
      }
    }
  }
  assert.equal(
    matchedOverlap,
    totalOverlap,
    'Adjacent offset-chunk previews must align bit-for-bit across their shared chunk boundary'
  );
});




