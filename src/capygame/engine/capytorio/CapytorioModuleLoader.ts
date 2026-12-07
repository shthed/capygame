import type { CapytorioFactoryExtensions } from '../CapytorioFactoryEngine';
import type { CapytorioPlanetId } from '../OrbitalFlightPhysics';
import type {
  CapytorioRailNetworkHandle,
  CapytorioRailPlannerHandle,
  CapytorioRailRendererHandle,
  CapytorioVehicleSystemHandle,
} from './CapytorioRailContracts';
import type { CapytorioSausageDogRendererHandle } from './CapytorioDogContracts';
import type {
  CapytorioOrbitalLogisticsHandle,
  CapytorioSpacePlatformEngineHandle,
  CapytorioSpacePlatformRendererHandle,
  CapytorioTriggerTechsHandle,
} from './CapytorioSpaceContracts';
import type {
  CapytorioAquiloKernelHandle,
  CapytorioFulgoraKernelHandle,
  CapytorioGlebaKernelHandle,
  CapytorioPlanetModelRegistry,
  CapytorioVulcanusKernelHandle,
} from './CapytorioPlanetContracts';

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

export type CapytorioAlienPlanetId = Exclude<CapytorioPlanetId, 'nauvis'>;

export interface CapytorioPlanetTier {
  planetId: CapytorioAlienPlanetId;
  createKernel: () =>
    | CapytorioVulcanusKernelHandle
    | CapytorioFulgoraKernelHandle
    | CapytorioGlebaKernelHandle
    | CapytorioAquiloKernelHandle;
  createModelRegistry: () => CapytorioPlanetModelRegistry;
}

export interface CapytorioRuntimeBundle {
  CapytorioFactoryEngine: typeof import('../CapytorioFactoryEngine').CapytorioFactoryEngine;
  canCapytorioToolFlip: typeof import('../CapytorioFactoryEngine').canCapytorioToolFlip;
  resolveCapytorioPlaceableSpec: typeof import('../CapytorioFactoryEngine').resolveCapytorioPlaceableSpec;
  capytorioGridToWorldX: typeof import('../CapytorioFactoryEngine').capytorioGridToWorldX;
  capytorioGridToWorldZ: typeof import('../CapytorioFactoryEngine').capytorioGridToWorldZ;
  worldToCapytorioGridX: typeof import('../CapytorioFactoryEngine').worldToCapytorioGridX;
  worldToCapytorioGridZ: typeof import('../CapytorioFactoryEngine').worldToCapytorioGridZ;
  getCapytorioPlacementAnchor: typeof import('../CapytorioFactoryEngine').getCapytorioPlacementAnchor;
  Capytorio3DRenderer: typeof import('../CapytorioMeshBuilder').Capytorio3DRenderer;
  resolvePediaIdFromTileInspection: typeof import('./CapytorioPediaResolver').resolvePediaIdFromTileInspection;
  CAPYTORIO_HOTBAR_ORDER: typeof import('../CapytorioData').CAPYTORIO_HOTBAR_ORDER;
  CAPYTORIO_MACHINE_SPECS: typeof import('../CapytorioData').CAPYTORIO_MACHINE_SPECS;
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE: typeof import('../CapytorioData').CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE;
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE: typeof import('../CapytorioData').CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE;
  CAPYTORIO_RECIPES: typeof import('../CapytorioData').CAPYTORIO_RECIPES;
  TECH_BY_ID: typeof import('../CapytorioData').TECH_BY_ID;
  ensureCapytorioCatalogLoaded: typeof import('../CapytorioData').ensureCapytorioCatalogLoaded;
  ensureLiveCapytorioLuaSync: typeof import('../CapytorioData').ensureLiveCapytorioLuaSync;
  getCapytorioItemMeta: typeof import('../CapytorioData').getCapytorioItemMeta;
  getCapytorioLuaCatalogInfo: typeof import('../CapytorioData').getCapytorioLuaCatalogInfo;
  subscribeCapytorioLuaChanges: typeof import('../CapytorioData').subscribeCapytorioLuaChanges;
  bakeCapytorioOrbitalPlanetMaps: typeof import('./CapytorioTerrainGen').bakeCapytorioOrbitalPlanetMaps;
  getCapytorioMapGenRevision: typeof import('./CapytorioTerrainGen').getCapytorioMapGenRevision;
  setActiveCapytorioPlanet: typeof import('./CapytorioTerrainGen').setActiveCapytorioPlanet;
  getActiveCapytorioPlanet: typeof import('./CapytorioTerrainGen').getActiveCapytorioPlanet;
  renderCapytorioPlanetPreviewRgba: typeof import('./CapytorioTerrainGen').renderCapytorioPlanetPreviewRgba;
  renderCapytorioPlanetPreviewRgbaAsync: typeof import('./CapytorioTerrainWorkerBridge').renderCapytorioPlanetPreviewRgbaAsync;
  CapytorioUniverseManager: typeof import('./CapytorioUniverseManager').CapytorioUniverseManager;
  CapytorioPlayController: typeof import('./CapytorioPlayController').CapytorioPlayController;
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
      import('./CapytorioRailNetwork'),
      import('./CapytorioRailPlanner'),
      import('./CapytorioVehicleSystem'),
      import('./CapytorioRailRenderer'),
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
      import('./CapytorioSpacePlatformEngine'),
      import('./CapytorioOrbitalLogistics'),
      import('./CapytorioSpacePlatformRenderer'),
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
  if (planetId === 'nauvis') return Promise.resolve(null);
  const existing = loadedPlanetTiers.get(planetId);
  if (existing) return Promise.resolve(existing);
  const pending = pendingPlanetTiers.get(planetId);
  if (pending) return pending;

  let loadPromise: Promise<CapytorioPlanetTier>;
  if (planetId === 'vulcanus') {
    loadPromise = Promise.all([
      import('./planets/vulcanus/CapytorioVulcanusKernel'),
      import('./planets/vulcanus/CapytorioVulcanusModels'),
    ]).then(([kMod, mMod]) => ({
      planetId: 'vulcanus',
      createKernel: () => new kMod.CapytorioVulcanusKernel(),
      createModelRegistry: () => mMod.createVulcanusModelRegistry(),
    }));
  } else if (planetId === 'fulgora') {
    loadPromise = Promise.all([
      import('./planets/fulgora/CapytorioFulgoraKernel'),
      import('./planets/fulgora/CapytorioFulgoraModels'),
    ]).then(([kMod, mMod]) => ({
      planetId: 'fulgora',
      createKernel: () => new kMod.CapytorioFulgoraKernel(),
      createModelRegistry: () => mMod.createFulgoraModelRegistry(),
    }));
  } else if (planetId === 'gleba') {
    loadPromise = Promise.all([
      import('./planets/gleba/CapytorioGlebaKernel'),
      import('./planets/gleba/CapytorioGlebaModels'),
    ]).then(([kMod, mMod]) => ({
      planetId: 'gleba',
      createKernel: () => new kMod.CapytorioGlebaKernel(),
      createModelRegistry: () => mMod.createGlebaModelRegistry(),
    }));
  } else {
    loadPromise = Promise.all([
      import('./planets/aquilo/CapytorioAquiloKernel'),
      import('./planets/aquilo/CapytorioAquiloModels'),
    ]).then(([kMod, mMod]) => ({
      planetId: 'aquilo',
      createKernel: () => new kMod.CapytorioAquiloKernel(),
      createModelRegistry: () => mMod.createAquiloModelRegistry(),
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
 * Loads Tier 0 (Starter Nauvis Core) immediately on Capytorio entry, keeping Capypedia,
 * Rails/Vehicles, Space Platforms, and the 4 Space Age alien planets lazily split until needed.
 */
export function loadCapytorioRuntime(): Promise<CapytorioRuntimeBundle> {
  if (loadedBundle) {
    return Promise.resolve(loadedBundle);
  }
  if (!pendingBundlePromise) {
    pendingBundlePromise = Promise.all([
      import('../CapytorioFactoryEngine'),
      import('../CapytorioMeshBuilder'),
      import('../CapytorioData'),
      import('./CapytorioPediaResolver'),
      import('./CapytorioTerrainGen'),
      import('./CapytorioUniverseManager'),
      import('./CapytorioPlayController'),
      import('./CapytorioSausageDogSystem'),
      import('./CapytorioSausageDogRenderer'),
      import('./CapytorioTerrainWorkerBridge'),
      import('./CapytorioTriggerTechs'),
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
              vulcanusKernel: loadedPlanetTiers.get('vulcanus')?.createKernel() as
                | CapytorioVulcanusKernelHandle
                | undefined,
              fulgoraKernel: loadedPlanetTiers.get('fulgora')?.createKernel() as
                | CapytorioFulgoraKernelHandle
                | undefined,
              glebaKernel: loadedPlanetTiers.get('gleba')?.createKernel() as
                | CapytorioGlebaKernelHandle
                | undefined,
              aquiloKernel: loadedPlanetTiers.get('aquilo')?.createKernel() as
                | CapytorioAquiloKernelHandle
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
              planetId === 'nauvis' || loadedPlanetTiers.has(planetId),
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
