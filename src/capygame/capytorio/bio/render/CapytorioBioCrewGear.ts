/**
 * Shared procedural 3D accessories & Penguin World tuxedo silhouettes for Living Bio-World crews
 * (belts, workshops, and miners). Zero per-frame allocations; all geometries are built once per renderer
 * and disposed cleanly by their owning renderer.
 */

import * as THREE from 'three';

export type BioPlanetAccessoryKind = 'lava' | 'swamp' | 'zappy';

export function resolveBioPlanetAccessoryKind(
  surfaceId: string | null | undefined
): BioPlanetAccessoryKind | null {
  if (surfaceId === 'lava_world') return 'lava';
  if (surfaceId === 'swamp_world') return 'swamp';
  if (surfaceId === 'zappy_world') return 'zappy';
  return null;
}

function mergeGearParts(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIndices = 0;
  for (let i = 0; i < geos.length; i++) {
    const pos = geos[i].getAttribute('position');
    if (!pos) continue;
    totalVerts += pos.count;
    totalIndices += geos[i].index ? geos[i].index!.count : pos.count;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const indices = new Uint32Array(totalIndices);
  let vOff = 0;
  let iOff = 0;
  for (let i = 0; i < geos.length; i++) {
    const g = geos[i];
    const pos = g.getAttribute('position');
    if (!pos) {
      g.dispose();
      continue;
    }
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const norm = g.getAttribute('normal');
    for (let v = 0; v < pos.count; v++) {
      const d = (vOff + v) * 3;
      positions[d] = pos.getX(v);
      positions[d + 1] = pos.getY(v);
      positions[d + 2] = pos.getZ(v);
      normals[d] = norm ? norm.getX(v) : 0;
      normals[d + 1] = norm ? norm.getY(v) : 1;
      normals[d + 2] = norm ? norm.getZ(v) : 0;
    }
    if (g.index) {
      const idxArr = g.index.array;
      for (let k = 0; k < idxArr.length; k++) {
        indices[iOff++] = (idxArr[k] as number) + vOff;
      }
    } else {
      for (let v = 0; v < pos.count; v++) {
        indices[iOff++] = vOff + v;
      }
    }
    vOff += pos.count;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  return merged;
}

/** Crisp triangular bright-orange penguin beak pointing forward along +Z. */
export function buildPenguinBeakGeometry(): THREE.BufferGeometry {
  const cone = new THREE.ConeGeometry(0.115, 0.34, 4);
  cone.rotateX(Math.PI * 0.5);
  cone.rotateZ(Math.PI * 0.25);
  cone.scale(1.12, 0.72, 1.0);
  cone.translate(0, 0, 0.06);
  return cone;
}

/** Rounded tuxedo penguin head (no canine muzzle) for Penguin World miner/leashed crews. */
export function buildPenguinHeadGeometry(): THREE.BufferGeometry {
  const head = new THREE.SphereGeometry(0.36, 10, 8);
  head.scale(0.94, 0.98, 0.92);
  return head;
}

/** Paired glossy eyes + angled side tuxedo flippers in head/torso-local space for Penguin miners. */
export function buildPenguinDarkFeaturesGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const eye = new THREE.SphereGeometry(0.056, 6, 5);
    eye.translate(side * 0.16, 0.07, 0.26);
    parts.push(eye);
    // Angled side tuxedo flippers below the neck
    const flipper = new THREE.CapsuleGeometry(0.078, 0.32, 4, 6);
    flipper.scale(0.45, 1.15, 0.88);
    flipper.rotateZ(side * 0.48);
    flipper.translate(side * 0.42, -0.34, -0.06);
    parts.push(flipper);
  }
  return mergeGearParts(parts);
}

/**
 * Planet-specific headwear accessory seated atop a Bio crew head (local origin = head center):
 * - `lava`: Brass volcanic heat-shield miner helm + front visor bar
 * - `swamp`: Mossy marsh lily-pad crown + central lotus bud
 * - `zappy`: Copper Tesla coil lightning-rod cap + spiked antenna tip
 */
export function buildPlanetCrewAccessoryGeometry(
  kind: BioPlanetAccessoryKind
): THREE.BufferGeometry {
  if (kind === 'lava') {
    const dome = new THREE.SphereGeometry(0.28, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.55);
    dome.translate(0, 0.10, 0);
    const brim = new THREE.CylinderGeometry(0.33, 0.34, 0.05, 10);
    brim.translate(0, 0.12, 0.02);
    const visor = new THREE.BoxGeometry(0.32, 0.10, 0.10);
    visor.translate(0, 0.06, 0.26);
    const ridge = new THREE.BoxGeometry(0.08, 0.08, 0.42);
    ridge.translate(0, 0.34, 0);
    return mergeGearParts([dome, brim, visor, ridge]);
  }
  if (kind === 'swamp') {
    const pad = new THREE.CylinderGeometry(0.38, 0.34, 0.06, 10);
    pad.rotateX(-0.08);
    pad.translate(0, 0.24, -0.02);
    const bud = new THREE.ConeGeometry(0.11, 0.22, 6);
    bud.translate(0.04, 0.36, 0.04);
    const leafL = new THREE.SphereGeometry(0.14, 7, 5);
    leafL.scale(1.3, 0.45, 0.9);
    leafL.translate(-0.22, 0.25, 0.08);
    return mergeGearParts([pad, bud, leafL]);
  }
  // 'zappy': Copper lightning-rod cap + dual coil rings + top capture orb
  const cap = new THREE.SphereGeometry(0.26, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.52);
  cap.translate(0, 0.11, 0);
  const rod = new THREE.CylinderGeometry(0.03, 0.045, 0.44, 6);
  rod.translate(0, 0.46, 0);
  const coilA = new THREE.TorusGeometry(0.11, 0.026, 5, 10);
  coilA.rotateX(Math.PI * 0.5);
  coilA.translate(0, 0.42, 0);
  const coilB = new THREE.TorusGeometry(0.085, 0.024, 5, 10);
  coilB.rotateX(Math.PI * 0.5);
  coilB.translate(0, 0.54, 0);
  const orb = new THREE.SphereGeometry(0.08, 7, 5);
  orb.translate(0, 0.70, 0);
  return mergeGearParts([cap, rod, coilA, coilB, orb]);
}

export function createPlanetCrewAccessoryMaterial(
  kind: BioPlanetAccessoryKind
): THREE.MeshStandardMaterial {
  if (kind === 'lava') {
    return new THREE.MeshStandardMaterial({
      color: 0xd97706,
      emissive: 0x9a3412,
      emissiveIntensity: 0.32,
      roughness: 0.34,
      metalness: 0.72,
    });
  }
  if (kind === 'swamp') {
    return new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      emissive: 0x15803d,
      emissiveIntensity: 0.28,
      roughness: 0.62,
      metalness: 0.06,
    });
  }
  return new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.48,
    roughness: 0.28,
    metalness: 0.76,
  });
}
