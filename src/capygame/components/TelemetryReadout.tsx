import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ChevronDown, Home, Orbit, Rocket, Zap } from 'lucide-react';
import type { LiveModeTelemetry, PlayStyle } from '../types';

export const DEFAULT_LIVE_TELEMETRY: LiveModeTelemetry = {
  mode: 'sanctuary',
  primaryLabel: 'Dachshund Body',
  primaryValue: '2.3m (1)',
  secondaryLabel: 'Head Orange',
  secondaryValue: 'Tangerine',
  zoneCoordsLabel: 'Center (0, 0)',
};

export interface LiveTelemetryStore {
  getSnapshot: () => LiveModeTelemetry;
  subscribe: (listener: () => void) => () => void;
  publish: (next: LiveModeTelemetry) => void;
}

/**
 * Lightweight zero-dependency pub-sub store for 4-9 Hz `onTelemetryUpdate` snapshots.
 * Consumed via `useSyncExternalStore` inside `<TelemetryReadout />` so root `CapyGameView`
 * never re-renders on high-frequency telemetry ticks.
 */
export function createLiveTelemetryStore(
  initial: LiveModeTelemetry = DEFAULT_LIVE_TELEMETRY
): LiveTelemetryStore {
  let snapshot: LiveModeTelemetry = initial;
  const listeners = new Set<() => void>();

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    publish: (next: LiveModeTelemetry) => {
      snapshot = next;
      listeners.forEach((listener) => listener());
    },
  };
}

export function useLiveTelemetry(store: LiveTelemetryStore): LiveModeTelemetry {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}

export type TelemetryReadoutProps =
  | {
      variant: 'bar';
      store: LiveTelemetryStore;
      currentZoneTitle: string;
    }
  | {
      variant: 'combo';
      store: LiveTelemetryStore;
    }
  | {
      variant: 'abilities';
      store: LiveTelemetryStore;
      activeMode: PlayStyle;
      showTouchDpad: boolean;
      onTriggerGroundPound: () => void;
      onTriggerDash: () => void;
    }
  | {
      variant: 'ufo_prompt';
      store: LiveTelemetryStore;
      activeMode: PlayStyle;
      onBoardUfo: () => void;
      onLandUfo: () => void;
      onUfoBoostChange?: (held: boolean) => void;
    }
  | {
      variant: 'ufo_rail_actions';
      store: LiveTelemetryStore;
      compact: boolean;
      framed?: boolean;
      onEnterOrbitFromUfo?: () => void;
      onFlyUfoHome?: () => void;
      onHomeHoldStart?: () => void;
      onHomeHoldEnd?: () => void;
    }
  | {
      variant: 'anatomy';
      store: LiveTelemetryStore;
      isAnatomyExplorerActive?: boolean;
      suppressAnatomyDetails?: boolean;
      organsMenuOpen?: boolean;
      onToggleOrgansMenu?: () => void;
    };

const HOME_HOLD_THRESHOLD_MS = 180;

interface UfoHomeActionButtonProps {
  compact: boolean;
  isAirFlight: boolean;
  isReturningHome: boolean;
  btnSize: string;
  iconSize: string;
  onTapHome: () => void;
  onHoldStart?: () => void;
  onHoldEnd?: () => void;
}

const UfoHomeActionButton: React.FC<UfoHomeActionButtonProps> = ({
  compact,
  isAirFlight,
  isReturningHome,
  btnSize,
  iconSize,
  onTapHome,
  onHoldStart,
  onHoldEnd,
}) => {
  const holdTimerRef = useRef<number | null>(null);
  const holdingRef = useRef(false);
  const suppressNextClickRef = useRef(false);
  const onHoldEndRef = useRef(onHoldEnd);
  onHoldEndRef.current = onHoldEnd;
  const [isHolding, setIsHolding] = useState(false);

  const endHoldIfActive = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (holdingRef.current) {
      holdingRef.current = false;
      setIsHolding(false);
      onHoldEndRef.current?.();
    }
  };

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
      if (holdingRef.current) {
        holdingRef.current = false;
        setIsHolding(false);
        onHoldEndRef.current?.();
      }
    };
  }, []);

  const activeHighlight = isReturningHome || isHolding;

  return (
    <button
      type="button"
      data-testid="ufo-fly-home-btn"
      data-home-diving={isHolding ? 'true' : 'false'}
      onPointerDown={(e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        suppressNextClickRef.current = false;
        if (!isAirFlight && onHoldStart) {
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // Pointer capture may fail in synthetic test events
          }
          if (holdTimerRef.current !== null) {
            window.clearTimeout(holdTimerRef.current);
          }
          holdTimerRef.current = window.setTimeout(() => {
            holdTimerRef.current = null;
            holdingRef.current = true;
            suppressNextClickRef.current = true;
            setIsHolding(true);
            onHoldStart();
          }, HOME_HOLD_THRESHOLD_MS);
        }
      }}
      onPointerUp={(e) => {
        try {
          if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore synthetic pointer release issues
        }
        endHoldIfActive();
      }}
      onPointerCancel={() => {
        endHoldIfActive();
      }}
      onLostPointerCapture={() => {
        endHoldIfActive();
      }}
      onClick={() => {
        if (suppressNextClickRef.current) {
          suppressNextClickRef.current = false;
          return;
        }
        onTapHome();
      }}
      title={
        isAirFlight
          ? isReturningHome
            ? 'Flying Home…'
            : 'Fly UFO back to Home Pad'
          : isHolding
            ? 'Diving down fast to UFO…'
            : isReturningHome
              ? 'Running to UFO… (Hold to dive camera fast)'
              : 'Tap: Run to UFO · Hold: Dive down fast to UFO'
      }
      aria-label="Home"
      className={`${btnSize} flex items-center justify-center cursor-pointer transition-colors touch-none ${
        activeHighlight
          ? compact
            ? 'bg-[#463116] hover:bg-[#593e1c] border border-[#f4b054] border-b-[#1a1208] border-r-[#1a1208] text-[#fde68a]'
            : 'bg-amber-950/90 hover:bg-amber-900 border border-amber-400/75 text-amber-200'
          : compact
            ? 'bg-[#2b2e35] hover:bg-[#393d46] active:bg-[#e58926] active:text-[#151618] border border-[#4a4f5b] border-b-[#14161a] border-r-[#14161a] text-[#7dd3fc]'
            : 'bg-zinc-900 hover:bg-zinc-800 border border-white/12 text-sky-300'
      }`}
    >
      <Home className={iconSize} />
    </button>
  );
};

const UfoBoostHoldButton: React.FC<{ onBoostChange: (held: boolean) => void }> = ({
  onBoostChange,
}) => {
  const [isHolding, setIsHolding] = useState(false);
  const holdingRef = useRef(false);
  const onBoostRef = useRef(onBoostChange);
  onBoostRef.current = onBoostChange;

  const stopBoost = () => {
    if (!holdingRef.current) return;
    holdingRef.current = false;
    setIsHolding(false);
    onBoostRef.current(false);
  };

  useEffect(() => {
    if (!isHolding) return;
    const handleRelease = () => stopBoost();
    window.addEventListener('pointerup', handleRelease);
    window.addEventListener('pointercancel', handleRelease);
    window.addEventListener('blur', handleRelease);
    return () => {
      window.removeEventListener('pointerup', handleRelease);
      window.removeEventListener('pointercancel', handleRelease);
      window.removeEventListener('blur', handleRelease);
    };
  }, [isHolding]);

  useEffect(() => stopBoost, []);

  return (
    <button
      type="button"
      data-testid="ufo-boost-btn"
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.preventDefault();
        holdingRef.current = true;
        setIsHolding(true);
        onBoostRef.current(true);
      }}
      onPointerUp={stopBoost}
      onPointerCancel={stopBoost}
      onPointerLeave={stopBoost}
      onBlur={stopBoost}
      title="Hold to boost UFO flight speed [Shift]"
      className={`min-h-11 px-3.5 py-2 rounded-xl border shadow-2xl flex items-center gap-1.5 text-xs font-semibold cursor-pointer select-none touch-none transition-colors whitespace-nowrap ${
        isHolding
          ? 'bg-sky-900/95 border-sky-300 text-sky-100 scale-95'
          : 'bg-zinc-950/95 hover:bg-zinc-900 border-sky-400/70 text-sky-100'
      }`}
    >
      <Zap className="w-4 h-4 shrink-0 text-sky-300" />
      <span>Boost</span>
      <span className="hidden sm:inline px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/45 text-[10px] font-mono text-sky-200">
        Shift
      </span>
    </button>
  );
};

export const TelemetryReadout: React.FC<TelemetryReadoutProps> = React.memo((props) => {
  const telemetry = useLiveTelemetry(props.store);

  if (props.variant === 'anatomy') {
    const layer = telemetry.anatomyLayerLabel;
    const explorerActive = Boolean(
      props.isAnatomyExplorerActive || telemetry.anatomyExplorerActive
    );
    const pawTemp = telemetry.pawMaxTempC ?? 0;
    const isHotPaws = pawTemp >= 110;
    const showAnatomyDetails = !explorerActive && !props.suppressAnatomyDetails && Boolean(layer);
    if (!showAnatomyDetails && !isHotPaws) return null;
    const bpm = telemetry.anatomyHeartBpm ?? 96;
    const isHotPipesOnly = !showAnatomyDetails && isHotPaws;
    return (
      <div
        data-testid="capy-anatomy-hud"
        onPointerDown={(e) => e.stopPropagation()}
        className={`fixed top-[calc(3.25rem+var(--sat))] z-20 pointer-events-auto max-w-[calc(100vw-1rem)] flex items-center gap-1.5 sm:gap-2 py-1 rounded-full bg-zinc-950/88 border border-white/15 shadow-lg backdrop-blur-sm font-mono text-[10px] tabular-nums ${
          isHotPipesOnly
            ? 'left-[calc(0.5rem+var(--sal))] translate-x-0 px-2.5'
            : 'left-1/2 -translate-x-1/2 px-2.5 sm:px-3'
        }`}
      >
        {showAnatomyDetails && (
          <span className="flex items-center gap-1.5 min-w-0 text-cyan-200">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse shrink-0" />
            <span className="font-sans font-semibold text-zinc-100 truncate">{layer}</span>
            <span className="text-rose-300 shrink-0 whitespace-nowrap">{Math.round(bpm)} BPM</span>
          </span>
        )}
        {showAnatomyDetails && isHotPaws && <span className="text-zinc-600 shrink-0">·</span>}
        {isHotPaws && (
          <span className="font-semibold text-amber-300 shrink-0 whitespace-nowrap">
            Hot Pipes {Math.round(pawTemp)}°C
          </span>
        )}
        {showAnatomyDetails && props.onToggleOrgansMenu && (
          <button
            type="button"
            data-testid="anatomy-hud-organs-btn"
            aria-expanded={Boolean(props.organsMenuOpen)}
            aria-label="Toggle Capybara Organs Menu"
            onClick={props.onToggleOrgansMenu}
            className={`ml-0.5 shrink-0 px-2 py-0.5 rounded-full font-sans text-[10px] font-semibold transition-colors cursor-pointer border ${
              props.organsMenuOpen
                ? 'bg-cyan-500/30 border-cyan-300/70 text-cyan-100'
                : 'bg-white/10 border-white/15 text-zinc-200 hover:bg-white/20 hover:text-white'
            }`}
          >
            Organs
          </button>
        )}
      </div>
    );
  }

  if (props.variant === 'bar') {
    return (
      <span className="flex items-center gap-1.5 min-w-0 font-mono text-[10px] tabular-nums">
        <span className="font-sans font-semibold text-zinc-100 truncate">
          {props.currentZoneTitle}
        </span>
        <span className="text-zinc-600">·</span>
        <span className="text-amber-300 truncate">{telemetry.primaryValue}</span>
        <span className="hidden md:inline text-sky-300 truncate">
          · {telemetry.secondaryValue}
        </span>
      </span>
    );
  }

  if (props.variant === 'combo') {
    const combo = telemetry.arcadeCombo;
    if (!combo?.active) return null;
    const pct = Math.max(
      0,
      Math.min(100, (combo.timeRemainingSec / Math.max(0.1, combo.maxWindowSec)) * 100)
    );
    return (
      <div
        data-testid="arcade-combo-hud"
        className={`fixed top-[calc(3rem+var(--sat))] right-[calc(0.625rem+var(--sar))] z-20 pointer-events-none px-3 py-2 rounded-xl bg-zinc-950/95 border shadow-xl tabular-nums min-w-[168px] ${
          combo.feverActive ? 'border-amber-400/75' : 'border-sky-400/45'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-mono font-bold text-amber-300">
            {combo.multiplier}x COMBO ({combo.count})
          </span>
          {combo.feverActive && (
            <span className="text-[9px] font-mono font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-200 border border-amber-400/45">
              FEVER
            </span>
          )}
        </div>
        <div className="text-[10px] font-medium text-zinc-200 truncate mt-0.5">
          {combo.lastActionLabel || 'Chain Active'}
        </div>
        <div className="mt-1.5 h-1 w-full rounded-full bg-zinc-800 overflow-hidden">
          <div
            style={{ transform: `scaleX(${Math.max(0, Math.min(1, pct / 100))})` }}
            className={`h-full w-full origin-left transition-transform duration-75 will-change-transform ${
              combo.feverActive ? 'bg-amber-400' : 'bg-sky-400'
            }`}
          />
        </div>
      </div>
    );
  }

  if (props.variant === 'ufo_rail_actions') {
    const isAirFlight = telemetry.ufoFlightPhase === 'air_flight';
    const isCapytorioWalking =
      telemetry.mode === 'capytorio' && telemetry.ufoFlightPhase === 'parked_on_ground';
    if (!isAirFlight && !isCapytorioWalking) return null;
    const canEnterOrbit = isAirFlight && telemetry.ufoCanEnterOrbit === true;
    const isReturningHome = telemetry.ufoFlyingHome === true;
    const hasOrbitBtn = canEnterOrbit && Boolean(props.onEnterOrbitFromUfo);
    const hasHomeBtn = Boolean(props.onFlyUfoHome);
    if (!hasOrbitBtn && !hasHomeBtn) return null;

    const btnSize = props.compact ? 'w-8 h-8 rounded-[2px]' : 'w-10 h-10 rounded-lg';
    const iconSize = props.compact ? 'w-3.5 h-3.5' : 'w-4 h-4';
    const buttons = (
      <>
        {hasOrbitBtn && (
          <button
            type="button"
            data-testid="enter-orbit-ufo-btn"
            onClick={props.onEnterOrbitFromUfo}
            title="Enter Orbit"
            aria-label="Enter Orbit"
            className={`${btnSize} flex items-center justify-center cursor-pointer transition-colors ${
              props.compact
                ? 'bg-[#1a303a] hover:bg-[#22414f] active:bg-[#0891b2] border border-[#38bdf8]/75 border-b-[#0e1b22] border-r-[#0e1b22] text-[#7dd3fc]'
                : 'bg-cyan-950/90 hover:bg-cyan-900 border border-cyan-400/65 text-cyan-200'
            }`}
          >
            <Orbit className={iconSize} />
          </button>
        )}
        {hasHomeBtn && props.onFlyUfoHome && (
          <UfoHomeActionButton
            compact={props.compact}
            isAirFlight={isAirFlight}
            isReturningHome={isReturningHome}
            btnSize={btnSize}
            iconSize={iconSize}
            onTapHome={props.onFlyUfoHome}
            onHoldStart={props.onHomeHoldStart}
            onHoldEnd={props.onHomeHoldEnd}
          />
        )}
      </>
    );

    if (props.framed) {
      return (
        <div
          data-testid="ufo-rail-controls"
          className="flex flex-col gap-1 p-1 rounded-xl bg-zinc-950/92 border border-white/15 shadow-xl select-none"
        >
          {buttons}
        </div>
      );
    }

    return buttons;
  }

  if (props.variant === 'ufo_prompt') {
    const bottomClass =
      props.activeMode === 'capytorio'
        ? 'bottom-[calc(86px+var(--sab))]'
        : 'bottom-[calc(1rem+var(--sab))]';

    if (telemetry.ufoFlightPhase === 'air_flight') {
      const canLand = telemetry.ufoCanLandHere === true;
      if (!canLand) return null;
      return (
        <div
          data-testid="ufo-air-flight-controls"
          className={`fixed left-1/2 -translate-x-1/2 ${bottomClass} z-20 pointer-events-auto flex items-center justify-center gap-2`}
        >
          {props.onUfoBoostChange && (
            <UfoBoostHoldButton onBoostChange={props.onUfoBoostChange} />
          )}
          <button
            type="button"
            data-testid="land-ufo-btn"
            onClick={props.onLandUfo}
            className="min-h-11 px-4 py-2 rounded-xl border shadow-2xl flex items-center gap-2 text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap bg-zinc-950/95 hover:bg-zinc-900 border-emerald-400/75 text-emerald-100"
          >
            <ChevronDown className="w-4 h-4 shrink-0 text-emerald-300" />
            <span>Land UFO</span>
            <span className="hidden sm:inline px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/45 text-[10px] font-mono text-emerald-200">
              E
            </span>
          </button>
        </div>
      );
    }

    if (!telemetry.nearParkedUfo || telemetry.ufoFlightPhase !== 'parked_on_ground') {
      return null;
    }
    return (
      <div
        data-testid="parked-ufo-prompt"
        className={`fixed left-1/2 -translate-x-1/2 ${bottomClass} z-20 pointer-events-auto`}
      >
        <button
          type="button"
          data-testid="board-ufo-btn"
          onClick={props.onBoardUfo}
          className="min-h-11 px-4 py-2 rounded-xl bg-zinc-950/95 hover:bg-zinc-900 border border-cyan-400/70 text-cyan-100 shadow-2xl flex items-center gap-2 text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap"
        >
          <Rocket className="w-4 h-4 text-cyan-300 shrink-0" />
          <span>Board UFO</span>
        </button>
      </div>
    );
  }

  const dashCd = telemetry.dashCooldownFrac ?? 0;
  const dashReady = dashCd <= 0.02;
  const canDive = Boolean(telemetry.canDive);

  return (
    <div
      data-testid="surface-action-controls"
      className={`fixed bottom-3 hud-safe-bottom z-20 items-center gap-1.5 pointer-events-auto ${
        props.activeMode === 'capytorio' ? 'hidden' : 'flex'
      } ${props.showTouchDpad ? 'right-36' : 'right-3'}`}
    >
      <button
        type="button"
        data-testid="surface-dive-btn"
        onClick={props.onTriggerGroundPound}
        title="Airborne Belly-Flop Slam (Ctrl / C)"
        aria-label="Belly-Flop Dive"
        className={`min-h-12 min-w-12 px-2.5 rounded-xl border shadow-lg flex flex-col items-center justify-center text-[10px] font-mono cursor-pointer transition-colors ${
          canDive
            ? 'bg-amber-500/25 hover:bg-amber-500/35 border-amber-400/70 text-amber-100'
            : 'bg-zinc-950/90 border-white/12 text-zinc-400 hover:bg-zinc-900'
        }`}
      >
        <ChevronDown className="w-4 h-4 shrink-0" />
        <span>Dive</span>
      </button>

      <button
        type="button"
        data-testid="surface-dash-btn"
        onClick={props.onTriggerDash}
        title="Kinetic Dash Surge (Shift / Q)"
        aria-label="Kinetic Dash"
        className={`min-h-12 min-w-12 px-2.5 rounded-xl border shadow-lg flex flex-col items-center justify-center text-[10px] font-mono tabular-nums cursor-pointer transition-colors ${
          dashReady
            ? 'bg-sky-500/25 hover:bg-sky-500/35 border-sky-400/70 text-sky-100'
            : 'bg-zinc-950/90 border-white/12 text-zinc-400'
        }`}
      >
        <Zap className="w-3.5 h-3.5 shrink-0" />
        <span>{dashReady ? 'Dash' : `${Math.round((1 - dashCd) * 100)}%`}</span>
      </button>
    </div>
  );
});
