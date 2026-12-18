/**
 * Zero-Three.js Factorio 2.1 Trigger Technology progression engine (`research_trigger`).
 * Bundled in `feature-capytorio-catalog` / `worker-capytorio-catalog` so Capys World trigger
 * technologies (`steam_power`, `electronics`, `oil_gathering`) work from tick 1.
 *
 * Supports all 6 canonical Factorio 2.1 `research_trigger` types:
 * - `craft-item`
 * - `build-entity` (plus `create-space-platform` alias for `space_platform_hub`)
 * - `mine-entity`
 * - `craft-fluid`
 * - `capture-spawner`
 * - `send-item-to-orbit`
 */

import {
  CAPYTORIO_TECHS,
  type CapytorioResearchTrigger,
  type CapytorioTechId,
  type CapytorioTechSpec,
} from './CapytorioData';
import type { CapytorioStepCallbacks } from '../sim/CapytorioFactoryEngine';
import type {
  CapytorioTriggerEvent,
  CapytorioTriggerTechsHandle,
  CapytorioTriggerUnlockResult,
} from '../space/CapytorioSpaceContracts';

const EMPTY_UNLOCKS: CapytorioTriggerUnlockResult[] = [];

function normalizeTriggerTargetId(raw: string | undefined | null): string {
  if (!raw) return '';
  const len = raw.length;
  let isCanonical = true;
  for (let i = 0; i < len; i++) {
    const c = raw.charCodeAt(i);
    if (
      !(
        (c >= 97 && c <= 122) || // a-z
        (c >= 48 && c <= 57) ||  // 0-9
        c === 95                 // _
      )
    ) {
      isCanonical = false;
      break;
    }
  }
  if (isCanonical) return raw;
  const atIdx = raw.indexOf('@');
  const base = atIdx > 0 ? raw.slice(0, atIdx) : raw;
  return base.trim().toLowerCase().replace(/-/g, '_');
}

function humanizeId(id: string | undefined): string {
  if (!id) return 'target';
  const clean = id.replace(/[_-]+/g, ' ').trim();
  return clean.length > 0 ? clean.charAt(0).toUpperCase() + clean.slice(1) : 'target';
}

export function formatCapytorioResearchTrigger(trigger: CapytorioResearchTrigger): string {
  const count = Math.max(1, Math.floor(trigger.count ?? 1));
  const type = trigger.type;
  switch (type) {
    case 'craft-item':
      return `Craft ${count} ${humanizeId(trigger.item)}`;
    case 'build-entity':
      return count > 1
        ? `Build ${count} ${humanizeId(trigger.entity)}`
        : `Build ${humanizeId(trigger.entity)}`;
    case 'mine-entity':
      return `Mine ${count} ${humanizeId(trigger.entity)}`;
    case 'craft-fluid':
      return `Craft ${count} ${humanizeId(trigger.fluid)}`;
    case 'capture-spawner':
      return count > 1
        ? `Capture ${count} ${humanizeId(trigger.entity || 'spawner')}`
        : `Capture ${humanizeId(trigger.entity || 'spawner')}`;
    case 'send-item-to-orbit':
      return `Send ${count} ${humanizeId(trigger.item)} to orbit`;
    case 'create-space-platform':
      return 'Launch a Space platform starter pack';
    default:
      return `${humanizeId(type)} (${count})`;
  }
}

function doesTriggerMatchEvent(
  trigger: CapytorioResearchTrigger,
  event: CapytorioTriggerEvent
): boolean {
  const tType = trigger.type;

  if (tType === 'create-space-platform') {
    if (event.type === 'create-space-platform') return true;
    if (event.type === 'build-entity') {
      return normalizeTriggerTargetId(event.targetId) === 'space_platform_hub';
    }
    return false;
  }

  if (tType === 'build-entity' && event.type === 'create-space-platform') {
    return normalizeTriggerTargetId(trigger.entity) === 'space_platform_hub';
  }

  if (tType !== event.type) {
    return false;
  }

  const evTarget = normalizeTriggerTargetId(event.targetId);
  switch (tType) {
    case 'craft-item':
    case 'send-item-to-orbit': {
      const trigItem = normalizeTriggerTargetId(trigger.item);
      return !trigItem || trigItem === evTarget;
    }
    case 'build-entity': {
      const trigEntity = normalizeTriggerTargetId(trigger.entity);
      return !trigEntity || trigEntity === evTarget;
    }
    case 'mine-entity': {
      const trigEntity = normalizeTriggerTargetId(trigger.entity);
      if (!trigEntity || trigEntity === evTarget) return true;
      // Match Factorio 2.1.26 rock/tree/iceberg entity names with Capytorio planet resource IDs
      if (trigEntity === 'big_volcanic_rock') return evTarget === 'tungsten_ore' || evTarget === 'tungsten';
      if (trigEntity === 'yuzu_melon_tree') return evTarget === 'yuzu_melon' || evTarget === 'yuzu_mash';
      if (trigEntity === 'lotus_stem') return evTarget === 'lotus_nut' || evTarget === 'lotus_jelly';
      if (trigEntity === 'lithium_iceberg_big') return evTarget === 'lithium_brine' || evTarget === 'lithium' || evTarget === 'ice';
      if (trigEntity === 'iron_stromatolite') return evTarget === 'iron_ore' || evTarget === 'iron_bacteria';
      if (trigEntity === 'copper_stromatolite') return evTarget === 'copper_ore' || evTarget === 'copper_bacteria';
      return false;
    }
    case 'craft-fluid': {
      const trigFluid = normalizeTriggerTargetId(trigger.fluid);
      return !trigFluid || trigFluid === evTarget;
    }
    case 'capture-spawner': {
      const trigEntity = normalizeTriggerTargetId(trigger.entity);
      return !trigEntity || trigEntity === evTarget;
    }
    default:
      return false;
  }
}

const _triggerCatalogIndexCache = new WeakMap<
  readonly CapytorioTechSpec[],
  { length: number; index: Map<string, CapytorioTechSpec[]> }
>();

const MINE_ENTITY_TRIGGER_ALIASES: Readonly<Record<string, readonly string[]>> = {
  big_volcanic_rock: ['tungsten_ore', 'tungsten'],
  yuzu_melon_tree: ['yuzu_melon', 'yuzu_mash'],
  lotus_stem: ['lotus_nut', 'lotus_jelly'],
  lithium_iceberg_big: ['lithium_brine', 'lithium', 'ice'],
  iron_stromatolite: ['iron_ore', 'iron_bacteria'],
  copper_stromatolite: ['copper_ore', 'copper_bacteria'],
};

function addTriggerIndexEntry(
  index: Map<string, CapytorioTechSpec[]>,
  key: string,
  tech: CapytorioTechSpec
): void {
  let bucket = index.get(key);
  if (!bucket) {
    bucket = [];
    index.set(key, bucket);
  }
  if (!bucket.includes(tech)) {
    bucket.push(tech);
  }
}

function getTriggerCatalogIndex(
  techCatalog: readonly CapytorioTechSpec[]
): Map<string, CapytorioTechSpec[]> {
  const cached = _triggerCatalogIndexCache.get(techCatalog);
  if (cached && cached.length === techCatalog.length) return cached.index;
  const index = new Map<string, CapytorioTechSpec[]>();
  for (let i = 0; i < techCatalog.length; i++) {
    const tech = techCatalog[i];
    const trigger = tech.researchTrigger;
    if (!trigger) continue;
    const tType = trigger.type;
    let rawTarget: string | undefined;
    if (tType === 'craft-item' || tType === 'send-item-to-orbit') {
      rawTarget = trigger.item;
    } else if (tType === 'build-entity' || tType === 'mine-entity' || tType === 'capture-spawner') {
      rawTarget = trigger.entity;
    } else if (tType === 'craft-fluid') {
      rawTarget = trigger.fluid;
    }
    const normTarget = normalizeTriggerTargetId(rawTarget);
    if (!normTarget) {
      addTriggerIndexEntry(index, `${tType}:*`, tech);
      if (tType === 'create-space-platform') {
        addTriggerIndexEntry(index, 'build-entity:space_platform_hub', tech);
      }
    } else {
      addTriggerIndexEntry(index, `${tType}:${normTarget}`, tech);
      if (tType === 'create-space-platform') {
        addTriggerIndexEntry(index, 'build-entity:space_platform_hub', tech);
      }
      if (tType === 'mine-entity') {
        const aliases = MINE_ENTITY_TRIGGER_ALIASES[normTarget];
        if (aliases) {
          for (let a = 0; a < aliases.length; a++) {
            addTriggerIndexEntry(index, `mine-entity:${aliases[a]}`, tech);
          }
        }
      }
      if (tType === 'build-entity' && normTarget === 'space_platform_hub') {
        addTriggerIndexEntry(index, 'create-space-platform:*', tech);
      }
    }
  }
  _triggerCatalogIndexCache.set(techCatalog, { length: techCatalog.length, index });
  return index;
}

export class CapytorioTriggerTechs implements CapytorioTriggerTechsHandle {
  public formatTriggerLabel(trigger: CapytorioResearchTrigger): string {
    return formatCapytorioResearchTrigger(trigger);
  }

  public getTriggerProgress(
    techId: CapytorioTechId,
    triggerProgress: Readonly<Record<string, number>>,
    techCatalog: readonly CapytorioTechSpec[] = CAPYTORIO_TECHS
  ): { current: number; required: number; description: string } | null {
    const tech = techCatalog.find((t) => t.id === techId);
    if (!tech?.researchTrigger) return null;
    const required = Math.max(1, Math.floor(tech.researchTrigger.count ?? 1));
    const rawCurrent = triggerProgress[techId] ?? 0;
    const current = Math.max(0, Math.min(required, Math.floor(Number.isFinite(rawCurrent) ? rawCurrent : 0)));
    return {
      current,
      required,
      description: formatCapytorioResearchTrigger(tech.researchTrigger),
    };
  }

  public recordTriggerEvent(
    event: CapytorioTriggerEvent,
    unlockedTechs: Set<CapytorioTechId>,
    triggerProgress: Record<string, number>,
    callbacks?: CapytorioStepCallbacks,
    techCatalog: readonly CapytorioTechSpec[] = CAPYTORIO_TECHS
  ): CapytorioTriggerUnlockResult[] {
    const delta =
      typeof event.count === 'number' && Number.isFinite(event.count)
        ? Math.max(0, event.count)
        : 1;
    if (delta <= 0) return EMPTY_UNLOCKS;

    const index = getTriggerCatalogIndex(techCatalog);
    const normEvTarget = normalizeTriggerTargetId(event.targetId);
    const exactBucket = normEvTarget ? index.get(`${event.type}:${normEvTarget}`) : undefined;
    const wildBucket = index.get(`${event.type}:*`);
    if (!exactBucket && !wildBucket) return EMPTY_UNLOCKS;

    let unlocked: CapytorioTriggerUnlockResult[] | null = null;
    const processBucket = (bucket: readonly CapytorioTechSpec[]): void => {
      for (let i = 0; i < bucket.length; i++) {
        const tech = bucket[i];
        const trigger = tech.researchTrigger;
        if (!trigger) continue;
        if (unlockedTechs.has(tech.id)) continue;

        // Enforce technology DAG prerequisites
        let prereqsMet = true;
        for (let p = 0; p < tech.prerequisites.length; p++) {
          if (!unlockedTechs.has(tech.prerequisites[p])) {
            prereqsMet = false;
            break;
          }
        }
        if (!prereqsMet) continue;

        if (!doesTriggerMatchEvent(trigger, event)) continue;

        const required = Math.max(1, Math.floor(trigger.count ?? 1));
        const prev = Number.isFinite(triggerProgress[tech.id]) ? Math.max(0, triggerProgress[tech.id]) : 0;
        const next = Math.min(required, prev + delta);
        triggerProgress[tech.id] = next;

        if (next >= required) {
          unlockedTechs.add(tech.id);
          if (!unlocked) unlocked = [];
          unlocked.push({
            techId: tech.id,
            techName: tech.name,
            rewardDna: tech.rewardDna,
            rewardCoins: tech.rewardCoins,
            unlocksSpaceLocations: tech.unlocksSpaceLocations,
          });
          callbacks?.onTechCompleted?.(
            tech.id,
            tech.name,
            tech.rewardDna,
            tech.rewardCoins,
            false
          );
        }
      }
    };

    if (exactBucket) processBucket(exactBucket);
    if (wildBucket) processBucket(wildBucket);

    return unlocked ?? EMPTY_UNLOCKS;
  }
}
