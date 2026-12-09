import {
  ALL_TECH_BY_ID,
  CAPYTORIO_ALL_RECIPES,
  CAPYTORIO_ALL_TECHS,
  CAPYTORIO_BEACON_SPEC,
  CAPYTORIO_ENTITY_CATALOG,
  CAPYTORIO_FLUID_IDS,
  CAPYTORIO_FLUID_SPECS,
  CAPYTORIO_HOTBAR_ORDER,
  CAPYTORIO_ITEM_CATALOG,
  CAPYTORIO_MACHINE_SPECS,
  CAPYTORIO_MODULE_EFFECTS,
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  CAPYTORIO_PLANET_CATALOG,
  CAPYTORIO_QUALITY_CATALOG,
  CAPYTORIO_RECIPES,
  CAPYTORIO_SAUSAGE_DOG_CATALOG,
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  CAPYTORIO_TECHS,
  CAPYTORIO_URANIUM_FUEL_CELL_BURN_SEC,
  TECH_BY_ID,
  getCapytorioBaseFootprint,
  getCapytorioBurnerFuelDurationSec,
  getCapytorioFuelEnergyMj,
  getCapytorioItemMeta,
  getCapytorioItemStackSize,
  getCapytorioMachineBasePowerDemandMw,
  isCapytorioChemicalFuelItem,
  isCapytorioFluidId,
  resolveCapytorioItemShape,
  type CapytorioCatalogStatus,
  type CapytorioItemShape,
  type CapytorioMachineType,
  type CapytorioRecipeSpec,
  type CapytorioResearchTrigger,
  type CapytorioTechSpec,
} from './CapytorioData';
import type { CapytorioTileInspection } from '../sim/CapytorioFactoryEngine';
import {
  CAPYGAME_OTHER_TUTORIALS,
  CAPYGAME_OVERVIEW_COPY,
  CAPYGAME_TUTORIALS,
  CAPYTORIO_ATTRIBUTION_COPY,
  CAPYTORIO_TUTORIALS,
} from '../../engine/TutorialCatalog';
import {
  CAPYPEDIA_ABOUT_ENTRY_ID,
  CAPYPEDIA_BELT_PLANNER_ENTRY_ID,
  CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID,
  CAPYPEDIA_PERFORMANCE_ENTRY_ID,
  CAPYPEDIA_PR_PREVIEW_ENTRY_ID,
  CAPYPEDIA_SIMLAB_ENTRY_ID,
  CAPYPEDIA_TUTORIALS_ENTRY_ID,
} from '../CapytorioStateGuard';
import {
  WUBE_FACTORIO_DATA_REPO_URL,
  WUBE_FACTORIO_DATA_TAG,
  resolveWubeFactorioDataUrl,
} from './CapytorioDataSourceIndex';
import {
  expandExternalSearchTerms,
  getExternalSearchAliasText,
  matchesExpandedSearchTerms,
  scoreExternalSearchAliasMatch,
  toExternalFactorioHyphenId,
  toExternalFactorioUnderscoreId,
  toExternalFactorioWikiTitle,
  toNativeCapyId,
} from './CapytorioExternalIdCodec';
import {
  CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID,
  CAPYPEDIA_DOC_README_ENTRY_ID,
  CAPYPEDIA_PROJECT_DOCS,
  type CapypediaProjectDocIconKind,
  type CapypediaProjectDocId,
} from '../../engine/ProjectDocsCatalog';

export {
  CAPYPEDIA_ABOUT_ENTRY_ID,
  CAPYPEDIA_BELT_PLANNER_ENTRY_ID,
  CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID,
  CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID,
  CAPYPEDIA_DOC_README_ENTRY_ID,
  CAPYPEDIA_PERFORMANCE_ENTRY_ID,
  CAPYPEDIA_PR_PREVIEW_ENTRY_ID,
  CAPYPEDIA_PROJECT_DOCS,
  CAPYPEDIA_SIMLAB_ENTRY_ID,
  CAPYPEDIA_TUTORIALS_ENTRY_ID,
  WUBE_FACTORIO_DATA_REPO_URL,
  WUBE_FACTORIO_DATA_TAG,
  resolveWubeFactorioDataUrl,
};

export interface CapytorioPediaPrPreviewDescriptor {
  prNumber: number | null;
  badgeLabel: string;
  branchLabel: string;
  versionLabel?: string | null;
  title?: string | null;
  body?: string | null;
  headBranch?: string | null;
}

export interface BuildCapytorioPediaCatalogOptions {
  prPreview?: CapytorioPediaPrPreviewDescriptor | null;
}

export type CapytorioPediaCategory =
  | 'guide'
  | 'docs'
  | 'buildings'
  | 'logistics'
  | 'fluids'
  | 'resources'
  | 'intermediates'
  | 'science'
  | 'tech'
  | 'planets'
  | 'quality'
  | 'factions'
  | 'world';

export type CapytorioPediaIcon =
  | { kind: 'about'; color: string }
  | { kind: 'pr_preview'; color: string }
  | { kind: 'simlab'; color: string }
  | { kind: 'tutorials'; color: string }
  | { kind: 'doc'; docKind: CapypediaProjectDocIconKind; color: string }
  | { kind: 'machine'; machineType: CapytorioMachineType; variantItemId?: string; color: string }
  | { kind: 'item'; itemId?: string; shape: CapytorioItemShape; color: string }
  | { kind: 'fluid'; fluidId?: string; color: string }
  | { kind: 'planet'; color: string }
  | { kind: 'quality'; color: string; level: number }
  | { kind: 'faction'; color: string }
  | { kind: 'world'; worldKind: 'tree' | 'beacon' | 'terrain' }
  | { kind: 'tech'; color: string };

export interface CapytorioPediaStat {
  label: string;
  value: string;
}

export interface CapytorioPediaRelatedEntry {
  id: string;
  label: string;
  description?: string;
}

export interface CapytorioPediaExternalLinks {
  wikiUrl?: string;
  wikiLabel?: string;
  factoriopediaUrl?: string;
  factoriopediaLabel?: string;
  factorioDataUrl?: string;
  factorioDataLabel?: string;
}

export const FACTORIO_WIKI_BASE_URL = 'https://wiki.factorio.com';
export const FACTORIOPEDIA_ONLINE_BASE_URL = 'https://factoriopedia.lukasbach.com';

export interface CapytorioPediaGuideSection {
  title: string;
  summary?: string;
  items: Array<{ label: string; detail: string }>;
}

export interface CapytorioPediaEntry {
  id: string;
  kind:
    | 'about'
    | 'pr_preview'
    | 'simlab'
    | 'tutorials'
    | 'doc'
    | 'machine'
    | 'item'
    | 'fluid'
    | 'tech'
    | 'planet'
    | 'quality'
    | 'faction'
    | 'world';
  title: string;
  shortName: string;
  subtitle: string;
  category: CapytorioPediaCategory;
  categoryLabel: string;
  status?: CapytorioCatalogStatus;
  description: string;
  sourceSummary: string;
  tips: string[];
  guideSections?: CapytorioPediaGuideSection[];
  stats: CapytorioPediaStat[];
  icon: CapytorioPediaIcon;
  docId?: CapypediaProjectDocId;
  externalLinks?: CapytorioPediaExternalLinks;
  relatedEntryIds?: CapytorioPediaRelatedEntry[];
  placeableToolId?: string;
  machineBaseType?: CapytorioMachineType;
  itemId?: string;
  techId?: string;
  researchTrigger?: CapytorioResearchTrigger;
  buildCost: Array<{ item: string; count: number }>;
  producedByRecipes: CapytorioRecipeSpec[];
  usedInRecipes: CapytorioRecipeSpec[];
  stationRecipes: CapytorioRecipeSpec[];
  unlockedByTechs: CapytorioTechSpec[];
  usedAsTechCostIn: CapytorioTechSpec[];
  unlockedRecipesForTech: CapytorioRecipeSpec[];
  techPrerequisites: CapytorioTechSpec[];
  searchText: string;
}

const RESOURCE_DESCRIPTIONS: Record<string, string> = {
  iron_ore:
    'Primary metallic ore found in starter and outer deposits. Smelt in a furnace to produce Iron plates.',
  copper_ore:
    'Warm orange ore seam essential for Copper plates, Electronic circuits, Copper cable, and science packs.',
  coal:
    'Combustible 4 MJ black mineral seam. Burns inside Boilers, Stone/Steel furnaces, and Burner drills, and combines with Petroleum gas into Plastic bars.',
  stone:
    'Quarry mineral used for Stone furnaces, Stone bricks, Concrete foundations, Rail tracks, Landfill, and Walls.',
  wood:
    'Raw 2 MJ timber harvested from grove trees [E]. Used for Wooden chests and Small electric poles, and burns cleanly in Boilers and burner furnaces.',
  crude_oil:
    'Pressurized dark hydrocarbon fluid extracted by Pumpjacks and refined in Oil refineries into Petroleum gas, Light oil, and Heavy oil.',
  uranium_ore:
    'Luminous radioactive ore veins outside the starting area. Mine with Sulfuric acid piped into Electric mining drills and enrich in a Centrifuge.',
  uranium_235:
    'Enriched fissile isotope produced by Uranium processing and Cascade enrichment for fabricating 8 GJ Uranium fuel cells.',
  uranium_fuel_cell:
    'High-density 8 GJ nuclear fuel assembly powering 5×5 Nuclear reactors (and delivering 60.0s sustained burn in Capytorio generators).',
  yuzu_sap:
    'Golden 3 MJ citrus extract crafted from harvested Fresh oranges. Serves as a renewable bio-fuel for Boilers and burner machines.',
  orange:
    'Fresh 2 MJ citrus harvested as a bonus yield from grove trees [E] alongside Wood. Burns cleanly as renewable bio-fuel.',
};

const VARIANT_DESCRIPTIONS: Record<string, string> = {
  pumpjack: 'Heavy 3×3 nodding-donkey derrick placed directly over Crude oil wells (and Space Age vents) to pump continuous fluid onto your pipeline network.',
  centrifuge: 'High-speed 3×3 isotopic enrichment plant that refines mined Uranium ore into fissile Uranium-235, Cascade cycles, and Uranium fuel cells.',
  pipe: 'Pressurized 1×1 industrial fluid conduit connecting Offshore pumps, Boilers, Oil refineries, Chemical plants, and Storage tanks.',
  pipe_to_ground: 'Subterranean 1×1 fluid conduit pair jumping up to 10 tiles (9-tile gap) underneath belt buses and rail yards.',
  pump: 'High-pressure 1×2 directional inline booster pump moving up to 1,200 fluid/s and extending pipelines past 320×320 segments.',
  storage_tank: 'Industrial 3×3 pressurized reservoir holding 25,000 units of any single fluid with 4 corner pipe ports.',
  oil_refinery: 'Heavy 5×5 fractional distillation complex with cracking towers and flare stack for refining Crude oil into Petroleum gas, Light oil, and Heavy oil.',
  chemical_plant: 'Dual-chamber 3×3 chemical synthesis plant for Plastic bars, Sulfur, Sulfuric acid, Lubricant, Batteries, Cracking, and Rocket fuel.',
  rail: 'Standard-gauge steel track segment supporting 16-direction smooth curves and elevated overpasses.',
  train_stop: 'Automated 2×2 railway station beacon and signal mast that marks loading and unloading zones along rail corridors.',
  locomotive: 'Heavy 600 kW railway engine hauling Cargo, Fluid, and Artillery wagons along automated train schedules.',
  cargo_wagon: '40-slot armored railway freight car built to haul bulk plates, circuits, and ore shipments along rail lines.',
  beeport: '4×4 golden beehive hangar providing a 50×50 forager zone, 110×110 worker zone, and fast charging pads for Worker and Forager bees.',
  boiler: '3×2 coal/solid-fuel steam boiler consuming 1.8 MW of chemical fuel to convert 6/s Water into 60/s 165 C Steam (feeds 2 Steam engines).',
  steam_engine: '3×5 reciprocating generator consuming 30/s 165 C Steam to supply 900 kW of load-throttled electric power.',
  steam_turbine: 'High-output 3×5 multi-stage steam turbine consuming 60/s 500 C Steam from Heat exchangers to generate 5.82 MW.',
  solar_panel: 'Clean 3×3 photovoltaic collector array delivering 60 kW peak on Capys World (400% on Lava World, 300% in orbit, 1% on Penguin World).',
  accumulator: 'High-voltage 2×2 5 MJ capacitor bank charging and discharging at up to 300 kW to buffer solar nights and Zappy World lightning.',
  nuclear_reactor: 'Containment-shielded 5×5 Cherenkov fission core generating 40 MW of thermal heat (+100% per adjacent active reactor).',
  beacon: `3×3 module transmission tower that broadcasts +${Math.round(CAPYTORIO_BEACON_SPEC.baseSpeedBonus * 100)}% base speed plus ${Math.round(CAPYTORIO_BEACON_SPEC.transmissionEfficiency * 100)}% of socketed speed and efficiency module bonuses across a ${CAPYTORIO_BEACON_SPEC.supplyAreaTiles}×${CAPYTORIO_BEACON_SPEC.supplyAreaTiles} square supply area (${CAPYTORIO_BEACON_SPEC.supplyAreaDistance} tiles outward).`,
  radar: '3×3 rotating long-range reconnaissance dish that continuously scans surrounding factory sectors and relays wireless circuit signals.',
  rocket_silo: '9×9 orbital launch complex crafting 50 Rocket parts to launch up to 1,000 kg of cargo directly to Space platforms and CapySol worlds.',
  offshore_pump: 'Zero-power 1×1 shoreline intake pump drawing 1,200/s of Water, Lava, Heavy oil, or Ammoniacal solution depending on planet.',
  substation: '2×2 high-voltage transformer bay distributing power across an 18×18 supply area with 18-tile wire reach.',
  stone_wall: 'Reinforced 1×1 beveled masonry fortification block for securing factory perimeters.',
  gate: 'Armored 1×1 retractable blast gate that opens smoothly for your Capybara, vehicles, and trains.',
  gun_turret: 'Automated 2×2 physical autocannon turret that pops stolen items off Sausage Dogs onto dry land.',
  laser_turret: 'High-energy 2×2 electric emitter turret with 24-tile range for ammo-free perimeter coverage.',
  speed_module: `Socketable machine upgrade that boosts crafting and mining speed by +${Math.round(CAPYTORIO_MODULE_EFFECTS.speed_module.speedDelta * 100)}% (with +${Math.round(CAPYTORIO_MODULE_EFFECTS.speed_module.powerDelta * 100)}% power draw).`,
  speed_module_2: `Tier-2 socketable upgrade boosting machine speed by +${Math.round(CAPYTORIO_MODULE_EFFECTS.speed_module_2.speedDelta * 100)}% (with +${Math.round(CAPYTORIO_MODULE_EFFECTS.speed_module_2.powerDelta * 100)}% power draw).`,
  efficiency_module: `Socketable machine upgrade that reduces electrical power draw by ${Math.round(CAPYTORIO_MODULE_EFFECTS.efficiency_module.powerDelta * 100)}% (down to a 20% floor).`,
  efficiency_module_2: `Tier-2 socketable upgrade reducing electrical power draw by ${Math.round(CAPYTORIO_MODULE_EFFECTS.efficiency_module_2.powerDelta * 100)}% (down to a 20% floor).`,
  productivity_module: `Socketable machine upgrade adding +${Math.round(CAPYTORIO_MODULE_EFFECTS.productivity_module.prodDelta * 100)}% bonus output cycles (with ${Math.round(CAPYTORIO_MODULE_EFFECTS.productivity_module.speedDelta * 100)}% speed and +${Math.round(CAPYTORIO_MODULE_EFFECTS.productivity_module.powerDelta * 100)}% power draw).`,
  productivity_module_2: `Tier-2 socketable upgrade adding +${Math.round(CAPYTORIO_MODULE_EFFECTS.productivity_module_2.prodDelta * 100)}% bonus output cycles (with ${Math.round(CAPYTORIO_MODULE_EFFECTS.productivity_module_2.speedDelta * 100)}% speed and +${Math.round(CAPYTORIO_MODULE_EFFECTS.productivity_module_2.powerDelta * 100)}% power draw).`,
  repair_pack: 'Field maintenance toolkit that restores damaged structures to 100% integrity and grants a 30s +20% tune-up speed boost.',
};

const MACHINE_TIPS: Record<CapytorioMachineType, string[]> = {
  drill: [
    'Place directly on top of an ore seam tile. Its chute points toward the orange direction arrow.',
    'Press [R] while hovering or inspecting to rotate its output chute into a transport belt, furnace, or chest.',
    'If no belt or chest is in front, mined ore outputs to the drill buffer.',
  ],
  belt: [
    'Automatically bends smoothly into curved corners when belts feed sideways into another belt.',
    'Inspect any belt to highlight its full item network (Green Producers -> Amber Intermediaries -> Cyan Consumers) and toggle All Map or Suggest Ghosts.',
    'Press [Alt+B] (or open bottom-right Tools -> Belt Plan) to launch the Intelligent Belt Planner for Start -> End routing, optimal ghost replacements, and Box/Lasso auto-repair.',
    'Press [E] (or click Pick up in the top-right info box) to scoop carried items right off the belt.',
    'Your Capybara glides faster when walking along belt direction arrows!',
  ],
  inserter: [
    'Picks up items from the tile directly BEHIND the arrow and drops them onto the tile IN FRONT.',
    'Inserters only load ingredients that the target furnace, assembling machine, or lab actually accepts.',
    'Press [R] to reverse or rotate pickup/drop direction cleanly.',
  ],
  furnace: [
    'Automatically detects smeltable ores loaded by hand [F], inserters, or directly from Electric mining drills.',
    'Outputs Iron plate, Copper plate, Steel plate, Stone brick, and any active smelting recipe.',
    'Connect an inserter pointing out into a belt or Iron chest so smelting never stalls at capacity.',
  ],
  assembler: [
    'Open [Inspect / Click] to assign any unlocked crafting recipe from Logistics, Intermediates, Combat, or Science.',
    'Upgrade to Assembling machine 2 or 3 for faster crafting throughput, fluid inputs, and module slots.',
    'Feed ingredients from belts via inserters or press [F] to quick-load from your pocket.',
  ],
  boiler: [
    'Burns chemical fuel (1.8 MW) to boil 6/s Water into 60/s 165 C Steam — enough to power two Steam engines at 1.8 MW total.',
    'Feed Coal with a Burner inserter so your power plant stays blackout-proof and restarts automatically.',
    'Water enters from either side port and 165 C Steam exits out the top/front steam manifold.',
  ],
  generator: [
    'Connect 1 Offshore pump -> 2 Boilers (1.8 MW each) -> 4 Steam engines (900 kW each) for a clean 3.6 MW Coal Power Plant.',
    'Keep grid satisfaction at 100% — brownouts slow down drills, furnaces, assembling machines, inserters, and labs.',
    'Use Burner inserters on coal feed belts so your boilers recover automatically from power blackouts.',
  ],
  lab: [
    'Consumes automated science packs to advance the active technology in the Tech Tree.',
    'You can also press Feed Sci inside Inventory or Tech panels to upload pocket science packs.',
    'Completing technologies unlocks new recipes and awards permanent DNA + Coins.',
  ],
  splitter: [
    'Accepts items from incoming belts and alternates output evenly across output lanes.',
    'Click directly over an existing straight belt to fast-replace it into a Splitter.',
  ],
  tunnel: [
    'Pair two Underground belts facing the same direction (up to 5 tiles Yellow, 7 Red, 9 Blue) to cross other lines.',
    'Drag an Underground belt straight over regular belts to auto-replace the section with paired underground hoods.',
  ],
  chest: [
    'Stores Factorio-sized item stacks (16 Wooden, 32 Iron, or 48 Steel/Logistic slots; 100/stack plates, 50/stack ore/coal, 200/stack circuits) with a red-bar slot limiter.',
    'Walk-by pocket collection can be toggled anytime in Settings -> Capytorio.',
  ],
};

const CAPYTORIO_ORIGINAL_ENTRY_IDS = new Set<string>([
  'orange',
  'yuzu_sap',
  'captive_sausage_dog_kennel',
  'world:beacon',
  'world:terrain',
]);

const WIKI_TITLE_OVERRIDES: Record<string, string> = {
  fusion_plasma: 'Plasma',
  'world:tree': 'Tree',
};

const FACTORIOPEDIA_TECH_SLUG_OVERRIDES: Record<string, string> = {};

// Prototypes introduced in Factorio 2.1 that are absent from Factoriopedia Online's 2.0 data dump.
const FACTORIOPEDIA_OMIT_IDS = new Set<string>(['landing_pad_unloading_bay']);

// Exact Factorio prototype types required by factoriopedia.lukasbach.com/#/pedia/<type>/<slug>
// for items whose data.json entry does not carry the generic "item" key.
const FACTORIOPEDIA_ITEM_TYPE_OVERRIDES: Record<string, string> = {
  rail: 'rail-planner',
  rail_ramp: 'rail-planner',
  repair_pack: 'repair-tool',
  space_platform_starter_pack: 'space-platform-starter-pack',
  locomotive: 'item-with-entity-data',
  cargo_wagon: 'item-with-entity-data',
  fluid_wagon: 'item-with-entity-data',
  artillery_wagon: 'item-with-entity-data',
  car: 'item-with-entity-data',
  tank: 'item-with-entity-data',
  capytron: 'item-with-entity-data',
  light_armor: 'armor',
  heavy_armor: 'armor',
  modular_armor: 'armor',
  power_armor: 'armor',
  power_armor_mk2: 'armor',
  mech_armor: 'armor',
  pistol: 'gun',
  submachine_gun: 'gun',
  shotgun: 'gun',
  combat_shotgun: 'gun',
  flamethrower: 'gun',
  rocket_launcher: 'gun',
  teslagun: 'gun',
  railgun: 'gun',
  firearm_magazine: 'ammo',
  piercing_rounds_magazine: 'ammo',
  uranium_rounds_magazine: 'ammo',
  shotgun_shell: 'ammo',
  piercing_shotgun_shell: 'ammo',
  rocket: 'ammo',
  explosive_rocket: 'ammo',
  atomic_bomb: 'ammo',
  cannon_shell: 'ammo',
  explosive_cannon_shell: 'ammo',
  uranium_cannon_shell: 'ammo',
  explosive_uranium_cannon_shell: 'ammo',
  flamethrower_ammo: 'ammo',
  artillery_shell: 'ammo',
  tesla_ammo: 'ammo',
  railgun_ammo: 'ammo',
  capture_robot_rocket: 'ammo',
  capytron_remote: 'selection-tool',
  discharge_defense_remote: 'capsule',
  artillery_targeting_remote: 'capsule',
  blueprint: 'blueprint',
  blueprint_book: 'blueprint-book',
  deconstruction_planner: 'deconstruction-item',
  upgrade_planner: 'upgrade-item',
  grenade: 'capsule',
  cluster_grenade: 'capsule',
  poison_capsule: 'capsule',
  slowdown_capsule: 'capsule',
  defender_bee_capsule: 'capsule',
  distractor_bee_capsule: 'capsule',
  destroyer_bee_capsule: 'capsule',
  cliff_explosives: 'capsule',
  raw_fish: 'capsule',
  yuzu_melon: 'capsule',
  lotus_nut: 'capsule',
  yuzu_mash: 'capsule',
  lotus_jelly: 'capsule',
  bio_nectar: 'capsule',
};

const FACTORIOPEDIA_MODULE_RE = /^(?:speed|efficiency|productivity|quality)_module(?:_[23])?$/;

function encodeFactorioWikiTitle(title: string): string {
  return encodeURIComponent(title.trim().replace(/\s+/g, '_'))
    .replace(/%28/g, '(')
    .replace(/%29/g, ')')
    .replace(/%3A/g, ':')
    .replace(/%2F/g, '/')
    .replace(/%2C/g, ',')
    .replace(/%27/g, "'");
}

function resolveFactoriopediaItemType(id: string): string {
  if (Object.prototype.hasOwnProperty.call(FACTORIOPEDIA_ITEM_TYPE_OVERRIDES, id)) {
    return FACTORIOPEDIA_ITEM_TYPE_OVERRIDES[id];
  }
  if (id.endsWith('_science_pack')) return 'tool';
  if (FACTORIOPEDIA_MODULE_RE.test(id)) return 'module';
  return 'item';
}

export function resolveCapytorioExternalLinks(
  entry: Pick<CapytorioPediaEntry, 'id' | 'kind' | 'title'>
): CapytorioPediaExternalLinks | undefined {
  if (entry.kind === 'about' || entry.kind === 'tutorials') {
    return {
      wikiUrl: `${FACTORIO_WIKI_BASE_URL}/`,
      wikiLabel: 'Official Factorio Wiki',
      factoriopediaUrl: `${FACTORIOPEDIA_ONLINE_BASE_URL}/`,
      factoriopediaLabel: 'Factoriopedia Online',
      factorioDataUrl: WUBE_FACTORIO_DATA_REPO_URL,
      factorioDataLabel: 'wube/factorio-data',
    };
  }

  if (
    entry.kind === 'faction' ||
    entry.kind === 'doc' ||
    entry.kind === 'simlab' ||
    entry.kind === 'pr_preview' ||
    CAPYTORIO_ORIGINAL_ENTRY_IDS.has(entry.id)
  ) {
    return undefined;
  }

  const strippedId = entry.id.replace(/^(?:planet|tech|quality):/, '');
  const factorioDataUrl =
    resolveWubeFactorioDataUrl(entry.id) ??
    resolveWubeFactorioDataUrl(toExternalFactorioUnderscoreId(strippedId));
  const dataLinkFields = factorioDataUrl
    ? { factorioDataUrl, factorioDataLabel: 'wube/factorio-data' }
    : {};

  if (entry.kind === 'world') {
    const wikiOverride = WIKI_TITLE_OVERRIDES[entry.id];
    if (!wikiOverride && !factorioDataUrl) return undefined;
    return {
      ...(wikiOverride
        ? {
            wikiUrl: `${FACTORIO_WIKI_BASE_URL}/${encodeFactorioWikiTitle(wikiOverride)}`,
            wikiLabel: 'Factorio Wiki',
          }
        : {}),
      ...dataLinkFields,
    };
  }

  if (entry.kind === 'quality') {
    const slug = entry.id.replace(/^quality:/, '').replace(/_/g, '-');
    return {
      wikiUrl: `${FACTORIO_WIKI_BASE_URL}/Quality`,
      wikiLabel: 'Factorio Wiki',
      factoriopediaUrl: `${FACTORIOPEDIA_ONLINE_BASE_URL}/#/pedia/quality/${encodeURIComponent(slug)}`,
      factoriopediaLabel: 'Factoriopedia',
      ...dataLinkFields,
    };
  }

  if (entry.kind === 'fluid') {
    const slug = entry.id.replace(/_/g, '-');
    const wikiTitle = WIKI_TITLE_OVERRIDES[entry.id] ?? entry.title;
    return {
      wikiUrl: `${FACTORIO_WIKI_BASE_URL}/${encodeFactorioWikiTitle(wikiTitle)}`,
      wikiLabel: 'Factorio Wiki',
      factoriopediaUrl: `${FACTORIOPEDIA_ONLINE_BASE_URL}/#/pedia/fluid/${encodeURIComponent(slug)}`,
      factoriopediaLabel: 'Factoriopedia',
      ...dataLinkFields,
    };
  }

  if (entry.kind === 'planet') {
    const rawPlanetId = entry.id.replace(/^planet:/, '');
    const slug = toExternalFactorioHyphenId(rawPlanetId);
    const fpType =
      rawPlanetId === 'space_platform'
        ? 'surface'
        : rawPlanetId === 'solar_system_edge' || rawPlanetId === 'booped_planet'
          ? 'space-location'
          : 'planet';
    const wikiTitle = WIKI_TITLE_OVERRIDES[entry.id] ?? toExternalFactorioWikiTitle(rawPlanetId, entry.title);
    return {
      wikiUrl: `${FACTORIO_WIKI_BASE_URL}/${encodeFactorioWikiTitle(wikiTitle)}`,
      wikiLabel: 'Factorio Wiki',
      factoriopediaUrl: `${FACTORIOPEDIA_ONLINE_BASE_URL}/#/pedia/${fpType}/${encodeURIComponent(slug)}`,
      factoriopediaLabel: 'Factoriopedia',
      ...dataLinkFields,
    };
  }

  if (entry.kind === 'tech') {
    const rawTechId = entry.id.replace(/^tech:/, '');
    const resolvedTitle =
      WIKI_TITLE_OVERRIDES[entry.id] ??
      toExternalFactorioWikiTitle(rawTechId, `${entry.title} (research)`);
    const wikiTitle = resolvedTitle.endsWith('(research)')
      ? resolvedTitle
      : `${resolvedTitle} (research)`;
    const fpSlug =
      FACTORIOPEDIA_TECH_SLUG_OVERRIDES[entry.id] ??
      toExternalFactorioHyphenId(rawTechId);
    return {
      wikiUrl: `${FACTORIO_WIKI_BASE_URL}/${encodeFactorioWikiTitle(wikiTitle)}`,
      wikiLabel: 'Factorio Wiki',
      factoriopediaUrl: `${FACTORIOPEDIA_ONLINE_BASE_URL}/#/technology/${encodeURIComponent(fpSlug)}`,
      factoriopediaLabel: 'Factoriopedia',
      ...dataLinkFields,
    };
  }

  // machine | item
  const wikiTitle = WIKI_TITLE_OVERRIDES[entry.id] ?? toExternalFactorioWikiTitle(entry.id, entry.title);
  const wikiUrl = `${FACTORIO_WIKI_BASE_URL}/${encodeFactorioWikiTitle(wikiTitle)}`;
  if (FACTORIOPEDIA_OMIT_IDS.has(entry.id)) {
    return {
      wikiUrl,
      wikiLabel: 'Factorio Wiki',
      ...dataLinkFields,
    };
  }
  const slug = toExternalFactorioHyphenId(entry.id);
  const fpType = resolveFactoriopediaItemType(entry.id);
  return {
    wikiUrl,
    wikiLabel: 'Factorio Wiki',
    factoriopediaUrl: `${FACTORIOPEDIA_ONLINE_BASE_URL}/#/pedia/${fpType}/${encodeURIComponent(slug)}`,
    factoriopediaLabel: 'Factoriopedia',
    ...dataLinkFields,
  };
}

function hexToCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

function getCategoryLabel(cat: CapytorioPediaCategory): string {
  switch (cat) {
    case 'guide':
      return 'Guide';
    case 'docs':
      return 'Docs';
    case 'buildings':
      return 'Buildings';
    case 'logistics':
      return 'Logistics';
    case 'fluids':
      return 'Fluids';
    case 'resources':
      return 'Ores & Flora';
    case 'intermediates':
      return 'Parts';
    case 'science':
      return 'Science & Rocket';
    case 'tech':
      return 'Technology';
    case 'planets':
      return 'Planets';
    case 'quality':
      return 'Quality';
    case 'factions':
      return 'Sausage Dogs';
    case 'world':
    default:
      return 'World';
  }
}

function mapItemCategoryToPedia(itemId: string, itemCat: string): CapytorioPediaCategory {
  if (isCapytorioFluidId(itemId)) return 'fluids';
  const ent = CAPYTORIO_ENTITY_CATALOG[itemId];
  if (ent) {
    if (ent.category === 'logistics') return 'logistics';
    return 'buildings';
  }
  if (CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[itemId]) {
    const mapped = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[itemId];
    if (
      mapped.baseType === 'belt' ||
      mapped.baseType === 'splitter' ||
      mapped.baseType === 'tunnel' ||
      mapped.baseType === 'inserter'
    ) {
      return 'logistics';
    }
    return 'buildings';
  }
  if (itemCat === 'ore' || itemId === 'orange' || itemId === 'wood') return 'resources';
  if (itemCat === 'science' || itemCat === 'rocket') return 'science';
  if (itemCat === 'logistics') return 'logistics';
  if (itemCat === 'production') return 'buildings';
  return 'intermediates';
}

function formatSpoilDuration(spoilTicks: number): string {
  const sec = Math.max(1, Math.round(spoilTicks / 60));
  if (sec >= 3600) {
    const hrs = Math.floor(sec / 3600);
    const mins = Math.round((sec % 3600) / 60);
    return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
  }
  if (sec >= 60) {
    return `${Math.round(sec / 60)}m`;
  }
  return `${sec}s`;
}

function buildFuelSummary(id: string): string | null {
  const meta = CAPYTORIO_ITEM_CATALOG[id];
  const mjLabel = meta?.fuelValue;
  const catLabel = meta?.fuelCategories?.length ? ` (${meta.fuelCategories.join('/')})` : '';
  if (id === 'uranium_fuel_cell') {
    const label = mjLabel ?? '8 GJ';
    return `${label}${catLabel} · ${CAPYTORIO_URANIUM_FUEL_CELL_BURN_SEC.toFixed(0)}s in Reactor`;
  }
  if (isCapytorioChemicalFuelItem(id)) {
    const boilerSec = getCapytorioBurnerFuelDurationSec(id, { type: 'boiler', variantItemId: 'boiler' });
    const mj = getCapytorioFuelEnergyMj(id);
    const label = mjLabel ?? `${mj} MJ`;
    return `${label}${catLabel} · ${boilerSec.toFixed(1)}s in Boiler`;
  }
  if (mjLabel) {
    return `${mjLabel}${catLabel}`;
  }
  return null;
}

function formatResearchTriggerText(trigger: CapytorioResearchTrigger): string {
  const countPrefix = trigger.count && trigger.count > 1 ? `${trigger.count}× ` : '';
  const target = (trigger.item ?? trigger.entity ?? trigger.fluid ?? '').replace(/_/g, ' ');
  switch (trigger.type) {
    case 'mine-entity':
      return `Mine ${target}`;
    case 'craft-item':
      return `Craft ${countPrefix}${target}`;
    case 'craft-fluid':
      return `Produce ${target}`;
    case 'build-entity':
      return `Build ${target}`;
    case 'capture-spawner':
      return `Capture ${target}`;
    case 'send-item-to-orbit':
      return `Launch ${target} to orbit`;
    default:
      return `${trigger.type.replace(/-/g, ' ')} ${target}`.trim();
  }
}

import { resolvePediaIdFromTileInspection } from './CapytorioPediaResolver';
export { resolvePediaIdFromTileInspection };

function buildWorldEntries(allRecipes: CapytorioRecipeSpec[]): CapytorioPediaEntry[] {
  const treeYieldRecipes = allRecipes.filter((r) =>
    r.ingredients.some((i) => i.item === 'wood' || i.item === 'orange')
  );
  return [
    {
      id: 'world:tree',
      kind: 'world',
      title: 'Grove Tree',
      shortName: 'Grove Tree',
      subtitle: 'Harvestable Meadow Flora',
      category: 'world',
      categoryLabel: 'World',
      status: 'live',
      description:
        'A fruit-bearing Capybara grove tree scattered across starter and procedural chunks. Harvesting yields +3 Wood (2 MJ) for Wooden chests and Small electric poles plus +1 bonus Fresh orange (2 MJ).',
      sourceSummary: 'Grows naturally across procedural meadow chunks',
      tips: [
        'Press [E] near a grove tree or click Chop in the Inspector to harvest +3 Wood (+1 bonus Fresh orange).',
        'Trees clear space for expanding belts and assembling machines while supplying early timber and 2 MJ fuel.',
      ],
      stats: [
        { label: 'Yield', value: '+3 Wood (+1 Fresh orange)' },
        { label: 'Fuel Value', value: '2 MJ / Wood (5.0s burn)' },
        { label: 'Controls', value: '[E] or Click to Chop' },
      ],
      icon: { kind: 'world', worldKind: 'tree' },
      buildCost: [],
      producedByRecipes: [],
      usedInRecipes: treeYieldRecipes,
      stationRecipes: [],
      unlockedByTechs: [],
      usedAsTechCostIn: [],
      unlockedRecipesForTech: [],
      techPrerequisites: [],
      searchText: 'world:tree wild citrus grove tree wood orange harvest chop flora timber fuel',
    },
    {
      id: 'world:beacon',
      kind: 'world',
      title: 'Landing Pad',
      shortName: 'Landing Pad',
      subtitle: 'Home Base · 40 MW UFO Core · Starter Chest',
      category: 'world',
      categoryLabel: 'World',
      status: 'live',
      description:
        'Your home Landing Pad at origin (0, 0). Doubles as a starter storage chest stocked with 16 Electric furnaces, 36 Small electric poles, and starter plates/gears/circuits, and acts as an 18×18 Substation hub supplying 40.0 MW whenever your UFO is docked.',
      sourceSummary: 'Anchored at Capytorio Base Origin (0, 0)',
      tips: [
        'Click the Landing Pad at (0, 0) or press [E] over it to collect starter supplies into your pocket, or aim an inserter at it like a chest.',
        'Taking off in the UFO drops Landing Pad reactor output to 0 MW—build a Coal Power Plant or Solar array before long flights!',
        'Press [H] anytime while walking, or tap Home while flying the UFO, to return to the Landing Pad.',
      ],
      stats: [
        { label: 'Coordinates', value: '(0, 0)' },
        { label: 'Docked Power', value: '40.0 MW (18×18 Hub)' },
        { label: 'Chest Capacity', value: '2,400 items' },
        { label: 'Fast Return', value: 'Hotkey [H]' },
      ],
      icon: { kind: 'world', worldKind: 'beacon' },
      buildCost: [],
      producedByRecipes: [],
      usedInRecipes: [],
      stationRecipes: [],
      unlockedByTechs: [],
      usedAsTechCostIn: [],
      unlockedRecipesForTech: [],
      techPrerequisites: [],
      searchText: 'world:beacon landing pad surveyor beacon home warp power generator starter chest origin electric furnace',
    },
    {
      id: 'world:terrain',
      kind: 'world',
      title: 'Meadow Grass',
      shortName: 'Meadow Grass',
      subtitle: 'Buildable Factory Terrain',
      category: 'world',
      categoryLabel: 'World',
      status: 'live',
      description:
        'Firm, unobstructed 2.5m × 2.5m factory grid tiles ready for transport belts, inserters, electric furnaces, assembling machines, steam engines, and blueprint stamps.',
      sourceSummary: 'Infinite procedural 16×16 terrain chunks',
      tips: [
        'Drag across empty Meadow Grass tiles with belts, pipes, or electric poles selected for smart continuous lines.',
        'Use [Ctrl+C] / [Ctrl+X] Box or Lasso selection to copy layouts and stamp them anywhere with ghosts.',
        'Alt + Left-Click any machine, belt, ore seam, or tree to jump straight to its Capypedia page.',
      ],
      stats: [
        { label: 'Tile Grid', value: '2.5 m × 2.5 m' },
        { label: 'Chunk Size', value: '16 × 16 tiles' },
        { label: 'Buildable', value: 'Yes (all non-ore structures)' },
      ],
      icon: { kind: 'world', worldKind: 'terrain' },
      buildCost: [],
      producedByRecipes: [],
      usedInRecipes: [],
      stationRecipes: [],
      unlockedByTechs: [],
      usedAsTechCostIn: [],
      unlockedRecipesForTech: [],
      techPrerequisites: [],
      searchText: 'world:terrain meadow grass ground floor grid buildable tile',
    },
  ];
}

function buildGuideEntries(
  prPreview: CapytorioPediaPrPreviewDescriptor | null = null
): CapytorioPediaEntry[] {
  const formatTutorialSearch = (list: typeof CAPYGAME_TUTORIALS) =>
    list
      .map(
        (tut) =>
          `${tut.id} ${tut.title} ${tut.badge} ${tut.summary} ${tut.durationLabel} ${tut.steps
            .map((s) => `${s.title} ${s.instruction} ${s.controlHint}`)
            .join(' ')}`
      )
      .join(' ');
  const capygameTutorialSearchChunk = formatTutorialSearch(CAPYGAME_OTHER_TUTORIALS);
  const capytorioTutorialSearchChunk = formatTutorialSearch(CAPYTORIO_TUTORIALS);

  const aboutRelated: CapytorioPediaRelatedEntry[] = [];
  if (prPreview) {
    aboutRelated.push({
      id: CAPYPEDIA_PR_PREVIEW_ENTRY_ID,
      label: `${prPreview.badgeLabel} Testing Guide`,
      description: prPreview.title?.trim() || 'View PR summary and human testing instructions in-game',
    });
  }
  aboutRelated.push(
    {
      id: CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID,
      label: 'Capytorio Tutorials',
      description: 'Factory basics, Smart Starter Factory & Coal Power Autopilot',
    },
    {
      id: CAPYPEDIA_TUTORIALS_ENTRY_ID,
      label: 'CapyGame Tutorials',
      description: 'Infinite Zoom flight, Forest Games & Pilot Setup guides',
    },
    {
      id: CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID,
      label: 'Changelog (Release History)',
      description: 'Full chronological version history & release notes',
    },
    {
      id: CAPYPEDIA_DOC_README_ENTRY_ID,
      label: 'README (Project Overview)',
      description: 'Modes, saves, credits, license & quick start',
    }
  );

  const entries: CapytorioPediaEntry[] = [
    {
      id: CAPYPEDIA_ABOUT_ENTRY_ID,
      kind: 'about',
      title: CAPYGAME_OVERVIEW_COPY.heading,
      shortName: 'About',
      subtitle: CAPYGAME_OVERVIEW_COPY.subtitle,
      category: 'guide',
      categoryLabel: 'Guide',
      status: 'live',
      description: CAPYGAME_OVERVIEW_COPY.summary,
      sourceSummary: 'CapyGame Help, Controls, Credits & Legal',
      tips: [CAPYGAME_OVERVIEW_COPY.controlsSummary],
      stats: [
        { label: 'Modes', value: 'Infinite Zoom · Forest · Capytorio' },
        { label: 'Tutorials', value: `${CAPYGAME_TUTORIALS.length} interactive guides` },
        { label: 'Saves', value: '100% On-Device + Optional Drive' },
      ],
      icon: { kind: 'about', color: '#38bdf8' },
      relatedEntryIds: aboutRelated,
      buildCost: [],
      producedByRecipes: [],
      usedInRecipes: [],
      stationRecipes: [],
      unlockedByTechs: [],
      usedAsTechCostIn: [],
      unlockedRecipesForTech: [],
      techPrerequisites: [],
      searchText: `${CAPYPEDIA_ABOUT_ENTRY_ID} ${CAPYGAME_OVERVIEW_COPY.heading} ${CAPYGAME_OVERVIEW_COPY.subtitle} ${CAPYGAME_OVERVIEW_COPY.summary} ${CAPYGAME_OVERVIEW_COPY.controlsSummary} ${CAPYTORIO_ATTRIBUTION_COPY.heading} ${CAPYTORIO_ATTRIBUTION_COPY.tribute} ${CAPYTORIO_ATTRIBUTION_COPY.mapgenCredit} help overview controls credits attribution wube factorio frank hamand mapgen settings feedback bug report privacy terms version`.toLowerCase(),
    },
  ];

  if (prPreview) {
    const prBadge = prPreview.badgeLabel.trim() || 'PR Preview';
    const prSubtitle =
      prPreview.title && prPreview.title.trim().length > 0
        ? prPreview.title.trim()
        : 'PR Release & Human Testing Instructions';
    const prNumToken = prPreview.prNumber !== null ? `#${prPreview.prNumber} ${prPreview.prNumber}` : '';
    entries.push({
      id: CAPYPEDIA_PR_PREVIEW_ENTRY_ID,
      kind: 'pr_preview',
      title: prBadge,
      shortName: prBadge,
      subtitle: prSubtitle,
      category: 'guide',
      categoryLabel: 'PR Preview',
      status: 'live',
      description:
        'In-game pull request summary and step-by-step Human Testing instructions for this preview build.',
      sourceSummary: prPreview.branchLabel || prBadge,
      tips: [
        'Check off Human Testing steps as you verify each scenario in-game.',
        'Use Refresh to pull the latest PR description edits directly from GitHub.',
      ],
      stats: [
        { label: 'Release', value: prPreview.versionLabel || prBadge },
        { label: 'Channel', value: prPreview.branchLabel || prBadge },
      ],
      icon: { kind: 'pr_preview', color: '#f59e0b' },
      relatedEntryIds: [
        {
          id: CAPYPEDIA_ABOUT_ENTRY_ID,
          label: CAPYGAME_OVERVIEW_COPY.heading,
          description: 'Overview, quick controls, credits, feedback & legal links',
        },
        {
          id: CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID,
          label: 'Changelog (Release History)',
          description: 'Full chronological version history & release notes',
        },
      ],
      buildCost: [],
      producedByRecipes: [],
      usedInRecipes: [],
      stationRecipes: [],
      unlockedByTechs: [],
      usedAsTechCostIn: [],
      unlockedRecipesForTech: [],
      techPrerequisites: [],
      searchText: `${CAPYPEDIA_PR_PREVIEW_ENTRY_ID} pr pull request preview release human testing instructions checklist verify qa ${prBadge} ${prPreview.branchLabel} ${prNumToken} ${prPreview.versionLabel ?? ''} ${prPreview.headBranch ?? ''} ${prSubtitle} ${(prPreview.body ?? '').slice(0, 4000)}`.toLowerCase(),
    });
  }

  entries.push(
    {
      id: CAPYPEDIA_SIMLAB_ENTRY_ID,
      kind: 'simlab',
      title: 'Sim Lab (Live 3D Unit Tests)',
      shortName: 'Sim Lab',
      subtitle: 'Watch 24 Capytorio unit test suites build & verify live in 3D',
      category: 'guide',
      categoryLabel: 'Sim Lab',
      status: 'live',
      description:
        'Run Capytorio’s real automated simulation unit tests directly inside an isolated 3D sandbox. Watch entities build step by step, inspect machines, tinker freely, or verify entire suites.',
      sourceSummary: '24 Capytorio 3D Simulation Suites',
      tips: [
        'Your active factory save is stashed and restored untouched when you exit Sim Lab.',
        'Click Tinker in Sandbox to unlock live unsaved editing on any test layout.',
        'Share a specific 3D test replay via #simlab,<suite>,<test> deep links.',
      ],
      stats: [
        { label: 'Suites', value: '24 Capytorio 3D' },
        { label: 'Isolation', value: '100% Unsaved Sandbox' },
      ],
      icon: { kind: 'simlab', color: '#34d399' },
      relatedEntryIds: [
        {
          id: CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID,
          label: 'Capytorio Tutorials',
          description: 'Interactive autopilot factory tutorials',
        },
        {
          id: CAPYPEDIA_ABOUT_ENTRY_ID,
          label: CAPYGAME_OVERVIEW_COPY.heading,
          description: 'Overview, quick controls, credits & feedback',
        },
      ],
      buildCost: [],
      producedByRecipes: [],
      usedInRecipes: [],
      stationRecipes: [],
      unlockedByTechs: [],
      usedAsTechCostIn: [],
      unlockedRecipesForTech: [],
      techPrerequisites: [],
      searchText: `${CAPYPEDIA_SIMLAB_ENTRY_ID} sim lab simlab unit tests live 3d simulation sandbox verify suite qa debug replay rails fluid nuclear circuit bots dogs planets autopilot`.toLowerCase(),
    },
    {
      id: CAPYPEDIA_TUTORIALS_ENTRY_ID,
      kind: 'tutorials',
      title: 'CapyGame Tutorials',
      shortName: 'CapyGame Tutorials',
      subtitle: 'Infinite Zoom, Forest Games & Pilot Setup',
      category: 'guide',
      categoryLabel: 'Guide',
      status: 'live',
      description:
        'Pick an interactive walkthrough to learn Chrono-Vessel cosmic flight, Forest Games & Capy-Snake, or customize your pilot, ship, and universe physics.',
      sourceSummary: `${CAPYGAME_OTHER_TUTORIALS.length} interactive guides for Infinite Zoom, Forest Games & Setup`,
      tips: [
        'Starting a tutorial switches smoothly to its matching game mode and displays a non-blocking step banner.',
        'Looking for factory automation or Autopilot builds? Open Capytorio Tutorials.',
      ],
      stats: [
        { label: 'Guides', value: `${CAPYGAME_OTHER_TUTORIALS.length} walkthroughs` },
        { label: 'Modes', value: 'Infinite Zoom · Forest · Setup' },
        { label: 'Controls', value: 'Non-blocking step HUD' },
      ],
      icon: { kind: 'tutorials', color: '#38bdf8' },
      relatedEntryIds: [
        {
          id: CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID,
          label: 'Capytorio Tutorials',
          description: 'Factory basics, Smart Starter Factory & Coal Power Autopilot',
        },
        {
          id: CAPYPEDIA_ABOUT_ENTRY_ID,
          label: CAPYGAME_OVERVIEW_COPY.heading,
          description: 'Overview, quick controls, credits, feedback & legal links',
        },
      ],
      buildCost: [],
      producedByRecipes: [],
      usedInRecipes: [],
      stationRecipes: [],
      unlockedByTechs: [],
      usedAsTechCostIn: [],
      unlockedRecipesForTech: [],
      techPrerequisites: [],
      searchText: `${CAPYPEDIA_TUTORIALS_ENTRY_ID} capygame tutorials interactive guides walkthrough how to play controls cosmic space forest capy-snake setup ${capygameTutorialSearchChunk}`.toLowerCase(),
    },
    {
      id: CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID,
      kind: 'tutorials',
      title: 'Capytorio Tutorials',
      shortName: 'Capytorio Tutorials',
      subtitle: 'Factory Basics & Autopilot Walkthroughs',
      category: 'guide',
      categoryLabel: 'Guide',
      status: 'live',
      description:
        'Learn Capytorio factory automation or watch your Capybara run live Autopilot builds for a Smart Starter Factory and a 3.6 MW Coal Power Plant.',
      sourceSummary: `${CAPYTORIO_TUTORIALS.length} Capytorio factory & autopilot guides`,
      tips: [
        'Launch Smart Starter Factory or Coal Power Plant Autopilot anytime and take over whenever you like.',
        'Looking for Infinite Zoom or Forest Games guides? Open CapyGame Tutorials.',
      ],
      stats: [
        { label: 'Guides', value: `${CAPYTORIO_TUTORIALS.length} Capytorio guides` },
        { label: 'Autopilot', value: 'Starter Hub & Coal Power' },
        { label: 'Controls', value: '0.1x–4x · Undo · Take Over' },
      ],
      icon: { kind: 'tutorials', color: '#f59e0b' },
      relatedEntryIds: [
        {
          id: CAPYPEDIA_TUTORIALS_ENTRY_ID,
          label: 'CapyGame Tutorials',
          description: 'Infinite Zoom flight, Forest Games & Pilot Setup guides',
        },
        {
          id: CAPYPEDIA_ABOUT_ENTRY_ID,
          label: CAPYGAME_OVERVIEW_COPY.heading,
          description: 'Overview, quick controls, credits, feedback & legal links',
        },
      ],
      buildCost: [],
      producedByRecipes: [],
      usedInRecipes: [],
      stationRecipes: [],
      unlockedByTechs: [],
      usedAsTechCostIn: [],
      unlockedRecipesForTech: [],
      techPrerequisites: [],
      searchText: `${CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID} capytorio tutorials factory automation autopilot starter coal power plant boilers steam engines drills belts inserters ${capytorioTutorialSearchChunk}`.toLowerCase(),
    }
  );

  return entries;
}

function buildProjectDocEntries(): CapytorioPediaEntry[] {
  return CAPYPEDIA_PROJECT_DOCS.map((doc) => ({
    id: doc.id,
    kind: 'doc',
    docId: doc.id,
    title: doc.title,
    shortName: doc.shortName,
    subtitle: doc.subtitle,
    category: 'docs',
    categoryLabel: 'Docs',
    status: 'live',
    description: doc.summary,
    sourceSummary: `Bundled project documentation (${doc.repoRelPath})`,
    tips: [],
    stats: [
      { label: 'File', value: doc.repoRelPath },
      { label: 'Category', value: 'Project Documentation' },
    ],
    icon: { kind: 'doc', docKind: doc.docKind, color: doc.accentColor },
    relatedEntryIds: [
      {
        id: CAPYPEDIA_ABOUT_ENTRY_ID,
        label: CAPYGAME_OVERVIEW_COPY.heading,
        description: 'Overview, quick controls, credits, feedback & legal links',
      },
      ...(doc.id !== CAPYPEDIA_DOC_README_ENTRY_ID
        ? [
            {
              id: CAPYPEDIA_DOC_README_ENTRY_ID,
              label: 'README (Project Overview)',
              description: 'Modes, saves, credits, license & quick start',
            },
          ]
        : []),
      ...(doc.id !== CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID
        ? [
            {
              id: CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID,
              label: 'Changelog (Release History)',
              description: 'Version history & release notes',
            },
          ]
        : []),
    ],
    buildCost: [],
    producedByRecipes: [],
    usedInRecipes: [],
    stationRecipes: [],
    unlockedByTechs: [],
    usedAsTechCostIn: [],
    unlockedRecipesForTech: [],
    techPrerequisites: [],
    searchText: `${doc.id} ${doc.repoRelPath} ${doc.title} ${doc.shortName} ${doc.subtitle} ${doc.summary} ${doc.keywords} docs documentation project`.toLowerCase(),
  }));
}

function buildPerformanceGuideEntry(): CapytorioPediaEntry {
  const guideSections: CapytorioPediaGuideSection[] = [
    {
      title: 'Graphics Settings (Settings -> Graphics)',
      summary: 'Controls GPU rendering quality, anti-aliasing, post-processing, and resolution scaling.',
      items: [
        {
          label: 'Quality Presets (Performance / Balanced / High / Ultra)',
          detail:
            'Sets coordinated defaults for post-processing, shadows, SSAO, bloom, anisotropy, resolution scale, and draw distance. Balanced uses 2x on-tile WebGL2 MSAA + FXAA; High and Ultra use 4x WebGL2 MSAA + FXAA.',
        },
        {
          label: 'Anti-Aliasing (MSAA+FX / FXAA / None)',
          detail:
            'MSAA+FX runs hardware WebGL2 multisampling on 3D geometry (remaining active even when SSAO depth capture is enabled via WebGL2 depth resolve) followed by post-tonemap FXAA to eliminate stair-stepping on thin zoomed-out belts, rails, and wires.',
        },
        {
          label: 'SSAO / GTAO & Bloom',
          detail:
            'SSAO adds depth-based contact occlusion in crevices and around machine bases; Bloom adds specular-safe HDR glow to beacons, lava, and lamps. Turning SSAO or Bloom off frees GPU fill-rate on mobile GPUs.',
        },
        {
          label: 'Shadow Quality & Map Size (Off / PCF / PCF Soft / VSM)',
          detail:
            'Controls directional sun shadow cascades. Lowering shadow quality or turning shadows off cuts shadow-pass draw calls in half when GPU-bound.',
        },
        {
          label: 'Resolution Scale & Effective DPR',
          detail:
            'Scales the internal WebGL2 render buffer relative to display pixel ratio (capped at 1.35x-1.5x by default on HiDPI phones). Lowering Resolution Scale is the fastest lever for GPU fragment fill-rate.',
        },
        {
          label: 'Texture Filter, Anisotropy & CAS Sharpening',
          detail:
            'Trilinear mipmapping with 8x-16x anisotropic filtering keeps oblique belts and ground textures sharp without moire shimmer. Contrast-Adaptive Sharpening (CAS) enhances subtle PBR detail while suppressing harsh 1px aliasing edges.',
        },
      ],
    },
    {
      title: 'Capytorio Zoom-Out Level of Detail (Settings -> Capytorio)',
      summary: 'Keeps full 3D factory models, belts, items, Sausage Dogs, and terrain visible as high as possible until sub-pixel on screen or FPS dips.',
      items: [
        {
          label: 'Detail Distance Presets (Auto Full / High / Balanced / Classic)',
          detail:
            'Auto (Full) computes altitude ceilings from your viewport height and camera FOV so 3D machines, belts, belt items, and Sausage Dogs stay rendered until they become sub-pixel on screen. High/Balanced pull ceilings in modestly; Classic restores legacy 260-420 m cutoffs.',
        },
        {
          label: 'Dynamic FPS Scaling (ON / OFF)',
          detail:
            'When ON, holds 100% detail while FPS is healthy and only steps down detail progressively if sustained FPS drops below your Dynamic Target FPS, automatically recovering back to Full Detail once headroom returns. Turn OFF to lock full preset detail regardless of FPS.',
        },
        {
          label: 'Dynamic Target FPS (Auto Hz / 30 / 45 / 60 / 90 / 120 / 144)',
          detail:
            'Defaults to 60 FPS. Choose Auto to measure your display refresh rate via requestAnimationFrame (snapping to 60/75/90/120/144/165/240 Hz), or pick an explicit target for high-refresh monitors or battery-saving 30/45 FPS play.',
        },
        {
          label: '6-Tier Progressive Shedding Order',
          detail:
            'Under sustained low FPS, detail steps down least-noticeable first: T1 Foliage fruits/shadows & dog intermediate paws -> T2 Ore crystals, tree trunks & 3D terrain deck -> T3 Power/circuit wires, fluid pipes & alt-mode -> T4 Belt/spilled items & curved belt rails -> T5 Detailed 3D machines to 1-draw-call proxies -> T6 Sausage dogs, rails/bots & draw-distance relief.',
        },
        {
          label: 'Advanced Per-Category Max LOD Height Sliders',
          detail:
            'Enable Advanced Mode in the Settings header to cap Factory Models (280-4000 m), Belts & Items (260-3000 m), Sausage Dogs & Rails (420-4000 m), and Terrain & Foliage (300-2500 m) individually, or tap Auto on any slider to return to screen-pixel sizing.',
        },
      ],
    },
    {
      title: 'Performance & FPS Governor (Auto Opt & Sim UPS)',
      summary: 'Accessible by tapping the live FPS pill in the top bar.',
      items: [
        {
          label: 'Auto Opt (Adaptive GPU Optimizer)',
          detail:
            'Monitors rolling frame time against your FPS target and classifies whether the bottleneck is GPU-bound or CPU-bound. Only steps down GPU features (LOD cap -> SSAO -> 0.8x Scale -> Bloom -> Shadows/AA -> Direct Pass) when the GPU is actually the bottleneck, and automatically unwinds reductions when headroom returns.',
        },
        {
          label: 'SIM UPS, Tick ms & Sleeping %',
          detail:
            'Capytorio factory simulation runs at a fixed 60 Updates Per Second (UPS) decoupled from render FPS. Idle machines sleep automatically (Sleeping %) and off-world planets simulate in background Web Workers (BG) so large multi-planet bases stay fast.',
        },
      ],
    },
    {
      title: 'How Diagnostic Reports Work & What Each Section Means',
      summary: 'Every frame-drop alert lazily captures a full CPU/GPU snapshot at the exact spike frame (zero overhead on healthy frames) and upgrades if a grouped alert hits a worse spike. Tap any alert card to inspect or copy it.',
      items: [
        {
          label: 'Alert Header (Severity, Spike ms, Primary Culprit & Bottleneck)',
          detail:
            'Shows wall frame time vs your FPS target budget (e.g. 16.7ms for 60 FPS), the single biggest CPU or GPU offender on that exact spike frame (Primary Culprit), and whether the stall was GPU-BOUND, CPU-BOUND, or a MIXED / VSYNC / GC STALL.',
        },
        {
          label: 'SPIKE FRAME INSTANT CPU/GPU BREAKDOWN',
          detail:
            'Breaks down the exact spike frame into Wall time, Main-Thread CPU work, GPU time (WebGL2 Hardware Timer when available, or CPU Submit estimate), and Non-JS/GPU-Wait (driver/VSync/GC wait outside JS). Lists every CPU subsystem and nested Capytorio sub-phase (render sync, terrain deck, belts, machines, dogs, wires) plus Spike-Frame Rebuilds Fired (e.g. deck_rebuilds, belt_rebuilds) and Active Scene Gauges.',
        },
        {
          label: 'ROLLING CPU/GPU PROFILER ANALYSIS (LAST 60 FRAMES)',
          detail:
            'Shows Avg, P95, Max ms, and % of frame budget across the last 60 frames for each engine module and nested district sub-phase, plus Recent Actions & Timed Events—helping distinguish one-off rebuild spikes from sustained per-frame load.',
        },
        {
          label: 'SCENE & CAPYTORIO CONTEXT',
          detail:
            'Captures active mode, planet/surface, oblique camera altitude (m), machine/spilled-item/Sausage-Dog counts, active Capytorio LOD preset & tier, and Sim UPS / Sleeping % at the moment of the drop.',
        },
        {
          label: 'GPU PIPELINE, DRAW CALLS & MEMORY',
          detail:
            'Logs active WebGL2 backend/GPU renderer, quality preset, MSAA sample count, effective DPR/resolution scale, shadow/post-FX flags, Draw Calls, Triangles, estimated VRAM (geometries, textures, FBOs), and JS Heap usage.',
        },
        {
          label: 'SYSTEM SUMMARY & INCIDENT LOG (GROUPED)',
          detail:
            'Records app version, build number, commit SHA, URL/channel, and viewport/device details. In the combined Debug Log, repeated alerts within 8 seconds are grouped with [xN] counts, min-max FPS range, worst spike ms, and primary culprit.',
        },
      ],
    },
  ];

  const sectionSearchText = guideSections
    .map(
      (s) =>
        `${s.title} ${s.summary ?? ''} ${s.items.map((it) => `${it.label} ${it.detail}`).join(' ')}`
    )
    .join(' ');

  return {
    id: CAPYPEDIA_PERFORMANCE_ENTRY_ID,
    kind: 'world',
    title: 'Capytorio Performance',
    shortName: 'Performance',
    subtitle: 'Graphics, Dynamic LOD & Diagnostic Reports Guide',
    category: 'guide',
    categoryLabel: 'Guide',
    status: 'live',
    description:
      'Complete reference for CapyGame graphics settings, Capytorio dynamic zoom-out Level of Detail, the Adaptive FPS Governor, and how to read per-alert CPU/GPU diagnostic reports.',
    sourceSummary: 'Graphics pipeline, Dynamic LOD & Profiler reference',
    tips: [
      'Tap any frame-drop alert card inside the Performance & FPS Governor popover to view its exact spike-frame CPU/GPU diagnostic report, or tap Copy Full Log to share it.',
      'If Primary Culprit shows GPU-bound (high Non-JS/GPU-Wait or GPU ms with high draw calls/triangles), lower Resolution Scale, Shadows, or SSAO in Settings -> Graphics.',
      'If Primary Culprit shows CPU-bound inside Capytorio Render Sync or rebuilds (deck_rebuilds / belt_rebuilds), keep Dynamic FPS Scaling ON or choose the High/Balanced LOD preset in Settings -> Capytorio.',
      'On 90/120/144 Hz monitors, set Dynamic Target FPS to Auto in Settings -> Capytorio to match your display refresh rate automatically.',
    ],
    guideSections,
    stats: [
      { label: 'Default Target', value: '60 FPS (30-144 / Auto Hz)' },
      { label: 'Dynamic LOD', value: 'Screen-Pixel + 6-Tier FPS' },
      { label: 'Anti-Aliasing', value: 'WebGL2 MSAA + FXAA' },
      { label: 'Diagnostics', value: 'Zero-Alloc Per-Alert Capture' },
    ],
    icon: { kind: 'tutorials', color: '#34d399' },
    relatedEntryIds: [
      {
        id: CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID,
        label: 'Capytorio Tutorials',
        description: 'Factory automation basics & Autopilot walkthroughs',
      },
      {
        id: CAPYPEDIA_ABOUT_ENTRY_ID,
        label: CAPYGAME_OVERVIEW_COPY.heading,
        description: 'Overview, quick controls, credits & feedback',
      },
    ],
    buildCost: [],
    producedByRecipes: [],
    usedInRecipes: [],
    stationRecipes: [],
    unlockedByTechs: [],
    usedAsTechCostIn: [],
    unlockedRecipesForTech: [],
    techPrerequisites: [],
    searchText: `${CAPYPEDIA_PERFORMANCE_ENTRY_ID} capytorio performance graphics settings fps ups lod level of detail anti-aliasing msaa fxaa ssao bloom shadows resolution scale dpr diagnostic report alert profiler cpu gpu bottleneck ${sectionSearchText}`.toLowerCase(),
  };
}

function buildBeltPlannerGuideEntry(): CapytorioPediaEntry {
  const guideSections: CapytorioPediaGuideSection[] = [
    {
      title: 'How to Open & Quick Controls',
      summary: 'Launch the Intelligent Belt Planner from the HUD, keyboard, or any belt inspector card.',
      items: [
        {
          label: 'Hotbar Belt Tool Pill & Collapsed Belt Card (Desktop & Mobile)',
          detail:
            'Whenever you select any transport belt or underground belt in your hotbar, a contextual Belt Plan pill floats right above the hotbar. Inspecting any belt also shows a compact P/M/C role summary and a 1-tap Plan button even while the card is collapsed. You can also open Belt Plan from the bottom-right Tools strip.',
        },
        {
          label: 'Inspect Any Belt or Machine -> Trace Belts',
          detail:
            'Tap any belt, underground belt, or splitter to automatically highlight its connected belt network in 3D, or inspect any Producer, Intermediary, or Consumer machine (Drill, Furnace, Assembler, Lab, Chest) and tap Belts / Trace Connected Belts to highlight both its input and output belt networks simultaneously (tap item pills to isolate a single ingredient or product, or tap Belts again to clear).',
        },
        {
          label: 'Move Mode (No Tool Active) on Mobile & Desktop',
          detail:
            'Tap the Move chip on any highlighted Belt Network card, tap an already-selected Quickbar item to unequip it, or cycle the Quickbar Inspect button (Inspect -> Pipette -> Unselected / Move -> Inspect). While no tool is active, dragging anywhere (even starting on top of belts) moves smoothly and quick-tapping walks your Capybara without inspecting a new tile or losing your highlighted belt network.',
        },
        {
          label: 'Keyboard Shortcuts',
          detail:
            'Press Alt+B to toggle the Belt Planner. Inside the planner, press Enter to Apply (Shift+Enter forces Ghost Blueprints), R to flip the L-turn elbow bias, Ctrl+Z to undo any committed route, tier upgrade, or cleanup in one step, and Escape to cancel.',
        },
      ],
    },
    {
      title: 'Belt Network Inspector & 3D Highlight Colors',
      summary: 'Inspecting any belt (or tapping Trace Belts on a machine) traces items from source to sink.',
      items: [
        {
          label: 'Producers (Green)',
          detail:
            'Mining drills, pumpjacks, offshore pumps, and source machines feeding items onto the highlighted belt network — highlighted with green pads and glowing perimeter outlines.',
        },
        {
          label: 'Intermediaries (Amber)',
          detail:
            'Furnaces, assembling machines, chemical plants, refineries, and crushers that both consume from and output back onto belts — highlighted with amber pads and glowing perimeter outlines.',
        },
        {
          label: 'Consumers (Cyan)',
          detail:
            'Labs, storage chests, silos, turrets, boilers, and downstream sinks pulling items off the belt network — highlighted with cyan pads and glowing perimeter outlines.',
        },
        {
          label: 'Connected vs All Map, Broken Jump & Dual-Lane Filter',
          detail:
            'Connected mode traces linked belts (including undergrounds and splitters); toggle All Map to light up every belt on the surface carrying the same item. Tap any red Broken badge to pan the camera straight to the first broken belt, and use item filter pills to isolate either lane of a mixed belt.',
        },
      ],
    },
    {
      title: 'Route Mode (Start -> End Intelligent Pathing)',
      summary: 'Tap Start -> End, or press-and-drag straight from Start to End for live previews on touch and mouse.',
      items: [
        {
          label: 'Touch Drag, Tap-to-Adjust End, Reset & Chain',
          detail:
            'Press and drag from Start to End for a live-routed preview before lifting your finger, or tap Start then tap End. After locking a route, tapping elsewhere adjusts the End goal smoothly (tap Reset to pick a fresh Start). Toggle Chain ON to automatically continue your next belt segment from the previous End tile after Apply.',
        },
        {
          label: 'Smart Snapping, Underground Jumps & Replace Existing',
          detail:
            'The A* router snaps to machine outputs/inputs, avoids foreign belts carrying different items, and inserts tier-matched underground belts (5, 7, 9, or 11 tile max span). With Replace ON, old tangled belts along the same item network are refunded 100%, belt items are rescued, and Ctrl+Z undoes everything in one step.',
        },
        {
          label: 'Auto-Tier, Fixed Tier & Ghost Blueprints',
          detail:
            'Leave Tier on Auto to match the starting belt or your highest stocked tier (Yellow, Red, Blue, or Turbo). Toggle Ghost Mode (or Shift+Enter) to stamp construction ghosts for Worker Bees; running short on pocket belts automatically falls back to visible 3D ghosts you can tap to materialize.',
        },
      ],
    },
    {
      title: 'Optimize Mode (Suggested Optimal Ghosts & Tier Upgrade)',
      summary: 'Straighten winding detours, verify clean lines, or upgrade an entire belt network in one click.',
      items: [
        {
          label: 'Generate Suggestions or Confirm Optimal Status',
          detail:
            'Switch to Optimize mode (or tap Suggest Ghosts on an inspected belt card) to analyze the highlighted network. Cleaner replacement paths appear as translucent ghosts with tile/turn savings; already clean networks display an inline Optimal · 0 issues badge.',
        },
        {
          label: 'One-Click Network Tier Upgrade',
          detail:
            'When an active belt network has belts, undergrounds, or splitters below your target tier (or the next tier in Auto mode), tap Upgrade N -> Red/Blue/Turbo to upgrade the entire network atomically while preserving belt items, splitter filters, 100% refunds, Ghost fallback, and single Ctrl+Z Undo.',
        },
      ],
    },
    {
      title: 'Cleanup / Fix Mode (Area, Screen & Surface Auto-Repair)',
      summary: 'Drag Box/Lasso or tap Screen / Surface to preview broken belt repairs and unused belt pruning.',
      items: [
        {
          label: 'Four Auto-Repair Checks (Amber Preview)',
          detail:
            'With Fix Broken enabled, Cleanup repairs in place without dropping belt items: (1) mid-line wrong-direction belts, (2) broken 90-degree corner turns, (3) reversed producer-to-consumer chains, and (4) unpaired underground belt hoods facing the wrong way.',
        },
        {
          label: 'Remove Unused, Prune Spurs & Keep w/ Items Safety',
          detail:
            'Remove Unused flags orphaned disconnected clusters (Red preview). Toggle Spurs ON to also prune empty dead-end stubs attached to live lines without touching the main trunk. Keep w/ Items stays ON by default so belts still holding items are never accidentally deleted.',
        },
        {
          label: 'One-Tap Screen & Surface Scans + Box / Lasso',
          detail:
            'Tap Screen to scan every belt currently in view or Surface to scan the entire planet/platform without fighting touch pan vs drag — or drag a Box / Lasso over a specific factory wing. Apply commits atomically and reverts cleanly via Ctrl+Z.',
        },
      ],
    },
  ];

  const sectionSearchText = guideSections
    .map((sec) =>
      [sec.title, sec.summary ?? '', ...sec.items.map((item) => `${item.label} ${item.detail}`)].join(' ')
    )
    .join(' ');

  return {
    id: CAPYPEDIA_BELT_PLANNER_ENTRY_ID,
    kind: 'world',
    title: 'Intelligent Belt Planner',
    shortName: 'Belt Planner',
    subtitle: 'Network Inspector, Start-to-End Routing, Optimal Ghosts & Cleanup Guide',
    category: 'guide',
    categoryLabel: 'Guide',
    status: 'live',
    description:
      'Complete guide to the Capytorio Intelligent Belt Planner: automatic item-network highlighting from producers to consumers (plus Trace Belts on any machine), touch-friendly A* start-to-end routing with Chain mode and underground bridging, optimal replacement ghosts with 1-click network tier upgrades, and Box/Lasso/Screen/Surface cleanup & auto-repair.',
    sourceSummary: 'Capytorio logistics planner & belt diagnostics reference',
    tips: [
      'Select any belt in your hotbar to surface the floating Belt Plan pill, or tap any belt to see its compact P/M/C network summary and 1-tap Plan shortcut.',
      'Inspect a Drill, Furnace, Assembler, or Lab and tap Trace Belts to highlight its connected belt network in 3D (Green Producers, Amber Intermediaries, Cyan Consumers).',
      'In Route mode, press-and-drag from Start to End for a live touch preview, toggle Chain to string multiple segments together, or press R to flip the elbow bias.',
      'In Cleanup / Fix mode, tap Screen or Surface for a 1-tap factory audit, enable Spurs to prune empty dead-end stubs, and keep "Keep w/ Items" ON for safety.',
    ],
    guideSections,
    stats: [
      { label: 'Shortcut', value: 'Alt+B (Enter / R / Esc)' },
      { label: 'Modes', value: 'Route · Optimize · Cleanup / Fix' },
      { label: 'Underground Span', value: '5 / 7 / 9 / 11 tiles by tier' },
      { label: 'Safety', value: 'Item Rescue + Single Ctrl+Z Undo' },
    ],
    icon: { kind: 'machine', machineType: 'belt', variantItemId: 'fast_transport_belt', color: '#38bdf8' },
    relatedEntryIds: [
      {
        id: 'transport_belt',
        label: 'Transport belt',
        description: 'Base belt logistics and lane flow details',
      },
      {
        id: 'underground_belt',
        label: 'Underground belt',
        description: 'Obstacle-bridging underground belt hoods',
      },
      {
        id: 'splitter',
        label: 'Splitter',
        description: 'Branching, priority & filtered belt splitting',
      },
      {
        id: CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID,
        label: 'Capytorio Tutorials',
        description: 'Factory automation basics & Autopilot walkthroughs',
      },
    ],
    buildCost: [],
    producedByRecipes: [],
    usedInRecipes: [],
    stationRecipes: [],
    unlockedByTechs: [],
    usedAsTechCostIn: [],
    unlockedRecipesForTech: [],
    techPrerequisites: [],
    searchText: `${CAPYPEDIA_BELT_PLANNER_ENTRY_ID} intelligent belt planner belt plan network inspector highlight trace belts producers intermediaries consumers broken jump route chain reset drag replace underground optimal ghosts optimize upgrade tier cleanup screen surface spurs fix broken orientation unused disconnected alt+b ${sectionSearchText}`.toLowerCase(),
  };
}

export function buildCapytorioPediaCatalog(
  options?: BuildCapytorioPediaCatalogOptions
): CapytorioPediaEntry[] {
  const entries: CapytorioPediaEntry[] = [];
  const seenIds = new Set<string>();

  const activeAllRecipes = CAPYTORIO_ALL_RECIPES.length > 0 ? CAPYTORIO_ALL_RECIPES : CAPYTORIO_RECIPES;
  const activeAllTechs = CAPYTORIO_ALL_TECHS.length > 0 ? CAPYTORIO_ALL_TECHS : CAPYTORIO_TECHS;
  const techLookup = ALL_TECH_BY_ID.size > 0 ? ALL_TECH_BY_ID : TECH_BY_ID;

  // 0. Guide & Help Entries (About is default at index 0, optional PR Preview at index 1, Tutorials next)
  for (const guideEntry of buildGuideEntries(options?.prPreview ?? null)) {
    entries.push(guideEntry);
    seenIds.add(guideEntry.id);
  }

  // 0.5. Project Documentation Entries (README, Changelog, GAME.md, CAPYTORIO.md, TESTING.md, Licenses)
  for (const docEntry of buildProjectDocEntries()) {
    entries.push(docEntry);
    seenIds.add(docEntry.id);
  }

  // 0.6. Capytorio Performance, Graphics & Diagnostic Reports Guide
  const perfGuideEntry = buildPerformanceGuideEntry();
  entries.push(perfGuideEntry);
  seenIds.add(perfGuideEntry.id);

  // 0.7. Intelligent Belt Planner Help Guide
  const beltPlannerGuideEntry = buildBeltPlannerGuideEntry();
  entries.push(beltPlannerGuideEntry);
  seenIds.add(beltPlannerGuideEntry.id);

  // Pre-index all recipes (Base + Space Age + Barrel + Recycler) by result, ingredient, station, and tech
  const recipesByResult = new Map<string, CapytorioRecipeSpec[]>();
  const recipesByIngredient = new Map<string, CapytorioRecipeSpec[]>();
  const recipesByStation = new Map<string, CapytorioRecipeSpec[]>();
  const recipesByTech = new Map<string, CapytorioRecipeSpec[]>();

  const pushUnique = (map: Map<string, CapytorioRecipeSpec[]>, key: string, rec: CapytorioRecipeSpec) => {
    const list = map.get(key) ?? [];
    if (!list.includes(rec)) {
      list.push(rec);
      map.set(key, list);
    }
  };

  for (let i = 0; i < activeAllRecipes.length; i++) {
    const r = activeAllRecipes[i];
    pushUnique(recipesByResult, r.result, r);
    if (r.solidResults) {
      for (let si = 0; si < r.solidResults.length; si++) {
        pushUnique(recipesByResult, r.solidResults[si].item, r);
      }
    }
    if (r.fluidResults) {
      for (let fi = 0; fi < r.fluidResults.length; fi++) {
        pushUnique(recipesByResult, r.fluidResults[fi].fluid, r);
      }
    }

    if (!r.synthesizedKind) {
      pushUnique(recipesByStation, r.station, r);
      if (r.craftingCategory) {
        pushUnique(recipesByStation, r.craftingCategory, r);
      }
    }

    if (r.requiredTechId && !r.synthesizedKind) {
      pushUnique(recipesByTech, r.requiredTechId, r);
    }

    for (let j = 0; j < r.ingredients.length; j++) {
      pushUnique(recipesByIngredient, r.ingredients[j].item, r);
    }
    if (r.fluidIngredients) {
      for (let fj = 0; fj < r.fluidIngredients.length; fj++) {
        pushUnique(recipesByIngredient, r.fluidIngredients[fj].fluid, r);
      }
    }
  }

  const techCostUsersByItem = new Map<string, CapytorioTechSpec[]>();
  for (let i = 0; i < activeAllTechs.length; i++) {
    const tech = activeAllTechs[i];
    for (const [itemId, amt] of Object.entries(tech.cost)) {
      if ((amt ?? 0) > 0) {
        const list = techCostUsersByItem.get(itemId) ?? [];
        list.push(tech);
        techCostUsersByItem.set(itemId, list);
      }
    }
  }

  const collectUnlockTechs = (recipes: CapytorioRecipeSpec[]): CapytorioTechSpec[] => {
    const techSet = new Set<CapytorioTechSpec>();
    for (let i = 0; i < recipes.length; i++) {
      if (recipes[i].synthesizedKind) continue;
      const tid = recipes[i].requiredTechId;
      if (tid) {
        const t = techLookup.get(tid);
        if (t) techSet.add(t);
      }
    }
    return Array.from(techSet);
  };

  // 1. All 22 Fluids (8 live Base + 14 upcoming Space Age)
  for (let i = 0; i < CAPYTORIO_FLUID_IDS.length; i++) {
    const fid = CAPYTORIO_FLUID_IDS[i];
    const fSpec = CAPYTORIO_FLUID_SPECS[fid];
    if (!fSpec || seenIds.has(fid)) continue;
    const producedByRecipes = recipesByResult.get(fid) ?? [];
    const usedInRecipes = recipesByIngredient.get(fid) ?? [];
    const unlockedByTechs = collectUnlockTechs(producedByRecipes);
    const stats: CapytorioPediaStat[] = [
      { label: 'Default Temp', value: `${fSpec.defaultTemperature} °C` },
      { label: 'Max Temp', value: `${fSpec.maxTemperature} °C` },
      { label: 'Heat Capacity', value: fSpec.heatCapacity ?? '0.2kJ' },
      { label: 'Barrelable', value: fSpec.autoBarrel !== false ? 'Yes (50/barrel)' : 'Pipe only' },
    ];
    const desc =
      fSpec.description ??
      `${fSpec.name} is a pressurized industrial fluid transported through pipes, pumps, and storage tanks.`;
    entries.push({
      id: fid,
      kind: 'fluid',
      title: fSpec.name,
      shortName: fSpec.shortName,
      subtitle: `Fluid · ${fSpec.defaultTemperature} °C${fSpec.autoBarrel !== false ? ' · Barrelable' : ''}`,
      category: 'fluids',
      categoryLabel: 'Fluids',
      status: fSpec.status ?? 'live',
      description: desc,
      sourceSummary:
        producedByRecipes.length > 0
          ? `Produced by ${producedByRecipes.filter((r) => !r.synthesizedKind).length || producedByRecipes.length} recipe(s)`
          : 'Extracted via Offshore pump or Pumpjack',
      tips: [
        'Connect pipes, underground pipes, pumps, and storage tanks with zero fluid-mixing deadlocks.',
        fSpec.autoBarrel !== false
          ? 'Can be filled into and emptied from steel Barrels (50 fluid per barrel) for belt, train, or rocket transport.'
          : 'Piped fluid only — cannot be barreled.',
      ],
      stats,
      icon: { kind: 'fluid', fluidId: fid, color: fSpec.cssColor },
      itemId: fid,
      buildCost: [],
      producedByRecipes,
      usedInRecipes,
      stationRecipes: [],
      unlockedByTechs,
      usedAsTechCostIn: [],
      unlockedRecipesForTech: [],
      techPrerequisites: [],
      searchText: `${fid} ${fSpec.name} ${fSpec.shortName} fluid liquid gas ${fSpec.status ?? 'live'} ${desc}`.toLowerCase(),
    });
    seenIds.add(fid);
  }

  // 2. Unified items & entities (hotbar starter buildings prioritized first)
  const orderedCatalogItems = [
    ...CAPYTORIO_HOTBAR_ORDER.map((id) => CAPYTORIO_ITEM_CATALOG[id]).filter(
      (meta): meta is NonNullable<typeof meta> => Boolean(meta)
    ),
    ...Object.values(CAPYTORIO_ITEM_CATALOG),
  ];

  for (const meta of orderedCatalogItems) {
    if (seenIds.has(meta.id)) continue;
    // Keep synthesized barrel items linked via fluid recipes rather than bloating the main index
    if (meta.synthesizedBarrelFluid) continue;
    const placeable = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[meta.id];
    const entitySpec = CAPYTORIO_ENTITY_CATALOG[meta.id];
    const baseSpec = placeable ? CAPYTORIO_MACHINE_SPECS[placeable.baseType] : null;
    const hotbarIndex = CAPYTORIO_HOTBAR_ORDER.indexOf(meta.id);
    const isStarterHotbar = hotbarIndex >= 0;
    const starterHotkey = isStarterHotbar ? (hotbarIndex === 9 ? '0' : String(hotbarIndex + 1)) : null;
    const shape = meta.shape ?? resolveCapytorioItemShape(meta.id, meta.category);
    const cat = mapItemCategoryToPedia(meta.id, meta.category);
    const status: CapytorioCatalogStatus = entitySpec?.status ?? meta.status ?? (placeable ? 'live' : 'live');

    const producedByRecipes = recipesByResult.get(meta.id) ?? [];
    const primaryProdRecipes = producedByRecipes.filter((r) => !r.synthesizedKind);
    const usedInRecipes = recipesByIngredient.get(meta.id) ?? [];
    const unlockedByTechs = collectUnlockTechs(producedByRecipes);
    const usedAsTechCostIn = techCostUsersByItem.get(meta.id) ?? [];

    const stats: CapytorioPediaStat[] = isStarterHotbar && starterHotkey
      ? [{ label: 'Hotkey', value: `[${starterHotkey}]` }]
      : [{ label: 'Category', value: getCategoryLabel(cat) }];
    let description = '';
    let sourceSummary = 'Crafted in Assembling machine / Pocket';
    const tips: string[] = [];

    const fp = entitySpec?.footprint ?? (placeable ? getCapytorioBaseFootprint(placeable.baseType, meta.id) : null);

    if ((placeable && baseSpec && fp) || (entitySpec && fp)) {
      description =
        VARIANT_DESCRIPTIONS[meta.id] ??
        entitySpec?.description ??
        (isStarterHotbar && baseSpec
          ? baseSpec.description
          : baseSpec && placeable
            ? `${meta.name} is a ${placeable.tierMult.toFixed(2)}× tier ${baseSpec.name}. ${baseSpec.description}`
            : `${meta.name} (${fp.width}×${fp.height}).`);
      sourceSummary =
        meta.id === 'electric_furnace'
          ? 'Crafted in Assembling machine / Pocket (unlocked by Advanced material processing 2); ×4 in pocket & ×16 in UFO Landing Pad'
          : primaryProdRecipes.length > 0
            ? `Crafted via ${primaryProdRecipes[0].station === 'furnace' ? 'Furnace' : 'Assembling machine'}`
            : status === 'upcoming'
              ? 'Upcoming Capytorio building'
              : 'Equip from Inventory to place';
      stats.push({ label: 'Footprint', value: `${fp.width}×${fp.height}` });
      if (entitySpec?.craftingSpeed !== undefined) {
        stats.push({ label: 'Craft Speed', value: `${entitySpec.craftingSpeed}×` });
      } else if (entitySpec?.miningSpeed !== undefined) {
        stats.push({ label: 'Mining Speed', value: `${entitySpec.miningSpeed}/s` });
      } else if (entitySpec?.beltSpeed !== undefined) {
        stats.push({ label: 'Throughput', value: `${entitySpec.beltSpeed} items/s` });
      } else if (placeable && placeable.tierMult !== 1.0) {
        stats.push({ label: 'Speed Tier', value: `${placeable.tierMult.toFixed(2)}×` });
      }
      if (entitySpec?.powerSupply) {
        stats.push({ label: 'Power Output', value: `+${entitySpec.powerSupply}` });
      } else if (entitySpec?.energyUsage) {
        stats.push({ label: 'Power Draw', value: `-${entitySpec.energyUsage}` });
      } else if (placeable && baseSpec) {
        const variantPowerDemand = getCapytorioMachineBasePowerDemandMw({
          type: placeable.baseType,
          variantItemId: meta.id,
        });
        stats.push({
          label: 'Power',
          value:
            baseSpec.powerSupplyMw > 0
              ? `+${(baseSpec.powerSupplyMw * placeable.tierMult).toFixed(2)} MW`
              : variantPowerDemand > 0
                ? `-${variantPowerDemand.toFixed(2)} MW`
                : '0 MW (Passive)',
        });
      }
      if (entitySpec?.moduleSlots !== undefined && entitySpec.moduleSlots > 0) {
        stats.push({ label: 'Module Slots', value: `${entitySpec.moduleSlots}` });
      }
      if (entitySpec?.baseProductivity) {
        stats.push({ label: 'Built-in Prod', value: `+${Math.round(entitySpec.baseProductivity * 100)}%` });
      }
      if (entitySpec?.heatingEnergyKw && entitySpec.heatingEnergyKw > 0) {
        stats.push({ label: 'Penguin World Heat', value: `${entitySpec.heatingEnergy}` });
      }
      if (entitySpec?.inventorySize) {
        stats.push({ label: 'Slots', value: `${entitySpec.inventorySize} slots` });
      } else if (entitySpec?.fluidCapacity) {
        stats.push({ label: 'Fluid Capacity', value: `${entitySpec.fluidCapacity.toLocaleString()}` });
      } else if (placeable && (placeable.baseType === 'belt' || placeable.baseType === 'splitter' || placeable.baseType === 'tunnel')) {
        stats.push({ label: 'Belt Lanes', value: '2 lanes (8 items/tile)' });
      }
      if (entitySpec?.fuelInventorySize && entitySpec.fuelInventorySize > 0) {
        const burntText =
          entitySpec.burntInventorySize && entitySpec.burntInventorySize > 0
            ? ` + ${entitySpec.burntInventorySize} burnt`
            : '';
        stats.push({
          label: 'Fuel Slots',
          value: `${entitySpec.fuelInventorySize}${burntText} (auto-insert 5)`,
        });
      }

      if (meta.id === 'beeport') {
        tips.push('Provides a 50×50 logistic coverage area and 110×110 construction zone for Logistic and Construction robots.');
      } else if (meta.id === 'beacon') {
        tips.push(
          `Socket Speed or Efficiency modules into a Beacon to broadcast +${Math.round(CAPYTORIO_BEACON_SPEC.baseSpeedBonus * 100)}% base speed and ${Math.round(CAPYTORIO_BEACON_SPEC.transmissionEfficiency * 100)}% module power across its ${CAPYTORIO_BEACON_SPEC.supplyAreaTiles}×${CAPYTORIO_BEACON_SPEC.supplyAreaTiles} square supply area.`
        );
      } else if (placeable) {
        tips.push(...(MACHINE_TIPS[placeable.baseType] ?? []));
      } else {
        tips.push('Scheduled for upcoming Capytorio Factorio 2.1.26 + Space Age rollout phase.');
      }
      if (placeable) {
        tips.push(
          isStarterHotbar
            ? 'Press [Q] while hovering a built machine to pipette it into hand, or [X] to demolish & refund 100%.'
            : 'Equip from Inventory to place, press [Q] to pipette a built machine, or [X] to demolish & refund 100%.'
        );
      }
    } else if (meta.category === 'ore' || meta.id === 'orange' || meta.id === 'wood') {
      description =
        RESOURCE_DESCRIPTIONS[meta.id] ??
        'Raw planetary or orbital resource harvested across CapySol worlds. Feed into furnaces, crushers, biochambers, or assembling machines.';
      if (meta.id === 'wood') {
        sourceSummary = 'Harvested from grove trees [E]';
        stats.push({ label: 'Tree Harvest', value: '+3 / tree [E]' });
      } else if (meta.id === 'orange') {
        sourceSummary = 'Bonus yield harvested from grove trees [E]';
        stats.push({ label: 'Tree Harvest', value: '+1 bonus / tree [E]' });
      } else {
        sourceSummary =
          status === 'upcoming'
            ? 'Planetary / Orbital Space Age resource'
            : 'Mined from resource seams [E] or Electric mining drill';
        if (status === 'live') {
          stats.push({ label: 'Hand Mine', value: '+2 / tap [E]' });
        }
      }
      const fuelInfo = buildFuelSummary(meta.id);
      if (fuelInfo) stats.push({ label: 'Fuel', value: fuelInfo });
      if (meta.id === 'wood' || meta.id === 'orange') {
        tips.push('Stand near or point at a grove tree and press [E] to chop +3 Wood and +1 bonus Fresh orange.');
        tips.push('Burns cleanly inside Boilers, Stone/Steel furnaces, and Burner drills.');
      } else {
        tips.push('Stand near or point at a deposit and press [E] to hand-mine directly into your pocket.');
        tips.push('Place an Electric mining drill (or Big mining drill on Lava World) directly over the ore seam to automate extraction.');
      }
    } else {
      const fuelInfo = buildFuelSummary(meta.id);
      if (meta.category === 'science') {
        description = `${meta.name} fuels technology research inside Labs and Biolabs to unlock advanced factory tiers, planets, DNA, and Coins.`;
        sourceSummary = 'Automated in production machines -> Inserted into Labs';
        stats.push({
          label: 'Researches',
          value: `${usedAsTechCostIn.length} Tech${usedAsTechCostIn.length === 1 ? '' : 's'}`,
        });
        tips.push('Route science packs by belt + inserter into a powered Lab.');
        tips.push('You can also click Feed Sci in the Tech or Character modal to upload pocket packs.');
      } else if (meta.id === 'rocket_part') {
        description =
          'Orbital launch assembly crafted inside the 9×9 Rocket silo (50 parts per Space Age launch, 1,000 kg payload capacity).';
        sourceSummary = 'Crafted after unlocking Rocket silo technology';
        tips.push('Load Processing units, Low density structures, and Rocket fuel into your Rocket silo.');
      } else {
        description =
          VARIANT_DESCRIPTIONS[meta.id] ??
          `${meta.name} is an industrial component defined in Capytorio's canonical Factorio 2.1.26 .lua catalog.`;
        sourceSummary =
          primaryProdRecipes.length > 0
            ? primaryProdRecipes[0].station === 'furnace'
              ? 'Smelted in Furnace'
              : 'Crafted in Assembling machine / Chemical / Space Age plant'
            : 'Catalog Component';
        if (fuelInfo) stats.push({ label: 'Fuel', value: fuelInfo });
        tips.push('Click any recipe below to inspect solid & fluid ingredients, outputs, probabilities, or tech unlocks.');
      }
    }

    const stackSz = getCapytorioItemStackSize(meta.id);
    stats.push({ label: 'Stack Size', value: `${stackSz}` });
    if (meta.weightGrams) {
      stats.push({ label: 'Rocket Weight', value: `${+(meta.weightGrams / 1000).toFixed(2)} kg` });
    }
    if (meta.spoilTicks) {
      stats.push({
        label: 'Spoils In',
        value: `${formatSpoilDuration(meta.spoilTicks)}${meta.spoilResult ? ` → ${getCapytorioItemMeta(meta.spoilResult).shortName}` : ''}`,
      });
    }
    const leadRecipe = primaryProdRecipes[0] ?? producedByRecipes[0];
    if (leadRecipe) {
      stats.push({
        label: 'Craft Time',
        value: `${leadRecipe.craftTimeSec}s (×${leadRecipe.resultCount})`,
      });
    }

    const firstCost = [
      ...(leadRecipe?.ingredients.map((i) => ({ item: i.item, count: i.count })) ?? []),
      ...(leadRecipe?.fluidIngredients?.map((f) => ({
        item: f.fluid,
        count: f.amount,
      })) ?? []),
    ];

    const stationRecList = (() => {
      if (entitySpec?.craftingCategories && entitySpec.craftingCategories.length > 0) {
        const collected: CapytorioRecipeSpec[] = [];
        for (const catKey of entitySpec.craftingCategories) {
          for (const rec of recipesByStation.get(catKey) ?? []) {
            if (!collected.includes(rec)) collected.push(rec);
          }
        }
        return collected.slice(0, 24);
      }
      if (placeable && (placeable.baseType === 'furnace' || placeable.baseType === 'assembler')) {
        return (recipesByStation.get(placeable.baseType) ?? []).slice(0, 24);
      }
      return [];
    })();

    entries.push({
      id: meta.id,
      kind: placeable || entitySpec ? 'machine' : 'item',
      title: meta.name,
      shortName: meta.shortName,
      subtitle: fp
        ? `${getCategoryLabel(cat)} · ${fp.width}×${fp.height}`
        : `${getCategoryLabel(cat)}`,
      category: cat,
      categoryLabel: getCategoryLabel(cat),
      status,
      description,
      sourceSummary,
      tips,
      stats,
      icon: placeable
        ? {
            kind: 'machine',
            machineType: placeable.baseType,
            variantItemId: meta.id,
            color: hexToCss(placeable.tintHex ?? baseSpec?.colorHex ?? meta.colorHex),
          }
        : {
            kind: 'item',
            itemId: meta.id,
            shape,
            color: meta.cssColor,
          },
      placeableToolId: placeable ? meta.id : undefined,
      machineBaseType: placeable?.baseType,
      itemId: meta.id,
      buildCost: firstCost,
      producedByRecipes,
      usedInRecipes,
      stationRecipes: stationRecList,
      unlockedByTechs,
      usedAsTechCostIn,
      unlockedRecipesForTech: [],
      techPrerequisites: [],
      searchText: `${meta.id} ${placeable?.baseType ?? ''} ${entitySpec?.entityType ?? ''} ${meta.name} ${meta.shortName} ${cat} ${status} ${description}`.toLowerCase(),
    });
    seenIds.add(meta.id);
  }

  // 3. Technologies (Base + Space Age)
  for (const tech of activeAllTechs) {
    const pediaId = `tech:${tech.id}`;
    if (seenIds.has(pediaId)) continue;
    const unlockedRecipesForTech = recipesByTech.get(tech.id) ?? [];
    const techPrerequisites = tech.prerequisites
      .map((pid) => techLookup.get(pid))
      .filter((t): t is CapytorioTechSpec => Boolean(t));
    const costEntries = Object.entries(tech.cost)
      .filter(([, cnt]) => (cnt ?? 0) > 0)
      .map(([item, count]) => ({ item, count: count ?? 1 }));

    const stats: CapytorioPediaStat[] = [
      { label: 'Research Effect', value: tech.effectSummary },
      { label: 'Completion Reward', value: `+${tech.rewardDna} DNA · +${tech.rewardCoins} Coins` },
      { label: 'Repeatable', value: tech.repeatable ? 'Yes (Infinite)' : 'One-time unlock' },
    ];
    if (tech.researchTrigger) {
      stats.push({ label: 'Unlock Trigger', value: formatResearchTriggerText(tech.researchTrigger) });
    }
    if (tech.countFormula) {
      stats.push({ label: 'Cost Formula', value: tech.countFormula });
    }

    const relatedEntryIds: CapytorioPediaRelatedEntry[] = [];
    for (const loc of tech.unlocksSpaceLocations ?? []) {
      relatedEntryIds.push({ id: `planet:${loc}`, label: loc.replace(/_/g, ' '), description: 'Unlocked planetary destination' });
    }
    for (const q of tech.unlocksQualities ?? []) {
      relatedEntryIds.push({ id: `quality:${q}`, label: `${q} quality`, description: 'Unlocked Quality tier' });
    }

    entries.push({
      id: pediaId,
      kind: 'tech',
      title: tech.name,
      shortName: tech.name,
      subtitle: tech.subtitle || 'Technology Research',
      category: 'tech',
      categoryLabel: 'Technology',
      status: tech.status ?? 'live',
      description: tech.researchTrigger
        ? `${tech.effectSummary}. Trigger Technology: unlock automatically by completing "${formatResearchTriggerText(tech.researchTrigger)}".`
        : `${tech.effectSummary}. Research this node in a powered Lab by feeding the required science packs.`,
      sourceSummary:
        techPrerequisites.length > 0
          ? `Requires: ${techPrerequisites.map((p) => p.name).join(', ')}`
          : 'Starter Research (No prerequisites)',
      tips: [
        tech.researchTrigger
          ? `Complete the in-world trigger (${formatResearchTriggerText(tech.researchTrigger)}) to unlock automatically without spending science packs.`
          : 'Select this technology in the Tech window to make it active.',
        'Automate science packs into Labs or click Feed Sci to research faster.',
      ],
      stats,
      icon: { kind: 'tech', color: tech.status === 'upcoming' ? '#c084fc' : '#a855f7' },
      ...(relatedEntryIds.length > 0 ? { relatedEntryIds } : {}),
      techId: tech.id,
      researchTrigger: tech.researchTrigger,
      buildCost: costEntries,
      producedByRecipes: [],
      usedInRecipes: [],
      stationRecipes: [],
      unlockedByTechs: [],
      usedAsTechCostIn: [],
      unlockedRecipesForTech,
      techPrerequisites,
      searchText: `${tech.id} ${tech.name} ${tech.subtitle} ${tech.effectSummary} ${tech.status ?? 'live'} technology ${tech.researchTrigger ? formatResearchTriggerText(tech.researchTrigger) : ''}`.toLowerCase(),
    });
    seenIds.add(pediaId);
  }

  // 4. Planets & Space Locations (CapySol 3D Orbits + Remote View)
  for (const planet of CAPYTORIO_PLANET_CATALOG) {
    const pediaId = `planet:${planet.id}`;
    if (seenIds.has(pediaId)) continue;
    const reqTech = planet.requiredTechId ? techLookup.get(planet.requiredTechId) : undefined;
    const relatedEntryIds: CapytorioPediaRelatedEntry[] = planet.resources.map((resId) => ({
      id: resId,
      label: getCapytorioItemMeta(resId).name,
      description: 'Native resource',
    }));
    if (planet.enemyFactionId) {
      relatedEntryIds.push({
        id: `faction:${planet.enemyFactionId}`,
        label: planet.enemyFactionId.replace(/_/g, ' '),
        description: 'Native Sausage Dog faction',
      });
    }
    entries.push({
      id: pediaId,
      kind: 'planet',
      title: planet.name,
      shortName: planet.name,
      subtitle: planet.subtitle,
      category: 'planets',
      categoryLabel: 'Planets',
      status: planet.status,
      description: planet.description,
      sourceSummary: reqTech ? `Unlocked by ${reqTech.name}` : 'Starting CapySol Home World',
      tips: [
        'Fly directly in 3D space through CapySol via your UFO, or switch instantly with Remote View [M] once unlocked.',
        planet.enemyFactionId
          ? 'Home to a playful, non-lethal Sausage Dog faction (toggleable via Peaceful Sausage Dogs in Settings).'
          : 'Zero Sausage Dog factions inhabit this location.',
      ],
      stats: [
        { label: 'Gravity', value: `${planet.gravity} m/s²` },
        { label: 'Pressure', value: `${planet.pressure} hPa` },
        { label: 'Solar Power', value: `${planet.solarPowerPct}%` },
        { label: 'Magnetic Field', value: `${planet.magneticField}%` },
        { label: 'Day/Night', value: planet.dayNightCycleSec > 0 ? `${Math.round(planet.dayNightCycleSec / 60 * 10) / 10} min` : 'Perpetual Sun' },
        { label: 'Orbit Distance', value: `${planet.distance} AU-eq` },
      ],
      icon: { kind: 'planet', color: planet.cssColor },
      relatedEntryIds,
      buildCost: [],
      producedByRecipes: [],
      usedInRecipes: [],
      stationRecipes: [],
      unlockedByTechs: reqTech ? [reqTech] : [],
      usedAsTechCostIn: [],
      unlockedRecipesForTech: [],
      techPrerequisites: [],
      searchText: `${pediaId} ${planet.id} ${planet.name} ${planet.subtitle} ${planet.status} planet space location capysol ${planet.resources.join(' ')} ${planet.description}`.toLowerCase(),
    });
    seenIds.add(pediaId);
  }

  // 5. Quality Tiers (5 Factorio 2.1.26 Quality levels)
  for (const q of CAPYTORIO_QUALITY_CATALOG) {
    const pediaId = `quality:${q.id}`;
    if (seenIds.has(pediaId)) continue;
    const reqTech = q.requiredTechId ? techLookup.get(q.requiredTechId) : undefined;
    const relatedEntryIds: CapytorioPediaRelatedEntry[] = [];
    if (q.nextId) {
      relatedEntryIds.push({
        id: `quality:${q.nextId}`,
        label: `Next Tier: ${q.nextId}`,
        description: 'Higher Quality upgrade',
      });
    }
    entries.push({
      id: pediaId,
      kind: 'quality',
      title: `${q.name} quality`,
      shortName: q.name,
      subtitle: `Quality Level ${q.level} · ${q.statMultiplier.toFixed(1)}× Stats`,
      category: 'quality',
      categoryLabel: 'Quality',
      status: q.status,
      description: q.description,
      sourceSummary: reqTech ? `Unlocked by ${reqTech.name}` : 'Base factory tier',
      tips: [
        'Insert Quality modules into crafting machines, Electric mining drills, or Recyclers to roll higher-quality outputs.',
        'Higher Quality boosts crafting speed, machine HP, power output, range, and spoilage duration by +30% per level.',
      ],
      stats: [
        { label: 'Quality Level', value: `${q.level}` },
        { label: 'Stat Multiplier', value: `${q.statMultiplier.toFixed(1)}× (+${Math.round((q.statMultiplier - 1) * 100)}%)` },
        { label: 'Drill Drain', value: `${Math.round(q.miningDrillResourceDrainMultiplier * 100)}%` },
        { label: 'Beacon Power', value: `${Math.round(q.beaconPowerUsageMultiplier * 100)}%` },
        { label: 'Science Drain', value: `${Math.round(q.sciencePackDrainMultiplier * 100)}%` },
      ],
      icon: { kind: 'quality', color: q.cssColor, level: q.level },
      ...(relatedEntryIds.length > 0 ? { relatedEntryIds } : {}),
      buildCost: [],
      producedByRecipes: [],
      usedInRecipes: [],
      stationRecipes: [],
      unlockedByTechs: reqTech ? [reqTech] : [],
      usedAsTechCostIn: [],
      unlockedRecipesForTech: [],
      techPrerequisites: [],
      searchText: `${pediaId} ${q.id} ${q.name} quality tier level ${q.level} ${q.status} ${q.description}`.toLowerCase(),
    });
    seenIds.add(pediaId);
  }

  // 6. Non-Lethal Sausage Dog Enemy Factions & Kennels
  for (const dog of CAPYTORIO_SAUSAGE_DOG_CATALOG) {
    const pediaId = `faction:${dog.id}`;
    if (seenIds.has(pediaId)) continue;
    const stats: CapytorioPediaStat[] = [
      { label: 'Native World', value: dog.planetId.charAt(0).toUpperCase() + dog.planetId.slice(1) },
      { label: 'Segment HP', value: `${dog.segmentHp}` },
      { label: 'Kennel Cooldown', value: `${dog.kennelCooldownSec}s` },
    ];
    if (dog.kind === 'dog' && dog.naturalSegments !== undefined && dog.maxSegments !== undefined) {
      stats.push({ label: 'Spine Segments', value: `${dog.naturalSegments} → ${dog.maxSegments} max` });
      if (dog.moveSpeed) stats.push({ label: 'Move Speed', value: `${dog.moveSpeed} m/s` });
      stats.push({ label: 'Underground Belts', value: dog.sucksThroughUndergroundBelts ? 'Sucked through tunnel!' : 'Walks around' });
      stats.push({ label: '2×1 Splitters', value: dog.squeezesThroughSplitters ? 'Squeezes through chute!' : 'Walks around' });
    } else if (dog.footprint) {
      stats.push({ label: 'Footprint', value: `${dog.footprint.width}×${dog.footprint.height}` });
    }
    const resList = Object.entries(dog.resistances)
      .filter(([, v]) => v > 0)
      .map(([k, v]) => `${k} ${v}%`);
    if (resList.length > 0) {
      stats.push({ label: 'Resistances', value: resList.join(' · ') });
    }

    entries.push({
      id: pediaId,
      kind: 'faction',
      title: dog.name,
      shortName: dog.name,
      subtitle:
        dog.kind === 'kennel'
          ? `Non-Lethal Faction Structure · ${dog.planetId}`
          : `Non-Lethal Sausage Dog · Up to ${dog.maxSegments ?? 24} segments`,
      category: 'factions',
      categoryLabel: 'Sausage Dogs',
      status: dog.status,
      description: dog.description,
      sourceSummary: `Native to ${dog.planetId.charAt(0).toUpperCase() + dog.planetId.slice(1)} (Peaceful toggle in Settings)`,
      tips: [
        '100% non-lethal and kid-friendly: nipping your Capybara only causes a playful hop and drops held hand items (zero health loss).',
        'Turrets pop every stolen item safely onto dry ground (100% recovery) and shrink the dog segment-by-segment until it scurries back to its Kennel.',
        'Watch Sausage Dogs jam regular belts—or get playfully sucked segment-by-segment through Underground belt hoods and 2×1 Splitter chutes!',
      ],
      stats,
      icon: { kind: 'faction', color: dog.cssColor },
      relatedEntryIds: [
        { id: `planet:${dog.planetId}`, label: dog.planetId, description: 'Home planet' },
        { id: 'gun_turret', label: 'Gun turret', description: 'Perimeter defense' },
        { id: 'laser_turret', label: 'Laser turret', description: 'Ammo-free electric defense' },
      ],
      buildCost: [],
      producedByRecipes: [],
      usedInRecipes: [],
      stationRecipes: [],
      unlockedByTechs: [],
      usedAsTechCostIn: [],
      unlockedRecipesForTech: [],
      techPrerequisites: [],
      searchText: `${pediaId} ${dog.id} ${dog.name} sausage dog hound kennel enemy faction ${dog.planetId} ${dog.status} ${dog.description}`.toLowerCase(),
    });
    seenIds.add(pediaId);
  }

  // 7. World Flora, Landmark & Terrain
  for (const w of buildWorldEntries(activeAllRecipes)) {
    entries.push(w);
    seenIds.add(w.id);
  }

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const ext = resolveCapytorioExternalLinks(entry);
    if (ext) {
      entry.externalLinks = ext;
    }
    const aliasChunks: string[] = [];
    const primaryAlias = getExternalSearchAliasText(entry.id);
    if (primaryAlias) aliasChunks.push(primaryAlias);
    for (let r = 0; r < entry.producedByRecipes.length; r++) {
      const recAlias = getExternalSearchAliasText(entry.producedByRecipes[r].id);
      if (recAlias) aliasChunks.push(recAlias);
    }
    for (let r = 0; r < entry.unlockedRecipesForTech.length; r++) {
      const recAlias = getExternalSearchAliasText(entry.unlockedRecipesForTech[r].id);
      if (recAlias) aliasChunks.push(recAlias);
    }
    if (aliasChunks.length > 0) {
      entry.searchText = `${entry.searchText} ${aliasChunks.join(' ')}`;
    }
  }

  return sortCapytorioPediaCatalog(entries, techLookup);
}

const CAPYPEDIA_CATEGORY_ORDER: Readonly<Record<CapytorioPediaCategory, number>> = {
  guide: 0,
  docs: 1,
  buildings: 2,
  logistics: 3,
  resources: 4,
  fluids: 5,
  intermediates: 6,
  science: 7,
  tech: 8,
  planets: 9,
  quality: 10,
  factions: 11,
  world: 12,
};

function buildOrderIndexMap(ids: readonly string[]): ReadonlyMap<string, number> {
  const map = new Map<string, number>();
  for (let i = 0; i < ids.length; i++) {
    map.set(ids[i], i);
  }
  return map;
}

const CAPYPEDIA_ENTRY_PRIORITY: ReadonlyMap<string, number> = buildOrderIndexMap([
  // Guide (pinned at top: About, optional PR Preview when on a PR build, Tutorials, Performance, Sim Lab)
  CAPYPEDIA_ABOUT_ENTRY_ID,
  CAPYPEDIA_PR_PREVIEW_ENTRY_ID,
  CAPYPEDIA_TUTORIALS_ENTRY_ID,
  CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID,
  CAPYPEDIA_PERFORMANCE_ENTRY_ID,
  CAPYPEDIA_BELT_PLANNER_ENTRY_ID,
  CAPYPEDIA_SIMLAB_ENTRY_ID,
  // Project Documentation (pinned right after Guide)
  ...CAPYPEDIA_PROJECT_DOCS.map((doc) => doc.id),
  // Buildings (Extraction -> Smelting -> Crafting -> Power & Nuclear -> Science/Utility -> Defense/Vehicles)
  'burner_mining_drill',
  'electric_mining_drill',
  'big_mining_drill',
  'pumpjack',
  'offshore_pump',
  'stone_furnace',
  'steel_furnace',
  'electric_furnace',
  'foundry',
  'assembling_machine_1',
  'assembling_machine_2',
  'assembling_machine_3',
  'oil_refinery',
  'chemical_plant',
  'centrifuge',
  'recycler',
  'electromagnetic_plant',
  'biochamber',
  'cryogenic_plant',
  'crusher',
  'agricultural_tower',
  'boiler',
  'steam_engine',
  'solar_panel',
  'accumulator',
  'nuclear_reactor',
  'heat_exchanger',
  'steam_turbine',
  'heating_tower',
  'lightning_rod',
  'lightning_collector',
  'fusion_reactor',
  'fusion_generator',
  'lab',
  'biolab',
  'beacon',
  'radar',
  'rocket_silo',
  'cargo_landing_pad',
  'stone_wall',
  'gate',
  'gun_turret',
  'laser_turret',
  'flamethrower_turret',
  'tesla_turret',
  'rocket_turret',
  'railgun_turret',
  'artillery_turret',
  'car',
  'tank',
  'capytron',
  // Logistics (Belts -> Inserters -> Chests -> Power Poles & Heat -> Pipes -> Circuits -> Bots -> Rails -> Tiles)
  'transport_belt',
  'fast_transport_belt',
  'express_transport_belt',
  'turbo_transport_belt',
  'underground_belt',
  'fast_underground_belt',
  'express_underground_belt',
  'turbo_underground_belt',
  'splitter',
  'fast_splitter',
  'express_splitter',
  'turbo_splitter',
  'burner_inserter',
  'inserter',
  'long_handed_inserter',
  'fast_inserter',
  'bulk_inserter',
  'stack_inserter',
  'wooden_chest',
  'iron_chest',
  'steel_chest',
  'passive_provider_chest',
  'storage_chest',
  'requester_chest',
  'buffer_chest',
  'active_provider_chest',
  'small_electric_pole',
  'medium_electric_pole',
  'big_electric_pole',
  'substation',
  'heat_pipe',
  'pipe',
  'pipe_to_ground',
  'pump',
  'storage_tank',
  'red_wire',
  'green_wire',
  'constant_combinator',
  'arithmetic_combinator',
  'decider_combinator',
  'selector_combinator',
  'power_switch',
  'programmable_speaker',
  'display_panel',
  'small_lamp',
  'beeport',
  'construction_robot',
  'logistic_robot',
  'repair_pack',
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
  'landfill',
  'concrete',
  'hazard_concrete',
  'refined_concrete',
  'refined_hazard_concrete',
  'space_platform_foundation',
  'ice_platform',
  'foundation',
  // Ores & Flora
  'iron_ore',
  'copper_ore',
  'coal',
  'stone',
  'wood',
  'orange',
  'uranium_ore',
  'raw_fish',
  'calcite',
  'tungsten_ore',
  'scrap',
  'holmium_ore',
  'yuzu_melon',
  'lotus_nut',
  'ice',
  'metallic_asteroid_chunk',
  'carbonic_asteroid_chunk',
  'oxide_asteroid_chunk',
  'promethium_asteroid_chunk',
  // Fluids
  'water',
  'steam',
  'crude_oil',
  'heavy_oil',
  'light_oil',
  'petroleum_gas',
  'lubricant',
  'sulfuric_acid',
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
  // Intermediates / Parts (Plates -> Basic -> Circuits -> Oil/Chem -> Engines -> Nuclear -> Modules)
  'iron_plate',
  'copper_plate',
  'steel_plate',
  'stone_brick',
  'iron_gear_wheel',
  'iron_stick',
  'copper_cable',
  'electronic_circuit',
  'advanced_circuit',
  'processing_unit',
  'plastic_bar',
  'sulfur',
  'solid_fuel',
  'battery',
  'explosives',
  'engine_unit',
  'electric_engine_unit',
  'flying_robot_frame',
  'low_density_structure',
  'rocket_control_unit',
  'uranium_238',
  'uranium_235',
  'uranium_fuel_cell',
  'depleted_uranium_fuel_cell',
  'nuclear_fuel',
  'yuzu_sap',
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
  // Science & Rocket
  'automation_science_pack',
  'logistic_science_pack',
  'military_science_pack',
  'chemical_science_pack',
  'production_science_pack',
  'utility_science_pack',
  'space_science_pack',
  'metallurgic_science_pack',
  'electromagnetic_science_pack',
  'agricultural_science_pack',
  'cryogenic_science_pack',
  'promethium_science_pack',
  'rocket_fuel',
  'rocket_part',
  'satellite',
  'space_platform_starter_pack',
  // Planets
  'planet:capys_world',
  'planet:space_platform',
  'planet:lava_world',
  'planet:zappy_world',
  'planet:swamp_world',
  'planet:penguin_world',
  'planet:solar_system_edge',
  'planet:booped_planet',
  // World
  'world:beacon',
  'world:tree',
  'world:terrain',
]);

const SCIENCE_PACK_TIER_ORDER: Readonly<Record<string, number>> = {
  automation_science_pack: 1,
  logistic_science_pack: 2,
  military_science_pack: 3,
  chemical_science_pack: 4,
  production_science_pack: 5,
  utility_science_pack: 6,
  space_science_pack: 7,
  metallurgic_science_pack: 8,
  electromagnetic_science_pack: 9,
  agricultural_science_pack: 10,
  cryogenic_science_pack: 11,
  promethium_science_pack: 12,
};

const PLANET_NAME_TIER_ORDER: Readonly<Record<string, number>> = {
  capys_world: 0,
  lava_world: 1,
  zappy_world: 2,
  swamp_world: 3,
  penguin_world: 4,
};

function compareNaturalTitle(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

function computeTechDepth(
  techId: string,
  techLookup: ReadonlyMap<string, CapytorioTechSpec>,
  memo: Map<string, number>,
  visiting: Set<string>
): number {
  const cached = memo.get(techId);
  if (cached !== undefined) return cached;
  if (visiting.has(techId)) return 0;
  const spec = techLookup.get(techId);
  if (!spec || !spec.prerequisites || spec.prerequisites.length === 0) {
    memo.set(techId, 0);
    return 0;
  }
  visiting.add(techId);
  let maxParent = 0;
  for (let i = 0; i < spec.prerequisites.length; i++) {
    const d = computeTechDepth(spec.prerequisites[i], techLookup, memo, visiting) + 1;
    if (d > maxParent) maxParent = d;
  }
  visiting.delete(techId);
  memo.set(techId, maxParent);
  return maxParent;
}

/**
 * Sorts Capypedia entries intelligently for intuitive browsing:
 * 1. Guide entries pinned at indices 0..2 (`About`, `CapyGame Tutorials`, `Capytorio Tutorials`).
 * 2. Live playable entries before Upcoming Space Age entries.
 * 3. Logical category progression (`Guide -> Buildings -> Logistics -> Ores -> Fluids -> Parts -> Science -> Tech -> Planets -> Quality -> Sausage Dogs -> World`).
 * 4. Curated family/tier progression within each category (tech DAG & science-pack tier for Tech, level for Quality, planet order for Factions, unlock progression + natural numeric A-Z fallback).
 */
export function sortCapytorioPediaCatalog(
  entries: CapytorioPediaEntry[],
  techLookup: ReadonlyMap<string, CapytorioTechSpec> = ALL_TECH_BY_ID.size > 0 ? ALL_TECH_BY_ID : TECH_BY_ID
): CapytorioPediaEntry[] {
  const techDepthMemo = new Map<string, number>();
  const visiting = new Set<string>();

  const getTechProgressionKey = (tech: CapytorioTechSpec): [number, number, number, number] => {
    const depth = computeTechDepth(tech.id, techLookup, techDepthMemo, visiting);
    let maxPackTier = 0;
    let packCount = 0;
    let totalCost = 0;
    for (const [packId, amt] of Object.entries(tech.cost ?? {})) {
      if ((amt ?? 0) <= 0) continue;
      packCount++;
      totalCost += amt ?? 0;
      const tier = SCIENCE_PACK_TIER_ORDER[packId] ?? 20;
      if (tier > maxPackTier) maxPackTier = tier;
    }
    // Trigger techs without science packs sort with their prerequisite depth
    return [maxPackTier, depth, packCount, totalCost];
  };

  const getUnlockProgressionRank = (entry: CapytorioPediaEntry): number => {
    if (entry.unlockedByTechs.length === 0) return 0;
    let best = Infinity;
    for (let i = 0; i < entry.unlockedByTechs.length; i++) {
      const [packTier, depth] = getTechProgressionKey(entry.unlockedByTechs[i]);
      const score = 1 + packTier * 10 + depth;
      if (score < best) best = score;
    }
    return Number.isFinite(best) ? best : 999;
  };

  const getFactionRank = (entry: CapytorioPediaEntry): number => {
    const lower = `${entry.id} ${entry.subtitle}`.toLowerCase();
    let planetRank = 99;
    for (const [planet, rank] of Object.entries(PLANET_NAME_TIER_ORDER)) {
      if (lower.includes(planet)) {
        planetRank = rank;
        break;
      }
    }
    const isKennel = entry.id.includes('kennel') ? 1 : 0;
    return planetRank * 10 + isKennel;
  };

  return entries.sort((a, b) => {
    // 1. Live playable entries always come before Upcoming Space Age entries
    const statusA = (a.status ?? 'live') === 'upcoming' ? 1 : 0;
    const statusB = (b.status ?? 'live') === 'upcoming' ? 1 : 0;
    if (statusA !== statusB) return statusA - statusB;

    // 2. Logical category order matching Capypedia filter tabs
    const catA = CAPYPEDIA_CATEGORY_ORDER[a.category] ?? 99;
    const catB = CAPYPEDIA_CATEGORY_ORDER[b.category] ?? 99;
    if (catA !== catB) return catA - catB;

    // 3. Curated within-category family & tier priority
    const prioA = CAPYPEDIA_ENTRY_PRIORITY.get(a.id);
    const prioB = CAPYPEDIA_ENTRY_PRIORITY.get(b.id);
    if (prioA !== undefined && prioB !== undefined) return prioA - prioB;
    if (prioA !== undefined) return -1;
    if (prioB !== undefined) return 1;

    // 4. Category-specific intelligent progression
    if (a.category === 'quality' && b.category === 'quality') {
      const lvlA = a.icon.kind === 'quality' ? a.icon.level : 99;
      const lvlB = b.icon.kind === 'quality' ? b.icon.level : 99;
      if (lvlA !== lvlB) return lvlA - lvlB;
    }

    if (a.category === 'tech' && b.category === 'tech') {
      const tA = a.techId ? techLookup.get(a.techId) : undefined;
      const tB = b.techId ? techLookup.get(b.techId) : undefined;
      if (tA && tB) {
        const kA = getTechProgressionKey(tA);
        const kB = getTechProgressionKey(tB);
        for (let i = 0; i < kA.length; i++) {
          if (kA[i] !== kB[i]) return kA[i] - kB[i];
        }
      }
    }

    if (a.category === 'factions' && b.category === 'factions') {
      const fA = getFactionRank(a);
      const fB = getFactionRank(b);
      if (fA !== fB) return fA - fB;
    }

    // 5. Unlock tier progression (starter/default items before late-game tech unlocks)
    const unlockA = getUnlockProgressionRank(a);
    const unlockB = getUnlockProgressionRank(b);
    if (unlockA !== unlockB) return unlockA - unlockB;

    // 6. Natural numeric alphabetical tie-breaker (e.g. "2" before "10")
    return compareNaturalTitle(a.title, b.title);
  });
}

export function getCapytorioPediaEntry(
  entryId: string | null | undefined,
  catalog?: CapytorioPediaEntry[]
): CapytorioPediaEntry | null {
  const list = catalog ?? buildCapytorioPediaCatalog();
  const fallbackAbout =
    list.find((e) => e.id === CAPYPEDIA_ABOUT_ENTRY_ID) ?? list[0] ?? null;

  const trimmedId = typeof entryId === 'string' ? entryId.trim() : '';
  if (!trimmedId) return fallbackAbout;

  const direct = list.find((e) => e.id === trimmedId);
  if (direct) return direct;

  // Support external Factorio deep-link IDs via quarantined CapytorioExternalIdCodec
  const colonIdx = trimmedId.indexOf(':');
  const translatedId =
    colonIdx > 0
      ? `${trimmedId.slice(0, colonIdx + 1)}${toNativeCapyId(trimmedId.slice(colonIdx + 1))}`
      : toNativeCapyId(trimmedId);
  if (translatedId && translatedId !== trimmedId) {
    const aliased = list.find((e) => e.id === translatedId);
    if (aliased) return aliased;
  }

  // Graceful fallback if a caller passes a simulation archetype ID (e.g. 'drill', 'furnace')
  if (Object.prototype.hasOwnProperty.call(CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE, trimmedId)) {
    const canonicalId = CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[trimmedId as CapytorioMachineType];
    const mapped = list.find((e) => e.id === canonicalId);
    if (mapped) return mapped;
  }

  // Fallback for procedurally introduced mod items already present in the catalog or active recipes.
  // Never call getCapytorioItemMeta on arbitrary unknown IDs, as it synthesizes & mutates CAPYTORIO_ITEM_CATALOG.
  const isKnownItemOrRecipeRef =
    Object.prototype.hasOwnProperty.call(CAPYTORIO_ITEM_CATALOG, trimmedId) ||
    CAPYTORIO_RECIPES.some(
      (r) => r.result === trimmedId || r.ingredients.some((i) => i.item === trimmedId)
    );

  if (isKnownItemOrRecipeRef) {
    const meta = getCapytorioItemMeta(trimmedId);
    if (meta) {
      const shape = meta.shape ?? resolveCapytorioItemShape(meta.id, meta.category);
      const activeAllRecipes = CAPYTORIO_ALL_RECIPES.length > 0 ? CAPYTORIO_ALL_RECIPES : CAPYTORIO_RECIPES;
      const dynamicEntry: CapytorioPediaEntry = {
        id: meta.id,
        kind: 'item',
        title: meta.name,
        shortName: meta.shortName,
        subtitle: 'Factorio Item',
        category: 'intermediates',
        categoryLabel: 'Parts',
        status: meta.status ?? 'live',
        description: `Dynamic catalog item (${meta.id}) parsed from the active .lua catalog.`,
        sourceSummary: 'Recipe / Mod Catalog',
        tips: ['Alt + Left-Click any world entity or slot to inspect its Capypedia entry.'],
        stats: [{ label: 'Item ID', value: meta.id }],
        icon: { kind: 'item', itemId: meta.id, shape, color: meta.cssColor },
        itemId: meta.id,
        buildCost: [],
        producedByRecipes: activeAllRecipes.filter((r) => r.result === meta.id),
        usedInRecipes: activeAllRecipes.filter((r) =>
          r.ingredients.some((i) => i.item === meta.id)
        ),
        stationRecipes: [],
        unlockedByTechs: [],
        usedAsTechCostIn: [],
        unlockedRecipesForTech: [],
        techPrerequisites: [],
        searchText: `${meta.id} ${meta.name} ${getExternalSearchAliasText(meta.id)}`.toLowerCase(),
      };
      const ext = resolveCapytorioExternalLinks(dynamicEntry);
      if (ext) dynamicEntry.externalLinks = ext;
      return dynamicEntry;
    }
  }

  return fallbackAbout;
}

function computePediaSearchRelevance(
  entry: CapytorioPediaEntry,
  q: string,
  expandedTerms: readonly string[]
): number {
  const title = entry.title.toLowerCase();
  const shortName = entry.shortName.toLowerCase();
  const bareId = entry.id.replace(/^[a-z]+:/, '').toLowerCase();
  const bareIdSpaced = bareId.replace(/_/g, ' ');

  let best = 5;
  if (title === q || shortName === q || bareId === q || bareIdSpaced === q) {
    best = 0;
  } else if (title.startsWith(q) || shortName.startsWith(q) || bareIdSpaced.startsWith(q)) {
    best = 1;
  } else {
    // Word-boundary prefix match in title (e.g. "belt" -> "Transport belt", "Fast transport belt")
    const words = title.split(/[\s\-_/:]+/);
    for (let i = 0; i < words.length; i++) {
      if (words[i].startsWith(q)) {
        best = 2;
        break;
      }
    }
    if (best > 3 && (title.includes(q) || shortName.includes(q) || bareId.includes(q))) {
      best = 3;
    }
    if (
      best > 4 &&
      (entry.subtitle.toLowerCase().includes(q) ||
        entry.categoryLabel.toLowerCase().includes(q) ||
        (expandedTerms.length > 1 &&
          (matchesExpandedSearchTerms(entry.title, expandedTerms) ||
            matchesExpandedSearchTerms(entry.subtitle, expandedTerms))))
    ) {
      best = 4;
    }
  }

  if (best > 0) {
    const aliasScore = scoreExternalSearchAliasMatch(entry.id, q);
    if (aliasScore >= 0 && aliasScore < best) {
      best = aliasScore;
    }
  }
  if (best > 2) {
    for (let r = 0; r < entry.producedByRecipes.length; r++) {
      const recScore = scoreExternalSearchAliasMatch(entry.producedByRecipes[r].id, q);
      if (recScore >= 0) {
        const mapped = Math.min(3, recScore + 1);
        if (mapped < best) best = mapped;
      }
    }
    for (let r = 0; r < entry.unlockedRecipesForTech.length; r++) {
      const recScore = scoreExternalSearchAliasMatch(entry.unlockedRecipesForTech[r].id, q);
      if (recScore >= 0) {
        const mapped = Math.min(3, recScore + 2);
        if (mapped < best) best = mapped;
      }
    }
  }

  return best;
}

/**
 * Filters Capypedia catalog entries for the index sidebar.
 * When `searchQuery` is non-empty, category and status filters are bypassed so search always
 * returns all matching entries across the entire catalog, ranked intelligently by match relevance
 * (exact -> prefix -> word-start -> title substring -> subtitle -> body) with stable catalog ties.
 */
export function filterCapytorioPediaCatalog(
  catalog: readonly CapytorioPediaEntry[],
  options: {
    categoryFilter: 'all' | CapytorioPediaCategory;
    statusFilter: 'all' | CapytorioCatalogStatus;
    searchQuery: string;
  }
): CapytorioPediaEntry[] {
  const q = options.searchQuery.trim().toLowerCase();
  if (q.length > 0) {
    const qSpace = q.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
    const expandedTerms = expandExternalSearchTerms(q);
    const scored: Array<{ entry: CapytorioPediaEntry; relevance: number; idx: number }> = [];
    for (let i = 0; i < catalog.length; i++) {
      const item = catalog[i];
      const hit =
        item.searchText.includes(q) ||
        (qSpace !== q && item.searchText.includes(qSpace)) ||
        (expandedTerms.length > 1 && matchesExpandedSearchTerms(item.searchText, expandedTerms));
      if (!hit) continue;
      scored.push({
        entry: item,
        relevance: computePediaSearchRelevance(item, q, expandedTerms),
        idx: i,
      });
    }
    scored.sort((a, b) => {
      if (a.relevance !== b.relevance) return a.relevance - b.relevance;
      return a.idx - b.idx;
    });
    return scored.map((s) => s.entry);
  }
  return catalog.filter((item) => {
    if (options.categoryFilter !== 'all' && item.category !== options.categoryFilter) return false;
    if (options.statusFilter !== 'all' && (item.status ?? 'live') !== options.statusFilter) return false;
    return true;
  });
}
