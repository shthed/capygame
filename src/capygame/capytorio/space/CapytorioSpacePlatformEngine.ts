/**
 * Zero-Three.js Factorio Space Age Space Platform simulation engine.
 * Isolated inside the lazy `feature-capytorio-space` Rollup chunk.
 *
 * Manages:
 * - Constructible `space_platform_<N>` zero-gravity surfaces (`gravity = 0`, `pressure = 0`)
 * - Orthogonally connected `space_platform_foundation` deck grids & vacuum build constraints
 * - Pre-allocated zero-alloc SoA drifting asteroid chunk pools (`MAX_ASTEROID_CHUNKS = 64`)
 * - Powered `asteroid_collector` (`3x3`, `60 kW`, `39` slots) chunk harvesting
 * - Dual-propellant `thruster` (`4x5`, `thruster_fuel` + `thruster_oxidizer`) thrust & interplanetary travel
 * - Continuous orbital solar output scaling (`600%` Lava World / `300%` Capys World / `200%` Swamp World / `120%` Zappy World / `60%` Penguin World)
 */

import {
  canChestAcceptItem,
  getCapytorioChestSlotCount,
  getCapytorioItemStackSize,
  type CapytorioItemId,
} from '../core/CapytorioData';
import {
  hasSimLabObserver,
  notifySimLabAction,
  notifySimLabStep,
  notifySimLabWorldCreated,
} from '../simlab/SimLabObserver';
import type { CapytorioPlanetId } from '../../engine/OrbitalFlightPhysics';
import {
  getActiveCapytorioMapGen,
  getActiveCapytorioPlanet,
  setActiveCapytorioMapGen,
} from '../mapgen/CapytorioTerrainGen';
import type {
  CapytorioFactoryEngine,
  CapytorioMachine,
  CapytorioStepCallbacks,
} from '../sim/CapytorioFactoryEngine';
import {
  createSpacePlatformSurfaceProperties,
  resolveSpacePlatformOrbitSolarPct,
} from '../sim/CapytorioSurfaceState';
import type {
  CapytorioAsteroidChunkRenderView,
  CapytorioOrbitalRequest,
  CapytorioSpaceLocationId,
  CapytorioSpacePlatformEngineHandle,
  CapytorioSpacePlatformLogisticsView,
  CapytorioSpacePlatformOrbitVisual,
  CapytorioSpacePlatformSerialized,
  CapytorioSpacePlatformSnapshot,
  CapytorioSpaceRouteStop,
  CapytorioSurfaceEngineFactoryFn,
  CapytorioUniverseHostLike,
} from './CapytorioSpaceContracts';

export const MAX_ASTEROID_CHUNKS = 64;
export const MAX_SPACE_SCHEDULE_STOPS = 16;
export const SOLAR_SYSTEM_EDGE_ROUTE_KM = 100_000;
export const BOOPED_PLANET_ROUTE_KM = 4_000_000;

const DEFAULT_SCHEDULE_WAIT_SEC = 5;
const MAX_SCHEDULE_WAIT_SEC = 3600;

const VALID_SPACE_PLANET_IDS: ReadonlySet<string> = new Set<CapytorioPlanetId>([
  'capys_world',
  'lava_world',
  'swamp_world',
  'zappy_world',
  'penguin_world',
]);

const VALID_SPACE_LOCATION_IDS: ReadonlySet<string> = new Set<CapytorioSpaceLocationId>([
  'capys_world',
  'lava_world',
  'swamp_world',
  'zappy_world',
  'penguin_world',
  'solar_system_edge',
  'booped_planet',
]);

const ASTEROID_KIND_ITEMS: readonly CapytorioItemId[] = [
  'metallic_asteroid_chunk',
  'carbonic_asteroid_chunk',
  'oxide_asteroid_chunk',
  'promethium_asteroid_chunk',
];

/** Authentic Factorio 2.0/2.1 interplanetary & deep-space route distances in km (symmetric matrix). */
const PLANET_ORBIT_INDEX: Readonly<Record<CapytorioSpaceLocationId, number>> = {
  lava_world: 1,
  capys_world: 2,
  swamp_world: 3,
  zappy_world: 4,
  penguin_world: 5,
  solar_system_edge: 6,
  booped_planet: 7,
};

export function getInterplanetaryRouteDistanceKm(
  fromLocation: CapytorioSpaceLocationId,
  toLocation: CapytorioSpaceLocationId
): number {
  if (fromLocation === toLocation) return 0;
  if (fromLocation === 'booped_planet' || toLocation === 'booped_planet') {
    const other = fromLocation === 'booped_planet' ? toLocation : fromLocation;
    if (other === 'solar_system_edge') return BOOPED_PLANET_ROUTE_KM;
    return BOOPED_PLANET_ROUTE_KM + getInterplanetaryRouteDistanceKm(other, 'solar_system_edge');
  }
  if (fromLocation === 'solar_system_edge' || toLocation === 'solar_system_edge') {
    const other = fromLocation === 'solar_system_edge' ? toLocation : fromLocation;
    if (other === 'penguin_world') return SOLAR_SYSTEM_EDGE_ROUTE_KM;
    return SOLAR_SYSTEM_EDGE_ROUTE_KM + getInterplanetaryRouteDistanceKm(other, 'penguin_world');
  }
  const a = PLANET_ORBIT_INDEX[fromLocation] ?? 2;
  const b = PLANET_ORBIT_INDEX[toLocation] ?? 2;
  const hops = Math.abs(a - b);
  if (fromLocation === 'penguin_world' || toLocation === 'penguin_world') {
    return 30_000 + Math.max(0, hops - 1) * 15_000;
  }
  return 15_000 * hops;
}

/** Entities strictly forbidden in zero-gravity vacuum on Space Platforms. */
const FORBIDDEN_SPACE_PLATFORM_VARIANTS = new Set<string>([
  'burner_mining_drill',
  'electric_mining_drill',
  'big_mining_drill',
  'offshore_pump',
  'pumpjack',
  'rocket_silo',
  'cargo_landing_pad',
  'landing_pad_unloading_bay',
  'stone_furnace',
  'steel_furnace',
  'boiler',
  'steam_engine',
  'steam_turbine',
  'burner_inserter',
  'heating_tower',
  'rail',
  'rail_ramp',
  'rail_support',
  'train_stop',
  'rail_signal',
  'rail_chain_signal',
  'locomotive',
  'cargo_wagon',
  'fluid_wagon',
  'car',
  'tank',
  'capytron',
]);

function packTileKey(gx: number, gz: number): number {
  return (gx + 32768) * 65536 + (gz + 32768);
}

function unpackTileX(key: number): number {
  return Math.floor(key / 65536) - 32768;
}

function unpackTileZ(key: number): number {
  return (key % 65536) - 32768;
}

interface SpacePlatformRuntime {
  surfaceId: string;
  name: string;
  locationPlanetId: CapytorioSpaceLocationId;
  destinationPlanetId: CapytorioSpaceLocationId | null;
  inTransit: boolean;
  transitProgress01: number;
  routeDistanceKm: number;
  velocityKmPerSec: number;
  thrustMn: number;
  solarPowerPct: number;
  foundationTiles: Set<number>;
  foundationCoords: Int32Array;
  foundationTileCount: number;
  foundationRevision: number;
  orbitalRequests: CapytorioOrbitalRequest[];
  schedule: CapytorioSpaceRouteStop[];
  scheduleIndex: number;
  schedulePaused: boolean;
  scheduleWaitElapsedSec: number;
  tutorialScheduleBypass: boolean;
  hubMachineId: number | null;
  hubSlotCount: number;
  solarSystemEdgeReached: boolean;
  maxShatteredDistanceKm: number;
  promethiumChunksHarvested: number;
  // Pre-allocated zero-alloc SoA asteroid chunk/hazard pool
  chunkActive: Uint8Array;
  chunkKind: Uint8Array;
  chunkTier: Uint8Array;
  chunkHp: Float32Array;
  chunkX: Float32Array;
  chunkZ: Float32Array;
  chunkVx: Float32Array;
  chunkVz: Float32Array;
  activeChunkCount: number;
  spawnAccumSec: number;
  turretFireAccumSec: number;
  rngState: number;
  renderView: CapytorioAsteroidChunkRenderView;
}

function nextPlatformRng(rt: SpacePlatformRuntime): number {
  let x = rt.rngState | 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  rt.rngState = x === 0 ? 0x6d2b79f5 : x;
  return (rt.rngState >>> 0) / 4294967296;
}

function rebuildFoundationCoordsCache(rt: SpacePlatformRuntime): void {
  const needed = rt.foundationTiles.size * 2;
  if (rt.foundationCoords.length < needed) {
    let nextCap = Math.max(256, rt.foundationCoords.length);
    while (nextCap < needed) nextCap *= 2;
    rt.foundationCoords = new Int32Array(nextCap);
  }
  let idx = 0;
  for (const key of rt.foundationTiles) {
    rt.foundationCoords[idx++] = unpackTileX(key);
    rt.foundationCoords[idx++] = unpackTileZ(key);
  }
  rt.foundationTileCount = rt.foundationTiles.size;
  rt.foundationRevision++;
  syncRenderViewRef(rt);
}

function syncRenderViewRef(rt: SpacePlatformRuntime): void {
  const rv = rt.renderView as {
    activeCount: number;
    foundationCoords: Int32Array;
    foundationTileCount: number;
    foundationRevision: number;
    thrustMn: number;
    inTransit: boolean;
    velocityKmPerSec: number;
    locationPlanetId: CapytorioSpaceLocationId;
    destinationPlanetId: CapytorioSpaceLocationId | null;
    transitProgress01: number;
    solarPowerPct: number;
  };
  rv.activeCount = rt.activeChunkCount;
  rv.foundationCoords = rt.foundationCoords;
  rv.foundationTileCount = rt.foundationTileCount;
  rv.foundationRevision = rt.foundationRevision;
  rv.thrustMn = rt.thrustMn;
  rv.inTransit = rt.inTransit;
  rv.velocityKmPerSec = rt.velocityKmPerSec;
  rv.locationPlanetId = rt.locationPlanetId;
  rv.destinationPlanetId = rt.destinationPlanetId;
  rv.transitProgress01 = rt.transitProgress01;
  rv.solarPowerPct = rt.solarPowerPct;
}

function createRuntimeRecord(
  surfaceId: string,
  name: string,
  locationPlanetId: CapytorioSpaceLocationId,
  solarPowerPct: number,
  seed: number
): SpacePlatformRuntime {
  const chunkActive = new Uint8Array(MAX_ASTEROID_CHUNKS);
  const chunkKind = new Uint8Array(MAX_ASTEROID_CHUNKS);
  const chunkTier = new Uint8Array(MAX_ASTEROID_CHUNKS);
  const chunkHp = new Float32Array(MAX_ASTEROID_CHUNKS);
  const chunkX = new Float32Array(MAX_ASTEROID_CHUNKS);
  const chunkZ = new Float32Array(MAX_ASTEROID_CHUNKS);
  const chunkVx = new Float32Array(MAX_ASTEROID_CHUNKS);
  const chunkVz = new Float32Array(MAX_ASTEROID_CHUNKS);
  const foundationCoords = new Int32Array(256);

  const rt: SpacePlatformRuntime = {
    surfaceId,
    name,
    locationPlanetId,
    destinationPlanetId: null,
    inTransit: false,
    transitProgress01: 0,
    routeDistanceKm: 0,
    velocityKmPerSec: 0,
    thrustMn: 0,
    solarPowerPct,
    foundationTiles: new Set<number>(),
    foundationCoords,
    foundationTileCount: 0,
    foundationRevision: 0,
    orbitalRequests: [],
    schedule: [],
    scheduleIndex: 0,
    schedulePaused: false,
    scheduleWaitElapsedSec: 0,
    tutorialScheduleBypass: false,
    hubMachineId: null,
    hubSlotCount: 59,
    solarSystemEdgeReached: false,
    maxShatteredDistanceKm: 0,
    promethiumChunksHarvested: 0,
    chunkActive,
    chunkKind,
    chunkTier,
    chunkHp,
    chunkX,
    chunkZ,
    chunkVx,
    chunkVz,
    activeChunkCount: 0,
    spawnAccumSec: 0,
    turretFireAccumSec: 0,
    rngState: seed | 0 || 0x13579bdf,
    renderView: {
      maxChunks: MAX_ASTEROID_CHUNKS,
      activeCount: 0,
      chunkActive,
      chunkKind,
      chunkTier,
      chunkX,
      chunkZ,
      chunkVx,
      chunkVz,
      foundationCoords,
      foundationTileCount: 0,
      foundationRevision: 0,
      thrustMn: 0,
      inTransit: false,
      velocityKmPerSec: 0,
      locationPlanetId,
      destinationPlanetId: null,
      transitProgress01: 0,
      solarPowerPct,
    },
  };
  return rt;
}

function sanitizeScheduleStops(
  rawStops: readonly CapytorioSpaceRouteStop[]
): CapytorioSpaceRouteStop[] {
  const out: CapytorioSpaceRouteStop[] = [];
  for (let i = 0; i < rawStops.length && out.length < MAX_SPACE_SCHEDULE_STOPS; i++) {
    const s = rawStops[i];
    if (!s || typeof s !== 'object' || typeof s.planetId !== 'string') continue;
    if (!VALID_SPACE_LOCATION_IDS.has(s.planetId)) continue;
    const cond: CapytorioSpaceRouteStop['waitCondition'] =
      s.waitCondition === 'cargo_full' ||
      s.waitCondition === 'cargo_empty' ||
      s.waitCondition === 'time_elapsed'
        ? s.waitCondition
        : 'time_elapsed';
    let waitSec: number | undefined;
    if (cond === 'time_elapsed' || s.waitSec !== undefined) {
      if (typeof s.waitSec === 'number') {
        if (Number.isFinite(s.waitSec)) {
          waitSec = Math.max(0, Math.min(MAX_SCHEDULE_WAIT_SEC, s.waitSec));
        } else if (s.waitSec === Number.POSITIVE_INFINITY) {
          waitSec = MAX_SCHEDULE_WAIT_SEC;
        } else if (s.waitSec === Number.NEGATIVE_INFINITY) {
          waitSec = 0;
        } else {
          waitSec = DEFAULT_SCHEDULE_WAIT_SEC;
        }
      } else if (cond === 'time_elapsed') {
        waitSec = DEFAULT_SCHEDULE_WAIT_SEC;
      }
    }
    out.push(
      waitSec !== undefined
        ? { planetId: s.planetId, waitCondition: cond, waitSec }
        : { planetId: s.planetId, waitCondition: cond }
    );
  }
  return out;
}

function isSpaceLocationTechUnlocked(
  dest: CapytorioSpaceLocationId,
  unlockedTechs: ReadonlySet<string>
): boolean {
  if (dest === 'capys_world') return true;
  if (dest === 'solar_system_edge') {
    return (
      unlockedTechs.has('stellar_discovery_solar_system_edge') ||
      unlockedTechs.has('promethium_science_pack')
    );
  }
  if (dest === 'booped_planet') {
    return unlockedTechs.has('promethium_science_pack');
  }
  return unlockedTechs.has(`planet_discovery_${dest}`);
}

function isSpaceDestinationUnlocked(
  dest: CapytorioSpaceLocationId,
  engine: CapytorioFactoryEngine,
  universeHost?: CapytorioUniverseHostLike | null,
  tutorialScheduleBypass = false
): boolean {
  if (dest === 'capys_world' || engine.freeBuildMode || tutorialScheduleBypass) return true;
  if (isSpaceLocationTechUnlocked(dest, engine.unlockedTechs)) return true;
  const activeEng = universeHost?.getSurfaceEngine(universeHost.getActiveSurfaceId());
  return Boolean(activeEng && isSpaceLocationTechUnlocked(dest, activeEng.unlockedTechs));
}

function isHubCargoEmpty(hub: CapytorioMachine | null): boolean {
  if (!hub) return false;
  const buf = hub.outputBuffer;
  for (const itemId in buf) {
    if (!Object.prototype.hasOwnProperty.call(buf, itemId)) continue;
    if ((buf[itemId as CapytorioItemId] ?? 0) >= 1) return false;
  }
  return true;
}

function isHubCargoFull(hub: CapytorioMachine | null, effectiveSlots: number): boolean {
  if (!hub) return false;
  const maxSlots = Math.max(1, Math.floor(effectiveSlots));
  const buf = hub.outputBuffer;
  let usedSlots = 0;
  let hasPartialStack = false;
  for (const itemId in buf) {
    if (!Object.prototype.hasOwnProperty.call(buf, itemId)) continue;
    const qty = Math.floor(buf[itemId as CapytorioItemId] ?? 0);
    if (qty <= 0) continue;
    const stackSize = Math.max(1, getCapytorioItemStackSize(itemId as CapytorioItemId));
    usedSlots += Math.ceil(qty / stackSize);
    if (qty % stackSize !== 0) {
      hasPartialStack = true;
    }
  }
  return usedSlots > maxSlots || (usedSlots === maxSlots && !hasPartialStack);
}

export class CapytorioSpacePlatformEngine implements CapytorioSpacePlatformEngineHandle {
  private readonly platforms = new Map<string, SpacePlatformRuntime>();
  private readonly platformList: SpacePlatformRuntime[] = [];
  private nextPlatformNumber = 1;

  constructor() {
    if (hasSimLabObserver()) {
      notifySimLabWorldCreated('space', this);
    }
  }

  public isSpacePlatformSurface(surfaceId: string): boolean {
    return surfaceId.startsWith('space_platform');
  }

  public canBuildVariantOnSpacePlatform(variantItemId: string): { ok: boolean; reason?: string } {
    if (FORBIDDEN_SPACE_PLATFORM_VARIANTS.has(variantItemId)) {
      return {
        ok: false,
        reason: `${variantItemId.replace(/_/g, ' ')} cannot be built in zero-gravity vacuum on a Space platform`,
      };
    }
    return { ok: true };
  }

  public hasFoundationAt(
    surfaceId: string,
    gx: number,
    gz: number,
    width: number,
    height: number
  ): boolean {
    const rt = this.platforms.get(surfaceId);
    if (!rt) return false;
    const x0 = Math.floor(gx);
    const z0 = Math.floor(gz);
    for (let dx = 0; dx < width; dx++) {
      for (let dz = 0; dz < height; dz++) {
        if (!rt.foundationTiles.has(packTileKey(x0 + dx, z0 + dz))) {
          return false;
        }
      }
    }
    return true;
  }

  public placeFoundationTile(surfaceId: string, gx: number, gz: number): boolean {
    const rt = this.platforms.get(surfaceId);
    if (!rt) return false;
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    const key = packTileKey(ix, iz);
    if (rt.foundationTiles.has(key)) return false;

    // Require orthogonal adjacency to an existing foundation tile (unless bootstrapping an empty deck)
    if (rt.foundationTiles.size > 0) {
      const hasNeighbor =
        rt.foundationTiles.has(packTileKey(ix - 1, iz)) ||
        rt.foundationTiles.has(packTileKey(ix + 1, iz)) ||
        rt.foundationTiles.has(packTileKey(ix, iz - 1)) ||
        rt.foundationTiles.has(packTileKey(ix, iz + 1));
      if (!hasNeighbor) return false;
    }

    rt.foundationTiles.add(key);
    rebuildFoundationCoordsCache(rt);
    if (hasSimLabObserver()) {
      notifySimLabAction('space_action', this, `Place Space Platform Foundation at (${ix}, ${iz})`, ix, iz, {
        surfaceId,
      });
    }
    return true;
  }

  public createPlatformFromStarterPack(
    originPlanetId: CapytorioPlanetId,
    universeHost: CapytorioUniverseHostLike | null,
    createSurfaceEngine: CapytorioSurfaceEngineFactoryFn,
    name?: string,
    callbacks?: CapytorioStepCallbacks
  ): {
    snapshot: CapytorioSpacePlatformSnapshot;
    engine: CapytorioFactoryEngine;
  } {
    let num = this.nextPlatformNumber++;
    while (this.platforms.has(`space_platform_${num}`)) {
      num = this.nextPlatformNumber++;
    }
    const surfaceId = `space_platform_${num}`;
    const platformName = (name && name.trim()) ? name.trim() : `Space platform ${num}`;
    const solarPowerPct = resolveSpacePlatformOrbitSolarPct(originPlanetId);
    const rt = createRuntimeRecord(
      surfaceId,
      platformName,
      originPlanetId,
      solarPowerPct,
      0x51a7f00d ^ (num * 2654435761)
    );

    // Seed authentic 10x10 Space Platform foundation deck (-5..4, -5..4) around the 8x8 hub at (-4,-4)
    for (let gx = -5; gx <= 4; gx++) {
      for (let gz = -5; gz <= 4; gz++) {
        rt.foundationTiles.add(packTileKey(gx, gz));
      }
    }
    rebuildFoundationCoordsCache(rt);
    this.platforms.set(surfaceId, rt);
    this.platformList.push(rt);

    const props = createSpacePlatformSurfaceProperties(surfaceId, platformName, solarPowerPct);
    const prevPlanet = getActiveCapytorioPlanet();
    const prevMapGen = getActiveCapytorioMapGen();
    let platformEngine: CapytorioFactoryEngine;
    try {
      platformEngine = createSurfaceEngine(surfaceId, props, null);
    } finally {
      setActiveCapytorioMapGen(prevMapGen, prevPlanet);
    }
    platformEngine.surfaceId = surfaceId;
    platformEngine.surfaceProperties = props;
    platformEngine.solarOutput01 = solarPowerPct / 100;
    platformEngine.sausageDogsEnabled = false;

    if (universeHost) {
      universeHost.registerSurface(surfaceId, platformEngine, false, props);
    }

    // Bootstrap the 8x8 Space platform hub at (-4, -4) without draining player pocket
    const prevFree = platformEngine.freeBuildMode;
    platformEngine.freeBuildMode = true;
    const hubRes = platformEngine.placeMachine('space_platform_hub', -4, -4, 0, undefined, true);
    platformEngine.freeBuildMode = prevFree;

    if (hubRes.ok) {
      const hub = platformEngine.getMachineAt(-4, -4);
      rt.hubMachineId = hub?.id ?? null;
      rt.hubSlotCount = getCapytorioChestSlotCount('space_platform_hub');
    }

    // Emit build-entity (space_platform_hub) and create-space-platform trigger events on the source/active engine
    const activeEngine = universeHost?.getSurfaceEngine(universeHost.getActiveSurfaceId()) ?? platformEngine;
    activeEngine.emitTriggerEvent({ type: 'build-entity', targetId: 'space_platform_hub', count: 1 }, callbacks);
    activeEngine.emitTriggerEvent({ type: 'create-space-platform', targetId: 'space_platform_hub', count: 1 }, callbacks);
    universeHost?.syncSharedResearchFrom(activeEngine);
    callbacks?.onSpacePlatformCreated?.(surfaceId, platformName, originPlanetId);

    return {
      snapshot: this.buildSnapshot(rt),
      engine: platformEngine,
    };
  }

  public getPlatform(surfaceId: string): CapytorioSpacePlatformSnapshot | null {
    const rt = this.platforms.get(surfaceId);
    return rt ? this.buildSnapshot(rt) : null;
  }

  public listPlatforms(): CapytorioSpacePlatformSnapshot[] {
    const out: CapytorioSpacePlatformSnapshot[] = [];
    for (let i = 0; i < this.platformList.length; i++) {
      out.push(this.buildSnapshot(this.platformList[i]));
    }
    return out;
  }

  public getPlatformCount(): number {
    return this.platformList.length;
  }

  public getPlatformLogisticsViewAt(index: number): CapytorioSpacePlatformLogisticsView | null {
    return index >= 0 && index < this.platformList.length ? this.platformList[index] : null;
  }

  public fillOrbitVisuals(out: CapytorioSpacePlatformOrbitVisual[]): number {
    const count = this.platformList.length;
    for (let idx = 0; idx < count; idx++) {
      const rt = this.platformList[idx];
      let slot = out[idx];
      if (!slot) {
        slot = {
          surfaceId: rt.surfaceId,
          name: rt.name,
          locationPlanetId: rt.locationPlanetId,
          destinationPlanetId: rt.destinationPlanetId,
          inTransit: rt.inTransit,
          transitProgress01: rt.transitProgress01,
          velocityKmPerSec: rt.velocityKmPerSec,
          orbitPhaseRad: idx * 1.37,
        };
        out[idx] = slot;
      } else {
        slot.surfaceId = rt.surfaceId;
        slot.name = rt.name;
        slot.locationPlanetId = rt.locationPlanetId;
        slot.destinationPlanetId = rt.destinationPlanetId;
        slot.inTransit = rt.inTransit;
        slot.transitProgress01 = rt.transitProgress01;
        slot.velocityKmPerSec = rt.velocityKmPerSec;
        slot.orbitPhaseRad = idx * 1.37;
      }
    }
    return count;
  }

  public setPlatformDestination(
    surfaceId: string,
    destinationPlanetId: CapytorioSpaceLocationId | null,
    unlockedTechs: ReadonlySet<string>,
    freeBuildMode: boolean
  ): { ok: boolean; reason?: string } {
    const rt = this.platforms.get(surfaceId);
    if (!rt) return { ok: false, reason: 'Space platform not found' };

    if (!destinationPlanetId) {
      rt.destinationPlanetId = null;
      rt.inTransit = false;
      rt.transitProgress01 = 0;
      rt.velocityKmPerSec = 0;
      rt.thrustMn = 0;
      rt.scheduleWaitElapsedSec = 0;
      syncRenderViewRef(rt);
      return { ok: true };
    }

    if (!VALID_SPACE_LOCATION_IDS.has(destinationPlanetId)) {
      return { ok: false, reason: `Unknown space destination: ${destinationPlanetId}` };
    }

    if (destinationPlanetId === rt.locationPlanetId && !rt.inTransit) {
      return { ok: false, reason: `Already orbiting ${destinationPlanetId}` };
    }

    if (destinationPlanetId !== 'capys_world' && !freeBuildMode && !rt.tutorialScheduleBypass) {
      if (!isSpaceLocationTechUnlocked(destinationPlanetId, unlockedTechs)) {
        return {
          ok: false,
          reason:
            destinationPlanetId === 'solar_system_edge'
              ? 'Research Solar system edge discovery before plotting this route'
              : destinationPlanetId === 'booped_planet'
                ? 'Research Promethium science pack before plotting deep-space routes beyond Penguin World'
                : `Research Planet discovery ${destinationPlanetId} before plotting this route`,
        };
      }
    }

    const wasInTransit = rt.inTransit;
    rt.destinationPlanetId = destinationPlanetId;
    rt.routeDistanceKm = Math.max(
      1_000,
      getInterplanetaryRouteDistanceKm(rt.locationPlanetId, destinationPlanetId)
    );
    rt.inTransit = true;
    rt.transitProgress01 = 0;
    rt.scheduleWaitElapsedSec = 0;
    if (!wasInTransit) {
      rt.velocityKmPerSec = 0;
      rt.thrustMn = 0;
    }
    syncRenderViewRef(rt);
    return { ok: true };
  }

  public setPlatformSchedule(
    surfaceId: string,
    stops: readonly CapytorioSpaceRouteStop[],
    paused?: boolean,
    tutorialScheduleBypass?: boolean
  ): boolean {
    const rt = this.platforms.get(surfaceId);
    if (!rt) return false;
    if (!Array.isArray(stops)) return false;

    const cleanStops = sanitizeScheduleStops(stops);
    if (stops.length > 0 && cleanStops.length === 0) {
      return false;
    }

    rt.schedule = cleanStops;
    if (typeof paused === 'boolean') {
      rt.schedulePaused = paused;
    }
    if (typeof tutorialScheduleBypass === 'boolean') {
      rt.tutorialScheduleBypass = tutorialScheduleBypass;
    }
    rt.scheduleWaitElapsedSec = 0;

    if (cleanStops.length === 0) {
      rt.scheduleIndex = 0;
    } else if (rt.inTransit) {
      // Preserve active transit state; align scheduleIndex to active destination if present
      const destIdx = rt.destinationPlanetId
        ? cleanStops.findIndex((s) => s.planetId === rt.destinationPlanetId)
        : -1;
      rt.scheduleIndex =
        destIdx >= 0 ? destIdx : Math.max(0, Math.min(cleanStops.length - 1, rt.scheduleIndex));
    } else {
      const matchIdx = cleanStops.findIndex((s) => s.planetId === rt.locationPlanetId);
      rt.scheduleIndex = matchIdx >= 0 ? matchIdx : 0;
    }
    return true;
  }

  public setPlatformOrbitalRequests(
    surfaceId: string,
    requests: CapytorioOrbitalRequest[]
  ): boolean {
    const rt = this.platforms.get(surfaceId);
    if (!rt) return false;
    rt.orbitalRequests = requests
      .filter(
        (r): r is CapytorioOrbitalRequest =>
          Boolean(r) &&
          typeof r === 'object' &&
          typeof r.itemId === 'string' &&
          r.itemId.length > 0 &&
          typeof r.minCount === 'number' &&
          Number.isFinite(r.minCount) &&
          r.minCount > 0
      )
      .slice(0, 32)
      .map((r) => ({
        itemId: r.itemId,
        minCount: Math.max(1, Math.floor(r.minCount)),
        ...(typeof r.maxCount === 'number' &&
        Number.isFinite(r.maxCount) &&
        r.maxCount >= r.minCount
          ? { maxCount: Math.floor(r.maxCount) }
          : {}),
        ...(r.importFromPlanet && VALID_SPACE_PLANET_IDS.has(r.importFromPlanet)
          ? { importFromPlanet: r.importFromPlanet }
          : {}),
      }));
    return true;
  }

  public renamePlatform(surfaceId: string, name: string): boolean {
    const rt = this.platforms.get(surfaceId);
    if (!rt) return false;
    const trimmed = name.trim().slice(0, 48);
    if (!trimmed) return false;
    rt.name = trimmed;
    return true;
  }

  public stepPlatform(
    surfaceId: string,
    engine: CapytorioFactoryEngine,
    dt: number,
    universeHost?: CapytorioUniverseHostLike | null,
    callbacks?: CapytorioStepCallbacks
  ): void {
    const rt = this.platforms.get(surfaceId);
    if (!rt) return;
    const safeDt = Number.isFinite(dt) ? Math.max(0, Math.min(0.5, dt)) : 0;
    if (safeDt <= 0) return;
    if (hasSimLabObserver()) {
      notifySimLabStep('space', this, safeDt);
    }

    // 1. Sync Hub reference & compute dual-propellant thruster propulsion
    let totalThrustMn = 0;
    let hubMachine: CapytorioMachine | null = null;
    const fluidNet = engine.fluidNetwork;
    const machines = engine.getMachineListReadonly();

    for (let mi = 0; mi < machines.length; mi++) {
      const m = machines[mi];
      if (m.variantItemId === 'space_platform_hub') {
        hubMachine = m;
      } else if (m.variantItemId === 'thruster' && rt.inTransit && rt.destinationPlanetId) {
        // Read Box 0 (thruster_fuel) and Box 1 (thruster_oxidizer) without allocations
        const fuelSeg = fluidNet.getMachineBoxSegment(m.id, 0);
        const oxSeg = fluidNet.getMachineBoxSegment(m.id, 1);
        if (
          fuelSeg &&
          oxSeg &&
          fuelSeg.fluidId === 'thruster_fuel' &&
          oxSeg.fluidId === 'thruster_oxidizer' &&
          fuelSeg.amount > 0.05 &&
          oxSeg.amount > 0.05
        ) {
          const fuelFill01 = Math.max(0, Math.min(1, fuelSeg.amount / Math.max(1, fuelSeg.capacity)));
          const oxFill01 = Math.max(0, Math.min(1, oxSeg.amount / Math.max(1, oxSeg.capacity)));
          const minFill01 = Math.min(fuelFill01, oxFill01);
          // Factorio 2.0 thruster curve: high thrust & better efficiency at moderate fill, up to 102 MN/thruster
          const desiredConsume = (12 + 48 * minFill01) * safeDt;
          const actualConsume = Math.min(desiredConsume, fuelSeg.amount, oxSeg.amount);
          if (actualConsume > 0.0001) {
            fluidNet.pullFluidFromSegment(fuelSeg.segmentId, 'thruster_fuel', actualConsume);
            fluidNet.pullFluidFromSegment(oxSeg.segmentId, 'thruster_oxidizer', actualConsume);
            const flowRatePerSec = actualConsume / safeDt;
            const thrustPerThrusterMn = Math.min(102, 22 + flowRatePerSec * 1.35);
            totalThrustMn += thrustPerThrusterMn;
          }
        }
      }
    }

    rt.hubMachineId = hubMachine ? hubMachine.id : null;
    rt.hubSlotCount = hubMachine
      ? (engine.orbitalLogistics?.resolveCargoClusterForMachine(engine, hubMachine)?.totalSlots ??
        getCapytorioChestSlotCount('space_platform_hub'))
      : getCapytorioChestSlotCount('space_platform_hub');
    rt.thrustMn = totalThrustMn;

    // 2. Interplanetary route integration & solar % interpolation
    if (rt.inTransit && rt.destinationPlanetId) {
      const massTons = Math.max(100, rt.foundationTiles.size * 10);
      if (totalThrustMn > 0.01) {
        const targetVel = Math.min(450, (totalThrustMn * 320) / Math.sqrt(massTons));
        const accel = Math.min(1, safeDt * 1.8);
        rt.velocityKmPerSec += (targetVel - rt.velocityKmPerSec) * accel;
      } else {
        // Gentle space drag decay when propellant runs dry
        rt.velocityKmPerSec = Math.max(0, rt.velocityKmPerSec - 25 * safeDt);
      }

      if (rt.velocityKmPerSec > 0.01 && rt.routeDistanceKm > 0) {
        rt.transitProgress01 = Math.min(
          1,
          rt.transitProgress01 + (rt.velocityKmPerSec * safeDt) / rt.routeDistanceKm
        );
        if (rt.destinationPlanetId === 'booped_planet') {
          const distKm = Math.round(rt.transitProgress01 * rt.routeDistanceKm);
          if (distKm > rt.maxShatteredDistanceKm) {
            rt.maxShatteredDistanceKm = distKm;
            engine.getPenguinWorldKernel()?.recordPromethiumProgress(distKm, 0);
          }
        }
      }

      const originSolar = resolveSpacePlatformOrbitSolarPct(rt.locationPlanetId);
      const destSolar = resolveSpacePlatformOrbitSolarPct(rt.destinationPlanetId);
      rt.solarPowerPct = originSolar + (destSolar - originSolar) * rt.transitProgress01;

      if (rt.transitProgress01 >= 1) {
        const arrived = rt.destinationPlanetId;
        rt.locationPlanetId = arrived;
        rt.destinationPlanetId = null;
        rt.inTransit = false;
        rt.transitProgress01 = 0;
        rt.velocityKmPerSec = 0;
        rt.thrustMn = 0;
        rt.solarPowerPct = destSolar;
        rt.scheduleWaitElapsedSec = 0;
        if (VALID_SPACE_PLANET_IDS.has(arrived)) {
          universeHost?.markPlanetVisited(arrived as CapytorioPlanetId);
        }
        if (arrived === 'solar_system_edge' || arrived === 'booped_planet') {
          const firstVictory = !rt.solarSystemEdgeReached;
          rt.solarSystemEdgeReached = true;
          engine.getPenguinWorldKernel()?.markSolarSystemEdgeReached();
          if (arrived === 'booped_planet') {
            rt.maxShatteredDistanceKm = Math.max(rt.maxShatteredDistanceKm, BOOPED_PLANET_ROUTE_KM);
            engine.getPenguinWorldKernel()?.recordPromethiumProgress(rt.maxShatteredDistanceKm, 0);
          }
          if (firstVictory) {
            callbacks?.onSpaceAgeVictoryReached?.(surfaceId, arrived);
          }
        }
        callbacks?.onSpacePlatformArrived?.(surfaceId, arrived);
      }
    } else {
      rt.velocityKmPerSec = 0;
      rt.solarPowerPct = resolveSpacePlatformOrbitSolarPct(rt.locationPlanetId);

      // Multi-stop schedule auto-advance (strictly gated by >= 2 stops & !paused so single-hop routes stay parked)
      if (rt.schedule.length >= 2 && !rt.schedulePaused) {
        if (rt.scheduleIndex < 0 || rt.scheduleIndex >= rt.schedule.length) {
          rt.scheduleIndex = 0;
        }
        const curStop = rt.schedule[rt.scheduleIndex];
        if (curStop) {
          if (curStop.planetId !== rt.locationPlanetId) {
            if (
              isSpaceDestinationUnlocked(
                curStop.planetId,
                engine,
                universeHost,
                rt.tutorialScheduleBypass
              )
            ) {
              rt.destinationPlanetId = curStop.planetId;
              rt.routeDistanceKm = Math.max(
                1_000,
                getInterplanetaryRouteDistanceKm(rt.locationPlanetId, curStop.planetId)
              );
              rt.inTransit = true;
              rt.transitProgress01 = 0;
              rt.velocityKmPerSec = 0;
              rt.thrustMn = 0;
              rt.scheduleWaitElapsedSec = 0;
            }
          } else {
            const cond = curStop.waitCondition ?? 'time_elapsed';
            let readyToDepart = false;
            if (cond === 'cargo_full') {
              const effectiveHubSlots =
                hubMachine &&
                typeof hubMachine.chestSlotLimit === 'number' &&
                Number.isFinite(hubMachine.chestSlotLimit)
                  ? Math.max(1, Math.min(rt.hubSlotCount, Math.round(hubMachine.chestSlotLimit)))
                  : Math.max(1, rt.hubSlotCount);
              readyToDepart = isHubCargoFull(hubMachine, effectiveHubSlots);
            } else if (cond === 'cargo_empty') {
              readyToDepart = isHubCargoEmpty(hubMachine);
            } else {
              const requiredWaitSec =
                typeof curStop.waitSec === 'number' && Number.isFinite(curStop.waitSec)
                  ? Math.max(0, Math.min(MAX_SCHEDULE_WAIT_SEC, curStop.waitSec))
                  : DEFAULT_SCHEDULE_WAIT_SEC;
              rt.scheduleWaitElapsedSec = Math.min(
                MAX_SCHEDULE_WAIT_SEC,
                rt.scheduleWaitElapsedSec + safeDt
              );
              readyToDepart = rt.scheduleWaitElapsedSec >= requiredWaitSec;
            }

            if (readyToDepart) {
              const nextIdx = (rt.scheduleIndex + 1) % rt.schedule.length;
              const nextStop = rt.schedule[nextIdx];
              if (nextStop) {
                if (nextStop.planetId === rt.locationPlanetId) {
                  // Duplicate consecutive stop: advance index once per tick with zero transit or spurious arrivals
                  rt.scheduleIndex = nextIdx;
                  rt.scheduleWaitElapsedSec = 0;
                } else if (
                  isSpaceDestinationUnlocked(
                    nextStop.planetId,
                    engine,
                    universeHost,
                    rt.tutorialScheduleBypass
                  )
                ) {
                  rt.scheduleIndex = nextIdx;
                  rt.destinationPlanetId = nextStop.planetId;
                  rt.routeDistanceKm = Math.max(
                    1_000,
                    getInterplanetaryRouteDistanceKm(rt.locationPlanetId, nextStop.planetId)
                  );
                  rt.inTransit = true;
                  rt.transitProgress01 = 0;
                  rt.velocityKmPerSec = 0;
                  rt.thrustMn = 0;
                  rt.scheduleWaitElapsedSec = 0;
                }
              }
            }
          }
        }
      }
    }

    // Push continuous orbital solar output to engine (1%..1000%, zero per-frame alloc)
    const clampedSolar = Number.isFinite(rt.solarPowerPct)
      ? Math.max(1, Math.min(1000, rt.solarPowerPct))
      : 300;
    engine.solarOutput01 = clampedSolar / 100;
    if (universeHost) {
      universeHost.setSurfaceSolarPowerPct(surfaceId, clampedSolar);
    } else {
      const curProps = engine.surfaceProperties;
      if (curProps.surfaceId !== surfaceId || Object.isFrozen(curProps)) {
        engine.surfaceProperties = createSpacePlatformSurfaceProperties(
          surfaceId,
          rt.name,
          clampedSolar
        );
      } else if (
        Math.abs(curProps.solarPowerInSpacePct - clampedSolar) > 1e-4 ||
        Math.abs(curProps.solarPowerOnSurfacePct - clampedSolar) > 1e-4
      ) {
        const mutableProps = curProps as {
          solarPowerInSpacePct: number;
          solarPowerOnSurfacePct: number;
        };
        mutableProps.solarPowerInSpacePct = clampedSolar;
        mutableProps.solarPowerOnSurfacePct = clampedSolar;
      }
    }

    // 3. Deterministic zero-alloc SoA asteroid chunk & hazard spawning + drift
    const spawnRatePerSec = rt.inTransit
      ? 1.4 + Math.min(4.0, rt.velocityKmPerSec / 60)
      : 0.55;
    rt.spawnAccumSec += safeDt * spawnRatePerSec;
    while (rt.spawnAccumSec >= 1.0) {
      rt.spawnAccumSec -= 1.0;
      this.spawnAsteroidChunk(rt);
    }

    let activeCount = 0;
    for (let i = 0; i < MAX_ASTEROID_CHUNKS; i++) {
      if (rt.chunkActive[i] === 0) continue;
      rt.chunkX[i] += rt.chunkVx[i] * safeDt;
      rt.chunkZ[i] += rt.chunkVz[i] * safeDt;
      if (
        rt.chunkX[i] < -48 ||
        rt.chunkX[i] > 48 ||
        rt.chunkZ[i] < -48 ||
        rt.chunkZ[i] > 48
      ) {
        rt.chunkActive[i] = 0;
        continue;
      }

      // Reversible non-destructive asteroid impact wear (floored at 25% speed until repaired; never deletes buildings!)
      if (rt.chunkTier[i] >= 1) {
        const gx = Math.floor(rt.chunkX[i]);
        const gz = Math.floor(rt.chunkZ[i]);
        const hitMachine = engine.getMachineAt(gx, gz);
        if (hitMachine) {
          const wear = rt.chunkTier[i] === 3 ? 0.3 : rt.chunkTier[i] === 2 ? 0.2 : 0.12;
          const prev = hitMachine.integrity01 ?? 1.0;
          hitMachine.integrity01 = Math.max(0.25, prev - wear);
          // Asteroid deflects/shatters into a collectable chunk on impact
          rt.chunkTier[i] = 0;
          rt.chunkHp[i] = 0;
        }
      }
      activeCount++;
    }

    // 4. Space Platform turret asteroid shattering (Gun -> Medium, Rocket -> Big, Railgun -> Huge/Promethium)
    rt.turretFireAccumSec += safeDt;
    if (rt.turretFireAccumSec >= 0.4) {
      rt.turretFireAccumSec = 0;
      for (let mi = 0; mi < machines.length; mi++) {
        const m = machines[mi];
        const v = m.variantItemId;
        const maxTier =
          v === 'railgun_turret' ? 3 : v === 'rocket_turret' ? 2 : v === 'gun_turret' ? 1 : 0;
        if (maxTier === 0) continue;
        if (v === 'railgun_turret' && engine.getMachinePowerSatisfaction(m) < 0.25 && !engine.freeBuildMode) {
          continue;
        }
        const ammoKey: CapytorioItemId =
          v === 'railgun_turret'
            ? 'railgun_ammo'
            : v === 'rocket_turret'
              ? (m.inputBuffer.explosive_rocket ?? 0) > 0
                ? 'explosive_rocket'
                : 'rocket'
              : (m.inputBuffer.uranium_rounds_magazine ?? 0) > 0
                ? 'uranium_rounds_magazine'
                : (m.inputBuffer.piercing_rounds_magazine ?? 0) > 0
                  ? 'piercing_rounds_magazine'
                  : 'firearm_magazine';
        const ammo = m.inputBuffer[ammoKey] ?? 0;
        if (ammo < 1 && !engine.freeBuildMode) continue;

        const rangeTiles = v === 'railgun_turret' ? 40 : v === 'rocket_turret' ? 36 : 18;
        const rangeSq = rangeTiles * rangeTiles;
        const damage = v === 'railgun_turret' ? 1200 : v === 'rocket_turret' ? 320 : 80;

        // Prioritize the highest threat tier within this turret's maxTier (e.g. Railgun -> Huge first,
        // Rocket -> Big first), tie-breaking by closest distance so scarce heavy ammo isn't wasted.
        let bestIdx = -1;
        let bestTier = 0;
        let bestDistSq = Number.POSITIVE_INFINITY;
        for (let i = 0; i < MAX_ASTEROID_CHUNKS; i++) {
          const tier = rt.chunkTier[i];
          if (rt.chunkActive[i] === 0 || tier === 0 || tier > maxTier) continue;
          const dx = rt.chunkX[i] - m.gx;
          const dz = rt.chunkZ[i] - m.gz;
          const distSq = dx * dx + dz * dz;
          if (distSq > rangeSq) continue;
          if (tier > bestTier || (tier === bestTier && distSq < bestDistSq)) {
            bestIdx = i;
            bestTier = tier;
            bestDistSq = distSq;
          }
        }
        if (bestIdx >= 0) {
          if (!engine.freeBuildMode) {
            const rem = ammo - 1;
            if (rem <= 0) delete m.inputBuffer[ammoKey];
            else m.inputBuffer[ammoKey] = rem;
          }
          rt.chunkHp[bestIdx] -= damage;
          if (rt.chunkHp[bestIdx] <= 0) {
            // Shatter asteroid into collectable Chunk (tier 0) + spawn bonus chunk for Big/Huge!
            const origTier = rt.chunkTier[bestIdx];
            const origKind = rt.chunkKind[bestIdx];
            rt.chunkTier[bestIdx] = 0;
            rt.chunkHp[bestIdx] = 0;
            if (origTier >= 2) {
              if (
                this.spawnShatteredChunkAt(
                  rt,
                  origKind,
                  rt.chunkX[bestIdx] + 1.2,
                  rt.chunkZ[bestIdx] - 0.8
                )
              ) {
                activeCount = Math.min(MAX_ASTEROID_CHUNKS, activeCount + 1);
              }
            }
          }
        }
      }
    }

    // 5. Powered Asteroid collectors (3x3, 60 kW, 39 slots) harvest tier-0 chunks within 10-tile radius
    const collectRadiusSq = 10 * 10;
    const collectorSlots = getCapytorioChestSlotCount('asteroid_collector');
    for (let mi = 0; mi < machines.length; mi++) {
      const m = machines[mi];
      if (m.variantItemId !== 'asteroid_collector') continue;
      const sat = engine.getMachinePowerSatisfaction(m);
      if (sat <= 0.05) continue;
      const cx = m.gx + 1.0;
      const cz = m.gz + 1.0;
      const collectorFilters = m.inserterFilters;
      const hasCollectorFilters = Boolean(collectorFilters && collectorFilters.length > 0);
      const isBlacklist = m.inserterFilterMode === 'blacklist';
      for (let i = 0; i < MAX_ASTEROID_CHUNKS; i++) {
        if (rt.chunkActive[i] === 0 || rt.chunkTier[i] !== 0) continue;
        const dx = rt.chunkX[i] - cx;
        const dz = rt.chunkZ[i] - cz;
        if (dx * dx + dz * dz > collectRadiusSq) continue;
        const chunkItem = ASTEROID_KIND_ITEMS[rt.chunkKind[i]] ?? 'metallic_asteroid_chunk';
        if (hasCollectorFilters && collectorFilters) {
          let matchedFilter = false;
          for (let fi = 0; fi < collectorFilters.length; fi++) {
            if (collectorFilters[fi] === chunkItem) {
              matchedFilter = true;
              break;
            }
          }
          if (isBlacklist ? matchedFilter : !matchedFilter) continue;
        }
        if (!canChestAcceptItem(m.outputBuffer, chunkItem, 1, null, collectorSlots)) continue;
        m.outputBuffer[chunkItem] = (m.outputBuffer[chunkItem] ?? 0) + 1;
        if (chunkItem === 'promethium_asteroid_chunk') {
          rt.promethiumChunksHarvested++;
          engine.getPenguinWorldKernel()?.recordPromethiumProgress(rt.maxShatteredDistanceKm, 1);
        }
        rt.chunkActive[i] = 0;
        activeCount = Math.max(0, activeCount - 1);
        break; // 1 chunk grabbed per collector tick
      }
    }

    rt.activeChunkCount = activeCount;
    syncRenderViewRef(rt);
  }

  /** Test & gameplay helper: spawns a specific asteroid tier (0=Chunk, 1=Medium, 2=Big, 3=Huge) and kind (0..3, 3=Promethium). */
  public spawnTestAsteroid(
    surfaceId: string,
    kind: 0 | 1 | 2 | 3,
    tier: 0 | 1 | 2 | 3,
    x: number,
    z: number,
    vx = 0,
    vz = 2.5
  ): number {
    const rt = this.platforms.get(surfaceId);
    if (!rt) return -1;
    let slot = -1;
    for (let i = 0; i < MAX_ASTEROID_CHUNKS; i++) {
      if (rt.chunkActive[i] === 0) {
        slot = i;
        rt.activeChunkCount++;
        break;
      }
    }
    if (slot < 0) slot = 0;
    rt.chunkActive[slot] = 1;
    rt.chunkKind[slot] = kind;
    rt.chunkTier[slot] = tier;
    rt.chunkHp[slot] = tier === 3 ? 1000 : tier === 2 ? 300 : tier === 1 ? 60 : 0;
    rt.chunkX[slot] = x;
    rt.chunkZ[slot] = z;
    rt.chunkVx[slot] = vx;
    rt.chunkVz[slot] = vz;
    syncRenderViewRef(rt);
    return slot;
  }

  private spawnShatteredChunkAt(rt: SpacePlatformRuntime, kind: number, x: number, z: number): boolean {
    for (let i = 0; i < MAX_ASTEROID_CHUNKS; i++) {
      if (rt.chunkActive[i] === 0) {
        rt.chunkActive[i] = 1;
        rt.chunkKind[i] = kind;
        rt.chunkTier[i] = 0;
        rt.chunkHp[i] = 0;
        rt.chunkX[i] = x;
        rt.chunkZ[i] = z;
        rt.chunkVx[i] = 0;
        rt.chunkVz[i] = 1.2;
        return true;
      }
    }
    return false;
  }

  private spawnAsteroidChunk(rt: SpacePlatformRuntime): void {
    let slot = -1;
    for (let i = 0; i < MAX_ASTEROID_CHUNKS; i++) {
      if (rt.chunkActive[i] === 0) {
        slot = i;
        break;
      }
    }
    if (slot < 0) return;

    const isShatteredRoute =
      rt.locationPlanetId === 'booped_planet' || rt.destinationPlanetId === 'booped_planet';
    const isEdgeRoute =
      rt.locationPlanetId === 'solar_system_edge' || rt.destinationPlanetId === 'solar_system_edge';
    const isAquiloRoute =
      rt.locationPlanetId === 'penguin_world' || rt.destinationPlanetId === 'penguin_world';

    const rKind = nextPlatformRng(rt);
    const kind = isShatteredRoute
      ? rKind < 0.42
        ? 3 // Promethium asteroid (42%)
        : rKind < 0.62
          ? 0 // Metallic asteroid (20%)
          : rKind < 0.82
            ? 1 // Carbonic asteroid (20%)
            : 2 // Oxide asteroid (18%)
      : rKind < 0.36
        ? 0
        : rKind < 0.68
          ? 1
          : 2;

    const rTier = nextPlatformRng(rt);
    const tier: 0 | 1 | 2 | 3 = isShatteredRoute
      ? rTier < 0.45
        ? 3
        : rTier < 0.8
          ? 2
          : 0
      : isEdgeRoute
        ? rTier < 0.35
          ? 3
          : rTier < 0.7
            ? 2
            : 1
        : isAquiloRoute && rt.inTransit
          ? rTier < 0.4
            ? 2
            : rTier < 0.75
              ? 1
              : 0
          : rt.inTransit && rTier < 0.28
            ? 1
            : 0;

    rt.chunkActive[slot] = 1;
    rt.chunkKind[slot] = kind;
    rt.chunkTier[slot] = tier;
    rt.chunkHp[slot] = tier === 3 ? 1000 : tier === 2 ? 300 : tier === 1 ? 60 : 0;

    if (rt.inTransit) {
      // Stream from bow (-Z) toward stern (+Z)
      rt.chunkX[slot] = (nextPlatformRng(rt) - 0.5) * 44;
      rt.chunkZ[slot] = -26 - nextPlatformRng(rt) * 10;
      rt.chunkVx[slot] = (nextPlatformRng(rt) - 0.5) * 1.2;
      rt.chunkVz[slot] = 3.5 + Math.min(8.5, rt.velocityKmPerSec * 0.04);
    } else {
      // Gentle orbital drift across platform perimeter
      const edge = Math.floor(nextPlatformRng(rt) * 4);
      const along = (nextPlatformRng(rt) - 0.5) * 32;
      const drift = 1.2 + nextPlatformRng(rt) * 1.6;
      if (edge === 0) {
        rt.chunkX[slot] = along;
        rt.chunkZ[slot] = -22;
        rt.chunkVx[slot] = (nextPlatformRng(rt) - 0.5) * 0.8;
        rt.chunkVz[slot] = drift;
      } else if (edge === 1) {
        rt.chunkX[slot] = 22;
        rt.chunkZ[slot] = along;
        rt.chunkVx[slot] = -drift;
        rt.chunkVz[slot] = (nextPlatformRng(rt) - 0.5) * 0.8;
      } else if (edge === 2) {
        rt.chunkX[slot] = along;
        rt.chunkZ[slot] = 22;
        rt.chunkVx[slot] = (nextPlatformRng(rt) - 0.5) * 0.8;
        rt.chunkVz[slot] = -drift;
      } else {
        rt.chunkX[slot] = -22;
        rt.chunkZ[slot] = along;
        rt.chunkVx[slot] = drift;
        rt.chunkVz[slot] = (nextPlatformRng(rt) - 0.5) * 0.8;
      }
    }
    rt.activeChunkCount++;
  }

  public getRenderView(surfaceId: string): CapytorioAsteroidChunkRenderView | null {
    const rt = this.platforms.get(surfaceId);
    return rt ? rt.renderView : null;
  }

  public serialize(): CapytorioSpacePlatformSerialized[] {
    const out: CapytorioSpacePlatformSerialized[] = [];
    for (const rt of this.platforms.values()) {
      const foundationTiles: Array<[number, number]> = [];
      for (const key of rt.foundationTiles) {
        foundationTiles.push([unpackTileX(key), unpackTileZ(key)]);
      }
      out.push({
        surfaceId: rt.surfaceId,
        name: rt.name,
        locationPlanetId: rt.locationPlanetId,
        destinationPlanetId: rt.destinationPlanetId,
        inTransit: rt.inTransit,
        transitProgress01: Number(rt.transitProgress01.toFixed(5)),
        routeDistanceKm: rt.routeDistanceKm,
        velocityKmPerSec: Number(rt.velocityKmPerSec.toFixed(2)),
        solarPowerPct: Math.round(rt.solarPowerPct),
        foundationTiles,
        ...(rt.solarSystemEdgeReached ? { solarSystemEdgeReached: true } : {}),
        ...(rt.maxShatteredDistanceKm > 0
          ? { maxShatteredDistanceKm: rt.maxShatteredDistanceKm }
          : {}),
        ...(rt.promethiumChunksHarvested > 0
          ? { promethiumChunksHarvested: rt.promethiumChunksHarvested }
          : {}),
        ...(rt.orbitalRequests.length > 0
          ? { orbitalRequests: rt.orbitalRequests.map((r) => ({ ...r })) }
          : {}),
        ...(rt.schedule.length > 0
          ? {
              schedule: rt.schedule.map((s) => ({ ...s })),
              scheduleIndex: rt.scheduleIndex,
              schedulePaused: rt.schedulePaused,
              ...(rt.scheduleWaitElapsedSec > 0
                ? { scheduleWaitElapsedSec: Number(rt.scheduleWaitElapsedSec.toFixed(3)) }
                : {}),
            }
          : {}),
        ...(rt.tutorialScheduleBypass ? { tutorialScheduleBypass: true } : {}),
        rngState: rt.rngState >>> 0,
      });
    }
    return out;
  }

  public hydrate(data: CapytorioSpacePlatformSerialized[] | null | undefined): void {
    this.platforms.clear();
    this.platformList.length = 0;
    this.nextPlatformNumber = 1;
    if (!Array.isArray(data) || data.length === 0) return;

    for (let i = 0; i < data.length; i++) {
      const raw = data[i];
      if (!raw || typeof raw.surfaceId !== 'string' || !raw.surfaceId.startsWith('space_platform')) {
        continue;
      }
      const loc: CapytorioSpaceLocationId = VALID_SPACE_LOCATION_IDS.has(raw.locationPlanetId)
        ? raw.locationPlanetId
        : 'capys_world';
      const dest: CapytorioSpaceLocationId | null =
        raw.destinationPlanetId && VALID_SPACE_LOCATION_IDS.has(raw.destinationPlanetId)
          ? raw.destinationPlanetId
          : null;
      const solarPct =
        typeof raw.solarPowerPct === 'number' && Number.isFinite(raw.solarPowerPct)
          ? Math.max(1, Math.min(1000, raw.solarPowerPct))
          : resolveSpacePlatformOrbitSolarPct(loc);
      const name =
        typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : `Space platform ${i + 1}`;
      const savedRng =
        typeof raw.rngState === 'number' && Number.isFinite(raw.rngState) && (raw.rngState >>> 0) !== 0
          ? raw.rngState >>> 0
          : (0x51a7f00d ^ ((i + 1) * 2654435761)) >>> 0;
      const rt = createRuntimeRecord(
        raw.surfaceId,
        name,
        loc,
        solarPct,
        savedRng
      );
      rt.destinationPlanetId = dest;
      rt.inTransit = Boolean(raw.inTransit && dest);
      rt.transitProgress01 =
        typeof raw.transitProgress01 === 'number' && Number.isFinite(raw.transitProgress01)
          ? Math.max(0, Math.min(1, raw.transitProgress01))
          : 0;
      rt.routeDistanceKm =
        typeof raw.routeDistanceKm === 'number' && Number.isFinite(raw.routeDistanceKm) && raw.routeDistanceKm > 0
          ? raw.routeDistanceKm
          : dest
            ? getInterplanetaryRouteDistanceKm(loc, dest)
            : 0;
      rt.velocityKmPerSec =
        typeof raw.velocityKmPerSec === 'number' && Number.isFinite(raw.velocityKmPerSec)
          ? Math.max(0, Math.min(450, raw.velocityKmPerSec))
          : 0;
      rt.solarSystemEdgeReached = Boolean(raw.solarSystemEdgeReached);
      rt.maxShatteredDistanceKm =
        typeof raw.maxShatteredDistanceKm === 'number' && Number.isFinite(raw.maxShatteredDistanceKm)
          ? Math.max(0, Math.round(raw.maxShatteredDistanceKm))
          : 0;
      rt.promethiumChunksHarvested =
        typeof raw.promethiumChunksHarvested === 'number' && Number.isFinite(raw.promethiumChunksHarvested)
          ? Math.max(0, Math.floor(raw.promethiumChunksHarvested))
          : 0;
      rt.tutorialScheduleBypass = Boolean(raw.tutorialScheduleBypass);

      if (Array.isArray(raw.foundationTiles) && raw.foundationTiles.length > 0) {
        for (let t = 0; t < raw.foundationTiles.length; t++) {
          const pair = raw.foundationTiles[t];
          if (Array.isArray(pair) && pair.length >= 2) {
            const gx = Math.floor(Number(pair[0]));
            const gz = Math.floor(Number(pair[1]));
            if (Number.isFinite(gx) && Number.isFinite(gz)) {
              rt.foundationTiles.add(packTileKey(gx, gz));
            }
          }
        }
      }
      if (rt.foundationTiles.size === 0) {
        // Fallback 10x10 deck if corrupted or empty tile list
        for (let gx = -5; gx <= 4; gx++) {
          for (let gz = -5; gz <= 4; gz++) {
            rt.foundationTiles.add(packTileKey(gx, gz));
          }
        }
      }
      rebuildFoundationCoordsCache(rt);

      // CRITICAL: register runtime record BEFORE calling setPlatformOrbitalRequests()
      const prevExisting = this.platforms.get(raw.surfaceId);
      this.platforms.set(raw.surfaceId, rt);
      if (prevExisting) {
        const idx = this.platformList.indexOf(prevExisting);
        if (idx >= 0) this.platformList[idx] = rt;
        else this.platformList.push(rt);
      } else {
        this.platformList.push(rt);
      }

      if (Array.isArray(raw.orbitalRequests)) {
        this.setPlatformOrbitalRequests(raw.surfaceId, raw.orbitalRequests);
      }
      if (Array.isArray(raw.schedule)) {
        rt.schedule = sanitizeScheduleStops(raw.schedule);
        const rawIdx =
          typeof raw.scheduleIndex === 'number' && Number.isFinite(raw.scheduleIndex)
            ? Math.floor(raw.scheduleIndex)
            : 0;
        rt.scheduleIndex =
          rt.schedule.length > 0 ? Math.max(0, Math.min(rt.schedule.length - 1, rawIdx)) : 0;
        rt.schedulePaused = Boolean(raw.schedulePaused);
        rt.scheduleWaitElapsedSec =
          typeof raw.scheduleWaitElapsedSec === 'number' && Number.isFinite(raw.scheduleWaitElapsedSec)
            ? Math.max(0, Math.min(MAX_SCHEDULE_WAIT_SEC, raw.scheduleWaitElapsedSec))
            : 0;
      }

      const match = /^space_platform_(\d+)$/.exec(raw.surfaceId);
      if (match) {
        const parsed = Number.parseInt(match[1], 10);
        if (Number.isFinite(parsed) && parsed >= this.nextPlatformNumber) {
          this.nextPlatformNumber = parsed + 1;
        }
      }
    }
  }

  public reset(): void {
    this.platforms.clear();
    this.platformList.length = 0;
    this.nextPlatformNumber = 1;
  }

  private buildSnapshot(rt: SpacePlatformRuntime): CapytorioSpacePlatformSnapshot {
    return {
      surfaceId: rt.surfaceId,
      name: rt.name,
      locationPlanetId: rt.locationPlanetId,
      destinationPlanetId: rt.destinationPlanetId,
      inTransit: rt.inTransit,
      transitProgress01: rt.transitProgress01,
      routeDistanceKm: rt.routeDistanceKm,
      velocityKmPerSec: rt.velocityKmPerSec,
      thrustMn: rt.thrustMn,
      foundationCount: rt.foundationTiles.size,
      solarPowerPct: rt.solarPowerPct,
      hubMachineId: rt.hubMachineId,
      hubSlotCount: rt.hubSlotCount,
      orbitalRequests: rt.orbitalRequests.map((r) => ({ ...r })),
      schedule: rt.schedule.map((s) => ({ ...s })),
      scheduleIndex: rt.scheduleIndex,
      schedulePaused: rt.schedulePaused,
      scheduleWaitElapsedSec: rt.scheduleWaitElapsedSec,
      ...(rt.tutorialScheduleBypass ? { tutorialScheduleBypass: true } : {}),
      activeAsteroidCount: rt.activeChunkCount,
      ...(rt.solarSystemEdgeReached ? { solarSystemEdgeReached: true } : {}),
      ...(rt.maxShatteredDistanceKm > 0
        ? { maxShatteredDistanceKm: rt.maxShatteredDistanceKm }
        : {}),
      ...(rt.promethiumChunksHarvested > 0
        ? { promethiumChunksHarvested: rt.promethiumChunksHarvested }
        : {}),
    };
  }
}
