/**
 * Public types-only boundary for the Infinite Zoom / Universe subsystem (`@universe/index`).
 *
 * Strictly `export type` re-exports so importing types from `@universe/index`
 * introduces ZERO runtime dependencies on Three.js or `feature-universe` during cold boot.
 */

export type {
  CosmicSimTelemetry,
  CosmicUniverseBuilder,
  StellarColorMappingMode,
} from './CosmicUniverseBuilder';
export type { ForestMicroDioramaHandle } from './ForestMicroDioramaBuilder';
export type { ForestMicroSpecimenId, ForestMicroSpecimenSpec } from './forestMicroSpecimens';
export type { SeamlessUniverseSimulator } from './SeamlessUniverseSimulator';
