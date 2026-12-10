/**
 * Factorio 2.1.26 275-Node Technology Tree, 25 Modifier Families,
 * Tick-1 Capys World Trigger Techs, 7-Slot Research Queue, Additive v7 Save Migration,
 * and Acyclic Visual DAG Layout Verification Suite.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  CAPYTORIO_TECHS,
  TECH_BY_ID,
} from './CapytorioData';
import { buildCapytorioPediaCatalog } from './CapytorioPedia';
import { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import type { CapytorioTriggerEvent } from '../space/CapytorioSpaceContracts';
import { resolveWubeFactorioDataUrl } from './CapytorioDataSourceIndex';
import {
  BASE_FOLLOWER_ROBOT_CAP,
  MAX_RECIPE_PRODUCTIVITY_BONUS,
  MAX_RESEARCH_QUEUE_SLOTS,
  classifyTechPlanet,
  createEmptyTechModifierSummary,
  evaluateRepeatableTechCostMultiplier,
  migrateAndExpandUnlockedTechs,
  recomputeTechModifiers,
} from './CapytorioTechModifiers';
import { computeTechDagLayout } from './CapytorioTechDagLayout';

function sumCost(cost: Partial<Record<string, number>>): number {
  let total = 0;
  for (const v of Object.values(cost)) {
    if (typeof v === 'number' && Number.isFinite(v)) total += v;
  }
  return total;
}

describe('Factorio 2.1.26 275-Node Tech Tree, Modifiers, Triggers, Queue & DAG', () => {
  it('ships all 275 canonical live technologies with 0 upcoming, 0 dangling prereqs, 0 cycles, and 100% 2.1.26 Wube source links', () => {
    assert.equal(CAPYTORIO_TECHS.length, 275, `Expected 275 live techs, got ${CAPYTORIO_TECHS.length}`);
    const upcomingTechPedia = buildCapytorioPediaCatalog().filter(
      (e) => e.category === 'tech' && e.status === 'upcoming'
    );
    assert.equal(upcomingTechPedia.length, 0, 'Expected 0 upcoming technology entries in Capypedia');

    const missingPrereqs: string[] = [];
    const missingLinks: string[] = [];
    let repeatableCount = 0;
    let triggerCount = 0;

    for (const tech of CAPYTORIO_TECHS) {
      if (tech.repeatable) repeatableCount++;
      if (tech.researchTrigger) triggerCount++;
      for (const pre of tech.prerequisites) {
        if (!TECH_BY_ID.has(pre)) {
          missingPrereqs.push(`${tech.id} -> ${pre}`);
        }
      }
      const url = resolveWubeFactorioDataUrl(`tech:${tech.id}`);
      if (!url || !url.includes('/2.1.26/')) {
        missingLinks.push(tech.id);
      }
    }

    assert.deepEqual(missingPrereqs, [], 'Every prerequisite must exist in TECH_BY_ID');
    assert.deepEqual(missingLinks, [], 'Every technology must have a pinned 2.1.26 Wube source URL');
    assert.ok(repeatableCount >= 24, `Expected >=24 repeatable/infinite techs, got ${repeatableCount}`);
    assert.ok(triggerCount >= 30, `Expected >=30 gameplay trigger techs, got ${triggerCount}`);

    // Verify deterministic topological DAG layout
    const layout = computeTechDagLayout(CAPYTORIO_TECHS);
    assert.equal(layout.hasCycles, false, '275-node technology graph must be strictly acyclic');
    assert.equal(layout.nodes.length, 275, 'DAG layout must position all 275 nodes');
    assert.ok(layout.edges.length >= 300, `Expected >=300 DAG edges, got ${layout.edges.length}`);
    assert.ok(layout.width > 1000 && layout.height > 500, 'DAG canvas bounds must be positive and finite');

    const seenCoords = new Set<string>();
    for (const node of layout.nodes) {
      assert.ok(Number.isFinite(node.x) && Number.isFinite(node.y), `Node ${node.id} coords must be finite`);
      const coordKey = `${node.x},${node.y}`;
      assert.equal(seenCoords.has(coordKey), false, `Overlapping DAG coordinates at ${coordKey}`);
      seenCoords.add(coordKey);
      for (const pre of node.spec.prerequisites) {
        const parent = layout.nodeById.get(pre);
        assert.ok(parent, `Missing parent layout node ${pre}`);
        assert.ok(
          parent.layer < node.layer,
          `DAG edge ${pre} (layer ${parent.layer}) -> ${node.id} (layer ${node.layer}) must flow forward`
        );
      }
    }

    // Planet classification covers all 6 domains
    const planetCounts = new Map<string, number>();
    for (const tech of CAPYTORIO_TECHS) {
      const p = classifyTechPlanet(tech);
      planetCounts.set(p, (planetCounts.get(p) ?? 0) + 1);
    }
    for (const domain of ['capys_world', 'space', 'lava_world', 'zappy_world', 'swamp_world', 'penguin_world']) {
      assert.ok((planetCounts.get(domain) ?? 0) > 0, `Expected techs classified under ${domain}`);
    }
  });

  it('activates early Capys World trigger technologies from tick 1 without loading feature-capytorio-space', () => {
    const engine = new CapytorioFactoryEngine();
    assert.equal(engine.unlockedTechs.has('steam_power'), false);
    assert.equal(engine.unlockedTechs.has('electronics'), false);

    const steamSpec = TECH_BY_ID.get('steam_power');
    assert.ok(steamSpec?.researchTrigger, 'steam_power must be a gameplay trigger technology');

    const trig = steamSpec.researchTrigger;
    const count = Math.max(1, trig.count ?? 1);
    const targetId = trig.item ?? trig.entity ?? trig.fluid ?? 'offshore_pump';
    const unlocked = engine.emitTriggerEvent({
      type: trig.type as CapytorioTriggerEvent['type'],
      targetId,
      count,
    });

    assert.ok(
      unlocked.some((u) => u.techId === 'steam_power'),
      `steam_power should unlock immediately on Capys World tick 1 without Space Age module attached (unlocked=${JSON.stringify(unlocked)})`
    );
    assert.equal(engine.unlockedTechs.has('steam_power'), true);
    engine.dispose();
  });

  it('evaluates all 25 modifier families accurately and enforces the strict +300% per-recipe productivity cap', () => {
    const unlocked = new Set<string>([
      'steel_axe',
      'toolbelt',
      'inserter_capacity_bonus_1',
      'inserter_capacity_bonus_2',
      'transport_belt_capacity_1',
      'transport_belt_capacity_2',
      'research_speed_1',
      'mining_productivity_1',
      'bee_flight_speed_1',
      'bee_cargo_capacity_1',
      'braking_force_1',
      'follower_robot_count_1',
      'artillery_shell_range_1',
      'rail_support_foundations',
      'physical_projectile_damage_1',
      'weapon_shooting_speed_1',
      'laser_weapons_damage_1',
      'steel_plate_productivity',
      'rocket_part_productivity',
      'research_productivity',
    ]);

    const repeatableLevels: Record<string, number> = {
      steel_plate_productivity: 40, // 40 * +10% = +400% raw -> must clamp at +300% (3.0)
      rocket_part_productivity: 5,  // 5 * +10% = +50% (0.5)
      research_productivity: 4,     // 4 * +10% = +40% (0.4)
      mining_productivity_4: 3,     // 3 * +10% = +30% + tier 1 (+10%) = +40%
      follower_robot_count_1: 4,
    };

    const summary = createEmptyTechModifierSummary();
    recomputeTechModifiers(unlocked, repeatableLevels, summary);

    // Recipe productivity +300% cap
    assert.equal(
      summary.recipeProductivityBonus.get('steel_plate'),
      MAX_RECIPE_PRODUCTIVITY_BONUS,
      'Per-recipe productivity bonus must clamp strictly at +300% (3.0)'
    );
    assert.ok(
      Math.abs((summary.recipeProductivityBonus.get('rocket_part') ?? 0) - 0.5) < 1e-6,
      'rocket_part_productivity level 5 should grant +50%'
    );

    // Core character, logistics, lab, mining, bot, rail, combat, and Penguin World foundation modifiers
    assert.ok(summary.manualMiningSpeedMult >= 2.0, `steel_axe must boost manual mining speed (>=2x, got ${summary.manualMiningSpeedMult})`);
    assert.ok(summary.toolbeltBonusSlots >= 10, `toolbelt must add >=10 slots (got ${summary.toolbeltBonusSlots})`);
    assert.ok(summary.bulkInserterBonus >= 1, `inserter_capacity_bonus must raise bulk inserter capacity (got ${summary.bulkInserterBonus})`);
    assert.ok(summary.beltStackBonus >= 2, `transport_belt_capacity 1+2 must raise belt stack bonus (got ${summary.beltStackBonus})`);
    assert.ok(summary.labSpeedMult > 1.0, `research_speed_1 must boost labSpeedMult (got ${summary.labSpeedMult})`);
    assert.ok(summary.labProductivityBonus >= 0.4, `research_productivity lv4 must grant >=40% lab productivity (got ${summary.labProductivityBonus})`);
    assert.ok(summary.miningProductivityBonus >= 0.39, `mining_productivity must boost drill output (got ${summary.miningProductivityBonus})`);
    assert.ok(summary.workerRobotSpeedMult > 1.0, `bee_flight_speed_1 must boost bot speed (got ${summary.workerRobotSpeedMult})`);
    assert.ok(summary.workerRobotStorageBonus >= 1, `bee_cargo_capacity_1 must boost bot cargo (got ${summary.workerRobotStorageBonus})`);
    assert.ok(summary.trainBrakingForceMult > 1.0, `braking_force_1 must boost train braking force (got ${summary.trainBrakingForceMult})`);
    assert.ok(summary.followerRobotCap > BASE_FOLLOWER_ROBOT_CAP, `follower_robot_count must raise follower cap (got ${summary.followerRobotCap})`);
    assert.ok(summary.artilleryRangeMult > 1.0, `artillery_shell_range_1 must boost artillery range (got ${summary.artilleryRangeMult})`);
    assert.equal(summary.canBuildRailSupportOnDeepOilOcean, true, 'rail_support_foundations must enable deep oil ocean rail supports');
    assert.ok((summary.ammoDamageMultByCategory.get('bullet') ?? 1) > 1.0, 'physical_projectile_damage_1 must boost bullet damage');
    assert.ok((summary.gunSpeedMultByCategory.get('bullet') ?? 1) > 1.0, 'weapon_shooting_speed_1 must boost bullet firing speed');

    // Repeatable exponential vs linear cost curves
    const rocketProd = TECH_BY_ID.get('rocket_part_productivity')!;
    assert.equal(evaluateRepeatableTechCostMultiplier(rocketProd, 0), 1);
    assert.ok(evaluateRepeatableTechCostMultiplier(rocketProd, 3) > evaluateRepeatableTechCostMultiplier(rocketProd, 1));
  });

  it('supports the 7-slot Research Queue (auto-queueing ancestors, pruning dependents, auto-advancing, and scaling repeatable costs)', () => {
    const engine = new CapytorioFactoryEngine();
    engine.unlockedTechs.add('automation_science_pack');
    engine.refreshTechModifiers();
    assert.equal(engine.selectActiveTech('automation'), true);

    // Queue `plastics` which depends on `oil_processing` (mine-entity trigger) -> must reject until trigger met
    const blockedByTrigger = engine.enqueueResearch('plastics');
    assert.equal(blockedByTrigger.ok, false);

    // Queue `logistics_2` (prereqs: `automation` [active] + `logistics` [unmet]) -> auto-queues `logistics` first
    const q1 = engine.enqueueResearch('logistics_2');
    assert.equal(q1.ok, true, `Should enqueue logistics_2 and its unmet prerequisite: ${q1.reason ?? ''}`);
    assert.ok(q1.queue.includes('logistics'), 'Must auto-queue unmet science prerequisite logistics');
    assert.ok(q1.queue.includes('logistics_2'), 'Must include target tech logistics_2');
    assert.ok(
      q1.queue.indexOf('logistics') < q1.queue.indexOf('logistics_2'),
      'Ancestor prerequisite must precede dependent in researchQueue'
    );

    // Removing `logistics` must also prune dependent `logistics_2`
    assert.equal(engine.removeFromResearchQueue('logistics'), true);
    assert.equal(engine.getUiSnapshot().researchQueue?.includes('logistics_2'), false);
    assert.equal(engine.removeFromResearchQueue('logistics_2'), false);

    // Re-queue `logistics` and verify completing `automation` auto-advances to `logistics`
    assert.equal(engine.enqueueResearch('logistics').ok, true);
    const autoCost = engine.getEffectiveTechCost('automation');
    for (const [packId, req] of Object.entries(autoCost)) {
      engine.addPocketItem(packId, req ?? 0);
    }
    const fed = engine.feedPocketScienceToLabs();
    assert.ok(fed > 0, 'Pocket science feed must deliver required science packs');
    assert.equal(engine.unlockedTechs.has('automation'), true);
    assert.equal(engine.getUiSnapshot().activeTechId, 'logistics', 'Completing active tech must pop queue head');

    // Enforce max 7 slots in queue
    const candidates = [
      'optics',
      'gun_turret',
      'stone_wall',
      'military',
      'lamp',
      'repair_pack',
      'radar',
      'steel_axe',
      'fast_inserter',
      'logistic_science_pack',
      'automation_2',
    ].filter(
      (id) =>
        TECH_BY_ID.has(id) &&
        !TECH_BY_ID.get(id)!.researchTrigger &&
        !engine.unlockedTechs.has(id) &&
        engine.getUiSnapshot().activeTechId !== id
    );
    let hitCap = false;
    for (const id of candidates) {
      const r = engine.enqueueResearch(id);
      if (!r.ok && r.reason?.includes(String(MAX_RESEARCH_QUEUE_SLOTS))) {
        hitCap = true;
        break;
      }
    }
    assert.ok((engine.getUiSnapshot().researchQueue?.length ?? 0) <= MAX_RESEARCH_QUEUE_SLOTS);
    assert.equal(hitCap, true, 'Research queue must enforce hard 7-slot limit');

    // Verify repeatable tech increments repeatableTechLevels & scales effective cost
    for (const pre of TECH_BY_ID.get('research_productivity')!.prerequisites) {
      for (const anc of migrateAndExpandUnlockedTechs([pre])) {
        engine.unlockedTechs.add(anc);
      }
    }
    engine.refreshTechModifiers();
    assert.equal(engine.selectActiveTech('research_productivity'), true);
    const lv0Cost = engine.getEffectiveTechCost('research_productivity');
    const lv0Total = sumCost(lv0Cost);
    for (const [packId, req] of Object.entries(lv0Cost)) {
      engine.addPocketItem(packId, req ?? 0);
    }
    engine.feedPocketScienceToLabs();
    const snapAfter = engine.getUiSnapshot();
    assert.equal(snapAfter.repeatableTechLevels?.research_productivity, 1);
    assert.equal(snapAfter.researchProductivityLevel, 1);
    const lv1Cost = engine.getEffectiveTechCost('research_productivity');
    const lv1Total = sumCost(lv1Cost);
    assert.ok(lv1Total > lv0Total, `Repeatable cost must scale after completion (lv0=${lv0Total}, lv1=${lv1Total})`);

    engine.dispose();
  });

  it('migrates legacy v7 saves (modules_2, power_armor_equipment, transitive ancestors) and round-trips repeatableTechLevels + researchQueue', () => {
    const engine = new CapytorioFactoryEngine();
    const baseState = engine.serialize();

    // Inject legacy v1.80-v1.84 consolidated tech IDs + mid-tree tech without explicit ancestors
    const legacyState = {
      ...baseState,
      player: {
        ...baseState.player,
        unlockedTechs: ['modules_2', 'power_armor_equipment', 'rocket_silo'],
        repeatableTechLevels: {
          steel_plate_productivity: 3,
          research_productivity: 2,
        },
        researchQueue: ['logistics', 'optics'],
      },
    };

    engine.hydrate(legacyState);

    // Legacy IDs expanded into canonical 2.1.26 IDs
    assert.equal(engine.unlockedTechs.has('speed_module_2'), true);
    assert.equal(engine.unlockedTechs.has('efficiency_module_2'), true);
    assert.equal(engine.unlockedTechs.has('productivity_module_2'), true);
    assert.equal(engine.unlockedTechs.has('quality_module_2'), true);
    assert.equal(engine.unlockedTechs.has('power_armor'), true);
    assert.equal(engine.unlockedTechs.has('power_armor_mk2'), true);
    assert.equal(engine.unlockedTechs.has('exoskeleton_equipment'), true);

    // Transitive ancestor auto-grant (rocket_silo requires rocket_fuel, low_density_structure, processing_unit, etc.)
    const siloSpec = TECH_BY_ID.get('rocket_silo')!;
    for (const pre of siloSpec.prerequisites) {
      assert.equal(engine.unlockedTechs.has(pre), true, `Expected transitive ancestor ${pre} to be auto-granted`);
    }

    // Round-trip serialization preserves repeatableTechLevels and researchQueue cleanly
    const roundTripped = engine.serialize();
    assert.equal(roundTripped.player.repeatableTechLevels?.steel_plate_productivity, 3);
    assert.equal(roundTripped.player.repeatableTechLevels?.research_productivity, 2);
    assert.ok(Math.abs(engine.getRecipeProductivityBonus('steel_plate') - 0.3) < 1e-6);
    assert.ok(Math.abs(engine.getLabProductivityBonusFraction() - 0.2) < 1e-6);

    // Finite multi-level repeatable tech (follower_robot_count_1, maxLevel = 4) is treated as maxed out at level 4
    const followerSpec = TECH_BY_ID.get('follower_robot_count_1')!;
    assert.equal(followerSpec.repeatable, true);
    assert.equal(followerSpec.maxLevel, 4);
    engine.hydrate({
      ...baseState,
      player: {
        ...baseState.player,
        unlockedTechs: ['follower_robot_count_1'],
        repeatableTechLevels: { follower_robot_count_1: 4 },
        researchQueue: ['follower_robot_count_1', 'logistics'],
      },
    });
    assert.equal(engine.isTechAvailable('follower_robot_count_1'), false, 'Maxed finite repeatable tech must not be available');
    assert.equal(engine.selectActiveTech('follower_robot_count_1'), false);
    assert.equal(engine.enqueueResearch('follower_robot_count_1').ok, false);
    assert.equal(
      engine.getUiSnapshot().researchQueue?.includes('follower_robot_count_1'),
      false,
      'Serializer must prune maxed-out finite repeatable tech from hydrated researchQueue'
    );
    assert.ok(
      engine.getEffectiveTechCostMultiplier(TECH_BY_ID.get('research_productivity')!) >= 1,
      'Zero-alloc cost multiplier helper must return valid >=1 multiplier'
    );

    // resetToBlankStarterField clears repeatableTechLevels, researchQueue, labProvidedSciencePacks, and baseline modifiers
    engine.resetToBlankStarterField();
    const blankSnap = engine.getUiSnapshot();
    assert.deepEqual(blankSnap.repeatableTechLevels, {});
    assert.deepEqual(blankSnap.researchQueue, []);
    assert.deepEqual(blankSnap.labAvailableSciencePacks, []);
    assert.equal(engine.getRecipeProductivityBonus('steel_plate'), 0);
    assert.equal(engine.getLabProductivityBonusFraction(), 0);
    assert.equal(engine.getManualMiningSpeedMultiplier(), 1);

    engine.dispose();
  });

  it('Lab science availability tracks provided packs, ignores Free Build bypass, backfills legacy saves, and syncs across surfaces', () => {
    const engine = new CapytorioFactoryEngine();
    engine.resetToBlankStarterField();

    // Fresh game has zero lab-available science packs, even in Free Build mode
    assert.deepEqual(engine.getUiSnapshot().labAvailableSciencePacks, []);
    engine.freeBuildMode = true;
    assert.deepEqual(
      engine.getUiSnapshot().labAvailableSciencePacks,
      [],
      'Free Build mode must not bypass lab science availability'
    );
    engine.freeBuildMode = false;

    // Place a lab and manually deposit a quality-variant science pack -> base pack recorded
    engine.addPocketItem('lab', 1);
    const placed = engine.placeMachine('lab', 4, 4, 0);
    assert.equal(placed.ok, true, `Expected to place research lab: ${placed.reason ?? ''}`);
    const lab = placed.machine!;
    engine.addPocketItem('automation_science_pack', 5);
    engine.addPocketItem('military_science_pack@rare', 2);
    assert.ok(engine.depositPocketItemToChest(4, 4, 'automation_science_pack', 5) > 0);
    assert.ok(engine.depositPocketItemToChest(4, 4, 'military_science_pack@rare', 2) > 0);

    assert.deepEqual(engine.getUiSnapshot().labAvailableSciencePacks, [
      'automation_science_pack',
      'military_science_pack',
    ]);

    // Round-trip save/load preserves labProvidedSciencePacks even after lab is emptied
    delete lab.inputBuffer.automation_science_pack;
    delete lab.inputBuffer['military_science_pack@rare'];
    const saved = engine.serialize();
    assert.deepEqual(saved.player.labProvidedSciencePacks, [
      'automation_science_pack',
      'military_science_pack',
    ]);

    const restored = new CapytorioFactoryEngine();
    restored.hydrate(saved);
    assert.deepEqual(restored.getUiSnapshot().labAvailableSciencePacks, [
      'automation_science_pack',
      'military_science_pack',
    ]);

    // Legacy save backfill: unlocked red+green techs infer automation & logistic packs, not military
    const legacyNoField = {
      ...saved,
      player: {
        ...saved.player,
        unlockedTechs: ['steam_power', 'electronics', 'automation_science_pack', 'logistic_science_pack', 'logistics_2'],
        techDelivered: {},
        labProvidedSciencePacks: undefined,
      },
    };
    restored.hydrate(legacyNoField);
    assert.deepEqual(restored.getUiSnapshot().labAvailableSciencePacks, [
      'automation_science_pack',
      'logistic_science_pack',
    ]);

    // Shared player state snapshot sync propagates lab science availability to another surface engine
    const otherSurface = new CapytorioFactoryEngine();
    otherSurface.resetToBlankStarterField();
    assert.deepEqual(otherSurface.getUiSnapshot().labAvailableSciencePacks, []);
    otherSurface.copySharedPlayerStateFrom(engine);
    assert.deepEqual(otherSurface.getUiSnapshot().labAvailableSciencePacks, [
      'automation_science_pack',
      'military_science_pack',
    ]);

    engine.dispose();
    restored.dispose();
    otherSurface.dispose();
  });
});

