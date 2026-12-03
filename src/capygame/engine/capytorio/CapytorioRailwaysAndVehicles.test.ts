import test from 'node:test';
import assert from 'node:assert/strict';
import { CapytorioFactoryEngine } from '../CapytorioFactoryEngine.ts';
import {
  CAPYTORIO_ENTITY_CATALOG,
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
  getCapytorioFootprint,
} from '../CapytorioData.ts';
import {
  CapytorioRailNetwork,
  ELEVATED_RAIL_HEIGHT_M,
  FLUID_WAGON_CAPACITY,
  RAIL_DIR16_DX,
  RAIL_DIR16_DZ,
} from './CapytorioRailNetwork.ts';
import { CapytorioRailRenderer } from './CapytorioRailRenderer.ts';
import { isCapytorioMachineSolid } from '../SurfaceCollisionMath.ts';

test('Milestone 2A: 16-direction ground & elevated rails coexist on same tile and stay walkable', () => {
  const rn = new CapytorioRailNetwork();

  // Verify 16-direction unit vectors (0 = North, 4 = East, 8 = South, 12 = West)
  assert.ok(Math.abs(RAIL_DIR16_DX[0]) < 1e-6 && Math.abs(RAIL_DIR16_DZ[0] + 1) < 1e-6);
  assert.ok(Math.abs(RAIL_DIR16_DX[4] - 1) < 1e-6 && Math.abs(RAIL_DIR16_DZ[4]) < 1e-6);
  assert.ok(Math.abs(RAIL_DIR16_DX[8]) < 1e-6 && Math.abs(RAIL_DIR16_DZ[8] - 1) < 1e-6);
  assert.ok(Math.abs(RAIL_DIR16_DX[12] + 1) < 1e-6 && Math.abs(RAIL_DIR16_DZ[12]) < 1e-6);
  // Half-diagonal 22.5 deg (dir16 = 1)
  assert.ok(Math.abs(Math.hypot(RAIL_DIR16_DX[1], RAIL_DIR16_DZ[1]) - 1) < 1e-5);

  // Ground and Elevated tracks can cross cleanly over the exact same (gx, gz) tile
  const groundRail = rn.addRailNode(10, 10, 4, 'ground');
  const elevatedRail = rn.addRailNode(10, 10, 0, 'elevated');
  assert.equal(rn.rails.size, 2);
  assert.notEqual(groundRail.id, elevatedRail.id);
  assert.equal(groundRail.layer, 'ground');
  assert.equal(elevatedRail.layer, 'elevated');

  // Rail ramp bridges ground to elevated
  rn.addRailRamp(12, 10, 1);
  assert.ok(rn.ramps.has('12,10'));
  assert.ok(rn.rails.size >= 7, 'Rail ramp seeds sloped transition segments');

  // Capybara walks smoothly across rails and trackside signals
  assert.equal(isCapytorioMachineSolid('chest', 'rail'), false);
  assert.equal(isCapytorioMachineSolid('chest', 'rail_signal'), false);
  assert.equal(isCapytorioMachineSolid('chest', 'rail_chain_signal'), false);

  // All 8 Milestone 2A entities are live placeables with expected footprints
  for (const id of [
    'rail_ramp',
    'rail_support',
    'rail_signal',
    'rail_chain_signal',
    'fluid_wagon',
    'car',
    'tank',
    'spidertron',
  ]) {
    assert.ok(CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[id], `Missing placeable ${id}`);
    assert.equal(CAPYTORIO_ENTITY_CATALOG[id]?.status, 'live', `${id} must be promoted to live`);
  }
  assert.deepEqual(getCapytorioFootprint('chest', 'rail_ramp', 0), { width: 4, height: 16 });
  assert.deepEqual(getCapytorioFootprint('chest', 'rail_ramp', 1), { width: 16, height: 4 });
  assert.deepEqual(getCapytorioFootprint('chest', 'rail_support', 0), { width: 3, height: 3 });
  assert.deepEqual(getCapytorioFootprint('chest', 'tank', 0), { width: 2, height: 3 });
  assert.deepEqual(getCapytorioFootprint('chest', 'tank', 1), { width: 3, height: 2 });
  assert.deepEqual(getCapytorioFootprint('chest', 'spidertron', 0), { width: 3, height: 3 });
});

test('Milestone 2A: Smart Rail Planner routes curved tracks and auto-inserts ramps & supports over obstacles when Elevated Rails is unlocked', () => {
  const rn = new CapytorioRailNetwork();
  // Create a vertical wall of water/buildings at gx = 6 blocking ground passage from (0,0) -> (14,0)
  const isBlockedWall = (gx: number, _gz: number) => gx >= 5 && gx <= 8;

  // Without Elevated Rails unlocked, ground route cannot cross an infinite wall
  const blockedPlan = rn.planSmartRailPath(0, 0, 4, 'ground', 14, 0, 'ground', {
    elevatedRailsUnlocked: false,
    isTileBlockedGround: isBlockedWall,
    maxNodes: 900,
  });
  assert.equal(blockedPlan.valid, false, 'Ground-only planner must refuse crossing full obstacle wall');

  // With Elevated Rails unlocked, planner automatically inserts Rail Ramps & Elevated span over the wall!
  const elevatedPlan = rn.planSmartRailPath(0, 0, 4, 'ground', 14, 0, 'ground', {
    elevatedRailsUnlocked: true,
    isTileBlockedGround: isBlockedWall,
    maxNodes: 2400,
  });
  assert.equal(elevatedPlan.valid, true, `Expected elevated overpass plan, got: ${elevatedPlan.reason}`);
  assert.ok(elevatedPlan.requiredRamps >= 2, `Expected up + down ramps, got ${elevatedPlan.requiredRamps}`);
  assert.ok(
    elevatedPlan.segments.some((s) => s.layer === 'elevated'),
    'Plan must route elevated over the obstacle wall'
  );

  // Long elevated span inserts spaced Rail Supports automatically
  const longSpan = rn.planSmartRailPath(0, 20, 4, 'elevated', 22, 20, 'elevated', {
    elevatedRailsUnlocked: true,
  });
  assert.equal(longSpan.valid, true);
  assert.ok(longSpan.requiredSupports >= 2, `Expected >= 2 supports across 22-tile elevated viaduct, got ${longSpan.requiredSupports}`);

  // Engine-level toggle + Free Build commit works cleanly
  const engine = new CapytorioFactoryEngine();
  assert.equal(engine.getRailPlannerLayer(), 'ground');
  // Without elevated_rail tech or Free Build Mode, toggling stays on ground
  assert.equal(engine.toggleRailPlannerLayer(), 'ground');
  engine.freeBuildMode = true;
  assert.equal(engine.toggleRailPlannerLayer(), 'elevated');
  const preview = engine.previewSmartRailPlan(2, 2, 10, 6);
  assert.equal(preview.valid, true);
  assert.ok(preview.segments.length >= 8);
  const committed = engine.commitSmartRailPlan();
  assert.equal(committed.ok, true);
  assert.ok(committed.placed >= 8);
});

test('Milestone 2A: Automatic block partitioning & deadlock-safe chain-signal reservation prevent intersection deadlocks', () => {
  const rn = new CapytorioRailNetwork();
  // Build a straight Eastbound corridor x = 0..15 with a fork at x = 6 going North to (6,-4)
  for (let x = 0; x <= 15; x++) {
    rn.addRailNode(x, 0, 4, 'ground');
  }
  for (let z = -1; z >= -5; z--) {
    rn.addRailNode(6, z, 0, 'ground');
  }

  // Chain signal entering intersection at x = 3 (approach x=3, guards block containing x=4..7)
  const chainSig = rn.addRailSignal(3, 0, 4, true, 'ground');
  // Regular exit signal on East branch at x = 8 (guards block x=9..15)
  const eastExitSig = rn.addRailSignal(8, 0, 4, false, 'ground');
  // Regular exit signal on North branch at (6,-2) (guards block z=-3..-5)
  const northExitSig = rn.addRailSignal(6, -2, 0, false, 'ground');

  rn.rebuildBlocks();
  assert.ok(rn.blocks.size >= 4, `Expected >= 4 partitioned blocks, got ${rn.blocks.size}`);
  assert.notEqual(chainSig.guardedBlockId, eastExitSig.guardedBlockId);
  assert.notEqual(eastExitSig.guardedBlockId, northExitSig.guardedBlockId);

  // With all exits clear -> all signals green
  rn.evaluateSignals();
  assert.equal(chainSig.state, 'green');
  assert.equal(eastExitSig.state, 'green');
  assert.equal(northExitSig.state, 'green');

  // Park Train 1 occupying the East exit block (x = 12, z = 0)
  const blocker = rn.spawnRollingStock('locomotive', 12, 0, 'ground');
  assert.ok(blocker);
  rn.evaluateSignals();
  assert.equal(eastExitSig.state, 'red', 'Occupied East exit block turns regular signal red');
  assert.equal(northExitSig.state, 'green', 'Clear North branch remains green');
  assert.equal(
    chainSig.state,
    'blue',
    'Chain signal turns authentic Factorio blue when one exit is clear and another is blocked'
  );

  // Train 2 approaching chain signal headed East MUST NOT reserve or enter the intersection!
  const approaching = rn.spawnRollingStock('locomotive', 1, 0, 'ground')!;
  approaching.pathKeys = [];
  for (let x = 1; x <= 14; x++) approaching.pathKeys.push(`${x},0,0`);
  const eastCheck = rn.tryReservePathThroughSignals(approaching, 3); // transition x=3 -> x=4 (chain signal)
  assert.equal(
    eastCheck.allowed,
    false,
    'Deadlock-safe chain signal must hold Eastbound train outside intersection while East exit is occupied'
  );

  // If Train 2 routes North instead (clear exit!), chain signal allows atomic reservation of intersection + North exit!
  approaching.pathKeys = ['1,0,0', '2,0,0', '3,0,0', '4,0,0', '5,0,0', '6,0,0', '6,-1,0', '6,-2,0', '6,-3,0'];
  const northCheck = rn.tryReservePathThroughSignals(approaching, 3);
  assert.equal(northCheck.allowed, true, 'Chain signal must permit routing to the clear North exit');
  assert.ok(northCheck.blocksToReserve.length >= 2, 'Atomic reservation covers both intersection and exit block');
});

test('Milestone 2A: Trains burn chemical fuel, dock Fluid Wagons (50,000), sync Train Groups, and trigger Fuel-Low & Wildcard Interrupts', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;

  // Build track x = 0..16 with 3 named stations: "Mine", "Refuel", and "iron_ore Unload"
  for (let x = 0; x <= 16; x++) {
    engine.railNetwork.addRailNode(x, 0, 4, 'ground');
  }
  const stopMine = engine.railNetwork.addTrainStop(2, 1, 4, 'Mine');
  engine.railNetwork.addTrainStop(8, 1, 4, 'Refuel');
  engine.railNetwork.addTrainStop(14, 1, 4, 'iron_ore Unload');
  engine.railNetwork.rebuildBlocks();

  // Place a filled Storage Tank next to "Mine" station to verify 50,000 Fluid Wagon docking
  const tankRes = engine.placeMachine('storage_tank', 2, -4, 0);
  assert.equal(tankRes.ok, true);
  assert.ok(tankRes.machine);
  const tankSeg = engine.fluidNetwork.getMachineBoxSegment(tankRes.machine.id, 0);
  assert.ok(tankSeg, 'Placed storage tank has a live fluid segment');
  tankSeg.fluidId = 'crude_oil';
  tankSeg.amount = 15_000;
  tankSeg.temperature = 25;

  // Spawn articulated 3-car consist: Locomotive + Cargo Wagon + Fluid Wagon
  const train = engine.railNetwork.spawnRollingStock('locomotive', 2, 0, 'ground', 'legendary')!;
  const sameTrainCargo = engine.railNetwork.spawnRollingStock('cargo_wagon', 1, 0, 'ground', 'rare');
  const sameTrainFluid = engine.railNetwork.spawnRollingStock('fluid_wagon', 0, 0, 'ground', 'normal');
  assert.equal(sameTrainCargo?.id, train.id, 'Cargo wagon auto-couples to adjacent locomotive');
  assert.equal(sameTrainFluid?.id, train.id, 'Fluid wagon auto-couples to train consist');
  assert.equal(train.cars.length, 3);
  assert.equal(engine.railNetwork.getCargoWagonMaxSlots(train.cars[1]), 60, 'Rare cargo wagon gets 1.5x = 60 slots');

  // Verify Fluid Wagon docks and pumps crude_oil at station up to 50,000 capacity
  train.mode = 'automatic';
  train.cars[0].fuelMj = 2; // Low fuel to test Fuel-Low Interrupt!
  train.cars[1].cargo.iron_ore = 500;
  train.cars[2].worldX = 2 * CAPYTORIO_TILE_SIZE;
  train.cars[2].worldZ = -1 * CAPYTORIO_TILE_SIZE;
  assert.equal(FLUID_WAGON_CAPACITY, 50_000);

  // Configure Factorio 2.0 Train Group with Fuel-Low Interrupt + Wildcard Item Interrupt
  engine.railNetwork.upsertTrainGroup({
    name: 'Iron Express',
    schedule: [
      { station: 'Mine', waitConditions: [{ type: 'time_passed', seconds: 0.5 }] },
      { station: 'iron_ore Unload', waitConditions: [{ type: 'time_passed', seconds: 1 }] },
    ],
    interrupts: [
      {
        id: 'ir-fuel',
        name: 'Low Fuel Refuel',
        triggerType: 'fuel_low',
        fuelThresholdMj: 10,
        targetStation: 'Refuel',
        waitConditions: [{ type: 'time_passed', seconds: 1 }],
      },
      {
        id: 'ir-wild',
        name: 'Wildcard Cargo Drop',
        triggerType: 'wildcard_item',
        targetStation: '[item] Unload',
        waitConditions: [{ type: 'empty_cargo' }],
      },
    ],
  });
  engine.railNetwork.assignTrainToGroup(train.id, 'Iron Express');
  assert.equal(train.schedule.length, 2);
  assert.equal(train.interrupts.length, 2);

  // Start docked at Mine so wait condition completes and Fuel-Low interrupt triggers!
  train.state = 'wait_station';
  train.dockedStopId = stopMine.id;
  stopMine.stoppedTrainId = train.id;

  // Step 1.0s -> fluid pumps into Fluid Wagon AND Fuel-Low interrupt inserts temporary "Refuel" stop!
  for (let i = 0; i < 12; i++) {
    engine.step(0.08);
  }
  assert.ok(train.cars[2].fluidAmount > 500, `Fluid wagon should pump crude oil at station, got ${train.cars[2].fluidAmount}`);
  assert.equal(train.cars[2].fluidId, 'crude_oil');
  assert.ok(
    train.schedule.some((s) => s.station === 'Refuel' && s.temporary),
    'Fuel-Low interrupt must dynamically insert temporary Refuel stop'
  );

  // Top up fuel with Rocket fuel, clear temporary Refuel stop, and verify train accelerates along track!
  engine.railNetwork.addFuelToTrain(train.id, 'rocket_fuel', 5);
  train.cars[0].fuelMj = 100;
  for (let i = 0; i < 30; i++) {
    engine.step(0.08);
  }
  assert.ok(train.cars[0].worldX > 2 * CAPYTORIO_TILE_SIZE, 'Automated locomotive should drive forward toward destination');
});

test('Milestone 2A: Drivable Car, Tank, and 8-leg IK Spidertron (steps over buildings + remote waypoints) + v6 save round-trip', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;

  // Place a solid building wall directly in front of (0, -2) to compare Car vs Spidertron traversal
  const wallRes = engine.placeMachine('assembling_machine_1', -1, -4, 0);
  assert.equal(wallRes.ok, true);

  // 1. Car drives forward with Ackermann steering and respects solid building collisions
  const car = engine.railNetwork.spawnVehicle('car', 0, 0, 0);
  assert.equal(engine.embarkNearestVehicle(0.5, 0.5), true);
  const startCarZ = car.worldZ;
  for (let i = 0; i < 15; i++) {
    engine.applyActiveVehicleDriveInput(0.08, 0, 1.0);
  }
  assert.ok(car.worldZ < startCarZ, 'Car accelerates forward along -Z');
  assert.ok(car.fuelMj < 4, 'Car consumes chemical fuel while throttling');
  const exitPos = engine.disembarkActiveVehicle();
  assert.ok(exitPos, 'Disembarking returns valid exit coordinates');

  // 2. Tank rotates in place (tracked pivot steering) and fires cannon
  const tank = engine.railNetwork.spawnVehicle('tank', 20, 20, 0);
  assert.equal(engine.embarkNearestVehicle(20, 20), true);
  const beforeYaw = tank.yaw;
  const fireRes = engine.applyActiveVehicleDriveInput(0.1, 1.0, 0, true);
  assert.ok(tank.yaw > beforeYaw, 'Tank pivots in place even at 0 throttle');
  assert.equal(fireRes?.firedWeapon, true, 'Tank fires shell when fire is pressed');
  assert.ok(tank.equipmentGrid, 'Tank includes personal equipment grid');
  engine.disembarkActiveVehicle();

  // 3. Spidertron walks autonomously via Remote Control Waypoint RIGHT OVER the solid assembling machine with 8-leg IK!
  const spider = engine.railNetwork.spawnVehicle('spidertron', 0, 2, 0);
  const initialFootZ = spider.legFootWorld[2];
  assert.equal(engine.railNetwork.setSpidertronRemoteTarget(spider.id, 0, -18), true);
  for (let i = 0; i < 40; i++) {
    engine.step(0.08);
  }
  assert.ok(spider.worldZ < -12, `Spidertron must step straight over solid buildings to waypoint, got z=${spider.worldZ}`);
  assert.notEqual(spider.legFootWorld[2], initialFootZ, 'Spidertron 8-leg IK solver updates foot positions while walking');
  assert.ok(spider.equipmentGrid, 'Spidertron includes MK2 equipment grid');

  // 4. Version 6 Save/Hydrate round-trip preserves rails, ramps, signals, stops, trains, groups & vehicles
  engine.railNetwork.addRailNode(4, 4, 2, 'elevated', false, 1);
  engine.railNetwork.addRailSupport(4, 4);
  engine.railNetwork.addTrainStop(4, 5, 2, 'Sky Depot', 'elevated');
  const saved = engine.serialize();
  assert.equal(saved.version, 6);
  assert.ok(saved.railNetwork, 'v6 save includes serialized railNetwork');

  const restored = new CapytorioFactoryEngine(saved);
  assert.equal(restored.railNetwork.vehicles.length, 3);
  assert.equal(restored.railNetwork.supports.size, 1);
  assert.ok(
    Array.from(restored.railNetwork.stops.values()).some((s) => s.name === 'Sky Depot' && s.layer === 'elevated')
  );
  assert.equal(restored.getRailNetworkSummary().vehicleCount, 3);

  // 5. Instanced 3D CapytorioRailRenderer syncs elevated rails, signals, trains & 8-leg Spidertron cleanly
  const renderer = new CapytorioRailRenderer();
  renderer.sync(restored, 0, 0, 420);
  assert.ok(ELEVATED_RAIL_HEIGHT_M > 3.5);
  renderer.dispose();
});

test('Milestone 2A regressions: placeMachine Car/Locomotive without self-trap, overpass pathfinding, demolish cleanup, non-oscillating fluid unload & chained signals', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;

  // 1. Placing Car via placeMachine() does not trap itself in a solid spawn machine
  const carPlace = engine.placeMachine('car', 10, 10, 0);
  assert.equal(carPlace.ok, true, 'placeMachine("car") succeeds');
  assert.equal(engine.getMachineAt(10, 10), undefined, 'Mobile vehicle does not leave static solid spawn machine');
  assert.equal(engine.railNetwork.vehicles.length, 1);
  const placedCar = engine.railNetwork.vehicles[0];
  assert.equal(engine.embarkNearestVehicle(placedCar.worldX, placedCar.worldZ), true);
  const carStartZ = placedCar.worldZ;
  for (let i = 0; i < 12; i++) {
    engine.applyActiveVehicleDriveInput(0.08, 0, 1.0);
  }
  assert.ok(placedCar.worldZ < carStartZ - 2, `Placed Car must drive freely out of spawn tile, moved dz=${placedCar.worldZ - carStartZ}`);
  const safeExit = engine.disembarkActiveVehicle();
  assert.ok(safeExit);

  // 2. Placing Locomotive directly onto a manually placed Rail succeeds and demolishes cleanly
  assert.equal(engine.placeMachine('rail', 2, 2, 1).ok, true);
  assert.equal(engine.placeMachine('locomotive', 2, 2, 1).ok, true, 'Locomotive places directly onto existing Rail');
  assert.equal(engine.railNetwork.trains.length, 1);
  // Demolishing tile removes vehicle/car cleanly
  const carGx = Math.round(placedCar.worldX / CAPYTORIO_TILE_SIZE);
  const carGz = Math.round(placedCar.worldZ / CAPYTORIO_TILE_SIZE);
  assert.ok(engine.demolishAt(carGx, carGz), 'demolishAt removes mobile vehicle at its current location');
  assert.equal(engine.railNetwork.vehicles.length, 0);

  // 3. Smart Rail Planner overpass is graph-connected end-to-end and demolishable
  const rn = new CapytorioRailNetwork();
  const wall = (gx: number) => gx >= 5 && gx <= 8;
  const overpassPlan = rn.planSmartRailPath(0, 0, 4, 'ground', 14, 0, 'ground', {
    elevatedRailsUnlocked: true,
    isTileBlockedGround: wall,
    maxNodes: 2400,
  });
  assert.equal(overpassPlan.valid, true);
  rn.commitSmartRailPlan(overpassPlan);
  const overpassRoute = rn.findPathBetweenRailKeys('0,0,0', '14,0,0');
  assert.ok(overpassRoute && overpassRoute.length >= 14, 'Trains must pathfind across Smart-Rail-Planner overpasses');

  // Ramp removal cleans up its sloped ramp rail nodes
  rn.addRailRamp(30, 30, 1);
  assert.ok(rn.rails.has('30,30,0'));
  assert.equal(rn.removeRailRamp(30, 30), true);
  assert.equal(rn.rails.has('30,30,0'), false, 'removeRailRamp cleans up seeded sloped ramp nodes');

  // 4. Fluid wagon unloading at an Unload station drains monotonically without oscillating back
  const uEngine = new CapytorioFactoryEngine();
  uEngine.freeBuildMode = true;
  for (let x = 0; x <= 6; x++) uEngine.railNetwork.addRailNode(x, 0, 4, 'ground');
  const unloadStop = uEngine.railNetwork.addTrainStop(3, 1, 4, 'Crude Oil Unload');
  uEngine.railNetwork.rebuildBlocks();
  const unloadTankRes = uEngine.placeMachine('storage_tank', 3, -3, 0);
  assert.equal(unloadTankRes.ok, true);
  const unloadSeg = uEngine.fluidNetwork.getMachineBoxSegment(unloadTankRes.machine!.id, 0)!;
  unloadSeg.fluidId = null;
  unloadSeg.amount = 0;

  const uTrain = uEngine.railNetwork.spawnRollingStock('locomotive', 4, 0, 'ground')!;
  uEngine.railNetwork.spawnRollingStock('fluid_wagon', 3, 0, 'ground');
  uTrain.mode = 'automatic';
  uTrain.schedule = [{ station: 'Crude Oil Unload', waitConditions: [{ type: 'empty_cargo' }] }];
  uTrain.state = 'wait_station';
  uTrain.dockedStopId = unloadStop.id;
  unloadStop.stoppedTrainId = uTrain.id;
  uTrain.cars[1].fluidId = 'crude_oil';
  uTrain.cars[1].fluidAmount = 2_000;
  uTrain.cars[1].worldX = 3 * CAPYTORIO_TILE_SIZE;
  uTrain.cars[1].worldZ = 0;

  let prevWagonFluid = uTrain.cars[1].fluidAmount;
  for (let i = 0; i < 10; i++) {
    uEngine.step(0.08);
    assert.ok(
      uTrain.cars[1].fluidAmount <= prevWagonFluid + 1e-6,
      `Fluid wagon must unload monotonically without oscillating: ${prevWagonFluid} -> ${uTrain.cars[1].fluidAmount}`
    );
    prevWagonFluid = uTrain.cars[1].fluidAmount;
  }
  assert.ok(unloadSeg.amount > 500, `Unload tank should receive crude oil, got ${unloadSeg.amount}`);

  // 5. Chained chain-signals propagate red across multi-block intersections & Spidertron stays grounded at worldY=0
  const sigNet = new CapytorioRailNetwork();
  for (let x = 0; x <= 14; x++) sigNet.addRailNode(x, 0, 4, 'ground');
  const chain1 = sigNet.addRailSignal(2, 0, 4, true, 'ground');
  const chain2 = sigNet.addRailSignal(6, 0, 4, true, 'ground');
  const regExit = sigNet.addRailSignal(10, 0, 4, false, 'ground');
  sigNet.rebuildBlocks();
  sigNet.spawnRollingStock('locomotive', 13, 0, 'ground');
  sigNet.evaluateSignals();
  assert.equal(regExit.state, 'red');
  assert.equal(chain2.state, 'red');
  assert.equal(chain1.state, 'red', 'Upstream chain signal must propagate red from downstream blocked chain signal');
  assert.equal(
    sigNet.findPathBetweenRailKeys('14,0,0', '0,0,0'),
    null,
    'Train pathfinding must reject driving backwards through one-way rail signals'
  );

  const spider = sigNet.spawnVehicle('spidertron', 0, 0, 0);
  sigNet.embarkNearest(0, 0);
  sigNet.applyPlayerDriveInput(0.08, 0, 1.0);
  assert.equal(spider.worldY, 0, 'Spidertron worldY stays grounded at 0 so renderer does not double-apply height');
});

test('Capytorio Smart Rail Dragging, Click-to-Click Ghost Planner, Ghost Persistence & Build Ghosts', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = false;
  engine.addPocketItem('rail', 20);
  engine.equipPlaceableTool('rail');

  // 1. Smart Rail Dragging auto-infers heading from bare ground in any direction
  const dragSouth = engine.previewSmartRailPlan(0, 0, 0, 6, undefined, 'ground', 'ground', {
    autoInferStartHeading: true,
  });
  assert.equal(dragSouth.valid, true);
  assert.equal(dragSouth.startDir16, 8, 'Dragging south should auto-infer heading South (dir16=8)');
  assert.equal(dragSouth.affordable, true);
  assert.equal(dragSouth.isGhostPlan, false);
  const commitSouth = engine.commitSmartRailPlan();
  assert.equal(commitSouth.ok, true);
  assert.equal(commitSouth.placed, 7);
  assert.equal(commitSouth.isGhost, false);
  assert.equal(engine.getPocketItemCount('rail'), 13);

  // 2. Starting on an existing rail snaps to its tangent and does not double-charge the overlap tile
  const chained = engine.previewSmartRailPlan(0, 6, 6, 12, undefined, 'ground', 'ground', {
    autoInferStartHeading: true,
  });
  assert.equal(chained.valid, true);
  assert.equal(chained.startDir16, 8, 'Snaps to existing rail forward tangent');
  assert.equal(
    chained.requiredRails,
    chained.segments.length - 1,
    'Existing overlap anchor rail should not be double-charged'
  );

  // 3. Click-to-click Rail Ghost Planner: anchor -> hover -> [R] rotate target heading -> commit -> cancel
  engine.anchorRailGhostPlanner(10, 0);
  assert.equal(engine.getRailNetworkSummary().ghostPlannerActive, true);
  const rotatedDir = engine.rotateRailGhostPlannerTarget(false);
  const hoveredPlan = engine.updateRailGhostPlannerPreview(18, 6);
  assert.equal(hoveredPlan.valid, true);
  assert.equal(hoveredPlan.endDir16, rotatedDir, 'Click-to-click planner honors rotated target arrival heading');

  // Toggle Ghost Mode -> commits persistent translucent rail ghosts without spending pocket stock
  const railsBeforeGhost = engine.getPocketItemCount('rail');
  assert.equal(engine.toggleRailGhostMode(), true);
  engine.updateRailGhostPlannerPreview(18, 6);
  assert.equal(engine.getRailNetworkSummary().previewIsGhost, true);
  const ghostCommit = engine.commitSmartRailPlan();
  assert.equal(ghostCommit.ok, true);
  assert.equal(ghostCommit.isGhost, true);
  assert.ok((ghostCommit.placedGhosts ?? 0) >= 8);
  assert.equal(engine.getPocketItemCount('rail'), railsBeforeGhost, 'Ghost commit consumes 0 pocket rails');
  assert.ok(engine.getRailNetworkSummary().ghostCount >= 8);

  // 4. Insufficient pocket stock automatically marks preview as ghost and falls back cleanly on commit
  assert.equal(engine.toggleRailGhostMode(), false);
  const lowStockPlan = engine.previewSmartRailPlan(0, 20, 20, 20, 4, 'ground', 'ground');
  assert.equal(lowStockPlan.valid, true);
  assert.equal(lowStockPlan.affordable, false);
  assert.equal(lowStockPlan.isGhostPlan, true);
  assert.ok(lowStockPlan.missingSummary?.includes('Rail'));
  const fallbackCommit = engine.commitSmartRailPlan(undefined, { fallbackToGhost: true });
  assert.equal(fallbackCommit.ok, true);
  assert.equal(fallbackCommit.isGhost, true);
  assert.equal(engine.getPocketItemCount('rail'), 13, 'Fallback ghost commit preserves remaining pocket rails');

  // 5. Pipette picks rail over ghost rails; demolishAt removes ghost without refunding items
  assert.equal(engine.equipPlaceableTool('mine'), true);
  assert.equal(
    engine.getRailNetworkSummary().ghostPlannerActive,
    false,
    'Switching away from rail tool cancels active Rail Ghost Planner'
  );
  const pipRes = engine.pipetteAt(0, 20);
  assert.equal(pipRes.picked, true);
  assert.equal(pipRes.tool, 'rail');

  const ghostsBeforeDemolish = engine.getRailNetworkSummary().ghostCount;
  assert.ok(engine.demolishAt(0, 20));
  assert.equal(engine.getRailNetworkSummary().ghostCount, ghostsBeforeDemolish - 1);
  assert.equal(engine.getPocketItemCount('rail'), 13, 'Demolishing a rail ghost does not refund items');

  // 6. Save/Hydrate v6 round-trip preserves committed rail ghosts
  const saved = engine.serialize();
  assert.ok((saved.railNetwork?.ghostRails?.length ?? 0) > 0);
  const hydrated = new CapytorioFactoryEngine(saved);
  assert.equal(
    hydrated.getRailNetworkSummary().ghostCount,
    engine.getRailNetworkSummary().ghostCount,
    'v6 serialize/hydrate round-trip preserves committed rail ghosts'
  );

  // 7. Build Ghosts materializes up to pocket budget and Clear removes remaining ghosts
  const builtRes = hydrated.buildRailGhosts();
  assert.equal(builtRes.builtRails, 13, 'buildRailGhosts materializes ghosts up to available pocket stock');
  assert.equal(hydrated.getPocketItemCount('rail'), 0);
  assert.ok(builtRes.remaining > 0);
  const cleared = hydrated.clearAllRailGhosts();
  assert.equal(cleared, builtRes.remaining);
  assert.equal(hydrated.getRailNetworkSummary().ghostCount, 0);

  // 8. CapytorioRailRenderer aligns to CAPYTORIO_WORLD_ORIGIN_X/Z and renders rails, ghosts & hover preview visibly
  hydrated.equipPlaceableTool('rail');
  hydrated.hoveredGx = 2;
  hydrated.hoveredGz = 2;
  hydrated.previewSmartRailPlan(0, 0, 6, 0, undefined, 'ground', 'ground', {
    autoInferStartHeading: true,
  });
  hydrated.railNetwork.commitSmartRailPlanAsGhosts(hydrated.railNetwork.activeSmartRailPreview!);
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
  hydrated.railNetwork.spawnVehicle('car', 0, 0, 0);
  assert.doesNotThrow(() =>
    renderer.sync(hydrated, CAPYTORIO_WORLD_ORIGIN_X, CAPYTORIO_WORLD_ORIGIN_Z, 420)
  );
  // Verify instanced meshes actually populated non-zero visible counts (not distance-culled at world origin)
  const instancedCounts = renderer.root.children.map((c) => ('count' in c ? (c as { count: number }).count : 0));
  assert.ok(
    instancedCounts.some((cnt) => cnt >= 7),
    `Expected visible rail/ghost/preview instances when synced at Capytorio world origin, got [${instancedCounts.join(', ')}]`
  );
  // Verify hover ghost renders even when activeSmartRailPreview is cleared while Rail tool is equipped
  hydrated.clearSmartRailPreview();
  assert.doesNotThrow(() =>
    renderer.sync(hydrated, CAPYTORIO_WORLD_ORIGIN_X, CAPYTORIO_WORLD_ORIGIN_Z, 420)
  );
  renderer.dispose();
});
