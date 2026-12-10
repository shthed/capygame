// Pure Deterministic Audio DSP, Mixer Curves & Mode-Aware Soundscape Math
// Zero Web Audio DOM dependencies — 100% unit-testable via node:test

export type CapytorioPlacementSoundProfile = 'heavy' | 'belt' | 'servo' | 'crate';
export type AmbientSoundscapeMode = 'cosmic' | 'forest' | 'capytorio';
export type UiClickKind = 'tap' | 'toggle_on' | 'toggle_off' | 'select' | 'back';

export interface AudioMixerSettings {
  masterVolume: number; // 0.0 .. 1.0
  sfxVolume: number; // 0.0 .. 1.0
  musicVolume: number; // 0.0 .. 1.0
  uiSoundsEnabled: boolean;
}

export const DEFAULT_AUDIO_MIXER_SETTINGS: Readonly<AudioMixerSettings> = Object.freeze({
  masterVolume: 0.8,
  sfxVolume: 0.75,
  musicVolume: 0.45,
  uiSoundsEnabled: true,
});

export function clampUnit(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(0, Math.min(1, Math.round(value * 100) / 100));
}

export function normalizeAudioMixerSettings(
  raw?: Partial<AudioMixerSettings> | null
): AudioMixerSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_AUDIO_MIXER_SETTINGS };
  }
  return {
    masterVolume: clampUnit(raw.masterVolume, DEFAULT_AUDIO_MIXER_SETTINGS.masterVolume),
    sfxVolume: clampUnit(raw.sfxVolume, DEFAULT_AUDIO_MIXER_SETTINGS.sfxVolume),
    musicVolume: clampUnit(raw.musicVolume, DEFAULT_AUDIO_MIXER_SETTINGS.musicVolume),
    uiSoundsEnabled:
      raw.uiSoundsEnabled === undefined
        ? DEFAULT_AUDIO_MIXER_SETTINGS.uiSoundsEnabled
        : Boolean(raw.uiSoundsEnabled),
  };
}

/**
 * Maps a linear 0..1 UI slider value into a smooth perceptual gain curve (x^1.75)
 * so 50% feels naturally half-loud instead of blasting near full volume.
 */
export function volumeToPerceptualGain(normalizedVolume: number, maxGain: number = 1.0): number {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(normalizedVolume) ? normalizedVolume : 0));
  if (clamped <= 0.001) return 0;
  return +(Math.pow(clamped, 1.75) * Math.max(0, maxGain)).toFixed(5);
}

/**
 * Deterministic organic pitch humanizer (±spreadRatio) so repeated footsteps,
 * jumps, pickups, and UI clicks never sound robotic or fatiguing.
 */
export function humanizePitch(
  baseHz: number,
  stepCounter: number,
  spreadRatio: number = 0.045
): number {
  const safeBase = Number.isFinite(baseHz) ? Math.max(20, Math.min(24000, baseHz)) : 220;
  const safeSpread = Number.isFinite(spreadRatio) ? Math.max(0, Math.min(0.25, spreadRatio)) : 0.045;
  const safeStep = Number.isFinite(stepCounter) ? Math.abs(Math.trunc(stepCounter)) : 0;
  // Golden-ratio quasi-random sequence in [-1, 1]
  const rawMod = (safeStep * 0.61803398875) % 1;
  const frac = (Number.isFinite(rawMod) ? rawMod : 0) * 2 - 1;
  return +(safeBase * (1 + frac * safeSpread)).toFixed(3);
}

/**
 * Anti-spam polyphony cooldown gate.
 */
export function canTriggerVoice(
  lastTriggeredMs: number,
  nowMs: number,
  cooldownMs: number
): boolean {
  if (!Number.isFinite(nowMs) || !Number.isFinite(lastTriggeredMs)) return true;
  if (lastTriggeredMs <= 0) return true;
  return nowMs - lastTriggeredMs >= Math.max(0, cooldownMs);
}

export interface AmbientPhrasePlan {
  shouldPluck: boolean;
  rootHz: number;
  harmonyHz: number;
  lowpassHz: number;
  attackSec: number;
  decaySec: number;
  peakGain: number;
  nextDelayMs: number;
}

// Warm F-major9 / Lydian acoustic kalimba palette (lower, mellow register — no shrill upper octave!)
const FOREST_WARM_CHORD_VOICINGS: ReadonlyArray<readonly [number, number]> = [
  [174.61, 261.63], // F3 + C4 (warm open fifth)
  [220.0, 329.63], // A3 + E4
  [196.0, 293.66], // G3 + D4
  [261.63, 392.0], // C4 + G4
  [246.94, 329.63], // B3 + E4 (gentle suspension)
  [220.0, 293.66], // A3 + D4
];

/**
 * Computes calm, restful ambient musical phrasing per mode.
 * Forest plays soft, low-passed acoustic dyads with long 5.5s–10.5s breathing silences;
 * Cosmic and Capytorio rely on smooth continuous drones instead of periodic plucks.
 */
export function computeAmbientPhrasePlan(
  mode: AmbientSoundscapeMode,
  phraseIndex: number,
  jitterUnit: number = 0.5
): AmbientPhrasePlan {
  const j = Math.max(0, Math.min(1, Number.isFinite(jitterUnit) ? jitterUnit : 0.5));
  if (mode !== 'forest') {
    return {
      shouldPluck: false,
      rootHz: 0,
      harmonyHz: 0,
      lowpassHz: 420,
      attackSec: 0.25,
      decaySec: 1.5,
      peakGain: 0,
      nextDelayMs: 6500,
    };
  }

  const idx = Math.abs(Math.trunc(phraseIndex)) % FOREST_WARM_CHORD_VOICINGS.length;
  const [rootHz, harmonyHz] = FOREST_WARM_CHORD_VOICINGS[idx];
  // Every 4th phrase inserts an extra-long peaceful breathing pause
  const isBreathPause = phraseIndex > 0 && phraseIndex % 4 === 0;
  const baseDelayMs = isBreathPause ? 8200 : 5400;
  const nextDelayMs = Math.round(baseDelayMs + j * 3100);

  return {
    shouldPluck: true,
    rootHz,
    harmonyHz,
    lowpassHz: Math.round(780 + j * 260),
    attackSec: 0.065,
    decaySec: +(2.1 + j * 0.75).toFixed(2),
    peakGain: +(0.015 + j * 0.005).toFixed(4),
    nextDelayMs,
  };
}

export interface CosmicDroneMix {
  targetGain: number;
  baseHz: number;
  fifthHz: number;
  filterHz: number;
}

/**
 * Maps Infinite Zoom logarithmic scale (-35 .. +30 log10 meters) to a deep,
 * warm, non-fatiguing celestial drone pad.
 */
export function computeCosmicDroneMix(
  logMeters: number,
  isInCosmic: boolean,
  isMuted: boolean,
  musicVolume: number = DEFAULT_AUDIO_MIXER_SETTINGS.musicVolume
): CosmicDroneMix {
  if (isMuted || !isInCosmic || musicVolume <= 0.005) {
    return { targetGain: 0, baseHz: 73.42, fifthHz: 110.0, filterHz: 220 };
  }
  const clampedLog = Math.max(-35, Math.min(30, Number.isFinite(logMeters) ? logMeters : 0));
  // 0 at cosmic macro (+30), 1 at Planck quantum (-35)
  const depthT = (30 - clampedLog) / 65;
  const baseHz = +(58 + depthT * 38).toFixed(2); // 58 Hz (deep space) .. 96 Hz (quantum)
  const fifthHz = +(baseHz * 1.498).toFixed(2); // warm slightly detuned perfect fifth
  const filterHz = Math.round(210 + (1 - Math.abs(depthT - 0.5) * 1.4) * 160);
  const targetGain = volumeToPerceptualGain(musicVolume, 0.028);
  return { targetGain, baseHz, fifthHz, filterHz };
}

export function selectCapytorioPlacementProfile(
  machineType?: string
): CapytorioPlacementSoundProfile {
  if (
    machineType === 'belt' ||
    machineType === 'splitter' ||
    machineType === 'tunnel' ||
    machineType === 'transport_belt' ||
    machineType === 'fast_transport_belt' ||
    machineType === 'express_transport_belt' ||
    machineType === 'rail'
  ) {
    return 'belt';
  }
  if (
    machineType === 'inserter' ||
    machineType === 'fast_inserter' ||
    machineType === 'long_handed_inserter' ||
    machineType === 'bulk_inserter' ||
    machineType === 'rail_signal' ||
    machineType === 'rail_chain_signal'
  ) {
    return 'servo';
  }
  if (
    machineType === 'chest' ||
    machineType === 'wooden_chest' ||
    machineType === 'iron_chest' ||
    machineType === 'steel_chest'
  ) {
    return 'crate';
  }
  return 'heavy';
}

export function computeCapytorioAmbientMix(
  activeMachineCount: number,
  powerEfficiency: number,
  isInCapytorio: boolean,
  isMuted: boolean
): { targetGain: number; filterHz: number; humHz: number } {
  if (isMuted || !isInCapytorio || activeMachineCount <= 0) {
    return { targetGain: 0, filterHz: 180, humHz: 56 };
  }
  const activity = Math.min(1, Math.log2(activeMachineCount + 1) / 4.5);
  const eff = Math.max(0.18, Math.min(1.15, powerEfficiency));
  const targetGain = +(0.008 + activity * 0.02 * eff).toFixed(5);
  const filterHz = Math.round(185 + activity * 135 * eff);
  const humHz = +(54 + eff * 8).toFixed(2);
  return { targetGain, filterHz, humHz };
}

export type VehicleHornKind = 'car' | 'tank' | 'capytron';
export type TurretPopKind = 'physical' | 'laser' | 'fire' | 'explosion';

export interface TrainWhistleParams {
  freqAHz: number;
  freqBHz: number;
  durationSec: number;
  peakGain: number;
}

export interface VehicleHornParams {
  freqAHz: number;
  freqBHz: number;
  durationSec: number;
  filterHz: number;
  peakGain: number;
}

export interface TurretPopParams {
  startHz: number;
  endHz: number;
  durationSec: number;
  filterHz: number;
  peakGain: number;
  noiseGain: number;
}

export interface DogYipParams {
  startHz: number;
  peakHz: number;
  endHz: number;
  durationSec: number;
  peakGain: number;
}

export interface DogBoopShooParams {
  popBaseHz: number;
  chimeStepRatio: number;
  chimeCount: number;
  durationSec: number;
  peakGain: number;
}

export interface DogTunnelWhooshParams {
  startFilterHz: number;
  endFilterHz: number;
  durationSec: number;
  peakGain: number;
}

const _trainWhistleScratch: TrainWhistleParams = {
  freqAHz: 392,
  freqBHz: 493.88,
  durationSec: 0.42,
  peakGain: 0.085,
};

const _vehicleHornScratch: VehicleHornParams = {
  freqAHz: 440,
  freqBHz: 554.37,
  durationSec: 0.24,
  filterHz: 1850,
  peakGain: 0.08,
};

const _turretPopScratch: TurretPopParams = {
  startHz: 320,
  endHz: 110,
  durationSec: 0.085,
  filterHz: 1650,
  peakGain: 0.068,
  noiseGain: 0.045,
};

const _dogYipScratch: DogYipParams = {
  startHz: 540,
  peakHz: 860,
  endHz: 620,
  durationSec: 0.14,
  peakGain: 0.072,
};

const _dogBoopScratch: DogBoopShooParams = {
  popBaseHz: 360,
  chimeStepRatio: 1.22,
  chimeCount: 1,
  durationSec: 0.18,
  peakGain: 0.085,
};

const _dogTunnelScratch: DogTunnelWhooshParams = {
  startFilterHz: 1350,
  endFilterHz: 360,
  durationSec: 0.24,
  peakGain: 0.078,
};

export function computeTrainWhistleParams(
  stepCounter: number,
  out: TrainWhistleParams = _trainWhistleScratch
): TrainWhistleParams {
  const root = humanizePitch(392.0, stepCounter, 0.03); // Warm G4/B4 steam chime
  out.freqAHz = root;
  out.freqBHz = +(root * 1.2599).toFixed(3);
  out.durationSec = 0.42;
  out.peakGain = 0.085;
  return out;
}

export function computeVehicleHornParams(
  kind: VehicleHornKind = 'car',
  stepCounter: number = 0,
  out: VehicleHornParams = _vehicleHornScratch
): VehicleHornParams {
  if (kind === 'tank') {
    const base = humanizePitch(155.56, stepCounter, 0.03); // Deep brass D#3 + A#3
    out.freqAHz = base;
    out.freqBHz = +(base * 1.498).toFixed(3);
    out.durationSec = 0.34;
    out.filterHz = 780;
    out.peakGain = 0.095;
  } else if (kind === 'capytron') {
    const base = humanizePitch(523.25, stepCounter, 0.04); // Playful C5 + G5 mech chirp
    out.freqAHz = base;
    out.freqBHz = +(base * 1.498).toFixed(3);
    out.durationSec = 0.2;
    out.filterHz = 2200;
    out.peakGain = 0.074;
  } else {
    const base = humanizePitch(440.0, stepCounter, 0.035); // Cheerful A4 + C#5 car horn
    out.freqAHz = base;
    out.freqBHz = +(base * 1.2599).toFixed(3);
    out.durationSec = 0.22;
    out.filterHz = 1850;
    out.peakGain = 0.082;
  }
  return out;
}

export function computeTurretPopParams(
  kind: TurretPopKind = 'physical',
  stepCounter: number = 0,
  out: TurretPopParams = _turretPopScratch
): TurretPopParams {
  if (kind === 'laser') {
    out.startHz = humanizePitch(920, stepCounter, 0.05);
    out.endHz = +(out.startHz * 0.34).toFixed(3);
    out.durationSec = 0.11;
    out.filterHz = 2400;
    out.peakGain = 0.066;
    out.noiseGain = 0.0;
  } else if (kind === 'fire') {
    out.startHz = humanizePitch(210, stepCounter, 0.06);
    out.endHz = +(out.startHz * 0.65).toFixed(3);
    out.durationSec = 0.16;
    out.filterHz = 1150;
    out.peakGain = 0.035;
    out.noiseGain = 0.075;
  } else if (kind === 'explosion') {
    out.startHz = humanizePitch(145, stepCounter, 0.04);
    out.endHz = 44;
    out.durationSec = 0.24;
    out.filterHz = 680;
    out.peakGain = 0.11;
    out.noiseGain = 0.085;
  } else {
    out.startHz = humanizePitch(340, stepCounter, 0.06);
    out.endHz = 115;
    out.durationSec = 0.075;
    out.filterHz = 1650;
    out.peakGain = 0.064;
    out.noiseGain = 0.042;
  }
  return out;
}

export function computeDogYipParams(
  stepCounter: number = 0,
  out: DogYipParams = _dogYipScratch
): DogYipParams {
  const start = humanizePitch(560, stepCounter, 0.06);
  out.startHz = start;
  out.peakHz = +(start * 1.54).toFixed(3);
  out.endHz = +(start * 1.12).toFixed(3);
  out.durationSec = 0.135;
  out.peakGain = 0.072;
  return out;
}

export function computeDogBoopShooParams(
  poppedCount: number = 1,
  stepCounter: number = 0,
  out: DogBoopShooParams = _dogBoopScratch
): DogBoopShooParams {
  const safeCount = Number.isFinite(poppedCount)
    ? Math.max(0, Math.min(4, Math.floor(poppedCount)))
    : 1;
  out.popBaseHz = humanizePitch(370, stepCounter, 0.05);
  out.chimeStepRatio = 1.22;
  out.chimeCount = Math.max(1, safeCount);
  out.durationSec = +(0.14 + out.chimeCount * 0.04).toFixed(3);
  out.peakGain = 0.088;
  return out;
}

export function computeDogTunnelWhooshParams(
  stepCounter: number = 0,
  out: DogTunnelWhooshParams = _dogTunnelScratch
): DogTunnelWhooshParams {
  out.startFilterHz = humanizePitch(1420, stepCounter, 0.05);
  out.endFilterHz = +(out.startFilterHz * 0.26).toFixed(3);
  out.durationSec = 0.24;
  out.peakGain = 0.078;
  return out;
}

/**
 * Pure scalar, zero-allocation 2D world-space distance attenuation for Capytorio Bio SFX.
 * Returns 0 for non-finite coordinates or distance >= maxAudibleMeters, 1 inside minFullMeters,
 * and smooth quadratic falloff ((maxDist - dist) / (maxDist - minFull)) ** 2 in between.
 */
export function computeSpatialAudioGain(
  sourceX: number,
  sourceZ: number,
  listenerX: number,
  listenerZ: number,
  maxAudibleMeters: number = 42,
  minFullMeters: number = 8
): number {
  if (
    !Number.isFinite(sourceX) ||
    !Number.isFinite(sourceZ) ||
    !Number.isFinite(listenerX) ||
    !Number.isFinite(listenerZ)
  ) {
    return 0;
  }
  const maxDist = Number.isFinite(maxAudibleMeters) ? Math.max(0.001, maxAudibleMeters) : 42;
  const minFull = Number.isFinite(minFullMeters) ? Math.max(0, minFullMeters) : 8;
  const dx = sourceX - listenerX;
  const dz = sourceZ - listenerZ;
  const distSq = dx * dx + dz * dz;
  if (!Number.isFinite(distSq) || distSq >= maxDist * maxDist) {
    return 0;
  }
  if (distSq <= minFull * minFull || maxDist <= minFull) {
    return 1;
  }
  const dist = Math.sqrt(distSq);
  const t = (maxDist - dist) / (maxDist - minFull);
  return t * t;
}

export interface BioBeeCompleteChimeParams {
  noteAHz: number;
  noteBHz: number;
  noteDelaySec: number;
  durationSec: number;
  peakGain: number;
}

export interface BioFrogSlurpParams {
  startHz: number;
  peakHz: number;
  endHz: number;
  filterStartHz: number;
  filterEndHz: number;
  durationSec: number;
  peakGain: number;
}

export interface BioDogHappyBarkParams {
  bark1StartHz: number;
  bark1PeakHz: number;
  bark2StartHz: number;
  bark2PeakHz: number;
  gapSec: number;
  durationSec: number;
  peakGain: number;
}

export interface BioLeashClickParams {
  clickHz: number;
  ringHz: number;
  durationSec: number;
  peakGain: number;
  noiseGain: number;
}

export interface BioDogOrangeCrunchParams {
  popStartHz: number;
  popEndHz: number;
  filterHz: number;
  durationSec: number;
  peakGain: number;
  noiseGain: number;
}

export interface BioDogSleepyYawnParams {
  startHz: number;
  endHz: number;
  filterHz: number;
  durationSec: number;
  peakGain: number;
}

export interface BioMyceliumChimeParams {
  rootHz: number;
  fifthHz: number;
  octaveHz: number;
  durationSec: number;
  peakGain: number;
}

export interface BioBeeAmbientMixParams {
  targetGain: number;
  baseHz: number;
  harmonicHz: number;
  filterHz: number;
  filterQ: number;
}

const BIO_MYCELIUM_PENTATONIC_HZ: readonly number[] = [440.0, 493.88, 554.37, 659.25, 739.99];

const _bioBeeCompleteScratch: BioBeeCompleteChimeParams = {
  noteAHz: 523.25,
  noteBHz: 659.25,
  noteDelaySec: 0.068,
  durationSec: 0.24,
  peakGain: 0.072,
};

const _bioFrogSlurpScratch: BioFrogSlurpParams = {
  startHz: 245,
  peakHz: 615,
  endHz: 315,
  filterStartHz: 620,
  filterEndHz: 1580,
  durationSec: 0.105,
  peakGain: 0.048,
};

const _bioDogHappyBarkScratch: BioDogHappyBarkParams = {
  bark1StartHz: 510,
  bark1PeakHz: 840,
  bark2StartHz: 590,
  bark2PeakHz: 990,
  gapSec: 0.095,
  durationSec: 0.24,
  peakGain: 0.082,
};

const _bioLeashClickScratch: BioLeashClickParams = {
  clickHz: 980,
  ringHz: 1480,
  durationSec: 0.075,
  peakGain: 0.074,
  noiseGain: 0.036,
};

const _bioDogOrangeCrunchScratch: BioDogOrangeCrunchParams = {
  popStartHz: 420,
  popEndHz: 195,
  filterHz: 1520,
  durationSec: 0.13,
  peakGain: 0.064,
  noiseGain: 0.076,
};

const _bioDogSleepyYawnScratch: BioDogSleepyYawnParams = {
  startHz: 515,
  endHz: 215,
  filterHz: 940,
  durationSec: 0.42,
  peakGain: 0.056,
};

const _bioMyceliumChimeScratch: BioMyceliumChimeParams = {
  rootHz: 440,
  fifthHz: 659.25,
  octaveHz: 880,
  durationSec: 0.34,
  peakGain: 0.064,
};

const _bioBeeAmbientScratch: BioBeeAmbientMixParams = {
  targetGain: 0,
  baseHz: 132,
  harmonicHz: 263.34,
  filterHz: 420,
  filterQ: 2.4,
};

export function computeBioBeeCompleteChimeParams(
  stepCounter: number = 0,
  out: BioBeeCompleteChimeParams = _bioBeeCompleteScratch
): BioBeeCompleteChimeParams {
  const root = humanizePitch(523.25, stepCounter, 0.045); // Warm C5 marimba/pollen chime
  out.noteAHz = root;
  out.noteBHz = +(root * 1.2599).toFixed(3); // Major third bloom
  out.noteDelaySec = 0.068;
  out.durationSec = 0.24;
  out.peakGain = 0.072;
  return out;
}

export function computeBioFrogSlurpParams(
  stepCounter: number = 0,
  out: BioFrogSlurpParams = _bioFrogSlurpScratch
): BioFrogSlurpParams {
  const start = humanizePitch(245, stepCounter, 0.07);
  out.startHz = start;
  out.peakHz = +(start * 2.52).toFixed(3);
  out.endHz = +(start * 1.28).toFixed(3);
  out.filterStartHz = +(start * 2.55).toFixed(2);
  out.filterEndHz = +(start * 6.45).toFixed(2);
  out.durationSec = 0.105;
  out.peakGain = 0.048;
  return out;
}

export function computeBioDogHappyBarkParams(
  stepCounter: number = 0,
  out: BioDogHappyBarkParams = _bioDogHappyBarkScratch
): BioDogHappyBarkParams {
  const root = humanizePitch(510, stepCounter, 0.055);
  out.bark1StartHz = root;
  out.bark1PeakHz = +(root * 1.65).toFixed(3);
  out.bark2StartHz = +(root * 1.16).toFixed(3);
  out.bark2PeakHz = +(root * 1.94).toFixed(3);
  out.gapSec = 0.095;
  out.durationSec = 0.24;
  out.peakGain = 0.082;
  return out;
}

export function computeBioLeashClickParams(
  stepCounter: number = 0,
  out: BioLeashClickParams = _bioLeashClickScratch
): BioLeashClickParams {
  const click = humanizePitch(980, stepCounter, 0.04);
  out.clickHz = click;
  out.ringHz = +(click * 1.51).toFixed(3);
  out.durationSec = 0.075;
  out.peakGain = 0.074;
  out.noiseGain = 0.036;
  return out;
}

export function computeBioDogOrangeCrunchParams(
  stepCounter: number = 0,
  out: BioDogOrangeCrunchParams = _bioDogOrangeCrunchScratch
): BioDogOrangeCrunchParams {
  const pop = humanizePitch(420, stepCounter, 0.06);
  out.popStartHz = pop;
  out.popEndHz = +(pop * 0.46).toFixed(3);
  out.filterHz = Math.round(humanizePitch(1520, stepCounter + 3, 0.08));
  out.durationSec = 0.13;
  out.peakGain = 0.064;
  out.noiseGain = 0.076;
  return out;
}

export function computeBioDogSleepyYawnParams(
  stepCounter: number = 0,
  out: BioDogSleepyYawnParams = _bioDogSleepyYawnScratch
): BioDogSleepyYawnParams {
  const start = humanizePitch(515, stepCounter, 0.05);
  out.startHz = start;
  out.endHz = +(start * 0.42).toFixed(3);
  out.filterHz = 940;
  out.durationSec = 0.42;
  out.peakGain = 0.056;
  return out;
}

export function computeBioMyceliumChimeParams(
  stepCounter: number = 0,
  out: BioMyceliumChimeParams = _bioMyceliumChimeScratch
): BioMyceliumChimeParams {
  const safeStep = Number.isFinite(stepCounter) ? Math.abs(Math.floor(stepCounter)) : 0;
  const noteIdx = safeStep % BIO_MYCELIUM_PENTATONIC_HZ.length;
  const root = humanizePitch(BIO_MYCELIUM_PENTATONIC_HZ[noteIdx], safeStep, 0.025);
  out.rootHz = root;
  out.fifthHz = +(root * 1.4983).toFixed(3);
  out.octaveHz = +(root * 2.0).toFixed(3);
  out.durationSec = 0.34;
  out.peakGain = 0.064;
  return out;
}

export function computeBioBeeAmbientMix(
  activeBeeCount: number,
  isBioTheme: boolean,
  isInCapytorio: boolean,
  isMuted: boolean,
  out: BioBeeAmbientMixParams = _bioBeeAmbientScratch
): BioBeeAmbientMixParams {
  if (
    isMuted ||
    !isInCapytorio ||
    !isBioTheme ||
    !Number.isFinite(activeBeeCount) ||
    activeBeeCount <= 0
  ) {
    out.targetGain = 0;
    out.baseHz = 132;
    out.harmonicHz = 263.34;
    out.filterHz = 420;
    out.filterQ = 2.4;
    return out;
  }
  const activity = Math.min(1, Math.log2(activeBeeCount + 1) / 4.2);
  out.targetGain = +(0.006 + activity * 0.016).toFixed(5);
  out.baseHz = +(130 + activity * 24).toFixed(2);
  out.harmonicHz = +(out.baseHz * 1.995).toFixed(2);
  out.filterHz = Math.round(380 + activity * 260);
  out.filterQ = +(2.2 + activity * 0.7).toFixed(2);
  return out;
}
