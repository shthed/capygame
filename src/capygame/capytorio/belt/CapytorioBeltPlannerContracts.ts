/**
 * Pure type-only contracts for the Capytorio Intelligent Belt Planner,
 * Belt Network Inspector Highlighter, Suggested Optimal Ghosts, and Area Cleanup / Auto-Repair tool.
 *
 * Zero runtime bytes, zero Three.js dependencies.
 */

import type {
  CapytorioDirection,
  CapytorioItemId,
  CapytorioMachineType,
  CapytorioRecipeId,
} from '../core/CapytorioData';

export type BeltPlannerMode = 'off' | 'route' | 'optimize' | 'cleanup';

export type BeltNetworkScope = 'connected' | 'all_map';

export type BeltNetworkMachineRole = 'producer' | 'intermediary' | 'consumer';

export type BeltPlannerTierMode =
  | 'auto'
  | 'transport_belt'
  | 'fast_transport_belt'
  | 'express_transport_belt'
  | 'turbo_transport_belt';

export type BeltPlannerElbowBias = 'auto' | 'x' | 'z';

export interface BeltNetworkTunnelLink {
  fromMachineId: number;
  toMachineId: number;
  fromGx: number;
  fromGz: number;
  toGx: number;
  toGz: number;
  dir: CapytorioDirection;
}

export interface BeltNetworkRoleMachine {
  id: number;
  gx: number;
  gz: number;
  width: number;
  height: number;
  type: CapytorioMachineType;
  variantItemId?: CapytorioItemId;
  role: BeltNetworkMachineRole;
  label: string;
}

export interface BeltNetworkCounts {
  belts: number;
  tunnels: number;
  splitters: number;
  producers: number;
  intermediaries: number;
  consumers: number;
  brokenCount: number;
}

export interface BeltNetworkHighlightState {
  active: boolean;
  scope: BeltNetworkScope;
  sourceMachineId: number | null;
  sourceGx: number;
  sourceGz: number;
  detectedItems: CapytorioItemId[];
  filterItemId: CapytorioItemId | null;
  beltMachineIds: number[];
  beltTiles: Array<{
    machineId: number;
    gx: number;
    gz: number;
    dir: CapytorioDirection;
    kind: 'belt' | 'tunnel' | 'splitter';
    isBroken?: boolean;
  }>;
  tunnelLinks: BeltNetworkTunnelLink[];
  roleMachines: BeltNetworkRoleMachine[];
  brokenMachineIds: number[];
  counts: BeltNetworkCounts;
}

export interface BeltNetworkInspectorSummary extends BeltNetworkCounts {
  scope: BeltNetworkScope;
  detectedItems: CapytorioItemId[];
  filterItemId: CapytorioItemId | null;
  hasSuggestedOptimization: boolean;
  firstBrokenCoord: { gx: number; gz: number } | null;
}

export interface BeltEndpointSnap {
  gx: number;
  gz: number;
  dir: CapytorioDirection | null;
  sourceKind: 'tile' | 'belt' | 'machine';
  sourceMachineId?: number;
  tierToolId?: CapytorioItemId;
  label: string;
}

export interface BeltPlannedPiece {
  gx: number;
  gz: number;
  toolId: CapytorioItemId;
  dir: CapytorioDirection;
  isTunnel: boolean;
  tunnelRole?: 'input' | 'output';
}

export interface BeltRoutePreview {
  kind: 'route' | 'optimize';
  valid: boolean;
  reason?: string;
  locked: boolean;
  startSnap: BeltEndpointSnap | null;
  endSnap: BeltEndpointSnap | null;
  tierToolId: CapytorioItemId;
  undergroundToolId: CapytorioItemId;
  replaceExisting: boolean;
  forceGhost: boolean;
  pieces: BeltPlannedPiece[];
  removeMachineIds: number[];
  removeTiles: Array<{ machineId: number; gx: number; gz: number }>;
  requiredBelts: number;
  requiredUndergrounds: number;
  refundedBelts: number;
  refundedUndergrounds: number;
  netBelts: number;
  netUndergrounds: number;
  missingBelts: number;
  missingUndergrounds: number;
  affordable: boolean;
  isGhostPlan: boolean;
  savingsTiles: number;
  savingsTurns: number;
  fixedBrokenCount: number;
  targetItemId?: CapytorioItemId | null;
}

export type BeltCleanupFindingKind =
  | 'unused_disconnected'
  | 'unused_spur'
  | 'wrong_direction'
  | 'broken_turn'
  | 'reversed_flow'
  | 'unpaired_tunnel';

export interface BeltCleanupFinding {
  machineId: number;
  gx: number;
  gz: number;
  kind: BeltCleanupFindingKind;
  currentDir: CapytorioDirection;
  suggestedDir?: CapytorioDirection;
  hasItems: boolean;
  itemCount: number;
  reason: string;
}

export type BeltCleanupSelectionArea =
  | {
      kind: 'box';
      minGx: number;
      maxGx: number;
      minGz: number;
      maxGz: number;
    }
  | {
      kind: 'polygon';
      points: Array<{ gx: number; gz: number }>;
    };

export interface BeltCleanupSummary {
  totalBroken: number;
  totalUnused: number;
  actionableFixes: number;
  actionableRemovals: number;
  protectedWithItems: number;
}

export interface BeltCleanupPreview {
  active: boolean;
  area: BeltCleanupSelectionArea;
  bounds: { minGx: number; maxGx: number; minGz: number; maxGz: number };
  findings: BeltCleanupFinding[];
  fixBroken: boolean;
  removeUnused: boolean;
  keepBeltsWithItems: boolean;
  pruneDeadEndSpurs: boolean;
  summary: BeltCleanupSummary;
}

export type BeltOptimizeStatus = 'idle' | 'suggested' | 'clean' | 'no_network';

export interface BeltPlannerUiSnapshot {
  mode: BeltPlannerMode;
  tierMode: BeltPlannerTierMode;
  replaceExisting: boolean;
  ghostMode: boolean;
  chainMode: boolean;
  elbowBias: BeltPlannerElbowBias;
  networkScope: BeltNetworkScope;
  networkFilterItemId: CapytorioItemId | null;
  hasStartSnap: boolean;
  startLabel: string | null;
  endLabel: string | null;
  hasRoutePreview: boolean;
  routePreviewKind: 'route' | 'optimize' | null;
  routePreviewValid: boolean;
  routePreviewLocked: boolean;
  routePreviewReason: string | null;
  routePreviewIsGhost: boolean;
  routePreviewAffordable: boolean;
  routePieceCount: number;
  routeTunnelCount: number;
  routeRemoveCount: number;
  routeNetBelts: number;
  routeNetUndergrounds: number;
  routeMissingBelts: number;
  routeMissingUndergrounds: number;
  routeSavingsTiles: number;
  routeSavingsTurns: number;
  routeFixedBrokenCount: number;
  optimizeStatus: BeltOptimizeStatus;
  activeNetworkBeltCount: number;
  upgradeableNetworkCount: number;
  upgradeTargetTier: Exclude<BeltPlannerTierMode, 'auto'> | null;
  hasCleanupPreview: boolean;
  cleanupFixBroken: boolean;
  cleanupRemoveUnused: boolean;
  cleanupKeepBeltsWithItems: boolean;
  cleanupPruneSpurs: boolean;
  cleanupSummary: BeltCleanupSummary | null;
}

/**
 * Minimal structural view of `CapytorioFactoryEngine` required by pure belt planner modules
 * so they remain 100% decoupled from engine internals and Three.js.
 */
export interface BeltPlannerMachineView {
  id: number;
  type: CapytorioMachineType;
  variantItemId?: CapytorioItemId;
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  flipped?: boolean;
  recipeId?: CapytorioRecipeId;
  splitterFilterItem?: CapytorioItemId | null;
  inserterFilters?: CapytorioItemId[];
  beltItems: Array<{ item: CapytorioItemId; lane?: 0 | 1; stackCount?: number }>;
  inputBuffer: Partial<Record<CapytorioItemId, number>>;
  outputBuffer: Partial<Record<CapytorioItemId, number>>;
}

export interface BeltPlannerEngineView {
  readonly machines: ReadonlyMap<string, BeltPlannerMachineView>;
  readonly freeBuildMode: boolean;
  readonly topologyRevision: number;
  getMachineAt(gx: number, gz: number): BeltPlannerMachineView | undefined;
  getMachineFootprint(m: BeltPlannerMachineView): { width: number; height: number };
  canFootprintFit(
    gx: number,
    gz: number,
    width: number,
    height: number,
    ignoreMachineIds?: ReadonlySet<number>,
    allowReplaceBelts?: boolean,
    allowReplacePipes?: boolean
  ): boolean;
  getTunnelRole(m: BeltPlannerMachineView): 'input' | 'output';
  getTunnelPartner(m: BeltPlannerMachineView): BeltPlannerMachineView | null;
  getPocketItemCount(id: CapytorioItemId): number;
  getResourceAt(gx: number, gz: number): { resource: CapytorioItemId; remaining?: number } | null;
  isTileWater?(gx: number, gz: number): boolean;
}
