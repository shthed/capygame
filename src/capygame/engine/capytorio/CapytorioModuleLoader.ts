import type { CapytorioFactoryExtensions } from '../CapytorioFactoryEngine';
import type { CapytorioRailRendererHandle } from './CapytorioRailContracts';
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
  resolvePediaIdFromTileInspection: typeof import('../CapytorioPedia').resolvePediaIdFromTileInspection;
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
  createRailRenderer: () => CapytorioRailRendererHandle;
  createSausageDogRenderer: () => CapytorioSausageDogRendererHandle;
  createSpacePlatformEngine: () => CapytorioSpacePlatformEngineHandle;
  createSpacePlatformRenderer: () => CapytorioSpacePlatformRendererHandle;
  createOrbitalLogistics: () => CapytorioOrbitalLogisticsHandle;
  createTriggerTechs: () => CapytorioTriggerTechsHandle;
  createVulcanusKernel: () => CapytorioVulcanusKernelHandle;
  createVulcanusModelRegistry: () => CapytorioPlanetModelRegistry;
  createFulgoraKernel: () => CapytorioFulgoraKernelHandle;
  createFulgoraModelRegistry: () => CapytorioPlanetModelRegistry;
  createGlebaKernel: () => CapytorioGlebaKernelHandle;
  createGlebaModelRegistry: () => CapytorioPlanetModelRegistry;
  createAquiloKernel: () => CapytorioAquiloKernelHandle;
  createAquiloModelRegistry: () => CapytorioPlanetModelRegistry;
}

let loadedBundle: CapytorioRuntimeBundle | null = null;
let pendingBundlePromise: Promise<CapytorioRuntimeBundle> | null = null;

export function getLoadedCapytorioRuntime(): CapytorioRuntimeBundle | null {
  return loadedBundle;
}

export function loadCapytorioRuntime(): Promise<CapytorioRuntimeBundle> {
  if (loadedBundle) {
    return Promise.resolve(loadedBundle);
  }
  if (!pendingBundlePromise) {
    pendingBundlePromise = Promise.all([
      import('../CapytorioFactoryEngine'),
      import('../CapytorioMeshBuilder'),
      import('../CapytorioData'),
      import('../CapytorioPedia'),
      import('./CapytorioTerrainGen'),
      import('./CapytorioUniverseManager'),
      import('./CapytorioPlayController'),
      import('./CapytorioRailNetwork'),
      import('./CapytorioRailPlanner'),
      import('./CapytorioVehicleSystem'),
      import('./CapytorioRailRenderer'),
      import('./CapytorioSausageDogSystem'),
      import('./CapytorioSausageDogRenderer'),
      import('./CapytorioTerrainWorkerBridge'),
      import('./CapytorioSpacePlatformEngine'),
      import('./CapytorioOrbitalLogistics'),
      import('./CapytorioTriggerTechs'),
      import('./CapytorioSpacePlatformRenderer'),
      import('./planets/vulcanus/CapytorioVulcanusKernel'),
      import('./planets/vulcanus/CapytorioVulcanusModels'),
      import('./planets/fulgora/CapytorioFulgoraKernel'),
      import('./planets/fulgora/CapytorioFulgoraModels'),
      import('./planets/gleba/CapytorioGlebaKernel'),
      import('./planets/gleba/CapytorioGlebaModels'),
      import('./planets/aquilo/CapytorioAquiloKernel'),
      import('./planets/aquilo/CapytorioAquiloModels'),
    ])
      .then(
        async ([
          engineMod,
          meshMod,
          dataMod,
          pediaMod,
          terrainMod,
          universeMod,
          controllerMod,
          railNetMod,
          railPlannerMod,
          vehicleMod,
          railRendererMod,
          dogSysMod,
          dogRendererMod,
          terrainBridgeMod,
          spaceEngineMod,
          orbitalLogisticsMod,
          triggerTechsMod,
          spaceRendererMod,
          vulcanusKernelMod,
          vulcanusModelsMod,
          fulgoraKernelMod,
          fulgoraModelsMod,
          glebaKernelMod,
          glebaModelsMod,
          aquiloKernelMod,
          aquiloModelsMod,
        ]) => {
          await dataMod.ensureCapytorioCatalogLoaded();
          meshMod.registerCapytorioPlanetModelRegistry(
            vulcanusModelsMod.createVulcanusModelRegistry()
          );
          meshMod.registerCapytorioPlanetModelRegistry(
            fulgoraModelsMod.createFulgoraModelRegistry()
          );
          meshMod.registerCapytorioPlanetModelRegistry(
            glebaModelsMod.createGlebaModelRegistry()
          );
          meshMod.registerCapytorioPlanetModelRegistry(
            aquiloModelsMod.createAquiloModelRegistry()
          );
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
            resolvePediaIdFromTileInspection: pediaMod.resolvePediaIdFromTileInspection,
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
              railNetwork: new railNetMod.CapytorioRailNetwork(),
              railPlanner: new railPlannerMod.CapytorioRailPlanner(),
              vehicleSystem: new vehicleMod.CapytorioVehicleSystem(),
              sausageDogSystem: new dogSysMod.CapytorioSausageDogSystem(),
              spacePlatformEngine:
                sharedSpacePlatformEngine ?? new spaceEngineMod.CapytorioSpacePlatformEngine(),
              orbitalLogistics: new orbitalLogisticsMod.CapytorioOrbitalLogistics(),
              triggerTechs: new triggerTechsMod.CapytorioTriggerTechs(),
              vulcanusKernel: new vulcanusKernelMod.CapytorioVulcanusKernel(),
              fulgoraKernel: new fulgoraKernelMod.CapytorioFulgoraKernel(),
              glebaKernel: new glebaKernelMod.CapytorioGlebaKernel(),
              aquiloKernel: new aquiloKernelMod.CapytorioAquiloKernel(),
            }),
            createRailRenderer: () => new railRendererMod.CapytorioRailRenderer(),
            createSausageDogRenderer: () => new dogRendererMod.CapytorioSausageDogRenderer(),
            createSpacePlatformEngine: () => new spaceEngineMod.CapytorioSpacePlatformEngine(),
            createSpacePlatformRenderer: () =>
              new spaceRendererMod.CapytorioSpacePlatformRenderer(),
            createOrbitalLogistics: () => new orbitalLogisticsMod.CapytorioOrbitalLogistics(),
            createTriggerTechs: () => new triggerTechsMod.CapytorioTriggerTechs(),
            createVulcanusKernel: () => new vulcanusKernelMod.CapytorioVulcanusKernel(),
            createVulcanusModelRegistry: () => vulcanusModelsMod.createVulcanusModelRegistry(),
            createFulgoraKernel: () => new fulgoraKernelMod.CapytorioFulgoraKernel(),
            createFulgoraModelRegistry: () => fulgoraModelsMod.createFulgoraModelRegistry(),
            createGlebaKernel: () => new glebaKernelMod.CapytorioGlebaKernel(),
            createGlebaModelRegistry: () => glebaModelsMod.createGlebaModelRegistry(),
            createAquiloKernel: () => new aquiloKernelMod.CapytorioAquiloKernel(),
            createAquiloModelRegistry: () => aquiloModelsMod.createAquiloModelRegistry(),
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
