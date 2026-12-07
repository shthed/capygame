/**
 * Pure type-only contracts for Factorio 2.0/2.1 Blueprint parity in Capytorio.
 *
 * INVARIANT: This module MUST contain ONLY `import type`, `export type`, and
 * `export interface` declarations so TypeScript emits ZERO runtime JavaScript
 * bytes and `feature-capytorio-blueprints`, `feature-capytorio-sim`, and
 * `feature-capytorio-hud` stay cleanly decoupled.
 */

import type { CapytorioQualityId } from '../networks/CapytorioQualitySystem';
import type { FactorioWireConnectorId } from '../networks/CapytorioCircuitNetwork';
import type { CapytorioRailSegmentKind, CapytorioTrainSchedule } from '../rail/CapytorioRailContracts';

export interface FactorioRgbaColor {
  r: number;
  g: number;
  b: number;
  a?: number;
}

export interface CapytorioBlueprintRailEntry {
  kind: 'rail' | 'rail_ramp' | 'rail_support';
  dx: number;
  dz: number;
  dir16: number;
  elevated?: boolean;
  railKind?: CapytorioRailSegmentKind;
  curveEndDir16?: number;
  /** Original Factorio 2.0 rail prototype name preserved for lossless round-trip export. */
  factorioName?: string;
  quality?: CapytorioQualityId;
}

export interface CapytorioBlueprintWireEntry {
  /** 0-based index into `blueprint.entries`. */
  fromIndex: number;
  fromConnector: FactorioWireConnectorId;
  /** 0-based index into `blueprint.entries`. */
  toIndex: number;
  toConnector: FactorioWireConnectorId;
}

export interface CapytorioBlueprintTileEntry {
  dx: number;
  dz: number;
  /** Canonical Factorio tile prototype name (e.g. `concrete`, `space-platform-foundation`, `ice-platform`). */
  name: string;
}

export interface CapytorioBlueprintScheduleEntry {
  /** 0-based indices into `blueprint.entries` pointing at locomotives sharing this schedule. */
  locomotiveIndices: number[];
  schedule: CapytorioTrainSchedule;
  groupName?: string | null;
  color?: FactorioRgbaColor;
}

export interface CapytorioBlueprintSnapToGrid {
  x: number;
  y: number;
  absolute?: boolean;
  offsetX?: number;
  offsetY?: number;
}

export interface CapytorioBlueprintParameterSpec {
  /** Parameter placeholder ID (e.g. `parameter-0`, `parameter-1`, ...). */
  id: string;
  name?: string;
  type: 'id' | 'number';
  /** Numeric/formula expression or default number when `type === 'number'`. */
  number?: string;
  /** Quality condition or recipe/item filter hint from Factorio 2.0 parameter blocks. */
  qualityCondition?: string;
  ingredientOf?: string;
  defaultValue?: string;
}

export interface CapytorioBlueprintLogisticSectionMeta {
  index: number;
  group?: string;
  active?: boolean;
}

export interface CapytorioBlueprintBookTreeNode {
  label: string;
  activeIndex?: number;
  children: Array<{
    index: number;
    /** Index into flat `blueprints[]` array when leaf is a blueprint. */
    blueprintIndex?: number;
    /** Nested sub-book when child is a `blueprint_book`. */
    book?: CapytorioBlueprintBookTreeNode;
  }>;
}
