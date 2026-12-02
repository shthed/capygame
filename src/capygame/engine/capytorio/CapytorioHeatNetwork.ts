import {
  getCapytorioBurnerPowerMw,
  getCapytorioFootprint,
  getCapytorioFuelEnergyMj,
  isCapytorioChemicalFuelItem,
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioMachineType,
} from '../CapytorioData';

export const CAPYTORIO_AMBIENT_TEMP_C = 15;
export const CAPYTORIO_MAX_HEAT_TEMP_C = 1000;
export const CAPYTORIO_HEAT_EXCHANGER_MIN_TEMP_C = 500;
export const CAPYTORIO_HEAT_EXCHANGER_POWER_MW = 10.0;
export const CAPYTORIO_HEAT_EXCHANGER_STEAM_PER_SEC = 103.0;
export const CAPYTORIO_NUCLEAR_REACTOR_BASE_MW = 40.0;
export const CAPYTORIO_NUCLEAR_FUEL_CELL_ENERGY_MJ = 8000.0; // 8 GJ -> 200s at 40 MW
export const CAPYTORIO_NUCLEAR_FUEL_CELL_BURN_SEC = 200.0;
export const CAPYTORIO_HEATING_TOWER_POWER_MW = 40.0;
export const CAPYTORIO_HEATING_TOWER_EFFICIENCY = 2.5; // 250% Factorio 2.0 efficiency

export interface HeatMachineRef {
  id: number;
  type: CapytorioMachineType;
  variantItemId?: CapytorioItemId;
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  fuelTimer: number;
  temperatureC?: number;
  heatNeighborBonus?: number;
  qualityLevel?: number;
  inputBuffer: Partial<Record<CapytorioItemId, number>>;
  outputBuffer: Partial<Record<CapytorioItemId, number>>;
}

export interface HeatNodeSnapshot {
  machineId: number;
  variantItemId: string;
  temperatureC: number;
  maxTempC: number;
  neighborBonus: number;
  outputMw: number;
  active: boolean;
}

export function isCapytorioHeatMachineVariant(variantItemId: string | undefined): boolean {
  return (
    variantItemId === 'nuclear_reactor' ||
    variantItemId === 'heat_pipe' ||
    variantItemId === 'heat_exchanger' ||
    variantItemId === 'heating_tower'
  );
}

interface HeatNodeRuntime {
  nodeIdx: number;
  machine: HeatMachineRef;
  kind: 'reactor' | 'pipe' | 'exchanger' | 'tower';
  gx: number;
  gz: number;
  w: number;
  h: number;
  specificHeatMjPerC: number;
  tempC: number;
  neighborBonus: number;
  active: boolean;
  outputMw: number;
}

const HEAT_FUEL_PRIORITY: readonly CapytorioItemId[] = [
  'nuclear_fuel',
  'rocket_fuel',
  'solid_fuel',
  'coal',
  'yuzu_sap',
  'wood',
  'orange',
];

function tileKeyNum(gx: number, gz: number): number {
  // Packs signed tile coords (-32768..32767) into a single safe integer key with zero string allocations
  return ((gx + 32768) << 16) | ((gz + 32768) & 0xffff);
}

/**
 * Zero-allocation Factorio 2.1.25 finite-difference Heat Network solver.
 *
 * Models:
 * - 5x5 Nuclear reactor (40 MW base + 100% per orthogonally aligned active neighbor, 8 GJ / 200s per uranium_fuel_cell -> 1 depleted_uranium_fuel_cell)
 * - 3x3 Heating tower (40 MW thermal output at 250% chemical fuel efficiency, burns fuel even at 1000 C)
 * - 1x1 Heat pipe (1 MJ/C capacity, conducts heat orthogonally between connected nodes up to 1000 C)
 * - 3x2 Heat exchanger (10 MW, requires >= 500 C to boil 103/s 15 C Water -> 500 C Steam in CapytorioFluidNetwork)
 */
export class CapytorioHeatNetwork {
  private readonly nodes: HeatNodeRuntime[] = [];
  private readonly nodeByMachineId = new Map<number, HeatNodeRuntime>();
  private readonly tileToNodeIdx = new Map<number, number>();
  private readonly edgeA: number[] = [];
  private readonly edgeB: number[] = [];
  private readonly tempScratch: Float32Array = new Float32Array(2048);
  private dirty = true;
  private ambientTempC = CAPYTORIO_AMBIENT_TEMP_C;

  public markDirty(): void {
    this.dirty = true;
  }

  public isDirty(): boolean {
    return this.dirty;
  }

  public setAmbientTempC(tempC: number): void {
    if (Number.isFinite(tempC)) {
      this.ambientTempC = Math.max(-270, Math.min(200, tempC));
    }
  }

  public getNodeCount(): number {
    return this.nodes.length;
  }

  public getMachineTemperatureC(machineId: number): number {
    const node = this.nodeByMachineId.get(machineId);
    return node ? node.tempC : this.ambientTempC;
  }

  public getMachineNeighborBonus(machineId: number): number {
    const node = this.nodeByMachineId.get(machineId);
    return node ? node.neighborBonus : 0;
  }

  public getTemperatureAtTile(gx: number, gz: number): number {
    const idx = this.tileToNodeIdx.get(tileKeyNum(gx, gz));
    if (idx === undefined) return this.ambientTempC;
    const node = this.nodes[idx];
    return node ? node.tempC : this.ambientTempC;
  }

  /**
   * Returns a 4-bit orthogonal neighbor bitmask (bit 0=N/-Z, 1=E/+X, 2=S/+Z, 3=W/-X)
   * for any heat node (`heat_pipe`, `nuclear_reactor`, `heating_tower`, `heat_exchanger`)
   * occupying the tiles orthogonally adjacent to a `1x1` heat pipe.
   */
  public getHeatPipeNeighborMask(machineId: number): number {
    const node = this.nodeByMachineId.get(machineId);
    if (!node) return 0;
    let mask = 0;
    const gx = node.gx;
    const gz = node.gz;
    const nIdx = this.tileToNodeIdx.get(tileKeyNum(gx, gz - 1));
    if (nIdx !== undefined && nIdx !== node.nodeIdx) mask |= 1;
    const eIdx = this.tileToNodeIdx.get(tileKeyNum(gx + 1, gz));
    if (eIdx !== undefined && eIdx !== node.nodeIdx) mask |= 2;
    const sIdx = this.tileToNodeIdx.get(tileKeyNum(gx, gz + 1));
    if (sIdx !== undefined && sIdx !== node.nodeIdx) mask |= 4;
    const wIdx = this.tileToNodeIdx.get(tileKeyNum(gx - 1, gz));
    if (wIdx !== undefined && wIdx !== node.nodeIdx) mask |= 8;
    return mask;
  }

  /**
   * Returns a 4-bit bitmask indicating which orthogonal neighbors of a `heat_pipe`
   * are multi-tile thermal buildings (`nuclear_reactor`, `heating_tower`, `heat_exchanger`)
   * so the 3D renderer extends the copper pipe arm flush into the building's heat port.
   */
  public getHeatPipeBuildingNeighborMask(machineId: number): number {
    const node = this.nodeByMachineId.get(machineId);
    if (!node) return 0;
    let mask = 0;
    const gx = node.gx;
    const gz = node.gz;
    const nIdx = this.tileToNodeIdx.get(tileKeyNum(gx, gz - 1));
    if (nIdx !== undefined && nIdx !== node.nodeIdx && this.nodes[nIdx]?.kind !== 'pipe') mask |= 1;
    const eIdx = this.tileToNodeIdx.get(tileKeyNum(gx + 1, gz));
    if (eIdx !== undefined && eIdx !== node.nodeIdx && this.nodes[eIdx]?.kind !== 'pipe') mask |= 2;
    const sIdx = this.tileToNodeIdx.get(tileKeyNum(gx, gz + 1));
    if (sIdx !== undefined && sIdx !== node.nodeIdx && this.nodes[sIdx]?.kind !== 'pipe') mask |= 4;
    const wIdx = this.tileToNodeIdx.get(tileKeyNum(gx - 1, gz));
    if (wIdx !== undefined && wIdx !== node.nodeIdx && this.nodes[wIdx]?.kind !== 'pipe') mask |= 8;
    return mask;
  }

  public getSnapshotForMachine(machineId: number): HeatNodeSnapshot | null {
    const node = this.nodeByMachineId.get(machineId);
    if (!node) return null;
    return {
      machineId: node.machine.id,
      variantItemId: node.machine.variantItemId ?? 'heat_pipe',
      temperatureC: node.tempC,
      maxTempC: CAPYTORIO_MAX_HEAT_TEMP_C,
      neighborBonus: node.neighborBonus,
      outputMw: node.outputMw,
      active: node.active,
    };
  }

  /**
   * Draws thermal energy (in MJ) from a Heat Exchanger node when boiling Water into 500 C Steam.
   * Returns the fraction [0..1] of requested MJ actually available above 500 C.
   */
  public drawHeatForExchanger(machineId: number, requestedMj: number): number {
    if (requestedMj <= 0) return 0;
    const node = this.nodeByMachineId.get(machineId);
    if (!node || node.kind !== 'exchanger') return 0;
    if (node.tempC < CAPYTORIO_HEAT_EXCHANGER_MIN_TEMP_C) return 0;
    const availableAboveMinC = node.tempC - CAPYTORIO_HEAT_EXCHANGER_MIN_TEMP_C;
    const availableMj = availableAboveMinC * node.specificHeatMjPerC;
    // Allow dipping smoothly down to 500 C without oscillation
    const drawnMj = Math.min(requestedMj, availableMj + node.specificHeatMjPerC * 0.5);
    if (drawnMj <= 0) return 0;
    node.tempC = Math.max(
      CAPYTORIO_HEAT_EXCHANGER_MIN_TEMP_C - 0.5,
      node.tempC - drawnMj / node.specificHeatMjPerC
    );
    node.machine.temperatureC = node.tempC;
    return Math.min(1, drawnMj / requestedMj);
  }

  public syncFromMachines(machines: Iterable<HeatMachineRef>): void {
    this.nodes.length = 0;
    this.nodeByMachineId.clear();
    this.tileToNodeIdx.clear();
    this.edgeA.length = 0;
    this.edgeB.length = 0;

    for (const m of machines) {
      const v = m.variantItemId;
      if (!isCapytorioHeatMachineVariant(v)) continue;
      const fp = getCapytorioFootprint(m.type, v, m.dir);
      const kind: HeatNodeRuntime['kind'] =
        v === 'nuclear_reactor'
          ? 'reactor'
          : v === 'heat_exchanger'
            ? 'exchanger'
            : v === 'heating_tower'
              ? 'tower'
              : 'pipe';
      const specificHeatMjPerC =
        kind === 'reactor' ? 10.0 : kind === 'tower' ? 5.0 : kind === 'exchanger' ? 1.0 : 1.0;
      const initialTemp =
        typeof m.temperatureC === 'number' && Number.isFinite(m.temperatureC)
          ? Math.max(this.ambientTempC, Math.min(CAPYTORIO_MAX_HEAT_TEMP_C, m.temperatureC))
          : this.ambientTempC;

      const idx = this.nodes.length;
      const node: HeatNodeRuntime = {
        nodeIdx: idx,
        machine: m,
        kind,
        gx: m.gx,
        gz: m.gz,
        w: fp.width,
        h: fp.height,
        specificHeatMjPerC,
        tempC: initialTemp,
        neighborBonus: 0,
        active: m.fuelTimer > 0,
        outputMw: 0,
      };
      this.nodes.push(node);
      this.nodeByMachineId.set(m.id, node);

      for (let dx = 0; dx < fp.width; dx++) {
        for (let dz = 0; dz < fp.height; dz++) {
          this.tileToNodeIdx.set(tileKeyNum(m.gx + dx, m.gz + dz), idx);
        }
      }
    }

    // Build undirected adjacency edges between orthogonally touching heat nodes (zero duplicate edges)
    const seenEdges = new Set<number>();
    const dirsX = [0, 1, 0, -1];
    const dirsZ = [-1, 0, 1, 0];
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      for (let dx = 0; dx < n.w; dx++) {
        for (let dz = 0; dz < n.h; dz++) {
          const tx = n.gx + dx;
          const tz = n.gz + dz;
          for (let d = 0; d < 4; d++) {
            const otherIdx = this.tileToNodeIdx.get(tileKeyNum(tx + dirsX[d], tz + dirsZ[d]));
            if (otherIdx === undefined || otherIdx === i) continue;
            const lo = i < otherIdx ? i : otherIdx;
            const hi = i < otherIdx ? otherIdx : i;
            const edgeKey = lo * 65536 + hi;
            if (!seenEdges.has(edgeKey)) {
              seenEdges.add(edgeKey);
              this.edgeA.push(lo);
              this.edgeB.push(hi);
            }
          }
        }
      }
    }

    // Compute initial nuclear reactor neighbor bonuses immediately so telemetry/inspections read accurate values before step()
    for (let i = 0; i < this.nodes.length; i++) {
      const a = this.nodes[i];
      if (a.kind !== 'reactor' || !a.active) continue;
      let bonus = 0;
      for (let j = 0; j < this.nodes.length; j++) {
        if (i === j) continue;
        const b = this.nodes[j];
        if (b.kind !== 'reactor' || !b.active) continue;
        const dx = Math.abs(a.gx - b.gx);
        const dz = Math.abs(a.gz - b.gz);
        if ((dx === a.w && dz === 0) || (dz === a.h && dx === 0)) {
          bonus++;
        }
      }
      a.neighborBonus = bonus;
    }

    this.dirty = false;
  }

  /**
   * Advances fuel burning, neighbor bonuses, and thermal conduction for all heat nodes.
   */
  public step(dt: number): void {
    if (this.nodes.length === 0) return;
    const safeDt = Math.max(0, Math.min(0.25, Number.isFinite(dt) ? dt : 0));
    if (safeDt <= 0) return;

    // 1. Burn fuel on Nuclear Reactors & Heating Towers to determine active flags
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      const m = n.machine;
      if (n.kind === 'reactor') {
        if (m.fuelTimer <= 0) {
          const cells = m.inputBuffer.uranium_fuel_cell ?? 0;
          if (cells >= 1) {
            m.inputBuffer.uranium_fuel_cell = cells - 1;
            if (m.inputBuffer.uranium_fuel_cell <= 0) delete m.inputBuffer.uranium_fuel_cell;
            m.fuelTimer = CAPYTORIO_NUCLEAR_FUEL_CELL_BURN_SEC;
          }
        }
        if (m.fuelTimer > 0) {
          n.active = true;
          m.fuelTimer -= safeDt;
          if (m.fuelTimer <= 0) {
            m.fuelTimer = 0;
            // Eject 1 depleted_uranium_fuel_cell when the fuel cell finishes burning
            m.outputBuffer.depleted_uranium_fuel_cell =
              (m.outputBuffer.depleted_uranium_fuel_cell ?? 0) + 1;
          }
        } else {
          n.active = false;
        }
      } else if (n.kind === 'tower') {
        if (m.fuelTimer <= 0) {
          for (let f = 0; f < HEAT_FUEL_PRIORITY.length; f++) {
            const fId = HEAT_FUEL_PRIORITY[f];
            const avail = m.inputBuffer[fId] ?? 0;
            if (avail >= 1 && isCapytorioChemicalFuelItem(fId)) {
              m.inputBuffer[fId] = avail - 1;
              if ((m.inputBuffer[fId] ?? 0) <= 0) delete m.inputBuffer[fId];
              const mj = getCapytorioFuelEnergyMj(fId);
              // Heating tower draws fuel at 40 MW / 2.5 = 16 MW fuel energy rate
              const fuelDrawMw =
                (getCapytorioBurnerPowerMw(m) || CAPYTORIO_HEATING_TOWER_POWER_MW) /
                CAPYTORIO_HEATING_TOWER_EFFICIENCY;
              m.fuelTimer = mj / Math.max(0.1, fuelDrawMw);
              break;
            }
          }
        }
        if (m.fuelTimer > 0) {
          n.active = true;
          m.fuelTimer = Math.max(0, m.fuelTimer - safeDt);
        } else {
          n.active = false;
        }
      } else {
        n.active = n.tempC >= CAPYTORIO_HEAT_EXCHANGER_MIN_TEMP_C;
      }
    }

    // 2. Compute authentic Nuclear Reactor neighbor bonuses (+100% per orthogonally aligned active 5x5 reactor)
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      if (n.kind !== 'reactor') {
        n.neighborBonus = 0;
        continue;
      }
      let bonus = 0;
      if (n.active) {
        for (let j = 0; j < this.nodes.length; j++) {
          if (i === j) continue;
          const other = this.nodes[j];
          if (other.kind !== 'reactor' || !other.active) continue;
          const alignedX = n.gx === other.gx && Math.abs(n.gz - other.gz) === n.h;
          const alignedZ = n.gz === other.gz && Math.abs(n.gx - other.gx) === n.w;
          if (alignedX || alignedZ) {
            bonus += 1;
          }
        }
      }
      n.neighborBonus = bonus;
      n.machine.heatNeighborBonus = bonus;
    }

    // 3. Inject thermal energy from active Reactors & Heating Towers
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      const qMult = 1 + 0.3 * (n.machine.qualityLevel ?? 0);
      if (n.kind === 'reactor' && n.active) {
        const mw = CAPYTORIO_NUCLEAR_REACTOR_BASE_MW * qMult * (1 + n.neighborBonus);
        n.outputMw = mw;
        const deltaC = (mw * safeDt) / n.specificHeatMjPerC;
        n.tempC = Math.min(CAPYTORIO_MAX_HEAT_TEMP_C, n.tempC + deltaC);
      } else if (n.kind === 'tower' && n.active) {
        const mw = CAPYTORIO_HEATING_TOWER_POWER_MW * qMult;
        n.outputMw = mw;
        const deltaC = (mw * safeDt) / n.specificHeatMjPerC;
        n.tempC = Math.min(CAPYTORIO_MAX_HEAT_TEMP_C, n.tempC + deltaC);
      } else {
        n.outputMw = 0;
      }
    }

    // 4. Multi-substep conservative finite-difference conduction across heat edges
    const nodeCount = this.nodes.length;
    const scratch =
      nodeCount <= this.tempScratch.length ? this.tempScratch : new Float32Array(nodeCount);
    const substeps = 4;
    const subDt = safeDt / substeps;
    const conductance = 28.0; // MJ/(s*C) fast thermal equalization across pipe chains

    for (let s = 0; s < substeps; s++) {
      for (let i = 0; i < nodeCount; i++) {
        scratch[i] = this.nodes[i].tempC;
      }
      for (let e = 0; e < this.edgeA.length; e++) {
        const a = this.nodes[this.edgeA[e]];
        const b = this.nodes[this.edgeB[e]];
        const diff = a.tempC - b.tempC;
        if (Math.abs(diff) < 1e-4) continue;
        // Clamp energy transfer per substep to <= 45% of equilibrium delta for unconditional stability
        const cA = a.specificHeatMjPerC;
        const cB = b.specificHeatMjPerC;
        const eqEnergy = (diff * cA * cB) / (cA + cB);
        const maxFlow = eqEnergy * 0.45;
        const rawFlow = diff * conductance * subDt;
        const flowMj =
          rawFlow >= 0 ? Math.min(rawFlow, maxFlow) : Math.max(rawFlow, maxFlow);
        scratch[a.nodeIdx] -= flowMj / cA;
        scratch[b.nodeIdx] += flowMj / cB;
      }
      for (let i = 0; i < nodeCount; i++) {
        const clamped = Math.max(
          this.ambientTempC,
          Math.min(CAPYTORIO_MAX_HEAT_TEMP_C, scratch[i])
        );
        this.nodes[i].tempC = clamped;
      }
    }

    // 5. Sync temperatures back onto CapytorioMachine instances
    for (let i = 0; i < nodeCount; i++) {
      const n = this.nodes[i];
      n.machine.temperatureC = n.tempC;
    }
  }
}
