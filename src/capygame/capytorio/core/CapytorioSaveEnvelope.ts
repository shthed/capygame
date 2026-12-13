/**
 * Greenfield Capytorio Save Envelope (`v1`) — canonical schema separating:
 * - `meta`: precomputed manifest (`savedAtMs`, `totalMachineCount`, `surfaceIds`, `requiredTiers`)
 * - `universe`: active/physical/viewed surface pointers & visited planets
 * - `player`: shared player-global state (pocket, research, blueprints, equipment, weapon loadout)
 * - `surfaces`: map of pure per-surface snapshots (`CapytorioSurfaceSnapshot`) with zero player duplication
 * - `spacePlatforms`: optional orbital platform decks & trajectories
 *
 * Strictly zero Three.js or engine runtime imports so both main-thread `feature-capytorio-save`
 * and worker `worker-capytorio-save` share the exact same contract.
 */

import type {
  CapytorioDirection,
  CapytorioFluidId,
  CapytorioItemId,
  CapytorioMachineType,
  CapytorioRecipeId,
  CapytorioTechId,
} from './CapytorioData';
import type { CapytorioSavedBlueprint } from '../sim/CapytorioFactoryEngine';
import type { CapytorioMapGenConfig } from './CapytorioMapExchangeCodec';
import type { CapytorioFluidBoxState } from '../networks/CapytorioFluidNetwork';
import type { CapytorioQualityId } from '../networks/CapytorioQualitySystem';
import type {
  ArithmeticCombinatorConfig,
  CircuitWireLink,
  ConstantCombinatorConfig,
  DeciderCombinatorConfig,
  DisplayPanelConfig,
  EntityCircuitBehavior,
  SelectorCombinatorConfig,
  SpeakerConfig,
} from '../networks/CapytorioCircuitNetwork';
import type {
  BotConstructionGhost,
  LogisticChestConfig,
  PendingGhostWire,
} from '../networks/CapytorioBotNetwork';
import type { PersonalEquipmentGridState } from '../networks/CapytorioEquipmentGrid';
import type { CapytorioTileOverlayKind } from '../planets/CapytorioPlanetContracts';
import type { CapytorioFallenTreeSerialized } from '../dogs/CapytorioFallenTreeSystem';
import type {
  CapytorioHeroWeaponLoadoutState,
  CapytorioSausageDogsSerializedData,
} from '../dogs/CapytorioDogContracts';
import type {
  CapytorioRailsSerializedData,
  CapytorioVehiclesSerializedData,
} from '../rail/CapytorioRailContracts';
import type {
  CapytorioOrbitalRequest,
  CapytorioRocketSiloState,
  CapytorioSpacePlatformSerialized,
} from '../space/CapytorioSpaceContracts';
import type { CapytorioPlanetSerializedExtensions } from '../planets/CapytorioPlanetContracts';
import type { CapytorioPlanetId } from '../../engine/OrbitalFlightPhysics';
import type { CapytorioSurfaceId } from '../sim/CapytorioSurfaceState';
import type {
  CapytorioInserterFilterMode,
  CapytorioSplitterPriority,
} from '../sim/CapytorioFactoryEngine';

export const CAPYTORIO_SAVE_ENVELOPE_FORMAT = 'capytorio-save-envelope' as const;
export const CAPYTORIO_SAVE_ENVELOPE_VERSION = 2 as const;

export interface CapytorioSerializedBeltItem {
  item: CapytorioItemId;
  quality?: CapytorioQualityId;
  progress: number;
  lane?: 0 | 1;
  squish?: number;
  edgeProgress?: number;
  stackCount?: number;
  spoilage01?: number;
  splitterSide?: 0 | 1;
  splitterRouted?: boolean;
}

export interface CapytorioSerializedMachine {
  id?: number;
  type: CapytorioMachineType;
  variantItemId?: CapytorioItemId;
  tierMult?: number;
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  tunnelType?: 'input' | 'output';
  turretDir8?: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
  turretMagShotsLeft?: number;
  turretLoadedAmmoKey?: CapytorioItemId;
  landMineArmTimerSec?: number;
  flipped?: boolean;
  recipeId?: CapytorioRecipeId;
  recipeQuality?: CapytorioQualityId;
  quality?: CapytorioQualityId;
  splitterInputPriority?: CapytorioSplitterPriority;
  splitterOutputPriority?: CapytorioSplitterPriority;
  splitterFilterItem?: CapytorioItemId | null;
  splitterFilterQuality?: CapytorioQualityId | null;
  inserterFilterMode?: CapytorioInserterFilterMode;
  inserterFilters?: CapytorioItemId[];
  inserterFilterQualities?: Array<CapytorioQualityId | null>;
  inserterStackLimit?: number | null;
  inserterSpoilPriority?: 'none' | 'spoiled_first' | 'freshest_first';
  holdingItem?: CapytorioItemId | null;
  inserterHeldCount?: number;
  inserterPhase?: 'idle_pickup' | 'reaching' | 'carrying' | 'returning';
  holdingSpoilage01?: number;
  pumpFilterFluidId?: CapytorioFluidId | null;
  chestSlotLimit?: number | null;
  manualDepositHold?: boolean;
  modules?: CapytorioItemId[];
  markedForDeconstruction?: boolean;
  markedUpgradeVariant?: CapytorioItemId;
  markedUpgradeQuality?: CapytorioQualityId;
  integrity?: number;
  integrity01?: number;
  accumulatorEnergyMj?: number;
  fuelTimer?: number;
  temperatureC?: number;
  constantConfig?: ConstantCombinatorConfig;
  arithmeticConfig?: ArithmeticCombinatorConfig;
  deciderConfig?: DeciderCombinatorConfig;
  selectorConfig?: SelectorCombinatorConfig;
  circuitBehavior?: EntityCircuitBehavior;
  powerSwitchClosed?: boolean;
  speakerConfig?: SpeakerConfig;
  displayPanelConfig?: DisplayPanelConfig;
  logisticConfig?: LogisticChestConfig;
  fluidBoxes?: CapytorioFluidBoxState[];
  siloState?: CapytorioRocketSiloState;
  orbitalRequests?: CapytorioOrbitalRequest[];
  tutorialRecipeBypass?: boolean;
  pendingRecyclerSalvage?: Array<{
    item: CapytorioItemId;
    count: number;
    quality: CapytorioQualityId;
  }>;
  inputBuffer?: Partial<Record<CapytorioItemId, number>>;
  outputBuffer?: Partial<Record<CapytorioItemId, number>>;
  craftProgress?: number;
  productivityProgress?: number;
  scienceDrainRemainder?: number;
  scienceDrainByPack?: Partial<Record<CapytorioItemId, number>>;
  beltItems?: CapytorioSerializedBeltItem[];
}

export interface CapytorioSerializedSpilledItem {
  item: CapytorioItemId;
  lx: number;
  y: number;
  lz: number;
  ry?: number;
  isProtectedRecovery?: boolean;
}

export interface CapytorioRequiredTiersManifest {
  rails: boolean;
  space: boolean;
  planets: CapytorioPlanetId[];
}

export interface CapytorioSaveEnvelopeMeta {
  savedAtMs: number;
  totalMachineCount: number;
  surfaceIds: string[];
  requiredTiers: CapytorioRequiredTiersManifest;
}

export interface CapytorioUniverseMetadata {
  activeSurfaceId: CapytorioSurfaceId;
  physicalSurfaceId: CapytorioPlanetId;
  viewedSurfaceId?: CapytorioSurfaceId;
  remoteViewActive?: boolean;
  visitedPlanets?: CapytorioPlanetId[];
}

export interface CapytorioSharedPlayerState {
  pocketItems: Partial<Record<CapytorioItemId, number>>;
  unlockedTechs: CapytorioTechId[];
  activeTechId: CapytorioTechId | null;
  techDelivered: Partial<Record<CapytorioItemId, number>>;
  researchQueue?: CapytorioTechId[];
  repeatableTechLevels?: Record<string, number>;
  triggerProgress?: Record<string, number>;
  labProvidedSciencePacks?: CapytorioItemId[];
  completedMilestones?: string[];
  blueprintLibrary?: CapytorioSavedBlueprint[];
  recentTools?: string[];
  equipmentGrid?: PersonalEquipmentGridState;
  heroWeaponLoadout?: CapytorioHeroWeaponLoadoutState;
  altModeEnabled?: boolean;
  rocketLaunches: number;
  totalProduced: number;
  score: number;
}

export interface CapytorioSavedSpoilageState {
  /** Per-slot stack freshness records: [slotKey, qty0, freshness01_0, qty1, freshness01_1, ...] */
  slotStacks?: Array<[string, ...number[]]>;
  /** Weighted-average freshness buckets: [bucketKey, freshness01] */
  buckets?: Array<[string, number]>;
  totalItemsSpoiled?: number;
  totalEggsHatched?: number;
}

export interface CapytorioSurfaceSnapshot {
  surfaceId: CapytorioSurfaceId;
  mapGen?: CapytorioMapGenConfig;
  simRngState?: number;
  daytimePhase01?: number;
  machines: CapytorioSerializedMachine[];
  circuitWires?: CircuitWireLink[];
  /** True on v1.122.3+ saves where electric copper wires are persisted explicitly (L-2). */
  copperWiresPersistent?: boolean;
  spilledItems?: CapytorioSerializedSpilledItem[];
  fallenTrees?: CapytorioFallenTreeSerialized[];
  rails?: CapytorioRailsSerializedData;
  vehicles?: CapytorioVehiclesSerializedData;
  sausageDogs?: CapytorioSausageDogsSerializedData;
  bioWorld?: import('../bio/CapytorioBioContracts').CapytorioBioSerializedState;
  planetExtensions?: CapytorioPlanetSerializedExtensions;
  spoilageState?: CapytorioSavedSpoilageState;
  tileOverlays?: Array<[number, number, CapytorioTileOverlayKind]>;
  clearedCliffs?: Array<[number, number]>;
  depletions?: Array<[string, number]>;
  harvestedTrees?: string[];
  foragedTiles?: string[];
  constructionGhosts?: BotConstructionGhost[];
  pendingGhostWires?: PendingGhostWire[];
  landingPadStorage?: Partial<Record<CapytorioItemId, number>>;
}

export interface CapytorioSaveEnvelope {
  format: typeof CAPYTORIO_SAVE_ENVELOPE_FORMAT;
  schemaVersion: typeof CAPYTORIO_SAVE_ENVELOPE_VERSION;
  meta: CapytorioSaveEnvelopeMeta;
  universe: CapytorioUniverseMetadata;
  player: CapytorioSharedPlayerState;
  surfaces: Record<string, CapytorioSurfaceSnapshot>;
  spacePlatforms?: CapytorioSpacePlatformSerialized[];
}

export interface CapytorioBackgroundWorkerTechContext {
  unlockedTechs: CapytorioTechId[];
  repeatableTechLevels?: Record<string, number>;
}

const VALID_PLANET_IDS: ReadonlySet<string> = new Set([
  'capys_world',
  'lava_world',
  'zappy_world',
  'swamp_world',
  'penguin_world',
]);

const ALIEN_PLANET_IDS: ReadonlySet<CapytorioPlanetId> = new Set([
  'lava_world',
  'zappy_world',
  'swamp_world',
  'penguin_world',
]);

export function surfaceSnapshotNeedsRails(
  surface: Pick<CapytorioSurfaceSnapshot, 'rails' | 'vehicles'> | null | undefined
): boolean {
  if (!surface) return false;
  const r = surface.rails;
  const v = surface.vehicles;
  const hasRails = Boolean(
    r &&
      ((r.segments?.length ?? 0) > 0 ||
        (r.ramps?.length ?? 0) > 0 ||
        (r.supports?.length ?? 0) > 0 ||
        (r.trainStops?.length ?? 0) > 0 ||
        (r.signals?.length ?? 0) > 0 ||
        (r.trains?.length ?? 0) > 0 ||
        (r.ghostRails?.length ?? 0) > 0)
  );
  const hasVehicles = Boolean(v && (v.vehicles?.length ?? 0) > 0);
  return hasRails || hasVehicles;
}

export function buildCapytorioSaveEnvelopeMeta(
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
    if (id && ALIEN_PLANET_IDS.has(id as CapytorioPlanetId)) {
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
    if (!rails && surfaceSnapshotNeedsRails(snap)) {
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

export function isCapytorioSaveEnvelope(raw: unknown): raw is CapytorioSaveEnvelope {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Partial<CapytorioSaveEnvelope>;
  if (
    candidate.format !== CAPYTORIO_SAVE_ENVELOPE_FORMAT ||
    candidate.schemaVersion !== CAPYTORIO_SAVE_ENVELOPE_VERSION ||
    !candidate.universe ||
    typeof candidate.universe !== 'object' ||
    !candidate.player ||
    typeof candidate.player !== 'object' ||
    !candidate.surfaces ||
    typeof candidate.surfaces !== 'object' ||
    Array.isArray(candidate.surfaces)
  ) {
    return false;
  }
  if (!VALID_PLANET_IDS.has(candidate.universe.physicalSurfaceId)) {
    return false;
  }
  const surfaceKeys = Object.keys(candidate.surfaces);
  if (surfaceKeys.length === 0) return false;
  for (let i = 0; i < surfaceKeys.length; i++) {
    const sid = surfaceKeys[i];
    if (!sid.startsWith('space_platform') && !VALID_PLANET_IDS.has(sid)) {
      return false;
    }
  }
  return true;
}
