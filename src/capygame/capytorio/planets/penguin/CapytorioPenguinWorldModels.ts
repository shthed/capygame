/**
 * Dedicated 3D procedural silhouettes for all 4 Penguin World & Endgame Capytorio structures.
 * Isolated inside the lazy `feature-capytorio-planet-penguin_world` Rollup chunk.
 *
 * All bounding boxes conform strictly to canonical Factorio 2.1.26 footprints
 * at `CAPYTORIO_TILE_SIZE = 2.5` m/tile:
 * - `cryogenic_plant` (`5x5` = `12.5m x 12.5m`)
 * - `fusion_reactor` (`6x6` = `15.0m x 15.0m`)
 * - `fusion_generator` (`3x5` = `7.5m x 12.5m`)
 * - `railgun_turret` (`3x5` = `7.5m x 12.5m`)
 */

import * as THREE from 'three';
import { CAPYTORIO_TILE_SIZE, type CapytorioMachineType } from '../../core/CapytorioData';
import type { CapytorioVariantBuildContext } from '../../render/CapytorioVariantModels';
import type { CapytorioPlanetModelRegistry } from '../CapytorioPlanetContracts';

const PENGUIN_WORLD_DEDICATED_VARIANTS = new Set<string>([
  'cryogenic_plant',
  'fusion_reactor',
  'fusion_generator',
  'railgun_turret',
]);

function addMesh(
  group: THREE.Group,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (rx !== 0 || ry !== 0 || rz !== 0) m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  group.add(m);
  return m;
}

function buildCryogenicPlantModel(ctx: CapytorioVariantBuildContext): THREE.Group {
  // 5x5 = 12.5m x 12.5m sub-zero cryo distillation tower & insulated fluoroketone manifold
  const g = new THREE.Group();
  const s = 5 * CAPYTORIO_TILE_SIZE; // 12.5m

  // Insulated frost-trimmed plinth
  addMesh(g, ctx.chamferedBox(s * 0.9, 0.55, s * 0.9), ctx.mats.steelDark, 0, 0.275, 0);
  addMesh(g, ctx.chamferedBox(s * 0.84, 0.25, s * 0.84), ctx.mats.ceramicWhite, 0, 0.65, 0);

  // Twin cryo-distillation columns with cyan frost rings
  const colGeo = ctx.getCachedGeo('penguin_world_cryo_col', () => new THREE.CylinderGeometry(1.45, 1.65, 4.4, 16));
  const ringGeo = ctx.getCachedGeo('penguin_world_cryo_ring', () => new THREE.TorusGeometry(1.62, 0.16, 10, 20));
  for (const sx of [-2.4, 2.4]) {
    addMesh(g, colGeo, ctx.mats.ceramicWhite, sx, 2.95, -1.3);
    addMesh(g, ringGeo, ctx.mats.cyanGlow, sx, 2.1, -1.3, Math.PI / 2, 0, 0);
    addMesh(g, ringGeo, ctx.mats.cyanGlow, sx, 3.8, -1.3, Math.PI / 2, 0, 0);
  }

  // Front horizontal fluoroketone condenser drum & glass sight chamber
  const drumGeo = ctx.getCachedGeo('penguin_world_cryo_drum', () => new THREE.CylinderGeometry(1.25, 1.25, 6.8, 16));
  addMesh(g, drumGeo, ctx.mats.steelLight, 0, 2.0, 2.5, 0, 0, Math.PI / 2);
  addMesh(g, ctx.chamferedBox(3.4, 2.2, 2.4), ctx.mats.labGlass, 0, 2.1, -1.3);
  addMesh(g, ctx.chamferedBox(1.8, 1.4, 1.4), ctx.mats.emeraldGlow, 0, 2.0, -1.3);

  // Overhead heat-exchanger pipe bridge
  addMesh(g, ctx.chamferedBox(6.2, 0.45, 0.7), ctx.mats.copper, 0, 5.1, -1.3);
  return g;
}

function buildFusionReactorModel(ctx: CapytorioVariantBuildContext): THREE.Group {
  // 6x6 = 15.0m x 15.0m stellarator magnetic plasma torus
  const g = new THREE.Group();
  const s = 6 * CAPYTORIO_TILE_SIZE; // 15.0m

  // Heavy radiation-shielded octagonal deck
  addMesh(g, ctx.chamferedBox(s * 0.9, 0.7, s * 0.9), ctx.mats.steelDark, 0, 0.35, 0);
  addMesh(g, ctx.chamferedBox(s * 0.8, 0.4, s * 0.8), ctx.mats.steelLight, 0, 0.9, 0);

  // Glowing plasma containment torus
  const torusGeo = ctx.getCachedGeo('penguin_world_fusion_torus', () => new THREE.TorusGeometry(3.8, 1.15, 14, 28));
  addMesh(g, torusGeo, ctx.mats.cyanGlow, 0, 2.9, 0, Math.PI / 2, 0, 0);

  // 8 Superconducting D-shaped magnetic field coils wrapping the torus
  const coilGeo = ctx.getCachedGeo('penguin_world_fusion_coil', () => new THREE.TorusGeometry(1.55, 0.32, 10, 18));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    addMesh(g, coilGeo, ctx.mats.copper, Math.cos(a) * 3.8, 2.9, Math.sin(a) * 3.8, 0, -a, 0);
  }

  // Central cryogenic injection spire & glowing plasma core beacon
  const coreGeo = ctx.getCachedGeo('penguin_world_fusion_core', () => new THREE.CylinderGeometry(1.5, 1.9, 5.4, 16));
  addMesh(g, coreGeo, ctx.mats.steelDark, 0, 3.4, 0);
  const orbGeo = ctx.getCachedGeo('penguin_world_fusion_orb', () => new THREE.SphereGeometry(1.15, 16, 12));
  addMesh(g, orbGeo, ctx.mats.cyanGlow, 0, 6.2, 0);

  // Corner fluoroketone & plasma manifolds
  for (const sx of [-4.6, 4.6]) {
    for (const sz of [-4.6, 4.6]) {
      addMesh(g, ctx.chamferedBox(1.8, 2.6, 1.8), ctx.mats.ceramicWhite, sx, 2.0, sz);
    }
  }
  return g;
}

function buildFusionGeneratorModel(ctx: CapytorioVariantBuildContext): THREE.Group {
  // 3x5 = 7.5m x 12.5m axial MHD plasma turbine
  const g = new THREE.Group();
  const w = 3 * CAPYTORIO_TILE_SIZE; // 7.5m
  const d = 5 * CAPYTORIO_TILE_SIZE; // 12.5m

  // Base chassis
  addMesh(g, ctx.chamferedBox(w * 0.88, 0.6, d * 0.9), ctx.mats.steelDark, 0, 0.3, 0);

  // Axial MHD plasma accelerator barrel
  const barrelGeo = ctx.getCachedGeo('penguin_world_fgen_barrel', () => new THREE.CylinderGeometry(1.65, 1.85, d * 0.72, 16));
  addMesh(g, barrelGeo, ctx.mats.steelLight, 0, 2.35, 0, Math.PI / 2, 0, 0);

  // 4 glowing plasma choke coils + copper stator rings along Z
  const ringGeo = ctx.getCachedGeo('penguin_world_fgen_ring', () => new THREE.TorusGeometry(1.92, 0.22, 10, 20));
  for (const z of [-3.3, -1.1, 1.1, 3.3]) {
    addMesh(g, ringGeo, ctx.mats.cyanGlow, 0, 2.35, z);
  }

  // Side high-voltage busbars & hot-fluoroketone radiator fins
  for (const sx of [-2.4, 2.4]) {
    addMesh(g, ctx.chamferedBox(0.75, 2.2, d * 0.66), ctx.mats.ceramicWhite, sx, 1.7, 0);
    addMesh(g, ctx.chamferedBox(0.3, 0.45, d * 0.62), ctx.mats.copper, sx, 3.0, 0);
  }
  return g;
}

function buildRailgunTurretModel(ctx: CapytorioVariantBuildContext): THREE.Group {
  // 3x5 = 7.5m x 12.5m electromagnetic railgun cannon
  const g = new THREE.Group();
  const w = 3 * CAPYTORIO_TILE_SIZE; // 7.5m
  const d = 5 * CAPYTORIO_TILE_SIZE; // 12.5m

  // Armored turntable mount & capacitor base
  addMesh(g, ctx.chamferedBox(w * 0.88, 0.65, d * 0.86), ctx.mats.steelDark, 0, 0.325, 0);
  const baseCyl = ctx.getCachedGeo('penguin_world_rg_turntable', () => new THREE.CylinderGeometry(2.5, 2.8, 0.85, 16));
  addMesh(g, baseCyl, ctx.mats.steelLight, 0, 1.05, 0.6);

  // Twin parallel electromagnetic accelerator rails extending forward (-Z)
  for (const sx of [-0.95, 0.95]) {
    addMesh(g, ctx.chamferedBox(0.65, 1.15, d * 0.78), ctx.mats.ceramicWhite, sx, 2.35, -0.5);
    addMesh(g, ctx.chamferedBox(0.22, 0.38, d * 0.74), ctx.mats.cyanGlow, sx * 0.58, 2.35, -0.5);
  }

  // Breech capacitor banks & recoil dampener housing
  addMesh(g, ctx.chamferedBox(3.4, 2.1, 3.0), ctx.mats.steelDark, 0, 2.35, 3.1);
  addMesh(g, ctx.chamferedBox(2.2, 0.5, 1.8), ctx.mats.hazardYellow, 0, 3.55, 3.1);
  return g;
}

const MAX_PENGUIN_COLONY = 48;
const _penguinDummy = new THREE.Object3D();

function hashPenguinTile(gx: number, gz: number): number {
  let h = (Math.imul(gx, 374761393) ^ Math.imul(gz, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function mergeSimpleGeos(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  const nonIndexed: THREE.BufferGeometry[] = [];
  for (let i = 0; i < parts.length; i++) {
    const src = parts[i];
    const g = src.index ? src.toNonIndexed() : src;
    if (g !== src) src.dispose();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const pos = g.getAttribute('position');
    if (pos) {
      totalVerts += pos.count;
      nonIndexed.push(g);
    } else {
      g.dispose();
    }
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  let offset = 0;
  for (let i = 0; i < nonIndexed.length; i++) {
    const pos = nonIndexed[i].getAttribute('position');
    const norm = nonIndexed[i].getAttribute('normal');
    for (let v = 0; v < pos.count; v++) {
      const dst = (offset + v) * 3;
      positions[dst] = pos.getX(v);
      positions[dst + 1] = pos.getY(v);
      positions[dst + 2] = pos.getZ(v);
      if (norm) {
        normals[dst] = norm.getX(v);
        normals[dst + 1] = norm.getY(v);
        normals[dst + 2] = norm.getZ(v);
      }
    }
    offset += pos.count;
    nonIndexed[i].dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return out;
}

/**
 * Zero-allocation instanced 3D tuxedo Penguin colony strictly bundled inside the lazy
 * `feature-capytorio-planet-penguin` chunk. Penguins spawn deterministically on dry snow/ice
 * tiles bordering ammonia shorelines, waddle/bob gently in place, and hop excitedly whenever
 * the Capybara walks nearby (purely visual, zero collision blocking).
 */
export function createPenguinWorldWildlifeController(): import('../CapytorioPlanetContracts').CapytorioSurfaceWildlifeController {
  const root = new THREE.Group();
  root.name = 'capytorio_penguin_world_colony';

  // 1. Tuxedo black back, head & angled side flippers
  const bodyTorso = new THREE.CapsuleGeometry(0.28, 0.42, 6, 10);
  bodyTorso.translate(0, 0.56, 0);
  const head = new THREE.SphereGeometry(0.22, 10, 8);
  head.translate(0, 1.02, 0.03);
  const flipperL = new THREE.BoxGeometry(0.08, 0.36, 0.16);
  flipperL.rotateZ(0.26);
  flipperL.translate(-0.32, 0.58, 0);
  const flipperR = new THREE.BoxGeometry(0.08, 0.36, 0.16);
  flipperR.rotateZ(-0.26);
  flipperR.translate(0.32, 0.58, 0);
  const tuxGeo = mergeSimpleGeos([bodyTorso, head, flipperL, flipperR]);

  // 2. Snowy white penguin belly & cheek patches
  const belly = new THREE.SphereGeometry(0.24, 10, 8);
  belly.scale(0.84, 1.25, 0.7);
  belly.translate(0, 0.55, 0.13);
  const bellyGeo = mergeSimpleGeos([belly]);

  // 3. Bright orange beak & webbed feet
  const beak = new THREE.ConeGeometry(0.07, 0.22, 6);
  beak.rotateX(Math.PI * 0.5);
  beak.translate(0, 1.0, 0.28);
  const footL = new THREE.BoxGeometry(0.14, 0.06, 0.22);
  footL.translate(-0.12, 0.03, 0.08);
  const footR = new THREE.BoxGeometry(0.14, 0.06, 0.22);
  footR.translate(0.12, 0.03, 0.08);
  const accentGeo = mergeSimpleGeos([beak, footL, footR]);

  const tuxMat = new THREE.MeshStandardMaterial({ color: 0x181c24, roughness: 0.55, metalness: 0.08 });
  const bellyMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65, metalness: 0.02 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.48, metalness: 0.05 });

  const tuxInst = new THREE.InstancedMesh(tuxGeo, tuxMat, MAX_PENGUIN_COLONY);
  const bellyInst = new THREE.InstancedMesh(bellyGeo, bellyMat, MAX_PENGUIN_COLONY);
  const accentInst = new THREE.InstancedMesh(accentGeo, accentMat, MAX_PENGUIN_COLONY);
  for (const inst of [tuxInst, bellyInst, accentInst]) {
    inst.frustumCulled = false;
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.count = 0;
    root.add(inst);
  }

  // Preallocated SoA buffers (zero per-frame heap allocations)
  const slotX = new Float32Array(MAX_PENGUIN_COLONY);
  const slotZ = new Float32Array(MAX_PENGUIN_COLONY);
  const slotYaw = new Float32Array(MAX_PENGUIN_COLONY);
  const slotPhase = new Float32Array(MAX_PENGUIN_COLONY);
  const slotScale = new Float32Array(MAX_PENGUIN_COLONY);
  let activeCount = 0;
  let lastAnchorGx = Number.NaN;
  let lastAnchorGz = Number.NaN;

  const rebuildColony = (
    anchorGx: number,
    anchorGz: number,
    isLiquidTile: (gx: number, gz: number) => boolean,
    worldOriginX: number,
    worldOriginZ: number,
    tileSize: number
  ) => {
    lastAnchorGx = anchorGx;
    lastAnchorGz = anchorGz;
    activeCount = 0;
    const radius = 34;

    // Pass 1: Prefer dry snow/ice shelves directly adjacent to ammonia shorelines
    for (let dz = -radius; dz <= radius && activeCount < MAX_PENGUIN_COLONY; dz += 2) {
      for (let dx = -radius; dx <= radius && activeCount < MAX_PENGUIN_COLONY; dx += 2) {
        const gx = anchorGx + dx;
        const gz = anchorGz + dz;
        if (Math.abs(gx) <= 4 && Math.abs(gz) <= 4) continue;
        if (isLiquidTile(gx, gz)) continue;
        const nearShore =
          isLiquidTile(gx + 2, gz) ||
          isLiquidTile(gx - 2, gz) ||
          isLiquidTile(gx, gz + 2) ||
          isLiquidTile(gx, gz - 2);
        if (!nearShore) continue;
        const h = hashPenguinTile(gx, gz);
        if (h > 0.22) continue;
        const idx = activeCount++;
        slotX[idx] = worldOriginX + (gx + (h * 3.7 - 0.4)) * tileSize;
        slotZ[idx] = worldOriginZ + (gz + (hashPenguinTile(gz, gx) - 0.5) * 0.7) * tileSize;
        slotYaw[idx] = hashPenguinTile(gx + 17, gz - 31) * Math.PI * 2;
        slotPhase[idx] = hashPenguinTile(gx - 11, gz + 23) * Math.PI * 2;
        slotScale[idx] = 0.85 + hashPenguinTile(gx + 5, gz + 7) * 0.32;
      }
    }

    // Pass 2: If far inland with few shorelines, scatter a small cozy waddling huddle on snow shelves
    if (activeCount < 10) {
      for (let dz = -24; dz <= 24 && activeCount < 16; dz += 4) {
        for (let dx = -24; dx <= 24 && activeCount < 16; dx += 4) {
          const gx = anchorGx + dx;
          const gz = anchorGz + dz;
          if (Math.abs(gx) <= 5 && Math.abs(gz) <= 5) continue;
          if (isLiquidTile(gx, gz)) continue;
          const h = hashPenguinTile(gx, gz);
          if (h > 0.16) continue;
          const idx = activeCount++;
          slotX[idx] = worldOriginX + gx * tileSize;
          slotZ[idx] = worldOriginZ + gz * tileSize;
          slotYaw[idx] = h * Math.PI * 2;
          slotPhase[idx] = hashPenguinTile(gz, gx) * Math.PI * 2;
          slotScale[idx] = 0.88 + hashPenguinTile(gx + 3, gz + 9) * 0.28;
        }
      }
    }

    tuxInst.count = activeCount;
    bellyInst.count = activeCount;
    accentInst.count = activeCount;
  };

  return {
    planetId: 'penguin_world',
    root,
    sync(
      timeSec,
      visible,
      anchorGx,
      anchorGz,
      heroWorldX,
      heroWorldZ,
      isLiquidTile,
      worldOriginX,
      worldOriginZ,
      tileSize
    ) {
      root.visible = visible;
      if (!visible) return;
      if (
        !Number.isFinite(lastAnchorGx) ||
        Math.abs(anchorGx - lastAnchorGx) >= 10 ||
        Math.abs(anchorGz - lastAnchorGz) >= 10
      ) {
        rebuildColony(anchorGx, anchorGz, isLiquidTile, worldOriginX, worldOriginZ, tileSize);
      }
      for (let i = 0; i < activeCount; i++) {
        const px = slotX[i];
        const pz = slotZ[i];
        const phase = slotPhase[i];
        const sc = slotScale[i];
        const dx = heroWorldX - px;
        const dz = heroWorldZ - pz;
        const distSq = dx * dx + dz * dz;
        const excited = distSq < 100; // Within 10m of Capybara hero -> playful excited hop!
        const waddleFreq = excited ? 9.5 : 3.2;
        const waddleRoll = Math.sin(timeSec * waddleFreq + phase) * (excited ? 0.24 : 0.12);
        const hopY = excited
          ? Math.abs(Math.sin(timeSec * 7.2 + phase)) * 0.42
          : Math.abs(Math.sin(timeSec * 3.2 + phase)) * 0.05;
        const yaw = excited ? Math.atan2(dx, dz) : slotYaw[i] + Math.sin(timeSec * 0.45 + phase) * 0.22;

        _penguinDummy.position.set(px, hopY, pz);
        _penguinDummy.rotation.set(0, yaw, waddleRoll);
        _penguinDummy.scale.set(sc, sc, sc);
        _penguinDummy.updateMatrix();
        tuxInst.setMatrixAt(i, _penguinDummy.matrix);
        bellyInst.setMatrixAt(i, _penguinDummy.matrix);
        accentInst.setMatrixAt(i, _penguinDummy.matrix);
      }
      if (activeCount > 0) {
        tuxInst.instanceMatrix.needsUpdate = true;
        bellyInst.instanceMatrix.needsUpdate = true;
        accentInst.instanceMatrix.needsUpdate = true;
      }
    },
    getVisibleCount() {
      return activeCount;
    },
    dispose() {
      tuxInst.dispose();
      bellyInst.dispose();
      accentInst.dispose();
      tuxGeo.dispose();
      bellyGeo.dispose();
      accentGeo.dispose();
      tuxMat.dispose();
      bellyMat.dispose();
      accentMat.dispose();
    },
  };
}

export function createPenguinWorldModelRegistry(): CapytorioPlanetModelRegistry {
  return {
    hasDedicatedModel(variantItemId: string): boolean {
      return PENGUIN_WORLD_DEDICATED_VARIANTS.has(variantItemId);
    },
    skipsDefaultPlinth(variantItemId: string): boolean {
      return PENGUIN_WORLD_DEDICATED_VARIANTS.has(variantItemId);
    },
    buildVariantModel(
      variantItemId: string,
      ctx: CapytorioVariantBuildContext,
      _baseType: CapytorioMachineType
    ): THREE.Group | null {
      switch (variantItemId) {
        case 'cryogenic_plant':
          return buildCryogenicPlantModel(ctx);
        case 'fusion_reactor':
          return buildFusionReactorModel(ctx);
        case 'fusion_generator':
          return buildFusionGeneratorModel(ctx);
        case 'railgun_turret':
          return buildRailgunTurretModel(ctx);
        default:
          return null;
      }
    },
    createSurfaceWildlifeController() {
      return createPenguinWorldWildlifeController();
    },
  };
}
