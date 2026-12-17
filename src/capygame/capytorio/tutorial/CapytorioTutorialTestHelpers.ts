import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CapytorioDirection, CapytorioItemId } from '../core/CapytorioData';
import { CAPYTORIO_DIR_DX, CAPYTORIO_DIR_DZ } from '../core/CapytorioLogisticsMath';
import type { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import { withTutorialTestFastBuildMode } from './CapytorioTutorialRunnerCore';
import { inferStaticBeltItemTopology, tileKey } from './CapytorioTutorialSpatialCore';
import {
  instantiateTutorialStamp,
  type InstantiatedTutorialStamp,
  type TutorialStampSpec,
} from './CapytorioTutorialStampEngine';

export interface SerializedDiskCheckpoint<T = unknown> {
  schemaVersion: string;
  payload: T;
}

let cachedTutorialPlannerFingerprint: string | null = null;

function getTutorialPlannerSourceFingerprint(): string {
  if (cachedTutorialPlannerFingerprint !== null) return cachedTutorialPlannerFingerprint;
  try {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const entries = fs.readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts')).sort();
    let h = 2166136261 >>> 0;
    for (let i = 0; i < entries.length; i++) {
      const name = entries[i];
      const st = fs.statSync(path.join(dir, name));
      const token = `${name}:${st.size}:${Math.floor(st.mtimeMs)}`;
      for (let j = 0; j < token.length; j++) {
        h ^= token.charCodeAt(j);
        h = Math.imul(h, 16777619) >>> 0;
      }
    }
    cachedTutorialPlannerFingerprint = h.toString(16);
  } catch {
    cachedTutorialPlannerFingerprint = 'nofp';
  }
  return cachedTutorialPlannerFingerprint;
}

function buildEffectiveCheckpointVersion(schemaVersion: string): string {
  return `${schemaVersion}@${getTutorialPlannerSourceFingerprint()}`;
}

/**
 * Loads an ephemeral per-run tutorial checkpoint from `CAPY_TUTORIAL_CHECKPOINT_DIR`
 * when the stored `schemaVersion` (plus planner source fingerprint) matches.
 * Returns `null` on miss, stale version, or concurrent worker race so every caller cleanly self-bootstraps solo.
 */
export function loadDiskTutorialCheckpoint<T>(
  name: string,
  schemaVersion: string
): T | null {
  const dir = process.env.CAPY_TUTORIAL_CHECKPOINT_DIR?.trim();
  if (!dir) return null;
  const effectiveVersion = buildEffectiveCheckpointVersion(schemaVersion);
  try {
    const raw = fs.readFileSync(path.join(dir, `${name}.json`), 'utf8');
    const parsed = JSON.parse(raw) as Partial<SerializedDiskCheckpoint<T>>;
    if (parsed && parsed.schemaVersion === effectiveVersion && parsed.payload !== undefined) {
      return parsed.payload as T;
    }
  } catch {
    // Cache miss, stale schemaVersion, or concurrent shard hasn't finished writing yet
  }
  return null;
}

/**
 * Atomically writes a versioned tutorial checkpoint into `CAPY_TUTORIAL_CHECKPOINT_DIR`
 * (`tmp` + `renameSync`) so parallel test shards can reuse it safely within the same run.
 */
export function saveDiskTutorialCheckpoint<T>(
  name: string,
  schemaVersion: string,
  payload: T
): void {
  const dir = process.env.CAPY_TUTORIAL_CHECKPOINT_DIR?.trim();
  if (!dir) return;
  const effectiveVersion = buildEffectiveCheckpointVersion(schemaVersion);
  try {
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = path.join(dir, `${name}.${process.pid}.${Date.now()}.tmp`);
    const finalPath = path.join(dir, `${name}.json`);
    const envelope: SerializedDiskCheckpoint<T> = { schemaVersion: effectiveVersion, payload };
    fs.writeFileSync(tmpPath, JSON.stringify(envelope), 'utf8');
    fs.renameSync(tmpPath, finalPath);
  } catch {
    // Non-fatal: concurrent shard race or read-only tmpdir
  }
}

export const SHARED_PLANET_SEED1337_CHECKPOINT_VERSION = 'capytorio-planet-seed1337-v1';

export interface SharedPlanetCheckpointPayload {
  saveJson: string;
  scienceCount: number;
}

const inMemoryPlanetCheckpoints = new Map<string, SharedPlanetCheckpointPayload>();

export function getSharedPlanetCheckpointKey(
  planetId: 'lava_world' | 'zappy_world' | 'swamp_world' | 'penguin_world',
  seed: number = 1337
): string {
  return `planet-${planetId}-seed${seed}`;
}

export function loadSharedPlanetCheckpoint(
  planetId: 'lava_world' | 'zappy_world' | 'swamp_world' | 'penguin_world',
  seed: number = 1337
): SharedPlanetCheckpointPayload | null {
  const key = getSharedPlanetCheckpointKey(planetId, seed);
  const mem = inMemoryPlanetCheckpoints.get(key);
  if (mem) return mem;
  const disk = loadDiskTutorialCheckpoint<SharedPlanetCheckpointPayload>(
    key,
    SHARED_PLANET_SEED1337_CHECKPOINT_VERSION
  );
  if (disk && typeof disk.saveJson === 'string' && disk.scienceCount > 0) {
    inMemoryPlanetCheckpoints.set(key, disk);
    return disk;
  }
  return null;
}

export function saveSharedPlanetCheckpoint(
  planetId: 'lava_world' | 'zappy_world' | 'swamp_world' | 'penguin_world',
  payload: SharedPlanetCheckpointPayload,
  seed: number = 1337
): void {
  if (!payload.saveJson || payload.scienceCount <= 0) return;
  const key = getSharedPlanetCheckpointKey(planetId, seed);
  inMemoryPlanetCheckpoints.set(key, payload);
  saveDiskTutorialCheckpoint(key, SHARED_PLANET_SEED1337_CHECKPOINT_VERSION, payload);
}

/**
 * Steps `engine.step()` in `<= 0.1s` slices so requested `simDt` (e.g. `0.20s` at `4x` speed)
 * is never silently truncated by `CapytorioFactoryEngine.step()`'s `Math.min(0.1, dt)` clamp.
 */
export function stepEngineSynced(engine: CapytorioFactoryEngine, simDt: number): void {
  if (!Number.isFinite(simDt) || simDt <= 0) return;
  let remaining = simDt;
  while (remaining > 1e-6) {
    const slice = remaining > 0.1 ? 0.1 : remaining;
    engine.step(slice);
    remaining -= slice;
  }
}

export interface StepAutopilotSyncedOptions {
  /**
   * Optional build-phase stepping stride (> 1 skips redundant full-factory `engine.step()` calls
   * on pure walking/placement ticks when pocket crafting is idle, while automatically reverting
   * to full synchronized `stepEngineSynced` during verify/wait/research phases).
   * Keep at `1` for 1x pacing, settle-beat, undo, and mid-run obstacle tests.
   */
  buildPhaseEngineStepStride?: number;
  /** Monotonic tick counter used with `buildPhaseEngineStepStride`. */
  tickIndex?: number;
  /** Override to indicate the runner is currently waiting on live factory simulation/verification. */
  needsLiveSim?: boolean;
  /**
   * Opt-in test-only instant hero teleport directly to `runner.getWalkTarget()` each tick.
   * Eliminates hundreds of idle walking ticks on non-pacing layout/flow tests.
   * Keep `false` (default) for 1x walk pacing, settle-beat, undo, and mid-run obstacle tests.
   */
  instantHeroTravel?: boolean;
  /**
   * Optional burst count of consecutive pure-build runner ticks (no wait/verify/craft/research)
   * executed before a single engine step. Immediately breaks out on wait/verify/completion.
   * Keep at `1` (default) for 1x pacing, settle-beat, undo, and mid-run obstacle tests.
   */
  maxBuildTicksPerEngineStep?: number;
  /**
   * Opt-in test-only zero-cooldown build drain scoped strictly to the runner tick(s) of this call
   * via `withTutorialTestFastBuildMode` (guaranteed leak-proof even on thrown assertions).
   * Keep `false` (default) for 1x pacing, settle-beat, reading-hold, undo, and mid-run obstacle tests.
   */
  fastBuildMode?: boolean;
  /** Base walk speed in m/s when <= 20m from target (default 24). */
  nearWalkMps?: number;
  /** Cruise walk speed in m/s when > 20m from target (default 72). */
  cruiseWalkMps?: number;
}

const LIVE_SIM_WAIT_RE =
  /^(?:wait|watch|verify|warm|craft|research|charg|harvest|collect|check|audit|soak|launch)|\b(?:waiting|watching|verifying|warming|researching|crafting|delivering|producing|awaiting|filling|bootstrapping|smelt|mining|pumping)\b/i;

function isWaitingOnLiveSim(
  engine: CapytorioFactoryEngine,
  runner: {
    getStatus?(): string;
    isAwaitingLiveSimulation?(): boolean;
    getSnapshot?(): { actionDetail?: string; phaseTitle?: string };
  },
  options?: StepAutopilotSyncedOptions
): boolean {
  if (options?.needsLiveSim) return true;
  if (engine.craftingQueue.length > 0) return true;
  if (runner.getStatus) {
    const st = runner.getStatus();
    if (st !== 'running') return true;
  }
  if (typeof runner.isAwaitingLiveSimulation === 'function') {
    return runner.isAwaitingLiveSimulation();
  }
  if (runner.getSnapshot) {
    const snap = runner.getSnapshot();
    const detail = snap.actionDetail ?? '';
    if (LIVE_SIM_WAIT_RE.test(detail)) return true;
  }
  return false;
}

/**
 * Disables Sausage Dogs and Living Bio-World creature/honey features on test engines that are
 * strictly validating logistics, spine, or space/planet invariants (saves ~16% CPU inside
 * `engine.step()` with zero effect on belts, inserters, fluids, heat, power, or crafting).
 * Never use in Bio-World, Sausage Dog, or Dog-coexistence tests.
 */
export function configureHeadlessNonBioTestEngine(engine: CapytorioFactoryEngine): void {
  engine.headlessLogisticsTestMode = true;
  engine.sausageDogsEnabled = false;
  engine.fallenTrees.length = 0;
  engine.spilledItems.length = 0;
  engine.beltOrangeCount = 0;
  engine.pollutionGrid.reset();
  engine.pollutionUnits = 0;
  engine.pollutionRadiusTiles = 0;
  engine.bioSettings.honeyFuel = false;
  engine.bioSettings.dogLeashMining = false;
  engine.bioSettings.beeConstruction = false;
  engine.bioSettings.rippleOrePhysics = false;
}

/**
 * Advances an autopilot runner + hero walk + synchronized factory simulation for one test tick.
 * Fixes the 2:1 `4x` clock skew where `engine.step(0.05 * 4)` was previously clamped to `0.10s`.
 */
export function stepAutopilotSynced(
  engine: CapytorioFactoryEngine,
  runner: {
    getWalkTarget(): { localX: number; localZ: number } | null;
    getSpeed(): number;
    getStatus?(): string;
    isAwaitingLiveSimulation?(): boolean;
    tick(dt: number): unknown;
    getSnapshot?(): { actionDetail?: string; phaseTitle?: string };
  },
  hero: { x: number; z: number },
  dt: number = 0.05,
  options?: StepAutopilotSyncedOptions
): void {
  const speed = runner.getSpeed();
  const instantTravel = options?.instantHeroTravel === true;
  const fastBuildMode = options?.fastBuildMode === true;
  const requestedBurst = Math.max(1, Math.floor(options?.maxBuildTicksPerEngineStep ?? 1));
  // In fastBuildMode without an explicit single-tick cap, drain pure-build ticks at maximum CPU speed
  const burstLimit =
    fastBuildMode && options?.maxBuildTicksPerEngineStep === undefined
      ? 128
      : requestedBurst;
  const nearMps = options?.nearWalkMps ?? 24;
  const cruiseMps = options?.cruiseWalkMps ?? 72;

  let waitingOnSim = false;
  const runTickBurst = (): void => {
    for (let b = 0; b < burstLimit; b++) {
      const wt = runner.getWalkTarget();
      if (wt) {
        if (instantTravel) {
          hero.x = wt.localX;
          hero.z = wt.localZ;
        } else {
          const dx = wt.localX - hero.x;
          const dz = wt.localZ - hero.z;
          const dist = Math.hypot(dx, dz);
          const baseMps = dist > 20 ? cruiseMps : nearMps;
          const walkStep = Math.min(dist, baseMps * speed * dt);
          if (dist > 1e-4) {
            hero.x += (dx / dist) * walkStep;
            hero.z += (dz / dist) * walkStep;
          }
        }
      }
      runner.tick(dt);
      waitingOnSim = isWaitingOnLiveSim(engine, runner, options);
      if (waitingOnSim) break;
    }
  };

  if (fastBuildMode) {
    withTutorialTestFastBuildMode(runTickBurst);
  } else {
    runTickBurst();
  }

  const stride = options?.buildPhaseEngineStepStride ?? 1;
  // During pure building/placing/walking ticks (idle crafting, non-wait detail), stride engine
  // stepping so we don't burn thousands of redundant full-factory sim steps between placements;
  // during wait/watch/craft/verify/research ticks, always run full synchronized stepEngineSynced.
  if (stride > 1 && !waitingOnSim) {
    const tickIdx = options?.tickIndex ?? 0;
    if (tickIdx % stride === 0) {
      engine.step(Math.min(0.1, dt * speed));
    }
    return;
  }

  stepEngineSynced(engine, dt * speed);
}

/**
 * Steps `engine.step(stepDt)` directly at maximum CPU speed (zero runner/navigator overhead)
 * until `predicate()` returns true or `maxSimSec` elapses.
 * Use in tests after a tutorial finishes building when verifying live item/fluid/science arrival.
 */
export function simulateEngineUntil(
  engine: CapytorioFactoryEngine,
  predicate: () => boolean,
  maxSimSec: number = 120,
  stepDt: number = 0.1
): { matched: boolean; elapsedSec: number } {
  if (predicate()) return { matched: true, elapsedSec: 0 };
  const safeStep = Math.max(0.01, Math.min(0.1, stepDt));
  let elapsed = 0;
  while (elapsed < maxSimSec - 1e-6) {
    engine.step(safeStep);
    elapsed += safeStep;
    if (predicate()) return { matched: true, elapsedSec: elapsed };
  }
  return { matched: predicate(), elapsedSec: elapsed };
}

/**
 * Drives any tutorial runner to completion at true maximum CPU speed (not capped to 4x):
 * skips all reading holds, placement cooldowns, walking animations, and item-arrival waits,
 * stepping `engine` only when the runner actually needs live simulation (e.g. crafting queue).
 */
export function runTutorialToCompletionAtMaxSpeed(
  engine: CapytorioFactoryEngine,
  runner: {
    getWalkTarget(): { localX: number; localZ: number } | null;
    getSpeed(): number;
    setSpeed?(speed: 0.1 | 0.5 | 1 | 2 | 4): void;
    getStatus(): string;
    isAwaitingLiveSimulation?(): boolean;
    tick(dt: number): unknown;
    getSnapshot?(): { actionDetail?: string; phaseTitle?: string };
  },
  hero: { x: number; z: number },
  maxOuterSteps: number = 8000
): string {
  runner.setSpeed?.(4);
  for (let i = 0; i < maxOuterSteps; i++) {
    stepAutopilotSynced(engine, runner, hero, 0.05, {
      buildPhaseEngineStepStride: 8,
      tickIndex: i,
      instantHeroTravel: true,
      maxBuildTicksPerEngineStep: 256,
      fastBuildMode: true,
    });
    const st = runner.getStatus();
    if (st === 'completed' || st === 'blocked' || st === 'idle') {
      return st;
    }
  }
  return runner.getStatus();
}

/**
 * Base raw & primary smelted supply items eligible for topology-preserving belt priming in tests.
 * Never includes science packs or downstream intermediates so every assembler, furnace, oil refinery,
 * chemical plant, splitter, tunnel, and Lab delivery path is still 100% exercised by real simulation.
 */
export const DEFAULT_PRIMED_RAW_SUPPLY_ITEMS: ReadonlySet<CapytorioItemId> = new Set<CapytorioItemId>([
  'iron_ore',
  'copper_ore',
  'coal',
  'stone',
  'iron_plate',
  'copper_plate',
  'stone_brick',
]);

export interface PrimeConnectedBeltsOptions {
  /** Allowed item IDs to prime onto empty connected belt tiles (default: raw ores + coal + plates + bricks). */
  allowedItems?: ReadonlySet<CapytorioItemId>;
  /** Items to seed per lane on each empty connected belt tile (default: 1 on both lanes = 2 items/tile). */
  itemsPerLane?: 1 | 2;
}

/**
 * Topology-preserving test helper that skips 100+ seconds of empty yellow-belt travel warm-up
 * without masking wiring defects:
 * - Walks ONLY physically connected belts, paired tunnels (`scanCollinearTunnelParity`), splitters,
 *   and `belt -> inserter -> belt` transfers proven reachable from live producers via
 *   `inferStaticBeltItemTopology(engine)`.
 * - Never jumps gaps, reversed belts, unpaired tunnels, or disconnected lines — broken layouts
 *   still receive zero items and fail immediately.
 * - Only primes empty single-item supply tiles whose inferred item is in `allowedItems` (raw/smelted
 *   base supplies by default), so downstream crafting, smelting, splitting, oil chemistry, and Lab
 *   delivery still run through full engine physics.
 */
export function primeConnectedSupplyBeltsForTest(
  engine: CapytorioFactoryEngine,
  options?: PrimeConnectedBeltsOptions
): { primedTiles: number; primedItems: number; byItem: Partial<Record<CapytorioItemId, number>> } {
  const allowed = options?.allowedItems ?? DEFAULT_PRIMED_RAW_SUPPLY_ITEMS;
  const itemsPerLane = options?.itemsPerLane ?? 1;
  const topo = inferStaticBeltItemTopology(engine);
  let primedTiles = 0;
  let primedItems = 0;
  const byItem: Partial<Record<CapytorioItemId, number>> = {};

  for (const m of engine.machines.values()) {
    if (m.type !== 'belt') continue;
    if (m.beltItems.length > 0) continue;
    const inferred = topo.beltItemsByTile.get(tileKey(m.gx, m.gz));
    if (!inferred || inferred.size !== 1) continue;
    const onlyItem = inferred.values().next().value!;
    if (!allowed.has(onlyItem)) continue;

    if (itemsPerLane === 2) {
      m.beltItems.push(
        { item: onlyItem, lane: 0, progress: 0.2 },
        { item: onlyItem, lane: 0, progress: 0.7 },
        { item: onlyItem, lane: 1, progress: 0.2 },
        { item: onlyItem, lane: 1, progress: 0.7 }
      );
      primedItems += 4;
    } else {
      m.beltItems.push(
        { item: onlyItem, lane: 0, progress: 0.45 },
        { item: onlyItem, lane: 1, progress: 0.45 }
      );
      primedItems += 2;
    }
    engine.markBeltTileExternallyMutated(m);
    primedTiles++;
    byItem[onlyItem] = (byItem[onlyItem] ?? 0) + (itemsPerLane === 2 ? 4 : 2);
  }

  return { primedTiles, primedItems, byItem };
}

export interface IsolatedStampTestRig {
  inst: InstantiatedTutorialStamp;
  inputChests: Map<string, { gx: number; gz: number; itemId: CapytorioItemId }>;
  /** Counts items currently sitting on each output port belt tile (or one tile downstream if drained). */
  countOutputPortItems: (portId: string, itemId?: CapytorioItemId) => number;
  /** Collects items on output port belts + internal output buffers of assemblers/furnaces producing `itemId`. */
  countProducedOutput: (portId: string, itemId: CapytorioItemId) => number;
}

/**
 * Stamps a single `TutorialStampSpec` onto a clean headless logistics engine, wires creative solar
 * power to its `power_in` port (and all input feeder inserters), and attaches stocked chests +
 * fast inserters directly behind every belt input port so any factory module can be functionally
 * verified in milliseconds without running a full tutorial campaign.
 */
export function setupIsolatedStampModuleForTest(
  engine: CapytorioFactoryEngine,
  spec: TutorialStampSpec,
  options?: {
    originGx?: number;
    originGz?: number;
    rotation?: CapytorioDirection;
    mirror?: boolean;
    /** Override initial stock per input port ID (set to `0` for manual trickle injection). */
    stockByPortId?: Record<string, number>;
    /** Default initial item count placed into each input feeder chest (default: `200`). */
    defaultStock?: number;
  }
): IsolatedStampTestRig {
  configureHeadlessNonBioTestEngine(engine);
  engine.freeBuildMode = true;

  const originGx = options?.originGx ?? 20;
  const originGz = options?.originGz ?? 20;
  const rotation = options?.rotation ?? 0;
  const mirror = options?.mirror ?? false;
  const defaultStock = options?.defaultStock ?? 200;

  const inst = instantiateTutorialStamp(spec, originGx, originGz, rotation, mirror);
  for (let i = 0; i < inst.machines.length; i++) {
    const m = inst.machines[i];
    const placed = engine.placeMachine(m.toolId ?? m.machineType, m.gx, m.gz, m.dir);
    if (!placed.ok) {
      throw new Error(
        `setupIsolatedStampModuleForTest(${spec.id}) failed to place ${m.label} (${m.toolId ?? m.machineType}) at (${m.gx},${m.gz}) dir=${m.dir}: ${placed.reason}`
      );
    }
    if (m.recipeId) {
      engine.setAssemblerRecipeAt(m.gx, m.gz, m.recipeId);
    }
  }

  // Clear any natural trees inside the stamp and immediate perimeter, then power the stamp and
  // all input feeder inserters via local solar panels + small_electric_poles (100% immune to water
  // between the Landing Pad and stamp origin, and requires zero tech unlocks in freeBuildMode).
  const clearTreesInBox = (minGx: number, minGz: number, maxGx: number, maxGz: number): void => {
    for (let gx = minGx; gx <= maxGx; gx++) {
      for (let gz = minGz; gz <= maxGz; gz++) {
        if (engine.hasTreeAt(gx, gz)) {
          engine.harvestTreeAt(gx, gz);
        }
      }
    }
  };
  const placePoleCleared = (gx: number, gz: number): boolean => {
    if (engine.getMachineAt(gx, gz)) return true;
    clearTreesInBox(gx - 1, gz - 1, gx + 1, gz + 1);
    return engine.placeMachine('small_electric_pole', gx, gz, 0).ok;
  };
  const feederReserved = new Set<string>();
  for (let i = 0; i < inst.ports.length; i++) {
    const p = inst.ports[i];
    if (p.kind !== 'belt' || p.flow !== 'input' || !p.resourceTag) continue;
    const dx = CAPYTORIO_DIR_DX[p.dir];
    const dz = CAPYTORIO_DIR_DZ[p.dir];
    feederReserved.add(tileKey(p.gx - dx, p.gz - dz));
    feederReserved.add(tileKey(p.gx - dx * 2, p.gz - dz * 2));
  }
  const minGx = inst.bounds.gx;
  const minGz = inst.bounds.gz;
  const maxGx = inst.bounds.gx + inst.bounds.width - 1;
  const maxGz = inst.bounds.gz + inst.bounds.height - 1;

  // Place a connected ring of poles just outside the stamp perimeter (every 4 tiles, within 7.5 wire reach)
  // AND attach 6 solar panels along the top exterior band (`360 kW` >= any single stamp's draw).
  const ringTopZ = minGz - 1;
  const ringLeftX = minGx - 3;
  const placedRingPoles: Array<[number, number]> = [];
  for (let px = ringLeftX; px <= maxGx + 1; px += 4) {
    if (!feederReserved.has(tileKey(px, ringTopZ)) && placePoleCleared(px, ringTopZ)) {
      placedRingPoles.push([px, ringTopZ]);
    }
  }
  for (let pz = ringTopZ + 4; pz <= maxGz + 2; pz += 4) {
    if (!feederReserved.has(tileKey(ringLeftX, pz)) && placePoleCleared(ringLeftX, pz)) {
      placedRingPoles.push([ringLeftX, pz]);
    }
  }
  // Place 6 solar panels (3x3) right above the north pole ring (`z = ringTopZ - 3`), covered by the north poles
  for (let s = 0; s < 6; s++) {
    const sx = ringLeftX + s * 3;
    const sz = ringTopZ - 3;
    clearTreesInBox(sx, sz, sx + 2, sz + 2);
    engine.placeMachine('solar_panel', sx, sz, 0);
  }
  // Also bridge along the south edge if power_in sits deeper inside the stamp (> 6 tiles from north edge)
  const powerInPort = inst.ports.find((p) => p.kind === 'power');
  if (powerInPort && powerInPort.gz - ringTopZ > 6) {
    const southZ = maxGz + 1;
    for (let px = ringLeftX; px <= maxGx + 1; px += 4) {
      if (!feederReserved.has(tileKey(px, southZ))) {
        placePoleCleared(px, southZ);
      }
    }
  }

  const inputChests = new Map<string, { gx: number; gz: number; itemId: CapytorioItemId }>();
  for (let i = 0; i < inst.ports.length; i++) {
    const p = inst.ports[i];
    if (p.kind !== 'belt' || p.flow !== 'input' || !p.resourceTag) continue;
    const dx = CAPYTORIO_DIR_DX[p.dir];
    const dz = CAPYTORIO_DIR_DZ[p.dir];
    const ix = p.gx - dx;
    const iz = p.gz - dz;
    const cx = p.gx - dx * 2;
    const cz = p.gz - dz * 2;
    clearTreesInBox(Math.min(ix, cx) - 1, Math.min(iz, cz) - 1, Math.max(ix, cx) + 1, Math.max(iz, cz) + 1);
    const insPlaced = engine.placeMachine('fast_inserter', ix, iz, p.dir);
    if (!insPlaced.ok) {
      throw new Error(`Failed to place feeder inserter for port ${p.id} at (${ix},${iz}): ${insPlaced.reason}`);
    }
    const chestPlaced = engine.placeMachine('steel_chest', cx, cz, 0);
    if (!chestPlaced.ok) {
      throw new Error(`Failed to place feeder chest for port ${p.id} at (${cx},${cz}): ${chestPlaced.reason}`);
    }
    // Power every input feeder inserter via an adjacent small_electric_pole linked into the perimeter ring
    const poleOffsets: Array<[number, number]> = [
      [cx - dx, cz - dz],
      [ix - dz, iz + dx],
      [ix + dz, iz - dx],
      [cx - dz, cz + dx],
      [cx + dz, cz - dx],
    ];
    for (let po = 0; po < poleOffsets.length; po++) {
      const [px, pz] = poleOffsets[po];
      if (!feederReserved.has(tileKey(px, pz)) && !engine.getMachineAt(px, pz) && placePoleCleared(px, pz)) {
        break;
      }
    }
    const stock = options?.stockByPortId?.[p.id] ?? defaultStock;
    const chest = engine.getMachineAt(cx, cz);
    if (chest && stock > 0) {
      chest.outputBuffer[p.resourceTag] = stock;
    }
    inputChests.set(p.id, { gx: cx, gz: cz, itemId: p.resourceTag });
  }
  void placedRingPoles;

  const countOutputPortItems = (portId: string, itemId?: CapytorioItemId): number => {
    const p = inst.ports.find((pt) => pt.id === portId);
    if (!p) return 0;
    const belt = engine.getMachineAt(p.gx, p.gz);
    if (!belt) return 0;
    let total = 0;
    for (let i = 0; i < belt.beltItems.length; i++) {
      const bi = belt.beltItems[i];
      if (!itemId || bi.item === itemId) {
        total += bi.stackCount ?? 1;
      }
    }
    return total;
  };

  const countProducedOutput = (portId: string, itemId: CapytorioItemId): number => {
    let total = countOutputPortItems(portId, itemId);
    // Also check all belt tiles inside the stamp bounds carrying `itemId`
    for (const m of engine.machines.values()) {
      if (m.gx < minGx || m.gx > maxGx || m.gz < minGz || m.gz > maxGz) {
        continue;
      }
      if (m.type === 'belt') {
        const p = inst.ports.find((pt) => pt.id === portId);
        if (p && m.gx === p.gx && m.gz === p.gz) continue;
        for (let i = 0; i < m.beltItems.length; i++) {
          if (m.beltItems[i].item === itemId) total += m.beltItems[i].stackCount ?? 1;
        }
      } else if (m.type === 'assembler' || m.type === 'furnace') {
        total += m.outputBuffer[itemId] ?? 0;
      }
    }
    return total;
  };

  return { inst, inputChests, countOutputPortItems, countProducedOutput };
}


