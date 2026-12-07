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

