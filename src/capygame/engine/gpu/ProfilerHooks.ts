/**
 * Zero-allocation nested sub-phase timers and rebuild counters for the
 * `district_gameplay` ("Active District Logic") profiler phase.
 *
 * Engine modules (factory sim, 3D renderer, tutorial runner, network solvers) do not hold a
 * `PerformanceProfiler` reference, so they call these module-level hooks instead. Every hook is
 * a cheap no-op unless the profiler is enabled AND the current frame is inside the
 * `district_gameplay` phase (the scope is toggled automatically by `PerformanceProfiler`).
 *
 * Sub-phase time is reported as a nested breakdown of its parent and is never added to the
 * frame CPU total, so existing module percentages stay unchanged.
 *
 * Note: browsers coarsen `performance.now()` (about 100 us without cross-origin isolation), so
 * individual sub-millisecond samples are noisy; the 60-frame averages remain representative.
 */

export interface ProfilerSubPhaseDef {
  readonly id: string;
  readonly label: string;
  /** 1 = direct child of Active District Logic, 2 = child of depth-1 entry, 3 = child of depth-2 entry. */
  readonly depth: 1 | 2 | 3;
}

export const PROFILER_SUB_PHASE_DEFS = [
  { id: 'capy_hero_camera', label: 'Hero, Camera & Autopilot', depth: 1 },
  { id: 'capy_tutorial_tick', label: 'Autopilot Tutorial Tick', depth: 2 },
  { id: 'capy_hero_collisions', label: 'Hero Building Collisions', depth: 2 },
  { id: 'capy_sim_active', label: 'Factory Sim (Active Surface)', depth: 1 },
  { id: 'capy_sim_networks', label: 'Power, Fluid & Heat Networks', depth: 2 },
  { id: 'capy_sim_circuit_bots', label: 'Circuit & Bot Networks', depth: 2 },
  { id: 'capy_sim_machines', label: 'Machine Loop (Belts/Ins/Crafters)', depth: 2 },
  { id: 'capy_sim_world', label: 'Rail, Vehicles, Dogs & Trees', depth: 2 },
  { id: 'capy_world_trees', label: 'Fallen Trees', depth: 3 },
  { id: 'capy_world_rails', label: 'Rails & Trains', depth: 3 },
  { id: 'capy_world_vehicles', label: 'Drivable Vehicles', depth: 3 },
  { id: 'capy_dogs_kennels', label: 'Dogs: Kennels & Spawn', depth: 3 },
  { id: 'capy_dogs_step', label: 'Dogs: AI, Move & Spine', depth: 3 },
  { id: 'capy_dogs_collisions', label: 'Dogs: Solid Collisions', depth: 3 },
  { id: 'capy_world_spills', label: 'Spilled Items', depth: 3 },
  { id: 'capy_world_spoilage', label: 'Spoilage & Freshness', depth: 3 },
  { id: 'capy_sim_background', label: 'Background Planet Surfaces', depth: 1 },
  { id: 'capy_render_sync', label: 'Scene Sync (3D Renderer)', depth: 1 },
  { id: 'capy_sync_surface', label: 'Clipmap Surface Layer', depth: 2 },
  { id: 'capy_sync_wires_pipes', label: 'Power Wires & Fluid Pipes', depth: 2 },
  { id: 'capy_sync_terrain_props', label: 'Ground Deck & Tree/Ore Props', depth: 2 },
  { id: 'capy_sync_machines', label: 'Machines, Belts & Items', depth: 2 },
  { id: 'capy_sync_rail_dogs', label: 'Rail & Sausage Dog Meshes', depth: 2 },
  { id: 'capy_sync_cursor', label: 'Cursor, Ghosts & Selection', depth: 2 },
  { id: 'capy_ui_snapshot', label: 'UI Snapshot (HUD)', depth: 1 },
] as const satisfies readonly ProfilerSubPhaseDef[];

export type ProfilerSubPhaseId = (typeof PROFILER_SUB_PHASE_DEFS)[number]['id'];

export const PROFILER_COUNTER_DEFS = [
  { id: 'topology_bumps', label: 'Topology Bumps' },
  { id: 'fluid_rebuilds', label: 'Fluid Net Rebuilds' },
  { id: 'electric_rebuilds', label: 'Electric Net Rebuilds' },
  { id: 'deck_rebuilds', label: 'Ground Deck Rebuilds' },
  { id: 'props_rebuilds', label: 'Tree/Ore Prop Rescans' },
  { id: 'belt_rebuilds', label: 'Belt Mesh Rebuilds' },
  { id: 'proxy_rebuilds', label: 'Proxy Mesh Rebuilds' },
] as const;

export type ProfilerCounterId = (typeof PROFILER_COUNTER_DEFS)[number]['id'];

export const PROFILER_GAUGE_DEFS = [
  { id: 'machines', label: 'Machines' },
  { id: 'awake_machines', label: 'Awake Machines' },
  { id: 'sleeping_machines', label: 'Sleeping Machines' },
  { id: 'belt_lines', label: 'Belt Transport Lines' },
  { id: 'belt_items_drawn', label: 'Belt Items Drawn' },
  { id: 'surfaces', label: 'Surfaces' },
  { id: 'ups', label: 'Live UPS' },
  { id: 'pollution_radius', label: 'Pollution Reach (tiles)' },
] as const;

export type ProfilerGaugeId = (typeof PROFILER_GAUGE_DEFS)[number]['id'];

export const SUB_PHASE_COUNT = PROFILER_SUB_PHASE_DEFS.length;
export const COUNTER_COUNT = PROFILER_COUNTER_DEFS.length;
export const GAUGE_COUNT = PROFILER_GAUGE_DEFS.length;

const SUB_INDEX: Record<ProfilerSubPhaseId, number> = Object.create(null);
for (let i = 0; i < SUB_PHASE_COUNT; i++) SUB_INDEX[PROFILER_SUB_PHASE_DEFS[i].id] = i;
const COUNTER_INDEX: Record<ProfilerCounterId, number> = Object.create(null);
for (let i = 0; i < COUNTER_COUNT; i++) COUNTER_INDEX[PROFILER_COUNTER_DEFS[i].id] = i;
const GAUGE_INDEX: Record<ProfilerGaugeId, number> = Object.create(null);
for (let i = 0; i < GAUGE_COUNT; i++) GAUGE_INDEX[PROFILER_GAUGE_DEFS[i].id] = i;

let hooksEnabled = false;
let scopeActive = false;
let suspendDepth = 0;

const NO_START = -1;
const subStartTimes = new Float64Array(SUB_PHASE_COUNT).fill(NO_START);
/** Per-frame accumulated sub-phase milliseconds (read by `PerformanceProfiler.endFrame`). */
export const subPhaseFrameMs = new Float32Array(SUB_PHASE_COUNT);
/** Per-frame counter increments (read by `PerformanceProfiler.endFrame`). */
export const counterFrame = new Float32Array(COUNTER_COUNT);
/** Latest gauge values (sticky across frames, cleared whenever profiling is toggled). */
export const gaugeValues = new Float32Array(GAUGE_COUNT);

function isRecording(): boolean {
  return hooksEnabled && scopeActive && suspendDepth === 0;
}

export function setProfilerHooksEnabled(enabled: boolean): void {
  hooksEnabled = enabled;
  scopeActive = false;
  suspendDepth = 0;
  subStartTimes.fill(NO_START);
  gaugeValues.fill(0);
}

export function areProfilerHooksRecording(): boolean {
  return isRecording();
}

/** Toggled by `PerformanceProfiler` when the `district_gameplay` phase starts/ends. */
export function setProfilerHooksScope(active: boolean): void {
  scopeActive = active;
  if (!active) subStartTimes.fill(NO_START);
}

/**
 * Clears per-frame accumulators (called from `PerformanceProfiler.beginFrame`). Also closes the
 * district scope as a safety net in case a previous district tick threw before `endPhase`.
 */
export function resetProfilerHooksFrame(): void {
  scopeActive = false;
  subPhaseFrameMs.fill(0);
  counterFrame.fill(0);
  subStartTimes.fill(NO_START);
}

export function profSubStart(id: ProfilerSubPhaseId): void {
  if (!isRecording()) return;
  subStartTimes[SUB_INDEX[id]] = performance.now();
}

export function profSubEnd(id: ProfilerSubPhaseId): void {
  if (!isRecording()) return;
  const idx = SUB_INDEX[id];
  const start = subStartTimes[idx];
  if (start !== NO_START) {
    subPhaseFrameMs[idx] += performance.now() - start;
    subStartTimes[idx] = NO_START;
  }
}

export function profCount(id: ProfilerCounterId, amount: number = 1): void {
  if (!isRecording()) return;
  counterFrame[COUNTER_INDEX[id]] += amount;
}

export function profGauge(id: ProfilerGaugeId, value: number): void {
  if (!isRecording()) return;
  gaugeValues[GAUGE_INDEX[id]] = value;
}

/**
 * Suspends recording (e.g. while background planet surfaces reuse the same engine code paths)
 * so their work is only attributed to the enclosing `capy_sim_background` timer.
 */
export function profSuspend(): void {
  suspendDepth++;
}

export function profResume(): void {
  if (suspendDepth > 0) suspendDepth--;
}
