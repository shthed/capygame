import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Crosshair,
  Flame,
  Fuel,
  Gauge,
  Layers,
  Link2,
  LogIn,
  LogOut,
  Navigation,
  RotateCw,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  TrainFront,
  Unlink2,
  X,
} from 'lucide-react';
import type {
  CapytorioTrainState,
  CapytorioVehicleState,
} from '../../engine/capytorio/CapytorioRailContracts';
import type {
  CapytorioHandheldWeaponId,
  CapytorioHeroWeaponLoadoutState,
} from '../../engine/capytorio/CapytorioDogContracts';

const BAR_FRAME =
  'rounded-[3px] bg-[#1b1e24]/95 border border-[#4a4f5b] border-b-[#0e1014] border-r-[#0e1014] shadow-[0_8px_24px_rgba(0,0,0,0.65)]';

const BTN_IDLE =
  'bg-[#2b2e35] hover:bg-[#3a3f4a] border border-[#4a4f5b] border-b-[#121418] border-r-[#121418] text-[#e4e6eb]';

const BTN_ACTIVE =
  'bg-[#e58926] hover:bg-[#ef9837] border border-[#f8c173] border-b-[#8b4f0f] border-r-[#8b4f0f] text-[#151618] font-bold';

const BTN_CONFIRM =
  'bg-[#1f5c2d] hover:bg-[#277338] border border-[#4ade80] border-b-[#0f2e17] border-r-[#0f2e17] text-[#dcfce7] font-bold';

const BTN_GHOST_CONFIRM =
  'bg-[#163a5c] hover:bg-[#1e4c78] border border-[#60a5fa] border-b-[#0c2136] border-r-[#0c2136] text-[#dbeafe] font-bold';

const BTN_DISABLED =
  'bg-[#20232a] border border-[#323640] text-[#5e6573] cursor-not-allowed';

const RAIL_DIR16_LABELS: readonly string[] = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
];

export interface CapytorioVehicleHudBarProps {
  isRailToolActive: boolean;
  isRailTrackTool: boolean;
  railDir16: number;
  railElevatedLayer: boolean;
  railElevatedUnlocked: boolean;
  railGhostLocked: boolean;
  railPreviewSegments: number;
  railPreviewRamps: number;
  railPreviewSupports: number;
  railPreviewValid: boolean;
  railPreviewIsGhost: boolean;
  railPreviewAffordable: boolean;
  railPreviewReason: string | null;
  freeBuildMode: boolean;
  hasEnterableVehicle: boolean;
  hasEnterableTrain: boolean;
  embarkedVehicle: CapytorioVehicleState | null;
  embarkedFuelPct: number;
  embarkedTrain: CapytorioTrainState | null;
  embarkedTrainFuelPct: number;
  embarkedTrainCanCouple: boolean;
  embarkedTrainCanDecouple: boolean;
  embarkedTrainSteerBias: -1 | 0 | 1;
  embarkedTrainHasUpcomingJunction: boolean;
  nearestBoopDog: { dogId: number; distTiles: number; lx: number; lz: number } | null;
  heroWeaponLoadout?: CapytorioHeroWeaponLoadoutState | null;
  heroActiveWeaponAmmoCount?: number;
  activeEscortDroneCount?: number;
  onToggleRailElevatedLayer: () => void;
  onConfirmRailGhost: () => void;
  onRotateRailGhost: () => void;
  onCancelRailGhost: () => void;
  onEmbarkVehicle: () => void;
  onEmbarkTrain: () => void;
  onDisembarkTrain: () => void;
  onCoupleTrain: () => void;
  onDecoupleTrain: () => void;
  onRefuelTrain: () => void;
  onSetTrainSteerBias: (bias: -1 | 0 | 1) => void;
  onInspectEmbarkedTrain: () => void;
  onSetVehicleAutoFire: (vehicleId: number, enabled: boolean) => void;
  onSelectVehicleWeapon?: (vehicleId: number, weaponIndex: number) => void;
  onFireVehicleManual: () => void;
  onSetVehicleFireHeld?: (held: boolean) => void;
  onDisembarkVehicle: () => void;
  onClearSpidertronWaypoints: (vehicleId: number) => void;
  onBoopShooDog: (dogId?: number) => void;
  onSelectHeroWeaponSlot?: (index: 0 | 1 | 2) => void;
  onFireHeroWeaponOrBoop?: () => void;
}

const VEHICLE_LABELS: Record<CapytorioVehicleState['kind'], string> = {
  car: 'Car',
  tank: 'Tank',
  spidertron: 'Spidertron',
};

const TANK_WEAPON_LABELS: readonly string[] = ['Cannon', 'Flamer', 'SMG'];

const HERO_WEAPON_SHORT_LABELS: Record<CapytorioHandheldWeaponId, string> = {
  pistol: 'Pistol',
  submachine_gun: 'SMG',
  shotgun: 'Shotgun',
  combat_shotgun: 'C-Shot',
  flamethrower: 'Flamer',
  rocket_launcher: 'Rocket',
  teslagun: 'Tesla',
  railgun: 'Railgun',
};

export const CapytorioVehicleHudBar: React.FC<CapytorioVehicleHudBarProps> = React.memo(
  ({
    isRailToolActive,
    isRailTrackTool,
    railDir16,
    railElevatedLayer,
    railElevatedUnlocked,
    railGhostLocked,
    railPreviewSegments,
    railPreviewRamps,
    railPreviewSupports,
    railPreviewValid,
    railPreviewIsGhost,
    railPreviewAffordable,
    railPreviewReason,
    freeBuildMode,
    hasEnterableVehicle,
    hasEnterableTrain,
    embarkedVehicle,
    embarkedFuelPct,
    embarkedTrain,
    embarkedTrainFuelPct,
    embarkedTrainCanCouple,
    embarkedTrainCanDecouple,
    embarkedTrainSteerBias,
    embarkedTrainHasUpcomingJunction,
    nearestBoopDog,
    heroWeaponLoadout,
    heroActiveWeaponAmmoCount = 0,
    activeEscortDroneCount = 0,
    onToggleRailElevatedLayer,
    onConfirmRailGhost,
    onRotateRailGhost,
    onCancelRailGhost,
    onEmbarkVehicle,
    onEmbarkTrain,
    onDisembarkTrain,
    onCoupleTrain,
    onDecoupleTrain,
    onRefuelTrain,
    onSetTrainSteerBias,
    onInspectEmbarkedTrain,
    onSetVehicleAutoFire,
    onSelectVehicleWeapon,
    onFireVehicleManual,
    onSetVehicleFireHeld,
    onDisembarkVehicle,
    onClearSpidertronWaypoints,
    onBoopShooDog,
    onSelectHeroWeaponSlot,
    onFireHeroWeaponOrBoop,
  }) => {
    const isDriving = embarkedVehicle !== null || embarkedTrain !== null;
    const showBoop = !isDriving && nearestBoopDog !== null;
    const showHeroWeapons =
      !isDriving &&
      Boolean(heroWeaponLoadout) &&
      (showBoop ||
        heroActiveWeaponAmmoCount > 0 ||
        activeEscortDroneCount > 0 ||
        Boolean(heroWeaponLoadout?.slots[1]?.weaponId) ||
        Boolean(heroWeaponLoadout?.slots[2]?.weaponId));
    const showEnterTrain = !isDriving && hasEnterableTrain;
    const showEnterVehicle = !isDriving && hasEnterableVehicle;
    const showPreviewReadout = railPreviewSegments > 0 && (railGhostLocked || railPreviewSegments > 1);
    const [isHoldingBoop, setIsHoldingBoop] = useState(false);
    const [isHoldingFire, setIsHoldingFire] = useState(false);
    const holdingFireRef = useRef(false);
    const boopIntervalRef = useRef<number | null>(null);
    const onBoopRef = useRef<() => void>(() => {});
    onBoopRef.current = onFireHeroWeaponOrBoop ?? (() => onBoopShooDog());
    const onSetVehicleFireHeldRef = useRef(onSetVehicleFireHeld);
    onSetVehicleFireHeldRef.current = onSetVehicleFireHeld;
    const onFireVehicleManualRef = useRef(onFireVehicleManual);
    onFireVehicleManualRef.current = onFireVehicleManual;

    const stopRapidBoop = useCallback(() => {
      if (boopIntervalRef.current !== null) {
        window.clearInterval(boopIntervalRef.current);
        boopIntervalRef.current = null;
      }
      setIsHoldingBoop(false);
    }, []);

    const stopVehicleFireHold = useCallback(() => {
      if (!holdingFireRef.current) return;
      holdingFireRef.current = false;
      setIsHoldingFire(false);
      onSetVehicleFireHeldRef.current?.(false);
    }, []);

    const startVehicleFireHold = useCallback(() => {
      holdingFireRef.current = true;
      setIsHoldingFire(true);
      onSetVehicleFireHeldRef.current?.(true);
      onFireVehicleManualRef.current();
    }, []);

    const startRapidBoop = useCallback(() => {
      stopRapidBoop();
      setIsHoldingBoop(true);
      onBoopRef.current();
      boopIntervalRef.current = window.setInterval(() => {
        onBoopRef.current();
      }, 130);
    }, [stopRapidBoop]);

    useEffect(() => {
      if (!showBoop && !showHeroWeapons) {
        stopRapidBoop();
      }
    }, [showBoop, showHeroWeapons, stopRapidBoop]);

    useEffect(() => {
      if (!embarkedVehicle) {
        stopVehicleFireHold();
      }
    }, [embarkedVehicle, stopVehicleFireHold]);

    useEffect(() => {
      if (!isHoldingBoop) return;
      const handleRelease = () => stopRapidBoop();
      window.addEventListener('pointerup', handleRelease);
      window.addEventListener('pointercancel', handleRelease);
      window.addEventListener('blur', handleRelease);
      return () => {
        window.removeEventListener('pointerup', handleRelease);
        window.removeEventListener('pointercancel', handleRelease);
        window.removeEventListener('blur', handleRelease);
      };
    }, [isHoldingBoop, stopRapidBoop]);

    useEffect(() => {
      if (!isHoldingFire) return;
      const handleRelease = () => stopVehicleFireHold();
      window.addEventListener('pointerup', handleRelease);
      window.addEventListener('pointercancel', handleRelease);
      window.addEventListener('blur', handleRelease);
      return () => {
        window.removeEventListener('pointerup', handleRelease);
        window.removeEventListener('pointercancel', handleRelease);
        window.removeEventListener('blur', handleRelease);
      };
    }, [isHoldingFire, stopVehicleFireHold]);

    useEffect(() => stopRapidBoop, [stopRapidBoop]);
    useEffect(() => stopVehicleFireHold, [stopVehicleFireHold]);

    if (
      !isRailToolActive &&
      !railGhostLocked &&
      !showPreviewReadout &&
      !showEnterTrain &&
      !showEnterVehicle &&
      !embarkedVehicle &&
      !embarkedTrain &&
      !showBoop &&
      !showHeroWeapons
    ) {
      return null;
    }

    const safeFuelPct = Math.max(0, Math.min(100, Math.round(embarkedFuelPct)));
    const safeTrainFuelPct = Math.max(0, Math.min(100, Math.round(embarkedTrainFuelPct)));
    const dirHeading = RAIL_DIR16_LABELS[((railDir16 % 16) + 16) % 16] ?? 'N';
    const isGhostPlacement = railPreviewIsGhost || (!freeBuildMode && !railPreviewAffordable);
    const trainSpeedKmh = embarkedTrain ? Math.round(Math.abs(embarkedTrain.speedMps) * 3.6) : 0;
    const isTrainReversing = embarkedTrain ? embarkedTrain.speedMps < -0.15 : false;

    return (
      <div
        data-testid="capytorio-vehicle-hud-bar"
        aria-label="Rail, Train, Vehicle and Boop Controls"
        className="fixed bottom-[calc(86px+var(--sab))] left-[calc(0.5rem+var(--sal))] sm:left-1/2 sm:-translate-x-1/2 max-w-[calc(100vw-60px)] z-30 pointer-events-auto"
      >
        <div
          className={`${BAR_FRAME} px-2 py-1.5 flex flex-wrap items-center gap-1.5 min-w-0 text-[#e6e8ec] font-mono text-[10px]`}
        >
          {/* Blueprint-Style Ghost Rail Planner Bar */}
          {(isRailToolActive || railGhostLocked) && !isDriving && (
            <>
              {railGhostLocked && (
                <button
                  type="button"
                  data-testid="capytorio-rail-ghost-confirm-btn"
                  disabled={!railPreviewValid}
                  onClick={onConfirmRailGhost}
                  title={
                    !railPreviewValid
                      ? railPreviewReason ?? 'Ghost rail path is blocked'
                      : isGhostPlacement
                        ? 'Place blueprint rail ghosts for construction bots [Enter]'
                        : 'Build positioned ghost rail [Enter]'
                  }
                  className={`h-7 px-2.5 rounded-[2px] flex items-center gap-1 whitespace-nowrap shrink-0 ${
                    !railPreviewValid
                      ? BTN_DISABLED
                      : isGhostPlacement
                        ? `${BTN_GHOST_CONFIRM} cursor-pointer`
                        : `${BTN_CONFIRM} cursor-pointer`
                  }`}
                >
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>{isGhostPlacement ? 'Place Ghosts [Enter]' : 'Build Rail [Enter]'}</span>
                </button>
              )}

              {(isRailTrackTool || railGhostLocked) && (
                <button
                  type="button"
                  data-testid="capytorio-rail-rotate-btn"
                  onClick={onRotateRailGhost}
                  title="Rotate rail heading [R] / [Shift+R]"
                  className={`h-7 px-2 rounded-[2px] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${BTN_IDLE}`}
                >
                  <RotateCw className="w-3 h-3 shrink-0 text-[#38bdf8]" />
                  <span>Rotate {dirHeading} [R]</span>
                </button>
              )}

              <button
                type="button"
                data-testid="capytorio-rail-layer-toggle"
                aria-pressed={railElevatedLayer}
                onClick={onToggleRailElevatedLayer}
                title={
                  railElevatedUnlocked
                    ? 'Switch rail placement between Ground and Elevated layer [G]'
                    : 'Toggle Ground / Elevated rail preview layer [G]'
                }
                className={`h-7 px-2 rounded-[2px] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${
                  railElevatedLayer ? BTN_ACTIVE : BTN_IDLE
                }`}
              >
                <Layers className="w-3 h-3 shrink-0" />
                <span>{railElevatedLayer ? 'Elevated [G]' : 'Ground [G]'}</span>
              </button>

              {railGhostLocked && (
                <button
                  type="button"
                  data-testid="capytorio-rail-ghost-cancel-btn"
                  onClick={onCancelRailGhost}
                  title="Cancel positioned ghost rail [Esc]"
                  className={`h-7 px-2 rounded-[2px] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${BTN_IDLE}`}
                >
                  <X className="w-3 h-3 shrink-0 text-[#f87171]" />
                  <span>Cancel</span>
                </button>
              )}

              {showPreviewReadout ? (
                <span
                  data-testid="capytorio-rail-preview-readout"
                  className={`text-[10px] font-mono tabular-nums px-1 whitespace-nowrap shrink-0 ${
                    !railPreviewValid
                      ? 'text-[#f87171]'
                      : isGhostPlacement
                        ? railPreviewAffordable
                          ? 'text-[#60a5fa]'
                          : 'text-[#fbbf24]'
                        : railGhostLocked
                          ? 'text-[#86ef92]'
                          : 'text-[#38bdf8]'
                  }`}
                >
                  {!railPreviewValid && railPreviewReason
                    ? railPreviewReason
                    : `${railPreviewSegments} rail${railPreviewSegments === 1 ? '' : 's'}${
                        railPreviewRamps > 0 ? ` · ${railPreviewRamps} ramp` : ''
                      }${railPreviewSupports > 0 ? ` · ${railPreviewSupports} pier` : ''}`}
                </span>
              ) : (
                isRailTrackTool &&
                !railGhostLocked && (
                  <span className="text-[10px] text-[#9aa0ac] px-1 whitespace-nowrap shrink-0 hidden sm:inline">
                    Click/drag to position ghost rail
                  </span>
                )
              )}
            </>
          )}

          {/* Compact Board Train Chip (when standing near a locomotive) */}
          {showEnterTrain && (
            <button
              type="button"
              data-testid="capytorio-train-enter-btn"
              onClick={onEmbarkTrain}
              title="Board nearby locomotive [Enter]"
              className={`h-7 px-2.5 rounded-[2px] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${BTN_ACTIVE}`}
            >
              <TrainFront className="w-3.5 h-3.5 shrink-0" />
              <span>Board Train [Enter]</span>
            </button>
          )}

          {/* Compact Enter Vehicle Chip (when standing near a parked vehicle) */}
          {showEnterVehicle && (
            <button
              type="button"
              data-testid="capytorio-vehicle-enter-btn"
              onClick={onEmbarkVehicle}
              title="Board nearby vehicle [Enter]"
              className={`h-7 px-2 rounded-[2px] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${BTN_IDLE}`}
            >
              <LogIn className="w-3 h-3 shrink-0 text-[#f4b054]" />
              <span>Enter Vehicle [Enter]</span>
            </button>
          )}

          {/* Active Manual Train Driving HUD */}
          {embarkedTrain && (
            <div
              data-testid="capytorio-train-driving-bar"
              className="flex flex-wrap items-center gap-1.5 min-w-0"
            >
              <span className="px-1.5 py-0.5 rounded-[2px] bg-[#2a1f19] border border-[#e58926]/70 text-[#f4b054] font-bold uppercase tracking-wide inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                <TrainFront className="w-3 h-3 shrink-0" />
                <span>
                  {embarkedTrain.name} · {embarkedTrain.cars.length}c
                </span>
              </span>

              <span
                data-testid="capytorio-train-speed-readout"
                className="inline-flex items-center gap-1 text-[#cbd5e1] tabular-nums whitespace-nowrap shrink-0"
              >
                <Gauge className="w-3 h-3 text-[#38bdf8] shrink-0" />
                <span>
                  {isTrainReversing ? 'REV ' : ''}
                  {trainSpeedKmh} km/h
                </span>
              </span>

              <span className="inline-flex items-center gap-1 text-[#cbd5e1] tabular-nums whitespace-nowrap shrink-0">
                <Flame
                  className={`w-3 h-3 shrink-0 ${
                    !freeBuildMode && safeTrainFuelPct < 15 ? 'text-[#f87171]' : 'text-[#f59e0b]'
                  }`}
                />
                <span>{freeBuildMode ? 'Free' : `${safeTrainFuelPct}%`}</span>
              </span>

              {!freeBuildMode && safeTrainFuelPct < 80 && (
                <button
                  type="button"
                  data-testid="capytorio-train-refuel-btn"
                  onClick={onRefuelTrain}
                  title="Load burnable fuel from pocket into locomotive"
                  className={`h-7 px-2 rounded-[2px] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${BTN_IDLE}`}
                >
                  <Fuel className="w-3 h-3 shrink-0 text-[#f59e0b]" />
                  <span>Refuel</span>
                </button>
              )}

              {/* Junction Branch Selector (A = Left, Straight, D = Right) */}
              <div
                data-testid="capytorio-train-junction-controls"
                className={`inline-flex items-center rounded-[2px] border p-0.5 gap-0.5 shrink-0 ${
                  embarkedTrainHasUpcomingJunction
                    ? 'border-[#facc15] bg-[#262316]'
                    : 'border-[#3a3f4a] bg-[#14171d]'
                }`}
                title="Select upcoming rail switch branch [A] Left / Straight / [D] Right"
              >
                <button
                  type="button"
                  data-testid="capytorio-train-steer-left"
                  aria-pressed={embarkedTrainSteerBias === -1}
                  onClick={() => onSetTrainSteerBias(embarkedTrainSteerBias === -1 ? 0 : -1)}
                  className={`h-6 px-1.5 rounded-[2px] flex items-center gap-0.5 cursor-pointer ${
                    embarkedTrainSteerBias === -1 ? BTN_ACTIVE : BTN_IDLE
                  }`}
                >
                  <ArrowLeft className="w-3 h-3 shrink-0" />
                  <span>A</span>
                </button>
                <button
                  type="button"
                  data-testid="capytorio-train-steer-straight"
                  aria-pressed={embarkedTrainSteerBias === 0}
                  onClick={() => onSetTrainSteerBias(0)}
                  title="Go Straight at upcoming junction"
                  className={`h-6 px-1.5 rounded-[2px] flex items-center justify-center cursor-pointer ${
                    embarkedTrainSteerBias === 0 ? BTN_CONFIRM : BTN_IDLE
                  }`}
                >
                  <ArrowUp className="w-3 h-3 shrink-0" />
                </button>
                <button
                  type="button"
                  data-testid="capytorio-train-steer-right"
                  aria-pressed={embarkedTrainSteerBias === 1}
                  onClick={() => onSetTrainSteerBias(embarkedTrainSteerBias === 1 ? 0 : 1)}
                  className={`h-6 px-1.5 rounded-[2px] flex items-center gap-0.5 cursor-pointer ${
                    embarkedTrainSteerBias === 1 ? BTN_ACTIVE : BTN_IDLE
                  }`}
                >
                  <span>D</span>
                  <ArrowRight className="w-3 h-3 shrink-0" />
                </button>
              </div>

              <button
                type="button"
                data-testid="capytorio-train-couple-btn"
                disabled={!embarkedTrainCanCouple}
                onClick={onCoupleTrain}
                title={
                  embarkedTrainCanCouple
                    ? 'Couple nearby wagon or locomotive to this train [G]'
                    : 'Move close to a wagon or locomotive on connected track to couple [G]'
                }
                className={`h-7 px-2 rounded-[2px] flex items-center gap-1 whitespace-nowrap shrink-0 ${
                  embarkedTrainCanCouple ? `${BTN_CONFIRM} cursor-pointer` : BTN_DISABLED
                }`}
              >
                <Link2 className="w-3 h-3 shrink-0" />
                <span>Couple [G]</span>
              </button>

              <button
                type="button"
                data-testid="capytorio-train-decouple-btn"
                disabled={!embarkedTrainCanDecouple}
                onClick={onDecoupleTrain}
                title={
                  embarkedTrainCanDecouple
                    ? 'Decouple rear wagon from this train [V]'
                    : 'Attach a wagon first to decouple [V]'
                }
                className={`h-7 px-2 rounded-[2px] flex items-center gap-1 whitespace-nowrap shrink-0 ${
                  embarkedTrainCanDecouple ? `${BTN_IDLE} cursor-pointer` : BTN_DISABLED
                }`}
              >
                <Unlink2 className="w-3 h-3 shrink-0 text-[#f87171]" />
                <span>Decouple [V]</span>
              </button>

              <button
                type="button"
                data-testid="capytorio-train-inspect-btn"
                onClick={onInspectEmbarkedTrain}
                title="Open Train Schedule & Consist Inspector"
                className={`h-7 px-2 rounded-[2px] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${BTN_IDLE}`}
              >
                <SlidersHorizontal className="w-3 h-3 shrink-0 text-[#93c5fd]" />
                <span>Inspect</span>
              </button>

              <button
                type="button"
                data-testid="capytorio-train-exit-btn"
                onClick={onDisembarkTrain}
                title="Exit locomotive onto dry ground [Enter]"
                className={`h-7 px-2 rounded-[2px] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${BTN_IDLE}`}
              >
                <LogOut className="w-3 h-3 shrink-0 text-[#f4b054]" />
                <span>Exit [Enter]</span>
              </button>
            </div>
          )}

          {/* Active Driving Vehicle HUD */}
          {embarkedVehicle && (
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span className="px-1.5 py-0.5 rounded-[2px] bg-[#2a2419] border border-[#e58926]/70 text-[#f4b054] font-bold uppercase tracking-wide whitespace-nowrap shrink-0">
                {VEHICLE_LABELS[embarkedVehicle.kind]}
              </span>

              <span className="inline-flex items-center gap-1 text-[#cbd5e1] tabular-nums whitespace-nowrap shrink-0">
                <Gauge className="w-3 h-3 text-[#38bdf8] shrink-0" />
                <span>{Math.abs(embarkedVehicle.speedMps).toFixed(1)} m/s</span>
              </span>

              <span className="inline-flex items-center gap-1 text-[#cbd5e1] tabular-nums whitespace-nowrap shrink-0">
                <Flame className="w-3 h-3 text-[#f59e0b] shrink-0" />
                <span>{embarkedVehicle.kind === 'spidertron' ? 'Fusion' : `${safeFuelPct}%`}</span>
              </span>

              <button
                type="button"
                data-testid="capytorio-vehicle-autofire-btn"
                aria-pressed={embarkedVehicle.autoFireEnabled}
                onClick={() =>
                  onSetVehicleAutoFire(embarkedVehicle.id, !embarkedVehicle.autoFireEnabled)
                }
                title="Toggle automatic non-lethal deterrence against Sausage Dogs"
                className={`h-7 px-2 rounded-[2px] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${
                  embarkedVehicle.autoFireEnabled
                    ? 'bg-[#1e3121] border border-[#45b649] text-[#86ef92] font-semibold'
                    : BTN_IDLE
                }`}
              >
                <ShieldAlert className="w-3 h-3 shrink-0" />
                <span>Auto-Fire</span>
              </button>

              {embarkedVehicle.kind === 'tank' && onSelectVehicleWeapon && (
                <div
                  role="group"
                  aria-label="Tank active weapon"
                  className="inline-flex items-center rounded-[2px] border border-[#4a4f5b] overflow-hidden shrink-0"
                >
                  {TANK_WEAPON_LABELS.map((label, idx) => {
                    const active = (embarkedVehicle.selectedWeaponIndex ?? 0) === idx;
                    return (
                      <button
                        key={label}
                        type="button"
                        data-testid={`capytorio-tank-weapon-${idx}`}
                        aria-pressed={active}
                        onClick={() => onSelectVehicleWeapon(embarkedVehicle.id, idx)}
                        className={`h-7 px-2 text-[10px] cursor-pointer whitespace-nowrap transition-colors ${
                          idx > 0 ? 'border-l border-[#3a3f4a]' : ''
                        } ${active ? BTN_ACTIVE : BTN_IDLE}`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                data-testid="capytorio-vehicle-fire-btn"
                onPointerDown={(e) => {
                  if (e.pointerType === 'mouse' && e.button !== 0) return;
                  e.preventDefault();
                  startVehicleFireHold();
                }}
                onPointerUp={stopVehicleFireHold}
                onPointerCancel={stopVehicleFireHold}
                onPointerLeave={stopVehicleFireHold}
                onBlur={stopVehicleFireHold}
                onClick={(e) => {
                  if (e.detail === 0) {
                    onFireVehicleManual();
                  }
                }}
                title="Click or hold to fire vehicle weapon continuously [Space]"
                className={`h-7 px-2 rounded-[2px] flex items-center gap-1 cursor-pointer select-none touch-none whitespace-nowrap shrink-0 transition-transform ${
                  isHoldingFire ? 'scale-95 ring-2 ring-[#fde68a]/80 ' : ''
                }${BTN_ACTIVE}`}
              >
                <Crosshair className="w-3 h-3 shrink-0" />
                <span>Fire</span>
              </button>

              {embarkedVehicle.kind === 'spidertron' && (
                <div className="flex items-center gap-1 shrink-0">
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] bg-[#141923] border border-[#38bdf8]/40 text-[#7dd3fc] tabular-nums whitespace-nowrap">
                    <Navigation className="w-3 h-3 shrink-0" />
                    <span>WP {embarkedVehicle.waypoints.length}</span>
                  </span>
                  {embarkedVehicle.waypoints.length > 0 && (
                    <button
                      type="button"
                      data-testid="capytorio-spidertron-clear-wp-btn"
                      onClick={() => onClearSpidertronWaypoints(embarkedVehicle.id)}
                      className={`h-7 px-1.5 rounded-[2px] cursor-pointer whitespace-nowrap shrink-0 ${BTN_IDLE}`}
                    >
                      Clear
                    </button>
                  )}
                </div>
              )}

              <button
                type="button"
                data-testid="capytorio-vehicle-exit-btn"
                onClick={onDisembarkVehicle}
                title="Disembark safely onto dry ground [Enter]"
                className={`h-7 px-2 rounded-[2px] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${BTN_IDLE}`}
              >
                <LogOut className="w-3 h-3 shrink-0 text-[#f4b054]" />
                <span>Exit [Enter]</span>
              </button>
            </div>
          )}

          {/* On-Foot 3-Slot Hero Weapon + Ammo Bar & Holdable Fire / Boop (PR 3B) */}
          {(showHeroWeapons || showBoop) && (
            <div
              data-testid="capytorio-hero-weapon-bar"
              className="flex items-center gap-1 flex-wrap sm:flex-nowrap"
            >
              {heroWeaponLoadout && (
                <div
                  role="group"
                  aria-label="Hero weapon slots"
                  className="flex items-center gap-0.5 shrink-0"
                >
                  {([0, 1, 2] as const).map((slotIdx) => {
                    const slot = heroWeaponLoadout.slots[slotIdx];
                    const active = heroWeaponLoadout.activeSlotIndex === slotIdx;
                    const label = slot.weaponId
                      ? HERO_WEAPON_SHORT_LABELS[slot.weaponId]
                      : 'Empty';
                    return (
                      <button
                        key={slotIdx}
                        type="button"
                        data-testid={`capytorio-hero-weapon-slot-${slotIdx}`}
                        aria-pressed={active}
                        onClick={() => onSelectHeroWeaponSlot?.(slotIdx)}
                        title={`Weapon Slot ${slotIdx + 1}: ${label} [Tab to cycle]`}
                        className={`h-7 min-w-[28px] px-1.5 rounded-[2px] cursor-pointer whitespace-nowrap shrink-0 text-[10px] focus-visible:outline-2 focus-visible:outline-[#fde047] ${
                          active ? BTN_ACTIVE : BTN_IDLE
                        }`}
                      >
                        <span className="opacity-70 mr-0.5">{slotIdx + 1}:</span>
                        <span>{label}</span>
                      </button>
                    );
                  })}
                  <span
                    data-testid="capytorio-hero-ammo-badge"
                    className="inline-flex items-center px-1.5 h-7 rounded-[2px] bg-[#141923] border border-[#3a4252] text-[#fde68a] tabular-nums text-[10px] whitespace-nowrap shrink-0"
                    title="Compatible ammo in pocket for active weapon"
                  >
                    {freeBuildMode ? '∞' : heroActiveWeaponAmmoCount}
                  </span>
                </div>
              )}

              {activeEscortDroneCount > 0 && (
                <span
                  data-testid="capytorio-escort-drone-badge"
                  className="inline-flex items-center px-1.5 h-7 rounded-[2px] bg-[#0f293a] border border-[#38bdf8]/50 text-[#7dd3fc] tabular-nums text-[10px] whitespace-nowrap shrink-0"
                  title="Active Defender / Distractor / Destroyer escort drones"
                >
                  Drones {activeEscortDroneCount}
                </span>
              )}

              <button
                type="button"
                data-testid="capytorio-boop-shoo-btn"
                onPointerDown={(e) => {
                  if (e.pointerType === 'mouse' && e.button !== 0) return;
                  e.preventDefault();
                  startRapidBoop();
                }}
                onPointerUp={stopRapidBoop}
                onPointerCancel={stopRapidBoop}
                onPointerLeave={stopRapidBoop}
                onBlur={stopRapidBoop}
                onClick={(e) => {
                  if (e.detail === 0) {
                    if (onFireHeroWeaponOrBoop) {
                      onFireHeroWeaponOrBoop();
                    } else {
                      onBoopShooDog();
                    }
                  }
                }}
                title={
                  heroActiveWeaponAmmoCount > 0 || freeBuildMode
                    ? 'Tap or hold to fire active weapon (or Boop if out of ammo) [Space]'
                    : 'Tap or hold to rapidly boop all nearby Sausage Dogs [Space]'
                }
                className={`h-7 px-2.5 rounded-[2px] flex items-center gap-1.5 cursor-pointer select-none touch-none whitespace-nowrap shrink-0 transition-transform focus-visible:outline-2 focus-visible:outline-[#fde047] ${
                  isHoldingBoop ? 'scale-95 ring-2 ring-[#fde68a]/80 ' : ''
                }${BTN_ACTIVE}`}
              >
                {heroActiveWeaponAmmoCount > 0 || freeBuildMode ? (
                  <>
                    <Crosshair className="w-3.5 h-3.5 shrink-0" />
                    <span>Fire [Space]</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>Boop [Space]</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }
);
