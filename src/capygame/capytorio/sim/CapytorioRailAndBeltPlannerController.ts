/**
 * Rail Planner, Ghost Rail Manager, and Intelligent Belt Planner controller façade
 * extracted from CapytorioPlayController.
 */
import * as THREE from 'three';
import { AudioService } from '../../services/AudioService';
import type {
  BeltNetworkScope,
  BeltPlannerElbowBias,
  BeltPlannerMode,
  BeltPlannerTierMode,
} from '../belt/CapytorioBeltPlannerContracts';
import type { CapytorioDirection, CapytorioItemId } from '../core/CapytorioData';
import { resolveBeltTierSpecById } from '../core/CapytorioBeltTiers';
import type {
  CapytorioRailPlannerContext,
  CapytorioRailPlannerPreview,
} from '../rail/CapytorioRailContracts';
import {
  CAPYTORIO_TILE_SIZE_CONST as CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X_CONST as CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z_CONST as CAPYTORIO_WORLD_ORIGIN_Z,
  capytorioGridToWorldXLite as capytorioGridToWorldX,
  capytorioGridToWorldZLite as capytorioGridToWorldZ,
  worldToCapytorioGridXLite as worldToCapytorioGridX,
  worldToCapytorioGridZLite as worldToCapytorioGridZ,
} from '../CapytorioStateGuard';
import type { CapytorioHostBridge } from '../CapytorioHostBridge';

export interface RailPlannerAnchorState {
  gx: number;
  gz: number;
  dir16: number;
  elevated: boolean;
}

export interface SmartRailDragOriginState {
  gx: number;
  gz: number;
  moved: boolean;
  forceGhost: boolean;
  lastEndGx: number;
  lastEndGz: number;
  targetDir16: number | null;
  anchoredDir16?: number;
  anchoredElevated?: boolean;
  startedOnArrow?: boolean;
  anchoredClickCommit?: boolean;
}

export interface LockedRailGhostOriginState {
  mode: 'single' | 'drag' | 'anchored';
  startGx: number;
  startGz: number;
  endGx: number;
  endGz: number;
  forceGhost: boolean;
  anchoredDir16?: number;
  anchoredElevated?: boolean;
}

export interface CapytorioRailAndBeltPlannerHost {
  readonly host: CapytorioHostBridge;
  railPlannerAnchor: RailPlannerAnchorState | null;
  railGhostModeEnabled: boolean;
  activeSmartRailDragOrigin: SmartRailDragOriginState | null;
  lockedRailGhostOrigin: LockedRailGhostOriginState | null;
  raycastCapytorioGridFloat(ndcX: number, ndcY: number): { gx: number; gz: number; fGx: number; fGz: number } | null;
}

export class CapytorioRailAndBeltPlannerController {
  constructor(private readonly ctrl: CapytorioRailAndBeltPlannerHost) {}

  public buildRailPlannerContext(): CapytorioRailPlannerContext | null {
    const engine = this.ctrl.host.capytorioEngine;
    if (!engine?.railNetwork) return null;
    return {
      railNetwork: engine.railNetwork,
      elevatedRailUnlocked: engine.freeBuildMode || engine.unlockedTechs.has('elevated_rail'),
      freeBuildMode: engine.freeBuildMode,
      isTileBlockedGround: (gx: number, gz: number) =>
        Boolean(engine.getMachineAt(gx, gz)) ||
        engine.isTileWaterBlockedForPlacement(gx, gz, 'rail') ||
        engine.hasCliffAt(gx, gz),
      isTileWater: (gx: number, gz: number) => engine.isTileWaterBlockedForPlacement(gx, gz, 'rail'),
      getPocketItemCount: (itemId: CapytorioItemId) => engine.getPocketItemCount(itemId),
    };
  }

  public setRailPlannerAnchor(
    anchor: { gx: number; gz: number; dir16: number; elevated: boolean } | null
  ): void {
    this.ctrl.railPlannerAnchor = anchor;
    if (this.ctrl.host.capytorioEngine) {
      this.ctrl.host.capytorioEngine.activeRailPlannerAnchor = anchor;
    }
  }

  public chainRailPlannerAnchorFromPreview(preview: CapytorioRailPlannerPreview): void {
    if (preview.endGx !== undefined && preview.endGz !== undefined && preview.endDir16 !== undefined) {
      this.setRailPlannerAnchor({
        gx: preview.endGx,
        gz: preview.endGz,
        dir16: preview.endDir16,
        elevated: Boolean(preview.endElevated),
      });
      if (this.ctrl.host.capytorioEngine) {
        this.ctrl.host.capytorioEngine.railDir16 = preview.endDir16;
        this.ctrl.host.capytorioEngine.railElevatedLayer = Boolean(preview.endElevated);
      }
    } else {
      this.setRailPlannerAnchor(null);
    }
  }

  public refreshRailPlannerPreview(targetGx: number, targetGz: number): void {
    const engine = this.ctrl.host.capytorioEngine;
    const hadPreview = Boolean(engine?.activeRailPlannerPreview);
    if (!engine?.railPlanner || !this.ctrl.railPlannerAnchor) {
      if (engine) {
        engine.activeRailPlannerPreview = null;
        if (hadPreview) this.ctrl.host.emitCapytorioSnapshot();
      }
      return;
    }
    const ctx = this.buildRailPlannerContext();
    if (!ctx) {
      engine.activeRailPlannerPreview = null;
      if (hadPreview) this.ctrl.host.emitCapytorioSnapshot();
      return;
    }
    const planned = engine.railPlanner.planPath(
      this.ctrl.railPlannerAnchor,
      {
        gx: targetGx,
        gz: targetGz,
        dir16: engine.railDir16,
        elevated: engine.railElevatedLayer && engine.isElevatedRailsUnlocked(),
      },
      ctx
    );
    engine.activeRailPlannerPreview = engine.evaluateRailPreviewAffordability(
      planned,
      this.ctrl.railGhostModeEnabled
    );
    if ((engine.activeRailPlannerPreview !== null) !== hadPreview) {
      this.ctrl.host.emitCapytorioSnapshot();
    }
  }

  private commitActiveRailPlannerPreview(): { placedCount: number } {
    const engine = this.ctrl.host.capytorioEngine;
    const preview = engine?.activeRailPlannerPreview;
    const rn = engine?.railNetwork;
    if (!engine || !preview || !preview.valid || !rn) {
      return { placedCount: 0 };
    }
    let placedCount = 0;
    engine.beginHistoryBatch('Build Rail Path');
    for (let i = 0; i < preview.supports.length; i++) {
      const s = preview.supports[i];
      if (!engine.freeBuildMode && engine.getPocketItemCount('rail_support') < 1) continue;
      const sup = rn.placeSupport(s.gx, s.gz);
      if (sup) {
        const consumedPocket = !engine.freeBuildMode;
        if (consumedPocket) engine.consumePocketItem('rail_support', 1);
        engine.recordRailHistoryDelta('Build Rail Path', {
          entityKind: 'support',
          action: 'place',
          gx: sup.gx,
          gz: sup.gz,
          dir16: sup.dir16 ?? 0,
          elevated: false,
          consumedPocket,
        });
        placedCount++;
      }
    }
    for (let i = 0; i < preview.ramps.length; i++) {
      const r = preview.ramps[i];
      if (!engine.freeBuildMode && engine.getPocketItemCount('rail_ramp') < 1) continue;
      const ramp = rn.placeRamp(r.gx, r.gz, r.dir16);
      if (ramp) {
        const consumedPocket = !engine.freeBuildMode;
        if (consumedPocket) engine.consumePocketItem('rail_ramp', 1);
        engine.recordRailHistoryDelta('Build Rail Path', {
          entityKind: 'ramp',
          action: 'place',
          gx: ramp.gx,
          gz: ramp.gz,
          dir16: ramp.dir16,
          elevated: false,
          consumedPocket,
        });
        placedCount++;
      }
    }
    for (let i = 0; i < preview.pieces.length; i++) {
      const p = preview.pieces[i];
      if (rn.hasEquivalentSegment(p.gx, p.gz, p.dir16, p.elevated, p.curveEndDir16)) {
        continue;
      }
      const pieceCost = p.railCost ?? rn.getRailItemCostForKind(p.kind);
      if (!engine.freeBuildMode && engine.getPocketItemCount('rail') < pieceCost) continue;
      const seg = rn.placeRail(p.gx, p.gz, p.dir16, p.elevated, p.kind, p.curveEndDir16);
      if (seg) {
        const consumedPocket = !engine.freeBuildMode;
        if (consumedPocket) engine.consumePocketItem('rail', pieceCost);
        engine.recordRailHistoryDelta('Build Rail Path', {
          entityKind: 'rail',
          action: 'place',
          gx: seg.gx,
          gz: seg.gz,
          dir16: seg.dir16,
          elevated: seg.elevated,
          railKind: seg.kind,
          ...(seg.curveEndDir16 !== undefined ? { curveEndDir16: seg.curveEndDir16 } : {}),
          railCost: pieceCost,
          consumedPocket,
        });
        placedCount++;
      }
    }
    engine.commitHistoryBatch();
    if (preview.pieces.length > 0) {
      this.chainRailPlannerAnchorFromPreview(preview);
    } else {
      this.setRailPlannerAnchor(null);
    }
    engine.activeRailPlannerPreview = null;
    if (placedCount > 0) {
      engine.topologyRevision++;
    } else {
      this.ctrl.host.emitCapytorioSnapshot();
    }
    return { placedCount };
  }

  public refreshSmartRailDragPreview(): void {
    const engine = this.ctrl.host.capytorioEngine;
    const origin = this.ctrl.activeSmartRailDragOrigin;
    if (!engine?.railPlanner || !engine.railNetwork || !origin) {
      if (engine) engine.activeRailPlannerPreview = null;
      return;
    }
    const ctx = this.buildRailPlannerContext();
    if (!ctx) {
      engine.activeRailPlannerPreview = null;
      return;
    }
    const elevated = engine.railElevatedLayer && engine.isElevatedRailsUnlocked();
    const forceGhost = Boolean(origin.forceGhost || this.ctrl.railGhostModeEnabled);

    if (origin.anchoredDir16 !== undefined && (origin.anchoredClickCommit || origin.moved)) {
      const planned = engine.railPlanner.planPath(
        {
          gx: origin.gx,
          gz: origin.gz,
          dir16: origin.anchoredDir16,
          elevated: Boolean(origin.anchoredElevated),
        },
        {
          gx: origin.lastEndGx,
          gz: origin.lastEndGz,
          ...(origin.targetDir16 !== null ? { dir16: origin.targetDir16 } : {}),
          elevated,
        },
        {
          ...ctx,
          autoInferStartHeading: false,
        }
      );
      engine.activeRailPlannerPreview = engine.evaluateRailPreviewAffordability(planned, forceGhost);
      return;
    }

    if (origin.startedOnArrow && !origin.moved) {
      engine.activeRailPlannerPreview = null;
      return;
    }

    if (!origin.moved || (origin.gx === origin.lastEndGx && origin.gz === origin.lastEndGz)) {
      const preview = engine.railPlanner.planSinglePiece(
        origin.gx,
        origin.gz,
        origin.targetDir16 ?? engine.railDir16,
        elevated,
        ctx
      );
      engine.activeRailPlannerPreview = engine.evaluateRailPreviewAffordability(
        preview,
        forceGhost
      );
      return;
    }

    const planned = engine.railPlanner.planPath(
      {
        gx: origin.gx,
        gz: origin.gz,
        dir16: engine.railDir16,
        elevated,
      },
      {
        gx: origin.lastEndGx,
        gz: origin.lastEndGz,
        ...(origin.targetDir16 !== null ? { dir16: origin.targetDir16 } : {}),
        elevated,
      },
      {
        ...ctx,
        autoInferStartHeading: true,
      }
    );
    engine.activeRailPlannerPreview = engine.evaluateRailPreviewAffordability(planned, forceGhost);
  }

  public refreshLockedRailGhostPreview(): void {
    const engine = this.ctrl.host.capytorioEngine;
    const locked = this.ctrl.lockedRailGhostOrigin;
    if (!engine?.railPlanner || !engine.railNetwork || !locked) {
      if (engine) {
        engine.railGhostLocked = false;
        engine.railGhostLockedTarget = null;
        engine.activeRailPlannerPreview = null;
      }
      return;
    }
    const ctx = this.buildRailPlannerContext();
    if (!ctx) {
      engine.activeRailPlannerPreview = null;
      return;
    }
    const elevated = engine.railElevatedLayer && engine.isElevatedRailsUnlocked();
    const forceGhost = Boolean(locked.forceGhost || this.ctrl.railGhostModeEnabled);

    let planned: CapytorioRailPlannerPreview;
    if (locked.mode === 'single') {
      planned = engine.railPlanner.planSinglePiece(
        locked.endGx,
        locked.endGz,
        engine.railDir16,
        elevated,
        ctx
      );
    } else if (locked.mode === 'anchored' && locked.anchoredDir16 !== undefined) {
      planned = engine.railPlanner.planPath(
        {
          gx: locked.startGx,
          gz: locked.startGz,
          dir16: locked.anchoredDir16,
          elevated: Boolean(locked.anchoredElevated),
        },
        {
          gx: locked.endGx,
          gz: locked.endGz,
          dir16: engine.railDir16,
          elevated,
        },
        {
          ...ctx,
          autoInferStartHeading: false,
        }
      );
    } else {
      planned = engine.railPlanner.planPath(
        {
          gx: locked.startGx,
          gz: locked.startGz,
          dir16: engine.railDir16,
          elevated,
        },
        {
          gx: locked.endGx,
          gz: locked.endGz,
          dir16: engine.railDir16,
          elevated,
        },
        {
          ...ctx,
          autoInferStartHeading: true,
        }
      );
    }

    const evaluated = engine.evaluateRailPreviewAffordability(planned, forceGhost);
    evaluated.locked = true;
    engine.activeRailPlannerPreview = evaluated;
    engine.railGhostLocked = true;
    engine.railGhostLockedTarget = {
      gx: evaluated.endGx ?? locked.endGx,
      gz: evaluated.endGz ?? locked.endGz,
    };
  }

  public confirmCapytorioRailGhost(): {
    ok: boolean;
    placedCount: number;
    isGhost: boolean;
    message: string;
  } {
    const engine = this.ctrl.host.capytorioEngine;
    const rn = engine?.railNetwork;
    if (!engine || !rn) {
      return { ok: false, placedCount: 0, isGhost: false, message: 'Rail network unavailable' };
    }
    if (engine.railGhostLocked && this.ctrl.lockedRailGhostOrigin && !engine.activeRailPlannerPreview) {
      this.refreshLockedRailGhostPreview();
    }
    const preview = engine.activeRailPlannerPreview;
    if (!preview) {
      return { ok: false, placedCount: 0, isGhost: false, message: 'Position a ghost rail first' };
    }
    if (!preview.valid) {
      AudioService.playCapytorioUiClick('alt_off');
      return {
        ok: false,
        placedCount: 0,
        isGhost: false,
        message: preview.reason ?? 'Cannot build rail at this position',
      };
    }

    const endGx = preview.endGx ?? engine.railGhostLockedTarget?.gx ?? engine.hoveredGx;
    const endGz = preview.endGz ?? engine.railGhostLockedTarget?.gz ?? engine.hoveredGz;
    const shouldCommitGhost = Boolean(
      this.ctrl.railGhostModeEnabled || preview.isGhostPlan || preview.affordable === false
    );

    engine.railGhostLocked = false;
    engine.railGhostLockedTarget = null;
    this.ctrl.lockedRailGhostOrigin = null;

    if (shouldCommitGhost) {
      const added = rn.commitPlannerPreviewAsGhosts(preview);
      this.chainRailPlannerAnchorFromPreview(preview);
      engine.activeRailPlannerPreview = null;
      if (added > 0) {
        this.ctrl.host.pauseCapytorioStarterTutorialByInput();
        AudioService.playCapytorioPlace('chest', true);
        this.ctrl.host.vfxEngine?.emitBurst(
          capytorioGridToWorldX(endGx),
          0.55,
          capytorioGridToWorldZ(endGz),
          'citrus_burst',
          6,
          0x60a5fa
        );
        engine.topologyRevision++;
        this.ctrl.host.markCapytorioDirty();
        this.ctrl.host.emitTelemetry();
      } else {
        this.ctrl.host.emitCapytorioSnapshot();
      }
      return {
        ok: added > 0,
        placedCount: added,
        isGhost: true,
        message:
          added > 0
            ? `Placed ${added} rail ghost${added === 1 ? '' : 's'} for bots — click next tile or [Esc] to finish`
            : 'Rail ghosts already present here',
      };
    }

    const commitRes = this.commitActiveRailPlannerPreview();
    if (commitRes.placedCount > 0) {
      this.ctrl.host.pauseCapytorioStarterTutorialByInput();
      AudioService.playCapytorioPlace('chest', true);
      this.ctrl.host.vfxEngine?.emitBurst(
        capytorioGridToWorldX(endGx),
        0.55,
        capytorioGridToWorldZ(endGz),
        'citrus_burst',
        6,
        0x38bdf8
      );
      this.ctrl.host.markCapytorioDirty();
      this.ctrl.host.emitTelemetry();
    } else {
      this.ctrl.host.emitCapytorioSnapshot();
    }
    return {
      ok: commitRes.placedCount > 0,
      placedCount: commitRes.placedCount,
      isGhost: false,
      message:
        commitRes.placedCount > 0
          ? `Built ${commitRes.placedCount} rail piece${commitRes.placedCount === 1 ? '' : 's'} — click next tile or [Esc] to finish`
          : 'Rail already exists at this position',
    };
  }

  public toggleRailElevatedLayer(): boolean {
    const engine = this.ctrl.host.capytorioEngine;
    if (!engine) return false;
    engine.railElevatedLayer = !engine.railElevatedLayer;
    if (engine.railGhostLocked && this.ctrl.lockedRailGhostOrigin) {
      this.refreshLockedRailGhostPreview();
    } else if (this.ctrl.activeSmartRailDragOrigin) {
      this.refreshSmartRailDragPreview();
    } else if (this.ctrl.railPlannerAnchor) {
      this.refreshRailPlannerPreview(engine.hoveredGx, engine.hoveredGz);
    }
    AudioService.playCapytorioUiClick('tool');
    this.ctrl.host.emitCapytorioSnapshot();
    return engine.railElevatedLayer;
  }

  public toggleCapytorioRailGhostMode(): boolean {
    this.ctrl.railGhostModeEnabled = !this.ctrl.railGhostModeEnabled;
    if (this.ctrl.host.capytorioEngine?.railGhostLocked && this.ctrl.lockedRailGhostOrigin) {
      this.refreshLockedRailGhostPreview();
    } else if (this.ctrl.activeSmartRailDragOrigin) {
      this.refreshSmartRailDragPreview();
    } else if (this.ctrl.railPlannerAnchor && this.ctrl.host.capytorioEngine) {
      this.refreshRailPlannerPreview(
        this.ctrl.host.capytorioEngine.hoveredGx,
        this.ctrl.host.capytorioEngine.hoveredGz
      );
    }
    AudioService.playCapytorioUiClick('tool');
    this.ctrl.host.emitCapytorioSnapshot();
    return this.ctrl.railGhostModeEnabled;
  }

  public rotateCapytorioRailPlannerTarget(ccw: boolean = false): number | null {
    const engine = this.ctrl.host.capytorioEngine;
    if (!engine) return null;
    if (
      !engine.railGhostLocked &&
      !this.ctrl.activeSmartRailDragOrigin &&
      !this.ctrl.railPlannerAnchor &&
      !engine.activeRailPlannerPreview
    ) {
      return null;
    }
    const delta16 = ccw ? 15 : 1;
    engine.railDir16 = (engine.railDir16 + delta16) & 15;
    engine.selectedDir = (Math.floor(engine.railDir16 / 4) & 3) as CapytorioDirection;
    if (engine.railGhostLocked && this.ctrl.lockedRailGhostOrigin) {
      this.refreshLockedRailGhostPreview();
    } else if (this.ctrl.activeSmartRailDragOrigin) {
      this.ctrl.activeSmartRailDragOrigin.targetDir16 = engine.railDir16;
      this.refreshSmartRailDragPreview();
    } else if (this.ctrl.railPlannerAnchor) {
      this.refreshRailPlannerPreview(engine.hoveredGx, engine.hoveredGz);
    }
    AudioService.playCapytorioRotate();
    this.ctrl.host.emitCapytorioSnapshot();
    return engine.railDir16;
  }

  public cancelRailPlanner(): boolean {
    const engine = this.ctrl.host.capytorioEngine;
    const wasActive = Boolean(
      this.ctrl.activeSmartRailDragOrigin ||
        this.ctrl.lockedRailGhostOrigin ||
        this.ctrl.railPlannerAnchor ||
        engine?.railGhostLocked ||
        engine?.activeRailPlannerPreview ||
        engine?.activeRailPlannerAnchor
    );
    this.ctrl.activeSmartRailDragOrigin = null;
    this.ctrl.lockedRailGhostOrigin = null;
    this.setRailPlannerAnchor(null);
    if (engine) {
      engine.railGhostLocked = false;
      engine.railGhostLockedTarget = null;
      engine.activeRailPlannerPreview = null;
      if (wasActive) {
        AudioService.playCapytorioUiClick('tool');
      }
      this.ctrl.host.emitCapytorioSnapshot();
    }
    return wasActive;
  }

  public cancelCapytorioRailGhostPlanner(): boolean {
    return this.cancelRailPlanner();
  }

  public buildCapytorioRailGhosts(): { built: number; remaining: number } {
    if (!this.ctrl.host.capytorioEngine || this.ctrl.host.currentMode !== 'capytorio') {
      return { built: 0, remaining: 0 };
    }
    const res = this.ctrl.host.capytorioEngine.buildRailGhosts();
    const built = res.builtRails + res.builtRamps + res.builtSupports;
    if (built > 0) {
      this.ctrl.host.pauseCapytorioStarterTutorialByInput();
      AudioService.playCapytorioPlace('chest', true);
      this.ctrl.host.markCapytorioDirty();
      this.ctrl.host.emitTelemetry();
    } else {
      this.ctrl.host.emitCapytorioSnapshot();
    }
    return { built, remaining: res.remaining };
  }

  public clearCapytorioRailGhosts(): number {
    if (!this.ctrl.host.capytorioEngine || this.ctrl.host.currentMode !== 'capytorio') return 0;
    const cleared = this.ctrl.host.capytorioEngine.clearAllRailGhosts();
    if (cleared > 0) {
      AudioService.playCapytorioDemolish();
      this.ctrl.host.markCapytorioDirty();
    }
    return cleared;
  }

  // ===========================================================================
  // Intelligent Belt Planner Controls
  // ===========================================================================

  public setCapytorioBeltPlannerMode(mode: BeltPlannerMode): BeltPlannerMode {
    const engine = this.ctrl.host.capytorioEngine;
    if (!engine) return 'off';
    if (mode !== 'off') {
      this.cancelRailPlanner();
      if (engine.clipboardToolState !== 'off') {
        engine.clipboardToolState = 'off';
      }
    }
    engine.setBeltPlannerMode(mode);
    AudioService.playCapytorioUiClick('tool');
    this.ctrl.host.emitCapytorioSnapshot();
    return engine.beltPlannerMode;
  }

  public setCapytorioBeltNetworkScope(scope: BeltNetworkScope): void {
    const engine = this.ctrl.host.capytorioEngine;
    if (!engine) return;
    engine.setBeltNetworkScope(scope);
    AudioService.playCapytorioUiClick('tool');
    this.ctrl.host.emitCapytorioSnapshot();
  }

  public setCapytorioBeltNetworkFilterItem(itemId: CapytorioItemId | null): void {
    const engine = this.ctrl.host.capytorioEngine;
    if (!engine) return;
    engine.setBeltNetworkFilterItem(itemId);
    AudioService.playCapytorioUiClick('tool');
    this.ctrl.host.emitCapytorioSnapshot();
  }

  public setCapytorioBeltPlannerOptions(patch: {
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
    const engine = this.ctrl.host.capytorioEngine;
    if (!engine) return;
    engine.setBeltPlannerOptions(patch);
    AudioService.playCapytorioUiClick('tool');
    this.ctrl.host.emitCapytorioSnapshot();
  }

  public resetCapytorioBeltPlannerStart(): boolean {
    const engine = this.ctrl.host.capytorioEngine;
    if (!engine || engine.beltPlannerMode !== 'route') return false;
    engine.resetBeltPlannerStart();
    AudioService.playCapytorioUiClick('tool');
    this.ctrl.host.emitCapytorioSnapshot();
    return true;
  }

  public beginCapytorioBeltRouteDrag(gx: number, gz: number): boolean {
    const engine = this.ctrl.host.capytorioEngine;
    if (!engine || engine.beltPlannerMode !== 'route') return false;
    if (!engine.beltPlannerStartSnap) {
      engine.setBeltPlannerStartAt(gx, gz);
    }
    engine.previewBeltPlannerEndAt(gx, gz, engine.beltPlannerGhostMode, true);
    this.ctrl.host.emitCapytorioSnapshot();
    return true;
  }

  public previewCapytorioBeltRouteEndFromNdc(ndcX: number, ndcY: number): boolean {
    const engine = this.ctrl.host.capytorioEngine;
    if (!engine || engine.beltPlannerMode !== 'route' || !engine.beltPlannerStartSnap) return false;
    const hit = this.ctrl.raycastCapytorioGridFloat(ndcX, ndcY);
    if (!hit) return false;
    if (
      engine.beltPlannerEndSnap &&
      engine.beltPlannerEndSnap.gx === hit.gx &&
      engine.beltPlannerEndSnap.gz === hit.gz &&
      engine.activeBeltRoutePreview
    ) {
      return false;
    }
    engine.previewBeltPlannerEndAt(hit.gx, hit.gz, engine.beltPlannerGhostMode, true);
    this.ctrl.host.emitCapytorioSnapshot();
    return true;
  }

  public lockCapytorioBeltRouteEndFromNdc(
    ndcX: number,
    ndcY: number
  ): { ok: boolean; message: string } {
    const engine = this.ctrl.host.capytorioEngine;
    if (!engine || engine.beltPlannerMode !== 'route' || !engine.beltPlannerStartSnap) {
      return { ok: false, message: '' };
    }
    const hit = this.ctrl.raycastCapytorioGridFloat(ndcX, ndcY);
    const endGx = hit ? hit.gx : (engine.beltPlannerEndSnap?.gx ?? engine.beltPlannerStartSnap.gx);
    const endGz = hit ? hit.gz : (engine.beltPlannerEndSnap?.gz ?? engine.beltPlannerStartSnap.gz);
    const preview = engine.lockBeltPlannerEndAt(endGx, endGz, engine.beltPlannerGhostMode);
    AudioService.playCapytorioUiClick('tool');
    this.ctrl.host.emitCapytorioSnapshot();
    if (preview && preview.valid) {
      const saveBits: string[] = [];
      if (preview.savingsTiles > 0) saveBits.push(`-${preview.savingsTiles} tiles`);
      if (preview.savingsTurns > 0) saveBits.push(`-${preview.savingsTurns} turns`);
      return {
        ok: true,
        message: `Belt route locked (${preview.pieces.length} pcs${saveBits.length ? `, ${saveBits.join(', ')}` : ''}) — tap Apply`,
      };
    }
    return {
      ok: false,
      message: preview?.reason ?? 'No valid belt path found between Start and End',
    };
  }

  public traceCapytorioBeltsForInspectedMachine(): { ok: boolean; message: string } {
    const engine = this.ctrl.host.capytorioEngine;
    if (!engine) return { ok: false, message: 'Belt planner unavailable' };
    const wasTracing = engine.tracedBeltMachineIds.length > 0;
    const hl = engine.traceBeltNetworkFromInspectedMachine();
    AudioService.playCapytorioUiClick('tool');
    this.ctrl.host.emitCapytorioSnapshot();
    if (!hl) {
      return { ok: false, message: 'No connected belt found next to this machine' };
    }
    if (!hl.active) {
      return { ok: true, message: wasTracing ? 'Belt trace cleared' : 'No connected belt found next to this machine' };
    }
    const total = hl.counts.belts + hl.counts.tunnels + hl.counts.splitters;
    return {
      ok: true,
      message: `Traced ${total} input/output belt${total === 1 ? '' : 's'} (Prod ${hl.counts.producers} · Mid ${hl.counts.intermediaries} · Cons ${hl.counts.consumers})`,
    };
  }

  public upgradeCapytorioBeltNetworkTier(forceGhost?: boolean): { ok: boolean; message: string } {
    const engine = this.ctrl.host.capytorioEngine;
    if (!engine || this.ctrl.host.currentMode !== 'capytorio') {
      return { ok: false, message: 'Belt planner unavailable' };
    }
    const res = engine.upgradeActiveBeltNetworkTier(undefined, forceGhost);
    if (res.ok) {
      this.ctrl.host.pauseCapytorioStarterTutorialByInput();
      AudioService.playCapytorioPlace('belt', true);
      this.ctrl.host.markCapytorioDirty();
      this.ctrl.host.emitTelemetry();
      const parts: string[] = [];
      if (res.upgradedCount > 0) parts.push(`upgraded ${res.upgradedCount}`);
      if (res.ghostCount > 0) parts.push(`${res.ghostCount} upgrade ghosts`);
      const tierName = resolveBeltTierSpecById(res.targetTier).displayName;
      return { ok: true, message: `Belt network -> ${tierName}: ${parts.join(', ')}` };
    }
    this.ctrl.host.emitCapytorioSnapshot();
    return { ok: false, message: res.reason ?? 'No belts upgraded' };
  }

  public scanCapytorioBeltCleanupVisibleScreen(): {
    ok: boolean;
    broken: number;
    unused: number;
    message: string;
  } {
    const engine = this.ctrl.host.capytorioEngine;
    if (!engine) {
      return { ok: false, broken: 0, unused: 0, message: 'Belt planner unavailable' };
    }
    this.cancelRailPlanner();
    if (engine.clipboardToolState !== 'off') {
      engine.clipboardToolState = 'off';
    }
    engine.beltPlannerMode = 'cleanup';
    engine.activeBeltRoutePreview = null;

    // Sample viewport corners + edges to compute visible ground tile bounds cleanly
    const samples: ReadonlyArray<readonly [number, number]> = [
      [-0.92, -0.82],
      [0.92, -0.82],
      [0.92, 0.82],
      [-0.92, 0.82],
      [0, 0],
      [-0.92, 0],
      [0.92, 0],
      [0, -0.82],
      [0, 0.82],
    ];
    let minGx = Infinity;
    let maxGx = -Infinity;
    let minGz = Infinity;
    let maxGz = -Infinity;
    let centerGx = 0;
    let centerGz = 0;
    let hasCenter = false;

    for (let i = 0; i < samples.length; i++) {
      const hit = this.ctrl.raycastCapytorioGridFloat(samples[i][0], samples[i][1]);
      if (!hit) continue;
      if (i === 4) {
        centerGx = hit.gx;
        centerGz = hit.gz;
        hasCenter = true;
      }
      if (hit.gx < minGx) minGx = hit.gx;
      if (hit.gx > maxGx) maxGx = hit.gx;
      if (hit.gz < minGz) minGz = hit.gz;
      if (hit.gz > maxGz) maxGz = hit.gz;
    }

    if (!Number.isFinite(minGx)) {
      minGx = centerGx - 22;
      maxGx = centerGx + 22;
      minGz = centerGz - 22;
      maxGz = centerGz + 22;
    } else {
      if (!hasCenter) {
        centerGx = Math.round((minGx + maxGx) * 0.5);
        centerGz = Math.round((minGz + maxGz) * 0.5);
      }
      // Clamp extreme horizon raycasts so oblique angles don't scan 400+ distant tiles unintentionally
      minGx = Math.max(minGx, centerGx - 60);
      maxGx = Math.min(maxGx, centerGx + 60);
      minGz = Math.max(minGz, centerGz - 60);
      maxGz = Math.min(maxGz, centerGz + 60);
    }

    const preview = engine.analyzeBeltCleanupInBox(minGx, minGz, maxGx, maxGz);
    AudioService.playCapytorioUiClick('tool');
    this.ctrl.host.emitCapytorioSnapshot();
    const s = preview.summary;
    return {
      ok: true,
      broken: s.totalBroken,
      unused: s.totalUnused,
      message:
        preview.findings.length > 0
          ? `Screen scan: ${s.totalBroken} broken · ${s.totalUnused} unused — tap Apply`
          : 'Screen scan clean — 0 broken or unused belts in view',
    };
  }

  public scanCapytorioBeltCleanupSurface(): {
    ok: boolean;
    broken: number;
    unused: number;
    message: string;
  } {
    const engine = this.ctrl.host.capytorioEngine;
    if (!engine) {
      return { ok: false, broken: 0, unused: 0, message: 'Belt planner unavailable' };
    }
    this.cancelRailPlanner();
    if (engine.clipboardToolState !== 'off') {
      engine.clipboardToolState = 'off';
    }
    engine.beltPlannerMode = 'cleanup';
    engine.activeBeltRoutePreview = null;

    const preview = engine.analyzeBeltCleanupSurface();
    AudioService.playCapytorioUiClick('tool');
    this.ctrl.host.emitCapytorioSnapshot();
    const s = preview.summary;
    return {
      ok: true,
      broken: s.totalBroken,
      unused: s.totalUnused,
      message:
        preview.findings.length > 0
          ? `Surface scan: ${s.totalBroken} broken · ${s.totalUnused} unused — tap Apply`
          : 'Surface scan clean — 0 broken or unused belts on this surface',
    };
  }

  public suggestCapytorioOptimalBelts(): {
    ok: boolean;
    savingsTiles: number;
    savingsTurns: number;
    fixedBrokenCount: number;
    message: string;
  } {
    const engine = this.ctrl.host.capytorioEngine;
    if (!engine) {
      return {
        ok: false,
        savingsTiles: 0,
        savingsTurns: 0,
        fixedBrokenCount: 0,
        message: 'Belt planner unavailable',
      };
    }
    this.cancelRailPlanner();
    if (engine.clipboardToolState !== 'off') {
      engine.clipboardToolState = 'off';
    }
    engine.beltPlannerMode = 'optimize';
    engine.activeBeltCleanupPreview = null;
    const suggestion = engine.suggestOptimalBeltsForInspected();
    AudioService.playCapytorioUiClick('tool');
    this.ctrl.host.emitCapytorioSnapshot();
    if (!suggestion) {
      return {
        ok: false,
        savingsTiles: 0,
        savingsTurns: 0,
        fixedBrokenCount: 0,
        message: 'Inspected belt network is already well-organized',
      };
    }
    const bits: string[] = [];
    if (suggestion.savingsTiles > 0) bits.push(`-${suggestion.savingsTiles} tiles`);
    if (suggestion.savingsTurns > 0) bits.push(`-${suggestion.savingsTurns} turns`);
    if (suggestion.fixedBrokenCount > 0) bits.push(`${suggestion.fixedBrokenCount} broken fixed`);
    return {
      ok: true,
      savingsTiles: suggestion.savingsTiles,
      savingsTurns: suggestion.savingsTurns,
      fixedBrokenCount: suggestion.fixedBrokenCount,
      message: `Suggested optimal ghosts (${bits.join(' · ') || `${suggestion.pieces.length} pcs`}) — press Enter to apply`,
    };
  }

  public startCapytorioBeltRerouteFromInspected(): { ok: boolean; label: string } {
    const engine = this.ctrl.host.capytorioEngine;
    if (!engine) return { ok: false, label: '' };
    this.cancelRailPlanner();
    if (engine.clipboardToolState !== 'off') {
      engine.clipboardToolState = 'off';
    }
    const snap = engine.startRerouteFromInspectedBelt();
    AudioService.playCapytorioUiClick('tool');
    this.ctrl.host.emitCapytorioSnapshot();
    return snap ? { ok: true, label: snap.label } : { ok: false, label: '' };
  }

  public cycleCapytorioBeltPlannerElbow(): BeltPlannerElbowBias | null {
    const engine = this.ctrl.host.capytorioEngine;
    if (!engine || engine.beltPlannerMode !== 'route') return null;
    const next = engine.cycleBeltPlannerElbowBias();
    AudioService.playCapytorioUiClick('tool');
    this.ctrl.host.emitCapytorioSnapshot();
    return next;
  }

  public swapCapytorioBeltPlannerEndpoints(): boolean {
    const engine = this.ctrl.host.capytorioEngine;
    if (!engine || engine.beltPlannerMode !== 'route') return false;
    const res = engine.swapBeltPlannerEndpoints();
    if (!res) return false;
    AudioService.playCapytorioUiClick('tool');
    this.ctrl.host.emitCapytorioSnapshot();
    return true;
  }

  public confirmCapytorioBeltPlanner(forceGhost?: boolean): {
    ok: boolean;
    message: string;
  } {
    const engine = this.ctrl.host.capytorioEngine;
    if (!engine || this.ctrl.host.currentMode !== 'capytorio') {
      return { ok: false, message: 'Belt planner unavailable' };
    }

    if (engine.beltPlannerMode === 'cleanup' && engine.activeBeltCleanupPreview) {
      const res = engine.commitBeltCleanupPreview();
      if (res.ok) {
        this.ctrl.host.pauseCapytorioStarterTutorialByInput();
        if (res.removedCount > 0) AudioService.playCapytorioDemolish();
        else AudioService.playCapytorioPlace('belt', true);
        this.ctrl.host.markCapytorioDirty();
        this.ctrl.host.emitTelemetry();
        const parts: string[] = [];
        if (res.fixedCount > 0) parts.push(`fixed ${res.fixedCount} broken`);
        if (res.removedCount > 0) parts.push(`removed ${res.removedCount} unused`);
        if (res.rescuedItemCount > 0) parts.push(`rescued ${res.rescuedItemCount} items`);
        return { ok: true, message: `Belt cleanup: ${parts.join(', ')}` };
      }
      this.ctrl.host.emitCapytorioSnapshot();
      return { ok: false, message: res.reason ?? 'Nothing to apply' };
    }

    if (engine.activeBeltRoutePreview) {
      const res = engine.commitBeltPlannerPreview(forceGhost);
      if (res.ok) {
        this.ctrl.host.pauseCapytorioStarterTutorialByInput();
        AudioService.playCapytorioPlace('belt', true);
        this.ctrl.host.markCapytorioDirty();
        this.ctrl.host.emitTelemetry();
        const parts: string[] = [];
        if (res.placedCount > 0) parts.push(`built ${res.placedCount}`);
        if (res.ghostCount > 0) parts.push(`placed ${res.ghostCount} ghosts`);
        if (res.removedCount > 0) parts.push(`replaced ${res.removedCount} old`);
        if (res.rescuedItemCount > 0) parts.push(`rescued ${res.rescuedItemCount} items`);
        if (engine.beltPlannerChainMode && engine.beltPlannerStartSnap) {
          parts.push(`chained from ${engine.beltPlannerStartSnap.label}`);
        }
        return { ok: true, message: `Belt planner: ${parts.join(', ')}` };
      }
      this.ctrl.host.emitCapytorioSnapshot();
      return { ok: false, message: res.reason ?? 'Cannot apply belt route' };
    }

    return { ok: false, message: 'No active belt planner preview' };
  }

  public cancelCapytorioBeltPlanner(): boolean {
    const engine = this.ctrl.host.capytorioEngine;
    if (!engine) return false;
    const hadPreview = Boolean(
      engine.activeBeltRoutePreview ||
        engine.activeBeltCleanupPreview ||
        engine.beltPlannerStartSnap
    );
    if (hadPreview) {
      engine.clearBeltPlannerPreviews();
      AudioService.playCapytorioUiClick('tool');
      this.ctrl.host.emitCapytorioSnapshot();
      return true;
    }
    if (engine.beltPlannerMode !== 'off') {
      engine.setBeltPlannerMode('off');
      AudioService.playCapytorioUiClick('tool');
      this.ctrl.host.emitCapytorioSnapshot();
      return true;
    }
    return false;
  }

}
