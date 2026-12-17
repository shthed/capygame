import type {
  CapytorioRequiredTiersManifest,
  CapytorioSaveEnvelope,
  CapytorioSaveEnvelopeMeta,
  CapytorioSurfaceSnapshot,
  CapytorioUniverseMetadata,
} from './core/CapytorioSaveEnvelope';
import type { CapytorioSpacePlatformSerialized } from './space/CapytorioSpaceContracts';
import {
  getCapytorioPlanetDisplayName,
  type CapytorioPlanetId,
} from '../engine/OrbitalFlightPhysics';

export { getCapytorioPlanetDisplayName };

export const CAPYTORIO_SAVE_ENVELOPE_FORMAT_CONST = 'capytorio-save-envelope' as const;
export const CAPYTORIO_SAVE_ENVELOPE_VERSION_CONST = 2 as const;

export const CAPYTORIO_WORLD_ORIGIN_X_CONST = 1200;
export const CAPYTORIO_WORLD_ORIGIN_Z_CONST = 0;
export const CAPYTORIO_TILE_SIZE_CONST = 2.5;

const VALID_PLANET_IDS_GUARD = new Set<string>([
  'capys_world',
  'lava_world',
  'swamp_world',
  'zappy_world',
  'penguin_world',
]);
const ALIEN_PLANET_IDS_GUARD = new Set<CapytorioPlanetId>([
  'lava_world',
  'zappy_world',
  'swamp_world',
  'penguin_world',
]);
const CANONICAL_PLANET_ORDER: readonly string[] = [
  'capys_world',
  'lava_world',
  'zappy_world',
  'swamp_world',
  'penguin_world',
];

export interface CapytorioSavedSurfaceDescriptor {
  surfaceId: string;
  displayName: string;
  machineCount: number;
  isSpacePlatform: boolean;
}

export function formatCapytorioSurfaceDisplayName(
  surfaceId: string,
  spacePlatforms?: ReadonlyArray<Pick<CapytorioSpacePlatformSerialized, 'surfaceId' | 'name'>>
): string {
  switch (surfaceId) {
    case 'capys_world':
      return 'Capys World';
    case 'lava_world':
      return 'Lava World';
    case 'swamp_world':
      return 'Swamp World';
    case 'zappy_world':
      return 'Zappy World';
    case 'penguin_world':
      return 'Penguin World';
    default:
      if (surfaceId.startsWith('space_platform')) {
        const matched = spacePlatforms?.find((p) => p && p.surfaceId === surfaceId);
        if (matched && typeof matched.name === 'string' && matched.name.trim().length > 0) {
          return matched.name.trim();
        }
        const suffix = surfaceId.replace(/^space_platform_?/, '');
        return suffix ? `Space Platform #${suffix}` : 'Space Platform';
      }
      return surfaceId;
  }
}

export function capytorioGridToWorldXLite(gx: number): number {
  return CAPYTORIO_WORLD_ORIGIN_X_CONST + gx * CAPYTORIO_TILE_SIZE_CONST;
}

export function capytorioGridToWorldZLite(gz: number): number {
  return CAPYTORIO_WORLD_ORIGIN_Z_CONST + gz * CAPYTORIO_TILE_SIZE_CONST;
}

export function worldToCapytorioGridXLite(wx: number): number {
  return Math.round((wx - CAPYTORIO_WORLD_ORIGIN_X_CONST) / CAPYTORIO_TILE_SIZE_CONST);
}

export function worldToCapytorioGridZLite(wz: number): number {
  return Math.round((wz - CAPYTORIO_WORLD_ORIGIN_Z_CONST) / CAPYTORIO_TILE_SIZE_CONST);
}

/**
 * Lightweight zero-dependency, zero-clone structural guard for Capytorio saved state during cold boot.
 * Accepts greenfield `CapytorioSaveEnvelope v1` with Capy-native planet IDs and cleanly discards
 * stale or retired payloads while preserving outer `capy_game_save_v3` profile progress.
 * Full machine/recipe/tech validation runs lazily when Capytorio hydrates on mode entry.
 */
export function sanitizeCapytorioStateShallow(
  raw: unknown
): CapytorioSaveEnvelope | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const candidate = raw as Partial<CapytorioSaveEnvelope>;
  if (
    candidate.format !== CAPYTORIO_SAVE_ENVELOPE_FORMAT_CONST ||
    candidate.schemaVersion !== CAPYTORIO_SAVE_ENVELOPE_VERSION_CONST
  ) {
    return undefined;
  }
  const uni = candidate.universe;
  if (
    !uni ||
    typeof uni !== 'object' ||
    typeof uni.activeSurfaceId !== 'string' ||
    uni.activeSurfaceId.trim().length === 0 ||
    typeof uni.physicalSurfaceId !== 'string' ||
    !VALID_PLANET_IDS_GUARD.has(uni.physicalSurfaceId)
  ) {
    return undefined;
  }
  if (
    !uni.activeSurfaceId.startsWith('space_platform') &&
    !VALID_PLANET_IDS_GUARD.has(uni.activeSurfaceId)
  ) {
    return undefined;
  }
  const player = candidate.player;
  if (
    !player ||
    typeof player !== 'object' ||
    !player.pocketItems ||
    typeof player.pocketItems !== 'object' ||
    Array.isArray(player.pocketItems) ||
    !Array.isArray(player.unlockedTechs)
  ) {
    return undefined;
  }
  const surfaces = candidate.surfaces;
  if (!surfaces || typeof surfaces !== 'object' || Array.isArray(surfaces)) {
    return undefined;
  }
  const surfaceKeys = Object.keys(surfaces);
  if (surfaceKeys.length === 0) return undefined;
  let validSurfaceCount = 0;
  for (let i = 0; i < surfaceKeys.length; i++) {
    const sid = surfaceKeys[i];
    if (!sid.startsWith('space_platform') && !VALID_PLANET_IDS_GUARD.has(sid)) {
      return undefined;
    }
    const snap = (surfaces as Record<string, unknown>)[sid] as Partial<CapytorioSurfaceSnapshot> | null;
    if (!snap || typeof snap !== 'object' || Array.isArray(snap)) return undefined;
    if (!Array.isArray(snap.machines)) return undefined;
    if (!sid.startsWith('space_platform') && (!snap.mapGen || typeof snap.mapGen !== 'object')) {
      return undefined;
    }
    validSurfaceCount++;
  }
  if (validSurfaceCount === 0) return undefined;
  if (candidate.spacePlatforms !== undefined && !Array.isArray(candidate.spacePlatforms)) {
    return undefined;
  }
  return candidate as CapytorioSaveEnvelope;
}

/**
 * Counts total machines across all surfaces in a `CapytorioSaveEnvelope v1`, preferring
 * the precomputed `meta.totalMachineCount` manifest when valid.
 */
export function countCapytorioEnvelopeMachines(
  envelope: CapytorioSaveEnvelope | null | undefined
): number {
  if (!envelope || typeof envelope !== 'object') return 0;
  const metaCount = envelope.meta?.totalMachineCount;
  if (typeof metaCount === 'number' && Number.isFinite(metaCount) && metaCount >= 0) {
    return Math.round(metaCount);
  }
  const surfaces = envelope.surfaces;
  if (!surfaces || typeof surfaces !== 'object') return 0;
  let total = 0;
  for (const snap of Object.values(surfaces)) {
    if (snap && Array.isArray(snap.machines)) {
      total += snap.machines.length;
    }
  }
  return total;
}

/**
 * Reads the lazy Capytorio runtime tiers required to hydrate `envelope` in O(1) from
 * `envelope.meta.requiredTiers` (with a safe fallback scan if a synthetic envelope omitted `meta`).
 */
export function extractCapytorioRequiredTiers(
  envelope: CapytorioSaveEnvelope | null | undefined,
  pendingPlanet?: CapytorioPlanetId | null
): CapytorioRequiredTiersManifest {
  const planets = new Set<CapytorioPlanetId>();
  if (pendingPlanet && ALIEN_PLANET_IDS_GUARD.has(pendingPlanet)) {
    planets.add(pendingPlanet);
  }
  if (!envelope) {
    return { rails: false, space: false, planets: Array.from(planets) };
  }
  const metaTiers = envelope.meta?.requiredTiers;
  if (
    metaTiers &&
    typeof metaTiers.rails === 'boolean' &&
    typeof metaTiers.space === 'boolean' &&
    Array.isArray(metaTiers.planets)
  ) {
    for (let i = 0; i < metaTiers.planets.length; i++) {
      const pid = metaTiers.planets[i];
      if (ALIEN_PLANET_IDS_GUARD.has(pid)) planets.add(pid);
    }
    return {
      rails: metaTiers.rails,
      space: metaTiers.space,
      planets: Array.from(planets),
    };
  }
  let rails = false;
  let space = Boolean(
    (envelope.spacePlatforms?.length ?? 0) > 0 ||
      envelope.universe?.activeSurfaceId?.startsWith('space_platform') ||
      envelope.universe?.viewedSurfaceId?.startsWith('space_platform')
  );
  const maybeAdd = (id?: string | null) => {
    if (id && ALIEN_PLANET_IDS_GUARD.has(id as CapytorioPlanetId)) {
      planets.add(id as CapytorioPlanetId);
    }
  };
  maybeAdd(envelope.universe?.activeSurfaceId);
  maybeAdd(envelope.universe?.physicalSurfaceId);
  maybeAdd(envelope.universe?.viewedSurfaceId);
  for (const [sid, snap] of Object.entries(envelope.surfaces ?? {})) {
    maybeAdd(sid);
    if (sid.startsWith('space_platform')) space = true;
    if (!snap) continue;
    if (
      !rails &&
      ((snap.rails &&
        ((snap.rails.segments?.length ?? 0) > 0 ||
          (snap.rails.ramps?.length ?? 0) > 0 ||
          (snap.rails.supports?.length ?? 0) > 0 ||
          (snap.rails.trains?.length ?? 0) > 0 ||
          (snap.rails.trainStops?.length ?? 0) > 0 ||
          (snap.rails.signals?.length ?? 0) > 0 ||
          (snap.rails.ghostRails?.length ?? 0) > 0)) ||
        (snap.vehicles && (snap.vehicles.vehicles?.length ?? 0) > 0))
    ) {
      rails = true;
    }
    if (!space && Array.isArray(snap.machines)) {
      for (let i = 0; i < snap.machines.length; i++) {
        if (snap.machines[i]?.variantItemId === 'rocket_silo') {
          space = true;
          break;
        }
      }
    }
    if (snap.planetExtensions) {
      if (snap.planetExtensions.lavaWorld) planets.add('lava_world');
      if (snap.planetExtensions.zappyWorld) planets.add('zappy_world');
      if (snap.planetExtensions.swampWorld) planets.add('swamp_world');
      if (snap.planetExtensions.penguinWorld) planets.add('penguin_world');
    }
  }
  return { rails, space, planets: Array.from(planets) };
}

function isPlainEmptyObjectGuard(v: unknown): boolean {
  return Boolean(v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v as object).length === 0);
}

/**
 * Zero-dependency `meta` manifest builder matching `buildCapytorioSaveEnvelopeMeta`
 * without importing engine or Three.js modules.
 */
export function buildCapytorioSaveEnvelopeMetaLite(
  surfaces: Record<string, CapytorioSurfaceSnapshot>,
  spacePlatforms: ReadonlyArray<CapytorioSpacePlatformSerialized> | undefined,
  universe: CapytorioUniverseMetadata,
  savedAtMs: number = Date.now()
): CapytorioSaveEnvelopeMeta {
  const surfaceIds = Object.keys(surfaces);
  let totalMachineCount = 0;
  let rails = false;
  let space = Boolean(
    (spacePlatforms && spacePlatforms.length > 0) ||
      universe.activeSurfaceId.startsWith('space_platform') ||
      universe.viewedSurfaceId?.startsWith('space_platform')
  );
  const planetsSet = new Set<CapytorioPlanetId>();
  const maybeAddAlienPlanet = (id?: string | null) => {
    if (id && ALIEN_PLANET_IDS_GUARD.has(id as CapytorioPlanetId)) {
      planetsSet.add(id as CapytorioPlanetId);
    }
  };
  maybeAddAlienPlanet(universe.activeSurfaceId);
  maybeAddAlienPlanet(universe.physicalSurfaceId);
  maybeAddAlienPlanet(universe.viewedSurfaceId);

  for (let i = 0; i < surfaceIds.length; i++) {
    const sid = surfaceIds[i];
    const snap = surfaces[sid];
    if (!snap) continue;
    maybeAddAlienPlanet(sid);
    if (sid.startsWith('space_platform')) space = true;
    const machines = snap.machines;
    if (Array.isArray(machines)) {
      totalMachineCount += machines.length;
      if (!space) {
        for (let j = 0; j < machines.length; j++) {
          if (machines[j]?.variantItemId === 'rocket_silo') {
            space = true;
            break;
          }
        }
      }
    }
    if (
      !rails &&
      ((snap.rails &&
        ((snap.rails.segments?.length ?? 0) > 0 ||
          (snap.rails.ramps?.length ?? 0) > 0 ||
          (snap.rails.supports?.length ?? 0) > 0 ||
          (snap.rails.trains?.length ?? 0) > 0 ||
          (snap.rails.trainStops?.length ?? 0) > 0 ||
          (snap.rails.signals?.length ?? 0) > 0 ||
          (snap.rails.ghostRails?.length ?? 0) > 0)) ||
        (snap.vehicles && (snap.vehicles.vehicles?.length ?? 0) > 0))
    ) {
      rails = true;
    }
    const ext = snap.planetExtensions;
    if (ext) {
      if (ext.lavaWorld) planetsSet.add('lava_world');
      if (ext.zappyWorld) planetsSet.add('zappy_world');
      if (ext.swampWorld) planetsSet.add('swamp_world');
      if (ext.penguinWorld) planetsSet.add('penguin_world');
    }
  }

  return {
    savedAtMs: Number.isFinite(savedAtMs) && savedAtMs > 0 ? Math.round(savedAtMs) : Date.now(),
    totalMachineCount,
    surfaceIds,
    requiredTiers: {
      rails,
      space,
      planets: Array.from(planetsSet),
    },
  };
}

/**
 * Strips redundant verbose default fields from a single `CapytorioSurfaceSnapshot`
 * without altering gameplay values or breaking Envelope v2 hydration.
 */
export function compactCapytorioSurfaceSnapshot(
  surface: Record<string, unknown>
): { compacted: Record<string, unknown>; changed: boolean } {
  let changed = false;
  const out: Record<string, unknown> = { ...surface };

  if (Array.isArray(surface.machines)) {
    const wires = Array.isArray(surface.circuitWires) ? surface.circuitWires : [];
    const referencedIds = new Set<number>();
    for (let i = 0; i < wires.length; i++) {
      const w = wires[i] as Record<string, unknown> | null;
      if (!w) continue;
      if (typeof w.machineIdA === 'number') referencedIds.add(w.machineIdA);
      if (typeof w.machineIdB === 'number') referencedIds.add(w.machineIdB);
      if (typeof w.fromMachineId === 'number') referencedIds.add(w.fromMachineId);
      if (typeof w.toMachineId === 'number') referencedIds.add(w.toMachineId);
    }
    const spoilage =
      surface.spoilageState && typeof surface.spoilageState === 'object'
        ? (surface.spoilageState as {
            slotStacks?: Array<[string, ...number[]]>;
            buckets?: Array<[string, number]>;
          })
        : null;
    if (spoilage) {
      const addSpoilageRef = (key: unknown) => {
        if (typeof key !== 'string') return;
        const prefixLen =
          key.startsWith('c:') || key.startsWith('m:') ? 2 : key.startsWith('silo:') ? 5 : 0;
        if (prefixLen === 0) return;
        const c2 = key.indexOf(':', prefixLen);
        if (c2 > prefixLen) {
          const mid = Number(key.slice(prefixLen, c2));
          if (Number.isFinite(mid)) referencedIds.add(mid);
        }
      };
      if (Array.isArray(spoilage.slotStacks)) {
        for (let i = 0; i < spoilage.slotStacks.length; i++) {
          addSpoilageRef(spoilage.slotStacks[i]?.[0]);
        }
      }
      if (Array.isArray(spoilage.buckets)) {
        for (let i = 0; i < spoilage.buckets.length; i++) {
          addSpoilageRef(spoilage.buckets[i]?.[0]);
        }
      }
    }

    let anyMachineChanged = false;
    const nextMachines = surface.machines.map((rawM) => {
      if (!rawM || typeof rawM !== 'object' || Array.isArray(rawM)) return rawM;
      const m = { ...(rawM as Record<string, unknown>) };
      let mChanged = false;
      if ('id' in m && typeof m.id === 'number' && !referencedIds.has(m.id)) {
        delete m.id;
        mChanged = true;
      }
      if ('inputBuffer' in m && isPlainEmptyObjectGuard(m.inputBuffer)) {
        delete m.inputBuffer;
        mChanged = true;
      }
      if ('outputBuffer' in m && isPlainEmptyObjectGuard(m.outputBuffer)) {
        delete m.outputBuffer;
        mChanged = true;
      }
      if ('beltItems' in m && Array.isArray(m.beltItems)) {
        if (m.beltItems.length === 0) {
          delete m.beltItems;
          mChanged = true;
        } else {
          let beltChanged = false;
          const nextBelt = m.beltItems.map((bi) => {
            if (bi && typeof bi === 'object' && (bi as Record<string, unknown>).lane === 0) {
              const copy = { ...(bi as Record<string, unknown>) };
              delete copy.lane;
              beltChanged = true;
              return copy;
            }
            return bi;
          });
          if (beltChanged) {
            m.beltItems = nextBelt;
            mChanged = true;
          }
        }
      }
      if (m.splitterInputPriority === 'none') {
        delete m.splitterInputPriority;
        mChanged = true;
      }
      if (m.splitterOutputPriority === 'none') {
        delete m.splitterOutputPriority;
        mChanged = true;
      }
      if (m.splitterFilterItem === null) {
        delete m.splitterFilterItem;
        mChanged = true;
      }
      if (m.inserterFilterMode === 'whitelist') {
        delete m.inserterFilterMode;
        mChanged = true;
      }
      if (Array.isArray(m.inserterFilters) && m.inserterFilters.length === 0) {
        delete m.inserterFilters;
        mChanged = true;
      }
      if (m.inserterStackLimit === null) {
        delete m.inserterStackLimit;
        mChanged = true;
      }
      if (m.chestSlotLimit === null) {
        delete m.chestSlotLimit;
        mChanged = true;
      }
      if (mChanged) anyMachineChanged = true;
      return mChanged ? m : rawM;
    });
    if (anyMachineChanged) {
      out.machines = nextMachines;
      changed = true;
    }
  }

  if (Array.isArray(out.harvestedTrees) && out.harvestedTrees.length === 0) {
    delete out.harvestedTrees;
    changed = true;
  }
  if (isPlainEmptyObjectGuard(out.landingPadStorage)) {
    delete out.landingPadStorage;
    changed = true;
  }

  return { compacted: changed ? out : surface, changed };
}

/**
 * Compacts verbose default fields inside a parsed `CapytorioSaveEnvelope v2`
 * (each surface snapshot under `surfaces` plus optional player defaults) cleanly.
 */
export function compactCapytorioSaveEnvelope(
  envelope: Record<string, unknown>
): { compacted: Record<string, unknown>; changed: boolean } {
  if (
    envelope.format !== CAPYTORIO_SAVE_ENVELOPE_FORMAT_CONST ||
    envelope.schemaVersion !== CAPYTORIO_SAVE_ENVELOPE_VERSION_CONST ||
    !envelope.surfaces ||
    typeof envelope.surfaces !== 'object' ||
    Array.isArray(envelope.surfaces)
  ) {
    return { compacted: envelope, changed: false };
  }

  let changed = false;
  const out: Record<string, unknown> = { ...envelope };

  const nextSurfaces: Record<string, unknown> = {};
  let surfacesChanged = false;
  for (const [sid, rawSurface] of Object.entries(envelope.surfaces as Record<string, unknown>)) {
    if (rawSurface && typeof rawSurface === 'object' && !Array.isArray(rawSurface)) {
      const res = compactCapytorioSurfaceSnapshot(rawSurface as Record<string, unknown>);
      nextSurfaces[sid] = res.compacted;
      if (res.changed) surfacesChanged = true;
    } else {
      nextSurfaces[sid] = rawSurface;
    }
  }
  if (surfacesChanged) {
    out.surfaces = nextSurfaces;
    changed = true;
  }

  if (envelope.player && typeof envelope.player === 'object' && !Array.isArray(envelope.player)) {
    const player = { ...(envelope.player as Record<string, unknown>) };
    let playerChanged = false;
    if (Array.isArray(player.completedMilestones) && player.completedMilestones.length === 0) {
      delete player.completedMilestones;
      playerChanged = true;
    }
    if (player.altModeEnabled === true) {
      delete player.altModeEnabled;
      playerChanged = true;
    }
    if (Array.isArray(player.blueprintLibrary) && player.blueprintLibrary.length === 0) {
      delete player.blueprintLibrary;
      playerChanged = true;
    }
    if (Array.isArray(player.recentTools) && player.recentTools.length === 0) {
      delete player.recentTools;
      playerChanged = true;
    }
    if (playerChanged) {
      out.player = player;
      changed = true;
    }
  }

  return { compacted: changed ? out : envelope, changed };
}

/**
 * Returns sorted descriptors for every surface (planet or space platform) saved in an envelope.
 */
export function listCapytorioEnvelopeSurfaces(
  envelope: CapytorioSaveEnvelope | null | undefined
): CapytorioSavedSurfaceDescriptor[] {
  if (!envelope || typeof envelope !== 'object' || !envelope.surfaces) return [];
  const descriptors: CapytorioSavedSurfaceDescriptor[] = [];
  for (const [surfaceId, snap] of Object.entries(envelope.surfaces)) {
    if (!snap || typeof snap !== 'object') continue;
    const isSpacePlatform = surfaceId.startsWith('space_platform');
    descriptors.push({
      surfaceId,
      displayName: formatCapytorioSurfaceDisplayName(surfaceId, envelope.spacePlatforms),
      machineCount: Array.isArray(snap.machines) ? snap.machines.length : 0,
      isSpacePlatform,
    });
  }
  descriptors.sort((a, b) => {
    if (a.isSpacePlatform !== b.isSpacePlatform) return a.isSpacePlatform ? 1 : -1;
    const ai = CANONICAL_PLANET_ORDER.indexOf(a.surfaceId);
    const bi = CANONICAL_PLANET_ORDER.indexOf(b.surfaceId);
    if (ai !== -1 || bi !== -1) {
      if (ai === -1) return 1;
      if (bi === -1) return -1;
      return ai - bi;
    }
    return a.surfaceId.localeCompare(b.surfaceId);
  });
  return descriptors;
}

/**
 * Extracts a standalone, compacted single-surface `CapytorioSaveEnvelope v2` containing
 * ONLY `surfaceId` (plus its matching `spacePlatforms` deck if orbital) and shared `player` state.
 */
export function extractSingleSurfaceEnvelope(
  envelope: CapytorioSaveEnvelope,
  surfaceId: string
): CapytorioSaveEnvelope | null {
  const rawSnap = envelope.surfaces?.[surfaceId];
  if (!rawSnap || typeof rawSnap !== 'object') return null;

  const isPlanet = VALID_PLANET_IDS_GUARD.has(surfaceId);
  const physicalSurfaceId: CapytorioPlanetId = isPlanet
    ? (surfaceId as CapytorioPlanetId)
    : VALID_PLANET_IDS_GUARD.has(envelope.universe.physicalSurfaceId)
      ? envelope.universe.physicalSurfaceId
      : 'capys_world';

  const universe: CapytorioUniverseMetadata = {
    activeSurfaceId: surfaceId,
    physicalSurfaceId,
    visitedPlanets: [physicalSurfaceId],
  };

  const matchedPlatforms = surfaceId.startsWith('space_platform')
    ? envelope.spacePlatforms?.filter((p) => p && p.surfaceId === surfaceId)
    : undefined;
  const spacePlatforms =
    matchedPlatforms && matchedPlatforms.length > 0 ? matchedPlatforms : undefined;

  const surfaces: Record<string, CapytorioSurfaceSnapshot> = {
    [surfaceId]: { ...rawSnap, surfaceId },
  };

  const draft: CapytorioSaveEnvelope = {
    format: CAPYTORIO_SAVE_ENVELOPE_FORMAT_CONST,
    schemaVersion: CAPYTORIO_SAVE_ENVELOPE_VERSION_CONST,
    meta: buildCapytorioSaveEnvelopeMetaLite(surfaces, spacePlatforms, universe),
    universe,
    player: envelope.player,
    surfaces,
    ...(spacePlatforms ? { spacePlatforms } : {}),
  };

  return compactCapytorioSaveEnvelope(draft as unknown as Record<string, unknown>)
    .compacted as unknown as CapytorioSaveEnvelope;
}

/**
 * Safely merges a single planet or space platform from `incomingEnvelope` into `baseEnvelope`,
 * replacing only `targetSurfaceId` while keeping other surfaces, universe pointers, and (by default)
 * shared player state intact. If `baseEnvelope` is absent, returns a standalone single-surface envelope.
 */
export function mergeSingleSurfaceIntoEnvelope(
  baseEnvelope: CapytorioSaveEnvelope | null | undefined,
  incomingEnvelope: CapytorioSaveEnvelope,
  targetSurfaceId: string,
  options?: { includeSharedPlayerState?: boolean }
): CapytorioSaveEnvelope {
  const incomingSnap = incomingEnvelope.surfaces?.[targetSurfaceId];
  if (!incomingSnap || typeof incomingSnap !== 'object') {
    throw new Error(`Incoming factory export does not contain surface "${targetSurfaceId}".`);
  }

  if (!baseEnvelope || !baseEnvelope.surfaces || Object.keys(baseEnvelope.surfaces).length === 0) {
    const standalone = extractSingleSurfaceEnvelope(incomingEnvelope, targetSurfaceId);
    if (!standalone) {
      throw new Error(`Could not extract standalone surface "${targetSurfaceId}".`);
    }
    return standalone;
  }

  const nextSurfaces: Record<string, CapytorioSurfaceSnapshot> = {
    ...baseEnvelope.surfaces,
    [targetSurfaceId]: { ...incomingSnap, surfaceId: targetSurfaceId },
  };

  const visitedSet = new Set<CapytorioPlanetId>(['capys_world']);
  if (Array.isArray(baseEnvelope.universe.visitedPlanets)) {
    for (let i = 0; i < baseEnvelope.universe.visitedPlanets.length; i++) {
      const pid = baseEnvelope.universe.visitedPlanets[i];
      if (VALID_PLANET_IDS_GUARD.has(pid)) visitedSet.add(pid);
    }
  }
  if (VALID_PLANET_IDS_GUARD.has(targetSurfaceId)) {
    visitedSet.add(targetSurfaceId as CapytorioPlanetId);
  }

  const nextUniverse: CapytorioUniverseMetadata = {
    ...baseEnvelope.universe,
    visitedPlanets: Array.from(visitedSet),
  };

  let nextSpacePlatforms = baseEnvelope.spacePlatforms
    ? [...baseEnvelope.spacePlatforms]
    : undefined;
  if (targetSurfaceId.startsWith('space_platform')) {
    const incomingPlatform = incomingEnvelope.spacePlatforms?.find(
      (p) => p && p.surfaceId === targetSurfaceId
    );
    if (incomingPlatform) {
      const list = nextSpacePlatforms ? [...nextSpacePlatforms] : [];
      const existingIdx = list.findIndex((p) => p && p.surfaceId === targetSurfaceId);
      if (existingIdx >= 0) {
        list[existingIdx] = incomingPlatform;
      } else {
        list.push(incomingPlatform);
      }
      nextSpacePlatforms = list;
    }
  }

  const nextPlayer = options?.includeSharedPlayerState
    ? incomingEnvelope.player
    : baseEnvelope.player;

  return {
    format: CAPYTORIO_SAVE_ENVELOPE_FORMAT_CONST,
    schemaVersion: CAPYTORIO_SAVE_ENVELOPE_VERSION_CONST,
    meta: buildCapytorioSaveEnvelopeMetaLite(nextSurfaces, nextSpacePlatforms, nextUniverse),
    universe: nextUniverse,
    player: nextPlayer,
    surfaces: nextSurfaces,
    ...(nextSpacePlatforms && nextSpacePlatforms.length > 0
      ? { spacePlatforms: nextSpacePlatforms }
      : {}),
  };
}

export type CapytorioClipboardPointerAction =
  | 'none'
  | 'clipboard_move'
  | 'position_blueprint'
  | 'paste_tap_or_move'
  | 'stamp_blueprint'
  | 'select_box'
  | 'select_lasso';

export interface CapytorioClipboardPointerInput {
  clipState: 'off' | 'select_copy' | 'select_cut' | 'select_deconstruct' | 'paste';
  selectionShape: 'box' | 'lasso';
  button: number;
  clipboardMoveMode: boolean;
  isSpaceHeld: boolean;
  hitInsideBlueprintGhost: boolean;
  pointerType?: string;
  hasLockedPasteAnchor?: boolean;
}

/**
 * Pure interaction router for Capytorio Copy/Cut/Deconstruct/Paste pointer gestures.
 * Allows moving across the factory while carrying a blueprint or copy/cut/deconstruct tool via:
 * - Explicit Move mode toggle in the clipboard bar
 * - Right-click drag or Middle-click drag
 * - Space + Left-drag (hand tool)
 * - Desktop mouse left-click/drag in Paste mode immediately builds the blueprint and smart-tiles
 *   copies when dragged (Factorio style), while mobile touch keeps ghost positioning + Place confirm.
 */
export function resolveCapytorioClipboardPointerAction(
  input: CapytorioClipboardPointerInput
): CapytorioClipboardPointerAction {
  if (input.clipState === 'off') return 'none';

  // Right-drag, Middle-drag, explicit Move mode, or Space-hold always allow moving without cancelling clipboard
  if (
    input.clipboardMoveMode ||
    input.button === 1 ||
    input.button === 2 ||
    (input.isSpaceHeld && input.button === 0)
  ) {
    return 'clipboard_move';
  }

  if (input.clipState === 'paste' && input.button === 0) {
    // Desktop mouse is accurate: left-click builds immediately and dragging smart-tiles copies.
    if (input.pointerType === 'mouse') {
      return 'stamp_blueprint';
    }
    // Mobile touch keeps ghost positioning & adjustment before tapping Place.
    return input.hitInsideBlueprintGhost ? 'position_blueprint' : 'paste_tap_or_move';
  }

  if (
    (input.clipState === 'select_copy' ||
      input.clipState === 'select_cut' ||
      input.clipState === 'select_deconstruct') &&
    input.button === 0
  ) {
    return input.selectionShape === 'lasso' ? 'select_lasso' : 'select_box';
  }

  return 'none';
}

export type CapytorioCanvasPointerMode =
  | 'cancel_rail_preview'
  | 'demolish'
  | 'smart_belt'
  | 'linear_build_drag'
  | 'tile_paint_drag'
  | 'reorient_belt'
  | 'joystick_move'
  | 'mouselook_orbit';

export interface CapytorioCanvasPointerInput {
  pointerType: 'mouse' | 'touch' | 'pen';
  button: number;
  cameraMode: 'oblique' | 'chase';
  selectedTool: string;
  isSmartDragTool: boolean;
  isLinearBuildTool?: boolean;
  isSurfaceTileTool?: boolean;
  touchBuildDragEnabled?: boolean;
  canStartBeltReorient: boolean;
  hasActiveRailPreview: boolean;
  hasDemolishableAtCursor: boolean;
  isUfoAirFlightActive: boolean;
  isDrivingVehicleOrTrain: boolean;
  mouselookEnabled: boolean;
}

/**
 * Pure canvas pointer router for non-clipboard Capytorio gestures across desktop mouse and touch:
 * - Middle-drag (button 1) ALWAYS moves via the floating virtual joystick regardless of active tool or camera.
 * - While flying the UFO or driving a vehicle/train, primary drag moves/drives/flies smoothly like touch.
 * - In Oblique view, desktop left-drag with smart-drag tools (belts, pipes, poles, rails) runs `smart_belt`;
 *   desktop left-drag (or touch when `touchBuildDragEnabled`) with placeable buildings runs axis-locked
 *   footprint-spaced `linear_build_drag`, and with surface tiles (`Landfill`/`Concrete`) runs continuous
 *   `tile_paint_drag`. Empty-hand (`mine`/`inspect`) or touch without Build-Drag walks via floating joystick.
 * - Right-click/drag on a building (or with Demolish tool) demolishes; right-drag on empty ground walks
 *   (and a quick right-click on empty ground clears an active build tool back to Hand/Inspect).
 * - In 3D Chase view, left-drag/middle-drag walks like touch and right-drag orbits the 3D camera.
 */
export function resolveCapytorioCanvasPointerMode(
  input: CapytorioCanvasPointerInput
): CapytorioCanvasPointerMode {
  if (input.button === 1) {
    return 'joystick_move';
  }

  if (input.isUfoAirFlightActive) {
    if (
      input.cameraMode === 'chase' &&
      input.pointerType === 'mouse' &&
      input.button === 2 &&
      input.mouselookEnabled
    ) {
      return 'mouselook_orbit';
    }
    return 'joystick_move';
  }

  if (input.isDrivingVehicleOrTrain) {
    if (
      input.cameraMode === 'chase' &&
      input.pointerType === 'mouse' &&
      input.button === 2 &&
      input.mouselookEnabled
    ) {
      return 'mouselook_orbit';
    }
    if (input.cameraMode === 'oblique' && input.pointerType === 'mouse' && input.button === 2) {
      if (input.hasActiveRailPreview) return 'cancel_rail_preview';
      return input.selectedTool === 'demolish' || input.hasDemolishableAtCursor
        ? 'demolish'
        : 'joystick_move';
    }
    return 'joystick_move';
  }

  if (input.cameraMode === 'chase') {
    if (input.pointerType === 'mouse' && input.button === 2 && input.mouselookEnabled) {
      return 'mouselook_orbit';
    }
    return 'joystick_move';
  }

  // Oblique (default Factorio overhead view)
  if (input.pointerType === 'mouse' && input.button === 2) {
    if (input.hasActiveRailPreview) {
      return 'cancel_rail_preview';
    }
    if (input.selectedTool === 'demolish' || input.hasDemolishableAtCursor) {
      return 'demolish';
    }
    return 'joystick_move';
  }

  if (input.button === 0) {
    if (input.selectedTool === 'none') {
      return 'joystick_move';
    }
    if (input.selectedTool === 'demolish') {
      return 'demolish';
    }
    if (input.isSmartDragTool) {
      return 'smart_belt';
    }
    const canDragBuild = input.pointerType === 'mouse' || Boolean(input.touchBuildDragEnabled);
    if (canDragBuild && input.isSurfaceTileTool) {
      return 'tile_paint_drag';
    }
    if (canDragBuild && input.isLinearBuildTool) {
      return 'linear_build_drag';
    }
    if (
      (input.selectedTool === 'mine' || input.selectedTool === 'inspect') &&
      input.canStartBeltReorient
    ) {
      return 'reorient_belt';
    }
    return 'joystick_move';
  }

  return 'joystick_move';
}

export interface CanvasMouseDragMouselookInput {
  pointerType: 'mouse' | 'touch' | 'pen';
  button: number;
  mouselookEnabled: boolean;
  isCapytorioPlaying: boolean;
  capytorioCameraMode: 'oblique' | 'chase';
}

/**
 * Determines whether dragging on the canvas should orbit the camera via `applyMouseLookDelta`
 * vs driving the floating virtual joystick (`moveInput.x / moveInput.z`).
 * Inside Capytorio Oblique mode, mouselook orbit is disabled so mouse dragging always moves smoothly.
 * Inside Capytorio 3D Chase mode, only right-drag orbits while left-drag and middle-drag move.
 * Outside Capytorio (Forest Games, Cosmic/Infinite Zoom), existing mouse-drag mouselook is unchanged.
 */
export function shouldUseCanvasMouseDragMouselook(
  input: CanvasMouseDragMouselookInput
): boolean {
  if (input.pointerType !== 'mouse' || !input.mouselookEnabled) {
    return false;
  }
  if (!input.isCapytorioPlaying) {
    return true;
  }
  if (input.capytorioCameraMode === 'oblique') {
    return false;
  }
  return input.button === 2;
}

export const CAPYPEDIA_ABOUT_ENTRY_ID = 'about' as const;
export const CAPYPEDIA_PR_PREVIEW_ENTRY_ID = 'pr_preview' as const;
export const CAPYPEDIA_SIMLAB_ENTRY_ID = 'simlab' as const;
export const CAPYPEDIA_TUTORIALS_ENTRY_ID = 'tutorials' as const;
export const CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID = 'capytorio_tutorials' as const;
export const CAPYPEDIA_PERFORMANCE_ENTRY_ID = 'capytorio_performance' as const;
export const CAPYPEDIA_BELT_PLANNER_ENTRY_ID = 'capytorio_belt_planner' as const;

export interface ContextualHelpTileLike {
  machine?: { type: string; variantItemId?: string } | null;
  spilledItems?: ReadonlyArray<{ item: string }>;
  tree?: unknown | null;
  resource?: { id: string } | null;
  isBeacon?: boolean;
  liquidKind?: string;
}

export interface ContextualHelpPediaInput<
  TTile extends ContextualHelpTileLike = ContextualHelpTileLike,
> {
  drawerTab: string;
  activeDrawerPediaEntryId: string | null;
  inspectedMachine: { type: string; variantItemId?: string } | null;
  inspectedTile: TTile | null;
  fallbackEntryId?: string | null;
  fallbackContextInfo: TTile | null;
}

export function resolveTilePediaEntryId(tile: ContextualHelpTileLike): string {
  if (tile.machine) {
    return tile.machine.variantItemId ?? tile.machine.type;
  }
  if (tile.spilledItems && tile.spilledItems.length > 0) {
    return tile.spilledItems[0].item;
  }
  if (tile.tree) {
    return 'world:tree';
  }
  if (tile.resource) {
    return tile.resource.id;
  }
  if (tile.isBeacon) {
    return 'world:beacon';
  }
  if (tile.liquidKind === 'lava') return 'lava';
  if (tile.liquidKind === 'heavy_oil') return 'heavy_oil';
  if (tile.liquidKind === 'ammonia') return 'ammoniacal_solution';
  if (tile.liquidKind === 'water' || tile.liquidKind === 'marsh') return 'water';
  return 'world:terrain';
}

export function resolveContextualHelpPediaTarget<TTile extends ContextualHelpTileLike>(
  input: ContextualHelpPediaInput<TTile>
): { entryId: string; contextInfo: TTile | null; isContextual: boolean } {
  const trimmedDrawerId =
    typeof input.activeDrawerPediaEntryId === 'string'
      ? input.activeDrawerPediaEntryId.trim()
      : '';
  if (
    (input.drawerTab === 'inventory' || input.drawerTab === 'craft') &&
    trimmedDrawerId.length > 0
  ) {
    return {
      entryId: trimmedDrawerId,
      contextInfo: null,
      isContextual: true,
    };
  }

  if (input.drawerTab === 'inspect') {
    if (input.inspectedMachine) {
      return {
        entryId: input.inspectedMachine.variantItemId ?? input.inspectedMachine.type,
        contextInfo: input.inspectedTile,
        isContextual: true,
      };
    }
    if (input.inspectedTile) {
      return {
        entryId: resolveTilePediaEntryId(input.inspectedTile),
        contextInfo: input.inspectedTile,
        isContextual: true,
      };
    }
  }

  if (input.drawerTab === 'none') {
    if (input.inspectedMachine) {
      return {
        entryId: input.inspectedMachine.variantItemId ?? input.inspectedMachine.type,
        contextInfo: input.inspectedTile,
        isContextual: true,
      };
    }
    if (input.inspectedTile?.machine) {
      return {
        entryId: input.inspectedTile.machine.variantItemId ?? input.inspectedTile.machine.type,
        contextInfo: input.inspectedTile,
        isContextual: true,
      };
    }
  }

  const fallbackId =
    typeof input.fallbackEntryId === 'string' && input.fallbackEntryId.trim().length > 0
      ? input.fallbackEntryId.trim()
      : CAPYPEDIA_ABOUT_ENTRY_ID;

  const isGuideFallback =
    fallbackId === CAPYPEDIA_ABOUT_ENTRY_ID ||
    fallbackId === CAPYPEDIA_PR_PREVIEW_ENTRY_ID ||
    fallbackId === CAPYPEDIA_SIMLAB_ENTRY_ID ||
    fallbackId === CAPYPEDIA_TUTORIALS_ENTRY_ID ||
    fallbackId === CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID;

  return {
    entryId: fallbackId,
    contextInfo: isGuideFallback ? null : input.fallbackContextInfo,
    isContextual: false,
  };
}

export interface CapytorioGridPoint2D {
  gx: number;
  gz: number;
}

export interface CapytorioViewportPoint2D {
  x: number;
  y: number;
}

export interface CapytorioViewportRectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Builds the 4 world-plane ground corners for an axis-aligned Capytorio drag selection box.
 * Preserves the exact world starting anchor `(startFGx, startFGz)` so camera/WASD movement
 * never drags the starting corner along with the screen.
 */
export function buildCapytorioSelectionBoxGridCorners(
  startFGx: number,
  startFGz: number,
  endFGx: number,
  endFGz: number,
  minSpanTiles: number = 0.06
): [CapytorioGridPoint2D, CapytorioGridPoint2D, CapytorioGridPoint2D, CapytorioGridPoint2D] {
  let x0 = startFGx;
  let x1 = endFGx;
  let z0 = startFGz;
  let z1 = endFGz;
  if (Math.abs(x1 - x0) < minSpanTiles) {
    const half = minSpanTiles * 0.5;
    x0 -= half;
    x1 += half;
  }
  if (Math.abs(z1 - z0) < minSpanTiles) {
    const half = minSpanTiles * 0.5;
    z0 -= half;
    z1 += half;
  }
  return [
    { gx: x0, gz: z0 },
    { gx: x1, gz: z0 },
    { gx: x1, gz: z1 },
    { gx: x0, gz: z1 },
  ];
}

let _clipInBuf = new Float32Array(256 * 4);
let _clipOutBuf = new Float32Array(512 * 4);
const _boxCornerFlatScratch = new Float32Array(8);

function ensureClipScratchCapacity(vertexCount: number): void {
  const neededIn = vertexCount * 4;
  if (_clipInBuf.length < neededIn) {
    _clipInBuf = new Float32Array(Math.max(neededIn, _clipInBuf.length * 2));
  }
  const neededOut = (vertexCount * 2 + 4) * 4;
  if (_clipOutBuf.length < neededOut) {
    _clipOutBuf = new Float32Array(Math.max(neededOut, _clipOutBuf.length * 2));
  }
}

function projectFlatGridPolygonToViewportInto(
  flatGridCoords: ArrayLike<number>,
  vertexCount: number,
  viewProjElements: ArrayLike<number>,
  worldOriginX: number,
  worldOriginZ: number,
  tileSize: number,
  worldY: number,
  viewport: CapytorioViewportRectLike,
  outXY: Float32Array
): number {
  if (vertexCount < 2 || viewport.width <= 0 || viewport.height <= 0 || outXY.length < 4) {
    return 0;
  }

  ensureClipScratchCapacity(vertexCount);

  const m0 = viewProjElements[0];
  const m1 = viewProjElements[1];
  const m2 = viewProjElements[2];
  const m3 = viewProjElements[3];
  const m4 = viewProjElements[4];
  const m5 = viewProjElements[5];
  const m6 = viewProjElements[6];
  const m7 = viewProjElements[7];
  const m8 = viewProjElements[8];
  const m9 = viewProjElements[9];
  const m10 = viewProjElements[10];
  const m11 = viewProjElements[11];
  const m12 = viewProjElements[12];
  const m13 = viewProjElements[13];
  const m14 = viewProjElements[14];
  const m15 = viewProjElements[15];

  for (let i = 0; i < vertexCount; i++) {
    const wx = worldOriginX + flatGridCoords[i * 2] * tileSize;
    const wz = worldOriginZ + flatGridCoords[i * 2 + 1] * tileSize;
    const base = i * 4;
    _clipInBuf[base] = m0 * wx + m4 * worldY + m8 * wz + m12;
    _clipInBuf[base + 1] = m1 * wx + m5 * worldY + m9 * wz + m13;
    _clipInBuf[base + 2] = m2 * wx + m6 * worldY + m10 * wz + m14;
    _clipInBuf[base + 3] = m3 * wx + m7 * worldY + m11 * wz + m15;
  }

  // Sutherland-Hodgman clip against near plane: z + w >= NEAR_EPS
  const NEAR_EPS = 0.001;
  let outVerts = 0;
  let prevBase = (vertexCount - 1) * 4;
  let prevX = _clipInBuf[prevBase];
  let prevY = _clipInBuf[prevBase + 1];
  let prevZ = _clipInBuf[prevBase + 2];
  let prevW = _clipInBuf[prevBase + 3];
  let prevDist = prevZ + prevW - NEAR_EPS;

  for (let i = 0; i < vertexCount; i++) {
    const currBase = i * 4;
    const currX = _clipInBuf[currBase];
    const currY = _clipInBuf[currBase + 1];
    const currZ = _clipInBuf[currBase + 2];
    const currW = _clipInBuf[currBase + 3];
    const currDist = currZ + currW - NEAR_EPS;

    if (currDist >= 0) {
      if (prevDist < 0) {
        const t = prevDist / (prevDist - currDist);
        const ob = outVerts * 4;
        _clipOutBuf[ob] = prevX + (currX - prevX) * t;
        _clipOutBuf[ob + 1] = prevY + (currY - prevY) * t;
        _clipOutBuf[ob + 2] = prevZ + (currZ - prevZ) * t;
        _clipOutBuf[ob + 3] = prevW + (currW - prevW) * t;
        outVerts++;
      }
      const ob = outVerts * 4;
      _clipOutBuf[ob] = currX;
      _clipOutBuf[ob + 1] = currY;
      _clipOutBuf[ob + 2] = currZ;
      _clipOutBuf[ob + 3] = currW;
      outVerts++;
    } else if (prevDist >= 0) {
      const t = prevDist / (prevDist - currDist);
      const ob = outVerts * 4;
      _clipOutBuf[ob] = prevX + (currX - prevX) * t;
      _clipOutBuf[ob + 1] = prevY + (currY - prevY) * t;
      _clipOutBuf[ob + 2] = prevZ + (currZ - prevZ) * t;
      _clipOutBuf[ob + 3] = prevW + (currW - prevW) * t;
      outVerts++;
    }

    prevBase = currBase;
    prevX = currX;
    prevY = currY;
    prevZ = currZ;
    prevW = currW;
    prevDist = currDist;
  }

  const maxOutPoints = outXY.length >> 1;
  let written = 0;
  for (let i = 0; i < outVerts && written < maxOutPoints; i++) {
    const ob = i * 4;
    const invW = 1 / Math.max(1e-4, _clipOutBuf[ob + 3]);
    const ndcX = _clipOutBuf[ob] * invW;
    const ndcY = _clipOutBuf[ob + 1] * invW;
    if (!Number.isFinite(ndcX) || !Number.isFinite(ndcY)) continue;
    outXY[written * 2] = viewport.left + (ndcX + 1) * 0.5 * viewport.width;
    outXY[written * 2 + 1] = viewport.top + (1 - ndcY) * 0.5 * viewport.height;
    written++;
  }
  return written;
}

let _gridFlatScratch = new Float32Array(256 * 2);

/**
 * Zero-allocation projection of an axis-aligned world selection box into caller-provided `outXY`
 * (`[x0, y0, x1, y1, ...]`). Returns the number of projected 2D points written.
 */
export function projectCapytorioSelectionBoxToViewportInto(
  startFGx: number,
  startFGz: number,
  endFGx: number,
  endFGz: number,
  viewProjElements: ArrayLike<number>,
  worldOriginX: number,
  worldOriginZ: number,
  tileSize: number,
  worldY: number,
  viewport: CapytorioViewportRectLike,
  outXY: Float32Array,
  minSpanTiles: number = 0.06
): number {
  let x0 = startFGx;
  let x1 = endFGx;
  let z0 = startFGz;
  let z1 = endFGz;
  if (Math.abs(x1 - x0) < minSpanTiles) {
    const half = minSpanTiles * 0.5;
    x0 -= half;
    x1 += half;
  }
  if (Math.abs(z1 - z0) < minSpanTiles) {
    const half = minSpanTiles * 0.5;
    z0 -= half;
    z1 += half;
  }
  _boxCornerFlatScratch[0] = x0;
  _boxCornerFlatScratch[1] = z0;
  _boxCornerFlatScratch[2] = x1;
  _boxCornerFlatScratch[3] = z0;
  _boxCornerFlatScratch[4] = x1;
  _boxCornerFlatScratch[5] = z1;
  _boxCornerFlatScratch[6] = x0;
  _boxCornerFlatScratch[7] = z1;
  return projectFlatGridPolygonToViewportInto(
    _boxCornerFlatScratch,
    4,
    viewProjElements,
    worldOriginX,
    worldOriginZ,
    tileSize,
    worldY,
    viewport,
    outXY
  );
}

/**
 * Zero-allocation projection of a closed world-ground polygon into caller-provided `outXY`
 * (`[x0, y0, x1, y1, ...]`). Returns the number of projected 2D points written.
 */
export function projectCapytorioGridPolygonToViewportInto(
  gridPoints: ReadonlyArray<CapytorioGridPoint2D>,
  viewProjElements: ArrayLike<number>,
  worldOriginX: number,
  worldOriginZ: number,
  tileSize: number,
  worldY: number,
  viewport: CapytorioViewportRectLike,
  outXY: Float32Array
): number {
  const count = gridPoints.length;
  if (count < 2) return 0;
  if (_gridFlatScratch.length < count * 2) {
    _gridFlatScratch = new Float32Array(Math.max(count * 2, _gridFlatScratch.length * 2));
  }
  for (let i = 0; i < count; i++) {
    _gridFlatScratch[i * 2] = gridPoints[i].gx;
    _gridFlatScratch[i * 2 + 1] = gridPoints[i].gz;
  }
  return projectFlatGridPolygonToViewportInto(
    _gridFlatScratch,
    count,
    viewProjElements,
    worldOriginX,
    worldOriginZ,
    tileSize,
    worldY,
    viewport,
    outXY
  );
}

let _allocProjScratch = new Float32Array(128 * 2);

/**
 * Convenience allocating wrapper around `projectCapytorioGridPolygonToViewportInto` for tests
 * and non-hot-loop callers.
 */
export function projectCapytorioGridPolygonToViewport(
  gridPoints: ReadonlyArray<CapytorioGridPoint2D>,
  viewProjElements: ArrayLike<number>,
  worldOriginX: number,
  worldOriginZ: number,
  tileSize: number,
  worldY: number,
  viewport: CapytorioViewportRectLike
): CapytorioViewportPoint2D[] {
  const needed = (gridPoints.length * 2 + 4) * 2;
  if (_allocProjScratch.length < needed) {
    _allocProjScratch = new Float32Array(Math.max(needed, _allocProjScratch.length * 2));
  }
  const written = projectCapytorioGridPolygonToViewportInto(
    gridPoints,
    viewProjElements,
    worldOriginX,
    worldOriginZ,
    tileSize,
    worldY,
    viewport,
    _allocProjScratch
  );
  const out: CapytorioViewportPoint2D[] = new Array(written);
  for (let i = 0; i < written; i++) {
    out[i] = { x: _allocProjScratch[i * 2], y: _allocProjScratch[i * 2 + 1] };
  }
  return out;
}
