import type { CapytorioPlanetSpec } from '../core/CapytorioData';
import type { CapytorioSerializedState } from './CapytorioFactoryEngine';

export type CapytorioSurfaceId =
  | 'capys_world'
  | 'lava_world'
  | 'zappy_world'
  | 'swamp_world'
  | 'penguin_world'
  | (string & {});

export interface CapytorioSurfaceProperties {
  readonly surfaceId: CapytorioSurfaceId;
  readonly name: string;
  readonly gravityMps2: number;
  readonly pressureHpa: number;
  readonly magneticFieldPct: number;
  readonly solarPowerInSpacePct: number;
  readonly solarPowerOnSurfacePct: number;
  readonly dayNightCycleSec: number;
  readonly ambientTempC: number;
  readonly enemyFaction: string | null;
}

export const DEFAULT_CAPYTORIO_SURFACE_PROPERTIES: Readonly<
  Record<string, CapytorioSurfaceProperties>
> = Object.freeze({
  capys_world: Object.freeze({
    surfaceId: 'capys_world',
    name: 'Capys World',
    gravityMps2: 10,
    pressureHpa: 1000,
    magneticFieldPct: 90,
    solarPowerInSpacePct: 300,
    solarPowerOnSurfacePct: 100,
    dayNightCycleSec: 416.67,
    ambientTempC: 15,
    enemyFaction: 'sausage_dogs',
  }),
  lava_world: Object.freeze({
    surfaceId: 'lava_world',
    name: 'Lava World',
    gravityMps2: 40,
    pressureHpa: 4000,
    magneticFieldPct: 25,
    solarPowerInSpacePct: 600,
    solarPowerOnSurfacePct: 400,
    dayNightCycleSec: 90,
    ambientTempC: 120,
    enemyFaction: 'lava_mega_sausage_dogs',
  }),
  zappy_world: Object.freeze({
    surfaceId: 'zappy_world',
    name: 'Zappy World',
    gravityMps2: 8,
    pressureHpa: 800,
    magneticFieldPct: 99,
    solarPowerInSpacePct: 120,
    solarPowerOnSurfacePct: 20,
    dayNightCycleSec: 180,
    ambientTempC: 5,
    enemyFaction: null,
  }),
  swamp_world: Object.freeze({
    surfaceId: 'swamp_world',
    name: 'Swamp World',
    gravityMps2: 20,
    pressureHpa: 2000,
    magneticFieldPct: 25,
    solarPowerInSpacePct: 200,
    solarPowerOnSurfacePct: 50,
    dayNightCycleSec: 600,
    ambientTempC: 24,
    enemyFaction: 'marsh_hounds',
  }),
  penguin_world: Object.freeze({
    surfaceId: 'penguin_world',
    name: 'Penguin World',
    gravityMps2: 15,
    pressureHpa: 300,
    magneticFieldPct: 10,
    solarPowerInSpacePct: 60,
    solarPowerOnSurfacePct: 1,
    dayNightCycleSec: 1200,
    ambientTempC: -50,
    enemyFaction: null,
  }),
  space_platform: Object.freeze({
    surfaceId: 'space_platform',
    name: 'Space Platform',
    gravityMps2: 0,
    pressureHpa: 0,
    magneticFieldPct: 0,
    solarPowerInSpacePct: 300,
    solarPowerOnSurfacePct: 300,
    dayNightCycleSec: 0,
    ambientTempC: -270,
    enemyFaction: null,
  }),
});

export function resolveCapytorioSurfaceProperties(
  surfaceId: CapytorioSurfaceId,
  planetCatalog?: ReadonlyArray<CapytorioPlanetSpec> | Readonly<Record<string, CapytorioPlanetSpec>>
): CapytorioSurfaceProperties {
  const fallback =
    DEFAULT_CAPYTORIO_SURFACE_PROPERTIES[surfaceId] ??
    (surfaceId.startsWith('space_platform')
      ? DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.space_platform
      : DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.capys_world);
  const catalogSpec = Array.isArray(planetCatalog)
    ? planetCatalog.find((p) => p.id === surfaceId)
    : (planetCatalog as Readonly<Record<string, CapytorioPlanetSpec>> | undefined)?.[surfaceId];
  if (catalogSpec) {
    return {
      surfaceId,
      name: catalogSpec.name,
      gravityMps2: catalogSpec.gravity,
      pressureHpa: catalogSpec.pressure,
      magneticFieldPct: catalogSpec.magneticField,
      solarPowerInSpacePct: fallback.solarPowerInSpacePct,
      solarPowerOnSurfacePct: catalogSpec.solarPowerPct,
      dayNightCycleSec: catalogSpec.dayNightCycleSec,
      ambientTempC: fallback.ambientTempC,
      enemyFaction: catalogSpec.enemyFactionId ?? null,
    };
  }
  return fallback;
}

export function resolveSpacePlatformOrbitSolarPct(planetId: string): number {
  if (planetId === 'solar_system_edge' || planetId === 'booped_planet') return 1;
  return DEFAULT_CAPYTORIO_SURFACE_PROPERTIES[planetId]?.solarPowerInSpacePct ?? 300;
}

export function createSpacePlatformSurfaceProperties(
  surfaceId: CapytorioSurfaceId,
  name: string,
  solarPowerPct: number
): CapytorioSurfaceProperties {
  const clampedSolar = Number.isFinite(solarPowerPct) ? Math.max(1, Math.min(1000, solarPowerPct)) : 300;
  return {
    surfaceId,
    name,
    gravityMps2: 0,
    pressureHpa: 0,
    magneticFieldPct: 0,
    solarPowerInSpacePct: clampedSolar,
    solarPowerOnSurfacePct: clampedSolar,
    dayNightCycleSec: 0,
    ambientTempC: -270,
    enemyFaction: null,
  };
}

export interface CapytorioSurfaceSummary {
  surfaceId: CapytorioSurfaceId;
  properties: CapytorioSurfaceProperties;
  machineCount: number;
  powerSupplyMw: number;
  powerDemandMw: number;
  isActive: boolean;
  lastSteppedSimSec: number;
}

/**
 * Multi-surface wrapper metadata holding a pure per-surface snapshot (`CapytorioSurfaceSnapshot`)
 * decoupled from player-global state in `CapytorioSaveEnvelope v1`.
 */
export interface CapytorioSurfaceStateRecord {
  surfaceId: CapytorioSurfaceId;
  properties: CapytorioSurfaceProperties;
  snapshot: import('../core/CapytorioSaveEnvelope').CapytorioSurfaceSnapshot | null;
  lastSteppedSimSec: number;
}
