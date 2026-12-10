import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  Globe,
  Hand,
  Lightbulb,
  Pause,
  Play,
  RotateCcw,
  Target,
  Undo2,
  X,
} from 'lucide-react';
import {
  STARTER_TUTORIAL_SPEEDS,
  isBioWorldAutopilotTutorialId,
  isPlanetAutopilotTutorialId,
  isScienceAutopilotTutorialId,
  isSpaceShipAutopilotTutorialId,
  isSystemsAutopilotTutorialId,
  type CapytorioAutopilotTutorialKind,
  type StarterTutorialSnapshot,
  type StarterTutorialSpeed,
} from '../tutorial/CapytorioTutorialRunnerCore';
import { AudioService } from '../../services/AudioService';

export function getDirectorBarAccessibleTitle(
  tutorialId: CapytorioAutopilotTutorialKind | undefined
): string {
  switch (tutorialId) {
    case 'coal_power':
      return 'Coal Power Plant Tutorial';
    case 'science_factory':
      return 'Science & Labs Tutorial';
    case 'red_science':
      return 'Automation (Red) Science Tutorial';
    case 'green_science':
      return 'Logistic (Green) Science Tutorial';
    case 'military_science':
      return 'Military Science Tutorial';
    case 'blue_science':
      return 'Chemical (Blue) Science Tutorial';
    case 'purple_science':
      return 'Production (Purple) Science Tutorial';
    case 'yellow_science':
      return 'Utility (Yellow) Science Tutorial';
    case 'space_science':
      return 'Space (White) Science Tutorial';
    case 'logistics_network':
      return 'Beeport Logistics Tutorial';
    case 'rail_network':
      return 'Trains & Rail Tutorial';
    case 'nuclear_power':
      return 'Nuclear Power Tutorial';
    case 'lava_world':
      return 'Lava World Tutorial';
    case 'zappy_world':
      return 'Zappy World Tutorial';
    case 'swamp_world':
      return 'Swamp World Tutorial';
    case 'penguin_world':
      return 'Penguin World Tutorial';
    case 'space_ship':
      return 'Space Platform Transport Ship Tutorial';
    case 'bio_world':
      return 'Living Bio-World Tutorial';
    default:
      return 'Smart Starter Factory Tutorial';
  }
}

function getDirectorBarCloseLabel(
  tutorialId: CapytorioAutopilotTutorialKind | undefined
): string {
  if (tutorialId === 'coal_power') return 'Close Coal Power Tutorial';
  if (
    isScienceAutopilotTutorialId(tutorialId) ||
    isSystemsAutopilotTutorialId(tutorialId) ||
    isPlanetAutopilotTutorialId(tutorialId) ||
    isSpaceShipAutopilotTutorialId(tutorialId) ||
    isBioWorldAutopilotTutorialId(tutorialId)
  ) {
    return `Close ${getDirectorBarAccessibleTitle(tutorialId)}`;
  }
  return 'Close Starter Factory Tutorial';
}

export interface CapytorioTutorialDirectorBarProps {
  snapshot: StarterTutorialSnapshot;
  onPause: () => void;
  onResume: () => void;
  onSetSpeed: (speed: StarterTutorialSpeed) => void;
  onUndoStep?: () => void;
  onTakeOver: () => void;
  onRetry?: () => void;
  onOpenWorldGen?: () => void;
  onOpenTechDrawer?: () => void;
  onQueueMilitaryPrereqs?: () => void;
  onQueueSciencePrereqs?: () => void;
}

export const CapytorioTutorialDirectorBar: React.FC<CapytorioTutorialDirectorBarProps> = ({
  snapshot,
  onPause,
  onResume,
  onSetSpeed,
  onUndoStep,
  onTakeOver,
  onRetry,
  onOpenWorldGen,
  onOpenTechDrawer,
  onQueueMilitaryPrereqs,
  onQueueSciencePrereqs,
}) => {
  const [showPhases, setShowPhases] = useState(false);
  const [showNotes, setShowNotes] = useState(true);

  if (snapshot.status === 'idle') return null;

  const isRunning = snapshot.status === 'running';
  const isPaused =
    snapshot.status === 'paused' ||
    snapshot.status === 'paused_by_input' ||
    snapshot.status === 'paused_by_distance';
  const isCompleted = snapshot.status === 'completed';
  const isBlocked = snapshot.status === 'blocked';
  const pct = Math.round(Math.max(0, Math.min(1, snapshot.progress01)) * 100);
  const canUndoTutorialStep = Boolean(onUndoStep && snapshot.canUndoStep);

  const statusLabel = isCompleted
    ? 'Complete'
    : isBlocked
      ? 'Paused · Map Issue'
      : snapshot.status === 'paused_by_distance'
        ? 'Paused · Return to Resume'
        : snapshot.status === 'paused_by_input'
          ? 'Paused · Manual Control'
          : isPaused
            ? 'Paused'
            : 'Autopilot';

  const isStarterFactory = !snapshot.tutorialId || snapshot.tutorialId === 'starter_factory';
  const isCoalPower = snapshot.tutorialId === 'coal_power';
  const isScience = isScienceAutopilotTutorialId(snapshot.tutorialId);
  const isSystems = isSystemsAutopilotTutorialId(snapshot.tutorialId);
  const isPlanet = isPlanetAutopilotTutorialId(snapshot.tutorialId);
  const isSpaceShip = isSpaceShipAutopilotTutorialId(snapshot.tutorialId);
  const isBioWorld = isBioWorldAutopilotTutorialId(snapshot.tutorialId);
  const accessibleTitle = getDirectorBarAccessibleTitle(snapshot.tutorialId);
  const closeButtonLabel = getDirectorBarCloseLabel(snapshot.tutorialId);
  const handleQueuePrereqs = onQueueSciencePrereqs ?? onQueueMilitaryPrereqs;
  const coalTel = snapshot.coalPower ?? null;
  const sciTel = snapshot.science ?? null;
  const sysTel = snapshot.systems ?? null;
  const planetTel = snapshot.planet ?? null;
  const shipTel = snapshot.spaceShip ?? null;
  const bioTel = snapshot.bioWorld ?? null;
  const totalOutputs =
    snapshot.production.ironGear +
    snapshot.production.transportBelt +
    snapshot.production.inserter +
    snapshot.production.stoneBrick;
  const showOutputStrip =
    !isBlocked &&
    isStarterFactory &&
    (totalOutputs > 0 || snapshot.phaseIndex >= 5 || isCompleted);
  const showCoalTelemetry = !isBlocked && isCoalPower && coalTel !== null;
  const showScienceTelemetry = !isBlocked && isScience && sciTel !== null;
  const showSystemsTelemetry = !isBlocked && isSystems && sysTel !== null;
  const showPlanetTelemetry = !isBlocked && isPlanet && planetTel !== null;
  const showSpaceShipTelemetry = !isBlocked && isSpaceShip && shipTel !== null;
  const showBioWorldTelemetry = !isBlocked && isBioWorld && bioTel !== null;
  const canTogglePhases = !isBlocked && Array.isArray(snapshot.phaseTitles) && snapshot.phaseTitles.length > 0;
  const actionThought = (snapshot.actionThought ?? '').trim();
  const phaseSummary = (snapshot.phaseSummary ?? '').trim();
  const hasNotes = !isBlocked && (actionThought.length > 0 || phaseSummary.length > 0);
  const showGoalLine = phaseSummary.length > 0 && phaseSummary !== actionThought;

  return (
    <aside
      data-testid="capytorio-autopilot-bar"
      aria-label={`${accessibleTitle} Autopilot`}
      className="fixed top-[calc(44px+var(--sat))] left-[calc(0.5rem+var(--sal))] right-[calc(0.5rem+var(--sar))] sm:right-auto sm:w-[356px] sm:max-w-[calc(100vw-1rem)] z-30 pointer-events-auto rounded-lg bg-zinc-950/88 backdrop-blur-md border border-white/12 shadow-2xl text-zinc-100 overflow-hidden"
    >
      {/* Hairline progress bar */}
      <div className="h-[2px] w-full bg-white/8">
        <div
          className={`h-full transition-transform duration-200 origin-left ${
            isCompleted ? 'bg-emerald-400' : isBlocked ? 'bg-rose-400' : 'bg-amber-400'
          }`}
          style={{ transform: `scaleX(${Math.max(0.02, snapshot.progress01)})` }}
        />
      </div>

      <div className="px-2.5 py-2 space-y-1.5">
        {/* Row 1: Top header — status, step index, phase title, notes & steps toggles, close */}
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0 text-[11px] leading-tight">
            <span
              className={`font-semibold whitespace-nowrap shrink-0 ${
                isCompleted
                  ? 'text-emerald-300'
                  : isBlocked
                    ? 'text-rose-300'
                    : 'text-amber-300'
              }`}
            >
              {statusLabel}
            </span>
            {snapshot.phaseCount > 0 && !isBlocked && (
              <>
                <span aria-hidden="true" className="text-zinc-500">
                  ·
                </span>
                <span className="font-mono tabular-nums text-zinc-300 whitespace-nowrap shrink-0">
                  {snapshot.phaseIndex + 1}/{snapshot.phaseCount}
                </span>
              </>
            )}
            <span aria-hidden="true" className="text-zinc-500">
              ·
            </span>
            <span className="font-semibold text-zinc-100 truncate">
              {snapshot.phaseTitle}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {hasNotes && (
              <button
                type="button"
                data-testid="autopilot-notes-toggle"
                onClick={() => {
                  AudioService.playUiClick('tap');
                  setShowNotes((prev) => !prev);
                }}
                aria-expanded={showNotes}
                aria-label={showNotes ? 'Hide design thoughts' : 'Show design thoughts'}
                className={`px-1.5 py-0.5 rounded hover:bg-white/10 text-[11px] inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                  showNotes ? 'text-amber-200' : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <Lightbulb className="w-3 h-3" />
                <span>Why</span>
              </button>
            )}
            {canTogglePhases && (
              <button
                type="button"
                data-testid="autopilot-phases-toggle"
                onClick={() => {
                  AudioService.playUiClick('tap');
                  setShowPhases((prev) => !prev);
                }}
                aria-expanded={showPhases}
                aria-label={showPhases ? 'Hide tutorial steps' : 'Show tutorial steps'}
                className="px-1.5 py-0.5 rounded hover:bg-white/10 text-[11px] text-zinc-300 hover:text-zinc-100 inline-flex items-center gap-0.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Steps</span>
                {showPhases ? (
                  <ChevronUp className="w-3 h-3" />
                ) : (
                  <ChevronDown className="w-3 h-3" />
                )}
              </button>
            )}
            <button
              type="button"
              data-testid="autopilot-close-btn"
              onClick={() => {
                AudioService.playUiClick('tap');
                onTakeOver();
              }}
              aria-label={closeButtonLabel}
              className="p-1 rounded hover:bg-white/10 text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Row 2: Live action caption, Capybara design thought, phase goal & telemetry strip */}
        <div className="min-w-0 space-y-1.5">
          <p
            data-testid="autopilot-action-detail"
            className="text-xs font-medium text-zinc-100 leading-snug break-words"
            title={snapshot.actionDetail}
          >
            {snapshot.actionDetail}
          </p>
          {hasNotes && showNotes && (
            <div className="space-y-1">
              {actionThought.length > 0 && (
                <div
                  data-testid="autopilot-action-thought"
                  className="rounded-md bg-amber-400/10 border border-amber-400/20 px-2 py-1.5 flex items-start gap-1.5"
                >
                  <Lightbulb
                    aria-hidden="true"
                    className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5"
                  />
                  <p className="text-[11px] leading-snug text-amber-100/95 break-words">
                    {actionThought}
                  </p>
                </div>
              )}
              {showGoalLine && (
                <div
                  data-testid="autopilot-phase-summary"
                  className="flex items-start gap-1.5 px-0.5 text-[11px] leading-snug text-zinc-300/90"
                >
                  <Target
                    aria-hidden="true"
                    className="w-3 h-3 text-sky-300 shrink-0 mt-0.5"
                  />
                  <p className="break-words">{phaseSummary}</p>
                </div>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-mono tabular-nums text-zinc-400">
            <span>{pct}%</span>
            <span aria-hidden="true">·</span>
            <span>Crafted {snapshot.machinesCrafted}</span>
            <span aria-hidden="true">·</span>
            <span>Built {snapshot.machinesPlaced}</span>
            {showCoalTelemetry && coalTel && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  data-testid="autopilot-coal-power-strip"
                  className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5"
                >
                  <span
                    className={
                      coalTel.waterFlowPerSec > 0 ? 'text-sky-300' : 'text-zinc-500'
                    }
                  >
                    Water {Math.round(coalTel.waterFlowPerSec)}/s
                  </span>
                  <span
                    className={
                      coalTel.steamTempC >= 165 ? 'text-amber-300' : 'text-zinc-500'
                    }
                  >
                    Steam {Math.round(coalTel.steamTempC)}°C
                  </span>
                  <span
                    className={
                      coalTel.steamPowerKw > 0 ? 'text-emerald-300' : 'text-zinc-500'
                    }
                  >
                    {(coalTel.steamCapacityKw / 1000).toFixed(1)} MW
                  </span>
                  {coalTel.gridLinked && (
                    <span className="text-emerald-300">Grid Linked</span>
                  )}
                </span>
              </>
            )}
            {showScienceTelemetry && sciTel && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  data-testid="autopilot-science-strip"
                  className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5"
                >
                  <span className={sciTel.redInLabs > 0 ? 'text-rose-300' : 'text-zinc-500'}>
                    Red {sciTel.redInLabs}
                  </span>
                  <span className={sciTel.greenInLabs > 0 ? 'text-emerald-300' : 'text-zinc-500'}>
                    Green {sciTel.greenInLabs}
                  </span>
                  <span className={sciTel.militaryInLabs > 0 ? 'text-slate-200' : 'text-zinc-500'}>
                    Mil {sciTel.militaryInLabs}
                  </span>
                  <span className={(sciTel.blueInLabs ?? 0) > 0 ? 'text-sky-300' : 'text-zinc-500'}>
                    Blue {sciTel.blueInLabs ?? 0}
                  </span>
                  <span className={(sciTel.purpleInLabs ?? 0) > 0 ? 'text-purple-300' : 'text-zinc-500'}>
                    Purple {sciTel.purpleInLabs ?? 0}
                  </span>
                  <span className={(sciTel.yellowInLabs ?? 0) > 0 ? 'text-yellow-300' : 'text-zinc-500'}>
                    Yellow {sciTel.yellowInLabs ?? 0}
                  </span>
                  <span className={(sciTel.spaceInLabs ?? 0) > 0 ? 'text-zinc-100' : 'text-zinc-500'}>
                    Space {sciTel.spaceInLabs ?? 0}
                  </span>
                  <span className={sciTel.poweredLabs > 0 ? 'text-cyan-300' : 'text-zinc-500'}>
                    Labs {sciTel.poweredLabs}/{Math.max(4, sciTel.totalLabs)}
                  </span>
                </span>
              </>
            )}
            {showOutputStrip && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  data-testid="autopilot-output-strip"
                  className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5"
                >
                  <span
                    className={
                      snapshot.production.ironGear > 0 ? 'text-emerald-300' : 'text-zinc-500'
                    }
                  >
                    Gears {snapshot.production.ironGear}
                  </span>
                  <span
                    className={
                      snapshot.production.transportBelt > 0 ? 'text-emerald-300' : 'text-zinc-500'
                    }
                  >
                    Belts {snapshot.production.transportBelt}
                  </span>
                  <span
                    className={
                      snapshot.production.inserter > 0 ? 'text-emerald-300' : 'text-zinc-500'
                    }
                  >
                    Ins {snapshot.production.inserter}
                  </span>
                  <span
                    className={
                      snapshot.production.stoneBrick > 0 ? 'text-emerald-300' : 'text-zinc-500'
                    }
                  >
                    Bricks {snapshot.production.stoneBrick}
                  </span>
                </span>
              </>
            )}
          </div>
          {showScienceTelemetry && sciTel && sciTel.awaitingMilitaryTech && (
            <div
              data-testid="autopilot-science-tech-gate"
              className="rounded-md bg-cyan-500/10 border border-cyan-400/25 px-2 py-1.5 space-y-1.5"
            >
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                {(sciTel.pendingPrereqs ?? sciTel.militaryPrereqs).map((req) => (
                  <span
                    key={req.techId}
                    className={`px-1.5 py-0.5 rounded border ${
                      req.unlocked
                        ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                        : req.active
                          ? 'bg-amber-400/20 border-amber-400/45 text-amber-200'
                          : 'bg-zinc-900/70 border-white/10 text-zinc-400'
                    }`}
                  >
                    {req.unlocked ? '✓ ' : req.active ? '▶ ' : ''}
                    {req.label}
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {onOpenTechDrawer && (
                  <button
                    type="button"
                    data-testid="autopilot-open-tech-btn"
                    onClick={() => {
                      AudioService.playUiClick('select');
                      onOpenTechDrawer();
                    }}
                    className="px-2 py-1 rounded text-[11px] font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-white/12 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <FlaskConical className="w-3 h-3 text-cyan-300" />
                    <span>Open Tech (T)</span>
                  </button>
                )}
                {handleQueuePrereqs && (
                  <button
                    type="button"
                    data-testid="autopilot-queue-prereqs-btn"
                    onClick={() => {
                      AudioService.playUiClick('select');
                      handleQueuePrereqs();
                    }}
                    className="px-2 py-1 rounded text-[11px] font-semibold bg-cyan-400/20 hover:bg-cyan-400/30 text-cyan-100 border border-cyan-300/35 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>
                      {sciTel.autoQueuePrereqsActive
                        ? `Queuing ${sciTel.activeTechGateTitle ?? 'Science'} Prereqs...`
                        : 'Queue Prereqs'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}

          {showSystemsTelemetry && sysTel && (
            <div
              data-testid="autopilot-systems-strip"
              className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] font-mono tabular-nums text-zinc-400"
            >
              {sysTel.kind === 'logistics_network' && (
                <>
                  <span className={(sysTel.beeportCount ?? 0) > 0 ? 'text-amber-200' : undefined}>
                    Beeports {sysTel.beeportCount ?? 0}
                  </span>
                  <span className={(sysTel.foragerBees ?? 0) > 0 ? 'text-sky-200' : undefined}>
                    Foragers {sysTel.foragerBees ?? 0}
                  </span>
                  <span className={(sysTel.workerBees ?? 0) > 0 ? 'text-emerald-200' : undefined}>
                    Workers {sysTel.workerBees ?? 0}
                  </span>
                  <span className={(sysTel.deliveredItems ?? 0) > 0 ? 'text-emerald-300 font-semibold' : undefined}>
                    Delivered {sysTel.deliveredItems ?? 0}
                  </span>
                </>
              )}
              {sysTel.kind === 'rail_network' && (
                <>
                  <span className={(sysTel.railSegmentCount ?? 0) > 0 ? 'text-amber-200' : undefined}>
                    Rails {sysTel.railSegmentCount ?? 0}
                  </span>
                  <span className={(sysTel.signalBlockCount ?? 0) >= 2 ? 'text-sky-200' : undefined}>
                    Blocks {sysTel.signalBlockCount ?? 0}
                  </span>
                  <span className={(sysTel.trainCount ?? 0) > 0 ? 'text-cyan-200' : undefined}>
                    Trains {sysTel.trainCount ?? 0}
                  </span>
                  <span className={(sysTel.unloadedOre ?? 0) > 0 ? 'text-emerald-300 font-semibold' : undefined}>
                    Unloaded {sysTel.unloadedOre ?? 0}
                  </span>
                </>
              )}
              {sysTel.kind === 'nuclear_power' && (
                <>
                  <span className={(sysTel.reactorCount ?? 0) >= 2 ? 'text-emerald-200' : undefined}>
                    Reactors {sysTel.reactorCount ?? 0}
                  </span>
                  <span className={(sysTel.maxNeighborBonus ?? 0) >= 1 ? 'text-amber-200' : undefined}>
                    Bonus +{Math.round((sysTel.maxNeighborBonus ?? 0) * 100)}%
                  </span>
                  <span className={(sysTel.reactorTempC ?? 15) >= 500 ? 'text-orange-300' : undefined}>
                    {Math.round(sysTel.reactorTempC ?? 15)}°C
                  </span>
                  <span className={(sysTel.turbinePowerMw ?? 0) > 0 ? 'text-cyan-200 font-semibold' : undefined}>
                    {(sysTel.turbinePowerMw ?? 0).toFixed(1)} MW
                  </span>
                </>
              )}
            </div>
          )}

          {showBioWorldTelemetry && bioTel && (
            <div
              data-testid="autopilot-bio-strip"
              className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] font-mono tabular-nums text-zinc-400"
            >
              <span className={bioTel.beeJobsCompleted > 0 ? 'text-amber-200' : undefined}>
                Bees {bioTel.beeJobsCompleted}
              </span>
              <span className={bioTel.staffedWorkshops > 0 ? 'text-emerald-200' : undefined}>
                Workshop {bioTel.workshopProducedGears}g
              </span>
              <span className={bioTel.hiveHoneyLevel > 35 ? 'text-amber-300' : undefined}>
                Honey {Math.round(bioTel.hiveHoneyLevel)}
              </span>
              <span className={bioTel.pollinatedFruitCount > 0 ? 'text-orange-300' : undefined}>
                Fruit {bioTel.pollinatedFruitCount}
              </span>
              <span
                className={
                  bioTel.beltOreDelivered > 0 ? 'text-emerald-300 font-semibold' : undefined
                }
              >
                Miner {bioTel.beltOreDelivered} ore
              </span>
            </div>
          )}

          {showSystemsTelemetry && sysTel && sysTel.awaitingTech && (
            <div
              data-testid="autopilot-systems-tech-gate"
              className="mt-1 rounded-md bg-cyan-500/10 border border-cyan-400/25 px-2 py-1.5 space-y-1.5"
            >
              <div className="flex flex-wrap items-center gap-1 text-[10px] font-mono">
                {(sysTel.pendingPrereqs ?? []).map((p) => (
                  <span
                    key={p.techId}
                    className={`px-1.5 py-0.5 rounded border ${
                      p.unlocked
                        ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
                        : p.active
                          ? 'bg-cyan-400/20 border-cyan-300/45 text-cyan-100 font-semibold'
                          : 'bg-zinc-900/80 border-white/10 text-zinc-400'
                    }`}
                  >
                    {p.unlocked ? '✓ ' : p.active ? '▶ ' : ''}
                    {p.label}
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {onOpenTechDrawer && (
                  <button
                    type="button"
                    data-testid="autopilot-open-tech-btn"
                    onClick={() => {
                      AudioService.playUiClick('select');
                      onOpenTechDrawer();
                    }}
                    className="px-2 py-1 rounded text-[11px] font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-white/12 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <FlaskConical className="w-3 h-3 text-cyan-300" />
                    <span>Open Tech (T)</span>
                  </button>
                )}
                {handleQueuePrereqs && (
                  <button
                    type="button"
                    data-testid="autopilot-queue-prereqs-btn"
                    onClick={() => {
                      AudioService.playUiClick('select');
                      handleQueuePrereqs();
                    }}
                    className="px-2 py-1 rounded text-[11px] font-semibold bg-cyan-400/20 hover:bg-cyan-400/30 text-cyan-100 border border-cyan-300/35 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>
                      {sysTel.autoQueuePrereqsActive
                        ? `Queuing ${sysTel.techGateTitle ?? 'Systems'} Prereqs...`
                        : 'Queue Prereqs'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}

          {showPlanetTelemetry && planetTel && (
            <div
              data-testid="autopilot-planet-strip"
              className="flex flex-wrap items-center gap-1 text-[10px] font-mono pt-0.5"
            >
              <span
                className={`px-1.5 py-0.5 rounded border ${
                  planetTel.sciencePackCount > 0
                    ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200 font-semibold'
                    : 'bg-zinc-900/80 border-white/10 text-zinc-300'
                }`}
              >
                {planetTel.sciencePackLabel} {Math.max(0, Math.floor(planetTel.sciencePackCount))}
              </span>
              {typeof planetTel.solarPct === 'number' && Number.isFinite(planetTel.solarPct) && (
                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/30 text-amber-200">
                  Solar {Math.round(planetTel.solarPct)}%
                </span>
              )}
              {typeof planetTel.powerEfficiencyPct === 'number' &&
                Number.isFinite(planetTel.powerEfficiencyPct) && (
                  <span className="px-1.5 py-0.5 rounded bg-zinc-900/80 border border-white/10 text-zinc-200">
                    Power {Math.round(planetTel.powerEfficiencyPct)}%
                  </span>
                )}
              {typeof planetTel.foundryCount === 'number' && (
                <span className="px-1.5 py-0.5 rounded bg-orange-500/15 border border-orange-400/30 text-orange-200">
                  Foundries {Math.max(0, Math.floor(planetTel.foundryCount))}
                </span>
              )}
              {typeof planetTel.lightningProtectedPct === 'number' && (
                <span className="px-1.5 py-0.5 rounded bg-violet-500/15 border border-violet-400/30 text-violet-200">
                  Shield {Math.round(planetTel.lightningProtectedPct)}%
                </span>
              )}
              {typeof planetTel.stormActive === 'boolean' && (
                <span
                  className={`px-1.5 py-0.5 rounded border ${
                    planetTel.stormActive
                      ? 'bg-cyan-500/20 border-cyan-400/35 text-cyan-100'
                      : 'bg-zinc-900/80 border-white/10 text-zinc-400'
                  }`}
                >
                  {planetTel.stormActive ? 'Storm' : 'Calm'}
                </span>
              )}
              {typeof planetTel.biochamberCount === 'number' && (
                <span className="px-1.5 py-0.5 rounded bg-lime-500/15 border border-lime-400/30 text-lime-200">
                  Biochambers {Math.max(0, Math.floor(planetTel.biochamberCount))}
                </span>
              )}
              {typeof planetTel.spoilagePurgedCount === 'number' && (
                <span className="px-1.5 py-0.5 rounded bg-zinc-900/80 border border-white/10 text-zinc-300">
                  Purged {Math.max(0, Math.floor(planetTel.spoilagePurgedCount))}
                </span>
              )}
              {typeof planetTel.frozenMachineCount === 'number' && (
                <span
                  className={`px-1.5 py-0.5 rounded border ${
                    planetTel.frozenMachineCount === 0
                      ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
                      : 'bg-rose-500/15 border-rose-400/30 text-rose-200 font-semibold'
                  }`}
                >
                  Frozen {Math.max(0, Math.floor(planetTel.frozenMachineCount))}
                </span>
              )}
              {typeof planetTel.fusionOutputMw === 'number' &&
                Number.isFinite(planetTel.fusionOutputMw) && (
                  <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/30 text-sky-200">
                    Fusion {planetTel.fusionOutputMw.toFixed(1)} MW
                  </span>
                )}
            </div>
          )}

          {showPlanetTelemetry && planetTel && planetTel.awaitingTech && (
            <div
              data-testid="autopilot-planet-tech-gate"
              className="mt-1 rounded-md bg-amber-500/10 border border-amber-400/25 px-2 py-1.5 space-y-1.5"
            >
              <div className="flex flex-wrap items-center gap-1 text-[10px] font-mono">
                {(planetTel.pendingPrereqs ?? []).map((p) => (
                  <span
                    key={p.techId}
                    className={`px-1.5 py-0.5 rounded border ${
                      p.unlocked
                        ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
                        : p.active
                          ? 'bg-amber-400/20 border-amber-300/45 text-amber-100 font-semibold'
                          : 'bg-zinc-900/80 border-white/10 text-zinc-400'
                    }`}
                  >
                    {p.unlocked ? '✓ ' : p.active ? '▶ ' : ''}
                    {p.label}
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {onOpenTechDrawer && (
                  <button
                    type="button"
                    data-testid="autopilot-open-tech-btn"
                    onClick={() => {
                      AudioService.playUiClick('select');
                      onOpenTechDrawer();
                    }}
                    className="px-2 py-1 rounded text-[11px] font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-white/12 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <FlaskConical className="w-3 h-3 text-amber-300" />
                    <span>Open Tech (T)</span>
                  </button>
                )}
                {handleQueuePrereqs && (
                  <button
                    type="button"
                    data-testid="autopilot-queue-prereqs-btn"
                    onClick={() => {
                      AudioService.playUiClick('select');
                      handleQueuePrereqs();
                    }}
                    className="px-2 py-1 rounded text-[11px] font-semibold bg-amber-400/20 hover:bg-amber-400/30 text-amber-100 border border-amber-300/35 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>
                      {planetTel.autoQueuePrereqsActive
                        ? `Queuing ${planetTel.techGateTitle ?? 'Planet'} Prereqs...`
                        : 'Queue Prereqs'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}

          {showSpaceShipTelemetry && shipTel && (
            <div
              data-testid="autopilot-spaceship-strip"
              className="flex flex-wrap items-center gap-1 text-[10px] font-mono pt-0.5"
            >
              <span className="px-1.5 py-0.5 rounded bg-zinc-900/80 border border-white/10 text-zinc-200">
                Hull {Math.max(0, Math.floor(shipTel.foundationCount))}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/30 text-amber-200">
                Solar {Math.round(shipTel.solarPowerPct)}%
              </span>
              <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/30 text-sky-200">
                Thrusters {Math.max(0, Math.floor(shipTel.thrusterCount))}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/30 text-emerald-200">
                Turrets {Math.max(0, Math.floor(shipTel.turretCount))}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded border ${
                  shipTel.inTransit
                    ? 'bg-cyan-500/20 border-cyan-400/35 text-cyan-100 font-semibold'
                    : 'bg-zinc-900/80 border-white/10 text-zinc-200'
                }`}
              >
                {shipTel.inTransit
                  ? `In Transit ${Math.round(shipTel.transitProgressPct)}% · ${Math.round(shipTel.velocityKmPerSec)} km/s`
                  : `Orbit: ${shipTel.locationLabel}`}
              </span>
              {shipTel.scheduleStops > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-violet-500/15 border border-violet-400/30 text-violet-200">
                  Stops {Math.max(0, Math.floor(shipTel.scheduleStops))}
                </span>
              )}
            </div>
          )}

          {showSpaceShipTelemetry && shipTel && shipTel.awaitingTech && (
            <div
              data-testid="autopilot-spaceship-tech-gate"
              className="mt-1 rounded-md bg-sky-500/10 border border-sky-400/25 px-2 py-1.5 space-y-1.5"
            >
              <div className="flex flex-wrap items-center gap-1 text-[10px] font-mono">
                {(shipTel.pendingPrereqs ?? []).map((p) => (
                  <span
                    key={p.techId}
                    className={`px-1.5 py-0.5 rounded border ${
                      p.unlocked
                        ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
                        : p.active
                          ? 'bg-sky-400/20 border-sky-300/45 text-sky-100 font-semibold'
                          : 'bg-zinc-900/80 border-white/10 text-zinc-400'
                    }`}
                  >
                    {p.unlocked ? '✓ ' : p.active ? '▶ ' : ''}
                    {p.label}
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {onOpenTechDrawer && (
                  <button
                    type="button"
                    data-testid="autopilot-open-tech-btn"
                    onClick={() => {
                      AudioService.playUiClick('select');
                      onOpenTechDrawer();
                    }}
                    className="px-2 py-1 rounded text-[11px] font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-white/12 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <FlaskConical className="w-3 h-3 text-sky-300" />
                    <span>Open Tech (T)</span>
                  </button>
                )}
                {handleQueuePrereqs && (
                  <button
                    type="button"
                    data-testid="autopilot-queue-prereqs-btn"
                    onClick={() => {
                      AudioService.playUiClick('select');
                      handleQueuePrereqs();
                    }}
                    className="px-2 py-1 rounded text-[11px] font-semibold bg-sky-400/20 hover:bg-sky-400/30 text-sky-100 border border-sky-300/35 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>
                      {shipTel.autoQueuePrereqsActive
                        ? `Queuing ${shipTel.techGateTitle ?? 'Space Ship'} Prereqs...`
                        : 'Queue Prereqs'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Row 3: Compact playback speed dropdown (0.1x–4x), Step Undo, Pause/Resume & Take Over */}
        <div
          data-testid="autopilot-controls-row"
          className="pt-1.5 border-t border-white/8 flex flex-wrap sm:flex-nowrap items-center justify-between gap-1.5"
        >
          {isBlocked ? (
            <div className="flex items-center justify-end gap-1.5 w-full">
              {onRetry && (
                <button
                  type="button"
                  data-testid="autopilot-retry-btn"
                  onClick={() => {
                    AudioService.playUiClick('select');
                    onRetry();
                  }}
                  className="px-2.5 py-1.5 rounded-md text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-zinc-950 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retry</span>
                </button>
              )}
              {onOpenWorldGen && (
                <button
                  type="button"
                  data-testid="autopilot-worldgen-btn"
                  onClick={() => {
                    AudioService.playUiClick('select');
                    onOpenWorldGen();
                  }}
                  className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-white/10 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>World Gen</span>
                </button>
              )}
              <button
                type="button"
                data-testid="autopilot-takeover-btn"
                onClick={() => {
                  AudioService.playUiClick('tap');
                  onTakeOver();
                }}
                className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-white/10 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Dismiss</span>
              </button>
            </div>
          ) : (
            <>
              {!isCompleted ? (
                <div
                  data-testid="autopilot-speed-group"
                  className="relative inline-flex items-center shrink-0"
                >
                  <select
                    data-testid="autopilot-speed-select"
                    aria-label="Tutorial playback speed"
                    title="Tutorial playback speed"
                    value={String(snapshot.speed)}
                    onChange={(e) => {
                      const parsed = Number(e.target.value);
                      const nextSpeed = STARTER_TUTORIAL_SPEEDS.find((spd) => spd === parsed);
                      if (nextSpeed !== undefined) {
                        AudioService.playUiClick('tap');
                        onSetSpeed(nextSpeed);
                      }
                    }}
                    className={`appearance-none pl-2 pr-5 py-1 rounded-md text-[11px] font-mono tabular-nums font-semibold border transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-400/70 ${
                      snapshot.speed < 1
                        ? 'bg-sky-400/20 hover:bg-sky-400/30 text-sky-200 border-sky-400/45'
                        : snapshot.speed > 1
                          ? 'bg-amber-400/20 hover:bg-amber-400/30 text-amber-200 border-amber-400/45'
                          : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border-white/15'
                    }`}
                  >
                    {STARTER_TUTORIAL_SPEEDS.map((spd) => (
                      <option key={spd} value={String(spd)} className="bg-zinc-900 text-zinc-100">
                        {spd}x
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    aria-hidden="true"
                    className="w-3 h-3 text-current opacity-80 pointer-events-none absolute right-1.5"
                  />
                </div>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-1 ml-auto">
                {onUndoStep && (
                  <button
                    type="button"
                    data-testid="autopilot-undo-btn"
                    disabled={!canUndoTutorialStep}
                    onClick={() => {
                      AudioService.playUiClick('tap');
                      onUndoStep();
                    }}
                    title={
                      canUndoTutorialStep
                        ? `Undo last tutorial step (${snapshot.nextUndoStepLabel ?? 'Step'}) [Ctrl+Z]`
                        : 'No completed tutorial step to undo yet'
                    }
                    aria-label="Undo last tutorial step"
                    className={`px-1.5 py-1 rounded-md text-[11px] font-medium border inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                      canUndoTutorialStep
                        ? 'bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border-white/10 cursor-pointer'
                        : 'bg-zinc-900/60 text-zinc-600 border-white/5 cursor-not-allowed'
                    }`}
                  >
                    <Undo2 className="w-3 h-3" />
                    <span>Undo</span>
                  </button>
                )}

                {!isCompleted && (
                  <button
                    type="button"
                    data-testid="autopilot-pause-resume-btn"
                    onClick={() => {
                      AudioService.playUiClick('select');
                      if (isRunning) onPause();
                      else onResume();
                    }}
                    className="px-2 py-1 rounded-md text-[11px] font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-white/10 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {isRunning ? (
                      <>
                        <Pause className="w-3 h-3" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3" />
                        <span>Resume</span>
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  data-testid="autopilot-takeover-btn"
                  onClick={() => {
                    AudioService.playUiClick('select');
                    onTakeOver();
                  }}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isCompleted
                      ? 'bg-emerald-400 hover:bg-emerald-300 text-zinc-950'
                      : 'bg-amber-400 hover:bg-amber-300 text-zinc-950'
                  }`}
                >
                  {isCompleted ? (
                    <>
                      <Check className="w-3 h-3" />
                      <span>Keep Playing</span>
                    </>
                  ) : (
                    <>
                      <Hand className="w-3 h-3" />
                      <span>Take Over</span>
                    </>
                  )}
                </button>
              </div>
            </>
          )}
        </div>

        {/* Optional collapsible phase checklist */}
        {showPhases && canTogglePhases && (
          <ol
            data-testid="autopilot-phases-list"
            className="pt-1.5 border-t border-white/8 grid grid-cols-1 sm:grid-cols-2 gap-x-2.5 gap-y-1 text-[11px] max-h-40 overflow-y-auto"
          >
            {snapshot.phaseTitles.map((title, idx) => {
              const done = isCompleted || idx < snapshot.phaseIndex;
              const active = !isCompleted && idx === snapshot.phaseIndex;
              return (
                <li
                  key={`${idx}-${title}`}
                  className={`flex items-center gap-1.5 min-w-0 ${
                    done
                      ? 'text-emerald-300'
                      : active
                        ? 'text-amber-300 font-semibold'
                        : 'text-zinc-500'
                  }`}
                >
                  <span className="font-mono tabular-nums w-4 shrink-0 text-right">
                    {done ? '✓' : `${idx + 1}.`}
                  </span>
                  <span className="truncate">{title}</span>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </aside>
  );
};
