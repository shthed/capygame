import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MAX_UNIVERSE_LOG_METERS, MIN_UNIVERSE_LOG_METERS, UNIVERSE_SCALE_BANDS } from '../types';
import { evaluateChromatinBridgeAlpha } from '../engine/UniverseScaleMath';
import {
  computeUniverseBackdropOpacitiesInto,
  computeUniverseSkyBracketInto,
  createUniverseBackdropOpacitiesScratch,
  createUniverseLayerTransitionScratch,
  createUniverseSkyBracketScratch,
  evaluateUniverseLayerTransitionInto,
  smoothstep01,
} from './UniverseTierTransitionMath';

const DESCENDING_BAND_LOGS = UNIVERSE_SCALE_BANDS.map((b) => b.logMeters);

describe('UniverseTierTransitionMath — Backdrop opacities & sky bracketing', () => {
  it('activates celestial PSF starfield in space (+3.8..+29.0) and deep quantum field below -15.2', () => {
    const scratch = createUniverseBackdropOpacitiesScratch();

    // Surface / Forest level (log = 0): neither starfield nor quantum vacuum visible
    computeUniverseBackdropOpacitiesInto(scratch, 0.0);
    assert.equal(scratch.starSkyAlpha, 0);
    assert.equal(scratch.quantumFieldAlpha, 0);
    assert.equal(scratch.backdropVisible, false);

    // Mid-space (log = +14, Solar System / Interstellar): full starfield, zero quantum field
    computeUniverseBackdropOpacitiesInto(scratch, 14.0);
    assert.equal(scratch.starSkyAlpha, 1);
    assert.equal(scratch.quantumFieldAlpha, 0);
    assert.equal(scratch.backdropVisible, true);

    // Deep Multiverse (log = +30): starfield faded back out
    computeUniverseBackdropOpacitiesInto(scratch, 30.0);
    assert.equal(scratch.starSkyAlpha, 0);
    assert.equal(scratch.backdropVisible, false);

    // Deep Quantum (log = -25): quantum vacuum active at 0.46 ceiling
    computeUniverseBackdropOpacitiesInto(scratch, -25.0);
    assert.equal(scratch.starSkyAlpha, 0);
    assert.ok(Math.abs(scratch.quantumFieldAlpha - 0.46) < 1e-6);
    assert.equal(scratch.backdropVisible, true);
  });

  it('brackets sky colors monotonically across every scale band with Hermite smoothing', () => {
    const scratch = createUniverseSkyBracketScratch();

    // Above highest band
    computeUniverseSkyBracketInto(scratch, DESCENDING_BAND_LOGS[0] + 2, DESCENDING_BAND_LOGS);
    assert.equal(scratch.mode, 'above');
    assert.equal(scratch.upperIdx, 0);

    // Below lowest band
    computeUniverseSkyBracketInto(
      scratch,
      DESCENDING_BAND_LOGS[DESCENDING_BAND_LOGS.length - 1] - 2,
      DESCENDING_BAND_LOGS
    );
    assert.equal(scratch.mode, 'below');
    assert.equal(scratch.lowerIdx, DESCENDING_BAND_LOGS.length - 1);

    // Midpoint between consecutive bands always has smoothFrac === 0.5
    for (let i = 0; i < DESCENDING_BAND_LOGS.length - 1; i++) {
      const mid = (DESCENDING_BAND_LOGS[i] + DESCENDING_BAND_LOGS[i + 1]) * 0.5;
      computeUniverseSkyBracketInto(scratch, mid, DESCENDING_BAND_LOGS);
      assert.equal(scratch.mode, 'lerp');
      assert.equal(scratch.upperIdx, i);
      assert.equal(scratch.lowerIdx, i + 1);
      assert.ok(Math.abs(scratch.smoothFrac - 0.5) < 1e-6);
    }

    assert.equal(smoothstep01(5, 5, 5), 1);
    assert.equal(smoothstep01(5, 5, 4.9), 0);
  });
});

describe('UniverseTierTransitionMath — Continuous 65-order zoom sweep invariants', () => {
  it('never leaves a black-frame visibility gap across the entire +30m to -35m zoom sweep (zoom-in and zoom-out)', () => {
    const scratch = createUniverseLayerTransitionScratch();
    const minLog = Math.min(MIN_UNIVERSE_LOG_METERS, -35);
    const maxLog = Math.max(MAX_UNIVERSE_LOG_METERS, 30);

    const backdropScratch = createUniverseBackdropOpacitiesScratch();

    const checkSweep = (step: number, start: number, end: number) => {
      for (
        let logM = start;
        step < 0 ? logM >= end - 1e-6 : logM <= end + 1e-6;
        logM += step
      ) {
        let visibleCount = 0;
        let maxAlpha = 0;
        for (let i = 0; i < UNIVERSE_SCALE_BANDS.length; i++) {
          const band = UNIVERSE_SCALE_BANDS[i];
          evaluateUniverseLayerTransitionInto(
            scratch,
            band.id,
            band.logMeters,
            logM,
            1.0,
            'auto',
            'earth',
            false,
            false
          );
          if (scratch.visible) {
            visibleCount++;
            if (scratch.alpha > maxAlpha) maxAlpha = scratch.alpha;
            assert.ok(
              Number.isFinite(scratch.visualScale) && scratch.visualScale > 0,
              `visualScale must be positive finite for ${band.id} at log=${logM.toFixed(2)}`
            );
            assert.ok(
              scratch.alpha > 0.008 && scratch.alpha <= 1.0 + 1e-6,
              `alpha out of range (${scratch.alpha}) for ${band.id} at log=${logM.toFixed(2)}`
            );
          }
        }
        const chromatinAlpha = evaluateChromatinBridgeAlpha(logM);
        if (chromatinAlpha > 0.008) {
          visibleCount++;
        }
        computeUniverseBackdropOpacitiesInto(backdropScratch, logM);
        if (backdropScratch.quantumFieldAlpha > 0.01) {
          visibleCount++;
        }
        const effectiveMaxAlpha = Math.max(
          maxAlpha,
          chromatinAlpha,
          backdropScratch.quantumFieldAlpha
        );
        assert.ok(
          visibleCount >= 1 && effectiveMaxAlpha >= 0.2,
          `Black-frame visibility gap detected at logScaleMeters=${logM.toFixed(2)} (visibleCount=${visibleCount}, effectiveMaxAlpha=${effectiveMaxAlpha.toFixed(3)})`
        );
      }
    };

    // Sweep zooming in (+30 -> -35) and zooming out (-35 -> +30)
    checkSweep(-0.1, maxLog, minLog);
    checkSweep(0.1, minLog, maxLog);
  });

  it('suppresses Earth Moon around non-Earth planets and suppresses woodland layers over Capytorio', () => {
    const scratch = createUniverseLayerTransitionScratch();
    const moonBand = UNIVERSE_SCALE_BANDS.find((b) => b.id === 'planetary_system')!;
    const planetBand = UNIVERSE_SCALE_BANDS.find((b) => b.id === 'planet')!;

    // Around Earth: planetary_system is visible at its center log
    evaluateUniverseLayerTransitionInto(
      scratch,
      moonBand.id,
      moonBand.logMeters,
      moonBand.logMeters,
      1.0,
      'auto',
      'earth',
      false,
      false
    );
    assert.equal(scratch.visible, true);

    // Around Capys World / Lava World: Earth's Moon is strictly suppressed
    evaluateUniverseLayerTransitionInto(
      scratch,
      moonBand.id,
      moonBand.logMeters,
      moonBand.logMeters,
      1.0,
      'auto',
      'capys_world',
      true,
      false
    );
    assert.equal(scratch.visible, false);
    assert.equal(scratch.suppressedReason, 'non_earth_moon');

    // Woodland surface layers strictly suppressed when zooming out from Capytorio
    const woodlandIds = [
      'atmosphere',
      'land_masses',
      'ecosystems',
      'capybara_forest',
      'leaf_fur_micro',
    ] as const;
    for (const id of woodlandIds) {
      const band = UNIVERSE_SCALE_BANDS.find((b) => b.id === id)!;
      evaluateUniverseLayerTransitionInto(
        scratch,
        band.id,
        band.logMeters,
        band.logMeters,
        1.0,
        'auto',
        'capys_world',
        true,
        false
      );
      assert.equal(scratch.visible, false);
      assert.equal(scratch.suppressedReason, 'woodland_suppressed');
    }

    // Planet layer extends its maxExpandDex to 6.5 when woodland layers are suppressed so surface handoff stays seamless
    evaluateUniverseLayerTransitionInto(
      scratch,
      planetBand.id,
      planetBand.logMeters,
      planetBand.logMeters - 4.0,
      1.0,
      'auto',
      'capys_world',
      true,
      false
    );
    assert.equal(scratch.maxExpandDex, 6.5);
  });

  it('applies Quantum Focus override below -20m for single_electron and single_photon', () => {
    const scratch = createUniverseLayerTransitionScratch();
    const electronBand = UNIVERSE_SCALE_BANDS.find((b) => b.id === 'single_electron')!;
    const photonBand = UNIVERSE_SCALE_BANDS.find((b) => b.id === 'single_photon')!;

    // Focus electron at deep -26m: electron deltaLog clamped to [-0.35, +0.35], photon dimmed to 0.14x
    evaluateUniverseLayerTransitionInto(
      scratch,
      electronBand.id,
      electronBand.logMeters,
      -26.0,
      1.0,
      'electron',
      'earth',
      false,
      false
    );
    assert.ok(scratch.deltaLog >= -0.35 && scratch.deltaLog <= 0.35);
    assert.equal(scratch.focusBoost, 1.0);
    assert.equal(scratch.visible, true);

    evaluateUniverseLayerTransitionInto(
      scratch,
      photonBand.id,
      photonBand.logMeters,
      -26.0,
      1.0,
      'electron',
      'earth',
      false,
      false
    );
    assert.equal(scratch.focusBoost, 0.14);

    // Above -20m, quantumFocus override must NOT engage
    evaluateUniverseLayerTransitionInto(
      scratch,
      photonBand.id,
      photonBand.logMeters,
      -18.0,
      1.0,
      'electron',
      'earth',
      false,
      false
    );
    assert.equal(scratch.focusBoost, 1.0);
  });
});
