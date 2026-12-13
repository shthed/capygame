/**
 * Persistent Felled Rolling Tree simulation for Capytorio.
 *
 * When a standing grove tree is chopped down (or cleared by building placement),
 * the tree object is NOT destroyed: it topples away from the chopper, hits the
 * meadow with a playful bounce, rolls across the grass, can be nudged around by
 * the Capybara hero or Sausage Dogs, and shakes loose collectible Fresh oranges
 * (`spilledItems` with `item: 'orange'`) as it falls and rolls.
 *
 * Pure zero-allocation hot-path physics (safe for Node.js `tsx --test` and browser).
 */
import { CAPYTORIO_TILE_SIZE } from '../core/CapytorioData';
import {
  createCirclePushScratch,
  rangesOverlap3D,
  resolveCircleCapsulePush,
  type CirclePushScratch,
} from '../../engine/SurfaceCollisionMath';
import type { CapytorioTreeSample } from '../mapgen/CapytorioTerrainGen';
import { SpatialHashGrid2D } from '../../engine/SpatialHashGrid2D';

export const MAX_CAPYTORIO_FALLEN_TREES = 160;
const _fallenTreeStepGrid = new SpatialHashGrid2D(6.0, 256, 256, MAX_CAPYTORIO_FALLEN_TREES);
const _fallenTreeStepQueryScratch: number[] = [];

export interface CapytorioFallenTree {
  uid: number;
  originGx: number;
  originGz: number;
  lx: number; // Local X relative to CAPYTORIO_WORLD_ORIGIN_X
  y: number; // Trunk base pivot height above meadow ground (m)
  lz: number; // Local Z relative to CAPYTORIO_WORLD_ORIGIN_Z
  vx: number; // Planar velocity X (m/s)
  vy: number; // Vertical velocity Y (m/s)
  vz: number; // Planar velocity Z (m/s)
  fallYaw: number; // Horizontal heading the fallen trunk points toward (radians)
  tipAngle: number; // 0 (upright) .. PI/2 (flat on ground)
  tipVel: number; // Angular topple speed (rad/s)
  rollAngle: number; // Cumulative roll angle around the trunk axis (radians)
  rollVel: number; // Roll angular velocity (rad/s)
  yawVel: number; // Planar spin around vertical axis when deflected (rad/s)
  style: number; // CapytorioTreeStyleCode (1..5)
  treeScale: number; // Original standing tree visual scale
  canopyHex: number; // Original canopy foliage tint hex
  isDry: boolean; // True for dry desert tree style (5)
  orangesRemaining: number; // Ripe oranges still clinging to canopy
  rollDropAccum: number; // Accumulated roll radians toward next orange drop
  hasLanded: boolean; // True after initial topple ground impact
  settled: boolean; // True when resting (wakes immediately on nudge)
  ageSec: number;
  nudgeCooldownSec: number;
  // Runtime-only settled belt-check cache (never serialized)
  _settledBeltTopoRev?: number;
  _settledLx?: number;
  _settledLz?: number;
}

export interface CapytorioFallenTreeSerialized {
  uid: number;
  originGx: number;
  originGz: number;
  lx: number;
  y: number;
  lz: number;
  vx: number;
  vy: number;
  vz: number;
  fallYaw: number;
  tipAngle: number;
  rollAngle: number;
  style: number;
  treeScale: number;
  canopyHex: number;
  isDry: boolean;
  orangesRemaining: number;
  hasLanded: boolean;
  settled: boolean;
}

export interface CapytorioFallenTreeStepCallbacks {
  isTileWater: (gx: number, gz: number) => boolean;
  isTileSolidMachine: (gx: number, gz: number) => boolean;
  resolveStandingTreePush?: (lx: number, lz: number, radius: number, out: CirclePushScratch) => boolean;
  resolveKennelPush?: (lx: number, lz: number, radius: number, out: CirclePushScratch) => boolean;
  sampleBeltPushAt?: (lx: number, lz: number, out: [number, number]) => void;
  spawnFallenOrange: (
    lx: number,
    y: number,
    lz: number,
    vx: number,
    vy: number,
    vz: number,
    pickupGraceSec?: number
  ) => void;
  onTreeGroundImpact?: (tree: CapytorioFallenTree) => void;
}

const HALF_PI = Math.PI * 0.5;
const TWO_PI = Math.PI * 2;
const ROLL_DROP_RADIANS = 0.92;
const _beltPushScratch: [number, number] = [0, 0];

/**
 * Deterministic 0..1 tile hash matching `CapytorioMeshBuilder.ts` `hashTile`.
 */
export function hashCapytorioTreeTile(gx: number, gz: number): number {
  const n = Math.sin(gx * 127.1 + gz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Deterministic visual scale matching standing trees in `CapytorioMeshBuilder.ts`.
 */
export function computeCapytorioTreeScale(style: number, tileHash: number): number {
  const isDry = style === 5;
  return isDry ? 0.68 + tileHash * 0.26 : 0.85 + tileHash * 0.32;
}

/**
 * Deterministic foliage canopy tint matching standing trees in `CapytorioMeshBuilder.ts`.
 */
export function computeCapytorioTreeCanopyHex(style: number, tileHash: number): number {
  if (style === 3) {
    return tileHash < 0.5 ? 0x9c4529 : 0xb4532a;
  }
  if (style === 4) {
    return tileHash < 0.5 ? 0x7c582b : 0x8f6734;
  }
  if (style === 5) {
    return tileHash < 0.5 ? 0x78674c : 0x8c7a5b;
  }
  if (style === 2) {
    return tileHash < 0.34 ? 0x1f6831 : tileHash < 0.68 ? 0x2b7b35 : 0x398c3a;
  }
  return tileHash < 0.34 ? 0x22792c : tileHash < 0.68 ? 0x2f8f34 : 0x3da33d;
}

/**
 * Computes the local-space position of the rolling tree's canopy center into `out`.
 */
export function computeFallenTreeCanopyCenter(
  tree: CapytorioFallenTree,
  out: { x: number; y: number; z: number }
): void {
  const canopyAlongTrunk = (tree.isDry ? 1.48 : 1.82) * tree.treeScale;
  const sinTip = Math.sin(tree.tipAngle);
  const cosTip = Math.cos(tree.tipAngle);
  out.x = tree.lx + Math.sin(tree.fallYaw) * sinTip * canopyAlongTrunk;
  out.y = tree.y + cosTip * canopyAlongTrunk;
  out.z = tree.lz + Math.cos(tree.fallYaw) * sinTip * canopyAlongTrunk;
}

/**
 * Computes the local-space midpoint along the felled trunk (between base and canopy) for collision checks.
 */
export function computeFallenTreeMidpoint(
  tree: CapytorioFallenTree,
  out: { x: number; z: number }
): void {
  const midAlongTrunk = (tree.isDry ? 0.82 : 1.05) * tree.treeScale;
  const sinTip = Math.sin(tree.tipAngle);
  out.x = tree.lx + Math.sin(tree.fallYaw) * sinTip * midAlongTrunk;
  out.z = tree.lz + Math.cos(tree.fallYaw) * sinTip * midAlongTrunk;
}

const _canopyScratch = { x: 0, y: 0, z: 0 };
const _canopyColScratch = { x: 0, y: 0, z: 0 };
const _midAScratch = { x: 0, z: 0 };
const _midBScratch = { x: 0, z: 0 };
let _pairMidXScratch = new Float64Array(MAX_CAPYTORIO_FALLEN_TREES);
let _pairMidZScratch = new Float64Array(MAX_CAPYTORIO_FALLEN_TREES);
const _treePushScratch = createCirclePushScratch();

/**
 * Resolves strict 3D tapered-capsule non-penetration between a movable body circle
 * `(cx, cz, cRadius)` spanning `[cMinY, cMaxY]` and a felled tree spanning trunk base -> canopy.
 * Zero heap allocations.
 */
export function resolveCircleAgainstFallenTree(
  cx: number,
  cz: number,
  cRadius: number,
  cMinY: number,
  cMaxY: number,
  tree: CapytorioFallenTree,
  out: CirclePushScratch
): boolean {
  if (!tree.hasLanded) {
    out.x = cx;
    out.z = cz;
    out.hit = false;
    out.nx = 0;
    out.nz = 0;
    return false;
  }
  const treeTopY = tree.y + (tree.isDry ? 0.52 : 0.78) * tree.treeScale;
  if (!rangesOverlap3D(cMinY, cMaxY, 0, treeTopY)) {
    out.x = cx;
    out.z = cz;
    out.hit = false;
    out.nx = 0;
    out.nz = 0;
    return false;
  }
  computeFallenTreeCanopyCenter(tree, _canopyColScratch);
  const radBase = 0.36 * tree.treeScale;
  const radCanopy = (tree.isDry ? 0.50 : 0.72) * tree.treeScale;
  return resolveCircleCapsulePush(
    cx,
    cz,
    cRadius,
    tree.lx,
    tree.lz,
    _canopyColScratch.x,
    _canopyColScratch.z,
    radBase,
    radCanopy,
    out
  );
}

function popOrangeFromFallenTree(
  tree: CapytorioFallenTree,
  spawnFallenOrange: CapytorioFallenTreeStepCallbacks['spawnFallenOrange'],
  extraSpeedMult: number = 1.0,
  pickupGraceSec: number = 0.78
): boolean {
  if (tree.orangesRemaining <= 0) return false;
  const dropIdx = tree.orangesRemaining;
  tree.orangesRemaining -= 1;

  computeFallenTreeCanopyCenter(tree, _canopyScratch);

  // Deterministic pseudo-random radial scatter so each dropped orange arcs visibly onto the grass
  const h1 = Math.sin(tree.uid * 31.7 + dropIdx * 97.3 + tree.rollAngle * 3.1) * 43758.5453;
  const u1 = h1 - Math.floor(h1);
  const h2 = Math.sin(tree.uid * 73.1 + dropIdx * 41.9 + tree.ageSec * 7.7) * 24634.6345;
  const u2 = h2 - Math.floor(h2);

  // Bias scatter along the fall/roll direction so oranges land clearly away from the chopper
  const spreadAngle = tree.fallYaw + (u1 - 0.5) * 2.5 + (dropIdx % 2 === 0 ? 0.45 : -0.45);
  const radialSpeed = (2.1 + u2 * 1.95) * extraSpeedMult;
  const canopyRadius = 0.52 * tree.treeScale;
  const ox = _canopyScratch.x + Math.sin(spreadAngle) * canopyRadius;
  const oy = Math.max(0.45, _canopyScratch.y + 0.15);
  const oz = _canopyScratch.z + Math.cos(spreadAngle) * canopyRadius;

  const vx = tree.vx * 0.45 + Math.sin(spreadAngle) * radialSpeed;
  const vy = (2.35 + u2 * 1.35) * extraSpeedMult;
  const vz = tree.vz * 0.45 + Math.cos(spreadAngle) * radialSpeed;

  spawnFallenOrange(ox, oy, oz, vx, vy, vz, pickupGraceSec);
  return true;
}

/**
 * Spawns a persistent rolling tree object at the exact world position of the chopped tree,
 * dropping 1 initial orange from the canopy immediately and retaining the rest to shake
 * loose upon ground impact and rolling.
 */
export function spawnFallenTreeFromHarvest(
  fallenTrees: CapytorioFallenTree[],
  uid: number,
  gx: number,
  gz: number,
  sample: CapytorioTreeSample,
  spawnFallenOrange: CapytorioFallenTreeStepCallbacks['spawnFallenOrange'],
  pushFromLocalX?: number,
  pushFromLocalZ?: number
): CapytorioFallenTree {
  const h = hashCapytorioTreeTile(gx, gz);
  const style = sample.style || 1;
  const isDry = style === 5;
  const treeScale = computeCapytorioTreeScale(style, h);
  const canopyHex = computeCapytorioTreeCanopyHex(style, h);

  const lx = gx * CAPYTORIO_TILE_SIZE + sample.offsetX * CAPYTORIO_TILE_SIZE;
  const lz = gz * CAPYTORIO_TILE_SIZE + sample.offsetZ * CAPYTORIO_TILE_SIZE;

  // Fall away from the Capybara if chopper position is known, with slight organic variance
  let fallYaw: number;
  if (
    pushFromLocalX !== undefined &&
    pushFromLocalZ !== undefined &&
    Number.isFinite(pushFromLocalX) &&
    Number.isFinite(pushFromLocalZ)
  ) {
    const dx = lx - pushFromLocalX;
    const dz = lz - pushFromLocalZ;
    if (dx * dx + dz * dz > 0.04) {
      fallYaw = Math.atan2(dx, dz) + (h - 0.5) * 0.55;
    } else {
      fallYaw = h * TWO_PI;
    }
  } else {
    fallYaw = h * TWO_PI;
  }

  // Lush citrus trees hold 3 ripe oranges (matching the 3 canopy oranges); autumn/dry trees hold 2
  const initialOranges = !isDry && style <= 2 ? 3 : 2;

  if (fallenTrees.length >= MAX_CAPYTORIO_FALLEN_TREES) {
    // Prefer evicting oldest settled tree that already dropped all its oranges
    let evictIdx = 0;
    for (let i = 0; i < fallenTrees.length; i++) {
      if (fallenTrees[i].settled && fallenTrees[i].orangesRemaining === 0) {
        evictIdx = i;
        break;
      }
    }
    fallenTrees.splice(evictIdx, 1);
  }

  // Gentle kick along the fall direction so the trunk immediately starts toppling and sliding
  const initialKick = 0.85 + h * 0.55;
  const tree: CapytorioFallenTree = {
    uid,
    originGx: gx,
    originGz: gz,
    lx,
    y: 0,
    lz,
    vx: Math.sin(fallYaw) * initialKick,
    vy: 0,
    vz: Math.cos(fallYaw) * initialKick,
    fallYaw,
    tipAngle: 0.08,
    tipVel: 1.55 + h * 0.45,
    rollAngle: 0,
    rollVel: 0,
    yawVel: (h - 0.5) * 0.45,
    style,
    treeScale,
    canopyHex,
    isDry,
    orangesRemaining: initialOranges,
    rollDropAccum: 0,
    hasLanded: false,
    settled: false,
    ageSec: 0,
    nudgeCooldownSec: 0,
  };

  fallenTrees.push(tree);

  // Immediately shake 1 ripe orange loose from the crown on chop so the player sees instant feedback
  popOrangeFromFallenTree(tree, spawnFallenOrange, 0.95, 0.78);

  return tree;
}

/**
 * Advances all felled rolling trees in-place (zero heap allocations).
 */
export function stepFallenTrees(
  fallenTrees: CapytorioFallenTree[],
  dt: number,
  callbacks: CapytorioFallenTreeStepCallbacks,
  beltTopoRev?: number
): boolean {
  const count = fallenTrees.length;
  if (count === 0) return false;

  const gravity = 15.0;
  let dragComputed = false;
  let rollDrag = 0;
  let axialDrag = 0;
  let yawDrag = 0;

  let anyActive = false;

  for (let i = 0; i < count; i++) {
    const t = fallenTrees[i];
    t.ageSec += dt;
    if (t.nudgeCooldownSec > 0) {
      t.nudgeCooldownSec = Math.max(0, t.nudgeCooldownSec - dt);
    }

    // Fast path for settled trees: skip trig + belt grid lookup when neither belt topology nor
    // the tree's resting position has changed since the last clean belt-free check.
    if (
      t.settled &&
      beltTopoRev !== undefined &&
      t._settledBeltTopoRev === beltTopoRev &&
      t._settledLx === t.lx &&
      t._settledLz === t.lz
    ) {
      continue;
    }

    // Check if resting on a live transport belt — belts continuously roll logs along!
    if (callbacks.sampleBeltPushAt && t.hasLanded) {
      computeFallenTreeMidpoint(t, _midAScratch);
      callbacks.sampleBeltPushAt(_midAScratch.x, _midAScratch.z, _beltPushScratch);
      const bvx = _beltPushScratch[0];
      const bvz = _beltPushScratch[1];
      if (bvx * bvx + bvz * bvz > 0.04) {
        t.vx += (bvx * 0.72 - t.vx) * Math.min(1, dt * 3.2);
        t.vz += (bvz * 0.72 - t.vz) * Math.min(1, dt * 3.2);
        t.settled = false;
        t._settledBeltTopoRev = undefined;
      } else if (t.settled && beltTopoRev !== undefined) {
        t._settledBeltTopoRev = beltTopoRev;
        t._settledLx = t.lx;
        t._settledLz = t.lz;
      }
    }

    if (t.settled) continue;
    t._settledBeltTopoRev = undefined;
    anyActive = true;
    if (!dragComputed) {
      rollDrag = Math.exp(-1.15 * dt);
      axialDrag = Math.exp(-3.4 * dt);
      yawDrag = Math.exp(-2.8 * dt);
      dragComputed = true;
    }

    const restGroundY = 0.42 * t.treeScale;

    if (!t.hasLanded) {
      // Phase 1: Gravitational lumberjack topple (0 -> PI/2)
      const torqueAccel = 11.2 * Math.sin(Math.max(0.22, t.tipAngle));
      t.tipVel += torqueAccel * dt;
      t.tipAngle += t.tipVel * dt;

      // Trunk pivot gently lifts toward its lying-flat trunk radius as it tips
      const tipFrac = Math.min(1, t.tipAngle / HALF_PI);
      t.y = restGroundY * tipFrac;
      t.lx += t.vx * dt;
      t.lz += t.vz * dt;
      t.fallYaw += t.yawVel * dt;

      if (t.tipAngle >= HALF_PI) {
        t.tipAngle = HALF_PI;
        t.hasLanded = true;
        t.y = restGroundY;
        // Ground impact bounce + lively sideways roll kick so the tree genuinely rolls around!
        t.vy = Math.min(2.6, Math.max(1.15, t.tipVel * 0.34));
        const rollSign = ((t.uid & 1) === 0 ? 1 : -1);
        const perpX = Math.cos(t.fallYaw) * rollSign;
        const perpZ = -Math.sin(t.fallYaw) * rollSign;
        const rollKick = 2.85 + ((t.uid * 37) % 10) * 0.14;
        t.vx = t.vx * 0.4 + perpX * rollKick;
        t.vz = t.vz * 0.4 + perpZ * rollKick;
        t.yawVel += rollSign * 0.55;
        t.tipVel = 0;

        // Shake loose an orange upon hitting the meadow!
        popOrangeFromFallenTree(t, callbacks.spawnFallenOrange, 1.08, 0.72);
        callbacks.onTreeGroundImpact?.(t);
      }
      continue;
    }

    // Phase 2: Rolling & bouncing on the meadow
    t.lx += t.vx * dt;
    t.lz += t.vz * dt;
    t.fallYaw += t.yawVel * dt;
    t.yawVel *= yawDrag;

    // Vertical bounce above ground resting radius
    if (t.y > restGroundY || t.vy !== 0) {
      const prevY = t.y;
      const prevVy = t.vy;
      t.vy -= gravity * dt;
      t.y += t.vy * dt;
      if (t.y <= restGroundY) {
        t.y = restGroundY;
        const impactSpeed = Math.sqrt(
          prevVy * prevVy + 2 * gravity * Math.max(0, prevY - restGroundY)
        );
        if (impactSpeed > 0.75) {
          t.vy = impactSpeed * 0.36;
          // Secondary ground bounce can jar loose an orange too
          if (t.orangesRemaining > 0 && t.vy > 0.65) {
            popOrangeFromFallenTree(t, callbacks.spawnFallenOrange, 0.9, 0.65);
          }
        } else {
          t.vy = 0;
        }
      }
    }

    // Decompose horizontal velocity into trunk-axis (axial) and sideways rolling (perpendicular)
    const axisX = Math.sin(t.fallYaw);
    const axisZ = Math.cos(t.fallYaw);
    const perpX = Math.cos(t.fallYaw);
    const perpZ = -Math.sin(t.fallYaw);

    let vAxial = t.vx * axisX + t.vz * axisZ;
    let vPerp = t.vx * perpX + t.vz * perpZ;

    // True arc-length rolling rotation around longitudinal trunk axis
    const effRadius = Math.max(0.28, 0.48 * t.treeScale);
    t.rollVel = vPerp / effRadius;
    const dRoll = t.rollVel * dt;
    t.rollAngle += dRoll;

    if (t.orangesRemaining > 0) {
      t.rollDropAccum += Math.abs(dRoll);
      if (t.rollDropAccum >= ROLL_DROP_RADIANS) {
        t.rollDropAccum -= ROLL_DROP_RADIANS;
        popOrangeFromFallenTree(t, callbacks.spawnFallenOrange, 0.88, 0.65);
      }
    }

    // Anisotropic ground friction: logs roll easily sideways, resist sliding lengthwise
    if (t.y <= restGroundY + 0.02) {
      vAxial *= axialDrag;
      vPerp *= rollDrag;
      t.vx = axisX * vAxial + perpX * vPerp;
      t.vz = axisZ * vAxial + perpZ * vPerp;
    }

    // Deflect cleanly off solid buildings & water shorelines so felled trees never clip or sink
    computeFallenTreeMidpoint(t, _midAScratch);
    const midGx = Math.round(_midAScratch.x / CAPYTORIO_TILE_SIZE);
    const midGz = Math.round(_midAScratch.z / CAPYTORIO_TILE_SIZE);
    const treeRadius = 0.72 * t.treeScale;
    const halfTile = CAPYTORIO_TILE_SIZE * 0.5;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const ngx = midGx + dx;
        const ngz = midGz + dz;
        const blocked =
          callbacks.isTileWater(ngx, ngz) || callbacks.isTileSolidMachine(ngx, ngz);
        if (!blocked) continue;
        const tileCx = ngx * CAPYTORIO_TILE_SIZE;
        const tileCz = ngz * CAPYTORIO_TILE_SIZE;
        const closestX = Math.max(tileCx - halfTile, Math.min(tileCx + halfTile, _midAScratch.x));
        const closestZ = Math.max(tileCz - halfTile, Math.min(tileCz + halfTile, _midAScratch.z));
        let sepX = _midAScratch.x - closestX;
        let sepZ = _midAScratch.z - closestZ;
        const distSq = sepX * sepX + sepZ * sepZ;
        if (distSq < treeRadius * treeRadius) {
          const dist = Math.sqrt(distSq);
          if (dist < 1e-4) {
            sepX = _midAScratch.x - tileCx;
            sepZ = _midAScratch.z - tileCz;
            const d2 = Math.hypot(sepX, sepZ);
            if (d2 < 1e-4) {
              sepX = 1;
              sepZ = 0;
            } else {
              sepX /= d2;
              sepZ /= d2;
            }
          } else {
            sepX /= dist;
            sepZ /= dist;
          }
          const push = treeRadius - dist + 0.02;
          t.lx += sepX * push;
          t.lz += sepZ * push;
          _midAScratch.x += sepX * push;
          _midAScratch.z += sepZ * push;

          const vn = t.vx * sepX + t.vz * sepZ;
          if (vn < 0) {
            t.vx -= 1.55 * vn * sepX;
            t.vz -= 1.55 * vn * sepZ;
            const impactScale = -vn < 1 ? -vn : 1;
            t.yawVel += (sepX * axisZ - sepZ * axisX) * 1.4 * impactScale;
          }
        }
      }
    }

    // Deflect cleanly off standing grove trees and wild Sausage Dog Kennels (midpoint & canopy)
    if (callbacks.resolveStandingTreePush || callbacks.resolveKennelPush) {
      for (let sampleIdx = 0; sampleIdx < 2; sampleIdx++) {
        let sx: number;
        let sz: number;
        let sRad: number;
        if (sampleIdx === 0) {
          computeFallenTreeMidpoint(t, _midAScratch);
          sx = _midAScratch.x;
          sz = _midAScratch.z;
          sRad = 0.56 * t.treeScale;
        } else {
          computeFallenTreeCanopyCenter(t, _canopyColScratch);
          sx = _canopyColScratch.x;
          sz = _canopyColScratch.z;
          sRad = (t.isDry ? 0.48 : 0.70) * t.treeScale;
        }

        if (
          callbacks.resolveStandingTreePush &&
          callbacks.resolveStandingTreePush(sx, sz, sRad, _treePushScratch)
        ) {
          const px = _treePushScratch.x - sx;
          const pz = _treePushScratch.z - sz;
          t.lx += px;
          t.lz += pz;
          sx += px;
          sz += pz;
          const vn = t.vx * _treePushScratch.nx + t.vz * _treePushScratch.nz;
          if (vn < 0) {
            t.vx -= 1.45 * vn * _treePushScratch.nx;
            t.vz -= 1.45 * vn * _treePushScratch.nz;
            const impactScale = -vn < 1 ? -vn : 1;
            t.yawVel += (_treePushScratch.nx * axisZ - _treePushScratch.nz * axisX) * 1.25 * impactScale;
          }
        }

        if (
          callbacks.resolveKennelPush &&
          callbacks.resolveKennelPush(sx, sz, sRad, _treePushScratch)
        ) {
          const px = _treePushScratch.x - sx;
          const pz = _treePushScratch.z - sz;
          t.lx += px;
          t.lz += pz;
          const vn = t.vx * _treePushScratch.nx + t.vz * _treePushScratch.nz;
          if (vn < 0) {
            t.vx -= 1.5 * vn * _treePushScratch.nx;
            t.vz -= 1.5 * vn * _treePushScratch.nz;
            const impactScale = -vn < 1 ? -vn : 1;
            t.yawVel += (_treePushScratch.nx * axisZ - _treePushScratch.nz * axisX) * 1.3 * impactScale;
          }
        }
      }
    }

    // Settle once nearly stationary on the meadow (immediately re-wakes if bumped)
    const speedSq = t.vx * t.vx + t.vz * t.vz;
    if (
      t.y <= restGroundY + 0.01 &&
      Math.abs(t.vy) < 0.04 &&
      speedSq < 0.012 &&
      Math.abs(t.yawVel) < 0.04
    ) {
      t.vx = 0;
      t.vz = 0;
      t.vy = 0;
      t.rollVel = 0;
      t.yawVel = 0;
      t.settled = true;
    }
  }

  // Pairwise rolling tree collisions so felled trees knock into each other like bowling logs
  if (anyActive && count > 1) {
    if (_pairMidXScratch.length < count) {
      _pairMidXScratch = new Float64Array(Math.max(count, MAX_CAPYTORIO_FALLEN_TREES));
      _pairMidZScratch = new Float64Array(Math.max(count, MAX_CAPYTORIO_FALLEN_TREES));
    }
    let landedUnsettled = 0;
    for (let i = 0; i < count; i++) {
      const t = fallenTrees[i];
      if (!t.hasLanded) continue;
      computeFallenTreeMidpoint(t, _midAScratch);
      _pairMidXScratch[i] = _midAScratch.x;
      _pairMidZScratch[i] = _midAScratch.z;
      if (!t.settled) landedUnsettled++;
    }
    if (landedUnsettled > 0) {
      _fallenTreeStepGrid.clear();
      let maxTreeRad = 0.78;
      for (let i = 0; i < count; i++) {
        const t = fallenTrees[i];
        if (!t.hasLanded) continue;
        const rad = 0.78 * t.treeScale;
        if (rad > maxTreeRad) maxTreeRad = rad;
        const mx = _pairMidXScratch[i];
        const mz = _pairMidZScratch[i];
        _fallenTreeStepGrid.insertAabb(i, mx - rad, mz - rad, mx + rad, mz + rad);
      }
      for (let i = 0; i < count; i++) {
        const a = fallenTrees[i];
        if (!a.hasLanded || a.settled) continue;
        const radA = 0.78 * a.treeScale;
        const ax = _pairMidXScratch[i];
        const az = _pairMidZScratch[i];
        const queryPad = radA + maxTreeRad;
        const hitCount = _fallenTreeStepGrid.queryRectInto(
          ax - queryPad,
          az - queryPad,
          ax + queryPad,
          az + queryPad,
          _fallenTreeStepQueryScratch
        );
        for (let hi = 0; hi < hitCount; hi++) {
          const j = _fallenTreeStepQueryScratch[hi];
          if (j === i) continue;
          const b = fallenTrees[j];
          if (!b.hasLanded) continue;
          // Resolve each unsettled-unsettled pair once (j > i); always resolve unsettled vs settled
          if (!b.settled && j < i) continue;
          const minSep = radA + 0.78 * b.treeScale;
          let dx = _pairMidXScratch[j] - _pairMidXScratch[i];
          let dz = _pairMidZScratch[j] - _pairMidZScratch[i];
          const distSq = dx * dx + dz * dz;
          if (distSq < minSep * minSep) {
            const dist = Math.sqrt(distSq);
            if (dist < 1e-4) {
              const ang = ((a.uid + b.uid) * 2.399963) % TWO_PI;
              dx = Math.cos(ang);
              dz = Math.sin(ang);
            } else {
              dx /= dist;
              dz /= dist;
            }
            const overlap = (minSep - dist) * 0.45;
            a.lx -= dx * overlap;
            a.lz -= dz * overlap;
            b.lx += dx * overlap;
            b.lz += dz * overlap;
            _pairMidXScratch[i] -= dx * overlap;
            _pairMidZScratch[i] -= dz * overlap;
            _pairMidXScratch[j] += dx * overlap;
            _pairMidZScratch[j] += dz * overlap;

            // Transfer momentum along contact normal
            const rvx = b.vx - a.vx;
            const rvz = b.vz - a.vz;
            const relN = rvx * dx + rvz * dz;
            if (relN < 0) {
              const impulse = -0.68 * relN;
              a.vx -= dx * impulse;
              a.vz -= dz * impulse;
              b.vx += dx * impulse;
              b.vz += dz * impulse;
              a.settled = false;
              b.settled = false;
              a._settledBeltTopoRev = undefined;
              b._settledBeltTopoRev = undefined;
            }
          }
        }
      }
    }
  }
  return anyActive;
}

/**
 * Rebuilds a `SpatialHashGrid2D` broadphase covering every fallen tree's loose capsule reach.
 * Returns the maximum tree reach inserted (for caller query padding).
 */
export function rebuildFallenTreeSpatialGrid(
  fallenTrees: readonly CapytorioFallenTree[],
  grid: SpatialHashGrid2D
): number {
  grid.clear();
  let maxReach = 3.95;
  for (let i = 0; i < fallenTrees.length; i++) {
    const ft = fallenTrees[i];
    const reach = 3.2 * Math.max(1, ft.treeScale) + 0.75;
    if (reach > maxReach) maxReach = reach;
    grid.insertAabb(i, ft.lx - reach, ft.lz - reach, ft.lx + reach, ft.lz + reach);
  }
  return maxReach;
}

/**
 * Nudges any fallen trees touched by a moving actor (Capybara hero or Sausage Dog)
 * so players can playfully roll logs around the meadow and shake out remaining oranges.
 * Returns the number of trees nudged.
 */
export function nudgeFallenTreesFromCircle(
  fallenTrees: CapytorioFallenTree[],
  actorLocalX: number,
  actorLocalZ: number,
  actorRadius: number,
  actorVx: number,
  actorVz: number,
  pushStrength: number = 3.6,
  spawnFallenOrange?: CapytorioFallenTreeStepCallbacks['spawnFallenOrange'],
  actorMinY: number = 0,
  actorMaxY: number = 1.55,
  spatialGrid?: SpatialHashGrid2D,
  queryScratch?: number[]
): number {
  let nudged = 0;
  let candidateCount = fallenTrees.length;
  let useQuery = false;
  if (spatialGrid && candidateCount > 0) {
    const buf = queryScratch ?? _fallenTreeStepQueryScratch;
    candidateCount = spatialGrid.queryRectInto(
      actorLocalX - actorRadius,
      actorLocalZ - actorRadius,
      actorLocalX + actorRadius,
      actorLocalZ + actorRadius,
      buf
    );
    useQuery = true;
  }
  const activeQuery = queryScratch ?? _fallenTreeStepQueryScratch;
  for (let ci = 0; ci < candidateCount; ci++) {
    const idx = useQuery ? activeQuery[ci] : ci;
    const t = fallenTrees[idx];
    if (!t) continue;
    if (
      !resolveCircleAgainstFallenTree(
        actorLocalX,
        actorLocalZ,
        actorRadius,
        actorMinY,
        actorMaxY,
        t,
        _treePushScratch
      )
    ) {
      continue;
    }

    // Outward normal from tree -> actor is (_treePushScratch.nx, _treePushScratch.nz),
    // so push direction on the tree is the opposite (-nx, -nz).
    const dx = -_treePushScratch.nx;
    const dz = -_treePushScratch.nz;
    const overlap = Math.hypot(_treePushScratch.x - actorLocalX, _treePushScratch.z - actorLocalZ);

    t.lx += dx * overlap * 0.65;
    t.lz += dz * overlap * 0.65;

    const actorSpeed = Math.hypot(actorVx, actorVz);
    const impulse = Math.max(pushStrength * 0.65, Math.min(6.2, pushStrength + actorSpeed * 0.55));
    t.vx = t.vx * 0.35 + dx * impulse;
    t.vz = t.vz * 0.35 + dz * impulse;
    t.vy = Math.max(t.vy, 0.55);

    // Off-center push adds subtle natural yaw torque
    const axisX = Math.sin(t.fallYaw);
    const axisZ = Math.cos(t.fallYaw);
    const cross = dx * axisZ - dz * axisX;
    t.yawVel += cross * 1.1;
    t.settled = false;
    nudged++;

    // Bumping a tree with remaining oranges shakes one loose immediately (with cooldown)!
    if (spawnFallenOrange && t.orangesRemaining > 0 && t.nudgeCooldownSec <= 0) {
      popOrangeFromFallenTree(t, spawnFallenOrange, 0.92, 0.62);
      t.nudgeCooldownSec = 0.45;
    }
  }
  return nudged;
}

/**
 * Gently shoves any felled rolling trees outside a newly placed building footprint
 * instead of destroying them.
 */
export function pushFallenTreesOutOfFootprint(
  fallenTrees: CapytorioFallenTree[],
  gx: number,
  gz: number,
  width: number,
  height: number
): void {
  if (fallenTrees.length === 0) return;
  const minX = (gx - 0.5) * CAPYTORIO_TILE_SIZE;
  const maxX = (gx + width - 0.5) * CAPYTORIO_TILE_SIZE;
  const minZ = (gz - 0.5) * CAPYTORIO_TILE_SIZE;
  const maxZ = (gz + height - 0.5) * CAPYTORIO_TILE_SIZE;
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;

  for (let i = 0; i < fallenTrees.length; i++) {
    const t = fallenTrees[i];
    computeFallenTreeMidpoint(t, _midAScratch);
    const pad = 0.85 * t.treeScale;
    if (
      _midAScratch.x + pad < minX ||
      _midAScratch.x - pad > maxX ||
      _midAScratch.z + pad < minZ ||
      _midAScratch.z - pad > maxZ
    ) {
      continue;
    }
    let dx = _midAScratch.x - cx;
    let dz = _midAScratch.z - cz;
    const d = Math.hypot(dx, dz);
    if (d < 1e-4) {
      dx = 1;
      dz = 0;
    } else {
      dx /= d;
      dz /= d;
    }
    const pushDist = Math.max(width, height) * CAPYTORIO_TILE_SIZE * 0.55 + pad;
    t.lx += dx * pushDist * 0.6;
    t.lz += dz * pushDist * 0.6;
    t.vx += dx * 3.4;
    t.vz += dz * 3.4;
    t.vy = Math.max(t.vy, 1.1);
    t.settled = false;
  }
}

export function serializeFallenTrees(
  fallenTrees: readonly CapytorioFallenTree[]
): CapytorioFallenTreeSerialized[] {
  const out: CapytorioFallenTreeSerialized[] = [];
  const limit = Math.min(fallenTrees.length, MAX_CAPYTORIO_FALLEN_TREES);
  for (let i = 0; i < limit; i++) {
    const t = fallenTrees[i];
    out.push({
      uid: t.uid,
      originGx: t.originGx,
      originGz: t.originGz,
      lx: +t.lx.toFixed(3),
      y: +t.y.toFixed(3),
      lz: +t.lz.toFixed(3),
      vx: +t.vx.toFixed(3),
      vy: +t.vy.toFixed(3),
      vz: +t.vz.toFixed(3),
      fallYaw: +t.fallYaw.toFixed(4),
      tipAngle: +t.tipAngle.toFixed(4),
      rollAngle: +t.rollAngle.toFixed(4),
      style: t.style,
      treeScale: +t.treeScale.toFixed(3),
      canopyHex: t.canopyHex,
      isDry: t.isDry,
      orangesRemaining: t.orangesRemaining,
      hasLanded: t.hasLanded,
      settled: t.settled,
    });
  }
  return out;
}

export function deserializeFallenTrees(
  raw: unknown,
  out: CapytorioFallenTree[],
  allocateUid: () => number
): void {
  out.length = 0;
  if (!Array.isArray(raw)) return;
  for (let i = 0; i < raw.length && out.length < MAX_CAPYTORIO_FALLEN_TREES; i++) {
    const r = raw[i] as Partial<CapytorioFallenTreeSerialized> | null;
    if (!r || !Number.isFinite(r.lx) || !Number.isFinite(r.lz)) continue;
    const style = Number.isFinite(r.style) ? Math.max(1, Math.min(5, Math.floor(r.style!))) : 1;
    const isDry = typeof r.isDry === 'boolean' ? r.isDry : style === 5;
    const treeScale = Number.isFinite(r.treeScale)
      ? Math.max(0.5, Math.min(1.6, r.treeScale!))
      : 0.95;
    const hasLanded = typeof r.hasLanded === 'boolean' ? r.hasLanded : true;
    out.push({
      uid: Number.isFinite(r.uid) ? Math.floor(r.uid!) : allocateUid(),
      originGx: Number.isFinite(r.originGx) ? Math.floor(r.originGx!) : Math.round(r.lx! / CAPYTORIO_TILE_SIZE),
      originGz: Number.isFinite(r.originGz) ? Math.floor(r.originGz!) : Math.round(r.lz! / CAPYTORIO_TILE_SIZE),
      lx: r.lx!,
      y: Number.isFinite(r.y) ? Math.max(0, r.y!) : 0.42 * treeScale,
      lz: r.lz!,
      vx: Number.isFinite(r.vx) ? r.vx! : 0,
      vy: Number.isFinite(r.vy) ? r.vy! : 0,
      vz: Number.isFinite(r.vz) ? r.vz! : 0,
      fallYaw: Number.isFinite(r.fallYaw) ? r.fallYaw! : 0,
      tipAngle: Number.isFinite(r.tipAngle) ? Math.max(0, Math.min(HALF_PI, r.tipAngle!)) : HALF_PI,
      tipVel: 0,
      rollAngle: Number.isFinite(r.rollAngle) ? r.rollAngle! : 0,
      rollVel: 0,
      yawVel: 0,
      style,
      treeScale,
      canopyHex: Number.isFinite(r.canopyHex) ? r.canopyHex! : 0x2f8f34,
      isDry,
      orangesRemaining: Number.isFinite(r.orangesRemaining)
        ? Math.max(0, Math.min(6, Math.floor(r.orangesRemaining!)))
        : 0,
      rollDropAccum: 0,
      hasLanded,
      settled: typeof r.settled === 'boolean' ? r.settled : true,
      ageSec: 0,
      nudgeCooldownSec: 0,
    });
  }
}
