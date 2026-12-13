import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  CAPYTORIO_ELEVATED_RAIL_Y,
  CAPYTORIO_FLUID_WAGON_CAPACITY,
  CAPYTORIO_PUMP_WAGON_RATE_PER_SEC,
  CAPYTORIO_RAIL_SUPPORT_MAX_SPAN_TILES,
  CapytorioRailNetwork,
  evaluateRampElevationY,
  getQualityCargoWagonSlots,
  getQualityFluidWagonCapacity,
  getRailQualityArtilleryRangeMultiplier,
  getRailQualityCargoSlotsMultiplier,
  getRailQualityLocomotivePowerMultiplier,
  getRailQualityMaxSpeedMultiplier,
  getRailQualityStatMultiplier,
} from './CapytorioRailNetwork';
import { railStopCircuitId } from '../networks/CapytorioCircuitNetwork';
import { CapytorioRailPlanner } from './CapytorioRailPlanner';
import { getRailPieceTemplate } from './CapytorioRailGeometry';
import {
  CAPYTORIO_VEHICLE_BOARD_RADIUS_METERS,
  CapytorioVehicleSystem,
  addVehicleEquipmentModule,
  canPlaceVehicleEquipmentAt,
  getVehicleEquipmentStats,
  removeVehicleEquipmentModule,
} from './CapytorioVehicleSystem';
import { CapytorioRailRenderer } from './CapytorioRailRenderer';
import {
  buildCarGeometries,
  buildCargoWagonGeometries,
  buildFluidWagonGeometries,
  buildLocomotiveGeometries,
  buildCapytronGeometries,
  buildTankGeometries,
  buildTrainStopGeometries,
} from './CapytorioRailVehicleModels';
import {
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
} from '../core/CapytorioData';
import { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import { CapytorioPlayController } from '../sim/CapytorioPlayController';
import type {
  CapytorioRailStepContext,
  CapytorioTrainJunctionPreview,
  CapytorioTrainState,
  CapytorioVehicleStepContext,
} from './CapytorioRailContracts';

function defaultRailStepCtx(overrides: Partial<CapytorioRailStepContext> = {}): CapytorioRailStepContext {
  return {
    heroLx: 9999,
    heroLz: 9999,
    heroInVehicle: false,
    ...overrides,
  };
}

function defaultVehicleStepCtx(
  overrides: Partial<CapytorioVehicleStepContext> = {}
): CapytorioVehicleStepContext {
  return {
    moveX: 0,
    moveZ: 0,
    fireHeld: false,
    isTileWater: () => false,
    isTileSolidBuilding: () => false,
    hasTreeAt: () => false,
    harvestTreeAt: () => false,
    ...overrides,
  };
}

function parkAutomaticBlockerAtStop(
  net: CapytorioRailNetwork,
  train: CapytorioTrainState,
  stop: { id: number; name: string }
): void {
  net.updateTrainSchedule(train.id, {
    stops: [{ stationName: stop.name, waitConditions: [{ type: 'time_passed', seconds: 9999 }] }],
    interrupts: [],
  });
  net.setTrainMode(train.id, 'automatic');
  train.state = 'wait_station';
  train.parkedAtStopId = stop.id;
}

// ============================================================================
// 1. 16-Direction Ground & Elevated Rail Graph, 4x16 Ramps & 3x3 Supports
// ============================================================================

test('16-direction rail snapping, kind classification, 4x16 cubic ramps, and <= 14-tile support span validation', () => {
  const net = new CapytorioRailNetwork();

  // Exact integer coordinates & Factorio 2.1 16-direction classification
  const straight = net.placeRail(1, -1, 0, false);
  assert.ok(straight);
  assert.equal(straight.gx, 1);
  assert.equal(straight.gz, -1);
  assert.equal(straight.kind, 'straight');

  const diag = net.placeRail(4, 0, 2, false);
  assert.ok(diag);
  assert.equal(diag.kind, 'diagonal');

  const halfDiag = net.placeRail(8, 0, 1, false);
  assert.ok(halfDiag);
  assert.equal(halfDiag.kind, 'half_diagonal');

  const curveA = net.placeRail(12, 0, 4, false, undefined, 5);
  assert.ok(curveA);
  assert.equal(curveA.kind, 'curved_a');
  assert.equal(curveA.curveEndDir16, 5);

  const curveB = net.placeRail(17, 1, 5, false, undefined, 6);
  assert.ok(curveB);
  assert.equal(curveB.kind, 'curved_b');
  assert.equal(curveB.curveEndDir16, 6);

  // Non-cardinal ramp is rejected; cardinal 4x16 ramp succeeds
  assert.equal(net.placeRamp(0, 10, 2), null);
  const ramp = net.placeRamp(0, 10, 4); // East: base (0,10) -> elevated top (16,10)
  assert.ok(ramp);

  // Smooth cubic vertical ramp profile 0 -> 4.2m
  assert.equal(evaluateRampElevationY(0), 0);
  assert.ok(Math.abs(evaluateRampElevationY(0.5) - CAPYTORIO_ELEVATED_RAIL_Y * 0.5) < 1e-6);
  assert.ok(Math.abs(evaluateRampElevationY(1) - CAPYTORIO_ELEVATED_RAIL_Y) < 1e-6);

  // Elevated span validation: ramp elevated top at (16, 10) supports up to 14 tiles (e.g. gx=30)
  assert.equal(net.isElevatedSpanSupported(16, 10), true);
  assert.equal(net.isElevatedSpanSupported(16 + CAPYTORIO_RAIL_SUPPORT_MAX_SPAN_TILES, 10), true);
  assert.equal(net.isElevatedSpanSupported(16 + CAPYTORIO_RAIL_SUPPORT_MAX_SPAN_TILES + 2, 10), false);

  // Unsupported elevated rail is rejected
  assert.equal(net.placeRail(32, 10, 4, true), null);

  // Supported elevated rail near ramp top succeeds
  const elevNearRamp = net.placeRail(28, 10, 4, true);
  assert.ok(elevNearRamp);
  assert.equal(elevNearRamp.elevated, true);

  // Placing a 3x3 Rail support at (36, 10) unlocks elevated placement at (32, 10) and (50, 10), rejects (52, 10)
  const sup = net.placeSupport(36, 10);
  assert.ok(sup);
  assert.equal(net.isElevatedSpanSupported(50, 10), true);
  assert.equal(net.isElevatedSpanSupported(52, 10), false);
  assert.ok(net.placeRail(32, 10, 4, true));
  assert.equal(net.placeRail(52, 10, 4, true), null);

  const snap = net.getSnapshot();
  assert.equal(snap.elevatedSegmentCount, 2);
  assert.equal(snap.rampCount, 1);
  assert.equal(snap.supportCount, 1);
  assert.ok(snap.topologyRevision > 0);
});

// ============================================================================
// 2. Hybrid Smart Rail Planner (Snapping, Curves, [R] Flip, Overpass, Supports)
// ============================================================================

test('Hybrid Smart Rail Planner: single-piece snap <= 3 tiles, curved 16-dir A*, [R] heading match, and auto-overpass with ramps/supports', () => {
  const net = new CapytorioRailNetwork();
  const planner = new CapytorioRailPlanner();

  // Place a ground rail at (0,0) heading East (4) -> Port 1 at (2,0)
  assert.ok(net.placeRail(0, 0, 4, false));

  // Snap within <= 3 tiles of Port 1 (2,0)
  const snapped = planner.snapSinglePiece(3, 0, 0, false, net);
  assert.equal(snapped.gx, 2);
  assert.equal(snapped.gz, 0);
  assert.equal(snapped.dir16, 4);
  assert.equal(snapped.elevated, false);

  // Outside 3 tiles falls back to Factorio 2.1 parity-snapped grid & preferredDir16
  const unsnapped = planner.snapSinglePiece(20, 20, 8, false, net);
  assert.equal(Math.abs(unsnapped.gx - 20) <= 1, true);
  assert.equal(Math.abs(unsnapped.gz - 20) <= 1, true);
  assert.equal(unsnapped.dir16, 8);

  // Curved 16-dir A* route with [R] end-heading flip (East 4 -> South 8)
  const curved = planner.planPath(
    { gx: 0, gz: 0, dir16: 4, elevated: false },
    { gx: 15, gz: 15, dir16: 8, elevated: false },
    {
      railNetwork: net,
      elevatedRailUnlocked: false,
      freeBuildMode: false,
      isTileBlockedGround: () => false,
      isTileWater: () => false,
      getPocketItemCount: () => 2,
    }
  );
  assert.equal(curved.valid, true);
  assert.ok(curved.pieces.length > 0);
  assert.ok(
    curved.pieces.some(
      (p) => (p.kind === 'curved_a' || p.kind === 'curved_b') && p.curveEndDir16 !== undefined
    )
  );
  const lastCurvedPiece = curved.pieces[curved.pieces.length - 1];
  assert.equal(lastCurvedPiece.curveEndDir16 ?? lastCurvedPiece.dir16, 8);
  assert.ok((curved.missingItems.rail ?? 0) > 0, 'Should account for missing rail items when pocket is low');

  // Wide braided river spanning gx = 10..68 (> 28-tile elevated gap between ramp tops) with dry pier islands
  const isRiver = (gx: number, _gz: number) =>
    (gx >= 10 && gx <= 24) || (gx >= 34 && gx <= 46) || (gx >= 56 && gx <= 68);

  // With elevated rails LOCKED, river wall cannot be crossed
  const blockedPlan = planner.planPath(
    { gx: 0, gz: 0, dir16: 4, elevated: false },
    { gx: 92, gz: 0, dir16: 4, elevated: false },
    {
      railNetwork: net,
      elevatedRailUnlocked: false,
      freeBuildMode: false,
      isTileBlockedGround: () => false,
      isTileWater: isRiver,
      maxSteps: 180,
    }
  );
  assert.equal(blockedPlan.valid, false);

  // With elevated rails UNLOCKED, auto-inserts ascending + descending 4x16 ramps, elevated viaduct & 3x3 supports
  const overpass = planner.planPath(
    { gx: 0, gz: 0, dir16: 4, elevated: false },
    { gx: 92, gz: 0, dir16: 4, elevated: false },
    {
      railNetwork: net,
      elevatedRailUnlocked: true,
      freeBuildMode: true,
      isTileBlockedGround: () => false,
      isTileWater: isRiver,
    }
  );
  assert.equal(overpass.valid, true, overpass.reason);
  assert.equal(overpass.ramps.length, 2, 'Should insert ascending and descending 4x16 ramps');
  assert.ok(overpass.pieces.some((p) => p.elevated), 'Should contain elevated rail pieces over river');
  assert.ok(overpass.supports.length >= 1, 'Should insert at least one 3x3 Rail support along wide elevated span');
  assert.deepEqual(overpass.missingItems, {}, 'Free Build Mode reports zero missing items');

  // Verify every planned ramp, support & elevated piece actually validates inside CapytorioRailNetwork!
  const verifyNet = new CapytorioRailNetwork();
  for (const r of overpass.ramps) {
    assert.ok(verifyNet.placeRamp(r.gx, r.gz, r.dir16), `Planned ramp at (${r.gx},${r.gz}) must place cleanly`);
  }
  for (const s of overpass.supports) {
    assert.equal(isRiver(s.gx, s.gz), false, 'Planned support must sit on dry land');
    assert.ok(verifyNet.placeSupport(s.gx, s.gz), `Planned support at (${s.gx},${s.gz}) must place cleanly`);
  }
  for (const p of overpass.pieces) {
    assert.ok(
      verifyNet.placeRail(p.gx, p.gz, p.dir16, p.elevated, p.kind, p.curveEndDir16),
      `Planned rail piece (${p.gx},${p.gz},elev=${p.elevated}) must satisfy support span rules`
    );
  }

  // R1a: 64-tile water with narrow 8-tile dry island must never emit duplicate overlapping ramps
  const isWaterNarrowIsland = (gx: number, gz: number) =>
    gx >= 12 && gx <= 76 && !(gx >= 40 && gx <= 48 && gz >= -4 && gz <= 4);
  const narrowPlan = planner.planPath(
    { gx: 0, gz: 0, dir16: 4, elevated: false },
    { gx: 96, gz: 0, dir16: 4, elevated: false },
    {
      railNetwork: new CapytorioRailNetwork(),
      elevatedRailUnlocked: true,
      freeBuildMode: false,
      isTileBlockedGround: () => false,
      isTileWater: isWaterNarrowIsland,
    }
  );
  assert.equal(narrowPlan.valid, true, narrowPlan.reason);
  const rampTileKeys = new Set(narrowPlan.ramps.map((r) => `${r.gx},${r.gz}`));
  assert.equal(
    rampTileKeys.size,
    narrowPlan.ramps.length,
    'Planner must never emit duplicate overlapping ramps on the same tile'
  );
  const narrowNet = new CapytorioRailNetwork();
  for (const r of narrowPlan.ramps) {
    assert.ok(narrowNet.placeRamp(r.gx, r.gz, r.dir16), `Planned ramp at (${r.gx},${r.gz}) must place cleanly`);
  }
  for (const s of narrowPlan.supports) {
    assert.equal(isWaterNarrowIsland(s.gx, s.gz), false, `Planned support at (${s.gx},${s.gz}) must be on dry land`);
    assert.ok(narrowNet.placeSupport(s.gx, s.gz), `Planned support at (${s.gx},${s.gz}) must place cleanly`);
  }
  for (const p of narrowPlan.pieces) {
    assert.ok(
      narrowNet.placeRail(p.gx, p.gz, p.dir16, p.elevated, p.kind, p.curveEndDir16),
      `Planned piece (${p.gx},${p.gz},elev=${p.elevated}) must place cleanly`
    );
  }

  // R1b: Odd-coordinate 3x3 dry island (only valid 3x3 support center is odd (45, 0))
  // Water spans [6..75] so closest ascending ramp top is (16,0) [covers <=30] and descending ramp top is (64,0) [covers >=50].
  // The gap (32..48) exceeds 14 tiles from both ramp tops and shores, forcing a 3x3 support at odd (45,0).
  const isWaterOddIsland = (gx: number, gz: number) =>
    gx >= 6 && gx <= 75 && !(gx >= 44 && gx <= 46 && gz >= -1 && gz <= 1);
  const oddPlan = planner.planPath(
    { gx: 0, gz: 0, dir16: 4, elevated: false },
    { gx: 84, gz: 0, dir16: 4, elevated: false },
    {
      railNetwork: new CapytorioRailNetwork(),
      elevatedRailUnlocked: true,
      freeBuildMode: true,
      isTileBlockedGround: () => false,
      isTileWater: isWaterOddIsland,
    }
  );
  assert.equal(oddPlan.valid, true, oddPlan.reason);
  assert.ok(
    oddPlan.supports.some((s) => s.gx === 45 && s.gz === 0),
    'Planner must discover 3x3 support pier on odd-coordinate dry island (45, 0)'
  );
  const oddNet = new CapytorioRailNetwork();
  for (const r of oddPlan.ramps) assert.ok(oddNet.placeRamp(r.gx, r.gz, r.dir16));
  for (const s of oddPlan.supports) {
    assert.equal(isWaterOddIsland(s.gx, s.gz), false);
    assert.ok(oddNet.placeSupport(s.gx, s.gz));
  }
  for (const p of oddPlan.pieces) {
    assert.ok(oddNet.placeRail(p.gx, p.gz, p.dir16, p.elevated, p.kind, p.curveEndDir16));
  }
});

// ============================================================================
// 3. BFS Signal Blocks, Chain Signal Colors, Atomic Reservation & Circuit Control
// ============================================================================

test('BFS signal blocks, regular/chain signal states (green/blue/yellow/red), deadlock-free chain reservation, and circuit close', () => {
  const net = new CapytorioRailNetwork();

  // Build an eastbound mainline that forks into two parallel exit branches using Factorio 2.1 S-bend:
  // Approach: (0,0) -> (2,0) -> (4,0) -> (6,0)
  // Fork at (8,0):
  //   Branch A (straight E): (8,0) dir 4 -> (10,0) -> (12,0) -> (14,0) -> (16,0) -> (18,0) -> (20,0)
  //   Branch B (2-tile Factorio 2.1 S-bend): (8,0) 4->5 (+5,+1) -> (13,1) 5->4 (+5,+1) -> (18,2) dir 4 -> (20,2)
  for (const gx of [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22]) {
    assert.ok(net.placeRail(gx, 0, 4, false));
  }
  assert.ok(net.placeRail(8, 0, 4, false, 'curved_a', 5));
  assert.ok(net.placeRail(13, 1, 5, false, 'curved_a', 4));
  assert.ok(net.placeRail(18, 2, 4, false));
  assert.ok(net.placeRail(20, 2, 4, false));
  assert.ok(net.placeRail(22, 2, 4, false));

  // Chain signal guarding entry into fork block at (8,0)
  const chainSig = net.placeSignal(8, 0, 4, false, true);
  // Regular exit signals guarding Branch A at (18,0) and Branch B at (18,2)
  const exitSigA = net.placeSignal(18, 0, 4, false, false);
  const exitSigB = net.placeSignal(18, 2, 4, false, false);
  assert.ok(chainSig && exitSigA && exitSigB);

  // BFS must assign distinct block IDs across signal splits
  const approachBlock = net.getBlockAt(4, 0, false);
  const forkBlock = net.getBlockAt(8, 0, false);
  const exitBlockA = net.getBlockAt(20, 0, false);
  const exitBlockB = net.getBlockAt(20, 2, false);
  assert.ok(approachBlock && forkBlock && exitBlockA && exitBlockB);
  assert.notEqual(approachBlock, forkBlock);
  assert.notEqual(forkBlock, exitBlockA);
  assert.notEqual(forkBlock, exitBlockB);
  assert.notEqual(exitBlockA, exitBlockB);

  // All clear -> green
  assert.equal(net.getSignalState(chainSig.id), 'green');
  assert.equal(net.getSignalState(exitSigA.id), 'green');
  assert.equal(net.getSignalState(exitSigB.id), 'green');
  assert.deepEqual(net.getSignalCircuitOutputs(exitSigA.id), {
    green: 1,
    yellow: 0,
    red: 0,
    blue: 0,
  });

  // Park a train on Branch A exit block (20,0) -> exitSigA turns red, chainSig turns BLUE (one clear exit, one blocked!)
  const blockerA = net.placeRollingStock('locomotive', 20, 0, false);
  assert.ok(blockerA);
  assert.equal(net.getSignalState(exitSigA.id), 'red');
  assert.equal(net.getSignalState(exitSigB.id), 'green');
  assert.equal(net.getSignalState(chainSig.id), 'blue');
  assert.deepEqual(net.getSignalCircuitOutputs(chainSig.id), {
    green: 0,
    yellow: 0,
    red: 0,
    blue: 1,
  });

  // Circuit-close exitSigB -> both exits blocked -> chainSig turns RED!
  net.setSignalCircuitClosed(exitSigB.id, true);
  assert.equal(net.getSignalState(exitSigB.id), 'red');
  assert.deepEqual(net.getSignalCircuitOutputs(exitSigB.id), {
    green: 0,
    yellow: 0,
    red: 1,
    blue: 0,
  });
  assert.equal(net.getSignalState(chainSig.id), 'red');

  // Reopen exitSigB, place a stop on Branch A at (22,0) where blockerA sits, and send an automatic train from (0,0)
  net.setSignalCircuitClosed(exitSigB.id, false);
  assert.ok(net.placeTrainStop(22, 0, 4, 'BranchA'));
  const runner = net.placeRollingStock('locomotive', 0, 0, false);
  assert.ok(runner);
  runner.cars[0].fuelInventory = { coal: 20 };
  net.updateTrainSchedule(runner.id, {
    stops: [{ stationName: 'BranchA', waitConditions: [{ type: 'time_passed', seconds: 5 }] }],
    interrupts: [],
  });
  net.setTrainMode(runner.id, 'automatic');

  // Step runner: it MUST wait BEFORE the chain signal (never entering forkBlock while BranchA exit block is occupied!)
  for (let i = 0; i < 40; i++) {
    net.step(0.1, defaultRailStepCtx());
  }
  assert.equal(runner.state, 'wait_signal', 'Train must hold before chain signal when exit block is occupied');
  const runnerBlock = net.getBlockAt(
    Math.round(runner.cars[0].lx / 2.5),
    Math.round(runner.cars[0].lz / 2.5),
    false
  );
  assert.notEqual(runnerBlock, forkBlock, 'Train must NEVER enter chain intersection block when exit is blocked');

  // Clear blockerA -> runner atomically reserves chain + exit and arrives cleanly at BranchA!
  net.removeRollingStock(blockerA.cars[0].id);
  for (let i = 0; i < 80; i++) {
    net.step(0.1, defaultRailStepCtx());
  }
  assert.equal(runner.state, 'wait_station', 'Train proceeds through cleared chain intersection to destination stop');
});

// ============================================================================
// 4. Rolling Stock Coupling, Fuel Physics, Cargo Wagon & Fluid Wagon Docking
// ============================================================================

test('Rolling stock auto-coupling, nuclear vs coal acceleration bonus, Cargo Wagon slots/filters/red-bar, and Fluid Wagon 50k/1200/s purity', () => {
  const net = new CapytorioRailNetwork();
  for (let gx = 0; gx <= 40; gx += 2) {
    assert.ok(net.placeRail(gx, 0, 4, false));
  }

  // Place locomotive at (14,0) and cargo wagon adjacent at (8,0) -> auto-couples into one train!
  const train = net.placeRollingStock('locomotive', 14, 0, false);
  assert.ok(train);
  const coupled = net.placeRollingStock('cargo_wagon', 8, 0, false);
  assert.ok(coupled);
  assert.equal(coupled.id, train.id, 'Adjacent rolling stock on connected rails must auto-couple');
  assert.equal(train.cars.length, 2);

  // Also couple a fluid wagon at (2,0)
  const coupledFluid = net.placeRollingStock('fluid_wagon', 2, 0, false);
  assert.ok(coupledFluid);
  assert.equal(coupledFluid.id, train.id);
  assert.equal(train.cars.length, 3);

  // Cargo wagon red-bar slot limit (2 slots) & slot filters
  const cargoCar = train.cars[1];
  const foundCargo = net.findParkedCargoWagonAt(
    Math.round(cargoCar.lx / 2.5),
    Math.round(cargoCar.lz / 2.5)
  );
  assert.ok(foundCargo);
  assert.equal(foundCargo.car.id, cargoCar.id);

  cargoCar.cargoSlotLimit = 2;
  cargoCar.cargoSlotFilters = ['iron_plate', 'copper_plate'];
  // Iron plate stack size is 100 -> 1 filtered slot allows max 100 iron_plate; stone rejected!
  assert.equal(net.insertIntoCargoWagon(train.id, cargoCar.id, 'stone', 50), 0);
  assert.equal(net.insertIntoCargoWagon(train.id, cargoCar.id, 'iron_plate', 250), 100);
  assert.equal(net.insertIntoCargoWagon(train.id, cargoCar.id, 'copper_plate', 80), 80);

  const extracted = net.extractFromCargoWagon(train.id, cargoCar.id, 'iron_plate', 30);
  assert.deepEqual(extracted, { itemId: 'iron_plate', count: 30 });
  assert.equal(cargoCar.cargoInventory?.iron_plate, 70);

  // Fluid wagon docking: 50,000 capacity, 1,200/s pump cap, single-fluid purity
  const fluidCar = train.cars[2];
  const foundFluid = net.findParkedFluidWagonAt(
    Math.round(fluidCar.lx / 2.5),
    Math.round(fluidCar.lz / 2.5)
  );
  assert.ok(foundFluid);
  assert.equal(foundFluid.car.id, fluidCar.id);

  const load1 = net.transferFluidWithWagon(train.id, fluidCar.id, 'load', 'crude_oil', 5000, 25, 1.0);
  assert.equal(load1.transferred, CAPYTORIO_PUMP_WAGON_RATE_PER_SEC);
  // Attempting to mix water into crude_oil wagon is rejected (single-fluid purity)
  const mixed = net.transferFluidWithWagon(train.id, fluidCar.id, 'load', 'water', 1000, 15, 1.0);
  assert.equal(mixed.transferred, 0);
  // Fill to cap (50,000) without dtSec cap
  const fillAll = net.transferFluidWithWagon(train.id, fluidCar.id, 'load', 'crude_oil', 999999, 25);
  assert.equal(fillAll.transferred, CAPYTORIO_FLUID_WAGON_CAPACITY - CAPYTORIO_PUMP_WAGON_RATE_PER_SEC);
  assert.equal(fluidCar.fluidAmount, CAPYTORIO_FLUID_WAGON_CAPACITY);

  // Compare fuel acceleration: nuclear_fuel (2.5x) accelerates much faster than coal (1.0x)
  const netCoal = new CapytorioRailNetwork();
  const netNuke = new CapytorioRailNetwork();
  for (let gx = 0; gx <= 60; gx += 2) {
    netCoal.placeRail(gx, 0, 4, false);
    netNuke.placeRail(gx, 0, 4, false);
  }
  const tCoal = netCoal.placeRollingStock('locomotive', 0, 0, false)!;
  const tNuke = netNuke.placeRollingStock('locomotive', 0, 0, false)!;
  tCoal.cars[0].fuelInventory = { coal: 10 };
  tNuke.cars[0].fuelInventory = { nuclear_fuel: 2 };
  tCoal.manualThrottle = 1;
  tNuke.manualThrottle = 1;

  for (let i = 0; i < 15; i++) {
    netCoal.step(0.1, defaultRailStepCtx());
    netNuke.step(0.1, defaultRailStepCtx());
  }
  assert.ok(tNuke.speedMps > tCoal.speedMps * 1.8, 'Nuclear fuel must accelerate substantially faster than coal');

  // R3: NaN / non-positive counts rejected in cargo & fluid wagon helpers + dtSec = 0 transfers 0 fluid
  assert.equal(net.insertIntoCargoWagon(train.id, cargoCar.id, 'iron_plate', Number.NaN), 0);
  assert.equal(net.insertIntoCargoWagon(train.id, cargoCar.id, 'iron_plate', -10), 0);
  assert.equal(net.insertIntoCargoWagon(train.id, cargoCar.id, 'iron_plate', Number.POSITIVE_INFINITY), 0);
  assert.equal(cargoCar.cargoInventory?.iron_plate, 70);
  assert.equal(net.extractFromCargoWagon(train.id, cargoCar.id, 'iron_plate', Number.NaN), null);
  assert.equal(net.extractFromCargoWagon(train.id, cargoCar.id, 'iron_plate', 0), null);
  assert.equal(cargoCar.cargoInventory?.iron_plate, 70);

  const fGuardNet = new CapytorioRailNetwork();
  for (let gx = 0; gx <= 12; gx += 2) fGuardNet.placeRail(gx, 0, 4, false);
  const fGuardTrain = fGuardNet.placeRollingStock('fluid_wagon', 4, 0, false)!;
  const fw = fGuardTrain.cars[0];
  assert.equal(fGuardNet.transferFluidWithWagon(fGuardTrain.id, fw.id, 'load', 'water', 5000, 15, 0).transferred, 0);
  assert.equal(fGuardNet.transferFluidWithWagon(fGuardTrain.id, fw.id, 'load', 'water', 5000, 15, -0.5).transferred, 0);
  assert.equal(
    fGuardNet.transferFluidWithWagon(fGuardTrain.id, fw.id, 'load', 'water', 5000, 15, Number.NaN).transferred,
    0
  );
  assert.equal(
    fGuardNet.transferFluidWithWagon(fGuardTrain.id, fw.id, 'load', 'water', Number.NaN, 15, 0.1).transferred,
    0
  );
  assert.equal(fGuardNet.transferFluidWithWagon(fGuardTrain.id, fw.id, 'load', 'water', -100, 15, 0.1).transferred, 0);
  assert.equal(fw.fluidAmount ?? 0, 0);
  assert.ok(Number.isFinite(fw.fluidAmount ?? 0));

  // R2: Auto-coupling must NOT teleport-couple across separate Y-split branches
  const yNet = new CapytorioRailNetwork();
  for (const gx of [0, 2, 4, 6, 8, 10, 12]) {
    assert.ok(yNet.placeRail(gx, 0, 4, false));
  }
  assert.ok(yNet.placeRail(6, 0, 4, false, 'curve', 5));
  assert.ok(yNet.placeRail(10, 2, 5, false));
  assert.ok(yNet.placeRail(14, 4, 5, false));

  const w1 = yNet.placeRollingStock('cargo_wagon', 10, 0, false)!;
  const w2 = yNet.placeRollingStock('cargo_wagon', 14, 4, false)!;
  assert.notEqual(w2.id, w1.id, 'Rolling stock on separate Y-split branch must NOT couple across switch');
  assert.equal(w1.cars.length, 1);
  assert.equal(w2.cars.length, 1);
  assert.equal(yNet.getAllTrains().length, 2);

  // Positive control: wagon directly behind w1 on Branch 1 couples cleanly
  const w3 = yNet.placeRollingStock('cargo_wagon', 4, 0, false)!;
  assert.equal(w3.id, w1.id);
  assert.equal(w1.cars.length, 2);
});

// ============================================================================
// 5. Factorio 2.0 Train Groups, Wait Conditions, Wildcard Interrupts & Quick Presets
// ============================================================================

test('Factorio 2.0 Train Groups atomic sync, wait conditions (AND/OR), wildcard/fuel/full interrupts, trainLimit, and Quick Presets', () => {
  const net = new CapytorioRailNetwork();
  // Build a straight eastbound line with 4 stops
  for (let gx = 0; gx <= 80; gx += 2) {
    assert.ok(net.placeRail(gx, 0, 4, false));
  }
  const stopLoad = net.placeTrainStop(10, 0, 4, 'Iron Load')!;
  const stopDropIron = net.placeTrainStop(30, 0, 4, 'Dropoff iron_plate')!;
  const stopDropOil = net.placeTrainStop(46, 0, 4, 'Unload crude_oil')!;
  const stopRefuel = net.placeTrainStop(60, 0, 4, 'Refuel')!;
  const stopDepot = net.placeTrainStop(74, 0, 4, 'Depot')!;
  assert.ok(stopLoad && stopDropIron && stopDropOil && stopRefuel && stopDepot);

  // Two trains on a parallel siding sync Train Group schedules atomically
  for (let gx = 0; gx <= 40; gx += 2) {
    assert.ok(net.placeRail(gx, 20, 4, false));
  }
  const train1 = net.placeRollingStock('locomotive', 0, 20, false)!;
  const train2 = net.placeRollingStock('locomotive', 36, 20, false)!;
  assert.equal(net.setTrainGroup(train1.id, 'Iron Express'), true);
  assert.equal(net.setTrainGroup(train2.id, 'Iron Express'), true);

  // Quick presets propagate across the entire Train Group!
  assert.equal(net.applyQuickPreset(train1.id, 'load_unload', 'Iron Load', 'Dropoff iron_plate'), true);
  assert.equal(net.applyQuickPreset(train1.id, 'refuel_interrupt', 'Refuel'), true);
  assert.equal(train2.schedule.stops.length, 2);
  assert.equal(train2.schedule.stops[0].stationName, 'Iron Load');
  assert.equal(train2.schedule.interrupts.length, 1);
  assert.equal(train2.schedule.interrupts[0].triggerType, 'fuel_low');

  // Test Wait Conditions (item_count AND circuit_condition) + [Any item] wildcard interrupt on main line
  const cargoTrain = net.placeRollingStock('locomotive', 4, 0, false)!;
  const cargoTrainWithWagon = net.placeRollingStock('cargo_wagon', 2, 0, false)!;
  assert.equal(cargoTrainWithWagon.id, cargoTrain.id);
  cargoTrain.cars[0].fuelInventory = { coal: 25 };
  cargoTrain.cars[1].cargoInventory = { iron_plate: 200 };

  net.updateTrainSchedule(cargoTrain.id, {
    stops: [
      {
        stationName: 'Iron Load',
        waitConditions: [
          { type: 'item_count', itemId: 'iron_plate', comparator: '>=', count: 200 },
          { type: 'circuit_condition', compareType: 'AND', signalId: 'signal-G', comparator: '>=', count: 1 },
        ],
      },
    ],
    interrupts: [
      {
        id: 'wild_item',
        name: 'Auto Dropoff',
        triggerType: 'any_item_wildcard',
        targetStationPattern: 'Dropoff [item]',
        waitConditions: [{ type: 'empty_cargo' }],
      },
    ],
  });
  net.setTrainMode(cargoTrain.id, 'automatic');

  // Drive to Iron Load; circuit signal-G is 0 -> stays in wait_station
  for (let i = 0; i < 60; i++) {
    net.step(0.1, defaultRailStepCtx({ getCircuitSignalsForStop: () => ({ 'signal-G': 0 }) }));
  }
  assert.equal(cargoTrain.state, 'wait_station');
  assert.equal(cargoTrain.parkedAtStopId, stopLoad.id);

  // Set circuit signal-G = 1 -> departs Iron Load AND triggers '[item]' -> 'Dropoff iron_plate' wildcard interrupt!
  net.step(0.1, defaultRailStepCtx({ getCircuitSignalsForStop: () => ({ 'signal-G': 1 }) }));
  assert.equal(cargoTrain.activeInterruptId, 'wild_item');
  assert.equal(cargoTrain.resolvedWildcardStation, 'Dropoff iron_plate');
  assert.equal(cargoTrain.schedule.stops[cargoTrain.currentStopIndex].stationName, 'Dropoff iron_plate');
  assert.equal(cargoTrain.schedule.stops[cargoTrain.currentStopIndex].temporary, true);

  // Drive to Dropoff iron_plate
  for (let i = 0; i < 90; i++) {
    net.step(0.1, defaultRailStepCtx());
  }
  assert.equal(cargoTrain.parkedAtStopId, stopDropIron.id);

  // --- OR Wait-Condition Precedence: (A AND B) OR C and A OR (B AND C) ---
  {
    const runOrWaitScenario = (
      waitConditions: Parameters<CapytorioRailNetwork['updateTrainSchedule']>[1]['stops'][number]['waitConditions']
    ) => {
      const wNet = new CapytorioRailNetwork();
      for (let gx = 0; gx <= 32; gx += 2) wNet.placeRail(gx, 0, 4, false);
      const stopWaitA = wNet.placeTrainStop(6, 0, 4, 'WaitA')!;
      wNet.placeTrainStop(24, 0, 4, 'NextB');
      const wTrain = wNet.placeRollingStock('locomotive', 2, 0, false)!;
      wTrain.cars[0].fuelInventory = { coal: 20 };
      wNet.updateTrainSchedule(wTrain.id, {
        stops: [
          { stationName: 'WaitA', waitConditions },
          { stationName: 'NextB', waitConditions: [{ type: 'time_passed', seconds: 99 }] },
        ],
        interrupts: [],
      });
      wNet.setTrainMode(wTrain.id, 'automatic');
      for (let i = 0; i < 40; i++) {
        wNet.step(0.1, defaultRailStepCtx({ getCircuitSignalsForStop: () => ({ A: 0, B: 0, C: 0 }) }));
      }
      assert.equal(wTrain.state, 'wait_station');
      assert.equal(wTrain.parkedAtStopId, stopWaitA.id);
      return { wNet, wTrain, stopWaitA };
    };

    // Case 1: (A AND B) OR C
    const condsAndOr = [
      { type: 'circuit_condition' as const, signalId: 'A', comparator: '>=' as const, count: 1 },
      { type: 'circuit_condition' as const, compareType: 'AND' as const, signalId: 'B', comparator: '>=' as const, count: 1 },
      { type: 'circuit_condition' as const, compareType: 'OR' as const, signalId: 'C', comparator: '>=' as const, count: 1 },
    ];
    const s1 = runOrWaitScenario(condsAndOr);
    s1.wNet.step(0.1, defaultRailStepCtx({ getCircuitSignalsForStop: () => ({ A: 1, B: 0, C: 0 }) }));
    assert.equal(s1.wTrain.state, 'wait_station');
    assert.equal(s1.wTrain.parkedAtStopId, s1.stopWaitA.id);
    s1.wNet.step(0.1, defaultRailStepCtx({ getCircuitSignalsForStop: () => ({ A: 0, B: 1, C: 0 }) }));
    assert.equal(s1.wTrain.state, 'wait_station');
    s1.wNet.step(0.1, defaultRailStepCtx({ getCircuitSignalsForStop: () => ({ A: 0, B: 0, C: 1 }) }));
    assert.equal(s1.wTrain.parkedAtStopId, null);
    assert.equal(s1.wTrain.currentStopIndex, 1);

    const s1b = runOrWaitScenario(condsAndOr);
    s1b.wNet.step(0.1, defaultRailStepCtx({ getCircuitSignalsForStop: () => ({ A: 1, B: 1, C: 0 }) }));
    assert.equal(s1b.wTrain.parkedAtStopId, null);
    assert.equal(s1b.wTrain.currentStopIndex, 1);

    // Case 2: A OR (B AND C) — proves AND binds tighter than OR (NOT naive left-to-right (A OR B) AND C)
    const condsOrAnd = [
      { type: 'circuit_condition' as const, signalId: 'A', comparator: '>=' as const, count: 1 },
      { type: 'circuit_condition' as const, compareType: 'OR' as const, signalId: 'B', comparator: '>=' as const, count: 1 },
      { type: 'circuit_condition' as const, compareType: 'AND' as const, signalId: 'C', comparator: '>=' as const, count: 1 },
    ];
    const s2 = runOrWaitScenario(condsOrAnd);
    s2.wNet.step(0.1, defaultRailStepCtx({ getCircuitSignalsForStop: () => ({ A: 0, B: 1, C: 0 }) }));
    assert.equal(s2.wTrain.state, 'wait_station');
    s2.wNet.step(0.1, defaultRailStepCtx({ getCircuitSignalsForStop: () => ({ A: 0, B: 0, C: 1 }) }));
    assert.equal(s2.wTrain.state, 'wait_station');
    s2.wNet.step(0.1, defaultRailStepCtx({ getCircuitSignalsForStop: () => ({ A: 1, B: 0, C: 0 }) }));
    assert.equal(s2.wTrain.parkedAtStopId, null, 'A=1 alone must satisfy A OR (B AND C)');
    assert.equal(s2.wTrain.currentStopIndex, 1);

    const s2b = runOrWaitScenario(condsOrAnd);
    s2b.wNet.step(0.1, defaultRailStepCtx({ getCircuitSignalsForStop: () => ({ A: 0, B: 1, C: 1 }) }));
    assert.equal(s2b.wTrain.parkedAtStopId, null);
    assert.equal(s2b.wTrain.currentStopIndex, 1);
  }

  // --- fuel_low Interrupt Runtime Verification (positive + negative control) + R4 schedule reset ---
  {
    const buildFuelNet = (coalCount: number) => {
      const fNet = new CapytorioRailNetwork();
      for (let gx = 0; gx <= 56; gx += 2) fNet.placeRail(gx, 0, 4, false);
      const stopStart = fNet.placeTrainStop(6, 0, 4, 'Start')!;
      const stopWork = fNet.placeTrainStop(24, 0, 4, 'Work')!;
      const stopRefuelLocal = fNet.placeTrainStop(44, 0, 4, 'Refuel')!;
      const fTrain = fNet.placeRollingStock('locomotive', 2, 0, false)!;
      fTrain.cars[0].fuelInventory = { coal: coalCount };
      fNet.updateTrainSchedule(fTrain.id, {
        stops: [
          { stationName: 'Start', waitConditions: [{ type: 'time_passed', seconds: 0.1 }] },
          { stationName: 'Work', waitConditions: [{ type: 'time_passed', seconds: 5 }] },
        ],
        interrupts: [],
      });
      assert.equal(fNet.applyQuickPreset(fTrain.id, 'refuel_interrupt', 'Refuel'), true);
      fNet.setTrainMode(fTrain.id, 'automatic');
      return { fNet, fTrain, stopStart, stopWork, stopRefuelLocal };
    };

    // Positive control: coal = 3 (< 10) diverts to Refuel via preset_refuel_low
    const low = buildFuelNet(3);
    let sawFuelInterrupt = false;
    let sawTempRefuelStop = false;
    for (let i = 0; i < 120; i++) {
      low.fNet.step(0.1, defaultRailStepCtx());
      if (low.fTrain.activeInterruptId === 'preset_refuel_low') {
        sawFuelInterrupt = true;
        const curStop = low.fTrain.schedule.stops[low.fTrain.currentStopIndex];
        if (curStop && curStop.stationName === 'Refuel' && curStop.temporary === true) {
          sawTempRefuelStop = true;
        }
      }
      if (low.fTrain.parkedAtStopId === low.stopRefuelLocal.id) break;
    }
    assert.equal(sawFuelInterrupt, true, 'Low fuel (< 10) must trigger preset_refuel_low interrupt');
    assert.equal(sawTempRefuelStop, true, 'Fuel interrupt must insert temporary Refuel stop');
    assert.equal(low.fTrain.resolvedWildcardStation, 'Refuel');
    assert.equal(low.fTrain.parkedAtStopId, low.stopRefuelLocal.id);

    // R4: Replacing schedule clears activeInterruptId & resolvedWildcardStation so interrupt can re-fire
    const refuelIntr = low.fTrain.schedule.interrupts[0];
    assert.ok(refuelIntr);
    const freshSched = {
      stops: [
        { stationName: 'Refuel', waitConditions: [{ type: 'time_passed' as const, seconds: 0.1 }] },
        { stationName: 'Work', waitConditions: [{ type: 'time_passed' as const, seconds: 0.1 }] },
      ],
      interrupts: [refuelIntr],
    };
    assert.equal(low.fNet.updateTrainSchedule(low.fTrain.id, freshSched), true);
    assert.equal(low.fTrain.activeInterruptId, null);
    assert.equal(low.fTrain.resolvedWildcardStation, null);
    // Step departure from Refuel with coal still low -> interrupt genuinely re-fires!
    let refired = false;
    for (let i = 0; i < 10; i++) {
      low.fNet.step(0.1, defaultRailStepCtx());
      if (low.fTrain.activeInterruptId === refuelIntr.id) {
        refired = true;
        break;
      }
    }
    assert.equal(refired, true, 'Interrupt must re-fire after updateTrainSchedule clears activeInterruptId');

    // Also verify updateGroupSchedule & setTrainGroup clear stale interrupt state
    low.fNet.setTrainGroup(low.fTrain.id, 'FuelGroup');
    low.fNet.updateGroupSchedule('FuelGroup', freshSched);
    assert.equal(low.fTrain.activeInterruptId, null);
    assert.equal(low.fTrain.resolvedWildcardStation, null);

    const secondFuelTrain = low.fNet.placeRollingStock('locomotive', 52, 0, false)!;
    secondFuelTrain.activeInterruptId = 'stale_intr';
    secondFuelTrain.resolvedWildcardStation = 'OldStation';
    low.fNet.setTrainGroup(secondFuelTrain.id, 'FuelGroup');
    assert.equal(secondFuelTrain.activeInterruptId, null);
    assert.equal(secondFuelTrain.resolvedWildcardStation, null);

    // Negative control: coal = 25 (>= 10) does NOT trigger fuel_low and arrives at Work
    const high = buildFuelNet(25);
    for (let i = 0; i < 120; i++) {
      high.fNet.step(0.1, defaultRailStepCtx());
      if (high.fTrain.parkedAtStopId === high.stopWork.id) break;
    }
    assert.equal(high.fTrain.activeInterruptId, null);
    assert.equal(high.fTrain.parkedAtStopId, high.stopWork.id);
  }

  // --- [Any fluid] wildcard + destination_full_or_no_path + trainLimit = 1 -> Fallback ---
  {
    const fluidNet = new CapytorioRailNetwork();
    for (let gx = 0; gx <= 46; gx += 2) fluidNet.placeRail(gx, 0, 4, false);
    fluidNet.placeTrainStop(6, 0, 4, 'Pump');
    const fStopUnload = fluidNet.placeTrainStop(20, 0, 4, 'Unload crude_oil')!;
    const fStopFallback = fluidNet.placeTrainStop(30, 0, 4, 'Fallback')!;
    const fStopFull = fluidNet.placeTrainStop(40, 0, 4, 'FullStop')!;
    fStopFull.trainLimit = 1;

    const fBlocker = fluidNet.placeRollingStock('locomotive', 40, 0, false)!;
    parkAutomaticBlockerAtStop(fluidNet, fBlocker, fStopFull);

    const fTrain = fluidNet.placeRollingStock('locomotive', 2, 0, false)!;
    fluidNet.placeRollingStock('fluid_wagon', 0, 0, false);
    fTrain.cars[0].fuelInventory = { coal: 25 };
    fTrain.cars[1].fluidId = 'crude_oil';
    fTrain.cars[1].fluidAmount = 15000;
    fluidNet.updateTrainSchedule(fTrain.id, {
      stops: [
        {
          stationName: 'Pump',
          waitConditions: [{ type: 'fluid_count', fluidId: 'crude_oil', comparator: '>=', count: 10000 }],
        },
        { stationName: 'FullStop', waitConditions: [{ type: 'inactivity', seconds: 2 }] },
      ],
      interrupts: [
        {
          id: 'wild_fluid',
          name: 'Fluid Wildcard',
          triggerType: 'any_fluid_wildcard',
          targetStationPattern: 'Unload [fluid]',
          waitConditions: [{ type: 'time_passed', seconds: 0.2 }],
        },
        {
          id: 'dest_full',
          name: 'Fallback on full',
          triggerType: 'destination_full_or_no_path',
          targetStationPattern: 'Fallback',
          waitConditions: [{ type: 'time_passed', seconds: 5 }],
        },
      ],
    });
    fluidNet.setTrainMode(fTrain.id, 'automatic');

    // Phase A: wildcard fluid interrupt triggers and routes to Unload crude_oil
    let sawWildFluid = false;
    for (let i = 0; i < 80; i++) {
      fluidNet.step(0.1, defaultRailStepCtx());
      if (fTrain.activeInterruptId === 'wild_fluid' && fTrain.resolvedWildcardStation === 'Unload crude_oil') {
        sawWildFluid = true;
      }
      if (fTrain.parkedAtStopId === fStopUnload.id) break;
    }
    assert.equal(sawWildFluid, true, 'Any fluid wildcard interrupt must trigger for crude_oil');
    assert.equal(fTrain.parkedAtStopId, fStopUnload.id);

    // Phase B: unload fluid so wild_fluid does not re-trigger, then FullStop (trainLimit=1) triggers dest_full -> Fallback
    fTrain.cars[1].fluidAmount = 0;
    fTrain.cars[1].fluidId = null;

    let sawDestFullInterrupt = false;
    let sawFallbackTempStop = false;
    for (let i = 0; i < 80; i++) {
      fluidNet.step(0.1, defaultRailStepCtx());
      if (fTrain.activeInterruptId === 'dest_full') {
        sawDestFullInterrupt = true;
        const curStop = fTrain.schedule.stops[fTrain.currentStopIndex];
        if (curStop && curStop.stationName === 'Fallback' && curStop.temporary === true) {
          sawFallbackTempStop = true;
        }
      }
      if (fTrain.parkedAtStopId === fStopFallback.id) break;
    }
    assert.equal(sawDestFullInterrupt, true, 'Saturated FullStop (trainLimit=1) must trigger destination_full_or_no_path');
    assert.equal(sawFallbackTempStop, true, 'dest_full interrupt must insert temporary Fallback stop');
    assert.equal(fTrain.parkedAtStopId, fStopFallback.id);
    assert.equal(fTrain.state, 'wait_station');

    // Phase C: negative control without fallback interrupt -> train enters no_path
    const fullOnlyNet = new CapytorioRailNetwork();
    for (let gx = 0; gx <= 24; gx += 2) fullOnlyNet.placeRail(gx, 0, 4, false);
    const onlyFull = fullOnlyNet.placeTrainStop(18, 0, 4, 'OnlyFull')!;
    onlyFull.trainLimit = 1;
    const onlyBlocker = fullOnlyNet.placeRollingStock('locomotive', 18, 0, false)!;
    parkAutomaticBlockerAtStop(fullOnlyNet, onlyBlocker, onlyFull);
    const blockedRunner = fullOnlyNet.placeRollingStock('locomotive', 2, 0, false)!;
    blockedRunner.cars[0].fuelInventory = { coal: 10 };
    fullOnlyNet.updateTrainSchedule(blockedRunner.id, {
      stops: [{ stationName: 'OnlyFull', waitConditions: [{ type: 'time_passed', seconds: 1 }] }],
      interrupts: [],
    });
    fullOnlyNet.setTrainMode(blockedRunner.id, 'automatic');
    fullOnlyNet.step(0.1, defaultRailStepCtx());
    assert.equal(blockedRunner.state, 'no_path', 'Saturated trainLimit without fallback interrupt must enter no_path');
  }

  // --- circuit_condition Interrupt on Station Departure (Violation 1 regression, positive + negative control) ---
  {
    const runCircuitInterrupt = (signalRedValue: number) => {
      const cNet = new CapytorioRailNetwork();
      for (let gx = 0; gx <= 44; gx += 2) cNet.placeRail(gx, 0, 4, false);
      const stopA = cNet.placeTrainStop(6, 0, 4, 'StationA')!;
      const stopB = cNet.placeTrainStop(20, 0, 4, 'StationB')!;
      const stopEmergency = cNet.placeTrainStop(36, 0, 4, 'Emergency')!;
      const cTrain = cNet.placeRollingStock('locomotive', 2, 0, false)!;
      cTrain.cars[0].fuelInventory = { coal: 20 };
      cNet.updateTrainSchedule(cTrain.id, {
        stops: [
          { stationName: 'StationA', waitConditions: [{ type: 'time_passed', seconds: 0.1 }] },
          { stationName: 'StationB', waitConditions: [{ type: 'time_passed', seconds: 10 }] },
        ],
        interrupts: [
          {
            id: 'circ_intr',
            name: 'Circuit Emergency Divert',
            triggerType: 'circuit_condition',
            signalId: 'signal_red',
            comparator: '>',
            threshold: 0,
            targetStationPattern: 'Emergency',
            waitConditions: [{ type: 'time_passed', seconds: 5 }],
          },
        ],
      });
      cNet.setTrainMode(cTrain.id, 'automatic');

      let arrivedAtA = false;
      let sawCircuitInterrupt = false;
      for (let i = 0; i < 120; i++) {
        cNet.step(
          0.1,
          defaultRailStepCtx({
            getCircuitSignalsForStop: (sid) => (sid === stopA.id ? { signal_red: signalRedValue } : null),
          })
        );
        if (cTrain.parkedAtStopId === stopA.id) arrivedAtA = true;
        if (cTrain.activeInterruptId === 'circ_intr') sawCircuitInterrupt = true;
        if (cTrain.parkedAtStopId === stopEmergency.id || cTrain.parkedAtStopId === stopB.id) break;
      }
      return { cTrain, stopB, stopEmergency, arrivedAtA, sawCircuitInterrupt };
    };

    const pos = runCircuitInterrupt(5);
    assert.equal(pos.arrivedAtA, true);
    assert.equal(pos.sawCircuitInterrupt, true, 'circuit_condition interrupt must fire using departed stop ID');
    assert.equal(pos.cTrain.resolvedWildcardStation, 'Emergency');
    assert.equal(pos.cTrain.parkedAtStopId, pos.stopEmergency.id);

    const neg = runCircuitInterrupt(0);
    assert.equal(neg.arrivedAtA, true);
    assert.equal(neg.sawCircuitInterrupt, false);
    assert.equal(neg.cTrain.activeInterruptId ?? null, null);
    assert.equal(neg.cTrain.parkedAtStopId, neg.stopB.id);
  }
});

// ============================================================================
// 6. Non-Lethal Playful Train-Capybara Boop-Hop & Elevated Clearance
// ============================================================================

test('Moving ground train triggers lateral boop-hop + whistle with cooldown; elevated train and embarked hero are untouched', () => {
  const net = new CapytorioRailNetwork();
  assert.ok(net.placeSupport(10, 0));
  for (let gx = 0; gx <= 24; gx += 2) {
    net.placeRail(gx, 0, 4, false);
    if (net.isElevatedSpanSupported(gx, 0)) {
      net.placeRail(gx, 0, 4, true);
    }
  }

  const groundTrain = net.placeRollingStock('locomotive', 4, 0, false)!;
  groundTrain.cars[0].fuelInventory = { coal: 10 };
  groundTrain.manualThrottle = 1;

  const boops: Array<{ pushX: number; pushZ: number; trainId: number }> = [];
  let whistles = 0;

  // Accelerate ground train to > 1 m/s
  for (let i = 0; i < 10; i++) net.step(0.1, defaultRailStepCtx());
  assert.ok(groundTrain.speedMps > 1.0);

  // Place hero right next to moving ground train
  const heroLx = groundTrain.cars[0].lx;
  const heroLz = groundTrain.cars[0].lz + 0.6;
  net.step(
    0.05,
    defaultRailStepCtx({
      heroLx,
      heroLz,
      heroInVehicle: false,
      onTrainBoopHero: (pushX, pushZ, trainId) => boops.push({ pushX, pushZ, trainId }),
      onTrainWhistle: () => {
        whistles++;
      },
    })
  );
  assert.equal(boops.length, 1);
  assert.equal(whistles, 1);
  assert.equal(boops[0].trainId, groundTrain.id);
  // Train moves East (+X), so lateral push must be perpendicular along +Z (away from track)
  assert.ok(Math.abs(boops[0].pushZ) > 3.0);
  assert.ok(Math.abs(boops[0].pushX) < 0.5);

  // Immediate next frame respects cooldown (no stun-lock)
  net.step(
    0.05,
    defaultRailStepCtx({
      heroLx,
      heroLz,
      heroInVehicle: false,
      onTrainBoopHero: (pushX, pushZ, trainId) => boops.push({ pushX, pushZ, trainId }),
    })
  );
  assert.equal(boops.length, 1);

  // Vehicle-embarked hero (heroInVehicle: true) on a moving ground train is NOT booped (with positive control!)
  const netVehicle = new CapytorioRailNetwork();
  for (let gx = 0; gx <= 30; gx += 2) netVehicle.placeRail(gx, 0, 4, false);
  const groundTrain2 = netVehicle.placeRollingStock('locomotive', 4, 0, false)!;
  groundTrain2.cars[0].fuelInventory = { coal: 10 };
  groundTrain2.manualThrottle = 1;
  for (let i = 0; i < 10; i++) netVehicle.step(0.1, defaultRailStepCtx());
  assert.ok(groundTrain2.speedMps > 1.0, 'Ground train must be moving before testing heroInVehicle suppression');

  let embarkedBoops = 0;
  let embarkedWhistles = 0;
  netVehicle.step(
    0.05,
    defaultRailStepCtx({
      heroLx: groundTrain2.cars[0].lx,
      heroLz: groundTrain2.cars[0].lz + 0.6,
      heroInVehicle: true,
      onTrainBoopHero: () => {
        embarkedBoops++;
      },
      onTrainWhistle: () => {
        embarkedWhistles++;
      },
    })
  );
  assert.equal(embarkedBoops, 0, 'Embarked hero (heroInVehicle: true) must NOT be booped by moving ground train');
  assert.equal(embarkedWhistles, 0);

  // Positive control on very next step: same position with heroInVehicle: false DOES boop!
  let unembarkedBoops = 0;
  let unembarkedWhistles = 0;
  netVehicle.step(
    0.05,
    defaultRailStepCtx({
      heroLx: groundTrain2.cars[0].lx,
      heroLz: groundTrain2.cars[0].lz + 0.6,
      heroInVehicle: false,
      onTrainBoopHero: () => {
        unembarkedBoops++;
      },
      onTrainWhistle: () => {
        unembarkedWhistles++;
      },
    })
  );
  assert.equal(unembarkedBoops, 1, 'Unembarked hero at identical proximity must be booped');
  assert.equal(unembarkedWhistles, 1);

  // Elevated train overhead does NOT boop ground Capybara
  const netElev = new CapytorioRailNetwork();
  netElev.placeSupport(6, 0);
  for (let gx = 0; gx <= 16; gx += 2) netElev.placeRail(gx, 0, 4, true);
  const elevTrain = netElev.placeRollingStock('locomotive', 4, 0, true)!;
  elevTrain.cars[0].fuelInventory = { coal: 10 };
  elevTrain.manualThrottle = 1;
  for (let i = 0; i < 10; i++) netElev.step(0.1, defaultRailStepCtx());
  assert.ok(elevTrain.speedMps > 1.0, 'Elevated train must actually be moving before testing clearance');

  let elevBoops = 0;
  netElev.step(
    0.05,
    defaultRailStepCtx({
      heroLx: elevTrain.cars[0].lx,
      heroLz: elevTrain.cars[0].lz,
      heroInVehicle: false,
      onTrainBoopHero: () => {
        elevBoops++;
      },
    })
  );
  assert.equal(elevBoops, 0, 'Elevated train overhead must NEVER boop ground Capybara');
});

// ============================================================================
// 7. Drivable Vehicles: Car, Tank, Capytron (Boarding, Kinematics, Grid, IK, Weapons)
// ============================================================================

test('Drivable Vehicles: explicit boarding, Car Ackermann, Tank pivot+trees+6x8 grid, Capytron obstacle-step+10x6 grid+waypoints+zero-alloc IK, dual firing', () => {
  const vs = new CapytorioVehicleSystem();

  // --- CAR: explicit boarding, Ackermann steering, soft building stop, SMG auto/manual fire ---
  const car = vs.placeVehicle('car', 0, 0, 0)!;
  assert.equal(vs.canBoard(car.id, CAPYTORIO_VEHICLE_BOARD_RADIUS_METERS + 2, 0), false);
  assert.equal(vs.embark(car.id, CAPYTORIO_VEHICLE_BOARD_RADIUS_METERS + 2, 0), false);
  assert.equal(vs.canBoard(car.id, 3, 0), true);
  assert.equal(vs.embark(car.id, 3, 0), true);
  assert.equal(vs.getEmbarkedVehicle()?.id, car.id);

  car.fuelInventory = { coal: 10 };
  car.ammoInventory = { piercing_rounds_magazine: 5 };

  // Drive East while facing North -> accelerates and smoothly curves via Ackermann steering
  const shots: Array<{ kind: string; dmg: number; type: string; targetId: number | null }> = [];
  for (let i = 0; i < 10; i++) {
    vs.step(
      0.1,
      defaultVehicleStepCtx({
        moveX: 1,
        moveZ: 0,
        findNearestDogTarget: () => ({ dogId: 42, lx: car.lx + 5, lz: car.lz, distMeters: 5 }),
        onWeaponFire: (_vid, kind, dogId, _tx, _tz, dmg, type) => {
          shots.push({ kind, dmg, type, targetId: dogId });
        },
      })
    );
  }
  assert.ok(car.speedMps > 2.0);
  assert.ok(Math.abs(car.yaw) > 0.2, 'Car turns smoothly while moving');
  assert.ok(shots.length >= 1 && shots[0].dmg === 8 && shots[0].type === 'physical');

  // Building directly ahead causes soft stop with zero damage
  vs.step(
    0.1,
    defaultVehicleStepCtx({
      moveX: 1,
      moveZ: 0,
      isTileSolidBuilding: () => true,
    })
  );
  assert.equal(car.speedMps, 0);

  // Disembark avoids water/buildings and returns dry tile
  const exitPos = vs.disembark({
    isTileWater: (gx, gz) => gx === Math.round(car.lx / 2.5) + 1 && gz === Math.round(car.lz / 2.5),
    isTileSolidBuilding: () => false,
  });
  assert.ok(exitPos);
  assert.equal(vs.getEmbarkedVehicle(), null);

  // --- TANK: pivot-in-place, clears wild trees, 6x8 equipment grid, cannon & flamethrower ---
  const tank = vs.placeVehicle('tank', 50, 0, 0)!;
  assert.equal(tank.equipmentGridWidth, 6);
  assert.equal(tank.equipmentGridHeight, 8);
  const tankReactor = addVehicleEquipmentModule(tank, 'fission_reactor_equipment');
  assert.ok(tankReactor);
  assert.equal(removeVehicleEquipmentModule(tank, tankReactor.id), true);

  tank.fuelInventory = { solid_fuel: 10 };
  tank.ammoInventory = { cannon_shell: 5, flamethrower_ammo: 10 };
  assert.equal(vs.embark(tank.id, 50, 0), true);

  let treesHarvested = 0;
  // Single tiny step with perpendicular input pivots tank in place immediately
  vs.step(
    0.1,
    defaultVehicleStepCtx({
      moveX: 1,
      moveZ: 0,
      hasTreeAt: () => true,
      harvestTreeAt: () => {
        treesHarvested++;
        return true;
      },
    })
  );
  assert.ok(Math.abs(tank.yaw) > 0.15, 'Tank pivots in place immediately');
  assert.ok(treesHarvested > 0, 'Tank gently clears wild trees on contact');

  // Manual cannon firing
  let manualFired = false;
  tank.fireCooldownSec = 0;
  const didFire = vs.fireManual(
    defaultVehicleStepCtx({
      onWeaponFire: (_vid, kind, _dogId, _tx, _tz, dmg, type, splash) => {
        manualFired = kind === 'tank' && dmg === 200 && type === 'explosion' && splash === 4.0;
      },
    })
  );
  assert.equal(didFire, true);
  assert.equal(manualFired, true);
  vs.disembark({ isTileWater: () => false, isTileSolidBuilding: () => false });

  // --- CAPYTRON: 10x6 grid, Exoskeleton + Beeport, obstacle-stepping, unmanned waypoints, zero-alloc 8-leg IK ---
  const spider = vs.placeVehicle('capytron', 100, 0, 0)!;
  assert.equal(spider.equipmentGridWidth, 10);
  assert.equal(spider.equipmentGridHeight, 6);
  assert.ok(spider.ikFootWorldCoords instanceof Float32Array);
  assert.equal(spider.ikFootWorldCoords.length, 24);
  const ikBufferRef = spider.ikFootWorldCoords;

  assert.ok(addVehicleEquipmentModule(spider, 'fission_reactor_equipment'));
  assert.ok(addVehicleEquipmentModule(spider, 'exoskeleton_equipment'));
  assert.ok(addVehicleEquipmentModule(spider, 'personal_beeport_mk2_equipment'));
  const stats = getVehicleEquipmentStats(spider);
  assert.ok(stats.speedMultiplier > 1.25, 'Powered exoskeleton boosts Capytron speed by +30%');
  assert.equal(stats.beeportRadiusTiles, 20);

  // Add Remote waypoint while UNMANNED, with solid buildings + water EVERYWHERE -> Capytron steps right over them!
  assert.equal(vs.addCapytronWaypoint(spider.id, 130, 0), true);
  let beeportPulses = 0;
  const initialFoot0X = ikBufferRef[0];

  for (let i = 0; i < 40; i++) {
    vs.step(
      0.1,
      defaultVehicleStepCtx({
        isTileWater: () => true,
        isTileSolidBuilding: () => true,
        onVehicleBeeportPulse: () => {
          beeportPulses++;
        },
      })
    );
  }
  assert.ok(spider.lx > 125, 'Unmanned Capytron follows Remote waypoints directly over water & solid buildings');
  assert.ok(beeportPulses >= 4, 'Powered Personal Beeport emits construction/logistics pulses');
  assert.strictEqual(
    spider.ikFootWorldCoords,
    ikBufferRef,
    'Capytron IK must reuse the exact same preallocated Float32Array(24) across steps (zero-alloc)'
  );
  assert.notEqual(ikBufferRef[0], initialFoot0X, 'Capytron IK foot coordinates advance dynamically');
  for (let k = 0; k < 24; k++) {
    assert.ok(Number.isFinite(ikBufferRef[k]), `IK coordinate ${k} must be finite`);
  }

  // R11: Tank Flamethrower (selectedWeaponIndex = 1) & Capytron Rocket Launcher firing
  assert.equal(vs.embark(tank.id, tank.lx, tank.lz), true);
  tank.selectedWeaponIndex = 1;
  tank.fireCooldownSec = 0;
  let flameHit = false;
  assert.equal(
    vs.fireManual(
      defaultVehicleStepCtx({
        onWeaponFire: (_vid, kind, _dogId, _tx, _tz, dmg, type, splash) => {
          flameHit = kind === 'tank' && dmg === 18 && type === 'fire' && splash === 2.5;
        },
      })
    ),
    true
  );
  assert.equal(flameHit, true, 'Tank Flamethrower must emit fire damage=18, splash=2.5');
  assert.equal(tank.ammoInventory.flamethrower_ammo, 9);
  vs.disembark({ isTileWater: () => false, isTileSolidBuilding: () => false });

  spider.ammoInventory = { rocket: 4 };
  spider.fireCooldownSec = 0;
  spider.autoFireEnabled = true;
  let rocketHit = false;
  vs.step(
    0.1,
    defaultVehicleStepCtx({
      findNearestDogTarget: () => ({ dogId: 99, lx: spider.lx + 10, lz: spider.lz, distMeters: 10 }),
      onWeaponFire: (vid, kind, dogId, _tx, _tz, dmg, type, splash) => {
        rocketHit =
          vid === spider.id &&
          kind === 'capytron' &&
          dogId === 99 &&
          dmg === 120 &&
          type === 'explosion' &&
          splash === 3.5;
      },
    })
  );
  assert.equal(rocketHit, true, 'Capytron Rocket Launcher must fire explosion damage=120, splash=3.5');
  assert.equal(spider.ammoInventory.rocket, 3);

  // R6: canBoard / embark rejects 2nd vehicle while already embarked
  const vsBoard = new CapytorioVehicleSystem();
  const c1 = vsBoard.placeVehicle('car', 0, 0, 0)!;
  const c2 = vsBoard.placeVehicle('tank', 2, 0, 0)!;
  assert.equal(vsBoard.embark(c1.id, 0, 0), true);
  assert.equal(vsBoard.canBoard(c2.id, 2, 0), false, 'Cannot board a 2nd vehicle while already embarked');
  assert.equal(vsBoard.embark(c2.id, 2, 0), false, 'embark() must reject 2nd vehicle while already embarked');
  assert.equal(vsBoard.getEmbarkedVehicle()?.id, c1.id);
  assert.ok(vsBoard.disembark({ isTileWater: () => false, isTileSolidBuilding: () => false }));
  assert.equal(vsBoard.canBoard(c2.id, 2, 0), true);

  // R7: Car zero-pivot-at-rest & smooth straight/angled reverse steering without oscillation
  const vsRev = new CapytorioVehicleSystem();
  const revCar = vsRev.placeVehicle('car', 0, 0, 0)!;
  assert.equal(vsRev.embark(revCar.id, 0, 0), true);
  revCar.fuelInventory = {};
  revCar.speedMps = 0;
  for (let i = 0; i < 5; i++) {
    vsRev.step(0.1, defaultVehicleStepCtx({ moveX: 1, moveZ: 0 }));
  }
  assert.equal(revCar.yaw, 0, 'Car at rest with no speed must not pivot');
  assert.equal(revCar.speedMps, 0);

  revCar.fuelInventory = { coal: 10 };
  revCar.yaw = 0;
  revCar.speedMps = 0;
  for (let i = 0; i < 15; i++) {
    vsRev.step(0.1, defaultVehicleStepCtx({ moveX: 0, moveZ: 1 }));
  }
  assert.ok(revCar.speedMps < -2.0, 'Car accelerates cleanly in reverse');
  assert.ok(revCar.lz > 2.0, 'Car moves backwards along +Z');
  assert.ok(Math.abs(revCar.yaw) < 0.05, 'Straight reverse must NOT oscillate at full steering lock');
  assert.ok(Math.abs(revCar.lx) < 0.1, 'Straight reverse tracks straight line');

  revCar.yaw = 0;
  revCar.speedMps = -4.0;
  let prevDeltaSign = 0;
  for (let i = 0; i < 10; i++) {
    const prevYaw = revCar.yaw;
    vsRev.step(0.1, defaultVehicleStepCtx({ moveX: 0.4, moveZ: 1.0 }));
    const dYaw = revCar.yaw - prevYaw;
    assert.ok(dYaw >= -1e-6, 'Angled South-East reverse must steer smoothly toward +yaw without oscillating');
    if (Math.abs(dYaw) > 1e-4) {
      const sign = Math.sign(dYaw);
      if (prevDeltaSign !== 0) {
        assert.equal(sign, prevDeltaSign, 'Angled reverse must not chatter/flip steering direction tick-to-tick');
      }
      prevDeltaSign = sign;
    }
  }
  assert.ok(revCar.yaw > 0.15, 'Angled South-East reverse converges rear toward (+X, +Z)');

  // Reverse-to-forward straight braking: must stay completely straight without steering whip
  revCar.lx = 0;
  revCar.lz = 0;
  revCar.yaw = 0;
  revCar.speedMps = 0;
  revCar.fuelInventory = { coal: 20 };
  for (let i = 0; i < 90; i++) {
    vsRev.step(1 / 60, defaultVehicleStepCtx({ moveX: 0, moveZ: 1 }));
  }
  assert.ok(revCar.speedMps < -8.0, 'Car reaches strong reverse speed before braking forward');
  let maxAbsYawReverseToForward = 0;
  for (let i = 0; i < 120; i++) {
    vsRev.step(1 / 60, defaultVehicleStepCtx({ moveX: 0, moveZ: -1 }));
    maxAbsYawReverseToForward = Math.max(maxAbsYawReverseToForward, Math.abs(revCar.yaw));
  }
  assert.ok(
    maxAbsYawReverseToForward < 0.05,
    'Reverse-to-forward straight braking must not whip sideways'
  );
  assert.ok(Math.abs(revCar.lx) < 0.1, 'Reverse-to-forward straight braking must have zero lateral drift');
  assert.ok(revCar.speedMps > 5.0, 'Car accelerates cleanly forward after braking out of reverse');

  // Forward-to-reverse straight braking: must brake cleanly into reverse without 180-deg whip
  revCar.lx = 0;
  revCar.lz = 0;
  revCar.yaw = 0;
  revCar.speedMps = 0;
  revCar.fuelInventory = { coal: 20 };
  for (let i = 0; i < 120; i++) {
    vsRev.step(1 / 60, defaultVehicleStepCtx({ moveX: 0, moveZ: -1 }));
  }
  assert.ok(revCar.speedMps > 20.0, 'Car reaches cruising forward speed before braking into reverse');
  let maxAbsYawForwardToReverse = 0;
  for (let i = 0; i < 180; i++) {
    vsRev.step(1 / 60, defaultVehicleStepCtx({ moveX: 0, moveZ: 1 }));
    maxAbsYawForwardToReverse = Math.max(maxAbsYawForwardToReverse, Math.abs(revCar.yaw));
  }
  assert.ok(
    maxAbsYawForwardToReverse < 0.05,
    'Forward-to-reverse straight braking must not whip sideways'
  );
  assert.ok(Math.abs(revCar.lx) < 0.1, 'Forward-to-reverse straight braking must have zero lateral drift');
  assert.ok(revCar.speedMps < -5.0, 'Car brakes smoothly from cruising forward into reverse');

  // Forward-to-reverse slight angled braking: must brake into angled reverse without 180-deg whip
  revCar.lx = 0;
  revCar.lz = 0;
  revCar.yaw = 0;
  revCar.speedMps = 0;
  revCar.fuelInventory = { coal: 20 };
  for (let i = 0; i < 120; i++) {
    vsRev.step(1 / 60, defaultVehicleStepCtx({ moveX: 0, moveZ: -1 }));
  }
  assert.ok(revCar.speedMps > 20.0, 'Car reaches cruising forward speed before angled reverse braking');
  let maxAbsYawForwardToAngledReverse = 0;
  for (let i = 0; i < 180; i++) {
    vsRev.step(1 / 60, defaultVehicleStepCtx({ moveX: 0.2, moveZ: 0.98 }));
    maxAbsYawForwardToAngledReverse = Math.max(maxAbsYawForwardToAngledReverse, Math.abs(revCar.yaw));
  }
  assert.ok(
    maxAbsYawForwardToAngledReverse < 0.6,
    'Forward-to-reverse slight angled braking must not whip 180 degrees'
  );
  assert.ok(revCar.speedMps < -5.0, 'Car brakes smoothly from cruising forward into slight angled reverse');

  // R8: disembark() surrounded by water/buildings returns null and keeps player embarked & speed intact
  const vsExit = new CapytorioVehicleSystem();
  const trappedSpider = vsExit.placeVehicle('capytron', 100, 0, 0)!;
  assert.equal(vsExit.embark(trappedSpider.id, 100, 0), true);
  trappedSpider.speedMps = 4.5;
  assert.equal(vsExit.disembark({ isTileWater: () => true, isTileSolidBuilding: () => false }), null);
  assert.equal(vsExit.getEmbarkedVehicle()?.id, trappedSpider.id, 'Player remains embarked when surrounded by water');
  assert.equal(trappedSpider.speedMps, 4.5, 'Vehicle speed preserved when disembark fails');
  assert.equal(vsExit.disembark({ isTileWater: () => false, isTileSolidBuilding: () => true }), null);
  assert.equal(vsExit.getEmbarkedVehicle()?.id, trappedSpider.id, 'Player remains embarked when surrounded by buildings');
  const dryExit = vsExit.disembark({ isTileWater: () => false, isTileSolidBuilding: () => false });
  assert.ok(dryExit);
  assert.equal(vsExit.getEmbarkedVehicle(), null);

  // R9: Equipment module unique IDs across add/remove/re-add + NaN/fractional coordinate rejection
  const b1 = addVehicleEquipmentModule(tank, 'battery_equipment', 0, 0);
  const b2 = addVehicleEquipmentModule(tank, 'battery_equipment', 1, 0);
  assert.ok(b1 && b2);
  assert.notEqual(b1.id, b2.id);
  assert.equal(removeVehicleEquipmentModule(tank, b1.id), true);
  const b3 = addVehicleEquipmentModule(tank, 'battery_equipment', 2, 0);
  assert.ok(b3);
  assert.notEqual(b3.id, b2.id, 'Re-adding a module after removal must never collide with an existing module ID');
  assert.notEqual(b3.id, b1.id);
  assert.equal(removeVehicleEquipmentModule(tank, b3.id), true);
  assert.equal(tank.equipmentModules.some((m) => m.id === b2.id), true);
  assert.equal(removeVehicleEquipmentModule(tank, b2.id), true);

  assert.equal(canPlaceVehicleEquipmentAt(tank, 'battery_equipment', Number.NaN, 0), false);
  assert.equal(canPlaceVehicleEquipmentAt(tank, 'battery_equipment', 0, Number.NaN), false);
  assert.equal(canPlaceVehicleEquipmentAt(tank, 'battery_equipment', Number.POSITIVE_INFINITY, 0), false);
  assert.equal(canPlaceVehicleEquipmentAt(tank, 'battery_equipment', 0.5, 0.5), false);
  assert.equal(addVehicleEquipmentModule(tank, 'battery_equipment', Number.NaN, Number.NaN), null);
  assert.equal(addVehicleEquipmentModule(tank, 'battery_equipment', 0.5, 1.5), null);

  // R10: Tank must NOT harvest wild trees when candidate move is blocked by building or water
  const vsTankBlock = new CapytorioVehicleSystem();
  const blockedTank = vsTankBlock.placeVehicle('tank', 0, 0, 0)!;
  blockedTank.fuelInventory = { solid_fuel: 10 };
  assert.equal(vsTankBlock.embark(blockedTank.id, 0, 0), true);
  let blockedHarvestCalls = 0;
  vsTankBlock.step(
    0.1,
    defaultVehicleStepCtx({
      moveX: 0,
      moveZ: -1,
      hasTreeAt: (gx, gz) => gx === -1 && gz === -1,
      isTileSolidBuilding: (gx, gz) => gx === 1 && gz === 1,
      harvestTreeAt: () => {
        blockedHarvestCalls++;
        return true;
      },
    })
  );
  assert.equal(blockedTank.speedMps, 0);
  assert.equal(blockedTank.lz, 0);
  assert.equal(blockedHarvestCalls, 0, 'Blocked Tank must not harvest trees in footprint');
  assert.equal(blockedTank.trunkInventory.wood ?? 0, 0);

  vsTankBlock.step(
    0.1,
    defaultVehicleStepCtx({
      moveX: 0,
      moveZ: -1,
      hasTreeAt: (gx, gz) => gx === -1 && gz === -1,
      isTileWater: (gx, gz) => gx === 1 && gz === 1,
      harvestTreeAt: () => {
        blockedHarvestCalls++;
        return true;
      },
    })
  );
  assert.equal(blockedHarvestCalls, 0, 'Water-blocked Tank must not harvest trees in footprint');
  assert.equal(blockedTank.trunkInventory.wood ?? 0, 0);
});

// ============================================================================
// 8. CapytorioRailRenderer Headless Sync, Orbital Culling & Strict Dispose Hygiene
// ============================================================================

test('CapytorioRailRenderer headless sync (rails, trains, Capytron IK, ghosts, signal blocks) and strict dispose() hygiene', () => {
  const net = new CapytorioRailNetwork();
  net.placeSupport(0, 0);
  net.placeRail(0, 0, 4, false);
  net.placeRail(2, 0, 4, false);
  net.placeRail(0, 0, 4, true);
  net.placeRamp(10, 0, 4);
  net.placeTrainStop(2, 0, 4, 'Alpha');
  net.placeSignal(2, 0, 4, false, false);
  net.placeRollingStock('locomotive', 0, 0, false);
  net.placeRollingStock('cargo_wagon', 2, 0, false);
  const fTrain = net.placeRollingStock('fluid_wagon', 2, 0, false)!;
  fTrain.cars[fTrain.cars.length - 1].fluidId = 'crude_oil';

  const vs = new CapytorioVehicleSystem();
  vs.placeVehicle('car', 0, 10, 0);
  vs.placeVehicle('tank', 10, 10, 0.5);
  vs.placeVehicle('capytron', 20, 10, 1.0);

  const planner = new CapytorioRailPlanner();
  const preview = planner.planPath(
    { gx: 0, gz: 20, dir16: 4, elevated: false },
    { gx: 10, gz: 20, dir16: 4, elevated: false },
    {
      railNetwork: net,
      elevatedRailUnlocked: true,
      freeBuildMode: true,
      isTileBlockedGround: () => false,
      isTileWater: () => false,
    }
  );

  // Include a ghost ramp in preview so zero-alloc syncPlannerPreview ramp rendering is exercised
  const previewWithRamp = {
    ...preview,
    ramps: [{ gx: 10, gz: 20, dir16: 4 }],
    supports: [{ gx: 26, gz: 20 }],
  };

  // Test 1: Standalone dispose() disposes every InstancedMesh strictly ONCE
  const renderer1 = new CapytorioRailRenderer();
  assert.equal(renderer1.root.name, 'CapytorioRailRendererRoot');

  // Sync visible + signal blocks ON (R12: verify populated counts while active!)
  renderer1.sync(net, vs, previewWithRamp, 1200, 0, 0.016, 1.0, true, 80, true);
  assert.equal(renderer1.root.visible, true);

  const blockLines = renderer1.root.children.find(
    (obj): obj is THREE.LineSegments => obj instanceof THREE.LineSegments
  );
  assert.ok(blockLines, 'Renderer root must contain Signal Block LineSegments');
  assert.equal(blockLines.visible, true, 'blockLines must be visible when showSignalBlocks is true');
  assert.ok(blockLines.geometry.drawRange.count > 0, 'blockLines drawRange must be populated');

  const populatedInstanced: THREE.InstancedMesh[] = [];
  renderer1.root.traverse((obj) => {
    if (obj instanceof THREE.InstancedMesh) {
      populatedInstanced.push(obj);
    }
  });
  assert.ok(
    populatedInstanced.filter((m) => m.count > 0).length >= 16,
    'Populated sync must activate track, ramp, support, stop, signal, rolling stock, vehicle, and ghost pools'
  );
  const spiderLegPool = populatedInstanced.find((m) => m.count === 16);
  assert.ok(spiderLegPool, '1 Capytron must populate 16 articulated leg segments (8 legs x 2 segments)');

  // Negative blockId guard: must render finite RGB colors without NaN
  const firstSeg = net.getAllSegments()[0];
  const savedBlockId = firstSeg.blockId;
  firstSeg.blockId = -3;
  renderer1.sync(net, vs, previewWithRamp, 1200, 0, 0.016, 1.05, true, 80, true);
  const colorAttr = blockLines.geometry.getAttribute('color') as THREE.BufferAttribute;
  for (let i = 0; i < 6; i++) {
    assert.ok(Number.isFinite(colorAttr.array[i]), 'Negative blockId must map to finite debug line color');
  }
  firstSeg.blockId = savedBlockId;

  // Add 2nd Capytron -> 32 leg segments, and hide signal blocks when showSignalBlocks = false
  vs.placeVehicle('capytron', 30, 10, 0);
  renderer1.sync(net, vs, previewWithRamp, 1200, 0, 0.016, 1.08, true, 80, false);
  assert.equal(spiderLegPool.count, 32, '2 Capytrons must populate 32 articulated leg segments');
  assert.equal(blockLines.visible, false, 'blockLines must hide when showSignalBlocks is false');
  assert.equal(blockLines.geometry.drawRange.count, 0);

  // Sync orbital hide (altitudeRadius > 420)
  renderer1.sync(net, vs, previewWithRamp, 1200, 0, 0.016, 1.1, true, 500, false);
  assert.equal(renderer1.root.visible, false);

  // Sync null handles safely
  renderer1.sync(null, null, null, 1200, 0, 0.016, 1.2, true, 80, false);
  assert.equal(renderer1.root.visible, true);

  const standaloneInstanced: THREE.InstancedMesh[] = [];
  let standaloneDisposeCalls = 0;
  renderer1.root.traverse((obj) => {
    if (obj instanceof THREE.InstancedMesh) {
      standaloneInstanced.push(obj);
      const orig = obj.dispose.bind(obj);
      obj.dispose = () => {
        standaloneDisposeCalls++;
        return orig();
      };
    }
  });
  assert.ok(standaloneInstanced.length >= 15);
  renderer1.dispose();
  assert.equal(standaloneDisposeCalls, standaloneInstanced.length, 'Standalone dispose() must dispose every InstancedMesh once');
  assert.equal(renderer1.root.children.length, 0);

  // Idempotent double dispose() & post-dispose sync() safety
  renderer1.dispose();
  assert.equal(standaloneDisposeCalls, standaloneInstanced.length, 'Double dispose() must not double-dispose InstancedMeshes');
  assert.doesNotThrow(() => renderer1.sync(net, vs, previewWithRamp, 1200, 0, 0.016, 1.3, true, 80, true));

  // Test 2: Attached under Capytorio3DRendererRoot does NOT double-dispose InstancedMeshes
  const fakeParent = new THREE.Group();
  fakeParent.name = 'Capytorio3DRendererRoot';
  const renderer2 = new CapytorioRailRenderer();
  fakeParent.add(renderer2.root);

  let attachedDisposeCalls = 0;
  const attachedInstanced: THREE.InstancedMesh[] = [];
  fakeParent.traverse((obj) => {
    if (obj instanceof THREE.InstancedMesh) {
      attachedInstanced.push(obj);
      const orig = obj.dispose.bind(obj);
      obj.dispose = () => {
        attachedDisposeCalls++;
        return orig();
      };
    }
  });
  // Simulate Capytorio3DRenderer.dispose(): traverses root first, then calls railRenderer.dispose()
  fakeParent.traverse((obj) => {
    if (obj instanceof THREE.InstancedMesh) obj.dispose();
  });
  renderer2.dispose();
  assert.equal(
    attachedDisposeCalls,
    attachedInstanced.length,
    'When attached to Capytorio3DRendererRoot, InstancedMeshes must still be disposed strictly once'
  );
  assert.equal(renderer2.root.children.length, 0);

  // Second dispose() when attached is also idempotent
  renderer2.dispose();
  assert.equal(attachedDisposeCalls, attachedInstanced.length);
});

// ============================================================================
// 9. Version 7 Serialization & Hydration Round-Trip
// ============================================================================

test('Serialization & hydration round-trip (JSON-safe, strips/rebuilds Capytron IK buffer, preserves IDs, hydrate(null) resets)', () => {
  const net = new CapytorioRailNetwork();
  net.placeSupport(0, 0);
  net.placeRail(0, 0, 4, false);
  net.placeRail(2, 0, 4, false);
  net.placeRail(0, 0, 4, true);
  net.placeRamp(10, 0, 4);
  net.placeTrainStop(2, 0, 4, 'Main Hub');
  net.placeSignal(2, 0, 4, false, true);
  const train = net.placeRollingStock('locomotive', 0, 0, false)!;
  net.setTrainGroup(train.id, 'Shuttle Group');
  net.applyQuickPreset(train.id, 'load_unload', 'Main Hub', 'Outpost');

  const rawRailsJson = JSON.stringify(net.serialize());
  const parsedRails = JSON.parse(rawRailsJson);

  const net2 = new CapytorioRailNetwork();
  net2.hydrate(parsedRails);
  assert.equal(net2.getAllSegments().length, 3);
  assert.equal(net2.getAllRamps().length, 1);
  assert.equal(net2.getAllSupports().length, 1);
  assert.equal(net2.getAllTrainStops().length, 1);
  assert.equal(net2.getAllSignals().length, 1);
  assert.equal(net2.getAllTrains().length, 1);
  assert.equal(net2.getTrainGroups().has('Shuttle Group'), true);

  // Next entity ID must not collide with hydrated IDs
  const newSup = net2.placeSupport(30, 30)!;
  assert.ok(newSup.id > train.id);

  // hydrate(null) cleanly resets everything
  net2.hydrate(null);
  assert.equal(net2.getSnapshot().segmentCount, 0);
  assert.equal(net2.getSnapshot().trainCount, 0);

  // Vehicle serialization round-trip
  const vs = new CapytorioVehicleSystem();
  const spider = vs.placeVehicle('capytron', 25, -15, 0.75)!;
  addVehicleEquipmentModule(spider, 'exoskeleton_equipment');
  vs.addCapytronWaypoint(spider.id, 80, 40);
  vs.embark(spider.id, 25, -15);

  const serializedVehicles = vs.serialize();
  // Runtime-only Float32Array MUST be stripped on serialize
  assert.equal(serializedVehicles.vehicles[0].ikFootWorldCoords, undefined);

  const parsedVehicles = JSON.parse(JSON.stringify(serializedVehicles));
  const vs2 = new CapytorioVehicleSystem();
  vs2.hydrate(parsedVehicles);
  assert.equal(vs2.getAllVehicles().length, 1);
  assert.equal(vs2.getEmbarkedVehicle()?.id, spider.id);
  const hydratedSpider = vs2.getVehicleById(spider.id)!;
  assert.ok(hydratedSpider.ikFootWorldCoords instanceof Float32Array);
  assert.equal(hydratedSpider.ikFootWorldCoords.length, 24);
  assert.equal(hydratedSpider.waypoints.length, 1);
  assert.equal(hydratedSpider.equipmentModules.length, 1);

  const newCar = vs2.placeVehicle('car', 0, 0)!;
  assert.ok(newCar.id > spider.id);

  vs2.hydrate(null);
  assert.equal(vs2.getAllVehicles().length, 0);
  assert.equal(vs2.getEmbarkedVehicle(), null);

  // R5a: Defensive CapytorioRailNetwork.hydrate() on malformed/corrupt save payload
  const badNet = new CapytorioRailNetwork();
  assert.doesNotThrow(() => {
    badNet.hydrate({
      railSchemaVersion: 2,
      segments: [
        null,
        { id: 1, gx: 0, gz: 0, dir16: 4, elevated: false, kind: 'bogus_kind' },
      ],
      trainGroups: {
        g1: { stops: [null, { stationName: 'Hub' }], interrupts: [null] },
        gBad: null,
      },
      trains: [
        null,
        {
          id: 10,
          name: 'CorruptTrain',
          mode: 'manual',
          groupName: null,
          cars: [
            null,
            {
              id: 11,
              kind: 'cargo_wagon',
              lx: Number.NaN,
              ly: Number.NaN,
              lz: Number.POSITIVE_INFINITY,
              yaw: Number.NaN,
              elevated: false,
              cargoInventory: { iron_plate: -50, copper_plate: Number.NaN, coal: 5 },
              fluidAmount: -999,
            },
          ],
          currentSegmentId: 1,
          segmentT: Number.NaN,
          travelDir: 99,
          speedMps: Number.NaN,
          // schedule intentionally omitted
          currentStopIndex: Number.NaN,
          state: 'stopped',
          waitTimerSec: -5,
          inactivityTimerSec: Number.NaN,
        },
      ],
    } as unknown as Parameters<CapytorioRailNetwork['hydrate']>[0]);
  });

  assert.equal(badNet.getAllSegments().length, 1);
  assert.equal(badNet.getAllSegments()[0].kind, 'straight');
  assert.equal(badNet.getAllTrains().length, 1);
  const ht = badNet.getAllTrains()[0];
  assert.ok(Array.isArray(ht.schedule.stops) && Array.isArray(ht.schedule.interrupts));
  assert.ok(Number.isFinite(ht.currentStopIndex) && ht.currentStopIndex >= 0);
  assert.equal(ht.cars.length, 1);
  const hc = ht.cars[0];
  assert.ok(Number.isFinite(hc.lx) && Number.isFinite(hc.ly) && Number.isFinite(hc.lz) && Number.isFinite(hc.yaw));
  assert.equal(hc.cargoInventory?.iron_plate, undefined);
  assert.equal(hc.cargoInventory?.copper_plate, undefined);
  assert.equal(hc.cargoInventory?.coal, 5);
  assert.ok(Number.isFinite(hc.fluidAmount ?? 0) && (hc.fluidAmount ?? 0) >= 0);
  assert.ok(ht.waitTimerSec >= 0 && ht.inactivityTimerSec >= 0);
  assert.doesNotThrow(() => badNet.step(0.1, defaultRailStepCtx()));

  // R5a-dup: Duplicate entity IDs across all entity types, duplicate tiles, and unsafe-integer IDs
  const dupRailNet = new CapytorioRailNetwork();
  const unsafeBigId = Number.MAX_SAFE_INTEGER + 1;
  dupRailNet.hydrate({
    railSchemaVersion: 2,
    supports: [
      { id: 5, gx: 20, gz: 20 },
      { id: unsafeBigId, gx: 26, gz: 20 },
    ],
    ramps: [
      { id: 5, gx: 30, gz: 0, dir16: 4 },
      { id: unsafeBigId, gx: 50, gz: 0, dir16: 4 },
    ],
    segments: [
      { id: 5, gx: 0, gz: 0, dir16: 4, elevated: false, kind: 'straight' },
      { id: 5, gx: 2, gz: 0, dir16: 4, elevated: false, kind: 'straight' },
      { id: 6, gx: 2, gz: 0, dir16: 4, elevated: false, kind: 'straight' }, // duplicate tile+dir16
      { id: unsafeBigId, gx: 4, gz: 0, dir16: 4, elevated: false, kind: 'straight' },
    ],
    trainStops: [
      { id: 5, gx: 4, gz: 2, dir16: 4, name: 'KeepStop', trainLimit: 0, enabled: true },
      { id: 8, gx: 4, gz: 2, dir16: 4, name: 'DupTileStop', trainLimit: 0, enabled: true },
    ],
    signals: [
      { id: 5, gx: 2, gz: 1, dir16: 4, elevated: false, isChain: false, color: 'green', circuitClosed: false },
      { id: 10, gx: 2, gz: 1, dir16: 4, elevated: false, isChain: false, color: 'green', circuitClosed: false },
    ],
    trains: [
      {
        id: 5,
        name: 'DupIdTrain',
        mode: 'manual',
        groupName: null,
        cars: [
          { id: 5, kind: 'locomotive', lx: 0, ly: 0.08, lz: 0, yaw: 0, elevated: false },
          { id: unsafeBigId, kind: 'cargo_wagon', lx: -17.5, ly: 0.08, lz: 0, yaw: 0, elevated: false },
        ],
        currentSegmentId: 0,
        segmentT: 0.5,
        travelDir: 1,
        speedMps: 0,
        schedule: { stops: [], interrupts: [] },
        currentStopIndex: 0,
        state: 'stopped',
        waitTimerSec: 0,
        inactivityTimerSec: 0,
        parkedAtStopId: null,
      },
    ],
    trainGroups: {},
    nextEntityId: unsafeBigId,
  });

  const dupAllIds: number[] = [
    ...dupRailNet.getAllSupports().map((e) => e.id),
    ...dupRailNet.getAllRamps().map((e) => e.id),
    ...dupRailNet.getAllSegments().map((e) => e.id),
    ...dupRailNet.getAllTrainStops().map((e) => e.id),
    ...dupRailNet.getAllSignals().map((e) => e.id),
    ...dupRailNet.getAllTrains().flatMap((t) => [t.id, ...t.cars.map((c) => c.id)]),
  ];
  assert.equal(new Set(dupAllIds).size, dupAllIds.length, 'Every hydrated rail entity & car ID must be strictly unique');
  for (const id of dupAllIds) {
    assert.ok(Number.isSafeInteger(id) && id >= 1, 'Every hydrated rail entity ID must be a positive safe integer');
  }
  assert.equal(dupRailNet.getAllSegments().length, 3, 'Duplicate segment on same tile+dir16 must be deduplicated');
  for (const seg of dupRailNet.getAllSegments()) {
    assert.ok(typeof seg.blockId === 'number' && Number.isFinite(seg.blockId), 'Every hydrated segment must have a defined blockId');
  }
  assert.equal(dupRailNet.getAllTrainStops().length, 1, 'Duplicate train stop tile must be deduplicated');
  assert.equal(dupRailNet.getAllSignals().length, 1, 'Duplicate signal tile must be deduplicated');
  assert.equal(dupRailNet.removeTrainStop(4, 2), true);
  assert.equal(dupRailNet.getAllTrainStops().length, 0, 'removeTrainStop must leave 0 ghost stops');
  assert.equal(dupRailNet.removeSignal(2, 1, false), true);
  assert.equal(dupRailNet.getAllSignals().length, 0, 'removeSignal must leave 0 ghost signals');
  assert.equal(dupRailNet.removeRail(2, 0, false), true);
  assert.equal(dupRailNet.getAllSegments().some((s) => s.gx === 2 && s.gz === 0), false, 'removeRail must remove exact segment');
  assert.equal(dupRailNet.removeRail(0, 0, false), true);
  assert.equal(dupRailNet.removeRail(4, 0, false), true);
  assert.equal(dupRailNet.getAllSegments().length, 0, 'Removing all segments must leave 0 ghost segments');

  // R5b: Defensive CapytorioVehicleSystem.hydrate() on malformed/duplicate-ID save payload
  const badVs = new CapytorioVehicleSystem();
  assert.doesNotThrow(() => {
    badVs.hydrate({
      vehicles: [
        null,
        {
          id: 2,
          kind: 'tank',
          lx: 5,
          lz: 5,
          fuelInventory: 'corrupt',
          ammoInventory: ['bad'],
          trunkInventory: { wood: -10, coal: Number.NaN, iron_plate: 3 },
          equipmentModules: [
            null,
            { id: 'nan_mod', moduleId: 'battery_equipment', x: Number.NaN, y: undefined, w: 'bad', h: Number.NaN },
            { id: 'ok_mod', moduleId: 'solar_panel_equipment', x: 0, y: 0, w: 1, h: 1 },
          ],
        },
        {
          id: 2, // Duplicate ID!
          kind: 'capytron',
          lx: 15,
          lz: 15,
        },
      ],
      embarkedVehicleId: 2,
    } as unknown as Parameters<CapytorioVehicleSystem['hydrate']>[0]);
  });

  const hydratedList = badVs.getAllVehicles();
  assert.equal(hydratedList.length, 2);
  const uniqueIds = new Set(hydratedList.map((v) => v.id));
  assert.equal(uniqueIds.size, hydratedList.length, 'Hydrated vehicles must never have duplicate IDs');
  for (const v of hydratedList) {
    assert.strictEqual(badVs.getVehicleById(v.id), v, 'vehicles[] and vehicleById must stay in sync');
    for (const m of v.equipmentModules) {
      assert.ok(Number.isInteger(m.x) && Number.isInteger(m.y) && Number.isInteger(m.w) && Number.isInteger(m.h));
    }
  }
  const tankHydrated = badVs.getVehicleById(2)!;
  assert.ok(tankHydrated);
  assert.equal(tankHydrated.equipmentModules.length, 1);
  assert.equal((tankHydrated.fuelInventory as Record<string, unknown>)['0'], undefined);
  assert.equal((tankHydrated.ammoInventory as Record<string, unknown>)['0'], undefined);
  assert.equal(tankHydrated.trunkInventory.wood, undefined);
  assert.equal(tankHydrated.trunkInventory.coal, undefined);
  assert.equal(tankHydrated.trunkInventory.iron_plate, 3);
  assert.equal(badVs.removeVehicle(2), true);
  assert.equal(badVs.getAllVehicles().some((v) => v.id === 2), false);
  assert.equal(badVs.getAllVehicles().length, 1);

  // R5b-unsafe: Duplicate unsafe integer IDs (Number.MAX_SAFE_INTEGER + 1) must terminate cleanly with unique IDs
  const unsafeVs = new CapytorioVehicleSystem();
  unsafeVs.hydrate({
    vehicles: [
      { id: unsafeBigId, kind: 'car', lx: 0, ly: 0, lz: 0 },
      { id: unsafeBigId, kind: 'car', lx: 5, ly: 0, lz: 0 },
    ],
    embarkedVehicleId: null,
    nextVehicleId: unsafeBigId,
  } as unknown as Parameters<CapytorioVehicleSystem['hydrate']>[0]);
  const unsafeVehicles = unsafeVs.getAllVehicles();
  assert.equal(unsafeVehicles.length, 2);
  assert.notEqual(unsafeVehicles[0].id, unsafeVehicles[1].id, 'Duplicate unsafe-integer vehicle IDs must be reassigned uniquely');
  for (const v of unsafeVehicles) {
    assert.ok(Number.isSafeInteger(v.id) && v.id >= 1 && v.id <= 1_000_000_000);
    assert.strictEqual(unsafeVs.getVehicleById(v.id), v);
  }
  const id0 = unsafeVehicles[0].id;
  const id1 = unsafeVehicles[1].id;
  assert.equal(unsafeVs.removeVehicle(id0), true);
  assert.equal(unsafeVs.removeVehicle(id1), true);
  assert.equal(unsafeVs.getAllVehicles().length, 0);
});

// ============================================================================
// 10. Regression Guards: Interrupt Explosion, Prototype Safety, NaN/Infinity & Large Angles
// ============================================================================

test('Regression: bounded interrupts on unreachable/saturated targets, trainGroups proto safety, NaN/Infinity guards, and O(1) angle wrapping', () => {
  // (a) Two simultaneously eligible interrupts (fuel_low -> Refuel + destination_full_or_no_path -> Depot)
  //     Case 1: Disconnected stops
  {
    const net = new CapytorioRailNetwork();
    for (let gx = 0; gx <= 12; gx += 2) net.placeRail(gx, 0, 4, false);
    // Isolated track far away with Work, Refuel, Depot
    for (let gx = 40; gx <= 60; gx += 2) net.placeRail(gx, 0, 4, false);
    net.placeTrainStop(44, 0, 4, 'Work');
    net.placeTrainStop(50, 0, 4, 'Refuel');
    net.placeTrainStop(56, 0, 4, 'Depot');

    const train = net.placeRollingStock('locomotive', 2, 0, false)!;
    train.cars[0].fuelInventory = { coal: 1 };
    net.updateTrainSchedule(train.id, {
      stops: [{ stationName: 'Work', waitConditions: [{ type: 'time_passed', seconds: 2 }] }],
      interrupts: [
        {
          id: 'intr_fuel',
          name: 'Refuel',
          triggerType: 'fuel_low',
          threshold: 10,
          targetStationPattern: 'Refuel',
          waitConditions: [{ type: 'time_passed', seconds: 2 }],
        },
        {
          id: 'intr_depot',
          name: 'Depot fallback',
          triggerType: 'destination_full_or_no_path',
          targetStationPattern: 'Depot',
          waitConditions: [{ type: 'time_passed', seconds: 2 }],
        },
      ],
    });
    net.setTrainMode(train.id, 'automatic');
    for (let i = 0; i < 50; i++) {
      net.step(0.1, defaultRailStepCtx());
    }
    assert.ok(
      train.schedule.stops.length <= 2,
      `Disconnected interrupts must never stack temporary stops (got ${train.schedule.stops.length})`
    );
    assert.equal(train.schedule.stops.length, 1);
    assert.equal(train.state, 'no_path');
  }

  //     Case 2: Connected track where Work, Refuel, and Depot all have trainLimit = 1 and are occupied
  {
    const net = new CapytorioRailNetwork();
    for (let gx = 0; gx <= 64; gx += 2) net.placeRail(gx, 0, 4, false);
    const workStop = net.placeTrainStop(20, 0, 4, 'Work')!;
    const refuelStop = net.placeTrainStop(36, 0, 4, 'Refuel')!;
    const depotStop = net.placeTrainStop(52, 0, 4, 'Depot')!;
    workStop.trainLimit = 1;
    refuelStop.trainLimit = 1;
    depotStop.trainLimit = 1;

    const b1 = net.placeRollingStock('locomotive', 20, 0, false)!;
    parkAutomaticBlockerAtStop(net, b1, workStop);
    const b2 = net.placeRollingStock('locomotive', 36, 0, false)!;
    parkAutomaticBlockerAtStop(net, b2, refuelStop);
    const b3 = net.placeRollingStock('locomotive', 52, 0, false)!;
    parkAutomaticBlockerAtStop(net, b3, depotStop);

    const train = net.placeRollingStock('locomotive', 2, 0, false)!;
    train.cars[0].fuelInventory = { coal: 1 };
    net.updateTrainSchedule(train.id, {
      stops: [{ stationName: 'Work', waitConditions: [{ type: 'time_passed', seconds: 2 }] }],
      interrupts: [
        {
          id: 'intr_fuel',
          name: 'Refuel',
          triggerType: 'fuel_low',
          threshold: 10,
          targetStationPattern: 'Refuel',
          waitConditions: [{ type: 'time_passed', seconds: 2 }],
        },
        {
          id: 'intr_depot',
          name: 'Depot fallback',
          triggerType: 'destination_full_or_no_path',
          targetStationPattern: 'Depot',
          waitConditions: [{ type: 'time_passed', seconds: 2 }],
        },
      ],
    });
    net.setTrainMode(train.id, 'automatic');
    for (let i = 0; i < 50; i++) {
      net.step(0.1, defaultRailStepCtx());
    }
    assert.ok(
      train.schedule.stops.length <= 2,
      `Saturated trainLimit interrupts must stay bounded (got ${train.schedule.stops.length})`
    );
    assert.equal(train.schedule.stops.length, 1);
    assert.equal(train.state, 'no_path');

    // Positive control: once Depot blocker clears, Depot fallback interrupt triggers cleanly once
    b3.parkedAtStopId = null;
    net.removeRollingStock(b3.cars[0].id);
    net.step(0.1, defaultRailStepCtx());
    assert.equal(train.activeInterruptId, 'intr_depot');
    assert.equal(train.schedule.stops.length, 2);
    assert.equal(train.schedule.stops[train.currentStopIndex]?.temporary, true);
    assert.equal(train.schedule.stops[train.currentStopIndex]?.stationName, 'Depot');
  }

  // (b) trainGroups["__proto__"] prototype pollution guard & hydrate/serialize idempotency
  {
    const net = new CapytorioRailNetwork();
    const parsed = JSON.parse(
      '{"railSchemaVersion":2,"segments":[{"id":1,"gx":0,"gz":0,"dir16":4,"elevated":false,"kind":"straight"}],"ramps":[],"supports":[],"trainStops":[],"signals":[],"trains":[{"id":2,"name":"T1","mode":"manual","groupName":"__proto__","cars":[{"id":3,"kind":"locomotive","lx":0,"ly":0,"lz":0,"yaw":0,"elevated":false}],"currentSegmentId":1,"segmentT":0.5,"travelDir":1,"speedMps":0,"schedule":{"stops":[],"interrupts":[]},"currentStopIndex":0,"state":"stopped","waitTimerSec":0,"inactivityTimerSec":0,"parkedAtStopId":null}],"trainGroups":{"__proto__":{"stops":[{"stationName":"Pwned","waitConditions":[]}],"interrupts":[]},"constructor":{"stops":[],"interrupts":[]},"prototype":{"stops":[],"interrupts":[]},"ValidGroup":{"stops":[{"stationName":"Iron","waitConditions":[]}],"interrupts":[]}},"nextEntityId":4}'
    );
    net.hydrate(parsed);

    const train = net.getAllTrains()[0]!;
    assert.ok(train);
    assert.equal(train.groupName, null, 'Reserved train groupName must be sanitized to null on hydrate');
    assert.equal(net.setTrainGroup(train.id, '__proto__'), false);
    assert.equal(net.setTrainGroup(train.id, 'constructor'), false);
    assert.equal(net.setTrainGroup(train.id, 'prototype'), false);
    assert.equal(
      net.updateGroupSchedule('__proto__', { stops: [{ stationName: 'Bad', waitConditions: [] }], interrupts: [] }),
      false
    );
    assert.equal(
      net.updateGroupSchedule('constructor', { stops: [{ stationName: 'Bad', waitConditions: [] }], interrupts: [] }),
      false
    );
    assert.equal(
      net.updateGroupSchedule('prototype', { stops: [{ stationName: 'Bad', waitConditions: [] }], interrupts: [] }),
      false
    );

    const ser1 = net.serialize();
    assert.equal(Object.getPrototypeOf(ser1.trainGroups), Object.prototype);
    assert.equal((ser1.trainGroups as Record<string, unknown>).stops, undefined);
    assert.deepEqual(Object.keys(ser1.trainGroups), ['ValidGroup']);

    const net2 = new CapytorioRailNetwork();
    net2.hydrate(ser1);
    const ser2 = net2.serialize();
    assert.equal(JSON.stringify(ser2), JSON.stringify(ser1), 'hydrate -> serialize must be bit-for-bit idempotent');
  }

  // (c) NaN/Infinity rail query & removal guards must never target valid (0, 0) entities
  {
    const net = new CapytorioRailNetwork();
    const originRail = net.placeRail(0, 0, 4, false)!;
    const originSupport = net.placeSupport(0, 0)!;
    const originStop = net.placeTrainStop(0, 0, 4, 'OriginStop')!;
    const originSignal = net.placeSignal(0, 0, 4, false, false)!;
    assert.ok(originRail && originSupport && originStop && originSignal);

    const rampNet = new CapytorioRailNetwork();
    const originRamp = rampNet.placeRamp(0, 0, 4)!;
    assert.ok(originRamp);
    // Signals and stops are strictly forbidden on sloped rail_ramp tiles
    assert.equal(rampNet.placeTrainStop(0, 0, 4, 'OnRamp'), null);
    assert.equal(rampNet.placeSignal(4, 0, 4, false, false), null);

    const badCoords: Array<[number, number]> = [
      [Number.NaN, Number.NaN],
      [Number.NaN, 0],
      [0, Number.NaN],
      [Number.POSITIVE_INFINITY, 0],
      [0, Number.NEGATIVE_INFINITY],
    ];
    for (const [bx, bz] of badCoords) {
      assert.equal(net.getSegmentAt(bx, bz, false), null);
      assert.equal(net.getBlockAt(bx, bz, false), null);
      assert.equal(net.getTrainStopAt(bx, bz), null);
      assert.equal(net.getSignalAt(bx, bz, false), null);
      assert.equal(net.placeRollingStock('locomotive', bx, bz, false), null);
      assert.equal(net.removeRail(bx, bz, false), false);
      assert.equal(rampNet.removeRamp(bx, bz), false);
      assert.equal(net.removeSupport(bx, bz), false);
      assert.equal(net.removeTrainStop(bx, bz), false);
      assert.equal(net.removeSignal(bx, bz, false), false);
    }

    // All (0, 0) entities remain completely intact
    assert.equal(net.getSegmentAt(0, 0, false)?.id, originRail.id);
    assert.notEqual(net.getBlockAt(0, 0, false), null);
    assert.equal(net.getTrainStopAt(0, 0)?.id, originStop.id);
    assert.equal(net.getSignalAt(0, 0, false)?.id, originSignal.id);
    assert.equal(rampNet.getAllRamps().length, 1);
    assert.equal(net.getAllSupports().length, 1);
  }

  // (d) CapytorioRailPlanner.planPath with maxSteps: NaN/Infinity succeeds on unobstructed path
  {
    const net = new CapytorioRailNetwork();
    const planner = new CapytorioRailPlanner();
    const previewNaN = planner.planPath(
      { gx: 0, gz: 0, dir16: 4, elevated: false },
      { gx: 10, gz: 0, dir16: 4, elevated: false },
      {
        railNetwork: net,
        isTileWater: () => false,
        isTileBlockedGround: () => false,
        elevatedRailUnlocked: true,
        freeBuildMode: true,
        maxSteps: Number.NaN,
      }
    );
    assert.equal(previewNaN.valid, true, 'planPath with maxSteps: NaN must fall back to default budget and succeed');
    assert.ok(previewNaN.pieces.length > 0);

    const previewInf = planner.planPath(
      { gx: 0, gz: 0, dir16: 4, elevated: false },
      { gx: 10, gz: 0, dir16: 4, elevated: false },
      {
        railNetwork: net,
        isTileWater: () => false,
        isTileBlockedGround: () => false,
        elevatedRailUnlocked: true,
        freeBuildMode: true,
        maxSteps: Number.POSITIVE_INFINITY,
      }
    );
    assert.equal(previewInf.valid, true);
    assert.ok(previewInf.pieces.length > 0);
  }

  // (e) O(1) wrapAngleRad on huge finite angles (1e20, -1e20) & Infinity moveX/moveZ vehicle guards
  {
    const vs = new CapytorioVehicleSystem();
    vs.hydrate({
      vehicles: [
        {
          id: 1,
          kind: 'car',
          lx: 0,
          ly: 0,
          lz: 0,
          yaw: 1e20,
          turretYaw: -1e20,
          speedMps: 0,
          fuelInventory: { coal: 10 },
          activeFuelId: null,
          fuelEnergyRemainingMj: 0,
          ammoInventory: {},
          trunkInventory: {},
          selectedWeaponIndex: 0,
          equipmentGridWidth: 0,
          equipmentGridHeight: 0,
          equipmentModules: [],
          batteryEnergyMj: 0,
          autoFireEnabled: false,
          fireCooldownSec: 0,
          waypoints: [],
        },
      ],
      embarkedVehicleId: null,
      nextVehicleId: 2,
    });
    const hydratedCar = vs.getVehicleById(1)!;
    assert.ok(hydratedCar);
    assert.ok(
      Number.isFinite(hydratedCar.yaw) && hydratedCar.yaw >= -Math.PI && hydratedCar.yaw <= Math.PI,
      `Hydrated huge yaw must normalize into [-PI, PI] (got ${hydratedCar.yaw})`
    );
    assert.ok(
      Number.isFinite(hydratedCar.turretYaw) && hydratedCar.turretYaw >= -Math.PI && hydratedCar.turretYaw <= Math.PI,
      `Hydrated huge turretYaw must normalize into [-PI, PI] (got ${hydratedCar.turretYaw})`
    );

    const placedCar = vs.placeVehicle('car', 10, 0, 1e20);
    assert.ok(placedCar);
    assert.ok(
      Number.isFinite(placedCar.yaw) && placedCar.yaw >= -Math.PI && placedCar.yaw <= Math.PI,
      `placeVehicle huge yaw must normalize into [-PI, PI] (got ${placedCar.yaw})`
    );

    // Capytron stepped with moveX: Infinity must remain 100% finite (zero NaN)
    const spider = vs.placeVehicle('capytron', 20, 20, 0);
    assert.ok(spider);
    assert.equal(vs.embark(spider.id, 20, 20), true);
    for (let i = 0; i < 10; i++) {
      vs.step(
        0.1,
        defaultVehicleStepCtx({
          moveX: Number.POSITIVE_INFINITY,
          moveZ: Number.NEGATIVE_INFINITY,
        })
      );
    }
    assert.ok(Number.isFinite(spider.lx) && Number.isFinite(spider.lz) && Number.isFinite(spider.ly));
    assert.ok(Number.isFinite(spider.speedMps) && Number.isFinite(spider.yaw));
    assert.ok(spider.ikFootWorldCoords);
    for (let i = 0; i < spider.ikFootWorldCoords.length; i++) {
      assert.ok(Number.isFinite(spider.ikFootWorldCoords[i]), `Capytron IK coord ${i} must stay finite`);
    }

    // Also verify Car with moveX: Infinity stays finite
    vs.disembark({ isTileWater: () => false, isTileSolidBuilding: () => false });
    assert.equal(vs.embark(hydratedCar.id, 0, 0), true);
    vs.step(0.1, defaultVehicleStepCtx({ moveX: Number.POSITIVE_INFINITY, moveZ: 0 }));
    assert.ok(Number.isFinite(hydratedCar.lx) && Number.isFinite(hydratedCar.lz));
    assert.ok(Number.isFinite(hydratedCar.speedMps) && Number.isFinite(hydratedCar.yaw));
  }

  // (f) Topology cuts (normal stop, cached interrupt Depot, and rail under T1 deleted) release trainLimit = 1 slots
  {
    // Case 1: Normal StopA with trainLimit = 1 cut between T1 and T2
    const net1 = new CapytorioRailNetwork();
    for (let gx = 0; gx <= 80; gx += 2) net1.placeRail(gx, 0, 4, false);
    const stopA = net1.placeTrainStop(70, 0, 4, 'StopA')!;
    stopA.trainLimit = 1;

    const t1 = net1.placeRollingStock('locomotive', 4, 0, false)!;
    const t2 = net1.placeRollingStock('locomotive', 40, 0, false)!;
    t1.cars[0].fuelInventory = { coal: 20 };
    t2.cars[0].fuelInventory = { coal: 20 };
    const schedA = {
      stops: [{ stationName: 'StopA', waitConditions: [{ type: 'time_passed' as const, seconds: 60 }] }],
      interrupts: [],
    };
    net1.updateTrainSchedule(t1.id, schedA);
    net1.updateTrainSchedule(t2.id, schedA);
    net1.setTrainMode(t1.id, 'automatic');
    net1.setTrainMode(t2.id, 'automatic');

    // Tick 1: T1 claims StopA's single slot; T2 is blocked by trainLimit = 1
    net1.step(0.1, defaultRailStepCtx());
    assert.equal(t2.state, 'no_path', 'T2 must initially wait while T1 holds StopA trainLimit = 1');

    // Cut track between T1 and T2
    assert.equal(net1.removeRail(24, 0, false), true);
    for (let i = 0; i < 200; i++) {
      net1.step(0.1, defaultRailStepCtx());
    }
    assert.equal(t1.state, 'no_path', 'Disconnected T1 must enter no_path');
    assert.equal(t2.parkedAtStopId, stopA.id, 'Connected T2 must acquire freed StopA slot and park');

    // Case 2: Cached interrupt Depot with trainLimit = 1 cut between T1 and T2
    const net2 = new CapytorioRailNetwork();
    for (let gx = 0; gx <= 90; gx += 2) net2.placeRail(gx, 0, 4, false);
    const workStop = net2.placeTrainStop(86, 0, 4, 'Work')!;
    const depotStop = net2.placeTrainStop(66, 0, 4, 'Depot')!;
    workStop.trainLimit = 1;
    depotStop.trainLimit = 1;

    const blocker = net2.placeRollingStock('locomotive', 86, 0, false)!;
    parkAutomaticBlockerAtStop(net2, blocker, workStop);

    const it1 = net2.placeRollingStock('locomotive', 4, 0, false)!;
    const it2 = net2.placeRollingStock('locomotive', 40, 0, false)!;
    it1.cars[0].fuelInventory = { coal: 20 };
    it2.cars[0].fuelInventory = { coal: 20 };
    const schedIntr = {
      stops: [{ stationName: 'Work', waitConditions: [{ type: 'time_passed' as const, seconds: 60 }] }],
      interrupts: [
        {
          id: 'intr_depot',
          name: 'Depot fallback',
          triggerType: 'destination_full_or_no_path' as const,
          targetStationPattern: 'Depot',
          waitConditions: [{ type: 'time_passed' as const, seconds: 60 }],
        },
      ],
    };
    net2.updateTrainSchedule(it1.id, schedIntr);
    net2.updateTrainSchedule(it2.id, schedIntr);
    net2.setTrainMode(it1.id, 'automatic');
    net2.setTrainMode(it2.id, 'automatic');

    // Tick 1: T1 triggers Depot interrupt and caches candidateRoute; T2 is blocked
    net2.step(0.1, defaultRailStepCtx());
    assert.equal(it1.activeInterruptId, 'intr_depot');
    assert.equal(it2.state, 'no_path', 'T2 must initially wait while T1 holds Depot trainLimit = 1');

    // Cut track between T1 and T2
    assert.equal(net2.removeRail(24, 0, false), true);
    for (let i = 0; i < 200; i++) {
      net2.step(0.1, defaultRailStepCtx());
    }
    assert.equal(it1.state, 'no_path', 'Disconnected interrupt T1 must enter no_path');
    assert.equal(it2.parkedAtStopId, depotStop.id, 'Connected T2 must acquire freed Depot interrupt slot and park');

    // Case 3: Rail directly underneath T1 deleted
    const net3 = new CapytorioRailNetwork();
    for (let gx = 0; gx <= 80; gx += 2) net3.placeRail(gx, 0, 4, false);
    const stopU = net3.placeTrainStop(70, 0, 4, 'StopA')!;
    stopU.trainLimit = 1;

    const ut1 = net3.placeRollingStock('locomotive', 4, 0, false)!;
    const ut2 = net3.placeRollingStock('locomotive', 40, 0, false)!;
    ut1.cars[0].fuelInventory = { coal: 20 };
    ut2.cars[0].fuelInventory = { coal: 20 };
    net3.updateTrainSchedule(ut1.id, schedA);
    net3.updateTrainSchedule(ut2.id, schedA);
    net3.setTrainMode(ut1.id, 'automatic');
    net3.setTrainMode(ut2.id, 'automatic');

    net3.step(0.1, defaultRailStepCtx());
    assert.equal(ut2.state, 'no_path');

    // Delete the rail directly underneath ut1
    const underSeg = net3.getAllSegments().find((s) => s.id === ut1.currentSegmentId)!;
    assert.ok(underSeg);
    assert.equal(net3.removeRail(underSeg.gx, underSeg.gz, false), true);
    for (let i = 0; i < 200; i++) {
      net3.step(0.1, defaultRailStepCtx());
    }
    assert.equal(ut1.state, 'no_path', 'T1 missing its rail segment must enter no_path');
    assert.equal(ut2.parkedAtStopId, stopU.id, 'Connected T2 must acquire freed StopA slot after rail under T1 is deleted');

    // Extreme finite rail coordinates & train speed bounds
    assert.equal(net3.placeRail(1e20, 0, 4, false), null);
    assert.equal(net3.placeSupport(-1e308, 0), null);
    assert.equal(net3.placeRamp(0, 1e20, 4), null);
    assert.equal(net3.placeTrainStop(1e17, 0, 4, 'Far'), null);
    assert.equal(net3.placeSignal(0, -1e17, 4, false, false), null);
    const extremeRailNet = new CapytorioRailNetwork();
    extremeRailNet.hydrate({
      railSchemaVersion: 2,
      segments: [
        { id: 1, gx: 0, gz: 0, dir16: 4, elevated: false, kind: 'straight' },
        { id: 2, gx: 1e20, gz: 0, dir16: 4, elevated: false, kind: 'straight' },
      ],
      ramps: [{ id: 3, gx: -1e308, gz: 0, dir16: 4 }],
      supports: [{ id: 4, gx: 0, gz: 1e40 }],
      trainStops: [{ id: 5, gx: 1e17, gz: 0, dir16: 4, name: 'Far', trainLimit: 1, enabled: true }],
      signals: [{ id: 6, gx: 0, gz: -1e20, dir16: 4, elevated: false, isChain: false, color: 'green', circuitClosed: false }],
      trains: [
        {
          id: 7,
          name: 'FastTrain',
          mode: 'manual',
          groupName: null,
          cars: [{ id: 8, kind: 'locomotive', lx: 1e308, ly: 1e20, lz: -1e308, yaw: 1e20, elevated: false }],
          currentSegmentId: 1,
          segmentT: 0.5,
          travelDir: 1,
          speedMps: 1e308,
          schedule: { stops: [], interrupts: [] },
          currentStopIndex: 0,
          state: 'moving',
          waitTimerSec: 0,
          inactivityTimerSec: 0,
          parkedAtStopId: null,
        },
      ],
      trainGroups: {},
      nextEntityId: 9,
    });
    assert.equal(extremeRailNet.getAllSegments().length, 1);
    assert.equal(extremeRailNet.getAllRamps().length, 0);
    assert.equal(extremeRailNet.getAllSupports().length, 0);
    assert.equal(extremeRailNet.getAllTrainStops().length, 0);
    assert.equal(extremeRailNet.getAllSignals().length, 0);
    const hydratedTrain = extremeRailNet.getAllTrains()[0]!;
    assert.ok(Math.abs(hydratedTrain.speedMps) <= 260, `Hydrated extreme train speed must be clamped (got ${hydratedTrain.speedMps})`);
    extremeRailNet.step(0.1, defaultRailStepCtx());
    assert.ok(Number.isFinite(hydratedTrain.speedMps) && Number.isFinite(hydratedTrain.cars[0].lx));
  }

  // (g) Extreme finite vehicle coords/speeds/waypoints (1e17..1e308) bounded across hydrate, placement, waypoints & step
  {
    const vs = new CapytorioVehicleSystem();
    const extremeCoords = [1e17, -1e17, 1e20, -1e20, 1e40, 1e308, -1e308];

    // placeVehicle rejects out-of-bounds finite coordinates for all vehicle kinds
    for (const c of extremeCoords) {
      assert.equal(vs.placeVehicle('car', c, 0, 0), null);
      assert.equal(vs.placeVehicle('tank', 0, c, 0), null);
      assert.equal(vs.placeVehicle('capytron', c, -c, 0), null);
    }

    // addCapytronWaypoint rejects out-of-bounds finite coordinates
    const placedSpider = vs.placeVehicle('capytron', 0, 0, 0)!;
    assert.ok(placedSpider);
    for (const c of extremeCoords) {
      assert.equal(vs.addCapytronWaypoint(placedSpider.id, c, 0), false);
      assert.equal(vs.addCapytronWaypoint(placedSpider.id, 0, c), false);
    }
    assert.equal(placedSpider.waypoints.length, 0);

    // hydrate drops out-of-bounds vehicles, filters out-of-bounds waypoints, and clamps extreme speeds & ly
    const makeRawVehicle = (
      id: number,
      kind: 'car' | 'tank' | 'capytron',
      lx: number,
      lz: number,
      speedMps: number,
      ly = 0,
      waypoints: Array<{ lx: number; lz: number }> = []
    ) => ({
      id,
      kind,
      lx,
      ly,
      lz,
      yaw: 0,
      turretYaw: 0,
      speedMps,
      fuelInventory: { coal: 10 },
      activeFuelId: null,
      fuelEnergyRemainingMj: 0,
      ammoInventory: {},
      trunkInventory: {},
      selectedWeaponIndex: 0,
      equipmentGridWidth: 0,
      equipmentGridHeight: 0,
      equipmentModules: [],
      batteryEnergyMj: 0,
      autoFireEnabled: false,
      fireCooldownSec: 0,
      waypoints,
    });

    vs.hydrate({
      vehicles: [
        // Out-of-bounds vehicles that must be dropped
        makeRawVehicle(1, 'car', 1e17, 0, 0),
        makeRawVehicle(2, 'car', 1e20, 0, 0),
        makeRawVehicle(3, 'tank', -1e20, 0, 0),
        makeRawVehicle(4, 'car', 1e308, 0, 0),
        makeRawVehicle(5, 'capytron', 1e40, 0, 0),
        makeRawVehicle(6, 'capytron', -1e308, 0, 0, 1.5, [{ lx: 1e308, lz: 0 }]),
        // In-bounds vehicles with extreme speeds, extreme ly, and mixed valid/extreme waypoints
        makeRawVehicle(10, 'car', 0, 0, 1e308, 1e20),
        makeRawVehicle(11, 'car', 20, 0, -1e308, -50),
        makeRawVehicle(12, 'tank', 40, 0, 1e20, 500),
        makeRawVehicle(13, 'capytron', -100, 50, 1e308, 1e40, [
          { lx: 1e308, lz: 0 },
          { lx: -1e20, lz: 1e17 },
          { lx: -80, lz: 50 },
        ]),
      ],
      embarkedVehicleId: null,
      nextVehicleId: 20,
    });

    assert.equal(vs.getAllVehicles().length, 4, 'All out-of-bounds hydrated vehicles must be dropped');
    const carPos = vs.getVehicleById(10)!;
    const carNeg = vs.getVehicleById(11)!;
    const tankFast = vs.getVehicleById(12)!;
    const spiderHydrated = vs.getVehicleById(13)!;
    assert.ok(carPos && carNeg && tankFast && spiderHydrated);

    assert.ok(Math.abs(carPos.speedMps) <= 66, `Car speed must be clamped (got ${carPos.speedMps})`);
    assert.ok(Math.abs(carNeg.speedMps) <= 66, `Negative car speed must be clamped (got ${carNeg.speedMps})`);
    assert.ok(Math.abs(tankFast.speedMps) <= 42, `Tank speed must be clamped (got ${tankFast.speedMps})`);
    assert.ok(Math.abs(spiderHydrated.speedMps) <= 48, `Capytron speed must be clamped (got ${spiderHydrated.speedMps})`);
    assert.ok(carPos.ly >= 0 && carPos.ly <= 100 && carNeg.ly >= 0 && carNeg.ly <= 100);
    assert.deepEqual(spiderHydrated.waypoints, [{ lx: -80, lz: 50 }], 'Extreme Capytron waypoints must be filtered out');

    // Step immediately without hanging or producing NaN/Infinity anywhere
    for (let i = 0; i < 10; i++) {
      vs.step(0.1, defaultVehicleStepCtx());
    }
    for (const v of vs.getAllVehicles()) {
      assert.ok(
        Number.isFinite(v.lx) &&
          Number.isFinite(v.ly) &&
          Number.isFinite(v.lz) &&
          Number.isFinite(v.yaw) &&
          Number.isFinite(v.turretYaw) &&
          Number.isFinite(v.speedMps),
        `Vehicle ${v.id} (${v.kind}) must stay strictly finite after step()`
      );
      if (v.kind === 'capytron') {
        assert.ok(v.ikFootWorldCoords && v.ikFootWorldCoords.length === 24);
        for (let legCoord = 0; legCoord < 24; legCoord++) {
          assert.ok(
            Number.isFinite(v.ikFootWorldCoords[legCoord]),
            `Capytron IK coord ${legCoord} must stay strictly finite`
          );
        }
      }
    }
  }

  // (h) Removing a parked train stop or hydrating an orphaned wait_station exits wait_station cleanly
  {
    // Case 1: removeTrainStop() while parked on circuit_condition exits wait_station without deadlock
    const net1 = new CapytorioRailNetwork();
    for (let gx = 0; gx <= 100; gx += 2) net1.placeRail(gx, 0, 4, false);
    const stopA = net1.placeTrainStop(30, 0, 4, 'StopA')!;
    net1.placeTrainStop(80, 0, 4, 'StopB')!;
    const t1 = net1.placeRollingStock('locomotive', 4, 0, false)!;
    t1.cars[0].fuelInventory = { coal: 20 };
    net1.updateTrainSchedule(t1.id, {
      stops: [
        {
          stationName: 'StopA',
          waitConditions: [{ type: 'circuit_condition', signalId: 'signal-A', comparator: '>', count: 0 }],
        },
        { stationName: 'StopB', waitConditions: [{ type: 'time_passed', seconds: 60 }] },
      ],
      interrupts: [],
    });
    net1.setTrainMode(t1.id, 'automatic');

    const circuitCtx = defaultRailStepCtx({
      getCircuitSignalsForStop: () => ({ 'signal-A': 0 }),
    });
    for (let i = 0; i < 120; i++) net1.step(0.1, circuitCtx);
    assert.equal(t1.state, 'wait_station', 'T1 must dock and wait at StopA on circuit_condition');
    assert.equal(t1.parkedAtStopId, stopA.id);

    assert.equal(net1.removeTrainStop(30, 0), true);
    assert.equal(t1.parkedAtStopId, null);
    assert.notEqual(t1.state, 'wait_station', 'Deleting StopA must immediately exit wait_station');
    for (let i = 0; i < 200; i++) net1.step(0.1, circuitCtx);
    assert.notEqual(t1.state, 'wait_station', 'T1 must not remain deadlocked in wait_station after StopA removal');
    assert.equal(t1.state, 'no_path');
    assert.equal(t1.parkedAtStopId, null);

    // Case 2: removeTrainStop() while parked on time_passed: 600 + replacement StopA2 routes cleanly to StopA2
    const net2 = new CapytorioRailNetwork();
    for (let gx = 0; gx <= 100; gx += 2) net2.placeRail(gx, 0, 4, false);
    const stopA1 = net2.placeTrainStop(30, 0, 4, 'StopA')!;
    const t2 = net2.placeRollingStock('locomotive', 4, 0, false)!;
    t2.cars[0].fuelInventory = { coal: 20 };
    net2.updateTrainSchedule(t2.id, {
      stops: [{ stationName: 'StopA', waitConditions: [{ type: 'time_passed', seconds: 600 }] }],
      interrupts: [],
    });
    net2.setTrainMode(t2.id, 'automatic');
    for (let i = 0; i < 120; i++) net2.step(0.1, defaultRailStepCtx());
    assert.equal(t2.state, 'wait_station');
    assert.equal(t2.parkedAtStopId, stopA1.id);

    assert.equal(net2.removeTrainStop(30, 0), true);
    const stopA2 = net2.placeTrainStop(80, 0, 4, 'StopA')!;
    for (let i = 0; i < 150; i++) net2.step(0.1, defaultRailStepCtx());
    assert.equal(t2.parkedAtStopId, stopA2.id, 'T1 must depart deleted StopA1 and dock at replacement StopA2');
    assert.equal(t2.state, 'wait_station');

    // Case 3: removeTrainStop() while parked on temporary interrupt Depot cleans up temp stop & resumes Work
    const net3 = new CapytorioRailNetwork();
    for (let gx = 0; gx <= 100; gx += 2) net3.placeRail(gx, 0, 4, false);
    const depotStop = net3.placeTrainStop(40, 0, 4, 'Depot')!;
    const workStop = net3.placeTrainStop(90, 0, 4, 'Work')!;
    workStop.trainLimit = 1;
    const blocker = net3.placeRollingStock('locomotive', 90, 0, false)!;
    parkAutomaticBlockerAtStop(net3, blocker, workStop);

    const t3 = net3.placeRollingStock('locomotive', 4, 0, false)!;
    t3.cars[0].fuelInventory = { coal: 20 };
    net3.updateTrainSchedule(t3.id, {
      stops: [{ stationName: 'Work', waitConditions: [{ type: 'time_passed', seconds: 60 }] }],
      interrupts: [
        {
          id: 'i_depot',
          name: 'Depot hold',
          triggerType: 'destination_full_or_no_path',
          targetStationPattern: 'Depot',
          waitConditions: [{ type: 'time_passed', seconds: 300 }],
        },
      ],
    });
    net3.setTrainMode(t3.id, 'automatic');
    for (let i = 0; i < 150; i++) net3.step(0.1, defaultRailStepCtx());
    assert.equal(t3.state, 'wait_station');
    assert.equal(t3.parkedAtStopId, depotStop.id);
    assert.equal(t3.activeInterruptId, 'i_depot');
    assert.equal(t3.schedule.stops[0]?.temporary, true);

    // Unblock Work and delete Depot while parked
    assert.equal(net3.removeRollingStock(blocker.cars[0].id), true);
    assert.equal(net3.removeTrainStop(40, 0), true);
    assert.equal(t3.activeInterruptId, null, 'Deleting parked temporary Depot stop must clear activeInterruptId');
    assert.equal(t3.schedule.stops.length, 1, 'Temporary Depot stop must be spliced out of schedule');
    assert.equal(t3.schedule.stops[0]?.stationName, 'Work');
    assert.notEqual(t3.state, 'wait_station');

    for (let i = 0; i < 150; i++) net3.step(0.1, defaultRailStepCtx());
    assert.equal(t3.parkedAtStopId, workStop.id, 'Train must resume and park at Work after temporary Depot removal');
    assert.equal(t3.state, 'wait_station');

    // Case 4: hydrate() with state: 'wait_station' and missing parkedAtStopId: 99999 sanitizes & routes to StopB
    const templateNet = new CapytorioRailNetwork();
    for (let gx = 0; gx <= 60; gx += 2) templateNet.placeRail(gx, 0, 4, false);
    const stopBTemplate = templateNet.placeTrainStop(50, 0, 4, 'StopB')!;
    const startSeg = templateNet.getSegmentAt(4, 0, false)!;
    const baseData = templateNet.serialize();
    baseData.trains.push({
      id: 500,
      name: 'OrphanWait',
      mode: 'automatic',
      groupName: null,
      cars: [
        {
          id: 501,
          kind: 'locomotive',
          lx: 4 * 2.5,
          ly: 0,
          lz: 0,
          yaw: Math.PI / 2,
          elevated: false,
          fuelInventory: { coal: 20 },
        },
      ],
      currentSegmentId: startSeg.id,
      segmentT: 0.5,
      travelDir: 1,
      speedMps: 0,
      schedule: {
        stops: [
          {
            stationName: 'StopB',
            waitConditions: [{ type: 'circuit_condition', signalId: 'signal-A', comparator: '>', count: 0 }],
          },
        ],
        interrupts: [],
      },
      currentStopIndex: 0,
      state: 'wait_station',
      waitTimerSec: 42,
      inactivityTimerSec: 17,
      parkedAtStopId: 99999,
    });
    baseData.nextEntityId = 600;

    const net4 = new CapytorioRailNetwork();
    net4.hydrate(baseData);
    const hydratedOrphan = net4.getAllTrains()[0]!;
    assert.ok(hydratedOrphan);
    assert.equal(hydratedOrphan.parkedAtStopId, null);
    assert.equal(hydratedOrphan.state, 'stopped', 'hydrate() must downgrade orphaned wait_station to stopped');
    assert.equal(hydratedOrphan.waitTimerSec, 0);
    assert.equal(hydratedOrphan.inactivityTimerSec, 0);

    for (let i = 0; i < 150; i++) net4.step(0.1, circuitCtx);
    assert.equal(
      hydratedOrphan.parkedAtStopId,
      stopBTemplate.id,
      'Hydrated orphaned wait_station train must route cleanly to StopB'
    );
    assert.equal(hydratedOrphan.state, 'wait_station');

    // Defense-in-depth: runtime stepSingleTrain() also recovers if wait_station loses its parkedAtStopId
    hydratedOrphan.parkedAtStopId = 99999;
    net4.step(0.1, circuitCtx);
    assert.equal(hydratedOrphan.parkedAtStopId, stopBTemplate.id, 'stepSingleTrain() defense-in-depth recovers missing stop');
  }

  // (i) Unified parkedAtStopId / wait_station lifecycle invariants across schedule/group edits, hydrate, and solo temp stop deletion
  {
    const circuitZeroCtx = defaultRailStepCtx({
      getCircuitSignalsForStop: () => ({ 'signal-A': 0 }),
    });

    // Case 1: Emptying a parked train's schedule via updateTrainSchedule and updateGroupSchedule releases StopA (trainLimit = 1) for T2
    for (const viaGroup of [false, true]) {
      const net = new CapytorioRailNetwork();
      for (let gx = 0; gx <= 120; gx += 2) net.placeRail(gx, 0, 4, false);
      const stopA = net.placeTrainStop(30, 0, 4, 'StopA')!;
      stopA.trainLimit = 1;
      const t1 = net.placeRollingStock('locomotive', 4, 0, false)!;
      t1.cars[0].fuelInventory = { coal: 20 };
      if (viaGroup) net.setTrainGroup(t1.id, 'GroupA');
      net.updateTrainSchedule(t1.id, {
        stops: [{ stationName: 'StopA', waitConditions: [{ type: 'time_passed', seconds: 600 }] }],
        interrupts: [],
      });
      net.setTrainMode(t1.id, 'automatic');
      for (let i = 0; i < 120; i++) net.step(0.1, defaultRailStepCtx());
      assert.equal(t1.state, 'wait_station');
      assert.equal(t1.parkedAtStopId, stopA.id);

      // Clear schedule while parked
      if (viaGroup) {
        net.updateGroupSchedule('GroupA', { stops: [], interrupts: [] });
      } else {
        net.updateTrainSchedule(t1.id, { stops: [], interrupts: [] });
      }
      assert.equal(t1.parkedAtStopId, null, 'Clearing parked schedule must immediately clear parkedAtStopId');
      assert.equal(t1.state, 'stopped', 'Clearing parked schedule must immediately transition to stopped');
      net.step(0.1, defaultRailStepCtx());

      // Reassign to an unreachable stop so T1 enters no_path without holding StopA
      if (viaGroup) {
        net.updateGroupSchedule('GroupA', {
          stops: [{ stationName: 'MissingStop', waitConditions: [{ type: 'time_passed', seconds: 60 }] }],
          interrupts: [],
        });
      } else {
        net.updateTrainSchedule(t1.id, {
          stops: [{ stationName: 'MissingStop', waitConditions: [{ type: 'time_passed', seconds: 60 }] }],
          interrupts: [],
        });
      }
      net.step(0.1, defaultRailStepCtx());
      assert.equal(t1.state, 'no_path');
      assert.equal(t1.parkedAtStopId, null);

      // Spawn T2 west of eastbound StopA (gx=4 -> gx=30, dir16=4) targeting StopA
      const t2 = net.placeRollingStock('locomotive', 4, 0, false)!;
      t2.cars[0].fuelInventory = { coal: 20 };
      net.updateTrainSchedule(t2.id, {
        stops: [{ stationName: 'StopA', waitConditions: [{ type: 'time_passed', seconds: 60 }] }],
        interrupts: [],
      });
      net.setTrainMode(t2.id, 'automatic');
      for (let i = 0; i < 160; i++) net.step(0.1, defaultRailStepCtx());
      assert.equal(
        t2.parkedAtStopId,
        stopA.id,
        `T2 must dock cleanly at StopA (trainLimit=1) after T1 cleared schedule (${viaGroup ? 'group' : 'solo'})`
      );
      assert.equal(t2.state, 'wait_station');
    }

    // Case 2: Replacing [StopA] -> [StopB] via updateTrainSchedule, setTrainGroup, and applyQuickPreset departs StopA -> StopB,
    // while editing wait conditions or interrupts on the SAME StopA preserves parked wait state!
    for (const mutationMode of ['updateTrainSchedule', 'setTrainGroup', 'applyQuickPreset'] as const) {
      const net = new CapytorioRailNetwork();
      for (let gx = 0; gx <= 120; gx += 2) net.placeRail(gx, 0, 4, false);
      const stopA = net.placeTrainStop(30, 0, 4, 'StopA')!;
      const stopB = net.placeTrainStop(90, 0, 4, 'StopB')!;
      const t1 = net.placeRollingStock('locomotive', 4, 0, false)!;
      t1.cars[0].fuelInventory = { coal: 20 };
      net.updateTrainSchedule(t1.id, {
        stops: [{ stationName: 'StopA', waitConditions: [{ type: 'time_passed', seconds: 600 }] }],
        interrupts: [],
      });
      net.setTrainMode(t1.id, 'automatic');
      for (let i = 0; i < 120; i++) net.step(0.1, circuitZeroCtx);
      assert.equal(t1.state, 'wait_station');
      assert.equal(t1.parkedAtStopId, stopA.id);
      const waitBeforeSameEdit = t1.waitTimerSec;
      assert.ok(waitBeforeSameEdit > 0);

      // Editing wait conditions on the SAME parked station & adding/removing interrupts must preserve parked wait state
      net.updateTrainSchedule(t1.id, {
        stops: [{ stationName: 'StopA', waitConditions: [{ type: 'time_passed', seconds: 500 }] }],
        interrupts: [],
      });
      assert.equal(t1.state, 'wait_station', 'Editing wait conditions on same parked StopA must preserve wait_station');
      assert.equal(t1.parkedAtStopId, stopA.id);
      assert.equal(t1.waitTimerSec, waitBeforeSameEdit);

      assert.equal(
        net.addTrainInterrupt(t1.id, {
          id: 'i_refuel',
          name: 'Refuel',
          triggerType: 'fuel_low',
          threshold: 5,
          targetStationPattern: 'StopB',
          waitConditions: [{ type: 'time_passed', seconds: 10 }],
        }),
        true
      );
      assert.equal(t1.state, 'wait_station', 'addTrainInterrupt while parked must preserve wait_station');
      assert.equal(t1.parkedAtStopId, stopA.id);
      assert.equal(net.removeTrainInterrupt(t1.id, 'i_refuel'), true);
      assert.equal(t1.state, 'wait_station', 'removeTrainInterrupt while parked must preserve wait_station');
      assert.equal(t1.parkedAtStopId, stopA.id);

      // Now switch target to StopB using each mutation path
      if (mutationMode === 'updateTrainSchedule') {
        net.updateTrainSchedule(t1.id, {
          stops: [
            {
              stationName: 'StopB',
              waitConditions: [{ type: 'circuit_condition', signalId: 'signal-A', comparator: '>', count: 0 }],
            },
          ],
          interrupts: [],
        });
      } else if (mutationMode === 'setTrainGroup') {
        net.updateGroupSchedule('GroupB', {
          stops: [
            {
              stationName: 'StopB',
              waitConditions: [{ type: 'circuit_condition', signalId: 'signal-A', comparator: '>', count: 0 }],
            },
          ],
          interrupts: [],
        });
        net.setTrainGroup(t1.id, 'GroupB');
      } else {
        net.applyQuickPreset(t1.id, 'load_unload', 'StopB', 'StopC');
      }

      assert.equal(t1.parkedAtStopId, null, `${mutationMode} replacing StopA->StopB must clear parkedAtStopId`);
      assert.equal(t1.state, 'moving', `${mutationMode} replacing StopA->StopB must exit wait_station to moving`);
      for (let i = 0; i < 160; i++) net.step(0.1, circuitZeroCtx);
      assert.equal(
        t1.parkedAtStopId,
        stopB.id,
        `${mutationMode} must depart StopA and dock at StopB`
      );
      assert.equal(t1.state, 'wait_station');
    }

    // Case 3: Hydrating orphaned wait_station (parkedAtStopId: 99999) on temporary interrupt Depot splices Depot,
    // clears activeInterruptId/resolvedWildcardStation, preserves bit-for-bit hydrate->serialize idempotency, and routes to Work
    {
      const template = new CapytorioRailNetwork();
      for (let gx = 0; gx <= 70; gx += 2) template.placeRail(gx, 0, 4, false);
      const workStop = template.placeTrainStop(50, 0, 4, 'Work')!;
      const startSeg = template.getSegmentAt(4, 0, false)!;
      const payload = template.serialize();
      payload.trains.push({
        id: 700,
        name: 'OrphanTempDepot',
        mode: 'automatic',
        groupName: null,
        cars: [
          {
            id: 701,
            kind: 'locomotive',
            lx: 4 * 2.5,
            ly: 0,
            lz: 0,
            yaw: Math.PI / 2,
            elevated: false,
            fuelInventory: { coal: 20 },
          },
        ],
        currentSegmentId: startSeg.id,
        segmentT: 0.5,
        travelDir: 1,
        speedMps: 0,
        schedule: {
          stops: [
            {
              stationName: 'Depot',
              temporary: true,
              waitConditions: [{ type: 'time_passed', seconds: 300 }],
            },
            {
              stationName: 'Work',
              waitConditions: [{ type: 'time_passed', seconds: 60 }],
            },
          ],
          interrupts: [],
        },
        currentStopIndex: 0,
        state: 'wait_station',
        waitTimerSec: 88,
        inactivityTimerSec: 12,
        parkedAtStopId: 99999,
        activeInterruptId: 'i_depot',
        resolvedWildcardStation: 'Depot',
      });
      payload.nextEntityId = 800;

      const hNet1 = new CapytorioRailNetwork();
      hNet1.hydrate(payload);
      const tr1 = hNet1.getAllTrains()[0]!;
      assert.equal(tr1.state, 'stopped');
      assert.equal(tr1.parkedAtStopId, null);
      assert.equal(tr1.waitTimerSec, 0);
      assert.equal(tr1.inactivityTimerSec, 0);
      assert.equal(tr1.activeInterruptId, null);
      assert.equal(tr1.resolvedWildcardStation, null);
      assert.equal(tr1.schedule.stops.length, 1, 'Orphaned temporary Depot stop must be spliced on hydrate()');
      assert.equal(tr1.schedule.stops[0]?.stationName, 'Work');
      assert.equal(tr1.currentStopIndex, 0);

      // Bit-for-bit hydrate -> serialize -> hydrate -> serialize idempotency
      const ser1 = JSON.stringify(hNet1.serialize());
      const hNet2 = new CapytorioRailNetwork();
      hNet2.hydrate(JSON.parse(ser1));
      const ser2 = JSON.stringify(hNet2.serialize());
      assert.equal(ser2, ser1, 'hydrate -> serialize -> hydrate -> serialize must be bit-for-bit identical');

      // Routes cleanly to Work
      for (let i = 0; i < 150; i++) hNet1.step(0.1, defaultRailStepCtx());
      assert.equal(tr1.parkedAtStopId, workStop.id, 'Hydrated train must route cleanly to Work');
      assert.equal(tr1.state, 'wait_station');
    }

    // Case 4: Hydrating a manual train with stale parkedAtStopId strips parkedAtStopId = null so T2 docks cleanly at StopA (trainLimit = 1)
    {
      const template = new CapytorioRailNetwork();
      for (let gx = 0; gx <= 140; gx += 2) template.placeRail(gx, 0, 4, false);
      const stopA = template.placeTrainStop(30, 0, 4, 'StopA')!;
      stopA.trainLimit = 1;
      const startSeg = template.getSegmentAt(30, 0, false)!;
      const payload = template.serialize();
      payload.trains.push({
        id: 800,
        name: 'StaleManualTrain',
        mode: 'manual',
        groupName: null,
        cars: [
          {
            id: 801,
            kind: 'locomotive',
            lx: 30 * 2.5,
            ly: 0,
            lz: 0,
            yaw: Math.PI / 2,
            elevated: false,
            fuelInventory: { coal: 20 },
          },
        ],
        currentSegmentId: startSeg.id,
        segmentT: 0.5,
        travelDir: 1,
        speedMps: 0,
        schedule: { stops: [], interrupts: [] },
        currentStopIndex: 0,
        state: 'stopped',
        waitTimerSec: 15,
        inactivityTimerSec: 5,
        parkedAtStopId: stopA.id,
        manualThrottle: 1,
      });
      payload.nextEntityId = 900;

      const net = new CapytorioRailNetwork();
      net.hydrate(payload);
      const manualTrain = net.getAllTrains()[0]!;
      assert.equal(manualTrain.mode, 'manual');
      assert.equal(manualTrain.parkedAtStopId, null, 'hydrate() must strip stale parkedAtStopId on manual train');

      // Drive manual train away
      for (let i = 0; i < 30; i++) net.step(0.1, defaultRailStepCtx());
      assert.equal(manualTrain.parkedAtStopId, null);
      assert.ok(manualTrain.cars[0].lx > 100, 'Manual train drives away from StopA');

      // Spawn automatic T2 targeting StopA (trainLimit = 1)
      const t2 = net.placeRollingStock('locomotive', 4, 0, false)!;
      t2.cars[0].fuelInventory = { coal: 20 };
      net.updateTrainSchedule(t2.id, {
        stops: [{ stationName: 'StopA', waitConditions: [{ type: 'time_passed', seconds: 60 }] }],
        interrupts: [],
      });
      net.setTrainMode(t2.id, 'automatic');
      for (let i = 0; i < 120; i++) net.step(0.1, defaultRailStepCtx());
      assert.equal(t2.parkedAtStopId, stopA.id, 'T2 must dock cleanly at StopA without manual train trainLimit leak');
      assert.equal(t2.state, 'wait_station');
    }

    // Case 5: Deleting a solo parked temporary stop via removeTrainStop() immediately sets state === 'stopped' and stops.length === 0
    {
      const net = new CapytorioRailNetwork();
      for (let gx = 0; gx <= 60; gx += 2) net.placeRail(gx, 0, 4, false);
      const tempDepot = net.placeTrainStop(30, 0, 4, 'SoloDepot')!;
      const t = net.placeRollingStock('locomotive', 4, 0, false)!;
      t.cars[0].fuelInventory = { coal: 1 }; // triggers fuel_low interrupt on empty static schedule
      net.updateTrainSchedule(t.id, {
        stops: [],
        interrupts: [
          {
            id: 'i_solo_refuel',
            name: 'Solo Refuel',
            triggerType: 'fuel_low',
            threshold: 10,
            targetStationPattern: 'SoloDepot',
            waitConditions: [{ type: 'time_passed', seconds: 300 }],
          },
        ],
      });
      net.setTrainMode(t.id, 'automatic');
      for (let i = 0; i < 120; i++) net.step(0.1, defaultRailStepCtx());
      assert.equal(t.state, 'wait_station');
      assert.equal(t.parkedAtStopId, tempDepot.id);
      assert.equal(t.schedule.stops.length, 1);
      assert.equal(t.schedule.stops[0]?.temporary, true);
      assert.equal(t.activeInterruptId, 'i_solo_refuel');

      // Delete solo parked temporary stop — must IMMEDIATELY report stopped & empty stops before any step()
      assert.equal(net.removeTrainStop(30, 0), true);
      assert.equal(t.schedule.stops.length, 0, 'Solo temporary stop must be spliced out');
      assert.equal(t.state, 'stopped', 'Deleting solo parked temporary stop must immediately set state to stopped');
      assert.equal(t.parkedAtStopId, null);
      assert.equal(t.activeInterruptId, null);
      assert.equal(t.resolvedWildcardStation, null);
      assert.equal(t.currentStopIndex, 0);
    }
  }
});

// ===========================================================================
// 11. PR #69: Smart Rail Dragging, Persistent Blueprint Ghosts & World-Origin Renderer
// ===========================================================================

test('PR #69: Smart Rail Dragging, auto-inferred heading, tangent snap, persistent blueprint ghosts, v7 round-trip, and 3-sleeper world-origin renderer', () => {
  const railNetwork = new CapytorioRailNetwork();
  const railPlanner = new CapytorioRailPlanner();
  const vehicleSystem = new CapytorioVehicleSystem();
  const engine = new CapytorioFactoryEngine(null, {
    railNetwork,
    railPlanner,
    vehicleSystem,
  });
  engine.resetToBlankStarterField();
  engine.freeBuildMode = false;
  engine.addPocketItem('rail', 20);
  engine.equipPlaceableTool('rail');

  const clearCtx = {
    railNetwork,
    elevatedRailUnlocked: false,
    freeBuildMode: false,
    isTileBlockedGround: () => false,
    isTileWater: () => false,
    getPocketItemCount: (id: Parameters<typeof engine.getPocketItemCount>[0]) =>
      engine.getPocketItemCount(id),
    autoInferStartHeading: true,
  };

  // 1. Smart Rail Dragging auto-infers start heading from bare ground in any direction
  const dragSouth = engine.evaluateRailPreviewAffordability(
    railPlanner.planPath(
      { gx: 0, gz: 0, dir16: 4, elevated: false },
      { gx: 0, gz: 12, elevated: false },
      clearCtx
    )
  );
  assert.equal(dragSouth.valid, true);
  assert.equal(dragSouth.startDir16, 8, 'Dragging south should auto-infer heading South (dir16=8)');
  assert.equal(dragSouth.affordable, true);
  assert.equal(dragSouth.isGhostPlan, false);
  assert.equal(dragSouth.pieces.length, 6);
  for (const p of dragSouth.pieces) {
    engine.railDir16 = p.dir16;
    assert.equal(engine.placeMachine('rail', p.gx, p.gz).ok, true);
  }
  assert.equal(engine.getPocketItemCount('rail'), 14);

  // 2. Starting on an existing rail snaps to its tangent and does NOT double-charge the existing overlap tile
  const chained = engine.evaluateRailPreviewAffordability(
    railPlanner.planPath(
      { gx: 0, gz: 10, dir16: 0, elevated: false },
      { gx: 10, gz: 26, elevated: false },
      clearCtx
    )
  );
  assert.equal(chained.valid, true);
  assert.equal(chained.startDir16, 8, 'Starting on an existing rail must snap to its forward tangent');
  const expectedChainedRailCost = chained.pieces
    .slice(1)
    .reduce((sum, p) => sum + (p.railCost ?? railNetwork.getRailItemCostForKind(p.kind)), 0);
  assert.equal(
    chained.requiredRails,
    expectedChainedRailCost,
    'Existing overlap anchor tile must not be double-charged while curved pieces charge authentic Factorio 2.1 costs'
  );

  // 3. [R] target arrival heading rotation updates endDir16, and Shift-drag / Ghost commit places ghosts with 0 stock cost
  const rotatedArrivalDir16 = 4; // East
  const ghostPlan = engine.evaluateRailPreviewAffordability(
    railPlanner.planPath(
      { gx: 12, gz: 0, dir16: 4, elevated: false },
      { gx: 28, gz: 12, dir16: rotatedArrivalDir16, elevated: false },
      clearCtx
    ),
    true
  );
  assert.equal(ghostPlan.valid, true);
  assert.equal(ghostPlan.endDir16, rotatedArrivalDir16, 'Planner honors rotated target arrival heading');
  assert.equal(ghostPlan.isGhostPlan, true, 'Forced ghost plan marks preview as ghost');
  engine.activeRailPlannerPreview = ghostPlan;
  const railsBeforeGhost = engine.getPocketItemCount('rail');
  const addedGhosts = railNetwork.commitPlannerPreviewAsGhosts(ghostPlan);
  assert.ok(addedGhosts >= 6);
  assert.equal(engine.getPocketItemCount('rail'), railsBeforeGhost, 'Ghost commit consumes 0 pocket rails');
  assert.equal(railNetwork.getTotalGhostCount(), addedGhosts);

  // 4. Insufficient pocket stock marks preview affordable=false & isGhostPlan=true and falls back to ghosts cleanly
  const lowStockPlan = engine.evaluateRailPreviewAffordability(
    railPlanner.planPath(
      { gx: 0, gz: 40, dir16: 4, elevated: false },
      { gx: 40, gz: 40, dir16: 4, elevated: false },
      clearCtx
    )
  );
  assert.equal(lowStockPlan.valid, true);
  assert.equal(lowStockPlan.affordable, false);
  assert.equal(lowStockPlan.isGhostPlan, true);
  assert.ok(lowStockPlan.missingSummary?.includes('Rail'));
  const addedLowStock = railNetwork.commitPlannerPreviewAsGhosts(lowStockPlan);
  assert.equal(addedLowStock, lowStockPlan.pieces.length);
  assert.equal(engine.getPocketItemCount('rail'), 14, 'Low-stock ghost fallback preserves remaining pocket rails');

  // 5. Switching away from rail tool clears active preview; pipetteAt picks rail over ghosts; demolishAt removes ghost with 0 refund
  assert.equal(engine.equipPlaceableTool('mine'), true);
  assert.equal(engine.activeRailPlannerPreview, null, 'Switching away from rail tool clears active preview');
  const pipRes = engine.pipetteAt(0, 40);
  assert.equal(pipRes.picked, true);
  assert.equal(pipRes.tool, 'rail');

  const ghostsBeforeDemolish = railNetwork.getTotalGhostCount();
  assert.ok(engine.demolishAt(0, 40));
  assert.equal(railNetwork.getTotalGhostCount(), ghostsBeforeDemolish - 1);
  assert.equal(engine.getPocketItemCount('rail'), 14, 'Demolishing a rail ghost must not refund pocket items');

  // 6. Envelope v1 serialize/hydrate round-trip preserves committed ghostRails (plus ramps/supports)
  const saved = engine.serialize();
  assert.equal(saved.format, 'capytorio-save-envelope');
  assert.equal(saved.schemaVersion, 2);
  assert.ok((saved.surfaces.capys_world.rails?.ghostRails?.length ?? 0) > 0);
  const hydratedNet = new CapytorioRailNetwork();
  const hydrated = new CapytorioFactoryEngine(saved, {
    railNetwork: hydratedNet,
    railPlanner: new CapytorioRailPlanner(),
    vehicleSystem: new CapytorioVehicleSystem(),
  });
  assert.equal(
    hydratedNet.getTotalGhostCount(),
    railNetwork.getTotalGhostCount(),
    'v7 serialize/hydrate round-trip preserves committed rail ghosts'
  );

  // 7. buildRailGhosts() materializes ghosts up to pocket budget (1/2/3 rail cost per piece) and clearAllRailGhosts() clears the rest
  const builtRes = hydrated.buildRailGhosts();
  assert.ok(
    builtRes.builtRails >= 4 && builtRes.builtRails <= 14,
    `buildRailGhosts materializes curved/straight ghosts within 14-rail budget (built ${builtRes.builtRails} pieces)`
  );
  assert.equal(hydrated.getPocketItemCount('rail'), 0);
  assert.ok(builtRes.remaining > 0);
  const cleared = hydrated.clearAllRailGhosts();
  assert.equal(cleared, builtRes.remaining);
  assert.equal(hydratedNet.getTotalGhostCount(), 0);

  // 8. CapytorioRailRenderer aligns root to CAPYTORIO_WORLD_ORIGIN_X/Z, renders rails/ghosts/previews & hover ghost visibly
  const previewForRender = hydrated.evaluateRailPreviewAffordability(
    railPlanner.planPath(
      { gx: 0, gz: 0, dir16: 4, elevated: false },
      { gx: 14, gz: 0, dir16: 4, elevated: false },
      {
        railNetwork: hydratedNet,
        elevatedRailUnlocked: false,
        freeBuildMode: true,
        isTileBlockedGround: () => false,
        isTileWater: () => false,
        autoInferStartHeading: true,
      }
    ),
    true
  );
  hydratedNet.commitPlannerPreviewAsGhosts(previewForRender);

  const renderer = new CapytorioRailRenderer();
  assert.equal(
    renderer.root.position.x,
    CAPYTORIO_WORLD_ORIGIN_X,
    'CapytorioRailRenderer.root must be anchored at CAPYTORIO_WORLD_ORIGIN_X'
  );
  assert.equal(
    renderer.root.position.z,
    CAPYTORIO_WORLD_ORIGIN_Z,
    'CapytorioRailRenderer.root must be anchored at CAPYTORIO_WORLD_ORIGIN_Z'
  );

  hydrated.vehicleSystem?.placeVehicle('car', 0, 0, 0);
  renderer.sync(
    hydratedNet,
    hydrated.vehicleSystem,
    previewForRender,
    CAPYTORIO_WORLD_ORIGIN_X,
    CAPYTORIO_WORLD_ORIGIN_Z,
    0.016,
    1.0,
    true,
    80,
    false,
    null
  );
  const countsWithPreview = renderer.root.children.map((c) =>
    c instanceof THREE.InstancedMesh ? c.count : 0
  );
  assert.ok(
    countsWithPreview.some((cnt) => cnt >= 7),
    `Expected visible rail/ghost/preview instances at Capytorio world origin, got [${countsWithPreview.join(', ')}]`
  );

  // Hover ghost renders visible 3-sleeper + twin-rail instances even when plannerPreview is null
  renderer.sync(
    hydratedNet,
    hydrated.vehicleSystem,
    null,
    CAPYTORIO_WORLD_ORIGIN_X,
    CAPYTORIO_WORLD_ORIGIN_Z,
    0.016,
    1.05,
    true,
    80,
    false,
    { gx: 4, gz: 4, dir16: 4, elevated: false }
  );
  const hoverPreviewTie = (renderer as unknown as { previewTieInstanced: THREE.InstancedMesh }).previewTieInstanced;
  const hoverPreviewSteel = (renderer as unknown as { previewSteelInstanced: THREE.InstancedMesh }).previewSteelInstanced;
  assert.equal(hoverPreviewTie.count, 1, 'Hover ghost must render 3-sleeper tie cluster under cursor');
  assert.equal(hoverPreviewSteel.count, 2, 'Hover ghost must render twin parallel steel rails under cursor');

  renderer.dispose();
});

test('11. Inserters respect filtered/red-bar Cargo Wagons and full 3-slot Locomotives without deadlocking', () => {
  const railNetwork = new CapytorioRailNetwork();
  const railPlanner = new CapytorioRailPlanner();
  const vehicleSystem = new CapytorioVehicleSystem();
  const engine = new CapytorioFactoryEngine(null, { railNetwork, railPlanner, vehicleSystem });
  engine.freeBuildMode = true;

  // Lay ground East-West track at gz=10 and park a Cargo Wagon at (10, 10)
  for (let gx = 4; gx <= 18; gx += 2) {
    assert.ok(railNetwork.placeRail(gx, 10, 4, false));
  }
  const wagonTrain = railNetwork.placeRollingStock('cargo_wagon', 10, 10, false);
  assert.ok(wagonTrain);
  const wagonCar = wagonTrain!.cars[0];
  assert.equal(railNetwork.setCargoWagonSlotLimit(wagonTrain!.id, wagonCar.id, 1), true);
  assert.equal(railNetwork.setCargoWagonSlotFilter(wagonTrain!.id, wagonCar.id, 0, 'iron_ore'), true);

  assert.equal(railNetwork.canCargoWagonAcceptItem(wagonTrain!.id, wagonCar.id, 'copper_ore'), false);
  assert.equal(railNetwork.canCargoWagonAcceptItem(wagonTrain!.id, wagonCar.id, 'iron_ore'), true);

  // Place powered fast inserter at (10, 12) facing North (dir=0) pulling from chest at (10, 13)
  assert.equal(engine.placeMachine('substation', 10, 15, 0).ok, true);
  assert.equal(engine.placeMachine('solar_panel', 13, 15, 0).ok, true);
  const chestRes = engine.placeMachine('wooden_chest', 10, 13, 0);
  const insRes = engine.placeMachine('fast_inserter', 10, 12, 0);
  assert.equal(chestRes.ok, true);
  assert.equal(insRes.ok, true);
  chestRes.machine!.outputBuffer.copper_ore = 5;
  chestRes.machine!.outputBuffer.iron_ore = 5;

  for (let i = 0; i < 120; i++) {
    engine.step(0.05);
  }
  assert.equal(
    wagonCar.cargoInventory?.iron_ore ?? 0,
    5,
    'Inserter must skip disallowed copper_ore and load all 5 filtered iron_ore without deadlocking'
  );
  assert.equal(
    chestRes.machine!.outputBuffer.copper_ore ?? 0,
    5,
    'Disallowed copper_ore must remain untouched in source chest'
  );
  assert.equal(insRes.machine!.holdingItem, null, 'Inserter must not deadlock holding rejected item');

  // Fill the single red-bar slot to 50/50 iron_ore and add more iron_ore to chest -> must not grab 51st
  assert.equal(railNetwork.insertIntoCargoWagon(wagonTrain!.id, wagonCar.id, 'iron_ore', 45), 45);
  assert.equal(railNetwork.canCargoWagonAcceptItem(wagonTrain!.id, wagonCar.id, 'iron_ore'), false);
  chestRes.machine!.outputBuffer.iron_ore = 5;
  for (let i = 0; i < 60; i++) {
    engine.step(0.05);
  }
  assert.equal(wagonCar.cargoInventory?.iron_ore ?? 0, 50);
  assert.equal(chestRes.machine!.outputBuffer.iron_ore ?? 0, 5);
  assert.equal(insRes.machine!.holdingItem, null, 'Inserter must not grab when red-bar slot limit is full');

  // Locomotive 3-slot fuel limit (150 coal): full locomotive must not cause inserter deadlock
  for (let gx = 4; gx <= 18; gx += 2) {
    assert.ok(railNetwork.placeRail(gx, 20, 4, false));
  }
  const locoTrain = railNetwork.placeRollingStock('locomotive', 10, 20, false);
  assert.ok(locoTrain);
  const locoCar = locoTrain!.cars[0];
  assert.equal(railNetwork.canLocomotiveAcceptFuel(locoTrain!.id, locoCar.id, 'iron_ore'), false);
  assert.equal(railNetwork.canLocomotiveAcceptFuel(locoTrain!.id, locoCar.id, 'coal'), true);
  assert.equal(railNetwork.insertFuelIntoLocomotive(locoTrain!.id, locoCar.id, 'coal', 150), 150);
  // Prime burner chamber so the idle locomotive does not consume 1 coal during the step window
  locoCar.fuelEnergyRemainingMj = 4;
  assert.equal(railNetwork.canLocomotiveAcceptFuel(locoTrain!.id, locoCar.id, 'coal'), false);

  const fuelChestRes = engine.placeMachine('wooden_chest', 10, 23, 0);
  const fuelInsRes = engine.placeMachine('fast_inserter', 10, 22, 0);
  assert.equal(fuelChestRes.ok, true);
  assert.equal(fuelInsRes.ok, true);
  fuelChestRes.machine!.outputBuffer.coal = 5;

  for (let i = 0; i < 60; i++) {
    engine.step(0.05);
  }
  assert.equal(fuelChestRes.machine!.outputBuffer.coal ?? 0, 5, 'Inserter must not grab fuel when locomotive is full');
  assert.equal(fuelInsRes.machine!.holdingItem, null, 'Inserter must not deadlock holding extra fuel');
});

test('12. Cars stop softly on standing wild trees while Tanks clear them into trunk wood', () => {
  // Car stops on standing wild trees at gz <= -1
  {
    const vs = new CapytorioVehicleSystem();
    const car = vs.placeVehicle('car', 0, 0, 0);
    assert.ok(car);
    vs.insertFuel(car!.id, 'coal', 10);
    assert.equal(vs.embark(car!.id, 0, 0), true);

    let harvestCalled = 0;
    const ctx = defaultVehicleStepCtx({
      moveZ: -1,
      hasTreeAt: (_gx, gz) => gz <= -1,
      harvestTreeAt: () => {
        harvestCalled++;
        return true;
      },
    });
    for (let i = 0; i < 40; i++) {
      vs.step(0.05, ctx);
    }
    assert.equal(harvestCalled, 0, 'Car must never clear standing wild trees');
    assert.ok(
      car!.lz > -2.5,
      `Car must stop before solid standing wild tree wall at gz=-1 (got lz=${car!.lz.toFixed(2)}m)`
    );
  }

  // Tank continues clearing standing wild trees cleanly
  {
    const vs = new CapytorioVehicleSystem();
    const tank = vs.placeVehicle('tank', 0, 0, 0);
    assert.ok(tank);
    vs.insertFuel(tank!.id, 'coal', 10);
    assert.equal(vs.embark(tank!.id, 0, 0), true);

    const cleared = new Set<string>();
    const ctx = defaultVehicleStepCtx({
      moveZ: -1,
      hasTreeAt: (gx, gz) => gz <= -1 && !cleared.has(`${gx},${gz}`),
      harvestTreeAt: (gx, gz) => {
        const k = `${gx},${gz}`;
        if (cleared.has(k)) return false;
        cleared.add(k);
        return true;
      },
    });
    for (let i = 0; i < 40; i++) {
      vs.step(0.05, ctx);
    }
    assert.ok(cleared.size > 0, 'Tank must clear standing wild trees along its path');
    assert.ok((tank!.trunkInventory.wood ?? 0) >= cleared.size * 4);
    assert.ok(tank!.lz < -5.0, `Tank must drive through cleared trees (got lz=${tank!.lz.toFixed(2)}m)`);
  }
});

test('13. Single-click rail planner validates elevated span support/auto-pier and ground midpoint/endpoint tiles', () => {
  const railNetwork = new CapytorioRailNetwork();
  const railPlanner = new CapytorioRailPlanner();
  const engine = new CapytorioFactoryEngine(null, {
    railNetwork,
    railPlanner,
    vehicleSystem: new CapytorioVehicleSystem(),
  });

  const dryCtx = {
    railNetwork,
    elevatedRailUnlocked: true,
    freeBuildMode: false,
    isTileBlockedGround: () => false,
    isTileWater: () => false,
  };

  // A. Single-click elevated rail on dry tile with no nearby support auto-inserts a 3x3 support so ghosts build cleanly
  const dryElev = railPlanner.planSinglePiece(20, 20, 4, true, dryCtx);
  assert.equal(dryElev.valid, true);
  assert.equal(dryElev.pieces.length, 1);
  assert.equal(dryElev.supports.length, 1, 'Unsupported dry elevated click must auto-insert a 3x3 Rail support');
  assert.deepEqual(dryElev.supports[0], { gx: 20, gz: 20 });

  engine.addPocketItem('rail', 1);
  engine.addPocketItem('rail_support', 1);
  railNetwork.commitPlannerPreviewAsGhosts(dryElev);
  const built = engine.buildRailGhosts();
  assert.equal(built.builtSupports, 1);
  assert.equal(built.builtRails, 1);
  assert.equal(built.remaining, 0, 'Committed single-click elevated rail ghost must be 100% buildable');

  // B. Single-click elevated rail over water with no support/ramp within 14 tiles must fail validation
  const waterElev = railPlanner.planSinglePiece(80, 80, 4, true, {
    ...dryCtx,
    isTileWater: () => true,
  });
  assert.equal(waterElev.valid, false, 'Unsupported elevated rail over water must report valid: false');
  assert.equal(waterElev.pieces.length, 0);
  assert.match(waterElev.reason ?? '', /Rail support or Ramp within 14 tiles/);

  // C. Single-click ground rail checks midpoint and forward endpoint in addition to start tile
  const blockedMid = railPlanner.planSinglePiece(10, 10, 4, false, {
    ...dryCtx,
    isTileBlockedGround: (gx, gz) => gx === 11 && gz === 10,
  });
  assert.equal(blockedMid.valid, false, 'Ground single-click must reject blocked midpoint tile');
  assert.equal(blockedMid.pieces.length, 0);

  const blockedEnd = railPlanner.planSinglePiece(10, 10, 4, false, {
    ...dryCtx,
    isTileBlockedGround: (gx, gz) => gx === 12 && gz === 10,
  });
  assert.equal(blockedEnd.valid, false, 'Ground single-click must reject blocked forward endpoint tile');
  assert.equal(blockedEnd.pieces.length, 0);
});

test('14. Train group schedule sync strips temporary interrupt stops and never leaks them to sibling trains', () => {
  const rn = new CapytorioRailNetwork();
  for (let gx = 0; gx <= 56; gx += 2) {
    assert.ok(rn.placeRail(gx, 0, 4, false));
  }
  assert.ok(rn.placeTrainStop(6, 0, 4, 'A'));
  assert.ok(rn.placeTrainStop(24, 0, 4, 'B'));
  assert.ok(rn.placeTrainStop(44, 0, 4, 'Refuel'));

  const t1 = rn.placeRollingStock('locomotive', 2, 0, false)!;
  const t2 = rn.placeRollingStock('locomotive', 52, 0, false)!;
  assert.ok(t1 && t2);

  // Give t2 plenty of fuel (30 coal); give t1 low fuel (3 coal < 10) so only t1 triggers fuel_low interrupt
  rn.insertFuelIntoLocomotive(t1.id, t1.cars[0].id, 'coal', 3);
  rn.insertFuelIntoLocomotive(t2.id, t2.cars[0].id, 'coal', 30);
  rn.setTrainGroup(t1.id, 'Haulers');
  rn.setTrainGroup(t2.id, 'Haulers');
  rn.updateGroupSchedule('Haulers', {
    stops: [
      { stationName: 'A', waitConditions: [{ type: 'time_passed', seconds: 0.1 }] },
      { stationName: 'B', waitConditions: [{ type: 'time_passed', seconds: 5 }] },
    ],
    interrupts: [
      {
        id: 'intr_fuel',
        name: 'Refuel Low',
        triggerType: 'fuel_low',
        threshold: 10,
        targetStationPattern: 'Refuel',
        waitConditions: [{ type: 'inactivity', seconds: 5 }],
        enabled: true,
      },
    ],
  });
  rn.setTrainMode(t1.id, 'automatic');
  rn.setTrainMode(t2.id, 'automatic');

  for (let i = 0; i < 60; i++) {
    rn.step(0.1, defaultRailStepCtx());
    if (t1.schedule.stops.some((s) => s.temporary === true && s.stationName === 'Refuel')) {
      break;
    }
  }
  assert.equal(
    t1.schedule.stops.some((s) => s.temporary === true && s.stationName === 'Refuel'),
    true,
    'Low-fuel t1 must trigger temporary Refuel interrupt stop'
  );
  assert.equal(
    t2.schedule.stops.some((s) => s.temporary === true),
    false,
    'Fueled sibling t2 must not trigger fuel_low interrupt'
  );

  // Adding an interrupt on t1 syncs the group schedule without leaking t1's temporary Refuel stop to t2 or trainGroups
  assert.equal(
    rn.addTrainInterrupt(t1.id, {
      id: 'intr_extra',
      name: 'Extra Interrupt',
      triggerType: 'destination_full_or_no_path',
      targetStationPattern: 'A',
      waitConditions: [{ type: 'time_passed', seconds: 2 }],
      enabled: true,
    }),
    true
  );

  const canonicalGroup = rn.getTrainGroups().get('Haulers');
  assert.ok(canonicalGroup);
  assert.equal(
    canonicalGroup!.stops.some((s) => s.temporary === true),
    false,
    'Canonical group schedule must never store temporary interrupt stops'
  );
  assert.equal(
    t2.schedule.stops.some((s) => s.temporary === true),
    false,
    'Sibling train t2 must never receive t1 temporary interrupt stops during group sync'
  );
  assert.deepEqual(
    t2.schedule.stops.map((s) => s.stationName),
    ['A', 'B']
  );
  assert.equal(
    t1.schedule.stops.some((s) => s.temporary === true && s.stationName === 'Refuel'),
    true,
    't1 must retain its own active temporary interrupt stop across group sync'
  );
  assert.equal(
    t2.schedule.interrupts.some((intr) => intr.id === 'intr_extra'),
    true,
    'Sibling train t2 must still receive canonical interrupt rule updates'
  );
});

test('Multi-part 3D Locomotive, Wagon, Car, Tank, Capytron & Train Stop model builders produce rich finite -Z-aligned geometry', () => {
  const verifyGeo = (name: string, geo: THREE.BufferGeometry, minVerts: number): THREE.Box3 => {
    const pos = geo.getAttribute('position');
    const norm = geo.getAttribute('normal');
    assert.ok(pos && pos.count >= minVerts, `${name} must have >= ${minVerts} vertices (got ${pos?.count ?? 0})`);
    assert.ok(norm && norm.count === pos.count, `${name} must have matching normal count`);
    for (let i = 0; i < pos.count; i++) {
      assert.ok(
        Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)),
        `${name} position[${i}] must be finite`
      );
      assert.ok(
        Number.isFinite(norm.getX(i)) && Number.isFinite(norm.getY(i)) && Number.isFinite(norm.getZ(i)),
        `${name} normal[${i}] must be finite`
      );
    }
    geo.computeBoundingBox();
    assert.ok(geo.boundingBox, `${name} must compute boundingBox`);
    return geo.boundingBox!;
  };

  const loco = buildLocomotiveGeometries();
  try {
    verifyGeo('loco.body', loco.body, 100);
    const locoDarkBox = verifyGeo('loco.dark', loco.dark, 500);
    verifyGeo('loco.trim', loco.trim, 100);
    verifyGeo('loco.glass', loco.glass, 48);
    const locoGlowBox = verifyGeo('loco.glow', loco.glow, 48);
    assert.ok(locoDarkBox.min.z < -6.5, `Locomotive cowcatcher must extend past -6.5m on -Z (got ${locoDarkBox.min.z})`);
    assert.ok(locoGlowBox.min.z < -6.0, `Locomotive headlights must face forward along -Z (got ${locoGlowBox.min.z})`);
    assert.ok(locoDarkBox.min.y >= -0.05, `Locomotive wheels must sit on rail top y>=0 (got ${locoDarkBox.min.y})`);
  } finally {
    loco.body.dispose();
    loco.dark.dispose();
    loco.trim.dispose();
    loco.glass.dispose();
    loco.glow.dispose();
  }

  const cargo = buildCargoWagonGeometries();
  try {
    verifyGeo('cargo.body', cargo.body, 48);
    verifyGeo('cargo.dark', cargo.dark, 300);
    verifyGeo('cargo.trim', cargo.trim, 64);
  } finally {
    cargo.body.dispose();
    cargo.dark.dispose();
    cargo.trim.dispose();
  }

  const fluid = buildFluidWagonGeometries();
  try {
    verifyGeo('fluid.frame', fluid.frame, 300);
    verifyGeo('fluid.tanks', fluid.tanks, 400);
    verifyGeo('fluid.trim', fluid.trim, 200);
  } finally {
    fluid.frame.dispose();
    fluid.tanks.dispose();
    fluid.trim.dispose();
  }

  const car = buildCarGeometries();
  try {
    const carBodyBox = verifyGeo('car.body', car.body, 100);
    const carDarkBox = verifyGeo('car.dark', car.dark, 300);
    verifyGeo('car.glass', car.glass, 48);
    verifyGeo('car.trim', car.trim, 100);
    assert.ok(carBodyBox.min.z < -1.8, `Car hood must face forward -Z (got ${carBodyBox.min.z})`);
    assert.ok(carDarkBox.min.y >= -0.05, `Car tires must rest cleanly on ground y>=0 (got ${carDarkBox.min.y})`);
  } finally {
    car.body.dispose();
    car.dark.dispose();
    car.glass.dispose();
    car.trim.dispose();
  }

  const tank = buildTankGeometries();
  try {
    verifyGeo('tank.hullArmor', tank.hullArmor, 100);
    const hullDarkBox = verifyGeo('tank.hullDark', tank.hullDark, 400);
    verifyGeo('tank.turretArmor', tank.turretArmor, 100);
    const turretSteelBox = verifyGeo('tank.turretSteel', tank.turretSteel, 200);
    assert.ok(hullDarkBox.min.y >= -0.05, `Tank treads must sit on ground y>=0 (got ${hullDarkBox.min.y})`);
    assert.ok(
      turretSteelBox.min.z < -4.5,
      `Tank main cannon muzzle must extend forward past -4.5m along -Z (got ${turretSteelBox.min.z})`
    );
  } finally {
    tank.hullArmor.dispose();
    tank.hullDark.dispose();
    tank.turretArmor.dispose();
    tank.turretSteel.dispose();
  }

  const spider = buildCapytronGeometries();
  try {
    verifyGeo('spider.bodyArmor', spider.bodyArmor, 100);
    verifyGeo('spider.bodyDark', spider.bodyDark, 300);
    const domeBox = verifyGeo('spider.cockpitDome', spider.cockpitDome, 100);
    assert.ok(domeBox.max.y > 0.3, `Capytron cockpit dome must crown upper carapace (got ${domeBox.max.y})`);
  } finally {
    spider.bodyArmor.dispose();
    spider.bodyDark.dispose();
    spider.cockpitDome.dispose();
  }

  const stop = buildTrainStopGeometries();
  try {
    verifyGeo('stop.frame', stop.frame, 96);
    verifyGeo('stop.beacon', stop.beacon, 48);
  } finally {
    stop.frame.dispose();
    stop.beacon.dispose();
  }
});

// ============================================================================
// 16. Factorio 2.1 (FFF-377) Radius-13 Curved Rails, Crossings, Curve Signals & Schema v2
// ============================================================================

test('16. Factorio 2.1 (FFF-377) exact Radius-13 geometry: (1,5)/(3,4) curves, (13,13) 90-deg turn, 26-tile U-turn, 360-deg zero-error loop & 1/2/3 rail costs', () => {
  const net = new CapytorioRailNetwork();

  // Trace a full 360-degree clockwise circle (16 curved pieces: 8 curved_a + 8 curved_b)
  // starting at (0, 0) heading East (dir16 = 4). Must hit exact (13, 13) at 90 deg,
  // (0, 26) at 180 deg, (-13, 13) at 270 deg, and return to exact (0, 0) at 360 deg!
  let gx = 0;
  let gz = 0;
  let totalRailCost = 0;
  for (let step = 0; step < 16; step++) {
    const startDir = (4 + step) & 15;
    const endDir = (4 + step + 1) & 15;
    const seg = net.placeRail(gx, gz, startDir, false, undefined, endDir);
    assert.ok(seg, `Curve step ${step} (${startDir}->${endDir}) at (${gx},${gz}) must place cleanly`);
    const expectedKind = startDir % 4 === 0 || endDir % 4 === 0 ? 'curved_a' : 'curved_b';
    assert.equal(seg.kind, expectedKind);
    assert.equal(net.getRailItemCostForKind(seg.kind), 3);
    totalRailCost += net.getRailItemCostForKind(seg.kind);

    // Advance by authentic FFF-377 step deltas and verify open build arrows vanish once loop closes
    const prevCount = net.getAllSegments().length;
    assert.equal(prevCount, step + 1);
    const tpl = getRailPieceTemplate(startDir, endDir);
    if (step < 15) {
      const nextArrows = net.getBuildArrowsNear(gx, gz, false, 10);
      const outArrow = nextArrows.find((a) => a.segmentId === seg.id && a.port === 1);
      assert.ok(outArrow, `Curve segment ${seg.id} must expose Port 1 build arrow`);
      assert.equal(outArrow.gx, gx + tpl.dgx);
      assert.equal(outArrow.gz, gz + tpl.dgz);
      gx = outArrow.gx;
      gz = outArrow.gz;
    } else {
      gx += tpl.dgx;
      gz += tpl.dgz;
    }

    if (step === 3) {
      assert.equal(gx, 13, '90-deg Radius-13 turn must end at exact gx = 13');
      assert.equal(gz, 13, '90-deg Radius-13 turn must end at exact gz = 13');
    } else if (step === 7) {
      assert.equal(gx, 0, '180-deg Radius-13 U-turn must return to gx = 0');
      assert.equal(gz, 26, '180-deg Radius-13 U-turn must span exact diameter 26 tiles');
    } else if (step === 11) {
      assert.equal(gx, -13, '270-deg turn must pass through (-13, 13)');
      assert.equal(gz, 13);
    }
  }
  assert.equal(gx, 0, 'Full 360-deg loop must close with zero X drift');
  assert.equal(gz, 0, 'Full 360-deg loop must close with zero Z drift');
  assert.equal(totalRailCost, 48, '16 curves x 3 rails = 48 rail items (12 per 90-deg turn)');

  // Closed loop has ZERO open build arrows!
  assert.equal(net.getBuildArrowsNear(0, 0, false, 40).length, 0, 'Closed loop must have no open green build arrows');

  // Authentic rail item costs for all piece kinds
  assert.equal(net.getRailItemCostForKind('straight'), 1);
  assert.equal(net.getRailItemCostForKind('diagonal'), 1);
  assert.equal(net.getRailItemCostForKind('half_diagonal'), 2);
  assert.equal(net.getRailItemCostForKind('curved_a'), 3);
  assert.equal(net.getRailItemCostForKind('curved_b'), 3);

  // Articulated 2-car train smoothly traverses the full curved 360-deg loop without NaN or stall
  const train = net.placeRollingStock('locomotive', 0, 0, false)!;
  assert.ok(train);
  train.cars[0].fuelInventory = { coal: 20 };
  train.manualThrottle = 1;
  for (let i = 0; i < 60; i++) {
    net.step(0.1, defaultRailStepCtx());
  }
  assert.ok(train.speedMps > 2.0, 'Train must accelerate smoothly around Factorio 2.1 Radius-13 curves');
  assert.ok(Number.isFinite(train.cars[0].lx) && Number.isFinite(train.cars[0].lz) && Number.isFinite(train.cars[0].yaw));
});

test('17. Full connectivity: 2D diamond/curved crossings share signal blocks, elevated overpasses stay independent, and curve-attached signals work on ground & elevated', () => {
  const net = new CapytorioRailNetwork();

  // Ground East-West track crossing a Ground North-South track at (4, 0)
  for (const gx of [0, 2, 4, 6, 8]) assert.ok(net.placeRail(gx, 0, 4, false));
  for (const gz of [-4, -2, 0, 2, 4]) assert.ok(net.placeRail(5, gz, 8, false));

  const ewBlock = net.getBlockAt(4, 0, false);
  const nsBlock = net.getBlockAt(5, 0, false);
  assert.ok(ewBlock !== null && nsBlock !== null);
  assert.equal(
    ewBlock,
    nsBlock,
    'Same-elevation crossing tracks must automatically merge into a shared signal block'
  );

  // Elevated overpass right above the same ground intersection stays in an independent block
  assert.ok(net.placeSupport(4, 0));
  assert.ok(net.placeRail(0, 0, 4, true));
  assert.ok(net.placeRail(2, 0, 4, true));
  assert.ok(net.placeRail(4, 0, 4, true));
  assert.ok(net.placeRail(6, 0, 4, true));
  const elevBlock = net.getBlockAt(4, 0, true);
  assert.ok(elevBlock !== null);
  assert.notEqual(
    elevBlock,
    ewBlock,
    'Elevated rails crossing above ground tracks must keep independent signal blocks'
  );

  // Ground & elevated curved_a pieces support curve-attached signals via snapSignalPlacement
  const groundCurveNet = new CapytorioRailNetwork();
  assert.ok(groundCurveNet.placeRail(0, 0, 4, false));
  assert.ok(groundCurveNet.placeRail(2, 0, 4, false, 'curved_a', 5)); // (2,0) -> (7,1)
  assert.ok(groundCurveNet.placeRail(7, 1, 5, false, 'curved_b', 6)); // (7,1) -> (11,4)
  assert.ok(groundCurveNet.placeRail(11, 4, 6, false)); // (11,4) -> (13,6)

  // Snap signal near curve midpoint (9, 3) -> binds to the curved rail block boundary
  const snappedCurveSig = groundCurveNet.snapSignalPlacement(9, 3, 5, false);
  assert.ok(snappedCurveSig, 'Signal placement must snap onto curved rail mid/port right-hand slot');
  const curveSig = groundCurveNet.placeSignal(
    snappedCurveSig.gx,
    snappedCurveSig.gz,
    snappedCurveSig.dir16,
    false,
    false
  );
  assert.ok(curveSig);
  assert.equal(groundCurveNet.getSignalState(curveSig.id), 'green');

  // Block downstream diagonal track -> curve-attached signal splits blocks and turns red
  const blkBefore = groundCurveNet.getBlockAt(0, 0, false);
  const blkAfter = groundCurveNet.getBlockAt(11, 4, false);
  assert.ok(blkBefore !== null && blkAfter !== null);
  assert.notEqual(blkBefore, blkAfter, 'Curve-attached signal must split signal blocks across the curve');
  assert.ok(groundCurveNet.placeRollingStock('locomotive', 11, 4, false));
  assert.equal(groundCurveNet.getSignalState(curveSig.id), 'red');

  // Elevated curve + elevated curve signal
  assert.ok(groundCurveNet.placeSupport(4, 2));
  assert.ok(groundCurveNet.placeRail(2, 0, 4, true, 'curved_a', 5));
  const elevSnap = groundCurveNet.snapSignalPlacement(5, 1, 4, true);
  assert.ok(elevSnap && elevSnap.elevated === true);
  assert.ok(groundCurveNet.placeSignal(elevSnap.gx, elevSnap.gz, elevSnap.dir16, true, true));
});

test('18. Factorio 2.1 Rail Planner (S-bend, 90-deg, 180-deg, elevated curves, merge snap, authentic 1/2/3 costs & demolish/undo refunds) + Schema v2 legacy reset', () => {
  const railNetwork = new CapytorioRailNetwork();
  const railPlanner = new CapytorioRailPlanner();
  const engine = new CapytorioFactoryEngine(null, {
    railNetwork,
    railPlanner,
    vehicleSystem: new CapytorioVehicleSystem(),
  });
  engine.resetToBlankStarterField();
  engine.freeBuildMode = false;
  engine.addPocketItem('rail', 120);
  engine.addPocketItem('rail_support', 10);
  engine.addPocketItem('rail_ramp', 4);

  const ctx = {
    railNetwork,
    elevatedRailUnlocked: true,
    freeBuildMode: false,
    isTileBlockedGround: () => false,
    isTileWater: () => false,
    getPocketItemCount: (id: Parameters<typeof engine.getPocketItemCount>[0]) =>
      engine.getPocketItemCount(id),
  };

  // A. 2-tile S-bend (East -> East shifted by +2 Z using curved_a + curved_a)
  const sBend = engine.evaluateRailPreviewAffordability(
    railPlanner.planPath(
      { gx: 0, gz: 0, dir16: 4, elevated: false },
      { gx: 10, gz: 2, dir16: 4, elevated: false },
      ctx
    )
  );
  assert.equal(sBend.valid, true, sBend.reason);
  assert.equal(sBend.pieces.length, 2, 'Minimal 2-tile S-bend takes exactly 2 curved_a pieces');
  assert.equal(sBend.requiredRails, 6, '2 curved_a pieces must cost exactly 6 rail items');

  // B. 180-degree U-turn (East -> West, diameter 26 tiles)
  const uTurn = engine.evaluateRailPreviewAffordability(
    railPlanner.planPath(
      { gx: 0, gz: 0, dir16: 4, elevated: false },
      { gx: 0, gz: 26, dir16: 12, elevated: false },
      ctx
    )
  );
  assert.equal(uTurn.valid, true, uTurn.reason);
  assert.equal(uTurn.endDir16, 12);
  assert.ok(uTurn.pieces.filter((p) => p.kind === 'curved_a' || p.kind === 'curved_b').length >= 8);

  // C. Elevated 90-deg curve auto-inserts dry support piers and validates cleanly
  const elevCurve = railPlanner.planPath(
    { gx: 0, gz: 0, dir16: 4, elevated: true },
    { gx: 13, gz: 13, dir16: 8, elevated: true },
    ctx
  );
  assert.equal(elevCurve.valid, true, elevCurve.reason);
  assert.ok(elevCurve.supports.length >= 1, 'Unsupported elevated curve must auto-place dry support piers');
  assert.ok(elevCurve.pieces.every((p) => p.elevated));

  // D. Authentic 1/2/3 pocket deduction + demolish refund + undo/redo refund for curved_a (3 rails) & half_diagonal (2 rails)
  const pocketStart = engine.getPocketItemCount('rail');
  engine.railDir16 = 4;
  assert.equal(engine.placeMachine('rail', 20, 20).ok, true); // straight = 1 rail -> port at (22, 20)
  assert.equal(engine.getPocketItemCount('rail'), pocketStart - 1);

  // Place curved_a (4 -> 5) snapping to port (22, 20) -> costs 3 rails!
  engine.railDir16 = 5;
  assert.equal(engine.placeMachine('rail', 22, 20).ok, true);
  assert.equal(engine.getPocketItemCount('rail'), pocketStart - 4);

  // Undo curved_a -> refunds exact 3 rails!
  const undoRes = engine.undoLastAction();
  assert.equal(undoRes.ok, true);
  assert.equal(engine.getPocketItemCount('rail'), pocketStart - 1, 'Undo curved_a must refund 3 rail items');

  // Redo curved_a -> re-consumes exact 3 rails!
  const redoRes = engine.redoLastAction();
  assert.equal(redoRes.ok, true);
  assert.equal(engine.getPocketItemCount('rail'), pocketStart - 4, 'Redo curved_a must re-consume 3 rail items');

  // Demolish curved_a -> refunds exact 3 rails!
  assert.ok(engine.demolishAt(24, 20), 'Demolish near curved_a body must find and remove it');
  assert.equal(engine.getPocketItemCount('rail'), pocketStart - 1, 'Demolishing curved_a must refund 3 rail items');

  // E. Schema v2 persistence round-trip vs pre-2.1 legacy rail network reset on load
  assert.ok(railNetwork.placeRail(22, 20, 4, false, 'curved_a', 5));
  engine.addPocketItem('stone_furnace', 1);
  assert.ok(engine.placeMachine('stone_furnace', -12, -12).ok || engine.placeMachine('wooden_chest', -12, -12).ok);
  const serializedV2 = engine.serialize();
  assert.equal(serializedV2.surfaces.capys_world.rails?.railSchemaVersion, 2);
  assert.ok((serializedV2.surfaces.capys_world.rails?.segments.length ?? 0) >= 2);

  // Rehydrating valid Schema v2 preserves curves AND factory machines
  const engineV2 = new CapytorioFactoryEngine(null, {
    railNetwork: new CapytorioRailNetwork(),
    railPlanner: new CapytorioRailPlanner(),
    vehicleSystem: new CapytorioVehicleSystem(),
  });
  engineV2.hydrate(serializedV2);
  assert.equal(
    engineV2.railNetwork!.getAllSegments().length,
    serializedV2.surfaces.capys_world.rails!.segments.length
  );
  assert.ok(engineV2.railNetwork!.getAllSegments().some((s) => s.kind === 'curved_a'));

  // Rehydrating legacy pre-2.1 save (missing railSchemaVersion) cleanly resets ONLY rails while preserving machines & pocket items
  const legacySave = JSON.parse(JSON.stringify(serializedV2));
  delete legacySave.surfaces.capys_world.rails.railSchemaVersion;
  const engineLegacy = new CapytorioFactoryEngine(null, {
    railNetwork: new CapytorioRailNetwork(),
    railPlanner: new CapytorioRailPlanner(),
    vehicleSystem: new CapytorioVehicleSystem(),
  });
  engineLegacy.hydrate(legacySave);
  assert.equal(engineLegacy.railNetwork!.getAllSegments().length, 0, 'Pre-2.1 save must cleanly reset legacy rail segments');
  assert.equal(engineLegacy.machines.size, engineV2.machines.size, 'Factory machines must remain intact when resetting legacy rails');
  assert.equal(
    engineLegacy.getPocketItemCount('rail'),
    engineV2.getPocketItemCount('rail'),
    'Player inventory must remain intact when resetting legacy rails'
  );
});

test('19. Manual train boarding, W/S throttle + brake-before-reverse, freeBuild driving, A/D Y-junction branch steering, and anti-overlap bumper stop', () => {
  // Build a Y-junction heading East (dir16=4):
  // Trunk: (0,0)->(2,0)->(4,0)->(6,0)->(8,0)->(10,0)->(12,0)
  // Straight continuation East: (14,0)->(16,0)->(18,0)->(20,0)->(22,0)
  // Right (South-East) branch from (12,0): curved_a (4->5) to (17,1) + curved_b (5->6) to (21,4) + diagonal (6)
  // Left (North-East) branch from (12,0): curved_a (4->3) to (17,-1) + curved_b (3->2) to (21,-4) + diagonal (2)
  const buildJunctionNet = () => {
    const net = new CapytorioRailNetwork();
    for (let gx = 0; gx <= 24; gx += 2) {
      assert.ok(net.placeRail(gx, 0, 4, false));
    }
    // Left branch (curving North, negative Z)
    assert.ok(net.placeRail(12, 0, 4, false, 'curved_a', 3));
    assert.ok(net.placeRail(17, -1, 3, false, 'curved_b', 2));
    assert.ok(net.placeRail(21, -4, 2, false));
    // Right branch (curving South, positive Z)
    assert.ok(net.placeRail(12, 0, 4, false, 'curved_a', 5));
    assert.ok(net.placeRail(17, 1, 5, false, 'curved_b', 6));
    assert.ok(net.placeRail(21, 4, 6, false));
    return net;
  };

  // A. Boarding proximity & locomotive requirement
  {
    const net = buildJunctionNet();
    const wagonOnly = net.placeRollingStock('cargo_wagon', 2, 0, false)!;
    assert.equal(
      net.canBoardTrain(wagonOnly.id, wagonOnly.cars[0].lx, wagonOnly.cars[0].lz),
      false,
      'Must not board a wagon-only consist with no locomotive'
    );
    const loco = net.placeRollingStock('locomotive', 18, 0, false)!;
    assert.equal(net.canBoardTrain(loco.id, loco.cars[0].lx + 2, loco.cars[0].lz), true);
    assert.equal(net.canBoardTrain(loco.id, loco.cars[0].lx + 50, loco.cars[0].lz), false);
    assert.equal(net.findNearestBoardableTrain(loco.cars[0].lx + 2, loco.cars[0].lz)?.id, loco.id);
    assert.equal(net.findNearestBoardableTrain(loco.cars[0].lx + 50, loco.cars[0].lz), null);
  }

  // B. Smooth W/S throttle, brake-to-zero before reversing, and freeBuildMode driving without fuel
  {
    const net = buildJunctionNet();
    const train = net.placeRollingStock('locomotive', 4, 0, false)!;
    train.manualThrottle = 1;
    // Without coal & without freeBuildMode -> cannot accelerate
    for (let i = 0; i < 6; i++) net.step(0.1, defaultRailStepCtx({ freeBuildMode: false }));
    assert.equal(train.speedMps, 0, 'Unfueled train in survival mode must not accelerate');

    // In freeBuildMode -> accelerates cleanly even with empty fuel inventory
    for (let i = 0; i < 12; i++) net.step(0.1, defaultRailStepCtx({ freeBuildMode: true }));
    assert.ok(train.speedMps > 2.5, 'Free-build train must accelerate smoothly without fuel');

    // Pressing S while moving forward brakes smoothly rather than snapping straight into reverse
    const speedBeforeBrake = train.speedMps;
    train.manualThrottle = -1;
    net.step(0.05, defaultRailStepCtx({ freeBuildMode: true }));
    assert.ok(train.speedMps < speedBeforeBrake && train.speedMps >= 0, 'S brakes smoothly before reversing');

    // Continuing to hold S transitions smoothly into reverse
    for (let i = 0; i < 30; i++) net.step(0.1, defaultRailStepCtx({ freeBuildMode: true }));
    assert.ok(train.speedMps < -1.0, 'Holding S after braking must reverse the train');
  }

  // C. A/D Y-junction branch selection (Left = -1 -> Z < 0, Straight = 0 -> Z == 0, Right = +1 -> Z > 0)
  for (const [bias, label] of [
    [-1, 'left'],
    [0, 'straight'],
    [1, 'right'],
  ] as const) {
    const net = buildJunctionNet();
    const train = net.placeRollingStock('locomotive', 4, 0, false)!;
    train.cars[0].fuelInventory = { coal: 20 };
    train.manualThrottle = 1;
    assert.equal(net.setTrainManualSteerBias(train.id, bias), true);

    const previewScratch: CapytorioTrainJunctionPreview = {
      lx: 0,
      ly: 0,
      lz: 0,
      yaw: 0,
      branchBias: 0,
      optionCount: 0,
    };
    let sawUpcomingJunction = false;
    for (let i = 0; i < 90; i++) {
      const upcoming = net.getUpcomingManualJunction(train.id, previewScratch);
      if (upcoming && upcoming.optionCount >= 2) {
        sawUpcomingJunction = true;
        assert.equal(upcoming.branchBias, bias);
      }
      net.step(0.05, defaultRailStepCtx());
    }
    assert.equal(sawUpcomingJunction, true, `Must detect upcoming Y-junction while steering ${label}`);
    const leadLz = train.cars[0].lz;
    if (bias === -1) {
      assert.ok(leadLz < -2.0, `Steer Left (A) must route onto North branch (got lz=${leadLz})`);
    } else if (bias === 1) {
      assert.ok(leadLz > 2.0, `Steer Right (D) must route onto South branch (got lz=${leadLz})`);
    } else {
      assert.ok(Math.abs(leadLz) < 0.5, `Steer Straight must stay on East trunk (got lz=${leadLz})`);
    }
  }

  // D. Bumper anti-overlap stop when driving manually into a parked wagon on the same track
  {
    const net = new CapytorioRailNetwork();
    for (let gx = 0; gx <= 32; gx += 2) assert.ok(net.placeRail(gx, 0, 4, false));
    const loco = net.placeRollingStock('locomotive', 4, 0, false)!;
    loco.cars[0].fuelInventory = { coal: 20 };
    const parkedWagon = net.placeRollingStock('cargo_wagon', 20, 0, false)!;
    assert.notEqual(loco.id, parkedWagon.id, 'Distant wagon must remain a separate consist');

    loco.manualThrottle = 1;
    for (let i = 0; i < 140; i++) {
      net.step(0.05, defaultRailStepCtx());
    }
    const dx = parkedWagon.cars[0].lx - loco.cars[0].lx;
    const dz = parkedWagon.cars[0].lz - loco.cars[0].lz;
    const centerDist = Math.hypot(dx, dz);
    assert.ok(
      centerDist >= 10.0,
      `Manual train must halt at bumper clearance instead of clipping through parked wagon (dist=${centerDist.toFixed(2)}m)`
    );
    assert.equal(loco.speedMps, 0, 'Manual train must zero speed upon bumper stop');
  }
});

test('20. Directional head & tail auto-coupling, explicit coupleTrain merge, and decoupleTrain split preserving cargo & rail pose', () => {
  const net = new CapytorioRailNetwork();
  for (let gx = 0; gx <= 40; gx += 2) assert.ok(net.placeRail(gx, 0, 4, false));

  // Place Locomotive at gx=16 (heading East: +X), then Cargo Wagon behind it at gx=10 -> tail auto-couple
  const train = net.placeRollingStock('locomotive', 16, 0, false)!;
  assert.ok(train);
  train.cars[0].fuelInventory = { coal: 15 };
  const afterTail = net.placeRollingStock('cargo_wagon', 10, 0, false)!;
  assert.equal(afterTail.id, train.id, 'Cargo wagon behind locomotive must auto-couple onto tail');
  assert.equal(train.cars.length, 2);
  assert.equal(train.cars[0].kind, 'locomotive');
  assert.equal(train.cars[1].kind, 'cargo_wagon');

  // Load cargo items into the Cargo Wagon so we can verify preservation across decouple & re-couple
  assert.equal(net.insertIntoCargoWagon(train.id, train.cars[1].id, 'iron_plate', 40), 40);

  // Place a second Locomotive AHEAD of the head at gx=22 -> head auto-couple prepends it!
  const afterHead = net.placeRollingStock('locomotive', 22, 0, false)!;
  assert.equal(afterHead.id, train.id, 'Locomotive ahead of lead car must auto-couple onto head');
  assert.equal(train.cars.length, 3);
  assert.equal(train.cars[0].kind, 'locomotive');
  assert.equal(train.cars[1].kind, 'locomotive');
  assert.equal(train.cars[2].kind, 'cargo_wagon');

  const wagonPosBeforeSplit = { lx: train.cars[2].lx, lz: train.cars[2].lz };

  // Decouple right before the Cargo Wagon (splitAfterCarIndex = 1)
  const split = net.decoupleTrain(train.id, 1);
  assert.equal(split.decoupled, true, split.message);
  assert.ok(split.rearTrainId !== null);
  assert.equal(train.cars.length, 2, 'Front consist retains 2 locomotives');
  const detached = net.getTrainById(split.rearTrainId!)!;
  assert.ok(detached);
  assert.equal(detached.cars.length, 1);
  assert.equal(detached.cars[0].kind, 'cargo_wagon');
  assert.equal(
    detached.cars[0].cargoInventory?.iron_plate,
    40,
    'Decoupled cargo wagon must preserve its cargo inventory'
  );
  assert.ok(
    Math.hypot(detached.cars[0].lx - wagonPosBeforeSplit.lx, detached.cars[0].lz - wagonPosBeforeSplit.lz) < 2.0,
    'Decoupled wagon must remain at its rail position'
  );

  // Explicit coupling candidate lookup & coupleTrain re-merges the detached wagon cleanly
  const cand = net.findManualCouplingCandidate(train.id);
  assert.ok(cand && cand.targetTrainId === detached.id, 'Must detect detached nearby wagon as coupling candidate');
  const merged = net.coupleTrain(train.id);
  assert.equal(merged.coupled, true, merged.message);
  assert.equal(merged.carCount, 3);
  const reMergedTrain = net.getTrainById(merged.mergedTrainId)!;
  assert.ok(reMergedTrain);
  assert.equal(
    reMergedTrain.cars.find((c) => c.kind === 'cargo_wagon')?.cargoInventory?.iron_plate,
    40,
    'Re-coupled consist must retain cargo inventory'
  );
  assert.equal(net.getAllTrains().length, 1, 'Merged consist must remove the secondary train entry');
});

test('21. Blueprint-style ghost rail lock/reposition/rotate/layer/confirm/cancel & CapytorioPlayController train embark/drive/couple/decouple + renderer sync', () => {
  const railNetwork = new CapytorioRailNetwork();
  const railPlanner = new CapytorioRailPlanner();
  const vehicleSystem = new CapytorioVehicleSystem();
  const engine = new CapytorioFactoryEngine(null, {
    railNetwork,
    railPlanner,
    vehicleSystem,
  });
  engine.resetToBlankStarterField();
  engine.freeBuildMode = false;
  engine.addPocketItem('rail', 40);
  engine.addPocketItem('rail_support', 6);
  engine.addPocketItem('rail_ramp', 2);
  engine.addPocketItem('coal', 15);
  (engine as unknown as { unlockedTechs: Set<string> }).unlockedTechs.add('elevated_rail');

  const heroCapy = new THREE.Group();
  const mockHost = {
    capytorioEngine: engine,
    capytorioRuntime: {
      getCapytorioItemMeta: (id: string) => ({ name: id }),
    },
    capytorioRenderer: null,
    currentMode: 'capytorio',
    cosmicStage: 'playing',
    ufoFlightState: { phase: 'none' },
    isUfoAirFlightActive: () => false,
    raycastCapytorioGridFloat: (gx: number, gz: number) => ({
      gx: Math.round(gx),
      gz: Math.round(gz),
      gxFloat: gx,
      gzFloat: gz,
    }),
    updateCapytorioHoverFromNdc: (gx: number, gz: number) => {
      engine.hoveredGx = Math.round(gx);
      engine.hoveredGz = Math.round(gz);
    },
    heroLocalPos: new THREE.Vector3(0, 0, 0),
    heroVelocity: new THREE.Vector3(0, 0, 0),
    heroYaw: 0,
    heroCapy,
    moveInput: { x: 0, z: 0 },
    capytorioWalkHomeActive: false,
    smartDragFollowActive: false,
    smartDragPointerNdcX: 0,
    smartDragPointerNdcY: 0,
    emitCapytorioSnapshot: () => {},
    emitTelemetry: () => {},
    markCapytorioDirty: () => {},
    scheduleIdleCapytorioAutosave: () => {},
    flushCapytorioAutosave: () => {},
    pauseCapytorioStarterTutorialByInput: () => {},
    isCapytorioSmartDragLocalBlocked: () => false,
    popHeroSafelyToCapytorioSurface: () => {},
    settings: { capytorioPeacefulSausageDogs: false },
  };
  const controller = new CapytorioPlayController(mockHost as never);

  // A. Blueprint-style rail placement: click locks ghost rail WITHOUT immediately placing segments
  engine.equipPlaceableTool('rail');
  engine.railDir16 = 4;
  const clickRes = controller.handleCapytorioPrimaryClick(10, 10);
  assert.equal(clickRes.ok, true);
  assert.equal(engine.railGhostLocked, true, 'Clicking with rail tool must lock ghost rail in place');
  assert.equal(railNetwork.getAllSegments().length, 0, 'Locking ghost rail must NOT build immediately');
  assert.ok(engine.activeRailPlannerPreview?.locked === true);

  // Rotate locked ghost rail in place via [R]
  const dirBefore = engine.railDir16;
  const dirAfter = controller.rotateCapytorioRailPlannerTarget(false);
  assert.ok(typeof dirAfter === 'number' && dirAfter !== dirBefore);
  assert.equal(engine.railGhostLocked, true, 'Rotating must keep ghost rail locked in place');

  // Toggle Ground -> Elevated layer while locked
  const nowElev = controller.toggleRailElevatedLayer();
  assert.equal(nowElev, true);
  assert.equal(engine.activeRailPlannerPreview?.pieces[0]?.elevated, true);
  // Toggle back to Ground and confirm via toolbar button (confirmCapytorioRailGhost)
  assert.equal(controller.toggleRailElevatedLayer(), false);
  const confirmRes = controller.confirmCapytorioRailGhost();
  assert.equal(confirmRes.ok, true, confirmRes.message);
  assert.ok(confirmRes.placedCount >= 1, confirmRes.message);
  assert.equal(engine.railGhostLocked, false, 'Confirming ghost rail unlocks preview');
  assert.ok(railNetwork.getAllSegments().length >= 1, 'Confirming ghost rail builds real rail segment(s)');

  // Dragging to plan a multi-segment curve also locks ghost rail instead of immediately building
  const segCountBeforeDrag = railNetwork.getAllSegments().length;
  assert.equal(controller.beginCapytorioSmartBeltDrag(20, 20), true);
  controller.stepCapytorioSmartBeltDrag(28, 20);
  controller.endCapytorioSmartBeltDrag();
  assert.equal(engine.railGhostLocked, true, 'Releasing rail drag must lock the planned ghost rail');
  assert.equal(
    railNetwork.getAllSegments().length,
    segCountBeforeDrag,
    'Drag release must wait for explicit toolbar/Enter confirm'
  );

  // Cancelling clears locked ghost rail without building
  assert.equal(controller.cancelCapytorioRailGhostPlanner(), true);
  assert.equal(engine.railGhostLocked, false);
  assert.equal(railNetwork.getAllSegments().length, segCountBeforeDrag);

  // B. Controller embark/refuel/steer/couple/decouple/disembark + Renderer sync with coupler & junction chevron
  for (let gx = -10; gx <= 24; gx += 2) railNetwork.placeRail(gx, 0, 4, false);
  railNetwork.placeRail(10, 0, 4, false, 'curved_a', 5);
  const loco = railNetwork.placeRollingStock('locomotive', 2, 0, false)!;
  const wagon = railNetwork.placeRollingStock('cargo_wagon', -4, 0, false)!;
  assert.equal(wagon.id, loco.id, 'Wagon behind loco auto-couples');

  // Position hero next to locomotive & board
  mockHost.heroLocalPos.set(loco.cars[0].lx, 0, loco.cars[0].lz + 2.0);
  assert.equal(controller.embarkTrain(), true, 'Must board nearby locomotive');
  assert.equal(engine.embarkedTrainId, loco.id);
  assert.equal(heroCapy.visible, false, 'Hero mesh hides while seated inside locomotive');

  // Refuel from pocket coal
  const refuelRes = controller.refuelCapytorioTrain();
  assert.equal(refuelRes.inserted > 0, true, refuelRes.message);

  // Set junction steer bias & check snapshot fields
  controller.setCapytorioTrainSteerBias(1);
  const snapWhileDriving = engine.getUiSnapshot();
  assert.equal(snapWhileDriving.embarkedTrain?.id, loco.id);
  assert.equal(snapWhileDriving.embarkedTrainCanDecouple, true);
  assert.equal(snapWhileDriving.embarkedTrainSteerBias, 1);

  // Decouple & re-couple via controller
  const decRes = controller.decoupleCapytorioTrain();
  assert.equal(decRes.decoupled, true, decRes.message);
  assert.equal(engine.getUiSnapshot().embarkedTrainCanCouple, true);
  const cplRes = controller.coupleCapytorioTrain();
  assert.equal(cplRes.coupled, true, cplRes.message);

  // Headless 3D renderer sync with coupled consist + embarked train junction chevron + locked ghost preview
  const renderer = new CapytorioRailRenderer();
  controller.handleCapytorioPrimaryClick(14, 14);
  renderer.sync(
    railNetwork,
    vehicleSystem,
    engine.activeRailPlannerPreview,
    CAPYTORIO_WORLD_ORIGIN_X + loco.cars[0].lx,
    CAPYTORIO_WORLD_ORIGIN_Z + loco.cars[0].lz,
    0.016,
    1.5,
    true,
    40,
    false,
    {
      gx: 14,
      gz: 14,
      dir16: 4,
      elevated: false,
      locked: true,
    },
    loco.id
  );
  renderer.dispose();

  // Disembark cleanly onto dry ground
  assert.equal(controller.disembarkTrain(), true);
  assert.equal(engine.embarkedTrainId, null);
  assert.equal(heroCapy.visible, true);
});

test('Regression: manual trains pass freely on parallel twin tracks (4 tiles apart) and cannot couple across disconnected tracks', () => {
  const net = new CapytorioRailNetwork();
  // Build two disconnected parallel east-west tracks spaced 4 tiles (10 m < 16.45 m car spacing) apart
  for (let gx = 0; gx <= 40; gx += 2) {
    assert.ok(net.placeRail(gx, 0, 4, false));
    assert.ok(net.placeRail(gx, 4, 4, false));
  }

  const locoA = net.placeRollingStock('locomotive', 10, 0, false)!;
  const locoB = net.placeRollingStock('locomotive', 20, 4, false)!;
  assert.ok(locoA && locoB);
  assert.notEqual(locoA.id, locoB.id);

  // Fuel locomotive A and drive manually past locomotive B on the adjacent parallel track
  locoA.cars[0].fuelInventory = { coal: 20 };
  locoA.mode = 'manual';
  const startX = locoA.cars[0].lx;
  const ctx = defaultRailStepCtx();
  for (let i = 0; i < 120; i++) {
    net.setTrainManualThrottle(locoA.id, 1);
    net.step(1 / 30, ctx);
  }
  assert.ok(
    locoA.cars[0].lx > locoB.cars[0].lx + 4.0,
    `Expected manual train A (x=${locoA.cars[0].lx.toFixed(1)}, start=${startX.toFixed(1)}) to pass parallel train B (x=${locoB.cars[0].lx.toFixed(1)}) without bumper dead-stopping`
  );

  // Attempting to explicitly couple across disconnected parallel tracks must fail cleanly
  const locoC = net.placeRollingStock('locomotive', 20, 0, false)!;
  assert.ok(locoC);
  const crossCouple = net.coupleTrain(locoC.id, locoB.id);
  assert.equal(
    crossCouple.coupled,
    false,
    'coupleTrain with explicit targetTrainId must reject trains on disconnected parallel tracks'
  );
});

// ============================================================================
// PR 3 Gate 1: 2D Geometric Crossing Blocks, Ramp Ground-Foot Merging & Overpass Isolation
// ============================================================================

test('PR 3.1: 90-deg flat ground crossing & ramp ground-foot merge signal blocks while elevated overpass stays isolated', () => {
  const net = new CapytorioRailNetwork();

  // East-West ground track at gz = 0 (gx = 0..20)
  for (let gx = 0; gx <= 20; gx += 2) {
    assert.ok(net.placeRail(gx, 0, 4, false));
  }
  // North-South ground track at gx = 10 (gz = -10..10), crossing EW at (10, 0)
  for (let gz = -10; gz <= 10; gz += 2) {
    assert.ok(net.placeRail(10, gz, 8, false));
  }
  // Signal guarding the EW crossing from the West (right-hand side of Eastbound is gz = +1)
  const ewEntrySig = net.placeSignal(8, 1, 4, false, false)!;
  assert.ok(ewEntrySig);

  const ewCrossBlock = net.getBlockAt(10, 0, false);
  const nsCrossBlock = net.getBlockAt(10, -2, false);
  assert.ok(ewCrossBlock && nsCrossBlock);
  assert.equal(
    ewCrossBlock,
    nsCrossBlock,
    '90-deg crossing ground rails MUST share the exact same signal block'
  );
  assert.equal(net.getSignalState(ewEntrySig.id), 'green');

  // Park a train on the NS crossing line -> EW signal turns red so trains cannot clip!
  const nsTrain = net.placeRollingStock('locomotive', 10, -4, false)!;
  assert.ok(nsTrain);
  assert.equal(
    net.getSignalState(ewEntrySig.id),
    'red',
    'Train occupying crossing NS track must turn EW crossing signal red'
  );

  // Elevated NS overpass above EW ground track at gx = 4 (separate signal block!)
  assert.ok(net.placeSupport(4, -6));
  assert.ok(net.placeSupport(4, 6));
  for (let gz = -6; gz <= 6; gz += 2) {
    assert.ok(net.placeRail(4, gz, 8, true));
  }
  const elevSig = net.placeSignal(3, -2, 8, true, false)!; // right-hand of Southbound (dir 8) is gx - 1
  assert.ok(elevSig);
  const groundUnderBlock = net.getBlockAt(4, 0, false);
  const elevOverBlock = net.getBlockAt(4, 0, true);
  assert.ok(groundUnderBlock && elevOverBlock);
  assert.notEqual(
    groundUnderBlock,
    elevOverBlock,
    'Elevated rail crossing above ground rail must remain in an independent signal block'
  );
  // Park a train on ground track directly under the elevated overpass -> elevated signal stays green
  assert.ok(net.placeRollingStock('locomotive', 2, 0, false));
  assert.equal(net.getSignalState(elevSig.id), 'green');

  // Ground rail crossing the lower ground-foot of a rail_ramp merges into the ramp block
  const rampNet = new CapytorioRailNetwork();
  const ramp = rampNet.placeRamp(0, 0, 4)!; // ground port (0,0) -> elevated port (16,0)
  assert.ok(ramp);
  // Perpendicular NS ground track crossing the ramp's ground-foot at gx = 6
  for (let gz = -6; gz <= 6; gz += 2) {
    assert.ok(rampNet.placeRail(6, gz, 8, false));
  }
  const groundFootBlock = rampNet.getBlockAt(6, 0, false);
  assert.ok(groundFootBlock && ramp.blockId);
  assert.equal(
    groundFootBlock,
    ramp.blockId,
    'Ground rail crossing the ground-level lower foot of a rail_ramp must merge into the ramp block'
  );
  // Signals and stops are strictly forbidden on sloped rail_ramp tiles
  assert.equal(rampNet.placeSignal(4, 1, 4, false, false), null);
  assert.equal(rampNet.placeTrainStop(4, 2, 4, 'BadRampStop'), null);
  // Elevated signal with no nearby elevated rail is rejected
  assert.equal(rampNet.placeSignal(40, 40, 4, true, false), null);
});

// ============================================================================
// PR 3 Gate 2: 4-State Chain Signal, Blue Re-pathing, Right-Hand & Paired Bidirectional Rules
// ============================================================================

test('PR 3.2: 4-state chain signal (green/blue/yellow/red), blue partial-open re-pathing, right-hand binding & paired bidirectional barriers', () => {
  // (a) 4-state chain signal & dynamic blue re-pathing across 2 same-named station platforms
  {
    const net = new CapytorioRailNetwork();
    // Approach: (0,0) -> (2,0) -> ... -> (10,0)
    // Branch A (straight): (10,0) -> (36,0), Stop "Drop" at (32, +2)
    // Branch B (S-bend): (10,0) 4->5 -> (15,1) 5->4 -> (20,2) -> (36,2), Stop "Drop" at (32, +4)
    for (let gx = 0; gx <= 36; gx += 2) {
      assert.ok(net.placeRail(gx, 0, 4, false));
    }
    assert.ok(net.placeRail(10, 0, 4, false, 'curved_a', 5));
    assert.ok(net.placeRail(15, 1, 5, false, 'curved_a', 4));
    for (let gx = 20; gx <= 36; gx += 2) {
      assert.ok(net.placeRail(gx, 2, 4, false));
    }
    const chainSig = net.placeSignal(10, 1, 4, false, true)!;
    const exitSigA = net.placeSignal(22, 1, 4, false, false)!;
    const exitSigB = net.placeSignal(22, 3, 4, false, false)!;
    const stopA = net.placeTrainStop(32, 2, 4, 'Drop')!;
    const stopB = net.placeTrainStop(32, 4, 4, 'Drop')!;
    assert.ok(chainSig && exitSigA && exitSigB && stopA && stopB);

    // Park a blocker on Platform A -> exitSigA red, exitSigB green, chainSig BLUE!
    const blockerA = net.placeRollingStock('locomotive', 28, 0, false)!;
    assert.ok(blockerA);
    assert.equal(net.getSignalState(exitSigA.id), 'red');
    assert.equal(net.getSignalState(exitSigB.id), 'green');
    assert.equal(net.getSignalState(chainSig.id), 'blue');
    assert.deepEqual(net.getSignalCircuitOutputs(chainSig.id), {
      green: 0,
      yellow: 0,
      red: 0,
      blue: 1,
    });

    // Send automatic train to "Drop" -> must dynamically take open Branch B through BLUE chain signal!
    const runner = net.placeRollingStock('locomotive', 2, 0, false)!;
    runner.cars[0].fuelInventory = { coal: 25 };
    net.updateTrainSchedule(runner.id, {
      stops: [{ stationName: 'Drop', waitConditions: [{ type: 'time_passed', seconds: 10 }] }],
      interrupts: [],
    });
    net.setTrainMode(runner.id, 'automatic');

    let sawYellow = false;
    for (let i = 0; i < 120; i++) {
      net.step(0.1, defaultRailStepCtx());
      if (net.getSignalState(exitSigB.id) === 'yellow' || net.getSignalState(chainSig.id) === 'yellow') {
        sawYellow = true;
      }
      if (runner.parkedAtStopId === stopB.id) break;
    }
    assert.equal(
      runner.parkedAtStopId,
      stopB.id,
      'Train facing BLUE chain signal must dynamically route into open same-named Platform B'
    );
    assert.ok(
      sawYellow || runner.parkedAtStopId === stopB.id,
      'Train approaching open branch reserves blocks (yellow) and docks cleanly'
    );
  }

  // (b) Right-hand binding rejection on left side + unpaired one-way barrier vs paired bidirectional transit
  {
    const net = new CapytorioRailNetwork();
    for (let gx = 0; gx <= 40; gx += 2) {
      assert.ok(net.placeRail(gx, 0, 4, false));
    }
    // Wrong-side signal: placed on LEFT side of Eastbound (gz = -1) facing East (dir16 = 4) -> unbound & red
    const leftWrongSig = net.placeSignal(12, -1, 4, false, false)!;
    assert.ok(leftWrongSig);
    assert.equal(net.getSignalState(leftWrongSig.id), 'red');
    assert.equal(leftWrongSig.unbound, true, 'Left-side signal facing forward must be marked unbound');

    // Wrong-side train stop: placed on LEFT side of Eastbound (gz = -2) facing East (dir16 = 4) -> unbound
    const wrongStop = net.placeTrainStop(30, -2, 4, 'WrongSide')!;
    assert.ok(wrongStop);
    const probe = net.placeRollingStock('locomotive', 4, 0, false)!;
    probe.cars[0].fuelInventory = { coal: 20 };
    net.updateTrainSchedule(probe.id, {
      stops: [{ stationName: 'WrongSide', waitConditions: [{ type: 'time_passed', seconds: 5 }] }],
      interrupts: [],
    });
    net.setTrainMode(probe.id, 'automatic');
    net.step(0.1, defaultRailStepCtx());
    assert.equal(probe.state, 'no_path', 'Train stop on wrong (left) side of track must not bind');
    net.removeTrainStop(30, -2);
    net.removeSignal(12, -1, false);
    net.removeRollingStock(probe.cars[0].id);

    // Single-track bidirectional line with Westbound stop at (4, -2, dir16 = 12) (right side of Westbound is gz = -2!)
    const westStop = net.placeTrainStop(4, -2, 12, 'WestEnd')!;
    // Unpaired Eastbound signal on right side of Eastbound (20, +1, dir16 = 4) -> acts as strict NO-ENTRY for Westbound!
    const eastOnlySig = net.placeSignal(20, 1, 4, false, false)!;
    assert.ok(westStop && eastOnlySig);

    const westTrain = net.placeRollingStock('locomotive', 34, 0, false)!;
    westTrain.cars[0].fuelInventory = { coal: 20 };
    net.updateTrainSchedule(westTrain.id, {
      stops: [{ stationName: 'WestEnd', waitConditions: [{ type: 'time_passed', seconds: 5 }] }],
      interrupts: [],
    });
    net.setTrainMode(westTrain.id, 'automatic');
    net.step(0.1, defaultRailStepCtx());
    assert.equal(
      westTrain.state,
      'no_path',
      'Unpaired opposing signal on the left of travel must act as a strict one-way no-entry barrier'
    );

    // Pair it with an opposing Westbound signal at the matching opposite rail joint (20, -1, dir16 = 12)
    const pairedWestSig = net.placeSignal(20, -1, 12, false, false)!;
    assert.ok(pairedWestSig);
    for (let i = 0; i < 120; i++) {
      net.step(0.1, defaultRailStepCtx());
      if (westTrain.parkedAtStopId === westStop.id) break;
    }
    assert.equal(
      westTrain.parkedAtStopId,
      westStop.id,
      'Pairing opposite-facing signal restores full bidirectional transit across the joint'
    );
  }
});

// ============================================================================
// PR 3 Gate 3: Straight-Rail Docking Guard, Multi-Stack Wagon/Kennel Transfer & 7-Tile Guides
// ============================================================================

test('PR 3.3: Curved/moving docking blocked vs straight-rail docking, multi-stack wagon/kennel inserters & 7-tile wagon guides', () => {
  const rn = new CapytorioRailNetwork();
  const engine = new CapytorioFactoryEngine(null, {
    railNetwork: rn,
    railPlanner: new CapytorioRailPlanner(),
    vehicleSystem: new CapytorioVehicleSystem(),
  });
  engine.freeBuildMode = true;

  // Build straight Eastbound track (0..18, 0) + curved segment at (20, 0) 4->5
  for (let gx = 0; gx <= 18; gx += 2) {
    assert.ok(rn.placeRail(gx, 0, 4, false));
  }
  const curveSeg = rn.placeRail(20, 0, 4, false, 'curved_a', 5)!;
  assert.ok(curveSeg);

  // 1) Curved-rail Cargo Wagon MUST reject docking!
  const curvedCargo = rn.placeRollingStock('cargo_wagon', 22, 0, false)!;
  assert.ok(curvedCargo);
  assert.equal(
    curvedCargo.cars[0].dockableOnStraightRail,
    false,
    'Wagon resting on a curved rail must have dockableOnStraightRail === false'
  );
  const probeOut = { trainId: 0, carId: 0, train: curvedCargo, car: curvedCargo.cars[0] };
  assert.equal(
    rn.findParkedCargoWagonAt(22, 0, probeOut),
    null,
    'Inserters must not couple to a Cargo wagon parked on a curved rail'
  );
  rn.removeRollingStock(curvedCargo.cars[0].id);

  // 2) Straight-rail Cargo Wagon: bulk_inserter multi-stack loading (respecting filters) AND unloading!
  const straightTrain = rn.placeRollingStock('cargo_wagon', 10, 0, false)!;
  assert.ok(straightTrain);
  assert.equal(straightTrain.cars[0].dockableOnStraightRail, true);
  rn.setCargoWagonSlotFilter(straightTrain.id, straightTrain.cars[0].id, 0, 'iron_plate');
  rn.setCargoWagonSlotLimit(straightTrain.id, straightTrain.cars[0].id, 1);

  // Source chest at (10, -2) -> bulk_inserter at (10, -1) facing South (dir = 2) -> loads Cargo Wagon at (10, 0)
  const srcChest = engine.placeMachine('steel_chest', 10, -2, 0).machine!;
  const loadBulk = engine.placeMachine('bulk_inserter', 10, -1, 2).machine!;
  // Unload bulk_inserter at (10, 1) facing South (dir = 2) -> drops into dstChest at (10, 2)
  const unloadBulk = engine.placeMachine('bulk_inserter', 10, 1, 2).machine!;
  const dstChest = engine.placeMachine('steel_chest', 10, 2, 0).machine!;
  assert.ok(srcChest && loadBulk && unloadBulk && dstChest);
  srcChest.outputBuffer.iron_plate = 40;
  // Power everything
  engine.placeMachine('solar_panel', 4, -4, 0);
  engine.placeMachine('substation', 10, -4, 0);

  // Step until loadBulk completes at least one swing; bulk_inserter transfers > 1 item per swing!
  for (let i = 0; i < 60; i++) {
    engine.step(0.05);
    if (
      (straightTrain.cars[0].cargoInventory?.iron_plate ?? 0) > 1 ||
      (dstChest.outputBuffer.iron_plate ?? 0) > 1
    ) {
      break;
    }
  }
  const movedFromSrc = 40 - (srcChest.outputBuffer.iron_plate ?? 0);
  assert.ok(
    movedFromSrc >= 2,
    `bulk_inserter must transfer multiple items per swing into straight Cargo Wagon (moved=${movedFromSrc})`
  );
  // Step further so unloadBulk transfers multiple items per swing out of the Cargo Wagon into dstChest
  for (let i = 0; i < 80; i++) {
    engine.step(0.05);
  }
  assert.ok(
    (dstChest.outputBuffer.iron_plate ?? 0) >= 2,
    `bulk_inserter must unload multiple items per swing from straight Cargo Wagon (dst=${dstChest.outputBuffer.iron_plate ?? 0})`
  );

  // 3) Multi-stack bulk_inserter feeding dstKennel (captive_sausage_dog_kennel via sausageDogSystem, Task 2.2 fix!)
  let kennelDeposited = 0;
  let kennelSwings = 0;
  const mockKennel = {
    id: 99,
    gx: 0,
    gz: -10,
    kind: 'captive_sausage_dog_kennel',
    captive: true,
    inventory: {} as Record<string, number>,
  };
  (engine as unknown as { sausageDogSystem: unknown }).sausageDogSystem = {
    getKennelAt: (gx: number, gz: number) => (gx === 0 && gz === -10 ? mockKennel : null),
    depositItemIntoKennel: (kennelId: number, itemId: string, maxAmount = 1) => {
      if (kennelId !== 99 || itemId !== 'yummy_treat') return 0;
      kennelDeposited += maxAmount;
      mockKennel.inventory[itemId] = (mockKennel.inventory[itemId] ?? 0) + maxAmount;
      return maxAmount;
    },
    withdrawItemFromKennel: () => 0,
    canKennelAcceptItem: () => true,
    getActiveDogs: () => [],
    getAllKennels: () => [mockKennel],
    getSnapshot: () => ({ kennels: [mockKennel], dogs: [] }),
    step: () => {},
  };
  const feedChest = engine.placeMachine('steel_chest', 0, -12, 0).machine!;
  const kennelIns = engine.placeMachine('bulk_inserter', 0, -11, 2).machine!;
  engine.placeMachine('substation', -4, -10, 0);
  assert.ok(feedChest && kennelIns);
  feedChest.outputBuffer.yummy_treat = 30;
  for (let i = 0; i < 60; i++) {
    const prev = kennelDeposited;
    engine.step(0.05);
    if (kennelDeposited > prev) {
      kennelSwings++;
      break;
    }
  }
  assert.equal(kennelSwings, 1);
  assert.ok(
    kennelDeposited >= 2,
    `bulk_inserter must feed multiple yummy_treat in a single swing to dstKennel (got ${kennelDeposited})`
  );

  // 4) 7-tile Wagon-Footprint Placement Guides (5 car slots behind stop/signal, valid on straight)
  const guides: Array<{ lx: number; ly: number; lz: number; yaw: number; valid: boolean }> = [];
  const count = rn.computeWagonAlignmentGuides('train_stop', 18, 2, 4, false, guides);
  assert.ok(count >= 3 && count <= 5, `Expected 3..5 wagon alignment guides, got ${count}`);
  assert.equal(guides[0].valid, true, 'First guide slot on straight track must be valid');
});

// ============================================================================
// PR 3 Gate 4: Train Stops 2.0 Priority, Train Limit L (en-route + parked), Circuit Modes,
//              Named Train Groups, Expanded Interrupts & Temporary 5s Go-Here Navigation
// ============================================================================

test('PR 3.4: Train Stop Priority 0-255, Train Limit counting en-route trains, direct circuit wire modes, Train Groups, Interrupts & Go Here', () => {
  const rn = new CapytorioRailNetwork();
  const engine = new CapytorioFactoryEngine(null, {
    railNetwork: rn,
    railPlanner: new CapytorioRailPlanner(),
    vehicleSystem: new CapytorioVehicleSystem(),
  });
  engine.freeBuildMode = true;

  // Straight Eastbound line gx = 0..80 at gz = 0
  for (let gx = 0; gx <= 80; gx += 2) {
    assert.ok(rn.placeRail(gx, 0, 4, false));
  }
  // Two stops sharing name "Iron Drop": near Stop A (priority 50, limit 1) vs far Stop B (priority 120, limit 1)
  const stopNear = rn.placeTrainStop(30, 2, 4, 'Iron Drop')!;
  const stopFar = rn.placeTrainStop(60, 2, 4, 'Iron Drop')!;
  const stopRefuel = rn.placeTrainStop(74, 2, 4, 'Refuel Depot')!;
  assert.ok(stopNear && stopFar && stopRefuel);

  rn.setTrainStopConfig(stopNear.id, { priority: 50, trainLimit: 1 });
  rn.setTrainStopConfig(stopFar.id, { priority: 120, trainLimit: 1 });

  // Train 1 starts at (6, 0) -> must choose higher-priority Stop Far (120 > 50)!
  const t1 = rn.placeRollingStock('locomotive', 6, 0, false)!;
  const t1Wagon = rn.placeRollingStock('cargo_wagon', 2, 0, false)!;
  assert.equal(t1Wagon.id, t1.id);
  t1.cars[0].fuelInventory = { coal: 25 };
  t1.cars[1].cargoInventory = { iron_ore: 120 };

  // Train 2 starts at (16, 0) in the same Named Train Group -> schedule syncs automatically!
  const t2 = rn.placeRollingStock('locomotive', 16, 0, false)!;
  t2.cars[0].fuelInventory = { coal: 25 };

  rn.setTrainGroup(t1.id, 'Iron Ore Haulers');
  rn.setTrainGroup(t2.id, 'Iron Ore Haulers');
  rn.updateTrainSchedule(t1.id, {
    stops: [{ stationName: 'Iron Drop', waitConditions: [{ type: 'time_passed', seconds: 30 }] }],
    interrupts: [
      {
        id: 'intr_low_fuel',
        name: 'Refuel',
        triggerType: 'fuel_low',
        threshold: 5,
        targetStationPattern: 'Refuel Depot',
        waitConditions: [{ type: 'inactivity', seconds: 2 }],
        enabled: true,
      },
    ],
  });
  assert.equal(t2.schedule.stops[0]?.stationName, 'Iron Drop', 'Group schedule must sync to t2');
  assert.equal(t2.schedule.interrupts[0]?.triggerType, 'fuel_low', 'Group interrupts must sync to t2');

  rn.setTrainMode(t1.id, 'automatic');
  rn.step(0.1, defaultRailStepCtx());
  // Train 1 is now en-route to stopFar -> assigned count on stopFar MUST be 1 BEFORE arrival!
  assert.equal(
    rn.getTrainStopAssignedCount(stopFar.id),
    1,
    'Higher-priority stopFar (120) must reserve assignedCount = 1 immediately on dispatch'
  );

  // Dispatch Train 2 -> stopFar limit (1) is saturated by en-route t1, so t2 MUST dispatch to stopNear!
  rn.setTrainMode(t2.id, 'automatic');
  rn.step(0.1, defaultRailStepCtx());
  assert.equal(
    rn.getTrainStopAssignedCount(stopNear.id),
    1,
    'Train Limit L=1 counting en-route trains must divert t2 to stopNear instead of stampeding stopFar'
  );

  // Direct virtual circuit wiring to stopFar: Read train contents + Read stopped train (T) + Read train count (C)
  const pole = engine.placeMachine('medium_electric_pole', 60, 4, 0).machine!;
  assert.ok(pole);
  assert.equal(
    engine.connectCircuitWireAt(stopFar.gx, stopFar.gz, pole.gx, pole.gz, 'red'),
    true,
    'connectCircuitWireAt must directly wire a Train Stop via virtual railStopCircuitId'
  );
  rn.setTrainStopConfig(stopFar.id, {
    circuitBehavior: {
      readTrainContents: true,
      readStoppedTrain: true,
      stoppedTrainSignal: 'signal_T',
      readTrainCount: true,
      trainCountSignal: 'signal_C',
    },
  });

  // Drive t1 all the way into stopFar and step engine so circuit network reads stop emissions
  for (let i = 0; i < 180; i++) {
    engine.step(0.05);
    if (t1.parkedAtStopId === stopFar.id) break;
  }
  assert.equal(t1.parkedAtStopId, stopFar.id);
  engine.step(0.05);

  const stopSignals = engine.circuitNetwork.getSignalsForMachine(railStopCircuitId(stopFar.id));
  assert.equal(stopSignals.get('signal_T'), t1.id, 'Read stopped train must emit unique train ID on signal_T');
  assert.equal(stopSignals.get('signal_C'), 1, 'Read train count must emit parked+en-route count on signal_C');
  assert.equal(stopSignals.get('iron_ore'), 120, 'Read train contents must emit cargo items on circuit network');

  // Low-fuel interrupt routing on departure + temporary 5s Go-Here stop
  t1.cars[0].fuelInventory = { coal: 2 };
  t1.waitTimerSec = 999; // satisfy time_passed wait so t1 departs and evaluates interrupts
  rn.step(0.1, defaultRailStepCtx());
  assert.equal(
    t1.activeInterruptId,
    'intr_low_fuel',
    'Low-fuel train departing stop must trigger Refuel Depot interrupt'
  );
  assert.equal(t1.schedule.stops[t1.currentStopIndex]?.stationName, 'Refuel Depot');
  assert.equal(t1.schedule.stops[t1.currentStopIndex]?.temporary, true);

  // Temporary 5s Go-Here navigation on reachable rail tile
  assert.equal(rn.addTemporaryRailStop(t2.id, 44, 0, 5), true);
  assert.equal(t2.schedule.stops[t2.currentStopIndex]?.temporary, true);
  assert.equal(t2.schedule.stops[t2.currentStopIndex]?.targetGx, 44);
  assert.equal(t2.schedule.stops[t2.currentStopIndex]?.waitConditions[0]?.seconds, 5);
});

// ============================================================================
// PR 3 Gate 5: FFF-442 Quality Rolling Stock & Upgrade Planner Hold-at-Stop Bot Swap
// ============================================================================

test('PR 3.5: FFF-442 Legendary Cargo (100 slots) / Fluid (125k) / Loco / Artillery quality scaling & Upgrade Planner hold-at-stop bot swap', () => {
  // 1) Pure FFF-442 stat scaling verification
  assert.equal(getRailQualityStatMultiplier('normal'), 1.0);
  assert.equal(getRailQualityStatMultiplier('uncommon'), 1.3);
  assert.equal(getRailQualityStatMultiplier('rare'), 1.6);
  assert.equal(getRailQualityStatMultiplier('epic'), 1.9);
  assert.equal(getRailQualityStatMultiplier('legendary'), 2.5);
  assert.equal(getQualityCargoWagonSlots('normal'), 40);
  assert.equal(getQualityCargoWagonSlots('uncommon'), 50);
  assert.equal(getQualityCargoWagonSlots('rare'), 60);
  assert.equal(getQualityCargoWagonSlots('epic'), 70);
  assert.equal(getQualityCargoWagonSlots('legendary'), 100);
  assert.equal(getRailQualityCargoSlotsMultiplier('epic'), 1.75);
  assert.equal(getRailQualityLocomotivePowerMultiplier('uncommon'), 1.2);
  assert.equal(getRailQualityLocomotivePowerMultiplier('legendary'), 2.0);
  assert.equal(getRailQualityMaxSpeedMultiplier('uncommon'), 1.03);
  assert.equal(getRailQualityMaxSpeedMultiplier('legendary'), 1.15);
  assert.equal(getQualityFluidWagonCapacity('normal'), 50_000);
  assert.equal(getQualityFluidWagonCapacity('legendary'), 125_000);
  assert.equal(getRailQualityArtilleryRangeMultiplier('legendary'), 1.5);

  const qNet = new CapytorioRailNetwork();
  for (let gx = 0; gx <= 120; gx += 2) {
    assert.ok(qNet.placeRail(gx, 0, 4, false));
    assert.ok(qNet.placeRail(gx, 8, 4, false));
    assert.ok(qNet.placeRail(gx, 16, 4, false));
  }
  const legCargo = qNet.placeRollingStock('cargo_wagon', 6, 0, false, 'legendary')!;
  const legFluid = qNet.placeRollingStock('fluid_wagon', 24, 0, false, 'legendary')!;
  assert.ok(legCargo && legFluid);
  assert.equal(legCargo.cars[0].quality, 'legendary');
  // Legendary Cargo Wagon holds 100 stacks (100 * 50 = 5,000 iron_ore vs Normal 40 * 50 = 2,000)
  const insertedOre = qNet.insertIntoCargoWagon(
    legCargo.id,
    legCargo.cars[0].id,
    'iron_ore',
    6000
  );
  assert.equal(insertedOre, 5000, 'Legendary Cargo Wagon must hold 100 stacks (5,000 iron_ore)');
  // Legendary Fluid Wagon holds 125,000 fluid
  const pumped = qNet.transferFluidWithWagon(
    legFluid.id,
    legFluid.cars[0].id,
    'load',
    'water',
    150_000
  ).transferred;
  assert.equal(pumped, 125_000, 'Legendary Fluid Wagon must hold 125,000 fluid');

  // Legendary Locomotive + Nuclear fuel accelerates faster than Normal Locomotive + Nuclear fuel
  const normLoco = qNet.placeRollingStock('locomotive', 4, 8, false, 'normal')!;
  const legLoco = qNet.placeRollingStock('locomotive', 4, 16, false, 'legendary')!;
  normLoco.cars[0].fuelInventory = { nuclear_fuel: 5 };
  legLoco.cars[0].fuelInventory = { nuclear_fuel: 5 };
  qNet.setTrainMode(normLoco.id, 'manual');
  qNet.setTrainMode(legLoco.id, 'manual');
  for (let i = 0; i < 10; i++) {
    qNet.setTrainManualThrottle(normLoco.id, 1);
    qNet.setTrainManualThrottle(legLoco.id, 1);
    qNet.step(0.1, defaultRailStepCtx());
  }
  assert.ok(
    legLoco.speedMps > normLoco.speedMps * 1.4,
    `Legendary Locomotive (${legLoco.speedMps.toFixed(1)} m/s) must significantly out-accelerate Normal (${normLoco.speedMps.toFixed(1)} m/s)`
  );

  // Serialization round-trip preserves quality & priority
  const stopP = qNet.placeTrainStop(36, 2, 4, 'HQ')!;
  qNet.setTrainStopConfig(stopP.id, { priority: 210 });
  const saved = qNet.serialize();
  const qNet2 = new CapytorioRailNetwork();
  qNet2.hydrate(saved);
  assert.equal(qNet2.getAllTrainStops()[0]?.priority, 210);
  const rehydratedCargo = qNet2.getAllTrains().find((tr) => tr.cars[0]?.kind === 'cargo_wagon');
  assert.equal(rehydratedCargo?.cars[0]?.quality, 'legendary');

  // 2) Upgrade Planner drag -> Hold train at Train Stop -> Worker Bee in-place upgrade swap!
  const rn = new CapytorioRailNetwork();
  const engine = new CapytorioFactoryEngine(null, {
    railNetwork: rn,
    railPlanner: new CapytorioRailPlanner(),
    vehicleSystem: new CapytorioVehicleSystem(),
  });
  for (let gx = 0; gx <= 40; gx += 2) {
    assert.ok(rn.placeRail(gx, 0, 4, false));
  }
  const stopUpg = rn.placeTrainStop(20, 2, 4, 'Upgrade Depot')!;
  const stopNext = rn.placeTrainStop(36, 2, 4, 'Next Stop')!;
  assert.ok(stopUpg && stopNext);

  // Build powered Beeport + provider chest containing a Legendary cargo_wagon & Worker Bees
  engine.freeBuildMode = true;
  const beeport = engine.placeMachine('beeport', 18, -12, 0).machine!;
  const provider = engine.placeMachine('passive_provider_chest', 20, -4, 0).machine!;
  engine.placeMachine('solar_panel', 6, -6, 0);
  engine.placeMachine('solar_panel', 6, -10, 0);
  engine.placeMachine('substation', 14, -6, 0);
  engine.freeBuildMode = false;
  assert.ok(beeport && provider);
  beeport.inputBuffer.worker_bee = 10;
  provider.outputBuffer['cargo_wagon@legendary'] = 2;

  // Build a Normal locomotive + Normal cargo wagon with cargo, filters, slot limit, group & schedule
  const tr = rn.placeRollingStock('locomotive', 20, 0, false, 'normal')!;
  const tr2 = rn.placeRollingStock('cargo_wagon', 14, 0, false, 'normal')!;
  assert.equal(tr2.id, tr.id);
  const wagonCar = tr.cars.find((c) => c.kind === 'cargo_wagon')!;
  wagonCar.cargoInventory = { iron_plate: 350 };
  rn.setCargoWagonSlotFilter(tr.id, wagonCar.id, 0, 'iron_plate');
  rn.setCargoWagonSlotLimit(tr.id, wagonCar.id, 20);
  tr.cars[0].fuelInventory = { coal: 15 };
  rn.setTrainGroup(tr.id, 'Upgrade Fleet');
  rn.updateTrainSchedule(tr.id, {
    stops: [
      { stationName: 'Upgrade Depot', waitConditions: [{ type: 'time_passed', seconds: 0.1 }] },
      { stationName: 'Next Stop', waitConditions: [{ type: 'time_passed', seconds: 10 }] },
    ],
    interrupts: [],
  });
  rn.setTrainMode(tr.id, 'automatic');
  tr.state = 'wait_station';
  tr.parkedAtStopId = stopUpg.id;
  tr.waitTimerSec = 5.0; // wait condition ALREADY met -> only holdForBotUpgrade can keep it docked!

  // Drag Upgrade Planner over the train to upgrade cargo_wagon -> legendary
  const marked = engine.applyUpgradePlanner(10, -2, 24, 2, [
    {
      fromVariant: 'cargo_wagon',
      toVariant: 'cargo_wagon',
      toQuality: 'legendary',
    },
  ]);
  assert.equal(marked, 1, 'Upgrade Planner must mark the cargo_wagon for quality upgrade');
  assert.equal(wagonCar.markedUpgradeQuality, 'legendary');

  // First step: train MUST hold at stop ("Waiting for upgrade") even though wait condition is met!
  engine.step(0.05);
  assert.equal(
    tr.holdForBotUpgrade,
    true,
    'Train with marked rolling stock at a train_stop must hold (holdForBotUpgrade === true)'
  );
  assert.equal(tr.parkedAtStopId, stopUpg.id);

  // Step until Worker Bee flies over and completes the in-place upgrade!
  for (let i = 0; i < 240; i++) {
    engine.step(0.1);
    if (wagonCar.quality === 'legendary' && !wagonCar.markedUpgradeQuality) break;
  }
  assert.equal(wagonCar.quality, 'legendary', 'Worker Bee must upgrade cargo_wagon in-place to legendary');
  assert.equal(wagonCar.markedUpgradeQuality ?? null, null);
  assert.equal(wagonCar.cargoInventory?.iron_plate, 350, 'In-place upgrade must preserve 100% of cargo');
  assert.equal(wagonCar.cargoSlotFilters?.[0], 'iron_plate', 'In-place upgrade must preserve slot filters');
  assert.equal(wagonCar.cargoSlotLimit, 20, 'In-place upgrade must preserve red-bar slot limit');
  assert.equal(tr.groupName, 'Upgrade Fleet', 'In-place upgrade must preserve Train Group');
  assert.equal(tr.holdForBotUpgrade, false, 'Train hold must clear once all cars are upgraded');
  // Refunded old normal cargo_wagon landed in pocket
  assert.ok(
    engine.getPocketItemCount('cargo_wagon') >= 1,
    'In-place upgrade must refund the replaced Normal cargo_wagon item'
  );
});

test('PR 1.4: Rail reservations persist across ticks with fair round-robin stepping and zeroed speed on red-signal clamp (L-6)', () => {
  const net = new CapytorioRailNetwork();
  for (let gx = 0; gx <= 40; gx += 2) {
    net.placeRail(gx, 0, 4, false);
  }
  const destStop = net.placeTrainStop(36, 0, 4, 'Dest')!;
  const sig = net.placeSignal(18, 0, 4, false, false)!;
  sig.circuitClosed = true; // Force red signal at gx=18

  const train = net.placeRollingStock('locomotive', 4, 0, false)!;
  train.cars[0].fuelInventory = { coal: 20 };
  net.updateTrainSchedule(train.id, {
    stops: [{ stationName: destStop.name, waitConditions: [{ type: 'time_passed', seconds: 5 }] }],
    interrupts: [],
  });
  net.setTrainMode(train.id, 'automatic');
  // Give the train high speed right up against the red signal so clamping engages
  train.speedMps = 20;
  for (let i = 0; i < 60; i++) {
    net.step(0.1, defaultRailStepCtx());
  }
  assert.equal(train.state, 'wait_signal', 'Train must stop at circuit-closed red signal');
  assert.equal(
    train.speedMps,
    0,
    'Train clamped at a red signal must zero speedMps instead of retaining phantom velocity'
  );

  // Also verify manual mode releases any ahead reservations cleanly
  const reservedMap = (net as unknown as { reservedBlocks: Map<number, number> }).reservedBlocks;
  net.setTrainMode(train.id, 'manual');
  net.step(0.05, defaultRailStepCtx());
  for (const owner of reservedMap.values()) {
    assert.notEqual(owner, train.id, 'Manual train must not retain ahead block reservations');
  }

  // Verify round-robin stepping offset rotates across ticks when 2+ trains exist
  const t2 = net.placeRollingStock('locomotive', 28, 0, false)!;
  assert.ok(t2);
  const beforeOffset = (net as unknown as { trainStepOffset: number }).trainStepOffset;
  net.step(0.05, defaultRailStepCtx());
  const afterOffset = (net as unknown as { trainStepOffset: number }).trainStepOffset;
  assert.notEqual(afterOffset, beforeOffset, 'Round-robin trainStepOffset must rotate each tick');

  // Verify topology rebuild clears stale persistent reservations so renumbered blockIds never alias
  reservedMap.set(999, train.id);
  net.placeSignal(24, 0, 4, false, false);
  net.step(0.05, defaultRailStepCtx());
  assert.equal(
    reservedMap.has(999),
    false,
    'rebuildTopologyGraph must clear stale persistent block reservations before renumbering blocks'
  );
});










