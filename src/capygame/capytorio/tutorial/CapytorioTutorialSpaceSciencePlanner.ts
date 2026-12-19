// Pure Deterministic Spatial Planners for Capytorio Science Stage 6 (Space / White Science)
// Stage 6A (Surface): Rocket Fuel bay, 9x9 Rocket Silo, 8x8 Cargo Landing Pad + 4x5 Unloading Bay
//                     configured with orbital requests (`space_science_pack`) belted into Labs South Outer Belt.
// Stage 6B (Orbital): Conductive `space_platform_foundation` deck on `space_platform_1`, 300% Solar wing,
//                     3x Asteroid Collectors, 3x Crushers (Metallic/Carbonic/Oxide), Electric Furnace,
//                     and `space_science_pack_orbital` Assembler direct-inserting into the 8x8 `space_platform_hub`!
// Zero Three.js dependencies and zero static `feature-capytorio-space` imports (strict chunk isolation <= 500 KB).

import {
  CAPYTORIO_ELECTRIC_POLE_SPECS,
  getCapytorioFootprint,
  type CapytorioDirection,
  type CapytorioFluidId,
  type CapytorioItemId,
} from '../core/CapytorioData';
import { CAPYTORIO_DIR_DX, CAPYTORIO_DIR_DZ } from '../core/CapytorioLogisticsMath';
import { getMachineFluidBoxTemplates } from '../networks/CapytorioFluidNetwork';
import type { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import {
  createPlannedPowerNode,
  createTutorialPoleBudget,
  getTutorialPoleCenter,
  planMultiTierPoleBridge,
  reservePoleFootprint,
  type PlannedPowerNode,
  type TutorialElectricPoleId,
} from './CapytorioTutorialPowerRouter';
import {
  canPlaceDryRect,
  isLandingPadApron,
  reserveRect,
  tileKey,
  withTutorialFreeBuild,
  type GridCoord,
} from './CapytorioTutorialSpatialCore';
import {
  buildPumpedPipeActions,
  getMainGridNodes,
  reserveBeltTunnelSpans,
  routeBeltWithTunnels,
} from './CapytorioTutorialRouters';
import {
  attachSpineBehindModuleRunways,
  detectLiveFactoryZones,
  doesRectOverlapBehindModuleStrips,
  rectsOverlap,
  type BehindModuleExclusionStrip,
} from './CapytorioTutorialZonePlanner';
import {
  buildPlateSplitterTapAndBeltActions,
  detectLabArrayPortsFromEngine,
  inspectScienceFactoryReadiness,
  type ScienceTutorialAction,
  type ScienceTutorialPhase,
  type ScienceTutorialPlanResult,
} from './CapytorioTutorialSciencePlanner';
import {
  planAdvancedOilAndSolidFuelWingIfNeeded,
  type PlannedFluidTile,
} from './CapytorioTutorialScienceStage45Planner';
import {
  resolveBayGenerationPolicy,
  synthesizeFluidChemBay,
} from './CapytorioTutorialBayGenerator';
import {
  buildSameSideCorridorAvoidTiles,
  DEFAULT_INTRA_SPINE_BAY_GAP,
  DEFAULT_ORE_MINER_BUFFER_TILES,
  getSpineCorridorLayout,
  isRectClearOfOrePatches,
  planDualSidedSpineLayout,
  reserveCorridorExpansionAndSetbackLanes,
  reserveCorridorFluidChase,
  worldToSpineLocal,
} from './CapytorioTutorialSpinePlanner';
import {
  createFactoryLibraryContext,
  resolveOrExpandSupply,
} from './CapytorioFactoryLibrary';
import { planCorridorBusTapOff, routeBeltToLabHead } from './CapytorioTutorialCorridorRouter';
import { reserveInstantiatedStamp } from './CapytorioTutorialStampEngine';

function isTutorialElectricPoleTool(toolId: string | undefined): toolId is TutorialElectricPoleId {
  return (
    toolId === 'small_electric_pole' ||
    toolId === 'medium_electric_pole' ||
    toolId === 'big_electric_pole' ||
    toolId === 'substation'
  );
}

function bridgePoleToMainGrid(
  engine: CapytorioFactoryEngine,
  powerNodes: PlannedPowerNode[],
  destCoord: GridCoord,
  destPoleTool: TutorialElectricPoleId,
  reserved: Set<string>,
  poleBudget: ReturnType<typeof createTutorialPoleBudget>,
  label: string,
  softAvoidKeys?: ReadonlySet<string>
): ScienceTutorialAction[] {
  if (powerNodes.length === 0) return [];
  const destCenter = getTutorialPoleCenter(destCoord.gx, destCoord.gz, destPoleTool);
  const wireReach = CAPYTORIO_ELECTRIC_POLE_SPECS[destPoleTool].maxWireDistance;
  const bridge = planMultiTierPoleBridge(
    engine,
    powerNodes,
    destCenter.cx,
    destCenter.cz,
    wireReach,
    reserved,
    poleBudget,
    false,
    softAvoidKeys
  );
  if (bridge === null) return [];
  const actions: ScienceTutorialAction[] = [];
  for (let i = 0; i < bridge.length; i++) {
    const p = bridge[i];
    actions.push({
      kind: 'place_machine',
      machineType: 'chest',
      toolId: p.toolId,
      gx: p.gx,
      gz: p.gz,
      dir: 0,
      label,
    });
    reservePoleFootprint(reserved, p.gx, p.gz, p.toolId);
    powerNodes.push(createPlannedPowerNode(p.gx, p.gz, p.toolId));
  }
  powerNodes.push(createPlannedPowerNode(destCoord.gx, destCoord.gz, destPoleTool));
  return actions;
}

function findDryOreClearRect(
  engine: CapytorioFactoryEngine,
  center: GridCoord,
  width: number,
  height: number,
  reserved: ReadonlySet<string>,
  oreZones: ReturnType<typeof detectLiveFactoryZones>['zones'],
  maxRadius: number = 64,
  behindModuleStrips?: readonly BehindModuleExclusionStrip[],
  spineCorridorExcludeRects?: ReturnType<typeof detectLiveFactoryZones>['spineCorridorExcludeRects']
): GridCoord | null {
  const passes: ReadonlyArray<readonly BehindModuleExclusionStrip[] | undefined> =
    behindModuleStrips && behindModuleStrips.length > 0
      ? [behindModuleStrips, undefined]
      : [undefined];
  for (let pi = 0; pi < passes.length; pi++) {
    const activeStrips = passes[pi];
    for (let r = 8; r <= maxRadius; r += 4) {
      for (let dz = -r; dz <= r; dz += 4) {
        for (let dx = -r; dx <= r; dx += 4) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const gx = center.gx + dx;
          const gz = center.gz + dz;
          const candRect = { gx, gz, width, height };
          if (spineCorridorExcludeRects && spineCorridorExcludeRects.length > 0) {
            let hitsSpine = false;
            for (let si = 0; si < spineCorridorExcludeRects.length; si++) {
              if (rectsOverlap(candRect, spineCorridorExcludeRects[si])) {
                hitsSpine = true;
                break;
              }
            }
            if (hitsSpine) continue;
          }
          if (activeStrips && doesRectOverlapBehindModuleStrips(candRect, activeStrips)) {
            continue;
          }
          let blocked = false;
          for (let iz = 0; iz < height && !blocked; iz++) {
            for (let ix = 0; ix < width; ix++) {
              if (isLandingPadApron(gx + ix, gz + iz) || reserved.has(tileKey(gx + ix, gz + iz))) {
                blocked = true;
                break;
              }
            }
          }
          if (blocked) continue;
          if (!canPlaceDryRect(engine, gx, gz, width, height, reserved, true)) continue;
          if (
            !isRectClearOfOrePatches(
              candRect,
              oreZones,
              Math.max(4, DEFAULT_ORE_MINER_BUFFER_TILES - 2)
            )
          ) {
            continue;
          }
          return { gx, gz };
        }
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Stage 6A — Surface Rocket Silo, Rocket Fuel & Cargo Landing Pad Planner
// ---------------------------------------------------------------------------

/**
 * Plans Stage 6A (**Space / White Science** Surface Complex):
 * - Optional `rocket_fuel` bay on the spine
 * - `9x9` `rocket_silo` (`recipeId: 'rocket_part'`) powered and clear of all ore patches
 * - `8x8` `cargo_landing_pad` + adjacent `4x5` `landing_pad_unloading_bay` + extraction inserters
 *   configured with `orbitalRequests: [{ itemId: 'space_science_pack', minCount: 200 }]`
 *   and belted cleanly into the Lab Array South Outer Belt (`blue_in` Lane 1)
 * - Launches `space_platform_starter_pack` to found `space_platform_1` & stamps Stage 6B orbital deck!
 */
export function planSpaceScienceSurfaceStageForEngine(
  engine: CapytorioFactoryEngine,
  existingLabAnchors?: readonly GridCoord[]
): ScienceTutorialPlanResult {
  const readiness = inspectScienceFactoryReadiness(engine);
  const labAnchors: GridCoord[] =
    existingLabAnchors && existingLabAnchors.length > 0
      ? [...existingLabAnchors]
      : Array.from(engine.machines.values())
          .filter((m) => m.type === 'lab' && (m.variantItemId ?? 'lab') === 'lab')
          .map((m) => ({ gx: m.gx, gz: m.gz }));
  const detectedLabs =
    labAnchors.length > 0 ? detectLabArrayPortsFromEngine(engine, labAnchors) : null;
  const labTargetPort =
    detectedLabs?.bluePort ??
    detectedLabs?.purpleYellowPort ??
    detectedLabs?.militaryPort ??
    null;

  if (labAnchors.length === 0 || !labTargetPort) {
    return {
      ok: false,
      plan: null,
      blockedReason:
        'No powered Research Lab array found. Build Science Labs before launching Space (White) Science.',
    };
  }

  const libCtx = createFactoryLibraryContext(engine, {
    searchCenter: readiness.factoryCenter,
    feederTargets: [readiness.factoryCenter],
  });
  const zoneMap = libCtx.supply.zoneMap;
  const rootSegment = libCtx.rootSegment;
  const oreZones = zoneMap.zones.filter((z) => z.kind === 'ore_patch');
  const reserved = new Set<string>(libCtx.reservedTiles);
  const powerNodes: PlannedPowerNode[] = getMainGridNodes(engine);
  const poleBudget = createTutorialPoleBudget(engine);
  const policy = libCtx.policy;
  const spaceSoftAvoid = new Set<string>(zoneMap.runwayLogisticsAvoid);
  const spaceFluidChaseBlocked = new Set<string>();
  const spaceUsedBusSplitterKeys = new Set<string>();
  if (rootSegment && rootSegment.corridorWidth >= 12) {
    const chaseMaxS = Math.max(rootSegment.nextSA, rootSegment.nextSB) + 64;
    reserveCorridorFluidChase(rootSegment, -16, chaseMaxS, spaceSoftAvoid);
    reserveCorridorFluidChase(rootSegment, -16, chaseMaxS, spaceFluidChaseBlocked);
    reserveCorridorExpansionAndSetbackLanes(rootSegment, -16, chaseMaxS, spaceSoftAvoid);
  }

  const phases: ScienceTutorialPhase[] = [];

  // Phase 1: Optional Rocket Fuel bay along the spine (consult FactoryLibrary: Adopt -> Expand -> Synthesize)
  let existingSilo: GridCoord | null = null;
  let existingPad: GridCoord | null = null;
  for (const m of engine.machines.values()) {
    if (m.variantItemId === 'rocket_silo' && !existingSilo) {
      existingSilo = { gx: m.gx, gz: m.gz };
    }
    if (m.variantItemId === 'cargo_landing_pad' && !existingPad) {
      existingPad = { gx: m.gx, gz: m.gz };
    }
  }

  const rocketFuelRes = resolveOrExpandSupply(
    engine,
    {
      itemId: 'rocket_fuel',
      recipeId: 'rocket_fuel',
      targetRatePerSec: 0.1,
      minMachineCount: 1,
      allowMallAdoption: false,
      placeOnSpine: false,
    },
    libCtx
  );

  const tappedSources = new Set<string>();
  let rocketFuelOutPort: { gx: number; gz: number; dir: CapytorioDirection } | null = null;

  const planSpaceLiveFluidTap = (
    fluidId: CapytorioFluidId,
    label: string,
    destTile: GridCoord
  ): ScienceTutorialAction[] => {
    engine.ensureFluidNetworkSynced();
    const seen = new Set<string>();
    const candidates: Array<{ tile: GridCoord; dist: number }> = [];
    for (const m of engine.machines.values()) {
      const v = m.variantItemId;
      const isCarrier = v === 'pipe' || v === 'pipe_to_ground' || v === 'storage_tank';
      const isLiveCarrier =
        isCarrier &&
        (engine.fluidNetwork.getActiveFluidIdForMachine(m.id) === fluidId ||
          Boolean(m.fluidBoxes?.some((fb) => fb.fluidId === fluidId)));
      const isLightOilRefinery =
        fluidId === 'light_oil' &&
        v === 'oil_refinery' &&
        m.recipeId === 'advanced_oil_processing';
      if (!isLiveCarrier && !isLightOilRefinery) continue;
      const templates = getMachineFluidBoxTemplates(
        m.type,
        v,
        m.gx,
        m.gz,
        m.dir,
        m.recipeId,
        engine.surfaceId,
        true,
        Boolean(m.flipped),
        m.turretDir8,
        m.fluidOutputScale ?? 1
      );
      for (let ti = 0; ti < templates.length; ti++) {
        const tpl = templates[ti];
        const matches = isLiveCarrier
          ? tpl.filterFluidId === fluidId || tpl.filterFluidId === null
          : tpl.role === 'output' && tpl.filterFluidId === fluidId;
        if (!matches) continue;
        for (let pi = 0; pi < tpl.ports.length; pi++) {
          const port = tpl.ports[pi];
          const nx = port.gx + CAPYTORIO_DIR_DX[port.outDir];
          const nz = port.gz + CAPYTORIO_DIR_DZ[port.outDir];
          const k = tileKey(nx, nz);
          if (seen.has(k) || reserved.has(k)) continue;
          if (!engine.canFootprintFit(nx, nz, 1, 1, undefined, false, false)) continue;
          if (
            !engine.fluidNetwork.checkFluidMixingForPlacement(
              'chest',
              'pipe',
              nx,
              nz,
              0,
              undefined,
              undefined,
              fluidId
            ).ok
          ) {
            continue;
          }
          seen.add(k);
          candidates.push({
            tile: { gx: nx, gz: nz },
            dist: Math.abs(nx - destTile.gx) + Math.abs(nz - destTile.gz),
          });
        }
      }
    }
    if (candidates.length === 0) return [];
    candidates.sort((a, b) => a.dist - b.dist);
    const maxTries = Math.min(3, candidates.length);
    for (let i = 0; i < maxTries; i++) {
      const pumped = buildPumpedPipeActions(
        engine,
        candidates[i].tile,
        destTile,
        reserved,
        powerNodes,
        poleBudget,
        label,
        `Piping ${fluidId.replace(/_/g, ' ')} straight into the Rocket Fuel bay so orbital launches stay fueled automatically.`,
        zoneMap.runwayLogisticsAvoid,
        fluidId
      );
      if (pumped && pumped.length > 0) return pumped;
    }
    return [];
  };

  if (rocketFuelRes.strategy === 'synthesize_new_bay' && rootSegment) {
    const rocketFuelBay = synthesizeFluidChemBay({
      recipeId: 'rocket_fuel',
      outputItemId: 'rocket_fuel',
      machineVariant: 'assembling_machine_2',
      solidInputs: [{ itemId: 'solid_fuel', ratePerSec: 1.0 }],
      fluidInputs: [{ itemId: 'light_oil', ratePerSec: 1.0 }],
      outputRatePerSec: 0.1,
      isFluidOutput: false,
      machineCount: 2,
      policy,
    });
    const layout = planDualSidedSpineLayout(
      engine,
      [rocketFuelBay],
      [],
      rootSegment,
      zoneMap,
      reserved,
      { intraSpineBayGap: DEFAULT_INTRA_SPINE_BAY_GAP, foreignZoneBufferTiles: 6 }
    );
    if (layout.bays.length > 0) {
      const pb = layout.bays[0];
      const rfBuildings: ScienceTutorialAction[] = [];
      const rfLogistics: ScienceTutorialAction[] = [];
      const rfInserters: ScienceTutorialAction[] = [];
      const rfPoles: ScienceTutorialAction[] = [];
      for (let i = 0; i < pb.instance.machines.length; i++) {
        const m = pb.instance.machines[i];
        const act: ScienceTutorialAction = {
          kind: 'place_machine',
          machineType: m.machineType,
          toolId: m.toolId,
          gx: m.gx,
          gz: m.gz,
          dir: m.dir,
          recipeId: m.recipeId,
          label: m.label,
        };
        if (isTutorialElectricPoleTool(m.toolId)) {
          rfPoles.push(act);
        } else if (m.machineType === 'inserter') {
          rfInserters.push(act);
        } else if (
          m.machineType === 'belt' ||
          m.machineType === 'splitter' ||
          m.machineType === 'tunnel' ||
          m.toolId === 'pipe' ||
          m.toolId === 'pipe_to_ground'
        ) {
          rfLogistics.push(act);
        } else {
          rfBuildings.push(act);
        }
      }
      const rfActions: ScienceTutorialAction[] = [
        ...rfBuildings,
        ...rfLogistics,
        ...rfInserters,
        ...rfPoles,
      ];
      reserveInstantiatedStamp(reserved, pb.instance);
      const rfSeg = layout.segments.find((s) => s.id === pb.segmentId) ?? rootSegment;
      attachSpineBehindModuleRunways(engine, zoneMap, [
        {
          bounds: pb.instance.bounds,
          outwardDir: pb.side === 'A' ? rfSeg.sideADir : rfSeg.sideBDir,
        },
      ]);
      const powerPort = pb.instance.ports.find((p) => p.id === 'power_in');
      // Ensure live Light Oil + Solid Fuel exist via Advanced Oil Processing if not already built
      const spacePipeFluids = new Map<string, PlannedFluidTile>();
      const advOil = planAdvancedOilAndSolidFuelWingIfNeeded(
        engine,
        zoneMap,
        rootSegment,
        reserved,
        powerNodes,
        poleBudget,
        spacePipeFluids,
        true
      );
      if (advOil.actions.length > 0) {
        rfActions.push(...advOil.actions);
      }
      // Wire live Light Oil fluid input and live Solid Fuel belt input into Rocket Fuel bay
      const lightOilPort = pb.instance.ports.find((p) => p.id === 'fluid_in_0');
      if (lightOilPort) {
        const tempForeignFluidBlocked: string[] = [];
        for (const entry of spacePipeFluids.values()) {
          if (entry.fluidId === 'light_oil') continue;
          const selfKey = tileKey(entry.gx, entry.gz);
          if (!reserved.has(selfKey)) {
            reserved.add(selfKey);
            tempForeignFluidBlocked.push(selfKey);
          }
          for (let d = 0; d < 4; d++) {
            const nk = tileKey(entry.gx + CAPYTORIO_DIR_DX[d], entry.gz + CAPYTORIO_DIR_DZ[d]);
            if (!reserved.has(nk)) {
              reserved.add(nk);
              tempForeignFluidBlocked.push(nk);
            }
          }
        }
        let lightTap: ScienceTutorialAction[] = [];
        try {
          lightTap = planSpaceLiveFluidTap(
            'light_oil',
            'Tap Light Oil to Rocket Fuel Bay',
            { gx: lightOilPort.gx, gz: lightOilPort.gz }
          );
          if (lightTap.length === 0 && advOil.lightOilPort) {
            const directLight = buildPumpedPipeActions(
              engine,
              {
                gx: advOil.lightOilPort.gx + CAPYTORIO_DIR_DX[advOil.lightOilPort.dir],
                gz: advOil.lightOilPort.gz + CAPYTORIO_DIR_DZ[advOil.lightOilPort.dir],
              },
              { gx: lightOilPort.gx, gz: lightOilPort.gz },
              reserved,
              powerNodes,
              poleBudget,
              'Pipe Light Oil to Rocket Fuel Bay',
              'Piping Light Oil from the Advanced Oil Refinery into the Rocket Fuel bay so orbital launches stay fueled automatically.',
              spaceSoftAvoid,
              'light_oil'
            );
            if (directLight && directLight.length > 0) lightTap = directLight;
          }
        } finally {
          for (let i = 0; i < tempForeignFluidBlocked.length; i++) {
            reserved.delete(tempForeignFluidBlocked[i]);
          }
        }
        rfActions.push(...lightTap);
      }
      const solidFuelPort = pb.instance.ports.find((p) => p.id === 'in_0');
      if (solidFuelPort) {
        const sfTap = buildPlateSplitterTapAndBeltActions(
          engine,
          'solid_fuel',
          'Solid Fuel',
          solidFuelPort,
          reserved,
          powerNodes,
          tappedSources,
          spaceSoftAvoid,
          poleBudget,
          undefined,
          true,
          rootSegment.spineDir,
          zoneMap.behindModuleStrips
        );
        if (sfTap && sfTap.actions.length > 0) {
          rfActions.push(...sfTap.actions);
        } else if (advOil.solidFuelOutPort) {
          const sfStart: GridCoord = {
            gx: advOil.solidFuelOutPort.gx + CAPYTORIO_DIR_DX[advOil.solidFuelOutPort.dir],
            gz: advOil.solidFuelOutPort.gz + CAPYTORIO_DIR_DZ[advOil.solidFuelOutPort.dir],
          };
          const routedSf = routeBeltWithTunnels(
            engine,
            sfStart,
            { gx: solidFuelPort.gx, gz: solidFuelPort.gz },
            reserved,
            true,
            40000,
            4,
            spaceSoftAvoid,
            36,
            undefined,
            undefined,
            undefined,
            rootSegment.spineDir,
            zoneMap.behindModuleStrips.length > 0 ? zoneMap.behindModuleStrips : undefined,
            'graded_soft'
          );
          if (routedSf && routedSf.path.length > 0) {
            for (let i = 0; i < routedSf.path.length; i++) {
              reserved.add(tileKey(routedSf.path[i].gx, routedSf.path[i].gz));
            }
            if (routedSf.tunnels.length > 0) {
              reserveBeltTunnelSpans(reserved, routedSf.tunnels);
            }
            rfActions.push({
              kind: 'drag_belt_line',
              label: 'Route Solid Fuel to Rocket Fuel Bay',
              path: routedSf.path,
              tunnels: routedSf.tunnels,
              finalDirOverride: solidFuelPort.dir,
              thought: 'Belting live Solid Fuel from the Advanced Oil wing straight into Rocket Fuel assemblers.',
            });
          }
        }
      }
      if (powerPort) {
        const powerMachine = pb.instance.machines.find(
          (m) => m.gx === powerPort.gx && m.gz === powerPort.gz && isTutorialElectricPoleTool(m.toolId)
        );
        const destPoleTool: TutorialElectricPoleId =
          powerMachine && isTutorialElectricPoleTool(powerMachine.toolId)
            ? powerMachine.toolId
            : 'small_electric_pole';
        rfActions.push(
          ...bridgePoleToMainGrid(
            engine,
            powerNodes,
            { gx: powerPort.gx, gz: powerPort.gz },
            destPoleTool,
            reserved,
            poleBudget,
            'Rocket Fuel Power Bridge',
            spaceSoftAvoid
          )
        );
      }
      const rfOut = pb.instance.ports.find((p) => p.flow === 'output' && p.kind === 'belt');
      if (rfOut) {
        rocketFuelOutPort = { gx: rfOut.gx, gz: rfOut.gz, dir: rfOut.dir };
      }
      phases.push({
        id: 'space_rocket_fuel',
        title: 'Automate Rocket Fuel',
        summary: 'Build a clean fluid-fed Assembly Machine 2 bay crafting Rocket Fuel for orbital launches.',
        actions: rfActions,
      });
    }
  }

  // Phase 2: 9x9 Rocket Silo + 8x8 Cargo Landing Pad + 4x5 Unloading Bay -> Labs Belt
  const launchActions: ScienceTutorialAction[] = [];
  const siloOrigin =
    existingSilo ??
    findDryOreClearRect(
      engine,
      readiness.factoryCenter,
      11,
      11,
      reserved,
      oreZones,
      72,
      zoneMap.behindModuleStrips,
      zoneMap.spineCorridorExcludeRects
    );
  if (!siloOrigin) {
    return {
      ok: false,
      plan: null,
      blockedReason:
        'Could not locate an open 11x11 dry launchpad clear of ore patches for the 9x9 Rocket Silo.',
    };
  }
  const siloCoord: GridCoord = existingSilo
    ? existingSilo
    : { gx: siloOrigin.gx + 1, gz: siloOrigin.gz + 1 };

  // Always use a 1x1 strip pole adjacent to the Rocket Silo & Unloading Bay so 2x2 substations never overlap
  const stripPoleTool =
    policy.poleTier === 'substation' ? 'medium_electric_pole' : policy.poleTier;

  if (!existingSilo) {
    launchActions.push({
      kind: 'place_machine',
      machineType: 'assembler',
      toolId: 'rocket_silo',
      gx: siloCoord.gx,
      gz: siloCoord.gz,
      dir: 0,
      recipeId: 'rocket_part',
      label: '9x9 Rocket Silo',
    });
    reserveRect(reserved, siloCoord.gx, siloCoord.gz, 9, 9);

    const siloPole: GridCoord = { gx: siloCoord.gx - 1, gz: siloCoord.gz + 4 };
    launchActions.push({
      kind: 'place_machine',
      machineType: 'chest',
      toolId: stripPoleTool,
      gx: siloPole.gx,
      gz: siloPole.gz,
      dir: 0,
      label: 'Rocket Silo Power Pole',
    });
    reservePoleFootprint(reserved, siloPole.gx, siloPole.gz, stripPoleTool);

    // Wire Rocket Silo ingredient feeds (Rocket Fuel, Low Density Structure, Processing Units)
    // onto the powered West flank (`siloCoord.gx - 1`, within `siloPole`'s supply coverage).
    const wireSiloIngredient = (
      itemId: CapytorioItemId,
      displayName: string,
      insGzOffset: number,
      plannedSourcePort?: { gx: number; gz: number; dir: CapytorioDirection } | null
    ): void => {
      const insGx = siloCoord.gx - 1;
      const insGz = siloCoord.gz + insGzOffset;
      const feedGx = siloCoord.gx - 2;
      const feedGz = insGz;
      const insKey = tileKey(insGx, insGz);
      const feedKey = tileKey(feedGx, feedGz);
      if (
        reserved.has(insKey) ||
        reserved.has(feedKey) ||
        !engine.canFootprintFit(insGx, insGz, 1, 1, undefined, false, false) ||
        !engine.canFootprintFit(feedGx, feedGz, 1, 1, undefined, false, false)
      ) {
        return;
      }
      if (plannedSourcePort) {
        const srcStart: GridCoord = {
          gx: plannedSourcePort.gx + CAPYTORIO_DIR_DX[plannedSourcePort.dir],
          gz: plannedSourcePort.gz + CAPYTORIO_DIR_DZ[plannedSourcePort.dir],
        };
        const hasBehind = zoneMap.behindModuleStrips.length > 0;
        let effectiveAvoid: ReadonlySet<string> = spaceSoftAvoid;
        if (rootSegment) {
          const layout = getSpineCorridorLayout(rootSegment.corridorWidth);
          const locFrom = worldToSpineLocal(rootSegment, srcStart.gx, srcStart.gz);
          const locTo = worldToSpineLocal(rootSegment, feedGx, feedGz);
          const onSideB = locFrom.t <= layout.sideBSetbackEndT + 1 && locTo.t <= layout.sideBSetbackEndT + 1;
          const onSideA = locFrom.t >= layout.sideASetbackStartT - 1 && locTo.t >= layout.sideASetbackStartT - 1;
          if (onSideB || onSideA) {
            effectiveAvoid = buildSameSideCorridorAvoidTiles(
              rootSegment,
              spaceSoftAvoid,
              locFrom.s,
              locTo.s,
              onSideB ? 'B' : 'A'
            );
          }
        }
        const softAvoidPenalty = rootSegment ? 36 : 10;
        let routed = routeBeltWithTunnels(
          engine,
          srcStart,
          { gx: feedGx, gz: feedGz },
          reserved,
          true,
          24000,
          4,
          effectiveAvoid,
          softAvoidPenalty,
          undefined,
          undefined,
          undefined,
          rootSegment?.spineDir,
          hasBehind ? zoneMap.behindModuleStrips : undefined,
          'hard'
        );
        if ((!routed || routed.path.length === 0) && hasBehind) {
          routed = routeBeltWithTunnels(
            engine,
            srcStart,
            { gx: feedGx, gz: feedGz },
            reserved,
            true,
            24000,
            4,
            effectiveAvoid,
            softAvoidPenalty,
            undefined,
            undefined,
            undefined,
            rootSegment?.spineDir,
            zoneMap.behindModuleStrips,
            'graded_soft'
          );
        }
        if (routed && routed.path.length > 0) {
          for (let i = 0; i < routed.path.length; i++) {
            reserved.add(tileKey(routed.path[i].gx, routed.path[i].gz));
          }
          if (routed.tunnels.length > 0) {
            reserveBeltTunnelSpans(reserved, routed.tunnels);
          }
          reserved.add(insKey);
          launchActions.push(
            {
              kind: 'drag_belt_line',
              label: `Route ${displayName} to Rocket Silo`,
              path: routed.path,
              tunnels: routed.tunnels,
              finalDirOverride: 1,
              thought: `Belting ${displayName} straight to the Rocket Silo so rocket parts assemble automatically.`,
            },
            {
              kind: 'place_machine',
              machineType: 'inserter',
              toolId: 'fast_inserter',
              gx: insGx,
              gz: insGz,
              dir: 1,
              label: `Load ${displayName} into Rocket Silo`,
            }
          );
        }
        return;
      }

      const destPort = {
        id: `silo_in_${itemId}`,
        kind: 'belt' as const,
        flow: 'input' as const,
        gx: feedGx,
        gz: feedGz,
        dir: 1 as CapytorioDirection,
        resourceTag: itemId,
      };
      const liveBusLane =
        rootSegment &&
        (itemId === 'iron_plate' ||
          itemId === 'copper_plate' ||
          itemId === 'steel_plate' ||
          itemId === 'electronic_circuit')
          ? libCtx.inferredSpine.activeBusLanes.get(itemId)
          : undefined;
      if (rootSegment && liveBusLane) {
        const busTap = planCorridorBusTapOff(
          engine,
          rootSegment,
          itemId as 'iron_plate' | 'copper_plate' | 'steel_plate' | 'electronic_circuit',
          liveBusLane.minS,
          liveBusLane.maxS,
          destPort,
          reserved,
          spaceSoftAvoid,
          spaceFluidChaseBlocked,
          spaceUsedBusSplitterKeys,
          `Tap ${displayName} off Main Bus to Rocket Silo`
        );
        if (busTap.ok && busTap.actions.length > 0) {
          reserved.add(insKey);
          launchActions.push(...busTap.actions, {
            kind: 'place_machine',
            machineType: 'inserter',
            toolId: 'fast_inserter',
            gx: insGx,
            gz: insGz,
            dir: 1,
            label: `Load ${displayName} into Rocket Silo`,
          });
          return;
        }
      }

      const tap = buildPlateSplitterTapAndBeltActions(
        engine,
        itemId,
        displayName,
        destPort,
        reserved,
        powerNodes,
        tappedSources,
        spaceSoftAvoid,
        poleBudget,
        undefined,
        true,
        rootSegment?.spineDir,
        zoneMap.behindModuleStrips
      );
      if (tap && tap.actions.length > 0) {
        reserved.add(insKey);
        launchActions.push(...tap.actions, {
          kind: 'place_machine',
          machineType: 'inserter',
          toolId: 'fast_inserter',
          gx: insGx,
          gz: insGz,
          dir: 1,
          label: `Load ${displayName} into Rocket Silo`,
        });
      }
    };

    wireSiloIngredient('rocket_fuel', 'Rocket Fuel', 2, rocketFuelOutPort);
    wireSiloIngredient('low_density_structure', 'Low Density Structure', 5);
    wireSiloIngredient('processing_unit', 'Processing Units', 6);

    // Bridge Rocket Silo power AFTER ingredient belts are routed
    launchActions.push(
      ...bridgePoleToMainGrid(
        engine,
        powerNodes,
        siloPole,
        stripPoleTool,
        reserved,
        poleBudget,
        'Rocket Silo Power Bridge',
        spaceSoftAvoid
      )
    );
  } else {
    launchActions.push({
      kind: 'adopt_existing',
      label: 'Adopt Existing 9x9 Rocket Silo',
      targetTile: siloCoord,
      thought: 'Reusing your existing Rocket Silo for the Space Platform Starter Pack launch.',
    });
  }

  // Place 8x8 Cargo Landing Pad + adjacent 4x5 Unloading Bay (total footprint 14x10)
  const padBlock = existingPad
    ? existingPad
    : findDryOreClearRect(
        engine,
        labAnchors[0],
        14,
        10,
        reserved,
        oreZones,
        72,
        zoneMap.behindModuleStrips,
        zoneMap.spineCorridorExcludeRects
      );
  if (!padBlock) {
    return {
      ok: false,
      plan: null,
      blockedReason:
        'Could not locate open dry land clear of ore patches for the 8x8 Cargo Landing Pad & Unloading Bay.',
    };
  }
  const padCoord: GridCoord = existingPad ? existingPad : { gx: padBlock.gx, gz: padBlock.gz + 1 };

  // Candidate 4x5 Unloading Bay sides around the 8x8 Cargo Landing Pad (East preferred)
  const unloadCandidates: Array<{
    bay: GridCoord;
    inserter: GridCoord;
    inserterDir: CapytorioDirection;
    beltStart: GridCoord;
    pole: GridCoord;
  }> = [
    {
      bay: { gx: padCoord.gx + 8, gz: padCoord.gz + 1 },
      inserter: { gx: padCoord.gx + 12, gz: padCoord.gz + 3 },
      inserterDir: 1,
      beltStart: { gx: padCoord.gx + 13, gz: padCoord.gz + 3 },
      pole: { gx: padCoord.gx + 12, gz: padCoord.gz + 2 },
    },
    {
      bay: { gx: padCoord.gx - 4, gz: padCoord.gz + 1 },
      inserter: { gx: padCoord.gx - 5, gz: padCoord.gz + 3 },
      inserterDir: 3,
      beltStart: { gx: padCoord.gx - 6, gz: padCoord.gz + 3 },
      pole: { gx: padCoord.gx - 5, gz: padCoord.gz + 2 },
    },
    {
      bay: { gx: padCoord.gx + 2, gz: padCoord.gz + 8 },
      inserter: { gx: padCoord.gx + 4, gz: padCoord.gz + 13 },
      inserterDir: 2,
      beltStart: { gx: padCoord.gx + 4, gz: padCoord.gz + 14 },
      pole: { gx: padCoord.gx + 3, gz: padCoord.gz + 13 },
    },
    {
      bay: { gx: padCoord.gx + 2, gz: padCoord.gz - 5 },
      inserter: { gx: padCoord.gx + 4, gz: padCoord.gz - 6 },
      inserterDir: 0,
      beltStart: { gx: padCoord.gx + 4, gz: padCoord.gz - 7 },
      pole: { gx: padCoord.gx + 3, gz: padCoord.gz - 6 },
    },
  ];

  // Detect any already-built adjacent 4x5 or 5x4 Landing Pad Unloading Bay around an adopted pad
  type UnloadSide = 'east' | 'west' | 'south' | 'north';
  let adoptedUnloadBay: {
    gx: number;
    gz: number;
    width: number;
    height: number;
    side: UnloadSide;
  } | null = null;
  if (existingPad) {
    for (const m of engine.machines.values()) {
      if (m.variantItemId !== 'landing_pad_unloading_bay') continue;
      const fp = getCapytorioFootprint(m.type, m.variantItemId, m.dir);
      const overlapZ = m.gz < padCoord.gz + 8 && m.gz + fp.height > padCoord.gz;
      const overlapX = m.gx < padCoord.gx + 8 && m.gx + fp.width > padCoord.gx;
      let side: UnloadSide | null = null;
      if (m.gx === padCoord.gx + 8 && overlapZ) side = 'east';
      else if (m.gx + fp.width === padCoord.gx && overlapZ) side = 'west';
      else if (m.gz === padCoord.gz + 8 && overlapX) side = 'south';
      else if (m.gz + fp.height === padCoord.gz && overlapX) side = 'north';
      if (side) {
        adoptedUnloadBay = { gx: m.gx, gz: m.gz, width: fp.width, height: fp.height, side };
        break;
      }
    }
  }

  let selectedUnload = unloadCandidates[0];
  let unloadCandidateFits = !existingPad;
  if (existingPad && !adoptedUnloadBay) {
    for (let i = 0; i < unloadCandidates.length; i++) {
      const cand = unloadCandidates[i];
      let bayUnreserved = true;
      for (let dx = 0; dx < 4 && bayUnreserved; dx++) {
        for (let dz = 0; dz < 5; dz++) {
          if (reserved.has(tileKey(cand.bay.gx + dx, cand.bay.gz + dz))) {
            bayUnreserved = false;
            break;
          }
        }
      }
      const bayFits =
        bayUnreserved &&
        engine.canFootprintFit(cand.bay.gx, cand.bay.gz, 4, 5, undefined, false, false) &&
        !reserved.has(tileKey(cand.inserter.gx, cand.inserter.gz)) &&
        engine.canFootprintFit(cand.inserter.gx, cand.inserter.gz, 1, 1, undefined, false, false) &&
        !reserved.has(tileKey(cand.pole.gx, cand.pole.gz)) &&
        engine.canFootprintFit(cand.pole.gx, cand.pole.gz, 1, 1, undefined, false, false);
      if (bayFits) {
        selectedUnload = cand;
        unloadCandidateFits = true;
        break;
      }
    }
  }

  let unloadBayCoord: GridCoord = selectedUnload.bay;
  let extractInserterCoord: GridCoord = selectedUnload.inserter;
  let extractInserterDir: CapytorioDirection = selectedUnload.inserterDir;
  let extractBeltStart: GridCoord = selectedUnload.beltStart;
  let padPoleCoord: GridCoord = selectedUnload.pole;

  if (adoptedUnloadBay) {
    const bx = adoptedUnloadBay.gx;
    const bz = adoptedUnloadBay.gz;
    const bayW = adoptedUnloadBay.width;
    const bayH = adoptedUnloadBay.height;
    const midX = bx + Math.floor(bayW / 2);
    const midZ = bz + Math.floor(bayH / 2);
    unloadBayCoord = { gx: bx, gz: bz };
    if (adoptedUnloadBay.side === 'east') {
      extractInserterCoord = { gx: bx + bayW, gz: midZ };
      extractInserterDir = 1;
      extractBeltStart = { gx: bx + bayW + 1, gz: midZ };
      padPoleCoord = { gx: bx + bayW, gz: midZ - 1 };
    } else if (adoptedUnloadBay.side === 'west') {
      extractInserterCoord = { gx: bx - 1, gz: midZ };
      extractInserterDir = 3;
      extractBeltStart = { gx: bx - 2, gz: midZ };
      padPoleCoord = { gx: bx - 1, gz: midZ - 1 };
    } else if (adoptedUnloadBay.side === 'south') {
      extractInserterCoord = { gx: midX, gz: bz + bayH };
      extractInserterDir = 2;
      extractBeltStart = { gx: midX, gz: bz + bayH + 1 };
      padPoleCoord = { gx: midX - 1, gz: bz + bayH };
    } else {
      extractInserterCoord = { gx: midX, gz: bz - 1 };
      extractInserterDir = 0;
      extractBeltStart = { gx: midX, gz: bz - 2 };
      padPoleCoord = { gx: midX - 1, gz: bz - 1 };
    }
  }

  if (!existingPad) {
    launchActions.push({
      kind: 'place_machine',
      machineType: 'chest',
      toolId: 'cargo_landing_pad',
      gx: padCoord.gx,
      gz: padCoord.gz,
      dir: 0,
      label: '8x8 Cargo Landing Pad',
    });
    reserveRect(reserved, padCoord.gx, padCoord.gz, 8, 8);
  }

  const hasAdjacentUnloadBay = adoptedUnloadBay !== null;
  if (!hasAdjacentUnloadBay && unloadCandidateFits) {
    launchActions.push(
      {
        kind: 'place_machine',
        machineType: 'chest',
        toolId: 'landing_pad_unloading_bay',
        gx: unloadBayCoord.gx,
        gz: unloadBayCoord.gz,
        dir: 0,
        label: '4x5 Landing Pad Unloading Bay',
      },
      {
        kind: 'place_machine',
        machineType: 'inserter',
        toolId: 'fast_inserter',
        gx: extractInserterCoord.gx,
        gz: extractInserterCoord.gz,
        dir: extractInserterDir,
        label: 'Space Science Unload Inserter',
      },
      {
        kind: 'place_machine',
        machineType: 'chest',
        toolId: stripPoleTool,
        gx: padPoleCoord.gx,
        gz: padPoleCoord.gz,
        dir: 0,
        label: 'Landing Pad Unload Power Pole',
      }
    );
    reserveRect(reserved, unloadBayCoord.gx, unloadBayCoord.gz, 4, 5);
    reserved.add(tileKey(extractInserterCoord.gx, extractInserterCoord.gz));
    reservePoleFootprint(reserved, padPoleCoord.gx, padPoleCoord.gz, stripPoleTool);
  } else if (hasAdjacentUnloadBay) {
    if (
      !engine.getMachineAt(extractInserterCoord.gx, extractInserterCoord.gz) &&
      !reserved.has(tileKey(extractInserterCoord.gx, extractInserterCoord.gz)) &&
      engine.canFootprintFit(extractInserterCoord.gx, extractInserterCoord.gz, 1, 1, undefined, false, false)
    ) {
      launchActions.push({
        kind: 'place_machine',
        machineType: 'inserter',
        toolId: 'fast_inserter',
        gx: extractInserterCoord.gx,
        gz: extractInserterCoord.gz,
        dir: extractInserterDir,
        label: 'Space Science Unload Inserter',
      });
      reserved.add(tileKey(extractInserterCoord.gx, extractInserterCoord.gz));
    }
    if (
      !engine.getMachineAt(padPoleCoord.gx, padPoleCoord.gz) &&
      !reserved.has(tileKey(padPoleCoord.gx, padPoleCoord.gz)) &&
      engine.canFootprintFit(padPoleCoord.gx, padPoleCoord.gz, 1, 1, undefined, false, false)
    ) {
      launchActions.push({
        kind: 'place_machine',
        machineType: 'chest',
        toolId: stripPoleTool,
        gx: padPoleCoord.gx,
        gz: padPoleCoord.gz,
        dir: 0,
        label: 'Landing Pad Unload Power Pole',
      });
      reservePoleFootprint(reserved, padPoleCoord.gx, padPoleCoord.gz, stripPoleTool);
    }
  }

  // Route Space Science output belt from Landing Pad Unloading Bay -> Labs South Outer Belt
  if (hasAdjacentUnloadBay || unloadCandidateFits) {
    const labRouted = routeBeltToLabHead(
      engine,
      extractBeltStart,
      labTargetPort,
      1,
      'chemical_science_pack',
      'space_science_pack',
      'Route Space (White) Science from Cargo Landing Pad to Labs',
      reserved,
      spaceSoftAvoid
    );
    if (labRouted.ok) {
      launchActions.push(...labRouted.actions);
    }
    // Bridge Landing Pad power AFTER the Lab return belt is routed
    launchActions.push(
      ...bridgePoleToMainGrid(
        engine,
        powerNodes,
        padPoleCoord,
        stripPoleTool,
        reserved,
        poleBudget,
        'Landing Pad Power Bridge',
        spaceSoftAvoid
      )
    );
  }

  phases.push({
    id: 'space_surface_launchpad',
    title: 'Build 9x9 Rocket Silo, 8x8 Cargo Landing Pad & Unloading Bay',
    summary:
      'Construct the orbital launch complex and belt Space Science from the Unloading Bay into your Labs.',
    actions: launchActions,
  });

  // Phase 3: Configure Landing Pad Orbital Request + Launch Starter Pack + Build Orbital White Science Deck
  phases.push({
    id: 'space_orbital_launch',
    title: 'Launch Space Platform & Build Orbital White Science Station',
    summary:
      'Configure Cargo Landing Pad drop-pod requests, launch the Starter Pack to found your orbital Space Platform, and construct the zero-gravity White Science deck.',
    actions: [
      {
        kind: 'configure_landing_pad',
        label: 'Request Space Science Drop-Pods on Cargo Landing Pad',
        padCoord,
        requests: [{ itemId: 'space_science_pack', minCount: 200 }],
        thought:
          'Setting an orbital request on your Cargo Landing Pad tells orbiting Space Platforms to automatically drop-pod White Science packs down to the surface.',
      },
      {
        kind: 'launch_orbital_platform',
        label: 'Launch Space Platform Starter Pack & Assemble Orbital White Science Deck',
        siloCoord,
        padCoord,
        thought:
          'Space Science packs can only be crafted in zero gravity (gravity = 0). Launching a Starter Pack establishes your orbital Space Platform with 300% solar yield and conductive foundation tiles.',
      },
    ],
  });

  // Phase 4: Verify Space (White) Science arrives in Surface Labs
  phases.push({
    id: 'space_verify_labs',
    title: 'Verify Space (White) Science in Labs',
    summary: 'Confirm orbital drop-pods deliver White Science into your Cargo Landing Pad and surface Labs.',
    actions: [
      {
        kind: 'verify_science_labs',
        label: 'Verify Space (White) Science Delivery',
        stage: 'space',
        requiredPacks: ['space_science_pack'],
        labAnchors,
        thought:
          'Orbital drop-pods land in the Cargo Landing Pad, unload onto a belt, and feed Space Science directly into your Labs.',
      },
    ],
  });

  return {
    ok: true,
    plan: {
      stage: 'space_science_wing',
      phases,
      labAnchors,
      labStampBounds: null,
      labMilitaryPort: detectedLabs?.militaryPort ?? null,
      labBluePort: detectedLabs?.bluePort ?? null,
      labPurpleYellowPort: detectedLabs?.purpleYellowPort ?? null,
      powerNodes,
      targetRatesPerMin: { red: 30, green: 30, military: 15, blue: 15, purple: 9, yellow: 9, space: 15 },
    },
    blockedReason: null,
  };
}

// ---------------------------------------------------------------------------
// Stage 6B — Deterministic Orbital White Science Platform Builder (`space_platform_1`)
// ---------------------------------------------------------------------------

export interface OrbitalWhiteScienceBuildReport {
  ok: boolean;
  foundationsPlaced: number;
  solarPanelsPlaced: number;
  collectorsPlaced: number;
  crushersPlaced: number;
  furnacesPlaced: number;
  assemblersPlaced: number;
  insertersPlaced: number;
  reason?: string;
}

/**
 * Pure deterministic Stage 6B orbital station builder for `space_platform_1` (zero static imports of `feature-capytorio-space`).
 * Expands conductive `space_platform_foundation` cleanly around the `10x10` starter deck (`-5..4, -5..4`),
 * places 20x 300%-yield Solar Panels (`3.60 MW` total -> `100%` power satisfaction with zero electric poles needed),
 * 3x perimeter `asteroid_collector`s feeding a closed shared `fast_transport_belt` chunk loop past all 3x `crusher`s
 * (`metallic`, `carbonic`, `oxide`) so every collector feeds all 3 crushers under ambient asteroid drift,
 * 1x `electric_furnace` (`iron_ore -> iron_plate`), and 1x `assembling_machine_2` (`space_science_pack_orbital`)
 * direct-inserting straight into the `8x8` `space_platform_hub`!
 */
export function buildOrbitalWhiteSciencePlatform(
  platformEngine: CapytorioFactoryEngine,
  placeFoundationFn?: (gx: number, gz: number) => boolean
): OrbitalWhiteScienceBuildReport {
  let foundationsPlaced = 0;
  let solarPanelsPlaced = 0;
  let collectorsPlaced = 0;
  let crushersPlaced = 0;
  let furnacesPlaced = 0;
  let assemblersPlaced = 0;
  let insertersPlaced = 0;

  return withTutorialFreeBuild(platformEngine, () => {
    const placeTile = (gx: number, gz: number): boolean => {
      if (placeFoundationFn) {
        return placeFoundationFn(gx, gz);
      }
      return platformEngine.placeMachine('space_platform_foundation', gx, gz, 0).ok;
    };

    // Expand North solar wing (gz = -6..-8 row-by-row North from starter deck -5..4)
    for (let gz = -6; gz >= -8; gz--) {
      for (let gx = -5; gx <= 4; gx++) {
        if (placeTile(gx, gz)) foundationsPlaced++;
      }
    }
    // Expand South solar wing (gz = 5..7 row-by-row South)
    for (let gz = 5; gz <= 7; gz++) {
      for (let gx = -5; gx <= 4; gx++) {
        if (placeTile(gx, gz)) foundationsPlaced++;
      }
    }
    // Expand West solar wing (gx = -6..-8 col-by-col West across gz = -8..7)
    for (let gx = -6; gx >= -8; gx--) {
      for (let gz = -8; gz <= 7; gz++) {
        if (placeTile(gx, gz)) foundationsPlaced++;
      }
    }
    // Expand East production & solar hull (gx = 5..17 col-by-col East across gz = -8..7)
    for (let gx = 5; gx <= 17; gx++) {
      for (let gz = -8; gz <= 7; gz++) {
        if (placeTile(gx, gz)) foundationsPlaced++;
      }
    }

    // 20x 300%-yield orbital Solar Panels (3.60 MW total > ~2.78 MW peak demand -> 100% power satisfaction!)
    const solarCoords: GridCoord[] = [
      // West solar wing (gx = -8..-6)
      { gx: -8, gz: -8 },
      { gx: -8, gz: -5 },
      { gx: -8, gz: -2 },
      { gx: -8, gz: 1 },
      { gx: -8, gz: 4 },
      // North outer solar wing (gz = -8..-6)
      { gx: -4, gz: -8 },
      { gx: -1, gz: -8 },
      { gx: 2, gz: -8 },
      { gx: 5, gz: -8 },
      { gx: 8, gz: -8 },
      { gx: 11, gz: -8 },
      { gx: 14, gz: -8 },
      // North inner solar wing (gz = -5..-3, East of hub)
      { gx: 5, gz: -5 },
      { gx: 8, gz: -5 },
      { gx: 11, gz: -5 },
      { gx: 14, gz: -5 },
      // South solar wing (gz = 5..7)
      { gx: -4, gz: 5 },
      { gx: -1, gz: 5 },
      { gx: 2, gz: 5 },
      { gx: 5, gz: 5 },
    ];
    for (let i = 0; i < solarCoords.length; i++) {
      const c = solarCoords[i];
      if (platformEngine.placeMachine('solar_panel', c.gx, c.gz, 0).ok) {
        solarPanelsPlaced++;
      }
    }

    // 3x perimeter Asteroid Collectors along East edge (gx = 15..17)
    const collectorCoords: GridCoord[] = [
      { gx: 15, gz: -2 },
      { gx: 15, gz: 1 },
      { gx: 15, gz: 4 },
    ];
    for (let i = 0; i < collectorCoords.length; i++) {
      const c = collectorCoords[i];
      if (platformEngine.placeMachine('asteroid_collector', c.gx, c.gz, 0).ok) {
        collectorsPlaced++;
      }
    }

    // Closed shared chunk carousel (`gx = 12..13, gz = -2..6`) so every collector feeds all 3 crushers
    for (let gz = -2; gz <= 5; gz++) {
      platformEngine.placeMachine('fast_transport_belt', 12, gz, 2);
    }
    platformEngine.placeMachine('fast_transport_belt', 12, 6, 1);
    for (let gz = 6; gz >= -1; gz--) {
      platformEngine.placeMachine('fast_transport_belt', 13, gz, 0);
    }
    platformEngine.placeMachine('fast_transport_belt', 13, -2, 3);

    // 3x Crushers (2x3 each at gx = 9..10) pulling matching chunks off gx = 12 belt
    const crusherSpecs: Array<{
      gx: number;
      gz: number;
      recipeId: 'metallic_asteroid_crushing' | 'carbonic_asteroid_crushing' | 'oxide_asteroid_crushing';
    }> = [
      { gx: 9, gz: -2, recipeId: 'metallic_asteroid_crushing' },
      { gx: 9, gz: 1, recipeId: 'carbonic_asteroid_crushing' },
      { gx: 9, gz: 4, recipeId: 'oxide_asteroid_crushing' },
    ];
    for (let i = 0; i < crusherSpecs.length; i++) {
      const s = crusherSpecs[i];
      if (platformEngine.placeMachine('crusher', s.gx, s.gz, 0, s.recipeId).ok) {
        crushersPlaced++;
      }
    }

    if (platformEngine.placeMachine('electric_furnace', 5, -2, 0).ok) {
      furnacesPlaced++;
    }

    if (platformEngine.placeMachine('assembling_machine_2', 5, 2, 0, 'space_science_pack_orbital').ok) {
      assemblersPlaced++;
    }

    const inserterSpecs: Array<{ gx: number; gz: number; dir: CapytorioDirection }> = [
      // Collector (gx = 15) -> shared chunk belt return column (gx = 13)
      { gx: 14, gz: -1, dir: 3 },
      { gx: 14, gz: 2, dir: 3 },
      { gx: 14, gz: 5, dir: 3 },
      // Shared chunk belt feed column (gx = 12) -> Crushers (gx = 9..10)
      { gx: 11, gz: -1, dir: 3 },
      { gx: 11, gz: 2, dir: 3 },
      { gx: 11, gz: 5, dir: 3 },
      // Crushers -> Furnace / Space Science Assembler -> Space Platform Hub
      { gx: 8, gz: -1, dir: 3 },
      { gx: 6, gz: 1, dir: 2 },
      { gx: 8, gz: 2, dir: 3 },
      { gx: 8, gz: 4, dir: 3 },
      { gx: 4, gz: 3, dir: 3 },
    ];
    for (let i = 0; i < inserterSpecs.length; i++) {
      const ins = inserterSpecs[i];
      if (platformEngine.placeMachine('fast_inserter', ins.gx, ins.gz, ins.dir).ok) {
        insertersPlaced++;
      }
    }

    // Wire Factorio 2.0 green-wire whole-belt sushi-carousel caps (< 12 per chunk type) onto the
    // 3 collector unload inserters so the 18-tile shared chunk loop can never jam when one chunk type overflows.
    const carouselSensor = platformEngine.getMachineAt(13, 2);
    if (carouselSensor) {
      platformEngine.setMachineCircuitConfigAt(carouselSensor.gx, carouselSensor.gz, {
        circuitBehavior: {
          readContents: true,
          beltReadMode: 'whole_belt',
        },
      });
      const collectorCapSpecs: ReadonlyArray<{
        gx: number;
        gz: number;
        signal: 'metallic_asteroid_chunk' | 'carbonic_asteroid_chunk' | 'oxide_asteroid_chunk';
      }> = [
        { gx: 14, gz: -1, signal: 'metallic_asteroid_chunk' },
        { gx: 14, gz: 2, signal: 'carbonic_asteroid_chunk' },
        { gx: 14, gz: 5, signal: 'oxide_asteroid_chunk' },
      ];
      for (let i = 0; i < collectorCapSpecs.length; i++) {
        const cap = collectorCapSpecs[i];
        platformEngine.connectCircuitWireAt(
          carouselSensor.gx,
          carouselSensor.gz,
          cap.gx,
          cap.gz,
          'green'
        );
        platformEngine.setMachineCircuitConfigAt(cap.gx, cap.gz, {
          circuitBehavior: {
            enableDisable: true,
            condition: {
              leftSignal: cap.signal,
              comparator: '<',
              rightConstant: 12,
            },
          },
        });
      }
    }

    return {
      ok:
        solarPanelsPlaced >= 15 &&
        collectorsPlaced === 3 &&
        crushersPlaced === 3 &&
        furnacesPlaced === 1 &&
        assemblersPlaced === 1,
      foundationsPlaced,
      solarPanelsPlaced,
      collectorsPlaced,
      crushersPlaced,
      furnacesPlaced,
      assemblersPlaced,
      insertersPlaced,
    };
  });
}
