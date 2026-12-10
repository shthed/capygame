/**
 * Zero-allocation 3D subterranean Mycelium Hyphae power network renderer.
 *
 * Replaces overhead copper catenary wires when `visualTheme === 'bio'`:
 * - Subtle always-visible glowing ground-vein hyphae hugging the terrain between connected mushrooms
 * - Live energy pulse color reacting to network satisfaction (cyan-teal -> amber brownout -> dim red)
 * - Bright subterranean root-web & organic rounded supply aura when hovering or placing mushrooms
 */

import * as THREE from 'three';
import {
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
} from '../../core/CapytorioData';
import type { ElectricPoleNode, ElectricWireEdge } from '../../networks/CapytorioElectricNetwork';

const MAX_MYCELIUM_EDGES = 1536;
const HYPHA_SUBDIVS = 8;
const MAX_HYPHA_VERTS = MAX_MYCELIUM_EDGES * HYPHA_SUBDIVS * 2;
const MAX_PULSE_NODES = 1024;
const MAX_PREVIEW_EDGES = 12;
const MAX_PREVIEW_VERTS = MAX_PREVIEW_EDGES * HYPHA_SUBDIVS * 2;

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3(1, 1, 1);
const _color = new THREE.Color();

export class CapytorioMyceliumRenderer {
  public readonly root = new THREE.Group();

  private readonly veinPositions = new Float32Array(MAX_HYPHA_VERTS * 3);
  private readonly veinColors = new Float32Array(MAX_HYPHA_VERTS * 3);
  private readonly veinGeo = new THREE.BufferGeometry();
  private readonly veinMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
  });
  private readonly veinLines: THREE.LineSegments;

  private readonly previewPositions = new Float32Array(MAX_PREVIEW_VERTS * 3);
  private readonly previewGeo = new THREE.BufferGeometry();
  private readonly previewMat = new THREE.LineBasicMaterial({
    color: 0x5eead4,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
  });
  private readonly previewLines: THREE.LineSegments;

  private readonly pulseGeo = new THREE.SphereGeometry(0.14, 6, 5);
  private readonly pulseMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  private readonly pulseMesh: THREE.InstancedMesh;

  public activeVeinEdgeCount = 0;
  private disposed = false;

  constructor() {
    this.root.name = 'CapytorioMyceliumNetwork';

    this.veinGeo.setAttribute('position', new THREE.BufferAttribute(this.veinPositions, 3));
    this.veinGeo.setAttribute('color', new THREE.BufferAttribute(this.veinColors, 3));
    this.veinGeo.setDrawRange(0, 0);
    this.veinLines = new THREE.LineSegments(this.veinGeo, this.veinMat);
    this.veinLines.frustumCulled = false;
    this.veinLines.renderOrder = 1;
    this.root.add(this.veinLines);

    this.previewGeo.setAttribute('position', new THREE.BufferAttribute(this.previewPositions, 3));
    this.previewGeo.setDrawRange(0, 0);
    this.previewLines = new THREE.LineSegments(this.previewGeo, this.previewMat);
    this.previewLines.frustumCulled = false;
    this.previewLines.renderOrder = 2;
    this.root.add(this.previewLines);

    this.pulseMesh = new THREE.InstancedMesh(this.pulseGeo, this.pulseMat, MAX_PULSE_NODES);
    this.pulseMesh.frustumCulled = false;
    this.pulseMesh.count = 0;
    this.pulseMesh.renderOrder = 2;
    this.root.add(this.pulseMesh);
  }

  public sync(params: {
    edges: readonly ElectricWireEdge[];
    getNetworkSatisfaction01: (networkId: number) => number;
    getTerrainYAtWorld: (wx: number, wz: number) => number;
    timeSec: number;
    brightHighlight: boolean;
    previewOriginWorld?: { x: number; z: number } | null;
    previewTargets?: readonly ElectricPoleNode[];
    surfaceId?: string;
  }): void {
    if (this.disposed) return;
    const { edges, getNetworkSatisfaction01, getTerrainYAtWorld, timeSec, brightHighlight } =
      params;
    const safeTimeSec = Number.isFinite(timeSec) ? timeSec : 0;
    const sid = params.surfaceId ?? 'capys_world';
    let healthyR = 0.2;
    let healthyG = 0.92;
    let healthyB = 0.84;
    if (sid === 'lava_world') {
      healthyR = 0.96;
      healthyG = 0.48;
      healthyB = 0.16;
    } else if (sid === 'swamp_world') {
      healthyR = 0.42;
      healthyG = 0.94;
      healthyB = 0.34;
    } else if (sid === 'zappy_world') {
      healthyR = 0.22;
      healthyG = 0.78;
      healthyB = 0.98;
    } else if (sid === 'penguin_world') {
      healthyR = 0.56;
      healthyG = 0.88;
      healthyB = 0.98;
    } else if (sid.startsWith('space_platform')) {
      healthyR = 0.36;
      healthyG = 0.86;
      healthyB = 0.98;
    }

    // Brighten subterranean mycelium web cleanly whenever holding or hovering a mushroom!
    this.veinMat.opacity = brightHighlight ? 0.96 : 0.72;

    let vertIdx = 0;
    let pulseIdx = 0;
    const edgeCount = Math.min(edges.length, MAX_MYCELIUM_EDGES);
    this.activeVeinEdgeCount = edgeCount;

    for (let ei = 0; ei < edgeCount; ei++) {
      const e = edges[ei];
      const sat = Math.max(0, Math.min(1, getNetworkSatisfaction01(e.networkId)));
      const ax = CAPYTORIO_WORLD_ORIGIN_X + e.ax * CAPYTORIO_TILE_SIZE;
      const az = CAPYTORIO_WORLD_ORIGIN_Z + e.az * CAPYTORIO_TILE_SIZE;
      const bx = CAPYTORIO_WORLD_ORIGIN_X + e.bx * CAPYTORIO_TILE_SIZE;
      const bz = CAPYTORIO_WORLD_ORIGIN_Z + e.bz * CAPYTORIO_TILE_SIZE;
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.max(0.5, Math.hypot(dx, dz));
      const perpX = -dz / len;
      const perpZ = dx / len;
      const wanderAmp = Math.min(0.85, len * 0.08);
      const phaseSeed = (e.nodeAId * 13 + e.nodeBId * 7) * 0.37;

      // Color reacts smoothly: surface bioluminescent healthy -> pulsing amber brownout -> dim red unpowered
      const pulse = 0.72 + 0.28 * Math.sin(safeTimeSec * (1.8 + sat * 2.4) + phaseSeed);
      let r = healthyR;
      let g = healthyG;
      let b = healthyB;
      if (sat < 0.05) {
        r = 0.95;
        g = 0.24;
        b = 0.26;
      } else if (sat < 0.85) {
        r = 0.98;
        g = 0.72;
        b = 0.2;
      }
      const glow = (brightHighlight ? 1.2 : 0.95) * pulse;
      r = Math.min(1, r * glow);
      g = Math.min(1, g * glow);
      b = Math.min(1, b * glow);

      for (let s = 0; s < HYPHA_SUBDIVS; s++) {
        const t0 = s / HYPHA_SUBDIVS;
        const t1 = (s + 1) / HYPHA_SUBDIVS;
        const w0 = Math.sin(t0 * Math.PI * 2 + phaseSeed) * Math.sin(t0 * Math.PI) * wanderAmp;
        const w1 = Math.sin(t1 * Math.PI * 2 + phaseSeed) * Math.sin(t1 * Math.PI) * wanderAmp;

        const x0 = ax + dx * t0 + perpX * w0;
        const z0 = az + dz * t0 + perpZ * w0;
        const y0 = getTerrainYAtWorld(x0, z0) + 0.09;

        const x1 = ax + dx * t1 + perpX * w1;
        const z1 = az + dz * t1 + perpZ * w1;
        const y1 = getTerrainYAtWorld(x1, z1) + 0.09;

        const o = vertIdx * 3;
        this.veinPositions[o] = x0;
        this.veinPositions[o + 1] = y0;
        this.veinPositions[o + 2] = z0;
        this.veinPositions[o + 3] = x1;
        this.veinPositions[o + 4] = y1;
        this.veinPositions[o + 5] = z1;

        this.veinColors[o] = r;
        this.veinColors[o + 1] = g;
        this.veinColors[o + 2] = b;
        this.veinColors[o + 3] = r;
        this.veinColors[o + 4] = g;
        this.veinColors[o + 5] = b;
        vertIdx += 2;
      }

      // Traveling bioluminescent nutrient pulse bead gliding along the underground hypha!
      if (pulseIdx < MAX_PULSE_NODES && sat > 0.05) {
        const pt = (safeTimeSec * (0.28 + sat * 0.35) + (ei * 0.173) % 1) % 1;
        const pw = Math.sin(pt * Math.PI * 2 + phaseSeed) * Math.sin(pt * Math.PI) * wanderAmp;
        const px = ax + dx * pt + perpX * pw;
        const pz = az + dz * pt + perpZ * pw;
        const py = getTerrainYAtWorld(px, pz) + 0.09;
        _pos.set(px, py, pz);
        const beadScale = brightHighlight ? 1.25 : 0.85;
        _scale.set(beadScale, beadScale * 0.65, beadScale);
        _mat4.compose(_pos, _quat, _scale);
        this.pulseMesh.setMatrixAt(pulseIdx, _mat4);
        _color.setRGB(r, g, b);
        this.pulseMesh.setColorAt(pulseIdx, _color);
        pulseIdx++;
      }
    }

    this.veinGeo.setDrawRange(0, vertIdx);
    (this.veinGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.veinGeo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;

    this.pulseMesh.count = pulseIdx;
    this.pulseMesh.visible = pulseIdx > 0;
    if (pulseIdx > 0) {
      this.pulseMesh.instanceMatrix.needsUpdate = true;
      if (this.pulseMesh.instanceColor) this.pulseMesh.instanceColor.needsUpdate = true;
    }

    // Placement hover preview subterranean mycelium root-web
    let prevVertIdx = 0;
    if (params.previewOriginWorld && params.previewTargets && params.previewTargets.length > 0) {
      const ox = params.previewOriginWorld.x;
      const oz = params.previewOriginWorld.z;
      const count = Math.min(MAX_PREVIEW_EDGES, params.previewTargets.length);
      for (let i = 0; i < count; i++) {
        const t = params.previewTargets[i];
        const tx = CAPYTORIO_WORLD_ORIGIN_X + t.cx * CAPYTORIO_TILE_SIZE;
        const tz = CAPYTORIO_WORLD_ORIGIN_Z + t.cz * CAPYTORIO_TILE_SIZE;
        const dx = tx - ox;
        const dz = tz - oz;
        const len = Math.max(0.5, Math.hypot(dx, dz));
        const perpX = -dz / len;
        const perpZ = dx / len;
        const amp = Math.min(0.75, len * 0.07);
        for (let s = 0; s < HYPHA_SUBDIVS; s++) {
          const u0 = s / HYPHA_SUBDIVS;
          const u1 = (s + 1) / HYPHA_SUBDIVS;
          const w0 = Math.sin(u0 * Math.PI * 2 + i) * Math.sin(u0 * Math.PI) * amp;
          const w1 = Math.sin(u1 * Math.PI * 2 + i) * Math.sin(u1 * Math.PI) * amp;
          const x0 = ox + dx * u0 + perpX * w0;
          const z0 = oz + dz * u0 + perpZ * w0;
          const x1 = ox + dx * u1 + perpX * w1;
          const z1 = oz + dz * u1 + perpZ * w1;
          const o = prevVertIdx * 3;
          this.previewPositions[o] = x0;
          this.previewPositions[o + 1] = getTerrainYAtWorld(x0, z0) + 0.08;
          this.previewPositions[o + 2] = z0;
          this.previewPositions[o + 3] = x1;
          this.previewPositions[o + 4] = getTerrainYAtWorld(x1, z1) + 0.08;
          this.previewPositions[o + 5] = z1;
          prevVertIdx += 2;
        }
      }
    }
    this.previewGeo.setDrawRange(0, prevVertIdx);
    this.previewLines.visible = prevVertIdx > 0;
    if (prevVertIdx > 0) {
      (this.previewGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.veinGeo.dispose();
    this.veinMat.dispose();
    this.previewGeo.dispose();
    this.previewMat.dispose();
    this.pulseGeo.dispose();
    this.pulseMat.dispose();
    this.pulseMesh.dispose();
  }
}
