import * as THREE from 'three';
import {
  CAPYTORIO_FLUID_SPECS,
  CAPYTORIO_TILE_SIZE,
  getCapytorioFootprint,
  isCapytorioFluidEntityVariant,
  type CapytorioDirection,
} from '../core/CapytorioData';
import {
  DIR_DX,
  DIR_DZ,
  capytorioGridToWorldX,
  capytorioGridToWorldZ,
  getCapytorioPlacementAnchor,
  resolveCapytorioPlaceableSpec,
  type CapytorioFactoryEngine,
  type CapytorioMachine,
} from '../sim/CapytorioFactoryEngine';
import {
  createUndergroundPipeFocusScratch,
  getMachineFluidBoxTemplates,
  resolveFluidHighlightColorHex,
  resolveUndergroundPipeFocus,
  type UndergroundPipeFocusState,
} from '../networks/CapytorioFluidNetwork';
import type { CapytorioVisualTheme } from '../bio/CapytorioBioContracts';

const MAX_PIPES = 2048;
const MAX_PIPE_ARMS = 4096;
const MAX_FLUID_WINDOWS = 2560;
const MAX_UNDERGROUND_LINKS = 256;
const DASHES_PER_LINK = 6;
const MAX_LINK_VERTS = MAX_UNDERGROUND_LINKS * DASHES_PER_LINK * 2;
const MAX_PREVIEW_VERTS = DASHES_PER_LINK * 2;
const MAX_PORT_ARROWS = 768;
const MAX_NETWORK_TILES = 2048;
const MAX_NETWORK_TUNNEL_DASHES = 2048;

const PIPE_CENTER_Y = 0.54;
const HALF_TILE = CAPYTORIO_TILE_SIZE * 0.5;

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3(1, 1, 1);
const _color = new THREE.Color();
const _highlightColor = new THREE.Color();
const _partnerColor = new THREE.Color();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _flatQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI * 0.5, 0, 0));
const _seenNetworkMachineIds = new Set<number>();

// Direction quaternions for pipe arms (geometry aligned along -Z = dir 0 North)
const ARM_QUATS: readonly THREE.Quaternion[] = [
  new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0)), // 0: North (-Z)
  new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.PI * 0.5, 0)), // 1: East (+X)
  new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0)), // 2: South (+Z)
  new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI * 0.5, 0)), // 3: West (-X)
];

function createFluidArrowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);
  // Crisp upward-pointing chevron arrow (maps to -Z = North when laid flat on XZ plane)
  ctx.beginPath();
  ctx.moveTo(32, 8);
  ctx.lineTo(54, 34);
  ctx.lineTo(42, 34);
  ctx.lineTo(42, 56);
  ctx.lineTo(22, 56);
  ctx.lineTo(22, 34);
  ctx.lineTo(10, 34);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#0f172a';
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function writeDashedSegment(
  buf: Float32Array,
  vertOffset: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number
): number {
  const dx = bx - ax;
  const dz = bz - az;
  let outIdx = vertOffset * 3;
  for (let d = 0; d < DASHES_PER_LINK; d++) {
    const t0 = (d + 0.12) / DASHES_PER_LINK;
    const t1 = (d + 0.72) / DASHES_PER_LINK;
    buf[outIdx++] = ax + dx * t0;
    buf[outIdx++] = ay;
    buf[outIdx++] = az + dz * t0;
    buf[outIdx++] = ax + dx * t1;
    buf[outIdx++] = by;
    buf[outIdx++] = az + dz * t1;
  }
  return vertOffset + DASHES_PER_LINK * 2;
}

function mergeFluidGeoParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIndices = 0;
  for (let i = 0; i < parts.length; i++) {
    const pos = parts[i].getAttribute('position');
    const idx = parts[i].getIndex();
    totalVerts += pos.count;
    totalIndices += idx ? idx.count : pos.count;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const indices =
    totalVerts > 65535 ? new Uint32Array(totalIndices) : new Uint16Array(totalIndices);
  let vOff = 0;
  let iOff = 0;
  for (let i = 0; i < parts.length; i++) {
    const g = parts[i];
    const pos = g.getAttribute('position');
    let norm = g.getAttribute('normal');
    if (!norm) {
      g.computeVertexNormals();
      norm = g.getAttribute('normal');
    }
    const vc = pos.count;
    for (let v = 0; v < vc; v++) {
      const dst = (vOff + v) * 3;
      positions[dst] = pos.getX(v);
      positions[dst + 1] = pos.getY(v);
      positions[dst + 2] = pos.getZ(v);
      normals[dst] = norm.getX(v);
      normals[dst + 1] = norm.getY(v);
      normals[dst + 2] = norm.getZ(v);
    }
    const idx = g.getIndex();
    if (idx) {
      const ic = idx.count;
      for (let k = 0; k < ic; k++) indices[iOff + k] = vOff + idx.getX(k);
      iOff += ic;
    } else {
      for (let k = 0; k < vc; k++) indices[iOff + k] = vOff + k;
      iOff += vc;
    }
    vOff += vc;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Zero-allocation 3D renderer for Capytorio Factorio 2.0/2.1 fluid networks:
 * - Auto-connecting 4-way bitmask instanced pipes (central hub + N/E/S/W flanged arms)
 * - Live fluid-tinted sight-glass windows (classic) or translucent sap-dewdrops (Bio Living Vines)
 * - Dashed underground `pipe_to_ground` connector lines (existing + live hover placement preview)
 * - Fluid port arrow decals on fluid machines & hover ghosts (blue input / amber output / cyan omni)
 */
export class CapytorioFluidPipeRenderer {
  public readonly root = new THREE.Group();
  private visualTheme: CapytorioVisualTheme = 'classic';

  private readonly hubGeo: THREE.BufferGeometry;
  private readonly hubMat: THREE.MeshStandardMaterial;
  private readonly vineHubGeo: THREE.BufferGeometry;
  private readonly vineHubMat: THREE.MeshStandardMaterial;
  private readonly hubMesh: THREE.InstancedMesh;

  private readonly armGeo: THREE.BufferGeometry;
  private readonly armMat: THREE.MeshStandardMaterial;
  private readonly vineArmGeo: THREE.BufferGeometry;
  private readonly vineArmMat: THREE.MeshStandardMaterial;
  private readonly armMesh: THREE.InstancedMesh;

  private readonly portSocketGeo: THREE.BufferGeometry;
  private readonly portSocketMat: THREE.MeshStandardMaterial;
  private readonly vinePortSocketGeo: THREE.BufferGeometry;
  private readonly vinePortSocketMat: THREE.MeshStandardMaterial;
  private readonly portSocketMesh: THREE.InstancedMesh;

  private readonly windowGeo: THREE.BufferGeometry;
  private readonly windowMat: THREE.MeshStandardMaterial;
  private readonly vineWindowGeo: THREE.BufferGeometry;
  private readonly vineWindowMat: THREE.MeshStandardMaterial;
  private readonly windowMesh: THREE.InstancedMesh;

  // Live 0%..100% external vertical sight-glass fill gauges on storage tanks (1 draw call each)
  private readonly tankGaugeGlassGeo: THREE.BufferGeometry;
  private readonly tankGaugeGlassMat: THREE.MeshStandardMaterial;
  private readonly tankGaugeGlassMesh: THREE.InstancedMesh;
  private readonly tankGaugeFillGeo: THREE.BufferGeometry;
  private readonly tankGaugeFillMat: THREE.MeshStandardMaterial;
  private readonly tankGaugeFillMesh: THREE.InstancedMesh;

  private readonly linkPositions = new Float32Array(MAX_LINK_VERTS * 3);
  private readonly linkColors = new Float32Array(MAX_LINK_VERTS * 3);
  private readonly linkGeo = new THREE.BufferGeometry();
  private readonly linkMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.9,
  });
  private readonly linkLines: THREE.LineSegments;

  private readonly previewPositions = new Float32Array(MAX_PREVIEW_VERTS * 3);
  private readonly previewGeo = new THREE.BufferGeometry();
  private readonly previewMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.95,
  });
  private readonly previewLines: THREE.LineSegments;

  private readonly arrowGeo = new THREE.PlaneGeometry(0.92, 0.92);
  private readonly arrowTex: THREE.CanvasTexture | null;
  private readonly arrowMat: THREE.MeshBasicMaterial;
  private readonly arrowMesh: THREE.InstancedMesh;

  // Auto-connecting 4-way copper heat pipes (Classic) & Glowing Amber Ember-Root conduits (Bio)
  private readonly heatHubGeo: THREE.BufferGeometry;
  private readonly heatHubMat: THREE.MeshStandardMaterial;
  private readonly bioHeatHubGeo: THREE.BufferGeometry;
  private readonly bioHeatHubMat: THREE.MeshStandardMaterial;
  private readonly heatHubMesh: THREE.InstancedMesh;

  private readonly heatArmGeo: THREE.BufferGeometry;
  private readonly heatArmMat: THREE.MeshStandardMaterial;
  private readonly bioHeatArmGeo: THREE.BufferGeometry;
  private readonly bioHeatArmMat: THREE.MeshStandardMaterial;
  private readonly heatArmMesh: THREE.InstancedMesh;

  private readonly heatCoreGeo: THREE.BufferGeometry;
  private readonly bioHeatCoreGeo: THREE.BufferGeometry;
  private readonly heatCoreMat: THREE.MeshBasicMaterial;
  private readonly heatCoreMesh: THREE.InstancedMesh;

  private readonly heatArmGlowGeo: THREE.BufferGeometry;
  private readonly bioHeatArmGlowGeo: THREE.BufferGeometry;
  private readonly heatArmGlowMesh: THREE.InstancedMesh;

  // Fluid network highlight & connected underground pipe partner overlays (zero per-frame allocs)
  private readonly networkTileGeo: THREE.BufferGeometry;
  private readonly networkTileMat: THREE.MeshBasicMaterial;
  private readonly networkTileMesh: THREE.InstancedMesh;

  private readonly networkHubGlowGeo: THREE.BufferGeometry;
  private readonly networkArmGlowGeo: THREE.BufferGeometry;
  private readonly networkConduitMat: THREE.MeshBasicMaterial;
  private readonly networkHubGlowMesh: THREE.InstancedMesh;
  private readonly networkArmGlowMesh: THREE.InstancedMesh;

  private readonly networkTunnelDashGeo: THREE.BufferGeometry;
  private readonly networkTunnelDashMat: THREE.MeshBasicMaterial;
  private readonly networkTunnelDashMesh: THREE.InstancedMesh;

  private readonly partnerRingGeo: THREE.BufferGeometry;
  private readonly partnerRingMat: THREE.MeshBasicMaterial;
  private readonly partnerRingMesh: THREE.Mesh;

  private readonly partnerBeaconGeo: THREE.BufferGeometry;
  private readonly partnerBeaconMat: THREE.MeshBasicMaterial;
  private readonly partnerBeaconMesh: THREE.Mesh;

  private readonly partnerPointerMat: THREE.MeshBasicMaterial;
  private readonly partnerPointerMesh: THREE.Mesh;

  public readonly activeFocus: UndergroundPipeFocusState = createUndergroundPipeFocusScratch();
  public highlightedTileCount = 0;
  public highlightedConduitCount = 0;
  public highlightedTunnelDashCount = 0;
  public partnerHighlightVisible = false;

  /** Cached subset of fluid & heat machines rebuilt only when topologyRevision changes. */
  private cachedFluidHeatEngine: CapytorioFactoryEngine | null = null;
  private cachedFluidHeatTopoRev = -1;
  private readonly cachedFluidHeatMachines: CapytorioMachine[] = [];

  /** Static geometry dirty-cache keys (skip per-frame matrix composition & GPU uploads when clean). */
  private staticEngine: CapytorioFactoryEngine | null = null;
  private staticTopoRev = -1;
  private staticGroundRev = -1;
  private staticShowPortOverlays = false;
  private staticHoldingFluidTool = false;
  private staticHoverTool = '';
  private staticHoverGx = Number.NaN;
  private staticHoverGz = Number.NaN;
  private staticHoverDir = -1;
  private staticHoverFlipped = false;
  private staticHoverTurretDir8 = -1;
  private staticCamCellX = Number.NaN;
  private staticCamCellZ = Number.NaN;
  private staticMaxDistQ = Number.NaN;
  private staticArrowCount = 0;
  private lastArrowCountWritten = 0;
  private lastFocusActive = false;
  private tintCheckFrameCounter = 0;

  /** Parallel typed arrays tracking dynamic fluid-window & heat-pipe tints for delta-only updates. */
  private cachedWinCount = 0;
  private readonly winSourceKind = new Uint8Array(MAX_FLUID_WINDOWS); // 0 = machineId, 1 = seam segmentId
  private readonly winSourceId = new Int32Array(MAX_FLUID_WINDOWS);
  private readonly winLastHex = new Int32Array(MAX_FLUID_WINDOWS);

  private cachedTankGaugeCount = 0;
  private readonly tankGaugeMachineId = new Int32Array(512);
  private readonly tankGaugeBaseX = new Float32Array(512);
  private readonly tankGaugeBaseY = new Float32Array(512);
  private readonly tankGaugeBaseZ = new Float32Array(512);
  private readonly tankGaugeLastFillQ = new Int16Array(512);
  private readonly tankGaugeLastHex = new Int32Array(512);

  private cachedHeatHubCount = 0;
  private readonly heatHubMachineIds = new Int32Array(MAX_PIPES);
  private readonly heatHubLastQ = new Int16Array(MAX_PIPES);

  private cachedHeatArmCount = 0;
  private readonly heatArmKind = new Uint8Array(MAX_PIPE_ARMS); // 0 = machineId, 1 = linked reactor seam
  private readonly heatArmIdA = new Int32Array(MAX_PIPE_ARMS);
  private readonly heatArmIdB = new Int32Array(MAX_PIPE_ARMS);
  private readonly heatArmLastQ = new Int16Array(MAX_PIPE_ARMS);

  private cachedLinkCount = 0;
  private readonly linkLastHex = new Int32Array(MAX_UNDERGROUND_LINKS);

  constructor() {
    this.root.name = 'CapytorioFluidPipeRoot';
    this.root.userData.ignoreCameraFade = true;

    // 1. Central pipe hub (flanged octagonal iron manifold + feet + bezel; Bio gnarled root-knot vine hub)
    const hubCore = new THREE.CylinderGeometry(0.42, 0.46, 0.72, 10);
    hubCore.translate(0, 0.36, 0);
    const hubFlangeTop = new THREE.CylinderGeometry(0.51, 0.51, 0.1, 10);
    hubFlangeTop.translate(0, 0.67, 0);
    const hubFlangeBot = new THREE.CylinderGeometry(0.54, 0.56, 0.12, 10);
    hubFlangeBot.translate(0, 0.06, 0);
    const hubBezel = new THREE.TorusGeometry(0.31, 0.055, 6, 12);
    hubBezel.rotateX(Math.PI * 0.5);
    hubBezel.translate(0, 0.74, 0);
    const hubFootA = new THREE.BoxGeometry(0.18, 0.14, 0.94);
    hubFootA.translate(0.36, 0.07, 0);
    const hubFootB = new THREE.BoxGeometry(0.18, 0.14, 0.94);
    hubFootB.translate(-0.36, 0.07, 0);
    this.hubGeo = mergeFluidGeoParts([hubCore, hubFlangeTop, hubFlangeBot, hubBezel, hubFootA, hubFootB]);
    this.hubMat = new THREE.MeshStandardMaterial({
      color: 0x768393,
      roughness: 0.44,
      metalness: 0.54,
      envMapIntensity: 0.55,
    });
    const vineKnotCore = new THREE.CylinderGeometry(0.42, 0.56, 0.68, 9);
    vineKnotCore.translate(0, 0.34, 0);
    const vineKnotRing = new THREE.TorusGeometry(0.48, 0.12, 6, 10);
    vineKnotRing.rotateX(Math.PI * 0.5);
    vineKnotRing.translate(0, 0.52, 0);
    const vineRootA = new THREE.SphereGeometry(0.24, 7, 5);
    vineRootA.scale(1.4, 0.55, 0.85);
    vineRootA.translate(0.42, 0.12, 0.22);
    const vineRootB = new THREE.SphereGeometry(0.24, 7, 5);
    vineRootB.scale(1.4, 0.55, 0.85);
    vineRootB.translate(-0.42, 0.12, -0.22);
    this.vineHubGeo = mergeFluidGeoParts([vineKnotCore, vineKnotRing, vineRootA, vineRootB]);
    this.vineHubMat = new THREE.MeshStandardMaterial({
      color: 0x2f7d32,
      roughness: 0.76,
      metalness: 0.04,
    });
    this.hubMesh = new THREE.InstancedMesh(this.hubGeo, this.hubMat, MAX_PIPES);
    this.hubMesh.count = 0;
    this.hubMesh.visible = false;
    this.hubMesh.castShadow = true;
    this.hubMesh.receiveShadow = true;
    this.hubMesh.frustumCulled = false;
    this.root.add(this.hubMesh);

    // 2. Directional pipe arm along -Z (flanged bolted iron pipe + Bio hollow leaf-budded living vine)
    const armLen = HALF_TILE + 0.04;
    const armBarrel = new THREE.CylinderGeometry(0.31, 0.31, armLen, 10);
    armBarrel.rotateX(Math.PI * 0.5);
    armBarrel.translate(0, PIPE_CENTER_Y, -HALF_TILE * 0.5);
    const armFlangeEnd = new THREE.CylinderGeometry(0.4, 0.4, 0.12, 10);
    armFlangeEnd.rotateX(Math.PI * 0.5);
    armFlangeEnd.translate(0, PIPE_CENTER_Y, -HALF_TILE + 0.1);
    const armClamp = new THREE.TorusGeometry(0.35, 0.05, 6, 10);
    armClamp.translate(0, PIPE_CENTER_Y, -HALF_TILE * 0.52);
    const armFoot = new THREE.BoxGeometry(0.44, 0.26, 0.16);
    armFoot.translate(0, 0.13, -HALF_TILE * 0.52);
    this.armGeo = mergeFluidGeoParts([armBarrel, armFlangeEnd, armClamp, armFoot]);
    this.armMat = new THREE.MeshStandardMaterial({
      color: 0x8e9bab,
      roughness: 0.4,
      metalness: 0.55,
      envMapIntensity: 0.55,
    });
    const vineStem = new THREE.CylinderGeometry(0.29, 0.33, armLen, 9);
    vineStem.rotateX(Math.PI * 0.5);
    vineStem.translate(0, PIPE_CENTER_Y, -HALF_TILE * 0.5);
    const vineRing = new THREE.TorusGeometry(0.33, 0.07, 6, 10);
    vineRing.translate(0, PIPE_CENTER_Y, -HALF_TILE * 0.68);
    const leafL = new THREE.SphereGeometry(0.2, 6, 5);
    leafL.scale(1.35, 0.3, 0.75);
    leafL.rotateZ(0.45);
    leafL.rotateY(0.35);
    leafL.translate(-0.34, PIPE_CENTER_Y + 0.18, -HALF_TILE * 0.48);
    const leafR = new THREE.SphereGeometry(0.2, 6, 5);
    leafR.scale(1.35, 0.3, 0.75);
    leafR.rotateZ(-0.45);
    leafR.rotateY(-0.35);
    leafR.translate(0.34, PIPE_CENTER_Y + 0.16, -HALF_TILE * 0.82);
    this.vineArmGeo = mergeFluidGeoParts([vineStem, vineRing, leafL, leafR]);
    this.vineArmMat = new THREE.MeshStandardMaterial({
      color: 0x4ca64c,
      roughness: 0.7,
      metalness: 0.04,
    });
    this.armMesh = new THREE.InstancedMesh(this.armGeo, this.armMat, MAX_PIPE_ARMS);
    this.armMesh.count = 0;
    this.armMesh.visible = false;
    this.armMesh.castShadow = true;
    this.armMesh.receiveShadow = true;
    this.armMesh.frustumCulled = false;
    this.root.add(this.armMesh);

    // 2b. Standardized building fluid port socket (Classic bolted iron/copper collar & Bio mossy bark-vine nozzle)
    // Extends from tile center (z = 0) flush to exact tile boundary (-HALF_TILE) at PIPE_CENTER_Y (0.54m)
    const sockLen = HALF_TILE + 0.02;
    const sockBarrel = new THREE.CylinderGeometry(0.32, 0.34, sockLen, 10);
    sockBarrel.rotateX(Math.PI * 0.5);
    sockBarrel.translate(0, PIPE_CENTER_Y, -HALF_TILE * 0.5);
    const sockFlange = new THREE.CylinderGeometry(0.43, 0.43, 0.14, 10);
    sockFlange.rotateX(Math.PI * 0.5);
    sockFlange.translate(0, PIPE_CENTER_Y, -HALF_TILE + 0.09);
    const sockRing = new THREE.TorusGeometry(0.36, 0.055, 6, 10);
    sockRing.translate(0, PIPE_CENTER_Y, -HALF_TILE * 0.48);
    const sockFoot = new THREE.BoxGeometry(0.48, 0.28, 0.22);
    sockFoot.translate(0, 0.14, -HALF_TILE * 0.52);
    this.portSocketGeo = mergeFluidGeoParts([sockBarrel, sockFlange, sockRing, sockFoot]);
    this.portSocketMat = new THREE.MeshStandardMaterial({
      color: 0xc27b48,
      roughness: 0.42,
      metalness: 0.58,
      envMapIntensity: 0.55,
    });

    const vSockStem = new THREE.CylinderGeometry(0.3, 0.35, sockLen, 9);
    vSockStem.rotateX(Math.PI * 0.5);
    vSockStem.translate(0, PIPE_CENTER_Y, -HALF_TILE * 0.5);
    const vSockCollar = new THREE.TorusGeometry(0.36, 0.085, 6, 10);
    vSockCollar.translate(0, PIPE_CENTER_Y, -HALF_TILE + 0.12);
    const vSockCradle = new THREE.DodecahedronGeometry(0.34, 0);
    vSockCradle.scale(1.2, 0.55, 1.0);
    vSockCradle.translate(0, 0.17, -HALF_TILE * 0.52);
    this.vinePortSocketGeo = mergeFluidGeoParts([vSockStem, vSockCollar, vSockCradle]);
    this.vinePortSocketMat = new THREE.MeshStandardMaterial({
      color: 0x3f8f3f,
      roughness: 0.72,
      metalness: 0.05,
    });

    this.portSocketMesh = new THREE.InstancedMesh(
      this.portSocketGeo,
      this.portSocketMat,
      MAX_PIPE_ARMS
    );
    this.portSocketMesh.count = 0;
    this.portSocketMesh.visible = false;
    this.portSocketMesh.castShadow = true;
    this.portSocketMesh.receiveShadow = true;
    this.portSocketMesh.frustumCulled = false;
    this.root.add(this.portSocketMesh);

    // 3. Sight-glass fluid indicator lens (classic flat glass + Bio translucent sap-dewdrop sphere)
    this.windowGeo = new THREE.CylinderGeometry(0.28, 0.3, 0.16, 10);
    this.windowMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.18,
      metalness: 0.15,
      emissive: new THREE.Color(0x111827),
      emissiveIntensity: 0.35,
    });
    this.vineWindowGeo = new THREE.SphereGeometry(0.3, 10, 8);
    this.vineWindowGeo.translate(0, 0.1, 0);
    this.vineWindowMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
      roughness: 0.14,
      metalness: 0.06,
      emissive: new THREE.Color(0x111827),
      emissiveIntensity: 0.28,
    });
    this.windowMesh = new THREE.InstancedMesh(this.windowGeo, this.windowMat, MAX_FLUID_WINDOWS);
    this.windowMesh.count = 0;
    this.windowMesh.visible = false;
    this.windowMesh.frustumCulled = false;
    this.root.add(this.windowMesh);

    // 3b. Live 0%..100% external vertical sight-glass fill gauge on every storage_tank (Classic & Bio)
    const gaugeGlassTube = new THREE.CylinderGeometry(0.18, 0.18, 1.72, 10);
    gaugeGlassTube.translate(0, 0.86, 0);
    this.tankGaugeGlassGeo = gaugeGlassTube;
    this.tankGaugeGlassMat = new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      roughness: 0.14,
      metalness: 0.18,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      envMapIntensity: 0.65,
    });
    this.tankGaugeGlassMesh = new THREE.InstancedMesh(
      this.tankGaugeGlassGeo,
      this.tankGaugeGlassMat,
      512
    );
    this.tankGaugeGlassMesh.name = 'CapytorioTankGaugeGlass';
    this.tankGaugeGlassMesh.count = 0;
    this.tankGaugeGlassMesh.visible = false;
    this.tankGaugeGlassMesh.frustumCulled = false;
    this.tankGaugeGlassMesh.renderOrder = 4;
    this.root.add(this.tankGaugeGlassMesh);

    const gaugeFillCol = new THREE.CylinderGeometry(0.135, 0.135, 1.0, 10);
    gaugeFillCol.translate(0, 0.5, 0);
    this.tankGaugeFillGeo = gaugeFillCol;
    this.tankGaugeFillMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.22,
      metalness: 0.12,
      emissive: new THREE.Color(0x1e293b),
      emissiveIntensity: 0.42,
    });
    this.tankGaugeFillMesh = new THREE.InstancedMesh(
      this.tankGaugeFillGeo,
      this.tankGaugeFillMat,
      512
    );
    this.tankGaugeFillMesh.name = 'CapytorioTankGaugeFill';
    this.tankGaugeFillMesh.count = 0;
    this.tankGaugeFillMesh.visible = false;
    this.tankGaugeFillMesh.frustumCulled = false;
    this.tankGaugeFillMesh.renderOrder = 3;
    this.root.add(this.tankGaugeFillMesh);

    // 4. Existing underground pipe links (dashed lines colored by fluid)
    this.linkGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.linkPositions, 3).setUsage(THREE.DynamicDrawUsage)
    );
    this.linkGeo.setAttribute(
      'color',
      new THREE.BufferAttribute(this.linkColors, 3).setUsage(THREE.DynamicDrawUsage)
    );
    this.linkGeo.setDrawRange(0, 0);
    this.linkLines = new THREE.LineSegments(this.linkGeo, this.linkMat);
    this.linkLines.frustumCulled = false;
    this.root.add(this.linkLines);

    // 5. Hover preview underground pipe partner link
    this.previewGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.previewPositions, 3).setUsage(THREE.DynamicDrawUsage)
    );
    this.previewGeo.setDrawRange(0, 0);
    this.previewLines = new THREE.LineSegments(this.previewGeo, this.previewMat);
    this.previewLines.frustumCulled = false;
    this.root.add(this.previewLines);

    // 6. Fluid port arrow decals (Alt-mode & fluid-placement overlay)
    this.arrowTex = createFluidArrowTexture();
    this.arrowMat = new THREE.MeshBasicMaterial({
      map: this.arrowTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.arrowMesh = new THREE.InstancedMesh(this.arrowGeo, this.arrowMat, MAX_PORT_ARROWS);
    this.arrowMesh.count = 0;
    this.arrowMesh.visible = false;
    this.arrowMesh.frustumCulled = false;
    this.root.add(this.arrowMesh);

    // 7. Ground-level ribbed copper Heat Pipe hub (Classic) + Bio gnarled Ember-Root knot hub
    const heatHubParts: THREE.BufferGeometry[] = [];
    const heatHubBase = new THREE.BoxGeometry(1.18, 0.14, 1.18);
    heatHubBase.translate(0, 0.07, 0);
    heatHubParts.push(heatHubBase);
    const heatHubCap = new THREE.BoxGeometry(0.96, 0.08, 0.96);
    heatHubCap.translate(0, 0.14, 0);
    heatHubParts.push(heatHubCap);
    for (const bx of [-0.46, 0.46]) {
      for (const bz of [-0.46, 0.46]) {
        const bolt = new THREE.CylinderGeometry(0.07, 0.07, 0.12, 6);
        bolt.translate(bx, 0.16, bz);
        heatHubParts.push(bolt);
      }
    }
    this.heatHubGeo = mergeFluidGeoParts(heatHubParts);
    this.heatHubMat = new THREE.MeshStandardMaterial({
      color: 0xd47d42,
      roughness: 0.38,
      metalness: 0.58,
      envMapIntensity: 0.55,
    });
    const emberKnotCenter = new THREE.CylinderGeometry(0.46, 0.62, 0.24, 9);
    emberKnotCenter.translate(0, 0.12, 0);
    const emberToeParts: THREE.BufferGeometry[] = [emberKnotCenter];
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const toe = new THREE.SphereGeometry(0.24, 7, 5);
      toe.scale(1.45, 0.55, 0.85);
      toe.rotateY(-a);
      toe.translate(Math.cos(a) * 0.48, 0.09, Math.sin(a) * 0.48);
      emberToeParts.push(toe);
    }
    this.bioHeatHubGeo = mergeFluidGeoParts(emberToeParts);
    this.bioHeatHubMat = new THREE.MeshStandardMaterial({
      color: 0x4b2e19,
      roughness: 0.86,
      metalness: 0.06,
    });
    this.heatHubMesh = new THREE.InstancedMesh(this.heatHubGeo, this.heatHubMat, MAX_PIPES);
    this.heatHubMesh.count = 0;
    this.heatHubMesh.visible = false;
    this.heatHubMesh.castShadow = true;
    this.heatHubMesh.receiveShadow = true;
    this.heatHubMesh.frustumCulled = false;
    this.root.add(this.heatHubMesh);

    // 8. Directional Heat Pipe arm along -Z (Classic finned copper radiator + Bio ground-hugging ember-root tendril)
    const heatArmLen = HALF_TILE + 0.06;
    const heatArmParts: THREE.BufferGeometry[] = [];
    const heatArmBar = new THREE.BoxGeometry(0.8, 0.15, heatArmLen);
    heatArmBar.translate(0, 0.075, -HALF_TILE * 0.5);
    heatArmParts.push(heatArmBar);
    for (const fz of [-0.36, -0.68, -1.0]) {
      const fin = new THREE.BoxGeometry(0.94, 0.18, 0.1);
      fin.translate(0, 0.09, fz);
      heatArmParts.push(fin);
    }
    this.heatArmGeo = mergeFluidGeoParts(heatArmParts);
    this.heatArmMat = new THREE.MeshStandardMaterial({
      color: 0xe08d4f,
      roughness: 0.36,
      metalness: 0.58,
      envMapIntensity: 0.55,
    });
    const emberTrunk = new THREE.CylinderGeometry(0.24, 0.3, heatArmLen, 8);
    emberTrunk.rotateX(Math.PI * 0.5);
    emberTrunk.scale(1.18, 0.72, 1.0);
    emberTrunk.translate(0, 0.13, -HALF_TILE * 0.5);
    const emberBarkRingA = new THREE.TorusGeometry(0.26, 0.065, 6, 9);
    emberBarkRingA.scale(1.15, 0.72, 1.0);
    emberBarkRingA.translate(0, 0.14, -HALF_TILE * 0.35);
    const emberBarkRingB = new THREE.TorusGeometry(0.25, 0.06, 6, 9);
    emberBarkRingB.scale(1.15, 0.72, 1.0);
    emberBarkRingB.translate(0, 0.14, -HALF_TILE * 0.78);
    this.bioHeatArmGeo = mergeFluidGeoParts([emberTrunk, emberBarkRingA, emberBarkRingB]);
    this.bioHeatArmMat = new THREE.MeshStandardMaterial({
      color: 0x5c381f,
      roughness: 0.84,
      metalness: 0.06,
    });
    this.heatArmMesh = new THREE.InstancedMesh(this.heatArmGeo, this.heatArmMat, MAX_PIPE_ARMS);
    this.heatArmMesh.count = 0;
    this.heatArmMesh.visible = false;
    this.heatArmMesh.castShadow = true;
    this.heatArmMesh.receiveShadow = true;
    this.heatArmMesh.frustumCulled = false;
    this.root.add(this.heatArmMesh);

    // 9. Per-instance glowing thermal core & arm vein (Classic flat plate + Bio faceted amber ember-sap vein)
    this.heatCoreGeo = new THREE.BoxGeometry(0.64, 0.05, 0.64);
    this.heatCoreGeo.translate(0, 0.175, 0);
    this.bioHeatCoreGeo = new THREE.OctahedronGeometry(0.32, 0);
    this.bioHeatCoreGeo.scale(1.12, 0.52, 1.12);
    this.bioHeatCoreGeo.translate(0, 0.25, 0);
    this.heatCoreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
    });
    this.heatCoreMesh = new THREE.InstancedMesh(this.heatCoreGeo, this.heatCoreMat, MAX_PIPES);
    this.heatCoreMesh.count = 0;
    this.heatCoreMesh.visible = false;
    this.heatCoreMesh.frustumCulled = false;
    this.root.add(this.heatCoreMesh);

    this.heatArmGlowGeo = new THREE.BoxGeometry(0.36, 0.05, HALF_TILE + 0.04);
    this.heatArmGlowGeo.translate(0, 0.175, -HALF_TILE * 0.5);
    this.bioHeatArmGlowGeo = new THREE.CylinderGeometry(0.14, 0.15, HALF_TILE + 0.06, 7);
    this.bioHeatArmGlowGeo.rotateX(Math.PI * 0.5);
    this.bioHeatArmGlowGeo.scale(1.2, 0.65, 1.0);
    this.bioHeatArmGlowGeo.translate(0, 0.26, -HALF_TILE * 0.5);
    this.heatArmGlowMesh = new THREE.InstancedMesh(
      this.heatArmGlowGeo,
      this.heatCoreMat,
      MAX_PIPE_ARMS
    );
    this.heatArmGlowMesh.count = 0;
    this.heatArmGlowMesh.visible = false;
    this.heatArmGlowMesh.frustumCulled = false;
    this.root.add(this.heatArmGlowMesh);

    // 10. Highlighted fluid network ground footprint pads (zero-allocation InstancedMesh)
    this.networkTileGeo = new THREE.PlaneGeometry(1, 1);
    this.networkTileMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.networkTileMesh = new THREE.InstancedMesh(
      this.networkTileGeo,
      this.networkTileMat,
      MAX_NETWORK_TILES
    );
    this.networkTileMesh.count = 0;
    this.networkTileMesh.visible = false;
    this.networkTileMesh.frustumCulled = false;
    this.networkTileMesh.renderOrder = 6;
    this.networkTileMesh.userData.ignoreCameraFade = true;
    this.root.add(this.networkTileMesh);

    // 11. Highlighted fluid network glowing pipe hub caps & arm spines
    this.networkHubGlowGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.08, 12);
    this.networkHubGlowGeo.translate(0, 0.98, 0);
    this.networkArmGlowGeo = new THREE.BoxGeometry(0.32, 0.07, HALF_TILE + 0.06);
    this.networkArmGlowGeo.translate(0, 0.89, -HALF_TILE * 0.5);
    this.networkConduitMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.networkHubGlowMesh = new THREE.InstancedMesh(
      this.networkHubGlowGeo,
      this.networkConduitMat,
      MAX_NETWORK_TILES
    );
    this.networkHubGlowMesh.count = 0;
    this.networkHubGlowMesh.visible = false;
    this.networkHubGlowMesh.frustumCulled = false;
    this.networkHubGlowMesh.renderOrder = 8;
    this.networkHubGlowMesh.userData.ignoreCameraFade = true;
    this.root.add(this.networkHubGlowMesh);

    this.networkArmGlowMesh = new THREE.InstancedMesh(
      this.networkArmGlowGeo,
      this.networkConduitMat,
      MAX_PIPE_ARMS
    );
    this.networkArmGlowMesh.count = 0;
    this.networkArmGlowMesh.visible = false;
    this.networkArmGlowMesh.frustumCulled = false;
    this.networkArmGlowMesh.renderOrder = 8;
    this.networkArmGlowMesh.userData.ignoreCameraFade = true;
    this.root.add(this.networkArmGlowMesh);

    // 12. Solid 3D glowing dashes along highlighted underground pipe spans
    this.networkTunnelDashGeo = new THREE.BoxGeometry(0.3, 0.09, 0.84);
    this.networkTunnelDashMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    this.networkTunnelDashMesh = new THREE.InstancedMesh(
      this.networkTunnelDashGeo,
      this.networkTunnelDashMat,
      MAX_NETWORK_TUNNEL_DASHES
    );
    this.networkTunnelDashMesh.count = 0;
    this.networkTunnelDashMesh.visible = false;
    this.networkTunnelDashMesh.frustumCulled = false;
    this.networkTunnelDashMesh.renderOrder = 9;
    this.networkTunnelDashMesh.userData.ignoreCameraFade = true;
    this.root.add(this.networkTunnelDashMesh);

    // 13. Connected partner underground pipe halo ring, vertical beacon collar & directional chevron
    this.partnerRingGeo = new THREE.RingGeometry(0.96, 1.38, 32);
    this.partnerRingGeo.rotateX(-Math.PI * 0.5);
    this.partnerRingMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.partnerRingMesh = new THREE.Mesh(this.partnerRingGeo, this.partnerRingMat);
    this.partnerRingMesh.visible = false;
    this.partnerRingMesh.renderOrder = 10;
    this.partnerRingMesh.userData.ignoreCameraFade = true;
    this.root.add(this.partnerRingMesh);

    this.partnerBeaconGeo = new THREE.CylinderGeometry(0.92, 1.12, 1.45, 24, 1, true);
    this.partnerBeaconGeo.translate(0, 0.725, 0);
    this.partnerBeaconMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.partnerBeaconMesh = new THREE.Mesh(this.partnerBeaconGeo, this.partnerBeaconMat);
    this.partnerBeaconMesh.visible = false;
    this.partnerBeaconMesh.renderOrder = 10;
    this.partnerBeaconMesh.userData.ignoreCameraFade = true;
    this.root.add(this.partnerBeaconMesh);

    this.partnerPointerMat = new THREE.MeshBasicMaterial({
      map: this.arrowTex,
      color: 0xfef08a,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.partnerPointerMesh = new THREE.Mesh(this.arrowGeo, this.partnerPointerMat);
    this.partnerPointerMesh.visible = false;
    this.partnerPointerMesh.renderOrder = 11;
    this.partnerPointerMesh.userData.ignoreCameraFade = true;
    this.root.add(this.partnerPointerMesh);
  }

  public sync(
    engine: CapytorioFactoryEngine,
    camX: number,
    camZ: number,
    maxVisibleDist: number,
    timeSec: number = 0
  ): void {
    timeSec = Number.isFinite(timeSec) ? timeSec : 0;
    engine.ensureFluidNetworkSynced();
    engine.ensureHeatNetworkSynced();
    const fluidNet = engine.fluidNetwork;
    const heatNet = engine.heatNetwork;
    const checkDist = Number.isFinite(maxVisibleDist) && maxVisibleDist > 0;
    const maxDistSq = checkDist ? maxVisibleDist * maxVisibleDist : Infinity;

    const holdingFluidTool =
      engine.clipboardToolState === 'off' &&
      isCapytorioFluidEntityVariant(engine.selectedTool);
    const showPortOverlays = engine.altModeEnabled || holdingFluidTool;

    const camCellX = checkDist ? Math.round(camX / 16) : 0;
    const camCellZ = checkDist ? Math.round(camZ / 16) : 0;
    const maxDistQ = checkDist ? Math.round(maxVisibleDist / 8) : -1;
    const paddedMaxDist = checkDist ? maxVisibleDist + 24 : Infinity;
    const paddedMaxDistSq = checkDist ? paddedMaxDist * paddedMaxDist : Infinity;

    const hoverChanged =
      holdingFluidTool &&
      (engine.selectedTool !== this.staticHoverTool ||
        engine.hoveredGx !== this.staticHoverGx ||
        engine.hoveredGz !== this.staticHoverGz ||
        engine.selectedDir !== this.staticHoverDir ||
        Boolean(engine.selectedFlipped) !== this.staticHoverFlipped ||
        (engine.selectedTurretDir8 ?? -1) !== this.staticHoverTurretDir8);

    const staticDirty =
      engine !== this.staticEngine ||
      engine.topologyRevision !== this.staticTopoRev ||
      engine.groundHeightRevision !== this.staticGroundRev ||
      showPortOverlays !== this.staticShowPortOverlays ||
      holdingFluidTool !== this.staticHoldingFluidTool ||
      hoverChanged ||
      camCellX !== this.staticCamCellX ||
      camCellZ !== this.staticCamCellZ ||
      maxDistQ !== this.staticMaxDistQ;

    let arrowCount = this.staticArrowCount;

    if (staticDirty) {
      this.staticEngine = engine;
      this.staticTopoRev = engine.topologyRevision;
      this.staticGroundRev = engine.groundHeightRevision;
      this.staticShowPortOverlays = showPortOverlays;
      this.staticHoldingFluidTool = holdingFluidTool;
      this.staticHoverTool = holdingFluidTool ? engine.selectedTool : '';
      this.staticHoverGx = holdingFluidTool ? engine.hoveredGx : Number.NaN;
      this.staticHoverGz = holdingFluidTool ? engine.hoveredGz : Number.NaN;
      this.staticHoverDir = holdingFluidTool ? engine.selectedDir : -1;
      this.staticHoverFlipped = holdingFluidTool ? Boolean(engine.selectedFlipped) : false;
      this.staticHoverTurretDir8 = holdingFluidTool ? (engine.selectedTurretDir8 ?? -1) : -1;
      this.staticCamCellX = camCellX;
      this.staticCamCellZ = camCellZ;
      this.staticMaxDistQ = maxDistQ;

      let hubCount = 0;
      let armCount = 0;
      let portSocketCount = 0;
      let winCount = 0;
      let tankGaugeCount = 0;
      arrowCount = 0;
      let heatHubCount = 0;
      let heatArmCount = 0;

      if (
        engine !== this.cachedFluidHeatEngine ||
        engine.topologyRevision !== this.cachedFluidHeatTopoRev
      ) {
        this.cachedFluidHeatEngine = engine;
        this.cachedFluidHeatTopoRev = engine.topologyRevision;
        this.cachedFluidHeatMachines.length = 0;
        for (const m of engine.machines.values()) {
          const v = m.variantItemId;
          if (!v) continue;
          if (v === 'heat_pipe') {
            this.cachedFluidHeatMachines.push(m);
            continue;
          }
          if (!isCapytorioFluidEntityVariant(v)) continue;
          if (
            (v === 'electric_mining_drill' || v === 'big_mining_drill') &&
            !engine.doesMiningDrillRequireFluid(m.gx, m.gz, v)
          ) {
            continue;
          }
          this.cachedFluidHeatMachines.push(m);
        }
      }

      for (let mi = 0; mi < this.cachedFluidHeatMachines.length; mi++) {
        const m = this.cachedFluidHeatMachines[mi];
        const v = m.variantItemId!;

        if (v === 'heat_pipe') {
          const wx = capytorioGridToWorldX(m.gx);
          const wz = capytorioGridToWorldZ(m.gz);
          if (checkDist) {
            const dx = wx - camX;
            const dz = wz - camZ;
            if (dx * dx + dz * dz > paddedMaxDistSq) continue;
          }

          const heatGroundY = engine.getMachineGroundHeight(m);
          const tempC = heatNet.getMachineTemperatureC(m.id);
          const heat01 = Math.max(0, Math.min(1, (tempC - 15) / 985));
          const heatQ = Math.round(heat01 * 100);
          _color.setRGB(
            0.34 + heat01 * 0.66,
            0.21 + heat01 * heat01 * 0.65,
            0.14 + heat01 * heat01 * heat01 * 0.42
          );

          if (heatHubCount < MAX_PIPES) {
            _pos.set(wx, heatGroundY, wz);
            _quat.identity();
            _scale.set(1, 1, 1);
            _mat4.compose(_pos, _quat, _scale);
            this.heatHubMesh.setMatrixAt(heatHubCount, _mat4);
            this.heatCoreMesh.setMatrixAt(heatHubCount, _mat4);
            this.heatCoreMesh.setColorAt(heatHubCount, _color);
            this.heatHubMachineIds[heatHubCount] = m.id;
            this.heatHubLastQ[heatHubCount] = heatQ;
            heatHubCount++;
          }

          const heatMask = heatNet.getHeatPipeNeighborMask(m.id);
          const buildingMask = heatNet.getHeatPipeBuildingNeighborMask(m.id);
          for (let dir = 0; dir < 4; dir++) {
            if ((heatMask & (1 << dir)) === 0) continue;
            if (heatArmCount >= MAX_PIPE_ARMS) break;
            _pos.set(wx, heatGroundY, wz);
            const armScaleZ = (buildingMask & (1 << dir)) !== 0 ? 1.18 : 1.0;
            _scale.set(1, 1, armScaleZ);
            _mat4.compose(_pos, ARM_QUATS[dir], _scale);
            this.heatArmMesh.setMatrixAt(heatArmCount, _mat4);
            this.heatArmGlowMesh.setMatrixAt(heatArmCount, _mat4);
            this.heatArmGlowMesh.setColorAt(heatArmCount, _color);
            this.heatArmKind[heatArmCount] = 0;
            this.heatArmIdA[heatArmCount] = m.id;
            this.heatArmIdB[heatArmCount] = -1;
            this.heatArmLastQ[heatArmCount] = heatQ;
            heatArmCount++;
          }
          continue;
        }

        if (!isCapytorioFluidEntityVariant(v)) continue;

        const wx = capytorioGridToWorldX(m.gx);
        const wz = capytorioGridToWorldZ(m.gz);
        if (checkDist) {
          const dx = wx - camX;
          const dz = wz - camZ;
          if (dx * dx + dz * dz > paddedMaxDistSq) continue;
        }

        const primaryFluidId = fluidNet.getPrimaryFluidIdForMachine(m.id);
        const winHex = primaryFluidId ? CAPYTORIO_FLUID_SPECS[primaryFluidId].colorHex : 0x283545;
        _color.setHex(winHex);

        const pipeGroundY = engine.getMachineGroundHeight(m);

        if (v === 'pipe') {
          if (hubCount < MAX_PIPES) {
            _pos.set(wx, pipeGroundY, wz);
            _quat.identity();
            _scale.set(1, 1, 1);
            _mat4.compose(_pos, _quat, _scale);
            this.hubMesh.setMatrixAt(hubCount, _mat4);
            hubCount++;
          }

          if (winCount < MAX_FLUID_WINDOWS) {
            _pos.set(wx, pipeGroundY + 0.74, wz);
            _quat.identity();
            _scale.set(1, 1, 1);
            _mat4.compose(_pos, _quat, _scale);
            this.windowMesh.setMatrixAt(winCount, _mat4);
            this.windowMesh.setColorAt(winCount, _color);
            this.winSourceKind[winCount] = 0;
            this.winSourceId[winCount] = m.id;
            this.winLastHex[winCount] = winHex;
            winCount++;
          }

          const mask = fluidNet.getPipeNeighborMask(m.id);
          for (let dir = 0; dir < 4; dir++) {
            if ((mask & (1 << dir)) === 0) continue;
            if (armCount >= MAX_PIPE_ARMS) break;
            _pos.set(wx, pipeGroundY, wz);
            _scale.set(1, 1, 1);
            _mat4.compose(_pos, ARM_QUATS[dir], _scale);
            this.armMesh.setMatrixAt(armCount, _mat4);
            armCount++;
          }
        } else if (v === 'pipe_to_ground' || v === 'storage_tank' || v === 'pump') {
          if (winCount < MAX_FLUID_WINDOWS) {
            if (v === 'storage_tank') {
              // Centered atop the 3x3 tank dome
              const tcx = capytorioGridToWorldX(m.gx + 1);
              const tcz = capytorioGridToWorldZ(m.gz + 1);
              _pos.set(tcx, pipeGroundY + 2.38, tcz);
              _scale.set(2.4, 1.3, 2.4);
            } else if (v === 'pump') {
              const fp = engine.getMachineFootprint(m);
              const pcx = capytorioGridToWorldX(m.gx + (fp.width - 1) * 0.5);
              const pcz = capytorioGridToWorldZ(m.gz + (fp.height - 1) * 0.5);
              _pos.set(pcx, pipeGroundY + 1.02, pcz);
              _scale.set(0.95, 0.9, 0.95);
            } else {
              _pos.set(wx, pipeGroundY + 0.88, wz);
              _scale.set(0.75, 0.75, 0.75);
            }
            _quat.identity();
            _mat4.compose(_pos, _quat, _scale);
            this.windowMesh.setMatrixAt(winCount, _mat4);
            this.windowMesh.setColorAt(winCount, _color);
            this.winSourceKind[winCount] = 0;
            this.winSourceId[winCount] = m.id;
            this.winLastHex[winCount] = winHex;
            winCount++;
          }
          if (v === 'storage_tank' && tankGaugeCount < 512) {
            const tcx = capytorioGridToWorldX(m.gx + 1);
            const tcz = capytorioGridToWorldZ(m.gz + 1);
            const gxPos = tcx;
            const gyPos = pipeGroundY + 0.36;
            const gzPos = tcz + 2.88;
            const fill01 = fluidNet.getMachineFluidFillFraction(m.id);
            const fillQ = Math.round(fill01 * 100);
            const fillH = 0.06 + 1.58 * fill01;
            _quat.identity();
            _pos.set(gxPos, gyPos, gzPos);
            _scale.set(1, 1, 1);
            _mat4.compose(_pos, _quat, _scale);
            this.tankGaugeGlassMesh.setMatrixAt(tankGaugeCount, _mat4);

            _pos.set(gxPos, gyPos + 0.04, gzPos);
            _scale.set(1, fillH, 1);
            _mat4.compose(_pos, _quat, _scale);
            this.tankGaugeFillMesh.setMatrixAt(tankGaugeCount, _mat4);
            this.tankGaugeFillMesh.setColorAt(tankGaugeCount, _color);

            this.tankGaugeMachineId[tankGaugeCount] = m.id;
            this.tankGaugeBaseX[tankGaugeCount] = gxPos;
            this.tankGaugeBaseY[tankGaugeCount] = gyPos + 0.04;
            this.tankGaugeBaseZ[tankGaugeCount] = gzPos;
            this.tankGaugeLastFillQ[tankGaugeCount] = fillQ;
            this.tankGaugeLastHex[tankGaugeCount] = winHex;
            tankGaugeCount++;
          }
        }

        // Standardized physical port sockets + optional Alt-mode fluid port arrows on every non-pipe fluid entity
        const needsSockets = v !== 'pipe' && v !== 'pipe_to_ground';
        const needsArrows = showPortOverlays && v !== 'pipe' && arrowCount < MAX_PORT_ARROWS;
        if (needsSockets || needsArrows) {
          const templates = getMachineFluidBoxTemplates(
            m.type,
            v,
            m.gx,
            m.gz,
            m.dir,
            m.recipeId,
            engine.surfaceId,
            v === 'electric_mining_drill' || v === 'big_mining_drill'
              ? engine.doesMiningDrillRequireFluid(m.gx, m.gz, v)
              : true,
            Boolean(m.flipped),
            v === 'flamethrower_turret' ? m.turretDir8 : undefined
          );
          for (let ti = 0; ti < templates.length; ti++) {
            const tpl = templates[ti];
            const arrowColorHex =
              tpl.filterFluidId
                ? CAPYTORIO_FLUID_SPECS[tpl.filterFluidId].colorHex
                : tpl.role === 'output'
                  ? 0xf59e0b
                  : tpl.role === 'input'
                    ? 0x38bdf8
                    : 0x94a3b8;
            _color.setHex(arrowColorHex);
            for (let pi = 0; pi < tpl.ports.length; pi++) {
              const p = tpl.ports[pi];
              const portWx = capytorioGridToWorldX(p.gx);
              const portWz = capytorioGridToWorldZ(p.gz);
              if (needsSockets && portSocketCount < MAX_PIPE_ARMS) {
                _pos.set(portWx, pipeGroundY, portWz);
                _scale.set(1, 1, 1);
                _mat4.compose(_pos, ARM_QUATS[p.outDir], _scale);
                this.portSocketMesh.setMatrixAt(portSocketCount, _mat4);
                portSocketCount++;
              }
              if (needsArrows && arrowCount < MAX_PORT_ARROWS) {
                if (fluidNet.isPortConnected(p.gx, p.gz, p.outDir)) continue;
                const px = portWx + DIR_DX[p.outDir] * (HALF_TILE * 0.86);
                const pz = portWz + DIR_DZ[p.outDir] * (HALF_TILE * 0.86);
                // Input arrows point INTO the machine (opposite outDir); outputs point OUT along outDir
                const arrowDir: CapytorioDirection =
                  tpl.role === 'input' ? (((p.outDir + 2) & 3) as CapytorioDirection) : p.outDir;
                _pos.set(px, pipeGroundY + 0.14, pz);
                _euler.set(-Math.PI * 0.5, -arrowDir * (Math.PI * 0.5), 0, 'YXZ');
                _quat.setFromEuler(_euler);
                _scale.set(1, 1, 1);
                _mat4.compose(_pos, _quat, _scale);
                this.arrowMesh.setMatrixAt(arrowCount, _mat4);
                this.arrowMesh.setColorAt(arrowCount, _color);
                arrowCount++;
              }
            }
          }
        }
      }

      // 3a. Render automatic physical iron/vine pipe couplings across connected fluid building seams
      // (Non-pipe buildings already emit standardized portSocketMesh flush to ±HALF_TILE, so only pipe_to_ground
      // needs an extra seam arm; direct building-to-building seams add a central coupling collar + sight-glass.)
      const connectedFluidSeams = fluidNet.getConnectedBuildingSeams();
      for (let si = 0; si < connectedFluidSeams.length; si++) {
        const seam = connectedFluidSeams[si];
        const wxA = capytorioGridToWorldX(seam.ax);
        const wzA = capytorioGridToWorldZ(seam.az);
        if (checkDist) {
          const dxC = wxA - camX;
          const dzC = wzA - camZ;
          if (dxC * dxC + dzC * dzC > paddedMaxDistSq) continue;
        }

        const wxB = capytorioGridToWorldX(seam.bx);
        const wzB = capytorioGridToWorldZ(seam.bz);
        const seg = fluidNet.getSegmentById(seam.segmentId);
        const seamFluidId = seg && seg.amount > 1e-4 ? seg.fluidId : null;
        const seamHex = seamFluidId ? CAPYTORIO_FLUID_SPECS[seamFluidId].colorHex : 0x283545;
        _color.setHex(seamHex);

        if (!seam.isPipeA && armCount < MAX_PIPE_ARMS) {
          const machA = engine.getMachineAt(seam.ax, seam.az);
          if (machA && machA.variantItemId === 'pipe_to_ground') {
            const gA = engine.getMachineGroundHeight(machA);
            _pos.set(wxA - DIR_DX[seam.dirA] * 0.14, gA, wzA - DIR_DZ[seam.dirA] * 0.14);
            _scale.set(1, 1, 1.12);
            _mat4.compose(_pos, ARM_QUATS[seam.dirA], _scale);
            this.armMesh.setMatrixAt(armCount, _mat4);
            armCount++;
          }
        }
        if (!seam.isPipeB && armCount < MAX_PIPE_ARMS) {
          const machB = engine.getMachineAt(seam.bx, seam.bz);
          if (machB && machB.variantItemId === 'pipe_to_ground') {
            const gB = engine.getMachineGroundHeight(machB);
            _pos.set(wxB - DIR_DX[seam.dirB] * 0.14, gB, wzB - DIR_DZ[seam.dirB] * 0.14);
            _scale.set(1, 1, 1.12);
            _mat4.compose(_pos, ARM_QUATS[seam.dirB], _scale);
            this.armMesh.setMatrixAt(armCount, _mat4);
            armCount++;
          }
        }

        // On direct building-to-building connections, place a central flanged manifold collar + fluid sight-glass
        if (!seam.isPipeA && !seam.isPipeB) {
          const midX = (wxA + wxB) * 0.5;
          const midZ = (wzA + wzB) * 0.5;
          const machA = engine.getMachineAt(seam.ax, seam.az);
          const machB = engine.getMachineAt(seam.bx, seam.bz);
          const gA = machA ? engine.getMachineGroundHeight(machA) : 0;
          const gB = machB ? engine.getMachineGroundHeight(machB) : gA;
          const seamGroundY = machA && machB ? (gA + gB) * 0.5 : gA;
          if (hubCount < MAX_PIPES) {
            _pos.set(midX, seamGroundY, midZ);
            _quat.identity();
            _scale.set(0.84, 0.92, 0.84);
            _mat4.compose(_pos, _quat, _scale);
            this.hubMesh.setMatrixAt(hubCount, _mat4);
            hubCount++;
          }
          if (winCount < MAX_FLUID_WINDOWS) {
            _pos.set(midX, seamGroundY + 0.68, midZ);
            _quat.identity();
            _scale.set(0.84, 0.92, 0.84);
            _mat4.compose(_pos, _quat, _scale);
            this.windowMesh.setMatrixAt(winCount, _mat4);
            this.windowMesh.setColorAt(winCount, _color);
            this.winSourceKind[winCount] = 1;
            this.winSourceId[winCount] = seam.segmentId;
            this.winLastHex[winCount] = seamHex;
            winCount++;
          }
        }
      }

      // Also render fluid port arrows for the live hover placement ghost!
      if (holdingFluidTool && arrowCount < MAX_PORT_ARROWS) {
        const spec = resolveCapytorioPlaceableSpec(engine.selectedTool);
        if (spec && engine.selectedTool !== 'pipe') {
          const anchor = getCapytorioPlacementAnchor(
            engine.hoveredGx,
            engine.hoveredGz,
            engine.selectedTool,
            engine.selectedDir
          );
          const templates = getMachineFluidBoxTemplates(
            spec.baseType,
            engine.selectedTool,
            anchor.gx,
            anchor.gz,
            engine.selectedDir,
            undefined,
            engine.surfaceId,
            engine.selectedTool === 'electric_mining_drill' ||
              engine.selectedTool === 'big_mining_drill'
              ? engine.doesMiningDrillRequireFluid(anchor.gx, anchor.gz, engine.selectedTool)
              : true,
            engine.selectedFlipped,
            engine.selectedTool === 'flamethrower_turret' ? engine.selectedTurretDir8 : undefined
          );
          for (let ti = 0; ti < templates.length; ti++) {
            const tpl = templates[ti];
            const arrowColorHex =
              tpl.filterFluidId
                ? CAPYTORIO_FLUID_SPECS[tpl.filterFluidId].colorHex
                : tpl.role === 'output'
                  ? 0xfbbf24
                  : 0x7dd3fc;
            _color.setHex(arrowColorHex);
            for (let pi = 0; pi < tpl.ports.length; pi++) {
              if (arrowCount >= MAX_PORT_ARROWS) break;
              const p = tpl.ports[pi];
              const px = capytorioGridToWorldX(p.gx) + DIR_DX[p.outDir] * (HALF_TILE * 0.92);
              const pz = capytorioGridToWorldZ(p.gz) + DIR_DZ[p.outDir] * (HALF_TILE * 0.92);
              const arrowDir: CapytorioDirection =
                tpl.role === 'input' ? (((p.outDir + 2) & 3) as CapytorioDirection) : p.outDir;
              _pos.set(px, 0.22, pz);
              _euler.set(-Math.PI * 0.5, -arrowDir * (Math.PI * 0.5), 0, 'YXZ');
              _quat.setFromEuler(_euler);
              _scale.set(1.15, 1.15, 1.15);
              _mat4.compose(_pos, _quat, _scale);
              this.arrowMesh.setMatrixAt(arrowCount, _mat4);
              this.arrowMesh.setColorAt(arrowCount, _color);
              arrowCount++;
            }
          }
        }
      }

      // 3b. Render 3 glowing ground-level copper heat-pipe bridges across every seam between adjacent aligned Nuclear Reactors
      const linkedSeams = heatNet.getLinkedReactorSeams();
      for (let si = 0; si < linkedSeams.length; si++) {
        const seam = linkedSeams[si];
        const avgTemp =
          0.5 *
          (heatNet.getNodeTemperatureByIndex(seam.nodeIdxA) +
            heatNet.getNodeTemperatureByIndex(seam.nodeIdxB));
        const heat01 = Math.max(0, Math.min(1, (avgTemp - 15) / 985));
        const heatQ = Math.round(heat01 * 100);
        _color.setRGB(
          0.38 + heat01 * 0.62,
          0.23 + heat01 * heat01 * 0.63,
          0.15 + heat01 * heat01 * heat01 * 0.42
        );
        for (let oi = 0; oi < 3; oi++) {
          const off = oi * 2;
          if (heatArmCount + 2 > MAX_PIPE_ARMS) break;
          const ax = seam.axis === 'x' ? seam.gxA + 4 : seam.gxA + off;
          const az = seam.axis === 'x' ? seam.gzA + off : seam.gzA + 4;
          const bx = seam.axis === 'x' ? seam.gxA + 5 : seam.gxA + off;
          const bz = seam.axis === 'x' ? seam.gzA + off : seam.gzA + 5;
          const wxA = capytorioGridToWorldX(ax);
          const wzA = capytorioGridToWorldZ(az);
          if (checkDist) {
            const dxC = wxA - camX;
            const dzC = wzA - camZ;
            if (dxC * dxC + dzC * dzC > paddedMaxDistSq) continue;
          }

          const dirA = seam.axis === 'x' ? 1 : 2;
          const dirB = seam.axis === 'x' ? 3 : 0;
          _scale.set(1, 1, 1.06);

          _pos.set(wxA, 0, wzA);
          _mat4.compose(_pos, ARM_QUATS[dirA], _scale);
          this.heatArmMesh.setMatrixAt(heatArmCount, _mat4);
          this.heatArmGlowMesh.setMatrixAt(heatArmCount, _mat4);
          this.heatArmGlowMesh.setColorAt(heatArmCount, _color);
          this.heatArmKind[heatArmCount] = 1;
          this.heatArmIdA[heatArmCount] = seam.nodeIdxA;
          this.heatArmIdB[heatArmCount] = seam.nodeIdxB;
          this.heatArmLastQ[heatArmCount] = heatQ;
          heatArmCount++;

          _pos.set(capytorioGridToWorldX(bx), 0, capytorioGridToWorldZ(bz));
          _mat4.compose(_pos, ARM_QUATS[dirB], _scale);
          this.heatArmMesh.setMatrixAt(heatArmCount, _mat4);
          this.heatArmGlowMesh.setMatrixAt(heatArmCount, _mat4);
          this.heatArmGlowMesh.setColorAt(heatArmCount, _color);
          this.heatArmKind[heatArmCount] = 1;
          this.heatArmIdA[heatArmCount] = seam.nodeIdxA;
          this.heatArmIdB[heatArmCount] = seam.nodeIdxB;
          this.heatArmLastQ[heatArmCount] = heatQ;
          heatArmCount++;
        }
      }

      this.cachedWinCount = winCount;
      this.cachedTankGaugeCount = tankGaugeCount;
      this.cachedHeatHubCount = heatHubCount;
      this.cachedHeatArmCount = heatArmCount;
      this.staticArrowCount = arrowCount;

      this.hubMesh.count = hubCount;
      this.hubMesh.visible = hubCount > 0;
      if (hubCount > 0) {
        this.hubMesh.instanceMatrix.needsUpdate = true;
      }

      this.armMesh.count = armCount;
      this.armMesh.visible = armCount > 0;
      if (armCount > 0) {
        this.armMesh.instanceMatrix.needsUpdate = true;
      }

      this.portSocketMesh.count = portSocketCount;
      this.portSocketMesh.visible = portSocketCount > 0;
      if (portSocketCount > 0) {
        this.portSocketMesh.instanceMatrix.needsUpdate = true;
      }

      this.windowMesh.count = winCount;
      this.windowMesh.visible = winCount > 0;
      if (winCount > 0) {
        this.windowMesh.instanceMatrix.needsUpdate = true;
        if (this.windowMesh.instanceColor) {
          this.windowMesh.instanceColor.needsUpdate = true;
        }
      }

      this.tankGaugeGlassMesh.count = tankGaugeCount;
      this.tankGaugeGlassMesh.visible = tankGaugeCount > 0;
      if (tankGaugeCount > 0) {
        this.tankGaugeGlassMesh.instanceMatrix.needsUpdate = true;
      }
      this.tankGaugeFillMesh.count = tankGaugeCount;
      this.tankGaugeFillMesh.visible = tankGaugeCount > 0;
      if (tankGaugeCount > 0) {
        this.tankGaugeFillMesh.instanceMatrix.needsUpdate = true;
        if (this.tankGaugeFillMesh.instanceColor) {
          this.tankGaugeFillMesh.instanceColor.needsUpdate = true;
        }
      }

      this.heatHubMesh.count = heatHubCount;
      this.heatHubMesh.visible = heatHubCount > 0;
      if (heatHubCount > 0) {
        this.heatHubMesh.instanceMatrix.needsUpdate = true;
      }

      this.heatArmMesh.count = heatArmCount;
      this.heatArmMesh.visible = heatArmCount > 0;
      if (heatArmCount > 0) {
        this.heatArmMesh.instanceMatrix.needsUpdate = true;
      }

      this.heatCoreMesh.count = heatHubCount;
      this.heatCoreMesh.visible = heatHubCount > 0;
      if (heatHubCount > 0) {
        this.heatCoreMesh.instanceMatrix.needsUpdate = true;
        if (this.heatCoreMesh.instanceColor) {
          this.heatCoreMesh.instanceColor.needsUpdate = true;
        }
      }

      this.heatArmGlowMesh.count = heatArmCount;
      this.heatArmGlowMesh.visible = heatArmCount > 0;
      if (heatArmCount > 0) {
        this.heatArmGlowMesh.instanceMatrix.needsUpdate = true;
        if (this.heatArmGlowMesh.instanceColor) {
          this.heatArmGlowMesh.instanceColor.needsUpdate = true;
        }
      }

      // 4. Existing underground pipe connector dashed lines (Alt-mode / holding fluid tool)
      let linkVerts = 0;
      let linkCount = 0;
      if (showPortOverlays) {
        const links = fluidNet.undergroundLinks;
        for (let i = 0; i < links.length && i < MAX_UNDERGROUND_LINKS; i++) {
          const link = links[i];
          const ax = capytorioGridToWorldX(link.ax);
          const az = capytorioGridToWorldZ(link.az);
          const bx = capytorioGridToWorldX(link.bx);
          const bz = capytorioGridToWorldZ(link.bz);
          const nextVerts = writeDashedSegment(
            this.linkPositions,
            linkVerts,
            ax,
            0.32,
            az,
            bx,
            0.32,
            bz
          );
          const linkHex = resolveFluidHighlightColorHex(link.fluidId);
          this.linkLastHex[linkCount++] = linkHex;
          _color.setHex(linkHex);
          for (let vIdx = linkVerts; vIdx < nextVerts; vIdx++) {
            const ci = vIdx * 3;
            this.linkColors[ci] = _color.r;
            this.linkColors[ci + 1] = _color.g;
            this.linkColors[ci + 2] = _color.b;
          }
          linkVerts = nextVerts;
        }
      }
      this.cachedLinkCount = linkCount;
      this.linkGeo.setDrawRange(0, linkVerts);
      if (linkVerts > 0) {
        (this.linkGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
        (this.linkGeo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
      }
    } else {
      // Stationary / clean static geometry path: zero matrix composition & zero static GPU uploads.
      // Only refresh fluid sight-glass & heat-pipe emissive colors when a fluid or >1% temperature delta occurs.
      this.tintCheckFrameCounter++;
      let winColorDirty = false;
      for (let wi = 0; wi < this.cachedWinCount; wi++) {
        let nextHex: number;
        if (this.winSourceKind[wi] === 0) {
          const fid = fluidNet.getPrimaryFluidIdForMachine(this.winSourceId[wi]);
          nextHex = fid ? CAPYTORIO_FLUID_SPECS[fid].colorHex : 0x283545;
        } else {
          const seg = fluidNet.getSegmentById(this.winSourceId[wi]);
          const fid = seg && seg.amount > 1e-4 ? seg.fluidId : null;
          nextHex = fid ? CAPYTORIO_FLUID_SPECS[fid].colorHex : 0x283545;
        }
        if (nextHex !== this.winLastHex[wi]) {
          this.winLastHex[wi] = nextHex;
          _color.setHex(nextHex);
          this.windowMesh.setColorAt(wi, _color);
          winColorDirty = true;
        }
      }
      if (winColorDirty && this.windowMesh.instanceColor) {
        this.windowMesh.instanceColor.needsUpdate = true;
      }

      if (this.cachedTankGaugeCount > 0) {
        let tankMatDirty = false;
        let tankColDirty = false;
        _quat.identity();
        for (let ti = 0; ti < this.cachedTankGaugeCount; ti++) {
          const mid = this.tankGaugeMachineId[ti];
          const fill01 = fluidNet.getMachineFluidFillFraction(mid);
          const fillQ = Math.round(fill01 * 100);
          if (Math.abs(fillQ - this.tankGaugeLastFillQ[ti]) >= 1) {
            this.tankGaugeLastFillQ[ti] = fillQ;
            _pos.set(
              this.tankGaugeBaseX[ti],
              this.tankGaugeBaseY[ti],
              this.tankGaugeBaseZ[ti]
            );
            _scale.set(1, 0.06 + 1.58 * fill01, 1);
            _mat4.compose(_pos, _quat, _scale);
            this.tankGaugeFillMesh.setMatrixAt(ti, _mat4);
            tankMatDirty = true;
          }
          const fid = fluidNet.getPrimaryFluidIdForMachine(mid);
          const nextHex = fid ? CAPYTORIO_FLUID_SPECS[fid].colorHex : 0x283545;
          if (nextHex !== this.tankGaugeLastHex[ti]) {
            this.tankGaugeLastHex[ti] = nextHex;
            _color.setHex(nextHex);
            this.tankGaugeFillMesh.setColorAt(ti, _color);
            tankColDirty = true;
          }
        }
        if (tankMatDirty) {
          this.tankGaugeFillMesh.instanceMatrix.needsUpdate = true;
        }
        if (tankColDirty && this.tankGaugeFillMesh.instanceColor) {
          this.tankGaugeFillMesh.instanceColor.needsUpdate = true;
        }
      }

      if (
        (this.tintCheckFrameCounter & 3) === 0 &&
        (this.cachedHeatHubCount > 0 || this.cachedHeatArmCount > 0)
      ) {
        let heatHubColorDirty = false;
        for (let hi = 0; hi < this.cachedHeatHubCount; hi++) {
          const tempC = heatNet.getMachineTemperatureC(this.heatHubMachineIds[hi]);
          const heat01 = Math.max(0, Math.min(1, (tempC - 15) / 985));
          const heatQ = Math.round(heat01 * 100);
          if (Math.abs(heatQ - this.heatHubLastQ[hi]) >= 1) {
            this.heatHubLastQ[hi] = heatQ;
            _color.setRGB(
              0.34 + heat01 * 0.66,
              0.21 + heat01 * heat01 * 0.65,
              0.14 + heat01 * heat01 * heat01 * 0.42
            );
            this.heatCoreMesh.setColorAt(hi, _color);
            heatHubColorDirty = true;
          }
        }
        if (heatHubColorDirty && this.heatCoreMesh.instanceColor) {
          this.heatCoreMesh.instanceColor.needsUpdate = true;
        }

        let heatArmColorDirty = false;
        for (let ai = 0; ai < this.cachedHeatArmCount; ai++) {
          let tempC: number;
          const isReactorSeam = this.heatArmKind[ai] === 1;
          if (isReactorSeam) {
            tempC =
              0.5 *
              (heatNet.getNodeTemperatureByIndex(this.heatArmIdA[ai]) +
                heatNet.getNodeTemperatureByIndex(this.heatArmIdB[ai]));
          } else {
            tempC = heatNet.getMachineTemperatureC(this.heatArmIdA[ai]);
          }
          const heat01 = Math.max(0, Math.min(1, (tempC - 15) / 985));
          const heatQ = Math.round(heat01 * 100);
          if (Math.abs(heatQ - this.heatArmLastQ[ai]) >= 1) {
            this.heatArmLastQ[ai] = heatQ;
            if (isReactorSeam) {
              _color.setRGB(
                0.38 + heat01 * 0.62,
                0.23 + heat01 * heat01 * 0.63,
                0.15 + heat01 * heat01 * heat01 * 0.42
              );
            } else {
              _color.setRGB(
                0.34 + heat01 * 0.66,
                0.21 + heat01 * heat01 * 0.65,
                0.14 + heat01 * heat01 * heat01 * 0.42
              );
            }
            this.heatArmGlowMesh.setColorAt(ai, _color);
            heatArmColorDirty = true;
          }
        }
        if (heatArmColorDirty && this.heatArmGlowMesh.instanceColor) {
          this.heatArmGlowMesh.instanceColor.needsUpdate = true;
        }
      }

      if (showPortOverlays && this.cachedLinkCount > 0) {
        const links = fluidNet.undergroundLinks;
        const limit = Math.min(links.length, this.cachedLinkCount);
        let linkColorDirty = false;
        for (let i = 0; i < limit; i++) {
          const nextHex = resolveFluidHighlightColorHex(links[i].fluidId);
          if (nextHex !== this.linkLastHex[i]) {
            this.linkLastHex[i] = nextHex;
            _color.setHex(nextHex);
            const vStart = i * DASHES_PER_LINK * 2;
            const vEnd = vStart + DASHES_PER_LINK * 2;
            for (let vIdx = vStart; vIdx < vEnd; vIdx++) {
              const ci = vIdx * 3;
              this.linkColors[ci] = _color.r;
              this.linkColors[ci + 1] = _color.g;
              this.linkColors[ci + 2] = _color.b;
            }
            linkColorDirty = true;
          }
        }
        if (linkColorDirty) {
          (this.linkGeo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
        }
      }
    }

    // 5. Underground pipe selection / hover / placement preview:
    //    highlight entire connected fluid network segment + clearly show the connected partner pipe.
    const inspectedMachine = engine.inspectedKey
      ? engine.machines.get(engine.inspectedKey) ?? null
      : null;
    const hoveredMachine = engine.getMachineAt(engine.hoveredGx, engine.hoveredGz) ?? null;
    const focus = resolveUndergroundPipeFocus(
      engine.clipboardToolState === 'off' ? engine.selectedTool : 'mine',
      engine.hoveredGx,
      engine.hoveredGz,
      engine.selectedDir,
      inspectedMachine,
      hoveredMachine,
      fluidNet,
      this.activeFocus
    );

    let netTileCount = 0;
    let netHubCount = 0;
    let netArmCount = 0;
    let netDashCount = 0;
    let previewVerts = 0;

    if (focus.active) {
      const highlightHex = resolveFluidHighlightColorHex(focus.fluidId);
      _highlightColor.setHex(highlightHex);
      const pulse01 = 0.5 + 0.5 * Math.sin(timeSec * 4.5);
      this.networkTileMat.opacity = 0.24 + pulse01 * 0.14;

      // 5a. Highlight every fluid machine, pipe hub/arm & connected port in the active segment
      if (focus.segmentId > 0) {
        _seenNetworkMachineIds.clear();
        const segBoxes = fluidNet.getSegmentBoxes(focus.segmentId);
        for (let bi = 0; bi < segBoxes.length; bi++) {
          const box = segBoxes[bi];
          const m = box.machine;
          const v = m.variantItemId;

          if (!_seenNetworkMachineIds.has(m.id)) {
            _seenNetworkMachineIds.add(m.id);
            const fp = getCapytorioFootprint(m.type, v, m.dir);
            const cx = capytorioGridToWorldX(m.gx + (fp.width - 1) * 0.5);
            const cz = capytorioGridToWorldZ(m.gz + (fp.height - 1) * 0.5);
            const dxC = cx - camX;
            const dzC = cz - camZ;
            if (dxC * dxC + dzC * dzC <= maxDistSq) {
              if (netTileCount < MAX_NETWORK_TILES) {
                _pos.set(cx, 0.13, cz);
                _scale.set(
                  fp.width * CAPYTORIO_TILE_SIZE - 0.12,
                  fp.height * CAPYTORIO_TILE_SIZE - 0.12,
                  1
                );
                _mat4.compose(_pos, _flatQuat, _scale);
                this.networkTileMesh.setMatrixAt(netTileCount, _mat4);
                this.networkTileMesh.setColorAt(netTileCount, _highlightColor);
                netTileCount++;
              }

              if (v === 'pipe' || v === 'pipe_to_ground') {
                const wx = capytorioGridToWorldX(m.gx);
                const wz = capytorioGridToWorldZ(m.gz);
                if (netHubCount < MAX_NETWORK_TILES) {
                  _pos.set(wx, 0, wz);
                  _quat.identity();
                  _scale.set(1, 1, 1);
                  _mat4.compose(_pos, _quat, _scale);
                  this.networkHubGlowMesh.setMatrixAt(netHubCount, _mat4);
                  this.networkHubGlowMesh.setColorAt(netHubCount, _highlightColor);
                  netHubCount++;
                }
                const mask = fluidNet.getPipeNeighborMask(m.id);
                for (let dir = 0; dir < 4; dir++) {
                  if ((mask & (1 << dir)) === 0) continue;
                  if (netArmCount >= MAX_PIPE_ARMS) break;
                  _pos.set(wx, 0, wz);
                  _scale.set(1, 1, 1);
                  _mat4.compose(_pos, ARM_QUATS[dir], _scale);
                  this.networkArmGlowMesh.setMatrixAt(netArmCount, _mat4);
                  this.networkArmGlowMesh.setColorAt(netArmCount, _highlightColor);
                  netArmCount++;
                }
              }
            }
          }

          // Reveal connected fluid ports of buildings in this segment even when Alt-mode is off
          if (!showPortOverlays && v !== 'pipe' && arrowCount < MAX_PORT_ARROWS) {
            const portHex = box.filterFluidId
              ? resolveFluidHighlightColorHex(box.filterFluidId)
              : highlightHex;
            _color.setHex(portHex);
            for (let pi = 0; pi < box.ports.length; pi++) {
              if (arrowCount >= MAX_PORT_ARROWS) break;
              const p = box.ports[pi];
              const px = capytorioGridToWorldX(p.gx) + DIR_DX[p.outDir] * (HALF_TILE * 0.86);
              const pz = capytorioGridToWorldZ(p.gz) + DIR_DZ[p.outDir] * (HALF_TILE * 0.86);
              const arrowDir: CapytorioDirection =
                box.role === 'input' ? (((p.outDir + 2) & 3) as CapytorioDirection) : p.outDir;
              _pos.set(px, 0.17, pz);
              _euler.set(-Math.PI * 0.5, -arrowDir * (Math.PI * 0.5), 0, 'YXZ');
              _quat.setFromEuler(_euler);
              _scale.set(1.06, 1.06, 1.06);
              _mat4.compose(_pos, _quat, _scale);
              this.arrowMesh.setMatrixAt(arrowCount, _mat4);
              this.arrowMesh.setColorAt(arrowCount, _color);
              arrowCount++;
            }
          }
        }

        // 5b. Solid 3D dashes for any secondary underground pipe spans in the same fluid network
        const links = fluidNet.undergroundLinks;
        for (let i = 0; i < links.length; i++) {
          const link = links[i];
          if (fluidNet.getPrimarySegmentIdForMachine(link.machineIdA) !== focus.segmentId) {
            continue;
          }
          // Skip the active focus pair here; it gets bright amber-gold hero dashes below
          if (
            focus.hasPartner &&
            focus.sourceMachineId >= 0 &&
            ((link.machineIdA === focus.sourceMachineId &&
              link.machineIdB === focus.partnerMachineId) ||
              (link.machineIdB === focus.sourceMachineId &&
                link.machineIdA === focus.partnerMachineId))
          ) {
            continue;
          }
          const span = Math.abs(link.bx - link.ax) + Math.abs(link.bz - link.az);
          const dashCount = Math.max(2, Math.min(18, span * 2));
          const ax = capytorioGridToWorldX(link.ax);
          const az = capytorioGridToWorldZ(link.az);
          const bx = capytorioGridToWorldX(link.bx);
          const bz = capytorioGridToWorldZ(link.bz);
          for (let d = 0; d < dashCount; d++) {
            if (netDashCount >= MAX_NETWORK_TUNNEL_DASHES) break;
            const t = 0.08 + ((d + 0.5) / dashCount) * 0.84;
            _pos.set(ax + (bx - ax) * t, 0.36, az + (bz - az) * t);
            _scale.set(1, 1, 1);
            _mat4.compose(_pos, ARM_QUATS[link.dirA], _scale);
            this.networkTunnelDashMesh.setMatrixAt(netDashCount, _mat4);
            this.networkTunnelDashMesh.setColorAt(netDashCount, _highlightColor);
            netDashCount++;
          }
        }
      }

      // 5c. Hero highlight for the directly connected partner underground pipe + animated tunnel dashes
      if (focus.hasPartner) {
        const ax = capytorioGridToWorldX(focus.sourceGx);
        const az = capytorioGridToWorldZ(focus.sourceGz);
        const bx = capytorioGridToWorldX(focus.partnerGx);
        const bz = capytorioGridToWorldZ(focus.partnerGz);

        previewVerts = writeDashedSegment(
          this.previewPositions,
          0,
          ax,
          0.42,
          az,
          bx,
          0.42,
          bz
        );
        this.previewMat.color.setHex(0xfbbf24);

        const dashCount = Math.max(2, Math.min(18, focus.spanTiles * 2));
        const phase = (timeSec * 0.9) % 1;
        _partnerColor.setHex(0xfbbf24);
        for (let d = 0; d < dashCount; d++) {
          if (netDashCount >= MAX_NETWORK_TUNNEL_DASHES) break;
          const t = 0.07 + ((d + phase) / dashCount) * 0.86;
          _pos.set(ax + (bx - ax) * t, 0.44, az + (bz - az) * t);
          _scale.set(1.42, 1.35, 1.05);
          _mat4.compose(_pos, ARM_QUATS[focus.sourceDir], _scale);
          this.networkTunnelDashMesh.setMatrixAt(netDashCount, _mat4);
          this.networkTunnelDashMesh.setColorAt(netDashCount, _partnerColor);
          netDashCount++;
        }

        const ringPulse = 1.0 + Math.sin(timeSec * 6.0) * 0.08;
        this.partnerRingMesh.position.set(bx, 0.17, bz);
        this.partnerRingMesh.scale.set(ringPulse, 1, ringPulse);
        this.partnerRingMesh.visible = true;

        this.partnerBeaconMesh.position.set(bx, 0.12, bz);
        this.partnerBeaconMesh.scale.set(ringPulse, 1, ringPulse);
        this.partnerBeaconMat.opacity = 0.28 + Math.sin(timeSec * 6.0) * 0.08;
        this.partnerBeaconMesh.visible = true;

        this.partnerPointerMesh.position.set(bx, 1.68 + Math.sin(timeSec * 5.0) * 0.12, bz);
        _euler.set(-Math.PI * 0.5, -focus.partnerDir * (Math.PI * 0.5), 0, 'YXZ');
        this.partnerPointerMesh.quaternion.setFromEuler(_euler);
        this.partnerPointerMesh.scale.set(1.25, 1.25, 1.25);
        this.partnerPointerMesh.visible = true;
      } else {
        this.partnerRingMesh.visible = false;
        this.partnerBeaconMesh.visible = false;
        this.partnerPointerMesh.visible = false;
      }
    } else {
      this.partnerRingMesh.visible = false;
      this.partnerBeaconMesh.visible = false;
      this.partnerPointerMesh.visible = false;
    }

    const arrowDirty =
      staticDirty ||
      focus.active ||
      this.lastFocusActive ||
      arrowCount !== this.lastArrowCountWritten;
    this.lastFocusActive = focus.active;
    if (arrowDirty) {
      this.lastArrowCountWritten = arrowCount;
      this.arrowMesh.count = arrowCount;
      this.arrowMesh.visible = arrowCount > 0;
      if (arrowCount > 0) {
        this.arrowMesh.instanceMatrix.needsUpdate = true;
        if (this.arrowMesh.instanceColor) {
          this.arrowMesh.instanceColor.needsUpdate = true;
        }
      }
    }

    this.networkTileMesh.count = netTileCount;
    this.networkTileMesh.visible = netTileCount > 0;
    if (netTileCount > 0) {
      this.networkTileMesh.instanceMatrix.needsUpdate = true;
      if (this.networkTileMesh.instanceColor) {
        this.networkTileMesh.instanceColor.needsUpdate = true;
      }
    }

    this.networkHubGlowMesh.count = netHubCount;
    this.networkHubGlowMesh.visible = netHubCount > 0;
    if (netHubCount > 0) {
      this.networkHubGlowMesh.instanceMatrix.needsUpdate = true;
      if (this.networkHubGlowMesh.instanceColor) {
        this.networkHubGlowMesh.instanceColor.needsUpdate = true;
      }
    }

    this.networkArmGlowMesh.count = netArmCount;
    this.networkArmGlowMesh.visible = netArmCount > 0;
    if (netArmCount > 0) {
      this.networkArmGlowMesh.instanceMatrix.needsUpdate = true;
      if (this.networkArmGlowMesh.instanceColor) {
        this.networkArmGlowMesh.instanceColor.needsUpdate = true;
      }
    }

    this.networkTunnelDashMesh.count = netDashCount;
    this.networkTunnelDashMesh.visible = netDashCount > 0;
    if (netDashCount > 0) {
      this.networkTunnelDashMesh.instanceMatrix.needsUpdate = true;
      if (this.networkTunnelDashMesh.instanceColor) {
        this.networkTunnelDashMesh.instanceColor.needsUpdate = true;
      }
    }

    this.previewGeo.setDrawRange(0, previewVerts);
    if (previewVerts > 0) {
      (this.previewGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    }

    this.highlightedTileCount = netTileCount;
    this.highlightedConduitCount = netHubCount + netArmCount;
    this.highlightedTunnelDashCount = netDashCount;
    this.partnerHighlightVisible = this.partnerRingMesh.visible;
  }

  public getVisualTheme(): CapytorioVisualTheme {
    return this.visualTheme;
  }

  /**
   * Swaps pre-allocated Classic Iron vs Bio Living Vine geometries & materials in O(1)
   * with zero runtime allocations.
   */
  public setVisualTheme(theme: CapytorioVisualTheme): void {
    const clean: CapytorioVisualTheme = theme === 'bio' ? 'bio' : 'classic';
    if (clean === this.visualTheme) return;
    this.visualTheme = clean;
    const isBio = clean === 'bio';
    this.hubMesh.geometry = isBio ? this.vineHubGeo : this.hubGeo;
    this.hubMesh.material = isBio ? this.vineHubMat : this.hubMat;
    this.armMesh.geometry = isBio ? this.vineArmGeo : this.armGeo;
    this.armMesh.material = isBio ? this.vineArmMat : this.armMat;
    this.portSocketMesh.geometry = isBio ? this.vinePortSocketGeo : this.portSocketGeo;
    this.portSocketMesh.material = isBio ? this.vinePortSocketMat : this.portSocketMat;
    this.windowMesh.geometry = isBio ? this.vineWindowGeo : this.windowGeo;
    this.windowMesh.material = isBio ? this.vineWindowMat : this.windowMat;
    this.heatHubMesh.geometry = isBio ? this.bioHeatHubGeo : this.heatHubGeo;
    this.heatHubMesh.material = isBio ? this.bioHeatHubMat : this.heatHubMat;
    this.heatArmMesh.geometry = isBio ? this.bioHeatArmGeo : this.heatArmGeo;
    this.heatArmMesh.material = isBio ? this.bioHeatArmMat : this.heatArmMat;
    this.heatCoreMesh.geometry = isBio ? this.bioHeatCoreGeo : this.heatCoreGeo;
    this.heatArmGlowMesh.geometry = isBio ? this.bioHeatArmGlowGeo : this.heatArmGlowGeo;
  }

  public dispose(): void {
    this.hubMesh.dispose();
    this.armMesh.dispose();
    this.portSocketMesh.dispose();
    this.windowMesh.dispose();
    this.tankGaugeGlassMesh.dispose();
    this.tankGaugeFillMesh.dispose();
    this.arrowMesh.dispose();
    this.heatHubMesh.dispose();
    this.heatArmMesh.dispose();
    this.heatCoreMesh.dispose();
    this.heatArmGlowMesh.dispose();
    this.networkTileMesh.dispose();
    this.networkHubGlowMesh.dispose();
    this.networkArmGlowMesh.dispose();
    this.networkTunnelDashMesh.dispose();
    this.hubGeo.dispose();
    this.hubMat.dispose();
    this.vineHubGeo.dispose();
    this.vineHubMat.dispose();
    this.armGeo.dispose();
    this.armMat.dispose();
    this.vineArmGeo.dispose();
    this.vineArmMat.dispose();
    this.portSocketGeo.dispose();
    this.portSocketMat.dispose();
    this.vinePortSocketGeo.dispose();
    this.vinePortSocketMat.dispose();
    this.windowGeo.dispose();
    this.windowMat.dispose();
    this.vineWindowGeo.dispose();
    this.vineWindowMat.dispose();
    this.tankGaugeGlassGeo.dispose();
    this.tankGaugeGlassMat.dispose();
    this.tankGaugeFillGeo.dispose();
    this.tankGaugeFillMat.dispose();
    this.linkGeo.dispose();
    this.linkMat.dispose();
    this.previewGeo.dispose();
    this.previewMat.dispose();
    this.arrowGeo.dispose();
    this.arrowMat.dispose();
    this.arrowTex?.dispose();
    this.heatHubGeo.dispose();
    this.heatHubMat.dispose();
    this.bioHeatHubGeo.dispose();
    this.bioHeatHubMat.dispose();
    this.heatArmGeo.dispose();
    this.heatArmMat.dispose();
    this.bioHeatArmGeo.dispose();
    this.bioHeatArmMat.dispose();
    this.heatCoreGeo.dispose();
    this.bioHeatCoreGeo.dispose();
    this.heatCoreMat.dispose();
    this.heatArmGlowGeo.dispose();
    this.bioHeatArmGlowGeo.dispose();
    this.networkTileGeo.dispose();
    this.networkTileMat.dispose();
    this.networkHubGlowGeo.dispose();
    this.networkArmGlowGeo.dispose();
    this.networkConduitMat.dispose();
    this.networkTunnelDashGeo.dispose();
    this.networkTunnelDashMat.dispose();
    this.partnerRingGeo.dispose();
    this.partnerRingMat.dispose();
    this.partnerBeaconGeo.dispose();
    this.partnerBeaconMat.dispose();
    this.partnerPointerMat.dispose();
    this.staticEngine = null;
    this.cachedFluidHeatEngine = null;
    this.cachedFluidHeatMachines.length = 0;
  }
}
