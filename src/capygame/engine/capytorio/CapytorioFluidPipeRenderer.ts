import * as THREE from 'three';
import {
  CAPYTORIO_FLUID_SPECS,
  CAPYTORIO_TILE_SIZE,
  isCapytorioFluidEntityVariant,
  type CapytorioDirection,
} from '../CapytorioData';
import {
  DIR_DX,
  DIR_DZ,
  capytorioGridToWorldX,
  capytorioGridToWorldZ,
  getCapytorioPlacementAnchor,
  resolveCapytorioPlaceableSpec,
  type CapytorioFactoryEngine,
} from '../CapytorioFactoryEngine';
import { getMachineFluidBoxTemplates } from './CapytorioFluidNetwork';

const MAX_PIPES = 2048;
const MAX_PIPE_ARMS = 4096;
const MAX_FLUID_WINDOWS = 2560;
const MAX_UNDERGROUND_LINKS = 256;
const DASHES_PER_LINK = 6;
const MAX_LINK_VERTS = MAX_UNDERGROUND_LINKS * DASHES_PER_LINK * 2;
const MAX_PREVIEW_VERTS = DASHES_PER_LINK * 2;
const MAX_PORT_ARROWS = 768;

const PIPE_CENTER_Y = 0.54;
const HALF_TILE = CAPYTORIO_TILE_SIZE * 0.5;

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3(1, 1, 1);
const _color = new THREE.Color();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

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

/**
 * Zero-allocation 3D renderer for Capytorio Factorio 2.0/2.1 fluid networks:
 * - Auto-connecting 4-way bitmask instanced pipes (central hub + N/E/S/W flanged arms)
 * - Live fluid-tinted sight-glass windows on pipes, underground pipes, pumps & storage tanks
 * - Dashed underground `pipe_to_ground` connector lines (existing + live hover placement preview)
 * - Fluid port arrow decals on fluid machines & hover ghosts (blue input / amber output / cyan omni)
 */
export class CapytorioFluidPipeRenderer {
  public readonly root = new THREE.Group();

  private readonly hubGeo: THREE.BufferGeometry;
  private readonly hubMat: THREE.MeshStandardMaterial;
  private readonly hubMesh: THREE.InstancedMesh;

  private readonly armGeo: THREE.BufferGeometry;
  private readonly armMat: THREE.MeshStandardMaterial;
  private readonly armMesh: THREE.InstancedMesh;

  private readonly windowGeo: THREE.BufferGeometry;
  private readonly windowMat: THREE.MeshStandardMaterial;
  private readonly windowMesh: THREE.InstancedMesh;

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

  // Auto-connecting 4-way copper heat pipes (matching regular pipe architecture)
  private readonly heatHubGeo: THREE.BufferGeometry;
  private readonly heatHubMat: THREE.MeshStandardMaterial;
  private readonly heatHubMesh: THREE.InstancedMesh;

  private readonly heatArmGeo: THREE.BufferGeometry;
  private readonly heatArmMat: THREE.MeshStandardMaterial;
  private readonly heatArmMesh: THREE.InstancedMesh;

  private readonly heatCoreGeo: THREE.BufferGeometry;
  private readonly heatCoreMat: THREE.MeshBasicMaterial;
  private readonly heatCoreMesh: THREE.InstancedMesh;

  private readonly heatArmGlowGeo: THREE.BufferGeometry;
  private readonly heatArmGlowMesh: THREE.InstancedMesh;

  constructor() {
    this.root.name = 'CapytorioFluidPipeRoot';

    // 1. Central pipe hub (octagonal iron manifold body + ground pedestal)
    this.hubGeo = new THREE.CylinderGeometry(0.44, 0.48, 0.72, 10);
    this.hubGeo.translate(0, 0.36, 0);
    this.hubMat = new THREE.MeshStandardMaterial({
      color: 0x6c7785,
      roughness: 0.48,
      metalness: 0.76,
    });
    this.hubMesh = new THREE.InstancedMesh(this.hubGeo, this.hubMat, MAX_PIPES);
    this.hubMesh.count = 0;
    this.hubMesh.castShadow = true;
    this.hubMesh.receiveShadow = true;
    this.hubMesh.frustumCulled = false;
    this.root.add(this.hubMesh);

    // 2. Directional pipe arm along -Z (from hub center to tile edge at -1.25m)
    const armLen = HALF_TILE + 0.04;
    this.armGeo = new THREE.CylinderGeometry(0.32, 0.32, armLen, 10);
    this.armGeo.rotateX(Math.PI * 0.5);
    this.armGeo.translate(0, PIPE_CENTER_Y, -HALF_TILE * 0.5);
    this.armMat = new THREE.MeshStandardMaterial({
      color: 0x8692a2,
      roughness: 0.42,
      metalness: 0.78,
    });
    this.armMesh = new THREE.InstancedMesh(this.armGeo, this.armMat, MAX_PIPE_ARMS);
    this.armMesh.count = 0;
    this.armMesh.castShadow = true;
    this.armMesh.receiveShadow = true;
    this.armMesh.frustumCulled = false;
    this.root.add(this.armMesh);

    // 3. Sight-glass fluid indicator lens (tinted per-instance to active fluid color)
    this.windowGeo = new THREE.CylinderGeometry(0.28, 0.3, 0.16, 10);
    this.windowMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.18,
      metalness: 0.15,
      emissive: new THREE.Color(0x111827),
      emissiveIntensity: 0.35,
    });
    this.windowMesh = new THREE.InstancedMesh(this.windowGeo, this.windowMat, MAX_FLUID_WINDOWS);
    this.windowMesh.count = 0;
    this.windowMesh.frustumCulled = false;
    this.root.add(this.windowMesh);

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
    this.arrowMesh.frustumCulled = false;
    this.root.add(this.arrowMesh);

    // 7. Ground-level flat copper Heat Pipe hub plate (Factorio-style low-profile floor heat conduit)
    this.heatHubGeo = new THREE.BoxGeometry(1.16, 0.16, 1.16);
    this.heatHubGeo.translate(0, 0.08, 0);
    this.heatHubMat = new THREE.MeshStandardMaterial({
      color: 0xc8743a,
      roughness: 0.36,
      metalness: 0.82,
    });
    this.heatHubMesh = new THREE.InstancedMesh(this.heatHubGeo, this.heatHubMat, MAX_PIPES);
    this.heatHubMesh.count = 0;
    this.heatHubMesh.castShadow = true;
    this.heatHubMesh.receiveShadow = true;
    this.heatHubMesh.frustumCulled = false;
    this.root.add(this.heatHubMesh);

    // 8. Directional ground-level flat copper Heat Pipe arm along -Z (lays flat on terrain, connects flush)
    const heatArmLen = HALF_TILE + 0.06;
    this.heatArmGeo = new THREE.BoxGeometry(0.82, 0.16, heatArmLen);
    this.heatArmGeo.translate(0, 0.08, -HALF_TILE * 0.5);
    this.heatArmMat = new THREE.MeshStandardMaterial({
      color: 0xd98546,
      roughness: 0.34,
      metalness: 0.84,
    });
    this.heatArmMesh = new THREE.InstancedMesh(this.heatArmGeo, this.heatArmMat, MAX_PIPE_ARMS);
    this.heatArmMesh.count = 0;
    this.heatArmMesh.castShadow = true;
    this.heatArmMesh.receiveShadow = true;
    this.heatArmMesh.frustumCulled = false;
    this.root.add(this.heatArmMesh);

    // 9. Per-instance glowing ground-level thermal core plate & arm rib (cool bronze -> cherry red -> bright gold)
    this.heatCoreGeo = new THREE.BoxGeometry(0.64, 0.05, 0.64);
    this.heatCoreGeo.translate(0, 0.175, 0);
    this.heatCoreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
    });
    this.heatCoreMesh = new THREE.InstancedMesh(this.heatCoreGeo, this.heatCoreMat, MAX_PIPES);
    this.heatCoreMesh.count = 0;
    this.heatCoreMesh.frustumCulled = false;
    this.root.add(this.heatCoreMesh);

    this.heatArmGlowGeo = new THREE.BoxGeometry(0.36, 0.05, HALF_TILE + 0.04);
    this.heatArmGlowGeo.translate(0, 0.175, -HALF_TILE * 0.5);
    this.heatArmGlowMesh = new THREE.InstancedMesh(
      this.heatArmGlowGeo,
      this.heatCoreMat,
      MAX_PIPE_ARMS
    );
    this.heatArmGlowMesh.count = 0;
    this.heatArmGlowMesh.frustumCulled = false;
    this.root.add(this.heatArmGlowMesh);
  }

  public sync(
    engine: CapytorioFactoryEngine,
    camX: number,
    camZ: number,
    maxVisibleDist: number
  ): void {
    engine.ensureFluidNetworkSynced();
    engine.ensureHeatNetworkSynced();
    const fluidNet = engine.fluidNetwork;
    const heatNet = engine.heatNetwork;
    const maxDistSq = maxVisibleDist * maxVisibleDist;

    let hubCount = 0;
    let armCount = 0;
    let winCount = 0;
    let arrowCount = 0;
    let heatHubCount = 0;
    let heatArmCount = 0;

    const holdingFluidTool = isCapytorioFluidEntityVariant(engine.selectedTool);
    const showPortOverlays = engine.altModeEnabled || holdingFluidTool;

    for (const m of engine.machines.values()) {
      const v = m.variantItemId;
      if (!v) continue;

      if (v === 'heat_pipe') {
        const wx = capytorioGridToWorldX(m.gx);
        const wz = capytorioGridToWorldZ(m.gz);
        const dx = wx - camX;
        const dz = wz - camZ;
        if (dx * dx + dz * dz > maxDistSq) continue;

        const tempC = heatNet.getMachineTemperatureC(m.id);
        const heat01 = Math.max(0, Math.min(1, (tempC - 15) / 985));
        _color.setRGB(
          0.34 + heat01 * 0.66,
          0.21 + heat01 * heat01 * 0.65,
          0.14 + heat01 * heat01 * heat01 * 0.42
        );

        if (heatHubCount < MAX_PIPES) {
          _pos.set(wx, 0, wz);
          _quat.identity();
          _scale.set(1, 1, 1);
          _mat4.compose(_pos, _quat, _scale);
          this.heatHubMesh.setMatrixAt(heatHubCount, _mat4);
          this.heatCoreMesh.setMatrixAt(heatHubCount, _mat4);
          this.heatCoreMesh.setColorAt(heatHubCount, _color);
          heatHubCount++;
        }

        const heatMask = heatNet.getHeatPipeNeighborMask(m.id);
        const buildingMask = heatNet.getHeatPipeBuildingNeighborMask(m.id);
        for (let dir = 0; dir < 4; dir++) {
          if ((heatMask & (1 << dir)) === 0) continue;
          if (heatArmCount >= MAX_PIPE_ARMS) break;
          _pos.set(wx, 0, wz);
          const armScaleZ = (buildingMask & (1 << dir)) !== 0 ? 1.18 : 1.0;
          _scale.set(1, 1, armScaleZ);
          _mat4.compose(_pos, ARM_QUATS[dir], _scale);
          this.heatArmMesh.setMatrixAt(heatArmCount, _mat4);
          this.heatArmGlowMesh.setMatrixAt(heatArmCount, _mat4);
          this.heatArmGlowMesh.setColorAt(heatArmCount, _color);
          heatArmCount++;
        }
        continue;
      }

      if (!isCapytorioFluidEntityVariant(v)) continue;

      const wx = capytorioGridToWorldX(m.gx);
      const wz = capytorioGridToWorldZ(m.gz);
      const dx = wx - camX;
      const dz = wz - camZ;
      if (dx * dx + dz * dz > maxDistSq) continue;

      const primaryFluidId = fluidNet.getPrimaryFluidIdForMachine(m.id);
      if (primaryFluidId) {
        _color.setHex(CAPYTORIO_FLUID_SPECS[primaryFluidId].colorHex);
      } else {
        _color.setHex(0x283545);
      }

      if (v === 'pipe') {
        if (hubCount < MAX_PIPES) {
          _pos.set(wx, 0, wz);
          _quat.identity();
          _scale.set(1, 1, 1);
          _mat4.compose(_pos, _quat, _scale);
          this.hubMesh.setMatrixAt(hubCount, _mat4);
          hubCount++;
        }

        if (winCount < MAX_FLUID_WINDOWS) {
          _pos.set(wx, 0.74, wz);
          _quat.identity();
          _scale.set(1, 1, 1);
          _mat4.compose(_pos, _quat, _scale);
          this.windowMesh.setMatrixAt(winCount, _mat4);
          this.windowMesh.setColorAt(winCount, _color);
          winCount++;
        }

        const mask = fluidNet.getPipeNeighborMask(m.id);
        for (let dir = 0; dir < 4; dir++) {
          if ((mask & (1 << dir)) === 0) continue;
          if (armCount >= MAX_PIPE_ARMS) break;
          _pos.set(wx, 0, wz);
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
            _pos.set(tcx, 2.38, tcz);
            _scale.set(2.4, 1.3, 2.4);
          } else if (v === 'pump') {
            const fp = engine.getMachineFootprint(m);
            const pcx = capytorioGridToWorldX(m.gx + (fp.width - 1) * 0.5);
            const pcz = capytorioGridToWorldZ(m.gz + (fp.height - 1) * 0.5);
            _pos.set(pcx, 1.02, pcz);
            _scale.set(0.95, 0.9, 0.95);
          } else {
            _pos.set(wx, 0.88, wz);
            _scale.set(0.75, 0.75, 0.75);
          }
          _quat.identity();
          _mat4.compose(_pos, _quat, _scale);
          this.windowMesh.setMatrixAt(winCount, _mat4);
          this.windowMesh.setColorAt(winCount, _color);
          winCount++;
        }
      }

      // Fluid port arrows on non-pipe fluid entities when Alt-mode or holding fluid tool
      // (skip already-connected ports since physical iron pipe couplings visibly bridge them)
      if (showPortOverlays && v !== 'pipe' && arrowCount < MAX_PORT_ARROWS) {
        const templates = getMachineFluidBoxTemplates(
          m.type,
          v,
          m.gx,
          m.gz,
          m.dir,
          m.recipeId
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
            if (arrowCount >= MAX_PORT_ARROWS) break;
            const p = tpl.ports[pi];
            if (fluidNet.isPortConnected(p.gx, p.gz, p.outDir)) continue;
            const px = capytorioGridToWorldX(p.gx) + DIR_DX[p.outDir] * (HALF_TILE * 0.86);
            const pz = capytorioGridToWorldZ(p.gz) + DIR_DZ[p.outDir] * (HALF_TILE * 0.86);
            // Input arrows point INTO the machine (opposite outDir); outputs point OUT along outDir
            const arrowDir: CapytorioDirection =
              tpl.role === 'input' ? (((p.outDir + 2) & 3) as CapytorioDirection) : p.outDir;
            _pos.set(px, 0.14, pz);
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

    // 3a. Render automatic physical iron pipe couplings across connected fluid building seams
    //     (e.g. Steam turbine <-> Steam turbine, Boiler <-> Steam engine, Heat exchanger <-> Steam turbine,
    //      Boiler <-> Boiler, Storage tank <-> Pump, Pipe <-> Steam turbine, etc.)
    const connectedFluidSeams = fluidNet.getConnectedBuildingSeams();
    for (let si = 0; si < connectedFluidSeams.length; si++) {
      const seam = connectedFluidSeams[si];
      const wxA = capytorioGridToWorldX(seam.ax);
      const wzA = capytorioGridToWorldZ(seam.az);
      const dxC = wxA - camX;
      const dzC = wzA - camZ;
      if (dxC * dxC + dzC * dzC > maxDistSq) continue;

      const wxB = capytorioGridToWorldX(seam.bx);
      const wzB = capytorioGridToWorldZ(seam.bz);
      const seg = fluidNet.getSegmentById(seam.segmentId);
      const seamFluidId = seg && seg.amount > 1e-4 ? seg.fluidId : null;
      if (seamFluidId) {
        _color.setHex(CAPYTORIO_FLUID_SPECS[seamFluidId].colorHex);
      } else {
        _color.setHex(0x283545);
      }

      // Tuck building-side pipe arm 0.24m inward so it seats flush into scaled building plinths/manifolds
      if (!seam.isPipeA && armCount < MAX_PIPE_ARMS) {
        _pos.set(wxA - DIR_DX[seam.dirA] * 0.24, 0, wzA - DIR_DZ[seam.dirA] * 0.24);
        _scale.set(1, 1, 1.2);
        _mat4.compose(_pos, ARM_QUATS[seam.dirA], _scale);
        this.armMesh.setMatrixAt(armCount, _mat4);
        armCount++;
      }
      if (!seam.isPipeB && armCount < MAX_PIPE_ARMS) {
        _pos.set(wxB - DIR_DX[seam.dirB] * 0.24, 0, wzB - DIR_DZ[seam.dirB] * 0.24);
        _scale.set(1, 1, 1.2);
        _mat4.compose(_pos, ARM_QUATS[seam.dirB], _scale);
        this.armMesh.setMatrixAt(armCount, _mat4);
        armCount++;
      }

      // On direct building-to-building connections, place a central flanged manifold collar + fluid sight-glass
      if (!seam.isPipeA && !seam.isPipeB) {
        const midX = (wxA + wxB) * 0.5;
        const midZ = (wzA + wzB) * 0.5;
        if (hubCount < MAX_PIPES) {
          _pos.set(midX, 0, midZ);
          _quat.identity();
          _scale.set(0.84, 0.92, 0.84);
          _mat4.compose(_pos, _quat, _scale);
          this.hubMesh.setMatrixAt(hubCount, _mat4);
          hubCount++;
        }
        if (winCount < MAX_FLUID_WINDOWS) {
          _pos.set(midX, 0.68, midZ);
          _quat.identity();
          _scale.set(0.84, 0.92, 0.84);
          _mat4.compose(_pos, _quat, _scale);
          this.windowMesh.setMatrixAt(winCount, _mat4);
          this.windowMesh.setColorAt(winCount, _color);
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
          engine.selectedDir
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
      _color.setRGB(
        0.38 + heat01 * 0.62,
        0.23 + heat01 * heat01 * 0.63,
        0.15 + heat01 * heat01 * heat01 * 0.42
      );
      for (let oi = 0; oi < 3; oi++) {
        const off = oi * 2; // Factorio 5x5 heat port offsets: 0 (corner), 2 (center), 4 (corner)
        if (heatArmCount + 2 > MAX_PIPE_ARMS) break;
        const ax = seam.axis === 'x' ? seam.gxA + 4 : seam.gxA + off;
        const az = seam.axis === 'x' ? seam.gzA + off : seam.gzA + 4;
        const bx = seam.axis === 'x' ? seam.gxA + 5 : seam.gxA + off;
        const bz = seam.axis === 'x' ? seam.gzA + off : seam.gzA + 5;
        const wxA = capytorioGridToWorldX(ax);
        const wzA = capytorioGridToWorldZ(az);
        const dxC = wxA - camX;
        const dzC = wzA - camZ;
        if (dxC * dxC + dzC * dzC > maxDistSq) continue;

        const dirA = seam.axis === 'x' ? 1 : 2; // East or South into seam
        const dirB = seam.axis === 'x' ? 3 : 0; // West or North into seam
        _scale.set(1, 1, 1.06);

        _pos.set(wxA, 0, wzA);
        _mat4.compose(_pos, ARM_QUATS[dirA], _scale);
        this.heatArmMesh.setMatrixAt(heatArmCount, _mat4);
        this.heatArmGlowMesh.setMatrixAt(heatArmCount, _mat4);
        this.heatArmGlowMesh.setColorAt(heatArmCount, _color);
        heatArmCount++;

        _pos.set(capytorioGridToWorldX(bx), 0, capytorioGridToWorldZ(bz));
        _mat4.compose(_pos, ARM_QUATS[dirB], _scale);
        this.heatArmMesh.setMatrixAt(heatArmCount, _mat4);
        this.heatArmGlowMesh.setMatrixAt(heatArmCount, _mat4);
        this.heatArmGlowMesh.setColorAt(heatArmCount, _color);
        heatArmCount++;
      }
    }

    this.hubMesh.count = hubCount;
    this.hubMesh.instanceMatrix.needsUpdate = true;

    this.armMesh.count = armCount;
    this.armMesh.instanceMatrix.needsUpdate = true;

    this.windowMesh.count = winCount;
    this.windowMesh.instanceMatrix.needsUpdate = true;
    if (this.windowMesh.instanceColor) {
      this.windowMesh.instanceColor.needsUpdate = true;
    }

    this.arrowMesh.count = arrowCount;
    this.arrowMesh.instanceMatrix.needsUpdate = true;
    if (this.arrowMesh.instanceColor) {
      this.arrowMesh.instanceColor.needsUpdate = true;
    }

    this.heatHubMesh.count = heatHubCount;
    this.heatHubMesh.instanceMatrix.needsUpdate = true;

    this.heatArmMesh.count = heatArmCount;
    this.heatArmMesh.instanceMatrix.needsUpdate = true;

    this.heatCoreMesh.count = heatHubCount;
    this.heatCoreMesh.instanceMatrix.needsUpdate = true;
    if (this.heatCoreMesh.instanceColor) {
      this.heatCoreMesh.instanceColor.needsUpdate = true;
    }

    this.heatArmGlowMesh.count = heatArmCount;
    this.heatArmGlowMesh.instanceMatrix.needsUpdate = true;
    if (this.heatArmGlowMesh.instanceColor) {
      this.heatArmGlowMesh.instanceColor.needsUpdate = true;
    }

    // 4. Existing underground pipe connector dashed lines
    let linkVerts = 0;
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
        if (link.fluidId) {
          _color.setHex(CAPYTORIO_FLUID_SPECS[link.fluidId].colorHex);
        } else {
          _color.setHex(0x38bdf8);
        }
        for (let vIdx = linkVerts; vIdx < nextVerts; vIdx++) {
          const ci = vIdx * 3;
          this.linkColors[ci] = _color.r;
          this.linkColors[ci + 1] = _color.g;
          this.linkColors[ci + 2] = _color.b;
        }
        linkVerts = nextVerts;
      }
    }
    this.linkGeo.setDrawRange(0, linkVerts);
    if (linkVerts > 0) {
      (this.linkGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (this.linkGeo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    }

    // 5. Hover preview partner link when placing `pipe_to_ground`
    let previewVerts = 0;
    if (engine.selectedTool === 'pipe_to_ground') {
      const partner = fluidNet.findUndergroundPipePartnerPreview(
        engine.hoveredGx,
        engine.hoveredGz,
        engine.selectedDir
      );
      if (partner) {
        const ax = capytorioGridToWorldX(engine.hoveredGx);
        const az = capytorioGridToWorldZ(engine.hoveredGz);
        const bx = capytorioGridToWorldX(partner.bx);
        const bz = capytorioGridToWorldZ(partner.bz);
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
        this.previewMat.color.setHex(
          partner.fluidId ? CAPYTORIO_FLUID_SPECS[partner.fluidId].colorHex : 0x38bdf8
        );
      }
    }
    this.previewGeo.setDrawRange(0, previewVerts);
    if (previewVerts > 0) {
      (this.previewGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  public dispose(): void {
    this.hubGeo.dispose();
    this.hubMat.dispose();
    this.armGeo.dispose();
    this.armMat.dispose();
    this.windowGeo.dispose();
    this.windowMat.dispose();
    this.linkGeo.dispose();
    this.linkMat.dispose();
    this.previewGeo.dispose();
    this.previewMat.dispose();
    this.arrowGeo.dispose();
    this.arrowMat.dispose();
    this.arrowTex?.dispose();
    this.heatHubGeo.dispose();
    this.heatHubMat.dispose();
    this.heatArmGeo.dispose();
    this.heatArmMat.dispose();
    this.heatCoreGeo.dispose();
    this.heatCoreMat.dispose();
    this.heatArmGlowGeo.dispose();
  }
}
