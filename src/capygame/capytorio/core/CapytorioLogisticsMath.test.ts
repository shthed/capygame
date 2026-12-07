import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  canCapytorioToolFlip,
  computeMachineFrontEjectTile,
  computeOrthogonalDir,
  computePowerGridSatisfaction,
  computeSmartBeltDragSteps,
  computeSplitterPorts,
  isCapytorioBeltToolId,
  oppositeCapytorioDir,
  resolveSmartBeltDragFlowMode,
  resolveSmartBeltStepTargetDir,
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
});

