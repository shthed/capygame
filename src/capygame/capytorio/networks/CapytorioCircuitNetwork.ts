import {
  getCapytorioItemRocketCapacity,
  getCapytorioItemStackSize,
  type CapytorioItemId,
} from '../core/CapytorioData';
import {
  CAPYTORIO_QUALITY_ORDER,
  decodeQualityItemKey,
  encodeQualityItemKey,
  getCapytorioQualityIndex,
  normalizeCapytorioQuality,
  type CapytorioQualityId,
} from './CapytorioQualitySystem';

export type CircuitWireColor = 'red' | 'green' | 'copper';

/**
 * Factorio 2.0 `defines.wire_connector_id`:
 * - 1: circuit_red (or combinator_input_red)
 * - 2: circuit_green (or combinator_input_green)
 * - 3: combinator_output_red
 * - 4: combinator_output_green
 * - 5: pole_copper / power_switch_left_copper
 * - 6: power_switch_right_copper
 */
export type FactorioWireConnectorId = 1 | 2 | 3 | 4 | 5 | 6;

export interface CircuitWireLink {
  machineIdA: number;
  machineIdB: number;
  color: CircuitWireColor;
  connectorA?: FactorioWireConnectorId;
  connectorB?: FactorioWireConnectorId;
}

export type CircuitComparator = '=' | '!=' | '<' | '>' | '<=' | '>=';

export type ArithmeticOp = '+' | '-' | '*' | '/' | '%' | '^' | '<<' | '>>' | 'AND' | 'OR' | 'XOR';

export type SelectorMode =
  | 'select'
  | 'count'
  | 'random'
  | 'stack_size'
  | 'rocket_capacity'
  | 'quality_filter'
  | 'quality_transfer';

export interface WireNetworkMask {
  red: boolean;
  green: boolean;
}

export interface CircuitConditionConfig {
  leftSignal: string; // item/fluid/virtual signal id or 'signal_anything' | 'signal_everything' | 'signal_each'
  comparator: CircuitComparator;
  rightSignal?: string | null;
  rightConstant?: number;
  logicOp?: 'AND' | 'OR';
  /** Factorio 2.0 per-clause input wire filter for left operand (defaults to both red & green). */
  leftNetworks?: WireNetworkMask;
  /** Factorio 2.0 per-clause input wire filter for right signal operand (defaults to both red & green). */
  rightNetworks?: WireNetworkMask;
}

export interface ConstantCombinatorConfig {
  enabled: boolean;
  signals: Array<{ signal: string; count: number }>;
}

export interface ArithmeticCombinatorConfig {
  leftSignal?: string | null;
  leftConstant?: number;
  operation: ArithmeticOp;
  rightSignal?: string | null;
  rightConstant?: number;
  outputSignal: string;
}

export interface DeciderCombinatorOutput {
  signal: string;
  copyCountFromInput: boolean;
  /** Factorio 2.0 per-output input wire filter when copyCountFromInput is true (defaults to both red & green). */
  networks?: WireNetworkMask;
  /** Constant value emitted when copyCountFromInput is false (defaults to 1). */
  constantValue?: number;
}

export interface DeciderCombinatorConfig {
  conditions: CircuitConditionConfig[];
  outputs: DeciderCombinatorOutput[];
}

export interface SelectorCombinatorConfig {
  mode: SelectorMode;
  sortDescending?: boolean;
  indexConstant?: number;
  indexSignal?: string | null;
  countOutputSignal?: string;
  randomIntervalTicks?: number;
  qualityFilter?: CapytorioQualityId;
  qualityComparator?: CircuitComparator;
  qualityTargetSignal?: string;
  copyTargetCount?: boolean;
}

export type BeltCircuitReadMode = 'pulse' | 'hold' | 'whole_belt';
export type BeeportCircuitReadMode = 'logistic_contents' | 'bee_stats' | 'both';
export type DrillResourceReadMode = 'this_miner' | 'entire_patch';

export interface EntityCircuitBehavior {
  enableDisable?: boolean;
  condition?: CircuitConditionConfig;
  readContents?: boolean;
  beltReadMode?: BeltCircuitReadMode;
  setFilters?: boolean;
  lampUseColors?: boolean;
  // Crafting Machine 2.0 circuit modes
  setRecipe?: boolean;
  readIngredients?: boolean;
  readWorking?: boolean;
  workingSignal?: string;
  readRecipeFinished?: boolean;
  recipeFinishedSignal?: string;
  readContentsIncludeInCrafting?: boolean;
  // Beeport 2.0 circuit modes
  beeportReadMode?: BeeportCircuitReadMode;
  availableLogisticSignal?: string;
  totalLogisticSignal?: string;
  availableConstructionSignal?: string;
  totalConstructionSignal?: string;
  // Nuclear Reactor & Heating Tower 2.0 circuit modes
  readTemperature?: boolean;
  temperatureSignal?: string;
  readFuel?: boolean;
  // Mining Drill & Pumpjack 2.0 circuit modes
  readResources?: boolean;
  resourceReadMode?: DrillResourceReadMode;
  // Train Stop 2.0 circuit modes
  setTrainLimit?: boolean;
  trainLimitSignal?: string;
  setPriority?: boolean;
  prioritySignal?: string;
  readTrainContents?: boolean;
  readStoppedTrain?: boolean;
  stoppedTrainSignal?: string;
  readTrainCount?: boolean;
  trainCountSignal?: string;
}

/** Virtual circuit network endpoint namespace for rail train stops (negative IDs avoid colliding with positive CapytorioMachine IDs). */
export const RAIL_STOP_CIRCUIT_ID_BASE = -1_000_000;

export function railStopCircuitId(stopId: number): number {
  return RAIL_STOP_CIRCUIT_ID_BASE - Math.max(1, Math.floor(stopId));
}

export function isRailStopCircuitId(endpointId: number): number | null {
  if (endpointId < RAIL_STOP_CIRCUIT_ID_BASE) {
    return RAIL_STOP_CIRCUIT_ID_BASE - endpointId;
  }
  return null;
}

export interface CircuitExternalEmission {
  machineId: number;
  signals: ReadonlyArray<{ signal: string; value: number }>;
}

export interface CircuitStepCallbacks {
  forEachWholeBeltItem?: (
    machineId: number,
    emit: (signalKey: string, count: number) => void
  ) => void;
  forEachMachineFluidBox?: (
    machineId: number,
    emit: (fluidId: string, amount: number) => void
  ) => void;
  forEachRecipeIngredient?: (
    machine: CircuitMachineRef,
    emit: (signalKey: string, count: number) => void
  ) => void;
  forEachBeeportLogisticItem?: (
    machineId: number,
    emit: (signalKey: string, count: number) => void
  ) => void;
  readBeeportStats?: (
    machineId: number,
    out: {
      availableLogistic: number;
      totalLogistic: number;
      availableConstruction: number;
      totalConstruction: number;
    }
  ) => boolean;
  forEachDrillResource?: (
    machine: CircuitMachineRef,
    mode: DrillResourceReadMode,
    emit: (signalKey: string, count: number) => void
  ) => void;
  applyCircuitSetRecipe?: (
    machine: CircuitMachineRef,
    signals: ReadonlyMap<string, number>
  ) => void;
}

export type SpeakerInstrumentId = 'chime' | 'piano' | 'bass' | 'lead' | 'alarm' | 'drumkit';

export const SPEAKER_INSTRUMENT_IDS: readonly SpeakerInstrumentId[] = Object.freeze([
  'alarm',
  'chime',
  'drumkit',
  'piano',
  'bass',
  'lead',
]);

export function normalizeSpeakerInstrumentId(value: unknown): SpeakerInstrumentId {
  if (
    value === 'chime' ||
    value === 'piano' ||
    value === 'bass' ||
    value === 'lead' ||
    value === 'alarm' ||
    value === 'drumkit'
  ) {
    return value;
  }
  return 'chime';
}

export interface SpeakerConfig {
  enabled?: boolean;
  noteMidi?: number; // MIDI note (default 69 = A4 440 Hz)
  signalValueIsPitch?: boolean;
  instrumentId?: SpeakerInstrumentId;
  globalPlayback?: boolean;
  showAlert?: boolean;
  alertMessage?: string;
}

export interface SpeakerAlertEvent {
  machineId: number;
  gx: number;
  gz: number;
  noteMidi: number;
  instrumentId: SpeakerInstrumentId;
  alertMessage: string;
  globalPlayback: boolean;
}

export interface DisplayPanelRule {
  condition: CircuitConditionConfig;
  iconItemId?: string;
  label?: string;
}

export interface DisplayPanelConfig {
  iconItemId?: string;
  label?: string;
  showInAltMode?: boolean;
  rules?: DisplayPanelRule[];
}

export interface CircuitMachineRef {
  id: number;
  type?: string;
  variantItemId?: string;
  gx: number;
  gz: number;
  powerSatisfaction01?: number;
  recipeId?: string;
  recipeQuality?: CapytorioQualityId;
  temperatureC?: number;
  fuelTimer?: number;
  activeFuelItemId?: CapytorioItemId | null;
  circuitIsWorking?: boolean;
  circuitRecipeFinishedPulse?: boolean;
  inputBuffer?: Partial<Record<CapytorioItemId, number>>;
  outputBuffer?: Partial<Record<CapytorioItemId, number>>;
  beltItems?: ReadonlyArray<{
    uid?: number;
    item: CapytorioItemId;
    quality?: CapytorioQualityId;
    stackCount?: number;
  }>;
  constantConfig?: ConstantCombinatorConfig;
  arithmeticConfig?: ArithmeticCombinatorConfig;
  deciderConfig?: DeciderCombinatorConfig;
  selectorConfig?: SelectorCombinatorConfig;
  circuitBehavior?: EntityCircuitBehavior;
  circuitEnabled?: boolean;
  lampColorHex?: number;
  powerSwitchClosed?: boolean;
  speakerConfig?: SpeakerConfig;
  speakerActive?: boolean;
  displayPanelConfig?: DisplayPanelConfig;
  activeDisplayIcon?: string;
  activeDisplayLabel?: string;
}

export const CIRCUIT_MAX_WIRE_REACH_TILES = 9;
export const SIGNAL_EACH = 'signal_each';
export const SIGNAL_ANYTHING = 'signal_anything';
export const SIGNAL_EVERYTHING = 'signal_everything';

function toInt32(n: number): number {
  return Number.isFinite(n) ? n | 0 : 0;
}

function compareInt32(a: number, op: CircuitComparator, b: number): boolean {
  switch (op) {
    case '=':
      return a === b;
    case '!=':
      return a !== b;
    case '<':
      return a < b;
    case '>':
      return a > b;
    case '<=':
      return a <= b;
    case '>=':
      return a >= b;
  }
}

function computeArithmeticInt32(a: number, op: ArithmeticOp, b: number): number {
  const ai = a | 0;
  const bi = b | 0;
  switch (op) {
    case '+':
      return (ai + bi) | 0;
    case '-':
      return (ai - bi) | 0;
    case '*':
      return Math.imul(ai, bi);
    case '/':
      return bi === 0 ? 0 : Math.trunc(ai / bi) | 0;
    case '%':
      return bi === 0 ? 0 : (ai % bi) | 0;
    case '^':
      return bi < 0 ? 0 : toInt32(Math.pow(ai, Math.min(31, bi)));
    case '<<':
      return (ai << (bi & 31)) | 0;
    case '>>':
      return (ai >> (bi & 31)) | 0;
    case 'AND':
      return (ai & bi) | 0;
    case 'OR':
      return (ai | bi) | 0;
    case 'XOR':
      return (ai ^ bi) | 0;
  }
}

function isCombinatorVariant(v: string | undefined): boolean {
  return (
    v === 'constant_combinator' ||
    v === 'arithmetic_combinator' ||
    v === 'decider_combinator' ||
    v === 'selector_combinator'
  );
}

/**
 * Factorio 2.0/2.1 Circuit Network solver with:
 * - Free Red and Green wires (zero inventory cost)
 * - Union-Find connected wire networks per color + wireless Radar per-surface channel
 * - Signed 32-bit Int32 signal math with 1-tick double-buffered combinator latency
 * - All 4 Combinators (Constant, Arithmetic, Decider 2.0 multi-condition, Selector 2.1)
 * - Entity enable/disable, read_contents, set_filters, and Small Lamp color signals
 */
export class CapytorioCircuitNetwork {
  public readonly wires: CircuitWireLink[] = [];
  private readonly redNetworkByMachine = new Map<number, number>();
  private readonly greenNetworkByMachine = new Map<number, number>();
  private readonly redOutputNetworkByMachine = new Map<number, number>();
  private readonly greenOutputNetworkByMachine = new Map<number, number>();
  private readonly copperWireLinksScratch: CircuitWireLink[] = [];

  // Double-buffered per-network Int32 signal maps (networkId -> signalId -> int32)
  private readRed = new Map<number, Map<string, number>>();
  private writeRed = new Map<number, Map<string, number>>();
  private readGreen = new Map<number, Map<string, number>>();
  private writeGreen = new Map<number, Map<string, number>>();

  // Persistent 1-tick output buffer per combinator machineId
  private readonly combinatorLastOutput = new Map<number, Map<string, number>>();
  private readonly combinatorNextOutput = new Map<number, Map<string, number>>();
  private readonly randomPickCache = new Map<number, { tick: number; signal: string; value: number }>();

  // Scratch containers reused per machine evaluation (zero per-tick allocations)
  private readonly combinedSignalScratch = new Map<string, number>();
  private readonly eachKeysScratch = new Set<string>();
  private readonly decodeScratch = { itemId: '', quality: 'normal' as CapytorioQualityId };
  private readonly fluidReadoutScratch = { fluidId: null as string | null, amount: 0 };
  private readonly beeStatsScratch = {
    availableLogistic: 0,
    totalLogistic: 0,
    availableConstruction: 0,
    totalConstruction: 0,
  };
  private readonly beltPulsePrevUids = new Map<number, Set<number>>();
  private readonly beltPulseCurUids = new Map<number, Set<number>>();
  private emitScratchMachineId = 0;
  private readonly emitScratchCb = (signalKey: string, count: number): void => {
    const val = Math.floor(count);
    if (val > 0 && signalKey) {
      this.emitFromMachine(this.emitScratchMachineId, signalKey, val, false);
    }
  };
  private readonly selectorEntryPool: Array<{ key: string; value: number }> = [];
  private readonly selectorEntriesScratch: Array<{ key: string; value: number }> = [];
  private accumOutRecord: Record<string, number> | null = null;
  private accumActiveKeys: string[] | null = null;
  private readonly accumEntryCb = (value: number, signalId: string): void => {
    if (value === 0) return;
    const rec = this.accumOutRecord!;
    const prev = rec[signalId];
    if (prev === undefined) {
      rec[signalId] = value | 0;
      this.accumActiveKeys!.push(signalId);
    } else {
      rec[signalId] = (prev + value) | 0;
    }
  };
  private topologyDirty = true;
  private needsEmptyCircuitReset = true;
  private circuitWireCount = 0;

  public hasAnyCircuitWires(): boolean {
    return this.circuitWireCount > 0;
  }
  private tickCounter = 0;
  private readonly speakerPrevActive = new Map<number, boolean>();
  private readonly speakerPrevNote = new Map<number, number>();
  private readonly speakerEvents: SpeakerAlertEvent[] = [];
  private readonly powerSwitchPrevClosed = new Map<number, boolean>();
  private powerSwitchStateChanged = false;

  public markDirty(): void {
    this.topologyDirty = true;
  }

  public getTickCounter(): number {
    return this.tickCounter;
  }

  public consumePowerSwitchDirty(): boolean {
    const dirty = this.powerSwitchStateChanged;
    this.powerSwitchStateChanged = false;
    return dirty;
  }

  public drainSpeakerEvents(out: SpeakerAlertEvent[] = []): SpeakerAlertEvent[] {
    out.length = 0;
    for (let i = 0; i < this.speakerEvents.length; i++) {
      out.push(this.speakerEvents[i]);
    }
    this.speakerEvents.length = 0;
    return out;
  }

  public triggerSpeakerTest(
    machineId: number,
    gx: number,
    gz: number,
    cfg?: SpeakerConfig,
    noteMidiOverride?: number
  ): SpeakerAlertEvent {
    const resolvedMidi =
      typeof noteMidiOverride === 'number' && Number.isFinite(noteMidiOverride)
        ? noteMidiOverride
        : (cfg?.noteMidi ?? 69);
    return {
      machineId,
      gx,
      gz,
      noteMidi: Math.max(24, Math.min(108, Math.round(resolvedMidi))),
      instrumentId: normalizeSpeakerInstrumentId(cfg?.instrumentId),
      alertMessage: (cfg?.alertMessage ?? '').trim() || 'Factory alert chime',
      globalPlayback: cfg?.globalPlayback !== false,
    };
  }

  public getCopperWireLinks(): readonly CircuitWireLink[] {
    this.copperWireLinksScratch.length = 0;
    for (let i = 0; i < this.wires.length; i++) {
      const w = this.wires[i];
      if (w.color === 'copper') {
        this.copperWireLinksScratch.push(w);
      }
    }
    return this.copperWireLinksScratch;
  }

  public connectWire(
    machineIdA: number,
    machineIdB: number,
    color: CircuitWireColor,
    connectorA?: FactorioWireConnectorId,
    connectorB?: FactorioWireConnectorId
  ): boolean {
    if (machineIdA === machineIdB) {
      // Allow self-wiring ONLY across distinct combinator input/output terminals (e.g. 1-tick clock loop 3 -> 1)
      if (
        color === 'copper' ||
        connectorA === undefined ||
        connectorB === undefined ||
        connectorA === connectorB
      ) {
        return false;
      }
    }
    let lo = machineIdA;
    let hi = machineIdB;
    let connLo = connectorA;
    let connHi = connectorB;
    if (machineIdA > machineIdB || (machineIdA === machineIdB && (connectorA ?? 0) > (connectorB ?? 0))) {
      lo = machineIdB;
      hi = machineIdA;
      connLo = connectorB;
      connHi = connectorA;
    }
    for (let i = 0; i < this.wires.length; i++) {
      const w = this.wires[i];
      if (
        w.machineIdA === lo &&
        w.machineIdB === hi &&
        w.color === color &&
        w.connectorA === connLo &&
        w.connectorB === connHi
      ) {
        return false;
      }
    }
    const link: CircuitWireLink = { machineIdA: lo, machineIdB: hi, color };
    if (connLo !== undefined) link.connectorA = connLo;
    if (connHi !== undefined) link.connectorB = connHi;
    this.wires.push(link);
    if (color !== 'copper') {
      this.circuitWireCount++;
      this.topologyDirty = true;
    }
    return true;
  }

  public disconnectWire(
    machineIdA: number,
    machineIdB: number,
    color: CircuitWireColor,
    connectorA?: FactorioWireConnectorId,
    connectorB?: FactorioWireConnectorId
  ): boolean {
    let lo = machineIdA;
    let hi = machineIdB;
    let connLo = connectorA;
    let connHi = connectorB;
    if (machineIdA > machineIdB || (machineIdA === machineIdB && (connectorA ?? 0) > (connectorB ?? 0))) {
      lo = machineIdB;
      hi = machineIdA;
      connLo = connectorB;
      connHi = connectorA;
    }
    for (let i = 0; i < this.wires.length; i++) {
      const w = this.wires[i];
      const matchConn =
        connectorA === undefined && connectorB === undefined
          ? true
          : w.connectorA === connLo && w.connectorB === connHi;
      if (w.machineIdA === lo && w.machineIdB === hi && w.color === color && matchConn) {
        this.wires.splice(i, 1);
        if (w.color !== 'copper') {
          this.circuitWireCount = Math.max(0, this.circuitWireCount - 1);
          this.topologyDirty = true;
        }
        return true;
      }
    }
    return false;
  }

  public removeMachineWires(machineId: number): void {
    let removedCircuit = false;
    for (let i = this.wires.length - 1; i >= 0; i--) {
      const w = this.wires[i];
      if (w.machineIdA === machineId || w.machineIdB === machineId) {
        this.wires.splice(i, 1);
        if (w.color !== 'copper') {
          this.circuitWireCount = Math.max(0, this.circuitWireCount - 1);
          removedCircuit = true;
        }
      }
    }
    this.combinatorLastOutput.delete(machineId);
    this.combinatorNextOutput.delete(machineId);
    this.randomPickCache.delete(machineId);
    this.speakerPrevActive.delete(machineId);
    this.speakerPrevNote.delete(machineId);
    this.powerSwitchPrevClosed.delete(machineId);
    this.beltPulsePrevUids.delete(machineId);
    this.beltPulseCurUids.delete(machineId);
    if (removedCircuit) this.topologyDirty = true;
  }

  public clearAllWires(): void {
    this.wires.length = 0;
    this.circuitWireCount = 0;
    this.redNetworkByMachine.clear();
    this.greenNetworkByMachine.clear();
    this.redOutputNetworkByMachine.clear();
    this.greenOutputNetworkByMachine.clear();
    this.readRed.clear();
    this.writeRed.clear();
    this.readGreen.clear();
    this.writeGreen.clear();
    this.combinatorLastOutput.clear();
    this.combinatorNextOutput.clear();
    this.randomPickCache.clear();
    this.speakerPrevActive.clear();
    this.speakerPrevNote.clear();
    this.powerSwitchPrevClosed.clear();
    this.beltPulsePrevUids.clear();
    this.beltPulseCurUids.clear();
    this.speakerEvents.length = 0;
    this.powerSwitchStateChanged = false;
    this.topologyDirty = true;
  }

  public getNetworkIdForMachine(machineId: number, color: CircuitWireColor): number {
    if (color === 'copper') return 0;
    return (color === 'red' ? this.redNetworkByMachine : this.greenNetworkByMachine).get(machineId) ?? 0;
  }

  public getOutputNetworkIdForMachine(machineId: number, color: 'red' | 'green'): number {
    const outMap = color === 'red' ? this.redOutputNetworkByMachine : this.greenOutputNetworkByMachine;
    const inMap = color === 'red' ? this.redNetworkByMachine : this.greenNetworkByMachine;
    return outMap.get(machineId) ?? inMap.get(machineId) ?? 0;
  }

  public getSignalsForMachine(
    machineId: number,
    out: Map<string, number> = new Map()
  ): Map<string, number> {
    out.clear();
    const redNet = this.redNetworkByMachine.get(machineId);
    if (redNet) {
      const m = this.readRed.get(redNet);
      if (m) {
        for (const [k, v] of m) {
          if (v !== 0) out.set(k, v);
        }
      }
    }
    const greenNet = this.greenNetworkByMachine.get(machineId);
    if (greenNet) {
      const m = this.readGreen.get(greenNet);
      if (m) {
        for (const [k, v] of m) {
          const sum = ((out.get(k) ?? 0) + v) | 0;
          if (sum === 0) out.delete(k);
          else out.set(k, sum);
        }
      }
    }
    return out;
  }

  public hasCircuitWire(machineId: number): boolean {
    if (
      this.redNetworkByMachine.has(machineId) ||
      this.greenNetworkByMachine.has(machineId) ||
      this.redOutputNetworkByMachine.has(machineId) ||
      this.greenOutputNetworkByMachine.has(machineId)
    ) {
      return true;
    }
    for (let i = 0; i < this.wires.length; i++) {
      const w = this.wires[i];
      if (w.color !== 'copper' && (w.machineIdA === machineId || w.machineIdB === machineId)) {
        return true;
      }
    }
    return false;
  }

  public getSignalValueForMachine(machineId: number, signalId: string): number {
    let sum = 0;
    const redNet = this.redNetworkByMachine.get(machineId);
    if (redNet) {
      sum = (sum + (this.readRed.get(redNet)?.get(signalId) ?? 0)) | 0;
    }
    const greenNet = this.greenNetworkByMachine.get(machineId);
    if (greenNet) {
      sum = (sum + (this.readGreen.get(greenNet)?.get(signalId) ?? 0)) | 0;
    }
    return sum;
  }

  public accumulateNetworkSignalsToRecord(
    networkId: number,
    color: CircuitWireColor,
    outRecord: Record<string, number>,
    activeKeys: string[]
  ): void {
    if (networkId <= 0 || color === 'copper') return;
    const netMap = (color === 'red' ? this.readRed : this.readGreen).get(networkId);
    if (!netMap || netMap.size === 0) return;
    this.accumOutRecord = outRecord;
    this.accumActiveKeys = activeKeys;
    netMap.forEach(this.accumEntryCb);
    this.accumOutRecord = null;
    this.accumActiveKeys = null;
  }

  private rebuildTopology(machines: ReadonlyArray<CircuitMachineRef>): void {
    this.redNetworkByMachine.clear();
    this.greenNetworkByMachine.clear();
    this.redOutputNetworkByMachine.clear();
    this.greenOutputNetworkByMachine.clear();

    // Track which active combinators use explicit Factorio 2.0 input (1/2) vs output (3/4) terminals.
    // Legacy connector-less links keep unified input/output terminals for 100% backward compatibility.
    const splitTerminals = new Set<number>();
    const activeCombinatorIds = new Set<number>();
    for (let i = 0; i < machines.length; i++) {
      const v = machines[i].variantItemId;
      if (v === 'arithmetic_combinator' || v === 'decider_combinator' || v === 'selector_combinator') {
        activeCombinatorIds.add(machines[i].id);
      }
    }
    for (let i = 0; i < this.wires.length; i++) {
      const w = this.wires[i];
      if (w.color === 'copper') continue;
      if ((w.connectorA === 3 || w.connectorA === 4) && activeCombinatorIds.has(w.machineIdA)) {
        splitTerminals.add(w.machineIdA);
      }
      if ((w.connectorB === 3 || w.connectorB === 4) && activeCombinatorIds.has(w.machineIdB)) {
        splitTerminals.add(w.machineIdB);
      }
    }

    const buildColor = (
      color: 'red' | 'green',
      inMap: Map<number, number>,
      outMap: Map<number, number>
    ) => {
      const parent = new Map<number, number>();
      const find = (x: number): number => {
        let r = x;
        while (parent.has(r) && parent.get(r)! !== r) {
          r = parent.get(r)!;
        }
        let cur = x;
        while (parent.has(cur) && parent.get(cur)! !== r) {
          const nxt = parent.get(cur)!;
          parent.set(cur, r);
          cur = nxt;
        }
        return r;
      };
      const union = (a: number, b: number) => {
        if (!parent.has(a)) parent.set(a, a);
        if (!parent.has(b)) parent.set(b, b);
        const ra = find(a);
        const rb = find(b);
        if (ra !== rb) parent.set(rb, ra);
      };
      // Encode node key: machineId * 2 + (isOutputTerminal ? 1 : 0)
      const endpointKey = (machineId: number, connector: FactorioWireConnectorId | undefined): number => {
        const isOut = splitTerminals.has(machineId) && (connector === 3 || connector === 4);
        return machineId * 2 + (isOut ? 1 : 0);
      };

      for (let i = 0; i < this.wires.length; i++) {
        const w = this.wires[i];
        if (w.color !== color) continue;
        union(endpointKey(w.machineIdA, w.connectorA), endpointKey(w.machineIdB, w.connectorB));
      }

      // Wireless Radar per-surface channel: connect all powered radars on the surface
      let firstRadarKey = -1;
      for (let i = 0; i < machines.length; i++) {
        const m = machines[i];
        if (m.variantItemId === 'radar' && (m.powerSatisfaction01 ?? 1) > 0) {
          const rk = m.id * 2;
          if (firstRadarKey < 0) {
            firstRadarKey = rk;
            if (!parent.has(rk)) parent.set(rk, rk);
          } else {
            union(firstRadarKey, rk);
          }
        }
      }

      // Assign dense network IDs (1..K)
      const rootToNetId = new Map<number, number>();
      let nextNetId = 1;
      for (const nodeKey of parent.keys()) {
        const r = find(nodeKey);
        let netId = rootToNetId.get(r);
        if (netId === undefined) {
          netId = nextNetId++;
          rootToNetId.set(r, netId);
        }
        const isOut = (nodeKey & 1) === 1;
        const machineId = Math.floor(nodeKey / 2);
        if (isOut) {
          outMap.set(machineId, netId);
        } else {
          inMap.set(machineId, netId);
          if (!splitTerminals.has(machineId)) {
            outMap.set(machineId, netId);
          }
        }
      }
    };

    buildColor('red', this.redNetworkByMachine, this.redOutputNetworkByMachine);
    buildColor('green', this.greenNetworkByMachine, this.greenOutputNetworkByMachine);
    this.topologyDirty = false;
  }

  private addSignalToNet(
    targetMap: Map<number, Map<string, number>>,
    netId: number,
    signalId: string,
    delta: number
  ): void {
    const d = toInt32(delta);
    if (d === 0 || netId <= 0) return;
    let sigs = targetMap.get(netId);
    if (!sigs) {
      sigs = new Map<string, number>();
      targetMap.set(netId, sigs);
    }
    const next = ((sigs.get(signalId) ?? 0) + d) | 0;
    if (next === 0) sigs.delete(signalId);
    else sigs.set(signalId, next);
  }

  private emitFromMachine(
    machineId: number,
    signalId: string,
    count: number,
    useOutputTerminal: boolean = false
  ): void {
    const redNet = useOutputTerminal
      ? this.redOutputNetworkByMachine.get(machineId)
      : this.redNetworkByMachine.get(machineId);
    if (redNet) this.addSignalToNet(this.writeRed, redNet, signalId, count);
    const greenNet = useOutputTerminal
      ? this.greenOutputNetworkByMachine.get(machineId)
      : this.greenNetworkByMachine.get(machineId);
    if (greenNet) this.addSignalToNet(this.writeGreen, greenNet, signalId, count);
  }

  private readMaskedSignal(
    signalId: string,
    mask: WireNetworkMask | undefined,
    redMap: Map<string, number> | undefined,
    greenMap: Map<string, number> | undefined,
    combinedMap: Map<string, number>
  ): number {
    if (!mask || (mask.red && mask.green)) {
      return combinedMap.get(signalId) ?? 0;
    }
    if (mask.red) {
      return redMap?.get(signalId) ?? 0;
    }
    if (mask.green) {
      return greenMap?.get(signalId) ?? 0;
    }
    return 0;
  }

  private getMaskedMap(
    mask: WireNetworkMask | undefined,
    redMap: Map<string, number> | undefined,
    greenMap: Map<string, number> | undefined,
    combinedMap: Map<string, number>
  ): Map<string, number> | undefined {
    if (!mask || (mask.red && mask.green)) return combinedMap;
    if (mask.red) return redMap;
    if (mask.green) return greenMap;
    return undefined;
  }

  public evaluateCondition(
    cond: CircuitConditionConfig,
    signals: Map<string, number>,
    redMap?: Map<string, number>,
    greenMap?: Map<string, number>,
    eachKey?: string
  ): boolean {
    const rhs =
      cond.rightSignal && cond.rightSignal.length > 0
        ? this.readMaskedSignal(cond.rightSignal, cond.rightNetworks, redMap, greenMap, signals)
        : toInt32(cond.rightConstant ?? 0);

    if (cond.leftSignal === SIGNAL_EACH && eachKey !== undefined) {
      const lhs = this.readMaskedSignal(eachKey, cond.leftNetworks, redMap, greenMap, signals);
      return compareInt32(lhs, cond.comparator, rhs);
    }

    if (cond.leftSignal === SIGNAL_ANYTHING) {
      const src = this.getMaskedMap(cond.leftNetworks, redMap, greenMap, signals);
      if (!src) return false;
      for (const v of src.values()) {
        if (v !== 0 && compareInt32(v, cond.comparator, rhs)) return true;
      }
      return false;
    }
    if (cond.leftSignal === SIGNAL_EVERYTHING) {
      const src = this.getMaskedMap(cond.leftNetworks, redMap, greenMap, signals);
      if (!src) return true;
      for (const v of src.values()) {
        if (v !== 0 && !compareInt32(v, cond.comparator, rhs)) return false;
      }
      return true;
    }
    const lhs = this.readMaskedSignal(cond.leftSignal, cond.leftNetworks, redMap, greenMap, signals);
    return compareInt32(lhs, cond.comparator, rhs);
  }

  private evalDeciderConditionsDnf(
    conditions: ReadonlyArray<CircuitConditionConfig>,
    signals: Map<string, number>,
    redMap: Map<string, number> | undefined,
    greenMap: Map<string, number> | undefined,
    eachKey: string | undefined
  ): boolean {
    let groupPassed = this.evaluateCondition(conditions[0], signals, redMap, greenMap, eachKey);
    for (let c = 1; c < conditions.length; c++) {
      const cond = conditions[c];
      if (cond.logicOp === 'OR') {
        if (groupPassed) return true;
        groupPassed = this.evaluateCondition(cond, signals, redMap, greenMap, eachKey);
      } else if (groupPassed) {
        groupPassed = this.evaluateCondition(cond, signals, redMap, greenMap, eachKey);
      }
    }
    return groupPassed;
  }

  private evaluateDeciderCombinator(
    cfg: DeciderCombinatorConfig,
    signals: Map<string, number>,
    redMap: Map<string, number> | undefined,
    greenMap: Map<string, number> | undefined,
    nextOut: Map<string, number>
  ): void {
    if (cfg.conditions.length === 0) return;

    let hasEach = false;
    for (let c = 0; c < cfg.conditions.length; c++) {
      if (cfg.conditions[c].leftSignal === SIGNAL_EACH) {
        hasEach = true;
        break;
      }
    }

    if (hasEach) {
      const keys = this.eachKeysScratch;
      keys.clear();
      for (let c = 0; c < cfg.conditions.length; c++) {
        const cond = cfg.conditions[c];
        if (cond.leftSignal !== SIGNAL_EACH) continue;
        const src = this.getMaskedMap(cond.leftNetworks, redMap, greenMap, signals);
        if (!src) continue;
        for (const [sigId, val] of src) {
          if (val !== 0) keys.add(sigId);
        }
      }
      for (const eachKey of keys) {
        if (!this.evalDeciderConditionsDnf(cfg.conditions, signals, redMap, greenMap, eachKey)) {
          continue;
        }
        for (let o = 0; o < cfg.outputs.length; o++) {
          const outSpec = cfg.outputs[o];
          if (!outSpec.signal || outSpec.signal === SIGNAL_ANYTHING) continue;
          const constVal = toInt32(outSpec.constantValue ?? 1);
          if (outSpec.signal === SIGNAL_EACH) {
            const val = outSpec.copyCountFromInput
              ? this.readMaskedSignal(eachKey, outSpec.networks, redMap, greenMap, signals)
              : constVal;
            if (val !== 0) {
              const nextVal = ((nextOut.get(eachKey) ?? 0) + val) | 0;
              if (nextVal === 0) nextOut.delete(eachKey);
              else nextOut.set(eachKey, nextVal);
            }
          } else if (outSpec.signal === SIGNAL_EVERYTHING) {
            const src = this.getMaskedMap(outSpec.networks, redMap, greenMap, signals);
            if (!src) continue;
            for (const [sigId, val] of src) {
              if (val !== 0) {
                const add = outSpec.copyCountFromInput ? val : constVal;
                const nextVal = ((nextOut.get(sigId) ?? 0) + add) | 0;
                if (nextVal === 0) nextOut.delete(sigId);
                else nextOut.set(sigId, nextVal);
              }
            }
          } else {
            const val = outSpec.copyCountFromInput
              ? this.readMaskedSignal(eachKey, outSpec.networks, redMap, greenMap, signals)
              : constVal;
            if (val !== 0) {
              const nextVal = ((nextOut.get(outSpec.signal) ?? 0) + val) | 0;
              if (nextVal === 0) nextOut.delete(outSpec.signal);
              else nextOut.set(outSpec.signal, nextVal);
            }
          }
        }
      }
      return;
    }

    if (!this.evalDeciderConditionsDnf(cfg.conditions, signals, redMap, greenMap, undefined)) {
      return;
    }

    for (let o = 0; o < cfg.outputs.length; o++) {
      const outSpec = cfg.outputs[o];
      if (
        !outSpec.signal ||
        outSpec.signal === SIGNAL_ANYTHING ||
        outSpec.signal === SIGNAL_EACH
      ) {
        continue;
      }
      const constVal = toInt32(outSpec.constantValue ?? 1);
      if (outSpec.signal === SIGNAL_EVERYTHING) {
        const src = this.getMaskedMap(outSpec.networks, redMap, greenMap, signals);
        if (!src) continue;
        for (const [sigId, val] of src) {
          if (val !== 0) {
            const add = outSpec.copyCountFromInput ? val : constVal;
            const nextVal = ((nextOut.get(sigId) ?? 0) + add) | 0;
            if (nextVal === 0) nextOut.delete(sigId);
            else nextOut.set(sigId, nextVal);
          }
        }
      } else {
        const val = outSpec.copyCountFromInput
          ? this.readMaskedSignal(outSpec.signal, outSpec.networks, redMap, greenMap, signals)
          : constVal;
        if (val !== 0) {
          const nextVal = ((nextOut.get(outSpec.signal) ?? 0) + val) | 0;
          if (nextVal === 0) nextOut.delete(outSpec.signal);
          else nextOut.set(outSpec.signal, nextVal);
        }
      }
    }
  }

  /**
   * Advances the circuit network by 1 deterministic logic tick:
   * 1. Publishes constant combinators, entity sensors (belts, crafters, beeports, reactors, drills),
   *    and prior-tick combinator outputs onto wire networks.
   * 2. Evaluates all Arithmetic, Decider 2.0, and Selector combinators against the newly published network state
   *    into `combinatorNextOutput` (taking effect on the NEXT tick -> authentic 1-tick delay).
   * 3. Updates entity `circuitEnabled`, crafting `setRecipe`, `small_lamp` RGB, speakers, and display panels.
   */
  private resetUnwiredMachineState(m: CircuitMachineRef): void {
    m.circuitEnabled = true;
    if (m.variantItemId === 'power_switch') {
      const prevCirc = this.powerSwitchPrevClosed.get(m.id);
      if (prevCirc === false) {
        this.powerSwitchStateChanged = true;
      }
      this.powerSwitchPrevClosed.set(m.id, true);
    } else if (m.variantItemId === 'programmable_speaker') {
      m.speakerActive = false;
      this.speakerPrevActive.set(m.id, false);
    } else if (m.variantItemId === 'display_panel') {
      m.activeDisplayIcon = m.displayPanelConfig?.iconItemId;
      m.activeDisplayLabel = m.displayPanelConfig?.label;
    }
  }

  public stepTick(
    machines: ReadonlyArray<CircuitMachineRef>,
    readMachineFluidSegment?: (
      machineId: number,
      out: { fluidId: string | null; amount: number }
    ) => boolean,
    extraEmissions?: ReadonlyArray<CircuitExternalEmission>,
    callbacks?: CircuitStepCallbacks
  ): void {
    this.tickCounter++;
    if (this.circuitWireCount === 0) {
      this.topologyDirty = false;
      if (!this.needsEmptyCircuitReset) {
        return;
      }
      for (const m of this.writeRed.values()) m.clear();
      for (const m of this.writeGreen.values()) m.clear();
      for (const m of this.readRed.values()) m.clear();
      for (const m of this.readGreen.values()) m.clear();
      for (let i = 0; i < machines.length; i++) {
        this.resetUnwiredMachineState(machines[i]);
      }
      this.needsEmptyCircuitReset = false;
      return;
    }
    if (this.topologyDirty) {
      this.rebuildTopology(machines);
    }

    // Clear write buffers while reusing inner maps
    for (const m of this.writeRed.values()) m.clear();
    for (const m of this.writeGreen.values()) m.clear();
    this.needsEmptyCircuitReset = true;

    // 1. Publish sources onto write buffers
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      const hasInputWire =
        this.redNetworkByMachine.has(m.id) || this.greenNetworkByMachine.has(m.id);
      const hasOutputWire =
        this.redOutputNetworkByMachine.has(m.id) || this.greenOutputNetworkByMachine.has(m.id);
      if (!hasInputWire && !hasOutputWire) continue;

      const cb = m.circuitBehavior;
      this.emitScratchMachineId = m.id;

      if (m.variantItemId === 'constant_combinator') {
        const cfg = m.constantConfig;
        if (cfg && cfg.enabled) {
          for (let s = 0; s < cfg.signals.length; s++) {
            const sig = cfg.signals[s];
            if (sig.signal && sig.count !== 0) {
              this.emitFromMachine(m.id, sig.signal, sig.count, false);
            }
          }
        }
      } else if (isCombinatorVariant(m.variantItemId)) {
        // Emit previous tick's computed combinator output onto output terminals (1-tick latency)
        const lastOut = this.combinatorLastOutput.get(m.id);
        if (lastOut) {
          for (const [sigId, val] of lastOut) {
            this.emitFromMachine(m.id, sigId, val, true);
          }
        }
      }

      // FFF-442 Direct Pipe / Pipe-to-Ground / Storage Tank fluid segment readout
      const isDirectFluidSensor =
        m.variantItemId === 'pipe' ||
        m.variantItemId === 'pipe_to_ground' ||
        m.variantItemId === 'storage_tank';
      const isAssembler = m.type === 'assembler';
      const isBeltOrTunnel = m.type === 'belt' || m.type === 'tunnel';
      const isBeeport = m.variantItemId === 'beeport';
      const isThermalSource =
        m.variantItemId === 'nuclear_reactor' || m.variantItemId === 'heating_tower';
      const isDrillOrPumpjack =
        m.type === 'drill' && m.variantItemId !== 'offshore_pump';

      if (
        readMachineFluidSegment &&
        (isDirectFluidSensor
          ? cb?.readContents !== false
          : Boolean(cb?.readContents) && !isAssembler)
      ) {
        if (
          readMachineFluidSegment(m.id, this.fluidReadoutScratch) &&
          this.fluidReadoutScratch.fluidId
        ) {
          const fluidAmt = Math.floor(this.fluidReadoutScratch.amount);
          if (fluidAmt > 0) {
            this.emitFromMachine(m.id, this.fluidReadoutScratch.fluidId, fluidAmt);
          }
        }
      }

      // Belt Reader 2.0: Pulse, Hold (single tile), or Whole belt (contiguous belt + underground spans)
      if (isBeltOrTunnel && cb?.readContents) {
        const mode = cb.beltReadMode ?? 'hold';
        if (mode === 'whole_belt' && callbacks?.forEachWholeBeltItem) {
          callbacks.forEachWholeBeltItem(m.id, this.emitScratchCb);
        } else if (mode === 'pulse') {
          let prevSet = this.beltPulsePrevUids.get(m.id);
          if (!prevSet) {
            prevSet = new Set<number>();
            this.beltPulsePrevUids.set(m.id, prevSet);
          }
          let curSet = this.beltPulseCurUids.get(m.id);
          if (!curSet) {
            curSet = new Set<number>();
            this.beltPulseCurUids.set(m.id, curSet);
          }
          curSet.clear();
          if (m.beltItems && m.beltItems.length > 0) {
            for (let b = 0; b < m.beltItems.length; b++) {
              const bi = m.beltItems[b];
              const uid = bi.uid ?? -(b + 1);
              curSet.add(uid);
              if (!prevSet.has(uid)) {
                const key = encodeQualityItemKey(bi.item, bi.quality);
                this.emitFromMachine(m.id, key, bi.stackCount ?? 1);
              }
            }
          }
          // Swap prev/cur sets in-place (zero allocation)
          this.beltPulsePrevUids.set(m.id, curSet);
          this.beltPulseCurUids.set(m.id, prevSet);
        } else if (m.beltItems && m.beltItems.length > 0) {
          for (let b = 0; b < m.beltItems.length; b++) {
            const bi = m.beltItems[b];
            const key = encodeQualityItemKey(bi.item, bi.quality);
            this.emitFromMachine(m.id, key, bi.stackCount ?? 1);
          }
        }
      }

      // Beeport 2.0: Read logistic network contents, bee statistics (X/Y/Z/T), or both simultaneously
      if (isBeeport && (cb?.readContents || cb?.beeportReadMode)) {
        const mode = cb?.beeportReadMode ?? 'logistic_contents';
        if ((mode === 'bee_stats' || mode === 'both') && callbacks?.readBeeportStats) {
          if (callbacks.readBeeportStats(m.id, this.beeStatsScratch)) {
            const sigAvailLog = cb?.availableLogisticSignal || 'signal_X';
            const sigTotalLog = cb?.totalLogisticSignal || 'signal_Y';
            const sigAvailCon = cb?.availableConstructionSignal || 'signal_Z';
            const sigTotalCon = cb?.totalConstructionSignal || 'signal_T';
            if (this.beeStatsScratch.availableLogistic > 0) {
              this.emitFromMachine(m.id, sigAvailLog, this.beeStatsScratch.availableLogistic);
            }
            if (this.beeStatsScratch.totalLogistic > 0) {
              this.emitFromMachine(m.id, sigTotalLog, this.beeStatsScratch.totalLogistic);
            }
            if (this.beeStatsScratch.availableConstruction > 0) {
              this.emitFromMachine(m.id, sigAvailCon, this.beeStatsScratch.availableConstruction);
            }
            if (this.beeStatsScratch.totalConstruction > 0) {
              this.emitFromMachine(m.id, sigTotalCon, this.beeStatsScratch.totalConstruction);
            }
          }
        }
        if ((mode === 'logistic_contents' || mode === 'both') && callbacks?.forEachBeeportLogisticItem) {
          callbacks.forEachBeeportLogisticItem(m.id, this.emitScratchCb);
        }
      }

      // Nuclear Reactor & Heating Tower 2.0: Read temperature (T in C) & Read fuel (buffered + burning)
      if (isThermalSource && cb) {
        if (cb.readTemperature) {
          const tempSig = cb.temperatureSignal || 'signal_T';
          const tempC = Math.floor(m.temperatureC ?? 15);
          if (tempC !== 0) {
            this.emitFromMachine(m.id, tempSig, tempC);
          }
        }
        if (cb.readFuel) {
          if (m.inputBuffer) {
            for (const k in m.inputBuffer) {
              const qty = Math.floor(m.inputBuffer[k] ?? 0);
              if (qty > 0) this.emitFromMachine(m.id, k, qty);
            }
          }
          if ((m.fuelTimer ?? 0) > 0) {
            const burningFuel =
              m.activeFuelItemId ??
              (m.variantItemId === 'nuclear_reactor' ? 'uranium_fuel_cell' : null);
            if (burningFuel) {
              this.emitFromMachine(m.id, burningFuel, 1);
            }
          }
        }
      }

      // Mining Drill & Pumpjack 2.0: Read resources (this_miner vs entire_patch)
      if (isDrillOrPumpjack && cb?.readResources && callbacks?.forEachDrillResource) {
        callbacks.forEachDrillResource(
          m,
          cb.resourceReadMode ?? 'this_miner',
          this.emitScratchCb
        );
      }

      // Crafting Machine 2.0 modes: Read ingredients, Read working, Read recipe finished, Read contents (incl. fluids)
      if (isAssembler && cb) {
        if (cb.readIngredients && callbacks?.forEachRecipeIngredient) {
          callbacks.forEachRecipeIngredient(m, this.emitScratchCb);
        }
        if (cb.readWorking && m.circuitIsWorking) {
          this.emitFromMachine(m.id, cb.workingSignal || 'signal_W', 1);
        }
        if (cb.readRecipeFinished && m.circuitRecipeFinishedPulse) {
          this.emitFromMachine(m.id, cb.recipeFinishedSignal || 'signal_F', 1);
        }
        if (cb.readContents) {
          if (callbacks?.forEachMachineFluidBox) {
            callbacks.forEachMachineFluidBox(m.id, this.emitScratchCb);
          }
          if (
            cb.readContentsIncludeInCrafting &&
            m.circuitIsWorking &&
            callbacks?.forEachRecipeIngredient
          ) {
            callbacks.forEachRecipeIngredient(m, this.emitScratchCb);
          }
        }
      }

      // Generic entity contents readout (chests, furnaces, assemblers, inserters, etc.)
      // Beeports use logistic_contents/bee_stats; Belts use Pulse/Hold/Whole belt; Thermal sources with readFuel avoid double counting inputBuffer
      if (cb?.readContents && !isBeeport && !isBeltOrTunnel) {
        if (m.inputBuffer && !(isThermalSource && cb.readFuel)) {
          for (const k in m.inputBuffer) {
            const qty = m.inputBuffer[k] ?? 0;
            if (qty > 0) this.emitFromMachine(m.id, k, Math.floor(qty));
          }
        }
        if (m.outputBuffer) {
          for (const k in m.outputBuffer) {
            const qty = m.outputBuffer[k] ?? 0;
            if (qty > 0) this.emitFromMachine(m.id, k, Math.floor(qty));
          }
        }
        if (m.beltItems && m.beltItems.length > 0) {
          for (let b = 0; b < m.beltItems.length; b++) {
            const bi = m.beltItems[b];
            const key = encodeQualityItemKey(bi.item, bi.quality);
            this.emitFromMachine(m.id, key, bi.stackCount ?? 1);
          }
        }
      }
    }

    // 1b. Publish external emissions (e.g. wired Train Stops emitting contents, T, C)
    if (extraEmissions && extraEmissions.length > 0) {
      for (let i = 0; i < extraEmissions.length; i++) {
        const em = extraEmissions[i];
        const hasWire =
          this.redNetworkByMachine.has(em.machineId) ||
          this.greenNetworkByMachine.has(em.machineId);
        if (!hasWire) continue;
        const sigs = em.signals;
        for (let s = 0; s < sigs.length; s++) {
          const entry = sigs[s];
          if (entry.signal && entry.value !== 0) {
            this.emitFromMachine(em.machineId, entry.signal, entry.value | 0, false);
          }
        }
      }
    }

    // Swap read/write network buffers
    const prevRed = this.readRed;
    this.readRed = this.writeRed;
    this.writeRed = prevRed;
    const prevGreen = this.readGreen;
    this.readGreen = this.writeGreen;
    this.writeGreen = prevGreen;

    // 2. Evaluate active combinators for next tick + entity control behaviors
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      const hasInputWire =
        this.redNetworkByMachine.has(m.id) || this.greenNetworkByMachine.has(m.id);
      const hasOutputWire =
        this.redOutputNetworkByMachine.has(m.id) || this.greenOutputNetworkByMachine.has(m.id);
      if (!hasInputWire && !(isCombinatorVariant(m.variantItemId) && hasOutputWire)) {
        this.resetUnwiredMachineState(m);
        continue;
      }

      const signals = this.getSignalsForMachine(m.id, this.combinedSignalScratch);
      const redNetId = this.redNetworkByMachine.get(m.id);
      const greenNetId = this.greenNetworkByMachine.get(m.id);
      const redMap = redNetId ? this.readRed.get(redNetId) : undefined;
      const greenMap = greenNetId ? this.readGreen.get(greenNetId) : undefined;

      if (m.variantItemId === 'arithmetic_combinator' && m.arithmeticConfig) {
        const nextOut = this.getOrCreateCombinatorNextMap(m.id);
        nextOut.clear();
        if ((m.powerSatisfaction01 ?? 1) > 0) {
          const cfg = m.arithmeticConfig;
          const rhs =
            cfg.rightSignal && cfg.rightSignal.length > 0
              ? signals.get(cfg.rightSignal) ?? 0
              : toInt32(cfg.rightConstant ?? 0);
          if (cfg.leftSignal === SIGNAL_EACH) {
            for (const [sigId, val] of signals) {
              const res = computeArithmeticInt32(val, cfg.operation, rhs);
              if (res !== 0) {
                const targetSig = cfg.outputSignal === SIGNAL_EACH ? sigId : cfg.outputSignal;
                nextOut.set(targetSig, ((nextOut.get(targetSig) ?? 0) + res) | 0);
              }
            }
          } else {
            const lhs =
              cfg.leftSignal && cfg.leftSignal.length > 0
                ? signals.get(cfg.leftSignal) ?? 0
                : toInt32(cfg.leftConstant ?? 0);
            const res = computeArithmeticInt32(lhs, cfg.operation, rhs);
            if (res !== 0 && cfg.outputSignal) {
              nextOut.set(cfg.outputSignal, res);
            }
          }
        }
      } else if (m.variantItemId === 'decider_combinator' && m.deciderConfig) {
        const nextOut = this.getOrCreateCombinatorNextMap(m.id);
        nextOut.clear();
        if ((m.powerSatisfaction01 ?? 1) > 0) {
          this.evaluateDeciderCombinator(m.deciderConfig, signals, redMap, greenMap, nextOut);
        }
      } else if (m.variantItemId === 'selector_combinator' && m.selectorConfig) {
        const nextOut = this.getOrCreateCombinatorNextMap(m.id);
        nextOut.clear();
        if ((m.powerSatisfaction01 ?? 1) > 0) {
          this.evaluateSelectorCombinator(m.id, m.selectorConfig, signals, nextOut);
        }
      }

      // Entity enable/disable control condition (supports per-clause R/G wire source masks)
      if (m.circuitBehavior?.enableDisable && m.circuitBehavior.condition) {
        m.circuitEnabled = this.evaluateCondition(
          m.circuitBehavior.condition,
          signals,
          redMap,
          greenMap
        );
      } else {
        m.circuitEnabled = true;
      }

      // Crafting Machine 2.0: Set recipe dynamically from highest-value unlocked recipe signal
      if (
        m.type === 'assembler' &&
        m.circuitBehavior?.setRecipe &&
        callbacks?.applyCircuitSetRecipe
      ) {
        callbacks.applyCircuitSetRecipe(m, signals);
      }

      // Small lamp color signal evaluation (supports both 1-bit Factorio color signals and 24-bit RGB values)
      if (m.variantItemId === 'small_lamp' && m.circuitBehavior?.lampUseColors) {
        const r = Math.max(0, Math.min(255, signals.get('signal_red') ?? 0));
        const g = Math.max(0, Math.min(255, signals.get('signal_green') ?? 0));
        const b = Math.max(0, Math.min(255, signals.get('signal_blue') ?? 0));
        if (r > 1 || g > 1 || b > 1) {
          m.lampColorHex = (r << 16) | (g << 8) | b;
        } else if (r === 1 && g === 0 && b === 0) {
          m.lampColorHex = 0xef4444;
        } else if (g === 1 && r === 0 && b === 0) {
          m.lampColorHex = 0x22c55e;
        } else if (b === 1 && r === 0 && g === 0) {
          m.lampColorHex = 0x3b82f6;
        } else if (r > 0 || g > 0 || b > 0) {
          m.lampColorHex = ((r * 255) << 16) | ((g * 255) << 8) | (b * 255);
        }
      }

      // Power switch breaker circuit-enable transition tracking (triggers electric grid topology rebuild)
      if (m.variantItemId === 'power_switch') {
        const circEnabled = m.circuitEnabled !== false;
        const prevCirc = this.powerSwitchPrevClosed.get(m.id);
        if ((prevCirc ?? true) !== circEnabled) {
          this.powerSwitchStateChanged = true;
        }
        this.powerSwitchPrevClosed.set(m.id, circEnabled);
      }

      // Programmable speaker rising-edge alert & musical chime evaluation
      if (m.variantItemId === 'programmable_speaker') {
        const powered = (m.powerSatisfaction01 ?? 1) > 0.05;
        const cfg = m.speakerConfig;
        const cond = m.circuitBehavior?.condition;
        const hasCond = Boolean(m.circuitBehavior?.enableDisable && cond);
        const active = powered && cfg?.enabled !== false && hasCond && m.circuitEnabled !== false;
        const prev = this.speakerPrevActive.get(m.id) ?? false;
        m.speakerActive = active;
        if (active) {
          let resolvedMidi = cfg?.noteMidi ?? 69;
          if (cfg?.signalValueIsPitch && cond) {
            let pitchVal = 0;
            const left = cond.leftSignal;
            if (
              left === 'signal_anything' ||
              left === 'signal_everything' ||
              left === 'signal_each'
            ) {
              for (const [, val] of signals) {
                if (val > 0) {
                  pitchVal = val;
                  break;
                }
              }
            } else if (left) {
              pitchVal = signals.get(left) ?? 0;
            }
            if (pitchVal >= 1) {
              // Factorio 1-indexed pitch mapping: signal 1 -> C3 (MIDI 48), 22 -> A4 (MIDI 69)
              resolvedMidi = Math.max(24, Math.min(108, Math.round(48 + pitchVal - 1)));
            }
          }
          const prevNote = this.speakerPrevNote.get(m.id);
          const pitchChanged = Boolean(cfg?.signalValueIsPitch) && prev && prevNote !== resolvedMidi;
          if ((!prev || pitchChanged) && this.speakerEvents.length < 32) {
            this.speakerEvents.push(this.triggerSpeakerTest(m.id, m.gx, m.gz, cfg, resolvedMidi));
          }
          this.speakerPrevNote.set(m.id, resolvedMidi);
        } else {
          this.speakerPrevNote.delete(m.id);
        }
        this.speakerPrevActive.set(m.id, active);
      }

      // Factorio 2.0 Display panel dynamic conditional icon & label evaluation
      if (m.variantItemId === 'display_panel') {
        const cfg = m.displayPanelConfig;
        let chosenIcon = cfg?.iconItemId;
        let chosenLabel = cfg?.label;
        if (cfg?.rules && cfg.rules.length > 0) {
          for (let ri = 0; ri < cfg.rules.length; ri++) {
            const rule = cfg.rules[ri];
            if (this.evaluateCondition(rule.condition, signals, redMap, greenMap)) {
              chosenIcon = rule.iconItemId ?? chosenIcon;
              chosenLabel = rule.label ?? chosenLabel;
              break;
            }
          }
        }
        if (!chosenIcon && signals.size > 0) {
          let bestSig = '';
          let bestAbs = 0;
          for (const [sigKey, val] of signals) {
            const a = Math.abs(val);
            if (a > bestAbs) {
              bestAbs = a;
              bestSig = sigKey;
            }
          }
          if (bestSig) chosenIcon = bestSig;
        }
        m.activeDisplayIcon = chosenIcon;
        m.activeDisplayLabel = chosenLabel;
      }
    }

    // 3. Commit combinatorNextOutput -> combinatorLastOutput for next tick
    for (const [mId, nextMap] of this.combinatorNextOutput) {
      let lastMap = this.combinatorLastOutput.get(mId);
      if (!lastMap) {
        lastMap = new Map<string, number>();
        this.combinatorLastOutput.set(mId, lastMap);
      }
      lastMap.clear();
      for (const [k, v] of nextMap) {
        if (v !== 0) lastMap.set(k, v);
      }
    }
  }

  private getOrCreateCombinatorNextMap(machineId: number): Map<string, number> {
    let map = this.combinatorNextOutput.get(machineId);
    if (!map) {
      map = new Map<string, number>();
      this.combinatorNextOutput.set(machineId, map);
    }
    return map;
  }

  private evaluateSelectorCombinator(
    machineId: number,
    cfg: SelectorCombinatorConfig,
    signals: Map<string, number>,
    out: Map<string, number>
  ): void {
    const entries = this.selectorEntriesScratch;
    entries.length = 0;
    let entryCount = 0;
    const excludeIndexSig =
      cfg.mode === 'select' && cfg.indexSignal && cfg.indexSignal.length > 0
        ? cfg.indexSignal
        : null;
    for (const [k, v] of signals) {
      if (v === 0) continue;
      if (excludeIndexSig && k === excludeIndexSig) continue;
      let slot = this.selectorEntryPool[entryCount];
      if (!slot) {
        slot = { key: k, value: v };
        this.selectorEntryPool.push(slot);
      } else {
        slot.key = k;
        slot.value = v;
      }
      entries.push(slot);
      entryCount++;
    }
    if (entryCount === 0) return;

    switch (cfg.mode) {
      case 'count': {
        const outSig = cfg.countOutputSignal || 'signal_C';
        out.set(outSig, entryCount);
        return;
      }
      case 'select': {
        const desc = cfg.sortDescending !== false;
        entries.sort((a, b) => (desc ? b.value - a.value : a.value - b.value));
        const idx =
          cfg.indexSignal && cfg.indexSignal.length > 0
            ? Math.max(0, signals.get(cfg.indexSignal) ?? 0)
            : Math.max(0, cfg.indexConstant ?? 0);
        if (idx < entryCount) {
          out.set(entries[idx].key, entries[idx].value);
        }
        return;
      }
      case 'random': {
        const interval = Math.max(1, cfg.randomIntervalTicks ?? 60);
        const cached = this.randomPickCache.get(machineId);
        if (cached && this.tickCounter - cached.tick < interval && signals.has(cached.signal)) {
          out.set(cached.signal, signals.get(cached.signal) ?? cached.value);
          return;
        }
        const pickIdx = ((this.tickCounter * 2654435761) >>> 0) % entryCount;
        const picked = entries[pickIdx];
        this.randomPickCache.set(machineId, {
          tick: this.tickCounter,
          signal: picked.key,
          value: picked.value,
        });
        out.set(picked.key, picked.value);
        return;
      }
      case 'stack_size': {
        for (let i = 0; i < entryCount; i++) {
          const decoded = decodeQualityItemKey(entries[i].key, this.decodeScratch);
          out.set(entries[i].key, getCapytorioItemStackSize(decoded.itemId));
        }
        return;
      }
      case 'rocket_capacity': {
        // Authentic Factorio 2.1.26 Space Age rocket capacity (floor(1,000 kg / item weight))
        for (let i = 0; i < entryCount; i++) {
          const entry = entries[i];
          const decoded = decodeQualityItemKey(entry.key, this.decodeScratch);
          const cap = getCapytorioItemRocketCapacity(decoded.itemId);
          if (cap > 0) {
            out.set(entry.key, cap);
          }
        }
        return;
      }
      case 'quality_filter': {
        const targetQ = normalizeCapytorioQuality(cfg.qualityFilter);
        const targetQIdx = getCapytorioQualityIndex(targetQ);
        const cmp = cfg.qualityComparator ?? '=';
        for (let i = 0; i < entryCount; i++) {
          const decoded = decodeQualityItemKey(entries[i].key, this.decodeScratch);
          const qIdx = getCapytorioQualityIndex(decoded.quality);
          if (compareInt32(qIdx, cmp, targetQIdx)) {
            out.set(entries[i].key, entries[i].value);
          }
        }
        return;
      }
      case 'quality_transfer': {
        // Transfers highest input signal's quality onto cfg.qualityTargetSignal
        let bestQIdx = 0;
        for (let i = 0; i < entryCount; i++) {
          const decoded = decodeQualityItemKey(entries[i].key, this.decodeScratch);
          const qIdx = getCapytorioQualityIndex(decoded.quality);
          if (qIdx > bestQIdx) bestQIdx = qIdx;
        }
        const targetBase =
          cfg.qualityTargetSignal ||
          decodeQualityItemKey(entries[0].key, this.decodeScratch).itemId;
        const outKey = encodeQualityItemKey(targetBase, CAPYTORIO_QUALITY_ORDER[bestQIdx]);
        let count = 1;
        if (cfg.copyTargetCount) {
          let targetSum = 0;
          for (let i = 0; i < entryCount; i++) {
            const decoded = decodeQualityItemKey(entries[i].key, this.decodeScratch);
            if (decoded.itemId === targetBase) {
              targetSum = (targetSum + entries[i].value) | 0;
            }
          }
          count = targetSum !== 0 ? targetSum : 1;
        }
        out.set(outKey, count);
        return;
      }
    }
  }
}
