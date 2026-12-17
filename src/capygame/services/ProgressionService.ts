import {
  BUILDING_CATALOG,
  BuildingType,
  CapyGameSettings,
  CapytorioFactoryOverflowPointer,
  COSMETIC_COIN_COSTS,
  DEFAULT_CAPY_SETTINGS,
  INITIAL_PLAYER_STATS,
  MutationId,
  OBJECT_MARKERS_COIN_COST,
  OBJECT_MARKERS_DNA_COST,
  PlayerStats,
  PlayStyle,
  PRESTIGE_BASE_DNA_COST,
  REALITY_RESCALER_COIN_COST,
  REALITY_RESCALER_DNA_COST,
  SPORE_MUTATIONS,
  WorldBuilding,
} from '../types';
import {
  QuantizedGhostRun,
  loadBestYuzuGhostRun,
  parseAndValidateGhostRun,
  saveYuzuGhostRunDirect,
} from '../engine/physics/YuzuGhostRecorder';
import type { ForestMicroSpecimenId } from '@universe/forestMicroSpecimens';
import {
  mergeDiscoveredSpecimen,
  sanitizeDiscoveredSpecimens,
} from '../engine/UniverseScaleMath';
import {
  applyBountyEvent,
  sanitizeBountyState,
  type BountyCatalogSpec,
  type BountyEventType,
} from '../engine/GameplayFunMath';

import {
  CAPYTORIO_SAVE_ENVELOPE_FORMAT_CONST,
  CAPYTORIO_SAVE_ENVELOPE_VERSION_CONST,
  type CapytorioSavedSurfaceDescriptor,
  compactCapytorioSaveEnvelope,
  countCapytorioEnvelopeMachines,
  extractSingleSurfaceEnvelope,
  formatCapytorioSurfaceDisplayName,
  listCapytorioEnvelopeSurfaces,
  mergeSingleSurfaceIntoEnvelope,
  sanitizeCapytorioStateShallow,
} from '@capytorio/CapytorioStateGuard';
import type { CapytorioSaveEnvelope } from '@capytorio/index';
import { CAPYGAME_VERSION } from '../config/appVersion';
import {
  type ProceduralGameConfig,
  hasCompletedFirstRunSetup,
  loadSavedProceduralConfig,
  markFirstRunSetupComplete,
  parseAndValidateProceduralConfig,
  saveProceduralConfig,
} from '../config/ProceduralGameConfig';
import {
  type SaveSnapshotSummary,
  buildSaveSnapshotSummary,
} from './SaveSyncMath';
import {
  FACTORY_IDB_DB_NAME,
  canUseFactorySaveWorker,
  clearAllFactoryRevisionsInIdb,
  clearWorkerSyncedSurfaceEpochs,
  measureUtf8ByteLength,
  disposeFactorySaveWorker,
  pruneFactoryRevisionsInIdb,
  readFactoryEnvelopeFromIdb,
  stageFactorySaveOffThread,
  stageFactorySaveSyncOrIdbFallback,
} from './FactoryIndexedDbStore';
import {
  base64ToBytes,
  bytesToBase64,
  compressUtf8Gzip,
  decodeUtf8Bytes,
  decompressUtf8Gzip,
  encodeUtf8Bytes,
  isGzipBytes,
} from './SaveCompressionCodec';
import { clearPersistedLocationRoute } from '../engine/UrlHashRoute';
import { clearPersistedGameWindowState } from '../engine/WindowUiState';

const SAVE_KEY = 'capy_game_save_v3';
const SETTINGS_KEY = 'capy_game_settings_v1';
const SAVE_UPDATED_AT_KEY = 'capy_game_save_updated_ms';
export const SAVE_META_KEY = 'capy_game_save_meta_v1';
export const SAVE_SYNC_CHANNEL_NAME = 'capy_game_save_sync_v1';
export const FACTORY_IDB_OVERFLOW_BYTES = 64_000;
export const CLOUD_GZIP_THRESHOLD_BYTES = 256_000;
export const CAPYGAME_SAVE_BUNDLE_GZIP_SCHEMA = 'capygame-save-bundle-v3-gz' as const;
export const CAPYTORIO_FACTORY_EXPORT_GZIP_SCHEMA = 'capytorio-factory-export-v1-gz' as const;
const COMPACT_EXPORT_THRESHOLD_BYTES = 512_000;

export type SaveExportScope = 'full' | 'factory' | `surface:${string}`;
export type SaveExportFormat = 'txt' | 'json';
export type SaveImportKind = 'full_bundle' | 'factory_all' | 'factory_surface';

export type SaveMetaKind = 'save' | 'settings' | 'reset' | 'import';

export interface SaveMetaRecord {
  rev: number;
  tabId: string;
  updatedAtMs: number;
  kind?: SaveMetaKind;
}

export interface CrossTabConflictState {
  active: boolean;
  reason: 'external_update' | 'write_blocked' | 'external_reset';
  localRev: number;
  remoteMeta: SaveMetaRecord;
  hasLocalUnsavedChanges: boolean;
}

export type CrossTabSyncEvent =
  | { type: 'paused'; remoteMeta: SaveMetaRecord }
  | { type: 'conflict'; conflict: CrossTabConflictState }
  | {
      type: 'auto_refreshed';
      stats: PlayerStats;
      settings: CapyGameSettings;
      proceduralConfig: ProceduralGameConfig;
      remoteMeta: SaveMetaRecord;
    }
  | { type: 'resolved'; action: 'loaded_latest' | 'claimed_ownership'; rev: number };

const VALID_SAVE_META_KINDS: ReadonlySet<SaveMetaKind> = new Set([
  'save',
  'settings',
  'reset',
  'import',
]);

const VALID_PLAY_STYLES: ReadonlySet<PlayStyle> = new Set([
  'sanctuary',
  'spore',
  'capytorio',
  'runner',
  'fallguys',
]);

const VALID_BUILDING_TYPES: ReadonlySet<BuildingType> = new Set([
  'hot_spring',
  'yuzu_orchard',
  'bamboo_grove',
  'zen_pagoda',
  'capy_statue',
  'trampoline_pad',
]);

const VALID_MUTATION_IDS: ReadonlySet<MutationId> = new Set(
  SPORE_MUTATIONS.map((m) => m.id)
);

export interface CapySaveBundle {
  schema: 'capygame-save-bundle-v2';
  appVersion?: string;
  exportedAtIso: string;
  updatedAtMs?: number;
  saveKey: typeof SAVE_KEY;
  settingsKey: typeof SETTINGS_KEY;
  stats: PlayerStats;
  settings: CapyGameSettings;
  proceduralConfig?: ProceduralGameConfig;
  yuzuGhostRun?: QuantizedGhostRun | null;
  firstRunSetupComplete?: boolean;
}

export interface CapyCompressedSaveBundle {
  schema: typeof CAPYGAME_SAVE_BUNDLE_GZIP_SCHEMA;
  encoding: 'gzip-base64';
  appVersion?: string;
  exportedAtIso: string;
  updatedAtMs: number;
  rawBytes: number;
  summary: SaveSnapshotSummary;
  payload: string;
}

export interface CapyFactoryCompressedExport {
  schema: typeof CAPYTORIO_FACTORY_EXPORT_GZIP_SCHEMA;
  encoding: 'gzip-base64';
  scope: 'factory' | 'surface';
  surfaceId?: string;
  surfaceName?: string;
  appVersion?: string;
  exportedAtIso: string;
  updatedAtMs: number;
  rawBytes: number;
  surfaceIds: string[];
  totalMachines: number;
  payload: string;
}

export interface SaveDataExportResult {
  text: string;
  fileName: string;
  mimeType: string;
  rawBytes: number;
  outputBytes: number;
  compressed: boolean;
  scope: SaveExportScope;
  format: SaveExportFormat;
  surfaceId?: string;
  surfaceName?: string;
  machineCount?: number;
}

export type CapytorioFactoryImportResult =
  | {
      ok: true;
      stats: PlayerStats;
      mode: 'replace_all' | 'merge_surface';
      targetSurfaceId?: string;
      targetSurfaceName?: string;
      surfaceMachineCount: number;
      totalMachines: number;
    }
  | {
      ok: false;
      error: string;
    };

export type SaveBundleImportResult =
  | {
      ok: true;
      schema:
        | 'capygame-save-bundle-v3-gz'
        | 'capygame-save-bundle-v2'
        | 'capytorio-factory-export-v1-gz'
        | 'capytorio-save-envelope';
      importKind?: SaveImportKind;
      exportedAtIso: string;
      updatedAtMs: number;
      stats: PlayerStats;
      settings: CapyGameSettings;
      proceduralConfig: ProceduralGameConfig | null;
      yuzuGhostRun: QuantizedGhostRun | null;
      firstRunSetupComplete: boolean | null;
      summary: SaveSnapshotSummary;
      warnings: string[];
      /** Decompressed plain JSON text (populated by async parser so UI callers decompress once). */
      normalizedJsonText?: string;
      /** Populated when importing a standalone Capytorio factory or single-planet export. */
      incomingFactoryEnvelope?: CapytorioSaveEnvelope;
      targetSurfaceId?: string;
      targetSurfaceName?: string;
      incomingSurfaceMachineCount?: number;
      incomingSurfaceIds?: string[];
    }
  | {
      ok: false;
      error: string;
    };

export class ProgressionService {
  private static cachedStats: PlayerStats | null = null;
  private static cachedSettings: CapyGameSettings | null = null;
  private static saveTimerId: ReturnType<typeof setTimeout> | null = null;
  private static pendingFlush = false;
  private static inLifecycleFlush = false;
  private static lifecycleHooked = false;
  private static localWriteEpoch = 0;

  // Multi-tab optimistic revision & cross-tab sync state
  private static tabId: string = ProgressionService.generateTabId();
  private static lastKnownRev: number = 0;
  private static lastKnownOwnerTabId: string | null = null;
  private static hasSyncedRevFromStorage: boolean = false;
  private static hasUnsavedLocalChanges: boolean = false;
  private static autosavePaused: boolean = false;
  private static pendingExternalMeta: SaveMetaRecord | null = null;
  private static conflictState: CrossTabConflictState | null = null;
  private static syncListeners: Set<(event: CrossTabSyncEvent) => void> = new Set();
  private static beforeUnloadFlushers: Set<() => void> = new Set();
  private static broadcastChannel: BroadcastChannel | null = null;
  private static beforeUnloadListener: (() => void) | null = null;
  private static pagehideListener: (() => void) | null = null;
  private static visibilityListener: (() => void) | null = null;
  private static focusListener: (() => void) | null = null;
  private static storageListener: ((ev: StorageEvent) => void) | null = null;

  private static generateTabId(): string {
    try {
      if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return `tab_${crypto.randomUUID()}`;
      }
    } catch {
      // Fall back to timestamp + random token
    }
    return `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }

  public static getTabId(): string {
    return this.tabId;
  }

  public static getLastKnownRevision(): number {
    return this.lastKnownRev;
  }

  public static isAutosavePaused(): boolean {
    return this.autosavePaused;
  }

  /**
   * Returns true only when this tab currently holds uncontested write ownership
   * against both local pause state and the latest `capy_game_save_meta_v1` record.
   */
  public static hasActiveWriteOwnership(): boolean {
    this.ensureLifecycleHooks();
    if (this.autosavePaused) return false;
    const storedMeta = this.readStoredSaveMeta();
    if (this.isStoredMetaConflicting(storedMeta)) {
      this.raiseConflict(
        storedMeta,
        storedMeta.kind === 'reset' ? 'external_reset' : 'write_blocked'
      );
      return false;
    }
    return true;
  }

  public static async waitForPendingFactorySaves(): Promise<void> {
    let guard = 0;
    while (guard < 8 && (this.pendingIdbCommitPromise || this.offThreadFactorySaveInFlight)) {
      guard++;
      const pending = this.pendingIdbCommitPromise;
      if (!pending) break;
      try {
        await pending;
      } catch {
        // Ignore commit errors while draining in-flight writes
      }
      if (this.pendingIdbCommitPromise === pending && !this.offThreadFactorySaveInFlight) {
        break;
      }
    }
  }

  /**
   * Commits a compacted SAVE_KEY JSON string through the multi-tab revision guard and
   * updates cachedStats + BroadcastChannel so subsequent autosaves do not overwrite
   * the compacted payload with stale uncompacted state.
   */
  public static commitCompactedStatsSave(
    rawJson: string,
    options?: {
      compactedFactory?: PlayerStats['capytorioFactory'];
      updatedOverflow?: CapytorioFactoryOverflowPointer;
      forceNextRev?: number;
    }
  ): boolean {
    this.ensureLifecycleHooks();
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return false;
    if (this.autosavePaused) return false;
    const storedMeta = this.readStoredSaveMeta();
    if (this.isStoredMetaConflicting(storedMeta)) {
      this.raiseConflict(
        storedMeta,
        storedMeta.kind === 'reset' ? 'external_reset' : 'write_blocked'
      );
      return false;
    }
    try {
      const nowMs = Date.now();
      clearWorkerSyncedSurfaceEpochs();
      localStorage.setItem(SAVE_KEY, rawJson);
      this.localWriteEpoch++;
      this.recordLocalSaveTimestampMs(nowMs);
      this.writeSaveMeta('save', nowMs, options?.forceNextRev);
      if (this.cachedStats) {
        const nextCached: PlayerStats = { ...this.cachedStats };
        if (options?.compactedFactory !== undefined) {
          nextCached.capytorioFactory = options.compactedFactory;
        }
        if (options?.updatedOverflow !== undefined) {
          nextCached.capytorioFactoryOverflow = options.updatedOverflow;
        }
        this.cachedStats = nextCached;
      }
      return true;
    } catch {
      return false;
    }
  }

  public static hasLocalUnsavedChanges(): boolean {
    return this.hasUnsavedLocalChanges;
  }

  public static getConflictState(): CrossTabConflictState | null {
    return this.conflictState;
  }

  public static subscribeCrossTabSync(listener: (event: CrossTabSyncEvent) => void): () => void {
    this.ensureLifecycleHooks();
    this.syncListeners.add(listener);
    return () => {
      this.syncListeners.delete(listener);
    };
  }

  private static emitCrossTabEvent(event: CrossTabSyncEvent): void {
    this.syncListeners.forEach((listener) => {
      try {
        listener(event);
      } catch (err) {
        console.warn('Cross-tab sync listener error', err);
      }
    });
  }

  public static parseSaveMeta(raw: string | null): SaveMetaRecord | null {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<SaveMetaRecord> | null;
      if (!parsed || typeof parsed !== 'object') return null;
      if (typeof parsed.rev !== 'number' || !Number.isFinite(parsed.rev) || parsed.rev < 0) {
        return null;
      }
      if (typeof parsed.tabId !== 'string' || parsed.tabId.trim().length === 0) {
        return null;
      }
      const updatedAtMs =
        typeof parsed.updatedAtMs === 'number' &&
        Number.isFinite(parsed.updatedAtMs) &&
        parsed.updatedAtMs > 0
          ? Math.round(parsed.updatedAtMs)
          : Date.now();
      const kind =
        typeof parsed.kind === 'string' && VALID_SAVE_META_KINDS.has(parsed.kind as SaveMetaKind)
          ? (parsed.kind as SaveMetaKind)
          : undefined;
      return {
        rev: Math.floor(parsed.rev),
        tabId: parsed.tabId,
        updatedAtMs,
        ...(kind ? { kind } : {}),
      };
    } catch {
      return null;
    }
  }

  public static readStoredSaveMeta(): SaveMetaRecord | null {
    try {
      if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
        return this.parseSaveMeta(localStorage.getItem(SAVE_META_KEY));
      }
    } catch {
      // Ignore storage access errors
    }
    return null;
  }

  private static syncRevisionFromStorage(): void {
    const stored = this.readStoredSaveMeta();
    this.lastKnownRev = stored ? stored.rev : 0;
    this.lastKnownOwnerTabId = stored ? stored.tabId : null;
    this.hasSyncedRevFromStorage = true;
  }

  private static isStoredMetaConflicting(stored: SaveMetaRecord | null): stored is SaveMetaRecord {
    if (!stored) return false;
    if (stored.tabId === this.tabId) return false;
    if (stored.rev > this.lastKnownRev) return true;
    if (
      stored.rev === this.lastKnownRev &&
      stored.rev > 0 &&
      stored.tabId !== this.lastKnownOwnerTabId
    ) {
      return true;
    }
    return false;
  }

  private static writeSaveMeta(
    kind: SaveMetaKind,
    updatedAtMs: number = Date.now(),
    forceNextRev?: number
  ): SaveMetaRecord {
    const stored = this.readStoredSaveMeta();
    const baseRev = Math.max(this.lastKnownRev, stored?.rev ?? 0);
    const nextRev =
      typeof forceNextRev === 'number' && Number.isFinite(forceNextRev) && forceNextRev > baseRev
        ? Math.floor(forceNextRev)
        : baseRev + 1;
    const cleanUpdatedAt =
      Number.isFinite(updatedAtMs) && updatedAtMs > 0 ? Math.round(updatedAtMs) : Date.now();
    const meta: SaveMetaRecord = {
      rev: nextRev,
      tabId: this.tabId,
      updatedAtMs: cleanUpdatedAt,
      kind,
    };
    this.lastKnownRev = nextRev;
    this.lastKnownOwnerTabId = this.tabId;
    this.hasSyncedRevFromStorage = true;
    try {
      if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
        localStorage.setItem(SAVE_META_KEY, JSON.stringify(meta));
      }
    } catch {
      // Ignore storage quota errors when writing lightweight revision marker
    }
    try {
      this.broadcastChannel?.postMessage({ type: 'save_meta', meta });
    } catch {
      // Ignore BroadcastChannel postMessage failures
    }
    return meta;
  }

  private static raiseConflict(
    remoteMeta: SaveMetaRecord,
    reason: CrossTabConflictState['reason']
  ): void {
    this.autosavePaused = true;
    this.pendingExternalMeta = remoteMeta;
    const nextConflict: CrossTabConflictState = {
      active: true,
      reason: remoteMeta.kind === 'reset' ? 'external_reset' : reason,
      localRev: this.lastKnownRev,
      remoteMeta,
      hasLocalUnsavedChanges: this.hasUnsavedLocalChanges,
    };
    this.conflictState = nextConflict;
    this.emitCrossTabEvent({ type: 'conflict', conflict: nextConflict });
  }

  public static handleExternalMetaUpdate(remoteMeta: SaveMetaRecord): void {
    if (!remoteMeta || remoteMeta.tabId === this.tabId) return;
    if (remoteMeta.rev < this.lastKnownRev) return;
    if (
      remoteMeta.rev === this.lastKnownRev &&
      remoteMeta.tabId === this.lastKnownOwnerTabId
    ) {
      return;
    }

    const hadPendingWrite = this.pendingFlush || this.saveTimerId !== null;
    if (this.saveTimerId !== null) {
      clearTimeout(this.saveTimerId);
      this.saveTimerId = null;
    }
    this.pendingFlush = false;
    if (hadPendingWrite) {
      this.hasUnsavedLocalChanges = true;
    }

    this.autosavePaused = true;
    this.pendingExternalMeta = remoteMeta;
    this.emitCrossTabEvent({ type: 'paused', remoteMeta });

    if (this.hasUnsavedLocalChanges || this.conflictState?.active) {
      this.raiseConflict(
        remoteMeta,
        remoteMeta.kind === 'reset' ? 'external_reset' : 'external_update'
      );
    }
  }

  public static handleWindowFocus(): boolean {
    if (!this.autosavePaused) {
      // Even if a storage event was missed, check whether another tab wrote while we were inactive
      const stored = this.readStoredSaveMeta();
      if (this.isStoredMetaConflicting(stored)) {
        this.handleExternalMetaUpdate(stored);
      } else {
        return false;
      }
    }

    const remoteMeta = this.pendingExternalMeta ?? this.readStoredSaveMeta();
    if (!remoteMeta) return false;

    if (!this.hasUnsavedLocalChanges && !this.conflictState?.active) {
      const reloaded = this.reloadLatestFromStorage(true);
      this.emitCrossTabEvent({
        type: 'auto_refreshed',
        stats: reloaded.stats,
        settings: reloaded.settings,
        proceduralConfig: reloaded.proceduralConfig,
        remoteMeta,
      });
      return true;
    }

    if (!this.conflictState?.active) {
      this.raiseConflict(
        remoteMeta,
        remoteMeta.kind === 'reset' ? 'external_reset' : 'external_update'
      );
    }
    return false;
  }

  public static markLocalStateDirty(): void {
    this.hasUnsavedLocalChanges = true;
    if (this.autosavePaused && !this.conflictState?.active) {
      const remoteMeta = this.pendingExternalMeta ?? this.readStoredSaveMeta();
      if (remoteMeta) {
        this.raiseConflict(
          remoteMeta,
          remoteMeta.kind === 'reset' ? 'external_reset' : 'external_update'
        );
      }
    }
  }

  public static reloadLatestFromStorage(silent: boolean = false): {
    stats: PlayerStats;
    settings: CapyGameSettings;
    proceduralConfig: ProceduralGameConfig;
    rev: number;
  } {
    if (this.saveTimerId !== null) {
      clearTimeout(this.saveTimerId);
      this.saveTimerId = null;
    }
    this.pendingFlush = false;
    this.autosavePaused = false;
    this.hasUnsavedLocalChanges = false;
    this.pendingExternalMeta = null;
    this.conflictState = null;
    clearWorkerSyncedSurfaceEpochs();
    this.syncRevisionFromStorage();

    const stats = this.loadStats(true);
    const settings = this.loadSettings(true);
    const proceduralConfig = loadSavedProceduralConfig();

    if (!silent) {
      this.emitCrossTabEvent({
        type: 'resolved',
        action: 'loaded_latest',
        rev: this.lastKnownRev,
      });
    }
    return { stats, settings, proceduralConfig, rev: this.lastKnownRev };
  }

  public static claimWriteOwnershipAndFlush(
    statsOverride?: PlayerStats,
    settingsOverride?: CapyGameSettings
  ): SaveMetaRecord {
    this.ensureLifecycleHooks();
    if (this.saveTimerId !== null) {
      clearTimeout(this.saveTimerId);
      this.saveTimerId = null;
    }
    this.pendingFlush = false;
    this.autosavePaused = false;
    this.pendingExternalMeta = null;
    this.conflictState = null;

    const nextStats = statsOverride ?? this.cachedStats ?? this.loadStats();
    const nextSettings = settingsOverride ?? this.cachedSettings ?? this.loadSettings();
    this.cachedStats = nextStats;
    this.cachedSettings = nextSettings;

    const nowMs = Date.now();
    this.persistStatsToStorageRaw(nextStats, nowMs);
    this.persistSettingsToStorageRaw(nextSettings);
    const meta = this.writeSaveMeta('save', nowMs);
    this.hasUnsavedLocalChanges = false;

    this.emitCrossTabEvent({
      type: 'resolved',
      action: 'claimed_ownership',
      rev: meta.rev,
    });
    return meta;
  }

  public static resetMultiTabSyncStateForTest(options?: {
    tabId?: string;
    rehook?: boolean;
    clearListeners?: boolean;
  }): void {
    if (this.saveTimerId !== null) {
      clearTimeout(this.saveTimerId);
      this.saveTimerId = null;
    }
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      if (this.beforeUnloadListener) {
        window.removeEventListener('beforeunload', this.beforeUnloadListener);
      }
      if (this.pagehideListener) {
        window.removeEventListener('pagehide', this.pagehideListener);
      }
      if (this.focusListener) {
        window.removeEventListener('focus', this.focusListener);
      }
      if (this.storageListener) {
        window.removeEventListener('storage', this.storageListener);
      }
    }
    if (
      typeof document !== 'undefined' &&
      typeof document.removeEventListener === 'function' &&
      this.visibilityListener
    ) {
      document.removeEventListener('visibilitychange', this.visibilityListener);
    }
    try {
      this.broadcastChannel?.close();
    } catch {
      // Ignore close errors
    }
    this.broadcastChannel = null;
    this.beforeUnloadListener = null;
    this.pagehideListener = null;
    this.visibilityListener = null;
    this.focusListener = null;
    this.storageListener = null;
    this.lifecycleHooked = false;

    this.cachedStats = null;
    this.cachedSettings = null;
    this.pendingFlush = false;
    this.inLifecycleFlush = false;
    this.localWriteEpoch = 0;
    this.tabId = options?.tabId ?? this.generateTabId();
    this.lastKnownRev = 0;
    this.lastKnownOwnerTabId = null;
    this.hasSyncedRevFromStorage = false;
    this.hasUnsavedLocalChanges = false;
    this.autosavePaused = false;
    this.pendingExternalMeta = null;
    this.conflictState = null;
    this.offThreadFactorySaveInFlight = false;
    this.queuedOffThreadFactorySave = null;
    this.pendingIdbCommitPromise = null;
    disposeFactorySaveWorker();
    if (options?.clearListeners !== false) {
      this.syncListeners.clear();
      this.beforeUnloadFlushers.clear();
    }
    if (options?.rehook) {
      this.ensureLifecycleHooks();
    }
  }

  public static registerBeforeUnloadFlush(handler: () => void): () => void {
    this.ensureLifecycleHooks();
    this.beforeUnloadFlushers.add(handler);
    return () => {
      this.beforeUnloadFlushers.delete(handler);
    };
  }

  public static flushOnPageLifecycle(isHardTeardown: boolean = true): boolean {
    if (this.beforeUnloadFlushers.size > 0 && !this.autosavePaused) {
      const storedMeta = this.readStoredSaveMeta();
      if (!this.isStoredMetaConflicting(storedMeta)) {
        this.inLifecycleFlush = true;
        try {
          for (const flusher of this.beforeUnloadFlushers) {
            try {
              flusher();
            } catch (e) {
              console.warn('Failed to run pre-unload state flusher', e);
            }
          }
        } finally {
          this.inLifecycleFlush = false;
        }
      }
    }
    return this.flushPendingSave(isHardTeardown, !isHardTeardown);
  }

  private static ensureLifecycleHooks(): void {
    if (this.lifecycleHooked || typeof window === 'undefined') return;
    this.lifecycleHooked = true;

    const hasWindowEvents = typeof window.addEventListener === 'function';
    if (hasWindowEvents) {
      this.beforeUnloadListener = () => {
        this.flushOnPageLifecycle(true);
      };
      this.pagehideListener = () => {
        this.flushOnPageLifecycle(true);
      };
      this.focusListener = () => {
        this.handleWindowFocus();
      };
      this.storageListener = (ev: StorageEvent) => {
        if (ev.key === SAVE_META_KEY) {
          const meta = this.parseSaveMeta(ev.newValue);
          if (meta) {
            this.handleExternalMetaUpdate(meta);
          }
          return;
        }
        if (ev.key === SAVE_KEY || ev.key === SETTINGS_KEY || ev.key === null) {
          const stored = this.readStoredSaveMeta();
          if (stored && this.isStoredMetaConflicting(stored)) {
            this.handleExternalMetaUpdate(stored);
          } else if (ev.key === null) {
            this.handleExternalMetaUpdate({
              rev: this.lastKnownRev + 1,
              tabId: 'external_storage_clear',
              updatedAtMs: Date.now(),
              kind: 'reset',
            });
          }
        }
      };

      window.addEventListener('beforeunload', this.beforeUnloadListener);
      window.addEventListener('pagehide', this.pagehideListener);
      window.addEventListener('focus', this.focusListener);
      window.addEventListener('storage', this.storageListener);
    }

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      this.visibilityListener = () => {
        if (document.visibilityState === 'hidden') {
          this.flushOnPageLifecycle(false);
        } else if (document.visibilityState === 'visible') {
          this.handleWindowFocus();
        }
      };
      document.addEventListener('visibilitychange', this.visibilityListener);
    }

    if (typeof BroadcastChannel === 'function') {
      try {
        const channel = new BroadcastChannel(SAVE_SYNC_CHANNEL_NAME);
        (channel as unknown as { unref?: () => void }).unref?.();
        channel.onmessage = (event: MessageEvent) => {
          const payload = event?.data as { type?: unknown; meta?: unknown } | null;
          if (!payload || payload.type !== 'save_meta' || !payload.meta) return;
          const parsed = this.parseSaveMeta(JSON.stringify(payload.meta));
          if (parsed) {
            this.handleExternalMetaUpdate(parsed);
          }
        };
        this.broadcastChannel = channel;
      } catch {
        this.broadcastChannel = null;
      }
    }
  }

  public static sanitizePlayerStats(raw: unknown, warnings?: string[]): PlayerStats {
    if (!raw || typeof raw !== 'object') {
      warnings?.push('Missing stats object; using initial defaults.');
      return structuredClone(INITIAL_PLAYER_STATS);
    }
    const parsed = raw as Partial<PlayerStats> & Record<string, unknown>;
    const cleanNum = (val: unknown, fallback: number, min = 0): number => {
      if (typeof val === 'number' && Number.isFinite(val)) {
        return Math.max(min, Math.round(val));
      }
      return fallback;
    };

    const rawActiveMutations = Array.isArray(parsed.activeMutations)
      ? parsed.activeMutations.filter(
          (id): id is MutationId => typeof id === 'string' && VALID_MUTATION_IDS.has(id as MutationId)
        )
      : [];
    const rawUnlockedMutations = Array.isArray(parsed.unlockedMutations)
      ? parsed.unlockedMutations.filter(
          (id): id is MutationId => typeof id === 'string' && VALID_MUTATION_IDS.has(id as MutationId)
        )
      : [...rawActiveMutations];
    for (const activeId of rawActiveMutations) {
      if (!rawUnlockedMutations.includes(activeId)) {
        rawUnlockedMutations.push(activeId);
      }
    }

    const rawBuildings = Array.isArray(parsed.buildings)
      ? parsed.buildings
          .filter((b): b is WorldBuilding => {
            if (!b || typeof b !== 'object') return false;
            const candidate = b as Partial<WorldBuilding>;
            return (
              typeof candidate.type === 'string' &&
              VALID_BUILDING_TYPES.has(candidate.type as BuildingType) &&
              typeof candidate.x === 'number' &&
              Number.isFinite(candidate.x) &&
              typeof candidate.z === 'number' &&
              Number.isFinite(candidate.z)
            );
          })
          .map((b, idx) => ({
            id:
              typeof b.id === 'string' && b.id.trim().length > 0
                ? b.id
                : `b_imp_${idx}_${Date.now()}`,
            type: b.type,
            name:
              typeof b.name === 'string' && b.name.trim().length > 0
                ? b.name
                : BUILDING_CATALOG.find((item) => item.type === b.type)?.name ?? b.type,
            level: cleanNum(b.level, 1, 1),
            x: Math.max(-45, Math.min(45, b.x)),
            z: Math.max(-45, Math.min(45, b.z)),
            description:
              typeof b.description === 'string'
                ? b.description
                : BUILDING_CATALOG.find((item) => item.type === b.type)?.description ?? '',
          }))
      : [];

    const rawCosmetics = Array.isArray(parsed.unlockedCosmetics)
      ? parsed.unlockedCosmetics.filter((c): c is string => typeof c === 'string' && c.length > 0)
      : [];
    const unlockedCosmetics =
      rawCosmetics.length > 0 ? Array.from(new Set(rawCosmetics)) : [...INITIAL_PLAYER_STATS.unlockedCosmetics];

    const rawMode =
      (parsed.selectedPlayStyle as unknown as string) === 'breakout'
        ? 'capytorio'
        : parsed.selectedPlayStyle;
    const selectedPlayStyle: PlayStyle =
      typeof rawMode === 'string' && VALID_PLAY_STYLES.has(rawMode as PlayStyle)
        ? (rawMode as PlayStyle)
        : INITIAL_PLAYER_STATS.selectedPlayStyle;

    const rawUpgrades =
      parsed.upgrades && typeof parsed.upgrades === 'object'
        ? (parsed.upgrades as Partial<PlayerStats['upgrades']>)
        : {};

    return {
      ...INITIAL_PLAYER_STATS,
      dna: cleanNum(parsed.dna, INITIAL_PLAYER_STATS.dna, 0),
      coins: cleanNum(parsed.coins, INITIAL_PLAYER_STATS.coins, 0),
      prestigeLevel: cleanNum(parsed.prestigeLevel, INITIAL_PLAYER_STATS.prestigeLevel, 1),
      selectedPlayStyle,
      activeHat:
        typeof parsed.activeHat === 'string' && parsed.activeHat.length > 0
          ? parsed.activeHat
          : INITIAL_PLAYER_STATS.activeHat,
      activeSkin:
        typeof parsed.activeSkin === 'string' && parsed.activeSkin.length > 0
          ? parsed.activeSkin
          : INITIAL_PLAYER_STATS.activeSkin,
      activeMutations: Array.from(new Set(rawActiveMutations)),
      unlockedMutations: Array.from(new Set(rawUnlockedMutations)),
      evolutionStage: cleanNum(parsed.evolutionStage, 1, 1),
      highScoreSpore: cleanNum(parsed.highScoreSpore, 0, 0),
      highScoreCapytorio: cleanNum(
        parsed.highScoreCapytorio ?? (parsed as Record<string, unknown>).highScoreBreakout,
        0,
        0
      ),
      highScoreRunner: cleanNum(parsed.highScoreRunner, 0, 0),
      highScoreFallGuys: cleanNum(parsed.highScoreFallGuys, 0, 0),
      capytorioFactory: sanitizeCapytorioStateShallow(parsed.capytorioFactory),
      capytorioFactoryOverflow: this.sanitizeFactoryOverflowPointer(parsed.capytorioFactoryOverflow),
      upgrades: {
        herdSize: cleanNum(rawUpgrades.herdSize, INITIAL_PLAYER_STATS.upgrades.herdSize, 1),
        yuzuMagnet: cleanNum(rawUpgrades.yuzuMagnet, INITIAL_PLAYER_STATS.upgrades.yuzuMagnet, 1),
        speedBoost: cleanNum(rawUpgrades.speedBoost, INITIAL_PLAYER_STATS.upgrades.speedBoost, 1),
        paddleSize: cleanNum(rawUpgrades.paddleSize, INITIAL_PLAYER_STATS.upgrades.paddleSize, 1),
        bounciness: cleanNum(rawUpgrades.bounciness, INITIAL_PLAYER_STATS.upgrades.bounciness, 1),
      },
      buildings:
        rawBuildings.length > 0 ? rawBuildings : structuredClone(INITIAL_PLAYER_STATS.buildings),
      unlockedCosmetics,
      unlockedObjectMarkers: Boolean(parsed.unlockedObjectMarkers),
      unlockedRealityRescaler: Boolean(parsed.unlockedRealityRescaler),
      discoveredForestSpecimens: sanitizeDiscoveredSpecimens(parsed.discoveredForestSpecimens),
      bounties: sanitizeBountyState(parsed.bounties),
    };
  }

  public static sanitizeGameSettings(raw: unknown, warnings?: string[]): CapyGameSettings {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      warnings?.push('Missing settings object; using default simulation settings.');
      return { ...DEFAULT_CAPY_SETTINGS };
    }
    const parsed = raw as Record<string, unknown>;
    const cleanBool = (val: unknown, fallback: boolean): boolean =>
      val === undefined ? fallback : Boolean(val);
    const cleanNum = (val: unknown, fallback: number, min: number, max: number): number =>
      typeof val === 'number' && Number.isFinite(val)
        ? Math.max(min, Math.min(max, val))
        : fallback;

    const gpuQualityPreset: CapyGameSettings['gpuQualityPreset'] =
      parsed.gpuQualityPreset === 'performance' ||
      parsed.gpuQualityPreset === 'balanced' ||
      parsed.gpuQualityPreset === 'high' ||
      parsed.gpuQualityPreset === 'ultra'
        ? parsed.gpuQualityPreset
        : DEFAULT_CAPY_SETTINGS.gpuQualityPreset;

    const gpuBackendPreference: CapyGameSettings['gpuBackendPreference'] = 'webgl2';

    const gpuVisualFilter: CapyGameSettings['gpuVisualFilter'] =
      parsed.gpuVisualFilter === 'natural_pbr' ||
      parsed.gpuVisualFilter === 'cinema_filmic' ||
      parsed.gpuVisualFilter === 'vibrant_hdr' ||
      parsed.gpuVisualFilter === 'golden_hour' ||
      parsed.gpuVisualFilter === 'noir_contrast' ||
      parsed.gpuVisualFilter === 'retro_crt'
        ? parsed.gpuVisualFilter
        : DEFAULT_CAPY_SETTINGS.gpuVisualFilter;

    const gpuToneMapping: CapyGameSettings['gpuToneMapping'] =
      parsed.gpuToneMapping === 'agx' ||
      parsed.gpuToneMapping === 'aces' ||
      parsed.gpuToneMapping === 'neutral' ||
      parsed.gpuToneMapping === 'reinhard'
        ? parsed.gpuToneMapping
        : DEFAULT_CAPY_SETTINGS.gpuToneMapping;

    const gpuTextureFilter: CapyGameSettings['gpuTextureFilter'] =
      parsed.gpuTextureFilter === 'trilinear_aniso' ||
      parsed.gpuTextureFilter === 'bilinear' ||
      parsed.gpuTextureFilter === 'nearest_retro'
        ? parsed.gpuTextureFilter
        : DEFAULT_CAPY_SETTINGS.gpuTextureFilter;

    const gpuAnisotropy: CapyGameSettings['gpuAnisotropy'] =
      parsed.gpuAnisotropy === 1 ||
      parsed.gpuAnisotropy === 4 ||
      parsed.gpuAnisotropy === 8 ||
      parsed.gpuAnisotropy === 16
        ? parsed.gpuAnisotropy
        : DEFAULT_CAPY_SETTINGS.gpuAnisotropy;

    const gpuShadowQuality: CapyGameSettings['gpuShadowQuality'] =
      parsed.gpuShadowQuality === 'pcf_soft' ||
      parsed.gpuShadowQuality === 'pcf' ||
      parsed.gpuShadowQuality === 'vsm' ||
      parsed.gpuShadowQuality === 'off'
        ? parsed.gpuShadowQuality
        : DEFAULT_CAPY_SETTINGS.gpuShadowQuality;

    const gpuAntiAliasing: CapyGameSettings['gpuAntiAliasing'] =
      parsed.gpuAntiAliasing === 'msaa_fxaa' ||
      parsed.gpuAntiAliasing === 'fxaa' ||
      parsed.gpuAntiAliasing === 'none'
        ? parsed.gpuAntiAliasing
        : DEFAULT_CAPY_SETTINGS.gpuAntiAliasing;

    const touchControlsMode: CapyGameSettings['touchControlsMode'] =
      parsed.touchControlsMode === 'auto' ||
      parsed.touchControlsMode === 'always' ||
      parsed.touchControlsMode === 'hidden'
        ? parsed.touchControlsMode
        : DEFAULT_CAPY_SETTINGS.touchControlsMode;

    const weatherMode: CapyGameSettings['weatherMode'] =
      parsed.weatherMode === 'auto' ||
      parsed.weatherMode === 'clear' ||
      parsed.weatherMode === 'rain' ||
      parsed.weatherMode === 'storm' ||
      parsed.weatherMode === 'mist' ||
      parsed.weatherMode === 'snow'
        ? parsed.weatherMode
        : DEFAULT_CAPY_SETTINGS.weatherMode;

    const manualCapyLodTier: CapyGameSettings['manualCapyLodTier'] =
      parsed.manualCapyLodTier === 0 ||
      parsed.manualCapyLodTier === 1 ||
      parsed.manualCapyLodTier === 2 ||
      parsed.manualCapyLodTier === 3
        ? parsed.manualCapyLodTier
        : DEFAULT_CAPY_SETTINGS.manualCapyLodTier;

    const flightTrajectoryUserSelected = Boolean(parsed.flightTrajectoryUserSelected);

    const rawLod =
      parsed.capytorioLod && typeof parsed.capytorioLod === 'object'
        ? (parsed.capytorioLod as Partial<CapyGameSettings['capytorioLod']>)
        : {};
    const lodPreset: CapyGameSettings['capytorioLod']['preset'] =
      rawLod.preset === 'auto' ||
      rawLod.preset === 'high' ||
      rawLod.preset === 'balanced' ||
      rawLod.preset === 'classic' ||
      rawLod.preset === 'custom'
        ? rawLod.preset
        : DEFAULT_CAPY_SETTINGS.capytorioLod.preset;
    const lodTargetFps: CapyGameSettings['capytorioLod']['targetFps'] =
      rawLod.targetFps === 'auto' ||
      rawLod.targetFps === 30 ||
      rawLod.targetFps === 45 ||
      rawLod.targetFps === 60 ||
      rawLod.targetFps === 90 ||
      rawLod.targetFps === 120 ||
      rawLod.targetFps === 144
        ? rawLod.targetFps
        : DEFAULT_CAPY_SETTINGS.capytorioLod.targetFps;
    const lodTerrainQuality: NonNullable<CapyGameSettings['capytorioLod']['terrainQuality']> =
      rawLod.terrainQuality === 'auto' ||
      rawLod.terrainQuality === 'standard' ||
      rawLod.terrainQuality === 'ultra'
        ? rawLod.terrainQuality
        : (DEFAULT_CAPY_SETTINGS.capytorioLod.terrainQuality ?? 'auto');
    const cleanNullableAlt = (val: unknown, min: number, max: number): number | null =>
      typeof val === 'number' && Number.isFinite(val)
        ? Math.max(min, Math.min(max, Math.round(val)))
        : null;
    const capytorioLod: CapyGameSettings['capytorioLod'] = {
      preset: lodPreset,
      dynamicFpsScaling:
        typeof rawLod.dynamicFpsScaling === 'boolean'
          ? rawLod.dynamicFpsScaling
          : DEFAULT_CAPY_SETTINGS.capytorioLod.dynamicFpsScaling,
      targetFps: lodTargetFps,
      terrainQuality: lodTerrainQuality,
      maxFactoryAltitudeM: cleanNullableAlt(rawLod.maxFactoryAltitudeM, 280, 4000),
      maxBeltsItemsAltitudeM: cleanNullableAlt(rawLod.maxBeltsItemsAltitudeM, 260, 3000),
      maxSausageDogsAltitudeM: cleanNullableAlt(rawLod.maxSausageDogsAltitudeM, 420, 4000),
      maxTerrainAltitudeM: cleanNullableAlt(rawLod.maxTerrainAltitudeM, 300, 2500),
    };

    return {
      advancedMode: Boolean(parsed.advancedMode),
      cameraFollowBehind: cleanBool(parsed.cameraFollowBehind, DEFAULT_CAPY_SETTINGS.cameraFollowBehind),
      capytorioCameraMode: parsed.capytorioCameraMode === 'chase' ? 'chase' : 'oblique',
      capytorioBeltEndSpill: Boolean(parsed.capytorioBeltEndSpill),
      capytorioVisualTheme: parsed.capytorioVisualTheme === 'classic' ? 'classic' : 'bio',
      capytorioBioHoneyFuel: cleanBool(
        parsed.capytorioBioHoneyFuel,
        DEFAULT_CAPY_SETTINGS.capytorioBioHoneyFuel
      ),
      capytorioBioDogWorkShifts: cleanBool(
        parsed.capytorioBioDogWorkShifts,
        DEFAULT_CAPY_SETTINGS.capytorioBioDogWorkShifts
      ),
      capytorioBioDogLeashMining: cleanBool(
        parsed.capytorioBioDogLeashMining,
        DEFAULT_CAPY_SETTINGS.capytorioBioDogLeashMining
      ),
      capytorioBioRippleOrePhysics: cleanBool(
        parsed.capytorioBioRippleOrePhysics,
        DEFAULT_CAPY_SETTINGS.capytorioBioRippleOrePhysics
      ),
      capytorioBioDeepDigQuality: cleanBool(
        parsed.capytorioBioDeepDigQuality,
        DEFAULT_CAPY_SETTINGS.capytorioBioDeepDigQuality
      ),
      capytorioBioBeeConstruction: cleanBool(
        parsed.capytorioBioBeeConstruction,
        DEFAULT_CAPY_SETTINGS.capytorioBioBeeConstruction
      ),
      capytorioFreeBuildMode: Boolean(parsed.capytorioFreeBuildMode),
      capytorioAutoCollectChests: parsed.capytorioAutoCollectChests !== false,
      capytorioPeacefulSausageDogs: parsed.capytorioPeacefulSausageDogs === true,
      capytorioMaxSausageDogLength:
        typeof parsed.capytorioMaxSausageDogLength === 'number' &&
        Number.isFinite(parsed.capytorioMaxSausageDogLength)
          ? Math.max(2, Math.min(63, Math.round(parsed.capytorioMaxSausageDogLength)))
          : DEFAULT_CAPY_SETTINGS.capytorioMaxSausageDogLength,
      capytorioLod,
      mouselookEnabled: cleanBool(parsed.mouselookEnabled, DEFAULT_CAPY_SETTINGS.mouselookEnabled),
      mouselookSensitivity:
        typeof parsed.mouselookSensitivity === 'number' &&
        Number.isFinite(parsed.mouselookSensitivity)
          ? Math.max(0.2, Math.min(2.5, Math.round(parsed.mouselookSensitivity * 20) / 20))
          : DEFAULT_CAPY_SETTINGS.mouselookSensitivity,
      invertMouseY: cleanBool(parsed.invertMouseY, DEFAULT_CAPY_SETTINGS.invertMouseY),
      cameraDistance: cleanNum(parsed.cameraDistance, DEFAULT_CAPY_SETTINGS.cameraDistance, 0.45, 2.2),
      turnSensitivity: cleanNum(parsed.turnSensitivity, DEFAULT_CAPY_SETTINGS.turnSensitivity, 0.5, 2.0),
      fov: Math.round(cleanNum(parsed.fov, DEFAULT_CAPY_SETTINGS.fov, 45, 75)),
      worldFogEnabled: false,
      drawDistance:
        typeof parsed.drawDistance === 'number' && Number.isFinite(parsed.drawDistance)
          ? Math.max(90, Math.min(1350, Math.round(parsed.drawDistance)))
          : gpuQualityPreset === 'performance'
            ? 135
            : DEFAULT_CAPY_SETTINGS.drawDistance,
      touchControlsMode,
      showAboutOnStartup: cleanBool(parsed.showAboutOnStartup, DEFAULT_CAPY_SETTINGS.showAboutOnStartup),
      autoCapyLod: cleanBool(parsed.autoCapyLod, DEFAULT_CAPY_SETTINGS.autoCapyLod),
      manualCapyLodTier,
      lock60FpsGovernor: cleanBool(parsed.lock60FpsGovernor, DEFAULT_CAPY_SETTINGS.lock60FpsGovernor),
      maxFpsLimit:
        typeof parsed.maxFpsLimit === 'number' && Number.isFinite(parsed.maxFpsLimit)
          ? parsed.maxFpsLimit <= 0
            ? 0
            : Math.max(24, Math.min(240, Math.round(parsed.maxFpsLimit)))
          : DEFAULT_CAPY_SETTINGS.maxFpsLimit,
      fpsTarget: Math.round(cleanNum(parsed.fpsTarget, DEFAULT_CAPY_SETTINGS.fpsTarget, 24, 240)),
      showFpsButton: cleanBool(parsed.showFpsButton, DEFAULT_CAPY_SETTINGS.showFpsButton),
      showTechButton: cleanBool(parsed.showTechButton, DEFAULT_CAPY_SETTINGS.showTechButton),
      dayNightAutoCycle: cleanBool(parsed.dayNightAutoCycle, DEFAULT_CAPY_SETTINGS.dayNightAutoCycle),
      timeOfDayHours: cleanNum(parsed.timeOfDayHours, DEFAULT_CAPY_SETTINGS.timeOfDayHours, 0, 24),
      weatherMode,
      flightTrajectory:
        flightTrajectoryUserSelected && parsed.flightTrajectory === 'straight'
          ? 'straight'
          : 'spiral',
      flightTrajectoryUserSelected,
      showObjectMarkers: Boolean(parsed.showObjectMarkers),
      realityScaleGamma: cleanNum(parsed.realityScaleGamma, DEFAULT_CAPY_SETTINGS.realityScaleGamma, 0.28, 1.0),
      astrophysicsPalette: parsed.astrophysicsPalette === 'hubble' ? 'hubble' : 'natural',
      gpuBackendPreference,
      gpuQualityPreset,
      gpuPostProcessing: cleanBool(parsed.gpuPostProcessing, DEFAULT_CAPY_SETTINGS.gpuPostProcessing),
      gpuVisualFilter,
      gpuToneMapping,
      gpuExposure: cleanNum(parsed.gpuExposure, DEFAULT_CAPY_SETTINGS.gpuExposure, 0.5, 2.0),
      gpuTextureFilter,
      gpuAnisotropy,
      gpuShadowQuality,
      gpuAntiAliasing,
      gpuResolutionScale: cleanNum(parsed.gpuResolutionScale, DEFAULT_CAPY_SETTINGS.gpuResolutionScale, 0.5, 1.5),
      gpuBloomEnabled: cleanBool(parsed.gpuBloomEnabled, DEFAULT_CAPY_SETTINGS.gpuBloomEnabled),
      gpuBloomStrength: cleanNum(parsed.gpuBloomStrength, DEFAULT_CAPY_SETTINGS.gpuBloomStrength, 0.0, 1.5),
      gpuSsaoEnabled: cleanBool(parsed.gpuSsaoEnabled, DEFAULT_CAPY_SETTINGS.gpuSsaoEnabled),
      gpuSharpenAmount: cleanNum(parsed.gpuSharpenAmount, DEFAULT_CAPY_SETTINGS.gpuSharpenAmount, 0.0, 1.0),
      masterVolume: cleanNum(parsed.masterVolume, DEFAULT_CAPY_SETTINGS.masterVolume, 0.0, 1.0),
      sfxVolume: cleanNum(parsed.sfxVolume, DEFAULT_CAPY_SETTINGS.sfxVolume, 0.0, 1.0),
      musicVolume: cleanNum(parsed.musicVolume, DEFAULT_CAPY_SETTINGS.musicVolume, 0.0, 1.0),
      uiSoundsEnabled: cleanBool(parsed.uiSoundsEnabled, DEFAULT_CAPY_SETTINGS.uiSoundsEnabled),
      uiScale:
        typeof parsed.uiScale === 'number' && Number.isFinite(parsed.uiScale)
          ? Math.max(0.75, Math.min(1.35, Math.round(parsed.uiScale * 20) / 20))
          : DEFAULT_CAPY_SETTINGS.uiScale,
      textScale:
        typeof parsed.textScale === 'number' && Number.isFinite(parsed.textScale)
          ? Math.max(0.8, Math.min(1.4, Math.round(parsed.textScale * 20) / 20))
          : DEFAULT_CAPY_SETTINGS.textScale,
      anonymousAnalyticsEnabled: cleanBool(
        parsed.anonymousAnalyticsEnabled,
        DEFAULT_CAPY_SETTINGS.anonymousAnalyticsEnabled
      ),
    };
  }

  public static getLastLocalSaveTimestampMs(): number {
    try {
      if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(SAVE_UPDATED_AT_KEY);
        if (raw) {
          const parsed = Number(raw);
          if (Number.isFinite(parsed) && parsed > 0) {
            return Math.round(parsed);
          }
        }
      }
    } catch {
      // Ignore storage access errors
    }
    return Date.now();
  }

  public static recordLocalSaveTimestampMs(timestampMs: number = Date.now()): void {
    try {
      if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
        const clean = Number.isFinite(timestampMs) && timestampMs > 0 ? Math.round(timestampMs) : Date.now();
        localStorage.setItem(SAVE_UPDATED_AT_KEY, String(clean));
      }
    } catch {
      // Ignore storage quota errors
    }
  }

  public static getLocalSnapshotSummary(
    statsOverride?: PlayerStats,
    proceduralConfigOverride?: ProceduralGameConfig,
    ghostOverride?: QuantizedGhostRun | null
  ): SaveSnapshotSummary {
    const stats = this.sanitizePlayerStats(statsOverride ?? this.loadStats());
    const proceduralConfig = proceduralConfigOverride ?? loadSavedProceduralConfig();
    const yuzuGhostRun =
      ghostOverride !== undefined ? ghostOverride : loadBestYuzuGhostRun();
    const updatedAtMs = this.getLastLocalSaveTimestampMs();
    return buildSaveSnapshotSummary({
      stats,
      proceduralConfig,
      yuzuGhostRun,
      updatedAtMs,
      exportedAtIso: new Date(updatedAtMs).toISOString(),
    });
  }

  private static factoryOverflowThresholdBytes: number = FACTORY_IDB_OVERFLOW_BYTES;
  private static pendingIdbCommitPromise: Promise<boolean> | null = null;
  private static offThreadFactorySaveInFlight: boolean = false;
  private static queuedOffThreadFactorySave: { stats: PlayerStats; timestampMs: number } | null = null;

  public static setFactoryOverflowThresholdForTest(bytes?: number): void {
    this.factoryOverflowThresholdBytes =
      typeof bytes === 'number' && Number.isFinite(bytes) && bytes > 0
        ? Math.floor(bytes)
        : FACTORY_IDB_OVERFLOW_BYTES;
  }

  public static flushPendingOverflowCommitForTest(): Promise<boolean> {
    return this.pendingIdbCommitPromise ?? Promise.resolve(true);
  }

  public static assembleStatsJsonWithPrebakedFactory(
    shellStatsJson: string,
    factoryJson: string
  ): string {
    const trimmed = shellStatsJson.trim();
    if (!trimmed.endsWith('}')) {
      return shellStatsJson;
    }
    const body = trimmed.slice(0, -1);
    const sep = body.trim() === '{' ? '' : ',';
    return `${body}${sep}"capytorioFactory":${factoryJson}}`;
  }

  private static sanitizeFactoryOverflowPointer(
    raw: unknown
  ): CapytorioFactoryOverflowPointer | undefined {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    const obj = raw as Record<string, unknown>;
    if (obj.store !== FACTORY_IDB_DB_NAME) return undefined;
    const rev = typeof obj.rev === 'number' && Number.isFinite(obj.rev) ? Math.floor(obj.rev) : 0;
    const bytes =
      typeof obj.bytes === 'number' && Number.isFinite(obj.bytes) ? Math.max(0, Math.floor(obj.bytes)) : 0;
    const rawBytes =
      typeof obj.rawBytes === 'number' && Number.isFinite(obj.rawBytes) && obj.rawBytes > 0
        ? Math.floor(obj.rawBytes)
        : undefined;
    const machineCount =
      typeof obj.machineCount === 'number' && Number.isFinite(obj.machineCount)
        ? Math.max(0, Math.floor(obj.machineCount))
        : 0;
    const updatedAtMs =
      typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
        ? Math.floor(obj.updatedAtMs)
        : Date.now();
    if (rev <= 0) return undefined;
    return {
      store: FACTORY_IDB_DB_NAME,
      rev,
      bytes,
      ...(rawBytes !== undefined ? { rawBytes } : {}),
      machineCount,
      updatedAtMs,
    };
  }

  public static async hydrateOverflowFactoryAsync(
    statsOverride?: PlayerStats
  ): Promise<PlayerStats> {
    const base = this.sanitizePlayerStats(statsOverride ?? this.loadStats());
    if (base.capytorioFactory || !base.capytorioFactoryOverflow) {
      return base;
    }
    const parsed = await readFactoryEnvelopeFromIdb(base.capytorioFactoryOverflow.rev);
    if (!parsed) return base;
    try {
      const factory = sanitizeCapytorioStateShallow(parsed);
      if (!factory) return base;
      const hydrated: PlayerStats = {
        ...base,
        capytorioFactory: factory,
      };
      if (!statsOverride) {
        this.cachedStats = hydrated;
      }
      return hydrated;
    } catch {
      return base;
    }
  }

  public static exportSaveBundleJson(
    statsOverride?: PlayerStats,
    settingsOverride?: CapyGameSettings,
    ghostOverride?: QuantizedGhostRun | null,
    proceduralConfigOverride?: ProceduralGameConfig
  ): string {
    const nowMs = Date.now();
    const cleanStats = this.sanitizePlayerStats(statsOverride ?? this.loadStats());
    const exportStats: PlayerStats = {
      ...cleanStats,
      capytorioFactoryOverflow: undefined,
    };
    const bundle: CapySaveBundle = {
      schema: 'capygame-save-bundle-v2',
      appVersion: CAPYGAME_VERSION,
      exportedAtIso: new Date(nowMs).toISOString(),
      updatedAtMs: nowMs,
      saveKey: SAVE_KEY,
      settingsKey: SETTINGS_KEY,
      stats: exportStats,
      settings: this.sanitizeGameSettings(settingsOverride ?? this.loadSettings()),
      proceduralConfig: proceduralConfigOverride ?? loadSavedProceduralConfig(),
      yuzuGhostRun:
        ghostOverride !== undefined ? ghostOverride : loadBestYuzuGhostRun(),
      firstRunSetupComplete: hasCompletedFirstRunSetup(),
    };
    const compact = JSON.stringify(bundle);
    if (compact.length >= COMPACT_EXPORT_THRESHOLD_BYTES) {
      return compact;
    }
    return JSON.stringify(bundle, null, 2);
  }

  /**
   * Async save bundle export that resolves any IndexedDB-offloaded Capytorio megabase
   * from `capy_game_factory_idb_v1` and emits plain readable JSON (minified above 512 KB).
   */
  public static async exportSaveBundleJsonAsync(
    statsOverride?: PlayerStats,
    settingsOverride?: CapyGameSettings,
    ghostOverride?: QuantizedGhostRun | null,
    proceduralConfigOverride?: ProceduralGameConfig
  ): Promise<string> {
    const hydratedStats = await this.hydrateOverflowFactoryAsync(statsOverride);
    return this.exportSaveBundleJson(
      hydratedStats,
      settingsOverride,
      ghostOverride,
      proceduralConfigOverride
    );
  }

  /**
   * Lists saved Capytorio surfaces (planets & orbital space platforms) after resolving any
   * IndexedDB-offloaded megabase so the Settings export scope dropdown stays complete.
   */
  public static async listSavedCapytorioSurfacesAsync(
    statsOverride?: PlayerStats
  ): Promise<CapytorioSavedSurfaceDescriptor[]> {
    const hydratedStats = await this.hydrateOverflowFactoryAsync(statsOverride);
    return listCapytorioEnvelopeSurfaces(hydratedStats.capytorioFactory);
  }

  /**
   * Unified save export supporting:
   * - `scope: 'full'` (full CapyGame profile: progress, factory, settings, world seed, Parkour PB)
   * - `scope: 'factory'` (standalone Capytorio multi-surface factory envelope)
   * - `scope: 'surface:<surfaceId>'` (standalone single planet or space platform + shared player state)
   * in either minified `Compact .txt` (`gzip-base64`, ~85–90% smaller, pure ASCII) or `Plain .json`.
   */
  public static async exportSaveDataAsync(options: {
    scope: SaveExportScope;
    format: SaveExportFormat;
    statsOverride?: PlayerStats;
    settingsOverride?: CapyGameSettings;
    ghostOverride?: QuantizedGhostRun | null;
    proceduralConfigOverride?: ProceduralGameConfig;
  }): Promise<SaveDataExportResult> {
    const {
      scope,
      format,
      statsOverride,
      settingsOverride,
      ghostOverride,
      proceduralConfigOverride,
    } = options;
    const nowMs = Date.now();
    const exportedAtIso = new Date(nowMs).toISOString();
    const dateSlug = exportedAtIso.slice(0, 10);

    const hydratedStats = await this.hydrateOverflowFactoryAsync(statsOverride);
    const compactedFactory = hydratedStats.capytorioFactory
      ? (compactCapytorioSaveEnvelope(
          hydratedStats.capytorioFactory as unknown as Record<string, unknown>
        ).compacted as unknown as CapytorioSaveEnvelope)
      : undefined;

    if (scope === 'full') {
      const cleanStats: PlayerStats = {
        ...this.sanitizePlayerStats(hydratedStats),
        capytorioFactory: compactedFactory,
        capytorioFactoryOverflow: undefined,
      };
      const bundle: CapySaveBundle = {
        schema: 'capygame-save-bundle-v2',
        appVersion: CAPYGAME_VERSION,
        exportedAtIso,
        updatedAtMs: nowMs,
        saveKey: SAVE_KEY,
        settingsKey: SETTINGS_KEY,
        stats: cleanStats,
        settings: this.sanitizeGameSettings(settingsOverride ?? this.loadSettings()),
        proceduralConfig: proceduralConfigOverride ?? loadSavedProceduralConfig(),
        yuzuGhostRun: ghostOverride !== undefined ? ghostOverride : loadBestYuzuGhostRun(),
        firstRunSetupComplete: hasCompletedFirstRunSetup(),
      };
      const compactJson = JSON.stringify(bundle);
      const rawBytes = measureUtf8ByteLength(compactJson);
      const machineCount = countCapytorioEnvelopeMachines(compactedFactory);

      if (format === 'txt') {
        const compressed = await compressUtf8Gzip(compactJson);
        if (compressed) {
          const summary = buildSaveSnapshotSummary({
            stats: cleanStats,
            proceduralConfig: bundle.proceduralConfig,
            yuzuGhostRun: bundle.yuzuGhostRun,
            updatedAtMs: nowMs,
            exportedAtIso,
          });
          const wrapper: CapyCompressedSaveBundle = {
            schema: CAPYGAME_SAVE_BUNDLE_GZIP_SCHEMA,
            encoding: 'gzip-base64',
            appVersion: CAPYGAME_VERSION,
            exportedAtIso,
            updatedAtMs: nowMs,
            rawBytes,
            summary,
            payload: bytesToBase64(compressed.bytes),
          };
          const text = JSON.stringify(wrapper);
          return {
            text,
            fileName: `capygame-save-${dateSlug}.txt`,
            mimeType: 'text/plain;charset=utf-8',
            rawBytes,
            outputBytes: measureUtf8ByteLength(text),
            compressed: true,
            scope,
            format,
            machineCount,
          };
        }
        return {
          text: compactJson,
          fileName: `capygame-save-${dateSlug}.txt`,
          mimeType: 'text/plain;charset=utf-8',
          rawBytes,
          outputBytes: rawBytes,
          compressed: false,
          scope,
          format,
          machineCount,
        };
      }

      const jsonText =
        compactJson.length >= COMPACT_EXPORT_THRESHOLD_BYTES
          ? compactJson
          : JSON.stringify(bundle, null, 2);
      return {
        text: jsonText,
        fileName: `capygame-save-${dateSlug}.json`,
        mimeType: 'application/json',
        rawBytes,
        outputBytes: measureUtf8ByteLength(jsonText),
        compressed: false,
        scope,
        format,
        machineCount,
      };
    }

    if (!compactedFactory) {
      throw new Error('No Capytorio factory save found to export.');
    }

    let targetEnvelope: CapytorioSaveEnvelope;
    let surfaceId: string | undefined;
    let surfaceName: string | undefined;
    let baseFileName: string;

    if (scope.startsWith('surface:')) {
      surfaceId = scope.slice('surface:'.length);
      const extracted = extractSingleSurfaceEnvelope(compactedFactory, surfaceId);
      if (!extracted) {
        throw new Error(`Surface "${surfaceId}" was not found in your saved Capytorio factory.`);
      }
      targetEnvelope = extracted;
      surfaceName = formatCapytorioSurfaceDisplayName(surfaceId, targetEnvelope.spacePlatforms);
      const safeSlug = surfaceId.replace(/[^a-z0-9_-]/gi, '_');
      baseFileName = `capytorio-${safeSlug}-${dateSlug}`;
    } else {
      targetEnvelope = compactedFactory;
      baseFileName = `capytorio-factory-${dateSlug}`;
    }

    const compactEnvelopeJson = JSON.stringify(targetEnvelope);
    const rawBytes = measureUtf8ByteLength(compactEnvelopeJson);
    const totalMachines = countCapytorioEnvelopeMachines(targetEnvelope);
    const surfaceIds = Object.keys(targetEnvelope.surfaces);

    if (format === 'txt') {
      const compressed = await compressUtf8Gzip(compactEnvelopeJson);
      if (compressed) {
        const wrapper: CapyFactoryCompressedExport = {
          schema: CAPYTORIO_FACTORY_EXPORT_GZIP_SCHEMA,
          encoding: 'gzip-base64',
          scope: surfaceId ? 'surface' : 'factory',
          ...(surfaceId ? { surfaceId, surfaceName } : {}),
          appVersion: CAPYGAME_VERSION,
          exportedAtIso,
          updatedAtMs: nowMs,
          rawBytes,
          surfaceIds,
          totalMachines,
          payload: bytesToBase64(compressed.bytes),
        };
        const text = JSON.stringify(wrapper);
        return {
          text,
          fileName: `${baseFileName}.txt`,
          mimeType: 'text/plain;charset=utf-8',
          rawBytes,
          outputBytes: measureUtf8ByteLength(text),
          compressed: true,
          scope,
          format,
          surfaceId,
          surfaceName,
          machineCount: totalMachines,
        };
      }
      return {
        text: compactEnvelopeJson,
        fileName: `${baseFileName}.txt`,
        mimeType: 'text/plain;charset=utf-8',
        rawBytes,
        outputBytes: rawBytes,
        compressed: false,
        scope,
        format,
        surfaceId,
        surfaceName,
        machineCount: totalMachines,
      };
    }

    const jsonText =
      compactEnvelopeJson.length >= COMPACT_EXPORT_THRESHOLD_BYTES
        ? compactEnvelopeJson
        : JSON.stringify(targetEnvelope, null, 2);
    return {
      text: jsonText,
      fileName: `${baseFileName}.json`,
      mimeType: 'application/json',
      rawBytes,
      outputBytes: measureUtf8ByteLength(jsonText),
      compressed: false,
      scope,
      format,
      surfaceId,
      surfaceName,
      machineCount: totalMachines,
    };
  }

  /**
   * Exports a compact gzipped `.json.gz` save backup (`Uint8Array`) containing the full
   * hydrated `capygame-save-bundle-v2` JSON payload.
   */
  public static async exportSaveBundleGzipBytesAsync(
    statsOverride?: PlayerStats,
    settingsOverride?: CapyGameSettings,
    ghostOverride?: QuantizedGhostRun | null,
    proceduralConfigOverride?: ProceduralGameConfig
  ): Promise<{ bytes: Uint8Array; rawBytes: number; gzipped: boolean }> {
    const json = await this.exportSaveBundleJsonAsync(
      statsOverride,
      settingsOverride,
      ghostOverride,
      proceduralConfigOverride
    );
    const compressed = await compressUtf8Gzip(json);
    if (compressed) {
      return {
        bytes: compressed.bytes,
        rawBytes: compressed.rawBytes,
        gzipped: true,
      };
    }
    const rawUtf8 = encodeUtf8Bytes(json);
    return {
      bytes: rawUtf8,
      rawBytes: rawUtf8.byteLength,
      gzipped: false,
    };
  }

  /**
   * Cloud-optimized save bundle export for Google Drive (`CapyGame-Cloud-Save.json`) and
   * Google Play Games (3 MB snapshot limit). Emits plain `capygame-save-bundle-v2` below
   * `CLOUD_GZIP_THRESHOLD_BYTES` (256 KB) and wraps larger megabases inside a self-describing
   * `capygame-save-bundle-v3-gz` (`gzip-base64`) JSON envelope with readable `summary` metadata.
   */
  public static async exportCloudSaveBundleJsonAsync(
    statsOverride?: PlayerStats,
    settingsOverride?: CapyGameSettings,
    ghostOverride?: QuantizedGhostRun | null,
    proceduralConfigOverride?: ProceduralGameConfig,
    gzipThresholdBytes: number = CLOUD_GZIP_THRESHOLD_BYTES
  ): Promise<string> {
    const hydratedStats = await this.hydrateOverflowFactoryAsync(statsOverride);
    const plainJson = this.exportSaveBundleJson(
      hydratedStats,
      settingsOverride,
      ghostOverride,
      proceduralConfigOverride
    );
    const rawBytes = measureUtf8ByteLength(plainJson);
    if (rawBytes < gzipThresholdBytes) {
      return plainJson;
    }
    const compressed = await compressUtf8Gzip(plainJson);
    if (!compressed) {
      return plainJson;
    }
    const nowMs = Date.now();
    const exportedAtIso = new Date(nowMs).toISOString();
    const summary = buildSaveSnapshotSummary({
      stats: hydratedStats,
      proceduralConfig: proceduralConfigOverride ?? loadSavedProceduralConfig(),
      yuzuGhostRun: ghostOverride !== undefined ? ghostOverride : loadBestYuzuGhostRun(),
      updatedAtMs: nowMs,
      exportedAtIso,
    });
    const wrapper: CapyCompressedSaveBundle = {
      schema: CAPYGAME_SAVE_BUNDLE_GZIP_SCHEMA,
      encoding: 'gzip-base64',
      appVersion: CAPYGAME_VERSION,
      exportedAtIso,
      updatedAtMs: nowMs,
      rawBytes,
      summary,
      payload: bytesToBase64(compressed.bytes),
    };
    const wrappedJson = JSON.stringify(wrapper);
    return measureUtf8ByteLength(wrappedJson) < rawBytes ? wrappedJson : plainJson;
  }

  private static buildFactoryImportParseResult(
    envelope: CapytorioSaveEnvelope,
    opts: {
      schema: 'capytorio-factory-export-v1-gz' | 'capytorio-save-envelope';
      explicitScope?: 'factory' | 'surface';
      explicitSurfaceId?: string;
      updatedAtMs?: number;
      exportedAtIso?: string;
      normalizedJsonText: string;
    }
  ): SaveBundleImportResult {
    const surfaceIds = Object.keys(envelope.surfaces);
    const isSurface =
      opts.explicitScope === 'surface' ||
      (opts.explicitScope !== 'factory' && surfaceIds.length === 1);
    const targetSurfaceId = isSurface
      ? opts.explicitSurfaceId && envelope.surfaces[opts.explicitSurfaceId]
        ? opts.explicitSurfaceId
        : surfaceIds[0]
      : undefined;
    const targetSurfaceName = targetSurfaceId
      ? formatCapytorioSurfaceDisplayName(targetSurfaceId, envelope.spacePlatforms)
      : undefined;
    const incomingSurfaceMachineCount = targetSurfaceId
      ? Array.isArray(envelope.surfaces[targetSurfaceId]?.machines)
        ? envelope.surfaces[targetSurfaceId].machines.length
        : 0
      : countCapytorioEnvelopeMachines(envelope);
    const updatedAtMs =
      typeof opts.updatedAtMs === 'number' && Number.isFinite(opts.updatedAtMs) && opts.updatedAtMs > 0
        ? Math.round(opts.updatedAtMs)
        : envelope.meta?.savedAtMs && Number.isFinite(envelope.meta.savedAtMs)
          ? Math.round(envelope.meta.savedAtMs)
          : Date.now();
    const exportedAtIso =
      typeof opts.exportedAtIso === 'string' && opts.exportedAtIso.trim().length > 0
        ? opts.exportedAtIso
        : new Date(updatedAtMs).toISOString();

    const baseStats = this.sanitizePlayerStats(this.loadStats());
    const previewStats: PlayerStats = {
      ...baseStats,
      capytorioFactory: envelope,
      capytorioFactoryOverflow: undefined,
    };
    const settings = this.sanitizeGameSettings(this.loadSettings());
    const summary = buildSaveSnapshotSummary({
      stats: previewStats,
      proceduralConfig: loadSavedProceduralConfig(),
      yuzuGhostRun: loadBestYuzuGhostRun(),
      updatedAtMs,
      exportedAtIso,
    });

    return {
      ok: true,
      schema: opts.schema,
      importKind: isSurface ? 'factory_surface' : 'factory_all',
      exportedAtIso,
      updatedAtMs,
      stats: previewStats,
      settings,
      proceduralConfig: null,
      yuzuGhostRun: null,
      firstRunSetupComplete: null,
      summary,
      warnings: [],
      normalizedJsonText: opts.normalizedJsonText,
      incomingFactoryEnvelope: envelope,
      targetSurfaceId,
      targetSurfaceName,
      incomingSurfaceMachineCount,
      incomingSurfaceIds: surfaceIds,
    };
  }

  public static async parseAndValidateSaveBundleAsync(
    input: string | Uint8Array
  ): Promise<SaveBundleImportResult> {
    let text: string;
    if (input instanceof Uint8Array) {
      if (isGzipBytes(input)) {
        try {
          text = await decompressUtf8Gzip(input);
        } catch (err) {
          return {
            ok: false,
            error:
              err instanceof Error && err.message
                ? `Failed to decompress gzip backup: ${err.message}`
                : 'Failed to decompress gzip backup file.',
          };
        }
      } else {
        text = decodeUtf8Bytes(input);
      }
    } else {
      text = input;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { ok: false, error: 'Invalid JSON syntax. Please check your backup file.' };
    }

    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const rec = parsed as Record<string, unknown>;

      if (rec.schema === CAPYGAME_SAVE_BUNDLE_GZIP_SCHEMA) {
        const wrapper = parsed as Partial<CapyCompressedSaveBundle>;
        if (wrapper.encoding !== 'gzip-base64' || typeof wrapper.payload !== 'string') {
          return {
            ok: false,
            error: 'Malformed compressed save bundle (expected gzip-base64 payload).',
          };
        }
        try {
          const gzBytes = base64ToBytes(wrapper.payload);
          const decompressedJson = await decompressUtf8Gzip(gzBytes);
          const inner = this.parseAndValidateSaveBundle(decompressedJson);
          if (!inner.ok) return inner;
          return {
            ...inner,
            schema: CAPYGAME_SAVE_BUNDLE_GZIP_SCHEMA,
            importKind: 'full_bundle',
            normalizedJsonText: decompressedJson,
          };
        } catch (err) {
          return {
            ok: false,
            error:
              err instanceof Error && err.message
                ? `Failed to decompress backup: ${err.message}`
                : 'Failed to decompress capygame-save-bundle-v3-gz backup.',
          };
        }
      }

      if (rec.schema === CAPYTORIO_FACTORY_EXPORT_GZIP_SCHEMA) {
        const wrapper = parsed as Partial<CapyFactoryCompressedExport>;
        if (wrapper.encoding !== 'gzip-base64' || typeof wrapper.payload !== 'string') {
          return {
            ok: false,
            error: 'Malformed compressed factory export (expected gzip-base64 payload).',
          };
        }
        try {
          const gzBytes = base64ToBytes(wrapper.payload);
          const decompressedJson = await decompressUtf8Gzip(gzBytes);
          const innerRaw = JSON.parse(decompressedJson);
          const envelope = sanitizeCapytorioStateShallow(innerRaw);
          if (!envelope) {
            return {
              ok: false,
              error: 'Compressed factory export does not contain a valid CapytorioSaveEnvelope v2.',
            };
          }
          const explicitScope =
            wrapper.scope === 'surface' || wrapper.scope === 'factory' ? wrapper.scope : undefined;
          return this.buildFactoryImportParseResult(envelope, {
            schema: CAPYTORIO_FACTORY_EXPORT_GZIP_SCHEMA,
            explicitScope,
            explicitSurfaceId: typeof wrapper.surfaceId === 'string' ? wrapper.surfaceId : undefined,
            updatedAtMs: wrapper.updatedAtMs,
            exportedAtIso: wrapper.exportedAtIso,
            normalizedJsonText: decompressedJson,
          });
        } catch (err) {
          return {
            ok: false,
            error:
              err instanceof Error && err.message
                ? `Failed to decompress factory export: ${err.message}`
                : 'Failed to decompress capytorio-factory-export-v1-gz file.',
          };
        }
      }

      if (
        rec.format === CAPYTORIO_SAVE_ENVELOPE_FORMAT_CONST &&
        rec.schemaVersion === CAPYTORIO_SAVE_ENVELOPE_VERSION_CONST
      ) {
        const envelope = sanitizeCapytorioStateShallow(parsed);
        if (!envelope) {
          return {
            ok: false,
            error: 'Malformed Capytorio factory save envelope.',
          };
        }
        return this.buildFactoryImportParseResult(envelope, {
          schema: 'capytorio-save-envelope',
          normalizedJsonText: text,
        });
      }
    }

    const res = this.parseAndValidateSaveBundle(text);
    if (!res.ok) return res;
    return {
      ...res,
      importKind: 'full_bundle',
      normalizedJsonText: text,
    };
  }

  public static async importSaveBundleAsync(
    input: string | Uint8Array
  ): Promise<SaveBundleImportResult> {
    const parsed = await this.parseAndValidateSaveBundleAsync(input);
    if (!parsed.ok) return parsed;
    if (
      (parsed.importKind === 'factory_surface' || parsed.importKind === 'factory_all') &&
      parsed.incomingFactoryEnvelope
    ) {
      const factoryApplied = await this.importCapytorioFactoryExportAsync(
        parsed.incomingFactoryEnvelope,
        {
          mode: parsed.importKind === 'factory_surface' ? 'merge_surface' : 'replace_all',
          targetSurfaceId: parsed.targetSurfaceId,
        }
      );
      if (!factoryApplied.ok) {
        return { ok: false, error: factoryApplied.error };
      }
      return {
        ...parsed,
        stats: factoryApplied.stats,
      };
    }
    const applied = this.importSaveBundleJson(parsed.normalizedJsonText ?? '');
    if (!applied.ok) return applied;
    return {
      ...applied,
      schema: parsed.schema,
      importKind: 'full_bundle',
      normalizedJsonText: parsed.normalizedJsonText,
    };
  }

  /**
   * Imports a standalone Capytorio factory export (either replacing all factory surfaces or
   * safely merging a single planet / space platform into the existing universe while preserving
   * other planets, Forest/Sanctuary stats, settings, world seeds, and Parkour PB).
   */
  public static async importCapytorioFactoryExportAsync(
    envelope: CapytorioSaveEnvelope,
    options: {
      mode: 'replace_all' | 'merge_surface';
      targetSurfaceId?: string;
      includeSharedPlayerState?: boolean;
      statsOverride?: PlayerStats;
    }
  ): Promise<CapytorioFactoryImportResult> {
    const sanitizedIncoming = sanitizeCapytorioStateShallow(envelope);
    if (!sanitizedIncoming) {
      return { ok: false, error: 'Incoming payload is not a valid CapytorioSaveEnvelope v2.' };
    }

    const existingHydrated = await this.hydrateOverflowFactoryAsync(options.statsOverride);
    let nextFactory: CapytorioSaveEnvelope;
    let resolvedSurfaceId: string | undefined;
    let resolvedSurfaceName: string | undefined;
    let surfaceMachineCount = 0;

    if (options.mode === 'merge_surface') {
      const incomingKeys = Object.keys(sanitizedIncoming.surfaces);
      const surfaceId =
        options.targetSurfaceId && sanitizedIncoming.surfaces[options.targetSurfaceId]
          ? options.targetSurfaceId
          : incomingKeys[0];
      if (!surfaceId || !sanitizedIncoming.surfaces[surfaceId]) {
        return {
          ok: false,
          error: 'Single-planet export does not contain a valid surface snapshot.',
        };
      }
      try {
        nextFactory = mergeSingleSurfaceIntoEnvelope(
          existingHydrated.capytorioFactory,
          sanitizedIncoming,
          surfaceId,
          { includeSharedPlayerState: options.includeSharedPlayerState }
        );
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to merge planet snapshot.',
        };
      }
      resolvedSurfaceId = surfaceId;
      resolvedSurfaceName = formatCapytorioSurfaceDisplayName(surfaceId, nextFactory.spacePlatforms);
      surfaceMachineCount = Array.isArray(nextFactory.surfaces[surfaceId]?.machines)
        ? nextFactory.surfaces[surfaceId].machines.length
        : 0;
    } else {
      nextFactory = sanitizedIncoming;
      surfaceMachineCount = countCapytorioEnvelopeMachines(nextFactory);
    }

    const nowMs = Date.now();
    this.ensureLifecycleHooks();
    if (this.saveTimerId !== null) {
      clearTimeout(this.saveTimerId);
      this.saveTimerId = null;
    }
    this.pendingFlush = false;
    this.autosavePaused = false;
    this.pendingExternalMeta = null;
    this.conflictState = null;
    this.queuedOffThreadFactorySave = null;
    clearWorkerSyncedSurfaceEpochs();
    this.localWriteEpoch++;

    const updatedStats: PlayerStats = {
      ...existingHydrated,
      capytorioFactory: nextFactory,
      capytorioFactoryOverflow: undefined,
    };
    this.cachedStats = updatedStats;

    const prebakedFactoryJson = JSON.stringify(nextFactory);
    const factoryBytes = measureUtf8ByteLength(prebakedFactoryJson);
    const overflowsIdb = factoryBytes >= this.factoryOverflowThresholdBytes;

    if (!overflowsIdb) {
      void clearAllFactoryRevisionsInIdb();
      this.persistStatsToStorageRaw(updatedStats, nowMs, false, false, prebakedFactoryJson);
    } else if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      const compactStats: PlayerStats = {
        ...updatedStats,
        capytorioFactory: undefined,
        capytorioFactoryOverflow: undefined,
      };
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(compactStats));
        this.localWriteEpoch++;
        this.recordLocalSaveTimestampMs(nowMs);
      } catch (e) {
        console.warn('Failed to flush compact stats before factory import IDB staging', e);
      }
    }

    this.recordLocalSaveTimestampMs(nowMs);
    const meta = this.writeSaveMeta('import', nowMs);
    this.hasUnsavedLocalChanges = false;
    this.emitCrossTabEvent({
      type: 'resolved',
      action: 'claimed_ownership',
      rev: meta.rev,
    });

    if (overflowsIdb) {
      void this.startTwoPhaseFactoryIdbCommit(updatedStats, prebakedFactoryJson, nowMs, 'import');
    }

    return {
      ok: true,
      stats: updatedStats,
      mode: options.mode,
      targetSurfaceId: resolvedSurfaceId,
      targetSurfaceName: resolvedSurfaceName,
      surfaceMachineCount,
      totalMachines: countCapytorioEnvelopeMachines(nextFactory),
    };
  }

  public static parseAndValidateSaveBundle(jsonText: string): SaveBundleImportResult {
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      return { ok: false, error: 'Invalid JSON syntax. Please check your backup file.' };
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'Backup JSON must be an object containing stats or settings.' };
    }

    const obj = parsed as Record<string, unknown>;
    if (obj.schema === CAPYGAME_SAVE_BUNDLE_GZIP_SCHEMA) {
      return {
        ok: false,
        error:
          'Compressed capygame-save-bundle-v3-gz backup must be parsed asynchronously via parseAndValidateSaveBundleAsync.',
      };
    }
    const warnings: string[] = [];
    const hasStatsKey = typeof obj.stats === 'object' && obj.stats !== null;
    const hasSettingsKey = typeof obj.settings === 'object' && obj.settings !== null;

    if (obj.schema !== 'capygame-save-bundle-v2' || (!hasStatsKey && !hasSettingsKey)) {
      return {
        ok: false,
        error:
          'Unrecognized save format. Expected capygame-save-bundle-v2 (or capygame-save-bundle-v3-gz) with stats and/or settings.',
      };
    }

    const stats = hasStatsKey
      ? this.sanitizePlayerStats(obj.stats, warnings)
      : this.sanitizePlayerStats(this.loadStats());

    const settings = hasSettingsKey
      ? this.sanitizeGameSettings(obj.settings, warnings)
      : this.sanitizeGameSettings(this.loadSettings());

    let proceduralConfig: ProceduralGameConfig | null = null;
    if (
      'proceduralConfig' in obj &&
      obj.proceduralConfig !== null &&
      obj.proceduralConfig !== undefined
    ) {
      const cfgResult = parseAndValidateProceduralConfig(JSON.stringify(obj.proceduralConfig));
      if (cfgResult.ok) {
        proceduralConfig = cfgResult.config;
        for (let i = 0; i < cfgResult.warnings.length; i++) {
          warnings.push(`worldConfig: ${cfgResult.warnings[i]}`);
        }
      } else {
        warnings.push('Ignored malformed proceduralConfig payload in backup.');
      }
    }

    let yuzuGhostRun: QuantizedGhostRun | null = null;
    if ('yuzuGhostRun' in obj && obj.yuzuGhostRun !== null && obj.yuzuGhostRun !== undefined) {
      const validGhost = parseAndValidateGhostRun(obj.yuzuGhostRun);
      if (validGhost) {
        yuzuGhostRun = validGhost;
      } else {
        warnings.push('Ignored malformed yuzuGhostRun payload in backup.');
      }
    }

    const firstRunSetupComplete =
      typeof obj.firstRunSetupComplete === 'boolean' ? obj.firstRunSetupComplete : null;

    const schema = 'capygame-save-bundle-v2' as const;

    const parsedIsoMs =
      typeof obj.exportedAtIso === 'string' ? Date.parse(obj.exportedAtIso) : Number.NaN;
    const updatedAtMs =
      typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs) && obj.updatedAtMs > 0
        ? Math.round(obj.updatedAtMs)
        : Number.isFinite(parsedIsoMs) && parsedIsoMs > 0
          ? Math.round(parsedIsoMs)
          : Date.now();
    const exportedAtIso =
      typeof obj.exportedAtIso === 'string' && obj.exportedAtIso.trim().length > 0
        ? obj.exportedAtIso
        : new Date(updatedAtMs).toISOString();

    const summary = buildSaveSnapshotSummary({
      stats,
      proceduralConfig: proceduralConfig ?? loadSavedProceduralConfig(),
      yuzuGhostRun,
      updatedAtMs,
      exportedAtIso,
    });

    return {
      ok: true,
      schema,
      exportedAtIso,
      updatedAtMs,
      stats,
      settings,
      proceduralConfig,
      yuzuGhostRun,
      firstRunSetupComplete,
      summary,
      warnings,
    };
  }

  public static importSaveBundleJson(jsonText: string): SaveBundleImportResult {
    const res = this.parseAndValidateSaveBundle(jsonText);
    if (!res.ok) return res;

    this.ensureLifecycleHooks();
    if (this.saveTimerId !== null) {
      clearTimeout(this.saveTimerId);
      this.saveTimerId = null;
    }
    this.pendingFlush = false;
    this.autosavePaused = false;
    this.pendingExternalMeta = null;
    this.conflictState = null;
    this.queuedOffThreadFactorySave = null;
    clearWorkerSyncedSurfaceEpochs();
    this.localWriteEpoch++;

    const importedClean: PlayerStats = {
      ...res.stats,
      capytorioFactoryOverflow: undefined,
    };
    this.cachedStats = importedClean;
    this.cachedSettings = res.settings;
    const prebakedFactoryJson = importedClean.capytorioFactory
      ? JSON.stringify(importedClean.capytorioFactory)
      : '';
    const importedFactoryBytes = prebakedFactoryJson
      ? measureUtf8ByteLength(prebakedFactoryJson)
      : 0;
    const overflowsIdb =
      Boolean(importedClean.capytorioFactory) &&
      importedFactoryBytes >= this.factoryOverflowThresholdBytes;

    if (!overflowsIdb) {
      void clearAllFactoryRevisionsInIdb();
      this.persistStatsToStorageRaw(
        importedClean,
        res.updatedAtMs,
        false,
        false,
        prebakedFactoryJson
      );
    } else if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      const compactImported: PlayerStats = {
        ...importedClean,
        capytorioFactory: undefined,
        capytorioFactoryOverflow: undefined,
      };
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(compactImported));
        this.localWriteEpoch++;
        this.recordLocalSaveTimestampMs(res.updatedAtMs);
      } catch (e) {
        console.warn('Failed to flush compact imported CapyGame stats before IDB staging', e);
      }
    }
    this.persistSettingsToStorageRaw(res.settings);
    if (res.proceduralConfig) {
      saveProceduralConfig(res.proceduralConfig);
    }
    if (res.yuzuGhostRun) {
      saveYuzuGhostRunDirect(res.yuzuGhostRun);
    }
    if (res.firstRunSetupComplete === true) {
      markFirstRunSetupComplete();
    }
    this.recordLocalSaveTimestampMs(res.updatedAtMs);
    const meta = this.writeSaveMeta('import', Date.now());
    this.hasUnsavedLocalChanges = false;
    this.emitCrossTabEvent({
      type: 'resolved',
      action: 'claimed_ownership',
      rev: meta.rev,
    });
    if (overflowsIdb) {
      void this.startTwoPhaseFactoryIdbCommit(
        importedClean,
        prebakedFactoryJson,
        res.updatedAtMs,
        'import'
      );
    }
    return res;
  }

  public static loadStats(forceReload: boolean = false): PlayerStats {
    this.ensureLifecycleHooks();
    if (this.cachedStats && !forceReload) return this.cachedStats;
    if (!this.autosavePaused && (forceReload || !this.hasSyncedRevFromStorage)) {
      this.syncRevisionFromStorage();
    }
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(SAVE_KEY);
        if (raw) {
          const loaded = this.sanitizePlayerStats(JSON.parse(raw));
          this.cachedStats = loaded;
          return loaded;
        }
      } catch (e) {
        console.warn(`Failed to parse CapyGame stats from ${SAVE_KEY}`, e);
      }
    }
    const fallback: PlayerStats = structuredClone(INITIAL_PLAYER_STATS);
    this.cachedStats = fallback;
    return fallback;
  }

  private static startTwoPhaseFactoryIdbCommit(
    stats: PlayerStats,
    _factoryJson: string,
    timestampMs: number,
    metaKind: SaveMetaKind = 'save'
  ): Promise<boolean> {
    const capturedEpoch = this.localWriteEpoch;
    const storedMeta = this.readStoredSaveMeta();
    const targetRev = Math.max(this.lastKnownRev, storedMeta?.rev ?? 0) + 1;
    const machineCount = countCapytorioEnvelopeMachines(stats.capytorioFactory);
    const tabId = this.getTabId();

    const commitPromise = (async (): Promise<boolean> => {
      clearWorkerSyncedSurfaceEpochs();
      // Phase 1: Durably stage the oversized factory into IndexedDB v2 (gzipped per-surface blobs)
      const staged = await stageFactorySaveSyncOrIdbFallback({
        rev: targetRev,
        tabId,
        updatedAtMs: timestampMs,
        machineCount,
        overflowThresholdBytes: this.factoryOverflowThresholdBytes,
        factorySnapshot: stats.capytorioFactory,
        forceIdb: true,
      });
      if (!staged.ok) return false;

      // Phase 2: Re-verify same-tab write epoch and multi-tab ownership before committing pointer + revision
      if (this.autosavePaused || capturedEpoch !== this.localWriteEpoch) return false;
      const latestMeta = this.readStoredSaveMeta();
      if (this.isStoredMetaConflicting(latestMeta)) return false;

      const pointer: CapytorioFactoryOverflowPointer = {
        store: FACTORY_IDB_DB_NAME,
        rev: staged.rev,
        bytes: staged.bytes,
        ...(staged.rawBytes !== undefined ? { rawBytes: staged.rawBytes } : {}),
        machineCount: staged.machineCount,
        updatedAtMs: staged.updatedAtMs,
      };
      if (this.cachedStats) {
        this.cachedStats = {
          ...this.cachedStats,
          capytorioFactoryOverflow: pointer,
        };
      }
      const compactStats: PlayerStats = {
        ...stats,
        capytorioFactory: undefined,
        capytorioFactoryOverflow: pointer,
      };
      try {
        if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
          localStorage.setItem(SAVE_KEY, JSON.stringify(compactStats));
          this.localWriteEpoch++;
          this.recordLocalSaveTimestampMs(timestampMs);
          this.writeSaveMeta(metaKind, timestampMs, staged.rev);
          this.hasUnsavedLocalChanges = false;
        }
        await pruneFactoryRevisionsInIdb(staged.rev);
        return true;
      } catch {
        return false;
      }
    })();

    this.pendingIdbCommitPromise = commitPromise;
    return commitPromise;
  }

  /**
   * Offloads factory JSON.stringify(), native gzip compression, and IndexedDB v2
   * per-surface staging to the Save Worker during non-teardown periodic autosaves and
   * tab-hide (`visibilitychange`) flushes. Re-verifies same-tab write epoch and multi-tab
   * ownership right before committing compact localStorage metadata.
   */
  public static startOffThreadFactorySave(
    stats: PlayerStats,
    timestampMs: number = Date.now()
  ): Promise<boolean> {
    if (this.offThreadFactorySaveInFlight) {
      this.queuedOffThreadFactorySave = { stats, timestampMs };
      return this.pendingIdbCommitPromise ?? Promise.resolve(true);
    }

    const commitPromise = (async (): Promise<boolean> => {
      this.offThreadFactorySaveInFlight = true;
      let current: { stats: PlayerStats; timestampMs: number } | null = { stats, timestampMs };
      let lastOk = false;

      try {
        while (current) {
          const item = current;
          current = null;
          const capturedEpoch = this.localWriteEpoch;

          if (!item.stats.capytorioFactory) {
            const persistRes = this.persistStatsToStorageRaw(
              item.stats,
              item.timestampMs,
              false,
              false
            );
            lastOk = persistRes.ok;
          } else {
            const storedMeta = this.readStoredSaveMeta();
            const targetRev = Math.max(this.lastKnownRev, storedMeta?.rev ?? 0) + 1;
            const machineCount = countCapytorioEnvelopeMachines(item.stats.capytorioFactory);
            const tabId = this.getTabId();
            const surfaceEpochs = (
              item.stats.capytorioFactory as unknown as {
                __capySurfaceEpochs?: Record<string, number>;
              }
            )?.__capySurfaceEpochs;

            const staged = await stageFactorySaveOffThread({
              rev: targetRev,
              tabId,
              updatedAtMs: item.timestampMs,
              machineCount,
              overflowThresholdBytes: this.factoryOverflowThresholdBytes,
              factorySnapshot: item.stats.capytorioFactory,
              surfaceEpochs,
            });

            // Re-verify same-tab write epoch and multi-tab ownership before touching localStorage
            if (!staged.ok || this.autosavePaused || capturedEpoch !== this.localWriteEpoch) {
              lastOk = false;
            } else {
              const latestMeta = this.readStoredSaveMeta();
              if (this.isStoredMetaConflicting(latestMeta)) {
                this.hasUnsavedLocalChanges = true;
                this.raiseConflict(
                  latestMeta,
                  latestMeta.kind === 'reset' ? 'external_reset' : 'write_blocked'
                );
                lastOk = false;
              } else if (staged.overflowed) {
                const pointer: CapytorioFactoryOverflowPointer = {
                  store: FACTORY_IDB_DB_NAME,
                  rev: staged.rev,
                  bytes: staged.bytes,
                  ...(staged.rawBytes !== undefined ? { rawBytes: staged.rawBytes } : {}),
                  machineCount: staged.machineCount,
                  updatedAtMs: staged.updatedAtMs,
                };
                this.cachedStats = this.cachedStats
                  ? {
                      ...this.cachedStats,
                      capytorioFactoryOverflow: pointer,
                    }
                  : {
                      ...item.stats,
                      capytorioFactoryOverflow: pointer,
                    };
                const compactStats: PlayerStats = {
                  ...item.stats,
                  capytorioFactory: undefined,
                  capytorioFactoryOverflow: pointer,
                };
                try {
                  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
                    localStorage.setItem(SAVE_KEY, JSON.stringify(compactStats));
                    this.localWriteEpoch++;
                    this.recordLocalSaveTimestampMs(item.timestampMs);
                    this.writeSaveMeta('save', item.timestampMs, staged.rev);
                    this.hasUnsavedLocalChanges = false;
                  }
                  await pruneFactoryRevisionsInIdb(staged.rev);
                  lastOk = true;
                } catch {
                  lastOk = false;
                }
              } else if (typeof staged.factoryJson === 'string') {
                // Assemble inline JSON without re-stringifying capytorioFactory on the main thread
                const shellStats: PlayerStats = {
                  ...item.stats,
                  capytorioFactory: undefined,
                  capytorioFactoryOverflow: undefined,
                };
                const combinedJson = this.assembleStatsJsonWithPrebakedFactory(
                  JSON.stringify(shellStats),
                  staged.factoryJson
                );
                try {
                  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
                    localStorage.setItem(SAVE_KEY, combinedJson);
                    this.localWriteEpoch++;
                    this.recordLocalSaveTimestampMs(item.timestampMs);
                    this.writeSaveMeta('save', item.timestampMs);
                    this.hasUnsavedLocalChanges = false;
                  }
                  if (this.cachedStats?.capytorioFactoryOverflow) {
                    this.cachedStats = {
                      ...this.cachedStats,
                      capytorioFactoryOverflow: undefined,
                    };
                    void clearAllFactoryRevisionsInIdb();
                  }
                  lastOk = true;
                } catch (e) {
                  const isQuotaError =
                    e instanceof Error &&
                    (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED');
                  if (isQuotaError) {
                    const forced = await stageFactorySaveOffThread({
                      rev: targetRev,
                      tabId,
                      updatedAtMs: item.timestampMs,
                      machineCount,
                      overflowThresholdBytes: this.factoryOverflowThresholdBytes,
                      factorySnapshot: item.stats.capytorioFactory,
                      surfaceEpochs,
                      forceIdb: true,
                    });
                    if (
                      forced.ok &&
                      !this.autosavePaused &&
                      capturedEpoch === this.localWriteEpoch
                    ) {
                      const postQuotaMeta = this.readStoredSaveMeta();
                      if (!this.isStoredMetaConflicting(postQuotaMeta)) {
                        const pointer: CapytorioFactoryOverflowPointer = {
                          store: FACTORY_IDB_DB_NAME,
                          rev: forced.rev,
                          bytes: forced.bytes,
                          ...(forced.rawBytes !== undefined ? { rawBytes: forced.rawBytes } : {}),
                          machineCount: forced.machineCount,
                          updatedAtMs: forced.updatedAtMs,
                        };
                        this.cachedStats = this.cachedStats
                          ? {
                              ...this.cachedStats,
                              capytorioFactoryOverflow: pointer,
                            }
                          : {
                              ...item.stats,
                              capytorioFactoryOverflow: pointer,
                            };
                        const compactStats: PlayerStats = {
                          ...item.stats,
                          capytorioFactory: undefined,
                          capytorioFactoryOverflow: pointer,
                        };
                        try {
                          if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
                            localStorage.setItem(SAVE_KEY, JSON.stringify(compactStats));
                            this.localWriteEpoch++;
                            this.recordLocalSaveTimestampMs(item.timestampMs);
                            this.writeSaveMeta('save', item.timestampMs, forced.rev);
                            this.hasUnsavedLocalChanges = false;
                          }
                          await pruneFactoryRevisionsInIdb(forced.rev);
                          lastOk = true;
                        } catch {
                          lastOk = false;
                        }
                      }
                    }
                  } else {
                    lastOk = false;
                  }
                }
              }
            }
          }

          if (this.queuedOffThreadFactorySave) {
            current = this.queuedOffThreadFactorySave;
            this.queuedOffThreadFactorySave = null;
          }
        }
      } finally {
        this.offThreadFactorySaveInFlight = false;
      }

      return lastOk;
    })();

    this.pendingIdbCommitPromise = commitPromise;
    return commitPromise;
  }

  private static persistStatsToStorageRaw(
    stats: PlayerStats,
    timestampMs: number = Date.now(),
    isPageTeardown: boolean = false,
    preferOffThreadFactory: boolean = false,
    prebakedFactoryJson?: string
  ): { ok: boolean; deferredMetaWrite: boolean } {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
      return { ok: false, deferredMetaWrite: false };
    }

    if (
      preferOffThreadFactory &&
      !isPageTeardown &&
      stats.capytorioFactory &&
      canUseFactorySaveWorker()
    ) {
      void this.startOffThreadFactorySave(stats, timestampMs);
      return { ok: true, deferredMetaWrite: true };
    }

    const factoryJson =
      typeof prebakedFactoryJson === 'string' && prebakedFactoryJson.length > 0
        ? prebakedFactoryJson
        : stats.capytorioFactory
          ? JSON.stringify(stats.capytorioFactory)
          : '';
    const exceedsOverflowThreshold =
      Boolean(stats.capytorioFactory) &&
      measureUtf8ByteLength(factoryJson) >= this.factoryOverflowThresholdBytes;

    if (exceedsOverflowThreshold) {
      // Preserve existing overflow pointer synchronously (especially during pagehide/beforeunload)
      // while staging the new revision asynchronously into IndexedDB when not tearing down.
      const existingPointer = stats.capytorioFactoryOverflow;
      const compactStats: PlayerStats = {
        ...stats,
        capytorioFactory: undefined,
        capytorioFactoryOverflow: existingPointer,
      };
      let wroteCore = false;
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(compactStats));
        this.localWriteEpoch++;
        this.recordLocalSaveTimestampMs(timestampMs);
        wroteCore = true;
      } catch (e) {
        console.warn('Failed to flush compact CapyGame stats during IDB overflow', e);
      }
      if (!isPageTeardown) {
        void this.startTwoPhaseFactoryIdbCommit(stats, factoryJson, timestampMs);
        return { ok: wroteCore, deferredMetaWrite: true };
      }
      return { ok: wroteCore, deferredMetaWrite: false };
    }

    try {
      const hadOverflowPointer = Boolean(stats.capytorioFactory && stats.capytorioFactoryOverflow);
      const payloadJson =
        stats.capytorioFactory && factoryJson
          ? this.assembleStatsJsonWithPrebakedFactory(
              JSON.stringify({
                ...stats,
                capytorioFactory: undefined,
                capytorioFactoryOverflow: undefined,
              }),
              factoryJson
            )
          : JSON.stringify(
              hadOverflowPointer ? { ...stats, capytorioFactoryOverflow: undefined } : stats
            );
      localStorage.setItem(SAVE_KEY, payloadJson);
      this.localWriteEpoch++;
      this.recordLocalSaveTimestampMs(timestampMs);
      if (hadOverflowPointer && !isPageTeardown) {
        if (this.cachedStats?.capytorioFactoryOverflow) {
          this.cachedStats = {
            ...this.cachedStats,
            capytorioFactoryOverflow: undefined,
          };
        }
        void clearAllFactoryRevisionsInIdb();
      }
      return { ok: true, deferredMetaWrite: false };
    } catch (e) {
      // On QuotaExceededError, preserve existing IDB pointer (and stage to IDB if not tearing down)
      const isQuotaError =
        e instanceof Error &&
        (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED');
      if (isQuotaError && stats.capytorioFactory) {
        try {
          const compactStats: PlayerStats = {
            ...stats,
            capytorioFactory: undefined,
            capytorioFactoryOverflow: stats.capytorioFactoryOverflow,
          };
          localStorage.setItem(SAVE_KEY, JSON.stringify(compactStats));
          this.localWriteEpoch++;
          this.recordLocalSaveTimestampMs(timestampMs);
          if (!isPageTeardown && factoryJson) {
            void this.startTwoPhaseFactoryIdbCommit(stats, factoryJson, timestampMs);
            console.warn('Storage quota exceeded; saved core CapyGame stats with IndexedDB overflow fallback.');
            return { ok: true, deferredMetaWrite: true };
          }
          console.warn('Storage quota exceeded; saved core CapyGame stats with IndexedDB overflow fallback.');
          return { ok: true, deferredMetaWrite: false };
        } catch (retryErr) {
          console.warn('Failed to flush compact CapyGame stats', retryErr);
          return { ok: false, deferredMetaWrite: false };
        }
      }
      console.warn('Failed to flush CapyGame stats', e);
      return { ok: false, deferredMetaWrite: false };
    }
  }

  private static persistSettingsToStorageRaw(settings: CapyGameSettings): boolean {
    try {
      if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
        return true;
      }
    } catch (e) {
      console.warn('Failed to save CapyGame settings', e);
    }
    return false;
  }

  public static flushPendingSave(
    isPageTeardown: boolean = false,
    preferOffThreadFactory: boolean = false
  ): boolean {
    if (this.saveTimerId !== null) {
      clearTimeout(this.saveTimerId);
      this.saveTimerId = null;
    }
    if (!this.pendingFlush || !this.cachedStats) return false;
    this.pendingFlush = false;
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return false;

    if (this.autosavePaused) {
      this.hasUnsavedLocalChanges = true;
      if (!this.conflictState?.active) {
        const remoteMeta = this.pendingExternalMeta ?? this.readStoredSaveMeta();
        if (remoteMeta) {
          this.raiseConflict(
            remoteMeta,
            remoteMeta.kind === 'reset' ? 'external_reset' : 'write_blocked'
          );
        }
      }
      return false;
    }

    const storedMeta = this.readStoredSaveMeta();
    if (this.isStoredMetaConflicting(storedMeta)) {
      this.hasUnsavedLocalChanges = true;
      this.raiseConflict(
        storedMeta,
        storedMeta.kind === 'reset' ? 'external_reset' : 'write_blocked'
      );
      return false;
    }

    const nowMs = Date.now();
    const useOffThread =
      preferOffThreadFactory &&
      !isPageTeardown &&
      Boolean(this.cachedStats.capytorioFactory) &&
      canUseFactorySaveWorker();
    const persistRes = this.persistStatsToStorageRaw(
      this.cachedStats,
      nowMs,
      isPageTeardown,
      useOffThread
    );
    if (persistRes.ok && !persistRes.deferredMetaWrite) {
      this.writeSaveMeta('save', nowMs);
      this.hasUnsavedLocalChanges = false;
    }
    return persistRes.ok;
  }

  /**
   * Prevents non-factory callers holding an older React `stats` snapshot (e.g., mode switch,
   * orbit transition, or coin update) from accidentally wiping an active `capytorioFactory`
   * or replacing a newer IndexedDB `capytorioFactoryOverflow` pointer with a pruned revision.
   */
  private static readStoredFactoryFieldsFallback(): {
    capytorioFactory?: PlayerStats['capytorioFactory'];
    capytorioFactoryOverflow?: CapytorioFactoryOverflowPointer;
  } | null {
    try {
      if (typeof window === 'undefined' || typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<PlayerStats> | null;
      if (!parsed || typeof parsed !== 'object') return null;
      if (!parsed.capytorioFactory && !parsed.capytorioFactoryOverflow) return null;
      return {
        capytorioFactory: parsed.capytorioFactory,
        capytorioFactoryOverflow: parsed.capytorioFactoryOverflow,
      };
    } catch {
      return null;
    }
  }

  private static mergePreservedFactoryFields(incoming: PlayerStats): PlayerStats {
    const prev = this.cachedStats ?? this.readStoredFactoryFieldsFallback();
    if (!prev) return incoming;
    if (incoming.capytorioFactory) {
      // Caller supplied a fresh factory snapshot; keep latest overflow pointer metadata if present
      if (
        prev.capytorioFactoryOverflow &&
        (!incoming.capytorioFactoryOverflow ||
          prev.capytorioFactoryOverflow.rev > incoming.capytorioFactoryOverflow.rev)
      ) {
        return {
          ...incoming,
          capytorioFactoryOverflow: prev.capytorioFactoryOverflow,
        };
      }
      return incoming;
    }
    const preserveFactory = prev.capytorioFactory;
    const preserveOverflow =
      prev.capytorioFactoryOverflow &&
      (!incoming.capytorioFactoryOverflow ||
        prev.capytorioFactoryOverflow.rev > incoming.capytorioFactoryOverflow.rev)
        ? prev.capytorioFactoryOverflow
        : incoming.capytorioFactoryOverflow;
    if (
      preserveFactory !== incoming.capytorioFactory ||
      preserveOverflow !== incoming.capytorioFactoryOverflow
    ) {
      return {
        ...incoming,
        ...(preserveFactory ? { capytorioFactory: preserveFactory } : {}),
        ...(preserveOverflow ? { capytorioFactoryOverflow: preserveOverflow } : {}),
      };
    }
    return incoming;
  }

  public static scheduleSaveStats(stats: PlayerStats, delayMs: number = 250): void {
    this.ensureLifecycleHooks();
    this.cachedStats = this.mergePreservedFactoryFields(stats);
    this.hasUnsavedLocalChanges = true;
    if (this.autosavePaused) {
      if (this.saveTimerId !== null) {
        clearTimeout(this.saveTimerId);
        this.saveTimerId = null;
      }
      this.pendingFlush = false;
      if (!this.conflictState?.active) {
        const remoteMeta = this.pendingExternalMeta ?? this.readStoredSaveMeta();
        if (remoteMeta) {
          this.raiseConflict(
            remoteMeta,
            remoteMeta.kind === 'reset' ? 'external_reset' : 'external_update'
          );
        }
      }
      return;
    }
    this.pendingFlush = true;
    if (this.saveTimerId !== null) {
      clearTimeout(this.saveTimerId);
    }
    this.saveTimerId = setTimeout(() => {
      this.saveTimerId = null;
      this.flushPendingSave(false, true);
    }, delayMs);
    (this.saveTimerId as unknown as { unref?: () => void }).unref?.();
  }

  public static saveStats(stats: PlayerStats): boolean {
    this.ensureLifecycleHooks();
    this.cachedStats = this.mergePreservedFactoryFields(stats);
    this.hasUnsavedLocalChanges = true;
    this.pendingFlush = true;
    if (this.inLifecycleFlush) {
      if (this.saveTimerId !== null) {
        clearTimeout(this.saveTimerId);
        this.saveTimerId = null;
      }
      return true;
    }
    return this.flushPendingSave();
  }

  public static resetStats(): PlayerStats {
    this.ensureLifecycleHooks();
    if (this.saveTimerId !== null) {
      clearTimeout(this.saveTimerId);
      this.saveTimerId = null;
    }
    this.pendingFlush = false;
    this.autosavePaused = false;
    this.pendingExternalMeta = null;
    this.conflictState = null;
    this.queuedOffThreadFactorySave = null;
    this.localWriteEpoch++;

    clearPersistedLocationRoute();
    clearPersistedGameWindowState();
    void clearAllFactoryRevisionsInIdb();
    const fresh: PlayerStats = structuredClone(INITIAL_PLAYER_STATS);
    this.cachedStats = fresh;
    const nowMs = Date.now();
    this.persistStatsToStorageRaw(fresh, nowMs, false);
    const meta = this.writeSaveMeta('reset', nowMs);
    this.hasUnsavedLocalChanges = false;
    this.emitCrossTabEvent({
      type: 'resolved',
      action: 'claimed_ownership',
      rev: meta.rev,
    });
    return fresh;
  }

  public static loadSettings(forceReload: boolean = false): CapyGameSettings {
    this.ensureLifecycleHooks();
    if (this.cachedSettings && !forceReload) return this.cachedSettings;
    if (!this.autosavePaused && (forceReload || !this.hasSyncedRevFromStorage)) {
      this.syncRevisionFromStorage();
    }
    try {
      if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(SETTINGS_KEY);
        if (raw) {
          const loaded = this.sanitizeGameSettings(JSON.parse(raw));
          this.cachedSettings = loaded;
          return loaded;
        }
      }
    } catch (e) {
      console.warn('Failed to load CapyGame settings', e);
    }
    const fallback: CapyGameSettings = { ...DEFAULT_CAPY_SETTINGS };
    this.cachedSettings = fallback;
    return fallback;
  }

  public static saveSettings(settings: CapyGameSettings): boolean {
    this.ensureLifecycleHooks();
    this.cachedSettings = settings;
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return false;

    if (this.autosavePaused) {
      this.hasUnsavedLocalChanges = true;
      if (!this.conflictState?.active) {
        const remoteMeta = this.pendingExternalMeta ?? this.readStoredSaveMeta();
        if (remoteMeta) {
          this.raiseConflict(
            remoteMeta,
            remoteMeta.kind === 'reset' ? 'external_reset' : 'write_blocked'
          );
        }
      }
      return false;
    }

    const storedMeta = this.readStoredSaveMeta();
    if (this.isStoredMetaConflicting(storedMeta)) {
      this.hasUnsavedLocalChanges = true;
      this.raiseConflict(
        storedMeta,
        storedMeta.kind === 'reset' ? 'external_reset' : 'write_blocked'
      );
      return false;
    }

    const ok = this.persistSettingsToStorageRaw(settings);
    if (ok) {
      this.writeSaveMeta('settings', Date.now());
    }
    return ok;
  }

  public static getMutationBonuses(stats: PlayerStats) {
    let speedBonus = 0;
    let magnetBonus = 0;
    for (const mutId of stats.activeMutations) {
      const m = SPORE_MUTATIONS.find((item) => item.id === mutId);
      if (m) {
        speedBonus += m.speedBonus;
        magnetBonus += m.magnetBonus;
      }
    }
    return { speedBonus, magnetBonus };
  }

  public static recordProgress(
    stats: PlayerStats,
    dnaAmount: number = 0,
    mode?: PlayStyle,
    modeScore?: number,
    coinMultiplierBonus: number = 1.0
  ): PlayerStats {
    const finalDna = Math.max(0, Math.round(dnaAmount));
    const prestigeMult = Math.max(1, stats.prestigeLevel || 1);
    const statueLevels = (stats.buildings || []).reduce(
      (sum, b) => (b.type === 'capy_statue' ? sum + Math.max(1, b.level || 1) : sum),
      0
    );
    const statueMult = 1 + statueLevels * 0.15;
    const bonusCoins =
      finalDna > 0
        ? Math.max(1, Math.round(finalDna * 2 * prestigeMult * statueMult * coinMultiplierBonus))
        : 0;

    const next: PlayerStats = {
      ...stats,
      dna: stats.dna + finalDna,
      coins: (stats.coins || 0) + bonusCoins,
    };

    if (mode && typeof modeScore === 'number') {
      if (mode === 'spore' && modeScore > next.highScoreSpore) {
        next.highScoreSpore = Math.round(modeScore);
      } else if (mode === 'capytorio' && modeScore > next.highScoreCapytorio) {
        next.highScoreCapytorio = Math.round(modeScore);
      } else if (mode === 'runner' && modeScore > next.highScoreRunner) {
        next.highScoreRunner = Math.round(modeScore);
      } else if (mode === 'fallguys' && modeScore > next.highScoreFallGuys) {
        next.highScoreFallGuys = Math.round(modeScore);
      }
    }

    this.scheduleSaveStats(next);
    return next;
  }

  public static getBuildingCoinCost(
    type: BuildingType,
    costMultiplier: number = 1.0
  ): number {
    const base = BUILDING_CATALOG.find((b) => b.type === type)?.coinCost ?? 10;
    return Math.max(0, Math.round(base * costMultiplier));
  }

  public static getBuildingUpgradeCoinCost(
    type: BuildingType,
    currentLevel: number,
    costMultiplier: number = 1.0
  ): number {
    return Math.max(
      5,
      Math.round(this.getBuildingCoinCost(type, costMultiplier) * 0.75 * Math.max(1, currentLevel))
    );
  }

  public static getAbilityUpgradeDnaCost(currentLevel: number): number {
    return 5 * Math.max(1, currentLevel);
  }

  public static getCosmeticCoinCost(hatId: string): number {
    return COSMETIC_COIN_COSTS[hatId] ?? 15;
  }

  public static getPrestigeDnaCost(prestigeLevel: number): number {
    return PRESTIGE_BASE_DNA_COST * Math.max(1, prestigeLevel || 1);
  }

  public static upgradeBuilding(
    stats: PlayerStats,
    buildingId: string,
    costMultiplier: number = 1.0
  ): PlayerStats | null {
    const building = stats.buildings.find((b) => b.id === buildingId);
    if (!building) return null;

    const coinCost = this.getBuildingUpgradeCoinCost(
      building.type,
      building.level,
      costMultiplier
    );
    const currentCoins = stats.coins ?? 0;
    if (currentCoins < coinCost) return null;

    const updatedBuildings = stats.buildings.map((b) =>
      b.id === buildingId ? { ...b, level: b.level + 1 } : b
    );

    const updated: PlayerStats = {
      ...stats,
      coins: currentCoins - coinCost,
      buildings: updatedBuildings,
    };
    this.saveStats(updated);
    return updated;
  }

  public static placeBuilding(
    stats: PlayerStats,
    type: WorldBuilding['type'],
    name: string,
    x: number,
    z: number,
    description: string,
    costMultiplier: number = 1.0
  ): PlayerStats | null {
    const coinCost = this.getBuildingCoinCost(type, costMultiplier);
    const currentCoins = stats.coins ?? 0;
    if (currentCoins < coinCost) return null;

    const newBuilding: WorldBuilding = {
      id: 'b_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      type,
      name,
      level: 1,
      x,
      z,
      description,
    };
    const updated: PlayerStats = {
      ...stats,
      coins: currentCoins - coinCost,
      buildings: [...stats.buildings, newBuilding],
    };
    this.saveStats(updated);
    return updated;
  }

  public static buyUpgrade(
    stats: PlayerStats,
    upgradeKey: keyof PlayerStats['upgrades']
  ): PlayerStats | null {
    const currentLevel = stats.upgrades[upgradeKey] || 1;
    const dnaCost = this.getAbilityUpgradeDnaCost(currentLevel);
    if (stats.dna < dnaCost) return null;

    const updated: PlayerStats = {
      ...stats,
      dna: stats.dna - dnaCost,
      upgrades: {
        ...stats.upgrades,
        [upgradeKey]: currentLevel + 1,
      },
    };
    this.saveStats(updated);
    return updated;
  }

  public static unlockOrToggleMutation(
    stats: PlayerStats,
    mutationId: MutationId
  ): { stats: PlayerStats; action: 'unlocked' | 'toggled' } | null {
    const mut = SPORE_MUTATIONS.find((m) => m.id === mutationId);
    if (!mut) return null;

    const prevUnlocked = stats.unlockedMutations ?? [...stats.activeMutations];

    if (stats.activeMutations.includes(mutationId)) {
      const ensuredUnlocked = prevUnlocked.includes(mutationId)
        ? prevUnlocked
        : [...prevUnlocked, mutationId];
      const updated: PlayerStats = {
        ...stats,
        activeMutations: stats.activeMutations.filter((id) => id !== mutationId),
        unlockedMutations: ensuredUnlocked,
      };
      this.saveStats(updated);
      return { stats: updated, action: 'toggled' };
    }

    if (prevUnlocked.includes(mutationId)) {
      const nextMutations = [...stats.activeMutations, mutationId];
      const updated: PlayerStats = {
        ...stats,
        activeMutations: nextMutations,
        unlockedMutations: prevUnlocked,
        evolutionStage: Math.max(stats.evolutionStage, prevUnlocked.length + 1),
      };
      this.saveStats(updated);
      return { stats: updated, action: 'toggled' };
    }

    if (stats.dna < mut.dnaCost) return null;

    const nextUnlocked = [...prevUnlocked, mutationId];
    const nextMutations = [...stats.activeMutations, mutationId];
    const updated: PlayerStats = {
      ...stats,
      dna: stats.dna - mut.dnaCost,
      activeMutations: nextMutations,
      unlockedMutations: nextUnlocked,
      evolutionStage: Math.max(stats.evolutionStage, nextUnlocked.length + 1),
    };
    this.saveStats(updated);
    return { stats: updated, action: 'unlocked' };
  }

  public static unlockOrEquipCosmetic(
    stats: PlayerStats,
    hatId: string
  ): { stats: PlayerStats; action: 'equipped' | 'unlocked' } | null {
    const unlocked = stats.unlockedCosmetics ?? ['yuzu'];
    if (unlocked.includes(hatId)) {
      const updated: PlayerStats = { ...stats, activeHat: hatId };
      this.saveStats(updated);
      return { stats: updated, action: 'equipped' };
    }

    const coinCost = this.getCosmeticCoinCost(hatId);
    const currentCoins = stats.coins ?? 0;
    if (currentCoins < coinCost) return null;

    const updated: PlayerStats = {
      ...stats,
      coins: currentCoins - coinCost,
      activeHat: hatId,
      unlockedCosmetics: [...unlocked, hatId],
    };
    this.saveStats(updated);
    return { stats: updated, action: 'unlocked' };
  }

  public static unlockCosmicInstrument(
    stats: PlayerStats,
    instrument: 'markers' | 'rescaler',
    currency: 'dna' | 'coins'
  ): PlayerStats | null {
    if (instrument === 'markers') {
      if (stats.unlockedObjectMarkers) return stats;
      if (currency === 'dna') {
        if (stats.dna < OBJECT_MARKERS_DNA_COST) return null;
        const updated: PlayerStats = {
          ...stats,
          dna: stats.dna - OBJECT_MARKERS_DNA_COST,
          unlockedObjectMarkers: true,
        };
        this.saveStats(updated);
        return updated;
      }
      if ((stats.coins ?? 0) < OBJECT_MARKERS_COIN_COST) return null;
      const updated: PlayerStats = {
        ...stats,
        coins: (stats.coins ?? 0) - OBJECT_MARKERS_COIN_COST,
        unlockedObjectMarkers: true,
      };
      this.saveStats(updated);
      return updated;
    }

    if (stats.unlockedRealityRescaler) return stats;
    if (currency === 'dna') {
      if (stats.dna < REALITY_RESCALER_DNA_COST) return null;
      const updated: PlayerStats = {
        ...stats,
        dna: stats.dna - REALITY_RESCALER_DNA_COST,
        unlockedRealityRescaler: true,
      };
      this.saveStats(updated);
      return updated;
    }
    if ((stats.coins ?? 0) < REALITY_RESCALER_COIN_COST) return null;
    const updated: PlayerStats = {
      ...stats,
      coins: (stats.coins ?? 0) - REALITY_RESCALER_COIN_COST,
      unlockedRealityRescaler: true,
    };
    this.saveStats(updated);
    return updated;
  }

  public static prestige(stats: PlayerStats): PlayerStats | null {
    const currentPrestige = Math.max(1, stats.prestigeLevel || 1);
    const reqDna = this.getPrestigeDnaCost(currentPrestige);
    if (stats.dna < reqDna) return null;

    const updated: PlayerStats = {
      ...stats,
      dna: stats.dna - reqDna,
      coins: (stats.coins || 0) + 50 * currentPrestige,
      prestigeLevel: currentPrestige + 1,
    };
    this.saveStats(updated);
    return updated;
  }

  public static discoverForestSpecimen(
    stats: PlayerStats,
    specimenId: ForestMicroSpecimenId
  ): { stats: PlayerStats; isNew: boolean } {
    const merged = mergeDiscoveredSpecimen(stats.discoveredForestSpecimens, specimenId);
    if (!merged.isNew) {
      return { stats, isNew: false };
    }
    const updated: PlayerStats = {
      ...stats,
      discoveredForestSpecimens: merged.list,
    };
    this.scheduleSaveStats(updated, 150);
    return { stats: updated, isNew: true };
  }

  public static recordBountyProgress(
    stats: PlayerStats,
    eventType: BountyEventType,
    amount: number = 1
  ): { stats: PlayerStats; completed: BountyCatalogSpec[] } {
    const res = applyBountyEvent(stats.bounties, eventType, amount);
    if (!res.changed) {
      return { stats, completed: [] };
    }
    let bonusCoins = 0;
    let bonusDna = 0;
    for (let i = 0; i < res.completedBounties.length; i++) {
      bonusCoins += res.completedBounties[i].coinReward;
      bonusDna += res.completedBounties[i].dnaReward;
    }
    const updated: PlayerStats = {
      ...stats,
      coins: (stats.coins || 0) + bonusCoins,
      dna: (stats.dna || 0) + bonusDna,
      bounties: res.nextItems,
    };
    this.scheduleSaveStats(updated, 200);
    return { stats: updated, completed: res.completedBounties };
  }
}
