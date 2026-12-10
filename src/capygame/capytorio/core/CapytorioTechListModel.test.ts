import test from 'node:test';
import assert from 'node:assert/strict';
import { CAPYTORIO_TECHS, TECH_BY_ID } from './CapytorioData';
import {
  CAPYTORIO_SCIENCE_PACK_ORDER,
  classifyCapytorioTechs,
  filterAndSortCapytorioTechs,
  getVisibleScienceFilterPacks,
} from './CapytorioTechListModel';

test('Smart default sort places Active -> Queued -> Ready -> Need Sci -> Locked -> Done', () => {
  const automationSci = TECH_BY_ID.get('automation_science_pack')!;
  const logisticSci = TECH_BY_ID.get('logistic_science_pack')!;
  const militarySci = TECH_BY_ID.get('military_science_pack')!;

  // Unlock red, green, and military science pack techs + prereqs for a military tech
  const unlocked = new Set<string>([
    'steam_power',
    'electronics',
    'automation_science_pack',
    'logistic_science_pack',
    'military',
    'military_2',
    'stone_wall',
    'gun_turret',
    'military_science_pack',
    'automation',
    'logistics',
  ]);
  for (const p of [...automationSci.prerequisites, ...logisticSci.prerequisites, ...militarySci.prerequisites]) {
    unlocked.add(p);
  }

  // Find a tech that requires military_science_pack whose prereqs are all unlocked
  const milNeedSciTech = CAPYTORIO_TECHS.find(
    (t) =>
      !unlocked.has(t.id) &&
      !t.researchTrigger &&
      (t.cost.military_science_pack ?? 0) > 0 &&
      t.prerequisites.every((p) => unlocked.has(p))
  );
  assert.ok(milNeedSciTech, 'Expected a military-science tech with met prerequisites');

  // Find a ready red+green tech whose prereqs are all unlocked and does NOT need military/blue+
  const readyTechs = CAPYTORIO_TECHS.filter(
    (t) =>
      !unlocked.has(t.id) &&
      !t.researchTrigger &&
      Object.keys(t.cost).length > 0 &&
      Object.keys(t.cost).every(
        (k) => k === 'automation_science_pack' || k === 'logistic_science_pack'
      ) &&
      t.prerequisites.every((p) => unlocked.has(p))
  );
  assert.ok(readyTechs.length >= 3, 'Expected at least 3 ready red/green techs');

  const activeTech = readyTechs[0];
  const queuedTechA = readyTechs[1];
  const queuedTechB = readyTechs[2];

  const { items, counts } = classifyCapytorioTechs({
    unlockedTechs: Array.from(unlocked),
    activeTechId: activeTech.id,
    researchQueue: [queuedTechA.id, queuedTechB.id],
    labAvailableSciencePacks: ['automation_science_pack', 'logistic_science_pack'],
  });

  assert.equal(
    counts.ready + counts.need_science + counts.locked + counts.done,
    counts.all,
    'Status counts must partition all 275 techs cleanly'
  );

  const milItem = items.find((i) => i.tech.id === milNeedSciTech.id)!;
  assert.equal(milItem.status, 'need_science');
  assert.deepEqual(milItem.missingSciencePacks, ['military_science_pack']);

  const sorted = filterAndSortCapytorioTechs(items, {
    searchQuery: '',
    statusFilter: 'all',
    sortMode: 'smart',
    selectedSciencePacks: [],
    triggerOnly: false,
  });

  assert.equal(sorted[0].tech.id, activeTech.id, 'Active tech must appear first');
  assert.equal(sorted[1].tech.id, queuedTechA.id, 'Queue #1 must appear second');
  assert.equal(sorted[2].tech.id, queuedTechB.id, 'Queue #2 must appear third');

  const firstReadyIdx = sorted.findIndex((i) => i.status === 'ready');
  const firstNeedSciIdx = sorted.findIndex((i) => i.status === 'need_science');
  const firstLockedIdx = sorted.findIndex((i) => i.status === 'locked');
  const firstDoneIdx = sorted.findIndex((i) => i.status === 'done');

  assert.ok(firstReadyIdx > 2 && firstReadyIdx < firstNeedSciIdx, 'Ready must precede Need Sci');
  assert.ok(firstNeedSciIdx < firstLockedIdx, 'Need Sci must precede Locked');
  assert.ok(firstLockedIdx < firstDoneIdx, 'Locked must precede Done');
  assert.equal(sorted[sorted.length - 1].status, 'done', 'Done techs must sit at the bottom');
});

test('Science pack AND filtering, Trigger mutual exclusivity, and unlocked/supplied chip visibility', () => {
  const unlocked = ['steam_power', 'electronics', 'automation_science_pack', 'logistic_science_pack'];

  // Visible chips should hide unreached science packs (chemical, military, planet packs, etc.)
  const visibleEarly = getVisibleScienceFilterPacks({
    unlockedTechs: unlocked,
    labAvailableSciencePacks: ['automation_science_pack'],
  });
  assert.deepEqual(visibleEarly, ['automation_science_pack', 'logistic_science_pack']);

  // Providing a pack to labs also surfaces its chip even before tech unlock
  const visibleWithSupplied = getVisibleScienceFilterPacks({
    unlockedTechs: unlocked,
    labAvailableSciencePacks: ['automation_science_pack', 'military_science_pack'],
  });
  assert.deepEqual(visibleWithSupplied, [
    'automation_science_pack',
    'logistic_science_pack',
    'military_science_pack',
  ]);

  const { items } = classifyCapytorioTechs({
    unlockedTechs: unlocked,
    activeTechId: null,
    labAvailableSciencePacks: ['automation_science_pack'],
  });

  // Single pack filter: military_science_pack
  const militaryOnly = filterAndSortCapytorioTechs(items, {
    searchQuery: '',
    statusFilter: 'all',
    sortMode: 'smart',
    selectedSciencePacks: ['military_science_pack'],
    triggerOnly: false,
  });
  assert.ok(militaryOnly.length > 0);
  for (const item of militaryOnly) {
    assert.ok((item.tech.cost.military_science_pack ?? 0) > 0);
  }

  // Multi-pack AND filter: military + chemical must require BOTH
  const militaryAndChem = filterAndSortCapytorioTechs(items, {
    searchQuery: '',
    statusFilter: 'all',
    sortMode: 'smart',
    selectedSciencePacks: ['military_science_pack', 'chemical_science_pack'],
    triggerOnly: false,
  });
  assert.ok(militaryAndChem.length > 0 && militaryAndChem.length < militaryOnly.length);
  for (const item of militaryAndChem) {
    assert.ok((item.tech.cost.military_science_pack ?? 0) > 0);
    assert.ok((item.tech.cost.chemical_science_pack ?? 0) > 0);
  }

  // Trigger-only filter returns exclusively trigger technologies
  const triggerFiltered = filterAndSortCapytorioTechs(items, {
    searchQuery: '',
    statusFilter: 'all',
    sortMode: 'smart',
    selectedSciencePacks: [],
    triggerOnly: true,
  });
  assert.ok(triggerFiltered.length > 0);
  for (const item of triggerFiltered) {
    assert.equal(item.isTrigger, true);
  }
});

test('Status filters and cost/name/catalog sort modes order technologies deterministically', () => {
  const { items, counts } = classifyCapytorioTechs({
    unlockedTechs: ['steam_power', 'electronics', 'automation_science_pack'],
    activeTechId: null,
    labAvailableSciencePacks: ['automation_science_pack'],
  });

  const readyOnly = filterAndSortCapytorioTechs(items, {
    searchQuery: '',
    statusFilter: 'ready',
    sortMode: 'smart',
    selectedSciencePacks: [],
    triggerOnly: false,
  });
  assert.equal(readyOnly.length, counts.ready);
  for (const item of readyOnly) {
    assert.equal(item.prereqsMet, true);
    assert.equal(item.missingSciencePacks.length, 0);
  }

  const doneOnly = filterAndSortCapytorioTechs(items, {
    searchQuery: '',
    statusFilter: 'done',
    sortMode: 'smart',
    selectedSciencePacks: [],
    triggerOnly: false,
  });
  assert.equal(doneOnly.length, 3);
  assert.equal(doneOnly.length, counts.done);

  const byCostAsc = filterAndSortCapytorioTechs(items, {
    searchQuery: '',
    statusFilter: 'all',
    sortMode: 'cost_asc',
    selectedSciencePacks: [],
    triggerOnly: false,
  });
  for (let i = 1; i < byCostAsc.length; i++) {
    assert.ok(byCostAsc[i - 1].totalScienceCost <= byCostAsc[i].totalScienceCost);
  }

  const byCostDesc = filterAndSortCapytorioTechs(items, {
    searchQuery: '',
    statusFilter: 'all',
    sortMode: 'cost_desc',
    selectedSciencePacks: [],
    triggerOnly: false,
  });
  for (let i = 1; i < byCostDesc.length; i++) {
    assert.ok(byCostDesc[i - 1].totalScienceCost >= byCostDesc[i].totalScienceCost);
  }

  const byName = filterAndSortCapytorioTechs(items, {
    searchQuery: '',
    statusFilter: 'all',
    sortMode: 'name_asc',
    selectedSciencePacks: [],
    triggerOnly: false,
  });
  assert.equal(byName.length, CAPYTORIO_TECHS.length);
  assert.ok(byName[0].tech.name.localeCompare(byName[byName.length - 1].tech.name) < 0);

  const byCatalog = filterAndSortCapytorioTechs(items, {
    searchQuery: '',
    statusFilter: 'all',
    sortMode: 'catalog',
    selectedSciencePacks: [],
    triggerOnly: false,
  });
  assert.deepEqual(
    byCatalog.map((i) => i.tech.id),
    CAPYTORIO_TECHS.map((t) => t.id)
  );
  assert.equal(CAPYTORIO_SCIENCE_PACK_ORDER.length, 12);
});
