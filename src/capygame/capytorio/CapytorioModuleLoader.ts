import type { CapytorioFactoryExtensions } from './sim/CapytorioFactoryEngine';
import type { CapytorioPlanetId } from '../engine/OrbitalFlightPhysics';
import type {
  CapytorioRailNetworkHandle,
  CapytorioRailPlannerHandle,
  CapytorioRailRendererHandle,
  CapytorioVehicleSystemHandle,
} from './rail/CapytorioRailContracts';
import type { CapytorioSausageDogRendererHandle } from './dogs/CapytorioDogContracts';
import type {
  CapytorioOrbitalLogisticsHandle,
  CapytorioSpacePlatformEngineHandle,
  CapytorioSpacePlatformRendererHandle,
  CapytorioTriggerTechsHandle,
} from './space/CapytorioSpaceContracts';
import type {
  CapytorioPenguinWorldKernelHandle,
  CapytorioZappyWorldKernelHandle,
  CapytorioSwampWorldKernelHandle,
  CapytorioPlanetModelRegistry,
  CapytorioLavaWorldKernelHandle,
} from './planets/CapytorioPlanetContracts';

export interface CapytorioRailsTier {
  createRailNetwork: () => CapytorioRailNetworkHandle;
  createRailPlanner: () => CapytorioRailPlannerHandle;
  createVehicleSystem: () => CapytorioVehicleSystemHandle;
  createRailRenderer: () => CapytorioRailRendererHandle;
}

export interface CapytorioSpaceTier {
  createSpacePlatformEngine: () => CapytorioSpacePlatformEngineHandle;
  createOrbitalLogistics: () => CapytorioOrbitalLogisticsHandle;
  createSpacePlatformRenderer: () => CapytorioSpacePlatformRendererHandle;
}

export type CapytorioAlienPlanetId = Exclude<CapytorioPlanetId, 'capys_world'>;

export interface CapytorioPlanetTier {
  planetId: CapytorioAlienPlanetId;
  createKernel: () =>
    | CapytorioLavaWorldKernelHandle
    | CapytorioZappyWorldKernelHandle
    | CapytorioSwampWorldKernelHandle
    | CapytorioPenguinWorldKernelHandle;
  createModelRegistry: () => CapytorioPlanetModelRegistry;
}

export interface CapytorioRuntimeBundle {
  CapytorioFactoryEngine: typeof import('./sim/CapytorioFactoryEngine').CapytorioFactoryEngine;
  canCapytorioToolFlip: typeof import('./sim/CapytorioFactoryEngine').canCapytorioToolFlip;
  resolveCapytorioPlaceableSpec: typeof import('./sim/CapytorioFactoryEngine').resolveCapytorioPlaceableSpec;
  capytorioGridToWorldX: typeof import('./sim/CapytorioFactoryEngine').capytorioGridToWorldX;
  capytorioGridToWorldZ: typeof import('./sim/CapytorioFactoryEngine').capytorioGridToWorldZ;
  worldToCapytorioGridX: typeof import('./sim/CapytorioFactoryEngine').worldToCapytorioGridX;
  worldToCapytorioGridZ: typeof import('./sim/CapytorioFactoryEngine').worldToCapytorioGridZ;
  getCapytorioPlacementAnchor: typeof import('./sim/CapytorioFactoryEngine').getCapytorioPlacementAnchor;
  Capytorio3DRenderer: typeof import('./render/CapytorioMeshBuilder').Capytorio3DRenderer;
  resolvePediaIdFromTileInspection: typeof import('./core/CapytorioPediaResolver').resolvePediaIdFromTileInspection;
  CAPYTORIO_HOTBAR_ORDER: typeof import('./core/CapytorioData').CAPYTORIO_HOTBAR_ORDER;
  CAPYTORIO_MACHINE_SPECS: typeof import('./core/CapytorioData').CAPYTORIO_MACHINE_SPECS;
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE: typeof import('./core/CapytorioData').CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE;
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE: typeof import('./core/CapytorioData').CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE;
  CAPYTORIO_RECIPES: typeof import('./core/CapytorioData').CAPYTORIO_RECIPES;
  TECH_BY_ID: typeof import('./core/CapytorioData').TECH_BY_ID;
  ensureCapytorioCatalogLoaded: typeof import('./core/CapytorioData').ensureCapytorioCatalogLoaded;
  ensureLiveCapytorioLuaSync: typeof import('./core/CapytorioData').ensureLiveCapytorioLuaSync;
  getCapytorioItemMeta: typeof import('./core/CapytorioData').getCapytorioItemMeta;
  getCapytorioLuaCatalogInfo: typeof import('./core/CapytorioData').getCapytorioLuaCatalogInfo;
  subscribeCapytorioLuaChanges: typeof import('./core/CapytorioData').subscribeCapytorioLuaChanges;
  bakeCapytorioOrbitalPlanetMaps: typeof import('./mapgen/CapytorioTerrainGen').bakeCapytorioOrbitalPlanetMaps;
  getCapytorioMapGenRevision: typeof import('./mapgen/CapytorioTerrainGen').getCapytorioMapGenRevision;
  getActiveCapytorioMapGen: typeof import('./mapgen/CapytorioTerrainGen').getActiveCapytorioMapGen;
  setActiveCapytorioPlanet: typeof import('./mapgen/CapytorioTerrainGen').setActiveCapytorioPlanet;
  getActiveCapytorioPlanet: typeof import('./mapgen/CapytorioTerrainGen').getActiveCapytorioPlanet;
  setActiveCapytorioMapGen: typeof import('./mapgen/CapytorioTerrainGen').setActiveCapytorioMapGen;
  cloneCapytorioMapGenConfig: typeof import('./core/CapytorioMapExchangeCodec').cloneCapytorioMapGenConfig;
  renderCapytorioPlanetPreviewRgba: typeof import('./mapgen/CapytorioTerrainGen').renderCapytorioPlanetPreviewRgba;
  renderCapytorioPlanetPreviewRgbaAsync: typeof import('./mapgen/CapytorioTerrainWorkerBridge').renderCapytorioPlanetPreviewRgbaAsync;
  CapytorioUniverseManager: typeof import('./sim/CapytorioUniverseManager').CapytorioUniverseManager;
  CapytorioPlayController: typeof import('./sim/CapytorioPlayController').CapytorioPlayController;
  createFactoryExtensions: (
    sharedSpacePlatformEngine?: CapytorioSpacePlatformEngineHandle | null
  ) => CapytorioFactoryExtensions;
  createRailRenderer: () => CapytorioRailRendererHandle | null;
  createSausageDogRenderer: () => CapytorioSausageDogRendererHandle;
  createSpacePlatformEngine: () => CapytorioSpacePlatformEngineHandle | null;
  createSpacePlatformRenderer: () => CapytorioSpacePlatformRendererHandle | null;
  createOrbitalLogistics: () => CapytorioOrbitalLogisticsHandle | null;
  createTriggerTechs: () => CapytorioTriggerTechsHandle;
  ensureRailsTierLoaded: () => Promise<CapytorioRailsTier>;
  ensureSpaceTierLoaded: () => Promise<CapytorioSpaceTier>;
  ensurePlanetTierLoaded: (planetId: CapytorioPlanetId) => Promise<CapytorioPlanetTier | null>;
  isRailsTierLoaded: () => boolean;
  isSpaceTierLoaded: () => boolean;
  isPlanetTierLoaded: (planetId: CapytorioPlanetId) => boolean;
}

let loadedBundle: CapytorioRuntimeBundle | null = null;
let pendingBundlePromise: Promise<CapytorioRuntimeBundle> | null = null;
let registerModelRegistryFn: ((registry: CapytorioPlanetModelRegistry) => void) | null = null;

let loadedRailsTier: CapytorioRailsTier | null = null;
let pendingRailsTier: Promise<CapytorioRailsTier> | null = null;

let loadedSpaceTier: CapytorioSpaceTier | null = null;
let pendingSpaceTier: Promise<CapytorioSpaceTier> | null = null;

const loadedPlanetTiers = new Map<CapytorioAlienPlanetId, CapytorioPlanetTier>();
const pendingPlanetTiers = new Map<CapytorioAlienPlanetId, Promise<CapytorioPlanetTier>>();

export function getLoadedCapytorioRuntime(): CapytorioRuntimeBundle | null {
  return loadedBundle;
}

export function loadCapytorioRailsTier(): Promise<CapytorioRailsTier> {
  if (loadedRailsTier) return Promise.resolve(loadedRailsTier);
  if (!pendingRailsTier) {
    pendingRailsTier = Promise.all([
      import('./rail/CapytorioRailNetwork'),
      import('./rail/CapytorioRailPlanner'),
      import('./rail/CapytorioVehicleSystem'),
      import('./rail/CapytorioRailRenderer'),
    ])
      .then(([railNetMod, railPlannerMod, vehicleMod, railRendererMod]) => {
        loadedRailsTier = {
          createRailNetwork: () => new railNetMod.CapytorioRailNetwork(),
          createRailPlanner: () => new railPlannerMod.CapytorioRailPlanner(),
          createVehicleSystem: () => new vehicleMod.CapytorioVehicleSystem(),
          createRailRenderer: () => new railRendererMod.CapytorioRailRenderer(),
        };
        return loadedRailsTier;
      })
      .catch((err) => {
        pendingRailsTier = null;
        throw err;
      });
  }
  return pendingRailsTier;
}

export function loadCapytorioSpaceTier(): Promise<CapytorioSpaceTier> {
  if (loadedSpaceTier) return Promise.resolve(loadedSpaceTier);
  if (!pendingSpaceTier) {
    pendingSpaceTier = Promise.all([
      import('./space/CapytorioSpacePlatformEngine'),
      import('./space/CapytorioOrbitalLogistics'),
      import('./space/CapytorioSpacePlatformRenderer'),
    ])
      .then(([spaceEngineMod, orbitalLogisticsMod, spaceRendererMod]) => {
        loadedSpaceTier = {
          createSpacePlatformEngine: () => new spaceEngineMod.CapytorioSpacePlatformEngine(),
          createOrbitalLogistics: () => new orbitalLogisticsMod.CapytorioOrbitalLogistics(),
          createSpacePlatformRenderer: () =>
            new spaceRendererMod.CapytorioSpacePlatformRenderer(),
        };
        return loadedSpaceTier;
      })
      .catch((err) => {
        pendingSpaceTier = null;
        throw err;
      });
  }
  return pendingSpaceTier;
}

export function loadCapytorioPlanetTier(
  planetId: CapytorioPlanetId
): Promise<CapytorioPlanetTier | null> {
  if (planetId === 'capys_world') return Promise.resolve(null);
  const existing = loadedPlanetTiers.get(planetId);
  if (existing) return Promise.resolve(existing);
  const pending = pendingPlanetTiers.get(planetId);
  if (pending) return pending;

  let loadPromise: Promise<CapytorioPlanetTier>;
  if (planetId === 'lava_world') {
    loadPromise = Promise.all([
      import('./planets/lava/CapytorioLavaWorldKernel'),
      import('./planets/lava/CapytorioLavaWorldModels'),
    ]).then(([kMod, mMod]) => ({
      planetId: 'lava_world',
      createKernel: () => new kMod.CapytorioLavaWorldKernel(),
      createModelRegistry: () => mMod.createLavaWorldModelRegistry(),
    }));
  } else if (planetId === 'zappy_world') {
    loadPromise = Promise.all([
      import('./planets/zappy/CapytorioZappyWorldKernel'),
      import('./planets/zappy/CapytorioZappyWorldModels'),
    ]).then(([kMod, mMod]) => ({
      planetId: 'zappy_world',
      createKernel: () => new kMod.CapytorioZappyWorldKernel(),
      createModelRegistry: () => mMod.createZappyWorldModelRegistry(),
    }));
  } else if (planetId === 'swamp_world') {
    loadPromise = Promise.all([
      import('./planets/swamp/CapytorioSwampWorldKernel'),
      import('./planets/swamp/CapytorioSwampWorldModels'),
    ]).then(([kMod, mMod]) => ({
      planetId: 'swamp_world',
      createKernel: () => new kMod.CapytorioSwampWorldKernel(),
      createModelRegistry: () => mMod.createSwampWorldModelRegistry(),
    }));
  } else {
    loadPromise = Promise.all([
      import('./planets/penguin/CapytorioPenguinWorldKernel'),
      import('./planets/penguin/CapytorioPenguinWorldModels'),
    ]).then(([kMod, mMod]) => ({
      planetId: 'penguin_world',
      createKernel: () => new kMod.CapytorioPenguinWorldKernel(),
      createModelRegistry: () => mMod.createPenguinWorldModelRegistry(),
    }));
  }

  const tracked = loadPromise
    .then((tier) => {
      loadedPlanetTiers.set(planetId, tier);
      pendingPlanetTiers.delete(planetId);
      registerModelRegistryFn?.(tier.createModelRegistry());
      return tier;
    })
    .catch((err) => {
      pendingPlanetTiers.delete(planetId);
      throw err;
    });
  pendingPlanetTiers.set(planetId, tracked);
  return tracked;
}

/**
 * Loads Tier 0 (Starter Capys World Core) immediately on Capytorio entry, keeping Capypedia,
 * Rails/Vehicles, Space Platforms, and the 4 Space Age alien planets lazily split until needed.
 */
export function loadCapytorioRuntime(): Promise<CapytorioRuntimeBundle> {
  if (loadedBundle) {
    return Promise.resolve(loadedBundle);
  }
  if (!pendingBundlePromise) {
    pendingBundlePromise = Promise.all([
      import('./sim/CapytorioFactoryEngine'),
      import('./render/CapytorioMeshBuilder'),
      import('./core/CapytorioData'),
      import('./core/CapytorioPediaResolver'),
      import('./mapgen/CapytorioTerrainGen'),
      import('./sim/CapytorioUniverseManager'),
      import('./sim/CapytorioPlayController'),
      import('./dogs/CapytorioSausageDogSystem'),
      import('./dogs/CapytorioSausageDogRenderer'),
      import('./mapgen/CapytorioTerrainWorkerBridge'),
      import('./core/CapytorioTriggerTechs'),
      import('./core/CapytorioMapExchangeCodec'),
    ])
      .then(
        async ([
          engineMod,
          meshMod,
          dataMod,
          pediaResolverMod,
          terrainMod,
          universeMod,
          controllerMod,
          dogSysMod,
          dogRendererMod,
          terrainBridgeMod,
          triggerTechsMod,
          mapExchangeMod,
        ]) => {
          registerModelRegistryFn = meshMod.registerCapytorioPlanetModelRegistry;
          for (const tier of loadedPlanetTiers.values()) {
            registerModelRegistryFn(tier.createModelRegistry());
          }
          await dataMod.ensureCapytorioCatalogLoaded();
          loadedBundle = {
            CapytorioFactoryEngine: engineMod.CapytorioFactoryEngine,
            canCapytorioToolFlip: engineMod.canCapytorioToolFlip,
            resolveCapytorioPlaceableSpec: engineMod.resolveCapytorioPlaceableSpec,
            capytorioGridToWorldX: engineMod.capytorioGridToWorldX,
            capytorioGridToWorldZ: engineMod.capytorioGridToWorldZ,
            worldToCapytorioGridX: engineMod.worldToCapytorioGridX,
            worldToCapytorioGridZ: engineMod.worldToCapytorioGridZ,
            getCapytorioPlacementAnchor: engineMod.getCapytorioPlacementAnchor,
            Capytorio3DRenderer: meshMod.Capytorio3DRenderer,
            resolvePediaIdFromTileInspection: pediaResolverMod.resolvePediaIdFromTileInspection,
            CAPYTORIO_HOTBAR_ORDER: dataMod.CAPYTORIO_HOTBAR_ORDER,
            CAPYTORIO_MACHINE_SPECS: dataMod.CAPYTORIO_MACHINE_SPECS,
            CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE: dataMod.CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
            CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE: dataMod.CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
            CAPYTORIO_RECIPES: dataMod.CAPYTORIO_RECIPES,
            TECH_BY_ID: dataMod.TECH_BY_ID,
            ensureCapytorioCatalogLoaded: dataMod.ensureCapytorioCatalogLoaded,
            ensureLiveCapytorioLuaSync: dataMod.ensureLiveCapytorioLuaSync,
            getCapytorioItemMeta: dataMod.getCapytorioItemMeta,
            getCapytorioLuaCatalogInfo: dataMod.getCapytorioLuaCatalogInfo,
            subscribeCapytorioLuaChanges: dataMod.subscribeCapytorioLuaChanges,
            bakeCapytorioOrbitalPlanetMaps: terrainMod.bakeCapytorioOrbitalPlanetMaps,
            getCapytorioMapGenRevision: terrainMod.getCapytorioMapGenRevision,
            setActiveCapytorioPlanet: terrainMod.setActiveCapytorioPlanet,
            getActiveCapytorioPlanet: terrainMod.getActiveCapytorioPlanet,
            getActiveCapytorioMapGen: terrainMod.getActiveCapytorioMapGen,
            setActiveCapytorioMapGen: terrainMod.setActiveCapytorioMapGen,
            cloneCapytorioMapGenConfig: mapExchangeMod.cloneCapytorioMapGenConfig,
            renderCapytorioPlanetPreviewRgba: terrainMod.renderCapytorioPlanetPreviewRgba,
            renderCapytorioPlanetPreviewRgbaAsync: terrainBridgeMod.renderCapytorioPlanetPreviewRgbaAsync,
            CapytorioUniverseManager: universeMod.CapytorioUniverseManager,
            CapytorioPlayController: controllerMod.CapytorioPlayController,
            createFactoryExtensions: (sharedSpacePlatformEngine) => ({
              railNetwork: loadedRailsTier?.createRailNetwork(),
              railPlanner: loadedRailsTier?.createRailPlanner(),
              vehicleSystem: loadedRailsTier?.createVehicleSystem(),
              sausageDogSystem: new dogSysMod.CapytorioSausageDogSystem(),
              spacePlatformEngine:
                sharedSpacePlatformEngine ?? loadedSpaceTier?.createSpacePlatformEngine(),
              orbitalLogistics: loadedSpaceTier?.createOrbitalLogistics(),
              triggerTechs: new triggerTechsMod.CapytorioTriggerTechs(),
              lavaWorldKernel: loadedPlanetTiers.get('lava_world')?.createKernel() as
                | CapytorioLavaWorldKernelHandle
                | undefined,
              zappyWorldKernel: loadedPlanetTiers.get('zappy_world')?.createKernel() as
                | CapytorioZappyWorldKernelHandle
                | undefined,
              swampWorldKernel: loadedPlanetTiers.get('swamp_world')?.createKernel() as
                | CapytorioSwampWorldKernelHandle
                | undefined,
              penguinWorldKernel: loadedPlanetTiers.get('penguin_world')?.createKernel() as
                | CapytorioPenguinWorldKernelHandle
                | undefined,
            }),
            createRailRenderer: () => loadedRailsTier?.createRailRenderer() ?? null,
            createSausageDogRenderer: () => new dogRendererMod.CapytorioSausageDogRenderer(),
            createSpacePlatformEngine: () =>
              loadedSpaceTier?.createSpacePlatformEngine() ?? null,
            createSpacePlatformRenderer: () =>
              loadedSpaceTier?.createSpacePlatformRenderer() ?? null,
            createOrbitalLogistics: () => loadedSpaceTier?.createOrbitalLogistics() ?? null,
            createTriggerTechs: () => new triggerTechsMod.CapytorioTriggerTechs(),
            ensureRailsTierLoaded: loadCapytorioRailsTier,
            ensureSpaceTierLoaded: loadCapytorioSpaceTier,
            ensurePlanetTierLoaded: loadCapytorioPlanetTier,
            isRailsTierLoaded: () => loadedRailsTier !== null,
            isSpaceTierLoaded: () => loadedSpaceTier !== null,
            isPlanetTierLoaded: (planetId) =>
              planetId === 'capys_world' || loadedPlanetTiers.has(planetId),
          };
          return loadedBundle;
        }
      )
      .catch((err) => {
        pendingBundlePromise = null;
        throw err;
      });
  }
  return pendingBundlePromise;
}
