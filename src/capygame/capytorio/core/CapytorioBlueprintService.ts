import {
  canCapytorioToolFlip,
  isCapytorioCenteredFluidAssembler,
} from './CapytorioLogisticsMath';
import {
  CAPYTORIO_MACHINE_SPECS,
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  isCapytorioElectricPoleVariant,
  RECIPE_BY_ID,
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioRecipeId,
} from './CapytorioData';
import {
  applyBlueprintParameters,
  decodeFactorioBlueprintString,
  encodeFactorioBlueprintBookString,
  encodeFactorioBlueprintString,
  type FactorioBlueprintImportResult,
} from './CapytorioBlueprintCodec';
import type {
  BotConstructionGhost,
  PendingGhostWire,
} from '../networks/CapytorioBotNetwork';
import type { CapytorioQualityId } from '../networks/CapytorioQualitySystem';
import type {
  CircuitWireColor,
  CircuitWireLink,
  FactorioWireConnectorId,
} from '../networks/CapytorioCircuitNetwork';
import type { CapytorioTrainSchedule } from '../rail/CapytorioRailContracts';
import type {
  CapytorioBlueprintRailEntry,
  CapytorioBlueprintScheduleEntry,
  CapytorioBlueprintTileEntry,
  CapytorioBlueprintWireEntry,
  FactorioRgbaColor,
} from './CapytorioBlueprintContracts';
import {
  MAX_CAPYTORIO_BLUEPRINT_LIBRARY,
  getCapytorioToolFootprint,
  resolveCapytorioPlaceableSpec,
  tileKey,
} from './CapytorioSimConstants';
import type {
  CapytorioBlueprintClipboard,
  CapytorioBlueprintEntry,
  CapytorioBlueprintPlacementCheck,
  CapytorioClipboardToolState,
  CapytorioMachine,
  CapytorioMachineUndoSnapshot,
  CapytorioResourceTile,
  CapytorioSavedBlueprint,
} from '../sim/CapytorioFactoryEngine';

export interface CapytorioBlueprintHost {
  machines: Map<string, CapytorioMachine>;
  pocketItems: Partial<Record<CapytorioItemId, number>>;
  clipboardToolState: CapytorioClipboardToolState;
  clipboard: CapytorioBlueprintClipboard | null;
  pasteAnchor: { gx: number; gz: number } | null;
  blueprintLibrary: CapytorioSavedBlueprint[];
  readonly presetBlueprints: CapytorioSavedBlueprint[];
  activeBlueprintId: string | null;
  previewSelectedKeys: Set<string>;
  undoCutSnapshot: CapytorioMachineUndoSnapshot[];
  allocateBlueprintUid(): number;
  isFreeBuildMode?: () => boolean;
  getMachineFootprint(m: CapytorioMachine): { width: number; height: number };
  getMachineAt(gx: number, gz: number): CapytorioMachine | undefined;
  getTunnelRole?(m: CapytorioMachine): 'input' | 'output';
  canFootprintFit(
    gx: number,
    gz: number,
    width: number,
    height: number,
    ignoreMachine?: CapytorioMachine,
    allowWater?: boolean,
    allowReplaceBelts?: boolean
  ): boolean;
  canFastReplaceChestAt?(gx: number, gz: number, toolOrType: string): boolean;
  findFirstOreInFootprint(
    gx: number,
    gz: number,
    width: number,
    height: number
  ): CapytorioResourceTile | null;
  findFirstOreInMiningArea?(
    gx: number,
    gz: number,
    width: number,
    height: number,
    variantItemId?: string,
    mode?: 'any' | 'solid' | 'oil'
  ): CapytorioResourceTile | null;
  selectBlueprintFromLibrary(id: string): CapytorioSavedBlueprint | null;
  beginHistoryBatch(label: string): void;
  commitHistoryBatch(overrideLabel?: string): void;
  beginBlueprintPasteBatch?(): void;
  endBlueprintPasteBatch?(): void;
  placeMachine(
    toolOrType: string,
    gx: number,
    gz: number,
    dir?: CapytorioDirection,
    recipeId?: CapytorioRecipeId,
    flipped?: boolean,
    quality?: CapytorioQualityId,
    turretDir8?: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7,
    skipAutoCopperWire?: boolean | ReadonlySet<number>,
    keepRecipeUnset?: boolean
  ): { ok: boolean; reason?: string; missingStock?: boolean; machine?: CapytorioMachine };
  setAssemblerRecipeAt(gx: number, gz: number, recipeId: CapytorioRecipeId): boolean;
  applyConfigSnapshotToMachine(
    m: CapytorioMachine,
    src: Pick<
      CapytorioBlueprintEntry,
      | 'flipped'
      | 'quality'
      | 'recipeId'
      | 'recipeQuality'
      | 'splitterInputPriority'
      | 'splitterOutputPriority'
      | 'splitterFilterItem'
      | 'filterQuality'
      | 'inserterFilterMode'
      | 'inserterFilters'
      | 'inserterFilterQualities'
      | 'inserterStackLimit'
      | 'inserterSpoilPriority'
      | 'pumpFilterFluidId'
      | 'turretDir8'
      | 'chestSlotLimit'
      | 'manualDepositHold'
      | 'constantConfig'
      | 'arithmeticConfig'
      | 'deciderConfig'
      | 'selectorConfig'
      | 'circuitBehavior'
      | 'logisticConfig'
      | 'speakerConfig'
      | 'displayPanelConfig'
      | 'powerSwitchClosed'
    >
  ): void;
  reinstallModulesFromPocket?(
    m: CapytorioMachine,
    modules?: ReadonlyArray<CapytorioItemId>,
    moduleQualities?: ReadonlyArray<CapytorioQualityId | undefined>
  ): number;
  addConstructionGhost?(ghost: BotConstructionGhost): boolean;
  addPendingGhostWire?(wire: PendingGhostWire): boolean;
  connectBlueprintWire?(
    machineIdA: number,
    machineIdB: number,
    color: CircuitWireColor,
    connectorA?: FactorioWireConnectorId,
    connectorB?: FactorioWireConnectorId
  ): boolean;
  getAllCircuitWires?(): ReadonlyArray<CircuitWireLink>;
  placeBlueprintRails?(
    originGx: number,
    originGz: number,
    rails: ReadonlyArray<CapytorioBlueprintRailEntry>
  ): number;
  getFactoryBlueprintRails?(minGx: number, minGz: number): CapytorioBlueprintRailEntry[];
  placeBlueprintTile?(gx: number, gz: number, tileName: string): boolean;
  getFactoryBlueprintTiles?(minGx: number, minGz: number): CapytorioBlueprintTileEntry[];
  applyBlueprintTrainSchedule?(
    locoGx: number,
    locoGz: number,
    schedule: CapytorioTrainSchedule,
    groupName?: string | null
  ): boolean;
  configureTrainStopAt?(
    gx: number,
    gz: number,
    stationName?: string,
    stationLimit?: number,
    stationColor?: FactorioRgbaColor,
    stationPriority?: number
  ): boolean;
  getFactoryBlueprintSchedules?(
    entryIndexByMachineId: ReadonlyMap<number, number>
  ): CapytorioBlueprintScheduleEntry[];
}

export function buildBlueprintLabel(entries: ReadonlyArray<CapytorioBlueprintEntry>): string {
  if (entries.length === 0) return 'Empty Blueprint';
  const counts = new Map<string, number>();
  let firstRecipeName: string | null = null;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const spec = resolveCapytorioPlaceableSpec(e.toolId);
    const name = spec?.shortName ?? CAPYTORIO_MACHINE_SPECS[e.baseType]?.shortName ?? e.baseType;
    counts.set(name, (counts.get(name) ?? 0) + 1);
    if (!firstRecipeName && e.baseType === 'assembler' && e.recipeId) {
      const rec = RECIPE_BY_ID.get(e.recipeId);
      if (rec) firstRecipeName = rec.name;
    }
  }
  const ranked = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  if (ranked.length === 1) {
    const [name, qty] = ranked[0];
    if (firstRecipeName && entries.length <= 2) {
      return `${name} · ${firstRecipeName}`;
    }
    return qty === 1 ? name : `${name} ×${qty}`;
  }
  const topTwo = ranked
    .slice(0, 2)
    .map(([name, qty]) => (qty > 1 ? `${name} ×${qty}` : name))
    .join(' + ');
  return ranked.length > 2 ? `${topTwo} +${ranked.length - 2}` : topTwo;
}

const DIAGONAL_FLAMETHROWER_FOOTPRINT = { width: 3, height: 3 } as const;

function resolveBlueprintEntryFootprint(e: CapytorioBlueprintEntry): { width: number; height: number } {
  if (e.toolId === 'flamethrower_turret' && e.turretDir8 !== undefined && (e.turretDir8 & 1) === 1) {
    return DIAGONAL_FLAMETHROWER_FOOTPRINT;
  }
  return getCapytorioToolFootprint(e.toolId, e.dir);
}

export function computeBlueprintBounds(
  entries: ReadonlyArray<CapytorioBlueprintEntry>,
  rails?: ReadonlyArray<CapytorioBlueprintRailEntry>,
  tiles?: ReadonlyArray<CapytorioBlueprintTileEntry>
): {
  width: number;
  height: number;
} {
  if (entries.length === 0 && (!rails || rails.length === 0) && (!tiles || tiles.length === 0)) {
    return { width: 0, height: 0 };
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const fp = resolveBlueprintEntryFootprint(e);
    if (e.dx < minX) minX = e.dx;
    if (e.dx + fp.width - 1 > maxX) maxX = e.dx + fp.width - 1;
    if (e.dz < minZ) minZ = e.dz;
    if (e.dz + fp.height - 1 > maxZ) maxZ = e.dz + fp.height - 1;
  }
  if (rails) {
    for (let i = 0; i < rails.length; i++) {
      const r = rails[i];
      const w = r.kind === 'rail_support' ? 3 : r.kind === 'rail_ramp' ? (r.dir16 === 4 || r.dir16 === 12 ? 16 : 4) : 2;
      const h = r.kind === 'rail_support' ? 3 : r.kind === 'rail_ramp' ? (r.dir16 === 4 || r.dir16 === 12 ? 4 : 16) : 2;
      if (r.dx < minX) minX = r.dx;
      if (r.dx + w - 1 > maxX) maxX = r.dx + w - 1;
      if (r.dz < minZ) minZ = r.dz;
      if (r.dz + h - 1 > maxZ) maxZ = r.dz + h - 1;
    }
  }
  if (tiles) {
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      if (t.dx < minX) minX = t.dx;
      if (t.dx > maxX) maxX = t.dx;
      if (t.dz < minZ) minZ = t.dz;
      if (t.dz > maxZ) maxZ = t.dz;
    }
  }
  return {
    width: Math.max(1, maxX - minX + 1),
    height: Math.max(1, maxZ - minZ + 1),
  };
}

export function cloneBlueprintEntry(e: CapytorioBlueprintEntry): CapytorioBlueprintEntry {
  return {
    ...e,
    inserterFilters: e.inserterFilters ? [...e.inserterFilters] : undefined,
    inserterFilterQualities: e.inserterFilterQualities ? [...e.inserterFilterQualities] : undefined,
    modules: e.modules ? [...e.modules] : undefined,
    moduleQualities: e.moduleQualities ? [...e.moduleQualities] : undefined,
    constantConfig: e.constantConfig
      ? {
          enabled: e.constantConfig.enabled,
          signals: e.constantConfig.signals.map((s) => ({ ...s })),
        }
      : undefined,
    arithmeticConfig: e.arithmeticConfig ? { ...e.arithmeticConfig } : undefined,
    deciderConfig: e.deciderConfig
      ? {
          conditions: e.deciderConfig.conditions.map((c) => ({ ...c })),
          outputs: e.deciderConfig.outputs.map((o) => ({ ...o })),
        }
      : undefined,
    selectorConfig: e.selectorConfig ? { ...e.selectorConfig } : undefined,
    circuitBehavior: e.circuitBehavior
      ? {
          ...e.circuitBehavior,
          condition: e.circuitBehavior.condition
            ? { ...e.circuitBehavior.condition }
            : undefined,
        }
      : undefined,
    logisticConfig: e.logisticConfig
      ? {
          ...e.logisticConfig,
          requests: e.logisticConfig.requests
            ? e.logisticConfig.requests.map((r) => ({ ...r }))
            : undefined,
        }
      : undefined,
    speakerConfig: e.speakerConfig ? { ...e.speakerConfig } : undefined,
    displayPanelConfig: e.displayPanelConfig
      ? {
          ...e.displayPanelConfig,
          rules: e.displayPanelConfig.rules
            ? e.displayPanelConfig.rules.map((r) => ({
                ...r,
                condition: { ...r.condition },
              }))
            : undefined,
        }
      : undefined,
    stationColor: e.stationColor ? { ...e.stationColor } : undefined,
    logisticSectionsMeta: e.logisticSectionsMeta
      ? e.logisticSectionsMeta.map((m) => ({ ...m }))
      : undefined,
  };
}

function cloneScheduleEntry(s: CapytorioBlueprintScheduleEntry): CapytorioBlueprintScheduleEntry {
  return {
    locomotiveIndices: [...s.locomotiveIndices],
    schedule: {
      stops: s.schedule.stops.map((st) => ({
        ...st,
        waitConditions: st.waitConditions.map((wc) => ({ ...wc })),
      })),
      interrupts: s.schedule.interrupts.map((ir) => ({
        ...ir,
        waitConditions: ir.waitConditions.map((wc) => ({ ...wc })),
      })),
    },
    ...(s.groupName !== undefined ? { groupName: s.groupName } : {}),
    ...(s.color ? { color: { ...s.color } } : {}),
  };
}

export function recordBlueprintToLibrary(
  host: CapytorioBlueprintHost,
  entries: ReadonlyArray<CapytorioBlueprintEntry>,
  sourceMode: 'copy' | 'cut'
): CapytorioSavedBlueprint {
  const clonedEntries = entries.map(cloneBlueprintEntry);
  const bounds = computeBlueprintBounds(clonedEntries);
  const saved: CapytorioSavedBlueprint = {
    id: `bp_${Date.now().toString(36)}_${host.allocateBlueprintUid()}`,
    label: buildBlueprintLabel(clonedEntries),
    sourceMode,
    createdAt: Date.now(),
    width: bounds.width,
    height: bounds.height,
    entries: clonedEntries,
  };
  host.blueprintLibrary.unshift(saved);
  if (host.blueprintLibrary.length > MAX_CAPYTORIO_BLUEPRINT_LIBRARY) {
    host.blueprintLibrary.length = MAX_CAPYTORIO_BLUEPRINT_LIBRARY;
  }
  host.activeBlueprintId = saved.id;
  return saved;
}

export function selectBlueprintFromLibrary(
  host: CapytorioBlueprintHost,
  id: string
): CapytorioSavedBlueprint | null {
  const found =
    host.blueprintLibrary.find((bp) => bp.id === id) ??
    host.presetBlueprints.find((bp) => bp.id === id) ??
    null;
  if (
    !found ||
    (found.entries.length === 0 &&
      (!found.rails || found.rails.length === 0) &&
      (!found.tiles || found.tiles.length === 0))
  ) {
    return null;
  }
  host.clipboard = {
    mode: 'copy',
    entries: found.entries.map(cloneBlueprintEntry),
    canUndoCut: false,
    blueprintId: found.id,
    label: found.label,
    ...(found.rails ? { rails: found.rails.map((r) => ({ ...r })) } : {}),
    ...(found.wires ? { wires: found.wires.map((w) => ({ ...w })) } : {}),
    ...(found.tiles ? { tiles: found.tiles.map((t) => ({ ...t })) } : {}),
    ...(found.schedules ? { schedules: found.schedules.map(cloneScheduleEntry) } : {}),
    ...(found.snapToGrid ? { snapToGrid: { ...found.snapToGrid } } : {}),
    ...(found.parameters ? { parameters: found.parameters.map((p) => ({ ...p })) } : {}),
  };
  host.activeBlueprintId = found.id;
  host.clipboardToolState = 'paste';
  host.pasteAnchor = null;
  host.previewSelectedKeys.clear();
  host.undoCutSnapshot.length = 0;
  return found;
}

export function applyBlueprintParametersToClipboardInHost(
  host: CapytorioBlueprintHost,
  values: Readonly<Record<string, string>>
): boolean {
  if (!host.clipboard) return false;
  const substituted = applyBlueprintParameters(host.clipboard, values);
  host.clipboard = {
    ...substituted,
    parameters: undefined,
  };
  return true;
}

export function deleteBlueprintFromLibrary(host: CapytorioBlueprintHost, id: string): boolean {
  const idx = host.blueprintLibrary.findIndex((bp) => bp.id === id);
  if (idx < 0) return false;
  host.blueprintLibrary.splice(idx, 1);
  if (host.activeBlueprintId === id) {
    host.activeBlueprintId = null;
  }
  if (host.clipboard?.blueprintId === id) {
    host.clipboard.blueprintId = null;
  }
  return true;
}

export function rotateBlueprintEntries90(
  entries: CapytorioBlueprintEntry[],
  ccw: boolean = false
): boolean {
  if (entries.length === 0) return false;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const oldIsDiagTurret =
      e.toolId === 'flamethrower_turret' && e.turretDir8 !== undefined && (e.turretDir8 & 1) === 1;
    const oldFp = oldIsDiagTurret ? { width: 3, height: 3 } : getCapytorioToolFootprint(e.toolId, e.dir);
    const cx = e.dx + (oldFp.width - 1) * 0.5;
    const cz = e.dz + (oldFp.height - 1) * 0.5;
    let ncx: number;
    let ncz: number;
    if (ccw) {
      ncx = cz;
      ncz = -cx;
      e.dir = ((e.dir + 3) & 3) as CapytorioDirection;
      if (e.turretDir8 !== undefined) {
        e.turretDir8 = ((e.turretDir8 + 6) & 7) as 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
        e.dir = Math.floor(e.turretDir8 / 2) as CapytorioDirection;
      }
    } else {
      ncx = -cz;
      ncz = cx;
      e.dir = ((e.dir + 1) & 3) as CapytorioDirection;
      if (e.turretDir8 !== undefined) {
        e.turretDir8 = ((e.turretDir8 + 2) & 7) as 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
        e.dir = Math.floor(e.turretDir8 / 2) as CapytorioDirection;
      }
    }
    const newIsDiagTurret =
      e.toolId === 'flamethrower_turret' && e.turretDir8 !== undefined && (e.turretDir8 & 1) === 1;
    const newFp = newIsDiagTurret ? { width: 3, height: 3 } : getCapytorioToolFootprint(e.toolId, e.dir);
    e.dx = Math.round(ncx - (newFp.width - 1) * 0.5);
    e.dz = Math.round(ncz - (newFp.height - 1) * 0.5);
  }
  return true;
}

export function flipBlueprintEntriesHorizontal(entries: CapytorioBlueprintEntry[]): boolean {
  if (entries.length === 0) return false;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const isDiagTurret =
      e.toolId === 'flamethrower_turret' && e.turretDir8 !== undefined && (e.turretDir8 & 1) === 1;
    const fp = isDiagTurret ? { width: 3, height: 3 } : getCapytorioToolFootprint(e.toolId, e.dir);
    const cx = e.dx + (fp.width - 1) * 0.5;
    e.dx = Math.round(-cx - (fp.width - 1) * 0.5);
    if (e.turretDir8 !== undefined) {
      e.turretDir8 = ((8 - e.turretDir8) & 7) as 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
      e.dir = Math.floor(e.turretDir8 / 2) as CapytorioDirection;
    } else if (e.dir === 1) {
      e.dir = 3;
    } else if (e.dir === 3) {
      e.dir = 1;
    }
    if (e.baseType === 'splitter') {
      if (e.splitterInputPriority === 'left') e.splitterInputPriority = 'right';
      else if (e.splitterInputPriority === 'right') e.splitterInputPriority = 'left';
      if (e.splitterOutputPriority === 'left') e.splitterOutputPriority = 'right';
      else if (e.splitterOutputPriority === 'right') e.splitterOutputPriority = 'left';
    }
    if (canCapytorioToolFlip(e.toolId) && !isCapytorioCenteredFluidAssembler(e.toolId)) {
      e.flipped = e.flipped ? undefined : true;
    } else if (isCapytorioCenteredFluidAssembler(e.toolId)) {
      e.flipped = undefined;
    }
  }
  return true;
}

export function flipBlueprintEntriesVertical(entries: CapytorioBlueprintEntry[]): boolean {
  if (entries.length === 0) return false;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const fp = resolveBlueprintEntryFootprint(e);
    const cz = e.dz + (fp.height - 1) * 0.5;
    e.dz = Math.round(-cz - (fp.height - 1) * 0.5);
    if (e.turretDir8 !== undefined) {
      e.turretDir8 = ((12 - e.turretDir8) & 7) as 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
      e.dir = Math.floor(e.turretDir8 / 2) as CapytorioDirection;
    } else if (e.dir === 0) {
      e.dir = 2;
    } else if (e.dir === 2) {
      e.dir = 0;
    }
    if (e.baseType === 'splitter') {
      if (e.splitterInputPriority === 'left') e.splitterInputPriority = 'right';
      else if (e.splitterInputPriority === 'right') e.splitterInputPriority = 'left';
      if (e.splitterOutputPriority === 'left') e.splitterOutputPriority = 'right';
      else if (e.splitterOutputPriority === 'right') e.splitterOutputPriority = 'left';
    }
    if (canCapytorioToolFlip(e.toolId) && !isCapytorioCenteredFluidAssembler(e.toolId)) {
      e.flipped = e.flipped ? undefined : true;
    } else if (isCapytorioCenteredFluidAssembler(e.toolId)) {
      e.flipped = undefined;
    }
  }
  return true;
}

export function selectMachinesInBox(
  host: CapytorioBlueprintHost,
  gxA: number,
  gzA: number,
  gxB: number,
  gzB: number
): CapytorioMachine[] {
  const minX = Math.min(gxA, gxB);
  const maxX = Math.max(gxA, gxB);
  const minZ = Math.min(gzA, gzB);
  const maxZ = Math.max(gzA, gzB);
  const out: CapytorioMachine[] = [];
  for (const m of host.machines.values()) {
    const fp = host.getMachineFootprint(m);
    const mMaxX = m.gx + fp.width - 1;
    const mMaxZ = m.gz + fp.height - 1;
    if (mMaxX >= minX && m.gx <= maxX && mMaxZ >= minZ && m.gz <= maxZ) {
      out.push(m);
    }
  }
  return out;
}

export function selectMachinesInPolygon(
  host: CapytorioBlueprintHost,
  points: ReadonlyArray<{ gx: number; gz: number }>
): CapytorioMachine[] {
  const n = points.length;
  if (n === 0) return [];
  if (n === 1) {
    const m = host.getMachineAt(Math.round(points[0].gx), Math.round(points[0].gz));
    return m ? [m] : [];
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < n; i++) {
    const pt = points[i];
    if (pt.gx < minX) minX = pt.gx;
    if (pt.gx > maxX) maxX = pt.gx;
    if (pt.gz < minZ) minZ = pt.gz;
    if (pt.gz > maxZ) maxZ = pt.gz;
  }
  const pad = 1.15;
  const brushDistSq = 0.68 * 0.68;
  const out: CapytorioMachine[] = [];

  for (const m of host.machines.values()) {
    const fp = host.getMachineFootprint(m);
    const px = m.gx + (fp.width - 1) * 0.5;
    const pz = m.gz + (fp.height - 1) * 0.5;
    if (px < minX - pad || px > maxX + pad || pz < minZ - pad || pz > maxZ + pad) continue;

    let touched = false;
    for (let i = 0; i < n - 1; i++) {
      const ax = points[i].gx;
      const az = points[i].gz;
      const bx = points[i + 1].gx;
      const bz = points[i + 1].gz;
      const abx = bx - ax;
      const abz = bz - az;
      const lenSq = abx * abx + abz * abz;
      const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq)) : 0;
      const cx = ax + abx * t;
      const cz = az + abz * t;
      const dSq = (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
      if (dSq <= brushDistSq) {
        touched = true;
        break;
      }
    }
    if (touched) {
      out.push(m);
      continue;
    }

    if (n >= 3) {
      let inside = false;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const xi = points[i].gx;
        const zi = points[i].gz;
        const xj = points[j].gx;
        const zj = points[j].gz;
        const intersects =
          zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-9) + xi;
        if (intersects) inside = !inside;
      }
      if (inside) {
        out.push(m);
      }
    }
  }
  return out;
}

export function evaluateBlueprintPlacementAt(
  host: CapytorioBlueprintHost,
  originGx: number,
  originGz: number
): CapytorioBlueprintPlacementCheck[] {
  if (!host.clipboard || host.clipboard.entries.length === 0) return [];
  const remainingStock = new Map<string, number>();
  const plannedTiles = new Set<string>();
  const results: CapytorioBlueprintPlacementCheck[] = [];

  const isCut = host.clipboard.mode === 'cut';

  for (let i = 0; i < host.clipboard.entries.length; i++) {
    const entry = host.clipboard.entries[i];
    const gx = originGx + entry.dx;
    const gz = originGz + entry.dz;
    const fp = resolveBlueprintEntryFootprint(entry);
    const key = tileKey(gx, gz);
    const existingAnchor = host.machines.get(key);
    if (existingAnchor) {
      if (
        (!isCut && existingAnchor.type === 'assembler' && entry.baseType === 'assembler' && entry.recipeId) ||
        Boolean(host.canFastReplaceChestAt?.(gx, gz, entry.toolId))
      ) {
        results.push({ entry, gx, gz, valid: true });
      } else {
        results.push({ entry, gx, gz, valid: false, reason: 'occupied' });
      }
      continue;
    }

    let blocked = !host.canFootprintFit(
      gx,
      gz,
      fp.width,
      fp.height,
      undefined,
      entry.toolId === 'offshore_pump'
    );
    if (!blocked) {
      for (let dx = 0; dx < fp.width && !blocked; dx++) {
        for (let dz = 0; dz < fp.height; dz++) {
          if (plannedTiles.has(tileKey(gx + dx, gz + dz))) {
            blocked = true;
            break;
          }
        }
      }
    }
    if (blocked) {
      results.push({ entry, gx, gz, valid: false, reason: 'occupied' });
      continue;
    }
    if (
      entry.baseType === 'drill' &&
      entry.toolId !== 'offshore_pump' &&
      !(host.findFirstOreInMiningArea
        ? host.findFirstOreInMiningArea(
            gx,
            gz,
            fp.width,
            fp.height,
            entry.toolId,
            entry.toolId === 'pumpjack' ? 'oil' : 'solid'
          )
        : host.findFirstOreInFootprint(gx, gz, fp.width, fp.height))
    ) {
      results.push({ entry, gx, gz, valid: false, reason: 'needs_ore' });
      continue;
    }
    const resolved = resolveCapytorioPlaceableSpec(entry.toolId);
    if (!resolved) {
      results.push({ entry, gx, gz, valid: false, reason: 'no_stock' });
      continue;
    }
    if (!host.isFreeBuildMode?.()) {
      const stockKey = resolved.id;
      let avail = remainingStock.get(stockKey);
      if (avail === undefined) {
        avail = host.pocketItems[resolved.id] ?? 0;
      }
      if (avail <= 0) {
        results.push({ entry, gx, gz, valid: false, reason: 'no_stock' });
        continue;
      }
      remainingStock.set(stockKey, avail - 1);
    }
    for (let dx = 0; dx < fp.width; dx++) {
      for (let dz = 0; dz < fp.height; dz++) {
        plannedTiles.add(tileKey(gx + dx, gz + dz));
      }
    }
    results.push({ entry, gx, gz, valid: true });
  }
  return results;
}

function wireColorForConnector(conn: FactorioWireConnectorId): CircuitWireColor {
  if (conn === 5 || conn === 6) return 'copper';
  if (conn === 2 || conn === 4) return 'green';
  return 'red';
}

export function pasteBlueprintAt(
  host: CapytorioBlueprintHost,
  rawOriginGx: number,
  rawOriginGz: number
): { placedCount: number; skippedCount: number; updatedRecipesCount: number } {
  const clip = host.clipboard;
  if (
    !clip ||
    (clip.entries.length === 0 &&
      (!clip.rails || clip.rails.length === 0) &&
      (!clip.tiles || clip.tiles.length === 0))
  ) {
    return { placedCount: 0, skippedCount: 0, updatedRecipesCount: 0 };
  }

  // Honor absolute grid snapping when configured on the blueprint
  let originGx = rawOriginGx;
  let originGz = rawOriginGz;
  if (clip.snapToGrid && clip.snapToGrid.absolute && clip.snapToGrid.x > 0 && clip.snapToGrid.y > 0) {
    const ox = clip.snapToGrid.offsetX ?? 0;
    const oz = clip.snapToGrid.offsetY ?? 0;
    originGx = Math.round((rawOriginGx - ox) / clip.snapToGrid.x) * clip.snapToGrid.x + ox;
    originGz = Math.round((rawOriginGz - oz) / clip.snapToGrid.y) * clip.snapToGrid.y + oz;
  }

  const entries = clip.entries;
  const wasCut = clip.mode === 'cut';
  let placedCount = 0;
  let skippedCount = 0;
  let updatedRecipesCount = 0;
  const remainingEntries: CapytorioBlueprintEntry[] = [];
  const remainingCutSnapshots: CapytorioMachineUndoSnapshot[] = [];
  const placedMachineByEntryIndex = new Map<number, CapytorioMachine>();

  host.beginHistoryBatch('Paste blueprint');
  host.beginBlueprintPasteBatch?.();
  try {
    // 1. Place foundation/surface tiles first so buildings placed above them succeed
    if (clip.tiles && clip.tiles.length > 0 && host.placeBlueprintTile) {
      for (let ti = 0; ti < clip.tiles.length; ti++) {
        const t = clip.tiles[ti];
        if (host.placeBlueprintTile(originGx + t.dx, originGz + t.dz, t.name)) {
          placedCount++;
        }
      }
    }

    // 2. Commit 16-direction & elevated rail entries into CapytorioRailNetwork ghosts
    const railManagedKeys = new Set<string>();
    if (clip.rails && clip.rails.length > 0 && host.placeBlueprintRails) {
      const addedRails = host.placeBlueprintRails(originGx, originGz, clip.rails);
      placedCount += addedRails;
      for (let ri = 0; ri < clip.rails.length; ri++) {
        const r = clip.rails[ri];
        const toolId = r.kind === 'rail_ramp' ? 'rail_ramp' : r.kind === 'rail_support' ? 'rail_support' : 'rail';
        if (!r.elevated) {
          railManagedKeys.add(`${toolId}:${r.dx},${r.dz}`);
        }
      }
    }

    // 3. Place buildings, apply full configs & modules, and record placed machine references
    // L-2: When a blueprint carries explicit copper wires (connector 5/6):
    // - Poles wired to a `power_switch` skip all placement-time auto-wiring so poles separated by
    //   a breaker never short-circuit each other or an external grid.
    // - All other poles with explicit blueprint copper wires exclude only other poles placed by THIS
    //   paste so Step 4 restores exact intra-blueprint copper topology while STILL auto-wiring the
    //   pasted slice to pre-existing external factory poles!
    const bpCopperEntryIndices = new Set<number>();
    const powerSwitchCopperIndices = new Set<number>();
    if (clip.wires && clip.wires.length > 0) {
      for (let wi = 0; wi < clip.wires.length; wi++) {
        const w = clip.wires[wi];
        if (w.fromConnector === 5 || w.fromConnector === 6 || w.toConnector === 5 || w.toConnector === 6) {
          bpCopperEntryIndices.add(w.fromIndex);
          bpCopperEntryIndices.add(w.toIndex);
          const fromEntry = entries[w.fromIndex];
          const toEntry = entries[w.toIndex];
          if (fromEntry?.toolId === 'power_switch' || toEntry?.toolId === 'power_switch') {
            powerSwitchCopperIndices.add(w.fromIndex);
            powerSwitchCopperIndices.add(w.toIndex);
          }
        }
      }
    }
    const pastedPoleIds = new Set<number>();
    const ghostCoordByEntryIndex = new Map<number, { gx: number; gz: number }>();
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (
        railManagedKeys.size > 0 &&
        (entry.toolId === 'rail' || entry.toolId === 'rail_ramp' || entry.toolId === 'rail_support') &&
        railManagedKeys.has(`${entry.toolId}:${entry.dx},${entry.dz}`)
      ) {
        continue;
      }

      const gx = originGx + entry.dx;
      const gz = originGz + entry.dz;
      const key = tileKey(gx, gz);
      const existing = host.machines.get(key);
      const canFastReplaceBelt =
        entry.baseType === 'splitter' && existing !== undefined && existing.type === 'belt';
      const canFastReplaceChest = Boolean(
        existing && host.canFastReplaceChestAt?.(gx, gz, entry.toolId)
      );
      if (existing && !canFastReplaceBelt && !canFastReplaceChest) {
        placedMachineByEntryIndex.set(i, existing);
        if (
          !wasCut &&
          existing.type === 'assembler' &&
          entry.baseType === 'assembler' &&
          entry.recipeId &&
          existing.recipeId !== entry.recipeId
        ) {
          if (host.setAssemblerRecipeAt(gx, gz, entry.recipeId)) {
            updatedRecipesCount++;
          } else {
            skippedCount++;
          }
        } else {
          skippedCount++;
          if (wasCut) {
            remainingEntries.push(entry);
            if (host.undoCutSnapshot[i]) {
              remainingCutSnapshots.push(host.undoCutSnapshot[i]);
            }
          }
        }
        continue;
      }

      const copperAutoWireOpt: boolean | ReadonlySet<number> = powerSwitchCopperIndices.has(i)
        ? true
        : bpCopperEntryIndices.has(i)
          ? pastedPoleIds
          : false;
      const keepRecipeUnset = entry.baseType === 'assembler' && !entry.recipeId;
      const placed = host.placeMachine(
        entry.toolId,
        gx,
        gz,
        entry.dir,
        entry.recipeId,
        entry.flipped,
        entry.quality,
        entry.turretDir8,
        copperAutoWireOpt,
        keepRecipeUnset
      );
      if (placed.ok && placed.machine) {
        placedCount++;
        placedMachineByEntryIndex.set(i, placed.machine);
        if (isCapytorioElectricPoleVariant(placed.machine.variantItemId)) {
          pastedPoleIds.add(placed.machine.id);
        }
        if (
          entry.baseType === 'assembler' &&
          entry.recipeId &&
          placed.machine.recipeId !== entry.recipeId
        ) {
          host.setAssemblerRecipeAt(gx, gz, entry.recipeId);
        }
        host.applyConfigSnapshotToMachine(placed.machine, entry);
        if (entry.modules && entry.modules.length > 0) {
          host.reinstallModulesFromPocket?.(placed.machine, entry.modules, entry.moduleQualities);
        }
        if (
          entry.toolId === 'train_stop' &&
          (entry.stationName ||
            entry.stationLimit !== undefined ||
            entry.stationPriority !== undefined ||
            entry.stationColor)
        ) {
          host.configureTrainStopAt?.(
            gx,
            gz,
            entry.stationName,
            entry.stationLimit,
            entry.stationColor,
            entry.stationPriority
          );
        }
      } else {
        if (!wasCut && placed.missingStock && host.addConstructionGhost) {
          const ghostQueued = host.addConstructionGhost({
            gx,
            gz,
            toolId: entry.toolId,
            dir: entry.dir,
            ...(entry.recipeId ? { recipeId: entry.recipeId } : {}),
            ...(entry.flipped ? { flipped: true } : {}),
            ...(entry.quality && entry.quality !== 'normal' ? { quality: entry.quality } : {}),
            configSnapshot: { ...entry },
          });
          if (ghostQueued) {
            ghostCoordByEntryIndex.set(i, { gx, gz });
          }
        }
        skippedCount++;
        if (wasCut) {
          remainingEntries.push(entry);
          if (host.undoCutSnapshot[i]) {
            remainingCutSnapshots.push(host.undoCutSnapshot[i]);
          }
        }
      }
    }

    // 4. Restore red, green, and copper wire topology (`blueprint.wires`), deferring wires on ghosts
    if (clip.wires && clip.wires.length > 0 && (host.connectBlueprintWire || host.addPendingGhostWire)) {
      for (let wi = 0; wi < clip.wires.length; wi++) {
        const w = clip.wires[wi];
        const mA = placedMachineByEntryIndex.get(w.fromIndex);
        const mB = placedMachineByEntryIndex.get(w.toIndex);
        const color = wireColorForConnector(w.fromConnector);
        if (mA && mB && host.connectBlueprintWire) {
          host.connectBlueprintWire(mA.id, mB.id, color, w.fromConnector, w.toConnector);
        } else if ((color === 'red' || color === 'green') && host.addPendingGhostWire) {
          const gA = mA ? { gx: mA.gx, gz: mA.gz } : ghostCoordByEntryIndex.get(w.fromIndex);
          const gB = mB ? { gx: mB.gx, gz: mB.gz } : ghostCoordByEntryIndex.get(w.toIndex);
          if (gA && gB) {
            host.addPendingGhostWire({
              fromGx: gA.gx,
              fromGz: gA.gz,
              toGx: gB.gx,
              toGz: gB.gz,
              color,
              fromConnector: w.fromConnector,
              toConnector: w.toConnector,
            });
          }
        }
      }
    }

    // 5. Restore train schedules & groups (`blueprint.schedules`)
    if (clip.schedules && clip.schedules.length > 0 && host.applyBlueprintTrainSchedule) {
      for (let si = 0; si < clip.schedules.length; si++) {
        const sch = clip.schedules[si];
        for (let li = 0; li < sch.locomotiveIndices.length; li++) {
          const entry = entries[sch.locomotiveIndices[li]];
          if (!entry) continue;
          host.applyBlueprintTrainSchedule(
            originGx + entry.dx,
            originGz + entry.dz,
            sch.schedule,
            sch.groupName
          );
        }
      }
    }
  } finally {
    host.endBlueprintPasteBatch?.();
  }

  const totalApplied = placedCount + updatedRecipesCount;
  host.commitHistoryBatch(`Paste ${totalApplied} building${totalApplied === 1 ? '' : 's'}`);

  if (totalApplied > 0) {
    host.pasteAnchor = null;
  }

  if (wasCut) {
    if (skippedCount === 0 && (placedCount > 0 || updatedRecipesCount > 0)) {
      host.clipboard = null;
      host.clipboardToolState = 'off';
      host.pasteAnchor = null;
      host.undoCutSnapshot.length = 0;
    } else if (totalApplied > 0 && remainingEntries.length > 0) {
      host.clipboard = {
        ...clip,
        entries: remainingEntries,
        canUndoCut: remainingCutSnapshots.length > 0,
      };
      host.undoCutSnapshot = remainingCutSnapshots;
      host.clipboardToolState = 'paste';
    }
  }

  return { placedCount, skippedCount, updatedRecipesCount };
}

export async function importFactorioBlueprintStringIntoHost(
  host: CapytorioBlueprintHost,
  rawInput: string
): Promise<FactorioBlueprintImportResult & { addedIds: string[] }> {
  const decoded = await decodeFactorioBlueprintString(rawInput);
  if (!decoded.ok || decoded.blueprints.length === 0) {
    return { ...decoded, addedIds: [] };
  }

  const now = Date.now();
  const added: CapytorioSavedBlueprint[] = [];
  for (let i = 0; i < decoded.blueprints.length; i++) {
    const bp = decoded.blueprints[i];
    const saved: CapytorioSavedBlueprint = {
      id: `bp_imp_${now.toString(36)}_${host.allocateBlueprintUid()}`,
      label: bp.label,
      sourceMode: 'import',
      createdAt: now + i,
      width: bp.width,
      height: bp.height,
      entries: bp.entries.map(cloneBlueprintEntry),
      ...(bp.rails ? { rails: bp.rails.map((r) => ({ ...r })) } : {}),
      ...(bp.wires ? { wires: bp.wires.map((w) => ({ ...w })) } : {}),
      ...(bp.tiles ? { tiles: bp.tiles.map((t) => ({ ...t })) } : {}),
      ...(bp.schedules ? { schedules: bp.schedules.map(cloneScheduleEntry) } : {}),
      ...(bp.snapToGrid ? { snapToGrid: { ...bp.snapToGrid } } : {}),
      ...(bp.parameters ? { parameters: bp.parameters.map((p) => ({ ...p })) } : {}),
      ...(bp.bookPath ? { bookPath: [...bp.bookPath] } : {}),
    };
    added.push(saved);
  }

  host.blueprintLibrary.unshift(...added);
  if (host.blueprintLibrary.length > MAX_CAPYTORIO_BLUEPRINT_LIBRARY) {
    host.blueprintLibrary.length = MAX_CAPYTORIO_BLUEPRINT_LIBRARY;
  }

  const firstId = added[0]?.id;
  if (firstId) {
    host.selectBlueprintFromLibrary(firstId);
  }

  return {
    ...decoded,
    addedIds: added.map((b) => b.id),
  };
}

export async function exportBlueprintToFactorioStringFromHost(
  host: CapytorioBlueprintHost,
  id: string
): Promise<{
  ok: boolean;
  label: string;
  encoded: string;
  entityCount: number;
  error?: string;
}> {
  const bp =
    host.blueprintLibrary.find((b) => b.id === id) ??
    host.presetBlueprints.find((b) => b.id === id) ??
    null;
  if (
    !bp ||
    (bp.entries.length === 0 &&
      (!bp.rails || bp.rails.length === 0) &&
      (!bp.tiles || bp.tiles.length === 0))
  ) {
    return {
      ok: false,
      label: '',
      encoded: '',
      entityCount: 0,
      error: 'Blueprint not found or empty.',
    };
  }
  const encoded = await encodeFactorioBlueprintString({
    label: bp.label,
    entries: bp.entries,
    rails: bp.rails,
    wires: bp.wires,
    tiles: bp.tiles,
    schedules: bp.schedules,
    snapToGrid: bp.snapToGrid,
    parameters: bp.parameters,
    bookPath: bp.bookPath,
  });
  return {
    ok: true,
    label: bp.label,
    encoded,
    entityCount: bp.entries.length + (bp.rails?.length ?? 0),
  };
}

export async function exportFactoryToFactorioStringFromHost(
  host: CapytorioBlueprintHost,
  label: string = 'Capytorio Factory'
): Promise<{
  ok: boolean;
  label: string;
  encoded: string;
  entityCount: number;
  error?: string;
}> {
  const allMachines = Array.from(host.machines.values());
  const rawRailsProbe = host.getFactoryBlueprintRails?.(0, 0) ?? [];
  const rawTilesProbe = host.getFactoryBlueprintTiles?.(0, 0) ?? [];
  if (allMachines.length === 0 && rawRailsProbe.length === 0 && rawTilesProbe.length === 0) {
    return {
      ok: false,
      label,
      encoded: '',
      entityCount: 0,
      error: 'No buildings placed on the factory floor yet.',
    };
  }

  let minGx = Infinity;
  let minGz = Infinity;
  for (let i = 0; i < allMachines.length; i++) {
    if (allMachines[i].gx < minGx) minGx = allMachines[i].gx;
    if (allMachines[i].gz < minGz) minGz = allMachines[i].gz;
  }
  for (let i = 0; i < rawRailsProbe.length; i++) {
    if (rawRailsProbe[i].dx < minGx) minGx = rawRailsProbe[i].dx;
    if (rawRailsProbe[i].dz < minGz) minGz = rawRailsProbe[i].dz;
  }
  for (let i = 0; i < rawTilesProbe.length; i++) {
    if (rawTilesProbe[i].dx < minGx) minGx = rawTilesProbe[i].dx;
    if (rawTilesProbe[i].dz < minGz) minGz = rawTilesProbe[i].dz;
  }
  if (!Number.isFinite(minGx)) minGx = 0;
  if (!Number.isFinite(minGz)) minGz = 0;

  const entryIndexByMachineId = new Map<number, number>();
  const entries: CapytorioBlueprintEntry[] = allMachines.map((m, idx) => {
    entryIndexByMachineId.set(m.id, idx);
    return {
      dx: m.gx - minGx,
      dz: m.gz - minGz,
      toolId: m.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[m.type],
      baseType: m.type,
      dir: m.dir,
      ...(m.type === 'tunnel' && host.getTunnelRole ? { tunnelType: host.getTunnelRole(m) } : {}),
      flipped: m.flipped ? true : undefined,
      quality: m.quality && m.quality !== 'normal' ? m.quality : undefined,
      recipeId: m.recipeId,
      recipeQuality: m.recipeQuality && m.recipeQuality !== 'normal' ? m.recipeQuality : undefined,
      splitterInputPriority: m.splitterInputPriority,
      splitterOutputPriority: m.splitterOutputPriority,
      splitterFilterItem: m.splitterFilterItem,
      ...(m.splitterFilterQuality && m.splitterFilterQuality !== 'normal'
        ? { filterQuality: m.splitterFilterQuality }
        : {}),
      inserterFilterMode: m.inserterFilterMode,
      inserterFilters: m.inserterFilters ? [...m.inserterFilters] : undefined,
      ...(m.inserterFilterQualities && m.inserterFilterQualities.some((q) => q && q !== 'normal')
        ? { inserterFilterQualities: [...m.inserterFilterQualities] }
        : {}),
      inserterStackLimit: m.inserterStackLimit,
      chestSlotLimit: m.chestSlotLimit,
      ...(() => {
        if (!m.modules || m.modules.length === 0) return {};
        const baseMods: CapytorioItemId[] = [];
        const modQuals: Array<CapytorioQualityId | undefined> = [];
        let hasNonNormal = false;
        for (let mi = 0; mi < m.modules.length; mi++) {
          const raw = m.modules[mi];
          const atIdx = raw.indexOf('@');
          if (atIdx > 0) {
            const baseId = raw.slice(0, atIdx) as CapytorioItemId;
            const q = raw.slice(atIdx + 1) as CapytorioQualityId;
            baseMods.push(baseId);
            if (q && q !== 'normal') {
              modQuals.push(q);
              hasNonNormal = true;
            } else {
              modQuals.push(undefined);
            }
          } else {
            baseMods.push(raw);
            modQuals.push(undefined);
          }
        }
        return {
          modules: baseMods,
          ...(hasNonNormal ? { moduleQualities: modQuals } : {}),
        };
      })(),
      constantConfig: m.constantConfig
        ? {
            enabled: m.constantConfig.enabled,
            signals: m.constantConfig.signals.map((s) => ({ ...s })),
          }
        : undefined,
      arithmeticConfig: m.arithmeticConfig ? { ...m.arithmeticConfig } : undefined,
      deciderConfig: m.deciderConfig
        ? {
            conditions: m.deciderConfig.conditions.map((c) => ({ ...c })),
            outputs: m.deciderConfig.outputs.map((o) => ({ ...o })),
          }
        : undefined,
      selectorConfig: m.selectorConfig ? { ...m.selectorConfig } : undefined,
      circuitBehavior: m.circuitBehavior
        ? {
            ...m.circuitBehavior,
            condition: m.circuitBehavior.condition ? { ...m.circuitBehavior.condition } : undefined,
          }
        : undefined,
      logisticConfig: m.logisticConfig
        ? {
            ...m.logisticConfig,
            requests: m.logisticConfig.requests
              ? m.logisticConfig.requests.map((r) => ({ ...r }))
              : undefined,
          }
        : undefined,
      speakerConfig: m.speakerConfig ? { ...m.speakerConfig } : undefined,
      displayPanelConfig: m.displayPanelConfig
        ? {
            ...m.displayPanelConfig,
            rules: m.displayPanelConfig.rules
              ? m.displayPanelConfig.rules.map((r) => ({
                  ...r,
                  condition: { ...r.condition },
                }))
              : undefined,
          }
        : undefined,
      powerSwitchClosed: m.variantItemId === 'power_switch' ? m.powerSwitchClosed : undefined,
    };
  });

  // Export live circuit & copper wire links
  const wires: CapytorioBlueprintWireEntry[] = [];
  const rawWires = host.getAllCircuitWires?.() ?? [];
  for (let i = 0; i < rawWires.length; i++) {
    const w = rawWires[i];
    const fromIndex = entryIndexByMachineId.get(w.machineIdA);
    const toIndex = entryIndexByMachineId.get(w.machineIdB);
    if (fromIndex === undefined || toIndex === undefined) continue;
    const defaultConn: FactorioWireConnectorId =
      w.color === 'copper' ? 5 : w.color === 'green' ? 2 : 1;
    wires.push({
      fromIndex,
      fromConnector: w.connectorA ?? defaultConn,
      toIndex,
      toConnector: w.connectorB ?? defaultConn,
    });
  }

  const rails = host.getFactoryBlueprintRails?.(minGx, minGz) ?? [];
  const tiles = host.getFactoryBlueprintTiles?.(minGx, minGz) ?? [];
  const schedules = host.getFactoryBlueprintSchedules?.(entryIndexByMachineId) ?? [];

  const encoded = await encodeFactorioBlueprintString({
    label,
    entries,
    ...(rails.length > 0 ? { rails } : {}),
    ...(tiles.length > 0 ? { tiles } : {}),
    ...(wires.length > 0 ? { wires } : {}),
    ...(schedules.length > 0 ? { schedules } : {}),
  });
  return {
    ok: true,
    label,
    encoded,
    entityCount: entries.length + rails.length + tiles.length,
  };
}

export async function exportBlueprintLibraryAsFactorioBookStringFromHost(
  host: CapytorioBlueprintHost,
  bookLabel: string = 'Capytorio Blueprint Book'
): Promise<{
  ok: boolean;
  label: string;
  encoded: string;
  blueprintCount: number;
  entityCount: number;
  error?: string;
}> {
  const source =
    host.blueprintLibrary.length > 0 ? host.blueprintLibrary : host.presetBlueprints;
  if (source.length === 0) {
    return {
      ok: false,
      label: bookLabel,
      encoded: '',
      blueprintCount: 0,
      entityCount: 0,
      error: 'No blueprints available to export.',
    };
  }
  const encoded = await encodeFactorioBlueprintBookString(source, bookLabel);
  const entityCount = source.reduce((acc, bp) => acc + bp.entries.length + (bp.rails?.length ?? 0), 0);
  return {
    ok: true,
    label: bookLabel,
    encoded,
    blueprintCount: source.length,
    entityCount,
  };
}
