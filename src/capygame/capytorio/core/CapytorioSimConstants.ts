/**
 * Pure simulation constants and stateless placeable/tile/module helpers shared across
 * Capytorio blueprints, save serialization, HUD, and `CapytorioFactoryEngine`.
 *
 * Lives in the `feature-capytorio-catalog` / `worker-capytorio-catalog` leaf chunk so
 * `feature-capytorio-blueprints` and `feature-capytorio-save` never statically import
 * `feature-capytorio-sim` (eliminating Rollup circular chunks).
 */

import {
  CAPYTORIO_MACHINE_SPECS,
  CAPYTORIO_MODULE_EFFECTS,
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  getCapytorioFootprint,
  getCapytorioItemMeta,
  resolveCapytorioEntityAlias,
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioMachineType,
} from './CapytorioData';

export const MAX_RECENT_CAPYTORIO_TOOLS = 10;
export const MAX_CAPYTORIO_BLUEPRINT_LIBRARY = 100;
export const MAX_CAPYTORIO_UNDO_HISTORY = 100;
export const CAPYTORIO_DRILL_OUTPUT_CAP = 4;

// Canonical belt capacity: 4 items per lane = 8 items per straight tile (0.625 m slot pitch)
export const CAPYTORIO_BELT_ITEMS_PER_LANE = 4;
export const CAPYTORIO_BELT_MAX_ITEMS_PER_TILE = CAPYTORIO_BELT_ITEMS_PER_LANE * 2;
export const MAX_CAPYTORIO_SPILLED_ITEMS = 160;

export type CapytorioPlaceableToolId = CapytorioMachineType | CapytorioItemId;

export interface CapytorioPlaceableSpec {
  id: CapytorioItemId;
  baseType: CapytorioMachineType;
  name: string;
  shortName: string;
  description: string;
  tierMult: number;
  tintHex: number;
  hotkey: string;
}

export function resolveCapytorioPlaceableSpec(toolId: string): CapytorioPlaceableSpec | null {
  const aliasedToolId = resolveCapytorioEntityAlias(toolId);
  const canonicalId = Object.prototype.hasOwnProperty.call(
    CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
    aliasedToolId
  )
    ? aliasedToolId
    : Object.prototype.hasOwnProperty.call(CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE, aliasedToolId)
      ? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[aliasedToolId as CapytorioMachineType]
      : null;
  if (!canonicalId) return null;
  const mapping = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[canonicalId];
  if (!mapping) return null;
  const baseSpec = CAPYTORIO_MACHINE_SPECS[mapping.baseType];
  const meta = getCapytorioItemMeta(canonicalId);
  const isCanonicalStarter = CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[mapping.baseType] === canonicalId;
  return {
    id: canonicalId,
    baseType: mapping.baseType,
    name: meta.name,
    shortName: meta.shortName,
    description: isCanonicalStarter
      ? baseSpec.description
      : `${meta.name} (${baseSpec.shortName} · ${mapping.tierMult.toFixed(1)}x speed)`,
    tierMult: mapping.tierMult,
    tintHex: mapping.tintHex ?? meta.colorHex,
    hotkey: baseSpec.hotkey,
  };
}

export function tileKey(gx: number, gz: number): string {
  return `${gx},${gz}`;
}

export function getCapytorioToolFootprint(
  toolId: string,
  dir: CapytorioDirection = 0
): { width: number; height: number } {
  const spec = resolveCapytorioPlaceableSpec(toolId);
  if (!spec) return { width: 1, height: 1 };
  return getCapytorioFootprint(spec.baseType, spec.id, dir);
}

/**
 * Maps a cursor-hovered tile `(hoveredGx, hoveredGz)` to the centered top-left placement anchor
 * for any multi-tile building (so 3x3 centers directly on the hovered tile, 2x2 / 2x1 include it cleanly).
 */
export function getCapytorioPlacementAnchor(
  hoveredGx: number,
  hoveredGz: number,
  toolId: string,
  dir: CapytorioDirection = 0
): { gx: number; gz: number; width: number; height: number } {
  const fp = getCapytorioToolFootprint(toolId, dir);
  return {
    gx: hoveredGx - Math.floor((fp.width - 1) * 0.5),
    gz: hoveredGz - Math.floor((fp.height - 1) * 0.5),
    width: fp.width,
    height: fp.height,
  };
}

const VALID_QUALITY_SUFFIXES = new Set([
  'normal',
  'uncommon',
  'rare',
  'epic',
  'legendary',
]);

export function isFluidResourcePatch(resourceId: CapytorioItemId): boolean {
  return (
    resourceId === 'crude_oil' ||
    resourceId === 'sulfuric_acid' ||
    resourceId === 'lithium_brine' ||
    resourceId === 'fluorine'
  );
}

export function canHeroHandMineResource(resourceId: CapytorioItemId): boolean {
  if (isFluidResourcePatch(resourceId)) return false;
  if (resourceId === 'uranium_ore' || resourceId === 'tungsten_ore') return false;
  return true;
}

export function getHandMineBlockReason(resourceId: CapytorioItemId): string | null {
  if (isFluidResourcePatch(resourceId)) {
    const label = getCapytorioItemMeta(resourceId).name;
    return `${label} requires a Pumpjack`;
  }
  if (resourceId === 'uranium_ore') {
    return 'Uranium ore requires an Electric or Big mining drill with Sulfuric acid';
  }
  if (resourceId === 'tungsten_ore') {
    return 'Tungsten ore requires a Big mining drill';
  }
  return null;
}

export function isAsteroidReprocessingRecipe(recipeId: string | undefined): boolean {
  return (
    recipeId === 'metallic_asteroid_reprocessing' ||
    recipeId === 'carbonic_asteroid_reprocessing' ||
    recipeId === 'oxide_asteroid_reprocessing'
  );
}

export function isElevatedRailTool(toolId: string): boolean {
  return toolId === 'elevated_rail' || toolId === 'rail_ramp';
}

export function isCapytorioModuleItem(itemId: string): boolean {
  const atIdx = itemId.indexOf('@');
  if (atIdx > 0) {
    const baseId = itemId.slice(0, atIdx);
    const qualityId = itemId.slice(atIdx + 1);
    return (
      VALID_QUALITY_SUFFIXES.has(qualityId) &&
      Object.prototype.hasOwnProperty.call(CAPYTORIO_MODULE_EFFECTS, baseId)
    );
  }
  return Object.prototype.hasOwnProperty.call(CAPYTORIO_MODULE_EFFECTS, itemId);
}
