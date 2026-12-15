import React, { useMemo } from 'react';
import type {
  ArithmeticCombinatorConfig,
  ArithmeticOp,
  BeeportCircuitReadMode,
  BeltCircuitReadMode,
  CircuitComparator,
  CircuitConditionConfig,
  ConstantCombinatorConfig,
  DeciderCombinatorConfig,
  DeciderCombinatorOutput,
  DrillResourceReadMode,
  EntityCircuitBehavior,
  SelectorCombinatorConfig,
  SelectorMode,
  WireNetworkMask,
} from '../networks/CapytorioCircuitNetwork';
import {
  SIGNAL_ANYTHING,
  SIGNAL_EACH,
  SIGNAL_EVERYTHING,
} from '../networks/CapytorioCircuitNetwork';
import { CAPYTORIO_QUALITY_ORDER, type CapytorioQualityId } from '../networks/CapytorioQualitySystem';
import type { CapytorioInspectedMachineDetail } from '../sim/CapytorioFactoryEngine';

const VIRTUAL_SIGNAL_OPTIONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'signal_A', label: 'A' },
  { id: 'signal_B', label: 'B' },
  { id: 'signal_C', label: 'C' },
  { id: 'signal_D', label: 'D' },
  { id: 'signal_E', label: 'E' },
  { id: 'signal_F', label: 'F' },
  { id: 'signal_G', label: 'G' },
  { id: 'signal_I', label: 'I' },
  { id: 'signal_L', label: 'L' },
  { id: 'signal_N', label: 'N' },
  { id: 'signal_O', label: 'O' },
  { id: 'signal_P', label: 'P' },
  { id: 'signal_Q', label: 'Q' },
  { id: 'signal_R', label: 'R' },
  { id: 'signal_S', label: 'S' },
  { id: 'signal_T', label: 'T' },
  { id: 'signal_U', label: 'U' },
  { id: 'signal_V', label: 'V' },
  { id: 'signal_W', label: 'W' },
  { id: 'signal_X', label: 'X' },
  { id: 'signal_Y', label: 'Y' },
  { id: 'signal_Z', label: 'Z' },
  { id: 'signal_0', label: '0' },
  { id: 'signal_1', label: '1' },
  { id: 'signal_red', label: 'Red' },
  { id: 'signal_green', label: 'Green' },
  { id: 'signal_blue', label: 'Blue' },
];

const COMMON_ITEM_SIGNALS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'iron_ore', label: 'Iron ore' },
  { id: 'copper_ore', label: 'Copper ore' },
  { id: 'coal', label: 'Coal' },
  { id: 'stone', label: 'Stone' },
  { id: 'iron_plate', label: 'Iron plate' },
  { id: 'copper_plate', label: 'Copper plate' },
  { id: 'steel_plate', label: 'Steel plate' },
  { id: 'iron_gear_wheel', label: 'Iron gear' },
  { id: 'copper_cable', label: 'Copper cable' },
  { id: 'electronic_circuit', label: 'Green circuit' },
  { id: 'advanced_circuit', label: 'Red circuit' },
  { id: 'processing_unit', label: 'Blue circuit' },
  { id: 'transport_belt', label: 'Transport belt' },
  { id: 'inserter', label: 'Inserter' },
  { id: 'uranium_fuel_cell', label: 'Uranium cell' },
  { id: 'water', label: 'Water' },
  { id: 'steam', label: 'Steam' },
  { id: 'crude_oil', label: 'Crude oil' },
  { id: 'petroleum_gas', label: 'Petroleum gas' },
];

const COMPARATORS: readonly CircuitComparator[] = ['=', '!=', '<', '<=', '>', '>='];
const ARITHMETIC_OPS: readonly ArithmeticOp[] = [
  '+',
  '-',
  '*',
  '/',
  '%',
  '^',
  '<<',
  '>>',
  'AND',
  'OR',
  'XOR',
];

const SELECTOR_MODES: ReadonlyArray<{ id: SelectorMode; label: string }> = [
  { id: 'select', label: 'Select input' },
  { id: 'count', label: 'Count inputs' },
  { id: 'random', label: 'Random input' },
  { id: 'stack_size', label: 'Stack size' },
  { id: 'rocket_capacity', label: 'Rocket capacity' },
  { id: 'quality_filter', label: 'Quality filter' },
  { id: 'quality_transfer', label: 'Quality transfer' },
];

function isCombinatorVariantId(v: string | undefined): boolean {
  return (
    v === 'constant_combinator' ||
    v === 'arithmetic_combinator' ||
    v === 'decider_combinator' ||
    v === 'selector_combinator'
  );
}

function normalizeMask(mask: WireNetworkMask | undefined): WireNetworkMask {
  return {
    red: mask?.red !== false,
    green: mask?.green !== false,
  };
}

function formatSignalLabel(id: string): string {
  if (id === SIGNAL_ANYTHING) return 'Anything (*)';
  if (id === SIGNAL_EVERYTHING) return 'Everything';
  if (id === SIGNAL_EACH) return 'Each';
  if (id.startsWith('signal_')) return id.slice(7);
  return id.replace(/_/g, ' ');
}

interface WireMaskPillsProps {
  mask?: WireNetworkMask;
  onChange: (next: WireNetworkMask) => void;
  testIdPrefix: string;
}

const WireMaskPills: React.FC<WireMaskPillsProps> = ({ mask, onChange, testIdPrefix }) => {
  const cur = normalizeMask(mask);
  return (
    <span className="inline-flex items-center gap-0.5 shrink-0">
      <button
        type="button"
        data-testid={`${testIdPrefix}-red`}
        onClick={() => onChange({ red: !cur.red, green: cur.green })}
        aria-pressed={cur.red}
        title="Read from Red wire"
        className={`px-1 py-0.5 text-[7.5px] font-bold rounded border leading-none ${
          cur.red
            ? 'bg-red-900/70 border-red-400/70 text-red-200'
            : 'bg-[#14171d] border-[#2d323d] text-[#64748b]'
        }`}
      >
        R
      </button>
      <button
        type="button"
        data-testid={`${testIdPrefix}-green`}
        onClick={() => onChange({ red: cur.red, green: !cur.green })}
        aria-pressed={cur.green}
        title="Read from Green wire"
        className={`px-1 py-0.5 text-[7.5px] font-bold rounded border leading-none ${
          cur.green
            ? 'bg-emerald-900/70 border-emerald-400/70 text-emerald-200'
            : 'bg-[#14171d] border-[#2d323d] text-[#64748b]'
        }`}
      >
        G
      </button>
    </span>
  );
};

interface SignalSelectProps {
  value: string;
  onChange: (val: string) => void;
  options: ReadonlyArray<{ id: string; label: string }>;
  includeWildcards?: boolean;
  wildcardMode?: 'none' | 'all' | 'output' | 'output_with_each';
  allowEmpty?: boolean;
  emptyLabel?: string;
  ariaLabel: string;
  testId?: string;
}

const SignalSelect: React.FC<SignalSelectProps> = ({
  value,
  onChange,
  options,
  includeWildcards = false,
  wildcardMode,
  allowEmpty = false,
  emptyLabel = 'Constant',
  ariaLabel,
  testId,
}) => {
  const effectiveWildcardMode = wildcardMode ?? (includeWildcards ? 'all' : 'none');
  const hasCurrent =
    !value ||
    value === SIGNAL_ANYTHING ||
    value === SIGNAL_EVERYTHING ||
    value === SIGNAL_EACH ||
    options.some((o) => o.id === value);

  return (
    <select
      aria-label={ariaLabel}
      data-testid={testId}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="min-w-0 max-w-[92px] bg-[#14171d] border border-[#2f3542] rounded px-1 py-0.5 text-[8.5px] font-mono text-[#e2e8f0]"
    >
      {allowEmpty && <option value="">{emptyLabel}</option>}
      {effectiveWildcardMode !== 'none' && (
        <optgroup label="Wildcards">
          {(effectiveWildcardMode === 'all' || effectiveWildcardMode === 'output_with_each') && (
            <option value={SIGNAL_EACH}>Each</option>
          )}
          {effectiveWildcardMode === 'all' && <option value={SIGNAL_ANYTHING}>Anything</option>}
          <option value={SIGNAL_EVERYTHING}>Everything</option>
        </optgroup>
      )}
      {!hasCurrent && value && <option value={value}>{formatSignalLabel(value)}</option>}
      <optgroup label="Signals">
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </optgroup>
    </select>
  );
};

export interface CapytorioCircuitConfigSectionProps {
  machine: CapytorioInspectedMachineDetail;
  gx: number;
  gz: number;
  onSetMachineCircuitConfig: (gx: number, gz: number, patch: Record<string, unknown>) => void;
}

export const CapytorioCircuitConfigSection: React.FC<CapytorioCircuitConfigSectionProps> = React.memo(
  ({ machine: m, gx, gz, onSetMachineCircuitConfig }) => {
    const isCombinator = isCombinatorVariantId(m.variantItemId);
    const hasWire = Boolean(
      m.hasCircuitWire || (m.circuitSignals && Object.keys(m.circuitSignals).length > 0)
    );
    const hasBehavior = Boolean(m.circuitBehavior && Object.keys(m.circuitBehavior).length > 0);

    const signalOptions = useMemo(() => {
      const seen = new Set<string>();
      const list: Array<{ id: string; label: string }> = [];
      if (m.circuitSignals) {
        for (const sig of Object.keys(m.circuitSignals)) {
          if (!seen.has(sig)) {
            seen.add(sig);
            list.push({ id: sig, label: formatSignalLabel(sig) });
          }
        }
      }
      for (let i = 0; i < VIRTUAL_SIGNAL_OPTIONS.length; i++) {
        const o = VIRTUAL_SIGNAL_OPTIONS[i];
        if (!seen.has(o.id)) {
          seen.add(o.id);
          list.push(o);
        }
      }
      for (let i = 0; i < COMMON_ITEM_SIGNALS.length; i++) {
        const o = COMMON_ITEM_SIGNALS[i];
        if (!seen.has(o.id)) {
          seen.add(o.id);
          list.push(o);
        }
      }
      return list;
    }, [m.circuitSignals]);

    if (!isCombinator && !hasWire && !hasBehavior) {
      return null;
    }

    const beh: EntityCircuitBehavior = m.circuitBehavior ?? {};
    const updateBehavior = (partial: Partial<EntityCircuitBehavior>) => {
      onSetMachineCircuitConfig(gx, gz, {
        circuitBehavior: {
          ...beh,
          ...partial,
        },
      });
    };

    const isBeltOrTunnel = m.type === 'belt' || m.type === 'tunnel';
    const isAssembler = m.type === 'assembler';
    const isBeeport = m.variantItemId === 'beeport';
    const isThermalSource =
      m.variantItemId === 'nuclear_reactor' || m.variantItemId === 'heating_tower';
    const isDrillOrPumpjack = m.type === 'drill' && m.variantItemId !== 'offshore_pump';
    const supportsEnableDisable =
      !isCombinator && !isBeeport && !isThermalSource && m.variantItemId !== 'offshore_pump';

    const defaultCond: CircuitConditionConfig = beh.condition ?? {
      leftSignal: 'signal_A',
      comparator: '>',
      rightConstant: 0,
    };

    return (
      <div
        data-testid="capytorio-circuit-config-section"
        className="pt-1.5 border-t border-[#282d38] space-y-1.5 text-[8.5px] font-mono"
      >
        <div className="flex items-center justify-between gap-1">
          <span className="text-[8.5px] font-bold uppercase tracking-wider text-emerald-300">
            Circuit Network
          </span>
          {m.circuitEnabled === false && !isCombinator && (
            <span className="px-1 py-0.5 rounded bg-red-950/80 border border-red-500/40 text-red-300 text-[7.5px]">
              Disabled
            </span>
          )}
        </div>

        {/* 1. Belt / Underground Belt Reader (Pulse | Hold | Whole belt) */}
        {isBeltOrTunnel && (
          <div className="space-y-1" data-testid="circuit-belt-controls">
            <label className="flex items-center gap-1.5 text-[#dbe2ee] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(beh.readContents)}
                onChange={(e) =>
                  updateBehavior({
                    readContents: e.target.checked,
                    beltReadMode: beh.beltReadMode ?? 'hold',
                  })
                }
                className="accent-emerald-400"
              />
              <span>Read belt contents</span>
            </label>
            {beh.readContents && (
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: 'pulse', label: 'Pulse' },
                    { id: 'hold', label: 'Hold' },
                    { id: 'whole_belt', label: 'Whole belt' },
                  ] as ReadonlyArray<{ id: BeltCircuitReadMode; label: string }>
                ).map((modeOpt) => {
                  const active = (beh.beltReadMode ?? 'hold') === modeOpt.id;
                  return (
                    <button
                      key={modeOpt.id}
                      type="button"
                      data-testid={`circuit-belt-mode-${modeOpt.id}`}
                      onClick={() => updateBehavior({ readContents: true, beltReadMode: modeOpt.id })}
                      className={`px-1 py-0.5 rounded border text-[8px] font-semibold ${
                        active
                          ? 'bg-emerald-900/70 border-emerald-400/70 text-emerald-100'
                          : 'bg-[#14171d] border-[#2c313d] text-[#9aa0ac] hover:text-white'
                      }`}
                    >
                      {modeOpt.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 2. Crafting Machine 2.0 Circuit Modes */}
        {isAssembler && (
          <div className="space-y-1" data-testid="circuit-crafter-controls">
            <label className="flex items-center gap-1.5 text-[#dbe2ee] cursor-pointer">
              <input
                type="checkbox"
                data-testid="circuit-crafter-set-recipe"
                checked={Boolean(beh.setRecipe)}
                onChange={(e) => updateBehavior({ setRecipe: e.target.checked })}
                className="accent-emerald-400"
              />
              <span>Set recipe</span>
            </label>
            <label className="flex items-center gap-1.5 text-[#dbe2ee] cursor-pointer">
              <input
                type="checkbox"
                data-testid="circuit-crafter-read-ingredients"
                checked={Boolean(beh.readIngredients)}
                onChange={(e) => updateBehavior({ readIngredients: e.target.checked })}
                className="accent-emerald-400"
              />
              <span>Read ingredients</span>
            </label>
            <label className="flex items-center gap-1.5 text-[#dbe2ee] cursor-pointer">
              <input
                type="checkbox"
                data-testid="circuit-crafter-read-contents"
                checked={Boolean(beh.readContents)}
                onChange={(e) => updateBehavior({ readContents: e.target.checked })}
                className="accent-emerald-400"
              />
              <span>Read contents</span>
            </label>
            {beh.readContents && (
              <label className="flex items-center gap-1.5 pl-4 text-[#9aa0ac] cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(beh.readContentsIncludeInCrafting)}
                  onChange={(e) =>
                    updateBehavior({ readContentsIncludeInCrafting: e.target.checked })
                  }
                  className="accent-emerald-400"
                />
                <span>Include in crafting</span>
              </label>
            )}
            <div className="flex items-center justify-between gap-1">
              <label className="flex items-center gap-1.5 text-[#dbe2ee] cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="circuit-crafter-read-working"
                  checked={Boolean(beh.readWorking)}
                  onChange={(e) =>
                    updateBehavior({
                      readWorking: e.target.checked,
                      workingSignal: beh.workingSignal || 'signal_W',
                    })
                  }
                  className="accent-emerald-400"
                />
                <span>Read working</span>
              </label>
              {beh.readWorking && (
                <SignalSelect
                  ariaLabel="Working signal"
                  value={beh.workingSignal || 'signal_W'}
                  onChange={(val) => updateBehavior({ workingSignal: val })}
                  options={signalOptions}
                />
              )}
            </div>
            <div className="flex items-center justify-between gap-1">
              <label className="flex items-center gap-1.5 text-[#dbe2ee] cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="circuit-crafter-read-finished"
                  checked={Boolean(beh.readRecipeFinished)}
                  onChange={(e) =>
                    updateBehavior({
                      readRecipeFinished: e.target.checked,
                      recipeFinishedSignal: beh.recipeFinishedSignal || 'signal_F',
                    })
                  }
                  className="accent-emerald-400"
                />
                <span>Recipe finished</span>
              </label>
              {beh.readRecipeFinished && (
                <SignalSelect
                  ariaLabel="Recipe finished signal"
                  value={beh.recipeFinishedSignal || 'signal_F'}
                  onChange={(val) => updateBehavior({ recipeFinishedSignal: val })}
                  options={signalOptions}
                />
              )}
            </div>
          </div>
        )}

        {/* 3. Beeport 2.0 Circuit Modes (Logistic Contents vs Bee Stats X/Y/Z/T) */}
        {isBeeport && (() => {
          const beeportActive = Boolean(beh.readContents || beh.beeportReadMode);
          const beeportMode: BeeportCircuitReadMode = beh.beeportReadMode ?? 'logistic_contents';
          return (
            <div className="space-y-1" data-testid="circuit-beeport-controls">
              <label className="flex items-center gap-1.5 text-[#dbe2ee] cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="circuit-beeport-enable"
                  checked={beeportActive}
                  onChange={(e) =>
                    updateBehavior(
                      e.target.checked
                        ? { readContents: true, beeportReadMode: beeportMode }
                        : { readContents: false, beeportReadMode: undefined }
                    )
                  }
                  className="accent-amber-400"
                />
                <span>Read beeport network</span>
              </label>
              {beeportActive && (
                <>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'logistic_contents', label: 'Logistic' },
                        { id: 'bee_stats', label: 'Bee stats' },
                        { id: 'both', label: 'Both' },
                      ] as ReadonlyArray<{ id: BeeportCircuitReadMode; label: string }>
                    ).map((opt) => {
                      const active = beeportMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`circuit-beeport-mode-${opt.id}`}
                          onClick={() =>
                            updateBehavior({ readContents: true, beeportReadMode: opt.id })
                          }
                          className={`px-1 py-0.5 rounded border text-[8px] font-semibold ${
                            active
                              ? 'bg-amber-900/70 border-amber-400/70 text-amber-100'
                              : 'bg-[#14171d] border-[#2c313d] text-[#9aa0ac]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  {(beeportMode === 'bee_stats' || beeportMode === 'both') && (
                    <div className="grid grid-cols-2 gap-1 pt-0.5">
                      <label className="flex items-center justify-between gap-1 text-[8px] text-[#9aa0ac]">
                        <span>Avail Forager</span>
                        <SignalSelect
                          ariaLabel="Available Forager bees signal"
                          value={beh.availableLogisticSignal || 'signal_X'}
                          onChange={(val) => updateBehavior({ availableLogisticSignal: val })}
                          options={signalOptions}
                        />
                      </label>
                      <label className="flex items-center justify-between gap-1 text-[8px] text-[#9aa0ac]">
                        <span>Total Forager</span>
                        <SignalSelect
                          ariaLabel="Total Forager bees signal"
                          value={beh.totalLogisticSignal || 'signal_Y'}
                          onChange={(val) => updateBehavior({ totalLogisticSignal: val })}
                          options={signalOptions}
                        />
                      </label>
                      <label className="flex items-center justify-between gap-1 text-[8px] text-[#9aa0ac]">
                        <span>Avail Worker</span>
                        <SignalSelect
                          ariaLabel="Available Worker bees signal"
                          value={beh.availableConstructionSignal || 'signal_Z'}
                          onChange={(val) => updateBehavior({ availableConstructionSignal: val })}
                          options={signalOptions}
                        />
                      </label>
                      <label className="flex items-center justify-between gap-1 text-[8px] text-[#9aa0ac]">
                        <span>Total Worker</span>
                        <SignalSelect
                          ariaLabel="Total Worker bees signal"
                          value={beh.totalConstructionSignal || 'signal_T'}
                          onChange={(val) => updateBehavior({ totalConstructionSignal: val })}
                          options={signalOptions}
                        />
                      </label>
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })()}

        {/* 4. Nuclear Reactor & Heating Tower 2.0 (Read Temperature & Read Fuel) */}
        {isThermalSource && (
          <div className="space-y-1" data-testid="circuit-thermal-controls">
            <div className="flex items-center justify-between gap-1">
              <label className="flex items-center gap-1.5 text-[#dbe2ee] cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="circuit-thermal-read-temp"
                  checked={Boolean(beh.readTemperature)}
                  onChange={(e) =>
                    updateBehavior({
                      readTemperature: e.target.checked,
                      temperatureSignal: beh.temperatureSignal || 'signal_T',
                    })
                  }
                  className="accent-orange-400"
                />
                <span>Read temp ({Math.floor(m.temperatureC ?? 15)}°C)</span>
              </label>
              {beh.readTemperature && (
                <SignalSelect
                  ariaLabel="Temperature signal"
                  value={beh.temperatureSignal || 'signal_T'}
                  onChange={(val) => updateBehavior({ temperatureSignal: val })}
                  options={signalOptions}
                />
              )}
            </div>
            <label className="flex items-center gap-1.5 text-[#dbe2ee] cursor-pointer">
              <input
                type="checkbox"
                data-testid="circuit-thermal-read-fuel"
                checked={Boolean(beh.readFuel)}
                onChange={(e) => updateBehavior({ readFuel: e.target.checked })}
                className="accent-orange-400"
              />
              <span>Read fuel (buffered + burning)</span>
            </label>
          </div>
        )}

        {/* 5. Mining Drill & Pumpjack 2.0 (Read resources: This drill vs Entire patch) */}
        {isDrillOrPumpjack && (
          <div className="space-y-1" data-testid="circuit-drill-controls">
            <label className="flex items-center gap-1.5 text-[#dbe2ee] cursor-pointer">
              <input
                type="checkbox"
                data-testid="circuit-drill-read-resources"
                checked={Boolean(beh.readResources)}
                onChange={(e) =>
                  updateBehavior({
                    readResources: e.target.checked,
                    resourceReadMode: beh.resourceReadMode ?? 'this_miner',
                  })
                }
                className="accent-emerald-400"
              />
              <span>Read resources</span>
            </label>
            {beh.readResources && (
              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    { id: 'this_miner', label: 'This drill' },
                    { id: 'entire_patch', label: 'Entire patch' },
                  ] as ReadonlyArray<{ id: DrillResourceReadMode; label: string }>
                ).map((opt) => {
                  const active = (beh.resourceReadMode ?? 'this_miner') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`circuit-drill-mode-${opt.id}`}
                      onClick={() => updateBehavior({ readResources: true, resourceReadMode: opt.id })}
                      className={`px-1 py-0.5 rounded border text-[8px] font-semibold ${
                        active
                          ? 'bg-emerald-900/70 border-emerald-400/70 text-emerald-100'
                          : 'bg-[#14171d] border-[#2c313d] text-[#9aa0ac]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 6. Generic Read Contents & Small Lamp RGB for non-specialized wired entities */}
        {!isCombinator && !isBeltOrTunnel && !isAssembler && !isBeeport && !isThermalSource && (
          <div className="space-y-1">
            {(m.type === 'chest' ||
              m.type === 'inserter' ||
              m.type === 'furnace' ||
              m.variantItemId === 'pipe' ||
              m.variantItemId === 'pipe_to_ground' ||
              m.variantItemId === 'storage_tank') && (
              <label className="flex items-center gap-1.5 text-[#dbe2ee] cursor-pointer">
                <input
                  type="checkbox"
                  checked={
                    m.variantItemId === 'pipe' ||
                    m.variantItemId === 'pipe_to_ground' ||
                    m.variantItemId === 'storage_tank'
                      ? beh.readContents !== false
                      : Boolean(beh.readContents)
                  }
                  onChange={(e) => updateBehavior({ readContents: e.target.checked })}
                  className="accent-emerald-400"
                />
                <span>Read contents</span>
              </label>
            )}
            {m.variantItemId === 'small_lamp' && (
              <label className="flex items-center gap-1.5 text-[#dbe2ee] cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(beh.lampUseColors)}
                  onChange={(e) => updateBehavior({ lampUseColors: e.target.checked })}
                  className="accent-sky-400"
                />
                <span>Use color signals (RGB)</span>
              </label>
            )}
          </div>
        )}

        {/* 7. Generic Enable / Disable Condition Row (with R/G wire source toggles) */}
        {supportsEnableDisable && (
          <div className="space-y-1 pt-0.5" data-testid="circuit-enable-disable-controls">
            <label className="flex items-center gap-1.5 text-[#dbe2ee] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(beh.enableDisable)}
                onChange={(e) =>
                  updateBehavior({
                    enableDisable: e.target.checked,
                    condition: beh.condition ?? defaultCond,
                  })
                }
                className="accent-emerald-400"
              />
              <span>Enable / disable</span>
            </label>
            {beh.enableDisable && (
              <div className="flex flex-wrap items-center gap-1 bg-[#12151b] p-1 rounded border border-[#262b36]">
                <WireMaskPills
                  mask={defaultCond.leftNetworks}
                  onChange={(leftNetworks) =>
                    updateBehavior({ condition: { ...defaultCond, leftNetworks } })
                  }
                  testIdPrefix="circuit-en-left"
                />
                <SignalSelect
                  ariaLabel="Condition left signal"
                  value={defaultCond.leftSignal}
                  onChange={(leftSignal) =>
                    updateBehavior({ condition: { ...defaultCond, leftSignal } })
                  }
                  options={signalOptions}
                  includeWildcards
                />
                <select
                  aria-label="Condition comparator"
                  value={defaultCond.comparator}
                  onChange={(e) =>
                    updateBehavior({
                      condition: {
                        ...defaultCond,
                        comparator: e.target.value as CircuitComparator,
                      },
                    })
                  }
                  className="bg-[#14171d] border border-[#2f3542] rounded px-1 py-0.5 text-[8.5px] text-amber-300"
                >
                  {COMPARATORS.map((op) => (
                    <option key={op} value={op}>
                      {op}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  aria-label="Condition constant"
                  value={defaultCond.rightConstant ?? 0}
                  onChange={(e) =>
                    updateBehavior({
                      condition: {
                        ...defaultCond,
                        rightSignal: null,
                        rightConstant: Math.trunc(Number(e.target.value) || 0),
                      },
                    })
                  }
                  className="w-14 bg-[#14171d] border border-[#2f3542] rounded px-1 py-0.5 text-[8.5px] text-[#e2e8f0]"
                />
              </div>
            )}
          </div>
        )}

        {/* 8. Decider Combinator 2.0 (Per-clause R/G wire toggles & multi-output rows) */}
        {m.variantItemId === 'decider_combinator' && (() => {
          const dec: DeciderCombinatorConfig = m.deciderConfig ?? {
            conditions: [{ leftSignal: 'signal_A', comparator: '>', rightConstant: 0 }],
            outputs: [{ signal: 'signal_A', copyCountFromInput: false }],
          };
          const patchDec = (next: DeciderCombinatorConfig) => {
            onSetMachineCircuitConfig(gx, gz, { deciderConfig: next });
          };
          return (
            <div className="space-y-1.5" data-testid="circuit-decider-editor">
              <div className="flex items-center justify-between">
                <span className="text-[8px] text-[#9aa0ac] uppercase">Conditions</span>
                {dec.conditions.length < 8 && (
                  <button
                    type="button"
                    data-testid="decider-add-cond"
                    onClick={() =>
                      patchDec({
                        ...dec,
                        conditions: [
                          ...dec.conditions,
                          { leftSignal: 'signal_B', comparator: '>', rightConstant: 0, logicOp: 'AND' },
                        ],
                      })
                    }
                    className="px-1.5 py-0.5 rounded bg-[#1d222c] border border-[#343c4d] text-emerald-300 text-[7.5px]"
                  >
                    + Cond
                  </button>
                )}
              </div>
              {dec.conditions.map((cond, idx) => (
                <div
                  key={idx}
                  data-testid={`decider-cond-row-${idx}`}
                  className="bg-[#12151b] p-1 rounded border border-[#262b36] space-y-1"
                >
                  <div className="flex items-center justify-between gap-1">
                    {idx > 0 ? (
                      <button
                        type="button"
                        data-testid={`decider-cond-op-${idx}`}
                        onClick={() => {
                          const nextConds = dec.conditions.map((c, i) =>
                            i === idx ? { ...c, logicOp: c.logicOp === 'OR' ? ('AND' as const) : ('OR' as const) } : c
                          );
                          patchDec({ ...dec, conditions: nextConds });
                        }}
                        className="px-1 py-0.5 rounded bg-amber-950/60 border border-amber-500/40 text-amber-200 text-[7.5px] font-bold"
                      >
                        {cond.logicOp === 'OR' ? 'OR' : 'AND'}
                      </button>
                    ) : (
                      <span className="text-[7.5px] text-[#64748b]">IF</span>
                    )}
                    <WireMaskPills
                      mask={cond.leftNetworks}
                      onChange={(leftNetworks) => {
                        const nextConds = dec.conditions.map((c, i) =>
                          i === idx ? { ...c, leftNetworks } : c
                        );
                        patchDec({ ...dec, conditions: nextConds });
                      }}
                      testIdPrefix={`decider-cond-${idx}-left`}
                    />
                    <SignalSelect
                      ariaLabel={`Condition ${idx + 1} left signal`}
                      value={cond.leftSignal}
                      onChange={(leftSignal) => {
                        const nextConds = dec.conditions.map((c, i) =>
                          i === idx ? { ...c, leftSignal } : c
                        );
                        patchDec({ ...dec, conditions: nextConds });
                      }}
                      options={signalOptions}
                      includeWildcards
                    />
                    {dec.conditions.length > 1 && (
                      <button
                        type="button"
                        aria-label="Remove condition"
                        onClick={() =>
                          patchDec({
                            ...dec,
                            conditions: dec.conditions.filter((_, i) => i !== idx),
                          })
                        }
                        className="text-red-400 px-1 text-[8px]"
                      >
                        x
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <select
                      aria-label={`Condition ${idx + 1} comparator`}
                      value={cond.comparator}
                      onChange={(e) => {
                        const nextConds = dec.conditions.map((c, i) =>
                          i === idx ? { ...c, comparator: e.target.value as CircuitComparator } : c
                        );
                        patchDec({ ...dec, conditions: nextConds });
                      }}
                      className="bg-[#14171d] border border-[#2f3542] rounded px-1 py-0.5 text-[8.5px] text-amber-300"
                    >
                      {COMPARATORS.map((op) => (
                        <option key={op} value={op}>
                          {op}
                        </option>
                      ))}
                    </select>
                    <SignalSelect
                      ariaLabel={`Condition ${idx + 1} right signal`}
                      value={cond.rightSignal ?? ''}
                      allowEmpty
                      emptyLabel="Const"
                      onChange={(rightSig) => {
                        const nextConds = dec.conditions.map((c, i) =>
                          i === idx
                            ? {
                                ...c,
                                rightSignal: rightSig || null,
                                rightConstant: rightSig ? undefined : (c.rightConstant ?? 0),
                              }
                            : c
                        );
                        patchDec({ ...dec, conditions: nextConds });
                      }}
                      options={signalOptions}
                    />
                    {cond.rightSignal ? (
                      <WireMaskPills
                        mask={cond.rightNetworks}
                        onChange={(rightNetworks) => {
                          const nextConds = dec.conditions.map((c, i) =>
                            i === idx ? { ...c, rightNetworks } : c
                          );
                          patchDec({ ...dec, conditions: nextConds });
                        }}
                        testIdPrefix={`decider-cond-${idx}-right`}
                      />
                    ) : (
                      <input
                        type="number"
                        aria-label={`Condition ${idx + 1} constant`}
                        value={cond.rightConstant ?? 0}
                        onChange={(e) => {
                          const nextConds = dec.conditions.map((c, i) =>
                            i === idx
                              ? { ...c, rightConstant: Math.trunc(Number(e.target.value) || 0) }
                              : c
                          );
                          patchDec({ ...dec, conditions: nextConds });
                        }}
                        className="w-14 bg-[#14171d] border border-[#2f3542] rounded px-1 py-0.5 text-[8.5px] text-[#e2e8f0]"
                      />
                    )}
                  </div>
                </div>
              ))}

              <div className="flex items-center justify-between pt-0.5">
                <span className="text-[8px] text-[#9aa0ac] uppercase">Outputs</span>
                {dec.outputs.length < 8 && (
                  <button
                    type="button"
                    data-testid="decider-add-out"
                    onClick={() =>
                      patchDec({
                        ...dec,
                        outputs: [...dec.outputs, { signal: 'signal_B', copyCountFromInput: false }],
                      })
                    }
                    className="px-1.5 py-0.5 rounded bg-[#1d222c] border border-[#343c4d] text-sky-300 text-[7.5px]"
                  >
                    + Out
                  </button>
                )}
              </div>
              {dec.outputs.map((outRow: DeciderCombinatorOutput, oIdx: number) => {
                const hasEachCond = dec.conditions.some((c) => c.leftSignal === SIGNAL_EACH);
                return (
                  <div
                    key={oIdx}
                    data-testid={`decider-out-row-${oIdx}`}
                    className="flex flex-wrap items-center gap-1 bg-[#12151b] p-1 rounded border border-[#262b36]"
                  >
                    <SignalSelect
                      ariaLabel={`Output ${oIdx + 1} signal`}
                      value={outRow.signal}
                      onChange={(signal) => {
                        const nextOuts = dec.outputs.map((o, i) =>
                          i === oIdx ? { ...o, signal } : o
                        );
                        patchDec({ ...dec, outputs: nextOuts });
                      }}
                      options={signalOptions}
                      wildcardMode={hasEachCond ? 'output_with_each' : 'output'}
                    />
                    <button
                      type="button"
                      data-testid={`decider-out-copy-${oIdx}`}
                      onClick={() => {
                        const nextOuts = dec.outputs.map((o, i) =>
                          i === oIdx ? { ...o, copyCountFromInput: !o.copyCountFromInput } : o
                        );
                        patchDec({ ...dec, outputs: nextOuts });
                      }}
                      className={`px-1 py-0.5 rounded border text-[7.5px] ${
                        outRow.copyCountFromInput
                          ? 'bg-sky-900/70 border-sky-400/70 text-sky-100'
                          : 'bg-[#14171d] border-[#2c313d] text-[#9aa0ac]'
                      }`}
                    >
                      {outRow.copyCountFromInput ? 'Input' : 'Const'}
                    </button>
                    {outRow.copyCountFromInput ? (
                      <WireMaskPills
                        mask={outRow.networks}
                        onChange={(networks) => {
                          const nextOuts = dec.outputs.map((o, i) =>
                            i === oIdx ? { ...o, networks } : o
                          );
                          patchDec({ ...dec, outputs: nextOuts });
                        }}
                        testIdPrefix={`decider-out-${oIdx}`}
                      />
                    ) : (
                      <input
                        type="number"
                        aria-label={`Output ${oIdx + 1} constant value`}
                        data-testid={`decider-out-const-${oIdx}`}
                        value={outRow.constantValue ?? 1}
                        onChange={(e) => {
                          const nextOuts = dec.outputs.map((o, i) =>
                            i === oIdx
                              ? { ...o, constantValue: Math.trunc(Number(e.target.value) || 0) }
                              : o
                          );
                          patchDec({ ...dec, outputs: nextOuts });
                        }}
                        className="w-12 bg-[#14171d] border border-[#2f3542] rounded px-1 py-0.5 text-[8.5px] text-[#e2e8f0]"
                      />
                    )}
                    {dec.outputs.length > 1 && (
                      <button
                        type="button"
                        aria-label="Remove output"
                        onClick={() =>
                          patchDec({
                            ...dec,
                            outputs: dec.outputs.filter((_, i) => i !== oIdx),
                          })
                        }
                        className="text-red-400 px-1 text-[8px] ml-auto"
                      >
                        x
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })()}

        {/* 9. Selector Combinator 2.0 (All 7 modes) */}
        {m.variantItemId === 'selector_combinator' && (() => {
          const sel: SelectorCombinatorConfig = m.selectorConfig ?? {
            mode: 'select',
            sortDescending: true,
            indexConstant: 0,
          };
          const patchSel = (partial: Partial<SelectorCombinatorConfig>) => {
            onSetMachineCircuitConfig(gx, gz, { selectorConfig: { ...sel, ...partial } });
          };
          return (
            <div className="space-y-1.5" data-testid="circuit-selector-editor">
              <select
                aria-label="Selector mode"
                data-testid="selector-mode-select"
                value={sel.mode}
                onChange={(e) => patchSel({ mode: e.target.value as SelectorMode })}
                className="w-full bg-[#14171d] border border-[#2f3542] rounded px-1.5 py-0.5 text-[8.5px] text-amber-200"
              >
                {SELECTOR_MODES.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>

              {sel.mode === 'select' && (
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    data-testid="selector-sort-toggle"
                    onClick={() => patchSel({ sortDescending: sel.sortDescending === false })}
                    className="px-1.5 py-0.5 rounded bg-[#14171d] border border-[#2f3542] text-emerald-300 text-[8px]"
                  >
                    {sel.sortDescending === false ? 'Ascending' : 'Descending'}
                  </button>
                  <SignalSelect
                    ariaLabel="Selector index signal"
                    value={sel.indexSignal ?? ''}
                    allowEmpty
                    emptyLabel="Idx #"
                    onChange={(sig) => patchSel({ indexSignal: sig || null })}
                    options={signalOptions}
                  />
                  {!sel.indexSignal && (
                    <input
                      type="number"
                      min={0}
                      aria-label="Selector index constant"
                      value={sel.indexConstant ?? 0}
                      onChange={(e) =>
                        patchSel({ indexConstant: Math.max(0, Math.trunc(Number(e.target.value) || 0)) })
                      }
                      className="w-12 bg-[#14171d] border border-[#2f3542] rounded px-1 py-0.5 text-[8.5px]"
                    />
                  )}
                </div>
              )}

              {sel.mode === 'count' && (
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[#9aa0ac]">Output signal</span>
                  <SignalSelect
                    ariaLabel="Count output signal"
                    value={sel.countOutputSignal || 'signal_C'}
                    onChange={(countOutputSignal) => patchSel({ countOutputSignal })}
                    options={signalOptions}
                  />
                </div>
              )}

              {sel.mode === 'random' && (
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[#9aa0ac]">Interval (ticks)</span>
                  <input
                    type="number"
                    min={1}
                    aria-label="Random update interval ticks"
                    value={sel.randomIntervalTicks ?? 60}
                    onChange={(e) =>
                      patchSel({
                        randomIntervalTicks: Math.max(1, Math.trunc(Number(e.target.value) || 60)),
                      })
                    }
                    className="w-16 bg-[#14171d] border border-[#2f3542] rounded px-1 py-0.5 text-[8.5px]"
                  />
                </div>
              )}

              {sel.mode === 'quality_filter' && (
                <div className="flex items-center gap-1">
                  <select
                    aria-label="Quality comparator"
                    value={sel.qualityComparator ?? '='}
                    onChange={(e) =>
                      patchSel({ qualityComparator: e.target.value as CircuitComparator })
                    }
                    className="bg-[#14171d] border border-[#2f3542] rounded px-1 py-0.5 text-[8.5px] text-amber-300"
                  >
                    {COMPARATORS.map((op) => (
                      <option key={op} value={op}>
                        {op}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Quality filter tier"
                    data-testid="selector-quality-tier"
                    value={sel.qualityFilter ?? 'normal'}
                    onChange={(e) => patchSel({ qualityFilter: e.target.value as CapytorioQualityId })}
                    className="flex-1 bg-[#14171d] border border-[#2f3542] rounded px-1 py-0.5 text-[8.5px] capitalize"
                  >
                    {CAPYTORIO_QUALITY_ORDER.map((q) => (
                      <option key={q} value={q}>
                        {q}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {sel.mode === 'quality_transfer' && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[#9aa0ac]">Target signal</span>
                    <SignalSelect
                      ariaLabel="Quality transfer target signal"
                      value={sel.qualityTargetSignal || 'iron_plate'}
                      onChange={(qualityTargetSignal) => patchSel({ qualityTargetSignal })}
                      options={signalOptions}
                    />
                  </div>
                  <label className="flex items-center gap-1.5 text-[#9aa0ac] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(sel.copyTargetCount)}
                      onChange={(e) => patchSel({ copyTargetCount: e.target.checked })}
                      className="accent-emerald-400"
                    />
                    <span>Preserve target count</span>
                  </label>
                </div>
              )}
            </div>
          );
        })()}

        {/* 10. Constant Combinator Editor */}
        {m.variantItemId === 'constant_combinator' && (() => {
          const cfg: ConstantCombinatorConfig = m.constantConfig ?? { enabled: true, signals: [] };
          const patchConst = (next: ConstantCombinatorConfig) => {
            onSetMachineCircuitConfig(gx, gz, { constantConfig: next });
          };
          return (
            <div className="space-y-1" data-testid="circuit-constant-editor">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-[#dbe2ee] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cfg.enabled !== false}
                    onChange={(e) => patchConst({ ...cfg, enabled: e.target.checked })}
                    className="accent-emerald-400"
                  />
                  <span>Output enabled</span>
                </label>
                {cfg.signals.length < 16 && (
                  <button
                    type="button"
                    onClick={() =>
                      patchConst({
                        ...cfg,
                        signals: [...cfg.signals, { signal: 'signal_A', count: 1 }],
                      })
                    }
                    className="px-1.5 py-0.5 rounded bg-[#1d222c] border border-[#343c4d] text-emerald-300 text-[7.5px]"
                  >
                    + Signal
                  </button>
                )}
              </div>
              {cfg.signals.map((row, idx) => (
                <div key={idx} className="flex items-center gap-1">
                  <SignalSelect
                    ariaLabel={`Constant signal ${idx + 1}`}
                    value={row.signal}
                    onChange={(signal) =>
                      patchConst({
                        ...cfg,
                        signals: cfg.signals.map((s, i) => (i === idx ? { ...s, signal } : s)),
                      })
                    }
                    options={signalOptions}
                  />
                  <input
                    type="number"
                    aria-label={`Constant count ${idx + 1}`}
                    value={row.count}
                    onChange={(e) =>
                      patchConst({
                        ...cfg,
                        signals: cfg.signals.map((s, i) =>
                          i === idx ? { ...s, count: Math.trunc(Number(e.target.value) || 0) } : s
                        ),
                      })
                    }
                    className="w-16 bg-[#14171d] border border-[#2f3542] rounded px-1 py-0.5 text-[8.5px]"
                  />
                  <button
                    type="button"
                    aria-label="Remove constant signal"
                    onClick={() =>
                      patchConst({
                        ...cfg,
                        signals: cfg.signals.filter((_, i) => i !== idx),
                      })
                    }
                    className="text-red-400 px-1 text-[8px]"
                  >
                    x
                  </button>
                </div>
              ))}
            </div>
          );
        })()}

        {/* 11. Arithmetic Combinator Editor */}
        {m.variantItemId === 'arithmetic_combinator' && (() => {
          const arith: ArithmeticCombinatorConfig = m.arithmeticConfig ?? {
            leftSignal: 'signal_A',
            operation: '+',
            rightConstant: 1,
            outputSignal: 'signal_A',
          };
          const patchArith = (partial: Partial<ArithmeticCombinatorConfig>) => {
            onSetMachineCircuitConfig(gx, gz, { arithmeticConfig: { ...arith, ...partial } });
          };
          return (
            <div className="space-y-1" data-testid="circuit-arithmetic-editor">
              <div className="flex flex-wrap items-center gap-1">
                <SignalSelect
                  ariaLabel="Arithmetic left signal"
                  value={arith.leftSignal ?? ''}
                  allowEmpty
                  emptyLabel="Const"
                  onChange={(sig) =>
                    patchArith({
                      leftSignal: sig || null,
                      leftConstant: sig ? undefined : (arith.leftConstant ?? 0),
                    })
                  }
                  options={signalOptions}
                  includeWildcards
                />
                {!arith.leftSignal && (
                  <input
                    type="number"
                    aria-label="Arithmetic left constant"
                    value={arith.leftConstant ?? 0}
                    onChange={(e) =>
                      patchArith({ leftConstant: Math.trunc(Number(e.target.value) || 0) })
                    }
                    className="w-12 bg-[#14171d] border border-[#2f3542] rounded px-1 py-0.5 text-[8.5px]"
                  />
                )}
                <select
                  aria-label="Arithmetic operation"
                  value={arith.operation}
                  onChange={(e) => patchArith({ operation: e.target.value as ArithmeticOp })}
                  className="bg-[#14171d] border border-[#2f3542] rounded px-1 py-0.5 text-[8.5px] text-amber-300"
                >
                  {ARITHMETIC_OPS.map((op) => (
                    <option key={op} value={op}>
                      {op}
                    </option>
                  ))}
                </select>
                <SignalSelect
                  ariaLabel="Arithmetic right signal"
                  value={arith.rightSignal ?? ''}
                  allowEmpty
                  emptyLabel="Const"
                  onChange={(sig) =>
                    patchArith({
                      rightSignal: sig || null,
                      rightConstant: sig ? undefined : (arith.rightConstant ?? 0),
                    })
                  }
                  options={signalOptions}
                />
                {!arith.rightSignal && (
                  <input
                    type="number"
                    aria-label="Arithmetic right constant"
                    value={arith.rightConstant ?? 0}
                    onChange={(e) =>
                      patchArith({ rightConstant: Math.trunc(Number(e.target.value) || 0) })
                    }
                    className="w-12 bg-[#14171d] border border-[#2f3542] rounded px-1 py-0.5 text-[8.5px]"
                  />
                )}
              </div>
              <div className="flex items-center justify-between gap-1">
                <span className="text-[#9aa0ac]">Output</span>
                <SignalSelect
                  ariaLabel="Arithmetic output signal"
                  value={arith.outputSignal}
                  onChange={(outputSignal) => patchArith({ outputSignal })}
                  options={signalOptions}
                  includeWildcards
                />
              </div>
            </div>
          );
        })()}
      </div>
    );
  }
);
