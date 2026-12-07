/**
 * Unified Factorio 2.1.26 Technology Modifier Engine, Repeatable Scaling,
 * Planet Classification, and Additive v7 Legacy Save Migration.
 *
 * Chunk target: `feature-capytorio-catalog` / `worker-capytorio-catalog`
 * so `feature-capytorio-sim` and `worker-capytorio-sim` stay well below 500 KB.
 */

import {
  CAPYTORIO_TECHS,
  TECH_BY_ID,
  type CapytorioTechId,
  type CapytorioTechSpec,
} from './CapytorioData';

/** Factorio 2.1 hard productivity cap (+300%) for per-recipe productivity bonuses. */
export const MAX_RECIPE_PRODUCTIVITY_BONUS = 3.0;
/** Factorio 2.0/2.1 Research Queue capacity. */
export const MAX_RESEARCH_QUEUE_SLOTS = 7;
/** Default follower escort drone cap before follower-robot-count upgrades. */
export const BASE_FOLLOWER_ROBOT_CAP = 15;

export type CapytorioTechPlanetGroup =
  | 'capys_world'
  | 'space'
  | 'lava_world'
  | 'zappy_world'
  | 'swamp_world'
  | 'penguin_world';

/**
 * Legacy consolidated Capytorio tech IDs migrated automatically on v7 save load
 * so existing v1.80-v1.84 saves keep 100% of their unlocked recipes & progression.
 */
export const LEGACY_TECH_MIGRATIONS: Readonly<Record<string, readonly CapytorioTechId[]>> = {
  modules_2: [
    'speed_module_2',
    'efficiency_module_2',
    'productivity_module_2',
    'quality_module_2',
  ],
  power_armor_equipment: [
    'modular_armor',
    'power_armor',
    'power_armor_mk2',
    'solar_panel_equipment',
    'battery_equipment',
    'exoskeleton_equipment',
    'personal_beeport_equipment',
    'energy_shield_equipment',
    'night_vision_equipment',
  ],
};

export interface CapytorioTechModifierSummary {
  recipeProductivityBonus: Map<string, number>;
  miningProductivityBonus: number;
  labSpeedMult: number;
  labProductivityBonus: number;
  craftingSpeedMult: number;
  manualMiningSpeedMult: number;
  beltSpeedMult: number;
  toolbeltBonusSlots: number;
  characterHealthBonus: number;
  inserterStackBonus: number;
  bulkInserterBonus: number;
  beltStackBonus: number;
  workerRobotSpeedMult: number;
  workerRobotStorageBonus: number;
  trainBrakingForceMult: number;
  followerRobotCap: number;
  artilleryRangeMult: number;
  canBuildRailSupportOnDeepOilOcean: boolean;
  ammoDamageMultByCategory: Map<string, number>;
  gunSpeedMultByCategory: Map<string, number>;
  turretAttackMultById: Map<string, number>;
}

export function createEmptyTechModifierSummary(): CapytorioTechModifierSummary {
  return {
    recipeProductivityBonus: new Map<string, number>(),
    miningProductivityBonus: 0,
    labSpeedMult: 1,
    labProductivityBonus: 0,
    craftingSpeedMult: 1,
    manualMiningSpeedMult: 1,
    beltSpeedMult: 1,
    toolbeltBonusSlots: 0,
    characterHealthBonus: 0,
    inserterStackBonus: 0,
    bulkInserterBonus: 0,
    beltStackBonus: 0,
    workerRobotSpeedMult: 1,
    workerRobotStorageBonus: 0,
    trainBrakingForceMult: 1,
    followerRobotCap: BASE_FOLLOWER_ROBOT_CAP,
    artilleryRangeMult: 1,
    canBuildRailSupportOnDeepOilOcean: false,
    ammoDamageMultByCategory: new Map<string, number>(),
    gunSpeedMultByCategory: new Map<string, number>(),
    turretAttackMultById: new Map<string, number>(),
  };
}

/**
 * Expands legacy consolidated Capytorio tech IDs (`modules_2`, `power_armor_equipment`)
 * and auto-grants all transitive ancestor prerequisites for every unlocked tech so
 * older v7 saves never land in a broken DAG state after the 74 -> 275 tech expansion.
 */
export function migrateAndExpandUnlockedTechs(
  rawUnlocked: Iterable<string>
): Set<CapytorioTechId> {
  const result = new Set<CapytorioTechId>();
  const stack: CapytorioTechId[] = [];

  for (const rawId of rawUnlocked) {
    if (typeof rawId !== 'string' || !rawId) continue;
    const migrated = LEGACY_TECH_MIGRATIONS[rawId];
    if (migrated) {
      for (let i = 0; i < migrated.length; i++) {
        const target = migrated[i];
        if (TECH_BY_ID.has(target) && !result.has(target)) {
          result.add(target);
          stack.push(target);
        }
      }
      continue;
    }
    if (TECH_BY_ID.has(rawId) && !result.has(rawId)) {
      result.add(rawId);
      stack.push(rawId);
    }
  }

  // Auto-grant all transitive ancestor prerequisites
  while (stack.length > 0) {
    const cur = stack.pop()!;
    const spec = TECH_BY_ID.get(cur);
    if (!spec) continue;
    for (let i = 0; i < spec.prerequisites.length; i++) {
      const pre = spec.prerequisites[i];
      if (TECH_BY_ID.has(pre) && !result.has(pre)) {
        result.add(pre);
        stack.push(pre);
      }
    }
  }

  return result;
}

/**
 * Returns the cost scaling multiplier for a repeatable/infinite tech at `completedLevels` (0-indexed).
 * Evaluates Factorio 2.1 exponential (`1.5^L`, `2^(L-k)`) and linear (`(L-k)*c`) curves cleanly.
 */
export function evaluateRepeatableTechCostMultiplier(
  tech: CapytorioTechSpec,
  completedLevels: number
): number {
  const lvl = Math.max(0, Math.floor(completedLevels));
  if (lvl === 0) return 1;
  const formula = (tech.countFormula ?? '').replace(/\s+/g, '');
  if (formula.includes('2^')) {
    return Math.min(1024, Math.pow(2, Math.min(10, lvl)));
  }
  if (formula.includes('1.5^')) {
    return Math.min(512, Math.pow(1.5, Math.min(15, lvl)));
  }
  return 1 + lvl;
}

/**
 * Returns true when a technology has no remaining researchable levels
 * (either a non-repeatable tech already unlocked, or a finite multi-level
 * repeatable tech like `follower_robot_count_1` that reached `maxLevel`).
 */
export function isTechMaxedOut(
  tech: CapytorioTechSpec,
  unlockedTechs: ReadonlySet<CapytorioTechId> | readonly CapytorioTechId[],
  repeatableTechLevels?: Readonly<Record<string, number>>
): boolean {
  if (tech.repeatable) {
    return (
      typeof tech.maxLevel === 'number' &&
      (repeatableTechLevels?.[tech.id] ?? 0) >= tech.maxLevel
    );
  }
  return Array.isArray(unlockedTechs)
    ? unlockedTechs.includes(tech.id)
    : (unlockedTechs as ReadonlySet<CapytorioTechId>).has(tech.id);
}

/**
 * Recomputes all 25 Factorio 2.1.26 technology modifier families in-place (zero allocations)
 * from `unlockedTechs` and `repeatableTechLevels`.
 */
export function recomputeTechModifiers(
  unlockedTechs: ReadonlySet<CapytorioTechId>,
  repeatableTechLevels: Readonly<Record<string, number>>,
  out: CapytorioTechModifierSummary
): CapytorioTechModifierSummary {
  out.recipeProductivityBonus.clear();
  out.miningProductivityBonus = 0;
  out.labSpeedMult = 1;
  out.labProductivityBonus = 0;
  out.craftingSpeedMult = 1;
  out.manualMiningSpeedMult = 1;
  out.beltSpeedMult = 1;
  out.toolbeltBonusSlots = 0;
  out.characterHealthBonus = 0;
  out.inserterStackBonus = 0;
  out.bulkInserterBonus = 0;
  out.beltStackBonus = 0;
  out.workerRobotSpeedMult = 1;
  out.workerRobotStorageBonus = 0;
  out.trainBrakingForceMult = 1;
  out.followerRobotCap = BASE_FOLLOWER_ROBOT_CAP;
  out.artilleryRangeMult = 1;
  out.canBuildRailSupportOnDeepOilOcean = false;
  out.ammoDamageMultByCategory.clear();
  out.gunSpeedMultByCategory.clear();
  out.turretAttackMultById.clear();

  for (let i = 0; i < CAPYTORIO_TECHS.length; i++) {
    const tech = CAPYTORIO_TECHS[i];
    const repLvls = Math.max(0, Math.floor(repeatableTechLevels[tech.id] ?? 0));
    const isUnlocked = unlockedTechs.has(tech.id);
    const stacks = tech.repeatable ? Math.max(isUnlocked ? 1 : 0, repLvls) : isUnlocked ? 1 : 0;
    if (stacks <= 0 || !tech.modifiers || tech.modifiers.length === 0) continue;

    for (let m = 0; m < tech.modifiers.length; m++) {
      const mod = tech.modifiers[m];
      const delta = mod.modifier * stacks;
      switch (mod.type) {
        case 'change-recipe-productivity':
          if (mod.recipe) {
            const prev = out.recipeProductivityBonus.get(mod.recipe) ?? 0;
            out.recipeProductivityBonus.set(
              mod.recipe,
              Math.min(MAX_RECIPE_PRODUCTIVITY_BONUS, prev + delta)
            );
          }
          break;
        case 'mining-drill-productivity-bonus':
          out.miningProductivityBonus += delta;
          break;
        case 'laboratory-speed':
          out.labSpeedMult += delta;
          break;
        case 'laboratory-productivity':
          out.labProductivityBonus += delta;
          break;
        case 'crafting-speed-modifier':
          out.craftingSpeedMult += delta;
          break;
        case 'character-mining-speed':
          out.manualMiningSpeedMult += delta;
          break;
        case 'belt-speed-modifier':
          out.beltSpeedMult += delta;
          break;
        case 'character-inventory-slots-bonus':
          out.toolbeltBonusSlots += Math.round(delta);
          break;
        case 'character-health-bonus':
          out.characterHealthBonus += Math.round(delta);
          break;
        case 'inserter-stack-size-bonus':
          out.inserterStackBonus += Math.round(delta);
          break;
        case 'bulk-inserter-capacity-bonus':
          out.bulkInserterBonus += Math.round(delta);
          break;
        case 'belt-stack-size-bonus':
          out.beltStackBonus += Math.round(delta);
          break;
        case 'worker-robot-speed':
          out.workerRobotSpeedMult += delta;
          break;
        case 'worker-robot-storage':
          out.workerRobotStorageBonus += Math.round(delta);
          break;
        case 'train-braking-force-bonus':
          out.trainBrakingForceMult += delta;
          break;
        case 'maximum-following-robots-count':
          out.followerRobotCap += Math.round(delta);
          break;
        case 'artillery-range':
          out.artilleryRangeMult += delta;
          break;
        case 'rail-support-on-deep-oil-ocean':
          if (delta > 0) out.canBuildRailSupportOnDeepOilOcean = true;
          break;
        case 'ammo-damage':
          if (mod.ammoCategory) {
            const prev = out.ammoDamageMultByCategory.get(mod.ammoCategory) ?? 1;
            out.ammoDamageMultByCategory.set(mod.ammoCategory, prev + delta);
          }
          break;
        case 'gun-speed':
          if (mod.ammoCategory) {
            const prev = out.gunSpeedMultByCategory.get(mod.ammoCategory) ?? 1;
            out.gunSpeedMultByCategory.set(mod.ammoCategory, prev + delta);
          }
          break;
        case 'turret-attack':
          if (mod.turretId) {
            const prev = out.turretAttackMultById.get(mod.turretId) ?? 1;
            out.turretAttackMultById.set(mod.turretId, prev + delta);
          }
          break;
        default:
          break;
      }
    }
  }

  return out;
}

/**
 * Classifies any Factorio 2.1.26 technology into its canonical CapySol planet/domain group
 * for the interactive Visual Tech Tree DAG filter tabs.
 */
export function classifyTechPlanet(tech: CapytorioTechSpec): CapytorioTechPlanetGroup {
  const id = tech.id;
  const cost = tech.cost;
  if (
    id.includes('penguin_world') ||
    id.includes('cryogenic') ||
    id.includes('fusion') ||
    id.includes('railgun') ||
    id.includes('lithium') ||
    id.includes('foundation') ||
    id.includes('quantum') ||
    cost.cryogenic_science_pack ||
    cost.promethium_science_pack
  ) {
    return 'penguin_world';
  }
  if (
    id.includes('lava_world') ||
    id.includes('foundry') ||
    id.includes('tungsten') ||
    id.includes('calcite') ||
    id.includes('big_mining_drill') ||
    id.includes('turbo_transport_belt') ||
    id.includes('metallurgic') ||
    cost.metallurgic_science_pack
  ) {
    return 'lava_world';
  }
  if (
    id.includes('zappy_world') ||
    id.includes('holmium') ||
    id.includes('electromagnetic') ||
    id.includes('recycling') ||
    id.includes('scrap') ||
    id.includes('lightning') ||
    id.includes('mech_armor') ||
    id.includes('tesla') ||
    cost.electromagnetic_science_pack
  ) {
    return 'zappy_world';
  }
  if (
    id.includes('swamp_world') ||
    id.includes('yuzu_melon') || id.includes('yuzu_mash') || id.includes('yuzu_soil') ||
    id.includes('lotus_nut') ||
    id.includes('bio_nectar') ||
    id.includes('biochamber') ||
    id.includes('biolab') ||
    id.includes('swamp_pup') ||
    id.includes('spoil') ||
    id.includes('bacteria') ||
    id.includes('captive_sausage_dog') ||
    id.includes('artificial_soil') ||
    id.includes('overgrowth_soil') ||
    id.includes('agricultural') ||
    id.includes('tree_seeding') ||
    id.includes('fish_breeding') ||
    id.includes('carbon_fiber') ||
    id.includes('stack_inserter') ||
    id.includes('rocket_turret') ||
    id.includes('heating_tower') ||
    id.includes('toolbelt_equipment') ||
    id.includes('belt_capacity') ||
    cost.agricultural_science_pack
  ) {
    return 'swamp_world';
  }
  if (
    id.includes('space_platform') ||
    id.includes('asteroid') ||
    id.includes('promethium') ||
    id.includes('research_productivity') ||
    id.includes('solar_system_edge') ||
    id === 'space_science_pack' ||
    id === 'rocket_part_productivity' ||
    id === 'legendary_quality' ||
    cost.space_science_pack
  ) {
    return 'space';
  }
  return 'capys_world';
}

/**
 * Returns the maximum Factorio 2.1 belt stack height (`1`, `2`, or `4`) unlocked by
 * `transport-belt-capacity-1` and `transport-belt-capacity-2`.
 */
export function getUnlockedBeltStackHeight(summary: CapytorioTechModifierSummary): 1 | 2 | 4 {
  if (summary.beltStackBonus >= 2) return 4;
  if (summary.beltStackBonus >= 1) return 2;
  return 1;
}
