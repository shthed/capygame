/**
 * Blueprint library, Factorio blueprint string import/export, clipboard cut/copy/paste,
 * box/lasso selection, undo/redo batches, and tiled blueprint stamp-drag controller
 * extracted from CapytorioPlayController.
 */
import * as THREE from 'three';
import { AudioService } from '../../services/AudioService';
import type { CapytorioMachineType } from '../core/CapytorioData';
import type {
  CapytorioClipboardToolState,
  CapytorioSavedBlueprint,
  CapytorioSelectionShape,
} from './CapytorioFactoryEngine';
import {
  CAPYTORIO_TILE_SIZE_CONST as CAPYTORIO_TILE_SIZE,
  capytorioGridToWorldXLite as capytorioGridToWorldX,
  capytorioGridToWorldZLite as capytorioGridToWorldZ,
  projectCapytorioGridPolygonToViewportInto,
  projectCapytorioSelectionBoxToViewportInto,
  worldToCapytorioGridXLite as worldToCapytorioGridX,
  worldToCapytorioGridZLite as worldToCapytorioGridZ,
  type CapytorioGridPoint2D,
  type CapytorioViewportRectLike,
} from '../CapytorioStateGuard';
import type { CapytorioHostBridge } from '../CapytorioHostBridge';
import type {
  LockedRailGhostOriginState,
  RailPlannerAnchorState,
} from './CapytorioRailAndBeltPlannerController';

const _raycaster = new THREE.Raycaster();
const _capyGroundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _capyGroundHit = new THREE.Vector3();
const _capyPointerNdc = new THREE.Vector2();
const _selectionViewProjMat = new THREE.Matrix4();

export interface CapytorioBlueprintClipboardHost {
  readonly host: CapytorioHostBridge;
  blueprintStampDragActive: boolean;
  blueprintStampOriginGx: number;
  blueprintStampOriginGz: number;
  blueprintStampStrideX: number;
  blueprintStampStrideZ: number;
  blueprintStampLastStepX: number;
  blueprintStampLastStepZ: number;
  blueprintStampPointerNdcX: number;
  blueprintStampPointerNdcY: number;
  blueprintStampTotalCopies: number;
  blueprintStampTotalPlaced: number;
  blueprintStampTotalUpdated: number;
  blueprintStampTotalSkipped: number;
  readonly blueprintStampedSteps: Set<string>;
  lockedRailGhostOrigin: LockedRailGhostOriginState | null;
  setRailPlannerAnchor(anchor: RailPlannerAnchorState | null): void;
}

export class CapytorioBlueprintClipboardController {
  constructor(private readonly ctrl: CapytorioBlueprintClipboardHost) {}

  public setCapytorioClipboardMode(
    mode: CapytorioClipboardToolState,
    shape?: CapytorioSelectionShape
  ): void {
    if (!this.ctrl.host.capytorioEngine) return;
    if (mode !== 'off') {
      this.ctrl.setRailPlannerAnchor(null);
      this.ctrl.lockedRailGhostOrigin = null;
    }
    this.ctrl.host.capytorioEngine.setClipboardToolMode(mode, shape);
    AudioService.playCapytorioUiClick('tool');
    this.ctrl.host.emitCapytorioSnapshot();
  }

  public clearCapytorioClipboard(): void {
    if (!this.ctrl.host.capytorioEngine) return;
    this.ctrl.host.capytorioEngine.clearClipboard();
    this.ctrl.host.emitCapytorioSnapshot();
  }

  public rotateCapytorioBlueprint(ccw: boolean = false): boolean {
    if (
      !this.ctrl.host.capytorioEngine ||
      this.ctrl.host.capytorioEngine.clipboardToolState !== 'paste' ||
      !this.ctrl.host.capytorioEngine.clipboard ||
      this.ctrl.host.capytorioEngine.clipboard.entries.length === 0
    ) {
      return false;
    }
    this.ctrl.host.capytorioEngine.rotateBlueprint90(ccw);
    AudioService.playCapytorioRotate();
    this.ctrl.host.emitCapytorioSnapshot();
    return true;
  }

  public flipCapytorioBlueprintHorizontal(): boolean {
    if (
      !this.ctrl.host.capytorioEngine ||
      this.ctrl.host.capytorioEngine.clipboardToolState !== 'paste' ||
      !this.ctrl.host.capytorioEngine.clipboard ||
      this.ctrl.host.capytorioEngine.clipboard.entries.length === 0
    ) {
      return false;
    }
    const ok = this.ctrl.host.capytorioEngine.flipBlueprintHorizontal();
    if (ok) {
      AudioService.playCapytorioBlueprint('flip');
      this.ctrl.host.emitCapytorioSnapshot();
    }
    return ok;
  }

  public flipCapytorioBlueprintVertical(): boolean {
    if (
      !this.ctrl.host.capytorioEngine ||
      this.ctrl.host.capytorioEngine.clipboardToolState !== 'paste' ||
      !this.ctrl.host.capytorioEngine.clipboard ||
      this.ctrl.host.capytorioEngine.clipboard.entries.length === 0
    ) {
      return false;
    }
    const ok = this.ctrl.host.capytorioEngine.flipBlueprintVertical();
    if (ok) {
      AudioService.playCapytorioBlueprint('flip');
      this.ctrl.host.emitCapytorioSnapshot();
    }
    return ok;
  }

  public activateLastCapytorioBlueprint(): boolean {
    if (!this.ctrl.host.capytorioEngine) return false;
    const ok = this.ctrl.host.capytorioEngine.activateLastBlueprint();
    if (ok) {
      this.ctrl.setRailPlannerAnchor(null);
      this.ctrl.lockedRailGhostOrigin = null;
      AudioService.playCapytorioUiClick('tool');
      this.ctrl.host.emitCapytorioSnapshot();
    }
    return ok;
  }

  public selectCapytorioBlueprint(id: string): CapytorioSavedBlueprint | null {
    if (!this.ctrl.host.capytorioEngine) return null;
    const picked = this.ctrl.host.capytorioEngine.selectBlueprintFromLibrary(id);
    if (picked) {
      this.ctrl.setRailPlannerAnchor(null);
      this.ctrl.lockedRailGhostOrigin = null;
      AudioService.playCapytorioUiClick('tool');
      this.ctrl.host.emitCapytorioSnapshot();
    }
    return picked;
  }

  public applyCapytorioBlueprintParameters(values: Record<string, string>): boolean {
    if (!this.ctrl.host.capytorioEngine) return false;
    const ok = this.ctrl.host.capytorioEngine.applyClipboardBlueprintParameters(values);
    if (ok) {
      AudioService.playCapytorioUiClick('tool');
      this.ctrl.host.emitCapytorioSnapshot();
    }
    return ok;
  }

  public deleteCapytorioBlueprint(id: string): boolean {
    if (!this.ctrl.host.capytorioEngine) return false;
    const removed = this.ctrl.host.capytorioEngine.deleteBlueprintFromLibrary(id);
    if (removed) {
      AudioService.playCapytorioDemolish();
      this.ctrl.host.markCapytorioDirty();
    }
    return removed;
  }

  public clearCapytorioBlueprintLibrary(): void {
    if (!this.ctrl.host.capytorioEngine) return;
    this.ctrl.host.capytorioEngine.clearBlueprintLibrary();
    AudioService.playCapytorioDemolish();
    this.ctrl.host.markCapytorioDirty();
  }

  public buildCapytorioSampleStarterMall(): {
    ok: boolean;
    placedCount: number;
    clearedCount: number;
    message: string;
  } {
    if (!this.ctrl.host.capytorioEngine) {
      return { ok: false, placedCount: 0, clearedCount: 0, message: 'Capytorio is still loading' };
    }
    const res = this.ctrl.host.capytorioEngine.buildSampleStarterMall();
    if (res.ok) {
      AudioService.playCapytorioBlueprint('paste', res.placedCount);
      this.ctrl.host.markCapytorioDirty();
      this.ctrl.host.emitTelemetry();
    } else {
      this.ctrl.host.emitCapytorioSnapshot();
    }
    return res;
  }

  public async importCapytorioFactorioBlueprintString(rawInput: string) {
    const engine = await this.ctrl.host.ensureCapytorioLoaded();
    if (!engine) {
      return {
        ok: false,
        kind: 'blueprint' as const,
        blueprints: [],
        importedEntityCount: 0,
        skippedTotalCount: 0,
        skippedEntities: [],
        addedIds: [],
        error: 'Factory engine is unavailable.',
      };
    }
    const res = await engine.importFactorioBlueprintString(rawInput);
    if (res.ok) {
      this.ctrl.setRailPlannerAnchor(null);
      this.ctrl.lockedRailGhostOrigin = null;
      AudioService.playCapytorioBlueprint('copy', res.importedEntityCount);
      this.ctrl.host.markCapytorioDirty();
    } else {
      AudioService.playCapytorioUiClick('alt_off');
      this.ctrl.host.emitCapytorioSnapshot();
    }
    return res;
  }

  public async exportCapytorioBlueprintToFactorioString(id: string) {
    const engine = await this.ctrl.host.ensureCapytorioLoaded();
    if (!engine) {
      return { ok: false, label: '', encoded: '', entityCount: 0, error: 'Factory engine is unavailable.' };
    }
    const res = await engine.exportBlueprintToFactorioString(id);
    if (res.ok) {
      AudioService.playCapytorioUiClick('tool');
    }
    return res;
  }

  public async exportCapytorioFactoryToFactorioString(label?: string) {
    const engine = await this.ctrl.host.ensureCapytorioLoaded();
    if (!engine) {
      return { ok: false, label: '', encoded: '', entityCount: 0, error: 'Factory engine is unavailable.' };
    }
    const res = await engine.exportFactoryToFactorioString(label);
    if (res.ok) {
      AudioService.playCapytorioUiClick('tool');
    }
    return res;
  }

  public async exportCapytorioBlueprintBookToFactorioString(bookLabel?: string) {
    const engine = await this.ctrl.host.ensureCapytorioLoaded();
    if (!engine) {
      return {
        ok: false,
        label: '',
        encoded: '',
        blueprintCount: 0,
        entityCount: 0,
        error: 'Factory engine is unavailable.',
      };
    }
    const res = await engine.exportBlueprintLibraryAsFactorioBookString(bookLabel);
    if (res.ok) {
      AudioService.playCapytorioUiClick('tool');
    }
    return res;
  }

  public undoCapytorioCut(): { restoredCount: number } {
    if (!this.ctrl.host.capytorioEngine) return { restoredCount: 0 };
    const res = this.ctrl.host.capytorioEngine.undoCut();
    if (res.restoredCount > 0) {
      AudioService.playCapytorioBlueprint('paste', res.restoredCount);
      this.ctrl.host.markCapytorioDirty();
      this.ctrl.host.emitTelemetry();
    } else {
      this.ctrl.host.emitCapytorioSnapshot();
    }
    return res;
  }

  public demolishCapytorioTileAt(gx: number, gz: number): CapytorioMachineType | null {
    if (!this.ctrl.host.capytorioEngine) return null;
    const removed = this.ctrl.host.capytorioEngine.demolishAt(gx, gz);
    if (removed) {
      this.ctrl.host.pauseCapytorioStarterTutorialByInput();
      AudioService.playCapytorioDemolish();
      this.ctrl.host.capytorioEngine.inspectTileAt(gx, gz);
      this.ctrl.host.markCapytorioDirty();
      this.ctrl.host.emitTelemetry();
    }
    return removed;
  }

  public moveCapytorioMachineAt(
    gx: number,
    gz: number
  ): { ok: boolean; label?: string; anchorGx?: number; anchorGz?: number; reason?: string } {
    if (!this.ctrl.host.capytorioEngine) {
      return { ok: false, reason: 'Factory engine is unavailable' };
    }
    const res = this.ctrl.host.capytorioEngine.moveMachineAt(gx, gz);
    if (res.ok) {
      this.ctrl.host.pauseCapytorioStarterTutorialByInput();
      AudioService.playCapytorioBlueprint('cut', 1);
      this.ctrl.host.markCapytorioDirty();
      this.ctrl.host.emitTelemetry();
    } else {
      this.ctrl.host.emitCapytorioSnapshot();
    }
    return res;
  }

  public previewCapytorioSelectionBox(
    gxA: number,
    gzA: number,
    gxB: number,
    gzB: number
  ): number {
    if (!this.ctrl.host.capytorioEngine) return 0;
    const count = this.ctrl.host.capytorioEngine.previewSelectionBox(gxA, gzA, gxB, gzB);
    this.ctrl.host.emitCapytorioSnapshot();
    return count;
  }

  public previewCapytorioSelectionLasso(
    points: ReadonlyArray<{ gx: number; gz: number }>
  ): number {
    if (!this.ctrl.host.capytorioEngine) return 0;
    const count = this.ctrl.host.capytorioEngine.previewSelectionPolygon(points);
    this.ctrl.host.emitCapytorioSnapshot();
    return count;
  }

  public setCapytorioDeconstructFilters(patch: {
    buildings?: boolean;
    trees?: boolean;
    groundItems?: boolean;
  }): void {
    if (!this.ctrl.host.capytorioEngine) return;
    this.ctrl.host.capytorioEngine.setDeconstructFilters(patch);
    AudioService.playCapytorioUiClick('tool');
    this.ctrl.host.emitCapytorioSnapshot();
  }

  public commitCapytorioSelectionBox(
    gxA: number,
    gzA: number,
    gxB: number,
    gzB: number
  ): {
    count: number;
    mode: 'copy' | 'cut' | 'deconstruct' | 'belt_cleanup';
    demolishedBuildings?: number;
    choppedTrees?: number;
    collectedGroundItems?: number;
    cleanupBroken?: number;
    cleanupUnused?: number;
  } {
    if (!this.ctrl.host.capytorioEngine) return { count: 0, mode: 'copy' };
    if (this.ctrl.host.capytorioEngine.beltPlannerMode === 'cleanup') {
      const preview = this.ctrl.host.capytorioEngine.analyzeBeltCleanupInBox(gxA, gzA, gxB, gzB);
      this.ctrl.host.capytorioEngine.previewSelectedKeys.clear();
      this.ctrl.host.capytorioEngine.previewSelectedExtraTiles.clear();
      AudioService.playCapytorioUiClick('tool');
      this.ctrl.host.emitCapytorioSnapshot();
      return {
        count: preview.findings.length,
        mode: 'belt_cleanup',
        cleanupBroken: preview.summary.totalBroken,
        cleanupUnused: preview.summary.totalUnused,
      };
    }
    if (this.ctrl.host.capytorioEngine.clipboardToolState === 'select_deconstruct') {
      const res = this.ctrl.host.capytorioEngine.deconstructInBox(gxA, gzA, gxB, gzB);
      if (res.totalCount > 0) {
        this.ctrl.host.pauseCapytorioStarterTutorialByInput();
        if (res.demolishedBuildings > 0) AudioService.playCapytorioDemolish();
        else if (res.choppedTrees > 0) AudioService.playCapytorioMine('tree');
        else AudioService.playCapytorioPickup();
        this.ctrl.host.markCapytorioDirty();
        this.ctrl.host.emitTelemetry();
      } else {
        this.ctrl.host.emitCapytorioSnapshot();
      }
      return {
        count: res.totalCount,
        mode: 'deconstruct',
        demolishedBuildings: res.demolishedBuildings,
        choppedTrees: res.choppedTrees,
        collectedGroundItems: res.collectedGroundItems,
      };
    }
    const mode: 'copy' | 'cut' =
      this.ctrl.host.capytorioEngine.clipboardToolState === 'select_cut' ? 'cut' : 'copy';
    const keys = this.ctrl.host.capytorioEngine.selectMachinesInBox(gxA, gzA, gxB, gzB);
    const res = this.ctrl.host.capytorioEngine.captureBlueprint(keys, mode);
    if (res.count > 0) {
      AudioService.playCapytorioBlueprint(mode, res.count);
      this.ctrl.host.markCapytorioDirty();
      if (mode === 'cut') {
        this.ctrl.host.emitTelemetry();
      }
    } else {
      this.ctrl.host.emitCapytorioSnapshot();
    }
    return { count: res.count, mode };
  }

  public commitCapytorioSelectionLasso(
    points: ReadonlyArray<{ gx: number; gz: number }>
  ): {
    count: number;
    mode: 'copy' | 'cut' | 'deconstruct' | 'belt_cleanup';
    demolishedBuildings?: number;
    choppedTrees?: number;
    collectedGroundItems?: number;
    cleanupBroken?: number;
    cleanupUnused?: number;
  } {
    if (!this.ctrl.host.capytorioEngine) return { count: 0, mode: 'copy' };
    if (this.ctrl.host.capytorioEngine.beltPlannerMode === 'cleanup') {
      const preview = this.ctrl.host.capytorioEngine.analyzeBeltCleanupInPolygon([...points]);
      this.ctrl.host.capytorioEngine.previewSelectedKeys.clear();
      this.ctrl.host.capytorioEngine.previewSelectedExtraTiles.clear();
      AudioService.playCapytorioUiClick('tool');
      this.ctrl.host.emitCapytorioSnapshot();
      return {
        count: preview.findings.length,
        mode: 'belt_cleanup',
        cleanupBroken: preview.summary.totalBroken,
        cleanupUnused: preview.summary.totalUnused,
      };
    }
    if (this.ctrl.host.capytorioEngine.clipboardToolState === 'select_deconstruct') {
      const res = this.ctrl.host.capytorioEngine.deconstructInPolygon(points);
      if (res.totalCount > 0) {
        this.ctrl.host.pauseCapytorioStarterTutorialByInput();
        if (res.demolishedBuildings > 0) AudioService.playCapytorioDemolish();
        else if (res.choppedTrees > 0) AudioService.playCapytorioMine('tree');
        else AudioService.playCapytorioPickup();
        this.ctrl.host.markCapytorioDirty();
        this.ctrl.host.emitTelemetry();
      } else {
        this.ctrl.host.emitCapytorioSnapshot();
      }
      return {
        count: res.totalCount,
        mode: 'deconstruct',
        demolishedBuildings: res.demolishedBuildings,
        choppedTrees: res.choppedTrees,
        collectedGroundItems: res.collectedGroundItems,
      };
    }
    const mode: 'copy' | 'cut' =
      this.ctrl.host.capytorioEngine.clipboardToolState === 'select_cut' ? 'cut' : 'copy';
    const keys = this.ctrl.host.capytorioEngine.selectMachinesInPolygon(points);
    const res = this.ctrl.host.capytorioEngine.captureBlueprint(keys, mode);
    if (res.count > 0) {
      AudioService.playCapytorioBlueprint(mode, res.count);
      this.ctrl.host.markCapytorioDirty();
      if (mode === 'cut') {
        this.ctrl.host.emitTelemetry();
      }
    } else {
      this.ctrl.host.emitCapytorioSnapshot();
    }
    return { count: res.count, mode };
  }

  public beginCapytorioHistoryBatch(label: string): void {
    this.ctrl.host.capytorioEngine?.beginHistoryBatch(label);
  }

  public commitCapytorioHistoryBatch(labelOverride?: string): void {
    if (!this.ctrl.host.capytorioEngine) return;
    this.ctrl.host.capytorioEngine.commitHistoryBatch(labelOverride);
    this.ctrl.host.emitCapytorioSnapshot();
  }

  public undoCapytorioAction(): { ok: boolean; label: string; changedCount: number } {
    if (!this.ctrl.host.capytorioEngine) return { ok: false, label: '', changedCount: 0 };
    const tutorial = this.ctrl.host.capytorioStarterTutorial;
    if (tutorial && tutorial.getStatus() !== 'idle' && tutorial.canUndoStep()) {
      const res = tutorial.undoLastStep();
      if (res.ok) {
        AudioService.playCapytorioDemolish();
        this.ctrl.host.markCapytorioDirty();
        this.ctrl.host.emitTelemetry();
      } else {
        this.ctrl.host.emitCapytorioSnapshot();
      }
      return res;
    }
    const res = this.ctrl.host.capytorioEngine.undoLastAction();
    if (res.ok) {
      AudioService.playCapytorioDemolish();
      this.ctrl.host.markCapytorioDirty();
      this.ctrl.host.emitTelemetry();
    } else {
      this.ctrl.host.emitCapytorioSnapshot();
    }
    return res;
  }

  public redoCapytorioAction(): { ok: boolean; label: string; changedCount: number } {
    if (!this.ctrl.host.capytorioEngine) return { ok: false, label: '', changedCount: 0 };
    const res = this.ctrl.host.capytorioEngine.redoLastAction();
    if (res.ok) {
      AudioService.playCapytorioBlueprint('paste', res.changedCount);
      this.ctrl.host.markCapytorioDirty();
      this.ctrl.host.emitTelemetry();
    } else {
      this.ctrl.host.emitCapytorioSnapshot();
    }
    return res;
  }

  public setCapytorioBlueprintAnchorFromNdc(
    ndcX: number,
    ndcY: number
  ): { gx: number; gz: number } | null {
    if (!this.ctrl.host.capytorioEngine || this.ctrl.host.currentMode !== 'capytorio' || this.ctrl.host.cosmicStage !== 'playing') {
      return null;
    }
    const prevAnchor = this.ctrl.host.capytorioEngine.pasteAnchor;
    this.ctrl.host.updateCapytorioHoverFromNdc(ndcX, ndcY);
    const gx = this.ctrl.host.capytorioEngine.hoveredGx;
    const gz = this.ctrl.host.capytorioEngine.hoveredGz;
    this.ctrl.host.capytorioEngine.setBlueprintAnchor(gx, gz);
    if (!prevAnchor || prevAnchor.gx !== gx || prevAnchor.gz !== gz) {
      this.ctrl.host.emitCapytorioSnapshot();
    }
    return { gx, gz };
  }

  public placeCapytorioBlueprintAtPositionedGhost(): {
    ok: boolean;
    placedCount: number;
    updatedRecipesCount: number;
    skippedCount: number;
    message: string;
  } {
    if (!this.ctrl.host.capytorioEngine || this.ctrl.host.currentMode !== 'capytorio' || this.ctrl.host.cosmicStage !== 'playing') {
      return { ok: false, placedCount: 0, updatedRecipesCount: 0, skippedCount: 0, message: '' };
    }
    const res = this.ctrl.host.capytorioEngine.pasteBlueprintAtAnchor();
    const totalApplied = res.placedCount + res.updatedRecipesCount;
    if (totalApplied > 0) {
      this.ctrl.host.pauseCapytorioStarterTutorialByInput();
      AudioService.playCapytorioBlueprint('paste', totalApplied);
      this.ctrl.host.vfxEngine?.emitBurst(
        capytorioGridToWorldX(res.anchorGx),
        0.55,
        capytorioGridToWorldZ(res.anchorGz),
        'citrus_burst',
        6,
        0x22c55e
      );
      this.ctrl.host.markCapytorioDirty();
      this.ctrl.host.emitTelemetry();
      const skippedNote = res.skippedCount > 0 ? ` (${res.skippedCount} skipped)` : '';
      return {
        ok: true,
        placedCount: res.placedCount,
        updatedRecipesCount: res.updatedRecipesCount,
        skippedCount: res.skippedCount,
        message: `Placed ${totalApplied} building${totalApplied === 1 ? '' : 's'}${skippedNote}`,
      };
    }
    AudioService.playCapytorioError();
    this.ctrl.host.emitCapytorioSnapshot();
    return {
      ok: false,
      placedCount: res.placedCount,
      updatedRecipesCount: res.updatedRecipesCount,
      skippedCount: res.skippedCount,
      message: 'Could not place blueprint here (blocked or missing stock)',
    };
  }

  public pasteCapytorioBlueprintAtNdc(
    ndcX: number,
    ndcY: number
  ): { ok: boolean; placedCount: number; updatedRecipesCount: number; skippedCount: number; message: string } {
    if (!this.ctrl.host.capytorioEngine || this.ctrl.host.currentMode !== 'capytorio' || this.ctrl.host.cosmicStage !== 'playing') {
      return { ok: false, placedCount: 0, updatedRecipesCount: 0, skippedCount: 0, message: '' };
    }
    this.ctrl.host.updateCapytorioHoverFromNdc(ndcX, ndcY);
    this.ctrl.host.capytorioEngine.setBlueprintAnchor(
      this.ctrl.host.capytorioEngine.hoveredGx,
      this.ctrl.host.capytorioEngine.hoveredGz
    );
    return this.ctrl.host.placeCapytorioBlueprintAtPositionedGhost();
  }

  public stampBlueprintAtGridCell(stepX: number, stepZ: number): number {
    const engine = this.ctrl.host.capytorioEngine;
    if (!engine) return 0;
    const key = `${stepX},${stepZ}`;
    if (this.ctrl.blueprintStampedSteps.has(key)) return 0;
    this.ctrl.blueprintStampedSteps.add(key);

    const anchorGx = this.ctrl.blueprintStampOriginGx + stepX * this.ctrl.blueprintStampStrideX;
    const anchorGz = this.ctrl.blueprintStampOriginGz + stepZ * this.ctrl.blueprintStampStrideZ;
    engine.setBlueprintAnchor(anchorGx, anchorGz);
    const res = engine.pasteBlueprintAt(anchorGx, anchorGz);
    const applied = res.placedCount + res.updatedRecipesCount;
    this.ctrl.blueprintStampTotalPlaced += res.placedCount;
    this.ctrl.blueprintStampTotalUpdated += res.updatedRecipesCount;
    this.ctrl.blueprintStampTotalSkipped += res.skippedCount;
    if (applied > 0) {
      this.ctrl.blueprintStampTotalCopies += 1;
      this.ctrl.host.pauseCapytorioStarterTutorialByInput();
      AudioService.playCapytorioBlueprint('paste', applied);
      this.ctrl.host.vfxEngine?.emitBurst(
        capytorioGridToWorldX(anchorGx),
        0.55,
        capytorioGridToWorldZ(anchorGz),
        'citrus_burst',
        5,
        0x22c55e
      );
      this.ctrl.host.markCapytorioDirty();
      this.ctrl.host.emitTelemetry();
    }
    return applied;
  }

  public beginCapytorioBlueprintStampDrag(
    ndcX: number,
    ndcY: number
  ): { ok: boolean; applied: number } {
    const engine = this.ctrl.host.capytorioEngine;
    if (
      !engine ||
      this.ctrl.host.currentMode !== 'capytorio' ||
      this.ctrl.host.cosmicStage !== 'playing' ||
      engine.clipboardToolState !== 'paste'
    ) {
      this.ctrl.blueprintStampDragActive = false;
      return { ok: false, applied: 0 };
    }
    const stride = engine.getActiveBlueprintStride();
    if (!stride) {
      this.ctrl.blueprintStampDragActive = false;
      return { ok: false, applied: 0 };
    }
    this.ctrl.host.updateCapytorioHoverFromNdc(ndcX, ndcY);
    const gx = engine.hoveredGx;
    const gz = engine.hoveredGz;

    this.ctrl.blueprintStampDragActive = true;
    this.ctrl.blueprintStampOriginGx = gx;
    this.ctrl.blueprintStampOriginGz = gz;
    this.ctrl.blueprintStampStrideX = stride.width;
    this.ctrl.blueprintStampStrideZ = stride.height;
    this.ctrl.blueprintStampLastStepX = 0;
    this.ctrl.blueprintStampLastStepZ = 0;
    this.ctrl.blueprintStampPointerNdcX = ndcX;
    this.ctrl.blueprintStampPointerNdcY = ndcY;
    this.ctrl.blueprintStampTotalCopies = 0;
    this.ctrl.blueprintStampTotalPlaced = 0;
    this.ctrl.blueprintStampTotalUpdated = 0;
    this.ctrl.blueprintStampTotalSkipped = 0;
    this.ctrl.blueprintStampedSteps.clear();

    if (!engine.isInHistoryBatch()) {
      engine.beginHistoryBatch('Paste blueprint');
    }
    const applied = this.stampBlueprintAtGridCell(0, 0);
    if (applied === 0) {
      AudioService.playCapytorioError();
      this.ctrl.host.emitCapytorioSnapshot();
    }
    return { ok: true, applied };
  }

  public stepCapytorioBlueprintStampDrag(ndcX: number, ndcY: number): { appliedDelta: number } {
    const engine = this.ctrl.host.capytorioEngine;
    if (
      !this.ctrl.blueprintStampDragActive ||
      !engine ||
      engine.clipboardToolState !== 'paste'
    ) {
      return { appliedDelta: 0 };
    }
    this.ctrl.blueprintStampPointerNdcX = ndcX;
    this.ctrl.blueprintStampPointerNdcY = ndcY;
    this.ctrl.host.updateCapytorioHoverFromNdc(ndcX, ndcY);

    const curGx = engine.hoveredGx;
    const curGz = engine.hoveredGz;
    const targetStepX = Math.round(
      (curGx - this.ctrl.blueprintStampOriginGx) / this.ctrl.blueprintStampStrideX
    );
    const targetStepZ = Math.round(
      (curGz - this.ctrl.blueprintStampOriginGz) / this.ctrl.blueprintStampStrideZ
    );

    if (
      targetStepX === this.ctrl.blueprintStampLastStepX &&
      targetStepZ === this.ctrl.blueprintStampLastStepZ
    ) {
      return { appliedDelta: 0 };
    }

    const dx = targetStepX - this.ctrl.blueprintStampLastStepX;
    const dz = targetStepZ - this.ctrl.blueprintStampLastStepZ;
    const steps = Math.min(16, Math.max(Math.abs(dx), Math.abs(dz)));
    let appliedDelta = 0;
    const startX = this.ctrl.blueprintStampLastStepX;
    const startZ = this.ctrl.blueprintStampLastStepZ;
    for (let s = 1; s <= steps; s++) {
      const sx = Math.round(startX + (dx * s) / steps);
      const sz = Math.round(startZ + (dz * s) / steps);
      appliedDelta += this.stampBlueprintAtGridCell(sx, sz);
    }
    this.ctrl.blueprintStampLastStepX = targetStepX;
    this.ctrl.blueprintStampLastStepZ = targetStepZ;
    return { appliedDelta };
  }

  public endCapytorioBlueprintStampDrag(): {
    ok: boolean;
    stampCount: number;
    placedCount: number;
    updatedRecipesCount: number;
    skippedCount: number;
    message: string;
  } {
    const engine = this.ctrl.host.capytorioEngine;
    const wasActive = this.ctrl.blueprintStampDragActive;
    this.ctrl.blueprintStampDragActive = false;
    this.ctrl.blueprintStampedSteps.clear();

    const stampCount = this.ctrl.blueprintStampTotalCopies;
    const placedCount = this.ctrl.blueprintStampTotalPlaced;
    const updatedRecipesCount = this.ctrl.blueprintStampTotalUpdated;
    const skippedCount = this.ctrl.blueprintStampTotalSkipped;
    const totalApplied = placedCount + updatedRecipesCount;

    if (engine) {
      if (wasActive && engine.isInHistoryBatch()) {
        const batchLabel =
          stampCount > 1
            ? `Paste blueprint ×${stampCount} (${totalApplied} buildings)`
            : `Paste blueprint (${totalApplied} building${totalApplied === 1 ? '' : 's'})`;
        engine.commitHistoryBatch(batchLabel);
      }
      // Unlock anchor so hover-following blueprint ghost immediately tracks cursor for the next click
      engine.clearBlueprintAnchor();
      this.ctrl.host.emitCapytorioSnapshot();
    }

    if (totalApplied > 0) {
      const skippedNote = skippedCount > 0 ? ` (${skippedCount} skipped)` : '';
      const copyNote = stampCount > 1 ? ` ×${stampCount}` : '';
      return {
        ok: true,
        stampCount,
        placedCount,
        updatedRecipesCount,
        skippedCount,
        message: `Placed${copyNote} (${totalApplied} building${totalApplied === 1 ? '' : 's'})${skippedNote}`,
      };
    }

    return {
      ok: false,
      stampCount: 0,
      placedCount,
      updatedRecipesCount,
      skippedCount,
      message: 'Could not place blueprint here (blocked or missing stock)',
    };
  }

}
