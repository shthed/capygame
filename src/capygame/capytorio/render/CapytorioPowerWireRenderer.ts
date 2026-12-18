import * as THREE from 'three';
import {
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
  doesCapytorioMachineRequireElectricPower,
  getCapytorioElectricPoleSpec,
  getCapytorioFootprint,
  isCapytorioElectricPoleVariant,
} from '../core/CapytorioData';
import type { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import {
  computePoleSupplyBounds,
  type ElectricPoleNode,
  type PoleSupplyBounds,
} from '../networks/CapytorioElectricNetwork';

const MAX_WIRES = 1536;
const CATENARY_SUBDIVS = 6;
const MAX_WIRE_SEGMENTS = MAX_WIRES * CATENARY_SUBDIVS;
const MAX_WIRE_VERTS = MAX_WIRE_SEGMENTS * 2;
const MAX_PREVIEW_WIRES = 8;
const MAX_PREVIEW_SEGMENTS = MAX_PREVIEW_WIRES * CATENARY_SUBDIVS;
const MAX_PREVIEW_VERTS = MAX_PREVIEW_SEGMENTS * 2;
const MAX_SUPPLY_QUADS = 512;
const MAX_NO_POWER_ICONS = 512;

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _segDir = new THREE.Vector3();
const _yAxis = new THREE.Vector3(0, 1, 0);
const _flatQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
const _boundsScratch: PoleSupplyBounds = {
  minGx: 0,
  maxGx: 0,
  minGz: 0,
  maxGz: 0,
  cx: 0,
  cz: 0,
};
const _previewTargetsScratch: ElectricPoleNode[] = [];

function createNoPowerBoltTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);
  // Dark Factorio-style warning badge with red/amber rim
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 40, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(20, 14, 16, 0.88)';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#ef4444';
  ctx.stroke();

  // Crisp lightning bolt
  ctx.beginPath();
  ctx.moveTo(54, 18);
  ctx.lineTo(31, 50);
  ctx.lineTo(46, 50);
  ctx.lineTo(41, 78);
  ctx.lineTo(66, 44);
  ctx.lineTo(50, 44);
  ctx.closePath();
  ctx.fillStyle = '#fbbf24';
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = '#7f1d1d';
  ctx.stroke();

  // Red diagonal slash across the bolt (classic No Power warning)
  ctx.beginPath();
  ctx.moveTo(22, 24);
  ctx.lineTo(74, 72);
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#ef4444';
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const _catenaryOut = { vertOffset: 0, segOffset: 0 };

function writeCatenaryEdge(
  buf: Float32Array,
  vertOffset: number,
  cableMesh: THREE.InstancedMesh,
  segOffset: number,
  maxSegments: number,
  cableRadius: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number
): { vertOffset: number; segOffset: number } {
  _catenaryOut.vertOffset = vertOffset;
  _catenaryOut.segOffset = segOffset;
  if (
    !Number.isFinite(ax) ||
    !Number.isFinite(ay) ||
    !Number.isFinite(az) ||
    !Number.isFinite(bx) ||
    !Number.isFinite(by) ||
    !Number.isFinite(bz)
  ) {
    return _catenaryOut;
  }
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const horizDist = Math.hypot(dx, dz);
  const sag = Math.min(0.68, horizDist * 0.024 + 0.07);
  let outIdx = vertOffset * 3;
  let segCount = segOffset;
  for (let s = 0; s < CATENARY_SUBDIVS; s++) {
    const t0 = s / CATENARY_SUBDIVS;
    const t1 = (s + 1) / CATENARY_SUBDIVS;
    const sag0 = 4 * t0 * (1 - t0) * sag;
    const sag1 = 4 * t1 * (1 - t1) * sag;
    const x0 = ax + dx * t0;
    const y0 = ay + dy * t0 - sag0;
    const z0 = az + dz * t0;
    const x1 = ax + dx * t1;
    const y1 = ay + dy * t1 - sag1;
    const z1 = az + dz * t1;

    buf[outIdx++] = x0;
    buf[outIdx++] = y0;
    buf[outIdx++] = z0;
    buf[outIdx++] = x1;
    buf[outIdx++] = y1;
    buf[outIdx++] = z1;

    if (segCount < maxSegments) {
      const sdx = x1 - x0;
      const sdy = y1 - y0;
      const sdz = z1 - z0;
      const len = Math.hypot(sdx, sdy, sdz);
      if (len > 1e-4) {
        _pos.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
        _segDir.set(sdx / len, sdy / len, sdz / len);
        _quat.setFromUnitVectors(_yAxis, _segDir);
        _scale.set(cableRadius, len + cableRadius * 0.65, cableRadius);
        _mat4.compose(_pos, _quat, _scale);
        cableMesh.setMatrixAt(segCount++, _mat4);
      }
    }
  }
  _catenaryOut.vertOffset = vertOffset + CATENARY_SUBDIVS * 2;
  _catenaryOut.segOffset = segCount;
  return _catenaryOut;
}

/**
 * Zero-allocation 3D renderer for Capytorio electrical networks:
 * - Pooled volumetric 3D sagging copper catenary cables between connected poles & Landing Pad hub
 * - Live volumetric cyan wire-reach preview cables when placing poles
 * - Translucent blue pole supply-area ground overlays
 * - Pulsing floating No-Power lightning bolt icons above unpowered electric machines
 */
export class CapytorioPowerWireRenderer {
  public readonly root = new THREE.Group();

  private readonly wirePositions = new Float32Array(MAX_WIRE_VERTS * 3);
  private readonly wireGeo = new THREE.BufferGeometry();
  private readonly wireMat = new THREE.LineBasicMaterial({
    color: 0xd98a3c,
    transparent: true,
    opacity: 0.9,
    visible: false,
  });
  private readonly wireLines: THREE.LineSegments;

  private readonly cableSegGeo = new THREE.CylinderGeometry(1.0, 1.0, 1.0, 5, 1, true);
  private readonly wireCableMat = new THREE.MeshStandardMaterial({
    color: 0xd98a3c,
    emissive: 0x3b1e06,
    emissiveIntensity: 0.18,
    roughness: 0.44,
    metalness: 0.72,
    envMapIntensity: 0.55,
  });
  private readonly wireCableMesh: THREE.InstancedMesh;

  private readonly previewPositions = new Float32Array(MAX_PREVIEW_VERTS * 3);
  private readonly previewGeo = new THREE.BufferGeometry();
  private readonly previewMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.95,
    visible: false,
  });
  private readonly previewLines: THREE.LineSegments;

  private readonly previewCableMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.88,
  });
  private readonly previewCableMesh: THREE.InstancedMesh;

  private readonly supplyQuadGeo = new THREE.PlaneGeometry(1, 1);
  private readonly supplyMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  private readonly supplyMesh: THREE.InstancedMesh;

  private readonly ghostSupplyMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  private readonly ghostSupplyMesh: THREE.Mesh;

  private readonly noPowerGeo = new THREE.PlaneGeometry(1.15, 1.15);
  private readonly noPowerTex: THREE.CanvasTexture | null;
  private readonly noPowerMat: THREE.MeshBasicMaterial;
  private readonly noPowerMesh: THREE.InstancedMesh;

  private lastNetRef: CapytorioFactoryEngine['electricNetwork'] | null = null;
  private lastNetRevision = -1;
  private lastSupplyOverlayVisible = false;
  private lastPreviewKey = '';
  private elapsedSec = 0;
  private cachedElectricEngine: CapytorioFactoryEngine | null = null;
  private cachedElectricTopoRev = -1;
  private readonly cachedElectricMachines: import('../sim/CapytorioFactoryEngine').CapytorioMachine[] = [];

  constructor() {
    this.root.name = 'CapytorioPowerWireRoot';

    // Hidden reference LineSegments kept in sync for geometry/drawRange telemetry & tests
    this.wireGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.wirePositions, 3)
    );
    this.wireGeo.setDrawRange(0, 0);
    this.wireLines = new THREE.LineSegments(this.wireGeo, this.wireMat);
    this.wireLines.frustumCulled = false;
    this.wireLines.visible = false;
    this.wireLines.renderOrder = 7;
    this.root.add(this.wireLines);

    // Volumetric 3D sagging copper catenary cables (1 draw call)
    this.wireCableMesh = new THREE.InstancedMesh(
      this.cableSegGeo,
      this.wireCableMat,
      MAX_WIRE_SEGMENTS
    );
    this.wireCableMesh.name = 'CapytorioPowerWireCables3D';
    this.wireCableMesh.count = 0;
    this.wireCableMesh.visible = false;
    this.wireCableMesh.frustumCulled = false;
    this.wireCableMesh.renderOrder = 7;
    this.root.add(this.wireCableMesh);

    this.previewGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.previewPositions, 3)
    );
    this.previewGeo.setDrawRange(0, 0);
    this.previewLines = new THREE.LineSegments(this.previewGeo, this.previewMat);
    this.previewLines.frustumCulled = false;
    this.previewLines.renderOrder = 8;
    this.previewLines.visible = false;
    this.root.add(this.previewLines);

    this.previewCableMesh = new THREE.InstancedMesh(
      this.cableSegGeo,
      this.previewCableMat,
      MAX_PREVIEW_SEGMENTS
    );
    this.previewCableMesh.name = 'CapytorioPowerPreviewCables3D';
    this.previewCableMesh.count = 0;
    this.previewCableMesh.visible = false;
    this.previewCableMesh.frustumCulled = false;
    this.previewCableMesh.renderOrder = 8;
    this.root.add(this.previewCableMesh);

    this.supplyMesh = new THREE.InstancedMesh(
      this.supplyQuadGeo,
      this.supplyMat,
      MAX_SUPPLY_QUADS
    );
    this.supplyMesh.count = 0;
    this.supplyMesh.frustumCulled = false;
    this.supplyMesh.renderOrder = 5;
    this.supplyMesh.visible = false;
    this.root.add(this.supplyMesh);

    this.ghostSupplyMesh = new THREE.Mesh(this.supplyQuadGeo, this.ghostSupplyMat);
    this.ghostSupplyMesh.rotation.x = -Math.PI / 2;
    this.ghostSupplyMesh.renderOrder = 6;
    this.ghostSupplyMesh.visible = false;
    this.root.add(this.ghostSupplyMesh);

    this.noPowerTex = createNoPowerBoltTexture();
    this.noPowerMat = new THREE.MeshBasicMaterial({
      map: this.noPowerTex ?? undefined,
      color: this.noPowerTex ? 0xffffff : 0xef4444,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.noPowerMesh = new THREE.InstancedMesh(
      this.noPowerGeo,
      this.noPowerMat,
      MAX_NO_POWER_ICONS
    );
    this.noPowerMesh.count = 0;
    this.noPowerMesh.visible = false;
    this.noPowerMesh.frustumCulled = false;
    this.noPowerMesh.renderOrder = 14;
    this.root.add(this.noPowerMesh);
  }

  public sync(
    engine: CapytorioFactoryEngine,
    dt: number,
    cameraQuat?: THREE.Quaternion,
    hideOverheadWires: boolean = false
  ): void {
    if (Number.isFinite(dt) && dt > 0) this.elapsedSec += dt;
    const net = engine.electricNetwork;
    // Reference LineSegments mirror visibility flags (their LineBasicMaterial.visible = false skips redundant rasterization)
    this.wireLines.visible = !hideOverheadWires;
    if (hideOverheadWires) {
      this.previewLines.visible = false;
    }

    // 1. Rebuild static sagging 3D copper cables & supply-area quads when surface network, graph revision, or ground height changes
    const wireSyncRev = net.revision * 1009 + engine.groundHeightRevision;
    if (net !== this.lastNetRef || wireSyncRev !== this.lastNetRevision) {
      this.lastNetRef = net;
      this.lastNetRevision = wireSyncRev;
      this.lastPreviewKey = '';

      let vertCount = 0;
      let segCount = 0;
      const wires = net.wires;
      const wireLimit = Math.min(wires.length, MAX_WIRES);
      for (let i = 0; i < wireLimit; i++) {
        const w = wires[i];
        const ayGround = engine.sampleGroundHeightContinuous(w.ax, w.az);
        const byGround = engine.sampleGroundHeightContinuous(w.bx, w.bz);
        const res = writeCatenaryEdge(
          this.wirePositions,
          vertCount,
          this.wireCableMesh,
          segCount,
          MAX_WIRE_SEGMENTS,
          0.042,
          CAPYTORIO_WORLD_ORIGIN_X + w.ax * CAPYTORIO_TILE_SIZE,
          w.ay + ayGround,
          CAPYTORIO_WORLD_ORIGIN_Z + w.az * CAPYTORIO_TILE_SIZE,
          CAPYTORIO_WORLD_ORIGIN_X + w.bx * CAPYTORIO_TILE_SIZE,
          w.by + byGround,
          CAPYTORIO_WORLD_ORIGIN_Z + w.bz * CAPYTORIO_TILE_SIZE
        );
        vertCount = res.vertOffset;
        segCount = res.segOffset;
      }
      this.wireGeo.setDrawRange(0, vertCount);
      (this.wireGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      this.wireCableMesh.count = segCount;
      if (segCount > 0) {
        this.wireCableMesh.instanceMatrix.needsUpdate = true;
      }

      // Rebuild instanced blue supply quads for every pole + Landing Pad hub
      const nodes = net.nodes;
      const quadCount = Math.min(nodes.length, MAX_SUPPLY_QUADS);
      for (let i = 0; i < quadCount; i++) {
        const node = nodes[i];
        const tilesW = node.maxSupplyGx - node.minSupplyGx + 1;
        const tilesH = node.maxSupplyGz - node.minSupplyGz + 1;
        const centerGx = (node.minSupplyGx + node.maxSupplyGx) * 0.5;
        const centerGz = (node.minSupplyGz + node.maxSupplyGz) * 0.5;
        const groundY = engine.sampleGroundHeightContinuous(centerGx, centerGz);
        _pos.set(
          CAPYTORIO_WORLD_ORIGIN_X + centerGx * CAPYTORIO_TILE_SIZE,
          groundY + 0.14,
          CAPYTORIO_WORLD_ORIGIN_Z + centerGz * CAPYTORIO_TILE_SIZE
        );
        _scale.set(
          tilesW * CAPYTORIO_TILE_SIZE - 0.08,
          tilesH * CAPYTORIO_TILE_SIZE - 0.08,
          1
        );
        _mat4.compose(_pos, _flatQuat, _scale);
        this.supplyMesh.setMatrixAt(i, _mat4);
      }
      this.supplyMesh.count = quadCount;
      this.supplyMesh.instanceMatrix.needsUpdate = true;
    }

    const cablesVisible = !hideOverheadWires && this.wireCableMesh.count > 0;
    this.wireCableMesh.visible = cablesVisible;
    this.wireLines.visible = cablesVisible;
    if (hideOverheadWires) {
      this.previewCableMesh.visible = false;
      this.previewLines.visible = false;
    }

    // 2. Show blue supply-area overlay when holding a pole tool OR inspecting/hovering a pole or Landing Pad
    const holdingPole =
      engine.clipboardToolState === 'off' &&
      isCapytorioElectricPoleVariant(engine.selectedTool);
    const inspectedMachine = engine.inspectedKey
      ? engine.machines.get(engine.inspectedKey)
      : undefined;
    const inspectedIsPole = Boolean(
      inspectedMachine && isCapytorioElectricPoleVariant(inspectedMachine.variantItemId)
    );
    const inspectedIsPad = Boolean(
      engine.inspectedTile &&
        engine.isLandingPadTile(engine.inspectedTile.gx, engine.inspectedTile.gz)
    );
    const hoveredMachine = engine.getMachineAt(engine.hoveredGx, engine.hoveredGz);
    const hoveredIsPole = Boolean(
      hoveredMachine && isCapytorioElectricPoleVariant(hoveredMachine.variantItemId)
    );

    const showSupply =
      holdingPole || inspectedIsPole || inspectedIsPad || hoveredIsPole;
    if (showSupply !== this.lastSupplyOverlayVisible) {
      this.supplyMesh.visible = showSupply;
      this.lastSupplyOverlayVisible = showSupply;
    }

    // 3. Live ghost pole supply area + volumetric cyan wire preview cables while holding an electric pole tool
    if (holdingPole) {
      const poleSpec = getCapytorioElectricPoleSpec(engine.selectedTool);
      const previewKey = `${engine.selectedTool}|${engine.hoveredGx}|${engine.hoveredGz}|${engine.selectedDir}|${net.revision}|${engine.groundHeightRevision}`;
      if (poleSpec && previewKey !== this.lastPreviewKey) {
        this.lastPreviewKey = previewKey;
        const fp = getCapytorioFootprint('chest', engine.selectedTool, engine.selectedDir);
        computePoleSupplyBounds(
          engine.hoveredGx,
          engine.hoveredGz,
          fp.width,
          fp.height,
          poleSpec.supplyAreaDistance,
          _boundsScratch
        );
        const tilesW = _boundsScratch.maxGx - _boundsScratch.minGx + 1;
        const tilesH = _boundsScratch.maxGz - _boundsScratch.minGz + 1;
        const centerGx = (_boundsScratch.minGx + _boundsScratch.maxGx) * 0.5;
        const centerGz = (_boundsScratch.minGz + _boundsScratch.maxGz) * 0.5;
        const ghostGroundY = engine.sampleGroundHeightContinuous(centerGx, centerGz);
        this.ghostSupplyMesh.position.set(
          CAPYTORIO_WORLD_ORIGIN_X + centerGx * CAPYTORIO_TILE_SIZE,
          ghostGroundY + 0.14,
          CAPYTORIO_WORLD_ORIGIN_Z + centerGz * CAPYTORIO_TILE_SIZE
        );
        this.ghostSupplyMesh.scale.set(
          tilesW * CAPYTORIO_TILE_SIZE - 0.08,
          tilesH * CAPYTORIO_TILE_SIZE - 0.08,
          1
        );
        this.ghostSupplyMesh.visible = true;

        net.findWirePreviewTargets(
          engine.hoveredGx,
          engine.hoveredGz,
          fp.width,
          fp.height,
          poleSpec.maxWireDistance,
          _previewTargetsScratch
        );
        let pVerts = 0;
        let pSegs = 0;
        const ax = CAPYTORIO_WORLD_ORIGIN_X + _boundsScratch.cx * CAPYTORIO_TILE_SIZE;
        const az = CAPYTORIO_WORLD_ORIGIN_Z + _boundsScratch.cz * CAPYTORIO_TILE_SIZE;
        const ay =
          poleSpec.wireAnchorY +
          engine.sampleGroundHeightContinuous(_boundsScratch.cx, _boundsScratch.cz);
        const limit = Math.min(_previewTargetsScratch.length, MAX_PREVIEW_WIRES);
        for (let i = 0; i < limit; i++) {
          const t = _previewTargetsScratch[i];
          const tGroundY = engine.sampleGroundHeightContinuous(t.cx, t.cz);
          const res = writeCatenaryEdge(
            this.previewPositions,
            pVerts,
            this.previewCableMesh,
            pSegs,
            MAX_PREVIEW_SEGMENTS,
            0.036,
            ax,
            ay,
            az,
            CAPYTORIO_WORLD_ORIGIN_X + t.cx * CAPYTORIO_TILE_SIZE,
            t.wireAnchorY + tGroundY,
            CAPYTORIO_WORLD_ORIGIN_Z + t.cz * CAPYTORIO_TILE_SIZE
          );
          pVerts = res.vertOffset;
          pSegs = res.segOffset;
        }
        this.previewGeo.setDrawRange(0, pVerts);
        (this.previewGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        this.previewCableMesh.count = pSegs;
        if (pSegs > 0) {
          this.previewCableMesh.instanceMatrix.needsUpdate = true;
        }
      }
      const previewVisible = !hideOverheadWires && this.previewCableMesh.count > 0;
      this.previewCableMesh.visible = previewVisible;
      this.previewLines.visible = previewVisible;
    } else {
      if (this.ghostSupplyMesh.visible) this.ghostSupplyMesh.visible = false;
      if (this.previewCableMesh.visible) this.previewCableMesh.visible = false;
      if (this.previewLines.visible) this.previewLines.visible = false;
      this.lastPreviewKey = '';
    }

    // 4. Floating pulsing No-Power bolt icons above unpowered electric machines
    if (engine.unpoweredMachineCount <= 0) {
      if (this.noPowerMesh.count !== 0) {
        this.noPowerMesh.count = 0;
      }
      if (this.noPowerMesh.visible) {
        this.noPowerMesh.visible = false;
      }
      return;
    }

    const pulse = 0.88 + Math.sin(this.elapsedSec * 6.5) * 0.14;
    const bobY = Math.sin(this.elapsedSec * 4.2) * 0.14;
    if (cameraQuat) {
      _quat.copy(cameraQuat);
    } else {
      _quat.identity();
    }
    _scale.set(pulse, pulse, 1);

    if (
      engine !== this.cachedElectricEngine ||
      engine.topologyRevision !== this.cachedElectricTopoRev
    ) {
      this.cachedElectricEngine = engine;
      this.cachedElectricTopoRev = engine.topologyRevision;
      this.cachedElectricMachines.length = 0;
      for (const m of engine.machines.values()) {
        if (doesCapytorioMachineRequireElectricPower(m)) {
          this.cachedElectricMachines.push(m);
        }
      }
    }

    let iconIdx = 0;
    const electricList = this.cachedElectricMachines;
    for (let i = 0; i < electricList.length; i++) {
      if (iconIdx >= MAX_NO_POWER_ICONS) break;
      const m = electricList[i];
      if ((m.powerSatisfaction01 ?? 0) > 0.001) continue;
      const fp = engine.getMachineFootprint(m);
      const cx = m.gx + (fp.width - 1) * 0.5;
      const cz = m.gz + (fp.height - 1) * 0.5;
      const heightOffset = fp.width >= 3 ? 3.25 : fp.width === 2 ? 2.55 : 2.05;
      const mGroundY = engine.getMachineGroundHeight(m);
      _pos.set(
        CAPYTORIO_WORLD_ORIGIN_X + cx * CAPYTORIO_TILE_SIZE,
        mGroundY + heightOffset + bobY,
        CAPYTORIO_WORLD_ORIGIN_Z + cz * CAPYTORIO_TILE_SIZE
      );
      _mat4.compose(_pos, _quat, _scale);
      this.noPowerMesh.setMatrixAt(iconIdx++, _mat4);
    }
    this.noPowerMesh.count = iconIdx;
    this.noPowerMesh.visible = iconIdx > 0;
    if (iconIdx > 0) {
      this.noPowerMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.wireCableMesh.dispose();
    this.previewCableMesh.dispose();
    this.supplyMesh.dispose();
    this.noPowerMesh.dispose();
    this.cableSegGeo.dispose();
    this.wireCableMat.dispose();
    this.previewCableMat.dispose();
    this.wireGeo.dispose();
    this.wireMat.dispose();
    this.previewGeo.dispose();
    this.previewMat.dispose();
    this.supplyQuadGeo.dispose();
    this.supplyMat.dispose();
    this.ghostSupplyMat.dispose();
    this.noPowerGeo.dispose();
    this.noPowerTex?.dispose();
    this.noPowerMat.dispose();
    this.cachedElectricEngine = null;
    this.cachedElectricMachines.length = 0;
  }
}
