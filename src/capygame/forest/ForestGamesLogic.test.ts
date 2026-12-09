import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyStampedeGateInto,
  canEatSanctuaryFruit,
  computeDistanceToHomePoolTap,
  computeSanctuaryFruitMassGain,
  computeScaledDnaAward,
  computeYuzuCrownDnaReward,
  createSporeCritterCollisionScratch,
  createSporeOrbPickupScratch,
  createStampedeGateResultScratch,
  createStampedeGateRollScratch,
  createTapWashDropScratch,
  evaluateSporeCritterCollisionInto,
  evaluateSporeOrbPickupInto,
  isAtYuzuFinishLine,
  isHeroInHomePoolBasin,
  rollStampedeGateSpecInto,
  stepTapWashFruitDropInto,
} from './ForestGamesLogic';

describe('ForestGamesLogic — DNA award scaling & combo multipliers', () => {
  it('returns 0 when baseDna <= 0 and scales positively with pagoda, config, and active fever combo', () => {
    assert.equal(computeScaledDnaAward(0, 1.5, 2.0, true, 4), 0);
    assert.equal(computeScaledDnaAward(-3, 1.5, 2.0, true, 4), 0);
    // Inactive combo or multiplier <= 1 applies 1.0x combo factor
    assert.equal(computeScaledDnaAward(2, 1.0, 1.0, false, 4), 2);
    assert.equal(computeScaledDnaAward(2, 1.0, 1.0, true, 1), 2);
    // Active 3x combo -> 1 + (3 - 1) * 0.5 = 2.0x; pagoda 1.5x; cfg 1.2x -> round(2 * 1.5 * 1.2 * 2) = 7
    assert.equal(computeScaledDnaAward(2, 1.5, 1.2, true, 3), 7);
    // Very small positive multiplier never rounds below 1 DNA
    assert.equal(computeScaledDnaAward(1, 0.1, 0.1, false, 1), 1);
  });
});

describe('ForestGamesLogic — Sanctuary fruit pickup & Home Pool tap wash', () => {
  it('enforces cooldown, active variety match, and mouth radius cap', () => {
    assert.equal(canEatSanctuaryFruit(0, 2, 2, 0.24, 0.35), true);
    assert.equal(canEatSanctuaryFruit(0.05, 2, 2, 0.24, 0.35), false);
    assert.equal(canEatSanctuaryFruit(0, 1, 2, 0.24, 0.35), false);
    assert.equal(canEatSanctuaryFruit(0, 2, 2, 0.36, 0.35), false);
    assert.equal(canEatSanctuaryFruit(0, 2, 2, 0.35, 0.35), true);
  });

  it('computes logarithmic fruit mass gain monotonically and clamps negative radii safely', () => {
    assert.equal(computeSanctuaryFruitMassGain(0), 0);
    assert.equal(computeSanctuaryFruitMassGain(-0.5), 0);
    assert.ok(Math.abs(computeSanctuaryFruitMassGain(0.24) - 1.0) < 1e-9);
    assert.ok(Math.abs(computeSanctuaryFruitMassGain(0.48) - Math.pow(2, 1.5)) < 1e-9);
  });

  it('detects Home Pool basin immersion and tap distance using head + body positions', () => {
    // Pool center (10, 10), radius 5.0 -> inner threshold 4.68; waterY = 0.2 -> immersion y <= 0.02
    assert.equal(isHeroInHomePoolBasin(10, 0.0, 10, 10, 10, 5.0, 0.2), true);
    assert.equal(isHeroInHomePoolBasin(10, 0.1, 10, 10, 10, 5.0, 0.2), false);
    assert.equal(isHeroInHomePoolBasin(14.8, -0.5, 10, 10, 10, 5.0, 0.2), false);

    // Hero facing +Z (yaw = 0) has head 0.52m ahead at (0, 0.52), closer to tap at (0, 1.2)
    const dFacing = computeDistanceToHomePoolTap(0, 0, 0, 0, 1.2);
    const dAway = computeDistanceToHomePoolTap(0, 0, Math.PI, 0, 1.2);
    assert.ok(Math.abs(dFacing - 0.68) < 1e-6);
    assert.ok(Math.abs(dAway - 1.2) < 1e-6);
  });

  it('washes back fruits down to 1 Head Orange while scaling remaining eaten mass proportionally', () => {
    const scratch = createTapWashDropScratch();
    // 5 carried (4 on back) with 20.0 mass -> 4 carried (3 on back) with 15.0 mass
    const r1 = stepTapWashFruitDropInto(scratch, 5, 20.0);
    assert.equal(r1, scratch);
    assert.equal(r1.nextCarried, 4);
    assert.ok(Math.abs(r1.nextEatenMass - 15.0) < 1e-9);

    // 2 carried (1 on back) -> drops to 1 Head Orange and resets eaten mass cleanly to 0
    const r2 = stepTapWashFruitDropInto(scratch, 2, 5.0);
    assert.equal(r2.nextCarried, 1);
    assert.equal(r2.nextEatenMass, 0);

    // Already at 1 carried stays clamped at 1 with 0 mass
    const r3 = stepTapWashFruitDropInto(scratch, 1, 0);
    assert.equal(r3.nextCarried, 1);
    assert.equal(r3.nextEatenMass, 0);
  });
});

describe('ForestGamesLogic — Spore Lagoon orb collection & critter combat', () => {
  it('distinguishes magnet pull, non-DNA plankton, and DNA plankton rewards without allocating', () => {
    const scratch = createSporeOrbPickupScratch();

    // Far orb: no magnet, not collected
    evaluateSporeOrbPickupInto(scratch, 0, 0, 10, 0, 1.0, 4.0, 3, true, 1.5);
    assert.equal(scratch.shouldMagnetPull, false);
    assert.equal(scratch.collected, false);
    assert.equal(scratch.massGain, 0);
    assert.equal(scratch.dnaGain, 0);

    // Inside magnet radius (3.0 < 4.0) but outside pickup radius (1.15)
    evaluateSporeOrbPickupInto(scratch, 0, 0, 3.0, 0, 1.0, 4.0, 3, true, 1.5);
    assert.equal(scratch.shouldMagnetPull, true);
    assert.equal(scratch.collected, false);

    // Inside pickup radius for regular plankton
    evaluateSporeOrbPickupInto(scratch, 0, 0, 0.5, 0, 1.0, 4.0, 4, false, 1.5);
    assert.equal(scratch.collected, true);
    assert.equal(scratch.massGain, 6);
    assert.equal(scratch.dnaGain, 0);

    // Inside pickup radius for DNA plankton (scales with heroScale)
    evaluateSporeOrbPickupInto(scratch, 0, 0, 2.0, 0, 2.0, 4.0, 5, true, 2.0);
    assert.equal(scratch.collected, true);
    assert.equal(scratch.massGain, 10);
    assert.equal(scratch.dnaGain, 2);
  });

  it('handles Spore critter chomp threshold (0.9x), shell-mitigated knockback, and cooldown guard', () => {
    const scratch = createSporeCritterCollisionScratch();

    // Out of range
    evaluateSporeCritterCollisionInto(scratch, 0, 0, 5, 0, 1.0, 0.8, 1.0, false, 0);
    assert.equal(scratch.outcome, 'none');

    // Edible at exact 0.9x threshold (heroScale 0.9 >= critterScale 1.0 * 0.9)
    evaluateSporeCritterCollisionInto(scratch, 0, 0, 0.8, 0, 0.9, 1.0, 1.5, false, 0);
    assert.equal(scratch.outcome, 'eat');
    assert.equal(scratch.massGain, 27);
    assert.equal(scratch.dnaGain, 5);

    // Larger predator pushes hero back at 11.5 m/s without shell, 6.9 m/s with Armored Shell
    evaluateSporeCritterCollisionInto(scratch, 1.0, 0, 0.2, 0, 1.0, 2.0, 1.0, false, 0);
    assert.equal(scratch.outcome, 'knockback');
    assert.ok(Math.abs(scratch.knockbackVx - 11.5) < 1e-6);
    assert.equal(scratch.knockbackVz, 0);

    evaluateSporeCritterCollisionInto(scratch, 1.0, 0, 0.2, 0, 1.0, 2.0, 1.0, true, 0);
    assert.equal(scratch.outcome, 'knockback');
    assert.ok(Math.abs(scratch.knockbackVx - 6.9) < 1e-6);

    // Active knockback cooldown prevents rapid re-pushing
    evaluateSporeCritterCollisionInto(scratch, 1.0, 0, 0.2, 0, 1.0, 2.0, 1.0, false, 0.45);
    assert.equal(scratch.outcome, 'blocked_cd');
    assert.equal(scratch.knockbackVx, 0);
  });
});

describe('ForestGamesLogic — Number Stampede gates & Yuzu Mountain finish', () => {
  it('applies add, multiply, and shell-mitigated sub gates with [1..999] clamping', () => {
    const scratch = createStampedeGateResultScratch();

    applyStampedeGateInto(scratch, 10, 'add', 6, false, 1.0, 42.4);
    assert.equal(scratch.nextCapyCount, 16);
    assert.equal(scratch.dnaAward, 0);
    assert.equal(scratch.score, 202);
    assert.equal(scratch.triggersCombo, true);

    // Multiply awards 1 base DNA and clamps at 999
    applyStampedeGateInto(scratch, 400, 'multiply', 4, false, 1.0, 100);
    assert.equal(scratch.nextCapyCount, 999);
    assert.equal(scratch.dnaAward, 1);
    assert.equal(scratch.score, 10090);
    assert.equal(scratch.triggersCombo, true);

    // Negative gate without shell vs with Armored Shell (50% penalty mitigation)
    applyStampedeGateInto(scratch, 20, 'sub', 6, false, 1.0, 50);
    assert.equal(scratch.penaltyApplied, 6);
    assert.equal(scratch.nextCapyCount, 14);
    assert.equal(scratch.triggersCombo, false);

    applyStampedeGateInto(scratch, 20, 'sub', 6, true, 1.0, 50);
    assert.equal(scratch.penaltyApplied, 3);
    assert.equal(scratch.nextCapyCount, 17);

    // Negative gate never drops herd below 1 Capybara
    applyStampedeGateInto(scratch, 2, 'sub', 10, false, 1.5, 10);
    assert.equal(scratch.nextCapyCount, 1);
  });

  it('rolls Number Stampede gate specs deterministically and protects row 0 / left lanes from sub gates', () => {
    const scratch = createStampedeGateRollScratch();

    // Row 0 right lane with low roll must NOT roll sub (always positive start!)
    rollStampedeGateSpecInto(scratch, 0, false, 4, 0.1, 0.5);
    assert.equal(scratch.type, 'add');
    assert.equal(scratch.label, `+${scratch.value}`);

    // Row 1 left lane with low roll must NOT roll sub
    rollStampedeGateSpecInto(scratch, 1, true, 4, 0.1, 0.5);
    assert.equal(scratch.type, 'add');

    // Row 1 right lane with low roll rolls sub
    rollStampedeGateSpecInto(scratch, 1, false, 4, 0.1, 0.5);
    assert.equal(scratch.type, 'sub');
    assert.equal(scratch.value, 4);
    assert.equal(scratch.label, '-4');

    // High roll (> 0.72) rolls multiply clamped to [2..6]
    rollStampedeGateSpecInto(scratch, 2, true, 99, 0.9, 0.99);
    assert.equal(scratch.type, 'multiply');
    assert.equal(scratch.value, 6);
    assert.equal(scratch.label, '×6');
  });

  it('checks Yuzu Mountain Golden Crown finish bounds and minimum crown DNA reward', () => {
    assert.equal(isAtYuzuFinishLine(0, -57), true);
    assert.equal(isAtYuzuFinishLine(-4.5, -58.2), true);
    assert.equal(isAtYuzuFinishLine(4.51, -58.2), false);
    assert.equal(isAtYuzuFinishLine(0, -56.99), false);

    assert.equal(computeYuzuCrownDnaReward(20), 5);
    assert.equal(computeYuzuCrownDnaReward(1), 1);
    assert.equal(computeYuzuCrownDnaReward(0), 1);
  });
});
