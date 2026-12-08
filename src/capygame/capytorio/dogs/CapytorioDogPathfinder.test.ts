import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCapytorioDogPath,
  createDogPathQueryResult,
  DOG_PATH_MAX_WAYPOINTS,
  DOG_PATH_TILE_BLOCKED,
  DOG_PATH_TILE_OPEN,
  DOG_PATH_TILE_SEAM_FALLBACK,
  DOG_PATH_TILE_SIZE,
  type DogPathTileClass,
} from './CapytorioDogPathfinder';

test('CapytorioDogPathfinder: routes cleanly around a 3x3 solid building using open corridors without seam cutting', () => {
  const outX = new Float32Array(DOG_PATH_MAX_WAYPOINTS);
  const outZ = new Float32Array(DOG_PATH_MAX_WAYPOINTS);
  const res = createDogPathQueryResult();

  // 3x3 building at gx in [2..4], gz in [-1..1]: center is blocked, edges are seam-fallback
  const classify = (gx: number, gz: number): DogPathTileClass => {
    if (gx >= 2 && gx <= 4 && gz >= -1 && gz <= 1) {
      if (gx === 3 && gz === 0) return DOG_PATH_TILE_BLOCKED;
      return DOG_PATH_TILE_SEAM_FALLBACK;
    }
    return DOG_PATH_TILE_OPEN;
  };

  computeCapytorioDogPath(
    0,
    0,
    7 * DOG_PATH_TILE_SIZE,
    0,
    classify,
    outX,
    outZ,
    0,
    DOG_PATH_MAX_WAYPOINTS,
    res
  );

  assert.equal(res.reachedGoal, true);
  assert.equal(res.usedFallbackSeam, false, 'should prefer open corridor around 3x3 building over tight seam');
  assert.ok(res.waypointCount >= 2, `expected multi-waypoint detour, got ${res.waypointCount}`);
  assert.ok(Math.abs(outX[res.waypointCount - 1] - 7 * DOG_PATH_TILE_SIZE) < 0.05);
  assert.ok(Math.abs(outZ[res.waypointCount - 1]) < 0.05);

  // Verify no waypoint lies inside the 3x3 building footprint
  for (let i = 0; i < res.waypointCount; i++) {
    const gx = Math.round(outX[i] / DOG_PATH_TILE_SIZE);
    const gz = Math.round(outZ[i] / DOG_PATH_TILE_SIZE);
    assert.equal(classify(gx, gz), DOG_PATH_TILE_OPEN, `waypoint ${i} (${gx},${gz}) must be strictly open`);
  }
});

test('CapytorioDogPathfinder: escapes a U-shaped wall/building concavity around the open side', () => {
  const outX = new Float32Array(DOG_PATH_MAX_WAYPOINTS);
  const outZ = new Float32Array(DOG_PATH_MAX_WAYPOINTS);
  const res = createDogPathQueryResult();

  // U-shaped stone wall blocking direct +X path: vertical wall at gx=3, gz in [-3..3],
  // top/bottom wings extending back to gx=0 at gz=-3 and gz=+3 (open toward -X).
  const classify = (gx: number, gz: number): DogPathTileClass => {
    if (gx === 3 && gz >= -3 && gz <= 3) return DOG_PATH_TILE_BLOCKED;
    if (gx >= 0 && gx <= 3 && (gz === -3 || gz === 3)) return DOG_PATH_TILE_BLOCKED;
    return DOG_PATH_TILE_OPEN;
  };

  computeCapytorioDogPath(
    1 * DOG_PATH_TILE_SIZE,
    0,
    6 * DOG_PATH_TILE_SIZE,
    0,
    classify,
    outX,
    outZ,
    0,
    DOG_PATH_MAX_WAYPOINTS,
    res
  );

  assert.equal(res.reachedGoal, true, 'must route out of U-shaped pocket around wings');
  assert.ok(res.waypointCount >= 3);
  // First waypoint must backtrack west (< gx=1) to exit the U-pocket
  assert.ok(outX[0] < 1 * DOG_PATH_TILE_SIZE, `expected first waypoint to exit west, got x=${outX[0]}`);
});

test('CapytorioDogPathfinder: reports unreachable walled-off goal so dog blacklists target instead of pacing', () => {
  const outX = new Float32Array(DOG_PATH_MAX_WAYPOINTS);
  const outZ = new Float32Array(DOG_PATH_MAX_WAYPOINTS);
  const res = createDogPathQueryResult();

  // Completely enclosed square stone-wall room around goal (8, 0)
  const classify = (gx: number, gz: number): DogPathTileClass => {
    const onWall =
      ((gx === 5 || gx === 11) && gz >= -3 && gz <= 3) ||
      ((gz === -3 || gz === 3) && gx >= 5 && gx <= 11);
    return onWall ? DOG_PATH_TILE_BLOCKED : DOG_PATH_TILE_OPEN;
  };

  computeCapytorioDogPath(
    0,
    0,
    8 * DOG_PATH_TILE_SIZE,
    0,
    classify,
    outX,
    outZ,
    0,
    DOG_PATH_MAX_WAYPOINTS,
    res
  );

  assert.equal(res.reachedGoal, false, 'walled-off room must report reachedGoal=false');
  assert.ok(
    res.remainingGoalDistTiles > 2.5,
    `expected remainingGoalDistTiles > 2.5, got ${res.remainingGoalDistTiles}`
  );
});

test('CapytorioDogPathfinder: uses tight building seam fallback ONLY when open corridors are sealed', () => {
  const outX = new Float32Array(DOG_PATH_MAX_WAYPOINTS);
  const outZ = new Float32Array(DOG_PATH_MAX_WAYPOINTS);
  const res = createDogPathQueryResult();

  // Infinite vertical hard wall at gx=3 with a single seam-fallback gap at (3, 0)
  const classify = (gx: number, gz: number): DogPathTileClass => {
    if (gx === 3) {
      return gz === 0 ? DOG_PATH_TILE_SEAM_FALLBACK : DOG_PATH_TILE_BLOCKED;
    }
    return DOG_PATH_TILE_OPEN;
  };

  computeCapytorioDogPath(
    0,
    0,
    6 * DOG_PATH_TILE_SIZE,
    0,
    classify,
    outX,
    outZ,
    0,
    DOG_PATH_MAX_WAYPOINTS,
    res
  );

  assert.equal(res.reachedGoal, true);
  assert.equal(res.usedFallbackSeam, true, 'must fall back to tight seam when no open corridor exists');
  assert.ok(res.waypointCount >= 2);
});
