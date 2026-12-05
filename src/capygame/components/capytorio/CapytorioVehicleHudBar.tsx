import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Flame,
  Gauge,
  Layers,
  LogIn,
  LogOut,
  Navigation,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type { CapytorioVehicleState } from '../../engine/capytorio/CapytorioRailContracts';

const BAR_FRAME =
  'rounded-[3px] bg-[#1b1e24]/95 border border-[#4a4f5b] border-b-[#0e1014] border-r-[#0e1014] shadow-[0_8px_24px_rgba(0,0,0,0.65)]';

const BTN_IDLE =
  'bg-[#2b2e35] hover:bg-[#3a3f4a] border border-[#4a4f5b] border-b-[#121418] border-r-[#121418] text-[#e4e6eb]';

const BTN_ACTIVE =
  'bg-[#e58926] hover:bg-[#ef9837] border border-[#f8c173] border-b-[#8b4f0f] border-r-[#8b4f0f] text-[#151618] font-bold';

export interface CapytorioVehicleHudBarProps {
  isRailToolActive: boolean;
  railElevatedLayer: boolean;
  railElevatedUnlocked: boolean;
  railPreviewSegments: number;
  railPreviewRamps: number;
  railPreviewSupports: number;
  railPreviewValid: boolean;
  railPreviewIsGhost: boolean;
  railPreviewAffordable: boolean;
  hasEnterableVehicle: boolean;
  embarkedVehicle: CapytorioVehicleState | null;
  embarkedFuelPct: number;
  nearestBoopDog: { dogId: number; distTiles: number; lx: number; lz: number } | null;
  onToggleRailElevatedLayer: () => void;
  onEmbarkVehicle: () => void;
  onSetVehicleAutoFire: (vehicleId: number, enabled: boolean) => void;
  onFireVehicleManual: () => void;
  onDisembarkVehicle: () => void;
  onClearSpidertronWaypoints: (vehicleId: number) => void;
  onBoopShooDog: (dogId?: number) => void;
}

const VEHICLE_LABELS: Record<CapytorioVehicleState['kind'], string> = {
  car: 'Car',
  tank: 'Tank',
  spidertron: 'Spidertron',
};

export const CapytorioVehicleHudBar: React.FC<CapytorioVehicleHudBarProps> = React.memo(
  ({
    isRailToolActive,
    railElevatedLayer,
    railElevatedUnlocked,
    railPreviewSegments,
    railPreviewRamps,
    railPreviewSupports,
    railPreviewValid,
    railPreviewIsGhost,
    railPreviewAffordable,
    hasEnterableVehicle,
    embarkedVehicle,
    embarkedFuelPct,
    nearestBoopDog,
    onToggleRailElevatedLayer,
    onEmbarkVehicle,
    onSetVehicleAutoFire,
    onFireVehicleManual,
    onDisembarkVehicle,
    onClearSpidertronWaypoints,
    onBoopShooDog,
  }) => {
    const showBoop = !embarkedVehicle && nearestBoopDog !== null;
    const showEnterVehicle = !embarkedVehicle && hasEnterableVehicle;
    const showPreviewReadout = railPreviewSegments > 1;
    const [isHoldingBoop, setIsHoldingBoop] = useState(false);
    const boopIntervalRef = useRef<number | null>(null);
    const onBoopRef = useRef(onBoopShooDog);
    onBoopRef.current = onBoopShooDog;

    const stopRapidBoop = useCallback(() => {
      if (boopIntervalRef.current !== null) {
        window.clearInterval(boopIntervalRef.current);
        boopIntervalRef.current = null;
      }
      setIsHoldingBoop(false);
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
      if (!showBoop) {
        stopRapidBoop();
      }
    }, [showBoop, stopRapidBoop]);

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

    useEffect(() => stopRapidBoop, [stopRapidBoop]);

    if (
      !isRailToolActive &&
      !showPreviewReadout &&
      !showEnterVehicle &&
      !embarkedVehicle &&
      !showBoop
    ) {
      return null;
    }

    const safeFuelPct = Math.max(0, Math.min(100, Math.round(embarkedFuelPct)));

    return (
      <div
        data-testid="capytorio-vehicle-hud-bar"
        aria-label="Rail, Vehicle and Boop Controls"
        className="fixed bottom-[calc(86px+var(--sab))] left-[calc(0.5rem+var(--sal))] sm:left-1/2 sm:-translate-x-1/2 max-w-[calc(100vw-60px)] z-30 pointer-events-auto"
      >
        <div
          className={`${BAR_FRAME} px-2 py-1.5 flex flex-wrap items-center gap-1.5 min-w-0 text-[#e6e8ec] font-mono text-[10px]`}
        >
          {/* Minimal Zero-Clutter Rail Layer Toggle + Compact Drag Readout (PR #69) */}
          {isRailToolActive && (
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
          )}

          {showPreviewReadout && (
            <span
              data-testid="capytorio-rail-preview-readout"
              className={`text-[10px] font-mono tabular-nums px-1 whitespace-nowrap shrink-0 ${
                !railPreviewValid
                  ? 'text-[#f87171]'
                  : railPreviewIsGhost
                    ? railPreviewAffordable
                      ? 'text-[#60a5fa]'
                      : 'text-[#fbbf24]'
                    : 'text-[#38bdf8]'
              }`}
            >
              {railPreviewSegments} rails
              {railPreviewRamps > 0 ? ` · ${railPreviewRamps} ramp` : ''}
              {railPreviewSupports > 0 ? ` · ${railPreviewSupports} pier` : ''}
            </span>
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

              <button
                type="button"
                data-testid="capytorio-vehicle-fire-btn"
                onClick={onFireVehicleManual}
                title="Manual Fire [Space]"
                className={`h-7 px-2 rounded-[2px] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${BTN_ACTIVE}`}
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

          {/* On-Foot Sausage Dog Proximity Boop (tap or hold to rapidly boop all nearby dogs) */}
          {showBoop && nearestBoopDog && (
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
                // Pointer press already fires immediately via onPointerDown; handle keyboard activation here
                if (e.detail === 0) {
                  onBoopShooDog();
                }
              }}
              title="Tap or hold to rapidly boop all nearby Sausage Dogs [Space]"
              className={`h-7 px-2.5 rounded-[2px] flex items-center gap-1.5 cursor-pointer select-none touch-none whitespace-nowrap shrink-0 transition-transform ${
                isHoldingBoop ? 'scale-95 ring-2 ring-[#fde68a]/80 ' : ''
              }${BTN_ACTIVE}`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>Boop [Space]</span>
            </button>
          )}
        </div>
      </div>
    );
  }
);
