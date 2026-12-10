/**
 * Public types-only boundary for the Capytorio subsystem (`@capytorio/index`).
 *
 * Strictly `export type` re-exports so importing types from `@capytorio/index`
 * introduces ZERO runtime dependencies on Three.js, Capytorio simulation code,
 * or lazy UI chunks during cold boot (Infinite Zoom / Forest Games).
 *
 * Runtime host entrypoints remain isolated to:
 * - `@capytorio/CapytorioStateGuard` (lightweight shared-core state guard & coordinate helpers)
 * - `@capytorio/CapytorioModuleLoader` (tiered lazy runtime loader)
 * - `@capytorio/CapytorioHostBridge` (typed host callback contract)
 * - Standalone lazy UI shims under `@capytorio/ui/*`
 */

export type { CapytorioHostBridge } from './CapytorioHostBridge';
export type { CapytorioRuntimeBundle } from './CapytorioModuleLoader';

export type {
  CapytorioDirection,
  CapytorioItemId,
  CapytorioLuaCatalogInfo,
  CapytorioMachineType,
  CapytorioRecipeId,
  CapytorioTechId,
} from './core/CapytorioData';
export type { SmartPipeDragSession } from './core/CapytorioSmartDragPlanner';
export type {
  ApplyCapytorioMapGenOptions,
  CapytorioMapGenConfig,
} from './core/CapytorioMapExchangeCodec';
export type {
  CapytorioRequiredTiersManifest,
  CapytorioSaveEnvelope,
  CapytorioSaveEnvelopeMeta,
  CapytorioSerializedBeltItem,
  CapytorioSerializedMachine,
  CapytorioSerializedSpilledItem,
  CapytorioSharedPlayerState,
  CapytorioSurfaceSnapshot,
  CapytorioUniverseMetadata,
} from './core/CapytorioSaveEnvelope';

export type {
  CapytorioClipboardToolState,
  CapytorioFactoryEngine,
  CapytorioInserterFilterMode,
  CapytorioSavedBlueprint,
  CapytorioSelectionShape,
  CapytorioSerializedState,
  CapytorioSplitterPriority,
  CapytorioStepCallbacks,
  CapytorioTileInspection,
  CapytorioUiSnapshot,
  SmartBeltDragSession,
  SmartUndergroundBeltDragSession,
  SmartUndergroundPipeDragSession,
} from './sim/CapytorioFactoryEngine';
export type { CapytorioPlayController } from './sim/CapytorioPlayController';
export type { CapytorioUniverseManager } from './sim/CapytorioUniverseManager';

export type { SmartPoleDragSession } from './networks/CapytorioElectricNetwork';

export type { Capytorio3DRenderer } from './render/CapytorioMeshBuilder';

export type {
  CapytorioMapSearchHighlight,
  CapytorioMapSearchPin,
  CapytorioMapSearchResponse,
} from './mapgen/CapytorioMapSearch';

export type {
  CapytorioSpaceLocationId,
  CapytorioSpaceRouteStop,
} from './space/CapytorioSpaceContracts';

export type {
  CapytorioAutopilotRunner,
  CapytorioAutopilotTutorialKind,
  CapytorioPlanetAutopilotTutorialKind,
  CapytorioSpaceShipAutopilotTutorialKind,
  PlanetTutorialHost,
  SpaceShipTutorialHost,
  StarterTutorialPlanetTelemetry,
  StarterTutorialSnapshot,
  StarterTutorialSpaceShipTelemetry,
  StarterTutorialSpeed,
} from './tutorial/CapytorioTutorialRunnerCore';

export type {
  CapytorioCraftGroupTab,
  CapytorioDrawerTab,
  CapytorioHudProps,
} from './ui/CapytorioHud';
