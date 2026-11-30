/**
 * Pure, zero-allocation 2D surface collision math for preventing the player
 * capybara from clipping through the parked UFO and solid factory/sanctuary buildings.
 *
 * Intentionally free of Three.js and Capytorio chunk imports so it stays in the
 * lightweight shared core without pulling feature chunks into cold boot.
 */

export const HERO_COLLISION_RADIUS = 0.68;
export const UFO_HULL_COLLISION_RADIUS = 2.05;
export const UFO_TOUCH_MARGIN = 0.62;
/**
 * Maximum center-to-center distance at which the player capybara is physically touching
 * or right up against the parked UFO's saucer rim (2.05 + 0.68 + 0.62 = 3.35 m).
 */
export const UFO_TOUCH_BOARDING_RADIUS =
  HERO_COLLISION_RADIUS + UFO_HULL_COLLISION_RADIUS + UFO_TOUCH_MARGIN;

export const CAPYTORIO_TILE_SIZE_METERS = 2.5;
/**
 * Per-side inset on Capytorio building footprints (0.24 m per side => 0.48 m clear seam
 * between adjacent buildings, keeping 3x3 buildings at 7.02 m and 1x1 buildings at 2.02 m).
 */
export const CAPYTORIO_BUILDING_COLLISION_INSET = 0.24;
/**
 * Slim capybara torso collision radius against Capytorio factory buildings (0.28 m diameter)
 * so the player can squeeze cleanly between adjacent buildings sideways and diagonally
 * while still being firmly blocked by solid building interiors and walls.
 */
export const HERO_BUILDING_SQUEEZE_RADIUS = 0.14;
/**
 * Corner rounding radius for Capytorio building colliders. Preserves flat walls at exact
 * outer AABB faces while flaring gap entrances and diagonal corners for smooth slide-through.
 */
export const CAPYTORIO_BUILDING_CORNER_RADIUS = 0.28;

export interface CirclePushScratch {
  x: number;
  z: number;
  hit: boolean;
  nx: number;
  nz: number;
}

export interface Aabb2DScratch {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

export function createCirclePushScratch(): CirclePushScratch {
  return { x: 0, z: 0, hit: false, nx: 0, nz: 0 };
}

export function createAabb2DScratch(): Aabb2DScratch {
  return { minX: 0, minZ: 0, maxX: 0, maxZ: 0 };
}

/**
 * Resolves overlap between a movable circle (cx, cz, cRadius) and a static circle (ox, oz, oRadius).
 * Writes the resolved center and outward normal into `out` with zero heap allocations.
 */
export function resolveCircleCirclePush(
  cx: number,
  cz: number,
  cRadius: number,
  ox: number,
  oz: number,
  oRadius: number,
  out: CirclePushScratch
): boolean {
  let dx = cx - ox;
  let dz = cz - oz;
  const minSep = cRadius + oRadius;
  const distSq = dx * dx + dz * dz;
  if (distSq >= minSep * minSep) {
    out.x = cx;
    out.z = cz;
    out.hit = false;
    out.nx = 0;
    out.nz = 0;
    return false;
  }

  let dist = Math.sqrt(distSq);
  if (dist < 1e-5) {
    dx = 1;
    dz = 0;
    dist = 1;
  }
  const nx = dx / dist;
  const nz = dz / dist;
  out.x = ox + nx * minSep;
  out.z = oz + nz * minSep;
  out.hit = true;
  out.nx = nx;
  out.nz = nz;
  return true;
}

/**
 * Resolves overlap between a movable circle (cx, cz, cRadius) and a static axis-aligned box.
 * Handles both shallow edge/corner collisions and deep-interior escape cleanly.
 */
export function resolveCircleAabbPush(
  cx: number,
  cz: number,
  cRadius: number,
  minX: number,
  minZ: number,
  maxX: number,
  maxZ: number,
  out: CirclePushScratch
): boolean {
  const closestX = cx < minX ? minX : cx > maxX ? maxX : cx;
  const closestZ = cz < minZ ? minZ : cz > maxZ ? maxZ : cz;
  const dx = cx - closestX;
  const dz = cz - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq >= cRadius * cRadius) {
    out.x = cx;
    out.z = cz;
    out.hit = false;
    out.nx = 0;
    out.nz = 0;
    return false;
  }

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const nz = dz / dist;
    out.x = closestX + nx * cRadius;
    out.z = closestZ + nz * cRadius;
    out.hit = true;
    out.nx = nx;
    out.nz = nz;
    return true;
  }

  // Center is inside or directly on the box boundary: push out through the nearest face
  const distLeft = cx - minX;
  const distRight = maxX - cx;
  const distTop = cz - minZ;
  const distBottom = maxZ - cz;

  if (distLeft <= distRight && distLeft <= distTop && distLeft <= distBottom) {
    out.x = minX - cRadius;
    out.z = cz;
    out.nx = -1;
    out.nz = 0;
  } else if (distRight <= distTop && distRight <= distBottom) {
    out.x = maxX + cRadius;
    out.z = cz;
    out.nx = 1;
    out.nz = 0;
  } else if (distTop <= distBottom) {
    out.x = cx;
    out.z = minZ - cRadius;
    out.nx = 0;
    out.nz = -1;
  } else {
    out.x = cx;
    out.z = maxZ + cRadius;
    out.nx = 0;
    out.nz = 1;
  }
  out.hit = true;
  return true;
}

/**
 * Resolves overlap between a movable circle (cx, cz, cRadius) and a static rounded-corner
 * axis-aligned box [minX, maxX] x [minZ, maxZ] with corner radius `cornerRadius`.
 *
 * Equivalent to testing an inflated circle (cRadius + rCorner) against the inner core AABB,
 * keeping flat walls exact while funneling the capybara smoothly through sideways and
 * diagonal building gaps with zero heap allocations.
 */
export function resolveCircleRoundedAabbPush(
  cx: number,
  cz: number,
  cRadius: number,
  minX: number,
  minZ: number,
  maxX: number,
  maxZ: number,
  cornerRadius: number,
  out: CirclePushScratch
): boolean {
  const halfW = (maxX - minX) * 0.5;
  const halfH = (maxZ - minZ) * 0.5;
  const rCorner = Math.max(0, Math.min(cornerRadius, halfW * 0.5, halfH * 0.5));
  if (rCorner <= 1e-6) {
    return resolveCircleAabbPush(cx, cz, cRadius, minX, minZ, maxX, maxZ, out);
  }
  return resolveCircleAabbPush(
    cx,
    cz,
    cRadius + rCorner,
    minX + rCorner,
    minZ + rCorner,
    maxX - rCorner,
    maxZ - rCorner,
    out
  );
}

/**
 * Transport belts and splitters stay passable so Factorio-style conveyor riding
 * (including riding belts straight through splitters like an item) works;
 * all other Capytorio buildings and structures are solid colliders.
 */
export function isCapytorioMachineSolid(machineType: string): boolean {
  return machineType !== 'belt' && machineType !== 'splitter';
}

/**
 * Computes the world-space AABB for a Capytorio machine occupying [gx, gx + width - 1]
 * x [gz, gz + height - 1] in grid coordinates, writing directly into `out`.
 */
export function computeCapytorioMachineWorldAabb(
  originX: number,
  originZ: number,
  gx: number,
  gz: number,
  widthTiles: number,
  heightTiles: number,
  out: Aabb2DScratch,
  inset: number = CAPYTORIO_BUILDING_COLLISION_INSET
): Aabb2DScratch {
  const halfTile = CAPYTORIO_TILE_SIZE_METERS * 0.5;
  const rawMinX = originX + gx * CAPYTORIO_TILE_SIZE_METERS - halfTile;
  const rawMaxX = rawMinX + Math.max(1, widthTiles) * CAPYTORIO_TILE_SIZE_METERS;
  const rawMinZ = originZ + gz * CAPYTORIO_TILE_SIZE_METERS - halfTile;
  const rawMaxZ = rawMinZ + Math.max(1, heightTiles) * CAPYTORIO_TILE_SIZE_METERS;

  const safeInsetX = Math.min(inset, (rawMaxX - rawMinX) * 0.25);
  const safeInsetZ = Math.min(inset, (rawMaxZ - rawMinZ) * 0.25);

  out.minX = rawMinX + safeInsetX;
  out.maxX = rawMaxX - safeInsetX;
  out.minZ = rawMinZ + safeInsetZ;
  out.maxZ = rawMaxZ - safeInsetZ;
  return out;
}

/**
 * Returns true strictly when the hero capybara is touching / right up against the parked UFO hull.
 */
export function isTouchingParkedUfo(
  heroX: number,
  heroZ: number,
  padX: number,
  padZ: number,
  touchRadius: number = UFO_TOUCH_BOARDING_RADIUS
): boolean {
  const dx = heroX - padX;
  const dz = heroZ - padZ;
  return dx * dx + dz * dz <= touchRadius * touchRadius;
}

export const SMART_DRAG_FOLLOW_DEADZONE_M = 3.5;

export interface SmartDragHeroFollowScratch {
  moveDx: number;
  moveDz: number;
  yaw: number;
  shouldWalk: boolean;
}

export function createSmartDragHeroFollowScratch(): SmartDragHeroFollowScratch {
  return { moveDx: 0, moveDz: 0, yaw: 0, shouldWalk: false };
}

/**
 * Computes a zero-allocation per-frame walk step for the hero Capybara to keep up
 * while the player smart-drags pipes, belts, or electric poles.
 *
 * When `flankOffsetMeters > 0` (used for solid pipelines so the hero never collides
 * with the pipes it is laying), the follow target is shifted perpendicular to the
 * drag direction `(dragDirX, dragDirZ)` toward whichever side the hero is already on.
 */
export function computeSmartDragHeroFollowStep(
  heroLocalX: number,
  heroLocalZ: number,
  cursorLocalX: number,
  cursorLocalZ: number,
  pointerNdcX: number,
  pointerNdcY: number,
  baseWalkSpeed: number,
  dt: number,
  out: SmartDragHeroFollowScratch,
  flankOffsetMeters: number = 0,
  dragDirX: number = 0,
  dragDirZ: number = 0
): SmartDragHeroFollowScratch {
  out.moveDx = 0;
  out.moveDz = 0;
  out.shouldWalk = false;
  if (!Number.isFinite(dt) || dt <= 0 || baseWalkSpeed <= 0) {
    return out;
  }

  let targetX = cursorLocalX;
  let targetZ = cursorLocalZ;
  if (flankOffsetMeters > 0) {
    const dirLen = Math.hypot(dragDirX, dragDirZ);
    if (dirLen > 1e-4) {
      // Perpendicular unit vector to drag direction
      const perpX = -dragDirZ / dirLen;
      const perpZ = dragDirX / dirLen;
      const relX = heroLocalX - cursorLocalX;
      const relZ = heroLocalZ - cursorLocalZ;
      const sideSign = relX * perpX + relZ * perpZ < 0 ? -1 : 1;
      targetX += perpX * flankOffsetMeters * sideSign;
      targetZ += perpZ * flankOffsetMeters * sideSign;
    }
  }

  const dx = targetX - heroLocalX;
  const dz = targetZ - heroLocalZ;
  const dist = Math.hypot(dx, dz);
  if (dist <= SMART_DRAG_FOLLOW_DEADZONE_M || dist <= 1e-4) {
    return out;
  }

  const edgeMag = Math.min(1, Math.max(Math.abs(pointerNdcX), Math.abs(pointerNdcY)));
  const edgeBoost = edgeMag > 0.5 ? Math.min(1, (edgeMag - 0.5) / 0.35) : 0;
  const distRamp = Math.min(1, (dist - SMART_DRAG_FOLLOW_DEADZONE_M) / 5.0);
  const speed = baseWalkSpeed * (0.65 + 0.55 * distRamp + 0.55 * edgeBoost);

  const remaining = Math.max(0, dist - SMART_DRAG_FOLLOW_DEADZONE_M * 0.85);
  const stepDist = Math.min(remaining, speed * dt);
  if (stepDist <= 1e-4) {
    return out;
  }

  out.moveDx = (dx / dist) * stepDist;
  out.moveDz = (dz / dist) * stepDist;
  out.yaw = Math.atan2(dx, dz);
  out.shouldWalk = true;
  return out;
}

