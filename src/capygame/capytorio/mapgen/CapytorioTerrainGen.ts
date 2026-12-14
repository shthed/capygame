/**
 * Genuine Factorio Capys World world generator for Capytorio powered by frankh/factorio-mapgen (https://github.com/frankh/factorio-mapgen)
 * (FactorioNoise WASM SIMD compiler + FactorioPreview exact tile, resource & tree autoplace).
 *
 * Every terrain tile (grass-1..4, dirt-1..7, dry-dirt, sand-1..3, red-desert-0..3, water,
 * deepwater), all 6 Factorio resources (iron-ore, copper-ore, coal, stone, crude-oil,
 * uranium-ore) with exact richness, and all 18 Capys World tree species with exact 1/16-tile
 * off-grid placement are evaluated directly by factorio-mapgen and cached in O(1) 32x32
 * typed-array chunks for zero-allocation 60 FPS hot-path sampling.
 */

import { type CapytorioItemId } from '../core/CapytorioData';
import {
  DEFAULT_CAPYTORIO_MAP_GEN_CONFIG,
  FACTORIO_CONTROL_TO_RESOURCE,
  FACTORIO_RESOURCE_IDS,
  cloneCapytorioMapGenConfig,
  sanitizeCapytorioMapGenConfig,
  type CapytorioMapGenConfig,
  type FactorioResourceId,
} from '../core/CapytorioMapExchangeCodec';
import {
  FactorioNoise,
  FactorioPreview,
  SPACE_AGE_NOISE_DATA,
  type FactorioMapGenSettings,
  type FactorioPreviewRenderer,
} from './noiseWasm/index'
import {
  isWasmSpawnerEntityName,
  normalizeWasmTileName,
  toNativeWasmEntityName,
  toWasmCliffControlKey,
  toWasmNoisePlanetName,
} from '../core/CapytorioExternalIdCodec';
import {
  CLIFF_TERRACE_SUPPORT_FADE_RADIUS_TILES,
  computeCapytorioBaseGroundReliefY,
  computeCapytorioTerraceElevationY,
  computeCliffTerraceSupportWeight,
  getFactorioCliffOutwardNormal,
} from './CapytorioTerrainRelief';
import {
  CAPYTORIO_ORE_CLIPMAP_RGB,
  CAPYTORIO_TREE_CLIPMAP_RGB,
} from './CapytorioOrbitalLodMath';
import {
  bakeCapytorioMacroClipmapChunkRGBA,
  resetMacroTerrainKernelCache,
} from './CapytorioMacroTerrainKernel';
import {
  isCapytorioPlanetId,
  type CapytorioLiquidKind,
  type CapytorioPlanetId,
} from '../../engine/OrbitalFlightPhysics';

export type CapytorioTerrainType =
  | 'lush_grass'
  | 'grass'
  | 'dirt'
  | 'sand'
  | 'red_desert'
  | 'shallow_water'
  | 'river'
  | 'lake'
  | 'ocean';

export interface CapytorioTerrainSample {
  type: CapytorioTerrainType;
  isWater: boolean;
  /** Liquid medium when isWater is true (water, lava, marsh, heavy_oil, ammonia) */
  liquidKind?: CapytorioLiquidKind;
  /** World Y elevation in meters (-0.02 flat buildable land .. -0.86 deep ocean bed) */
  elevationY: number;
  /** Normalized water depth 0 (dry land) .. 1 (deep pelagic ocean) */
  waterDepth: number;
  /** Normalized shoreline sand blend 0 (inland biome) .. 1 (coastal shoreline sand) */
  sandBlend: number;
  /** Climate moisture 0 (arid desert) .. 1 (lush emerald meadow) */
  moisture: number;
  /** Climate aux 0 (cool olive/clay) .. 1 (warm terracotta/red desert) */
  aux: number;
  /** Exact Factorio tile visual RGB (0..1 linear-ready daylight albedo) */
  colorR?: number;
  colorG?: number;
  colorB?: number;
  /** Underlying Factorio tile prototype name (e.g. 'grass-1', 'lava-hot', 'oil-ocean-deep') */
  factorioTileName?: string;
}

/**
 * Compact tree/flora species style codes derived directly from Factorio's tree & alien flora prototypes.
 * 0 = none, 1 = lush green (tree-01..05), 2 = olive/pine (tree-06..09),
 * 3 = autumn red (*-red), 4 = warm brown (*-brown), 5 = desert dry/dead (dead-*, dry-*)
 */
export type CapytorioTreeStyleCode = 0 | 1 | 2 | 3 | 4 | 5;

export interface CapytorioTreeSample {
  hasTree: boolean;
  style: CapytorioTreeStyleCode;
  /** Exact Factorio off-grid sub-tile X offset in [-0.5, +0.5) tiles */
  offsetX: number;
  /** Exact Factorio off-grid sub-tile Z offset in [-0.5, +0.5) tiles */
  offsetZ: number;
}

export function isCapytorioWaterTerrain(type: CapytorioTerrainType): boolean {
  return type === 'shallow_water' || type === 'river' || type === 'lake' || type === 'ocean';
}

// ---------------------------------------------------------------------------
// Factorio Tile Metadata Lookup (Daylight-Calibrated 3D PBR Albedo + Biome)
// ---------------------------------------------------------------------------

interface FactorioTileMeta {
  terrainType: CapytorioTerrainType;
  isWater: boolean;
  liquidKind?: CapytorioLiquidKind;
  waterDepth: number;
  elevationY: number;
  sandBlend: number;
  moisture: number;
  aux: number;
  r: number;
  g: number;
  b: number;
}

const FACTORIO_TILE_META_BY_NAME: Readonly<Record<string, FactorioTileMeta>> = {
  deepwater: {
    terrainType: 'ocean',
    isWater: true,
    liquidKind: 'water',
    waterDepth: 0.92,
    elevationY: -0.82,
    sandBlend: 0,
    moisture: 1.0,
    aux: 0.5,
    r: 0.04,
    g: 0.22,
    b: 0.42,
  },
  water: {
    terrainType: 'lake',
    isWater: true,
    liquidKind: 'water',
    waterDepth: 0.42,
    elevationY: -0.46,
    sandBlend: 0,
    moisture: 1.0,
    aux: 0.5,
    r: 0.12,
    g: 0.46,
    b: 0.62,
  },
  'grass-1': {
    terrainType: 'lush_grass',
    isWater: false,
    waterDepth: 0,
    elevationY: -0.02,
    sandBlend: 0,
    moisture: 0.86,
    aux: 0.28,
    r: 0.21,
    g: 0.43,
    b: 0.14,
  },
  'grass-2': {
    terrainType: 'lush_grass',
    isWater: false,
    waterDepth: 0,
    elevationY: -0.02,
    sandBlend: 0,
    moisture: 0.72,
    aux: 0.34,
    r: 0.27,
    g: 0.44,
    b: 0.16,
  },
  'grass-3': {
    terrainType: 'grass',
    isWater: false,
    waterDepth: 0,
    elevationY: -0.02,
    sandBlend: 0,
    moisture: 0.58,
    aux: 0.40,
    r: 0.31,
    g: 0.43,
    b: 0.20,
  },
  'grass-4': {
    terrainType: 'grass',
    isWater: false,
    waterDepth: 0,
    elevationY: -0.02,
    sandBlend: 0,
    moisture: 0.48,
    aux: 0.46,
    r: 0.35,
    g: 0.40,
    b: 0.22,
  },
  'dirt-1': {
    terrainType: 'dirt',
    isWater: false,
    waterDepth: 0,
    elevationY: -0.02,
    sandBlend: 0.15,
    moisture: 0.34,
    aux: 0.36,
    r: 0.64,
    g: 0.52,
    b: 0.33,
  },
  'dirt-2': {
    terrainType: 'dirt',
    isWater: false,
    waterDepth: 0,
    elevationY: -0.02,
    sandBlend: 0.12,
    moisture: 0.36,
    aux: 0.40,
    r: 0.60,
    g: 0.47,
    b: 0.30,
  },
  'dirt-3': {
    terrainType: 'dirt',
    isWater: false,
    waterDepth: 0,
    elevationY: -0.02,
    sandBlend: 0.08,
    moisture: 0.38,
    aux: 0.42,
    r: 0.56,
    g: 0.43,
    b: 0.27,
  },
  'dirt-4': {
    terrainType: 'dirt',
    isWater: false,
    waterDepth: 0,
    elevationY: -0.02,
    sandBlend: 0.04,
    moisture: 0.40,
    aux: 0.46,
    r: 0.48,
    g: 0.37,
    b: 0.23,
  },
  'dirt-5': {
    terrainType: 'dirt',
    isWater: false,
    waterDepth: 0,
    elevationY: -0.02,
    sandBlend: 0,
    moisture: 0.42,
    aux: 0.48,
    r: 0.43,
    g: 0.33,
    b: 0.21,
  },
  'dirt-6': {
    terrainType: 'dirt',
    isWater: false,
    waterDepth: 0,
    elevationY: -0.02,
    sandBlend: 0,
    moisture: 0.45,
    aux: 0.50,
    r: 0.39,
    g: 0.30,
    b: 0.19,
  },
  'dirt-7': {
    terrainType: 'dirt',
    isWater: false,
    waterDepth: 0,
    elevationY: -0.02,
    sandBlend: 0,
    moisture: 0.48,
    aux: 0.52,
    r: 0.37,
    g: 0.28,
    b: 0.17,
  },
  'dry-dirt': {
    terrainType: 'dirt',
    isWater: false,
    waterDepth: 0,
    elevationY: -0.02,
    sandBlend: 0.10,
    moisture: 0.26,
    aux: 0.48,
    r: 0.51,
    g: 0.41,
    b: 0.26,
  },
  'sand-1': {
    terrainType: 'sand',
    isWater: false,
    waterDepth: 0,
    elevationY: -0.03,
    sandBlend: 0.85,
    moisture: 0.12,
    aux: 0.24,
    r: 0.77,
    g: 0.66,
    b: 0.43,
  },
  'sand-2': {
    terrainType: 'sand',
    isWater: false,
    waterDepth: 0,
    elevationY: -0.025,
    sandBlend: 0.72,
    moisture: 0.16,
    aux: 0.28,
    r: 0.72,
    g: 0.60,
    b: 0.38,
  },
  'sand-3': {
    terrainType: 'sand',
    isWater: false,
    waterDepth: 0,
    elevationY: -0.02,
    sandBlend: 0.55,
    moisture: 0.20,
    aux: 0.32,
    r: 0.65,
    g: 0.53,
    b: 0.34,
  },
  'red-desert-0': {
    terrainType: 'red_desert',
    isWater: false,
    waterDepth: 0,
    elevationY: -0.02,
    sandBlend: 0.18,
    moisture: 0.14,
    aux: 0.88,
    r: 0.59,
    g: 0.37,
    b: 0.22,
  },
  'red-desert-1': {
    terrainType: 'red_desert',
    isWater: false,
    waterDepth: 0,
    elevationY: -0.02,
    sandBlend: 0.22,
    moisture: 0.18,
    aux: 0.80,
    r: 0.64,
    g: 0.42,
    b: 0.25,
  },
  'red-desert-2': {
    terrainType: 'red_desert',
    isWater: false,
    waterDepth: 0,
    elevationY: -0.02,
    sandBlend: 0.26,
    moisture: 0.22,
    aux: 0.74,
    r: 0.67,
    g: 0.47,
    b: 0.29,
  },
  'red-desert-3': {
    terrainType: 'red_desert',
    isWater: false,
    waterDepth: 0,
    elevationY: -0.02,
    sandBlend: 0.32,
    moisture: 0.26,
    aux: 0.68,
    r: 0.71,
    g: 0.52,
    b: 0.33,
  },
};

const FALLBACK_GRASS_META: FactorioTileMeta = FACTORIO_TILE_META_BY_NAME['grass-2'];

export const ALL_SPACE_AGE_RESOURCE_IDS: readonly CapytorioItemId[] = [
  ...FACTORIO_RESOURCE_IDS, // 0..5: iron_ore, copper_ore, coal, stone, crude_oil, uranium_ore
  'calcite',                // 6
  'tungsten_ore',           // 7
  'sulfuric_acid',          // 8
  'scrap',                  // 9
  'lithium_brine',          // 10
  'fluorine',               // 11
];

const RESOURCE_ID_TO_INDEX: Readonly<Record<string, number>> = {
  iron_ore: 0,
  copper_ore: 1,
  coal: 2,
  stone: 3,
  crude_oil: 4,
  uranium_ore: 5,
  calcite: 6,
  tungsten_ore: 7,
  sulfuric_acid: 8,
  scrap: 9,
  lithium_brine: 10,
  fluorine: 11,
};

const SPACE_AGE_ENTITY_TO_RESOURCE: Readonly<Record<string, CapytorioItemId>> = {
  ...FACTORIO_CONTROL_TO_RESOURCE,
  calcite: 'calcite',
  'tungsten-ore': 'tungsten_ore',
  'sulfuric-acid-geyser': 'sulfuric_acid',
  scrap: 'scrap',
  'lithium-brine': 'lithium_brine',
  'fluorine-vent': 'fluorine',
};

const RESOURCE_ID_TO_ENTITY_NAME: Readonly<Record<string, string>> = (() => {
  const out: Record<string, string> = {};
  for (const [entName, resId] of Object.entries(SPACE_AGE_ENTITY_TO_RESOURCE)) {
    if (!(resId in out)) out[resId] = entName;
  }
  return out;
})();

function srgbByteToLinear(c: number): number {
  const n = Math.max(0, Math.min(1, c / 255));
  return n <= 0.04045 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
}

/**
 * Resolves calibrated daylight 3D PBR tile metadata for all 102 Factorio Base & Space Age tiles
 * (Capys World, Lava World, Swamp World, Zappy World, Penguin World). Uses hand-calibrated Capys World presets first and
 * synthesizes faithful linear RGB + liquid classification from Factorio's extracted tile palette.
 */
function buildTileMetaForFactorioTile(
  name: string,
  srgbColor?: [number, number, number]
): FactorioTileMeta {
  const preset = FACTORIO_TILE_META_BY_NAME[name];
  if (preset) return preset;

  const rByte = srgbColor ? srgbColor[0] : 112;
  const gByte = srgbColor ? srgbColor[1] : 112;
  const bByte = srgbColor ? srgbColor[2] : 108;
  // Brighten Factorio's dark map-chart sRGB gently so 3D daylight PBR ground matches Capys World brightness
  const lr = Math.min(0.95, srgbByteToLinear(rByte) * 1.48 + 0.035);
  const lg = Math.min(0.95, srgbByteToLinear(gByte) * 1.48 + 0.035);
  const lb = Math.min(0.95, srgbByteToLinear(bByte) * 1.48 + 0.035);

  if (name === 'lava-hot' || name === 'lava') {
    const isHot = name === 'lava-hot';
    return {
      terrainType: isHot ? 'ocean' : 'lake',
      isWater: true,
      liquidKind: 'lava',
      waterDepth: isHot ? 0.9 : 0.45,
      elevationY: isHot ? -0.68 : -0.44,
      sandBlend: 0,
      moisture: 0,
      aux: 1.0,
      r: isHot ? 0.96 : 0.64,
      g: isHot ? 0.50 : 0.18,
      b: isHot ? 0.14 : 0.05,
    };
  }
  if (name === 'oil-ocean-deep' || name === 'oil-ocean-shallow') {
    const isDeep = name === 'oil-ocean-deep';
    return {
      terrainType: isDeep ? 'ocean' : 'lake',
      isWater: true,
      liquidKind: 'heavy_oil',
      waterDepth: isDeep ? 0.88 : 0.42,
      elevationY: isDeep ? -0.76 : -0.42,
      sandBlend: 0,
      moisture: 0.4,
      aux: 0.4,
      r: isDeep ? 0.11 : 0.19,
      g: isDeep ? 0.05 : 0.09,
      b: isDeep ? 0.09 : 0.13,
    };
  }
  if (name === 'ammoniacal-ocean' || name === 'ammoniacal-ocean-2' || name === 'brash-ice') {
    const isBrash = name === 'brash-ice';
    return {
      terrainType: isBrash ? 'shallow_water' : 'ocean',
      isWater: true,
      liquidKind: 'ammonia',
      waterDepth: isBrash ? 0.28 : 0.88,
      elevationY: isBrash ? -0.32 : -0.78,
      sandBlend: 0,
      moisture: 0.9,
      aux: 0.5,
      r: isBrash ? 0.12 : 0.03,
      g: isBrash ? 0.24 : 0.04,
      b: isBrash ? 0.34 : 0.11,
    };
  }
  if (name === 'swamp-deep-lake' || name.startsWith('wetland-')) {
    const isDeep = name === 'swamp-deep-lake';
    return {
      terrainType: isDeep ? 'ocean' : 'shallow_water',
      isWater: true,
      liquidKind: 'marsh',
      waterDepth: isDeep ? 0.9 : 0.36,
      elevationY: isDeep ? -0.78 : -0.36,
      sandBlend: 0,
      moisture: 0.95,
      aux: 0.6,
      r: isDeep ? 0.04 : Math.min(0.6, lr),
      g: isDeep ? 0.14 : Math.min(0.65, lg),
      b: isDeep ? 0.22 : Math.min(0.65, lb),
    };
  }
  if (name === 'empty-space') {
    return {
      terrainType: 'ocean',
      isWater: true,
      waterDepth: 1.0,
      elevationY: -1.0,
      sandBlend: 0,
      moisture: 0,
      aux: 0,
      r: 0.01,
      g: 0.01,
      b: 0.02,
    };
  }

  // Dry Space Age land tiles (volcanic, zappy, swamp lowlands/highlands, penguin ice & snow)
  const isSnowOrIce = name.startsWith('snow-') || name.startsWith('ice-');
  const isZappy = name.startsWith('zappy-');
  const isVolcanic = name.startsWith('volcanic-');
  return {
    terrainType: isSnowOrIce ? 'sand' : isZappy ? 'red_desert' : isVolcanic ? 'dirt' : 'grass',
    isWater: false,
    waterDepth: 0,
    elevationY: -0.02,
    sandBlend: isSnowOrIce || isZappy ? 0.18 : 0.04,
    moisture: isSnowOrIce ? 0.45 : isVolcanic ? 0.2 : 0.55,
    aux: isZappy ? 0.72 : 0.45,
    r: isSnowOrIce ? Math.min(0.92, srgbByteToLinear(rByte) * 1.15 + 0.08) : lr,
    g: isSnowOrIce ? Math.min(0.95, srgbByteToLinear(gByte) * 1.15 + 0.09) : lg,
    b: isSnowOrIce ? Math.min(0.98, srgbByteToLinear(bByte) * 1.12 + 0.10) : lb,
  };
}

export interface CapytorioTerrainDescription {
  name: string;
  subtitle: string;
  hint: string;
  badge: string;
}

function formatFactorioTileTitle(rawName: string): string {
  return rawName
    .replace(/-\d+$/, '')
    .split('-')
    .filter((p) => p.length > 0)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
}

/**
 * Resolves authentic Factorio 2.0 / Space Age tile names, subtitles, badges, and hints for every
 * tile across Capys World, Lava World, Zappy World, Swamp World, Penguin World, Space Platforms, and player tile overlays.
 */
export function describeCapytorioTerrainSample(
  sample: CapytorioTerrainSample,
  overlayKind?: string | null,
  isSpacePlatform?: boolean,
  hasSpaceFoundation?: boolean
): CapytorioTerrainDescription {
  if (overlayKind === 'landfill') {
    return {
      name: 'Landfill',
      subtitle: 'Reclaimed Dry Land · Buildable',
      hint: 'Solid reclaimed earth over former water — ready for factories, belts, and rails',
      badge: 'Buildable',
    };
  }
  if (overlayKind === 'stone_brick') {
    return {
      name: 'Stone Path',
      subtitle: 'Paved Stone Brick · 130% Speed',
      hint: 'Grants 130% walking and ground-vehicle speed — build or pave over anytime',
      badge: '130% Speed',
    };
  }
  if (overlayKind === 'ice_platform') {
    return {
      name: 'Ice Platform',
      subtitle: 'Unpaved Ice Platform · Needs Concrete',
      hint: 'Lay Concrete or Refined concrete on top before building on Penguin World',
      badge: 'Ice Platform',
    };
  }
  if (
    overlayKind === 'concrete' ||
    overlayKind === 'hazard_concrete' ||
    overlayKind === 'refined_concrete' ||
    overlayKind === 'refined_hazard_concrete'
  ) {
    const refined =
      overlayKind === 'refined_concrete' || overlayKind === 'refined_hazard_concrete';
    const hazard =
      overlayKind === 'hazard_concrete' || overlayKind === 'refined_hazard_concrete';
    const speedPct = refined ? '150%' : '140%';
    return {
      name: refined
        ? hazard
          ? 'Refined Hazard Concrete'
          : 'Refined Concrete'
        : hazard
          ? 'Hazard Concrete'
          : 'Concrete',
      subtitle: `Paved Concrete · ${speedPct} Speed`,
      hint: `Grants ${speedPct} walking and ground-vehicle speed — select a building from quickbar to place`,
      badge: `${speedPct} Speed`,
    };
  }
  if (overlayKind === 'foundation') {
    return {
      name: 'Foundation',
      subtitle: 'Heavy Foundation · 120% Speed',
      hint: 'Paved heavy foundation over planetary liquid — ready for factories',
      badge: 'Buildable',
    };
  }
  if (
    overlayKind === 'artificial_yuzu_soil' ||
    overlayKind === 'artificial_lotus_soil' ||
    overlayKind === 'overgrowth_yuzu_soil' ||
    overlayKind === 'overgrowth_lotus_soil'
  ) {
    const isYuzu = overlayKind.includes('yuzu');
    const isOvergrowth = overlayKind.startsWith('overgrowth');
    return {
      name: `${isOvergrowth ? 'Overgrowth' : 'Artificial'} ${isYuzu ? 'Yuzu melon' : 'Lotus nut'} Soil`,
      subtitle: `${isOvergrowth ? 'Bio-Enriched' : 'Cultivated'} ${isYuzu ? 'Yuzu melon' : 'Lotus nut'} Soil · Buildable`,
      hint: `Plant ${isYuzu ? 'Yuzu melon' : 'Lotus nut'} trees with an Agricultural tower or build here`,
      badge: 'Fertile Soil',
    };
  }

  if (isSpacePlatform) {
    return hasSpaceFoundation
      ? {
          name: 'Space Platform Foundation',
          subtitle: 'Conductive Orbital Deck · Buildable',
          hint: 'Zero-gravity deck powers buildings directly without electric poles',
          badge: 'Platform',
        }
      : {
          name: 'Empty Space',
          subtitle: 'Zero-Gravity Vacuum · Unbuildable',
          hint: 'Expand your deck with Space platform foundation',
          badge: 'Space',
        };
  }

  const raw = sample.factorioTileName ?? '';
  if (raw === 'empty-space') {
    return {
      name: 'Empty Space',
      subtitle: 'Zero-Gravity Vacuum · Unbuildable',
      hint: 'Expand your deck with Space platform foundation',
      badge: 'Space',
    };
  }

  // Planetary liquid tiles (Lava World Lava, Zappy World Oil Ocean, Penguin World Ammoniacal Ocean, Swamp World Marsh, Capys World Water)
  if (raw === 'lava' || raw === 'lava-hot' || sample.liquidKind === 'lava') {
    const isHot = raw === 'lava-hot';
    return {
      name: isHot ? 'Lava (Hot)' : 'Lava',
      subtitle: isHot ? 'Deep Molten Lava · 1,500 °C' : 'Molten Lava · 1,500 °C',
      hint: 'Place an Offshore pump on the shoreline for 1,500 °C Lava, or pave with Foundation',
      badge: 'Lava',
    };
  }
  if (raw === 'oil-ocean-shallow' || raw === 'oil-ocean-deep' || sample.liquidKind === 'heavy_oil') {
    const isDeep = raw === 'oil-ocean-deep';
    return {
      name: isDeep ? 'Deep Oil Ocean' : 'Oil Ocean',
      subtitle: isDeep ? 'Deep Oil Ocean · Heavy Oil' : 'Shallow Oil Ocean · Heavy Oil',
      hint: 'Pump Heavy oil at plateau shores, bridge with Elevated rail supports, or hover in Mech armor',
      badge: 'Oil Ocean',
    };
  }
  if (
    raw === 'ammoniacal-ocean' ||
    raw === 'ammoniacal-ocean-2' ||
    raw === 'brash-ice' ||
    sample.liquidKind === 'ammonia'
  ) {
    const isBrash = raw === 'brash-ice';
    return {
      name: isBrash ? 'Brash Ice' : 'Ammoniacal Ocean',
      subtitle: isBrash ? 'Frozen Ammonia Shallows · -100 °C' : 'Ammoniacal Ocean · -100 °C',
      hint: 'Pave with Ice platform + Concrete (or Foundation), or pump Ammoniacal solution at the shore',
      badge: 'Ammonia Ocean',
    };
  }
  if (raw === 'swamp-deep-lake' || raw.startsWith('wetland-') || sample.liquidKind === 'marsh') {
    if (raw === 'swamp-deep-lake') {
      return {
        name: 'Swamp World Deep Lake',
        subtitle: 'Deep Marsh Lake · Water Source',
        hint: 'Place an Offshore pump along the marsh shore for Water',
        badge: 'Marsh',
      };
    }
    if (raw === 'wetland-yuzu-melon' || raw === 'wetland-lotus-nut') {
      const isYuzu = raw === 'wetland-yuzu-melon';
      return {
        name: isYuzu ? 'Yuzu melon Wetland' : 'Lotus nut Wetland',
        subtitle: 'Shallow Marsh Wetland · Needs Soil',
        hint: `Cover with Artificial ${isYuzu ? 'yuzu' : 'lotus'} soil for farming or pump Water along the edge`,
        badge: 'Marsh',
      };
    }
    return {
      name: raw ? formatFactorioTileTitle(raw) : 'Swamp World Wetland',
      subtitle: 'Swamp World Marsh Wetland · Water Source',
      hint: 'Pump Water along the marsh edge or route underground belts beneath',
      badge: 'Marsh',
    };
  }
  if (sample.isWater) {
    if (raw === 'deepwater' || sample.type === 'ocean') {
      return {
        name: 'Deep Ocean',
        subtitle: 'Open Sea · Unbuildable Water',
        hint: 'Natural coastal frontier — place an Offshore pump along the shore',
        badge: 'Water',
      };
    }
    if (sample.type === 'shallow_water') {
      return {
        name: 'Coastal Shallows',
        subtitle: 'Shallow Shoreline Water',
        hint: 'Place an Offshore pump along the shore or route underground belts beneath',
        badge: 'Water',
      };
    }
    return {
      name: 'Freshwater Lake',
      subtitle: 'Inland Lake · Water Source',
      hint: 'Place an Offshore pump along the lake shore',
      badge: 'Water',
    };
  }

  // Space Age solid / buildable tiles
  if (raw === 'natural-yuzu-soil' || raw === 'natural-lotus-soil') {
    const isYuzu = raw === 'natural-yuzu-soil';
    return {
      name: isYuzu ? 'Natural Yuzu melon Soil' : 'Natural Lotus nut Soil',
      subtitle: isYuzu ? 'Fertile Yuzu melon Soil · Buildable' : 'Fertile Lotus nut Soil · Buildable',
      hint: `Ideal for Agricultural towers growing ${isYuzu ? 'Yuzu melon' : 'Lotus nut'} trees`,
      badge: 'Fertile Soil',
    };
  }
  if (raw.startsWith('volcanic-')) {
    return {
      name: formatFactorioTileTitle(raw),
      subtitle: 'Lava World Volcanic Ground · Buildable',
      hint: 'Solid volcanic terrain — select a building from quickbar to place',
      badge: 'Buildable',
    };
  }
  if (raw.startsWith('zappy-')) {
    return {
      name: formatFactorioTileTitle(raw),
      subtitle: 'Zappy World Plateau · Buildable',
      hint: 'Elevated scrap plateau — protect machines with Lightning rods or collectors',
      badge: 'Buildable',
    };
  }
  if (raw.startsWith('ice-') || raw.startsWith('snow-')) {
    const title =
      raw === 'ice-smooth'
        ? 'Smooth Ice'
        : raw === 'ice-rough'
          ? 'Rough Ice'
          : formatFactorioTileTitle(raw);
    return {
      name: title,
      subtitle: 'Frozen Penguin World Surface · Buildable',
      hint: 'Place heated Heat pipes (>= 30 °C) beside buildings to prevent freezing',
      badge: 'Buildable',
    };
  }
  if (
    raw.startsWith('highland-') ||
    raw.startsWith('midland-') ||
    raw.startsWith('lowland-') ||
    raw === 'pit-rock'
  ) {
    return {
      name: formatFactorioTileTitle(raw),
      subtitle: 'Swamp World Terrain · Buildable',
      hint: 'Solid Swamp World ground — select a building from quickbar to place',
      badge: 'Buildable',
    };
  }

  // Capys World solid biomes
  if (sample.type === 'lush_grass') {
    return {
      name: 'Lush Meadow',
      subtitle: 'Fertile Buildable Terrain',
      hint: 'Rich emerald biome — select a building from quickbar to place',
      badge: 'Buildable',
    };
  }
  if (sample.type === 'dirt') {
    return {
      name: 'Dry Dirt',
      subtitle: 'Arid Buildable Plains',
      hint: 'Solid dry ground ideal for wide factory layouts',
      badge: 'Buildable',
    };
  }
  if (sample.type === 'sand') {
    return {
      name: 'Golden Sand',
      subtitle: 'Buildable Desert & Shore',
      hint: 'Build along dunes or place an Offshore pump by the shore',
      badge: 'Buildable',
    };
  }
  if (sample.type === 'red_desert') {
    return {
      name: 'Red Desert',
      subtitle: 'Terracotta Mesa · Buildable',
      hint: 'Warm arid plateau — great for solar fields and rail hubs',
      badge: 'Buildable',
    };
  }
  return {
    name: 'Meadow Grass',
    subtitle: 'Buildable Terrain',
    hint: 'Select a building from quickbar to place',
    badge: 'Buildable',
  };
}

function classifyCapytorioTreeStyle(name: string): CapytorioTreeStyleCode {
  if (name.startsWith('dead-') || name.startsWith('dry-') || name.includes('ashland')) return 5;
  if (name.endsWith('-red') || name.includes('boompuff') || name.includes('lotus-stem')) return 3;
  if (name.endsWith('-brown') || name.includes('yuzu-melon') || name.includes('funneltrunk')) return 4;
  if (
    name === 'tree-06' ||
    name === 'tree-07' ||
    name === 'tree-08' ||
    name === 'tree-09' ||
    name.includes('stingfrond') ||
    name.includes('sunnycomb')
  ) {
    return 2;
  }
  return 1;
}

// ---------------------------------------------------------------------------
// Active Factorio MapGen Kernel & O(1) 32x32 Chunk LRU Cache
// ---------------------------------------------------------------------------

const CHUNK_SIZE = 32;
const CHUNK_TILES = CHUNK_SIZE * CHUNK_SIZE;
const MAX_CACHED_FULL_CHUNKS = 2048;
const MAX_CACHED_OVERVIEW_CHUNKS = 128;

const EMPTY_SPAWNER_COORDS = new Int16Array(0);
const EMPTY_CLIFF_TILE_INDICES = new Uint16Array(0);

/** Guaranteed cliff-free starting sanctuary radius (tiles) around `(0, 0)` on Capys World so starter tutorials and ore patches are never blocked. */
export const CAPYTORIO_CAPYS_WORLD_CLIFF_SANCTUARY_RADIUS = 42;
/** Guaranteed cliff-free landing zone radius (tiles) around `(0, 0)` on Space Age planets (Lava World, Swamp World, Zappy World). */
export const CAPYTORIO_PLANET_CLIFF_SANCTUARY_RADIUS = 24;

const EMPTY_CLIFF_MASK = new Uint8Array(CHUNK_TILES);
const EMPTY_CLIFF_TERRACE = new Int16Array(CHUNK_TILES);
const EMPTY_ZERO_TERRACE_WEIGHT = new Uint8Array(CHUNK_TILES);
const FULL_TERRACE_WEIGHT = new Uint8Array(CHUNK_TILES).fill(255);
const CLIFF_EVAL_XS = new Float32Array(CHUNK_TILES);
const CLIFF_EVAL_YS = new Float32Array(CHUNK_TILES);

/** Aligned 4-tile cliffiness lattice matching Factorio's 4x4 cliff cell grid (`32 + 2*44 = 120` -> `31x31`). */
const CLIFF_REGION_STEP = 4;
const CLIFF_REGION_PAD_CELLS = Math.ceil(CLIFF_TERRACE_SUPPORT_FADE_RADIUS_TILES / CLIFF_REGION_STEP);
const CLIFF_REGION_CHUNK_CELLS = CHUNK_SIZE / CLIFF_REGION_STEP;
const CLIFF_REGION_GRID_W = CLIFF_REGION_CHUNK_CELLS + CLIFF_REGION_PAD_CELLS * 2 + 1;
const CLIFF_REGION_GRID_TOTAL = CLIFF_REGION_GRID_W * CLIFF_REGION_GRID_W;
const CLIFF_REGION_CORNER_W = CLIFF_REGION_CHUNK_CELLS + 1;
const CLIFF_REGION_INF_DIST = 10000;
const CLIFF_REGION_LATTICE_XS = new Float32Array(CLIFF_REGION_GRID_TOTAL);
const CLIFF_REGION_LATTICE_YS = new Float32Array(CLIFF_REGION_GRID_TOTAL);
const CLIFF_REGION_COL_DY = new Int32Array(CLIFF_REGION_GRID_TOTAL);
const CLIFF_REGION_CORNER_WEIGHTS = new Float32Array(CLIFF_REGION_CORNER_W * CLIFF_REGION_CORNER_W);

const OVERVIEW_CLIFF_GRID_W = CHUNK_SIZE + 1;
const OVERVIEW_CLIFF_GRID_TOTAL = OVERVIEW_CLIFF_GRID_W * OVERVIEW_CLIFF_GRID_W;
const OVERVIEW_CLIFF_XS = new Float32Array(OVERVIEW_CLIFF_GRID_TOTAL);
const OVERVIEW_CLIFF_YS = new Float32Array(OVERVIEW_CLIFF_GRID_TOTAL);
const OVERVIEW_CLIFF_TERRACE = new Int16Array(OVERVIEW_CLIFF_GRID_TOTAL);
const OVERVIEW_CLIFF_ACTIVE = new Uint8Array(OVERVIEW_CLIFF_GRID_TOTAL);

function buildChunkCliffTileIndices(cliffMask: Uint8Array): Uint16Array {
  let count = 0;
  for (let i = 0; i < cliffMask.length; i++) {
    if (cliffMask[i] > 0) count++;
  }
  if (count === 0) return EMPTY_CLIFF_TILE_INDICES;
  const indices = new Uint16Array(count);
  let w = 0;
  for (let i = 0; i < cliffMask.length; i++) {
    if (cliffMask[i] > 0) {
      indices[w++] = i;
    }
  }
  return indices;
}

function computeChunkUniformSummary(
  tileMetaById: readonly FactorioTileMeta[],
  tileIds: Int16Array,
  cliffTerrace: Int16Array,
  cliffTerraceWeight: Uint8Array
): { hasWater: boolean; uniformTerrace: number; uniformTerraceWeight: number } {
  let hasWater = false;
  const firstTerrace = cliffTerrace.length > 0 ? cliffTerrace[0] : 0;
  const firstWeight = cliffTerraceWeight.length > 0 ? cliffTerraceWeight[0] : 255;
  let uniformT = true;
  let uniformW = firstWeight === 0 || firstWeight === 255;
  const n = tileIds.length;
  for (let i = 0; i < n; i++) {
    const meta = tileMetaById[tileIds[i] ?? 0];
    if (meta && meta.isWater) {
      hasWater = true;
      uniformT = false;
      uniformW = false;
      break;
    }
    if (uniformT && cliffTerrace.length === n && cliffTerrace[i] !== firstTerrace) {
      uniformT = false;
    }
    if (uniformW && cliffTerraceWeight.length === n && cliffTerraceWeight[i] !== firstWeight) {
      uniformW = false;
    }
  }
  return {
    hasWater,
    uniformTerrace: uniformT ? firstTerrace : -1,
    uniformTerraceWeight: uniformW ? firstWeight : -1,
  };
}

interface CachedNauvisChunk {
  cx: number;
  cy: number;
  tileIds: Int16Array;
  resKind: Int8Array;
  resAmount: Int32Array;
  treeStyle: Uint8Array;
  treeOffX: Int8Array;
  treeOffZ: Int8Array;
  /** Packed [gx0, gz0, gx1, gz1, ...] of authentic Factorio wild Sausage Dog kennels in this chunk. */
  spawnerCoords: Int16Array;
  /** Per-tile procedural cliff code (`0` = none, `1..20` = exact Factorio CliffOrientation index + 1). */
  cliffMask: Uint8Array;
  /** Local tile indices (`0..1023`) where `cliffMask[idx] > 0` for fast chunk-level cliff rendering. */
  cliffTileIndices: Uint16Array;
  /** Quantized Factorio contour terrace level per tile (`0, 1, 2...` above cliff_elevation_0). */
  cliffTerrace: Int16Array;
  /** Quantized `0..255` regional cliff-terrace support weight (`0` = flat cliff-free plain, `255` = full cliff terrace). */
  cliffTerraceWeight: Uint8Array;
  /** True if any tile in this 32x32 chunk is water/liquid. */
  hasWater: boolean;
  /** Uniform contour terrace index across all 1024 tiles if dry and single-terrace, otherwise `-1`. */
  uniformTerrace: number;
  /** Uniform cliff-terrace support weight (`0` or `255`) across all 1024 tiles if uniform, otherwise `-1`. */
  uniformTerraceWeight: number;
  /** True once procedural cliff mask, terrace levels, and uniform terrace summaries have been materialized. */
  cliffsReady: boolean;
  /** Lazily populated 32x32 base ground height cache (relief + uniform terrace) for O(1) interior queries. */
  baseHeightCache: Float32Array | null;
  /** Surface ID for which `baseHeightCache` was computed. */
  baseHeightCacheSurfaceId: string;
}

export interface CapytorioChunkResourceSummary {
  resource: CapytorioItemId;
  minGx: number;
  maxGx: number;
  minGz: number;
  maxGz: number;
  sumGx: number;
  sumGz: number;
  tileCount: number;
  totalBaseAmount: number;
}

const EMPTY_SPARSE_RESOURCES = new Int32Array(0);
const EMPTY_CHUNK_SUMMARIES: ReadonlyArray<CapytorioChunkResourceSummary> = Object.freeze([]);
const MAX_CACHED_RESOURCE_CHUNKS = 65_536;

interface CompiledWorldKernel {
  planetId: CapytorioPlanetId;
  config: CapytorioMapGenConfig;
  mgs: FactorioMapGenSettings;
  fullRenderer: FactorioPreviewRenderer;
  cliffElevProg: ReturnType<typeof FactorioNoise.compile> | null;
  cliffinessProg: ReturnType<typeof FactorioNoise.compile> | null;
  cliffElev0: number;
  cliffElevInterval: number;
  overviewRenderers: Map<number, FactorioPreviewRenderer>;
  tileNames: string[];
  tileMetaById: FactorioTileMeta[];
  safeSolidTileId: number;
  fullChunks: Map<number, CachedNauvisChunk>;
  /** Lightweight sparse `[tileIdx, rIdx, amount, ...]` cache for far-ring resource scans without cliff/tree overhead. */
  resourceChunks: Map<number, Int32Array>;
  /** Pre-clustered per-chunk resource patch summaries (computed once per 32x32 chunk for zero-GC Map Search). */
  resourceChunkSummaries: Map<number, ReadonlyArray<CapytorioChunkResourceSummary>>;
  /** Per-entity negative probe cache (chunk keys proven to have max probability <= 0 for that resource). */
  emptyResourceProbes: Map<string, Set<number>>;
  resourceChunkScanCount: number;
  overviewChunks: Map<string, Int16Array>;
  clipmapRgbaChunks: Map<string, Uint8Array>;
  lastFullCx: number;
  lastFullCy: number;
  lastFullChunk: CachedNauvisChunk | null;
}

function buildFactorioMgsFromConfig(
  cfg: CapytorioMapGenConfig,
  planetId: CapytorioPlanetId = 'capys_world'
): FactorioMapGenSettings {
  const cliffFreq = cfg.cliffFrequency ?? 1;
  const cliffRich = cfg.cliffRichness ?? 1;
  if (planetId !== 'capys_world') {
    if (planetId === 'penguin_world') {
      return {
        seed: cfg.seed >>> 0,
        starting_area: cfg.startingArea,
      };
    }
    const autoplace: Record<string, { frequency?: number; size?: number; richness?: number }> = {};
    autoplace[toWasmCliffControlKey(planetId)] = {
      frequency: cliffFreq,
      size: cliffRich > 0 ? cliffRich : 0,
    };
    return {
      seed: cfg.seed >>> 0,
      starting_area: cfg.startingArea,
      autoplace_controls: autoplace,
      cliff_settings: { richness: cliffRich },
    };
  }
  const pen: Record<string, string | number> = {
    'control:moisture:frequency': String(cfg.moistureScale),
    'control:moisture:bias': String(cfg.moistureBias),
    'control:aux:frequency': String(cfg.auxScale),
    'control:aux:bias': String(cfg.auxBias),
  };
  if (cfg.mapType === 'island') {
    pen.elevation = 'elevation_island';
  }

  return {
    seed: cfg.seed >>> 0,
    starting_area: cfg.startingArea,
    autoplace_controls: {
      water: { frequency: cfg.waterScale, size: cfg.waterCoverage },
      trees: { frequency: cfg.treesFrequency, size: cfg.treesSize },
      'iron-ore': {
        frequency: cfg.resources.iron_ore.frequency,
        size: cfg.resources.iron_ore.size,
        richness: cfg.resources.iron_ore.richness,
      },
      'copper-ore': {
        frequency: cfg.resources.copper_ore.frequency,
        size: cfg.resources.copper_ore.size,
        richness: cfg.resources.copper_ore.richness,
      },
      coal: {
        frequency: cfg.resources.coal.frequency,
        size: cfg.resources.coal.size,
        richness: cfg.resources.coal.richness,
      },
      stone: {
        frequency: cfg.resources.stone.frequency,
        size: cfg.resources.stone.size,
        richness: cfg.resources.stone.richness,
      },
      'crude-oil': {
        frequency: cfg.resources.crude_oil.frequency,
        size: cfg.resources.crude_oil.size,
        richness: cfg.resources.crude_oil.richness,
      },
      'uranium-ore': {
        frequency: cfg.resources.uranium_ore.frequency,
        size: cfg.resources.uranium_ore.size,
        richness: cfg.resources.uranium_ore.richness,
      },
      // Authentic Factorio Capys World enemy-base autoplace drives Meadow Sausage Dog Kennel placement
      // strictly outside the Factorio starting area; enable procedural cliffs (guarded by r >= 42 sanctuary).
      'enemy-base': {
        frequency: (cfg.sausageDogKennelFrequency ?? 1) > 0 ? (cfg.sausageDogKennelFrequency ?? 1) : 1,
        size: (cfg.sausageDogKennelFrequency ?? 1) > 0 ? 1 : 0,
      },
      rocks: { frequency: 1, size: 0 },
      [toWasmCliffControlKey('capys_world')]: {
        frequency: cliffFreq,
        size: cliffRich > 0 ? cliffRich : 0,
      },
    },
    cliff_settings: { richness: cliffRich },
    property_expression_names: pen,
  };
}

const MAX_CACHED_KERNELS = 6;

function quantizeMapGenFloat(v: number): number {
  return Math.round(v * 10000) || 0;
}

function serializeCapytorioMapGenKey(
  cfg: CapytorioMapGenConfig,
  planetId: CapytorioPlanetId = 'capys_world'
): string {
  if (planetId !== 'capys_world') {
    return `${planetId}|${cfg.seed}|${quantizeMapGenFloat(cfg.startingArea)}|${quantizeMapGenFloat(cfg.cliffFrequency ?? 1)}|${quantizeMapGenFloat(cfg.cliffRichness ?? 1)}`;
  }
  const parts: Array<string | number> = [
    planetId,
    cfg.seed,
    cfg.mapType,
    quantizeMapGenFloat(cfg.waterScale),
    quantizeMapGenFloat(cfg.waterCoverage),
    quantizeMapGenFloat(cfg.startingArea),
    quantizeMapGenFloat(cfg.moistureScale),
    quantizeMapGenFloat(cfg.moistureBias),
    quantizeMapGenFloat(cfg.auxScale),
    quantizeMapGenFloat(cfg.auxBias),
    quantizeMapGenFloat(cfg.treesFrequency),
    quantizeMapGenFloat(cfg.treesSize),
    quantizeMapGenFloat(cfg.sausageDogKennelFrequency ?? 1),
    quantizeMapGenFloat(cfg.cliffFrequency ?? 1),
    quantizeMapGenFloat(cfg.cliffRichness ?? 1),
  ];
  for (let i = 0; i < FACTORIO_RESOURCE_IDS.length; i++) {
    const ctrl = cfg.resources[FACTORIO_RESOURCE_IDS[i]];
    parts.push(
      quantizeMapGenFloat(ctrl.frequency),
      quantizeMapGenFloat(ctrl.size),
      quantizeMapGenFloat(ctrl.richness)
    );
  }
  return parts.join('|');
}

const kernelCache = new Map<string, CompiledWorldKernel>();
let kernelCacheHits = 0;
let kernelCacheMisses = 0;
let kernelSameConfigSkips = 0;
let heapResets = 0;

function compileWorldKernel(
  sanitizedConfig: CapytorioMapGenConfig,
  planetId: CapytorioPlanetId = 'capys_world'
): CompiledWorldKernel {
  FactorioNoise.resetHeap();
  resetMacroTerrainKernelCache(false);
  heapResets++;
  const mgs = buildFactorioMgsFromConfig(sanitizedConfig, planetId);
  const noisePlanetName = toWasmNoisePlanetName(planetId);
  const fullRenderer = FactorioPreview.renderer(SPACE_AGE_NOISE_DATA, noisePlanetName, mgs, 1);
  const ps = FactorioPreview.planetSettings(SPACE_AGE_NOISE_DATA, noisePlanetName, mgs);
  const cs = (ps.mgs.cliff_settings ?? {}) as {
    cliff_elevation_0?: number;
    cliff_elevation_interval?: number;
    control?: string;
  };
  const cliffCtlFreq =
    cs.control && ps.mgs.autoplace_controls?.[cs.control]?.frequency !== undefined
      ? ps.mgs.autoplace_controls[cs.control].frequency!
      : (sanitizedConfig.cliffFrequency ?? 1);
  const cliffElev0 = typeof cs.cliff_elevation_0 === 'number' ? cs.cliff_elevation_0 : 10;
  const cliffBaseIv = typeof cs.cliff_elevation_interval === 'number' ? cs.cliff_elevation_interval : 40;
  const cliffElevInterval = Math.max(0.5, cliffBaseIv / Math.max(0.1667, cliffCtlFreq));
  const cliffRich = sanitizedConfig.cliffRichness ?? 1;
  const enableCliffs = planetId !== 'penguin_world' && cliffRich > 0;
  const cliffElevProg = enableCliffs
    ? FactorioNoise.compile(SPACE_AGE_NOISE_DATA, ps.mgs, [{ src: 'cliff_elevation' }])
    : null;
  const cliffinessProg = enableCliffs
    ? FactorioNoise.compile(SPACE_AGE_NOISE_DATA, ps.mgs, [{ src: 'cliffiness' }])
    : null;
  const tileNames = fullRenderer.tileNames.map((n) => normalizeWasmTileName(n));
  const tileMetaById = tileNames.map((name, idx) =>
    buildTileMetaForFactorioTile(name, fullRenderer.tileColors[idx])
  );
  let safeSolidTileId = tileMetaById.findIndex((m) => !m.isWater);
  if (safeSolidTileId < 0) safeSolidTileId = 0;

  return {
    planetId,
    config: sanitizedConfig,
    mgs,
    fullRenderer,
    cliffElevProg,
    cliffinessProg,
    cliffElev0,
    cliffElevInterval,
    overviewRenderers: new Map(),
    tileNames,
    tileMetaById,
    safeSolidTileId,
    fullChunks: new Map(),
    resourceChunks: new Map(),
    resourceChunkSummaries: new Map(),
    emptyResourceProbes: new Map(),
    resourceChunkScanCount: 0,
    overviewChunks: new Map(),
    clipmapRgbaChunks: new Map(),
    lastFullCx: Number.NaN,
    lastFullCy: Number.NaN,
    lastFullChunk: null,
  };
}

const initialDefaultConfig = sanitizeCapytorioMapGenConfig(DEFAULT_CAPYTORIO_MAP_GEN_CONFIG);
let activePlanetId: CapytorioPlanetId = 'capys_world';
let activeConfigPending: CapytorioMapGenConfig = initialDefaultConfig;
let activeKernelKey: string = serializeCapytorioMapGenKey(initialDefaultConfig, activePlanetId);
let activeKernel: CompiledWorldKernel | null = null;
let mapGenRevision = 1;

function ensureActiveKernel(): CompiledWorldKernel {
  if (activeKernel) return activeKernel;
  const compiled = compileWorldKernel(activeConfigPending, activePlanetId);
  kernelCache.set(activeKernelKey, compiled);
  activeKernel = compiled;
  return compiled;
}

export function getCapytorioMapGenRevision(): number {
  return mapGenRevision;
}

export function getActiveCapytorioPlanet(): CapytorioPlanetId {
  return activePlanetId;
}

export function getActiveCapytorioMapGen(): CapytorioMapGenConfig {
  return cloneCapytorioMapGenConfig(activeKernel ? activeKernel.config : activeConfigPending);
}

function activateKernelForConfigAndPlanet(
  config: CapytorioMapGenConfig,
  planetId: CapytorioPlanetId
): CapytorioMapGenConfig {
  const sanitized = sanitizeCapytorioMapGenConfig(config);
  const safePlanet: CapytorioPlanetId = isCapytorioPlanetId(planetId) ? planetId : 'capys_world';
  const key = serializeCapytorioMapGenKey(sanitized, safePlanet);
  if (activeKernel && key === activeKernelKey && safePlanet === activePlanetId) {
    const presetChanged = activeKernel.config.preset !== sanitized.preset;
    activeKernel.config = sanitized;
    activeConfigPending = sanitized;
    kernelSameConfigSkips++;
    if (presetChanged) {
      mapGenRevision++;
    }
    return cloneCapytorioMapGenConfig(activeKernel.config);
  }

  activePlanetId = safePlanet;
  activeConfigPending = sanitized;
  const cached = kernelCache.get(key);
  if (cached) {
    cached.config = sanitized;
    kernelCache.delete(key);
    kernelCache.set(key, cached);
    activeKernel = cached;
    activeKernelKey = key;
    kernelCacheHits++;
    mapGenRevision++;
    return cloneCapytorioMapGenConfig(activeKernel.config);
  }

  const compiled = compileWorldKernel(sanitized, safePlanet);
  kernelCache.set(key, compiled);
  while (kernelCache.size > MAX_CACHED_KERNELS) {
    const oldestKey = kernelCache.keys().next().value;
    if (oldestKey === undefined) break;
    kernelCache.delete(oldestKey);
  }
  activeKernel = compiled;
  activeKernelKey = key;
  kernelCacheMisses++;
  mapGenRevision++;
  return cloneCapytorioMapGenConfig(activeKernel.config);
}

export function setActiveCapytorioPlanet(planetId: CapytorioPlanetId): CapytorioPlanetId {
  activateKernelForConfigAndPlanet(
    activeKernel ? activeKernel.config : activeConfigPending,
    planetId
  );
  return activePlanetId;
}

export function setActiveCapytorioMapGen(
  config: CapytorioMapGenConfig,
  planetId: CapytorioPlanetId = activePlanetId
): CapytorioMapGenConfig {
  return activateKernelForConfigAndPlanet(config, planetId);
}

export function resetActiveCapytorioMapGenToDefault(): CapytorioMapGenConfig {
  return activateKernelForConfigAndPlanet(DEFAULT_CAPYTORIO_MAP_GEN_CONFIG, activePlanetId);
}

export function getFactorioMapGenDiagnostics(): {
  planetId: CapytorioPlanetId;
  wasmEnabled: boolean;
  cachedFullChunks: number;
  cachedOverviewChunks: number;
  tileCount: number;
  cachedKernels: number;
  maxCachedKernels: number;
  kernelCacheHits: number;
  kernelCacheMisses: number;
  kernelSameConfigSkips: number;
  heapResets: number;
} {
  return {
    planetId: activePlanetId,
    wasmEnabled: FactorioNoise.wasm(),
    cachedFullChunks: activeKernel ? activeKernel.fullChunks.size : 0,
    cachedOverviewChunks: activeKernel ? activeKernel.overviewChunks.size : 0,
    tileCount: activeKernel ? activeKernel.tileNames.length : 0,
    cachedKernels: kernelCache.size,
    maxCachedKernels: MAX_CACHED_KERNELS,
    kernelCacheHits,
    kernelCacheMisses,
    kernelSameConfigSkips,
    heapResets,
  };
}

// ---------------------------------------------------------------------------
// Chunk Materialization & O(1) Tile / Resource / Tree Accessors
// ---------------------------------------------------------------------------

function getOrGenerateFullChunk(k: CompiledWorldKernel, cx: number, cy: number): CachedNauvisChunk {
  if (k.lastFullChunk && k.lastFullCx === cx && k.lastFullCy === cy) {
    return k.lastFullChunk;
  }
  const key = (cx + 32768) * 65536 + (cy + 32768);
  const existing = k.fullChunks.get(key);
  if (existing) {
    if (k.fullChunks.size >= MAX_CACHED_FULL_CHUNKS - 8) {
      // Refresh LRU order only when approaching eviction threshold
      k.fullChunks.delete(key);
      k.fullChunks.set(key, existing);
    }
    k.lastFullCx = cx;
    k.lastFullCy = cy;
    k.lastFullChunk = existing;
    return existing;
  }

  const sampled = k.fullRenderer._sampleChunk!(cx, cy);
  const tiles = sampled.tiles;
  const resKind = new Int8Array(CHUNK_TILES).fill(-1);
  const resAmount = new Int32Array(CHUNK_TILES);
  const treeStyle = new Uint8Array(CHUNK_TILES);
  const treeOffX = new Int8Array(CHUNK_TILES);
  const treeOffZ = new Int8Array(CHUNK_TILES);

  const x0 = cx * CHUNK_SIZE;
  const y0 = cy * CHUNK_SIZE;

  // On Space Age alien worlds (lava/oil/ammonia oceans), ensure the (0, 0) UFO landing pad
  // always touches down on a compact 7x7 solid planetary foundation plateau if raw noise placed liquid there.
  if (k.planetId !== 'capys_world' && cx >= -1 && cx <= 0 && cy >= -1 && cy <= 0) {
    for (let ly = 0; ly < CHUNK_SIZE; ly++) {
      const gz = y0 + ly;
      if (gz < -4 || gz > 4) continue;
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const gx = x0 + lx;
        if (gx < -4 || gx > 4) continue;
        const idx = ly * CHUNK_SIZE + lx;
        const meta = k.tileMetaById[tiles[idx] ?? 0];
        if (meta?.isWater) {
          tiles[idx] = k.safeSolidTileId;
        }
      }
    }
  }

  const placed = sampled.placed;
  let spawnerCoordsTemp: number[] | null = null;

  for (let i = 0; i < placed.length; i++) {
    const entry = placed[i];
    const ent = entry[0];
    const px = entry[1];
    const py = entry[2];
    const rv = entry[3];

    const tx = Math.floor(px);
    const ty = Math.floor(py);
    const lx = tx - x0;
    const ly = ty - y0;
    if (lx < 0 || lx >= CHUNK_SIZE || ly < 0 || ly >= CHUNK_SIZE) continue;
    const idx = ly * CHUNK_SIZE + lx;

    if (ent.kind === 'resource') {
      const mappedId = SPACE_AGE_ENTITY_TO_RESOURCE[ent.name];
      if (!mappedId) continue;
      const rIdx = RESOURCE_ID_TO_INDEX[mappedId];
      if (rIdx === undefined) continue;
      const isFluidWell =
        mappedId === 'crude_oil' ||
        mappedId === 'sulfuric_acid' ||
        mappedId === 'lithium_brine' ||
        mappedId === 'fluorine';
      const amount = isFluidWell
        ? Math.max(800, Math.round(Math.max(10000, rv) / 60))
        : Math.max(1, Math.round(rv));
      if (resKind[idx] < 0 || amount > resAmount[idx]) {
        resKind[idx] = rIdx;
        resAmount[idx] = amount;
      }
    } else if (ent.kind === 'tree') {
      if (treeStyle[idx] === 0) {
        treeStyle[idx] = classifyCapytorioTreeStyle(toNativeWasmEntityName(ent.name));
        const ox = Math.max(-0.48, Math.min(0.48, px - tx - 0.5));
        const oz = Math.max(-0.48, Math.min(0.48, py - ty - 0.5));
        treeOffX[idx] = Math.round(ox * 128);
        treeOffZ[idx] = Math.round(oz * 128);
      }
    } else if (
      ent.kind === 'enemy' &&
      isWasmSpawnerEntityName(ent.name)
    ) {
      if (tx >= -32760 && tx <= 32760 && ty >= -32760 && ty <= 32760) {
        if (!spawnerCoordsTemp) spawnerCoordsTemp = [];
        spawnerCoordsTemp.push(tx, ty);
      }
    }
  }

  const chunk: CachedNauvisChunk = {
    cx,
    cy,
    tileIds: tiles,
    resKind,
    resAmount,
    treeStyle,
    treeOffX,
    treeOffZ,
    spawnerCoords: spawnerCoordsTemp ? Int16Array.from(spawnerCoordsTemp) : EMPTY_SPAWNER_COORDS,
    cliffMask: EMPTY_CLIFF_MASK,
    cliffTileIndices: EMPTY_CLIFF_TILE_INDICES,
    cliffTerrace: EMPTY_CLIFF_TERRACE,
    cliffTerraceWeight: EMPTY_ZERO_TERRACE_WEIGHT,
    hasWater: false,
    uniformTerrace: -1,
    uniformTerraceWeight: -1,
    cliffsReady: false,
    baseHeightCache: null,
    baseHeightCacheSurfaceId: '',
  };

  k.fullChunks.set(key, chunk);
  if (k.fullChunks.size > MAX_CACHED_FULL_CHUNKS) {
    const oldestKey = k.fullChunks.keys().next().value;
    if (oldestKey !== undefined) k.fullChunks.delete(oldestKey);
    k.fullRenderer.trim(MAX_CACHED_FULL_CHUNKS);
  }
  k.lastFullCx = cx;
  k.lastFullCy = cy;
  k.lastFullChunk = chunk;
  return chunk;
}

function ensureChunkCliffs(k: CompiledWorldKernel, chunk: CachedNauvisChunk): void {
  if (chunk.cliffsReady) return;
  chunk.cliffsReady = true;

  const cx = chunk.cx;
  const cy = chunk.cy;
  const x0 = cx * CHUNK_SIZE;
  const y0 = cy * CHUNK_SIZE;
  const tiles = chunk.tileIds;
  const resKind = chunk.resKind;
  const treeStyle = chunk.treeStyle;

  const cliffRich = k.config.cliffRichness ?? 1;
  const sanctuaryRadius =
    k.planetId === 'capys_world'
      ? CAPYTORIO_CAPYS_WORLD_CLIFF_SANCTUARY_RADIUS
      : CAPYTORIO_PLANET_CLIFF_SANCTUARY_RADIUS;
  const sanctuaryRadiusSq = sanctuaryRadius * sanctuaryRadius;

  let cliffTerrace: Int16Array = EMPTY_CLIFF_TERRACE;
  let cliffTerraceWeight: Uint8Array = EMPTY_ZERO_TERRACE_WEIGHT;
  if (k.cliffElevProg && k.cliffinessProg && k.planetId !== 'penguin_world' && cliffRich > 0) {
    // Evaluate Factorio's cliffiness field on an aligned 4-tile lattice padded by +/-44 tiles
    // so adjacent chunks compute bit-identical weights along every shared edge.
    const latX0 = x0 - CLIFF_REGION_PAD_CELLS * CLIFF_REGION_STEP;
    const latY0 = y0 - CLIFF_REGION_PAD_CELLS * CLIFF_REGION_STEP;
    for (let j = 0; j < CLIFF_REGION_GRID_W; j++) {
      const wy = latY0 + j * CLIFF_REGION_STEP;
      const rowOff = j * CLIFF_REGION_GRID_W;
      for (let i = 0; i < CLIFF_REGION_GRID_W; i++) {
        CLIFF_REGION_LATTICE_XS[rowOff + i] = latX0 + i * CLIFF_REGION_STEP;
        CLIFF_REGION_LATTICE_YS[rowOff + i] = wy;
      }
    }
    const clOut = k.cliffinessProg.run(CLIFF_REGION_LATTICE_XS, CLIFF_REGION_LATTICE_YS, null)[0];
    let activeCount = 0;
    if (clOut) {
      for (let idx = 0; idx < CLIFF_REGION_GRID_TOTAL; idx++) {
        const wx = CLIFF_REGION_LATTICE_XS[idx];
        const wy = CLIFF_REGION_LATTICE_YS[idx];
        if (clOut[idx] > 0.5 && wx * wx + wy * wy >= sanctuaryRadiusSq) {
          CLIFF_REGION_COL_DY[idx] = 0;
          activeCount++;
        } else {
          CLIFF_REGION_COL_DY[idx] = CLIFF_REGION_INF_DIST;
        }
      }
    }

    if (activeCount > 0) {
      // Pass 1: exact 1D vertical nearest-active-cell sweep per lattice column
      for (let col = 0; col < CLIFF_REGION_GRID_W; col++) {
        for (let row = 1; row < CLIFF_REGION_GRID_W; row++) {
          const idx = row * CLIFF_REGION_GRID_W + col;
          const up = CLIFF_REGION_COL_DY[idx - CLIFF_REGION_GRID_W] + 1;
          if (up < CLIFF_REGION_COL_DY[idx]) {
            CLIFF_REGION_COL_DY[idx] = up;
          }
        }
        for (let row = CLIFF_REGION_GRID_W - 2; row >= 0; row--) {
          const idx = row * CLIFF_REGION_GRID_W + col;
          const dn = CLIFF_REGION_COL_DY[idx + CLIFF_REGION_GRID_W] + 1;
          if (dn < CLIFF_REGION_COL_DY[idx]) {
            CLIFF_REGION_COL_DY[idx] = dn;
          }
        }
      }

      // Pass 2: exact 2D squared Euclidean distance at the 9x9 chunk corners covering [x0..x0+32, y0..y0+32]
      let minCornerW = 1;
      let maxCornerW = 0;
      for (let cj = 0; cj < CLIFF_REGION_CORNER_W; cj++) {
        const row = CLIFF_REGION_PAD_CELLS + cj;
        const rowOff = row * CLIFF_REGION_GRID_W;
        const cornerRowOff = cj * CLIFF_REGION_CORNER_W;
        for (let ci = 0; ci < CLIFF_REGION_CORNER_W; ci++) {
          const col = CLIFF_REGION_PAD_CELLS + ci;
          let bestD2 = CLIFF_REGION_INF_DIST * CLIFF_REGION_INF_DIST;
          for (let c = 0; c < CLIFF_REGION_GRID_W; c++) {
            const dy = CLIFF_REGION_COL_DY[rowOff + c];
            if (dy >= CLIFF_REGION_INF_DIST) continue;
            const dx = c - col;
            const d2 = dx * dx + dy * dy;
            if (d2 < bestD2) bestD2 = d2;
          }
          const w = computeCliffTerraceSupportWeight(Math.sqrt(bestD2) * CLIFF_REGION_STEP);
          CLIFF_REGION_CORNER_WEIGHTS[cornerRowOff + ci] = w;
          if (w < minCornerW) minCornerW = w;
          if (w > maxCornerW) maxCornerW = w;
        }
      }

      if (maxCornerW > 0) {
        cliffTerrace = new Int16Array(CHUNK_TILES);
        for (let ly = 0; ly < CHUNK_SIZE; ly++) {
          const tz = y0 + ly;
          const rowOff = ly * CHUNK_SIZE;
          for (let lx = 0; lx < CHUNK_SIZE; lx++) {
            CLIFF_EVAL_XS[rowOff + lx] = x0 + lx;
            CLIFF_EVAL_YS[rowOff + lx] = tz;
          }
        }
        const ceOut = k.cliffElevProg.run(CLIFF_EVAL_XS, CLIFF_EVAL_YS, { x0, y0, w: CHUNK_SIZE })[0];
        if (ceOut) {
          const ce0 = k.cliffElev0;
          const iv = k.cliffElevInterval;
          for (let i = 0; i < CHUNK_TILES; i++) {
            const ceVal = ceOut[i];
            cliffTerrace[i] = ceVal < ce0 ? 0 : 1 + Math.floor((ceVal - ce0) / iv);
          }
        }

        if (minCornerW >= 1) {
          cliffTerraceWeight = FULL_TERRACE_WEIGHT;
        } else {
          cliffTerraceWeight = new Uint8Array(CHUNK_TILES);
          for (let ly = 0; ly < CHUNK_SIZE; ly++) {
            const bj = ly >> 2;
            const v = (ly & 3) * 0.25;
            const row0 = bj * CLIFF_REGION_CORNER_W;
            const row1 = row0 + CLIFF_REGION_CORNER_W;
            const outRow = ly * CHUNK_SIZE;
            for (let lx = 0; lx < CHUNK_SIZE; lx++) {
              const bi = lx >> 2;
              const u = (lx & 3) * 0.25;
              const w00 = CLIFF_REGION_CORNER_WEIGHTS[row0 + bi];
              const w10 = CLIFF_REGION_CORNER_WEIGHTS[row0 + bi + 1];
              const w01 = CLIFF_REGION_CORNER_WEIGHTS[row1 + bi];
              const w11 = CLIFF_REGION_CORNER_WEIGHTS[row1 + bi + 1];
              const wTop = w00 + (w10 - w00) * u;
              const wBot = w01 + (w11 - w01) * u;
              const wVal = wTop + (wBot - wTop) * v;
              cliffTerraceWeight[outRow + lx] = Math.max(0, Math.min(255, Math.round(wVal * 255)));
            }
          }
        }
      }
    }
  }

  let cliffMask: Uint8Array = EMPTY_CLIFF_MASK;
  if (k.planetId !== 'penguin_world' && cliffRich > 0 && typeof k.fullRenderer._cliffs === 'function') {
    const rawCliffs = k.fullRenderer._cliffs(cx, cy);
    if (rawCliffs.length > 0) {
      cliffMask = new Uint8Array(CHUNK_TILES);
      for (let ci = 0; ci < rawCliffs.length; ci++) {
        const c = rawCliffs[ci];
        if (!c) continue;
        let xMin = Math.floor(c.x);
        let xMax = xMin;
        let yMin = Math.floor(c.y);
        let yMax = yMin;
        let obbCx = c.x;
        let obbCz = c.y;
        let hw = 0.5;
        let hh = 0.5;
        let cosNeg = 1;
        let sinNeg = 0;
        let hasRot = false;
        if (c.box && c.box.length >= 2) {
          let bx0 = c.box[0][0];
          let by0 = c.box[0][1];
          let bx1 = c.box[1][0];
          let by1 = c.box[1][1];
          const cxBox = (bx0 + bx1) * 0.5;
          const cyBox = (by0 + by1) * 0.5;
          hw = Math.abs(bx1 - bx0) * 0.5;
          hh = Math.abs(by1 - by0) * 0.5;
          obbCx = c.x + cxBox;
          obbCz = c.y + cyBox;
          const rot = typeof c.box[2] === 'number' ? c.box[2] : 0;
          if (rot) {
            hasRot = true;
            const a = rot * Math.PI * 2;
            const cosA = Math.abs(Math.cos(a));
            const sinA = Math.abs(Math.sin(a));
            cosNeg = Math.cos(-a);
            sinNeg = Math.sin(-a);
            const ex = hw * cosA + hh * sinA;
            const ey = hw * sinA + hh * cosA;
            bx0 = cxBox - ex;
            bx1 = cxBox + ex;
            by0 = cyBox - ey;
            by1 = cyBox + ey;
          }
          xMin = Math.floor(c.x + Math.min(bx0, bx1));
          xMax = Math.floor(c.x + Math.max(bx0, bx1) - 0.01);
          yMin = Math.floor(c.y + Math.min(by0, by1));
          yMax = Math.floor(c.y + Math.max(by0, by1) - 0.01);
        }
        // Exact Factorio CliffOrientation code (1..20 -> c.o = cliffCode - 1)
        const orientCode = typeof c.o === 'number' ? ((c.o | 0) % 20) + 1 : 1;
        for (let tz = yMin; tz <= yMax; tz++) {
          const ly = tz - y0;
          if (ly < 0 || ly >= CHUNK_SIZE) continue;
          for (let tx = xMin; tx <= xMax; tx++) {
            const lx = tx - x0;
            if (lx < 0 || lx >= CHUNK_SIZE) continue;
            if (hasRot) {
              // Exact rotated OBB test against tile center (tx + 0.5, tz + 0.5) so diagonal cliffs
              // stay razor-sharp 1..2 tiles wide matching Factorio instead of bloated AABB squares
              const dx = tx + 0.5 - obbCx;
              const dz = tz + 0.5 - obbCz;
              const ux = dx * cosNeg - dz * sinNeg;
              const uz = dx * sinNeg + dz * cosNeg;
              if (Math.abs(ux) > hw + 0.36 || Math.abs(uz) > hh + 0.36) continue;
            }
            // Guaranteed cliff-free starting sanctuary around (0, 0)
            if (tx * tx + tz * tz < sanctuaryRadiusSq) continue;
            const idx = ly * CHUNK_SIZE + lx;
            // Never cover resource ore patches or water/ocean tiles
            if (resKind[idx] >= 0) continue;
            const tileMeta = k.tileMetaById[tiles[idx] ?? 0];
            if (tileMeta?.isWater) continue;
            cliffMask[idx] = orientCode;
            // Clear overlapping tree on a cliff tile
            treeStyle[idx] = 0;
          }
        }
      }
    }
  }

  const cliffTileIndices = cliffMask === EMPTY_CLIFF_MASK ? EMPTY_CLIFF_TILE_INDICES : buildChunkCliffTileIndices(cliffMask);
  const summary = computeChunkUniformSummary(k.tileMetaById, tiles, cliffTerrace, cliffTerraceWeight);
  chunk.cliffMask = cliffMask;
  chunk.cliffTileIndices = cliffTileIndices;
  chunk.cliffTerrace = cliffTerrace;
  chunk.cliffTerraceWeight = cliffTerraceWeight;
  chunk.hasWater = summary.hasWater;
  chunk.uniformTerrace = summary.uniformTerrace;
  chunk.uniformTerraceWeight = summary.uniformTerraceWeight;
}

export interface CapytorioGameplayChunkPayload {
  readonly cx: number;
  readonly cy: number;
  readonly tileIds: Int16Array;
  readonly resKind: Int8Array;
  readonly resAmount: Int32Array;
  readonly treeStyle: Uint8Array;
  readonly treeOffX: Int8Array;
  readonly treeOffZ: Int8Array;
  readonly spawnerCoords?: Int16Array;
  readonly cliffMask?: Uint8Array;
  readonly cliffTerrace?: Int16Array;
  readonly cliffTerraceWeight?: Uint8Array;
}

/**
 * Returns packed `[gx0, gz0, gx1, gz1, ...]` coordinates of authentic Factorio `enemy-base`
 * (wild kennel) nests in chunk `(cx, cy)` on Capys World.
 * Zero-allocation: returns the chunk's cached `Int16Array` directly.
 */
export function sampleCapytorioBiterSpawnersInChunk(cx: number, cy: number): Int16Array {
  const k = ensureActiveKernel();
  if (k.planetId !== 'capys_world' || (k.config.sausageDogKennelFrequency ?? 1) <= 0) {
    return EMPTY_SPAWNER_COORDS;
  }
  return getOrGenerateFullChunk(k, Math.trunc(cx), Math.trunc(cy)).spawnerCoords;
}

/**
 * Returns cached local tile indices (`0..1023`, `idx = ly * 32 + lx`) that contain a cliff in
 * chunk `(cx, cy)`. Zero-allocation on cached chunks; returns an empty shared `Uint16Array` when
 * the chunk (or planet) contains no cliffs.
 */
export function getCapytorioChunkCliffTileIndices(cx: number, cy: number): Uint16Array {
  const k = ensureActiveKernel();
  if (k.planetId === 'penguin_world' || (k.config.cliffRichness ?? 1) <= 0) {
    return EMPTY_CLIFF_TILE_INDICES;
  }
  const chunk = getOrGenerateFullChunk(k, Math.trunc(cx), Math.trunc(cy));
  ensureChunkCliffs(k, chunk);
  return chunk.cliffTileIndices;
}

/**
 * Non-generating cache probe for chunk cliff tile indices. Returns the cached `Uint16Array`
 * immediately when the chunk is already materialized (or empty when cliffs are disabled),
 * or `null` when generating the chunk would require running Factorio mapgen on the main thread.
 */
export function tryGetCachedCapytorioChunkCliffTileIndices(
  cx: number,
  cy: number
): Uint16Array | null {
  const k = ensureActiveKernel();
  if (k.planetId === 'penguin_world' || (k.config.cliffRichness ?? 1) <= 0) {
    return EMPTY_CLIFF_TILE_INDICES;
  }
  const tcx = Math.trunc(cx);
  const tcy = Math.trunc(cy);
  if (k.lastFullChunk && k.lastFullCx === tcx && k.lastFullCy === tcy) {
    ensureChunkCliffs(k, k.lastFullChunk);
    return k.lastFullChunk.cliffTileIndices;
  }
  const key = (tcx + 32768) * 65536 + (tcy + 32768);
  const existing = k.fullChunks.get(key);
  if (!existing) return null;
  ensureChunkCliffs(k, existing);
  return existing.cliffTileIndices;
}

const _sparseResKindScratch = new Int8Array(CHUNK_TILES).fill(-1);
const _sparseResAmountScratch = new Int32Array(CHUNK_TILES);
const _sparseResTouchedScratch = new Uint16Array(CHUNK_TILES);

function getOrScanChunkResourcesSparse(
  k: CompiledWorldKernel,
  cx: number,
  cy: number
): Int32Array {
  const key = (cx + 32768) * 65536 + (cy + 32768);
  const cachedSparse = k.resourceChunks.get(key);
  if (cachedSparse) return cachedSparse;

  const sampled = k.fullRenderer._sampleChunk!(cx, cy);
  const placed = sampled.placed;
  const x0 = cx * CHUNK_SIZE;
  const y0 = cy * CHUNK_SIZE;
  let touchedCount = 0;

  for (let i = 0; i < placed.length; i++) {
    const entry = placed[i];
    const ent = entry[0];
    if (ent.kind !== 'resource') continue;
    const mappedId = SPACE_AGE_ENTITY_TO_RESOURCE[ent.name];
    if (!mappedId) continue;
    const rIdx = RESOURCE_ID_TO_INDEX[mappedId];
    if (rIdx === undefined) continue;
    const tx = Math.floor(entry[1]);
    const ty = Math.floor(entry[2]);
    const lx = tx - x0;
    const ly = ty - y0;
    if (lx < 0 || lx >= CHUNK_SIZE || ly < 0 || ly >= CHUNK_SIZE) continue;
    const idx = ly * CHUNK_SIZE + lx;
    const rv = entry[3];
    const isFluidWell =
      mappedId === 'crude_oil' ||
      mappedId === 'sulfuric_acid' ||
      mappedId === 'lithium_brine' ||
      mappedId === 'fluorine';
    const amount = isFluidWell
      ? Math.max(800, Math.round(Math.max(10000, rv) / 60))
      : Math.max(1, Math.round(rv));
    if (_sparseResKindScratch[idx] < 0) {
      _sparseResKindScratch[idx] = rIdx;
      _sparseResAmountScratch[idx] = amount;
      _sparseResTouchedScratch[touchedCount++] = idx;
    } else if (amount > _sparseResAmountScratch[idx]) {
      _sparseResKindScratch[idx] = rIdx;
      _sparseResAmountScratch[idx] = amount;
    }
  }

  let sparse: Int32Array;
  if (touchedCount === 0) {
    sparse = EMPTY_SPARSE_RESOURCES;
  } else {
    sparse = new Int32Array(touchedCount * 3);
    for (let t = 0; t < touchedCount; t++) {
      const idx = _sparseResTouchedScratch[t];
      const off = t * 3;
      sparse[off] = idx;
      sparse[off + 1] = _sparseResKindScratch[idx];
      sparse[off + 2] = _sparseResAmountScratch[idx];
      _sparseResKindScratch[idx] = -1;
      _sparseResAmountScratch[idx] = 0;
    }
  }

  k.resourceChunks.set(key, sparse);
  if (k.resourceChunks.size > MAX_CACHED_RESOURCE_CHUNKS) {
    const oldestKey = k.resourceChunks.keys().next().value;
    if (oldestKey !== undefined) k.resourceChunks.delete(oldestKey);
  }
  k.resourceChunkScanCount++;
  if ((k.resourceChunkScanCount & 255) === 0) {
    k.fullRenderer.trim(MAX_CACHED_FULL_CHUNKS);
  }
  return sparse;
}

/**
 * Fast chunk-level scanner returning up to `maxResults` tiles of `resourceId` (e.g. `crude_oil`)
 * nearest to `(centerGx, centerGz)` within `[minRadius, maxRadius]` tiles by inspecting each 32x32
 * chunk's typed `resKind` array (or lightweight sparse resource cache) in expanding chunk rings.
 */
export function findNearestCapytorioResourceTiles(
  resourceId: CapytorioItemId,
  centerGx: number,
  centerGz: number,
  maxRadius: number = 420,
  maxResults: number = 12,
  minRadius: number = 0,
  candidateFilter?: (gx: number, gz: number) => boolean
): Array<{ gx: number; gz: number; amount: number; distSq: number }> {
  const rIdx = RESOURCE_ID_TO_INDEX[resourceId];
  if (rIdx === undefined) return [];
  const safeMaxR = Number.isFinite(maxRadius) ? maxRadius : 0;
  const safeMinR = Math.max(0, Number.isFinite(minRadius) ? minRadius : 0);
  if (safeMaxR < 0 || safeMinR > safeMaxR || maxResults <= 0) return [];
  const k = ensureActiveKernel();
  const cCx = Math.floor(centerGx / CHUNK_SIZE);
  const cCz = Math.floor(centerGz / CHUNK_SIZE);
  const maxChunkR = Math.ceil(safeMaxR / CHUNK_SIZE) + 1;
  // Any tile in chunk ring `cr` has |dx|, |dz| < (cr + 1) * CHUNK_SIZE, so Euclidean dist < sqrt(2) * (cr + 1) * CHUNK_SIZE.
  // Scaling by CHUNK_SIZE * Math.SQRT2 guarantees zero diagonal tiles with dist >= safeMinR can ever be skipped.
  const startChunkR = Math.max(0, Math.floor(safeMinR / (CHUNK_SIZE * Math.SQRT2)) - 1);
  const minDistSq = safeMinR * safeMinR;
  const maxDistSq = safeMaxR * safeMaxR;
  const found: Array<{ gx: number; gz: number; amount: number; distSq: number }> = [];

  const scanChunk = (cx: number, cy: number): void => {
    const x0 = cx * CHUNK_SIZE;
    const z0 = cy * CHUNK_SIZE;
    const x1 = x0 + CHUNK_SIZE - 1;
    const z1 = z0 + CHUNK_SIZE - 1;
    // Prune corner chunks completely outside [minRadius, maxRadius] before invoking WASM chunk generation!
    const nearestX = centerGx < x0 ? x0 : centerGx > x1 ? x1 : centerGx;
    const nearestZ = centerGz < z0 ? z0 : centerGz > z1 ? z1 : centerGz;
    const minChunkDistSq = (nearestX - centerGx) * (nearestX - centerGx) + (nearestZ - centerGz) * (nearestZ - centerGz);
    if (minChunkDistSq > maxDistSq) return;
    if (minDistSq > 0) {
      const farX = Math.abs(x0 - centerGx) >= Math.abs(x1 - centerGx) ? x0 : x1;
      const farZ = Math.abs(z0 - centerGz) >= Math.abs(z1 - centerGz) ? z0 : z1;
      const maxChunkDistSq = (farX - centerGx) * (farX - centerGx) + (farZ - centerGz) * (farZ - centerGz);
      if (maxChunkDistSq < minDistSq) return;
    }
    const key = (cx + 32768) * 65536 + (cy + 32768);
    const fullCached = k.fullChunks.get(key);
    if (fullCached) {
      const rk = fullCached.resKind;
      const ra = fullCached.resAmount;
      for (let idx = 0; idx < CHUNK_TILES; idx++) {
        if (rk[idx] !== rIdx) continue;
        const amt = ra[idx];
        if (amt <= 0) continue;
        const lx = idx & (CHUNK_SIZE - 1);
        const ly = idx >>> 5;
        const gx = x0 + lx;
        const gz = z0 + ly;
        const dx = gx - centerGx;
        const dz = gz - centerGz;
        const distSq = dx * dx + dz * dz;
        if (distSq < minDistSq || distSq > maxDistSq) continue;
        if (candidateFilter && !candidateFilter(gx, gz)) continue;
        found.push({ gx, gz, amount: amt, distSq });
      }
      return;
    }
    if (!k.resourceChunks.has(key)) {
      const entityName = RESOURCE_ID_TO_ENTITY_NAME[resourceId];
      const hasProbFn = k.fullRenderer._hasResourceProbInChunk;
      if (entityName && hasProbFn) {
        let emptySet = k.emptyResourceProbes.get(entityName);
        if (emptySet && emptySet.has(key)) return;
        if (!hasProbFn(cx, cy, entityName)) {
          if (!emptySet) {
            emptySet = new Set<number>();
            k.emptyResourceProbes.set(entityName, emptySet);
          }
          emptySet.add(key);
          if (emptySet.size > MAX_CACHED_RESOURCE_CHUNKS) {
            const oldestKey = emptySet.values().next().value;
            if (oldestKey !== undefined) emptySet.delete(oldestKey);
          }
          return;
        }
      }
    }
    const sparse = getOrScanChunkResourcesSparse(k, cx, cy);
    for (let s = 0; s < sparse.length; s += 3) {
      if (sparse[s + 1] !== rIdx) continue;
      const amt = sparse[s + 2];
      if (amt <= 0) continue;
      const idx = sparse[s];
      const lx = idx & (CHUNK_SIZE - 1);
      const ly = idx >>> 5;
      const gx = x0 + lx;
      const gz = z0 + ly;
      const dx = gx - centerGx;
      const dz = gz - centerGz;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDistSq || distSq > maxDistSq) continue;
      if (candidateFilter && !candidateFilter(gx, gz)) continue;
      found.push({ gx, gz, amount: amt, distSq });
    }
  };

  for (let cr = startChunkR; cr <= maxChunkR; cr++) {
    if (cr === 0) {
      scanChunk(cCx, cCz);
    } else {
      for (let dcx = -cr; dcx <= cr; dcx++) {
        scanChunk(cCx + dcx, cCz - cr);
        scanChunk(cCx + dcx, cCz + cr);
      }
      for (let dcz = -cr + 1; dcz <= cr - 1; dcz++) {
        scanChunk(cCx - cr, cCz + dcz);
        scanChunk(cCx + cr, cCz + dcz);
      }
    }
    // Once we have found candidates inside ring `cr` and also checked `cr + 1` (ring boundary safety), stop!
    if (found.length >= maxResults) {
      const nextRingMinDist = Math.max(0, (cr - 1) * CHUNK_SIZE);
      let withinGuaranteed = 0;
      const guarSq = nextRingMinDist * nextRingMinDist;
      for (let i = 0; i < found.length; i++) {
        if (found[i].distSq <= guarSq) withinGuaranteed++;
      }
      if (withinGuaranteed >= maxResults) break;
    }
  }

  found.sort((a, b) => a.distSq - b.distSq || b.amount - a.amount);
  return found.slice(0, maxResults);
}

/**
 * Zero-allocation procedural cliff query for integer tile `(gx, gz)` on the active planet.
 * Returns `0` when no cliff exists (including inside the guaranteed starting sanctuary,
 * on Penguin World, over water, or over resource tiles), or `1..20` (`Factorio CliffOrientation + 1`).
 */
export function sampleCapytorioCliffAt(gx: number, gz: number): number {
  const k = ensureActiveKernel();
  if (k.planetId === 'penguin_world' || (k.config.cliffRichness ?? 1) <= 0) {
    return 0;
  }
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const sanctuaryRadius =
    k.planetId === 'capys_world'
      ? CAPYTORIO_CAPYS_WORLD_CLIFF_SANCTUARY_RADIUS
      : CAPYTORIO_PLANET_CLIFF_SANCTUARY_RADIUS;
  if (ix * ix + iz * iz < sanctuaryRadius * sanctuaryRadius) {
    return 0;
  }
  const cx = Math.floor(ix / CHUNK_SIZE);
  const cy = Math.floor(iz / CHUNK_SIZE);
  const chunk = getOrGenerateFullChunk(k, cx, cy);
  ensureChunkCliffs(k, chunk);
  const lx = ix - cx * CHUNK_SIZE;
  const ly = iz - cy * CHUNK_SIZE;
  return chunk.cliffMask[ly * CHUNK_SIZE + lx] ?? 0;
}

/**
 * Zero-allocation Factorio contour terrace query (`0, 1, 2...` above `cliff_elevation_0`)
 * evaluated directly from `cliff_elevation` for integer tile `(gx, gz)` on the active planet.
 * Returns `0` across cliff-free plains, starting sanctuaries, and when cliffs are disabled.
 */
export function sampleCapytorioCliffTerraceAt(gx: number, gz: number): number {
  const k = ensureActiveKernel();
  if (k.planetId === 'penguin_world' || (k.config.cliffRichness ?? 1) <= 0) {
    return 0;
  }
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const cx = Math.floor(ix / CHUNK_SIZE);
  const cy = Math.floor(iz / CHUNK_SIZE);
  const chunk = getOrGenerateFullChunk(k, cx, cy);
  ensureChunkCliffs(k, chunk);
  const lx = ix - cx * CHUNK_SIZE;
  const ly = iz - cy * CHUNK_SIZE;
  return chunk.cliffTerrace[ly * CHUNK_SIZE + lx] ?? 0;
}

/**
 * Zero-allocation regional cliff-terrace support weight (`0..1`) for integer tile `(gx, gz)`.
 * - `0` across cliff-free plains, starting sanctuaries, Penguin World, and `cliffRichness <= 0`
 * - Smooth `0 -> 1` cubic Hermite ease over `32` tiles (`80 m`) approaching real cliff regions
 * - `1` across active cliff contours and their elevated plateaus
 */
export function sampleCapytorioCliffTerraceWeightAt(gx: number, gz: number): number {
  const k = ensureActiveKernel();
  if (k.planetId === 'penguin_world' || (k.config.cliffRichness ?? 1) <= 0) {
    return 0;
  }
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const cx = Math.floor(ix / CHUNK_SIZE);
  const cy = Math.floor(iz / CHUNK_SIZE);
  const chunk = getOrGenerateFullChunk(k, cx, cy);
  ensureChunkCliffs(k, chunk);
  const lx = ix - cx * CHUNK_SIZE;
  const ly = iz - cy * CHUNK_SIZE;
  const w8 = chunk.cliffTerraceWeight[ly * CHUNK_SIZE + lx] ?? 0;
  return w8 >= 255 ? 1 : w8 <= 0 ? 0 : w8 / 255;
}

/**
 * O(1) fast-path terrace query: if the entire 7x7 neighborhood around `(gx, gz)` lies inside a
 * single dry, cliff-free, single-terrace 32x32 chunk with uniform terrace support weight, returns
 * that uniform terrace index (`>= 0`).
 * Returns `-1` whenever water, cliffs, chunk borders, or weighted terrace transitions require full 7x7 BFS.
 */
export function sampleCapytorioFastUniformTerraceAt(gx: number, gz: number): number {
  const k = ensureActiveKernel();
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const cx = Math.floor(ix / CHUNK_SIZE);
  const cy = Math.floor(iz / CHUNK_SIZE);
  const lx = ix - cx * CHUNK_SIZE;
  const ly = iz - cy * CHUNK_SIZE;
  if (lx < 3 || lx > CHUNK_SIZE - 4 || ly < 3 || ly > CHUNK_SIZE - 4) {
    return -1;
  }
  const chunk = getOrGenerateFullChunk(k, cx, cy);
  ensureChunkCliffs(k, chunk);
  if (chunk.hasWater || chunk.cliffTileIndices.length > 0 || chunk.uniformTerrace < 0) {
    return -1;
  }
  if (k.planetId === 'penguin_world' || (k.config.cliffRichness ?? 1) <= 0) {
    return 0;
  }
  if (chunk.uniformTerrace === 0 || chunk.uniformTerraceWeight === 0) {
    return 0;
  }
  return chunk.uniformTerraceWeight === 255 ? chunk.uniformTerrace : -1;
}

/**
 * O(1) chunk-batched base ground height query for uniform, dry, cliff-free 32x32 chunks.
 * Lazily bakes a `Float32Array(32 * 32)` on first interior query so subsequent queries read
 * directly from the chunk typed array with zero trigonometric relief math or Map allocations.
 * Returns `NaN` when water, cliffs, chunk borders, or weighted terrace transitions need 7x7 BFS.
 */
export function sampleCapytorioChunkBaseHeightAt(
  gx: number,
  gz: number,
  surfaceId: string
): number {
  const k = ensureActiveKernel();
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const cx = Math.floor(ix / CHUNK_SIZE);
  const cy = Math.floor(iz / CHUNK_SIZE);
  const lx = ix - cx * CHUNK_SIZE;
  const ly = iz - cy * CHUNK_SIZE;
  if (lx < 3 || lx > CHUNK_SIZE - 4 || ly < 3 || ly > CHUNK_SIZE - 4) {
    return Number.NaN;
  }
  const chunk = getOrGenerateFullChunk(k, cx, cy);
  ensureChunkCliffs(k, chunk);
  if (chunk.hasWater || chunk.cliffTileIndices.length > 0 || chunk.uniformTerrace < 0) {
    return Number.NaN;
  }
  let fastTerrace: number;
  if (k.planetId === 'penguin_world' || (k.config.cliffRichness ?? 1) <= 0) {
    fastTerrace = 0;
  } else if (chunk.uniformTerrace === 0 || chunk.uniformTerraceWeight === 0) {
    fastTerrace = 0;
  } else if (chunk.uniformTerraceWeight === 255) {
    fastTerrace = chunk.uniformTerrace;
  } else {
    return Number.NaN;
  }
  let heights = chunk.baseHeightCache;
  if (heights === null || chunk.baseHeightCacheSurfaceId !== surfaceId) {
    heights = heights ?? new Float32Array(CHUNK_TILES);
    const seed = k.config.seed;
    const terraceY =
      surfaceId === 'penguin_world' ? 0 : computeCapytorioTerraceElevationY(fastTerrace);
    const baseGx = cx * CHUNK_SIZE;
    const baseGz = cy * CHUNK_SIZE;
    for (let z = 0; z < CHUNK_SIZE; z++) {
      const rowOff = z * CHUNK_SIZE;
      const worldZ = baseGz + z;
      for (let x = 0; x < CHUNK_SIZE; x++) {
        heights[rowOff + x] =
          computeCapytorioBaseGroundReliefY(baseGx + x, worldZ, seed, surfaceId) + terraceY;
      }
    }
    chunk.baseHeightCache = heights;
    chunk.baseHeightCacheSurfaceId = surfaceId;
  }
  return heights[ly * CHUNK_SIZE + lx];
}

/**
 * Returns true when the active planet kernel already has gameplay chunk (cx, cy) cached in O(1).
 */
export function hasCachedCapytorioGameplayChunk(cx: number, cy: number): boolean {
  const k = ensureActiveKernel();
  if (k.lastFullChunk && k.lastFullCx === cx && k.lastFullCy === cy) {
    return true;
  }
  const key = (cx + 32768) * 65536 + (cy + 32768);
  return k.fullChunks.has(key);
}

/**
 * Hydrates a 32x32 gameplay chunk pre-baked off-thread by `capytorioTerrain.worker.ts` directly
 * into the active kernel cache so main-thread exploration hits O(1) memory with 0 ms noise stall.
 */
export function injectPrebakedCapytorioGameplayChunk(
  revision: number,
  planetId: CapytorioPlanetId,
  payload: CapytorioGameplayChunkPayload
): boolean {
  if (revision !== mapGenRevision || planetId !== ensureActiveKernel().planetId) {
    return false;
  }
  if (
    !payload ||
    payload.tileIds.length !== CHUNK_TILES ||
    payload.resKind.length !== CHUNK_TILES ||
    payload.resAmount.length !== CHUNK_TILES ||
    payload.treeStyle.length !== CHUNK_TILES ||
    payload.treeOffX.length !== CHUNK_TILES ||
    payload.treeOffZ.length !== CHUNK_TILES
  ) {
    return false;
  }
  const k = ensureActiveKernel();
  const cx = Math.trunc(payload.cx);
  const cy = Math.trunc(payload.cy);
  const key = (cx + 32768) * 65536 + (cy + 32768);
  if (k.fullChunks.has(key)) {
    return true;
  }
  const cliffMask =
    payload.cliffMask && payload.cliffMask.length === CHUNK_TILES
      ? payload.cliffMask
      : EMPTY_CLIFF_MASK;
  const cliffTerrace =
    payload.cliffTerrace && payload.cliffTerrace.length === CHUNK_TILES
      ? payload.cliffTerrace
      : EMPTY_CLIFF_TERRACE;
  const cliffTerraceWeight =
    payload.cliffTerraceWeight && payload.cliffTerraceWeight.length === CHUNK_TILES
      ? payload.cliffTerraceWeight
      : FULL_TERRACE_WEIGHT;
  const summary = computeChunkUniformSummary(
    k.tileMetaById,
    payload.tileIds,
    cliffTerrace,
    cliffTerraceWeight
  );
  const chunk: CachedNauvisChunk = {
    cx,
    cy,
    tileIds: payload.tileIds,
    resKind: payload.resKind,
    resAmount: payload.resAmount,
    treeStyle: payload.treeStyle,
    treeOffX: payload.treeOffX,
    treeOffZ: payload.treeOffZ,
    spawnerCoords: payload.spawnerCoords ?? EMPTY_SPAWNER_COORDS,
    cliffMask,
    cliffTileIndices: buildChunkCliffTileIndices(cliffMask),
    cliffTerrace,
    cliffTerraceWeight,
    hasWater: summary.hasWater,
    uniformTerrace: summary.uniformTerrace,
    uniformTerraceWeight: summary.uniformTerraceWeight,
    cliffsReady: true,
    baseHeightCache: null,
    baseHeightCacheSurfaceId: '',
  };
  k.fullChunks.set(key, chunk);
  if (k.fullChunks.size > MAX_CACHED_FULL_CHUNKS) {
    const oldestKey = k.fullChunks.keys().next().value;
    if (oldestKey !== undefined) k.fullChunks.delete(oldestKey);
    k.fullRenderer.trim(MAX_CACHED_FULL_CHUNKS);
  }
  return true;
}

/**
 * Evaluates a 32x32 gameplay chunk inside a Web Worker (using the warm WASM SIMD kernel)
 * and returns freshly owned TypedArrays safe for zero-copy `postMessage` transfer.
 */
export function bakeCapytorioGameplayChunkForWorker(
  planetId: CapytorioPlanetId,
  config: CapytorioMapGenConfig,
  cx: number,
  cy: number
): CapytorioGameplayChunkPayload {
  activateKernelForConfigAndPlanet(config, planetId);
  const k = ensureActiveKernel();
  const chunk = getOrGenerateFullChunk(k, Math.trunc(cx), Math.trunc(cy));
  ensureChunkCliffs(k, chunk);
  return {
    cx: chunk.cx,
    cy: chunk.cy,
    tileIds: new Int16Array(chunk.tileIds),
    resKind: new Int8Array(chunk.resKind),
    resAmount: new Int32Array(chunk.resAmount),
    treeStyle: new Uint8Array(chunk.treeStyle),
    treeOffX: new Int8Array(chunk.treeOffX),
    treeOffZ: new Int8Array(chunk.treeOffZ),
    spawnerCoords: new Int16Array(chunk.spawnerCoords),
    cliffMask: new Uint8Array(chunk.cliffMask),
    cliffTerrace: new Int16Array(chunk.cliffTerrace),
    cliffTerraceWeight: new Uint8Array(chunk.cliffTerraceWeight),
  };
}

/**
 * Evaluates a batch of `(cx, cy)` chunks for sparse resources inside `capytorioTerrain.worker.ts`
 * and packs results into two freshly owned Transferable `Int32Array` buffers:
 * - `chunkMeta`: `[cx, cy, entryCount, ...]` (3 ints per chunk)
 * - `packedEntries`: `[tileIdx, resKindIdx, amount, ...]` (3 ints per resource tile)
 */
export function scanCapytorioResourceChunksForWorker(
  planetId: CapytorioPlanetId,
  config: CapytorioMapGenConfig,
  chunkCoords: Int32Array
): { chunkMeta: Int32Array; packedEntries: Int32Array } {
  activateKernelForConfigAndPlanet(config, planetId);
  const k = ensureActiveKernel();
  const numChunks = Math.floor(chunkCoords.length / 2);
  const chunkMeta = new Int32Array(numChunks * 3);
  const sparseList: Int32Array[] = new Array(numChunks);
  let totalInts = 0;

  for (let i = 0; i < numChunks; i++) {
    const cx = Math.trunc(chunkCoords[i * 2]);
    const cy = Math.trunc(chunkCoords[i * 2 + 1]);
    const key = (cx + 32768) * 65536 + (cy + 32768);
    const fullCached = k.fullChunks.get(key);
    let sparse: Int32Array;
    if (fullCached) {
      let count = 0;
      const rk = fullCached.resKind;
      const ra = fullCached.resAmount;
      for (let idx = 0; idx < CHUNK_TILES; idx++) {
        if (rk[idx] >= 0 && ra[idx] > 0) count++;
      }
      if (count === 0) {
        sparse = EMPTY_SPARSE_RESOURCES;
      } else {
        sparse = new Int32Array(count * 3);
        let off = 0;
        for (let idx = 0; idx < CHUNK_TILES; idx++) {
          if (rk[idx] >= 0 && ra[idx] > 0) {
            sparse[off++] = idx;
            sparse[off++] = rk[idx];
            sparse[off++] = ra[idx];
          }
        }
      }
    } else {
      sparse = getOrScanChunkResourcesSparse(k, cx, cy);
    }
    sparseList[i] = sparse;
    chunkMeta[i * 3] = cx;
    chunkMeta[i * 3 + 1] = cy;
    chunkMeta[i * 3 + 2] = Math.floor(sparse.length / 3);
    totalInts += sparse.length;
  }

  const packedEntries = new Int32Array(totalInts);
  let writeOff = 0;
  for (let i = 0; i < numChunks; i++) {
    const s = sparseList[i];
    if (s.length > 0) {
      packedEntries.set(s, writeOff);
      writeOff += s.length;
    }
  }
  return { chunkMeta, packedEntries };
}

/**
 * Hydrates a batch of worker-scanned sparse resource chunks directly into `k.resourceChunks`
 * on the main thread in O(chunks) with zero WASM noise evaluation.
 */
export function injectPrebakedCapytorioResourceChunks(
  revision: number,
  planetId: CapytorioPlanetId,
  chunkMeta: Int32Array,
  packedEntries: Int32Array
): number {
  if (revision !== mapGenRevision || planetId !== ensureActiveKernel().planetId) {
    return 0;
  }
  const k = ensureActiveKernel();
  const numChunks = Math.floor(chunkMeta.length / 3);
  let readOff = 0;
  let injected = 0;
  for (let i = 0; i < numChunks; i++) {
    const cx = Math.trunc(chunkMeta[i * 3]);
    const cy = Math.trunc(chunkMeta[i * 3 + 1]);
    const entryCount = Math.max(0, Math.trunc(chunkMeta[i * 3 + 2]));
    const intLen = entryCount * 3;
    if (readOff + intLen > packedEntries.length) break;
    const key = (cx + 32768) * 65536 + (cy + 32768);
    if (!k.resourceChunks.has(key)) {
      const sparse =
        intLen === 0
          ? EMPTY_SPARSE_RESOURCES
          : packedEntries.slice(readOff, readOff + intLen);
      k.resourceChunks.set(key, sparse);
      if (k.resourceChunks.size > MAX_CACHED_RESOURCE_CHUNKS) {
        const oldestKey = k.resourceChunks.keys().next().value;
        if (oldestKey !== undefined) k.resourceChunks.delete(oldestKey);
      }
      injected++;
    }
    readOff += intLen;
  }
  return injected;
}

/**
 * Bakes a 32x32 sRGB RGBA clipmap chunk (`scale < 64`) inside a Web Worker and returns
 * a freshly owned `Uint8Array` safe for zero-copy `postMessage` transfer.
 */
export function bakeCapytorioClipmapChunkForWorker(
  planetId: CapytorioPlanetId,
  config: CapytorioMapGenConfig,
  scale: number,
  cx: number,
  cy: number
): Uint8Array {
  activateKernelForConfigAndPlanet(config, planetId);
  const rgba = getOrBakeCapytorioClipmapChunkRGBA(scale, Math.trunc(cx), Math.trunc(cy));
  return new Uint8Array(rgba);
}

function getOrGenerateOverviewTileId(
  k: CompiledWorldKernel,
  gx: number,
  gz: number,
  scale: number
): number {
  let renderer = k.overviewRenderers.get(scale);
  if (!renderer) {
    renderer = FactorioPreview.renderer(SPACE_AGE_NOISE_DATA, toWasmNoisePlanetName(k.planetId), k.mgs, scale);
    k.overviewRenderers.set(scale, renderer);
  }
  const sx = Math.floor(gx / scale);
  const sy = Math.floor(gz / scale);
  const cx = Math.floor(sx / CHUNK_SIZE);
  const cy = Math.floor(sy / CHUNK_SIZE);
  const key = `${scale}:${cx},${cy}`;
  let tiles = k.overviewChunks.get(key);
  if (!tiles) {
    tiles = renderer._sampleOverviewTiles!(cx, cy);
    k.overviewChunks.set(key, tiles);
    if (k.overviewChunks.size > MAX_CACHED_OVERVIEW_CHUNKS) {
      const oldestKey = k.overviewChunks.keys().next().value;
      if (oldestKey !== undefined) k.overviewChunks.delete(oldestKey);
    }
  }
  const lx = sx - cx * CHUNK_SIZE;
  const ly = sy - cy * CHUNK_SIZE;
  return tiles[ly * CHUNK_SIZE + lx] ?? 0;
}

function populateTerrainSampleFromTileId(
  k: CompiledWorldKernel,
  tileId: number,
  out: CapytorioTerrainSample
): CapytorioTerrainSample {
  const meta = k.tileMetaById[tileId] ?? FALLBACK_GRASS_META;
  out.type = meta.terrainType;
  out.isWater = meta.isWater;
  out.liquidKind = meta.isWater ? (meta.liquidKind ?? 'water') : undefined;
  out.elevationY = meta.elevationY;
  out.waterDepth = meta.waterDepth;
  out.sandBlend = meta.sandBlend;
  out.moisture = meta.moisture;
  out.aux = meta.aux;
  out.colorR = meta.r;
  out.colorG = meta.g;
  out.colorB = meta.b;
  out.factorioTileName = k.tileNames[tileId] ?? 'grass-2';
  return out;
}

const _terrainScratch: CapytorioTerrainSample = {
  type: 'grass',
  isWater: false,
  liquidKind: undefined,
  elevationY: -0.02,
  waterDepth: 0,
  sandBlend: 0,
  moisture: 0.5,
  aux: 0.5,
  colorR: 0.27,
  colorG: 0.44,
  colorB: 0.16,
  factorioTileName: 'grass-2',
};

export function sampleCapytorioTerrainDetail(
  gx: number,
  gz: number,
  out: CapytorioTerrainSample = _terrainScratch
): CapytorioTerrainSample {
  const k = ensureActiveKernel();
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const cx = Math.floor(ix / CHUNK_SIZE);
  const cy = Math.floor(iz / CHUNK_SIZE);
  const chunk = getOrGenerateFullChunk(k, cx, cy);
  const lx = ix - cx * CHUNK_SIZE;
  const ly = iz - cy * CHUNK_SIZE;
  const tileId = chunk.tileIds[ly * CHUNK_SIZE + lx] ?? 0;
  return populateTerrainSampleFromTileId(k, tileId, out);
}

/**
 * High-altitude fast terrain sampler for zoomed-out strategic deck LODs (lodStep >= 4).
 * Uses factorio-mapgen's tile-only overview evaluator so 512x512..1024x1024 tile continents
 * generate in milliseconds without materializing unseen entity chunks.
 */
export function sampleCapytorioTerrainForDeck(
  gx: number,
  gz: number,
  lodStep: number,
  out: CapytorioTerrainSample = _terrainScratch
): CapytorioTerrainSample {
  if (lodStep <= 2) {
    return sampleCapytorioTerrainDetail(gx, gz, out);
  }
  const k = ensureActiveKernel();
  const scale = lodStep >= 8 ? 8 : 4;
  const tileId = getOrGenerateOverviewTileId(k, Math.floor(gx), Math.floor(gz), scale);
  return populateTerrainSampleFromTileId(k, tileId, out);
}

export function sampleCapytorioTerrain(gx: number, gz: number): CapytorioTerrainType {
  return sampleCapytorioTerrainDetail(gx, gz, _terrainScratch).type;
}

export function sampleCapytorioBaseResource(
  gx: number,
  gz: number
): { resource: CapytorioItemId; initialAmount: number } | null {
  const k = ensureActiveKernel();
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const cx = Math.floor(ix / CHUNK_SIZE);
  const cy = Math.floor(iz / CHUNK_SIZE);
  const chunk = getOrGenerateFullChunk(k, cx, cy);
  const lx = ix - cx * CHUNK_SIZE;
  const ly = iz - cy * CHUNK_SIZE;
  const idx = ly * CHUNK_SIZE + lx;
  const rKind = chunk.resKind[idx];
  if (rKind < 0) return null;
  const resId = ALL_SPACE_AGE_RESOURCE_IDS[rKind];
  if (!resId) return null;
  return {
    resource: resId,
    initialAmount: chunk.resAmount[idx],
  };
}

export interface CapytorioScannedResourceTile {
  gx: number;
  gz: number;
  resource: CapytorioItemId;
  baseAmount: number;
}

export interface CapytorioResourceBoundsScanResult {
  tiles: CapytorioScannedResourceTile[];
  pendingChunks: number;
  totalChunks: number;
  missingChunkCoords: number[];
}

const MAX_SCAN_BOUNDS_EXTENT_TILES = 6_144;
const MAX_SCAN_BOUNDS_CHUNKS = 49_152;
const MAX_MISSING_CHUNK_DISPATCH_PAIRS = 1_024;

/**
 * Fast O(chunks) rectangular resource tile scanner for Map Resource Search (FFF-426).
 * Uses already-cached `fullChunks` directly and falls back to the lightweight sparse
 * `resourceChunks` cache (`getOrScanChunkResourcesSparse`) so wide visible-extent scans never
 * allocate terrain/tree arrays or evict the 3D terrain chunk cache.
 *
 * When `maxNewChunks === 0` (off-thread worker mode), performs ZERO synchronous WASM chunk
 * evaluations on the main thread and returns `missingChunkCoords` (packed `[cx, cy, ...]`) in
 * expanding rings around `(centerGx, centerGz)` for background worker dispatch.
 */
export function scanCapytorioResourceTilesInBounds(
  centerGx: number,
  centerGz: number,
  halfExtentX: number = 192,
  halfExtentZ: number = 192,
  includeAllCachedChunks: boolean = true,
  maxNewChunks: number = Infinity,
  maxCachedExtraRadiusTiles?: number
): CapytorioResourceBoundsScanResult {
  const k = ensureActiveKernel();
  let safeHalfX = Math.max(16, Math.min(MAX_SCAN_BOUNDS_EXTENT_TILES, Math.floor(halfExtentX)));
  let safeHalfZ = Math.max(16, Math.min(MAX_SCAN_BOUNDS_EXTENT_TILES, Math.floor(halfExtentZ)));

  // Enforce rectangular area cap so wide zoom scans stay bounded and responsive
  const estCx = Math.ceil((safeHalfX * 2) / CHUNK_SIZE) + 1;
  const estCz = Math.ceil((safeHalfZ * 2) / CHUNK_SIZE) + 1;
  if (estCx * estCz > MAX_SCAN_BOUNDS_CHUNKS) {
    const scale = Math.sqrt(MAX_SCAN_BOUNDS_CHUNKS / (estCx * estCz));
    safeHalfX = Math.max(16, Math.floor(safeHalfX * scale) - 16);
    safeHalfZ = Math.max(16, Math.floor(safeHalfZ * scale) - 16);
  }

  const minCx = Math.floor((centerGx - safeHalfX) / CHUNK_SIZE);
  const maxCx = Math.floor((centerGx + safeHalfX) / CHUNK_SIZE);
  const minCy = Math.floor((centerGz - safeHalfZ) / CHUNK_SIZE);
  const maxCy = Math.floor((centerGz + safeHalfZ) / CHUNK_SIZE);
  const cCx = Math.floor(centerGx / CHUNK_SIZE);
  const cCy = Math.floor(centerGz / CHUNK_SIZE);
  const maxRing = Math.max(
    Math.abs(cCx - minCx),
    Math.abs(maxCx - cCx),
    Math.abs(cCy - minCy),
    Math.abs(maxCy - cCy)
  );

  const visitedChunkKeys = new Set<number>();
  const out: CapytorioScannedResourceTile[] = [];
  const missingChunkCoords: number[] = [];
  const budget = Number.isFinite(maxNewChunks) ? Math.max(0, Math.floor(maxNewChunks)) : Infinity;
  let generatedNewChunks = 0;
  let pendingChunks = 0;
  let totalChunks = 0;

  const appendFullChunk = (chunk: CachedNauvisChunk): void => {
    const baseGx = chunk.cx * CHUNK_SIZE;
    const baseGz = chunk.cy * CHUNK_SIZE;
    const resKind = chunk.resKind;
    const resAmount = chunk.resAmount;
    for (let ly = 0; ly < CHUNK_SIZE; ly++) {
      const rowOff = ly * CHUNK_SIZE;
      const gz = baseGz + ly;
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const idx = rowOff + lx;
        const rk = resKind[idx];
        if (rk < 0) continue;
        const resId = ALL_SPACE_AGE_RESOURCE_IDS[rk];
        if (!resId) continue;
        const amt = resAmount[idx];
        if (amt <= 0) continue;
        out.push({
          gx: baseGx + lx,
          gz,
          resource: resId,
          baseAmount: amt,
        });
      }
    }
  };

  const appendSparseChunk = (cx: number, cy: number, sparse: Int32Array): void => {
    if (sparse.length === 0) return;
    const baseGx = cx * CHUNK_SIZE;
    const baseGz = cy * CHUNK_SIZE;
    for (let s = 0; s < sparse.length; s += 3) {
      const idx = sparse[s];
      const rk = sparse[s + 1];
      const amt = sparse[s + 2];
      if (rk < 0 || amt <= 0) continue;
      const resId = ALL_SPACE_AGE_RESOURCE_IDS[rk];
      if (!resId) continue;
      out.push({
        gx: baseGx + (idx & (CHUNK_SIZE - 1)),
        gz: baseGz + (idx >>> 5),
        resource: resId,
        baseAmount: amt,
      });
    }
  };

  const visitChunk = (cx: number, cy: number): void => {
    if (cx < minCx || cx > maxCx || cy < minCy || cy > maxCy) return;
    const key = (cx + 32768) * 65536 + (cy + 32768);
    if (visitedChunkKeys.has(key)) return;
    visitedChunkKeys.add(key);
    totalChunks++;

    const fullCached = k.fullChunks.get(key);
    if (fullCached) {
      appendFullChunk(fullCached);
      return;
    }
    const sparseCached = k.resourceChunks.get(key);
    if (sparseCached) {
      appendSparseChunk(cx, cy, sparseCached);
      return;
    }
    if (generatedNewChunks < budget) {
      const sparse = getOrScanChunkResourcesSparse(k, cx, cy);
      generatedNewChunks++;
      appendSparseChunk(cx, cy, sparse);
    } else {
      pendingChunks++;
      if (missingChunkCoords.length < MAX_MISSING_CHUNK_DISPATCH_PAIRS * 2) {
        missingChunkCoords.push(cx, cy);
      }
    }
  };

  // Visit in expanding square rings around camera center so nearest visible patches appear first
  visitChunk(cCx, cCy);
  for (let r = 1; r <= maxRing; r++) {
    for (let cx = cCx - r; cx <= cCx + r; cx++) {
      visitChunk(cx, cCy - r);
      visitChunk(cx, cCy + r);
    }
    for (let cy = cCy - r + 1; cy <= cCy + r - 1; cy++) {
      visitChunk(cCx - r, cy);
      visitChunk(cCx + r, cy);
    }
  }

  if (includeAllCachedChunks) {
    const hasExtraLimit =
      typeof maxCachedExtraRadiusTiles === 'number' &&
      Number.isFinite(maxCachedExtraRadiusTiles) &&
      maxCachedExtraRadiusTiles > 0;
    const extraChunkLimit = hasExtraLimit ? Math.ceil(maxCachedExtraRadiusTiles / CHUNK_SIZE) + 1 : 0;
    for (const [key, chunk] of k.fullChunks) {
      if (visitedChunkKeys.has(key)) continue;
      if (
        hasExtraLimit &&
        (Math.abs(chunk.cx - cCx) > extraChunkLimit || Math.abs(chunk.cy - cCy) > extraChunkLimit)
      ) {
        continue;
      }
      visitedChunkKeys.add(key);
      appendFullChunk(chunk);
    }
    for (const [key, sparse] of k.resourceChunks) {
      if (visitedChunkKeys.has(key)) continue;
      const cy = (key % 65536) - 32768;
      const cx = Math.floor(key / 65536) - 32768;
      if (
        hasExtraLimit &&
        (Math.abs(cx - cCx) > extraChunkLimit || Math.abs(cy - cCy) > extraChunkLimit)
      ) {
        continue;
      }
      visitedChunkKeys.add(key);
      appendSparseChunk(cx, cy, sparse);
    }
  }

  return { tiles: out, pendingChunks, totalChunks, missingChunkCoords };
}

export interface CapytorioChunkSummaryBoundsScanResult {
  summaries: CapytorioChunkResourceSummary[];
  pendingChunks: number;
  totalChunks: number;
  missingChunkCoords: number[];
}

const FLUID_SUMMARY_RESOURCE_IDS = new Set<CapytorioItemId>([
  'crude_oil',
  'sulfuric_acid_geyser',
  'lithium_brine',
  'fluorine_vent',
]);

// Reusable zero-GC scratch arrays for one-time 32x32 local chunk resource summarization
const _summaryKindScratch = new Int8Array(CHUNK_SIZE * CHUNK_SIZE).fill(-1);
const _summaryAmtScratch = new Int32Array(CHUNK_SIZE * CHUNK_SIZE);
const _summaryVisitedScratch = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE);
const _summaryTouchedScratch = new Int16Array(CHUNK_SIZE * CHUNK_SIZE);
const _summaryQueueScratch = new Int16Array(CHUNK_SIZE * CHUNK_SIZE);

function summarizeChunkResourcesOnce(
  cx: number,
  cy: number,
  fullChunk: CachedNauvisChunk | undefined,
  sparse: Int32Array | undefined
): ReadonlyArray<CapytorioChunkResourceSummary> {
  let touchedCount = 0;
  if (fullChunk) {
    const resKind = fullChunk.resKind;
    const resAmount = fullChunk.resAmount;
    for (let idx = 0; idx < CHUNK_SIZE * CHUNK_SIZE; idx++) {
      const rk = resKind[idx];
      if (rk < 0) continue;
      const amt = resAmount[idx];
      if (amt <= 0) continue;
      _summaryKindScratch[idx] = rk;
      _summaryAmtScratch[idx] = amt;
      _summaryVisitedScratch[idx] = 0;
      _summaryTouchedScratch[touchedCount++] = idx;
    }
  } else if (sparse && sparse.length > 0) {
    for (let s = 0; s < sparse.length; s += 3) {
      const idx = sparse[s];
      const rk = sparse[s + 1];
      const amt = sparse[s + 2];
      if (rk < 0 || amt <= 0) continue;
      _summaryKindScratch[idx] = rk;
      _summaryAmtScratch[idx] = amt;
      _summaryVisitedScratch[idx] = 0;
      _summaryTouchedScratch[touchedCount++] = idx;
    }
  }

  if (touchedCount === 0) {
    return EMPTY_CHUNK_SUMMARIES;
  }

  const baseGx = cx * CHUNK_SIZE;
  const baseGz = cy * CHUNK_SIZE;
  const summaries: CapytorioChunkResourceSummary[] = [];

  for (let t = 0; t < touchedCount; t++) {
    const startIdx = _summaryTouchedScratch[t];
    if (_summaryVisitedScratch[startIdx]) continue;
    const rk = _summaryKindScratch[startIdx];
    const resId = ALL_SPACE_AGE_RESOURCE_IDS[rk];
    if (!resId) {
      _summaryVisitedScratch[startIdx] = 1;
      continue;
    }

    if (FLUID_SUMMARY_RESOURCE_IDS.has(resId)) {
      _summaryVisitedScratch[startIdx] = 1;
      const gx = baseGx + (startIdx & (CHUNK_SIZE - 1));
      const gz = baseGz + (startIdx >>> 5);
      summaries.push({
        resource: resId,
        minGx: gx,
        maxGx: gx,
        minGz: gz,
        maxGz: gz,
        sumGx: gx,
        sumGz: gz,
        tileCount: 1,
        totalBaseAmount: _summaryAmtScratch[startIdx],
      });
      continue;
    }

    // Solid ore/mineral local flood-fill within 32x32 chunk (mergeRadius = 2)
    _summaryVisitedScratch[startIdx] = 1;
    let qHead = 0;
    let qTail = 0;
    _summaryQueueScratch[qTail++] = startIdx;

    let minGx = 0x7fffffff;
    let maxGx = -0x7fffffff;
    let minGz = 0x7fffffff;
    let maxGz = -0x7fffffff;
    let sumGx = 0;
    let sumGz = 0;
    let tileCount = 0;
    let totalBaseAmount = 0;

    while (qHead < qTail) {
      const curIdx = _summaryQueueScratch[qHead++];
      const lx = curIdx & (CHUNK_SIZE - 1);
      const ly = curIdx >>> 5;
      const gx = baseGx + lx;
      const gz = baseGz + ly;
      if (gx < minGx) minGx = gx;
      if (gx > maxGx) maxGx = gx;
      if (gz < minGz) minGz = gz;
      if (gz > maxGz) maxGz = gz;
      sumGx += gx;
      sumGz += gz;
      tileCount++;
      totalBaseAmount += _summaryAmtScratch[curIdx];

      const yMin = ly > 2 ? ly - 2 : 0;
      const yMax = ly + 2 < CHUNK_SIZE ? ly + 2 : CHUNK_SIZE - 1;
      const xMin = lx > 2 ? lx - 2 : 0;
      const xMax = lx + 2 < CHUNK_SIZE ? lx + 2 : CHUNK_SIZE - 1;
      for (let ny = yMin; ny <= yMax; ny++) {
        const rowOff = ny << 5;
        for (let nx = xMin; nx <= xMax; nx++) {
          const nIdx = rowOff + nx;
          if (_summaryVisitedScratch[nIdx]) continue;
          if (_summaryKindScratch[nIdx] === rk) {
            _summaryVisitedScratch[nIdx] = 1;
            _summaryQueueScratch[qTail++] = nIdx;
          }
        }
      }
    }

    summaries.push({
      resource: resId,
      minGx,
      maxGx,
      minGz,
      maxGz,
      sumGx,
      sumGz,
      tileCount,
      totalBaseAmount,
    });
  }

  // Clean only touched scratch slots in O(touchedCount)
  for (let t = 0; t < touchedCount; t++) {
    const idx = _summaryTouchedScratch[t];
    _summaryKindScratch[idx] = -1;
    _summaryAmtScratch[idx] = 0;
    _summaryVisitedScratch[idx] = 0;
  }

  return summaries;
}

/**
 * Zero-GC per-chunk resource summary scanner for high-altitude Map Search.
 * Visits `[minCx..maxCx] x [minCy..maxCy]` in expanding square rings around `(centerGx, centerGz)`
 * with ZERO `Set` allocation and ZERO per-tile object allocations—returning cached per-chunk patch
 * pieces computed once per scanned `32x32` chunk.
 */
export function scanCapytorioChunkResourceSummariesInBounds(
  centerGx: number,
  centerGz: number,
  halfExtentX: number = 192,
  halfExtentZ: number = 192,
  maxNewChunks: number = Infinity
): CapytorioChunkSummaryBoundsScanResult {
  const k = ensureActiveKernel();
  let safeHalfX = Math.max(16, Math.min(MAX_SCAN_BOUNDS_EXTENT_TILES, Math.floor(halfExtentX)));
  let safeHalfZ = Math.max(16, Math.min(MAX_SCAN_BOUNDS_EXTENT_TILES, Math.floor(halfExtentZ)));

  const estCx = Math.ceil((safeHalfX * 2) / CHUNK_SIZE) + 1;
  const estCz = Math.ceil((safeHalfZ * 2) / CHUNK_SIZE) + 1;
  if (estCx * estCz > MAX_SCAN_BOUNDS_CHUNKS) {
    const scale = Math.sqrt(MAX_SCAN_BOUNDS_CHUNKS / (estCx * estCz));
    safeHalfX = Math.max(16, Math.floor(safeHalfX * scale) - 16);
    safeHalfZ = Math.max(16, Math.floor(safeHalfZ * scale) - 16);
  }

  const minCx = Math.floor((centerGx - safeHalfX) / CHUNK_SIZE);
  const maxCx = Math.floor((centerGx + safeHalfX) / CHUNK_SIZE);
  const minCy = Math.floor((centerGz - safeHalfZ) / CHUNK_SIZE);
  const maxCy = Math.floor((centerGz + safeHalfZ) / CHUNK_SIZE);
  const cCx = Math.floor(centerGx / CHUNK_SIZE);
  const cCy = Math.floor(centerGz / CHUNK_SIZE);
  const maxRing = Math.max(
    Math.abs(cCx - minCx),
    Math.abs(maxCx - cCx),
    Math.abs(cCy - minCy),
    Math.abs(maxCy - cCy)
  );

  const summaries: CapytorioChunkResourceSummary[] = [];
  const missingChunkCoords: number[] = [];
  const budget = Number.isFinite(maxNewChunks) ? Math.max(0, Math.floor(maxNewChunks)) : Infinity;
  const dispatchLimitInts = 512 * 2;
  let generatedNewChunks = 0;
  let pendingChunks = 0;
  let totalChunks = 0;

  const visitChunk = (cx: number, cy: number): void => {
    if (cx < minCx || cx > maxCx || cy < minCy || cy > maxCy) return;
    totalChunks++;
    const key = (cx + 32768) * 65536 + (cy + 32768);

    const cachedSummary = k.resourceChunkSummaries.get(key);
    if (cachedSummary !== undefined) {
      for (let i = 0; i < cachedSummary.length; i++) {
        summaries.push(cachedSummary[i]);
      }
      return;
    }

    const fullCached = k.fullChunks.get(key);
    if (fullCached) {
      const built = summarizeChunkResourcesOnce(cx, cy, fullCached, undefined);
      k.resourceChunkSummaries.set(key, built);
      if (k.resourceChunkSummaries.size > MAX_CACHED_RESOURCE_CHUNKS) {
        const oldestKey = k.resourceChunkSummaries.keys().next().value;
        if (oldestKey !== undefined) k.resourceChunkSummaries.delete(oldestKey);
      }
      for (let i = 0; i < built.length; i++) {
        summaries.push(built[i]);
      }
      return;
    }

    const sparseCached = k.resourceChunks.get(key);
    if (sparseCached !== undefined) {
      const built = summarizeChunkResourcesOnce(cx, cy, undefined, sparseCached);
      k.resourceChunkSummaries.set(key, built);
      if (k.resourceChunkSummaries.size > MAX_CACHED_RESOURCE_CHUNKS) {
        const oldestKey = k.resourceChunkSummaries.keys().next().value;
        if (oldestKey !== undefined) k.resourceChunkSummaries.delete(oldestKey);
      }
      for (let i = 0; i < built.length; i++) {
        summaries.push(built[i]);
      }
      return;
    }

    if (generatedNewChunks < budget) {
      const sparse = getOrScanChunkResourcesSparse(k, cx, cy);
      generatedNewChunks++;
      const built = summarizeChunkResourcesOnce(cx, cy, undefined, sparse);
      k.resourceChunkSummaries.set(key, built);
      if (k.resourceChunkSummaries.size > MAX_CACHED_RESOURCE_CHUNKS) {
        const oldestKey = k.resourceChunkSummaries.keys().next().value;
        if (oldestKey !== undefined) k.resourceChunkSummaries.delete(oldestKey);
      }
      for (let i = 0; i < built.length; i++) {
        summaries.push(built[i]);
      }
    } else {
      pendingChunks++;
      if (missingChunkCoords.length < dispatchLimitInts) {
        missingChunkCoords.push(cx, cy);
      }
    }
  };

  // Expanding square rings visit every chunk inside [minCx..maxCx] x [minCy..maxCy] exactly once
  visitChunk(cCx, cCy);
  for (let r = 1; r <= maxRing; r++) {
    for (let cx = cCx - r; cx <= cCx + r; cx++) {
      visitChunk(cx, cCy - r);
      visitChunk(cx, cCy + r);
    }
    for (let cy = cCy - r + 1; cy <= cCy + r - 1; cy++) {
      visitChunk(cCx - r, cy);
      visitChunk(cCx + r, cy);
    }
  }

  return { summaries, pendingChunks, totalChunks, missingChunkCoords };
}

/**
 * Fast O(chunks) resource tile scanner for Map Resource Search (FFF-426).
 * Scans every already-cached `32x32` chunk on the active planet PLUS ensures all chunks within
 * `radiusTiles` of `(centerGx, centerGz)` are sparse-scanned and cached without evicting `fullChunks`.
 */
export function scanCapytorioResourceTilesInRadius(
  centerGx: number,
  centerGz: number,
  radiusTiles: number = 192,
  includeAllCachedChunks: boolean = true
): CapytorioScannedResourceTile[] {
  return scanCapytorioResourceTilesInBounds(
    centerGx,
    centerGz,
    radiusTiles,
    radiusTiles,
    includeAllCachedChunks,
    Infinity
  ).tiles;
}

const _treeScratch: CapytorioTreeSample = {
  hasTree: false,
  style: 0,
  offsetX: 0,
  offsetZ: 0,
};

/**
 * Samples exact Factorio Capys World tree presence, species style, and 1/16-tile off-grid offset
 * with zero heap allocations.
 */
export function sampleCapytorioTreeDetail(
  gx: number,
  gz: number,
  out: CapytorioTreeSample = _treeScratch
): CapytorioTreeSample {
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  // Keep exact drop-pod spawn tile clear so hero never spawns inside a trunk
  if (Math.abs(ix) <= 2 && Math.abs(iz) <= 2) {
    out.hasTree = false;
    out.style = 0;
    out.offsetX = 0;
    out.offsetZ = 0;
    return out;
  }
  const k = ensureActiveKernel();
  const cx = Math.floor(ix / CHUNK_SIZE);
  const cy = Math.floor(iz / CHUNK_SIZE);
  const chunk = getOrGenerateFullChunk(k, cx, cy);
  const lx = ix - cx * CHUNK_SIZE;
  const ly = iz - cy * CHUNK_SIZE;
  const idx = ly * CHUNK_SIZE + lx;
  let style = chunk.treeStyle[idx] as CapytorioTreeStyleCode;
  if (
    style !== 0 &&
    !chunk.cliffsReady &&
    k.planetId !== 'penguin_world' &&
    (k.config.cliffRichness ?? 1) > 0
  ) {
    const sanctuaryRadius =
      k.planetId === 'capys_world'
        ? CAPYTORIO_CAPYS_WORLD_CLIFF_SANCTUARY_RADIUS
        : CAPYTORIO_PLANET_CLIFF_SANCTUARY_RADIUS;
    if (ix * ix + iz * iz >= sanctuaryRadius * sanctuaryRadius) {
      ensureChunkCliffs(k, chunk);
      style = chunk.treeStyle[idx] as CapytorioTreeStyleCode;
    }
  }
  if (style === 0 || chunk.resKind[idx] >= 0) {
    out.hasTree = false;
    out.style = 0;
    out.offsetX = 0;
    out.offsetZ = 0;
    return out;
  }
  out.hasTree = true;
  out.style = style;
  out.offsetX = chunk.treeOffX[idx] / 128;
  out.offsetZ = chunk.treeOffZ[idx] / 128;
  return out;
}

export function sampleCapytorioTreeAt(gx: number, gz: number): boolean {
  return sampleCapytorioTreeDetail(gx, gz, _treeScratch).hasTree;
}

// ---------------------------------------------------------------------------
// Multi-Scale Clipmap Chunk Baker (32x32 sRGB RGBA chunks for scales 1..256)
// ---------------------------------------------------------------------------

const MAX_CACHED_CLIPMAP_CHUNKS = 1024;

const LINEAR_TO_SRGB_LUT_SIZE = 4096;
const LINEAR_TO_SRGB_LUT_MAX = LINEAR_TO_SRGB_LUT_SIZE - 1;
const LINEAR_TO_SRGB_LUT = new Uint8Array(LINEAR_TO_SRGB_LUT_SIZE);
for (let i = 0; i < LINEAR_TO_SRGB_LUT_SIZE; i++) {
  const c = i / LINEAR_TO_SRGB_LUT_MAX;
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  LINEAR_TO_SRGB_LUT[i] = Math.max(0, Math.min(255, Math.round(s * 255)));
}

export function linearToSrgbByte(v: number): number {
  if (v <= 0) return 0;
  if (v >= 1) return 255;
  return LINEAR_TO_SRGB_LUT[(v * LINEAR_TO_SRGB_LUT_MAX + 0.5) | 0];
}

function fastTileHash01(x: number, z: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(z, 668265263);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

// Calibrated linear reflectance of groundDeck's `deckTex` grass/soil texture so Ring 0..9
// seamlessly match 3D groundDeck luminance & warmth with zero brightness step at the deck rim.
export const CAPYTORIO_CLIPMAP_DECK_ALBEDO_R = 0.76;
export const CAPYTORIO_CLIPMAP_DECK_ALBEDO_G = 0.79;
export const CAPYTORIO_CLIPMAP_DECK_ALBEDO_B = 0.71;

function shadeClipmapLiquidTile(
  meta: FactorioTileMeta,
  tileName: string,
  outRgb: [number, number, number]
): void {
  const kind = meta.liquidKind ?? 'water';
  if (kind === 'lava') {
    outRgb[0] = linearToSrgbByte(meta.r);
    outRgb[1] = linearToSrgbByte(meta.g);
    outRgb[2] = linearToSrgbByte(meta.b);
    return;
  }
  if (kind === 'heavy_oil' || kind === 'ammonia' || kind === 'marsh') {
    outRgb[0] = linearToSrgbByte(meta.r * 0.96);
    outRgb[1] = linearToSrgbByte(meta.g * 0.98);
    outRgb[2] = linearToSrgbByte(meta.b * 0.96);
    return;
  }
  const isGreen = tileName.includes('green');
  const isDeepOcean = tileName.includes('deepwater');
  if (isDeepOcean) {
    const t = Math.min(1, Math.max(0, (meta.waterDepth - 0.35) / 0.65));
    const lr = 0.056 * (1 - t) + 0.022 * t;
    const lg = isGreen ? 0.30 * (1 - t) + 0.16 * t : 0.36 * (1 - t) + 0.18 * t;
    const lb = isGreen ? 0.28 * (1 - t) + 0.16 * t : 0.63 * (1 - t) + 0.45 * t;
    outRgb[0] = linearToSrgbByte(lr);
    outRgb[1] = linearToSrgbByte(lg);
    outRgb[2] = linearToSrgbByte(lb);
    return;
  }
  const t = Math.min(1, meta.waterDepth);
  const lr = 0.095 * (1 - t) + 0.048 * t;
  const lg = isGreen ? 0.40 * (1 - t) + 0.25 * t : 0.49 * (1 - t) + 0.35 * t;
  const lb = isGreen ? 0.37 * (1 - t) + 0.25 * t : 0.73 * (1 - t) + 0.62 * t;
  outRgb[0] = linearToSrgbByte(lr);
  outRgb[1] = linearToSrgbByte(lg);
  outRgb[2] = linearToSrgbByte(lb);
}

const _liquidRgbScratch: [number, number, number] = [0, 0, 0];

/**
 * Bakes (or returns from LRU cache) a 32x32 sRGB RGBA Uint8Array representing exact planet
 * terrain, crisp coastlines, ore patches, cliff escarpment contours, and flora at the given `scale` (tiles per texel).
 */
export function getOrBakeCapytorioClipmapChunkRGBA(
  scale: number,
  cx: number,
  cy: number
): Uint8Array {
  const k = ensureActiveKernel();
  const safeScale = scale <= 1 ? 1 : Math.round(scale);
  const key = `${safeScale}:${cx},${cy}`;
  const existing = k.clipmapRgbaChunks.get(key);
  if (existing) {
    k.clipmapRgbaChunks.delete(key);
    k.clipmapRgbaChunks.set(key, existing);
    return existing;
  }

  if (safeScale >= 64) {
    const macroRgba = bakeCapytorioMacroClipmapChunkRGBA(k.config, safeScale, cx, cy, k.planetId);
    k.clipmapRgbaChunks.set(key, macroRgba);
    if (k.clipmapRgbaChunks.size > MAX_CACHED_CLIPMAP_CHUNKS) {
      const oldestKey = k.clipmapRgbaChunks.keys().next().value;
      if (oldestKey !== undefined) k.clipmapRgbaChunks.delete(oldestKey);
    }
    return macroRgba;
  }

  const rgba = new Uint8Array(CHUNK_TILES * 4);
  const baseTileX = cx * CHUNK_SIZE * safeScale;
  const baseTileZ = cy * CHUNK_SIZE * safeScale;

  const cliffRockR =
    k.planetId === 'lava_world'
      ? 62
      : k.planetId === 'swamp_world'
        ? 82
        : k.planetId === 'zappy_world'
          ? 152
          : 134;
  const cliffRockG =
    k.planetId === 'lava_world'
      ? 54
      : k.planetId === 'swamp_world'
        ? 96
        : k.planetId === 'zappy_world'
          ? 88
          : 118;
  const cliffRockB =
    k.planetId === 'lava_world'
      ? 56
      : k.planetId === 'swamp_world'
        ? 74
        : k.planetId === 'zappy_world'
          ? 62
          : 98;
  // Directional sunlight direction (south-southeast, matching Capytorio 3D sun)
  const SUN_NX = 0.55;
  const SUN_NZ = 0.835;

  if (safeScale === 1) {
    const chunk = getOrGenerateFullChunk(k, cx, cy);
    ensureChunkCliffs(k, chunk);
    const tileIds = chunk.tileIds;
    const resKind = chunk.resKind;
    const treeStyle = chunk.treeStyle;
    const cliffMask = chunk.cliffMask;

    // Pass 1: Base terrain, ores, canopy-shaded forests, and directional 3D-shaded cliff rock faces
    for (let ly = 0; ly < CHUNK_SIZE; ly++) {
      const gz = baseTileZ + ly;
      const rowOff = ly * CHUNK_SIZE;
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const idx = rowOff + lx;
        const gx = baseTileX + lx;
        const meta = k.tileMetaById[tileIds[idx] ?? 0] ?? FALLBACK_GRASS_META;

        let sr: number;
        let sg: number;
        let sb: number;

        if (meta.isWater) {
          const tileName = k.tileNames[tileIds[idx] ?? 0] ?? '';
          shadeClipmapLiquidTile(meta, tileName, _liquidRgbScratch);
          sr = _liquidRgbScratch[0];
          sg = _liquidRgbScratch[1];
          sb = _liquidRgbScratch[2];
        } else {
          const mottling =
            Math.sin(gx * 0.17 + 0.4) * Math.cos(gz * 0.15 - 0.7) * 0.45 +
            Math.sin((gx + gz) * 0.07) * 0.35 +
            Math.cos(gx * 0.29 - gz * 0.23 + 1.1) * 0.2;
          const mDelta = mottling * 0.024;
          sr = linearToSrgbByte(meta.r * CAPYTORIO_CLIPMAP_DECK_ALBEDO_R + mDelta);
          sg = linearToSrgbByte(meta.g * CAPYTORIO_CLIPMAP_DECK_ALBEDO_G + mDelta);
          sb = linearToSrgbByte(meta.b * CAPYTORIO_CLIPMAP_DECK_ALBEDO_B + mDelta * 0.65);

          const cliffCode = cliffMask[idx];
          if (cliffCode > 0) {
            // Directional 3D-shaded cliff escarpment matching 3D cliff walls & lighting
            const [fnx, fnz] = getFactorioCliffOutwardNormal(cliffCode);
            const ndotl = fnx * SUN_NX + fnz * SUN_NZ;
            const lightFactor = ndotl >= 0 ? 0.96 + ndotl * 0.26 : 0.90 + ndotl * 0.34;
            const cMix = ndotl >= 0 ? 0.64 : 0.74;
            const litR = Math.min(255, Math.max(0, cliffRockR * lightFactor));
            const litG = Math.min(255, Math.max(0, cliffRockG * lightFactor));
            const litB = Math.min(255, Math.max(0, cliffRockB * lightFactor));
            sr = Math.round(sr * (1 - cMix) + litR * cMix);
            sg = Math.round(sg * (1 - cMix) + litG * cMix);
            sb = Math.round(sb * (1 - cMix) + litB * cMix);
          }

          const rk = resKind[idx];
          if (rk >= 0 && rk < CAPYTORIO_ORE_CLIPMAP_RGB.length) {
            const oc = CAPYTORIO_ORE_CLIPMAP_RGB[rk];
            const h = fastTileHash01(gx, gz);
            const shade = 0.86 + h * 0.24;
            sr = Math.round(sr * 0.16 + Math.min(255, oc[0] * shade) * 0.84);
            sg = Math.round(sg * 0.16 + Math.min(255, oc[1] * shade) * 0.84);
            sb = Math.round(sb * 0.16 + Math.min(255, oc[2] * shade) * 0.84);
          } else {
            const ts = treeStyle[idx];
            if (ts > 0 && !(Math.abs(gx) <= 2 && Math.abs(gz) <= 2)) {
              const tc = CAPYTORIO_TREE_CLIPMAP_RGB[ts] ?? CAPYTORIO_TREE_CLIPMAP_RGB[1];
              const h = fastTileHash01(gx, gz);
              const shade = 0.88 + h * 0.28;
              const cover = ts === 5 ? 0.58 : 0.82;
              sr = Math.round(sr * (1 - cover) + Math.min(255, tc[0] * shade) * cover);
              sg = Math.round(sg * (1 - cover) + Math.min(255, tc[1] * shade) * cover);
              sb = Math.round(sb * (1 - cover) + Math.min(255, tc[2] * shade) * cover);
            }
          }
        }

        const p = idx * 4;
        rgba[p] = sr;
        rgba[p + 1] = sg;
        rgba[p + 2] = sb;
        rgba[p + 3] = 255;
      }
    }

    // Pass 2: Cast subtle downhill cliff shadows, uphill plateau highlights & forest canopy shadows
    // so Ring 0 retains crisp 3D depth relief after 3D cliffs & trees hand off at mid-altitude.
    for (let ly = 0; ly < CHUNK_SIZE; ly++) {
      const rowOff = ly * CHUNK_SIZE;
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const idx = rowOff + lx;
        const cliffCode = cliffMask[idx];
        if (cliffCode > 0) {
          const [fnx, fnz] = getFactorioCliffOutwardNormal(cliffCode);
          const dx = Math.round(fnx);
          const dz = Math.round(fnz);
          const downLx = lx + dx;
          const downLy = ly + dz;
          if (downLx >= 0 && downLx < CHUNK_SIZE && downLy >= 0 && downLy < CHUNK_SIZE) {
            const dIdx = downLy * CHUNK_SIZE + downLx;
            if (cliffMask[dIdx] === 0) {
              const dMeta = k.tileMetaById[tileIds[dIdx] ?? 0] ?? FALLBACK_GRASS_META;
              if (!dMeta.isWater) {
                const dp = dIdx * 4;
                rgba[dp] = Math.round(rgba[dp] * 0.72);
                rgba[dp + 1] = Math.round(rgba[dp + 1] * 0.72);
                rgba[dp + 2] = Math.round(rgba[dp + 2] * 0.74);
              }
            }
          }
          const upLx = lx - dx;
          const upLy = ly - dz;
          if (upLx >= 0 && upLx < CHUNK_SIZE && upLy >= 0 && upLy < CHUNK_SIZE) {
            const uIdx = upLy * CHUNK_SIZE + upLx;
            if (cliffMask[uIdx] === 0 && resKind[uIdx] < 0) {
              const uMeta = k.tileMetaById[tileIds[uIdx] ?? 0] ?? FALLBACK_GRASS_META;
              if (!uMeta.isWater) {
                const up = uIdx * 4;
                rgba[up] = Math.min(255, Math.round(rgba[up] * 1.07));
                rgba[up + 1] = Math.min(255, Math.round(rgba[up + 1] * 1.07));
                rgba[up + 2] = Math.min(255, Math.round(rgba[up + 2] * 1.05));
              }
            }
          }
        } else if (treeStyle[idx] > 0 && resKind[idx] < 0) {
          const sLx = lx + 1;
          const sLy = ly + 1;
          if (sLx < CHUNK_SIZE && sLy < CHUNK_SIZE) {
            const sIdx = sLy * CHUNK_SIZE + sLx;
            if (treeStyle[sIdx] === 0 && cliffMask[sIdx] === 0 && resKind[sIdx] < 0) {
              const sMeta = k.tileMetaById[tileIds[sIdx] ?? 0] ?? FALLBACK_GRASS_META;
              if (!sMeta.isWater) {
                const sp = sIdx * 4;
                rgba[sp] = Math.round(rgba[sp] * 0.85);
                rgba[sp + 1] = Math.round(rgba[sp + 1] * 0.86);
                rgba[sp + 2] = Math.round(rgba[sp + 2] * 0.85);
              }
            }
          }
        }
      }
    }
  } else {
    let renderer = k.overviewRenderers.get(safeScale);
    if (!renderer) {
      renderer = FactorioPreview.renderer(SPACE_AGE_NOISE_DATA, toWasmNoisePlanetName(k.planetId), k.mgs, safeScale);
      k.overviewRenderers.set(safeScale, renderer);
    }
    const surf = renderer._sampleOverviewSurface!(cx, cy);
    const tileIds = surf.tiles;
    const resIdxArr = surf.resEntityIdx;
    const treeIdxArr = surf.treeEntityIdx;
    const treeProbArr = surf.treeProb;
    const entNames = surf.entityNames;

    // For Ring 1 (scale 2) & Ring 2 (scale 4), evaluate exact Factorio cliff contour crossings
    // via the compiled WASM cliff programs so directional cliff ridges stay visible seamlessly above Ring 0.
    const bakeOverviewCliffs =
      (safeScale === 2 || safeScale === 4) &&
      k.cliffElevProg !== null &&
      k.cliffinessProg !== null &&
      k.planetId !== 'penguin_world' &&
      (k.config.cliffRichness ?? 1) > 0;
    if (bakeOverviewCliffs) {
      const sanctuaryRadius =
        k.planetId === 'capys_world'
          ? CAPYTORIO_CAPYS_WORLD_CLIFF_SANCTUARY_RADIUS
          : CAPYTORIO_PLANET_CLIFF_SANCTUARY_RADIUS;
      const sanctuarySq = sanctuaryRadius * sanctuaryRadius;
      for (let gy = 0; gy < OVERVIEW_CLIFF_GRID_W; gy++) {
        const wy = baseTileZ + gy * safeScale;
        const rowOff = gy * OVERVIEW_CLIFF_GRID_W;
        for (let gx = 0; gx < OVERVIEW_CLIFF_GRID_W; gx++) {
          OVERVIEW_CLIFF_XS[rowOff + gx] = baseTileX + gx * safeScale;
          OVERVIEW_CLIFF_YS[rowOff + gx] = wy;
        }
      }
      const elevOut = k.cliffElevProg!.run(OVERVIEW_CLIFF_XS, OVERVIEW_CLIFF_YS, null)[0];
      const clOut = k.cliffinessProg!.run(OVERVIEW_CLIFF_XS, OVERVIEW_CLIFF_YS, null)[0];
      const e0 = k.cliffElev0;
      const invIv = 1 / Math.max(0.5, k.cliffElevInterval);
      for (let i = 0; i < OVERVIEW_CLIFF_GRID_TOTAL; i++) {
        const wx = OVERVIEW_CLIFF_XS[i];
        const wy = OVERVIEW_CLIFF_YS[i];
        const clVal = clOut ? clOut[i] : 0;
        OVERVIEW_CLIFF_ACTIVE[i] = clVal > 0.5 && wx * wx + wy * wy >= sanctuarySq ? 1 : 0;
        const elev = elevOut ? elevOut[i] : 0;
        OVERVIEW_CLIFF_TERRACE[i] = elev >= e0 ? Math.floor((elev - e0) * invIv) + 1 : 0;
      }
    }

    const entResIndex = new Int8Array(entNames.length).fill(-1);
    const entTreeStyle = new Uint8Array(entNames.length);
    for (let i = 0; i < entNames.length; i++) {
      const rawName = entNames[i];
      const mappedRes = SPACE_AGE_ENTITY_TO_RESOURCE[rawName];
      if (mappedRes) {
        entResIndex[i] = RESOURCE_ID_TO_INDEX[mappedRes] ?? -1;
      } else {
        const nativeName = toNativeWasmEntityName(rawName);
        if (
          nativeName.includes('tree') ||
          nativeName.includes('dry') ||
          nativeName.includes('yuzu-melon') ||
          nativeName.includes('lotus-stem') ||
          nativeName.includes('boompuff') ||
          nativeName.includes('sunnycomb')
        ) {
          entTreeStyle[i] = classifyCapytorioTreeStyle(nativeName);
        }
      }
    }

    const treeCoverageScale = k.planetId === 'capys_world' ? Math.max(0, Math.min(2, k.config.treesSize)) : 0;

    for (let ly = 0; ly < CHUNK_SIZE; ly++) {
      const gz = baseTileZ + ly * safeScale;
      const rowOff = ly * CHUNK_SIZE;
      const cRowOff = ly * OVERVIEW_CLIFF_GRID_W;
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const idx = rowOff + lx;
        const gx = baseTileX + lx * safeScale;
        const meta = k.tileMetaById[tileIds[idx] ?? 0] ?? FALLBACK_GRASS_META;

        let sr: number;
        let sg: number;
        let sb: number;

        if (meta.isWater) {
          const tileName = k.tileNames[tileIds[idx] ?? 0] ?? '';
          shadeClipmapLiquidTile(meta, tileName, _liquidRgbScratch);
          sr = _liquidRgbScratch[0];
          sg = _liquidRgbScratch[1];
          sb = _liquidRgbScratch[2];
        } else {
          const mottling =
            Math.sin(gx * 0.031 + 0.4) * Math.cos(gz * 0.029 - 0.7) * 0.5 +
            Math.sin((gx + gz) * 0.011) * 0.35;
          const mDelta = mottling * 0.020;
          sr = linearToSrgbByte(meta.r * CAPYTORIO_CLIPMAP_DECK_ALBEDO_R + mDelta);
          sg = linearToSrgbByte(meta.g * CAPYTORIO_CLIPMAP_DECK_ALBEDO_G + mDelta);
          sb = linearToSrgbByte(meta.b * CAPYTORIO_CLIPMAP_DECK_ALBEDO_B + mDelta * 0.65);

          if (bakeOverviewCliffs) {
            const cIdx = cRowOff + lx;
            if (OVERVIEW_CLIFF_ACTIVE[cIdx] === 1) {
              const tCur = OVERVIEW_CLIFF_TERRACE[cIdx];
              const tEast = OVERVIEW_CLIFF_TERRACE[cIdx + 1];
              const tSouth = OVERVIEW_CLIFF_TERRACE[cIdx + OVERVIEW_CLIFF_GRID_W];
              const dX = tCur - tEast;
              const dZ = tCur - tSouth;
              if (dX !== 0 || dZ !== 0) {
                // Outward downhill normal points from higher terrace to lower terrace
                const len = Math.hypot(dX, dZ) || 1;
                const fnx = dX / len;
                const fnz = dZ / len;
                const ndotl = fnx * SUN_NX + fnz * SUN_NZ;
                const lightFactor = ndotl >= 0 ? 0.94 + ndotl * 0.24 : 0.88 + ndotl * 0.32;
                const scaleFade = safeScale === 2 ? 1.0 : 0.68;
                const cMix = (ndotl >= 0 ? 0.58 : 0.68) * scaleFade;
                sr = Math.round(sr * (1 - cMix) + Math.min(255, cliffRockR * lightFactor) * cMix);
                sg = Math.round(sg * (1 - cMix) + Math.min(255, cliffRockG * lightFactor) * cMix);
                sb = Math.round(sb * (1 - cMix) + Math.min(255, cliffRockB * lightFactor) * cMix);
              }
            }
          }

          const reIdx = resIdxArr[idx];
          const rk = reIdx >= 0 ? entResIndex[reIdx] : -1;
          if (rk >= 0 && rk < CAPYTORIO_ORE_CLIPMAP_RGB.length) {
            const oc = CAPYTORIO_ORE_CLIPMAP_RGB[rk];
            const h = fastTileHash01(cx * CHUNK_SIZE + lx, cy * CHUNK_SIZE + ly);
            const shade = 0.88 + h * 0.22;
            sr = Math.round(sr * 0.14 + Math.min(255, oc[0] * shade) * 0.86);
            sg = Math.round(sg * 0.14 + Math.min(255, oc[1] * shade) * 0.86);
            sb = Math.round(sb * 0.14 + Math.min(255, oc[2] * shade) * 0.86);
          } else {
            const tp = treeProbArr[idx];
            if (tp > 0) {
              const teIdx = treeIdxArr[idx];
              const ts = teIdx >= 0 ? entTreeStyle[teIdx] || 1 : 1;
              const tc = CAPYTORIO_TREE_CLIPMAP_RGB[ts] ?? CAPYTORIO_TREE_CLIPMAP_RGB[1];
              const h = fastTileHash01(cx * CHUNK_SIZE + lx, cy * CHUNK_SIZE + ly);
              const density = Math.min(0.84, (tp / 255) * 0.78);
              const speckle = density * (0.74 + h * 0.52);
              const cover = speckle > 0.86 ? 0.86 : speckle;
              sr = Math.round(sr * (1 - cover) + tc[0] * cover);
              sg = Math.round(sg * (1 - cover) + tc[1] * cover);
              sb = Math.round(sb * (1 - cover) + tc[2] * cover);
            } else if (safeScale > 16 && treeCoverageScale > 0.05 && meta.moisture > 0.34) {
              const forestWave =
                0.5 +
                0.35 * Math.sin(gx * 0.0024 + gz * 0.0019) +
                0.15 * Math.cos(gx * 0.0061 - gz * 0.0053);
              const cover = Math.max(
                0,
                Math.min(0.46, (meta.moisture - 0.32) * 0.9 * forestWave * treeCoverageScale)
              );
              if (cover > 0.03) {
                const tc = meta.aux > 0.62 ? CAPYTORIO_TREE_CLIPMAP_RGB[2] : CAPYTORIO_TREE_CLIPMAP_RGB[1];
                sr = Math.round(sr * (1 - cover) + tc[0] * cover);
                sg = Math.round(sg * (1 - cover) + tc[1] * cover);
                sb = Math.round(sb * (1 - cover) + tc[2] * cover);
              }
            }
          }
        }

        const p = idx * 4;
        rgba[p] = sr;
        rgba[p + 1] = sg;
        rgba[p + 2] = sb;
        rgba[p + 3] = 255;
      }
    }
  }

  k.clipmapRgbaChunks.set(key, rgba);
  if (k.clipmapRgbaChunks.size > MAX_CACHED_CLIPMAP_CHUNKS) {
    const oldestKey = k.clipmapRgbaChunks.keys().next().value;
    if (oldestKey !== undefined) k.clipmapRgbaChunks.delete(oldestKey);
  }
  return rgba;
}

export interface CapytorioOrbitalPlanetMaps {
  readonly revision: number;
  readonly planetId: CapytorioPlanetId;
  readonly size: number;
  readonly regionalSpanMeters: number;
  readonly globalRgba: Uint8Array;
  readonly regionalRgba: Uint8Array;
}

let cachedOrbitalPlanetMaps: CapytorioOrbitalPlanetMaps | null = null;

function bakeCenteredOrbitalNauvisTexture(
  k: CompiledWorldKernel,
  scale: number,
  chunksPerAxis: number,
  centerChunkX: number = 0,
  centerChunkY: number = 0
): Uint8Array {
  const size = chunksPerAxis * CHUNK_SIZE;
  const out = new Uint8Array(size * size * 4);
  const halfChunks = chunksPerAxis >> 1;
  const originCx = Math.trunc(centerChunkX) - halfChunks;
  const originCy = Math.trunc(centerChunkY) - halfChunks;
  let renderer = k.overviewRenderers.get(scale);
  if (!renderer) {
    renderer = FactorioPreview.renderer(SPACE_AGE_NOISE_DATA, toWasmNoisePlanetName(k.planetId), k.mgs, scale);
    k.overviewRenderers.set(scale, renderer);
  }
  const treeCoverageScale = k.planetId === 'capys_world' ? Math.max(0, Math.min(2, k.config.treesSize)) : 0;

  for (let destChunkY = 0; destChunkY < chunksPerAxis; destChunkY++) {
    const cy = originCy + destChunkY;
    for (let destChunkX = 0; destChunkX < chunksPerAxis; destChunkX++) {
      const cx = originCx + destChunkX;
      const surf = renderer._sampleOverviewSurface!(cx, cy);
      const tileIds = surf.tiles;
      const resIdxArr = surf.resEntityIdx;
      const treeIdxArr = surf.treeEntityIdx;
      const treeProbArr = surf.treeProb;
      const entNames = surf.entityNames;

      const entResIndex = new Int8Array(entNames.length).fill(-1);
      const entTreeStyle = new Uint8Array(entNames.length);
      for (let i = 0; i < entNames.length; i++) {
        const rawName = entNames[i];
        const mappedRes = SPACE_AGE_ENTITY_TO_RESOURCE[rawName];
        if (mappedRes) {
          entResIndex[i] = RESOURCE_ID_TO_INDEX[mappedRes] ?? -1;
        } else {
          const nativeName = toNativeWasmEntityName(rawName);
          if (
            nativeName.includes('tree') ||
            nativeName.includes('dry') ||
            nativeName.includes('yuzu-melon') ||
            nativeName.includes('lotus-stem')
          ) {
            entTreeStyle[i] = classifyCapytorioTreeStyle(nativeName);
          }
        }
      }

      const baseTileX = cx * CHUNK_SIZE * scale;
      const baseTileZ = cy * CHUNK_SIZE * scale;

      for (let ly = 0; ly < CHUNK_SIZE; ly++) {
        const gz = baseTileZ + ly * scale;
        const rowOff = ly * CHUNK_SIZE;
        const dstY = destChunkY * CHUNK_SIZE + ly;
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          const idx = rowOff + lx;
          const gx = baseTileX + lx * scale;
          const meta = k.tileMetaById[tileIds[idx] ?? 0] ?? FALLBACK_GRASS_META;

          let sr: number;
          let sg: number;
          let sb: number;
          let sa: number;

          if (meta.isWater) {
            const tileName = k.tileNames[tileIds[idx] ?? 0] ?? '';
            shadeClipmapLiquidTile(meta, tileName, _liquidRgbScratch);
            sr = _liquidRgbScratch[0];
            sg = _liquidRgbScratch[1];
            sb = _liquidRgbScratch[2];
            sa = Math.max(0, Math.min(90, Math.round((1 - Math.min(1, meta.waterDepth)) * 88)));
          } else {
            const mottling =
              Math.sin(gx * 0.031 + 0.4) * Math.cos(gz * 0.029 - 0.7) * 0.5 +
              Math.sin((gx + gz) * 0.011) * 0.35;
            const mDelta = mottling * 0.022;
            sr = linearToSrgbByte(meta.r * 0.92 + mDelta);
            sg = linearToSrgbByte(meta.g * 0.92 + mDelta);
            sb = linearToSrgbByte(meta.b * 0.92 + mDelta * 0.65);
            sa = 255;

            const reIdx = resIdxArr[idx];
            const rk = reIdx >= 0 ? entResIndex[reIdx] : -1;
            if (rk >= 0 && rk < CAPYTORIO_ORE_CLIPMAP_RGB.length) {
              const oc = CAPYTORIO_ORE_CLIPMAP_RGB[rk];
              const h = fastTileHash01(cx * CHUNK_SIZE + lx, cy * CHUNK_SIZE + ly);
              const shade = 0.88 + h * 0.22;
              sr = Math.round(sr * 0.18 + Math.min(255, oc[0] * shade) * 0.82);
              sg = Math.round(sg * 0.18 + Math.min(255, oc[1] * shade) * 0.82);
              sb = Math.round(sb * 0.18 + Math.min(255, oc[2] * shade) * 0.82);
            } else {
              const tp = treeProbArr[idx];
              if (tp > 0) {
                const teIdx = treeIdxArr[idx];
                const ts = teIdx >= 0 ? entTreeStyle[teIdx] || 1 : 1;
                const tc = CAPYTORIO_TREE_CLIPMAP_RGB[ts] ?? CAPYTORIO_TREE_CLIPMAP_RGB[1];
                const h = fastTileHash01(cx * CHUNK_SIZE + lx, cy * CHUNK_SIZE + ly);
                const density = Math.min(0.82, (tp / 255) * 0.76);
                const speckle = density * (0.72 + h * 0.52);
                const cover = speckle > 0.84 ? 0.84 : speckle;
                sr = Math.round(sr * (1 - cover) + tc[0] * cover);
                sg = Math.round(sg * (1 - cover) + tc[1] * cover);
                sb = Math.round(sb * (1 - cover) + tc[2] * cover);
              } else if (scale > 16 && treeCoverageScale > 0.05 && meta.moisture > 0.34) {
                const forestWave =
                  0.5 +
                  0.35 * Math.sin(gx * 0.0024 + gz * 0.0019) +
                  0.15 * Math.cos(gx * 0.0061 - gz * 0.0053);
                const cover = Math.max(
                  0,
                  Math.min(0.46, (meta.moisture - 0.32) * 0.9 * forestWave * treeCoverageScale)
                );
                if (cover > 0.03) {
                  const tc =
                    meta.aux > 0.62 ? CAPYTORIO_TREE_CLIPMAP_RGB[2] : CAPYTORIO_TREE_CLIPMAP_RGB[1];
                  sr = Math.round(sr * (1 - cover) + tc[0] * cover);
                  sg = Math.round(sg * (1 - cover) + tc[1] * cover);
                  sb = Math.round(sb * (1 - cover) + tc[2] * cover);
                }
              }
            }
          }

          const dstX = destChunkX * CHUNK_SIZE + lx;
          const p = (dstY * size + dstX) * 4;
          out[p] = sr;
          out[p + 1] = sg;
          out[p + 2] = sb;
          out[p + 3] = sa;
        }
      }
    }
  }

  return out;
}

/**
 * Bakes (and caches per mapgen revision) two 256x256 RGBA textures from the active
 * Factorio planet seed & mapgen preset for planetary orbit viewing.
 */
export function bakeCapytorioOrbitalPlanetMaps(): CapytorioOrbitalPlanetMaps {
  const k = ensureActiveKernel();
  const rev = getCapytorioMapGenRevision();
  if (
    cachedOrbitalPlanetMaps &&
    cachedOrbitalPlanetMaps.revision === rev &&
    cachedOrbitalPlanetMaps.planetId === k.planetId
  ) {
    return cachedOrbitalPlanetMaps;
  }
  const chunksPerAxis = 8; // 8 * 32 = 256x256
  const globalRgba = bakeCenteredOrbitalNauvisTexture(k, 24, chunksPerAxis);
  const regionalRgba = bakeCenteredOrbitalNauvisTexture(k, 256, chunksPerAxis);
  cachedOrbitalPlanetMaps = {
    revision: rev,
    planetId: k.planetId,
    size: chunksPerAxis * CHUNK_SIZE,
    regionalSpanMeters: chunksPerAxis * CHUNK_SIZE * 256 * 2.5, // 163,840 m
    globalRgba,
    regionalRgba,
  };
  return cachedOrbitalPlanetMaps;
}

let cachedWorldGenPreviewKernel: { key: string; kernel: CompiledWorldKernel } | null = null;

/**
 * Renders a crisp 2D top-down preview map (`chunksPerAxis * 32` square) for ANY of the 5 Space Age
 * planets (`capys_world`, `lava_world`, `swamp_world`, `zappy_world`, `penguin_world`) without mutating the active world kernel.
 */
export function renderCapytorioPlanetPreviewRgba(
  planetId: CapytorioPlanetId,
  config: CapytorioMapGenConfig,
  scale: number = 4,
  chunksPerAxis: number = 6,
  centerChunkX: number = 0,
  centerChunkY: number = 0
): { size: number; rgba: Uint8Array } {
  const safePlanet: CapytorioPlanetId = isCapytorioPlanetId(planetId) ? planetId : 'capys_world';
  const sanitized = sanitizeCapytorioMapGenConfig(config);
  const safeScale = Math.max(1, Math.round(scale));
  const previewKey = `${safePlanet}:${JSON.stringify(sanitized)}`;

  let tempKernel: CompiledWorldKernel;
  if (cachedWorldGenPreviewKernel && cachedWorldGenPreviewKernel.key === previewKey) {
    tempKernel = cachedWorldGenPreviewKernel.kernel;
  } else {
    const mgs = buildFactorioMgsFromConfig(sanitized, safePlanet);
    const renderer = FactorioPreview.renderer(
      SPACE_AGE_NOISE_DATA,
      toWasmNoisePlanetName(safePlanet),
      mgs,
      safeScale
    );
    const tileNames = renderer.tileNames.map((name) => normalizeWasmTileName(name));
    const tileMetaById = tileNames.map((name, idx) =>
      buildTileMetaForFactorioTile(name, renderer.tileColors[idx])
    );
    tempKernel = {
      planetId: safePlanet,
      config: sanitized,
      mgs,
      fullRenderer: renderer,
      cliffElevProg: null,
      cliffinessProg: null,
      cliffElev0: 10,
      cliffElevInterval: 40,
      overviewRenderers: new Map([[safeScale, renderer]]),
      tileNames,
      tileMetaById,
      safeSolidTileId: Math.max(0, tileMetaById.findIndex((m) => !m.isWater)),
      fullChunks: new Map(),
      resourceChunks: new Map(),
      resourceChunkSummaries: new Map(),
      emptyResourceProbes: new Map(),
      resourceChunkScanCount: 0,
      overviewChunks: new Map(),
      clipmapRgbaChunks: new Map(),
      lastFullCx: Number.NaN,
      lastFullCy: Number.NaN,
      lastFullChunk: null,
    };
    cachedWorldGenPreviewKernel = { key: previewKey, kernel: tempKernel };
  }

  const safeChunks = Math.max(2, Math.min(12, Math.round(chunksPerAxis) & ~1));
  const safeCenterX = Number.isFinite(centerChunkX) ? Math.trunc(centerChunkX) : 0;
  const safeCenterY = Number.isFinite(centerChunkY) ? Math.trunc(centerChunkY) : 0;
  const rgba = bakeCenteredOrbitalNauvisTexture(
    tempKernel,
    safeScale,
    safeChunks,
    safeCenterX,
    safeCenterY
  );
  for (let p = 3; p < rgba.length; p += 4) rgba[p] = 255;
  return { size: safeChunks * CHUNK_SIZE, rgba };
}

export { FACTORIO_RESOURCE_IDS };
