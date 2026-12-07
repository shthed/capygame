/**
 * Public types-only boundary for the Forest Mini-Games subsystem (`@forest/index`).
 *
 * Strictly `export type` re-exports so importing types from `@forest/index`
 * introduces ZERO runtime dependencies on Three.js or lazy Forest district builders during cold boot.
 */

export type { ForestBuilderHost } from './ForestDistrictBuilders';
