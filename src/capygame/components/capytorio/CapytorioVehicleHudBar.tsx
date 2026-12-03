import React from 'react';
import {
  Crosshair,
  Flame,
  Gauge,
  Layers,
  LogOut,
  Navigation,
  RotateCw,
  ShieldAlert,
  Sparkles,
  X,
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
  railDir16: number;
  hasRailPlannerPreview: boolean;
  embarkedVehicle: CapytorioVehicleState | null;
  embarkedFuelPct: number;
  nearestBoopDog: { dogId: number; distTiles: number; lx: number; lz: number } | null;
  onToggleRailElevatedLayer: () => void;
  onRotateRailDirection: () => void;
  onCancelRailPlanner: () => void;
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
    railDir16,
    hasRailPlannerPreview,
    embarkedVehicle,
    embarkedFuelPct,
    nearestBoopDog,
    onToggleRailElevatedLayer,
    onRotateRailDirection,
    onCancelRailPlanner,
    onSetVehicleAutoFire,
    onFireVehicleManual,
    onDisembarkVehicle,
    onClearSpidertronWaypoints,
    onBoopShooDog,
  }) => {
    const showBoop = !embarkedVehicle && nearestBoopDog !== null;
    if (!isRailToolActive && !embarkedVehicle && !showBoop) {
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
          {/* Rail Planner & Layer Controls */}
          {isRailToolActive && (
            <div className="flex flex-wrap items-center gap-1 min-w-0">
              <button
                type="button"
                data-testid="capytorio-rail-layer-toggle"
                aria-pressed={railElevatedLayer}
                onClick={onToggleRailElevatedLayer}
                title={
                  railElevatedUnlocked
                    ? 'Switch rail placement between Ground and Elevated layer'
                    : 'Toggle Ground / Elevated rail preview layer'
                }
                className={`h-7 px-2 rounded-[2px] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${
                  railElevatedLayer ? BTN_ACTIVE : BTN_IDLE
                }`}
              >
                <Layers className="w-3 h-3 shrink-0" />
                <span>{railElevatedLayer ? 'Elevated' : 'Ground'}</span>
              </button>

              <button
                type="button"
                data-testid="capytorio-rail-dir-btn"
                onClick={onRotateRailDirection}
                title="Rotate 16-direction rail heading [R]"
                className={`h-7 px-2 rounded-[2px] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${BTN_IDLE}`}
              >
                <RotateCw className="w-3 h-3 shrink-0 text-[#f4b054]" />
                <span>Dir {((railDir16 % 16) + 16) % 16}/16</span>
              </button>

              {hasRailPlannerPreview && (
                <button
                  type="button"
                  data-testid="capytorio-rail-cancel-btn"
                  onClick={onCancelRailPlanner}
                  title="Cancel smart rail planner preview [Esc]"
                  className={`h-7 px-2 rounded-[2px] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${BTN_IDLE}`}
                >
                  <X className="w-3 h-3 shrink-0 text-[#f87171]" />
                  <span>Cancel</span>
                </button>
              )}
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

          {/* On-Foot Sausage Dog Proximity Boop / Shoo */}
          {showBoop && nearestBoopDog && (
            <button
              type="button"
              data-testid="capytorio-boop-shoo-btn"
              onClick={() => onBoopShooDog(nearestBoopDog.dogId)}
              title="Playfully boop nearby Sausage Dog to pop stolen items and shoo it home [Space]"
              className={`h-7 px-2.5 rounded-[2px] flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${BTN_ACTIVE}`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>Boop / Shoo [Space]</span>
            </button>
          )}
        </div>
      </div>
    );
  }
);
