/**
 * Universal Physical Bee Construction Simulation (All 112 Capytorio Buildings).
 *
 * Every placed building (hand-click or blueprint) can enter an active physical construction
 * job manufactured piece-by-piece by:
 * - 4 built-in Starter Companion Bees anchored at the Capybara / UFO Landing Pad (Day-1 ready!)
 * - Hive Worker & Quality Queen Bees dispatched from nearby Beehive Beeports
 *
 * Strictly zero per-frame heap allocations inside `step()`.
 */

import { CAPYTORIO_TILE_SIZE, type CapytorioItemId } from '../core/CapytorioData';
import { getCapytorioToolFootprint } from '../core/CapytorioSimConstants';
import {
  normalizeCapytorioQuality,
  type CapytorioQualityId,
} from '../networks/CapytorioQualitySystem';
import {
  getCapytorioQueenBeeStats,
  type CapytorioBeeConstructionJob,
  type CapytorioBioSerializedState,
} from './CapytorioBioContracts';

export const MAX_LIVE_CONSTRUCTION_JOBS = 256;
export const STARTER_COMPANION_BEE_COUNT = 4;

export const STARTER_BEE_IDLE = 0;
export const STARTER_BEE_FLYING_TO_JOB = 1;
export const STARTER_BEE_BUILDING = 2;
export const STARTER_BEE_RETURNING = 3;

export interface BeeConstructionStepContext {
  dt: number;
  timeSec: number;
  heroLx: number;
  heroLz: number;
  /** Additional external bee speed contributions from nearby Beehive Worker/Queen Bees per jobId. */
  getExternalBeeBonusForJob?: (job: CapytorioBeeConstructionJob) => {
    beeCount: number;
    queenSpeedSum: number;
  };
  onJobCompleted: (job: CapytorioBeeConstructionJob) => void;
}

export function computeBaseConstructionDurationSec(width: number, height: number): number {
  const area = Math.max(1, width * height);
  if (area <= 1) return 1.1;
  if (area <= 4) return 1.8;
  if (area <= 9) return 2.4;
  if (area <= 16) return 3.2;
  if (area <= 25) return 3.8;
  return 4.5;
}

export class CapytorioBeeConstructionSystem {
  public readonly jobs: CapytorioBeeConstructionJob[] = [];
  private nextJobId = 1;

  // Zero-allocation SoA Starter Companion Bee fleet (4 bees orbiting Capybara / UFO)
  public readonly starterBeeState = new Uint8Array(STARTER_COMPANION_BEE_COUNT);
  public readonly starterBeeX = new Float32Array(STARTER_COMPANION_BEE_COUNT);
  public readonly starterBeeY = new Float32Array(STARTER_COMPANION_BEE_COUNT);
  public readonly starterBeeZ = new Float32Array(STARTER_COMPANION_BEE_COUNT);
  public readonly starterBeeYaw = new Float32Array(STARTER_COMPANION_BEE_COUNT);
  public readonly starterBeeJobId = new Int32Array(STARTER_COMPANION_BEE_COUNT);
  public readonly starterBeeOrbitAngle = new Float32Array(STARTER_COMPANION_BEE_COUNT);
  public readonly starterBeeWeldActive = new Uint8Array(STARTER_COMPANION_BEE_COUNT);

  /** Scratch array for completed jobs (reused each tick, zero allocations). */
  private readonly completedScratch: CapytorioBeeConstructionJob[] = [];

  constructor() {
    this.reset(0, 0);
  }

  public reset(heroLx: number = 0, heroLz: number = 0): void {
    this.jobs.length = 0;
    this.nextJobId = 1;
    this.completedScratch.length = 0;
    for (let i = 0; i < STARTER_COMPANION_BEE_COUNT; i++) {
      const ang = (i / STARTER_COMPANION_BEE_COUNT) * Math.PI * 2;
      this.starterBeeState[i] = STARTER_BEE_IDLE;
      this.starterBeeX[i] = heroLx + Math.cos(ang) * 1.6;
      this.starterBeeY[i] = 2.15;
      this.starterBeeZ[i] = heroLz + Math.sin(ang) * 1.6;
      this.starterBeeYaw[i] = ang;
      this.starterBeeJobId[i] = -1;
      this.starterBeeOrbitAngle[i] = ang;
      this.starterBeeWeldActive[i] = 0;
    }
  }

  public hasJobOverlapping(gx: number, gz: number, width: number, height: number): boolean {
    for (let i = 0; i < this.jobs.length; i++) {
      const j = this.jobs[i];
      const overlaps =
        gx < j.gx + j.width &&
        gx + width > j.gx &&
        gz < j.gz + j.height &&
        gz + height > j.gz;
      if (overlaps) return true;
    }
    return false;
  }

  public findJobAtTile(gx: number, gz: number): CapytorioBeeConstructionJob | null {
    for (let i = 0; i < this.jobs.length; i++) {
      const j = this.jobs[i];
      if (gx >= j.gx && gx < j.gx + j.width && gz >= j.gz && gz < j.gz + j.height) {
        return j;
      }
    }
    return null;
  }

  public findJobById(jobId: number): CapytorioBeeConstructionJob | null {
    for (let i = 0; i < this.jobs.length; i++) {
      if (this.jobs[i].id === jobId) return this.jobs[i];
    }
    return null;
  }

  public removeJobById(jobId: number): CapytorioBeeConstructionJob | null {
    for (let i = 0; i < this.jobs.length; i++) {
      if (this.jobs[i].id === jobId) {
        const [removed] = this.jobs.splice(i, 1);
        for (let b = 0; b < STARTER_COMPANION_BEE_COUNT; b++) {
          if (this.starterBeeJobId[b] === jobId) {
            this.starterBeeJobId[b] = -1;
            this.starterBeeState[b] = STARTER_BEE_RETURNING;
            this.starterBeeWeldActive[b] = 0;
          }
        }
        return removed;
      }
    }
    return null;
  }

  /**
   * Cancels and removes any active construction job covering tile `(gx, gz)`,
   * returning assigned Starter Companion Bees cleanly to idle state with zero allocations.
   */
  public cancelJobAtTile(gx: number, gz: number): CapytorioBeeConstructionJob | null {
    for (let i = 0; i < this.jobs.length; i++) {
      const j = this.jobs[i];
      if (gx >= j.gx && gx < j.gx + j.width && gz >= j.gz && gz < j.gz + j.height) {
        for (let k = i; k < this.jobs.length - 1; k++) {
          this.jobs[k] = this.jobs[k + 1];
        }
        this.jobs.pop();
        for (let b = 0; b < STARTER_COMPANION_BEE_COUNT; b++) {
          if (this.starterBeeJobId[b] === j.id) {
            this.starterBeeJobId[b] = -1;
            this.starterBeeState[b] = STARTER_BEE_IDLE;
            this.starterBeeWeldActive[b] = 0;
          }
        }
        return j;
      }
    }
    return null;
  }

  public enqueueJob(params: {
    gx: number;
    gz: number;
    toolId: CapytorioItemId;
    dir: 0 | 1 | 2 | 3;
    recipeId?: string;
    flipped?: boolean;
    quality?: CapytorioQualityId;
    machineId?: number;
    initialProgress01?: number;
    paidPocketItem?: boolean;
  }): CapytorioBeeConstructionJob | null {
    const fp = getCapytorioToolFootprint(params.toolId, params.dir);
    if (this.hasJobOverlapping(params.gx, params.gz, fp.width, fp.height)) {
      return null;
    }
    if (this.jobs.length >= MAX_LIVE_CONSTRUCTION_JOBS) {
      return null;
    }
    const job: CapytorioBeeConstructionJob = {
      id: this.nextJobId++,
      gx: params.gx,
      gz: params.gz,
      toolId: params.toolId,
      dir: params.dir,
      recipeId: params.recipeId,
      flipped: params.flipped,
      quality: normalizeCapytorioQuality(params.quality),
      width: fp.width,
      height: fp.height,
      progress01: Math.max(0, Math.min(0.99, params.initialProgress01 ?? 0)),
      baseDurationSec: computeBaseConstructionDurationSec(fp.width, fp.height),
      assignedBeeCount: 0,
      assignedQueenSpeedSum: 0,
      machineId: params.machineId,
      paidPocketItem: params.paidPocketItem,
    };
    this.jobs.push(job);
    return job;
  }

  /**
   * Accelerates an active construction job from an arriving hive Worker or Quality Queen Bee.
   */
  public applyHiveBeeWork(
    jobId: number,
    beeQuality: CapytorioQualityId,
    dt: number
  ): boolean {
    const job = this.findJobById(jobId);
    if (!job) return false;
    const stats = getCapytorioQueenBeeStats(beeQuality);
    job.assignedBeeCount += 1;
    job.assignedQueenSpeedSum += stats.buildSpeedMult;
    job.progress01 = Math.min(
      1.0,
      job.progress01 + (dt * stats.buildSpeedMult) / Math.max(0.25, job.baseDurationSec)
    );
    return job.progress01 >= 1.0;
  }

  public step(ctx: BeeConstructionStepContext): void {
    const dt = Math.min(0.25, Math.max(0, ctx.dt));
    if (dt <= 0) return;

    // Reset per-tick bee swarm counters on active jobs
    for (let i = 0; i < this.jobs.length; i++) {
      this.jobs[i].assignedBeeCount = 0;
      this.jobs[i].assignedQueenSpeedSum = 0;
    }

    // 1. Dispatch & animate the 4 built-in Starter Companion Bees
    const beeFlySpeed = 14.5; // meters/sec
    for (let b = 0; b < STARTER_COMPANION_BEE_COUNT; b++) {
      let targetJob: CapytorioBeeConstructionJob | null = null;
      if (this.starterBeeJobId[b] >= 0) {
        targetJob = this.findJobById(this.starterBeeJobId[b]);
        if (!targetJob) {
          this.starterBeeJobId[b] = -1;
          this.starterBeeState[b] = STARTER_BEE_RETURNING;
          this.starterBeeWeldActive[b] = 0;
        }
      }

      // Assign idle/returning starter bee to nearest open construction job (up to footprint swarm cap)
      if (!targetJob && this.jobs.length > 0) {
        let bestJob: CapytorioBeeConstructionJob | null = null;
        let bestScore = Infinity;
        for (let ji = 0; ji < this.jobs.length; ji++) {
          const j = this.jobs[ji];
          const maxSwarm = Math.max(1, Math.min(8, j.width * j.height));
          if (j.assignedBeeCount >= maxSwarm) continue;
          const jx = (j.gx + (j.width - 1) * 0.5) * CAPYTORIO_TILE_SIZE;
          const jz = (j.gz + (j.height - 1) * 0.5) * CAPYTORIO_TILE_SIZE;
          const dist = Math.hypot(jx - this.starterBeeX[b], jz - this.starterBeeZ[b]);
          const score = dist + j.assignedBeeCount * 4.0;
          if (score < bestScore) {
            bestScore = score;
            bestJob = j;
          }
        }
        if (bestJob) {
          targetJob = bestJob;
          this.starterBeeJobId[b] = bestJob.id;
          this.starterBeeState[b] = STARTER_BEE_FLYING_TO_JOB;
        }
      }

      if (targetJob) {
        targetJob.assignedBeeCount += 1;
        const cx = (targetJob.gx + (targetJob.width - 1) * 0.5) * CAPYTORIO_TILE_SIZE;
        const cz = (targetJob.gz + (targetJob.height - 1) * 0.5) * CAPYTORIO_TILE_SIZE;
        const orbitR = Math.max(0.7, Math.max(targetJob.width, targetJob.height) * 0.38 * CAPYTORIO_TILE_SIZE);
        this.starterBeeOrbitAngle[b] += dt * (2.6 + b * 0.35);
        const goalX = cx + Math.cos(this.starterBeeOrbitAngle[b]) * orbitR;
        const goalZ = cz + Math.sin(this.starterBeeOrbitAngle[b]) * orbitR;
        const stageY = 0.75 + targetJob.progress01 * 1.9 + Math.sin(ctx.timeSec * 8 + b) * 0.14;
        const dx = goalX - this.starterBeeX[b];
        const dy = stageY - this.starterBeeY[b];
        const dz = goalZ - this.starterBeeZ[b];
        const dist = Math.hypot(dx, dy, dz);
        const centerDist = Math.hypot(cx - this.starterBeeX[b], cz - this.starterBeeZ[b]);
        const alreadyWelding = this.starterBeeState[b] === STARTER_BEE_BUILDING;

        if (!alreadyWelding && dist > 0.65 && centerDist > orbitR + 1.15) {
          const stepDist = Math.min(dist, beeFlySpeed * dt);
          const inv = stepDist / Math.max(1e-5, dist);
          this.starterBeeX[b] += dx * inv;
          this.starterBeeY[b] += dy * inv;
          this.starterBeeZ[b] += dz * inv;
          this.starterBeeYaw[b] = Math.atan2(dx, dz);
          this.starterBeeState[b] = STARTER_BEE_FLYING_TO_JOB;
          this.starterBeeWeldActive[b] = 0;
        } else {
          this.starterBeeX[b] = goalX;
          this.starterBeeY[b] = stageY;
          this.starterBeeZ[b] = goalZ;
          this.starterBeeYaw[b] = Math.atan2(cx - goalX, cz - goalZ);
          this.starterBeeState[b] = STARTER_BEE_BUILDING;
          this.starterBeeWeldActive[b] = 1;
          targetJob.assignedQueenSpeedSum += 1.0;
        }
      } else {
        // Orbit cheerfully around the Capybara's shoulder/backpack when idle
        this.starterBeeOrbitAngle[b] += dt * (1.45 + b * 0.22);
        const homeX = ctx.heroLx + Math.cos(this.starterBeeOrbitAngle[b]) * (1.45 + (b % 2) * 0.45);
        const homeZ = ctx.heroLz + Math.sin(this.starterBeeOrbitAngle[b]) * (1.45 + (b % 2) * 0.45);
        const homeY = 2.05 + Math.sin(ctx.timeSec * 4.5 + b * 1.5) * 0.18;
        const dx = homeX - this.starterBeeX[b];
        const dy = homeY - this.starterBeeY[b];
        const dz = homeZ - this.starterBeeZ[b];
        const dist = Math.hypot(dx, dy, dz);
        if (dist > 0.08) {
          const stepDist = Math.min(dist, beeFlySpeed * dt);
          const inv = stepDist / Math.max(1e-5, dist);
          this.starterBeeX[b] += dx * inv;
          this.starterBeeY[b] += dy * inv;
          this.starterBeeZ[b] += dz * inv;
          this.starterBeeYaw[b] = Math.atan2(dx, dz);
        }
        this.starterBeeState[b] = dist > 2.2 ? STARTER_BEE_RETURNING : STARTER_BEE_IDLE;
        this.starterBeeWeldActive[b] = 0;
      }
    }

    // 2. Advance every active construction job by assigned bees + optional hive Queen swarm
    this.completedScratch.length = 0;
    for (let i = 0; i < this.jobs.length; i++) {
      const job = this.jobs[i];
      if (ctx.getExternalBeeBonusForJob) {
        const ext = ctx.getExternalBeeBonusForJob(job);
        job.assignedBeeCount += ext.beeCount;
        job.assignedQueenSpeedSum += ext.queenSpeedSum;
      }
      if (job.assignedQueenSpeedSum > 0) {
        const speedMult = Math.min(8.0, job.assignedQueenSpeedSum);
        job.progress01 = Math.min(
          1.0,
          job.progress01 + (dt * speedMult) / Math.max(0.25, job.baseDurationSec)
        );
      } else if (job.assignedBeeCount === 0 && this.jobs.length > STARTER_COMPANION_BEE_COUNT) {
        // Queue trickle so huge hand-dragged belt lines still finish gracefully even with 4 starter bees
        job.progress01 = Math.min(1.0, job.progress01 + (dt * 0.35) / Math.max(0.25, job.baseDurationSec));
      }
      if (job.progress01 >= 1.0) {
        this.completedScratch.push(job);
      }
    }

    // 3. Finalize completed jobs cleanly
    for (let ci = 0; ci < this.completedScratch.length; ci++) {
      const done = this.completedScratch[ci];
      this.removeJobById(done.id);
      ctx.onJobCompleted(done);
    }
  }

  public serialize(): NonNullable<CapytorioBioSerializedState['constructionJobs']> {
    const out: NonNullable<CapytorioBioSerializedState['constructionJobs']> = [];
    for (let i = 0; i < this.jobs.length; i++) {
      const j = this.jobs[i];
      out.push({
        gx: j.gx,
        gz: j.gz,
        toolId: j.toolId,
        dir: j.dir,
        recipeId: j.recipeId,
        flipped: j.flipped,
        quality: j.quality,
        progress01: Math.round(j.progress01 * 1000) / 1000,
      });
    }
    return out;
  }

  public hydrate(raw: CapytorioBioSerializedState['constructionJobs']): void {
    this.jobs.length = 0;
    if (!Array.isArray(raw)) return;
    for (let i = 0; i < raw.length; i++) {
      const entry = raw[i];
      if (!entry || typeof entry.gx !== 'number' || typeof entry.gz !== 'number') continue;
      this.enqueueJob({
        gx: entry.gx,
        gz: entry.gz,
        toolId: entry.toolId,
        dir: entry.dir,
        recipeId: entry.recipeId,
        flipped: entry.flipped,
        quality: entry.quality,
        initialProgress01: entry.progress01,
      });
    }
  }
}
