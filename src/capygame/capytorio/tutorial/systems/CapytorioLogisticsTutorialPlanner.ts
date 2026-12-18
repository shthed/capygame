// Pure Deterministic Beeport / Logistics Network Tutorial Planner
// Plans a seed-adaptive, ore-clear, powered Beeport district with Passive Provider,
// Active Provider, Storage, Buffer, and Requester chests inside the 50x50 logistic radius,
// plus live-factory idempotent adoption so re-runs never spawn duplicate Beeports.
// Zero Three.js dependencies — 100% unit-testable via node:test.

import {
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  type CapytorioItemId,
} from '../../core/CapytorioData';
import type { CapytorioFactoryEngine, CapytorioMachine } from '../../sim/CapytorioFactoryEngine';
import {
  canPlaceDryRect,
  isLandingPadApron,
  reserveRect,
  tileKey,
  type GridCoord,
  type PlannedMachineBuild,
  type WorldRect,
} from '../CapytorioTutorialSpatialCore';
import {
  detectLiveFactoryZones,
  detectRawOrePatchZones,
  doesRectOverlapBehindModuleStrips,
  rectsOverlap,
} from '../CapytorioTutorialZonePlanner';
import {
  attachLiveSpineExclusionsToZoneMap,
  getSpineCorridorLayout,
  inferLiveSpineFromEngine,
  isRectClearOfOrePatches,
  spineLocalToWorld,
} from '../CapytorioTutorialSpinePlanner';
import {
  getMainGridNodes,
  planMultiTierPoleRelayOrNull,
} from '../CapytorioTutorialRouters';

export const LOGISTICS_TUTORIAL_REQUIRED_TECHS = [
  'forager_bee_robotics',
  'worker_bee_robotics',
  'logistic_system',
] as const;

export const LOGISTICS_TUTORIAL_REQUEST_ITEM: CapytorioItemId = 'iron_plate';
export const LOGISTICS_TUTORIAL_REQUEST_COUNT = 20;
export const LOGISTICS_TUTORIAL_BUFFER_ITEM: CapytorioItemId = 'electronic_circuit';
export const LOGISTICS_TUTORIAL_BUFFER_COUNT = 10;
export const LOGISTICS_TUTORIAL_ACTIVE_ITEM: CapytorioItemId = 'copper_plate';
export const LOGISTICS_TUTORIAL_TARGET_FORAGER_BEES = 10;
export const LOGISTICS_TUTORIAL_TARGET_WORKER_BEES = 5;
export const LOGISTICS_BEEPORT_LOGISTIC_RADIUS = 25;

export interface LogisticsChestSetup {
  gx: number;
  gz: number;
  variant:
    | 'passive_provider_chest'
    | 'active_provider_chest'
    | 'storage_chest'
    | 'buffer_chest'
    | 'requester_chest';
  stock?: Partial<Record<CapytorioItemId, number>>;
  requests?: Array<{ item: CapytorioItemId; count: number }>;
  requestFromBuffers?: boolean;
}

export interface LogisticsTutorialPlan {
  ok: true;
  adoptedExistingBeeport: boolean;
  /** True when the 4x4 Beeport was snapped directly into a 30-tile Main Spine 4-tile Beeport setback (`t=0..3` or `t=26..29`). */
  snappedToSpineSetback?: boolean;
  origin: GridCoord;
  beeportPos: GridCoord;
  powerBuilds: PlannedMachineBuild[];
  beeportBuilds: PlannedMachineBuild[];
  chestBuilds: PlannedMachineBuild[];
  chestSetups: LogisticsChestSetup[];
  requesterPos: GridCoord;
  passiveProviderPos: GridCoord;
  activeProviderPos: GridCoord;
  storagePos: GridCoord;
  bufferPos: GridCoord;
}

export interface LogisticsTutorialPlanBlocked {
  ok: false;
  blockedReason: string;
}

const DISTRICT_W = 12;
const DISTRICT_H = 10;
const EMPTY_RESERVED: ReadonlySet<string> = new Set<string>();

function isRectClearForLogistics(
  engine: CapytorioFactoryEngine,
  rect: WorldRect,
  oreZones: ReturnType<typeof detectRawOrePatchZones>,
  minOreBuffer: number,
  reservedRunways: ReadonlySet<string> = EMPTY_RESERVED
): boolean {
  for (let dz = 0; dz < rect.height; dz++) {
    for (let dx = 0; dx < rect.width; dx++) {
      if (isLandingPadApron(rect.gx + dx, rect.gz + dz)) return false;
    }
  }
  if (!canPlaceDryRect(engine, rect.gx, rect.gz, rect.width, rect.height, reservedRunways)) {
    return false;
  }
  if (!isRectClearOfOrePatches(rect, oreZones, minOreBuffer)) {
    return false;
  }
  return true;
}

function findFreeTileNearBeeport(
  engine: CapytorioFactoryEngine,
  beeportPos: GridCoord,
  reserved: Set<string>,
  oreZones: ReturnType<typeof detectRawOrePatchZones>,
  preferredOffset: GridCoord
): GridCoord | null {
  const candidates: GridCoord[] = [
    { gx: beeportPos.gx + preferredOffset.gx, gz: beeportPos.gz + preferredOffset.gz },
  ];
  for (let r = 1; r <= 12; r++) {
    for (let dx = -r; dx <= r; dx++) {
      candidates.push(
        { gx: beeportPos.gx + dx, gz: beeportPos.gz - r },
        { gx: beeportPos.gx + dx, gz: beeportPos.gz + r },
        { gx: beeportPos.gx - r, gz: beeportPos.gz + dx },
        { gx: beeportPos.gx + r, gz: beeportPos.gz + dx }
      );
    }
  }
  for (const c of candidates) {
    if (
      Math.abs(c.gx - beeportPos.gx) > LOGISTICS_BEEPORT_LOGISTIC_RADIUS ||
      Math.abs(c.gz - beeportPos.gz) > LOGISTICS_BEEPORT_LOGISTIC_RADIUS
    ) {
      continue;
    }
    if (reserved.has(tileKey(c.gx, c.gz))) continue;
    if (isLandingPadApron(c.gx, c.gz)) continue;
    if (!canPlaceDryRect(engine, c.gx, c.gz, 1, 1, reserved)) continue;
    if (!isRectClearOfOrePatches({ gx: c.gx, gz: c.gz, width: 1, height: 1 }, oreZones, 0)) continue;
    return c;
  }
  return null;
}

function findExistingChestNear(
  machines: Iterable<CapytorioMachine>,
  beeportPos: GridCoord,
  variant: LogisticsChestSetup['variant']
): CapytorioMachine | null {
  for (const m of machines) {
    if (m.variantItemId !== variant) continue;
    if (
      Math.abs(m.gx - beeportPos.gx) <= LOGISTICS_BEEPORT_LOGISTIC_RADIUS &&
      Math.abs(m.gz - beeportPos.gz) <= LOGISTICS_BEEPORT_LOGISTIC_RADIUS
    ) {
      return m;
    }
  }
  return null;
}

function findBestFreshLogisticsOrigin(
  engine: CapytorioFactoryEngine,
  oreZones: ReturnType<typeof detectRawOrePatchZones>
): GridCoord | null {
  const liveZones = detectLiveFactoryZones(engine);
  attachLiveSpineExclusionsToZoneMap(engine, liveZones);
  const bufferTiers = [6, 2, 0];
  for (const oreBuf of bufferTiers) {
    let bestOrigin: GridCoord | null = null;
    let bestScore = Infinity;
    for (let radius = 12; radius <= 116; radius += 4) {
      for (let gx = -radius; gx <= radius; gx += 4) {
        const ringPoints: Array<[number, number]> = [
          [gx, -radius],
          [gx, radius],
          [-radius, gx],
          [radius, gx],
        ];
        for (const [cx, cz] of ringPoints) {
          const rect: WorldRect = {
            gx: cx,
            gz: cz,
            width: DISTRICT_W,
            height: DISTRICT_H,
          };
          let hitsSpine = false;
          for (let si = 0; si < liveZones.spineCorridorExcludeRects.length; si++) {
            if (rectsOverlap(rect, liveZones.spineCorridorExcludeRects[si])) {
              hitsSpine = true;
              break;
            }
          }
          if (hitsSpine) continue;
          if (!isRectClearForLogistics(engine, rect, oreZones, oreBuf, liveZones.hardReservedRunways)) continue;
          const distFromOrigin = Math.hypot(
            cx + DISTRICT_W * 0.5 - CAPYTORIO_LANDING_PAD_GX,
            cz + DISTRICT_H * 0.5 - CAPYTORIO_LANDING_PAD_GZ
          );
          let crowdPenalty = 0;
          for (const z of liveZones.zones) {
            const zcx = z.bounds.gx + z.bounds.width * 0.5;
            const zcz = z.bounds.gz + z.bounds.height * 0.5;
            const d = Math.hypot(cx + DISTRICT_W * 0.5 - zcx, cz + DISTRICT_H * 0.5 - zcz);
            if (d < 16) crowdPenalty += (16 - d) * 1.5;
          }
          const behindPenalty = doesRectOverlapBehindModuleStrips(rect, liveZones.behindModuleStrips)
            ? 80
            : 0;
          const score = distFromOrigin + crowdPenalty + behindPenalty;
          if (score < bestScore) {
            bestScore = score;
            bestOrigin = { gx: cx, gz: cz };
          }
        }
      }
      if (bestOrigin && radius >= 48) {
        return bestOrigin;
      }
    }
    if (bestOrigin) return bestOrigin;
  }
  return null;
}

interface ResolvedLogisticsLayoutCoords {
  snappedToSpineSetback: boolean;
  origin: GridCoord;
  beeportPos: GridCoord;
  substationPos: GridCoord;
  solarPositions: [GridCoord, GridCoord, GridCoord];
  accumulatorPos: GridCoord;
  passiveProviderPos: GridCoord;
  activeProviderPos: GridCoord;
  storagePos: GridCoord;
  bufferPos: GridCoord;
  requesterPos: GridCoord;
}

/**
 * When a live 30-tile Main Spine exists, snaps the entire `4x4` Beeport + Substation + Solar +
 * Accumulator + 5 Logistic Chests cleanly inside either dedicated 4-tile Beeport setback
 * (`t = 26..29` Side A or `t = 0..3` Side B) with zero overlap into bus lanes or module fronts.
 */
function tryFindSpineSetbackLogisticsLayout(
  engine: CapytorioFactoryEngine,
  oreZones: ReturnType<typeof detectRawOrePatchZones>
): ResolvedLogisticsLayoutCoords | null {
  const inferred = inferLiveSpineFromEngine(engine);
  const seg = inferred.rootSegment;
  if (!seg || seg.corridorWidth < 28) return null;
  const layout = getSpineCorridorLayout(seg.corridorWidth);
  const setbackBands: Array<{ startT: number; endT: number }> = [
    { startT: layout.sideASetbackStartT, endT: layout.sideASetbackEndT },
    { startT: layout.sideBSetbackStartT, endT: layout.sideBSetbackEndT },
  ];

  const toWorldBoxTopLeft = (
    s0: number,
    s1: number,
    t0: number,
    t1: number
  ): { gx: number; gz: number; width: number; height: number } => {
    const a = spineLocalToWorld(seg, s0, t0);
    const b = spineLocalToWorld(seg, s1, t1);
    const minX = Math.min(a.gx, b.gx);
    const maxX = Math.max(a.gx, b.gx);
    const minZ = Math.min(a.gz, b.gz);
    const maxZ = Math.max(a.gz, b.gz);
    return { gx: minX, gz: minZ, width: maxX - minX + 1, height: maxZ - minZ + 1 };
  };

  const maxScanS = Math.max(24, Math.max(seg.nextSA, seg.nextSB) + 12);
  for (const band of setbackBands) {
    if (band.endT - band.startT + 1 < 4) continue;
    for (let s = 3; s <= maxScanS; s += 2) {
      // Full 17x4 setback strip (`s-3 .. s+13`, `band.startT .. band.startT+3`)
      const stripBox = toWorldBoxTopLeft(s - 3, s + 13, band.startT, band.startT + 3);
      if (!isRectClearForLogistics(engine, stripBox, oreZones, 0, EMPTY_RESERVED)) continue;

      const bpBox = toWorldBoxTopLeft(s, s + 3, band.startT, band.startT + 3);
      const subBox = toWorldBoxTopLeft(s + 4, s + 5, band.startT, band.startT + 1);
      const sol1Box = toWorldBoxTopLeft(s + 6, s + 8, band.startT, band.startT + 2);
      const sol2Box = toWorldBoxTopLeft(s + 9, s + 11, band.startT, band.startT + 2);
      const sol3Box = toWorldBoxTopLeft(s - 3, s - 1, band.startT, band.startT + 2);
      const accBox = toWorldBoxTopLeft(s + 12, s + 13, band.startT, band.startT + 1);
      const chestT = band.startT + 3;

      return {
        snappedToSpineSetback: true,
        origin: { gx: stripBox.gx, gz: stripBox.gz },
        beeportPos: { gx: bpBox.gx, gz: bpBox.gz },
        substationPos: { gx: subBox.gx, gz: subBox.gz },
        solarPositions: [
          { gx: sol1Box.gx, gz: sol1Box.gz },
          { gx: sol2Box.gx, gz: sol2Box.gz },
          { gx: sol3Box.gx, gz: sol3Box.gz },
        ],
        accumulatorPos: { gx: accBox.gx, gz: accBox.gz },
        passiveProviderPos: spineLocalToWorld(seg, s + 4, chestT),
        activeProviderPos: spineLocalToWorld(seg, s + 6, chestT),
        storagePos: spineLocalToWorld(seg, s + 8, chestT),
        bufferPos: spineLocalToWorld(seg, s + 10, chestT),
        requesterPos: spineLocalToWorld(seg, s + 12, chestT),
      };
    }
  }
  return null;
}

/**
 * Plans a complete Beeport Logistics Network tutorial district.
 * Automatically adopts an existing Beeport if present (idempotent re-run) or selects
 * a dry, ore-clear site clear of existing factories on any Capys World seed.
 */
export function planCapytorioLogisticsTutorial(
  engine: CapytorioFactoryEngine
): LogisticsTutorialPlan | LogisticsTutorialPlanBlocked {
  const oreZones = detectRawOrePatchZones(CAPYTORIO_LANDING_PAD_GX, CAPYTORIO_LANDING_PAD_GZ, 140);
  const machines = engine.getMachineListReadonly();
  const liveSpineForAdopt = inferLiveSpineFromEngine(engine);
  const isLogisticsChestVariant = (v?: string): boolean =>
    v === 'passive_provider_chest' ||
    v === 'active_provider_chest' ||
    v === 'requester_chest' ||
    v === 'storage_chest' ||
    v === 'buffer_chest';
  const existingBeeports = machines.filter((m) => m.variantItemId === 'beeport');
  // Avoid adopting an isolated Bio-World citrus grove Beehive when the factory has a live Main Spine
  // and no Logistic Chests live near that Beehive yet — let #7 Logistics snap cleanly into the Spine setback!
  const existingBeeport =
    existingBeeports.find((bp) => {
      const hasNearbyLogisticChest = machines.some(
        (c) =>
          isLogisticsChestVariant(c.variantItemId) &&
          Math.hypot(c.gx - bp.gx, c.gz - bp.gz) <= 28
      );
      if (hasNearbyLogisticChest) return true;
      return !liveSpineForAdopt;
    }) ?? null;

  if (existingBeeport) {
    const bpPos: GridCoord = { gx: existingBeeport.gx, gz: existingBeeport.gz };
    const reserved = new Set<string>();
    reserveRect(reserved, bpPos.gx, bpPos.gz, 4, 4);

    const powerBuilds: PlannedMachineBuild[] = [];
    const chestBuilds: PlannedMachineBuild[] = [];
    const chestSetups: LogisticsChestSetup[] = [];

    // Ensure power covers existing beeport if it is unpowered
    if ((existingBeeport.powerSatisfaction01 ?? 0) < 0.8) {
      const subTile = findFreeRectNear(engine, bpPos, 2, 2, reserved, oreZones);
      if (subTile) {
        reserveRect(reserved, subTile.gx, subTile.gz, 2, 2);
        powerBuilds.push({
          kind: 'place_machine',
          gx: subTile.gx,
          gz: subTile.gz,
          dir: 0,
          machineType: 'chest',
          toolId: 'substation',
          label: 'Substation (Beeport power)',
        });
      }
      for (let i = 0; i < 3; i++) {
        const solTile = findFreeRectNear(engine, subTile ?? bpPos, 3, 3, reserved, oreZones);
        if (solTile) {
          reserveRect(reserved, solTile.gx, solTile.gz, 3, 3);
          powerBuilds.push({
            kind: 'place_machine',
            gx: solTile.gx,
            gz: solTile.gz,
            dir: 0,
            machineType: 'generator',
            toolId: 'solar_panel',
            label: `Solar Panel #${i + 1} (Beeport power)`,
          });
        }
      }
    }

    const specs: Array<{
      variant: LogisticsChestSetup['variant'];
      label: string;
      offset: GridCoord;
      stock?: Partial<Record<CapytorioItemId, number>>;
      requests?: Array<{ item: CapytorioItemId; count: number }>;
      requestFromBuffers?: boolean;
    }> = [
      {
        variant: 'passive_provider_chest',
        label: 'Passive Provider Chest',
        offset: { gx: -2, gz: -2 },
        stock: {
          [LOGISTICS_TUTORIAL_REQUEST_ITEM]: 40,
          [LOGISTICS_TUTORIAL_BUFFER_ITEM]: 20,
        },
      },
      {
        variant: 'active_provider_chest',
        label: 'Active Provider Chest',
        offset: { gx: 0, gz: -2 },
        stock: { [LOGISTICS_TUTORIAL_ACTIVE_ITEM]: 12 },
      },
      {
        variant: 'storage_chest',
        label: 'Storage Chest',
        offset: { gx: 2, gz: -2 },
      },
      {
        variant: 'buffer_chest',
        label: 'Buffer Chest',
        offset: { gx: 4, gz: -2 },
        requests: [{ item: LOGISTICS_TUTORIAL_BUFFER_ITEM, count: LOGISTICS_TUTORIAL_BUFFER_COUNT }],
      },
      {
        variant: 'requester_chest',
        label: 'Requester Chest',
        offset: { gx: 6, gz: -2 },
        requests: [{ item: LOGISTICS_TUTORIAL_REQUEST_ITEM, count: LOGISTICS_TUTORIAL_REQUEST_COUNT }],
        requestFromBuffers: true,
      },
    ];

    const resolvedPos: Partial<Record<LogisticsChestSetup['variant'], GridCoord>> = {};
    for (const s of specs) {
      const existing = findExistingChestNear(machines, bpPos, s.variant);
      if (existing) {
        const pos = { gx: existing.gx, gz: existing.gz };
        resolvedPos[s.variant] = pos;
        reserveRect(reserved, pos.gx, pos.gz, 1, 1);
        chestSetups.push({
          gx: pos.gx,
          gz: pos.gz,
          variant: s.variant,
          stock: s.stock,
          requests: s.requests,
          requestFromBuffers: s.requestFromBuffers,
        });
      } else {
        const pos = findFreeTileNearBeeport(engine, bpPos, reserved, oreZones, s.offset);
        if (!pos) {
          return {
            ok: false,
            blockedReason: 'Not enough open dry tiles near the existing Beeport for logistic chests.',
          };
        }
        resolvedPos[s.variant] = pos;
        reserveRect(reserved, pos.gx, pos.gz, 1, 1);
        chestBuilds.push({
          kind: 'place_machine',
          gx: pos.gx,
          gz: pos.gz,
          dir: 0,
          machineType: 'chest',
          toolId: s.variant,
          label: s.label,
        });
        chestSetups.push({
          gx: pos.gx,
          gz: pos.gz,
          variant: s.variant,
          stock: s.stock,
          requests: s.requests,
          requestFromBuffers: s.requestFromBuffers,
        });
      }
    }

    return {
      ok: true,
      adoptedExistingBeeport: true,
      origin: { gx: bpPos.gx - 4, gz: bpPos.gz - 2 },
      beeportPos: bpPos,
      powerBuilds,
      beeportBuilds: [],
      chestBuilds,
      chestSetups,
      passiveProviderPos: resolvedPos.passive_provider_chest!,
      activeProviderPos: resolvedPos.active_provider_chest!,
      storagePos: resolvedPos.storage_chest!,
      bufferPos: resolvedPos.buffer_chest!,
      requesterPos: resolvedPos.requester_chest!,
    };
  }

  let coords = tryFindSpineSetbackLogisticsLayout(engine, oreZones);
  if (!coords) {
    const origin = findBestFreshLogisticsOrigin(engine, oreZones);
    if (!origin) {
      return {
        ok: false,
        blockedReason:
          'Could not locate an open dry 12x10 site clear of ore patches for the Beeport Logistics hub.',
      };
    }
    const ox = origin.gx;
    const oz = origin.gz;
    coords = {
      snappedToSpineSetback: false,
      origin,
      beeportPos: { gx: ox + 4, gz: oz + 2 },
      substationPos: { gx: ox + 2, gz: oz + 2 },
      solarPositions: [
        { gx: ox + 0, gz: oz + 6 },
        { gx: ox + 3, gz: oz + 6 },
        { gx: ox + 8, gz: oz + 6 },
      ],
      accumulatorPos: { gx: ox + 6, gz: oz + 6 },
      passiveProviderPos: { gx: ox + 1, gz: oz + 0 },
      activeProviderPos: { gx: ox + 3, gz: oz + 0 },
      storagePos: { gx: ox + 5, gz: oz + 0 },
      bufferPos: { gx: ox + 7, gz: oz + 0 },
      requesterPos: { gx: ox + 9, gz: oz + 0 },
    };
  }

  const {
    origin,
    beeportPos,
    substationPos,
    solarPositions,
    accumulatorPos,
    passiveProviderPos,
    activeProviderPos,
    storagePos,
    bufferPos,
    requesterPos,
  } = coords;

  const powerBuilds: PlannedMachineBuild[] = [
    {
      kind: 'place_machine',
      gx: substationPos.gx,
      gz: substationPos.gz,
      dir: 0,
      machineType: 'chest',
      toolId: 'substation',
      label: 'Substation (18x18 Beeport power grid)',
    },
    {
      kind: 'place_machine',
      gx: solarPositions[0].gx,
      gz: solarPositions[0].gz,
      dir: 0,
      machineType: 'generator',
      toolId: 'solar_panel',
      label: 'Solar Panel #1 (Beeport power)',
    },
    {
      kind: 'place_machine',
      gx: solarPositions[1].gx,
      gz: solarPositions[1].gz,
      dir: 0,
      machineType: 'generator',
      toolId: 'solar_panel',
      label: 'Solar Panel #2 (Beeport power)',
    },
    {
      kind: 'place_machine',
      gx: solarPositions[2].gx,
      gz: solarPositions[2].gz,
      dir: 0,
      machineType: 'generator',
      toolId: 'solar_panel',
      label: 'Solar Panel #3 (Beeport power headroom)',
    },
    {
      kind: 'place_machine',
      gx: accumulatorPos.gx,
      gz: accumulatorPos.gz,
      dir: 0,
      machineType: 'chest',
      toolId: 'accumulator',
      label: 'Accumulator (Beeport night buffer)',
    },
  ];

  // Tie standalone Beeport districts into the Main Electric Grid (Spine setbacks already connect within 18t wire reach)
  if (!coords.snappedToSpineSetback) {
    const mainGridNodes = getMainGridNodes(engine);
    if (mainGridNodes.length > 0) {
      const relayReserved = new Set<string>();
      reserveRect(relayReserved, coords.origin.gx, coords.origin.gz, DISTRICT_W, DISTRICT_H);
      for (const m of engine.getMachineListReadonly()) {
        const fp = engine.getMachineFootprint(m);
        reserveRect(relayReserved, m.gx, m.gz, fp.width, fp.height);
      }
      const relayPoles = planMultiTierPoleRelayOrNull(
        engine,
        { gx: substationPos.gx, gz: substationPos.gz, toolId: 'substation' },
        mainGridNodes,
        relayReserved
      );
      if (relayPoles && relayPoles.length > 0) {
        const allRelayOreClear = relayPoles.every((p) => {
          const dim = p.toolId === 'big_electric_pole' || p.toolId === 'substation' ? 2 : 1;
          return isRectClearOfOrePatches({ gx: p.gx, gz: p.gz, width: dim, height: dim }, oreZones, 0);
        });
        if (allRelayOreClear) {
          for (let i = 0; i < relayPoles.length; i++) {
            const p = relayPoles[i];
            powerBuilds.push({
              kind: 'place_machine',
              gx: p.gx,
              gz: p.gz,
              dir: 0,
              machineType: 'chest',
              toolId: p.toolId,
              label: `Main Grid Tie-In Pole #${i + 1} (Beeport grid)`,
            });
          }
        }
      }
    }
  }

  const beeportBuilds: PlannedMachineBuild[] = [
    {
      kind: 'place_machine',
      gx: beeportPos.gx,
      gz: beeportPos.gz,
      dir: 0,
      machineType: 'chest',
      toolId: 'beeport',
      label: coords.snappedToSpineSetback
        ? 'Beeport (snapped inside Main Spine 4-tile setback)'
        : 'Beeport (50x50 logistic / 110x110 construction hub)',
    },
  ];

  const chestBuilds: PlannedMachineBuild[] = [
    {
      kind: 'place_machine',
      gx: passiveProviderPos.gx,
      gz: passiveProviderPos.gz,
      dir: 0,
      machineType: 'chest',
      toolId: 'passive_provider_chest',
      label: 'Passive Provider Chest (supplies on demand)',
    },
    {
      kind: 'place_machine',
      gx: activeProviderPos.gx,
      gz: activeProviderPos.gz,
      dir: 0,
      machineType: 'chest',
      toolId: 'active_provider_chest',
      label: 'Active Provider Chest (pushes overflow to Storage)',
    },
    {
      kind: 'place_machine',
      gx: storagePos.gx,
      gz: storagePos.gz,
      dir: 0,
      machineType: 'chest',
      toolId: 'storage_chest',
      label: 'Storage Chest (network warehouse)',
    },
    {
      kind: 'place_machine',
      gx: bufferPos.gx,
      gz: bufferPos.gz,
      dir: 0,
      machineType: 'chest',
      toolId: 'buffer_chest',
      label: 'Buffer Chest (local staging hub)',
    },
    {
      kind: 'place_machine',
      gx: requesterPos.gx,
      gz: requesterPos.gz,
      dir: 0,
      machineType: 'chest',
      toolId: 'requester_chest',
      label: 'Requester Chest (requests Iron Plates by Bee)',
    },
  ];

  const chestSetups: LogisticsChestSetup[] = [
    {
      gx: passiveProviderPos.gx,
      gz: passiveProviderPos.gz,
      variant: 'passive_provider_chest',
      stock: {
        [LOGISTICS_TUTORIAL_REQUEST_ITEM]: 40,
        [LOGISTICS_TUTORIAL_BUFFER_ITEM]: 20,
      },
    },
    {
      gx: activeProviderPos.gx,
      gz: activeProviderPos.gz,
      variant: 'active_provider_chest',
      stock: { [LOGISTICS_TUTORIAL_ACTIVE_ITEM]: 12 },
    },
    {
      gx: storagePos.gx,
      gz: storagePos.gz,
      variant: 'storage_chest',
    },
    {
      gx: bufferPos.gx,
      gz: bufferPos.gz,
      variant: 'buffer_chest',
      requests: [{ item: LOGISTICS_TUTORIAL_BUFFER_ITEM, count: LOGISTICS_TUTORIAL_BUFFER_COUNT }],
    },
    {
      gx: requesterPos.gx,
      gz: requesterPos.gz,
      variant: 'requester_chest',
      requests: [{ item: LOGISTICS_TUTORIAL_REQUEST_ITEM, count: LOGISTICS_TUTORIAL_REQUEST_COUNT }],
      requestFromBuffers: true,
    },
  ];

  return {
    ok: true,
    adoptedExistingBeeport: false,
    snappedToSpineSetback: coords.snappedToSpineSetback,
    origin,
    beeportPos,
    powerBuilds,
    beeportBuilds,
    chestBuilds,
    chestSetups,
    passiveProviderPos,
    activeProviderPos,
    storagePos,
    bufferPos,
    requesterPos,
  };
}

function findFreeRectNear(
  engine: CapytorioFactoryEngine,
  anchor: GridCoord,
  width: number,
  height: number,
  reserved: ReadonlySet<string>,
  oreZones: ReturnType<typeof detectRawOrePatchZones>
): GridCoord | null {
  for (let r = 2; r <= 12; r++) {
    for (let dx = -r; dx <= r; dx++) {
      const candidates: Array<[number, number]> = [
        [anchor.gx + dx, anchor.gz - r],
        [anchor.gx + dx, anchor.gz + r],
        [anchor.gx - r, anchor.gz + dx],
        [anchor.gx + r, anchor.gz + dx],
      ];
      for (const [gx, gz] of candidates) {
        let overlap = false;
        for (let iz = 0; iz < height && !overlap; iz++) {
          for (let ix = 0; ix < width; ix++) {
            if (reserved.has(tileKey(gx + ix, gz + iz)) || isLandingPadApron(gx + ix, gz + iz)) {
              overlap = true;
              break;
            }
          }
        }
        if (overlap) continue;
        if (!canPlaceDryRect(engine, gx, gz, width, height, reserved)) continue;
        if (!isRectClearOfOrePatches({ gx, gz, width, height }, oreZones, 0)) continue;
        return { gx, gz };
      }
    }
  }
  return null;
}
