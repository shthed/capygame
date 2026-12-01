import {
  CAPYTORIO_BEACON_SPEC,
  CAPYTORIO_FUEL_BURN_SECONDS,
  CAPYTORIO_HOTBAR_ORDER,
  CAPYTORIO_ITEM_CATALOG,
  CAPYTORIO_MACHINE_SPECS,
  CAPYTORIO_MODULE_EFFECTS,
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  CAPYTORIO_RECIPES,
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  CAPYTORIO_TECHS,
  TECH_BY_ID,
  getCapytorioBaseFootprint,
  getCapytorioItemMeta,
  getCapytorioMachineBasePowerDemandMw,
  resolveCapytorioItemShape,
  type CapytorioItemShape,
  type CapytorioMachineType,
  type CapytorioRecipeSpec,
  type CapytorioTechSpec,
} from './CapytorioData';
import type { CapytorioTileInspection } from './CapytorioFactoryEngine';
import {
  CAPYGAME_OTHER_TUTORIALS,
  CAPYGAME_OVERVIEW_COPY,
  CAPYGAME_TUTORIALS,
  CAPYTORIO_ATTRIBUTION_COPY,
  CAPYTORIO_TUTORIALS,
} from './TutorialCatalog';
import {
  CAPYPEDIA_ABOUT_ENTRY_ID,
  CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID,
  CAPYPEDIA_TUTORIALS_ENTRY_ID,
} from './capytorio/CapytorioStateGuard';

export {
  CAPYPEDIA_ABOUT_ENTRY_ID,
  CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID,
  CAPYPEDIA_TUTORIALS_ENTRY_ID,
};

export type CapytorioPediaCategory =
  | 'guide'
  | 'buildings'
  | 'resources'
  | 'intermediates'
  | 'logistics'
  | 'science'
  | 'tech'
  | 'world';

export type CapytorioPediaIcon =
  | { kind: 'about'; color: string }
  | { kind: 'tutorials'; color: string }
  | { kind: 'machine'; machineType: CapytorioMachineType; variantItemId?: string; color: string }
  | { kind: 'item'; shape: CapytorioItemShape; color: string }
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

export interface CapytorioPediaEntry {
  id: string;
  kind: 'about' | 'tutorials' | 'machine' | 'item' | 'tech' | 'world';
  title: string;
  shortName: string;
  subtitle: string;
  category: CapytorioPediaCategory;
  categoryLabel: string;
  description: string;
  sourceSummary: string;
  tips: string[];
  stats: CapytorioPediaStat[];
  icon: CapytorioPediaIcon;
  relatedEntryIds?: CapytorioPediaRelatedEntry[];
  placeableToolId?: string;
  machineBaseType?: CapytorioMachineType;
  itemId?: string;
  techId?: string;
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
    'Primary metallic ore found in starter and outer deposits. Smelt in a furnace to produce iron plates.',
  copper_ore:
    'Warm orange ore seam essential for copper plates, electronic circuits, copper cable, and science packs.',
  coal:
    'Combustible black mineral seam. Burns cleanly inside steam engines and combines with crude oil into plastic bars.',
  stone:
    'Quarry mineral used for stone furnaces, stone bricks, concrete foundations, rail tracks, sulfur, and defensive walls.',
  wood:
    'Raw timber harvested from grove trees [E]. Used for wooden chests and small electric poles, and burns in boilers and steam engines.',
  crude_oil:
    'Pressurized dark hydrocarbon well clusters outside the starting area. Extract with a pumpjack to refine solid fuel, plastic, and sulfur.',
  uranium_ore:
    'Luminous radioactive ore veins outside the starting area. Mine with electric mining drills and enrich in a centrifuge for uranium fuel cells.',
  uranium_235:
    'Enriched fissile isotope produced by uranium processing in a centrifuge for fabricating uranium fuel cells.',
  uranium_fuel_cell:
    'High-density nuclear fuel assembly delivering 60s of sustained generator power per cell.',
  yuzu_sap:
    'Golden citrus extract crafted from harvested fresh oranges. Serves as a renewable bio-fuel for steam engines.',
  orange:
    'Fresh citrus harvested as a bonus yield from grove trees [E] alongside wood. Burns inside steam engines as renewable bio-fuel.',
};

const VARIANT_DESCRIPTIONS: Record<string, string> = {
  pumpjack: 'Heavy 3×3 nodding-donkey derrick placed directly over crude oil wells to pump continuous crude oil onto your logistics network.',
  centrifuge: 'High-speed 3×3 isotopic enrichment plant that refines mined uranium ore into fissile uranium-235 and uranium fuel cells.',
  pipe: 'Pressurized industrial fluid conduit connecting offshore pumps, boilers, refineries, and chemical plants.',
  pipe_to_ground: 'Subterranean fluid conduit elbow that routes pipelines cleanly underneath belt buses and rail yards.',
  pump: 'High-pressure inline impeller booster pump that regulates and accelerates pipeline flow.',
  oil_refinery: 'Heavy 3×3 fractional distillation complex with cracking towers and flare stack for processing fuels and chemical intermediates.',
  chemical_plant: 'Dual-chamber 3×3 chemical synthesis plant for plastic bars, sulfur, batteries, explosives, and solid fuel.',
  rail: 'Standard-gauge steel track segment on timber sleepers for building industrial Capytorio rail corridors.',
  train_stop: 'Automated railway station beacon and signal mast that marks loading and unloading zones along rail lines.',
  locomotive: 'Heavy 1×2 diesel-electric Capytorio rail engine aligned with track sleepers, featuring dual roof radiator fans and a high-capacity freight bay.',
  cargo_wagon: 'Armored 1×2 railway freight car built to haul bulk plates, circuits, and ore shipments along rail corridors.',
  roboport: '3×3 autonomous robotics hangar that launches hovering logistic and construction robots to support factory automation.',
  steam_turbine: 'High-output 3×3 multi-stage steam turbine generator paired with nuclear reactors and high-temperature steam loops.',
  solar_panel: 'Clean 3×3 photovoltaic collector array delivering steady zero-fuel power to your factory grid.',
  accumulator: 'High-voltage 2×2 capacitor bank that buffers surplus electrical power and stabilizes peak demand.',
  nuclear_reactor: 'Containment-shielded 3×3 Cherenkov reactor core producing massive industrial grid power.',
  beacon: `3×3 module transmission tower that broadcasts +${Math.round(CAPYTORIO_BEACON_SPEC.baseSpeedBonus * 100)}% base speed plus ${Math.round(CAPYTORIO_BEACON_SPEC.transmissionEfficiency * 100)}% of socketed speed and efficiency module bonuses to nearby machines within ${CAPYTORIO_BEACON_SPEC.rangeTiles} tiles.`,
  radar: '3×3 rotating long-range reconnaissance dish that continuously scans surrounding factory sectors.',
  rocket_silo: '3×3 orbital launch bay with gantry arms and blast doors for assembling and launching the Capytorio rocket.',
  offshore_pump: 'Shoreline intake pump placed on coastal water tiles to supply cooling water to steam boilers and refineries.',
  substation: '2×2 high-voltage transformer bay distributing power cleanly across wide factory blocks.',
  stone_wall: 'Reinforced beveled masonry fortification block for securing factory perimeters.',
  gate: 'Armored retractable blast gate that integrates seamlessly into wall defensive lines.',
  gun_turret: 'Automated sentry plinth with twin rotating autocannons for perimeter defense.',
  laser_turret: 'High-energy ruby crystal emitter turret on an armored gimbal pedestal.',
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
    'Press [E] (or click Pick up in the top-right info box) to scoop carried items right off the belt.',
    'Your Capybara glides faster when walking along belt direction arrows!',
  ],
  inserter: [
    'Picks up items from the tile directly BEHIND the arrow and drops them onto the tile IN FRONT.',
    'Inserters only load ingredients that the target furnace, assembling machine, or lab actually accepts.',
    'Press [R] to reverse or rotate pickup/drop direction cleanly.',
  ],
  furnace: [
    'Automatically detects smeltable ores loaded by hand [F], inserters, or directly from electric mining drills.',
    'Outputs iron plate, copper plate, steel plate, stone brick, and any smelting recipe from recipe.lua.',
    'Connect an inserter pointing out into a belt or iron chest so smelting never stalls at 20.',
  ],
  assembler: [
    'Open [Inspect / Click] to assign any unlocked crafting recipe from Logistics, Intermediates, Combat, or Science.',
    'Upgrade to Assembling machine 2 or 3 for faster crafting throughput.',
    'Feed ingredients from belts via inserters or press [F] to quick-load from your pocket.',
  ],
  generator: [
    'Supplies 1.5 MW idle trickle and surges to 6.0 MW when burning wood, coal, solid fuel, fresh orange, or bio-yuzu nutrient.',
    'Keep grid efficiency at 100% — brownouts slow down drills, furnaces, assembling machines, inserters, and labs.',
    'Use an inserter from a fuel belt or press [F] / Feed Fuel inside the Inspector.',
  ],
  lab: [
    'Consumes automated science packs to advance the active technology in the Tech Tree.',
    'You can also press Feed Sci inside Inventory or Tech panels to upload pocket science packs.',
    'Completing technologies unlocks new recipes and awards permanent DNA + Coins.',
  ],
  splitter: [
    'Accepts items from incoming belts and alternates output evenly across front, left, and right adjacent belts.',
    'Great for feeding a copper + iron bus into multiple assembling machine lanes without bottlenecks.',
  ],
  tunnel: [
    'Pair two underground belts facing the same direction (up to 6 tiles apart) to pass items beneath other lines.',
    'Press [E] to scoop items cached inside an underground belt tile.',
  ],
  chest: [
    'Stores up to 120 finished items buffered from belts, drills, or inserters.',
    'Walking close to an iron chest automatically collects stored products straight into your pocket.',
  ],
};

function hexToCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

function getCategoryLabel(cat: CapytorioPediaCategory): string {
  switch (cat) {
    case 'guide':
      return 'Guide';
    case 'buildings':
      return 'Buildings';
    case 'resources':
      return 'Ores & Flora';
    case 'intermediates':
      return 'Plates & Parts';
    case 'logistics':
      return 'Logistics';
    case 'science':
      return 'Science & Rocket';
    case 'tech':
      return 'Technology';
    case 'world':
    default:
      return 'World & Terrain';
  }
}

function mapItemCategoryToPedia(itemId: string, itemCat: string): CapytorioPediaCategory {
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

function buildFuelSummary(id: string): string | null {
  const burnSec = CAPYTORIO_FUEL_BURN_SECONDS[id as keyof typeof CAPYTORIO_FUEL_BURN_SECONDS];
  if (typeof burnSec !== 'number') return null;
  if (id === 'uranium_fuel_cell') {
    return `Nuclear Fuel (6.0 MW surge · ${burnSec.toFixed(1)}s burn)`;
  }
  if (id === 'solid_fuel') {
    return `Refined Fuel (6.0 MW surge · ${burnSec.toFixed(1)}s burn)`;
  }
  if (id === 'coal') {
    return `Generator Fuel (6.0 MW surge · ${burnSec.toFixed(1)}s burn)`;
  }
  if (id === 'wood') {
    return `Timber Fuel (6.0 MW surge · ${burnSec.toFixed(1)}s burn)`;
  }
  if (id === 'yuzu_sap') {
    return `Bio-Fuel (6.0 MW surge · ${burnSec.toFixed(1)}s burn)`;
  }
  if (id === 'orange') {
    return `Citrus Bio-Fuel (6.0 MW surge · ${burnSec.toFixed(1)}s burn)`;
  }
  return `Fuel (6.0 MW surge · ${burnSec.toFixed(1)}s burn)`;
}

export function resolvePediaIdFromTileInspection(info: CapytorioTileInspection): string {
  if (info.machine) {
    return (
      info.machine.variantItemId ??
      CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[info.machine.type]
    );
  }
  if (info.spilledItems.length > 0) {
    return info.spilledItems[0].item;
  }
  if (info.tree) {
    return 'world:tree';
  }
  if (info.resource) {
    return info.resource.id;
  }
  if (info.isBeacon) {
    return 'world:beacon';
  }
  return 'world:terrain';
}

function buildWorldEntries(): CapytorioPediaEntry[] {
  const treeYieldRecipes = CAPYTORIO_RECIPES.filter((r) =>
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
      categoryLabel: 'World & Terrain',
      description:
        'A fruit-bearing Capybara grove tree scattered across starter and procedural chunks. Harvesting yields +3 Wood for wooden chests and electric poles plus +1 bonus Fresh orange, both burning cleanly inside steam engines.',
      sourceSummary: 'Grows naturally across procedural meadow chunks',
      tips: [
        'Press [E] near a grove tree or click Chop in the Inspector to harvest +3 Wood (+1 bonus Fresh orange).',
        'Trees clear space for expanding belts and assembling machines while supplying early timber and fuel.',
      ],
      stats: [
        { label: 'Yield', value: '+3 Wood (+1 Fresh orange)' },
        { label: 'Fuel Value', value: '6.0 MW Steam Surge' },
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
      subtitle: 'Home Base · 40 MW Power · Starter Chest',
      category: 'world',
      categoryLabel: 'World & Terrain',
      description:
        'Your home Landing Pad at origin (0, 0). Doubles as a starter storage chest stocked with 16 Electric furnaces plus starter iron plates, copper plates, iron gear wheels, electronic circuits, stone, and coal, and supplies 40.0 MW of continuous fuel-free base power so starter drills, inserters, furnaces, and assembling machines run at full speed right away.',
      sourceSummary: 'Anchored at Capytorio Base Origin (0, 0)',
      tips: [
        'Click the Landing Pad at (0, 0) or press [E] over it to collect starter supplies into your pocket, or aim an inserter at it like an iron chest.',
        'Its built-in 40.0 MW power core powers your entire starter factory automatically—build steam engines or solar panels later as your factory expands.',
        'Press [H] anytime while walking, or tap Home while flying the UFO, to return to the Landing Pad.',
      ],
      stats: [
        { label: 'Coordinates', value: '(0, 0)' },
        { label: 'Base Power', value: '40.0 MW (Fuel-Free)' },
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
      categoryLabel: 'World & Terrain',
      description:
        'Firm, unobstructed 2.5m × 2.5m factory grid tiles ready for transport belts, inserters, electric furnaces, assembling machines, steam engines, and blueprint stamps.',
      sourceSummary: 'Infinite procedural 16×16 terrain chunks',
      tips: [
        'Drag across empty Meadow Grass tiles with belts or machines selected to build continuous lines.',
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

function buildGuideEntries(): CapytorioPediaEntry[] {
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

  return [
    {
      id: CAPYPEDIA_ABOUT_ENTRY_ID,
      kind: 'about',
      title: CAPYGAME_OVERVIEW_COPY.heading,
      shortName: 'About',
      subtitle: CAPYGAME_OVERVIEW_COPY.subtitle,
      category: 'guide',
      categoryLabel: 'Guide',
      description: CAPYGAME_OVERVIEW_COPY.summary,
      sourceSummary: 'CapyGame Help, Controls, Credits & Legal',
      tips: [CAPYGAME_OVERVIEW_COPY.controlsSummary],
      stats: [
        { label: 'Modes', value: 'Infinite Zoom · Forest · Capytorio' },
        { label: 'Tutorials', value: `${CAPYGAME_TUTORIALS.length} interactive guides` },
        { label: 'Saves', value: '100% On-Device + Optional Drive' },
      ],
      icon: { kind: 'about', color: '#38bdf8' },
      relatedEntryIds: [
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
      ],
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
    {
      id: CAPYPEDIA_TUTORIALS_ENTRY_ID,
      kind: 'tutorials',
      title: 'CapyGame Tutorials',
      shortName: 'CapyGame Tutorials',
      subtitle: 'Infinite Zoom, Forest Games & Pilot Setup',
      category: 'guide',
      categoryLabel: 'Guide',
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
        { label: 'Controls', value: 'Pause · 1x/2x/4x · Take Over' },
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
    },
  ];
}

export function buildCapytorioPediaCatalog(): CapytorioPediaEntry[] {
  const entries: CapytorioPediaEntry[] = [];
  const seenIds = new Set<string>();

  // 0. Guide & Help Entries (About is default at index 0, Tutorials at index 1)
  for (const guideEntry of buildGuideEntries()) {
    entries.push(guideEntry);
    seenIds.add(guideEntry.id);
  }

  // Pre-index recipes by result, ingredient, station, and tech
  const recipesByResult = new Map<string, CapytorioRecipeSpec[]>();
  const recipesByIngredient = new Map<string, CapytorioRecipeSpec[]>();
  const recipesByStation = new Map<string, CapytorioRecipeSpec[]>();
  const recipesByTech = new Map<string, CapytorioRecipeSpec[]>();

  for (let i = 0; i < CAPYTORIO_RECIPES.length; i++) {
    const r: CapytorioRecipeSpec = CAPYTORIO_RECIPES[i];
    const resList = recipesByResult.get(r.result) ?? [];
    if (!resList.includes(r)) {
      resList.push(r);
      recipesByResult.set(r.result, resList);
    }
    if (r.fluidResults) {
      for (let fi = 0; fi < r.fluidResults.length; fi++) {
        const fId: string = r.fluidResults[fi].fluid;
        const fList: CapytorioRecipeSpec[] = recipesByResult.get(fId) ?? [];
        if (!fList.includes(r)) {
          fList.push(r);
          recipesByResult.set(fId, fList);
        }
      }
    }

    const stList = recipesByStation.get(r.station) ?? [];
    stList.push(r);
    recipesByStation.set(r.station, stList);

    if (r.requiredTechId) {
      const tList = recipesByTech.get(r.requiredTechId) ?? [];
      tList.push(r);
      recipesByTech.set(r.requiredTechId, tList);
    }

    for (let j = 0; j < r.ingredients.length; j++) {
      const ingId = r.ingredients[j].item;
      const ingList = recipesByIngredient.get(ingId) ?? [];
      if (!ingList.includes(r)) {
        ingList.push(r);
        recipesByIngredient.set(ingId, ingList);
      }
    }
    if (r.fluidIngredients) {
      for (let fj = 0; fj < r.fluidIngredients.length; fj++) {
        const fIngId: string = r.fluidIngredients[fj].fluid;
        const fIngList: CapytorioRecipeSpec[] = recipesByIngredient.get(fIngId) ?? [];
        if (!fIngList.includes(r)) {
          fIngList.push(r);
          recipesByIngredient.set(fIngId, fIngList);
        }
      }
    }
  }

  const techCostUsersByItem = new Map<string, CapytorioTechSpec[]>();
  for (let i = 0; i < CAPYTORIO_TECHS.length; i++) {
    const tech = CAPYTORIO_TECHS[i];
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
      const tid = recipes[i].requiredTechId;
      if (tid) {
        const t = TECH_BY_ID.get(tid);
        if (t) techSet.add(t);
      }
    }
    return Array.from(techSet);
  };

  // 1. Unified items & placeable buildings (hotbar starter buildings prioritized first)
  const orderedCatalogItems = [
    ...CAPYTORIO_HOTBAR_ORDER.map((id) => CAPYTORIO_ITEM_CATALOG[id]).filter(
      (meta): meta is NonNullable<typeof meta> => Boolean(meta)
    ),
    ...Object.values(CAPYTORIO_ITEM_CATALOG),
  ];

  for (const meta of orderedCatalogItems) {
    if (seenIds.has(meta.id)) continue;
    const placeable = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[meta.id];
    const baseSpec = placeable ? CAPYTORIO_MACHINE_SPECS[placeable.baseType] : null;
    const hotbarIndex = CAPYTORIO_HOTBAR_ORDER.indexOf(meta.id);
    const isStarterHotbar = hotbarIndex >= 0;
    const starterHotkey = isStarterHotbar ? (hotbarIndex === 9 ? '0' : String(hotbarIndex + 1)) : null;
    const shape = meta.shape ?? resolveCapytorioItemShape(meta.id, meta.category);
    const cat = mapItemCategoryToPedia(meta.id, meta.category);

    const producedByRecipes = recipesByResult.get(meta.id) ?? [];
    const usedInRecipes = recipesByIngredient.get(meta.id) ?? [];
    const unlockedByTechs = collectUnlockTechs(producedByRecipes);
    const usedAsTechCostIn = techCostUsersByItem.get(meta.id) ?? [];

    const stats: CapytorioPediaStat[] = isStarterHotbar && starterHotkey
      ? [{ label: 'Hotkey', value: `[${starterHotkey}]` }]
      : [{ label: 'Category', value: getCategoryLabel(cat) }];
    let description = '';
    let sourceSummary = 'Crafted in Assembling machine / Pocket';
    const tips: string[] = [];

    const fp = placeable ? getCapytorioBaseFootprint(placeable.baseType, meta.id) : null;

    if (placeable && baseSpec && fp) {
      description = isStarterHotbar
        ? VARIANT_DESCRIPTIONS[meta.id] ?? baseSpec.description
        : VARIANT_DESCRIPTIONS[meta.id] ??
          `${meta.name} is a ${placeable.tierMult.toFixed(2)}× tier ${baseSpec.name}. ${baseSpec.description}`;
      sourceSummary =
        meta.id === 'electric_furnace'
          ? 'Crafted in Assembling machine / Pocket (unlocked by Advanced material processing 2); ×4 in pocket & ×16 in UFO Landing Pad'
          : producedByRecipes.length > 0
            ? `Crafted via ${producedByRecipes[0].station === 'furnace' ? 'Furnace' : 'Assembling machine / Pocket'}`
            : 'Equip from Inventory to place';
      const variantPowerDemand = getCapytorioMachineBasePowerDemandMw({
        type: placeable.baseType,
        variantItemId: meta.id,
      });
      stats.push({ label: 'Footprint', value: `${fp.width}×${fp.height}` });
      if (placeable.tierMult !== 1.0) {
        stats.push({ label: 'Speed Tier', value: `${placeable.tierMult.toFixed(2)}×` });
      }
      stats.push({
        label: 'Power',
        value:
          baseSpec.powerSupplyMw > 0
            ? `+${(baseSpec.powerSupplyMw * placeable.tierMult).toFixed(1)} MW${isStarterHotbar ? ' (Surge)' : ''}`
            : variantPowerDemand > 0
              ? `-${variantPowerDemand.toFixed(2)} MW`
              : '0 MW (Passive)',
      });
      if (
        placeable.baseType === 'belt' ||
        placeable.baseType === 'splitter' ||
        placeable.baseType === 'tunnel'
      ) {
        stats.push({ label: 'Belt Lanes', value: '2 lanes (8 items/tile)' });
      }
      if (placeable.baseType === 'chest' && (meta.id === 'wooden_chest' || meta.id === 'iron_chest' || meta.id === 'steel_chest')) {
        stats.push({ label: 'Capacity', value: '120 items' });
      }
      if (meta.id === 'roboport') {
        tips.push('Store Logistic or Construction robots in your pocket or roboport to see mini-drones hover and patrol overhead.');
      } else if (meta.id === 'beacon') {
        tips.push(
          `Socket Speed or Efficiency modules into a Beacon to broadcast +${Math.round(CAPYTORIO_BEACON_SPEC.baseSpeedBonus * 100)}% base speed and ${Math.round(CAPYTORIO_BEACON_SPEC.transmissionEfficiency * 100)}% module power within ${CAPYTORIO_BEACON_SPEC.rangeTiles} tiles.`
        );
      } else {
        tips.push(...(MACHINE_TIPS[placeable.baseType] ?? []));
      }
      tips.push(
        isStarterHotbar
          ? 'Press [Q] while hovering a built machine to pipette it into hand, or [X] to demolish & refund 100%.'
          : 'Equip from Inventory to place, press [Q] to pipette a built machine, or [X] to demolish & refund 100%.'
      );
    } else if (meta.category === 'ore' || meta.id === 'orange' || meta.id === 'wood') {
      description =
        RESOURCE_DESCRIPTIONS[meta.id] ??
        'Raw resource item harvested across Capytorio terrain. Feed into furnaces or assembling machines to refine.';
      if (meta.id === 'wood') {
        sourceSummary = 'Harvested from grove trees [E]';
        stats.push({ label: 'Tree Harvest', value: '+3 / tree [E]' });
      } else if (meta.id === 'orange') {
        sourceSummary = 'Bonus yield harvested from grove trees [E]';
        stats.push({ label: 'Tree Harvest', value: '+1 bonus / tree [E]' });
      } else {
        sourceSummary = 'Mined from resource seams [E] or Electric mining drill';
        stats.push({ label: 'Hand Mine', value: '+2 / tap [E]' });
      }
      const fuelInfo = buildFuelSummary(meta.id);
      if (fuelInfo) stats.push({ label: 'Fuel', value: fuelInfo });
      if (meta.id === 'wood' || meta.id === 'orange') {
        tips.push('Stand near or point at a grove tree and press [E] to chop +3 Wood and +1 bonus Fresh orange.');
        tips.push('Load into a Steam engine [F] for early-game 6.0 MW surge power.');
      } else {
        tips.push('Stand near or point at a deposit and press [E] to hand-mine directly into your pocket.');
        tips.push('Place an Electric mining drill directly over the ore seam to automate continuous extraction.');
      }
    } else {
      const fuelInfo = buildFuelSummary(meta.id);
      if (meta.category === 'science') {
        description = `${meta.name} fuels technology research inside Labs and unlocks advanced factory tiers, DNA, and Coins.`;
        sourceSummary = 'Automated in Assembling machines -> Inserted into Labs';
        stats.push({
          label: 'Researches',
          value: `${usedAsTechCostIn.length} Tech${usedAsTechCostIn.length === 1 ? '' : 's'}`,
        });
        tips.push('Route science packs by belt + inserter into a powered Lab.');
        tips.push('You can also click Feed Sci in the Tech or Character modal to upload pocket packs.');
      } else if (meta.id === 'rocket_part') {
        description =
          'Final orbital payload component for launching the Capytorio Rocket silo and earning massive milestone rewards.';
        sourceSummary = 'Crafted after unlocking Rocket silo technology';
        tips.push('Click the Launch button on the bottom toolbar once Rocket parts are crafted.');
      } else {
        description =
          VARIANT_DESCRIPTIONS[meta.id] ??
          `${meta.name} is an intermediate or refined industrial component defined in recipe.lua for factory automation.`;
        sourceSummary =
          producedByRecipes.length > 0
            ? producedByRecipes[0].station === 'furnace'
              ? 'Smelted in Furnace'
              : 'Crafted in Assembling machine / Pocket'
            : 'Catalog Component';
        if (fuelInfo) stats.push({ label: 'Fuel', value: fuelInfo });
        tips.push('Click any recipe below to inspect ingredients, crafting speed, or tech unlocks.');
      }
    }

    if (producedByRecipes.length > 0) {
      stats.push({
        label: 'Craft Time',
        value: `${producedByRecipes[0].craftTimeSec}s (×${producedByRecipes[0].resultCount})`,
      });
    }

    const firstCost = [
      ...(producedByRecipes[0]?.ingredients.map((i) => ({ item: i.item, count: i.count })) ?? []),
      ...(producedByRecipes[0]?.fluidIngredients?.map((f) => ({
        item: f.fluid,
        count: f.amount,
      })) ?? []),
    ];

    entries.push({
      id: meta.id,
      kind: placeable ? 'machine' : 'item',
      title: meta.name,
      shortName: meta.shortName,
      subtitle:
        placeable && fp
          ? `${getCategoryLabel(cat)} · ${fp.width}×${fp.height}`
          : `${getCategoryLabel(cat)}`,
      category: cat,
      categoryLabel: getCategoryLabel(cat),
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
            shape,
            color: meta.cssColor,
          },
      placeableToolId: placeable ? meta.id : undefined,
      machineBaseType: placeable?.baseType,
      itemId: meta.id,
      buildCost: firstCost,
      producedByRecipes,
      usedInRecipes,
      stationRecipes: placeable && (placeable.baseType === 'furnace' || placeable.baseType === 'assembler')
        ? (recipesByStation.get(placeable.baseType) ?? []).slice(0, 24)
        : [],
      unlockedByTechs,
      usedAsTechCostIn,
      unlockedRecipesForTech: [],
      techPrerequisites: [],
      searchText: `${meta.id} ${placeable?.baseType ?? ''} ${meta.name} ${meta.shortName} ${cat} ${description}`.toLowerCase(),
    });
    seenIds.add(meta.id);
  }

  // 2. Technologies from technology.lua
  for (const tech of CAPYTORIO_TECHS) {
    const pediaId = `tech:${tech.id}`;
    const unlockedRecipesForTech = recipesByTech.get(tech.id) ?? [];
    const techPrerequisites = tech.prerequisites
      .map((pid) => TECH_BY_ID.get(pid))
      .filter((t): t is CapytorioTechSpec => Boolean(t));
    const costEntries = Object.entries(tech.cost)
      .filter(([, cnt]) => (cnt ?? 0) > 0)
      .map(([item, count]) => ({ item, count: count ?? 1 }));

    const stats: CapytorioPediaStat[] = [
      { label: 'Research Effect', value: tech.effectSummary },
      { label: 'Completion Reward', value: `+${tech.rewardDna} DNA · +${tech.rewardCoins} Coins` },
      { label: 'Repeatable', value: tech.repeatable ? 'Yes (Infinite)' : 'One-time unlock' },
    ];

    entries.push({
      id: pediaId,
      kind: 'tech',
      title: tech.name,
      shortName: tech.name,
      subtitle: tech.subtitle || 'Technology Research',
      category: 'tech',
      categoryLabel: 'Technology',
      description: `${tech.effectSummary}. Research this node in a powered Lab by feeding the required science packs.`,
      sourceSummary:
        techPrerequisites.length > 0
          ? `Requires: ${techPrerequisites.map((p) => p.name).join(', ')}`
          : 'Starter Research (No prerequisites)',
      tips: [
        'Select this technology in the Tech window to make it active.',
        'Automate science packs into Labs or click Feed Sci to research faster.',
      ],
      stats,
      icon: { kind: 'tech', color: '#a855f7' },
      techId: tech.id,
      buildCost: costEntries,
      producedByRecipes: [],
      usedInRecipes: [],
      stationRecipes: [],
      unlockedByTechs: [],
      usedAsTechCostIn: [],
      unlockedRecipesForTech,
      techPrerequisites,
      searchText: `${tech.id} ${tech.name} ${tech.subtitle} ${tech.effectSummary} technology`.toLowerCase(),
    });
    seenIds.add(pediaId);
  }

  // 3. World Flora, Landmark & Terrain
  for (const w of buildWorldEntries()) {
    entries.push(w);
    seenIds.add(w.id);
  }

  return entries;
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
      return {
        id: meta.id,
        kind: 'item',
        title: meta.name,
        shortName: meta.shortName,
        subtitle: 'Factorio Item',
        category: 'intermediates',
        categoryLabel: 'Plates & Parts',
        description: `Dynamic catalog item (${meta.id}) parsed from active recipe.lua / technology.lua.`,
        sourceSummary: 'Recipe / Mod Catalog',
        tips: ['Alt + Left-Click any world entity or slot to inspect its Capypedia entry.'],
        stats: [{ label: 'Item ID', value: meta.id }],
        icon: { kind: 'item', shape, color: meta.cssColor },
        itemId: meta.id,
        buildCost: [],
        producedByRecipes: CAPYTORIO_RECIPES.filter((r) => r.result === meta.id),
        usedInRecipes: CAPYTORIO_RECIPES.filter((r) =>
          r.ingredients.some((i) => i.item === meta.id)
        ),
        stationRecipes: [],
        unlockedByTechs: [],
        usedAsTechCostIn: [],
        unlockedRecipesForTech: [],
        techPrerequisites: [],
        searchText: `${meta.id} ${meta.name}`.toLowerCase(),
      };
    }
  }

  return fallbackAbout;
}
