/**
 * Quarantined Interop Boundary for External Factorio 2.0/2.1 Prototype & Planet IDs.
 *
 * INVARIANT:
 * - Strictly zero runtime imports (pure TypeScript leaf module) so bundling into
 *   `feature-capytorio-catalog` and `worker-capytorio-catalog` NEVER creates a
 *   circular Rollup chunk edge or V8 ESM TDZ hazard.
 * - 100% of retired Wube/Factorio fictional prototype & planet ID mappings live ONLY
 *   inside this module so Blueprint 2.0 import/export, Map Exchange strings, pasted
 *   upstream Lua mods, WASM noise evaluation, and Capypedia outbound links work with
 *   full round-trip fidelity while the rest of Capytorio stays 100% Capy-native.
 */

export type WasmNoisePlanetName = 'nauvis' | 'vulcanus' | 'gleba' | 'fulgora' | 'aquilo';

export const EXTERNAL_TO_CAPY_PLANET_ID: Readonly<Record<string, string>> = Object.freeze({
  nauvis: 'capys_world',
  vulcanus: 'lava_world',
  gleba: 'swamp_world',
  fulgora: 'zappy_world',
  aquilo: 'penguin_world',
  shattered_planet: 'booped_planet',
});

export const CAPY_TO_EXTERNAL_PLANET_ID: Readonly<Record<string, string>> = Object.freeze({
  capys_world: 'nauvis',
  lava_world: 'vulcanus',
  swamp_world: 'gleba',
  zappy_world: 'fulgora',
  penguin_world: 'aquilo',
  booped_planet: 'shattered_planet',
});

export const EXTERNAL_TO_CAPY_PROTOTYPE_ID: Readonly<Record<string, string>> = Object.freeze({
  // Planets & deep-space destinations
  nauvis: 'capys_world',
  vulcanus: 'lava_world',
  gleba: 'swamp_world',
  fulgora: 'zappy_world',
  aquilo: 'penguin_world',
  shattered_planet: 'booped_planet',
  // Enrichment
  kovarex_enrichment_process: 'cascade_enrichment_process',
  // Beehive logistics & construction
  roboport: 'beeport',
  personal_roboport_equipment: 'personal_beeport_equipment',
  personal_roboport_mk2_equipment: 'personal_beeport_mk2_equipment',
  flying_robot_frame: 'bee_frame',
  construction_robot: 'worker_bee',
  logistic_robot: 'forager_bee',
  construction_robotics: 'worker_bee_robotics',
  logistic_robotics: 'forager_bee_robotics',
  worker_robots_speed: 'bee_flight_speed',
  worker_robots_storage: 'bee_cargo_capacity',
  // Combat escort bees
  defender_capsule: 'defender_bee_capsule',
  distractor_capsule: 'distractor_bee_capsule',
  destroyer_capsule: 'destroyer_bee_capsule',
  defender: 'defender_bee',
  distractor: 'distractor_bee',
  destroyer: 'destroyer_bee',
  // All-terrain walker
  spidertron: 'capytron',
  spidertron_remote: 'capytron_remote',
  // Swamp World orchard flora & compound recipes/techs
  yumako: 'yuzu_melon',
  yumako_seed: 'yuzu_melon_seed',
  yumako_mash: 'yuzu_mash',
  yumako_processing: 'yuzu_melon_processing',
  artificial_yumako_soil: 'artificial_yuzu_soil',
  overgrowth_yumako_soil: 'overgrowth_yuzu_soil',
  yumako_tree: 'yuzu_melon_tree',
  nutrients_from_yumako_mash: 'nutrients_from_yuzu_mash',
  jellynut: 'lotus_nut',
  jellynut_seed: 'lotus_nut_seed',
  jelly: 'lotus_jelly',
  jellynut_processing: 'lotus_nut_processing',
  artificial_jellynut_soil: 'artificial_lotus_soil',
  overgrowth_jellynut_soil: 'overgrowth_lotus_soil',
  jellystem: 'lotus_stem',
  rocket_fuel_from_jelly: 'rocket_fuel_from_lotus_jelly',
  bioflux: 'bio_nectar',
  bioflux_processing: 'bio_nectar_processing',
  nutrients_from_bioflux: 'nutrients_from_bio_nectar',
  // Non-lethal dogs, pups & factions
  biter_egg: 'sausage_pup',
  biter_egg_handling: 'sausage_pup_handling',
  nutrients_from_biter_egg: 'nutrients_from_sausage_pup',
  captive_biter_spawner: 'captive_sausage_dog_kennel',
  pentapod_egg: 'swamp_pup',
  nauvis_meadow_sausage_dog: 'capys_meadow_sausage_dog',
  vulcanus_lava_sausage_dog: 'lava_world_sausage_dog',
  gleba_marsh_hound: 'swamp_dog',
  // Planet discovery technologies
  planet_discovery_vulcanus: 'planet_discovery_lava_world',
  planet_discovery_gleba: 'planet_discovery_swamp_world',
  planet_discovery_fulgora: 'planet_discovery_zappy_world',
  planet_discovery_aquilo: 'planet_discovery_penguin_world',
  // Autoplace mapgen control aliases
  vulcanus_coal: 'lava_world_coal',
  gleba_stone: 'swamp_world_stone',
  gleba_water: 'swamp_world_water',
  fulgora_cliff: 'zappy_world_cliff',
  aquilo_crude_oil: 'penguin_world_crude_oil',
});

export const CAPY_TO_EXTERNAL_PROTOTYPE_ID: Readonly<Record<string, string>> = Object.freeze(
  Object.fromEntries(
    Object.entries(EXTERNAL_TO_CAPY_PROTOTYPE_ID).map(([ext, capy]) => [capy, ext])
  )
);

const EXTERNAL_TIERED_SPEED_RE = /^worker_robots_speed_(\d+)$/;
const EXTERNAL_TIERED_STORAGE_RE = /^worker_robots_storage_(\d+)$/;
const CAPY_TIERED_SPEED_RE = /^bee_flight_speed_(\d+)$/;
const CAPY_TIERED_STORAGE_RE = /^bee_cargo_capacity_(\d+)$/;

const CAPY_TO_EXTERNAL_WIKI_TITLE: Readonly<Record<string, string>> = Object.freeze({
  capys_world: 'Nauvis',
  lava_world: 'Vulcanus',
  swamp_world: 'Gleba',
  zappy_world: 'Fulgora',
  penguin_world: 'Aquilo',
  booped_planet: 'Shattered planet',
  cascade_enrichment_process: 'Kovarex enrichment process',
  beeport: 'Roboport',
  personal_beeport_equipment: 'Personal roboport',
  personal_beeport_mk2_equipment: 'Personal roboport MK2',
  bee_frame: 'Flying robot frame',
  worker_bee: 'Construction robot',
  forager_bee: 'Logistic robot',
  worker_bee_robotics: 'Construction robotics (research)',
  forager_bee_robotics: 'Logistic robotics (research)',
  defender_bee_capsule: 'Defender capsule',
  distractor_bee_capsule: 'Distractor capsule',
  destroyer_bee_capsule: 'Destroyer capsule',
  defender_bee: 'Defender (research)',
  distractor_bee: 'Distractor (research)',
  destroyer_bee: 'Destroyer (research)',
  capytron: 'Spidertron',
  capytron_remote: 'Spidertron remote',
  yuzu_melon: 'Yumako',
  yuzu_melon_seed: 'Yumako seed',
  yuzu_mash: 'Yumako mash',
  yuzu_melon_processing: 'Yumako processing',
  artificial_yuzu_soil: 'Artificial yumako soil',
  overgrowth_yuzu_soil: 'Overgrowth yumako soil',
  yuzu_melon_tree: 'Yumako tree',
  nutrients_from_yuzu_mash: 'Nutrients',
  lotus_nut: 'Jellynut',
  lotus_nut_seed: 'Jellynut seed',
  lotus_jelly: 'Jelly',
  lotus_nut_processing: 'Jellynut processing',
  artificial_lotus_soil: 'Artificial jellynut soil',
  overgrowth_lotus_soil: 'Overgrowth jellynut soil',
  lotus_stem: 'Jellystem',
  rocket_fuel_from_lotus_jelly: 'Rocket fuel',
  bio_nectar: 'Bioflux',
  bio_nectar_processing: 'Bioflux processing (research)',
  nutrients_from_bio_nectar: 'Nutrients',
  sausage_pup: 'Biter egg',
  sausage_pup_handling: 'Biter egg handling (research)',
  nutrients_from_sausage_pup: 'Nutrients',
  captive_sausage_dog_kennel: 'Captive biter spawner',
  swamp_pup: 'Pentapod egg',
  capys_meadow_sausage_dog: 'Enemies',
  lava_world_sausage_dog: 'Demolisher',
  swamp_dog: 'Enemies#Pentapods',
  sausage_dog_kennel: 'Spawner',
  planet_discovery_lava_world: 'Planet discovery Vulcanus (research)',
  planet_discovery_swamp_world: 'Planet discovery Gleba (research)',
  planet_discovery_zappy_world: 'Planet discovery Fulgora (research)',
  planet_discovery_penguin_world: 'Planet discovery Aquilo (research)',
});

function normalizeSlug(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return trimmed.toLowerCase().replace(/[\s-]+/g, '_');
}

/**
 * Normalizes a hyphenated/underscored external or Capy-native ID and translates any
 * retired upstream Factorio prototype/planet slug into its canonical Capy-native snake_case ID.
 * Unmapped generic IDs (e.g. `iron-plate`, `inserter`, `promethium-science-pack`) pass through.
 */
export function toNativeCapyId(externalId: string): string {
  const norm = normalizeSlug(externalId);
  if (!norm) return '';
  const direct = EXTERNAL_TO_CAPY_PROTOTYPE_ID[norm];
  if (direct) return direct;
  const speedMatch = EXTERNAL_TIERED_SPEED_RE.exec(norm);
  if (speedMatch) return `bee_flight_speed_${speedMatch[1]}`;
  const storageMatch = EXTERNAL_TIERED_STORAGE_RE.exec(norm);
  if (storageMatch) return `bee_cargo_capacity_${storageMatch[1]}`;
  return norm;
}

/**
 * Translates an external or Capy-native planet/space-location slug into its canonical
 * Capy-native snake_case planet ID (`capys_world`, `lava_world`, `swamp_world`,
 * `zappy_world`, `penguin_world`, `booped_planet`).
 */
export function toNativeCapyPlanetId(externalPlanetId: string): string {
  const norm = normalizeSlug(externalPlanetId);
  if (!norm) return '';
  return EXTERNAL_TO_CAPY_PLANET_ID[norm] ?? norm;
}

/**
 * Translates a Capy-native snake_case ID back to the upstream underscored Factorio 2.1.26
 * prototype key used by `CapytorioDataSourceIndex.ts` (`wube/factorio-data` line lookup).
 */
export function toExternalFactorioUnderscoreId(capyId: string): string {
  const norm = normalizeSlug(capyId);
  if (!norm) return '';
  const direct = CAPY_TO_EXTERNAL_PROTOTYPE_ID[norm];
  if (direct) return direct;
  const speedMatch = CAPY_TIERED_SPEED_RE.exec(norm);
  if (speedMatch) return `worker_robots_speed_${speedMatch[1]}`;
  const storageMatch = CAPY_TIERED_STORAGE_RE.exec(norm);
  if (storageMatch) return `worker_robots_storage_${storageMatch[1]}`;
  return norm;
}

/**
 * Translates a Capy-native snake_case ID back to the canonical hyphenated Factorio 2.0/2.1
 * prototype name (e.g. `'beeport'` -> `'roboport'`, `'capytron'` -> `'spidertron'`,
 * `'cascade_enrichment_process'` -> `'kovarex-enrichment-process'`) for Blueprint 2.0 export,
 * Map Exchange export, and Factoriopedia Online URLs.
 */
export function toExternalFactorioHyphenId(capyId: string): string {
  const underscored = toExternalFactorioUnderscoreId(capyId);
  return underscored.replace(/_/g, '-');
}

/**
 * Resolves the Official Factorio Wiki page title for a Capy-native entry ID so Capypedia's
 * outbound wiki attribution links remain valid without embedding upstream names in UI/Pedia files.
 */
export function toExternalFactorioWikiTitle(capyId: string, fallbackTitle: string): string {
  const norm = normalizeSlug(capyId);
  if (!norm) return fallbackTitle;
  const direct = CAPY_TO_EXTERNAL_WIKI_TITLE[norm];
  if (direct) return direct;
  if (CAPY_TIERED_SPEED_RE.test(norm)) return 'Worker robot speed (research)';
  if (CAPY_TIERED_STORAGE_RE.test(norm)) return 'Worker robot cargo size (research)';
  return fallbackTitle;
}

/**
 * Translates a Capy-native planet ID strictly at the `mapgen/noiseWasm/` WASM noise boundary
 * so compiled upstream noise ASTs continue generating identical continents and resources.
 */
export function toWasmNoisePlanetName(planetId: string): WasmNoisePlanetName {
  const norm = normalizeSlug(planetId);
  switch (norm) {
    case 'lava_world':
    case 'vulcanus':
      return 'vulcanus';
    case 'swamp_world':
    case 'gleba':
      return 'gleba';
    case 'zappy_world':
    case 'fulgora':
      return 'fulgora';
    case 'penguin_world':
    case 'aquilo':
      return 'aquilo';
    case 'capys_world':
    case 'nauvis':
    default:
      return 'nauvis';
  }
}

/**
 * Returns true if the supplied planet/surface ID is a retired legacy upstream planet slug
 * (used by strict clean-room save validation to cleanly reject stale pre-v1.89 saves).
 */
export function isRetiredLegacyPlanetId(rawPlanetId: string): boolean {
  const norm = normalizeSlug(rawPlanetId);
  return Object.prototype.hasOwnProperty.call(EXTERNAL_TO_CAPY_PLANET_ID, norm);
}

/**
 * Translates a WASM-emitted tile prototype name into a Capy-native hyphenated tile slug
 * at the `noiseWasm` boundary so HUD tooltips and terrain classifiers stay 100% Capy-native.
 */
export function normalizeWasmTileName(rawTile: string): string {
  if (!rawTile) return '';
  if (rawTile === 'gleba-deep-lake') return 'swamp-deep-lake';
  if (rawTile === 'wetland-yumako') return 'wetland-yuzu-melon';
  if (rawTile === 'wetland-jellynut') return 'wetland-lotus-nut';
  if (rawTile === 'natural-yumako-soil') return 'natural-yuzu-soil';
  if (rawTile === 'natural-jellynut-soil') return 'natural-lotus-soil';
  if (rawTile.startsWith('fulgoran-')) return `zappy-${rawTile.slice('fulgoran-'.length)}`;
  return rawTile
    .replace(/\bgleba\b/g, 'swamp')
    .replace(/\byumako\b/g, 'yuzu-melon')
    .replace(/\bjellynut\b/g, 'lotus-nut')
    .replace(/\bvulcanus\b/g, 'lava')
    .replace(/\baquilo\b/g, 'penguin');
}

/**
 * Translates a WASM-emitted plant/entity prototype name into a Capy-native hyphenated slug.
 */
export function toNativeWasmEntityName(rawEntity: string): string {
  if (!rawEntity) return '';
  if (rawEntity === 'yumako-tree') return 'yuzu-melon-tree';
  if (rawEntity === 'jellystem') return 'lotus-stem';
  return rawEntity
    .replace(/\byumako\b/g, 'yuzu-melon')
    .replace(/\bjellystem\b/g, 'lotus-stem')
    .replace(/\bjellynut\b/g, 'lotus-nut');
}

/**
 * Identifies wild spawner entities emitted by the Capys World WASM noise mapgen so they
 * drive Meadow Sausage Dog Kennel placement cleanly.
 */
export function isWasmSpawnerEntityName(rawEntity: string): boolean {
  return rawEntity === 'biter-spawner' || rawEntity === 'spitter-spawner';
}

/**
 * Resolves the compiled WASM cliff autoplace control key for a Capy-native planet ID.
 */
export function toWasmCliffControlKey(planetId: string): string {
  return `${toWasmNoisePlanetName(planetId)}_cliff`;
}

// ============================================================================
// External Factorio Search Alias Resolution (Quarantined)
// ============================================================================
// Allows Factorio players to search using original Factorio names across items,
// recipes, technologies, Capypedia, Blueprints, Docs, and Map Search while
// discovering the renamed Capytorio entries without leaking upstream nouns into
// UI, Lua packs, or catalog-manifest.json.

const CAPY_EXTRA_SEARCH_ALIASES: Readonly<Record<string, readonly string[]>> = Object.freeze({
  capys_world: ['nauvis', 'nauvian'],
  lava_world: ['vulcanus', 'vulcanian'],
  swamp_world: ['gleba', 'gleban'],
  zappy_world: ['fulgora', 'fulgoran'],
  penguin_world: ['aquilo', 'aquilan'],
  booped_planet: ['shattered planet'],
  cascade_enrichment_process: ['kovarex', 'kovarex enrichment', 'kovarex enrichment process'],
  beeport: ['roboport', 'roboports'],
  personal_beeport_equipment: ['personal roboport', 'personal roboport equipment'],
  personal_beeport_mk2_equipment: ['personal roboport mk2', 'personal roboport mk 2'],
  bee_frame: ['flying robot frame', 'robot frame'],
  worker_bee: ['construction robot', 'construction robots', 'construction bot', 'conbot'],
  forager_bee: ['logistic robot', 'logistic robots', 'logistics robot', 'logistic bot', 'logibot'],
  worker_bee_robotics: ['construction robotics', 'construction robot roboport'],
  forager_bee_robotics: ['logistic robotics', 'logistics robotics'],
  bee_flight_speed: ['worker robot speed', 'worker robots speed', 'robot speed'],
  bee_cargo_capacity: ['worker robot cargo size', 'worker robots storage', 'robot cargo'],
  defender_bee_capsule: ['defender capsule', 'defender'],
  distractor_bee_capsule: ['distractor capsule', 'distractor'],
  destroyer_bee_capsule: ['destroyer capsule', 'destroyer'],
  defender_bee: ['defender', 'defender capsule'],
  distractor_bee: ['distractor', 'distractor capsule'],
  destroyer_bee: ['destroyer', 'destroyer capsule'],
  capytron: ['spidertron', 'spidertrons'],
  capytron_remote: ['spidertron remote'],
  yuzu_melon: ['yumako', 'yumakos', 'yumako fruit'],
  yuzu_melon_seed: ['yumako seed', 'yumako seeds'],
  yuzu_mash: ['yumako mash'],
  yuzu_melon_processing: ['yumako processing'],
  artificial_yuzu_soil: ['artificial yumako soil', 'yumako soil'],
  overgrowth_yuzu_soil: ['overgrowth yumako soil', 'yumako soil'],
  yuzu_melon_tree: ['yumako tree'],
  nutrients_from_yuzu_mash: ['nutrients from yumako mash'],
  lotus_nut: ['jellynut', 'jellynuts'],
  lotus_nut_seed: ['jellynut seed', 'jellynut seeds'],
  lotus_jelly: ['jelly', 'jellynut jelly'],
  lotus_nut_processing: ['jellynut processing'],
  artificial_lotus_soil: ['artificial jellynut soil', 'jellynut soil'],
  overgrowth_lotus_soil: ['overgrowth jellynut soil', 'jellynut soil'],
  lotus_stem: ['jellystem'],
  rocket_fuel_from_lotus_jelly: ['rocket fuel from jelly'],
  bio_nectar: ['bioflux'],
  bio_nectar_processing: ['bioflux processing'],
  nutrients_from_bio_nectar: ['nutrients from bioflux'],
  sausage_pup: ['biter egg', 'biter eggs'],
  sausage_pup_handling: ['biter egg handling'],
  nutrients_from_sausage_pup: ['nutrients from biter egg'],
  captive_sausage_dog_kennel: ['captive biter spawner', 'biter spawner'],
  sausage_dog_kennel: ['biter spawner', 'spitter spawner', 'spawner', 'biter nest'],
  capys_meadow_sausage_dog: ['biter', 'biters', 'spitter', 'spitters', 'worm', 'nauvis enemy'],
  lava_world_sausage_dog: ['demolisher', 'demolishers', 'vulcanus worm', 'vulcanus enemy'],
  swamp_dog: ['pentapod', 'pentapods', 'stomper', 'wriggler', 'strafer', 'gleba enemy'],
  swamp_pup: ['pentapod egg', 'pentapod eggs'],
  planet_discovery_lava_world: ['planet discovery vulcanus'],
  planet_discovery_swamp_world: ['planet discovery gleba'],
  planet_discovery_zappy_world: ['planet discovery fulgora'],
  planet_discovery_penguin_world: ['planet discovery aquilo'],
});

const EXTERNAL_TO_CAPY_SEARCH_EXPANSIONS: ReadonlyArray<
  readonly [externalPhrase: string, capyTargets: readonly string[]]
> = Object.freeze([
  ['captive biter spawner', ['captive sausage dog kennel']],
  ['kovarex enrichment process', ['cascade enrichment process']],
  ['kovarex enrichment', ['cascade enrichment']],
  ['personal roboport mk2', ['personal beeport mk2']],
  ['personal roboport', ['personal beeport']],
  ['construction robotics', ['worker bee robotics']],
  ['construction robot', ['worker bee']],
  ['construction bot', ['worker bee']],
  ['logistic robotics', ['forager bee robotics']],
  ['logistics robotics', ['forager bee robotics']],
  ['logistic robot', ['forager bee']],
  ['logistics robot', ['forager bee']],
  ['logistic bot', ['forager bee']],
  ['flying robot frame', ['bee frame']],
  ['worker robot cargo size', ['bee cargo capacity']],
  ['worker robots storage', ['bee cargo capacity']],
  ['worker robot speed', ['bee flight speed']],
  ['worker robots speed', ['bee flight speed']],
  ['spidertron remote', ['capytron remote']],
  ['shattered planet', ['booped planet']],
  ['defender capsule', ['defender bee capsule']],
  ['distractor capsule', ['distractor bee capsule']],
  ['destroyer capsule', ['destroyer bee capsule']],
  ['artificial yumako soil', ['artificial yuzu soil']],
  ['overgrowth yumako soil', ['overgrowth yuzu soil']],
  ['artificial jellynut soil', ['artificial lotus soil']],
  ['overgrowth jellynut soil', ['overgrowth lotus soil']],
  ['yumako processing', ['yuzu melon processing']],
  ['yumako seed', ['yuzu melon seed']],
  ['yumako mash', ['yuzu mash']],
  ['yumako tree', ['yuzu melon tree']],
  ['jellynut processing', ['lotus nut processing']],
  ['jellynut seed', ['lotus nut seed']],
  ['bioflux processing', ['bio-nectar processing', 'bio nectar processing']],
  ['biter egg handling', ['sausage pup handling']],
  ['biter spawner', ['sausage dog kennel']],
  ['biter egg', ['sausage pup']],
  ['pentapod egg', ['swamp pup']],
  ['nauvian', ['capys world']],
  ['nauvis', ['capys world']],
  ['vulcanian', ['lava world']],
  ['vulcanus', ['lava world']],
  ['gleban', ['swamp world']],
  ['gleba', ['swamp world']],
  ['fulgoran', ['zappy world']],
  ['fulgora', ['zappy world']],
  ['aquilan', ['penguin world']],
  ['aquilo', ['penguin world']],
  ['kovarex', ['cascade enrichment']],
  ['roboports', ['beeport']],
  ['roboport', ['beeport']],
  ['spidertrons', ['capytron']],
  ['spidertron', ['capytron']],
  ['yumakos', ['yuzu melon', 'yuzu']],
  ['yumako', ['yuzu melon', 'yuzu']],
  ['jellynuts', ['lotus nut']],
  ['jellynut', ['lotus nut']],
  ['jellystem', ['lotus stem']],
  ['jelly', ['lotus jelly']],
  ['bioflux', ['bio-nectar', 'bio nectar']],
  ['demolishers', ['lava world sausage dog']],
  ['demolisher', ['lava world sausage dog']],
  ['pentapods', ['swamp dog', 'swamp pup']],
  ['pentapod', ['swamp dog', 'swamp pup']],
  ['stomper', ['swamp dog']],
  ['wriggler', ['swamp dog']],
  ['strafer', ['swamp dog']],
  ['biters', ['sausage dog', 'sausage pup']],
  ['biter', ['sausage dog', 'sausage pup']],
  ['spitters', ['sausage dog']],
  ['spitter', ['sausage dog']],
]);

function normalizeSearchText(raw: string): string {
  if (!raw) return '';
  return raw.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
}

function stripEntryPrefix(id: string): string {
  const trimmed = id.trim();
  const colonIdx = trimmed.indexOf(':');
  return colonIdx > 0 ? trimmed.slice(colonIdx + 1) : trimmed;
}

const aliasCache = new Map<string, readonly string[]>();
const aliasTextCache = new Map<string, string>();
const EMPTY_ALIASES: readonly string[] = Object.freeze([]);

/**
 * Returns all normalized lowercase external Factorio search aliases (space-delimited)
 * for a Capy-native ID (supporting optional prefixes like `tech:`, `planet:`, `dog:`).
 * Memoized per ID so repeated search keystrokes stay O(1) and allocation-free.
 */
export function getExternalSearchAliases(capyId: string): readonly string[] {
  const bare = normalizeSlug(stripEntryPrefix(capyId));
  if (!bare) return EMPTY_ALIASES;
  const cached = aliasCache.get(bare);
  if (cached !== undefined) return cached;

  const set = new Set<string>();
  const add = (phrase: string) => {
    const norm = normalizeSearchText(phrase);
    if (norm) set.add(norm);
  };

  const extUnderscore = toExternalFactorioUnderscoreId(bare);
  if (extUnderscore && extUnderscore !== bare) {
    add(extUnderscore);
  }

  const speedMatch = CAPY_TIERED_SPEED_RE.exec(bare);
  if (speedMatch) {
    add(`worker robot speed ${speedMatch[1]}`);
    add(`worker robots speed ${speedMatch[1]}`);
    add('robot speed');
  }
  const storageMatch = CAPY_TIERED_STORAGE_RE.exec(bare);
  if (storageMatch) {
    add(`worker robot cargo size ${storageMatch[1]}`);
    add(`worker robots storage ${storageMatch[1]}`);
    add('robot cargo');
  }

  const wikiTitle = CAPY_TO_EXTERNAL_WIKI_TITLE[bare];
  if (wikiTitle) {
    const cleanTitle = wikiTitle.replace(/\s*\(research\)\s*$/i, '').trim();
    if (cleanTitle.includes('#')) {
      const [base, frag] = cleanTitle.split('#');
      if (base) add(base);
      if (frag) add(frag);
    } else if (cleanTitle) {
      add(cleanTitle);
    }
  }

  const extras = CAPY_EXTRA_SEARCH_ALIASES[bare];
  if (extras) {
    for (let i = 0; i < extras.length; i++) {
      add(extras[i]);
    }
  }

  const result = set.size > 0 ? Object.freeze(Array.from(set)) : EMPTY_ALIASES;
  aliasCache.set(bare, result);
  return result;
}

/**
 * Returns a space-joined searchable string of external Factorio aliases (including both
 * spaced and underscored/hyphenated forms) for indexing inside Capypedia or Map Search.
 */
export function getExternalSearchAliasText(capyId: string): string {
  const bare = normalizeSlug(stripEntryPrefix(capyId));
  if (!bare) return '';
  const cached = aliasTextCache.get(bare);
  if (cached !== undefined) return cached;

  const aliases = getExternalSearchAliases(bare);
  if (aliases.length === 0) {
    aliasTextCache.set(bare, '');
    return '';
  }
  const parts: string[] = [];
  for (let i = 0; i < aliases.length; i++) {
    const a = aliases[i];
    parts.push(a);
    if (a.includes(' ')) {
      parts.push(a.replace(/ /g, '_'));
      parts.push(a.replace(/ /g, '-'));
    }
  }
  const joined = parts.join(' ');
  aliasTextCache.set(bare, joined);
  return joined;
}

/**
 * Returns true if the user's raw search query matches any external Factorio alias
 * for the given Capy-native ID (supporting spaces, hyphens, underscores, prefixes,
 * and multi-word token queries like `"personal roboport"` or `"yumako soil"`).
 */
export function matchesExternalSearchAlias(capyId: string, rawQuery: string): boolean {
  const qNorm = normalizeSearchText(rawQuery);
  if (!qNorm) return false;
  const aliases = getExternalSearchAliases(capyId);
  if (aliases.length === 0) return false;

  const tokens = qNorm.includes(' ') ? qNorm.split(' ') : null;
  for (let i = 0; i < aliases.length; i++) {
    const alias = aliases[i];
    if (alias.includes(qNorm)) return true;
    if (tokens) {
      let allMatch = true;
      for (let t = 0; t < tokens.length; t++) {
        if (!alias.includes(tokens[t])) {
          allMatch = false;
          break;
        }
      }
      if (allMatch) return true;
    }
  }
  return false;
}

/**
 * Computes a Capypedia relevance tier for an external Factorio alias match:
 * - `0`: Exact alias match (e.g. `"roboport"` -> `beeport`, `"vulcanus"` -> `lava_world`)
 * - `1`: Alias prefix match (e.g. `"robo"` -> `beeport`, `"kova"` -> `cascade_enrichment_process`)
 * - `2`: Alias word-boundary prefix match (e.g. `"roboport"` -> `personal_beeport_equipment`)
 * - `3`: Alias substring or multi-token match
 * - `-1`: No alias match
 */
export function scoreExternalSearchAliasMatch(capyId: string, rawQuery: string): number {
  const qNorm = normalizeSearchText(rawQuery);
  if (!qNorm) return -1;
  const aliases = getExternalSearchAliases(capyId);
  if (aliases.length === 0) return -1;

  let best = 99;
  const tokens = qNorm.includes(' ') ? qNorm.split(' ') : null;
  for (let i = 0; i < aliases.length; i++) {
    const alias = aliases[i];
    if (alias === qNorm) return 0;
    if (alias.startsWith(qNorm)) {
      if (best > 1) best = 1;
      continue;
    }
    if (best > 2) {
      const words = alias.split(' ');
      for (let w = 0; w < words.length; w++) {
        if (words[w].startsWith(qNorm)) {
          best = 2;
          break;
        }
      }
    }
    if (best > 3) {
      if (alias.includes(qNorm)) {
        best = 3;
      } else if (tokens) {
        let allMatch = true;
        for (let t = 0; t < tokens.length; t++) {
          if (!alias.includes(tokens[t])) {
            allMatch = false;
            break;
          }
        }
        if (allMatch) best = 3;
      }
    }
  }
  return best <= 3 ? best : -1;
}

/**
 * Expands a free-text search query into normalized lowercase terms including Capy-native
 * equivalents whenever the user types an original Factorio name or >=3-char prefix
 * (e.g. `"roboport"` -> `["roboport", "beeport"]`, `"vulcanus coal"` -> `["vulcanus coal", "lava world coal"]`).
 * Used for Blueprint labels, Train Stop names, Tech summaries, and Capypedia Markdown docs.
 */
export function expandExternalSearchTerms(rawQuery: string): readonly string[] {
  const qNorm = normalizeSearchText(rawQuery);
  if (!qNorm) return EMPTY_ALIASES;

  const out: string[] = [qNorm];
  const seen = new Set<string>([qNorm]);
  const pushTerm = (term: string) => {
    const t = normalizeSearchText(term);
    if (t && !seen.has(t)) {
      seen.add(t);
      out.push(t);
    }
  };

  for (let i = 0; i < EXTERNAL_TO_CAPY_SEARCH_EXPANSIONS.length; i++) {
    const [extPhrase, capyTargets] = EXTERNAL_TO_CAPY_SEARCH_EXPANSIONS[i];
    if (qNorm === extPhrase) {
      for (let j = 0; j < capyTargets.length; j++) pushTerm(capyTargets[j]);
    } else if (qNorm.includes(extPhrase)) {
      const idx = qNorm.indexOf(extPhrase);
      const before = idx > 0 ? qNorm[idx - 1] : ' ';
      const after = idx + extPhrase.length < qNorm.length ? qNorm[idx + extPhrase.length] : ' ';
      if (before === ' ' && after === ' ') {
        for (let j = 0; j < capyTargets.length; j++) {
          pushTerm(qNorm.replace(extPhrase, capyTargets[j]));
        }
      }
    } else if (qNorm.length >= 3 && extPhrase.startsWith(qNorm)) {
      for (let j = 0; j < capyTargets.length; j++) pushTerm(capyTargets[j]);
    }
  }

  return out;
}

/**
 * Normalizes a free-text haystack (`_`/`-` -> spaces, lowercase) and checks whether
 * any term from `expandExternalSearchTerms(query)` matches it.
 */
export function matchesExpandedSearchTerms(
  haystack: string | undefined | null,
  expandedTerms: readonly string[]
): boolean {
  if (!haystack || expandedTerms.length === 0) return false;
  const hNorm = normalizeSearchText(haystack);
  if (!hNorm) return false;
  for (let i = 0; i < expandedTerms.length; i++) {
    if (hNorm.includes(expandedTerms[i])) return true;
  }
  return false;
}



