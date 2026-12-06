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
 * Slim capybara torso collision radius against standing Capytorio trees (0.28 m diameter)
 * so the player always weaves and squeezes smoothly through even thick forests without
 * getting trapped between closely-spaced trunks.
 */
export const HERO_TREE_SQUEEZE_RADIUS = 0.14;
/**
 * Ratio from flared root-base tree radius (`0.36 * scale`) to actual waist-height trunk
 * radius (`0.22 * scale` in CapytorioMeshBuilder LatheGeometry) for natural tree weaving.
 */
export const CAPYTORIO_TREE_WAIST_TRUNK_RATIO = 0.60;
/**
 * Slim Sausage Dog torso collision radius against regular Capytorio factory buildings
 * (matching `HERO_BUILDING_SQUEEZE_RADIUS` so dogs can squeeze between adjacent buildings
 * sideways and diagonally just like the player, while stone walls & gates remain strictly full-radius).
 */
export const SAUSAGE_DOG_BUILDING_SQUEEZE_RADIUS_M = 0.14;
/**
 * Slim Sausage Dog squeeze radius against standing forest trees so raiding dogs weave
 * smoothly through groves instead of jamming between trunks.
 */
export const SAUSAGE_DOG_TREE_SQUEEZE_RADIUS_M = 0.16;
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

const _treeWeaveEffRads = new Float64Array(16);
const _treeWeaveSinglePush: CirclePushScratch = { x: 0, z: 0, hit: false, nx: 0, nz: 0 };

/**
 * Resolves smooth, non-trapping weave/squeeze collision against a local cluster of standing
 * trees (`<= 16` trunks). Uses realistic waist-height trunk radii for lone/sparse trees,
 * dynamically tightens trunk clearance when neighboring trunks sit very close together so a
 * clear squeeze corridor ALWAYS remains open, adds gentle tangential glide when walking dead-on
 * into a single trunk, and yields backward pinch forces if 2+ overlapping trunks oppose motion.
 * Zero heap allocations.
 */
export function resolveTreeClusterWeavePush(
  cx: number,
  cz: number,
  radius: number,
  treeXs: ArrayLike<number>,
  treeZs: ArrayLike<number>,
  treeBaseRads: ArrayLike<number>,
  treeCount: number,
  moveDirX: number,
  moveDirZ: number,
  out: CirclePushScratch
): boolean {
  const count = treeCount > 16 ? 16 : treeCount;
  if (count <= 0) {
    out.x = cx;
    out.z = cz;
    out.hit = false;
    out.nx = 0;
    out.nz = 0;
    return false;
  }

  // 1. Compute neighbor-aware effective trunk radii so tightly clustered trees always leave
  //    a guaranteed squeeze gap wider than `2 * radius`.
  for (let i = 0; i < count; i++) {
    const xi = treeXs[i];
    const zi = treeZs[i];
    const waistR = treeBaseRads[i] * CAPYTORIO_TREE_WAIST_TRUNK_RATIO;
    let minNeighborDist = Infinity;
    for (let j = 0; j < count; j++) {
      if (i === j) continue;
      const d = Math.hypot(xi - treeXs[j], zi - treeZs[j]);
      if (d < minNeighborDist) minNeighborDist = d;
    }
    if (minNeighborDist < Infinity) {
      const gapAllowance = Math.max(0.04, minNeighborDist * 0.5 - radius - 0.045);
      _treeWeaveEffRads[i] = waistR < gapAllowance ? waistR : gapAllowance;
    } else {
      _treeWeaveEffRads[i] = waistR;
    }
  }

  const origX = cx;
  const origZ = cz;
  let rx = cx;
  let rz = cz;
  let hitAny = false;
  let lastNx = 0;
  let lastNz = 0;
  let firstNx = 0;
  let firstNz = 0;
  let hitCount = 0;
  let singleTreeIdx = -1;
  let pinched = false;

  for (let pass = 0; pass < 2; pass++) {
    let passHit = false;
    for (let i = 0; i < count; i++) {
      if (
        resolveCircleCirclePush(
          rx,
          rz,
          radius,
          treeXs[i],
          treeZs[i],
          _treeWeaveEffRads[i],
          _treeWeaveSinglePush
        )
      ) {
        const nx = _treeWeaveSinglePush.nx;
        const nz = _treeWeaveSinglePush.nz;
        if (hitCount === 0) {
          firstNx = nx;
          firstNz = nz;
          singleTreeIdx = i;
        } else if (i !== singleTreeIdx) {
          if (firstNx * nx + firstNz * nz < -0.15) {
            pinched = true;
          }
          singleTreeIdx = -2;
        }
        rx = _treeWeaveSinglePush.x;
        rz = _treeWeaveSinglePush.z;
        lastNx = nx;
        lastNz = nz;
        hitCount++;
        hitAny = true;
        passHit = true;
      }
    }
    if (!passHit) break;
  }

  if (!hitAny) {
    out.x = cx;
    out.z = cz;
    out.hit = false;
    out.nx = 0;
    out.nz = 0;
    return false;
  }

  const moveMag = Math.hypot(moveDirX, moveDirZ);
  if (moveMag > 1e-3) {
    const mdx = moveDirX / moveMag;
    const mdz = moveDirZ / moveMag;

    if (pinched) {
      // Extreme overlapping-trunk pinch: preserve lateral centering between trunks while
      // removing backward deadlock resistance along the player's intended movement vector.
      const netDx = rx - origX;
      const netDz = rz - origZ;
      const netAlongMove = netDx * mdx + netDz * mdz;
      if (netAlongMove < -0.01) {
        rx -= mdx * netAlongMove;
        rz -= mdz * netAlongMove;
      }
    } else if (singleTreeIdx >= 0) {
      // Single-tree head-on contact: gently deflect tangentially around the trunk so walking
      // straight into a tree smoothly weaves past it instead of dead-stopping.
      const headOn = -(mdx * firstNx + mdz * firstNz);
      if (headOn > 0.72) {
        const tx = -firstNz;
        const tz = firstNx;
        const sideDot = mdx * tx + mdz * tz;
        // Favor whichever side the player is already leaning toward (deterministic +1 if exact 0)
        const sign = sideDot < -1e-4 ? -1 : 1;
        const glideMag = ((headOn - 0.72) / 0.28) * 0.14;
        const gx = rx + tx * sign * glideMag;
        const gz = rz + tz * sign * glideMag;
        // Keep glided position cleanly on/outside the trunk circle
        const toTreeX = gx - treeXs[singleTreeIdx];
        const toTreeZ = gz - treeZs[singleTreeIdx];
        const dist = Math.hypot(toTreeX, toTreeZ);
        const minSep = radius + _treeWeaveEffRads[singleTreeIdx];
        if (dist > 1e-5 && dist < minSep) {
          rx = treeXs[singleTreeIdx] + (toTreeX / dist) * minSep;
          rz = treeZs[singleTreeIdx] + (toTreeZ / dist) * minSep;
        } else {
          rx = gx;
          rz = gz;
        }
      }
    }
  }

  out.x = rx;
  out.z = rz;
  out.hit = true;
  out.nx = lastNx;
  out.nz = lastNz;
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
 * Returns true when two 3D vertical intervals [minA, maxA] and [minB, maxB] overlap.
 * Allows true 3D clearance (e.g. jumping cleanly over a low resting log) while blocking
 * any overlapping horizontal pass-through.
 */
export function rangesOverlap3D(minA: number, maxA: number, minB: number, maxB: number): boolean {
  return minA < maxB && minB < maxA;
}

/**
 * Resolves overlap between a movable circle (cx, cz, cRadius) and a Y-rotated oriented box
 * centered at (boxCx, boxCz) with Three.js Y-rotation `boxYaw`, half-extents (halfW, halfD),
 * and optional corner rounding `cornerRadius`. Zero heap allocations.
 */
export function resolveCircleObbPush(
  cx: number,
  cz: number,
  cRadius: number,
  boxCx: number,
  boxCz: number,
  boxYaw: number,
  halfW: number,
  halfD: number,
  cornerRadius: number,
  out: CirclePushScratch
): boolean {
  const dx = cx - boxCx;
  const dz = cz - boxCz;
  // Fast bounding-circle rejection before trig
  const maxReach = cRadius + Math.hypot(halfW, halfD);
  if (dx * dx + dz * dz >= maxReach * maxReach) {
    out.x = cx;
    out.z = cz;
    out.hit = false;
    out.nx = 0;
    out.nz = 0;
    return false;
  }

  const cosY = Math.cos(boxYaw);
  const sinY = Math.sin(boxYaw);
  // Inverse Three.js Ry(boxYaw): world -> local
  const localX = dx * cosY - dz * sinY;
  const localZ = dx * sinY + dz * cosY;

  const hit = resolveCircleRoundedAabbPush(
    localX,
    localZ,
    cRadius,
    -halfW,
    -halfD,
    halfW,
    halfD,
    cornerRadius,
    out
  );
  if (!hit) {
    out.x = cx;
    out.z = cz;
    return false;
  }

  // Forward Three.js Ry(boxYaw): local -> world
  const rx = out.x;
  const rz = out.z;
  const rnx = out.nx;
  const rnz = out.nz;
  out.x = boxCx + rx * cosY + rz * sinY;
  out.z = boxCz - rx * sinY + rz * cosY;
  out.nx = rnx * cosY + rnz * sinY;
  out.nz = -rnx * sinY + rnz * cosY;
  return true;
}

/**
 * Resolves overlap between a movable circle (cx, cz, cRadius) and a 2D tapered capsule
 * spanning segment (ax, az) -> (bx, bz) with radii `radiusA` at A and `radiusB` at B.
 * Zero heap allocations.
 */
export function resolveCircleCapsulePush(
  cx: number,
  cz: number,
  cRadius: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  radiusA: number,
  radiusB: number,
  out: CirclePushScratch
): boolean {
  const segX = bx - ax;
  const segZ = bz - az;
  const lenSq = segX * segX + segZ * segZ;
  let t = 0;
  if (lenSq > 1e-8) {
    t = ((cx - ax) * segX + (cz - az) * segZ) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const px = ax + segX * t;
  const pz = az + segZ * t;
  const capRadius = radiusA + (radiusB - radiusA) * t;
  return resolveCircleCirclePush(cx, cz, cRadius, px, pz, capRadius, out);
}

/**
 * Electric power poles that the Capybara can smoothly squeeze/weave past without getting hung up.
 */
export function isCapytorioWeavablePoleVariant(variantItemId?: string): boolean {
  return (
    variantItemId === 'small_electric_pole' ||
    variantItemId === 'medium_electric_pole' ||
    variantItemId === 'big_electric_pole' ||
    variantItemId === 'substation'
  );
}

/**
 * Pipeline tiles that the Capybara vaults over with a jumping animation instead of colliding or clipping.
 */
export function isCapytorioJumpablePipeVariant(variantItemId?: string): boolean {
  return variantItemId === 'pipe' || variantItemId === 'pipe_to_ground';
}

/**
 * Ground-level copper heat pipe conduits that the Capybara walks over (and hops/avoids when hot).
 */
export function isCapytorioHeatPipeVariant(variantItemId?: string): boolean {
  return variantItemId === 'heat_pipe';
}

export function isCapytorioWalkableRailVariant(variantItemId?: string): boolean {
  return (
    variantItemId === 'rail' ||
    variantItemId === 'rail_signal' ||
    variantItemId === 'rail_chain_signal'
  );
}

/**
 * Transport belts, splitters, underground belts (tunnel riding), electric power poles (weaving),
 * surface/underground pipes (vault-jumping), ground-level heat pipes (thermal foot-hopping), and
 * rail tracks/signals stay non-blocking so movement feels fluid; all other buildings remain solid.
 */
export function isCapytorioMachineSolid(machineType: string, variantItemId?: string): boolean {
  if (machineType === 'belt' || machineType === 'splitter' || machineType === 'tunnel') {
    return false;
  }
  if (
    variantItemId === 'land_mine' ||
    isCapytorioWeavablePoleVariant(variantItemId) ||
    isCapytorioJumpablePipeVariant(variantItemId) ||
    isCapytorioHeatPipeVariant(variantItemId) ||
    isCapytorioWalkableRailVariant(variantItemId)
  ) {
    return false;
  }
  return true;
}

export interface PoleWeavePoseScratch {
  offsetX: number;
  offsetZ: number;
  rollRad: number;
}

/**
 * Computes a smooth lateral weaving sidestep + playful torso roll when the Capybara squeezes past
 * an electric pole post, writing directly into `out` (zero allocations).
 */
export function computePoleWeavePose(
  heroX: number,
  heroZ: number,
  poleX: number,
  poleZ: number,
  heroYaw: number,
  out: PoleWeavePoseScratch,
  weaveRadius: number = 1.35,
  maxSideOffset: number = 0.62,
  maxRollRad: number = 0.28
): boolean {
  const dx = heroX - poleX;
  const dz = heroZ - poleZ;
  const dist = Math.hypot(dx, dz);
  if (dist >= weaveRadius) {
    out.offsetX = 0;
    out.offsetZ = 0;
    out.rollRad = 0;
    return false;
  }

  // Hero forward & right unit vectors from Three.js Y-rotation (`sin(yaw), cos(yaw)`)
  const fwdX = Math.sin(heroYaw);
  const fwdZ = Math.cos(heroYaw);
  const rightX = fwdZ;
  const rightZ = -fwdX;

  // Choose weave side matching whichever side of the pole the Capybara is slightly favoring (default +right)
  const lateralDot = dx * rightX + dz * rightZ;
  const sideSign = lateralDot < -0.02 ? -1 : 1;

  // Smooth C1 bell curve: 0 at weaveRadius, peaks at dist === 0 right beside the post
  const u = 1 - dist / weaveRadius;
  const smooth = u * u * (3 - 2 * u);
  const sideMag = smooth * maxSideOffset * sideSign;

  out.offsetX = rightX * sideMag;
  out.offsetZ = rightZ * sideMag;
  out.rollRad = -sideSign * smooth * maxRollRad;
  return true;
}

export interface PipeVaultHopScratch {
  heightY: number;
  pitchRad: number;
}

/**
 * Evaluates a parabolic vault-jump arc over a pipeline (`progress01` in `[0, 1]`),
 * writing vertical clearance height and nose pitch directly into `out`.
 */
export function evaluatePipeVaultHop(
  progress01: number,
  out: PipeVaultHopScratch,
  peakHeight: number = 1.08,
  maxPitchRad: number = 0.36
): void {
  const t = progress01 < 0 ? 0 : progress01 > 1 ? 1 : progress01;
  out.heightY = 4 * t * (1 - t) * peakHeight;
  // Nose pitches up smoothly on takeoff, levels at apex, dips slightly on landing
  out.pitchRad = (t - 0.5) * 2 * maxPitchRad * (4 * t * (1 - t));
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
export const SMART_DRAG_RELATIVE_DEADZONE_M = 0.65;

export interface SmartDragHeroFollowScratch {
  moveDx: number;
  moveDz: number;
  yaw: number;
  shouldWalk: boolean;
  detouring: boolean;
}

export function createSmartDragHeroFollowScratch(): SmartDragHeroFollowScratch {
  return { moveDx: 0, moveDz: 0, yaw: 0, shouldWalk: false, detouring: false };
}

const OBSTACLE_STEER_ANGLES_RAD: readonly number[] = [
  0.55,
  -0.55,
  1.05,
  -1.05,
  1.55,
  -1.55,
  2.1,
  -2.1,
];

/**
 * Computes a zero-allocation per-frame walk step for the hero Capybara to keep up
 * while the player smart-drags poles, pipes, or belts.
 *
 * Preserves the player's starting relative offset `(relativeOffsetX, relativeOffsetZ)` from
 * the drag cursor (`target = cursor + relativeOffset`) so the Capybara trots strictly parallel
 * beside the items being placed without pulling closer or shifting the camera off a straight line.
 * When `isBlockedAtLocal` reports a solid machine or water obstacle ahead, smoothly steers around
 * it without stalling or interrupting the drag.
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
  relativeOffsetX: number = 0,
  relativeOffsetZ: number = 0,
  isBlockedAtLocal?: (localX: number, localZ: number) => boolean
): SmartDragHeroFollowScratch {
  out.moveDx = 0;
  out.moveDz = 0;
  out.shouldWalk = false;
  out.detouring = false;
  if (!Number.isFinite(dt) || dt <= 0 || baseWalkSpeed <= 0) {
    return out;
  }

  const targetX = cursorLocalX + relativeOffsetX;
  const targetZ = cursorLocalZ + relativeOffsetZ;

  const dx = targetX - heroLocalX;
  const dz = targetZ - heroLocalZ;
  const dist = Math.hypot(dx, dz);
  const hasRelativeOffset = Math.hypot(relativeOffsetX, relativeOffsetZ) > 0.25;
  const deadzone = hasRelativeOffset
    ? SMART_DRAG_RELATIVE_DEADZONE_M
    : SMART_DRAG_FOLLOW_DEADZONE_M;

  if (dist <= deadzone || dist <= 1e-4) {
    return out;
  }

  const edgeMag = Math.min(1, Math.max(Math.abs(pointerNdcX), Math.abs(pointerNdcY)));
  const edgeBoost = edgeMag > 0.5 ? Math.min(1, (edgeMag - 0.5) / 0.35) : 0;
  const distRamp = Math.min(1, (dist - deadzone) / 5.0);
  const speed = baseWalkSpeed * (0.75 + 0.55 * distRamp + 0.55 * edgeBoost);

  const remaining = Math.max(0, dist - deadzone * 0.7);
  const stepDist = Math.min(remaining, speed * dt);
  if (stepDist <= 1e-4) {
    return out;
  }

  let dirX = dx / dist;
  let dirZ = dz / dist;

  // Obstacle auto-pathing: probe ahead along desired direction and smoothly steer around solid buildings / water
  if (isBlockedAtLocal) {
    const probeNear = Math.max(1.15, stepDist * 1.4);
    const probeFar = Math.max(2.1, stepDist * 2.5);
    const directBlocked =
      isBlockedAtLocal(heroLocalX + dirX * probeNear, heroLocalZ + dirZ * probeNear) ||
      isBlockedAtLocal(heroLocalX + dirX * probeFar, heroLocalZ + dirZ * probeFar);

    if (directBlocked) {
      let chosenX = 0;
      let chosenZ = 0;
      let foundClear = false;
      for (let i = 0; i < OBSTACLE_STEER_ANGLES_RAD.length; i++) {
        const ang = OBSTACLE_STEER_ANGLES_RAD[i];
        const cosA = Math.cos(ang);
        const sinA = Math.sin(ang);
        const candX = dirX * cosA - dirZ * sinA;
        const candZ = dirX * sinA + dirZ * cosA;
        if (
          !isBlockedAtLocal(heroLocalX + candX * probeNear, heroLocalZ + candZ * probeNear) &&
          !isBlockedAtLocal(heroLocalX + candX * probeFar, heroLocalZ + candZ * probeFar)
        ) {
          chosenX = candX;
          chosenZ = candZ;
          foundClear = true;
          break;
        }
      }
      if (foundClear) {
        dirX = chosenX;
        dirZ = chosenZ;
        out.detouring = true;
      } else {
        // Completely boxed in — stay calm without vibrating against obstacle
        return out;
      }
    }
  }

  out.moveDx = dirX * stepDist;
  out.moveDz = dirZ * stepDist;
  out.yaw = Math.atan2(dirX, dirZ);
  out.shouldWalk = true;
  return out;
}

export type WaterSwimPhase =
  | 'dry'
  | 'entering_jump'
  | 'swimming'
  | 'exiting_jump'
  | 'shaking_off';

export const WATER_SWIM_ENTER_DURATION_S = 0.38;
export const WATER_SWIM_EXIT_DURATION_S = 0.34;
export const WATER_SWIM_SHAKE_DURATION_S = 0.72;
/** Submersion offset (at scale 1.0) so full torso sits below water while head, eyes & ears poke cleanly out. */
export const WATER_SWIM_HEAD_ONLY_SUBMERSION_M = -1.16;
export const WATER_SWIM_BASE_PITCH_RAD = -0.22;

export interface WaterSwimState {
  phase: WaterSwimPhase;
  phaseTimer: number;
  swimClock: number;
  plopEmitted: boolean;
  wakeTimer: number;
  shakeBurstCount: number;
  /** Output pose applied to heroCapy (zero allocations) */
  offsetY: number;
  pitchRad: number;
  rollRad: number;
  headRollRad: number;
  headPitchRad: number;
  earFlapRad: number;
  squashY: number;
  /** One-shot per-frame events fired on this tick */
  eventEnterJump: boolean;
  eventPlopSplash: boolean;
  eventWakeSplash: boolean;
  eventExitJump: boolean;
  eventShakeStart: boolean;
  eventShakeDroplets: boolean;
}

export function createWaterSwimState(): WaterSwimState {
  return {
    phase: 'dry',
    phaseTimer: 0,
    swimClock: 0,
    plopEmitted: false,
    wakeTimer: 0,
    shakeBurstCount: 0,
    offsetY: 0,
    pitchRad: 0,
    rollRad: 0,
    headRollRad: 0,
    headPitchRad: 0,
    earFlapRad: 0,
    squashY: 1,
    eventEnterJump: false,
    eventPlopSplash: false,
    eventWakeSplash: false,
    eventExitJump: false,
    eventShakeStart: false,
    eventShakeDroplets: false,
  };
}

export function resetWaterSwimState(state: WaterSwimState): void {
  state.phase = 'dry';
  state.phaseTimer = 0;
  state.swimClock = 0;
  state.plopEmitted = false;
  state.wakeTimer = 0;
  state.shakeBurstCount = 0;
  state.offsetY = 0;
  state.pitchRad = 0;
  state.rollRad = 0;
  state.headRollRad = 0;
  state.headPitchRad = 0;
  state.earFlapRad = 0;
  state.squashY = 1;
  state.eventEnterJump = false;
  state.eventPlopSplash = false;
  state.eventWakeSplash = false;
  state.eventExitJump = false;
  state.eventShakeStart = false;
  state.eventShakeDroplets = false;
}

function smoothstep01(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

/**
 * Advances the zero-allocation Capybara water-swimming state machine:
 * 1. `entering_jump`: joyful leap into water with nose-first dive and mid-air plop splashdown.
 * 2. `swimming`: head-only buoyancy (torso submerged, snout/eyes/ears peeking above water) with wake ripples.
 * 3. `exiting_jump`: parabolic leap out of water onto dry land with exit splash.
 * 4. `shaking_off`: vigorous wet-dog torso/head/ear fur shake flinging radial water droplets.
 */
export function stepWaterSwimAnimation(
  state: WaterSwimState,
  inWater: boolean,
  isMoving: boolean,
  dt: number,
  waterSurfaceOffsetY: number = -0.2,
  heroScale: number = 1.0
): WaterSwimState {
  state.eventEnterJump = false;
  state.eventPlopSplash = false;
  state.eventWakeSplash = false;
  state.eventExitJump = false;
  state.eventShakeStart = false;
  state.eventShakeDroplets = false;

  const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
  const scale = Number.isFinite(heroScale) && heroScale > 0.25 ? heroScale : 1.0;
  const submergedOffsetY =
    waterSurfaceOffsetY + WATER_SWIM_HEAD_ONLY_SUBMERSION_M * scale;

  // Transitions triggered by water entry/exit
  if (state.phase === 'dry') {
    if (inWater) {
      state.phase = 'entering_jump';
      state.phaseTimer = 0;
      state.plopEmitted = false;
      state.eventEnterJump = true;
    } else {
      state.offsetY = 0;
      state.pitchRad = 0;
      state.rollRad = 0;
      state.headRollRad = 0;
      state.headPitchRad = 0;
      state.earFlapRad = 0;
      state.squashY = 1;
      return state;
    }
  } else if (state.phase === 'shaking_off' && inWater) {
    state.phase = 'entering_jump';
    state.phaseTimer = 0;
    state.plopEmitted = false;
    state.eventEnterJump = true;
  } else if (state.phase === 'swimming' && !inWater) {
    state.phase = 'exiting_jump';
    state.phaseTimer = 0;
    state.eventExitJump = true;
  }

  state.phaseTimer += safeDt;

  if (state.phase === 'entering_jump') {
    const t = Math.min(1, state.phaseTimer / WATER_SWIM_ENTER_DURATION_S);
    const jumpArc = t < 0.56 ? Math.sin((t / 0.56) * Math.PI) * 0.92 * scale : 0;
    const plunge = t < 0.40 ? 0 : smoothstep01((t - 0.40) / 0.60);
    state.offsetY = jumpArc + submergedOffsetY * plunge;

    if (t < 0.40) {
      state.pitchRad = -0.38 * Math.sin((t / 0.40) * Math.PI);
    } else if (t < 0.80) {
      state.pitchRad = 0.42 * Math.sin(((t - 0.40) / 0.40) * Math.PI);
    } else {
      const settleT = smoothstep01((t - 0.80) / 0.20);
      state.pitchRad = WATER_SWIM_BASE_PITCH_RAD * settleT;
    }

    state.rollRad = 0;
    state.headRollRad = 0;
    state.headPitchRad = t > 0.72 ? -0.10 * smoothstep01((t - 0.72) / 0.28) : 0;
    state.earFlapRad = 0;
    state.squashY =
      t >= 0.58
        ? 1 - Math.sin(((t - 0.58) / 0.42) * Math.PI) * 0.16
        : 1 + Math.sin((t / 0.58) * Math.PI) * 0.09;

    if (!state.plopEmitted && t >= 0.56) {
      state.plopEmitted = true;
      state.eventPlopSplash = true;
    }

    if (state.phaseTimer >= WATER_SWIM_ENTER_DURATION_S) {
      if (!inWater) {
        state.phase = 'exiting_jump';
        state.phaseTimer = 0;
        state.eventExitJump = true;
      } else {
        state.phase = 'swimming';
        state.phaseTimer = 0;
        state.swimClock = 0;
        state.wakeTimer = 0;
      }
    }
    return state;
  }

  if (state.phase === 'swimming') {
    state.swimClock += safeDt * (isMoving ? 1.35 : 0.85);
    const settleBounce =
      state.phaseTimer < 0.42
        ? Math.sin((state.phaseTimer / 0.42) * Math.PI) *
          0.11 *
          scale *
          (1 - state.phaseTimer / 0.42)
        : 0;
    const bob = Math.sin(state.swimClock * 3.6) * 0.045 * scale;
    state.offsetY = submergedOffsetY + bob + settleBounce;
    state.pitchRad = WATER_SWIM_BASE_PITCH_RAD + Math.sin(state.swimClock * 3.6 - 0.4) * 0.04;
    state.headPitchRad = -0.10 + Math.sin(state.swimClock * 3.6) * 0.03;
    state.rollRad = isMoving
      ? Math.sin(state.swimClock * 5.0) * 0.07
      : Math.sin(state.swimClock * 2.2) * 0.025;
    state.headRollRad = -state.rollRad * 0.65;
    state.earFlapRad = Math.sin(state.swimClock * 3.6) * 0.06;
    state.squashY = 1;

    if (isMoving) {
      state.wakeTimer += safeDt;
      if (state.wakeTimer >= 0.24) {
        state.wakeTimer -= 0.24;
        state.eventWakeSplash = true;
      }
    } else {
      state.wakeTimer = 0;
    }
    return state;
  }

  if (state.phase === 'exiting_jump') {
    const t = Math.min(1, state.phaseTimer / WATER_SWIM_EXIT_DURATION_S);
    const rise = smoothstep01(t);
    const arc = Math.sin(t * Math.PI) * 0.96 * scale;
    state.offsetY = submergedOffsetY * (1 - rise) + arc;

    if (t < 0.55) {
      state.pitchRad = -0.46 * Math.sin((t / 0.55) * Math.PI);
    } else {
      state.pitchRad = 0.16 * Math.sin(((t - 0.55) / 0.45) * Math.PI);
    }
    state.rollRad = 0;
    state.headRollRad = 0;
    state.headPitchRad = 0;
    state.earFlapRad = -0.18 * Math.sin(t * Math.PI);
    state.squashY =
      t < 0.75
        ? 1 + Math.sin((t / 0.75) * Math.PI) * 0.10
        : 1 - Math.sin(((t - 0.75) / 0.25) * Math.PI) * 0.10;

    if (state.phaseTimer >= WATER_SWIM_EXIT_DURATION_S) {
      if (inWater) {
        state.phase = 'entering_jump';
        state.phaseTimer = 0;
        state.plopEmitted = false;
        state.eventEnterJump = true;
      } else {
        state.phase = 'shaking_off';
        state.phaseTimer = 0;
        state.shakeBurstCount = 0;
        state.eventShakeStart = true;
      }
    }
    return state;
  }

  // shaking_off: subtle axial wet-dog body roll flinging fine radial water droplets (no head sway)
  const t = Math.min(1, state.phaseTimer / WATER_SWIM_SHAKE_DURATION_S);
  const env = t < 0.16 ? t / 0.16 : t > 0.70 ? (1 - t) / 0.30 : 1.0;
  const omega = t * Math.PI * 2 * 5.5;

  state.rollRad = Math.sin(omega) * env * 0.22;
  state.headRollRad = 0;
  state.headPitchRad = 0;
  state.earFlapRad = Math.sin(omega - 0.9) * env * 0.32;
  state.pitchRad = 0.03 * env;
  state.offsetY = 0;
  state.squashY = 1 - 0.025 * env;

  const expectedBursts = t >= 0.08 ? Math.min(5, Math.floor(((t - 0.06) / 0.76) * 5) + 1) : 0;
  if (expectedBursts > state.shakeBurstCount) {
    state.shakeBurstCount = expectedBursts;
    state.eventShakeDroplets = true;
  }

  if (state.phaseTimer >= WATER_SWIM_SHAKE_DURATION_S) {
    resetWaterSwimState(state);
  }
  return state;
}

export interface UndergroundBeltTransitState {
  active: boolean;
  entryId: number;
  exitId: number;
  entryGx: number;
  entryGz: number;
  exitGx: number;
  exitGz: number;
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  dir: 0 | 1 | 2 | 3;
  speedMetersPerSec: number;
  totalDistM: number;
  traveledM: number;
  elapsedSec: number;
  maxDurationSec: number;
  localX: number;
  localZ: number;
  offsetY: number;
  pitchRad: number;
  hiddenUnderground: boolean;
  justExited: boolean;
  justAborted: boolean;
}

export function createUndergroundBeltTransitState(): UndergroundBeltTransitState {
  return {
    active: false,
    entryId: -1,
    exitId: -1,
    entryGx: 0,
    entryGz: 0,
    exitGx: 0,
    exitGz: 0,
    startX: 0,
    startZ: 0,
    endX: 0,
    endZ: 0,
    dir: 0,
    speedMetersPerSec: 3.75,
    totalDistM: 0,
    traveledM: 0,
    elapsedSec: 0,
    maxDurationSec: 4,
    localX: 0,
    localZ: 0,
    offsetY: 0,
    pitchRad: 0,
    hiddenUnderground: false,
    justExited: false,
    justAborted: false,
  };
}

export function resetUndergroundBeltTransitState(state: UndergroundBeltTransitState): void {
  state.active = false;
  state.entryId = -1;
  state.exitId = -1;
  state.traveledM = 0;
  state.elapsedSec = 0;
  state.offsetY = 0;
  state.pitchRad = 0;
  state.hiddenUnderground = false;
  state.justExited = false;
  state.justAborted = false;
}

/**
 * Starts a smooth, item-speed underground belt transit from entry hood to exit hood.
 */
export function beginUndergroundBeltTransit(
  state: UndergroundBeltTransitState,
  entryId: number,
  exitId: number,
  entryGx: number,
  entryGz: number,
  exitGx: number,
  exitGz: number,
  startX: number,
  startZ: number,
  endX: number,
  endZ: number,
  dir: 0 | 1 | 2 | 3,
  speedMetersPerSec: number
): boolean {
  const dist = Math.hypot(endX - startX, endZ - startZ);
  const safeSpeed = Number.isFinite(speedMetersPerSec) && speedMetersPerSec > 0.5 ? speedMetersPerSec : 3.75;
  if (!Number.isFinite(dist) || dist < 0.25) {
    resetUndergroundBeltTransitState(state);
    return false;
  }
  state.active = true;
  state.entryId = entryId;
  state.exitId = exitId;
  state.entryGx = entryGx;
  state.entryGz = entryGz;
  state.exitGx = exitGx;
  state.exitGz = exitGz;
  state.startX = startX;
  state.startZ = startZ;
  state.endX = endX;
  state.endZ = endZ;
  state.dir = dir;
  state.speedMetersPerSec = safeSpeed;
  state.totalDistM = dist;
  state.traveledM = 0;
  state.elapsedSec = 0;
  // Hard timeout ceiling prevents ever getting trapped underground under lag/edge conditions
  state.maxDurationSec = Math.max(0.6, dist / safeSpeed + 0.75);
  state.localX = startX;
  state.localZ = startZ;
  state.offsetY = 0;
  state.pitchRad = 0;
  state.hiddenUnderground = false;
  state.justExited = false;
  state.justAborted = false;
  return true;
}

/**
 * Minimum idle duration (seconds) the Capybara must sit passively on a moving belt/entry hood
 * with zero movement input before being dragged into an underground belt.
 */
export const CAPYTORIO_UNDERGROUND_IDLE_DRAG_MIN_SEC = 0.08;

/**
 * Returns true only when the Capybara is grounded, sitting idle (no walk/dash/jump input),
 * not belt-immune, and actively being dragged by a belt into an underground belt entrance.
 */
export function shouldHeroEnterUndergroundBelt(
  isGrounded: boolean,
  hasActiveMoveInput: boolean,
  isBeltImmune: boolean,
  beltDragSpeedMps: number,
  idleBeltDragSec: number
): boolean {
  if (!isGrounded || hasActiveMoveInput || isBeltImmune) return false;
  if (!Number.isFinite(beltDragSpeedMps) || beltDragSpeedMps <= 0.05) return false;
  if (!Number.isFinite(idleBeltDragSec) || idleBeltDragSec < CAPYTORIO_UNDERGROUND_IDLE_DRAG_MIN_SEC) {
    return false;
  }
  return true;
}

/**
 * Advances underground belt transit at exact belt item speed.
 * Immediately aborts cleanly to surface (`justAborted = true`) if `exitStillValid` becomes false
 * (e.g. exit tunnel was deconstructed or rotated) or `forceEject` is requested.
 * When `exitImmediately` is true (e.g. player attempts to move while underground) and `exitStillValid`
 * is true, immediately emerges the player from the exit belt (`justExited = true` at `(endX, endZ)`).
 */
export function stepUndergroundBeltTransit(
  state: UndergroundBeltTransitState,
  dt: number,
  exitStillValid: boolean,
  forceEject: boolean = false,
  exitImmediately: boolean = false
): UndergroundBeltTransitState {
  state.justExited = false;
  state.justAborted = false;
  if (!state.active) {
    state.offsetY = 0;
    state.pitchRad = 0;
    state.hiddenUnderground = false;
    return state;
  }

  if (!exitStillValid || forceEject) {
    state.active = false;
    state.offsetY = 0;
    state.pitchRad = 0;
    state.hiddenUnderground = false;
    state.justAborted = true;
    return state;
  }

  if (exitImmediately) {
    state.traveledM = state.totalDistM;
    state.localX = state.endX;
    state.localZ = state.endZ;
    state.active = false;
    state.offsetY = 0;
    state.pitchRad = 0;
    state.hiddenUnderground = false;
    state.justExited = true;
    return state;
  }

  const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
  state.elapsedSec += safeDt;
  state.traveledM += state.speedMetersPerSec * safeDt;

  const p = state.totalDistM > 1e-4 ? Math.min(1, state.traveledM / state.totalDistM) : 1;
  state.localX = state.startX + (state.endX - state.startX) * p;
  state.localZ = state.startZ + (state.endZ - state.startZ) * p;

  if (p >= 1 || state.elapsedSec >= state.maxDurationSec) {
    state.localX = state.endX;
    state.localZ = state.endZ;
    state.active = false;
    state.offsetY = 0;
    state.pitchRad = 0;
    state.hiddenUnderground = false;
    state.justExited = true;
    return state;
  }

  // Entrance dive finishes strictly inside the open entry hood (<= 0.95m) with steep nose-down plunge
  // so the Capybara's head disappears cleanly down the ramp and never pokes through the ground behind the hood.
  const enterDistM = Math.min(0.95, state.totalDistM * 0.22);
  const exitDistM = Math.min(1.65, state.totalDistM * 0.22);
  const remainingM = Math.max(0, state.totalDistM - state.traveledM);

  if (state.traveledM < enterDistM && enterDistM > 1e-4) {
    const enterT = state.traveledM / enterDistM;
    state.offsetY = -smoothstep01(enterT) * 1.85;
    state.pitchRad = 0.58 * Math.sin(Math.min(1, enterT * 1.15) * Math.PI * 0.65);
    state.hiddenUnderground = enterT >= 0.85;
  } else if (remainingM < exitDistM && exitDistM > 1e-4) {
    const exitT = 1 - remainingM / exitDistM;
    state.offsetY = -(1 - smoothstep01(exitT)) * 1.45;
    state.pitchRad = -0.36 * Math.sin(exitT * Math.PI);
    state.hiddenUnderground = false;
  } else {
    state.offsetY = -1.85;
    state.pitchRad = 0;
    state.hiddenUnderground = true;
  }

  return state;
}

/** Seconds the Capybara must stand idle in front of an idle inserter before getting playfully relocated. */
export const CAPYTORIO_INSERTER_IDLE_GRAB_DELAY_SEC = 5.0;

export type InserterHeroPickupPhase = 'idle' | 'reaching' | 'carrying' | 'returning';

export interface InserterHeroPickupState {
  active: boolean;
  holdingHero: boolean;
  phase: InserterHeroPickupPhase;
  inserterId: number;
  inserterGx: number;
  inserterGz: number;
  inserterDir: 0 | 1 | 2 | 3;
  reachTiles: 1 | 2;
  inserterOriginX: number;
  inserterOriginZ: number;
  pickupLocalX: number;
  pickupLocalZ: number;
  dropLocalX: number;
  dropLocalZ: number;
  dropWorldX: number;
  dropWorldZ: number;
  returnStartLocalX: number;
  returnStartLocalY: number;
  returnStartLocalZ: number;
  startHeroX: number;
  startHeroZ: number;
  startHeroYaw: number;
  speedMult: number;
  phaseProgress: number;
  elapsedSec: number;
  maxDurationSec: number;
  /** Inserter-local wrist target (-Z = forward, +X = right) driving CapytorioMeshBuilder IK 1:1. */
  armLocalX: number;
  armLocalY: number;
  armLocalZ: number;
  jawClamped: boolean;
  /** Capytorio local hero position and playful dangling pose while lifted by the inserter. */
  heroLocalX: number;
  heroLocalZ: number;
  heroOffsetY: number;
  heroYaw: number;
  heroPitchRad: number;
  heroRollRad: number;
  heroHeadPitchRad: number;
  heroEarFlapRad: number;
  justGrabbed: boolean;
  justDropped: boolean;
  justAborted: boolean;
}

export function createInserterHeroPickupState(): InserterHeroPickupState {
  return {
    active: false,
    holdingHero: false,
    phase: 'idle',
    inserterId: -1,
    inserterGx: 0,
    inserterGz: 0,
    inserterDir: 0,
    reachTiles: 1,
    inserterOriginX: 0,
    inserterOriginZ: 0,
    pickupLocalX: 0,
    pickupLocalZ: 1.45,
    dropLocalX: 0,
    dropLocalZ: -1.8,
    dropWorldX: 0,
    dropWorldZ: 0,
    returnStartLocalX: 0,
    returnStartLocalY: 0.96,
    returnStartLocalZ: 1.45,
    startHeroX: 0,
    startHeroZ: 0,
    startHeroYaw: 0,
    speedMult: 1,
    phaseProgress: 0,
    elapsedSec: 0,
    maxDurationSec: 2.8,
    armLocalX: 0,
    armLocalY: 0.96,
    armLocalZ: 1.45,
    jawClamped: false,
    heroLocalX: 0,
    heroLocalZ: 0,
    heroOffsetY: 0,
    heroYaw: 0,
    heroPitchRad: 0,
    heroRollRad: 0,
    heroHeadPitchRad: 0,
    heroEarFlapRad: 0,
    justGrabbed: false,
    justDropped: false,
    justAborted: false,
  };
}

export function resetInserterHeroPickupState(
  state: InserterHeroPickupState
): InserterHeroPickupState {
  state.active = false;
  state.holdingHero = false;
  state.phase = 'idle';
  state.inserterId = -1;
  state.phaseProgress = 0;
  state.elapsedSec = 0;
  state.jawClamped = false;
  state.heroOffsetY = 0;
  state.heroPitchRad = 0;
  state.heroRollRad = 0;
  state.heroHeadPitchRad = 0;
  state.heroEarFlapRad = 0;
  state.justGrabbed = false;
  state.justDropped = false;
  state.justAborted = false;
  return state;
}

function inserterDirAxes(dir: 0 | 1 | 2 | 3): {
  fwdDx: number;
  fwdDz: number;
  rightDx: number;
  rightDz: number;
} {
  const fwdDx = dir === 1 ? 1 : dir === 3 ? -1 : 0;
  const fwdDz = dir === 2 ? 1 : dir === 0 ? -1 : 0;
  return { fwdDx, fwdDz, rightDx: -fwdDz, rightDz: fwdDx };
}

function shortestSignedAngleDelta(aStart: number, aEnd: number): number {
  let da = aEnd - aStart;
  while (da > Math.PI) da -= Math.PI * 2;
  while (da < -Math.PI) da += Math.PI * 2;
  // Break exact 180-degree ties deterministically clockwise so the swing never flips direction
  if (Math.abs(Math.abs(da) - Math.PI) < 1e-4) {
    da = Math.PI;
  }
  return da;
}

/**
 * Starts a playful idle-inserter pickup sequence that lifts the Capybara from
 * `(startHeroX, startHeroZ)` and sets it down onto empty ground `(dropWorldX, dropWorldZ)`.
 */
export function beginInserterHeroPickup(
  state: InserterHeroPickupState,
  inserterId: number,
  inserterGx: number,
  inserterGz: number,
  inserterDir: 0 | 1 | 2 | 3,
  reachTiles: 1 | 2,
  inserterOriginX: number,
  inserterOriginZ: number,
  startHeroX: number,
  startHeroZ: number,
  startHeroYaw: number,
  dropWorldX: number,
  dropWorldZ: number,
  tierMult: number = 1.0
): boolean {
  if (
    !Number.isFinite(inserterOriginX) ||
    !Number.isFinite(inserterOriginZ) ||
    !Number.isFinite(startHeroX) ||
    !Number.isFinite(startHeroZ) ||
    !Number.isFinite(dropWorldX) ||
    !Number.isFinite(dropWorldZ)
  ) {
    return false;
  }
  const travelDist = Math.hypot(dropWorldX - startHeroX, dropWorldZ - startHeroZ);
  if (travelDist < 0.5) return false;

  const { fwdDx, fwdDz, rightDx, rightDz } = inserterDirAxes(inserterDir);
  const pDx = startHeroX - inserterOriginX;
  const pDz = startHeroZ - inserterOriginZ;
  const dDx = dropWorldX - inserterOriginX;
  const dDz = dropWorldZ - inserterOriginZ;

  const reachScale = reachTiles === 2 ? 1.66 : 1.0;
  const idleDist = 1.45 * reachScale;
  const idleHoverY = 0.96 + (reachScale - 1.0) * 0.45;
  const clampedSpeed = Number.isFinite(tierMult)
    ? Math.max(0.85, Math.min(1.55, 0.85 + (tierMult - 1.0) * 0.35))
    : 1.0;

  state.active = true;
  state.holdingHero = false;
  state.phase = 'reaching';
  state.inserterId = inserterId;
  state.inserterGx = inserterGx;
  state.inserterGz = inserterGz;
  state.inserterDir = inserterDir;
  state.reachTiles = reachTiles;
  state.inserterOriginX = inserterOriginX;
  state.inserterOriginZ = inserterOriginZ;
  state.pickupLocalX = rightDx * pDx + rightDz * pDz;
  state.pickupLocalZ = -(fwdDx * pDx + fwdDz * pDz);
  state.dropLocalX = rightDx * dDx + rightDz * dDz;
  state.dropLocalZ = -(fwdDx * dDx + fwdDz * dDz);
  state.dropWorldX = dropWorldX;
  state.dropWorldZ = dropWorldZ;
  state.returnStartLocalX = state.dropLocalX;
  state.returnStartLocalY = 1.1;
  state.returnStartLocalZ = state.dropLocalZ;
  state.startHeroX = startHeroX;
  state.startHeroZ = startHeroZ;
  state.startHeroYaw = startHeroYaw;
  state.speedMult = clampedSpeed;
  state.phaseProgress = 0;
  state.elapsedSec = 0;
  state.maxDurationSec = 3.0;
  state.armLocalX = 0;
  state.armLocalY = idleHoverY;
  state.armLocalZ = idleDist;
  state.jawClamped = false;
  state.heroLocalX = startHeroX;
  state.heroLocalZ = startHeroZ;
  state.heroOffsetY = 0;
  state.heroYaw = startHeroYaw;
  state.heroPitchRad = 0;
  state.heroRollRad = 0;
  state.heroHeadPitchRad = 0;
  state.heroEarFlapRad = 0;
  state.justGrabbed = false;
  state.justDropped = false;
  state.justAborted = false;
  return true;
}

/**
 * Advances the playful idle-inserter pickup sequence (`reaching -> carrying -> returning`).
 * Player input or missing/unpowered inserter immediately cancels cleanly without trapping the hero.
 */
export function stepInserterHeroPickup(
  state: InserterHeroPickupState,
  dt: number,
  inserterStillValid: boolean,
  cancelRequested: boolean = false
): InserterHeroPickupState {
  state.justGrabbed = false;
  state.justDropped = false;
  state.justAborted = false;

  if (!state.active) {
    state.holdingHero = false;
    state.phase = 'idle';
    state.jawClamped = false;
    state.heroOffsetY = 0;
    state.heroPitchRad = 0;
    state.heroRollRad = 0;
    state.heroHeadPitchRad = 0;
    state.heroEarFlapRad = 0;
    return state;
  }

  if (!inserterStillValid) {
    const wasHolding = state.holdingHero;
    resetInserterHeroPickupState(state);
    state.justAborted = wasHolding;
    return state;
  }

  const reachScale = state.reachTiles === 2 ? 1.66 : 1.0;
  const idleDist = 1.45 * reachScale;
  const idleHoverY = 0.96 + (reachScale - 1.0) * 0.45;
  const grabWristY = 1.1;

  if (cancelRequested) {
    if (state.phase === 'carrying') {
      resetInserterHeroPickupState(state);
      state.justAborted = true;
      return state;
    }
    if (state.phase === 'reaching') {
      state.returnStartLocalX = state.armLocalX;
      state.returnStartLocalY = state.armLocalY;
      state.returnStartLocalZ = state.armLocalZ;
      state.phase = 'returning';
      state.holdingHero = false;
      state.jawClamped = false;
      state.phaseProgress = 0;
      state.heroOffsetY = 0;
      state.heroPitchRad = 0;
      state.heroRollRad = 0;
      state.heroHeadPitchRad = 0;
      state.heroEarFlapRad = 0;
    }
  }

  const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
  state.elapsedSec += safeDt;

  if (state.elapsedSec >= state.maxDurationSec) {
    if (state.holdingHero) {
      state.heroLocalX = state.dropWorldX;
      state.heroLocalZ = state.dropWorldZ;
      resetInserterHeroPickupState(state);
      state.justDropped = true;
      return state;
    }
    resetInserterHeroPickupState(state);
    return state;
  }

  if (state.phase === 'reaching') {
    const reachDur = 0.28 / state.speedMult;
    state.phaseProgress = Math.min(1, state.phaseProgress + safeDt / reachDur);
    const e = smoothstep01(state.phaseProgress);
    const aStart = Math.atan2(0, -idleDist);
    const aEnd = Math.atan2(-state.pickupLocalX, -state.pickupLocalZ);
    const da = shortestSignedAngleDelta(aStart, aEnd);
    const rEnd = Math.hypot(state.pickupLocalX, state.pickupLocalZ);
    const curAng = aStart + da * e;
    const curRad = idleDist + (rEnd - idleDist) * e;
    state.armLocalX = -Math.sin(curAng) * curRad;
    state.armLocalZ = -Math.cos(curAng) * curRad;
    state.armLocalY =
      idleHoverY + (grabWristY - idleHoverY) * e + Math.sin(e * Math.PI) * 0.28 * reachScale;
    state.jawClamped = false;
    state.holdingHero = false;
    state.heroOffsetY = 0;
    state.heroPitchRad = 0;
    state.heroRollRad = 0;
    state.heroHeadPitchRad = -0.22 * e;
    state.heroEarFlapRad = 0;

    if (state.phaseProgress >= 1) {
      state.phase = 'carrying';
      state.phaseProgress = 0;
      state.holdingHero = true;
      state.jawClamped = true;
      state.justGrabbed = true;
      state.armLocalX = state.pickupLocalX;
      state.armLocalY = grabWristY;
      state.armLocalZ = state.pickupLocalZ;
    }
    return state;
  }

  if (state.phase === 'carrying') {
    const carryDur = 0.76 / state.speedMult;
    state.phaseProgress = Math.min(1, state.phaseProgress + safeDt / carryDur);
    const s = state.phaseProgress;
    const easeS = smoothstep01(s);
    const aStart = Math.atan2(-state.pickupLocalX, -state.pickupLocalZ);
    const aEnd = Math.atan2(-state.dropLocalX, -state.dropLocalZ);
    const da = shortestSignedAngleDelta(aStart, aEnd);
    const rStart = Math.hypot(state.pickupLocalX, state.pickupLocalZ);
    const rEnd = Math.hypot(state.dropLocalX, state.dropLocalZ);
    const curAng = aStart + da * easeS;
    const curRad = rStart + (rEnd - rStart) * easeS;

    state.armLocalX = -Math.sin(curAng) * curRad;
    state.armLocalZ = -Math.cos(curAng) * curRad;

    const arcSin = Math.max(0, Math.sin(easeS * Math.PI));
    const liftPeak = state.reachTiles === 2 ? 1.25 : 0.98;
    const liftHeight = liftPeak * Math.pow(arcSin, 0.72);
    state.armLocalY = liftHeight + grabWristY;
    state.jawClamped = true;
    state.holdingHero = true;

    const { fwdDx, fwdDz, rightDx, rightDz } = inserterDirAxes(state.inserterDir);
    state.heroLocalX = state.inserterOriginX + rightDx * state.armLocalX - fwdDx * state.armLocalZ;
    state.heroLocalZ = state.inserterOriginZ + rightDz * state.armLocalX - fwdDz * state.armLocalZ;
    state.heroOffsetY = liftHeight;
    state.heroYaw = state.startHeroYaw + da * easeS;
    state.heroPitchRad = -0.16 * arcSin;
    state.heroRollRad = Math.sin(s * Math.PI * 3.0) * 0.14 * arcSin;
    state.heroHeadPitchRad = -0.14 * arcSin;
    state.heroEarFlapRad = Math.sin(s * Math.PI * 7.0) * 0.22 * arcSin;

    if (state.phaseProgress >= 1) {
      state.heroLocalX = state.dropWorldX;
      state.heroLocalZ = state.dropWorldZ;
      state.heroOffsetY = 0;
      state.heroPitchRad = 0;
      state.heroRollRad = 0;
      state.heroHeadPitchRad = 0;
      state.heroEarFlapRad = 0;
      state.holdingHero = false;
      state.jawClamped = false;
      state.justDropped = true;
      state.returnStartLocalX = state.dropLocalX;
      state.returnStartLocalY = grabWristY;
      state.returnStartLocalZ = state.dropLocalZ;
      state.phase = 'returning';
      state.phaseProgress = 0;
    }
    return state;
  }

  // 'returning': empty arm sweeps back to idle hover while player already has full freedom
  const returnDur = 0.36 / state.speedMult;
  state.phaseProgress = Math.min(1, state.phaseProgress + safeDt / returnDur);
  const e = smoothstep01(state.phaseProgress);
  const aStart = Math.atan2(-state.returnStartLocalX, -state.returnStartLocalZ);
  const aEnd = Math.atan2(0, -idleDist);
  const da = shortestSignedAngleDelta(aStart, aEnd);
  const rStart = Math.hypot(state.returnStartLocalX, state.returnStartLocalZ);
  const curAng = aStart + da * e;
  const curRad = rStart + (idleDist - rStart) * e;
  state.armLocalX = -Math.sin(curAng) * curRad;
  state.armLocalZ = -Math.cos(curAng) * curRad;
  state.armLocalY =
    state.returnStartLocalY +
    (idleHoverY - state.returnStartLocalY) * e +
    Math.sin(e * Math.PI) * 0.42 * reachScale;
  state.jawClamped = false;
  state.holdingHero = false;

  if (state.phaseProgress >= 1) {
    resetInserterHeroPickupState(state);
  }
  return state;
}



