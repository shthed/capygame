// Pure, zero-allocation Infinite Zoom scale-band visibility, crossfade, sky bracketing,
// and backdrop opacity math extracted from SeamlessUniverseSimulator.updateForLogScale().

import type { QuantumFocusMode, UniverseScaleBandId } from '../types';
import { evaluateInfiniteZoomBandAlpha } from '../engine/UniverseScaleMath';

export interface UniverseBackdropOpacities {
  starSkyAlpha: number;
  quantumFieldAlpha: number;
  backdropVisible: boolean;
}

export interface UniverseSkyBracketResult {
  mode: 'above' | 'below' | 'lerp';
  upperIdx: number;
  lowerIdx: number;
  smoothFrac: number;
}

export type UniverseLayerSuppressionReason =
  | 'none'
  | 'non_earth_moon'
  | 'woodland_suppressed'
  | 'out_of_dex_bounds'
  | 'alpha_below_threshold';

export interface UniverseLayerTransitionResult {
  deltaLog: number;
  scaledDelta: number;
  focusBoost: number;
  maxExpandDex: number;
  maxShrinkDex: number;
  alpha: number;
  visible: boolean;
  visualScale: number;
  suppressedReason: UniverseLayerSuppressionReason;
}

export function createUniverseBackdropOpacitiesScratch(): UniverseBackdropOpacities {
  return {
    starSkyAlpha: 0,
    quantumFieldAlpha: 0,
    backdropVisible: false,
  };
}

export function createUniverseSkyBracketScratch(): UniverseSkyBracketResult {
  return {
    mode: 'lerp',
    upperIdx: 0,
    lowerIdx: 0,
    smoothFrac: 0,
  };
}

export function createUniverseLayerTransitionScratch(): UniverseLayerTransitionResult {
  return {
    deltaLog: 0,
    scaledDelta: 0,
    focusBoost: 1,
    maxExpandDex: 1.65,
    maxShrinkDex: -2.45,
    alpha: 0,
    visible: false,
    visualScale: 1,
    suppressedReason: 'none',
  };
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function clampRange(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function smoothstep01(edge0: number, edge1: number, x: number): number {
  const denom = edge1 - edge0;
  if (Math.abs(denom) < 1e-9) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / denom);
  return t * t * (3 - 2 * t);
}

/**
 * Computes persistent 3D celestial PSF starfield (+3.8..+29.0) and deep quantum vacuum
 * fluctuation backdrop (-15.2..-18.2) opacities with zero allocations.
 */
export function computeUniverseBackdropOpacitiesInto(
  out: UniverseBackdropOpacities,
  logScaleMeters: number
): UniverseBackdropOpacities {
  const starSkyAlpha =
    smoothstep01(3.8, 5.8, logScaleMeters) * (1 - smoothstep01(27.2, 29.0, logScaleMeters));
  const quantumFieldAlpha = 0.46 * smoothstep01(-15.2, -18.2, logScaleMeters);
  out.starSkyAlpha = starSkyAlpha;
  out.quantumFieldAlpha = quantumFieldAlpha;
  out.backdropVisible = starSkyAlpha > 0.01 || quantumFieldAlpha > 0.01;
  return out;
}

/**
 * Resolves bracketing scale-band indices (descending logMeters order) and Hermite-smoothed
 * interpolation fraction for background sky color blending.
 */
export function computeUniverseSkyBracketInto(
  out: UniverseSkyBracketResult,
  logScaleMeters: number,
  bandLogMetersDescending: readonly number[]
): UniverseSkyBracketResult {
  const count = bandLogMetersDescending.length;
  if (count === 0) {
    out.mode = 'above';
    out.upperIdx = 0;
    out.lowerIdx = 0;
    out.smoothFrac = 0;
    return out;
  }

  const maxLog = bandLogMetersDescending[0];
  const minLog = bandLogMetersDescending[count - 1];
  if (logScaleMeters > maxLog) {
    out.mode = 'above';
    out.upperIdx = 0;
    out.lowerIdx = 0;
    out.smoothFrac = 0;
    return out;
  }
  if (logScaleMeters < minLog) {
    out.mode = 'below';
    out.upperIdx = count - 1;
    out.lowerIdx = count - 1;
    out.smoothFrac = 1;
    return out;
  }

  let upperIdx = 0;
  let lowerIdx = count - 1;
  for (let i = 0; i < count - 1; i++) {
    const hi = bandLogMetersDescending[i];
    const lo = bandLogMetersDescending[i + 1];
    if (logScaleMeters <= hi && logScaleMeters >= lo) {
      upperIdx = i;
      lowerIdx = i + 1;
      break;
    }
  }

  const hiLog = bandLogMetersDescending[upperIdx];
  const loLog = bandLogMetersDescending[lowerIdx];
  const span = Math.max(0.001, hiLog - loLog);
  const frac = clamp01((hiLog - logScaleMeters) / span);
  out.mode = 'lerp';
  out.upperIdx = upperIdx;
  out.lowerIdx = lowerIdx;
  out.smoothFrac = frac * frac * (3 - 2 * frac);
  return out;
}

/**
 * Evaluates a single scale layer's visibility bounds, radiative crossfade alpha, focus override,
 * and base-10 visual scale ratio (`10^scaledDelta`) without allocating any objects.
 */
export function evaluateUniverseLayerTransitionInto(
  out: UniverseLayerTransitionResult,
  layerId: UniverseScaleBandId,
  centerLog: number,
  logScaleMeters: number,
  gamma: number,
  quantumFocus: QuantumFocusMode,
  focusedOrbitalPlanetId: string,
  suppressWoodlandSurfaceLayers: boolean,
  suppressGladeForSurfaceLanding: boolean
): UniverseLayerTransitionResult {
  let deltaLog = centerLog - logScaleMeters;
  let focusBoost = 1.0;

  if (logScaleMeters <= -20.0 && quantumFocus !== 'auto') {
    if (quantumFocus === 'electron' && layerId === 'single_electron') {
      deltaLog = clampRange(deltaLog, -0.35, 0.35);
    } else if (quantumFocus === 'photon' && layerId === 'single_photon') {
      deltaLog = clampRange(deltaLog, -0.35, 0.35);
    } else if (
      (quantumFocus === 'electron' && layerId === 'single_photon') ||
      (quantumFocus === 'photon' && layerId === 'single_electron')
    ) {
      focusBoost = 0.14;
    }
  }

  out.deltaLog = deltaLog;
  out.focusBoost = focusBoost;

  const isMultiverse = layerId === 'multiverse';
  const isBigBang = layerId === 'big_bang';
  const isUniverse = layerId === 'universe';
  const isObservable = layerId === 'observable';
  const isGalaxy = layerId === 'galaxy';
  const isStellarSystems = layerId === 'stellar_systems';
  const isNebulas = layerId === 'nebulas';
  const isPlanetarySystem = layerId === 'planetary_system';
  const isPlanet = layerId === 'planet';
  const isAtmosphere = layerId === 'atmosphere';
  const isLandMasses = layerId === 'land_masses';
  const isEcosystems = layerId === 'ecosystems';
  const isForestGlade = layerId === 'capybara_forest';
  const isLeafGlade = layerId === 'leaf_fur_micro';
  const isBiologicalCells = layerId === 'biological_cells';
  const isDna = layerId === 'dna_molecules';
  const isAtomicOrbitals = layerId === 'atomic_orbitals';
  const isAtomicNucleus = layerId === 'atomic_nucleus';
  const isQuarksGluons = layerId === 'quarks_gluons';
  const isSingleElectron = layerId === 'single_electron';
  const isSinglePhoton = layerId === 'single_photon';
  const isPlanckFoam = layerId === 'planck_quantum_foam';

  if (isPlanetarySystem && focusedOrbitalPlanetId !== 'earth') {
    out.scaledDelta = deltaLog * gamma;
    out.maxExpandDex = 1.65;
    out.maxShrinkDex = -2.6;
    out.alpha = 0;
    out.visible = false;
    out.visualScale = 1;
    out.suppressedReason = 'non_earth_moon';
    return out;
  }

  if (
    suppressWoodlandSurfaceLayers &&
    (isAtmosphere || isLandMasses || isEcosystems || isForestGlade || isLeafGlade)
  ) {
    out.scaledDelta = deltaLog * gamma;
    out.maxExpandDex = 1.45;
    out.maxShrinkDex = -1.25;
    out.alpha = 0;
    out.visible = false;
    out.visualScale = 1;
    out.suppressedReason = 'woodland_suppressed';
    return out;
  }

  let scaledDelta = deltaLog * gamma;
  if (isLeafGlade && logScaleMeters > -2.0) {
    if (logScaleMeters <= 0.8) {
      const tGlade = (0.8 - logScaleMeters) / 2.8;
      scaledDelta = -0.18 + (0.0 - -0.18) * tGlade;
    } else {
      scaledDelta = -0.18 - (logScaleMeters - 0.8) * gamma;
    }
  }
  out.scaledDelta = scaledDelta;

  let maxExpandDex = 1.65;
  if (isMultiverse) maxExpandDex = 2.6;
  else if (isBigBang) maxExpandDex = 2.2;
  else if (isUniverse) maxExpandDex = 2.6;
  else if (isObservable) maxExpandDex = 2.8;
  else if (isGalaxy) maxExpandDex = 3.55;
  else if (isStellarSystems) maxExpandDex = 4.45;
  else if (isNebulas) maxExpandDex = 2.05;
  else if (isPlanetarySystem) maxExpandDex = 1.65;
  else if (isPlanet) maxExpandDex = suppressWoodlandSurfaceLayers ? 6.5 : 3.35;
  else if (isAtmosphere) maxExpandDex = suppressWoodlandSurfaceLayers ? 1.45 : 0.65;
  else if (isLandMasses) maxExpandDex = 1.15;
  else if (isEcosystems) maxExpandDex = 1.25;
  else if (isForestGlade) maxExpandDex = 2.0;
  else if (isLeafGlade) maxExpandDex = 2.0;
  else if (isBiologicalCells) maxExpandDex = 2.0;
  else if (isDna) maxExpandDex = 1.6;
  else if (isAtomicOrbitals) maxExpandDex = 3.8;
  else if (isAtomicNucleus) maxExpandDex = 1.65;
  else if (isQuarksGluons) maxExpandDex = 1.45;
  else if (isSingleElectron) maxExpandDex = 1.45;
  else if (isSinglePhoton) maxExpandDex = 1.25;

  let maxShrinkDex = -2.45;
  if (isBigBang) maxShrinkDex = -3.0;
  else if (isUniverse || isObservable) maxShrinkDex = -2.6;
  else if (isStellarSystems) maxShrinkDex = -4.6;
  else if (isPlanetarySystem) maxShrinkDex = -2.6;
  else if (isPlanet) maxShrinkDex = -3.45;
  else if (isAtmosphere) maxShrinkDex = suppressWoodlandSurfaceLayers ? -1.25 : -0.75;
  else if (isLandMasses) maxShrinkDex = -0.95;
  else if (isEcosystems) maxShrinkDex = -1.05;
  else if (isForestGlade) maxShrinkDex = -1.0;
  else if (isLeafGlade) maxShrinkDex = -2.85;
  else if (isBiologicalCells) maxShrinkDex = -1.65;
  else if (isDna) maxShrinkDex = -1.75;
  else if (isAtomicOrbitals) maxShrinkDex = -2.8;
  else if (isAtomicNucleus) maxShrinkDex = -4.8;
  else if (isQuarksGluons) maxShrinkDex = -4.8;
  else if (isSingleElectron) maxShrinkDex = -5.8;
  else if (isSinglePhoton) maxShrinkDex = -5.8;
  else if (isPlanckFoam) maxShrinkDex = -5.8;

  out.maxExpandDex = maxExpandDex;
  out.maxShrinkDex = maxShrinkDex;

  if (scaledDelta > maxExpandDex || scaledDelta < maxShrinkDex) {
    out.alpha = 0;
    out.visible = false;
    out.visualScale = 1;
    out.suppressedReason = 'out_of_dex_bounds';
    return out;
  }

  let alpha = 1.0;
  const polishedAlpha = evaluateInfiniteZoomBandAlpha(
    layerId,
    logScaleMeters,
    gamma,
    suppressWoodlandSurfaceLayers,
    suppressGladeForSurfaceLanding
  );
  if (polishedAlpha >= 0) {
    alpha = polishedAlpha;
  } else if (isGalaxy) {
    if (scaledDelta < 0) {
      alpha = smoothstep01(maxShrinkDex, -0.32, scaledDelta);
    } else {
      alpha = 1.0 - smoothstep01(3.15, maxExpandDex, scaledDelta);
    }
  } else if (scaledDelta < 0) {
    alpha = smoothstep01(maxShrinkDex, -0.32, scaledDelta);
  } else {
    const isQuantumFadeLayer =
      isAtomicNucleus || isQuarksGluons || isSingleElectron || isSinglePhoton;
    const expandFadeStart = isQuantumFadeLayer
      ? 0.22
      : maxExpandDex > 2.2
        ? maxExpandDex * 0.48
        : 0.35;
    alpha = 1.0 - smoothstep01(expandFadeStart, maxExpandDex, scaledDelta);
  }
  alpha *= focusBoost;

  out.alpha = alpha;
  if (alpha <= 0.008) {
    out.visible = false;
    out.visualScale = 1;
    out.suppressedReason = 'alpha_below_threshold';
    return out;
  }

  out.visible = true;
  out.visualScale = Math.pow(10, scaledDelta);
  out.suppressedReason = 'none';
  return out;
}
