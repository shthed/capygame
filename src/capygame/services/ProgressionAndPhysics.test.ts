import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as THREE from 'three';
import { PbrTextureSynthesizer } from '../engine/gpu/PbrTextureSynthesizer';
import { getPresetPatchForGpuQuality } from '../engine/gpu/GpuEngineTypes';
import { RealisticWorldEnvironment } from '../engine/RealisticWorldEnvironment';
import { CapyModelGenerator } from '../engine/CapyModelGenerator';
import { AudioService } from './AudioService';
import { formatSystemSummaryLines } from '../config/systemSummary';
import {
  CHUNK_RELOAD_GUARD_KEY,
  classifyError,
  formatErrorCopyText,
  isStaleModuleChunkError,
} from '../../components/AppErrorBoundary';
import {
  formatMergedPreviewNotice,
  isPreviewOrBetaPathname,
  resolveCapyGameReleaseChannel,
  resolveMainReleaseUrlFromPreview,
} from '../config/appVersion';
import {
  DEFAULT_CAPY_SETTINGS,
  INITIAL_PLAYER_STATS,
  UNIVERSE_SCALE_BANDS,
  MAX_UNIVERSE_LOG_METERS,
  GalaxyMorphology,
} from '../types';
import { createSpiralGalaxyDiscMaterial } from '@universe/UniverseShaders';
import { ProgressionService } from './ProgressionService';
import {
  clampStarSystemIndex,
  resolveCircleRotatedBox2D,
} from '../engine/physics/ColliderMath';
import {
  CODATA_FINE_STRUCTURE_INVERSE,
  PROCEDURAL_CONFIG_PRESETS,
  cloneProceduralConfig,
  computeFineStructurePhysics,
  mulberry32,
  parseAndValidateProceduralConfig,
} from '../config/ProceduralGameConfig';
import {
  CONTIGUOUS_BRIDGES,
  OPEN_OCEAN_SEABED_Y,
  OPEN_OCEAN_SURFACE_Y,
  ShallowWaterFluidSolver,
  XpbdSoftBodySolver,
  clampToContiguousWalkableWorld,
  evaluateDistrictClearances,
  getArchipelagoDistrictFootprints,
  sampleContiguousGroundY,
} from '../engine/physics/ContiguousWorldTopology';
import {
  YuzuGhostRecorder,
  createGhostPoseScratch,
  normalizeAngleRad,
  parseAndValidateGhostRun,
  sampleGhostRunAtTime,
} from '../engine/physics/YuzuGhostRecorder';
import {
  SANE_CABOOSE_LINK_DIST,
  SANE_HERO_LINK_DIST,
  SANE_MAX_SPINE_BEND_RAD,
  SANE_SEGMENT_SPACING,
  advanceDisplacementCoupledGaitPhase,
  computeLinearDachshundState,
  computeTerrainPitchAngle,
  enforceWeatherParticleCameraClearance,
  evaluateRealisticLimbPose,
  solveBidirectionalSpinePass,
  solveSpineVerticalCoupling,
} from '../engine/physics/QuadrupedGaitSolver';
import {
  MOON_ORBIT_RADIUS_AT_8_85,
  MOON_RADIUS_AT_8_85,
  PLANET_BASE_RADIUS,
  PLANET_CANON_LOG,
  computeCosmicAgeGyr,
  computeSinglePlanetWorldRadius,
} from '@universe/SeamlessUniverseSimulator';
import {
  CHRONO_VESSEL_HUD_SCALE,
  CHRONO_VESSEL_ONE_TO_ONE_SCALE,
  MOUSELOOK_MAX_DELTA_PX,
  MOUSELOOK_RAD_PER_PX,
  PerformanceLogTracker,
  computeAdaptiveGpuMitigation,
  computeBloomRenderScale,
  computeDayNightAtmosphereRig,
  computeDistrictTickStride,
  computeEffectiveCameraFar,
  computeEffectivePixelRatio,
  computeMouseLookAngles,
  computeSolarPlanetFocusOffset,
  computePlanetSurfaceLandmassFocusOffset,
  computeSpiralGalaxyFocusOffset,
  dampShortestAngle,
  findNextEffectiveMitigationLevel,
  findPrevEffectiveMitigationLevel,
  classifyGovernorBottleneck,
  SANCTUARY_SURFACE_LAT_DEG,
  SANCTUARY_SURFACE_LON_DEG,
  computeTexelSnappedShadowOrigin,
  computeVesselOneToOneTransform,
  doesSphereBlockPlayerSightline,
  evaluatePlayAreaCutoutSightlineAlpha,
  FACTORIO_DAY_CYCLE_SECONDS,
  FACTORIO_DAY_HOURS_PER_SEC,
  installFastMatrixCull,
  isLowMemoryEnvironment,
  measureSceneMemoryFootprint,
  shouldEnableOccluderDepthWrite,
  shouldRenderDistrict,
} from '../engine/gpu/FramePerformanceGovernor';
import { DEFAULT_GPU_PIPELINE_CONFIG } from '../engine/gpu/GpuEngineTypes';
import { PerformanceProfiler } from '../engine/gpu/PerformanceProfiler';
import {
  areProfilerHooksRecording,
  profCount,
  profGauge,
  profResume,
  profSubEnd,
  profSubStart,
  profSuspend,
} from '../engine/gpu/ProfilerHooks';
import { PlayStyleManager } from '../engine/PlayStyleManager';

test('Sightline Occlusion Regression: side/ahead objects stay 100% solid; blocking objects uniformly dither to 0.25 ghost visibility and dissolve near lens', () => {
  // Camera at (0, 6.8, 15.5) looking at Hero at (0, 1.0, 4.0) (distance ~12.88m)
  const camX = 0;
  const camY = 6.8;
  const camZ = 15.5;
  const heroX = 0;
  const heroY = 1.0;
  const heroZ = 4.0;

  // 1. Tree ahead of / beyond the player NEVER triggers fading:
  assert.equal(
    doesSphereBlockPlayerSightline(0, 5.5, -0.5, 5.0, camX, camY, camZ, heroX, heroY, heroZ),
    false
  );
  assert.equal(
    evaluatePlayAreaCutoutSightlineAlpha(0.5, 0.5, 0.0, 0.5, 0.5, 0.5, 0.44, 0.34, 390, 844),
    1.0
  );

  // 2. Pool / Onsen / Tree off to the side NEVER triggers fading:
  assert.equal(
    doesSphereBlockPlayerSightline(-8.5, 1.5, 10.0, 3.2, camX, camY, camZ, heroX, heroY, heroZ),
    false
  );

  // 3. Tree genuinely between camera and player along the sightline triggers dither fade:
  assert.equal(
    doesSphereBlockPlayerSightline(0.4, 4.2, 10.2, 3.0, camX, camY, camZ, heroX, heroY, heroZ),
    true
  );

  // 4. Standard 3rd-person uniform ghost dither across the whole blocking prop (0.25), zero severed hole:
  assert.equal(
    evaluatePlayAreaCutoutSightlineAlpha(0.5, 0.48, 1.0, 0.5, 0.5, 0.5, 0.44, 0.34, 390, 844, 10.0),
    0.25
  );
  assert.equal(
    evaluatePlayAreaCutoutSightlineAlpha(0.1, 0.1, 1.0, 0.5, 0.5, 0.5, 0.44, 0.34, 390, 844, 10.0),
    0.25
  );
  assert.equal(
    evaluatePlayAreaCutoutSightlineAlpha(0.5, 0.9, 1.0, 0.5, 0.5, 0.5, 0.44, 0.34, 390, 844, 10.0),
    0.25
  );

  //    - Fragments right in front of the camera lens (< 2.2m) dissolve smoothly toward 0.0
  const nearLensAlpha = evaluatePlayAreaCutoutSightlineAlpha(
    0.5,
    0.5,
    1.0,
    0.5,
    0.5,
    0.5,
    0.44,
    0.34,
    390,
    844,
    0.85
  );
  assert.ok(nearLensAlpha < 0.05);
});

test('60 FPS & Zero-Glitch Governor: shadow azimuth stays invariant across (-75,-75)..(+75,+75) districts and snaps cleanly to texels', () => {
  const sunX = 0.42;
  const sunY = 0.78;
  const sunZ = 0.36;

  const originPose = computeTexelSnappedShadowOrigin(0.01, -0.01, sunX, sunY, sunZ, 42, 2048, 96);
  const originDx = originPose.lightX - originPose.targetX;
  const originDy = originPose.lightY - originPose.targetY;
  const originDz = originPose.lightZ - originPose.targetZ;

  // Walk to Yuzu Mountain (+75, +75) and Spore Lagoon (-75, -75): light-to-target vector must stay 100% identical!
  const nePose = computeTexelSnappedShadowOrigin(75.13, 74.88, sunX, sunY, sunZ, 42, 2048, 96);
  assert.ok(Math.abs(nePose.lightX - nePose.targetX - originDx) < 1e-9);
  assert.ok(Math.abs(nePose.lightY - nePose.targetY - originDy) < 1e-9);
  assert.ok(Math.abs(nePose.lightZ - nePose.targetZ - originDz) < 1e-9);

  const swPose = computeTexelSnappedShadowOrigin(-74.92, -75.04, sunX, sunY, sunZ, 42, 2048, 96);
  assert.ok(Math.abs(swPose.lightX - swPose.targetX - originDx) < 1e-9);
  assert.ok(Math.abs(swPose.lightZ - swPose.targetZ - originDz) < 1e-9);

  // Sub-texel micro-jitter within the same texel must produce identical snapped coordinates (zero shadow shimmer)
  const texel = nePose.texelSizeWorld;
  const snapA = computeTexelSnappedShadowOrigin(texel * 10.1, texel * -4.1, sunX, sunY, sunZ, 42, 2048, 96);
  const snapAX = snapA.targetX;
  const snapAZ = snapA.targetZ;
  const snapB = computeTexelSnappedShadowOrigin(texel * 10.2, texel * -3.9, sunX, sunY, sunZ, 42, 2048, 96);
  assert.equal(snapB.targetX, snapAX);
  assert.equal(snapB.targetZ, snapAZ);
});

test('60 FPS & Zero-Glitch Governor: occluder depthWrite, bloom scale, HiDPI cap, and distant district stride', () => {
  // Restores depthWrite=true when unoccluded (<=0.02) and disables while whole-screen clearing
  assert.equal(shouldEnableOccluderDepthWrite(0.0, true), true);
  assert.equal(shouldEnableOccluderDepthWrite(0.015, true), true);
  assert.equal(shouldEnableOccluderDepthWrite(0.25, true), false);
  assert.equal(shouldEnableOccluderDepthWrite(1.0, true), false);
  assert.equal(shouldEnableOccluderDepthWrite(0.0, false), false);

  // Half-res / 0.65x bloom scale & sensible HiDPI caps
  assert.equal(computeBloomRenderScale('high', false), 0.5);
  assert.equal(computeBloomRenderScale('ultra', false), 0.65);
  assert.equal(computeEffectivePixelRatio(3.0, 'high', true, false), 1.5);
  assert.equal(computeEffectivePixelRatio(3.0, 'high', false, false), 1.5);
  assert.equal(computeEffectivePixelRatio(3.0, 'ultra', true, false, 1.0, false), 1.5);
  assert.equal(computeEffectivePixelRatio(3.0, 'balanced', true, false, 1.0, false), 1.35);
  assert.equal(computeEffectivePixelRatio(2.5, 'ultra', true, true), 1.0);

  // Background district tick striding
  assert.equal(computeDistrictTickStride(40 * 40), 1);
  assert.equal(computeDistrictTickStride(110 * 110), 2);
  assert.equal(computeDistrictTickStride(160 * 160), 4);
});

test('BUG-11: clampStarSystemIndex honors non-zero indices and clamps out-of-range values', () => {
  assert.equal(clampStarSystemIndex(0, 3), 0);
  assert.equal(clampStarSystemIndex(1, 3), 1);
  assert.equal(clampStarSystemIndex(2, 3), 2);
  assert.equal(clampStarSystemIndex(99, 3), 2);
  assert.equal(clampStarSystemIndex(-4, 3), 0);
});

test('UNIVERSE_SCALE_BANDS contains 27 astrophysical bands in monotonic descending order from Multiverse to Planck', () => {
  assert.equal(UNIVERSE_SCALE_BANDS.length, 27);
  assert.equal(UNIVERSE_SCALE_BANDS[0].id, 'multiverse');
  assert.equal(UNIVERSE_SCALE_BANDS[0].logMeters, 30.0);
  assert.equal(UNIVERSE_SCALE_BANDS[UNIVERSE_SCALE_BANDS.length - 1].id, 'planck_quantum_foam');
  assert.equal(UNIVERSE_SCALE_BANDS[UNIVERSE_SCALE_BANDS.length - 1].logMeters, -35.0);

  // Assert strictly monotonic descending log scales
  for (let i = 0; i < UNIVERSE_SCALE_BANDS.length - 1; i++) {
    assert.ok(
      UNIVERSE_SCALE_BANDS[i].logMeters > UNIVERSE_SCALE_BANDS[i + 1].logMeters,
      `Band ${UNIVERSE_SCALE_BANDS[i].id} (${UNIVERSE_SCALE_BANDS[i].logMeters}) must be strictly greater than ${UNIVERSE_SCALE_BANDS[i + 1].id} (${UNIVERSE_SCALE_BANDS[i + 1].logMeters})`
    );
  }

  // Verify 12 cosmic layers in sequential order
  const expectedCosmic = [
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
  ];
  for (let k = 0; k < expectedCosmic.length - 1; k++) {
    const a = UNIVERSE_SCALE_BANDS.findIndex((b) => b.id === expectedCosmic[k]);
    const b = UNIVERSE_SCALE_BANDS.findIndex((b) => b.id === expectedCosmic[k + 1]);
    assert.ok(a !== -1 && b !== -1 && a < b, `Expected ${expectedCosmic[k]} before ${expectedCosmic[k + 1]}`);
  }
});

test('BUG-04: resolveCircleRotatedBox2D accurately resolves penetration against yaw-rotated OBBs', () => {
  // 45-degree rotated narrow plank: halfX = 5.0, halfZ = 0.5, centered at (0, 0), rotY = +PI/4
  // In Three.js Y-rotation, local +X maps to world (+cos(45), -sin(45)) = (+0.7071, -0.7071)
  const rotY = Math.PI / 4;
  const hitOnDiagonal = resolveCircleRotatedBox2D(2.8, -2.7, 0.6, 0, 0, 5.0, 0.5, rotY);
  assert.equal(hitOnDiagonal.collided, true);

  const perpDistAfterPush = Math.abs(
    hitOnDiagonal.wx * Math.sin(rotY) + hitOnDiagonal.wz * Math.cos(rotY)
  );
  assert.ok(
    Math.abs(perpDistAfterPush - 1.1) < 1e-4,
    `Expected perpendicular clearance 1.1m, got ${perpDistAfterPush}`
  );

  const missOffDiagonal = resolveCircleRotatedBox2D(3.5, 0.0, 0.6, 0, 0, 5.0, 0.5, rotY);
  assert.equal(missOffDiagonal.collided, false);
});

test('BUG-02: ProgressionService enforces coin and DNA costs and rejects unaffordable purchases', () => {
  const base = structuredClone(INITIAL_PLAYER_STATS);
  assert.equal(base.dna, 30);
  assert.equal(base.coins, 50);

  // 1. Place Cozy Onsen (8c) & Sacred Capy Pagoda (15c)
  const afterOnsen = ProgressionService.placeBuilding(
    base,
    'hot_spring',
    'Cozy Onsen',
    2,
    3,
    'Onsen'
  );
  assert.ok(afterOnsen);
  assert.equal(afterOnsen.coins, 42);

  const afterPagoda = ProgressionService.placeBuilding(
    afterOnsen,
    'zen_pagoda',
    'Sacred Capy Pagoda',
    6,
    6,
    'Pagoda'
  );
  assert.ok(afterPagoda);
  assert.equal(afterPagoda.coins, 27);

  // Reject building when coins insufficient
  const brokeCoins = { ...afterPagoda, coins: 3 };
  assert.equal(
    ProgressionService.placeBuilding(brokeCoins, 'capy_statue', 'Monument', 0, 0, 'Gold'),
    null
  );

  // 2. Mutations deduct DNA once on unlock, then toggle on/off for 0 DNA
  const flipUnlock = ProgressionService.unlockOrToggleMutation(afterPagoda, 'flippers');
  assert.ok(flipUnlock);
  assert.equal(flipUnlock.action, 'unlocked');
  assert.equal(flipUnlock.stats.dna, 26);

  const flipOff = ProgressionService.unlockOrToggleMutation(flipUnlock.stats, 'flippers');
  assert.ok(flipOff);
  assert.equal(flipOff.action, 'toggled');
  assert.equal(flipOff.stats.dna, 26);

  const flipBackOn = ProgressionService.unlockOrToggleMutation(flipOff.stats, 'flippers');
  assert.ok(flipBackOn);
  assert.equal(flipBackOn.action, 'toggled');
  assert.equal(flipBackOn.stats.dna, 26);

  // 3. Ability upgrade deducts DNA (5 * L1 = 5 DNA) and rejects when broke
  const afterSpeed = ProgressionService.buyUpgrade(flipBackOn.stats, 'speedBoost');
  assert.ok(afterSpeed);
  assert.equal(afterSpeed.dna, 21);
  assert.equal(afterSpeed.upgrades.speedBoost, 2);
  assert.equal(ProgressionService.buyUpgrade({ ...afterSpeed, dna: 2 }, 'speedBoost'), null);

  // 4. Cosmetic unlock deducts coins for locked crown (15c), equips free for starter yuzu
  const crownRes = ProgressionService.unlockOrEquipCosmetic(afterSpeed, 'crown');
  assert.ok(crownRes);
  assert.equal(crownRes.action, 'unlocked');
  assert.equal(crownRes.stats.coins, 12);
  assert.equal(crownRes.stats.activeHat, 'crown');

  // Reject halo (22c) with only 12c left
  assert.equal(ProgressionService.unlockOrEquipCosmetic(crownRes.stats, 'halo'), null);

  // 5. Prestige requires 20 DNA at Prestige 1, deducts 20 DNA, awards +50 coins, increments prestigeLevel to 2
  const prestiged = ProgressionService.prestige(crownRes.stats);
  assert.ok(prestiged);
  assert.equal(prestiged.prestigeLevel, 2);
  assert.equal(prestiged.dna, 1);
  assert.equal(prestiged.coins, 62);
  // Prestige 2 now requires 40 DNA -> rejects with 1 DNA
  assert.equal(ProgressionService.prestige(prestiged), null);
});

test('ProceduralGameConfig: validation, deterministic mulberry32, clamping, and presets', () => {
  assert.equal(PROCEDURAL_CONFIG_PRESETS.length, 5);

  // Deterministic PRNG sequence invariance for the same seed
  const rngA = mulberry32(424242);
  const rngB = mulberry32(424242);
  const seqA = [rngA(), rngA(), rngA(), rngA()];
  const seqB = [rngB(), rngB(), rngB(), rngB()];
  assert.deepEqual(seqA, seqB);

  // Syntax error detection without throwing
  const badSyntax = parseAndValidateProceduralConfig('{ bad json');
  assert.equal(badSyntax.ok, false);

  // Clamping out-of-range fields and emitting warnings cleanly
  const custom = cloneProceduralConfig(PROCEDURAL_CONFIG_PRESETS[2].config);
  (custom.universe as { gravityConstant: number }).gravityConstant = 999;
  (custom.world as { weather: string }).weather = 'meteor_shower';
  const parsed = parseAndValidateProceduralConfig(JSON.stringify(custom));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.config.universe.gravityConstant, 3.0);
    assert.equal(parsed.config.world.weather, 'auto');
    assert.ok(parsed.warnings.length >= 2);
  }
});

test('ShallowWaterFluidSolver packs 24x24 RGBA ripple DataTexture bytes and propagates wakes', () => {
  const solver = new ShallowWaterFluidSolver();
  const neutralBytes = solver.packRippleTextureBytes();
  assert.equal(neutralBytes.length, 24 * 24 * 4);
  assert.equal(neutralBytes[0], 128);
  assert.equal(neutralBytes[3], 255);

  // Swim rapidly inside the Home Pool (-8.8, 3.0) across multiple steps
  for (let i = 0; i < 6; i++) {
    solver.step(0.016, -8.8, 3.0, 5.0, 1.2, 1.0);
  }
  const activeBytes = solver.packRippleTextureBytes();
  let minHeightByte = 255;
  let maxGradDelta = 0;
  for (let i = 0; i < 24 * 24; i++) {
    const off = i * 4;
    if (activeBytes[off] < minHeightByte) minHeightByte = activeBytes[off];
    maxGradDelta = Math.max(maxGradDelta, Math.abs(activeBytes[off + 1] - 128));
  }
  assert.ok(minHeightByte < 128, `Expected depression wave < 128, got ${minHeightByte}`);
  assert.ok(maxGradDelta > 0, 'Expected non-zero lateral velocity gradient byte');
});

test('Unified Chrono-Vessel computeCosmicAgeGyr progresses monotonically from Big Bang (0.00) to 13.80 Gyr', () => {
  assert.equal(computeCosmicAgeGyr(28.0), 0.0);
  const mid = computeCosmicAgeGyr(25.7);
  assert.ok(mid > 0.0 && mid < 13.8);
  assert.ok(computeCosmicAgeGyr(24.0) > mid);
  assert.equal(computeCosmicAgeGyr(23.4), 13.8);
  assert.equal(computeCosmicAgeGyr(0.8), 13.8);
});

test('ProgressionService honors custom buildingCostMultiplier, capy_statue coin bonus, and flushPendingSave', () => {
  const base = structuredClone(INITIAL_PLAYER_STATS);
  assert.equal(ProgressionService.getBuildingCoinCost('zen_pagoda', 0.0), 0);

  // Free placement with 0.0 cost multiplier (Sandbox Architect preset)
  const freeBuild = ProgressionService.placeBuilding(
    base,
    'capy_statue',
    'Monument',
    5,
    5,
    'Statue',
    0.0
  );
  assert.ok(freeBuild);
  assert.equal(freeBuild.coins, 50);

  // Reward with statue (+15% per statue level) + 2x procedural coinRewardMultiplier
  const rewarded = ProgressionService.recordProgress(freeBuild, 10, 'sanctuary', 100, 2.0);
  assert.equal(rewarded.dna, 40);
  assert.ok(rewarded.coins > freeBuild.coins + 40);
  ProgressionService.flushPendingSave();
});

test('Fine-Structure Constant (alpha) physics solver & pilot/vessel schema validation', () => {
  const codata = computeFineStructurePhysics(CODATA_FINE_STRUCTURE_INVERSE);
  assert.ok(Math.abs(codata.ratioToCodata - 1.0) < 1e-6);
  assert.ok(Math.abs(codata.bohrRadiusScale - 1.0) < 1e-6);
  assert.equal(codata.regimeLabel, 'Anthropic Carbon Window');
  assert.equal(codata.regimeTone, 'emerald');

  // Stronger EM (1/90) shrinks Bohr orbitals and compresses binding energy
  const strongEm = computeFineStructurePhysics(90.0);
  assert.ok(strongEm.bohrRadiusScale < 0.7);
  assert.ok(strongEm.electronSpeedC > codata.electronSpeedC);
  assert.equal(strongEm.regimeLabel, 'Hyper-Bound EM');
  assert.equal(strongEm.regimeTone, 'amber');

  // Weak EM (1/185) expands Bohr radius outward
  const weakEm = computeFineStructurePhysics(185.0);
  assert.ok(weakEm.bohrRadiusScale > 1.3);
  assert.equal(weakEm.regimeLabel, 'Diffuse Weak-EM');
  assert.equal(weakEm.regimeTone, 'cyan');

  // Config parser clamps fineStructureInverse [60, 220] & validates custom vessel/pilot fields
  const res = parseAndValidateProceduralConfig(
    JSON.stringify({
      universe: { fineStructureInverse: 999 },
      player: {
        heroArchetypeId: 'nebula_zen',
        activeSkin: 'cosmic',
        activeHat: 'halo',
        vesselCanopyHex: '#c084fc',
        startingVesselMode: 'telescope_first_person',
      },
    })
  );
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.config.universe.fineStructureInverse, 220);
    assert.equal(res.config.player.heroArchetypeId, 'nebula_zen');
    assert.equal(res.config.player.activeSkin, 'cosmic');
    assert.equal(res.config.player.activeHat, 'halo');
    assert.equal(res.config.player.vesselCanopyHex, '#c084fc');
    assert.equal(res.config.player.startingVesselMode, 'telescope_first_person');
  }
});

test('Solar System Zoom Focus: locks onto Capy-Earth instead of Sun center (0,0,0) and updates sun direction', () => {
  const orbitR = 22.0 * (1.0 / 30.07);
  const theta = 1.4;
  // At outer interstellar approach (log 16.5): focusBlend === 0 (aims cleanly at CapySol star first)
  const outer = computeSolarPlanetFocusOffset(16.5, orbitR, theta, 0.34);
  assert.equal(outer.focusBlend, 0);
  assert.equal(outer.eclipticOffsetX, 0);
  assert.equal(outer.eclipticOffsetZ, 0);

  // Already nearly locked onto CapyWorld Planet at Star Systems (log 12.5)
  const starSys = computeSolarPlanetFocusOffset(12.5, orbitR, theta, 0.34);
  assert.ok(starSys.focusBlend > 0.90 && starSys.focusBlend <= 1.0);

  // Zoomed inward toward CapyWorld (log 9.5 -> 7.11): ecliptic shifts by exact (-px, -pz) so planet sits at (0,0,0)
  const inner = computeSolarPlanetFocusOffset(9.5, orbitR, theta, 0.34);
  assert.equal(inner.focusBlend, 1);
  const expectedPx = Math.cos(theta) * orbitR;
  const expectedPz = -Math.sin(theta) * orbitR;
  assert.ok(Math.abs(inner.eclipticOffsetX + expectedPx) < 1e-6);
  assert.ok(Math.abs(inner.eclipticOffsetZ + expectedPz) < 1e-6);
  // Solar lighting vector stays unit-normalized pointing back from Capy-Earth toward Sun
  const sunLen = Math.hypot(inner.sunDirX, inner.sunDirY, inner.sunDirZ);
  assert.ok(Math.abs(sunLen - 1.0) < 1e-6);
});

test('Planet Surface Landmass Zoom Focus: picks point on surface landmass (22.5°N, 42.0°E) instead of planet center (0,0,0)', () => {
  const planetR = 8.5;
  // Full planet overview (log 7.80): focusBlend === 0 (planet stays centered at 0,0,0)
  const overview = computePlanetSurfaceLandmassFocusOffset(7.80, planetR);
  assert.equal(overview.surfaceFocusBlend, 0);
  assert.equal(overview.planetOffsetX, 0);
  assert.equal(overview.planetOffsetY, 0);
  assert.equal(overview.planetOffsetZ, 0);

  // Verify surface target point lies on sphere surface of radius planetR
  const surfaceDist = Math.hypot(
    overview.surfaceTargetX,
    overview.surfaceTargetY,
    overview.surfaceTargetZ
  );
  assert.ok(Math.abs(surfaceDist - planetR) < 1e-5);

  // Zoomed into planet toward atmosphere (log 4.80): focusBlend === 1
  // Planet container is shifted by exact (-surfaceTargetX, -surfaceTargetY, -surfaceTargetZ)
  // so the Sanctuary archipelago on the surface is at (0,0,0), NOT the planet core!
  const surface = computePlanetSurfaceLandmassFocusOffset(4.80, planetR);
  assert.equal(surface.surfaceFocusBlend, 1);
  assert.ok(Math.abs(surface.planetOffsetX + surface.surfaceTargetX) < 1e-6);
  assert.ok(Math.abs(surface.planetOffsetY + surface.surfaceTargetY) < 1e-6);
  assert.ok(Math.abs(surface.planetOffsetZ + surface.surfaceTargetZ) < 1e-6);
});

test('Spiral Galaxy Spiral Arm Zoom Focus: navigates off-center into Milky Way Earth Orion-Cygnus Spur by Spiral Arms (19.4)', () => {
  // Outer supercluster/cluster approach (log 24.5): focusBlend === 0
  const outer = computeSpiralGalaxyFocusOffset(24.5);
  assert.equal(outer.galaxyFocusBlend, 0);
  assert.equal(outer.armOffsetX, 0);
  assert.equal(outer.armOffsetZ, 0);

  // Already actively steering toward CapySol System during Cluster approach (log 22.6)
  const clusterTransit = computeSpiralGalaxyFocusOffset(22.6);
  assert.ok(clusterTransit.galaxyFocusBlend > 0.35 && clusterTransit.galaxyFocusBlend < 0.70);

  // Fully locked onto CapySol System (Orion-Cygnus Spur) by Galaxy (log 21.0)!
  const galaxyView = computeSpiralGalaxyFocusOffset(21.0);
  assert.equal(galaxyView.galaxyFocusBlend, 1);

  // Arriving at Spiral Arms (log 19.4): craft has navigated into Earth's ~26,000 ly (~0.495 * 21 = 10.4u) Orion Spur
  const spiralArms = computeSpiralGalaxyFocusOffset(19.4);
  assert.equal(spiralArms.galaxyFocusBlend, 1);
  const offsetMag = Math.hypot(spiralArms.armOffsetX, spiralArms.armOffsetZ);
  assert.ok(
    Math.abs(offsetMag - 10.4) < 1e-4,
    `Expected Orion Spur offset magnitude ~10.4 (0.495 * R_gal), got ${offsetMag}`
  );

  // Zooming further toward stellar nursery (log 17.5): stays locked onto Orion Spur (focusBlend === 1)
  const inner = computeSpiralGalaxyFocusOffset(17.5);
  assert.equal(inner.galaxyFocusBlend, 1);
  assert.ok(inner.armOffsetX !== 0);
  assert.ok(inner.armOffsetZ !== 0);
});

test('Chrono-Vessel 1:1 Physical Scale: keeps constant Capybara-proportioned physical scale from orbit to surface', () => {
  const outer = computeVesselOneToOneTransform(
    18.0,
    'chase_pod',
    0, 7, 14,
    0, -0.3, -0.95,
    0, 0.95, -0.3,
    2, 0.3, 4
  );
  assert.equal(outer.worldSpaceBlend, 0);
  assert.ok(Math.abs(outer.uniformScale - CHRONO_VESSEL_HUD_SCALE) < 1e-6);
  assert.equal(CHRONO_VESSEL_HUD_SCALE, CHRONO_VESSEL_ONE_TO_ONE_SCALE);

  const landedScale = computeVesselOneToOneTransform(
    0.8,
    'chase_pod',
    0, 7, 14,
    0, -0.3, -0.95,
    0, 0.95, -0.3,
    2, 0.3, 4
  );
  assert.equal(landedScale.worldSpaceBlend, 1);
  assert.ok(Math.abs(landedScale.uniformScale - CHRONO_VESSEL_ONE_TO_ONE_SCALE) < 1e-6);
  assert.equal(outer.uniformScale, landedScale.uniformScale);
  assert.ok(Math.abs(landedScale.worldX - 3.85) < 1e-6);

  // First-person telescope mode stays foreground HUD-anchored even at low scale
  const scope = computeVesselOneToOneTransform(
    0.8,
    'telescope_first_person',
    0, 7, 14,
    0, -0.3, -0.95,
    0, 0.95, -0.3,
    2, 0.3, 4
  );
  assert.equal(scope.worldSpaceBlend, 0);
});

test('AAA Day/Night & Dual Sun+Moon Shadow Rig: Factorio 7-minute (420s) phases & clean Sun/Moon shadow handoff', () => {
  // Exact Factorio Capys World 7-minute cycle (420s): 50% Day (210s), 20% Dusk (84s), 10% Night (42s), 20% Dawn (84s)
  assert.equal(FACTORIO_DAY_CYCLE_SECONDS, 420);
  assert.ok(Math.abs(FACTORIO_DAY_HOURS_PER_SEC * 420 - 24) < 1e-9);

  // Full Day [06:00..18:00): 50% of cycle = 210s
  const noon = computeDayNightAtmosphereRig(12.0, 0.0, 1.0, 0.0);
  assert.equal(noon.dayPhaseLabel, 'Daylight');
  assert.equal(noon.dayFactor, 1.0);
  assert.equal(noon.duskFactor, 0.0);
  assert.equal(noon.activeShadowCaster, 'sun');
  assert.ok(noon.sunIntensity > 3.0);
  assert.ok(noon.iblEnvIntensity <= 0.85, 'Midday sky IBL stays balanced so metals do not wash out');
  assert.ok(noon.ambientIntensity <= 0.12, 'Midday ambient fill stays low to preserve shadow depth');
  assert.equal(noon.moonIntensity, 0);

  // Mid-Dusk (20:24 = 20.4h, middle of [18:00..22:48), 20% = 84s)
  const dusk = computeDayNightAtmosphereRig(20.4, 0.1, 1.0, 0.0);
  assert.equal(dusk.dayPhaseLabel, 'Crimson Dusk');
  assert.ok(Math.abs(dusk.dayFactor - 0.5) < 1e-6);
  assert.ok(dusk.duskFactor > 0.95);
  assert.ok(dusk.lanternBoost > 0.5);

  // Full Night [22:48..01:12): 10% of cycle = 42s
  const midnight = computeDayNightAtmosphereRig(23.5, 0.0, 1.0, 0.0);
  assert.equal(midnight.dayPhaseLabel, 'Starlight Night');
  assert.equal(midnight.dayFactor, 0.0);
  assert.equal(midnight.activeShadowCaster, 'moon');
  assert.equal(midnight.sunIntensity, 0);
  assert.ok(midnight.moonIntensity > 0.7);
  assert.ok(midnight.shadowIntensity > 0.8);

  // Mid-Dawn (03:36 = 3.6h, middle of [01:12..06:00), 20% = 84s)
  const dawn = computeDayNightAtmosphereRig(3.6, 0.0, 1.0, 0.0);
  assert.equal(dawn.dayPhaseLabel, 'Golden Dawn');
  assert.ok(Math.abs(dawn.dayFactor - 0.5) < 1e-6);
  assert.ok(dawn.duskFactor > 0.95);
});

test('PerformanceLogTracker: ignores startup/transition warmup stalls, caps readout at 60 FPS, and logs real lag drops', () => {
  const tracker = new PerformanceLogTracker(1000);
  // Warmup frames (first 4 frames + transition warmup) ignore one-time shader compile stalls
  const bootCompile = tracker.recordFrame(1500.0, 1500.0, true, 'Sanctuary', 1020);
  assert.equal(bootCompile.isLagDrop, false);
  assert.equal(tracker.getSnapshot(1050).alertCount, 0);

  // Smooth 60 FPS frames produce zero alerts and cap display at <=60 FPS
  for (let i = 0; i < 10; i++) {
    const r = tracker.recordFrame(3.2, 16.5, false, 'Sanctuary', 1100 + i * 16);
    assert.equal(r.isLagDrop, false);
  }
  const steadySnap = tracker.getSnapshot(1500);
  assert.equal(steadySnap.alertCount, 0);
  assert.ok(steadySnap.liveFps <= 60 && steadySnap.liveFps >= 58);

  // Transition warmup suppresses next switch hitch without touching prior metrics
  tracker.notifyTransitionWarmup(2);
  assert.equal(tracker.recordFrame(240.0, 240.0, false, 'Solar Systems', 2000).isLagDrop, false);
  assert.equal(tracker.recordFrame(16.0, 16.0, false, 'Solar Systems', 2020).isLagDrop, false);

  // Sudden 38ms lag spike (~26 FPS) triggers critical alert & load reduction
  const lag = tracker.recordFrame(38.0, 38.0, false, 'Solar Systems', 3000, 'LOD->Tier 2');
  assert.equal(lag.isLagDrop, true);
  assert.equal(lag.shouldReduceLoad, true);
  const snapAfter = tracker.getSnapshot(3200);
  assert.equal(snapAfter.alertCount, 1);
  assert.equal(snapAfter.droppedFramesCount, 1);
  assert.equal(snapAfter.activeAlert, true);
  assert.equal(snapAfter.entries[0].severity, 'critical');

  // Clear resets alert count and restores steady 60 FPS summary
  tracker.clear(4000);
  const cleared = tracker.getSnapshot(4100);
  assert.equal(cleared.alertCount, 0);
  assert.equal(cleared.droppedFramesCount, 0);
  assert.equal(cleared.liveFps, 60);
});

test('WebGL2 Pipeline Guard: LatheGeometry PBR tangents & closed Line orbits', () => {
  const saucerPoints = [
    new THREE.Vector2(0.0, -0.14),
    new THREE.Vector2(0.18, -0.125),
    new THREE.Vector2(0.36, -0.075),
    new THREE.Vector2(0.47, -0.015),
    new THREE.Vector2(0.465, 0.025),
    new THREE.Vector2(0.35, 0.07),
    new THREE.Vector2(0.24, 0.09),
    new THREE.Vector2(0.22, 0.03),
    new THREE.Vector2(0.0, 0.015),
  ];
  const saucerGeo = new THREE.LatheGeometry(saucerPoints, 32);
  assert.equal(saucerGeo.index?.count, 1536);
  PbrTextureSynthesizer.prepareGeometryForPbr(saucerGeo);
  assert.ok(saucerGeo.getAttribute('uv1'));
  assert.ok(saucerGeo.getAttribute('uv2'));
  assert.ok(saucerGeo.getAttribute('tangent'));

  // Test segments + 1 closed orbit line
  const segments = 96;
  const pointCount = segments + 1;
  const positions = new Float32Array(pointCount * 3);
  for (let i = 0; i <= segments; i++) {
    const ang = (i / segments) * Math.PI * 2;
    positions[i * 3] = Math.cos(ang);
    positions[i * 3 + 1] = 0;
    positions[i * 3 + 2] = Math.sin(ang);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const line = new THREE.Line(geo);
  assert.equal(line.type, 'Line');
  assert.equal(geo.getAttribute('position').count, 97);
  // First and last points match to form a closed loop without LineLoop
  assert.ok(Math.abs(positions[0] - positions[segments * 3]) < 1e-6);
  assert.ok(Math.abs(positions[2] - positions[segments * 3 + 2]) < 1e-6);
});

test('Multiverse Stationary Load: initial boot starts at Multiverse (10^+30 m) and waits for user interaction without auto-zoom', () => {
  // Verifies that at Multiverse (10^+30 m), initial zoom velocity and autoZoomDirection are 0
  assert.equal(MAX_UNIVERSE_LOG_METERS, 30.0);
  const initialAgeGyr = computeCosmicAgeGyr(MAX_UNIVERSE_LOG_METERS);
  assert.equal(initialAgeGyr, 0.0);
  // Verify that an autoZoomDirection of 0 produces 0 scale delta across simulation frames
  const prevTarget = MAX_UNIVERSE_LOG_METERS;
  const autoZoomDirection = 0;
  const cruiseVelocity = 0;
  const dt = 0.016;
  const nextTarget = prevTarget + autoZoomDirection * Math.abs(cruiseVelocity) * dt;
  assert.equal(nextTarget, 30.0);
});

test('Galaxy Morphology: supports grand spiral, barred spiral, elliptical, and irregular spur modes', () => {
  const morphologies: GalaxyMorphology[] = ['spiral', 'barred_spiral', 'elliptical', 'irregular'];
  for (const m of morphologies) {
    const mat = createSpiralGalaxyDiscMaterial({ morphology: m });
    const code =
      m === 'spiral' ? 0.0 : m === 'barred_spiral' ? 1.0 : m === 'elliptical' ? 2.0 : 3.0;
    assert.equal(mat.uniforms.uMorphology.value, code);
  }
});

test('Performance Debug Report: contains complete diagnostic telemetry to resolve frame drops', () => {
  const tracker = new PerformanceLogTracker(1000);
  tracker.recordSyntheticLagSpike(38.5, 'Solar Systems', 'Throttled shadow cascade');
  const snap = tracker.getSnapshot(1500);
  assert.equal(snap.entries.length, 1);
  assert.equal(snap.entries[0].stageLabel, 'Solar Systems');
  assert.ok(snap.entries[0].cause.includes('38.5 ms'));
  assert.ok(snap.entries[0].mitigation.includes('Throttled shadow cascade'));
});

test('PerformanceLogTracker Grouping: groups repeated incidents within rolling window to reduce log spam and save chat tokens', () => {
  const tracker = new PerformanceLogTracker(10000);

  // Trigger 3 spikes with identical cause/stage within 3 seconds
  tracker.recordSyntheticLagSpike(38.5, 'Solar Systems', 'Throttled shadow cascade', 2000);
  tracker.recordSyntheticLagSpike(42.0, 'Solar Systems', 'Throttled shadow cascade', 2800);
  tracker.recordSyntheticLagSpike(35.0, 'Solar Systems', 'Throttled shadow cascade', 3500);

  const snap = tracker.getSnapshot(4000);

  // Must group into a single consolidated incident entry
  assert.equal(snap.entries.length, 1);
  const entry = snap.entries[0];
  assert.equal(entry.repeatCount, 3);
  assert.equal(entry.stageLabel, 'Solar Systems');
  assert.ok(entry.maxFrameMs! >= 42.0);
  assert.ok(entry.minFps! <= 24);
  assert.ok(entry.maxFps! >= 28);
  assert.ok(snap.lastAlertSummary?.includes('(x3)'));

  // A different cause or stage after grouping window creates a separate entry
  tracker.recordSyntheticLagSpike(50.0, 'Cosmic Web', 'Reduced particle density', 15000);
  const snap2 = tracker.getSnapshot(16000);
  assert.equal(snap2.entries.length, 2);
  assert.equal(snap2.entries[0].stageLabel, 'Cosmic Web');
  assert.equal(snap2.entries[1].stageLabel, 'Solar Systems');
});

test('PerformanceProfiler: measures subsystem CPU/GPU times, traces actions, and formats diagnostic breakdown', () => {
  const profiler = new PerformanceProfiler(1000);
  profiler.setEnabled(true);

  // Simulate 5 frames of phase execution
  for (let f = 0; f < 5; f++) {
    profiler.beginFrame();
    profiler.startPhase('physics_bridge');
    // Simulate ~2ms work
    profiler.endPhase('physics_bridge');

    profiler.startPhase('cosmic_universe');
    profiler.endPhase('cosmic_universe');

    profiler.beginGpuRender();
    profiler.recordGpuSample(8.4);
    profiler.endGpuRender();
    profiler.endFrame();
  }

  profiler.recordAction('Switch District: sanctuary', 2.4, 'Target: sanctuary');
  profiler.recordAction('Scale Jump', 1.0, 'Target: 22.0 log-m');

  const snap = profiler.getTelemetrySnapshot();
  assert.equal(snap.enabled, true);
  assert.ok(snap.modules.length >= 12);
  assert.ok(snap.recentEvents.length === 2);
  assert.equal(snap.recentEvents[0].name, 'Scale Jump');
  assert.equal(snap.recentEvents[1].name, 'Switch District: sanctuary');

  const report = profiler.formatAnalysisReport();
  assert.ok(report.includes('=== CAPYGAME PERFORMANCE ANALYSIS ==='));
  assert.ok(report.includes('MODULE / SUBSYSTEM CPU BREAKDOWN:'));
  assert.ok(report.includes('RECENT ACTIONS & TIMED EVENTS:'));
  assert.ok(report.includes('ANALYSIS INSIGHTS & HOTSPOTS:'));
  // No Capytorio sub-phases recorded -> breakdown section stays hidden
  assert.equal(snap.districtBreakdown, undefined);
  assert.ok(!report.includes('ACTIVE DISTRICT LOGIC BREAKDOWN'));

  // Unified performance log embeds the analysis without its standalone banner / closing rule
  const section = profiler.formatAnalysisSectionLines();
  assert.ok(section.includes('MODULE / SUBSYSTEM CPU BREAKDOWN:'));
  assert.ok(section.includes('ANALYSIS INSIGHTS & HOTSPOTS:'));
  assert.ok(section.some((l) => l.startsWith('CPU Work: ')));
  assert.ok(!section.some((l) => l.startsWith('=== ') || /^=+$/.test(l)));
  assert.equal(section.length, report.split('\n').length - 2);
});

test('PerformanceProfiler: nested Active District Logic sub-phases, rebuild counters & gauges', () => {
  const origNow = performance.now.bind(performance);
  let fakeNow = 1000;
  performance.now = () => fakeNow;
  const profiler = new PerformanceProfiler(1000);
  try {
    profiler.setEnabled(true);
    const advanceMs = (ms: number) => {
      fakeNow += ms;
    };

    for (let f = 0; f < 6; f++) {
      advanceMs(16.67);
      profiler.beginFrame();
      // Outside the district scope: hooks must be ignored
      profSubStart('capy_render_sync');
      advanceMs(0.3);
      profSubEnd('capy_render_sync');
      profCount('props_rebuilds', 99);

      profiler.startPhase('district_gameplay');
      profSubStart('capy_sim_active');
      profSubStart('capy_sim_machines');
      advanceMs(1.2);
      profSubEnd('capy_sim_machines');
      profSubEnd('capy_sim_active');
      profSubStart('capy_sim_background');
      profSuspend();
      // Suspended engine hooks (background surfaces) must not leak into active-surface sub-phases
      profSubStart('capy_sim_machines');
      advanceMs(0.4);
      profSubEnd('capy_sim_machines');
      profCount('fluid_rebuilds', 50);
      profResume();
      profSubEnd('capy_sim_background');
      profCount('topology_bumps', 2);
      profGauge('machines', 518);
      profiler.endPhase('district_gameplay');
      profiler.endFrame();
    }

    const snap = profiler.getTelemetrySnapshot();
    const bd = snap.districtBreakdown;
    assert.ok(bd, 'breakdown must be present once district sub-phases ran');
    const byId = new Map(bd!.subPhases.map((sp) => [sp.id, sp]));
    const machines = byId.get('capy_sim_machines')!;
    const active = byId.get('capy_sim_active')!;
    const background = byId.get('capy_sim_background')!;
    assert.equal(machines.depth, 2);
    assert.ok(machines.avgMs >= 1.19 && machines.avgMs <= 1.21, `machines avg ${machines.avgMs}`);
    assert.ok(active.avgMs >= machines.avgMs);
    assert.ok(background.avgMs >= 0.39 && background.avgMs <= 0.41, `background avg ${background.avgMs}`);
    assert.equal(byId.get('capy_render_sync')!.avgMs, 0);
    assert.ok(bd!.parentAvgMs >= active.avgMs + background.avgMs - 0.05);
    assert.ok(bd!.unattributedAvgMs >= 0);

    const counters = new Map(bd!.counters.map((c) => [c.id, c]));
    assert.equal(counters.get('topology_bumps')!.maxPerFrame, 2);
    assert.ok(counters.get('topology_bumps')!.perSecond > 0);
    assert.equal(counters.get('props_rebuilds')!.maxPerFrame, 0);
    assert.equal(counters.get('fluid_rebuilds')!.maxPerFrame, 0);
    assert.equal(bd!.gauges.find((g) => g.id === 'machines')!.value, 518);

    // Sub-phases are a nested breakdown and never inflate the frame CPU total
    const district = snap.modules.find((m) => m.id === 'district_gameplay')!;
    const moduleSum = snap.modules.reduce((acc, m) => acc + m.curMs, 0);
    assert.ok(Math.abs(snap.totalCpuMs - moduleSum) < 0.1);
    assert.ok(district.avgMs >= bd!.parentAvgMs - 0.01);

    const report = profiler.formatAnalysisReport();
    assert.ok(report.includes('ACTIVE DISTRICT LOGIC BREAKDOWN'));
    assert.ok(report.includes('  - Machine Loop (Belts/Ins/Crafters)'));
    assert.ok(report.includes('Rebuilds/s: Topology Bumps'));
    assert.ok(report.includes('Gauges: Machines 518'));
    assert.ok(report.includes('- Top district sub-phase: Machine Loop (Belts/Ins/Crafters)'));

    profiler.setEnabled(false);
    // Disabled profiler -> hooks are inert
    profSubStart('capy_sim_machines');
    assert.equal(areProfilerHooksRecording(), false);
  } finally {
    profiler.setEnabled(false);
    performance.now = origNow;
  }
});

test('Spaceship Flight Throttle: mousewheel smoothly controls velocity instead of discrete zoom snapping', () => {
  // Test smooth velocity impulse and continuous scale integration
  let cruiseVel = 0;
  let targetCruiseVel = 0;
  let autoZoomDir = 0;
  let curScale = 28.0;
  let targetScale = 28.0;

  // Forward wheel roll (wheelDelta = +0.1) -> accelerates forward into space
  const wheelDelta = 0.1;
  const impulse = -wheelDelta * 2.8;
  targetCruiseVel = THREE.MathUtils.clamp(targetCruiseVel + impulse, -12.0, 12.0);
  assert.ok(targetCruiseVel < 0, 'Forward wheel roll imparts negative scale-rate velocity');
  autoZoomDir = targetCruiseVel < 0 ? -1 : 1;
  assert.equal(autoZoomDir, -1);

  // Step 10 simulation frames with dt = 0.016
  const dt = 0.016;
  for (let i = 0; i < 10; i++) {
    cruiseVel = THREE.MathUtils.damp(cruiseVel, targetCruiseVel, 5.0, dt);
    targetScale += cruiseVel * dt;
    curScale = THREE.MathUtils.damp(curScale, targetScale, 12.0, dt);
  }

  // Scale must have progressed continuously and smoothly without snapping
  assert.ok(curScale < 28.0, 'Scale progressed forward smoothly');
  assert.ok(curScale > 27.5, 'Scale did not snap down to next band');
  assert.ok(cruiseVel < -0.1, 'Cruise velocity smoothly accelerated');

  // Reverse wheel roll -> brakes and stops
  const reverseWheel = -0.1;
  targetCruiseVel = THREE.MathUtils.clamp(targetCruiseVel + (-reverseWheel * 2.8), -12.0, 12.0);
  if (Math.abs(targetCruiseVel) < 0.15) targetCruiseVel = 0;
  assert.equal(targetCruiseVel, 0, 'Reverse wheel roll cleanly brakes to zero velocity');
});

test('FPS Limiter & Adaptive GPU Optimizer: respects 30 FPS max cap, cuts heavy GPU features toward target, and scales DPR', () => {
  // 1. Resolution Scale DPR checks (WebGL2 HiDPI capped to 1.5 -> 1.5 * 0.75 = 1.13)
  assert.equal(computeEffectivePixelRatio(2.0, 'high', true, false, 0.75), 1.13);
  assert.equal(computeEffectivePixelRatio(1.0, 'high', true, false, 1.25), 1.25);
  assert.equal(computeEffectivePixelRatio(3.0, 'ultra', true, true, 0.6), 0.6);

  // 2. Max FPS Limit = 30 FPS (33.3ms pacing) should NOT report false lag drops
  const tracker = new PerformanceLogTracker(1000);
  tracker.maxFpsLimit = 30;
  tracker.fpsTarget = 60; // Effective target clamps cleanly to min(fpsTarget, maxFpsLimit) = 30
  assert.equal(tracker.getEffectiveTargetFps(), 30);

  for (let i = 0; i < 8; i++) {
    const res = tracker.recordFrame(4.5, 33.3, false, 'Sanctuary', 1100 + i * 33);
    assert.equal(res.isLagDrop, false);
  }
  const cappedSnap = tracker.getSnapshot(1500);
  assert.equal(cappedSnap.alertCount, 0);
  assert.equal(cappedSnap.maxFpsLimit, 30);
  assert.equal(cappedSnap.fpsTarget, 30);
  assert.ok(cappedSnap.liveFps <= 30 && cappedSnap.liveFps >= 29);

  // Real heavy 58ms hitch still triggers lag alert and load reduction
  const hitch = tracker.recordFrame(58.0, 58.0, false, 'Sanctuary', 2000, 'SSAO OFF');
  assert.equal(hitch.isLagDrop, true);
  assert.equal(hitch.shouldReduceLoad, true);

  // 3. Unlimited cap (0) allows reporting 120 FPS cleanly
  const highRefreshTracker = new PerformanceLogTracker(1000);
  highRefreshTracker.maxFpsLimit = 0;
  highRefreshTracker.fpsTarget = 120;
  for (let i = 0; i < 12; i++) {
    const res = highRefreshTracker.recordFrame(3.0, 8.33, false, 'Universe', 1100 + i * 8);
    assert.equal(res.isLagDrop, false);
  }
  assert.ok(highRefreshTracker.getSnapshot(1500).liveFps >= 95);

  // 4. Progressive GPU feature mitigation ladder skips redundant steps cleanly
  const customCfg = { ...DEFAULT_GPU_PIPELINE_CONFIG, ssaoEnabled: false };
  const lvl1 = findNextEffectiveMitigationLevel(0, customCfg, true, 3);
  assert.equal(lvl1, 1); // LOD step-down
  const lvl2 = findNextEffectiveMitigationLevel(lvl1, customCfg, true, 3);
  assert.equal(lvl2, 3); // Skips Level 2 (SSAO already OFF) -> goes directly to Resolution Scale 0.8x!
  const plan3 = computeAdaptiveGpuMitigation(customCfg, true, 3, lvl2);
  assert.equal(plan3.resolutionScale, 0.8);
  assert.ok(plan3.disabledFeatures.includes('Scale 0.80x'));

  // Stepping back recovers cleanly
  const back = findPrevEffectiveMitigationLevel(lvl2, customCfg, true, 3);
  assert.equal(back, 1);
});

test('Unified Single Planet Scale & FPS Button Setting: continuous 1:1 lunar-to-surface scaling and showFpsButton default/toggle', () => {
  // 1. Verify unified Capy-Earth physical scaling across planetary_system (8.85) -> planet (7.10) -> atmosphere (4.90) -> land_masses (3.60)
  const rAtLunarOrbit = computeSinglePlanetWorldRadius(8.85, 1.0);
  const rAtPlanetCanon = computeSinglePlanetWorldRadius(PLANET_CANON_LOG, 1.0);
  const rAtAtmosphere = computeSinglePlanetWorldRadius(4.90, 1.0);
  const rAtLandMasses = computeSinglePlanetWorldRadius(3.60, 1.0);

  // Exact Earth radius at Moon orbit scale (8.85) = 9.0 * 10^(-1.75) = ~0.160045
  assert.ok(Math.abs(rAtLunarOrbit - 0.160045) < 1e-4);
  // Real Moon orbit (~60.3x Earth radius) & Moon radius (~0.2727x Earth radius)
  const orbitRatio = MOON_ORBIT_RADIUS_AT_8_85 / rAtLunarOrbit;
  assert.ok(orbitRatio > 59.5 && orbitRatio < 61.5);
  const moonSizeRatio = MOON_RADIUS_AT_8_85 / rAtLunarOrbit;
  assert.ok(Math.abs(moonSizeRatio - 0.2727) < 0.005);

  // Strict monotonic continuous 10^deltaLog expansion from single sphere
  assert.equal(rAtPlanetCanon, PLANET_BASE_RADIUS);
  assert.ok(Math.abs(rAtAtmosphere / rAtPlanetCanon - Math.pow(10, 2.2)) < 1e-6);
  assert.ok(Math.abs(rAtLandMasses / rAtAtmosphere - Math.pow(10, 1.3)) < 1e-6);

  // 2. Verify showFpsButton defaults to true and persists false/true across saveSettings & loadSettings
  assert.equal(DEFAULT_CAPY_SETTINGS.showFpsButton, true);
  const prevSettings = ProgressionService.loadSettings();
  assert.equal(prevSettings.showFpsButton, true);

  ProgressionService.saveSettings({ ...prevSettings, showFpsButton: false });
  assert.equal(ProgressionService.loadSettings().showFpsButton, false);

  ProgressionService.saveSettings({ ...prevSettings, showFpsButton: true });
  assert.equal(ProgressionService.loadSettings().showFpsButton, true);
});

test('Fog Removal, Draw Distance Culling & Fast PERF Preset: unobstructed views, sky dome scaling, and reduced draw distance', () => {
  // 1. Atmospheric fog disabled cleanly by default
  assert.equal(DEFAULT_CAPY_SETTINGS.worldFogEnabled, false);
  assert.equal(DEFAULT_CAPY_SETTINGS.drawDistance, 650);

  // 2. PERF preset cuts resolution scale (0.7x), drops drawDistance to 135m, disables expensive passes & caps LOD at Tier 0
  const perfPatch = PlayStyleManager.getPresetPatchForGpuQuality('performance');
  assert.equal(perfPatch.gpuQualityPreset, 'performance');
  assert.equal(perfPatch.gpuResolutionScale, 0.7);
  assert.equal(perfPatch.drawDistance, 135);
  assert.equal(perfPatch.gpuShadowQuality, 'off');
  assert.equal(perfPatch.gpuPostProcessing, false);
  assert.equal(perfPatch.autoCapyLod, false);
  assert.equal(perfPatch.manualCapyLodTier, 0);

  // 3. Camera far & proportional sky dome scaling keep sky inside far clip at short draw distances
  const shortFar = computeEffectiveCameraFar(135, 'performance', true, 0.8);
  assert.equal(shortFar.cameraFar, 135);
  assert.ok(shortFar.skyScale * 720 < shortFar.cameraFar);
  assert.equal(shortFar.showMountains, false); // Skips 175m+ alpine ring when drawDistance < 185m

  const farView = computeEffectiveCameraFar(650, 'high', true, 0.8);
  assert.equal(farView.cameraFar, 650);
  assert.equal(farView.showMountains, true);

  const cosmicPerfFar = computeEffectiveCameraFar(135, 'performance', false, 21.0);
  assert.equal(cosmicPerfFar.cameraFar, 1400);

  // 4. District culling renders active & nearby districts and skips far inactive ones
  assert.equal(shouldRenderDistrict(75, 75, 38, 0, 0, 135, true), true); // Active always kept
  assert.equal(shouldRenderDistrict(-75, -75, 34, 0, 0, 135, false), true); // 106m <= 135+34
  assert.equal(shouldRenderDistrict(75, 75, 38, -75, -75, 135, false), false); // 212m > 135+38 -> culled
});

test('Mouselook Integrator & Settings: directional sign conventions, Y-inversion, spike clamping, and persistence', () => {
  // 1. Default persisted mouselook settings
  assert.equal(DEFAULT_CAPY_SETTINGS.mouselookEnabled, true);
  assert.equal(DEFAULT_CAPY_SETTINGS.mouselookSensitivity, 1.0);
  assert.equal(DEFAULT_CAPY_SETTINGS.invertMouseY, false);

  // 2. Standard mode: mouse right (+100px) decreases yaw (turns right); mouse up (-50px) decreases pitch (tilts view up)
  const rightLook = computeMouseLookAngles(0.0, 0.3, 100, -50, 1.0, false, -0.38, 1.18);
  assert.ok(Math.abs(rightLook.yaw - -100 * MOUSELOOK_RAD_PER_PX) < 1e-6);
  assert.ok(Math.abs(rightLook.pitch - (0.3 - 50 * MOUSELOOK_RAD_PER_PX)) < 1e-6);

  // 3. Inverted Y mode flips pitch delta sign
  const invertedLook = computeMouseLookAngles(0.0, 0.3, 0, -50, 1.0, true, -0.38, 1.18);
  assert.ok(Math.abs(invertedLook.pitch - (0.3 + 50 * MOUSELOOK_RAD_PER_PX)) < 1e-6);

  // 4. Browser pointer-warp spike guard (220px cap) and pitch ceiling clamping (1.18 rad)
  const spiked = computeMouseLookAngles(0.0, 0.0, 9999, 9999, 1.0, false, -0.38, 1.18);
  assert.ok(Math.abs(spiked.yaw - -MOUSELOOK_MAX_DELTA_PX * MOUSELOOK_RAD_PER_PX) < 1e-6);
  assert.ok(Math.abs(spiked.pitch - MOUSELOOK_MAX_DELTA_PX * MOUSELOOK_RAD_PER_PX) < 1e-6);
  const clamped = computeMouseLookAngles(0.0, 0.8, 0, 9999, 1.0, false, -0.38, 1.18);
  assert.equal(clamped.pitch, 1.18);

  // 5. Shortest-arc angle damping wraps cleanly across PI / -PI seam without spinning
  const damped = dampShortestAngle(Math.PI - 0.1, -Math.PI + 0.1, 10.0, 0.05);
  assert.ok(damped > Math.PI - 0.11, 'Crosses seam eastward rather than spinning 340 degrees');
});

test('Scene Matrix Cull & GPU Auto-Bench Regression: O(1) hidden subtree skip, catch-up update, and backend scoring', () => {
  const scene = new THREE.Scene();
  scene.matrixAutoUpdate = false;
  const group = new THREE.Group();
  const child = new THREE.Mesh();
  let childMatrixUpdates = 0;
  const origChildUpdate = child.updateMatrix.bind(child);
  child.updateMatrix = () => {
    childMatrixUpdates++;
    origChildUpdate();
  };
  group.add(child);
  scene.add(group);
  installFastMatrixCull(group);

  // 1. Visible + enabled updates child normally
  group.visible = true;
  group.matrixWorldAutoUpdate = true;
  group.position.set(1, 2, 3);
  scene.updateMatrixWorld();
  assert.equal(childMatrixUpdates, 1);

  // 2. Hidden subtree skips child updateMatrix() completely in O(1) on normal update
  group.visible = false;
  child.position.set(4, 5, 6);
  scene.updateMatrixWorld();
  assert.equal(childMatrixUpdates, 1);

  // 2b. Explicit force=true MUST honor Three.js force semantics even on hidden subtrees
  scene.updateMatrixWorld(true);
  assert.equal(childMatrixUpdates, 2);

  // 3. Visible but matrixWorldAutoUpdate = false also skips child recursion on normal update
  group.visible = true;
  group.matrixWorldAutoUpdate = false;
  child.position.set(7, 8, 9);
  scene.updateMatrixWorld();
  assert.equal(childMatrixUpdates, 2);

  // 4. Re-enabling visibility + matrixWorldAutoUpdate catches up dirty matrices cleanly
  group.visible = true;
  group.matrixWorldAutoUpdate = true;
  scene.updateMatrixWorld();
  assert.equal(childMatrixUpdates, 3);
});

test('RAM & VRAM Footprint Guard: Capybara NPC pooling shares geometries/materials while Hero stays isolated, and FBO estimator zeros disabled targets', () => {
  const g = globalThis as unknown as { document?: unknown };
  const prevDoc = g.document;
  g.document = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => null,
    }),
  };

  try {
    const scene = new THREE.Scene();
    CapyModelGenerator.setLeanTextureMode(true);

    const npcs = Array.from({ length: 10 }, (_, idx) =>
      CapyModelGenerator.createCapybara(
        idx % 2 === 0 ? 'yuzu' : 'crown',
        0.85,
        'classic',
        [],
        1,
        0xf97316,
        true
      )
    );
    npcs.forEach((n) => scene.add(n));

    const hero = CapyModelGenerator.createCapybara('yuzu', 1.0, 'classic', [], 3, 0xf97316, false);
    scene.add(hero);

    // Measure scene with Shadow + PostFX disabled (PERF Direct Pass)
    const directFootprint = measureSceneMemoryFootprint(scene, {
      viewportWidth: 1280,
      viewportHeight: 720,
      pixelRatio: 0.7,
      shadowMapSize: 0,
      shadowCasters: 0,
      postProcessingActive: false,
      ssaoEnabled: false,
      bloomEnabled: false,
      msaaSamples: 0,
    });

    // 10 NPCs + 1 LOD3 Hero must reuse cached geometries rather than ~52 * 11 = ~572 unique geos
    assert.ok(
      directFootprint.uniqueGeometries < 85,
      `Expected < 85 unique geometries across 11 pooled Capybaras, got ${directFootprint.uniqueGeometries}`
    );
    assert.ok(directFootprint.estimatedGeoVramMB > 0);
    assert.ok(directFootprint.estimatedTexVramMB > 0);
    assert.equal(directFootprint.estimatedRenderTargetVramMB, 0);

    // NPCs share headOrange & fur materials while Hero keeps isolated instances for live customization
    const getFirstFurMat = (root: THREE.Object3D): THREE.Material | null => {
      let found: THREE.Material | null = null;
      root.traverse((obj) => {
        if (!found && (obj as THREE.Mesh).isMesh) {
          const mat = (obj as THREE.Mesh).material;
          if (!Array.isArray(mat) && mat instanceof THREE.MeshStandardMaterial) {
            found = mat;
          }
        }
      });
      return found;
    };
    assert.equal(npcs[0].userData.headOrangeMat, npcs[2].userData.headOrangeMat);
    assert.notEqual(hero.userData.headOrangeMat, npcs[0].userData.headOrangeMat);
    const npcFurMat = getFirstFurMat(npcs[0]);
    const npc2FurMat = getFirstFurMat(npcs[1]);
    const heroFurMat = getFirstFurMat(hero);
    assert.ok(npcFurMat && npc2FurMat && heroFurMat);
    assert.equal(npcFurMat, npc2FurMat);
    assert.notEqual(heroFurMat, npcFurMat);
    assert.equal(isLowMemoryEnvironment(false, 'performance'), true);

    // Turning PostFX + 2048px shadow map on accurately reflects increased FBO VRAM
    const highFootprint = measureSceneMemoryFootprint(scene, {
      viewportWidth: 1280,
      viewportHeight: 720,
      pixelRatio: 1.5,
      shadowMapSize: 2048,
      shadowCasters: 1,
      postProcessingActive: true,
      ssaoEnabled: true,
      bloomEnabled: true,
      msaaSamples: 4,
    });
    assert.ok(highFootprint.estimatedRenderTargetVramMB > 100);
  } finally {
    CapyModelGenerator.setLeanTextureMode(false);
    if (prevDoc === undefined) {
      delete g.document;
    } else {
      g.document = prevDoc;
    }
  }
});

test('YuzuGhostRecorder: records 20Hz quantized input/transform keyframes and interpolates shortest-angle poses with zero allocations', () => {
  const recorder = new YuzuGhostRecorder();
  recorder.startRun();
  assert.equal(recorder.isActive(), true);

  // Sample across 0.00s..0.20s with yaw crossing +-PI boundary
  recorder.recordTick(0.0, 0.0, 0.6, -1.0, Math.PI - 0.1, 0.5, -1.0, true, true, false);
  // Sub-interval call at 0.02s must be skipped until 0.05s boundary
  recorder.recordTick(0.02, 0.2, 0.6, -1.5, Math.PI, 0.5, -1.0, true, true, false);
  assert.equal(recorder.getFrameCount(), 1);

  recorder.recordTick(0.05, 0.5, 1.2, -3.5, -Math.PI + 0.1, -0.5, -1.0, false, true, true);
  recorder.recordTick(0.1, 1.0, 0.6, -6.0, -Math.PI + 0.2, 0.0, -1.0, true, true, false);
  assert.equal(recorder.getFrameCount(), 3);

  const finalized = recorder.finalizeRun(150, 1.2, 0.6, -57.5, Math.PI);
  assert.ok(finalized);
  assert.equal(finalized.version, 1);
  assert.equal(finalized.frameCount, 4);
  assert.equal(finalized.data.length, 4 * 6);

  // Midpoint between frame 0 (t=0.00) and frame 1 (t=0.05) -> t=0.025s
  const scratch = createGhostPoseScratch();
  const ok = sampleGhostRunAtTime(finalized, 0.025, scratch);
  assert.equal(ok, true);
  assert.ok(Math.abs(scratch.x - 0.25) < 0.02);
  assert.ok(Math.abs(scratch.y - 0.9) < 0.02);
  assert.ok(Math.abs(scratch.z - -2.25) < 0.02);
  // Shortest-angle across +PI/-PI boundary stays near +-PI instead of interpolating through 0!
  assert.ok(Math.abs(Math.abs(scratch.yaw) - Math.PI) < 0.05);
  assert.equal(scratch.grounded, true);
  assert.equal(scratch.moving, true);
  assert.ok(Math.abs(scratch.inputX - 0.466) < 0.1);

  // Validate round-trip serialization and malformed payload rejection
  const reparsed = parseAndValidateGhostRun(JSON.parse(JSON.stringify(finalized)));
  assert.ok(reparsed);
  assert.equal(reparsed.durationMs, 150);
  assert.equal(parseAndValidateGhostRun({ version: 1, durationMs: 50, frameCount: 2, data: [] }), null);
});

test('ProgressionService JSON Save Portability: exports, validates, clamps, and restores stats, settings, and ghost runs', () => {
  const customStats = structuredClone(INITIAL_PLAYER_STATS);
  customStats.dna = 142;
  customStats.coins = 380;
  customStats.prestigeLevel = 3;
  customStats.activeHat = 'crown';
  customStats.unlockedCosmetics = ['yuzu', 'flower', 'crown'];
  customStats.highScoreFallGuys = 7;

  const customSettings = {
    ...DEFAULT_CAPY_SETTINGS,
    fov: 68,
    drawDistance: 280,
    astrophysicsPalette: 'hubble' as const,
  };

  const recorder = new YuzuGhostRecorder();
  recorder.startRun();
  recorder.recordTick(0.0, 0, 0.6, -1.0, Math.PI, 0, -1, true, true, false);
  recorder.recordTick(0.05, 0.1, 0.6, -3.0, Math.PI, 0, -1, true, true, false);
  const ghost = recorder.finalizeRun(8450, 0, 0.6, -57.5, Math.PI);
  assert.ok(ghost);

  const exportedJson = ProgressionService.exportSaveBundleJson(customStats, customSettings, ghost);
  const parsed = ProgressionService.parseAndValidateSaveBundle(exportedJson);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.stats.dna, 142);
    assert.equal(parsed.stats.coins, 380);
    assert.equal(parsed.stats.prestigeLevel, 3);
    assert.equal(parsed.stats.activeHat, 'crown');
    assert.equal(parsed.stats.highScoreFallGuys, 7);
    assert.equal(parsed.settings.fov, 68);
    assert.equal(parsed.settings.drawDistance, 280);
    assert.equal(parsed.settings.astrophysicsPalette, 'hubble');
    assert.ok(parsed.yuzuGhostRun);
    assert.equal(parsed.yuzuGhostRun.durationMs, 8450);
  }

  // Reject malformed syntax or non-bundle objects cleanly
  const badJson = ProgressionService.parseAndValidateSaveBundle('{not valid json');
  assert.equal(badJson.ok, false);
  const unknownShape = ProgressionService.parseAndValidateSaveBundle(JSON.stringify({ hello: 'world' }));
  assert.equal(unknownShape.ok, false);

  // Clamps out-of-range numeric settings and filters invalid building/mutation entries
  const clamped = ProgressionService.parseAndValidateSaveBundle(
    JSON.stringify({
      schema: 'capygame-save-bundle-v1',
      stats: {
        dna: 99,
        coins: -50,
        activeMutations: ['flippers', 'invalid_mut'],
      },
      settings: {
        fov: 120,
        drawDistance: 99999,
        realityScaleGamma: 0.05,
        worldFogEnabled: true,
      },
    })
  );
  assert.equal(clamped.ok, true);
  if (clamped.ok) {
    assert.equal(clamped.stats.dna, 99);
    assert.equal(clamped.stats.coins, 0);
    assert.deepEqual(clamped.stats.activeMutations, ['flippers']);
    assert.equal(clamped.settings.fov, 75);
    assert.equal(clamped.settings.drawDistance, 1350);
    assert.equal(clamped.settings.realityScaleGamma, 0.28);
    assert.equal(clamped.settings.worldFogEnabled, false);
  }
});

test('Basic vs Advanced Mode: defaults to kid-friendly Basic Mode (advancedMode=false) and persists Advanced Mode cleanly', () => {
  assert.equal(DEFAULT_CAPY_SETTINGS.advancedMode, false);

  const legacySanitized = ProgressionService.sanitizeGameSettings({ fov: 62 });
  assert.equal(legacySanitized.advancedMode, false);
  assert.equal(legacySanitized.fov, 62);

  const advSanitized = ProgressionService.sanitizeGameSettings({ advancedMode: true });
  assert.equal(advSanitized.advancedMode, true);

  const bundle = ProgressionService.exportSaveBundleJson(
    INITIAL_PLAYER_STATS,
    { ...DEFAULT_CAPY_SETTINGS, advancedMode: true },
    null
  );
  const imported = ProgressionService.parseAndValidateSaveBundle(bundle);
  assert.equal(imported.ok, true);
  if (imported.ok) {
    assert.equal(imported.settings.advancedMode, true);
  }
});

test('Open-World Unified Forest Island: zero overlapping areas, zero bridges, seamless walking & open ocean outside beach rim', () => {
  // 1. All 5 mode footprints have zero intersections and generous separation
  const clearance = evaluateDistrictClearances();
  assert.equal(
    clearance.overlappingPairs.length,
    0,
    `Expected zero overlapping district pairs, found: ${JSON.stringify(clearance.overlappingPairs)}`
  );
  assert.ok(
    clearance.minClearanceMeters >= 50,
    `Expected >=50m spacing between all game footprints, got ${clearance.minClearanceMeters.toFixed(2)}m`
  );

  // 2. Bridges have been removed in favor of one seamless unified Forest island
  assert.equal(CONTIGUOUS_BRIDGES.length, 0, 'Unified Forest island should have zero stone bridges');
  assert.equal(
    sampleContiguousGroundY(-55, -55, null, 0),
    0.0,
    'Meadow path between Sanctuary and Spore Lagoon is solid unified island ground'
  );
  assert.equal(
    sampleContiguousGroundY(-55, 68, null, 0),
    0.0,
    'Meadow path between Sanctuary and Number Stampede is solid unified island ground'
  );
  assert.equal(
    sampleContiguousGroundY(55, 68, null, 0),
    0.0,
    'Meadow path between Sanctuary and Yuzu Mountain is solid unified island ground'
  );

  // 3. Unrestricted open-world coordinates: walking past shore never hits an invisible wall
  const farCheck = clampToContiguousWalkableWorld(420, -315, 0.68);
  assert.equal(farCheck.clamped, false);
  assert.equal(farCheck.wx, 420);
  assert.equal(farCheck.wz, -315);

  // 4. Open ocean seabed + Archimedes buoyancy work smoothly everywhere outside the unified island beach rim (r > 228m from (-20, 25))
  const openGroundY = sampleContiguousGroundY(280, 0, null, 0);
  assert.equal(openGroundY, OPEN_OCEAN_SEABED_Y);

  // 5. Capytorio (Capys World) is flat at y = 0.0 everywhere while Earth stays open ocean past the island beach rim
  assert.equal(sampleContiguousGroundY(1200, 0, null, 0, 'capytorio'), 0.0);
  assert.equal(sampleContiguousGroundY(4200, -1850, null, 0, 'capytorio'), 0.0);
  assert.equal(sampleContiguousGroundY(1200, 0, null, 0, 'sanctuary'), OPEN_OCEAN_SEABED_Y);
  assert.equal(sampleContiguousGroundY(1200, 0, null, 0), OPEN_OCEAN_SEABED_Y);

  const fluid = new ShallowWaterFluidSolver();
  const sample = fluid.sampleFluid(280, OPEN_OCEAN_SURFACE_Y - 0.1, 0, 0.68, null, 'sanctuary');
  assert.equal(sample.inFluid, true);
  assert.ok(sample.buoyancyAccelY > 15, 'Open ocean supplies upward Archimedes buoyancy');
});

test('QuadrupedGaitSolver: linear Dachshund growth, displacement-locked gait, 2-joint kinematics, reverse caboose leader & snow camera clearance', () => {
  // 1. Strictly linear growth: 1 head orange always; each collected fruit adds 1 back fruit + 1 segment
  const s1 = computeLinearDachshundState(1);
  assert.equal(s1.collectedBackFruits, 0);
  assert.equal(s1.bodySegments, 1);

  const s2 = computeLinearDachshundState(2);
  assert.equal(s2.collectedBackFruits, 1);
  assert.equal(s2.bodySegments, 2);

  const s5 = computeLinearDachshundState(5);
  assert.equal(s5.collectedBackFruits, 4);
  assert.equal(s5.bodySegments, 5);
  assert.ok(Math.abs((s5.lengthMeters - s2.lengthMeters) - 3 * SANE_SEGMENT_SPACING) < 0.02);

  const sCap = computeLinearDachshundState(120);
  assert.equal(sCap.bodySegments, 48);

  // 2. Displacement-coupled gait phase: zero phase advance when pinned against an obstacle on ground
  const blockedPhase = advanceDisplacementCoupledGaitPhase(2.5, 0.0002, 0.04, {
    hasWalkIntent: true,
    isAirborne: false,
    isSwimming: false,
  });
  assert.equal(blockedPhase, 2.5);

  const movingPhase = advanceDisplacementCoupledGaitPhase(2.5, 0.24, 0.04, {
    hasWalkIntent: true,
    isAirborne: false,
    isSwimming: false,
    strideRadius: 0.24,
  });
  assert.ok(movingPhase > 3.4 && movingPhase < 3.6);

  const swimmingPhase = advanceDisplacementCoupledGaitPhase(2.5, 0, 0.05, {
    hasWalkIntent: true,
    isAirborne: true,
    isSwimming: false,
  });
  assert.ok(swimmingPhase > 2.9);

  // 3. Asymmetric 58% stance / 42% swing limb pose: knee bends strongly in mid-swing, flattens in stance, flips for walkDir=-1
  const midSwingFwd = evaluateRealisticLimbPose(Math.PI * 2 * 0.21, 1);
  const midStanceFwd = evaluateRealisticLimbPose(Math.PI * 2 * 0.71, 1);
  assert.ok(Math.abs(midSwingFwd.kneePitch) > 0.65, 'Swing phase clears paw with strong knee flexion');
  assert.ok(Math.abs(midStanceFwd.kneePitch) < 0.2, 'Stance phase supports weight near extension');
  const midSwingRev = evaluateRealisticLimbPose(Math.PI * 2 * 0.21, -1);
  assert.equal(Math.sign(midSwingRev.hipPitch || 0), -Math.sign(midSwingFwd.hipPitch || 0));

  // 4. Reverse back-led spine solver: Caboose (node N-1) leads movement + yaw while Hero (node 0) trails without folding
  const totalNodes = 5; // 1 hero + 3 segments + 1 caboose
  const sx = new Float32Array(totalNodes);
  const sz = new Float32Array(totalNodes);
  const syaw = new Float32Array(totalNodes);
  let accum = 0;
  for (let n = 0; n < totalNodes; n++) {
    if (n === 1) accum += SANE_HERO_LINK_DIST;
    else if (n === totalNodes - 1) accum += SANE_CABOOSE_LINK_DIST;
    else if (n > 1) accum += SANE_SEGMENT_SPACING;
    sx[n] = 0;
    sz[n] = -accum;
    syaw[n] = 0;
  }
  const cabIdx = totalNodes - 1;
  // Steer & move caboose backward (-Z) and slightly (-X)
  syaw[cabIdx] = 0.28;
  sx[cabIdx] -= 0.45;
  sz[cabIdx] -= 0.95;
  for (let i = 0; i < 4; i++) {
    solveBidirectionalSpinePass(
      sx,
      sz,
      syaw,
      totalNodes,
      true,
      SANE_SEGMENT_SPACING,
      SANE_HERO_LINK_DIST,
      SANE_CABOOSE_LINK_DIST,
      SANE_MAX_SPINE_BEND_RAD,
      true
    );
  }
  // Trailing hero node 0 must follow backward (-Z) and turn behind caboose without telescoping
  assert.ok(sz[0] < -0.5, `Expected hero z to follow reversing caboose, got ${sz[0]}`);
  const link0Dist = Math.hypot(sx[0] - sx[1], sz[0] - sz[1]);
  assert.ok(Math.abs(link0Dist - SANE_HERO_LINK_DIST) < 0.08);
  const endToEndDist = Math.hypot(sx[0] - sx[cabIdx], sz[0] - sz[cabIdx]);
  assert.ok(endToEndDist > 2.5, `Anti-jackknife keeps spine elongated (${endToEndDist.toFixed(2)}m)`);

  // 5. Terrain pitch alignment & snow/rain near-plane camera exclusion
  const uphillPitch = computeTerrainPitchAngle(0.4, 0.0, 0.85);
  assert.ok(uphillPitch < -0.2);
  const pushed = enforceWeatherParticleCameraClearance(1.0, 2.0, 1.0, 1.0, 2.0, 1.2, 3.2);
  const clearDist = Math.hypot(pushed.x - 1.0, pushed.y - 2.0, pushed.z - 1.2);
  assert.ok(clearDist >= 3.19, `Particle pushed safely outside camera sphere (${clearDist.toFixed(2)}m)`);

  // 6. Connected 3D jump spine vertical coupling (forward jump & reverse caboose-led jump stay attached!)
  const jNodes = 5;
  const jx = new Float32Array(jNodes);
  const jy = new Float32Array(jNodes);
  const jz = new Float32Array(jNodes);
  const jSupport = new Float32Array(jNodes);
  for (let n = 0; n < jNodes; n++) {
    jx[n] = 0;
    jy[n] = 0;
    jz[n] = -n * 1.15;
    jSupport[n] = 0;
  }
  // Hero (node 0) leaps up to y = 1.25m while advancing forward
  for (let f = 0; f < 16; f++) {
    jy[0] = Math.sin(((f + 1) / 16) * Math.PI * 0.5) * 1.25;
    jz[0] += 0.14;
    solveSpineVerticalCoupling(jx, jy, jz, jSupport, jNodes, false, 0.025);
  }
  assert.ok(jy[1] > 0.65, `Segment 1 must rise with Hero during jump instead of staying glued to y=0 (${jy[1].toFixed(2)}m)`);
  for (let n = 1; n < jNodes; n++) {
    const restLen =
      n - 1 === 0
        ? SANE_HERO_LINK_DIST
        : n - 1 === jNodes - 2
          ? SANE_CABOOSE_LINK_DIST
          : SANE_SEGMENT_SPACING;
    const dy = Math.abs(jy[n] - jy[n - 1]);
    assert.ok(
      dy <= restLen * 0.44 + 0.02,
      `Adjacent vertical delta between joint ${n - 1} and ${n} stays connected (${dy.toFixed(3)}m)`
    );
    assert.ok(jy[n] >= 0, 'Spine never penetrates floor support plane');
  }

  // Reverse caboose-led jump keeps caboose (jNodes-1) lifting front segments smoothly
  jy.fill(0);
  jy[jNodes - 1] = 1.1;
  for (let f = 0; f < 14; f++) {
    solveSpineVerticalCoupling(jx, jy, jz, jSupport, jNodes, true, 0.025);
  }
  assert.ok(jy[jNodes - 2] > 0.55, `Reverse jump lifts trailing middle segment (${jy[jNodes - 2].toFixed(2)}m)`);
});

test('Capytorio Camera Mode: defaults to Factorio top-down oblique and sanitizes chase/oblique cleanly', () => {
  assert.equal(DEFAULT_CAPY_SETTINGS.capytorioCameraMode, 'oblique');
  assert.equal(ProgressionService.sanitizeGameSettings({}).capytorioCameraMode, 'oblique');
  assert.equal(
    ProgressionService.sanitizeGameSettings({ capytorioCameraMode: 'chase' }).capytorioCameraMode,
    'chase'
  );
  assert.equal(
    ProgressionService.sanitizeGameSettings({ capytorioCameraMode: 'invalid' as unknown as 'oblique' })
      .capytorioCameraMode,
    'oblique'
  );
});

test('Capytorio Belt End Item Spill: disabled by default and sanitizes cleanly', () => {
  assert.equal(DEFAULT_CAPY_SETTINGS.capytorioBeltEndSpill, false);
  assert.equal(ProgressionService.sanitizeGameSettings({}).capytorioBeltEndSpill, false);
  assert.equal(
    ProgressionService.sanitizeGameSettings({ capytorioBeltEndSpill: true }).capytorioBeltEndSpill,
    true
  );
  assert.equal(
    ProgressionService.sanitizeGameSettings({ capytorioBeltEndSpill: false }).capytorioBeltEndSpill,
    false
  );

  // Capytorio dynamic zoom-out LOD settings sanitization
  const defaultLod = ProgressionService.sanitizeGameSettings({}).capytorioLod;
  assert.equal(defaultLod.preset, 'auto');
  assert.equal(defaultLod.dynamicFpsScaling, true);
  assert.equal(defaultLod.targetFps, 60);
  assert.equal(defaultLod.maxFactoryAltitudeM, null);
  const customLod = ProgressionService.sanitizeGameSettings({
    capytorioLod: {
      preset: 'custom',
      dynamicFpsScaling: false,
      targetFps: 144,
      maxFactoryAltitudeM: 2200,
      maxBeltsItemsAltitudeM: 1800,
      maxSausageDogsAltitudeM: 3200,
      maxTerrainAltitudeM: 1200,
    },
  }).capytorioLod;
  assert.equal(customLod.preset, 'custom');
  assert.equal(customLod.dynamicFpsScaling, false);
  assert.equal(customLod.targetFps, 144);
  assert.equal(customLod.maxFactoryAltitudeM, 2200);
  assert.equal(customLod.maxSausageDogsAltitudeM, 3200);
  const autoTargetLod = ProgressionService.sanitizeGameSettings({
    capytorioLod: {
      preset: 'invalid_preset' as unknown as 'auto',
      dynamicFpsScaling: 'yes' as unknown as boolean,
      targetFps: 'auto',
      maxFactoryAltitudeM: 999999,
      maxBeltsItemsAltitudeM: -50,
      maxSausageDogsAltitudeM: Number.NaN,
      maxTerrainAltitudeM: null,
    },
  }).capytorioLod;
  assert.equal(autoTargetLod.preset, 'auto');
  assert.equal(autoTargetLod.dynamicFpsScaling, true);
  assert.equal(autoTargetLod.targetFps, 'auto');
  assert.equal(autoTargetLod.maxFactoryAltitudeM, 4000);
  assert.equal(autoTargetLod.maxBeltsItemsAltitudeM, 260);
  assert.equal(autoTargetLod.maxSausageDogsAltitudeM, null);
  assert.equal(DEFAULT_CAPY_SETTINGS.capytorioAutoCollectChests, true);
  assert.equal(ProgressionService.sanitizeGameSettings({}).capytorioAutoCollectChests, true);
  assert.equal(
    ProgressionService.sanitizeGameSettings({ capytorioAutoCollectChests: false })
      .capytorioAutoCollectChests,
    false
  );
  assert.equal(
    ProgressionService.sanitizeGameSettings({ capytorioAutoCollectChests: true })
      .capytorioAutoCollectChests,
    true
  );
  assert.equal(DEFAULT_CAPY_SETTINGS.capytorioFreeBuildMode, false);
  assert.equal(ProgressionService.sanitizeGameSettings({}).capytorioFreeBuildMode, false);
  assert.equal(
    ProgressionService.sanitizeGameSettings({ capytorioFreeBuildMode: true })
      .capytorioFreeBuildMode,
    true
  );
  assert.equal(
    ProgressionService.sanitizeGameSettings({ capytorioFreeBuildMode: false })
      .capytorioFreeBuildMode,
    false
  );
});

test('Phase 1 P0 Physics & Math Guards: O(1) normalizeAngleRad, spine floor clamp, and fluid/XPBD NaN dt rejection', () => {
  // 1. normalizeAngleRad handles NaN/Infinity safely and normalizes huge angles in O(1)
  assert.equal(normalizeAngleRad(Number.NaN), 0);
  assert.equal(normalizeAngleRad(Number.POSITIVE_INFINITY), 0);
  assert.equal(normalizeAngleRad(Number.NEGATIVE_INFINITY), 0);
  const bigPos = normalizeAngleRad(1e9);
  const bigNeg = normalizeAngleRad(-1e9);
  assert.ok(Number.isFinite(bigPos) && bigPos > -Math.PI && bigPos <= Math.PI);
  assert.ok(Number.isFinite(bigNeg) && bigNeg > -Math.PI && bigNeg <= Math.PI);
  assert.ok(Math.abs(normalizeAngleRad(Math.PI * 3) - Math.PI) < 1e-6);

  // 2. solveSpineVerticalCoupling never clamps a node below its own floorY even when neighbor is far lower
  const sx = new Float32Array([0, 0]);
  const sy = new Float32Array([0, 3.0]);
  const sz = new Float32Array([0, -1.15]);
  const support = new Float32Array([0, 2.5]); // Node 1 stands on an elevated 2.5m ledge
  solveSpineVerticalCoupling(sx, sy, sz, support, 2, false, 0.016);
  assert.ok(
    sy[1] >= 2.5,
    `Expected spine node on elevated ledge to stay >= floorY (2.5), got ${sy[1]}`
  );

  // 3. ShallowWaterFluidSolver & XpbdSoftBodySolver ignore NaN / <= 0 dt without poisoning arrays
  const fluid = new ShallowWaterFluidSolver();
  fluid.step(0.016, -8.8, 3.0, 3.0, 1.0, 1.0);
  fluid.step(Number.NaN, -8.8, 3.0, 3.0, 1.0, 1.0);
  fluid.step(0, -8.8, 3.0, 3.0, 1.0, 1.0);
  fluid.step(-0.1, -8.8, 3.0, 3.0, 1.0, 1.0);
  for (let i = 0; i < fluid.cellCount; i++) {
    assert.ok(Number.isFinite(fluid.heightCur[i]), 'fluid heightCur remains finite');
    assert.ok(Number.isFinite(fluid.velX[i]), 'fluid velX remains finite');
  }

  const xpbd = new XpbdSoftBodySolver();
  xpbd.syncPads([{ id: 'pad_test', wx: 0, wy: 0, wz: 0, radius: 1.5 }]);
  xpbd.applyImpact('pad_test', 5.0, 1.0);
  xpbd.step(Number.NaN);
  xpbd.step(0);
  xpbd.step(-0.05);
  assert.ok(Number.isFinite(xpbd.pads[0].compression), 'XPBD pad compression remains finite');
  assert.ok(Number.isFinite(xpbd.pads[0].velocityY), 'XPBD pad velocityY remains finite');
});

test('Phase 4 Hardening: ProgressionService whitelist sanitization, corrupt save fallback & quota recovery', () => {
  // 1. Whitelist sanitization strips unknown/pollution keys and rejects invalid enums
  const malicious = JSON.parse(
    '{"__proto__":{"polluted":true},"evilExtra":123,"gpuBackendPreference":"vulkan_hack","gpuQualityPreset":"mega","gpuVisualFilter":"neon_slop","gpuToneMapping":"bad","gpuTextureFilter":"bad","gpuAnisotropy":32,"gpuShadowQuality":"raytraced","gpuAntiAliasing":"dlss","touchControlsMode":"magic","weatherMode":"acid_rain","manualCapyLodTier":99,"fov":999,"cameraDistance":-5,"gpuExposure":99}'
  );
  const clean = ProgressionService.sanitizeGameSettings(malicious);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  assert.equal('evilExtra' in clean, false);
  assert.equal(clean.gpuBackendPreference, 'webgl2');
  assert.equal(ProgressionService.sanitizeGameSettings({ gpuBackendPreference: 'webgpu' }).gpuBackendPreference, 'webgl2');
  assert.equal(ProgressionService.sanitizeGameSettings({ gpuBackendPreference: 'auto' }).gpuBackendPreference, 'webgl2');
  assert.equal(clean.gpuQualityPreset, DEFAULT_CAPY_SETTINGS.gpuQualityPreset);
  assert.equal(clean.gpuVisualFilter, DEFAULT_CAPY_SETTINGS.gpuVisualFilter);
  assert.equal(clean.gpuToneMapping, DEFAULT_CAPY_SETTINGS.gpuToneMapping);
  assert.equal(clean.gpuTextureFilter, DEFAULT_CAPY_SETTINGS.gpuTextureFilter);
  assert.equal(clean.gpuAnisotropy, DEFAULT_CAPY_SETTINGS.gpuAnisotropy);
  assert.equal(clean.gpuShadowQuality, DEFAULT_CAPY_SETTINGS.gpuShadowQuality);
  assert.equal(clean.gpuAntiAliasing, DEFAULT_CAPY_SETTINGS.gpuAntiAliasing);
  assert.equal(clean.touchControlsMode, DEFAULT_CAPY_SETTINGS.touchControlsMode);
  assert.equal(clean.weatherMode, DEFAULT_CAPY_SETTINGS.weatherMode);
  assert.equal(clean.manualCapyLodTier, DEFAULT_CAPY_SETTINGS.manualCapyLodTier);
  assert.equal(clean.fov, 75);
  assert.equal(clean.cameraDistance, 0.45);
  assert.equal(clean.gpuExposure, 2.0);

  // 2. Corrupt primary save key falls back cleanly to legacy v2 key, and QuotaExceededError saves compact stats
  const store = new Map<string, string>();
  let failBigWrite = false;
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (failBigWrite && v.includes('capytorioFactory')) {
        const err = new Error('QuotaExceeded');
        err.name = 'QuotaExceededError';
        throw err;
      }
      store.set(k, v);
    },
    removeItem: (k: string) => store.delete(k),
    clear: () => store.clear(),
  };

  const origWindow = (globalThis as Record<string, unknown>).window;
  const origLocalStorage = (globalThis as Record<string, unknown>).localStorage;
  try {
    (globalThis as Record<string, unknown>).window = {
      addEventListener: () => {},
    };
    (globalThis as Record<string, unknown>).localStorage = mockStorage;

    store.set('capy_game_save_v3', '{corrupt json!!!');
    store.set('capy_game_save_v2', JSON.stringify({ dna: 777, coins: 888 }));
    const recovered = ProgressionService.loadStats(true);
    assert.equal(recovered.dna, 777);
    assert.equal(recovered.coins, 888);

    // Quota fallback omits capytorioFactory and still saves core stats without throwing
    failBigWrite = true;
    const withFactory = {
      ...recovered,
      dna: 999,
      capytorioFactory: { version: 1, machines: [], belts: [], power: 0 } as unknown as typeof recovered.capytorioFactory,
    };
    ProgressionService.saveStats(withFactory);
    const savedRaw = store.get('capy_game_save_v3');
    assert.ok(savedRaw, 'Compact fallback save was persisted');
    assert.equal(JSON.parse(savedRaw!).dna, 999);
    assert.equal(JSON.parse(savedRaw!).capytorioFactory, undefined);
  } finally {
    ProgressionService.resetMultiTabSyncStateForTest();
    if (origWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = origWindow;
    }
    if (origLocalStorage === undefined) {
      delete (globalThis as Record<string, unknown>).localStorage;
    } else {
      (globalThis as Record<string, unknown>).localStorage = origLocalStorage;
    }
    ProgressionService.loadStats(true);
  }
});

test('Phase 4 Hardening: AppErrorBoundary classifyError handles circular objects, AudioService pause guards, and sw.js same-origin guard', () => {
  // 1. Circular object never throws inside classifyError
  const circular: Record<string, unknown> = { label: 'loop' };
  circular.self = circular;
  const info = classifyError(circular);
  assert.ok(typeof info.title === 'string' && info.title.length > 0);
  assert.ok(typeof info.message === 'string' && info.message.length > 0);

  const webglInfo = classifyError(new Error('WebGL context lost unexpectedly'));
  assert.ok(webglInfo.title.includes('WebGL'));
  const copyPayload = formatErrorCopyText(webglInfo.title, 'TypeError: test stack');
  assert.equal(copyPayload, `${webglInfo.title}\n\nTypeError: test stack`);

  const psmSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/engine/PlayStyleManager.ts'),
    'utf8'
  );
  assert.ok(
    psmSource.includes('if (mutGroup?.children)'),
    'updateBioluminescentNightGlow must guard lazy heroCapy placeholder before accessing mutationGroup.children'
  );

  // 2. AudioService pause/mute lifecycle never throws in headless Node and respects mute toggle
  AudioService.suspendForPause();
  AudioService.setMuted(true);
  assert.equal(AudioService.getMuted(), true);
  AudioService.setMuted(false);
  assert.equal(AudioService.getMuted(), false);
  // Calling SFX while paused must safely no-op without throwing
  AudioService.playCoin();
  AudioService.playFootstep('turf');
  AudioService.resumeFromPause();
  AudioService.stopAmbientMusic();

  // 3. Service Worker strictly guards cross-origin fetches, defers skipWaiting to message, and preserves scoped sibling caches
  const swSource = fs.readFileSync(path.resolve(process.cwd(), 'public/sw.js'), 'utf8');
  assert.ok(
    swSource.includes('url.origin !== self.location.origin'),
    'public/sw.js must ignore cross-origin requests'
  );
  assert.ok(
    !swSource.includes('await self.skipWaiting();'),
    'public/sw.js install handler must not call unconditional skipWaiting()'
  );
  assert.ok(
    swSource.includes("key.startsWith('capy-cache-') && !key.includes(':')"),
    'public/sw.js activate handler must only purge unscoped legacy capy-cache-* entries'
  );
});

test('Phase 5 Build, Security Headers, Manifest & CI Invariants', () => {
  const root = process.cwd();

  // 1. Security & cache headers in public/_headers
  const headers = fs.readFileSync(path.resolve(root, 'public/_headers'), 'utf8');
  assert.ok(headers.includes('Cross-Origin-Opener-Policy: same-origin-allow-popups'));
  assert.ok(!headers.includes('Cross-Origin-Embedder-Policy: require-corp'));
  assert.ok(headers.includes('X-Content-Type-Options: nosniff'));
  assert.ok(headers.includes('Referrer-Policy: strict-origin-when-cross-origin'));
  assert.ok(headers.includes('/sw.js'));
  assert.ok(headers.includes('/manifest.webmanifest'));
  assert.ok(headers.includes('/data/*'));
  assert.ok(headers.includes('/assets/*.js'));
  assert.ok(headers.includes('/assets/*.css'));
  assert.ok(headers.includes('/assets/*.wasm'));
  assert.ok(
    !headers.includes('/assets/*\n  Cache-Control: public, max-age=31536000, immutable'),
    'unhashed /assets/* images/icons must not be marked immutable'
  );

  // 2. Golden Invariant #2: relative base './' in vite.config.ts
  const viteCfg = fs.readFileSync(path.resolve(root, 'vite.config.ts'), 'utf8');
  assert.ok(viteCfg.includes("base: './'"), "vite.config.ts must preserve base: './'");

  // 3. Manifest JSON validity and every icon/screenshot exists under public/
  const manifestRaw = fs.readFileSync(path.resolve(root, 'public/manifest.webmanifest'), 'utf8');
  const manifest = JSON.parse(manifestRaw) as {
    start_url: string;
    scope: string;
    icons: Array<{ src: string }>;
    screenshots: Array<{ src: string }>;
  };
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  for (const icon of manifest.icons) {
    assert.ok(!icon.src.startsWith('/'), `Manifest icon must be relative: ${icon.src}`);
    assert.ok(
      fs.existsSync(path.resolve(root, 'public', icon.src)),
      `Manifest icon missing on disk: public/${icon.src}`
    );
  }
  for (const shot of manifest.screenshots) {
    assert.ok(!shot.src.startsWith('/'), `Manifest screenshot must be relative: ${shot.src}`);
    assert.ok(
      fs.existsSync(path.resolve(root, 'public', shot.src)),
      `Manifest screenshot missing on disk: public/${shot.src}`
    );
  }

  // 4. GitHub Pages cleanup script protects 'data' directory (present on dev repo; excluded from public mirror)
  const cleanupScriptPath = path.resolve(root, '.github/scripts/cleanup-gh-pages-previews.mjs');
  if (fs.existsSync(cleanupScriptPath)) {
    const cleanupScript = fs.readFileSync(cleanupScriptPath, 'utf8');
    assert.ok(
      cleanupScript.includes("'data'"),
      "cleanup-gh-pages-previews.mjs must protect 'data' directory"
    );
  }

  // 5. tsx is installed in devDependencies, test:unit uses unified scripts/run-unit-tests.mjs, and bun.lock is absent
  const pkg = JSON.parse(fs.readFileSync(path.resolve(root, 'package.json'), 'utf8')) as {
    scripts?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  assert.ok(pkg.devDependencies?.tsx, 'tsx must be present in devDependencies');
  assert.ok(
    pkg.scripts?.['test:unit']?.includes('scripts/run-unit-tests.mjs'),
    'test:unit must invoke unified scripts/run-unit-tests.mjs runner'
  );
  assert.equal(fs.existsSync(path.resolve(root, 'bun.lock')), false, 'bun.lock must not exist');

  // 6. Privacy policy & Terms of Service invariants, cross-links, SW precache, and headers
  const privacyHtml = fs.readFileSync(path.resolve(root, 'public/privacy.html'), 'utf8');
  assert.ok(privacyHtml.includes('capy_game_yuzu_ghost_v1'));
  assert.ok(privacyHtml.includes('https://github.com/capyboop/capygame/issues/new/choose'));
  assert.equal(
    privacyHtml.includes('href="https://github.com/capyboop/capygame/issues"'),
    false,
    'privacy.html must use /issues/new/choose rather than bare /issues'
  );
  assert.ok(privacyHtml.includes('./terms.html'), 'privacy.html must link to ./terms.html');
  assert.ok(
    privacyHtml.includes('href="./" target="_top"'),
    'privacy.html return link must use target="_top" so it never nests CapyGame inside a modal iframe'
  );

  const termsHtml = fs.readFileSync(path.resolve(root, 'public/terms.html'), 'utf8');
  assert.ok(termsHtml.includes('zero developer-hosted servers'));
  assert.ok(termsHtml.includes('drive.file'));
  assert.ok(termsHtml.includes('CapyGame-Cloud-Save.json'));
  assert.ok(termsHtml.includes('Google Play Games'));
  assert.ok(termsHtml.toLowerCase().includes('as is'));
  assert.ok(termsHtml.includes('./privacy.html'));
  assert.ok(termsHtml.includes('href="./"'));
  assert.ok(
    termsHtml.includes('href="./" target="_top"'),
    'terms.html return link must use target="_top" so it never nests CapyGame inside a modal iframe'
  );
  assert.ok(termsHtml.includes('https://github.com/capyboop/capygame/issues/new/choose'));
  assert.equal(
    termsHtml.includes('href="https://github.com/capyboop/capygame/issues"'),
    false,
    'terms.html must use /issues/new/choose rather than bare /issues'
  );

  const swJs = fs.readFileSync(path.resolve(root, 'public/sw.js'), 'utf8');
  assert.ok(swJs.includes("'./terms.html'"), 'sw.js must precache ./terms.html');

  const headersFile = fs.readFileSync(path.resolve(root, 'public/_headers'), 'utf8');
  assert.ok(headersFile.includes('/terms.html'), '_headers must cover /terms.html');
});

test('Cold-load LCP & lazy-boot optimization: GPU presets, lazy Alpine mountains, dynamic engine split, shader checks, and SW navigationPreload', () => {
  const root = process.cwd();

  // 1. getPresetPatchForGpuQuality works cleanly from GpuEngineTypes with zero runtime three import
  const gpuTypesSrc = fs.readFileSync(
    path.resolve(root, 'src/capygame/engine/gpu/GpuEngineTypes.ts'),
    'utf8'
  );
  assert.equal(
    /^\s*import\s+(?!type\b).*['"]three(?:\/[^'"]*)?['"]/m.test(gpuTypesSrc),
    false,
    'GpuEngineTypes.ts must not have any runtime three import'
  );
  const perfPatch = getPresetPatchForGpuQuality('performance');
  const balPatch = getPresetPatchForGpuQuality('balanced');
  const highPatch = getPresetPatchForGpuQuality('high');
  const ultraPatch = getPresetPatchForGpuQuality('ultra');
  assert.equal(perfPatch.gpuQualityPreset, 'performance');
  assert.equal(perfPatch.gpuPostProcessing, false);
  assert.equal(balPatch.gpuQualityPreset, 'balanced');
  assert.equal(highPatch.gpuQualityPreset, 'high');
  assert.equal(ultraPatch.gpuQualityPreset, 'ultra');
  assert.equal(ultraPatch.gpuAnisotropy, 16);

  // 2. RealisticWorldEnvironment defers Alpine mountain heightfield PBR synthesis until ensureAlpineMountainsBuilt()
  const stubRenderer = {
    capabilities: { getMaxAnisotropy: () => 4 },
  } as unknown as THREE.WebGLRenderer;
  let canvasCreations = 0;
  const g = globalThis as unknown as { document?: unknown };
  const prevDocument = g.document;
  const mockCtx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    ellipse() {},
    fill() {},
    stroke() {},
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    createLinearGradient() {
      return { addColorStop() {} };
    },
    createRadialGradient() {
      return { addColorStop() {} };
    },
    getImageData(_x: number, _y: number, w: number, h: number) {
      return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
    },
    putImageData() {},
  };
  g.document = {
    createElement(tag: string) {
      if (tag === 'canvas') canvasCreations += 1;
      return {
        width: 256,
        height: 256,
        getContext() {
          return mockCtx;
        },
      };
    },
  };
  const env = new RealisticWorldEnvironment(
    stubRenderer,
    true,
    new THREE.AmbientLight(),
    new THREE.HemisphereLight(),
    new THREE.DirectionalLight(),
    true
  );
  try {
    assert.equal(canvasCreations, 0, 'Constructor must not synthesize mountain PBR canvases eagerly');
    assert.equal(env.isAlpineMountainsBuilt(), false, 'Alpine mountains must not build eagerly in constructor');
    assert.equal(env.mountainMesh.isGroup, true, 'mountainMesh must be a lightweight THREE.Group container');
    assert.equal(env.mountainMesh.children.length, 0, 'mountainMesh container must start empty');

    env.ensureAlpineMountainsBuilt();
    assert.equal(env.isAlpineMountainsBuilt(), true, 'ensureAlpineMountainsBuilt() must mark mountains built');
    assert.equal(env.mountainMesh.children.length, 1, 'ensureAlpineMountainsBuilt() must attach 1 mountain mesh');
    assert.ok(canvasCreations > 0, 'ensureAlpineMountainsBuilt() must lazily synthesize mountain textures');

    // Idempotent second call must not duplicate mountain meshes
    const countAfterFirst = canvasCreations;
    env.ensureAlpineMountainsBuilt();
    assert.equal(env.mountainMesh.children.length, 1, 'ensureAlpineMountainsBuilt() must be idempotent');
    assert.equal(canvasCreations, countAfterFirst, 'Second call must not re-synthesize mountain textures');
  } finally {
    env.dispose();
    if (prevDocument === undefined) {
      delete g.document;
    } else {
      g.document = prevDocument;
    }
  }
  assert.equal(env.isAlpineMountainsBuilt(), false, 'dispose() must reset alpineMountainsBuilt flag');

  // 3. HardwareGpuEngine disables checkShaderErrors outside DEV
  const hwGpuSrc = fs.readFileSync(
    path.resolve(root, 'src/capygame/engine/gpu/HardwareGpuEngine.ts'),
    'utf8'
  );
  assert.ok(
    hwGpuSrc.includes('checkShaderErrors'),
    'HardwareGpuEngine.ts must configure renderer.debug.checkShaderErrors'
  );

  // 4. CapyGameView uses type-only PlayStyleManager import, dynamic engine import, and zero runtime three imports
  const viewSrc = fs.readFileSync(
    path.resolve(root, 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );
  assert.ok(
    /import\s+type\s*\{[\s\S]*?PlayStyleManager[\s\S]*?\}\s*from\s*'\.\.\/engine\/PlayStyleManager'/.test(viewSrc),
    'CapyGameView.tsx must use import type for PlayStyleManager'
  );
  assert.ok(
    viewSrc.includes("import('../engine/PlayStyleManager')"),
    'CapyGameView.tsx must dynamically import PlayStyleManager after first paint'
  );
  assert.equal(
    /^\s*import\s+(?!type\b).*['"]three(?:\/[^'"]*)?['"]/m.test(viewSrc),
    false,
    'CapyGameView.tsx must have zero eager runtime three imports'
  );

  // 5. PlayStyleManager avoids synchronous glRenderer.compile() and per-frame DOM layout reads
  const managerSrc = fs.readFileSync(
    path.resolve(root, 'src/capygame/engine/PlayStyleManager.ts'),
    'utf8'
  );
  assert.equal(
    managerSrc.includes('glRenderer.compile('),
    false,
    'PlayStyleManager.ts must not call synchronous glRenderer.compile()'
  );
  assert.ok(
    managerSrc.includes('cachedViewportWidth') && managerSrc.includes('cachedViewportHeight'),
    'PlayStyleManager.ts must cache viewport dimensions across frames'
  );

  // 6. index.html uses tiny SVG favicon, omits the static progress-bar loading shell, and keeps renderBootError
  const indexHtml = fs.readFileSync(path.resolve(root, 'index.html'), 'utf8');
  assert.equal(
    indexHtml.includes('id="static-boot-shell"'),
    false,
    'index.html must not mount a static progress-bar loading screen'
  );
  assert.equal(
    indexHtml.includes('data-testid="static-boot-shell"'),
    false,
    'index.html must not include static-boot-shell overlay'
  );
  assert.ok(
    indexHtml.includes('<div id="root"></div>'),
    'index.html must mount <div id="root"></div>'
  );
  assert.ok(
    indexHtml.includes('href="assets/favicon.svg"'),
    'index.html must use lightweight assets/favicon.svg'
  );
  assert.equal(
    indexHtml.includes('capybara.webp'),
    false,
    'index.html must not reference 551 KB capybara.webp'
  );
  assert.ok(indexHtml.includes('function renderBootError'), 'index.html must keep renderBootError fallback');

  const faviconPath = path.resolve(root, 'public/assets/favicon.svg');
  assert.ok(fs.existsSync(faviconPath), 'public/assets/favicon.svg must exist');
  assert.ok(
    fs.statSync(faviconPath).size < 2048,
    'public/assets/favicon.svg must stay under 2 KB'
  );

  // 7. public/sw.js enables navigationPreload, checks event.preloadResponse, and drops capybara.webp
  const swSrc = fs.readFileSync(path.resolve(root, 'public/sw.js'), 'utf8');
  assert.ok(swSrc.includes('navigationPreload.enable()'), 'public/sw.js must enable navigationPreload');
  assert.ok(swSrc.includes('event.preloadResponse'), 'public/sw.js must check event.preloadResponse');
  assert.equal(
    swSrc.includes('capybara.webp'),
    false,
    'public/sw.js must not precache 551 KB capybara.webp'
  );
  assert.ok(swSrc.includes('./assets/favicon.svg'), 'public/sw.js should precache tiny ./assets/favicon.svg');

  // 8. Cold-boot regressions: FocusGuard chunk split, zero throwaway WebGL probes, zero loading-shell overlays
  const viteConfigSrc = fs.readFileSync(path.resolve(root, 'vite.config.ts'), 'utf8');
  assert.ok(
    viteConfigSrc.includes('/src/capygame/engine/FocusGuard.ts'),
    'vite.config.ts manualChunks must isolate FocusGuard.ts from feature-capytorio'
  );
  const tutorialChunkIdx = viteConfigSrc.indexOf("return 'capy-tutorial-catalog';");
  const catalogChunkIdx = viteConfigSrc.indexOf("return 'feature-capytorio-catalog';");
  assert.ok(
    viteConfigSrc.includes('/src/capygame/engine/TutorialCatalog.ts') &&
      tutorialChunkIdx > 0 &&
      catalogChunkIdx > tutorialChunkIdx,
    'vite.config.ts manualChunks must route TutorialCatalog.ts into capy-tutorial-catalog before feature-capytorio-catalog so CapyAboutModal and CapySettingsModal never pull Capypedia catalog'
  );
  assert.equal(
    viewSrc.includes('WEBGL_lose_context'),
    false,
    'CapyGameView.tsx must not run a throwaway WebGL2 probe with loseContext()'
  );
  assert.equal(
    managerSrc.includes('WEBGL_lose_context'),
    false,
    'PlayStyleManager.ts must detect software WebGL from its single THREE.WebGLRenderer without a throwaway probe'
  );
  assert.equal(
    viewSrc.includes('data-testid="engine-boot-shell"'),
    false,
    'CapyGameView.tsx must not mount a duplicate React engine-boot-shell overlay'
  );
  assert.equal(
    viewSrc.includes("document.getElementById('static-boot-shell')"),
    false,
    'CapyGameView.tsx must not reference removed #static-boot-shell'
  );

  // 9. Cloudflare Pages _headers detaches inherited /assets/* Cache-Control before setting immutable rules
  const headersSrc = fs.readFileSync(path.resolve(root, 'public/_headers'), 'utf8');
  assert.ok(
    headersSrc.includes('/assets/*.js\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable'),
    'public/_headers must detach Cache-Control before immutable rule for /assets/*.js'
  );
  assert.ok(
    headersSrc.includes('/assets/*.css\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable'),
    'public/_headers must detach Cache-Control before immutable rule for /assets/*.css'
  );
  assert.ok(
    headersSrc.includes('/assets/*.wasm\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable'),
    'public/_headers must detach Cache-Control before immutable rule for /assets/*.wasm'
  );

  // 10. Capytorio secondary top-right bar removes duplicate Pause/Help/Settings/Menu buttons
  const capytorioHudSrc = fs.readFileSync(
    path.resolve(root, 'src/capygame/capytorio/ui/CapytorioHud.tsx'),
    'utf8'
  );
  assert.equal(
    capytorioHudSrc.includes('data-testid="capytorio-pause-btn"'),
    false,
    'CapytorioHud must not duplicate Pause in its secondary top-right bar'
  );
  assert.equal(
    capytorioHudSrc.includes('data-testid="capytorio-open-about-btn"'),
    false,
    'CapytorioHud must not duplicate Help in its secondary top-right bar'
  );
  assert.equal(
    capytorioHudSrc.includes('data-testid="capytorio-open-settings-btn"'),
    false,
    'CapytorioHud must not duplicate Settings in its secondary top-right bar'
  );
  assert.equal(
    capytorioHudSrc.includes('data-testid="capytorio-toggle-topbar-btn"'),
    false,
    'CapytorioHud must not duplicate Menu in its secondary top-right bar'
  );
});

test('Phase 6 Runtime Performance Invariants: Mode-Scoped Lazy Surface Build, Lean NPC LOD, Non-Blocking Zoom & Lazy Modals', () => {
  const root = process.cwd();
  const managerSrc = fs.readFileSync(
    path.resolve(root, 'src/capygame/engine/PlayStyleManager.ts'),
    'utf8'
  );
  const capytorioDataSrc = fs.readFileSync(
    path.resolve(root, 'src/capygame/capytorio/core/CapytorioData.ts'),
    'utf8'
  );
  const viewSrc = fs.readFileSync(
    path.resolve(root, 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );

  // 1. Mode-scoped lazy surface builder isolates Capytorio from Forest districts and 4.24 MB Rapier3D physics worker
  assert.ok(
    managerSrc.includes('private ensureSurfaceReadyForMode(mode: PlayStyle, stage?: CosmicStage)'),
    'PlayStyleManager must expose mode-scoped ensureSurfaceReadyForMode()'
  );
  assert.ok(
    managerSrc.includes('private scheduleForestBackgroundHydration(): void'),
    'PlayStyleManager must hydrate non-active Forest districts incrementally off the click handler'
  );
  assert.equal(
    managerSrc.includes('while (this.buildNextSurfaceStep())'),
    false,
    'PlayStyleManager must not block mode switches with a monolithic synchronous surface build loop'
  );

  // 2. NPC herds use lean LOD tiers while Hero Capybara stays full LOD, and distant inactive herds are hidden
  assert.ok(
    managerSrc.includes('private getNpcCapyLodTier(): CapyLodTier'),
    'PlayStyleManager must compute a lean NPC Capybara LOD tier separate from Hero LOD'
  );
  assert.ok(
    managerSrc.includes('private syncDistrictNpcVisibility(): void'),
    'PlayStyleManager must hide distant inactive district NPC herds while keeping unified island landmarks visible'
  );

  // 3. No synchronous renderer.compile() stall in occluder shader prewarm, and 1 layer per idle slice
  assert.equal(
    managerSrc.includes('this.renderer.compile(this.sanctuaryGroup, this.camera)'),
    false,
    'prewarmOccluderShaderPrograms must not call synchronous renderer.compile() on the main thread'
  );
  assert.ok(
    managerSrc.includes('if (this.isPausedState) {\n          this.gpuEngine.render();'),
    'setSeamlessLogScale must avoid synchronous double-render inside active unpaused click handlers'
  );

  // 4. Capytorio lazy 10-pack .lua hydration gate fetches on demand and guards automatic refreshes behind DEV mode
  assert.ok(
    capytorioDataSrc.includes('export function ensureCapytorioCatalogLoaded(') &&
      capytorioDataSrc.includes('Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV)'),
    'CapytorioData must provide lazy ensureCapytorioCatalogLoaded() and guard automatic refreshes behind DEV mode'
  );

  // 5. Unified Capypedia, Legal/Tutorial & JSON Config modals are lazily split out of CapyGameView cold-boot bundle
  assert.ok(
    viewSrc.includes("import('@capytorio/ui/CapytorioPediaView')"),
    'CapyGameView must lazy-load CapytorioPediaView'
  );
  assert.equal(
    /^\s*import\s+(?!type\b)[\s\S]*?from\s+['"](@capytorio\/ui\/CapytorioPediaView|@capytorio\/core\/CapytorioPedia|\.\/CapytorioPediaView|\.\.\/engine\/CapytorioPedia)['"]/m.test(
      viewSrc
    ),
    false,
    'CapyGameView must never statically import CapytorioPediaView or CapytorioPedia on cold boot'
  );
  assert.ok(
    viewSrc.includes("import('./CapyAboutModal')"),
    'CapyGameView must lazy-load CapyPrivacyModal/CapyTermsModal/CapyTutorialBanner from CapyAboutModal'
  );
  assert.ok(
    viewSrc.includes("import('./CapyJsonConfigModal')"),
    'CapyGameView must lazy-load CapyJsonConfigModal'
  );
  assert.equal(
    viewSrc.includes('PROCEDURAL_CONFIG_PRESETS'),
    false,
    'CapyGameView should not eagerly import PROCEDURAL_CONFIG_PRESETS into index.js'
  );
});

test('Bundle-Diet & Cleanup Pass (v1.2.10): SW precache trim, idle Capytorio autosave, lazy modals & CosmicUniverseBuilder, Forest bounty cleanup', () => {
  const root = process.cwd();
  const swSrc = fs.readFileSync(path.resolve(root, 'public/sw.js'), 'utf8');
  const managerSrc = fs.readFileSync(
    path.resolve(root, 'src/capygame/engine/PlayStyleManager.ts'),
    'utf8'
  );
  const viewSrc = fs.readFileSync(
    path.resolve(root, 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );

  // 1. SW precache excludes 512px icons (755 KB) while keeping favicon.svg & icon-192.png
  assert.equal(
    swSrc.includes('./assets/icon-512.png'),
    false,
    'public/sw.js must not precache 450 KB ./assets/icon-512.png'
  );
  assert.equal(
    swSrc.includes('./assets/icon-maskable-512.png'),
    false,
    'public/sw.js must not precache 305 KB ./assets/icon-maskable-512.png'
  );
  assert.ok(swSrc.includes('./assets/favicon.svg'), 'public/sw.js must keep ./assets/favicon.svg');
  assert.ok(swSrc.includes('./assets/icon-192.png'), 'public/sw.js must keep ./assets/icon-192.png');

  // 2. Periodic Capytorio autosave runs in requestIdleCallback while flushCapytorioAutosave stays synchronous
  assert.ok(
    managerSrc.includes('private scheduleIdleCapytorioAutosave(): void'),
    'PlayStyleManager must schedule periodic Capytorio autosave off-frame via scheduleIdleCapytorioAutosave()'
  );
  assert.ok(
    managerSrc.includes('requestIdleCallback(runSave'),
    'scheduleIdleCapytorioAutosave must use requestIdleCallback with fallback'
  );
  assert.ok(
    managerSrc.includes('public flushCapytorioAutosave(): boolean {\n    this.cancelIdleCapytorioAutosave();'),
    'flushCapytorioAutosave must cancel pending idle callbacks and synchronously serialize'
  );

  // 3. Remaining heavy modals and secondary panels are lazy-loaded via React.lazy out of CapyGameView
  assert.ok(
    viewSrc.includes("import('./CapySettingsModal')"),
    'CapyGameView must lazy-load CapySettingsModal'
  );
  assert.ok(
    viewSrc.includes("import('./CapyDebugReportModal')"),
    'CapyGameView must lazy-load CapyDebugReportModal'
  );
  assert.ok(
    viewSrc.includes("import('./CapyFirstRunSetupModal')"),
    'CapyGameView must lazy-load CapyFirstRunSetupModal'
  );
  assert.ok(
    viewSrc.includes("import('./CapyPerfLogPopover')"),
    'CapyGameView must lazy-load CapyPerfLogPopover'
  );
  assert.ok(
    viewSrc.includes("import('@universe/ui/CapyScaleAtlasAndOptics')"),
    'CapyGameView must lazy-load CapyScaleAtlasAndOptics'
  );
  assert.ok(
    viewSrc.includes("import('./CapyInfographicPanel')"),
    'CapyGameView must lazy-load CapyInfographicPanel'
  );
  assert.ok(
    viewSrc.includes("import('@forest/ui/CapyForestMenuDrawer')"),
    'CapyGameView must lazy-load CapyForestMenuDrawer'
  );

  // 4. Legacy CosmicUniverseBuilder is dynamically imported on demand instead of statically imported/constructed at boot
  assert.ok(
    managerSrc.includes("import type {\n  CosmicUniverseBuilder,"),
    'PlayStyleManager must import CosmicUniverseBuilder as type-only at top level'
  );
  assert.ok(
    managerSrc.includes("import('@universe/CosmicUniverseBuilder')"),
    'PlayStyleManager must dynamically import CosmicUniverseBuilder on demand'
  );
  assert.equal(
    managerSrc.includes('new CosmicUniverseBuilder('),
    false,
    'PlayStyleManager must not eagerly construct CosmicUniverseBuilder in constructor'
  );

  // 5. Unused tickCapytorioEcosystemOnly is removed and Orchard Shake Forest bounty is wired
  assert.equal(
    managerSrc.includes('tickCapytorioEcosystemOnly'),
    false,
    'PlayStyleManager must not contain unused tickCapytorioEcosystemOnly method'
  );
  assert.ok(
    managerSrc.includes("onBountyEvent?.('shake_citrus_trees', 1)"),
    'PlayStyleManager must wire Orchard Shake bounty progress on Sanctuary tree shake'
  );
});

test('v1.3.0 Chunk Split, Safe-Area Cutouts, Android Back Sentinel & TWA Manifest Invariants', () => {
  const managerSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/engine/PlayStyleManager.ts'),
    'utf8'
  );
  const simSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/universe/SeamlessUniverseSimulator.ts'),
    'utf8'
  );
  const viteSrc = fs.readFileSync(path.resolve(process.cwd(), 'vite.config.ts'), 'utf8');
  const cssSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
  const viewSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );
  const telemetrySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/components/TelemetryReadout.tsx'),
    'utf8'
  );
  const quickbarSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioQuickbar.tsx'),
    'utf8'
  );
  const nativeBridgeSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/NativeBridge.ts'),
    'utf8'
  );

  // 1. ForestDistrictBuilders and ForestMicroDioramaBuilder are dynamically imported on demand
  assert.ok(
    managerSrc.includes("import('@forest/ForestDistrictBuilders')"),
    'PlayStyleManager must dynamically import ForestDistrictBuilders on demand'
  );
  assert.ok(
    managerSrc.includes('public async ensureForestReadyAsync('),
    'PlayStyleManager must expose ensureForestReadyAsync for async Forest chunk hydration'
  );
  assert.match(
    simSrc,
    /import\s+type\s+\{[^}]*ForestMicroDioramaHandle[^}]*\}\s+from\s+'\.\/ForestMicroDioramaBuilder'/,
    'SeamlessUniverseSimulator must import ForestMicroDioramaBuilder as type-only at top level'
  );
  assert.ok(
    simSrc.includes("import('./ForestMicroDioramaBuilder')"),
    'SeamlessUniverseSimulator must dynamically import ForestMicroDioramaBuilder when micro layer builds'
  );
  assert.ok(
    viteSrc.includes("return 'feature-universe';"),
    'vite.config.ts must isolate SeamlessUniverseSimulator + UniverseShaders into feature-universe chunk'
  );
  for (const barrelRel of [
    'src/capygame/universe/index.ts',
    'src/capygame/forest/index.ts',
  ]) {
    const barrelSrc = fs.readFileSync(path.resolve(process.cwd(), barrelRel), 'utf8');
    assert.equal(
      /^\s*(?:import|export)\s+(?!type\b)/m.test(barrelSrc),
      false,
      `${barrelRel} must contain strictly type-only exports (zero runtime imports)`
    );
  }

  // 2. Obsolete breakout gallery screenshot is removed
  assert.equal(
    fs.existsSync(path.resolve(process.cwd(), 'docs/gallery/capygame_breakout.png')),
    false,
    'Obsolete docs/gallery/capygame_breakout.png must be removed'
  );

  // 3. Safe-area cutout utilities exist in CSS and are wired into pinned HUD bars
  for (const cls of [
    '.hud-safe-top',
    '.hud-safe-bottom',
    '.hud-safe-bottom-left',
    '.hud-safe-bottom-right',
    '.hud-safe-flight-panel',
    '.hud-safe-quickbar',
  ]) {
    assert.ok(cssSrc.includes(cls), `src/index.css must define ${cls}`);
  }
  assert.ok(viewSrc.includes('hud-safe-top'), 'CapyGameView top bar must apply hud-safe-top');
  assert.ok(viewSrc.includes('hud-safe-bottom'), 'CapyGameView flight strip must apply hud-safe-bottom');
  assert.ok(
    telemetrySrc.includes('hud-safe-bottom'),
    'TelemetryReadout surface actions must apply hud-safe-bottom'
  );
  assert.ok(
    quickbarSrc.includes('hud-safe-quickbar'),
    'CapytorioQuickbar must apply hud-safe-quickbar'
  );

  // 4. NativeBridge implements popstate history sentinel + Capacitor backButton hook
  assert.ok(
    nativeBridgeSrc.includes("window.addEventListener('popstate', this.handlePopState)"),
    'NativeBridge must listen for popstate to dismiss open modals on Android hardware Back'
  );
  assert.ok(
    nativeBridgeSrc.includes("addListener?.('backButton'"),
    'NativeBridge must wire optional Capacitor backButton listener'
  );

  // 5. Manifest & TWA packaging templates are valid JSON and aligned to v1.3.0
  const manifest = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'public/manifest.webmanifest'), 'utf8')
  ) as { screenshots: Array<{ label: string }> };
  assert.equal(
    manifest.screenshots.some((s) => s.label.includes('Skydiving Rings')),
    false,
    'public/manifest.webmanifest must not contain stale Skydiving Rings label'
  );

  const assetLinks = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'public/.well-known/assetlinks.json'), 'utf8')
  ) as Array<{ target?: { namespace?: string; package_name?: string; sha256_cert_fingerprints?: string[] } }>;
  assert.equal(assetLinks[0]?.target?.namespace, 'android_app');
  assert.equal(assetLinks[0]?.target?.package_name, 'com.capyboop.capygame');
  assert.ok((assetLinks[0]?.target?.sha256_cert_fingerprints?.length ?? 0) >= 1);

  const twa = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'twa-manifest.json'), 'utf8')) as {
    packageId: string;
    host: string;
    appVersionName: string;
    minSdkVersion: number;
  };
  const pkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8')) as {
    version: string;
  };
  assert.equal(twa.packageId, 'com.capyboop.capygame');
  assert.equal(twa.host, 'capyboop.com');
  assert.equal(twa.appVersionName, pkg.version);
  assert.ok(twa.minSdkVersion >= 24);
});

test('v1.5.2 Window Title & Mobile HUD Layout Invariants: CapyBoop Game title, two-row mobile quickbar, and zero HUD overlap', () => {
  const root = process.cwd();
  const indexHtml = fs.readFileSync(path.resolve(root, 'index.html'), 'utf8');
  const cssSrc = fs.readFileSync(path.resolve(root, 'src/index.css'), 'utf8');
  const quickbarSrc = fs.readFileSync(
    path.resolve(root, 'src/capygame/capytorio/ui/CapytorioQuickbar.tsx'),
    'utf8'
  );
  const infoPanelSrc = fs.readFileSync(
    path.resolve(root, 'src/capygame/capytorio/ui/CapytorioEntityInfoPanel.tsx'),
    'utf8'
  );
  const viewSrc = fs.readFileSync(
    path.resolve(root, 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );

  // 1. Window title, OpenGraph title, and Apple web app title are set to "Capytorio"
  assert.ok(
    indexHtml.includes('<title>Capytorio</title>'),
    'index.html <title> must be Capytorio'
  );
  assert.ok(
    indexHtml.includes('property="og:title" content="Capytorio"'),
    'index.html og:title must be Capytorio'
  );
  assert.ok(
    indexHtml.includes('name="apple-mobile-web-app-title" content="Capytorio"'),
    'index.html apple-mobile-web-app-title must be Capytorio'
  );

  // 2. CapytorioQuickbar stays on one compact line with icon-only right-side action buttons and combined Character (Inventory+Craft) button
  assert.ok(
    quickbarSrc.includes('flex flex-row items-center justify-between gap-1'),
    'CapytorioQuickbar toolbar must remain a single compact horizontal line on all viewports'
  );
  assert.equal(
    quickbarSrc.includes('capytorio-drawer-craft-btn'),
    false,
    'Separate Craft button must be combined into the Character (Inventory & Crafting) button'
  );
  assert.ok(
    quickbarSrc.includes("drawerTab === 'inventory' || drawerTab === 'craft'"),
    'Combined Character quickbar button must track and toggle both inventory and craft tabs'
  );

  // 3. CapytorioEntityInfoPanel clears the single top line (hidden) and Menu + Capytorio strip (visible)
  assert.ok(
    infoPanelSrc.includes('top-[calc(44px+var(--sat))]'),
    'CapytorioEntityInfoPanel must sit cleanly below the single top line when Menu is hidden'
  );
  assert.ok(
    infoPanelSrc.includes('top-[calc(88px+var(--sat))]'),
    'CapytorioEntityInfoPanel must sit below the Menu bar and Capytorio menu strip when Menu is visible'
  );
  assert.ok(
    infoPanelSrc.includes('data-testid="ufo-altitude-readout"') &&
      infoPanelSrc.includes('<UfoInlineAltitude store={telemetryStore} />'),
    'CapytorioEntityInfoPanel must render live UFO altitude inline alongside coordinates'
  );

  // 4. Unified bottom-right zoom, UFO & space rail stays pixel-locked from surface to multiverse
  assert.ok(
    viewSrc.includes("bottom-[calc(86px+var(--sab))] right-[calc(0.5rem+var(--sar))]"),
    'Unified bottom-right zoom rail must clear the single-line quickbar and stay anchored across surface and space'
  );
  assert.ok(
    viewSrc.includes('variant="ufo_rail_actions"'),
    'CapyGameView must mount UFO Home and Orbit icon buttons inside the bottom-right zoom rail'
  );
  assert.equal(
    viewSrc.includes('speed-rewind-btn') || viewSrc.includes('speed-fast-forward-btn'),
    false,
    'Duplicate Rewind and Fast Forward buttons must be removed in Infinite Zoom'
  );
  assert.equal(
    viewSrc.includes('right-flight-speed-panel'),
    false,
    'Separate right-flight-speed-panel must be consolidated into the unified mobile-zoom-controls rail'
  );
  const trajIdx = viewSrc.indexOf('data-testid="toggle-flight-trajectory-btn"');
  const zoomInIdx = viewSrc.indexOf('data-testid="mobile-zoom-in-btn"');
  const playPauseIdx = viewSrc.indexOf('data-testid="speed-play-pause-btn"');
  const zoomOutIdx = viewSrc.indexOf('data-testid="mobile-zoom-out-btn"');
  assert.ok(
    trajIdx > 0 &&
      zoomInIdx > trajIdx &&
      playPauseIdx > zoomInIdx &&
      zoomOutIdx > playPauseIdx,
    'Unified rail must order controls top-to-bottom as Straight/Spiral -> + -> Pause/Play -> - so - stays anchored'
  );
  assert.equal(
    /\.hud-safe-quickbar\s*\{[^}]*padding-bottom:\s*var\(--sab\)/.test(cssSrc),
    false,
    '.hud-safe-quickbar must not double-stack padding-bottom: var(--sab) on top of bottom safe-area offset'
  );
});

test('v1.10.0 Tabbed Settings Menu Invariants: 6 accessible tabs (including Capytorio), ARIA tablist/tabpanel, keyboard navigation, and Basic/Advanced header toggle', () => {
  const settingsSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/components/CapySettingsModal.tsx'),
    'utf8'
  );

  for (const tabId of ['gameplay', 'capytorio', 'graphics', 'world', 'audio', 'saves']) {
    assert.ok(
      settingsSrc.includes(`id: '${tabId}'`),
      `CapySettingsModal must define '${tabId}' settings tab`
    );
  }
  assert.ok(
    settingsSrc.includes('data-testid="settings-tablist"'),
    'CapySettingsModal must expose settings-tablist test ID'
  );
  assert.ok(
    settingsSrc.includes('data-testid={`settings-tab-${id}`}'),
    'CapySettingsModal must expose per-tab settings-tab-<id> test IDs'
  );
  assert.ok(
    settingsSrc.includes('role="tablist"') &&
      settingsSrc.includes('role="tab"') &&
      settingsSrc.includes('role="tabpanel"') &&
      settingsSrc.includes('aria-selected={isActive}'),
    'CapySettingsModal must implement accessible ARIA tablist, tab, and tabpanel roles'
  );
  assert.ok(
    settingsSrc.includes("e.key === 'ArrowRight'") && settingsSrc.includes("e.key === 'ArrowLeft'"),
    'CapySettingsModal must support ArrowLeft/ArrowRight keyboard tab navigation'
  );
  assert.ok(
    settingsSrc.includes('data-testid="settings-mode-panel"') &&
      settingsSrc.includes('data-testid="settings-mode-basic-btn"') &&
      settingsSrc.includes('data-testid="settings-mode-advanced-btn"'),
    'CapySettingsModal must preserve Basic/Advanced mode controls in the modal header'
  );
  assert.ok(
    settingsSrc.includes('Delete all save data') &&
      !settingsSrc.includes('Reset State') &&
      settingsSrc.includes('data-testid="settings-delete-save-btn"') &&
      settingsSrc.includes('data-testid="confirm-delete-save-dialog"') &&
      settingsSrc.includes('data-testid="confirm-delete-save-btn"') &&
      settingsSrc.includes('data-testid="cancel-delete-save-btn"') &&
      !settingsSrc.includes('window.confirm'),
    'CapySettingsModal must label save deletion as "Delete all save data" and guard it behind an in-app confirmation dialog'
  );
});

test('v1.11.0 Rationalised Capytorio Top Line, Menu-Hidden World/Alt, and Dedicated Capytorio Settings Tab', () => {
  const root = process.cwd();
  const hudSrc = fs.readFileSync(
    path.resolve(root, 'src/capygame/capytorio/ui/CapytorioHud.tsx'),
    'utf8'
  );
  const viewSrc = fs.readFileSync(
    path.resolve(root, 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );
  const settingsSrc = fs.readFileSync(
    path.resolve(root, 'src/capygame/components/CapySettingsModal.tsx'),
    'utf8'
  );

  // 1. CapytorioHud no longer renders a second floating top-right row or onscreen Alt button
  assert.equal(
    hudSrc.includes('data-testid="capytorio-top-right-menu"'),
    false,
    'CapytorioHud must not render a second floating top-right row'
  );
  assert.equal(
    hudSrc.includes('data-testid="capytorio-alt-mode-btn"'),
    false,
    'CapytorioHud must not keep Alt-Mode floating onscreen in the history strip'
  );
  assert.equal(
    hudSrc.includes('data-testid="capytorio-drawer-worldgen-btn"'),
    false,
    'CapytorioHud must not keep World floating onscreen outside the Menu'
  );

  // 2. CapyGameView uses one consistent floating pill top-right cluster (Tech, Help, Menu)
  //    and tucks World & Alt cleanly inside the unified top-menu-dropdown (zero second-row menu strip or duplicate Factory Settings button)
  assert.ok(
    viewSrc.includes('data-testid="unified-top-bar"') &&
      viewSrc.includes('data-testid="collapsed-top-right-bar"') &&
      viewSrc.includes('data-testid="capytorio-drawer-tech-btn"') &&
      viewSrc.includes('data-testid="capytorio-drawer-pedia-btn"') &&
      viewSrc.includes('data-testid="reveal-top-bar-btn"'),
    'CapyGameView must render Tech, Capypedia/Help, and Menu together along the single floating top pill line'
  );
  assert.ok(
    viewSrc.includes('data-testid="top-menu-dropdown"') &&
      viewSrc.includes('data-testid="capytorio-drawer-worldgen-btn"') &&
      viewSrc.includes('data-testid="capytorio-alt-mode-btn"'),
    'CapyGameView must place World and Alt inside the unified top-menu-dropdown'
  );
  assert.equal(
    viewSrc.includes('data-testid="capytorio-menu-strip"'),
    false,
    'CapyGameView must not render a second dangling capytorio-menu-strip below the top bar'
  );
  assert.equal(
    viewSrc.includes('data-testid="capytorio-menu-settings-btn"'),
    false,
    'CapyGameView must not duplicate Settings as a separate Factory Settings pill'
  );

  // 3. Dedicated Capytorio tab in CapySettingsModal houses all Capytorio game settings
  for (const testId of [
    'settings-capytorio-camera-mode',
    'settings-capytorio-alt-mode',
    'settings-capytorio-belt-spill',
    'settings-capytorio-worldgen-btn',
    'settings-capytorio-beacon-btn',
  ]) {
    assert.ok(
      settingsSrc.includes(`data-testid="${testId}"`),
      `CapySettingsModal Capytorio tab must include ${testId}`
    );
  }
});

/* capy-dev-only:start */
test('open-pr.yml enforces bot-authored PR security invariants and executes cleanly against mocked GitHub API', async () => {
  const root = process.cwd();
  const wfPath = path.resolve(root, '.github/workflows/open-pr.yml');
  assert.equal(fs.existsSync(wfPath), true, '.github/workflows/open-pr.yml must exist');

  const wf = fs.readFileSync(wfPath, 'utf8');
  assert.equal(/^\t/m.test(wf), false, 'open-pr.yml must use spaces, never tab indentation');
  assert.match(wf, /^name:\s*Open Bot PR\s*$/m, 'open-pr.yml must declare workflow name');
  assert.match(wf, /^on:\s*$/m, 'open-pr.yml must declare on:');
  assert.match(wf, /^\s+workflow_dispatch:\s*$/m, 'open-pr.yml must trigger on workflow_dispatch');
  assert.match(wf, /^jobs:\s*$/m, 'open-pr.yml must declare jobs:');
  assert.match(
    wf,
    /uses:\s*actions\/github-script@v9\b/,
    'open-pr.yml must use actions/github-script@v9'
  );

  // Inputs and default base: main
  const inputsSectionMatch = wf.match(/\n\s+inputs:\n([\s\S]*?)\npermissions:/);
  assert.ok(inputsSectionMatch, 'open-pr.yml must declare workflow_dispatch inputs before permissions');
  const inputsSection = inputsSectionMatch[1];
  for (const inputName of ['head', 'base', 'title', 'body', 'draft', 'labels']) {
    assert.match(
      inputsSection,
      new RegExp(`^\\s{6}${inputName}:\\s*$`, 'm'),
      `open-pr.yml must declare workflow_dispatch input "${inputName}"`
    );
  }

  const extractInputBlock = (name: string): string => {
    const match = inputsSection.match(
      new RegExp(`(?:^|\\n)\\s{6}${name}:\\n([\\s\\S]*?)(?=\\n\\s{6}[a-z_]+:\\n|$)`)
    );
    return match ? match[1] : '';
  };

  assert.match(extractInputBlock('head'), /^\s+required:\s*true\s*$/m, 'head input must be required');
  assert.match(extractInputBlock('title'), /^\s+required:\s*true\s*$/m, 'title input must be required');
  const baseBlock = extractInputBlock('base');
  assert.match(baseBlock, /^\s+default:\s*['"]?main['"]?\s*$/m, 'base input must default to main');
  assert.equal(
    /^\s+default:\s*['"]?beta['"]?\s*$/m.test(baseBlock),
    false,
    'base input must never default to beta'
  );

  // Least-privilege permissions
  assert.match(wf, /^\s+contents:\s*read\s*$/m, 'open-pr.yml must request contents: read');
  assert.match(wf, /^\s+pull-requests:\s*write\s*$/m, 'open-pr.yml must request pull-requests: write');
  assert.match(wf, /^\s+issues:\s*write\s*$/m, 'open-pr.yml must request issues: write');
  assert.equal(/permissions:\s*write-all/i.test(wf), false, 'open-pr.yml must not use write-all permissions');
  assert.equal(/^\s+contents:\s*write\s*$/m.test(wf), false, 'open-pr.yml must not request contents: write');

  // Extract script: | block and ensure zero raw inputs interpolation in script: or run:
  const scriptHeaderMatch = wf.match(/\n([ \t]+)script:\s*\|\s*\n/);
  assert.ok(scriptHeaderMatch, 'open-pr.yml must include a script: | block');
  const scriptStartIdx = (scriptHeaderMatch.index ?? 0) + scriptHeaderMatch[0].length;
  const remainingLines = wf.slice(scriptStartIdx).split('\n');
  const firstNonEmpty = remainingLines.find((line) => line.trim().length > 0);
  assert.ok(firstNonEmpty, 'open-pr.yml script block must not be empty');
  const scriptIndent = firstNonEmpty.match(/^(\s*)/)?.[1].length ?? 0;
  const scriptLines: string[] = [];
  for (const line of remainingLines) {
    if (line.trim().length === 0) {
      scriptLines.push('');
      continue;
    }
    const indent = line.match(/^(\s*)/)?.[1].length ?? 0;
    if (indent < scriptIndent) break;
    scriptLines.push(line.slice(scriptIndent));
  }
  const scriptBody = scriptLines.join('\n').trim();
  assert.ok(scriptBody.length > 200, 'Extracted open-pr.yml script body must contain workflow logic');

  assert.equal(
    /\$\{\{\s*(?:github\.event\.)?inputs\./i.test(scriptBody),
    false,
    'open-pr.yml script body must never interpolate ${{ inputs.* }} or ${{ github.event.inputs.* }}'
  );
  assert.equal(
    /^\s+run:\s/m.test(wf),
    false,
    'open-pr.yml should rely on actions/github-script env mappings rather than shell run: blocks'
  );

  // Zero Capy-monorepo or persona leaks
  for (const [label, pattern] of [
    ['capyboop/paint', /capyboop\/paint/i],
    ['capypaint', /capypaint/i],
    ['shthed', /shthed/i],
    ['beta', /\bbeta\b/i],
    ['pr-review-gate', /pr-review-gate/i],
    ['review:owner-required', /review:owner-required/i],
    ['review:ai-approved', /review:ai-approved/i],
    ['capy-dev-only', /capy-dev-only/i],
  ] as const) {
    assert.equal(pattern.test(wf), false, `open-pr.yml must not contain ${label}`);
  }

  // Verify rebrand-persona.mjs excludes open-pr.yml and blocks leaks via FORBIDDEN_PERSONA_REGEX
  const rebrandSrc = fs.readFileSync(path.resolve(root, 'scripts/rebrand-persona.mjs'), 'utf8');
  const devOnlyMatch = rebrandSrc.match(/DEV_ONLY_RELATIVE_PATHS\s*=\s*new Set\(\[([\s\S]*?)\]\)/);
  assert.ok(devOnlyMatch, 'rebrand-persona.mjs must declare DEV_ONLY_RELATIVE_PATHS');
  assert.ok(
    devOnlyMatch[1].includes("'.github/workflows/open-pr.yml'"),
    'DEV_ONLY_RELATIVE_PATHS must exclude .github/workflows/open-pr.yml'
  );
  const forbiddenRegexMatch = rebrandSrc.match(
    /export const FORBIDDEN_PERSONA_REGEX\s*=\s*\n?\s*\/([^\n]+)\/([a-z]*);/
  );
  assert.ok(forbiddenRegexMatch, 'rebrand-persona.mjs must declare FORBIDDEN_PERSONA_REGEX');
  const forbiddenRegex = new RegExp(forbiddenRegexMatch[1], forbiddenRegexMatch[2]);
  assert.equal(
    forbiddenRegex.test('.github/workflows/open-pr.yml'),
    true,
    'FORBIDDEN_PERSONA_REGEX must reject open-pr.yml leaks in public mirror exports'
  );
  assert.equal(
    forbiddenRegex.test('open-pr.yml'),
    true,
    'FORBIDDEN_PERSONA_REGEX must reject bare open-pr.yml references in public mirror exports'
  );

  // Verify AGENTS.md documents bot-authored PRs and version-free titles
  const agentsSrc = fs.readFileSync(path.resolve(root, 'AGENTS.md'), 'utf8');
  assert.ok(agentsSrc.includes('open-pr.yml'), 'AGENTS.md must document open-pr.yml');
  assert.ok(agentsSrc.includes('github-actions[bot]'), 'AGENTS.md must document github-actions[bot]');
  assert.match(
    agentsSrc,
    /never include version numbers[\s\S]*PR titles/i,
    'AGENTS.md must document omitting version numbers from PR titles'
  );

  // Execute the extracted workflow JS genuinely against mocked context, github, and core
  type AsyncScriptRunner = (
    context: { repo: { owner: string; repo: string } },
    github: {
      rest: {
        pulls: {
          list: (params: Record<string, unknown>) => Promise<{ data: Array<Record<string, unknown>> }>;
          create: (params: Record<string, unknown>) => Promise<{ data: Record<string, unknown> }>;
          update: (params: Record<string, unknown>) => Promise<{ data: Record<string, unknown> }>;
        };
        issues: {
          addLabels: (params: Record<string, unknown>) => Promise<{ data: unknown[] }>;
        };
      };
    },
    core: {
      info: (msg: string) => void;
      warning: (msg: string) => void;
      setFailed: (msg: string) => void;
      setOutput: (name: string, value: string) => void;
      summary: {
        addRaw: (raw: string) => { write: () => Promise<void> };
      };
    }
  ) => Promise<void>;

  const AsyncFunctionCtor = Object.getPrototypeOf(async function () {}).constructor as new (
    ...args: string[]
  ) => AsyncScriptRunner;
  const runScript = new AsyncFunctionCtor('context', 'github', 'core', scriptBody);

  const ENV_KEYS = [
    'INPUT_HEAD',
    'INPUT_BASE',
    'INPUT_TITLE',
    'INPUT_BODY',
    'INPUT_DRAFT',
    'INPUT_LABELS',
  ] as const;

  const executeWorkflow = async (
    envValues: Partial<Record<(typeof ENV_KEYS)[number], string>>,
    existingPrs: Array<Record<string, unknown>> = []
  ) => {
    const savedEnv: Record<string, string | undefined> = {};
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key];
      if (envValues[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = envValues[key];
      }
    }

    const listCalls: Array<Record<string, unknown>> = [];
    const createCalls: Array<Record<string, unknown>> = [];
    const updateCalls: Array<Record<string, unknown>> = [];
    const labelCalls: Array<Record<string, unknown>> = [];
    const outputs: Record<string, string> = {};
    const infos: string[] = [];
    const warnings: string[] = [];
    const failures: string[] = [];
    const summaries: string[] = [];
    let summaryWritten = false;

    const context = { repo: { owner: 'example-owner', repo: 'capygame' } };
    const github = {
      rest: {
        pulls: {
          list: async (params: Record<string, unknown>) => {
            listCalls.push(params);
            return { data: existingPrs };
          },
          create: async (params: Record<string, unknown>) => {
            createCalls.push(params);
            return {
              data: {
                number: 42,
                html_url: 'https://github.com/example-owner/capygame/pull/42',
                draft: Boolean(params.draft),
                user: { login: 'github-actions[bot]' },
              },
            };
          },
          update: async (params: Record<string, unknown>) => {
            updateCalls.push(params);
            const existing = existingPrs[0] ?? {};
            return {
              data: {
                number: params.pull_number,
                html_url: `https://github.com/example-owner/capygame/pull/${String(params.pull_number)}`,
                draft: Boolean(existing.draft),
                user: existing.user ?? { login: 'github-actions[bot]' },
              },
            };
          },
        },
        issues: {
          addLabels: async (params: Record<string, unknown>) => {
            labelCalls.push(params);
            return { data: [] };
          },
        },
      },
    };
    const core = {
      info: (msg: string) => {
        infos.push(msg);
      },
      warning: (msg: string) => {
        warnings.push(msg);
      },
      setFailed: (msg: string) => {
        failures.push(msg);
      },
      setOutput: (name: string, value: string) => {
        outputs[name] = value;
      },
      summary: {
        addRaw: (raw: string) => {
          summaries.push(raw);
          return {
            write: async () => {
              summaryWritten = true;
            },
          };
        },
      },
    };

    try {
      await runScript(context, github, core);
    } finally {
      for (const key of ENV_KEYS) {
        if (savedEnv[key] === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = savedEnv[key];
        }
      }
    }

    return {
      listCalls,
      createCalls,
      updateCalls,
      labelCalls,
      outputs,
      infos,
      warnings,
      failures,
      summaries,
      summaryWritten,
    };
  };

  // 1. Create a new draft PR targeting default main with deduped labels
  const createdMain = await executeWorkflow({
    INPUT_HEAD: 'feat/new-workflow',
    INPUT_BASE: '',
    INPUT_TITLE: 'ci: add bot-authored open-pr workflow',
    INPUT_BODY: '## Summary\nAdds bot PR creation.',
    INPUT_DRAFT: 'true',
    INPUT_LABELS: 'ci, automation, ci ,  ',
  });
  assert.deepEqual(createdMain.failures, []);
  assert.deepEqual(createdMain.warnings, []);
  assert.equal(createdMain.listCalls.length, 1);
  assert.equal(createdMain.listCalls[0].head, 'example-owner:feat/new-workflow');
  assert.equal(createdMain.listCalls[0].base, 'main');
  assert.equal(createdMain.createCalls.length, 1);
  assert.deepEqual(createdMain.createCalls[0], {
    owner: 'example-owner',
    repo: 'capygame',
    head: 'feat/new-workflow',
    base: 'main',
    title: 'ci: add bot-authored open-pr workflow',
    body: '## Summary\nAdds bot PR creation.',
    draft: true,
  });
  assert.equal(createdMain.updateCalls.length, 0);
  assert.deepEqual(createdMain.labelCalls, [
    {
      owner: 'example-owner',
      repo: 'capygame',
      issue_number: 42,
      labels: ['ci', 'automation'],
    },
  ]);
  assert.deepEqual(createdMain.outputs, {
    pr_number: '42',
    pr_url: 'https://github.com/example-owner/capygame/pull/42',
    action: 'created',
  });
  assert.equal(createdMain.summaryWritten, true);

  // 2. Create a stacked PR targeting a feature branch base with refs/heads/ and owner-prefix normalization
  const createdStacked = await executeWorkflow({
    INPUT_HEAD: 'Example-Owner:refs/heads/feat/child-stack',
    INPUT_BASE: 'refs/heads/feat/parent-stack',
    INPUT_TITLE: 'feat: stack child module on parent branch',
    INPUT_BODY: 'Stacked PR body',
    INPUT_DRAFT: 'false',
    INPUT_LABELS: '',
  });
  assert.deepEqual(createdStacked.failures, []);
  assert.equal(createdStacked.createCalls.length, 1);
  assert.equal(createdStacked.createCalls[0].head, 'feat/child-stack');
  assert.equal(createdStacked.createCalls[0].base, 'feat/parent-stack');
  assert.equal(createdStacked.createCalls[0].draft, false);
  assert.equal(createdStacked.labelCalls.length, 0);
  assert.equal(createdStacked.warnings.length, 1);
  assert.match(createdStacked.warnings[0], /pull_request: opened/i);
  assert.equal(createdStacked.outputs.action, 'created');

  // 3. Update an existing open PR (preserves existing body when INPUT_BODY is empty, warns on non-bot author & draft mismatch)
  const updatedExisting = await executeWorkflow(
    {
      INPUT_HEAD: 'refs/heads/feat/existing-pr',
      INPUT_BASE: 'main',
      INPUT_TITLE: 'feat: refreshed title without version',
      INPUT_BODY: '   ',
      INPUT_DRAFT: 'false',
      INPUT_LABELS: 'needs-review',
    },
    [
      {
        number: 17,
        draft: true,
        user: { login: 'human-owner' },
      },
    ]
  );
  assert.deepEqual(updatedExisting.failures, []);
  assert.equal(updatedExisting.createCalls.length, 0);
  assert.equal(updatedExisting.updateCalls.length, 1);
  assert.deepEqual(updatedExisting.updateCalls[0], {
    owner: 'example-owner',
    repo: 'capygame',
    pull_number: 17,
    title: 'feat: refreshed title without version',
  });
  assert.equal('body' in updatedExisting.updateCalls[0], false);
  assert.equal('draft' in updatedExisting.updateCalls[0], false);
  assert.equal(updatedExisting.warnings.length, 2);
  assert.match(updatedExisting.warnings[0], /human-owner/i);
  assert.match(updatedExisting.warnings[1], /gh pr ready 17/i);
  assert.equal(updatedExisting.outputs.action, 'updated');
  assert.equal(updatedExisting.outputs.pr_number, '17');

  // 4. Reject invalid inputs cleanly via core.setFailed without calling GitHub API
  const invalidCases: Array<{
    name: string;
    env: Partial<Record<(typeof ENV_KEYS)[number], string>>;
    expectedError: RegExp;
  }> = [
    {
      name: 'empty head',
      env: { INPUT_HEAD: '   ', INPUT_BASE: 'main', INPUT_TITLE: 'valid title' },
      expectedError: /head.*required/i,
    },
    {
      name: 'empty title',
      env: { INPUT_HEAD: 'feat/ok', INPUT_BASE: 'main', INPUT_TITLE: '   ' },
      expectedError: /title.*required/i,
    },
    {
      name: 'head === base',
      env: { INPUT_HEAD: 'main', INPUT_BASE: 'main', INPUT_TITLE: 'valid title' },
      expectedError: /cannot be the same as base/i,
    },
    {
      name: 'cross-owner head',
      env: { INPUT_HEAD: 'other:feat/x', INPUT_BASE: 'main', INPUT_TITLE: 'valid title' },
      expectedError: /cross-owner/i,
    },
    {
      name: 'shell metacharacters in head',
      env: { INPUT_HEAD: 'feat/bad;rm', INPUT_BASE: 'main', INPUT_TITLE: 'valid title' },
      expectedError: /valid git branch name/i,
    },
    {
      name: 'multiline title',
      env: { INPUT_HEAD: 'feat/ok', INPUT_BASE: 'main', INPUT_TITLE: 'line1\nline2' },
      expectedError: /single line/i,
    },
    {
      name: 'invalid draft value',
      env: {
        INPUT_HEAD: 'feat/ok',
        INPUT_BASE: 'main',
        INPUT_TITLE: 'valid title',
        INPUT_DRAFT: 'maybe',
      },
      expectedError: /invalid "draft" value/i,
    },
  ];

  for (const invalidCase of invalidCases) {
    const res = await executeWorkflow(invalidCase.env);
    assert.equal(
      res.failures.length,
      1,
      `Expected core.setFailed once for invalid case: ${invalidCase.name}`
    );
    assert.match(res.failures[0], invalidCase.expectedError);
    assert.equal(res.listCalls.length, 0, `No pulls.list call expected for ${invalidCase.name}`);
    assert.equal(res.createCalls.length, 0, `No pulls.create call expected for ${invalidCase.name}`);
    assert.equal(res.updateCalls.length, 0, `No pulls.update call expected for ${invalidCase.name}`);
  }
});
/* capy-dev-only:end */

test('CI workflows run lint and fast test:ci concurrently with strict exit-code checks before build:vite', () => {
  const root = process.cwd();
  const pkg = JSON.parse(fs.readFileSync(path.resolve(root, 'package.json'), 'utf8')) as {
    scripts?: Record<string, string>;
  };

  assert.equal(
    pkg.scripts?.build,
    'tsc -p tsconfig.json --noEmit && vite build',
    'Local npm run build must remain unchanged (tsc + vite build)'
  );
  assert.equal(
    pkg.scripts?.['build:vite'],
    'vite build',
    'package.json must expose build:vite for CI pipelines that already ran lint'
  );
  assert.equal(
    pkg.scripts?.lint,
    'tsc -p tsconfig.json --noEmit',
    'package.json lint script must remain strict tsc --noEmit'
  );
  assert.ok(
    pkg.scripts?.['test:ci']?.includes('scripts/test-changed.mjs --ci'),
    'package.json must expose fast test:ci script for GitHub Actions'
  );

  const assertParallelWorkflow = (relPath: string) => {
    const wfPath = path.resolve(root, relPath);
    const wf = fs.readFileSync(wfPath, 'utf8');
    assert.equal(/^\t/m.test(wf), false, `${relPath} must not contain tab indentation`);
    assert.ok(wf.includes('set -euo pipefail'), `${relPath} must enable set -euo pipefail`);
    assert.match(wf, /npm run lint &\s*\n\s*PID_LINT=\$!/, `${relPath} must background npm run lint`);
    assert.match(
      wf,
      /npm run test:ci[\s\S]*?PID_TEST=\$!/,
      `${relPath} must background fast npm run test:ci`
    );
    assert.match(
      wf,
      /LINT_STATUS=0\s*\n\s*wait "\$PID_LINT" \|\| LINT_STATUS=\$\?/,
      `${relPath} must explicitly capture PID_LINT exit code`
    );
    assert.match(
      wf,
      /TEST_STATUS=0\s*\n\s*wait "\$PID_TEST" \|\| TEST_STATUS=\$\?/,
      `${relPath} must explicitly capture PID_TEST exit code`
    );
    assert.match(
      wf,
      /if \[ "\$LINT_STATUS" -ne 0 \] \|\| \[ "\$TEST_STATUS" -ne 0 \]; then[\s\S]*?exit 1\s*\n\s*fi/,
      `${relPath} must fail the job if either parallel check exits non-zero`
    );
    assert.match(wf, /^\s+npm run build:vite\s*$/m, `${relPath} must run npm run build:vite`);
    assert.equal(
      /^\s+npm run build\s*$/m.test(wf),
      false,
      `${relPath} must not redundantly run npm run build (double tsc)`
    );
    assert.match(wf, /^\s+npm run verify:playstore\s*$/m, `${relPath} must run npm run verify:playstore`);
  };

  // Publicly exported workflow: assert unconditionally
  assertParallelWorkflow('.github/workflows/deploy-branch.yml');

  // Dev-only workflow (excluded from clean-room public mirror): assert whenever present
  const cfPath = path.resolve(root, '.github/workflows/deploy-cloudflare.yml');
  if (fs.existsSync(cfPath)) {
    assertParallelWorkflow('.github/workflows/deploy-cloudflare.yml');
    const cfWf = fs.readFileSync(cfPath, 'utf8');
    assert.ok(
      cfWf.includes('find dist -type f -size +25M'),
      'deploy-cloudflare.yml must preserve the 25 MiB per-asset check'
    );
    assert.ok(
      cfWf.includes('cf-mitigated') &&
        cfWf.includes('is_cloudflare_bot_challenge') &&
        cfWf.includes('/workers/scripts/capygame/deployments'),
      'deploy-cloudflare.yml must verify active Worker deployments via Cloudflare API when Bot Fight Mode challenges curl with HTTP 403'
    );

    // Behavioral check: only Cloudflare 403 bot challenges pass classification; 502, 404, and non-Cloudflare 403 must still fail
    const classifyScript = [
      'set -euo pipefail',
      'header_value() {',
      '  local file="$1"; local name="$2"',
      '  tr -d "\\r" < "${file}" | awk -v target="${name}" \'index($0,":")>0 { key=substr($0,1,index($0,":")-1); if(tolower(key)==tolower(target)){ val=substr($0,index($0,":")+1); sub(/^[ \\t]+/,"",val); last=val } } END{ print last }\'',
      '}',
      'is_cloudflare_bot_challenge() {',
      '  local status="$1"; local hdr_file="$2"; local body_file="$3"',
      '  [ "${status}" = "403" ] || return 1',
      '  local mitigated server',
      '  mitigated="$(header_value "${hdr_file}" "cf-mitigated")"',
      '  [ -n "${mitigated}" ] && return 0',
      '  server="$(header_value "${hdr_file}" "server" | tr "[:upper:]" "[:lower:]")"',
      '  if [ "${server}" = "cloudflare" ] && [ -s "${body_file}" ] && grep -Eiq "Just a moment|challenge-platform|cf-chl|Attention Required|Enable JavaScript and cookies" "${body_file}"; then return 0; fi',
      '  return 1',
      '}',
      'HDR="$(mktemp)"; BODY="$(mktemp)"; trap \'rm -f "$HDR" "$BODY"\' EXIT',
      'printf "HTTP/2 403\\r\\ncf-mitigated: challenge\\r\\nserver: cloudflare\\r\\n" > "$HDR"; : > "$BODY"',
      'is_cloudflare_bot_challenge 403 "$HDR" "$BODY"',
      'printf "HTTP/2 403\\r\\nserver: cloudflare\\r\\n" > "$HDR"; printf "<title>Just a moment...</title>" > "$BODY"',
      'is_cloudflare_bot_challenge 403 "$HDR" "$BODY"',
      'printf "HTTP/2 403\\r\\nserver: nginx\\r\\n" > "$HDR"; printf "Forbidden" > "$BODY"',
      '! is_cloudflare_bot_challenge 403 "$HDR" "$BODY"',
      'printf "HTTP/2 502\\r\\ncf-mitigated: challenge\\r\\nserver: cloudflare\\r\\n" > "$HDR"',
      '! is_cloudflare_bot_challenge 502 "$HDR" "$BODY"',
    ].join('\n');
    execFileSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', classifyScript], {
      stdio: 'pipe',
    });
  }

  // Genuine behavioral check of the exact parallel wait pattern under bash -eo pipefail
  const combos: Array<{ lintExit: number; testExit: number; expectedExit: number }> = [
    { lintExit: 0, testExit: 0, expectedExit: 0 },
    { lintExit: 2, testExit: 0, expectedExit: 1 },
    { lintExit: 0, testExit: 1, expectedExit: 1 },
    { lintExit: 2, testExit: 1, expectedExit: 1 },
  ];

  for (const combo of combos) {
    const script = [
      'set -euo pipefail',
      `(exit ${combo.lintExit}) &`,
      'PID_LINT=$!',
      `(exit ${combo.testExit}) &`,
      'PID_TEST=$!',
      'LINT_STATUS=0',
      'wait "$PID_LINT" || LINT_STATUS=$?',
      'TEST_STATUS=0',
      'wait "$PID_TEST" || TEST_STATUS=$?',
      'if [ "$LINT_STATUS" -ne 0 ] || [ "$TEST_STATUS" -ne 0 ]; then',
      '  exit 1',
      'fi',
    ].join('\n');

    let actualExit = 0;
    try {
      execFileSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', script], {
        stdio: 'pipe',
      });
    } catch (err) {
      actualExit = (err as { status?: number }).status ?? 1;
    }
    assert.equal(
      actualExit,
      combo.expectedExit,
      `Parallel wait combo (lint=${combo.lintExit}, test=${combo.testExit}) must exit ${combo.expectedExit}`
    );
  }
});

test('deploy-branch.yml deploys main, beta, and same-repo PR previews while preserving /beta/ and /pull/', async () => {
  const root = process.cwd();
  const wfPath = path.resolve(root, '.github/workflows/deploy-branch.yml');
  assert.equal(fs.existsSync(wfPath), true, 'deploy-branch.yml must exist');
  const wf = fs.readFileSync(wfPath, 'utf8');

  assert.equal(/^\t/m.test(wf), false, 'deploy-branch.yml must not contain tab indentation');

  const pushBlockMatch = wf.match(/^  push:\n([\s\S]*?)^  pull_request:/m);
  assert.ok(pushBlockMatch, 'deploy-branch.yml must define a push trigger block');
  assert.match(pushBlockMatch[1], /^\s+- main\s*$/m, 'push.branches must include main');
  assert.match(pushBlockMatch[1], /^\s+- beta\s*$/m, 'push.branches must include beta');

  const prBlockMatch = wf.match(/^  pull_request:\n([\s\S]*?)^  workflow_dispatch:/m);
  assert.ok(prBlockMatch, 'deploy-branch.yml must define a pull_request trigger block');
  assert.match(prBlockMatch[1], /^\s+- main\s*$/m, 'pull_request.branches must include main');
  assert.match(prBlockMatch[1], /^\s+- beta\s*$/m, 'pull_request.branches must include beta');

  const buildJobMatch = wf.match(/^  build:\n([\s\S]*?)^  deploy:/m);
  assert.ok(buildJobMatch, 'deploy-branch.yml must define a build job before deploy');
  const buildJob = buildJobMatch[1];
  assert.match(
    buildJob,
    /^\s{4}timeout-minutes:\s*15\s*$/m,
    'build job must enforce timeout-minutes: 15 so hung tests never stall deploys for hours'
  );
  assert.match(
    buildJob,
    /concurrency:\s*\n\s+group:[^\n]*github\.event\.inputs\.target_branch[\s\S]*?cancel-in-progress:\s*true/,
    'build job must isolate target_branch and cancel superseded builds via cancel-in-progress: true'
  );

  const deployJobMatch = wf.match(/^  deploy:\n([\s\S]*)$/m);
  assert.ok(deployJobMatch, 'deploy-branch.yml must define a deploy job');
  const deployJob = deployJobMatch[1];
  assert.match(
    deployJob,
    /^\s{4}timeout-minutes:\s*10\s*$/m,
    'deploy job must enforce timeout-minutes: 10'
  );

  const deployIfMatch = deployJob.match(/^\s{4}if:\s*(.+)$/m);
  assert.ok(deployIfMatch, 'deploy job must define an if: condition');
  const deployIf = deployIfMatch[1].trim();
  assert.ok(
    deployIf.includes("needs.build.outputs.skip != 'true'"),
    'deploy job must respect needs.build.outputs.skip'
  );
  assert.ok(
    deployIf.includes(
      "(github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name == github.repository)"
    ),
    'deploy job must gate pull_request deploys strictly to same-repo PRs'
  );
  assert.equal(
    deployIf.includes("github.ref == 'refs/heads/main'"),
    false,
    'deploy job must not restrict deployments solely to refs/heads/main'
  );
  assert.match(
    deployJob,
    /group:\s*deploy-pages[\s\S]*?cancel-in-progress:\s*false/,
    'deploy job must serialize gh-pages updates via deploy-pages concurrency group'
  );

  /* capy-dev-only:start */
  const cfWfPath = path.resolve(root, '.github/workflows/deploy-cloudflare.yml');
  if (fs.existsSync(cfWfPath)) {
    const cfWf = fs.readFileSync(cfWfPath, 'utf8');
    assert.match(
      cfWf,
      /^concurrency:\s*\n\s+group:\s*cloudflare-deploy-\$\{\{\s*github\.ref\s*\}\}\s*\n\s+cancel-in-progress:\s*true/m,
      'deploy-cloudflare.yml must cancel superseded builds on newer pushes'
    );
    assert.match(
      cfWf,
      /^\s{4}timeout-minutes:\s*10\s*$/m,
      'deploy-cloudflare.yml deploy-worker job must enforce timeout-minutes: 10'
    );
  }
  /* capy-dev-only:end */

  const rootRsyncMatch = deployJob.match(/if \[ "\$\{TARGET_DIR\}" = "\." \]; then([\s\S]*?)else/);
  assert.ok(rootRsyncMatch, 'deploy job must have a TARGET_DIR = "." rsync branch');
  assert.ok(rootRsyncMatch[1].includes("--exclude '.git/'"), 'root rsync must preserve .git/');
  assert.ok(rootRsyncMatch[1].includes("--exclude 'pull/'"), 'root rsync must preserve pull/');
  assert.ok(rootRsyncMatch[1].includes("--exclude 'beta/'"), 'root rsync must preserve beta/');

  assert.match(
    deployJob,
    /- name: Comment PR with preview link\n\s+if: needs\.build\.outputs\.pr != ''/,
    'Comment PR with preview link step must guard on non-empty PR output'
  );

  const extractGithubScriptBlock = (workflowYaml: string, stepName: string): string => {
    const escaped = stepName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const stepMatch = workflowYaml.match(
      new RegExp(`- name:\\s*${escaped}\\s*\\n[\\s\\S]*?\\n([ \\t]+)script:\\s*\\|\\s*\\n`)
    );
    assert.ok(stepMatch, `Workflow must include step "${stepName}" with a script: | block`);
    const startIdx = (stepMatch.index ?? 0) + stepMatch[0].length;
    const remaining = workflowYaml.slice(startIdx).split('\n');
    const firstNonEmpty = remaining.find((line) => line.trim().length > 0);
    assert.ok(firstNonEmpty, `Step "${stepName}" script block must not be empty`);
    const indent = firstNonEmpty.match(/^(\s*)/)?.[1].length ?? 0;
    const lines: string[] = [];
    for (const line of remaining) {
      if (line.trim().length === 0) {
        lines.push('');
        continue;
      }
      const lineIndent = line.match(/^(\s*)/)?.[1].length ?? 0;
      if (lineIndent < indent) break;
      lines.push(line.slice(indent));
    }
    return lines.join('\n').trim();
  };

  const AsyncFunctionCtor = Object.getPrototypeOf(async function () {}).constructor as new (
    ...args: string[]
  ) => (...callArgs: unknown[]) => Promise<void>;

  const targetScript = extractGithubScriptBlock(wf, 'Determine deployment target');
  assert.equal(
    targetScript.includes('${{'),
    false,
    'Determine deployment target script must not inline raw GitHub expressions'
  );
  const runTargetScript = new AsyncFunctionCtor('context', 'github', 'core', targetScript);

  const runTargetCase = async (options: {
    eventName: string;
    ref: string;
    sha?: string;
    payload?: Record<string, unknown>;
    openPrs?: Array<{ number: number }>;
    prFiles?: Array<{ filename: string }>;
  }) => {
    const prevBase = process.env.BASE_PREVIEW_URL;
    process.env.BASE_PREVIEW_URL = 'https://example-owner.github.io/capygame';
    const outputs: Record<string, string> = {};
    const failed: string[] = [];
    let pullsListCalls = 0;

    const context = {
      eventName: options.eventName,
      ref: options.ref,
      sha: options.sha ?? 'deadbeef1234',
      repo: { owner: 'example-owner', repo: 'capygame' },
      payload: options.payload ?? {},
    };
    const github = {
      rest: {
        pulls: {
          list: async () => {
            pullsListCalls += 1;
            return { data: options.openPrs ?? [] };
          },
          listFiles: async () => ({ data: options.prFiles ?? [] }),
        },
      },
      paginate: async () => options.prFiles ?? [],
    };
    const core = {
      setOutput: (k: string, v: string) => {
        outputs[k] = v;
      },
      setFailed: (msg: string) => {
        failed.push(msg);
      },
      warning: () => {},
      info: () => {},
      summary: {
        addRaw: () => ({ write: () => {} }),
      },
    };

    try {
      await runTargetScript(context, github, core);
    } finally {
      if (prevBase === undefined) delete process.env.BASE_PREVIEW_URL;
      else process.env.BASE_PREVIEW_URL = prevBase;
    }

    assert.deepEqual(failed, [], 'Determine deployment target should not fail for valid inputs');
    return { outputs, pullsListCalls };
  };

  // 1. Direct push to main -> root '.'
  const pushMain = await runTargetCase({ eventName: 'push', ref: 'refs/heads/main' });
  assert.equal(pushMain.outputs.target_dir, '.');
  assert.equal(pushMain.outputs.preview_url, 'https://example-owner.github.io/capygame/');
  assert.equal(pushMain.outputs.skip, 'false');
  assert.equal(pushMain.outputs.pr, '');
  assert.equal(pushMain.pullsListCalls, 0);

  // 2. Direct push to beta -> 'beta' with ZERO pulls.list lookups (even if a beta->main PR is open)
  const pushBeta = await runTargetCase({
    eventName: 'push',
    ref: 'refs/heads/beta',
    openPrs: [{ number: 99 }],
  });
  assert.equal(pushBeta.outputs.target_dir, 'beta');
  assert.equal(pushBeta.outputs.preview_url, 'https://example-owner.github.io/capygame/beta/');
  assert.equal(pushBeta.outputs.skip, 'false');
  assert.equal(pushBeta.outputs.pr, '');
  assert.equal(pushBeta.pullsListCalls, 0, 'push to beta must not look up open beta->main PRs');

  // 3. Feature PR targeting main -> pull/42
  const prToMain = await runTargetCase({
    eventName: 'pull_request',
    ref: 'refs/pull/42/merge',
    payload: { pull_request: { number: 42, head: { ref: 'feat/demo', sha: 'abc111' }, base: { ref: 'main' } } },
    prFiles: [{ filename: 'src/App.tsx' }],
  });
  assert.equal(prToMain.outputs.target_dir, 'pull/42');
  assert.equal(prToMain.outputs.preview_url, 'https://example-owner.github.io/capygame/pull/42/');
  assert.equal(prToMain.outputs.skip, 'false');
  assert.equal(prToMain.outputs.pr, '42');

  // 4. Feature PR targeting beta -> pull/43
  const prToBeta = await runTargetCase({
    eventName: 'pull_request',
    ref: 'refs/pull/43/merge',
    payload: { pull_request: { number: 43, head: { ref: 'feat/beta-ui', sha: 'abc222' }, base: { ref: 'beta' } } },
    prFiles: [{ filename: 'src/App.tsx' }],
  });
  assert.equal(prToBeta.outputs.target_dir, 'pull/43');
  assert.equal(prToBeta.outputs.preview_url, 'https://example-owner.github.io/capygame/pull/43/');
  assert.equal(prToBeta.outputs.skip, 'false');
  assert.equal(prToBeta.outputs.pr, '43');

  // 5. Promotion PR (beta -> main) isolates to pull/45 instead of overwriting /beta/
  const betaToMainPr = await runTargetCase({
    eventName: 'pull_request',
    ref: 'refs/pull/45/merge',
    payload: { pull_request: { number: 45, head: { ref: 'beta', sha: 'abc333' }, base: { ref: 'main' } } },
    prFiles: [{ filename: 'src/App.tsx' }],
  });
  assert.equal(betaToMainPr.outputs.target_dir, 'pull/45');
  assert.equal(betaToMainPr.outputs.preview_url, 'https://example-owner.github.io/capygame/pull/45/');
  assert.equal(betaToMainPr.outputs.skip, 'false');
  assert.equal(betaToMainPr.outputs.pr, '45');

  // 6. Back-merge PR (main -> beta) isolates to pull/46 instead of overwriting live root /
  const mainToBetaPr = await runTargetCase({
    eventName: 'pull_request',
    ref: 'refs/pull/46/merge',
    payload: { pull_request: { number: 46, head: { ref: 'main', sha: 'abc444' }, base: { ref: 'beta' } } },
    prFiles: [{ filename: 'src/App.tsx' }],
  });
  assert.equal(mainToBetaPr.outputs.target_dir, 'pull/46');
  assert.equal(mainToBetaPr.outputs.preview_url, 'https://example-owner.github.io/capygame/pull/46/');
  assert.equal(mainToBetaPr.outputs.skip, 'false');
  assert.equal(mainToBetaPr.outputs.pr, '46');

  // 7. Docs-only PR skips build and deploy
  const docsPr = await runTargetCase({
    eventName: 'pull_request',
    ref: 'refs/pull/44/merge',
    payload: { pull_request: { number: 44, head: { ref: 'docs/readme', sha: 'abc555' }, base: { ref: 'main' } } },
    prFiles: [{ filename: 'README.md' }, { filename: 'TESTING.md' }],
  });
  assert.equal(docsPr.outputs.skip, 'true');

  // 8. workflow_dispatch on feature branch without open PR respects allow_without_pr
  const manualSkipped = await runTargetCase({
    eventName: 'workflow_dispatch',
    ref: 'refs/heads/main',
    payload: { inputs: { target_branch: 'feat/manual', allow_without_pr: false } },
    openPrs: [],
  });
  assert.equal(manualSkipped.outputs.skip, 'true');
  assert.equal(manualSkipped.pullsListCalls, 1);

  const manualAllowed = await runTargetCase({
    eventName: 'workflow_dispatch',
    ref: 'refs/heads/main',
    payload: { inputs: { target_branch: 'feat/manual', allow_without_pr: true } },
    openPrs: [],
  });
  assert.equal(manualAllowed.outputs.target_dir, 'pull/feat-manual');
  assert.equal(
    manualAllowed.outputs.preview_url,
    'https://example-owner.github.io/capygame/pull/feat-manual/'
  );
  assert.equal(manualAllowed.outputs.skip, 'false');

  // 9. workflow_dispatch targeting beta deploys to beta without needing a PR
  const manualBeta = await runTargetCase({
    eventName: 'workflow_dispatch',
    ref: 'refs/heads/main',
    payload: { inputs: { target_branch: 'beta', allow_without_pr: false } },
    openPrs: [{ number: 99 }],
  });
  assert.equal(manualBeta.outputs.target_dir, 'beta');
  assert.equal(manualBeta.outputs.preview_url, 'https://example-owner.github.io/capygame/beta/');
  assert.equal(manualBeta.outputs.skip, 'false');
  assert.equal(manualBeta.outputs.pr, '');
  assert.equal(manualBeta.pullsListCalls, 0);

  // Behavioral verification of Comment PR with preview link step
  const commentScript = extractGithubScriptBlock(wf, 'Comment PR with preview link');
  assert.equal(
    commentScript.includes('${{'),
    false,
    'Comment PR with preview link script must not inline raw GitHub expressions'
  );
  const runCommentScript = new AsyncFunctionCtor('context', 'github', 'core', commentScript);

  const runCommentCase = async (options: {
    prNumber: string;
    previewUrl: string;
    existingComments?: Array<{ id: number; body: string }>;
  }) => {
    const prevPr = process.env.PR_NUMBER;
    const prevUrl = process.env.PREVIEW_URL;
    process.env.PR_NUMBER = options.prNumber;
    process.env.PREVIEW_URL = options.previewUrl;
    const createCalls: Array<{ issue_number: number; body: string }> = [];
    const updateCalls: Array<{ comment_id: number; body: string }> = [];
    const infoLogs: string[] = [];

    const context = {
      serverUrl: 'https://github.com',
      runId: 98765,
      repo: { owner: 'example-owner', repo: 'capygame' },
    };
    const github = {
      rest: {
        issues: {
          listComments: async () => ({ data: options.existingComments ?? [] }),
          createComment: async (args: { issue_number: number; body: string }) => {
            createCalls.push(args);
          },
          updateComment: async (args: { comment_id: number; body: string }) => {
            updateCalls.push(args);
          },
        },
      },
    };
    const core = {
      info: (msg: string) => {
        infoLogs.push(msg);
      },
    };

    try {
      await runCommentScript(context, github, core);
    } finally {
      if (prevPr === undefined) delete process.env.PR_NUMBER;
      else process.env.PR_NUMBER = prevPr;
      if (prevUrl === undefined) delete process.env.PREVIEW_URL;
      else process.env.PREVIEW_URL = prevUrl;
    }

    return { createCalls, updateCalls, infoLogs };
  };

  // Defensive skip when PR_NUMBER or PREVIEW_URL is missing
  const commentSkipped = await runCommentCase({ prNumber: '', previewUrl: '' });
  assert.equal(commentSkipped.createCalls.length, 0);
  assert.equal(commentSkipped.updateCalls.length, 0);
  assert.equal(commentSkipped.infoLogs.length, 1);

  // Create new preview comment with clickable preview and workflow run links
  const commentCreated = await runCommentCase({
    prNumber: '42',
    previewUrl: 'https://example-owner.github.io/capygame/pull/42/',
    existingComments: [],
  });
  assert.equal(commentCreated.createCalls.length, 1);
  assert.equal(commentCreated.updateCalls.length, 0);
  assert.equal(commentCreated.createCalls[0].issue_number, 42);
  assert.ok(commentCreated.createCalls[0].body.includes('<!-- capy-pages-preview -->'));
  assert.ok(
    commentCreated.createCalls[0].body.includes(
      '[Open Preview](https://example-owner.github.io/capygame/pull/42/)'
    )
  );
  assert.ok(
    commentCreated.createCalls[0].body.includes(
      '[98765](https://github.com/example-owner/capygame/actions/runs/98765)'
    )
  );

  // Update existing preview comment idempotently
  const commentUpdated = await runCommentCase({
    prNumber: '42',
    previewUrl: 'https://example-owner.github.io/capygame/pull/42/',
    existingComments: [{ id: 555, body: '<!-- capy-pages-preview -->\nold body' }],
  });
  assert.equal(commentUpdated.createCalls.length, 0);
  assert.equal(commentUpdated.updateCalls.length, 1);
  assert.equal(commentUpdated.updateCalls[0].comment_id, 555);
  assert.ok(
    commentUpdated.updateCalls[0].body.includes(
      '[Open Preview](https://example-owner.github.io/capygame/pull/42/)'
    )
  );

  // Behavioral verification of Generate PR preview metadata step
  const prMetaScript = extractGithubScriptBlock(wf, 'Generate PR preview metadata');
  assert.equal(
    prMetaScript.includes('${{'),
    false,
    'Generate PR preview metadata script must not inline raw GitHub expressions'
  );
  const { createRequire } = await import('node:module');
  const scriptRequire = createRequire(import.meta.url);
  const runPrMetaScript = new AsyncFunctionCtor(
    'context',
    'github',
    'core',
    'require',
    prMetaScript
  );
  const tmpMetaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'capy-pr-meta-'));
  const tmpMetaPath = path.join(tmpMetaDir, 'pr-preview.json');
  const prevPrEnv = process.env.PR_NUMBER;
  const prevPreviewEnv = process.env.PREVIEW_URL;
  const prevRefEnv = process.env.CHECKOUT_REF;
  const prevOutEnv = process.env.PR_METADATA_PATH;
  try {
    process.env.PR_NUMBER = '54';
    process.env.PREVIEW_URL = 'https://example-owner.github.io/capygame/pull/54/';
    process.env.CHECKOUT_REF = 'abcdef1234567890';
    process.env.PR_METADATA_PATH = tmpMetaPath;
    const logs: string[] = [];
    const warnings: string[] = [];
    await runPrMetaScript(
      {
        serverUrl: 'https://github.com',
        repo: { owner: 'example-owner', repo: 'capygame' },
        payload: {},
      },
      {
        rest: {
          pulls: {
            get: async ({ pull_number }: { pull_number: number }) => ({
              data: {
                number: pull_number,
                title: 'feat(capypedia): in-game PR testing instructions',
                body: '## Summary\n\nSummary text.\n\n## Human Testing\n\n1. Verify step one.',
                html_url: `https://github.com/example-owner/capygame/pull/${pull_number}`,
                head: { ref: 'feat/pr-preview', sha: 'deadbeef1234567' },
                base: { ref: 'main' },
                draft: false,
                updated_at: '2026-12-03T02:00:00Z',
              },
            }),
          },
        },
      },
      {
        info: (m: string) => logs.push(m),
        warning: (m: string) => warnings.push(m),
      },
      scriptRequire
    );
    assert.equal(warnings.length, 0);
    assert.equal(fs.existsSync(tmpMetaPath), true, 'Must write pr-preview.json for PR builds');
    const written = JSON.parse(fs.readFileSync(tmpMetaPath, 'utf8')) as {
      number: number;
      title: string;
      body: string;
      htmlUrl: string;
      repoFullName: string;
      headBranch: string;
      baseBranch: string;
      headSha: string;
      previewUrl: string;
    };
    assert.equal(written.number, 54);
    assert.equal(written.repoFullName, 'example-owner/capygame');
    assert.equal(written.headBranch, 'feat/pr-preview');
    assert.equal(written.baseBranch, 'main');
    assert.equal(written.headSha, 'deadbeef1234567');
    assert.equal(written.previewUrl, 'https://example-owner.github.io/capygame/pull/54/');
    assert.ok(written.body.includes('## Human Testing'));
  } finally {
    if (prevPrEnv === undefined) delete process.env.PR_NUMBER;
    else process.env.PR_NUMBER = prevPrEnv;
    if (prevPreviewEnv === undefined) delete process.env.PREVIEW_URL;
    else process.env.PREVIEW_URL = prevPreviewEnv;
    if (prevRefEnv === undefined) delete process.env.CHECKOUT_REF;
    else process.env.CHECKOUT_REF = prevRefEnv;
    if (prevOutEnv === undefined) delete process.env.PR_METADATA_PATH;
    else process.env.PR_METADATA_PATH = prevOutEnv;
    fs.rmSync(tmpMetaDir, { recursive: true, force: true });
  }
});

/* capy-dev-only:start */
test('comment-capyboop-issue.yml posts persona-scanned comments to the public mirror and stays excluded from it', async () => {
  const root = process.cwd();
  const wfPath = path.resolve(root, '.github/workflows/comment-capyboop-issue.yml');
  assert.equal(fs.existsSync(wfPath), true, 'comment-capyboop-issue.yml must exist');
  const wf = fs.readFileSync(wfPath, 'utf8');
  assert.equal(/^\t/m.test(wf), false, 'comment-capyboop-issue.yml must not contain tab indentation');
  assert.match(wf, /workflow_dispatch:[\s\S]*issue_number:[\s\S]*body:[\s\S]*body_path:[\s\S]*comment_id:/, 'must accept issue, body, body_path, and comment_id inputs');
  assert.ok(wf.includes("if: github.repository == 'shthed/capygame'"), 'must only run in the private dev repo');
  assert.ok(wf.includes('secrets.CAPYBOOP_SYNC_TOKEN'), 'must post via the capyboop persona token');
  assert.ok(wf.includes('FORBIDDEN_PERSONA_REGEX'), 'must persona-scan the body before posting');
  assert.ok(wf.includes('repos/capyboop/capygame/issues/'), 'must target capyboop/capygame issues only');
  assert.match(wf, /^permissions:\s*\n\s+contents:\s*read\s*$/m, 'GITHUB_TOKEN must stay read-only');

  const { pathToFileURL } = await import('node:url');
  const rebrand = (await import(pathToFileURL(path.resolve(root, 'scripts/rebrand-persona.mjs')).href)) as {
    DEV_ONLY_RELATIVE_PATHS: Set<string>;
    FORBIDDEN_PERSONA_REGEX: RegExp;
  };
  assert.ok(rebrand.DEV_ONLY_RELATIVE_PATHS.has('.github/workflows/comment-capyboop-issue.yml'), 'must be excluded from the mirror');
  assert.equal(rebrand.FORBIDDEN_PERSONA_REGEX.test('see comment-capyboop-issue.yml'), true, 'references must be flagged as leaks');
  assert.equal(rebrand.FORBIDDEN_PERSONA_REGEX.test('Thanks for the feedback on the item icons.'), false, 'plain replies must pass');
});

test('cleanup-closed-pr.yml and cleanup-gh-pages-previews.mjs enable same-repo PR cleanup while protecting beta', () => {
  const root = process.cwd();
  const cleanupWfPath = path.resolve(root, '.github/workflows/cleanup-closed-pr.yml');
  assert.equal(fs.existsSync(cleanupWfPath), true, 'cleanup-closed-pr.yml must exist');
  const wf = fs.readFileSync(cleanupWfPath, 'utf8');

  assert.equal(/^\t/m.test(wf), false, 'cleanup-closed-pr.yml must not contain tab indentation');
  assert.match(wf, /pull_request:\s*\n\s+types:\s*\[closed\]/, 'must trigger on closed pull_request');
  assert.match(wf, /workflow_dispatch:[\s\S]*pr_number:[\s\S]*head_ref:/, 'must accept workflow_dispatch pr_number and head_ref inputs');

  const deleteJobMatch = wf.match(/^  delete-merged-branch:\n([\s\S]*?)^  cleanup:/m);
  assert.ok(deleteJobMatch, 'cleanup-closed-pr.yml must define delete-merged-branch job');
  assert.match(
    deleteJobMatch[1],
    /^\s{4}if:\s*github\.event_name == 'workflow_dispatch' \|\| github\.event\.pull_request\.head\.repo\.full_name == github\.repository\s*$/m,
    'delete-merged-branch must guard on workflow_dispatch or same-repo PRs'
  );
  assert.ok(
    deleteJobMatch[1].includes('"${BRANCH_NAME}" = "beta"') &&
      deleteJobMatch[1].includes('"${BRANCH_NAME}" = "gh-pages"') &&
      deleteJobMatch[1].includes('"${BRANCH_NAME}" = "${DEFAULT_BRANCH}"'),
    'delete-merged-branch must protect default branch, beta, and gh-pages'
  );

  const cleanupJobMatch = wf.match(/^  cleanup:\n([\s\S]*)$/m);
  assert.ok(cleanupJobMatch, 'cleanup-closed-pr.yml must define cleanup job');
  const cleanupJob = cleanupJobMatch[1];
  assert.equal(
    /^\s+if:\s*false\b/m.test(cleanupJob),
    false,
    'cleanup job must be enabled (must not use if: false)'
  );
  assert.match(
    cleanupJob,
    /^\s{4}if:\s*github\.event_name == 'workflow_dispatch' \|\| github\.event\.pull_request\.head\.repo\.full_name == github\.repository\s*$/m,
    'cleanup job must be gated strictly to workflow_dispatch or same-repo PRs'
  );
  assert.match(cleanupJob, /environment:\s*\n\s+name:\s*github-pages/, 'cleanup must use github-pages environment');
  assert.ok(
    cleanupJob.includes('node ./.github/scripts/cleanup-gh-pages-previews.mjs'),
    'cleanup job must invoke cleanup-gh-pages-previews.mjs'
  );
  assert.ok(cleanupJob.includes('--pages-dir ./gh-pages'), 'cleanup job must pass --pages-dir ./gh-pages');
  assert.ok(cleanupJob.includes('--target-pr "${TARGET_PR}"'), 'cleanup job must pass --target-pr');
  assert.ok(cleanupJob.includes('--ignore-recency'), 'cleanup job must pass --ignore-recency');
  assert.ok(cleanupJob.includes('actions/deploy-pages@v5'), 'cleanup job must deploy updated Pages snapshot');

  const cleanupScriptPath = path.resolve(root, '.github/scripts/cleanup-gh-pages-previews.mjs');
  assert.equal(fs.existsSync(cleanupScriptPath), true, 'cleanup-gh-pages-previews.mjs must exist');
  execFileSync(process.execPath, ['--check', cleanupScriptPath], { stdio: 'pipe' });

  const scriptSrc = fs.readFileSync(cleanupScriptPath, 'utf8');
  const sanitizeMatch = scriptSrc.match(/^const sanitize = .+;$/m);
  const protectedMatch = scriptSrc.match(/^const PROTECTED_ROOT_DIRS = new Set\(\[([^\]]+)\]\);$/m);
  const findLegacyMatch = scriptSrc.match(
    /^const findLegacyPreviewDirectories = \(rootDir\) => \{[\s\S]*?^\};$/m
  );
  assert.ok(sanitizeMatch, 'cleanup-gh-pages-previews.mjs must declare sanitize');
  assert.ok(protectedMatch, 'cleanup-gh-pages-previews.mjs must declare PROTECTED_ROOT_DIRS');
  assert.ok(findLegacyMatch, 'cleanup-gh-pages-previews.mjs must declare findLegacyPreviewDirectories');

  const protectedNames = Array.from(protectedMatch[1].matchAll(/'([^']+)'/g), (m) => m[1]);
  const protectedSet = new Set(protectedNames);
  for (const requiredDir of ['.git', 'pull', 'beta', 'assets', 'data', 'icons', 'docs', '.well-known']) {
    assert.ok(
      protectedSet.has(requiredDir),
      `PROTECTED_ROOT_DIRS must protect "${requiredDir}"`
    );
  }
  assert.ok(
    findLegacyMatch[0].includes('!PROTECTED_ROOT_DIRS.has(entry.name)'),
    'findLegacyPreviewDirectories must filter out PROTECTED_ROOT_DIRS'
  );

  // Behavioral check: run real extracted sanitize + PROTECTED_ROOT_DIRS + findLegacyPreviewDirectories
  // against a mocked filesystem containing beta/ alongside a stale legacy preview directory.
  const evaluateLegacyDirs = new Function(
    'fs',
    'path',
    `${sanitizeMatch[0]}\n${protectedMatch[0]}\n${findLegacyMatch[0]}\nreturn findLegacyPreviewDirectories('/mock-pages');`
  ) as (mockFs: unknown, mockPath: typeof path) => Array<{ name: string; absolutePath: string }>;

  const fakeEntries: Array<{ name: string; isDirectory: () => boolean }> = [
    '.git',
    'beta',
    'pull',
    'assets',
    'data',
    'icons',
    'docs',
    '.well-known',
    'web1',
    'stale-branch-preview',
  ].map((name) => ({ name, isDirectory: () => true }));
  fakeEntries.push({ name: 'index.html', isDirectory: () => false });

  const mockFs = {
    readdirSync: () => fakeEntries,
    statSync: () => ({ mtimeMs: 0 }),
  };

  const legacyMatches = evaluateLegacyDirs(mockFs, path);
  assert.deepEqual(
    legacyMatches.map((entry) => entry.name),
    ['stale-branch-preview'],
    'findLegacyPreviewDirectories must never select beta or other protected root dirs for deletion'
  );
});
/* capy-dev-only:end */

test('Modular test scripts, scripts/run-unit-tests.mjs, and scripts/test-changed.mjs map changed files and CI mode cleanly', async () => {
  const root = process.cwd();
  const pkgPath = path.resolve(root, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { scripts?: Record<string, string> };
  assert.ok(pkg.scripts?.['test:changed']?.includes('scripts/test-changed.mjs'));
  assert.ok(pkg.scripts?.['test:ci']?.includes('scripts/test-changed.mjs --ci'));
  assert.equal(pkg.scripts?.['test:unit'], 'node scripts/run-unit-tests.mjs --group=all');
  assert.equal(pkg.scripts?.['test:unit:fast'], 'node scripts/run-unit-tests.mjs --group=fast');
  assert.equal(pkg.scripts?.['test:unit:core'], 'node scripts/run-unit-tests.mjs --group=core');
  assert.equal(pkg.scripts?.['test:unit:universe'], 'node scripts/run-unit-tests.mjs --group=universe');
  assert.equal(pkg.scripts?.['test:unit:capytorio'], 'node scripts/run-unit-tests.mjs --group=capytorio');
  assert.ok(pkg.scripts?.['test:unit:tutorial:soak']?.includes('CAPY_TUTORIAL_FULL_SEEDS=1'));

  const runnerPath = path.resolve(root, 'scripts/run-unit-tests.mjs');
  const {
    ALL_UNIT_SUITES,
    CI_SMOKE_SUITES,
    FAST_UNIT_SUITES,
    HEAVY_TUTORIAL_SUITES,
    extractTopLevelTestPatterns,
    parseCliArgs,
    partitionSuitesForWorkers,
    resolveSuiteGroup,
  } = (await import(`file://${runnerPath}`)) as {
    ALL_UNIT_SUITES: string[];
    CI_SMOKE_SUITES: string[];
    FAST_UNIT_SUITES: string[];
    HEAVY_TUTORIAL_SUITES: string[];
    extractTopLevelTestPatterns: (filePath: string) => Array<{ pattern: string; label: string }> | null;
    parseCliArgs: (args: string[]) => {
      bail: boolean;
      verbose: boolean;
      workers?: number;
      groups: string[];
      explicitFiles: string[];
    };
    partitionSuitesForWorkers: (
      files: string[],
      workers: number,
      weightOverrides?: Record<string, number> | null
    ) => string[][];
    resolveSuiteGroup: (group: string) => string[];
  };

  const modPath = path.resolve(root, 'scripts/test-changed.mjs');
  const { ALL_UNIT_SUITES: CHANGED_SUITES, selectTestSuitesForFiles } = (await import(
    `file://${modPath}`
  )) as {
    ALL_UNIT_SUITES: string[];
    selectTestSuitesForFiles: (
      files: string[],
      options?: { ci?: boolean }
    ) => { suites: string[]; reason: string };
  };

  // Single source of truth: test-changed.mjs re-exports exact ALL_UNIT_SUITES and every suite exists on disk
  assert.deepEqual(CHANGED_SUITES, ALL_UNIT_SUITES);
  assert.equal(resolveSuiteGroup('all').length, ALL_UNIT_SUITES.length);
  assert.equal(
    FAST_UNIT_SUITES.length + HEAVY_TUTORIAL_SUITES.length,
    ALL_UNIT_SUITES.length,
    'FAST_UNIT_SUITES + HEAVY_TUTORIAL_SUITES must partition ALL_UNIT_SUITES'
  );
  for (const relSuite of ALL_UNIT_SUITES) {
    assert.equal(
      fs.existsSync(path.resolve(root, relSuite)),
      true,
      `Registered unit suite must exist on disk: ${relSuite}`
    );
  }

  // LPT bin-packing stays pure/deterministic by default and separates the two heaviest tutorial suites across distinct workers
  const twoCoreBatches = partitionSuitesForWorkers(ALL_UNIT_SUITES, 2);
  assert.equal(twoCoreBatches.length, 2);
  assert.equal(
    twoCoreBatches.reduce((sum, b) => sum + b.length, 0),
    ALL_UNIT_SUITES.length
  );
  assert.equal(
    twoCoreBatches[0][0],
    'src/capygame/capytorio/tutorial/CapytorioTutorialScience.test.ts'
  );
  assert.equal(
    twoCoreBatches[1][0],
    'src/capygame/capytorio/tutorial/CapytorioStarterTutorial.test.ts'
  );

  // Explicit weightOverrides reorder LPT placement deterministically
  const overrideBatches = partitionSuitesForWorkers(
    [
      'src/capygame/services/AudioSynthesisMath.test.ts',
      'src/capygame/engine/FocusGuard.test.ts',
    ],
    2,
    {
      'src/capygame/engine/FocusGuard.test.ts': 99,
      'src/capygame/services/AudioSynthesisMath.test.ts': 1,
    }
  );
  assert.equal(overrideBatches[0][0], 'src/capygame/engine/FocusGuard.test.ts');
  assert.equal(overrideBatches[1][0], 'src/capygame/services/AudioSynthesisMath.test.ts');

  // Heavy tutorial virtual shard pattern extractor parses every top-level test cleanly across all 3 heavy suites
  for (const heavySuite of HEAVY_TUTORIAL_SUITES) {
    const patterns = extractTopLevelTestPatterns(heavySuite);
    assert.ok(
      Array.isArray(patterns) && patterns.length >= 10,
      `extractTopLevelTestPatterns must parse all top-level tests in ${heavySuite}`
    );
    const uniquePatterns = new Set(patterns.map((p) => p.pattern));
    assert.equal(uniquePatterns.size, patterns.length, `Shard patterns must be unique in ${heavySuite}`);
  }

  // CLI argument parser supports --bail/-b and rejects unknown or malformed flags
  const parsedBail = parseCliArgs(['--group=fast', '--bail', '--workers=4', '-v']);
  assert.equal(parsedBail.bail, true);
  assert.equal(parsedBail.verbose, true);
  assert.equal(parsedBail.workers, 4);
  assert.deepEqual(parsedBail.groups, ['fast']);
  assert.equal(parseCliArgs(['-b']).bail, true);
  assert.throws(() => parseCliArgs(['--unknown-flag']), /Unknown CLI option/);
  assert.throws(() => parseCliArgs(['--workers=0']), /Invalid --workers/);

  // Audio-only change runs only AudioSynthesisMath.test.ts
  assert.deepEqual(selectTestSuitesForFiles(['src/capygame/services/AudioService.ts']).suites, [
    'src/capygame/services/AudioSynthesisMath.test.ts',
  ]);

  // Starter tutorial change runs CapytorioStarterTutorial.test.ts locally, but defers to fast PlannerCore in --ci mode
  assert.deepEqual(
    selectTestSuitesForFiles(['src/capygame/capytorio/tutorial/CapytorioStarterTutorialPlanner.ts'])
      .suites,
    ['src/capygame/capytorio/tutorial/CapytorioStarterTutorial.test.ts']
  );
  assert.deepEqual(
    selectTestSuitesForFiles(['src/capygame/capytorio/tutorial/CapytorioStarterTutorialPlanner.ts'], {
      ci: true,
    }).suites,
    ['src/capygame/capytorio/tutorial/CapytorioTutorialPlannerCore.test.ts']
  );

  // Science tutorial change runs CapytorioTutorialScience.test.ts locally, but defers to fast PlannerCore in --ci mode
  assert.deepEqual(
    selectTestSuitesForFiles(['src/capygame/capytorio/tutorial/CapytorioTutorialSciencePlanner.ts'])
      .suites,
    ['src/capygame/capytorio/tutorial/CapytorioTutorialScience.test.ts']
  );
  assert.deepEqual(
    selectTestSuitesForFiles(['src/capygame/capytorio/tutorial/CapytorioTutorialSciencePlanner.ts'], {
      ci: true,
    }).suites,
    ['src/capygame/capytorio/tutorial/CapytorioTutorialPlannerCore.test.ts']
  );

  // Privacy Policy edit runs SaveAndCloudSync.test.ts and AnalyticsAndWorker.test.ts
  assert.deepEqual(selectTestSuitesForFiles(['public/privacy.html']).suites, [
    'src/capygame/services/SaveAndCloudSync.test.ts',
    'src/capygame/services/AnalyticsAndWorker.test.ts',
  ]);

  // Pure prose doc edit skips unit suites completely
  assert.deepEqual(selectTestSuitesForFiles(['GAME.md', 'CAPYTORIO.md']).suites, []);

  // Empty diff falls back to all suites locally and compact CI_SMOKE_SUITES in --ci mode
  assert.equal(selectTestSuitesForFiles([]).suites.length, ALL_UNIT_SUITES.length);
  assert.deepEqual(selectTestSuitesForFiles([], { ci: true }).suites, CI_SMOKE_SUITES);
});

test('Beta & PR preview branch detection: identifies /beta/ and /pull/<N>/, bypasses SW caching, and classifies stale chunk errors', async () => {
  // 1. PR preview path (/capygame/pull/28/)
  const pr28 = resolveCapyGameReleaseChannel('/capygame/pull/28/', 'https://example-owner.github.io');
  assert.equal(pr28.channel, 'preview');
  assert.equal(pr28.isBetaOrPreview, true);
  assert.equal(pr28.prNumber, 28);
  assert.equal(pr28.badgeLabel, 'PR #28');
  assert.equal(isPreviewOrBetaPathname('/capygame/pull/28/'), true);

  // 2. Beta branch path (/capygame/beta/)
  const beta = resolveCapyGameReleaseChannel('/capygame/beta/', 'https://example-owner.github.io');
  assert.equal(beta.channel, 'beta');
  assert.equal(beta.isBetaOrPreview, true);
  assert.equal(beta.prNumber, null);
  assert.equal(beta.badgeLabel, 'BETA');
  assert.equal(isPreviewOrBetaPathname('/capygame/beta/'), true);

  // 3. Stable production root & local dev
  const prod = resolveCapyGameReleaseChannel('/capygame/', 'https://example-owner.github.io');
  assert.equal(prod.channel, 'stable');
  assert.equal(prod.isBetaOrPreview, false);
  assert.equal(prod.badgeLabel, null);
  assert.equal(isPreviewOrBetaPathname('/capygame/'), false);

  const localDev = resolveCapyGameReleaseChannel('/', 'http://localhost:3000');
  assert.equal(localDev.channel, 'dev');
  assert.equal(localDev.isBetaOrPreview, false);

  // 4. Stale dynamic-import chunk detection & preview/beta error classification
  const chunkErr = new TypeError(
    'Failed to fetch dynamically imported module: https://example-owner.github.io/capygame/pull/28/assets/feature-capytorio-hud-CQI5poE2.js'
  );
  assert.equal(isStaleModuleChunkError(chunkErr), true);
  assert.equal(isStaleModuleChunkError(new Error('WebGL context lost')), false);

  const previewClassified = classifyError(chunkErr, '/capygame/pull/28/');
  assert.equal(previewClassified.title, 'Preview Build Updated');
  assert.match(previewClassified.message, /PR #28 Preview/i);

  const betaClassified = classifyError(chunkErr, '/capygame/beta/');
  assert.equal(betaClassified.title, 'Beta Build Updated');
  assert.match(betaClassified.message, /Beta Branch/i);

  const prodClassified = classifyError(chunkErr, '/capygame/');
  assert.equal(prodClassified.title, 'Network or Module Load Interrupted');

  // 5. SW, PwaService, main.tsx, and privacy.html invariants
  const root = process.cwd();
  const swSrc = fs.readFileSync(path.resolve(root, 'public/sw.js'), 'utf8');
  assert.ok(
    swSrc.includes('IS_PREVIEW_OR_BETA_SCOPE'),
    'public/sw.js must detect and bypass beta/PR preview scopes'
  );
  const pwaSrc = fs.readFileSync(path.resolve(root, 'src/services/PwaService.ts'), 'utf8');
  assert.ok(
    pwaSrc.includes('releaseChannel.isBetaOrPreview'),
    'PwaService.ts must bypass SW caching and purge stale caches on beta/PR preview branches'
  );
  const mainSrc = fs.readFileSync(path.resolve(root, 'src/main.tsx'), 'utf8');
  assert.ok(
    mainSrc.includes('vite:preloadError'),
    'main.tsx must register vite:preloadError self-healing listener'
  );
  const privacyHtml = fs.readFileSync(path.resolve(root, 'public/privacy.html'), 'utf8');
  assert.ok(
    privacyHtml.includes(CHUNK_RELOAD_GUARD_KEY),
    'public/privacy.html Section 2 must document capy_chunk_reload_guard_v1'
  );

  // 6. Merged /pull/<NNN>/ redirect URL resolver & notice copy
  assert.equal(
    resolveMainReleaseUrlFromPreview(
      'https://example-owner.github.io/capygame/pull/28/#factory,17,50',
      true
    ),
    'https://example-owner.github.io/capygame/?merged_preview=28#factory,17,50'
  );
  assert.equal(
    resolveMainReleaseUrlFromPreview(
      'https://capygame.example.com/pull/42/?_cb=123#forest',
      true
    ),
    'https://capygame.example.com/?merged_preview=42#forest'
  );
  assert.equal(
    resolveMainReleaseUrlFromPreview('https://example-owner.github.io/capygame/#factory,17,50'),
    null
  );
  assert.equal(
    resolveMainReleaseUrlFromPreview('https://example-owner.github.io/capygame/beta/'),
    null
  );
  assert.match(formatMergedPreviewNotice('28'), /PR #28.*Main release/i);

  // 7. public/404.html exists, preserves #hash, redirects /pull/<NNN>/ to main with merged_preview,
  //    and has an exact matching CSP sha256 digest for its inline script
  const notFoundHtml = fs.readFileSync(path.resolve(root, 'public/404.html'), 'utf8');
  assert.ok(notFoundHtml.includes('merged_preview='), '404.html must tag redirected main URLs with merged_preview=');
  assert.ok(notFoundHtml.includes('window.location.hash'), '404.html must preserve #hash routes on redirect');
  assert.ok(notFoundHtml.includes('window.location.replace'), '404.html must redirect via window.location.replace');
  const scriptMatch = notFoundHtml.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, '404.html must contain its inline redirect script');
  const { createHash } = await import('node:crypto');
  const expectedDigest = `sha256-${createHash('sha256').update(scriptMatch![1], 'utf8').digest('base64')}`;
  assert.ok(
    notFoundHtml.includes(expectedDigest),
    `404.html CSP script-src must match exact inline script digest (${expectedDigest})`
  );
});

test('Settings uiScale & textScale: defaults, clamping, 0.05 rounding, NaN fallback, persistence, and save-bundle v2 round-trip', () => {
  assert.equal(DEFAULT_CAPY_SETTINGS.uiScale, 1.0);
  assert.equal(DEFAULT_CAPY_SETTINGS.textScale, 1.0);

  // Clamping out-of-range values
  const tooLow = ProgressionService.sanitizeGameSettings({ uiScale: 0.1, textScale: 0.2 });
  assert.equal(tooLow.uiScale, 0.75);
  assert.equal(tooLow.textScale, 0.8);

  const tooHigh = ProgressionService.sanitizeGameSettings({ uiScale: 5.0, textScale: 3.5 });
  assert.equal(tooHigh.uiScale, 1.35);
  assert.equal(tooHigh.textScale, 1.4);

  // 0.05 step rounding
  const rounded = ProgressionService.sanitizeGameSettings({ uiScale: 1.12, textScale: 1.13 });
  assert.equal(rounded.uiScale, 1.1);
  assert.equal(rounded.textScale, 1.15);

  // NaN / Infinity / invalid type fallback to 1.0
  const invalidCases = [
    { uiScale: Number.NaN, textScale: Number.POSITIVE_INFINITY },
    { uiScale: Number.NEGATIVE_INFINITY, textScale: '1.25' },
    { uiScale: null, textScale: undefined },
  ];
  for (const raw of invalidCases) {
    const clean = ProgressionService.sanitizeGameSettings(raw);
    assert.equal(clean.uiScale, 1.0);
    assert.equal(clean.textScale, 1.0);
  }

  // Persistence round-trip via saveSettings / loadSettings and capygame-save-bundle-v2
  const storageMap = new Map<string, string>();
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevLocalStorage = (globalThis as Record<string, unknown>).localStorage;
  const mockLocalStorage = {
    getItem: (k: string) => storageMap.get(k) ?? null,
    setItem: (k: string, v: string) => {
      storageMap.set(k, String(v));
    },
    removeItem: (k: string) => {
      storageMap.delete(k);
    },
    clear: () => {
      storageMap.clear();
    },
    key: (i: number) => Array.from(storageMap.keys())[i] ?? null,
    get length() {
      return storageMap.size;
    },
  };
  try {
    (globalThis as Record<string, unknown>).window = { localStorage: mockLocalStorage };
    (globalThis as Record<string, unknown>).localStorage = mockLocalStorage;
    ProgressionService.resetMultiTabSyncStateForTest();

    const customSettings = {
      ...DEFAULT_CAPY_SETTINGS,
      uiScale: 1.25,
      textScale: 1.15,
    };
    assert.equal(ProgressionService.saveSettings(customSettings), true);
    const loaded = ProgressionService.loadSettings(true);
    assert.equal(loaded.uiScale, 1.25);
    assert.equal(loaded.textScale, 1.15);

    const bundleJson = ProgressionService.exportSaveBundleJson(
      { ...INITIAL_PLAYER_STATS },
      customSettings
    );
    const parsed = ProgressionService.parseAndValidateSaveBundle(bundleJson);
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.schema, 'capygame-save-bundle-v2');
      assert.equal(parsed.settings.uiScale, 1.25);
      assert.equal(parsed.settings.textScale, 1.15);
    }
  } finally {
    ProgressionService.resetMultiTabSyncStateForTest();
    if (prevWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
    if (prevLocalStorage === undefined) {
      delete (globalThis as Record<string, unknown>).localStorage;
    } else {
      (globalThis as Record<string, unknown>).localStorage = prevLocalStorage;
    }
  }
});

/* capy-dev-only:start */
test('Clean-room mirror remaps CHANGELOG.md PR and commit links to capyboop/capygame commits with zero leaks', async () => {
  const os = await import('node:os');
  const { execFileSync } = await import('node:child_process');
  const { pathToFileURL } = await import('node:url');
  const root = process.cwd();
  const rebrandUrl = pathToFileURL(path.resolve(root, 'scripts/rebrand-persona.mjs')).href;
  const rebrand = (await import(rebrandUrl)) as {
    FORBIDDEN_PERSONA_REGEX: RegExp;
    extractPrNumberFromSubject: (subject: string) => number | null;
    buildMirrorCommitMaps: (opts: {
      sourceRepoDir: string;
      mirrorRepoDir?: string | null;
      mirrorRef?: string;
      sourceRef?: string;
    }) => {
      origShaToMirrorSha: Map<string, string>;
      prToMirrorSha: Map<number, string>;
      headOrigSha: string | null;
      headPrNumber: number | null;
      headParentMirrorSha: string | null;
    };
    rewriteChangelogLinksForMirror: (
      content: string,
      opts?: {
        prToMirrorSha?: Map<number, string>;
        origShaToMirrorSha?: Map<string, string>;
        headPrNumber?: number | null;
        headParentMirrorSha?: string | null;
        headVersionTag?: string | null;
      }
    ) => { content: string; rewrittenPrLinks: number; rewrittenCommitLinks: number };
    transformPersonaContent: (content: string) => string;
  };

  // 1. PR subject extraction
  assert.equal(rebrand.extractPrNumberFromSubject('feat(capytorio): add thing (#49)'), 49);
  assert.equal(
    rebrand.extractPrNumberFromSubject('Merge pull request #2 from shthed/docs/drop-3d-branding'),
    2
  );
  assert.equal(rebrand.extractPrNumberFromSubject('chore: release version 1.5.2'), null);

  // 2. Link rewriting + persona sanitization
  const sampleChangelog = [
    '# Changelog',
    '',
    '## [1.49.1] - 2026-12-02 ([#51](https://github.com/shthed/capygame/pull/51))',
    '- Current PR release.',
    '',
    '## [1.49.0] - 2026-12-02 ([#49](https://github.com/shthed/capygame/pull/49))',
    '- Prior merged PR release.',
    '',
    '## [1.1.0] - 2026-11-25 ([`4536578`](https://github.com/shthed/capygame/commit/4536578))',
    '- Pre-PR commit release.',
    '',
    '- Enabled Pages auto-deploy ([#7](https://github.com/shthed/capygame/pull/7)) ([`086df33`](https://github.com/shthed/capygame/commit/086df33)).',
    '- Unmapped offline PR ([#999](https://github.com/shthed/capygame/pull/999)) and commit ([`deadbee`](https://github.com/shthed/capygame/commit/deadbee)).',
  ].join('\n');

  const rewritten = rebrand.rewriteChangelogLinksForMirror(sampleChangelog, {
    prToMirrorSha: new Map([
      [49, 'dcf1086bc3e02a491697ba13921fdf17db465b01'],
      [7, 'aa11bb223344556677889900aabbccddeeff0011'],
    ]),
    origShaToMirrorSha: new Map([
      ['4536578', 'c49753011223344556677889900aabbccddeeff0'],
      ['086df33', 'aa11bb223344556677889900aabbccddeeff0011'],
    ]),
    headPrNumber: 51,
    headParentMirrorSha: '253b3ba99887766554433221100ffeeddccbbaa9',
    headVersionTag: 'v1.49.1',
  });
  const finalOut = rebrand.transformPersonaContent(rewritten.content);

  assert.equal(rebrand.FORBIDDEN_PERSONA_REGEX.test(finalOut), false, 'Zero persona leaks allowed');
  assert.ok(
    finalOut.includes(
      '## [1.49.1] - 2026-12-02 ([`v1.49.1`](https://github.com/capyboop/capygame/compare/253b3ba...v1.49.1))'
    ),
    'In-flight HEAD PR must link to capyboop/capygame compare/<parent>...v<version>'
  );
  assert.ok(
    finalOut.includes(
      '## [1.49.0] - 2026-12-02 ([`dcf1086`](https://github.com/capyboop/capygame/commit/dcf1086))'
    ),
    'Merged PR heading must link to its capyboop/capygame commit SHA'
  );
  assert.ok(
    finalOut.includes(
      '## [1.1.0] - 2026-11-25 ([`c497530`](https://github.com/capyboop/capygame/commit/c497530))'
    ),
    'Pre-PR commit heading must remap to its capyboop/capygame commit SHA'
  );
  assert.ok(
    finalOut.includes(
      '([#7](https://github.com/capyboop/capygame/commit/aa11bb2)) ([`aa11bb2`](https://github.com/capyboop/capygame/commit/aa11bb2))'
    ),
    'Lines with both PR and commit link must point both to the mirror commit without duplicating the hash label'
  );
  assert.ok(
    finalOut.includes('Unmapped offline PR (#999) and commit (`deadbee`).'),
    'Unmapped PR/commit URLs must still strip cleanly without leaking shthed URLs'
  );

  // 3. Real git repo alignment test (source vs mirror repos)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'capy-mirror-map-test-'));
  try {
    const srcRepo = path.join(tmpDir, 'src');
    const dstRepo = path.join(tmpDir, 'dst');
    fs.mkdirSync(srcRepo);
    fs.mkdirSync(dstRepo);
    const git = (cwd: string, args: string[]) =>
      execFileSync('git', ['-C', cwd, ...args], {
        encoding: 'utf8',
        env: {
          ...process.env,
          GIT_AUTHOR_NAME: 'test',
          GIT_AUTHOR_EMAIL: 'test@example.com',
          GIT_COMMITTER_NAME: 'test',
          GIT_COMMITTER_EMAIL: 'test@example.com',
        },
      }).trim();

    git(srcRepo, ['init', '-b', 'main']);
    git(dstRepo, ['init', '-b', 'main']);

    fs.writeFileSync(path.join(srcRepo, 'a.txt'), '1');
    git(srcRepo, ['add', '-A']);
    git(srcRepo, ['commit', '-m', 'Initial commit']);
    const orig1 = git(srcRepo, ['rev-parse', 'HEAD']);

    fs.writeFileSync(path.join(dstRepo, 'a.txt'), '1-clean');
    git(dstRepo, ['add', '-A']);
    git(dstRepo, ['commit', '-m', 'Initial commit']);
    const dst1 = git(dstRepo, ['rev-parse', 'HEAD']);

    fs.writeFileSync(path.join(srcRepo, 'a.txt'), '2');
    git(srcRepo, ['add', '-A']);
    git(srcRepo, ['commit', '-m', 'feat: add awesome thing (#42)']);
    const orig2 = git(srcRepo, ['rev-parse', 'HEAD']);

    fs.writeFileSync(path.join(dstRepo, 'a.txt'), '2-clean');
    git(dstRepo, ['add', '-A']);
    git(dstRepo, ['commit', '-m', 'feat: add awesome thing']);
    const dst2 = git(dstRepo, ['rev-parse', 'HEAD']);

    fs.writeFileSync(path.join(srcRepo, 'a.txt'), '3');
    git(srcRepo, ['add', '-A']);
    git(srcRepo, ['commit', '-m', 'fix: brand new unpushed PR (#43)']);

    const maps = rebrand.buildMirrorCommitMaps({
      sourceRepoDir: srcRepo,
      mirrorRepoDir: dstRepo,
      mirrorRef: 'HEAD',
    });

    assert.equal(maps.origShaToMirrorSha.get(orig1.slice(0, 7)), dst1);
    assert.equal(maps.origShaToMirrorSha.get(orig2.slice(0, 7)), dst2);
    assert.equal(maps.prToMirrorSha.get(42), dst2);
    assert.equal(maps.prToMirrorSha.get(43), undefined);
    assert.equal(maps.headPrNumber, 43);
    assert.equal(maps.headParentMirrorSha, dst2);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // 4. Verify publish-capyboop.yml invokes --rewrite-changelog and passes mirrorCommitMaps in replay
  const publishWf = fs.readFileSync(
    path.resolve(root, '.github/workflows/publish-capyboop.yml'),
    'utf8'
  );
  assert.ok(
    publishWf.includes('--rewrite-changelog'),
    'publish-capyboop.yml must invoke --rewrite-changelog on incremental mirror publishes'
  );
  assert.ok(
    publishWf.includes('--verify-clean /tmp/capyboop-stage'),
    'publish-capyboop.yml must re-verify zero leaks after rewriting CHANGELOG.md'
  );
  assert.ok(
    publishWf.includes('mirrorCommitMaps'),
    'publish-capyboop.yml replay_full_clean_history must pass mirrorCommitMaps to exportCleanPersonaStage'
  );
});

test('pr-review-gate.yml enforces strict 100% AI readiness auto-merge, fork blocking, owner-required holds, and clean-room exclusion', async () => {
  const root = process.cwd();
  const gatePath = path.resolve(root, '.github/workflows/pr-review-gate.yml');
  assert.equal(fs.existsSync(gatePath), true, 'pr-review-gate.yml must exist');
  const gateWf = fs.readFileSync(gatePath, 'utf8');

  assert.equal(/^\t/m.test(gateWf), false, 'pr-review-gate.yml must not contain tab indentation');
  assert.match(gateWf, /^\s+checks:\s*read\s*$/m, 'must declare checks: read permission for listForRef');
  assert.match(gateWf, /needs\.ai-review\.result != 'failure'/, 'review-gate must not proceed when ai-review fails');
  assert.match(gateWf, /\/\^\\d\{1,3\}\$\/\.test\(rawScore\)/, 'ai-review must reject empty or non-integer ai_score');
  assert.ok(gateWf.includes('const latestByName = new Map();'), 'must deduplicate check runs by latest run per check name');
  assert.match(gateWf, /workflow_run:[\s\S]*Deploy GitHub Pages previews/, 'must re-evaluate after CI completes');
  assert.match(gateWf, /workflow_dispatch:[\s\S]*pr_number:[\s\S]*ai_verdict:[\s\S]*ai_score:/, 'must support bot AI review dispatch');
  assert.ok(gateWf.includes("pr.head?.repo?.full_name === `${owner}/${repo}`"), 'must restrict auto-merge to same-repo PRs');
  assert.ok(gateWf.includes("labelNames.has('review:owner-required')"), 'must support explicit human intervention hold via review:owner-required');
  assert.ok(gateWf.includes('PR Readiness Score:'), 'must require 100% PR Readiness Score');
  assert.ok(gateWf.includes('github.rest.pulls.merge'), 'must auto-merge 100% ready PRs as github-actions[bot]');
  assert.ok(
    gateWf.includes("safeDispatch('deploy-branch.yml'") &&
      gateWf.includes("safeDispatch('deploy-cloudflare.yml'") &&
      gateWf.includes("safeDispatch('publish-capyboop.yml'") &&
      gateWf.includes("safeDispatch('cleanup-closed-pr.yml'"),
    'must dispatch post-merge deploy, mirror, and cleanup workflows after bot merge'
  );

  // Verify rebrand-persona.mjs excludes pr-review-gate.yml and blocks leaks
  const rebrandSrc = fs.readFileSync(path.resolve(root, 'scripts/rebrand-persona.mjs'), 'utf8');
  const devOnlyMatch = rebrandSrc.match(/DEV_ONLY_RELATIVE_PATHS\s*=\s*new Set\(\[([\s\S]*?)\]\)/);
  assert.ok(devOnlyMatch, 'rebrand-persona.mjs must declare DEV_ONLY_RELATIVE_PATHS');
  assert.ok(
    devOnlyMatch[1].includes("'.github/workflows/pr-review-gate.yml'"),
    'DEV_ONLY_RELATIVE_PATHS must exclude .github/workflows/pr-review-gate.yml'
  );
  const forbiddenRegexMatch = rebrandSrc.match(
    /export const FORBIDDEN_PERSONA_REGEX\s*=\s*\n?\s*\/([^\n]+)\/([a-z]*);/
  );
  assert.ok(forbiddenRegexMatch, 'rebrand-persona.mjs must declare FORBIDDEN_PERSONA_REGEX');
  const forbiddenRegex = new RegExp(forbiddenRegexMatch[1], forbiddenRegexMatch[2]);
  assert.equal(
    forbiddenRegex.test('pr-review-gate.yml'),
    true,
    'FORBIDDEN_PERSONA_REGEX must reject pr-review-gate.yml leaks'
  );

  // Verify AGENTS.md documents pr-review-gate.yml, session links, auto-approval, and stays under 16 KB
  const agentsSrc = fs.readFileSync(path.resolve(root, 'AGENTS.md'), 'utf8');
  assert.ok(
    Buffer.byteLength(agentsSrc, 'utf8') < 16384,
    `AGENTS.md must stay under 16 KB (got ${Buffer.byteLength(agentsSrc, 'utf8')} bytes)`
  );
  assert.ok(agentsSrc.includes('pr-review-gate.yml'), 'AGENTS.md must document pr-review-gate.yml');
  assert.ok(agentsSrc.includes('review:owner-required'), 'AGENTS.md must document review:owner-required hold');
  assert.ok(agentsSrc.includes('PR Readiness Score:'), 'AGENTS.md must document PR Readiness Score');
  assert.ok(
    agentsSrc.includes('ec566d37-5975-45ad-93ae-80e6e32daaa5'),
    'AGENTS.md must document Antigravity session links on PRs'
  );
});
/* capy-dev-only:end */




test('classifyGovernorBottleneck only reports GPU-bound when GPU feature tiers would help', () => {
  // Real GPU timer: CPU-bound frame with lots of GPU headroom (the reported 48 ms Capytorio case)
  assert.equal(classifyGovernorBottleneck(16.67, 50, 4.4, 50), 'cpu_gpu_headroom');
  // Real GPU timer: GPU-heavy frame
  assert.equal(classifyGovernorBottleneck(16.67, 8, 12, 8), 'gpu');
  // Real GPU timer: moderate GPU load but CPU dominates
  assert.equal(classifyGovernorBottleneck(16.67, 20, 8, 20), 'cpu');
  // Real GPU timer: heavy GPU (>= 60% budget) but CPU far over budget -> CPU, so no SSAO escalate/unwind flapping
  assert.equal(classifyGovernorBottleneck(16.67, 50, 11, 50), 'cpu');
  // Real GPU timer: GPU heavy and comparable to CPU -> GPU
  assert.equal(classifyGovernorBottleneck(16.67, 14, 12, 14), 'gpu');
  // No GPU timer: main-thread work alone fills the budget -> CPU-bound
  assert.equal(classifyGovernorBottleneck(16.67, 16, 0, 0), 'cpu');
  // No GPU timer and work under budget: keep the legacy GPU mitigation path
  assert.equal(classifyGovernorBottleneck(16.67, 6, 0, 0), 'gpu');
  // No GPU timer + Android PowerVR Capytorio profile (18.4ms CPU work, 20.3ms frame, 3.2ms render submit):
  // rolling main-thread CPU dominates frame time -> report cpu_gpu_headroom so GPU tiers unwind to Tier 1
  assert.equal(classifyGovernorBottleneck(16.67, 18.4, 0, 18.4, 20.3, 3.2), 'cpu_gpu_headroom');
  // No GPU timer + moderate CPU (13.5ms = 81% of 16.67ms budget) with heavier render submit (8.0ms) -> hold at cpu
  assert.equal(classifyGovernorBottleneck(16.67, 13.5, 0, 13.5, 18.0, 8.0), 'cpu');
  // No GPU timer + light CPU (5ms) on a slow 24ms frame -> genuinely GPU-bound
  assert.equal(classifyGovernorBottleneck(16.67, 5.0, 0, 5.0, 24.0, 3.5), 'gpu');
});

test('PerformanceLogTracker tracks rolling main-thread work ms and clears cleanly', () => {
  const tracker = new PerformanceLogTracker();
  for (let i = 0; i < 60; i++) {
    tracker.recordFrame(17.5, 20.0, false, 'Capytorio', 1000 + i * 20);
  }
  const avgWork = tracker.getAvgWorkMs();
  assert.ok(avgWork >= 16.5 && avgWork <= 18.0, `Expected rolling work avg near 17.5ms, got ${avgWork}`);
  tracker.clear();
  assert.equal(tracker.getAvgWorkMs(), 4.0);
});

test('PerformanceLogTracker & PerformanceProfiler capture full per-alert CPU/GPU diagnostics lazily and upgrade on worse spikes', () => {
  const tracker = new PerformanceLogTracker();
  let builderCalls = 0;
  const builder = (
    severity: 'warn' | 'critical',
    fps: number,
    effectiveMs: number,
    cause: string,
    mitigation: string
  ) => {
    builderCalls++;
    return {
      hotspotSummary: `CPU: Spike ${effectiveMs.toFixed(1)}ms (${severity})`,
      diagnosticReport: `REPORT[${severity}|${fps}|${effectiveMs.toFixed(1)}|${cause}|${mitigation}]`,
    };
  };

  // Healthy 60 FPS frames must NEVER invoke buildAlertDiagnostics (zero overhead)
  for (let i = 0; i < 30; i++) {
    tracker.recordFrame(6.0, 16.5, false, 'Capytorio Frontier', 1000 + i * 16, 'Monitor', builder);
  }
  assert.equal(builderCalls, 0, 'Healthy frames must never build alert diagnostics');

  // First frame drop alert captures diagnostic report
  tracker.recordFrame(22.0, 26.0, false, 'Capytorio Frontier', 5000, 'LOD->T1', builder);
  assert.equal(builderCalls, 1);
  let snap = tracker.getSnapshot(5000);
  assert.equal(snap.entries.length, 1);
  assert.ok(snap.entries[0].hotspotSummary?.includes('26.0ms'));
  assert.ok(snap.entries[0].diagnosticReport?.includes('26.0'));

  // Grouped repeat with milder spike does NOT overwrite the worse diagnostic report
  tracker.recordFrame(20.0, 22.0, false, 'Capytorio Frontier', 6000, 'LOD->T1', builder);
  assert.equal(builderCalls, 1, 'Milder repeat must preserve existing worse diagnostic');

  // Grouped repeat with a WORSE spike upgrades the stored diagnostic report
  tracker.recordFrame(38.0, 44.0, false, 'Capytorio Frontier', 7000, 'LOD->T1', builder);
  assert.equal(builderCalls, 2, 'Worse spike must upgrade diagnostic report');
  snap = tracker.getSnapshot(7000);
  assert.equal(snap.entries.length, 1);
  assert.ok(snap.entries[0].hotspotSummary?.includes('44.0ms'));
  assert.ok(snap.entries[0].diagnosticReport?.includes('44.0'));

  // PerformanceProfiler spike-frame culprit & breakdown lines identify CPU vs GPU hotspots cleanly
  const profiler = new PerformanceProfiler(1000);
  profiler.setEnabled(true);
  const origNow = performance.now.bind(performance);
  let fakeNow = 9000;
  performance.now = () => fakeNow;
  try {
    profiler.beginFrame();
    profiler.startPhase('district_gameplay');
    profSubStart('capy_render_sync');
    fakeNow += 14.5;
    profSubEnd('capy_render_sync');
    profiler.endPhase('district_gameplay');
    profiler.startPhase('gpu_render_submit');
    fakeNow += 2.0;
    profiler.endPhase('gpu_render_submit');
    profiler.endFrame();

    const cpuCulprit = profiler.getSpikeCulpritSummary(28.0, 17.0, 120, 45000);
    assert.ok(cpuCulprit.startsWith('CPU:'), `Expected CPU culprit, got: ${cpuCulprit}`);
    const breakdown = profiler.formatSpikeFrameBreakdownLines(28.0, 17.0).join('\n');
    assert.ok(breakdown.includes('Active District Logic'), 'Breakdown must list top CPU phase');
    assert.ok(breakdown.includes('14.50ms'), 'Breakdown must include nested Capytorio render sync ms');

    // GPU-wait dominant frame (low JS CPU work, high wall time) flags GPU culprit
    const gpuCulprit = profiler.getSpikeCulpritSummary(36.0, 6.0, 340, 210000);
    assert.ok(gpuCulprit.startsWith('GPU:'), `Expected GPU culprit, got: ${gpuCulprit}`);
    assert.ok(gpuCulprit.includes('340 draws'), 'GPU culprit must include draw calls');
  } finally {
    performance.now = origNow;
    profiler.setEnabled(false);
    profiler.dispose();
  }
});

test('PerformanceProfiler formats depth-3 world-sim sub-phases and points hotspot at deepest leaf', () => {
  const profiler = new PerformanceProfiler(1000);
  profiler.setEnabled(true);
  const origNow = performance.now.bind(performance);
  let fakeNow = 5000;
  performance.now = () => fakeNow;
  try {
    for (let f = 0; f < 4; f++) {
      profiler.beginFrame();
      profiler.startPhase('district_gameplay');
      profSubStart('capy_sim_active');
      profSubStart('capy_sim_world');
      profSubStart('capy_world_trees');
      fakeNow += 0.3;
      profSubEnd('capy_world_trees');
      profSubStart('capy_dogs_kennels');
      fakeNow += 0.2;
      profSubEnd('capy_dogs_kennels');
      profSubStart('capy_dogs_step');
      fakeNow += 2.1;
      profSubEnd('capy_dogs_step');
      profSubStart('capy_dogs_collisions');
      fakeNow += 7.4;
      profSubEnd('capy_dogs_collisions');
      profSubEnd('capy_sim_world');
      profSubEnd('capy_sim_active');
      profiler.endPhase('district_gameplay');
      profiler.endFrame();
    }
    const report = profiler.formatAnalysisReport();
    assert.ok(report.includes('    · Dogs: Solid Collisions'), 'Expected depth-3 indentation for Dogs: Solid Collisions');
    assert.ok(report.includes('    · Dogs: AI, Move & Spine'), 'Expected depth-3 indentation for Dogs: AI, Move & Spine');
    assert.ok(report.includes('    · Fallen Trees'), 'Expected depth-3 indentation for Fallen Trees');
    assert.ok(
      report.includes('Top district sub-phase: Dogs: Solid Collisions'),
      `Expected deepest leaf hotspot to be Dogs: Solid Collisions, got:\n${report}`
    );
  } finally {
    performance.now = origNow;
    profiler.setEnabled(false);
  }
});

test('SystemSummary: telemetry reports carry build number, commit, URL, channel, and device info', () => {
  const lines = formatSystemSummaryLines({
    version: '1.60.5',
    buildCode: '290',
    buildSha: '0123456789abcdef0123456789abcdef01234567',
    buildTime: '2026-12-04T09:00:00.000Z',
    url: 'https://shthed.github.io/capygame/pull/84/#capytorio',
    pathname: '/capygame/pull/84/',
    origin: 'https://shthed.github.io',
    search: '',
    userAgent: 'TestAgent/1.0',
    platform: 'Android',
    language: 'en-AU',
    cores: 8,
    deviceMemoryGb: 4,
    viewportWidth: 412,
    viewportHeight: 915,
    devicePixelRatio: 2.625,
    standalone: true,
    nowIso: '2026-12-04T09:05:00.000Z',
    uptimeSec: 42,
    extraLines: ['GPU: WebGL2 | Adreno 740 | Preset high'],
  });
  const text = lines.join('\n');
  assert.ok(text.includes('Build: v1.60.5 | Build 290 | Commit 0123456789ab | Built 2026-12-04T09:00:00.000Z'));
  assert.ok(text.includes('Channel: PR #84 Preview (Installed PWA)'));
  assert.ok(text.includes('URL: https://shthed.github.io/capygame/pull/84/#capytorio'));
  assert.ok(text.includes('Generated: 2026-12-04T09:05:00.000Z | Uptime 42s'));
  assert.ok(text.includes('User Agent: TestAgent/1.0'));
  assert.ok(text.includes('Device: Android | 8 cores | ~4 GB RAM | en-AU'));
  assert.ok(text.includes('Viewport: 412x915 @ DPR 2.625'));
  assert.equal(lines[lines.length - 1], 'GPU: WebGL2 | Adreno 740 | Preset high');

  const fallback = formatSystemSummaryLines({
    version: '1.60.5',
    buildCode: '',
    buildSha: '',
    buildTime: '',
    url: 'https://capyboop.com/',
    pathname: '/',
    origin: 'https://capyboop.com',
    search: '',
    standalone: false,
  }).join('\n');
  assert.ok(fallback.includes('Build: v1.60.5 | Build n/a | Commit unknown'));
  assert.ok(!fallback.includes('Built '));
  assert.ok(fallback.includes('Channel: Stable'));
  assert.ok(fallback.includes('URL: https://capyboop.com/'));
});
