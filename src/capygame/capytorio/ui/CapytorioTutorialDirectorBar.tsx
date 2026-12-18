import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  FastForward,
  Globe,
  Hand,
  Lightbulb,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Rocket,
  RotateCcw,
  Target,
  Undo2,
  X,
} from 'lucide-react';
import {
  STARTER_TUTORIAL_SPEEDS,
  isAdvancedAutopilotTutorialId,
  isBioWorldAutopilotTutorialId,
  isPlanetAutopilotTutorialId,
  isScienceAutopilotTutorialId,
  isSpaceShipAutopilotTutorialId,
  isSystemsAutopilotTutorialId,
  type CapytorioAutopilotTutorialKind,
  type StarterTutorialSnapshot,
  type StarterTutorialSpeed,
} from '../tutorial/CapytorioTutorialRunnerCore';
import { CAPYTORIO_TUTORIALS } from '../../engine/TutorialCatalog';
import { AudioService } from '../../services/AudioService';

const AUTOPILOT_KIND_TO_LAUNCH_TARGET: Partial<Record<CapytorioAutopilotTutorialKind, string>> = {
  starter_factory: 'capytorio_autopilot',
  coal_power: 'capytorio_coal_power_autopilot',
  red_science: 'capytorio_red_science_autopilot',
  green_science: 'capytorio_green_science_autopilot',
  military_science: 'capytorio_military_science_autopilot',
  blue_science: 'capytorio_blue_science_autopilot',
  logistics_network: 'capytorio_logistics_autopilot',
  rail_network: 'capytorio_rail_autopilot',
  nuclear_power: 'capytorio_nuclear_autopilot',
  purple_science: 'capytorio_purple_science_autopilot',
  yellow_science: 'capytorio_yellow_science_autopilot',
  space_science: 'capytorio_space_science_autopilot',
  space_ship: 'capytorio_space_ship_autopilot',
  lava_world: 'capytorio_lava_world_autopilot',
  zappy_world: 'capytorio_zappy_world_autopilot',
  swamp_world: 'capytorio_swamp_world_autopilot',
  penguin_world: 'capytorio_penguin_world_autopilot',
  booped_planet: 'capytorio_booped_planet_autopilot',
};

const LAUNCH_TARGET_TO_AUTOPILOT_KIND: Record<string, CapytorioAutopilotTutorialKind> = {
  capytorio_autopilot: 'starter_factory',
  capytorio_coal_power_autopilot: 'coal_power',
  capytorio_red_science_autopilot: 'red_science',
  capytorio_green_science_autopilot: 'green_science',
  capytorio_military_science_autopilot: 'military_science',
  capytorio_blue_science_autopilot: 'blue_science',
  capytorio_logistics_autopilot: 'logistics_network',
  capytorio_rail_autopilot: 'rail_network',
  capytorio_nuclear_autopilot: 'nuclear_power',
  capytorio_purple_science_autopilot: 'purple_science',
  capytorio_yellow_science_autopilot: 'yellow_science',
  capytorio_space_science_autopilot: 'space_science',
  capytorio_space_ship_autopilot: 'space_ship',
  capytorio_lava_world_autopilot: 'lava_world',
  capytorio_zappy_world_autopilot: 'zappy_world',
  capytorio_swamp_world_autopilot: 'swamp_world',
  capytorio_penguin_world_autopilot: 'penguin_world',
  capytorio_booped_planet_autopilot: 'booped_planet',
};

export interface NextCampaignTutorialStep {
  order: number;
  title: string;
  shortTitle: string;
  nextKind: CapytorioAutopilotTutorialKind;
}

export function resolveNextCampaignTutorial(
  tutorialId: CapytorioAutopilotTutorialKind | undefined
): NextCampaignTutorialStep | null {
  if (!tutorialId) return null;
  const launchTarget = AUTOPILOT_KIND_TO_LAUNCH_TARGET[tutorialId];
  if (!launchTarget) return null;
  const cur = CAPYTORIO_TUTORIALS.find((t) => t.launchTarget === launchTarget);
  if (!cur || typeof cur.campaignOrder !== 'number') return null;
  const next = CAPYTORIO_TUTORIALS.find((t) => t.campaignOrder === cur.campaignOrder! + 1);
  if (!next || typeof next.campaignOrder !== 'number' || !next.launchTarget) return null;
  const nextKind = LAUNCH_TARGET_TO_AUTOPILOT_KIND[next.launchTarget];
  if (!nextKind) return null;
  const shortTitle = next.title.replace(/\s*\(Autopilot\)\s*$/i, '').trim();
  return {
    order: next.campaignOrder,
    title: next.title,
    shortTitle,
    nextKind,
  };
}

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
    case 'circuits_lab':
      return 'Circuits & Combinators Lab Tutorial';
    case 'defense_vehicles':
      return 'Defense, Sausage Dogs & Vehicles Tutorial';
    case 'quality_beacons':
      return 'Quality Upcycling & Beacons Tutorial';
    case 'advanced_rail':
      return 'Advanced Railways & Elevated Overpass Tutorial';
    case 'blueprints_planning':
      return 'Blueprints, Upgrade Planner & Terraforming Tutorial';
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
    case 'booped_planet':
      return 'Booped Planet Promethium Endgame Tutorial';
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
    isAdvancedAutopilotTutorialId(tutorialId) ||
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
  onStartNextTutorial?: (nextKind: CapytorioAutopilotTutorialKind) => void;
  onRetry?: () => void;
  onOpenWorldGen?: () => void;
  onOpenTechDrawer?: () => void;
  onQueueMilitaryPrereqs?: () => void;
  onQueueSciencePrereqs?: () => void;
  onSkipTransit?: () => void;
  initialMinimised?: boolean;
}

export const CapytorioTutorialDirectorBar: React.FC<CapytorioTutorialDirectorBarProps> = ({
  snapshot,
  onPause,
  onResume,
  onSetSpeed,
  onUndoStep,
  onTakeOver,
  onStartNextTutorial,
  onRetry,
  onOpenWorldGen,
  onSkipTransit,
  initialMinimised = false,
}) => {
  const [showPhases, setShowPhases] = useState(false);
  const [showNotes, setShowNotes] = useState(true);
  const [isMinimised, setIsMinimised] = useState(initialMinimised);

  useEffect(() => {
    setIsMinimised(initialMinimised);
  }, [snapshot.tutorialId, initialMinimised]);

  if (snapshot.status === 'idle') return null;

  const transit = snapshot.transit ?? null;
  const isTransit = transit !== null;
  const isRunning = snapshot.status === 'running';
  const isPaused =
    snapshot.status === 'paused' ||
    snapshot.status === 'paused_by_input' ||
    snapshot.status === 'paused_by_distance';
  const isCompleted = snapshot.status === 'completed';
  const isBlocked = snapshot.status === 'blocked';
  const pct = Math.round(Math.max(0, Math.min(1, snapshot.progress01)) * 100);
  const canUndoTutorialStep = Boolean(onUndoStep && snapshot.canUndoStep && !isTransit);

  const statusLabel = isCompleted
    ? 'Complete'
    : isBlocked
      ? 'Paused · Map Issue'
      : isTransit
        ? transit.stage === 'walking_to_ufo'
          ? 'Walk to UFO'
          : 'UFO Transit'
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
  const isAdvanced = isAdvancedAutopilotTutorialId(snapshot.tutorialId);
  const isPlanet = isPlanetAutopilotTutorialId(snapshot.tutorialId);
  const isSpaceShip = isSpaceShipAutopilotTutorialId(snapshot.tutorialId);
  const isBioWorld = isBioWorldAutopilotTutorialId(snapshot.tutorialId);
  const accessibleTitle = getDirectorBarAccessibleTitle(snapshot.tutorialId);
  const closeButtonLabel = getDirectorBarCloseLabel(snapshot.tutorialId);
  const coalTel = snapshot.coalPower ?? null;
  const sciTel = snapshot.science ?? null;
  const sysTel = snapshot.systems ?? null;
  const advTel = snapshot.advanced ?? null;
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
    !isTransit &&
    isStarterFactory &&
    (totalOutputs > 0 || snapshot.phaseIndex >= 5 || isCompleted);
  const showCoalTelemetry = !isBlocked && !isTransit && isCoalPower && coalTel !== null;
  const showScienceTelemetry = !isBlocked && !isTransit && isScience && sciTel !== null;
  const showSystemsTelemetry = !isBlocked && !isTransit && isSystems && sysTel !== null;
  const showAdvancedTelemetry = !isBlocked && !isTransit && isAdvanced && advTel !== null;
  const showPlanetTelemetry = !isBlocked && !isTransit && isPlanet && planetTel !== null;
  const showSpaceShipTelemetry = !isBlocked && !isTransit && isSpaceShip && shipTel !== null;
  const showBioWorldTelemetry = !isBlocked && !isTransit && isBioWorld && bioTel !== null;
  const canTogglePhases =
    !isBlocked &&
    !isTransit &&
    Array.isArray(snapshot.phaseTitles) &&
    snapshot.phaseTitles.length > 0;
  const actionThought = (snapshot.actionThought ?? '').trim();
  const phaseSummary = (snapshot.phaseSummary ?? '').trim();
  const hasNotes = !isBlocked && (actionThought.length > 0 || phaseSummary.length > 0);
  const showGoalLine = phaseSummary.length > 0 && phaseSummary !== actionThought;

  if (isMinimised) {
    return (
      <aside
        data-testid="capytorio-autopilot-bar"
        aria-label={`${accessibleTitle} Autopilot`}
        className="fixed top-[calc(44px+var(--sat))] left-[calc(0.5rem+var(--sal))] max-w-[calc(100vw-1rem-var(--sal)-var(--sar))] sm:max-w-[356px] z-30 pointer-events-auto rounded-lg bg-[#111317]/95 border border-white/14 shadow-2xl text-zinc-100 overflow-hidden"
      >
        <div className="h-[2px] w-full bg-white/8">
          <div
            className={`h-full transition-transform duration-200 origin-left ${
              isCompleted
                ? 'bg-emerald-400'
                : isBlocked
                  ? 'bg-rose-400'
                  : isTransit
                    ? 'bg-sky-400'
                    : 'bg-amber-400'
            }`}
            style={{ transform: `scaleX(${Math.max(0.02, snapshot.progress01)})` }}
          />
        </div>
        <div
          data-testid="tutorial-director-minimised"
          className="px-2.5 py-1.5 flex items-center gap-2 min-w-0"
        >
          <span
            aria-hidden="true"
            className={`w-2 h-2 rounded-full shrink-0 ${
              isCompleted
                ? 'bg-emerald-400'
                : isBlocked
                  ? 'bg-rose-400'
                  : isTransit
                    ? 'bg-sky-400'
                    : isPaused
                      ? 'bg-zinc-400'
                      : 'bg-amber-400'
            }`}
          />
          <span className="text-[11px] font-semibold text-zinc-100 truncate min-w-0">
            {isTransit ? snapshot.phaseTitle : accessibleTitle.replace(/ Tutorial$/, '')}
          </span>
          <span className="text-[11px] font-mono tabular-nums text-zinc-400 shrink-0">
            {pct}%
          </span>

          <div className="flex items-center gap-1 ml-auto shrink-0">
            {isTransit && onSkipTransit && (
              <button
                type="button"
                data-testid="tutorial-skip-flight-btn"
                onClick={() => {
                  AudioService.playUiClick('select');
                  onSkipTransit();
                }}
                aria-label="Skip UFO flight"
                className="min-h-[32px] px-2 py-1 rounded text-[11px] font-semibold bg-sky-400 hover:bg-sky-300 text-zinc-950 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <FastForward className="w-3 h-3" />
                <span>Skip</span>
              </button>
            )}
            {!isCompleted && !isBlocked && !isTransit && (
              <button
                type="button"
                data-testid="autopilot-pause-resume-btn"
                onClick={() => {
                  AudioService.playUiClick('select');
                  if (isRunning) onPause();
                  else onResume();
                }}
                aria-label={isRunning ? 'Pause tutorial' : 'Resume tutorial'}
                className="min-h-[32px] min-w-[32px] p-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-white/10 inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                {isRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              </button>
            )}
            <button
              type="button"
              data-testid="tutorial-expand-btn"
              onClick={() => {
                AudioService.playUiClick('tap');
                setIsMinimised(false);
              }}
              aria-expanded={false}
              aria-label="Expand tutorial panel"
              className="min-h-[32px] min-w-[32px] p-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-amber-300 border border-white/10 inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </aside>
    );
  }

  return (
    <aside
      data-testid="capytorio-autopilot-bar"
      aria-label={`${accessibleTitle} Autopilot`}
      className="fixed top-[calc(44px+var(--sat))] left-[calc(0.5rem+var(--sal))] right-[calc(0.5rem+var(--sar))] sm:right-auto sm:w-[356px] sm:max-w-[calc(100vw-1rem)] z-30 pointer-events-auto rounded-lg bg-[#111317]/95 border border-white/14 shadow-2xl text-zinc-100 overflow-hidden"
    >
      {/* Hairline progress bar */}
      <div className="h-[2px] w-full bg-white/8">
        <div
          className={`h-full transition-transform duration-200 origin-left ${
            isCompleted
              ? 'bg-emerald-400'
              : isBlocked
                ? 'bg-rose-400'
                : isTransit
                  ? 'bg-sky-400'
                  : 'bg-amber-400'
          }`}
          style={{ transform: `scaleX(${Math.max(0.02, snapshot.progress01)})` }}
        />
      </div>

      <div className="px-2.5 py-2 space-y-1.5">
        {/* Row 1: Top header — status, step index, phase title, notes, steps, minimise, close */}
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0 text-[11px] leading-tight">
            <span
              className={`font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
                isCompleted
                  ? 'text-emerald-300'
                  : isBlocked
                    ? 'text-rose-300'
                    : isTransit
                      ? 'text-sky-300'
                      : 'text-amber-300'
              }`}
            >
              {isTransit && <Rocket className="w-3 h-3 shrink-0" />}
              <span>{statusLabel}</span>
            </span>
            {snapshot.phaseCount > 0 && !isBlocked && !isTransit && (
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

          <div className="flex items-center gap-0.5 shrink-0">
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
                className={`px-1.5 py-1 rounded hover:bg-white/10 text-[11px] inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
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
                className="px-1.5 py-1 rounded hover:bg-white/10 text-[11px] text-zinc-300 hover:text-zinc-100 inline-flex items-center gap-0.5 transition-colors cursor-pointer whitespace-nowrap"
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
              data-testid="tutorial-minimise-btn"
              onClick={() => {
                AudioService.playUiClick('tap');
                setIsMinimised(true);
              }}
              aria-expanded={true}
              aria-label="Minimise tutorial panel"
              title="Minimise tutorial panel"
              className="p-1.5 rounded hover:bg-white/10 text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer shrink-0"
            >
              <Minimize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="autopilot-close-btn"
              onClick={() => {
                AudioService.playUiClick('tap');
                onTakeOver();
              }}
              aria-label={closeButtonLabel}
              className="p-1.5 rounded hover:bg-white/10 text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer shrink-0"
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

          {!isTransit && (
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-mono tabular-nums text-zinc-400">
              <span>{pct}%</span>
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
                  <span className={(sysTel.deliveredItems ?? 0) > 0 || isCompleted ? 'text-emerald-300 font-semibold' : undefined}>
                    {(sysTel.deliveredItems ?? 0) > 0
                      ? `Delivered ${sysTel.deliveredItems}`
                      : isCompleted
                        ? 'Delivering Live'
                        : 'Delivered 0'}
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
                  <span className={(sysTel.unloadedOre ?? 0) > 0 || isCompleted ? 'text-emerald-300 font-semibold' : undefined}>
                    {(sysTel.unloadedOre ?? 0) > 0
                      ? `Unloaded ${sysTel.unloadedOre}`
                      : isCompleted
                        ? 'Running Live'
                        : 'Unloaded 0'}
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

          {showAdvancedTelemetry && advTel && (
            <div
              data-testid="autopilot-advanced-strip"
              className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] font-mono tabular-nums text-zinc-400"
            >
              {advTel.badges.map((badge) => (
                <span
                  key={badge.label}
                  className={
                    badge.tone === 'emerald'
                      ? 'text-emerald-200 font-semibold'
                      : badge.tone === 'amber'
                        ? 'text-amber-200'
                        : badge.tone === 'violet'
                          ? 'text-violet-200'
                          : 'text-sky-200'
                  }
                >
                  {badge.label} {badge.value}
                </span>
              ))}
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

          {showPlanetTelemetry && planetTel && (
            <div
              data-testid="autopilot-planet-strip"
              className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] font-mono tabular-nums text-zinc-400 pt-0.5"
            >
              <span
                className={
                  planetTel.sciencePackCount > 0
                    ? 'text-emerald-300 font-semibold'
                    : 'text-zinc-300'
                }
              >
                {planetTel.sciencePackLabel} {Math.max(0, Math.floor(planetTel.sciencePackCount))}
              </span>
              {typeof planetTel.solarPct === 'number' && Number.isFinite(planetTel.solarPct) && (
                <span className="text-amber-200">Solar {Math.round(planetTel.solarPct)}%</span>
              )}
              {typeof planetTel.powerEfficiencyPct === 'number' &&
                Number.isFinite(planetTel.powerEfficiencyPct) && (
                  <span className="text-zinc-200">
                    Power {Math.round(planetTel.powerEfficiencyPct)}%
                  </span>
                )}
              {typeof planetTel.foundryCount === 'number' && (
                <span className="text-orange-200">
                  Foundries {Math.max(0, Math.floor(planetTel.foundryCount))}
                </span>
              )}
              {typeof planetTel.lightningProtectedPct === 'number' && (
                <span className="text-violet-200">
                  Shield {Math.round(planetTel.lightningProtectedPct)}%
                </span>
              )}
              {typeof planetTel.stormActive === 'boolean' && (
                <span className={planetTel.stormActive ? 'text-cyan-200 font-semibold' : 'text-zinc-400'}>
                  {planetTel.stormActive ? 'Storm' : 'Calm'}
                </span>
              )}
              {typeof planetTel.biochamberCount === 'number' && (
                <span className="text-lime-200">
                  Biochambers {Math.max(0, Math.floor(planetTel.biochamberCount))}
                </span>
              )}
              {typeof planetTel.spoilagePurgedCount === 'number' && (
                <span className="text-zinc-300">
                  Purged {Math.max(0, Math.floor(planetTel.spoilagePurgedCount))}
                </span>
              )}
              {typeof planetTel.frozenMachineCount === 'number' && (
                <span
                  className={
                    planetTel.frozenMachineCount === 0
                      ? 'text-emerald-200'
                      : 'text-rose-300 font-semibold'
                  }
                >
                  Frozen {Math.max(0, Math.floor(planetTel.frozenMachineCount))}
                </span>
              )}
              {typeof planetTel.fusionOutputMw === 'number' &&
                Number.isFinite(planetTel.fusionOutputMw) && (
                  <span className="text-sky-200">
                    Fusion {planetTel.fusionOutputMw.toFixed(1)} MW
                  </span>
                )}
              {planetTel.seededImports &&
                Object.keys(planetTel.seededImports).length > 0 && (
                  <span
                    data-testid="autopilot-planet-seeded-imports-badge"
                    title={Object.entries(planetTel.seededImports)
                      .filter(([, qty]) => typeof qty === 'number' && qty > 0)
                      .map(([item, qty]) => `${item.replace(/_/g, ' ')} x${qty}`)
                      .join(', ')}
                    className="inline-flex items-center px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-sky-200 font-semibold"
                  >
                    Starter imports granted
                  </span>
                )}
            </div>
          )}

          {showSpaceShipTelemetry && shipTel && (
            <div
              data-testid="autopilot-spaceship-strip"
              className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] font-mono tabular-nums text-zinc-400 pt-0.5"
            >
              <span className="text-zinc-200">
                Hull {Math.max(0, Math.floor(shipTel.foundationCount))}
              </span>
              <span className="text-amber-200">Solar {Math.round(shipTel.solarPowerPct)}%</span>
              <span className="text-sky-200">
                Thrusters {Math.max(0, Math.floor(shipTel.thrusterCount))}
              </span>
              <span className="text-emerald-200">
                Turrets {Math.max(0, Math.floor(shipTel.turretCount))}
              </span>
              <span className={shipTel.inTransit ? 'text-cyan-200 font-semibold' : 'text-zinc-200'}>
                {shipTel.inTransit
                  ? `In Transit ${Math.round(shipTel.transitProgressPct)}% · ${Math.round(shipTel.velocityKmPerSec)} km/s`
                  : `Orbit: ${shipTel.locationLabel}`}
              </span>
              {shipTel.scheduleStops > 0 && (
                <span className="text-violet-200">
                  Stops {Math.max(0, Math.floor(shipTel.scheduleStops))}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Row 3: Playback speed dropdown (0.1x–4x), Step Undo, Skip Flight, Pause/Resume & Take Over */}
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
          ) : isTransit ? (
            <div className="flex items-center justify-end gap-1.5 w-full">
              {onSkipTransit && (
                <button
                  type="button"
                  data-testid="tutorial-skip-flight-btn"
                  onClick={() => {
                    AudioService.playUiClick('select');
                    onSkipTransit();
                  }}
                  className="px-2.5 py-1.5 rounded-md text-xs font-semibold bg-sky-400 hover:bg-sky-300 text-zinc-950 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <FastForward className="w-3.5 h-3.5" />
                  <span>Skip Flight</span>
                </button>
              )}
              <button
                type="button"
                data-testid="autopilot-takeover-btn"
                onClick={() => {
                  AudioService.playUiClick('tap');
                  onTakeOver();
                }}
                className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-white/10 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Cancel</span>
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

                {isCompleted &&
                  onStartNextTutorial &&
                  (() => {
                    const nextCampaign = resolveNextCampaignTutorial(snapshot.tutorialId);
                    if (!nextCampaign) return null;
                    return (
                      <button
                        type="button"
                        data-testid="autopilot-next-campaign-btn"
                        title={`Launch Campaign #${nextCampaign.order}: ${nextCampaign.title}`}
                        onClick={() => {
                          AudioService.playUiClick('select');
                          onStartNextTutorial(nextCampaign.nextKind);
                        }}
                        className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-sky-400 hover:bg-sky-300 text-zinc-950 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <span>
                          Next: #{nextCampaign.order} {nextCampaign.shortTitle}
                        </span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    );
                  })()}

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
