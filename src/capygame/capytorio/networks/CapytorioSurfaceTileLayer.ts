/**
 * Unified per-surface tile overlay store, placement validator, and Factorio 2.1 movement speed
 * multiplier registry for all 12 paintable planetary surface tiles (`landfill`, `stone_brick`,
 * `concrete`, `hazard_concrete`, `refined_concrete`, `refined_hazard_concrete`, `ice_platform`,
 * `foundation`, `artificial_yuzu_soil`, `artificial_lotus_soil`, `overgrowth_yuzu_soil`,
 * `overgrowth_lotus_soil`).
 *
 * Designed for zero per-frame allocations on lookups (`get`, `getWalkSpeedMultiplierAt`) while
 * keeping legacy `planetExtensions.tileOverlays` saves 100% backward-compatible.
 */

import type { CapytorioTileOverlayKind } from '../planets/CapytorioPlanetContracts';
import type { CapytorioSurfaceId } from '../sim/CapytorioSurfaceState';

export const CAPYTORIO_TILE_OVERLAY_KINDS: readonly CapytorioTileOverlayKind[] = [
  'landfill',
  'stone_brick',
  'concrete',
  'hazard_concrete',
  'refined_concrete',
  'refined_hazard_concrete',
  'ice_platform',
  'foundation',
  'artificial_yuzu_soil',
  'artificial_lotus_soil',
  'overgrowth_yuzu_soil',
  'overgrowth_lotus_soil',
] as const;

export type CapytorioTileOverlayPattern =
  | 'landfill'
  | 'brick'
  | 'concrete'
  | 'hazard'
  | 'refined'
  | 'refined_hazard'
  | 'ice'
  | 'foundation'
  | 'soil_yumako'
  | 'soil_jellynut'
  | 'overgrowth_yumako'
  | 'overgrowth_jellynut';

export interface CapytorioTileOverlaySpec {
  readonly kind: CapytorioTileOverlayKind;
  readonly itemId: CapytorioTileOverlayKind;
  readonly label: string;
  /** Factorio 2.1 hero walking speed multiplier (1.3 = Stone path, 1.4 = Concrete, 1.5 = Refined concrete). */
  readonly walkSpeedMultiplier: number;
  /** Factorio 2.1 ground vehicle (Car/Tank) road speed multiplier; Capytron ignores ground drag. */
  readonly vehicleSpeedMultiplier: number;
  /** True when placing this tile turns liquid/water into buildable dry surface. */
  readonly solidifiesWater: boolean;
  /** Primary sRGB hex color for 3D instanced decals and orbital clipmap rasterization. */
  readonly colorHex: number;
  /** Secondary stripe / mortar accent hex color for procedural canvas textures. */
  readonly accentColorHex: number;
  readonly pattern: CapytorioTileOverlayPattern;
  readonly glebaCrop: 'yuzu_melon' | 'lotus_nut' | null;
}

export const CAPYTORIO_TILE_OVERLAY_SPECS: Readonly<
  Record<CapytorioTileOverlayKind, CapytorioTileOverlaySpec>
> = Object.freeze({
  landfill: Object.freeze({
    kind: 'landfill',
    itemId: 'landfill',
    label: 'Landfill',
    walkSpeedMultiplier: 1.0,
    vehicleSpeedMultiplier: 1.0,
    solidifiesWater: true,
    colorHex: 0x6f7c42,
    accentColorHex: 0x566233,
    pattern: 'landfill',
    glebaCrop: null,
  }),
  stone_brick: Object.freeze({
    kind: 'stone_brick',
    itemId: 'stone_brick',
    label: 'Stone path',
    walkSpeedMultiplier: 1.3,
    vehicleSpeedMultiplier: 1.3,
    solidifiesWater: false,
    colorHex: 0x9b958c,
    accentColorHex: 0x6b665f,
    pattern: 'brick',
    glebaCrop: null,
  }),
  concrete: Object.freeze({
    kind: 'concrete',
    itemId: 'concrete',
    label: 'Concrete',
    walkSpeedMultiplier: 1.4,
    vehicleSpeedMultiplier: 1.4,
    solidifiesWater: false,
    colorHex: 0x8a9099,
    accentColorHex: 0x686e77,
    pattern: 'concrete',
    glebaCrop: null,
  }),
  hazard_concrete: Object.freeze({
    kind: 'hazard_concrete',
    itemId: 'hazard_concrete',
    label: 'Hazard concrete',
    walkSpeedMultiplier: 1.4,
    vehicleSpeedMultiplier: 1.4,
    solidifiesWater: false,
    colorHex: 0xd9a81e,
    accentColorHex: 0x2a2d34,
    pattern: 'hazard',
    glebaCrop: null,
  }),
  refined_concrete: Object.freeze({
    kind: 'refined_concrete',
    itemId: 'refined_concrete',
    label: 'Refined concrete',
    walkSpeedMultiplier: 1.5,
    vehicleSpeedMultiplier: 1.5,
    solidifiesWater: false,
    colorHex: 0x6c7380,
    accentColorHex: 0x4b515c,
    pattern: 'refined',
    glebaCrop: null,
  }),
  refined_hazard_concrete: Object.freeze({
    kind: 'refined_hazard_concrete',
    itemId: 'refined_hazard_concrete',
    label: 'Refined hazard concrete',
    walkSpeedMultiplier: 1.5,
    vehicleSpeedMultiplier: 1.5,
    solidifiesWater: false,
    colorHex: 0xeab308,
    accentColorHex: 0x1f242b,
    pattern: 'refined_hazard',
    glebaCrop: null,
  }),
  ice_platform: Object.freeze({
    kind: 'ice_platform',
    itemId: 'ice_platform',
    label: 'Ice platform',
    walkSpeedMultiplier: 1.0,
    vehicleSpeedMultiplier: 1.0,
    solidifiesWater: true,
    colorHex: 0x9bd7f2,
    accentColorHex: 0xcbeeff,
    pattern: 'ice',
    glebaCrop: null,
  }),
  foundation: Object.freeze({
    kind: 'foundation',
    itemId: 'foundation',
    label: 'Foundation',
    walkSpeedMultiplier: 1.2,
    vehicleSpeedMultiplier: 1.2,
    solidifiesWater: true,
    colorHex: 0x475569,
    accentColorHex: 0x334155,
    pattern: 'foundation',
    glebaCrop: null,
  }),
  artificial_yuzu_soil: Object.freeze({
    kind: 'artificial_yuzu_soil',
    itemId: 'artificial_yuzu_soil',
    label: 'Artificial yuzu_melon soil',
    walkSpeedMultiplier: 1.0,
    vehicleSpeedMultiplier: 1.0,
    solidifiesWater: true,
    colorHex: 0xa16207,
    accentColorHex: 0xd97706,
    pattern: 'soil_yumako',
    glebaCrop: 'yuzu_melon',
  }),
  artificial_lotus_soil: Object.freeze({
    kind: 'artificial_lotus_soil',
    itemId: 'artificial_lotus_soil',
    label: 'Artificial lotus_nut soil',
    walkSpeedMultiplier: 1.0,
    vehicleSpeedMultiplier: 1.0,
    solidifiesWater: true,
    colorHex: 0x4d7c0f,
    accentColorHex: 0x84cc16,
    pattern: 'soil_jellynut',
    glebaCrop: 'lotus_nut',
  }),
  overgrowth_yuzu_soil: Object.freeze({
    kind: 'overgrowth_yuzu_soil',
    itemId: 'overgrowth_yuzu_soil',
    label: 'Overgrowth yuzu_melon soil',
    walkSpeedMultiplier: 1.0,
    vehicleSpeedMultiplier: 1.0,
    solidifiesWater: true,
    colorHex: 0xb45309,
    accentColorHex: 0xf59e0b,
    pattern: 'overgrowth_yumako',
    glebaCrop: 'yuzu_melon',
  }),
  overgrowth_lotus_soil: Object.freeze({
    kind: 'overgrowth_lotus_soil',
    itemId: 'overgrowth_lotus_soil',
    label: 'Overgrowth lotus_nut soil',
    walkSpeedMultiplier: 1.0,
    vehicleSpeedMultiplier: 1.0,
    solidifiesWater: true,
    colorHex: 0x3f6212,
    accentColorHex: 0xa3e635,
    pattern: 'overgrowth_jellynut',
    glebaCrop: 'lotus_nut',
  }),
});

const FACTORIO_TILE_NAME_ALIASES: Readonly<Record<string, CapytorioTileOverlayKind>> = {
  landfill: 'landfill',
  stone_brick: 'stone_brick',
  stone_path: 'stone_brick',
  concrete: 'concrete',
  hazard_concrete: 'hazard_concrete',
  hazard_concrete_left: 'hazard_concrete',
  hazard_concrete_right: 'hazard_concrete',
  refined_concrete: 'refined_concrete',
  refined_hazard_concrete: 'refined_hazard_concrete',
  refined_hazard_concrete_left: 'refined_hazard_concrete',
  refined_hazard_concrete_right: 'refined_hazard_concrete',
  ice_platform: 'ice_platform',
  foundation: 'foundation',
  artificial_yuzu_soil: 'artificial_yuzu_soil',
  artificial_lotus_soil: 'artificial_lotus_soil',
  overgrowth_yuzu_soil: 'overgrowth_yuzu_soil',
  overgrowth_lotus_soil: 'overgrowth_lotus_soil',
};

const OVERLAY_KEY_STRIDE = 131_072;
const OVERLAY_KEY_BIAS = 65_536;

export function packSurfaceTileKey(gx: number, gz: number): number {
  return (Math.round(gx) + OVERLAY_KEY_BIAS) * OVERLAY_KEY_STRIDE + (Math.round(gz) + OVERLAY_KEY_BIAS);
}

export function unpackSurfaceTileKey(key: number): [number, number] {
  const iz = (key % OVERLAY_KEY_STRIDE) - OVERLAY_KEY_BIAS;
  const ix = Math.floor(key / OVERLAY_KEY_STRIDE) - OVERLAY_KEY_BIAS;
  return [ix, iz];
}

/**
 * Normalizes a Factorio 2.0/2.1 tile or item slug (e.g. `hazard-concrete-left`, `stone-path`,
 * `refined_hazard_concrete`) into a canonical `CapytorioTileOverlayKind`, or `null` if unknown.
 */
export function normalizeCapytorioTileOverlayKind(raw: string | null | undefined): CapytorioTileOverlayKind | null {
  if (!raw || typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase().replace(/-/g, '_');
  return FACTORIO_TILE_NAME_ALIASES[normalized] ?? null;
}

export function isCapytorioTileOverlayItem(toolOrType: string | null | undefined): boolean {
  return normalizeCapytorioTileOverlayKind(toolOrType) !== null;
}

export function getSurfaceTileWalkSpeedMultiplier(kind: CapytorioTileOverlayKind | null | undefined): number {
  if (!kind) return 1.0;
  return CAPYTORIO_TILE_OVERLAY_SPECS[kind]?.walkSpeedMultiplier ?? 1.0;
}

export function getSurfaceTileVehicleSpeedMultiplier(kind: CapytorioTileOverlayKind | null | undefined): number {
  if (!kind) return 1.0;
  return CAPYTORIO_TILE_OVERLAY_SPECS[kind]?.vehicleSpeedMultiplier ?? 1.0;
}

export function isConcreteOverlayKind(kind: CapytorioTileOverlayKind | null | undefined): boolean {
  return (
    kind === 'concrete' ||
    kind === 'hazard_concrete' ||
    kind === 'refined_concrete' ||
    kind === 'refined_hazard_concrete'
  );
}

export function isGlebaSoilOverlayKind(kind: CapytorioTileOverlayKind | null | undefined): boolean {
  return (
    kind === 'artificial_yuzu_soil' ||
    kind === 'artificial_lotus_soil' ||
    kind === 'overgrowth_yuzu_soil' ||
    kind === 'overgrowth_lotus_soil'
  );
}

/**
 * Validates Factorio 2.1 planetary surface placement rules for all 12 paintable tile kinds.
 */
export function validateSurfaceTileOverlayPlacement(
  surfaceId: CapytorioSurfaceId,
  kind: CapytorioTileOverlayKind,
  isWaterTile: boolean,
  existingOverlay: CapytorioTileOverlayKind | null
): { ok: boolean; reason?: string } {
  if (surfaceId.startsWith('space_platform')) {
    return { ok: false, reason: 'Use Space platform foundation on orbital Space platforms' };
  }
  if (existingOverlay === kind) {
    return { ok: false, reason: `${CAPYTORIO_TILE_OVERLAY_SPECS[kind].label} is already placed here` };
  }

  if (kind === 'landfill') {
    if (surfaceId === 'lava_world' || surfaceId === 'zappy_world' || surfaceId === 'penguin_world') {
      return {
        ok: false,
        reason: `Landfill cannot bridge ${surfaceId === 'lava_world' ? 'lava' : surfaceId === 'zappy_world' ? 'oil ocean' : 'ammoniacal ocean'} — use Foundation`,
      };
    }
    if (!isWaterTile || doesSurfaceTileOverlayMakeWaterBuildable(surfaceId, existingOverlay)) {
      return { ok: false, reason: 'Landfill must be placed on open water or wetland tiles' };
    }
    return { ok: true };
  }

  if (kind === 'ice_platform') {
    if (!isWaterTile) {
      return { ok: false, reason: 'Ice platform must be placed over ocean or water tiles' };
    }
    return { ok: true };
  }

  if (kind === 'foundation') {
    if (!isWaterTile && existingOverlay !== 'ice_platform') {
      return { ok: false, reason: 'Foundation must be placed on lava, oil ocean, water, or ice platform' };
    }
    return { ok: true };
  }

  if (isGlebaSoilOverlayKind(kind)) {
    if (surfaceId !== 'swamp_world') {
      return { ok: false, reason: `${CAPYTORIO_TILE_OVERLAY_SPECS[kind].label} can only be placed on Swamp World` };
    }
    return { ok: true };
  }

  // Stone path, concrete, hazard concrete, refined concrete, refined hazard concrete
  if (isWaterTile) {
    const canPaveOverExisting =
      existingOverlay === 'landfill' ||
      existingOverlay === 'foundation' ||
      (existingOverlay === 'ice_platform' && isConcreteOverlayKind(kind));
    if (!canPaveOverExisting) {
      if (surfaceId === 'penguin_world' && isConcreteOverlayKind(kind)) {
        return { ok: false, reason: 'Place Ice platform before paving concrete on Penguin World ocean' };
      }
      return { ok: false, reason: `Place Landfill or Foundation before paving ${CAPYTORIO_TILE_OVERLAY_SPECS[kind].label}` };
    }
  }

  return { ok: true };
}

/**
 * Returns true if an active tile overlay turns a naturally liquid/water tile into a buildable
 * dry surface for non-Penguin World planets (Penguin World concrete-over-ice rules are handled by `CapytorioPenguinWorldKernel`).
 */
export function doesSurfaceTileOverlayMakeWaterBuildable(
  surfaceId: CapytorioSurfaceId,
  kind: CapytorioTileOverlayKind | null
): boolean {
  if (!kind) return false;
  if (
    kind === 'landfill' ||
    kind === 'foundation' ||
    kind === 'stone_brick' ||
    isConcreteOverlayKind(kind)
  ) {
    return true;
  }
  if (isGlebaSoilOverlayKind(kind) && surfaceId === 'swamp_world') {
    return true;
  }
  if (kind === 'ice_platform' && surfaceId !== 'penguin_world') {
    return true;
  }
  return false;
}

/**
 * Fast numeric-keyed per-surface tile overlay map shared by `CapytorioFactoryEngine`,
 * `CapytorioPlanetarySurfaceLayer`, `CapytorioSwampWorldKernel`, and `CapytorioPenguinWorldKernel`.
 */
export class CapytorioSurfaceTileOverlayMap {
  private readonly tiles = new Map<number, CapytorioTileOverlayKind>();
  public revision = 0;

  public get size(): number {
    return this.tiles.size;
  }

  public get(gx: number, gz: number): CapytorioTileOverlayKind | null {
    return this.tiles.get(packSurfaceTileKey(gx, gz)) ?? null;
  }

  public set(gx: number, gz: number, kind: CapytorioTileOverlayKind): boolean {
    const key = packSurfaceTileKey(gx, gz);
    if (this.tiles.get(key) === kind) return false;
    this.tiles.set(key, kind);
    this.revision++;
    return true;
  }

  public delete(gx: number, gz: number): boolean {
    const removed = this.tiles.delete(packSurfaceTileKey(gx, gz));
    if (removed) this.revision++;
    return removed;
  }

  public clear(): void {
    if (this.tiles.size === 0) return;
    this.tiles.clear();
    this.revision++;
  }

  public forEachTile(cb: (gx: number, gz: number, kind: CapytorioTileOverlayKind) => void): void {
    for (const [key, kind] of this.tiles.entries()) {
      const iz = (key % OVERLAY_KEY_STRIDE) - OVERLAY_KEY_BIAS;
      const ix = Math.floor(key / OVERLAY_KEY_STRIDE) - OVERLAY_KEY_BIAS;
      cb(ix, iz, kind);
    }
  }

  public exportEntries(): Array<[number, number, CapytorioTileOverlayKind]> {
    const out: Array<[number, number, CapytorioTileOverlayKind]> = [];
    for (const [key, kind] of this.tiles.entries()) {
      const [ix, iz] = unpackSurfaceTileKey(key);
      out.push([ix, iz, kind]);
    }
    return out;
  }

  public importEntries(
    entries: Array<[number, number, CapytorioTileOverlayKind | string]> | null | undefined,
    replaceExisting: boolean = false
  ): number {
    if (replaceExisting) {
      this.tiles.clear();
    }
    if (!Array.isArray(entries) || entries.length === 0) {
      if (replaceExisting) this.revision++;
      return 0;
    }
    let count = 0;
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (!Array.isArray(entry) || entry.length < 3) continue;
      const gx = Number(entry[0]);
      const gz = Number(entry[1]);
      if (!Number.isFinite(gx) || !Number.isFinite(gz)) continue;
      const kind = normalizeCapytorioTileOverlayKind(entry[2]);
      if (!kind) continue;
      this.tiles.set(packSurfaceTileKey(gx, gz), kind);
      count++;
    }
    if (count > 0 || replaceExisting) {
      this.revision++;
    }
    return count;
  }
}
