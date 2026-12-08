/**
 * Zero-allocation per-surface Power & Production Statistics History (`Float32Array` ring buffers).
 *
 * Samples Electric Network (total MW production/consumption, accumulator MJ, satisfaction,
 * and per-building-type breakdown) plus Item and Fluid production/consumption rates across
 * four Factorio-style rolling time windows: `5s`, `1m`, `10m`, and `1h` (60 buckets each).
 *
 * Session-transient by design: never persisted into `CapytorioSaveEnvelope v1` so save payloads
 * stay compact and schema-stable.
 */

export const STATS_WINDOW_IDS = ['5s', '1m', '10m', '1h'] as const;
export type CapytorioStatsWindowId = (typeof STATS_WINDOW_IDS)[number];

export const STATS_RING_BUCKETS = 60;

export const STATS_WINDOW_BUCKET_SEC: Record<CapytorioStatsWindowId, number> = {
  '5s': 5 / STATS_RING_BUCKETS, // 5 ticks @ 60 Hz = 1/12 s per bucket -> 5 s span
  '1m': 60 / STATS_RING_BUCKETS, // 1 s per bucket -> 1 m span
  '10m': 600 / STATS_RING_BUCKETS, // 10 s per bucket -> 10 m span
  '1h': 3600 / STATS_RING_BUCKETS, // 60 s per bucket -> 1 h span
};

export const ELECTRIC_PRODUCER_CATEGORIES = [
  'solar',
  'steam_engine',
  'steam_turbine',
  'fusion_generator',
  'landing_pad',
  'accumulator_discharge',
] as const;
export type ElectricProducerCategory = (typeof ELECTRIC_PRODUCER_CATEGORIES)[number];

export const ELECTRIC_CONSUMER_CATEGORIES = [
  'drill',
  'assembler',
  'beacon',
  'beeport',
  'laser_turret',
  'radar_other',
  'accumulator_charge',
] as const;
export type ElectricConsumerCategory = (typeof ELECTRIC_CONSUMER_CATEGORIES)[number];

export const ELECTRIC_PRODUCER_META: Record<
  ElectricProducerCategory,
  { label: string; color: string; searchAliases: string }
> = {
  solar: { label: 'Solar panels', color: '#facc15', searchAliases: 'solar panel sun photovoltaic' },
  steam_engine: { label: 'Steam engines', color: '#38bdf8', searchAliases: 'steam engine boiler coal generator' },
  steam_turbine: { label: 'Steam turbines', color: '#60a5fa', searchAliases: 'steam turbine nuclear heat exchanger' },
  fusion_generator: { label: 'Fusion generators', color: '#c084fc', searchAliases: 'fusion generator plasma reactor' },
  landing_pad: { label: 'UFO Landing Pad', color: '#4ade80', searchAliases: 'ufo landing pad base reactor' },
  accumulator_discharge: { label: 'Accumulators (discharge)', color: '#fb923c', searchAliases: 'accumulator battery discharge' },
};

export const ELECTRIC_CONSUMER_META: Record<
  ElectricConsumerCategory,
  { label: string; color: string; searchAliases: string }
> = {
  drill: { label: 'Mining drills & Pumpjacks', color: '#f97316', searchAliases: 'electric mining drill big mining drill pumpjack' },
  assembler: { label: 'Crafting & Furnaces', color: '#60a5fa', searchAliases: 'assembling machine furnace foundry em plant chemical plant refinery' },
  beacon: { label: 'Beacons', color: '#e879f9', searchAliases: 'beacon module speed' },
  beeport: { label: 'Beeports', color: '#fbbf24', searchAliases: 'beeport logistics bee charging' },
  laser_turret: { label: 'Laser & Tesla turrets', color: '#f87171', searchAliases: 'laser turret tesla turret defense' },
  radar_other: { label: 'Labs, Inserters & Other', color: '#94a3b8', searchAliases: 'lab inserter pump radar combinator other' },
  accumulator_charge: { label: 'Accumulators (charge)', color: '#34d399', searchAliases: 'accumulator battery charge' },
};

/**
 * Module/instance-reused zero-allocation scratch filled by `CapytorioElectricNetwork.step()`
 * and consumed immediately by `CapytorioStatsHistory.stepTick()`.
 */
export interface ElectricTelemetryScratch {
  totalProductionMw: number;
  totalConsumptionMw: number;
  totalMaxCapacityMw: number;
  accumulatorChargeMj: number;
  accumulatorCapacityMj: number;
  satisfaction01: number;
  /** Indexed by ELECTRIC_PRODUCER_CATEGORIES order (length 6). */
  producerMw: Float32Array;
  /** Indexed by ELECTRIC_CONSUMER_CATEGORIES order (length 7). */
  consumerMw: Float32Array;
}

export function createElectricTelemetryScratch(): ElectricTelemetryScratch {
  return {
    totalProductionMw: 0,
    totalConsumptionMw: 0,
    totalMaxCapacityMw: 0,
    accumulatorChargeMj: 0,
    accumulatorCapacityMj: 0,
    satisfaction01: 1,
    producerMw: new Float32Array(ELECTRIC_PRODUCER_CATEGORIES.length),
    consumerMw: new Float32Array(ELECTRIC_CONSUMER_CATEGORIES.length),
  };
}

export function resetElectricTelemetryScratch(s: ElectricTelemetryScratch): void {
  s.totalProductionMw = 0;
  s.totalConsumptionMw = 0;
  s.totalMaxCapacityMw = 0;
  s.accumulatorChargeMj = 0;
  s.accumulatorCapacityMj = 0;
  s.satisfaction01 = 1;
  s.producerMw.fill(0);
  s.consumerMw.fill(0);
}

export interface ElectricCategorySnapshot {
  id: string;
  label: string;
  color: string;
  searchAliases: string;
  currentMw: number;
  avgMw: number;
  samplesMw: number[];
}

export interface ThroughputSeriesSnapshot {
  id: string;
  isFluid: boolean;
  producedPerMin: number[];
  consumedPerMin: number[];
  currentProducedPerMin: number;
  currentConsumedPerMin: number;
  avgProducedPerMin: number;
  avgConsumedPerMin: number;
  totalProduced: number;
  totalConsumed: number;
}

export interface CapytorioStatsHistorySnapshot {
  windowId: CapytorioStatsWindowId;
  bucketSec: number;
  sampleCount: number;
  totalSimSec: number;
  electric: {
    productionMw: number[];
    consumptionMw: number[];
    accumulatorMj: number[];
    satisfaction01: number[];
    currentProductionMw: number;
    currentConsumptionMw: number;
    currentMaxCapacityMw: number;
    currentAccumulatorMj: number;
    currentAccumulatorCapacityMj: number;
    currentSatisfaction01: number;
    producers: ElectricCategorySnapshot[];
    consumers: ElectricCategorySnapshot[];
  };
  items: ThroughputSeriesSnapshot[];
  fluids: ThroughputSeriesSnapshot[];
}

const PRODUCER_COUNT = ELECTRIC_PRODUCER_CATEGORIES.length;
const CONSUMER_COUNT = ELECTRIC_CONSUMER_CATEGORIES.length;
const INITIAL_SERIES_CAP = 64;

interface WindowRingState {
  readonly windowId: CapytorioStatsWindowId;
  readonly bucketSec: number;
  head: number;
  filled: number;
  elapsedSec: number;

  // Electric summary rings (60 floats each)
  readonly prodMwRing: Float32Array;
  readonly consMwRing: Float32Array;
  readonly accMjRing: Float32Array;
  readonly sat01Ring: Float32Array;

  // Electric summary time-weighted accumulators for current open bucket
  prodMwAccum: number;
  consMwAccum: number;
  accMjAccum: number;
  sat01Accum: number;

  // Per-category electric rings: [catIdx * 60 + slot]
  readonly producerCatRings: Float32Array;
  readonly consumerCatRings: Float32Array;
  readonly producerCatAccum: Float32Array;
  readonly consumerCatAccum: Float32Array;

  // Dense per-series item/fluid accumulators for current open bucket (grown only on new ID discovery)
  seriesProdAccum: Float32Array;
  seriesConsAccum: Float32Array;

  // Lazy per-series ring buffers: allocated once when an item/fluid is first observed
  seriesProdRings: Array<Float32Array | null>;
  seriesConsRings: Array<Float32Array | null>;
}

function createWindowRingState(windowId: CapytorioStatsWindowId): WindowRingState {
  return {
    windowId,
    bucketSec: STATS_WINDOW_BUCKET_SEC[windowId],
    head: 0,
    filled: 0,
    elapsedSec: 0,
    prodMwRing: new Float32Array(STATS_RING_BUCKETS),
    consMwRing: new Float32Array(STATS_RING_BUCKETS),
    accMjRing: new Float32Array(STATS_RING_BUCKETS),
    sat01Ring: new Float32Array(STATS_RING_BUCKETS),
    prodMwAccum: 0,
    consMwAccum: 0,
    accMjAccum: 0,
    sat01Accum: 0,
    producerCatRings: new Float32Array(PRODUCER_COUNT * STATS_RING_BUCKETS),
    consumerCatRings: new Float32Array(CONSUMER_COUNT * STATS_RING_BUCKETS),
    producerCatAccum: new Float32Array(PRODUCER_COUNT),
    consumerCatAccum: new Float32Array(CONSUMER_COUNT),
    seriesProdAccum: new Float32Array(INITIAL_SERIES_CAP),
    seriesConsAccum: new Float32Array(INITIAL_SERIES_CAP),
    seriesProdRings: new Array<Float32Array | null>(INITIAL_SERIES_CAP).fill(null),
    seriesConsRings: new Array<Float32Array | null>(INITIAL_SERIES_CAP).fill(null),
  };
}

function readChronologicalRing(
  ring: Float32Array,
  head: number,
  filled: number,
  offset: number = 0
): number[] {
  const out = new Array<number>(filled);
  if (filled === 0) return out;
  const start = filled < STATS_RING_BUCKETS ? 0 : head;
  for (let i = 0; i < filled; i++) {
    const slot = (start + i) % STATS_RING_BUCKETS;
    out[i] = ring[offset + slot];
  }
  return out;
}

export class CapytorioStatsHistory {
  private readonly windows: WindowRingState[];
  private readonly windowById: Record<CapytorioStatsWindowId, WindowRingState>;

  private readonly seriesKeyToIdx = new Map<string, number>();
  private readonly seriesIds: string[] = [];
  private seriesIsFluid = new Uint8Array(INITIAL_SERIES_CAP);
  private seriesTotalProduced = new Float64Array(INITIAL_SERIES_CAP);
  private seriesTotalConsumed = new Float64Array(INITIAL_SERIES_CAP);
  private seriesCount = 0;
  private seriesCapacity = INITIAL_SERIES_CAP;

  private totalSimSec = 0;
  private lastProdMw = 0;
  private lastConsMw = 0;
  private lastMaxCapMw = 0;
  private lastAccMj = 0;
  private lastAccCapMj = 0;
  private lastSat01 = 1;
  private readonly lastProducerMw = new Float32Array(PRODUCER_COUNT);
  private readonly lastConsumerMw = new Float32Array(CONSUMER_COUNT);

  constructor() {
    const w5s = createWindowRingState('5s');
    const w1m = createWindowRingState('1m');
    const w10m = createWindowRingState('10m');
    const w1h = createWindowRingState('1h');
    this.windows = [w5s, w1m, w10m, w1h];
    this.windowById = { '5s': w5s, '1m': w1m, '10m': w10m, '1h': w1h };
  }

  public reset(): void {
    this.totalSimSec = 0;
    this.lastProdMw = 0;
    this.lastConsMw = 0;
    this.lastMaxCapMw = 0;
    this.lastAccMj = 0;
    this.lastAccCapMj = 0;
    this.lastSat01 = 1;
    this.lastProducerMw.fill(0);
    this.lastConsumerMw.fill(0);
    this.seriesKeyToIdx.clear();
    this.seriesIds.length = 0;
    this.seriesIsFluid.fill(0);
    this.seriesTotalProduced.fill(0);
    this.seriesTotalConsumed.fill(0);
    this.seriesCount = 0;

    for (let w = 0; w < this.windows.length; w++) {
      const win = this.windows[w];
      win.head = 0;
      win.filled = 0;
      win.elapsedSec = 0;
      win.prodMwRing.fill(0);
      win.consMwRing.fill(0);
      win.accMjRing.fill(0);
      win.sat01Ring.fill(0);
      win.prodMwAccum = 0;
      win.consMwAccum = 0;
      win.accMjAccum = 0;
      win.sat01Accum = 0;
      win.producerCatRings.fill(0);
      win.consumerCatRings.fill(0);
      win.producerCatAccum.fill(0);
      win.consumerCatAccum.fill(0);
      win.seriesProdAccum.fill(0);
      win.seriesConsAccum.fill(0);
      win.seriesProdRings.fill(null);
      win.seriesConsRings.fill(null);
    }
  }

  private ensureSeriesIndex(id: string, isFluid: boolean): number {
    const existing = this.seriesKeyToIdx.get(id);
    if (existing !== undefined) return existing;

    const idx = this.seriesCount++;
    if (idx >= this.seriesCapacity) {
      const nextCap = this.seriesCapacity * 2;
      const nextFluid = new Uint8Array(nextCap);
      nextFluid.set(this.seriesIsFluid);
      this.seriesIsFluid = nextFluid;

      const nextTotProd = new Float64Array(nextCap);
      nextTotProd.set(this.seriesTotalProduced);
      this.seriesTotalProduced = nextTotProd;

      const nextTotCons = new Float64Array(nextCap);
      nextTotCons.set(this.seriesTotalConsumed);
      this.seriesTotalConsumed = nextTotCons;

      for (let w = 0; w < this.windows.length; w++) {
        const win = this.windows[w];
        const nextPA = new Float32Array(nextCap);
        nextPA.set(win.seriesProdAccum);
        win.seriesProdAccum = nextPA;

        const nextCA = new Float32Array(nextCap);
        nextCA.set(win.seriesConsAccum);
        win.seriesConsAccum = nextCA;

        while (win.seriesProdRings.length < nextCap) {
          win.seriesProdRings.push(null);
          win.seriesConsRings.push(null);
        }
      }
      this.seriesCapacity = nextCap;
    }

    this.seriesKeyToIdx.set(id, idx);
    this.seriesIds[idx] = id;
    this.seriesIsFluid[idx] = isFluid ? 1 : 0;
    this.seriesTotalProduced[idx] = 0;
    this.seriesTotalConsumed[idx] = 0;
    for (let w = 0; w < this.windows.length; w++) {
      const win = this.windows[w];
      win.seriesProdRings[idx] = new Float32Array(STATS_RING_BUCKETS);
      win.seriesConsRings[idx] = new Float32Array(STATS_RING_BUCKETS);
    }
    return idx;
  }

  public recordItemProduced(itemId: string, amount: number): void {
    if (!itemId || amount <= 0 || !Number.isFinite(amount)) return;
    const idx = this.ensureSeriesIndex(itemId, false);
    this.seriesTotalProduced[idx] += amount;
    for (let w = 0; w < this.windows.length; w++) {
      this.windows[w].seriesProdAccum[idx] += amount;
    }
  }

  public recordItemConsumed(itemId: string, amount: number): void {
    if (!itemId || amount <= 0 || !Number.isFinite(amount)) return;
    const idx = this.ensureSeriesIndex(itemId, false);
    this.seriesTotalConsumed[idx] += amount;
    for (let w = 0; w < this.windows.length; w++) {
      this.windows[w].seriesConsAccum[idx] += amount;
    }
  }

  public recordFluidProduced(fluidId: string, amount: number): void {
    if (!fluidId || amount <= 0 || !Number.isFinite(amount)) return;
    const idx = this.ensureSeriesIndex(fluidId, true);
    this.seriesTotalProduced[idx] += amount;
    for (let w = 0; w < this.windows.length; w++) {
      this.windows[w].seriesProdAccum[idx] += amount;
    }
  }

  public recordFluidConsumed(fluidId: string, amount: number): void {
    if (!fluidId || amount <= 0 || !Number.isFinite(amount)) return;
    const idx = this.ensureSeriesIndex(fluidId, true);
    this.seriesTotalConsumed[idx] += amount;
    for (let w = 0; w < this.windows.length; w++) {
      this.windows[w].seriesConsAccum[idx] += amount;
    }
  }

  /**
   * Advances all 4 rolling windows by `dt` simulated seconds using pre-allocated typed arrays
   * (zero per-tick heap allocations in steady state).
   */
  public stepTick(dt: number, electric: ElectricTelemetryScratch): void {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    this.totalSimSec += dt;

    this.lastProdMw = electric.totalProductionMw;
    this.lastConsMw = electric.totalConsumptionMw;
    this.lastMaxCapMw = electric.totalMaxCapacityMw;
    this.lastAccMj = electric.accumulatorChargeMj;
    this.lastAccCapMj = electric.accumulatorCapacityMj;
    this.lastSat01 = electric.satisfaction01;
    for (let c = 0; c < PRODUCER_COUNT; c++) {
      this.lastProducerMw[c] = electric.producerMw[c];
    }
    for (let c = 0; c < CONSUMER_COUNT; c++) {
      this.lastConsumerMw[c] = electric.consumerMw[c];
    }

    const sCount = this.seriesCount;
    for (let w = 0; w < this.windows.length; w++) {
      const win = this.windows[w];
      win.elapsedSec += dt;
      win.prodMwAccum += electric.totalProductionMw * dt;
      win.consMwAccum += electric.totalConsumptionMw * dt;
      win.accMjAccum += electric.accumulatorChargeMj * dt;
      win.sat01Accum += electric.satisfaction01 * dt;
      for (let c = 0; c < PRODUCER_COUNT; c++) {
        win.producerCatAccum[c] += electric.producerMw[c] * dt;
      }
      for (let c = 0; c < CONSUMER_COUNT; c++) {
        win.consumerCatAccum[c] += electric.consumerMw[c] * dt;
      }

      if (win.elapsedSec + 1e-9 >= win.bucketSec) {
        const denom = win.elapsedSec;
        const invDenom = denom > 0 ? 1 / denom : 0;
        const rateMult = denom > 0 ? 60 / denom : 0;
        const slot = win.head;

        win.prodMwRing[slot] = win.prodMwAccum * invDenom;
        win.consMwRing[slot] = win.consMwAccum * invDenom;
        win.accMjRing[slot] = win.accMjAccum * invDenom;
        win.sat01Ring[slot] = win.sat01Accum * invDenom;

        for (let c = 0; c < PRODUCER_COUNT; c++) {
          win.producerCatRings[c * STATS_RING_BUCKETS + slot] =
            win.producerCatAccum[c] * invDenom;
          win.producerCatAccum[c] = 0;
        }
        for (let c = 0; c < CONSUMER_COUNT; c++) {
          win.consumerCatRings[c * STATS_RING_BUCKETS + slot] =
            win.consumerCatAccum[c] * invDenom;
          win.consumerCatAccum[c] = 0;
        }

        for (let i = 0; i < sCount; i++) {
          const pRing = win.seriesProdRings[i];
          const cRing = win.seriesConsRings[i];
          if (pRing) pRing[slot] = win.seriesProdAccum[i] * rateMult;
          if (cRing) cRing[slot] = win.seriesConsAccum[i] * rateMult;
          win.seriesProdAccum[i] = 0;
          win.seriesConsAccum[i] = 0;
        }

        win.prodMwAccum = 0;
        win.consMwAccum = 0;
        win.accMjAccum = 0;
        win.sat01Accum = 0;
        win.elapsedSec = 0;
        win.head = (slot + 1) % STATS_RING_BUCKETS;
        if (win.filled < STATS_RING_BUCKETS) {
          win.filled++;
        }
      }
    }
  }

  public getObservedSeriesCount(): number {
    return this.seriesCount;
  }

  public getSnapshot(windowId: CapytorioStatsWindowId = '1m'): CapytorioStatsHistorySnapshot {
    const win = this.windowById[windowId] ?? this.windowById['1m'];
    const filled = win.filled;
    const head = win.head;

    const productionMw = readChronologicalRing(win.prodMwRing, head, filled);
    const consumptionMw = readChronologicalRing(win.consMwRing, head, filled);
    const accumulatorMj = readChronologicalRing(win.accMjRing, head, filled);
    const satisfaction01 = readChronologicalRing(win.sat01Ring, head, filled);

    const producers: ElectricCategorySnapshot[] = [];
    for (let c = 0; c < PRODUCER_COUNT; c++) {
      const catId = ELECTRIC_PRODUCER_CATEGORIES[c];
      const meta = ELECTRIC_PRODUCER_META[catId];
      const samples = readChronologicalRing(
        win.producerCatRings,
        head,
        filled,
        c * STATS_RING_BUCKETS
      );
      let sum = 0;
      for (let i = 0; i < samples.length; i++) sum += samples[i];
      const avgMw = samples.length > 0 ? sum / samples.length : this.lastProducerMw[c];
      producers.push({
        id: catId,
        label: meta.label,
        color: meta.color,
        searchAliases: meta.searchAliases,
        currentMw: this.lastProducerMw[c],
        avgMw,
        samplesMw: samples,
      });
    }

    const consumers: ElectricCategorySnapshot[] = [];
    for (let c = 0; c < CONSUMER_COUNT; c++) {
      const catId = ELECTRIC_CONSUMER_CATEGORIES[c];
      const meta = ELECTRIC_CONSUMER_META[catId];
      const samples = readChronologicalRing(
        win.consumerCatRings,
        head,
        filled,
        c * STATS_RING_BUCKETS
      );
      let sum = 0;
      for (let i = 0; i < samples.length; i++) sum += samples[i];
      const avgMw = samples.length > 0 ? sum / samples.length : this.lastConsumerMw[c];
      consumers.push({
        id: catId,
        label: meta.label,
        color: meta.color,
        searchAliases: meta.searchAliases,
        currentMw: this.lastConsumerMw[c],
        avgMw,
        samplesMw: samples,
      });
    }

    const items: ThroughputSeriesSnapshot[] = [];
    const fluids: ThroughputSeriesSnapshot[] = [];
    const liveRateMult = win.elapsedSec > 1e-4 ? 60 / win.elapsedSec : 0;

    for (let i = 0; i < this.seriesCount; i++) {
      const pRing = win.seriesProdRings[i];
      const cRing = win.seriesConsRings[i];
      const prodSamples = pRing ? readChronologicalRing(pRing, head, filled) : [];
      const consSamples = cRing ? readChronologicalRing(cRing, head, filled) : [];

      let sumP = 0;
      let sumC = 0;
      for (let k = 0; k < prodSamples.length; k++) sumP += prodSamples[k];
      for (let k = 0; k < consSamples.length; k++) sumC += consSamples[k];

      const liveP = win.seriesProdAccum[i] * liveRateMult;
      const liveC = win.seriesConsAccum[i] * liveRateMult;
      const avgP = prodSamples.length > 0 ? sumP / prodSamples.length : liveP;
      const avgC = consSamples.length > 0 ? sumC / consSamples.length : liveC;
      const curP = prodSamples.length > 0 ? prodSamples[prodSamples.length - 1] : liveP;
      const curC = consSamples.length > 0 ? consSamples[consSamples.length - 1] : liveC;

      const entry: ThroughputSeriesSnapshot = {
        id: this.seriesIds[i],
        isFluid: this.seriesIsFluid[i] === 1,
        producedPerMin: prodSamples,
        consumedPerMin: consSamples,
        currentProducedPerMin: curP,
        currentConsumedPerMin: curC,
        avgProducedPerMin: avgP,
        avgConsumedPerMin: avgC,
        totalProduced: this.seriesTotalProduced[i],
        totalConsumed: this.seriesTotalConsumed[i],
      };

      if (entry.isFluid) {
        fluids.push(entry);
      } else {
        items.push(entry);
      }
    }

    const sortSeries = (a: ThroughputSeriesSnapshot, b: ThroughputSeriesSnapshot) =>
      b.avgProducedPerMin +
        b.avgConsumedPerMin -
        (a.avgProducedPerMin + a.avgConsumedPerMin) ||
      b.totalProduced + b.totalConsumed - (a.totalProduced + a.totalConsumed) ||
      a.id.localeCompare(b.id);

    items.sort(sortSeries);
    fluids.sort(sortSeries);

    return {
      windowId: win.windowId,
      bucketSec: win.bucketSec,
      sampleCount: filled,
      totalSimSec: this.totalSimSec,
      electric: {
        productionMw,
        consumptionMw,
        accumulatorMj,
        satisfaction01,
        currentProductionMw: this.lastProdMw,
        currentConsumptionMw: this.lastConsMw,
        currentMaxCapacityMw: this.lastMaxCapMw,
        currentAccumulatorMj: this.lastAccMj,
        currentAccumulatorCapacityMj: this.lastAccCapMj,
        currentSatisfaction01: this.lastSat01,
        producers,
        consumers,
      },
      items,
      fluids,
    };
  }
}
