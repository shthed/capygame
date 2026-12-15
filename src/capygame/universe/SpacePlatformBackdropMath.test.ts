import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeOrbitalLimbPlacement,
  computeSolarEclipticPlacement,
  computeSpacePlatformSunLightIntensity,
  computeSpacePlatformVisualWeights,
  createSpacePlatformLimbPlacement,
  createSpacePlatformSolarPlacement,
  createSpacePlatformSolarPose,
  createSpacePlatformVisualWeights,
  evaluateSpacePlatformSolarPose,
  evaluateTransferArcPoint,
} from './SpacePlatformBackdropMath';

describe('SpacePlatformBackdropMath', () => {
  it('computes clean orbital, departure, mid-cruise, arrival, Solar System Edge, and Booped Planet weights', () => {
    const w = createSpacePlatformVisualWeights();

    // 1. Parked in orbit around Capys World at build zoom
    computeSpacePlatformVisualWeights('capys_world', null, false, 0, 80, w);
    assert.equal(w.activeLimbId, 'capys_world');
    assert.equal(w.activeLimbWeight, 1);
    assert.equal(w.activeLimbPhase, 'parked');
    assert.equal(w.solarEclipticWeight, 0);
    assert.equal(w.boopedLimbWeight, 0);
    assert.equal(w.planetshineWeight, 1);

    // 2. Wide zoom-out while parked reveals surrounding solar system smoothly
    computeSpacePlatformVisualWeights('capys_world', null, false, 0, 900, w);
    assert.ok(w.solarEclipticWeight > 0.4, 'Zooming far out while parked should reveal solar system');

    // 3. Early departure (5%): origin limb receding while solar ecliptic fades in
    computeSpacePlatformVisualWeights('capys_world', 'lava_world', true, 0.05, 95, w);
    assert.equal(w.activeLimbId, 'capys_world');
    assert.equal(w.activeLimbPhase, 'departing');
    assert.ok(w.originLimbWeight > 0.5 && w.originLimbWeight < 1.0);
    assert.ok(w.solarEclipticWeight > 0.25 && w.solarEclipticWeight < 1.0);

    // 4. Mid-cruise (50%): pure live 3D CapySol solar system underneath, zero close-up limb
    computeSpacePlatformVisualWeights('capys_world', 'lava_world', true, 0.5, 95, w);
    assert.equal(w.activeLimbWeight, 0);
    assert.equal(w.activeLimbPhase, 'none');
    assert.equal(w.solarEclipticWeight, 1.0);
    assert.equal(w.planetshineWeight, 0);

    // 5. Final approach (94%): destination Lava World swells into sweeping orbital limb
    computeSpacePlatformVisualWeights('capys_world', 'lava_world', true, 0.94, 95, w);
    assert.equal(w.activeLimbId, 'lava_world');
    assert.equal(w.activeLimbPhase, 'arriving');
    assert.ok(w.destLimbWeight > 0.4 && w.destLimbWeight < 1.0);
    assert.ok(w.planetshineWeight > 0.4);

    // 6. Parked at Solar System Edge: CapySol gleaming in deep space + full Kuiper dust, no planet limb
    computeSpacePlatformVisualWeights('solar_system_edge', null, false, 0, 100, w);
    assert.equal(w.activeLimbWeight, 0);
    assert.equal(w.solarEclipticWeight, 1.0);
    assert.equal(w.kuiperDustWeight, 1.0);
    assert.equal(w.planetshineWeight, 0);

    // 7. Parked at Booped Planet: activates fractured glowing Booped Planet limb
    computeSpacePlatformVisualWeights('booped_planet', null, false, 0, 100, w);
    assert.equal(w.activeLimbId, 'booped_planet');
    assert.equal(w.boopedLimbWeight, 1.0);
    assert.equal(w.planetshineWeight, 1.0);
  });

  it('aligns ship forward transfer tangent along -Z and places solar ecliptic dead-center beneath ship', () => {
    const pose = createSpacePlatformSolarPose();
    const solarPlace = createSpacePlatformSolarPlacement();

    const ox = 7.0;
    const oz = 1.5;
    const dx = -5.2;
    const dz = 3.8;
    evaluateSpacePlatformSolarPose(ox, oz, dx, dz, true, 0.35, pose);

    // Forward vector rotated by eclipticRotY MUST map strictly to (0, -1) (bow forward / thrusters aft +Z)
    const cosR = Math.cos(pose.eclipticRotY);
    const sinR = Math.sin(pose.eclipticRotY);
    const rotFwdX = pose.fwdX * cosR + pose.fwdZ * sinR;
    const rotFwdZ = -pose.fwdX * sinR + pose.fwdZ * cosR;
    assert.ok(Math.abs(rotFwdX) < 1e-6, `Expected bow rotFwdX=0, got ${rotFwdX}`);
    assert.ok(Math.abs(rotFwdZ - -1) < 1e-6, `Expected bow rotFwdZ=-1, got ${rotFwdZ}`);

    // Sun direction is finite and unit length
    const sunLen = Math.hypot(pose.sunDirX, pose.sunDirY, pose.sunDirZ);
    assert.ok(Math.abs(sunLen - 1.0) < 1e-6, `Expected unit sunDir, got ${sunLen}`);

    // Verify transfer arc endpoints match origin and destination exactly
    const pt = { x: 0, z: 0 };
    evaluateTransferArcPoint(ox, oz, dx, dz, 0, pt);
    assert.ok(Math.hypot(pt.x - ox, pt.z - oz) < 1e-6);
    evaluateTransferArcPoint(ox, oz, dx, dz, 1, pt);
    assert.ok(Math.hypot(pt.x - dx, pt.z - dz) < 1e-6);

    // Verify computeSolarEclipticPlacement puts (shipX, shipZ) directly under (camWx, camWz)
    const camWx = 1200;
    const camWz = -18;
    computeSolarEclipticPlacement(95, camWx, camWz, pose, false, solarPlace);
    assert.ok(solarPlace.depthY >= 120, 'Solar ecliptic must sit strictly below the platform deck');
    const worldShipX =
      solarPlace.posX + (pose.shipX * cosR + pose.shipZ * sinR) * solarPlace.solarScale;
    const worldShipZ =
      solarPlace.posZ + (-pose.shipX * sinR + pose.shipZ * cosR) * solarPlace.solarScale;
    assert.ok(Math.abs(worldShipX - camWx) < 1e-4, `Expected ship under camWx, got ${worldShipX}`);
    assert.ok(Math.abs(worldShipZ - camWz) < 1e-4, `Expected ship under camWz, got ${worldShipZ}`);
  });

  it('keeps sweeping curved orbital planet limb strictly below the platform deck across all zoom altitudes', () => {
    const limb = createSpacePlatformLimbPlacement();
    const altitudes = [15, 45, 95, 220, 650, 1800];
    for (const alt of altitudes) {
      computeOrbitalLimbPlacement(alt, 1.0, 'parked', limb);
      const topWithAtmoY = limb.offsetY + limb.sphereRadius * 1.025;
      assert.ok(
        topWithAtmoY <= -20,
        `Planet atmosphere top (${topWithAtmoY}) must stay strictly below platform deck at alt=${alt}`
      );
      assert.ok(limb.offsetX > 0 && limb.offsetZ < 0, 'Parked limb should frame upper-right horizon');
    }

    // Departing limb recedes aft (+Z) while arriving limb approaches from fore (-Z)
    const parked = computeOrbitalLimbPlacement(100, 1.0, 'parked', createSpacePlatformLimbPlacement());
    const departing = computeOrbitalLimbPlacement(100, 0.25, 'departing', createSpacePlatformLimbPlacement());
    const arriving = computeOrbitalLimbPlacement(100, 0.25, 'arriving', createSpacePlatformLimbPlacement());
    assert.ok(departing.offsetZ > parked.offsetZ, 'Departing planet should recede aft (+Z)');
    assert.ok(arriving.offsetZ < parked.offsetZ, 'Arriving planet should emerge from ahead (-Z)');
    assert.ok(departing.sphereRadius < parked.sphereRadius);
    assert.ok(arriving.sphereRadius < parked.sphereRadius);
  });

  it('scales vacuum directional sunlight intensity monotonically from Penguin World to Lava World', () => {
    const iPenguin = computeSpacePlatformSunLightIntensity(60);
    const iCapys = computeSpacePlatformSunLightIntensity(300);
    const iLava = computeSpacePlatformSunLightIntensity(600);
    assert.ok(iPenguin >= 1.3 && iPenguin < iCapys);
    assert.ok(iCapys < iLava && iLava <= 2.6);
  });
});
