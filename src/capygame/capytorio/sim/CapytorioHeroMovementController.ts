/**
 * Hierarchical A* Capybara hero pathing, surface recovery pop, and soft/hard obstacle
 * collision resolution extracted from CapytorioPlayController.
 */
import * as THREE from 'three';
import { AudioService } from '../../services/AudioService';
import {
  HERO_COLLISION_RADIUS,
  HERO_BUILDING_SQUEEZE_RADIUS,
  HERO_TREE_SQUEEZE_RADIUS,
  CAPYTORIO_BUILDING_CORNER_RADIUS,
  UFO_HULL_COLLISION_RADIUS,
  computeCapytorioMachineWorldAabb,
  isCapytorioMachineSolid,
  isCapytorioJumpablePipeVariant,
  isCapytorioWeavablePoleVariant,
  resetUndergroundBeltTransitState,
  resolveCircleCirclePush,
  resolveCircleRoundedAabbPush,
} from '../../engine/SurfaceCollisionMath';
import {
  HERO_PATH_MAX_WAYPOINTS,
  computeCapytorioHeroPath,
  type HeroPathQueryMeta,
} from './CapytorioHeroPathfinder';
import {
  CAPYTORIO_TILE_SIZE_CONST as CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X_CONST as CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z_CONST as CAPYTORIO_WORLD_ORIGIN_Z,
  worldToCapytorioGridXLite as worldToCapytorioGridX,
  worldToCapytorioGridZLite as worldToCapytorioGridZ,
} from '../CapytorioStateGuard';
import type { CapytorioHostBridge } from '../CapytorioHostBridge';

const _raycaster = new THREE.Raycaster();
const _capyGroundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _capyGroundHit = new THREE.Vector3();
const _capyPointerNdc = new THREE.Vector2();
const _pointerNdc = new THREE.Vector2();

export interface CapytorioHeroMovementHost {
  readonly host: CapytorioHostBridge;
  heroPathActive: boolean;
  walkHomePathActive: boolean;
  heroPathHasMoreLegs: boolean;
  readonly heroPathX: Float32Array;
  readonly heroPathZ: Float32Array;
  heroPathLen: number;
  heroPathIdx: number;
  heroPathGoalX: number;
  heroPathGoalZ: number;
  heroPathTopoRev: number;
  heroPathStuckSec: number;
  heroPathLastX: number;
  heroPathLastZ: number;
  heroPathReplanCount: number;
  readonly heroPathMetaScratch: HeroPathQueryMeta;
  readonly remoteViewActive: boolean;
  readonly isHeroPathTileBlocked: (gx: number, gz: number) => boolean;
  isTutorialInteractiveActive(): boolean;
}

export class CapytorioHeroMovementController {
  constructor(private readonly ctrl: CapytorioHeroMovementHost) {}

  public cancelHeroPath(): void {
    this.ctrl.heroPathActive = false;
    this.ctrl.walkHomePathActive = false;
    this.ctrl.heroPathHasMoreLegs = false;
    this.ctrl.heroPathLen = 0;
    this.ctrl.heroPathIdx = 0;
    this.ctrl.heroPathStuckSec = 0;
    this.ctrl.heroPathReplanCount = 0;
  }

  public isHeroPathActive(): boolean {
    return this.ctrl.heroPathActive && this.ctrl.heroPathIdx < this.ctrl.heroPathLen;
  }

  public planNextHeroPathLeg(goalLocalX: number, goalLocalZ: number): boolean {
    if (!this.ctrl.host.capytorioEngine) return false;
    const count = computeCapytorioHeroPath(
      this.ctrl.host.heroLocalPos.x,
      this.ctrl.host.heroLocalPos.z,
      goalLocalX,
      goalLocalZ,
      this.ctrl.isHeroPathTileBlocked,
      this.ctrl.heroPathX,
      this.ctrl.heroPathZ,
      HERO_PATH_MAX_WAYPOINTS,
      CAPYTORIO_TILE_SIZE,
      this.ctrl.heroPathMetaScratch
    );
    if (count <= 0) {
      return false;
    }
    this.ctrl.heroPathLen = count;
    this.ctrl.heroPathIdx = 0;
    this.ctrl.heroPathGoalX = goalLocalX;
    this.ctrl.heroPathGoalZ = goalLocalZ;
    this.ctrl.heroPathHasMoreLegs = this.ctrl.heroPathMetaScratch.hasMoreLegs;
    this.ctrl.heroPathTopoRev = this.ctrl.host.capytorioEngine.topologyRevision;
    this.ctrl.heroPathStuckSec = 0;
    this.ctrl.heroPathLastX = this.ctrl.host.heroLocalPos.x;
    this.ctrl.heroPathLastZ = this.ctrl.host.heroLocalPos.z;
    return true;
  }

  public commandHeroPathToLocal(goalLocalX: number, goalLocalZ: number): boolean {
    if (
      !this.ctrl.host.capytorioEngine ||
      this.ctrl.host.currentMode !== 'capytorio' ||
      this.ctrl.host.cosmicStage !== 'playing' ||
      this.ctrl.remoteViewActive ||
      this.ctrl.host.ufoFlightState.phase !== 'parked_on_ground' ||
      Boolean(this.ctrl.host.capytorioEngine.vehicleSystem?.getEmbarkedVehicle()) ||
      Boolean(this.ctrl.host.capytorioEngine.getEmbarkedTrain())
    ) {
      return false;
    }
    if (this.ctrl.isTutorialInteractiveActive()) {
      return false;
    }
    if (!this.planNextHeroPathLeg(goalLocalX, goalLocalZ)) {
      this.cancelHeroPath();
      return false;
    }
    this.ctrl.host.capytorioWalkHomeActive = false;
    this.ctrl.walkHomePathActive = false;
    this.ctrl.heroPathReplanCount = 0;
    this.ctrl.heroPathActive = true;
    return true;
  }

  public commandHeroPathToNdc(ndcX: number, ndcY: number): boolean {
    if (!this.ctrl.host.capytorioEngine) return false;
    _pointerNdc.set(ndcX, ndcY);
    _raycaster.setFromCamera(_pointerNdc, this.ctrl.host.camera);
    if (!_raycaster.ray.intersectPlane(_capyGroundPlane, _capyGroundHit)) {
      return false;
    }
    const localX = _capyGroundHit.x - CAPYTORIO_WORLD_ORIGIN_X;
    const localZ = _capyGroundHit.z - CAPYTORIO_WORLD_ORIGIN_Z;
    return this.commandHeroPathToLocal(localX, localZ);
  }


  public popHeroSafelyToCapytorioSurface(preferredLocalX: number, preferredLocalZ: number): void {
    const startX = this.ctrl.host.heroTunnelTransit.startX;
    const startZ = this.ctrl.host.heroTunnelTransit.startZ;
    resetUndergroundBeltTransitState(this.ctrl.host.heroTunnelTransit);
    this.ctrl.host.heroTunnelDustTimer = 0;
    this.ctrl.host.heroCapy.visible = true;
    this.ctrl.host.heroLocalPos.y = 0;
    this.ctrl.host.heroVelocity.set(0, 0, 0);

    let safeX = preferredLocalX;
    let safeZ = preferredLocalZ;
    if (this.ctrl.host.isCapytorioSmartDragLocalBlocked(safeX, safeZ)) {
      if (!this.ctrl.host.isCapytorioSmartDragLocalBlocked(startX, startZ)) {
        safeX = startX;
        safeZ = startZ;
      } else {
        const baseGx = Math.round(preferredLocalX / CAPYTORIO_TILE_SIZE);
        const baseGz = Math.round(preferredLocalZ / CAPYTORIO_TILE_SIZE);
        let found = false;
        for (let r = 1; r <= 6 && !found; r++) {
          for (let dx = -r; dx <= r && !found; dx++) {
            for (let dz = -r; dz <= r && !found; dz++) {
              if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
              const cx = (baseGx + dx) * CAPYTORIO_TILE_SIZE;
              const cz = (baseGz + dz) * CAPYTORIO_TILE_SIZE;
              if (!this.ctrl.host.isCapytorioSmartDragLocalBlocked(cx, cz)) {
                safeX = cx;
                safeZ = cz;
                found = true;
              }
            }
          }
        }
      }
    }

    this.ctrl.host.heroLocalPos.x = safeX;
    this.ctrl.host.heroLocalPos.z = safeZ;
    this.ctrl.host.heroPipeHopTimer = 0.001;
    this.ctrl.host.heroPipeHopDuration = 0.26;
    this.ctrl.host.heroTunnelWarpCooldown = 0.55;
    this.ctrl.host.heroLastTunnelExitId = -1;
    AudioService.playJump();
    this.ctrl.host.vfxEngine?.emitBurst(
      CAPYTORIO_WORLD_ORIGIN_X + safeX,
      0.25,
      CAPYTORIO_WORLD_ORIGIN_Z + safeZ,
      'turf_dust',
      6
    );
  }


  public resolveCapytorioHeroCollisions(
    originX: number,
    originZ: number,
    prevLocalX: number = this.ctrl.host.heroLocalPos.x,
    prevLocalZ: number = this.ctrl.host.heroLocalPos.z
  ): void {
    const targetWx = originX + this.ctrl.host.heroLocalPos.x;
    const targetWz = originZ + this.ctrl.host.heroLocalPos.z;
    const startWx = originX + prevLocalX;
    const startWz = originZ + prevLocalZ;
    const moveDx = targetWx - startWx;
    const moveDz = targetWz - startWz;
    const moveDist = Math.hypot(moveDx, moveDz);
    const substeps = moveDist > 0.35 ? Math.min(6, Math.ceil(moveDist / 0.35)) : 1;
    const stepDx = moveDx / substeps;
    const stepDz = moveDz / substeps;
    let wx = substeps > 1 ? startWx : targetWx;
    let wz = substeps > 1 ? startWz : targetWz;

    const engine = this.ctrl.host.capytorioEngine;
    const jetpackHoverActive = Boolean(engine?.isHeroJetpackHoverActive());
    const ufoParkedHere =
      this.ctrl.host.ufoFlightState.phase === 'parked_on_ground' &&
      this.ctrl.host.ufoFlightState.site.id === 'capytorio';
    const site = this.ctrl.host.ufoFlightState.site;

    for (let sub = 0; sub < substeps; sub++) {
      if (substeps > 1) {
        wx += stepDx;
        wz += stepDz;
      }

      for (let pass = 0; pass < 3; pass++) {
        let anyPush = false;
        if (engine) {
          const heroGx = worldToCapytorioGridX(wx);
          const heroGz = worldToCapytorioGridZ(wz);
          this.ctrl.host.nearbySolidMachinesScratch.length = 0;

          if (!jetpackHoverActive) {
            for (let dx = -2; dx <= 2; dx++) {
              for (let dz = -2; dz <= 2; dz++) {
                const m = engine.getMachineAt(heroGx + dx, heroGz + dz);
                if (!m || !isCapytorioMachineSolid(m.type, m.variantItemId)) continue;
                if (engine.isGateOpen(m)) continue;
                let seen = false;
                for (let k = 0; k < this.ctrl.host.nearbySolidMachinesScratch.length; k++) {
                  if (this.ctrl.host.nearbySolidMachinesScratch[k] === m) {
                    seen = true;
                    break;
                  }
                }
                if (seen) continue;
                this.ctrl.host.nearbySolidMachinesScratch.push(m);

                const fp = engine.getMachineFootprint(m);
                computeCapytorioMachineWorldAabb(
                  originX,
                  originZ,
                  m.gx,
                  m.gz,
                  fp.width,
                  fp.height,
                  this.ctrl.host.buildingAabbScratch
                );
                if (
                  resolveCircleRoundedAabbPush(
                    wx,
                    wz,
                    HERO_BUILDING_SQUEEZE_RADIUS,
                    this.ctrl.host.buildingAabbScratch.minX,
                    this.ctrl.host.buildingAabbScratch.minZ,
                    this.ctrl.host.buildingAabbScratch.maxX,
                    this.ctrl.host.buildingAabbScratch.maxZ,
                    CAPYTORIO_BUILDING_CORNER_RADIUS,
                    this.ctrl.host.collisionPushScratch
                  )
                ) {
                  wx = this.ctrl.host.collisionPushScratch.x;
                  wz = this.ctrl.host.collisionPushScratch.z;
                  anyPush = true;
                }
              }
            }
          }

          // Strict 3D solid-body collisions against standing grove trees, wild Kennels,
          // Meadow Sausage Dog articulated bodies, and grounded felled rolling trees.
          let lx = wx - originX;
          let lz = wz - originZ;
          const heroMinY = this.ctrl.host.heroLocalPos.y;
          const heroMaxY = heroMinY + 1.55;

          const moveDirX = moveDist > 1e-4 ? moveDx / moveDist : this.ctrl.host.moveInput.x;
          const moveDirZ = moveDist > 1e-4 ? moveDz / moveDist : this.ctrl.host.moveInput.z;
          if (
            engine.resolveStandingTreePush(
              lx,
              lz,
              HERO_TREE_SQUEEZE_RADIUS,
              this.ctrl.host.collisionPushScratch,
              true,
              moveDirX,
              moveDirZ
            )
          ) {
            lx = this.ctrl.host.collisionPushScratch.x;
            lz = this.ctrl.host.collisionPushScratch.z;
            anyPush = true;
          }
          if (engine.resolveKennelPush(lx, lz, HERO_COLLISION_RADIUS, this.ctrl.host.collisionPushScratch)) {
            lx = this.ctrl.host.collisionPushScratch.x;
            lz = this.ctrl.host.collisionPushScratch.z;
            anyPush = true;
          }
          if (
            engine.resolveSausageDogPush(
              lx,
              lz,
              HERO_COLLISION_RADIUS,
              heroMinY,
              heroMaxY,
              this.ctrl.host.collisionPushScratch,
              true
            )
          ) {
            lx = this.ctrl.host.collisionPushScratch.x;
            lz = this.ctrl.host.collisionPushScratch.z;
            anyPush = true;
          }
          if (
            engine.resolveFallenTreePush(
              lx,
              lz,
              HERO_COLLISION_RADIUS,
              heroMinY,
              heroMaxY,
              this.ctrl.host.collisionPushScratch
            )
          ) {
            lx = this.ctrl.host.collisionPushScratch.x;
            lz = this.ctrl.host.collisionPushScratch.z;
            anyPush = true;
          }
          wx = originX + lx;
          wz = originZ + lz;
        }

        if (ufoParkedHere) {
          if (
            resolveCircleCirclePush(
              wx,
              wz,
              HERO_COLLISION_RADIUS,
              site.padX,
              site.padZ,
              UFO_HULL_COLLISION_RADIUS,
              this.ctrl.host.collisionPushScratch
            )
          ) {
            wx = this.ctrl.host.collisionPushScratch.x;
            wz = this.ctrl.host.collisionPushScratch.z;
            anyPush = true;
          }
        }
        if (!anyPush) break;
      }
    }

    this.ctrl.host.heroLocalPos.x = wx - originX;
    this.ctrl.host.heroLocalPos.z = wz - originZ;
  }

  // =========================================================================
  // Milestone 2: Hybrid Smart Rail Planner, Train Inspector, Vehicles & Dogs
  // =========================================================================

}
