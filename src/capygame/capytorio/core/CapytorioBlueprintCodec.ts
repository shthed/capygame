import {
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  RECIPE_BY_ID,
  getCapytorioChestSlotCount,
  getCapytorioFootprint,
  isCapytorioFluidId,
  type CapytorioDirection,
  type CapytorioFluidId,
  type CapytorioItemId,
  type CapytorioMachineType,
  type CapytorioRecipeId,
} from './CapytorioData';
import { getBeltTierMaxCenterSpan } from './CapytorioBeltTiers';
import {
  toExternalFactorioHyphenId,
  toNativeCapyId,
} from './CapytorioExternalIdCodec';
import { canCapytorioToolFlip } from './CapytorioLogisticsMath';
import {
  isCapytorioQualityId,
  normalizeCapytorioQuality,
  type CapytorioQualityId,
} from '../networks/CapytorioQualitySystem';
import type {
  ArithmeticCombinatorConfig,
  ArithmeticOp,
  CircuitComparator,
  CircuitConditionConfig,
  ConstantCombinatorConfig,
  DeciderCombinatorConfig,
  DisplayPanelConfig,
  DisplayPanelRule,
  EntityCircuitBehavior,
  FactorioWireConnectorId,
  SelectorCombinatorConfig,
  SelectorMode,
  SpeakerConfig,
} from '../networks/CapytorioCircuitNetwork';
import type { LogisticChestConfig, LogisticRequestSlot } from '../networks/CapytorioBotNetwork';
import type {
  CapytorioRailSegmentKind,
  CapytorioTrainInterrupt,
  CapytorioTrainSchedule,
  CapytorioTrainScheduleStop,
  CapytorioTrainWaitCondition,
} from '../rail/CapytorioRailContracts';
import type {
  CapytorioBlueprintBookTreeNode,
  CapytorioBlueprintLogisticSectionMeta,
  CapytorioBlueprintParameterSpec,
  CapytorioBlueprintRailEntry,
  CapytorioBlueprintScheduleEntry,
  CapytorioBlueprintSnapToGrid,
  CapytorioBlueprintTileEntry,
  CapytorioBlueprintWireEntry,
  FactorioRgbaColor,
} from './CapytorioBlueprintContracts';
import type {
  CapytorioBlueprintEntry,
  CapytorioSavedBlueprint,
} from '../sim/CapytorioFactoryEngine';

/**
 * Canonical Factorio 2.0/2.1 uint64 version header (2.0.72+, bit-packed `(major << 48) | (minor << 32) | (patch << 16)`).
 * Decodes natively in Factorio 2.0 & 2.1 Space Age with full 16-direction rails, quality, wires, and parameters.
 */
export const FACTORIO_EXPORT_VERSION = 562949958139904;

export const SAMPLE_STARTER_MALL_BLUEPRINT_ID = 'preset_starter_mall';
export const SAMPLE_STARTER_MALL_ORIGIN_GX = -8;
export const SAMPLE_STARTER_MALL_ORIGIN_GZ = -8;

export interface FactorioSkippedEntity {
  name: string;
  count: number;
}

export interface DecodedFactorioBlueprint {
  label: string;
  width: number;
  height: number;
  entries: CapytorioBlueprintEntry[];
  rails?: CapytorioBlueprintRailEntry[];
  wires?: CapytorioBlueprintWireEntry[];
  tiles?: CapytorioBlueprintTileEntry[];
  schedules?: CapytorioBlueprintScheduleEntry[];
  snapToGrid?: CapytorioBlueprintSnapToGrid;
  parameters?: CapytorioBlueprintParameterSpec[];
  bookPath?: string[];
}

export interface FactorioBlueprintImportResult {
  ok: boolean;
  kind: 'blueprint' | 'blueprint_book';
  bookLabel?: string;
  bookTree?: CapytorioBlueprintBookTreeNode;
  blueprints: DecodedFactorioBlueprint[];
  importedEntityCount: number;
  skippedEntities: FactorioSkippedEntity[];
  skippedTotalCount: number;
  migratedLegacyCount?: number;
  unmappedRecipes?: FactorioSkippedEntity[];
  unmappedRecipeTotalCount?: number;
  error?: string;
}

/**
 * Strict exact-match bidirectional table between Factorio 2.0/2.1 prototype entity names
 * and all 111 live Capytorio placeable tool IDs. Unsupported/modded entities are intentionally
 * excluded so imports never silently substitute unrelated buildings.
 */
const FACTORIO_ENTITY_TO_CAPYTORIO: Record<string, string> = {
  // Mining & extraction
  'burner-mining-drill': 'burner_mining_drill',
  'electric-mining-drill': 'electric_mining_drill',
  'big-mining-drill': 'big_mining_drill',
  pumpjack: 'pumpjack',
  'offshore-pump': 'offshore_pump',
  // Belts, undergrounds & splitters (tiers 1..4)
  'transport-belt': 'transport_belt',
  'fast-transport-belt': 'fast_transport_belt',
  'express-transport-belt': 'express_transport_belt',
  'turbo-transport-belt': 'turbo_transport_belt',
  'underground-belt': 'underground_belt',
  'fast-underground-belt': 'fast_underground_belt',
  'express-underground-belt': 'express_underground_belt',
  'turbo-underground-belt': 'turbo_underground_belt',
  splitter: 'splitter',
  'fast-splitter': 'fast_splitter',
  'express-splitter': 'express_splitter',
  'turbo-splitter': 'turbo_splitter',
  // Inserters
  'burner-inserter': 'burner_inserter',
  inserter: 'inserter',
  'long-handed-inserter': 'long_handed_inserter',
  'fast-inserter': 'fast_inserter',
  'bulk-inserter': 'bulk_inserter',
  'stack-inserter': 'stack_inserter',
  // Storage & logistic chests
  'wooden-chest': 'wooden_chest',
  'iron-chest': 'iron_chest',
  'steel-chest': 'steel_chest',
  'passive-provider-chest': 'passive_provider_chest',
  'active-provider-chest': 'active_provider_chest',
  'storage-chest': 'storage_chest',
  'buffer-chest': 'buffer_chest',
  'requester-chest': 'requester_chest',
  // Smelting, recycling & production
  'stone-furnace': 'stone_furnace',
  'steel-furnace': 'steel_furnace',
  'electric-furnace': 'electric_furnace',
  recycler: 'recycler',
  'assembling-machine-1': 'assembling_machine_1',
  'assembling-machine-2': 'assembling_machine_2',
  'assembling-machine-3': 'assembling_machine_3',
  foundry: 'foundry',
  'electromagnetic-plant': 'electromagnetic_plant',
  biochamber: 'biochamber',
  'cryogenic-plant': 'cryogenic_plant',
  'agricultural-tower': 'agricultural_tower',
  'captive-sausage-dog-kennel': 'captive_sausage_dog_kennel',
  // Power, thermal & lightning
  boiler: 'boiler',
  'heat-pipe': 'heat_pipe',
  'heat-exchanger': 'heat_exchanger',
  'heating-tower': 'heating_tower',
  'steam-engine': 'steam_engine',
  'steam-turbine': 'steam_turbine',
  'solar-panel': 'solar_panel',
  accumulator: 'accumulator',
  'nuclear-reactor': 'nuclear_reactor',
  'fusion-reactor': 'fusion_reactor',
  'fusion-generator': 'fusion_generator',
  'lightning-rod': 'lightning_rod',
  'lightning-collector': 'lightning_collector',
  // Research, beacons, radar & optics
  lab: 'lab',
  biolab: 'biolab',
  beacon: 'beacon',
  radar: 'radar',
  'small-lamp': 'small_lamp',
  // Electric distribution & circuits
  'small-electric-pole': 'small_electric_pole',
  'medium-electric-pole': 'medium_electric_pole',
  'big-electric-pole': 'big_electric_pole',
  substation: 'substation',
  'power-switch': 'power_switch',
  'constant-combinator': 'constant_combinator',
  'arithmetic-combinator': 'arithmetic_combinator',
  'decider-combinator': 'decider_combinator',
  'selector-combinator': 'selector_combinator',
  'programmable-speaker': 'programmable_speaker',
  'display-panel': 'display_panel',
  // Defense & turrets
  'stone-wall': 'stone_wall',
  gate: 'gate',
  'land-mine': 'land_mine',
  'gun-turret': 'gun_turret',
  'laser-turret': 'laser_turret',
  'flamethrower-turret': 'flamethrower_turret',
  'rocket-turret': 'rocket_turret',
  'tesla-turret': 'tesla_turret',
  'railgun-turret': 'railgun_turret',
  'artillery-turret': 'artillery_turret',
  // Space Age orbital & logistics
  'rocket-silo': 'rocket_silo',
  'cargo-landing-pad': 'cargo_landing_pad',
  'cargo-bay': 'cargo_bay',
  'landing-pad-unloading-bay': 'landing_pad_unloading_bay',
  'space-platform-hub': 'space_platform_hub',
  'asteroid-collector': 'asteroid_collector',
  crusher: 'crusher',
  thruster: 'thruster',
  // Fluids
  pipe: 'pipe',
  'pipe-to-ground': 'pipe_to_ground',
  pump: 'pump',
  'storage-tank': 'storage_tank',
  'oil-refinery': 'oil_refinery',
  'chemical-plant': 'chemical_plant',
  centrifuge: 'centrifuge',
  // Rails, trains, vehicles & robotics
  rail: 'rail',
  'straight-rail': 'rail',
  'rail-ramp': 'rail_ramp',
  'rail-support': 'rail_support',
  'train-stop': 'train_stop',
  'rail-signal': 'rail_signal',
  'rail-chain-signal': 'rail_chain_signal',
  locomotive: 'locomotive',
  'cargo-wagon': 'cargo_wagon',
  'fluid-wagon': 'fluid_wagon',
  'artillery-wagon': 'artillery_wagon',
  car: 'car',
  tank: 'tank',
  capytron: 'capytron',
  beeport: 'beeport',
};

const CAPYTORIO_TO_FACTORIO_ENTITY: Record<string, string> = {};
for (const [factorioName, capyId] of Object.entries(FACTORIO_ENTITY_TO_CAPYTORIO)) {
  if (!CAPYTORIO_TO_FACTORIO_ENTITY[capyId]) {
    CAPYTORIO_TO_FACTORIO_ENTITY[capyId] = factorioName;
  }
}
// Ensure canonical Factorio 2.0/2.1 export names for aliased entities
CAPYTORIO_TO_FACTORIO_ENTITY.rail = 'straight-rail';

/** Factorio 2.0/2.1 rail prototypes mapped to 16-direction rail entries. */
const FACTORIO_RAIL_PROTOTYPE_INFO: Readonly<
  Record<
    string,
    {
      kind: 'rail' | 'rail_ramp' | 'rail_support';
      elevated: boolean;
      railKind?: CapytorioRailSegmentKind;
      width: number;
      height: number;
      alsoKeepInEntries?: boolean;
    }
  >
> = {
  rail: { kind: 'rail', elevated: false, railKind: 'straight', width: 2, height: 2, alsoKeepInEntries: true },
  'straight-rail': {
    kind: 'rail',
    elevated: false,
    railKind: 'straight',
    width: 2,
    height: 2,
    alsoKeepInEntries: true,
  },
  'half-diagonal-rail': { kind: 'rail', elevated: false, railKind: 'half_diagonal', width: 2, height: 2 },
  'curved-rail-a': { kind: 'rail', elevated: false, railKind: 'curved_a', width: 2, height: 2 },
  'curved-rail-b': { kind: 'rail', elevated: false, railKind: 'curved_b', width: 2, height: 2 },
  'elevated-straight-rail': { kind: 'rail', elevated: true, railKind: 'straight', width: 2, height: 2 },
  'elevated-half-diagonal-rail': { kind: 'rail', elevated: true, railKind: 'half_diagonal', width: 2, height: 2 },
  'elevated-curved-rail-a': { kind: 'rail', elevated: true, railKind: 'curved_a', width: 2, height: 2 },
  'elevated-curved-rail-b': { kind: 'rail', elevated: true, railKind: 'curved_b', width: 2, height: 2 },
  'rail-ramp': { kind: 'rail_ramp', elevated: false, width: 4, height: 16, alsoKeepInEntries: true },
  'rail-support': { kind: 'rail_support', elevated: false, width: 3, height: 3, alsoKeepInEntries: true },
};

/** Fallback Factorio prototype names when a Capytorio base machine type has no explicit variant ID. */
const BASE_MACHINE_TO_FACTORIO_ENTITY: Record<CapytorioMachineType, string> = {
  drill: 'electric-mining-drill',
  belt: 'transport-belt',
  tunnel: 'underground-belt',
  splitter: 'splitter',
  inserter: 'inserter',
  furnace: 'electric-furnace',
  assembler: 'assembling-machine-1',
  chest: 'iron-chest',
  boiler: 'boiler',
  generator: 'steam-engine',
  lab: 'lab',
};

/**
 * Factorio 1.1 -> 2.0/2.1 decode-only entity migrations (never emitted on 2.0 export).
 * Note: Factorio 1.1 `stack-inserter` is migrated to `bulk_inserter` only when `!isV2`,
 * while Factorio 2.0/Space Age `stack-inserter` stays mapped to `stack_inserter`.
 */
const FACTORIO_11_LEGACY_ENTITY_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  'logistic-chest-passive-provider': 'passive_provider_chest',
  'logistic-chest-active-provider': 'active_provider_chest',
  'logistic-chest-storage': 'storage_chest',
  'logistic-chest-buffer': 'buffer_chest',
  'logistic-chest-requester': 'requester_chest',
  'filter-inserter': 'fast_inserter',
  'stack-filter-inserter': 'bulk_inserter',
});

/**
 * Factorio 1.1 -> 2.0/2.1 decode-only item/recipe/signal ID migrations.
 */
const FACTORIO_11_LEGACY_ITEM_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  logistic_chest_passive_provider: 'passive_provider_chest',
  logistic_chest_active_provider: 'active_provider_chest',
  logistic_chest_storage: 'storage_chest',
  logistic_chest_buffer: 'buffer_chest',
  logistic_chest_requester: 'requester_chest',
  filter_inserter: 'fast_inserter',
  stack_filter_inserter: 'bulk_inserter',
  effectivity_module: 'efficiency_module',
  effectivity_module_2: 'efficiency_module_2',
  effectivity_module_3: 'efficiency_module_3',
  empty_barrel: 'barrel',
  used_up_uranium_fuel_cell: 'depleted_uranium_fuel_cell',
});

export function mapFactorioEntityToCapytorioTool(
  factorioName: string,
  isV2: boolean = true
): {
  toolId: string;
  baseType: CapytorioMachineType;
  migratedLegacy?: boolean;
} | null {
  const key = factorioName.trim().toLowerCase();
  // Factorio 1.1 `stack-inserter` migrated to `bulk-inserter` in Factorio 2.0
  if (!isV2 && key === 'stack-inserter') {
    const placeable = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE.bulk_inserter;
    return placeable ? { toolId: 'bulk_inserter', baseType: placeable.baseType, migratedLegacy: true } : null;
  }
  const legacyToolId = FACTORIO_11_LEGACY_ENTITY_ALIASES[key];
  if (legacyToolId) {
    const placeable = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[legacyToolId];
    return placeable ? { toolId: legacyToolId, baseType: placeable.baseType, migratedLegacy: true } : null;
  }
  const nativeId = toNativeCapyId(key);
  const toolId =
    FACTORIO_ENTITY_TO_CAPYTORIO[key] ??
    FACTORIO_ENTITY_TO_CAPYTORIO[nativeId.replace(/_/g, '-')] ??
    (CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[nativeId] ? nativeId : undefined);
  if (!toolId) return null;
  const placeable = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[toolId];
  if (!placeable) return null;
  return { toolId, baseType: placeable.baseType };
}

export function mapCapytorioEntryToFactorioEntityName(entry: CapytorioBlueprintEntry): string {
  const externalHyphen = toExternalFactorioHyphenId(entry.toolId);
  if (externalHyphen !== entry.toolId.replace(/_/g, '-')) {
    return externalHyphen;
  }
  if (CAPYTORIO_TO_FACTORIO_ENTITY[entry.toolId]) {
    return CAPYTORIO_TO_FACTORIO_ENTITY[entry.toolId];
  }
  return BASE_MACHINE_TO_FACTORIO_ENTITY[entry.baseType] ?? 'transport-belt';
}

export function mapFactorioItemOrRecipeToCapytorio(
  rawName: unknown,
  isV2: boolean = true
): string | undefined {
  let str: string | null = null;
  if (typeof rawName === 'string') {
    str = rawName;
  } else if (rawName && typeof rawName === 'object' && typeof (rawName as { name?: unknown }).name === 'string') {
    // Factorio 2.0 filter objects use { name: "iron-plate", quality?: "normal" }
    str = (rawName as { name: string }).name;
  }
  if (!str) return undefined;
  const trimmed = str.trim();
  if (!trimmed) return undefined;
  // Preserve uppercase single-letter virtual signals (`signal-A`..`signal-Z` -> `signal_A`..`signal_Z`)
  if (/^signal-[A-Z]$/.test(trimmed)) {
    return `signal_${trimmed[7]}`;
  }
  const nativeId = toNativeCapyId(trimmed);
  if (!isV2 && nativeId === 'stack_inserter') {
    return 'bulk_inserter';
  }
  return FACTORIO_11_LEGACY_ITEM_ALIASES[nativeId] ?? nativeId;
}

export function extractFactorioQuality(raw: unknown): CapytorioQualityId | undefined {
  if (typeof raw === 'string') {
    const cleaned = raw.trim().toLowerCase();
    return isCapytorioQualityId(cleaned) ? cleaned : undefined;
  }
  if (raw && typeof raw === 'object' && typeof (raw as { quality?: unknown }).quality === 'string') {
    const cleaned = (raw as { quality: string }).quality.trim().toLowerCase();
    return isCapytorioQualityId(cleaned) ? cleaned : undefined;
  }
  return undefined;
}

export function mapCapytorioItemOrRecipeToFactorio(capyId: string): string {
  if (/^signal_[A-Z]$/.test(capyId)) {
    return `signal-${capyId[7]}`;
  }
  return toExternalFactorioHyphenId(capyId);
}

function mapFactorioSignalToCapytorio(sig: unknown, isV2: boolean = true): string | undefined {
  if (!sig) return undefined;
  if (typeof sig === 'string') return mapFactorioItemOrRecipeToCapytorio(sig, isV2);
  if (typeof sig === 'object' && typeof (sig as { name?: unknown }).name === 'string') {
    return mapFactorioItemOrRecipeToCapytorio((sig as { name: string }).name, isV2);
  }
  return undefined;
}

function mapCapytorioSignalToFactorio(signalId: string): { type: string; name: string } {
  const fName = mapCapytorioItemOrRecipeToFactorio(signalId);
  if (
    fName.startsWith('signal-') ||
    fName.startsWith('parameter-')
  ) {
    return { type: 'virtual', name: fName };
  }
  if (
    fName === 'water' ||
    fName === 'steam' ||
    fName === 'crude-oil' ||
    fName === 'heavy-oil' ||
    fName === 'light-oil' ||
    fName === 'petroleum-gas' ||
    fName === 'sulfuric-acid' ||
    fName === 'lubricant' ||
    fName === 'lava' ||
    fName === 'molten-iron' ||
    fName === 'molten-copper' ||
    fName === 'holmium-solution' ||
    fName === 'electrolyte' ||
    fName === 'ammoniacal-solution' ||
    fName === 'ammonia' ||
    fName === 'fluorine' ||
    fName === 'fluoroketone-hot' ||
    fName === 'fluoroketone-cold' ||
    fName === 'lithium-brine' ||
    fName === 'thruster-fuel' ||
    fName === 'thruster-oxidizer' ||
    fName === 'fusion-plasma'
  ) {
    return { type: 'fluid', name: fName };
  }
  return { type: 'item', name: fName };
}

function normalizeFactorioComparator(raw: unknown): CircuitComparator {
  switch (raw) {
    case '=':
    case '!=':
    case '<':
    case '>':
    case '<=':
    case '>=':
      return raw;
    case '≠':
      return '!=';
    case '≤':
      return '<=';
    case '≥':
      return '>=';
    default:
      return '>';
  }
}

function normalizeFactorioArithmeticOp(raw: unknown): ArithmeticOp {
  switch (raw) {
    case '+':
    case '-':
    case '*':
    case '/':
    case '%':
    case '^':
    case '<<':
    case '>>':
    case 'AND':
    case 'OR':
    case 'XOR':
      return raw;
    default:
      return '+';
  }
}

function mapSelectorModeFromFactorio(raw: unknown): SelectorMode {
  switch (raw) {
    case 'count':
      return 'count';
    case 'random':
      return 'random';
    case 'stack-size':
    case 'stack_size':
      return 'stack_size';
    case 'rocket-capacity':
    case 'rocket_capacity':
      return 'rocket_capacity';
    case 'quality-filter':
    case 'quality_filter':
      return 'quality_filter';
    case 'quality-transfer':
    case 'quality_transfer':
      return 'quality_transfer';
    default:
      return 'select';
  }
}

function mapSelectorModeToFactorio(mode: SelectorMode): string {
  switch (mode) {
    case 'stack_size':
      return 'stack-size';
    case 'rocket_capacity':
      return 'rocket-capacity';
    case 'quality_filter':
      return 'quality-filter';
    case 'quality_transfer':
      return 'quality-transfer';
    default:
      return mode;
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const cleaned = b64.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(cleaned) || cleaned.length === 0) {
    throw new Error('Blueprint string contains invalid Base64 characters');
  }
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(cleaned, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binary = atob(cleaned);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export const MAX_DECOMPRESSED_BLUEPRINT_BYTES = 4 * 1024 * 1024; // 4 MB safety cap

async function runWebStream(
  input: Uint8Array,
  stream: CompressionStream | DecompressionStream,
  maxOutputBytes?: number
): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  let writeError: unknown = null;
  const writePromise = writer
    .write(input as unknown as BufferSource)
    .then(() => writer.close())
    .catch((err) => {
      writeError = err;
    });

  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let totalLen = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        totalLen += value.byteLength;
        if (maxOutputBytes !== undefined && totalLen > maxOutputBytes) {
          await reader.cancel().catch(() => {});
          await writer.abort().catch(() => {});
          await writePromise;
          throw new Error(
            `Decompressed blueprint exceeds maximum allowed size (${Math.round(maxOutputBytes / (1024 * 1024))} MB).`
          );
        }
        chunks.push(value);
      }
    }
  } catch (readErr) {
    await reader.cancel().catch(() => {});
    await writer.abort().catch(() => {});
    await writePromise;
    throw readErr;
  } finally {
    reader.releaseLock();
  }
  await writePromise;
  if (writeError) {
    throw writeError;
  }

  const merged = new Uint8Array(totalLen);
  let offset = 0;
  for (let i = 0; i < chunks.length; i++) {
    merged.set(chunks[i], offset);
    offset += chunks[i].byteLength;
  }
  return merged;
}

async function deflateZlib(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream !== 'undefined') {
    return runWebStream(bytes, new CompressionStream('deflate'));
  }
  throw new Error('Zlib compression (CompressionStream) is unavailable in this environment');
}

async function inflateZlib(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'undefined') {
    return runWebStream(
      bytes,
      new DecompressionStream('deflate'),
      MAX_DECOMPRESSED_BLUEPRINT_BYTES
    );
  }
  throw new Error('Zlib decompression (DecompressionStream) is unavailable in this environment');
}

interface FactorioRawSignal {
  type?: string;
  name?: string;
  quality?: string;
}

interface FactorioRawWireNetworks {
  red?: boolean;
  green?: boolean;
}

interface FactorioRawCondition {
  first_signal?: FactorioRawSignal;
  comparator?: string;
  second_signal?: FactorioRawSignal;
  constant?: number;
  compare_type?: 'and' | 'or';
  first_signal_networks?: FactorioRawWireNetworks;
  second_signal_networks?: FactorioRawWireNetworks;
}

interface FactorioRawModuleInsertPlan {
  id?: { name?: string; quality?: string };
  items?: {
    in_inventory?: Array<{ inventory?: number; stack?: number; count?: number }>;
  };
}

interface FactorioRawControlBehavior {
  is_on?: boolean;
  sections?: {
    sections?: Array<{
      index?: number;
      group?: string;
      active?: boolean;
      filters?: Array<{
        index?: number;
        name?: string;
        type?: string;
        quality?: string;
        count?: number;
        min?: number;
      }>;
    }>;
  };
  filters?: Array<{
    index?: number;
    signal?: FactorioRawSignal;
    name?: string;
    quality?: string;
    count?: number;
  }>;
  arithmetic_conditions?: {
    first_signal?: FactorioRawSignal;
    first_constant?: number;
    operation?: string;
    second_signal?: FactorioRawSignal;
    second_constant?: number;
    output_signal?: FactorioRawSignal;
  };
  decider_conditions?: {
    conditions?: FactorioRawCondition[];
    outputs?: Array<{
      signal?: FactorioRawSignal;
      copy_count_from_input?: boolean;
      networks?: FactorioRawWireNetworks;
      constant?: number;
    }>;
    // Factorio 1.1 single-condition fallback
    first_signal?: FactorioRawSignal;
    comparator?: string;
    second_signal?: FactorioRawSignal;
    constant?: number;
    output_signal?: FactorioRawSignal;
    copy_count_from_input?: boolean;
  };
  operation?: string;
  select_max?: boolean;
  index_constant?: number;
  index_signal?: FactorioRawSignal;
  count_signal?: FactorioRawSignal;
  random_update_interval?: number;
  quality_filter?: string | { name?: string; comparator?: string };
  select_quality_from_signal?: FactorioRawSignal;
  select_quality_copy_count?: boolean;
  use_colors?: boolean;
  color_mode?: number;
  circuit_enabled?: boolean;
  circuit_enable_disable?: boolean;
  circuit_condition?: FactorioRawCondition;
  circuit_read_contents?: boolean;
  circuit_contents_read_mode?: number;
  circuit_read_hand_contents?: boolean;
  circuit_set_filters?: boolean;
  circuit_set_recipe?: boolean;
  circuit_read_ingredients?: boolean;
  circuit_read_working?: boolean;
  circuit_working_signal?: FactorioRawSignal;
  circuit_read_recipe_finished?: boolean;
  circuit_recipe_finished_signal?: FactorioRawSignal;
  circuit_include_in_crafting?: boolean;
  read_logistics?: boolean;
  read_robot_stats?: boolean;
  available_logistic_output_signal?: FactorioRawSignal;
  total_logistic_output_signal?: FactorioRawSignal;
  available_construction_output_signal?: FactorioRawSignal;
  total_construction_output_signal?: FactorioRawSignal;
  read_temperature?: boolean;
  temperature_signal?: FactorioRawSignal;
  read_fuel?: boolean;
  circuit_read_resources?: boolean;
  circuit_resource_read_mode?: number;
  circuit_parameters?: {
    signal_value_is_pitch?: boolean;
    instrument_id?: number;
    note_id?: number;
  };
  parameters?: Array<{
    condition?: FactorioRawCondition;
    icon?: FactorioRawSignal;
    text?: string;
  }>;
}

interface FactorioRawEntity {
  entity_number?: number;
  name?: string;
  position?: { x?: number; y?: number };
  direction?: number;
  mirror?: boolean;
  quality?: string;
  recipe?: string;
  recipe_quality?: string;
  type?: 'input' | 'output';
  input_priority?: string;
  output_priority?: string;
  filter?: unknown;
  filters?: unknown[];
  filter_mode?: string;
  override_stack_size?: number;
  spoil_priority?: string;
  bar?: number;
  items?: FactorioRawModuleInsertPlan[] | Record<string, number>;
  control_behavior?: FactorioRawControlBehavior;
  request_filters?:
    | {
        sections?: Array<{
          index?: number;
          group?: string;
          active?: boolean;
          filters?: Array<{
            index?: number;
            name?: string;
            quality?: string;
            count?: number;
            min?: number;
          }>;
        }>;
        request_from_buffers?: boolean;
        trash_not_requested?: boolean;
      }
    | Array<{ index?: number; name?: string; quality?: string; count?: number }>;
  request_from_buffers?: boolean;
  trash_not_requested?: boolean;
  switch_state?: boolean;
  parameters?: {
    playback_volume?: number;
    playback_globally?: boolean;
    allow_polyphony?: boolean;
  };
  alert_parameters?: {
    show_alert?: boolean;
    show_on_map?: boolean;
    alert_message?: string;
  };
  icon?: FactorioRawSignal;
  text?: string;
  always_show?: boolean;
  station?: string;
  manual_trains_limit?: number;
  priority?: number;
  color?: FactorioRgbaColor;
  // Factorio 1.1 wire connections fallback
  connections?: Record<
    string,
    {
      red?: Array<{ entity_id?: number; circuit_id?: number }>;
      green?: Array<{ entity_id?: number; circuit_id?: number }>;
    }
  >;
  // Factorio 1.1 electric pole copper wire connections
  neighbours?: number[];
}

interface FactorioRawScheduleWaitCondition {
  type?: string;
  compare_type?: 'and' | 'or';
  ticks?: number;
  condition?: FactorioRawCondition;
}

interface FactorioRawScheduleRecord {
  station?: string;
  wait_conditions?: FactorioRawScheduleWaitCondition[];
  temporary?: boolean;
}

interface FactorioRawScheduleInterrupt {
  name?: string;
  conditions?: FactorioRawScheduleWaitCondition[];
  targets?: FactorioRawScheduleRecord[];
  inside_interrupt?: boolean;
}

interface FactorioRawSchedule {
  locomotives?: number[];
  schedule?:
    | FactorioRawScheduleRecord[]
    | {
        records?: FactorioRawScheduleRecord[];
        group?: string;
        interrupts?: FactorioRawScheduleInterrupt[];
      };
}

interface FactorioRawTile {
  position?: { x?: number; y?: number };
  name?: string;
}

interface FactorioRawParameter {
  type?: 'id' | 'number';
  name?: string;
  id?: string;
  number?: string | number;
  'quality-condition'?: string;
  'ingredient-of'?: string;
}

interface FactorioRawBlueprint {
  item?: string;
  label?: string;
  version?: number;
  entities?: FactorioRawEntity[];
  wires?: Array<[number, number, number, number]>;
  tiles?: FactorioRawTile[];
  schedules?: FactorioRawSchedule[];
  'snap-to-grid'?: { x?: number; y?: number };
  'absolute-snapping'?: boolean;
  'position-relative-to-grid'?: { x?: number; y?: number };
  parameters?: FactorioRawParameter[];
  icons?: Array<{ index: number; signal: { type?: string; name: string } }>;
}

interface FactorioRawBlueprintBook {
  item?: string;
  label?: string;
  version?: number;
  active_index?: number;
  blueprints?: Array<{
    index?: number;
    blueprint?: FactorioRawBlueprint;
    blueprint_book?: FactorioRawBlueprintBook;
  }>;
}

interface FactorioRootPayload {
  blueprint?: FactorioRawBlueprint;
  blueprint_book?: FactorioRawBlueprintBook;
}

const FACTORIO_20_EXCLUSIVE_ENTITY_NAMES = new Set<string>([
  'elevated-straight-rail',
  'elevated-half-diagonal-rail',
  'elevated-curved-rail-a',
  'elevated-curved-rail-b',
  'half-diagonal-rail',
  'curved-rail-a',
  'curved-rail-b',
  'rail-ramp',
  'rail-support',
  'selector-combinator',
  'display-panel',
  'foundry',
  'electromagnetic-plant',
  'biochamber',
  'cryogenic-plant',
  'recycler',
  'big-mining-drill',
  'turbo-transport-belt',
  'turbo-underground-belt',
  'turbo-splitter',
  'heating-tower',
  'fusion-reactor',
  'fusion-generator',
  'agricultural-tower',
  'biolab',
  'thruster',
  'asteroid-collector',
  'crusher',
  'space-platform-hub',
  'cargo-landing-pad',
  'cargo-bay',
  'lightning-rod',
  'lightning-collector',
  'tesla-turret',
  'railgun-turret',
  'rocket-turret',
  'captive-biter-spawner',
  'bulk-inserter',
]);

function isFactorio2Version(version: unknown, entities: FactorioRawEntity[], bp?: FactorioRawBlueprint): boolean {
  // Factorio uint64 version encodes `(major << 48) | (minor << 32) | (patch << 16) | dev`
  // major >= 2 -> >= 2 * 2^48 (562949953421312); major === 1 -> [2^48, 2 * 2^48)
  if (typeof version === 'number' && Number.isFinite(version) && version > 0) {
    if (version >= 562949953421312) {
      return true;
    }
    if (version >= 281474976710656) {
      return false;
    }
  }
  if (bp) {
    if (Array.isArray(bp.wires) || Array.isArray(bp.parameters)) {
      return true;
    }
    if (Array.isArray(bp.schedules)) {
      for (let i = 0; i < bp.schedules.length; i++) {
        const sc = bp.schedules[i] as unknown as Record<string, unknown> | undefined;
        const inner = sc?.schedule as Record<string, unknown> | undefined;
        if (inner && (Array.isArray(inner.interrupts) || typeof inner.group === 'string')) {
          return true;
        }
      }
    }
  }
  for (let i = 0; i < entities.length; i++) {
    const ent = entities[i];
    const dir = ent.direction;
    if (typeof dir === 'number' && dir >= 8) {
      return true;
    }
    const rawEnt = ent as unknown as Record<string, unknown>;
    if (
      ent.quality ||
      ent.recipe_quality ||
      Array.isArray(ent.items) ||
      ent.spoil_priority ||
      rawEnt.use_filters !== undefined ||
      ent.mirror !== undefined ||
      (typeof ent.name === 'string' && FACTORIO_20_EXCLUSIVE_ENTITY_NAMES.has(ent.name))
    ) {
      return true;
    }
    if (ent.filter && typeof ent.filter === 'object') {
      return true;
    }
    if (Array.isArray(ent.filters)) {
      for (let fi = 0; fi < ent.filters.length; fi++) {
        const f = ent.filters[fi];
        if (f && typeof f === 'object' && ('quality' in f || 'comparator' in f)) {
          return true;
        }
      }
    }
    const cb = ent.control_behavior as Record<string, unknown> | undefined;
    if (
      cb &&
      (cb.decider_conditions !== undefined ||
        cb.selector_combinator_parameters !== undefined ||
        cb.sections !== undefined ||
        cb.circuit_set_recipe !== undefined ||
        cb.circuit_read_ingredients !== undefined ||
        cb.read_working !== undefined ||
        cb.circuit_read_recipe_finished !== undefined ||
        cb.read_belt_mode !== undefined)
    ) {
      return true;
    }
    const rf = ent.request_filters as Record<string, unknown> | undefined;
    if (rf && Array.isArray(rf.sections)) {
      return true;
    }
  }
  return false;
}

function decodeFactorioDirection(rawDir: unknown, isV2: boolean): CapytorioDirection {
  if (typeof rawDir !== 'number' || !Number.isFinite(rawDir)) return 0;
  if (isV2) {
    // 16-way compass: 0=N, 4=E, 8=S, 12=W
    const norm = ((Math.round(rawDir) % 16) + 16) % 16;
    return (Math.round(norm / 4) % 4) as CapytorioDirection;
  }
  // Factorio 1.1 8-way compass: 0=N, 2=E, 4=S, 6=W
  const norm = ((Math.round(rawDir) % 8) + 8) % 8;
  return (Math.round(norm / 2) % 4) as CapytorioDirection;
}

function decodeFactorioDir16(rawDir: unknown, isV2: boolean): number {
  if (typeof rawDir !== 'number' || !Number.isFinite(rawDir)) return 0;
  if (isV2) {
    return ((Math.round(rawDir) % 16) + 16) % 16;
  }
  const dir8 = ((Math.round(rawDir) % 8) + 8) % 8;
  return (dir8 * 2) % 16;
}

export function encodeFactorioDirectionV2(dir: CapytorioDirection): number {
  return (((dir % 4) + 4) % 4) * 4;
}

function decodeCondition(
  raw: FactorioRawCondition | undefined,
  isV2: boolean = true
): CircuitConditionConfig | undefined {
  if (!raw) return undefined;
  const left = mapFactorioSignalToCapytorio(raw.first_signal, isV2);
  if (!left) return undefined;
  const rightSignal = mapFactorioSignalToCapytorio(raw.second_signal, isV2);
  const out: CircuitConditionConfig = {
    leftSignal: left,
    comparator: normalizeFactorioComparator(raw.comparator),
  };
  if (rightSignal) {
    out.rightSignal = rightSignal;
  } else if (typeof raw.constant === 'number' && Number.isFinite(raw.constant)) {
    out.rightConstant = Math.trunc(raw.constant);
  }
  if (raw.compare_type === 'or') {
    out.logicOp = 'OR';
  } else if (raw.compare_type === 'and') {
    out.logicOp = 'AND';
  }
  if (raw.first_signal_networks) {
    out.leftNetworks = {
      red: raw.first_signal_networks.red !== false,
      green: raw.first_signal_networks.green !== false,
    };
  }
  if (raw.second_signal_networks) {
    out.rightNetworks = {
      red: raw.second_signal_networks.red !== false,
      green: raw.second_signal_networks.green !== false,
    };
  }
  return out;
}

function encodeCondition(cond: CircuitConditionConfig, includeCompareType: boolean = false): FactorioRawCondition {
  const out: FactorioRawCondition = {
    first_signal: mapCapytorioSignalToFactorio(cond.leftSignal),
    comparator: cond.comparator,
  };
  if (cond.rightSignal) {
    out.second_signal = mapCapytorioSignalToFactorio(cond.rightSignal);
  } else if (typeof cond.rightConstant === 'number' && Number.isFinite(cond.rightConstant)) {
    out.constant = Math.trunc(cond.rightConstant);
  }
  if (includeCompareType && cond.logicOp) {
    out.compare_type = cond.logicOp === 'OR' ? 'or' : 'and';
  }
  if (cond.leftNetworks && (!cond.leftNetworks.red || !cond.leftNetworks.green)) {
    out.first_signal_networks = { red: cond.leftNetworks.red, green: cond.leftNetworks.green };
  }
  if (cond.rightNetworks && (!cond.rightNetworks.red || !cond.rightNetworks.green)) {
    out.second_signal_networks = { red: cond.rightNetworks.red, green: cond.rightNetworks.green };
  }
  return out;
}

function decodeWaitCondition(
  raw: FactorioRawScheduleWaitCondition,
  isV2: boolean = true
): CapytorioTrainWaitCondition | null {
  if (!raw || typeof raw.type !== 'string') return null;
  const compareType: 'AND' | 'OR' | undefined =
    raw.compare_type === 'or' ? 'OR' : raw.compare_type === 'and' ? 'AND' : undefined;
  switch (raw.type) {
    case 'full':
    case 'full_cargo':
      return { type: 'full_cargo', ...(compareType ? { compareType } : {}) };
    case 'empty':
    case 'empty_cargo':
      return { type: 'empty_cargo', ...(compareType ? { compareType } : {}) };
    case 'time':
    case 'time_passed':
      return {
        type: 'time_passed',
        seconds: Math.max(0, Math.round(((raw.ticks ?? 300) / 60) * 100) / 100),
        ...(compareType ? { compareType } : {}),
      };
    case 'inactivity':
      return {
        type: 'inactivity',
        seconds: Math.max(0, Math.round(((raw.ticks ?? 300) / 60) * 100) / 100),
        ...(compareType ? { compareType } : {}),
      };
    case 'item_count': {
      const cond = decodeCondition(raw.condition, isV2);
      return {
        type: 'item_count',
        itemId: (cond?.leftSignal as CapytorioItemId) ?? 'iron_ore',
        comparator: cond?.comparator ?? '>=',
        count: cond?.rightConstant ?? 0,
        ...(compareType ? { compareType } : {}),
      };
    }
    case 'fluid_count': {
      const cond = decodeCondition(raw.condition, isV2);
      return {
        type: 'fluid_count',
        fluidId: (cond?.leftSignal as CapytorioFluidId) ?? 'water',
        comparator: cond?.comparator ?? '>=',
        count: cond?.rightConstant ?? 0,
        ...(compareType ? { compareType } : {}),
      };
    }
    case 'circuit':
    case 'circuit_condition': {
      const cond = decodeCondition(raw.condition, isV2);
      return {
        type: 'circuit_condition',
        signalId: cond?.leftSignal ?? 'signal_A',
        comparator: cond?.comparator ?? '>',
        count: cond?.rightConstant ?? 0,
        ...(compareType ? { compareType } : {}),
      };
    }
    default:
      return null;
  }
}

function encodeWaitCondition(wc: CapytorioTrainWaitCondition): FactorioRawScheduleWaitCondition {
  const compare_type: 'and' | 'or' = wc.compareType === 'OR' ? 'or' : 'and';
  switch (wc.type) {
    case 'full_cargo':
      return { type: 'full', compare_type };
    case 'empty_cargo':
      return { type: 'empty', compare_type };
    case 'time_passed':
      return { type: 'time', compare_type, ticks: Math.max(0, Math.round((wc.seconds ?? 5) * 60)) };
    case 'inactivity':
      return { type: 'inactivity', compare_type, ticks: Math.max(0, Math.round((wc.seconds ?? 5) * 60)) };
    case 'item_count':
      return {
        type: 'item_count',
        compare_type,
        condition: {
          first_signal: mapCapytorioSignalToFactorio(wc.itemId ?? 'iron_ore'),
          comparator: wc.comparator ?? '>=',
          constant: Math.trunc(wc.count ?? 0),
        },
      };
    case 'fluid_count':
      return {
        type: 'fluid_count',
        compare_type,
        condition: {
          first_signal: mapCapytorioSignalToFactorio(wc.fluidId ?? 'water'),
          comparator: wc.comparator ?? '>=',
          constant: Math.trunc(wc.count ?? 0),
        },
      };
    case 'circuit_condition':
      return {
        type: 'circuit',
        compare_type,
        condition: {
          first_signal: mapCapytorioSignalToFactorio(wc.signalId ?? 'signal_A'),
          comparator: wc.comparator ?? '>',
          constant: Math.trunc(wc.count ?? 0),
        },
      };
  }
}

function decodeInterrupt(
  raw: FactorioRawScheduleInterrupt,
  idx: number,
  isV2: boolean = true
): CapytorioTrainInterrupt | null {
  if (!raw || typeof raw !== 'object') return null;
  const firstCond = Array.isArray(raw.conditions) ? raw.conditions[0] : undefined;
  let triggerType: CapytorioTrainInterrupt['triggerType'] = 'circuit_condition';
  let threshold: number | undefined;
  let signalId: string | undefined;
  let comparator: CircuitComparator | undefined;
  if (firstCond?.type === 'fuel_item_count_all' || firstCond?.type === 'fuel_low') {
    triggerType = 'fuel_low';
    threshold = firstCond.condition?.constant ?? 10;
  } else if (firstCond?.type === 'destination_full_or_no_path') {
    triggerType = 'destination_full_or_no_path';
  } else if (firstCond?.type === 'item_count' && firstCond.condition?.first_signal?.name === 'signal-item-parameter') {
    triggerType = 'any_item_wildcard';
  } else if (firstCond?.type === 'fluid_count' && firstCond.condition?.first_signal?.name === 'signal-fluid-parameter') {
    triggerType = 'any_fluid_wildcard';
  } else if (firstCond?.condition) {
    const parsed = decodeCondition(firstCond.condition, isV2);
    signalId = parsed?.leftSignal;
    comparator = parsed?.comparator;
    threshold = parsed?.rightConstant;
  }
  const target = Array.isArray(raw.targets) ? raw.targets[0] : undefined;
  const waitConditions: CapytorioTrainWaitCondition[] = [];
  if (target && Array.isArray(target.wait_conditions)) {
    for (let i = 0; i < target.wait_conditions.length; i++) {
      const wc = decodeWaitCondition(target.wait_conditions[i], isV2);
      if (wc) waitConditions.push(wc);
    }
  }
  return {
    id: `bp_int_${idx + 1}`,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : `Interrupt ${idx + 1}`,
    triggerType,
    ...(threshold !== undefined ? { threshold } : {}),
    ...(signalId ? { signalId } : {}),
    ...(comparator ? { comparator } : {}),
    targetStationPattern: target?.station ?? '',
    waitConditions,
    enabled: true,
  };
}

function encodeInterrupt(ir: CapytorioTrainInterrupt): FactorioRawScheduleInterrupt {
  const conditions: FactorioRawScheduleWaitCondition[] = [];
  if (ir.triggerType === 'fuel_low') {
    conditions.push({
      type: 'fuel_item_count_all',
      compare_type: 'and',
      condition: { comparator: '<', constant: Math.trunc(ir.threshold ?? 10) },
    });
  } else if (ir.triggerType === 'destination_full_or_no_path') {
    conditions.push({ type: 'destination_full_or_no_path', compare_type: 'and' });
  } else if (ir.triggerType === 'any_item_wildcard') {
    conditions.push({
      type: 'item_count',
      compare_type: 'and',
      condition: {
        first_signal: { type: 'virtual', name: 'signal-item-parameter' },
        comparator: '>',
        constant: 0,
      },
    });
  } else if (ir.triggerType === 'any_fluid_wildcard') {
    conditions.push({
      type: 'fluid_count',
      compare_type: 'and',
      condition: {
        first_signal: { type: 'virtual', name: 'signal-fluid-parameter' },
        comparator: '>',
        constant: 0,
      },
    });
  } else {
    conditions.push({
      type: 'circuit',
      compare_type: 'and',
      condition: {
        first_signal: mapCapytorioSignalToFactorio(ir.signalId ?? 'signal_A'),
        comparator: ir.comparator ?? '>',
        constant: Math.trunc(ir.threshold ?? 0),
      },
    });
  }
  return {
    name: ir.name,
    conditions,
    targets: [
      {
        station: ir.targetStationPattern,
        wait_conditions: ir.waitConditions.map(encodeWaitCondition),
      },
    ],
  };
}

function decodeModuleInsertPlans(
  rawItems: FactorioRawEntity['items']
): { modules: CapytorioItemId[]; moduleQualities: Array<CapytorioQualityId | undefined> } | null {
  if (!rawItems) return null;
  const modules: CapytorioItemId[] = [];
  const moduleQualities: Array<CapytorioQualityId | undefined> = [];
  if (Array.isArray(rawItems)) {
    for (let i = 0; i < rawItems.length; i++) {
      const plan = rawItems[i];
      const modId = mapFactorioItemOrRecipeToCapytorio(plan?.id?.name) as CapytorioItemId | undefined;
      if (!modId) continue;
      const qual = extractFactorioQuality(plan?.id?.quality);
      const slots = plan?.items?.in_inventory;
      let totalCount = 0;
      if (Array.isArray(slots) && slots.length > 0) {
        for (let s = 0; s < slots.length; s++) {
          const cnt = typeof slots[s]?.count === 'number' && Number.isFinite(slots[s].count)
            ? Math.max(1, Math.round(slots[s].count!))
            : 1;
          totalCount += cnt;
        }
      } else {
        totalCount = 1;
      }
      const capped = Math.min(16, totalCount);
      for (let c = 0; c < capped; c++) {
        modules.push(modId);
        moduleQualities.push(qual);
      }
    }
  } else if (typeof rawItems === 'object') {
    // Factorio 1.1 dictionary format: { "speed-module-2": 2 }
    for (const [k, v] of Object.entries(rawItems)) {
      const modId = mapFactorioItemOrRecipeToCapytorio(k) as CapytorioItemId | undefined;
      if (!modId || typeof v !== 'number' || !Number.isFinite(v) || v <= 0) continue;
      const capped = Math.min(16, Math.round(v));
      for (let c = 0; c < capped; c++) {
        modules.push(modId);
        moduleQualities.push(undefined);
      }
    }
  }
  return modules.length > 0 ? { modules, moduleQualities } : null;
}

function encodeModuleInsertPlans(
  modules: ReadonlyArray<CapytorioItemId>,
  moduleQualities?: ReadonlyArray<CapytorioQualityId | undefined>
): FactorioRawModuleInsertPlan[] {
  // Group by (moduleId, quality) preserving stack indices for Factorio 2.0 `items` schema
  const grouped = new Map<
    string,
    { name: string; quality?: CapytorioQualityId; stacks: Array<{ inventory: number; stack: number; count: number }> }
  >();
  for (let i = 0; i < modules.length; i++) {
    const rawModId = modules[i];
    const atIdx = rawModId.indexOf('@');
    const baseModId = (atIdx > 0 ? rawModId.slice(0, atIdx) : rawModId) as CapytorioItemId;
    const embeddedQ = (atIdx > 0 ? rawModId.slice(atIdx + 1) : undefined) as CapytorioQualityId | undefined;
    const q = moduleQualities?.[i] ?? embeddedQ;
    const normQ = q && q !== 'normal' ? q : undefined;
    const key = `${baseModId}|${normQ ?? 'normal'}`;
    let entry = grouped.get(key);
    if (!entry) {
      entry = {
        name: mapCapytorioItemOrRecipeToFactorio(baseModId),
        quality: normQ,
        stacks: [],
      };
      grouped.set(key, entry);
    }
    entry.stacks.push({ inventory: 4, stack: i, count: 1 });
  }
  const out: FactorioRawModuleInsertPlan[] = [];
  for (const g of grouped.values()) {
    out.push({
      id: g.quality ? { name: g.name, quality: g.quality } : { name: g.name },
      items: { in_inventory: g.stacks },
    });
  }
  return out;
}

function normalizeConnectorId(raw: unknown): FactorioWireConnectorId | null {
  if (raw === 1 || raw === 2 || raw === 3 || raw === 4 || raw === 5 || raw === 6) {
    return raw;
  }
  return null;
}

function mapRailEntryToFactorioName(r: CapytorioBlueprintRailEntry): string {
  if (r.factorioName) return r.factorioName;
  if (r.kind === 'rail_ramp') return 'rail-ramp';
  if (r.kind === 'rail_support') return 'rail-support';
  const prefix = r.elevated ? 'elevated-' : '';
  switch (r.railKind) {
    case 'half_diagonal':
      return `${prefix}half-diagonal-rail`;
    case 'curved_a':
      return `${prefix}curved-rail-a`;
    case 'curved_b':
    case 'curve':
      return `${prefix}curved-rail-b`;
    default:
      return `${prefix}straight-rail`;
  }
}

interface DecodeBlueprintDiagnostics {
  migratedLegacyCount: number;
  unmappedRecipeMap: Map<string, number>;
}

function decodeSingleBlueprintObject(
  bp: FactorioRawBlueprint,
  fallbackLabel: string,
  skippedMap: Map<string, number>,
  bookPath?: string[],
  diagnostics?: DecodeBlueprintDiagnostics
): DecodedFactorioBlueprint | null {
  const rawEntities = Array.isArray(bp.entities) ? bp.entities : [];
  const rawTiles = Array.isArray(bp.tiles) ? bp.tiles : [];
  if (rawEntities.length === 0 && rawTiles.length === 0) return null;

  const isV2 = isFactorio2Version(bp.version, rawEntities, bp);
  const decodedRaw: Array<{
    entityNumber: number;
    gx: number;
    gz: number;
    width: number;
    height: number;
    entry: Omit<CapytorioBlueprintEntry, 'dx' | 'dz'>;
  }> = [];
  const decodedRailsRaw: Array<{
    gx: number;
    gz: number;
    width: number;
    height: number;
    rail: Omit<CapytorioBlueprintRailEntry, 'dx' | 'dz'>;
  }> = [];

  for (let i = 0; i < rawEntities.length; i++) {
    const ent = rawEntities[i];
    if (!ent || typeof ent.name !== 'string') continue;
    const rawNameLower = ent.name.trim().toLowerCase();
    const entityNumber =
      typeof ent.entity_number === 'number' && Number.isFinite(ent.entity_number)
        ? Math.round(ent.entity_number)
        : i + 1;

    const railInfo = FACTORIO_RAIL_PROTOTYPE_INFO[rawNameLower];
    if (railInfo) {
      const dir16 = decodeFactorioDir16(ent.direction, isV2);
      const posX = typeof ent.position?.x === 'number' && Number.isFinite(ent.position.x) ? ent.position.x : 0;
      const posY = typeof ent.position?.y === 'number' && Number.isFinite(ent.position.y) ? ent.position.y : 0;
      const isEastWestRamp = railInfo.kind === 'rail_ramp' && (dir16 === 4 || dir16 === 12);
      const w = isEastWestRamp ? railInfo.height : railInfo.width;
      const h = isEastWestRamp ? railInfo.width : railInfo.height;
      const gx = Math.round(posX - w * 0.5);
      const gz = Math.round(posY - h * 0.5);
      const entQuality = extractFactorioQuality(ent.quality);
      const isCurve = railInfo.railKind === 'curved_a' || railInfo.railKind === 'curved_b';
      const railKind =
        railInfo.railKind === 'straight' && dir16 % 4 === 2 ? 'diagonal' : railInfo.railKind;
      decodedRailsRaw.push({
        gx,
        gz,
        width: w,
        height: h,
        rail: {
          kind: railInfo.kind,
          dir16,
          ...(railInfo.elevated ? { elevated: true } : {}),
          ...(railKind ? { railKind } : {}),
          ...(isCurve ? { curveEndDir16: (dir16 + 1) % 16 } : {}),
          factorioName: rawNameLower === 'rail' ? 'straight-rail' : rawNameLower,
          ...(entQuality && entQuality !== 'normal' ? { quality: entQuality } : {}),
        },
      });
      if (!railInfo.alsoKeepInEntries) {
        continue;
      }
    }

    const mapped = mapFactorioEntityToCapytorioTool(ent.name, isV2);
    if (!mapped) {
      const skippedName = ent.name.trim() || 'unknown-entity';
      skippedMap.set(skippedName, (skippedMap.get(skippedName) ?? 0) + 1);
      continue;
    }
    if (mapped.migratedLegacy && diagnostics) {
      diagnostics.migratedLegacyCount++;
    }

    const variantItemId = mapped.toolId;
    const is8WayTurret = variantItemId === 'flamethrower_turret';
    const turretDir8: (0 | 1 | 2 | 3 | 4 | 5 | 6 | 7) | undefined = is8WayTurret
      ? ((Math.round(decodeFactorioDir16(ent.direction, isV2) / 2) & 7) as 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7)
      : undefined;
    const rawDir: CapytorioDirection = is8WayTurret
      ? (Math.floor(turretDir8! / 2) as CapytorioDirection)
      : decodeFactorioDirection(ent.direction, isV2);
    // Codec-boundary orientation parity with Factorio:
    // - Inserters: Factorio `direction` points toward pickup; Capytorio `dir` points toward drop (+2 mod 4).
    // - Underground pipes: Factorio `direction` points along the surface opening; Capytorio `dir` points underground (+2 mod 4).
    // - Chemical plants: Factorio `dir=0` has inputs North / outputs South; Capytorio has inputs South / outputs North (+2 mod 4 & inverted X mirror).
    const invertDir180 =
      mapped.baseType === 'inserter' ||
      variantItemId === 'pipe_to_ground' ||
      variantItemId === 'chemical_plant';
    const dir: CapytorioDirection = invertDir180
      ? (((rawDir + 2) % 4) as CapytorioDirection)
      : rawDir;
    const fp =
      is8WayTurret && (turretDir8! & 1) === 1
        ? { width: 3, height: 3 }
        : getCapytorioFootprint(mapped.baseType, variantItemId, dir);

    const posX = typeof ent.position?.x === 'number' && Number.isFinite(ent.position.x) ? ent.position.x : 0;
    const posY = typeof ent.position?.y === 'number' && Number.isFinite(ent.position.y) ? ent.position.y : 0;
    const gx = Math.round(posX - fp.width * 0.5);
    const gz = Math.round(posY - fp.height * 0.5);

    const entQuality = extractFactorioQuality(ent.quality);
    const flipped =
      variantItemId === 'chemical_plant'
        ? ent.mirror === true
          ? undefined
          : true
        : ent.mirror === true && canCapytorioToolFlip(mapped.toolId)
          ? true
          : undefined;
    const entryCore: Omit<CapytorioBlueprintEntry, 'dx' | 'dz'> = {
      toolId: mapped.toolId,
      baseType: mapped.baseType,
      dir,
      ...(turretDir8 !== undefined ? { turretDir8 } : {}),
      flipped,
      ...(entQuality && entQuality !== 'normal' ? { quality: entQuality } : {}),
    };

    if (mapped.baseType === 'tunnel' && (ent.type === 'input' || ent.type === 'output')) {
      entryCore.tunnelType = ent.type;
    }

    if (mapped.baseType === 'assembler' && typeof ent.recipe === 'string') {
      const mappedRecipe = mapFactorioItemOrRecipeToCapytorio(ent.recipe, isV2) as CapytorioRecipeId | undefined;
      if (mappedRecipe && (RECIPE_BY_ID.has(mappedRecipe) || mappedRecipe.startsWith('parameter_'))) {
        entryCore.recipeId = mappedRecipe;
      } else if (mappedRecipe && mappedRecipe.endsWith('_barrel')) {
        const fillCandidate = `fill_${mappedRecipe}` as CapytorioRecipeId;
        if (RECIPE_BY_ID.has(fillCandidate)) {
          entryCore.recipeId = fillCandidate;
        }
      }
      if (!entryCore.recipeId && diagnostics) {
        const rawRec = ent.recipe.trim();
        if (rawRec) {
          diagnostics.unmappedRecipeMap.set(rawRec, (diagnostics.unmappedRecipeMap.get(rawRec) ?? 0) + 1);
        }
      }
      const recQuality = extractFactorioQuality(ent.recipe_quality);
      if (recQuality && recQuality !== 'normal') {
        entryCore.recipeQuality = recQuality;
      }
    }

    if (mapped.baseType === 'splitter') {
      if (ent.input_priority === 'left' || ent.input_priority === 'right') {
        entryCore.splitterInputPriority = ent.input_priority;
      }
      if (ent.output_priority === 'left' || ent.output_priority === 'right') {
        entryCore.splitterOutputPriority = ent.output_priority;
      }
      const filterId = mapFactorioItemOrRecipeToCapytorio(ent.filter, isV2);
      if (filterId) {
        entryCore.splitterFilterItem = filterId as CapytorioItemId;
        const fq = extractFactorioQuality(ent.filter);
        if (fq && fq !== 'normal') entryCore.filterQuality = fq;
      }
    }

    if (mapped.baseType === 'inserter') {
      if (ent.filter_mode === 'blacklist' || ent.filter_mode === 'whitelist') {
        entryCore.inserterFilterMode = ent.filter_mode;
      }
      if (Array.isArray(ent.filters) && ent.filters.length > 0) {
        const filters: CapytorioItemId[] = [];
        const filterQualities: Array<CapytorioQualityId | undefined> = [];
        let hasAnyQuality = false;
        for (let fi = 0; fi < ent.filters.length; fi++) {
          const rawF = ent.filters[fi];
          const id = mapFactorioItemOrRecipeToCapytorio(rawF, isV2);
          if (id && !filters.includes(id as CapytorioItemId)) {
            filters.push(id as CapytorioItemId);
            const fq = extractFactorioQuality(rawF);
            if (fq && fq !== 'normal') {
              filterQualities.push(fq);
              hasAnyQuality = true;
            } else {
              filterQualities.push(undefined);
            }
          }
        }
        if (filters.length > 0) {
          entryCore.inserterFilters = filters;
          if (hasAnyQuality) entryCore.inserterFilterQualities = filterQualities;
          if (!entryCore.inserterFilterMode) {
            entryCore.inserterFilterMode = 'whitelist';
          }
        }
      }
      if (typeof ent.override_stack_size === 'number' && Number.isFinite(ent.override_stack_size)) {
        const clampedStack = Math.max(1, Math.min(16, Math.round(ent.override_stack_size)));
        entryCore.inserterStackLimit = clampedStack;
      }
      if (ent.spoil_priority === 'spoiled-first') {
        entryCore.inserterSpoilPriority = 'spoiled_first';
      } else if (ent.spoil_priority === 'fresh-first') {
        entryCore.inserterSpoilPriority = 'freshest_first';
      }
    }

    if (mapped.toolId === 'pump' && ent.filter !== undefined) {
      const pumpFluid = mapFactorioItemOrRecipeToCapytorio(ent.filter);
      if (pumpFluid && isCapytorioFluidId(pumpFluid)) {
        entryCore.pumpFilterFluidId = pumpFluid;
      }
    }

    if (mapped.baseType === 'chest' && typeof ent.bar === 'number' && Number.isFinite(ent.bar)) {
      const maxSlots = getCapytorioChestSlotCount(entryCore.toolId);
      const clampedBar = Math.max(1, Math.min(maxSlots, Math.round(ent.bar)));
      entryCore.chestSlotLimit = clampedBar;
    }

    // Factorio 2.0 `items` module-insert plans (or Factorio 1.1 dictionary)
    const parsedModules = decodeModuleInsertPlans(ent.items);
    if (parsedModules) {
      entryCore.modules = parsedModules.modules;
      if (parsedModules.moduleQualities.some((q) => q && q !== 'normal')) {
        entryCore.moduleQualities = parsedModules.moduleQualities;
      }
    }

    // Train stop & locomotive metadata
    if (typeof ent.station === 'string' && ent.station.trim().length > 0) {
      entryCore.stationName = ent.station.trim().slice(0, 80);
    }
    if (typeof ent.manual_trains_limit === 'number' && Number.isFinite(ent.manual_trains_limit)) {
      entryCore.stationLimit = Math.max(0, Math.round(ent.manual_trains_limit));
    }
    if (typeof ent.priority === 'number' && Number.isFinite(ent.priority)) {
      entryCore.stationPriority = Math.max(0, Math.min(255, Math.round(ent.priority)));
    }
    if (
      ent.color &&
      typeof ent.color.r === 'number' &&
      typeof ent.color.g === 'number' &&
      typeof ent.color.b === 'number'
    ) {
      entryCore.stationColor = {
        r: ent.color.r,
        g: ent.color.g,
        b: ent.color.b,
        ...(typeof ent.color.a === 'number' ? { a: ent.color.a } : {}),
      };
    }

    // Power switch manual state
    if (mapped.toolId === 'power_switch' && typeof ent.switch_state === 'boolean') {
      entryCore.powerSwitchClosed = ent.switch_state;
    }

    // Logistic chest requests (`request_filters` 2.0 sections or 1.1 array)
    if (
      mapped.toolId === 'requester_chest' ||
      mapped.toolId === 'buffer_chest' ||
      mapped.toolId === 'storage_chest'
    ) {
      const requests: LogisticRequestSlot[] = [];
      const sectionsMeta: CapytorioBlueprintLogisticSectionMeta[] = [];
      let requestFromBuffers = ent.request_from_buffers === true;
      let trashUnrequested = ent.trash_not_requested === true;

      if (ent.request_filters && !Array.isArray(ent.request_filters) && typeof ent.request_filters === 'object') {
        if (typeof ent.request_filters.request_from_buffers === 'boolean') {
          requestFromBuffers = ent.request_filters.request_from_buffers;
        }
        if (typeof ent.request_filters.trash_not_requested === 'boolean') {
          trashUnrequested = ent.request_filters.trash_not_requested;
        }
        const sections = ent.request_filters.sections;
        if (Array.isArray(sections)) {
          for (let si = 0; si < sections.length; si++) {
            const sec = sections[si];
            if (!sec) continue;
            sectionsMeta.push({
              index: typeof sec.index === 'number' ? sec.index : si + 1,
              ...(typeof sec.group === 'string' && sec.group ? { group: sec.group } : {}),
              ...(typeof sec.active === 'boolean' ? { active: sec.active } : {}),
            });
            if (Array.isArray(sec.filters)) {
              for (let fi = 0; fi < sec.filters.length; fi++) {
                const f = sec.filters[fi];
                const itemId = mapFactorioItemOrRecipeToCapytorio(f?.name) as CapytorioItemId | undefined;
                if (!itemId) continue;
                const count = Math.max(
                  1,
                  Math.round(
                    typeof f.count === 'number'
                      ? f.count
                      : typeof f.min === 'number'
                        ? f.min
                        : 1
                  )
                );
                const qual = extractFactorioQuality(f.quality);
                requests.push({
                  item: itemId,
                  count,
                  ...(qual && qual !== 'normal' ? { quality: qual } : {}),
                });
              }
            }
          }
        }
      } else if (Array.isArray(ent.request_filters)) {
        for (let fi = 0; fi < ent.request_filters.length; fi++) {
          const f = ent.request_filters[fi];
          const itemId = mapFactorioItemOrRecipeToCapytorio(f?.name, isV2) as CapytorioItemId | undefined;
          if (!itemId) continue;
          const count = Math.max(1, Math.round(typeof f.count === 'number' ? f.count : 1));
          const qual = extractFactorioQuality(f.quality);
          requests.push({
            item: itemId,
            count,
            ...(qual && qual !== 'normal' ? { quality: qual } : {}),
          });
        }
      }

      const storageFilter =
        mapped.toolId === 'storage_chest'
          ? (mapFactorioItemOrRecipeToCapytorio(ent.filter, isV2) as CapytorioItemId | undefined)
          : undefined;

      if (requests.length > 0 || requestFromBuffers || trashUnrequested || storageFilter) {
        const logCfg: LogisticChestConfig = {};
        if (requests.length > 0) logCfg.requests = requests;
        if (requestFromBuffers) logCfg.requestFromBuffers = true;
        if (trashUnrequested) logCfg.trashUnrequested = true;
        if (storageFilter) logCfg.storageFilter = storageFilter;
        entryCore.logisticConfig = logCfg;
      }
      if (sectionsMeta.length > 0) {
        entryCore.logisticSectionsMeta = sectionsMeta;
      }
    }

    // Factorio 2.0 `control_behavior` (combinators, lamp, speaker, display panel, generic circuit)
    const cb = ent.control_behavior;
    if (cb && typeof cb === 'object') {
      if (mapped.toolId === 'constant_combinator') {
        const signals: Array<{ signal: string; count: number }> = [];
        const sectionsMeta: CapytorioBlueprintLogisticSectionMeta[] = [];
        const sections = cb.sections?.sections;
        if (Array.isArray(sections)) {
          for (let si = 0; si < sections.length; si++) {
            const sec = sections[si];
            if (!sec) continue;
            sectionsMeta.push({
              index: typeof sec.index === 'number' ? sec.index : si + 1,
              ...(typeof sec.group === 'string' && sec.group ? { group: sec.group } : {}),
              ...(typeof sec.active === 'boolean' ? { active: sec.active } : {}),
            });
            if (Array.isArray(sec.filters)) {
              for (let fi = 0; fi < sec.filters.length; fi++) {
                const f = sec.filters[fi];
                const sigId = mapFactorioItemOrRecipeToCapytorio(f?.name, isV2);
                if (!sigId) continue;
                const count =
                  typeof f.count === 'number' && Number.isFinite(f.count)
                    ? Math.trunc(f.count)
                    : typeof f.min === 'number' && Number.isFinite(f.min)
                      ? Math.trunc(f.min)
                      : 0;
                signals.push({ signal: sigId, count });
              }
            }
          }
        } else if (Array.isArray(cb.filters)) {
          for (let fi = 0; fi < cb.filters.length; fi++) {
            const f = cb.filters[fi];
            const sigId = mapFactorioSignalToCapytorio(f?.signal ?? f?.name, isV2);
            if (!sigId) continue;
            const count = typeof f.count === 'number' && Number.isFinite(f.count) ? Math.trunc(f.count) : 0;
            signals.push({ signal: sigId, count });
          }
        }
        const constCfg: ConstantCombinatorConfig = {
          enabled: cb.is_on !== false,
          signals,
        };
        entryCore.constantConfig = constCfg;
        if (sectionsMeta.length > 0) {
          entryCore.logisticSectionsMeta = sectionsMeta;
        }
      } else if (mapped.toolId === 'arithmetic_combinator' && cb.arithmetic_conditions) {
        const ac = cb.arithmetic_conditions;
        const arithCfg: ArithmeticCombinatorConfig = {
          leftSignal: mapFactorioSignalToCapytorio(ac.first_signal, isV2) ?? null,
          ...(typeof ac.first_constant === 'number' ? { leftConstant: Math.trunc(ac.first_constant) } : {}),
          operation: normalizeFactorioArithmeticOp(ac.operation),
          rightSignal: mapFactorioSignalToCapytorio(ac.second_signal, isV2) ?? null,
          ...(typeof ac.second_constant === 'number' ? { rightConstant: Math.trunc(ac.second_constant) } : {}),
          outputSignal: mapFactorioSignalToCapytorio(ac.output_signal, isV2) ?? 'signal_A',
        };
        entryCore.arithmeticConfig = arithCfg;
      } else if (mapped.toolId === 'decider_combinator' && cb.decider_conditions) {
        const dc = cb.decider_conditions;
        const conditions: CircuitConditionConfig[] = [];
        const outputs: DeciderCombinatorConfig['outputs'] = [];
        if (Array.isArray(dc.conditions)) {
          for (let ci = 0; ci < dc.conditions.length; ci++) {
            const parsed = decodeCondition(dc.conditions[ci], isV2);
            if (parsed) conditions.push(parsed);
          }
        } else {
          const single = decodeCondition(dc, isV2);
          if (single) conditions.push(single);
        }
        if (Array.isArray(dc.outputs)) {
          for (let oi = 0; oi < dc.outputs.length; oi++) {
            const o = dc.outputs[oi];
            const sig = mapFactorioSignalToCapytorio(o?.signal, isV2);
            if (sig) {
              outputs.push({
                signal: sig,
                copyCountFromInput: o.copy_count_from_input !== false,
                ...(o.networks
                  ? { networks: { red: o.networks.red !== false, green: o.networks.green !== false } }
                  : {}),
                ...(typeof o.constant === 'number' && Number.isFinite(o.constant)
                  ? { constantValue: Math.trunc(o.constant) }
                  : {}),
              });
            }
          }
        } else if (dc.output_signal) {
          const sig = mapFactorioSignalToCapytorio(dc.output_signal, isV2);
          if (sig) {
            outputs.push({ signal: sig, copyCountFromInput: dc.copy_count_from_input !== false });
          }
        }
        if (conditions.length > 0 || outputs.length > 0) {
          const decCfg: DeciderCombinatorConfig = { conditions, outputs };
          entryCore.deciderConfig = decCfg;
        }
      } else if (mapped.toolId === 'selector_combinator') {
        const selCfg: SelectorCombinatorConfig = {
          mode: mapSelectorModeFromFactorio(cb.operation),
          ...(typeof cb.select_max === 'boolean' ? { sortDescending: cb.select_max } : {}),
          ...(typeof cb.index_constant === 'number' ? { indexConstant: Math.max(0, Math.trunc(cb.index_constant)) } : {}),
          ...(cb.index_signal ? { indexSignal: mapFactorioSignalToCapytorio(cb.index_signal, isV2) ?? null } : {}),
          ...(cb.count_signal ? { countOutputSignal: mapFactorioSignalToCapytorio(cb.count_signal, isV2) } : {}),
          ...(typeof cb.random_update_interval === 'number'
            ? { randomIntervalTicks: Math.max(1, Math.trunc(cb.random_update_interval)) }
            : {}),
          ...(cb.quality_filter
            ? {
                qualityFilter: normalizeCapytorioQuality(
                  typeof cb.quality_filter === 'string' ? cb.quality_filter : cb.quality_filter.name
                ),
                ...(typeof cb.quality_filter === 'object' && cb.quality_filter.comparator
                  ? { qualityComparator: normalizeFactorioComparator(cb.quality_filter.comparator) }
                  : {}),
              }
            : {}),
          ...(cb.select_quality_from_signal
            ? { qualityTargetSignal: mapFactorioSignalToCapytorio(cb.select_quality_from_signal, isV2) }
            : {}),
          ...(typeof cb.select_quality_copy_count === 'boolean'
            ? { copyTargetCount: cb.select_quality_copy_count }
            : {}),
        };
        entryCore.selectorConfig = selCfg;
      }

      // Programmable speaker config
      if (mapped.toolId === 'programmable_speaker') {
        const noteId = cb.circuit_parameters?.note_id;
        const instNum = cb.circuit_parameters?.instrument_id;
        const instTable = ['alarm', 'chime', 'drumkit', 'piano', 'bass', 'lead'] as const;
        const mappedInst =
          typeof instNum === 'number' && Number.isFinite(instNum) && instNum >= 0 && instNum < instTable.length
            ? instTable[Math.floor(instNum)]
            : undefined;
        const spkCfg: SpeakerConfig = {
          enabled: true,
          ...(typeof noteId === 'number' && Number.isFinite(noteId)
            ? { noteMidi: Math.max(24, Math.min(108, Math.round(noteId + 48))) }
            : {}),
          ...(typeof cb.circuit_parameters?.signal_value_is_pitch === 'boolean'
            ? { signalValueIsPitch: cb.circuit_parameters.signal_value_is_pitch }
            : {}),
          ...(mappedInst ? { instrumentId: mappedInst } : {}),
          ...(typeof ent.parameters?.playback_globally === 'boolean'
            ? { globalPlayback: ent.parameters.playback_globally }
            : {}),
          ...(typeof ent.alert_parameters?.show_alert === 'boolean'
            ? { showAlert: ent.alert_parameters.show_alert }
            : {}),
          ...(typeof ent.alert_parameters?.alert_message === 'string'
            ? { alertMessage: ent.alert_parameters.alert_message.slice(0, 120) }
            : {}),
        };
        entryCore.speakerConfig = spkCfg;
      }

      // Display panel config
      if (mapped.toolId === 'display_panel') {
        const rules: DisplayPanelRule[] = [];
        if (Array.isArray(cb.parameters)) {
          for (let ri = 0; ri < cb.parameters.length; ri++) {
            const p = cb.parameters[ri];
            const cond = decodeCondition(p?.condition, isV2);
            if (!cond) continue;
            rules.push({
              condition: cond,
              ...(p.icon ? { iconItemId: mapFactorioSignalToCapytorio(p.icon, isV2) } : {}),
              ...(typeof p.text === 'string' ? { label: p.text.slice(0, 64) } : {}),
            });
          }
        }
        const dpCfg: DisplayPanelConfig = {
          ...(ent.icon ? { iconItemId: mapFactorioSignalToCapytorio(ent.icon, isV2) } : {}),
          ...(typeof ent.text === 'string' ? { label: ent.text.slice(0, 64) } : {}),
          ...(typeof ent.always_show === 'boolean' ? { showInAltMode: ent.always_show } : {}),
          ...(rules.length > 0 ? { rules } : {}),
        };
        entryCore.displayPanelConfig = dpCfg;
      }

      // Generic & Factorio 2.0/1.1 entity circuit behavior
      const parsedCircCond = decodeCondition(cb.circuit_condition, isV2);
      const circBeh: EntityCircuitBehavior = {};
      const explicitEnableFlag =
        cb.circuit_enabled !== undefined ? cb.circuit_enabled : cb.circuit_enable_disable;
      if (explicitEnableFlag === true || (parsedCircCond && explicitEnableFlag !== false)) {
        circBeh.enableDisable = true;
        if (parsedCircCond) circBeh.condition = parsedCircCond;
      } else if (parsedCircCond) {
        circBeh.enableDisable = false;
        circBeh.condition = parsedCircCond;
      }
      if (cb.circuit_read_contents === true || cb.circuit_read_hand_contents === true) {
        circBeh.readContents = true;
      }
      if (typeof cb.circuit_contents_read_mode === 'number') {
        circBeh.beltReadMode =
          cb.circuit_contents_read_mode === 0
            ? 'pulse'
            : cb.circuit_contents_read_mode === 2
              ? 'whole_belt'
              : 'hold';
      }
      if (cb.circuit_set_filters === true) circBeh.setFilters = true;
      if (cb.use_colors === true) circBeh.lampUseColors = true;
      if (cb.circuit_set_recipe === true) circBeh.setRecipe = true;
      if (cb.circuit_read_ingredients === true) circBeh.readIngredients = true;
      if (cb.circuit_read_working === true) circBeh.readWorking = true;
      if (cb.circuit_working_signal) {
        const sig = mapFactorioSignalToCapytorio(cb.circuit_working_signal, isV2);
        if (sig) circBeh.workingSignal = sig;
      }
      if (cb.circuit_read_recipe_finished === true) circBeh.readRecipeFinished = true;
      if (cb.circuit_recipe_finished_signal) {
        const sig = mapFactorioSignalToCapytorio(cb.circuit_recipe_finished_signal, isV2);
        if (sig) circBeh.recipeFinishedSignal = sig;
      }
      if (cb.circuit_include_in_crafting === true) circBeh.readContentsIncludeInCrafting = true;
      if (cb.read_robot_stats === true && cb.read_logistics === true) {
        circBeh.beeportReadMode = 'both';
      } else if (cb.read_robot_stats === true) {
        circBeh.beeportReadMode = 'bee_stats';
      } else if (cb.read_logistics === true) {
        circBeh.beeportReadMode = 'logistic_contents';
      }
      if (cb.available_logistic_output_signal) {
        const sig = mapFactorioSignalToCapytorio(cb.available_logistic_output_signal, isV2);
        if (sig) circBeh.availableLogisticSignal = sig;
      }
      if (cb.total_logistic_output_signal) {
        const sig = mapFactorioSignalToCapytorio(cb.total_logistic_output_signal, isV2);
        if (sig) circBeh.totalLogisticSignal = sig;
      }
      if (cb.available_construction_output_signal) {
        const sig = mapFactorioSignalToCapytorio(cb.available_construction_output_signal, isV2);
        if (sig) circBeh.availableConstructionSignal = sig;
      }
      if (cb.total_construction_output_signal) {
        const sig = mapFactorioSignalToCapytorio(cb.total_construction_output_signal, isV2);
        if (sig) circBeh.totalConstructionSignal = sig;
      }
      if (cb.read_temperature === true) circBeh.readTemperature = true;
      if (cb.temperature_signal) {
        const sig = mapFactorioSignalToCapytorio(cb.temperature_signal, isV2);
        if (sig) circBeh.temperatureSignal = sig;
      }
      if (cb.read_fuel === true) circBeh.readFuel = true;
      if (cb.circuit_read_resources === true) {
        circBeh.readResources = true;
        circBeh.resourceReadMode = cb.circuit_resource_read_mode === 1 ? 'entire_patch' : 'this_miner';
      }
      if (typeof cb.color_mode === 'number' && Number.isFinite(cb.color_mode)) {
        entryCore.lampColorMode = Math.trunc(cb.color_mode);
      }
      if (Object.keys(circBeh).length > 0) {
        entryCore.circuitBehavior = circBeh;
      }
    } else if (mapped.toolId === 'display_panel' && (ent.icon || ent.text || ent.always_show !== undefined)) {
      entryCore.displayPanelConfig = {
        ...(ent.icon ? { iconItemId: mapFactorioSignalToCapytorio(ent.icon, isV2) } : {}),
        ...(typeof ent.text === 'string' ? { label: ent.text.slice(0, 64) } : {}),
        ...(typeof ent.always_show === 'boolean' ? { showInAltMode: ent.always_show } : {}),
      };
    }

    decodedRaw.push({ entityNumber, gx, gz, width: fp.width, height: fp.height, entry: entryCore });
  }

  // Decode tiles
  const decodedTilesRaw: Array<{ gx: number; gz: number; name: string }> = [];
  for (let i = 0; i < rawTiles.length; i++) {
    const t = rawTiles[i];
    if (!t || typeof t.name !== 'string' || !t.name.trim()) continue;
    const gx = typeof t.position?.x === 'number' && Number.isFinite(t.position.x) ? Math.floor(t.position.x) : 0;
    const gz = typeof t.position?.y === 'number' && Number.isFinite(t.position.y) ? Math.floor(t.position.y) : 0;
    decodedTilesRaw.push({ gx, gz, name: toNativeCapyId(t.name) });
  }

  if (decodedRaw.length === 0 && decodedRailsRaw.length === 0 && decodedTilesRaw.length === 0) {
    return null;
  }

  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < decodedRaw.length; i++) {
    const item = decodedRaw[i];
    if (item.gx < minX) minX = item.gx;
    if (item.gz < minZ) minZ = item.gz;
    if (item.gx + item.width - 1 > maxX) maxX = item.gx + item.width - 1;
    if (item.gz + item.height - 1 > maxZ) maxZ = item.gz + item.height - 1;
  }
  for (let i = 0; i < decodedRailsRaw.length; i++) {
    const r = decodedRailsRaw[i];
    if (r.gx < minX) minX = r.gx;
    if (r.gz < minZ) minZ = r.gz;
    if (r.gx + r.width - 1 > maxX) maxX = r.gx + r.width - 1;
    if (r.gz + r.height - 1 > maxZ) maxZ = r.gz + r.height - 1;
  }
  for (let i = 0; i < decodedTilesRaw.length; i++) {
    const t = decodedTilesRaw[i];
    if (t.gx < minX) minX = t.gx;
    if (t.gz < minZ) minZ = t.gz;
    if (t.gx > maxX) maxX = t.gx;
    if (t.gz > maxZ) maxZ = t.gz;
  }

  // Deduplicate exact anchor collisions while mapping Factorio entity_number -> entries[] index
  const seenAnchors = new Set<string>();
  const entries: CapytorioBlueprintEntry[] = [];
  const entityNumberToEntryIndex = new Map<number, number>();
  for (let i = 0; i < decodedRaw.length; i++) {
    const item = decodedRaw[i];
    const dx = item.gx - minX;
    const dz = item.gz - minZ;
    const anchorKey = `${dx},${dz}`;
    if (seenAnchors.has(anchorKey)) continue;
    seenAnchors.add(anchorKey);
    const idx = entries.length;
    entityNumberToEntryIndex.set(item.entityNumber, idx);
    entries.push({
      dx,
      dz,
      ...item.entry,
    });
  }

  const rails: CapytorioBlueprintRailEntry[] = decodedRailsRaw.map((r) => ({
    dx: r.gx - minX,
    dz: r.gz - minZ,
    ...r.rail,
  }));

  const tiles: CapytorioBlueprintTileEntry[] = decodedTilesRaw.map((t) => ({
    dx: t.gx - minX,
    dz: t.gz - minZ,
    name: t.name,
  }));

  // Decode Factorio 2.0 `blueprint.wires` (plus Factorio 1.1 `ent.connections` fallback)
  const wires: CapytorioBlueprintWireEntry[] = [];
  const wireSeen = new Set<string>();
  const pushWire = (aIdx: number, aConn: FactorioWireConnectorId, bIdx: number, bConn: FactorioWireConnectorId) => {
    const key =
      aIdx < bIdx || (aIdx === bIdx && aConn <= bConn)
        ? `${aIdx}:${aConn}-${bIdx}:${bConn}`
        : `${bIdx}:${bConn}-${aIdx}:${aConn}`;
    if (wireSeen.has(key)) return;
    wireSeen.add(key);
    wires.push({ fromIndex: aIdx, fromConnector: aConn, toIndex: bIdx, toConnector: bConn });
  };

  if (Array.isArray(bp.wires)) {
    for (let wi = 0; wi < bp.wires.length; wi++) {
      const tuple = bp.wires[wi];
      if (!Array.isArray(tuple) || tuple.length < 4) continue;
      const idxA = entityNumberToEntryIndex.get(Math.round(tuple[0]));
      const connA = normalizeConnectorId(tuple[1]);
      const idxB = entityNumberToEntryIndex.get(Math.round(tuple[2]));
      const connB = normalizeConnectorId(tuple[3]);
      if (idxA === undefined || idxB === undefined || !connA || !connB) continue;
      pushWire(idxA, connA, idxB, connB);
    }
  } else {
    // Factorio 1.1 `entity.connections` (red/green) and `entity.neighbours` (copper pole) compatibility
    for (let i = 0; i < rawEntities.length; i++) {
      const ent = rawEntities[i];
      if (!ent) continue;
      const hasConn = Boolean(ent.connections && typeof ent.connections === 'object');
      const hasNeighbours = Array.isArray(ent.neighbours) && ent.neighbours.length > 0;
      if (!hasConn && !hasNeighbours) continue;
      const entNum =
        typeof ent.entity_number === 'number' && Number.isFinite(ent.entity_number)
          ? Math.round(ent.entity_number)
          : i + 1;
      const idxA = entityNumberToEntryIndex.get(entNum);
      if (idxA === undefined) continue;
      if (hasConn && ent.connections) {
        for (const [circuitKey, side] of Object.entries(ent.connections)) {
          const isOut = circuitKey === '2';
          if (Array.isArray(side?.red)) {
            const connA: FactorioWireConnectorId = isOut ? 3 : 1;
            for (let r = 0; r < side.red.length; r++) {
              const target = side.red[r];
              if (typeof target?.entity_id !== 'number') continue;
              const idxB = entityNumberToEntryIndex.get(Math.round(target.entity_id));
              if (idxB === undefined) continue;
              const connB: FactorioWireConnectorId = target.circuit_id === 2 ? 3 : 1;
              pushWire(idxA, connA, idxB, connB);
            }
          }
          if (Array.isArray(side?.green)) {
            const connA: FactorioWireConnectorId = isOut ? 4 : 2;
            for (let g = 0; g < side.green.length; g++) {
              const target = side.green[g];
              if (typeof target?.entity_id !== 'number') continue;
              const idxB = entityNumberToEntryIndex.get(Math.round(target.entity_id));
              if (idxB === undefined) continue;
              const connB: FactorioWireConnectorId = target.circuit_id === 2 ? 4 : 2;
              pushWire(idxA, connA, idxB, connB);
            }
          }
        }
      }
      if (hasNeighbours && ent.neighbours) {
        for (let ni = 0; ni < ent.neighbours.length; ni++) {
          const nEntNum = ent.neighbours[ni];
          if (typeof nEntNum !== 'number' || !Number.isFinite(nEntNum)) continue;
          const idxB = entityNumberToEntryIndex.get(Math.round(nEntNum));
          if (idxB === undefined || idxB === idxA) continue;
          pushWire(idxA, 5, idxB, 5);
        }
      }
    }
  }

  // Decode Factorio 2.0/1.1 `blueprint.schedules`
  const schedules: CapytorioBlueprintScheduleEntry[] = [];
  if (Array.isArray(bp.schedules)) {
    for (let si = 0; si < bp.schedules.length; si++) {
      const rawSch = bp.schedules[si];
      if (!rawSch || !Array.isArray(rawSch.locomotives)) continue;
      const locoIndices: number[] = [];
      for (let li = 0; li < rawSch.locomotives.length; li++) {
        const idx = entityNumberToEntryIndex.get(Math.round(rawSch.locomotives[li]));
        if (idx !== undefined && !locoIndices.includes(idx)) {
          locoIndices.push(idx);
        }
      }
      if (locoIndices.length === 0) continue;

      const records = Array.isArray(rawSch.schedule)
        ? rawSch.schedule
        : Array.isArray(rawSch.schedule?.records)
          ? rawSch.schedule.records
          : [];
      const groupName =
        !Array.isArray(rawSch.schedule) && typeof rawSch.schedule?.group === 'string' && rawSch.schedule.group.trim()
          ? rawSch.schedule.group.trim()
          : undefined;
      const rawInterrupts =
        !Array.isArray(rawSch.schedule) && Array.isArray(rawSch.schedule?.interrupts)
          ? rawSch.schedule.interrupts
          : [];

      const stops: CapytorioTrainScheduleStop[] = [];
      for (let ri = 0; ri < records.length; ri++) {
        const rec = records[ri];
        if (!rec || typeof rec.station !== 'string') continue;
        const waitConditions: CapytorioTrainWaitCondition[] = [];
        if (Array.isArray(rec.wait_conditions)) {
          for (let wi = 0; wi < rec.wait_conditions.length; wi++) {
            const wc = decodeWaitCondition(rec.wait_conditions[wi], isV2);
            if (wc) waitConditions.push(wc);
          }
        }
        stops.push({
          stationName: rec.station,
          waitConditions,
          ...(rec.temporary ? { temporary: true } : {}),
        });
      }

      const interrupts: CapytorioTrainInterrupt[] = [];
      for (let ii = 0; ii < rawInterrupts.length; ii++) {
        const dec = decodeInterrupt(rawInterrupts[ii], ii, isV2);
        if (dec) interrupts.push(dec);
      }

      const firstLocoColor = entries[locoIndices[0]]?.stationColor;
      const schedule: CapytorioTrainSchedule = { stops, interrupts };
      schedules.push({
        locomotiveIndices: locoIndices,
        schedule,
        ...(groupName ? { groupName } : {}),
        ...(firstLocoColor ? { color: firstLocoColor } : {}),
      });
    }
  }

  // Decode `snap-to-grid`
  let snapToGrid: CapytorioBlueprintSnapToGrid | undefined;
  const rawSnap = bp['snap-to-grid'];
  if (
    rawSnap &&
    typeof rawSnap.x === 'number' &&
    Number.isFinite(rawSnap.x) &&
    typeof rawSnap.y === 'number' &&
    Number.isFinite(rawSnap.y) &&
    rawSnap.x > 0 &&
    rawSnap.y > 0
  ) {
    const rel = bp['position-relative-to-grid'];
    snapToGrid = {
      x: Math.round(rawSnap.x),
      y: Math.round(rawSnap.y),
      ...(bp['absolute-snapping'] === true ? { absolute: true } : {}),
      ...(rel && typeof rel.x === 'number' && Number.isFinite(rel.x) ? { offsetX: Math.round(rel.x) } : {}),
      ...(rel && typeof rel.y === 'number' && Number.isFinite(rel.y) ? { offsetY: Math.round(rel.y) } : {}),
    };
  }

  // Decode Factorio 2.0 `parameters` (`parameter-0..9`)
  const parameters: CapytorioBlueprintParameterSpec[] = [];
  if (Array.isArray(bp.parameters)) {
    for (let pi = 0; pi < bp.parameters.length; pi++) {
      const p = bp.parameters[pi];
      if (!p || (p.type !== 'id' && p.type !== 'number')) continue;
      const rawId =
        typeof p.id === 'string' && p.id.trim()
          ? p.id.trim()
          : typeof p.number === 'string' || typeof p.number === 'number'
            ? String(p.number)
            : `parameter-${pi}`;
      parameters.push({
        id: rawId,
        ...(typeof p.name === 'string' && p.name.trim() ? { name: p.name.trim().slice(0, 64) } : {}),
        type: p.type,
        ...(p.number !== undefined ? { number: String(p.number) } : {}),
        ...(typeof p['quality-condition'] === 'string' ? { qualityCondition: p['quality-condition'] } : {}),
        ...(typeof p['ingredient-of'] === 'string' ? { ingredientOf: p['ingredient-of'] } : {}),
      });
    }
  }

  const label =
    typeof bp.label === 'string' && bp.label.trim().length > 0
      ? bp.label.trim().slice(0, 64)
      : fallbackLabel;

  return {
    label,
    width: Math.max(1, maxX - minX + 1),
    height: Math.max(1, maxZ - minZ + 1),
    entries,
    ...(rails.length > 0 ? { rails } : {}),
    ...(wires.length > 0 ? { wires } : {}),
    ...(tiles.length > 0 ? { tiles } : {}),
    ...(schedules.length > 0 ? { schedules } : {}),
    ...(snapToGrid ? { snapToGrid } : {}),
    ...(parameters.length > 0 ? { parameters } : {}),
    ...(bookPath && bookPath.length > 0 ? { bookPath: [...bookPath] } : {}),
  };
}

const MAX_BLUEPRINT_JSON_BYTES = 4 * 1024 * 1024;
const MAX_BOOK_RECURSION_DEPTH = 16;
const MAX_BOOK_BLUEPRINTS = 512;

function collectBookBlueprints(
  book: FactorioRawBlueprintBook,
  prefixLabel: string,
  outBlueprints: DecodedFactorioBlueprint[],
  skippedMap: Map<string, number>,
  nestedSegments: string[] = [],
  depth: number = 0,
  diagnostics?: DecodeBlueprintDiagnostics
): CapytorioBlueprintBookTreeNode {
  if (depth > MAX_BOOK_RECURSION_DEPTH) {
    throw new Error(`Blueprint book nesting exceeds maximum depth of ${MAX_BOOK_RECURSION_DEPTH}.`);
  }
  const items = Array.isArray(book.blueprints) ? [...book.blueprints] : [];
  items.sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  const node: CapytorioBlueprintBookTreeNode = {
    label:
      typeof book.label === 'string' && book.label.trim()
        ? book.label.trim().slice(0, 64)
        : prefixLabel || 'Blueprint Book',
    ...(typeof book.active_index === 'number' ? { activeIndex: Math.max(0, Math.trunc(book.active_index)) } : {}),
    children: [],
  };

  for (let i = 0; i < items.length; i++) {
    if (outBlueprints.length >= MAX_BOOK_BLUEPRINTS) break;
    const slot = items[i];
    if (!slot || typeof slot !== 'object') continue;
    const slotIndex = typeof slot.index === 'number' ? Math.trunc(slot.index) : i;
    if (slot.blueprint) {
      const fallback = prefixLabel
        ? `${prefixLabel} #${outBlueprints.length + 1}`
        : `Imported Blueprint #${outBlueprints.length + 1}`;
      const decoded = decodeSingleBlueprintObject(
        slot.blueprint,
        fallback,
        skippedMap,
        nestedSegments,
        diagnostics
      );
      if (decoded) {
        const nestedPrefix = nestedSegments.join(' / ');
        if (nestedPrefix && !decoded.label.startsWith(`${nestedPrefix} /`)) {
          decoded.label = `${nestedPrefix} / ${decoded.label}`.slice(0, 64);
        }
        const bpIdx = outBlueprints.length;
        outBlueprints.push(decoded);
        node.children.push({ index: slotIndex, blueprintIndex: bpIdx });
      }
    } else if (slot.blueprint_book) {
      const rawSubLabel =
        typeof slot.blueprint_book.label === 'string' && slot.blueprint_book.label.trim()
          ? slot.blueprint_book.label.trim()
          : '';
      const nextSegments = rawSubLabel ? [...nestedSegments, rawSubLabel] : [...nestedSegments];
      const subTree = collectBookBlueprints(
        slot.blueprint_book,
        rawSubLabel || prefixLabel,
        outBlueprints,
        skippedMap,
        nextSegments,
        depth + 1,
        diagnostics
      );
      node.children.push({ index: slotIndex, book: subTree });
    }
  }
  return node;
}

/**
 * Decodes a Factorio 1.1 / 2.0 / 2.1 Blueprint String (`0e...`) or raw JSON into Capytorio blueprints.
 * Supports single blueprints, nested blueprint books, 16-direction & elevated rails, wires,
 * quality/modules, combinators, schedules, tiles, grid snapping, and parameterized blueprints.
 */
export async function decodeFactorioBlueprintString(
  rawInput: string
): Promise<FactorioBlueprintImportResult> {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      ok: false,
      kind: 'blueprint',
      blueprints: [],
      importedEntityCount: 0,
      skippedEntities: [],
      skippedTotalCount: 0,
      error: 'Paste a Factorio blueprint string starting with "0" (or raw Factorio JSON).',
    };
  }

  let parsed: FactorioRootPayload;
  try {
    if (trimmed.startsWith('{')) {
      if (trimmed.length > MAX_BLUEPRINT_JSON_BYTES) {
        throw new Error(
          `Blueprint JSON exceeds ${Math.round(MAX_BLUEPRINT_JSON_BYTES / (1024 * 1024))} MB limit.`
        );
      }
      parsed = JSON.parse(trimmed) as FactorioRootPayload;
    } else {
      if (trimmed[0] !== '0') {
        return {
          ok: false,
          kind: 'blueprint',
          blueprints: [],
          importedEntityCount: 0,
          skippedEntities: [],
          skippedTotalCount: 0,
          error: `Unsupported blueprint version prefix "${trimmed[0]}" (expected "0").`,
        };
      }
      const compressed = base64ToBytes(trimmed.slice(1));
      const inflated = await inflateZlib(compressed);
      const jsonText = new TextDecoder().decode(inflated);
      parsed = JSON.parse(jsonText) as FactorioRootPayload;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to decompress or parse blueprint string';
    return {
      ok: false,
      kind: 'blueprint',
      blueprints: [],
      importedEntityCount: 0,
      skippedEntities: [],
      skippedTotalCount: 0,
      error: `Invalid Factorio blueprint string: ${msg}`,
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return {
      ok: false,
      kind: 'blueprint',
      blueprints: [],
      importedEntityCount: 0,
      skippedEntities: [],
      skippedTotalCount: 0,
      error: 'Decoded blueprint payload is not a valid JSON object.',
    };
  }

  const skippedMap = new Map<string, number>();
  const diagnostics: DecodeBlueprintDiagnostics = {
    migratedLegacyCount: 0,
    unmappedRecipeMap: new Map<string, number>(),
  };
  const blueprints: DecodedFactorioBlueprint[] = [];
  let kind: 'blueprint' | 'blueprint_book' = 'blueprint';
  let bookLabel: string | undefined;
  let bookTree: CapytorioBlueprintBookTreeNode | undefined;

  try {
    if (parsed.blueprint && typeof parsed.blueprint === 'object') {
      kind = 'blueprint';
      const single = decodeSingleBlueprintObject(
        parsed.blueprint,
        'Imported Blueprint',
        skippedMap,
        undefined,
        diagnostics
      );
      if (single) blueprints.push(single);
    } else if (parsed.blueprint_book && typeof parsed.blueprint_book === 'object') {
      kind = 'blueprint_book';
      bookLabel =
        typeof parsed.blueprint_book.label === 'string' && parsed.blueprint_book.label.trim()
          ? parsed.blueprint_book.label.trim().slice(0, 64)
          : 'Imported Blueprint Book';
      bookTree = collectBookBlueprints(
        parsed.blueprint_book,
        bookLabel,
        blueprints,
        skippedMap,
        [],
        0,
        diagnostics
      );
    } else {
      return {
        ok: false,
        kind: 'blueprint',
        blueprints: [],
        importedEntityCount: 0,
        skippedEntities: [],
        skippedTotalCount: 0,
        error: 'JSON does not contain a "blueprint" or "blueprint_book" object.',
      };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to decode blueprint structure';
    return {
      ok: false,
      kind,
      bookLabel,
      blueprints: [],
      importedEntityCount: 0,
      skippedEntities: [],
      skippedTotalCount: 0,
      error: `Invalid Factorio blueprint structure: ${msg}`,
    };
  }

  const skippedEntities: FactorioSkippedEntity[] = Array.from(skippedMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const skippedTotalCount = skippedEntities.reduce((acc, s) => acc + s.count, 0);
  const unmappedRecipes: FactorioSkippedEntity[] = Array.from(diagnostics.unmappedRecipeMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const unmappedRecipeTotalCount = unmappedRecipes.reduce((acc, r) => acc + r.count, 0);
  const importedEntityCount = blueprints.reduce((acc, b) => {
    // Avoid double-counting ground straight-rail/ramp/support already kept in `entries[]`
    let extraRails = 0;
    if (b.rails) {
      for (let i = 0; i < b.rails.length; i++) {
        const r = b.rails[i];
        const info = r.factorioName ? FACTORIO_RAIL_PROTOTYPE_INFO[r.factorioName] : undefined;
        if (!info?.alsoKeepInEntries) extraRails++;
      }
    }
    return acc + b.entries.length + extraRails;
  }, 0);
  const importedTileCount = blueprints.reduce((acc, b) => acc + (b.tiles?.length ?? 0), 0);

  if (blueprints.length === 0 || (importedEntityCount === 0 && importedTileCount === 0)) {
    const skippedList =
      skippedEntities.length > 0
        ? ` Skipped unsupported entities: ${skippedEntities
            .slice(0, 5)
            .map((s) => `${s.name} ×${s.count}`)
            .join(', ')}.`
        : '';
    return {
      ok: false,
      kind,
      bookLabel,
      blueprints: [],
      importedEntityCount: 0,
      skippedEntities,
      skippedTotalCount,
      error: `No supported Capytorio entities found in this ${kind === 'blueprint_book' ? 'blueprint book' : 'blueprint'}.${skippedList}`,
    };
  }

  return {
    ok: true,
    kind,
    bookLabel,
    ...(bookTree ? { bookTree } : {}),
    blueprints,
    importedEntityCount,
    skippedEntities,
    skippedTotalCount,
    ...(diagnostics.migratedLegacyCount > 0
      ? { migratedLegacyCount: diagnostics.migratedLegacyCount }
      : {}),
    ...(unmappedRecipeTotalCount > 0
      ? { unmappedRecipes, unmappedRecipeTotalCount }
      : {}),
  };
}

export interface FactorioBlueprintEncodeInput {
  label: string;
  entries: ReadonlyArray<CapytorioBlueprintEntry>;
  rails?: ReadonlyArray<CapytorioBlueprintRailEntry>;
  wires?: ReadonlyArray<CapytorioBlueprintWireEntry>;
  tiles?: ReadonlyArray<CapytorioBlueprintTileEntry>;
  schedules?: ReadonlyArray<CapytorioBlueprintScheduleEntry>;
  snapToGrid?: CapytorioBlueprintSnapToGrid;
  parameters?: ReadonlyArray<CapytorioBlueprintParameterSpec>;
  bookPath?: ReadonlyArray<string>;
}

function buildFactorioBlueprintPayload(input: FactorioBlueprintEncodeInput): FactorioRawBlueprint {
  const entities: FactorioRawEntity[] = [];
  const iconCounts = new Map<string, number>();

  // Pair aligned underground belts per-tier (`5 / 7 / 9 / 11`) while honoring explicit `tunnelType`.
  // L-3: Sort unlabelled legacy tunnels upstream-first along their facing axis so shuffled entry
  // orders (e.g., [A_out, A_in, B_in, B_out]) pair (A_in->A_out) & (B_in->B_out) instead of cross-pairing!
  const tunnelRoleByIndex = new Map<number, 'input' | 'output'>();
  const dirDx = [0, 1, 0, -1] as const;
  const dirDz = [-1, 0, 1, 0] as const;
  const tunnelLookup = new Map<string, number>();
  const unlabelledTunnelIndices: number[] = [];
  for (let i = 0; i < input.entries.length; i++) {
    const e = input.entries[i];
    if (e.baseType === 'tunnel') {
      if (e.tunnelType === 'input' || e.tunnelType === 'output') {
        tunnelRoleByIndex.set(i, e.tunnelType);
      } else {
        unlabelledTunnelIndices.push(i);
      }
      tunnelLookup.set(`${e.dx},${e.dz}`, i);
    }
  }
  unlabelledTunnelIndices.sort((ia, ib) => {
    const a = input.entries[ia];
    const b = input.entries[ib];
    if (a.dir !== b.dir) return a.dir - b.dir;
    const projA = a.dx * dirDx[a.dir] + a.dz * dirDz[a.dir];
    const projB = b.dx * dirDx[b.dir] + b.dz * dirDz[b.dir];
    if (projA !== projB) return projA - projB;
    return a.dx !== b.dx ? a.dx - b.dx : a.dz - b.dz;
  });
  for (let ti = 0; ti < unlabelledTunnelIndices.length; ti++) {
    const i = unlabelledTunnelIndices[ti];
    if (tunnelRoleByIndex.has(i)) continue;
    const e = input.entries[i];
    const dxStep = dirDx[e.dir];
    const dzStep = dirDz[e.dir];
    const maxSpan = getBeltTierMaxCenterSpan(e.toolId);
    let pairedIdx = -1;
    for (let dist = 1; dist <= maxSpan; dist++) {
      const candIdx = tunnelLookup.get(`${e.dx + dxStep * dist},${e.dz + dzStep * dist}`);
      if (candIdx !== undefined && candIdx !== i && !tunnelRoleByIndex.has(candIdx)) {
        const cand = input.entries[candIdx];
        if (cand.dir === e.dir && cand.toolId === e.toolId) {
          pairedIdx = candIdx;
          break;
        }
      }
    }
    if (pairedIdx >= 0) {
      tunnelRoleByIndex.set(i, 'input');
      tunnelRoleByIndex.set(pairedIdx, 'output');
    } else {
      tunnelRoleByIndex.set(i, 'input');
    }
  }

  // Track rail anchor coordinates already represented in `input.rails` so we never emit duplicate rails
  const managedRailKeys = new Set<string>();
  if (input.rails && input.rails.length > 0) {
    for (let r = 0; r < input.rails.length; r++) {
      const rail = input.rails[r];
      const toolId = rail.kind === 'rail_ramp' ? 'rail_ramp' : rail.kind === 'rail_support' ? 'rail_support' : 'rail';
      if (!rail.elevated) {
        managedRailKeys.add(`${toolId}:${rail.dx},${rail.dz}`);
      }
    }
  }

  const entryIndexToEntityNumber = new Map<number, number>();
  let nextEntityNumber = 1;

  for (let i = 0; i < input.entries.length; i++) {
    const e = input.entries[i];
    if (
      managedRailKeys.size > 0 &&
      (e.toolId === 'rail' || e.toolId === 'rail_ramp' || e.toolId === 'rail_support') &&
      managedRailKeys.has(`${e.toolId}:${e.dx},${e.dz}`)
    ) {
      continue;
    }

    const name = mapCapytorioEntryToFactorioEntityName(e);
    iconCounts.set(name, (iconCounts.get(name) ?? 0) + 1);
    const variantItemId = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[e.toolId]
      ? e.toolId
      : CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[e.baseType];
    const is8WayTurret = variantItemId === 'flamethrower_turret';
    const fp =
      is8WayTurret && e.turretDir8 !== undefined && (e.turretDir8 & 1) === 1
        ? { width: 3, height: 3 }
        : getCapytorioFootprint(e.baseType, variantItemId, e.dir);

    const entNum = nextEntityNumber++;
    entryIndexToEntityNumber.set(i, entNum);

    const ent: FactorioRawEntity = {
      entity_number: entNum,
      name,
      position: {
        x: e.dx + fp.width * 0.5,
        y: e.dz + fp.height * 0.5,
      },
    };

    const invertExportDir180 =
      e.baseType === 'inserter' ||
      variantItemId === 'pipe_to_ground' ||
      variantItemId === 'chemical_plant';
    const exportDir: CapytorioDirection = invertExportDir180
      ? (((e.dir + 2) % 4) as CapytorioDirection)
      : e.dir;
    const fDir =
      is8WayTurret && e.turretDir8 !== undefined
        ? ((e.turretDir8 & 7) * 2) % 16
        : encodeFactorioDirectionV2(exportDir);
    if (fDir !== 0) {
      ent.direction = fDir;
    }
    const exportMirror =
      variantItemId === 'chemical_plant'
        ? !e.flipped
        : Boolean(e.flipped && canCapytorioToolFlip(e.toolId));
    if (exportMirror) {
      ent.mirror = true;
    }
    if (e.quality && e.quality !== 'normal') {
      ent.quality = e.quality;
    }

    if (e.baseType === 'tunnel') {
      ent.type = tunnelRoleByIndex.get(i) ?? 'input';
    }

    if (e.baseType === 'assembler' && e.recipeId) {
      ent.recipe = mapCapytorioItemOrRecipeToFactorio(e.recipeId);
      if (e.recipeQuality && e.recipeQuality !== 'normal') {
        ent.recipe_quality = e.recipeQuality;
      }
    }

    if (e.baseType === 'splitter') {
      if (e.splitterInputPriority && e.splitterInputPriority !== 'none') {
        ent.input_priority = e.splitterInputPriority;
      }
      if (e.splitterOutputPriority && e.splitterOutputPriority !== 'none') {
        ent.output_priority = e.splitterOutputPriority;
      }
      if (e.splitterFilterItem) {
        const fItem = mapCapytorioItemOrRecipeToFactorio(e.splitterFilterItem);
        ent.filter =
          e.filterQuality && e.filterQuality !== 'normal'
            ? { name: fItem, quality: e.filterQuality }
            : fItem;
      }
    }

    if (e.baseType === 'inserter') {
      if (e.inserterFilterMode) {
        ent.filter_mode = e.inserterFilterMode;
      }
      if (e.inserterFilters && e.inserterFilters.length > 0) {
        ent.filters = e.inserterFilters.map((item, idx) => {
          const fq = e.inserterFilterQualities?.[idx];
          return fq && fq !== 'normal'
            ? { index: idx + 1, name: mapCapytorioItemOrRecipeToFactorio(item), quality: fq }
            : { index: idx + 1, name: mapCapytorioItemOrRecipeToFactorio(item) };
        });
      }
      if (typeof e.inserterStackLimit === 'number' && e.inserterStackLimit >= 1) {
        ent.override_stack_size = e.inserterStackLimit;
      }
      if (e.inserterSpoilPriority === 'spoiled_first') {
        ent.spoil_priority = 'spoiled-first';
      } else if (e.inserterSpoilPriority === 'freshest_first') {
        ent.spoil_priority = 'fresh-first';
      }
    }

    if (e.toolId === 'pump' && e.pumpFilterFluidId) {
      ent.filter = mapCapytorioItemOrRecipeToFactorio(e.pumpFilterFluidId);
    }

    if (e.baseType === 'chest' && typeof e.chestSlotLimit === 'number' && e.chestSlotLimit >= 1) {
      ent.bar = Math.min(getCapytorioChestSlotCount(e.toolId), Math.round(e.chestSlotLimit));
    }

    if (e.modules && e.modules.length > 0) {
      ent.items = encodeModuleInsertPlans(e.modules, e.moduleQualities);
    }

    if (e.stationName) ent.station = e.stationName;
    if (typeof e.stationLimit === 'number') ent.manual_trains_limit = e.stationLimit;
    if (typeof e.stationPriority === 'number') ent.priority = e.stationPriority;
    if (e.stationColor) ent.color = { ...e.stationColor };
    if (e.toolId === 'power_switch' && typeof e.powerSwitchClosed === 'boolean') {
      ent.switch_state = e.powerSwitchClosed;
    }

    // Logistic chest requests
    if (e.logisticConfig) {
      if (e.logisticConfig.storageFilter) {
        ent.filter = mapCapytorioItemOrRecipeToFactorio(e.logisticConfig.storageFilter);
      }
      const reqs = e.logisticConfig.requests ?? [];
      if (
        reqs.length > 0 ||
        e.logisticConfig.requestFromBuffers ||
        e.logisticConfig.trashUnrequested ||
        (e.logisticSectionsMeta && e.logisticSectionsMeta.length > 0)
      ) {
        const firstMeta = e.logisticSectionsMeta?.[0];
        ent.request_filters = {
          sections: [
            {
              index: firstMeta?.index ?? 1,
              ...(firstMeta?.group ? { group: firstMeta.group } : {}),
              ...(firstMeta?.active !== undefined ? { active: firstMeta.active } : {}),
              filters: reqs.map((r, idx) => ({
                index: idx + 1,
                name: mapCapytorioItemOrRecipeToFactorio(r.item),
                ...(r.quality && r.quality !== 'normal' ? { quality: r.quality } : {}),
                count: r.count,
                min: r.count,
              })),
            },
          ],
          ...(e.logisticConfig.requestFromBuffers ? { request_from_buffers: true } : {}),
          ...(e.logisticConfig.trashUnrequested ? { trash_not_requested: true } : {}),
        };
      }
    }

    // Control behaviors
    const cb: FactorioRawControlBehavior = {};
    if (e.constantConfig) {
      cb.is_on = e.constantConfig.enabled;
      const firstMeta = e.logisticSectionsMeta?.[0];
      cb.sections = {
        sections: [
          {
            index: firstMeta?.index ?? 1,
            ...(firstMeta?.group ? { group: firstMeta.group } : {}),
            ...(firstMeta?.active !== undefined ? { active: firstMeta.active } : {}),
            filters: e.constantConfig.signals.map((sig, idx) => {
              const fs = mapCapytorioSignalToFactorio(sig.signal);
              return {
                index: idx + 1,
                name: fs.name,
                type: fs.type,
                count: Math.trunc(sig.count),
              };
            }),
          },
        ],
      };
    }
    if (e.arithmeticConfig) {
      cb.arithmetic_conditions = {
        ...(e.arithmeticConfig.leftSignal
          ? { first_signal: mapCapytorioSignalToFactorio(e.arithmeticConfig.leftSignal) }
          : { first_constant: Math.trunc(e.arithmeticConfig.leftConstant ?? 0) }),
        operation: e.arithmeticConfig.operation,
        ...(e.arithmeticConfig.rightSignal
          ? { second_signal: mapCapytorioSignalToFactorio(e.arithmeticConfig.rightSignal) }
          : { second_constant: Math.trunc(e.arithmeticConfig.rightConstant ?? 0) }),
        output_signal: mapCapytorioSignalToFactorio(e.arithmeticConfig.outputSignal),
      };
    }
    if (e.deciderConfig) {
      cb.decider_conditions = {
        conditions: e.deciderConfig.conditions.map((c, idx) => encodeCondition(c, idx > 0)),
        outputs: e.deciderConfig.outputs.map((o) => ({
          signal: mapCapytorioSignalToFactorio(o.signal),
          copy_count_from_input: o.copyCountFromInput,
          ...(o.networks && (!o.networks.red || !o.networks.green)
            ? { networks: { red: o.networks.red, green: o.networks.green } }
            : {}),
          ...(typeof o.constantValue === 'number' && o.constantValue !== 1
            ? { constant: Math.trunc(o.constantValue) }
            : {}),
        })),
      };
    }
    if (e.selectorConfig) {
      cb.operation = mapSelectorModeToFactorio(e.selectorConfig.mode);
      if (e.selectorConfig.sortDescending !== undefined) {
        cb.select_max = e.selectorConfig.sortDescending;
      }
      if (e.selectorConfig.indexConstant !== undefined) {
        cb.index_constant = e.selectorConfig.indexConstant;
      }
      if (e.selectorConfig.indexSignal) {
        cb.index_signal = mapCapytorioSignalToFactorio(e.selectorConfig.indexSignal);
      }
      if (e.selectorConfig.countOutputSignal) {
        cb.count_signal = mapCapytorioSignalToFactorio(e.selectorConfig.countOutputSignal);
      }
      if (e.selectorConfig.randomIntervalTicks !== undefined) {
        cb.random_update_interval = e.selectorConfig.randomIntervalTicks;
      }
      if (e.selectorConfig.qualityFilter) {
        cb.quality_filter = {
          name: e.selectorConfig.qualityFilter,
          ...(e.selectorConfig.qualityComparator
            ? { comparator: e.selectorConfig.qualityComparator }
            : {}),
        };
      }
      if (e.selectorConfig.qualityTargetSignal) {
        cb.select_quality_from_signal = mapCapytorioSignalToFactorio(e.selectorConfig.qualityTargetSignal);
      }
      if (e.selectorConfig.copyTargetCount !== undefined) {
        cb.select_quality_copy_count = e.selectorConfig.copyTargetCount;
      }
    }
    if (e.speakerConfig) {
      const instTable = ['alarm', 'chime', 'drumkit', 'piano', 'bass', 'lead'] as const;
      const instIdx = e.speakerConfig.instrumentId
        ? instTable.indexOf(e.speakerConfig.instrumentId)
        : 1;
      cb.circuit_parameters = {
        signal_value_is_pitch: e.speakerConfig.signalValueIsPitch === true,
        instrument_id: instIdx >= 0 ? instIdx : 1,
        note_id: Math.max(0, Math.round((e.speakerConfig.noteMidi ?? 69) - 48)),
      };
      ent.parameters = {
        playback_volume: 1,
        playback_globally: e.speakerConfig.globalPlayback !== false,
        allow_polyphony: true,
      };
      ent.alert_parameters = {
        show_alert: e.speakerConfig.showAlert === true,
        show_on_map: true,
        alert_message: e.speakerConfig.alertMessage ?? '',
      };
    }
    if (e.displayPanelConfig) {
      if (e.displayPanelConfig.iconItemId) {
        ent.icon = mapCapytorioSignalToFactorio(e.displayPanelConfig.iconItemId);
      }
      if (e.displayPanelConfig.label) {
        ent.text = e.displayPanelConfig.label;
      }
      if (e.displayPanelConfig.showInAltMode !== undefined) {
        ent.always_show = e.displayPanelConfig.showInAltMode;
      }
      if (e.displayPanelConfig.rules && e.displayPanelConfig.rules.length > 0) {
        cb.parameters = e.displayPanelConfig.rules.map((r) => ({
          condition: encodeCondition(r.condition),
          ...(r.iconItemId ? { icon: mapCapytorioSignalToFactorio(r.iconItemId) } : {}),
          ...(r.label ? { text: r.label } : {}),
        }));
      }
    }
    if (e.circuitBehavior) {
      const b = e.circuitBehavior;
      if (b.enableDisable !== undefined) cb.circuit_enabled = b.enableDisable;
      if (b.condition) cb.circuit_condition = encodeCondition(b.condition);
      if (b.readContents) cb.circuit_read_contents = true;
      if (b.beltReadMode) {
        cb.circuit_contents_read_mode =
          b.beltReadMode === 'pulse' ? 0 : b.beltReadMode === 'whole_belt' ? 2 : 1;
      }
      if (b.setFilters) cb.circuit_set_filters = true;
      if (b.lampUseColors) cb.use_colors = true;
      if (b.setRecipe) cb.circuit_set_recipe = true;
      if (b.readIngredients) cb.circuit_read_ingredients = true;
      if (b.readWorking) cb.circuit_read_working = true;
      if (b.workingSignal) cb.circuit_working_signal = mapCapytorioSignalToFactorio(b.workingSignal);
      if (b.readRecipeFinished) cb.circuit_read_recipe_finished = true;
      if (b.recipeFinishedSignal) {
        cb.circuit_recipe_finished_signal = mapCapytorioSignalToFactorio(b.recipeFinishedSignal);
      }
      if (b.readContentsIncludeInCrafting) cb.circuit_include_in_crafting = true;
      if (b.beeportReadMode === 'both') {
        cb.read_logistics = true;
        cb.read_robot_stats = true;
      } else if (b.beeportReadMode === 'bee_stats') {
        cb.read_robot_stats = true;
      } else if (b.beeportReadMode === 'logistic_contents') {
        cb.read_logistics = true;
      }
      if (b.availableLogisticSignal) {
        cb.available_logistic_output_signal = mapCapytorioSignalToFactorio(b.availableLogisticSignal);
      }
      if (b.totalLogisticSignal) {
        cb.total_logistic_output_signal = mapCapytorioSignalToFactorio(b.totalLogisticSignal);
      }
      if (b.availableConstructionSignal) {
        cb.available_construction_output_signal = mapCapytorioSignalToFactorio(
          b.availableConstructionSignal
        );
      }
      if (b.totalConstructionSignal) {
        cb.total_construction_output_signal = mapCapytorioSignalToFactorio(b.totalConstructionSignal);
      }
      if (b.readTemperature) cb.read_temperature = true;
      if (b.temperatureSignal) cb.temperature_signal = mapCapytorioSignalToFactorio(b.temperatureSignal);
      if (b.readFuel) cb.read_fuel = true;
      if (b.readResources) {
        cb.circuit_read_resources = true;
        cb.circuit_resource_read_mode = b.resourceReadMode === 'entire_patch' ? 1 : 0;
      }
    }
    if (typeof e.lampColorMode === 'number') {
      cb.color_mode = e.lampColorMode;
    }
    if (Object.keys(cb).length > 0) {
      ent.control_behavior = cb;
    }

    entities.push(ent);
  }

  // Emit 16-direction & elevated rail entries
  if (input.rails && input.rails.length > 0) {
    for (let r = 0; r < input.rails.length; r++) {
      const rail = input.rails[r];
      const fName = mapRailEntryToFactorioName(rail);
      iconCounts.set(fName, (iconCounts.get(fName) ?? 0) + 1);
      const isEastWestRamp = rail.kind === 'rail_ramp' && (rail.dir16 === 4 || rail.dir16 === 12);
      const baseInfo = FACTORIO_RAIL_PROTOTYPE_INFO[fName] ?? { width: 2, height: 2 };
      const w = isEastWestRamp ? baseInfo.height : baseInfo.width;
      const h = isEastWestRamp ? baseInfo.width : baseInfo.height;
      const ent: FactorioRawEntity = {
        entity_number: nextEntityNumber++,
        name: fName,
        position: { x: rail.dx + w * 0.5, y: rail.dz + h * 0.5 },
      };
      const normDir16 = ((Math.round(rail.dir16) % 16) + 16) % 16;
      if (normDir16 !== 0) {
        ent.direction = normDir16;
      }
      if (rail.quality && rail.quality !== 'normal') {
        ent.quality = rail.quality;
      }
      entities.push(ent);
    }
  }

  // Emit top-level Factorio 2.0 `wires`
  const wires: Array<[number, number, number, number]> = [];
  if (input.wires && input.wires.length > 0) {
    for (let wi = 0; wi < input.wires.length; wi++) {
      const w = input.wires[wi];
      const numA = entryIndexToEntityNumber.get(w.fromIndex);
      const numB = entryIndexToEntityNumber.get(w.toIndex);
      if (numA !== undefined && numB !== undefined) {
        wires.push([numA, w.fromConnector, numB, w.toConnector]);
      }
    }
  }

  // Emit Factorio 2.0 `schedules`
  const schedules: FactorioRawSchedule[] = [];
  if (input.schedules && input.schedules.length > 0) {
    for (let si = 0; si < input.schedules.length; si++) {
      const s = input.schedules[si];
      const locoNums: number[] = [];
      for (let li = 0; li < s.locomotiveIndices.length; li++) {
        const num = entryIndexToEntityNumber.get(s.locomotiveIndices[li]);
        if (num !== undefined) locoNums.push(num);
      }
      if (locoNums.length === 0) continue;
      schedules.push({
        locomotives: locoNums,
        schedule: {
          records: s.schedule.stops.map((st) => ({
            station: st.stationName,
            wait_conditions: st.waitConditions.map(encodeWaitCondition),
            ...(st.temporary ? { temporary: true } : {}),
          })),
          ...(s.groupName ? { group: s.groupName } : {}),
          ...(s.schedule.interrupts.length > 0
            ? { interrupts: s.schedule.interrupts.map(encodeInterrupt) }
            : {}),
        },
      });
    }
  }

  // Emit `tiles`
  const tiles: FactorioRawTile[] = [];
  if (input.tiles && input.tiles.length > 0) {
    for (let ti = 0; ti < input.tiles.length; ti++) {
      const t = input.tiles[ti];
      const extTile = toExternalFactorioHyphenId(t.name);
      tiles.push({ position: { x: t.dx, y: t.dz }, name: extTile });
      iconCounts.set(extTile, (iconCounts.get(extTile) ?? 0) + 1);
    }
  }

  // Emit `parameters`
  const parameters: FactorioRawParameter[] = [];
  if (input.parameters && input.parameters.length > 0) {
    for (let pi = 0; pi < input.parameters.length; pi++) {
      const p = input.parameters[pi];
      parameters.push({
        type: p.type,
        ...(p.name ? { name: p.name } : {}),
        ...(p.type === 'id' ? { id: p.id } : { number: p.number ?? p.id }),
        ...(p.qualityCondition ? { 'quality-condition': p.qualityCondition } : {}),
        ...(p.ingredientOf ? { 'ingredient-of': p.ingredientOf } : {}),
      });
    }
  }

  const topIcons = Array.from(iconCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([name], idx) => ({
      index: idx + 1,
      signal: { type: 'item', name },
    }));

  const rawBp: FactorioRawBlueprint = {
    item: 'blueprint',
    label: input.label || 'Capytorio Blueprint',
    icons: topIcons,
    entities,
    version: FACTORIO_EXPORT_VERSION,
  };
  if (wires.length > 0) rawBp.wires = wires;
  if (tiles.length > 0) rawBp.tiles = tiles;
  if (schedules.length > 0) rawBp.schedules = schedules;
  if (input.snapToGrid) {
    rawBp['snap-to-grid'] = { x: input.snapToGrid.x, y: input.snapToGrid.y };
    if (input.snapToGrid.absolute) rawBp['absolute-snapping'] = true;
    if (input.snapToGrid.offsetX !== undefined || input.snapToGrid.offsetY !== undefined) {
      rawBp['position-relative-to-grid'] = {
        x: input.snapToGrid.offsetX ?? 0,
        y: input.snapToGrid.offsetY ?? 0,
      };
    }
  }
  if (parameters.length > 0) rawBp.parameters = parameters;

  return rawBp;
}

/**
 * Substitutes Factorio 2.0 `parameter-0..9` placeholders across recipes, filters,
 * combinators, logistic chest requests, and train schedules without mutating the source blueprint.
 */
export function applyBlueprintParameters<
  T extends {
    entries: ReadonlyArray<CapytorioBlueprintEntry>;
    schedules?: ReadonlyArray<CapytorioBlueprintScheduleEntry>;
    parameters?: ReadonlyArray<CapytorioBlueprintParameterSpec>;
  }
>(source: T, values: Readonly<Record<string, string>>): T {
  const normValues = new Map<string, string>();
  for (const [k, v] of Object.entries(values)) {
    const cleanVal = v.trim();
    if (!cleanVal) continue;
    const normKey = k.trim().toLowerCase().replace(/-/g, '_');
    const normVal = cleanVal.toLowerCase().replace(/-/g, '_');
    normValues.set(normKey, normVal);
    normValues.set(k.trim().toLowerCase(), cleanVal);
  }
  if (normValues.size === 0) return source;

  // Map Factorio 2.0 `type: 'number'` placeholder numeric tokens -> user-entered replacement numbers
  const numberReplacements = new Map<number, number>();
  if (source.parameters) {
    for (let i = 0; i < source.parameters.length; i++) {
      const p = source.parameters[i];
      if (p.type !== 'number') continue;
      const rawReplacement = values[p.id]?.trim();
      if (!rawReplacement) continue;
      const parsedRep = Number(rawReplacement);
      if (!Number.isFinite(parsedRep)) continue;
      const origRaw = p.number ?? p.id;
      const parsedOrig = Number(origRaw);
      if (Number.isFinite(parsedOrig)) {
        numberReplacements.set(Math.trunc(parsedOrig), Math.trunc(parsedRep));
      }
    }
  }

  const replaceId = (id: string | null | undefined): string | undefined => {
    if (!id) return undefined;
    const hit = normValues.get(id.toLowerCase().replace(/-/g, '_'));
    return hit ?? id;
  };
  const replaceNumber = (num: number | null | undefined): number | undefined => {
    if (typeof num !== 'number' || !Number.isFinite(num)) return undefined;
    const trunc = Math.trunc(num);
    const hit = numberReplacements.get(trunc);
    return hit !== undefined ? hit : trunc;
  };
  const replaceText = (text: string): string => {
    let out = text;
    for (const [k, v] of Object.entries(values)) {
      if (!v.trim()) continue;
      out = out.split(`[${k}]`).join(v.trim()).split(k).join(v.trim());
    }
    return out;
  };
  const replaceCondition = (cond: CircuitConditionConfig): CircuitConditionConfig => ({
    ...cond,
    leftSignal: replaceId(cond.leftSignal) ?? cond.leftSignal,
    ...(cond.rightSignal ? { rightSignal: replaceId(cond.rightSignal) } : {}),
    ...(typeof cond.rightConstant === 'number'
      ? { rightConstant: replaceNumber(cond.rightConstant) ?? cond.rightConstant }
      : {}),
  });

  const entries: CapytorioBlueprintEntry[] = source.entries.map((e) => {
    const next: CapytorioBlueprintEntry = { ...e };
    if (next.recipeId) {
      const sub = replaceId(next.recipeId) as CapytorioRecipeId | undefined;
      if (sub) next.recipeId = sub;
    }
    if (next.splitterFilterItem) {
      next.splitterFilterItem = (replaceId(next.splitterFilterItem) as CapytorioItemId) ?? next.splitterFilterItem;
    }
    if (next.inserterFilters) {
      next.inserterFilters = next.inserterFilters.map((f) => (replaceId(f) as CapytorioItemId) ?? f);
    }
    if (typeof next.inserterStackLimit === 'number') {
      const rep = replaceNumber(next.inserterStackLimit);
      if (rep !== undefined) next.inserterStackLimit = Math.max(1, Math.min(16, rep));
    }
    if (typeof next.chestSlotLimit === 'number') {
      const rep = replaceNumber(next.chestSlotLimit);
      if (rep !== undefined) next.chestSlotLimit = Math.max(1, rep);
    }
    if (typeof next.stationLimit === 'number') {
      const rep = replaceNumber(next.stationLimit);
      if (rep !== undefined) next.stationLimit = Math.max(0, rep);
    }
    if (next.constantConfig) {
      next.constantConfig = {
        enabled: next.constantConfig.enabled,
        signals: next.constantConfig.signals.map((s) => ({
          signal: replaceId(s.signal) ?? s.signal,
          count: replaceNumber(s.count) ?? s.count,
        })),
      };
    }
    if (next.arithmeticConfig) {
      next.arithmeticConfig = {
        ...next.arithmeticConfig,
        leftSignal: next.arithmeticConfig.leftSignal ? replaceId(next.arithmeticConfig.leftSignal) ?? null : null,
        ...(typeof next.arithmeticConfig.leftConstant === 'number'
          ? { leftConstant: replaceNumber(next.arithmeticConfig.leftConstant) ?? next.arithmeticConfig.leftConstant }
          : {}),
        rightSignal: next.arithmeticConfig.rightSignal ? replaceId(next.arithmeticConfig.rightSignal) ?? null : null,
        ...(typeof next.arithmeticConfig.rightConstant === 'number'
          ? { rightConstant: replaceNumber(next.arithmeticConfig.rightConstant) ?? next.arithmeticConfig.rightConstant }
          : {}),
        outputSignal: replaceId(next.arithmeticConfig.outputSignal) ?? next.arithmeticConfig.outputSignal,
      };
    }
    if (next.deciderConfig) {
      next.deciderConfig = {
        conditions: next.deciderConfig.conditions.map(replaceCondition),
        outputs: next.deciderConfig.outputs.map((o) => ({
          ...o,
          signal: replaceId(o.signal) ?? o.signal,
        })),
      };
    }
    if (next.circuitBehavior) {
      next.circuitBehavior = {
        ...next.circuitBehavior,
        condition: next.circuitBehavior.condition ? replaceCondition(next.circuitBehavior.condition) : undefined,
      };
    }
    if (next.logisticConfig) {
      next.logisticConfig = {
        ...next.logisticConfig,
        ...(next.logisticConfig.storageFilter
          ? { storageFilter: (replaceId(next.logisticConfig.storageFilter) as CapytorioItemId) ?? next.logisticConfig.storageFilter }
          : {}),
        requests: next.logisticConfig.requests?.map((r) => ({
          ...r,
          item: (replaceId(r.item) as CapytorioItemId) ?? r.item,
          count: Math.max(1, replaceNumber(r.count) ?? r.count),
        })),
      };
    }
    if (next.stationName) {
      next.stationName = replaceText(next.stationName);
    }
    if (next.displayPanelConfig) {
      next.displayPanelConfig = {
        ...next.displayPanelConfig,
        ...(next.displayPanelConfig.iconItemId
          ? { iconItemId: replaceId(next.displayPanelConfig.iconItemId) }
          : {}),
        ...(next.displayPanelConfig.label ? { label: replaceText(next.displayPanelConfig.label) } : {}),
        rules: next.displayPanelConfig.rules?.map((r) => ({
          condition: replaceCondition(r.condition),
          ...(r.iconItemId ? { iconItemId: replaceId(r.iconItemId) } : {}),
          ...(r.label ? { label: replaceText(r.label) } : {}),
        })),
      };
    }
    return next;
  });

  const schedules = source.schedules?.map((s) => ({
    ...s,
    groupName: s.groupName ? replaceText(s.groupName) : s.groupName,
    schedule: {
      stops: s.schedule.stops.map((st) => ({
        ...st,
        stationName: replaceText(st.stationName),
        waitConditions: st.waitConditions.map((wc) => ({
          ...wc,
          ...(wc.itemId ? { itemId: (replaceId(wc.itemId) as CapytorioItemId) ?? wc.itemId } : {}),
          ...(wc.fluidId ? { fluidId: (replaceId(wc.fluidId) as CapytorioFluidId) ?? wc.fluidId } : {}),
          ...(wc.signalId ? { signalId: replaceId(wc.signalId) ?? wc.signalId } : {}),
        })),
      })),
      interrupts: s.schedule.interrupts.map((ir) => ({
        ...ir,
        targetStationPattern: replaceText(ir.targetStationPattern),
        waitConditions: ir.waitConditions.map((wc) => ({ ...wc })),
      })),
    },
  }));

  return {
    ...source,
    entries,
    ...(schedules ? { schedules } : {}),
  };
}

/**
 * Encodes a single Capytorio blueprint into a genuine Factorio 2.0/2.1 `0e...` compressed string.
 */
export async function encodeFactorioBlueprintString(
  input: FactorioBlueprintEncodeInput
): Promise<string> {
  const payload: FactorioRootPayload = {
    blueprint: buildFactorioBlueprintPayload(input),
  };
  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
  const compressed = await deflateZlib(jsonBytes);
  return '0' + bytesToBase64(compressed);
}

function buildNestedBookFromTree(
  tree: CapytorioBlueprintBookTreeNode,
  blueprints: ReadonlyArray<FactorioBlueprintEncodeInput>
): FactorioRawBlueprintBook {
  const children: NonNullable<FactorioRawBlueprintBook['blueprints']> = [];
  for (let i = 0; i < tree.children.length; i++) {
    const ch = tree.children[i];
    if (ch.book) {
      children.push({
        index: ch.index,
        blueprint_book: buildNestedBookFromTree(ch.book, blueprints),
      });
    } else if (typeof ch.blueprintIndex === 'number' && blueprints[ch.blueprintIndex]) {
      children.push({
        index: ch.index,
        blueprint: buildFactorioBlueprintPayload(blueprints[ch.blueprintIndex]),
      });
    }
  }
  return {
    item: 'blueprint-book',
    label: tree.label,
    active_index: tree.activeIndex ?? 0,
    version: FACTORIO_EXPORT_VERSION,
    blueprints: children,
  };
}

function buildBookFromPaths(
  blueprints: ReadonlyArray<FactorioBlueprintEncodeInput>,
  bookLabel: string
): FactorioRawBlueprintBook {
  const root: FactorioRawBlueprintBook = {
    item: 'blueprint-book',
    label: bookLabel,
    active_index: 0,
    version: FACTORIO_EXPORT_VERSION,
    blueprints: [],
  };
  const subBookCache = new Map<string, FactorioRawBlueprintBook>();

  for (let i = 0; i < blueprints.length; i++) {
    const bp = blueprints[i];
    const pathSegs = bp.bookPath && bp.bookPath.length > 0 ? bp.bookPath : [];
    let parentBook = root;
    let pathKey = '';
    for (let p = 0; p < pathSegs.length; p++) {
      const seg = pathSegs[p];
      pathKey = pathKey ? `${pathKey}/${seg}` : seg;
      let existingSub = subBookCache.get(pathKey);
      if (!existingSub) {
        existingSub = {
          item: 'blueprint-book',
          label: seg,
          active_index: 0,
          version: FACTORIO_EXPORT_VERSION,
          blueprints: [],
        };
        subBookCache.set(pathKey, existingSub);
        parentBook.blueprints!.push({
          index: parentBook.blueprints!.length,
          blueprint_book: existingSub,
        });
      }
      parentBook = existingSub;
    }
    // Strip redundant folder prefix when nesting back into sub-books
    const prefix = pathSegs.length > 0 ? `${pathSegs.join(' / ')} / ` : '';
    const cleanLabel =
      prefix && bp.label.startsWith(prefix) ? bp.label.slice(prefix.length) : bp.label;
    parentBook.blueprints!.push({
      index: parentBook.blueprints!.length,
      blueprint: buildFactorioBlueprintPayload({ ...bp, label: cleanLabel }),
    });
  }
  return root;
}

/**
 * Encodes multiple Capytorio blueprints into a genuine Factorio 2.0/2.1 `0e...` `blueprint_book` string.
 * Reconstructs nested `blueprint_book` hierarchies automatically when `bookTree` or `bookPath` metadata is present.
 */
export async function encodeFactorioBlueprintBookString(
  blueprints: ReadonlyArray<FactorioBlueprintEncodeInput>,
  bookLabel: string = 'Capytorio Blueprint Book',
  bookTree?: CapytorioBlueprintBookTreeNode
): Promise<string> {
  const bookPayload = bookTree
    ? buildNestedBookFromTree(bookTree, blueprints)
    : buildBookFromPaths(blueprints, bookLabel);
  const payload: FactorioRootPayload = {
    blueprint_book: bookPayload,
  };
  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
  const compressed = await deflateZlib(jsonBytes);
  return '0' + bytesToBase64(compressed);
}

interface AbsoluteSampleEntry {
  gx: number;
  gz: number;
  toolId: string;
  baseType: CapytorioMachineType;
  dir: CapytorioDirection;
  recipeId?: CapytorioRecipeId;
  chestSlotLimit?: number;
}

const SAMPLE_STARTER_MALL_ABSOLUTE: readonly AbsoluteSampleEntry[] = [
  // 1. NW Iron Mining & Smelting (covers iron_ore around -5.5, -5.5)
  { gx: -8, gz: -7, toolId: 'electric_mining_drill', baseType: 'drill', dir: 2 },
  { gx: -5, gz: -7, toolId: 'electric_mining_drill', baseType: 'drill', dir: 2 },
  { gx: -7, gz: -4, toolId: 'stone_furnace', baseType: 'furnace', dir: 2 },
  { gx: -4, gz: -4, toolId: 'stone_furnace', baseType: 'furnace', dir: 2 },

  // Iron Plate Main Bus: (-7,-2) -> (-3,-2) -> down (-3,2) -> 2x1 Splitter at (-2,2)
  { gx: -7, gz: -2, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: -6, gz: -2, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: -5, gz: -2, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: -4, gz: -2, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: -3, gz: -2, toolId: 'transport_belt', baseType: 'belt', dir: 2 },
  { gx: -3, gz: -1, toolId: 'transport_belt', baseType: 'belt', dir: 2 },
  { gx: -3, gz: 0, toolId: 'transport_belt', baseType: 'belt', dir: 2 },
  { gx: -3, gz: 1, toolId: 'transport_belt', baseType: 'belt', dir: 2 },
  { gx: -3, gz: 2, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: -2, gz: 2, toolId: 'splitter', baseType: 'splitter', dir: 1 },

  // Upper Iron Branch (gz=2)
  { gx: -1, gz: 2, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: 0, gz: 2, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: 1, gz: 2, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: 2, gz: 2, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: 3, gz: 2, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: 4, gz: 2, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: 5, gz: 2, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: 6, gz: 2, toolId: 'splitter', baseType: 'splitter', dir: 1 },
  { gx: 7, gz: 2, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: 7, gz: 3, toolId: 'transport_belt', baseType: 'belt', dir: 1 },

  // Lower Iron Branch (gz=3)
  { gx: -1, gz: 3, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: 0, gz: 3, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: 1, gz: 3, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: 2, gz: 3, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: 3, gz: 3, toolId: 'transport_belt', baseType: 'belt', dir: 1 },

  // 2. NE Copper Mining & Smelting
  { gx: 3, gz: -8, toolId: 'electric_mining_drill', baseType: 'drill', dir: 2 },
  { gx: 6, gz: -8, toolId: 'electric_mining_drill', baseType: 'drill', dir: 2 },
  { gx: 4, gz: -5, toolId: 'stone_furnace', baseType: 'furnace', dir: 2 },
  { gx: 7, gz: -5, toolId: 'stone_furnace', baseType: 'furnace', dir: 2 },

  // Copper Plate Feed Line
  { gx: 7, gz: -3, toolId: 'transport_belt', baseType: 'belt', dir: 3 },
  { gx: 6, gz: -3, toolId: 'transport_belt', baseType: 'belt', dir: 3 },
  { gx: 5, gz: -3, toolId: 'transport_belt', baseType: 'belt', dir: 3 },
  { gx: 4, gz: -3, toolId: 'transport_belt', baseType: 'belt', dir: 3 },
  { gx: 3, gz: -3, toolId: 'transport_belt', baseType: 'belt', dir: 3 },

  // 3. Electronic Circuit Production Cell
  { gx: 3, gz: -2, toolId: 'inserter', baseType: 'inserter', dir: 2 },
  { gx: 4, gz: -2, toolId: 'inserter', baseType: 'inserter', dir: 2 },
  { gx: 2, gz: -1, toolId: 'assembling_machine_1', baseType: 'assembler', dir: 1, recipeId: 'copper_cable' },
  { gx: 5, gz: -1, toolId: 'fast_inserter', baseType: 'inserter', dir: 1 },
  { gx: 5, gz: 0, toolId: 'fast_inserter', baseType: 'inserter', dir: 1 },
  { gx: 6, gz: -2, toolId: 'assembling_machine_1', baseType: 'assembler', dir: 1, recipeId: 'electronic_circuit' },
  { gx: 7, gz: 1, toolId: 'inserter', baseType: 'inserter', dir: 0 },

  // Electronic Circuit output line
  { gx: 9, gz: -1, toolId: 'inserter', baseType: 'inserter', dir: 1 },
  { gx: 10, gz: -1, toolId: 'transport_belt', baseType: 'belt', dir: 2 },
  { gx: 10, gz: 0, toolId: 'transport_belt', baseType: 'belt', dir: 2 },
  { gx: 10, gz: 1, toolId: 'transport_belt', baseType: 'belt', dir: 2 },
  { gx: 10, gz: 2, toolId: 'transport_belt', baseType: 'belt', dir: 2 },
  { gx: 10, gz: 3, toolId: 'transport_belt', baseType: 'belt', dir: 2 },
  { gx: 10, gz: 4, toolId: 'transport_belt', baseType: 'belt', dir: 2 },
  { gx: 10, gz: 5, toolId: 'splitter', baseType: 'splitter', dir: 2 },
  { gx: 10, gz: 6, toolId: 'transport_belt', baseType: 'belt', dir: 2 },
  { gx: 11, gz: 6, toolId: 'transport_belt', baseType: 'belt', dir: 2 },
  { gx: 11, gz: 7, toolId: 'iron_chest', baseType: 'chest', dir: 0, chestSlotLimit: 4 },

  // 4. Starter Mall Lower Row
  { gx: -1, gz: 4, toolId: 'inserter', baseType: 'inserter', dir: 2 },
  { gx: 3, gz: 4, toolId: 'inserter', baseType: 'inserter', dir: 2 },
  { gx: 7, gz: 4, toolId: 'inserter', baseType: 'inserter', dir: 2 },
  { gx: -4, gz: 6, toolId: 'iron_chest', baseType: 'chest', dir: 0, chestSlotLimit: 4 },
  { gx: -3, gz: 6, toolId: 'inserter', baseType: 'inserter', dir: 3 },
  { gx: -2, gz: 5, toolId: 'assembling_machine_1', baseType: 'assembler', dir: 3, recipeId: 'transport_belt' },
  { gx: 1, gz: 6, toolId: 'inserter', baseType: 'inserter', dir: 3 },
  { gx: 2, gz: 5, toolId: 'assembling_machine_1', baseType: 'assembler', dir: 1, recipeId: 'iron_gear_wheel' },
  { gx: 5, gz: 6, toolId: 'inserter', baseType: 'inserter', dir: 1 },
  { gx: 6, gz: 5, toolId: 'assembling_machine_1', baseType: 'assembler', dir: 2, recipeId: 'inserter' },
  { gx: 9, gz: 6, toolId: 'inserter', baseType: 'inserter', dir: 3 },
  { gx: 7, gz: 8, toolId: 'inserter', baseType: 'inserter', dir: 2 },
  { gx: 7, gz: 9, toolId: 'iron_chest', baseType: 'chest', dir: 0, chestSlotLimit: 4 },

  // 5. SW Coal Power Plant
  { gx: -8, gz: 4, toolId: 'electric_mining_drill', baseType: 'drill', dir: 2 },
  { gx: -7, gz: 7, toolId: 'transport_belt', baseType: 'belt', dir: 2 },
  { gx: -7, gz: 8, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: -6, gz: 8, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: -5, gz: 8, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: -4, gz: 8, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: -3, gz: 8, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: -2, gz: 8, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: -1, gz: 8, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: 0, gz: 8, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: 1, gz: 8, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: 2, gz: 8, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: 3, gz: 8, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: 4, gz: 8, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: 5, gz: 8, toolId: 'transport_belt', baseType: 'belt', dir: 1 },
  { gx: -4, gz: 9, toolId: 'inserter', baseType: 'inserter', dir: 2 },
  { gx: -3, gz: 9, toolId: 'small_electric_pole', baseType: 'chest', dir: 0 },
  { gx: -1, gz: 9, toolId: 'inserter', baseType: 'inserter', dir: 2 },
  { gx: 2, gz: 9, toolId: 'inserter', baseType: 'inserter', dir: 2 },
  { gx: 3, gz: 9, toolId: 'small_electric_pole', baseType: 'chest', dir: 0 },
  { gx: 5, gz: 9, toolId: 'inserter', baseType: 'inserter', dir: 2 },
  { gx: -5, gz: 10, toolId: 'steam_engine', baseType: 'generator', dir: 2 },
  { gx: -2, gz: 10, toolId: 'steam_engine', baseType: 'generator', dir: 2 },
  { gx: 1, gz: 10, toolId: 'steam_engine', baseType: 'generator', dir: 2 },
  { gx: 4, gz: 10, toolId: 'steam_engine', baseType: 'generator', dir: 2 },
];

export function createSampleStarterMallBlueprint(): CapytorioSavedBlueprint {
  let maxX = 0;
  let maxZ = 0;
  const entries: CapytorioBlueprintEntry[] = SAMPLE_STARTER_MALL_ABSOLUTE.map((item) => {
    const dx = item.gx - SAMPLE_STARTER_MALL_ORIGIN_GX;
    const dz = item.gz - SAMPLE_STARTER_MALL_ORIGIN_GZ;
    const fp = getCapytorioFootprint(item.baseType, item.toolId, item.dir);
    if (dx + fp.width > maxX) maxX = dx + fp.width;
    if (dz + fp.height > maxZ) maxZ = dz + fp.height;
    const bpEntry: CapytorioBlueprintEntry = {
      dx,
      dz,
      toolId: item.toolId,
      baseType: item.baseType,
      dir: item.dir,
    };
    if (item.recipeId) bpEntry.recipeId = item.recipeId;
    if (item.chestSlotLimit) bpEntry.chestSlotLimit = item.chestSlotLimit;
    return bpEntry;
  });

  return {
    id: SAMPLE_STARTER_MALL_BLUEPRINT_ID,
    label: 'Starter Mall · Belts, Inserters & Circuits',
    sourceMode: 'preset',
    createdAt: 0,
    width: maxX,
    height: maxZ,
    entries,
  };
}

export function getSampleStarterMallAbsoluteEntries(): readonly AbsoluteSampleEntry[] {
  return SAMPLE_STARTER_MALL_ABSOLUTE;
}
