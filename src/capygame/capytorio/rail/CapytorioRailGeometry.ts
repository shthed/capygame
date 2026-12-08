/**
 * Factorio 2.1 (FFF-377) Radius-13 Rail Geometry Kernel.
 *
 * Single source of truth for Capytorio rail coordinates, 16-direction tangents,
 * exact integer deltas for straight / diagonal / half-diagonal / curved-rail-a /
 * curved-rail-b pieces, C1-continuous Hermite curve sampling, 2D geometric
 * crossing detection, right-hand signal attachment slots, and authentic item costs.
 *
 * ZERO Three.js imports and ZERO per-frame allocations.
 */

import type { CapytorioRailSegmentKind } from './CapytorioRailContracts';

/** Serialized rail schema version for Factorio 2.1 radius-13 geometry. */
export const CAPYTORIO_RAIL_SCHEMA_VERSION = 2;

/** Factorio 2.0/2.1 canonical turning radius in grid tiles (FFF-377). */
export const CAPYTORIO_RAIL_CURVE_RADIUS_TILES = 13;

/** Exact arc length of curved-rail-a: 13 * arcsin(5/13) ≈ 5.13208 tiles. */
export const CAPYTORIO_RAIL_CURVED_A_ARC_TILES =
  CAPYTORIO_RAIL_CURVE_RADIUS_TILES * Math.asin(5 / 13);

/** Exact arc length of curved-rail-b: 13 * (pi/4 - arcsin(5/13)) ≈ 5.07810 tiles. */
export const CAPYTORIO_RAIL_CURVED_B_ARC_TILES =
  CAPYTORIO_RAIL_CURVE_RADIUS_TILES * (Math.PI / 4 - Math.asin(5 / 13));

export interface RailGridDelta {
  readonly dgx: number;
  readonly dgz: number;
}

export interface RailUnitVec {
  readonly dx: number;
  readonly dz: number;
}

export interface RailPose2D {
  lx: number;
  lz: number;
  tx: number;
  tz: number;
  yaw: number;
}

export interface RailSampleSlice {
  readonly midRx: number;
  readonly midRz: number;
  readonly yaw: number;
  readonly lenTiles: number;
}

export interface RailPieceTemplate {
  readonly dir16: number;
  readonly curveEndDir16: number | undefined;
  readonly kind: CapytorioRailSegmentKind;
  readonly dgx: number;
  readonly dgz: number;
  readonly arcLengthTiles: number;
  readonly itemCost: number;
  /** Precomputed polyline vertices (x, z) in tile-space relative to p0 (length = 2 * samplePointCount). */
  readonly polyRel: Float32Array;
  readonly samplePointCount: number;
  /** Precomputed sub-segments for smooth curved rendering (sleepers, twin steel rails, viaducts). */
  readonly slices: readonly RailSampleSlice[];
  /** Relative AABB in tile-space for O(1) crossing rejection. */
  readonly minRx: number;
  readonly maxRx: number;
  readonly minRz: number;
  readonly maxRz: number;
  /** Distinct integer grid tiles covered by this piece relative to p0. */
  readonly footprintOffsets: ReadonlyArray<RailGridDelta>;
}

export interface RailSignalSlotLocal {
  readonly relGx: number;
  readonly relGz: number;
  readonly dir16: number;
  readonly yaw: number;
  readonly travelDir: 1 | -1;
}

// ---------------------------------------------------------------------------
// 16-Direction Helpers
// ---------------------------------------------------------------------------

export function normalizeDir16(d: number): number {
  return ((Math.round(d) % 16) + 16) & 15;
}

export function oppositeDir16(d: number): number {
  return (normalizeDir16(d) + 8) & 15;
}

export function shortestDir16Diff(a: number, b: number): number {
  const diff = Math.abs(normalizeDir16(a) - normalizeDir16(b));
  return diff > 8 ? 16 - diff : diff;
}

/** Signed clockwise turn in [-7, +8] from `from` to `to` (positive = CW / right). */
export function signedDir16Turn(from: number, to: number): number {
  const d = (normalizeDir16(to) - normalizeDir16(from) + 16) & 15;
  return d > 8 ? d - 16 : d;
}

export function isCardinalDir16(d: number): boolean {
  return (normalizeDir16(d) & 3) === 0;
}

export function isDiagonalDir16(d: number): boolean {
  return (normalizeDir16(d) & 3) === 2;
}

export function isHalfDiagonalDir16(d: number): boolean {
  return (normalizeDir16(d) & 1) === 1;
}

export function isCurveRailKind(kind: CapytorioRailSegmentKind): boolean {
  return kind === 'curved_a' || kind === 'curved_b' || kind === 'curve';
}

/**
 * Factorio 2.1 authentic rail item costs per placed piece:
 * - straight / 45° diagonal: 1 rail
 * - half-diagonal: 2 rails
 * - curved-rail-a / curved-rail-b: 3 rails (12 rails per 90° turn)
 */
export function getRailPieceItemCost(kind: CapytorioRailSegmentKind): number {
  if (kind === 'curved_a' || kind === 'curved_b' || kind === 'curve') return 3;
  if (kind === 'half_diagonal') return 2;
  return 1;
}

/**
 * Exact Factorio 2.1 straight / diagonal / half-diagonal integer tile steps
 * for all 16 headings (0 = North (0,-1), 4 = East (+1,0), 8 = South, 12 = West).
 */
export const DIR16_STRAIGHT_STEPS: readonly RailGridDelta[] = Object.freeze([
  { dgx: 0, dgz: -2 },  // 0: N
  { dgx: 2, dgz: -4 },  // 1: NNE (1:2 steep half-diagonal)
  { dgx: 2, dgz: -2 },  // 2: NE  (45° diagonal)
  { dgx: 4, dgz: -2 },  // 3: ENE (2:1 shallow half-diagonal)
  { dgx: 2, dgz: 0 },   // 4: E
  { dgx: 4, dgz: 2 },   // 5: ESE
  { dgx: 2, dgz: 2 },   // 6: SE
  { dgx: 2, dgz: 4 },   // 7: SSE
  { dgx: 0, dgz: 2 },   // 8: S
  { dgx: -2, dgz: 4 },  // 9: SSW
  { dgx: -2, dgz: 2 },  // 10: SW
  { dgx: -4, dgz: 2 },  // 11: WSW
  { dgx: -2, dgz: 0 },  // 12: W
  { dgx: -4, dgz: -2 }, // 13: WNW
  { dgx: -2, dgz: -2 }, // 14: NW
  { dgx: -2, dgz: -4 }, // 15: NNW
]);

/**
 * Exact unit tangent vectors matching Factorio 2.1 straight/diagonal/half-diagonal slopes.
 * Using exact atan2(1, 2) = 26.565° tangents for half-diagonals gives exact G0 + G1
 * continuity across every straight <-> curved-a <-> half-diag <-> curved-b <-> diagonal joint.
 */
export const DIR16_UNIT_VECTORS: readonly RailUnitVec[] = Object.freeze(
  DIR16_STRAIGHT_STEPS.map((s) => {
    const len = Math.hypot(s.dgx, s.dgz);
    return Object.freeze({ dx: s.dgx / len, dz: s.dgz / len });
  })
);

/**
 * Exact Factorio 2.1 (FFF-377) Radius-13 curve vectors indexed by the lower direction `k`
 * of each adjacent pair `{ k, (k + 1) & 15 }`:
 * - Even/cardinal pairs (0<->1, 3<->4, 4<->5, 7<->8, 8<->9, 11<->12, 12<->13, 15<->0):
 *   `curved_a` spanning (±1, ±5) or (±5, ±1)  [5^2 + 12^2 = 13^2]
 * - Diagonal pairs (1<->2, 2<->3, 5<->6, 6<->7, 9<->10, 10<->11, 13<->14, 14<->15):
 *   `curved_b` spanning (±3, ±4) or (±4, ±3)  [sum of 90° turn = (1+3+4+5, 5+4+3+1) = (13, 13)]
 *
 * Both `k -> (k+1)&15` (right/CW) and `(k+1)&15 -> k` (left/CCW) traverse the exact same
 * forward vector `CURVE_PAIR_DELTAS[k]`.
 */
export const CURVE_PAIR_DELTAS: readonly RailGridDelta[] = Object.freeze([
  { dgx: 1, dgz: -5 },  // 0  <-> 1  (N   <-> NNE) curved_a
  { dgx: 3, dgz: -4 },  // 1  <-> 2  (NNE <-> NE ) curved_b
  { dgx: 4, dgz: -3 },  // 2  <-> 3  (NE  <-> ENE) curved_b
  { dgx: 5, dgz: -1 },  // 3  <-> 4  (ENE <-> E  ) curved_a
  { dgx: 5, dgz: 1 },   // 4  <-> 5  (E   <-> ESE) curved_a
  { dgx: 4, dgz: 3 },   // 5  <-> 6  (ESE <-> SE ) curved_b
  { dgx: 3, dgz: 4 },   // 6  <-> 7  (SE  <-> SSE) curved_b
  { dgx: 1, dgz: 5 },   // 7  <-> 8  (SSE <-> S  ) curved_a
  { dgx: -1, dgz: 5 },  // 8  <-> 9  (S   <-> SSW) curved_a
  { dgx: -3, dgz: 4 },  // 9  <-> 10 (SSW <-> SW ) curved_b
  { dgx: -4, dgz: 3 },  // 10 <-> 11 (SW  <-> WSW) curved_b
  { dgx: -5, dgz: 1 },  // 11 <-> 12 (WSW <-> W  ) curved_a
  { dgx: -5, dgz: -1 }, // 12 <-> 13 (W   <-> WNW) curved_a
  { dgx: -4, dgz: -3 }, // 13 <-> 14 (WNW <-> NW ) curved_b
  { dgx: -3, dgz: -4 }, // 14 <-> 15 (NW  <-> NNW) curved_b
  { dgx: -1, dgz: -5 }, // 15 <-> 0  (NNW <-> N  ) curved_a
]);

export function getDir16UnitVector(dir16: number): RailUnitVec {
  return DIR16_UNIT_VECTORS[normalizeDir16(dir16)];
}

export function dir16ToYaw(dir16: number): number {
  const u = DIR16_UNIT_VECTORS[normalizeDir16(dir16)];
  return Math.atan2(-u.dx, -u.dz);
}

export function getDir16GridStep(dir16: number): RailGridDelta {
  return DIR16_STRAIGHT_STEPS[normalizeDir16(dir16)];
}

/**
 * Classifies a piece from its start and optional end heading into canonical Factorio 2.1 kinds:
 * `'straight' | 'diagonal' | 'half_diagonal' | 'curved_a' | 'curved_b'`.
 */
export function classifyRailPieceKind(
  dir16: number,
  curveEndDir16?: number
): CapytorioRailSegmentKind {
  const d0 = normalizeDir16(dir16);
  if (curveEndDir16 !== undefined) {
    const d1 = normalizeDir16(curveEndDir16);
    if (d1 !== d0) {
      if (isCardinalDir16(d0) || isCardinalDir16(d1)) {
        return 'curved_a';
      }
      return 'curved_b';
    }
  }
  if (isCardinalDir16(d0)) return 'straight';
  if (isDiagonalDir16(d0)) return 'diagonal';
  return 'half_diagonal';
}

/**
 * Resolves the exact integer tile displacement `(dgx, dgz)` from start port to end port
 * for any Factorio 2.1 piece (straight, diagonal, half-diagonal, curved_a, curved_b).
 */
export function getRailPieceGridDelta(
  dir16: number,
  curveEndDir16?: number
): RailGridDelta {
  const d0 = normalizeDir16(dir16);
  if (curveEndDir16 !== undefined) {
    const d1 = normalizeDir16(curveEndDir16);
    const turn = signedDir16Turn(d0, d1);
    if (turn === 1) {
      return CURVE_PAIR_DELTAS[d0];
    }
    if (turn === -1) {
      return CURVE_PAIR_DELTAS[d1];
    }
  }
  return DIR16_STRAIGHT_STEPS[d0];
}

export function getRailPieceArcLengthTiles(
  dir16: number,
  curveEndDir16?: number
): number {
  const kind = classifyRailPieceKind(dir16, curveEndDir16);
  if (kind === 'curved_a') return CAPYTORIO_RAIL_CURVED_A_ARC_TILES;
  if (kind === 'curved_b') return CAPYTORIO_RAIL_CURVED_B_ARC_TILES;
  const step = DIR16_STRAIGHT_STEPS[normalizeDir16(dir16)];
  return Math.hypot(step.dgx, step.dgz);
}

/**
 * Canonical Factorio 2.1 2x2 grid port parity for standalone rail placement:
 * - Horizontal (4, 12) & steep half-diag (1, 7, 9, 15): (even, even)
 * - Vertical (0, 8) & shallow half-diag (3, 5, 11, 13): (odd, odd)
 * - 45° diagonal (2, 6, 10, 14): (odd, even)
 *
 * Every single FFF-377 piece (straight, diagonal, half-diagonal, curved-a, curved-b,
 * and 16-tile ramp) maps cleanly between these exact parities, ensuring any two
 * standalone tracks anywhere in the world can connect seamlessly via Factorio 2.1 curves.
 */
export function getFactorio21PortParity(dir16: number): { readonly px: 0 | 1; readonly pz: 0 | 1 } {
  const d = normalizeDir16(dir16);
  const mod4 = d & 3;
  if (mod4 === 2) {
    // 45° diagonals: 2, 6, 10, 14 -> (odd, even)
    return { px: 1, pz: 0 };
  }
  if (d === 0 || d === 8 || d === 3 || d === 5 || d === 11 || d === 13) {
    // Vertical cardinals & shallow half-diagonals -> (odd, odd)
    return { px: 1, pz: 1 };
  }
  // Horizontal cardinals (4, 12) & steep half-diagonals (1, 7, 9, 15) -> (even, even)
  return { px: 0, pz: 0 };
}

function snapCoordToParity(v: number, parity: 0 | 1): number {
  return Math.round((v - parity) / 2) * 2 + parity;
}

export function snapToFactorio21Parity(
  gx: number,
  gz: number,
  dir16: number
): { gx: number; gz: number } {
  const { px, pz } = getFactorio21PortParity(dir16);
  return {
    gx: snapCoordToParity(gx, px),
    gz: snapCoordToParity(gz, pz),
  };
}

/**
 * Computes a direction-independent canonical identity key for a rail segment so
 * physically identical tracks placed from opposite ends share the exact same key.
 */
export function getCanonicalRailSegmentKey(
  gx: number,
  gz: number,
  dir16: number,
  elevated: boolean,
  curveEndDir16?: number
): string {
  const p0x = Math.round(gx);
  const p0z = Math.round(gz);
  const d0 = normalizeDir16(dir16);
  const normEnd =
    curveEndDir16 !== undefined && shortestDir16Diff(d0, curveEndDir16) === 1
      ? normalizeDir16(curveEndDir16)
      : undefined;
  const delta = getRailPieceGridDelta(d0, normEnd);
  const p1x = p0x + delta.dgx;
  const p1z = p0z + delta.dgz;
  const outDir = normEnd ?? d0;
  const revInDir = oppositeDir16(outDir);
  const revEndDir = normEnd !== undefined ? oppositeDir16(d0) : undefined;
  const elevFlag = elevated ? 1 : 0;

  // Pick lexicographically smaller endpoint so A->B and B->A hash identically
  const useForward =
    p0x < p1x || (p0x === p1x && (p0z < p1z || (p0z === p1z && d0 <= revInDir)));
  if (useForward) {
    return `${p0x},${p0z},${d0},${normEnd ?? d0},${elevFlag}`;
  }
  return `${p1x},${p1z},${revInDir},${revEndDir ?? revInDir},${elevFlag}`;
}

// ---------------------------------------------------------------------------
// Precomputed Template Lookup Table (48 canonical piece shapes: 16 straight + 32 curves)
// ---------------------------------------------------------------------------

function buildTemplateKey(dir16: number, curveEndDir16?: number): number {
  const d0 = normalizeDir16(dir16);
  if (curveEndDir16 === undefined) return d0 * 3;
  const turn = signedDir16Turn(d0, curveEndDir16);
  if (turn === 1) return d0 * 3 + 1;
  if (turn === -1) return d0 * 3 + 2;
  return d0 * 3;
}

function sampleRelativeCurvePoint(
  dgx: number,
  dgz: number,
  d0: number,
  d1: number | undefined,
  arcLengthTiles: number,
  u: number
): { rx: number; rz: number; tx: number; tz: number } {
  if (d1 === undefined || d1 === d0) {
    const v = DIR16_UNIT_VECTORS[d0];
    return {
      rx: dgx * u,
      rz: dgz * u,
      tx: v.dx,
      tz: v.dz,
    };
  }
  const v0 = DIR16_UNIT_VECTORS[d0];
  const v1 = DIR16_UNIT_VECTORS[d1];
  const m0x = v0.dx * arcLengthTiles;
  const m0z = v0.dz * arcLengthTiles;
  const m1x = v1.dx * arcLengthTiles;
  const m1z = v1.dz * arcLengthTiles;

  const u2 = u * u;
  const u3 = u2 * u;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;

  const rx = h10 * m0x + h01 * dgx + h11 * m1x;
  const rz = h10 * m0z + h01 * dgz + h11 * m1z;

  const dh10 = 3 * u2 - 4 * u + 1;
  const dh01 = -6 * u2 + 6 * u;
  const dh11 = 3 * u2 - 2 * u;
  const rawTx = dh10 * m0x + dh01 * dgx + dh11 * m1x;
  const rawTz = dh10 * m0z + dh01 * dgz + dh11 * m1z;
  const tLen = Math.hypot(rawTx, rawTz) || 1;
  return {
    rx,
    rz,
    tx: rawTx / tLen,
    tz: rawTz / tLen,
  };
}

function createRailPieceTemplate(
  dir16: number,
  curveEndDir16?: number
): RailPieceTemplate {
  const d0 = normalizeDir16(dir16);
  const d1 =
    curveEndDir16 !== undefined && shortestDir16Diff(d0, curveEndDir16) === 1
      ? normalizeDir16(curveEndDir16)
      : undefined;
  const kind = classifyRailPieceKind(d0, d1);
  const delta = getRailPieceGridDelta(d0, d1);
  const arcLengthTiles = getRailPieceArcLengthTiles(d0, d1);
  const itemCost = getRailPieceItemCost(kind);

  const sliceCount = d1 !== undefined ? 5 : kind === 'half_diagonal' ? 2 : 1;
  const samplePointCount = sliceCount + 1;
  const polyRel = new Float32Array(samplePointCount * 2);
  let minRx = Infinity;
  let maxRx = -Infinity;
  let minRz = Infinity;
  let maxRz = -Infinity;

  for (let i = 0; i < samplePointCount; i++) {
    const u = i / sliceCount;
    const pt = sampleRelativeCurvePoint(delta.dgx, delta.dgz, d0, d1, arcLengthTiles, u);
    polyRel[i * 2] = pt.rx;
    polyRel[i * 2 + 1] = pt.rz;
    if (pt.rx < minRx) minRx = pt.rx;
    if (pt.rx > maxRx) maxRx = pt.rx;
    if (pt.rz < minRz) minRz = pt.rz;
    if (pt.rz > maxRz) maxRz = pt.rz;
  }

  const slices: RailSampleSlice[] = [];
  for (let i = 0; i < sliceCount; i++) {
    const x0 = polyRel[i * 2];
    const z0 = polyRel[i * 2 + 1];
    const x1 = polyRel[(i + 1) * 2];
    const z1 = polyRel[(i + 1) * 2 + 1];
    const dx = x1 - x0;
    const dz = z1 - z0;
    slices.push(
      Object.freeze({
        midRx: (x0 + x1) * 0.5,
        midRz: (z0 + z1) * 0.5,
        yaw: Math.atan2(-dx, -dz),
        lenTiles: Math.hypot(dx, dz),
      })
    );
  }

  // Distinct interior/endpoint integer grid tiles covered by this piece
  const tileSet = new Set<string>();
  const footprintOffsets: RailGridDelta[] = [];
  const sampleSteps = d1 !== undefined ? 10 : kind === 'half_diagonal' ? 6 : 4;
  for (let i = 0; i <= sampleSteps; i++) {
    const u = i / sampleSteps;
    const pt = sampleRelativeCurvePoint(delta.dgx, delta.dgz, d0, d1, arcLengthTiles, u);
    const ox = Math.round(pt.rx);
    const oz = Math.round(pt.rz);
    const k = `${ox},${oz}`;
    if (!tileSet.has(k)) {
      tileSet.add(k);
      footprintOffsets.push(Object.freeze({ dgx: ox, dgz: oz }));
    }
  }

  return Object.freeze({
    dir16: d0,
    curveEndDir16: d1,
    kind,
    dgx: delta.dgx,
    dgz: delta.dgz,
    arcLengthTiles,
    itemCost,
    polyRel,
    samplePointCount,
    slices: Object.freeze(slices),
    minRx,
    maxRx,
    minRz,
    maxRz,
    footprintOffsets: Object.freeze(footprintOffsets),
  });
}

const RAIL_TEMPLATES: RailPieceTemplate[] = new Array(48);
for (let d = 0; d < 16; d++) {
  RAIL_TEMPLATES[d * 3] = createRailPieceTemplate(d, undefined);
  RAIL_TEMPLATES[d * 3 + 1] = createRailPieceTemplate(d, (d + 1) & 15);
  RAIL_TEMPLATES[d * 3 + 2] = createRailPieceTemplate(d, (d + 15) & 15);
}

/** O(1), zero-allocation lookup for any valid Factorio 2.1 piece template. */
export function getRailPieceTemplate(
  dir16: number,
  curveEndDir16?: number
): RailPieceTemplate {
  return RAIL_TEMPLATES[buildTemplateKey(dir16, curveEndDir16)];
}

// ---------------------------------------------------------------------------
// Zero-Allocation Curve Pose Sampler
// ---------------------------------------------------------------------------

/**
 * Evaluates exact C1-continuous world-local position, unit tangent, and Three.js yaw
 * along any Factorio 2.1 piece (`straight`, `diagonal`, `half_diagonal`, `curved_a`, `curved_b`).
 */
export function evaluateRailPiecePose(
  p0Gx: number,
  p0Gz: number,
  dir16: number,
  curveEndDir16: number | undefined,
  t: number,
  travelDir: 1 | -1,
  tileSize: number,
  out: RailPose2D
): void {
  const u = t < 0 ? 0 : t > 1 ? 1 : t;
  const tpl = getRailPieceTemplate(dir16, curveEndDir16);
  const x0 = p0Gx * tileSize;
  const z0 = p0Gz * tileSize;
  const dx = tpl.dgx * tileSize;
  const dz = tpl.dgz * tileSize;

  if (tpl.curveEndDir16 === undefined) {
    out.lx = x0 + dx * u;
    out.lz = z0 + dz * u;
    const v = DIR16_UNIT_VECTORS[tpl.dir16];
    out.tx = v.dx * travelDir;
    out.tz = v.dz * travelDir;
    out.yaw = Math.atan2(-out.tx, -out.tz);
    return;
  }

  const v0 = DIR16_UNIT_VECTORS[tpl.dir16];
  const v1 = DIR16_UNIT_VECTORS[tpl.curveEndDir16];
  const tanLen = tpl.arcLengthTiles * tileSize;
  const m0x = v0.dx * tanLen;
  const m0z = v0.dz * tanLen;
  const m1x = v1.dx * tanLen;
  const m1z = v1.dz * tanLen;

  const u2 = u * u;
  const u3 = u2 * u;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;

  out.lx = x0 + h10 * m0x + h01 * dx + h11 * m1x;
  out.lz = z0 + h10 * m0z + h01 * dz + h11 * m1z;

  const dh10 = 3 * u2 - 4 * u + 1;
  const dh01 = -6 * u2 + 6 * u;
  const dh11 = 3 * u2 - 2 * u;
  const rawTx = (dh10 * m0x + dh01 * dx + dh11 * m1x) * travelDir;
  const rawTz = (dh10 * m0z + dh01 * dz + dh11 * m1z) * travelDir;
  const tLen = Math.hypot(rawTx, rawTz) || 1;
  out.tx = rawTx / tLen;
  out.tz = rawTz / tLen;
  out.yaw = Math.atan2(-out.tx, -out.tz);
}

// ---------------------------------------------------------------------------
// 2D Geometric Crossing Detection (Diamond, Diagonal & Curved Crossovers)
// ---------------------------------------------------------------------------

function segmentsProperlyIntersect2D(
  ax0: number,
  az0: number,
  ax1: number,
  az1: number,
  bx0: number,
  bz0: number,
  bx1: number,
  bz1: number
): boolean {
  const dax = ax1 - ax0;
  const daz = az1 - az0;
  const dbx = bx1 - bx0;
  const dbz = bz1 - bz0;
  const denom = dax * dbz - daz * dbx;
  const qpx = bx0 - ax0;
  const qpz = bz0 - az0;

  if (Math.abs(denom) < 1e-6) {
    // Collinear overlap check (strictly overlapping interior, ignoring shared endpoints)
    const cross = qpx * daz - qpz * dax;
    if (Math.abs(cross) > 1e-3) return false;
    const lenSq = dax * dax + daz * daz;
    if (lenSq < 1e-6) return false;
    const t0 = (qpx * dax + qpz * daz) / lenSq;
    const t1 = ((bx1 - ax0) * dax + (bz1 - az0) * daz) / lenSq;
    const lo = Math.max(0, Math.min(t0, t1));
    const hi = Math.min(1, Math.max(t0, t1));
    return hi - lo > 0.08;
  }

  const t = (qpx * dbz - qpz * dbx) / denom;
  const u = (qpx * daz - qpz * dax) / denom;
  // Require at least one segment to be intersected strictly in its interior so shared
  // junction endpoints (t in {0,1} and u in {0,1}) never false-trigger, while perpendicular
  // crossings whose joint sits on the interior of the crossed rail DO merge blocks.
  const tInterior = t > 0.04 && t < 0.96;
  const uInterior = u > 0.04 && u < 0.96;
  const tInSpan = t >= -0.01 && t <= 1.01;
  const uInSpan = u >= -0.01 && u <= 1.01;
  return (tInterior && uInSpan) || (uInterior && tInSpan);
}

/**
 * Returns true if two same-elevation rail pieces physically cross or overlap in their
 * interiors (e.g., diamond crossings, diagonal crossovers, curved switches/crossings).
 * Shared start/end ports (consecutive tracks or Y-splits) do NOT trigger a false crossing.
 */
export function doRailPiecesCross2D(
  aGx: number,
  aGz: number,
  aDir16: number,
  aCurveEndDir16: number | undefined,
  bGx: number,
  bGz: number,
  bDir16: number,
  bCurveEndDir16: number | undefined
): boolean {
  const tplA = getRailPieceTemplate(aDir16, aCurveEndDir16);
  const tplB = getRailPieceTemplate(bDir16, bCurveEndDir16);

  // Fast AABB rejection with tiny margin
  if (
    aGx + tplA.maxRx < bGx + tplB.minRx - 0.1 ||
    bGx + tplB.maxRx < aGx + tplA.minRx - 0.1 ||
    aGz + tplA.maxRz < bGz + tplB.minRz - 0.1 ||
    bGz + tplB.maxRz < aGz + tplA.minRz - 0.1
  ) {
    return false;
  }

  // Exact polyline sub-segment crossing check
  const pA = tplA.polyRel;
  const pB = tplB.polyRel;
  const segsA = tplA.samplePointCount - 1;
  const segsB = tplB.samplePointCount - 1;

  for (let i = 0; i < segsA; i++) {
    const ax0 = aGx + pA[i * 2];
    const az0 = aGz + pA[i * 2 + 1];
    const ax1 = aGx + pA[(i + 1) * 2];
    const az1 = aGz + pA[(i + 1) * 2 + 1];
    for (let j = 0; j < segsB; j++) {
      const bx0 = bGx + pB[j * 2];
      const bz0 = bGz + pB[j * 2 + 1];
      const bx1 = bGx + pB[(j + 1) * 2];
      const bz1 = bGz + pB[(j + 1) * 2 + 1];
      if (segmentsProperlyIntersect2D(ax0, az0, ax1, az1, bx0, bz0, bx1, bz1)) {
        return true;
      }
    }
  }

  // Also detect tracks sharing the exact same midpoint (e.g. orthogonal crossing on shared center)
  const aMidX = aGx + tplA.dgx * 0.5;
  const aMidZ = aGz + tplA.dgz * 0.5;
  const bMidX = bGx + tplB.dgx * 0.5;
  const bMidZ = bGz + tplB.dgz * 0.5;
  const mdx = aMidX - bMidX;
  const mdz = aMidZ - bMidZ;
  if (mdx * mdx + mdz * mdz < 0.25) {
    return true;
  }

  return false;
}

/**
 * Computes minimum squared distance in grid-tile units from point (gx, gz) to a piece polyline.
 */
export function distanceSqPointToRailPieceTiles(
  px: number,
  pz: number,
  segGx: number,
  segGz: number,
  dir16: number,
  curveEndDir16?: number
): number {
  const tpl = getRailPieceTemplate(dir16, curveEndDir16);
  const poly = tpl.polyRel;
  const segs = tpl.samplePointCount - 1;
  let bestSq = Infinity;
  for (let i = 0; i < segs; i++) {
    const ax = segGx + poly[i * 2];
    const az = segGz + poly[i * 2 + 1];
    const bx = segGx + poly[(i + 1) * 2];
    const bz = segGz + poly[(i + 1) * 2 + 1];
    const abx = bx - ax;
    const abz = bz - az;
    const abLenSq = abx * abx + abz * abz;
    let t = 0;
    if (abLenSq > 1e-6) {
      t = ((px - ax) * abx + (pz - az) * abz) / abLenSq;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
    }
    const nx = ax + abx * t;
    const nz = az + abz * t;
    const dx = px - nx;
    const dz = pz - nz;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestSq) bestSq = dSq;
  }
  return bestSq;
}

// ---------------------------------------------------------------------------
// Curve & Straight Signal Attachment Slots (Right-Hand Side of Track)
// ---------------------------------------------------------------------------

const SIGNAL_RIGHT_OFFSET_TILES = 1.15;

/**
 * Generates valid right-hand-side signal attachment points for any rail segment
 * (straight, diagonal, half-diagonal, curved_a, curved_b) on both travel directions.
 */
export function getRailPieceSignalSlots(
  segGx: number,
  segGz: number,
  dir16: number,
  curveEndDir16: number | undefined,
  out: RailSignalSlotLocal[]
): void {
  out.length = 0;
  const tpl = getRailPieceTemplate(dir16, curveEndDir16);
  const endDir = tpl.curveEndDir16 ?? tpl.dir16;

  // Port 0 entry (travelDir = +1, forward heading = tpl.dir16)
  const v0 = DIR16_UNIT_VECTORS[tpl.dir16];
  // Right-hand perpendicular in XZ (+X east, +Z south): right = (-dz, +dx)
  const r0x = -v0.dz * SIGNAL_RIGHT_OFFSET_TILES;
  const r0z = v0.dx * SIGNAL_RIGHT_OFFSET_TILES;
  out.push({
    relGx: Math.round(segGx + r0x),
    relGz: Math.round(segGz + r0z),
    dir16: tpl.dir16,
    yaw: Math.atan2(-v0.dx, -v0.dz),
    travelDir: 1,
  });

  // Port 1 entry (travelDir = -1, entry heading = oppositeDir16(endDir))
  const revDir = oppositeDir16(endDir);
  const v1 = DIR16_UNIT_VECTORS[revDir];
  const r1x = -v1.dz * SIGNAL_RIGHT_OFFSET_TILES;
  const r1z = v1.dx * SIGNAL_RIGHT_OFFSET_TILES;
  out.push({
    relGx: Math.round(segGx + tpl.dgx + r1x),
    relGz: Math.round(segGz + tpl.dgz + r1z),
    dir16: revDir,
    yaw: Math.atan2(-v1.dx, -v1.dz),
    travelDir: -1,
  });

  // Mid-curve / mid-half-diagonal right-hand signal slots (Factorio 2.0/2.1 curve signals)
  if (tpl.curveEndDir16 !== undefined || tpl.kind === 'half_diagonal') {
    const midPt = sampleRelativeCurvePoint(
      tpl.dgx,
      tpl.dgz,
      tpl.dir16,
      tpl.curveEndDir16,
      tpl.arcLengthTiles,
      0.5
    );
    const midGx = segGx + midPt.rx;
    const midGz = segGz + midPt.rz;

    // Forward mid-curve slot
    const rmFx = -midPt.tz * SIGNAL_RIGHT_OFFSET_TILES;
    const rmFz = midPt.tx * SIGNAL_RIGHT_OFFSET_TILES;
    out.push({
      relGx: Math.round(midGx + rmFx),
      relGz: Math.round(midGz + rmFz),
      dir16: tpl.dir16,
      yaw: Math.atan2(-midPt.tx, -midPt.tz),
      travelDir: 1,
    });

    // Reverse mid-curve slot
    const rTx = -midPt.tx;
    const rTz = -midPt.tz;
    const rmRx = -rTz * SIGNAL_RIGHT_OFFSET_TILES;
    const rmRz = rTx * SIGNAL_RIGHT_OFFSET_TILES;
    out.push({
      relGx: Math.round(midGx + rmRx),
      relGz: Math.round(midGz + rmRz),
      dir16: revDir,
      yaw: Math.atan2(-rTx, -rTz),
      travelDir: -1,
    });
  }
}

/**
 * Returns true when tile/point (px, pz) lies strictly on the right-hand side of a rail
 * centered at (railGx, railGz) heading along `travelDir16`.
 * In XZ (+X east, +Z south), right-hand normal is (-dz, +dx).
 */
export function isPointOnRightSideOfRail(
  railGx: number,
  railGz: number,
  travelDir16: number,
  px: number,
  pz: number,
  allowCenterline = false
): boolean {
  const v = DIR16_UNIT_VECTORS[normalizeDir16(travelDir16)];
  const rx = -v.dz;
  const rz = v.dx;
  const sideDot = (px - railGx) * rx + (pz - railGz) * rz;
  return allowCenterline ? sideDot >= -0.25 : sideDot > 0.25;
}

/**
 * Returns true if grid tile (gx, gz) falls inside the sloped 4x16 footprint of a rail ramp
 * rooted at (rampGx, rampGz) heading along cardinal `rampDir16` (ground port 0 -> elevated port 16).
 */
export function isTileInsideRampFootprint(
  rampGx: number,
  rampGz: number,
  rampDir16: number,
  gx: number,
  gz: number
): boolean {
  const v = DIR16_UNIT_VECTORS[normalizeDir16(rampDir16)];
  const dx = gx - rampGx;
  const dz = gz - rampGz;
  const along = dx * v.dx + dz * v.dz;
  const across = Math.abs(dx * -v.dz + dz * v.dx);
  return along >= -0.5 && along <= 16.5 && across <= 2.25;
}

/**
 * Returns true if a ground-layer rail segment physically crosses or overlaps the ground-level
 * lower span (steps 0..9) of a rail_ramp, without triggering false positives at the shared ground port 0.
 */
export function doRailRampAndGroundSegmentCross2D(
  rampGx: number,
  rampGz: number,
  rampDir16: number,
  segGx: number,
  segGz: number,
  segDir16: number,
  segCurveEndDir16?: number
): boolean {
  const v = DIR16_UNIT_VECTORS[normalizeDir16(rampDir16)];
  // Ground-level clearance extends along steps 0..9 of the 16-tile ramp before rail clears ground height
  const rx0 = rampGx;
  const rz0 = rampGz;
  const rx1 = rampGx + v.dx * 9;
  const rz1 = rampGz + v.dz * 9;

  const rMinX = Math.min(rx0, rx1) - 1.5;
  const rMaxX = Math.max(rx0, rx1) + 1.5;
  const rMinZ = Math.min(rz0, rz1) - 1.5;
  const rMaxZ = Math.max(rz0, rz1) + 1.5;

  const tpl = getRailPieceTemplate(segDir16, segCurveEndDir16);
  if (
    segGx + tpl.maxRx < rMinX ||
    segGx + tpl.minRx > rMaxX ||
    segGz + tpl.maxRz < rMinZ ||
    segGz + tpl.minRz > rMaxZ
  ) {
    return false;
  }

  const pB = tpl.polyRel;
  const segsB = tpl.samplePointCount - 1;
  for (let j = 0; j < segsB; j++) {
    const bx0 = segGx + pB[j * 2];
    const bz0 = segGz + pB[j * 2 + 1];
    const bx1 = segGx + pB[(j + 1) * 2];
    const bz1 = segGz + pB[(j + 1) * 2 + 1];
    if (segmentsProperlyIntersect2D(rx0, rz0, rx1, rz1, bx0, bz0, bx1, bz1)) {
      return true;
    }
  }

  // Also detect collinear overlap along the ramp's interior (exclude shared port 0)
  const midX = segGx + tpl.dgx * 0.5;
  const midZ = segGz + tpl.dgz * 0.5;
  const along = (midX - rampGx) * v.dx + (midZ - rampGz) * v.dz;
  const across = Math.abs((midX - rampGx) * -v.dz + (midZ - rampGz) * v.dx);
  return along > 0.5 && along < 9.5 && across < 1.25;
}

