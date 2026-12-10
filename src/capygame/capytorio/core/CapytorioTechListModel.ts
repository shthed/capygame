import {
  CAPYTORIO_TECHS,
  extractBaseItemIdFast,
  type CapytorioItemId,
  type CapytorioResearchTrigger,
  type CapytorioTechId,
  type CapytorioTechSpec,
} from './CapytorioData';
import {
  expandExternalSearchTerms,
  matchesExpandedSearchTerms,
  matchesExternalSearchAlias,
} from './CapytorioExternalIdCodec';
import { isTechMaxedOut } from './CapytorioTechModifiers';

/** Canonical progression order for all 12 Factorio / Space Age science packs. */
export const CAPYTORIO_SCIENCE_PACK_ORDER: readonly CapytorioItemId[] = [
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
];

const SCIENCE_PACK_TIER_INDEX: ReadonlyMap<string, number> = new Map(
  CAPYTORIO_SCIENCE_PACK_ORDER.map((id, idx) => [id, idx + 1])
);

export function isCapytorioSciencePackId(itemId: string): boolean {
  return SCIENCE_PACK_TIER_INDEX.has(extractBaseItemIdFast(itemId));
}

export function getCapytorioSciencePackTier(itemId: string): number {
  return SCIENCE_PACK_TIER_INDEX.get(extractBaseItemIdFast(itemId)) ?? 99;
}

export function sortSciencePackIdsCanonical(packs: Iterable<string>): CapytorioItemId[] {
  const unique = new Set<CapytorioItemId>();
  for (const raw of packs) {
    const base = extractBaseItemIdFast(raw);
    if (SCIENCE_PACK_TIER_INDEX.has(base)) {
      unique.add(base);
    }
  }
  return Array.from(unique).sort(
    (a, b) => getCapytorioSciencePackTier(a) - getCapytorioSciencePackTier(b)
  );
}

export function describeResearchTrigger(trigger: CapytorioResearchTrigger): string {
  const count = Math.max(1, Math.floor(trigger.count ?? 1));
  const label = (raw?: string) =>
    raw ? raw.replace(/[_-]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : 'target';
  switch (trigger.type) {
    case 'craft-item':
      return `Craft ${count} ${label(trigger.item)}`;
    case 'build-entity':
      return count > 1
        ? `Build ${count} ${label(trigger.entity)}`
        : `Build ${label(trigger.entity)}`;
    case 'mine-entity':
      return `Mine ${count} ${label(trigger.entity)}`;
    case 'craft-fluid':
      return `Craft ${count} ${label(trigger.fluid)}`;
    case 'capture-spawner':
      return `Capture ${label(trigger.entity || 'spawner')}`;
    case 'send-item-to-orbit':
      return `Send ${count} ${label(trigger.item)} to orbit`;
    case 'create-space-platform':
      return 'Launch Space platform starter pack';
    default:
      return `${label(trigger.type)} (${count})`;
  }
}

export type CapytorioTechListStatus =
  | 'active'
  | 'queued'
  | 'ready'
  | 'need_science'
  | 'locked'
  | 'done';

export type CapytorioTechStatusFilter = 'all' | 'ready' | 'need_science' | 'locked' | 'done';

export type CapytorioTechSortMode =
  | 'smart'
  | 'cost_asc'
  | 'cost_desc'
  | 'name_asc'
  | 'catalog';

export interface CapytorioClassifiedTech {
  tech: CapytorioTechSpec;
  catalogIndex: number;
  status: CapytorioTechListStatus;
  completed: boolean;
  isMaxed: boolean;
  isActive: boolean;
  queueIndex: number;
  prereqsMet: boolean;
  isTrigger: boolean;
  missingSciencePacks: CapytorioItemId[];
  maxScienceTier: number;
  totalScienceCost: number;
}

export interface CapytorioTechStatusCounts {
  all: number;
  ready: number;
  need_science: number;
  locked: number;
  done: number;
}

export interface ClassifyCapytorioTechsInput {
  techs?: readonly CapytorioTechSpec[];
  unlockedTechs: readonly CapytorioTechId[];
  activeTechId: CapytorioTechId | null;
  researchQueue?: readonly CapytorioTechId[];
  repeatableTechLevels?: Readonly<Record<string, number>>;
  labAvailableSciencePacks?: readonly CapytorioItemId[];
}

export function matchesTechStatusFilter(
  item: CapytorioClassifiedTech,
  statusFilter: CapytorioTechStatusFilter
): boolean {
  if (statusFilter === 'all') return true;
  if (statusFilter === 'done') return item.status === 'done';
  if (item.status === 'done') return false;
  if (statusFilter === 'locked') {
    return item.status === 'locked' || !item.prereqsMet;
  }
  if (statusFilter === 'need_science') {
    return (
      item.status === 'need_science' ||
      (item.prereqsMet && !item.isTrigger && item.missingSciencePacks.length > 0)
    );
  }
  // 'ready'
  return (
    item.status === 'ready' ||
    ((item.status === 'active' || item.status === 'queued') &&
      item.prereqsMet &&
      (item.isTrigger || item.missingSciencePacks.length === 0))
  );
}

export function classifyCapytorioTechs(input: ClassifyCapytorioTechsInput): {
  items: CapytorioClassifiedTech[];
  counts: CapytorioTechStatusCounts;
} {
  const techs = input.techs ?? CAPYTORIO_TECHS;
  const unlockedSet = new Set<CapytorioTechId>(input.unlockedTechs);
  const queueIndexById = new Map<CapytorioTechId, number>();
  const queue = input.researchQueue ?? [];
  for (let i = 0; i < queue.length; i++) {
    if (!queueIndexById.has(queue[i])) {
      queueIndexById.set(queue[i], i);
    }
  }
  const repLevels = input.repeatableTechLevels ?? {};
  const labSciSet = new Set<string>();
  const rawLabPacks = input.labAvailableSciencePacks ?? [];
  for (let i = 0; i < rawLabPacks.length; i++) {
    labSciSet.add(extractBaseItemIdFast(rawLabPacks[i]));
  }

  const items: CapytorioClassifiedTech[] = [];
  const counts: CapytorioTechStatusCounts = {
    all: techs.length,
    ready: 0,
    need_science: 0,
    locked: 0,
    done: 0,
  };

  for (let i = 0; i < techs.length; i++) {
    const tech = techs[i];
    const completed = unlockedSet.has(tech.id);
    const isMaxed = isTechMaxedOut(tech, unlockedSet, repLevels);
    const isActive = input.activeTechId === tech.id;
    const queueIndex = queueIndexById.get(tech.id) ?? -1;
    const isQueued = queueIndex >= 0;
    const prereqsMet = tech.prerequisites.every((p) => unlockedSet.has(p));
    const isTrigger = Boolean(tech.researchTrigger);

    const missingSciencePacks: CapytorioItemId[] = [];
    let maxScienceTier = 0;
    let totalScienceCost = 0;
    if (!isTrigger) {
      for (const [rawPackId, rawAmt] of Object.entries(tech.cost)) {
        const amt = typeof rawAmt === 'number' && Number.isFinite(rawAmt) ? rawAmt : 0;
        if (amt <= 0) continue;
        totalScienceCost += amt;
        const basePackId = extractBaseItemIdFast(rawPackId);
        const tier = getCapytorioSciencePackTier(basePackId);
        if (tier > maxScienceTier) maxScienceTier = tier;
        if (!labSciSet.has(basePackId)) {
          missingSciencePacks.push(basePackId);
        }
      }
      if (missingSciencePacks.length > 1) {
        missingSciencePacks.sort(
          (a, b) => getCapytorioSciencePackTier(a) - getCapytorioSciencePackTier(b)
        );
      }
    }

    let status: CapytorioTechListStatus;
    if (isActive) {
      status = 'active';
    } else if (isQueued) {
      status = 'queued';
    } else if (isMaxed) {
      status = 'done';
    } else if (!prereqsMet) {
      status = 'locked';
    } else if (!isTrigger && missingSciencePacks.length > 0) {
      status = 'need_science';
    } else {
      status = 'ready';
    }

    const classified: CapytorioClassifiedTech = {
      tech,
      catalogIndex: i,
      status,
      completed,
      isMaxed,
      isActive,
      queueIndex,
      prereqsMet,
      isTrigger,
      missingSciencePacks,
      maxScienceTier,
      totalScienceCost,
    };
    items.push(classified);

    if (matchesTechStatusFilter(classified, 'done')) counts.done++;
    else if (matchesTechStatusFilter(classified, 'locked')) counts.locked++;
    else if (matchesTechStatusFilter(classified, 'need_science')) counts.need_science++;
    else counts.ready++;
  }

  return { items, counts };
}

/**
 * Returns science pack IDs visible in the top filter bar (canonical tier order):
 * includes only packs whose tech is unlocked, packs already provided to labs,
 * or packs currently selected by the user.
 */
export function getVisibleScienceFilterPacks(input: {
  unlockedTechs: readonly CapytorioTechId[];
  labAvailableSciencePacks?: readonly CapytorioItemId[];
  selectedSciencePacks?: ReadonlySet<CapytorioItemId> | readonly CapytorioItemId[];
}): CapytorioItemId[] {
  const unlockedSet = new Set<string>(input.unlockedTechs);
  const labSet = new Set<string>();
  const rawLab = input.labAvailableSciencePacks ?? [];
  for (let i = 0; i < rawLab.length; i++) {
    labSet.add(extractBaseItemIdFast(rawLab[i]));
  }
  const selectedSet = new Set<string>();
  if (input.selectedSciencePacks) {
    for (const id of input.selectedSciencePacks) {
      selectedSet.add(extractBaseItemIdFast(id));
    }
  }

  const visible: CapytorioItemId[] = [];
  for (let i = 0; i < CAPYTORIO_SCIENCE_PACK_ORDER.length; i++) {
    const packId = CAPYTORIO_SCIENCE_PACK_ORDER[i];
    if (unlockedSet.has(packId) || labSet.has(packId) || selectedSet.has(packId)) {
      visible.push(packId);
    }
  }
  return visible;
}

export function matchesTechSearchQuery(tech: CapytorioTechSpec, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const trigStr = tech.researchTrigger
    ? describeResearchTrigger(tech.researchTrigger).toLowerCase()
    : '';
  if (
    tech.name.toLowerCase().includes(q) ||
    tech.id.toLowerCase().includes(q) ||
    tech.effectSummary.toLowerCase().includes(q) ||
    trigStr.includes(q) ||
    matchesExternalSearchAlias(tech.id, q)
  ) {
    return true;
  }
  if (tech.unlocksSpaceLocations) {
    for (let i = 0; i < tech.unlocksSpaceLocations.length; i++) {
      if (matchesExternalSearchAlias(tech.unlocksSpaceLocations[i], q)) return true;
    }
  }
  if (
    (tech.researchTrigger?.item && matchesExternalSearchAlias(tech.researchTrigger.item, q)) ||
    (tech.researchTrigger?.entity && matchesExternalSearchAlias(tech.researchTrigger.entity, q))
  ) {
    return true;
  }
  const expandedTerms = expandExternalSearchTerms(q);
  return (
    expandedTerms.length > 1 &&
    (matchesExpandedSearchTerms(tech.name, expandedTerms) ||
      matchesExpandedSearchTerms(tech.subtitle, expandedTerms) ||
      matchesExpandedSearchTerms(tech.effectSummary, expandedTerms) ||
      matchesExpandedSearchTerms(trigStr, expandedTerms))
  );
}

const SMART_STATUS_RANK: Readonly<Record<CapytorioTechListStatus, number>> = {
  active: 0,
  queued: 1,
  ready: 2,
  need_science: 3,
  locked: 4,
  done: 5,
};

function compareNaturalName(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

export interface FilterAndSortCapytorioTechsOptions {
  searchQuery: string;
  statusFilter: CapytorioTechStatusFilter;
  sortMode: CapytorioTechSortMode;
  selectedSciencePacks: readonly CapytorioItemId[];
  triggerOnly: boolean;
}

export function filterAndSortCapytorioTechs(
  classified: readonly CapytorioClassifiedTech[],
  options: FilterAndSortCapytorioTechsOptions
): CapytorioClassifiedTech[] {
  const { searchQuery, statusFilter, sortMode, selectedSciencePacks, triggerOnly } = options;
  const filtered: CapytorioClassifiedTech[] = [];

  for (let i = 0; i < classified.length; i++) {
    const item = classified[i];
    if (!matchesTechStatusFilter(item, statusFilter)) continue;

    if (triggerOnly) {
      if (!item.isTrigger) continue;
    } else if (selectedSciencePacks.length > 0) {
      if (item.isTrigger) continue;
      let hasAllSelected = true;
      for (let p = 0; p < selectedSciencePacks.length; p++) {
        const amt = item.tech.cost[selectedSciencePacks[p]] ?? 0;
        if (amt <= 0) {
          hasAllSelected = false;
          break;
        }
      }
      if (!hasAllSelected) continue;
    }

    if (!matchesTechSearchQuery(item.tech, searchQuery)) continue;
    filtered.push(item);
  }

  filtered.sort((a, b) => {
    switch (sortMode) {
      case 'smart': {
        const rankDiff = SMART_STATUS_RANK[a.status] - SMART_STATUS_RANK[b.status];
        if (rankDiff !== 0) return rankDiff;
        if (a.status === 'queued' && b.status === 'queued') {
          return a.queueIndex - b.queueIndex;
        }
        const tierDiff = a.maxScienceTier - b.maxScienceTier;
        if (tierDiff !== 0) return tierDiff;
        const costDiff = a.totalScienceCost - b.totalScienceCost;
        if (costDiff !== 0) return costDiff;
        return a.catalogIndex - b.catalogIndex;
      }
      case 'cost_asc': {
        const costDiff = a.totalScienceCost - b.totalScienceCost;
        if (costDiff !== 0) return costDiff;
        const tierDiff = a.maxScienceTier - b.maxScienceTier;
        if (tierDiff !== 0) return tierDiff;
        return a.catalogIndex - b.catalogIndex;
      }
      case 'cost_desc': {
        const costDiff = b.totalScienceCost - a.totalScienceCost;
        if (costDiff !== 0) return costDiff;
        const tierDiff = b.maxScienceTier - a.maxScienceTier;
        if (tierDiff !== 0) return tierDiff;
        return a.catalogIndex - b.catalogIndex;
      }
      case 'name_asc': {
        const nameDiff = compareNaturalName(a.tech.name, b.tech.name);
        if (nameDiff !== 0) return nameDiff;
        return a.catalogIndex - b.catalogIndex;
      }
      case 'catalog':
      default:
        return a.catalogIndex - b.catalogIndex;
    }
  });

  return filtered;
}
