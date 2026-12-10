import { describe, it, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_AUDIO_MIXER_SETTINGS,
  canTriggerVoice,
  computeAmbientPhrasePlan,
  computeBioBeeAmbientMix,
  computeBioBeeCompleteChimeParams,
  computeBioDogHappyBarkParams,
  computeBioDogOrangeCrunchParams,
  computeBioDogSleepyYawnParams,
  computeBioFrogSlurpParams,
  computeBioLeashClickParams,
  computeBioMyceliumChimeParams,
  computeCapytorioAmbientMix,
  computeCosmicDroneMix,
  computeDogBoopShooParams,
  computeDogTunnelWhooshParams,
  computeDogYipParams,
  computeSpatialAudioGain,
  computeTrainWhistleParams,
  computeTurretPopParams,
  computeVehicleHornParams,
  humanizePitch,
  normalizeAudioMixerSettings,
  selectCapytorioPlacementProfile,
  volumeToPerceptualGain,
} from './AudioSynthesisMath';

describe('AudioSynthesisMath (Studio 3-Bus Mixer & Anti-Fatigue DSP)', () => {
  it('normalizes and clamps audio mixer settings cleanly with backward-compatible defaults', () => {
    const def = normalizeAudioMixerSettings(undefined);
    assert.deepEqual(def, DEFAULT_AUDIO_MIXER_SETTINGS);

    const clamped = normalizeAudioMixerSettings({
      masterVolume: 1.8,
      sfxVolume: -0.4,
      musicVolume: Number.NaN,
      uiSoundsEnabled: false,
    });
    assert.equal(clamped.masterVolume, 1);
    assert.equal(clamped.sfxVolume, 0);
    assert.equal(clamped.musicVolume, DEFAULT_AUDIO_MIXER_SETTINGS.musicVolume);
    assert.equal(clamped.uiSoundsEnabled, false);
  });

  it('applies a monotonic perceptual gain taper that makes mid-slider levels comfortable', () => {
    const zero = volumeToPerceptualGain(0);
    const half = volumeToPerceptualGain(0.5);
    const full = volumeToPerceptualGain(1.0);
    assert.equal(zero, 0);
    assert.ok(half > 0.2 && half < 0.38, `Expected perceptual half gain ~0.30, got ${half}`);
    assert.equal(full, 1);
  });

  it('humanizes pitch organically within bounded spread across consecutive steps', () => {
    const samples = new Set<number>();
    for (let i = 0; i < 16; i++) {
      const hz = humanizePitch(440, i, 0.05);
      assert.ok(hz >= 418 && hz <= 462, `Pitch ${hz} exceeded ±5% bounds`);
      samples.add(hz);
    }
    assert.ok(samples.size >= 12, 'Pitch humanizer must vary across consecutive steps');
  });

  it('enforces anti-spam cooldown gating for rapid voice triggers', () => {
    assert.equal(canTriggerVoice(0, 100, 50), true);
    assert.equal(canTriggerVoice(100, 130, 50), false);
    assert.equal(canTriggerVoice(100, 150, 50), true);
  });

  it('spaces Forest ambient dyads with restful breathing silences and mutes plucks in Cosmic/Capytorio', () => {
    const forestNormal = computeAmbientPhrasePlan('forest', 1, 0.5);
    assert.equal(forestNormal.shouldPluck, true);
    assert.ok(forestNormal.nextDelayMs >= 5400, 'Forest phrases must leave restful pauses >= 5.4s');
    assert.ok(forestNormal.lowpassHz <= 1100, 'Forest phrases must stay warm and low-pass filtered');

    const forestBreath = computeAmbientPhrasePlan('forest', 4, 0.5);
    assert.ok(forestBreath.nextDelayMs > forestNormal.nextDelayMs, 'Breath pause should extend silence');

    const cosmic = computeAmbientPhrasePlan('cosmic', 1, 0.5);
    assert.equal(cosmic.shouldPluck, false);

    const capytorio = computeAmbientPhrasePlan('capytorio', 1, 0.5);
    assert.equal(capytorio.shouldPluck, false);
  });

  it('maps Infinite Zoom scale smoothly into warm cosmic drone parameters', () => {
    const muted = computeCosmicDroneMix(12, true, true, 0.5);
    assert.equal(muted.targetGain, 0);

    const outside = computeCosmicDroneMix(12, false, false, 0.5);
    assert.equal(outside.targetGain, 0);

    const macro = computeCosmicDroneMix(26, true, false, 0.6);
    const quantum = computeCosmicDroneMix(-32, true, false, 0.6);
    assert.ok(macro.targetGain > 0 && macro.targetGain < 0.04);
    assert.ok(quantum.baseHz > macro.baseHz, 'Quantum scale should rise smoothly in pitch');
    assert.ok(macro.filterHz <= 400 && quantum.filterHz <= 400);
  });

  it('preserves Capytorio placement profile selection and factory hum math', () => {
    assert.equal(selectCapytorioPlacementProfile('transport_belt'), 'belt');
    assert.equal(selectCapytorioPlacementProfile('rail'), 'belt');
    assert.equal(selectCapytorioPlacementProfile('fast_inserter'), 'servo');
    assert.equal(selectCapytorioPlacementProfile('rail_signal'), 'servo');
    assert.equal(selectCapytorioPlacementProfile('rail_chain_signal'), 'servo');
    assert.equal(selectCapytorioPlacementProfile('iron_chest'), 'crate');
    assert.equal(selectCapytorioPlacementProfile('assembling_machine_1'), 'heavy');
    assert.equal(selectCapytorioPlacementProfile('gun_turret'), 'heavy');
    assert.equal(selectCapytorioPlacementProfile('gate'), 'heavy');

    const idle = computeCapytorioAmbientMix(0, 1.0, true, false);
    assert.equal(idle.targetGain, 0);

    const active = computeCapytorioAmbientMix(12, 1.0, true, false);
    assert.ok(active.targetGain > 0.01);
  });

  it('computes deterministic Milestone 2 railway, vehicle, turret, and sausage dog foley parameters', () => {
    const whistle = computeTrainWhistleParams(3, {
      freqAHz: 0,
      freqBHz: 0,
      durationSec: 0,
      peakGain: 0,
    });
    assert.ok(whistle.freqAHz > 350 && whistle.freqBHz > whistle.freqAHz);
    assert.ok(whistle.durationSec > 0.2 && whistle.peakGain > 0);

    const carHorn = computeVehicleHornParams('car', 1, {
      freqAHz: 0,
      freqBHz: 0,
      durationSec: 0,
      filterHz: 0,
      peakGain: 0,
    });
    const tankHorn = computeVehicleHornParams('tank', 1, {
      freqAHz: 0,
      freqBHz: 0,
      durationSec: 0,
      filterHz: 0,
      peakGain: 0,
    });
    const spiderHorn = computeVehicleHornParams('capytron', 1, {
      freqAHz: 0,
      freqBHz: 0,
      durationSec: 0,
      filterHz: 0,
      peakGain: 0,
    });
    assert.ok(tankHorn.freqAHz < carHorn.freqAHz && carHorn.freqAHz < spiderHorn.freqAHz);

    const gunPop = computeTurretPopParams('physical', 2, {
      startHz: 0,
      endHz: 0,
      durationSec: 0,
      filterHz: 0,
      peakGain: 0,
      noiseGain: 0,
    });
    const laserPop = computeTurretPopParams('laser', 2, {
      startHz: 0,
      endHz: 0,
      durationSec: 0,
      filterHz: 0,
      peakGain: 0,
      noiseGain: 0,
    });
    const firePop = computeTurretPopParams('fire', 2, {
      startHz: 0,
      endHz: 0,
      durationSec: 0,
      filterHz: 0,
      peakGain: 0,
      noiseGain: 0,
    });
    const expPop = computeTurretPopParams('explosion', 2, {
      startHz: 0,
      endHz: 0,
      durationSec: 0,
      filterHz: 0,
      peakGain: 0,
      noiseGain: 0,
    });
    assert.ok(laserPop.startHz > gunPop.startHz);
    assert.ok(firePop.noiseGain > gunPop.noiseGain);
    assert.ok(expPop.durationSec > gunPop.durationSec);

    const yip = computeDogYipParams(4);
    assert.ok(yip.peakHz > yip.startHz && yip.durationSec > 0.05);

    const boopSingle = computeDogBoopShooParams(1, 5, {
      popBaseHz: 0,
      chimeStepRatio: 0,
      chimeCount: 0,
      durationSec: 0,
      peakGain: 0,
    });
    const boopTriple = computeDogBoopShooParams(3, 5, {
      popBaseHz: 0,
      chimeStepRatio: 0,
      chimeCount: 0,
      durationSec: 0,
      peakGain: 0,
    });
    assert.equal(boopSingle.chimeCount, 1);
    assert.equal(boopTriple.chimeCount, 3);
    assert.ok(boopTriple.durationSec > boopSingle.durationSec);

    const whoosh = computeDogTunnelWhooshParams(2);
    assert.ok(whoosh.startFilterHz > whoosh.endFilterHz && whoosh.peakGain > 0);
  });

  it('returns strictly finite outputs from humanizePitch and all 6 Milestone 2 DSP helpers on non-finite inputs', () => {
    const nonFiniteInputs = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (const bad of nonFiniteInputs) {
      assert.ok(Number.isFinite(humanizePitch(bad, bad, bad)));
      assert.ok(Number.isFinite(humanizePitch(440, bad, 0.05)));
      assert.ok(Number.isFinite(humanizePitch(440, 3, bad)));

      const whistle = computeTrainWhistleParams(bad);
      for (const v of Object.values(whistle)) assert.ok(Number.isFinite(v));

      for (const kind of ['car', 'tank', 'capytron'] as const) {
        const horn = computeVehicleHornParams(kind, bad);
        for (const v of Object.values(horn)) assert.ok(Number.isFinite(v));
      }

      for (const kind of ['physical', 'laser', 'fire', 'explosion'] as const) {
        const pop = computeTurretPopParams(kind, bad);
        for (const v of Object.values(pop)) assert.ok(Number.isFinite(v));
      }

      const yip = computeDogYipParams(bad);
      for (const v of Object.values(yip)) assert.ok(Number.isFinite(v));

      const boop = computeDogBoopShooParams(bad, bad);
      for (const v of Object.values(boop)) assert.ok(Number.isFinite(v));

      const tunnel = computeDogTunnelWhooshParams(bad);
      for (const v of Object.values(tunnel)) assert.ok(Number.isFinite(v));
    }
  });
});

test('computeSpatialAudioGain: full inside minFull, smooth quadratic falloff, silent at/beyond maxDist, and non-finite safe', () => {
  assert.equal(computeSpatialAudioGain(10, 10, 10, 10), 1, '0 m distance yields gain 1');
  assert.equal(computeSpatialAudioGain(15, 10, 10, 10, 42, 8), 1, '5 m <= minFull (8 m) yields gain 1');
  assert.equal(computeSpatialAudioGain(18, 10, 10, 10, 42, 8), 1, 'Exact minFull (8 m) yields gain 1');

  // Midpoint (25 m between 8 m and 42 m): t = (42 - 25) / (42 - 8) = 0.5 -> t^2 = 0.25
  const mid = computeSpatialAudioGain(35, 10, 10, 10, 42, 8);
  assert.ok(Math.abs(mid - 0.25) < 1e-9, `Expected exact quadratic midpoint 0.25, got ${mid}`);

  // Closer than midpoint (16.5 m): t = 0.75 -> 0.5625
  const nearMid = computeSpatialAudioGain(26.5, 10, 10, 10, 42, 8);
  assert.ok(Math.abs(nearMid - 0.5625) < 1e-9, `Expected 0.5625 at 16.5 m, got ${nearMid}`);
  assert.ok(nearMid > mid && mid > 0, 'Falloff must decrease monotonically with distance');

  assert.equal(computeSpatialAudioGain(52, 10, 10, 10, 42, 8), 0, 'Exact maxDist (42 m) yields gain 0');
  assert.equal(computeSpatialAudioGain(120, 10, 10, 10, 42, 8), 0, 'Beyond maxDist yields gain 0');

  // Non-finite coordinates always return 0 safely
  assert.equal(computeSpatialAudioGain(Number.NaN, 0, 0, 0), 0);
  assert.equal(computeSpatialAudioGain(0, Number.POSITIVE_INFINITY, 0, 0), 0);
  assert.equal(computeSpatialAudioGain(0, 0, Number.NEGATIVE_INFINITY, 0), 0);
  assert.equal(computeSpatialAudioGain(0, 0, 0, Number.NaN), 0);
});

test('Living Bio-World SFX param builders and computeBioBeeAmbientMix reuse scratch structs cleanly with finite outputs', () => {
  // Default scratch reuse (zero allocation) & explicit out reuse
  const beeA = computeBioBeeCompleteChimeParams(1);
  const beeB = computeBioBeeCompleteChimeParams(2);
  assert.equal(beeA, beeB, 'Default bee chime call reuses module scratch struct');
  assert.ok(beeB.noteBHz > beeB.noteAHz && beeB.peakGain > 0 && beeB.durationSec > 0.1);

  const frogOut = { startHz: 0, peakHz: 0, endHz: 0, filterStartHz: 0, filterEndHz: 0, durationSec: 0, peakGain: 0 };
  assert.equal(computeBioFrogSlurpParams(3, frogOut), frogOut, 'Frog slurp populates caller out struct in-place');
  assert.ok(frogOut.peakHz > frogOut.startHz && frogOut.filterEndHz > frogOut.filterStartHz);

  const barkOut = { bark1StartHz: 0, bark1PeakHz: 0, bark2StartHz: 0, bark2PeakHz: 0, gapSec: 0, durationSec: 0, peakGain: 0 };
  assert.equal(computeBioDogHappyBarkParams(4, barkOut), barkOut);
  assert.ok(barkOut.bark2PeakHz > barkOut.bark1PeakHz && barkOut.gapSec > 0);

  const leashOut = { clickHz: 0, ringHz: 0, durationSec: 0, peakGain: 0, noiseGain: 0 };
  assert.equal(computeBioLeashClickParams(5, leashOut), leashOut);
  assert.ok(leashOut.ringHz > leashOut.clickHz && leashOut.noiseGain > 0);

  const crunchOut = { popStartHz: 0, popEndHz: 0, filterHz: 0, durationSec: 0, peakGain: 0, noiseGain: 0 };
  assert.equal(computeBioDogOrangeCrunchParams(6, crunchOut), crunchOut);
  assert.ok(crunchOut.popStartHz > crunchOut.popEndHz && crunchOut.noiseGain > 0);

  const yawnOut = { startHz: 0, endHz: 0, filterHz: 0, durationSec: 0, peakGain: 0 };
  assert.equal(computeBioDogSleepyYawnParams(7, yawnOut), yawnOut);
  assert.ok(yawnOut.startHz > yawnOut.endHz && yawnOut.durationSec >= 0.35);

  const mycOut = { rootHz: 0, fifthHz: 0, octaveHz: 0, durationSec: 0, peakGain: 0 };
  assert.equal(computeBioMyceliumChimeParams(8, mycOut), mycOut);
  assert.ok(mycOut.octaveHz > mycOut.fifthHz && mycOut.fifthHz > mycOut.rootHz);

  // Bio bee ambient mix: zero-alloc out reuse + active/classic/muted/zero-bee gating
  const ambOut = { targetGain: -1, baseHz: 0, harmonicHz: 0, filterHz: 0, filterQ: 0 };
  assert.equal(computeBioBeeAmbientMix(6, true, true, false, ambOut), ambOut);
  assert.ok(ambOut.targetGain > 0 && ambOut.targetGain <= 0.03, `Expected warm gentle bee hum gain, got ${ambOut.targetGain}`);
  assert.ok(ambOut.harmonicHz > ambOut.baseHz && ambOut.filterHz >= 380);

  computeBioBeeAmbientMix(6, false, true, false, ambOut);
  assert.equal(ambOut.targetGain, 0, 'Classic theme must silence Bio bee hum');
  computeBioBeeAmbientMix(6, true, false, false, ambOut);
  assert.equal(ambOut.targetGain, 0, 'Outside Capytorio must silence Bio bee hum');
  computeBioBeeAmbientMix(6, true, true, true, ambOut);
  assert.equal(ambOut.targetGain, 0, 'Muted state must silence Bio bee hum');
  computeBioBeeAmbientMix(0, true, true, false, ambOut);
  assert.equal(ambOut.targetGain, 0, 'Zero active bees must silence Bio bee hum');

  // Non-finite input hardening across all 8 helpers
  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    for (const v of Object.values(computeBioBeeCompleteChimeParams(bad))) assert.ok(Number.isFinite(v));
    for (const v of Object.values(computeBioFrogSlurpParams(bad))) assert.ok(Number.isFinite(v));
    for (const v of Object.values(computeBioDogHappyBarkParams(bad))) assert.ok(Number.isFinite(v));
    for (const v of Object.values(computeBioLeashClickParams(bad))) assert.ok(Number.isFinite(v));
    for (const v of Object.values(computeBioDogOrangeCrunchParams(bad))) assert.ok(Number.isFinite(v));
    for (const v of Object.values(computeBioDogSleepyYawnParams(bad))) assert.ok(Number.isFinite(v));
    for (const v of Object.values(computeBioMyceliumChimeParams(bad))) assert.ok(Number.isFinite(v));
    const badAmb = computeBioBeeAmbientMix(bad, true, true, false);
    assert.equal(badAmb.targetGain, 0);
    for (const v of Object.values(badAmb)) assert.ok(Number.isFinite(v));
  }
});

