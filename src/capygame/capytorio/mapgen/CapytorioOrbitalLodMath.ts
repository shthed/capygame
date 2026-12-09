/**
 * Pure, zero-allocation multi-scale LOD, nested clipmap ring, and atmospheric cloud math
 * for Capytorio's continuous zoom from ground level (10 m) through high orbit (234 km+).
 */

import type { CapytorioItemId, CapytorioMachineType } from '../core/CapytorioData';
import type { CapytorioLodSettings } from '../../types';
import {
  getCapytorioLodPresetMultipliers,
  type CapytorioAdaptiveLodState,
} from '../render/CapytorioAdaptiveLod';

export interface CapytorioClipmapRingConfig {
  readonly index: number;
  /** Factorio mapgen tile step per texel (1 = 1 tile/px, 4 = 4 tiles/px, ..., 256 = 256 tiles/px) */
  readonly scale: number;
  /** Texture width & height in texels (power-of-two for hardware mipmaps) */
  readonly texSize: number;
  /** Total world width in meters (texSize * scale * 2.5 m) */
  readonly worldSpanMeters: number;
  /** World Y offset below the deepest 3D terrain depression / quarry pit so groundDeck cleanly layers above */
  readonly yOffset: number;
  /** Render order (outermost drawn first so inner high-res rings feather seamlessly on top) */
  readonly renderOrder: number;
  /** Minimum altitudeRadius (m) where this ring is needed */
  readonly minAltitudeM: number;
  /** Maximum altitudeRadius (m) where this ring adds visible detail */
  readonly maxAltitudeM: number;
}

export const CAPYTORIO_CLIPMAP_TEX_SIZE = 256;
export const CAPYTORIO_TILE_METERS = 2.5;

export const CAPYTORIO_CLIPMAP_RINGS: readonly CapytorioClipmapRingConfig[] = [
  {
    index: 0,
    scale: 1,
    texSize: CAPYTORIO_CLIPMAP_TEX_SIZE,
    worldSpanMeters: CAPYTORIO_CLIPMAP_TEX_SIZE * 1 * CAPYTORIO_TILE_METERS, // 640 m
    yOffset: -2.45,
    renderOrder: -11,
    minAltitudeM: 0,
    maxAltitudeM: 2_800,
  },
  {
    index: 1,
    scale: 4,
    texSize: CAPYTORIO_CLIPMAP_TEX_SIZE,
    worldSpanMeters: CAPYTORIO_CLIPMAP_TEX_SIZE * 4 * CAPYTORIO_TILE_METERS, // 2.56 km
    yOffset: -2.55,
    renderOrder: -12,
    minAltitudeM: 0,
    maxAltitudeM: 12_000,
  },
  {
    index: 2,
    scale: 16,
    texSize: CAPYTORIO_CLIPMAP_TEX_SIZE,
    worldSpanMeters: CAPYTORIO_CLIPMAP_TEX_SIZE * 16 * CAPYTORIO_TILE_METERS, // 10.24 km
    yOffset: -2.68,
    renderOrder: -13,
    minAltitudeM: 260,
    maxAltitudeM: 52_000,
  },
  {
    index: 3,
    scale: 64,
    texSize: CAPYTORIO_CLIPMAP_TEX_SIZE,
    worldSpanMeters: CAPYTORIO_CLIPMAP_TEX_SIZE * 64 * CAPYTORIO_TILE_METERS, // 40.96 km
    yOffset: -2.84,
    renderOrder: -14,
    minAltitudeM: 1_100,
    maxAltitudeM: 195_000,
  },
  {
    index: 4,
    scale: 256,
    texSize: CAPYTORIO_CLIPMAP_TEX_SIZE,
    worldSpanMeters: CAPYTORIO_CLIPMAP_TEX_SIZE * 256 * CAPYTORIO_TILE_METERS, // 163.84 km
    yOffset: -3.02,
    renderOrder: -15,
    minAltitudeM: 4_200,
    maxAltitudeM: 340_000,
  },
  {
    index: 5,
    scale: 512,
    texSize: CAPYTORIO_CLIPMAP_TEX_SIZE,
    worldSpanMeters: CAPYTORIO_CLIPMAP_TEX_SIZE * 512 * CAPYTORIO_TILE_METERS, // 327.68 km
    yOffset: -3.24,
    renderOrder: -16,
    minAltitudeM: 8_000,
    maxAltitudeM: 760_000,
  },
];

/** World heights for the two counter-drifting patchy cloud strata */
export const CAPYTORIO_CLOUD_LOWER_Y = 3_200;
export const CAPYTORIO_CLOUD_UPPER_Y = 9_500;

/** Altitude radius (m) above which the orbital planetary globe activates underneath Ring 5 */
export const CAPYTORIO_PLANET_GLOBE_ACTIVATE_M = 32_000;

export interface CapytorioAltitudeLodEvalContext {
  fovDeg?: number;
  viewportHeightPx?: number;
  lodSettings?: CapytorioLodSettings;
  adaptiveLod?: CapytorioAdaptiveLodState;
}

export interface CapytorioAltitudeLodState {
  logAlt: number;
  /** 1.0 close to ground, fades cleanly to 0 onto Ring 0 clipmap */
  groundDeckAlpha: number;
  /** 1.0 close to ground, fades completely to 0 BEFORE groundDeck disables depthWrite */
  waterDeckAlpha: number;
  /** 3D groundDeck vertex step (1 = 1 tile/vertex crisp, 2 = 2 tiles/vertex wider coverage) */
  groundDeckLodStep: 1 | 2;
  /** True while full multi-part 3D machine groups should render */
  useDetailedMachines: boolean;
  /** True while single-draw-call simplified 3D machine box proxies should render */
  useProxyMachines: boolean;
  /** True while full multi-part curved/rail/animated belts should render */
  useDetailedBelts: boolean;
  /** True while single-draw-call simplified flat belt strips should render */
  useProxyBelts: boolean;
  /** True while 3D items on belts, spilled items, and carried dog items should render */
  renderBeltItems: boolean;
  /** True while floating Alt-Mode recipe/filter sprites should render */
  showAltMode: boolean;
  /** True while 3D power wires should render */
  showPowerWires: boolean;
  /** True while 3D fluid pipes should render */
  showFluidPipes: boolean;
  /** True while 3D red/green circuit wires should render */
  showCircuitWires: boolean;
  /** True while 3D sausage dogs should render */
  showSausageDogs: boolean;
  /** True while sausage dog intermediate segment paws should render */
  showDogIntermediatePaws: boolean;
  /** Horizontal cull radius (m) for sausage dogs */
  maxDogCullDistM: number;
  /** True while 3D rails, signals, trains, and vehicles should render */
  showRailsAndVehicles: boolean;
  /** True while 3D flying logistic/construction bots should render */
  showFlyingBots: boolean;
  /** True while full 3D tree trunks + canopies should render */
  showDetailedTrees: boolean;
  /** True while canopy-only lightweight 3D trees should render */
  showCanopyOnlyTrees: boolean;
  /** True while 3D ore crystal shards should render (plates remain visible longer) */
  showOreCrystals: boolean;
  /** True while 3D tree shadows should be cast */
  showTreeShadows: boolean;
  /** True while 3D tree citrus fruits should render */
  showTreeFruits: boolean;
  /** Effective upper altitude (m) where 3D terrain props (trees/ores) remain active */
  maxTerrainPropAltitudeM: number;
  /** Master clipmap opacity (1.0 from ground to ~60 km, then smoothly dissolves into orbital globe by ~290 km) */
  clipmapOpacity: number;
  /** Soft Rayleigh daylight aerial perspective haze (0 near ground -> peaks ~0.34 at 18-35 km -> yields to space) */
  hazeStrength: number;
  /** Lower patchy cumulus stratum opacity (includes smooth lens-proximity fade when ascending through it) */
  cloudLayer1Opacity: number;
  /** Upper wispy stratocumulus stratum opacity (includes smooth lens-proximity fade) */
  cloudLayer2Opacity: number;
  /** Daylight sky dome alpha (1.0 through troposphere, deepens smoothly to orbital space 7 km..115 km) */
  skyDomeAlpha: number;
  /** True when Capytorio orbital globe handoff should activate in PlayStyleManager */
  planetGlobeActive: boolean;
  /** Gentle scale factor near upper handoff so residual 3D proxies never pop */
  proxyScale: number;
}

export function createCapytorioAltitudeLodState(): CapytorioAltitudeLodState {
  return {
    logAlt: 1.41,
    groundDeckAlpha: 1,
    waterDeckAlpha: 1,
    groundDeckLodStep: 1,
    useDetailedMachines: true,
    useProxyMachines: false,
    useDetailedBelts: true,
    useProxyBelts: false,
    renderBeltItems: true,
    showAltMode: true,
    showPowerWires: true,
    showFluidPipes: true,
    showCircuitWires: true,
    showSausageDogs: true,
    showDogIntermediatePaws: true,
    maxDogCullDistM: 340,
    showRailsAndVehicles: true,
    showFlyingBots: true,
    showDetailedTrees: true,
    showCanopyOnlyTrees: false,
    showOreCrystals: true,
    showTreeShadows: true,
    showTreeFruits: true,
    maxTerrainPropAltitudeM: 2400,
    clipmapOpacity: 1,
    hazeStrength: 0,
    cloudLayer1Opacity: 0,
    cloudLayer2Opacity: 0,
    skyDomeAlpha: 1,
    planetGlobeActive: false,
    proxyScale: 1,
  };
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function clampRange(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Computes perspective projection factor (screen pixels per 1 world meter at 1 m distance).
 * Used to keep full 3D detail visible until models become sub-pixel / visually indistinguishable.
 */
export function computeProjectionPixelsPerMeterAt1m(
  fovDeg: number = 58,
  viewportHeightPx: number = 1080
): number {
  const safeFov = Number.isFinite(fovDeg) ? clampRange(fovDeg, 25, 110) : 58;
  const safeHeight = Number.isFinite(viewportHeightPx)
    ? clampRange(viewportHeightPx, 360, 4320)
    : 1080;
  const halfFovRad = (safeFov * Math.PI) / 360;
  return safeHeight / (2 * Math.tan(halfFovRad));
}

/**
 * Evaluates all Capytorio continuous altitude tiers, screen-pixel detail ceilings, clipmap opacity,
 * and Rayleigh aerial haze in-place with zero heap allocations.
 */
export function evaluateCapytorioAltitudeLod(
  altitudeRadius: number,
  out: CapytorioAltitudeLodState,
  ctx?: CapytorioAltitudeLodEvalContext
): CapytorioAltitudeLodState {
  const alt = Number.isFinite(altitudeRadius) ? Math.max(8, altitudeRadius) : 26;
  const logAlt = Math.log10(alt);
  out.logAlt = logAlt;

  const projK = computeProjectionPixelsPerMeterAt1m(ctx?.fovDeg, ctx?.viewportHeightPx);
  const lodSettings = ctx?.lodSettings;
  const adaptive = ctx?.adaptiveLod;
  const presetMult = getCapytorioLodPresetMultipliers(lodSettings?.preset);

  const terrainGovScale = adaptive ? adaptive.terrainDetailScale : 1.0;
  const wiresGovScale = adaptive ? adaptive.wiresPipesScale : 1.0;
  const beltsItemsGovScale = adaptive ? adaptive.beltsItemsScale : 1.0;
  const machinesGovScale = adaptive ? adaptive.machinesScale : 1.0;
  const dogsRailsGovScale = adaptive ? adaptive.dogsRailsScale : 1.0;

  // Screen-pixel-size ceilings (feature size S / min noticeable pixel size pMin * projK)
  const autoFactoryCeil = clampRange((5.5 / 2.2) * projK * presetMult.factory, 280, 4_000);
  const autoBeltCeil = clampRange((2.5 / 1.45) * projK * presetMult.beltsItems, 320, 3_200);
  const autoItemCeil = clampRange((0.72 / 0.72) * projK * presetMult.beltsItems, 260, 3_000);
  const autoDogCeil = clampRange((3.5 / 1.35) * projK * presetMult.dogsRails, 420, 4_000);
  const autoTerrainCeil = clampRange((3.2 / 2.95) * projK * presetMult.terrain, 290, 2_500);

  // Respect explicit Advanced per-category sliders when set, then apply FPS governor tier scale
  const baseFactoryCeil =
    lodSettings?.maxFactoryAltitudeM != null ? lodSettings.maxFactoryAltitudeM : autoFactoryCeil;
  const baseItemCeil =
    lodSettings?.maxBeltsItemsAltitudeM != null
      ? lodSettings.maxBeltsItemsAltitudeM
      : autoItemCeil;
  const baseBeltCeil =
    lodSettings?.maxBeltsItemsAltitudeM != null
      ? Math.max(320, Math.round(lodSettings.maxBeltsItemsAltitudeM * 1.25))
      : autoBeltCeil;
  const baseDogCeil =
    lodSettings?.maxSausageDogsAltitudeM != null
      ? lodSettings.maxSausageDogsAltitudeM
      : autoDogCeil;
  const baseTerrainCeil =
    lodSettings?.maxTerrainAltitudeM != null ? lodSettings.maxTerrainAltitudeM : autoTerrainCeil;

  const factoryMaxAlt = Math.max(280, baseFactoryCeil * machinesGovScale);
  const beltMaxAlt = Math.max(320, baseBeltCeil * beltsItemsGovScale);
  const itemMaxAlt = Math.max(260, baseItemCeil * beltsItemsGovScale);
  const dogMaxAlt = Math.max(420, baseDogCeil * dogsRailsGovScale);
  const terrainMaxAlt = Math.max(290, baseTerrainCeil * terrainGovScale);
  const wiresMaxAlt = Math.max(340, Math.min(2_400, terrainMaxAlt * 1.12) * wiresGovScale);
  const altModeMaxAlt = Math.max(280, Math.min(2_600, factoryMaxAlt * 0.65) * wiresGovScale);

  // 3D groundDeck & waterDeck crossfade:
  // waterDeck MUST reach alpha 0 strictly before groundDeck disables depthWrite (groundDeckAlpha < 1),
  // preventing dry-land tucked water vertices (-8 m) from ever depth-bleeding blue across continents!
  const groundFadeEnd = clampRange(terrainMaxAlt * 0.78, 340, 1_400);
  const groundFadeStart = Math.max(185, groundFadeEnd * 0.62);
  const waterFadeEnd = Math.max(175, groundFadeStart - 6);
  const waterFadeStart = Math.max(125, waterFadeEnd * 0.72);
  out.groundDeckAlpha = 1.0 - smoothstep(groundFadeStart, groundFadeEnd, alt);
  out.waterDeckAlpha = 1.0 - smoothstep(waterFadeStart, waterFadeEnd, alt);
  out.groundDeckLodStep = alt <= Math.max(115, groundFadeStart * 0.52) ? 1 : 2;

  // Full 3D machines vs single-draw-call simplified 3D proxies (both also stamped into Ring 0..4 clipmaps!)
  out.useDetailedMachines = alt <= factoryMaxAlt;
  out.useProxyMachines = alt > factoryMaxAlt && alt <= 6_500;
  out.useDetailedBelts = alt <= beltMaxAlt;
  out.useProxyBelts = alt > beltMaxAlt && alt <= 5_200;
  out.renderBeltItems = alt <= itemMaxAlt;
  out.showAltMode = alt <= altModeMaxAlt;

  // Wires, pipes, sausage dogs, rails/vehicles, and flying bots
  out.showPowerWires = alt <= wiresMaxAlt;
  out.showFluidPipes = alt <= wiresMaxAlt;
  out.showCircuitWires = alt <= wiresMaxAlt;
  out.showSausageDogs = alt <= dogMaxAlt;
  out.showDogIntermediatePaws =
    out.showSausageDogs && (adaptive ? adaptive.enableDogIntermediatePaws : true);
  out.maxDogCullDistM =
    lodSettings?.preset === 'classic'
      ? 340
      : clampRange(alt * 1.85 * dogsRailsGovScale * presetMult.dogsRails + 95, 140, 1_800);
  out.showRailsAndVehicles = alt <= dogMaxAlt;
  out.showFlyingBots = alt <= dogMaxAlt;

  // 3D foliage & ore tiers (distant forests and ore fields continue seamlessly on Ring 0..4 clipmaps!)
  const canopyMaxAlt = clampRange(terrainMaxAlt * 2.25, 1_450, 3_600);
  out.showDetailedTrees = alt <= terrainMaxAlt;
  out.showCanopyOnlyTrees = alt > terrainMaxAlt && alt <= canopyMaxAlt;
  out.showOreCrystals = alt <= Math.max(340, terrainMaxAlt * 1.05);
  out.showTreeShadows =
    (adaptive ? adaptive.enableTreeShadows : true) && alt <= Math.max(165, terrainMaxAlt * 0.4);
  out.showTreeFruits =
    (adaptive ? adaptive.enableTreeFruits : true) &&
    out.showDetailedTrees &&
    alt <= Math.max(145, terrainMaxAlt * 0.28);
  out.maxTerrainPropAltitudeM = canopyMaxAlt;

  // Nested planetary clipmap stays 100% crisp up to ~63 km (logAlt 4.80), ensuring the curved planet
  // globe underneath reaches full opacity (logAlt 4.46..4.74) before Ring 5 dissolves seamlessly into
  // the exact 1:1 aligned curved planetary pyramid through ~290 km (logAlt 5.46)
  out.clipmapOpacity = 1.0 - smoothstep(4.80, 5.46, logAlt);

  // Soft Rayleigh daylight haze: rises gently from 420 m to ~25 km, keeping high-altitude land crisp & vivid
  const hazeRise = smoothstep(2.62, 4.18, logAlt);
  const hazeSpaceFade = 1.0 - smoothstep(4.68, 5.36, logAlt);
  out.hazeStrength = hazeRise * (0.18 * hazeSpaceFade + 0.06 * (1 - hazeSpaceFade));

  // Cloud strata intentionally disabled so planetary land stays unobstructed from high altitudes
  out.cloudLayer1Opacity = 0;
  out.cloudLayer2Opacity = 0;

  // Daylight sky dome deepens smoothly from troposphere (~7 km) into high orbit (~115 km)
  out.skyDomeAlpha = 1.0 - smoothstep(3.85, 5.06, logAlt);

  // Keep seamlessUniverse orbital globe dormant until high altitude so Capys World clipmaps own 10 m..32 km
  out.planetGlobeActive = alt > CAPYTORIO_PLANET_GLOBE_ACTIVATE_M;

  // Smooth proxy scale taper before handing off solely to stamped clipmap pixels
  out.proxyScale = alt <= 3_500 ? 1.0 : 1.0 - 0.55 * smoothstep(3_500, 6_500, alt);

  return out;
}

/**
 * Computes whether a specific clipmap ring should be rendered at a given altitude, plus its opacity
 * so rings smoothly hand off without popping.
 */
export function evaluateClipmapRingAlpha(
  ring: CapytorioClipmapRingConfig,
  altitudeRadius: number,
  masterClipmapOpacity: number
): number {
  if (masterClipmapOpacity <= 0.004) return 0;
  if (altitudeRadius < ring.minAltitudeM * 0.85 || altitudeRadius > ring.maxAltitudeM * 1.15) {
    return 0;
  }
  const fadeIn =
    ring.minAltitudeM <= 0
      ? 1.0
      : smoothstep(ring.minAltitudeM * 0.85, ring.minAltitudeM * 1.35, altitudeRadius);
  const fadeOut =
    ring.index === CAPYTORIO_CLIPMAP_RINGS.length - 1
      ? 1.0
      : 1.0 - smoothstep(ring.maxAltitudeM * 0.72, ring.maxAltitudeM * 1.12, altitudeRadius);
  return masterClipmapOpacity * fadeIn * fadeOut;
}

/**
 * Daylight-calibrated roof/chassis hex color for simplified 3D proxies & live clipmap stamping.
 * Matched closely to CapytorioMeshBuilder's 3D machine PBR materials so zooming out looks identical, just smaller.
 */
export function getCapytorioMachineProxyColorHex(
  type: CapytorioMachineType,
  variantItemId?: CapytorioItemId
): number {
  if (variantItemId === 'fast_transport_belt') return 0xdc2626;
  if (variantItemId === 'express_transport_belt') return 0x0284c7;
  if (variantItemId === 'solar_panel') return 0x1d4ed8;
  if (variantItemId === 'accumulator') return 0x38bdf8;
  if (variantItemId === 'nuclear_reactor') return 0x22c55e;
  if (variantItemId === 'steam_turbine' || variantItemId === 'steam_engine') return 0x94a3b8;
  if (variantItemId === 'boiler') return 0x64748b;
  if (variantItemId === 'electric_furnace') return 0x94a3b8;
  if (variantItemId === 'steel_furnace') return 0x78716c;
  if (variantItemId === 'assembling_machine_2') return 0x2563eb;
  if (variantItemId === 'assembling_machine_3') return 0x16a34a;
  if (variantItemId === 'oil_refinery' || variantItemId === 'chemical_plant') return 0x6d28d9;
  if (variantItemId === 'pumpjack') return 0x7c3aed;
  if (variantItemId === 'beacon') return 0x0891b2;
  if (variantItemId === 'beeport') return 0x0ea5e9;
  if (variantItemId === 'radar') return 0x475569;
  if (variantItemId === 'rocket_silo') return 0xe2e8f0;
  if (variantItemId === 'stone_wall' || variantItemId === 'gate') return 0x9ca3af;
  if (
    variantItemId === 'gun_turret' ||
    variantItemId === 'laser_turret' ||
    variantItemId === 'flamethrower_turret'
  ) {
    return 0xe11d48;
  }
  if (variantItemId === 'substation' || variantItemId === 'big_electric_pole') return 0x475569;
  if (variantItemId === 'small_electric_pole' || variantItemId === 'medium_electric_pole') return 0x92400e;
  if (variantItemId === 'pipe' || variantItemId === 'pipe_to_ground') return 0x64748b;

  switch (type) {
    case 'belt':
      return 0xeab308;
    case 'drill':
      return 0xd97706;
    case 'furnace':
      return 0xb45309;
    case 'assembler':
      return 0x3b82f6;
    case 'inserter':
      return 0xf59e0b;
    case 'splitter':
      return 0xfbbf24;
    case 'tunnel':
      return 0xca8a04;
    case 'chest':
      return 0x854d0e;
    case 'boiler':
    case 'generator':
      return 0x475569;
    case 'lab':
      return 0x8b5cf6;
    default:
      return 0x94a3b8;
  }
}

/**
 * Representative 3D building height (meters) for simplified instanced machine proxies.
 */
export function getCapytorioMachineProxyHeight(
  type: CapytorioMachineType,
  variantItemId?: CapytorioItemId
): number {
  if (variantItemId === 'solar_panel') return 0.65;
  if (variantItemId === 'pipe' || variantItemId === 'pipe_to_ground') return 0.55;
  if (
    variantItemId === 'small_electric_pole' ||
    variantItemId === 'medium_electric_pole' ||
    variantItemId === 'big_electric_pole' ||
    variantItemId === 'substation'
  ) {
    return 2.6;
  }
  if (variantItemId === 'rocket_silo') return 3.6;
  if (variantItemId === 'nuclear_reactor') return 3.2;
  if (variantItemId === 'oil_refinery') return 2.9;
  if (variantItemId === 'beeport') return 2.4;
  switch (type) {
    case 'belt':
      return 0.16;
    case 'inserter':
      return 0.85;
    case 'chest':
      return 0.95;
    case 'splitter':
    case 'tunnel':
      return 0.75;
    case 'drill':
      return 1.85;
    case 'furnace':
      return 1.95;
    case 'assembler':
      return 2.05;
    case 'boiler':
      return 2.0;
    case 'generator':
      return 2.25;
    case 'lab':
      return 2.35;
    default:
      return 1.5;
  }
}

/** Shared daylight RGB palette (0..255 sRGB) for Factorio Base & Space Age resources in clipmap tiles */
export const CAPYTORIO_ORE_CLIPMAP_RGB: readonly (readonly [number, number, number])[] = [
  [104, 154, 198], // 0: iron_ore (steel-slate blue)
  [214, 114, 58],  // 1: copper_ore (warm copper orange)
  [36, 38, 42],    // 2: coal (charcoal)
  [178, 166, 134], // 3: stone (warm limestone)
  [54, 28, 72],    // 4: crude_oil (deep violet-black)
  [74, 212, 108],  // 5: uranium_ore (luminous emerald)
  [226, 224, 214], // 6: calcite (chalk-ivory volcanic mineral)
  [124, 98, 138],  // 7: tungsten_ore (dense dark violet-steel)
  [234, 206, 46],  // 8: sulfuric_acid (bright sulfur yellow geyser)
  [184, 138, 118], // 9: scrap (metallic Zappy World salvage)
  [196, 224, 240], // 10: lithium_brine (pale icy silver-blue)
  [44, 216, 156],  // 11: fluorine (vibrant emerald-teal vent)
];

/** Shared daylight RGB palette (0..255 sRGB) for the 5 Capys World tree species styles (1..5) */
export const CAPYTORIO_TREE_CLIPMAP_RGB: readonly (readonly [number, number, number])[] = [
  [38, 128, 46],   // 0: fallback green
  [38, 134, 48],   // 1: lush meadow green
  [44, 116, 52],   // 2: pine / olive
  [162, 74, 42],   // 3: red / autumn
  [132, 94, 46],   // 4: brown / savanna
  [124, 106, 78],  // 5: desert dry
];
