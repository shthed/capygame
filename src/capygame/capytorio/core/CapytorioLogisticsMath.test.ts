import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  canCapytorioToolFlip,
  computeBeltSideLoadZone,
  computeEntityFlipTransform,
  computeInserterBeltDropLane,
  computeInserterDropOffsetInto,
  computeMachineFrontEjectTile,
  computeOrthogonalDir,
  computePowerGridSatisfaction,
  computeSmartBeltDragSteps,
  computeSplitterPorts,
  inferSmartBeltPlacementDir,
  isCapytorioBeltToolId,
  isCapytorioInserterToolId,
  isCapytorioSplitterToolId,
  isCapytorioUndergroundBeltToolId,
  oppositeCapytorioDir,
  resolveIntelligentSplitterPlacement,
  resolveSmartBeltDragFlowMode,
  resolveSmartBeltStepTargetDir,
  type CapytorioGridDir,
} from './CapytorioLogisticsMath';

describe('CapytorioLogisticsMath (Pure Grid, Splitter & Power Math)', () => {
  it('computes 90-degree symmetric one-sided front eject coordinates for unflipped and flipped 2x2 drills', () => {
    assert.equal(canCapytorioToolFlip('burner_mining_drill'), true);
    assert.equal(canCapytorioToolFlip('electric_mining_drill'), false);

    // 2x2 Burner mining drill at (10, 20), unflipped -> Left side of front edge (Factorio vector {-0.5, -1.3})
    assert.deepEqual(computeMachineFrontEjectTile(10, 20, 2, 2, 0, false), {
      targetGx: 10,
      targetGz: 19,
      edgeGx: 10,
      edgeGz: 20,
    });
    assert.deepEqual(computeMachineFrontEjectTile(10, 20, 2, 2, 1, false), {
      targetGx: 12,
      targetGz: 20,
      edgeGx: 11,
      edgeGz: 20,
    });
    assert.deepEqual(computeMachineFrontEjectTile(10, 20, 2, 2, 2, false), {
      targetGx: 11,
      targetGz: 22,
      edgeGx: 11,
      edgeGz: 21,
    });
    assert.deepEqual(computeMachineFrontEjectTile(10, 20, 2, 2, 3, false), {
      targetGx: 9,
      targetGz: 21,
      edgeGx: 10,
      edgeGz: 21,
    });

    // 2x2 Burner mining drill at (10, 20), flipped -> Right side of front edge
    assert.deepEqual(computeMachineFrontEjectTile(10, 20, 2, 2, 0, true), {
      targetGx: 11,
      targetGz: 19,
      edgeGx: 11,
      edgeGz: 20,
    });
    assert.deepEqual(computeMachineFrontEjectTile(10, 20, 2, 2, 1, true), {
      targetGx: 12,
      targetGz: 21,
      edgeGx: 11,
      edgeGz: 21,
    });
    assert.deepEqual(computeMachineFrontEjectTile(10, 20, 2, 2, 2, true), {
      targetGx: 10,
      targetGz: 22,
      edgeGx: 10,
      edgeGz: 21,
    });
    assert.deepEqual(computeMachineFrontEjectTile(10, 20, 2, 2, 3, true), {
      targetGx: 9,
      targetGz: 20,
      edgeGx: 10,
      edgeGz: 20,
    });

    // 3x3 Electric mining drill remains centered regardless of flipped flag
    assert.deepEqual(
      computeMachineFrontEjectTile(10, 20, 3, 3, 2, false),
      computeMachineFrontEjectTile(10, 20, 3, 3, 2, true)
    );
  });

  it('resolves canonical left/right splitter ports and forward outputs across rotations', () => {
    const north = computeSplitterPorts(4, 8, 0);
    assert.equal(north.leftGx, 4);
    assert.equal(north.rightGx, 5);
    assert.equal(north.leftOutGz, 7);
    assert.equal(north.rightOutGz, 7);

    const south = computeSplitterPorts(4, 8, 2);
    assert.equal(south.leftGx, 5);
    assert.equal(south.rightGx, 4);
    assert.equal(south.leftOutGz, 9);
    assert.equal(south.rightOutGz, 9);

    const east = computeSplitterPorts(4, 8, 1);
    assert.equal(east.leftGz, 8);
    assert.equal(east.rightGz, 9);
    assert.equal(east.leftOutGx, 5);
    assert.equal(east.rightOutGx, 5);
  });

  it('computes clamped power grid satisfaction cleanly', () => {
    assert.equal(computePowerGridSatisfaction(0, 0), 1);
    assert.equal(computePowerGridSatisfaction(900, 450), 1);
    assert.equal(computePowerGridSatisfaction(450, 900), 0.5);
    assert.equal(computePowerGridSatisfaction(-20, 500), 0);
  });

  it('interpolates gap-free orthogonal smart belt drag steps with axis inertia', () => {
    assert.equal(isCapytorioBeltToolId('belt'), true);
    assert.equal(isCapytorioBeltToolId('transport_belt'), true);
    assert.equal(isCapytorioBeltToolId('fast_transport_belt'), true);
    assert.equal(isCapytorioBeltToolId('express_transport_belt'), true);
    assert.equal(isCapytorioBeltToolId('inserter'), false);

    assert.equal(oppositeCapytorioDir(0), 2);
    assert.equal(oppositeCapytorioDir(1), 3);
    assert.equal(computeOrthogonalDir(0, 0, 0, 0), null);
    assert.equal(computeOrthogonalDir(0, 0, 3, 1), 1);
    assert.equal(computeOrthogonalDir(0, 0, 1, -4), 0);

    // Fast horizontal jump fills every intermediate tile
    assert.deepEqual(computeSmartBeltDragSteps(0, 0, 3, 0), [
      { gx: 1, gz: 0, travelDir: 1 },
      { gx: 2, gz: 0, travelDir: 1 },
      { gx: 3, gz: 0, travelDir: 1 },
    ]);

    // Diagonal sweep preserves preferred axis first so L-corners stay clean
    assert.deepEqual(computeSmartBeltDragSteps(0, 0, 2, 2, 1), [
      { gx: 1, gz: 0, travelDir: 1 },
      { gx: 2, gz: 0, travelDir: 1 },
      { gx: 2, gz: 1, travelDir: 2 },
      { gx: 2, gz: 2, travelDir: 2 },
    ]);
    assert.deepEqual(computeSmartBeltDragSteps(0, 0, 2, 2, 2), [
      { gx: 0, gz: 1, travelDir: 2 },
      { gx: 0, gz: 2, travelDir: 2 },
      { gx: 1, gz: 2, travelDir: 1 },
      { gx: 2, gz: 2, travelDir: 1 },
    ]);
  });

  it('distinguishes forward flow vs tail reverse-pull mode accurately', () => {
    // Empty start -> forward
    assert.equal(resolveSmartBeltDragFlowMode(null, 1, null), 'forward');
    // Rotated head belt (West) dragged West along East line -> forward (West)
    assert.equal(resolveSmartBeltDragFlowMode(3, 3, 1), 'forward');
    // Rotated tail belt (West) dragged East along East line -> reverse_pull (West)
    assert.equal(resolveSmartBeltDragFlowMode(3, 1, 1), 'reverse_pull');
    // Rotated tail belt (West) dragged East into South corner -> reverse_pull
    assert.equal(resolveSmartBeltDragFlowMode(3, 1, 2), 'reverse_pull');
    // Unrotated East line dragged West -> forward (flips all belts West)
    assert.equal(resolveSmartBeltDragFlowMode(1, 3, 1), 'forward');
    // Start on East belt dragged West into empty space -> forward
    assert.equal(resolveSmartBeltDragFlowMode(1, 3, null), 'forward');

    assert.equal(resolveSmartBeltStepTargetDir('forward', 1), 1);
    assert.equal(resolveSmartBeltStepTargetDir('reverse_pull', 1), 3);
    assert.equal(resolveSmartBeltStepTargetDir('reverse_pull', 2), 0);
  });

  it('FFF-442: expands canCapytorioToolFlip to inserters, pumpjack, asymmetric fluid machines, and excludes rail stops/signals', () => {
    const flippable = [
      'burner_inserter',
      'inserter',
      'long_handed_inserter',
      'fast_inserter',
      'bulk_inserter',
      'stack_inserter',
      'pumpjack',
      'burner_mining_drill',
      'oil_refinery',
      'chemical_plant',
      'biochamber',
      'electromagnetic_plant',
      'cryogenic_plant',
      'foundry',
      'thruster',
      'fusion_reactor',
      'fusion_generator',
      'assembling_machine_2',
      'assembling_machine_3',
    ];
    for (const id of flippable) {
      assert.equal(canCapytorioToolFlip(id), true, `Expected ${id} to be flippable`);
    }
    assert.equal(isCapytorioInserterToolId('stack_inserter'), true);
    assert.equal(isCapytorioInserterToolId('pumpjack'), false);

    // Train stops, rail signals, and symmetric buildings remain non-flippable
    for (const id of ['train_stop', 'rail_signal', 'rail_chain_signal', 'assembling_machine_1', 'electric_mining_drill', 'stone_furnace']) {
      assert.equal(canCapytorioToolFlip(id), false, `Expected ${id} to be non-flippable`);
    }
  });

  it('FFF-442: computeEntityFlipTransform reverses facing along flip axis and toggles flipped perpendicular to facing', () => {
    // Facing North (0): H toggles flipped, V reverses to South (2)
    assert.deepEqual(computeEntityFlipTransform(0, false, 'horizontal'), { dir: 0, flipped: true });
    assert.deepEqual(computeEntityFlipTransform(0, true, 'horizontal'), { dir: 0, flipped: false });
    assert.deepEqual(computeEntityFlipTransform(0, false, 'vertical'), { dir: 2, flipped: false });
    // Facing East (1): H reverses to West (3), V toggles flipped
    assert.deepEqual(computeEntityFlipTransform(1, false, 'horizontal'), { dir: 3, flipped: false });
    assert.deepEqual(computeEntityFlipTransform(1, false, 'vertical'), { dir: 1, flipped: true });
    // Facing South (2): H toggles flipped, V reverses to North (0)
    assert.deepEqual(computeEntityFlipTransform(2, false, 'horizontal'), { dir: 2, flipped: true });
    assert.deepEqual(computeEntityFlipTransform(2, false, 'vertical'), { dir: 0, flipped: false });
    // Facing West (3): H reverses to East (1), V toggles flipped
    assert.deepEqual(computeEntityFlipTransform(3, false, 'horizontal'), { dir: 1, flipped: false });
    assert.deepEqual(computeEntityFlipTransform(3, true, 'vertical'), { dir: 3, flipped: false });

    // Chiral asymmetric buildings perform true 2D geometric reflection (toggling flipped on BOTH axes)
    assert.deepEqual(computeEntityFlipTransform(0, false, 'vertical', 'oil_refinery'), { dir: 2, flipped: true });
    assert.deepEqual(computeEntityFlipTransform(1, false, 'horizontal', 'pumpjack'), { dir: 3, flipped: true });

    // Centered-port fluid assemblers only flip along their fluid axis and never set flipped (no double-inversion)
    assert.deepEqual(computeEntityFlipTransform(0, false, 'vertical', 'assembling_machine_2'), { dir: 2, flipped: false });
    assert.deepEqual(computeEntityFlipTransform(0, false, 'horizontal', 'assembling_machine_2'), { dir: 0, flipped: false });
    assert.deepEqual(computeEntityFlipTransform(1, false, 'horizontal', 'assembling_machine_3'), { dir: 3, flipped: false });
  });

  it('FFF-442: computes canonical inserter drop-lane (perpendicular far/near & parallel right/left) and +/-0.22 tile arrow offsets', () => {
    // Perpendicular: Inserter facing South (2) dropping onto East-going belt (1):
    // Belt right vector is South (+Z) -> far lane is lane 1 (South/right of belt), near lane is lane 0 (North/left of belt)
    assert.equal(computeInserterBeltDropLane(2, 1, false), 1, 'S->E belt unflipped drops far lane (1)');
    assert.equal(computeInserterBeltDropLane(2, 1, true), 0, 'S->E belt flipped drops near lane (0)');

    // Perpendicular: Inserter facing North (0) dropping onto East-going belt (1):
    // Belt right vector is South (+Z), inserter moves North (-Z) -> far lane is lane 0 (North/left of belt), near lane is lane 1
    assert.equal(computeInserterBeltDropLane(0, 1, false), 0, 'N->E belt unflipped drops far lane (0)');
    assert.equal(computeInserterBeltDropLane(0, 1, true), 1, 'N->E belt flipped drops near lane (1)');

    // Parallel along belt: Inserter facing East (1) onto East-going belt (1):
    // Default drops onto right-hand lane from inserter facing = lane 1; flipped = lane 0
    assert.equal(computeInserterBeltDropLane(1, 1, false), 1, 'E->E belt unflipped drops right-hand lane (1)');
    assert.equal(computeInserterBeltDropLane(1, 1, true), 0, 'E->E belt flipped drops left-hand lane (0)');

    // Parallel against belt: Inserter facing West (3) onto East-going belt (1):
    // Inserter right-hand side is North (-Z) = belt left lane (0)! Flipped drops onto inserter left-hand side (South = belt lane 1)
    assert.equal(computeInserterBeltDropLane(3, 1, false), 0, 'W->E belt unflipped drops inserter right-hand lane (belt lane 0)');
    assert.equal(computeInserterBeltDropLane(3, 1, true), 1, 'W->E belt flipped drops inserter left-hand lane (belt lane 1)');

    // Verify +/-0.22 tile visual drop offset flips cleanly
    const offUnflipped = { dx: 0, dz: 0 };
    const offFlipped = { dx: 0, dz: 0 };
    computeInserterDropOffsetInto(2, 1, false, 1, offUnflipped);
    computeInserterDropOffsetInto(2, 1, true, 1, offFlipped);
    assert.ok(Math.abs(offUnflipped.dz - 0.22) < 1e-6, 'S->E unflipped shifts +0.22 Z (far)');
    assert.ok(Math.abs(offFlipped.dz + 0.22) < 1e-6, 'S->E flipped shifts -0.22 Z (near)');
  });

  it('computes exact physical belt side-load zones (0.696 downstream / 0.304 upstream) for left and right feeders', () => {
    assert.equal(isCapytorioSplitterToolId('fast_splitter'), true);
    assert.equal(isCapytorioSplitterToolId('transport_belt'), false);
    assert.equal(isCapytorioUndergroundBeltToolId('express_underground_belt'), true);
    assert.equal(isCapytorioUndergroundBeltToolId('splitter'), false);

    // Left-side feeder (e.g. North->South into East belt): feeder lane 0 is East (downstream ~0.696), lane 1 is West (upstream ~0.304)
    const leftDown = computeBeltSideLoadZone(true, 0, 2.5, 0.49, 0.875);
    assert.equal(leftDown.isDownstream, true);
    assert.ok(Math.abs(leftDown.centerProg - 0.696) < 1e-4);
    assert.ok(leftDown.minProg >= 0.5 && leftDown.maxProg <= 0.875);

    const leftUp = computeBeltSideLoadZone(true, 1, 2.5, 0.49, 0.875);
    assert.equal(leftUp.isDownstream, false);
    assert.ok(Math.abs(leftUp.centerProg - 0.304) < 1e-4);
    assert.ok(leftUp.minProg >= 0.2 && leftUp.maxProg <= 0.5);

    // Right-side feeder (e.g. South->North into East belt): feeder lane 1 is East (downstream ~0.696), lane 0 is West (upstream ~0.304)
    const rightDown = computeBeltSideLoadZone(false, 1, 2.5, 0.49, 0.875);
    assert.equal(rightDown.isDownstream, true);
    assert.ok(Math.abs(rightDown.centerProg - 0.696) < 1e-4);

    const rightUp = computeBeltSideLoadZone(false, 0, 2.5, 0.49, 0.875);
    assert.equal(rightUp.isDownstream, false);
    assert.ok(Math.abs(rightUp.centerProg - 0.304) < 1e-4);
  });

  it('infers smart belt placement direction from inline feeders, receivers, and collinear gaps', () => {
    // Belt behind (4, 0) feeding East (dir=1) into (5, 0) -> infers East even when cursor is North (0)
    const dirFromBehind = inferSmartBeltPlacementDir(5, 0, 0, {
      probeDir: (_gx, _gz, dir, out) => {
        out.feedsInto = dir === 1;
        out.acceptsFrom = false;
      },
    });
    assert.equal(dirFromBehind, 1);

    // Bridging a 1-tile gap beats a perpendicular side feeder
    const dirBridge = inferSmartBeltPlacementDir(5, 0, 2, {
      probeDir: (_gx, _gz, dir, out) => {
        out.feedsInto = dir === 1 || dir === 2;
        out.acceptsFrom = dir === 1;
      },
    });
    assert.equal(dirBridge, 1);

    // Open field preserves fallback cursor direction
    const dirOpen = inferSmartBeltPlacementDir(5, 0, 3, {
      probeDir: (_gx, _gz, _dir, out) => {
        out.feedsInto = false;
        out.acceptsFrom = false;
      },
    });
    assert.equal(dirOpen, 3);
  });

  it('resolves intelligent splitter direction, parallel 2-belt straddling, and obstacle-avoiding anchor shift', () => {
    // 1. Two parallel East belts at (4, 0) and (4, 1); hovering bottom belt (4, 1) with cursor facing North (0)
    //    must auto-align East (1) AND shift anchor up to (4, 0) so splitter straddles BOTH belts!
    const belts = new Map<string, CapytorioGridDir>([
      ['4,0', 1],
      ['4,1', 1],
    ]);
    const dual = resolveIntelligentSplitterPlacement(4, 1, 0, false, {
      getBeltDirAt: (gx, gz) => belts.get(`${gx},${gz}`) ?? null,
      canSplitterFitAt: () => true,
      probeDir: (_gx, _gz, _dir, out) => {
        out.feedsInto = false;
        out.acceptsFrom = false;
      },
    });
    assert.equal(dual.dir, 1);
    assert.equal(dual.anchorGx, 4);
    assert.equal(dual.anchorGz, 0);
    assert.equal(dual.width, 1);
    assert.equal(dual.height, 2);

    // 2. Single East belt at (4, 0) with solid obstacle at (4, 1) -> auto-shifts anchor to (4, -1) so it still fits!
    const singleBelt = new Map<string, CapytorioGridDir>([['4,0', 1]]);
    const shifted = resolveIntelligentSplitterPlacement(4, 0, 0, false, {
      getBeltDirAt: (gx, gz) => singleBelt.get(`${gx},${gz}`) ?? null,
      canSplitterFitAt: (ax, az, w, h) => !(ax <= 4 && ax + w > 4 && az <= 1 && az + h > 1),
      probeDir: (_gx, _gz, _dir, out) => {
        out.feedsInto = false;
        out.acceptsFrom = false;
      },
    });
    assert.equal(shifted.dir, 1);
    assert.equal(shifted.anchorGx, 4);
    assert.equal(shifted.anchorGz, -1);

    // 3. Manual rotation lock keeps user's rotated direction even over an East belt
    const locked = resolveIntelligentSplitterPlacement(4, 0, 2, true, {
      getBeltDirAt: (gx, gz) => singleBelt.get(`${gx},${gz}`) ?? null,
      canSplitterFitAt: () => true,
      probeDir: (_gx, _gz, _dir, out) => {
        out.feedsInto = false;
        out.acceptsFrom = false;
      },
    });
    assert.equal(locked.dir, 2);
    assert.equal(locked.width, 2);
    assert.equal(locked.height, 1);
  });
});


