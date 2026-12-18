/**
 * Factorio 2.1.26 Base + Space Age + Quality + Elevated Rails + Sausage Dogs catalog for Capytorio.
 * Prototypes are lazily loaded from 10 canonical `public/data/capytorio/*.lua` packs (`data:extend` format)
 * precached offline in `public/sw.js` v4, with zero Vite `.lua` bundle inlining.
 */

import {
  CAPYTORIO_ITEM_SHAPES,
  CURATED_CAPYTORIO_ITEMS,
  createProceduralItemMeta,
  parseCapytorioLuaCatalog,
  parseCapytorioLuaPackBundle,
  resolveCapytorioItemShape,
  type CapytorioItemShape,
  type CapytorioRawLuaPacks,
  type ParsedCapytorioLuaCatalog,
} from './CapytorioLuaParser';
import { toNativeCapyId } from './CapytorioExternalIdCodec';
import { CAPYGAME_VERSION } from '../../config/appVersion';

export { CAPYTORIO_ITEM_SHAPES, resolveCapytorioItemShape, type CapytorioItemShape, type CapytorioRawLuaPacks };

export const CAPYTORIO_CATALOG_MANIFEST_SCHEMA_VERSION = 2;
const VALID_CAPYTORIO_ITEM_SHAPES = new Set<string>(CAPYTORIO_ITEM_SHAPES);

export type CapytorioCatalogStatus = 'live' | 'upcoming';

export const CAPYTORIO_LUA_PACK_FILES = [
  'items.lua',
  'fluids.lua',
  'entities.lua',
  'recipes-base.lua',
  'recipes-space-age.lua',
  'technologies-base.lua',
  'technologies-space-age.lua',
  'planets.lua',
  'quality.lua',
  'sausage-dogs.lua',
] as const;

export type CapytorioLuaPackFile = (typeof CAPYTORIO_LUA_PACK_FILES)[number];

export type CapytorioItemId = string;

export type CapytorioMachineType =
  | 'drill'
  | 'belt'
  | 'inserter'
  | 'furnace'
  | 'assembler'
  | 'boiler'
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
  stackSize?: number;
  weightGrams?: number;
  fuelValue?: string;
  fuelCategories?: string[];
  spoilTicks?: number;
  spoilResult?: CapytorioItemId;
  burntResult?: CapytorioItemId;
  status?: CapytorioCatalogStatus;
  synthesizedBarrelFluid?: CapytorioFluidId;
}

export const CAPYTORIO_FLUID_IDS = [
  // 8 Base Game fluids (live)
  'water',
  'steam',
  'crude_oil',
  'heavy_oil',
  'light_oil',
  'petroleum_gas',
  'lubricant',
  'sulfuric_acid',
  // 14 Space Age fluids (upcoming)
  'thruster_fuel',
  'thruster_oxidizer',
  'lava',
  'molten_iron',
  'molten_copper',
  'holmium_solution',
  'electrolyte',
  'ammoniacal_solution',
  'ammonia',
  'fluorine',
  'fluoroketone_cold',
  'fluoroketone_hot',
  'lithium_brine',
  'fusion_plasma',
] as const;

export type CapytorioFluidId = (typeof CAPYTORIO_FLUID_IDS)[number];

export interface CapytorioFluidSpec {
  id: CapytorioFluidId;
  name: string;
  shortName: string;
  defaultTemperature: number;
  maxTemperature: number;
  gasTemperature?: number;
  heatCapacity?: string;
  heatCapacityKj?: number;
  fuelValue?: string;
  colorHex: number;
  cssColor: string;
  autoBarrel?: boolean;
  status?: CapytorioCatalogStatus;
  description?: string;
}

export const CAPYTORIO_FLUID_SPECS: Record<CapytorioFluidId, CapytorioFluidSpec> = {
  water: { id: 'water', name: 'Water', shortName: 'Water', defaultTemperature: 15, maxTemperature: 100, heatCapacity: '2kJ', heatCapacityKj: 2.0, colorHex: 0x0088cc, cssColor: '#0088cc', autoBarrel: true, status: 'live' },
  steam: { id: 'steam', name: 'Steam', shortName: 'Steam', defaultTemperature: 15, maxTemperature: 500, heatCapacity: '0.2kJ', heatCapacityKj: 0.2, colorHex: 0xe2e8f0, cssColor: '#e2e8f0', autoBarrel: false, status: 'live' },
  crude_oil: { id: 'crude_oil', name: 'Crude oil', shortName: 'Crude oil', defaultTemperature: 25, maxTemperature: 100, heatCapacity: '0.2kJ', heatCapacityKj: 0.2, colorHex: 0x1e1b24, cssColor: '#4c1d95', autoBarrel: true, status: 'live' },
  heavy_oil: { id: 'heavy_oil', name: 'Heavy oil', shortName: 'Heavy oil', defaultTemperature: 25, maxTemperature: 100, heatCapacity: '0.2kJ', heatCapacityKj: 0.2, colorHex: 0xb45309, cssColor: '#b45309', autoBarrel: true, status: 'live' },
  light_oil: { id: 'light_oil', name: 'Light oil', shortName: 'Light oil', defaultTemperature: 25, maxTemperature: 100, heatCapacity: '0.2kJ', heatCapacityKj: 0.2, colorHex: 0xd97706, cssColor: '#d97706', autoBarrel: true, status: 'live' },
  petroleum_gas: { id: 'petroleum_gas', name: 'Petroleum gas', shortName: 'Petrol gas', defaultTemperature: 25, maxTemperature: 100, heatCapacity: '0.2kJ', heatCapacityKj: 0.2, colorHex: 0x9333ea, cssColor: '#9333ea', autoBarrel: true, status: 'live' },
  lubricant: { id: 'lubricant', name: 'Lubricant', shortName: 'Lubricant', defaultTemperature: 25, maxTemperature: 100, heatCapacity: '0.2kJ', heatCapacityKj: 0.2, colorHex: 0x16a34a, cssColor: '#16a34a', autoBarrel: true, status: 'live' },
  sulfuric_acid: { id: 'sulfuric_acid', name: 'Sulfuric acid', shortName: 'Sulf acid', defaultTemperature: 25, maxTemperature: 100, heatCapacity: '0.2kJ', heatCapacityKj: 0.2, colorHex: 0xeab308, cssColor: '#eab308', autoBarrel: true, status: 'live' },
  thruster_fuel: { id: 'thruster_fuel', name: 'Thruster fuel', shortName: 'Thr fuel', defaultTemperature: 25, maxTemperature: 100, heatCapacity: '0.2kJ', heatCapacityKj: 0.2, fuelValue: '50kJ', colorHex: 0xdc3d24, cssColor: '#dc3d24', autoBarrel: false, status: 'live' },
  thruster_oxidizer: { id: 'thruster_oxidizer', name: 'Thruster oxidizer', shortName: 'Thr ox', defaultTemperature: 25, maxTemperature: 100, heatCapacity: '0.2kJ', heatCapacityKj: 0.2, fuelValue: '50kJ', colorHex: 0x1e8ff0, cssColor: '#1e8ff0', autoBarrel: false, status: 'live' },
  lava: { id: 'lava', name: 'Lava', shortName: 'Lava', defaultTemperature: 1500, maxTemperature: 1500, heatCapacity: '0.2kJ', heatCapacityKj: 0.2, colorHex: 0xff661a, cssColor: '#ff661a', autoBarrel: false, status: 'live' },
  molten_iron: { id: 'molten_iron', name: 'Molten iron', shortName: 'Molt iron', defaultTemperature: 1500, maxTemperature: 1500, heatCapacity: '0.2kJ', heatCapacityKj: 0.2, colorHex: 0x3b82f6, cssColor: '#3b82f6', autoBarrel: false, status: 'live' },
  molten_copper: { id: 'molten_copper', name: 'Molten copper', shortName: 'Molt cop', defaultTemperature: 1100, maxTemperature: 1100, heatCapacity: '0.2kJ', heatCapacityKj: 0.2, colorHex: 0xea580c, cssColor: '#ea580c', autoBarrel: false, status: 'live' },
  holmium_solution: { id: 'holmium_solution', name: 'Holmium solution', shortName: 'Holm sol', defaultTemperature: 15, maxTemperature: 100, heatCapacity: '0.2kJ', heatCapacityKj: 0.2, colorHex: 0xc026d3, cssColor: '#c026d3', autoBarrel: false, status: 'live' },
  electrolyte: { id: 'electrolyte', name: 'Electrolyte', shortName: 'Electrol', defaultTemperature: 15, maxTemperature: 100, heatCapacity: '0.2kJ', heatCapacityKj: 0.2, colorHex: 0xe11d48, cssColor: '#e11d48', autoBarrel: false, status: 'live' },
  ammoniacal_solution: { id: 'ammoniacal_solution', name: 'Ammoniacal solution', shortName: 'Ammon sol', defaultTemperature: -50, maxTemperature: 100, heatCapacity: '0.2kJ', heatCapacityKj: 0.2, colorHex: 0x1d4ed8, cssColor: '#1d4ed8', autoBarrel: false, status: 'live' },
  ammonia: { id: 'ammonia', name: 'Ammonia', shortName: 'Ammonia', defaultTemperature: -35, maxTemperature: 100, heatCapacity: '0.2kJ', heatCapacityKj: 0.2, colorHex: 0x3b82f6, cssColor: '#3b82f6', autoBarrel: false, status: 'live' },
  fluorine: { id: 'fluorine', name: 'Fluorine', shortName: 'Fluorine', defaultTemperature: 25, maxTemperature: 100, heatCapacity: '0.2kJ', heatCapacityKj: 0.2, colorHex: 0x10b981, cssColor: '#10b981', autoBarrel: false, status: 'live' },
  fluoroketone_cold: { id: 'fluoroketone_cold', name: 'Fluoroketone (cold)', shortName: 'FK cold', defaultTemperature: -150, maxTemperature: 180, heatCapacity: '1kJ', heatCapacityKj: 1.0, colorHex: 0x14b8a6, cssColor: '#14b8a6', autoBarrel: true, status: 'live' },
  fluoroketone_hot: { id: 'fluoroketone_hot', name: 'Fluoroketone (hot)', shortName: 'FK hot', defaultTemperature: 180, maxTemperature: 180, heatCapacity: '1kJ', heatCapacityKj: 1.0, colorHex: 0x84cc16, cssColor: '#84cc16', autoBarrel: true, status: 'live' },
  lithium_brine: { id: 'lithium_brine', name: 'Lithium brine', shortName: 'Li brine', defaultTemperature: 15, maxTemperature: 100, heatCapacity: '0.2kJ', heatCapacityKj: 0.2, colorHex: 0xcbd5e1, cssColor: '#cbd5e1', autoBarrel: false, status: 'live' },
  fusion_plasma: { id: 'fusion_plasma', name: 'Fusion plasma', shortName: 'Plasma', defaultTemperature: 1000000, maxTemperature: 10000000, heatCapacity: '25J', heatCapacityKj: 0.025, colorHex: 0x38bdf8, cssColor: '#38bdf8', autoBarrel: false, status: 'live' },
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
  turbo_underground_belt: 11,
};

/**
 * Resolves any external or hyphenated prototype slug into its canonical Capy-native ID
 * via the quarantined `CapytorioExternalIdCodec` leaf module.
 */
export function resolveCapytorioEntityAlias(rawId: string): string {
  const mapped = toNativeCapyId(rawId);
  return mapped || rawId;
}

export interface CapytorioPlaceableMapping {
  baseType: CapytorioMachineType;
  tierMult: number;
  tintHex?: number;
}

export const CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE: Record<string, CapytorioPlaceableMapping> = {
  burner_mining_drill: { baseType: 'drill', tierMult: 0.75, tintHex: 0x78716c },
  electric_mining_drill: { baseType: 'drill', tierMult: 1.25, tintHex: 0x0ea5e9 },
  big_mining_drill: { baseType: 'drill', tierMult: 5.0, tintHex: 0xf97316 },
  pumpjack: { baseType: 'drill', tierMult: 1.4, tintHex: 0x334155 },
  offshore_pump: { baseType: 'drill', tierMult: 1.0, tintHex: 0x0284c7 },
  transport_belt: { baseType: 'belt', tierMult: 1.0, tintHex: 0xfacc15 },
  fast_transport_belt: { baseType: 'belt', tierMult: 2.0, tintHex: 0xef4444 },
  express_transport_belt: { baseType: 'belt', tierMult: 3.0, tintHex: 0x06b6d4 },
  turbo_transport_belt: { baseType: 'belt', tierMult: 4.0, tintHex: 0x22c55e },
  underground_belt: { baseType: 'tunnel', tierMult: 1.0, tintHex: 0xeab308 },
  fast_underground_belt: { baseType: 'tunnel', tierMult: 2.0, tintHex: 0xef4444 },
  express_underground_belt: { baseType: 'tunnel', tierMult: 3.0, tintHex: 0x06b6d4 },
  turbo_underground_belt: { baseType: 'tunnel', tierMult: 4.0, tintHex: 0x22c55e },
  splitter: { baseType: 'splitter', tierMult: 1.0, tintHex: 0xeab308 },
  fast_splitter: { baseType: 'splitter', tierMult: 2.0, tintHex: 0xef4444 },
  express_splitter: { baseType: 'splitter', tierMult: 3.0, tintHex: 0x06b6d4 },
  turbo_splitter: { baseType: 'splitter', tierMult: 4.0, tintHex: 0x22c55e },
  burner_inserter: { baseType: 'inserter', tierMult: 0.75, tintHex: 0x78716c },
  inserter: { baseType: 'inserter', tierMult: 1.0, tintHex: 0xf59e0b },
  long_handed_inserter: { baseType: 'inserter', tierMult: 1.25, tintHex: 0xef4444 },
  fast_inserter: { baseType: 'inserter', tierMult: 2.0, tintHex: 0x3b82f6 },
  bulk_inserter: { baseType: 'inserter', tierMult: 3.0, tintHex: 0x22c55e },
  stack_inserter: { baseType: 'inserter', tierMult: 4.0, tintHex: 0xf8fafc },
  wooden_chest: { baseType: 'chest', tierMult: 1.0, tintHex: 0xb45309 },
  iron_chest: { baseType: 'chest', tierMult: 1.5, tintHex: 0x94a3b8 },
  steel_chest: { baseType: 'chest', tierMult: 2.0, tintHex: 0x475569 },
  passive_provider_chest: { baseType: 'chest', tierMult: 2.5, tintHex: 0xef4444 },
  active_provider_chest: { baseType: 'chest', tierMult: 2.5, tintHex: 0xa855f7 },
  storage_chest: { baseType: 'chest', tierMult: 2.5, tintHex: 0xeab308 },
  buffer_chest: { baseType: 'chest', tierMult: 2.5, tintHex: 0x22c55e },
  requester_chest: { baseType: 'chest', tierMult: 2.5, tintHex: 0x3b82f6 },
  stone_furnace: { baseType: 'furnace', tierMult: 1.0, tintHex: 0x78716c },
  steel_furnace: { baseType: 'furnace', tierMult: 2.0, tintHex: 0x64748b },
  electric_furnace: { baseType: 'furnace', tierMult: 2.0, tintHex: 0xf97316 },
  recycler: { baseType: 'furnace', tierMult: 0.5, tintHex: 0x64748b },
  assembling_machine_1: { baseType: 'assembler', tierMult: 1.0, tintHex: 0xb8aa94 },
  assembling_machine_2: { baseType: 'assembler', tierMult: 1.5, tintHex: 0x3b82f6 },
  assembling_machine_3: { baseType: 'assembler', tierMult: 2.5, tintHex: 0xeab308 },
  foundry: { baseType: 'assembler', tierMult: 4.0, tintHex: 0xf97316 },
  electromagnetic_plant: { baseType: 'assembler', tierMult: 2.0, tintHex: 0xc026d3 },
  biochamber: { baseType: 'assembler', tierMult: 2.0, tintHex: 0x84cc16 },
  cryogenic_plant: { baseType: 'assembler', tierMult: 2.0, tintHex: 0x22d3ee },
  agricultural_tower: { baseType: 'chest', tierMult: 1.0, tintHex: 0x65a30d },
  captive_sausage_dog_kennel: { baseType: 'chest', tierMult: 1.0, tintHex: 0x10b981 },
  boiler: { baseType: 'boiler', tierMult: 1.0, tintHex: 0x64748b },
  heat_exchanger: { baseType: 'boiler', tierMult: 5.55, tintHex: 0xea580c },
  heating_tower: { baseType: 'boiler', tierMult: 22.2, tintHex: 0xdc2626 },
  heat_pipe: { baseType: 'chest', tierMult: 1.0, tintHex: 0xd97706 },
  lightning_rod: { baseType: 'chest', tierMult: 1.0, tintHex: 0x38bdf8 },
  lightning_collector: { baseType: 'chest', tierMult: 2.0, tintHex: 0xe879f9 },
  steam_engine: { baseType: 'generator', tierMult: 1.0, tintHex: 0xef4444 },
  steam_turbine: { baseType: 'generator', tierMult: 2.0, tintHex: 0xf59e0b },
  solar_panel: { baseType: 'generator', tierMult: 1.25, tintHex: 0x1d4ed8 },
  accumulator: { baseType: 'generator', tierMult: 1.0, tintHex: 0x0ea5e9 },
  nuclear_reactor: { baseType: 'generator', tierMult: 4.0, tintHex: 0x22c55e },
  fusion_reactor: { baseType: 'generator', tierMult: 10.0, tintHex: 0x38bdf8 },
  fusion_generator: { baseType: 'generator', tierMult: 10.0, tintHex: 0x06b6d4 },
  lab: { baseType: 'lab', tierMult: 1.0, tintHex: 0xa855f7 },
  biolab: { baseType: 'lab', tierMult: 2.0, tintHex: 0x84cc16 },
  beacon: { baseType: 'lab', tierMult: 1.5, tintHex: 0x38bdf8 },
  radar: { baseType: 'lab', tierMult: 1.0, tintHex: 0x64748b },
  // Circuits & Combinators
  arithmetic_combinator: { baseType: 'chest', tierMult: 1.0, tintHex: 0x0284c7 },
  decider_combinator: { baseType: 'chest', tierMult: 1.0, tintHex: 0x0891b2 },
  constant_combinator: { baseType: 'chest', tierMult: 1.0, tintHex: 0x0d9488 },
  selector_combinator: { baseType: 'chest', tierMult: 1.0, tintHex: 0x7c3aed },
  power_switch: { baseType: 'chest', tierMult: 1.0, tintHex: 0x22c55e },
  small_lamp: { baseType: 'chest', tierMult: 1.0, tintHex: 0xfef08a },
  programmable_speaker: { baseType: 'chest', tierMult: 1.0, tintHex: 0xeab308 },
  display_panel: { baseType: 'chest', tierMult: 1.0, tintHex: 0x10b981 },
  small_electric_pole: { baseType: 'chest', tierMult: 1.0, tintHex: 0x92400e },
  medium_electric_pole: { baseType: 'chest', tierMult: 1.2, tintHex: 0x64748b },
  big_electric_pole: { baseType: 'chest', tierMult: 1.4, tintHex: 0x475569 },
  substation: { baseType: 'chest', tierMult: 1.8, tintHex: 0x0ea5e9 },
  stone_wall: { baseType: 'chest', tierMult: 1.0, tintHex: 0xa8a29e },
  gate: { baseType: 'chest', tierMult: 1.0, tintHex: 0x94a3b8 },
  land_mine: { baseType: 'chest', tierMult: 1.0, tintHex: 0xeab308 },
  gun_turret: { baseType: 'inserter', tierMult: 1.5, tintHex: 0xf97316 },
  laser_turret: { baseType: 'inserter', tierMult: 2.0, tintHex: 0xef4444 },
  flamethrower_turret: { baseType: 'chest', tierMult: 2.2, tintHex: 0xf97316 },
  rocket_turret: { baseType: 'chest', tierMult: 2.5, tintHex: 0xf59e0b },
  tesla_turret: { baseType: 'chest', tierMult: 3.0, tintHex: 0x38bdf8 },
  artillery_turret: { baseType: 'chest', tierMult: 3.0, tintHex: 0xdc2626 },
  railgun_turret: { baseType: 'chest', tierMult: 4.0, tintHex: 0x22d3ee },
  rocket_silo: { baseType: 'assembler', tierMult: 2.0, tintHex: 0xf59e0b },
  // Fluids & Chemical Processing
  pipe: { baseType: 'chest', tierMult: 1.0, tintHex: 0x94a3b8 },
  pipe_to_ground: { baseType: 'chest', tierMult: 1.0, tintHex: 0x64748b },
  pump: { baseType: 'chest', tierMult: 1.5, tintHex: 0x0ea5e9 },
  storage_tank: { baseType: 'chest', tierMult: 1.5, tintHex: 0x0284c7 },
  oil_refinery: { baseType: 'assembler', tierMult: 2.0, tintHex: 0x334155 },
  chemical_plant: { baseType: 'assembler', tierMult: 1.8, tintHex: 0x06b6d4 },
  centrifuge: { baseType: 'assembler', tierMult: 2.2, tintHex: 0x22c55e },
  // Rail, Elevated Rail, Signals, Trains & Vehicles
  rail: { baseType: 'chest', tierMult: 1.0, tintHex: 0x78716c },
  rail_ramp: { baseType: 'chest', tierMult: 1.5, tintHex: 0x64748b },
  rail_support: { baseType: 'chest', tierMult: 1.2, tintHex: 0x94a3b8 },
  train_stop: { baseType: 'chest', tierMult: 1.2, tintHex: 0xef4444 },
  rail_signal: { baseType: 'chest', tierMult: 1.0, tintHex: 0x22c55e },
  rail_chain_signal: { baseType: 'chest', tierMult: 1.0, tintHex: 0x38bdf8 },
  locomotive: { baseType: 'chest', tierMult: 2.5, tintHex: 0xdc2626 },
  cargo_wagon: { baseType: 'chest', tierMult: 2.0, tintHex: 0xf59e0b },
  fluid_wagon: { baseType: 'chest', tierMult: 2.0, tintHex: 0x0ea5e9 },
  artillery_wagon: { baseType: 'chest', tierMult: 3.0, tintHex: 0xdc2626 },
  // Drivable Vehicles
  car: { baseType: 'chest', tierMult: 1.5, tintHex: 0xeab308 },
  tank: { baseType: 'chest', tierMult: 2.5, tintHex: 0x65a30d },
  capytron: { baseType: 'chest', tierMult: 3.0, tintHex: 0xa855f7 },
  // Robotics
  beeport: { baseType: 'chest', tierMult: 2.0, tintHex: 0x3b82f6 },
  // Space Platforms & Orbital Logistics
  cargo_landing_pad: { baseType: 'chest', tierMult: 2.0, tintHex: 0x38bdf8 },
  cargo_bay: { baseType: 'chest', tierMult: 1.5, tintHex: 0x64748b },
  landing_pad_unloading_bay: { baseType: 'chest', tierMult: 1.5, tintHex: 0x0ea5e9 },
  space_platform_hub: { baseType: 'chest', tierMult: 2.5, tintHex: 0xe2e8f0 },
  asteroid_collector: { baseType: 'chest', tierMult: 1.5, tintHex: 0xf59e0b },
  crusher: { baseType: 'assembler', tierMult: 1.0, tintHex: 0x94a3b8 },
  thruster: { baseType: 'chest', tierMult: 2.0, tintHex: 0xef4444 },
};

export interface CapytorioFootprint {
  /** Tile span along X (+East) */
  readonly width: number;
  /** Tile span along Z (+South) */
  readonly height: number;
}

/** Authentic Factorio 2.1.26 per-variant storage chest slot counts (16 wooden, 32 iron, 48 steel & logistic). */
export const CAPYTORIO_CHEST_SLOTS_BY_VARIANT: Readonly<Record<string, number>> = {
  wooden_chest: 16,
  iron_chest: 32,
  steel_chest: 48,
  active_provider_chest: 48,
  passive_provider_chest: 48,
  storage_chest: 48,
  buffer_chest: 48,
  requester_chest: 48,
  beeport: 14,
  cargo_wagon: 40,
  car: 80,
  tank: 80,
  capytron: 80,
  cargo_landing_pad: 80,
  cargo_bay: 20,
  landing_pad_unloading_bay: 20,
  space_platform_hub: 59,
  asteroid_collector: 39,
};

/** Default fallback slot count (wooden_chest = 16). Prefer `getCapytorioChestSlotCount(variantItemId)`. */
export const CAPYTORIO_CHEST_SLOTS = 16;
/** Default Factorio stack size for plates, belts, pipes, and custom items inside storage chests (player pocket remains unlimited). */
export const CAPYTORIO_CHEST_ITEMS_PER_SLOT = 100;
export const CAPYTORIO_CHEST_MAX_ITEMS = CAPYTORIO_CHEST_SLOTS * CAPYTORIO_CHEST_ITEMS_PER_SLOT;

export function getCapytorioChestSlotCount(variantItemId?: string | null): number {
  if (variantItemId) {
    const entityInv = CAPYTORIO_ENTITY_CATALOG[variantItemId]?.inventorySize;
    if (typeof entityInv === 'number' && entityInv > 0) return entityInv;
    const mapped = CAPYTORIO_CHEST_SLOTS_BY_VARIANT[variantItemId];
    if (typeof mapped === 'number' && mapped > 0) return mapped;
  }
  return CAPYTORIO_CHEST_SLOTS;
}

/**
 * Authentic Factorio 2.1.26 per-item stack sizes used strictly inside storage chests.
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
  rocket_fuel: 20,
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
  bee_frame: 50,
  low_density_structure: 50,
  uranium_235: 100,
  uranium_238: 100,
  uranium_fuel_cell: 50,
  depleted_uranium_fuel_cell: 50,
  barrel: 10,
  concrete: 100,
  hazard_concrete: 100,
  refined_concrete: 100,
  landfill: 100,
  foundation: 50,
  supercapacitor: 100,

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
  rail_ramp: 10,
  rail_support: 20,
  train_stop: 10,
  rail_signal: 50,
  rail_chain_signal: 50,
  locomotive: 5,
  cargo_wagon: 5,
  fluid_wagon: 5,
  car: 1,
  tank: 1,
  capytron: 1,
  worker_bee: 50,
  forager_bee: 50,
  beeport: 10,
  small_lamp: 50,
  power_switch: 10,
  programmable_speaker: 10,
  display_panel: 10,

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
  centrifuge: 10,
  solar_panel: 50,
  accumulator: 50,
  nuclear_reactor: 10,
  fusion_reactor: 1,
  lightning_collector: 20,
  heat_exchanger: 50,
  heat_pipe: 50,
  lab: 10,
  beacon: 20,
  rocket_silo: 1,
  cargo_landing_pad: 1,
  cargo_bay: 10,
  landing_pad_unloading_bay: 10,
  space_platform_hub: 1,
  asteroid_collector: 10,
  crusher: 10,
  thruster: 10,
  space_platform_foundation: 100,
  space_platform_starter_pack: 1,
  ice: 50,
  carbon: 50,
  metallic_asteroid_chunk: 1,
  carbonic_asteroid_chunk: 1,
  oxide_asteroid_chunk: 1,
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

  // Combat, Equipment & Science
  stone_wall: 100,
  gate: 50,
  land_mine: 100,
  radar: 50,
  gun_turret: 50,
  laser_turret: 50,
  flamethrower_turret: 50,
  rocket_turret: 10,
  firearm_magazine: 200,
  piercing_rounds_magazine: 200,
  uranium_rounds_magazine: 200,
  shotgun_shell: 200,
  piercing_shotgun_shell: 200,
  grenade: 100,
  cluster_grenade: 100,
  poison_capsule: 100,
  slowdown_capsule: 100,
  defender_bee_capsule: 100,
  distractor_bee_capsule: 100,
  destroyer_bee_capsule: 100,
  rocket: 100,
  explosive_rocket: 100,
  atomic_bomb: 10,
  cannon_shell: 100,
  explosive_cannon_shell: 100,
  uranium_cannon_shell: 100,
  explosive_uranium_cannon_shell: 100,
  flamethrower_ammo: 100,
  pistol: 5,
  submachine_gun: 5,
  shotgun: 5,
  combat_shotgun: 5,
  flamethrower: 5,
  rocket_launcher: 5,
  capytron_remote: 1,
  discharge_defense_remote: 1,
  artillery_targeting_remote: 1,
  teslagun: 5,
  railgun: 5,
  light_armor: 1,
  heavy_armor: 1,
  modular_armor: 1,
  power_armor: 1,
  power_armor_mk2: 1,
  mech_armor: 1,
  night_vision_equipment: 20,
  energy_shield_equipment: 20,
  energy_shield_mk2_equipment: 20,
  battery_mk3_equipment: 20,
  toolbelt_equipment: 20,
  personal_laser_defense_equipment: 20,
  discharge_defense_equipment: 20,
  automation_science_pack: 200,
  logistic_science_pack: 200,
  military_science_pack: 200,
  chemical_science_pack: 200,
  production_science_pack: 200,
  utility_science_pack: 200,
  space_science_pack: 200,
};

/**
 * Returns the authentic Factorio 2.1.26 (Base + Space Age) stack size for `itemId` (default 100).
 * Used for chest storage slots and machine fuel inventories; player pocket inventory stays unlimited.
 */
export function getCapytorioItemStackSize(itemId: CapytorioItemId): number {
  const atIdx = itemId.indexOf('@');
  const baseId = atIdx > 0 ? itemId.slice(0, atIdx) : itemId;
  const fromCatalog = CAPYTORIO_ITEM_CATALOG[baseId]?.stackSize;
  if (typeof fromCatalog === 'number' && fromCatalog >= 1) {
    return fromCatalog;
  }
  const fromEntity = CAPYTORIO_ENTITY_CATALOG[baseId]?.stackSize;
  if (typeof fromEntity === 'number' && fromEntity >= 1) {
    return fromEntity;
  }
  const configured = CAPYTORIO_ITEM_STACK_SIZES[baseId];
  return typeof configured === 'number' && configured >= 1
    ? configured
    : CAPYTORIO_CHEST_ITEMS_PER_SLOT;
}

/** Standard Factorio Space Age rocket payload capacity in grams (1,000 kg = 1,000,000 g). */
export const CAPYTORIO_ROCKET_LIFT_WEIGHT_GRAMS = 1_000_000;

/**
 * Returns the authentic Factorio 2.1.26 per-unit rocket weight in grams for `itemId`.
 * Returns `0` for empty IDs, virtual signals, or fluids. Solid items/entities without
 * an explicit `weightGrams` default to `ceil(1_000_000 / stackSize)`.
 */
export function getCapytorioItemWeightGrams(itemId: CapytorioItemId): number {
  if (!itemId) return 0;
  const atIdx = itemId.indexOf('@');
  const baseId = atIdx > 0 ? itemId.slice(0, atIdx) : itemId;
  if (!baseId || baseId.startsWith('signal_') || isCapytorioFluidId(baseId)) return 0;
  const hasItem = Object.prototype.hasOwnProperty.call(CAPYTORIO_ITEM_CATALOG, baseId);
  const hasEntity = Object.prototype.hasOwnProperty.call(CAPYTORIO_ENTITY_CATALOG, baseId);
  if (!hasItem && !hasEntity) return 0;
  const meta = hasItem ? CAPYTORIO_ITEM_CATALOG[baseId] : undefined;
  if (typeof meta?.weightGrams === 'number' && Number.isFinite(meta.weightGrams)) {
    return meta.weightGrams > 0 ? meta.weightGrams : 0;
  }
  const stackSize = Math.max(1, getCapytorioItemStackSize(baseId));
  return Math.ceil(CAPYTORIO_ROCKET_LIFT_WEIGHT_GRAMS / stackSize);
}

/**
 * Returns the authentic Factorio 2.1.26 rocket launch capacity (`floor(1_000_000 / weightGrams)`)
 * for `itemId`. Returns `0` for fluids, virtual/non-catalog signals, or overweight items (`> 1,000 kg`).
 * Solid catalog items/entities without an explicit `weightGrams` default to 1 stack per rocket.
 */
export function getCapytorioItemRocketCapacity(itemId: CapytorioItemId): number {
  const weightGrams = getCapytorioItemWeightGrams(itemId);
  if (weightGrams <= 0 || weightGrams > CAPYTORIO_ROCKET_LIFT_WEIGHT_GRAMS) {
    return 0;
  }
  return Math.floor(CAPYTORIO_ROCKET_LIFT_WEIGHT_GRAMS / weightGrams);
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
  for (const rawId in buffer) {
    if (!Object.prototype.hasOwnProperty.call(buffer, rawId)) continue;
    const rawQty = buffer[rawId];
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
 * Computes the exact maximum additional count of `itemId` that can fit into a storage chest
 * respecting authentic per-item stack sizes and any red-bar `slotLimit`.
 */
export function getCapytorioChestRemainingCapacityForItem(
  buffer: Partial<Record<CapytorioItemId, number>>,
  itemId: CapytorioItemId,
  slotLimit?: number | null,
  totalSlots: number = CAPYTORIO_CHEST_SLOTS
): number {
  if (!itemId || isCapytorioFluidId(itemId)) return 0;
  const safeSlots = Math.max(1, Math.floor(totalSlots));
  const activeLimit =
    typeof slotLimit === 'number' && Number.isFinite(slotLimit)
      ? Math.max(1, Math.min(safeSlots, Math.round(slotLimit)))
      : safeSlots;

  let otherSlotsUsed = 0;
  let currentItemQty = 0;
  for (const rawId in buffer) {
    if (!Object.prototype.hasOwnProperty.call(buffer, rawId)) continue;
    const qty = Math.max(0, Math.floor(buffer[rawId] ?? 0));
    if (qty <= 0) continue;
    if (rawId === itemId) {
      currentItemQty = qty;
    } else {
      otherSlotsUsed += Math.ceil(qty / getCapytorioItemStackSize(rawId));
    }
  }
  const availableSlots = Math.max(0, activeLimit - otherSlotsUsed);
  const stackSize = getCapytorioItemStackSize(itemId);
  return Math.max(0, availableSlots * stackSize - currentItemQty);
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

  for (const rawId in buffer) {
    if (!Object.prototype.hasOwnProperty.call(buffer, rawId)) continue;
    const rawQty = buffer[rawId];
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
  qualityDelta?: number;
}

export const CAPYTORIO_MODULE_IDS = [
  'speed_module',
  'speed_module_2',
  'speed_module_3',
  'efficiency_module',
  'efficiency_module_2',
  'efficiency_module_3',
  'productivity_module',
  'productivity_module_2',
  'productivity_module_3',
  'quality_module',
  'quality_module_2',
  'quality_module_3',
] as const;

export type CapytorioModuleId = (typeof CAPYTORIO_MODULE_IDS)[number];

/**
 * Single source of truth for Factorio 2.1.26 T1-T3 module bonuses used by CapytorioFactoryEngine and CapytorioPedia.
 */
export const CAPYTORIO_MODULE_EFFECTS: Readonly<Record<CapytorioModuleId, CapytorioModuleEffectSpec>> = {
  speed_module: { speedDelta: 0.2, powerDelta: 0.5, prodDelta: 0, qualityDelta: -0.01 },
  speed_module_2: { speedDelta: 0.3, powerDelta: 0.6, prodDelta: 0, qualityDelta: -0.015 },
  speed_module_3: { speedDelta: 0.5, powerDelta: 0.7, prodDelta: 0, qualityDelta: -0.025 },
  efficiency_module: { speedDelta: 0, powerDelta: -0.3, prodDelta: 0, qualityDelta: 0 },
  efficiency_module_2: { speedDelta: 0, powerDelta: -0.4, prodDelta: 0, qualityDelta: 0 },
  efficiency_module_3: { speedDelta: 0, powerDelta: -0.5, prodDelta: 0, qualityDelta: 0 },
  productivity_module: { speedDelta: -0.05, powerDelta: 0.4, prodDelta: 0.04, qualityDelta: 0 },
  productivity_module_2: { speedDelta: -0.1, powerDelta: 0.6, prodDelta: 0.06, qualityDelta: 0 },
  productivity_module_3: { speedDelta: -0.15, powerDelta: 0.8, prodDelta: 0.1, qualityDelta: 0 },
  quality_module: { speedDelta: -0.05, powerDelta: 0, prodDelta: 0, qualityDelta: 0.01 },
  quality_module_2: { speedDelta: -0.05, powerDelta: 0, prodDelta: 0, qualityDelta: 0.02 },
  quality_module_3: { speedDelta: -0.05, powerDelta: 0, prodDelta: 0, qualityDelta: 0.025 },
};

export const CAPYTORIO_BEACON_SPEC = {
  supplyAreaDistance: 3,
  supplyAreaTiles: 9,
  moduleSlots: 2,
  baseSpeedBonus: 0,
  transmissionEfficiency: 1.5, // Factorio 2.0 diminishing-returns profile: 1.5 / sqrt(n)
  broadcastsProductivity: false,
  broadcastsQuality: false,
} as const;

/**
 * Zero-allocation integer tile-footprint AABB overlap test for Factorio's Beacon supply area.
 * A 3x3 Beacon at `(beaconGx, beaconGz)` with `supplyAreaDistance = 3` covers the 9x9 square
 * `[beaconGx - 3 .. beaconGx + 5] x [beaconGz - 3 .. beaconGz + 5]`.
 */
export function doesBeaconCoverMachine(
  beaconGx: number,
  beaconGz: number,
  beaconWidth: number,
  beaconHeight: number,
  machineGx: number,
  machineGz: number,
  machineWidth: number,
  machineHeight: number,
  supplyAreaDistance: number = CAPYTORIO_BEACON_SPEC.supplyAreaDistance
): boolean {
  return (
    machineGx <= beaconGx + beaconWidth - 1 + supplyAreaDistance &&
    machineGx + machineWidth - 1 >= beaconGx - supplyAreaDistance &&
    machineGz <= beaconGz + beaconHeight - 1 + supplyAreaDistance &&
    machineGz + machineHeight - 1 >= beaconGz - supplyAreaDistance
  );
}

/** Authentic Factorio 2.1.26 chemical fuel energy values in Megajoules (MJ). */
export const CAPYTORIO_FUEL_ENERGY_MJ: Readonly<Record<string, number>> = {
  wood: 2.0,
  coal: 4.0,
  solid_fuel: 12.0,
  rocket_fuel: 100.0,
  nuclear_fuel: 1210.0,
  yuzu_sap: 3.0,
  orange: 2.0,
  carbon: 2.0,
  lotus_jelly: 1.0,
  yuzu_mash: 1.0,
  spoilage: 0.25,
};

/** Authentic Factorio 2.1.26 burner machine thermal power draw in Megawatts (MW) while active. */
export const CAPYTORIO_BURNER_POWER_MW: Readonly<Record<string, number>> = {
  boiler: 1.8,
  heating_tower: 40.0,
  burner_mining_drill: 0.15,
  stone_furnace: 0.09,
  steel_furnace: 0.09,
  burner_inserter: 0.144,
};

/** Authentic Factorio 2.0/2.1 Heating Tower thermal efficiency (250%: 40 MW thermal output from 16 MW fuel draw). */
export const CAPYTORIO_HEATING_TOWER_EFFICIENCY = 2.5;

/** Authentic Factorio 2.1.26 Uranium fuel cell burn duration inside a Nuclear reactor (8 GJ / 40 MW = 200s). */
export const CAPYTORIO_URANIUM_FUEL_CELL_BURN_SEC = 200.0;

/** Reference thermal draw (0.4 MW -> coal 10s, wood 5s) for legacy unconnected steam-engine direct-fuel fallback. */
export const CAPYTORIO_LEGACY_GENERATOR_FUEL_POWER_MW = 0.4;

/**
 * Factorio C++ inserter automatic fuel loading cap (`5` fuel items, capped by fuel inventory capacity).
 * Manual loading allows up to `fuel_inventory_size * stack_size` items.
 */
export const CAPYTORIO_BURNER_AUTO_INSERT_FUEL_LIMIT = 5;

const FALLBACK_FUEL_INVENTORY_SLOTS: Readonly<Record<string, number>> = {
  nuclear_reactor: 1,
  heating_tower: 2,
  fusion_reactor: 1,
  boiler: 1,
  burner_mining_drill: 1,
  stone_furnace: 1,
  steel_furnace: 1,
  burner_inserter: 1,
  biochamber: 1,
  captive_sausage_dog_kennel: 1,
  car: 1,
  tank: 2,
  locomotive: 3,
};

const FALLBACK_BURNT_INVENTORY_SLOTS: Readonly<Record<string, number>> = {
  nuclear_reactor: 1,
  heating_tower: 2,
  biochamber: 1,
};

/**
 * Returns the authentic Factorio 2.1.26 `fuel_inventory_size` (slot count) for a machine.
 */
export function getCapytorioFuelInventorySlots(m: {
  type?: CapytorioMachineType;
  variantItemId?: string;
}): number {
  const v = m.variantItemId;
  if (v === 'heat_exchanger') return 0;
  if (v) {
    const fromCatalog = CAPYTORIO_ENTITY_CATALOG[v]?.fuelInventorySize;
    if (typeof fromCatalog === 'number' && Number.isFinite(fromCatalog) && fromCatalog >= 1) {
      return Math.floor(fromCatalog);
    }
    const fallback = FALLBACK_FUEL_INVENTORY_SLOTS[v];
    if (typeof fallback === 'number') {
      return fallback;
    }
  }
  return 1;
}

/**
 * Returns the hard manual fuel buffer item cap (`fuel_inventory_size * stack_size`) for a machine
 * and fuel item (e.g. Nuclear reactor + Uranium fuel cell = `1 * 50 = 50`; Nuclear fuel = `1 * 1 = 1`).
 */
export function getCapytorioFuelInventoryMaxCount(
  m: { type?: CapytorioMachineType; variantItemId?: string },
  fuelItemId: CapytorioItemId
): number {
  const slots = getCapytorioFuelInventorySlots(m);
  return slots > 0 ? slots * getCapytorioItemStackSize(fuelItemId) : 0;
}

/**
 * Returns the Factorio inserter automatic fuel cap: `min(5, fuel_inventory_size * stack_size)`.
 */
export function getCapytorioInserterFuelInsertLimit(
  m: { type?: CapytorioMachineType; variantItemId?: string },
  fuelItemId: CapytorioItemId
): number {
  return Math.min(
    CAPYTORIO_BURNER_AUTO_INSERT_FUEL_LIMIT,
    getCapytorioFuelInventoryMaxCount(m, fuelItemId)
  );
}

/**
 * Returns the authentic Factorio 2.1.26 `burnt_inventory_size` (slot count) for a machine (`0` if none).
 */
export function getCapytorioBurntInventorySlots(m: {
  type?: CapytorioMachineType;
  variantItemId?: string;
}): number {
  const v = m.variantItemId;
  if (!v) return 0;
  const fromCatalog = CAPYTORIO_ENTITY_CATALOG[v]?.burntInventorySize;
  if (typeof fromCatalog === 'number' && Number.isFinite(fromCatalog) && fromCatalog >= 1) {
    return Math.floor(fromCatalog);
  }
  const fallback = FALLBACK_BURNT_INVENTORY_SLOTS[v];
  return typeof fallback === 'number' ? fallback : 0;
}

/**
 * Returns the burnt result inventory item cap (`burnt_inventory_size * stack_size`) for a machine
 * and spent-fuel item (e.g. Nuclear reactor + Depleted uranium fuel cell = `1 * 50 = 50`).
 */
export function getCapytorioBurntInventoryMaxCount(
  m: { type?: CapytorioMachineType; variantItemId?: string },
  burntItemId: CapytorioItemId
): number {
  const slots = getCapytorioBurntInventorySlots(m);
  return slots > 0 ? slots * getCapytorioItemStackSize(burntItemId) : 0;
}

export const CAPYTORIO_FUEL_PRIORITY_ORDER: readonly CapytorioItemId[] = [
  'nuclear_fuel',
  'rocket_fuel',
  'uranium_fuel_cell',
  'solid_fuel',
  'coal',
  'yuzu_sap',
  'wood',
  'carbon',
  'orange',
  'lotus_jelly',
  'yuzu_mash',
  'spoilage',
];

export function isCapytorioChemicalFuelItem(itemId: string | null | undefined): boolean {
  return Boolean(itemId && Object.prototype.hasOwnProperty.call(CAPYTORIO_FUEL_ENERGY_MJ, itemId));
}

export function isCapytorioLegacyGeneratorFuelItem(itemId: string | null | undefined): boolean {
  return itemId === 'uranium_fuel_cell' || isCapytorioChemicalFuelItem(itemId);
}

export function getCapytorioLegacyGeneratorFuelDurationSec(itemId: string | null | undefined): number {
  if (!itemId) return 0;
  if (itemId === 'uranium_fuel_cell') return CAPYTORIO_URANIUM_FUEL_CELL_BURN_SEC;
  const mj = getCapytorioFuelEnergyMj(itemId);
  return mj > 0 ? mj / CAPYTORIO_LEGACY_GENERATOR_FUEL_POWER_MW : 0;
}

export function getCapytorioFuelEnergyMj(itemId: string | null | undefined): number {
  if (!itemId) return 0;
  return CAPYTORIO_FUEL_ENERGY_MJ[itemId] ?? 0;
}

export function getCapytorioBurnerPowerMw(m: {
  type: CapytorioMachineType;
  variantItemId?: string;
  quality?: string;
}): number {
  if (m.variantItemId === 'heat_exchanger') return 0;
  let baseMw = 0;
  if (m.variantItemId && Object.prototype.hasOwnProperty.call(CAPYTORIO_BURNER_POWER_MW, m.variantItemId)) {
    baseMw = CAPYTORIO_BURNER_POWER_MW[m.variantItemId];
  } else if (m.type === 'boiler') {
    baseMw = 1.8;
  }
  if (baseMw > 0 && (m.type === 'boiler' || m.variantItemId === 'boiler')) {
    return baseMw * getCapytorioQualityStatMultiplierFast(m.quality);
  }
  return baseMw;
}

export function getCapytorioBurnerEfficiency(m: {
  type?: CapytorioMachineType;
  variantItemId?: string;
}): number {
  return m.variantItemId === 'heating_tower' ? CAPYTORIO_HEATING_TOWER_EFFICIENCY : 1.0;
}

/**
 * Returns how many active seconds 1 unit of `itemId` burns inside burner machine `m`.
 * Boilers use authentic Factorio MJ/MW scaling (`4 MJ / (1.8 MW * quality)` for coal at full steam load,
 * scaled gracefully when throttled); Heating towers apply 250% efficiency (`40 MW / 2.5 = 16 MW` fuel draw);
 * burner drills (150 kW), furnaces (90 kW), and burner inserters (144 kW) scale proportionally from exact MJ values.
 */
export function getCapytorioBurnerFuelDurationSec(
  itemId: CapytorioItemId,
  m: { type: CapytorioMachineType; variantItemId?: string; quality?: string }
): number {
  if (m.variantItemId === 'heat_exchanger') return 0;
  const mj = getCapytorioFuelEnergyMj(itemId);
  const mw = getCapytorioBurnerPowerMw(m);
  if (mw > 0) {
    if (mj <= 0) return 0;
    const eff = getCapytorioBurnerEfficiency(m);
    return mj / Math.max(0.01, mw / eff);
  }
  return getCapytorioLegacyGeneratorFuelDurationSec(itemId);
}

/**
 * Returns true if `itemId` belongs to machine `m`'s fuel inventory (filtering out smeltable ores
 * that share `m.inputBuffer` on burner furnaces). Zero heap allocations.
 */
export function isCapytorioMachineFuelBufferItem(
  m: { type: CapytorioMachineType; variantItemId?: string },
  itemId: string | null | undefined
): boolean {
  if (!itemId || m.variantItemId === 'heat_exchanger') return false;
  if (m.variantItemId === 'nuclear_reactor') {
    return itemId === 'uranium_fuel_cell';
  }
  if (m.variantItemId === 'biochamber') {
    return itemId === 'nutrients';
  }
  if (isCapytorioBurnerMachine(m)) {
    return isCapytorioChemicalFuelItem(itemId);
  }
  if (isCapytorioFuelGenerator(m)) {
    return isCapytorioLegacyGeneratorFuelItem(itemId);
  }
  return false;
}

/**
 * Computes the exact remaining manual capacity for `fuelItemId` in machine `m`'s shared
 * `fuel_inventory_size` slots (zero allocations; ignores non-fuel items like smeltable ore).
 */
export function getCapytorioFuelInventoryRemainingCapacity(
  m: { type: CapytorioMachineType; variantItemId?: string },
  buffer: Partial<Record<CapytorioItemId, number>>,
  fuelItemId: CapytorioItemId
): number {
  if (!isCapytorioMachineFuelBufferItem(m, fuelItemId)) return 0;
  const totalSlots = getCapytorioFuelInventorySlots(m);
  if (totalSlots <= 0) return 0;

  let otherFuelSlotsUsed = 0;
  let currentItemQty = 0;
  for (const rawId in buffer) {
    if (!Object.prototype.hasOwnProperty.call(buffer, rawId)) continue;
    if (!isCapytorioMachineFuelBufferItem(m, rawId)) continue;
    const qty = Math.max(0, Math.floor(buffer[rawId] ?? 0));
    if (qty <= 0) continue;
    if (rawId === fuelItemId) {
      currentItemQty = qty;
    } else {
      otherFuelSlotsUsed += Math.ceil(qty / getCapytorioItemStackSize(rawId));
    }
  }
  const availableSlots = Math.max(0, totalSlots - otherFuelSlotsUsed);
  const stackSize = getCapytorioItemStackSize(fuelItemId);
  return Math.max(0, availableSlots * stackSize - currentItemQty);
}

/**
 * Computes the exact remaining automatic inserter fuel capacity for `fuelItemId` in machine `m`,
 * respecting both shared `fuel_inventory_size` slots and Factorio's 5-item auto-insert limit.
 */
export function getCapytorioInserterFuelRemainingCapacity(
  m: { type: CapytorioMachineType; variantItemId?: string },
  buffer: Partial<Record<CapytorioItemId, number>>,
  fuelItemId: CapytorioItemId
): number {
  const slotRoom = getCapytorioFuelInventoryRemainingCapacity(m, buffer, fuelItemId);
  if (slotRoom <= 0) return 0;

  let curTotalFuel = 0;
  for (const rawId in buffer) {
    if (!Object.prototype.hasOwnProperty.call(buffer, rawId)) continue;
    if (!isCapytorioMachineFuelBufferItem(m, rawId)) continue;
    const qty = Math.max(0, Math.floor(buffer[rawId] ?? 0));
    if (qty > 0) curTotalFuel += qty;
  }
  const autoRoom = Math.max(0, CAPYTORIO_BURNER_AUTO_INSERT_FUEL_LIMIT - curTotalFuel);
  return Math.min(slotRoom, autoRoom);
}

/**
 * Computes the effective total fuel item capacity of machine `m` for HUD/inspection bars,
 * honoring shared `fuel_inventory_size` slots and buffered fuel stack sizes (defaults to coal/cell stack).
 */
export function computeEffectiveFuelInventoryCapacity(
  m: { type: CapytorioMachineType; variantItemId?: string },
  buffer: Partial<Record<CapytorioItemId, number>>
): number {
  if (m.variantItemId === 'heat_exchanger') return 0;
  const totalSlots = getCapytorioFuelInventorySlots(m);
  if (totalSlots <= 0) return 0;

  const defaultStack =
    m.variantItemId === 'nuclear_reactor'
      ? getCapytorioItemStackSize('uranium_fuel_cell')
      : getCapytorioItemStackSize('coal');

  let usedSlots = 0;
  let usedCapacity = 0;
  let dominantStack = defaultStack;
  let dominantQty = 0;

  for (const rawId in buffer) {
    if (!Object.prototype.hasOwnProperty.call(buffer, rawId)) continue;
    if (!isCapytorioMachineFuelBufferItem(m, rawId)) continue;
    const qty = Math.max(0, Math.floor(buffer[rawId] ?? 0));
    if (qty <= 0) continue;
    const stack = getCapytorioItemStackSize(rawId);
    const slots = Math.ceil(qty / stack);
    usedSlots += slots;
    usedCapacity += slots * stack;
    if (qty > dominantQty) {
      dominantQty = qty;
      dominantStack = stack;
    }
  }

  const remainingSlots = Math.max(0, totalSlots - usedSlots);
  return usedCapacity + remainingSlots * dominantStack;
}

/** Authentic Factorio 2.1.26 Gun turret ammo magazine IDs (highest damage first for quick-load). */
export const CAPYTORIO_GUN_TURRET_AMMO_IDS: readonly CapytorioItemId[] = [
  'uranium_rounds_magazine',
  'piercing_rounds_magazine',
  'firearm_magazine',
];

export const CAPYTORIO_ROCKET_TURRET_AMMO_IDS: readonly CapytorioItemId[] = [
  'explosive_rocket',
  'rocket',
  'capture_robot_rocket',
];

export const CAPYTORIO_ARTILLERY_TURRET_AMMO_IDS: readonly CapytorioItemId[] = ['artillery_shell'];
export const CAPYTORIO_RAILGUN_TURRET_AMMO_IDS: readonly CapytorioItemId[] = ['railgun_ammo'];

/** Factorio inserter automatic ammo-load cap for Gun/Rocket/Railgun turrets (10; Artillery = 15). */
export const CAPYTORIO_GUN_TURRET_AUTO_INSERT_AMMO_LIMIT = 10;
export const CAPYTORIO_ARTILLERY_TURRET_AMMO_STACK_LIMIT = 15;

export function isCapytorioGunTurretAmmoItem(itemId: string): boolean {
  return (
    itemId === 'firearm_magazine' ||
    itemId === 'piercing_rounds_magazine' ||
    itemId === 'uranium_rounds_magazine'
  );
}

/**
 * Returns the authentic Factorio 2.1.26 allowed ammo item IDs for an ammo turret (highest-tier first).
 */
export function getCapytorioTurretAllowedAmmoIds(
  variantItemId?: string | null
): readonly CapytorioItemId[] {
  if (variantItemId === 'gun_turret') return CAPYTORIO_GUN_TURRET_AMMO_IDS;
  if (variantItemId === 'rocket_turret') return CAPYTORIO_ROCKET_TURRET_AMMO_IDS;
  if (variantItemId === 'artillery_turret') return CAPYTORIO_ARTILLERY_TURRET_AMMO_IDS;
  if (variantItemId === 'railgun_turret') return CAPYTORIO_RAILGUN_TURRET_AMMO_IDS;
  return [];
}

export function isCapytorioAmmoTurretVariant(variantItemId?: string | null): boolean {
  return (
    variantItemId === 'gun_turret' ||
    variantItemId === 'rocket_turret' ||
    variantItemId === 'artillery_turret' ||
    variantItemId === 'railgun_turret'
  );
}

export function isCapytorioAmmoItemForTurret(
  variantItemId: string | undefined | null,
  itemId: string
): boolean {
  const atIdx = itemId.indexOf('@');
  const baseId = atIdx >= 0 ? itemId.slice(0, atIdx) : itemId;
  const allowed = getCapytorioTurretAllowedAmmoIds(variantItemId);
  for (let i = 0; i < allowed.length; i++) {
    if (allowed[i] === baseId) return true;
  }
  return false;
}

/**
 * Returns the authentic Factorio 2.1.26 ammo `inventory_size` (slot count) for an ammo turret (`1`).
 */
export function getCapytorioTurretAmmoInventorySlots(variantItemId?: string | null): number {
  if (!isCapytorioAmmoTurretVariant(variantItemId)) return 0;
  const fromCatalog = variantItemId ? CAPYTORIO_ENTITY_CATALOG[variantItemId]?.inventorySize : undefined;
  if (typeof fromCatalog === 'number' && Number.isFinite(fromCatalog) && fromCatalog >= 1) {
    return Math.floor(fromCatalog);
  }
  return 1;
}

export const CAPYTORIO_ARTILLERY_WAGON_AMMO_STACK_LIMIT = 100;
export const CAPYTORIO_FLAMETHROWER_TURRET_FLUID_BUFFER_SIZE = 100;
export const CAPYTORIO_FLAMETHROWER_TURRET_MIN_RANGE = 6;
export const CAPYTORIO_ROCKET_TURRET_MIN_RANGE = 15;

/**
 * Returns the per-slot ammo stack limit for a turret (`15` for Artillery turret's `ammo_stack_limit`,
 * otherwise the ammo item's authentic stack size).
 */
export function getCapytorioTurretAmmoSlotStackLimit(
  variantItemId: string | undefined | null,
  ammoItemId: CapytorioItemId
): number {
  const fromCatalog = variantItemId ? CAPYTORIO_ENTITY_CATALOG[variantItemId]?.ammoStackLimit : undefined;
  if (typeof fromCatalog === 'number' && Number.isFinite(fromCatalog) && fromCatalog >= 1) {
    return Math.floor(fromCatalog);
  }
  if (variantItemId === 'artillery_turret') {
    return CAPYTORIO_ARTILLERY_TURRET_AMMO_STACK_LIMIT;
  }
  const atIdx = ammoItemId.indexOf('@');
  const baseId = atIdx >= 0 ? ammoItemId.slice(0, atIdx) : ammoItemId;
  return getCapytorioItemStackSize(baseId);
}

export function getCapytorioArtilleryWagonAmmoStackLimit(): number {
  const fromCatalog = CAPYTORIO_ENTITY_CATALOG.artillery_wagon?.ammoStackLimit;
  if (typeof fromCatalog === 'number' && Number.isFinite(fromCatalog) && fromCatalog >= 1) {
    return Math.floor(fromCatalog);
  }
  return CAPYTORIO_ARTILLERY_WAGON_AMMO_STACK_LIMIT;
}

export function getCapytorioTurretMinRangeTiles(variantItemId?: string | null): number {
  if (!variantItemId) return 0;
  const fromCatalog = CAPYTORIO_ENTITY_CATALOG[variantItemId]?.minRange;
  if (typeof fromCatalog === 'number' && Number.isFinite(fromCatalog) && fromCatalog > 0) {
    return fromCatalog;
  }
  if (variantItemId === 'flamethrower_turret') return CAPYTORIO_FLAMETHROWER_TURRET_MIN_RANGE;
  if (variantItemId === 'rocket_turret') return CAPYTORIO_ROCKET_TURRET_MIN_RANGE;
  return 0;
}

export function getCapytorioTurretRotationSpeedRadPerSec(variantItemId?: string | null): number {
  if (!variantItemId) return 4.5;
  const fromCatalog = CAPYTORIO_ENTITY_CATALOG[variantItemId]?.rotationSpeed;
  if (typeof fromCatalog === 'number' && Number.isFinite(fromCatalog) && fromCatalog > 0) {
    return fromCatalog;
  }
  switch (variantItemId) {
    case 'gun_turret':
      return 5.5;
    case 'laser_turret':
      return 6.0;
    case 'flamethrower_turret':
      return 3.0;
    case 'tesla_turret':
      return 4.5;
    case 'rocket_turret':
      return 3.5;
    case 'railgun_turret':
      return 1.5;
    case 'artillery_turret':
      return 1.8;
    default:
      return 4.5;
  }
}

type CapytorioTurretQualityTier = 'normal' | 'uncommon' | 'rare' | 'epic' | 'legendary';

const CAPYTORIO_TURRET_QUALITY_RANGE_MULT: Readonly<Record<CapytorioTurretQualityTier, number>> = Object.freeze({
  normal: 1.0,
  uncommon: 1.1,
  rare: 1.2,
  epic: 1.3,
  legendary: 1.5,
});

function normalizeTurretQualityTier(raw?: string | null): CapytorioTurretQualityTier {
  if (raw === 'uncommon' || raw === 'rare' || raw === 'epic' || raw === 'legendary') {
    return raw;
  }
  return 'normal';
}

/**
 * Factorio 2.0/2.1 Space Age turret range quality scaling (`+0% / +10% / +20% / +30% / +50%`).
 */
export function getCapytorioTurretQualityRangeMultiplier(
  quality?: string | null
): number {
  if (!quality) return 1.0;
  return CAPYTORIO_TURRET_QUALITY_RANGE_MULT[normalizeTurretQualityTier(quality)];
}

/**
 * Converts a cardinal `CapytorioDirection` (0=N/-Z, 1=E/+X, 2=S/+Z, 3=W/-X) to the
 * turret aim-yaw convention `atan2(-dx, -dz)`.
 */
export function dirToTurretAimYaw(dir: CapytorioDirection): number {
  switch (dir & 3) {
    case 1:
      return -Math.PI * 0.5;
    case 2:
      return Math.PI;
    case 3:
      return Math.PI * 0.5;
    default:
      return 0;
  }
}

/**
 * Converts an 8-way turret facing (`0=N, 1=NE, 2=E, 3=SE, 4=S, 5=SW, 6=W, 7=NW`)
 * to the turret aim-yaw convention `atan2(-dx, -dz)` wrapped to `(-PI, PI]`.
 */
export function dir8ToTurretAimYaw(dir8: number): number {
  let yaw = -((dir8 & 7) * (Math.PI * 0.25));
  if (yaw <= -Math.PI) yaw += Math.PI * 2;
  return yaw;
}

export interface TurretYawStepResult {
  nextYaw: number;
  aligned: boolean;
}

const _sharedTurretYawStepScratch: TurretYawStepResult = {
  nextYaw: 0,
  aligned: false,
};

function wrapSharedTurretAnglePi(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Zero-allocation angular turret slew solver. Advances `currentYaw` toward `targetYaw`
 * by at most `maxTurnRad` and reports whether the barrel is aligned within firing tolerance.
 */
export function stepTurretYawTowardTarget(
  currentYaw: number,
  targetYaw: number,
  maxTurnRad: number,
  out: TurretYawStepResult = _sharedTurretYawStepScratch
): TurretYawStepResult {
  const safeCur = Number.isFinite(currentYaw) ? wrapSharedTurretAnglePi(currentYaw) : 0;
  const safeTarget = Number.isFinite(targetYaw) ? wrapSharedTurretAnglePi(targetYaw) : 0;
  const safeMaxTurn = Number.isFinite(maxTurnRad) && maxTurnRad > 0 ? maxTurnRad : 0;
  const delta = wrapSharedTurretAnglePi(safeTarget - safeCur);
  if (Math.abs(delta) <= safeMaxTurn) {
    out.nextYaw = safeTarget;
    out.aligned = true;
    return out;
  }
  const nextYaw = wrapSharedTurretAnglePi(safeCur + (delta >= 0 ? safeMaxTurn : -safeMaxTurn));
  const rem = Math.abs(wrapSharedTurretAnglePi(safeTarget - nextYaw));
  out.nextYaw = nextYaw;
  out.aligned = rem <= 0.14;
  return out;
}

export interface ResolvedGunTurretAmmo {
  bufferKey: CapytorioItemId | null;
  baseItemId: 'firearm_magazine' | 'piercing_rounds_magazine' | 'uranium_rounds_magazine' | null;
  quality: CapytorioTurretQualityTier;
  rawDamage: number;
  shotsPerMagazine: number;
}

const _sharedGunAmmoResolveScratch: ResolvedGunTurretAmmo = {
  bufferKey: null,
  baseItemId: null,
  quality: 'normal',
  rawDamage: 0,
  shotsPerMagazine: 10,
};

function getBaseGunMagazineDamage(baseId: string): number {
  if (baseId === 'uranium_rounds_magazine') return 24;
  if (baseId === 'piercing_rounds_magazine') return 8;
  if (baseId === 'firearm_magazine') return 5;
  return 0;
}

export function getGunAmmoRawDamageWithQuality(ammoKey: string | null | undefined): number {
  if (!ammoKey) return 0;
  const atIdx = ammoKey.indexOf('@');
  if (atIdx < 0) return getBaseGunMagazineDamage(ammoKey);
  const base = getBaseGunMagazineDamage(ammoKey.slice(0, atIdx));
  if (base <= 0) return 0;
  return base * getCapytorioQualityStatMultiplierFast(normalizeTurretQualityTier(ammoKey.slice(atIdx + 1)));
}

/**
 * Zero-allocation resolver selecting the highest effective damage gun magazine
 * (including quality-encoded keys such as `piercing_rounds_magazine@legendary`)
 * from a gun turret's `inputBuffer`.
 */
export function resolveBestGunTurretAmmo(
  inputBuffer: Partial<Record<CapytorioItemId, number>>,
  out: ResolvedGunTurretAmmo = _sharedGunAmmoResolveScratch
): ResolvedGunTurretAmmo {
  out.bufferKey = null;
  out.baseItemId = null;
  out.quality = 'normal';
  out.rawDamage = 0;
  out.shotsPerMagazine = 10;

  let bestDamage = 0;
  for (const rawKey in inputBuffer) {
    const qty = inputBuffer[rawKey];
    if (!qty || qty <= 0) continue;
    const atIdx = rawKey.indexOf('@');
    const baseId = atIdx >= 0 ? rawKey.slice(0, atIdx) : rawKey;
    const quality: CapytorioTurretQualityTier =
      atIdx >= 0 ? normalizeTurretQualityTier(rawKey.slice(atIdx + 1)) : 'normal';
    const baseRaw = getBaseGunMagazineDamage(baseId);
    if (baseRaw <= 0) continue;
    const effectiveRaw = baseRaw * getCapytorioQualityStatMultiplierFast(quality);
    if (effectiveRaw > bestDamage) {
      bestDamage = effectiveRaw;
      out.bufferKey = rawKey;
      out.baseItemId = baseId as ResolvedGunTurretAmmo['baseItemId'];
      out.quality = quality;
      out.rawDamage = effectiveRaw;
      out.shotsPerMagazine = 10;
    }
  }
  return out;
}

const SHARED_CARDINAL_DX: readonly [number, number, number, number] = [0, 1, 0, -1];
const SHARED_CARDINAL_DZ: readonly [number, number, number, number] = [-1, 0, 1, 0];

/**
 * Zero-allocation directional forward-cone check (used by Railgun 40-deg firing cone & directional turrets).
 */
export function isTargetInDirectionalCone(
  originLx: number,
  originLz: number,
  facingDir: CapytorioDirection,
  targetLx: number,
  targetLz: number,
  maxRangeMeters: number,
  coneFullArcDeg: number,
  minRangeMeters: number = 0
): boolean {
  const dx = targetLx - originLx;
  const dz = targetLz - originLz;
  const dSq = dx * dx + dz * dz;
  if (!Number.isFinite(dSq) || dSq > maxRangeMeters * maxRangeMeters) return false;
  if (minRangeMeters > 0 && dSq < minRangeMeters * minRangeMeters) return false;
  if (coneFullArcDeg >= 359.999) return true;
  if (dSq < 1e-8) return minRangeMeters <= 0;
  const dirIdx = (Math.floor(facingDir) & 3) as CapytorioDirection;
  const fx = SHARED_CARDINAL_DX[dirIdx];
  const fz = SHARED_CARDINAL_DZ[dirIdx];
  const cosAngle = (dx * fx + dz * fz) / Math.sqrt(dSq);
  const halfRad = (coneFullArcDeg * Math.PI) / 360;
  return cosAngle >= Math.cos(halfRad) - 1e-6;
}

/**
 * Zero-allocation piercing ray test for Railgun turrets (matches Factorio Space Age
 * piercing railgun slug hitting all targets along the firing beam with `buildingDamageRatio = 0`).
 */
export function isPointOnRailgunPiercingRay(
  originLx: number,
  originLz: number,
  dirX: number,
  dirZ: number,
  targetLx: number,
  targetLz: number,
  maxRangeMeters: number,
  halfWidthMeters: number = 1.85
): boolean {
  const dx = targetLx - originLx;
  const dz = targetLz - originLz;
  const proj = dx * dirX + dz * dirZ;
  if (!Number.isFinite(proj) || proj < 0 || proj > maxRangeMeters) return false;
  const perp = Math.abs(dx * -dirZ + dz * dirX);
  return perp <= halfWidthMeters;
}

export function getCapytorioFlamethrowerFluidBufferSize(): number {
  const fromCatalog = CAPYTORIO_ENTITY_CATALOG.flamethrower_turret?.fluidBufferSize;
  if (typeof fromCatalog === 'number' && Number.isFinite(fromCatalog) && fromCatalog >= 1) {
    return Math.floor(fromCatalog);
  }
  return CAPYTORIO_FLAMETHROWER_TURRET_FLUID_BUFFER_SIZE;
}

/**
 * Returns how many additional `itemId` rounds can be manually loaded into an ammo turret's
 * `inventory_size = 1` ammo inventory (enforces 1-slot exclusivity and slot stack limit; zero allocations).
 */
export function getCapytorioTurretManualAmmoRemainingCapacity(
  variantItemId: string | undefined,
  inputBuffer: Partial<Record<CapytorioItemId, number>>,
  itemId: CapytorioItemId
): number {
  if (!isCapytorioAmmoItemForTurret(variantItemId, itemId)) return 0;
  const totalSlots = getCapytorioTurretAmmoInventorySlots(variantItemId);
  if (totalSlots <= 0) return 0;

  let usedByOthers = 0;
  for (const rawKey in inputBuffer) {
    if (rawKey === itemId) continue;
    const qty = Math.max(0, Math.floor(inputBuffer[rawKey] ?? 0));
    if (qty <= 0) continue;
    if (!isCapytorioAmmoItemForTurret(variantItemId, rawKey)) continue;
    usedByOthers += Math.ceil(qty / getCapytorioTurretAmmoSlotStackLimit(variantItemId, rawKey));
  }
  const availableSlots = Math.max(0, totalSlots - usedByOthers);
  if (availableSlots <= 0) return 0;

  const stackLimit = getCapytorioTurretAmmoSlotStackLimit(variantItemId, itemId);
  const currentQty = Math.max(0, Math.floor(inputBuffer[itemId] ?? 0));
  return Math.max(0, availableSlots * stackLimit - currentQty);
}

/**
 * Returns how many additional `itemId` rounds an inserter may auto-load into an ammo turret,
 * honoring both `inventory_size = 1` slot exclusivity and Factorio's `automated_ammo_count` (10, or 15 for artillery).
 */
export function getCapytorioTurretInserterAmmoRemainingCapacity(
  variantItemId: string | undefined,
  inputBuffer: Partial<Record<CapytorioItemId, number>>,
  itemId: CapytorioItemId
): number {
  const manualRoom = getCapytorioTurretManualAmmoRemainingCapacity(
    variantItemId,
    inputBuffer,
    itemId
  );
  if (manualRoom <= 0) return 0;
  const currentQty = Math.max(0, Math.floor(inputBuffer[itemId] ?? 0));
  const autoLimit =
    variantItemId === 'artillery_turret'
      ? getCapytorioTurretAmmoSlotStackLimit('artillery_turret', itemId)
      : CAPYTORIO_GUN_TURRET_AUTO_INSERT_AMMO_LIMIT;
  const autoRoom = Math.max(0, autoLimit - currentQty);
  return Math.min(manualRoom, autoRoom);
}

export const getCapytorioGunTurretManualAmmoRemainingCapacity =
  getCapytorioTurretManualAmmoRemainingCapacity;
export const getCapytorioGunTurretInserterAmmoRemainingCapacity =
  getCapytorioTurretInserterAmmoRemainingCapacity;

/** Zero-allocation base item ID extraction for quality-suffixed keys (`item@rare` -> `item`). */
export function extractBaseItemIdFast(itemKey: string): string {
  const atIdx = itemKey.indexOf('@');
  return atIdx > 0 ? itemKey.slice(0, atIdx) : itemKey;
}

// =========================================================================
// Factorio 2.1.26 Split / Specialized Inventory Helpers
// (Beeport 7+7, Agricultural Tower 3+3, Recycler 12, Lab/Biolab 1/pack)
// =========================================================================

export const CAPYTORIO_BEEPORT_ROBOT_SLOTS = 7;
export const CAPYTORIO_BEEPORT_MATERIAL_SLOTS = 7;

export function getCapytorioBeeportRobotSlots(): number {
  const fromCatalog = CAPYTORIO_ENTITY_CATALOG.beeport?.robotSlotsCount;
  if (typeof fromCatalog === 'number' && Number.isFinite(fromCatalog) && fromCatalog >= 1) {
    return Math.floor(fromCatalog);
  }
  return CAPYTORIO_BEEPORT_ROBOT_SLOTS;
}

export function getCapytorioBeeportMaterialSlots(): number {
  const fromCatalog = CAPYTORIO_ENTITY_CATALOG.beeport?.materialSlotsCount;
  if (typeof fromCatalog === 'number' && Number.isFinite(fromCatalog) && fromCatalog >= 1) {
    return Math.floor(fromCatalog);
  }
  return CAPYTORIO_BEEPORT_MATERIAL_SLOTS;
}

export function isCapytorioBeeportRobotItem(itemId: string): boolean {
  const base = extractBaseItemIdFast(itemId);
  return base === 'worker_bee' || base === 'forager_bee';
}

export function isCapytorioBeeportMaterialItem(itemId: string): boolean {
  return extractBaseItemIdFast(itemId) === 'repair_pack';
}

export function isCapytorioBeeportAllowedItem(itemId: string): boolean {
  return isCapytorioBeeportRobotItem(itemId) || isCapytorioBeeportMaterialItem(itemId);
}

/**
 * Computes remaining capacity for `itemId` inside a Beeport's Factorio-authentic split inventory:
 * - 7 dedicated robot slots (`worker_bee`, `forager_bee`)
 * - 7 dedicated material slots (`repair_pack`)
 * All other items return `0`. Zero allocations.
 */
export function getCapytorioBeeportRemainingCapacityForItem(
  inputBuffer: Partial<Record<CapytorioItemId, number>>,
  outputBuffer: Partial<Record<CapytorioItemId, number>>,
  itemId: CapytorioItemId
): number {
  if (!itemId || isCapytorioFluidId(itemId)) return 0;
  const isRobot = isCapytorioBeeportRobotItem(itemId);
  const isMaterial = !isRobot && isCapytorioBeeportMaterialItem(itemId);
  if (!isRobot && !isMaterial) return 0;

  const compartmentSlots = isRobot
    ? getCapytorioBeeportRobotSlots()
    : getCapytorioBeeportMaterialSlots();
  let otherSlotsUsed = 0;
  let currentItemQty = 0;

  for (const rawId in outputBuffer) {
    if (!Object.prototype.hasOwnProperty.call(outputBuffer, rawId)) continue;
    const matchesCompartment = isRobot
      ? isCapytorioBeeportRobotItem(rawId)
      : isCapytorioBeeportMaterialItem(rawId);
    if (!matchesCompartment) continue;
    const rawOut = outputBuffer[rawId];
    const outQty = typeof rawOut === 'number' && Number.isFinite(rawOut) && rawOut > 0 ? Math.floor(rawOut) : 0;
    const rawIn = inputBuffer[rawId];
    const inQty = typeof rawIn === 'number' && Number.isFinite(rawIn) && rawIn > 0 ? Math.floor(rawIn) : 0;
    const qty = outQty + inQty;
    if (qty <= 0) continue;
    if (rawId === itemId) {
      currentItemQty = qty;
    } else {
      otherSlotsUsed += Math.ceil(qty / getCapytorioItemStackSize(rawId));
    }
  }

  for (const rawId in inputBuffer) {
    if (!Object.prototype.hasOwnProperty.call(inputBuffer, rawId)) continue;
    if (Object.prototype.hasOwnProperty.call(outputBuffer, rawId)) continue;
    const matchesCompartment = isRobot
      ? isCapytorioBeeportRobotItem(rawId)
      : isCapytorioBeeportMaterialItem(rawId);
    if (!matchesCompartment) continue;
    const rawIn = inputBuffer[rawId];
    const qty = typeof rawIn === 'number' && Number.isFinite(rawIn) && rawIn > 0 ? Math.floor(rawIn) : 0;
    if (qty <= 0) continue;
    if (rawId === itemId) {
      currentItemQty = qty;
    } else {
      otherSlotsUsed += Math.ceil(qty / getCapytorioItemStackSize(rawId));
    }
  }

  const availableSlots = Math.max(0, compartmentSlots - otherSlotsUsed);
  const stackSize = getCapytorioItemStackSize(itemId);
  return Math.max(0, availableSlots * stackSize - currentItemQty);
}

export function canBeeportAcceptItem(
  inputBuffer: Partial<Record<CapytorioItemId, number>>,
  outputBuffer: Partial<Record<CapytorioItemId, number>>,
  itemId: CapytorioItemId,
  addCount: number = 1
): boolean {
  if (!Number.isFinite(addCount) || addCount <= 0) return false;
  const needed = Math.max(1, Math.floor(addCount));
  return getCapytorioBeeportRemainingCapacityForItem(inputBuffer, outputBuffer, itemId) >= needed;
}

export const CAPYTORIO_AG_TOWER_INPUT_SLOTS = 3;
export const CAPYTORIO_AG_TOWER_OUTPUT_SLOTS = 3;
export const CAPYTORIO_AG_TOWER_SEED_IDS: readonly CapytorioItemId[] = [
  'yuzu_melon_seed',
  'lotus_nut_seed',
  'tree_seed',
];

export function getCapytorioAgTowerInputSlots(): number {
  const fromCatalog = CAPYTORIO_ENTITY_CATALOG.agricultural_tower?.inputInventorySize;
  if (typeof fromCatalog === 'number' && Number.isFinite(fromCatalog) && fromCatalog >= 1) {
    return Math.floor(fromCatalog);
  }
  return CAPYTORIO_AG_TOWER_INPUT_SLOTS;
}

export function getCapytorioAgTowerOutputSlots(): number {
  const fromCatalog = CAPYTORIO_ENTITY_CATALOG.agricultural_tower?.outputInventorySize;
  if (typeof fromCatalog === 'number' && Number.isFinite(fromCatalog) && fromCatalog >= 1) {
    return Math.floor(fromCatalog);
  }
  return CAPYTORIO_AG_TOWER_OUTPUT_SLOTS;
}

export function isCapytorioAgTowerSeedItem(itemId: string): boolean {
  const base = extractBaseItemIdFast(itemId);
  return base === 'yuzu_melon_seed' || base === 'lotus_nut_seed' || base === 'tree_seed';
}

/**
 * Remaining seed capacity in an Agricultural tower's 3-slot input inventory (zero allocations).
 */
export function getCapytorioAgTowerInputRemainingCapacity(
  inputBuffer: Partial<Record<CapytorioItemId, number>>,
  itemId: CapytorioItemId
): number {
  if (!isCapytorioAgTowerSeedItem(itemId)) return 0;
  return getCapytorioChestRemainingCapacityForItem(
    inputBuffer,
    itemId,
    null,
    getCapytorioAgTowerInputSlots()
  );
}

/**
 * Remaining harvested fruit/timber capacity in an Agricultural tower's 3-slot output inventory (zero allocations).
 */
export function getCapytorioAgTowerOutputRemainingCapacity(
  outputBuffer: Partial<Record<CapytorioItemId, number>>,
  itemId: CapytorioItemId
): number {
  if (!itemId || isCapytorioFluidId(itemId)) return 0;
  return getCapytorioChestRemainingCapacityForItem(
    outputBuffer,
    itemId,
    null,
    getCapytorioAgTowerOutputSlots()
  );
}

export const CAPYTORIO_RECYCLER_RESULT_SLOTS = 12;

export function getCapytorioRecyclerResultSlots(): number {
  const fromCatalog = CAPYTORIO_ENTITY_CATALOG.recycler?.resultInventorySize;
  if (typeof fromCatalog === 'number' && Number.isFinite(fromCatalog) && fromCatalog >= 1) {
    return Math.floor(fromCatalog);
  }
  return CAPYTORIO_RECYCLER_RESULT_SLOTS;
}

/**
 * Counts how many of the Recycler's 12 result slots are currently occupied (zero allocations).
 */
export function getCapytorioRecyclerUsedOutputSlots(
  outputBuffer: Partial<Record<CapytorioItemId, number>>
): number {
  let used = 0;
  for (const rawId in outputBuffer) {
    if (!Object.prototype.hasOwnProperty.call(outputBuffer, rawId)) continue;
    const rawVal = outputBuffer[rawId];
    const qty = typeof rawVal === 'number' && Number.isFinite(rawVal) && rawVal > 0 ? Math.floor(rawVal) : 0;
    if (qty <= 0) continue;
    used += Math.ceil(qty / getCapytorioItemStackSize(rawId));
  }
  return used;
}

/**
 * Returns true if adding `addCount` of `outKey` fits inside the Recycler's 12-slot `result_inventory_size`
 * without exceeding 12 slots or per-item stack caps (zero allocations).
 */
export function canRecyclerAcceptOutputItem(
  outputBuffer: Partial<Record<CapytorioItemId, number>>,
  outKey: CapytorioItemId,
  addCount: number = 1
): boolean {
  if (!outKey || isCapytorioFluidId(outKey)) return false;
  if (!Number.isFinite(addCount) || addCount <= 0) return false;
  const qtyToAdd = Math.max(1, Math.floor(addCount));
  const rawCur = outputBuffer[outKey];
  const curQty = typeof rawCur === 'number' && Number.isFinite(rawCur) && rawCur > 0 ? Math.floor(rawCur) : 0;
  const stackSize = getCapytorioItemStackSize(outKey);
  if (curQty + qtyToAdd > stackSize) return false;
  const maxSlots = getCapytorioRecyclerResultSlots();
  let slotsNeeded = 0;
  let seen = false;
  for (const rawId in outputBuffer) {
    if (!Object.prototype.hasOwnProperty.call(outputBuffer, rawId)) continue;
    const rawVal = outputBuffer[rawId];
    const baseQty = typeof rawVal === 'number' && Number.isFinite(rawVal) && rawVal > 0 ? Math.floor(rawVal) : 0;
    const finalQty = rawId === outKey ? baseQty + qtyToAdd : baseQty;
    if (rawId === outKey) seen = true;
    if (finalQty <= 0) continue;
    slotsNeeded += Math.ceil(finalQty / getCapytorioItemStackSize(rawId));
  }
  if (!seen) {
    slotsNeeded += Math.ceil(qtyToAdd / stackSize);
  }
  return slotsNeeded <= maxSlots;
}

/**
 * Computes remaining capacity for a science pack inside a Lab or Biolab:
 * enforces Factorio's 1 slot per science pack base type (`1 * stack_size = 200`),
 * preventing mixed quality variants of the same science pack from sharing the same slot.
 */
export function getCapytorioLabSciencePackRemainingCapacity(
  inputBuffer: Partial<Record<CapytorioItemId, number>>,
  itemId: CapytorioItemId
): number {
  if (!itemId || isCapytorioFluidId(itemId)) return 0;
  const baseId = extractBaseItemIdFast(itemId);
  const meta = getCapytorioItemMeta(baseId);
  if (meta.category !== 'science') return 0;
  const stackSize = getCapytorioItemStackSize(itemId);

  let currentExactQty = 0;
  for (const rawId in inputBuffer) {
    if (!Object.prototype.hasOwnProperty.call(inputBuffer, rawId)) continue;
    const rawVal = inputBuffer[rawId];
    const qty = typeof rawVal === 'number' && Number.isFinite(rawVal) && rawVal > 0 ? Math.floor(rawVal) : 0;
    if (qty <= 0) continue;
    if (rawId === itemId) {
      currentExactQty = qty;
    } else if (extractBaseItemIdFast(rawId) === baseId) {
      // Another quality variant of this science pack already occupies its dedicated 1 slot
      return 0;
    }
  }
  return Math.max(0, stackSize - currentExactQty);
}

export function getCapytorioLabSciencePackDrain(variantItemId?: string | null): number {
  if (variantItemId) {
    const fromCatalog = CAPYTORIO_ENTITY_CATALOG[variantItemId]?.sciencePackDrain;
    if (typeof fromCatalog === 'number' && Number.isFinite(fromCatalog) && fromCatalog > 0) {
      return fromCatalog;
    }
  }
  return variantItemId === 'biolab' ? 0.5 : 1.0;
}

const REPLACEABLE_CHEST_VARIANTS = new Set<string>([
  'wooden_chest',
  'iron_chest',
  'steel_chest',
  'active_provider_chest',
  'passive_provider_chest',
  'storage_chest',
  'buffer_chest',
  'requester_chest',
]);

const STORAGE_CHEST_VARIANTS = new Set<string>([
  'wooden_chest',
  'iron_chest',
  'steel_chest',
  'active_provider_chest',
  'passive_provider_chest',
  'storage_chest',
  'buffer_chest',
  'requester_chest',
  'beeport',
]);

const WALL_VARIANTS = new Set<string>(['stone_wall']);
const GATE_VARIANTS = new Set<string>(['gate']);
const TURRET_VARIANTS = new Set<string>([
  'gun_turret',
  'laser_turret',
  'flamethrower_turret',
  'rocket_turret',
  'tesla_turret',
  'artillery_turret',
  'railgun_turret',
]);
const RAIL_STRUCTURE_VARIANTS = new Set<string>([
  'rail',
  'rail_ramp',
  'rail_support',
  'train_stop',
  'rail_signal',
  'rail_chain_signal',
]);
const ROLLING_STOCK_VARIANTS = new Set<string>([
  'locomotive',
  'cargo_wagon',
  'fluid_wagon',
  'artillery_wagon',
]);
const VEHICLE_VARIANTS = new Set<string>(['car', 'tank', 'capytron']);

export function isCapytorioWallVariant(variantItemId?: string | null): boolean {
  return Boolean(variantItemId && WALL_VARIANTS.has(variantItemId));
}

export function isCapytorioGateVariant(variantItemId?: string | null): boolean {
  return Boolean(variantItemId && GATE_VARIANTS.has(variantItemId));
}

export function isCapytorioTurretVariant(variantItemId?: string | null): boolean {
  return Boolean(variantItemId && TURRET_VARIANTS.has(variantItemId));
}

export function isCapytorioRailStructureVariant(variantItemId?: string | null): boolean {
  return Boolean(variantItemId && RAIL_STRUCTURE_VARIANTS.has(variantItemId));
}

export function isCapytorioRollingStockVariant(variantItemId?: string | null): boolean {
  return Boolean(variantItemId && ROLLING_STOCK_VARIANTS.has(variantItemId));
}

export function isCapytorioVehicleVariant(variantItemId?: string | null): boolean {
  return Boolean(variantItemId && VEHICLE_VARIANTS.has(variantItemId));
}

const PASSIVE_NO_POWER_VARIANTS = new Set<string>([
  'stone_wall',
  'gate',
  'small_electric_pole',
  'medium_electric_pole',
  'big_electric_pole',
  'substation',
  'pipe',
  'pipe_to_ground',
  'heat_pipe',
  'heat_exchanger',
  'heating_tower',
  'nuclear_reactor',
  'lightning_rod',
  'lightning_collector',
  'captive_sausage_dog_kennel',
  'constant_combinator',
  'power_switch',
  'display_panel',
  'active_provider_chest',
  'passive_provider_chest',
  'storage_chest',
  'buffer_chest',
  'requester_chest',
  'storage_tank',
  'rail',
  'rail_ramp',
  'rail_support',
  'train_stop',
  'rail_signal',
  'rail_chain_signal',
  'locomotive',
  'cargo_wagon',
  'fluid_wagon',
  'artillery_wagon',
  'car',
  'tank',
  'capytron',
  'offshore_pump',
  'gun_turret',
  'flamethrower_turret',
  'rocket_turret',
  'artillery_turret',
  'cargo_landing_pad',
  'cargo_bay',
  'landing_pad_unloading_bay',
  'space_platform_hub',
  'thruster',
]);

const FLUID_ENTITY_VARIANTS = new Set<string>([
  'pipe',
  'pipe_to_ground',
  'pump',
  'storage_tank',
  'fluid_wagon',
  'offshore_pump',
  'boiler',
  'heat_exchanger',
  'steam_engine',
  'steam_turbine',
  'fusion_reactor',
  'fusion_generator',
  'pumpjack',
  'electric_mining_drill',
  'big_mining_drill',
  'oil_refinery',
  'chemical_plant',
  'foundry',
  'electromagnetic_plant',
  'biochamber',
  'cryogenic_plant',
  'assembling_machine_2',
  'assembling_machine_3',
  'flamethrower_turret',
  'thruster',
]);

export function isCapytorioRailToolId(toolOrVariant: string | null | undefined): boolean {
  return toolOrVariant === 'rail';
}

export function isCapytorioRailInfrastructureVariant(toolOrVariant: string | null | undefined): boolean {
  return (
    toolOrVariant === 'rail' ||
    toolOrVariant === 'rail_ramp' ||
    toolOrVariant === 'rail_support' ||
    toolOrVariant === 'train_stop' ||
    toolOrVariant === 'rail_signal' ||
    toolOrVariant === 'rail_chain_signal'
  );
}

export function isCapytorioDrivableVehicleVariant(toolOrVariant: string | null | undefined): boolean {
  return toolOrVariant === 'car' || toolOrVariant === 'tank' || toolOrVariant === 'capytron';
}

export function isCapytorioPipeToolId(toolOrVariant: string | null | undefined): boolean {
  return toolOrVariant === 'pipe';
}

export function isCapytorioHeatPipeToolId(toolOrVariant: string | null | undefined): boolean {
  return toolOrVariant === 'heat_pipe';
}

export function isCapytorioFluidEntityVariant(variantItemId: string | null | undefined): boolean {
  return Boolean(variantItemId && FLUID_ENTITY_VARIANTS.has(variantItemId));
}

const FUEL_FREE_GENERATOR_VARIANTS = new Set<string>([
  'solar_panel',
  'accumulator',
  'nuclear_reactor',
  'fusion_reactor',
  'fusion_generator',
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
  'heating_tower',
  'biochamber',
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
    wireAnchorY: 2.38,
  },
  medium_electric_pole: {
    variantId: 'medium_electric_pole',
    supplyAreaDistance: 3.5,
    maxWireDistance: 9.0,
    wireAnchorY: 2.85,
  },
  big_electric_pole: {
    variantId: 'big_electric_pole',
    supplyAreaDistance: 2.0,
    maxWireDistance: 32.0,
    wireAnchorY: 4.38,
  },
  substation: {
    variantId: 'substation',
    supplyAreaDistance: 9.0,
    maxWireDistance: 18.0,
    wireAnchorY: 2.32,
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

/** Zero-allocation Factorio 2.1.26 quality stat multiplier lookup (`1.0 / 1.3 / 1.6 / 1.9 / 2.5`). */
export function getCapytorioQualityStatMultiplierFast(quality?: string | null): number {
  if (quality === 'uncommon') return 1.3;
  if (quality === 'rare') return 1.6;
  if (quality === 'epic') return 1.9;
  if (quality === 'legendary') return 2.5;
  return 1.0;
}

/** Catalog-backed Accumulator storage capacity (`entities.lua` `energy_capacity`, scaled by quality). */
export function getCapytorioAccumulatorCapacityMj(quality?: string | null): number {
  const fromCatalog = CAPYTORIO_ENTITY_CATALOG.accumulator?.energyCapacityMj;
  const base =
    typeof fromCatalog === 'number' && Number.isFinite(fromCatalog) && fromCatalog > 0
      ? fromCatalog
      : CAPYTORIO_ACCUMULATOR_CAPACITY_MJ;
  return base * getCapytorioQualityStatMultiplierFast(quality);
}

/** Catalog-backed Accumulator max charge/discharge rate (`300 kW`, scaled by quality). */
export function getCapytorioAccumulatorMaxFlowMw(quality?: string | null): number {
  return CAPYTORIO_ACCUMULATOR_MAX_FLOW_MW * getCapytorioQualityStatMultiplierFast(quality);
}

/** Catalog-backed Pump / Offshore pump throughput (`entities.lua` `pumping_speed`, scaled by quality). */
export function getCapytorioPumpSpeedPerSec(
  variantItemId: 'pump' | 'offshore_pump',
  quality?: string | null
): number {
  const fromCatalog = CAPYTORIO_ENTITY_CATALOG[variantItemId]?.pumpingSpeed;
  const base =
    typeof fromCatalog === 'number' && Number.isFinite(fromCatalog) && fromCatalog > 0
      ? fromCatalog
      : 1200;
  return base * getCapytorioQualityStatMultiplierFast(quality);
}

/** Catalog-backed Rocket parts required per launch (`entities.lua` `rocket_parts_required`, default `50`). */
export function getCapytorioRocketPartsRequired(): number {
  const fromCatalog = CAPYTORIO_ENTITY_CATALOG.rocket_silo?.rocketPartsRequired;
  if (typeof fromCatalog === 'number' && Number.isFinite(fromCatalog) && fromCatalog >= 1) {
    return Math.floor(fromCatalog);
  }
  return 50;
}

/** Catalog-backed Rocket lift payload weight in grams (`entities.lua` `payload_weight_kg * 1000`, default `1,000,000 g`). */
export function getCapytorioRocketPayloadWeightGrams(): number {
  const fromCatalogKg = CAPYTORIO_ENTITY_CATALOG.rocket_silo?.payloadWeightKg;
  if (typeof fromCatalogKg === 'number' && Number.isFinite(fromCatalogKg) && fromCatalogKg > 0) {
    return Math.round(fromCatalogKg * 1000);
  }
  return CAPYTORIO_ROCKET_LIFT_WEIGHT_GRAMS;
}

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
  return (
    (m.type === 'boiler' && m.variantItemId !== 'heat_exchanger') ||
    Boolean(m.variantItemId && BURNER_NO_ELECTRIC_VARIANTS.has(m.variantItemId))
  );
}

export function isCapytorioStorageChest(m: {
  type: CapytorioMachineType;
  variantItemId?: string;
}): boolean {
  if (m.type !== 'chest') return false;
  return !m.variantItemId || STORAGE_CHEST_VARIANTS.has(m.variantItemId);
}

export function isCapytorioReplaceableChestVariant(variantItemId?: string | null): boolean {
  return Boolean(variantItemId && REPLACEABLE_CHEST_VARIANTS.has(variantItemId));
}

export function isCapytorioFunctionalInserter(m: {
  type: CapytorioMachineType;
  variantItemId?: string;
}): boolean {
  return m.type === 'inserter' && !isCapytorioTurretVariant(m.variantItemId);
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
  if (m.type === 'boiler') return m.variantItemId !== 'heat_exchanger';
  return (
    m.type === 'generator' &&
    (!m.variantItemId || !FUEL_FREE_GENERATOR_VARIANTS.has(m.variantItemId))
  );
}

const _powerDemandByTypeCache: Record<string, Record<string, number>> = Object.create(null);

export interface CapytorioPowerCacheHost {
  type: CapytorioMachineType;
  variantItemId?: string;
  _cachedBasePowerMw?: number;
  _cachedRequiresElectric?: boolean;
  _cachedPowerType?: CapytorioMachineType;
  _cachedPowerVariantId?: string;
}

export function getCapytorioMachineBasePowerDemandMw(m: CapytorioPowerCacheHost): number {
  const v = m.variantItemId;
  if (
    m._cachedBasePowerMw !== undefined &&
    m._cachedPowerType === m.type &&
    m._cachedPowerVariantId === v
  ) {
    return m._cachedBasePowerMw;
  }
  const t = m.type;
  if (t === 'belt' || t === 'tunnel' || t === 'splitter' || t === 'boiler') {
    return 0;
  }
  if (t === 'generator') {
    return v === 'fusion_reactor' ? 10.0 : 0;
  }
  let typeBucket = _powerDemandByTypeCache[t];
  if (!typeBucket) {
    typeBucket = Object.create(null) as Record<string, number>;
    _powerDemandByTypeCache[t] = typeBucket;
  }
  const vKey = v || '_';
  const cached = typeBucket[vKey];
  if (cached !== undefined) return cached;
  let mw: number;
  if (v && (PASSIVE_NO_POWER_VARIANTS.has(v) || BURNER_NO_ELECTRIC_VARIANTS.has(v))) {
    mw = 0;
  } else if (v === 'beeport') mw = 0.05;
  else if (v === 'beacon') mw = 0.48;
  else if (v === 'radar') mw = 0.3;
  else if (v === 'recycler') mw = 0.18;
  else if (v === 'arithmetic_combinator' || v === 'decider_combinator' || v === 'selector_combinator') mw = 0.001;
  else if (v === 'small_lamp') mw = 0.005;
  else if (v === 'programmable_speaker') mw = 0.002;
  else if (v === 'pump') mw = 0.029;
  else if (v === 'laser_turret') mw = 0.024;
  else if (v === 'assembling_machine_2') mw = 0.15;
  else if (v === 'assembling_machine_3') mw = 0.375;
  else if (v === 'foundry') mw = 2.5;
  else if (v === 'electromagnetic_plant') mw = 2.0;
  else if (v === 'cryogenic_plant') mw = 1.5;
  else if (v === 'fusion_reactor') mw = 10.0;
  else if (v === 'fusion_generator') mw = 0;
  else if (v === 'railgun_turret') mw = 5.0;
  else if (v === 'tesla_turret') mw = 1.0;
  else if (v === 'lightning_rod' || v === 'lightning_collector') mw = 0;
  else if (v === 'agricultural_tower') mw = 0.1;
  else if (v === 'biolab') mw = 0.3;
  else if (v === 'biochamber' || v === 'captive_sausage_dog_kennel' || v === 'rocket_turret') mw = 0;
  else if (v === 'big_mining_drill') mw = 0.3;
  else if (v === 'artillery_turret' || v === 'artillery_wagon') mw = 0;
  else if (v === 'oil_refinery') mw = 0.42;
  else if (v === 'chemical_plant') mw = 0.21;
  else if (v === 'centrifuge') mw = 0.35;
  else if (v === 'rocket_silo') mw = 4.0;
  else if (v === 'asteroid_collector') mw = 0.06;
  else if (v === 'crusher') mw = 0.54;
  else if (v === 'fast_inserter') mw = 0.0593;
  else if (v === 'bulk_inserter') mw = 0.169;
  else if (v === 'stack_inserter') mw = 0.337;
  else if (v === 'long_handed_inserter') mw = 0.0214;
  else mw = CAPYTORIO_MACHINE_SPECS[t].powerDemandMw;
  typeBucket[vKey] = mw;
  return mw;
}

export function doesCapytorioMachineRequireElectricPower(m: CapytorioPowerCacheHost): boolean {
  if (
    m._cachedRequiresElectric !== undefined &&
    m._cachedPowerType === m.type &&
    m._cachedPowerVariantId === m.variantItemId
  ) {
    return m._cachedRequiresElectric;
  }
  return getCapytorioMachineBasePowerDemandMw(m) > 0;
}

/**
 * Populates runtime-only power demand & electric requirement fields on a live machine instance
 * once per topology change so hot simulation loops avoid per-tick `${type}:${variant}` string GC.
 */
export function primeCapytorioMachinePowerCache(m: CapytorioPowerCacheHost): void {
  if (
    m._cachedBasePowerMw !== undefined &&
    m._cachedRequiresElectric !== undefined &&
    m._cachedPowerType === m.type &&
    m._cachedPowerVariantId === m.variantItemId
  ) {
    return;
  }
  m._cachedBasePowerMw = undefined;
  m._cachedRequiresElectric = undefined;
  const mw = getCapytorioMachineBasePowerDemandMw(m);
  m._cachedPowerType = m.type;
  m._cachedPowerVariantId = m.variantItemId;
  m._cachedBasePowerMw = mw;
  m._cachedRequiresElectric = mw > 0;
}

export function formatCapytorioPowerMw(mw: number): string {
  const safe = Number.isFinite(mw) ? Math.max(0, mw) : 0;
  if (safe >= 1000) return `${(safe / 1000).toFixed(2)} GW`;
  if (safe >= 1.0) return `${safe.toFixed(safe >= 10 ? 1 : 2)} MW`;
  if (safe >= 0.001) return `${Math.round(safe * 1000)} kW`;
  return '0 kW';
}

/** Zero-allocation catalog fluid heat capacity in kJ / (unit * degC) (e.g. water=2.0, steam=0.2, fusion_plasma=0.025). */
export function getCapytorioFluidHeatCapacityKj(fluidId: CapytorioFluidId): number {
  const spec = CAPYTORIO_FLUID_SPECS[fluidId];
  if (spec) {
    if (typeof spec.heatCapacityKj === 'number' && Number.isFinite(spec.heatCapacityKj) && spec.heatCapacityKj > 0) {
      return spec.heatCapacityKj;
    }
    if (spec.heatCapacity) {
      const raw = spec.heatCapacity.trim().toLowerCase();
      const val = Number.parseFloat(raw);
      if (Number.isFinite(val) && val > 0) {
        if (raw.endsWith('gj')) return val * 1_000_000;
        if (raw.endsWith('mj')) return val * 1_000;
        if (raw.endsWith('kj')) return val;
        if (raw.endsWith('j')) return val / 1_000;
      }
    }
  }
  if (fluidId === 'water') return 2.0;
  if (fluidId === 'fusion_plasma') return 0.025;
  if (fluidId === 'fluoroketone_cold' || fluidId === 'fluoroketone_hot') return 1.0;
  return 0.2;
}

export function getCapytorioMachinePowerSupplyMw(
  m: {
    type: CapytorioMachineType;
    variantItemId?: string;
    tierMult?: number;
    quality?: string;
    fuelTimer?: number;
    steamSupplyMw?: number;
    hasSteamConnection?: boolean;
  },
  genBonus: number = 1.0,
  solarOutput01: number = 1.0
): number {
  if (m.type !== 'generator') return 0;
  const v = m.variantItemId;
  if (v === 'boiler' || v === 'heat_exchanger' || v === 'heating_tower') {
    // Boilers, Heat exchangers, and Heating towers produce thermal energy / steam, not direct electricity
    return 0;
  }
  if (v === 'solar_panel') {
    const qualityMult = getCapytorioQualityStatMultiplierFast(m.quality);
    return (
      CAPYTORIO_SOLAR_PANEL_PEAK_MW *
      qualityMult *
      Math.max(0, Math.min(10, solarOutput01)) *
      genBonus
    );
  }
  if (v === 'accumulator') {
    // Accumulators buffer surplus and discharge dynamically via CapytorioElectricNetwork (300 kW max)
    return 0;
  }
  if (v === 'nuclear_reactor' || v === 'fusion_reactor') {
    // Reactors supply thermal heat or million-degree plasma to turbines/fusion generators
    return 0;
  }
  if (v === 'fusion_generator') {
    return Math.max(0, m.steamSupplyMw ?? 0) * genBonus;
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

const FP_1X1: CapytorioFootprint = Object.freeze({ width: 1, height: 1 });
const FP_1X2: CapytorioFootprint = Object.freeze({ width: 1, height: 2 });
const FP_2X1: CapytorioFootprint = Object.freeze({ width: 2, height: 1 });
const FP_2X2: CapytorioFootprint = Object.freeze({ width: 2, height: 2 });
const FP_2X3: CapytorioFootprint = Object.freeze({ width: 2, height: 3 });
const FP_3X2: CapytorioFootprint = Object.freeze({ width: 3, height: 2 });
const FP_2X4: CapytorioFootprint = Object.freeze({ width: 2, height: 4 });
const FP_4X2: CapytorioFootprint = Object.freeze({ width: 4, height: 2 });
const FP_2X6: CapytorioFootprint = Object.freeze({ width: 2, height: 6 });
const FP_6X2: CapytorioFootprint = Object.freeze({ width: 6, height: 2 });
const FP_3X3: CapytorioFootprint = Object.freeze({ width: 3, height: 3 });
const FP_3X5: CapytorioFootprint = Object.freeze({ width: 3, height: 5 });
const FP_5X3: CapytorioFootprint = Object.freeze({ width: 5, height: 3 });
const FP_4X4: CapytorioFootprint = Object.freeze({ width: 4, height: 4 });
const FP_4X5: CapytorioFootprint = Object.freeze({ width: 4, height: 5 });
const FP_5X4: CapytorioFootprint = Object.freeze({ width: 5, height: 4 });
const FP_4X16: CapytorioFootprint = Object.freeze({ width: 4, height: 16 });
const FP_16X4: CapytorioFootprint = Object.freeze({ width: 16, height: 4 });
const FP_5X5: CapytorioFootprint = Object.freeze({ width: 5, height: 5 });
const FP_6X6: CapytorioFootprint = Object.freeze({ width: 6, height: 6 });
const FP_8X8: CapytorioFootprint = Object.freeze({ width: 8, height: 8 });
const FP_9X9: CapytorioFootprint = Object.freeze({ width: 9, height: 9 });

/**
 * Returns the canonical North/South (dir 0 or 2) tile footprint for a machine or placeable variant.
 * Zero-allocation: always returns a frozen singleton `CapytorioFootprint`.
 */
const _baseFootprintCache: Record<string, CapytorioFootprint> = Object.create(null);

export function getCapytorioBaseFootprint(
  baseType: CapytorioMachineType,
  variantItemId?: string
): CapytorioFootprint {
  const cacheKey = variantItemId ? `${baseType}:${variantItemId}` : baseType;
  const cached = _baseFootprintCache[cacheKey];
  if (cached !== undefined) return cached;
  const fp = computeCapytorioBaseFootprintUncached(baseType, variantItemId);
  _baseFootprintCache[cacheKey] = fp;
  return fp;
}

function computeCapytorioBaseFootprintUncached(
  baseType: CapytorioMachineType,
  variantItemId?: string
): CapytorioFootprint {
  if (
    variantItemId === 'offshore_pump' ||
    variantItemId === 'pipe' ||
    variantItemId === 'pipe_to_ground' ||
    variantItemId === 'heat_pipe' ||
    variantItemId === 'lightning_rod' ||
    variantItemId === 'constant_combinator' ||
    variantItemId === 'small_lamp' ||
    variantItemId === 'programmable_speaker' ||
    variantItemId === 'display_panel' ||
    variantItemId === 'stone_wall' ||
    variantItemId === 'gate' ||
    variantItemId === 'rail_signal' ||
    variantItemId === 'rail_chain_signal'
  ) {
    return FP_1X1;
  }
  if (
    variantItemId === 'pump' ||
    variantItemId === 'arithmetic_combinator' ||
    variantItemId === 'decider_combinator' ||
    variantItemId === 'selector_combinator'
  ) {
    return FP_1X2;
  }
  if (
    variantItemId === 'burner_mining_drill' ||
    variantItemId === 'accumulator' ||
    variantItemId === 'lightning_collector' ||
    variantItemId === 'power_switch' ||
    variantItemId === 'big_electric_pole' ||
    variantItemId === 'substation' ||
    variantItemId === 'stone_furnace' ||
    variantItemId === 'steel_furnace' ||
    variantItemId === 'rail' ||
    variantItemId === 'train_stop' ||
    variantItemId === 'gun_turret' ||
    variantItemId === 'laser_turret' ||
    variantItemId === 'car'
  ) {
    return FP_2X2;
  }
  if (variantItemId === 'tank' || variantItemId === 'flamethrower_turret' || variantItemId === 'crusher') {
    return FP_2X3;
  }
  if (variantItemId === 'recycler') {
    return FP_2X4;
  }
  if (
    variantItemId === 'locomotive' ||
    variantItemId === 'cargo_wagon' ||
    variantItemId === 'fluid_wagon' ||
    variantItemId === 'artillery_wagon'
  ) {
    return FP_2X6;
  }
  if (variantItemId === 'boiler' || variantItemId === 'heat_exchanger') {
    return FP_3X2;
  }
  if (
    variantItemId === 'steam_engine' ||
    variantItemId === 'steam_turbine' ||
    variantItemId === 'fusion_generator' ||
    variantItemId === 'railgun_turret'
  ) {
    return FP_3X5;
  }
  if (
    variantItemId === 'beeport' ||
    variantItemId === 'cargo_bay' ||
    variantItemId === 'electromagnetic_plant' ||
    variantItemId === 'tesla_turret'
  ) {
    return FP_4X4;
  }
  if (variantItemId === 'landing_pad_unloading_bay' || variantItemId === 'thruster') {
    return FP_4X5;
  }
  if (variantItemId === 'rail_ramp') {
    return FP_4X16;
  }
  if (
    variantItemId === 'oil_refinery' ||
    variantItemId === 'nuclear_reactor' ||
    variantItemId === 'foundry' ||
    variantItemId === 'big_mining_drill' ||
    variantItemId === 'biolab' ||
    variantItemId === 'captive_sausage_dog_kennel' ||
    variantItemId === 'cryogenic_plant'
  ) {
    return FP_5X5;
  }
  if (variantItemId === 'fusion_reactor') {
    return FP_6X6;
  }
  if (variantItemId === 'cargo_landing_pad' || variantItemId === 'space_platform_hub') {
    return FP_8X8;
  }
  if (variantItemId === 'rocket_silo') {
    return FP_9X9;
  }
  if (
    variantItemId === 'electric_furnace' ||
    variantItemId === 'storage_tank' ||
    variantItemId === 'chemical_plant' ||
    variantItemId === 'centrifuge' ||
    variantItemId === 'heating_tower' ||
    variantItemId === 'pumpjack' ||
    variantItemId === 'rail_support' ||
    variantItemId === 'capytron' ||
    variantItemId === 'radar' ||
    variantItemId === 'asteroid_collector' ||
    variantItemId === 'artillery_turret' ||
    variantItemId === 'agricultural_tower' ||
    variantItemId === 'biochamber' ||
    variantItemId === 'rocket_turret'
  ) {
    return FP_3X3;
  }
  switch (baseType) {
    case 'splitter':
      return FP_2X1;
    case 'boiler':
      return FP_3X2;
    case 'drill':
    case 'furnace':
    case 'assembler':
    case 'lab':
    case 'generator':
      return FP_3X3;
    case 'belt':
    case 'tunnel':
    case 'inserter':
    case 'chest':
    default:
      return FP_1X1;
  }
}

/**
 * Returns the world-grid (X width, Z height) footprint for a machine facing `dir`.
 * Zero-allocation: returns a frozen singleton `CapytorioFootprint` even when rotated.
 */
export function getCapytorioFootprint(
  baseType: CapytorioMachineType,
  variantItemId?: string,
  dir: CapytorioDirection = 0
): CapytorioFootprint {
  const base = getCapytorioBaseFootprint(baseType, variantItemId);
  if ((dir === 1 || dir === 3) && base.width !== base.height) {
    if (base === FP_2X1) return FP_1X2;
    if (base === FP_1X2) return FP_2X1;
    if (base === FP_3X2) return FP_2X3;
    if (base === FP_2X3) return FP_3X2;
    if (base === FP_2X4) return FP_4X2;
    if (base === FP_4X2) return FP_2X4;
    if (base === FP_2X6) return FP_6X2;
    if (base === FP_6X2) return FP_2X6;
    if (base === FP_3X5) return FP_5X3;
    if (base === FP_5X3) return FP_3X5;
    if (base === FP_4X5) return FP_5X4;
    if (base === FP_5X4) return FP_4X5;
    if (base === FP_4X16) return FP_16X4;
    if (base === FP_16X4) return FP_4X16;
    return { width: base.height, height: base.width };
  }
  return base;
}

export { FP_4X4, FP_8X8, FP_9X9, FP_2X6, FP_6X2, FP_4X16, FP_16X4 };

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
  boiler: 'boiler',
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
    powerDemandMw: 0.0151,
    powerSupplyMw: 0,
    colorHex: 0xf59e0b,
    starterCount: 8,
  },
  furnace: {
    type: 'furnace',
    hotkey: '4',
    name: 'Electric furnace',
    shortName: 'Furnace',
    description: 'Auto-smelts iron ore, copper ore, stone, iron plate, and any smelting recipes from the active .lua catalog.',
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
  boiler: {
    type: 'boiler',
    hotkey: '6',
    name: 'Boiler',
    shortName: 'Boiler',
    description: 'Burns chemical fuel (1.8 MW) to heat 6/s Water into 60/s 165 C Steam for Steam engines.',
    powerDemandMw: 0,
    powerSupplyMw: 0,
    colorHex: 0x64748b,
    starterCount: 0,
  },
  generator: {
    type: 'generator',
    hotkey: '6',
    name: 'Steam engine',
    shortName: 'Steam eng',
    description: 'Generates 900 kW of electric power from 165 C Steam or fuel (250 kW warm idle). Connect to an electric pole network.',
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
    description: 'Consumes automated science packs to unlock technologies, recipes, DNA, and coins.',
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
    description: 'Subterranean belt lane jumping up to 5 tiles (7 Fast, 9 Express, 11 Turbo) in its arrow direction.',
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
    description: 'Stores Factorio-sized item stacks (16 Wooden, 32 Iron, 48 Steel slots) with optional walk-by pocket pickup.',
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
  medium_electric_pole: 8,
  big_electric_pole: 8,
  substation: 4,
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
  minimumTemperature?: number;
  maximumTemperature?: number;
}

export interface CapytorioFluidResult {
  fluid: CapytorioFluidId;
  amount: number;
  temperature?: number;
}

export interface CapytorioSolidResult {
  item: CapytorioItemId;
  count: number;
  probability?: number;
  sharedProbabilityMin?: number;
  sharedProbabilityMax?: number;
}

export interface CapytorioRecipeSpec {
  id: CapytorioRecipeId;
  name: string;
  station: 'furnace' | 'assembler';
  craftingCategory?: string;
  craftingCategories?: string[];
  group: CapytorioRecipeGroup;
  ingredients: Array<{ item: CapytorioItemId; count: number }>;
  fluidIngredients?: CapytorioFluidIngredient[];
  result: CapytorioItemId;
  resultCount: number;
  solidResults?: CapytorioSolidResult[];
  fluidResults?: CapytorioFluidResult[];
  craftTimeSec: number;
  unlockedByDefault: boolean;
  requiredTechId?: CapytorioTechId;
  pocketCraftable: boolean;
  status?: CapytorioCatalogStatus;
  synthesizedKind?: 'barrel' | 'recycling';
  allowProductivity?: boolean;
  allowQuality?: boolean;
  autoRecycle?: boolean;
  resultIsAlwaysFresh?: boolean;
  surfaceConditions?: Array<{ property: string; min?: number; max?: number }>;
}

const DEFAULT_CRAFTING_CATEGORIES_BY_VARIANT: Readonly<Record<string, readonly string[]>> = {
  assembling_machine_1: ['crafting', 'basic-crafting', 'advanced-crafting'],
  assembling_machine_2: ['basic-crafting', 'crafting', 'advanced-crafting', 'crafting-with-fluid'],
  assembling_machine_3: ['basic-crafting', 'crafting', 'advanced-crafting', 'crafting-with-fluid'],
  oil_refinery: ['oil-processing'],
  chemical_plant: ['chemistry', 'chemistry-or-cryogenics', 'organic-or-chemistry'],
  centrifuge: ['centrifuging'],
  rocket_silo: ['rocket-building'],
  stone_furnace: ['smelting'],
  steel_furnace: ['smelting'],
  electric_furnace: ['smelting'],
  foundry: ['metallurgy', 'pressing', 'crafting-with-fluid-or-metallurgy', 'metallurgy-or-assembling'],
  electromagnetic_plant: ['electromagnetics', 'electronics', 'electronics-with-fluid', 'electronics-or-assembling'],
  biochamber: ['organic', 'organic-or-hand-crafting', 'organic-or-assembling', 'organic-or-chemistry'],
  cryogenic_plant: ['cryogenics', 'chemistry-or-cryogenics', 'cryogenics-or-assembling'],
  crusher: ['crushing'],
  recycler: ['recycling', 'recycling-or-hand-crafting'],
  captive_sausage_dog_kennel: ['captive-spawner-process'],
};

/**
 * Returns true if the given crafting machine variant supports the recipe's Factorio `craftingCategory`
 * (or any entry in `craftingCategories` for Factorio 2.1 multi-category recipes).
 * Reads `CAPYTORIO_ENTITY_CATALOG[variant].craftingCategories` first, with a deterministic fallback table.
 */
export function canMachineCraftRecipe(
  variantItemId: string | null | undefined,
  recipe: Pick<
    CapytorioRecipeSpec,
    'station' | 'craftingCategory' | 'craftingCategories' | 'fluidIngredients' | 'fluidResults'
  >
): boolean {
  const variant = variantItemId || 'assembling_machine_1';
  const fallbackCat =
    recipe.craftingCategory ??
    (recipe.station === 'furnace'
      ? 'smelting'
      : (recipe.fluidIngredients?.length ?? 0) > 0 || (recipe.fluidResults?.length ?? 0) > 0
        ? 'crafting-with-fluid'
        : 'crafting');
  const recCats =
    recipe.craftingCategories && recipe.craftingCategories.length > 0
      ? recipe.craftingCategories
      : [fallbackCat];
  const entityCats =
    CAPYTORIO_ENTITY_CATALOG[variant]?.craftingCategories ??
    DEFAULT_CRAFTING_CATEGORIES_BY_VARIANT[variant];
  if (entityCats && entityCats.length > 0) {
    for (let i = 0; i < recCats.length; i++) {
      const recCat = recCats[i];
      if (entityCats.includes(recCat)) return true;
      // Allow standard assembling machines to craft 'electronics' / 'pressing' / 'organic-or-assembling' / 'cryogenics-or-assembling' recipes
      if (
        (variant === 'assembling_machine_1' ||
          variant === 'assembling_machine_2' ||
          variant === 'assembling_machine_3') &&
        (recCat === 'electronics' ||
          recCat === 'pressing' ||
          recCat === 'electronics-or-assembling' ||
          recCat === 'organic-or-assembling' ||
          recCat === 'cryogenics-or-assembling')
      ) {
        return true;
      }
      if (
        (variant === 'assembling_machine_2' || variant === 'assembling_machine_3') &&
        (recCat === 'metallurgy-or-assembling' ||
          recCat === 'crafting-with-fluid-or-metallurgy' ||
          recCat === 'electronics-with-fluid')
      ) {
        return true;
      }
      if (
        variant === 'chemical_plant' &&
        (recCat === 'chemistry-or-cryogenics' || recCat === 'organic-or-chemistry')
      ) {
        return true;
      }
      if (
        variant === 'electromagnetic_plant' &&
        (recCat === 'electronics-or-assembling' || recCat === 'electronics-with-fluid')
      ) {
        return true;
      }
      if (
        variant === 'cryogenic_plant' &&
        (recCat === 'cryogenics' || recCat === 'chemistry-or-cryogenics' || recCat === 'cryogenics-or-assembling')
      ) {
        return true;
      }
    }
    return false;
  }
  return recipe.station === 'assembler';
}

/**
 * Returns a crafting machine's built-in Factorio 2.1.26 base productivity bonus
 * (e.g. `+0.5` for Foundry, Electromagnetic plant, and Biochamber; `0` otherwise).
 */
export function getCapytorioMachineBaseProductivity(variantItemId?: string | null): number {
  if (!variantItemId) return 0;
  const fromCatalog = CAPYTORIO_ENTITY_CATALOG[variantItemId]?.baseProductivity;
  if (typeof fromCatalog === 'number' && Number.isFinite(fromCatalog) && fromCatalog > 0) {
    return fromCatalog;
  }
  if (
    variantItemId === 'foundry' ||
    variantItemId === 'electromagnetic_plant' ||
    variantItemId === 'biochamber'
  ) {
    return 0.5;
  }
  return 0;
}

/**
 * Evaluates Factorio Space Age `surface_conditions` (`gravity`, `pressure`, `magnetic-field`)
 * against a surface's physical properties. Returns `true` when all conditions are satisfied.
 */
export function doesRecipeMeetSurfaceConditions(
  recipe: Pick<CapytorioRecipeSpec, 'surfaceConditions'>,
  surfaceProps: { gravityMps2: number; pressureHpa: number; magneticFieldPct: number }
): boolean {
  const conds = recipe.surfaceConditions;
  if (!conds || conds.length === 0) return true;
  for (let i = 0; i < conds.length; i++) {
    const c = conds[i];
    let val: number;
    if (c.property === 'gravity') {
      val = surfaceProps.gravityMps2;
    } else if (c.property === 'pressure') {
      val = surfaceProps.pressureHpa;
    } else if (c.property === 'magnetic-field') {
      val = surfaceProps.magneticFieldPct;
    } else {
      continue;
    }
    if (typeof c.min === 'number' && val < c.min) return false;
    if (typeof c.max === 'number' && val > c.max) return false;
  }
  return true;
}

export interface CapytorioResearchTrigger {
  type: string;
  item?: string;
  entity?: string;
  fluid?: string;
  count?: number;
}

export interface CapytorioTechModifier {
  type: string;
  modifier: number;
  recipe?: CapytorioRecipeId;
  ammoCategory?: string;
  turretId?: string;
}

export interface CapytorioTechSpec {
  id: CapytorioTechId;
  name: string;
  subtitle: string;
  cost: Partial<Record<CapytorioItemId, number>>;
  prerequisites: CapytorioTechId[];
  effectSummary: string;
  repeatable?: boolean;
  upgrade?: boolean;
  maxLevel?: number | 'infinite';
  rewardDna: number;
  rewardCoins: number;
  status?: CapytorioCatalogStatus;
  researchTrigger?: CapytorioResearchTrigger;
  countFormula?: string;
  essential?: boolean;
  unlocksSpaceLocations?: string[];
  unlocksQualities?: string[];
  modifiers?: CapytorioTechModifier[];
}

export interface CapytorioEntityCatalogEntry {
  id: string;
  entityType: string;
  name: string;
  category: CapytorioItemMeta['category'];
  footprint: CapytorioFootprint;
  status: CapytorioCatalogStatus;
  description: string;
  energyUsage?: string;
  powerSupply?: string;
  energyCapacity?: string;
  energyCapacityMj?: number;
  heatingEnergy?: string;
  heatingEnergyKw?: number;
  craftingSpeed?: number;
  miningSpeed?: number;
  beltSpeed?: number;
  pumpingSpeed?: number;
  moduleSlots?: number;
  inventorySize?: number;
  robotSlotsCount?: number;
  materialSlotsCount?: number;
  inputInventorySize?: number;
  outputInventorySize?: number;
  resultInventorySize?: number;
  ammoStackLimit?: number;
  fuelInventorySize?: number;
  burntInventorySize?: number;
  fluidCapacity?: number;
  fluidBufferSize?: number;
  maxDistance?: number;
  supplyArea?: number;
  wireReach?: number;
  range?: number;
  minRange?: number;
  rotationSpeed?: number;
  baseProductivity?: number;
  sciencePackDrain?: number;
  rocketPartsRequired?: number;
  payloadWeightKg?: number;
  craftingCategories: string[];
  stackSize?: number;
}

export interface CapytorioPlanetSpec {
  id: string;
  kind: 'planet' | 'space_location';
  name: string;
  subtitle: string;
  status: CapytorioCatalogStatus;
  distance: number;
  orientation: number;
  gravity: number;
  pressure: number;
  magneticField: number;
  solarPowerPct: number;
  dayNightCycleSec: number;
  cssColor: string;
  resources: CapytorioItemId[];
  enemyFactionId: string | null;
  requiredTechId?: CapytorioTechId;
  description: string;
}

export interface CapytorioQualitySpec {
  id: string;
  name: string;
  status: CapytorioCatalogStatus;
  level: number;
  statMultiplier: number;
  colorHex: number;
  cssColor: string;
  nextId?: string;
  nextProbability?: number;
  chainProbability?: number;
  beaconPowerUsageMultiplier: number;
  miningDrillResourceDrainMultiplier: number;
  sciencePackDrainMultiplier: number;
  cargoWagonInventorySizeMultiplier?: number;
  locomotivePowerMultiplier?: number;
  rollingStockMaxSpeedMultiplier?: number;
  requiredTechId?: CapytorioTechId;
  description: string;
}

export interface CapytorioSausageDogSpec {
  id: string;
  kind: 'dog' | 'kennel';
  name: string;
  status: CapytorioCatalogStatus;
  planetId: string;
  cssColor: string;
  naturalSegments?: number;
  maxSegments?: number;
  segmentHp: number;
  moveSpeed?: number;
  footprint?: CapytorioFootprint;
  jamsRegularBelts: boolean;
  sucksThroughUndergroundBelts: boolean;
  squeezesThroughSplitters: boolean;
  kennelCooldownSec: number;
  resistances: Record<string, number>;
  description: string;
}

export interface CapytorioSmeltSpec {
  recipeId: CapytorioRecipeId;
  result: CapytorioItemId;
  inputCount: number;
}

export type CapytorioLuaSourceMode = 'bundled' | 'live_server' | 'custom_override';

export interface CapytorioLuaCatalogInfo {
  version: number;
  hydrated: boolean;
  sourceMode: CapytorioLuaSourceMode;
  recipeCount: number;
  allRecipeCount: number;
  techCount: number;
  allTechCount: number;
  itemCount: number;
  fluidCount: number;
  entityCount: number;
  planetCount: number;
  qualityCount: number;
  sausageDogCount: number;
}

export const CAPYTORIO_ITEM_CATALOG: Record<string, CapytorioItemMeta> = {
  ...CURATED_CAPYTORIO_ITEMS,
};
export const CAPYTORIO_RECIPES: CapytorioRecipeSpec[] = [];
export const CAPYTORIO_ALL_RECIPES: CapytorioRecipeSpec[] = [];
export const CAPYTORIO_SYNTHESIZED_RECIPES: CapytorioRecipeSpec[] = [];
export const CAPYTORIO_TECHS: CapytorioTechSpec[] = [];
export const CAPYTORIO_ALL_TECHS: CapytorioTechSpec[] = [];
export const CAPYTORIO_ENTITY_CATALOG: Record<string, CapytorioEntityCatalogEntry> = {};
export const CAPYTORIO_PLANET_CATALOG: CapytorioPlanetSpec[] = [];
export const CAPYTORIO_QUALITY_CATALOG: CapytorioQualitySpec[] = [];
export const CAPYTORIO_SAUSAGE_DOG_CATALOG: CapytorioSausageDogSpec[] = [];

const _recipeMap = new Map<CapytorioRecipeId, CapytorioRecipeSpec>();
const _allRecipeMap = new Map<CapytorioRecipeId, CapytorioRecipeSpec>();
const _techMap = new Map<CapytorioTechId, CapytorioTechSpec>();
const _allTechMap = new Map<CapytorioTechId, CapytorioTechSpec>();
const _smeltableMap = new Map<CapytorioItemId, CapytorioSmeltSpec>();

export const RECIPE_BY_ID: ReadonlyMap<CapytorioRecipeId, CapytorioRecipeSpec> = _recipeMap;
export const ALL_RECIPE_BY_ID: ReadonlyMap<CapytorioRecipeId, CapytorioRecipeSpec> = _allRecipeMap;
export const TECH_BY_ID: ReadonlyMap<CapytorioTechId, CapytorioTechSpec> = _techMap;
export const ALL_TECH_BY_ID: ReadonlyMap<CapytorioTechId, CapytorioTechSpec> = _allTechMap;

const CUSTOM_LUA_STORAGE_KEY = 'capy_capytorio_custom_lua_v1';

let activeRawPacks: CapytorioRawLuaPacks = {};
let activeRecipeLuaSource = '';
let activeTechLuaSource = '';
let activeSourceMode: CapytorioLuaSourceMode = 'bundled';
let catalogVersion = 0;
let catalogHydrated = false;
let pendingCatalogLoadPromise: Promise<CapytorioLuaCatalogInfo> | null = null;
const luaChangeListeners = new Set<(info: CapytorioLuaCatalogInfo) => void>();

export function readAllCanonicalLuaPacksFromNodeDisk(): CapytorioRawLuaPacks | null {
  if (typeof process === 'undefined') {
    return null;
  }
  const getBuiltin = (process as { getBuiltinModule?: (id: string) => unknown }).getBuiltinModule;
  if (typeof getBuiltin !== 'function') {
    return null;
  }
  try {
    const fsMod = getBuiltin('node:fs') as {
      existsSync: (p: string) => boolean;
      readFileSync: (p: string, enc: BufferEncoding) => string;
    };
    const pathMod = getBuiltin('node:path') as {
      resolve: (...segments: string[]) => string;
    };
    const readPack = (file: CapytorioLuaPackFile): string => {
      const full = pathMod.resolve(process.cwd(), 'public/data/capytorio', file);
      return fsMod.existsSync(full) ? fsMod.readFileSync(full, 'utf8') : '';
    };
    const packs: CapytorioRawLuaPacks = {
      itemsLua: readPack('items.lua'),
      fluidsLua: readPack('fluids.lua'),
      entitiesLua: readPack('entities.lua'),
      recipesBaseLua: readPack('recipes-base.lua'),
      recipesSpaceAgeLua: readPack('recipes-space-age.lua'),
      technologiesBaseLua: readPack('technologies-base.lua'),
      technologiesSpaceAgeLua: readPack('technologies-space-age.lua'),
      planetsLua: readPack('planets.lua'),
      qualityLua: readPack('quality.lua'),
      sausageDogsLua: readPack('sausage-dogs.lua'),
    };
    if (!packs.recipesBaseLua && !packs.technologiesBaseLua) {
      return null;
    }
    return packs;
  } catch {
    return null;
  }
}

export function readPrecompiledCatalogManifestFromNodeDisk(): ParsedCapytorioLuaCatalog | null {
  if (typeof process === 'undefined') {
    return null;
  }
  if (process.env?.CAPY_FORCE_LUA_PARSE === '1') {
    return null;
  }
  const getBuiltin = (process as { getBuiltinModule?: (id: string) => unknown }).getBuiltinModule;
  if (typeof getBuiltin !== 'function') {
    return null;
  }
  try {
    const fsMod = getBuiltin('node:fs') as {
      existsSync: (p: string) => boolean;
      readFileSync: (p: string, enc: BufferEncoding) => string;
      statSync: (p: string) => { mtimeMs: number };
    };
    const pathMod = getBuiltin('node:path') as {
      resolve: (...segments: string[]) => string;
    };
    const dataDir = pathMod.resolve(process.cwd(), 'public/data/capytorio');
    const manifestPath = pathMod.resolve(dataDir, 'catalog-manifest.json');
    if (!fsMod.existsSync(manifestPath)) {
      return null;
    }
    const manifestMtimeMs = fsMod.statSync(manifestPath).mtimeMs;
    for (const file of CAPYTORIO_LUA_PACK_FILES) {
      const luaPath = pathMod.resolve(dataDir, file);
      if (fsMod.existsSync(luaPath) && fsMod.statSync(luaPath).mtimeMs > manifestMtimeMs) {
        return null;
      }
    }
    const payload = JSON.parse(fsMod.readFileSync(manifestPath, 'utf8')) as {
      schemaVersion?: number;
      catalog?: ParsedCapytorioLuaCatalog;
    } | null;
    if (
      payload &&
      payload.schemaVersion === CAPYTORIO_CATALOG_MANIFEST_SCHEMA_VERSION &&
      payload.catalog &&
      Array.isArray(payload.catalog.recipes) &&
      payload.catalog.recipes.length > 0 &&
      Array.isArray(payload.catalog.techs) &&
      payload.catalog.techs.length > 0
    ) {
      return payload.catalog;
    }
  } catch {
    // Fall back cleanly to raw .lua parsing
  }
  return null;
}

function ensureNodeRawLuaPacksLoaded(): void {
  if (activeRecipeLuaSource && activeTechLuaSource && Object.keys(activeRawPacks).length > 0) {
    return;
  }
  const diskPacks = readAllCanonicalLuaPacksFromNodeDisk();
  if (!diskPacks) return;
  activeRawPacks = { ...diskPacks };
  activeRecipeLuaSource = [diskPacks.recipesBaseLua ?? '', diskPacks.recipesSpaceAgeLua ?? '']
    .filter(Boolean)
    .join('\n');
  activeTechLuaSource = [diskPacks.technologiesBaseLua ?? '', diskPacks.technologiesSpaceAgeLua ?? '']
    .filter(Boolean)
    .join('\n');
}

const MAX_DERIVED_ITEM_META_CACHE = 2048;
const _qualityMetaCache = new Map<string, CapytorioItemMeta>();
const _proceduralItemMetaCache = new Map<string, CapytorioItemMeta>();
const QUALITY_LABEL_BY_ID: Readonly<Record<string, string>> = {
  uncommon: 'Uncommon',
  rare: 'Rare',
  epic: 'Epic',
  legendary: 'Legendary',
};

const BIO_WORLD_ITEM_META: Readonly<Record<string, CapytorioItemMeta>> = {
  flower_nectar: {
    id: 'flower_nectar',
    name: 'Flower nectar',
    shortName: 'Nectar',
    colorHex: 0xfef08a,
    cssColor: '#fef08a',
    category: 'ore',
    shape: 'flask',
  },
  honey: {
    id: 'honey',
    name: 'Honey',
    shortName: 'Honey',
    colorHex: 0xf59e0b,
    cssColor: '#f59e0b',
    category: 'intermediate',
    shape: 'flask',
  },
  royal_jelly: {
    id: 'royal_jelly',
    name: 'Royal jelly',
    shortName: 'R.Jelly',
    colorHex: 0xfbbf24,
    cssColor: '#fbbf24',
    category: 'intermediate',
    shape: 'flask',
  },
  royal_jelly_biscuit: {
    id: 'royal_jelly_biscuit',
    name: 'Royal jelly biscuit',
    shortName: 'Biscuit',
    colorHex: 0xfde047,
    cssColor: '#fde047',
    category: 'intermediate',
    shape: 'plate',
  },
  dog_shift_kennel: {
    id: 'dog_shift_kennel',
    name: 'Dog shift kennel',
    shortName: 'Kennel',
    colorHex: 0xb45309,
    cssColor: '#b45309',
    category: 'production',
    shape: 'crate',
  },
};

export function getCapytorioItemMeta(id: CapytorioItemId): CapytorioItemMeta {
  const existing = Object.prototype.hasOwnProperty.call(CAPYTORIO_ITEM_CATALOG, id)
    ? CAPYTORIO_ITEM_CATALOG[id]
    : undefined;
  if (existing) return existing;
  if (Object.prototype.hasOwnProperty.call(BIO_WORLD_ITEM_META, id)) {
    return BIO_WORLD_ITEM_META[id];
  }
  const atIdx = id.indexOf('@');
  if (atIdx > 0) {
    const cached = _qualityMetaCache.get(id);
    if (cached) return cached;
    const baseId = id.slice(0, atIdx);
    const qualityId = id.slice(atIdx + 1);
    const baseMeta = getCapytorioItemMeta(baseId);
    const qLabel = QUALITY_LABEL_BY_ID[qualityId];
    const derived: CapytorioItemMeta = qLabel
      ? {
          ...baseMeta,
          id,
          name: `${baseMeta.name} (${qLabel})`,
          shortName: `${baseMeta.shortName} (${qLabel[0]})`,
        }
      : baseMeta;
    if (_qualityMetaCache.size >= MAX_DERIVED_ITEM_META_CACHE) {
      const oldest = _qualityMetaCache.keys().next().value;
      if (oldest !== undefined) _qualityMetaCache.delete(oldest);
    }
    _qualityMetaCache.set(id, derived);
    return derived;
  }
  const cachedProcedural = _proceduralItemMetaCache.get(id);
  if (cachedProcedural) return cachedProcedural;
  const generated = createProceduralItemMeta(id);
  if (_proceduralItemMetaCache.size >= MAX_DERIVED_ITEM_META_CACHE) {
    const oldest = _proceduralItemMetaCache.keys().next().value;
    if (oldest !== undefined) _proceduralItemMetaCache.delete(oldest);
  }
  _proceduralItemMetaCache.set(id, generated);
  return generated;
}

export function getCapytorioSmeltSpec(itemId: CapytorioItemId): CapytorioSmeltSpec | undefined {
  return _smeltableMap.get(itemId);
}

export function getDefaultAssemblerRecipeId(): CapytorioRecipeId {
  const ironGear = RECIPE_BY_ID.get('iron_gear_wheel');
  if (ironGear && ironGear.station === 'assembler' && ironGear.unlockedByDefault) {
    return ironGear.id;
  }
  for (let i = 0; i < CAPYTORIO_RECIPES.length; i++) {
    const r = CAPYTORIO_RECIPES[i];
    if (r.station === 'assembler' && r.unlockedByDefault) return r.id;
  }
  return CAPYTORIO_RECIPES[0]?.id ?? 'iron_gear_wheel';
}

export function isCapytorioCatalogHydrated(): boolean {
  return catalogHydrated;
}

export function getCapytorioLuaCatalogInfo(): CapytorioLuaCatalogInfo {
  return {
    version: catalogVersion,
    hydrated: catalogHydrated,
    sourceMode: activeSourceMode,
    recipeCount: CAPYTORIO_RECIPES.length,
    allRecipeCount: CAPYTORIO_ALL_RECIPES.length,
    techCount: CAPYTORIO_TECHS.length,
    allTechCount: CAPYTORIO_ALL_TECHS.length,
    itemCount: Object.keys(CAPYTORIO_ITEM_CATALOG).length,
    fluidCount: Object.keys(CAPYTORIO_FLUID_SPECS).length,
    entityCount: Object.keys(CAPYTORIO_ENTITY_CATALOG).length,
    planetCount: CAPYTORIO_PLANET_CATALOG.length,
    qualityCount: CAPYTORIO_QUALITY_CATALOG.length,
    sausageDogCount: CAPYTORIO_SAUSAGE_DOG_CATALOG.length,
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

let _cachedHydratedCatalogSnapshot: ParsedCapytorioLuaCatalog | null = null;

function commitParsedCatalog(
  parsed: ParsedCapytorioLuaCatalog,
  mode: CapytorioLuaSourceMode,
  preserveExtendedRegistries: boolean
): CapytorioLuaCatalogInfo {
  activeSourceMode = mode;

  // Replace item catalog in-place while retaining reference identity
  for (const key of Object.keys(CAPYTORIO_ITEM_CATALOG)) {
    delete CAPYTORIO_ITEM_CATALOG[key];
  }
  for (const [k, meta] of Object.entries(parsed.items)) {
    if (!meta.shape || meta.shape === 'crate' || !VALID_CAPYTORIO_ITEM_SHAPES.has(meta.shape)) {
      meta.shape = resolveCapytorioItemShape(k, meta.category);
    }
    const placeable = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[k];
    if (placeable?.tintHex !== undefined && !meta.isFluid) {
      const hex = placeable.tintHex;
      meta.colorHex = hex;
      meta.cssColor = `#${(hex & 0xffffff).toString(16).padStart(6, '0')}`;
    }
    CAPYTORIO_ITEM_CATALOG[k] = meta;
  }
  _qualityMetaCache.clear();
  _proceduralItemMetaCache.clear();

  // Hydrate fluid specs in-place when fluids.lua was parsed
  if (Object.keys(parsed.fluids).length > 0) {
    for (const [fk, fSpec] of Object.entries(parsed.fluids)) {
      CAPYTORIO_FLUID_SPECS[fk as CapytorioFluidId] = fSpec;
    }
  }

  if (!preserveExtendedRegistries || Object.keys(parsed.entities).length > 0) {
    for (const key of Object.keys(CAPYTORIO_ENTITY_CATALOG)) {
      delete CAPYTORIO_ENTITY_CATALOG[key];
    }
    for (const [k, ent] of Object.entries(parsed.entities)) {
      CAPYTORIO_ENTITY_CATALOG[k] = ent;
    }
  }

  if (!preserveExtendedRegistries || parsed.planets.length > 0) {
    CAPYTORIO_PLANET_CATALOG.length = 0;
    for (let i = 0; i < parsed.planets.length; i++) {
      CAPYTORIO_PLANET_CATALOG.push(parsed.planets[i]);
    }
  }

  if (!preserveExtendedRegistries || parsed.qualities.length > 0) {
    CAPYTORIO_QUALITY_CATALOG.length = 0;
    for (let i = 0; i < parsed.qualities.length; i++) {
      CAPYTORIO_QUALITY_CATALOG.push(parsed.qualities[i]);
    }
  }

  if (!preserveExtendedRegistries || parsed.sausageDogs.length > 0) {
    CAPYTORIO_SAUSAGE_DOG_CATALOG.length = 0;
    for (let i = 0; i < parsed.sausageDogs.length; i++) {
      CAPYTORIO_SAUSAGE_DOG_CATALOG.push(parsed.sausageDogs[i]);
    }
  }

  CAPYTORIO_RECIPES.length = 0;
  for (let i = 0; i < parsed.recipes.length; i++) {
    CAPYTORIO_RECIPES.push(parsed.recipes[i]);
  }

  CAPYTORIO_ALL_RECIPES.length = 0;
  for (let i = 0; i < parsed.allRecipes.length; i++) {
    CAPYTORIO_ALL_RECIPES.push(parsed.allRecipes[i]);
  }

  CAPYTORIO_SYNTHESIZED_RECIPES.length = 0;
  for (let i = 0; i < parsed.synthesizedRecipes.length; i++) {
    CAPYTORIO_SYNTHESIZED_RECIPES.push(parsed.synthesizedRecipes[i]);
  }

  CAPYTORIO_TECHS.length = 0;
  for (let i = 0; i < parsed.techs.length; i++) {
    CAPYTORIO_TECHS.push(parsed.techs[i]);
  }

  CAPYTORIO_ALL_TECHS.length = 0;
  for (let i = 0; i < parsed.allTechs.length; i++) {
    CAPYTORIO_ALL_TECHS.push(parsed.allTechs[i]);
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

  _allRecipeMap.clear();
  for (let i = 0; i < CAPYTORIO_ALL_RECIPES.length; i++) {
    _allRecipeMap.set(CAPYTORIO_ALL_RECIPES[i].id, CAPYTORIO_ALL_RECIPES[i]);
  }

  _techMap.clear();
  for (let i = 0; i < CAPYTORIO_TECHS.length; i++) {
    _techMap.set(CAPYTORIO_TECHS[i].id, CAPYTORIO_TECHS[i]);
  }

  _allTechMap.clear();
  for (let i = 0; i < CAPYTORIO_ALL_TECHS.length; i++) {
    _allTechMap.set(CAPYTORIO_ALL_TECHS[i].id, CAPYTORIO_ALL_TECHS[i]);
  }

  catalogHydrated = CAPYTORIO_RECIPES.length > 0 || CAPYTORIO_ALL_RECIPES.length > 0;
  catalogVersion += 1;
  _cachedHydratedCatalogSnapshot = catalogHydrated
    ? {
        recipes: [...CAPYTORIO_RECIPES],
        allRecipes: [...CAPYTORIO_ALL_RECIPES],
        synthesizedRecipes: [...CAPYTORIO_SYNTHESIZED_RECIPES],
        techs: [...CAPYTORIO_TECHS],
        allTechs: [...CAPYTORIO_ALL_TECHS],
        items: { ...CAPYTORIO_ITEM_CATALOG },
        fluids: { ...CAPYTORIO_FLUID_SPECS },
        entities: { ...CAPYTORIO_ENTITY_CATALOG },
        planets: [...CAPYTORIO_PLANET_CATALOG],
        qualities: [...CAPYTORIO_QUALITY_CATALOG],
        sausageDogs: [...CAPYTORIO_SAUSAGE_DOG_CATALOG],
      }
    : null;
  notifyLuaListeners();
  return getCapytorioLuaCatalogInfo();
}

/**
 * Returns the currently committed parsed Lua catalog snapshot for zero-fetch transfer
 * into off-thread simulation Web Workers (where `window`/`localStorage` are unavailable).
 */
export function getHydratedCapytorioCatalogSnapshot(): ParsedCapytorioLuaCatalog | null {
  return catalogHydrated ? _cachedHydratedCatalogSnapshot : null;
}

export function applyCapytorioLuaPackBundle(
  packs: CapytorioRawLuaPacks,
  mode: CapytorioLuaSourceMode = 'live_server'
): CapytorioLuaCatalogInfo {
  _qualityMetaCache.clear();
  _proceduralItemMetaCache.clear();
  activeRawPacks = { ...packs };
  activeRecipeLuaSource = [packs.recipesBaseLua ?? '', packs.recipesSpaceAgeLua ?? ''].filter(Boolean).join('\n');
  activeTechLuaSource = [packs.technologiesBaseLua ?? '', packs.technologiesSpaceAgeLua ?? ''].filter(Boolean).join('\n');
  const parsed = parseCapytorioLuaPackBundle(packs, {
    isCustomOverride: mode === 'custom_override',
    synthesizeExtras: mode !== 'custom_override',
  });
  return commitParsedCatalog(parsed, mode, false);
}

export function applyCapytorioLuaSources(
  recipeLua: string,
  techLua: string,
  mode: CapytorioLuaSourceMode = 'live_server'
): CapytorioLuaCatalogInfo {
  const parsed = parseCapytorioLuaCatalog(recipeLua, techLua);
  activeRecipeLuaSource = recipeLua;
  activeTechLuaSource = techLua;
  return commitParsedCatalog(parsed, mode, true);
}

export function getActiveCapytorioLuaSources(): {
  recipeLua: string;
  techLua: string;
  packs: CapytorioRawLuaPacks;
  sourceMode: CapytorioLuaSourceMode;
} {
  if (typeof window === 'undefined') {
    ensureNodeRawLuaPacksLoaded();
  }
  return {
    recipeLua: activeRecipeLuaSource,
    techLua: activeTechLuaSource,
    packs: activeRawPacks,
    sourceMode: activeSourceMode,
  };
}

export function setCustomCapytorioLuaSources(
  recipeLua?: string | null,
  techLua?: string | null
): CapytorioLuaCatalogInfo {
  if (typeof window === 'undefined') {
    ensureNodeRawLuaPacksLoaded();
  }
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
  const diskPacks = readAllCanonicalLuaPacksFromNodeDisk();
  if (diskPacks) {
    return applyCapytorioLuaPackBundle(diskPacks, 'bundled');
  }
  return reloadCapytorioLuaFromServer(true);
}

async function fetchAllCanonicalLuaPacks(force: boolean): Promise<CapytorioRawLuaPacks | null> {
  if (typeof fetch !== 'function' || typeof window === 'undefined') {
    return null;
  }
  const cacheBust = force ? `?t=${Date.now()}` : '';
  const fetchMode: RequestCache = force ? 'no-store' : 'default';
  const responses = await Promise.all(
    CAPYTORIO_LUA_PACK_FILES.map((file) => fetch(`./data/capytorio/${file}${cacheBust}`, { cache: fetchMode }))
  );
  if (responses.some((r) => !r.ok)) {
    return null;
  }
  const texts = await Promise.all(responses.map((r) => r.text()));
  return {
    itemsLua: texts[0],
    fluidsLua: texts[1],
    entitiesLua: texts[2],
    recipesBaseLua: texts[3],
    recipesSpaceAgeLua: texts[4],
    technologiesBaseLua: texts[5],
    technologiesSpaceAgeLua: texts[6],
    planetsLua: texts[7],
    qualityLua: texts[8],
    sausageDogsLua: texts[9],
  };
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
    const packs = await fetchAllCanonicalLuaPacks(force);
    if (
      packs &&
      packs.recipesBaseLua?.includes('data:extend') &&
      packs.technologiesBaseLua?.includes('data:extend')
    ) {
      return applyCapytorioLuaPackBundle(packs, 'live_server');
    }
  } catch {
    // Offline or non-HTTP environment gracefully keeps existing catalog state
  }
  return getCapytorioLuaCatalogInfo();
}

/**
 * Lazy async hydration gate for the 10 canonical `./data/capytorio/*.lua` packs.
 * - In Node unit tests: already hydrated synchronously from disk on import.
 * - In browser runtime: fetches all 10 `.lua` packs once on first Capytorio or Capypedia open
 *   (deduplicating concurrent callers and respecting custom localStorage overrides).
 */
export function applyPrecompiledCapytorioCatalog(
  parsed: ParsedCapytorioLuaCatalog,
  mode: CapytorioLuaSourceMode = 'live_server'
): CapytorioLuaCatalogInfo {
  return commitParsedCatalog(parsed, mode, false);
}

async function fetchPrecompiledCatalogManifest(): Promise<ParsedCapytorioLuaCatalog | null> {
  if (typeof fetch !== 'function' || typeof window === 'undefined') {
    return null;
  }
  try {
    const manifestUrl = `./data/capytorio/catalog-manifest.json?v=${encodeURIComponent(CAPYGAME_VERSION)}`;
    const res = await fetch(manifestUrl, { cache: 'no-cache' });
    if (!res.ok) return null;
    const payload = (await res.json()) as {
      schemaVersion?: number;
      catalog?: ParsedCapytorioLuaCatalog;
    } | null;
    if (
      payload &&
      payload.schemaVersion === CAPYTORIO_CATALOG_MANIFEST_SCHEMA_VERSION &&
      payload.catalog &&
      Array.isArray(payload.catalog.recipes) &&
      payload.catalog.recipes.length > 0 &&
      Array.isArray(payload.catalog.techs) &&
      payload.catalog.techs.length > 0
    ) {
      return payload.catalog;
    }
  } catch {
    // Fall back cleanly to live 10-pack .lua fetch + parse
  }
  return null;
}

export function ensureCapytorioCatalogLoaded(force: boolean = false): Promise<CapytorioLuaCatalogInfo> {
  if (!force && catalogHydrated) {
    return Promise.resolve(getCapytorioLuaCatalogInfo());
  }
  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    if (!force) {
      const precompiled = readPrecompiledCatalogManifestFromNodeDisk();
      if (precompiled) {
        return Promise.resolve(applyPrecompiledCapytorioCatalog(precompiled, 'bundled'));
      }
    }
    const diskPacks = readAllCanonicalLuaPacksFromNodeDisk();
    if (diskPacks) {
      return Promise.resolve(applyCapytorioLuaPackBundle(diskPacks, 'bundled'));
    }
    return Promise.resolve(getCapytorioLuaCatalogInfo());
  }
  if (!force && pendingCatalogLoadPromise) {
    return pendingCatalogLoadPromise;
  }
  const isDev = Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);
  const loadPromise = (async () => {
    if (!force && !isDev) {
      const precompiled = await fetchPrecompiledCatalogManifest();
      if (precompiled) {
        return applyPrecompiledCapytorioCatalog(precompiled, 'live_server');
      }
    }
    return reloadCapytorioLuaFromServer(force);
  })().finally(() => {
    if (pendingCatalogLoadPromise === loadPromise) {
      pendingCatalogLoadPromise = null;
    }
  });
  pendingCatalogLoadPromise = loadPromise;
  return loadPromise;
}

export function ensureLiveCapytorioLuaSync(): void {
  if (typeof window !== 'undefined' && typeof fetch === 'function') {
    if (!catalogHydrated) {
      void ensureCapytorioCatalogLoaded(false);
    } else if (Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV)) {
      void reloadCapytorioLuaFromServer(false);
    }
  }
}

// Synchronous initialization in Node (fresh precompiled catalog-manifest.json fast-path with automatic raw .lua fallback)
// or saved custom override in browser. Production browser bundles never inline `.lua` text — they hydrate lazily via `ensureCapytorioCatalogLoaded()`.
(function initCapytorioCatalogFromLua() {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(CUSTOM_LUA_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as { recipeLua?: string; techLua?: string };
        if (parsed && typeof parsed.recipeLua === 'string' && typeof parsed.techLua === 'string') {
          applyCapytorioLuaSources(parsed.recipeLua, parsed.techLua, 'custom_override');
          return;
        }
      }
    }
  } catch {
    // Ignore localStorage parse errors
  }

  const precompiled = readPrecompiledCatalogManifestFromNodeDisk();
  if (precompiled) {
    applyPrecompiledCapytorioCatalog(precompiled, 'bundled');
    return;
  }

  const diskPacks = readAllCanonicalLuaPacksFromNodeDisk();
  if (diskPacks) {
    applyCapytorioLuaPackBundle(diskPacks, 'bundled');
  }
})();
