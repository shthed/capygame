/**
 * Lightweight browser save-storage analyzer and non-destructive storage compactor.
 *
 * Strictly zero imports from `three` or `feature-capytorio-*` so it stays isolated
 * inside the lazy `CapySettingsModal` chunk and never enlarges the cold-boot graph.
 */

import {
  clearAllFactoryRevisionsInIdb,
  FACTORY_IDB_DB_NAME,
  inspectFactoryIdbStorageAsync,
  pruneFactoryRevisionsInIdb,
  readFactoryEnvelopeFromIdb,
  stageFactorySaveSyncOrIdbFallback,
  type FactoryIdbManifestRecord,
} from './FactoryIndexedDbStore';
import { collectManifestBlobHashes } from './FactoryIdbV2Codec';
import {
  FACTORY_IDB_OVERFLOW_BYTES,
  ProgressionService,
  SAVE_META_KEY,
} from './ProgressionService';
import type { CapytorioFactoryOverflowPointer, PlayerStats } from '../types';
import {
  CAPYTORIO_SAVE_ENVELOPE_FORMAT_CONST,
  CAPYTORIO_SAVE_ENVELOPE_VERSION_CONST,
  countCapytorioEnvelopeMachines,
} from '@capytorio/CapytorioStateGuard';
import type { CapytorioSaveEnvelope } from '@capytorio/index';

export const LOCAL_STORAGE_BUDGET_BYTES = 5 * 1024 * 1024; // 5 MiB standard browser localStorage quota

const SAVE_V3_KEY = 'capy_game_save_v3';
const LEGACY_SAVE_KEYS = ['capy_game_save_v2', 'capy_game_save_v1'] as const;
const SETTINGS_KEY = 'capy_game_settings_v1';
const PROCEDURAL_CONFIG_KEY = 'capy_game_procedural_config_v1';
const YUZU_GHOST_KEY = 'capy_game_yuzu_ghost_v1';
const CUSTOM_LUA_KEY = 'capy_capytorio_custom_lua_v1';
const NAV_LOCAL_KEYS = [
  SAVE_META_KEY,
  'capy_game_save_updated_ms',
  'capy_game_last_route_v1',
  'capy_game_window_state_v1',
  'capy_game_onboarding_v1',
] as const;
const NAV_SESSION_KEYS = [
  'capy_game_last_route_v1',
  'capy_game_window_state_v1',
  'capy_chunk_reload_guard_v1',
  'capy_return_to_surface',
] as const;

export interface StorageSubItem {
  id: string;
  label: string;
  bytes: number;
  detail?: string;
}

export interface StorageCategoryEntry {
  id: string;
  label: string;
  backend: 'localStorage' | 'IndexedDB' | 'sessionStorage';
  bytes: number;
  sharePct: number;
  barColorClass: string;
  dotColorClass: string;
  detail: string;
  storageKeys: string[];
  subItems?: StorageSubItem[];
}

export interface CapytorioStorageBreakdown {
  present: boolean;
  storageMode: 'inline' | 'indexeddb' | 'none';
  totalBytes: number;
  rawBytes: number;
  compressed: boolean;
  compressionSavingsPct: number;
  surfaceCount: number;
  totalMachines: number;
  idbRevisionCount: number;
  staleIdbBytes: number;
  surfaces: StorageSubItem[];
  components: StorageSubItem[];
}

export interface StorageOptimizationHints {
  hasLegacySaveKeys: boolean;
  legacySaveBytes: number;
  hasPrettyProceduralConfig: boolean;
  prettyConfigSavableBytes: number;
  staleIdbRevisionCount: number;
  staleIdbBytes: number;
  hasCompactableFactoryDefaults: boolean;
  estimatedCompactableFactoryBytes: number;
  totalReclaimableBytes: number;
}

export interface StorageAnalysisReport {
  analyzedAtMs: number;
  totalBytes: number;
  localStorageBytes: number;
  indexedDbBytes: number;
  sessionStorageBytes: number;
  localStorageBudgetBytes: number;
  browserQuotaBytes: number | null;
  browserUsageBytes: number | null;
  categories: StorageCategoryEntry[];
  capytorioBreakdown: CapytorioStorageBreakdown;
  optimizationHints: StorageOptimizationHints;
}

export interface StorageCompactionResult {
  bytesReclaimed: number;
  actions: string[];
}

const textEncoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

export function measureUtf8Bytes(text: string): number {
  if (!text) return 0;
  if (textEncoder) {
    return textEncoder.encode(text).byteLength;
  }
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i++;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

export function measureJsonBytes(value: unknown): number {
  if (value === undefined) return 0;
  try {
    return measureUtf8Bytes(JSON.stringify(value));
  } catch {
    return 0;
  }
}

export function formatStorageBytes(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? Math.round(bytes) : 0;
  if (safe < 1024) return `${safe} B`;
  if (safe < 1024 * 1024) {
    const kb = safe / 1024;
    return kb >= 100 ? `${kb.toFixed(0)} KB` : `${kb.toFixed(1)} KB`;
  }
  const mb = safe / (1024 * 1024);
  return `${mb.toFixed(2)} MB`;
}

function formatSurfaceDisplayName(surfaceId: string): string {
  switch (surfaceId) {
    case 'capys_world':
      return 'Capys World';
    case 'lava_world':
      return 'Lava World';
    case 'swamp_world':
      return 'Swamp World';
    case 'zappy_world':
      return 'Zappy World';
    case 'penguin_world':
      return 'Penguin World';
    default:
      if (surfaceId.startsWith('space_platform')) {
        const suffix = surfaceId.replace(/^space_platform_?/, '');
        return suffix ? `Space Platform #${suffix}` : 'Space Platform';
      }
      return surfaceId;
  }
}

function safeReadStorageItem(storage: Storage | undefined | null, key: string): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function listStorageKeys(storage: Storage | undefined | null): string[] {
  if (!storage) return [];
  try {
    if (typeof storage.length === 'number' && typeof storage.key === 'function') {
      const keys: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (typeof k === 'string') keys.push(k);
      }
      return keys;
    }
  } catch {
    // Ignore storage enumeration failures
  }
  return [];
}

function isPlainEmptyObject(v: unknown): boolean {
  return Boolean(v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v as object).length === 0);
}

/**
 * Strips redundant verbose default fields from a single `CapytorioSurfaceSnapshot`
 * without altering gameplay values or breaking Envelope v2 hydration.
 */
function compactCapytorioSurfaceSnapshot(
  surface: Record<string, unknown>
): { compacted: Record<string, unknown>; changed: boolean } {
  let changed = false;
  const out: Record<string, unknown> = { ...surface };

  if (Array.isArray(surface.machines)) {
    const wires = Array.isArray(surface.circuitWires) ? surface.circuitWires : [];
    const referencedIds = new Set<number>();
    for (let i = 0; i < wires.length; i++) {
      const w = wires[i] as Record<string, unknown> | null;
      if (!w) continue;
      if (typeof w.machineIdA === 'number') referencedIds.add(w.machineIdA);
      if (typeof w.machineIdB === 'number') referencedIds.add(w.machineIdB);
      if (typeof w.fromMachineId === 'number') referencedIds.add(w.fromMachineId);
      if (typeof w.toMachineId === 'number') referencedIds.add(w.toMachineId);
    }
    const spoilage =
      surface.spoilageState && typeof surface.spoilageState === 'object'
        ? (surface.spoilageState as {
            slotStacks?: Array<[string, ...number[]]>;
            buckets?: Array<[string, number]>;
          })
        : null;
    if (spoilage) {
      const addSpoilageRef = (key: unknown) => {
        if (typeof key !== 'string') return;
        const prefixLen = key.startsWith('c:') || key.startsWith('m:') ? 2 : key.startsWith('silo:') ? 5 : 0;
        if (prefixLen === 0) return;
        const c2 = key.indexOf(':', prefixLen);
        if (c2 > prefixLen) {
          const mid = Number(key.slice(prefixLen, c2));
          if (Number.isFinite(mid)) referencedIds.add(mid);
        }
      };
      if (Array.isArray(spoilage.slotStacks)) {
        for (let i = 0; i < spoilage.slotStacks.length; i++) {
          addSpoilageRef(spoilage.slotStacks[i]?.[0]);
        }
      }
      if (Array.isArray(spoilage.buckets)) {
        for (let i = 0; i < spoilage.buckets.length; i++) {
          addSpoilageRef(spoilage.buckets[i]?.[0]);
        }
      }
    }

    let anyMachineChanged = false;
    const nextMachines = surface.machines.map((rawM) => {
      if (!rawM || typeof rawM !== 'object' || Array.isArray(rawM)) return rawM;
      const m = { ...(rawM as Record<string, unknown>) };
      let mChanged = false;
      if ('id' in m && typeof m.id === 'number' && !referencedIds.has(m.id)) {
        delete m.id;
        mChanged = true;
      }
      if ('inputBuffer' in m && isPlainEmptyObject(m.inputBuffer)) {
        delete m.inputBuffer;
        mChanged = true;
      }
      if ('outputBuffer' in m && isPlainEmptyObject(m.outputBuffer)) {
        delete m.outputBuffer;
        mChanged = true;
      }
      if ('beltItems' in m && Array.isArray(m.beltItems)) {
        if (m.beltItems.length === 0) {
          delete m.beltItems;
          mChanged = true;
        } else {
          let beltChanged = false;
          const nextBelt = m.beltItems.map((bi) => {
            if (bi && typeof bi === 'object' && (bi as Record<string, unknown>).lane === 0) {
              const copy = { ...(bi as Record<string, unknown>) };
              delete copy.lane;
              beltChanged = true;
              return copy;
            }
            return bi;
          });
          if (beltChanged) {
            m.beltItems = nextBelt;
            mChanged = true;
          }
        }
      }
      if (m.splitterInputPriority === 'none') {
        delete m.splitterInputPriority;
        mChanged = true;
      }
      if (m.splitterOutputPriority === 'none') {
        delete m.splitterOutputPriority;
        mChanged = true;
      }
      if (m.splitterFilterItem === null) {
        delete m.splitterFilterItem;
        mChanged = true;
      }
      if (m.inserterFilterMode === 'whitelist') {
        delete m.inserterFilterMode;
        mChanged = true;
      }
      if (Array.isArray(m.inserterFilters) && m.inserterFilters.length === 0) {
        delete m.inserterFilters;
        mChanged = true;
      }
      if (m.inserterStackLimit === null) {
        delete m.inserterStackLimit;
        mChanged = true;
      }
      if (m.chestSlotLimit === null) {
        delete m.chestSlotLimit;
        mChanged = true;
      }
      if (mChanged) anyMachineChanged = true;
      return mChanged ? m : rawM;
    });
    if (anyMachineChanged) {
      out.machines = nextMachines;
      changed = true;
    }
  }

  if (Array.isArray(out.harvestedTrees) && out.harvestedTrees.length === 0) {
    delete out.harvestedTrees;
    changed = true;
  }
  if (isPlainEmptyObject(out.landingPadStorage)) {
    delete out.landingPadStorage;
    changed = true;
  }

  return { compacted: changed ? out : surface, changed };
}

/**
 * Compacts verbose default fields inside a parsed `CapytorioSaveEnvelope v2`
 * (each surface snapshot under `surfaces` plus optional player defaults) cleanly.
 */
function compactCapytorioSaveEnvelope(
  envelope: Record<string, unknown>
): { compacted: Record<string, unknown>; changed: boolean } {
  if (
    envelope.format !== CAPYTORIO_SAVE_ENVELOPE_FORMAT_CONST ||
    envelope.schemaVersion !== CAPYTORIO_SAVE_ENVELOPE_VERSION_CONST ||
    !envelope.surfaces ||
    typeof envelope.surfaces !== 'object' ||
    Array.isArray(envelope.surfaces)
  ) {
    return { compacted: envelope, changed: false };
  }

  let changed = false;
  const out: Record<string, unknown> = { ...envelope };

  const nextSurfaces: Record<string, unknown> = {};
  let surfacesChanged = false;
  for (const [sid, rawSurface] of Object.entries(envelope.surfaces as Record<string, unknown>)) {
    if (rawSurface && typeof rawSurface === 'object' && !Array.isArray(rawSurface)) {
      const res = compactCapytorioSurfaceSnapshot(rawSurface as Record<string, unknown>);
      nextSurfaces[sid] = res.compacted;
      if (res.changed) surfacesChanged = true;
    } else {
      nextSurfaces[sid] = rawSurface;
    }
  }
  if (surfacesChanged) {
    out.surfaces = nextSurfaces;
    changed = true;
  }

  if (envelope.player && typeof envelope.player === 'object' && !Array.isArray(envelope.player)) {
    const player = { ...(envelope.player as Record<string, unknown>) };
    let playerChanged = false;
    if (Array.isArray(player.completedMilestones) && player.completedMilestones.length === 0) {
      delete player.completedMilestones;
      playerChanged = true;
    }
    if (player.altModeEnabled === true) {
      delete player.altModeEnabled;
      playerChanged = true;
    }
    if (Array.isArray(player.blueprintLibrary) && player.blueprintLibrary.length === 0) {
      delete player.blueprintLibrary;
      playerChanged = true;
    }
    if (Array.isArray(player.recentTools) && player.recentTools.length === 0) {
      delete player.recentTools;
      playerChanged = true;
    }
    if (playerChanged) {
      out.player = player;
      changed = true;
    }
  }

  return { compacted: changed ? out : envelope, changed };
}

function analyzeCapytorioFactoryObject(
  factoryObj: Record<string, unknown>,
  storageMode: 'inline' | 'indexeddb',
  totalBytes: number,
  rawBytes: number,
  compressed: boolean,
  idbRevisionCount: number,
  staleIdbBytes: number,
  surfaceDiskBytesById?: ReadonlyMap<string, { bytes: number; rawBytes: number }>
): {
  breakdown: CapytorioStorageBreakdown;
  estimatedCompactableBytes: number;
} {
  const surfacesMap =
    factoryObj.surfaces && typeof factoryObj.surfaces === 'object' && !Array.isArray(factoryObj.surfaces)
      ? (factoryObj.surfaces as Record<string, unknown>)
      : null;

  const surfaceObjects: Array<{ id: string; obj: Record<string, unknown> }> = [];
  if (surfacesMap) {
    for (const [sid, child] of Object.entries(surfacesMap)) {
      if (child && typeof child === 'object' && !Array.isArray(child)) {
        surfaceObjects.push({ id: sid, obj: child as Record<string, unknown> });
      }
    }
  }

  const playerObj =
    factoryObj.player && typeof factoryObj.player === 'object' && !Array.isArray(factoryObj.player)
      ? (factoryObj.player as Record<string, unknown>)
      : null;

  let totalMachines = 0;
  let totalBeltItems = 0;
  let machinesBytes = 0;
  let mapGenBytes = 0;
  let railsVehiclesBytes = 0;
  const blueprintsBytes = measureJsonBytes(playerObj?.blueprintLibrary);
  let worldDeltasBytes = 0;
  const spacePlatformsBytes = measureJsonBytes(factoryObj.spacePlatforms);

  const surfaces: StorageSubItem[] = [];

  for (let i = 0; i < surfaceObjects.length; i++) {
    const { id, obj } = surfaceObjects[i];
    const machines = Array.isArray(obj.machines) ? obj.machines : [];
    const machineCount = machines.length;
    totalMachines += machineCount;
    for (let j = 0; j < machines.length; j++) {
      const m = machines[j] as Record<string, unknown> | null;
      if (m && Array.isArray(m.beltItems)) {
        totalBeltItems += m.beltItems.length;
      }
    }

    const sMachinesBytes = measureJsonBytes(obj.machines);
    const sMapGenBytes = measureJsonBytes(obj.mapGen);
    const sRailsBytes = measureJsonBytes(obj.rails) + measureJsonBytes(obj.vehicles);
    const sDeltasBytes =
      measureJsonBytes(obj.depletions) +
      measureJsonBytes(obj.harvestedTrees) +
      measureJsonBytes(obj.fallenTrees) +
      measureJsonBytes(obj.spilledItems) +
      measureJsonBytes(obj.sausageDogs);

    machinesBytes += sMachinesBytes;
    mapGenBytes += sMapGenBytes;
    railsVehiclesBytes += sRailsBytes;
    worldDeltasBytes += sDeltasBytes;

    const surfaceRawBytes = measureJsonBytes(obj);
    const diskEntry = surfaceDiskBytesById?.get(id);
    const surfaceBytes = diskEntry ? diskEntry.bytes : surfaceRawBytes;
    const machineLabel = `${machineCount} machine${machineCount === 1 ? '' : 's'}`;
    const detail =
      diskEntry && diskEntry.bytes < diskEntry.rawBytes
        ? `${machineLabel} · ${formatStorageBytes(diskEntry.rawBytes)} raw`
        : machineLabel;

    surfaces.push({
      id: `surface_${id}`,
      label: formatSurfaceDisplayName(id),
      bytes: surfaceBytes,
      detail,
    });
  }

  surfaces.sort((a, b) => b.bytes - a.bytes);

  const logicalTotal = Math.max(rawBytes, totalBytes);
  const accountedBytes =
    machinesBytes +
    mapGenBytes +
    railsVehiclesBytes +
    blueprintsBytes +
    worldDeltasBytes +
    spacePlatformsBytes;
  const inventoryAndMetaBytes = Math.max(0, logicalTotal - accountedBytes);

  const components: StorageSubItem[] = [
    {
      id: 'capytorio_machines',
      label: 'Machines & Belts',
      bytes: machinesBytes,
      detail:
        totalBeltItems > 0
          ? `${totalMachines} machines · ${totalBeltItems} belt items`
          : `${totalMachines} machines`,
    },
    {
      id: 'capytorio_mapgen',
      label: 'Planet Terrain & Map Gen',
      bytes: mapGenBytes,
      detail: `${surfaceObjects.length} surface config${surfaceObjects.length === 1 ? '' : 's'}`,
    },
    {
      id: 'capytorio_rails_vehicles',
      label: 'Rails, Trains & Vehicles',
      bytes: railsVehiclesBytes,
    },
    {
      id: 'capytorio_blueprints',
      label: 'Blueprint Library',
      bytes: blueprintsBytes,
      detail: Array.isArray(playerObj?.blueprintLibrary)
        ? `${playerObj.blueprintLibrary.length} saved`
        : undefined,
    },
    {
      id: 'capytorio_space_platforms',
      label: 'Space Platforms & Decks',
      bytes: spacePlatformsBytes,
      detail: Array.isArray(factoryObj.spacePlatforms)
        ? `${factoryObj.spacePlatforms.length} platform${factoryObj.spacePlatforms.length === 1 ? '' : 's'}`
        : undefined,
    },
    {
      id: 'capytorio_world_deltas',
      label: 'Ore Depletions, Trees & Kennels',
      bytes: worldDeltasBytes,
    },
    {
      id: 'capytorio_inventory_tech',
      label: 'Pocket, Research, Circuits & Meta',
      bytes: inventoryAndMetaBytes,
    },
  ]
    .filter((c) => c.bytes > 0)
    .sort((a, b) => b.bytes - a.bytes);

  const compactCheck = compactCapytorioSaveEnvelope(factoryObj);
  const estimatedCompactableBytes = compactCheck.changed
    ? Math.max(0, measureJsonBytes(factoryObj) - measureJsonBytes(compactCheck.compacted))
    : 0;
  const compressionSavingsPct =
    compressed && rawBytes > 0 && totalBytes < rawBytes
      ? Math.max(0, Math.min(99, Math.round((1 - totalBytes / rawBytes) * 100)))
      : 0;

  return {
    breakdown: {
      present: true,
      storageMode,
      totalBytes,
      rawBytes,
      compressed,
      compressionSavingsPct,
      surfaceCount: surfaceObjects.length,
      totalMachines,
      idbRevisionCount,
      staleIdbBytes,
      surfaces,
      components,
    },
    estimatedCompactableBytes,
  };
}

export async function analyzeBrowserSaveStorageAsync(): Promise<StorageAnalysisReport> {
  const local = typeof localStorage !== 'undefined' ? localStorage : null;
  const session = typeof sessionStorage !== 'undefined' ? sessionStorage : null;

  const knownLocalKeys = new Set<string>([
    SAVE_V3_KEY,
    ...LEGACY_SAVE_KEYS,
    SETTINGS_KEY,
    PROCEDURAL_CONFIG_KEY,
    YUZU_GHOST_KEY,
    CUSTOM_LUA_KEY,
    ...NAV_LOCAL_KEYS,
  ]);
  const knownSessionKeys = new Set<string>([...NAV_SESSION_KEYS]);

  // 1. Read IndexedDB v2 manifests and compressed blobs
  let manifests: FactoryIdbManifestRecord[] = [];
  let blobsByHash = new Map<string, { bytes: number; rawBytes: number; encoding: string }>();
  try {
    const inspected = await inspectFactoryIdbStorageAsync();
    manifests = inspected.manifests;
    blobsByHash = inspected.blobsByHash;
  } catch {
    manifests = [];
    blobsByHash = new Map();
  }

  // 2. Read and dissect main save (`capy_game_save_v3`)
  const rawSaveV3 = safeReadStorageItem(local, SAVE_V3_KEY);
  const rawSaveV3Bytes = rawSaveV3 ? measureUtf8Bytes(rawSaveV3) : 0;
  let parsedSaveV3: Record<string, unknown> | null = null;
  if (rawSaveV3) {
    try {
      const parsed = JSON.parse(rawSaveV3);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        parsedSaveV3 = parsed as Record<string, unknown>;
      }
    } catch {
      parsedSaveV3 = null;
    }
  }

  const overflowPointer =
    parsedSaveV3?.capytorioFactoryOverflow &&
    typeof parsedSaveV3.capytorioFactoryOverflow === 'object'
      ? (parsedSaveV3.capytorioFactoryOverflow as {
          rev?: number;
          bytes?: number;
          rawBytes?: number;
          machineCount?: number;
        })
      : null;
  const activeIdbRev =
    overflowPointer && typeof overflowPointer.rev === 'number' ? overflowPointer.rev : null;

  let activeManifest: FactoryIdbManifestRecord | null = null;
  let staleIdbBytes = 0;
  let staleIdbRevisionCount = 0;
  let totalIdbBytes = 0;
  const activeBlobHashes = new Set<string>();

  for (let i = 0; i < manifests.length; i++) {
    const m = manifests[i];
    const manifestMetaBytes = measureJsonBytes(m);
    totalIdbBytes += manifestMetaBytes;
    if (activeIdbRev !== null && m.rev === activeIdbRev) {
      activeManifest = m;
      const hashes = collectManifestBlobHashes(m);
      for (let j = 0; j < hashes.length; j++) {
        activeBlobHashes.add(hashes[j]);
      }
    } else {
      staleIdbRevisionCount++;
      staleIdbBytes += manifestMetaBytes;
    }
  }

  let activeBlobsBytes = 0;
  let activeHasCompressedBlob = false;
  for (const [hash, blob] of blobsByHash.entries()) {
    totalIdbBytes += blob.bytes;
    if (activeBlobHashes.has(hash)) {
      activeBlobsBytes += blob.bytes;
      if (blob.encoding === 'gzip-json') {
        activeHasCompressedBlob = true;
      }
    } else {
      staleIdbBytes += blob.bytes;
      if (staleIdbRevisionCount === 0) {
        staleIdbRevisionCount = 1;
      }
    }
  }

  // Separate Capytorio factory bytes vs Core Profile bytes inside `capy_game_save_v3`
  let inlineFactoryBytes = 0;
  let capytorioFactoryObj: Record<string, unknown> | null = null;
  let capytorioStorageMode: 'inline' | 'indexeddb' | 'none' = 'none';
  let capytorioPrimaryBytes = 0;
  let capytorioRawBytes = 0;
  let capytorioCompressed = false;
  const surfaceDiskBytesById = new Map<string, { bytes: number; rawBytes: number }>();

  if (
    parsedSaveV3?.capytorioFactory &&
    typeof parsedSaveV3.capytorioFactory === 'object' &&
    !Array.isArray(parsedSaveV3.capytorioFactory)
  ) {
    capytorioFactoryObj = parsedSaveV3.capytorioFactory as Record<string, unknown>;
    inlineFactoryBytes = measureJsonBytes(capytorioFactoryObj);
    capytorioStorageMode = 'inline';
    capytorioPrimaryBytes = inlineFactoryBytes;
    capytorioRawBytes = inlineFactoryBytes;
  } else if (activeManifest) {
    capytorioStorageMode = 'indexeddb';
    capytorioPrimaryBytes = activeBlobsBytes + measureJsonBytes(activeManifest);
    capytorioRawBytes = activeManifest.rawBytes || capytorioPrimaryBytes;
    capytorioCompressed = activeHasCompressedBlob && capytorioPrimaryBytes < capytorioRawBytes;
    for (const [sid, hash] of Object.entries(activeManifest.surfaceBlobHashes ?? {})) {
      const blob = blobsByHash.get(hash);
      if (blob) {
        surfaceDiskBytesById.set(sid, { bytes: blob.bytes, rawBytes: blob.rawBytes });
      }
    }
    try {
      capytorioFactoryObj = await readFactoryEnvelopeFromIdb(activeManifest.rev);
    } catch {
      capytorioFactoryObj = null;
    }
  }

  const coreProfileBytes = Math.max(0, rawSaveV3Bytes - inlineFactoryBytes);

  // Build Core Profile sub-items
  const coreSubItems: StorageSubItem[] = [];
  if (parsedSaveV3) {
    const buildingsBytes = measureJsonBytes(parsedSaveV3.buildings);
    const upgradesCosmeticsBytes =
      measureJsonBytes(parsedSaveV3.upgrades) + measureJsonBytes(parsedSaveV3.cosmetics);
    const achievementsBountiesBytes =
      measureJsonBytes(parsedSaveV3.achievements) + measureJsonBytes(parsedSaveV3.bounties);
    const otherProfileBytes = Math.max(
      0,
      coreProfileBytes - buildingsBytes - upgradesCosmeticsBytes - achievementsBountiesBytes
    );
    if (buildingsBytes > 0) {
      coreSubItems.push({
        id: 'profile_buildings',
        label: 'Forest Sanctuary Buildings',
        bytes: buildingsBytes,
        detail: Array.isArray(parsedSaveV3.buildings)
          ? `${parsedSaveV3.buildings.length} buildings`
          : undefined,
      });
    }
    if (upgradesCosmeticsBytes > 0) {
      coreSubItems.push({
        id: 'profile_upgrades_cosmetics',
        label: 'Upgrades & Cosmetics',
        bytes: upgradesCosmeticsBytes,
      });
    }
    if (achievementsBountiesBytes > 0) {
      coreSubItems.push({
        id: 'profile_achievements_bounties',
        label: 'Achievements & Bounties',
        bytes: achievementsBountiesBytes,
      });
    }
    if (otherProfileBytes > 0) {
      coreSubItems.push({
        id: 'profile_stats_stickers',
        label: 'Coins, DNA, Prestige & Discovery Stickers',
        bytes: otherProfileBytes,
      });
    }
    coreSubItems.sort((a, b) => b.bytes - a.bytes);
  }

  // Analyze Capytorio breakdown
  let capytorioBreakdown: CapytorioStorageBreakdown = {
    present: false,
    storageMode: 'none',
    totalBytes: 0,
    rawBytes: 0,
    compressed: false,
    compressionSavingsPct: 0,
    surfaceCount: 0,
    totalMachines: 0,
    idbRevisionCount: manifests.length,
    staleIdbBytes,
    surfaces: [],
    components: [],
  };
  let estimatedCompactableFactoryBytes = 0;

  if (capytorioFactoryObj && capytorioStorageMode !== 'none') {
    const analyzed = analyzeCapytorioFactoryObject(
      capytorioFactoryObj,
      capytorioStorageMode,
      capytorioPrimaryBytes,
      capytorioRawBytes,
      capytorioCompressed,
      manifests.length,
      staleIdbBytes,
      surfaceDiskBytesById
    );
    capytorioBreakdown = analyzed.breakdown;
    estimatedCompactableFactoryBytes = analyzed.estimatedCompactableBytes;
    if (
      capytorioStorageMode === 'inline' &&
      inlineFactoryBytes >= FACTORY_IDB_OVERFLOW_BYTES
    ) {
      // Inline factory exceeds 64 KB offload threshold and can be gzip-compressed into IDB v2
      estimatedCompactableFactoryBytes = Math.max(
        estimatedCompactableFactoryBytes,
        Math.round(inlineFactoryBytes * 0.75)
      );
    }
  } else if (capytorioPrimaryBytes > 0) {
    const savingsPct =
      capytorioCompressed && capytorioRawBytes > 0
        ? Math.max(0, Math.min(99, Math.round((1 - capytorioPrimaryBytes / capytorioRawBytes) * 100)))
        : 0;
    capytorioBreakdown = {
      present: true,
      storageMode: capytorioStorageMode,
      totalBytes: capytorioPrimaryBytes,
      rawBytes: capytorioRawBytes,
      compressed: capytorioCompressed,
      compressionSavingsPct: savingsPct,
      surfaceCount: activeManifest ? Object.keys(activeManifest.surfaceBlobHashes).length : 1,
      totalMachines: overflowPointer?.machineCount ?? activeManifest?.machineCount ?? 0,
      idbRevisionCount: manifests.length,
      staleIdbBytes,
      surfaces: [],
      components: [],
    };
  }

  // 3. Measure all other storage categories
  const rawSettings = safeReadStorageItem(local, SETTINGS_KEY);
  const settingsBytes = rawSettings ? measureUtf8Bytes(rawSettings) : 0;

  const rawProcedural = safeReadStorageItem(local, PROCEDURAL_CONFIG_KEY);
  const proceduralBytes = rawProcedural ? measureUtf8Bytes(rawProcedural) : 0;
  let hasPrettyProceduralConfig = false;
  let prettyConfigSavableBytes = 0;
  if (rawProcedural && rawProcedural.includes('\n')) {
    try {
      const compactProc = JSON.stringify(JSON.parse(rawProcedural));
      const compactProcBytes = measureUtf8Bytes(compactProc);
      if (proceduralBytes > compactProcBytes + 16) {
        hasPrettyProceduralConfig = true;
        prettyConfigSavableBytes = proceduralBytes - compactProcBytes;
      }
    } catch {
      // Ignore malformed JSON
    }
  }

  const rawGhost = safeReadStorageItem(local, YUZU_GHOST_KEY);
  const ghostBytes = rawGhost ? measureUtf8Bytes(rawGhost) : 0;
  let ghostDetail = 'No PB ghost recorded';
  if (rawGhost) {
    try {
      const g = JSON.parse(rawGhost) as { durationMs?: number; frameCount?: number };
      const sec = typeof g.durationMs === 'number' ? `${(g.durationMs / 1000).toFixed(2)}s PB` : 'PB replay';
      const frames = typeof g.frameCount === 'number' ? ` · ${g.frameCount} frames` : '';
      ghostDetail = `${sec}${frames}`;
    } catch {
      ghostDetail = 'Saved ghost replay';
    }
  }

  const rawCustomLua = safeReadStorageItem(local, CUSTOM_LUA_KEY);
  const customLuaBytes = rawCustomLua ? measureUtf8Bytes(rawCustomLua) : 0;

  let navLocalBytes = 0;
  const presentNavKeys: string[] = [];
  for (const key of NAV_LOCAL_KEYS) {
    const val = safeReadStorageItem(local, key);
    if (val !== null) {
      navLocalBytes += measureUtf8Bytes(val);
      presentNavKeys.push(key);
    }
  }

  let navSessionBytes = 0;
  const presentSessionKeys: string[] = [];
  for (const key of NAV_SESSION_KEYS) {
    const val = safeReadStorageItem(session, key);
    if (val !== null) {
      navSessionBytes += measureUtf8Bytes(val);
      presentSessionKeys.push(key);
    }
  }

  let legacyLocalBytes = 0;
  const presentLegacyKeys: string[] = [];
  for (const key of LEGACY_SAVE_KEYS) {
    const val = safeReadStorageItem(local, key);
    if (val !== null) {
      legacyLocalBytes += measureUtf8Bytes(val);
      presentLegacyKeys.push(key);
    }
  }

  // Catch any additional capy_* keys in localStorage / sessionStorage
  let extraLocalBytes = 0;
  const extraLocalKeys: string[] = [];
  for (const k of listStorageKeys(local)) {
    if (knownLocalKeys.has(k)) continue;
    if (!k.startsWith('capy_')) continue;
    const val = safeReadStorageItem(local, k);
    if (val !== null) {
      extraLocalBytes += measureUtf8Bytes(val);
      extraLocalKeys.push(k);
    }
  }
  let extraSessionBytes = 0;
  for (const k of listStorageKeys(session)) {
    if (knownSessionKeys.has(k)) continue;
    if (!k.startsWith('capy_')) continue;
    const val = safeReadStorageItem(session, k);
    if (val !== null) {
      extraSessionBytes += measureUtf8Bytes(val);
      presentSessionKeys.push(k);
    }
  }

  const localStorageBytes =
    rawSaveV3Bytes +
    settingsBytes +
    proceduralBytes +
    ghostBytes +
    customLuaBytes +
    navLocalBytes +
    legacyLocalBytes +
    extraLocalBytes;
  const sessionStorageBytes = navSessionBytes + extraSessionBytes;
  const indexedDbBytes = totalIdbBytes;
  const totalBytes = localStorageBytes + indexedDbBytes + sessionStorageBytes;

  const pct = (bytes: number) => (totalBytes > 0 ? Math.round((bytes / totalBytes) * 1000) / 10 : 0);

  const categories: StorageCategoryEntry[] = [];

  if (capytorioBreakdown.present || capytorioPrimaryBytes > 0) {
    const storageModeLabel =
      capytorioStorageMode === 'indexeddb'
        ? capytorioBreakdown.compressed && capytorioBreakdown.compressionSavingsPct > 0
          ? `gzipped in IndexedDB (${formatStorageBytes(capytorioBreakdown.rawBytes)} raw · ${capytorioBreakdown.compressionSavingsPct}% saved)`
          : 'IndexedDB compressed store'
        : 'inline in v3 save';
    categories.push({
      id: 'capytorio_factory',
      label: 'Capytorio Factory',
      backend: capytorioStorageMode === 'indexeddb' ? 'IndexedDB' : 'localStorage',
      bytes: capytorioPrimaryBytes,
      sharePct: pct(capytorioPrimaryBytes),
      barColorClass: 'bg-amber-400',
      dotColorClass: 'bg-amber-400',
      detail: `${capytorioBreakdown.surfaceCount} surface${capytorioBreakdown.surfaceCount === 1 ? '' : 's'} · ${capytorioBreakdown.totalMachines} machines · ${storageModeLabel}`,
      storageKeys: [capytorioStorageMode === 'indexeddb' ? FACTORY_IDB_DB_NAME : SAVE_V3_KEY],
      subItems: capytorioBreakdown.components,
    });
  }

  categories.push({
    id: 'core_profile',
    label: 'Core Profile & Forest Sanctuary',
    backend: 'localStorage',
    bytes: coreProfileBytes,
    sharePct: pct(coreProfileBytes),
    barColorClass: 'bg-emerald-400',
    dotColorClass: 'bg-emerald-400',
    detail: parsedSaveV3
      ? `${Array.isArray(parsedSaveV3.buildings) ? parsedSaveV3.buildings.length : 0} Sanctuary buildings · stats, upgrades & stickers`
      : 'No saved profile yet',
    storageKeys: [SAVE_V3_KEY],
    subItems: coreSubItems,
  });

  if (proceduralBytes > 0) {
    categories.push({
      id: 'procedural_config',
      label: 'Procedural World Config',
      backend: 'localStorage',
      bytes: proceduralBytes,
      sharePct: pct(proceduralBytes),
      barColorClass: 'bg-cyan-400',
      dotColorClass: 'bg-cyan-400',
      detail: hasPrettyProceduralConfig
        ? `Custom world seed & preset (pretty-printed — save ${formatStorageBytes(prettyConfigSavableBytes)} by compacting)`
        : 'Custom world seed, terrain & graphics preset',
      storageKeys: [PROCEDURAL_CONFIG_KEY],
    });
  }

  if (settingsBytes > 0) {
    categories.push({
      id: 'game_settings',
      label: 'Game Settings & Preferences',
      backend: 'localStorage',
      bytes: settingsBytes,
      sharePct: pct(settingsBytes),
      barColorClass: 'bg-sky-400',
      dotColorClass: 'bg-sky-400',
      detail: 'Camera, graphics, audio & Capytorio options',
      storageKeys: [SETTINGS_KEY],
    });
  }

  if (ghostBytes > 0) {
    categories.push({
      id: 'yuzu_ghost',
      label: 'Yuzu Parkour Ghost Replay',
      backend: 'localStorage',
      bytes: ghostBytes,
      sharePct: pct(ghostBytes),
      barColorClass: 'bg-violet-400',
      dotColorClass: 'bg-violet-400',
      detail: ghostDetail,
      storageKeys: [YUZU_GHOST_KEY],
    });
  }

  if (customLuaBytes > 0) {
    categories.push({
      id: 'custom_lua',
      label: 'Custom Capytorio Lua Overrides',
      backend: 'localStorage',
      bytes: customLuaBytes,
      sharePct: pct(customLuaBytes),
      barColorClass: 'bg-fuchsia-400',
      dotColorClass: 'bg-fuchsia-400',
      detail: 'User-edited recipe & technology Lua sources',
      storageKeys: [CUSTOM_LUA_KEY],
    });
  }

  if (navLocalBytes > 0) {
    categories.push({
      id: 'navigation_meta',
      label: 'Sync Revision, Route & Window State',
      backend: 'localStorage',
      bytes: navLocalBytes,
      sharePct: pct(navLocalBytes),
      barColorClass: 'bg-zinc-400',
      dotColorClass: 'bg-zinc-400',
      detail: `${presentNavKeys.length} lightweight key${presentNavKeys.length === 1 ? '' : 's'} (multi-tab guard, last location & open drawer)`,
      storageKeys: presentNavKeys,
    });
  }

  if (sessionStorageBytes > 0) {
    categories.push({
      id: 'session_state',
      label: 'Tab Session State',
      backend: 'sessionStorage',
      bytes: sessionStorageBytes,
      sharePct: pct(sessionStorageBytes),
      barColorClass: 'bg-slate-400',
      dotColorClass: 'bg-slate-400',
      detail: 'Temporary per-tab route & reload guard (cleared when tab closes)',
      storageKeys: presentSessionKeys,
    });
  }

  if (legacyLocalBytes > 0 || staleIdbBytes > 0) {
    const legacyTotal = legacyLocalBytes + staleIdbBytes;
    const parts: string[] = [];
    if (presentLegacyKeys.length > 0) {
      parts.push(`legacy ${presentLegacyKeys.join(', ')}`);
    }
    if (staleIdbRevisionCount > 0) {
      parts.push(
        `${staleIdbRevisionCount} stale IndexedDB revision${staleIdbRevisionCount === 1 ? '' : 's'}`
      );
    }
    categories.push({
      id: 'reclaimable_legacy',
      label: 'Obsolete / Stale Save Copies',
      backend: staleIdbBytes >= legacyLocalBytes ? 'IndexedDB' : 'localStorage',
      bytes: legacyTotal,
      sharePct: pct(legacyTotal),
      barColorClass: 'bg-rose-400',
      dotColorClass: 'bg-rose-400',
      detail: `${parts.join(' · ')} (safe to reclaim)`,
      storageKeys: [
        ...presentLegacyKeys,
        ...(staleIdbRevisionCount > 0 ? [FACTORY_IDB_DB_NAME] : []),
      ],
    });
  }

  if (extraLocalBytes > 0) {
    categories.push({
      id: 'other_keys',
      label: 'Other App Data',
      backend: 'localStorage',
      bytes: extraLocalBytes,
      sharePct: pct(extraLocalBytes),
      barColorClass: 'bg-teal-400',
      dotColorClass: 'bg-teal-400',
      detail: extraLocalKeys.join(', '),
      storageKeys: extraLocalKeys,
    });
  }

  categories.sort((a, b) => b.bytes - a.bytes);

  // 4. Query StorageManager quota estimate when supported
  let browserQuotaBytes: number | null = null;
  let browserUsageBytes: number | null = null;
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.storage &&
      typeof navigator.storage.estimate === 'function'
    ) {
      const est = await navigator.storage.estimate();
      if (typeof est.quota === 'number' && Number.isFinite(est.quota) && est.quota > 0) {
        browserQuotaBytes = est.quota;
      }
      if (typeof est.usage === 'number' && Number.isFinite(est.usage) && est.usage >= 0) {
        browserUsageBytes = est.usage;
      }
    }
  } catch {
    // Ignore restricted StorageManager environments
  }

  const hasLegacySaveKeys = presentLegacyKeys.length > 0 && rawSaveV3 !== null;
  const totalReclaimableBytes =
    (hasLegacySaveKeys ? legacyLocalBytes : 0) +
    prettyConfigSavableBytes +
    staleIdbBytes +
    estimatedCompactableFactoryBytes;

  return {
    analyzedAtMs: Date.now(),
    totalBytes,
    localStorageBytes,
    indexedDbBytes,
    sessionStorageBytes,
    localStorageBudgetBytes: LOCAL_STORAGE_BUDGET_BYTES,
    browserQuotaBytes,
    browserUsageBytes,
    categories,
    capytorioBreakdown,
    optimizationHints: {
      hasLegacySaveKeys,
      legacySaveBytes: hasLegacySaveKeys ? legacyLocalBytes : 0,
      hasPrettyProceduralConfig,
      prettyConfigSavableBytes,
      staleIdbRevisionCount,
      staleIdbBytes,
      hasCompactableFactoryDefaults: estimatedCompactableFactoryBytes > 0,
      estimatedCompactableFactoryBytes,
      totalReclaimableBytes,
    },
  };
}

/**
 * Safely reclaims redundant browser storage without discarding any gameplay progress:
 * - Deletes obsolete v1/v2 save keys only when v3 exists and parses cleanly
 * - Minifies pretty-printed procedural world config JSON
 * - Prunes stale IndexedDB factory revisions
 * - Compacts verbose default fields inside a Capytorio Envelope v2 save and offloads oversized inline factories to IDB v2
 */
export async function compactBrowserSaveStorageAsync(): Promise<StorageCompactionResult> {
  const local = typeof localStorage !== 'undefined' ? localStorage : null;
  let bytesReclaimed = 0;
  const actions: string[] = [];

  // Wait for any in-flight two-phase IDB or worker factory save so we never prune a newly staged revision
  await ProgressionService.waitForPendingFactorySaves();

  // 1. Remove obsolete legacy save keys when v3 is valid
  const rawSaveV3 = safeReadStorageItem(local, SAVE_V3_KEY);
  let parsedSaveV3: Record<string, unknown> | null = null;
  if (rawSaveV3) {
    try {
      const parsed = JSON.parse(rawSaveV3);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        parsedSaveV3 = parsed as Record<string, unknown>;
      }
    } catch {
      parsedSaveV3 = null;
    }
  }

  if (local && parsedSaveV3) {
    for (const legacyKey of LEGACY_SAVE_KEYS) {
      const val = safeReadStorageItem(local, legacyKey);
      if (val !== null) {
        try {
          local.removeItem(legacyKey);
          const freed = measureUtf8Bytes(val);
          bytesReclaimed += freed;
          actions.push(`Removed legacy ${legacyKey} (${formatStorageBytes(freed)})`);
        } catch {
          // Ignore removal errors
        }
      }
    }
  }

  // 2. Minify pretty-printed procedural config JSON
  const rawProcedural = safeReadStorageItem(local, PROCEDURAL_CONFIG_KEY);
  if (local && rawProcedural && rawProcedural.includes('\n')) {
    try {
      const compacted = JSON.stringify(JSON.parse(rawProcedural));
      const before = measureUtf8Bytes(rawProcedural);
      const after = measureUtf8Bytes(compacted);
      if (after < before) {
        local.setItem(PROCEDURAL_CONFIG_KEY, compacted);
        bytesReclaimed += before - after;
        actions.push(`Minified procedural config (${formatStorageBytes(before - after)})`);
      }
    } catch {
      // Ignore malformed JSON
    }
  }

  const canMutateActiveSave = ProgressionService.hasActiveWriteOwnership();
  const overflowPtr =
    parsedSaveV3?.capytorioFactoryOverflow &&
    typeof parsedSaveV3.capytorioFactoryOverflow === 'object'
      ? (parsedSaveV3.capytorioFactoryOverflow as Partial<CapytorioFactoryOverflowPointer>)
      : null;
  const activeRev =
    overflowPtr && typeof overflowPtr.rev === 'number' && Number.isFinite(overflowPtr.rev)
      ? overflowPtr.rev
      : null;

  // 3. Prune stale IndexedDB v2 manifests and orphan blobs (only when this tab owns writes)
  if (canMutateActiveSave) {
    try {
      const inspected = await inspectFactoryIdbStorageAsync();
      if (inspected.manifests.length > 0 || inspected.blobsByHash.size > 0) {
        const activeHashes = new Set<string>();
        let staleBytes = 0;
        let staleCount = 0;
        for (let i = 0; i < inspected.manifests.length; i++) {
          const m = inspected.manifests[i];
          if (activeRev !== null && m.rev === activeRev) {
            const hashes = collectManifestBlobHashes(m);
            for (let j = 0; j < hashes.length; j++) {
              activeHashes.add(hashes[j]);
            }
          } else {
            staleBytes += measureJsonBytes(m);
            staleCount++;
          }
        }
        for (const [hash, blob] of inspected.blobsByHash.entries()) {
          if (!activeHashes.has(hash)) {
            staleBytes += blob.bytes;
            if (staleCount === 0) staleCount = 1;
          }
        }
        if (staleCount > 0 && ProgressionService.hasActiveWriteOwnership()) {
          if (activeRev !== null) {
            await pruneFactoryRevisionsInIdb(activeRev);
          } else {
            await clearAllFactoryRevisionsInIdb();
          }
          bytesReclaimed += staleBytes;
          actions.push(
            `Pruned ${staleCount} stale IndexedDB revision${staleCount === 1 ? '' : 's'} (${formatStorageBytes(staleBytes)})`
          );
        }
      }
    } catch {
      // Ignore IDB errors
    }
  }

  // 4a. Compact verbose defaults or offload oversized (>= 64 KB) inline factory into gzipped IDB v2
  if (
    local &&
    parsedSaveV3 &&
    canMutateActiveSave &&
    parsedSaveV3.capytorioFactory &&
    typeof parsedSaveV3.capytorioFactory === 'object' &&
    !Array.isArray(parsedSaveV3.capytorioFactory)
  ) {
    const res = compactCapytorioSaveEnvelope(
      parsedSaveV3.capytorioFactory as Record<string, unknown>
    );
    const factoryToPersist = res.compacted;
    const inlineBeforeBytes = measureUtf8Bytes(rawSaveV3 ?? '');
    const factoryJsonBytes = measureJsonBytes(factoryToPersist);

    if (factoryJsonBytes >= FACTORY_IDB_OVERFLOW_BYTES) {
      const nowMs = Date.now();
      const storedMetaRev = ProgressionService.readStoredSaveMeta()?.rev ?? 0;
      const nextRev = Math.max(ProgressionService.getLastKnownRevision(), storedMetaRev) + 1;
      const machineCount = countCapytorioEnvelopeMachines(
        factoryToPersist as unknown as CapytorioSaveEnvelope
      );
      const staged = await stageFactorySaveSyncOrIdbFallback({
        rev: nextRev,
        tabId: ProgressionService.getTabId(),
        updatedAtMs: nowMs,
        machineCount,
        overflowThresholdBytes: FACTORY_IDB_OVERFLOW_BYTES,
        factorySnapshot: factoryToPersist,
        forceIdb: true,
      });
      if (staged.ok && staged.overflowed && ProgressionService.hasActiveWriteOwnership()) {
        const nextPointer: CapytorioFactoryOverflowPointer = {
          store: FACTORY_IDB_DB_NAME,
          rev: staged.rev,
          bytes: staged.bytes,
          ...(staged.rawBytes !== undefined ? { rawBytes: staged.rawBytes } : {}),
          machineCount: staged.machineCount,
          updatedAtMs: staged.updatedAtMs,
        };
        const nextSave = {
          ...parsedSaveV3,
          capytorioFactory: undefined,
          capytorioFactoryOverflow: nextPointer,
        };
        const nextSaveJson = JSON.stringify(nextSave);
        const totalAfterBytes = measureUtf8Bytes(nextSaveJson) + staged.bytes;
        if (
          ProgressionService.commitCompactedStatsSave(nextSaveJson, {
            compactedFactory: factoryToPersist as unknown as PlayerStats['capytorioFactory'],
            updatedOverflow: nextPointer,
            forceNextRev: staged.rev,
          })
        ) {
          await pruneFactoryRevisionsInIdb(staged.rev);
          const saved = Math.max(0, inlineBeforeBytes - totalAfterBytes);
          bytesReclaimed += saved;
          actions.push(
            `Compressed factory to IndexedDB v2 (${formatStorageBytes(saved)} saved)`
          );
        }
      }
    } else if (res.changed) {
      const nextSave = { ...parsedSaveV3, capytorioFactory: res.compacted };
      try {
        const nextJson = JSON.stringify(nextSave);
        const after = measureUtf8Bytes(nextJson);
        if (
          after < inlineBeforeBytes &&
          ProgressionService.commitCompactedStatsSave(nextJson, {
            compactedFactory: res.compacted as unknown as PlayerStats['capytorioFactory'],
          })
        ) {
          bytesReclaimed += inlineBeforeBytes - after;
          actions.push(
            `Compacted Capytorio Envelope defaults (${formatStorageBytes(inlineBeforeBytes - after)})`
          );
        }
      } catch {
        // Ignore quota errors
      }
    }
  } else if (local && parsedSaveV3 && canMutateActiveSave && activeRev !== null) {
    // 4b. Compact verbose defaults in IndexedDB v2 gzipped megabase save
    try {
      const parsedFactory = await readFactoryEnvelopeFromIdb(activeRev);
      if (
        parsedFactory &&
        typeof parsedFactory === 'object' &&
        !Array.isArray(parsedFactory) &&
        ProgressionService.hasActiveWriteOwnership()
      ) {
        const res = compactCapytorioSaveEnvelope(parsedFactory);
        if (res.changed) {
          const beforeRawBytes = measureJsonBytes(parsedFactory);
          const afterRawBytes = measureJsonBytes(res.compacted);
          if (afterRawBytes < beforeRawBytes && ProgressionService.hasActiveWriteOwnership()) {
            const nowMs = Date.now();
            const storedMetaRev = ProgressionService.readStoredSaveMeta()?.rev ?? 0;
            const nextRev =
              Math.max(activeRev, ProgressionService.getLastKnownRevision(), storedMetaRev) + 1;
            const machineCount = countCapytorioEnvelopeMachines(
              res.compacted as unknown as CapytorioSaveEnvelope
            );
            const prevBytes = overflowPtr?.bytes ?? beforeRawBytes;
            const staged = await stageFactorySaveSyncOrIdbFallback({
              rev: nextRev,
              tabId: ProgressionService.getTabId(),
              updatedAtMs: nowMs,
              machineCount,
              overflowThresholdBytes: FACTORY_IDB_OVERFLOW_BYTES,
              factorySnapshot: res.compacted,
              forceIdb: true,
            });
            if (staged.ok && staged.overflowed) {
              const nextPointer: CapytorioFactoryOverflowPointer = {
                store: FACTORY_IDB_DB_NAME,
                rev: staged.rev,
                bytes: staged.bytes,
                ...(staged.rawBytes !== undefined ? { rawBytes: staged.rawBytes } : {}),
                machineCount: staged.machineCount,
                updatedAtMs: staged.updatedAtMs,
              };
              const nextSave = {
                ...parsedSaveV3,
                capytorioFactory: undefined,
                capytorioFactoryOverflow: nextPointer,
              };
              const nextSaveJson = JSON.stringify(nextSave);
              if (
                ProgressionService.commitCompactedStatsSave(nextSaveJson, {
                  compactedFactory: res.compacted as unknown as PlayerStats['capytorioFactory'],
                  updatedOverflow: nextPointer,
                  forceNextRev: staged.rev,
                })
              ) {
                await pruneFactoryRevisionsInIdb(staged.rev);
                const saved = Math.max(0, prevBytes - staged.bytes);
                bytesReclaimed += saved > 0 ? saved : beforeRawBytes - afterRawBytes;
                actions.push(
                  `Compacted IndexedDB Capytorio defaults (${formatStorageBytes(
                    saved > 0 ? saved : beforeRawBytes - afterRawBytes
                  )})`
                );
              }
            }
          }
        }
      }
    } catch {
      // Ignore malformed IDB JSON or IDB errors
    }
  }

  return { bytesReclaimed, actions };
}
