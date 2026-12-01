/**
 * Factorio Space Age inspired catalog for the Capytorio 3D Factory Minigame.
 * Recipes and technologies are loaded directly from Factorio `data:extend` .lua files
 * (`./data/capytorio/recipe.lua` & `./data/capytorio/technology.lua`), enabling external
 * editing and procedural item generation without duplicating data in TypeScript.
 */

import {
  DEFAULT_RECIPE_LUA_SOURCE,
  DEFAULT_TECH_LUA_SOURCE,
} from './capytorioLuaDefaults';
import {
  CAPYTORIO_ITEM_SHAPES,
  CURATED_CAPYTORIO_ITEMS,
  createProceduralItemMeta,
  parseCapytorioLuaCatalog,
  resolveCapytorioItemShape,
  type CapytorioItemShape,
} from './CapytorioLuaParser';

export { CAPYTORIO_ITEM_SHAPES, resolveCapytorioItemShape, type CapytorioItemShape };

export type CapytorioItemId = string;

export type CapytorioMachineType =
  | 'drill'
  | 'belt'
  | 'inserter'
  | 'furnace'
  | 'assembler'
  | 'generator'
  | 'lab'
  | 'splitter'
  | 'tunnel'
  | 'chest';

export type CapytorioDirection = 0 | 1 | 2 | 3; // 0: North (-Z), 1: East (+X), 2: South (+Z), 3: West (-X)

export const CAPYTORIO_WORLD_ORIGIN_X = 1200;
export const CAPYTORIO_WORLD_ORIGIN_Z = 0;
export const CAPYTORIO_TILE_SIZE = 2.5;
export const CAPYTORIO_CHUNK_SIZE = 16;

export interface CapytorioItemMeta {
  id: CapytorioItemId;
  name: string;
  shortName: string;
  category:
    | 'ore'
    | 'plate'
    | 'logistics'
    | 'production'
    | 'intermediate'
    | 'combat'
    | 'science'
    | 'rocket';
  shape?: CapytorioItemShape;
  isFluid?: boolean;
  colorHex: number;
  cssColor: string;
}

export const CAPYTORIO_FLUID_IDS = [
  'water',
  'steam',
  'crude_oil',
  'heavy_oil',
  'light_oil',
  'petroleum_gas',
  'lubricant',
  'sulfuric_acid',
] as const;

export type CapytorioFluidId = (typeof CAPYTORIO_FLUID_IDS)[number];

export interface CapytorioFluidSpec {
  id: CapytorioFluidId;
  name: string;
  shortName: string;
  defaultTemperature: number;
  maxTemperature: number;
  colorHex: number;
  cssColor: string;
}

export const CAPYTORIO_FLUID_SPECS: Readonly<Record<CapytorioFluidId, CapytorioFluidSpec>> = {
  water: {
    id: 'water',
    name: 'Water',
    shortName: 'Water',
    defaultTemperature: 15,
    maxTemperature: 100,
    colorHex: 0x0088cc,
    cssColor: '#0088cc',
  },
  steam: {
    id: 'steam',
    name: 'Steam',
    shortName: 'Steam',
    defaultTemperature: 165,
    maxTemperature: 500,
    colorHex: 0xe2e8f0,
    cssColor: '#e2e8f0',
  },
  crude_oil: {
    id: 'crude_oil',
    name: 'Crude oil',
    shortName: 'Crude oil',
    defaultTemperature: 25,
    maxTemperature: 100,
    colorHex: 0x1e1b24,
    cssColor: '#4c1d95',
  },
  heavy_oil: {
    id: 'heavy_oil',
    name: 'Heavy oil',
    shortName: 'Heavy oil',
    defaultTemperature: 25,
    maxTemperature: 100,
    colorHex: 0xb45309,
    cssColor: '#b45309',
  },
  light_oil: {
    id: 'light_oil',
    name: 'Light oil',
    shortName: 'Light oil',
    defaultTemperature: 25,
    maxTemperature: 100,
    colorHex: 0xd97706,
    cssColor: '#d97706',
  },
  petroleum_gas: {
    id: 'petroleum_gas',
    name: 'Petroleum gas',
    shortName: 'Petrol gas',
    defaultTemperature: 25,
    maxTemperature: 100,
    colorHex: 0x9333ea,
    cssColor: '#9333ea',
  },
  lubricant: {
    id: 'lubricant',
    name: 'Lubricant',
    shortName: 'Lubricant',
    defaultTemperature: 25,
    maxTemperature: 100,
    colorHex: 0x16a34a,
    cssColor: '#16a34a',
  },
  sulfuric_acid: {
    id: 'sulfuric_acid',
    name: 'Sulfuric acid',
    shortName: 'Sulf acid',
    defaultTemperature: 25,
    maxTemperature: 100,
    colorHex: 0xeab308,
    cssColor: '#eab308',
  },
};

export function isCapytorioFluidId(id: string | null | undefined): id is CapytorioFluidId {
  return Boolean(id && Object.prototype.hasOwnProperty.call(CAPYTORIO_FLUID_SPECS, id));
}

export function getCapytorioFluidSpec(id: string | null | undefined): CapytorioFluidSpec | null {
  return isCapytorioFluidId(id) ? CAPYTORIO_FLUID_SPECS[id] : null;
}

export const CAPYTORIO_UNDERGROUND_PIPE_MAX_SPAN = 10; // Center-to-center max distance (9-tile gap)
export const CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN: Readonly<Record<string, number>> = {
  underground_belt: 5,
  fast_underground_belt: 7,
  express_underground_belt: 9,
};

export interface CapytorioPlaceableMapping {
  baseType: CapytorioMachineType;
  tierMult: number;
  tintHex?: number;
}

export const CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE: Record<string, CapytorioPlaceableMapping> = {
  burner_mining_drill: { baseType: 'drill', tierMult: 0.75, tintHex: 0x78716c },
  electric_mining_drill: { baseType: 'drill', tierMult: 1.25, tintHex: 0x0ea5e9 },
  pumpjack: { baseType: 'drill', tierMult: 1.4, tintHex: 0x334155 },
  offshore_pump: { baseType: 'drill', tierMult: 1.0, tintHex: 0x0284c7 },
  transport_belt: { baseType: 'belt', tierMult: 1.0, tintHex: 0xfacc15 },
  fast_transport_belt: { baseType: 'belt', tierMult: 2.0, tintHex: 0xef4444 },
  express_transport_belt: { baseType: 'belt', tierMult: 3.0, tintHex: 0x06b6d4 },
  underground_belt: { baseType: 'tunnel', tierMult: 1.0, tintHex: 0xeab308 },
  fast_underground_belt: { baseType: 'tunnel', tierMult: 2.0, tintHex: 0xef4444 },
  express_underground_belt: { baseType: 'tunnel', tierMult: 3.0, tintHex: 0x06b6d4 },
  splitter: { baseType: 'splitter', tierMult: 1.0, tintHex: 0xeab308 },
  fast_splitter: { baseType: 'splitter', tierMult: 2.0, tintHex: 0xef4444 },
  express_splitter: { baseType: 'splitter', tierMult: 3.0, tintHex: 0x06b6d4 },
  burner_inserter: { baseType: 'inserter', tierMult: 0.75, tintHex: 0x78716c },
  inserter: { baseType: 'inserter', tierMult: 1.0, tintHex: 0xf59e0b },
  long_handed_inserter: { baseType: 'inserter', tierMult: 1.25, tintHex: 0xef4444 },
  fast_inserter: { baseType: 'inserter', tierMult: 2.0, tintHex: 0x3b82f6 },
  bulk_inserter: { baseType: 'inserter', tierMult: 3.0, tintHex: 0x22c55e },
  wooden_chest: { baseType: 'chest', tierMult: 1.0, tintHex: 0xb45309 },
  iron_chest: { baseType: 'chest', tierMult: 1.5, tintHex: 0x94a3b8 },
  steel_chest: { baseType: 'chest', tierMult: 2.0, tintHex: 0x475569 },
  passive_provider_chest: { baseType: 'chest', tierMult: 2.5, tintHex: 0xef4444 },
  requester_chest: { baseType: 'chest', tierMult: 2.5, tintHex: 0x3b82f6 },
  stone_furnace: { baseType: 'furnace', tierMult: 1.0, tintHex: 0x78716c },
  steel_furnace: { baseType: 'furnace', tierMult: 2.0, tintHex: 0x64748b },
  electric_furnace: { baseType: 'furnace', tierMult: 2.0, tintHex: 0xf97316 },
  assembling_machine_1: { baseType: 'assembler', tierMult: 1.0, tintHex: 0x60a5fa },
  assembling_machine_2: { baseType: 'assembler', tierMult: 1.5, tintHex: 0x3b82f6 },
  assembling_machine_3: { baseType: 'assembler', tierMult: 2.5, tintHex: 0xeab308 },
  boiler: { baseType: 'generator', tierMult: 0.8, tintHex: 0x64748b },
  steam_engine: { baseType: 'generator', tierMult: 1.0, tintHex: 0xef4444 },
  steam_turbine: { baseType: 'generator', tierMult: 2.0, tintHex: 0xf59e0b },
  solar_panel: { baseType: 'generator', tierMult: 1.25, tintHex: 0x1d4ed8 },
  accumulator: { baseType: 'generator', tierMult: 1.0, tintHex: 0x0ea5e9 },
  nuclear_reactor: { baseType: 'generator', tierMult: 4.0, tintHex: 0x22c55e },
  lab: { baseType: 'lab', tierMult: 1.0, tintHex: 0xa855f7 },
  beacon: { baseType: 'lab', tierMult: 1.5, tintHex: 0x38bdf8 },
  radar: { baseType: 'lab', tierMult: 1.0, tintHex: 0x64748b },
  small_electric_pole: { baseType: 'chest', tierMult: 1.0, tintHex: 0x92400e },
  medium_electric_pole: { baseType: 'chest', tierMult: 1.2, tintHex: 0x64748b },
  big_electric_pole: { baseType: 'chest', tierMult: 1.4, tintHex: 0x475569 },
  substation: { baseType: 'chest', tierMult: 1.8, tintHex: 0x0ea5e9 },
  stone_wall: { baseType: 'chest', tierMult: 1.0, tintHex: 0xa8a29e },
  gate: { baseType: 'chest', tierMult: 1.0, tintHex: 0x94a3b8 },
  gun_turret: { baseType: 'inserter', tierMult: 1.5, tintHex: 0xf97316 },
  laser_turret: { baseType: 'inserter', tierMult: 2.0, tintHex: 0xef4444 },
  rocket_silo: { baseType: 'assembler', tierMult: 2.0, tintHex: 0xf59e0b },
  // Fluids & Chemical Processing
  pipe: { baseType: 'chest', tierMult: 1.0, tintHex: 0x94a3b8 },
  pipe_to_ground: { baseType: 'chest', tierMult: 1.0, tintHex: 0x64748b },
  pump: { baseType: 'chest', tierMult: 1.5, tintHex: 0x0ea5e9 },
  storage_tank: { baseType: 'chest', tierMult: 1.5, tintHex: 0x0284c7 },
  oil_refinery: { baseType: 'assembler', tierMult: 2.0, tintHex: 0x334155 },
  chemical_plant: { baseType: 'assembler', tierMult: 1.8, tintHex: 0x06b6d4 },
  centrifuge: { baseType: 'assembler', tierMult: 2.2, tintHex: 0x22c55e },
  // Rail & Trains
  rail: { baseType: 'chest', tierMult: 1.0, tintHex: 0x78716c },
  train_stop: { baseType: 'chest', tierMult: 1.2, tintHex: 0xef4444 },
  locomotive: { baseType: 'chest', tierMult: 2.5, tintHex: 0xdc2626 },
  cargo_wagon: { baseType: 'chest', tierMult: 2.0, tintHex: 0xf59e0b },
  // Robotics
  roboport: { baseType: 'chest', tierMult: 2.0, tintHex: 0x3b82f6 },
};

export interface CapytorioFootprint {
  /** Tile span along X (+East) */
  width: number;
  /** Tile span along Z (+South) */
  height: number;
}

export const CAPYTORIO_CHEST_SLOTS = 12;
/** Default Factorio stack size for plates, belts, pipes, and custom items inside storage chests (player pocket remains unlimited). */
export const CAPYTORIO_CHEST_ITEMS_PER_SLOT = 100;
export const CAPYTORIO_CHEST_MAX_ITEMS = CAPYTORIO_CHEST_SLOTS * CAPYTORIO_CHEST_ITEMS_PER_SLOT;

/**
 * Authentic Factorio 2.1.25 per-item stack sizes used strictly inside storage chests.
 * Player pocket inventory remains unlimited.
 */
export const CAPYTORIO_ITEM_STACK_SIZES: Readonly<Partial<Record<CapytorioItemId, number>>> = {
  // Raw ores, fuels & stone
  iron_ore: 50,
  copper_ore: 50,
  coal: 50,
  stone: 50,
  uranium_ore: 50,
  wood: 100,
  solid_fuel: 50,
  rocket_fuel: 10,
  nuclear_fuel: 1,

  // Plates, bricks, intermediates
  iron_plate: 100,
  copper_plate: 100,
  steel_plate: 100,
  stone_brick: 100,
  iron_gear_wheel: 100,
  iron_stick: 100,
  copper_cable: 200,
  electronic_circuit: 200,
  advanced_circuit: 200,
  processing_unit: 100,
  plastic_bar: 100,
  sulfur: 50,
  battery: 200,
  explosives: 50,
  engine_unit: 50,
  electric_engine_unit: 50,
  flying_robot_frame: 50,
  low_density_structure: 50,
  rocket_control_unit: 10,
  uranium_235: 100,
  uranium_238: 100,
  uranium_fuel_cell: 50,
  depleted_uranium_fuel_cell: 50,
  barrel: 10,
  concrete: 100,
  refined_concrete: 100,
  landfill: 100,

  // Logistics
  wooden_chest: 50,
  iron_chest: 50,
  steel_chest: 50,
  transport_belt: 100,
  fast_transport_belt: 100,
  express_transport_belt: 100,
  underground_belt: 50,
  fast_underground_belt: 50,
  express_underground_belt: 50,
  splitter: 50,
  fast_splitter: 50,
  express_splitter: 50,
  burner_inserter: 50,
  inserter: 50,
  long_handed_inserter: 50,
  fast_inserter: 50,
  bulk_inserter: 50,
  small_electric_pole: 50,
  medium_electric_pole: 50,
  big_electric_pole: 50,
  substation: 50,
  pipe: 100,
  pipe_to_ground: 50,
  pump: 50,
  storage_tank: 50,
  rail: 100,
  train_stop: 10,
  rail_signal: 50,
  rail_chain_signal: 50,
  locomotive: 5,
  cargo_wagon: 5,
  fluid_wagon: 5,
  construction_robot: 50,
  logistic_robot: 50,
  roboport: 10,
  small_lamp: 50,

  // Production & Power
  boiler: 50,
  steam_engine: 10,
  steam_turbine: 10,
  offshore_pump: 20,
  pumpjack: 20,
  stone_furnace: 50,
  steel_furnace: 50,
  electric_furnace: 50,
  burner_mining_drill: 50,
  electric_mining_drill: 50,
  assembling_machine_1: 50,
  assembling_machine_2: 50,
  assembling_machine_3: 50,
  oil_refinery: 10,
  chemical_plant: 10,
  centrifuge: 50,
  solar_panel: 50,
  accumulator: 50,
  nuclear_reactor: 10,
  heat_exchanger: 50,
  heat_pipe: 50,
  lab: 10,
  beacon: 10,
  rocket_silo: 1,
  repair_pack: 100,

  // Modules
  speed_module: 50,
  speed_module_2: 50,
  speed_module_3: 50,
  efficiency_module: 50,
  efficiency_module_2: 50,
  efficiency_module_3: 50,
  productivity_module: 50,
  productivity_module_2: 50,
  productivity_module_3: 50,

  // Combat & Science
  stone_wall: 100,
  gate: 50,
  radar: 50,
  gun_turret: 50,
  laser_turret: 50,
  firearm_magazine: 100,
  piercing_rounds_magazine: 100,
  grenade: 100,
  automation_science_pack: 200,
  logistic_science_pack: 200,
  military_science_pack: 200,
  chemical_science_pack: 200,
  production_science_pack: 200,
  utility_science_pack: 200,
  space_science_pack: 2000,
};

/**
 * Returns the authentic Factorio 2.1.25 chest stack size for `itemId` (default 100).
 * Used only for chest storage slots; player pocket inventory stays unlimited.
 */
export function getCapytorioItemStackSize(itemId: CapytorioItemId): number {
  const configured = CAPYTORIO_ITEM_STACK_SIZES[itemId];
  return typeof configured === 'number' && configured >= 1
    ? configured
    : CAPYTORIO_CHEST_ITEMS_PER_SLOT;
}

/**
 * Returns true if adding `addCount` units of `itemId` fits within the chest's active
 * (unlocked) Factorio slot count, honoring authentic per-item stack sizes.
 */
export function canChestAcceptItem(
  buffer: Partial<Record<CapytorioItemId, number>>,
  itemId: CapytorioItemId,
  addCount: number = 1,
  slotLimit?: number | null,
  totalSlots: number = CAPYTORIO_CHEST_SLOTS
): boolean {
  const safeSlots = Math.max(1, Math.floor(totalSlots));
  const activeLimit =
    typeof slotLimit === 'number' && Number.isFinite(slotLimit)
      ? Math.max(1, Math.min(safeSlots, Math.round(slotLimit)))
      : safeSlots;
  const qtyToAdd = Math.max(1, Math.floor(addCount));

  let slotsNeeded = 0;
  let seenTarget = false;
  for (const [rawId, rawQty] of Object.entries(buffer) as Array<[CapytorioItemId, number | undefined]>) {
    const baseQty = Math.max(0, Math.floor(rawQty ?? 0));
    const finalQty = rawId === itemId ? baseQty + qtyToAdd : baseQty;
    if (rawId === itemId) seenTarget = true;
    if (finalQty <= 0) continue;
    slotsNeeded += Math.ceil(finalQty / getCapytorioItemStackSize(rawId));
  }
  if (!seenTarget) {
    slotsNeeded += Math.ceil(qtyToAdd / getCapytorioItemStackSize(itemId));
  }
  return slotsNeeded <= activeLimit;
}

/**
 * Computes the effective total item capacity of a storage chest for HUD display
 * based on its active slot limit and stored item stack sizes (defaults to 100/slot when empty).
 */
export function computeEffectiveChestItemCapacity(
  buffer: Partial<Record<CapytorioItemId, number>>,
  slotLimit?: number | null,
  totalSlots: number = CAPYTORIO_CHEST_SLOTS
): number {
  const safeSlots = Math.max(1, Math.floor(totalSlots));
  const activeLimit =
    typeof slotLimit === 'number' && Number.isFinite(slotLimit)
      ? Math.max(1, Math.min(safeSlots, Math.round(slotLimit)))
      : safeSlots;

  let usedSlots = 0;
  let usedCapacity = 0;
  let dominantStack = CAPYTORIO_CHEST_ITEMS_PER_SLOT;
  let dominantQty = 0;

  for (const [rawId, rawQty] of Object.entries(buffer) as Array<[CapytorioItemId, number | undefined]>) {
    const qty = Math.max(0, Math.floor(rawQty ?? 0));
    if (qty <= 0) continue;
    const stack = getCapytorioItemStackSize(rawId);
    const s = Math.ceil(qty / stack);
    usedSlots += s;
    usedCapacity += s * stack;
    if (qty > dominantQty) {
      dominantQty = qty;
      dominantStack = stack;
    }
  }

  const remainingSlots = Math.max(0, activeLimit - usedSlots);
  return usedCapacity + remainingSlots * dominantStack;
}

export interface CapytorioChestSlotCell {
  slotNum: number;
  itemId: CapytorioItemId | null;
  count: number;
  locked: boolean;
}

/**
 * Packs a storage chest's item buffer into fixed Factorio-style slots using each item's
 * authentic Factorio stack size (e.g. 100 for iron plates, 50 for ore/coal, 200 for circuits)
 * and marks slots past `slotLimit` as red-bar locked. Any overflow past `totalSlots` merges
 * into the last matching slot (or final slot) so stored items are never visually hidden.
 */
export function buildChestStorageSlots(
  buffer: Partial<Record<CapytorioItemId, number>>,
  slotLimit?: number | null,
  totalSlots: number = CAPYTORIO_CHEST_SLOTS,
  itemsPerSlotOverride?: number
): CapytorioChestSlotCell[] {
  const safeSlots = Math.max(1, Math.floor(totalSlots));
  const overrideStack =
    typeof itemsPerSlotOverride === 'number' && Number.isFinite(itemsPerSlotOverride)
      ? Math.max(1, Math.floor(itemsPerSlotOverride))
      : null;
  const activeLimit =
    typeof slotLimit === 'number' && Number.isFinite(slotLimit)
      ? Math.max(1, Math.min(safeSlots, Math.round(slotLimit)))
      : safeSlots;

  const cells: CapytorioChestSlotCell[] = [];
  for (let i = 0; i < safeSlots; i++) {
    cells.push({
      slotNum: i + 1,
      itemId: null,
      count: 0,
      locked: i + 1 > activeLimit,
    });
  }

  let cursor = 0;
  for (const [rawId, rawQty] of Object.entries(buffer) as Array<[CapytorioItemId, number | undefined]>) {
    let rem = Math.floor(rawQty ?? 0);
    if (rem <= 0) continue;
    const itemStackSize = overrideStack ?? getCapytorioItemStackSize(rawId);
    let lastItemSlotIdx = -1;
    while (rem > 0 && cursor < safeSlots) {
      const take = Math.min(itemStackSize, rem);
      cells[cursor].itemId = rawId;
      cells[cursor].count = take;
      lastItemSlotIdx = cursor;
      cursor++;
      rem -= take;
    }
    if (rem > 0) {
      const targetIdx = lastItemSlotIdx >= 0 ? lastItemSlotIdx : safeSlots - 1;
      cells[targetIdx].count += rem;
    }
  }

  return cells;
}

export interface CapytorioModuleEffectSpec {
  speedDelta: number;
  powerDelta: number;
  prodDelta: number;
}

export const CAPYTORIO_MODULE_IDS = [
  'speed_module',
  'speed_module_2',
  'efficiency_module',
  'efficiency_module_2',
  'productivity_module',
  'productivity_module_2',
] as const;

export type CapytorioModuleId = (typeof CAPYTORIO_MODULE_IDS)[number];

/**
 * Single source of truth for module bonuses used by both CapytorioFactoryEngine and CapytorioPedia.
 */
export const CAPYTORIO_MODULE_EFFECTS: Readonly<Record<CapytorioModuleId, CapytorioModuleEffectSpec>> = {
  speed_module: { speedDelta: 0.3, powerDelta: 0.2, prodDelta: 0 },
  speed_module_2: { speedDelta: 0.5, powerDelta: 0.3, prodDelta: 0 },
  efficiency_module: { speedDelta: 0, powerDelta: -0.3, prodDelta: 0 },
  efficiency_module_2: { speedDelta: 0, powerDelta: -0.5, prodDelta: 0 },
  productivity_module: { speedDelta: -0.05, powerDelta: 0.25, prodDelta: 0.15 },
  productivity_module_2: { speedDelta: -0.1, powerDelta: 0.35, prodDelta: 0.25 },
};

export const CAPYTORIO_BEACON_SPEC = {
  rangeTiles: 6,
  baseSpeedBonus: 0.15,
  transmissionEfficiency: 0.5,
  broadcastsProductivity: false,
} as const;

export const CAPYTORIO_FUEL_BURN_SECONDS = {
  coal: 10.0,
  wood: 5.0,
  solid_fuel: 22.0,
  uranium_fuel_cell: 60.0,
  yuzu_sap: 6.5,
  orange: 5.0,
} as const;

export const CAPYTORIO_FUEL_PRIORITY_ORDER: readonly CapytorioItemId[] = [
  'uranium_fuel_cell',
  'solid_fuel',
  'coal',
  'yuzu_sap',
  'wood',
  'orange',
];

const STORAGE_CHEST_VARIANTS = new Set<string>([
  'wooden_chest',
  'iron_chest',
  'steel_chest',
  'passive_provider_chest',
  'requester_chest',
  'locomotive',
  'cargo_wagon',
  'roboport',
]);

const PASSIVE_NO_POWER_VARIANTS = new Set<string>([
  'stone_wall',
  'gate',
  'small_electric_pole',
  'medium_electric_pole',
  'big_electric_pole',
  'substation',
  'pipe',
  'pipe_to_ground',
  'storage_tank',
  'rail',
  'train_stop',
  'offshore_pump',
  'gun_turret',
]);

const FLUID_ENTITY_VARIANTS = new Set<string>([
  'pipe',
  'pipe_to_ground',
  'pump',
  'storage_tank',
  'offshore_pump',
  'boiler',
  'steam_engine',
  'steam_turbine',
  'pumpjack',
  'oil_refinery',
  'chemical_plant',
  'assembling_machine_2',
  'assembling_machine_3',
]);

export function isCapytorioPipeToolId(toolOrVariant: string | null | undefined): boolean {
  return toolOrVariant === 'pipe';
}

export function isCapytorioFluidEntityVariant(variantItemId: string | null | undefined): boolean {
  return Boolean(variantItemId && FLUID_ENTITY_VARIANTS.has(variantItemId));
}

const FUEL_FREE_GENERATOR_VARIANTS = new Set<string>([
  'solar_panel',
  'accumulator',
  'nuclear_reactor',
]);

const ELECTRIC_POLE_VARIANTS = new Set<string>([
  'small_electric_pole',
  'medium_electric_pole',
  'big_electric_pole',
  'substation',
]);

const BURNER_NO_ELECTRIC_VARIANTS = new Set<string>([
  'stone_furnace',
  'steel_furnace',
  'burner_mining_drill',
  'burner_inserter',
  'boiler',
]);

export interface CapytorioElectricPoleSpec {
  variantId: string;
  /** Half-width/half-height of supply area in tiles (e.g. 2.5 -> 5x5, 3.5 -> 7x7, 2.0 -> 4x4, 9.0 -> 18x18). */
  supplyAreaDistance: number;
  /** Maximum center-to-center copper wire reach in tiles (7.5 / 9 / 32 / 18). */
  maxWireDistance: number;
  /** World-space Y height of the copper wire insulator anchor above ground (meters). */
  wireAnchorY: number;
}

export const CAPYTORIO_ELECTRIC_POLE_SPECS: Readonly<Record<string, CapytorioElectricPoleSpec>> = {
  small_electric_pole: {
    variantId: 'small_electric_pole',
    supplyAreaDistance: 2.5,
    maxWireDistance: 7.5,
    wireAnchorY: 2.95,
  },
  medium_electric_pole: {
    variantId: 'medium_electric_pole',
    supplyAreaDistance: 3.5,
    maxWireDistance: 9.0,
    wireAnchorY: 3.45,
  },
  big_electric_pole: {
    variantId: 'big_electric_pole',
    supplyAreaDistance: 2.0,
    maxWireDistance: 32.0,
    wireAnchorY: 4.85,
  },
  substation: {
    variantId: 'substation',
    supplyAreaDistance: 9.0,
    maxWireDistance: 18.0,
    wireAnchorY: 4.15,
  },
};

export const CAPYTORIO_LANDING_PAD_ELECTRIC_HUB_SPEC: Readonly<CapytorioElectricPoleSpec> = {
  variantId: 'landing_pad',
  supplyAreaDistance: 9.0, // 18x18 tile built-in Substation hub centered on (0, 0)
  maxWireDistance: 18.0,
  wireAnchorY: 2.65,
};

export const CAPYTORIO_ACCUMULATOR_CAPACITY_MJ = 5.0;
export const CAPYTORIO_ACCUMULATOR_MAX_FLOW_MW = 0.3; // 300 kW max charge/discharge
export const CAPYTORIO_SOLAR_PANEL_PEAK_MW = 0.06; // 60 kW peak during daylight

export function isCapytorioElectricPoleVariant(variantItemId?: string | null): boolean {
  return Boolean(variantItemId && ELECTRIC_POLE_VARIANTS.has(variantItemId));
}

export function getCapytorioElectricPoleSpec(
  variantItemId?: string | null
): CapytorioElectricPoleSpec | null {
  if (!variantItemId) return null;
  return CAPYTORIO_ELECTRIC_POLE_SPECS[variantItemId] ?? null;
}

export function isCapytorioBurnerMachine(m: {
  type: CapytorioMachineType;
  variantItemId?: string;
}): boolean {
  return Boolean(m.variantItemId && BURNER_NO_ELECTRIC_VARIANTS.has(m.variantItemId));
}

export function isCapytorioStorageChest(m: {
  type: CapytorioMachineType;
  variantItemId?: string;
}): boolean {
  if (m.type !== 'chest') return false;
  return !m.variantItemId || STORAGE_CHEST_VARIANTS.has(m.variantItemId);
}

export function isCapytorioFunctionalInserter(m: {
  type: CapytorioMachineType;
  variantItemId?: string;
}): boolean {
  return (
    m.type === 'inserter' &&
    m.variantItemId !== 'gun_turret' &&
    m.variantItemId !== 'laser_turret'
  );
}

export function isCapytorioResearchLab(m: {
  type: CapytorioMachineType;
  variantItemId?: string;
}): boolean {
  return (
    m.type === 'lab' &&
    m.variantItemId !== 'beacon' &&
    m.variantItemId !== 'radar'
  );
}

export function isCapytorioFuelGenerator(m: {
  type: CapytorioMachineType;
  variantItemId?: string;
}): boolean {
  return (
    m.type === 'generator' &&
    (!m.variantItemId || !FUEL_FREE_GENERATOR_VARIANTS.has(m.variantItemId))
  );
}

export function getCapytorioMachineBasePowerDemandMw(m: {
  type: CapytorioMachineType;
  variantItemId?: string;
}): number {
  const v = m.variantItemId;
  if (v && (PASSIVE_NO_POWER_VARIANTS.has(v) || BURNER_NO_ELECTRIC_VARIANTS.has(v))) {
    return 0;
  }
  if (v === 'roboport') return 0.5;
  if (v === 'beacon') return 0.48;
  if (v === 'radar') return 0.3;
  if (v === 'pump') return 0.029;
  if (v === 'laser_turret') return 0.024;
  if (v === 'assembling_machine_2') return 0.15;
  if (v === 'assembling_machine_3') return 0.375;
  if (v === 'oil_refinery') return 0.42;
  if (v === 'chemical_plant') return 0.21;
  if (v === 'centrifuge') return 0.35;
  if (v === 'rocket_silo') return 4.0;
  if (v === 'fast_inserter') return 0.046;
  if (v === 'bulk_inserter') return 0.132;
  if (v === 'long_handed_inserter') return 0.018;
  return CAPYTORIO_MACHINE_SPECS[m.type].powerDemandMw;
}

export function doesCapytorioMachineRequireElectricPower(m: {
  type: CapytorioMachineType;
  variantItemId?: string;
}): boolean {
  return getCapytorioMachineBasePowerDemandMw(m) > 0;
}

export function formatCapytorioPowerMw(mw: number): string {
  const safe = Number.isFinite(mw) ? Math.max(0, mw) : 0;
  if (safe >= 1000) return `${(safe / 1000).toFixed(2)} GW`;
  if (safe >= 1.0) return `${safe.toFixed(safe >= 10 ? 1 : 2)} MW`;
  if (safe >= 0.001) return `${Math.round(safe * 1000)} kW`;
  return '0 kW';
}

export function getCapytorioMachinePowerSupplyMw(
  m: {
    type: CapytorioMachineType;
    variantItemId?: string;
    tierMult?: number;
    fuelTimer?: number;
    steamSupplyMw?: number;
    hasSteamConnection?: boolean;
  },
  genBonus: number = 1.0,
  solarOutput01: number = 1.0
): number {
  if (m.type !== 'generator') return 0;
  const v = m.variantItemId;
  if (v === 'boiler') {
    // Boilers convert water + solid fuel into 165°C steam; Steam engines generate electricity
    return 0;
  }
  if (v === 'solar_panel') {
    return CAPYTORIO_SOLAR_PANEL_PEAK_MW * Math.max(0, Math.min(1, solarOutput01)) * genBonus;
  }
  if (v === 'accumulator') {
    // Accumulators buffer surplus and discharge dynamically via CapytorioElectricNetwork (300 kW max)
    return 0;
  }
  if (v === 'nuclear_reactor') {
    return 40.0 * genBonus;
  }
  if (v === 'steam_turbine') {
    if (m.hasSteamConnection) {
      return Math.max(0, m.steamSupplyMw ?? 0) * genBonus;
    }
    return ((m.fuelTimer ?? 0) > 0 ? 5.82 : 0.9) * genBonus;
  }
  if (v === 'steam_engine' || !v) {
    if (m.hasSteamConnection) {
      return Math.max(0, m.steamSupplyMw ?? 0) * genBonus;
    }
    const spec = CAPYTORIO_MACHINE_SPECS.generator;
    const tierMult = m.tierMult ?? 1.0;
    return ((m.fuelTimer ?? 0) > 0 ? spec.powerSupplyMw : 0.25) * tierMult * genBonus;
  }
  const spec = CAPYTORIO_MACHINE_SPECS.generator;
  const tierMult = m.tierMult ?? 1.0;
  if (!isCapytorioFuelGenerator(m)) {
    return spec.powerSupplyMw * tierMult * genBonus;
  }
  return ((m.fuelTimer ?? 0) > 0 ? spec.powerSupplyMw : 0.25) * tierMult * genBonus;
}

/**
 * Returns the canonical North/South (dir 0 or 2) tile footprint for a machine or placeable variant.
 * Factorio 2.1.25 proportions:
 * - 1x1: Transport belts, Underground belts, Inserters, Chests, Small/Medium electric poles, Walls, Pipes, Pipe to ground, Offshore pump, Rails, Train stops
 * - 2x1: Splitters (rotate to 1x2 when facing East/West)
 * - 1x2: Pump, Locomotives, Cargo wagons (rotate to 2x1 when facing East/West)
 * - 2x2: Stone furnace, Steel furnace, Burner mining drill, Accumulator, Big electric pole, Substation
 * - 3x2: Boiler (rotates to 2x3 when facing East/West)
 * - 3x3: Electric furnace, Electric mining drill, Assembling machines, Storage tank, Chemical plant, Pumpjack, Centrifuge, Roboport, Labs, Solar, Nuclear, Rocket silo
 * - 3x5: Steam engine, Steam turbine (rotate to 5x3 when facing East/West)
 * - 5x5: Oil refinery
 */
export function getCapytorioBaseFootprint(
  baseType: CapytorioMachineType,
  variantItemId?: string
): CapytorioFootprint {
  if (
    variantItemId === 'offshore_pump' ||
    variantItemId === 'pipe' ||
    variantItemId === 'pipe_to_ground' ||
    variantItemId === 'rail' ||
    variantItemId === 'train_stop'
  ) {
    return { width: 1, height: 1 };
  }
  if (variantItemId === 'pump' || variantItemId === 'locomotive' || variantItemId === 'cargo_wagon') {
    return { width: 1, height: 2 };
  }
  if (
    variantItemId === 'burner_mining_drill' ||
    variantItemId === 'accumulator' ||
    variantItemId === 'big_electric_pole' ||
    variantItemId === 'substation' ||
    variantItemId === 'stone_furnace' ||
    variantItemId === 'steel_furnace'
  ) {
    return { width: 2, height: 2 };
  }
  if (variantItemId === 'boiler') {
    return { width: 3, height: 2 };
  }
  if (variantItemId === 'steam_engine' || variantItemId === 'steam_turbine') {
    return { width: 3, height: 5 };
  }
  if (variantItemId === 'oil_refinery') {
    return { width: 5, height: 5 };
  }
  if (
    variantItemId === 'electric_furnace' ||
    variantItemId === 'storage_tank' ||
    variantItemId === 'chemical_plant' ||
    variantItemId === 'centrifuge' ||
    variantItemId === 'pumpjack' ||
    variantItemId === 'roboport'
  ) {
    return { width: 3, height: 3 };
  }
  switch (baseType) {
    case 'splitter':
      return { width: 2, height: 1 };
    case 'drill':
    case 'furnace':
    case 'assembler':
    case 'lab':
    case 'generator':
      return { width: 3, height: 3 };
    case 'belt':
    case 'tunnel':
    case 'inserter':
    case 'chest':
    default:
      return { width: 1, height: 1 };
  }
}

/**
 * Returns the world-grid (X width, Z height) footprint for a machine facing `dir`.
 * Non-square machines (such as 2x1 splitters or 1x2 locomotives) swap width/height when facing East (1) or West (3).
 */
export function getCapytorioFootprint(
  baseType: CapytorioMachineType,
  variantItemId?: string,
  dir: CapytorioDirection = 0
): CapytorioFootprint {
  const base = getCapytorioBaseFootprint(baseType, variantItemId);
  if ((dir === 1 || dir === 3) && base.width !== base.height) {
    return { width: base.height, height: base.width };
  }
  return base;
}

/**
 * Returns pickup/drop tile reach for an inserter variant (2 tiles for Long-handed inserter, 1 otherwise).
 */
export function getCapytorioInserterReach(variantItemId?: string): 1 | 2 {
  return variantItemId === 'long_handed_inserter' ? 2 : 1;
}

export interface CapytorioMachineSpec {
  type: CapytorioMachineType;
  hotkey: string;
  name: string;
  shortName: string;
  description: string;
  powerDemandMw: number;
  powerSupplyMw: number;
  colorHex: number;
  starterCount: number;
}

export const CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE: Readonly<Record<CapytorioMachineType, CapytorioItemId>> = {
  drill: 'electric_mining_drill',
  belt: 'transport_belt',
  inserter: 'inserter',
  furnace: 'electric_furnace',
  assembler: 'assembling_machine_1',
  generator: 'steam_engine',
  lab: 'lab',
  splitter: 'splitter',
  tunnel: 'underground_belt',
  chest: 'iron_chest',
};

export const CAPYTORIO_MACHINE_SPECS: Record<CapytorioMachineType, CapytorioMachineSpec> = {
  drill: {
    type: 'drill',
    hotkey: '1',
    name: 'Electric mining drill',
    shortName: 'Drill',
    description: 'Place over ore seams to mine automatically and push ore out its front chute.',
    powerDemandMw: 0.09,
    powerSupplyMw: 0,
    colorHex: 0x0ea5e9,
    starterCount: 4,
  },
  belt: {
    type: 'belt',
    hotkey: '2',
    name: 'Transport belt',
    shortName: 'Belt',
    description: 'Carries items continuously along its chevron direction and glides your capybara.',
    powerDemandMw: 0,
    powerSupplyMw: 0,
    colorHex: 0xfacc15,
    starterCount: 24,
  },
  inserter: {
    type: 'inserter',
    hotkey: '3',
    name: 'Inserter',
    shortName: 'Inserter',
    description: 'Swings items from the tile behind it into belts, chests, furnaces, assembling machines, and labs.',
    powerDemandMw: 0.013,
    powerSupplyMw: 0,
    colorHex: 0xf59e0b,
    starterCount: 8,
  },
  furnace: {
    type: 'furnace',
    hotkey: '4',
    name: 'Electric furnace',
    shortName: 'Furnace',
    description: 'Auto-smelts iron ore, copper ore, stone, iron plate, and any smelting recipes from recipe.lua.',
    powerDemandMw: 0.18,
    powerSupplyMw: 0,
    colorHex: 0xf97316,
    starterCount: 4,
  },
  assembler: {
    type: 'assembler',
    hotkey: '5',
    name: 'Assembling machine 1',
    shortName: 'Assembler',
    description: 'Automates iron gear wheels, electronic circuits, science packs, rocket fuel, and custom .lua recipes.',
    powerDemandMw: 0.075,
    powerSupplyMw: 0,
    colorHex: 0x3b82f6,
    starterCount: 2,
  },
  generator: {
    type: 'generator',
    hotkey: '6',
    name: 'Steam engine',
    shortName: 'Steam eng',
    description: 'Generates 900 kW of electric power when supplied with fuel (or 250 kW warm idle). Connect to an electric pole network.',
    powerDemandMw: 0,
    powerSupplyMw: 0.9,
    colorHex: 0xef4444,
    starterCount: 2,
  },
  lab: {
    type: 'lab',
    hotkey: '7',
    name: 'Lab',
    shortName: 'Lab',
    description: 'Consumes automated science packs to unlock technology.lua research bonuses, DNA, and coins.',
    powerDemandMw: 0.06,
    powerSupplyMw: 0,
    colorHex: 0xa855f7,
    starterCount: 1,
  },
  splitter: {
    type: 'splitter',
    hotkey: '8',
    name: 'Splitter',
    shortName: 'Splitter',
    description: 'Alternates incoming belt items evenly to front, left, and right output lanes.',
    powerDemandMw: 0,
    powerSupplyMw: 0,
    colorHex: 0x06b6d4,
    starterCount: 2,
  },
  tunnel: {
    type: 'tunnel',
    hotkey: '9',
    name: 'Underground belt',
    shortName: 'UG belt',
    description: 'Subterranean belt lane jumping up to 6 tiles in its arrow direction.',
    powerDemandMw: 0,
    powerSupplyMw: 0,
    colorHex: 0xeab308,
    starterCount: 2,
  },
  chest: {
    type: 'chest',
    hotkey: '0',
    name: 'Iron chest',
    shortName: 'Chest',
    description: 'Stores up to 120 items and auto-transfers finished loot straight to your pocket.',
    powerDemandMw: 0,
    powerSupplyMw: 0,
    colorHex: 0x22c55e,
    starterCount: 2,
  },
};

export const CAPYTORIO_STARTER_POCKET_BUILDINGS: Readonly<Partial<Record<CapytorioItemId, number>>> = {
  electric_mining_drill: 4,
  transport_belt: 24,
  inserter: 8,
  electric_furnace: 4,
  assembling_machine_1: 2,
  steam_engine: 2,
  lab: 1,
  splitter: 2,
  underground_belt: 2,
  iron_chest: 2,
  small_electric_pole: 6,
};

export const CAPYTORIO_LANDING_PAD_GX = 0;
export const CAPYTORIO_LANDING_PAD_GZ = 0;
export const CAPYTORIO_LANDING_PAD_POWER_MW = 40.0;
export const CAPYTORIO_LANDING_PAD_STORAGE_CAPACITY = 2400;
export const CAPYTORIO_LANDING_PAD_STARTER_ITEMS: Partial<Record<CapytorioItemId, number>> = {
  electric_furnace: 16,
  small_electric_pole: 36,
  iron_plate: 420,
  copper_plate: 140,
  iron_gear_wheel: 200,
  electronic_circuit: 140,
  stone: 40,
  coal: 20,
};

export const CAPYTORIO_HOTBAR_ORDER: readonly CapytorioItemId[] = [
  'electric_mining_drill',
  'transport_belt',
  'inserter',
  'electric_furnace',
  'assembling_machine_1',
  'steam_engine',
  'lab',
  'splitter',
  'underground_belt',
  'iron_chest',
];

export type CapytorioRecipeId = string;
export type CapytorioTechId = string;

export type CapytorioRecipeGroup =
  | 'logistics'
  | 'production'
  | 'intermediate'
  | 'combat'
  | 'science';

export interface CapytorioFluidIngredient {
  fluid: CapytorioFluidId;
  amount: number;
}

export interface CapytorioFluidResult {
  fluid: CapytorioFluidId;
  amount: number;
  temperature?: number;
}

export interface CapytorioRecipeSpec {
  id: CapytorioRecipeId;
  name: string;
  station: 'furnace' | 'assembler';
  craftingCategory?: string;
  group: CapytorioRecipeGroup;
  ingredients: Array<{ item: CapytorioItemId; count: number }>;
  fluidIngredients?: CapytorioFluidIngredient[];
  result: CapytorioItemId;
  resultCount: number;
  fluidResults?: CapytorioFluidResult[];
  craftTimeSec: number;
  unlockedByDefault: boolean;
  requiredTechId?: CapytorioTechId;
  pocketCraftable: boolean;
}

export interface CapytorioTechSpec {
  id: CapytorioTechId;
  name: string;
  subtitle: string;
  cost: Partial<Record<CapytorioItemId, number>>;
  prerequisites: CapytorioTechId[];
  effectSummary: string;
  repeatable?: boolean;
  rewardDna: number;
  rewardCoins: number;
}

export interface CapytorioSmeltSpec {
  recipeId: CapytorioRecipeId;
  result: CapytorioItemId;
  inputCount: number;
}

export type CapytorioLuaSourceMode = 'bundled' | 'live_server' | 'custom_override';

export interface CapytorioLuaCatalogInfo {
  version: number;
  sourceMode: CapytorioLuaSourceMode;
  recipeCount: number;
  techCount: number;
  itemCount: number;
}

export const CAPYTORIO_ITEM_CATALOG: Record<string, CapytorioItemMeta> = {
  ...CURATED_CAPYTORIO_ITEMS,
};
export const CAPYTORIO_RECIPES: CapytorioRecipeSpec[] = [];
export const CAPYTORIO_TECHS: CapytorioTechSpec[] = [];

const _recipeMap = new Map<CapytorioRecipeId, CapytorioRecipeSpec>();
const _techMap = new Map<CapytorioTechId, CapytorioTechSpec>();
const _smeltableMap = new Map<CapytorioItemId, CapytorioSmeltSpec>();

export const RECIPE_BY_ID: ReadonlyMap<CapytorioRecipeId, CapytorioRecipeSpec> = _recipeMap;
export const TECH_BY_ID: ReadonlyMap<CapytorioTechId, CapytorioTechSpec> = _techMap;

const CUSTOM_LUA_STORAGE_KEY = 'capy_capytorio_custom_lua_v1';

let activeRecipeLuaSource = '';
let activeTechLuaSource = '';
let activeSourceMode: CapytorioLuaSourceMode = 'bundled';
let catalogVersion = 0;
let initialServerFetchStarted = false;
const luaChangeListeners = new Set<(info: CapytorioLuaCatalogInfo) => void>();

function readInitialLuaFromNodeDisk(): { recipeLua: string; techLua: string } {
  if (typeof process === 'undefined') {
    return { recipeLua: '', techLua: '' };
  }
  const getBuiltin = (process as { getBuiltinModule?: (id: string) => unknown }).getBuiltinModule;
  if (typeof getBuiltin !== 'function') {
    return { recipeLua: '', techLua: '' };
  }
  try {
    const fsMod = getBuiltin('node:fs') as {
      existsSync: (p: string) => boolean;
      readFileSync: (p: string, enc: BufferEncoding) => string;
    };
    const pathMod = getBuiltin('node:path') as {
      resolve: (...segments: string[]) => string;
    };
    const rPath = pathMod.resolve(process.cwd(), 'public/data/capytorio/recipe.lua');
    const tPath = pathMod.resolve(process.cwd(), 'public/data/capytorio/technology.lua');
    return {
      recipeLua: fsMod.existsSync(rPath) ? fsMod.readFileSync(rPath, 'utf8') : '',
      techLua: fsMod.existsSync(tPath) ? fsMod.readFileSync(tPath, 'utf8') : '',
    };
  } catch {
    return { recipeLua: '', techLua: '' };
  }
}

function getBundledBaseLuaSources(): { recipeLua: string; techLua: string } {
  if (DEFAULT_RECIPE_LUA_SOURCE.trim().length > 0 || DEFAULT_TECH_LUA_SOURCE.trim().length > 0) {
    return {
      recipeLua: DEFAULT_RECIPE_LUA_SOURCE,
      techLua: DEFAULT_TECH_LUA_SOURCE,
    };
  }
  return readInitialLuaFromNodeDisk();
}

export function getCapytorioItemMeta(id: CapytorioItemId): CapytorioItemMeta {
  const existing = CAPYTORIO_ITEM_CATALOG[id];
  if (existing) return existing;
  const generated = createProceduralItemMeta(id);
  CAPYTORIO_ITEM_CATALOG[id] = generated;
  return generated;
}

export function getCapytorioSmeltSpec(itemId: CapytorioItemId): CapytorioSmeltSpec | undefined {
  return _smeltableMap.get(itemId);
}

export function getCapytorioLuaCatalogInfo(): CapytorioLuaCatalogInfo {
  return {
    version: catalogVersion,
    sourceMode: activeSourceMode,
    recipeCount: CAPYTORIO_RECIPES.length,
    techCount: CAPYTORIO_TECHS.length,
    itemCount: Object.keys(CAPYTORIO_ITEM_CATALOG).length,
  };
}

export function subscribeCapytorioLuaChanges(
  listener: (info: CapytorioLuaCatalogInfo) => void
): () => void {
  luaChangeListeners.add(listener);
  return () => {
    luaChangeListeners.delete(listener);
  };
}

function notifyLuaListeners(): void {
  const info = getCapytorioLuaCatalogInfo();
  for (const listener of luaChangeListeners) {
    try {
      listener(info);
    } catch {
      // Ignore individual subscriber errors cleanly
    }
  }
}

export function applyCapytorioLuaSources(
  recipeLua: string,
  techLua: string,
  mode: CapytorioLuaSourceMode = 'live_server'
): CapytorioLuaCatalogInfo {
  const parsed = parseCapytorioLuaCatalog(recipeLua, techLua);
  activeRecipeLuaSource = recipeLua;
  activeTechLuaSource = techLua;
  activeSourceMode = mode;

  // Replace item catalog in-place while retaining reference identity
  for (const key of Object.keys(CAPYTORIO_ITEM_CATALOG)) {
    delete CAPYTORIO_ITEM_CATALOG[key];
  }
  for (const [k, meta] of Object.entries(parsed.items)) {
    CAPYTORIO_ITEM_CATALOG[k] = meta;
  }

  CAPYTORIO_RECIPES.length = 0;
  for (let i = 0; i < parsed.recipes.length; i++) {
    CAPYTORIO_RECIPES.push(parsed.recipes[i]);
  }

  CAPYTORIO_TECHS.length = 0;
  for (let i = 0; i < parsed.techs.length; i++) {
    CAPYTORIO_TECHS.push(parsed.techs[i]);
  }

  _recipeMap.clear();
  _smeltableMap.clear();
  for (let i = 0; i < CAPYTORIO_RECIPES.length; i++) {
    const rec = CAPYTORIO_RECIPES[i];
    _recipeMap.set(rec.id, rec);
    if (rec.station === 'furnace' && rec.ingredients.length === 1) {
      const ing = rec.ingredients[0];
      if (!_smeltableMap.has(ing.item)) {
        _smeltableMap.set(ing.item, {
          recipeId: rec.id,
          result: rec.result,
          inputCount: ing.count,
        });
      }
    }
  }

  _techMap.clear();
  for (let i = 0; i < CAPYTORIO_TECHS.length; i++) {
    const tech = CAPYTORIO_TECHS[i];
    _techMap.set(tech.id, tech);
  }

  catalogVersion += 1;
  notifyLuaListeners();
  return getCapytorioLuaCatalogInfo();
}

export function getActiveCapytorioLuaSources(): {
  recipeLua: string;
  techLua: string;
  sourceMode: CapytorioLuaSourceMode;
} {
  return {
    recipeLua: activeRecipeLuaSource,
    techLua: activeTechLuaSource,
    sourceMode: activeSourceMode,
  };
}

export function setCustomCapytorioLuaSources(
  recipeLua?: string | null,
  techLua?: string | null
): CapytorioLuaCatalogInfo {
  const nextRecipe =
    typeof recipeLua === 'string' && recipeLua.trim().length > 0
      ? recipeLua
      : activeRecipeLuaSource;
  const nextTech =
    typeof techLua === 'string' && techLua.trim().length > 0 ? techLua : activeTechLuaSource;

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(
        CUSTOM_LUA_STORAGE_KEY,
        JSON.stringify({ recipeLua: nextRecipe, techLua: nextTech })
      );
    }
  } catch {
    // Ignore storage quota errors cleanly
  }
  return applyCapytorioLuaSources(nextRecipe, nextTech, 'custom_override');
}

export async function resetCustomCapytorioLuaSources(): Promise<CapytorioLuaCatalogInfo> {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(CUSTOM_LUA_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors cleanly
  }
  const base = getBundledBaseLuaSources();
  applyCapytorioLuaSources(base.recipeLua, base.techLua, 'bundled');
  return reloadCapytorioLuaFromServer(true);
}

export async function reloadCapytorioLuaFromServer(
  force: boolean = false
): Promise<CapytorioLuaCatalogInfo> {
  if (typeof fetch !== 'function' || typeof window === 'undefined') {
    return getCapytorioLuaCatalogInfo();
  }
  if (!force && activeSourceMode === 'custom_override') {
    return getCapytorioLuaCatalogInfo();
  }
  try {
    const cacheBust = force ? `?t=${Date.now()}` : '';
    const [recResp, techResp] = await Promise.all([
      fetch(`./data/capytorio/recipe.lua${cacheBust}`, { cache: 'no-store' }),
      fetch(`./data/capytorio/technology.lua${cacheBust}`, { cache: 'no-store' }),
    ]);
    if (!recResp.ok || !techResp.ok) {
      return getCapytorioLuaCatalogInfo();
    }
    const [recText, techText] = await Promise.all([recResp.text(), techResp.text()]);
    if (recText.includes('data:extend') && techText.includes('data:extend')) {
      if (
        force ||
        recText !== activeRecipeLuaSource ||
        techText !== activeTechLuaSource
      ) {
        return applyCapytorioLuaSources(recText, techText, 'live_server');
      }
    }
  } catch {
    // Offline or non-HTTP environment gracefully keeps bundled .lua sources
  }
  return getCapytorioLuaCatalogInfo();
}

export function ensureLiveCapytorioLuaSync(): void {
  if (initialServerFetchStarted) return;
  initialServerFetchStarted = true;
  const isDev = Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);
  if (isDev && typeof window !== 'undefined' && typeof fetch === 'function') {
    void reloadCapytorioLuaFromServer(false);
  }
}

// Immediate synchronous initialization directly from the canonical .lua source files
(function initCapytorioCatalogFromLua() {
  const base = getBundledBaseLuaSources();
  let initialRec = base.recipeLua;
  let initialTech = base.techLua;
  let mode: CapytorioLuaSourceMode = 'bundled';

  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(CUSTOM_LUA_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as { recipeLua?: string; techLua?: string };
        if (parsed && typeof parsed.recipeLua === 'string' && typeof parsed.techLua === 'string') {
          initialRec = parsed.recipeLua;
          initialTech = parsed.techLua;
          mode = 'custom_override';
        }
      }
    }
  } catch {
    // Ignore localStorage parse errors
  }

  applyCapytorioLuaSources(initialRec, initialTech, mode);
})();
