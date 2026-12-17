#!/usr/bin/env node
// Parallel Capytorio Autopilot Tutorial Soak Harness
// Runs Starter Factory + Coal Power tutorials across arbitrary Capys World seeds in parallel
// via node:worker_threads with dynamic work-stealing chunks and isolated mapgen kernels.
// Default --seeds=100 gives a fast, statistically useful 95% one-sided CI lower bound >= 97.0%.
//
// Usage:
//   npm run test:unit:tutorial:soak:fast   (100 seeds, 95% CI >= 97.0%)
//   npm run test:unit:tutorial:soak300     (300 seeds, 95% CI >= 99.0%)
//   npm run test:unit:tutorial:soak1000    (1,000 seeds, 95% CI >= 99.7%)
//   npx tsx scripts/soak-capytorio-tutorials.mjs --seeds=100 --workers=4 --mode=both
//   npx tsx scripts/soak-capytorio-tutorials.mjs --seeds=15 --free-build
//   npx tsx scripts/soak-capytorio-tutorials.mjs --start-seed=1593868273 --seeds=1

import os from 'node:os';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import {
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
  doesCapytorioMachineRequireElectricPower,
  isCapytorioElectricPoleVariant,
} from '../src/capygame/capytorio/core/CapytorioData';
import {
  CapytorioFactoryEngine,
  capytorioGridToWorldX,
  capytorioGridToWorldZ,
} from '../src/capygame/capytorio/sim/CapytorioFactoryEngine';
import { resetActiveCapytorioMapGenToDefault } from '../src/capygame/capytorio/mapgen/CapytorioTerrainGen';
import { createCapytorioMapPreset } from '../src/capygame/capytorio/core/CapytorioMapExchangeCodec';
import { CapytorioStarterTutorialRunner } from '../src/capygame/capytorio/tutorial/CapytorioStarterTutorialRunner';
import { CapytorioCoalPowerTutorialRunner } from '../src/capygame/capytorio/tutorial/CapytorioCoalPowerTutorialRunner';
import { CapytorioTutorialScienceRunner } from '../src/capygame/capytorio/tutorial/CapytorioTutorialScienceRunner';
import {
  BLUE_OIL_GATHERING_PREREQ_TECHS,
  BLUE_SCIENCE_PREREQ_TECHS,
  MILITARY_SCIENCE_PREREQ_TECHS,
} from '../src/capygame/capytorio/tutorial/CapytorioTutorialSciencePlanner';
import {
  computeRectGap,
  detectLiveFactoryZones,
  rectsOverlap,
} from '../src/capygame/capytorio/tutorial/CapytorioTutorialZonePlanner';
import { inferLiveSpineFromEngine } from '../src/capygame/capytorio/tutorial/CapytorioTutorialSpinePlanner';
import { stepEngineSynced } from '../src/capygame/capytorio/tutorial/CapytorioTutorialTestHelpers';

function parseArgs(argv) {
  const opts = {
    seeds: 100,
    // Default >= 1001 so every seed stays above FactorioNoise's Taus88 floor (seed < 341 clamps to 341),
    // ensuring genuine shoreline, elevation, and ore-patch diversity across every soaked map.
    startSeed: 1001,
    workers: Math.max(1, Math.min(os.cpus().length, 8)),
    mode: 'both',
    freeBuild: false,
    chunkSize: 0,
    preset: 'default',
  };

  for (const arg of argv) {
    if (arg === '--free-build') {
      opts.freeBuild = true;
    } else if (arg.startsWith('--seeds=')) {
      const n = Number.parseInt(arg.slice('--seeds='.length), 10);
      if (Number.isFinite(n) && n >= 1) opts.seeds = n;
    } else if (arg.startsWith('--start-seed=')) {
      const n = Number.parseInt(arg.slice('--start-seed='.length), 10);
      if (Number.isFinite(n) && n >= 1) opts.startSeed = n;
    } else if (arg.startsWith('--workers=')) {
      const n = Number.parseInt(arg.slice('--workers='.length), 10);
      if (Number.isFinite(n) && n >= 1) opts.workers = n;
    } else if (arg.startsWith('--chunk=')) {
      const n = Number.parseInt(arg.slice('--chunk='.length), 10);
      if (Number.isFinite(n) && n >= 1) opts.chunkSize = n;
    } else if (arg.startsWith('--mode=')) {
      const m = arg.slice('--mode='.length).trim().toLowerCase();
      if (m === 'both' || m === 'starter' || m === 'coal' || m === 'science' || m === 'all') {
        opts.mode = m;
      }
    } else if (arg.startsWith('--preset=')) {
      const p = arg.slice('--preset='.length).trim();
      if (p) opts.preset = p;
    }
  }

  if (opts.chunkSize <= 0) {
    opts.chunkSize = Math.min(10, Math.max(1, Math.ceil(opts.seeds / (opts.workers * 6))));
  }
  opts.workers = Math.min(opts.workers, opts.seeds);
  return opts;
}

function emptyPoleHistogram() {
  return {
    small_electric_pole: 0,
    medium_electric_pole: 0,
    big_electric_pole: 0,
    substation: 0,
  };
}

function addPoleHistogram(dst, src) {
  dst.small_electric_pole += src.small_electric_pole;
  dst.medium_electric_pole += src.medium_electric_pole;
  dst.big_electric_pole += src.big_electric_pole;
  dst.substation += src.substation;
}

function countPlacedPoles(engine) {
  const hist = emptyPoleHistogram();
  for (const m of engine.machines.values()) {
    const v = m.variantItemId;
    if (v && isCapytorioElectricPoleVariant(v) && v in hist) {
      hist[v]++;
    }
  }
  return hist;
}

function createSeededEngine(seed, preset, freeBuild) {
  const engine = new CapytorioFactoryEngine();
  const cfg = createCapytorioMapPreset(preset, seed);
  engine.applyMapGenConfig(cfg, true);
  if (freeBuild) {
    engine.freeBuildMode = true;
    engine.takeLandingPadItemsToPocket();
    const pocket = engine.pocketItems;
    for (const k of Object.keys(pocket)) {
      delete pocket[k];
    }
  }
  return engine;
}

function runStarterSeed(seed, preset, freeBuild) {
  const engine = createSeededEngine(seed, preset, freeBuild);
  const hero = {
    x: capytorioGridToWorldX(0) - CAPYTORIO_WORLD_ORIGIN_X,
    z: capytorioGridToWorldZ(4) - CAPYTORIO_WORLD_ORIGIN_Z,
  };
  const runner = new CapytorioStarterTutorialRunner(engine, {
    getHeroLocalPos(out) {
      out.x = hero.x;
      out.z = hero.z;
    },
  });

  const tPlan0 = performance.now();
  const startSnap = runner.start();
  const planMs = performance.now() - tPlan0;

  if (startSnap.status !== 'running') {
    return {
      ok: false,
      seed,
      tutorial: 'starter',
      planMs,
      simMs: 0,
      poles: emptyPoleHistogram(),
      reason: `start status=${startSnap.status} detail=${startSnap.actionDetail}`,
    };
  }

  runner.setSpeed(4);
  const dt = 0.05;
  const tSim0 = performance.now();
  for (let step = 0; step < 16000; step++) {
    const st = runner.getStatus();
    if (st === 'completed' || st === 'blocked' || st === 'paused') break;
    const wt = runner.getWalkTarget();
    if (wt) {
      const dx = wt.localX - hero.x;
      const dz = wt.localZ - hero.z;
      const dist = Math.hypot(dx, dz);
      const walkStep = Math.min(dist, 22 * runner.getSpeed() * dt);
      if (dist > 1e-4) {
        hero.x += (dx / dist) * walkStep;
        hero.z += (dz / dist) * walkStep;
      }
    }
    runner.tick(dt);
    stepEngineSynced(engine, dt * runner.getSpeed());
  }

  // Let live factory step briefly if any output chest is still warming up
  const plan = runner.getPlan();
  const readChests = () => {
    if (!plan) return { stoneBrick: 0, ironGear: 0, transportBelt: 0, inserter: 0 };
    const oc = plan.outputChests;
    return {
      stoneBrick: engine.getMachineAt(oc.stoneBrick.gx, oc.stoneBrick.gz)?.outputBuffer.stone_brick ?? 0,
      ironGear: engine.getMachineAt(oc.ironGear.gx, oc.ironGear.gz)?.outputBuffer.iron_gear_wheel ?? 0,
      transportBelt: engine.getMachineAt(oc.transportBelt.gx, oc.transportBelt.gz)?.outputBuffer.transport_belt ?? 0,
      inserter: engine.getMachineAt(oc.inserter.gx, oc.inserter.gz)?.outputBuffer.inserter ?? 0,
    };
  };

  let chests = readChests();
  if (
    runner.getStatus() === 'completed' &&
    (chests.stoneBrick < 1 || chests.ironGear < 1 || chests.transportBelt < 1 || chests.inserter < 1)
  ) {
    for (let i = 0; i < 1200; i++) {
      engine.step(0.1);
      chests = readChests();
      if (
        chests.stoneBrick >= 1 &&
        chests.ironGear >= 1 &&
        chests.transportBelt >= 1 &&
        chests.inserter >= 1
      ) {
        break;
      }
    }
  }
  const simMs = performance.now() - tSim0;

  engine.getElectricNetworkSnapshot(1);
  let unpoweredCount = 0;
  for (const m of engine.machines.values()) {
    if (doesCapytorioMachineRequireElectricPower(m)) {
      if ((m.powerNetworkId ?? 0) !== 1 || (m.powerSatisfaction01 ?? 0) < 0.99) {
        unpoweredCount++;
      }
    }
  }

  const snap = runner.getSnapshot();
  const poles = countPlacedPoles(engine);

  if (snap.status !== 'completed') {
    return {
      ok: false,
      seed,
      tutorial: 'starter',
      planMs,
      simMs,
      poles,
      reason: `status=${snap.status} phase=${snap.phaseIndex + 1}/${snap.totalPhases} detail=${snap.actionDetail}`,
    };
  }
  if (engine.powerEfficiency < 1.0) {
    return {
      ok: false,
      seed,
      tutorial: 'starter',
      planMs,
      simMs,
      poles,
      reason: `powerEfficiency=${engine.powerEfficiency.toFixed(3)} < 1.0`,
    };
  }
  if (unpoweredCount > 0) {
    return {
      ok: false,
      seed,
      tutorial: 'starter',
      planMs,
      simMs,
      poles,
      reason: `unpoweredCount=${unpoweredCount} electric machines not powered on network 1`,
    };
  }
  if (chests.stoneBrick < 1 || chests.ironGear < 1 || chests.transportBelt < 1 || chests.inserter < 1) {
    return {
      ok: false,
      seed,
      tutorial: 'starter',
      planMs,
      simMs,
      poles,
      reason: `output chests incomplete: brick=${chests.stoneBrick} gear=${chests.ironGear} belt=${chests.transportBelt} ins=${chests.inserter}`,
    };
  }
  if (freeBuild && (snap.machinesFromUfo !== 0 || snap.machinesCrafted !== 0 || snap.oreHandMined !== 0)) {
    return {
      ok: false,
      seed,
      tutorial: 'starter',
      planMs,
      simMs,
      poles,
      reason: `freeBuild invariant violated: ufo=${snap.machinesFromUfo} crafted=${snap.machinesCrafted} mined=${snap.oreHandMined}`,
    };
  }

  return { ok: true, seed, tutorial: 'starter', planMs, simMs, poles };
}

function runCoalPowerSeed(seed, preset, freeBuild) {
  const engine = createSeededEngine(seed, preset, freeBuild);
  const hero = {
    x: capytorioGridToWorldX(0) - CAPYTORIO_WORLD_ORIGIN_X,
    z: capytorioGridToWorldZ(4) - CAPYTORIO_WORLD_ORIGIN_Z,
  };
  const runner = new CapytorioCoalPowerTutorialRunner(engine, {
    getHeroLocalPos(out) {
      out.x = hero.x;
      out.z = hero.z;
    },
  });

  const tPlan0 = performance.now();
  const startSnap = runner.start();
  const planMs = performance.now() - tPlan0;

  if (startSnap.status !== 'running') {
    return {
      ok: false,
      seed,
      tutorial: 'coal',
      planMs,
      simMs: 0,
      poles: emptyPoleHistogram(),
      reason: `start status=${startSnap.status} detail=${startSnap.actionDetail}`,
    };
  }

  runner.setSpeed(4);
  const dt = 0.05;
  const tSim0 = performance.now();
  for (let step = 0; step < 5200; step++) {
    const st = runner.getStatus();
    if (st === 'completed' || st === 'blocked' || st === 'paused') break;
    const wt = runner.getWalkTarget();
    if (wt) {
      const dx = wt.localX - hero.x;
      const dz = wt.localZ - hero.z;
      const dist = Math.hypot(dx, dz);
      const walkStep = Math.min(dist, 24 * runner.getSpeed() * dt);
      if (dist > 1e-4) {
        hero.x += (dx / dist) * walkStep;
        hero.z += (dz / dist) * walkStep;
      }
    }
    runner.tick(dt);
    stepEngineSynced(engine, dt * runner.getSpeed());
  }
  const simMs = performance.now() - tSim0;

  const snap = runner.getSnapshot();
  const poles = countPlacedPoles(engine);
  const cp = snap.coalPower;

  if (snap.status !== 'completed') {
    return {
      ok: false,
      seed,
      tutorial: 'coal',
      planMs,
      simMs,
      poles,
      reason: `status=${snap.status} phase=${snap.phaseIndex + 1}/${snap.totalPhases} detail=${snap.actionDetail}`,
    };
  }
  if (!cp || cp.steamTempC < 165) {
    return {
      ok: false,
      seed,
      tutorial: 'coal',
      planMs,
      simMs,
      poles,
      reason: `steamTempC=${cp?.steamTempC ?? 'none'} < 165`,
    };
  }
  if (!cp.gridLinked) {
    return {
      ok: false,
      seed,
      tutorial: 'coal',
      planMs,
      simMs,
      poles,
      reason: `gridLinked=false (network not linked to Main Grid)`,
    };
  }
  if (cp.steamCapacityKw !== 3600) {
    return {
      ok: false,
      seed,
      tutorial: 'coal',
      planMs,
      simMs,
      poles,
      reason: `steamCapacityKw=${cp.steamCapacityKw} !== 3600`,
    };
  }
  if (freeBuild && (snap.machinesFromUfo !== 0 || snap.machinesCrafted !== 0 || snap.oreHandMined !== 0)) {
    return {
      ok: false,
      seed,
      tutorial: 'coal',
      planMs,
      simMs,
      poles,
      reason: `freeBuild invariant violated: ufo=${snap.machinesFromUfo} crafted=${snap.machinesCrafted} mined=${snap.oreHandMined}`,
    };
  }

  return { ok: true, seed, tutorial: 'coal', planMs, simMs, poles };
}

function runScienceSeed(seed, preset, freeBuild, includeCoalCoexistence) {
  const engine = createSeededEngine(seed, preset, freeBuild);
  const hero = {
    x: capytorioGridToWorldX(0) - CAPYTORIO_WORLD_ORIGIN_X,
    z: capytorioGridToWorldZ(4) - CAPYTORIO_WORLD_ORIGIN_Z,
  };
  const stepRunner = (runner, maxTicks, onTick) => {
    const dt = 0.05;
    for (let step = 0; step < maxTicks; step++) {
      const st = runner.getStatus();
      if (st === 'completed' || st === 'blocked' || st === 'paused') break;
      const wt = runner.getWalkTarget();
      if (wt) {
        const dx = wt.localX - hero.x;
        const dz = wt.localZ - hero.z;
        const dist = Math.hypot(dx, dz);
        const walkStep = Math.min(dist, 24 * runner.getSpeed() * dt);
        if (dist > 1e-4) {
          hero.x += (dx / dist) * walkStep;
          hero.z += (dz / dist) * walkStep;
        }
      }
      runner.tick(dt);
      stepEngineSynced(engine, dt * runner.getSpeed());
      onTick?.();
    }
  };

  // 1. Starter Factory
  const starter = new CapytorioStarterTutorialRunner(engine, {
    getHeroLocalPos(out) {
      out.x = hero.x;
      out.z = hero.z;
    },
  });
  starter.setSpeed(4);
  starter.start();
  stepRunner(starter, 12000);
  if (starter.getStatus() !== 'completed') {
    return {
      ok: false,
      seed,
      tutorial: includeCoalCoexistence ? 'all' : 'science',
      planMs: 0,
      simMs: 0,
      poles: countPlacedPoles(engine),
      reason: `Starter prerequisite failed: ${starter.getSnapshot().actionDetail}`,
    };
  }

  // 2. Optional Coal Power Plant coexistence before Science
  let coalRunway = null;
  let coalBounds = null;
  if (includeCoalCoexistence) {
    const coal = new CapytorioCoalPowerTutorialRunner(engine, {
      getHeroLocalPos(out) {
        out.x = hero.x;
        out.z = hero.z;
      },
    });
    coal.setSpeed(4);
    coal.start();
    stepRunner(coal, 10000);
    if (coal.getStatus() !== 'completed') {
      return {
        ok: false,
        seed,
        tutorial: 'all',
        planMs: 0,
        simMs: 0,
        poles: countPlacedPoles(engine),
        reason: `Coal Power coexistence prerequisite failed: ${coal.getSnapshot().actionDetail}`,
      };
    }
    const zBefore = detectLiveFactoryZones(engine);
    const cz = zBefore.zones.find((z) => z.kind === 'coal_power_plant');
    if (cz) {
      coalBounds = cz.bounds;
      coalRunway = cz.expansionRunway;
    }
  }

  // 3. Science & Labs (Red -> Green -> Military -> Oil Gathering -> Chemical Blue)
  const sci = new CapytorioTutorialScienceRunner(
    engine,
    {
      getHeroLocalPos(out) {
        out.x = hero.x;
        out.z = hero.z;
      },
    },
    {
      createStarterRunner: (eng, h) => new CapytorioStarterTutorialRunner(eng, h),
      createCoalPowerRunner: (eng, h) => new CapytorioCoalPowerTutorialRunner(eng, h),
      maxStage: 'chemical',
    }
  );
  sci.setSpeed(4);
  const tPlan0 = performance.now();
  const startSnap = sci.start();
  const planMs = performance.now() - tPlan0;
  if (startSnap.status === 'blocked') {
    return {
      ok: false,
      seed,
      tutorial: includeCoalCoexistence ? 'all' : 'science',
      planMs,
      simMs: 0,
      poles: countPlacedPoles(engine),
      reason: `Science start blocked: ${startSnap.blockedReason}`,
    };
  }

  const tSim0 = performance.now();
  const unlockedGates = new Set();
  let oilTriggerMissing = false;
  let sawBlueInLabs = false;
  stepRunner(sci, 40000, () => {
    const snap = sci.getSnapshot();
    if ((snap.science?.blueInLabs ?? 0) > 0) {
      sawBlueInLabs = true;
    }
    const gate = snap.science?.activeTechGateStage ?? 'none';
    if (gate !== 'none' && !unlockedGates.has(gate)) {
      unlockedGates.add(gate);
      sci.queueSciencePrereqs();
      if (gate === 'military') {
        for (const t of MILITARY_SCIENCE_PREREQ_TECHS) engine.unlockedTechs.add(t);
      } else if (gate === 'oil_gathering') {
        for (const t of BLUE_OIL_GATHERING_PREREQ_TECHS) engine.unlockedTechs.add(t);
      } else if (gate === 'chemical_science') {
        // Stage 3A pumpjack MUST have unlocked oil_processing naturally before entering this gate!
        if (!engine.unlockedTechs.has('oil_processing')) {
          oilTriggerMissing = true;
        }
        for (const t of BLUE_SCIENCE_PREREQ_TECHS) engine.unlockedTechs.add(t);
      }
    }
  });
  const simMs = performance.now() - tSim0;
  const poles = countPlacedPoles(engine);
  const snap = sci.getSnapshot();
  const tutorialTag = includeCoalCoexistence ? 'all' : 'science';

  if (oilTriggerMissing) {
    return {
      ok: false,
      seed,
      tutorial: tutorialTag,
      planMs,
      simMs,
      poles,
      reason: 'Stage 3A pumpjack did not unlock oil_processing naturally before chemical_science tech gate',
    };
  }

  if (snap.status !== 'completed') {
    return {
      ok: false,
      seed,
      tutorial: tutorialTag,
      planMs,
      simMs,
      poles,
      reason: `status=${snap.status} stage=${snap.science?.stage} phase="${snap.phaseTitle}" detail=${snap.actionDetail} blocked=${snap.blockedReason}`,
    };
  }

  if (coalRunway) {
    let invaded = 0;
    for (let gx = coalRunway.gx; gx < coalRunway.gx + coalRunway.width; gx++) {
      for (let gz = coalRunway.gz; gz < coalRunway.gz + coalRunway.height; gz++) {
        if (engine.getMachineAt(gx, gz)) invaded++;
      }
    }
    if (invaded > 0) {
      return {
        ok: false,
        seed,
        tutorial: tutorialTag,
        planMs,
        simMs,
        poles,
        reason: `Science invaded ${invaded} tile(s) of Coal Power expansion runway`,
      };
    }
  }
  if (coalBounds) {
    const zAfter = detectLiveFactoryZones(engine);
    const labZone = zAfter.zones.find((z) => z.kind === 'science_labs');
    if (labZone && rectsOverlap(labZone.bounds, coalBounds)) {
      return {
        ok: false,
        seed,
        tutorial: tutorialTag,
        planMs,
        simMs,
        poles,
        reason: `Science Labs overlapped Coal Power bounds (gap=${computeRectGap(labZone.bounds, coalBounds)})`,
      };
    }
  }

  const tel = snap.science;
  if (!tel || tel.poweredLabs < 4 || (!sawBlueInLabs && (tel.blueInLabs ?? 0) < 1)) {
    return {
      ok: false,
      seed,
      tutorial: tutorialTag,
      planMs,
      simMs,
      poles,
      reason: `Labs missing Chemical (Blue) Science: poweredLabs=${tel?.poweredLabs} red=${tel?.redInLabs} green=${tel?.greenInLabs} mil=${tel?.militaryInLabs} blue=${tel?.blueInLabs}`,
    };
  }

  // Verify zero fluid segments exceed CAPYTORIO_FLUID_SEGMENT_MAX_EXTENT (inline booster pumps active!)
  const fluidSegs = engine.fluidNetwork?.segments ? [...engine.fluidNetwork.segments.values()] : [];
  const overExtentCount = fluidSegs.filter((s) => s.overExtent).length;
  if (overExtentCount > 0) {
    return {
      ok: false,
      seed,
      tutorial: tutorialTag,
      planMs,
      simMs,
      poles,
      reason: `Found ${overExtentCount} fluid segment(s) with overExtent === true`,
    };
  }
  const liveSpine = inferLiveSpineFromEngine(engine);
  if (liveSpine.rootSegment && liveSpine.rootSegment.corridorWidth < 8) {
    return {
      ok: false,
      seed,
      tutorial: tutorialTag,
      planMs,
      simMs,
      poles,
      reason: `Unexpected narrow Spine corridorWidth=${liveSpine.rootSegment.corridorWidth}`,
    };
  }

  return { ok: true, seed, tutorial: tutorialTag, planMs, simMs, poles };
}

function summarizeTimings(values) {
  if (values.length === 0) return { avg: 0, p50: 0, p95: 0, max: 0 };
  const sorted = values.slice().sort((a, b) => a - b);
  let sum = 0;
  for (let i = 0; i < sorted.length; i++) sum += sorted[i];
  const pct = (p) => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))];
  return {
    avg: sum / sorted.length,
    p50: pct(0.5),
    p95: pct(0.95),
    max: sorted[sorted.length - 1],
  };
}

function formatTimingLine(label, planStats, simStats) {
  return (
    `${label}:\n` +
    `  planMs: avg=${planStats.avg.toFixed(1)} p50=${planStats.p50.toFixed(1)} p95=${planStats.p95.toFixed(1)} max=${planStats.max.toFixed(1)}\n` +
    `  simMs : avg=${simStats.avg.toFixed(1)} p50=${simStats.p50.toFixed(1)} p95=${simStats.p95.toFixed(1)} max=${simStats.max.toFixed(1)}`
  );
}

if (!isMainThread) {
  const { mode, preset, freeBuild } = workerData;
  parentPort.on('message', (msg) => {
    if (msg.type === 'done') {
      resetActiveCapytorioMapGenToDefault();
      parentPort.close();
      return;
    }
    if (msg.type === 'chunk') {
      const results = [];
      for (const seed of msg.seeds) {
        try {
          if (mode === 'both' || mode === 'starter') {
            results.push(runStarterSeed(seed, preset, freeBuild));
          }
          if (mode === 'both' || mode === 'coal') {
            results.push(runCoalPowerSeed(seed, preset, freeBuild));
          }
          if (mode === 'science') {
            results.push(runScienceSeed(seed, preset, freeBuild, false));
          }
          if (mode === 'all') {
            results.push(runScienceSeed(seed, preset, freeBuild, true));
          }
        } catch (err) {
          results.push({
            ok: false,
            seed,
            tutorial: mode === 'coal' ? 'coal' : mode === 'science' ? 'science' : mode === 'all' ? 'all' : 'starter',
            planMs: 0,
            simMs: 0,
            poles: emptyPoleHistogram(),
            reason: `Exception: ${err instanceof Error ? err.stack || err.message : String(err)}`,
          });
        }
      }
      parentPort.postMessage({ type: 'results', results });
    }
  });
} else {
  const opts = parseArgs(process.argv.slice(2));
  const scriptPath = fileURLToPath(import.meta.url);
  const startWall = performance.now();

  console.log(
    `[soak-capytorio-tutorials] seeds=${opts.seeds} startSeed=${opts.startSeed} workers=${opts.workers} chunk=${opts.chunkSize} mode=${opts.mode} preset=${opts.preset} freeBuild=${opts.freeBuild}`
  );

  let nextOffset = 0;
  let completedSeeds = 0;
  let lastProgressLog = 0;

  const starterPlanMs = [];
  const starterSimMs = [];
  const coalPlanMs = [];
  const coalSimMs = [];
  const sciencePlanMs = [];
  const scienceSimMs = [];

  let starterPass = 0;
  let starterFail = 0;
  let coalPass = 0;
  let coalFail = 0;
  let sciencePass = 0;
  let scienceFail = 0;

  const starterPoles = emptyPoleHistogram();
  const coalPoles = emptyPoleHistogram();
  const sciencePoles = emptyPoleHistogram();
  let starterMultiTierSeeds = 0;
  let coalMultiTierSeeds = 0;
  let scienceMultiTierSeeds = 0;

  const failures = [];
  const workers = [];

  const nextChunk = () => {
    if (nextOffset >= opts.seeds) return null;
    const end = Math.min(opts.seeds, nextOffset + opts.chunkSize);
    const batch = [];
    for (let i = nextOffset; i < end; i++) {
      batch.push(opts.startSeed + i);
    }
    nextOffset = end;
    return batch;
  };

  try {
    await new Promise((resolve, reject) => {
      let activeWorkers = opts.workers;
      let settled = false;

      const failFast = (err) => {
        if (settled) return;
        settled = true;
        reject(err);
      };

      for (let wi = 0; wi < opts.workers; wi++) {
        const w = new Worker(scriptPath, {
          workerData: {
            mode: opts.mode,
            preset: opts.preset,
            freeBuild: opts.freeBuild,
          },
        });
        workers.push(w);

        const dispatchOrFinish = () => {
          const batch = nextChunk();
          if (batch) {
            w.postMessage({ type: 'chunk', seeds: batch });
          } else {
            w.postMessage({ type: 'done' });
          }
        };

        w.on('message', (msg) => {
          if (msg.type !== 'results') return;
          const seenSeedsInBatch = new Set();
          for (const r of msg.results) {
            seenSeedsInBatch.add(r.seed);
            const usedHigherTier =
              r.poles.medium_electric_pole > 0 ||
              r.poles.big_electric_pole > 0 ||
              r.poles.substation > 0;
            if (r.tutorial === 'starter') {
              starterPlanMs.push(r.planMs);
              starterSimMs.push(r.simMs);
              addPoleHistogram(starterPoles, r.poles);
              if (usedHigherTier) starterMultiTierSeeds++;
              if (r.ok) starterPass++;
              else {
                starterFail++;
                failures.push(r);
              }
            } else if (r.tutorial === 'coal') {
              coalPlanMs.push(r.planMs);
              coalSimMs.push(r.simMs);
              addPoleHistogram(coalPoles, r.poles);
              if (usedHigherTier) coalMultiTierSeeds++;
              if (r.ok) coalPass++;
              else {
                coalFail++;
                failures.push(r);
              }
            } else {
              sciencePlanMs.push(r.planMs);
              scienceSimMs.push(r.simMs);
              addPoleHistogram(sciencePoles, r.poles);
              if (usedHigherTier) scienceMultiTierSeeds++;
              if (r.ok) sciencePass++;
              else {
                scienceFail++;
                failures.push(r);
              }
            }
          }
          completedSeeds += seenSeedsInBatch.size;
          const now = performance.now();
          if (
            completedSeeds === opts.seeds ||
            completedSeeds - lastProgressLog >= Math.max(10, Math.floor(opts.seeds / 10))
          ) {
            lastProgressLog = completedSeeds;
            const elapsedSec = (now - startWall) / 1000;
            const rate = completedSeeds / Math.max(0.001, elapsedSec);
            const extraSci =
              opts.mode === 'science' || opts.mode === 'all'
                ? ` · ${opts.mode}=${sciencePass}/${sciencePass + scienceFail}`
                : '';
            console.log(
              `  progress: ${completedSeeds}/${opts.seeds} seeds (${elapsedSec.toFixed(1)}s, ${rate.toFixed(2)} seeds/s) · starter=${starterPass}/${starterPass + starterFail} · coal=${coalPass}/${coalPass + coalFail}${extraSci}`
            );
          }
          dispatchOrFinish();
        });

        w.on('error', failFast);
        w.on('exit', (code) => {
          if (code !== 0 && !settled) {
            failFast(new Error(`Worker exited with non-zero code ${code}`));
            return;
          }
          activeWorkers--;
          if (activeWorkers === 0 && !settled) {
            settled = true;
            resolve();
          }
        });

        dispatchOrFinish();
      }
    });
  } finally {
    await Promise.allSettled(workers.map((w) => w.terminate()));
    resetActiveCapytorioMapGenToDefault();
  }

  const wallSec = (performance.now() - startWall) / 1000;
  const seedsPerSec = opts.seeds / Math.max(0.001, wallSec);
  const combinedPoles = emptyPoleHistogram();
  addPoleHistogram(combinedPoles, starterPoles);
  addPoleHistogram(combinedPoles, coalPoles);
  addPoleHistogram(combinedPoles, sciencePoles);

  const formatCi95 = (passed, total) =>
    total > 0 && passed === total
      ? `, 95% CI >= ${(Math.pow(0.05, 1 / total) * 100).toFixed(1)}%`
      : '';

  console.log('\n=== Capytorio Tutorial Soak Summary ===');
  console.log(
    `Wall time: ${wallSec.toFixed(2)}s (${seedsPerSec.toFixed(2)} seeds/sec across ${opts.workers} workers, freeBuild=${opts.freeBuild})`
  );
  if (opts.mode === 'both' || opts.mode === 'starter') {
    const starterTotal = starterPass + starterFail;
    console.log(
      `Starter Factory: ${starterPass}/${starterTotal} passed (multi-tier poles used on ${starterMultiTierSeeds} seeds${formatCi95(starterPass, starterTotal)})`
    );
    console.log(
      formatTimingLine(
        'Starter Timing',
        summarizeTimings(starterPlanMs),
        summarizeTimings(starterSimMs)
      )
    );
    console.log(
      `Starter Poles : small=${starterPoles.small_electric_pole} medium=${starterPoles.medium_electric_pole} big=${starterPoles.big_electric_pole} substation=${starterPoles.substation}`
    );
  }
  if (opts.mode === 'both' || opts.mode === 'coal') {
    const coalTotal = coalPass + coalFail;
    console.log(
      `Coal Power     : ${coalPass}/${coalTotal} passed (multi-tier poles used on ${coalMultiTierSeeds} seeds${formatCi95(coalPass, coalTotal)})`
    );
    console.log(
      formatTimingLine(
        'Coal Timing',
        summarizeTimings(coalPlanMs),
        summarizeTimings(coalSimMs)
      )
    );
    console.log(
      `Coal Poles    : small=${coalPoles.small_electric_pole} medium=${coalPoles.medium_electric_pole} big=${coalPoles.big_electric_pole} substation=${coalPoles.substation}`
    );
  }
  if (opts.mode === 'science' || opts.mode === 'all') {
    const sciTotal = sciencePass + scienceFail;
    const label = opts.mode === 'all' ? 'Coexistence All' : 'Science & Labs ';
    console.log(
      `${label}: ${sciencePass}/${sciTotal} passed (multi-tier poles used on ${scienceMultiTierSeeds} seeds${formatCi95(sciencePass, sciTotal)})`
    );
    console.log(
      formatTimingLine(
        'Science Timing',
        summarizeTimings(sciencePlanMs),
        summarizeTimings(scienceSimMs)
      )
    );
    console.log(
      `Science Poles : small=${sciencePoles.small_electric_pole} medium=${sciencePoles.medium_electric_pole} big=${sciencePoles.big_electric_pole} substation=${sciencePoles.substation}`
    );
  }
  if (opts.mode === 'both') {
    console.log(
      `Combined Poles: small=${combinedPoles.small_electric_pole} medium=${combinedPoles.medium_electric_pole} big=${combinedPoles.big_electric_pole} substation=${combinedPoles.substation}`
    );
  }

  if (failures.length > 0) {
    console.error(`\nFAILURES (${failures.length}):`);
    for (const f of failures.slice(0, 25)) {
      const testFile =
        f.tutorial === 'starter'
          ? 'src/capygame/capytorio/tutorial/CapytorioStarterTutorial.test.ts'
          : f.tutorial === 'coal'
            ? 'src/capygame/capytorio/tutorial/CapytorioCoalPowerTutorial.test.ts'
            : 'src/capygame/capytorio/tutorial/CapytorioTutorialScience.test.ts';
      const fbFlag = opts.freeBuild ? ' --free-build' : '';
      console.error(
        `  - [${f.tutorial}] seed=${f.seed}: ${f.reason}\n` +
          `    repro: npx tsx scripts/soak-capytorio-tutorials.mjs --start-seed=${f.seed} --seeds=1 --mode=${f.tutorial}${fbFlag}\n` +
          `    unit : CAPY_TUTORIAL_SEED=${f.seed} npx tsx --test ${testFile}`
      );
    }
    process.exitCode = 1;
  } else {
    const ci95 = (Math.pow(0.05, 1 / opts.seeds) * 100).toFixed(1);
    console.log(
      `\nALL SOAK SEEDS PASSED! (95% one-sided Clopper-Pearson lower bound >= ${ci95}% across ${opts.seeds}/${opts.seeds} seeds)`
    );
  }
}
