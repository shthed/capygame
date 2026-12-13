import {
  CAPYTORIO_MACHINE_SPECS,
  type CapytorioDirection,
  type CapytorioItemId,
} from "../core/CapytorioData";
import { resolveCapytorioPlaceableSpec } from "../core/CapytorioSimConstants";
import { resolveTransportMachineToolId } from "../core/CapytorioBeltTiers";
import type { CapytorioBotNetwork } from "../networks/CapytorioBotNetwork";
import type {
  CapytorioMachine,
  CapytorioMachineUndoSnapshot,
} from "../sim/CapytorioFactoryEngine";
import {
  analyzeBeltNetwork,
  analyzeBeltNetworkFromSeeds,
  countUpgradeableBeltsInNetwork,
  createEmptyBeltNetworkHighlight,
  findConnectedBeltForMachine,
  findAllConnectedBeltsForMachine,
  isBeltNetworkTransportMachine,
  mapTransportMachineToTierTool,
  resolveNetworkUpgradeTargetTier,
  type BeltBaseTierId,
} from "./CapytorioBeltNetworkAnalyzer";
import {
  planBeltRoute,
  resolveBeltEndpointSnap,
  suggestOptimalBeltNetworkGhosts,
} from "./CapytorioBeltPlanner";
import {
  analyzeBeltCleanupArea,
  isCleanupFindingActionable,
  isUnusedCleanupFindingKind,
  recomputeBeltCleanupSummary,
} from "./CapytorioBeltCleanupAnalyzer";
import type {
  BeltCleanupPreview,
  BeltCleanupSelectionArea,
  BeltEndpointSnap,
  BeltNetworkHighlightState,
  BeltNetworkInspectorSummary,
  BeltNetworkScope,
  BeltOptimizeStatus,
  BeltPlannerElbowBias,
  BeltPlannerEngineView,
  BeltPlannerMode,
  BeltPlannerTierMode,
  BeltPlannerUiSnapshot,
  BeltRoutePreview,
} from "./CapytorioBeltPlannerContracts";

export interface CapytorioBeltPlannerBridgeHost {
  readonly machines: Map<string, CapytorioMachine>;
  readonly freeBuildMode: boolean;
  readonly topologyRevision: number;
  inspectedKey: string | null;
  readonly botNetwork: CapytorioBotNetwork;
  bumpTopologyRevision(): void;
  getMachineAt(gx: number, gz: number): CapytorioMachine | undefined;
  findMachineById(id: number): CapytorioMachine | undefined;
  getMachineFootprint(m: CapytorioMachine): { width: number; height: number };
  canFootprintFit(
    gx: number,
    gz: number,
    width: number,
    height: number,
    ignoreMachine?: CapytorioMachine,
    allowWater?: boolean,
    allowReplaceBelts?: boolean,
    allowReplacePipes?: boolean
  ): boolean;
  getTunnelRole(m: CapytorioMachine): "input" | "output";
  getTunnelPartner(m: CapytorioMachine): CapytorioMachine | null;
  getPocketItemCount(item: CapytorioItemId): number;
  consumePocketItem(item: CapytorioItemId, count: number): boolean;
  getResourceAt: BeltPlannerEngineView["getResourceAt"];
  isTileWater(gx: number, gz: number): boolean;
  placeMachine(
    toolId: string,
    gx: number,
    gz: number,
    dir: CapytorioDirection
  ): { ok: boolean; reason?: string; machine?: CapytorioMachine };
  demolishAt(gx: number, gz: number, silent?: boolean): string | null;
  beginHistoryBatch(label: string): void;
  commitHistoryBatch(label?: string): void;
  snapshotMachineForUndo(m: CapytorioMachine): CapytorioMachineUndoSnapshot;
  recordHistoryDelta(
    label: string,
    gx: number,
    gz: number,
    before: CapytorioMachineUndoSnapshot | null,
    after: CapytorioMachineUndoSnapshot | null
  ): void;
  unregisterMachineOccupancy(m: CapytorioMachine): void;
  registerMachineOccupancy(m: CapytorioMachine): void;
  clearTransientBeltItemGlide(m: CapytorioMachine): void;
  markBeltTopologyDirtyForMachine(m: CapytorioMachine): void;
  markBeltTileExternallyMutated(m: CapytorioMachine): void;
}

export class CapytorioBeltPlannerBridge {
  public beltPlannerMode: BeltPlannerMode = "off";
  public beltNetworkScope: BeltNetworkScope = "connected";
  public beltNetworkFilterItemId: CapytorioItemId | null = null;
  public beltPlannerTierMode: BeltPlannerTierMode = "auto";
  public beltPlannerReplaceExisting = true;
  public beltPlannerGhostMode = false;
  public beltPlannerChainMode = false;
  public beltPlannerElbowBias: BeltPlannerElbowBias = "auto";
  public beltPlannerStartSnap: BeltEndpointSnap | null = null;
  public beltPlannerEndSnap: BeltEndpointSnap | null = null;
  public activeBeltRoutePreview: BeltRoutePreview | null = null;
  private beltRoutePreviewCacheKey = "";
  private beltRoutePreviewCacheResult: BeltRoutePreview | null = null;
  public activeBeltCleanupPreview: BeltCleanupPreview | null = null;
  public beltCleanupFixBroken = true;
  public beltCleanupRemoveUnused = true;
  public beltCleanupKeepBeltsWithItems = true;
  public beltCleanupPruneSpurs = false;
  public beltOptimizeCheckedClean = false;
  public tracedBeltMachineIds: number[] = [];
  public tracedForInspectedKey: string | null = null;
  private readonly tracedSourceBeltsScratch: CapytorioMachine[] = [];
  private cachedBeltNetworkHighlight: BeltNetworkHighlightState = createEmptyBeltNetworkHighlight();
  private cachedBeltNetworkSig = "";
  private beltPlannerEngineViewCache: BeltPlannerEngineView | null = null;

  constructor(private readonly host: CapytorioBeltPlannerBridgeHost) {}

  public hasConnectedBeltForMachine(m: CapytorioMachine): boolean {
    return findConnectedBeltForMachine(this.getBeltPlannerEngineView(), m) !== null;
  }

  public getBeltPlannerEngineView(): import('../belt/CapytorioBeltPlannerContracts').BeltPlannerEngineView {
    let view = this.beltPlannerEngineViewCache;
    if (!view) {
      const self = this;
      view = {
        get machines() {
          return self.host.machines;
        },
        get freeBuildMode() {
          return self.host.freeBuildMode;
        },
        get topologyRevision() {
          return self.host.topologyRevision;
        },
        getMachineAt: (gx, gz) => self.host.getMachineAt(gx, gz),
        getMachineFootprint: (m) => self.host.getMachineFootprint(m as CapytorioMachine),
        canFootprintFit: (gx, gz, w, h, ignoreIds, allowReplaceBelts, allowReplacePipes) => {
          const occ = self.host.getMachineAt(gx, gz);
          const ignoreM = occ && ignoreIds?.has(occ.id) ? occ : undefined;
          return self.host.canFootprintFit(
            gx,
            gz,
            w,
            h,
            ignoreM,
            false,
            Boolean(allowReplaceBelts),
            Boolean(allowReplacePipes)
          );
        },
        getTunnelRole: (m) => self.host.getTunnelRole(m as CapytorioMachine),
        getTunnelPartner: (m) => self.host.getTunnelPartner(m as CapytorioMachine),
        getPocketItemCount: (id) => self.host.getPocketItemCount(id),
        getResourceAt: (gx, gz) => self.host.getResourceAt(gx, gz),
        isTileWater: (gx, gz) => self.host.isTileWater(gx, gz),
      };
      this.beltPlannerEngineViewCache = view;
    }
    return view;
  }

  public invalidateBeltNetworkCache(): void {
    this.cachedBeltNetworkSig = '';
  }

  private computeInspectedBeltHighlightSignature(m: CapytorioMachine): string {
    return `${m.id}|${this.host.topologyRevision}|${this.beltNetworkScope}|${this.beltNetworkFilterItemId ?? ''}|${m.splitterFilterItem ?? ''}`;
  }

  /**
   * Returns the active Belt Network highlight state for the currently inspected belt,
   * underground belt, or splitter — or for ALL input & output belts traced from an inspected
   * Producer / Intermediary / Consumer machine (cached per topology/item signature).
   */
  public getActiveBeltNetworkHighlight(): BeltNetworkHighlightState {
    const inspected = this.host.inspectedKey ? this.host.machines.get(this.host.inspectedKey) : undefined;
    // Clear machine-sourced belt trace whenever the player inspects a different tile/entity
    if (this.tracedBeltMachineIds.length > 0 && this.tracedForInspectedKey !== this.host.inspectedKey) {
      this.tracedBeltMachineIds.length = 0;
      this.tracedForInspectedKey = null;
      this.invalidateBeltNetworkCache();
    }

    const sourceBelts = this.tracedSourceBeltsScratch;
    sourceBelts.length = 0;
    if (inspected && isBeltNetworkTransportMachine(inspected)) {
      sourceBelts.push(inspected);
    } else if (this.tracedBeltMachineIds.length > 0) {
      for (let i = 0; i < this.tracedBeltMachineIds.length; i++) {
        const traced = this.host.findMachineById(this.tracedBeltMachineIds[i]);
        if (traced && isBeltNetworkTransportMachine(traced)) {
          sourceBelts.push(traced);
        }
      }
      // Auto-rebind if Undo/Redo or belt replacement reassigned numeric machine IDs
      if (sourceBelts.length < this.tracedBeltMachineIds.length) {
        if (inspected) {
          const rebound = findAllConnectedBeltsForMachine(this.getBeltPlannerEngineView(), inspected);
          sourceBelts.length = 0;
          this.tracedBeltMachineIds.length = 0;
          for (let i = 0; i < rebound.length; i++) {
            const liveBelt = this.host.getMachineAt(rebound[i].gx, rebound[i].gz);
            if (liveBelt && isBeltNetworkTransportMachine(liveBelt)) {
              this.tracedBeltMachineIds.push(liveBelt.id);
              sourceBelts.push(liveBelt);
            }
          }
          if (sourceBelts.length === 0) {
            this.tracedForInspectedKey = null;
          }
        } else if (sourceBelts.length === 0) {
          this.tracedBeltMachineIds.length = 0;
          this.tracedForInspectedKey = null;
        }
      }
    }

    if (sourceBelts.length === 0) {
      if (this.cachedBeltNetworkHighlight.active) {
        this.cachedBeltNetworkHighlight = createEmptyBeltNetworkHighlight();
        this.cachedBeltNetworkSig = '';
      }
      return this.cachedBeltNetworkHighlight;
    }

    let sig: string;
    if (sourceBelts.length === 1) {
      sig = this.computeInspectedBeltHighlightSignature(sourceBelts[0]);
    } else {
      sig = '';
      for (let i = 0; i < sourceBelts.length; i++) {
        if (i > 0) sig += ';';
        sig += this.computeInspectedBeltHighlightSignature(sourceBelts[i]);
      }
    }
    if (sig === this.cachedBeltNetworkSig && this.cachedBeltNetworkHighlight.active) {
      return this.cachedBeltNetworkHighlight;
    }

    const view = this.getBeltPlannerEngineView();
    const next =
      sourceBelts.length === 1
        ? analyzeBeltNetwork(
            view,
            sourceBelts[0],
            this.beltNetworkScope,
            this.beltNetworkFilterItemId
          )
        : analyzeBeltNetworkFromSeeds(
            view,
            sourceBelts,
            this.beltNetworkScope,
            this.beltNetworkFilterItemId
          );
    // Keep filter synced if selected filter item is no longer present on the inspected belt(s)
    if (this.beltNetworkFilterItemId && next.filterItemId !== this.beltNetworkFilterItemId) {
      this.beltNetworkFilterItemId = next.filterItemId;
    }
    this.cachedBeltNetworkHighlight = next;
    this.cachedBeltNetworkSig = sig;
    return next;
  }

  public buildSummaryFromHighlightState(
    state: BeltNetworkHighlightState
  ): BeltNetworkInspectorSummary {
    let firstBrokenCoord: { gx: number; gz: number } | null = null;
    if (state.brokenMachineIds.length > 0) {
      const brokenId = state.brokenMachineIds[0];
      for (let i = 0; i < state.beltTiles.length; i++) {
        const bt = state.beltTiles[i];
        if (bt.machineId === brokenId) {
          firstBrokenCoord = { gx: bt.gx, gz: bt.gz };
          break;
        }
      }
    }
    return {
      ...state.counts,
      scope: state.scope,
      detectedItems: state.detectedItems,
      filterItemId: state.filterItemId,
      hasSuggestedOptimization:
        state.counts.brokenCount > 0 || state.beltMachineIds.length >= 4,
      firstBrokenCoord,
    };
  }

  public buildBeltNetworkInspectorSummaryFromActiveHighlight():
    | BeltNetworkInspectorSummary
    | undefined {
    const state = this.getActiveBeltNetworkHighlight();
    if (!state.active) return undefined;
    return this.buildSummaryFromHighlightState(state);
  }

  public buildBeltNetworkInspectorSummaryForMachine(
    machine: CapytorioMachine
  ): BeltNetworkInspectorSummary {
    const isCurrentlyInspected =
      this.host.inspectedKey !== null && this.host.machines.get(this.host.inspectedKey)?.id === machine.id;
    const state = isCurrentlyInspected
      ? this.getActiveBeltNetworkHighlight()
      : analyzeBeltNetwork(
          this.getBeltPlannerEngineView(),
          machine,
          this.beltNetworkScope,
          this.beltNetworkFilterItemId
        );
    return this.buildSummaryFromHighlightState(state);
  }

  /**
   * Highlights ALL input and output belt networks connected to the currently inspected Producer,
   * Intermediary, Consumer, or Inserter (toggles off cleanly if already tracing this machine).
   */
  public traceBeltNetworkFromInspectedMachine(): BeltNetworkHighlightState | null {
    const inspected = this.host.inspectedKey ? this.host.machines.get(this.host.inspectedKey) : undefined;
    if (!inspected) return null;
    if (this.tracedBeltMachineIds.length > 0 && this.tracedForInspectedKey === this.host.inspectedKey) {
      this.tracedBeltMachineIds = [];
      this.tracedForInspectedKey = null;
      this.invalidateBeltNetworkCache();
      return this.getActiveBeltNetworkHighlight();
    }
    const belts = findAllConnectedBeltsForMachine(this.getBeltPlannerEngineView(), inspected);
    if (belts.length === 0) return null;
    this.tracedBeltMachineIds = belts.map((b) => b.id);
    this.tracedForInspectedKey = this.host.inspectedKey;
    this.invalidateBeltNetworkCache();
    return this.getActiveBeltNetworkHighlight();
  }

  public setBeltPlannerMode(mode: BeltPlannerMode): void {
    this.beltPlannerMode = mode;
    this.beltOptimizeCheckedClean = false;
    this.invalidateBeltRoutePreviewCache();
    if (mode === 'off') {
      this.beltPlannerStartSnap = null;
      this.beltPlannerEndSnap = null;
      this.activeBeltRoutePreview = null;
      this.activeBeltCleanupPreview = null;
      return;
    }
    if (mode === 'route') {
      this.activeBeltCleanupPreview = null;
      if (this.activeBeltRoutePreview?.kind === 'optimize') {
        this.activeBeltRoutePreview = null;
      }
    } else if (mode === 'optimize') {
      this.activeBeltCleanupPreview = null;
      this.beltPlannerStartSnap = null;
      this.beltPlannerEndSnap = null;
      this.suggestOptimalBeltsForInspected();
    } else if (mode === 'cleanup') {
      this.beltPlannerStartSnap = null;
      this.beltPlannerEndSnap = null;
      this.activeBeltRoutePreview = null;
    }
  }

  public invalidateBeltRoutePreviewCache(): void {
    this.beltRoutePreviewCacheKey = '';
    this.beltRoutePreviewCacheResult = null;
  }

  public clearBeltPlannerPreviews(): void {
    this.beltPlannerStartSnap = null;
    this.beltPlannerEndSnap = null;
    this.activeBeltRoutePreview = null;
    this.activeBeltCleanupPreview = null;
    this.beltOptimizeCheckedClean = false;
    this.invalidateBeltRoutePreviewCache();
  }

  public resetBeltPlannerStart(): void {
    this.beltPlannerStartSnap = null;
    this.beltPlannerEndSnap = null;
    this.activeBeltRoutePreview = null;
    this.invalidateBeltRoutePreviewCache();
  }

  public setBeltNetworkScope(scope: BeltNetworkScope): BeltNetworkHighlightState {
    this.beltNetworkScope = scope;
    this.invalidateBeltNetworkCache();
    return this.getActiveBeltNetworkHighlight();
  }

  public setBeltNetworkFilterItem(itemId: CapytorioItemId | null): BeltNetworkHighlightState {
    this.beltNetworkFilterItemId = itemId;
    this.invalidateBeltNetworkCache();
    return this.getActiveBeltNetworkHighlight();
  }

  public setBeltPlannerOptions(patch: {
    tierMode?: BeltPlannerTierMode;
    replaceExisting?: boolean;
    ghostMode?: boolean;
    chainMode?: boolean;
    elbowBias?: BeltPlannerElbowBias;
    fixBroken?: boolean;
    removeUnused?: boolean;
    keepBeltsWithItems?: boolean;
    pruneDeadEndSpurs?: boolean;
  }): void {
    let routeChanged = false;
    let cleanupSummaryChanged = false;
    let cleanupReanalyze = false;

    if (patch.tierMode !== undefined && patch.tierMode !== this.beltPlannerTierMode) {
      this.beltPlannerTierMode = patch.tierMode;
      routeChanged = true;
    }
    if (
      patch.replaceExisting !== undefined &&
      patch.replaceExisting !== this.beltPlannerReplaceExisting
    ) {
      this.beltPlannerReplaceExisting = patch.replaceExisting;
      routeChanged = true;
    }
    if (patch.ghostMode !== undefined && patch.ghostMode !== this.beltPlannerGhostMode) {
      this.beltPlannerGhostMode = patch.ghostMode;
      routeChanged = true;
    }
    if (patch.chainMode !== undefined && patch.chainMode !== this.beltPlannerChainMode) {
      this.beltPlannerChainMode = patch.chainMode;
    }
    if (patch.elbowBias !== undefined && patch.elbowBias !== this.beltPlannerElbowBias) {
      this.beltPlannerElbowBias = patch.elbowBias;
      routeChanged = true;
    }
    if (patch.fixBroken !== undefined && patch.fixBroken !== this.beltCleanupFixBroken) {
      this.beltCleanupFixBroken = patch.fixBroken;
      cleanupSummaryChanged = true;
    }
    if (patch.removeUnused !== undefined && patch.removeUnused !== this.beltCleanupRemoveUnused) {
      this.beltCleanupRemoveUnused = patch.removeUnused;
      cleanupSummaryChanged = true;
    }
    if (
      patch.keepBeltsWithItems !== undefined &&
      patch.keepBeltsWithItems !== this.beltCleanupKeepBeltsWithItems
    ) {
      this.beltCleanupKeepBeltsWithItems = patch.keepBeltsWithItems;
      cleanupSummaryChanged = true;
    }
    if (
      patch.pruneDeadEndSpurs !== undefined &&
      patch.pruneDeadEndSpurs !== this.beltCleanupPruneSpurs
    ) {
      this.beltCleanupPruneSpurs = patch.pruneDeadEndSpurs;
      cleanupReanalyze = true;
    }

    if (routeChanged) {
      this.invalidateBeltRoutePreviewCache();
      if (this.activeBeltRoutePreview?.kind === 'optimize') {
        this.suggestOptimalBeltsForInspected();
      } else if (this.beltPlannerStartSnap && this.beltPlannerEndSnap) {
        this.activeBeltRoutePreview = planBeltRoute(
          this.getBeltPlannerEngineView(),
          this.beltPlannerStartSnap,
          this.beltPlannerEndSnap,
          {
            tierMode: this.beltPlannerTierMode,
            replaceExisting: this.beltPlannerReplaceExisting,
            forceGhost: this.beltPlannerGhostMode,
            elbowBias: this.beltPlannerElbowBias,
            locked: Boolean(this.activeBeltRoutePreview?.locked),
          }
        );
      }
    }

    if (cleanupReanalyze && this.activeBeltCleanupPreview) {
      this.activeBeltCleanupPreview = analyzeBeltCleanupArea(
        this.getBeltPlannerEngineView(),
        this.activeBeltCleanupPreview.area,
        {
          fixBroken: this.beltCleanupFixBroken,
          removeUnused: this.beltCleanupRemoveUnused,
          keepBeltsWithItems: this.beltCleanupKeepBeltsWithItems,
          pruneDeadEndSpurs: this.beltCleanupPruneSpurs,
        }
      );
    } else if (cleanupSummaryChanged && this.activeBeltCleanupPreview) {
      this.activeBeltCleanupPreview = {
        ...this.activeBeltCleanupPreview,
        fixBroken: this.beltCleanupFixBroken,
        removeUnused: this.beltCleanupRemoveUnused,
        keepBeltsWithItems: this.beltCleanupKeepBeltsWithItems,
        pruneDeadEndSpurs: this.beltCleanupPruneSpurs,
        summary: recomputeBeltCleanupSummary(
          this.activeBeltCleanupPreview.findings,
          this.beltCleanupFixBroken,
          this.beltCleanupRemoveUnused,
          this.beltCleanupKeepBeltsWithItems
        ),
      };
    }
  }

  public setBeltPlannerStartAt(gx: number, gz: number): BeltEndpointSnap {
    const snap = resolveBeltEndpointSnap(
      this.getBeltPlannerEngineView(),
      gx,
      gz,
      'start',
      this.beltPlannerEndSnap
    );
    this.beltPlannerStartSnap = snap;
    this.beltPlannerEndSnap = null;
    this.activeBeltRoutePreview = null;
    this.invalidateBeltRoutePreviewCache();
    return snap;
  }

  public previewBeltPlannerEndAt(
    gx: number,
    gz: number,
    forceGhost?: boolean,
    allowWhileLocked = false
  ): BeltRoutePreview | null {
    if (!this.beltPlannerStartSnap) return null;
    if (this.activeBeltRoutePreview?.locked && !allowWhileLocked) {
      return this.activeBeltRoutePreview;
    }
    const resolvedForceGhost = Boolean(forceGhost ?? this.beltPlannerGhostMode);
    const baseStart = this.beltPlannerStartSnap;
    const pocketSig = this.host.freeBuildMode
      ? 'free'
      : `${this.host.getPocketItemCount('transport_belt')},${this.host.getPocketItemCount('underground_belt')},${this.host.getPocketItemCount('fast_transport_belt')},${this.host.getPocketItemCount('fast_underground_belt')},${this.host.getPocketItemCount('express_transport_belt')},${this.host.getPocketItemCount('express_underground_belt')},${this.host.getPocketItemCount('turbo_transport_belt')},${this.host.getPocketItemCount('turbo_underground_belt')}`;
    const cacheKey = `${baseStart.gx},${baseStart.gz},${baseStart.dir ?? ''},${baseStart.sourceKind},${baseStart.sourceMachineId ?? ''},${baseStart.tierToolId ?? ''}|${gx},${gz}|${this.host.topologyRevision}|${this.beltPlannerTierMode}|${this.beltPlannerReplaceExisting ? 1 : 0}|${resolvedForceGhost ? 1 : 0}|${this.beltPlannerElbowBias}|${pocketSig}`;
    if (cacheKey === this.beltRoutePreviewCacheKey && this.beltRoutePreviewCacheResult) {
      this.beltPlannerEndSnap = this.beltRoutePreviewCacheResult.endSnap;
      this.activeBeltRoutePreview = this.beltRoutePreviewCacheResult;
      return this.beltRoutePreviewCacheResult;
    }
    const view = this.getBeltPlannerEngineView();
    // Re-resolve start snap if anchored on a machine so perimeter tile faces the hovered target
    const startSnap =
      baseStart.sourceKind === 'machine' && baseStart.sourceMachineId !== undefined
        ? this.resolveMachineSnapById(baseStart.sourceMachineId, 'start', { gx, gz }) ?? baseStart
        : baseStart;
    const endSnap = resolveBeltEndpointSnap(view, gx, gz, 'end', startSnap);
    this.beltPlannerEndSnap = endSnap;
    const preview = planBeltRoute(view, startSnap, endSnap, {
      tierMode: this.beltPlannerTierMode,
      replaceExisting: this.beltPlannerReplaceExisting,
      forceGhost: resolvedForceGhost,
      elbowBias: this.beltPlannerElbowBias,
      locked: false,
    });
    this.beltRoutePreviewCacheKey = cacheKey;
    this.beltRoutePreviewCacheResult = preview;
    this.activeBeltRoutePreview = preview;
    return preview;
  }

  public lockBeltPlannerEndAt(
    gx: number,
    gz: number,
    forceGhost?: boolean
  ): BeltRoutePreview | null {
    if (!this.beltPlannerStartSnap) return null;
    this.invalidateBeltRoutePreviewCache();
    const view = this.getBeltPlannerEngineView();
    const startSnap =
      this.beltPlannerStartSnap.sourceKind === 'machine' &&
      this.beltPlannerStartSnap.sourceMachineId !== undefined
        ? this.resolveMachineSnapById(this.beltPlannerStartSnap.sourceMachineId, 'start', { gx, gz }) ??
          this.beltPlannerStartSnap
        : this.beltPlannerStartSnap;
    this.beltPlannerStartSnap = startSnap;
    const endSnap = resolveBeltEndpointSnap(view, gx, gz, 'end', startSnap);
    this.beltPlannerEndSnap = endSnap;
    const preview = planBeltRoute(view, startSnap, endSnap, {
      tierMode: this.beltPlannerTierMode,
      replaceExisting: this.beltPlannerReplaceExisting,
      forceGhost: Boolean(forceGhost ?? this.beltPlannerGhostMode),
      elbowBias: this.beltPlannerElbowBias,
      locked: true,
    });
    this.activeBeltRoutePreview = preview;
    return preview;
  }

  private resolveMachineSnapById(
    machineId: number,
    role: 'start' | 'end',
    counterpart: { gx: number; gz: number }
  ): BeltEndpointSnap | null {
    const m = this.host.findMachineById(machineId);
    if (!m) return null;
    return resolveBeltEndpointSnap(
      this.getBeltPlannerEngineView(),
      m.gx,
      m.gz,
      role,
      counterpart
    );
  }

  public cycleBeltPlannerElbowBias(): BeltPlannerElbowBias {
    const next: BeltPlannerElbowBias =
      this.beltPlannerElbowBias === 'auto'
        ? 'x'
        : this.beltPlannerElbowBias === 'x'
          ? 'z'
          : 'auto';
    this.setBeltPlannerOptions({ elbowBias: next });
    return next;
  }

  public swapBeltPlannerEndpoints(): BeltRoutePreview | null {
    if (!this.beltPlannerStartSnap || !this.beltPlannerEndSnap) return null;
    this.invalidateBeltRoutePreviewCache();
    const prevStart = this.beltPlannerStartSnap;
    const prevEnd = this.beltPlannerEndSnap;
    this.beltPlannerStartSnap = { ...prevEnd, dir: null };
    this.beltPlannerEndSnap = { ...prevStart, dir: null };
    const preview = planBeltRoute(
      this.getBeltPlannerEngineView(),
      this.beltPlannerStartSnap,
      this.beltPlannerEndSnap,
      {
        tierMode: this.beltPlannerTierMode,
        replaceExisting: this.beltPlannerReplaceExisting,
        forceGhost: this.beltPlannerGhostMode,
        elbowBias: this.beltPlannerElbowBias,
        locked: true,
      }
    );
    this.activeBeltRoutePreview = preview;
    return preview;
  }

  public suggestOptimalBeltsForInspected(): BeltRoutePreview | null {
    const highlight = this.getActiveBeltNetworkHighlight();
    if (!highlight.active) {
      this.activeBeltRoutePreview = null;
      this.beltOptimizeCheckedClean = false;
      return null;
    }
    const suggestion = suggestOptimalBeltNetworkGhosts(
      this.getBeltPlannerEngineView(),
      highlight,
      {
        tierMode: this.beltPlannerTierMode,
        forceGhost: this.beltPlannerGhostMode,
      }
    );
    this.activeBeltRoutePreview = suggestion;
    this.beltOptimizeCheckedClean = suggestion === null;
    if (suggestion) {
      this.beltPlannerStartSnap = suggestion.startSnap;
      this.beltPlannerEndSnap = suggestion.endSnap;
    }
    return suggestion;
  }

  public startRerouteFromInspectedBelt(): BeltEndpointSnap | null {
    const inspected = this.host.inspectedKey ? this.host.machines.get(this.host.inspectedKey) : undefined;
    let source: CapytorioMachine | undefined;
    if (inspected && isBeltNetworkTransportMachine(inspected)) {
      source = inspected;
    } else if (this.tracedBeltMachineIds.length > 0) {
      source = this.host.findMachineById(this.tracedBeltMachineIds[0]);
    }
    if (!source || !isBeltNetworkTransportMachine(source)) return null;
    this.beltPlannerMode = 'route';
    this.activeBeltCleanupPreview = null;
    return this.setBeltPlannerStartAt(source.gx, source.gz);
  }

  public analyzeBeltCleanupInBox(
    gxA: number,
    gzA: number,
    gxB: number,
    gzB: number
  ): BeltCleanupPreview {
    const area: BeltCleanupSelectionArea = {
      kind: 'box',
      minGx: Math.min(Math.round(gxA), Math.round(gxB)),
      maxGx: Math.max(Math.round(gxA), Math.round(gxB)),
      minGz: Math.min(Math.round(gzA), Math.round(gzB)),
      maxGz: Math.max(Math.round(gzA), Math.round(gzB)),
    };
    const preview = analyzeBeltCleanupArea(this.getBeltPlannerEngineView(), area, {
      fixBroken: this.beltCleanupFixBroken,
      removeUnused: this.beltCleanupRemoveUnused,
      keepBeltsWithItems: this.beltCleanupKeepBeltsWithItems,
      pruneDeadEndSpurs: this.beltCleanupPruneSpurs,
    });
    this.activeBeltCleanupPreview = preview;
    return preview;
  }

  public analyzeBeltCleanupInPolygon(
    points: Array<{ gx: number; gz: number }>
  ): BeltCleanupPreview {
    const area: BeltCleanupSelectionArea = {
      kind: 'polygon',
      points: points.map((p) => ({ gx: p.gx, gz: p.gz })),
    };
    const preview = analyzeBeltCleanupArea(this.getBeltPlannerEngineView(), area, {
      fixBroken: this.beltCleanupFixBroken,
      removeUnused: this.beltCleanupRemoveUnused,
      keepBeltsWithItems: this.beltCleanupKeepBeltsWithItems,
      pruneDeadEndSpurs: this.beltCleanupPruneSpurs,
    });
    this.activeBeltCleanupPreview = preview;
    return preview;
  }

  /**
   * Scans every belt, underground belt, and splitter on the current surface in one click.
   */
  public analyzeBeltCleanupSurface(): BeltCleanupPreview {
    let minGx = Infinity;
    let maxGx = -Infinity;
    let minGz = Infinity;
    let maxGz = -Infinity;
    for (const m of this.host.machines.values()) {
      if (!isBeltNetworkTransportMachine(m)) continue;
      if (m.gx < minGx) minGx = m.gx;
      if (m.gx + 1 > maxGx) maxGx = m.gx + 1;
      if (m.gz < minGz) minGz = m.gz;
      if (m.gz + 1 > maxGz) maxGz = m.gz + 1;
    }
    if (!Number.isFinite(minGx)) {
      return this.analyzeBeltCleanupInBox(0, 0, 0, 0);
    }
    return this.analyzeBeltCleanupInBox(minGx, minGz, maxGx, maxGz);
  }

  private setMachineDirectionInPlaceForBeltRepair(
    m: CapytorioMachine,
    targetDir: CapytorioDirection
  ): boolean {
    if (m.dir === targetDir) return false;
    const beforeSnap = this.host.snapshotMachineForUndo(m);
    this.host.markBeltTopologyDirtyForMachine(m);
    this.host.unregisterMachineOccupancy(m);
    m.dir = targetDir;
    if (m.beltItems.length > 0) {
      this.host.clearTransientBeltItemGlide(m);
      this.host.markBeltTileExternallyMutated(m);
    }
    this.host.registerMachineOccupancy(m);
    this.host.markBeltTopologyDirtyForMachine(m);
    this.host.bumpTopologyRevision();
    const resolved = resolveCapytorioPlaceableSpec(m.variantItemId ?? m.type);
    this.host.recordHistoryDelta(
      `Repair ${resolved?.shortName ?? CAPYTORIO_MACHINE_SPECS[m.type].shortName}`,
      m.gx,
      m.gz,
      beforeSnap,
      this.host.snapshotMachineForUndo(m)
    );
    return true;
  }

  /**
   * Atomically commits the active Belt Planner route or suggested optimal replacement:
   * - Rescues all belt items + 100% refunds demolished belts into pocket (via `demolishAt`)
   * - Builds every planned belt/underground tile using pocket + refunded stock
   * - Falls back to visible `botNetwork.pendingGhosts` when short on stock or in Ghost Mode
   * - Wrapped in a single `Ctrl+Z` Undo batch.
   */
  public commitBeltPlannerPreview(forceGhostOverride?: boolean): {
    ok: boolean;
    placedCount: number;
    ghostCount: number;
    removedCount: number;
    rescuedItemCount: number;
    reason?: string;
  } {
    const preview = this.activeBeltRoutePreview;
    if (!preview || !preview.valid || preview.pieces.length === 0) {
      return {
        ok: false,
        placedCount: 0,
        ghostCount: 0,
        removedCount: 0,
        rescuedItemCount: 0,
        reason: preview?.reason ?? 'No valid belt route preview to apply',
      };
    }
    this.invalidateBeltRoutePreviewCache();

    const forceGhost = Boolean(forceGhostOverride || preview.forceGhost || this.beltPlannerGhostMode);
    let removedCount = 0;
    let rescuedItemCount = 0;
    let placedCount = 0;
    let ghostCount = 0;

    // Resolve machines scheduled for replacement before demolishing
    const toRemove: CapytorioMachine[] = [];
    if (preview.removeMachineIds.length > 0) {
      const idSet = new Set<number>(preview.removeMachineIds);
      for (const m of this.host.machines.values()) {
        if (idSet.has(m.id)) {
          toRemove.push(m);
        }
      }
    }

    const batchLabel =
      preview.kind === 'optimize' ? 'Optimize Belt Network' : 'Build Planned Belt Route';
    this.host.beginHistoryBatch(batchLabel);

    // 1. Demolish superseded belts/tunnels (100% refunds building + rescues all beltItems to pocket)
    if (!forceGhost) {
      for (let i = 0; i < toRemove.length; i++) {
        const rm = toRemove[i];
        for (let b = 0; b < rm.beltItems.length; b++) {
          rescuedItemCount += rm.beltItems[b].stackCount ?? 1;
        }
        if (this.host.demolishAt(rm.gx, rm.gz)) {
          removedCount++;
        }
      }
    }

    // 2. Place planned pieces (or queue visible construction ghosts if Ghost Mode / short on stock)
    for (let i = 0; i < preview.pieces.length; i++) {
      const piece = preview.pieces[i];
      const occ = this.host.getMachineAt(piece.gx, piece.gz);

      if (occ) {
        const curTool = (occ.variantItemId ??
          (occ.type === 'tunnel' ? 'underground_belt' : 'transport_belt')) as CapytorioItemId;
        if (curTool === piece.toolId && occ.dir === piece.dir) {
          continue;
        }
        if (forceGhost) {
          // In pure ghost mode, mark existing differing belt for deconstruction + queue replacement ghost
          if (occ.type === 'belt' || occ.type === 'tunnel') {
            occ.markedForDeconstruction = true;
            this.host.botNetwork.addConstructionGhost({
              gx: piece.gx,
              gz: piece.gz,
              toolId: piece.toolId,
              dir: piece.dir,
            });
            ghostCount++;
          }
          continue;
        }
        if (occ.type === 'belt' || occ.type === 'tunnel') {
          if (curTool === piece.toolId) {
            if (this.setMachineDirectionInPlaceForBeltRepair(occ, piece.dir)) {
              placedCount++;
            }
            continue;
          }
          for (let b = 0; b < occ.beltItems.length; b++) {
            rescuedItemCount += occ.beltItems[b].stackCount ?? 1;
          }
          if (this.host.demolishAt(occ.gx, occ.gz)) {
            removedCount++;
          }
        }
      }

      if (forceGhost) {
        this.host.botNetwork.addConstructionGhost({
          gx: piece.gx,
          gz: piece.gz,
          toolId: piece.toolId,
          dir: piece.dir,
        });
        ghostCount++;
        continue;
      }

      const hasStock = this.host.freeBuildMode || this.host.getPocketItemCount(piece.toolId) >= 1;
      if (hasStock) {
        const res = this.host.placeMachine(piece.toolId, piece.gx, piece.gz, piece.dir);
        if (res.ok) {
          placedCount++;
        } else {
          this.host.botNetwork.addConstructionGhost({
            gx: piece.gx,
            gz: piece.gz,
            toolId: piece.toolId,
            dir: piece.dir,
          });
          ghostCount++;
        }
      } else {
        this.host.botNetwork.addConstructionGhost({
          gx: piece.gx,
          gz: piece.gz,
          toolId: piece.toolId,
          dir: piece.dir,
        });
        ghostCount++;
      }
    }

    this.host.commitHistoryBatch(batchLabel);
    this.invalidateBeltNetworkCache();
    const committed = placedCount > 0 || ghostCount > 0 || removedCount > 0;
    const chainEndSnap =
      committed && this.beltPlannerChainMode && preview.kind === 'route' && preview.endSnap
        ? { ...preview.endSnap, dir: null }
        : null;
    this.activeBeltRoutePreview = null;
    this.beltPlannerStartSnap = chainEndSnap;
    this.beltPlannerEndSnap = null;
    if (preview.kind === 'optimize') {
      this.beltOptimizeCheckedClean = false;
    }

    return {
      ok: committed,
      placedCount,
      ghostCount,
      removedCount,
      rescuedItemCount,
    };
  }

  /**
   * Atomically upgrades all belts, underground belts, and splitters in the currently highlighted
   * belt network to `targetTierOverride` (or the resolved next tier) in a single `Ctrl+Z` Undo batch.
   * Preserves items on belts (rescued on tier swap), respects Ghost Mode / stock fallback, and 100% refunds old tiers.
   */
  public upgradeActiveBeltNetworkTier(
    targetTierOverride?: BeltBaseTierId,
    forceGhostOverride?: boolean
  ): {
    ok: boolean;
    upgradedCount: number;
    ghostCount: number;
    rescuedItemCount: number;
    targetTier: BeltBaseTierId | null;
    reason?: string;
  } {
    const highlight = this.getActiveBeltNetworkHighlight();
    if (!highlight.active || highlight.beltMachineIds.length === 0) {
      return {
        ok: false,
        upgradedCount: 0,
        ghostCount: 0,
        rescuedItemCount: 0,
        targetTier: null,
        reason: 'Inspect a belt network first to upgrade its tier',
      };
    }

    const view = this.getBeltPlannerEngineView();
    const targetTier =
      targetTierOverride ??
      resolveNetworkUpgradeTargetTier(view, highlight, this.beltPlannerTierMode);
    if (!targetTier) {
      return {
        ok: false,
        upgradedCount: 0,
        ghostCount: 0,
        rescuedItemCount: 0,
        targetTier: null,
        reason: 'Belt network is already at Turbo tier',
      };
    }

    const idSet = new Set<number>(highlight.beltMachineIds);
    const targets: CapytorioMachine[] = [];
    for (const m of this.host.machines.values()) {
      if (!idSet.has(m.id) || !isBeltNetworkTransportMachine(m)) continue;
      const desired = mapTransportMachineToTierTool(
        m.type as 'belt' | 'tunnel' | 'splitter',
        targetTier
      );
      const current = resolveTransportMachineToolId(m);
      if (current !== desired) {
        targets.push(m);
      }
    }

    if (targets.length === 0) {
      return {
        ok: false,
        upgradedCount: 0,
        ghostCount: 0,
        rescuedItemCount: 0,
        targetTier,
        reason: 'All belts in this network already match the selected tier',
      };
    }

    const forceGhost = Boolean(forceGhostOverride || this.beltPlannerGhostMode);
    const prevInspectedKey = this.host.inspectedKey;
    const prevTracedCoords: Array<{ gx: number; gz: number }> = [];
    for (let i = 0; i < this.tracedBeltMachineIds.length; i++) {
      const tm = this.host.findMachineById(this.tracedBeltMachineIds[i]);
      if (tm) prevTracedCoords.push({ gx: tm.gx, gz: tm.gz });
    }

    let upgradedCount = 0;
    let ghostCount = 0;
    let rescuedItemCount = 0;

    this.host.beginHistoryBatch('Upgrade Belt Network Tier');

    for (let i = 0; i < targets.length; i++) {
      const m = targets[i];
      const desired = mapTransportMachineToTierTool(
        m.type as 'belt' | 'tunnel' | 'splitter',
        targetTier
      );

      if (forceGhost) {
        m.markedForDeconstruction = true;
        this.host.botNetwork.addConstructionGhost({
          gx: m.gx,
          gz: m.gz,
          toolId: desired,
          dir: m.dir,
        });
        ghostCount++;
        continue;
      }

      const hasStock = this.host.freeBuildMode || this.host.getPocketItemCount(desired) >= 1;
      if (!hasStock) {
        m.markedForDeconstruction = true;
        this.host.botNetwork.addConstructionGhost({
          gx: m.gx,
          gz: m.gz,
          toolId: desired,
          dir: m.dir,
        });
        ghostCount++;
        continue;
      }

      // Preserve splitter config & belt items cleanly across upgrade
      const savedDir = m.dir;
      const savedGx = m.gx;
      const savedGz = m.gz;
      const savedBeltItems = m.beltItems.map((bi) => ({ ...bi }));
      const savedSplitterFilter = m.splitterFilterItem;
      const savedSplitterIn = m.splitterInputPriority;
      const savedSplitterOut = m.splitterOutputPriority;

      if (this.host.demolishAt(savedGx, savedGz)) {
        const placed = this.host.placeMachine(desired, savedGx, savedGz, savedDir);
        if (placed.ok) {
          const nextM = this.host.getMachineAt(savedGx, savedGz);
          if (nextM) {
            // Re-place rescued belt items from pocket onto the upgraded belt if still available
            for (let b = 0; b < savedBeltItems.length; b++) {
              const bi = savedBeltItems[b];
              const qty = bi.stackCount ?? 1;
              if (this.host.getPocketItemCount(bi.item) >= qty) {
                this.host.consumePocketItem(bi.item, qty);
                nextM.beltItems.push({ ...bi });
              } else {
                rescuedItemCount += qty;
              }
            }
            if (nextM.beltItems.length > 0) {
              this.host.markBeltTileExternallyMutated(nextM);
            }
            if (
              nextM.type === 'splitter' &&
              (savedSplitterFilter !== undefined ||
                savedSplitterIn !== undefined ||
                savedSplitterOut !== undefined)
            ) {
              const beforeSplitterSnap = this.host.snapshotMachineForUndo(nextM);
              if (savedSplitterFilter !== undefined) nextM.splitterFilterItem = savedSplitterFilter;
              if (savedSplitterIn !== undefined) nextM.splitterInputPriority = savedSplitterIn;
              if (savedSplitterOut !== undefined) nextM.splitterOutputPriority = savedSplitterOut;
              this.host.recordHistoryDelta(
                'Preserve Splitter Config',
                nextM.gx,
                nextM.gz,
                beforeSplitterSnap,
                this.host.snapshotMachineForUndo(nextM)
              );
            }
          }
          upgradedCount++;
        } else {
          for (let b = 0; b < savedBeltItems.length; b++) {
            rescuedItemCount += savedBeltItems[b].stackCount ?? 1;
          }
          this.host.botNetwork.addConstructionGhost({
            gx: savedGx,
            gz: savedGz,
            toolId: desired,
            dir: savedDir,
          });
          ghostCount++;
        }
      }
    }

    this.host.commitHistoryBatch('Upgrade Belt Network Tier');

    // Keep the player's inspector card and active 3D belt highlight anchored after upgrading
    if (prevInspectedKey && this.host.machines.has(prevInspectedKey)) {
      this.host.inspectedKey = prevInspectedKey;
    }
    if (prevTracedCoords.length > 0) {
      const nextTracedIds: number[] = [];
      for (let i = 0; i < prevTracedCoords.length; i++) {
        const upgradedTraced = this.host.getMachineAt(prevTracedCoords[i].gx, prevTracedCoords[i].gz);
        if (upgradedTraced && isBeltNetworkTransportMachine(upgradedTraced)) {
          nextTracedIds.push(upgradedTraced.id);
        }
      }
      this.tracedBeltMachineIds = nextTracedIds;
      this.tracedForInspectedKey = nextTracedIds.length > 0 ? this.host.inspectedKey : null;
    }

    this.invalidateBeltNetworkCache();
    this.activeBeltRoutePreview = null;

    return {
      ok: upgradedCount > 0 || ghostCount > 0,
      upgradedCount,
      ghostCount,
      rescuedItemCount,
      targetTier,
    };
  }

  /**
   * Atomically commits the active Area Belt Cleanup & Auto-Repair preview in a single Undo batch:
   * - Rotates misoriented / wrong-turn / reversed / unpaired-tunnel belts in-place (preserving items)
   * - Demolishes unused disconnected belts & optional spurs with 100% refund + item rescue (respecting `keepBeltsWithItems`)
   */
  public commitBeltCleanupPreview(): {
    ok: boolean;
    fixedCount: number;
    removedCount: number;
    rescuedItemCount: number;
    reason?: string;
  } {
    const preview = this.activeBeltCleanupPreview;
    if (!preview || !preview.active) {
      return {
        ok: false,
        fixedCount: 0,
        removedCount: 0,
        rescuedItemCount: 0,
        reason: 'No belt cleanup preview active',
      };
    }

    const actionable = preview.findings.filter((f) => isCleanupFindingActionable(f, preview));
    if (actionable.length === 0) {
      this.activeBeltCleanupPreview = null;
      return {
        ok: false,
        fixedCount: 0,
        removedCount: 0,
        rescuedItemCount: 0,
        reason: 'No actionable belt fixes or removals selected',
      };
    }

    const byId = new Map<number, CapytorioMachine>();
    for (const m of this.host.machines.values()) {
      byId.set(m.id, m);
    }

    let fixedCount = 0;
    let removedCount = 0;
    let rescuedItemCount = 0;

    this.host.beginHistoryBatch('Belt Cleanup & Auto-Repair');

    for (let i = 0; i < actionable.length; i++) {
      const f = actionable[i];
      const m = byId.get(f.machineId);
      if (!m) continue;
      if (isUnusedCleanupFindingKind(f.kind)) {
        for (let b = 0; b < m.beltItems.length; b++) {
          rescuedItemCount += m.beltItems[b].stackCount ?? 1;
        }
        if (this.host.demolishAt(m.gx, m.gz)) {
          removedCount++;
        }
      } else if (f.suggestedDir !== undefined) {
        if (this.setMachineDirectionInPlaceForBeltRepair(m, f.suggestedDir)) {
          fixedCount++;
        }
      }
    }

    this.host.commitHistoryBatch('Belt Cleanup & Auto-Repair');
    this.invalidateBeltNetworkCache();
    this.activeBeltCleanupPreview = null;

    return {
      ok: fixedCount > 0 || removedCount > 0,
      fixedCount,
      removedCount,
      rescuedItemCount,
    };
  }

  /**
   * Allows a player to directly click a pending belt/tunnel construction ghost to build it
   * immediately from pocket inventory (or Free Build Mode).
   */
  public materializeBeltGhostAt(gx: number, gz: number): boolean {
    const ghosts = this.host.botNetwork.pendingGhosts;
    for (let i = 0; i < ghosts.length; i++) {
      const g = ghosts[i];
      if (g.gx !== gx || g.gz !== gz) continue;
      const spec = resolveCapytorioPlaceableSpec(g.toolId);
      if (!spec || (spec.baseType !== 'belt' && spec.baseType !== 'tunnel' && spec.baseType !== 'splitter')) {
        continue;
      }
      if (!this.host.freeBuildMode && this.host.getPocketItemCount(g.toolId) < 1) {
        return false;
      }
      const occ = this.host.getMachineAt(gx, gz);
      if (occ && occ.markedForDeconstruction && (occ.type === 'belt' || occ.type === 'tunnel')) {
        this.host.demolishAt(gx, gz);
      }
      const res = this.host.placeMachine(g.toolId, g.gx, g.gz, g.dir);
      if (res.ok) {
        ghosts.splice(i, 1);
        this.invalidateBeltNetworkCache();
        return true;
      }
      return false;
    }
    return false;
  }

  public getBeltPlannerUiSnapshot(): BeltPlannerUiSnapshot {
    const rp = this.activeBeltRoutePreview;
    const cp = this.activeBeltCleanupPreview;
    const hl = this.getActiveBeltNetworkHighlight();
    const view = this.getBeltPlannerEngineView();
    const upgradeTargetTier = hl.active
      ? resolveNetworkUpgradeTargetTier(view, hl, this.beltPlannerTierMode)
      : null;
    const upgradeableNetworkCount = hl.active
      ? countUpgradeableBeltsInNetwork(view, hl, upgradeTargetTier)
      : 0;

    let optimizeStatus: BeltOptimizeStatus = 'idle';
    if (this.beltPlannerMode === 'optimize') {
      if (rp && rp.kind === 'optimize' && rp.valid && rp.pieces.length > 0) {
        optimizeStatus = 'suggested';
      } else if (!hl.active) {
        optimizeStatus = 'no_network';
      } else if (this.beltOptimizeCheckedClean) {
        optimizeStatus = 'clean';
      }
    }

    let routeTunnelCount = 0;
    if (rp) {
      for (let i = 0; i < rp.pieces.length; i++) {
        if (rp.pieces[i].isTunnel) routeTunnelCount++;
      }
    }
    return {
      mode: this.beltPlannerMode,
      tierMode: this.beltPlannerTierMode,
      replaceExisting: this.beltPlannerReplaceExisting,
      ghostMode: this.beltPlannerGhostMode,
      chainMode: this.beltPlannerChainMode,
      elbowBias: this.beltPlannerElbowBias,
      networkScope: this.beltNetworkScope,
      networkFilterItemId: this.beltNetworkFilterItemId,
      hasStartSnap: this.beltPlannerStartSnap !== null,
      startLabel: this.beltPlannerStartSnap?.label ?? null,
      endLabel: this.beltPlannerEndSnap?.label ?? null,
      hasRoutePreview: rp !== null,
      routePreviewKind: rp?.kind ?? null,
      routePreviewValid: rp?.valid ?? true,
      routePreviewLocked: Boolean(rp?.locked),
      routePreviewReason: rp?.reason ?? null,
      routePreviewIsGhost: Boolean(rp?.isGhostPlan),
      routePreviewAffordable: Boolean(rp?.affordable ?? true),
      routePieceCount: rp?.pieces.length ?? 0,
      routeTunnelCount,
      routeRemoveCount: rp?.removeMachineIds.length ?? 0,
      routeNetBelts: rp?.netBelts ?? 0,
      routeNetUndergrounds: rp?.netUndergrounds ?? 0,
      routeMissingBelts: rp?.missingBelts ?? 0,
      routeMissingUndergrounds: rp?.missingUndergrounds ?? 0,
      routeSavingsTiles: rp?.savingsTiles ?? 0,
      routeSavingsTurns: rp?.savingsTurns ?? 0,
      routeFixedBrokenCount: rp?.fixedBrokenCount ?? 0,
      optimizeStatus,
      activeNetworkBeltCount: hl.active ? hl.beltMachineIds.length : 0,
      upgradeableNetworkCount,
      upgradeTargetTier,
      hasCleanupPreview: cp !== null && cp.active,
      cleanupFixBroken: this.beltCleanupFixBroken,
      cleanupRemoveUnused: this.beltCleanupRemoveUnused,
      cleanupKeepBeltsWithItems: this.beltCleanupKeepBeltsWithItems,
      cleanupPruneSpurs: this.beltCleanupPruneSpurs,
      cleanupSummary: cp ? cp.summary : null,
    };
  }

}
