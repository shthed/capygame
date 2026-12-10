import { profCount } from '../../engine/gpu/ProfilerHooks';
import {
  CAPYTORIO_LANDING_PAD_ELECTRIC_HUB_SPEC,
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  CAPYTORIO_LANDING_PAD_POWER_MW,
  doesCapytorioMachineRequireElectricPower,
  getCapytorioAccumulatorCapacityMj,
  getCapytorioAccumulatorMaxFlowMw,
  getCapytorioElectricPoleSpec,
  getCapytorioFootprint,
  getCapytorioMachineBasePowerDemandMw,
  getCapytorioMachinePowerSupplyMw,
  isCapytorioElectricPoleVariant,
  type CapytorioDirection,
  type CapytorioMachineType,
} from '../core/CapytorioData';
import {
  createElectricTelemetryScratch,
  resetElectricTelemetryScratch,
  type ElectricTelemetryScratch,
} from './CapytorioStatsHistory';

export const CAPYTORIO_LANDING_PAD_NODE_ID = -1;
const MAX_AUTO_WIRES_PER_POLE = 5;

export interface ElectricMachineRef {
  id: number;
  type: CapytorioMachineType;
  variantItemId?: string;
  tierMult?: number;
  quality?: string;
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  fuelTimer: number;
  powerNetworkId?: number;
  powerSatisfaction01?: number;
  accumulatorEnergyMj?: number;
  powerSwitchClosed?: boolean;
  circuitEnabled?: boolean;
}

export interface ElectricPoleNode {
  /** Machine ID (`>= 0`) or `CAPYTORIO_LANDING_PAD_NODE_ID` (`-1`) for the UFO Landing Pad hub. */
  nodeId: number;
  variantId: string;
  gx: number;
  gz: number;
  width: number;
  height: number;
  /** Center X in tile-grid coordinates. */
  cx: number;
  /** Center Z in tile-grid coordinates. */
  cz: number;
  supplyAreaDistance: number;
  maxWireDistance: number;
  wireAnchorY: number;
  /** Inclusive tile-grid coverage bounds. */
  minSupplyGx: number;
  maxSupplyGx: number;
  minSupplyGz: number;
  maxSupplyGz: number;
  networkId: number;
  isPowerSwitch?: boolean;
  powerSwitchClosed?: boolean;
}

export interface ElectricWireEdge {
  nodeAId: number;
  nodeBId: number;
  ax: number;
  az: number;
  ay: number;
  bx: number;
  bz: number;
  by: number;
  networkId: number;
}

export interface ElectricNetworkEntityBreakdown {
  variantId: string;
  count: number;
  mw: number;
  maxMw: number;
}

export interface ElectricNetworkRuntime {
  networkId: number;
  hasLandingPad: boolean;
  poleCount: number;
  connectedMachineCount: number;
  satisfaction01: number;
  /** Active supplied power (MW) after throttling generators to demand + accumulator charging. */
  totalSupplyMw: number;
  /** Maximum available generation capacity (MW) right now (including solar daylight & landing pad). */
  maxCapacityMw: number;
  /** Total machine power demand (MW) on this network. */
  totalDemandMw: number;
  landingPadSupplyMw: number;
  solarMaxMw: number;
  solarActualMw: number;
  generatorMaxMw: number;
  generatorActualMw: number;
  accumulatorCount: number;
  accumulatorChargeMj: number;
  accumulatorCapacityMj: number;
  /** Positive when discharging into the grid, negative when charging from surplus. */
  accumulatorFlowMw: number;
  solarOutput01: number;
  secondaryLoadRatio: number;
  /** Internal scratch lists (reused across ticks for zero allocations). */
  readonly machines: ElectricMachineRef[];
  readonly machineBaseDemandMw: number[];
  readonly machineConsCat: number[];
  readonly solarMachines: ElectricMachineRef[];
  readonly generatorMachines: ElectricMachineRef[];
  readonly accumulatorMachines: ElectricMachineRef[];
}

export interface ElectricNetworkInfoSnapshot {
  networkId: number;
  hasLandingPad: boolean;
  poleCount: number;
  connectedMachineCount: number;
  satisfaction01: number;
  totalSupplyMw: number;
  maxCapacityMw: number;
  totalDemandMw: number;
  landingPadSupplyMw: number;
  solarMaxMw: number;
  solarActualMw: number;
  generatorMaxMw: number;
  generatorActualMw: number;
  accumulatorCount: number;
  accumulatorChargeMj: number;
  accumulatorCapacityMj: number;
  accumulatorFlowMw: number;
  solarOutput01: number;
  producers: ElectricNetworkEntityBreakdown[];
  consumers: ElectricNetworkEntityBreakdown[];
}

export interface PoleSupplyBounds {
  minGx: number;
  maxGx: number;
  minGz: number;
  maxGz: number;
  cx: number;
  cz: number;
}

/**
 * Computes exact Factorio 2.1.26 inclusive tile bounds covered by a pole or hub.
 * - small_electric_pole (1x1, r=2.5) -> 5x5 tiles
 * - medium_electric_pole (1x1, r=3.5) -> 7x7 tiles
 * - big_electric_pole (2x2, r=2.0) -> 4x4 tiles
 * - substation (2x2, r=9.0) -> 18x18 tiles
 * - landing_pad (3x3, r=9.5) -> 19x19 tiles centered symmetrically on (0, 0)
 */
export function computePoleSupplyBounds(
  gx: number,
  gz: number,
  width: number,
  height: number,
  supplyAreaDistance: number,
  out: PoleSupplyBounds
): PoleSupplyBounds {
  const cx = gx + (width - 1) * 0.5;
  const cz = gz + (height - 1) * 0.5;
  out.cx = cx;
  out.cz = cz;
  out.minGx = Math.ceil(cx - supplyAreaDistance + 0.0001);
  out.maxGx = Math.floor(cx + supplyAreaDistance - 0.0001);
  out.minGz = Math.ceil(cz - supplyAreaDistance + 0.0001);
  out.maxGz = Math.floor(cz + supplyAreaDistance - 0.0001);
  return out;
}

export function doesFootprintOverlapSupplyBounds(
  gx: number,
  gz: number,
  width: number,
  height: number,
  minSupplyGx: number,
  maxSupplyGx: number,
  minSupplyGz: number,
  maxSupplyGz: number
): boolean {
  return (
    gx <= maxSupplyGx &&
    gx + width - 1 >= minSupplyGx &&
    gz <= maxSupplyGz &&
    gz + height - 1 >= minSupplyGz
  );
}

const _boundsScratch: PoleSupplyBounds = {
  minGx: 0,
  maxGx: 0,
  minGz: 0,
  maxGz: 0,
  cx: 0,
  cz: 0,
};

interface WireCandidate {
  idx: number;
  distSq: number;
}

/**
 * Connected electrical pole graph & per-network power solver for Capytorio.
 * Rebuilds graph topology lazily only when poles or machines change (`markDirty()`),
 * and runs zero-allocation power stepping every simulation tick.
 */
export class CapytorioElectricNetwork {
  public revision: number = 1;
  private dirty: boolean = true;

  public readonly nodes: ElectricPoleNode[] = [];
  public readonly wires: ElectricWireEdge[] = [];
  public readonly networks: ElectricNetworkRuntime[] = [];
  private readonly nodeById = new Map<number, ElectricPoleNode>();
  private readonly networkById = new Map<number, ElectricNetworkRuntime>();
  private readonly runtimePool: ElectricNetworkRuntime[] = [];
  private readonly ufParent: number[] = [];
  private readonly wireAdj: number[][] = [];
  private readonly candidatesScratch: WireCandidate[] = [];
  private readonly machineNetworkCandidatesScratch: number[] = [];

  /** Global aggregate metrics for HUD/telemetry summary (derived from Landing Pad / active networks). */
  public summarySupplyMw: number = CAPYTORIO_LANDING_PAD_POWER_MW;
  public summaryMaxCapacityMw: number = CAPYTORIO_LANDING_PAD_POWER_MW;
  public summaryDemandMw: number = 0;
  public summarySatisfaction01: number = 1.0;
  public unpoweredMachineCount: number = 0;
  public lastSolarOutput01: number = 1.0;
  private readonly telemetryScratch: ElectricTelemetryScratch = createElectricTelemetryScratch();

  public getLastTelemetryScratch(): ElectricTelemetryScratch {
    return this.telemetryScratch;
  }

  public markDirty(): void {
    this.dirty = true;
  }

  public isDirty(): boolean {
    return this.dirty;
  }

  private ufFind(i: number): number {
    let root = i;
    while (this.ufParent[root] !== root) {
      root = this.ufParent[root];
    }
    let cur = i;
    while (this.ufParent[cur] !== root) {
      const next = this.ufParent[cur];
      this.ufParent[cur] = root;
      cur = next;
    }
    return root;
  }

  private ufUnion(a: number, b: number): void {
    const ra = this.ufFind(a);
    const rb = this.ufFind(b);
    if (ra !== rb) {
      if (ra < rb) {
        this.ufParent[rb] = ra;
      } else {
        this.ufParent[ra] = rb;
      }
    }
  }

  private acquireRuntime(networkId: number): ElectricNetworkRuntime {
    let rt = this.runtimePool.pop();
    if (!rt) {
      rt = {
        networkId,
        hasLandingPad: false,
        poleCount: 0,
        connectedMachineCount: 0,
        satisfaction01: 1,
        totalSupplyMw: 0,
        maxCapacityMw: 0,
        totalDemandMw: 0,
        landingPadSupplyMw: 0,
        solarMaxMw: 0,
        solarActualMw: 0,
        generatorMaxMw: 0,
        generatorActualMw: 0,
        accumulatorCount: 0,
        accumulatorChargeMj: 0,
        accumulatorCapacityMj: 0,
        accumulatorFlowMw: 0,
        solarOutput01: 1,
        secondaryLoadRatio: 0,
        machines: [],
        machineBaseDemandMw: [],
        machineConsCat: [],
        solarMachines: [],
        generatorMachines: [],
        accumulatorMachines: [],
      };
    } else {
      rt.networkId = networkId;
      rt.hasLandingPad = false;
      rt.poleCount = 0;
      rt.connectedMachineCount = 0;
      rt.satisfaction01 = 1;
      rt.totalSupplyMw = 0;
      rt.maxCapacityMw = 0;
      rt.totalDemandMw = 0;
      rt.landingPadSupplyMw = 0;
      rt.solarMaxMw = 0;
      rt.solarActualMw = 0;
      rt.generatorMaxMw = 0;
      rt.generatorActualMw = 0;
      rt.accumulatorCount = 0;
      rt.accumulatorChargeMj = 0;
      rt.accumulatorCapacityMj = 0;
      rt.accumulatorFlowMw = 0;
      rt.secondaryLoadRatio = 0;
      rt.solarOutput01 = 1;
      rt.machines.length = 0;
      rt.machineBaseDemandMw.length = 0;
      rt.machineConsCat.length = 0;
      rt.solarMachines.length = 0;
      rt.generatorMachines.length = 0;
      rt.accumulatorMachines.length = 0;
    }
    return rt;
  }

  /**
   * Rebuilds electric pole nodes, copper wire edges, connected components, and machine coverage
   * whenever poles or machines are added/removed. Honors explicit blueprint/manual copper wires
   * (e.g., Factorio 2.0 connector 5/6 on Power switches) while keeping spatial auto-reach fallback.
   */
  public rebuild(
    machines: readonly ElectricMachineRef[],
    explicitCopperWires?: ReadonlyArray<{
      machineIdA: number;
      machineIdB: number;
      connectorA?: number;
      connectorB?: number;
    }>
  ): void {
    profCount('electric_rebuilds');
    this.dirty = false;
    this.revision++;

    // Recycle runtime objects
    for (let i = 0; i < this.networks.length; i++) {
      this.runtimePool.push(this.networks[i]);
    }
    this.networks.length = 0;
    this.networkById.clear();
    this.nodes.length = 0;
    this.nodeById.clear();
    this.wires.length = 0;

    // 1. Add UFO Landing Pad built-in Substation hub at (0, 0) (3x3 footprint: -1..+1, centered on 0, 0)
    const hubSpec = CAPYTORIO_LANDING_PAD_ELECTRIC_HUB_SPEC;
    computePoleSupplyBounds(
      CAPYTORIO_LANDING_PAD_GX - 1,
      CAPYTORIO_LANDING_PAD_GZ - 1,
      3,
      3,
      hubSpec.supplyAreaDistance + 0.5, // Symmetric 19x19 [-9..+9] around (0, 0)
      _boundsScratch
    );
    const hubNode: ElectricPoleNode = {
      nodeId: CAPYTORIO_LANDING_PAD_NODE_ID,
      variantId: hubSpec.variantId,
      gx: CAPYTORIO_LANDING_PAD_GX - 1,
      gz: CAPYTORIO_LANDING_PAD_GZ - 1,
      width: 3,
      height: 3,
      cx: CAPYTORIO_LANDING_PAD_GX,
      cz: CAPYTORIO_LANDING_PAD_GZ,
      supplyAreaDistance: hubSpec.supplyAreaDistance,
      maxWireDistance: hubSpec.maxWireDistance,
      wireAnchorY: hubSpec.wireAnchorY,
      minSupplyGx: _boundsScratch.minGx,
      maxSupplyGx: _boundsScratch.maxGx,
      minSupplyGz: _boundsScratch.minGz,
      maxSupplyGz: _boundsScratch.maxGz,
      networkId: 1,
    };
    this.nodes.push(hubNode);
    this.nodeById.set(hubNode.nodeId, hubNode);

    // 2. Collect all placed electric poles, substations, and 2x2 Power switch breakers
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      const isPowerSwitch = m.variantItemId === 'power_switch';
      if (!isPowerSwitch && !isCapytorioElectricPoleVariant(m.variantItemId)) continue;
      if (isPowerSwitch) {
        const fp = getCapytorioFootprint(m.type, m.variantItemId, m.dir);
        const cx = m.gx + fp.width * 0.5;
        const cz = m.gz + fp.height * 0.5;
        const node: ElectricPoleNode = {
          nodeId: m.id,
          variantId: 'power_switch',
          gx: m.gx,
          gz: m.gz,
          width: fp.width,
          height: fp.height,
          cx,
          cz,
          supplyAreaDistance: 0,
          maxWireDistance: 9.0,
          wireAnchorY: 1.55,
          minSupplyGx: m.gx,
          maxSupplyGx: m.gx - 1,
          minSupplyGz: m.gz,
          maxSupplyGz: m.gz - 1,
          networkId: 0,
          isPowerSwitch: true,
          powerSwitchClosed: m.powerSwitchClosed !== false && m.circuitEnabled !== false,
        };
        this.nodes.push(node);
        this.nodeById.set(node.nodeId, node);
        continue;
      }
      const spec = getCapytorioElectricPoleSpec(m.variantItemId);
      if (!spec) continue;
      const fp = getCapytorioFootprint(m.type, m.variantItemId, m.dir);
      const qLevel =
        m.quality === 'legendary'
          ? 5
          : m.quality === 'epic'
            ? 3
            : m.quality === 'rare'
              ? 2
              : m.quality === 'uncommon'
                ? 1
                : 0;
      const supplyDist = spec.supplyAreaDistance + qLevel;
      const wireDist = spec.maxWireDistance + qLevel * 2;
      computePoleSupplyBounds(m.gx, m.gz, fp.width, fp.height, supplyDist, _boundsScratch);
      const node: ElectricPoleNode = {
        nodeId: m.id,
        variantId: spec.variantId,
        gx: m.gx,
        gz: m.gz,
        width: fp.width,
        height: fp.height,
        cx: _boundsScratch.cx,
        cz: _boundsScratch.cz,
        supplyAreaDistance: supplyDist,
        maxWireDistance: wireDist,
        wireAnchorY: spec.wireAnchorY,
        minSupplyGx: _boundsScratch.minGx,
        maxSupplyGx: _boundsScratch.maxGx,
        minSupplyGz: _boundsScratch.minGz,
        maxSupplyGz: _boundsScratch.maxGz,
        networkId: 0,
      };
      this.nodes.push(node);
      this.nodeById.set(node.nodeId, node);
    }

    const n = this.nodes.length;
    this.ufParent.length = n;
    this.wireAdj.length = n;
    const nodeIdxById = new Map<number, number>();
    for (let i = 0; i < n; i++) {
      this.ufParent[i] = i;
      nodeIdxById.set(this.nodes[i].nodeId, i);
      if (!this.wireAdj[i]) {
        this.wireAdj[i] = [];
      } else {
        this.wireAdj[i].length = 0;
      }
    }

    // 2b. Apply explicit Factorio 2.0 copper wires (connector 5/6 on poles and power switches)
    const explicitSwitchNodes = new Set<number>();
    if (explicitCopperWires && explicitCopperWires.length > 0) {
      for (let w = 0; w < explicitCopperWires.length; w++) {
        const link = explicitCopperWires[w];
        const idxA = nodeIdxById.get(link.machineIdA);
        const idxB = nodeIdxById.get(link.machineIdB);
        if (idxA === undefined || idxB === undefined || idxA === idxB) continue;
        const a = this.nodes[idxA];
        const b = this.nodes[idxB];
        if (a.isPowerSwitch) explicitSwitchNodes.add(idxA);
        if (b.isPowerSwitch) explicitSwitchNodes.add(idxB);
        const adjA = this.wireAdj[idxA];
        const adjB = this.wireAdj[idxB];
        if (adjA.includes(idxB)) continue;
        adjA.push(idxB);
        adjB.push(idxA);
        const edgeConductive =
          (!a.isPowerSwitch || a.powerSwitchClosed !== false) &&
          (!b.isPowerSwitch || b.powerSwitchClosed !== false);
        if (edgeConductive) {
          this.ufUnion(idxA, idxB);
        }
        this.wires.push({
          nodeAId: a.nodeId,
          nodeBId: b.nodeId,
          ax: a.cx,
          az: a.cz,
          ay: a.wireAnchorY,
          bx: b.cx,
          bz: b.cz,
          by: b.wireAnchorY,
          networkId: 0,
        });
      }
    }

    // 3. Build clean Factorio-style copper wire edges (closest up to 5 wires, Gabriel triangle pruning)
    for (let i = 0; i < n; i++) {
      const a = this.nodes[i];
      if (a.isPowerSwitch && explicitSwitchNodes.has(i)) continue;
      this.candidatesScratch.length = 0;
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const b = this.nodes[j];
        if (b.isPowerSwitch && explicitSwitchNodes.has(j)) continue;
        const maxReach =
          a.nodeId === CAPYTORIO_LANDING_PAD_NODE_ID
            ? a.maxWireDistance
            : b.nodeId === CAPYTORIO_LANDING_PAD_NODE_ID
              ? b.maxWireDistance
              : Math.min(a.maxWireDistance, b.maxWireDistance);
        const dx = a.cx - b.cx;
        const dz = a.cz - b.cz;
        const distSq = dx * dx + dz * dz;
        if (distSq <= maxReach * maxReach + 1e-6) {
          this.candidatesScratch.push({ idx: j, distSq });
        }
      }
      if (this.candidatesScratch.length === 0) continue;
      this.candidatesScratch.sort((p, q) => p.distSq - q.distSq);

      for (let k = 0; k < this.candidatesScratch.length; k++) {
        const cand = this.candidatesScratch[k];
        const j = cand.idx;
        if (j < i) continue; // Undirected edge added once from lower index
        const b = this.nodes[j];
        const adjA = this.wireAdj[i];
        const adjB = this.wireAdj[j];
        if (adjA.includes(j)) continue;
        const edgeConductive =
          (!a.isPowerSwitch || a.powerSwitchClosed !== false) &&
          (!b.isPowerSwitch || b.powerSwitchClosed !== false);
        // Allow connecting if at least one side hasn't hit the soft 5-wire cap, OR if they're not yet in the same component
        const sameComp = this.ufFind(i) === this.ufFind(j);
        if (sameComp && (adjA.length >= MAX_AUTO_WIRES_PER_POLE || adjB.length >= MAX_AUTO_WIRES_PER_POLE)) {
          continue;
        }
        // Skip redundant diagonal chord if an already-connected intermediate node lies strictly closer to both endpoints
        if (sameComp) {
          let redundant = false;
          for (let m = 0; m < adjA.length; m++) {
            const midIdx = adjA[m];
            const mid = this.nodes[midIdx];
            if (mid.isPowerSwitch && !mid.powerSwitchClosed) continue;
            const dAM = (a.cx - mid.cx) * (a.cx - mid.cx) + (a.cz - mid.cz) * (a.cz - mid.cz);
            const dBM = (b.cx - mid.cx) * (b.cx - mid.cx) + (b.cz - mid.cz) * (b.cz - mid.cz);
            if (dAM < cand.distSq - 0.05 && dBM < cand.distSq - 0.05 && adjB.includes(midIdx)) {
              redundant = true;
              break;
            }
          }
          if (redundant) continue;
        }

        adjA.push(j);
        adjB.push(i);
        if (edgeConductive) {
          this.ufUnion(i, j);
        }
        this.wires.push({
          nodeAId: a.nodeId,
          nodeBId: b.nodeId,
          ax: a.cx,
          az: a.cz,
          ay: a.wireAnchorY,
          bx: b.cx,
          bz: b.cz,
          by: b.wireAnchorY,
          networkId: 0,
        });
      }
    }

    // 4. Assign compact 1-based networkIds (Landing Pad component is always networkId = 1)
    const rootToNetId = new Map<number, number>();
    let nextNetId = 1;
    const hubRoot = this.ufFind(0);
    rootToNetId.set(hubRoot, nextNetId++);

    for (let i = 0; i < n; i++) {
      const root = this.ufFind(i);
      let netId = rootToNetId.get(root);
      if (netId === undefined) {
        netId = nextNetId++;
        rootToNetId.set(root, netId);
      }
      const node = this.nodes[i];
      node.networkId = netId;
      let rt = this.networkById.get(netId);
      if (!rt) {
        rt = this.acquireRuntime(netId);
        this.networks.push(rt);
        this.networkById.set(netId, rt);
      }
      if (node.nodeId === CAPYTORIO_LANDING_PAD_NODE_ID) {
        rt.hasLandingPad = true;
      } else if (!node.isPowerSwitch) {
        rt.poleCount++;
      }
    }

    for (let w = 0; w < this.wires.length; w++) {
      const edge = this.wires[w];
      const nodeA = this.nodeById.get(edge.nodeAId);
      edge.networkId = nodeA ? nodeA.networkId : 1;
    }

    // 5. Assign every machine (consumers, generators, solar, accumulators, poles, switches) to its covering network
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      if (isCapytorioElectricPoleVariant(m.variantItemId) || m.variantItemId === 'power_switch') {
        const poleNode = this.nodeById.get(m.id);
        m.powerNetworkId = poleNode ? poleNode.networkId : 0;
        m.powerSatisfaction01 = 1;
        continue;
      }

      const needsPower = doesCapytorioMachineRequireElectricPower(m);
      const isGen = m.type === 'generator';
      if (!needsPower && !isGen) {
        m.powerNetworkId = 0;
        m.powerSatisfaction01 = 1;
        continue;
      }

      const fp = getCapytorioFootprint(m.type, m.variantItemId, m.dir);
      this.machineNetworkCandidatesScratch.length = 0;
      for (let p = 0; p < n; p++) {
        const node = this.nodes[p];
        if (node.supplyAreaDistance <= 0) continue;
        if (
          doesFootprintOverlapSupplyBounds(
            m.gx,
            m.gz,
            fp.width,
            fp.height,
            node.minSupplyGx,
            node.maxSupplyGx,
            node.minSupplyGz,
            node.maxSupplyGz
          )
        ) {
          if (!this.machineNetworkCandidatesScratch.includes(node.networkId)) {
            this.machineNetworkCandidatesScratch.push(node.networkId);
          }
        }
      }

      if (this.machineNetworkCandidatesScratch.length === 0) {
        m.powerNetworkId = 0;
        m.powerSatisfaction01 = needsPower ? 0 : 1;
        continue;
      }

      // Prefer the Landing Pad network (1) if covered by multiple networks, otherwise lowest networkId
      let chosenNetId = this.machineNetworkCandidatesScratch[0];
      for (let c = 1; c < this.machineNetworkCandidatesScratch.length; c++) {
        if (this.machineNetworkCandidatesScratch[c] < chosenNetId) {
          chosenNetId = this.machineNetworkCandidatesScratch[c];
        }
      }
      m.powerNetworkId = chosenNetId;
      const rt = this.networkById.get(chosenNetId);
      if (!rt) continue;

      if (isGen) {
        if (m.variantItemId === 'solar_panel') {
          rt.solarMachines.push(m);
        } else if (m.variantItemId === 'accumulator') {
          if (!Number.isFinite(m.accumulatorEnergyMj)) {
            m.accumulatorEnergyMj = 0;
          }
          rt.accumulatorMachines.push(m);
        } else if (
          m.variantItemId !== 'fusion_reactor' &&
          m.variantItemId !== 'nuclear_reactor' &&
          m.variantItemId !== 'heating_tower' &&
          m.variantItemId !== 'heat_exchanger' &&
          m.variantItemId !== 'boiler'
        ) {
          rt.generatorMachines.push(m);
        }
      }
      if (needsPower) {
        rt.machines.push(m);
        rt.machineBaseDemandMw.push(getCapytorioMachineBasePowerDemandMw(m));
        const cat =
          m.type === 'drill' || m.variantItemId === 'pumpjack'
            ? 0
            : m.type === 'assembler' || m.type === 'furnace'
              ? 1
              : m.variantItemId === 'beacon'
                ? 2
                : m.variantItemId === 'beeport'
                  ? 3
                  : m.variantItemId === 'laser_turret' || m.variantItemId === 'tesla_turret'
                    ? 4
                    : 5;
        rt.machineConsCat.push(cat);
      }
      rt.connectedMachineCount++;
    }
  }

  /**
   * Steps all electric networks using Factorio's 3-tier priority order:
   * 1. Solar panels (scaled by live 7-minute day/night `solarOutput01`)
   * 2. Steam / UFO / Nuclear generators (throttled to remaining demand)
   * 3. Accumulators (5 MJ capacity, 300 kW max discharge on deficit / charge on surplus)
   */
  public step(
    dt: number,
    machines: readonly ElectricMachineRef[],
    genBonus: number = 1.0,
    solarOutput01: number = 1.0,
    machineDemandMultFn?: (m: ElectricMachineRef) => number,
    ufoDockedOnLandingPad: boolean = true,
    explicitCopperWires?: ReadonlyArray<{
      machineIdA: number;
      machineIdB: number;
      connectorA?: number;
      connectorB?: number;
    }>
  ): void {
    if (this.dirty) {
      this.rebuild(machines, explicitCopperWires);
    }
    const safeSolar = Number.isFinite(solarOutput01) ? Math.max(0, Math.min(10, solarOutput01)) : 1;
    this.lastSolarOutput01 = safeSolar;
    const safeDt = Math.max(0, Math.min(0.5, dt));

    let globalSupply = 0;
    let globalMaxCap = 0;
    let globalDemand = 0;
    let globalSatisfiedDemand = 0;
    const telem = this.telemetryScratch;
    resetElectricTelemetryScratch(telem);
    const prodCats = telem.producerMw;
    const consCats = telem.consumerMw;

    for (let nIdx = 0; nIdx < this.networks.length; nIdx++) {
      const rt = this.networks[nIdx];
      rt.solarOutput01 = safeSolar;

      // 1. Sum consumer demand & category breakdown on this network in a single pass
      let demandMw = 0;
      let netCat0 = 0;
      let netCat1 = 0;
      let netCat2 = 0;
      let netCat3 = 0;
      let netCat4 = 0;
      let netCat5 = 0;
      const rtMachines = rt.machines;
      const rtBaseDemand = rt.machineBaseDemandMw;
      const rtConsCat = rt.machineConsCat;
      for (let i = 0; i < rtMachines.length; i++) {
        const m = rtMachines[i];
        const baseMw = rtBaseDemand[i];
        if (baseMw <= 0) continue;
        const mult = machineDemandMultFn ? machineDemandMultFn(m) : 1.0;
        const mDemand = baseMw * mult;
        demandMw += mDemand;
        const cat = rtConsCat[i];
        if (cat === 0) netCat0 += mDemand;
        else if (cat === 1) netCat1 += mDemand;
        else if (cat === 2) netCat2 += mDemand;
        else if (cat === 3) netCat3 += mDemand;
        else if (cat === 4) netCat4 += mDemand;
        else netCat5 += mDemand;
      }
      rt.totalDemandMw = demandMw;

      // 2. Sum Tier 1 (Solar) max generation
      let solarMaxMw = 0;
      for (let i = 0; i < rt.solarMachines.length; i++) {
        solarMaxMw += getCapytorioMachinePowerSupplyMw(rt.solarMachines[i], genBonus, safeSolar);
      }
      rt.solarMaxMw = solarMaxMw;

      // 3. Sum Tier 2 (UFO Landing Pad when UFO is docked + Steam/Nuclear generators) max generation
      const padMaxMw = rt.hasLandingPad && ufoDockedOnLandingPad ? CAPYTORIO_LANDING_PAD_POWER_MW : 0;
      let genMaxMw = 0;
      let genSteamEngineCap = 0;
      let genSteamTurbineCap = 0;
      let genFusionCap = 0;
      for (let i = 0; i < rt.generatorMachines.length; i++) {
        const gm = rt.generatorMachines[i];
        const gMw = getCapytorioMachinePowerSupplyMw(gm, genBonus, safeSolar);
        genMaxMw += gMw;
        if (gm.variantItemId === 'steam_turbine') {
          genSteamTurbineCap += gMw;
        } else if (gm.variantItemId === 'fusion_generator') {
          genFusionCap += gMw;
        } else {
          genSteamEngineCap += gMw;
        }
      }
      rt.landingPadSupplyMw = padMaxMw;
      rt.generatorMaxMw = genMaxMw;

      // 4. Sum Tier 3 (Accumulators) capacity, stored energy, and max discharge/charge rate (quality-scaled)
      const accCount = rt.accumulatorMachines.length;
      rt.accumulatorCount = accCount;
      let totalAccCapMj = 0;
      let totalAccEnergyMj = 0;
      let accMaxDischargeMw = 0;
      let accMaxChargeMw = 0;
      for (let i = 0; i < accCount; i++) {
        const acc = rt.accumulatorMachines[i];
        const accCapMj = getCapytorioAccumulatorCapacityMj(acc.quality);
        const accMaxFlowMw = getCapytorioAccumulatorMaxFlowMw(acc.quality);
        totalAccCapMj += accCapMj;
        const e = Math.max(0, Math.min(accCapMj, acc.accumulatorEnergyMj ?? 0));
        acc.accumulatorEnergyMj = e;
        totalAccEnergyMj += e;
        if (safeDt > 0) {
          accMaxDischargeMw += Math.min(accMaxFlowMw, e / safeDt);
          accMaxChargeMw += Math.min(accMaxFlowMw, (accCapMj - e) / safeDt);
        } else {
          if (e > 0) accMaxDischargeMw += accMaxFlowMw;
          if (e < accCapMj) accMaxChargeMw += accMaxFlowMw;
        }
      }
      rt.accumulatorCapacityMj = totalAccCapMj;

      const primaryAndSecondaryMaxMw = solarMaxMw + padMaxMw + genMaxMw;
      const totalAvailableMw = primaryAndSecondaryMaxMw + accMaxDischargeMw;
      rt.maxCapacityMw = totalAvailableMw;

      // 5. Solve dispatch in Factorio priority: Solar -> Steam/UFO -> Accumulator discharge, then charge Accumulators from surplus
      let remainingDemand = demandMw;
      const solarUsedForLoad = Math.min(solarMaxMw, remainingDemand);
      remainingDemand -= solarUsedForLoad;

      const secondaryUsedForLoad = Math.min(padMaxMw + genMaxMw, remainingDemand);
      remainingDemand -= secondaryUsedForLoad;

      let accFlowMw = 0; // >0 discharging, <0 charging
      if (remainingDemand > 1e-6 && accMaxDischargeMw > 0) {
        const dischargeMw = Math.min(accMaxDischargeMw, remainingDemand);
        accFlowMw = dischargeMw;
        remainingDemand -= dischargeMw;
        if (safeDt > 0 && accCount > 0) {
          const ratio = dischargeMw / accMaxDischargeMw;
          totalAccEnergyMj = 0;
          for (let i = 0; i < accCount; i++) {
            const acc = rt.accumulatorMachines[i];
            const accMaxFlowMw = getCapytorioAccumulatorMaxFlowMw(acc.quality);
            const e = acc.accumulatorEnergyMj ?? 0;
            const maxOut = Math.min(accMaxFlowMw, e / safeDt);
            const nextE = Math.max(0, e - maxOut * ratio * safeDt);
            acc.accumulatorEnergyMj = nextE;
            totalAccEnergyMj += nextE;
          }
        }
      } else if (remainingDemand <= 1e-6 && accMaxChargeMw > 0) {
        const surplusMw = primaryAndSecondaryMaxMw - (solarUsedForLoad + secondaryUsedForLoad);
        if (surplusMw > 1e-6) {
          const chargeMw = Math.min(accMaxChargeMw, surplusMw);
          accFlowMw = -chargeMw;
          if (safeDt > 0 && accCount > 0) {
            const ratio = chargeMw / accMaxChargeMw;
            totalAccEnergyMj = 0;
            for (let i = 0; i < accCount; i++) {
              const acc = rt.accumulatorMachines[i];
              const accCapMj = getCapytorioAccumulatorCapacityMj(acc.quality);
              const accMaxFlowMw = getCapytorioAccumulatorMaxFlowMw(acc.quality);
              const e = acc.accumulatorEnergyMj ?? 0;
              const maxIn = Math.min(accMaxFlowMw, (accCapMj - e) / safeDt);
              const nextE = Math.min(accCapMj, e + maxIn * ratio * safeDt);
              acc.accumulatorEnergyMj = nextE;
              totalAccEnergyMj += nextE;
            }
          }
        }
      }

      rt.accumulatorChargeMj = totalAccEnergyMj;
      rt.accumulatorFlowMw = accFlowMw;

      // Active generation breakdown (including accumulator charging draw)
      const totalLoadPlusCharge = demandMw + (accFlowMw < 0 ? -accFlowMw : 0);
      rt.solarActualMw = Math.min(solarMaxMw, totalLoadPlusCharge);
      const secondaryNeeded = Math.max(0, totalLoadPlusCharge - rt.solarActualMw);
      const secondaryCap = padMaxMw + genMaxMw;
      const secondaryRatio = secondaryCap > 1e-6 ? Math.min(1, secondaryNeeded / secondaryCap) : 0;
      rt.secondaryLoadRatio = secondaryRatio;
      rt.generatorActualMw = genMaxMw * secondaryRatio;
      rt.totalSupplyMw =
        rt.solarActualMw + padMaxMw * secondaryRatio + rt.generatorActualMw + Math.max(0, accFlowMw);

      // Authentic Factorio 0..1 satisfaction (1.0 when demand is 0 or fully met; proportional brownout otherwise)
      if (demandMw <= 1e-6) {
        rt.satisfaction01 = totalAvailableMw > 1e-6 ? 1.0 : 0.0;
      } else {
        rt.satisfaction01 = Math.max(0, Math.min(1, totalAvailableMw / demandMw));
      }

      // Accumulate zero-allocation electric telemetry breakdown for Milestone 5 graphs
      prodCats[0] += rt.solarActualMw;
      prodCats[1] += genSteamEngineCap * secondaryRatio;
      prodCats[2] += genSteamTurbineCap * secondaryRatio;
      prodCats[3] += genFusionCap * secondaryRatio;
      prodCats[4] += padMaxMw * secondaryRatio;
      if (accFlowMw > 0) {
        prodCats[5] += accFlowMw;
      } else if (accFlowMw < 0) {
        consCats[6] += -accFlowMw;
      }

      const sat01 = rt.satisfaction01;
      consCats[0] += netCat0 * sat01;
      consCats[1] += netCat1 * sat01;
      consCats[2] += netCat2 * sat01;
      consCats[3] += netCat3 * sat01;
      consCats[4] += netCat4 * sat01;
      consCats[5] += netCat5 * sat01;
      for (let i = 0; i < rtMachines.length; i++) {
        rtMachines[i].powerSatisfaction01 = sat01;
      }
      for (let i = 0; i < rt.solarMachines.length; i++) {
        rt.solarMachines[i].powerSatisfaction01 = safeSolar > 0 ? 1 : 0;
      }
      for (let i = 0; i < rt.generatorMachines.length; i++) {
        rt.generatorMachines[i].powerSatisfaction01 = 1;
      }
      for (let i = 0; i < rt.accumulatorMachines.length; i++) {
        rt.accumulatorMachines[i].powerSatisfaction01 = 1;
      }

      const satisfiedNetDemand = rt.totalDemandMw * rt.satisfaction01;
      telem.totalProductionMw += rt.totalSupplyMw;
      telem.totalConsumptionMw += satisfiedNetDemand + (accFlowMw < 0 ? -accFlowMw : 0);
      telem.totalMaxCapacityMw += rt.maxCapacityMw;
      telem.accumulatorChargeMj += rt.accumulatorChargeMj;
      telem.accumulatorCapacityMj += rt.accumulatorCapacityMj;
      globalSatisfiedDemand += satisfiedNetDemand;

      globalSupply += rt.maxCapacityMw;
      globalMaxCap += rt.maxCapacityMw;
      globalDemand += rt.totalDemandMw;
    }

    telem.satisfaction01 =
      globalDemand > 1e-6
        ? Math.max(0, Math.min(1, globalSatisfiedDemand / globalDemand))
        : globalMaxCap > 1e-6
          ? 1
          : 0;

    // Count unpowered machines (covered by zero poles, or on a 0-supply isolated network)
    let unpowered = 0;
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      if (!doesCapytorioMachineRequireElectricPower(m)) continue;
      if ((m.powerNetworkId ?? 0) === 0 || (m.powerSatisfaction01 ?? 0) <= 1e-4) {
        m.powerSatisfaction01 = 0;
        unpowered++;
      }
    }
    this.unpoweredMachineCount = unpowered;

    // Publish summary metrics (focused on Landing Pad network #1 when active, or global aggregate)
    this.summarySupplyMw = Math.round(globalSupply * 1000) / 1000;
    this.summaryMaxCapacityMw = Math.round(globalMaxCap * 1000) / 1000;
    this.summaryDemandMw = Math.round(globalDemand * 1000) / 1000;
    const mainNet = this.networkById.get(1);
    if (mainNet && mainNet.totalDemandMw > 1e-6) {
      this.summarySatisfaction01 = mainNet.satisfaction01;
    } else if (globalDemand > 1e-6) {
      this.summarySatisfaction01 = Math.max(0, Math.min(1, globalSupply / globalDemand));
    } else {
      this.summarySatisfaction01 = 1.0;
    }
  }

  /**
   * Zero-allocation telemetry capture for Space Platform conductive-hull grids,
   * which bypass pole-network partitioning in `recomputePowerMetrics()`.
   */
  public recordConductiveHullTelemetry(
    machines: readonly ElectricMachineRef[],
    genBonus: number,
    solarOutput01: number,
    machineDemandMultFn: ((m: ElectricMachineRef) => number) | undefined,
    satisfaction01: number,
    maxSupplyMw: number,
    demandMw: number
  ): void {
    const telem = this.telemetryScratch;
    const prodCats = telem.producerMw;
    const consCats = telem.consumerMw;
    prodCats.fill(0);
    consCats.fill(0);
    telem.totalProductionMw = 0;
    telem.totalConsumptionMw = 0;
    telem.totalMaxCapacityMw = Math.max(0, maxSupplyMw);
    telem.accumulatorChargeMj = 0;
    telem.accumulatorCapacityMj = 0;
    telem.satisfaction01 = Math.max(0, Math.min(1, satisfaction01));

    const safeSolar = Number.isFinite(solarOutput01)
      ? Math.max(0, Math.min(10, solarOutput01))
      : 0;
    const activeDrawMw = Math.max(0, demandMw) * telem.satisfaction01;
    const genThrottle = maxSupplyMw > 1e-6 ? Math.min(1, activeDrawMw / maxSupplyMw) : 0;

    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      if (m.variantItemId === 'accumulator') {
        const accCapMj = getCapytorioAccumulatorCapacityMj(m.quality);
        telem.accumulatorCapacityMj += accCapMj;
        telem.accumulatorChargeMj += Math.max(0, Math.min(accCapMj, m.accumulatorEnergyMj ?? 0));
      }
      if (m.type === 'generator') {
        const capMw = getCapytorioMachinePowerSupplyMw(m, genBonus, safeSolar);
        if (capMw > 0) {
          const outMw = capMw * genThrottle;
          if (m.variantItemId === 'solar_panel') {
            prodCats[0] += outMw;
          } else if (m.variantItemId === 'steam_turbine') {
            prodCats[2] += outMw;
          } else if (m.variantItemId === 'fusion_generator') {
            prodCats[3] += outMw;
          } else {
            prodCats[1] += outMw;
          }
        }
      }
      const baseMw = getCapytorioMachineBasePowerDemandMw(m);
      if (baseMw > 0) {
        const mult = machineDemandMultFn ? machineDemandMultFn(m) : 1.0;
        const activeMw = baseMw * mult * telem.satisfaction01;
        if (m.type === 'drill' || m.variantItemId === 'pumpjack') {
          consCats[0] += activeMw;
        } else if (m.type === 'assembler' || m.type === 'furnace') {
          consCats[1] += activeMw;
        } else if (m.variantItemId === 'beacon') {
          consCats[2] += activeMw;
        } else if (m.variantItemId === 'beeport') {
          consCats[3] += activeMw;
        } else if (
          m.variantItemId === 'laser_turret' ||
          m.variantItemId === 'tesla_turret'
        ) {
          consCats[4] += activeMw;
        } else {
          consCats[5] += activeMw;
        }
      }
    }

    telem.totalProductionMw =
      prodCats[0] + prodCats[1] + prodCats[2] + prodCats[3] + prodCats[4] + prodCats[5];
    telem.totalConsumptionMw =
      consCats[0] +
      consCats[1] +
      consCats[2] +
      consCats[3] +
      consCats[4] +
      consCats[5] +
      consCats[6];
  }

  public getNodeById(nodeId: number): ElectricPoleNode | undefined {
    return this.nodeById.get(nodeId);
  }

  public getNetworkById(networkId: number): ElectricNetworkRuntime | undefined {
    return this.networkById.get(networkId);
  }

  public getNetworkSecondaryLoad01(networkId: number): number {
    const rt = this.networkById.get(networkId);
    return rt ? rt.secondaryLoadRatio : 0;
  }

  /**
   * Computes wire preview links from a candidate pole placement `(gx, gz, width, height, wireReach)`
   * to existing poles within mutual `min(wireReachA, wireReachB)` (up to 5 nearest, matching auto-wire).
   */
  public findWirePreviewTargets(
    gx: number,
    gz: number,
    width: number,
    height: number,
    maxWireDistance: number,
    out: ElectricPoleNode[]
  ): ElectricPoleNode[] {
    out.length = 0;
    const cx = gx + (width - 1) * 0.5;
    const cz = gz + (height - 1) * 0.5;
    const matches: { node: ElectricPoleNode; distSq: number }[] = [];
    for (let i = 0; i < this.nodes.length; i++) {
      const node = this.nodes[i];
      const reach =
        node.nodeId === CAPYTORIO_LANDING_PAD_NODE_ID
          ? node.maxWireDistance
          : Math.min(maxWireDistance, node.maxWireDistance);
      const dx = cx - node.cx;
      const dz = cz - node.cz;
      const distSq = dx * dx + dz * dz;
      if (distSq > 0.001 && distSq <= reach * reach + 1e-6) {
        matches.push({ node, distSq });
      }
    }
    matches.sort((a, b) => a.distSq - b.distSq);
    const limit = Math.min(MAX_AUTO_WIRES_PER_POLE, matches.length);
    for (let i = 0; i < limit; i++) {
      out.push(matches[i].node);
    }
    return out;
  }

  /**
   * Builds a detailed on-demand snapshot for the Electric Network Info modal (called only on UI inspect).
   */
  public buildNetworkSnapshot(
    networkId: number,
    genBonus: number = 1.0,
    machineDemandMultFn?: (m: ElectricMachineRef) => number
  ): ElectricNetworkInfoSnapshot | null {
    const rt = this.networkById.get(networkId);
    if (!rt) return null;

    const producerMap = new Map<string, ElectricNetworkEntityBreakdown>();
    const addProducer = (variantId: string, count: number, mw: number, maxMw: number) => {
      const existing = producerMap.get(variantId);
      if (existing) {
        existing.count += count;
        existing.mw += mw;
        existing.maxMw += maxMw;
      } else {
        producerMap.set(variantId, { variantId, count, mw, maxMw });
      }
    };

    if (rt.hasLandingPad) {
      const secondaryCap = rt.landingPadSupplyMw + rt.generatorMaxMw;
      const totalLoadPlusCharge = rt.totalDemandMw + (rt.accumulatorFlowMw < 0 ? -rt.accumulatorFlowMw : 0);
      const secNeeded = Math.max(0, totalLoadPlusCharge - rt.solarActualMw);
      const secRatio = secondaryCap > 1e-6 ? Math.min(1, secNeeded / secondaryCap) : 0;
      addProducer('landing_pad', 1, rt.landingPadSupplyMw * secRatio, rt.landingPadSupplyMw);
    }
    if (rt.solarMachines.length > 0) {
      addProducer('solar_panel', rt.solarMachines.length, rt.solarActualMw, rt.solarMaxMw);
    }
    if (rt.generatorMachines.length > 0) {
      const ratio = rt.generatorMaxMw > 1e-6 ? rt.generatorActualMw / rt.generatorMaxMw : 0;
      for (let i = 0; i < rt.generatorMachines.length; i++) {
        const g = rt.generatorMachines[i];
        const maxMw = getCapytorioMachinePowerSupplyMw(g, genBonus, rt.solarOutput01);
        addProducer(g.variantItemId ?? 'steam_engine', 1, maxMw * ratio, maxMw);
      }
    }
    let totalAccMaxFlowMw = 0;
    for (let i = 0; i < rt.accumulatorMachines.length; i++) {
      totalAccMaxFlowMw += getCapytorioAccumulatorMaxFlowMw(rt.accumulatorMachines[i].quality);
    }
    if (rt.accumulatorCount > 0 && rt.accumulatorFlowMw > 1e-5) {
      addProducer(
        'accumulator',
        rt.accumulatorCount,
        rt.accumulatorFlowMw,
        totalAccMaxFlowMw
      );
    }

    const consumerMap = new Map<string, ElectricNetworkEntityBreakdown>();
    const addConsumer = (variantId: string, mw: number, maxMw: number) => {
      const existing = consumerMap.get(variantId);
      if (existing) {
        existing.count += 1;
        existing.mw += mw;
        existing.maxMw += maxMw;
      } else {
        consumerMap.set(variantId, { variantId, count: 1, mw, maxMw });
      }
    };

    for (let i = 0; i < rt.machines.length; i++) {
      const m = rt.machines[i];
      const maxMw = getCapytorioMachineBasePowerDemandMw(m) * (machineDemandMultFn ? machineDemandMultFn(m) : 1);
      addConsumer(m.variantItemId ?? m.type, maxMw * rt.satisfaction01, maxMw);
    }
    if (rt.accumulatorCount > 0 && rt.accumulatorFlowMw < -1e-5) {
      consumerMap.set('accumulator', {
        variantId: 'accumulator',
        count: rt.accumulatorCount,
        mw: -rt.accumulatorFlowMw,
        maxMw: totalAccMaxFlowMw,
      });
    }

    const producers = Array.from(producerMap.values()).sort((a, b) => b.maxMw - a.maxMw);
    const consumers = Array.from(consumerMap.values()).sort((a, b) => b.maxMw - a.maxMw);

    return {
      networkId: rt.networkId,
      hasLandingPad: rt.hasLandingPad,
      poleCount: rt.poleCount,
      connectedMachineCount: rt.connectedMachineCount,
      satisfaction01: rt.satisfaction01,
      totalSupplyMw: rt.totalSupplyMw,
      maxCapacityMw: rt.maxCapacityMw,
      totalDemandMw: rt.totalDemandMw,
      landingPadSupplyMw: rt.landingPadSupplyMw,
      solarMaxMw: rt.solarMaxMw,
      solarActualMw: rt.solarActualMw,
      generatorMaxMw: rt.generatorMaxMw,
      generatorActualMw: rt.generatorActualMw,
      accumulatorCount: rt.accumulatorCount,
      accumulatorChargeMj: rt.accumulatorChargeMj,
      accumulatorCapacityMj: rt.accumulatorCapacityMj,
      accumulatorFlowMw: rt.accumulatorFlowMw,
      solarOutput01: rt.solarOutput01,
      producers,
      consumers,
    };
  }
}

export interface SmartPoleDragSession {
  toolId: string;
  width: number;
  height: number;
  maxWireDistance: number;
  /** Wire reach of the currently adopted anchor pole (may be shorter than `maxWireDistance` on the first hop). */
  anchorMaxWireDistance?: number;
  supplyAreaDistance: number;
  /** Center of the last placed or adopted anchor pole in tile coordinates. */
  anchorCx: number;
  anchorCz: number;
  hasAnchor: boolean;
  /** Last valid tile along the drag ray that stayed within wire reach of anchor. */
  lastValidGx: number;
  lastValidGz: number;
  hasLastValid: boolean;
  /** Last cursor tile inspected. */
  lastCursorGx: number;
  lastCursorGz: number;
  placedCount: number;
}

/**
 * Pure helper evaluating whether an uncovered electric machine (consumer, generator, or accumulator)
 * is covered by a pole/substation placed at `(poleGx, poleGz)`.
 */
export function doesPolePlacementCoverUnpoweredMachine(
  poleGx: number,
  poleGz: number,
  poleWidth: number,
  poleHeight: number,
  supplyAreaDistance: number,
  machines: readonly ElectricMachineRef[]
): ElectricMachineRef | null {
  computePoleSupplyBounds(poleGx, poleGz, poleWidth, poleHeight, supplyAreaDistance, _boundsScratch);
  for (let i = 0; i < machines.length; i++) {
    const m = machines[i];
    const needsGridConnection =
      doesCapytorioMachineRequireElectricPower(m) ||
      (m.type === 'generator' && m.variantItemId !== 'nuclear_reactor') ||
      m.variantItemId === 'solar_panel' ||
      m.variantItemId === 'accumulator';
    if (!needsGridConnection) continue;
    // Already covered by an existing pole/substation supply zone — do not drop duplicate poles
    if ((m.powerNetworkId ?? 0) !== 0) continue;
    const fp = getCapytorioFootprint(m.type, m.variantItemId, m.dir);
    if (
      doesFootprintOverlapSupplyBounds(
        m.gx,
        m.gz,
        fp.width,
        fp.height,
        _boundsScratch.minGx,
        _boundsScratch.maxGx,
        _boundsScratch.minGz,
        _boundsScratch.maxGz
      )
    ) {
      return m;
    }
  }
  return null;
}
