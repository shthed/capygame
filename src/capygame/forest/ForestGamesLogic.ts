// Pure, zero-allocation gameplay state and scoring kernels for CapyGame's 4 Forest Games modes:
// Sanctuary (fruit mouth-pickup & Home Pool tap wash), Spore Lagoon (orb magnet/eat & critter combat),
// Number Stampede (gate arithmetic & procedural circuit refresh), and Yuzu Mountain (finish & crown reward).

export type StampedeGateType = 'add' | 'multiply' | 'sub';

export interface TapWashDropResult {
  nextCarried: number;
  nextEatenMass: number;
}

export interface SporeOrbPickupResult {
  distance: number;
  shouldMagnetPull: boolean;
  collected: boolean;
  massGain: number;
  dnaGain: number;
}

export type SporeCritterOutcome = 'none' | 'eat' | 'knockback' | 'blocked_cd';

export interface SporeCritterCollisionResult {
  outcome: SporeCritterOutcome;
  massGain: number;
  dnaGain: number;
  knockbackVx: number;
  knockbackVz: number;
}

export interface StampedeGateResult {
  nextCapyCount: number;
  dnaAward: number;
  score: number;
  triggersCombo: boolean;
  penaltyApplied: number;
}

export interface StampedeGateRollSpec {
  type: StampedeGateType;
  value: number;
  label: string;
  sub: string;
  bg: string;
  accent: string;
}

export function createTapWashDropScratch(): TapWashDropResult {
  return { nextCarried: 1, nextEatenMass: 0 };
}

export function createSporeOrbPickupScratch(): SporeOrbPickupResult {
  return {
    distance: 0,
    shouldMagnetPull: false,
    collected: false,
    massGain: 0,
    dnaGain: 0,
  };
}

export function createSporeCritterCollisionScratch(): SporeCritterCollisionResult {
  return {
    outcome: 'none',
    massGain: 0,
    dnaGain: 0,
    knockbackVx: 0,
    knockbackVz: 0,
  };
}

export function createStampedeGateResultScratch(): StampedeGateResult {
  return {
    nextCapyCount: 1,
    dnaAward: 0,
    score: 0,
    triggersCombo: false,
    penaltyApplied: 0,
  };
}

export function createStampedeGateRollScratch(): StampedeGateRollSpec {
  return {
    type: 'add',
    value: 2,
    label: '+2',
    sub: 'ADD CAPYS',
    bg: '#1e3a8a',
    accent: '#60a5fa',
  };
}

/**
 * Scales a base DNA reward by pagoda prestige multiplier, procedural config multiplier,
 * and active arcade combo fever state (zero allocations).
 */
export function computeScaledDnaAward(
  baseDna: number,
  pagodaMult: number,
  cfgMult: number,
  comboActive: boolean,
  comboMultiplier: number
): number {
  if (baseDna <= 0) return 0;
  const comboMult = comboActive && comboMultiplier > 1 ? 1 + (comboMultiplier - 1) * 0.5 : 1;
  return Math.max(1, Math.round(baseDna * pagodaMult * cfgMult * comboMult));
}

/**
 * Sanctuary: returns true when a physics fruit is off pickup cooldown, matches the active
 * Head Orange variety, and fits within the Capybara's current mouth radius limit.
 */
export function canEatSanctuaryFruit(
  pickupDelay: number,
  fruitVarietyIndex: number,
  activeHeadOrangeIndex: number,
  fruitRadius: number,
  mouthMaxRadius: number
): boolean {
  return (
    pickupDelay <= 0 &&
    fruitVarietyIndex === activeHeadOrangeIndex &&
    fruitRadius <= mouthMaxRadius
  );
}

/**
 * Sanctuary: computes logarithmic sausage-body mass gain for an eaten fruit radius (meters).
 */
export function computeSanctuaryFruitMassGain(fruitRadius: number): number {
  const safeRadius = Math.max(0, fruitRadius);
  return Math.pow(safeRadius / 0.24, 1.5);
}

/**
 * Sanctuary Home Pool: evaluates whether the hero is swimming inside the basin and close enough
 * to the running tap stream (either head or center within 1.12m) to wash extra fruits off its back.
 */
export function isHeroInHomePoolBasin(
  heroX: number,
  heroY: number,
  heroZ: number,
  poolCenterX: number,
  poolCenterZ: number,
  basinRadius: number,
  waterY: number
): boolean {
  const dPool = Math.hypot(heroX - poolCenterX, heroZ - poolCenterZ);
  return dPool < basinRadius - 0.32 && heroY <= waterY - 0.18;
}

export function computeDistanceToHomePoolTap(
  heroX: number,
  heroZ: number,
  heroYaw: number,
  tapX: number,
  tapZ: number
): number {
  const headX = heroX + Math.sin(heroYaw) * 0.52;
  const headZ = heroZ + Math.cos(heroYaw) * 0.52;
  return Math.min(Math.hypot(headX - tapX, headZ - tapZ), Math.hypot(heroX - tapX, heroZ - tapZ));
}

/**
 * Sanctuary Home Pool: washes one extra fruit off the hero's back into the pond while preserving
 * 1 signature Head Orange and scaling remaining eaten fruit mass proportionally.
 */
export function stepTapWashFruitDropInto(
  out: TapWashDropResult,
  prevCarried: number,
  prevEatenMass: number
): TapWashDropResult {
  const nextCarried = Math.max(1, prevCarried - 1);
  out.nextCarried = nextCarried;
  if (nextCarried === 1) {
    out.nextEatenMass = 0;
  } else {
    out.nextEatenMass = Math.max(
      0,
      prevEatenMass * ((nextCarried - 1) / Math.max(1, prevCarried - 1))
    );
  }
  return out;
}

/**
 * Spore Lagoon: evaluates magnet attraction and orb collection in a single zero-allocation pass.
 */
export function evaluateSporeOrbPickupInto(
  out: SporeOrbPickupResult,
  heroX: number,
  heroZ: number,
  orbX: number,
  orbZ: number,
  heroScale: number,
  magnetRadius: number,
  orbValue: number,
  isDna: boolean,
  growthMult: number
): SporeOrbPickupResult {
  const d = Math.hypot(heroX - orbX, heroZ - orbZ);
  out.distance = d;
  out.shouldMagnetPull = d < magnetRadius;
  if (d < 1.15 * heroScale) {
    out.collected = true;
    out.massGain = orbValue * growthMult;
    out.dnaGain = isDna ? 2 : 0;
  } else {
    out.collected = false;
    out.massGain = 0;
    out.dnaGain = 0;
  }
  return out;
}

/**
 * Spore Lagoon: evaluates hero-vs-critter collision (chomp smaller prey or recoil from apex predator).
 */
export function evaluateSporeCritterCollisionInto(
  out: SporeCritterCollisionResult,
  heroX: number,
  heroZ: number,
  critterX: number,
  critterZ: number,
  heroScale: number,
  critterScale: number,
  growthMult: number,
  hasShell: boolean,
  knockbackCooldown: number
): SporeCritterCollisionResult {
  const dx = heroX - critterX;
  const dz = heroZ - critterZ;
  const dCritter = Math.hypot(dx, dz);

  out.outcome = 'none';
  out.massGain = 0;
  out.dnaGain = 0;
  out.knockbackVx = 0;
  out.knockbackVz = 0;

  if (dCritter >= 1.25 * heroScale) {
    return out;
  }

  if (heroScale >= critterScale * 0.9) {
    out.outcome = 'eat';
    out.massGain = 18 * growthMult;
    out.dnaGain = 5;
    return out;
  }

  if (knockbackCooldown <= 0) {
    const distSafe = Math.max(0.01, dCritter);
    const nx = dx / distSafe;
    const nz = dz / distSafe;
    const knockScale = (hasShell ? 0.6 : 1.0) * 11.5;
    out.outcome = 'knockback';
    out.knockbackVx = nx * knockScale;
    out.knockbackVz = nz * knockScale;
    return out;
  }

  out.outcome = 'blocked_cd';
  return out;
}

/**
 * Number Stampede: applies a gate operation (`add`, `multiply`, `sub`) with [1..999] herd bounds,
 * Armored Shell 50% penalty mitigation, score formula, and combo/DNA eligibility.
 */
export function applyStampedeGateInto(
  out: StampedeGateResult,
  currentCount: number,
  gateType: StampedeGateType,
  gateValue: number,
  hasShell: boolean,
  negativeGatePenaltyScale: number,
  runnerDistance: number
): StampedeGateResult {
  let nextCount = currentCount;
  let penaltyApplied = 0;

  if (gateType === 'multiply') {
    nextCount = Math.min(999, Math.max(1, currentCount * gateValue));
  } else if (gateType === 'add') {
    nextCount = Math.min(999, Math.max(1, currentCount + gateValue));
  } else {
    const rawPenalty = gateValue * (hasShell ? 0.5 : 1.0) * negativeGatePenaltyScale;
    penaltyApplied = Math.max(1, Math.round(rawPenalty));
    nextCount = Math.max(1, currentCount - penaltyApplied);
  }

  out.nextCapyCount = nextCount;
  out.dnaAward = gateType === 'multiply' ? 1 : 0;
  out.score = nextCount * 10 + Math.round(runnerDistance);
  out.triggersCombo = gateType === 'add' || gateType === 'multiply';
  out.penaltyApplied = penaltyApplied;
  return out;
}

/**
 * Number Stampede: rolls gate type/value/banner metadata deterministically from two [0, 1) rolls.
 * Guarantees row 0 (`pairIdx === 0`) and left-lane slots never roll negative (`sub`) gates.
 */
export function rollStampedeGateSpecInto(
  out: StampedeGateRollSpec,
  pairIdx: number,
  isLeft: boolean,
  maxGateMultiplier: number,
  rollPrimary: number,
  rollSecondary: number
): StampedeGateRollSpec {
  const clampedMaxMult = Math.max(2, Math.min(6, Math.round(maxGateMultiplier)));
  const clampedSec = Math.max(0, Math.min(0.999999, rollSecondary));

  if (rollPrimary > 0.72) {
    const val = 2 + Math.floor(clampedSec * Math.max(1, clampedMaxMult - 1));
    out.type = 'multiply';
    out.value = val;
    out.label = `×${val}`;
    out.sub = 'MULTIPLY HERD';
    out.bg = '#065f46';
    out.accent = '#34d399';
    return out;
  }

  if (!isLeft && rollPrimary < 0.34 && pairIdx > 0) {
    const val = 2 + Math.floor(clampedSec * 4);
    out.type = 'sub';
    out.value = val;
    out.label = `-${val}`;
    out.sub = 'AVOID LOSS';
    out.bg = '#7f1d1d';
    out.accent = '#f87171';
    return out;
  }

  const val = 2 + Math.floor(clampedSec * 5);
  out.type = 'add';
  out.value = val;
  out.label = `+${val}`;
  out.sub = 'ADD CAPYS';
  out.bg = '#1e3a8a';
  out.accent = '#60a5fa';
  return out;
}

/**
 * Yuzu Mountain: checks whether the hero crossed the Golden Crown finish arch (`Z <= -57`, `|X| <= 4.5`).
 */
export function isAtYuzuFinishLine(localX: number, localZ: number): boolean {
  return localZ <= -57 && Math.abs(localX) <= 4.5;
}

/**
 * Yuzu Mountain: computes crown DNA payout from procedural district crownCoinReward.
 */
export function computeYuzuCrownDnaReward(crownCoinReward: number): number {
  return Math.max(1, Math.round(crownCoinReward / 4));
}
