import fs from 'node:fs';
import path from 'node:path';
import type { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';

export interface SerializedDiskCheckpoint<T = unknown> {
  schemaVersion: string;
  payload: T;
}

/**
 * Loads an ephemeral per-run tutorial checkpoint from `CAPY_TUTORIAL_CHECKPOINT_DIR`
 * when the stored `schemaVersion` matches. Returns `null` on miss, stale version,
 * or concurrent worker race so every caller cleanly self-bootstraps solo.
 */
export function loadDiskTutorialCheckpoint<T>(
  name: string,
  schemaVersion: string
): T | null {
  const dir = process.env.CAPY_TUTORIAL_CHECKPOINT_DIR?.trim();
  if (!dir) return null;
  try {
    const raw = fs.readFileSync(path.join(dir, `${name}.json`), 'utf8');
    const parsed = JSON.parse(raw) as Partial<SerializedDiskCheckpoint<T>>;
    if (parsed && parsed.schemaVersion === schemaVersion && parsed.payload !== undefined) {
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
  try {
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = path.join(dir, `${name}.${process.pid}.${Date.now()}.tmp`);
    const finalPath = path.join(dir, `${name}.json`);
    const envelope: SerializedDiskCheckpoint<T> = { schemaVersion, payload };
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
  /** Base walk speed in m/s when <= 20m from target (default 24). */
  nearWalkMps?: number;
  /** Cruise walk speed in m/s when > 20m from target (default 72). */
  cruiseWalkMps?: number;
}

const LIVE_SIM_WAIT_RE =
  /^(?:wait|watch|verify|warm|craft|research|charg|harvest|collect|check|audit|soak|launch)|\b(?:waiting|watching|verifying|warming|researching|crafting|delivering|producing|awaiting|filling|bootstrapping)\b/i;

/**
 * Advances an autopilot runner + hero walk + synchronized factory simulation for one test tick.
 * Fixes the 2:1 `4x` clock skew where `engine.step(0.05 * 4)` was previously clamped to `0.10s`.
 */
export function stepAutopilotSynced(
  engine: CapytorioFactoryEngine,
  runner: {
    getWalkTarget(): { localX: number; localZ: number } | null;
    getSpeed(): number;
    tick(dt: number): unknown;
    getSnapshot?(): { actionDetail?: string; phaseTitle?: string };
  },
  hero: { x: number; z: number },
  dt: number = 0.05,
  options?: StepAutopilotSyncedOptions
): void {
  const speed = runner.getSpeed();
  const wt = runner.getWalkTarget();
  if (wt) {
    const dx = wt.localX - hero.x;
    const dz = wt.localZ - hero.z;
    const dist = Math.hypot(dx, dz);
    const nearMps = options?.nearWalkMps ?? 24;
    const cruiseMps = options?.cruiseWalkMps ?? 72;
    const baseMps = dist > 20 ? cruiseMps : nearMps;
    const walkStep = Math.min(dist, baseMps * speed * dt);
    if (dist > 1e-4) {
      hero.x += (dx / dist) * walkStep;
      hero.z += (dz / dist) * walkStep;
    }
  }
  runner.tick(dt);

  const stride = options?.buildPhaseEngineStepStride ?? 1;
  // During pure building/placing/walking ticks (idle crafting, non-wait detail), step once
  // per tick (capped at 0.1s) so belts stay steadily populated without double-stepping; during
  // wait/watch/craft/verify/research ticks, run full synchronized stepEngineSynced (e.g. 2x0.1s at 4x).
  if (stride > 1 && !options?.needsLiveSim) {
    const craftingBusy = engine.craftingQueue.length > 0;
    if (!craftingBusy) {
      let waitingOnSim = false;
      if (runner.getSnapshot) {
        const snap = runner.getSnapshot();
        const detail = snap.actionDetail ?? '';
        if (LIVE_SIM_WAIT_RE.test(detail)) {
          waitingOnSim = true;
        }
      }
      if (!waitingOnSim) {
        engine.step(Math.min(0.1, dt * speed));
        return;
      }
    }
  }

  stepEngineSynced(engine, dt * speed);
}
