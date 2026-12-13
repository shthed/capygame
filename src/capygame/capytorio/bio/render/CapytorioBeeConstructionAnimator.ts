/**
 * Universal Procedural Multi-Stage Bee Construction Animator (All 112 Capytorio Buildings).
 *
 * Lazily decomposes any `THREE.Group` template into bottom-up sorted sub-meshes once per
 * `meshKey`, then animates active `CapytorioBeeConstructionJob` instances through 4 stages:
 *   0.00..0.20  Golden honeycomb wax foundation spreads across exact footprint
 *   0.20..0.50  Base plinths, legs, and lower chassis lock into place
 *   0.50..0.82  Main walls, workbenches, shells, and caps materialize piece-by-piece
 *   0.82..1.00  Upper machinery, tools, crowns, and lamps snap in with pollen weld sparks!
 *
 * Completed buildings are removed cleanly and handed off to `CapytorioInstancedMachineBatcher`.
 */

import * as THREE from 'three';
import {
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
} from '../../core/CapytorioData';
import {
  getBioCrewProfileForSurface,
  type CapytorioBeeConstructionJob,
} from '../CapytorioBioContracts';
import {
  STARTER_COMPANION_BEE_COUNT,
  type CapytorioBeeConstructionSystem,
} from '../CapytorioBeeConstructionSystem';

const MAX_WELD_SPARKS = 256;
const MAX_WAX_PADS = 256;

const _box = new THREE.Box3();
const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();

interface StagedPartMeta {
  readonly meshIndex: number;
  readonly startProgress: number;
  readonly endProgress: number;
  readonly baseY: number;
  readonly baseScaleX: number;
  readonly baseScaleY: number;
  readonly baseScaleZ: number;
}

interface ActiveJobVisual {
  readonly jobId: number;
  readonly group: THREE.Group;
  readonly meshes: THREE.Mesh[];
  readonly stages: StagedPartMeta[];
}

export class CapytorioBeeConstructionAnimator {
  public readonly root = new THREE.Group();
  private readonly activeVisuals = new Map<number, ActiveJobVisual>();
  private readonly seenJobIdsScratch = new Set<number>();

  // Pooled golden honeycomb wax foundation pads
  private readonly waxPadGeo = new THREE.BoxGeometry(1, 0.12, 1);
  private readonly waxPadMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.42,
    transparent: true,
    opacity: 0.78,
    roughness: 0.4,
  });
  private readonly waxPadMesh: THREE.InstancedMesh;

  // Pooled golden pollen weld sparks emitted where hovering bees assemble sub-parts
  private readonly sparkGeo = new THREE.OctahedronGeometry(0.11, 0);
  private readonly sparkMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  private readonly sparkMesh: THREE.InstancedMesh;

  // Starter companion bees instanced pool (4 golden bumblebees orbiting Capybara / building ghosts)
  private readonly starterBeeGeo = new THREE.SphereGeometry(0.28, 8, 6);
  private readonly starterBeeMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xca8a04,
    emissiveIntensity: 0.35,
    roughness: 0.35,
  });
  private readonly starterBeeMesh: THREE.InstancedMesh;

  private readonly starterWingGeo = new THREE.BoxGeometry(0.58, 0.04, 0.24);
  private readonly starterWingMat = new THREE.MeshBasicMaterial({
    color: 0xf8fafc,
    transparent: true,
    opacity: 0.72,
  });
  private readonly starterWingMesh: THREE.InstancedMesh;

  // Tiny translucent cyan-glass EVA space helmets for orbital starter companion bees
  private readonly starterHelmetGeo = new THREE.SphereGeometry(0.42, 8, 6);
  private readonly starterHelmetMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.28,
    roughness: 0.12,
    metalness: 0.15,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  private readonly starterHelmetMesh: THREE.InstancedMesh;

  private readonly eulerScratch = new THREE.Euler();
  private lastAppliedSurfaceId = '';
  private disposeBuildingTemplateFn: ((group: THREE.Group) => void) | null = null;
  private disposed = false;

  public lastRenderedStarterHelmetCount = 0;

  constructor() {
    this.root.name = 'CapytorioBeeConstructionAnimator';
    this.starterBeeGeo.scale(0.92, 0.78, 1.35);

    this.waxPadMesh = new THREE.InstancedMesh(this.waxPadGeo, this.waxPadMat, MAX_WAX_PADS);
    this.waxPadMesh.frustumCulled = false;
    this.waxPadMesh.count = 0;
    this.root.add(this.waxPadMesh);

    this.sparkMesh = new THREE.InstancedMesh(this.sparkGeo, this.sparkMat, MAX_WELD_SPARKS);
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.count = 0;
    this.root.add(this.sparkMesh);

    this.starterBeeMesh = new THREE.InstancedMesh(
      this.starterBeeGeo,
      this.starterBeeMat,
      STARTER_COMPANION_BEE_COUNT
    );
    this.starterBeeMesh.frustumCulled = false;
    this.starterBeeMesh.count = 0;
    this.root.add(this.starterBeeMesh);

    this.starterWingMesh = new THREE.InstancedMesh(
      this.starterWingGeo,
      this.starterWingMat,
      STARTER_COMPANION_BEE_COUNT
    );
    this.starterWingMesh.frustumCulled = false;
    this.starterWingMesh.count = 0;
    this.root.add(this.starterWingMesh);

    this.starterHelmetMesh = new THREE.InstancedMesh(
      this.starterHelmetGeo,
      this.starterHelmetMat,
      STARTER_COMPANION_BEE_COUNT
    );
    this.starterHelmetMesh.frustumCulled = false;
    this.starterHelmetMesh.count = 0;
    this.starterHelmetMesh.visible = false;
    this.starterHelmetMesh.castShadow = false;
    this.starterHelmetMesh.receiveShadow = false;
    this.starterHelmetMesh.renderOrder = 3;
    this.root.add(this.starterHelmetMesh);
  }

  /**
   * Decomposes any building template `THREE.Group` into bottom-up assembly stages automatically.
   * Exposed as a pure helper so unit tests can verify all 112 Capytorio buildings cleanly.
   */
  public static decomposeGroupIntoStages(group: THREE.Group): {
    meshes: THREE.Mesh[];
    stages: StagedPartMeta[];
  } {
    group.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    const minYs: number[] = [];
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        meshes.push(mesh);
        if (mesh.geometry && !mesh.geometry.boundingBox) {
          mesh.geometry.computeBoundingBox();
        }
        if (mesh.geometry?.boundingBox) {
          _box.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
          minYs.push(_box.min.y);
        } else {
          minYs.push(mesh.position.y);
        }
      }
    });

    const indices = meshes.map((_, i) => i);
    indices.sort((a, b) => minYs[a] - minYs[b]);

    const stages: StagedPartMeta[] = [];
    const total = Math.max(1, indices.length);
    for (let rank = 0; rank < indices.length; rank++) {
      const meshIndex = indices[rank];
      const mesh = meshes[meshIndex];
      const frac = rank / total;
      // Spread sub-parts across progress 0.16 .. 0.96 so wax foundation lays first and cap finishes at 1.0
      const startProgress = 0.16 + frac * 0.68;
      const endProgress = Math.min(1.0, startProgress + Math.max(0.14, 0.28 / Math.sqrt(total)));
      stages.push({
        meshIndex,
        startProgress,
        endProgress,
        baseY: mesh.position.y,
        baseScaleX: mesh.scale.x,
        baseScaleY: mesh.scale.y,
        baseScaleZ: mesh.scale.z,
      });
    }
    return { meshes, stages };
  }

  public sync(params: {
    system: CapytorioBeeConstructionSystem;
    timeSec: number;
    showStarterBees: boolean;
    getTerrainYAtLocal: (lx: number, lz: number) => number;
    createBuildingTemplate: (job: CapytorioBeeConstructionJob) => THREE.Group;
    disposeBuildingTemplate?: (group: THREE.Group) => void;
    surfaceId?: string;
  }): void {
    if (this.disposed) return;

    const { system, timeSec, showStarterBees, getTerrainYAtLocal, createBuildingTemplate } = params;
    if (params.disposeBuildingTemplate) {
      this.disposeBuildingTemplateFn = params.disposeBuildingTemplate;
    }
    const safeTimeSec = Number.isFinite(timeSec) ? timeSec : 0;
    const resolvedSurfaceId = params.surfaceId ?? 'capys_world';
    const profile = getBioCrewProfileForSurface(resolvedSurfaceId);
    if (resolvedSurfaceId !== this.lastAppliedSurfaceId) {
      this.lastAppliedSurfaceId = resolvedSurfaceId;
      this.starterBeeMat.color.setHex(profile.beeBodyHex);
      this.starterBeeMat.emissive.setHex(profile.beeEmissiveHex);
    }

    this.seenJobIdsScratch.clear();

    let padIdx = 0;
    let sparkIdx = 0;

    // 1. Update every active physical building assembly job
    for (let i = 0; i < system.jobs.length; i++) {
      const job = system.jobs[i];
      this.seenJobIdsScratch.add(job.id);

      const lx = (job.gx + (job.width - 1) * 0.5) * CAPYTORIO_TILE_SIZE;
      const lz = (job.gz + (job.height - 1) * 0.5) * CAPYTORIO_TILE_SIZE;
      const wx = CAPYTORIO_WORLD_ORIGIN_X + lx;
      const wz = CAPYTORIO_WORLD_ORIGIN_Z + lz;
      const groundY = getTerrainYAtLocal(lx, lz);

      // Golden honeycomb wax foundation pad expanding from 0.0 -> 0.22 progress
      if (padIdx < MAX_WAX_PADS) {
        const padFrac = Math.min(1, job.progress01 / 0.22);
        const ease = 1 - (1 - padFrac) * (1 - padFrac);
        _pos.set(wx, groundY + 0.06, wz);
        _quat.identity();
        _scale.set(
          Math.max(0.1, job.width * CAPYTORIO_TILE_SIZE * 0.94 * ease),
          1,
          Math.max(0.1, job.height * CAPYTORIO_TILE_SIZE * 0.94 * ease)
        );
        _mat4.compose(_pos, _quat, _scale);
        this.waxPadMesh.setMatrixAt(padIdx++, _mat4);
      }

      let vis = this.activeVisuals.get(job.id);
      if (!vis) {
        const group = createBuildingTemplate(job);
        const decomposed = CapytorioBeeConstructionAnimator.decomposeGroupIntoStages(group);
        group.position.set(wx, groundY, wz);
        group.rotation.y = job.dir * (-Math.PI * 0.5);
        this.root.add(group);
        vis = {
          jobId: job.id,
          group,
          meshes: decomposed.meshes,
          stages: decomposed.stages,
        };
        this.activeVisuals.set(job.id, vis);
      } else {
        vis.group.position.set(wx, groundY, wz);
      }

      // Animate sub-meshes smoothly from bottom-up stages
      for (let si = 0; si < vis.stages.length; si++) {
        const st = vis.stages[si];
        const mesh = vis.meshes[st.meshIndex];
        if (job.progress01 <= st.startProgress) {
          mesh.visible = false;
          continue;
        }
        mesh.visible = true;
        const localT = Math.min(
          1,
          (job.progress01 - st.startProgress) / Math.max(0.01, st.endProgress - st.startProgress)
        );
        // Overshoot snap-in bounce easing
        const sEase = localT < 1 ? 1 - Math.pow(1 - localT, 3) : 1;
        const dropOffset = (1 - sEase) * 0.65;
        mesh.position.y = st.baseY + dropOffset;
        mesh.scale.set(
          st.baseScaleX * (0.25 + 0.75 * sEase),
          st.baseScaleY * (0.25 + 0.75 * sEase),
          st.baseScaleZ * (0.25 + 0.75 * sEase)
        );
      }

      // Emit shimmering golden pollen weld sparks around active jobs
      if (job.assignedBeeCount > 0 && sparkIdx + 3 < MAX_WELD_SPARKS) {
        const radius = Math.max(0.6, Math.max(job.width, job.height) * 0.42 * CAPYTORIO_TILE_SIZE);
        for (let sp = 0; sp < 3; sp++) {
          const ang = safeTimeSec * 5.4 + job.id * 1.7 + sp * 2.1;
          const sx = wx + Math.cos(ang) * radius * (0.65 + 0.35 * Math.sin(safeTimeSec * 9 + sp));
          const sz = wz + Math.sin(ang) * radius * (0.65 + 0.35 * Math.cos(safeTimeSec * 8 + sp));
          const sy = groundY + 0.4 + job.progress01 * 1.9 + Math.abs(Math.sin(safeTimeSec * 12 + sp)) * 0.45;
          const sc = 0.6 + 0.65 * Math.abs(Math.sin(safeTimeSec * 14 + sp * 1.3));
          _pos.set(sx, sy, sz);
          _quat.identity();
          _scale.set(sc, sc, sc);
          _mat4.compose(_pos, _quat, _scale);
          this.sparkMesh.setMatrixAt(sparkIdx++, _mat4);
        }
      }
    }

    // Remove finished/canceled job visuals cleanly
    for (const [jobId, vis] of this.activeVisuals.entries()) {
      if (!this.seenJobIdsScratch.has(jobId)) {
        this.root.remove(vis.group);
        this.disposeBuildingTemplateFn?.(vis.group);
        this.activeVisuals.delete(jobId);
      }
    }

    this.waxPadMesh.count = padIdx;
    this.waxPadMesh.visible = padIdx > 0;
    if (padIdx > 0) this.waxPadMesh.instanceMatrix.needsUpdate = true;

    this.sparkMesh.count = sparkIdx;
    this.sparkMesh.visible = sparkIdx > 0;
    if (sparkIdx > 0) this.sparkMesh.instanceMatrix.needsUpdate = true;

    // 2. Render the 4 Starter Companion Bees orbiting Capybara / manufacturing buildings!
    const showStarterHelmets = showStarterBees && profile.wearsSpaceHelmet;
    this.starterBeeMesh.visible = showStarterBees;
    this.starterWingMesh.visible = showStarterBees;
    this.starterHelmetMesh.visible = showStarterHelmets;
    if (showStarterBees) {
      for (let b = 0; b < STARTER_COMPANION_BEE_COUNT; b++) {
        const bx = CAPYTORIO_WORLD_ORIGIN_X + system.starterBeeX[b];
        const bz = CAPYTORIO_WORLD_ORIGIN_Z + system.starterBeeZ[b];
        const by = getTerrainYAtLocal(system.starterBeeX[b], system.starterBeeZ[b]) + system.starterBeeY[b];
        _pos.set(bx, by, bz);
        this.eulerScratch.set(0, system.starterBeeYaw[b], 0);
        _quat.setFromEuler(this.eulerScratch);
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat, _scale);
        this.starterBeeMesh.setMatrixAt(b, _mat4);

        if (showStarterHelmets) {
          this.starterHelmetMesh.setMatrixAt(b, _mat4);
        }

        const wingFlap = 0.6 + Math.abs(Math.sin(safeTimeSec * 38.0 + b * 1.9)) * 0.6;
        _pos.set(bx, by + 0.16, bz);
        _scale.set(1, wingFlap, 1);
        _mat4.compose(_pos, _quat, _scale);
        this.starterWingMesh.setMatrixAt(b, _mat4);
      }
      this.starterBeeMesh.count = STARTER_COMPANION_BEE_COUNT;
      this.starterBeeMesh.instanceMatrix.needsUpdate = true;
      this.starterWingMesh.count = STARTER_COMPANION_BEE_COUNT;
      this.starterWingMesh.instanceMatrix.needsUpdate = true;
      if (showStarterHelmets) {
        this.starterHelmetMesh.count = STARTER_COMPANION_BEE_COUNT;
        this.starterHelmetMesh.instanceMatrix.needsUpdate = true;
        this.lastRenderedStarterHelmetCount = STARTER_COMPANION_BEE_COUNT;
      } else {
        this.starterHelmetMesh.count = 0;
        this.lastRenderedStarterHelmetCount = 0;
      }
    } else {
      this.starterHelmetMesh.count = 0;
      this.lastRenderedStarterHelmetCount = 0;
    }
  }

  public clearActiveVisuals(): void {
    for (const vis of this.activeVisuals.values()) {
      this.root.remove(vis.group);
      this.disposeBuildingTemplateFn?.(vis.group);
    }
    this.activeVisuals.clear();
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearActiveVisuals();
    this.disposeBuildingTemplateFn = null;
    this.waxPadGeo.dispose();
    this.waxPadMat.dispose();
    this.waxPadMesh.dispose();
    this.sparkGeo.dispose();
    this.sparkMat.dispose();
    this.sparkMesh.dispose();
    this.starterBeeGeo.dispose();
    this.starterBeeMat.dispose();
    this.starterBeeMesh.dispose();
    this.starterWingGeo.dispose();
    this.starterWingMat.dispose();
    this.starterWingMesh.dispose();
    this.starterHelmetGeo.dispose();
    this.starterHelmetMat.dispose();
    this.starterHelmetMesh.dispose();
  }
}
