import * as THREE from 'three';
import {
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
} from '../CapytorioData';
import type { CapytorioFactoryEngine } from '../CapytorioFactoryEngine';
import {
  ELEVATED_RAIL_HEIGHT_M,
  RAIL_DIR16_YAW,
  capytorioDirToRailDir16,
  type RailSignalState,
} from './CapytorioRailNetwork';

const MAX_RAIL_INSTANCES = 4096;
const MAX_SUPPORT_INSTANCES = 512;
const MAX_SIGNAL_INSTANCES = 512;
const MAX_PREVIEW_INSTANCES = 512;
const MAX_PREVIEW_SUPPORT_INSTANCES = 128;
const MAX_GHOST_RAIL_INSTANCES = 2048;
const MAX_GHOST_SUPPORT_INSTANCES = 256;
const MAX_TRAIN_CAR_INSTANCES = 256;
const MAX_VEHICLE_INSTANCES = 64;
const MAX_SPIDER_LEG_SEGMENTS = MAX_VEHICLE_INSTANCES * 16; // 8 legs * 2 segments

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _scale = new THREE.Vector3(1, 1, 1);
const _color = new THREE.Color();
const _legStart = new THREE.Vector3();
const _legKnee = new THREE.Vector3();
const _legEnd = new THREE.Vector3();
const _legDir = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);

const SIGNAL_HEX: Readonly<Record<RailSignalState, number>> = {
  green: 0x22c55e,
  yellow: 0xfacc15,
  red: 0xef4444,
  blue: 0x38bdf8,
};

const SPIDER_HIP_ANGLES = new Float32Array([
  -0.55, -1.15, -1.95, -2.55,
  0.55, 1.15, 1.95, 2.55,
]);

/**
 * Builds a single BufferGeometry containing 3 wooden railway sleepers spaced evenly across
 * one tile along Z so both real tracks and translucent ghost tracks read unmistakably as rails.
 */
function createMultiSleeperGeometry(): THREE.BufferGeometry {
  const offsets = [-0.82, 0, 0.82];
  const base = new THREE.BoxGeometry(2.18, 0.1, 0.34);
  const basePos = base.getAttribute('position');
  const baseNorm = base.getAttribute('normal');
  const baseIdx = base.getIndex();

  const vertPerBox = basePos.count;
  const idxPerBox = baseIdx ? baseIdx.count : vertPerBox;
  const positions = new Float32Array(vertPerBox * offsets.length * 3);
  const normals = new Float32Array(vertPerBox * offsets.length * 3);
  const indices = new Uint16Array(idxPerBox * offsets.length);

  for (let bi = 0; bi < offsets.length; bi++) {
    const zOff = offsets[bi];
    const vBase = bi * vertPerBox;
    for (let vi = 0; vi < vertPerBox; vi++) {
      const dst = (vBase + vi) * 3;
      positions[dst] = basePos.getX(vi);
      positions[dst + 1] = basePos.getY(vi);
      positions[dst + 2] = basePos.getZ(vi) + zOff;
      normals[dst] = baseNorm.getX(vi);
      normals[dst + 1] = baseNorm.getY(vi);
      normals[dst + 2] = baseNorm.getZ(vi);
    }
    const iBase = bi * idxPerBox;
    for (let ii = 0; ii < idxPerBox; ii++) {
      indices[iBase + ii] = vBase + (baseIdx ? baseIdx.getX(ii) : ii);
    }
  }
  base.dispose();

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  return merged;
}

export class CapytorioRailRenderer {
  public readonly root = new THREE.Group();

  private readonly tieMesh: THREE.InstancedMesh;
  private readonly steelLeftMesh: THREE.InstancedMesh;
  private readonly steelRightMesh: THREE.InstancedMesh;
  private readonly viaductDeckMesh: THREE.InstancedMesh;
  private readonly supportPierMesh: THREE.InstancedMesh;
  private readonly supportCapMesh: THREE.InstancedMesh;
  private readonly signalPostMesh: THREE.InstancedMesh;
  private readonly signalLampMesh: THREE.InstancedMesh;

  private readonly previewTieMesh: THREE.InstancedMesh;
  private readonly previewSteelLeftMesh: THREE.InstancedMesh;
  private readonly previewSteelRightMesh: THREE.InstancedMesh;
  private readonly previewDeckMesh: THREE.InstancedMesh;
  private readonly previewSupportMesh: THREE.InstancedMesh;

  private readonly ghostTieMesh: THREE.InstancedMesh;
  private readonly ghostSteelLeftMesh: THREE.InstancedMesh;
  private readonly ghostSteelRightMesh: THREE.InstancedMesh;
  private readonly ghostDeckMesh: THREE.InstancedMesh;
  private readonly ghostSupportMesh: THREE.InstancedMesh;

  private readonly locoMesh: THREE.InstancedMesh;
  private readonly cargoWagonMesh: THREE.InstancedMesh;
  private readonly fluidWagonMesh: THREE.InstancedMesh;

  private readonly carMesh: THREE.InstancedMesh;
  private readonly tankHullMesh: THREE.InstancedMesh;
  private readonly tankTurretMesh: THREE.InstancedMesh;
  private readonly spiderBodyMesh: THREE.InstancedMesh;
  private readonly spiderLegMesh: THREE.InstancedMesh;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private lastTopologyRev = -1;
  private lastGhostRev = -1;

  constructor() {
    this.root.name = 'CapytorioRailRenderer';
    // Align rail renderer local grid space directly with Capytorio Island world origin!
    this.root.position.set(CAPYTORIO_WORLD_ORIGIN_X, 0, CAPYTORIO_WORLD_ORIGIN_Z);

    const tieGeo = createMultiSleeperGeometry();
    const steelGeo = new THREE.BoxGeometry(0.16, 0.14, 2.58);
    const deckGeo = new THREE.BoxGeometry(2.7, 0.38, 2.62);
    const pierGeo = new THREE.BoxGeometry(1.45, ELEVATED_RAIL_HEIGHT_M, 1.45);
    const capGeo = new THREE.BoxGeometry(3.2, 0.48, 1.85);
    const postGeo = new THREE.CylinderGeometry(0.12, 0.16, 1.4, 8);
    const lampGeo = new THREE.SphereGeometry(0.24, 10, 8);

    const locoGeo = new THREE.BoxGeometry(1.95, 1.85, 4.65);
    const cargoGeo = new THREE.BoxGeometry(1.9, 1.55, 4.55);
    const fluidGeo = new THREE.CylinderGeometry(0.88, 0.88, 4.35, 14);
    fluidGeo.rotateX(Math.PI / 2);

    const carGeo = new THREE.BoxGeometry(1.95, 1.05, 3.15);
    const tankHullGeo = new THREE.BoxGeometry(2.65, 1.15, 4.1);
    const tankTurretGeo = new THREE.BoxGeometry(1.45, 0.68, 2.15);
    const spiderBodyGeo = new THREE.SphereGeometry(1.45, 14, 10);
    const spiderLegGeo = new THREE.CylinderGeometry(0.11, 0.08, 1.0, 6);

    this.geometries.push(
      tieGeo,
      steelGeo,
      deckGeo,
      pierGeo,
      capGeo,
      postGeo,
      lampGeo,
      locoGeo,
      cargoGeo,
      fluidGeo,
      carGeo,
      tankHullGeo,
      tankTurretGeo,
      spiderBodyGeo,
      spiderLegGeo
    );

    const tieMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.9, metalness: 0.08 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xdbe4ef, roughness: 0.3, metalness: 0.86 });
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x7a828e, roughness: 0.85, metalness: 0.12 });
    const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6, metalness: 0.5 });
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 0.9,
      roughness: 0.25,
    });
    const previewTieMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    const previewSteelMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    const previewDeckMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    const ghostTieMat = new THREE.MeshBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    const ghostSteelMat = new THREE.MeshBasicMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    const ghostDeckMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    const locoMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.42, metalness: 0.55 });
    const cargoMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.5, metalness: 0.45 });
    const fluidMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.3, metalness: 0.65 });
    const carMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.42, metalness: 0.5 });
    const tankMat = new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.62, metalness: 0.45 });
    const spiderMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.38, metalness: 0.62 });
    const legMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.45, metalness: 0.72 });

    this.materials.push(
      tieMat,
      steelMat,
      concreteMat,
      postMat,
      lampMat,
      previewTieMat,
      previewSteelMat,
      previewDeckMat,
      ghostTieMat,
      ghostSteelMat,
      ghostDeckMat,
      locoMat,
      cargoMat,
      fluidMat,
      carMat,
      tankMat,
      spiderMat,
      legMat
    );

    this.tieMesh = this.makeInstanced(tieGeo, tieMat, MAX_RAIL_INSTANCES, false, true);
    this.steelLeftMesh = this.makeInstanced(steelGeo, steelMat, MAX_RAIL_INSTANCES, true, true);
    this.steelRightMesh = this.makeInstanced(steelGeo, steelMat, MAX_RAIL_INSTANCES, true, true);
    this.viaductDeckMesh = this.makeInstanced(deckGeo, concreteMat, MAX_RAIL_INSTANCES, true, true);
    this.supportPierMesh = this.makeInstanced(pierGeo, concreteMat, MAX_SUPPORT_INSTANCES, true, true);
    this.supportCapMesh = this.makeInstanced(capGeo, concreteMat, MAX_SUPPORT_INSTANCES, true, true);
    this.signalPostMesh = this.makeInstanced(postGeo, postMat, MAX_SIGNAL_INSTANCES, true, true);
    this.signalLampMesh = this.makeInstanced(lampGeo, lampMat, MAX_SIGNAL_INSTANCES, false, false);

    this.previewTieMesh = this.makeInstanced(tieGeo, previewTieMat, MAX_PREVIEW_INSTANCES, false, false);
    this.previewSteelLeftMesh = this.makeInstanced(
      steelGeo,
      previewSteelMat,
      MAX_PREVIEW_INSTANCES,
      false,
      false
    );
    this.previewSteelRightMesh = this.makeInstanced(
      steelGeo,
      previewSteelMat,
      MAX_PREVIEW_INSTANCES,
      false,
      false
    );
    this.previewDeckMesh = this.makeInstanced(deckGeo, previewDeckMat, MAX_PREVIEW_INSTANCES, false, false);
    this.previewSupportMesh = this.makeInstanced(
      pierGeo,
      previewDeckMat,
      MAX_PREVIEW_SUPPORT_INSTANCES,
      false,
      false
    );

    this.ghostTieMesh = this.makeInstanced(tieGeo, ghostTieMat, MAX_GHOST_RAIL_INSTANCES, false, false);
    this.ghostSteelLeftMesh = this.makeInstanced(
      steelGeo,
      ghostSteelMat,
      MAX_GHOST_RAIL_INSTANCES,
      false,
      false
    );
    this.ghostSteelRightMesh = this.makeInstanced(
      steelGeo,
      ghostSteelMat,
      MAX_GHOST_RAIL_INSTANCES,
      false,
      false
    );
    this.ghostDeckMesh = this.makeInstanced(deckGeo, ghostDeckMat, MAX_GHOST_RAIL_INSTANCES, false, false);
    this.ghostSupportMesh = this.makeInstanced(
      pierGeo,
      ghostDeckMat,
      MAX_GHOST_SUPPORT_INSTANCES,
      false,
      false
    );

    this.locoMesh = this.makeInstanced(locoGeo, locoMat, MAX_TRAIN_CAR_INSTANCES, true, true);
    this.cargoWagonMesh = this.makeInstanced(cargoGeo, cargoMat, MAX_TRAIN_CAR_INSTANCES, true, true);
    this.fluidWagonMesh = this.makeInstanced(fluidGeo, fluidMat, MAX_TRAIN_CAR_INSTANCES, true, true);

    this.carMesh = this.makeInstanced(carGeo, carMat, MAX_VEHICLE_INSTANCES, true, true);
    this.tankHullMesh = this.makeInstanced(tankHullGeo, tankMat, MAX_VEHICLE_INSTANCES, true, true);
    this.tankTurretMesh = this.makeInstanced(tankTurretGeo, tankMat, MAX_VEHICLE_INSTANCES, true, true);
    this.spiderBodyMesh = this.makeInstanced(spiderBodyGeo, spiderMat, MAX_VEHICLE_INSTANCES, true, true);
    this.spiderLegMesh = this.makeInstanced(spiderLegGeo, legMat, MAX_SPIDER_LEG_SEGMENTS, true, false);
  }

  private makeInstanced(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    maxCount: number,
    castShadow: boolean,
    receiveShadow: boolean
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, maxCount);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    this.root.add(mesh);
    return mesh;
  }

  public sync(
    engine: CapytorioFactoryEngine,
    camX: number,
    camZ: number,
    maxDist = 360
  ): void {
    const rn = engine.railNetwork;
    const camLocalX = camX - CAPYTORIO_WORLD_ORIGIN_X;
    const camLocalZ = camZ - CAPYTORIO_WORLD_ORIGIN_Z;
    const maxDistSq = maxDist * maxDist;

    // 1. Rebuild static rail tracks, elevated decks & supports when topology changes
    if (rn.topologyRevision !== this.lastTopologyRev) {
      this.lastTopologyRev = rn.topologyRevision;
      let railCount = 0;
      let deckCount = 0;

      for (const node of rn.rails.values()) {
        if (railCount >= MAX_RAIL_INSTANCES) break;
        const wx = node.gx * CAPYTORIO_TILE_SIZE;
        const wz = node.gz * CAPYTORIO_TILE_SIZE;
        const wy = node.isRamp
          ? node.rampElevation01 * ELEVATED_RAIL_HEIGHT_M
          : node.layer === 'elevated'
            ? ELEVATED_RAIL_HEIGHT_M
            : 0;
        const yaw = RAIL_DIR16_YAW[node.dir16];
        const pitch = node.isRamp ? (node.rampSlopeSign ?? 1) * 0.24 : 0;
        const zStretch = node.dir16 % 4 !== 0 ? 1.38 : 1.04;

        _euler.set(pitch, yaw, 0, 'YXZ');
        _quat.setFromEuler(_euler);

        // 3 wooden sleepers across tile
        _scale.set(1, 1, zStretch);
        _pos.set(wx, wy + 0.09, wz);
        _mat4.compose(_pos, _quat, _scale);
        this.tieMesh.setMatrixAt(railCount, _mat4);

        // Twin steel rails (+/- 0.78m perpendicular to track yaw)
        const perpX = Math.cos(yaw) * 0.78;
        const perpZ = -Math.sin(yaw) * 0.78;
        _pos.set(wx - perpX, wy + 0.17, wz - perpZ);
        _mat4.compose(_pos, _quat, _scale);
        this.steelLeftMesh.setMatrixAt(railCount, _mat4);

        _pos.set(wx + perpX, wy + 0.17, wz + perpZ);
        _mat4.compose(_pos, _quat, _scale);
        this.steelRightMesh.setMatrixAt(railCount, _mat4);

        if ((node.layer === 'elevated' || node.isRamp) && deckCount < MAX_RAIL_INSTANCES) {
          _pos.set(wx, wy - 0.16, wz);
          _mat4.compose(_pos, _quat, _scale);
          this.viaductDeckMesh.setMatrixAt(deckCount, _mat4);
          deckCount++;
        }
        railCount++;
      }

      this.tieMesh.count = railCount;
      this.steelLeftMesh.count = railCount;
      this.steelRightMesh.count = railCount;
      this.viaductDeckMesh.count = deckCount;
      this.tieMesh.instanceMatrix.needsUpdate = true;
      this.steelLeftMesh.instanceMatrix.needsUpdate = true;
      this.steelRightMesh.instanceMatrix.needsUpdate = true;
      this.viaductDeckMesh.instanceMatrix.needsUpdate = true;

      // Viaduct concrete supports
      let supCount = 0;
      _quat.identity();
      _scale.set(1, 1, 1);
      for (const sup of rn.supports.values()) {
        if (supCount >= MAX_SUPPORT_INSTANCES) break;
        const wx = sup.gx * CAPYTORIO_TILE_SIZE;
        const wz = sup.gz * CAPYTORIO_TILE_SIZE;
        _pos.set(wx, ELEVATED_RAIL_HEIGHT_M * 0.5, wz);
        _mat4.compose(_pos, _quat, _scale);
        this.supportPierMesh.setMatrixAt(supCount, _mat4);

        _pos.set(wx, ELEVATED_RAIL_HEIGHT_M - 0.32, wz);
        _mat4.compose(_pos, _quat, _scale);
        this.supportCapMesh.setMatrixAt(supCount, _mat4);
        supCount++;
      }
      this.supportPierMesh.count = supCount;
      this.supportCapMesh.count = supCount;
      this.supportPierMesh.instanceMatrix.needsUpdate = true;
      this.supportCapMesh.instanceMatrix.needsUpdate = true;
    }

    // 2. Live Block & Chain Signal Lamps (updated dynamically every frame)
    let sigCount = 0;
    _quat.identity();
    _scale.set(1, 1, 1);
    for (const sig of rn.signals.values()) {
      if (sigCount >= MAX_SIGNAL_INSTANCES) break;
      const wx = sig.gx * CAPYTORIO_TILE_SIZE;
      const wz = sig.gz * CAPYTORIO_TILE_SIZE;
      const dx = wx - camLocalX;
      const dz = wz - camLocalZ;
      if (dx * dx + dz * dz > maxDistSq) continue;
      const wy = sig.layer === 'elevated' ? ELEVATED_RAIL_HEIGHT_M : 0;

      _pos.set(wx, wy + 0.72, wz);
      _mat4.compose(_pos, _quat, _scale);
      this.signalPostMesh.setMatrixAt(sigCount, _mat4);

      _pos.set(wx, wy + 1.56, wz);
      _mat4.compose(_pos, _quat, _scale);
      this.signalLampMesh.setMatrixAt(sigCount, _mat4);
      _color.setHex(SIGNAL_HEX[sig.state] ?? 0x22c55e);
      this.signalLampMesh.setColorAt(sigCount, _color);
      sigCount++;
    }
    this.signalPostMesh.count = sigCount;
    this.signalLampMesh.count = sigCount;
    this.signalPostMesh.instanceMatrix.needsUpdate = true;
    this.signalLampMesh.instanceMatrix.needsUpdate = true;
    if (this.signalLampMesh.instanceColor) this.signalLampMesh.instanceColor.needsUpdate = true;

    // 2.5 Persistent Committed Rail Ghosts (rebuilt only when ghostRevision changes)
    if (rn.ghostRevision !== this.lastGhostRev) {
      this.lastGhostRev = rn.ghostRevision;
      let ghostCount = 0;
      let ghostDeckCount = 0;
      for (const seg of rn.ghostRails.values()) {
        if (ghostCount >= MAX_GHOST_RAIL_INSTANCES) break;
        const wx = seg.gx * CAPYTORIO_TILE_SIZE;
        const wz = seg.gz * CAPYTORIO_TILE_SIZE;
        const wy = seg.isRamp
          ? seg.rampElevation01 * ELEVATED_RAIL_HEIGHT_M
          : seg.layer === 'elevated'
            ? ELEVATED_RAIL_HEIGHT_M
            : 0;
        const yaw = RAIL_DIR16_YAW[seg.dir16];
        const pitch = seg.isRamp ? (seg.rampSlopeSign ?? 1) * 0.24 : 0;
        const zStretch = seg.dir16 % 4 !== 0 ? 1.38 : 1.04;
        _euler.set(pitch, yaw, 0, 'YXZ');
        _quat.setFromEuler(_euler);
        _scale.set(1, 1, zStretch);

        _pos.set(wx, wy + 0.11, wz);
        _mat4.compose(_pos, _quat, _scale);
        this.ghostTieMesh.setMatrixAt(ghostCount, _mat4);

        const perpX = Math.cos(yaw) * 0.78;
        const perpZ = -Math.sin(yaw) * 0.78;
        _pos.set(wx - perpX, wy + 0.19, wz - perpZ);
        _mat4.compose(_pos, _quat, _scale);
        this.ghostSteelLeftMesh.setMatrixAt(ghostCount, _mat4);

        _pos.set(wx + perpX, wy + 0.19, wz + perpZ);
        _mat4.compose(_pos, _quat, _scale);
        this.ghostSteelRightMesh.setMatrixAt(ghostCount, _mat4);

        if ((seg.layer === 'elevated' || seg.isRamp) && ghostDeckCount < MAX_GHOST_RAIL_INSTANCES) {
          _pos.set(wx, wy - 0.14, wz);
          _mat4.compose(_pos, _quat, _scale);
          this.ghostDeckMesh.setMatrixAt(ghostDeckCount++, _mat4);
        }
        ghostCount++;
      }
      this.ghostTieMesh.count = ghostCount;
      this.ghostSteelLeftMesh.count = ghostCount;
      this.ghostSteelRightMesh.count = ghostCount;
      this.ghostDeckMesh.count = ghostDeckCount;
      this.ghostTieMesh.instanceMatrix.needsUpdate = true;
      this.ghostSteelLeftMesh.instanceMatrix.needsUpdate = true;
      this.ghostSteelRightMesh.instanceMatrix.needsUpdate = true;
      this.ghostDeckMesh.instanceMatrix.needsUpdate = true;

      let ghostSupCount = 0;
      _quat.identity();
      _scale.set(1, 1, 1);
      for (const sup of rn.ghostSupports.values()) {
        if (ghostSupCount >= MAX_GHOST_SUPPORT_INSTANCES) break;
        const wx = sup.gx * CAPYTORIO_TILE_SIZE;
        const wz = sup.gz * CAPYTORIO_TILE_SIZE;
        _pos.set(wx, ELEVATED_RAIL_HEIGHT_M * 0.5, wz);
        _mat4.compose(_pos, _quat, _scale);
        this.ghostSupportMesh.setMatrixAt(ghostSupCount++, _mat4);
      }
      this.ghostSupportMesh.count = ghostSupCount;
      this.ghostSupportMesh.instanceMatrix.needsUpdate = true;
    }

    // 3. Live Rail Ghost Preview (dragged curved path OR single hover ghost when Rail tool equipped)
    let prevCount = 0;
    let prevDeckCount = 0;
    let prevSupCount = 0;
    const plan = rn.activeSmartRailPreview;

    if (plan) {
      const previewHex = !plan.valid
        ? 0xef4444
        : plan.isGhostPlan
          ? plan.affordable === false
            ? 0xf59e0b
            : 0x60a5fa
          : 0x38bdf8;
      _color.setHex(previewHex);

      if (plan.segments.length > 0) {
        for (let i = 0; i < plan.segments.length && prevCount < MAX_PREVIEW_INSTANCES; i++) {
          const seg = plan.segments[i];
          const wx = seg.gx * CAPYTORIO_TILE_SIZE;
          const wz = seg.gz * CAPYTORIO_TILE_SIZE;
          const wy = seg.isRamp
            ? seg.rampElevation01 * ELEVATED_RAIL_HEIGHT_M
            : seg.layer === 'elevated'
              ? ELEVATED_RAIL_HEIGHT_M
              : 0;
          const yaw = RAIL_DIR16_YAW[seg.dir16];
          const pitch = seg.isRamp ? (seg.rampSlopeSign ?? 1) * 0.24 : 0;
          const zStretch = seg.dir16 % 4 !== 0 ? 1.38 : 1.04;
          _euler.set(pitch, yaw, 0, 'YXZ');
          _quat.setFromEuler(_euler);
          _scale.set(1, 1, zStretch);

          _pos.set(wx, wy + 0.13, wz);
          _mat4.compose(_pos, _quat, _scale);
          this.previewTieMesh.setMatrixAt(prevCount, _mat4);
          this.previewTieMesh.setColorAt(prevCount, _color);

          const perpX = Math.cos(yaw) * 0.78;
          const perpZ = -Math.sin(yaw) * 0.78;
          _pos.set(wx - perpX, wy + 0.21, wz - perpZ);
          _mat4.compose(_pos, _quat, _scale);
          this.previewSteelLeftMesh.setMatrixAt(prevCount, _mat4);
          this.previewSteelLeftMesh.setColorAt(prevCount, _color);

          _pos.set(wx + perpX, wy + 0.21, wz + perpZ);
          _mat4.compose(_pos, _quat, _scale);
          this.previewSteelRightMesh.setMatrixAt(prevCount, _mat4);
          this.previewSteelRightMesh.setColorAt(prevCount, _color);

          if ((seg.layer === 'elevated' || seg.isRamp) && prevDeckCount < MAX_PREVIEW_INSTANCES) {
            _pos.set(wx, wy - 0.14, wz);
            _mat4.compose(_pos, _quat, _scale);
            this.previewDeckMesh.setMatrixAt(prevDeckCount, _mat4);
            this.previewDeckMesh.setColorAt(prevDeckCount, _color);
            prevDeckCount++;
          }
          prevCount++;
        }

        _quat.identity();
        _scale.set(1, 1, 1);
        for (let i = 0; i < plan.supports.length && prevSupCount < MAX_PREVIEW_SUPPORT_INSTANCES; i++) {
          const sup = plan.supports[i];
          _pos.set(
            sup.gx * CAPYTORIO_TILE_SIZE,
            ELEVATED_RAIL_HEIGHT_M * 0.5,
            sup.gz * CAPYTORIO_TILE_SIZE
          );
          _mat4.compose(_pos, _quat, _scale);
          this.previewSupportMesh.setMatrixAt(prevSupCount, _mat4);
          this.previewSupportMesh.setColorAt(prevSupCount, _color);
          prevSupCount++;
        }
      } else if (!plan.valid) {
        // Blocked path feedback ghost rail at cursor endpoint
        const endWy = plan.endLayer === 'elevated' ? ELEVATED_RAIL_HEIGHT_M : 0;
        const yaw = RAIL_DIR16_YAW[capytorioDirToRailDir16(engine.selectedDir)];
        _euler.set(0, yaw, 0, 'YXZ');
        _quat.setFromEuler(_euler);
        _scale.set(1, 1, 1.04);
        const wx = plan.endGx * CAPYTORIO_TILE_SIZE;
        const wz = plan.endGz * CAPYTORIO_TILE_SIZE;
        _pos.set(wx, endWy + 0.13, wz);
        _mat4.compose(_pos, _quat, _scale);
        this.previewTieMesh.setMatrixAt(0, _mat4);
        this.previewTieMesh.setColorAt(0, _color);

        const perpX = Math.cos(yaw) * 0.78;
        const perpZ = -Math.sin(yaw) * 0.78;
        _pos.set(wx - perpX, endWy + 0.21, wz - perpZ);
        _mat4.compose(_pos, _quat, _scale);
        this.previewSteelLeftMesh.setMatrixAt(0, _mat4);
        this.previewSteelLeftMesh.setColorAt(0, _color);

        _pos.set(wx + perpX, endWy + 0.21, wz + perpZ);
        _mat4.compose(_pos, _quat, _scale);
        this.previewSteelRightMesh.setMatrixAt(0, _mat4);
        this.previewSteelRightMesh.setColorAt(0, _color);
        prevCount = 1;
      }
    } else if (engine.selectedTool === 'rail' && engine.clipboardToolState === 'off') {
      // Hover rail ghost directly under cursor when Rail tool is equipped
      const hoverLayer =
        rn.railPlannerLayer === 'elevated' && engine.isElevatedRailsUnlocked() ? 'elevated' : 'ground';
      const wy = hoverLayer === 'elevated' ? ELEVATED_RAIL_HEIGHT_M : 0;
      const wx = engine.hoveredGx * CAPYTORIO_TILE_SIZE;
      const wz = engine.hoveredGz * CAPYTORIO_TILE_SIZE;
      const yaw = RAIL_DIR16_YAW[capytorioDirToRailDir16(engine.selectedDir)];
      _color.setHex(0x38bdf8);
      _euler.set(0, yaw, 0, 'YXZ');
      _quat.setFromEuler(_euler);
      _scale.set(1, 1, 1.04);

      _pos.set(wx, wy + 0.13, wz);
      _mat4.compose(_pos, _quat, _scale);
      this.previewTieMesh.setMatrixAt(0, _mat4);
      this.previewTieMesh.setColorAt(0, _color);

      const perpX = Math.cos(yaw) * 0.78;
      const perpZ = -Math.sin(yaw) * 0.78;
      _pos.set(wx - perpX, wy + 0.21, wz - perpZ);
      _mat4.compose(_pos, _quat, _scale);
      this.previewSteelLeftMesh.setMatrixAt(0, _mat4);
      this.previewSteelLeftMesh.setColorAt(0, _color);

      _pos.set(wx + perpX, wy + 0.21, wz + perpZ);
      _mat4.compose(_pos, _quat, _scale);
      this.previewSteelRightMesh.setMatrixAt(0, _mat4);
      this.previewSteelRightMesh.setColorAt(0, _color);

      if (hoverLayer === 'elevated') {
        _pos.set(wx, wy - 0.14, wz);
        _mat4.compose(_pos, _quat, _scale);
        this.previewDeckMesh.setMatrixAt(0, _mat4);
        this.previewDeckMesh.setColorAt(0, _color);
        prevDeckCount = 1;
      }
      prevCount = 1;
    }

    this.previewTieMesh.count = prevCount;
    this.previewSteelLeftMesh.count = prevCount;
    this.previewSteelRightMesh.count = prevCount;
    this.previewDeckMesh.count = prevDeckCount;
    this.previewSupportMesh.count = prevSupCount;
    this.previewTieMesh.instanceMatrix.needsUpdate = true;
    this.previewSteelLeftMesh.instanceMatrix.needsUpdate = true;
    this.previewSteelRightMesh.instanceMatrix.needsUpdate = true;
    this.previewDeckMesh.instanceMatrix.needsUpdate = true;
    this.previewSupportMesh.instanceMatrix.needsUpdate = true;
    if (this.previewTieMesh.instanceColor) this.previewTieMesh.instanceColor.needsUpdate = true;
    if (this.previewSteelLeftMesh.instanceColor) this.previewSteelLeftMesh.instanceColor.needsUpdate = true;
    if (this.previewSteelRightMesh.instanceColor) this.previewSteelRightMesh.instanceColor.needsUpdate = true;
    if (this.previewDeckMesh.instanceColor) this.previewDeckMesh.instanceColor.needsUpdate = true;
    if (this.previewSupportMesh.instanceColor) this.previewSupportMesh.instanceColor.needsUpdate = true;

    // 4. Articulated Multi-Car Trains
    let locoCount = 0;
    let cargoCount = 0;
    let fluidCount = 0;
    _scale.set(1, 1, 1);
    for (let ti = 0; ti < rn.trains.length; ti++) {
      const tr = rn.trains[ti];
      for (let ci = 0; ci < tr.cars.length; ci++) {
        const car = tr.cars[ci];
        const dx = car.worldX - camLocalX;
        const dz = car.worldZ - camLocalZ;
        if (dx * dx + dz * dz > maxDistSq) continue;
        _euler.set(car.pitch, car.yaw, 0, 'YXZ');
        _quat.setFromEuler(_euler);
        _pos.set(car.worldX, car.worldY + 1.15, car.worldZ);
        _mat4.compose(_pos, _quat, _scale);
        if (car.kind === 'locomotive' && locoCount < MAX_TRAIN_CAR_INSTANCES) {
          this.locoMesh.setMatrixAt(locoCount++, _mat4);
        } else if (car.kind === 'cargo_wagon' && cargoCount < MAX_TRAIN_CAR_INSTANCES) {
          this.cargoWagonMesh.setMatrixAt(cargoCount++, _mat4);
        } else if (car.kind === 'fluid_wagon' && fluidCount < MAX_TRAIN_CAR_INSTANCES) {
          this.fluidWagonMesh.setMatrixAt(fluidCount++, _mat4);
        }
      }
    }
    this.locoMesh.count = locoCount;
    this.cargoWagonMesh.count = cargoCount;
    this.fluidWagonMesh.count = fluidCount;
    this.locoMesh.instanceMatrix.needsUpdate = true;
    this.cargoWagonMesh.instanceMatrix.needsUpdate = true;
    this.fluidWagonMesh.instanceMatrix.needsUpdate = true;

    // 5. Drivable Vehicles (Car, Tank, 8-Leg IK Spidertron)
    let carCount = 0;
    let tankCount = 0;
    let spiderCount = 0;
    let legSegCount = 0;

    for (let vi = 0; vi < rn.vehicles.length; vi++) {
      const v = rn.vehicles[vi];
      const dx = v.worldX - camLocalX;
      const dz = v.worldZ - camLocalZ;
      if (dx * dx + dz * dz > maxDistSq) continue;

      if (v.kind === 'car' && carCount < MAX_VEHICLE_INSTANCES) {
        _euler.set(0, -v.yaw, 0, 'YXZ');
        _quat.setFromEuler(_euler);
        _pos.set(v.worldX, v.worldY + 0.62, v.worldZ);
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat, _scale);
        this.carMesh.setMatrixAt(carCount++, _mat4);
      } else if (v.kind === 'tank' && tankCount < MAX_VEHICLE_INSTANCES) {
        _euler.set(0, -v.yaw, 0, 'YXZ');
        _quat.setFromEuler(_euler);
        _pos.set(v.worldX, v.worldY + 0.65, v.worldZ);
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat, _scale);
        this.tankHullMesh.setMatrixAt(tankCount, _mat4);

        _euler.set(0, -v.turretYaw, 0, 'YXZ');
        _quat.setFromEuler(_euler);
        _pos.set(v.worldX, v.worldY + 1.48, v.worldZ);
        _mat4.compose(_pos, _quat, _scale);
        this.tankTurretMesh.setMatrixAt(tankCount, _mat4);
        tankCount++;
      } else if (v.kind === 'spidertron' && spiderCount < MAX_VEHICLE_INSTANCES) {
        _euler.set(0, -v.yaw, 0, 'YXZ');
        _quat.setFromEuler(_euler);
        _pos.set(v.worldX, v.worldY + 1.55, v.worldZ);
        _scale.set(1, 0.72, 1);
        _mat4.compose(_pos, _quat, _scale);
        this.spiderBodyMesh.setMatrixAt(spiderCount++, _mat4);

        // Render 8 articulated 2-segment femur + tibia IK legs
        for (let li = 0; li < 8 && legSegCount + 1 < MAX_SPIDER_LEG_SEGMENTS; li++) {
          const hipAng = v.yaw + SPIDER_HIP_ANGLES[li];
          _legStart.set(
            v.worldX + Math.sin(hipAng) * 1.1,
            v.worldY + 1.45,
            v.worldZ - Math.cos(hipAng) * 1.1
          );
          _legEnd.set(
            v.legFootWorld[li * 3],
            v.legFootWorld[li * 3 + 1],
            v.legFootWorld[li * 3 + 2]
          );
          // Elevated arched knee joint midway between hip and foot
          _legKnee.set(
            (_legStart.x + _legEnd.x) * 0.5,
            Math.max(_legStart.y, _legEnd.y) + 1.15,
            (_legStart.z + _legEnd.z) * 0.5
          );

          // Femur segment: hip -> knee
          if (this.writeSegmentMatrix(_legStart, _legKnee, legSegCount)) legSegCount++;
          // Tibia segment: knee -> foot
          if (this.writeSegmentMatrix(_legKnee, _legEnd, legSegCount)) legSegCount++;
        }
      }
    }

    this.carMesh.count = carCount;
    this.tankHullMesh.count = tankCount;
    this.tankTurretMesh.count = tankCount;
    this.spiderBodyMesh.count = spiderCount;
    this.spiderLegMesh.count = legSegCount;
    this.carMesh.instanceMatrix.needsUpdate = true;
    this.tankHullMesh.instanceMatrix.needsUpdate = true;
    this.tankTurretMesh.instanceMatrix.needsUpdate = true;
    this.spiderBodyMesh.instanceMatrix.needsUpdate = true;
    this.spiderLegMesh.instanceMatrix.needsUpdate = true;
  }

  private writeSegmentMatrix(a: THREE.Vector3, b: THREE.Vector3, index: number): boolean {
    _legDir.subVectors(b, a);
    const len = _legDir.length();
    if (len < 1e-4) return false;
    _legDir.multiplyScalar(1 / len);
    _quat.setFromUnitVectors(_upAxis, _legDir);
    _pos.addVectors(a, b).multiplyScalar(0.5);
    _scale.set(1, len, 1);
    _mat4.compose(_pos, _quat, _scale);
    this.spiderLegMesh.setMatrixAt(index, _mat4);
    return true;
  }

  public dispose(): void {
    for (let i = 0; i < this.geometries.length; i++) this.geometries[i].dispose();
    for (let i = 0; i < this.materials.length; i++) this.materials[i].dispose();
    this.root.clear();
  }
}
