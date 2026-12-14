/**
 * Pure, zero-allocation multi-scale LOD, nested clipmap ring, and atmospheric cloud math
 * for Capytorio's continuous zoom from ground level (10 m) through high orbit (234 km+).
 */

import type { CapytorioItemId, CapytorioMachineType } from '../core/CapytorioData';
import type { CapytorioLodSettings, CapytorioTerrainQuality } from '../../types';
import {
  CAPYTORIO_CLIFF_MAX_ALTITUDE_M,
  getCapytorioLodPresetMultipliers,
  type CapytorioAdaptiveLodState,
} from '../render/CapytorioAdaptiveLod';

export interface CapytorioClipmapRingConfig {
  readonly index: number;
  /** Factorio mapgen tile step per texel (strict 2x dyadic ladder: 1, 2, 4, 8, 16, 32, 64, 128, 256, 512) */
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

export type ResolvedCapytorioTerrainQuality = 'standard' | 'ultra';

export interface CapytorioTerrainHardwareCaps {
  readonly isSoftwareGl?: boolean;
  readonly maxTextureSize?: number;
  readonly hardwareConcurrency?: number;
  readonly deviceMemoryGb?: number | null;
  readonly isMobileDevice?: boolean;
}

export const CAPYTORIO_CLIPMAP_TEX_SIZE = 512;
export const CAPYTORIO_CLIPMAP_ULTRA_TEX_SIZE = 1024;
export const CAPYTORIO_CLIPMAP_ORBITAL_TEX_SIZE = 256;
export const CAPYTORIO_TILE_METERS = 2.5;

/**
 * Strict 2x dyadic 10-ring planetary clipmap ladder (`standard` 512x512 inner rings).
 * Eliminates all 4x sharpness cliffs from ground level through high orbit while keeping
 * outermost Ring 9 locked to the exact 327.68 km (131,072-tile) orbital globe projection.
 */
export const CAPYTORIO_CLIPMAP_RINGS: readonly CapytorioClipmapRingConfig[] = [
  {
    index: 0,
    scale: 1,
    texSize: CAPYTORIO_CLIPMAP_TEX_SIZE,
    worldSpanMeters: CAPYTORIO_CLIPMAP_TEX_SIZE * 1 * CAPYTORIO_TILE_METERS, // 1.28 km (2.5 m/texel)
    yOffset: -2.42,
    renderOrder: -10,
    minAltitudeM: 0,
    maxAltitudeM: 1_450,
  },
  {
    index: 1,
    scale: 2,
    texSize: CAPYTORIO_CLIPMAP_TEX_SIZE,
    worldSpanMeters: CAPYTORIO_CLIPMAP_TEX_SIZE * 2 * CAPYTORIO_TILE_METERS, // 2.56 km (5.0 m/texel)
    yOffset: -2.50,
    renderOrder: -11,
    minAltitudeM: 0,
    maxAltitudeM: 2_900,
  },
  {
    index: 2,
    scale: 4,
    texSize: CAPYTORIO_CLIPMAP_TEX_SIZE,
    worldSpanMeters: CAPYTORIO_CLIPMAP_TEX_SIZE * 4 * CAPYTORIO_TILE_METERS, // 5.12 km (10.0 m/texel)
    yOffset: -2.58,
    renderOrder: -12,
    minAltitudeM: 160,
    maxAltitudeM: 5_800,
  },
  {
    index: 3,
    scale: 8,
    texSize: CAPYTORIO_CLIPMAP_TEX_SIZE,
    worldSpanMeters: CAPYTORIO_CLIPMAP_TEX_SIZE * 8 * CAPYTORIO_TILE_METERS, // 10.24 km (20.0 m/texel)
    yOffset: -2.66,
    renderOrder: -13,
    minAltitudeM: 380,
    maxAltitudeM: 11_600,
  },
  {
    index: 4,
    scale: 16,
    texSize: CAPYTORIO_CLIPMAP_TEX_SIZE,
    worldSpanMeters: CAPYTORIO_CLIPMAP_TEX_SIZE * 16 * CAPYTORIO_TILE_METERS, // 20.48 km (40.0 m/texel)
    yOffset: -2.74,
    renderOrder: -14,
    minAltitudeM: 900,
    maxAltitudeM: 24_000,
  },
  {
    index: 5,
    scale: 32,
    texSize: CAPYTORIO_CLIPMAP_TEX_SIZE,
    worldSpanMeters: CAPYTORIO_CLIPMAP_TEX_SIZE * 32 * CAPYTORIO_TILE_METERS, // 40.96 km (80.0 m/texel)
    yOffset: -2.82,
    renderOrder: -15,
    minAltitudeM: 2_200,
    maxAltitudeM: 52_000,
  },
  {
    index: 6,
    scale: 64,
    texSize: CAPYTORIO_CLIPMAP_TEX_SIZE,
    worldSpanMeters: CAPYTORIO_CLIPMAP_TEX_SIZE * 64 * CAPYTORIO_TILE_METERS, // 81.92 km
    yOffset: -2.90,
    renderOrder: -16,
    minAltitudeM: 5_000,
    maxAltitudeM: 110_000,
  },
  {
    index: 7,
    scale: 128,
    texSize: CAPYTORIO_CLIPMAP_TEX_SIZE,
    worldSpanMeters: CAPYTORIO_CLIPMAP_TEX_SIZE * 128 * CAPYTORIO_TILE_METERS, // 163.84 km
    yOffset: -2.98,
    renderOrder: -17,
    minAltitudeM: 10_000,
    maxAltitudeM: 220_000,
  },
  {
    index: 8,
    scale: 256,
    texSize: CAPYTORIO_CLIPMAP_TEX_SIZE,
    worldSpanMeters: CAPYTORIO_CLIPMAP_TEX_SIZE * 256 * CAPYTORIO_TILE_METERS, // 327.68 km
    yOffset: -3.07,
    renderOrder: -18,
    minAltitudeM: 18_000,
    maxAltitudeM: 420_000,
  },
  {
    index: 9,
    scale: 512,
    texSize: CAPYTORIO_CLIPMAP_ORBITAL_TEX_SIZE,
    worldSpanMeters: CAPYTORIO_CLIPMAP_ORBITAL_TEX_SIZE * 512 * CAPYTORIO_TILE_METERS, // 327.68 km
    yOffset: -3.18,
    renderOrder: -19,
    minAltitudeM: 24_000,
    maxAltitudeM: 760_000,
  },
];

/**
 * Hardware-accelerated `ultra` 10-ring clipmap ladder upgrading Rings 0..3 to 1024x1024 textures.
 * Ring 0 spans 2.56 km at native 1 tile/texel (2.5 m/px), keeping 1.7 km macro zoom 100% razor-sharp
 * with seamless 2x dyadic handoffs all the way to 327.68 km orbit.
 */
export const CAPYTORIO_CLIPMAP_RINGS_ULTRA: readonly CapytorioClipmapRingConfig[] = [
  {
    index: 0,
    scale: 1,
    texSize: CAPYTORIO_CLIPMAP_ULTRA_TEX_SIZE,
    worldSpanMeters: CAPYTORIO_CLIPMAP_ULTRA_TEX_SIZE * 1 * CAPYTORIO_TILE_METERS, // 2.56 km (2.5 m/texel)
    yOffset: -2.42,
    renderOrder: -10,
    minAltitudeM: 0,
    maxAltitudeM: 2_900,
  },
  {
    index: 1,
    scale: 2,
    texSize: CAPYTORIO_CLIPMAP_ULTRA_TEX_SIZE,
    worldSpanMeters: CAPYTORIO_CLIPMAP_ULTRA_TEX_SIZE * 2 * CAPYTORIO_TILE_METERS, // 5.12 km (5.0 m/texel)
    yOffset: -2.50,
    renderOrder: -11,
    minAltitudeM: 0,
    maxAltitudeM: 5_800,
  },
  {
    index: 2,
    scale: 4,
    texSize: CAPYTORIO_CLIPMAP_ULTRA_TEX_SIZE,
    worldSpanMeters: CAPYTORIO_CLIPMAP_ULTRA_TEX_SIZE * 4 * CAPYTORIO_TILE_METERS, // 10.24 km (10.0 m/texel)
    yOffset: -2.58,
    renderOrder: -12,
    minAltitudeM: 320,
    maxAltitudeM: 11_600,
  },
  {
    index: 3,
    scale: 8,
    texSize: CAPYTORIO_CLIPMAP_ULTRA_TEX_SIZE,
    worldSpanMeters: CAPYTORIO_CLIPMAP_ULTRA_TEX_SIZE * 8 * CAPYTORIO_TILE_METERS, // 20.48 km (20.0 m/texel)
    yOffset: -2.66,
    renderOrder: -13,
    minAltitudeM: 760,
    maxAltitudeM: 23_200,
  },
  {
    index: 4,
    scale: 16,
    texSize: CAPYTORIO_CLIPMAP_TEX_SIZE,
    worldSpanMeters: CAPYTORIO_CLIPMAP_TEX_SIZE * 16 * CAPYTORIO_TILE_METERS, // 20.48 km (40.0 m/texel)
    yOffset: -2.74,
    renderOrder: -14,
    minAltitudeM: 1_600,
    maxAltitudeM: 28_000,
  },
  CAPYTORIO_CLIPMAP_RINGS[5],
  CAPYTORIO_CLIPMAP_RINGS[6],
  CAPYTORIO_CLIPMAP_RINGS[7],
  CAPYTORIO_CLIPMAP_RINGS[8],
  CAPYTORIO_CLIPMAP_RINGS[9],
];

export function resolveCapytorioClipmapRings(
  mode: ResolvedCapytorioTerrainQuality
): readonly CapytorioClipmapRingConfig[] {
  return mode === 'ultra' ? CAPYTORIO_CLIPMAP_RINGS_ULTRA : CAPYTORIO_CLIPMAP_RINGS;
}

/**
 * Resolves the active terrain clipmap resolution tier (`standard` 512px vs `ultra` 1024px inner rings)
 * from the user's setting and detected hardware capabilities.
 */
export function resolveEffectiveCapytorioTerrainQuality(
  setting: CapytorioTerrainQuality | undefined,
  hw?: CapytorioTerrainHardwareCaps
): ResolvedCapytorioTerrainQuality {
  if (setting === 'ultra') return 'ultra';
  if (setting === 'standard') return 'standard';
  const isSoftware = hw?.isSoftwareGl === true;
  if (isSoftware) return 'standard';
  const maxTex = hw?.maxTextureSize ?? 4096;
  if (maxTex < 4096) return 'standard';
  const cores = hw?.hardwareConcurrency ?? 4;
  if (cores < 4) return 'standard';
  const memGb = hw?.deviceMemoryGb;
  if (typeof memGb === 'number' && Number.isFinite(memGb) && memGb < 6) {
    return 'standard';
  }
  if (hw?.isMobileDevice && (typeof memGb !== 'number' || memGb < 6)) {
    return 'standard';
  }
  return 'ultra';
}

/**
 * Computes the largest concentric UV radial distance `[0..1]` from ring center strictly contained
 * inside completely baked chunks, inset by `mipSafetyTexels` so hardware bilinear & mipmap taps
 * NEVER sample an adjacent unbaked chunk border (zero rectangular outlines or black-RGB bleed).
 * Zero heap allocations.
 */
export function computeContiguousBakedRadiusUv(
  chunkBaked: Uint8Array,
  chunksPerAxis: number,
  texSize: number,
  mipSafetyTexels: number = 4.0
): number {
  const n = chunksPerAxis | 0;
  if (n <= 0 || texSize <= 0) return 0;
  const invHalfN = 2.0 / n;
  let minUnbakedDistSq = Infinity;
  let anyUnbaked = false;

  for (let sy = 0; sy < n; sy++) {
    const y0 = sy * invHalfN - 1.0;
    const y1 = y0 + invHalfN;
    const cy = y0 > 0 ? y0 : y1 < 0 ? y1 : 0;
    const cySq = cy * cy;
    const rowOff = sy * n;
    for (let sx = 0; sx < n; sx++) {
      if (chunkBaked[rowOff + sx] === 1) continue;
      anyUnbaked = true;
      const x0 = sx * invHalfN - 1.0;
      const x1 = x0 + invHalfN;
      const cx = x0 > 0 ? x0 : x1 < 0 ? x1 : 0;
      const dSq = cx * cx + cySq;
      if (dSq < minUnbakedDistSq) {
        minUnbakedDistSq = dSq;
        if (dSq === 0) return 0;
      }
    }
  }

  if (!anyUnbaked) return 1.0;
  const safeDist = Math.sqrt(minUnbakedDistSq);
  const mipMarginUv = (Math.max(0, mipSafetyTexels) * 2.0) / Math.max(32, texSize);
  const inset = safeDist - mipMarginUv;
  return inset <= 0 ? 0 : inset >= 1 ? 1 : inset;
}

/** World heights for the two counter-drifting patchy cloud strata */
export const CAPYTORIO_CLOUD_LOWER_Y = 3_200;
export const CAPYTORIO_CLOUD_UPPER_Y = 9_500;

/** Altitude radius (m) above which the orbital planetary globe activates underneath outermost ring */
export const CAPYTORIO_PLANET_GLOBE_ACTIVATE_M = 32_000;

export interface CapytorioAltitudeLodEvalContext {
  fovDeg?: number;
  viewportHeightPx?: number;
  devicePixelRatio?: number;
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
  /** True while single-draw-call simplified 3D machine silhouettes should render */
  useProxyMachines: boolean;
  /**
   * Smooth horizontal transition radius (m) around camera focus during the detailed -> proxy blend band.
   * `Infinity` when all machines are detailed; contracts smoothly across `[0.76 * factoryMaxAlt, factoryMaxAlt]`
   * so outer machines transition quietly before center machines, eliminating harsh whole-screen pops.
   */
  detailTransitionRadiusM: number;
  /** True while full multi-part curved/rail/animated belts should render */
  useDetailedBelts: boolean;
  /** True while single-draw-call simplified flat belt strips should render */
  useProxyBelts: boolean;
  /** True while 3D items on belts, spilled items, and carried dog items should render */
  renderBeltItems: boolean;
  /** Smooth scale taper (`1.0 -> 0.55`) for belt items approaching `itemMaxAlt` so items never hard-pop */
  beltItemScale: number;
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
  /** Smooth scale taper (`1.0 -> 0.0`) for tree trunks approaching `terrainMaxAlt` */
  treeTrunkScale: number;
  /** Smooth scale taper (`1.0 -> 0.0`) for tree canopies approaching `canopyMaxAlt` */
  treeCanopyScale: number;
  /** True while 3D ore crystal shards should render */
  showOreCrystals: boolean;
  /** Smooth scale taper (`1.0 -> 0.0`) for flat 3D ore plates handing off alongside groundDeck into Ring 0 */
  orePlateScale: number;
  /** Smooth scale taper (`1.0 -> 0.0`) for 3D ore crystal height approaching cutoff */
  oreCrystalScale: number;
  /** Smooth height taper (`1.0 -> 0.0`) for 3D cliff faces sinking into directional-shaded Ring 0-2 contours */
  cliffHeightScale: number;
  /** True while 3D tree shadows should be cast */
  showTreeShadows: boolean;
  /** True while 3D tree citrus fruits should render */
  showTreeFruits: boolean;
  /** Effective upper altitude (m) where 3D terrain props (trees/ores) remain active */
  maxTerrainPropAltitudeM: number;
  /** Effective upper altitude (m) where 3D cliff wall meshes remain active before handing off to Ring 0-2 */
  maxCliffAltitudeM: number;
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
    detailTransitionRadiusM: Infinity,
    useDetailedBelts: true,
    useProxyBelts: false,
    renderBeltItems: true,
    beltItemScale: 1,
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
    treeTrunkScale: 1,
    treeCanopyScale: 1,
    showOreCrystals: true,
    orePlateScale: 1,
    oreCrystalScale: 1,
    cliffHeightScale: 1,
    showTreeShadows: true,
    showTreeFruits: true,
    maxTerrainPropAltitudeM: 660,
    maxCliffAltitudeM: 680,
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
  viewportHeightPx: number = 1080,
  devicePixelRatio: number = 1
): number {
  const safeFov = Number.isFinite(fovDeg) ? clampRange(fovDeg, 25, 110) : 58;
  const safeDpr = Number.isFinite(devicePixelRatio) ? clampRange(devicePixelRatio, 1, 2.0) : 1;
  const safeHeight = Number.isFinite(viewportHeightPx)
    ? clampRange(viewportHeightPx * safeDpr, 360, 4320)
    : 1080;
  const halfFovRad = (safeFov * Math.PI) / 360;
  return safeHeight / (2 * Math.tan(halfFovRad));
}

/**
 * Evaluates all Capytorio continuous altitude tiers, screen-pixel detail ceilings, clipmap opacity,
 * smooth 3D prop/cliff scale tapers, and Rayleigh aerial haze in-place with zero heap allocations.
 */
export function evaluateCapytorioAltitudeLod(
  altitudeRadius: number,
  out: CapytorioAltitudeLodState,
  ctx?: CapytorioAltitudeLodEvalContext
): CapytorioAltitudeLodState {
  const alt = Number.isFinite(altitudeRadius) ? Math.max(8, altitudeRadius) : 26;
  const logAlt = Math.log10(alt);
  out.logAlt = logAlt;

  const lodSettings = ctx?.lodSettings;
  const adaptive = ctx?.adaptiveLod;
  const presetMult = getCapytorioLodPresetMultipliers(lodSettings?.preset);
  const useHiDpiProj =
    lodSettings?.preset !== 'classic' && lodSettings?.preset !== 'balanced';
  const effectiveDpr = useHiDpiProj && ctx?.devicePixelRatio ? ctx.devicePixelRatio : 1;
  const projK = computeProjectionPixelsPerMeterAt1m(
    ctx?.fovDeg,
    ctx?.viewportHeightPx,
    effectiveDpr
  );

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
  // Natural 3D terrain (groundDeck, trees, ore beds/crystals, cliffs) hands off cleanly at mid-altitude
  // (~450-680 m) into the directional 3D-shaded Ring 0-2 GPU clipmap so UFO/macro flight never thrashes
  // main-thread prop/cliff chunk caches. Explicit Custom sliders still allow overriding higher.
  const hasCustomTerrainCap = lodSettings?.maxTerrainAltitudeM != null;
  const autoTerrainCeil = clampRange((3.2 / 2.95) * projK * presetMult.terrain, 290, 520);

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
    hasCustomTerrainCap ? lodSettings!.maxTerrainAltitudeM! : autoTerrainCeil;

  const factoryMaxAlt = Math.max(280, baseFactoryCeil * machinesGovScale);
  const beltMaxAlt = Math.max(320, baseBeltCeil * beltsItemsGovScale);
  const itemMaxAlt = Math.max(260, baseItemCeil * beltsItemsGovScale);
  const dogMaxAlt = Math.max(420, baseDogCeil * dogsRailsGovScale);
  const terrainMaxAlt = Math.max(290, baseTerrainCeil * terrainGovScale);
  const wiresMaxAlt = Math.max(340, Math.min(2_400, Math.max(terrainMaxAlt * 1.35, factoryMaxAlt * 0.55)) * wiresGovScale);
  const altModeMaxAlt = Math.max(280, Math.min(2_600, factoryMaxAlt * 0.65) * wiresGovScale);

  // 3D groundDeck & waterDeck crossfade:
  // waterDeck MUST reach alpha 0 strictly before groundDeck disables depthWrite (groundDeckAlpha < 1),
  // preventing dry-land tucked water vertices (-8 m) from ever depth-bleeding blue across continents!
  // Crossfade into tile-exact 2.5 m/texel Ring 0 across ~165 m..285 m while keeping groundDeck at crisp
  // lodStep=1 (2.5 m/vertex) up to 135 m so zooming out never experiences a temporary lodStep=2 blur dip.
  const groundFadeEnd = hasCustomTerrainCap
    ? clampRange(terrainMaxAlt * 0.78, 280, 1_100)
    : clampRange(terrainMaxAlt * 0.56, 250, 305);
  const groundFadeStart = Math.max(155, groundFadeEnd * 0.58);
  const waterFadeEnd = Math.max(145, groundFadeStart - 6);
  const waterFadeStart = Math.max(102, waterFadeEnd * 0.70);
  out.groundDeckAlpha = 1.0 - smoothstep(groundFadeStart, groundFadeEnd, alt);
  out.waterDeckAlpha = 1.0 - smoothstep(waterFadeStart, waterFadeEnd, alt);
  out.groundDeckLodStep = alt <= Math.max(135, groundFadeStart * 0.82) ? 1 : 2;

  // Full 3D machines vs single-draw-call stepped industrial silhouettes (with outer-to-inner blend band
  // so distant corner machines simplify before center machines — zero harsh whole-screen snap!)
  const transitionBandStart = factoryMaxAlt * 0.74;
  out.useDetailedMachines = alt <= factoryMaxAlt;
  out.useProxyMachines = alt > factoryMaxAlt && alt <= 6_500;
  if (alt <= transitionBandStart) {
    out.detailTransitionRadiusM = Infinity;
  } else if (alt <= factoryMaxAlt) {
    const t = smoothstep(transitionBandStart, factoryMaxAlt, alt);
    const maxVisSpanM = Math.max(120, alt * 1.45);
    out.detailTransitionRadiusM = maxVisSpanM * (1 - t);
  } else {
    out.detailTransitionRadiusM = 0;
  }
  out.useDetailedBelts = alt <= beltMaxAlt;
  out.useProxyBelts = alt > beltMaxAlt && alt <= 5_200;
  out.renderBeltItems = alt <= itemMaxAlt;
  out.beltItemScale =
    alt <= itemMaxAlt * 0.72
      ? 1.0
      : 1.0 - 0.45 * smoothstep(itemMaxAlt * 0.72, itemMaxAlt, alt);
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

  // Unified mid-altitude handoff for 3D foliage, ore plates/crystals & cliffs into directional Ring 0-2:
  // orePlateInstanced dissolves alongside groundDeck so flat ore discs never stamp dark squares over Ring 0.
  const canopyMaxAlt = hasCustomTerrainCap
    ? clampRange(terrainMaxAlt * 1.45, 480, 3_200)
    : clampRange(terrainMaxAlt * 1.32, 460, 660);
  const oreCrystalMaxAlt = hasCustomTerrainCap
    ? clampRange(terrainMaxAlt * 1.05, 320, 2_600)
    : clampRange(terrainMaxAlt * 0.98, 320, 520);
  const cliffMaxAlt = hasCustomTerrainCap
    ? clampRange(terrainMaxAlt * 1.5, 500, CAPYTORIO_CLIFF_MAX_ALTITUDE_M)
    : clampRange(terrainMaxAlt * 1.36, 480, 680);
  out.showDetailedTrees = alt <= terrainMaxAlt;
  out.showCanopyOnlyTrees = alt > terrainMaxAlt && alt <= canopyMaxAlt;
  out.treeTrunkScale =
    alt <= terrainMaxAlt * 0.74
      ? 1.0
      : 1.0 - smoothstep(terrainMaxAlt * 0.74, terrainMaxAlt, alt);
  out.treeCanopyScale =
    alt <= canopyMaxAlt * 0.70
      ? 1.0
      : 1.0 - smoothstep(canopyMaxAlt * 0.70, canopyMaxAlt, alt);
  out.orePlateScale = 1.0 - smoothstep(groundFadeStart * 0.85, groundFadeEnd * 0.96, alt);
  out.showOreCrystals = alt <= oreCrystalMaxAlt;
  out.oreCrystalScale =
    alt <= oreCrystalMaxAlt * 0.72
      ? 1.0
      : 1.0 - smoothstep(oreCrystalMaxAlt * 0.72, oreCrystalMaxAlt, alt);
  out.cliffHeightScale =
    alt <= cliffMaxAlt * 0.68
      ? 1.0
      : 1.0 - smoothstep(cliffMaxAlt * 0.68, cliffMaxAlt, alt);
  out.showTreeShadows =
    (adaptive ? adaptive.enableTreeShadows : true) && alt <= Math.max(165, terrainMaxAlt * 0.4);
  out.showTreeFruits =
    (adaptive ? adaptive.enableTreeFruits : true) &&
    out.showDetailedTrees &&
    alt <= Math.max(145, terrainMaxAlt * 0.28);
  out.maxTerrainPropAltitudeM = canopyMaxAlt;
  out.maxCliffAltitudeM = cliffMaxAlt;

  // Nested planetary clipmap stays 100% crisp up to ~63 km (logAlt 4.80), ensuring the curved planet
  // globe underneath reaches full opacity (logAlt 4.46..4.74) before outermost ring dissolves seamlessly
  // into the exact 1:1 aligned curved planetary pyramid through ~290 km (logAlt 5.46)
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
 * Daylight-calibrated top-down metallic roof/chassis hex color for simplified 3D industrial
 * silhouettes & live clipmap stamping. Matched to the actual top-down visual average of
 * CapytorioMeshBuilder's 3D PBR models so detailed -> proxy handoffs stay virtually invisible.
 */
export function getCapytorioMachineProxyColorHex(
  type: CapytorioMachineType,
  variantItemId?: CapytorioItemId
): number {
  if (variantItemId === 'fast_transport_belt') return 0x993d3d;
  if (variantItemId === 'express_transport_belt') return 0x3b6e8c;
  if (variantItemId === 'turbo_transport_belt') return 0x4b7d4e;
  if (variantItemId === 'solar_panel') return 0x2a456b;
  if (variantItemId === 'accumulator') return 0x4f7890;
  if (variantItemId === 'nuclear_reactor') return 0x457358;
  if (variantItemId === 'steam_turbine' || variantItemId === 'steam_engine') return 0x6f7a87;
  if (variantItemId === 'boiler') return 0x5c6570;
  if (variantItemId === 'electric_furnace') return 0x6a737f;
  if (variantItemId === 'steel_furnace') return 0x6b645e;
  if (variantItemId === 'assembling_machine_2') return 0x4e6c8e;
  if (variantItemId === 'assembling_machine_3') return 0x4d745a;
  if (variantItemId === 'oil_refinery' || variantItemId === 'chemical_plant') return 0x61507a;
  if (variantItemId === 'pumpjack') return 0x6c5985;
  if (variantItemId === 'beacon') return 0x447482;
  if (variantItemId === 'beeport') return 0x4a7896;
  if (variantItemId === 'radar') return 0x525d6b;
  if (variantItemId === 'rocket_silo') return 0x9aa4b0;
  if (variantItemId === 'stone_wall' || variantItemId === 'gate') return 0x828890;
  if (
    variantItemId === 'gun_turret' ||
    variantItemId === 'laser_turret' ||
    variantItemId === 'flamethrower_turret'
  ) {
    return 0x8f4350;
  }
  if (variantItemId === 'substation' || variantItemId === 'big_electric_pole') return 0x55606e;
  if (variantItemId === 'small_electric_pole' || variantItemId === 'medium_electric_pole') return 0x6e543a;
  if (variantItemId === 'pipe' || variantItemId === 'pipe_to_ground') return 0x616d7a;

  switch (type) {
    case 'belt':
      return 0x8a7d4c;
    case 'drill':
      return 0x7c6a54;
    case 'furnace':
      return 0x75695d;
    case 'assembler':
      return 0x5c728a;
    case 'inserter':
      return 0x8c723e;
    case 'splitter':
      return 0x8d7b46;
    case 'tunnel':
      return 0x7b6b42;
    case 'chest':
      return 0x6c5c49;
    case 'boiler':
    case 'generator':
      return 0x5b6470;
    case 'lab':
      return 0x645b7d;
    default:
      return 0x6d7682;
  }
}

/**
 * Per-archetype horizontal footprint inset multiplier for 3D proxy silhouettes so rows of
 * furnaces, drills, and assemblers keep natural visual gaps (instead of fusing into solid slabs)
 * and slender structures like poles, pipes, and inserters keep realistic proportions.
 */
export function getCapytorioMachineProxyFootprintInset(
  type: CapytorioMachineType,
  variantItemId?: CapytorioItemId
): number {
  if (
    variantItemId === 'small_electric_pole' ||
    variantItemId === 'medium_electric_pole' ||
    variantItemId === 'big_electric_pole'
  ) {
    return 0.3;
  }
  if (variantItemId === 'substation') return 0.68;
  if (variantItemId === 'pipe' || variantItemId === 'pipe_to_ground') return 0.46;
  if (variantItemId === 'stone_wall' || variantItemId === 'gate') return 0.86;
  if (variantItemId === 'solar_panel') return 0.84;
  switch (type) {
    case 'inserter':
      return 0.42;
    case 'chest':
      return 0.62;
    case 'tunnel':
      return 0.72;
    case 'splitter':
      return 0.84;
    default:
      return 0.78;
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
