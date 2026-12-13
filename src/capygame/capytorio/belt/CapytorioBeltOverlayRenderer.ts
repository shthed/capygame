/**
 * Zero-Allocation 3D Overlay Renderer for the Capytorio Intelligent Belt Planner:
 * 1. Inspected Belt Network Highlight (Producers Green, Intermediaries Amber, Consumers Cyan,
 *    animated flow chevrons, underground tunnel link dashes, broken-node pulse).
 * 2. Start -> End Route & Suggested Optimal Replacement Ghost Previews (belts, underground hoods,
 *    direction arrows, Start/End beacons, Red removal pads over superseded belts).
 * 3. Area Cleanup & Auto-Repair Preview (Red unused/disconnected removals, Amber + Green direction
 *    ghost arrows for broken belt fixes).
 * 4. Persistent Belt Construction Ghosts (`botNetwork.pendingGhosts`) rendered as holographic
 *    translucent cyan previews until Construction Bots or manual clicks materialize them.
 *
 * Strictly zero per-frame allocations (module-scoped scratch vectors/matrices/colors and
 * pre-allocated `InstancedMesh` pools).
 */

import * as THREE from 'three';
import {
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
  type CapytorioDirection,
} from '../core/CapytorioData';
import { resolveCapytorioPlaceableSpec } from '../core/CapytorioSimConstants';
import type { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import {
  isCleanupFindingActionable,
  isUnusedCleanupFindingKind,
} from './CapytorioBeltCleanupAnalyzer';

function capytorioGridToWorldX(gx: number): number {
  return CAPYTORIO_WORLD_ORIGIN_X + gx * CAPYTORIO_TILE_SIZE;
}

function capytorioGridToWorldZ(gz: number): number {
  return CAPYTORIO_WORLD_ORIGIN_Z + gz * CAPYTORIO_TILE_SIZE;
}

const MAX_PADS = 2048;
const MAX_CHEVRONS = 2048;
const MAX_TUNNEL_DASHES = 1024;
const MAX_ROLE_PADS = 512;
const MAX_GHOST_PIECES = 1024;
const MAX_GHOST_HOODS = 512;
const MAX_ANCHOR_RINGS = 16;

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3(1, 1, 1);
const _color = new THREE.Color();

const _flatQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI * 0.5, 0, 0));

// Direction quaternions for flat arrow planes lying on XZ (texture points North = -Z at rotY=0)
const FLAT_DIR_QUATS: readonly THREE.Quaternion[] = [
  new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI * 0.5, 0, 0, 'YXZ')), // 0: North (-Z)
  new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI * 0.5, -Math.PI * 0.5, 0, 'YXZ')), // 1: East (+X)
  new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI * 0.5, Math.PI, 0, 'YXZ')), // 2: South (+Z)
  new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI * 0.5, Math.PI * 0.5, 0, 'YXZ')), // 3: West (-X)
];

// Direction quaternions for 3D meshes whose local -Z is forward
const DIR_Y_QUATS: readonly THREE.Quaternion[] = [
  new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0)), // 0: North (-Z)
  new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.PI * 0.5, 0)), // 1: East (+X)
  new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0)), // 2: South (+Z)
  new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI * 0.5, 0)), // 3: West (-X)
];

const DIR_DX = [0, 1, 0, -1] as const;
const DIR_DZ = [-1, 0, 1, 0] as const;

const COLOR_NET_BELT = 0x38bdf8;
const COLOR_NET_BROKEN = 0xef4444;
const COLOR_ROLE_PRODUCER = 0x22c55e;
const COLOR_ROLE_INTERMEDIARY = 0xf59e0b;
const COLOR_ROLE_CONSUMER = 0x38bdf8;

const COLOR_PREVIEW_LIVE = 0x38bdf8;
const COLOR_PREVIEW_LOCKED = 0x4ade80;
const COLOR_PREVIEW_GHOST = 0x60a5fa;
const COLOR_PREVIEW_PARTIAL = 0xf59e0b;
const COLOR_PREVIEW_INVALID = 0xef4444;

const COLOR_REMOVE = 0xef4444;
const COLOR_FIX_PAD = 0xf59e0b;
const COLOR_FIX_ARROW = 0x22c55e;
const COLOR_PROTECTED = 0x94a3b8;
const COLOR_BOT_GHOST = 0x60a5fa;

function createBeltChevronTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, size, size);

  // Crisp double-chevron pointing UP (-Y on canvas => -Z North in world)
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Dark outline for contrast over yellow/red/blue belts and bright grass
  ctx.strokeStyle = 'rgba(9, 13, 20, 0.85)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(14, 42);
  ctx.lineTo(32, 16);
  ctx.lineTo(50, 42);
  ctx.stroke();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5.5;
  ctx.beginPath();
  ctx.moveTo(14, 42);
  ctx.lineTo(32, 16);
  ctx.lineTo(50, 42);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createRoleOutlineTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, size, size);

  // Outer soft halo + crisp perimeter border so 3x3/5x5 machine roles stay readable
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.lineWidth = 12;
  ctx.strokeRect(8, 8, size - 16, size - 16);

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5.5;
  ctx.strokeRect(8, 8, size - 16, size - 16);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export class CapytorioBeltOverlayRenderer {
  public readonly root = new THREE.Group();

  private readonly padGeo: THREE.PlaneGeometry;
  private readonly chevronGeo: THREE.PlaneGeometry;
  private readonly dashGeo: THREE.BoxGeometry;
  private readonly ghostBeltGeo: THREE.BoxGeometry;
  private readonly ghostHoodGeo: THREE.BoxGeometry;
  private readonly ringGeo: THREE.RingGeometry;

  private readonly chevronTex: THREE.CanvasTexture | null;
  private readonly roleOutlineTex: THREE.CanvasTexture | null;

  private readonly padMat: THREE.MeshBasicMaterial;
  private readonly chevronMat: THREE.MeshBasicMaterial;
  private readonly dashMat: THREE.MeshBasicMaterial;
  private readonly rolePadMat: THREE.MeshBasicMaterial;
  private readonly roleOutlineMat: THREE.MeshBasicMaterial;
  private readonly ghostBeltMat: THREE.MeshBasicMaterial;
  private readonly ghostHoodMat: THREE.MeshBasicMaterial;
  private readonly ringMat: THREE.MeshBasicMaterial;

  private readonly padMesh: THREE.InstancedMesh;
  private readonly chevronMesh: THREE.InstancedMesh;
  private readonly tunnelDashMesh: THREE.InstancedMesh;
  private readonly rolePadMesh: THREE.InstancedMesh;
  private readonly roleOutlineMesh: THREE.InstancedMesh;
  private readonly ghostBeltMesh: THREE.InstancedMesh;
  private readonly ghostHoodMesh: THREE.InstancedMesh;
  private readonly anchorRingMesh: THREE.InstancedMesh;

  constructor() {
    this.root.name = 'capytorio-belt-overlay-root';
    this.root.visible = false;

    this.padGeo = new THREE.PlaneGeometry(1, 1);
    this.chevronGeo = new THREE.PlaneGeometry(CAPYTORIO_TILE_SIZE * 0.72, CAPYTORIO_TILE_SIZE * 0.72);
    this.dashGeo = new THREE.BoxGeometry(0.24, 0.08, 0.36);
    this.ghostBeltGeo = new THREE.BoxGeometry(
      CAPYTORIO_TILE_SIZE * 0.82,
      0.16,
      CAPYTORIO_TILE_SIZE * 0.88
    );
    this.ghostHoodGeo = new THREE.BoxGeometry(
      CAPYTORIO_TILE_SIZE * 0.78,
      0.56,
      CAPYTORIO_TILE_SIZE * 0.52
    );
    this.ringGeo = new THREE.RingGeometry(
      CAPYTORIO_TILE_SIZE * 0.44,
      CAPYTORIO_TILE_SIZE * 0.58,
      24
    );

    this.chevronTex = createBeltChevronTexture();
    this.roleOutlineTex = createRoleOutlineTexture();

    this.padMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.chevronMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: this.chevronTex ?? undefined,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.dashMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });
    this.rolePadMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.roleOutlineMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: this.roleOutlineTex ?? undefined,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ghostBeltMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.ghostHoodMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    this.ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.padMesh = this.makePool(this.padGeo, this.padMat, MAX_PADS, 12);
    this.chevronMesh = this.makePool(this.chevronGeo, this.chevronMat, MAX_CHEVRONS, 16);
    this.tunnelDashMesh = this.makePool(this.dashGeo, this.dashMat, MAX_TUNNEL_DASHES, 14);
    this.rolePadMesh = this.makePool(this.padGeo, this.rolePadMat, MAX_ROLE_PADS, 11);
    this.roleOutlineMesh = this.makePool(this.padGeo, this.roleOutlineMat, MAX_ROLE_PADS, 15);
    this.ghostBeltMesh = this.makePool(this.ghostBeltGeo, this.ghostBeltMat, MAX_GHOST_PIECES, 13);
    this.ghostHoodMesh = this.makePool(this.ghostHoodGeo, this.ghostHoodMat, MAX_GHOST_HOODS, 14);
    this.anchorRingMesh = this.makePool(this.ringGeo, this.ringMat, MAX_ANCHOR_RINGS, 17);

    this.root.add(
      this.rolePadMesh,
      this.roleOutlineMesh,
      this.padMesh,
      this.tunnelDashMesh,
      this.ghostBeltMesh,
      this.ghostHoodMesh,
      this.chevronMesh,
      this.anchorRingMesh
    );
  }

  private makePool(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    maxCount: number,
    renderOrder: number
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, maxCount);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.renderOrder = renderOrder;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Pre-initialize instanceColor buffer so setColorAt never reallocates mid-frame
    _color.setHex(0xffffff);
    for (let i = 0; i < Math.min(4, maxCount); i++) {
      mesh.setColorAt(i, _color);
    }
    if (mesh.instanceColor) {
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    return mesh;
  }

  public sync(engine: CapytorioFactoryEngine, timeSec: number, camAltitude = 18): void {
    const highlight = engine.getActiveBeltNetworkHighlight();
    const routePreview = engine.activeBeltRoutePreview;
    const cleanupPreview = engine.activeBeltCleanupPreview;
    const startSnap = engine.beltPlannerStartSnap;
    const pendingGhosts = engine.botNetwork.pendingGhosts;

    const hasPendingBeltGhosts = pendingGhosts.length > 0;
    const hasAnything =
      highlight.active ||
      routePreview !== null ||
      (cleanupPreview !== null && cleanupPreview.active) ||
      startSnap !== null ||
      hasPendingBeltGhosts;

    if (!hasAnything) {
      this.root.visible = false;
      return;
    }

    this.root.visible = true;

    const pulse01 = 0.5 + 0.5 * Math.sin(timeSec * 4.6);
    const flowPhase = (timeSec * 1.4) % 1;
    // Scale chevrons smoothly at medium/high zoom so flow direction stays crisp from overview altitude
    const safeAlt = Number.isFinite(camAltitude) ? camAltitude : 18;
    const chevronZoomScale = Math.max(1, Math.min(2.05, 0.82 + safeAlt * 0.022));
    this.padMat.opacity = 0.26 + pulse01 * 0.14;
    this.rolePadMat.opacity = 0.24 + pulse01 * 0.14;
    this.roleOutlineMat.opacity = 0.72 + pulse01 * 0.26;

    let padCount = 0;
    let chevronCount = 0;
    let dashCount = 0;
    let rolePadCount = 0;
    let roleOutlineCount = 0;
    let ghostBeltCount = 0;
    let ghostHoodCount = 0;
    let ringCount = 0;

    // -------------------------------------------------------------------------
    // 1. Inspected Belt Network Highlight (Producers / Intermediaries / Consumers)
    // -------------------------------------------------------------------------
    if (highlight.active) {
      for (let i = 0; i < highlight.beltTiles.length; i++) {
        const bt = highlight.beltTiles[i];
        const wx = capytorioGridToWorldX(bt.gx);
        const wz = capytorioGridToWorldZ(bt.gz);
        const gy = engine.getTileGroundHeightAt(bt.gx, bt.gz);

        if (padCount < MAX_PADS) {
          _pos.set(wx, gy + 0.16, wz);
          _scale.set(CAPYTORIO_TILE_SIZE * 0.94, CAPYTORIO_TILE_SIZE * 0.94, 1);
          _mat4.compose(_pos, _flatQuat, _scale);
          this.padMesh.setMatrixAt(padCount, _mat4);
          _color.setHex(bt.isBroken ? COLOR_NET_BROKEN : COLOR_NET_BELT);
          this.padMesh.setColorAt(padCount, _color);
          padCount++;
        }

        if (chevronCount < MAX_CHEVRONS) {
          const slide = (flowPhase - 0.5) * CAPYTORIO_TILE_SIZE * 0.34;
          _pos.set(
            wx + DIR_DX[bt.dir] * slide,
            gy + 0.34,
            wz + DIR_DZ[bt.dir] * slide
          );
          _scale.set(chevronZoomScale, chevronZoomScale, 1);
          _mat4.compose(_pos, FLAT_DIR_QUATS[bt.dir], _scale);
          this.chevronMesh.setMatrixAt(chevronCount, _mat4);
          _color.setHex(bt.isBroken ? 0xfef08a : 0xe0f2fe);
          this.chevronMesh.setColorAt(chevronCount, _color);
          chevronCount++;
        }
      }

      // Underground tunnel link dashes inside highlighted network
      for (let i = 0; i < highlight.tunnelLinks.length; i++) {
        const link = highlight.tunnelLinks[i];
        const x0 = capytorioGridToWorldX(link.fromGx);
        const z0 = capytorioGridToWorldZ(link.fromGz);
        const y0 = engine.getTileGroundHeightAt(link.fromGx, link.fromGz);
        const x1 = capytorioGridToWorldX(link.toGx);
        const z1 = capytorioGridToWorldZ(link.toGz);
        const y1 = engine.getTileGroundHeightAt(link.toGx, link.toGz);
        const span = Math.max(1, Math.abs(link.toGx - link.fromGx) + Math.abs(link.toGz - link.fromGz));
        const dashes = Math.min(12, Math.max(3, span * 2));
        for (let d = 0; d < dashes && dashCount < MAX_TUNNEL_DASHES; d++) {
          const t = ((d + flowPhase) / dashes) % 1;
          _pos.set(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + 0.38, z0 + (z1 - z0) * t);
          _scale.set(1, 1, 1);
          _mat4.compose(_pos, DIR_Y_QUATS[link.dir], _scale);
          this.tunnelDashMesh.setMatrixAt(dashCount, _mat4);
          _color.setHex(0x7dd3fc);
          this.tunnelDashMesh.setColorAt(dashCount, _color);
          dashCount++;
        }
      }

      // Producers (Green), Intermediaries (Amber), Consumers (Cyan) — pad + glowing perimeter outline
      for (let i = 0; i < highlight.roleMachines.length && rolePadCount < MAX_ROLE_PADS; i++) {
        const rm = highlight.roleMachines[i];
        const cx = capytorioGridToWorldX(rm.gx + (rm.width - 1) * 0.5);
        const cz = capytorioGridToWorldZ(rm.gz + (rm.height - 1) * 0.5);
        const gy = engine.getTileGroundHeightAt(rm.gx, rm.gz);
        const hex =
          rm.role === 'producer'
            ? COLOR_ROLE_PRODUCER
            : rm.role === 'intermediary'
              ? COLOR_ROLE_INTERMEDIARY
              : COLOR_ROLE_CONSUMER;
        _pos.set(cx, gy + 0.14, cz);
        _scale.set(
          rm.width * CAPYTORIO_TILE_SIZE + 0.22,
          rm.height * CAPYTORIO_TILE_SIZE + 0.22,
          1
        );
        _mat4.compose(_pos, _flatQuat, _scale);
        this.rolePadMesh.setMatrixAt(rolePadCount, _mat4);
        _color.setHex(hex);
        this.rolePadMesh.setColorAt(rolePadCount, _color);
        rolePadCount++;

        if (roleOutlineCount < MAX_ROLE_PADS) {
          _pos.set(cx, gy + 0.2, cz);
          _scale.set(
            rm.width * CAPYTORIO_TILE_SIZE + 0.48,
            rm.height * CAPYTORIO_TILE_SIZE + 0.48,
            1
          );
          _mat4.compose(_pos, _flatQuat, _scale);
          this.roleOutlineMesh.setMatrixAt(roleOutlineCount, _mat4);
          _color.setHex(hex);
          this.roleOutlineMesh.setColorAt(roleOutlineCount, _color);
          roleOutlineCount++;
        }
      }
    }

    // -------------------------------------------------------------------------
    // 2. Start & End Goal Anchor Rings
    // -------------------------------------------------------------------------
    if (startSnap && ringCount < MAX_ANCHOR_RINGS) {
      const s = 0.96 + pulse01 * 0.14;
      const gy = engine.getTileGroundHeightAt(startSnap.gx, startSnap.gz);
      _pos.set(capytorioGridToWorldX(startSnap.gx), gy + 0.36, capytorioGridToWorldZ(startSnap.gz));
      _scale.set(s, s, 1);
      _mat4.compose(_pos, _flatQuat, _scale);
      this.anchorRingMesh.setMatrixAt(ringCount, _mat4);
      _color.setHex(0x22c55e);
      this.anchorRingMesh.setColorAt(ringCount, _color);
      ringCount++;
    }
    if (routePreview?.endSnap && ringCount < MAX_ANCHOR_RINGS) {
      const s = 0.96 + pulse01 * 0.14;
      const gy = engine.getTileGroundHeightAt(routePreview.endSnap.gx, routePreview.endSnap.gz);
      _pos.set(
        capytorioGridToWorldX(routePreview.endSnap.gx),
        gy + 0.36,
        capytorioGridToWorldZ(routePreview.endSnap.gz)
      );
      _scale.set(s, s, 1);
      _mat4.compose(_pos, _flatQuat, _scale);
      this.anchorRingMesh.setMatrixAt(ringCount, _mat4);
      _color.setHex(routePreview.valid ? 0xfbbf24 : COLOR_PREVIEW_INVALID);
      this.anchorRingMesh.setColorAt(ringCount, _color);
      ringCount++;
    }

    // -------------------------------------------------------------------------
    // 3. Planned Route / Suggested Optimal Replacement Ghosts
    // -------------------------------------------------------------------------
    if (routePreview) {
      const previewHex = !routePreview.valid
        ? COLOR_PREVIEW_INVALID
        : routePreview.forceGhost
          ? COLOR_PREVIEW_GHOST
          : !routePreview.affordable
            ? COLOR_PREVIEW_PARTIAL
            : routePreview.locked
              ? COLOR_PREVIEW_LOCKED
              : COLOR_PREVIEW_LIVE;

      // Red pads over existing belt tiles that will be replaced/removed
      for (let i = 0; i < routePreview.removeTiles.length && padCount < MAX_PADS; i++) {
        const rt = routePreview.removeTiles[i];
        const gy = engine.getTileGroundHeightAt(rt.gx, rt.gz);
        _pos.set(capytorioGridToWorldX(rt.gx), gy + 0.2, capytorioGridToWorldZ(rt.gz));
        _scale.set(CAPYTORIO_TILE_SIZE * 0.92, CAPYTORIO_TILE_SIZE * 0.92, 1);
        _mat4.compose(_pos, _flatQuat, _scale);
        this.padMesh.setMatrixAt(padCount, _mat4);
        _color.setHex(COLOR_REMOVE);
        this.padMesh.setColorAt(padCount, _color);
        padCount++;
      }

      // Translucent 3D belt / tunnel pieces + direction chevrons
      for (let i = 0; i < routePreview.pieces.length; i++) {
        const p = routePreview.pieces[i];
        const wx = capytorioGridToWorldX(p.gx);
        const wz = capytorioGridToWorldZ(p.gz);
        const gy = engine.getTileGroundHeightAt(p.gx, p.gz);

        if (ghostBeltCount < MAX_GHOST_PIECES) {
          _pos.set(wx, gy + 0.24, wz);
          _scale.set(1, 1, 1);
          _mat4.compose(_pos, DIR_Y_QUATS[p.dir], _scale);
          this.ghostBeltMesh.setMatrixAt(ghostBeltCount, _mat4);
          _color.setHex(previewHex);
          this.ghostBeltMesh.setColorAt(ghostBeltCount, _color);
          ghostBeltCount++;
        }

        if (p.isTunnel && ghostHoodCount < MAX_GHOST_HOODS) {
          const hoodOffset = p.tunnelRole === 'input' ? 0.16 : -0.16;
          _pos.set(
            wx + DIR_DX[p.dir] * hoodOffset * CAPYTORIO_TILE_SIZE,
            gy + 0.46,
            wz + DIR_DZ[p.dir] * hoodOffset * CAPYTORIO_TILE_SIZE
          );
          _scale.set(1, 1, 1);
          _mat4.compose(_pos, DIR_Y_QUATS[p.dir], _scale);
          this.ghostHoodMesh.setMatrixAt(ghostHoodCount, _mat4);
          _color.setHex(previewHex);
          this.ghostHoodMesh.setColorAt(ghostHoodCount, _color);
          ghostHoodCount++;
        }

        if (chevronCount < MAX_CHEVRONS) {
          _pos.set(wx, gy + (p.isTunnel ? 0.78 : 0.42), wz);
          const s = 0.95 * chevronZoomScale;
          _scale.set(s, s, 1);
          _mat4.compose(_pos, FLAT_DIR_QUATS[p.dir], _scale);
          this.chevronMesh.setMatrixAt(chevronCount, _mat4);
          _color.setHex(0xffffff);
          this.chevronMesh.setColorAt(chevronCount, _color);
          chevronCount++;
        }
      }
    }

    // -------------------------------------------------------------------------
    // 4. Area Cleanup & Auto-Repair Preview
    // -------------------------------------------------------------------------
    if (cleanupPreview && cleanupPreview.active) {
      for (let i = 0; i < cleanupPreview.findings.length; i++) {
        const f = cleanupPreview.findings[i];
        const actionable = isCleanupFindingActionable(f, cleanupPreview);
        const wx = capytorioGridToWorldX(f.gx);
        const wz = capytorioGridToWorldZ(f.gz);
        const gy = engine.getTileGroundHeightAt(f.gx, f.gz);

        if (isUnusedCleanupFindingKind(f.kind)) {
          if (padCount < MAX_PADS) {
            _pos.set(wx, gy + 0.22, wz);
            _scale.set(CAPYTORIO_TILE_SIZE * 0.92, CAPYTORIO_TILE_SIZE * 0.92, 1);
            _mat4.compose(_pos, _flatQuat, _scale);
            this.padMesh.setMatrixAt(padCount, _mat4);
            _color.setHex(actionable ? COLOR_REMOVE : COLOR_PROTECTED);
            this.padMesh.setColorAt(padCount, _color);
            padCount++;
          }
        } else if (actionable && f.suggestedDir !== undefined) {
          if (padCount < MAX_PADS) {
            _pos.set(wx, gy + 0.22, wz);
            _scale.set(CAPYTORIO_TILE_SIZE * 0.92, CAPYTORIO_TILE_SIZE * 0.92, 1);
            _mat4.compose(_pos, _flatQuat, _scale);
            this.padMesh.setMatrixAt(padCount, _mat4);
            _color.setHex(COLOR_FIX_PAD);
            this.padMesh.setColorAt(padCount, _color);
            padCount++;
          }
          if (chevronCount < MAX_CHEVRONS) {
            const lift = 0.46 + pulse01 * 0.08;
            _pos.set(wx, gy + lift, wz);
            const s = 1.12 * chevronZoomScale;
            _scale.set(s, s, 1);
            _mat4.compose(_pos, FLAT_DIR_QUATS[f.suggestedDir], _scale);
            this.chevronMesh.setMatrixAt(chevronCount, _mat4);
            _color.setHex(COLOR_FIX_ARROW);
            this.chevronMesh.setColorAt(chevronCount, _color);
            chevronCount++;
          }
        }
      }
    }

    // -------------------------------------------------------------------------
    // 5. Persistent Belt / Tunnel Construction Ghosts (`botNetwork.pendingGhosts`)
    // -------------------------------------------------------------------------
    for (let i = 0; i < pendingGhosts.length; i++) {
      const g = pendingGhosts[i];
      const spec = resolveCapytorioPlaceableSpec(g.toolId);
      if (!spec || (spec.baseType !== 'belt' && spec.baseType !== 'tunnel' && spec.baseType !== 'splitter')) {
        continue;
      }
      const wx = capytorioGridToWorldX(g.gx);
      const wz = capytorioGridToWorldZ(g.gz);
      const gy = engine.getTileGroundHeightAt(g.gx, g.gz);
      const dir = (g.dir ?? 0) as CapytorioDirection;

      if (ghostBeltCount < MAX_GHOST_PIECES) {
        _pos.set(wx, gy + 0.22, wz);
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, DIR_Y_QUATS[dir], _scale);
        this.ghostBeltMesh.setMatrixAt(ghostBeltCount, _mat4);
        _color.setHex(COLOR_BOT_GHOST);
        this.ghostBeltMesh.setColorAt(ghostBeltCount, _color);
        ghostBeltCount++;
      }
      if (spec.baseType === 'tunnel' && ghostHoodCount < MAX_GHOST_HOODS) {
        _pos.set(wx, gy + 0.44, wz);
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, DIR_Y_QUATS[dir], _scale);
        this.ghostHoodMesh.setMatrixAt(ghostHoodCount, _mat4);
        _color.setHex(COLOR_BOT_GHOST);
        this.ghostHoodMesh.setColorAt(ghostHoodCount, _color);
        ghostHoodCount++;
      }
      if (chevronCount < MAX_CHEVRONS) {
        _pos.set(wx, gy + 0.4, wz);
        const s = 0.88 * chevronZoomScale;
        _scale.set(s, s, 1);
        _mat4.compose(_pos, FLAT_DIR_QUATS[dir], _scale);
        this.chevronMesh.setMatrixAt(chevronCount, _mat4);
        _color.setHex(0xbae6fd);
        this.chevronMesh.setColorAt(chevronCount, _color);
        chevronCount++;
      }
    }

    // Finalize instance counts and mark GPU buffers dirty only when non-empty
    this.flushPool(this.padMesh, padCount);
    this.flushPool(this.chevronMesh, chevronCount);
    this.flushPool(this.tunnelDashMesh, dashCount);
    this.flushPool(this.rolePadMesh, rolePadCount);
    this.flushPool(this.roleOutlineMesh, roleOutlineCount);
    this.flushPool(this.ghostBeltMesh, ghostBeltCount);
    this.flushPool(this.ghostHoodMesh, ghostHoodCount);
    this.flushPool(this.anchorRingMesh, ringCount);
  }

  private flushPool(mesh: THREE.InstancedMesh, count: number): void {
    mesh.count = count;
    mesh.visible = count > 0;
    if (count > 0) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.padMesh.dispose();
    this.chevronMesh.dispose();
    this.tunnelDashMesh.dispose();
    this.rolePadMesh.dispose();
    this.roleOutlineMesh.dispose();
    this.ghostBeltMesh.dispose();
    this.ghostHoodMesh.dispose();
    this.anchorRingMesh.dispose();
    this.padGeo.dispose();
    this.chevronGeo.dispose();
    this.dashGeo.dispose();
    this.ghostBeltGeo.dispose();
    this.ghostHoodGeo.dispose();
    this.ringGeo.dispose();
    this.chevronTex?.dispose();
    this.roleOutlineTex?.dispose();
    this.padMat.dispose();
    this.chevronMat.dispose();
    this.dashMat.dispose();
    this.rolePadMat.dispose();
    this.roleOutlineMat.dispose();
    this.ghostBeltMat.dispose();
    this.ghostHoodMat.dispose();
    this.ringMat.dispose();
  }
}
