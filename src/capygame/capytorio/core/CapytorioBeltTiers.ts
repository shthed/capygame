import {
  CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN,
  type CapytorioItemId,
} from './CapytorioData';

/**
 * Single source of truth for Capytorio's 4 conveyor belt tiers (Yellow, Fast/Red, Express/Blue, Turbo/Green).
 * Eliminates duplicated tier-spec lookup tables and ad-hoc `variantItemId ?? 'underground_belt'` fallbacks
 * across belt planning, topology, smart-drag, blueprints, simulation, and HUD modules (L-20).
 */

export type BeltTierIndex = 0 | 1 | 2 | 3;

export const BELT_TIER_ORDER = [
  'transport_belt',
  'fast_transport_belt',
  'express_transport_belt',
  'turbo_transport_belt',
] as const;

export const BELT_TIERS_DESC = [
  'turbo_transport_belt',
  'express_transport_belt',
  'fast_transport_belt',
  'transport_belt',
] as const;

export type BeltBaseTierId = (typeof BELT_TIER_ORDER)[number];

export interface CapytorioBeltTierSpec {
  readonly tierIndex: BeltTierIndex;
  readonly beltToolId: BeltBaseTierId;
  readonly undergroundToolId: CapytorioItemId;
  readonly splitterToolId: CapytorioItemId;
  /** Maximum center-to-center tile span between paired underground entry and exit hoods. */
  readonly maxCenterSpan: number;
  readonly tierMult: number;
  /** Standard Factorio-parity dual-lane throughput (items/sec). */
  readonly itemsPerSec: number;
  readonly shortLabel: 'Yellow' | 'Red' | 'Blue' | 'Turbo';
  readonly displayName: 'Yellow' | 'Fast' | 'Express' | 'Turbo';
}

export const CAPYTORIO_BELT_TIER_SPECS: readonly [
  CapytorioBeltTierSpec,
  CapytorioBeltTierSpec,
  CapytorioBeltTierSpec,
  CapytorioBeltTierSpec,
] = Object.freeze([
  Object.freeze({
    tierIndex: 0,
    beltToolId: 'transport_belt',
    undergroundToolId: 'underground_belt',
    splitterToolId: 'splitter',
    maxCenterSpan: CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN.underground_belt ?? 5,
    tierMult: 1.0,
    itemsPerSec: 15,
    shortLabel: 'Yellow',
    displayName: 'Yellow',
  }),
  Object.freeze({
    tierIndex: 1,
    beltToolId: 'fast_transport_belt',
    undergroundToolId: 'fast_underground_belt',
    splitterToolId: 'fast_splitter',
    maxCenterSpan: CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN.fast_underground_belt ?? 7,
    tierMult: 2.0,
    itemsPerSec: 30,
    shortLabel: 'Red',
    displayName: 'Fast',
  }),
  Object.freeze({
    tierIndex: 2,
    beltToolId: 'express_transport_belt',
    undergroundToolId: 'express_underground_belt',
    splitterToolId: 'express_splitter',
    maxCenterSpan: CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN.express_underground_belt ?? 9,
    tierMult: 3.0,
    itemsPerSec: 45,
    shortLabel: 'Blue',
    displayName: 'Express',
  }),
  Object.freeze({
    tierIndex: 3,
    beltToolId: 'turbo_transport_belt',
    undergroundToolId: 'turbo_underground_belt',
    splitterToolId: 'turbo_splitter',
    maxCenterSpan: CAPYTORIO_UNDERGROUND_BELT_MAX_SPAN.turbo_underground_belt ?? 11,
    tierMult: 4.0,
    itemsPerSec: 60,
    shortLabel: 'Turbo',
    displayName: 'Turbo',
  }),
] as const);

const BELT_TIER_SPEC_BY_ID: Readonly<Record<string, CapytorioBeltTierSpec>> = Object.freeze(
  Object.assign(Object.create(null), {
    belt: CAPYTORIO_BELT_TIER_SPECS[0],
    tunnel: CAPYTORIO_BELT_TIER_SPECS[0],
    transport_belt: CAPYTORIO_BELT_TIER_SPECS[0],
    underground_belt: CAPYTORIO_BELT_TIER_SPECS[0],
    splitter: CAPYTORIO_BELT_TIER_SPECS[0],
    fast_transport_belt: CAPYTORIO_BELT_TIER_SPECS[1],
    fast_underground_belt: CAPYTORIO_BELT_TIER_SPECS[1],
    fast_splitter: CAPYTORIO_BELT_TIER_SPECS[1],
    express_transport_belt: CAPYTORIO_BELT_TIER_SPECS[2],
    express_underground_belt: CAPYTORIO_BELT_TIER_SPECS[2],
    express_splitter: CAPYTORIO_BELT_TIER_SPECS[2],
    turbo_transport_belt: CAPYTORIO_BELT_TIER_SPECS[3],
    turbo_underground_belt: CAPYTORIO_BELT_TIER_SPECS[3],
    turbo_splitter: CAPYTORIO_BELT_TIER_SPECS[3],
  })
);

/** Returns the tier spec for any belt, underground belt, or splitter tool ID (or null if unrelated). */
export function getBeltTierSpecById(id?: string | null): CapytorioBeltTierSpec | null {
  if (!id) return null;
  return BELT_TIER_SPEC_BY_ID[id] ?? null;
}

/** Returns the tier spec for any belt/underground/splitter ID, defaulting cleanly to Yellow tier 0. */
export function resolveBeltTierSpecById(id?: string | null): CapytorioBeltTierSpec {
  return (id ? BELT_TIER_SPEC_BY_ID[id] : undefined) ?? CAPYTORIO_BELT_TIER_SPECS[0];
}

/** Returns the tier spec for a 0..3 tier index (clamped safely to `[0, 3]`). */
export function getBeltTierSpecByIndex(tierIndex: number): CapytorioBeltTierSpec {
  if (!Number.isFinite(tierIndex) || tierIndex <= 0) return CAPYTORIO_BELT_TIER_SPECS[0];
  if (tierIndex >= 3) return CAPYTORIO_BELT_TIER_SPECS[3];
  return CAPYTORIO_BELT_TIER_SPECS[Math.round(tierIndex) as BeltTierIndex];
}

/** Returns the 0..3 tier index for any belt/underground/splitter tool ID (defaults to 0). */
export function getBeltTierIndex(id?: string | null): BeltTierIndex {
  return resolveBeltTierSpecById(id).tierIndex;
}

/** Returns the maximum center-to-center underground belt span (`5 / 7 / 9 / 11`) for any belt tier ID. */
export function getBeltTierMaxCenterSpan(id?: string | null): number {
  return resolveBeltTierSpecById(id).maxCenterSpan;
}

/** Canonicalizes an underground belt's `variantItemId` (defaulting legacy/unset variants to `'underground_belt'`). */
export function resolveUndergroundVariantItemId(variantItemId?: string | null): CapytorioItemId {
  return resolveBeltTierSpecById(variantItemId).undergroundToolId;
}

/** Canonicalizes a belt, underground tunnel, or splitter machine's placeable tool item ID. */
export function resolveTransportMachineToolId(machine: {
  readonly type: string;
  readonly variantItemId?: string | null;
}): CapytorioItemId {
  if (machine.variantItemId) {
    return machine.variantItemId as CapytorioItemId;
  }
  if (machine.type === 'tunnel') return 'underground_belt';
  if (machine.type === 'splitter') return 'splitter';
  return 'transport_belt';
}

/** Maps a transport machine kind (`belt` | `tunnel` | `splitter`) onto the target belt tier's tool ID. */
export function mapTransportMachineToTierTool(
  machineType: 'belt' | 'tunnel' | 'splitter',
  targetTier: BeltBaseTierId
): CapytorioItemId {
  const spec = resolveBeltTierSpecById(targetTier);
  if (machineType === 'tunnel') return spec.undergroundToolId;
  if (machineType === 'splitter') return spec.splitterToolId;
  return spec.beltToolId;
}
