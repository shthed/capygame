/**
 * Capytorio Milestone 2: Pooled InstancedMesh 3D Renderer for 16-Direction & Elevated
 * Railways, 4x16 Ramps, 3x3 Piers, Train Stops, Emissive Signal Lamps, Articulated
 * Rolling Stock, Drivable Vehicles (Car, Tank + Turret, Spidertron + 8-Leg IK),
 * Smart Rail Planner Ghost Previews, and Signal Block Color Debug Overlay.
 *
 * ZERO per-frame heap allocations inside sync().
 */

import * as THREE from 'three';
import {
  CAPYTORIO_FLUID_SPECS,
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
} from '../CapytorioData';
import type {
  CapytorioRailNetworkHandle,
  CapytorioRailPlannerPreview,
  CapytorioRailRendererHandle,
  CapytorioRailSignalColor,
  CapytorioVehicleSystemHandle,
} from './CapytorioRailContracts';
import {
  CAPYTORIO_ELEVATED_RAIL_Y,
  CAPYTORIO_GROUND_RAIL_Y,
  CAPYTORIO_RAIL_RAMP_LENGTH_TILES,
  getDir16GridStep,
  normalizeDir16,
} from './CapytorioRailNetwork';

// ---------------------------------------------------------------------------
// Module-Scoped Scratch Math Objects (ZERO allocations in sync())
// ---------------------------------------------------------------------------

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _dirVec = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);

// 8 hip mount offsets in Spidertron local space (4 right, 4 left)
const SPIDER_HIP_ANGLES: readonly number[] = [
  0.42, -0.42, 1.02, -1.02, 1.68, -1.68, 2.28, -2.28,
];
const SPIDER_HIP_RADIUS = 1.35;

// Distinct high-contrast palette for Signal Block debug lines
const BLOCK_DEBUG_COLORS: readonly number[] = [
  0x22d3ee,
  0xf59e0b,
  0x34d399,
  0xf472b6,
  0xa78bfa,
  0xfacc15,
  0x60a5fa,
  0xfb7185,
];

const MAX_BLOCK_LINE_SEGMENTS = 2048;
const ORBITAL_HIDE_ALTITUDE = 420;

const CAP_TIES = 4096;
const CAP_RAILS = 4096;
const CAP_VIADUCTS = 1536;
const CAP_RAMPS = 128;
const CAP_SUPPORTS = 256;
const CAP_STOPS = 128;
const CAP_SIGNALS = 512;
const CAP_LOCOS = 64;
const CAP_WAGONS = 128;
const CAP_VEHICLES = 32;
const CAP_SPIDER_LEGS = 512; // 32 Spidertrons * 8 legs * 2 segments
const CAP_GHOST_RAILS = 512;
const CAP_GHOST_RAMPS = 32;
const CAP_GHOST_SUPPORTS = 64;

function signalColorHex(color: CapytorioRailSignalColor): number {
  switch (color) {
    case 'red':
      return 0xef4444;
    case 'yellow':
      return 0xfacc15;
    case 'blue':
      return 0x38bdf8;
    case 'green':
    default:
      return 0x22c55e;
  }
}

export class CapytorioRailRenderer implements CapytorioRailRendererHandle {
  public readonly root: THREE.Group;

  private disposed = false;
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly ownedInstancedMeshes: THREE.InstancedMesh[] = [];

  // Track infrastructure pools
  private readonly tieInstanced: THREE.InstancedMesh;
  private readonly railBarInstanced: THREE.InstancedMesh;
  private readonly viaductInstanced: THREE.InstancedMesh;
  private readonly rampInstanced: THREE.InstancedMesh;
  private readonly supportInstanced: THREE.InstancedMesh;
  private readonly stopInstanced: THREE.InstancedMesh;
  private readonly signalPostInstanced: THREE.InstancedMesh;
  private readonly signalLampInstanced: THREE.InstancedMesh;

  // Rolling stock pools
  private readonly locoInstanced: THREE.InstancedMesh;
  private readonly cargoWagonInstanced: THREE.InstancedMesh;
  private readonly fluidWagonInstanced: THREE.InstancedMesh;
  private readonly fluidTankInstanced: THREE.InstancedMesh;

  // Drivable vehicle pools
  private readonly carInstanced: THREE.InstancedMesh;
  private readonly tankHullInstanced: THREE.InstancedMesh;
  private readonly tankTurretInstanced: THREE.InstancedMesh;
  private readonly spiderBodyInstanced: THREE.InstancedMesh;
  private readonly spiderLegInstanced: THREE.InstancedMesh;

  // Smart Rail Planner ghost pools
  private readonly ghostRailInstanced: THREE.InstancedMesh;
  private readonly ghostRampInstanced: THREE.InstancedMesh;
  private readonly ghostSupportInstanced: THREE.InstancedMesh;
  private readonly ghostMaterial: THREE.MeshStandardMaterial;

  // Signal block debug line overlay (preallocated Float32Arrays)
  private readonly blockLinePositions: Float32Array;
  private readonly blockLineColors: Float32Array;
  private readonly blockLineGeometry: THREE.BufferGeometry;
  private readonly blockLines: THREE.LineSegments;

  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'CapytorioRailRendererRoot';
    this.root.position.set(0, 0, 0);
    this.root.userData.ignoreCameraFade = true;

    // --- Shared Materials (calibrated low-glare PBR) ---
    const woodTieMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x6b4f35,
        roughness: 0.88,
        metalness: 0.05,
        envMapIntensity: 0.35,
      })
    );
    const steelRailMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.42,
        metalness: 0.65,
        envMapIntensity: 0.5,
      })
    );
    const concreteMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x8d959e,
        roughness: 0.85,
        metalness: 0.08,
        envMapIntensity: 0.35,
      })
    );
    const stopMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd97706,
        roughness: 0.55,
        metalness: 0.3,
        envMapIntensity: 0.4,
      })
    );
    const signalPostMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.6,
        metalness: 0.45,
        envMapIntensity: 0.35,
      })
    );
    const signalLampMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffffff,
        emissiveIntensity: 0.9,
        roughness: 0.3,
        metalness: 0.1,
      })
    );
    const locoMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xb91c1c,
        roughness: 0.48,
        metalness: 0.42,
        envMapIntensity: 0.45,
      })
    );
    const cargoMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x9a6b3e,
        roughness: 0.68,
        metalness: 0.25,
        envMapIntensity: 0.4,
      })
    );
    const fluidFrameMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x475569,
        roughness: 0.55,
        metalness: 0.5,
        envMapIntensity: 0.4,
      })
    );
    const fluidTankMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.35,
        metalness: 0.25,
        envMapIntensity: 0.5,
      })
    );
    const carMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xea580c,
        roughness: 0.46,
        metalness: 0.4,
        envMapIntensity: 0.45,
      })
    );
    const tankMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x4d5d42,
        roughness: 0.68,
        metalness: 0.35,
        envMapIntensity: 0.35,
      })
    );
    const spiderBodyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd97706,
        roughness: 0.45,
        metalness: 0.52,
        envMapIntensity: 0.45,
      })
    );
    const spiderLegMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.52,
        metalness: 0.6,
        envMapIntensity: 0.45,
      })
    );
    this.ghostMaterial = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.5,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        roughness: 0.4,
        metalness: 0.1,
      })
    );

    // --- Track Infrastructure InstancedMeshes ---
    this.tieInstanced = this.createPool(
      new THREE.BoxGeometry(3.2, 0.12, 0.45),
      woodTieMat,
      CAP_TIES,
      false,
      true
    );
    this.railBarInstanced = this.createPool(
      new THREE.BoxGeometry(0.18, 0.16, 1.0),
      steelRailMat,
      CAP_RAILS,
      false,
      true
    );
    this.viaductInstanced = this.createPool(
      new THREE.BoxGeometry(4.4, 0.55, 1.0),
      concreteMat,
      CAP_VIADUCTS,
      true,
      true
    );
    this.rampInstanced = this.createPool(
      new THREE.BoxGeometry(4.8, 0.55, CAPYTORIO_RAIL_RAMP_LENGTH_TILES * CAPYTORIO_TILE_SIZE),
      concreteMat,
      CAP_RAMPS,
      true,
      true
    );
    this.supportInstanced = this.createPool(
      new THREE.CylinderGeometry(1.15, 1.55, CAPYTORIO_ELEVATED_RAIL_Y, 8),
      concreteMat,
      CAP_SUPPORTS,
      true,
      true
    );
    this.stopInstanced = this.createPool(
      new THREE.BoxGeometry(1.8, 3.6, 1.8),
      stopMat,
      CAP_STOPS,
      true,
      true
    );
    this.signalPostInstanced = this.createPool(
      new THREE.CylinderGeometry(0.18, 0.22, 1.5, 6),
      signalPostMat,
      CAP_SIGNALS,
      true,
      false
    );
    this.signalLampInstanced = this.createPool(
      new THREE.SphereGeometry(0.32, 8, 6),
      signalLampMat,
      CAP_SIGNALS,
      false,
      false
    );

    // --- Rolling Stock InstancedMeshes (6-tile = 15m long, 2-tile = 4.2m wide) ---
    this.locoInstanced = this.createPool(
      new THREE.BoxGeometry(3.8, 2.7, 14.2),
      locoMat,
      CAP_LOCOS,
      true,
      true
    );
    this.cargoWagonInstanced = this.createPool(
      new THREE.BoxGeometry(3.6, 2.2, 14.0),
      cargoMat,
      CAP_WAGONS,
      true,
      true
    );
    this.fluidWagonInstanced = this.createPool(
      new THREE.BoxGeometry(3.5, 0.9, 14.0),
      fluidFrameMat,
      CAP_WAGONS,
      true,
      true
    );
    const fluidTankGeo = new THREE.CylinderGeometry(1.35, 1.35, 12.6, 12);
    fluidTankGeo.rotateX(Math.PI * 0.5);
    this.fluidTankInstanced = this.createPool(
      fluidTankGeo,
      fluidTankMat,
      CAP_WAGONS,
      true,
      true
    );
    // Pre-allocate instanceColor buffers once at construction time (zero lazy alloc in sync())
    _color.setHex(0xffffff);
    this.signalLampInstanced.setColorAt(0, _color);
    this.fluidTankInstanced.setColorAt(0, _color);

    // --- Drivable Vehicle InstancedMeshes ---
    this.carInstanced = this.createPool(
      new THREE.BoxGeometry(2.6, 1.35, 4.4),
      carMat,
      CAP_VEHICLES,
      true,
      true
    );
    this.tankHullInstanced = this.createPool(
      new THREE.BoxGeometry(3.6, 1.5, 5.6),
      tankMat,
      CAP_VEHICLES,
      true,
      true
    );
    this.tankTurretInstanced = this.createPool(
      new THREE.BoxGeometry(2.0, 0.9, 4.6),
      tankMat,
      CAP_VEHICLES,
      true,
      true
    );
    this.spiderBodyInstanced = this.createPool(
      new THREE.DodecahedronGeometry(1.9, 1),
      spiderBodyMat,
      CAP_VEHICLES,
      true,
      true
    );
    this.spiderLegInstanced = this.createPool(
      new THREE.CylinderGeometry(0.16, 0.12, 1.0, 6),
      spiderLegMat,
      CAP_SPIDER_LEGS,
      true,
      false
    );

    // --- Smart Rail Planner Ghost InstancedMeshes ---
    this.ghostRailInstanced = this.createPool(
      new THREE.BoxGeometry(3.8, 0.3, 1.0),
      this.ghostMaterial,
      CAP_GHOST_RAILS,
      false,
      false
    );
    this.ghostRampInstanced = this.createPool(
      new THREE.BoxGeometry(4.8, 0.6, CAPYTORIO_RAIL_RAMP_LENGTH_TILES * CAPYTORIO_TILE_SIZE),
      this.ghostMaterial,
      CAP_GHOST_RAMPS,
      false,
      false
    );
    this.ghostSupportInstanced = this.createPool(
      new THREE.CylinderGeometry(1.2, 1.5, CAPYTORIO_ELEVATED_RAIL_Y, 8),
      this.ghostMaterial,
      CAP_GHOST_SUPPORTS,
      false,
      false
    );

    // --- Signal Block Debug Line Overlay (Zero-Alloc Float32Array buffers) ---
    this.blockLinePositions = new Float32Array(MAX_BLOCK_LINE_SEGMENTS * 6);
    this.blockLineColors = new Float32Array(MAX_BLOCK_LINE_SEGMENTS * 6);
    this.blockLineGeometry = this.trackGeo(new THREE.BufferGeometry());
    this.blockLineGeometry.setAttribute(
      'position',
      new THREE.BufferAttribute(this.blockLinePositions, 3)
    );
    this.blockLineGeometry.setAttribute(
      'color',
      new THREE.BufferAttribute(this.blockLineColors, 3)
    );
    this.blockLineGeometry.setDrawRange(0, 0);
    const blockLineMat = this.trackMat(
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.92,
      })
    );
    this.blockLines = new THREE.LineSegments(this.blockLineGeometry, blockLineMat);
    this.blockLines.frustumCulled = false;
    this.blockLines.visible = false;
    this.root.add(this.blockLines);
  }

  public sync(
    railNetwork: CapytorioRailNetworkHandle | null,
    vehicleSystem: CapytorioVehicleSystemHandle | null,
    plannerPreview: CapytorioRailPlannerPreview | null,
    _camX: number,
    _camZ: number,
    _dt: number,
    _timeSec: number,
    visible: boolean,
    altitudeRadius: number,
    showSignalBlocks: boolean
  ): void {
    if (this.disposed) return;

    if (!visible || altitudeRadius > ORBITAL_HIDE_ALTITUDE) {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;

    this.syncRailNetwork(railNetwork, showSignalBlocks);
    this.syncVehicles(vehicleSystem);
    this.syncPlannerPreview(plannerPreview);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (let i = 0; i < this.ownedGeometries.length; i++) {
      this.ownedGeometries[i].dispose();
    }
    for (let i = 0; i < this.ownedMaterials.length; i++) {
      this.ownedMaterials[i].dispose();
    }

    // Match Capytorio3DRenderer.dispose() contract: avoid double-disposing InstancedMeshes
    // when attached under Capytorio3DRendererRoot (which traverses and disposes them first).
    const attachedTo3DRoot =
      this.root.parent !== null && this.root.parent.name === 'Capytorio3DRendererRoot';
    if (!attachedTo3DRoot) {
      for (let i = 0; i < this.ownedInstancedMeshes.length; i++) {
        this.ownedInstancedMeshes[i].dispose();
      }
    }

    this.root.clear();
  }

  // =========================================================================
  // Internal Pool Builders & Sync Routines (Zero-Allocation)
  // =========================================================================

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.ownedGeometries.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.ownedMaterials.push(mat);
    return mat;
  }

  private createPool(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    capacity: number,
    castShadow: boolean,
    receiveShadow: boolean
  ): THREE.InstancedMesh {
    this.trackGeo(geometry);
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    this.ownedInstancedMeshes.push(mesh);
    this.root.add(mesh);
    return mesh;
  }

  private syncRailNetwork(
    railNetwork: CapytorioRailNetworkHandle | null,
    showSignalBlocks: boolean
  ): void {
    let tieCount = 0;
    let railBarCount = 0;
    let viaductCount = 0;
    let rampCount = 0;
    let supportCount = 0;
    let stopCount = 0;
    let signalCount = 0;
    let locoCount = 0;
    let cargoCount = 0;
    let fluidCount = 0;
    let blockLineCount = 0;

    if (railNetwork) {
      // 1. Rail segments (ground & elevated)
      const segments = railNetwork.getAllSegments();
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        const outDir = seg.curveEndDir16 ?? seg.dir16;
        const step = getDir16GridStep(outDir);
        const x0 = CAPYTORIO_WORLD_ORIGIN_X + seg.gx * CAPYTORIO_TILE_SIZE;
        const z0 = CAPYTORIO_WORLD_ORIGIN_Z + seg.gz * CAPYTORIO_TILE_SIZE;
        const x1 = CAPYTORIO_WORLD_ORIGIN_X + (seg.gx + step.dgx) * CAPYTORIO_TILE_SIZE;
        const z1 = CAPYTORIO_WORLD_ORIGIN_Z + (seg.gz + step.dgz) * CAPYTORIO_TILE_SIZE;
        const dx = x1 - x0;
        const dz = z1 - z0;
        const len = Math.hypot(dx, dz);
        if (len < 0.01) continue;

        const yaw = Math.atan2(-dx, -dz);
        const midX = (x0 + x1) * 0.5;
        const midZ = (z0 + z1) * 0.5;
        const y = seg.elevated ? CAPYTORIO_ELEVATED_RAIL_Y : CAPYTORIO_GROUND_RAIL_Y;

        // Parallel steel rails (left & right gauge offset = 0.85 m)
        const rightX = Math.cos(yaw) * 0.85;
        const rightZ = -Math.sin(yaw) * 0.85;

        if (railBarCount + 2 <= CAP_RAILS) {
          _dummy.position.set(midX - rightX, y + 0.08, midZ - rightZ);
          _dummy.rotation.set(0, yaw, 0);
          _dummy.scale.set(1, 1, len);
          _dummy.updateMatrix();
          this.railBarInstanced.setMatrixAt(railBarCount++, _dummy.matrix);

          _dummy.position.set(midX + rightX, y + 0.08, midZ + rightZ);
          _dummy.updateMatrix();
          this.railBarInstanced.setMatrixAt(railBarCount++, _dummy.matrix);
        }

        // Ties spaced along segment
        const ties = Math.max(2, Math.min(6, Math.round(len / 1.8)));
        for (let t = 0; t < ties && tieCount < CAP_TIES; t++) {
          const u = (t + 0.5) / ties;
          _dummy.position.set(x0 + dx * u, y, z0 + dz * u);
          _dummy.rotation.set(0, yaw, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          this.tieInstanced.setMatrixAt(tieCount++, _dummy.matrix);
        }

        // Concrete viaduct deck beneath elevated segments
        if (seg.elevated && viaductCount < CAP_VIADUCTS) {
          _dummy.position.set(midX, y - 0.34, midZ);
          _dummy.rotation.set(0, yaw, 0);
          _dummy.scale.set(1, 1, len + 0.6);
          _dummy.updateMatrix();
          this.viaductInstanced.setMatrixAt(viaductCount++, _dummy.matrix);
        }

        // Signal block color debug overlay line
        if (showSignalBlocks && blockLineCount < MAX_BLOCK_LINE_SEGMENTS) {
          const bid = Number.isFinite(seg.blockId) ? Math.trunc(seg.blockId!) : 0;
          const colorLen = BLOCK_DEBUG_COLORS.length;
          _color.setHex(BLOCK_DEBUG_COLORS[((bid % colorLen) + colorLen) % colorLen]);
          const base = blockLineCount * 6;
          this.blockLinePositions[base] = x0;
          this.blockLinePositions[base + 1] = y + 0.45;
          this.blockLinePositions[base + 2] = z0;
          this.blockLinePositions[base + 3] = x1;
          this.blockLinePositions[base + 4] = y + 0.45;
          this.blockLinePositions[base + 5] = z1;

          this.blockLineColors[base] = _color.r;
          this.blockLineColors[base + 1] = _color.g;
          this.blockLineColors[base + 2] = _color.b;
          this.blockLineColors[base + 3] = _color.r;
          this.blockLineColors[base + 4] = _color.g;
          this.blockLineColors[base + 5] = _color.b;
          blockLineCount++;
        }
      }

      // 2. 4x16 Rail Ramps
      const ramps = railNetwork.getAllRamps();
      const rampLenMeters = CAPYTORIO_RAIL_RAMP_LENGTH_TILES * CAPYTORIO_TILE_SIZE;
      const rampSlopePitch = Math.atan2(CAPYTORIO_ELEVATED_RAIL_Y, rampLenMeters);
      for (let i = 0; i < ramps.length && rampCount < CAP_RAMPS; i++) {
        const ramp = ramps[i];
        const d = normalizeDir16(ramp.dir16);
        const ux = d === 4 ? 1 : d === 12 ? -1 : 0;
        const uz = d === 8 ? 1 : d === 0 ? -1 : 0;
        const topGx = ramp.gx + ux * CAPYTORIO_RAIL_RAMP_LENGTH_TILES;
        const topGz = ramp.gz + uz * CAPYTORIO_RAIL_RAMP_LENGTH_TILES;
        const x0 = CAPYTORIO_WORLD_ORIGIN_X + ramp.gx * CAPYTORIO_TILE_SIZE;
        const z0 = CAPYTORIO_WORLD_ORIGIN_Z + ramp.gz * CAPYTORIO_TILE_SIZE;
        const x1 = CAPYTORIO_WORLD_ORIGIN_X + topGx * CAPYTORIO_TILE_SIZE;
        const z1 = CAPYTORIO_WORLD_ORIGIN_Z + topGz * CAPYTORIO_TILE_SIZE;
        const yaw = Math.atan2(-(x1 - x0), -(z1 - z0));

        _dummy.position.set((x0 + x1) * 0.5, CAPYTORIO_ELEVATED_RAIL_Y * 0.5, (z0 + z1) * 0.5);
        _dummy.rotation.set(rampSlopePitch, yaw, 0, 'YXZ');
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.rampInstanced.setMatrixAt(rampCount++, _dummy.matrix);
      }

      // 3. 3x3 Rail Supports
      const supports = railNetwork.getAllSupports();
      for (let i = 0; i < supports.length && supportCount < CAP_SUPPORTS; i++) {
        const sup = supports[i];
        const wx = CAPYTORIO_WORLD_ORIGIN_X + sup.gx * CAPYTORIO_TILE_SIZE;
        const wz = CAPYTORIO_WORLD_ORIGIN_Z + sup.gz * CAPYTORIO_TILE_SIZE;
        _dummy.position.set(wx, CAPYTORIO_ELEVATED_RAIL_Y * 0.5 - 0.25, wz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.supportInstanced.setMatrixAt(supportCount++, _dummy.matrix);
      }

      // 4. Train Stops
      const stops = railNetwork.getAllTrainStops();
      for (let i = 0; i < stops.length && stopCount < CAP_STOPS; i++) {
        const st = stops[i];
        const wx = CAPYTORIO_WORLD_ORIGIN_X + st.gx * CAPYTORIO_TILE_SIZE;
        const wz = CAPYTORIO_WORLD_ORIGIN_Z + st.gz * CAPYTORIO_TILE_SIZE;
        const yaw = -st.dir16 * (Math.PI / 8);
        _dummy.position.set(wx, 1.8, wz);
        _dummy.rotation.set(0, yaw, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.stopInstanced.setMatrixAt(stopCount++, _dummy.matrix);
      }

      // 5. Rail Signals & Chain Signals (Emissive per-instance lamp color)
      const signals = railNetwork.getAllSignals();
      for (let i = 0; i < signals.length && signalCount < CAP_SIGNALS; i++) {
        const sig = signals[i];
        const wx = CAPYTORIO_WORLD_ORIGIN_X + sig.gx * CAPYTORIO_TILE_SIZE;
        const wz = CAPYTORIO_WORLD_ORIGIN_Z + sig.gz * CAPYTORIO_TILE_SIZE;
        const baseY = sig.elevated ? CAPYTORIO_ELEVATED_RAIL_Y : CAPYTORIO_GROUND_RAIL_Y;
        const yaw = -sig.dir16 * (Math.PI / 8);

        _dummy.position.set(wx, baseY + 0.75, wz);
        _dummy.rotation.set(0, yaw, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.signalPostInstanced.setMatrixAt(signalCount, _dummy.matrix);

        _dummy.position.set(wx, baseY + 1.65, wz);
        _dummy.scale.set(sig.isChain ? 1.15 : 1.0, sig.isChain ? 1.15 : 1.0, sig.isChain ? 1.15 : 1.0);
        _dummy.updateMatrix();
        this.signalLampInstanced.setMatrixAt(signalCount, _dummy.matrix);
        _color.setHex(signalColorHex(sig.color));
        this.signalLampInstanced.setColorAt(signalCount, _color);
        signalCount++;
      }

      // 6. Articulated Rolling Stock
      const trains = railNetwork.getAllTrains();
      for (let t = 0; t < trains.length; t++) {
        const cars = trains[t].cars;
        for (let c = 0; c < cars.length; c++) {
          const car = cars[c];
          const wx = CAPYTORIO_WORLD_ORIGIN_X + car.lx;
          const wz = CAPYTORIO_WORLD_ORIGIN_Z + car.lz;
          const pitch = car.pitch ?? 0;

          if (car.kind === 'locomotive' && locoCount < CAP_LOCOS) {
            _dummy.position.set(wx, car.ly + 1.45, wz);
            _dummy.rotation.set(pitch, car.yaw, 0, 'YXZ');
            _dummy.scale.set(1, 1, 1);
            _dummy.updateMatrix();
            this.locoInstanced.setMatrixAt(locoCount++, _dummy.matrix);
          } else if (car.kind === 'cargo_wagon' && cargoCount < CAP_WAGONS) {
            _dummy.position.set(wx, car.ly + 1.2, wz);
            _dummy.rotation.set(pitch, car.yaw, 0, 'YXZ');
            _dummy.scale.set(1, 1, 1);
            _dummy.updateMatrix();
            this.cargoWagonInstanced.setMatrixAt(cargoCount++, _dummy.matrix);
          } else if (car.kind === 'fluid_wagon' && fluidCount < CAP_WAGONS) {
            _dummy.position.set(wx, car.ly + 0.55, wz);
            _dummy.rotation.set(pitch, car.yaw, 0, 'YXZ');
            _dummy.scale.set(1, 1, 1);
            _dummy.updateMatrix();
            this.fluidWagonInstanced.setMatrixAt(fluidCount, _dummy.matrix);

            _dummy.position.set(wx, car.ly + 1.9, wz);
            _dummy.updateMatrix();
            this.fluidTankInstanced.setMatrixAt(fluidCount, _dummy.matrix);
            const fluidHex =
              car.fluidId && CAPYTORIO_FLUID_SPECS[car.fluidId]
                ? CAPYTORIO_FLUID_SPECS[car.fluidId].colorHex
                : 0xcbd5e1;
            _color.setHex(fluidHex);
            this.fluidTankInstanced.setColorAt(fluidCount, _color);
            fluidCount++;
          }
        }
      }
    }

    this.commitInstancedCount(this.tieInstanced, tieCount);
    this.commitInstancedCount(this.railBarInstanced, railBarCount);
    this.commitInstancedCount(this.viaductInstanced, viaductCount);
    this.commitInstancedCount(this.rampInstanced, rampCount);
    this.commitInstancedCount(this.supportInstanced, supportCount);
    this.commitInstancedCount(this.stopInstanced, stopCount);
    this.commitInstancedCount(this.signalPostInstanced, signalCount);
    this.commitInstancedCount(this.signalLampInstanced, signalCount, true);
    this.commitInstancedCount(this.locoInstanced, locoCount);
    this.commitInstancedCount(this.cargoWagonInstanced, cargoCount);
    this.commitInstancedCount(this.fluidWagonInstanced, fluidCount);
    this.commitInstancedCount(this.fluidTankInstanced, fluidCount, true);

    // Update Signal Block debug overlay
    if (showSignalBlocks && blockLineCount > 0) {
      this.blockLineGeometry.setDrawRange(0, blockLineCount * 2);
      const posAttr = this.blockLineGeometry.getAttribute('position') as THREE.BufferAttribute;
      const colAttr = this.blockLineGeometry.getAttribute('color') as THREE.BufferAttribute;
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      this.blockLines.visible = true;
    } else {
      this.blockLineGeometry.setDrawRange(0, 0);
      this.blockLines.visible = false;
    }
  }

  private syncVehicles(vehicleSystem: CapytorioVehicleSystemHandle | null): void {
    let carCount = 0;
    let tankCount = 0;
    let spiderCount = 0;
    let spiderLegCount = 0;

    if (vehicleSystem) {
      const vehicles = vehicleSystem.getAllVehicles();
      for (let i = 0; i < vehicles.length; i++) {
        const v = vehicles[i];
        const wx = CAPYTORIO_WORLD_ORIGIN_X + v.lx;
        const wz = CAPYTORIO_WORLD_ORIGIN_Z + v.lz;

        if (v.kind === 'car' && carCount < CAP_VEHICLES) {
          _dummy.position.set(wx, v.ly + 0.72, wz);
          _dummy.rotation.set(0, v.yaw, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          this.carInstanced.setMatrixAt(carCount++, _dummy.matrix);
        } else if (v.kind === 'tank' && tankCount < CAP_VEHICLES) {
          _dummy.position.set(wx, v.ly + 0.8, wz);
          _dummy.rotation.set(0, v.yaw, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          this.tankHullInstanced.setMatrixAt(tankCount, _dummy.matrix);

          _dummy.position.set(wx, v.ly + 1.85, wz);
          _dummy.rotation.set(0, v.turretYaw, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          this.tankTurretInstanced.setMatrixAt(tankCount, _dummy.matrix);
          tankCount++;
        } else if (v.kind === 'spidertron' && spiderCount < CAP_VEHICLES) {
          const bodyY = Math.max(1.5, v.ly) + 0.45;
          _dummy.position.set(wx, bodyY, wz);
          _dummy.rotation.set(0, v.yaw, 0);
          _dummy.scale.set(1.15, 0.72, 1.15);
          _dummy.updateMatrix();
          this.spiderBodyInstanced.setMatrixAt(spiderCount++, _dummy.matrix);

          // Render 8 articulated 2-segment IK legs directly from preallocated Float32Array(24)
          const ik = v.ikFootWorldCoords;
          if (ik && ik.length >= 24) {
            for (let leg = 0; leg < 8 && spiderLegCount + 2 <= CAP_SPIDER_LEGS; leg++) {
              const hipAngle = v.yaw + SPIDER_HIP_ANGLES[leg];
              _vecA.set(
                wx - Math.sin(hipAngle) * SPIDER_HIP_RADIUS,
                bodyY - 0.15,
                wz - Math.cos(hipAngle) * SPIDER_HIP_RADIUS
              );
              const base = leg * 3;
              _vecC.set(
                CAPYTORIO_WORLD_ORIGIN_X + ik[base],
                Math.max(0.05, ik[base + 1]),
                CAPYTORIO_WORLD_ORIGIN_Z + ik[base + 2]
              );
              // Elevated articulated knee midpoint
              _vecB.set(
                (_vecA.x + _vecC.x) * 0.5,
                Math.max(_vecA.y, _vecC.y) + 1.35,
                (_vecA.z + _vecC.z) * 0.5
              );

              this.writeBoneSegmentMatrix(this.spiderLegInstanced, spiderLegCount++, _vecA, _vecB);
              this.writeBoneSegmentMatrix(this.spiderLegInstanced, spiderLegCount++, _vecB, _vecC);
            }
          }
        }
      }
    }

    this.commitInstancedCount(this.carInstanced, carCount);
    this.commitInstancedCount(this.tankHullInstanced, tankCount);
    this.commitInstancedCount(this.tankTurretInstanced, tankCount);
    this.commitInstancedCount(this.spiderBodyInstanced, spiderCount);
    this.commitInstancedCount(this.spiderLegInstanced, spiderLegCount);
  }

  private writeBoneSegmentMatrix(
    mesh: THREE.InstancedMesh,
    index: number,
    start: THREE.Vector3,
    end: THREE.Vector3
  ): void {
    _dirVec.subVectors(end, start);
    const len = _dirVec.length();
    if (len < 1e-4) {
      _dummy.position.copy(start);
      _dummy.quaternion.identity();
      _dummy.scale.set(0.001, 0.001, 0.001);
      _dummy.updateMatrix();
      mesh.setMatrixAt(index, _dummy.matrix);
      return;
    }
    _dirVec.multiplyScalar(1 / len);
    _quat.setFromUnitVectors(_up, _dirVec);
    _dummy.position.set(
      (start.x + end.x) * 0.5,
      (start.y + end.y) * 0.5,
      (start.z + end.z) * 0.5
    );
    _dummy.quaternion.copy(_quat);
    _dummy.scale.set(1, len, 1);
    _dummy.updateMatrix();
    mesh.setMatrixAt(index, _dummy.matrix);
  }

  private syncPlannerPreview(preview: CapytorioRailPlannerPreview | null): void {
    let gRailCount = 0;
    let gRampCount = 0;
    let gSupportCount = 0;

    if (preview) {
      const validHex = preview.valid ? 0x22d3ee : 0xf59e0b;
      const emissiveHex = preview.valid ? 0x0ea5e9 : 0xd97706;
      this.ghostMaterial.color.setHex(validHex);
      this.ghostMaterial.emissive.setHex(emissiveHex);

      for (let i = 0; i < preview.pieces.length && gRailCount < CAP_GHOST_RAILS; i++) {
        const p = preview.pieces[i];
        const outDir = p.curveEndDir16 ?? p.dir16;
        const step = getDir16GridStep(outDir);
        const x0 = CAPYTORIO_WORLD_ORIGIN_X + p.gx * CAPYTORIO_TILE_SIZE;
        const z0 = CAPYTORIO_WORLD_ORIGIN_Z + p.gz * CAPYTORIO_TILE_SIZE;
        const x1 = CAPYTORIO_WORLD_ORIGIN_X + (p.gx + step.dgx) * CAPYTORIO_TILE_SIZE;
        const z1 = CAPYTORIO_WORLD_ORIGIN_Z + (p.gz + step.dgz) * CAPYTORIO_TILE_SIZE;
        const dx = x1 - x0;
        const dz = z1 - z0;
        const len = Math.hypot(dx, dz);
        const yaw = Math.atan2(-dx, -dz);
        const y = p.elevated ? CAPYTORIO_ELEVATED_RAIL_Y : CAPYTORIO_GROUND_RAIL_Y + 0.15;

        _dummy.position.set((x0 + x1) * 0.5, y, (z0 + z1) * 0.5);
        _dummy.rotation.set(0, yaw, 0);
        _dummy.scale.set(1, 1, Math.max(1, len));
        _dummy.updateMatrix();
        this.ghostRailInstanced.setMatrixAt(gRailCount++, _dummy.matrix);
      }

      const rampLenMeters = CAPYTORIO_RAIL_RAMP_LENGTH_TILES * CAPYTORIO_TILE_SIZE;
      const rampSlopePitch = Math.atan2(CAPYTORIO_ELEVATED_RAIL_Y, rampLenMeters);
      for (let i = 0; i < preview.ramps.length && gRampCount < CAP_GHOST_RAMPS; i++) {
        const ramp = preview.ramps[i];
        const d = normalizeDir16(ramp.dir16);
        const ux = d === 4 ? 1 : d === 12 ? -1 : 0;
        const uz = d === 8 ? 1 : d === 0 ? -1 : 0;
        const topGx = ramp.gx + ux * CAPYTORIO_RAIL_RAMP_LENGTH_TILES;
        const topGz = ramp.gz + uz * CAPYTORIO_RAIL_RAMP_LENGTH_TILES;
        const x0 = CAPYTORIO_WORLD_ORIGIN_X + ramp.gx * CAPYTORIO_TILE_SIZE;
        const z0 = CAPYTORIO_WORLD_ORIGIN_Z + ramp.gz * CAPYTORIO_TILE_SIZE;
        const x1 = CAPYTORIO_WORLD_ORIGIN_X + topGx * CAPYTORIO_TILE_SIZE;
        const z1 = CAPYTORIO_WORLD_ORIGIN_Z + topGz * CAPYTORIO_TILE_SIZE;
        const yaw = Math.atan2(-(x1 - x0), -(z1 - z0));

        _dummy.position.set((x0 + x1) * 0.5, CAPYTORIO_ELEVATED_RAIL_Y * 0.5, (z0 + z1) * 0.5);
        _dummy.rotation.set(rampSlopePitch, yaw, 0, 'YXZ');
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.ghostRampInstanced.setMatrixAt(gRampCount++, _dummy.matrix);
      }

      for (let i = 0; i < preview.supports.length && gSupportCount < CAP_GHOST_SUPPORTS; i++) {
        const sup = preview.supports[i];
        const wx = CAPYTORIO_WORLD_ORIGIN_X + sup.gx * CAPYTORIO_TILE_SIZE;
        const wz = CAPYTORIO_WORLD_ORIGIN_Z + sup.gz * CAPYTORIO_TILE_SIZE;
        _dummy.position.set(wx, CAPYTORIO_ELEVATED_RAIL_Y * 0.5 - 0.25, wz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.ghostSupportInstanced.setMatrixAt(gSupportCount++, _dummy.matrix);
      }
    }

    this.commitInstancedCount(this.ghostRailInstanced, gRailCount);
    this.commitInstancedCount(this.ghostRampInstanced, gRampCount);
    this.commitInstancedCount(this.ghostSupportInstanced, gSupportCount);
  }

  private commitInstancedCount(
    mesh: THREE.InstancedMesh,
    count: number,
    updateColors = false
  ): void {
    mesh.count = count;
    mesh.visible = count > 0;
    if (count > 0) {
      mesh.instanceMatrix.needsUpdate = true;
      if (updateColors && mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }
}
