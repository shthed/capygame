/**
 * Zero-Three.js Factorio 2.1 Orbital Logistics engine.
 * Isolated inside the lazy `feature-capytorio-space` Rollup chunk.
 *
 * Manages:
 * - Authentic `9x9` Rocket Silo (`50` rocket parts per launch, `1,000 kg` = `1,000,000 g` payload capacity)
 * - Silo state machine (`building` -> `ready` -> `launching` -> `resetting` -> `building`)
 * - `space_platform_starter_pack` orbital launches founding new Space Platforms
 * - Cargo launches to orbiting Space Platforms + `send-item-to-orbit` triggers + auto-fulfill requests
 * - `8x8` Cargo landing pad (`80` slots) + orthogonally chained BFS `4x4` Cargo bay (`+20` slots, `+2` hatches)
 *   & directional `4x5`/`5x4` Landing pad unloading bay (`+20` slots, inserter belt output)
 * - Automatic orbital drop-pod deliveries from stationary orbiting platforms to planetary landing pads
 */

import {
  canChestAcceptItem,
  getCapytorioChestSlotCount,
  getCapytorioFootprint,
  getCapytorioItemStackSize,
  getCapytorioItemWeightGrams,
  getCapytorioRocketPartsRequired,
  getCapytorioRocketPayloadWeightGrams,
  type CapytorioItemId,
} from '../core/CapytorioData';
import {
  getCapytorioQualityInfo,
  type CapytorioQualityId,
} from '../networks/CapytorioQualitySystem';
import type { CapytorioPlanetId } from '../../engine/OrbitalFlightPhysics';

/** Factorio 2.1.26 Cargo bay quality slot bonus: 20 / 26 / 32 / 38 / 50 slots (+30%/level). */
export function getCapytorioCargoBaySlotBonus(quality?: CapytorioQualityId): number {
  return Math.round(20 * getCapytorioQualityInfo(quality).statMultiplier);
}
import type {
  CapytorioFactoryEngine,
  CapytorioMachine,
  CapytorioStepCallbacks,
} from '../sim/CapytorioFactoryEngine';
import type { CapytorioSurfaceId } from '../sim/CapytorioSurfaceState';
import type {
  CapytorioCargoPadClusterInfo,
  CapytorioOrbitalLogisticsHandle,
  CapytorioRocketSiloState,
  CapytorioSpacePlatformEngineHandle,
  CapytorioSurfaceEngineFactoryFn,
  CapytorioUniverseHostLike,
} from './CapytorioSpaceContracts';

export const CAPYTORIO_ROCKET_PARTS_REQUIRED = 50;
const SILO_LAUNCH_ANIM_SEC = 4.0;
const SILO_RESET_ANIM_SEC = 2.0;
const DROP_POD_COOLDOWN_SEC = 2.0;

/** Returns true if two axis-aligned rectangular machine footprints share an orthogonal edge (>= 1 tile contact). */
function areFootprintsOrthogonallyAdjacent(a: CapytorioMachine, b: CapytorioMachine): boolean {
  if (a.id === b.id) return false;
  const fpA = getCapytorioFootprint(a.type, a.variantItemId, a.dir);
  const fpB = getCapytorioFootprint(b.type, b.variantItemId, b.dir);
  const ax0 = a.gx;
  const ax1 = a.gx + fpA.width;
  const az0 = a.gz;
  const az1 = a.gz + fpA.height;
  const bx0 = b.gx;
  const bx1 = b.gx + fpB.width;
  const bz0 = b.gz;
  const bz1 = b.gz + fpB.height;

  const touchesX = (ax1 === bx0 || bx1 === ax0) && az0 < bz1 && bz0 < az1;
  const touchesZ = (az1 === bz0 || bz1 === az0) && ax0 < bx1 && bx0 < ax1;
  return touchesX || touchesZ;
}

function isCargoExtensionVariant(variant: string | undefined): boolean {
  return variant === 'cargo_bay' || variant === 'landing_pad_unloading_bay';
}

function isClusterAnchorVariant(variant: string | undefined): variant is 'cargo_landing_pad' | 'space_platform_hub' {
  return variant === 'cargo_landing_pad' || variant === 'space_platform_hub';
}

function asPlanetId(surfaceId: string): CapytorioPlanetId {
  if (
    surfaceId === 'capys_world' ||
    surfaceId === 'lava_world' ||
    surfaceId === 'swamp_world' ||
    surfaceId === 'zappy_world' ||
    surfaceId === 'penguin_world'
  ) {
    return surfaceId;
  }
  return 'capys_world';
}

interface EngineCargoClusterCache {
  topologyRevision: number;
  machineCount: number;
  clusterByMachineId: Map<number, CapytorioCargoPadClusterInfo>;
  anchorByMachineId: Map<number, CapytorioMachine>;
}

export class CapytorioOrbitalLogistics implements CapytorioOrbitalLogisticsHandle {
  private readonly dropPodTimers = new Map<string, number>();
  private readonly clusterCacheByEngine = new WeakMap<
    CapytorioFactoryEngine,
    EngineCargoClusterCache
  >();
  private readonly clusterCandidatesScratch: CapytorioMachine[] = [];
  private readonly clusterMembersScratch: CapytorioMachine[] = [];
  private readonly bfsQueueScratch: CapytorioMachine[] = [];
  private readonly bfsVisitedScratch = new Set<number>();

  public computePayloadWeightGrams(cargo: Partial<Record<CapytorioItemId, number>>): number {
    let total = 0;
    for (const itemId in cargo) {
      const qty = cargo[itemId as CapytorioItemId] ?? 0;
      if (!Number.isFinite(qty) || qty <= 0) continue;
      const unitWeight = getCapytorioItemWeightGrams(itemId as CapytorioItemId);
      if (unitWeight > 0) {
        total += unitWeight * Math.floor(qty);
      }
    }
    return total;
  }

  public ensureSiloState(machine: CapytorioMachine): CapytorioRocketSiloState {
    if (!machine.siloState) {
      machine.siloState = {
        rocketPartsBuilt: 0,
        phase: 'building',
        launchAnimTimer: 0,
        autoFulfillRequests: true,
        cargoInventory: {},
        targetPlatformId: null,
      };
    }
    const s = machine.siloState;
    const partsReq = getCapytorioRocketPartsRequired();
    if (!Number.isFinite(s.rocketPartsBuilt) || s.rocketPartsBuilt < 0) {
      s.rocketPartsBuilt = 0;
    } else if (s.rocketPartsBuilt > partsReq) {
      s.rocketPartsBuilt = partsReq;
    }
    if (!s.cargoInventory || typeof s.cargoInventory !== 'object') {
      s.cargoInventory = {};
    }
    if (s.phase === 'building' && s.rocketPartsBuilt >= partsReq) {
      s.phase = 'ready';
    }
    return s;
  }

  public loadItemIntoSiloCargo(
    machine: CapytorioMachine,
    itemId: CapytorioItemId,
    count: number
  ): { ok: boolean; loaded: number; totalWeightGrams: number; reason?: string } {
    const silo = this.ensureSiloState(machine);
    const currentWeight = this.computePayloadWeightGrams(silo.cargoInventory);
    if (!Number.isFinite(count) || count <= 0) {
      return {
        ok: false,
        loaded: 0,
        totalWeightGrams: currentWeight,
        reason: 'Quantity must be a positive finite integer',
      };
    }
    const qty = Math.floor(count);
    if (qty <= 0) {
      return {
        ok: false,
        loaded: 0,
        totalWeightGrams: currentWeight,
        reason: 'Quantity must be at least 1',
      };
    }
    const unitWeight = getCapytorioItemWeightGrams(itemId);
    if (unitWeight <= 0) {
      return {
        ok: false,
        loaded: 0,
        totalWeightGrams: currentWeight,
        reason: `${itemId} cannot be loaded into rocket cargo`,
      };
    }
    const maxWeightGrams = getCapytorioRocketPayloadWeightGrams();
    const addedWeight = unitWeight * qty;
    if (currentWeight + addedWeight > maxWeightGrams) {
      const maxKg = Math.round(maxWeightGrams / 1000);
      return {
        ok: false,
        loaded: 0,
        totalWeightGrams: currentWeight,
        reason: `Exceeds ${maxKg.toLocaleString()} kg rocket payload capacity (${Math.round((currentWeight + addedWeight) / 1000)} kg / ${maxKg.toLocaleString()} kg)`,
      };
    }
    silo.cargoInventory[itemId] = (silo.cargoInventory[itemId] ?? 0) + qty;
    return {
      ok: true,
      loaded: qty,
      totalWeightGrams: currentWeight + addedWeight,
    };
  }

  public tryInsertSiloCargoItem(
    machine: CapytorioMachine,
    itemId: CapytorioItemId,
    count: number
  ): boolean {
    if (!Number.isFinite(count) || count <= 0) return false;
    const qty = Math.floor(count);
    if (qty <= 0) return false;
    const unitWeight = getCapytorioItemWeightGrams(itemId);
    if (unitWeight <= 0) return false;
    const silo = this.ensureSiloState(machine);
    const currentWeight = this.computePayloadWeightGrams(silo.cargoInventory);
    if (currentWeight + unitWeight * qty > getCapytorioRocketPayloadWeightGrams()) {
      return false;
    }
    silo.cargoInventory[itemId] = (silo.cargoInventory[itemId] ?? 0) + qty;
    return true;
  }

  public unloadItemFromSiloCargo(
    machine: CapytorioMachine,
    itemId: CapytorioItemId,
    count: number
  ): number {
    const silo = this.ensureSiloState(machine);
    const avail = silo.cargoInventory[itemId] ?? 0;
    if (avail <= 0 || !Number.isFinite(count) || count <= 0) return 0;
    const take = Math.min(avail, Math.floor(count));
    const rem = avail - take;
    if (rem <= 0) {
      delete silo.cargoInventory[itemId];
    } else {
      silo.cargoInventory[itemId] = rem;
    }
    return take;
  }

  public onSiloRocketPartCrafted(machine: CapytorioMachine, count: number): number {
    const silo = this.ensureSiloState(machine);
    if (silo.phase !== 'building') return silo.rocketPartsBuilt;
    const partsReq = getCapytorioRocketPartsRequired();
    const add = Math.max(0, Math.floor(count));
    silo.rocketPartsBuilt = Math.min(partsReq, silo.rocketPartsBuilt + add);
    if (silo.rocketPartsBuilt >= partsReq) {
      silo.phase = 'ready';
    }
    return silo.rocketPartsBuilt;
  }

  public stepSiloTimers(engine: CapytorioFactoryEngine, dt: number): void {
    const safeDt = Number.isFinite(dt) ? Math.max(0, Math.min(0.5, dt)) : 0;
    if (safeDt <= 0) return;
    const machines = engine.getMachineListReadonly();
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      if (m.variantItemId !== 'rocket_silo' || !m.siloState) continue;
      const s = m.siloState;
      if (s.phase === 'launching') {
        s.launchAnimTimer = Math.max(0, (s.launchAnimTimer ?? SILO_LAUNCH_ANIM_SEC) - safeDt);
        if (s.launchAnimTimer <= 0) {
          s.phase = 'resetting';
          s.launchAnimTimer = SILO_RESET_ANIM_SEC;
        }
      } else if (s.phase === 'resetting') {
        s.launchAnimTimer = Math.max(0, (s.launchAnimTimer ?? SILO_RESET_ANIM_SEC) - safeDt);
        if (s.launchAnimTimer <= 0) {
          s.phase = 'building';
          s.launchAnimTimer = 0;
          s.rocketPartsBuilt = 0;
        }
      }
    }
  }

  public launchSilo(
    engine: CapytorioFactoryEngine,
    machine: CapytorioMachine,
    spacePlatformEngine: CapytorioSpacePlatformEngineHandle | null,
    universeHost: CapytorioUniverseHostLike | null,
    createSurfaceEngine?: CapytorioSurfaceEngineFactoryFn | null,
    callbacks?: CapytorioStepCallbacks
  ): {
    ok: boolean;
    reason?: string;
    foundedPlatformId?: string;
    deliveredCount?: number;
    targetPlatformId?: string;
    sentItems?: Array<{ item: CapytorioItemId; count: number }>;
  } {
    if (machine.variantItemId !== 'rocket_silo') {
      return { ok: false, reason: 'Target machine is not a Rocket silo' };
    }
    const silo = this.ensureSiloState(machine);
    if (silo.phase === 'launching' || silo.phase === 'resetting') {
      return { ok: false, reason: 'Rocket silo is currently mid-launch or resetting' };
    }
    const partsReq = getCapytorioRocketPartsRequired();
    if (silo.rocketPartsBuilt < partsReq) {
      return {
        ok: false,
        reason: `Rocket assembly incomplete (${silo.rocketPartsBuilt}/${partsReq} Rocket parts)`,
      };
    }

    const totalWeight = this.computePayloadWeightGrams(silo.cargoInventory);
    const maxWeightGrams = getCapytorioRocketPayloadWeightGrams();
    if (totalWeight > maxWeightGrams) {
      return {
        ok: false,
        reason: `Rocket payload exceeds ${Math.round(maxWeightGrams / 1000).toLocaleString()} kg capacity`,
      };
    }

    const originPlanet = asPlanetId(engine.surfaceId);
    const starterPackCount = silo.cargoInventory.space_platform_starter_pack ?? 0;

    // Case 1: Founding a brand new Space Platform via Space platform starter pack
    if (starterPackCount >= 1) {
      if (!spacePlatformEngine || !createSurfaceEngine) {
        return { ok: false, reason: 'Space Platform subsystem not attached' };
      }
      this.unloadItemFromSiloCargo(machine, 'space_platform_starter_pack', 1);
      const { snapshot } = spacePlatformEngine.createPlatformFromStarterPack(
        originPlanet,
        universeHost,
        createSurfaceEngine,
        undefined,
        callbacks
      );
      silo.rocketPartsBuilt = 0;
      silo.phase = 'launching';
      silo.launchAnimTimer = SILO_LAUNCH_ANIM_SEC;
      silo.targetPlatformId = snapshot.surfaceId;

      engine.recordOrbitalRocketLaunch();
      engine.emitTriggerEvent(
        { type: 'send-item-to-orbit', targetId: 'space_platform_starter_pack', count: 1 },
        callbacks
      );
      universeHost?.syncSharedResearchFrom(engine);
      return {
        ok: true,
        foundedPlatformId: snapshot.surfaceId,
        targetPlatformId: snapshot.surfaceId,
        deliveredCount: 1,
        sentItems: [{ item: 'space_platform_starter_pack', count: 1 }],
      };
    }

    // Case 2: Cargo delivery to an orbiting Space Platform
    const cargoKeys = Object.keys(silo.cargoInventory).filter(
      (k) => (silo.cargoInventory[k as CapytorioItemId] ?? 0) > 0
    ) as CapytorioItemId[];

    if (cargoKeys.length > 0) {
      if (!spacePlatformEngine || !universeHost) {
        return { ok: false, reason: 'No orbiting Space platform available to receive cargo' };
      }
      const platformCount = spacePlatformEngine.getPlatformCount();
      let targetPlatId: string | null = null;
      if (silo.targetPlatformId) {
        for (let i = 0; i < platformCount; i++) {
          const p = spacePlatformEngine.getPlatformLogisticsViewAt(i);
          if (
            p &&
            p.surfaceId === silo.targetPlatformId &&
            !p.inTransit &&
            p.locationPlanetId === originPlanet
          ) {
            targetPlatId = p.surfaceId;
            break;
          }
        }
      }
      if (!targetPlatId) {
        for (let i = 0; i < platformCount; i++) {
          const p = spacePlatformEngine.getPlatformLogisticsViewAt(i);
          if (p && !p.inTransit && p.locationPlanetId === originPlanet) {
            targetPlatId = p.surfaceId;
            break;
          }
        }
      }

      if (!targetPlatId) {
        return {
          ok: false,
          reason: `No stationary Space platform orbiting ${originPlanet}`,
        };
      }
      const platEngine = universeHost.getSurfaceEngine(targetPlatId);
      if (!platEngine) {
        return { ok: false, reason: `Platform surface ${targetPlatId} is not loaded` };
      }
      let hub: CapytorioMachine | null = null;
      const platMachines = platEngine.getMachineListReadonly();
      for (let i = 0; i < platMachines.length; i++) {
        const pm = platMachines[i];
        if (pm.variantItemId === 'space_platform_hub') {
          hub = pm;
          break;
        }
      }
      if (!hub) {
        return { ok: false, reason: 'Target Space platform has no Space platform hub' };
      }

      const hubCluster = this.resolveCargoClusterForMachine(platEngine, hub);
      const maxSlots = hubCluster?.totalSlots ?? getCapytorioChestSlotCount('space_platform_hub');
      const sentItems: Array<{ item: CapytorioItemId; count: number }> = [];
      let deliveredTotal = 0;

      for (let i = 0; i < cargoKeys.length; i++) {
        const itemId = cargoKeys[i];
        const qty = Math.floor(silo.cargoInventory[itemId] ?? 0);
        if (qty <= 0) continue;

        let accepted = 0;
        if (canChestAcceptItem(hub.outputBuffer, itemId, qty, null, maxSlots)) {
          accepted = qty;
        } else {
          // Binary search max fitting quantity when hub is nearly full
          let lo = 0;
          let hi = qty;
          while (lo < hi) {
            const mid = (lo + hi + 1) >> 1;
            if (canChestAcceptItem(hub.outputBuffer, itemId, mid, null, maxSlots)) {
              lo = mid;
            } else {
              hi = mid - 1;
            }
          }
          accepted = lo;
        }

        if (accepted > 0) {
          hub.outputBuffer[itemId] = (hub.outputBuffer[itemId] ?? 0) + accepted;
          this.unloadItemFromSiloCargo(machine, itemId, accepted);
          sentItems.push({ item: itemId, count: accepted });
          deliveredTotal += accepted;
        }
      }

      if (deliveredTotal <= 0) {
        return {
          ok: false,
          reason: 'Target Space platform hub inventory is full',
        };
      }

      silo.rocketPartsBuilt = 0;
      silo.phase = 'launching';
      silo.launchAnimTimer = SILO_LAUNCH_ANIM_SEC;
      engine.recordOrbitalRocketLaunch();

      for (let i = 0; i < sentItems.length; i++) {
        engine.emitTriggerEvent(
          { type: 'send-item-to-orbit', targetId: sentItems[i].item, count: sentItems[i].count },
          callbacks
        );
      }
      universeHost.syncSharedResearchFrom(engine);
      return {
        ok: true,
        targetPlatformId: targetPlatId,
        deliveredCount: deliveredTotal,
        sentItems,
      };
    }

    // Case 3: Empty ceremonial/telemetry launch (still resets silo & increments rocketLaunches)
    silo.rocketPartsBuilt = 0;
    silo.phase = 'launching';
    silo.launchAnimTimer = SILO_LAUNCH_ANIM_SEC;
    engine.recordOrbitalRocketLaunch();
    return { ok: true, deliveredCount: 0, sentItems: [] };
  }

  private ensureClusterCache(engine: CapytorioFactoryEngine): EngineCargoClusterCache {
    let cache = this.clusterCacheByEngine.get(engine);
    if (!cache) {
      cache = {
        topologyRevision: -1,
        machineCount: -1,
        clusterByMachineId: new Map(),
        anchorByMachineId: new Map(),
      };
      this.clusterCacheByEngine.set(engine, cache);
    }
    if (
      cache.topologyRevision === engine.topologyRevision &&
      cache.machineCount === engine.machines.size
    ) {
      return cache;
    }

    cache.topologyRevision = engine.topologyRevision;
    cache.machineCount = engine.machines.size;
    cache.clusterByMachineId.clear();
    cache.anchorByMachineId.clear();

    const candidates = this.clusterCandidatesScratch;
    candidates.length = 0;
    const machines = engine.getMachineListReadonly();
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      const v = m.variantItemId;
      if (isClusterAnchorVariant(v) || isCargoExtensionVariant(v)) {
        candidates.push(m);
      }
    }
    if (candidates.length === 0) {
      return cache;
    }

    const queue = this.bfsQueueScratch;
    const visited = this.bfsVisitedScratch;
    const members = this.clusterMembersScratch;

    for (let ai = 0; ai < candidates.length; ai++) {
      const anchor = candidates[ai];
      const anchorVariant = anchor.variantItemId;
      if (!isClusterAnchorVariant(anchorVariant)) continue;

      queue.length = 0;
      visited.clear();
      members.length = 0;

      queue.push(anchor);
      visited.add(anchor.id);
      members.push(anchor);

      let cargoBayCount = 0;
      let unloadingBayCount = 0;
      let attachedBaySlotBonus = 0;
      const unloadingBayIds: number[] = [];

      let head = 0;
      while (head < queue.length) {
        const cur = queue[head++];
        for (let ci = 0; ci < candidates.length; ci++) {
          const cand = candidates[ci];
          if (visited.has(cand.id)) continue;
          const cv = cand.variantItemId;
          // Strict anchor-rooted edge allow-list:
          // - space_platform_hub ONLY traverses cargo_bay (blocks direct & indirect unloading_bay chains)
          // - cargo_landing_pad traverses cargo_bay and landing_pad_unloading_bay
          if (anchorVariant === 'space_platform_hub') {
            if (cv !== 'cargo_bay') continue;
          } else {
            if (cv !== 'cargo_bay' && cv !== 'landing_pad_unloading_bay') continue;
          }
          if (areFootprintsOrthogonallyAdjacent(cur, cand)) {
            visited.add(cand.id);
            queue.push(cand);
            members.push(cand);
            attachedBaySlotBonus += getCapytorioCargoBaySlotBonus(cand.quality);
            if (cv === 'cargo_bay') {
              cargoBayCount++;
            } else if (cv === 'landing_pad_unloading_bay') {
              unloadingBayCount++;
              unloadingBayIds.push(cand.id);
            }
          }
        }
      }

      const baseSlots = getCapytorioChestSlotCount(anchorVariant);
      const attachedBayCount = cargoBayCount + unloadingBayCount;
      const totalSlots = baseSlots + attachedBaySlotBonus;
      const maxDropPods = 3 + attachedBayCount * 2;

      const info: CapytorioCargoPadClusterInfo = {
        anchorMachineId: anchor.id,
        anchorVariant,
        baseSlots,
        totalSlots,
        maxDropPods,
        attachedBayCount,
        attachedCargoBayCount: cargoBayCount,
        attachedUnloadingBayCount: unloadingBayCount,
        unloadingBayIds,
      };

      for (let mi = 0; mi < members.length; mi++) {
        const mem = members[mi];
        cache.clusterByMachineId.set(mem.id, info);
        cache.anchorByMachineId.set(mem.id, anchor);
      }
    }

    candidates.length = 0;
    members.length = 0;
    queue.length = 0;
    visited.clear();
    return cache;
  }

  public resolveCargoClusterForMachine(
    engine: CapytorioFactoryEngine,
    machine: CapytorioMachine
  ): CapytorioCargoPadClusterInfo | null {
    const v = machine.variantItemId;
    if (!isClusterAnchorVariant(v) && !isCargoExtensionVariant(v)) {
      return null;
    }
    return this.ensureClusterCache(engine).clusterByMachineId.get(machine.id) ?? null;
  }

  public resolveLinkedStorageAnchor(
    engine: CapytorioFactoryEngine,
    machine: CapytorioMachine
  ): CapytorioMachine | null {
    const v = machine.variantItemId;
    if (isClusterAnchorVariant(v)) return machine;
    if (!isCargoExtensionVariant(v)) return null;
    const anchor = this.ensureClusterCache(engine).anchorByMachineId.get(machine.id) ?? null;
    if (!anchor || (v === 'landing_pad_unloading_bay' && anchor.variantItemId !== 'cargo_landing_pad')) {
      return null;
    }
    return anchor;
  }

  public stepSurfaceOrbitalLogistics(
    surfaceId: CapytorioSurfaceId,
    engine: CapytorioFactoryEngine,
    universeHost: CapytorioUniverseHostLike | null,
    spacePlatformEngine: CapytorioSpacePlatformEngineHandle | null,
    dt: number,
    callbacks?: CapytorioStepCallbacks
  ): void {
    const safeDt = Number.isFinite(dt) ? Math.max(0, Math.min(0.5, dt)) : 0;
    if (safeDt <= 0) return;

    // 1. Advance silo launch/reset timers on this surface
    this.stepSiloTimers(engine, safeDt);

    if (!universeHost || !spacePlatformEngine) return;
    if (spacePlatformEngine.isSpacePlatformSurface(surfaceId)) return;

    const platformCount = spacePlatformEngine.getPlatformCount();
    if (platformCount === 0) return;

    const planetId = asPlanetId(surfaceId);
    const machines = engine.getMachineListReadonly();

    // 2. Auto-fulfill orbiting Space Platform requests from ready planetary Rocket Silos
    for (let mi = 0; mi < machines.length; mi++) {
      const m = machines[mi];
      if (m.variantItemId !== 'rocket_silo' || !m.siloState) continue;
      const silo = this.ensureSiloState(m);
      if (!silo.autoFulfillRequests || silo.phase !== 'ready') continue;
      if (silo.rocketPartsBuilt < getCapytorioRocketPartsRequired()) continue;

      // Find a stationary orbiting platform with unfulfilled orbital requests matching silo cargo
      for (let pIdx = 0; pIdx < platformCount; pIdx++) {
        const plat = spacePlatformEngine.getPlatformLogisticsViewAt(pIdx);
        if (!plat || plat.inTransit || plat.locationPlanetId !== planetId) continue;
        if (plat.orbitalRequests.length === 0) continue;
        const platEngine = universeHost.getSurfaceEngine(plat.surfaceId);
        if (!platEngine) continue;

        let hub: CapytorioMachine | null = null;
        const platMachines = platEngine.getMachineListReadonly();
        for (let pmi = 0; pmi < platMachines.length; pmi++) {
          const pm = platMachines[pmi];
          if (pm.variantItemId === 'space_platform_hub') {
            hub = pm;
            break;
          }
        }
        if (!hub) continue;

        let hasRequestedCargo = false;
        for (let r = 0; r < plat.orbitalRequests.length; r++) {
          const req = plat.orbitalRequests[r];
          if (req.importFromPlanet && req.importFromPlanet !== planetId) continue;
          const onHub = hub.outputBuffer[req.itemId] ?? 0;
          if (onHub >= req.minCount) continue;
          const inCargo = silo.cargoInventory[req.itemId] ?? 0;
          if (inCargo > 0) {
            hasRequestedCargo = true;
            break;
          }
        }

        if (hasRequestedCargo) {
          silo.targetPlatformId = plat.surfaceId;
          this.launchSilo(engine, m, spacePlatformEngine, universeHost, null, callbacks);
          break;
        }
      }
    }

    // 3. Automated orbital drop-pod deliveries from stationary orbiting platforms -> planetary Cargo landing pad
    const timerKey = surfaceId;
    const prevTimer = this.dropPodTimers.get(timerKey) ?? 0;
    const nextTimer = prevTimer + safeDt;
    if (nextTimer < DROP_POD_COOLDOWN_SEC) {
      this.dropPodTimers.set(timerKey, nextTimer);
      return;
    }
    this.dropPodTimers.set(timerKey, nextTimer - DROP_POD_COOLDOWN_SEC);

    let landingPad: CapytorioMachine | null = null;
    for (let mi = 0; mi < machines.length; mi++) {
      const m = machines[mi];
      if (m.variantItemId === 'cargo_landing_pad') {
        landingPad = m;
        break;
      }
    }
    if (!landingPad || !landingPad.orbitalRequests || landingPad.orbitalRequests.length === 0) {
      return;
    }

    const padCluster = this.resolveCargoClusterForMachine(engine, landingPad);
    const padSlots = padCluster?.totalSlots ?? getCapytorioChestSlotCount('cargo_landing_pad');
    let remainingPods = padCluster?.maxDropPods ?? 3;

    for (let r = 0; r < landingPad.orbitalRequests.length && remainingPods > 0; r++) {
      const req = landingPad.orbitalRequests[r];
      const currentOnPad = landingPad.outputBuffer[req.itemId] ?? 0;
      let deficit = Math.floor(req.minCount - currentOnPad);
      if (deficit <= 0) continue;

      const podBatchCap = Math.max(1, getCapytorioItemStackSize(req.itemId));

      for (let pIdx = 0; pIdx < platformCount && deficit > 0 && remainingPods > 0; pIdx++) {
        const plat = spacePlatformEngine.getPlatformLogisticsViewAt(pIdx);
        if (!plat || plat.inTransit || plat.locationPlanetId !== planetId) continue;
        const platEngine = universeHost.getSurfaceEngine(plat.surfaceId);
        if (!platEngine) continue;

        let hub: CapytorioMachine | null = null;
        const platMachines = platEngine.getMachineListReadonly();
        for (let pmi = 0; pmi < platMachines.length; pmi++) {
          const pm = platMachines[pmi];
          if (pm.variantItemId === 'space_platform_hub') {
            hub = pm;
            break;
          }
        }
        if (!hub) continue;

        const avail = Math.floor(hub.outputBuffer[req.itemId] ?? 0);
        if (avail <= 0) continue;

        const want = Math.min(deficit, avail, podBatchCap * remainingPods);
        let dropQty = 0;
        if (canChestAcceptItem(landingPad.outputBuffer, req.itemId, want, null, padSlots)) {
          dropQty = want;
        } else {
          let lo = 0;
          let hi = want;
          while (lo < hi) {
            const mid = (lo + hi + 1) >> 1;
            if (canChestAcceptItem(landingPad.outputBuffer, req.itemId, mid, null, padSlots)) {
              lo = mid;
            } else {
              hi = mid - 1;
            }
          }
          dropQty = lo;
        }

        if (dropQty <= 0) continue;

        const remHub = avail - dropQty;
        if (remHub <= 0) {
          delete hub.outputBuffer[req.itemId];
        } else {
          hub.outputBuffer[req.itemId] = remHub;
        }
        landingPad.outputBuffer[req.itemId] = (landingPad.outputBuffer[req.itemId] ?? 0) + dropQty;
        const podsUsed = Math.max(1, Math.ceil(dropQty / podBatchCap));
        remainingPods = Math.max(0, remainingPods - podsUsed);
        deficit -= dropQty;
      }
    }
  }
}
