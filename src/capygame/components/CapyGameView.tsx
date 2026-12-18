import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AstrophysicsPaletteMode,
  PlayStyle,
  PlayerStats,
  CapyGameSettings,
  CapySnakeTelemetry,
  LiveModeTelemetry,
  BuildingCatalogItem,
  SPORE_MUTATIONS,
  MutationId,
  ZONE_LOCATIONS,
  PROGRESSIVE_UNLOCKS,
  COSMIC_GALAXIES,
  CosmicStage,
  GpuEngineTelemetry,
  MAX_UNIVERSE_LOG_METERS,
  MIN_UNIVERSE_LOG_METERS,
  OBJECT_MARKERS_COIN_COST,
  OBJECT_MARKERS_DNA_COST,
  PLAYABLE_CAPY_HEROES,
  PerformanceLogSnapshot,
  REALITY_RESCALER_COIN_COST,
  REALITY_RESCALER_DNA_COST,
  UNIVERSE_SCALE_BANDS,
  UniverseScaleBandId,
  UniverseScaleTelemetry,
  formatPhysicalScaleMeters,
  OrbitTelemetry,
  OrbitTimeScaleId,
  ForestSubMode,
  TopLevelGameMode,
  isForestGameMode,
  BountyEventType,
  createDefaultBounties,
} from '../types';
import {
  ProgressionService,
  type CrossTabConflictState,
  type SaveExportFormat,
  type SaveExportScope,
} from '../services/ProgressionService';
import type { CapytorioSaveEnvelope } from '@capytorio/index';
import type {
  PlacementGhostStatus,
  PlayStyleManager,
} from '../engine/PlayStyleManager';
import type { PhysicsEngineTelemetry } from '../engine/physics/PhysicsTypes';
import type { CosmicSimTelemetry } from '@universe/CosmicUniverseBuilder';
import { GamePauseController } from '../engine/GamePauseController';
import {
  canProcessGameKeyboardEvent,
  canRequestProgrammaticFocus,
  detectEmbeddedIframe,
  isEditableKeyboardTarget,
  readDocumentFocusState,
  resolveSuspensionMode,
  shouldCapturePointerOnCanvasDown,
  shouldExecutePointerReleaseAction,
  shouldUseNativePointerLock,
} from '../engine/FocusGuard';
import { AudioService } from '../services/AudioService';
import {
  accumulateGameCounter,
  configureGameAnalytics,
  setAnalyticsActiveMode,
  startGameAnalyticsSession,
  trackGameEvent,
} from '../services/GameAnalyticsService';
import { NativeBridge } from '../../services/NativeBridge';
import { PwaService } from '../../services/PwaService';
import {
  ProceduralGameConfig,
  CODATA_FINE_STRUCTURE_INVERSE,
  hasCompletedFirstRunSetup,
  markFirstRunSetupComplete,
  loadSavedProceduralConfig,
  saveProceduralConfig,
  resetSavedProceduralConfig,
  parseAndValidateProceduralConfig,
  cloneProceduralConfig,
} from '../config/ProceduralGameConfig';
import { FOREST_MICRO_SPECIMENS } from '@universe/forestMicroSpecimens';
import {
  formatFlightSpeedReadout,
  resolveTopLevelGameMode,
} from '../engine/UniverseScaleMath';
import {
  ORBITAL_PLANET_IDS,
  ORBITAL_PLANET_SPECS,
  getOrbitalPlanetOrbitSpec,
  resolveOrbitalPlanetFromMarkerId,
  type CapytorioPlanetId,
  type OrbitalPlanetId,
} from '../engine/OrbitalFlightPhysics';
import {
  formatUrlHashRoute,
  isSurfaceUrlHashRoute,
  parseUrlHashRoute,
  persistLocationRoute,
  readCurrentWindowHashRoute,
  readInitialLocationRoute,
  resolveUniverseBandForLogMeters,
} from '../engine/UrlHashRoute';
import {
  applyStartupHashRouteToWindowState,
  persistGameWindowState,
  readPersistedGameWindowState,
  shouldSkipPersistedWindowRestore,
  type PersistedGameWindowState,
  type PersistedPediaCategory,
} from '../engine/WindowUiState';
import type {
  CapytorioCraftGroupTab,
  CapytorioDrawerTab,
  CapytorioHudProps,
  CapytorioItemId,
  CapytorioLuaCatalogInfo,
  CapytorioMapSearchHighlight,
  CapytorioMapSearchPin,
  CapytorioRecipeId,
  CapytorioTileInspection,
  CapytorioUiSnapshot,
  CapytorioAutopilotTutorialKind,
  StarterTutorialSnapshot,
  StarterTutorialSpeed,
} from '@capytorio/index';
import type {
  SimLabPlaybackSnapshot,
  SimLabPlaybackSpeed,
} from '@capytorio/simlab/SimLabPlaybackController';
import {
  getLoadedCapytorioRuntime,
  loadCapytorioRuntime,
} from '@capytorio/CapytorioModuleLoader';
import {
  CAPYPEDIA_ABOUT_ENTRY_ID,
  CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID,
  CAPYPEDIA_PERFORMANCE_ENTRY_ID,
  CAPYPEDIA_SIMLAB_ENTRY_ID,
  CAPYPEDIA_TUTORIALS_ENTRY_ID,
  resolveCapytorioCanvasPointerMode,
  resolveCapytorioClipboardPointerAction,
  resolveContextualHelpPediaTarget,
  shouldUseCanvasMouseDragMouselook,
} from '@capytorio/CapytorioStateGuard';
import {
  CAPYTORIO_LONG_PRESS_FEEDBACK_DELAY_MS,
  CAPYTORIO_LONG_PRESS_MOVE_TOLERANCE_PX,
  createLongPressController,
  type LongPressController,
} from '@capytorio/ui/CapytorioLongPress';
import { createLiveTelemetryStore, TelemetryReadout } from './TelemetryReadout';
import {
  createCapytorioUiStore,
  useCapytorioSlice,
  useCapytorioSnapshot,
  type CapytorioUiStore,
} from './CapytorioUiStore';
import { CapyWebGlContextBanner } from './hud/CapyWebGlContextBanner';
import { CapySaveConflictBanner } from './hud/CapySaveConflictBanner';

const LazyCapytorioHud = React.lazy(() =>
  import('@capytorio/ui/CapytorioHud').then((m) => ({ default: m.CapytorioHud }))
);
const LazyCapytorioPediaView = React.lazy(() =>
  import('@capytorio/ui/CapytorioPediaView').then((m) => ({ default: m.CapytorioPediaView }))
);
const LazyCapyPrivacyModal = React.lazy(() =>
  import('./CapyAboutModal').then((m) => ({ default: m.CapyPrivacyModal }))
);
const LazyCapyTermsModal = React.lazy(() =>
  import('./CapyAboutModal').then((m) => ({ default: m.CapyTermsModal }))
);
const LazyCapyFeedbackModal = React.lazy(() =>
  import('./CapyFeedbackModal').then((m) => ({ default: m.CapyFeedbackModal }))
);
const LazyCapyTutorialBanner = React.lazy(() =>
  import('./CapyAboutModal').then((m) => ({ default: m.CapyTutorialBanner }))
);
const LazyCapytorioTutorialDirectorBar = React.lazy(() =>
  import('@capytorio/ui/CapytorioTutorialDirectorBar').then((m) => ({
    default: m.CapytorioTutorialDirectorBar,
  }))
);
const LazySimLabDirectorBar = React.lazy(() =>
  import('@capytorio/simlab/ui/SimLabDirectorBar').then((m) => ({
    default: m.SimLabDirectorBar,
  }))
);
const LazyCapyJsonConfigModal = React.lazy(() =>
  import('./CapyJsonConfigModal').then((m) => ({ default: m.CapyJsonConfigModal }))
);
import type { SettingsTabId } from './CapySettingsModal';
const LazyCapySettingsModal = React.lazy(() =>
  import('./CapySettingsModal').then((m) => ({ default: m.CapySettingsModal }))
);
const LazyCapyDebugReportModal = React.lazy(() =>
  import('./CapyDebugReportModal').then((m) => ({ default: m.CapyDebugReportModal }))
);
const LazyCapyFirstRunSetupModal = React.lazy(() =>
  import('./CapyFirstRunSetupModal').then((m) => ({ default: m.CapyFirstRunSetupModal }))
);
const LazyCapyPerfLogPopover = React.lazy(() =>
  import('./CapyPerfLogPopover').then((m) => ({ default: m.CapyPerfLogPopover }))
);
const LazyCapyScaleAtlasPanel = React.lazy(() =>
  import('@universe/ui/CapyScaleAtlasAndOptics').then((m) => ({ default: m.CapyScaleAtlasPanel }))
);
const LazyCapyCosmicOpticsPanel = React.lazy(() =>
  import('@universe/ui/CapyScaleAtlasAndOptics').then((m) => ({ default: m.CapyCosmicOpticsPanel }))
);
const LazyCapyInfographicPanel = React.lazy(() =>
  import('./CapyInfographicPanel').then((m) => ({ default: m.CapyInfographicPanel }))
);
const LazyCapyForestMenuDrawer = React.lazy(() =>
  import('@forest/ui/CapyForestMenuDrawer').then((m) => ({ default: m.CapyForestMenuDrawer }))
);
const LazyCapyOrgansMenu = React.lazy(() =>
  import('./CapyOrgansMenu').then((m) => ({ default: m.CapyOrgansMenu }))
);
import type { AnatomySubsystemId } from '../engine/physics/CapyAnatomyExplorerMath';
import type { AnatomyDragTool } from './CapyOrgansMenu';
import {
  consumePendingMergedPreviewNotice,
  formatAppVersionLabel,
} from '../config/appVersion';
import type {
  ActiveTutorialState,
  CapyTutorial,
} from '../engine/TutorialCatalog';
import {
  Volume2,
  VolumeX,
  Hammer,
  Plus,
  Minus,
  Trophy,
  ChevronDown,
  Settings as SettingsIcon,
  Info,
  Camera,
  X,
  Menu,
  Unlock,
  AlertTriangle,
  Crosshair,
  FlaskConical,
  Rocket,
  Trees,
  Factory,
  Pause,
  Play,
  Copy,
  Activity,
  Shuffle,
  Maximize2,
  Minimize2,
  Orbit,
  Sun,
  MoveRight,
  HelpCircle,
  BookOpen,
  Eye,
  Globe,
} from 'lucide-react';

type DockTab = 'modes' | 'build' | 'dna' | 'upgrades' | 'wardrobe';

const PLAY_STYLE_LIST: Array<{
  id: PlayStyle;
  title: string;
  subtitle: string;
  compass: string;
  accentColor: string;
  description: string;
  requiredDna: number;
}> = [
  {
    id: 'sanctuary',
    title: 'Capy-Snake Sanctuary',
    subtitle: 'Dachshund Orange Trail & Island Hub',
    compass: 'Center (0, 0)',
    accentColor: '#38bdf8',
    description:
      'Collect oranges matching the 1 orange on your head to grow longer Capybara-Dachshund back segments (with each collected fruit sitting on your back), place structures, or explore all 4 outer islands.',
    requiredDna: 0,
  },
  {
    id: 'spore',
    title: 'Spore Lagoon',
    subtitle: 'Evolution Atoll & Plankton Hunt',
    compass: 'NW (-110, -110)',
    accentColor: '#34d399',
    description:
      'Navigate the North-West Lagoon, harvest plankton and DNA helixes, and splice 3D traits.',
    requiredDna: 5,
  },
  {
    id: 'capytorio',
    title: 'Capytorio Frontier',
    subtitle: '3D Factory Automation on Capys World',
    compass: 'Capys World (1.24 AU)',
    accentColor: '#f59e0b',
    description:
      'Start on Capys World with electric mining drills, transport belts, inserters, furnaces, assembling machines, and labs, then launch your UFO across the CapySol solar system.',
    requiredDna: 12,
  },
  {
    id: 'runner',
    title: 'Number Stampede',
    subtitle: 'Math Gate Herd Multiplier Highway',
    compass: 'SW (-110, +135)',
    accentColor: '#60a5fa',
    description:
      'Guide a 3D formation down the South-West causeway through arithmetic multiplier gates.',
    requiredDna: 20,
  },
  {
    id: 'fallguys',
    title: 'Yuzu Mountain',
    subtitle: 'Kinetic Obstacles & Ascent Course',
    compass: 'SE (+110, +135)',
    accentColor: '#a78bfa',
    description:
      'Ascend the South-East gauntlet past rotating kinetic pendulums and tilting platforms.',
    requiredDna: 30,
  },
];

interface TouchDragVisualState {
  active: boolean;
  originX: number;
  originY: number;
  currentX: number;
  currentY: number;
}

interface CapytorioTechPillSlice {
  activeTechIsTrigger: boolean;
  activeTechTriggerLabel: string | null;
  progressPct: number;
}

const selectTechPillSlice = (snap: CapytorioUiSnapshot | null): CapytorioTechPillSlice => ({
  activeTechIsTrigger: Boolean(snap?.activeTechIsTrigger),
  activeTechTriggerLabel: snap?.activeTechTriggerLabel ?? null,
  progressPct: Math.round((snap?.activeTechProgress ?? 0) * 100),
});

const techPillSliceEqual = (a: CapytorioTechPillSlice, b: CapytorioTechPillSlice): boolean =>
  a.activeTechIsTrigger === b.activeTechIsTrigger &&
  a.activeTechTriggerLabel === b.activeTechTriggerLabel &&
  a.progressPct === b.progressPct;

const CapytorioTechPillButton: React.FC<{
  store: CapytorioUiStore;
  isOpen: boolean;
  onClick: () => void;
}> = React.memo(({ store, isOpen, onClick }) => {
  const slice = useCapytorioSlice(store, selectTechPillSlice, techPillSliceEqual);
  return (
    <button
      type="button"
      data-testid="capytorio-drawer-tech-btn"
      title={
        slice.activeTechIsTrigger && slice.activeTechTriggerLabel
          ? `Trigger Tech: ${slice.activeTechTriggerLabel}`
          : 'Technology Research'
      }
      onClick={onClick}
      className={`h-7 px-2 rounded-md border text-[11px] font-mono font-semibold flex items-center gap-1 shadow-lg cursor-pointer whitespace-nowrap transition-colors ${
        isOpen
          ? 'bg-[#e58926] border-[#f8c173] text-[#151618]'
          : slice.activeTechIsTrigger
            ? 'bg-sky-950/90 hover:bg-sky-900 border-sky-400/50 text-sky-100'
            : 'bg-zinc-950/90 hover:bg-zinc-900 border-white/15 text-zinc-100'
      }`}
    >
      <span>{slice.activeTechIsTrigger ? 'Trigger' : 'Tech'}</span>
      <span className="opacity-80 tabular-nums">{slice.progressPct}%</span>
    </button>
  );
});

const selectAltModeEnabled = (snap: CapytorioUiSnapshot | null): boolean =>
  snap?.altModeEnabled ?? true;

const CapytorioAltModeButton: React.FC<{
  store: CapytorioUiStore;
  onToggleAltMode: () => void;
}> = React.memo(({ store, onToggleAltMode }) => {
  const altModeEnabled = useCapytorioSlice(store, selectAltModeEnabled);
  return (
    <button
      type="button"
      data-testid="capytorio-alt-mode-btn"
      aria-pressed={altModeEnabled}
      title={
        altModeEnabled
          ? 'Alt-Mode ON — Click or press [Alt] to hide 3D recipe/filter overlays'
          : 'Alt-Mode OFF — Click or press [Alt] to show 3D recipe/filter overlays'
      }
      onClick={onToggleAltMode}
      className={`h-8 px-2 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
        altModeEnabled
          ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
          : 'bg-zinc-900/90 hover:bg-zinc-800 border-white/10 text-zinc-300'
      }`}
    >
      <Eye className="w-3.5 h-3.5 shrink-0" />
      <span className="truncate">Alt-Mode</span>
    </button>
  );
});

type LazyPediaModalProps = Omit<React.ComponentProps<typeof LazyCapytorioPediaView>, 'snap'> & {
  store: CapytorioUiStore;
  isCapytorioGame: boolean;
};

const CapytorioPediaSnapshotBridge: React.FC<LazyPediaModalProps> = React.memo(
  ({ store, isCapytorioGame, ...rest }) => {
    const snap = useCapytorioSnapshot(isCapytorioGame ? store : null, null);
    return <LazyCapytorioPediaView {...rest} snap={isCapytorioGame ? snap : null} />;
  }
);

interface CapytorioSettingsSlice {
  altModeEnabled: boolean;
  mapPreset: NonNullable<CapytorioUiSnapshot['mapGen']>['preset'] | undefined;
  mapSeed: number | undefined;
}

const selectSettingsSlice = (snap: CapytorioUiSnapshot | null): CapytorioSettingsSlice => ({
  altModeEnabled: snap?.altModeEnabled ?? true,
  mapPreset: snap?.mapGen?.preset,
  mapSeed: snap?.mapGen?.seed,
});

const settingsSliceEqual = (a: CapytorioSettingsSlice, b: CapytorioSettingsSlice): boolean =>
  a.altModeEnabled === b.altModeEnabled &&
  a.mapPreset === b.mapPreset &&
  a.mapSeed === b.mapSeed;

type LazySettingsModalBridgeProps = Omit<
  React.ComponentProps<typeof LazyCapySettingsModal>,
  'capytorioAltModeEnabled' | 'capytorioMapPreset' | 'capytorioMapSeed'
> & {
  store: CapytorioUiStore;
};

const CapytorioSettingsSnapshotBridge: React.FC<LazySettingsModalBridgeProps> = React.memo(
  ({ store, ...rest }) => {
    const slice = useCapytorioSlice(store, selectSettingsSlice, settingsSliceEqual);
    return (
      <LazyCapySettingsModal
        {...rest}
        capytorioAltModeEnabled={slice.altModeEnabled}
        capytorioMapPreset={slice.mapPreset}
        capytorioMapSeed={slice.mapSeed}
      />
    );
  }
);

export const CapyGameView: React.FC = () => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const managerRef = useRef<PlayStyleManager | null>(null);

  const [stats, setStats] = useState<PlayerStats>(() =>
    ProgressionService.loadStats(true)
  );
  const statsRef = useRef<PlayerStats>(stats);
  statsRef.current = stats;
  const [saveConflict, setSaveConflict] = useState<CrossTabConflictState | null>(() =>
    ProgressionService.getConflictState()
  );
  const [gameSettings, setGameSettings] = useState<CapyGameSettings>(() => {
    let loaded = ProgressionService.loadSettings();
    const explicitHashRoute = readCurrentWindowHashRoute();
    if (explicitHashRoute?.kind === 'factory' && explicitHashRoute.visualTheme) {
      loaded = { ...loaded, capytorioVisualTheme: explicitHashRoute.visualTheme };
    }
    try {
      if (
        typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('advanced') === '1'
      ) {
        return { ...loaded, advancedMode: true };
      }
    } catch {
      // ignore URL parsing errors
    }
    return loaded;
  });
  const isAdvancedMode = Boolean(gameSettings.advancedMode);
  const gameSettingsRef = useRef<CapyGameSettings>(gameSettings);
  gameSettingsRef.current = gameSettings;
  const [isWebGlContextLost, setIsWebGlContextLost] = useState<boolean>(false);

  useEffect(() => {
    AudioService.applyMixerSettings({
      masterVolume: gameSettings.masterVolume,
      sfxVolume: gameSettings.sfxVolume,
      musicVolume: gameSettings.musicVolume,
      uiSoundsEnabled: gameSettings.uiSoundsEnabled,
    });
  }, [
    gameSettings.masterVolume,
    gameSettings.sfxVolume,
    gameSettings.musicVolume,
    gameSettings.uiSoundsEnabled,
  ]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const rootStyle = document.documentElement.style;
    const uiScale = Number.isFinite(gameSettings.uiScale) ? gameSettings.uiScale : 1.0;
    const textScale = Number.isFinite(gameSettings.textScale) ? gameSettings.textScale : 1.0;
    rootStyle.setProperty('--capy-ui-scale', String(uiScale));
    rootStyle.setProperty('--capy-text-scale', String(textScale));
  }, [gameSettings.uiScale, gameSettings.textScale]);
  const [isFreeMouselook, setIsFreeMouselook] = useState<boolean>(false);
  const isFreeMouselookRef = useRef<boolean>(false);
  isFreeMouselookRef.current = isFreeMouselook;
  const freeMouseFallbackLastRef = useRef<{ x: number | null; y: number | null }>({
    x: null,
    y: null,
  });
  const wasPointerLockedRef = useRef<boolean>(false);
  const initialWindowStateRef = useRef<PersistedGameWindowState | null | undefined>(undefined);
  if (initialWindowStateRef.current === undefined) {
    const search = typeof window !== 'undefined' ? window.location.search : '';
    const restored = shouldSkipPersistedWindowRestore(search)
      ? null
      : readPersistedGameWindowState();
    initialWindowStateRef.current = applyStartupHashRouteToWindowState(
      restored,
      readCurrentWindowHashRoute()
    );
  }
  const initialWindowState = initialWindowStateRef.current;

  const [activeMode, setActiveMode] = useState<PlayStyle>(() => {
    const hashRoute = readInitialLocationRoute();
    if (hashRoute?.kind === 'factory') return 'capytorio';
    if (hashRoute?.kind === 'forest') return hashRoute.subMode;
    return stats.selectedPlayStyle || 'sanctuary';
  });
  const [activeTab, setActiveTab] = useState<DockTab>(
    () => initialWindowState?.dockTab ?? 'modes'
  );
  const [capytorioUiStore] = useState<CapytorioUiStore>(() => createCapytorioUiStore(null));
  const [hasCapytorioSnap, setHasCapytorioSnap] = useState<boolean>(false);
  const capytorioSnapRef = useRef<CapytorioUiSnapshot | null>(null);
  const publishCapytorioSnap = useCallback(
    (next: CapytorioUiSnapshot | null) => {
      capytorioSnapRef.current = next;
      capytorioUiStore.publish(next);
      const nextHas = next !== null;
      setHasCapytorioSnap((prev) => (prev === nextHas ? prev : nextHas));
    },
    [capytorioUiStore]
  );
  const [capytorioDrawerTab, setCapytorioDrawerTab] = useState<CapytorioDrawerTab>(
    () => initialWindowState?.capytorioDrawerTab ?? 'none'
  );
  const [capytorioPediaEntryId, setCapytorioPediaEntryId] = useState<string>(
    CAPYPEDIA_ABOUT_ENTRY_ID
  );
  const [capytorioPediaCategory, setCapytorioPediaCategory] = useState<PersistedPediaCategory>(
    () => initialWindowState?.pediaCategory ?? 'all'
  );
  const [capytorioPediaContextInfo, setCapytorioPediaContextInfo] =
    useState<CapytorioTileInspection | null>(null);
  const [capytorioSearchFocusNonce, setCapytorioSearchFocusNonce] = useState<number>(0);
  const [pediaSearchFocusNonce, setPediaSearchFocusNonce] = useState<number>(0);
  const [isPediaOpen, setIsPediaOpen] = useState<boolean>(
    () => initialWindowState?.isPediaOpen ?? false
  );
  const isPediaOpenRef = useRef<boolean>(false);
  isPediaOpenRef.current = isPediaOpen;
  const [capytorioCraftGroup, setCapytorioCraftGroup] = useState<CapytorioCraftGroupTab>(
    () => (initialWindowState?.capytorioCraftGroup as CapytorioCraftGroupTab) ?? 'logistics'
  );
  const [selectedCraftRecipeId, setSelectedCraftRecipeId] = useState<CapytorioRecipeId>(
    () => (initialWindowState?.selectedCraftRecipeId as CapytorioRecipeId) ?? 'iron_gear_wheel'
  );
  const [capytorioPointerHoverActive, setCapytorioPointerHoverActive] = useState<boolean>(false);
  const [capytorioClipboardMoveMode, setCapytorioClipboardMoveMode] = useState<boolean>(false);
  const capytorioClipboardMoveModeRef = useRef<boolean>(false);
  capytorioClipboardMoveModeRef.current = capytorioClipboardMoveMode;
  const [capytorioTouchBuildDrag, setCapytorioTouchBuildDrag] = useState<boolean>(false);
  const capytorioTouchBuildDragRef = useRef<boolean>(false);
  capytorioTouchBuildDragRef.current = capytorioTouchBuildDrag;
  const [capytorioPasteConfigMode, setCapytorioPasteConfigMode] = useState<boolean>(false);
  const capytorioPasteConfigModeRef = useRef<boolean>(false);
  capytorioPasteConfigModeRef.current = capytorioPasteConfigMode;
  const [touchHoldVisual, setTouchHoldVisual] = useState<{
    active: boolean;
    x: number;
    y: number;
  }>({ active: false, x: 0, y: 0 });
  const capytorioTouchHoldCtrlRef = useRef<LongPressController | null>(null);
  const capytorioTouchHoldTargetRef = useRef<{
    ndcX: number;
    ndcY: number;
    clientX: number;
    clientY: number;
  } | null>(null);
  const capytorioTouchHoldConsumedRef = useRef<boolean>(false);
  const isSpaceHeldRef = useRef<boolean>(false);
  const syncMoveInputRef = useRef<(() => void) | null>(null);
  const [isTopBarVisible, setIsTopBarVisible] = useState<boolean>(
    () => initialWindowState?.isTopBarVisible ?? false
  );
  const isTopBarVisibleRef = useRef<boolean>(isTopBarVisible);
  isTopBarVisibleRef.current = isTopBarVisible;
  const pauseControllerRef = useRef<GamePauseController>(new GamePauseController());
  const [isGamePaused, setIsGamePaused] = useState<boolean>(false);
  const isGamePausedRef = useRef<boolean>(false);
  const isEmbeddedIframeRef = useRef<boolean>(detectEmbeddedIframe());
  const isWindowFocusedRef = useRef<boolean>(readDocumentFocusState().documentHasFocus);
  const isBackgroundSuspendedRef = useRef<boolean>(false);
  const syncBackgroundSuspensionRef = useRef<(() => void) | null>(null);
  const activePointerCaptureIdRef = useRef<number | null>(null);
  const suspendAnimLoopRef = useRef<(() => void) | null>(null);
  const resumeAnimLoopRef = useRef<(() => void) | null>(null);
  const [capytorioSelectionOverlay, setCapytorioSelectionOverlay] = useState<{
    active: boolean;
    mode: 'copy' | 'cut' | 'deconstruct';
    shape: 'box' | 'lasso';
    points: Array<{ x: number; y: number }>;
  } | null>(null);
  const capytorioSelectionOverlayRef = useRef<{
    active: boolean;
    mode: 'copy' | 'cut' | 'deconstruct';
    shape: 'box' | 'lasso';
    points: Array<{ x: number; y: number }>;
  } | null>(null);
  capytorioSelectionOverlayRef.current = capytorioSelectionOverlay;
  const lastCapytorioMachineRef = useRef<string>('electric_mining_drill');
  const capytorioDrawerTabRef = useRef<CapytorioDrawerTab>('none');
  capytorioDrawerTabRef.current = capytorioDrawerTab;

  const activeDrawerPediaEntryIdRef = useRef<string | null>(null);
  const handleDrawerSelectedPediaEntryChange = useCallback((entryId: string | null) => {
    activeDrawerPediaEntryIdRef.current = entryId;
  }, []);

  const openCapytorioPedia = useCallback(
    (entryId: string = CAPYPEDIA_ABOUT_ENTRY_ID, contextInfo?: CapytorioTileInspection | null) => {
      const normalizedId =
        typeof entryId === 'string' && entryId.trim().length > 0
          ? entryId.trim()
          : CAPYPEDIA_ABOUT_ENTRY_ID;
      setCapytorioPediaEntryId(normalizedId);
      if (contextInfo !== undefined) {
        setCapytorioPediaContextInfo(contextInfo);
      } else {
        setCapytorioPediaContextInfo(null);
      }
      setCapytorioDrawerTab('none');
      setIsSettingsOpen(false);
      setIsInfographicExpanded(false);
      setIsPediaOpen(true);
    },
    []
  );

  const closeCapytorioPedia = useCallback(() => {
    setIsPediaOpen(false);
    setCapytorioPediaContextInfo(null);
  }, []);

  const [isMenuOpen, setIsMenuOpen] = useState<boolean>(
    () => initialWindowState?.isMenuOpen ?? false
  );
  const [isDockCollapsed, setIsDockCollapsed] = useState<boolean>(
    () => initialWindowState?.isDockCollapsed ?? false
  );
  const [isInfographicExpanded, setIsInfographicExpanded] = useState<boolean>(
    () => initialWindowState?.isInfographicExpanded ?? false
  );
  const isInfographicExpandedRef = useRef<boolean>(isInfographicExpanded);
  isInfographicExpandedRef.current = isInfographicExpanded;
  const [allFeaturesUnlocked, setAllFeaturesUnlocked] = useState<boolean>(() =>
    isSurfaceUrlHashRoute(readInitialLocationRoute())
  );
  const lastSyncedUrlHashRef = useRef<string>('');
  const lastUrlHashSyncAtRef = useRef<number>(0);

  const syncUrlHash = useCallback((force: boolean = false) => {
    const mgr = managerRef.current;
    if (!mgr || typeof window === 'undefined') return;
    if (mgr.isSimLabSandboxActive()) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!force && now - lastUrlHashSyncAtRef.current < 250) {
      return;
    }
    const currentRoute = mgr.getCurrentUrlHashRoute();
    const nextHash = formatUrlHashRoute(currentRoute);
    const unchanged =
      nextHash === lastSyncedUrlHashRef.current && window.location.hash === nextHash;
    if (unchanged && !force) {
      lastUrlHashSyncAtRef.current = now;
      return;
    }
    lastSyncedUrlHashRef.current = nextHash;
    lastUrlHashSyncAtRef.current = now;
    persistLocationRoute(currentRoute);
    try {
      const nextUrl = `${window.location.pathname}${window.location.search}${nextHash}`;
      window.history.replaceState(window.history.state, '', nextUrl);
    } catch {
      // Ignore history API restrictions in opaque-origin frames
    }
  }, []);

  const [isMuted, setIsMuted] = useState<boolean>(() => AudioService.getMuted());
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [activeTutorial, setActiveTutorial] = useState<ActiveTutorialState | null>(null);
  const [latchedTutorialGoals, setLatchedTutorialGoals] = useState<ReadonlySet<string>>(
    () => new Set<string>()
  );
  const [starterTutorialSnap, setStarterTutorialSnap] =
    useState<StarterTutorialSnapshot | null>(null);
  const [simLabSnap, setSimLabSnap] = useState<SimLabPlaybackSnapshot | null>(null);
  const [simLabInitialSuiteId, setSimLabInitialSuiteId] = useState<string | null>(null);

  const handleWatchSimLabTest = useCallback((suiteId: string, testIdOrSlug: string) => {
    const mgr = managerRef.current;
    if (!mgr) return;
    setIsPediaOpen(false);
    setAllFeaturesUnlocked(true);
    setActiveMode('capytorio');
    void mgr.launchCapytorioSimLabTest(suiteId, testIdOrSlug).catch((err) => {
      console.error('[SimLab] Failed to launch test:', err);
    });
  }, []);

  const handlePlaySimLabPlaylist = useCallback((suiteId: string) => {
    const mgr = managerRef.current;
    if (!mgr) return;
    setIsPediaOpen(false);
    setAllFeaturesUnlocked(true);
    setActiveMode('capytorio');
    void mgr.launchCapytorioSimLabPlaylist(suiteId).catch((err) => {
      console.error('[SimLab] Failed to launch playlist:', err);
    });
  }, []);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(
    () => initialWindowState?.isSettingsOpen ?? false
  );
  const isSettingsOpenRef = useRef<boolean>(isSettingsOpen);
  isSettingsOpenRef.current = isSettingsOpen;
  useEffect(() => {
    if ((isInfographicExpanded || isSettingsOpen) && managerRef.current) {
      setSnakeTelemetry(managerRef.current.getCapySnakeTelemetry());
    }
  }, [isInfographicExpanded, isSettingsOpen]);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTabId>(
    () => initialWindowState?.settingsTab ?? 'gameplay'
  );
  const openSettingsModal = useCallback((tab: SettingsTabId = 'gameplay') => {
    setSettingsInitialTab(tab);
    setIsSettingsOpen(true);
  }, []);
  const [isPrivacyOpen, setIsPrivacyOpen] = useState<boolean>(
    () => initialWindowState?.isPrivacyOpen ?? false
  );
  const [isTermsOpen, setIsTermsOpen] = useState<boolean>(
    () => initialWindowState?.isTermsOpen ?? false
  );
  const [isFeedbackOpen, setIsFeedbackOpen] = useState<boolean>(
    () => initialWindowState?.isFeedbackOpen ?? false
  );
  const [isBountiesOpen, setIsBountiesOpen] = useState<boolean>(
    () => initialWindowState?.isBountiesOpen ?? false
  );
  const [isJsonEditorOpen, setIsJsonEditorOpen] = useState<boolean>(
    () => initialWindowState?.isJsonEditorOpen ?? false
  );
  const [isFirstRunSetupOpen, setIsFirstRunSetupOpen] = useState<boolean>(() => {
    try {
      if (
        typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('open_setup') === '1'
      ) {
        return true;
      }
    } catch {
      // ignore
    }
    return initialWindowState?.isFirstRunSetupOpen ?? false;
  });
  const [firstRunTab, setFirstRunTab] = useState<'pilot' | 'vessel' | 'universe'>(
    () => initialWindowState?.firstRunTab ?? 'pilot'
  );
  const firstRunSetupOpenRef = useRef<boolean>(isFirstRunSetupOpen);
  firstRunSetupOpenRef.current = isFirstRunSetupOpen;
  const [proceduralConfig, setProceduralConfig] = useState<ProceduralGameConfig>(() =>
    loadSavedProceduralConfig()
  );
  const proceduralConfigRef = useRef<ProceduralGameConfig>(proceduralConfig);
  proceduralConfigRef.current = proceduralConfig;
  const [jsonDraftText, setJsonDraftText] = useState<string>(() =>
    JSON.stringify(loadSavedProceduralConfig(), null, 2)
  );
  const [jsonValidationError, setJsonValidationError] = useState<string | null>(null);
  const [jsonValidationWarnings, setJsonValidationWarnings] = useState<string[]>([]);
  const [jsonCopyLabel, setJsonCopyLabel] = useState<string>('Copy JSON');
  const [pwaStatus, setPwaStatus] = useState(() => ({
    installable: PwaService.isInstallable,
    standalone: PwaService.isStandalone,
    updateAvailable: PwaService.isUpdateAvailable,
  }));
  const [webglError, setWebglError] = useState<string | null>(null);
  const [placementGhost, setPlacementGhost] = useState<PlacementGhostStatus>({
    active: false,
    type: null,
    name: '',
    x: 0,
    z: 0,
    valid: false,
  });
  const [physicsTelemetry, setPhysicsTelemetry] = useState<PhysicsEngineTelemetry>({
    wasmInitialized: false,
    workerActive: false,
    transportMode: 'main_thread_wasm',
    rigidBodyCount: 12,
    staticColliderCount: 28,
    softBodyNodes: 12,
    fluidGridCells: 576,
    ccdEnabled: true,
    lastStepSubsteps: 1,
    stepDurationMs: 0.25,
    activeDistrict: 'sanctuary',
    worldX: 0,
    worldY: 0,
    worldZ: 4,
  });
  const [gpuTelemetry, setGpuTelemetry] = useState<GpuEngineTelemetry>({
    backendLabel: 'WebGL2 Hardware Accelerated GPU',
    gpuRenderer: 'WebGL2 GPU',
    isSoftwareGl: false,
    shadowCasterMode: 'sun',
    dayPhaseLabel: 'Daylight',
    timeOfDayHours: 9.5,
    contextLost: false,
    qualityPreset: 'high',
    postProcessingActive: true,
    visualFilterPreset: 'natural_pbr',
    visualFilterLabel: 'Natural PBR',
    toneMapping: 'agx',
    exposure: 1.12,
    textureFilter: 'trilinear_aniso',
    activeAnisotropy: 8,
    maxHardwareAnisotropy: 16,
    maxTextureSize: 4096,
    shadowQuality: 'pcf_soft',
    shadowMapSize: 2048,
    antiAliasing: 'msaa_fxaa',
    resolutionScale: 1.0,
    effectivePixelRatio: 1.0,
    msaaSamples: 0,
    bloomEnabled: true,
    ssaoEnabled: true,
    sharpenAmount: 0.26,
    drawCalls: 0,
    triangles: 0,
    texturesInVram: 0,
    geometriesInVram: 0,
    shaderPrograms: 0,
    registeredPbrTextures: 0,
    jsHeapUsedMB: null,
    jsHeapTotalMB: null,
    estimatedGeoVramMB: 0,
    estimatedTexVramMB: 0,
    estimatedRenderTargetVramMB: 0,
    estimatedTotalVramMB: 0,
    deviceMemoryGb: null,
    lowMemoryModeActive: false,
  });
  const [isPerfLogOpen, setIsPerfLogOpen] = useState<boolean>(
    () => initialWindowState?.isPerfLogOpen ?? false
  );
  const [isDebugReportOpen, setIsDebugReportOpen] = useState<boolean>(
    () => initialWindowState?.isDebugReportOpen ?? false
  );
  const [debugReportTitle, setDebugReportTitle] = useState<string>('');
  const [debugReportText, setDebugReportText] = useState<string>('');
  const [selectedSnippet, setSelectedSnippet] = useState<string>('');
  const [isReportCopied, setIsReportCopied] = useState<boolean>(false);
  const [isSaveJsonPasteOpen, setIsSaveJsonPasteOpen] = useState<boolean>(false);
  const [saveJsonDraft, setSaveJsonDraft] = useState<string>('');
  const [savePortabilityFeedback, setSavePortabilityFeedback] = useState<{
    tone: 'ok' | 'error';
    message: string;
  } | null>(null);
  const [perfLog, setPerfLog] = useState<PerformanceLogSnapshot>({
    liveFps: 60,
    avgFps: 60,
    minFps: 60,
    avgFrameMs: 16.7,
    p95FrameMs: 16.7,
    maxFrameMs: 16.7,
    droppedFramesCount: 0,
    alertCount: 0,
    activeAlert: false,
    lastAlertSummary: null,
    lock60FpsEnabled: true,
    fpsTarget: 60,
    maxFpsLimit: 60,
    autoOptimizerEnabled: true,
    activeGovernorTier: 0,
    disabledFeatures: [],
    entries: [],
  });

  const modalOpenRef = useRef<boolean>(false);
  modalOpenRef.current =
    isSettingsOpen ||
    isPediaOpen ||
    isJsonEditorOpen ||
    isDebugReportOpen ||
    isPrivacyOpen ||
    isTermsOpen ||
    isFeedbackOpen;
  const menuOpenRef = useRef<boolean>(false);
  menuOpenRef.current = isMenuOpen;
  const wasOverlayPausedRef = useRef<boolean>(false);
  const [luaCatalogInfo, setLuaCatalogInfo] = useState<CapytorioLuaCatalogInfo>({
    version: 0,
    hydrated: false,
    sourceMode: 'bundled',
    recipeCount: 0,
    allRecipeCount: 0,
    techCount: 0,
    allTechCount: 0,
    itemCount: 0,
    fluidCount: 0,
    entityCount: 0,
    planetCount: 0,
    qualityCount: 0,
    sausageDogCount: 0,
  });

  // Cosmic Genesis & Multi-Scale Universe State (starts directly in active Multiverse continuum unless skip_cosmic=1)
  const [cosmicStage, setCosmicStage] = useState<CosmicStage>('playing');
  const [selectedGalaxyIdx, setSelectedGalaxyIdx] = useState<number>(0);
  const [selectedStarIdx, setSelectedStarIdx] = useState<number>(0);
  const [selectedPlanetIdx, setSelectedPlanetIdx] = useState<number>(0);
  const [selectedLandingIdx, setSelectedLandingIdx] = useState<number>(0);
  const [selectedCapyHeroIdx, setSelectedCapyHeroIdx] = useState<number>(0);
  const [bigBangFlashOpacity, setBigBangFlashOpacity] = useState<number>(0);
  const [orbitTelemetry, setOrbitTelemetry] = useState<OrbitTelemetry | null>(null);
  const [selectedTimeScale, setSelectedTimeScale] = useState<OrbitTimeScaleId>('1_orbit_min');

  // Live Simulation Performance & Fractal Telemetry
  const [simStats, setSimStats] = useState<{
    activeStars: number;
    maxStars: number;
    totalGalaxies: number;
    fps: number;
  }>({
    activeStars: 36000,
    maxStars: 48000,
    totalGalaxies: 64,
    fps: 60,
  });

  const [cosmicSimInfo, setCosmicSimInfo] = useState<CosmicSimTelemetry>({
    epoch: 'inflation',
    epochLabel: 'Relativistic Inflation Fireball',
    cosmicAgeGyr: 0.0,
    gravityMultiplier: 1.0,
    fluidViscosity: 1.0,
    meanVelocityKmS: 1240,
    coalescencePercent: 0,
    activeHalos: 64,
    stellarColorMode: 'hr_blackbody',
    stellarColorModeLabel: 'H-R Blackbody (Mass & Age)',
    meanStellarMassSolar: 1.42,
    meanStellarAgeGyr: 4.6,
    meanTempKelvin: 6840,
    obStarPercent: 18,
    redGiantPercent: 14,
    totalSupernovae: 0,
    meanMetallicitySolar: 0.02,
    isFollowingTrackedStar: true,
    trackedStar: {
      starIndex: 0,
      catalogId: 'HD-00001-G1',
      hostGalaxyIndex: 0,
      hostGalaxyName: 'Andromeda Capy-Alpha',
      hostStarSystemIndex: 0,
      hostStarSystemName: 'Helios Yuzu-A',
      hostPlanetName: 'Terra Capybara',
      generation: 1,
      generationLabel: 'Gen 1 (Pop III Primordial)',
      evolutionaryStageLabel: 'Primordial Protostar',
      massSolar: 1.08,
      ageGyr: 0.1,
      tempKelvin: 5920,
      spectralClass: 'G2V',
      metallicityZ: 0.0001,
      supernovaAncestors: 0,
      hasProtoplanetaryDisk: false,
      elements: {
        hydrogenPct: 75.0,
        heliumPct: 25.0,
        carbonOxygenPct: 0.0,
        siliconMagnesiumPct: 0.0,
        ironHeavyPct: 0.0,
      },
      posX: 0,
      posY: 0,
      posZ: 0,
      velocityKmS: 420,
    },
  });

  const [isScaleAtlasOpen, setIsScaleAtlasOpen] = useState<boolean>(
    () => initialWindowState?.isScaleAtlasOpen ?? false
  );
  const [isStickerBookOpen, setIsStickerBookOpen] = useState<boolean>(
    () => initialWindowState?.isStickerBookOpen ?? false
  );
  const [isSpokenScaleCardsEnabled, setIsSpokenScaleCardsEnabled] = useState<boolean>(false);
  const discoveredSpecimensRef = useRef(stats.discoveredForestSpecimens ?? []);
  discoveredSpecimensRef.current = stats.discoveredForestSpecimens ?? [];
  const [isOpticsOpen, setIsOpticsOpen] = useState<boolean>(
    () => initialWindowState?.isOpticsOpen ?? false
  );
  const [liveZoomThumbnails, setLiveZoomThumbnails] = useState<
    Partial<Record<UniverseScaleBandId, string>>
  >({});

  // Restore saved Capypedia entry ID (kept as effect so capytorioPediaEntryId defaults cleanly),
  // saved manual tutorial step, and any saved Capytorio inspected tile once the engine is ready.
  const windowStateHydratedRef = useRef<boolean>(false);
  const pendingRestoredInspectTileRef = useRef<{ gx: number; gz: number } | null>(
    initialWindowState?.capytorioDrawerTab === 'inspect' &&
      initialWindowState.inspectedTileGx !== null &&
      initialWindowState.inspectedTileGz !== null
      ? { gx: initialWindowState.inspectedTileGx, gz: initialWindowState.inspectedTileGz }
      : null
  );

  useEffect(() => {
    const saved = initialWindowStateRef.current;
    if (!saved) {
      windowStateHydratedRef.current = true;
      return;
    }
    if (saved.pediaEntryId && saved.pediaEntryId !== CAPYPEDIA_ABOUT_ENTRY_ID) {
      setCapytorioPediaEntryId(saved.pediaEntryId);
    }
    if (saved.activeTutorialId) {
      const savedTutId = saved.activeTutorialId;
      const savedStep = saved.activeTutorialStepIndex;
      let cancelled = false;
      void import('../engine/TutorialCatalog')
        .then((mod) => {
          if (cancelled) return;
          const tut = mod.getTutorialById(savedTutId);
          if (!tut) return;
          setActiveTutorial({
            tutorialId: tut.id,
            stepIndex: mod.clampTutorialStepIndex(tut, savedStep),
          });
        })
        .catch(() => {
          // Ignore tutorial restore failure
        });
      windowStateHydratedRef.current = true;
      return () => {
        cancelled = true;
      };
    }
    windowStateHydratedRef.current = true;
  }, []);

  const pendingRestoredRemoteViewRef = useRef<boolean>(
    Boolean(initialWindowState?.isCapytorioRemoteViewOpen)
  );
  const [capytorioMapSearchOpen, setCapytorioMapSearchOpen] = useState<boolean>(
    () => initialWindowState?.isCapytorioMapSearchOpen ?? false
  );
  const [capytorioMapSearchPanelMode, setCapytorioMapSearchPanelMode] = useState<
    import('../capytorio/ui/CapytorioMapSearchPanel').CapytorioMapSearchPanelMode
  >(() => initialWindowState?.capytorioMapSearchMode ?? 'compact');
  const lastExpandedMapSearchModeRef = useRef<'full' | 'compact'>(
    initialWindowState?.capytorioMapSearchMode === 'full' ? 'full' : 'compact'
  );
  const [capytorioMapSearchQuery, setCapytorioMapSearchQuery] = useState<string>(
    () => initialWindowState?.capytorioMapSearchQuery ?? ''
  );
  const [capytorioMapSearchCategory, setCapytorioMapSearchCategory] = useState<
    'all' | 'resource' | 'building' | 'recipe'
  >(() => initialWindowState?.capytorioMapSearchCategory ?? 'all');
  const [capytorioMapSearchActiveResultId, setCapytorioMapSearchActiveResultId] = useState<
    string | null
  >(() => initialWindowState?.capytorioMapSearchActiveResultId ?? null);
  const [capytorioMapSearchSelectedGroupKey, setCapytorioMapSearchSelectedGroupKey] = useState<
    string | null
  >(() => initialWindowState?.capytorioMapSearchSelectedGroupKey ?? null);
  const [capytorioGraphsOpen, setCapytorioGraphsOpen] = useState<boolean>(
    () => initialWindowState?.isCapytorioGraphsOpen ?? false
  );
  const capytorioGraphsOpenRef = useRef<boolean>(capytorioGraphsOpen);
  capytorioGraphsOpenRef.current = capytorioGraphsOpen;

  // Re-inspect a persisted Capytorio tile & restore Remote View once the factory snapshot becomes available
  useEffect(() => {
    if (!hasCapytorioSnap || !managerRef.current) return;
    const pending = pendingRestoredInspectTileRef.current;
    if (pending) {
      pendingRestoredInspectTileRef.current = null;
      if (capytorioDrawerTabRef.current === 'inspect') {
        const restored = managerRef.current.inspectCapytorioTileAt(pending.gx, pending.gz);
        if (!restored) {
          setCapytorioDrawerTab('none');
        }
      }
    }
    if (pendingRestoredRemoteViewRef.current) {
      pendingRestoredRemoteViewRef.current = false;
      if (!managerRef.current.isCapytorioRemoteViewActive()) {
        managerRef.current.toggleCapytorioRemoteView();
      }
    }
  }, [hasCapytorioSnap]);

  const skipWindowStatePersistRef = useRef<boolean>(false);
  const flushWindowUiStateRef = useRef<() => void>(() => {});
  const lastPersistedUfoSigRef = useRef<string>('');
  const [inspectedTileCoords, setInspectedTileCoords] = useState<{
    gx: number | null;
    gz: number | null;
  }>({ gx: null, gz: null });
  const [isCapytorioRemoteViewOpen, setIsCapytorioRemoteViewOpen] = useState<boolean>(
    () => initialWindowState?.isCapytorioRemoteViewOpen ?? false
  );
  useEffect(() => {
    const sync = () => {
      const snap = capytorioUiStore.getSnapshot();
      const tile = snap?.inspectedTile ?? null;
      const gx = tile?.gx ?? null;
      const gz = tile?.gz ?? null;
      setInspectedTileCoords((prev) => (prev.gx === gx && prev.gz === gz ? prev : { gx, gz }));
      if (snap) {
        const remoteActive = Boolean(snap.remoteView?.active);
        setIsCapytorioRemoteViewOpen((prev) => (prev === remoteActive ? prev : remoteActive));
      }
    };
    sync();
    return capytorioUiStore.subscribe(sync);
  }, [capytorioUiStore]);
  const inspectedTileGx = inspectedTileCoords.gx;
  const inspectedTileGz = inspectedTileCoords.gz;

  const persistCurrentWindowUiState = useCallback(() => {
    if (skipWindowStatePersistRef.current) return;
    const search = typeof window !== 'undefined' ? window.location.search : '';
    if (shouldSkipPersistedWindowRestore(search)) return;
    const liveUfo = managerRef.current?.getPersistedUfoFlightState();
    const ufoSiteId =
      liveUfo?.ufoBoarded &&
      (liveUfo.ufoSiteId === 'capytorio' ||
        liveUfo.ufoSiteId === 'sanctuary' ||
        liveUfo.ufoSiteId === 'spore' ||
        liveUfo.ufoSiteId === 'runner' ||
        liveUfo.ufoSiteId === 'fallguys')
        ? liveUfo.ufoSiteId
        : null;
    persistGameWindowState({
      version: 1,
      updatedAtMs: Date.now(),
      isTopBarVisible,
      isPediaOpen,
      pediaEntryId: capytorioPediaEntryId,
      pediaCategory: capytorioPediaCategory,
      isSettingsOpen,
      settingsTab: settingsInitialTab,
      capytorioDrawerTab,
      capytorioCraftGroup,
      selectedCraftRecipeId,
      inspectedTileGx: capytorioDrawerTab === 'inspect' ? inspectedTileGx : null,
      inspectedTileGz: capytorioDrawerTab === 'inspect' ? inspectedTileGz : null,
      isCapytorioMapSearchOpen: capytorioMapSearchOpen,
      capytorioMapSearchMode: capytorioMapSearchPanelMode,
      capytorioMapSearchQuery,
      capytorioMapSearchCategory,
      capytorioMapSearchActiveResultId,
      capytorioMapSearchSelectedGroupKey,
      isCapytorioRemoteViewOpen,
      isCapytorioGraphsOpen: capytorioGraphsOpen,
      ufoBoarded: Boolean(liveUfo?.ufoBoarded && ufoSiteId !== null),
      ufoSiteId,
      ufoAirPosX: liveUfo?.ufoBoarded ? (liveUfo.ufoAirPosX ?? null) : null,
      ufoAirPosY: liveUfo?.ufoBoarded ? (liveUfo.ufoAirPosY ?? null) : null,
      ufoAirPosZ: liveUfo?.ufoBoarded ? (liveUfo.ufoAirPosZ ?? null) : null,
      ufoAirYaw: liveUfo?.ufoBoarded ? (liveUfo.ufoAirYaw ?? null) : null,
      isMenuOpen,
      dockTab: activeTab,
      isDockCollapsed,
      isScaleAtlasOpen,
      isStickerBookOpen,
      isOpticsOpen,
      isInfographicExpanded,
      isBountiesOpen,
      isFirstRunSetupOpen,
      firstRunTab,
      activeTutorialId: activeTutorial?.tutorialId ?? null,
      activeTutorialStepIndex: activeTutorial?.stepIndex ?? 0,
      isPrivacyOpen,
      isTermsOpen,
      isFeedbackOpen,
      isJsonEditorOpen,
      isPerfLogOpen,
      isDebugReportOpen,
    });
  }, [
    isTopBarVisible,
    isPediaOpen,
    capytorioPediaEntryId,
    capytorioPediaCategory,
    isSettingsOpen,
    settingsInitialTab,
    capytorioDrawerTab,
    capytorioCraftGroup,
    selectedCraftRecipeId,
    inspectedTileGx,
    inspectedTileGz,
    capytorioMapSearchOpen,
    capytorioMapSearchPanelMode,
    capytorioMapSearchQuery,
    capytorioMapSearchCategory,
    capytorioMapSearchActiveResultId,
    capytorioMapSearchSelectedGroupKey,
    isCapytorioRemoteViewOpen,
    capytorioGraphsOpen,
    isMenuOpen,
    activeTab,
    isDockCollapsed,
    isScaleAtlasOpen,
    isStickerBookOpen,
    isOpticsOpen,
    isInfographicExpanded,
    isBountiesOpen,
    isFirstRunSetupOpen,
    firstRunTab,
    activeTutorial,
    isPrivacyOpen,
    isTermsOpen,
    isFeedbackOpen,
    isJsonEditorOpen,
    isPerfLogOpen,
    isDebugReportOpen,
  ]);
  flushWindowUiStateRef.current = persistCurrentWindowUiState;

  useEffect(() => {
    if (!windowStateHydratedRef.current) return;
    persistCurrentWindowUiState();
  }, [persistCurrentWindowUiState]);

  const [universeScale, setUniverseScale] = useState<UniverseScaleTelemetry>(() => {
    const hashRoute = readInitialLocationRoute();
    let skipCosmicInit = isSurfaceUrlHashRoute(hashRoute);
    try {
      if (
        typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('skip_cosmic') === '1'
      ) {
        skipCosmicInit = true;
      }
    } catch {
      // ignore URL parsing issues
    }
    const initialLog =
      hashRoute?.kind === 'zoom' ? hashRoute.logMeters : MAX_UNIVERSE_LOG_METERS;
    const resolvedBand = resolveUniverseBandForLogMeters(initialLog);
    const band = UNIVERSE_SCALE_BANDS[resolvedBand.bandIndex] ?? UNIVERSE_SCALE_BANDS[0];
    const sign = initialLog >= 0 ? '+' : '';
    return {
    active: !skipCosmicInit,
    logScaleMeters: initialLog,
    targetLogScaleMeters: initialLog,
    scaleFormatted: formatPhysicalScaleMeters(initialLog),
    scientificLabel: `10^${sign}${initialLog.toFixed(1)} m`,
    bandId: band.id,
    bandIndex: resolvedBand.bandIndex,
    totalBands: UNIVERSE_SCALE_BANDS.length,
    bandTitle: band.title,
    bandSubtitle: band.subtitle,
    domain: band.domain,
    quantumFocus: 'auto',
    autoZoomDir: 0,
    realityScaleGamma: 1.0,
    showObjectMarkers: false,
    markers: [],
    cosmicAgeGyr: 0.0,
    cruiseVelocityLogPerSec: 0,
    vesselMode: 'chase_pod',
    flightTrajectory: 'spiral',
    fineStructureInverse: CODATA_FINE_STRUCTURE_INVERSE,
    fineStructureAlpha: 1 / CODATA_FINE_STRUCTURE_INVERSE,
    galaxyMorphology: 'spiral',
    forestSpecimenId: 'leaf',
    forestSpecimenLabel: 'Leaf',
    };
  });

  // Mobile Touch Virtual Joystick visual state
  const [touchVisual, setTouchVisual] = useState<TouchDragVisualState>({
    active: false,
    originX: 0,
    originY: 0,
    currentX: 0,
    currentY: 0,
  });

  const mobileZoomHoldTimerRef = useRef<number | null>(null);
  const mobileZoomContinuousActiveRef = useRef<boolean>(false);
  const suppressNextZoomClickRef = useRef<boolean>(false);
  const stopMobileZoomHold = useCallback(() => {
    if (mobileZoomHoldTimerRef.current !== null) {
      window.clearTimeout(mobileZoomHoldTimerRef.current);
      mobileZoomHoldTimerRef.current = null;
    }
    if (mobileZoomContinuousActiveRef.current) {
      mobileZoomContinuousActiveRef.current = false;
      suppressNextZoomClickRef.current = true;
      managerRef.current?.setContinuousZoomHold(0);
    }
  }, []);
  const stepMobileZoom = (delta: number) => {
    if (suppressNextZoomClickRef.current) {
      suppressNextZoomClickRef.current = false;
      return;
    }
    const mgr = managerRef.current;
    if (!mgr) return;
    mgr.adjustZoom(delta);
    setUniverseScale(mgr.getUniverseScaleTelemetry());
  };
  const startMobileZoomHold = (
    delta: number,
    e?: React.PointerEvent<HTMLButtonElement>
  ) => {
    stopMobileZoomHold();
    suppressNextZoomClickRef.current = false;
    if (e) {
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {
        // Ignore capture failure for synthetic events
      }
    }
    const holdDir: -1 | 1 = delta >= 0 ? 1 : -1;
    mobileZoomHoldTimerRef.current = window.setTimeout(() => {
      mobileZoomHoldTimerRef.current = null;
      mobileZoomContinuousActiveRef.current = true;
      managerRef.current?.setContinuousZoomHold(holdDir);
    }, 140);
  };
  useEffect(() => {
    window.addEventListener('blur', stopMobileZoomHold);
    return () => {
      window.removeEventListener('blur', stopMobileZoomHold);
      stopMobileZoomHold();
    };
  }, [stopMobileZoomHold]);

  const releaseCanvasPointerCapture = useCallback(() => {
    const pid = activePointerCaptureIdRef.current;
    activePointerCaptureIdRef.current = null;
    if (pid === null) return;
    const el = mountRef.current;
    if (el && typeof el.releasePointerCapture === 'function') {
      try {
        if (!el.hasPointerCapture || el.hasPointerCapture(pid)) {
          el.releasePointerCapture(pid);
        }
      } catch {
        // Ignore pointer capture release errors
      }
    }
  }, []);

  const [isOrgansMenuOpen, setIsOrgansMenuOpen] = useState<boolean>(false);
  const [isOrgansMenuPinned, setIsOrgansMenuPinned] = useState<boolean>(false);
  const [isAnatomyExplorerActive, setIsAnatomyExplorerActive] = useState<boolean>(false);
  const [isAnatomyCutawayVisible, setIsAnatomyCutawayVisible] = useState<boolean>(false);
  const [selectedAnatomySubsystem, setSelectedAnatomySubsystem] =
    useState<AnatomySubsystemId>('overview');
  const [anatomyDragTool, setAnatomyDragTool] = useState<AnatomyDragTool>('orbit');
  const isOrgansMenuOpenRef = useRef<boolean>(false);
  isOrgansMenuOpenRef.current = isOrgansMenuOpen;
  const isOrgansMenuPinnedRef = useRef<boolean>(false);
  isOrgansMenuPinnedRef.current = isOrgansMenuPinned;
  const isAnatomyCutawayVisibleRef = useRef<boolean>(false);
  isAnatomyCutawayVisibleRef.current = isAnatomyCutawayVisible;
  const organsDropdownCollapsedRef = useRef<boolean>(false);
  const selectedAnatomySubsystemRef = useRef<AnatomySubsystemId>('overview');
  selectedAnatomySubsystemRef.current = selectedAnatomySubsystem;
  const anatomyDragToolRef = useRef<AnatomyDragTool>('orbit');
  anatomyDragToolRef.current = anatomyDragTool;
  const anatomyDragModeRef = useRef<'none' | 'orbit' | 'pan'>('none');

  // Tapping the organ name opens a quick-pick list that automatically closes after selection
  const handleToggleOrgansDropdownByName = useCallback(() => {
    if (isOrgansMenuOpenRef.current) {
      organsDropdownCollapsedRef.current = true;
      setIsOrgansMenuPinned(false);
      setIsOrgansMenuOpen(false);
      AudioService.playUiClick('back');
    } else {
      organsDropdownCollapsedRef.current = false;
      setIsOrgansMenuPinned(false);
      setIsOrgansMenuOpen(true);
      AudioService.playUiClick('tap');
    }
  }, []);

  // Tapping the down expand chevron pins the list open across selections until collapsed
  const handleToggleOrgansDropdownPinnedExpand = useCallback(() => {
    if (isOrgansMenuOpenRef.current) {
      organsDropdownCollapsedRef.current = true;
      setIsOrgansMenuPinned(false);
      setIsOrgansMenuOpen(false);
      AudioService.playUiClick('back');
    } else {
      organsDropdownCollapsedRef.current = false;
      setIsOrgansMenuPinned(true);
      setIsOrgansMenuOpen(true);
      AudioService.playUiClick('tap');
    }
  }, []);

  const handleOpenOrToggleOrgansMenu = useCallback(() => {
    if (isOrgansMenuOpenRef.current) {
      organsDropdownCollapsedRef.current = true;
      setIsOrgansMenuPinned(false);
      setIsOrgansMenuOpen(false);
      AudioService.playUiClick('back');
      return;
    }
    const mgr = managerRef.current;
    if (!mgr) return;
    organsDropdownCollapsedRef.current = false;
    setIsTopBarVisible(false);
    setIsMenuOpen(false);
    setIsScaleAtlasOpen(false);
    setIsOpticsOpen(false);
    setIsInfographicExpanded(false);
    setIsPerfLogOpen(false);
    setCapytorioDrawerTab('none');
    if (!mgr.isAnatomyExplorerActive()) {
      const focused = mgr.focusAnatomySubsystem(selectedAnatomySubsystemRef.current);
      if (!focused) return;
    }
    setIsOrgansMenuPinned(false);
    setIsOrgansMenuOpen(true);
    AudioService.playUiClick('tap');
  }, []);

  const handleSelectAnatomySubsystem = useCallback((id: AnatomySubsystemId) => {
    setSelectedAnatomySubsystem(id);
    managerRef.current?.focusAnatomySubsystem(id);
    if (!isOrgansMenuPinnedRef.current) {
      organsDropdownCollapsedRef.current = true;
      setIsOrgansMenuOpen(false);
    }
    AudioService.playUiClick('select');
  }, []);

  const handleResetAnatomyView = useCallback(() => {
    setSelectedAnatomySubsystem('overview');
    managerRef.current?.focusAnatomySubsystem('overview');
    if (!isOrgansMenuPinnedRef.current) {
      organsDropdownCollapsedRef.current = true;
      setIsOrgansMenuOpen(false);
    }
    AudioService.playUiClick('tap');
  }, []);

  const handleExitAnatomyExplorer = useCallback(() => {
    organsDropdownCollapsedRef.current = false;
    setIsOrgansMenuPinned(false);
    setIsOrgansMenuOpen(false);
    setIsAnatomyExplorerActive(false);
    isAnatomyCutawayVisibleRef.current = false;
    setIsAnatomyCutawayVisible(false);
    setSelectedAnatomySubsystem('overview');
    anatomyDragModeRef.current = 'none';
    pointerGestureRef.current.pointerId = null;
    pointerGestureRef.current.pinchDist = null;
    pointerGestureRef.current.pinchMidX = null;
    pointerGestureRef.current.pinchMidY = null;
    releaseCanvasPointerCapture();
    setTouchVisual((prev) => (prev.active ? { ...prev, active: false } : prev));
    managerRef.current?.exitAnatomyExplorer(true);
    AudioService.playUiClick('back');
  }, [releaseCanvasPointerCapture]);

  const handleOpenOrToggleOrgansMenuRef = useRef(handleOpenOrToggleOrgansMenu);
  handleOpenOrToggleOrgansMenuRef.current = handleOpenOrToggleOrgansMenu;
  const handleExitAnatomyExplorerRef = useRef(handleExitAnatomyExplorer);
  handleExitAnatomyExplorerRef.current = handleExitAnatomyExplorer;

  const pointerGestureRef = useRef<{
    pointerId: number | null;
    pointerType: 'mouse' | 'touch' | 'pen';
    button: number;
    originX: number;
    originY: number;
    lastX: number;
    lastY: number;
    startTime: number;
    maxDist: number;
    pinchDist: number | null;
    pinchMidX: number | null;
    pinchMidY: number | null;
  }>({
    pointerId: null,
    pointerType: 'mouse',
    button: 0,
    originX: 0,
    originY: 0,
    lastX: 0,
    lastY: 0,
    startTime: 0,
    maxDist: 0,
    pinchDist: null,
    pinchMidX: null,
    pinchMidY: null,
  });

  const altTapCandidateRef = useRef<boolean>(false);

  const capytorioDragRef = useRef<{
    active: boolean;
    mode:
      | 'place'
      | 'linear_build_drag'
      | 'tile_paint_drag'
      | 'smart_belt'
      | 'reorient_belt'
      | 'belt_route'
      | 'demolish'
      | 'select_box'
      | 'select_lasso'
      | 'position_blueprint'
      | 'paste_tap_or_move'
      | 'stamp_blueprint'
      | 'clipboard_move'
      | 'open_pedia'
      | 'copy_settings'
      | 'paste_settings'
      | 'none';
    clipMode: 'copy' | 'cut' | 'deconstruct';
    placedAny: boolean;
    batchStarted: boolean;
    prevGx: number | null;
    prevGz: number | null;
    placedCount: number;
    reorientedCount: number;
    originNdcX: number;
    originNdcY: number;
    currentNdcX: number;
    currentNdcY: number;
    startGx: number;
    startGz: number;
    startFGx: number;
    startFGz: number;
    lastGx: number;
    lastGz: number;
    lastFGx: number;
    lastFGz: number;
    lastPreviewGx: number | null;
    lastPreviewGz: number | null;
    worldMoved: boolean;
    lassoGridPoints: Array<{ gx: number; gz: number }>;
    lassoScreenPoints: Array<{ x: number; y: number }>;
  }>({
    active: false,
    mode: 'none',
    clipMode: 'copy',
    placedAny: false,
    batchStarted: false,
    prevGx: null,
    prevGz: null,
    placedCount: 0,
    reorientedCount: 0,
    originNdcX: 0,
    originNdcY: 0,
    currentNdcX: 0,
    currentNdcY: 0,
    startGx: 0,
    startGz: 0,
    startFGx: 0,
    startFGz: 0,
    lastGx: 0,
    lastGz: 0,
    lastFGx: 0,
    lastFGz: 0,
    lastPreviewGx: null,
    lastPreviewGz: null,
    worldMoved: false,
    lassoGridPoints: [],
    lassoScreenPoints: [],
  });

  const selectionOverlayXYScratchRef = useRef<Float32Array>(new Float32Array(256 * 2));

  const syncActiveCapytorioSelectionDrag = useCallback(
    (manager: PlayStyleManager, distOverride?: number) => {
      const cDrag = capytorioDragRef.current;
      if (!cDrag.active || (cDrag.mode !== 'select_box' && cDrag.mode !== 'select_lasso')) {
        return;
      }
      const hit = manager.raycastCapytorioGridFloat(cDrag.currentNdcX, cDrag.currentNdcY);
      if (hit) {
        cDrag.lastGx = hit.gx;
        cDrag.lastGz = hit.gz;
        cDrag.lastFGx = hit.fGx;
        cDrag.lastFGz = hit.fGz;
        if (
          hit.gx !== cDrag.startGx ||
          hit.gz !== cDrag.startGz ||
          Math.hypot(hit.fGx - cDrag.startFGx, hit.fGz - cDrag.startFGz) >= 0.35
        ) {
          cDrag.worldMoved = true;
        }
      }
      const dist = distOverride ?? pointerGestureRef.current.maxDist;
      if (dist < 8 && !cDrag.worldMoved) {
        return;
      }
      const mountEl = mountRef.current;
      if (!mountEl) return;
      const rect = mountEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const neededPoints =
        cDrag.mode === 'select_box' ? 12 : cDrag.lassoGridPoints.length * 2 + 8;
      if (selectionOverlayXYScratchRef.current.length < neededPoints * 2) {
        selectionOverlayXYScratchRef.current = new Float32Array(
          Math.max(neededPoints * 2, selectionOverlayXYScratchRef.current.length * 2)
        );
      }
      const outXY = selectionOverlayXYScratchRef.current;

      let projectedCount = 0;
      if (cDrag.mode === 'select_box') {
        if (cDrag.lastGx !== cDrag.lastPreviewGx || cDrag.lastGz !== cDrag.lastPreviewGz) {
          cDrag.lastPreviewGx = cDrag.lastGx;
          cDrag.lastPreviewGz = cDrag.lastGz;
          manager.previewCapytorioSelectionBox(
            cDrag.startGx,
            cDrag.startGz,
            cDrag.lastGx,
            cDrag.lastGz
          );
        }
        projectedCount = manager.projectCapytorioSelectionBoxToViewportInto(
          cDrag.startFGx,
          cDrag.startFGz,
          cDrag.lastFGx,
          cDrag.lastFGz,
          rect,
          outXY
        );
      } else {
        if (hit) {
          const prevGrid = cDrag.lassoGridPoints[cDrag.lassoGridPoints.length - 1];
          if (!prevGrid || Math.hypot(hit.fGx - prevGrid.gx, hit.fGz - prevGrid.gz) >= 0.35) {
            cDrag.lassoGridPoints.push({ gx: hit.fGx, gz: hit.fGz });
            manager.previewCapytorioSelectionLasso(cDrag.lassoGridPoints);
          }
        }
        projectedCount = manager.projectCapytorioSelectionLassoToViewportInto(
          cDrag.lassoGridPoints,
          rect,
          outXY
        );
      }

      const prevOverlay = capytorioSelectionOverlayRef.current;
      if (projectedCount < 2) {
        if (prevOverlay?.active) {
          capytorioSelectionOverlayRef.current = null;
          setCapytorioSelectionOverlay(null);
        }
        return;
      }

      const nextShape: 'box' | 'lasso' = cDrag.mode === 'select_box' ? 'box' : 'lasso';
      let changed =
        !prevOverlay ||
        !prevOverlay.active ||
        prevOverlay.mode !== cDrag.clipMode ||
        prevOverlay.shape !== nextShape ||
        prevOverlay.points.length !== projectedCount;
      if (!changed && prevOverlay) {
        for (let i = 0; i < projectedCount; i++) {
          if (
            Math.abs(prevOverlay.points[i].x - outXY[i * 2]) > 0.35 ||
            Math.abs(prevOverlay.points[i].y - outXY[i * 2 + 1]) > 0.35
          ) {
            changed = true;
            break;
          }
        }
      }
      if (changed) {
        const nextPoints: Array<{ x: number; y: number }> = new Array(projectedCount);
        for (let i = 0; i < projectedCount; i++) {
          nextPoints[i] = { x: outXY[i * 2], y: outXY[i * 2 + 1] };
        }
        const nextOverlay = {
          active: true,
          mode: cDrag.clipMode,
          shape: nextShape,
          points: nextPoints,
        };
        capytorioSelectionOverlayRef.current = nextOverlay;
        setCapytorioSelectionOverlay(nextOverlay);
      }
    },
    []
  );
  const syncActiveCapytorioSelectionDragRef = useRef(syncActiveCapytorioSelectionDrag);
  syncActiveCapytorioSelectionDragRef.current = syncActiveCapytorioSelectionDrag;

  const [telemetryStore] = useState(() => createLiveTelemetryStore());
  const handleTriggerGroundPound = useCallback(() => {
    managerRef.current?.triggerGroundPound();
  }, []);
  const handleTriggerDash = useCallback(() => {
    managerRef.current?.triggerDash();
  }, []);
  const handleEnterOrbitFromUfo = useCallback(() => {
    managerRef.current?.enterOrbitFromAirFlight();
  }, []);
  const handleFlyUfoHome = useCallback(() => {
    managerRef.current?.flyAirFlightUfoHome();
  }, []);
  const handleHomeHoldStart = useCallback(() => {
    managerRef.current?.setCapytorioHomeFastDive(true);
  }, []);
  const handleHomeHoldEnd = useCallback(() => {
    managerRef.current?.setCapytorioHomeFastDive(false);
  }, []);

  const [snakeTelemetry, setSnakeTelemetry] = useState<CapySnakeTelemetry>({
    bodySegments: 1,
    bestSegments: 1,
    lengthMeters: 1.65,
    orangesCollected: 0,
    fruitsCarried: 1,
    mouthMaxRadiusCm: 40,
    groundRollingFruits: 0,
    pondFruits: 0,
    pondOverflowing: false,
    pondMessPercent: 0,
    headOrangeName: 'Tangerine',
    headOrangeCss: '#ff7a00',
    headOrangeHex: 0xff7a00,
    fps: 60,
    lodTier: 3,
    lodLabel: 'Ultra Bristle LOD',
    trianglesPerCapy: 6480,
    autoLodEnabled: true,
    timeOfDayHours: 9.5,
    dayPhaseLabel: 'Daylight',
    weather: 'clear',
    weatherLabel: 'Clear Skies',
    groundedFeet: 6,
    totalFeet: 6,
    isWalkingBackward: false,
    isStuckNoFooting: false,
    occludedObjectsFaded: 0,
  });

  const [statusBanner, setStatusBanner] = useState<string>(
    'Drag to navigate · Tap to jump · Open Menu for sector transit'
  );
  const [toastText, setToastText] = useState<string | null>(null);

  const isMountedRef = useRef<boolean>(true);
  const toastTimerRef = useRef<number | null>(null);
  const cachedCanvasRectRef = useRef<{ left: number; top: number; width: number; height: number } | null>(null);
  const clearHeldInputsRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    const invalidateCanvasRect = () => {
      cachedCanvasRectRef.current = null;
    };
    window.addEventListener('resize', invalidateCanvasRect, { passive: true });
    window.addEventListener('scroll', invalidateCanvasRect, { passive: true });
    return () => {
      isMountedRef.current = false;
      window.removeEventListener('resize', invalidateCanvasRect);
      window.removeEventListener('scroll', invalidateCanvasRect);
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastText(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      if (!isMountedRef.current) return;
      setToastText((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  const setGamePaused = useCallback((paused: boolean) => {
    const controller = pauseControllerRef.current;
    const nowMs = performance.now();
    const changed = paused ? controller.pause(nowMs) : controller.resume(nowMs).resumed;
    if (!changed && isGamePausedRef.current === paused) return;

    isGamePausedRef.current = paused;
    setIsGamePaused(paused);

    const mgr = managerRef.current;
    const isCapytorioActive = mgr?.getActiveTopLevelGame() === 'capytorio';

    if (paused) {
      if (isCapytorioActive) {
        mgr?.setCapytorioSimulationPaused(true);
        syncBackgroundSuspensionRef.current?.();
      } else {
        mgr?.setCapytorioSimulationPaused(false);
        clearHeldInputsRef.current?.();
        if (isFreeMouselookRef.current) {
          isFreeMouselookRef.current = false;
          setIsFreeMouselook(false);
          mgr?.setMouselookLocked(false);
          if (typeof document !== 'undefined' && document.pointerLockElement === mountRef.current) {
            try {
              document.exitPointerLock?.();
            } catch {
              // Ignore pointer lock exit errors
            }
          }
        }
        suspendAnimLoopRef.current?.();
        mgr?.setPaused(true);
      }
    } else {
      mgr?.setCapytorioSimulationPaused(false);
      if (syncBackgroundSuspensionRef.current) {
        syncBackgroundSuspensionRef.current();
      } else {
        mgr?.setPaused(false);
        resumeAnimLoopRef.current?.();
      }
    }
  }, []);

  const toggleGamePause = useCallback(() => {
    setGamePaused(!isGamePausedRef.current);
  }, [setGamePaused]);

  type MemoizedCapytorioHudActions = Pick<
    CapytorioHudProps,
    | 'onToggleTopBar'
    | 'onOpenSettings'
    | 'onSelectTool'
    | 'onMineTileAt'
    | 'onInspectTileAt'
    | 'onClearInspection'
    | 'onDemolishMachineAt'
    | 'onMoveMachineAt'
    | 'onRotateDir'
    | 'onFlipDir'
    | 'onFlipBlueprintH'
    | 'onFlipBlueprintV'
    | 'onActivateLastBlueprint'
    | 'onSelectBlueprint'
    | 'onApplyBlueprintParameters'
    | 'onDeleteBlueprint'
    | 'onClearBlueprintLibrary'
    | 'onBuildSampleStarterMall'
    | 'onImportFactorioString'
    | 'onExportBlueprintString'
    | 'onExportFactoryString'
    | 'onExportBlueprintBookString'
    | 'onSetClipboardMode'
    | 'onSetDeconstructFilters'
    | 'onApplyUpgradePlanner'
    | 'onClearClipboard'
    | 'onPlaceBlueprint'
    | 'onUndoCut'
    | 'onUndoAction'
    | 'onRedoAction'
    | 'onCollectAllOutputs'
    | 'onFeedScience'
    | 'onLaunchRocket'
    | 'onCraftRecipe'
    | 'onCancelCraftQueueItem'
    | 'onSelectTech'
    | 'onEnqueueTech'
    | 'onRemoveQueuedTech'
    | 'onFuelGenerator'
    | 'onInsertInputs'
    | 'onTakeOutputs'
    | 'onTakeLandingPadItems'
    | 'onDepositLandingPadItems'
    | 'onTakeKennelItems'
    | 'onDepositKennelItems'
    | 'onRotateMachineAt'
    | 'onFlipMachineAt'
    | 'onSelectAssemblerRecipe'
    | 'onToggleAltMode'
    | 'onCopyEntitySettings'
    | 'onPasteEntitySettings'
    | 'onSetSplitterConfig'
    | 'onSetInserterConfig'
    | 'onSetChestSlotLimit'
    | 'onDepositChestItem'
    | 'onWithdrawChestItem'
    | 'onFlushFluidAt'
    | 'onSetPumpFilterAt'
    | 'onInstallModule'
    | 'onRemoveModule'
    | 'onRepairMachine'
    | 'onApplyMapGen'
    | 'onToggleRailElevatedLayer'
    | 'onConfirmRailGhost'
    | 'onRotateRailGhost'
    | 'onCancelRailPlanner'
    | 'onSetBeltPlannerMode'
    | 'onSetBeltNetworkScope'
    | 'onSetBeltNetworkFilterItem'
    | 'onSetBeltPlannerOptions'
    | 'onSuggestOptimalBelts'
    | 'onStartBeltReroute'
    | 'onResetBeltPlannerStart'
    | 'onTraceMachineBelts'
    | 'onUpgradeBeltNetworkTier'
    | 'onScanBeltCleanupScreen'
    | 'onScanBeltCleanupSurface'
    | 'onCycleBeltPlannerElbow'
    | 'onSwapBeltPlannerEndpoints'
    | 'onConfirmBeltPlanner'
    | 'onCancelBeltPlanner'
    | 'onSetTrainMode'
    | 'onSetTrainGroup'
    | 'onApplyTrainQuickPreset'
    | 'onUpdateTrainSchedule'
    | 'onAddTrainInterrupt'
    | 'onRemoveTrainInterrupt'
    | 'onRenameTrainStop'
    | 'onSetTrainStopLimit'
    | 'onUpdateTrainStopConfig'
    | 'onAddTemporaryRailStop'
    | 'onSetGoHerePickTrainId'
    | 'onCancelRollingStockUpgrade'
    | 'onSetCargoWagonSlotLimit'
    | 'onEmbarkTrain'
    | 'onDisembarkTrain'
    | 'onCoupleTrain'
    | 'onDecoupleTrain'
    | 'onRefuelTrain'
    | 'onSetTrainSteerBias'
    | 'onEmbarkVehicle'
    | 'onDisembarkVehicle'
    | 'onEquipArmor'
    | 'onInstallEquipmentModule'
    | 'onRemoveEquipmentModule'
    | 'onTriggerDischargeDefense'
    | 'onSetVehicleAutoFire'
    | 'onSetVehicleSelectedWeapon'
    | 'onFireVehicleManual'
    | 'onSetVehicleFireHeld'
    | 'onClearCapytronWaypoints'
    | 'onAddVehicleEquipment'
    | 'onRemoveVehicleEquipment'
    | 'onBoopShooNearestDog'
    | 'onExecuteBioAction'
    | 'onSelectHeroWeaponSlot'
    | 'onFireHeroWeaponOrBoop'
  >;

  const handleToggleClipboardMoveMode = useCallback(() => {
    const next = !capytorioClipboardMoveModeRef.current;
    capytorioClipboardMoveModeRef.current = next;
    setCapytorioClipboardMoveMode(next);
    if (next) {
      managerRef.current?.unlockCapytorioBlueprintAnchor();
      showToast('Move mode — drag anywhere or use WASD to move while keeping blueprint');
    }
  }, [showToast]);

  const handleToggleCapytorioTouchBuildDrag = useCallback(() => {
    const next = !capytorioTouchBuildDragRef.current;
    capytorioTouchBuildDragRef.current = next;
    setCapytorioTouchBuildDrag(next);
    showToast(
      next
        ? 'Build Drag ON — drag finger to place building rows or paint tiles'
        : 'Build Drag OFF — drag finger to walk Capybara'
    );
  }, [showToast]);

  const handleToggleCapytorioPasteConfigMode = useCallback(() => {
    const next = !capytorioPasteConfigModeRef.current;
    capytorioPasteConfigModeRef.current = next;
    setCapytorioPasteConfigMode(next);
    showToast(
      next
        ? 'Paste Config ON — tap matching buildings to paste copied settings'
        : 'Paste Config OFF'
    );
  }, [showToast]);

  const handleSetCapytorioInspectorCamOffsetZ = useCallback((offsetMeters: number) => {
    managerRef.current?.setCapytorioInspectorCamOffsetZ(offsetMeters);
  }, []);

  const handleFlyToPlanet = useCallback(
    (planetId: CapytorioPlanetId, autoLand?: boolean) => {
      setCapytorioDrawerTab('none');
      managerRef.current?.flyToCapytorioPlanet(planetId, { autoLand });
    },
    []
  );

  const handleToggleRemoteView = useCallback(() => {
    const active = managerRef.current?.toggleCapytorioRemoteView();
    showToast(
      active ? 'Remote View Active · Press M or Esc to return' : 'Returned to Capybara'
    );
  }, [showToast]);

  const handleOpenRemoteViewSurface = useCallback(
    (surfaceId: string) => {
      const res = managerRef.current?.openCapytorioRemoteViewSurface(surfaceId);
      if (res && !res.ok && res.reason) {
        showToast(res.reason);
      }
    },
    [showToast]
  );

  const handleExitRemoteView = useCallback(() => {
    managerRef.current?.exitCapytorioRemoteView();
    showToast('Returned to Capybara');
  }, [showToast]);

  const handleMapSearchPanelModeChange = useCallback(
    (mode: import('../capytorio/ui/CapytorioMapSearchPanel').CapytorioMapSearchPanelMode) => {
      if (mode !== 'minimized') {
        lastExpandedMapSearchModeRef.current = mode;
      }
      setCapytorioMapSearchPanelMode(mode);
    },
    []
  );

  const handleMapSearchStateChange = useCallback(
    (next: {
      query: string;
      category: 'all' | 'resource' | 'building' | 'recipe';
      activeResultId: string | null;
      selectedGroupKey: string | null;
    }) => {
      setCapytorioMapSearchQuery((prev) => (prev === next.query ? prev : next.query));
      setCapytorioMapSearchCategory((prev) => (prev === next.category ? prev : next.category));
      setCapytorioMapSearchActiveResultId((prev) =>
        prev === next.activeResultId ? prev : next.activeResultId
      );
      setCapytorioMapSearchSelectedGroupKey((prev) =>
        prev === next.selectedGroupKey ? prev : next.selectedGroupKey
      );
    },
    []
  );

  const handleToggleMapSearch = useCallback(() => {
    if (!capytorioMapSearchOpen) {
      setCapytorioMapSearchOpen(true);
      if (capytorioMapSearchPanelMode === 'minimized') {
        setCapytorioMapSearchPanelMode(lastExpandedMapSearchModeRef.current);
      }
      return;
    }
    if (capytorioMapSearchPanelMode === 'minimized') {
      setCapytorioMapSearchPanelMode(lastExpandedMapSearchModeRef.current);
      return;
    }
    setCapytorioMapSearchOpen(false);
  }, [capytorioMapSearchOpen, capytorioMapSearchPanelMode]);

  const handleCloseMapSearch = useCallback(() => {
    setCapytorioMapSearchOpen(false);
  }, []);

  const handleToggleCapytorioGraphs = useCallback(() => {
    setCapytorioGraphsOpen((prev) => {
      const next = !prev;
      if (next) {
        setCapytorioDrawerTab('none');
      }
      return next;
    });
  }, []);

  const handleCloseCapytorioGraphs = useCallback(() => {
    setCapytorioGraphsOpen(false);
  }, []);

  const handleGetCapytorioStatsHistorySnapshot = useCallback(
    (
      surfaceId: import('@capytorio/sim/CapytorioSurfaceState').CapytorioSurfaceId,
      windowId: import('@capytorio/networks/CapytorioStatsHistory').CapytorioStatsWindowId
    ) => {
      return managerRef.current?.getCapytorioStatsHistorySnapshot(surfaceId, windowId) ?? null;
    },
    []
  );

  const handleListCapytorioSurfaces = useCallback(() => {
    return managerRef.current?.listCapytorioSurfaces() ?? [];
  }, []);

  const handleSearchMap = useCallback(
    (
      query: string,
      options?: {
        category?: 'all' | 'resource' | 'building' | 'recipe';
        scanRadiusTiles?: number;
        maxResults?: number;
        maxNewChunksPerScan?: number;
        timeBudgetExceeded?: boolean;
      }
    ) => {
      return managerRef.current?.searchCapytorioMap(query, options) ?? null;
    },
    []
  );

  const handleGetMapSearchViewportInfo = useCallback((minRadiusTiles?: number) => {
    return managerRef.current?.getCapytorioMapSearchViewportInfo(minRadiusTiles) ?? null;
  }, []);

  const handleSubscribeMapSearchUpdates = useCallback((listener: () => void) => {
    return managerRef.current?.subscribeCapytorioMapSearchUpdates(listener) ?? (() => {});
  }, []);

  const handleFocusMapTile = useCallback(
    (gx: number, gz: number) => {
      const mode = managerRef.current?.focusCapytorioMapTile(gx, gz, { openRemoteView: true });
      if (mode === 'ufo') {
        showToast(`Flying UFO to (${gx}, ${gz})…`);
      } else if (mode === 'remote') {
        showToast(`Flying Remote View to (${gx}, ${gz}) · Press M or Esc to return`);
      }
    },
    [showToast]
  );

  const handleRefreshMapPins = useCallback(
    (pins: ReadonlyArray<CapytorioMapSearchPin>) => {
      return managerRef.current?.refreshCapytorioMapPins(pins) ?? [...pins];
    },
    []
  );

  const handleSetMapSearchHighlights = useCallback(
    (highlights: ReadonlyArray<CapytorioMapSearchHighlight>) => {
      managerRef.current?.setCapytorioMapSearchHighlights(highlights);
    },
    []
  );

  const handleLoadRocketSiloCargo = useCallback(
    (gx: number, gz: number, itemId: string, count?: number) => {
      const res = managerRef.current?.loadCapytorioRocketSiloCargo(gx, gz, itemId, count);
      if (res && !res.ok && res.reason) {
        showToast(res.reason);
      } else if (res?.ok) {
        showToast(`Loaded ${res.loaded} ${itemId.replace(/_/g, ' ')} into Rocket silo`);
      }
    },
    [showToast]
  );

  const handleLaunchRocketSilo = useCallback(
    (gx: number, gz: number) => {
      const res = managerRef.current?.launchCapytorioRocketSiloAt(gx, gz);
      if (!res) return;
      if (!res.ok) {
        showToast(res.reason ?? 'Rocket silo not ready');
      } else if (res.foundedPlatformId) {
        showToast(`Space platform founded (${res.foundedPlatformId})! Press M for Remote View.`);
      } else {
        showToast(`Rocket launched (${res.deliveredCount ?? 0} items sent to orbit)!`);
      }
    },
    [showToast]
  );

  const handleSetRocketSiloAutoFulfill = useCallback((gx: number, gz: number, enabled: boolean) => {
    managerRef.current?.setCapytorioRocketSiloAutoFulfill(gx, gz, enabled);
  }, []);

  const handleSetRocketSiloTargetPlatform = useCallback(
    (gx: number, gz: number, platformId: string | null) => {
      managerRef.current?.setCapytorioRocketSiloTargetPlatform(gx, gz, platformId);
    },
    []
  );

  const handleSetOrbitalRequest = useCallback(
    (gx: number, gz: number, itemId: string, minCount: number) => {
      managerRef.current?.setCapytorioOrbitalRequestAt(gx, gz, itemId, minCount);
    },
    []
  );

  const handleSetSpacePlatformDestination = useCallback(
    (
      surfaceId: string,
      planetId: CapytorioPlanetId | 'solar_system_edge' | 'booped_planet' | null
    ) => {
      const res = managerRef.current?.setCapytorioSpacePlatformDestination(surfaceId, planetId);
      if (res && !res.ok && res.reason) {
        showToast(res.reason);
      } else if (res?.ok) {
        showToast(planetId ? `Course plotted to ${planetId}` : 'Space platform travel paused');
      }
    },
    [showToast]
  );

  const capytorioHudActions = useMemo<MemoizedCapytorioHudActions>(
    () => ({
      onToggleTopBar: () => {
        AudioService.playCapytorioUiClick('tool');
        setIsTopBarVisible((prev) => !prev);
      },
      onOpenSettings: () => {
        AudioService.playCapytorioUiClick('tool');
        setIsSettingsOpen(true);
      },
      onSelectTool: (toolId, promoteToRecent = false) => {
        if (toolId !== 'mine' && toolId !== 'demolish' && toolId !== 'none') {
          lastCapytorioMachineRef.current = toolId;
        }
        managerRef.current?.setCapytorioTool(toolId, promoteToRecent);
      },
      onToggleInspectPipetteMode: () => {
        const enabled = managerRef.current?.toggleCapytorioInspectPipetteMode() ?? false;
        showToast(
          enabled
            ? 'Inspect / Pipette mode — tap a building in inventory to pipette it'
            : 'Inspect mode — tap tiles or buildings to inspect'
        );
      },
      onCycleInspectMode: () => {
        const mode = managerRef.current?.cycleCapytorioInspectMode() ?? 'inspect';
        showToast(
          mode === 'unselected'
            ? 'Move mode (no tool active) — drag or tap to walk without inspecting'
            : mode === 'inspect_pipette'
              ? 'Inspect / Pipette mode — tap a building in inventory to pipette it'
              : 'Inspect mode — tap tiles or buildings to inspect'
        );
      },
      onMineTileAt: (gx, gz) => {
        const mined = managerRef.current?.mineCapytorioTileAt(gx, gz);
        if (mined) {
          const amt = mined === 'wood' ? 3 : 2;
          const rt = getLoadedCapytorioRuntime();
          const itemName = rt ? rt.getCapytorioItemMeta(mined).name : mined;
          showToast(
            mined === 'wood'
              ? `Chopped tree (+${amt} ${itemName}) — rolling log dropping Fresh oranges!`
              : `Mined +${amt} ${itemName}`
          );
        }
      },
      onInspectTileAt: (gx, gz) => {
        setCapytorioPointerHoverActive(false);
        managerRef.current?.inspectCapytorioTile(gx, gz);
      },
      onClearInspection: () => {
        managerRef.current?.clearCapytorioInspection();
      },
      onDemolishMachineAt: (gx, gz) => {
        const removed = managerRef.current?.demolishCapytorioTileAt(gx, gz);
        if (removed) {
          const rt = getLoadedCapytorioRuntime();
          const name = rt ? rt.CAPYTORIO_MACHINE_SPECS[removed].name : removed;
          showToast(`Deleted & refunded ${name}`);
        }
      },
      onMoveMachineAt: (gx, gz) => {
        const res = managerRef.current?.moveCapytorioMachineAt(gx, gz);
        if (res?.ok) {
          setCapytorioClipboardMoveMode(false);
          showToast(
            `Moving ${res.label ?? 'building'} — drag/tap destination, [R] Rotate, then Place (or Restore)`
          );
        }
      },
      onRotateDir: (ccw = false) => {
        const snapBefore = managerRef.current?.getCapytorioSnapshot();
        const nextDir = managerRef.current?.rotateCapytorioDirection(ccw);
        const snapAfter = managerRef.current?.getCapytorioSnapshot();
        const isRailTool =
          snapBefore?.selectedTool === 'rail' ||
          snapBefore?.selectedTool === 'rail_ramp' ||
          snapBefore?.selectedTool === 'rail_support' ||
          snapBefore?.selectedTool === 'rail_signal' ||
          snapBefore?.selectedTool === 'rail_chain_signal';
        if (snapBefore?.clipboard.toolState === 'paste') {
          showToast(ccw ? 'Rotated blueprint 90° CCW' : 'Rotated blueprint 90°');
        } else if (isRailTool && snapAfter) {
          showToast(`Rail Heading ${snapAfter.railDir16}/16`);
        } else if (snapBefore?.inspectedMachine && nextDir !== undefined) {
          const dirNames = ['North', 'East', 'South', 'West'];
          const rt = getLoadedCapytorioRuntime();
          const shortName = rt
            ? rt.CAPYTORIO_MACHINE_SPECS[snapBefore.inspectedMachine.type].shortName
            : snapBefore.inspectedMachine.type;
          showToast(`Rotated ${shortName}: ${dirNames[nextDir]}`);
        }
      },
      onFlipDir: (axis: 'horizontal' | 'vertical' = 'horizontal') => {
        const flippedRes = managerRef.current?.flipCapytorioBuilding(axis);
        if (flippedRes) {
          const axisLabel = axis === 'vertical' ? 'vertically' : 'horizontally';
          if (!flippedRes.ok) {
            showToast(flippedRes.reason ?? `Cannot flip ${flippedRes.label ?? 'entity'}`);
          } else if (flippedRes.target === 'blueprint') {
            showToast(`Flipped blueprint ${axisLabel}`);
          } else {
            showToast(
              `Flipped ${flippedRes.label ?? 'building'} ${axisLabel}${flippedRes.mixingWarning ? ' — fluid mixing warning' : ''}`
            );
          }
        }
      },
      onFlipBlueprintH: () => {
        if (managerRef.current?.flipCapytorioBlueprintHorizontal()) {
          showToast('Flipped blueprint horizontally');
        }
      },
      onFlipBlueprintV: () => {
        if (managerRef.current?.flipCapytorioBlueprintVertical()) {
          showToast('Flipped blueprint vertically');
        }
      },
      onActivateLastBlueprint: () => {
        if (managerRef.current?.activateLastCapytorioBlueprint()) {
          const nextClip = managerRef.current.getCapytorioSnapshot()?.clipboard;
          showToast(`Paste ready (${nextClip?.count ?? 0}) — [R] Rotate · [H/V] Flip`);
        } else {
          showToast('No saved blueprints yet');
        }
      },
      onSelectBlueprint: (id) => {
        const picked = managerRef.current?.selectCapytorioBlueprint(id);
        if (picked) {
          showToast(`Loaded "${picked.label}" (${picked.entries.length}) — click to place`);
        }
      },
      onApplyBlueprintParameters: (values) => {
        if (managerRef.current?.applyCapytorioBlueprintParameters(values)) {
          showToast('Applied blueprint parameters — click to place');
        }
      },
      onDeleteBlueprint: (id) => {
        if (managerRef.current?.deleteCapytorioBlueprint(id)) {
          showToast('Removed blueprint from library');
        }
      },
      onClearBlueprintLibrary: () => {
        managerRef.current?.clearCapytorioBlueprintLibrary();
        showToast('Cleared blueprint library');
      },
      onBuildSampleStarterMall: () => {
        const res = managerRef.current?.buildCapytorioSampleStarterMall();
        if (res?.message) {
          showToast(res.message);
        }
      },
      onImportFactorioString: async (raw) => {
        const mgr = managerRef.current;
        if (!mgr) {
          return {
            ok: false,
            kind: 'blueprint' as const,
            blueprints: [],
            importedEntityCount: 0,
            skippedTotalCount: 0,
            skippedEntities: [],
            migratedLegacyCount: 0,
            unmappedRecipes: [],
            unmappedRecipeTotalCount: 0,
            addedIds: [],
            error: 'Factory engine is not ready yet.',
          };
        }
        const res = await mgr.importCapytorioFactorioBlueprintString(raw);
        if (res.ok) {
          const notes: string[] = [];
          if ((res.migratedLegacyCount ?? 0) > 0) {
            notes.push(`${res.migratedLegacyCount} 1.1 migrated`);
          }
          if ((res.unmappedRecipeTotalCount ?? 0) > 0) {
            notes.push(`${res.unmappedRecipeTotalCount} unset recipe${res.unmappedRecipeTotalCount === 1 ? '' : 's'}`);
          }
          if (res.skippedTotalCount > 0) {
            notes.push(`${res.skippedTotalCount} unsupported skipped`);
          }
          const noteSuffix = notes.length > 0 ? ` — ${notes.join(', ')}` : '';
          showToast(
            `Imported ${res.blueprints.length} blueprint${
              res.blueprints.length === 1 ? '' : 's'
            } (${res.importedEntityCount} entities)${noteSuffix}`
          );
        }
        return res;
      },
      onExportBlueprintString: async (id) => {
        const mgr = managerRef.current;
        if (!mgr) {
          return {
            ok: false,
            label: '',
            encoded: '',
            entityCount: 0,
            error: 'Factory engine is not ready yet.',
          };
        }
        return mgr.exportCapytorioBlueprintToFactorioString(id);
      },
      onExportFactoryString: async () => {
        const mgr = managerRef.current;
        if (!mgr) {
          return {
            ok: false,
            label: '',
            encoded: '',
            entityCount: 0,
            error: 'Factory engine is not ready yet.',
          };
        }
        return mgr.exportCapytorioFactoryToFactorioString();
      },
      onExportBlueprintBookString: async () => {
        const mgr = managerRef.current;
        if (!mgr) {
          return {
            ok: false,
            label: '',
            encoded: '',
            blueprintCount: 0,
            entityCount: 0,
            error: 'Factory engine is not ready yet.',
          };
        }
        return mgr.exportCapytorioBlueprintBookToFactorioString();
      },
      onSetClipboardMode: (mode, shape) => {
        setCapytorioClipboardMoveMode(false);
        managerRef.current?.setCapytorioClipboardMode(mode, shape);
      },
      onSetDeconstructFilters: (patch) => {
        managerRef.current?.setCapytorioDeconstructFilters(patch);
      },
      onApplyUpgradePlanner: (mappings, presetLabel) => {
        const count =
          managerRef.current?.applyCapytorioUpgradePlanner(
            -1e6,
            -1e6,
            1e6,
            1e6,
            mappings
          ) ?? 0;
        if (count > 0) {
          showToast(
            `Upgrade Planner (${presetLabel}): marked ${count} ${count === 1 ? 'entity' : 'entities'} for Worker Bees`
          );
        } else {
          showToast(`Upgrade Planner (${presetLabel}): no matching entities found`);
        }
        return count;
      },
      onClearClipboard: () => {
        setCapytorioClipboardMoveMode(false);
        managerRef.current?.clearCapytorioClipboard();
        setCapytorioSelectionOverlay(null);
      },
      onPlaceBlueprint: () => {
        setCapytorioClipboardMoveMode(false);
        const res = managerRef.current?.placeCapytorioBlueprintAtPositionedGhost();
        if (res?.message) {
          showToast(res.message);
        }
      },
      onUndoCut: () => {
        const res = managerRef.current?.undoCapytorioCut();
        if (res && res.restoredCount > 0) {
          showToast(
            `Restored ${res.restoredCount} cut building${res.restoredCount === 1 ? '' : 's'}`
          );
        }
      },
      onUndoAction: () => {
        const res = managerRef.current?.undoCapytorioAction();
        if (res) {
          showToast(res.ok ? `Undid: ${res.label}` : 'Nothing to undo');
        }
      },
      onRedoAction: () => {
        const res = managerRef.current?.redoCapytorioAction();
        if (res) {
          showToast(res.ok ? `Redid: ${res.label}` : 'Nothing to redo');
        }
      },
      onCollectAllOutputs: () => {
        const got = managerRef.current?.collectAllCapytorioOutputs() ?? 0;
        showToast(
          got > 0
            ? `Collected ${got} items from machines, chests & floor`
            : 'No finished outputs or spilled items ready yet'
        );
      },
      onFeedScience: () => {
        const fed = managerRef.current?.feedScienceCapytorio() ?? 0;
        if (fed > 0) {
          showToast(`Delivered ${fed} science pack${fed === 1 ? '' : 's'} to Lab`);
        } else {
          showToast('Craft science packs & place a Lab first');
        }
      },
      onLaunchRocket: () => {
        const res = managerRef.current?.launchCapytorioRocket();
        if (res?.ok) {
          if (res.foundedPlatformId) {
            showToast(`Space platform founded (${res.foundedPlatformId})! Press M for Remote View.`);
          } else if ((res.deliveredCount ?? 0) > 0) {
            showToast(`Rocket #${res.rocketLaunches} launched (${res.deliveredCount} items sent to orbit)!`);
          } else {
            showToast(`ORBITAL YUZU ROCKET #${res.rocketLaunches} LAUNCHED!`);
          }
        } else if (res?.reason) {
          showToast(res.reason);
        }
      },
      onCraftRecipe: (recipeId, count, autoEquipResult = false) => {
        const rt = getLoadedCapytorioRuntime();
        const rec = rt?.CAPYTORIO_RECIPES.find((r) => r.id === recipeId);
        const res = managerRef.current?.enqueueCapytorioPocketCraft(recipeId, count);
        if (res?.ok && rec && rt) {
          const outMeta = rt.getCapytorioItemMeta(rec.result);
          if (autoEquipResult && rt.CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[rec.result]) {
            lastCapytorioMachineRef.current = rec.result;
            managerRef.current?.setCapytorioTool(rec.result, true);
          }
          showToast(
            res.queuedBatches > 1
              ? `Queued ${res.queuedBatches}× ${outMeta.name}`
              : `Queued +${rec.resultCount} ${outMeta.name}`
          );
        } else if (!autoEquipResult) {
          showToast(res?.reason ?? 'Missing required ingredients in Inventory');
        }
      },
      onCancelCraftQueueItem: (uid) => {
        const ok = managerRef.current?.cancelCapytorioCraftQueueItem(uid) ?? false;
        if (ok) {
          showToast('Cancelled craft · 100% ingredients refunded');
        }
      },
      onSelectTech: (techId) => {
        const rt = getLoadedCapytorioRuntime();
        const tech = rt?.TECH_BY_ID.get(techId);
        const ok = managerRef.current?.selectCapytorioTech(techId) ?? false;
        if (ok && tech) {
          showToast(`Researching: ${tech.name}`);
        } else if (
          tech &&
          capytorioSnapRef.current?.unlockedTechs.includes(techId) &&
          !tech.repeatable
        ) {
          showToast(`${tech.name} already researched`);
        } else {
          showToast('Unlock prerequisite research first');
        }
      },
      onEnqueueTech: (techId) => {
        const rt = getLoadedCapytorioRuntime();
        const tech = rt?.TECH_BY_ID.get(techId);
        const res = managerRef.current?.enqueueCapytorioTech(techId);
        if (res?.ok && tech) {
          showToast(`Queued research: ${tech.name}`);
        } else {
          showToast(res?.reason ?? 'Could not add technology to research queue');
        }
      },
      onRemoveQueuedTech: (techId) => {
        const rt = getLoadedCapytorioRuntime();
        const tech = rt?.TECH_BY_ID.get(techId);
        const ok = managerRef.current?.removeQueuedCapytorioTech(techId) ?? false;
        if (ok && tech) {
          showToast(`Removed from queue: ${tech.name}`);
        }
      },
      onFuelGenerator: (gx, gz) => {
        const loaded = managerRef.current?.fuelCapytorioGenerator(gx, gz, 5) ?? 0;
        showToast(
          loaded > 0
            ? `Loaded +${loaded} fuel into machine`
            : 'Need matching fuel (Uranium fuel cell, Coal, or Wood) in pocket'
        );
      },
      onInsertInputs: (gx, gz) => {
        const moved = managerRef.current?.insertInputsCapytorioMachine(gx, gz, 4) ?? 0;
        showToast(
          moved > 0
            ? `Loaded +${moved} inputs into machine`
            : 'No matching ingredients/science in pocket'
        );
      },
      onDepositChestItem: (gx, gz, itemId, count) => {
        const moved = managerRef.current?.depositCapytorioChestItem(gx, gz, itemId, count) ?? 0;
        const label =
          getLoadedCapytorioRuntime()?.getCapytorioItemMeta(itemId)?.name ??
          itemId.replace(/_/g, ' ');
        showToast(
          moved > 0
            ? `Moved +${moved} ${label} into chest`
            : `Could not deposit ${label} (chest full or none in pocket)`
        );
      },
      onWithdrawChestItem: (gx, gz, itemId, count) => {
        const taken = managerRef.current?.withdrawCapytorioChestItem(gx, gz, itemId, count) ?? 0;
        const label =
          getLoadedCapytorioRuntime()?.getCapytorioItemMeta(itemId)?.name ??
          itemId.replace(/_/g, ' ');
        showToast(
          taken > 0 ? `Took +${taken} ${label} to pocket` : `No ${label} in chest`
        );
      },
      onTakeOutputs: (gx, gz) => {
        const taken = managerRef.current?.takeOutputsCapytorioMachine(gx, gz) ?? 0;
        showToast(
          taken > 0
            ? gx === 0 && gz === 0
              ? `Collected +${taken} starter items from Landing Pad`
              : `Collected +${taken} items from machine`
            : 'Storage buffer is empty'
        );
      },
      onTakeLandingPadItems: (itemId) => {
        const taken = managerRef.current?.takeCapytorioLandingPadItems(itemId) ?? 0;
        showToast(
          taken > 0
            ? `Collected +${taken} item${taken === 1 ? '' : 's'} from Landing Pad`
            : 'Landing Pad chest is empty'
        );
      },
      onDepositLandingPadItems: (itemId) => {
        const moved = managerRef.current?.depositCapytorioLandingPadItems(itemId) ?? 0;
        showToast(
          moved > 0
            ? `Stored +${moved} item${moved === 1 ? '' : 's'} in Landing Pad`
            : 'No pocket items to store'
        );
      },
      onTakeKennelItems: (gx, gz, itemId) => {
        const taken = managerRef.current?.takeCapytorioKennelItems(gx, gz, itemId) ?? 0;
        showToast(
          taken > 0
            ? `Collected +${taken} item${taken === 1 ? '' : 's'} from Kennel chest`
            : 'Kennel chest is empty'
        );
      },
      onDepositKennelItems: (gx, gz, itemId) => {
        const moved = managerRef.current?.depositCapytorioKennelItems(gx, gz, itemId) ?? 0;
        showToast(
          moved > 0
            ? `Stored +${moved} item${moved === 1 ? '' : 's'} in Kennel chest`
            : 'Kennel chest is full or no pocket items to store'
        );
      },
      onRotateMachineAt: (gx, gz) => {
        managerRef.current?.rotateCapytorioMachineAt(gx, gz);
      },
      onFlipMachineAt: (gx, gz, axis: 'horizontal' | 'vertical' = 'horizontal') => {
        const flipped = managerRef.current?.flipCapytorioMachineAt(gx, gz, axis);
        if (flipped !== null && flipped !== undefined) {
          showToast(
            `Flipped ${axis === 'vertical' ? 'vertically' : 'horizontally'}: ${flipped ? 'Right / Near' : 'Left / Far'}`
          );
        }
      },
      onSelectAssemblerRecipe: (recipeId) => {
        managerRef.current?.setCapytorioAssemblerRecipe(recipeId);
        const rt = getLoadedCapytorioRuntime();
        const rec = rt?.CAPYTORIO_RECIPES.find((r) => r.id === recipeId);
        showToast(`Assembler Recipe: ${rec?.name ?? recipeId}`);
      },
      onToggleAltMode: () => {
        const nextAlt = managerRef.current?.toggleCapytorioAltMode() ?? true;
        showToast(nextAlt ? 'Alt-Mode ON — 3D Machine Icons' : 'Alt-Mode OFF');
      },
      onCopyEntitySettings: (gx, gz) => {
        const res = managerRef.current?.copyCapytorioEntitySettingsAtTile(gx, gz);
        showToast(
          res?.ok
            ? `Copied settings: ${res.label ?? 'Entity'}`
            : res?.reason ?? 'No configurable settings to copy'
        );
      },
      onPasteEntitySettings: (gx, gz) => {
        const res = managerRef.current?.pasteCapytorioEntitySettingsAtTile(gx, gz);
        showToast(
          res?.ok
            ? `Pasted settings: ${res.label ?? 'Entity'}`
            : res?.reason ?? 'No matching copied settings to paste'
        );
      },
      onSetSplitterConfig: (gx, gz, config) => {
        managerRef.current?.setCapytorioSplitterConfig(gx, gz, config);
      },
      onSetInserterConfig: (gx, gz, config) => {
        managerRef.current?.setCapytorioInserterConfig(gx, gz, config);
      },
      onSetChestSlotLimit: (gx, gz, slotLimit) => {
        managerRef.current?.setCapytorioChestSlotLimit(gx, gz, slotLimit);
      },
      onFlushFluidAt: (gx, gz, boxIndex) => {
        const flushed = managerRef.current?.flushCapytorioFluidAt(gx, gz, boxIndex);
        if (flushed) {
          showToast('Flushed fluid segment');
        }
      },
      onSetPumpFilterAt: (gx, gz, fluidId) => {
        const ok = managerRef.current?.setCapytorioPumpFilter(gx, gz, fluidId);
        if (ok) {
          showToast(fluidId ? `Pump filter: ${fluidId.replace(/_/g, ' ')}` : 'Pump filter cleared');
        }
      },
      onInstallModule: (gx, gz, moduleItemId) => {
        const res = managerRef.current?.installCapytorioModule(gx, gz, moduleItemId);
        const rt = getLoadedCapytorioRuntime();
        const modName = rt?.getCapytorioItemMeta(moduleItemId).name ?? moduleItemId;
        showToast(
          res?.ok ? `Installed ${modName}` : res?.reason ?? `Could not install ${modName}`
        );
      },
      onRemoveModule: (gx, gz, slotIndex) => {
        const removed = managerRef.current?.removeCapytorioModule(gx, gz, slotIndex);
        if (removed) {
          const rt = getLoadedCapytorioRuntime();
          const modName = rt?.getCapytorioItemMeta(removed).name ?? removed;
          showToast(`Removed ${modName} to pocket`);
        }
      },
      onSetRecipeQuality: (quality: string, gx?: number, gz?: number) => {
        const ok = managerRef.current?.setCapytorioRecipeQuality(quality, gx, gz);
        if (ok) {
          showToast(`Recipe quality set to ${quality}`);
        }
      },
      onSetMachineCircuitConfig: (gx: number, gz: number, patch: Record<string, unknown>) => {
        managerRef.current?.setCapytorioMachineCircuitConfig(gx, gz, patch);
      },
      onSetLogisticChestConfig: (gx: number, gz: number, config: Record<string, unknown>) => {
        managerRef.current?.setCapytorioLogisticChestConfig(gx, gz, config);
      },
      onEquipArmor: (armorId: string | null) => {
        managerRef.current?.equipCapytorioArmor(armorId);
      },
      onInstallEquipmentModule: (moduleId: string, x?: number, y?: number) => {
        managerRef.current?.installCapytorioEquipmentModule(moduleId, x, y);
      },
      onRemoveEquipmentModule: (xOrIndex: number, y?: number) => {
        managerRef.current?.removeCapytorioEquipmentModule(xOrIndex, y);
      },
      onTriggerDischargeDefense: (vehicleId?: number) => {
        const res = managerRef.current?.triggerCapytorioDischargeDefense(vehicleId);
        if (res?.ok) {
          showToast(
            `Discharge pulse fired · ${res.dogsAffected} Sausage Dog${res.dogsAffected === 1 ? '' : 's'} shooed`
          );
        } else if (res?.reason) {
          showToast(res.reason);
        }
      },
      onGrantFreeItem: (itemId: CapytorioItemId, count: number = 10) => {
        const ok = managerRef.current?.grantCapytorioFreeItem(itemId, count);
        if (ok) {
          const rt = getLoadedCapytorioRuntime();
          const name = rt?.getCapytorioItemMeta(itemId).name ?? itemId;
          showToast(`Free Build: +${count} ${name}`);
        }
      },
      onRepairMachine: (gx, gz) => {
        const res = managerRef.current?.repairCapytorioMachine(gx, gz);
        showToast(
          res?.ok
            ? `Repaired & tuned (+${Math.round(res.overclockSec)}s overclock)`
            : res?.reason ?? 'Need a Repair Pack in pocket'
        );
      },
      onApplyMapGen: (config, resetFactory, options) => {
        const applied = managerRef.current?.applyCapytorioMapGenConfig(
          config,
          resetFactory,
          options
        );
        if (applied && !options?.silent) {
          showToast(
            `World loaded · Seed #${applied.seed}${
              applied.preset !== 'custom' ? ` (${applied.preset.replace(/_/g, ' ')})` : ''
            }`
          );
        }
      },
      onToggleRailElevatedLayer: () => {
        const elevated =
          managerRef.current?.getCapytorioController()?.toggleRailElevatedLayer() ?? false;
        showToast(elevated ? 'Rail Layer: Elevated' : 'Rail Layer: Ground');
      },
      onConfirmRailGhost: () => {
        const res = managerRef.current?.confirmCapytorioRailGhost();
        if (res?.message) {
          showToast(res.message);
        }
      },
      onRotateRailGhost: () => {
        const snapBefore = managerRef.current?.getCapytorioSnapshot();
        if (
          snapBefore &&
          (snapBefore.railGhostLocked ||
            snapBefore.hasRailPlannerPreview ||
            snapBefore.railPreviewSegments > 0)
        ) {
          const dir16 = managerRef.current?.rotateCapytorioRailPlannerTarget(false);
          if (typeof dir16 === 'number') {
            const labels = [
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
            showToast(`Rail heading: ${labels[((dir16 % 16) + 16) % 16]}`);
            return;
          }
        }
        managerRef.current?.rotateCapytorioDirection(false);
        const snapAfter = managerRef.current?.getCapytorioSnapshot();
        if (snapAfter) {
          showToast(`Rail Heading ${snapAfter.railDir16}/16`);
        }
      },
      onCancelRailPlanner: () => {
        const cancelled = managerRef.current?.cancelCapytorioRailGhostPlanner();
        if (cancelled) {
          showToast('Rail preview cancelled');
        }
      },
      onSetBeltPlannerMode: (mode) => {
        const next = managerRef.current?.setCapytorioBeltPlannerMode(mode) ?? 'off';
        if (next === 'route') {
          showToast('Belt Planner: click Start (tile, belt, or machine) then End goal');
        } else if (next === 'optimize') {
          showToast('Belt Optimizer: inspect any belt to preview optimal replacement ghosts');
        } else if (next === 'cleanup') {
          showToast('Belt Cleanup / Fix: drag Box or Lasso to preview fixes & unused removals');
        } else {
          showToast('Belt Planner closed');
        }
      },
      onSetBeltNetworkScope: (scope) => {
        managerRef.current?.setCapytorioBeltNetworkScope(scope);
        showToast(
          scope === 'all_map'
            ? 'Highlighting all belts across map carrying the same item(s)'
            : 'Highlighting connected belt network only'
        );
      },
      onSetBeltNetworkFilterItem: (itemId) => {
        managerRef.current?.setCapytorioBeltNetworkFilterItem(itemId);
      },
      onSetBeltPlannerOptions: (patch) => {
        managerRef.current?.setCapytorioBeltPlannerOptions(patch);
      },
      onSuggestOptimalBelts: () => {
        const res = managerRef.current?.suggestCapytorioOptimalBelts();
        if (res?.message) showToast(res.message);
      },
      onStartBeltReroute: () => {
        const res = managerRef.current?.startCapytorioBeltRerouteFromInspected();
        if (res?.ok) {
          showToast(`Re-routing from ${res.label} — tap or drag to End goal`);
        }
      },
      onResetBeltPlannerStart: () => {
        if (managerRef.current?.resetCapytorioBeltPlannerStart()) {
          showToast('Belt Start reset — tap or drag a fresh Start tile');
        }
      },
      onTraceMachineBelts: () => {
        const res = managerRef.current?.traceCapytorioBeltsForInspectedMachine();
        if (res?.message) showToast(res.message);
      },
      onUpgradeBeltNetworkTier: () => {
        const res = managerRef.current?.upgradeCapytorioBeltNetworkTier();
        if (res?.message) showToast(res.message);
      },
      onScanBeltCleanupScreen: () => {
        const res = managerRef.current?.scanCapytorioBeltCleanupVisibleScreen();
        if (res?.message) showToast(res.message);
      },
      onScanBeltCleanupSurface: () => {
        const res = managerRef.current?.scanCapytorioBeltCleanupSurface();
        if (res?.message) showToast(res.message);
      },
      onCycleBeltPlannerElbow: () => {
        const bias = managerRef.current?.cycleCapytorioBeltPlannerElbow();
        if (bias) {
          showToast(`Belt route elbow preference: ${bias.toUpperCase()}`);
        }
      },
      onSwapBeltPlannerEndpoints: () => {
        if (managerRef.current?.swapCapytorioBeltPlannerEndpoints()) {
          showToast('Swapped Belt Planner Start and End');
        }
      },
      onConfirmBeltPlanner: () => {
        const res = managerRef.current?.confirmCapytorioBeltPlanner();
        if (res?.message) showToast(res.message);
      },
      onCancelBeltPlanner: () => {
        if (managerRef.current?.cancelCapytorioBeltPlanner()) {
          showToast('Belt Planner cleared');
        }
      },
      onSetTrainMode: (trainId, mode) => {
        const ok = managerRef.current?.getCapytorioController()?.setTrainMode(trainId, mode);
        if (ok) {
          showToast(mode === 'automatic' ? 'Train set to Automatic' : 'Train set to Manual');
        }
      },
      onSetTrainGroup: (trainId, groupName) => {
        const ok = managerRef.current?.getCapytorioController()?.setTrainGroup(trainId, groupName);
        if (ok) {
          showToast(groupName ? `Train assigned to group "${groupName}"` : 'Train left group');
        }
      },
      onApplyTrainQuickPreset: (trainId, preset, stationA, stationB) => {
        const ok = managerRef.current
          ?.getCapytorioController()
          ?.applyTrainQuickPreset(trainId, preset, stationA, stationB);
        if (ok) {
          showToast(
            preset === 'load_unload'
              ? 'Applied Load Full -> Unload Empty schedule'
              : 'Added Fuel < 10 Refuel Interrupt'
          );
        }
      },
      onUpdateTrainSchedule: (trainId, schedule) => {
        managerRef.current?.getCapytorioController()?.updateTrainSchedule(trainId, schedule);
      },
      onAddTrainInterrupt: (trainId, interrupt) => {
        const ok = managerRef.current
          ?.getCapytorioController()
          ?.addTrainInterrupt(trainId, interrupt);
        if (ok) {
          showToast(`Added interrupt: ${interrupt.name}`);
        }
      },
      onRemoveTrainInterrupt: (trainId, interruptId) => {
        managerRef.current?.getCapytorioController()?.removeTrainInterrupt(trainId, interruptId);
      },
      onRenameTrainStop: (stopId, name) => {
        const ok = managerRef.current?.getCapytorioController()?.renameTrainStop(stopId, name);
        if (ok) {
          showToast(`Renamed train stop to "${name}"`);
        }
      },
      onSetTrainStopLimit: (stopId, limit) => {
        managerRef.current?.getCapytorioController()?.setTrainStopLimit(stopId, limit);
      },
      onUpdateTrainStopConfig: (stopId, patch) => {
        managerRef.current?.getCapytorioController()?.updateTrainStopConfig(stopId, patch);
      },
      onAddTemporaryRailStop: (trainId, gx, gz, waitSeconds) => {
        const ok =
          managerRef.current
            ?.getCapytorioController()
            ?.addTemporaryRailStop(trainId, gx, gz, waitSeconds) ?? false;
        if (ok) {
          showToast(`Sent Train #${trainId} to (${gx}, ${gz}) for ${waitSeconds ?? 5}s`);
        } else {
          showToast('No reachable path to that rail track');
        }
      },
      onSetGoHerePickTrainId: (trainId) => {
        managerRef.current?.getCapytorioController()?.setGoHerePickTrainId(trainId);
        if (trainId !== null) {
          showToast('Click or tap any rail track to send train there (5s)');
        }
      },
      onCancelRollingStockUpgrade: (trainId, carId) => {
        managerRef.current?.getCapytorioController()?.cancelRollingStockUpgrade(trainId, carId);
      },
      onSetCargoWagonSlotLimit: (trainId, carId, limit) => {
        managerRef.current
          ?.getCapytorioController()
          ?.setCargoWagonSlotLimit(trainId, carId, limit);
      },
      onEmbarkTrain: (trainId) => {
        const ok = managerRef.current?.embarkCapytorioTrain(trainId) ?? false;
        if (ok) {
          if (
            typeof document !== 'undefined' &&
            typeof HTMLButtonElement !== 'undefined' &&
            document.activeElement instanceof HTMLButtonElement
          ) {
            document.activeElement.blur();
          }
          showToast(
            'Boarded train — Drag / W·S Throttle · A·D Switch · [G] Couple · [V] Decouple · [Enter] Exit'
          );
        } else {
          showToast('Move closer to a locomotive to board');
        }
      },
      onDisembarkTrain: () => {
        const ok = managerRef.current?.disembarkCapytorioTrain() ?? false;
        if (ok) {
          showToast('Exited train onto dry ground');
        }
      },
      onCoupleTrain: (trainId) => {
        const res = managerRef.current?.coupleCapytorioTrain(trainId);
        if (res?.message) {
          showToast(res.message);
        }
      },
      onDecoupleTrain: (trainId, splitAfterCarIndex) => {
        const res = managerRef.current?.decoupleCapytorioTrain(trainId, splitAfterCarIndex);
        if (res?.message) {
          showToast(res.message);
        }
      },
      onRefuelTrain: (trainId) => {
        const res = managerRef.current?.refuelCapytorioTrain(trainId);
        if (res?.message) {
          showToast(res.message);
        }
      },
      onSetTrainSteerBias: (bias) => {
        managerRef.current?.setCapytorioTrainSteerBias(bias);
      },
      onEmbarkVehicle: (vehicleId) => {
        const ok = managerRef.current?.getCapytorioController()?.embarkVehicle(vehicleId);
        if (ok) {
          if (
            typeof document !== 'undefined' &&
            typeof HTMLButtonElement !== 'undefined' &&
            document.activeElement instanceof HTMLButtonElement
          ) {
            document.activeElement.blur();
          }
          showToast('Boarded vehicle — Drag / WASD Drive · Fire button or [Space] · [Enter] Exit');
        } else {
          showToast('Move closer to board vehicle');
        }
      },
      onDisembarkVehicle: () => {
        const ok = managerRef.current?.getCapytorioController()?.disembarkVehicle();
        if (ok) {
          showToast('Disembarked onto dry ground');
        }
      },
      onSetVehicleAutoFire: (vehicleId, enabled) => {
        const ok = managerRef.current
          ?.getCapytorioController()
          ?.setVehicleAutoFire(vehicleId, enabled);
        if (ok) {
          showToast(enabled ? 'Vehicle Auto-Fire ON' : 'Vehicle Auto-Fire OFF');
        }
      },
      onSetVehicleSelectedWeapon: (vehicleId, weaponIndex) => {
        const ok = managerRef.current?.setCapytorioVehicleSelectedWeapon(vehicleId, weaponIndex);
        if (ok) {
          const labels = ['Cannon', 'Flamethrower', 'Machine Gun'];
          showToast(`Tank weapon: ${labels[weaponIndex] ?? `#${weaponIndex + 1}`}`);
        }
      },
      onFireVehicleManual: () => {
        managerRef.current?.getCapytorioController()?.fireVehicleManual();
      },
      onSetVehicleFireHeld: (held) => {
        managerRef.current?.getCapytorioController()?.setVehicleFireHeld(held);
      },
      onClearCapytronWaypoints: (vehicleId) => {
        const ok = managerRef.current
          ?.getCapytorioController()
          ?.clearCapytronWaypoints(vehicleId);
        if (ok) {
          showToast('Cleared Capytron waypoints');
        }
      },
      onAddVehicleEquipment: (vehicleId, itemId, gx, gy) => {
        const ok = managerRef.current
          ?.getCapytorioController()
          ?.addVehicleEquipment(vehicleId, itemId, gx, gy);
        if (ok) {
          showToast(`Installed ${itemId.replace(/_/g, ' ')}`);
        }
      },
      onRemoveVehicleEquipment: (vehicleId, idx) => {
        const removed = managerRef.current
          ?.getCapytorioController()
          ?.removeVehicleEquipment(vehicleId, idx);
        if (removed) {
          showToast(`Removed ${removed.replace(/_/g, ' ')} to pocket`);
        }
      },
      onBoopShooNearestDog: (targetDogId) => {
        const ok = managerRef.current?.getCapytorioController()?.boopShooNearestDog(targetDogId);
        if (ok) {
          showToast('Boop! Shooed Sausage Dog');
        }
      },
      onExecuteBioAction: () => {
        const res = managerRef.current?.getCapytorioController()?.executeBioAction();
        if (res?.ok && res.message) {
          showToast(res.message);
        }
      },
      onSelectHeroWeaponSlot: (index) => {
        managerRef.current?.getCapytorioController()?.selectHeroWeaponSlot(index);
      },
      onFireHeroWeaponOrBoop: () => {
        const res = managerRef.current?.getCapytorioController()?.fireHeroWeaponOrBoop();
        if (res?.fellBackToBoop) {
          showToast('Boop! Shooed Sausage Dog');
        }
      },
    }),
    [showToast]
  );

  const setFreeMouselookActive = (enable: boolean) => {
    if (!enable) {
      isFreeMouselookRef.current = false;
      setIsFreeMouselook(false);
      freeMouseFallbackLastRef.current.x = null;
      freeMouseFallbackLastRef.current.y = null;
      wasPointerLockedRef.current = false;
      managerRef.current?.setMouselookLocked(false);
      if (typeof document !== 'undefined' && document.pointerLockElement === mountRef.current) {
        try {
          document.exitPointerLock?.();
        } catch {
          // Ignore pointer lock exit errors
        }
      }
      return;
    }

    if (gameSettingsRef.current.mouselookEnabled === false) {
      showToast('Enable Mouselook in Settings first');
      return;
    }

    const docFocus = readDocumentFocusState();
    if (
      !canRequestProgrammaticFocus({
        hasWindowFocus: isWindowFocusedRef.current,
        documentHasFocus: docFocus.documentHasFocus,
        visibilityState: docFocus.visibilityState,
      })
    ) {
      return;
    }

    freeMouseFallbackLastRef.current.x = null;
    freeMouseFallbackLastRef.current.y = null;
    isFreeMouselookRef.current = true;
    setIsFreeMouselook(true);
    managerRef.current?.setMouselookLocked(true);

    const el = mountRef.current;
    if (
      shouldUseNativePointerLock(isEmbeddedIframeRef.current) &&
      el &&
      typeof el.requestPointerLock === 'function'
    ) {
      try {
        const lockMaybePromise = el.requestPointerLock() as unknown as Promise<void> | undefined;
        if (lockMaybePromise && typeof lockMaybePromise.catch === 'function') {
          lockMaybePromise.catch(() => {
            // Sandboxed iframes may block native pointer lock; delta fallback remains active
          });
        }
      } catch {
        // Delta fallback remains active when native pointer lock is restricted
      }
    }
  };

  useEffect(() => {
    return PwaService.subscribe(() => {
      setPwaStatus({
        installable: PwaService.isInstallable,
        standalone: PwaService.isStandalone,
        updateAvailable: PwaService.isUpdateAvailable,
      });
    });
  }, []);

  useEffect(() => {
    const mergedNotice = consumePendingMergedPreviewNotice();
    if (mergedNotice) {
      showToast(mergedNotice);
    }
  }, [showToast]);

  useEffect(() => {
    const syncFullscreen = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    };
    syncFullscreen();
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen);
    };
  }, []);

  useEffect(() => {
    const anyOpen =
      isPediaOpen ||
      isSettingsOpen ||
      isPrivacyOpen ||
      isTermsOpen ||
      isFeedbackOpen ||
      isJsonEditorOpen ||
      isMenuOpen ||
      isTopBarVisible ||
      isScaleAtlasOpen ||
      isOpticsOpen ||
      isInfographicExpanded ||
      isPerfLogOpen ||
      isOrgansMenuOpen ||
      isAnatomyExplorerActive;
    NativeBridge.setBackModalOpen(anyOpen, () => {
      if (isFeedbackOpen) setIsFeedbackOpen(false);
      else if (isTermsOpen) setIsTermsOpen(false);
      else if (isPrivacyOpen) setIsPrivacyOpen(false);
      else if (isPediaOpen) closeCapytorioPedia();
      else if (isSettingsOpen) setIsSettingsOpen(false);
      else if (isJsonEditorOpen) setIsJsonEditorOpen(false);
      else if (isPerfLogOpen) setIsPerfLogOpen(false);
      else if (isTopBarVisible) setIsTopBarVisible(false);
      else if (isMenuOpen) setIsMenuOpen(false);
      else if (isOrgansMenuOpen) {
        organsDropdownCollapsedRef.current = true;
        setIsOrgansMenuPinned(false);
        setIsOrgansMenuOpen(false);
      }
      else if (isAnatomyExplorerActive) handleExitAnatomyExplorer();
      else if (isOpticsOpen) setIsOpticsOpen(false);
      else if (isScaleAtlasOpen) setIsScaleAtlasOpen(false);
      else if (isInfographicExpanded) setIsInfographicExpanded(false);
    });
    if (anyOpen && isFreeMouselookRef.current) {
      setFreeMouselookActive(false);
    }
    const overlayPausedNow =
      isMenuOpen ||
      isSettingsOpen ||
      isPediaOpen ||
      isJsonEditorOpen ||
      isDebugReportOpen ||
      isPrivacyOpen ||
      isTermsOpen ||
      isFeedbackOpen ||
      isFirstRunSetupOpen;
    if (overlayPausedNow) {
      clearHeldInputsRef.current?.();
    }
    if (wasOverlayPausedRef.current && !overlayPausedNow && managerRef.current?.isSoftwareGl) {
      managerRef.current.renderImmediateFrame(0.016);
    }
    wasOverlayPausedRef.current = overlayPausedNow;
  }, [
    isPediaOpen,
    closeCapytorioPedia,
    isSettingsOpen,
    isPrivacyOpen,
    isTermsOpen,
    isFeedbackOpen,
    isJsonEditorOpen,
    isDebugReportOpen,
    isMenuOpen,
    isTopBarVisible,
    isScaleAtlasOpen,
    isOpticsOpen,
    isInfographicExpanded,
    isPerfLogOpen,
    isOrgansMenuOpen,
    isAnatomyExplorerActive,
    handleExitAnatomyExplorer,
    isFirstRunSetupOpen,
  ]);

  useEffect(() => {
    if (activeMode !== 'capytorio') return;
    let cancelled = false;
    let unsubscribeLua: (() => void) | null = null;
    void loadCapytorioRuntime().then((rt) => {
      if (cancelled) return;
      setLuaCatalogInfo(rt.getCapytorioLuaCatalogInfo());
      unsubscribeLua = rt.subscribeCapytorioLuaChanges((info) => {
        setLuaCatalogInfo(info);
      });
      if (managerRef.current) {
        void managerRef.current.ensureCapytorioLoaded().then(() => {
          if (cancelled || !managerRef.current) return;
          const snap = managerRef.current.getCapytorioSnapshot();
          if (snap) publishCapytorioSnap(snap);
        });
      }
    });
    return () => {
      cancelled = true;
      unsubscribeLua?.();
    };
  }, [activeMode]);

  useEffect(() => {
    const containerEl = mountRef.current;
    if (!containerEl) return;

    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('simulate_webgl_error') === '1') {
        setWebglError('Simulated WebGL 3D context initialization failure.');
        return;
      }
    } catch {
      // Ignore URL parsing issues
    }

    const initialStats = ProgressionService.loadStats(true);
    setStats(initialStats);
    const loadedInitialSettings = ProgressionService.loadSettings();
    const startupExplicitHashRoute = readCurrentWindowHashRoute();
    const initialSettings: CapyGameSettings =
      startupExplicitHashRoute?.kind === 'factory' && startupExplicitHashRoute.visualTheme
        ? {
            ...loadedInitialSettings,
            capytorioVisualTheme: startupExplicitHashRoute.visualTheme,
          }
        : loadedInitialSettings;
    if (initialSettings.capytorioVisualTheme !== loadedInitialSettings.capytorioVisualTheme) {
      ProgressionService.saveSettings(initialSettings);
    }

    let cancelled = false;
    let cleanupFn: (() => void) | null = null;

    const bootEngine = async () => {
      if (cancelled || !mountRef.current) return;

      let PlayStyleManagerCtor: typeof import('../engine/PlayStyleManager').PlayStyleManager;
      try {
        const mod = await import('../engine/PlayStyleManager');
        if (cancelled || !mountRef.current) return;
        PlayStyleManagerCtor = mod.PlayStyleManager;
      } catch (err) {
        if (!cancelled) {
          const message =
            err instanceof Error
              ? err.message
              : 'Unable to load the 3D engine module.';
          setWebglError(message);
        }
        return;
      }

      let manager: PlayStyleManager;
      try {
        manager = new PlayStyleManagerCtor(
          mountRef.current,
          initialStats,
          initialSettings,
          {
        onProgressEarned: (dnaDelta: number, mode: PlayStyle, score: number) => {
          setStats((prev: PlayerStats) => {
            return ProgressionService.recordProgress(
              prev,
              dnaDelta,
              mode,
              score,
              proceduralConfigRef.current.economy.coinRewardMultiplier
            );
          });
        },
        onBountyEvent: (eventType: BountyEventType, amount: number = 1) => {
          setStats((prev: PlayerStats) => {
            const res = ProgressionService.recordBountyProgress(prev, eventType, amount);
            if (res.stats === prev) return prev;
            if (res.completed.length > 0) {
              const first = res.completed[0];
              window.setTimeout(() => {
                managerRef.current?.updateStats(res.stats);
              }, 0);
              AudioService.playPrestigeFanfare();
              showToast(
                `Bounty Complete: ${first.title}! +${first.coinReward}c +${first.dnaReward} DNA`
              );
            }
            return res.stats;
          });
        },
        onTelemetryUpdate: (live: LiveModeTelemetry) => {
          telemetryStore.publish(live);
          setActiveMode((prev) => (prev === live.mode ? prev : live.mode));
          const nextAnatomyCutaway = Boolean(
            live.anatomyLayerLabel || live.anatomyExplorerActive
          );
          if (isAnatomyCutawayVisibleRef.current !== nextAnatomyCutaway) {
            isAnatomyCutawayVisibleRef.current = nextAnatomyCutaway;
            setIsAnatomyCutawayVisible(nextAnatomyCutaway);
            if (
              !nextAnatomyCutaway &&
              !live.anatomyExplorerActive &&
              isOrgansMenuOpenRef.current
            ) {
              setIsOrgansMenuPinned(false);
              setIsOrgansMenuOpen(false);
            }
          }
        },
        onSnakeTelemetryUpdate: (snake: CapySnakeTelemetry) => {
          setSnakeTelemetry((prev) => {
            if (!isInfographicExpandedRef.current && !isSettingsOpenRef.current) {
              if (
                prev.headOrangeCss === snake.headOrangeCss &&
                prev.headOrangeName === snake.headOrangeName &&
                prev.lengthMeters === snake.lengthMeters &&
                prev.bodySegments === snake.bodySegments &&
                prev.lodLabel === snake.lodLabel
              ) {
                return prev;
              }
            }
            return snake;
          });
        },
        onModeNotification: (msg: string) => {
          setStatusBanner(msg);
        },
        onPortalEntered: (targetMode: PlayStyle) => {
          setActiveMode(targetMode);
          const zone = ZONE_LOCATIONS[targetMode];
          showToast(`Sector Transit -> ${zone.title}`);
        },
        onPlacementGhostChange: (ghost: PlacementGhostStatus) => {
          setPlacementGhost(ghost);
        },
        onBuildingGhostConfirmed: (type, name, x, z, description) => {
          const costMult = proceduralConfigRef.current.economy.buildingCostMultiplier;
          setStats((prev: PlayerStats) => {
            if (prev.buildings.length >= 16) {
              showToast('Sector capacity reached (16/16 structures)');
              return prev;
            }
            const nextStats = ProgressionService.placeBuilding(
              prev,
              type,
              name,
              x,
              z,
              description,
              costMult
            );
            if (!nextStats) {
              const cost = ProgressionService.getBuildingCoinCost(type, costMult);
              showToast(`Requires ${cost}c to construct ${name}`);
              return prev;
            }
            AudioService.playCoin();
            window.setTimeout(() => {
              managerRef.current?.updateStats(nextStats);
              managerRef.current?.refreshSanctuaryBuildings();
            }, 0);
            showToast(`Constructed ${name} at (${x}, ${z})`);
            return nextStats;
          });
        },
        onCosmicStateChange: (
          stage: CosmicStage,
          gIdx: number,
          sIdx: number,
          pIdx: number,
          lIdx: number,
          hIdx: number,
          flashOpacity: number
        ) => {
          setCosmicStage(stage);
          if (stage === 'playing') {
            setIsInfographicExpanded(false);
            setIsOpticsOpen(false);
          }
          setSelectedGalaxyIdx(gIdx);
          setSelectedStarIdx(sIdx);
          setSelectedPlanetIdx(pIdx);
          setSelectedLandingIdx(lIdx);
          setSelectedCapyHeroIdx(hIdx);
          setBigBangFlashOpacity(flashOpacity);
          if (managerRef.current) {
            setSnakeTelemetry(managerRef.current.getCapySnakeTelemetry());
            if (managerRef.current.cosmicBuilder) {
              setSimStats(managerRef.current.cosmicBuilder.getSimulationStats());
              setCosmicSimInfo(managerRef.current.cosmicBuilder.getCosmicSimTelemetry());
            }
          }
        },
        onUniverseScaleChange: (scaleInfo: UniverseScaleTelemetry) => {
          setUniverseScale(scaleInfo);
        },
        onOrbitTelemetryChange: (telemetry: OrbitTelemetry) => {
          setOrbitTelemetry(telemetry);
        },
        onZoomThumbnailUpdated: (bandId: UniverseScaleBandId, dataUrl: string) => {
          setLiveZoomThumbnails((prev) =>
            prev[bandId] === dataUrl ? prev : { ...prev, [bandId]: dataUrl }
          );
        },
        onZoomThumbnailsReset: () => {
          setLiveZoomThumbnails({});
        },
        onForestSpecimenDiscovered: (specimenId, label) => {
          const alreadyHas = discoveredSpecimensRef.current.includes(specimenId);
          setStats((prev) => ProgressionService.discoverForestSpecimen(prev, specimenId).stats);
          if (!alreadyHas) {
            const nextCount = Math.min(
              FOREST_MICRO_SPECIMENS.length,
              discoveredSpecimensRef.current.length + 1
            );
            showToast(`Sticker Found: ${label} (${nextCount}/${FOREST_MICRO_SPECIMENS.length})`);
            AudioService.playScaleCardChime('microscopic');
          }
        },
        onCapytorioChange: (snap: CapytorioUiSnapshot) => {
          publishCapytorioSnap(snap);
        },
        onCapytorioFactorySaved: (serialized, immediate = false) => {
          const baseStats = ProgressionService.loadStats();
          const next: PlayerStats = { ...baseStats, capytorioFactory: serialized };
          statsRef.current = next;
          if (immediate) {
            ProgressionService.saveStats(next);
          } else {
            ProgressionService.scheduleSaveStats(next);
          }
          managerRef.current?.updateStats(next);
          setStats(next);
        },
        onCapytorioStarterTutorialUpdate: (snap) => {
          setStarterTutorialSnap(snap.status === 'idle' ? null : snap);
        },
        onSimLabSnapshot: (snap) => {
          setSimLabSnap(snap && snap.active ? snap : null);
        },
        onAnatomyExplorerStateChange: (active, subsystem) => {
          setIsAnatomyExplorerActive(active);
          setSelectedAnatomySubsystem(subsystem);
          if (active) {
            setCapytorioPointerHoverActive(false);
            if (capytorioDragRef.current.active) {
              const wasBatch = capytorioDragRef.current.batchStarted;
              const prevMode = capytorioDragRef.current.mode;
              capytorioDragRef.current.active = false;
              capytorioDragRef.current.mode = 'none';
              capytorioDragRef.current.placedAny = false;
              capytorioDragRef.current.batchStarted = false;
              capytorioDragRef.current.prevGx = null;
              capytorioDragRef.current.prevGz = null;
              capytorioDragRef.current.placedCount = 0;
              capytorioDragRef.current.reorientedCount = 0;
              capytorioDragRef.current.lassoGridPoints = [];
              capytorioDragRef.current.lassoScreenPoints = [];
              setCapytorioSelectionOverlay(null);
              if (managerRef.current) {
                if (prevMode === 'smart_belt' || prevMode === 'reorient_belt') {
                  managerRef.current.endCapytorioSmartBeltDrag();
                }
                if (wasBatch) {
                  managerRef.current.commitCapytorioHistoryBatch();
                }
              }
            }
            anatomyDragModeRef.current = 'none';
            pointerGestureRef.current.pointerId = null;
            releaseCanvasPointerCapture();
            setTouchVisual((prev) => (prev.active ? { ...prev, active: false } : prev));
            if (managerRef.current) {
              managerRef.current.pointerTargetX = null;
            }
            // Re-sync held keyboard WASD camera panning while zeroing stale touch-joystick moveInput;
            // intentionally keep pinchDist/pinchMidX/pinchMidY intact so ongoing 2-finger pinch-in continues smoothly.
            if (syncMoveInputRef.current) {
              syncMoveInputRef.current();
            } else if (managerRef.current) {
              managerRef.current.moveInput.x = 0;
              managerRef.current.moveInput.z = 0;
            }
          } else {
            organsDropdownCollapsedRef.current = false;
            setIsOrgansMenuPinned(false);
            setIsOrgansMenuOpen(false);
            anatomyDragModeRef.current = 'none';
            pointerGestureRef.current.pointerId = null;
            pointerGestureRef.current.pinchDist = null;
            pointerGestureRef.current.pinchMidX = null;
            pointerGestureRef.current.pinchMidY = null;
            releaseCanvasPointerCapture();
            setTouchVisual((prev) => (prev.active ? { ...prev, active: false } : prev));
          }
        },
      }
    );
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to initialize 3D graphics context.';
        setWebglError(message);
        return;
      }

      if (cancelled) {
        manager.dispose();
        return;
      }

      managerRef.current = manager;
      (window as unknown as { __capyManager?: PlayStyleManager }).__capyManager = manager;
      manager.applyProceduralConfig(proceduralConfigRef.current, true);
      if (firstRunSetupOpenRef.current) {
        manager.setCruiseVelocity(0);
      }
      try {
        if (sessionStorage.getItem('capy_return_to_surface') === '1') {
          sessionStorage.removeItem('capy_return_to_surface');
          manager.setCosmicStage('playing');
        }
      } catch {
        // Ignore sessionStorage restrictions
      }
      const savedWindowOnBoot = initialWindowStateRef.current;
      if (
        savedWindowOnBoot?.ufoBoarded &&
        savedWindowOnBoot.ufoSiteId &&
        savedWindowOnBoot.ufoSiteId === manager.currentMode &&
        manager.cosmicStage === 'playing' &&
        typeof savedWindowOnBoot.ufoAirPosX === 'number' &&
        typeof savedWindowOnBoot.ufoAirPosY === 'number' &&
        typeof savedWindowOnBoot.ufoAirPosZ === 'number'
      ) {
        manager.restoreBoardedUfoFlightState({
          siteId: savedWindowOnBoot.ufoSiteId,
          airPosX: savedWindowOnBoot.ufoAirPosX,
          airPosY: savedWindowOnBoot.ufoAirPosY,
          airPosZ: savedWindowOnBoot.ufoAirPosZ,
          airYaw: savedWindowOnBoot.ufoAirYaw ?? 0,
        });
      }
      if (manager.cosmicBuilder) {
        setSimStats(manager.cosmicBuilder.getSimulationStats());
        setCosmicSimInfo(manager.cosmicBuilder.getCosmicSimTelemetry());
      }
      setSnakeTelemetry(manager.getCapySnakeTelemetry());
      setUniverseScale(manager.getUniverseScaleTelemetry());
      setGpuTelemetry(manager.getGpuEngineTelemetry());
      setPerfLog(manager.getPerformanceLogSnapshot());
      publishCapytorioSnap(manager.getCapytorioSnapshot());

      const initialHash = readCurrentWindowHashRoute();
      if (initialHash?.kind === 'simlab') {
        setAllFeaturesUnlocked(true);
        setActiveMode('capytorio');
        if (initialHash.suiteId && initialHash.testSlug) {
          setSimLabInitialSuiteId(initialHash.suiteId);
          void manager
            .launchCapytorioSimLabTest(initialHash.suiteId, initialHash.testSlug)
            .catch((err) => console.error('[SimLab] Deep link launch failed:', err));
        } else {
          setSimLabInitialSuiteId(initialHash.suiteId ?? null);
          setCapytorioPediaEntryId(CAPYPEDIA_SIMLAB_ENTRY_ID);
          setIsPediaOpen(true);
        }
      }

      let animFrameId = 0;
      let lastTime = performance.now();
      let uiSyncAccum = 0;
      let paceTimerId: number | null = null;
      let activeFenceSync: WebGLSync | null = null;
      let modalWakeParity = 0;
      const glCtx =
        manager.isSoftwareGl &&
        typeof manager.renderer.getContext === 'function'
          ? (manager.renderer.getContext() as WebGL2RenderingContext | null)
          : null;

      const cancelScheduledFrame = () => {
        if (animFrameId !== 0) {
          window.cancelAnimationFrame(animFrameId);
          animFrameId = 0;
        }
        if (paceTimerId !== null) {
          window.clearTimeout(paceTimerId);
          paceTimerId = null;
        }
        if (activeFenceSync && glCtx && !glCtx.isContextLost()) {
          glCtx.deleteSync(activeFenceSync);
          activeFenceSync = null;
        }
      };

      const isFullLoopPaused = () =>
        isGamePausedRef.current && manager.getActiveTopLevelGame() !== 'capytorio';

      const scheduleNextFrame = (didDrawGl: boolean) => {
        if (cancelled || isFullLoopPaused() || isBackgroundSuspendedRef.current) return;
        if (!manager.isSoftwareGl) {
          animFrameId = window.requestAnimationFrame(animate);
          return;
        }
        const delayMs =
          modalOpenRef.current || menuOpenRef.current
            ? 45
            : manager.cosmicStage === 'playing'
              ? 80
              : 45;
        if (
          didDrawGl &&
          glCtx &&
          typeof glCtx.fenceSync === 'function' &&
          !glCtx.isContextLost()
        ) {
          const sync = glCtx.fenceSync(glCtx.SYNC_GPU_COMMANDS_COMPLETE, 0);
          glCtx.flush();
          if (sync) {
            activeFenceSync = sync;
            const fenceStartMs = performance.now();
            const poll = () => {
              if (
                cancelled ||
                isFullLoopPaused() ||
                isBackgroundSuspendedRef.current ||
                glCtx.isContextLost()
              ) {
                if (activeFenceSync === sync && !glCtx.isContextLost()) {
                  glCtx.deleteSync(sync);
                }
                activeFenceSync = null;
                paceTimerId = null;
                return;
              }
              const state = glCtx.getSyncParameter(sync, glCtx.SYNC_STATUS);
              const timedOut = performance.now() - fenceStartMs >= 220;
              if (state === glCtx.UNSIGNALED && !timedOut) {
                paceTimerId = window.setTimeout(poll, 5);
              } else {
                glCtx.deleteSync(sync);
                if (activeFenceSync === sync) activeFenceSync = null;
                paceTimerId = window.setTimeout(() => {
                  paceTimerId = null;
                  if (!cancelled && !isFullLoopPaused() && !isBackgroundSuspendedRef.current) {
                    animFrameId = window.requestAnimationFrame(animate);
                  }
                }, delayMs);
              }
            };
            paceTimerId = window.setTimeout(poll, 5);
            return;
          }
        }
        paceTimerId = window.setTimeout(() => {
          paceTimerId = null;
          if (!cancelled && !isFullLoopPaused() && !isBackgroundSuspendedRef.current) {
            animFrameId = window.requestAnimationFrame(animate);
          }
        }, delayMs);
      };

      let firstFrameRendered = false;

      const syncBackgroundSuspension = (forceFocused: boolean = false) => {
        if (cancelled) return;
        const docFocus = readDocumentFocusState();
        const effectiveWindowFocused = forceFocused
          ? true
          : isWindowFocusedRef.current && docFocus.documentHasFocus;
        const allowInteractivePause = manager.getActiveTopLevelGame() === 'capytorio';
        const fullManualPause = isGamePausedRef.current && !allowInteractivePause;
        const suspendMode = resolveSuspensionMode({
          isManuallyPaused: isGamePausedRef.current,
          allowInteractivePause,
          isDocumentHidden: docFocus.visibilityState === 'hidden',
          isEmbeddedIframe: isEmbeddedIframeRef.current,
          isWindowFocused: effectiveWindowFocused,
          firstFrameRendered,
        });
        const shouldSuspend = suspendMode !== 'none';
        isBackgroundSuspendedRef.current = shouldSuspend;
        manager.setCapytorioSimulationPaused(isGamePausedRef.current && allowInteractivePause);
        if (shouldSuspend || fullManualPause) {
          cancelScheduledFrame();
          manager.setPaused(true, {
            releaseResources: suspendMode === 'deep' || fullManualPause,
          });
        } else {
          manager.setPaused(false);
          lastTime = performance.now();
          uiSyncAccum = 0;
          if (animFrameId === 0 && paceTimerId === null) {
            animFrameId = window.requestAnimationFrame(animate);
          }
        }
      };
      syncBackgroundSuspensionRef.current = () => syncBackgroundSuspension(false);

      const animate = (now: number) => {
        animFrameId = 0;
        if (cancelled || isFullLoopPaused() || isBackgroundSuspendedRef.current) return;
        if (manager.isSoftwareGl && (modalOpenRef.current || menuOpenRef.current)) {
          lastTime = now;
          modalWakeParity ^= 1;
          if (mountRef.current) {
            mountRef.current.style.opacity = modalWakeParity ? '0.999' : '1';
          }
          scheduleNextFrame(false);
          return;
        }
        if (
          manager.isSoftwareGl &&
          mountRef.current &&
          mountRef.current.style.opacity !== '' &&
          mountRef.current.style.opacity !== '1'
        ) {
          mountRef.current.style.opacity = '1';
        }

        // Hardware Max FPS Frame Limiter (prevents burning unneeded GPU cycles on 120/144Hz panels)
        const maxFpsCap = manager.performanceLog.maxFpsLimit;
        if (!manager.isSoftwareGl && maxFpsCap > 0) {
          const targetIntervalMs = 1000 / maxFpsCap;
          const elapsedMs = now - lastTime;
          if (elapsedMs < targetIntervalMs - 1.75) {
            scheduleNextFrame(false);
            return;
          }
        }

        const rawDtSec = Math.max(0.001, (now - lastTime) / 1000);
        const dt = Math.min(0.1, rawDtSec);
        lastTime = now;
        uiSyncAccum += dt;

        manager.tick(dt, rawDtSec);
        if (
          capytorioDragRef.current.active &&
          (capytorioDragRef.current.mode === 'select_box' ||
            capytorioDragRef.current.mode === 'select_lasso')
        ) {
          syncActiveCapytorioSelectionDragRef.current(manager);
        }

        if (!firstFrameRendered) {
          firstFrameRendered = true;
          syncBackgroundSuspension();
          if (isBackgroundSuspendedRef.current) {
            return;
          }
        }

        if (uiSyncAccum >= 0.35) {
          uiSyncAccum = 0;
          if (manager.cosmicStage !== 'playing') {
            if (manager.cosmicBuilder) {
              setSimStats(manager.cosmicBuilder.getSimulationStats());
              setCosmicSimInfo(manager.cosmicBuilder.getCosmicSimTelemetry());
            }
          } else {
            setPhysicsTelemetry(manager.getPhysicsTelemetry());
          }
          setGpuTelemetry(manager.getGpuEngineTelemetry());
          setSnakeTelemetry(manager.getCapySnakeTelemetry());
          setPerfLog(manager.getPerformanceLogSnapshot());
          syncUrlHash(false);
          const ufoSnap = manager.getPersistedUfoFlightState();
          const ufoSig = ufoSnap.ufoBoarded
            ? `1:${ufoSnap.ufoSiteId}:${Math.round(ufoSnap.ufoAirPosX ?? 0)}:${Math.round(ufoSnap.ufoAirPosY ?? 0)}:${Math.round(ufoSnap.ufoAirPosZ ?? 0)}`
            : '0';
          if (ufoSig !== lastPersistedUfoSigRef.current) {
            lastPersistedUfoSigRef.current = ufoSig;
            flushWindowUiStateRef.current();
          }
        }

        scheduleNextFrame(true);
      };

      suspendAnimLoopRef.current = cancelScheduledFrame;
      resumeAnimLoopRef.current = () => {
        if (cancelled || isFullLoopPaused() || isBackgroundSuspendedRef.current) return;
        lastTime = performance.now();
        uiSyncAccum = 0;
        if (animFrameId === 0 && paceTimerId === null) {
          animFrameId = window.requestAnimationFrame(animate);
        }
      };

      if (!isFullLoopPaused()) {
        if (isGamePausedRef.current) {
          manager.setCapytorioSimulationPaused(true);
        }
        animFrameId = window.requestAnimationFrame(animate);
      } else {
        manager.gpuEngine?.render();
        firstFrameRendered = true;
        manager.setPaused(true);
      }

      const handleResize = () => {
        if (!mountRef.current || !managerRef.current) return;
        managerRef.current.handleResize(
          mountRef.current.clientWidth,
          mountRef.current.clientHeight
        );
      };

      const heldMoveKeys = new Set<string>();
      const syncMoveInput = () => {
        if (!managerRef.current) return;
        const up = heldMoveKeys.has('w') || heldMoveKeys.has('arrowup');
        const down = heldMoveKeys.has('s') || heldMoveKeys.has('arrowdown');
        const left = heldMoveKeys.has('a') || heldMoveKeys.has('arrowleft');
        const right = heldMoveKeys.has('d') || heldMoveKeys.has('arrowright');
        managerRef.current.moveInput.z = (down ? 1 : 0) - (up ? 1 : 0);
        managerRef.current.moveInput.x = (right ? 1 : 0) - (left ? 1 : 0);
      };
      syncMoveInputRef.current = syncMoveInput;
      const clearHeldInputs = () => {
        heldMoveKeys.clear();
        isSpaceHeldRef.current = false;
        managerRef.current?.getCapytorioController()?.setBoopHeld(false);
        managerRef.current?.getCapytorioController()?.setVehicleFireHeld(false);
        if (managerRef.current) {
          managerRef.current.moveInput.x = 0;
          managerRef.current.moveInput.z = 0;
          managerRef.current.isJumping = false;
        }
      };
      clearHeldInputsRef.current = clearHeldInputs;

      const handleKeyDown = (e: KeyboardEvent) => {
        if (!managerRef.current) return;
        const target = e.target;
        const docFocus = readDocumentFocusState();
        if (
          !canRequestProgrammaticFocus({
            hasWindowFocus: isWindowFocusedRef.current,
            documentHasFocus: docFocus.documentHasFocus,
            visibilityState: docFocus.visibilityState,
          })
        ) {
          return;
        }
        if (isEditableKeyboardTarget(target)) {
          if (e.key.toLowerCase() === 'escape' && target instanceof HTMLElement) {
            target.blur();
          }
          return;
        }
        if (
          !canProcessGameKeyboardEvent({
            hasWindowFocus: isWindowFocusedRef.current,
            documentHasFocus: docFocus.documentHasFocus,
            visibilityState: docFocus.visibilityState,
            target,
          })
        ) {
          return;
        }
        if (
          (e.ctrlKey || e.metaKey) &&
          !e.repeat &&
          e.key.toLowerCase() === 'f' &&
          isPediaOpenRef.current
        ) {
          e.preventDefault();
          setPediaSearchFocusNonce((n) => n + 1);
          return;
        }
        if (
          (e.ctrlKey || e.metaKey) &&
          !e.repeat &&
          e.key.toLowerCase() === 'f' &&
          managerRef.current.currentMode === 'capytorio' &&
          managerRef.current.cosmicStage === 'playing' &&
          !modalOpenRef.current &&
          !menuOpenRef.current &&
          !firstRunSetupOpenRef.current
        ) {
          e.preventDefault();
          const curDrawer = capytorioDrawerTabRef.current;
          if (curDrawer === 'none' || curDrawer === 'inspect') {
            setCapytorioDrawerTab('inventory');
          }
          setCapytorioSearchFocusNonce((n) => n + 1);
          return;
        }
        const key = e.key.toLowerCase();
        const isCapytorioPlayingForKeys =
          managerRef.current.currentMode === 'capytorio' &&
          managerRef.current.cosmicStage === 'playing' &&
          !managerRef.current.isAnatomyExplorerActive();
        if (
          key === 'escape' &&
          !e.repeat &&
          capytorioGraphsOpenRef.current
        ) {
          e.preventDefault();
          setCapytorioGraphsOpen(false);
          return;
        }
        if (
          isCapytorioPlayingForKeys &&
          e.shiftKey &&
          (e.code === 'Space' || key === ' ') &&
          !e.repeat &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          !modalOpenRef.current &&
          !firstRunSetupOpenRef.current
        ) {
          e.preventDefault();
          toggleGamePause();
          return;
        }
        if (
          key === 'p' &&
          !e.repeat &&
          !e.shiftKey &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          !modalOpenRef.current &&
          !firstRunSetupOpenRef.current
        ) {
          e.preventDefault();
          if (isCapytorioPlayingForKeys) {
            handleToggleCapytorioGraphs();
          } else {
            toggleGamePause();
          }
          return;
        }
        if (isFullLoopPaused()) {
          if (key === 'escape' && !e.repeat) {
            e.preventDefault();
            setGamePaused(false);
          }
          return;
        }
        const overlayBlockingMovement =
          modalOpenRef.current || menuOpenRef.current || firstRunSetupOpenRef.current;
        const inCapytorioActive =
          managerRef.current.currentMode === 'capytorio' &&
          managerRef.current.cosmicStage === 'playing' &&
          !modalOpenRef.current &&
          !menuOpenRef.current &&
          !firstRunSetupOpenRef.current &&
          !managerRef.current.isAnatomyExplorerActive();
        if (!overlayBlockingMovement) {
          if (
            key === 'w' ||
            key === 'arrowup' ||
            key === 's' ||
            key === 'arrowdown' ||
            key === 'a' ||
            key === 'arrowleft' ||
            key === 'd' ||
            key === 'arrowright'
          ) {
            if (key.startsWith('arrow')) {
              e.preventDefault();
            }
            heldMoveKeys.add(key);
            syncMoveInput();
          }
          if (key === ' ') {
            if (managerRef.current.isAnatomyExplorerActive()) {
              e.preventDefault();
            } else {
              isSpaceHeldRef.current = true;
              if (managerRef.current.isUfoAirFlightActive()) {
                if (!e.repeat) {
                  e.preventDefault();
                  managerRef.current.landAirFlightUfo();
                }
              } else {
                const spaceCapSnap = inCapytorioActive
                  ? managerRef.current.getCapytorioSnapshot()
                  : null;
                if (spaceCapSnap?.embarkedVehicle) {
                  e.preventDefault();
                  const ctrl = managerRef.current.getCapytorioController();
                  ctrl?.setVehicleFireHeld(true);
                  if (!e.repeat) {
                    ctrl?.fireVehicleManual();
                  }
                } else if (spaceCapSnap?.nearestBoopDog) {
                  e.preventDefault();
                  const ctrl = managerRef.current.getCapytorioController();
                  ctrl?.setBoopHeld(true);
                  if (!e.repeat) {
                    const res = ctrl?.fireHeroWeaponOrBoop();
                    if (res?.fellBackToBoop) {
                      showToast('Boop!');
                    }
                  }
                } else {
                  const clipActiveNow =
                    inCapytorioActive &&
                    spaceCapSnap?.clipboard.toolState !== 'off';
                  if (clipActiveNow) {
                    e.preventDefault();
                  } else {
                    managerRef.current.isJumping = true;
                  }
                }
              }
            }
          }
        }

        if (
          e.key === 'Tab' &&
          inCapytorioActive &&
          !e.repeat &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          capytorioDrawerTabRef.current === 'none'
        ) {
          const tabSnap = managerRef.current.getCapytorioSnapshot();
          if (tabSnap && !tabSnap.embarkedVehicle && !tabSnap.embarkedTrain) {
            e.preventDefault();
            managerRef.current.getCapytorioController()?.cycleHeroWeaponSlot();
            return;
          }
        }

        if (e.key === 'Alt') {
          if (inCapytorioActive && !e.repeat && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
            altTapCandidateRef.current = true;
          }
          return;
        }
        altTapCandidateRef.current = false;

        if ((e.key === 'Shift' || (key === 'q' && !inCapytorioActive)) && !e.repeat) {
          if (
            !managerRef.current.isUfoAirFlightActive() &&
            !managerRef.current.isAnatomyExplorerActive()
          ) {
            managerRef.current.triggerDash();
          }
        }
        if (
          (key === 'c' || e.key === 'Control') &&
          !e.repeat &&
          !managerRef.current.isAnatomyExplorerActive()
        ) {
          managerRef.current.triggerGroundPound();
        }
        if (
          key === 'o' &&
          !e.repeat &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          !modalOpenRef.current &&
          !menuOpenRef.current &&
          !firstRunSetupOpenRef.current &&
          managerRef.current.cosmicStage === 'playing' &&
          !managerRef.current.getUniverseScaleTelemetry().active
        ) {
          e.preventDefault();
          handleOpenOrToggleOrgansMenuRef.current();
          return;
        }
        if (
          key === 'm' &&
          !e.repeat &&
          !modalOpenRef.current &&
          !menuOpenRef.current &&
          !firstRunSetupOpenRef.current
        ) {
          if (inCapytorioActive) {
            e.preventDefault();
            const active = managerRef.current.toggleCapytorioRemoteView();
            showToast(
              active
                ? 'Remote View Active · Press M or Esc to return'
                : 'Returned to Capybara'
            );
            return;
          }
          setFreeMouselookActive(!isFreeMouselookRef.current);
        }
        if (inCapytorioActive) {
          const capyRt = getLoadedCapytorioRuntime();
          const curCapytorioSnap = managerRef.current.getCapytorioSnapshot();
          if (
            (e.ctrlKey || e.metaKey) &&
            !e.repeat &&
            (key === 'z' || key === 'y')
          ) {
            e.preventDefault();
            if (key === 'y' || e.shiftKey) {
              const res = managerRef.current.redoCapytorioAction();
              showToast(res.ok ? `Redid: ${res.label}` : 'Nothing to redo');
            } else {
              const res = managerRef.current.undoCapytorioAction();
              showToast(res.ok ? `Undid: ${res.label}` : 'Nothing to undo');
            }
            return;
          }
          if (key === 'enter' && !e.repeat) {
            if (curCapytorioSnap?.clipboard.toolState === 'paste') {
              e.preventDefault();
              const res = managerRef.current.placeCapytorioBlueprintAtPositionedGhost();
              if (res.message) showToast(res.message);
              return;
            }
            if (curCapytorioSnap?.railGhostLocked) {
              e.preventDefault();
              const res = managerRef.current.confirmCapytorioRailGhost();
              if (res.message) showToast(res.message);
              return;
            }
            const tag = (target as HTMLElement | null)?.tagName;
            if (
              tag === 'BUTTON' ||
              tag === 'A' ||
              tag === 'SUMMARY' ||
              tag === 'SELECT' ||
              tag === 'INPUT' ||
              tag === 'TEXTAREA'
            ) {
              return;
            }
            if (
              curCapytorioSnap?.beltPlanner &&
              curCapytorioSnap.beltPlanner.mode !== 'off' &&
              (curCapytorioSnap.beltPlanner.hasRoutePreview ||
                curCapytorioSnap.beltPlanner.hasCleanupPreview)
            ) {
              e.preventDefault();
              const res = managerRef.current.confirmCapytorioBeltPlanner(
                e.shiftKey ? true : undefined
              );
              if (res.message) showToast(res.message);
              return;
            }
            const wasEmbarked = Boolean(
              curCapytorioSnap?.embarkedVehicle || curCapytorioSnap?.embarkedTrain
            );
            const toggled =
              managerRef.current.getCapytorioController()?.toggleVehicleEmbark() ?? false;
            if (toggled) {
              e.preventDefault();
              const afterSnap = managerRef.current.getCapytorioSnapshot();
              showToast(
                wasEmbarked
                  ? 'Disembarked onto dry ground'
                  : afterSnap?.embarkedTrain
                    ? 'Boarded train — W/S Throttle · A/D Switch · [G] Couple · [V] Decouple · [Enter] Exit'
                    : 'Boarded vehicle — WASD Drive · [Space] Fire · [Enter] Exit'
              );
              return;
            }
          }
          if (key === 'g' && !e.repeat && !e.ctrlKey && !e.metaKey) {
            if (curCapytorioSnap?.embarkedTrain) {
              e.preventDefault();
              const res = managerRef.current.coupleCapytorioTrain();
              if (res.message) showToast(res.message);
              return;
            }
            const tool = curCapytorioSnap?.selectedTool;
            if (
              tool === 'rail' ||
              tool === 'rail_ramp' ||
              tool === 'rail_support' ||
              tool === 'rail_signal' ||
              tool === 'rail_chain_signal'
            ) {
              e.preventDefault();
              const nextLayer = managerRef.current.toggleCapytorioRailLayer();
              showToast(
                nextLayer === 'elevated'
                  ? 'Rail Layer: Elevated Viaduct'
                  : 'Rail Layer: Ground Track'
              );
              return;
            }
          }
          if ((e.ctrlKey || e.metaKey) && !e.repeat && (key === 'c' || key === 'x' || key === 'v')) {
            e.preventDefault();
            const curClip = curCapytorioSnap?.clipboard;
            if (key === 'c') {
              managerRef.current.setCapytorioClipboardMode('select_copy', curClip?.selectionShape);
              showToast('Copy tool — drag Box/Lasso or click a building');
            } else if (key === 'x') {
              managerRef.current.setCapytorioClipboardMode('select_cut', curClip?.selectionShape);
              showToast('Cut tool — drag Box/Lasso or click a building to move');
            } else if (key === 'v') {
              const activated = managerRef.current.activateLastCapytorioBlueprint();
              if (activated) {
                const nextClip = managerRef.current.getCapytorioSnapshot()?.clipboard;
                showToast(
                  `Paste ready (${nextClip?.count ?? 0}) — position ghost then click Place [Enter]`
                );
              } else {
                showToast('Blueprint library empty — use Copy or Cut first');
              }
            }
            return;
          }
          if (e.altKey && !e.ctrlKey && !e.metaKey && !e.repeat && key === 'd') {
            e.preventDefault();
            const curClip = curCapytorioSnap?.clipboard;
            managerRef.current.setCapytorioClipboardMode(
              'select_deconstruct',
              curClip?.selectionShape
            );
            showToast('Deconstruct tool — toggle Buildings, Trees, or Ground items and drag');
            return;
          }
          if (e.altKey && !e.ctrlKey && !e.metaKey && !e.repeat && key === 'b') {
            e.preventDefault();
            const curMode = curCapytorioSnap?.beltPlanner?.mode ?? 'off';
            const next = managerRef.current.setCapytorioBeltPlannerMode(
              curMode === 'off' ? 'route' : 'off'
            );
            showToast(
              next === 'route'
                ? 'Belt Planner: click Start (tile, belt, or machine) then End goal'
                : 'Belt Planner closed'
            );
            return;
          }
          if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.repeat && key === 'f') {
            e.preventDefault();
            setCapytorioMapSearchOpen(true);
            setCapytorioMapSearchPanelMode((prev) =>
              prev === 'minimized' ? lastExpandedMapSearchModeRef.current : prev
            );
            return;
          }
          if (key >= '0' && key <= '9') {
            const idx = key === '0' ? 9 : parseInt(key, 10) - 1;
            const snapTools = curCapytorioSnap?.recentTools ?? [];
            const machineTool = snapTools[idx] ?? capyRt?.CAPYTORIO_HOTBAR_ORDER[idx];
            if (machineTool) {
              lastCapytorioMachineRef.current = machineTool;
              managerRef.current.setCapytorioTool(machineTool);
            }
          } else if (key === 'r' && !e.repeat) {
            const snapBefore = curCapytorioSnap;
            if (snapBefore?.beltPlanner?.mode === 'route') {
              const bias = managerRef.current.cycleCapytorioBeltPlannerElbow();
              if (bias) {
                showToast(`Belt route elbow preference: ${bias.toUpperCase()}`);
                return;
              }
            }
            if (
              snapBefore &&
              (snapBefore.railGhostLocked ||
                snapBefore.hasRailPlannerPreview ||
                snapBefore.railPreviewSegments > 0)
            ) {
              const dir16 = managerRef.current.rotateCapytorioRailPlannerTarget(e.shiftKey);
              if (typeof dir16 === 'number') {
                const labels = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
                showToast(`Rail heading: ${labels[((dir16 % 16) + 16) % 16]}`);
                return;
              }
            }
            const curClip = snapBefore?.clipboard;
            const isRailTool =
              snapBefore?.selectedTool === 'rail' ||
              snapBefore?.selectedTool === 'rail_ramp' ||
              snapBefore?.selectedTool === 'rail_support' ||
              snapBefore?.selectedTool === 'rail_signal' ||
              snapBefore?.selectedTool === 'rail_chain_signal';
            const holdingPlaceable = Boolean(
              snapBefore &&
                curClip?.toolState === 'off' &&
                snapBefore.selectedTool !== 'none' &&
                snapBefore.selectedTool !== 'mine' &&
                snapBefore.selectedTool !== 'inspect' &&
                snapBefore.selectedTool !== 'demolish' &&
                capyRt?.resolveCapytorioPlaceableSpec(snapBefore.selectedTool)
            );
            const nextDir = managerRef.current.rotateCapytorioDirection(e.shiftKey);
            const snapAfter = managerRef.current.getCapytorioSnapshot();
            if (curClip?.toolState === 'paste') {
              showToast(e.shiftKey ? 'Rotated blueprint 90° CCW' : 'Rotated blueprint 90° CW');
            } else if (curClip && curClip.toolState !== 'off') {
              // Selection tools do not rotate placed machines
            } else if (isRailTool && snapAfter) {
              showToast(`Rail Heading ${snapAfter.railDir16}/16`);
            } else if (!holdingPlaceable && snapBefore?.inspectedMachine) {
              const dirNames = ['North', 'East', 'South', 'West'];
              const mSpec = capyRt?.CAPYTORIO_MACHINE_SPECS[snapBefore.inspectedMachine.type];
              showToast(`Rotated ${mSpec?.shortName ?? snapBefore.inspectedMachine.type}: ${dirNames[nextDir]}`);
            } else {
              const dirNames = ['North', 'East', 'South', 'West'];
              showToast(`Orientation: ${dirNames[nextDir]}`);
            }
          } else if (key === 'x' && !e.repeat) {
            const cur = curCapytorioSnap?.selectedTool;
            managerRef.current.setCapytorioTool(
              cur === 'demolish' ? lastCapytorioMachineRef.current : 'demolish'
            );
          } else if (key === 'q' && !e.repeat) {
            const picked = managerRef.current.pipetteCapytorioAtCursor();
            if (picked.picked && picked.tool !== 'mine') {
              lastCapytorioMachineRef.current = picked.tool;
            }
            showToast(picked.label);
          } else if (key === 'h' && !e.repeat) {
            const flippedRes = managerRef.current.flipCapytorioBuilding('horizontal');
            if (flippedRes) {
              if (!flippedRes.ok) {
                showToast(flippedRes.reason ?? `Cannot flip ${flippedRes.label ?? 'entity'}`);
              } else if (flippedRes.target === 'blueprint') {
                showToast('Flipped blueprint horizontally');
              } else {
                showToast(
                  `Flipped ${flippedRes.label ?? 'building'} horizontally${flippedRes.mixingWarning ? ' — fluid mixing warning! Flush to reconnect' : ''}`
                );
              }
            }
          } else if (key === 'home' && !e.repeat) {
            managerRef.current.returnToCapytorioBeacon();
            showToast('Returned to Survey Beacon (0, 0)');
          } else if (key === 'b' && !e.repeat) {
            setCapytorioDrawerTab((prev) => (prev === 'blueprints' ? 'none' : 'blueprints'));
          } else if (key === 'f' && !e.repeat) {
            const insp = curCapytorioSnap?.inspectedMachine;
            const loadable =
              insp &&
              (insp.type === 'furnace' ||
                insp.type === 'assembler' ||
                insp.type === 'lab' ||
                insp.type === 'boiler' ||
                insp.type === 'generator' ||
                insp.variantItemId === 'burner_mining_drill' ||
                insp.variantItemId === 'burner_inserter');
            if (loadable) {
              const moved = managerRef.current.insertInputsCapytorioMachine(insp.gx, insp.gz, 4);
              const shortName = capyRt?.CAPYTORIO_MACHINE_SPECS[insp.type].shortName ?? insp.type;
              showToast(
                moved > 0
                  ? `Loaded +${moved} inputs into ${shortName}`
                  : 'No matching pocket fuel/inputs available to load'
              );
            } else {
              const picked = managerRef.current.pickupCapytorioBeltOrFloorAtCursorOrHero();
              if (picked.total > 0) {
                const leadName = picked.items[0]
                  ? (capyRt?.getCapytorioItemMeta(picked.items[0].item).name ?? picked.items[0].item)
                  : 'items';
                showToast(
                  `Picked up +${picked.total} ${leadName}${picked.items.length > 1 ? '…' : ''} from ${picked.source === 'floor' ? 'ground' : 'belt'}`
                );
              } else {
                showToast('Point at a belt to pick up items or click a machine to load [F]');
              }
            }
          } else if (key === 'e' && !e.repeat) {
            if (managerRef.current.isUfoAirFlightActive()) {
              managerRef.current.landAirFlightUfo();
            } else {
              const act = managerRef.current.mineOrPickupCapytorioAtCursorOrHero();
              if (act.kind === 'belt_pickup' || act.kind === 'floor_pickup') {
                const itemName = act.itemId
                  ? (capyRt?.getCapytorioItemMeta(act.itemId).name ?? act.itemId)
                  : 'items';
                showToast(
                  `Picked up +${act.total} ${itemName} from ${act.kind === 'floor_pickup' ? 'ground' : 'belt'}`
                );
              } else if (act.itemId) {
                const itemName = capyRt?.getCapytorioItemMeta(act.itemId).name ?? act.itemId;
                showToast(
                  act.kind === 'chop' || act.itemId === 'wood'
                    ? `Chopped tree (+${act.total} ${itemName}) — rolling log dropping Fresh oranges!`
                    : `Mined +${act.total} ${itemName}`
                );
              } else if (act.blockedReason) {
                showToast(act.blockedReason);
              } else if (!act.throttled) {
                showToast('Point or stand near a belt item or ore seam [E]');
              }
            }
          } else if (key === 'i' && !e.repeat) {
            setCapytorioDrawerTab((prev) => (prev === 'inventory' ? 'none' : 'inventory'));
          } else if (key === 'v' && !e.repeat) {
            if (e.shiftKey) {
              const nextCam = managerRef.current.toggleCapytorioCameraMode();
              updateGameSettings({ capytorioCameraMode: nextCam });
              showToast(
                nextCam === 'oblique'
                  ? 'Camera: Oblique Top-Down (Factorio View)'
                  : 'Camera: 3D Chase View'
              );
              return;
            }
            if (curCapytorioSnap?.embarkedTrain) {
              e.preventDefault();
              const res = managerRef.current.decoupleCapytorioTrain();
              if (res.message) showToast(res.message);
              return;
            }
            const flippedRes = managerRef.current.flipCapytorioBuilding('vertical');
            if (flippedRes) {
              if (!flippedRes.ok) {
                showToast(flippedRes.reason ?? `Cannot flip ${flippedRes.label ?? 'entity'}`);
              } else if (flippedRes.target === 'blueprint') {
                showToast('Flipped blueprint vertically');
              } else {
                showToast(
                  `Flipped ${flippedRes.label ?? 'building'} vertically${flippedRes.mixingWarning ? ' — fluid mixing warning! Flush to reconnect' : ''}`
                );
              }
            }
          }
        } else if (
          key === 'e' &&
          !e.repeat &&
          managerRef.current.cosmicStage === 'playing' &&
          !managerRef.current.seamlessZoomActive &&
          !modalOpenRef.current &&
          !menuOpenRef.current &&
          !firstRunSetupOpenRef.current &&
          managerRef.current.isUfoAirFlightActive()
        ) {
          e.preventDefault();
          managerRef.current.landAirFlightUfo();
        }
        if (key === '=' || key === '+' || key === ']') {
          managerRef.current.adjustZoom(0.18);
        }
        if (key === '-' || key === '_' || key === '[') {
          managerRef.current.adjustZoom(-0.18);
        }
        if (
          key === 'escape' &&
          inCapytorioActive &&
          !modalOpenRef.current &&
          !menuOpenRef.current &&
          !isTopBarVisibleRef.current &&
          capytorioDrawerTabRef.current === 'none' &&
          !isOrgansMenuOpenRef.current &&
          !managerRef.current.isAnatomyExplorerActive() &&
          managerRef.current.exitCapytorioRemoteView()
        ) {
          e.preventDefault();
          showToast('Returned to Capybara');
          return;
        }
        if (key === 'escape') {
          if (
            !modalOpenRef.current &&
            !menuOpenRef.current &&
            !isTopBarVisibleRef.current &&
            capytorioDrawerTabRef.current === 'none'
          ) {
            if (isOrgansMenuOpenRef.current) {
              organsDropdownCollapsedRef.current = true;
              setIsOrgansMenuPinned(false);
              setIsOrgansMenuOpen(false);
              return;
            }
            if (managerRef.current.isAnatomyExplorerActive()) {
              handleExitAnatomyExplorerRef.current();
              return;
            }
          }
          setFreeMouselookActive(false);
          if (managerRef.current.cancelCapytorioRailGhostPlanner()) { e.preventDefault(); showToast('Rail preview cancelled'); return; }
          if (managerRef.current.cancelCapytorioBeltPlanner()) { e.preventDefault(); showToast('Belt Planner cleared'); return; }
          managerRef.current.cancelBuildingPlacementGhost();
          if (
            managerRef.current.getCapytorioSnapshot() &&
            managerRef.current.getCapytorioSnapshot()!.clipboard.toolState !== 'off'
          ) {
            setCapytorioClipboardMoveMode(false);
            managerRef.current.clearCapytorioClipboard();
            setCapytorioSelectionOverlay(null);
          }
          if (capytorioDrawerTabRef.current !== 'none') {
            setCapytorioDrawerTab('none');
          }
          menuOpenRef.current = false;
          modalOpenRef.current = false;
          setIsScaleAtlasOpen(false);
          setIsOpticsOpen(false);
          setIsInfographicExpanded(false);
          setIsPerfLogOpen(false);
          setIsPrivacyOpen(false);
          setIsTermsOpen(false);
          setIsFeedbackOpen(false);
          closeCapytorioPedia();
          setIsSettingsOpen(false);
          setIsJsonEditorOpen(false);
          setIsTopBarVisible(false);
          setIsMenuOpen(false);
        }
      };

      const handleKeyUp = (e: KeyboardEvent) => {
        if (!managerRef.current) return;
        if (e.key === 'Alt') {
          if (altTapCandidateRef.current) {
            altTapCandidateRef.current = false;
            const docFocus = readDocumentFocusState();
            const inCapytorioActive =
              isWindowFocusedRef.current &&
              docFocus.documentHasFocus &&
              docFocus.visibilityState === 'visible' &&
              managerRef.current.currentMode === 'capytorio' &&
              managerRef.current.cosmicStage === 'playing' &&
              !modalOpenRef.current &&
              !menuOpenRef.current &&
              !firstRunSetupOpenRef.current &&
              !managerRef.current.isAnatomyExplorerActive();
            if (inCapytorioActive) {
              const nextAlt = managerRef.current.toggleCapytorioAltMode();
              showToast(nextAlt ? 'Alt-Mode ON — 3D Machine Icons' : 'Alt-Mode OFF');
            }
          }
          return;
        }
        const key = e.key.toLowerCase();
        if (heldMoveKeys.delete(key)) {
          syncMoveInput();
        }
        if (key === ' ') {
          isSpaceHeldRef.current = false;
          managerRef.current.isJumping = false;
          const ctrl = managerRef.current.getCapytorioController();
          ctrl?.setVehicleFireHeld(false);
          ctrl?.setBoopHeld(false);
        }
      };

      const handleWindowPointerDown = () => {
        altTapCandidateRef.current = false;
        const wasUnfocusedOrSuspended =
          !isWindowFocusedRef.current || isBackgroundSuspendedRef.current;
        isWindowFocusedRef.current = true;
        if (wasUnfocusedOrSuspended) {
          syncBackgroundSuspension(true);
        }
      };

      const handleWindowPointerUpOrCancel = (e: PointerEvent) => {
        const g = pointerGestureRef.current;
        if (g.pointerId !== e.pointerId) return;
        managerRef.current?.setCapytorioInspectDragActive(false);
        releaseCanvasPointerCapture();
        g.pointerId = null;
        anatomyDragModeRef.current = 'none';
        if (capytorioDragRef.current.active) {
          const wasBatch = capytorioDragRef.current.batchStarted;
          const prevMode = capytorioDragRef.current.mode;
          capytorioDragRef.current.active = false;
          capytorioDragRef.current.mode = 'none';
          capytorioDragRef.current.placedAny = false;
          capytorioDragRef.current.batchStarted = false;
          capytorioDragRef.current.prevGx = null;
          capytorioDragRef.current.prevGz = null;
          capytorioDragRef.current.placedCount = 0;
          capytorioDragRef.current.reorientedCount = 0;
          capytorioDragRef.current.lassoGridPoints = [];
          capytorioDragRef.current.lassoScreenPoints = [];
          setCapytorioSelectionOverlay(null);
          if (managerRef.current) {
            if (prevMode === 'smart_belt' || prevMode === 'reorient_belt') {
              managerRef.current.endCapytorioSmartBeltDrag();
            }
            if (wasBatch) {
              managerRef.current.commitCapytorioHistoryBatch();
            }
          }
        }
        if (syncMoveInputRef.current) {
          syncMoveInputRef.current();
        } else if (managerRef.current) {
          managerRef.current.moveInput.x = 0;
          managerRef.current.moveInput.z = 0;
          managerRef.current.pointerTargetX = null;
        }
        setTouchVisual((prev) => (prev.active ? { ...prev, active: false } : prev));
      };

      const handleWindowMouseMove = (e: MouseEvent) => {
        if (
          !isWindowFocusedRef.current ||
          !readDocumentFocusState().documentHasFocus ||
          !isFreeMouselookRef.current ||
          !managerRef.current ||
          gameSettingsRef.current.mouselookEnabled === false ||
          modalOpenRef.current ||
          menuOpenRef.current ||
          firstRunSetupOpenRef.current
        ) {
          return;
        }
        if (typeof document !== 'undefined' && document.pointerLockElement === mountRef.current) {
          managerRef.current.applyMouseLookDelta(e.movementX || 0, e.movementY || 0);
          return;
        }
        const last = freeMouseFallbackLastRef.current;
        if (last.x === null || last.y === null) {
          last.x = e.clientX;
          last.y = e.clientY;
          return;
        }
        const dx = e.clientX - last.x;
        const dy = e.clientY - last.y;
        last.x = e.clientX;
        last.y = e.clientY;
        if (dx !== 0 || dy !== 0) {
          managerRef.current.applyMouseLookDelta(dx, dy);
        }
      };

      const handlePointerLockChange = () => {
        if (typeof document === 'undefined') return;
        const lockedNow = document.pointerLockElement === mountRef.current;
        if (lockedNow) {
          wasPointerLockedRef.current = true;
          if (!isFreeMouselookRef.current) {
            isFreeMouselookRef.current = true;
            setIsFreeMouselook(true);
            managerRef.current?.setMouselookLocked(true);
          }
        } else if (wasPointerLockedRef.current) {
          wasPointerLockedRef.current = false;
          setFreeMouselookActive(false);
        }
      };

      const handleWindowFocus = () => {
        isWindowFocusedRef.current = true;
        syncBackgroundSuspension();
      };

      const handleWindowBlur = () => {
        isWindowFocusedRef.current = false;
        altTapCandidateRef.current = false;
        clearHeldInputs();
        stopMobileZoomHold();
        capytorioTouchHoldCtrlRef.current?.cancel();
        capytorioTouchHoldTargetRef.current = null;
        setTouchHoldVisual((prev) => (prev.active ? { ...prev, active: false } : prev));
        releaseCanvasPointerCapture();
        pointerGestureRef.current.pointerId = null;
        pointerGestureRef.current.pinchDist = null;
        pointerGestureRef.current.pinchMidX = null;
        pointerGestureRef.current.pinchMidY = null;
        anatomyDragModeRef.current = 'none';
        if (isFreeMouselookRef.current) {
          setFreeMouselookActive(false);
        }
        // Never call document.activeElement.blur() inside a window blur handler:
        // in Chromium cross-origin iframes (OOPIFs), calling .blur() during focus handoff
        // can bounce focus back into the iframe and prevent typing in the host page.
        syncBackgroundSuspension(false);
      };

      const handleDocumentVisibilityChange = () => {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
          syncUrlHash(true);
          flushWindowUiStateRef.current();
          ProgressionService.flushOnPageLifecycle(false);
          isWindowFocusedRef.current = false;
          altTapCandidateRef.current = false;
          clearHeldInputs();
          stopMobileZoomHold();
          capytorioTouchHoldCtrlRef.current?.cancel();
          capytorioTouchHoldTargetRef.current = null;
          setTouchHoldVisual((prev) => (prev.active ? { ...prev, active: false } : prev));
          releaseCanvasPointerCapture();
          if (isFreeMouselookRef.current) {
            setFreeMouselookActive(false);
          }
        } else {
          isWindowFocusedRef.current = readDocumentFocusState().documentHasFocus;
        }
        syncBackgroundSuspension();
      };

      const handleTouchStart = (e: TouchEvent) => {
        if (e.touches.length >= 2) {
          capytorioTouchHoldCtrlRef.current?.cancel();
          capytorioTouchHoldTargetRef.current = null;
          setTouchHoldVisual((prev) => (prev.active ? { ...prev, active: false } : prev));
        }
        if (e.touches.length === 2) {
          const dx = e.touches[0].clientX - e.touches[1].clientX;
          const dy = e.touches[0].clientY - e.touches[1].clientY;
          pointerGestureRef.current.pinchDist = Math.hypot(dx, dy);
          pointerGestureRef.current.pinchMidX =
            (e.touches[0].clientX + e.touches[1].clientX) * 0.5;
          pointerGestureRef.current.pinchMidY =
            (e.touches[0].clientY + e.touches[1].clientY) * 0.5;
          if (capytorioDragRef.current.active) {
            const wasBatch = capytorioDragRef.current.batchStarted;
            const prevMode = capytorioDragRef.current.mode;
            capytorioDragRef.current.active = false;
            capytorioDragRef.current.mode = 'none';
            capytorioDragRef.current.placedAny = false;
            capytorioDragRef.current.batchStarted = false;
            capytorioDragRef.current.placedCount = 0;
            capytorioDragRef.current.reorientedCount = 0;
            setCapytorioSelectionOverlay(null);
            if (managerRef.current) {
              if (prevMode === 'smart_belt' || prevMode === 'reorient_belt') {
                managerRef.current.endCapytorioSmartBeltDrag();
              } else if (prevMode === 'linear_build_drag' || prevMode === 'tile_paint_drag') {
                managerRef.current.endCapytorioLinearOrTileDrag();
              }
              if (wasBatch) {
                managerRef.current.commitCapytorioHistoryBatch();
              }
            }
          }
        }
      };
      const handleTouchMove = (e: TouchEvent) => {
        if (
          e.touches.length === 2 &&
          pointerGestureRef.current.pinchDist !== null &&
          managerRef.current
        ) {
          const dx = e.touches[0].clientX - e.touches[1].clientX;
          const dy = e.touches[0].clientY - e.touches[1].clientY;
          const newDist = Math.hypot(dx, dy);
          const delta = (newDist - pointerGestureRef.current.pinchDist) * 0.004;
          managerRef.current.adjustZoom(delta);
          if (pointerGestureRef.current.pinchDist === null) {
            return;
          }
          pointerGestureRef.current.pinchDist = newDist;
          const newMidX = (e.touches[0].clientX + e.touches[1].clientX) * 0.5;
          const newMidY = (e.touches[0].clientY + e.touches[1].clientY) * 0.5;
          if (
            managerRef.current.isAnatomyExplorerActive() &&
            pointerGestureRef.current.pinchMidX !== null &&
            pointerGestureRef.current.pinchMidY !== null
          ) {
            managerRef.current.panAnatomyCamera(
              newMidX - pointerGestureRef.current.pinchMidX,
              newMidY - pointerGestureRef.current.pinchMidY
            );
          }
          pointerGestureRef.current.pinchMidX = newMidX;
          pointerGestureRef.current.pinchMidY = newMidY;
        }
      };
      const handleTouchEnd = () => {
        pointerGestureRef.current.pinchDist = null;
        pointerGestureRef.current.pinchMidX = null;
        pointerGestureRef.current.pinchMidY = null;
      };
      const handleWheel = (e: WheelEvent) => {
        if (!managerRef.current) return;
        e.preventDefault();
        const zoomDelta = -e.deltaY * 0.0012;
        managerRef.current.adjustZoom(zoomDelta);
        if (isBackgroundSuspendedRef.current && !isFullLoopPaused()) {
          managerRef.current.renderImmediateFrame(0.016);
        }
        setUniverseScale(managerRef.current.getUniverseScaleTelemetry());
      };

      const webglCanvasEl = containerEl.querySelector('canvas');
      const handleWebGlContextLost = (e: Event) => {
        e.preventDefault();
        if (!cancelled) {
          setIsWebGlContextLost(true);
        }
      };
      const handleWebGlContextRestored = () => {
        if (!cancelled) {
          setIsWebGlContextLost(false);
        }
      };
      webglCanvasEl?.addEventListener('webglcontextlost', handleWebGlContextLost, false);
      webglCanvasEl?.addEventListener('webglcontextrestored', handleWebGlContextRestored, false);

      containerEl.addEventListener('touchstart', handleTouchStart, { passive: true });
      containerEl.addEventListener('touchmove', handleTouchMove, { passive: true });
      containerEl.addEventListener('touchend', handleTouchEnd, { passive: true });
      containerEl.addEventListener('touchcancel', handleTouchEnd, { passive: true });
      containerEl.addEventListener('wheel', handleWheel, { passive: false });

      const handleHashChange = () => {
        const mgr = managerRef.current;
        if (!mgr || typeof window === 'undefined') return;
        if (NativeBridge.consumeSilentSentinelHashchange()) {
          syncUrlHash(true);
          return;
        }
        const rawHash = window.location.hash;
        if (rawHash === lastSyncedUrlHashRef.current) return;
        const parsed = parseUrlHashRoute(rawHash);
        if (!parsed) return;
        closeAllTopBarDrawers();
        mgr.exitAnatomyExplorer(true);
        setIsAnatomyExplorerActive(false);
        isAnatomyCutawayVisibleRef.current = false;
        setIsAnatomyCutawayVisible(false);
        setIsOrgansMenuPinned(false);
        setSelectedAnatomySubsystem('overview');
        if (parsed.kind === 'simlab') {
          setAllFeaturesUnlocked(true);
          setActiveMode('capytorio');
          if (parsed.suiteId && parsed.testSlug) {
            setSimLabInitialSuiteId(parsed.suiteId);
            setIsPediaOpen(false);
            void mgr
              .launchCapytorioSimLabTest(parsed.suiteId, parsed.testSlug)
              .catch((err) => console.error('[SimLab] Hash launch failed:', err));
          } else {
            setSimLabInitialSuiteId(parsed.suiteId ?? null);
            setCapytorioPediaEntryId(CAPYPEDIA_SIMLAB_ENTRY_ID);
            setIsPediaOpen(true);
          }
          return;
        }
        if (mgr.isSimLabSandboxActive()) {
          mgr.exitCapytorioSimLabSandbox({ restoreMode: false });
        }
        if (parsed.kind === 'factory') {
          setAllFeaturesUnlocked(true);
          setActiveMode('capytorio');
          if (
            parsed.visualTheme &&
            gameSettingsRef.current.capytorioVisualTheme !== parsed.visualTheme
          ) {
            updateGameSettings({ capytorioVisualTheme: parsed.visualTheme });
          }
          if (parsed.openBlueprintLibrary) {
            setIsBountiesOpen(false);
            setIsJsonEditorOpen(false);
            setIsDebugReportOpen(false);
            setIsFirstRunSetupOpen(false);
            setCapytorioMapSearchOpen(false);
            setCapytorioGraphsOpen(false);
            mgr.exitCapytorioRemoteView();
            setIsCapytorioRemoteViewOpen(false);
            setCapytorioDrawerTab('blueprints');
          }
        } else if (parsed.kind === 'forest') {
          setAllFeaturesUnlocked(true);
          setActiveMode(parsed.subMode);
        }
        mgr.applyUrlHashRoute(parsed);
        setUniverseScale(mgr.getUniverseScaleTelemetry());
        if (parsed.kind === 'factory') {
          void mgr.ensureCapytorioLoaded().then(() => {
            if (cancelled || !managerRef.current) return;
            const snap = managerRef.current.getCapytorioSnapshot();
            if (snap) publishCapytorioSnap(snap);
          });
        }
        syncUrlHash(true);
      };

      const handlePageLeaveFlushHash = () => {
        syncUrlHash(true);
        flushWindowUiStateRef.current();
        ProgressionService.flushOnPageLifecycle(true);
      };
      const unregisterBeforeUnloadFlush = ProgressionService.registerBeforeUnloadFlush(() => {
        syncUrlHash(true);
        flushWindowUiStateRef.current();
        managerRef.current?.flushCapytorioAutosave();
      });

      syncUrlHash(true);

      window.addEventListener('resize', handleResize);
      window.addEventListener('keydown', handleKeyDown);
      window.addEventListener('keyup', handleKeyUp);
      window.addEventListener('pointerdown', handleWindowPointerDown, true);
      window.addEventListener('pointerup', handleWindowPointerUpOrCancel);
      window.addEventListener('pointercancel', handleWindowPointerUpOrCancel);
      window.addEventListener('mousemove', handleWindowMouseMove);
      window.addEventListener('focus', handleWindowFocus);
      window.addEventListener('blur', handleWindowBlur);
      window.addEventListener('hashchange', handleHashChange);
      window.addEventListener('pagehide', handlePageLeaveFlushHash);
      window.addEventListener('beforeunload', handlePageLeaveFlushHash);
      document.addEventListener('pointerlockchange', handlePointerLockChange);
      document.addEventListener('visibilitychange', handleDocumentVisibilityChange);

      cleanupFn = () => {
        unregisterBeforeUnloadFlush();
        clearHeldInputs();
        releaseCanvasPointerCapture();
        clearHeldInputsRef.current = null;
        syncMoveInputRef.current = null;
        syncBackgroundSuspensionRef.current = null;
        suspendAnimLoopRef.current = null;
        resumeAnimLoopRef.current = null;
        isBackgroundSuspendedRef.current = false;
        cancelScheduledFrame();
        webglCanvasEl?.removeEventListener('webglcontextlost', handleWebGlContextLost, false);
        webglCanvasEl?.removeEventListener('webglcontextrestored', handleWebGlContextRestored, false);
        containerEl.removeEventListener('touchstart', handleTouchStart);
        containerEl.removeEventListener('touchmove', handleTouchMove);
        containerEl.removeEventListener('touchend', handleTouchEnd);
        containerEl.removeEventListener('touchcancel', handleTouchEnd);
        containerEl.removeEventListener('wheel', handleWheel);
        window.removeEventListener('resize', handleResize);
        window.removeEventListener('keydown', handleKeyDown);
        window.removeEventListener('keyup', handleKeyUp);
        window.removeEventListener('pointerdown', handleWindowPointerDown, true);
        window.removeEventListener('pointerup', handleWindowPointerUpOrCancel);
        window.removeEventListener('pointercancel', handleWindowPointerUpOrCancel);
        window.removeEventListener('mousemove', handleWindowMouseMove);
        window.removeEventListener('focus', handleWindowFocus);
        window.removeEventListener('blur', handleWindowBlur);
        window.removeEventListener('hashchange', handleHashChange);
        window.removeEventListener('pagehide', handlePageLeaveFlushHash);
        window.removeEventListener('beforeunload', handlePageLeaveFlushHash);
        document.removeEventListener('pointerlockchange', handlePointerLockChange);
        document.removeEventListener('visibilitychange', handleDocumentVisibilityChange);
        const winRef = window as unknown as { __capyManager?: PlayStyleManager };
        if (winRef.__capyManager === manager) {
          delete winRef.__capyManager;
        }
        manager.dispose();
        managerRef.current = null;
      };
    };

    let bootRaf = 0;
    bootRaf = window.requestAnimationFrame(() => {
      bootRaf = 0;
      if (!cancelled) {
        void bootEngine().catch((err) => {
          if (cancelled) return;
          const message =
            err instanceof Error
              ? err.message
              : 'Unable to initialize the 3D engine.';
          setWebglError(message);
        });
      }
    });

    return () => {
      cancelled = true;
      if (bootRaf !== 0) {
        window.cancelAnimationFrame(bootRaf);
        bootRaf = 0;
      }
      cleanupFn?.();
    };
  }, []);

  useEffect(() => {
    managerRef.current?.updateStats(stats);
  }, [stats]);

  useEffect(() => {
    managerRef.current?.setAllFeaturesUnlocked(allFeaturesUnlocked);
  }, [allFeaturesUnlocked]);

  useEffect(() => {
    if (!capytorioClipboardMoveMode) return;
    const sync = () => {
      if (capytorioUiStore.getSnapshot()?.clipboard.toolState === 'off') {
        setCapytorioClipboardMoveMode(false);
      }
    };
    sync();
    return capytorioUiStore.subscribe(sync);
  }, [capytorioUiStore, capytorioClipboardMoveMode]);

  useEffect(() => {
    if (!capytorioPasteConfigMode) return;
    const sync = () => {
      if (!capytorioUiStore.getSnapshot()?.entitySettingsClipboard) {
        setCapytorioPasteConfigMode(false);
      }
    };
    sync();
    return capytorioUiStore.subscribe(sync);
  }, [capytorioUiStore, capytorioPasteConfigMode]);

  useEffect(() => {
    const ctrl = createLongPressController({
      delayMs: 450,
      feedbackDelayMs: CAPYTORIO_LONG_PRESS_FEEDBACK_DELAY_MS,
      moveTolerancePx: CAPYTORIO_LONG_PRESS_MOVE_TOLERANCE_PX,
      onFeedbackChange: (holding) => {
        const target = capytorioTouchHoldTargetRef.current;
        if (holding && target) {
          setTouchHoldVisual({ active: true, x: target.clientX, y: target.clientY });
        } else {
          setTouchHoldVisual((prev) => (prev.active ? { ...prev, active: false } : prev));
        }
      },
      onTrigger: () => {
        const target = capytorioTouchHoldTargetRef.current;
        const mgr = managerRef.current;
        capytorioTouchHoldTargetRef.current = null;
        setTouchHoldVisual((prev) => (prev.active ? { ...prev, active: false } : prev));
        if (!target || !mgr || pointerGestureRef.current.pinchDist !== null) return;
        capytorioTouchHoldConsumedRef.current = true;
        if (mgr.hasCapytorioDemolishableAtNdc(target.ndcX, target.ndcY)) {
          if (mgr.handleCapytorioDragDemolish(target.ndcX, target.ndcY)) {
            showToast('Demolished building');
          }
        } else {
          const hit = mgr.raycastCapytorioGridFloat(target.ndcX, target.ndcY);
          if (hit) {
            const mined = mgr.mineCapytorioTileAt(hit.gx, hit.gz);
            if (mined) {
              const rt = getLoadedCapytorioRuntime();
              const itemName = rt ? rt.getCapytorioItemMeta(mined).name : mined;
              showToast(`Mined ${itemName}`);
            }
          }
        }
      },
    });
    capytorioTouchHoldCtrlRef.current = ctrl;
    return () => {
      ctrl.dispose();
      capytorioTouchHoldCtrlRef.current = null;
      capytorioTouchHoldTargetRef.current = null;
    };
  }, [showToast]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!managerRef.current) return;
    if (shouldCapturePointerOnCanvasDown(isEmbeddedIframeRef.current, e.pointerType)) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
        activePointerCaptureIdRef.current = e.pointerId;
      } catch {
        // Ignore pointer capture errors on synthetic events
      }
    }

    const pointerType =
      e.pointerType === 'touch' || e.pointerType === 'pen' ? e.pointerType : 'mouse';
    if (e.isPrimary) {
      pointerGestureRef.current.pinchDist = null;
      pointerGestureRef.current.pinchMidX = null;
      pointerGestureRef.current.pinchMidY = null;
    }
    pointerGestureRef.current.pointerId = e.pointerId;
    pointerGestureRef.current.pointerType = pointerType;
    pointerGestureRef.current.button = e.button;
    pointerGestureRef.current.originX = e.clientX;
    pointerGestureRef.current.originY = e.clientY;
    pointerGestureRef.current.lastX = e.clientX;
    pointerGestureRef.current.lastY = e.clientY;
    pointerGestureRef.current.startTime = performance.now();
    pointerGestureRef.current.maxDist = 0;

    capytorioDragRef.current.active = false;
    capytorioDragRef.current.mode = 'none';
    capytorioDragRef.current.placedAny = false;
    capytorioDragRef.current.batchStarted = false;
    capytorioDragRef.current.prevGx = null;
    capytorioDragRef.current.prevGz = null;
    capytorioDragRef.current.placedCount = 0;
    capytorioDragRef.current.reorientedCount = 0;
    capytorioDragRef.current.lassoGridPoints = [];
    capytorioDragRef.current.lassoScreenPoints = [];

    if (managerRef.current.isAnatomyExplorerActive()) {
      const panGesture =
        e.button === 2 ||
        e.button === 1 ||
        e.shiftKey ||
        anatomyDragToolRef.current === 'pan';
      anatomyDragModeRef.current = panGesture ? 'pan' : 'orbit';
      if (e.button === 1 || e.button === 2) {
        e.preventDefault();
      }
      return;
    }
    anatomyDragModeRef.current = 'none';

    if (
      managerRef.current.currentMode === 'capytorio' &&
      managerRef.current.cosmicStage === 'playing' &&
      !managerRef.current.getUniverseScaleTelemetry().active
    ) {
      const rect = e.currentTarget.getBoundingClientRect();
      const ndcX = rect.width > 0 ? ((e.clientX - rect.left) / rect.width) * 2 - 1 : 0;
      const ndcY = rect.height > 0 ? -((e.clientY - rect.top) / rect.height) * 2 + 1 : 0;
      const cSnap = managerRef.current.getCapytorioSnapshot();
      if (!cSnap) return;
      const clipState = cSnap.clipboard.toolState;

      // Alt + Left-Click anywhere opens Capytoriopedia directly on the clicked tile/entity
      if (e.button === 0 && e.altKey) {
        altTapCandidateRef.current = false;
        e.preventDefault();
        capytorioDragRef.current.active = true;
        capytorioDragRef.current.mode = 'open_pedia';
        capytorioDragRef.current.originNdcX = ndcX;
        capytorioDragRef.current.originNdcY = ndcY;
        return;
      }

      // Factorio Shift + Right-Click copies entity settings; Shift + Left-Click pastes entity settings
      // Touch/mobile Paste Config mode also routes plain primary taps directly to paste_settings
      if (
        clipState === 'off' &&
        capytorioPasteConfigModeRef.current &&
        e.button === 0 &&
        cSnap.entitySettingsClipboard
      ) {
        e.preventDefault();
        capytorioDragRef.current.active = true;
        capytorioDragRef.current.mode = 'paste_settings';
        capytorioDragRef.current.originNdcX = ndcX;
        capytorioDragRef.current.originNdcY = ndcY;
        return;
      }

      if (clipState === 'off' && e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.button === 2) {
          e.preventDefault();
          capytorioDragRef.current.active = true;
          capytorioDragRef.current.mode = 'copy_settings';
          capytorioDragRef.current.originNdcX = ndcX;
          capytorioDragRef.current.originNdcY = ndcY;
          return;
        }
        if (e.button === 0 && !managerRef.current.isCapytorioRailToolSelected()) {
          e.preventDefault();
          capytorioDragRef.current.active = true;
          capytorioDragRef.current.mode = 'paste_settings';
          capytorioDragRef.current.originNdcX = ndcX;
          capytorioDragRef.current.originNdcY = ndcY;
          return;
        }
      }

      // Clipboard Copy/Cut/Paste gesture routing (allows moving via Move mode, Right/Middle drag,
      // Space+drag, or dragging outside the blueprint ghost footprint in Paste mode)
      if (clipState !== 'off') {
        const hasLockedPasteAnchor = cSnap.clipboard.pasteAnchor !== null;
        const hitPad = pointerType === 'mouse' ? 0 : 1;
        const canDragGhostDirectly = pointerType !== 'mouse' || hasLockedPasteAnchor;
        const hitInsideGhost =
          clipState === 'paste' && e.button === 0 && canDragGhostDirectly
            ? managerRef.current.isNdcInsideCapytorioBlueprint(ndcX, ndcY, hitPad)
            : false;
        const clipAction = resolveCapytorioClipboardPointerAction({
          clipState,
          selectionShape: cSnap.clipboard.selectionShape,
          button: e.button,
          clipboardMoveMode: capytorioClipboardMoveModeRef.current,
          isSpaceHeld: isSpaceHeldRef.current,
          hitInsideBlueprintGhost: hitInsideGhost,
          pointerType,
          hasLockedPasteAnchor,
        });

        if (clipAction === 'clipboard_move') {
          if (e.button === 1 || e.button === 2) {
            e.preventDefault();
          }
          capytorioDragRef.current.active = true;
          capytorioDragRef.current.mode = 'clipboard_move';
          capytorioDragRef.current.originNdcX = ndcX;
          capytorioDragRef.current.originNdcY = ndcY;
          if (pointerType !== 'mouse') {
            setTouchVisual({
              active: true,
              originX: e.clientX,
              originY: e.clientY,
              currentX: e.clientX,
              currentY: e.clientY,
            });
          }
          return;
        }

        if (clipAction === 'stamp_blueprint') {
          const stampRes = managerRef.current.beginCapytorioBlueprintStampDrag(ndcX, ndcY);
          if (stampRes.ok) {
            capytorioDragRef.current.active = true;
            capytorioDragRef.current.mode = 'stamp_blueprint';
            capytorioDragRef.current.originNdcX = ndcX;
            capytorioDragRef.current.originNdcY = ndcY;
            capytorioDragRef.current.placedAny = stampRes.applied > 0;
            return;
          }
        }

        if (clipAction === 'position_blueprint') {
          capytorioDragRef.current.active = true;
          capytorioDragRef.current.mode = 'position_blueprint';
          capytorioDragRef.current.originNdcX = ndcX;
          capytorioDragRef.current.originNdcY = ndcY;
          managerRef.current.setCapytorioBlueprintAnchorFromNdc(ndcX, ndcY);
          return;
        }

        if (clipAction === 'paste_tap_or_move') {
          capytorioDragRef.current.active = true;
          capytorioDragRef.current.mode = 'paste_tap_or_move';
          capytorioDragRef.current.originNdcX = ndcX;
          capytorioDragRef.current.originNdcY = ndcY;
          return;
        }

        if (clipAction === 'select_box' || clipAction === 'select_lasso') {
          const hit = managerRef.current.raycastCapytorioGridFloat(ndcX, ndcY);
          if (hit) {
            const clipMode: 'copy' | 'cut' | 'deconstruct' =
              clipState === 'select_deconstruct'
                ? 'deconstruct'
                : clipState === 'select_cut'
                  ? 'cut'
                  : 'copy';
            capytorioDragRef.current.active = true;
            capytorioDragRef.current.mode = clipAction;
            capytorioDragRef.current.clipMode = clipMode;
            capytorioDragRef.current.originNdcX = ndcX;
            capytorioDragRef.current.originNdcY = ndcY;
            capytorioDragRef.current.currentNdcX = ndcX;
            capytorioDragRef.current.currentNdcY = ndcY;
            capytorioDragRef.current.startGx = hit.gx;
            capytorioDragRef.current.startGz = hit.gz;
            capytorioDragRef.current.startFGx = hit.fGx;
            capytorioDragRef.current.startFGz = hit.fGz;
            capytorioDragRef.current.lastGx = hit.gx;
            capytorioDragRef.current.lastGz = hit.gz;
            capytorioDragRef.current.lastFGx = hit.fGx;
            capytorioDragRef.current.lastFGz = hit.fGz;
            capytorioDragRef.current.lastPreviewGx = null;
            capytorioDragRef.current.lastPreviewGz = null;
            capytorioDragRef.current.worldMoved = false;
            capytorioDragRef.current.lassoGridPoints = [{ gx: hit.fGx, gz: hit.fGz }];
            capytorioDragRef.current.lassoScreenPoints = [{ x: e.clientX, y: e.clientY }];
            return;
          }
        }
      }

      if (clipState === 'off') {
        const beltPlanMode = cSnap.beltPlanner?.mode ?? 'off';
        if (beltPlanMode !== 'off') {
          if (pointerType === 'mouse' && e.button === 2) {
            if (managerRef.current.cancelCapytorioBeltPlanner()) {
              pointerGestureRef.current.pointerId = null;
              showToast('Belt Planner cleared');
              return;
            }
          }
          if (
            beltPlanMode === 'route' &&
            (pointerType !== 'mouse' || e.button === 0)
          ) {
            const hit = managerRef.current.raycastCapytorioGridFloat(ndcX, ndcY);
            if (hit) {
              capytorioDragRef.current.active = true;
              capytorioDragRef.current.mode = 'belt_route';
              capytorioDragRef.current.originNdcX = ndcX;
              capytorioDragRef.current.originNdcY = ndcY;
              capytorioDragRef.current.currentNdcX = ndcX;
              capytorioDragRef.current.currentNdcY = ndcY;
              capytorioDragRef.current.startGx = hit.gx;
              capytorioDragRef.current.startGz = hit.gz;
              capytorioDragRef.current.lastGx = hit.gx;
              capytorioDragRef.current.lastGz = hit.gz;
              capytorioDragRef.current.placedAny = false;
              capytorioDragRef.current.worldMoved = false;
              return;
            }
          }
          if (
            beltPlanMode === 'cleanup' &&
            (pointerType !== 'mouse' || e.button === 0)
          ) {
            const hit = managerRef.current.raycastCapytorioGridFloat(ndcX, ndcY);
            if (hit) {
              const selShape = cSnap.clipboard.selectionShape === 'lasso' ? 'select_lasso' : 'select_box';
              capytorioDragRef.current.active = true;
              capytorioDragRef.current.mode = selShape;
              capytorioDragRef.current.clipMode = 'deconstruct';
              capytorioDragRef.current.originNdcX = ndcX;
              capytorioDragRef.current.originNdcY = ndcY;
              capytorioDragRef.current.currentNdcX = ndcX;
              capytorioDragRef.current.currentNdcY = ndcY;
              capytorioDragRef.current.startGx = hit.gx;
              capytorioDragRef.current.startGz = hit.gz;
              capytorioDragRef.current.startFGx = hit.fGx;
              capytorioDragRef.current.startFGz = hit.fGz;
              capytorioDragRef.current.lastGx = hit.gx;
              capytorioDragRef.current.lastGz = hit.gz;
              capytorioDragRef.current.lastFGx = hit.fGx;
              capytorioDragRef.current.lastFGz = hit.fGz;
              capytorioDragRef.current.lastPreviewGx = null;
              capytorioDragRef.current.lastPreviewGz = null;
              capytorioDragRef.current.worldMoved = false;
              capytorioDragRef.current.lassoGridPoints = [{ gx: hit.fGx, gz: hit.fGz }];
              capytorioDragRef.current.lassoScreenPoints = [{ x: e.clientX, y: e.clientY }];
              return;
            }
          }
        }
        if (e.button === 1) {
          e.preventDefault();
        }
        const curTool = cSnap.selectedTool;
        const cameraMode = managerRef.current.getCapytorioCameraMode();
        const isUfoAirFlight = managerRef.current.isUfoAirFlightActive();
        const isDrivingVehicleOrTrain = Boolean(cSnap.embarkedVehicle || cSnap.embarkedTrain);
        const isSmartDragTool =
          beltPlanMode === 'off' &&
          (managerRef.current.isCapytorioBeltToolSelected() ||
            managerRef.current.isCapytorioUndergroundBeltToolSelected() ||
            managerRef.current.isCapytorioUndergroundPipeToolSelected() ||
            managerRef.current.isCapytorioElectricPoleToolSelected() ||
            managerRef.current.isCapytorioPipeToolSelected() ||
            managerRef.current.isCapytorioRailToolSelected());
        const isSurfaceTileTool =
          beltPlanMode === 'off' && managerRef.current.isCapytorioSurfaceTileToolSelected();
        const isLinearBuildTool =
          beltPlanMode === 'off' && managerRef.current.isCapytorioLinearBuildToolSelected();
        const hasActiveRailPreview = Boolean(
          cSnap.hasRailPlannerPreview || cSnap.railPreviewSegments > 0
        );
        const hasDemolishableAtCursor =
          pointerType === 'mouse' && e.button === 2 && cameraMode === 'oblique' && !isUfoAirFlight
            ? managerRef.current.hasCapytorioDemolishableAtNdc(ndcX, ndcY)
            : false;
        const canStartBeltReorient =
          beltPlanMode === 'off' &&
          cameraMode === 'oblique' &&
          !isUfoAirFlight &&
          !isDrivingVehicleOrTrain &&
          e.button === 0 &&
          (curTool === 'mine' || curTool === 'inspect')
            ? managerRef.current.canStartCapytorioBeltReorientDragAtNdc(ndcX, ndcY, true).ok
            : false;

        // Multi-pointer touch hold-to-mine/demolish in Hand/Demolish oblique mode:
        // Feeding every touch pointerdown lets activePointers.size > 1 cancel immediately on pinch/2-finger pan.
        if (
          pointerType === 'touch' &&
          cameraMode === 'oblique' &&
          !isUfoAirFlight &&
          !isDrivingVehicleOrTrain &&
          (curTool === 'mine' || curTool === 'demolish')
        ) {
          const holdCtrl = capytorioTouchHoldCtrlRef.current;
          if (holdCtrl) {
            if (holdCtrl.getActivePointerCount() === 0) {
              capytorioTouchHoldConsumedRef.current = false;
              capytorioTouchHoldTargetRef.current = {
                ndcX,
                ndcY,
                clientX: e.clientX,
                clientY: e.clientY,
              };
            }
            holdCtrl.onPointerDown({
              pointerId: e.pointerId,
              pointerType,
              button: e.button,
              clientX: e.clientX,
              clientY: e.clientY,
              altKey: e.altKey,
              isPrimary: e.isPrimary,
            });
          }
        }

        const pointerMode = resolveCapytorioCanvasPointerMode({
          pointerType,
          button: e.button,
          cameraMode,
          selectedTool: curTool,
          isSmartDragTool,
          isLinearBuildTool,
          isSurfaceTileTool,
          touchBuildDragEnabled: capytorioTouchBuildDragRef.current,
          canStartBeltReorient,
          hasActiveRailPreview,
          hasDemolishableAtCursor,
          isUfoAirFlightActive: isUfoAirFlight,
          isDrivingVehicleOrTrain,
          mouselookEnabled: gameSettingsRef.current.mouselookEnabled !== false,
        });

        if (pointerMode === 'cancel_rail_preview') {
          if (managerRef.current.cancelCapytorioRailGhostPlanner()) {
            pointerGestureRef.current.pointerId = null;
            return;
          }
        } else if (pointerMode === 'demolish') {
          capytorioDragRef.current.active = true;
          capytorioDragRef.current.mode = 'demolish';
          capytorioDragRef.current.originNdcX = ndcX;
          capytorioDragRef.current.originNdcY = ndcY;
          return;
        } else if (pointerMode === 'smart_belt') {
          if (managerRef.current.beginCapytorioSmartBeltDrag(ndcX, ndcY, true, e.shiftKey)) {
            capytorioDragRef.current.active = true;
            capytorioDragRef.current.mode = 'smart_belt';
            capytorioDragRef.current.originNdcX = ndcX;
            capytorioDragRef.current.originNdcY = ndcY;
            return;
          }
        } else if (pointerMode === 'reorient_belt') {
          if (managerRef.current.beginCapytorioSmartBeltDrag(ndcX, ndcY, false)) {
            capytorioDragRef.current.active = true;
            capytorioDragRef.current.mode = 'reorient_belt';
            capytorioDragRef.current.originNdcX = ndcX;
            capytorioDragRef.current.originNdcY = ndcY;
            return;
          }
        } else if (
          pointerMode === 'linear_build_drag' ||
          pointerMode === 'tile_paint_drag'
        ) {
          if (managerRef.current.beginCapytorioLinearOrTileDrag(ndcX, ndcY, pointerMode)) {
            capytorioDragRef.current.active = true;
            capytorioDragRef.current.mode = pointerMode;
            capytorioDragRef.current.originNdcX = ndcX;
            capytorioDragRef.current.originNdcY = ndcY;
            capytorioDragRef.current.placedAny = false;
            capytorioDragRef.current.placedCount = 0;
            return;
          }
        }
      }
    }

    if (managerRef.current.getPlacementGhostState().active) {
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        managerRef.current.updateBuildingPlacementGhostFromNdc(ndcX, ndcY);
      }
      return;
    }

    const isCapytorioPlaying =
      managerRef.current.currentMode === 'capytorio' &&
      managerRef.current.cosmicStage === 'playing' &&
      !managerRef.current.getUniverseScaleTelemetry().active;
    const useMouseDragMouselook = shouldUseCanvasMouseDragMouselook({
      pointerType,
      button: e.button,
      mouselookEnabled: gameSettingsRef.current.mouselookEnabled !== false,
      isCapytorioPlaying,
      capytorioCameraMode: managerRef.current.getCapytorioCameraMode(),
    });
    if (!useMouseDragMouselook && pointerType !== 'mouse') {
      setTouchVisual({
        active: true,
        originX: e.clientX,
        originY: e.clientY,
        currentX: e.clientX,
        currentY: e.clientY,
      });
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (
      anatomyDragModeRef.current !== 'none' &&
      pointerGestureRef.current.pointerId === e.pointerId &&
      managerRef.current
    ) {
      const g = pointerGestureRef.current;
      const stepDx = e.clientX - g.lastX;
      const stepDy = e.clientY - g.lastY;
      g.lastX = e.clientX;
      g.lastY = e.clientY;
      const dist = Math.hypot(e.clientX - g.originX, e.clientY - g.originY);
      if (dist > g.maxDist) g.maxDist = dist;
      if (g.pinchDist !== null) return;
      if (e.shiftKey || anatomyDragModeRef.current === 'pan') {
        managerRef.current.panAnatomyCamera(stepDx, stepDy);
      } else {
        managerRef.current.orbitAnatomyCamera(stepDx, stepDy);
      }
      return;
    }

    if (managerRef.current && managerRef.current.getPlacementGhostState().active) {
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        managerRef.current.updateBuildingPlacementGhostFromNdc(ndcX, ndcY);
      }
      if (pointerGestureRef.current.pointerId !== e.pointerId) return;
      const gGhost = pointerGestureRef.current;
      const dGhost = Math.hypot(e.clientX - gGhost.originX, e.clientY - gGhost.originY);
      if (dGhost > gGhost.maxDist) gGhost.maxDist = dGhost;
      return;
    }

    if (
      managerRef.current &&
      managerRef.current.currentMode === 'capytorio' &&
      managerRef.current.cosmicStage === 'playing' &&
      !managerRef.current.isSeamlessZoomActive() &&
      !managerRef.current.isAnatomyExplorerActive()
    ) {
      let rect = cachedCanvasRectRef.current;
      if (!rect || rect.width <= 0 || rect.height <= 0) {
        const measured = e.currentTarget.getBoundingClientRect();
        rect = {
          left: measured.left,
          top: measured.top,
          width: measured.width,
          height: measured.height,
        };
        if (rect.width > 0 && rect.height > 0) {
          cachedCanvasRectRef.current = rect;
        }
      }
      if (rect.width > 0 && rect.height > 0) {
        if (e.pointerType === 'touch') {
          capytorioTouchHoldCtrlRef.current?.onPointerMove({
            pointerId: e.pointerId,
            clientX: e.clientX,
            clientY: e.clientY,
          });
        }
        const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        if (e.pointerType === 'mouse') {
          setCapytorioPointerHoverActive((prev) => (prev ? prev : true));
        }
        managerRef.current.updateCapytorioHoverFromNdc(ndcX, ndcY);

        const cDrag = capytorioDragRef.current;
        const g = pointerGestureRef.current;
        if (cDrag.active && g.pointerId === e.pointerId) {
          const dist = Math.hypot(e.clientX - g.originX, e.clientY - g.originY);
          if (dist > g.maxDist) g.maxDist = dist;

          if (cDrag.mode === 'clipboard_move' || cDrag.mode === 'paste_tap_or_move') {
            const dxMove = e.clientX - g.originX;
            const dyMove = e.clientY - g.originY;
            const moveThreshold = cDrag.mode === 'paste_tap_or_move' ? 10 : 6;
            if (dist >= moveThreshold) {
              managerRef.current.unlockCapytorioBlueprintAnchor();
              const maxJoystickRadius = 56;
              const clampedX = Math.max(-1, Math.min(1, dxMove / maxJoystickRadius));
              const clampedZ = Math.max(-1, Math.min(1, dyMove / maxJoystickRadius));
              managerRef.current.moveInput.x = clampedX;
              managerRef.current.moveInput.z = clampedZ;

              if (g.pointerType !== 'mouse') {
                const clampedVisDist = Math.min(dist, maxJoystickRadius);
                const angle = Math.atan2(dyMove, dxMove);
                setTouchVisual({
                  active: true,
                  originX: g.originX,
                  originY: g.originY,
                  currentX: g.originX + Math.cos(angle) * clampedVisDist,
                  currentY: g.originY + Math.sin(angle) * clampedVisDist,
                });
              }
            }
            return;
          }

          if (cDrag.mode === 'stamp_blueprint') {
            const stampStep = managerRef.current.stepCapytorioBlueprintStampDrag(ndcX, ndcY);
            if (stampStep.appliedDelta > 0) {
              cDrag.placedAny = true;
            }
            return;
          }

          if (cDrag.mode === 'position_blueprint') {
            managerRef.current.setCapytorioBlueprintAnchorFromNdc(ndcX, ndcY);
            return;
          }

          if (cDrag.mode === 'select_box' || cDrag.mode === 'select_lasso') {
            cDrag.currentNdcX = ndcX;
            cDrag.currentNdcY = ndcY;
            syncActiveCapytorioSelectionDrag(managerRef.current, dist);
            return;
          }

          if (g.pinchDist !== null) {
            return;
          }

          if (cDrag.mode === 'belt_route') {
            if (dist >= 12) {
              if (!cDrag.placedAny) {
                managerRef.current.beginCapytorioBeltRouteDrag(cDrag.startGx, cDrag.startGz);
                cDrag.placedAny = true;
              }
              managerRef.current.previewCapytorioBeltRouteEndFromNdc(ndcX, ndcY);
            }
            return;
          }

          if (cDrag.mode === 'linear_build_drag' || cDrag.mode === 'tile_paint_drag') {
            const stepRes = managerRef.current.stepCapytorioLinearOrTileDrag(ndcX, ndcY);
            if (stepRes.placedDelta > 0) {
              cDrag.placedAny = true;
              cDrag.placedCount += stepRes.placedDelta;
            }
            return;
          }

          if (cDrag.mode === 'smart_belt' || cDrag.mode === 'reorient_belt') {
            if (dist >= 10) {
              if (
                !cDrag.batchStarted &&
                !managerRef.current.isCapytorioElectricPoleToolSelected() &&
                !managerRef.current.isCapytorioRailToolSelected()
              ) {
                managerRef.current.beginCapytorioHistoryBatch(
                  cDrag.mode === 'reorient_belt' ? 'Reverse belts' : 'Smart belt line'
                );
                cDrag.batchStarted = true;
              }
              const stepRes = managerRef.current.stepCapytorioSmartBeltDrag(ndcX, ndcY);
              if (stepRes.changed) {
                cDrag.placedAny = true;
                cDrag.placedCount += stepRes.placedDelta;
                cDrag.reorientedCount += stepRes.reorientedDelta;
              }
            }
            return;
          }

          if (dist >= 12) {
            if (cDrag.mode === 'demolish') {
              if (!cDrag.batchStarted) {
                managerRef.current.beginCapytorioHistoryBatch('Drag demolish');
                cDrag.batchStarted = true;
              }
              if (!cDrag.placedAny) {
                if (managerRef.current.handleCapytorioDragDemolish(cDrag.originNdcX, cDrag.originNdcY)) {
                  cDrag.placedAny = true;
                  cDrag.placedCount++;
                }
              }
              if (managerRef.current.handleCapytorioDragDemolish(ndcX, ndcY)) {
                cDrag.placedAny = true;
                cDrag.placedCount++;
              }
            } else if (cDrag.mode === 'place') {
              if (!cDrag.batchStarted) {
                managerRef.current.beginCapytorioHistoryBatch('Drag build');
                cDrag.batchStarted = true;
              }
              if (!cDrag.placedAny) {
                const startRes = managerRef.current.handleCapytorioDragPaint(
                  cDrag.originNdcX,
                  cDrag.originNdcY,
                  null,
                  null,
                  false
                );
                if (startRes.placed) {
                  cDrag.placedAny = true;
                  cDrag.prevGx = startRes.gx;
                  cDrag.prevGz = startRes.gz;
                  cDrag.placedCount++;
                } else {
                  const hoverSnap = managerRef.current.getCapytorioSnapshot()?.hoveredTile;
                  if (hoverSnap) {
                    cDrag.prevGx = hoverSnap.gx;
                    cDrag.prevGz = hoverSnap.gz;
                  }
                }
              }
              const stepRes = managerRef.current.handleCapytorioDragPaint(
                ndcX,
                ndcY,
                cDrag.prevGx,
                cDrag.prevGz,
                cDrag.placedCount > 0 && cDrag.placedAny
              );
              if (stepRes.placed) {
                cDrag.placedAny = true;
                cDrag.prevGx = stepRes.gx;
                cDrag.prevGz = stepRes.gz;
                cDrag.placedCount++;
              }
            }
          }
          return;
        }
      }
    }

    if (managerRef.current?.isAnatomyExplorerActive()) return;

    const g = pointerGestureRef.current;
    if (g.pointerId !== e.pointerId || !managerRef.current) return;

    const stepDx = e.clientX - g.lastX;
    const stepDy = e.clientY - g.lastY;
    g.lastX = e.clientX;
    g.lastY = e.clientY;

    const dx = e.clientX - g.originX;
    const dy = e.clientY - g.originY;
    const dist = Math.hypot(dx, dy);
    if (dist > g.maxDist) {
      g.maxDist = dist;
    }

    const isCapytorioPlaying =
      managerRef.current.currentMode === 'capytorio' &&
      managerRef.current.cosmicStage === 'playing' &&
      !managerRef.current.getUniverseScaleTelemetry().active;

    if (dist > 6 && isCapytorioPlaying) {
      managerRef.current.setCapytorioInspectDragActive(true);
    }

    const useMouseDragMouselook = shouldUseCanvasMouseDragMouselook({
      pointerType: g.pointerType,
      button: g.button,
      mouselookEnabled: gameSettingsRef.current.mouselookEnabled !== false,
      isCapytorioPlaying,
      capytorioCameraMode: managerRef.current.getCapytorioCameraMode(),
    });
    if (useMouseDragMouselook) {
      if (!isFreeMouselookRef.current && (stepDx !== 0 || stepDy !== 0)) {
        managerRef.current.applyMouseLookDelta(stepDx, stepDy);
      }
      return;
    }

    const maxJoystickRadius = 56;
    const clampedX = Math.max(-1, Math.min(1, dx / maxJoystickRadius));
    const clampedZ = Math.max(-1, Math.min(1, dy / maxJoystickRadius));

    const clampedVisDist = Math.min(dist, maxJoystickRadius);
    const angle = Math.atan2(dy, dx);
    if (dist > 6) {
      managerRef.current.moveInput.x = clampedX;
      managerRef.current.moveInput.z = clampedZ;

      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width > 0) {
        const normX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        managerRef.current.pointerTargetX = Math.max(-1, Math.min(1, normX));
      }

      if (g.pointerType !== 'mouse') {
        setTouchVisual({
          active: true,
          originX: g.originX,
          originY: g.originY,
          currentX: g.originX + Math.cos(angle) * clampedVisDist,
          currentY: g.originY + Math.sin(angle) * clampedVisDist,
        });
      }
    } else if (g.pointerType !== 'mouse') {
      setTouchVisual((prev) =>
        prev.active
          ? {
              ...prev,
              currentX: prev.originX + Math.cos(angle) * clampedVisDist,
              currentY: prev.originY + Math.sin(angle) * clampedVisDist,
            }
          : prev
      );
    }
  };

  const handleCanvasPointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') {
      capytorioTouchHoldCtrlRef.current?.onPointerEnd({ pointerId: e.pointerId });
      if ((capytorioTouchHoldCtrlRef.current?.getActivePointerCount() ?? 0) === 0) {
        capytorioTouchHoldTargetRef.current = null;
      }
    }
    const g = pointerGestureRef.current;
    if (g.pointerId !== e.pointerId) return;
    if (e.pointerType === 'touch' && capytorioTouchHoldConsumedRef.current) {
      capytorioTouchHoldConsumedRef.current = false;
      g.pointerId = null;
      setTouchVisual((prev) => (prev.active ? { ...prev, active: false } : prev));
      return;
    }
    managerRef.current?.setCapytorioInspectDragActive(false);
    if (activePointerCaptureIdRef.current === e.pointerId) {
      activePointerCaptureIdRef.current = null;
    }
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore pointer capture release errors
    }

    if (anatomyDragModeRef.current !== 'none' || managerRef.current?.isAnatomyExplorerActive()) {
      anatomyDragModeRef.current = 'none';
      g.pointerId = null;
      setTouchVisual((prev) => (prev.active ? { ...prev, active: false } : prev));
      return;
    }

    const wasCapytorioPress = capytorioDragRef.current.active;
    let wasDragPaint = wasCapytorioPress && capytorioDragRef.current.placedAny;
    const wasBatchStarted = capytorioDragRef.current.batchStarted;
    const dragCount = capytorioDragRef.current.placedCount;
    const dragReorientedCount = capytorioDragRef.current.reorientedCount;
    const dragMode = capytorioDragRef.current.mode;
    if (
      wasCapytorioPress &&
      (dragMode === 'select_box' || dragMode === 'select_lasso') &&
      managerRef.current
    ) {
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        const releaseHit = managerRef.current.raycastCapytorioGridFloat(ndcX, ndcY);
        if (releaseHit) {
          capytorioDragRef.current.lastGx = releaseHit.gx;
          capytorioDragRef.current.lastGz = releaseHit.gz;
          capytorioDragRef.current.lastFGx = releaseHit.fGx;
          capytorioDragRef.current.lastFGz = releaseHit.fGz;
          if (
            releaseHit.gx !== capytorioDragRef.current.startGx ||
            releaseHit.gz !== capytorioDragRef.current.startGz ||
            Math.hypot(
              releaseHit.fGx - capytorioDragRef.current.startFGx,
              releaseHit.fGz - capytorioDragRef.current.startFGz
            ) >= 0.35
          ) {
            capytorioDragRef.current.worldMoved = true;
          }
          if (dragMode === 'select_lasso') {
            const prevGrid =
              capytorioDragRef.current.lassoGridPoints[
                capytorioDragRef.current.lassoGridPoints.length - 1
              ];
            if (
              !prevGrid ||
              Math.hypot(releaseHit.fGx - prevGrid.gx, releaseHit.fGz - prevGrid.gz) >= 0.25
            ) {
              capytorioDragRef.current.lassoGridPoints.push({
                gx: releaseHit.fGx,
                gz: releaseHit.fGz,
              });
            }
          }
        }
      }
    }
    const selStartGx = capytorioDragRef.current.startGx;
    const selStartGz = capytorioDragRef.current.startGz;
    const selLastGx = capytorioDragRef.current.lastGx;
    const selLastGz = capytorioDragRef.current.lastGz;
    const selWorldMoved = capytorioDragRef.current.worldMoved;
    const selLassoPoints = capytorioDragRef.current.lassoGridPoints.slice();

    capytorioDragRef.current.active = false;
    capytorioDragRef.current.mode = 'none';
    capytorioDragRef.current.placedAny = false;
    capytorioDragRef.current.batchStarted = false;
    capytorioDragRef.current.prevGx = null;
    capytorioDragRef.current.prevGz = null;
    capytorioDragRef.current.placedCount = 0;
    capytorioDragRef.current.reorientedCount = 0;
    capytorioDragRef.current.lastPreviewGx = null;
    capytorioDragRef.current.lastPreviewGz = null;
    capytorioDragRef.current.worldMoved = false;
    capytorioDragRef.current.lassoGridPoints = [];
    capytorioDragRef.current.lassoScreenPoints = [];
    capytorioSelectionOverlayRef.current = null;
    setCapytorioSelectionOverlay(null);

    if (
      wasCapytorioPress &&
      dragMode === 'belt_route' &&
      wasDragPaint &&
      shouldExecutePointerReleaseAction(e.type) &&
      managerRef.current
    ) {
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        const lockRes = managerRef.current.lockCapytorioBeltRouteEndFromNdc(ndcX, ndcY);
        if (lockRes.message) {
          showToast(lockRes.message);
        }
      }
      g.pointerId = null;
      setTouchVisual((prev) => (prev.active ? { ...prev, active: false } : prev));
      return;
    }

    if (wasCapytorioPress && dragMode === 'stamp_blueprint' && managerRef.current) {
      const stampEnd = managerRef.current.endCapytorioBlueprintStampDrag();
      g.pointerId = null;
      if (stampEnd.message) {
        showToast(stampEnd.message);
      }
      setTouchVisual((prev) => (prev.active ? { ...prev, active: false } : prev));
      return;
    }

    if (
      wasCapytorioPress &&
      (dragMode === 'linear_build_drag' || dragMode === 'tile_paint_drag') &&
      managerRef.current
    ) {
      const linearEnd = managerRef.current.endCapytorioLinearOrTileDrag();
      if (linearEnd.placedCount > 0 || g.maxDist >= 10) {
        g.pointerId = null;
        if (linearEnd.placedCount > 1) {
          showToast(
            dragMode === 'tile_paint_drag'
              ? `Painted ${linearEnd.placedCount} tiles`
              : `Placed ${linearEnd.placedCount} buildings`
          );
        }
        setTouchVisual((prev) => (prev.active ? { ...prev, active: false } : prev));
        return;
      }
      wasDragPaint = false;
    }

    let finalDragCount = dragCount;
    let finalReorientedCount = dragReorientedCount;
    let handledRailAction = false;
    let railToastMessage: string | undefined;
    if (
      wasCapytorioPress &&
      (dragMode === 'smart_belt' || dragMode === 'reorient_belt') &&
      managerRef.current
    ) {
      const endRes = managerRef.current.endCapytorioSmartBeltDrag();
      finalDragCount = Math.max(finalDragCount, endRes.placedCount);
      finalReorientedCount = Math.max(finalReorientedCount, endRes.reorientedCount);
      if (finalDragCount > 0 || finalReorientedCount > 0) {
        wasDragPaint = true;
      }
      if (endRes.handledRail) {
        handledRailAction = true;
        railToastMessage = endRes.railMessage;
      }
    }

    if (handledRailAction) {
      g.pointerId = null;
      if (railToastMessage) {
        showToast(railToastMessage);
      }
      setTouchVisual((prev) => (prev.active ? { ...prev, active: false } : prev));
      return;
    }

    if (wasBatchStarted && managerRef.current) {
      let batchLabel: string;
      if (dragMode === 'demolish') {
        batchLabel = `Demolish ${finalDragCount} building${finalDragCount === 1 ? '' : 's'}`;
      } else if (dragMode === 'smart_belt' || dragMode === 'reorient_belt') {
        const dragNoun = managerRef.current.isCapytorioUndergroundPipeToolSelected()
          ? 'underground pipe'
          : managerRef.current.isCapytorioPipeToolSelected()
            ? managerRef.current.getCapytorioSnapshot()?.selectedTool === 'heat_pipe'
              ? 'heat pipe'
              : 'pipe'
            : managerRef.current.isCapytorioElectricPoleToolSelected()
              ? managerRef.current.getCapytorioSnapshot()?.selectedTool === 'substation'
                ? 'substation'
                : 'pole'
              : 'belt';
        if (finalDragCount > 0 && finalReorientedCount > 0) {
          batchLabel = `Place ${finalDragCount} & reorient ${finalReorientedCount} ${dragNoun}s`;
        } else if (finalReorientedCount > 0) {
          batchLabel = `Reorient ${finalReorientedCount} ${dragNoun}${finalReorientedCount === 1 ? '' : 's'}`;
        } else {
          batchLabel = `Place ${finalDragCount} ${dragNoun}${finalDragCount === 1 ? '' : 's'}`;
        }
      } else {
        batchLabel = `Build ${finalDragCount} building${finalDragCount === 1 ? '' : 's'}`;
      }
      managerRef.current.commitCapytorioHistoryBatch(batchLabel);
    }

    if (!shouldExecutePointerReleaseAction(e.type)) {
      g.pointerId = null;
      if (syncMoveInputRef.current) {
        syncMoveInputRef.current();
      } else if (managerRef.current) {
        managerRef.current.moveInput.x = 0;
        managerRef.current.moveInput.z = 0;
        managerRef.current.pointerTargetX = null;
      }
      setTouchVisual((prev) => (prev.active ? { ...prev, active: false } : prev));
      return;
    }

    if (wasCapytorioPress && dragMode === 'open_pedia' && managerRef.current) {
      g.pointerId = null;
      const rect = e.currentTarget.getBoundingClientRect();
      const ndcX = rect.width > 0 ? ((e.clientX - rect.left) / rect.width) * 2 - 1 : 0;
      const ndcY = rect.height > 0 ? -((e.clientY - rect.top) / rect.height) * 2 + 1 : 0;
      const res = managerRef.current.openCapytorioPediaAtNdc(ndcX, ndcY);
      if (res) {
        openCapytorioPedia(res.pediaId, res.info);
      }
      setTouchVisual((prev) => (prev.active ? { ...prev, active: false } : prev));
      return;
    }

    if (wasCapytorioPress && dragMode === 'copy_settings' && managerRef.current) {
      g.pointerId = null;
      const rect = e.currentTarget.getBoundingClientRect();
      const ndcX = rect.width > 0 ? ((e.clientX - rect.left) / rect.width) * 2 - 1 : 0;
      const ndcY = rect.height > 0 ? -((e.clientY - rect.top) / rect.height) * 2 + 1 : 0;
      const res = managerRef.current.copyCapytorioEntitySettingsAtNdc(ndcX, ndcY);
      showToast(
        res.ok
          ? `Copied settings: ${res.label ?? 'Entity'}`
          : res.reason ?? 'Click a configurable machine to copy settings'
      );
      setTouchVisual((prev) => (prev.active ? { ...prev, active: false } : prev));
      return;
    }

    if (wasCapytorioPress && dragMode === 'paste_settings' && managerRef.current) {
      g.pointerId = null;
      const rect = e.currentTarget.getBoundingClientRect();
      const ndcX = rect.width > 0 ? ((e.clientX - rect.left) / rect.width) * 2 - 1 : 0;
      const ndcY = rect.height > 0 ? -((e.clientY - rect.top) / rect.height) * 2 + 1 : 0;
      const res = managerRef.current.pasteCapytorioEntitySettingsAtNdc(ndcX, ndcY);
      showToast(
        res.ok
          ? `Pasted settings: ${res.label ?? 'Entity'}`
          : res.reason ?? 'No matching copied settings to paste'
      );
      setTouchVisual((prev) => (prev.active ? { ...prev, active: false } : prev));
      return;
    }

    if (
      wasCapytorioPress &&
      (dragMode === 'clipboard_move' || dragMode === 'paste_tap_or_move') &&
      managerRef.current
    ) {
      const wasQuickTap = g.maxDist < 10;
      g.pointerId = null;
      if (syncMoveInputRef.current) {
        syncMoveInputRef.current();
      } else {
        managerRef.current.moveInput.x = 0;
        managerRef.current.moveInput.z = 0;
      }
      setTouchVisual((prev) => (prev.active ? { ...prev, active: false } : prev));
      if (dragMode === 'paste_tap_or_move' && wasQuickTap) {
        const rect = e.currentTarget.getBoundingClientRect();
        const ndcX = rect.width > 0 ? ((e.clientX - rect.left) / rect.width) * 2 - 1 : 0;
        const ndcY = rect.height > 0 ? -((e.clientY - rect.top) / rect.height) * 2 + 1 : 0;
        managerRef.current.setCapytorioBlueprintAnchorFromNdc(ndcX, ndcY);
      }
      return;
    }

    if (wasCapytorioPress && dragMode === 'position_blueprint' && managerRef.current) {
      g.pointerId = null;
      const rect = e.currentTarget.getBoundingClientRect();
      const ndcX = rect.width > 0 ? ((e.clientX - rect.left) / rect.width) * 2 - 1 : 0;
      const ndcY = rect.height > 0 ? -((e.clientY - rect.top) / rect.height) * 2 + 1 : 0;
      managerRef.current.setCapytorioBlueprintAnchorFromNdc(ndcX, ndcY);
      setTouchVisual((prev) => (prev.active ? { ...prev, active: false } : prev));
      return;
    }

    if (
      wasCapytorioPress &&
      (dragMode === 'select_box' || dragMode === 'select_lasso') &&
      (g.maxDist >= 10 || selWorldMoved) &&
      managerRef.current
    ) {
      g.pointerId = null;
      const res =
        dragMode === 'select_box'
          ? managerRef.current.commitCapytorioSelectionBox(
              selStartGx,
              selStartGz,
              selLastGx,
              selLastGz
            )
          : managerRef.current.commitCapytorioSelectionLasso(selLassoPoints);
      if (res.count > 0) {
        if (res.mode === 'belt_cleanup') {
          showToast(
            `Belt cleanup preview: ${res.cleanupBroken ?? 0} broken · ${res.cleanupUnused ?? 0} unused — press Enter to apply`
          );
        } else if (res.mode === 'deconstruct') {
          const parts: string[] = [];
          if ((res.demolishedBuildings ?? 0) > 0) {
            const n = res.demolishedBuildings!;
            parts.push(`${n} building${n === 1 ? '' : 's'}`);
          }
          if ((res.choppedTrees ?? 0) > 0) {
            const n = res.choppedTrees!;
            parts.push(`${n} tree${n === 1 ? '' : 's'}`);
          }
          if ((res.collectedGroundItems ?? 0) > 0) {
            const n = res.collectedGroundItems!;
            parts.push(`${n} ground item${n === 1 ? '' : 's'}`);
          }
          showToast(
            parts.length > 0
              ? `Deconstructed ${parts.join(', ')}`
              : `Deconstructed ${res.count} item${res.count === 1 ? '' : 's'}`
          );
        } else {
          showToast(
            res.mode === 'cut'
              ? `Cut ${res.count} building${res.count === 1 ? '' : 's'} — click to place or drag to tile`
              : `Copied ${res.count} building${res.count === 1 ? '' : 's'} — click to place or drag to tile`
          );
        }
      } else {
        showToast(
          res.mode === 'belt_cleanup'
            ? 'No broken or unused belts found inside selection'
            : res.mode === 'deconstruct'
              ? 'Nothing matching enabled deconstruct filters inside selection'
              : 'No buildings inside selection'
        );
      }
      setTouchVisual((prev) => (prev.active ? { ...prev, active: false } : prev));
      return;
    }

    const isCapytorioPlaying = Boolean(
      managerRef.current &&
        managerRef.current.currentMode === 'capytorio' &&
        managerRef.current.cosmicStage === 'playing' &&
        !managerRef.current.getUniverseScaleTelemetry().active
    );
    const elapsed = performance.now() - g.startTime;
    const tapMaxMs = wasCapytorioPress || isCapytorioPlaying ? 1200 : 350;
    const wasQuickTap = !wasDragPaint && g.maxDist < 14 && elapsed < tapMaxMs;
    const releasedButton = g.button;
    const wasMouseDragMouselook = shouldUseCanvasMouseDragMouselook({
      pointerType: g.pointerType,
      button: releasedButton,
      mouselookEnabled: gameSettingsRef.current.mouselookEnabled !== false,
      isCapytorioPlaying,
      capytorioCameraMode: managerRef.current?.getCapytorioCameraMode() ?? 'oblique',
    });

    g.pointerId = null;
    if (wasDragPaint) {
      if (dragMode === 'demolish' && dragCount > 1) {
        showToast(`Demolished ${dragCount} structures (100% refunded)`);
      } else if (dragMode === 'smart_belt' || dragMode === 'reorient_belt') {
        if (finalDragCount > 0 && finalReorientedCount > 0) {
          showToast(`Placed ${finalDragCount} & reoriented ${finalReorientedCount} belts`);
        } else if (finalReorientedCount > 0) {
          showToast(
            `Reoriented ${finalReorientedCount} belt${finalReorientedCount === 1 ? '' : 's'}`
          );
        } else if (finalDragCount > 1) {
          showToast(`Placed ${finalDragCount} belts cleanly`);
        }
      } else if (dragCount > 1) {
        showToast(`Drag-placed ${dragCount} structures cleanly`);
      }
      setTouchVisual((prev) => (prev.active ? { ...prev, active: false } : prev));
      return;
    }

    if (managerRef.current) {
      if (syncMoveInputRef.current) {
        syncMoveInputRef.current();
      } else {
        managerRef.current.moveInput.x = 0;
        managerRef.current.moveInput.z = 0;
      }
      managerRef.current.pointerTargetX = null;

      if (wasQuickTap) {
        const rect = e.currentTarget.getBoundingClientRect();
        const ndcX = rect.width > 0 ? ((e.clientX - rect.left) / rect.width) * 2 - 1 : 0;
        const ndcY = rect.height > 0 ? -((e.clientY - rect.top) / rect.height) * 2 + 1 : 0;

        if (isCapytorioPlaying) {
          if (releasedButton === 2) {
            const removed = managerRef.current.handleCapytorioSecondaryClick(ndcX, ndcY);
            if (removed) {
              showToast('Demolished & refunded 100%');
            } else {
              const cSnap = managerRef.current.getCapytorioSnapshot();
              if (
                cSnap &&
                cSnap.clipboard.toolState === 'off' &&
                cSnap.selectedTool !== 'none' &&
                cSnap.selectedTool !== 'mine' &&
                cSnap.selectedTool !== 'inspect'
              ) {
                managerRef.current.setCapytorioTool('mine', false);
                showToast('Hand / Inspect — drag to move');
              } else {
                if (cSnap?.inspectedTile && cSnap.selectedTool !== 'none') {
                  managerRef.current.clearCapytorioInspection();
                }
                managerRef.current.commandCapytorioHeroPathToNdc(ndcX, ndcY);
              }
            }
            setTouchVisual((prev) => (prev.active ? { ...prev, active: false } : prev));
            return;
          }
          if (releasedButton === 0) {
            if (e.pointerType !== 'mouse') {
              setCapytorioPointerHoverActive(false);
            }
            const priRes = managerRef.current.handleCapytorioPrimaryClick(ndcX, ndcY);
            if (priRes.message && (!priRes.ok || !priRes.inspected || priRes.openInspectorModal)) {
              showToast(priRes.message);
            }
            if (priRes.ok && priRes.openInspectorModal) {
              setCapytorioDrawerTab('inspect');
            }
            setTouchVisual((prev) => (prev.active ? { ...prev, active: false } : prev));
            return;
          }
          setTouchVisual((prev) => (prev.active ? { ...prev, active: false } : prev));
          return;
        }

        if (releasedButton === 2) {
          managerRef.current.commandForestHeroWalkToNdc(ndcX, ndcY);
        } else if (!wasMouseDragMouselook || releasedButton === 0) {
          const handledByCosmic = managerRef.current.handleCanvasTapRaycast(ndcX, ndcY);
          if (!handledByCosmic && managerRef.current.cosmicStage === 'playing') {
            managerRef.current.isJumping = true;
          }
        }
      }
    }

    setTouchVisual((prev) => (prev.active ? { ...prev, active: false } : prev));
  };

  const updateGameSettings = (patch: Partial<CapyGameSettings>) => {
    setGameSettings((prev: CapyGameSettings) => {
      const next: CapyGameSettings = { ...prev, ...patch };
      ProgressionService.saveSettings(next);
      if (next.mouselookEnabled === false && isFreeMouselookRef.current) {
        setFreeMouselookActive(false);
      }
      if (managerRef.current) {
        managerRef.current.updateSettings(next);
        setGpuTelemetry(managerRef.current.getGpuEngineTelemetry());
        if (patch.capytorioVisualTheme !== undefined) {
          syncUrlHash(true);
        }
      }
      return next;
    });
  };

  const isZoneUnlocked = (mode: PlayStyle): boolean => {
    if (allFeaturesUnlocked || mode === 'sanctuary') return true;
    const item = PLAY_STYLE_LIST.find((m) => m.id === mode);
    return stats.dna >= (item?.requiredDna ?? 0);
  };

  const isTabUnlocked = (tab: DockTab): boolean => {
    if (allFeaturesUnlocked || tab === 'modes' || tab === 'build') return true;
    if (tab === 'dna') return stats.dna >= 5;
    if (tab === 'upgrades') return stats.dna >= 12;
    if (tab === 'wardrobe') return stats.dna >= 20;
    return true;
  };

  const isMarkersUnlocked = Boolean(
    stats.unlockedObjectMarkers || allFeaturesUnlocked
  );
  const isRescalerUnlocked = Boolean(
    stats.unlockedRealityRescaler || allFeaturesUnlocked
  );

  const handleUnlockCosmicInstrument = (
    instrument: 'markers' | 'rescaler',
    currency: 'dna' | 'coins'
  ) => {
    const updated = ProgressionService.unlockCosmicInstrument(
      stats,
      instrument,
      currency
    );
    if (!updated) {
      const needed =
        instrument === 'markers'
          ? currency === 'dna'
            ? `${OBJECT_MARKERS_DNA_COST} DNA`
            : `${OBJECT_MARKERS_COIN_COST}c`
          : currency === 'dna'
            ? `${REALITY_RESCALER_DNA_COST} DNA`
            : `${REALITY_RESCALER_COIN_COST}c`;
      showToast(`Requires ${needed} · Collect on surface or use Sandbox Unlock`);
      return;
    }
    AudioService.playPrestigeFanfare();
    setStats(updated);
    managerRef.current?.updateStats(updated);
    if (instrument === 'markers') {
      updateGameSettings({ showObjectMarkers: true });
      managerRef.current?.setShowObjectMarkers(true);
      showToast('Object Finder Markers Unlocked & Active');
    } else {
      showToast('Logarithmic Reality Rescaler Unlocked');
    }
  };

  const handleSetRealityGamma = (gamma: number) => {
    const clamped = Math.max(0.28, Math.min(1.0, gamma));
    updateGameSettings({ realityScaleGamma: clamped });
    managerRef.current?.setRealityScaleGamma(clamped);
  };

  const handleToggleObjectMarkers = () => {
    const nextVal = !gameSettings.showObjectMarkers;
    AudioService.playUiClick(nextVal ? 'toggle_on' : 'toggle_off');
    updateGameSettings({ showObjectMarkers: nextVal });
    managerRef.current?.setShowObjectMarkers(nextVal);
  };

  const handleSetAstrophysicsPalette = (palette: AstrophysicsPaletteMode) => {
    AudioService.playUiClick('select');
    updateGameSettings({ astrophysicsPalette: palette });
    managerRef.current?.setAstrophysicsPalette(palette);
  };

  const handleUnlockAllFeatures = () => {
    AudioService.playPrestigeFanfare();
    setAllFeaturesUnlocked(true);
    managerRef.current?.setAllFeaturesUnlocked(true);
    setStats((prev) => {
      const nextDna = Math.max(prev.dna, 50);
      const updated: PlayerStats = {
        ...prev,
        dna: nextDna,
        unlockedObjectMarkers: true,
        unlockedRealityRescaler: true,
      };
      ProgressionService.saveStats(updated);
      managerRef.current?.updateStats(updated);
      return updated;
    });
    showToast('All World Sectors & Optical Instruments Unlocked');
  };

  const closeAllTopBarDrawers = () => {
    closeCapytorioPedia();
    setIsMenuOpen(false);
    setIsSettingsOpen(false);
    setIsPrivacyOpen(false);
    setIsTermsOpen(false);
    setIsFeedbackOpen(false);
    setIsScaleAtlasOpen(false);
    setIsOpticsOpen(false);
    setIsInfographicExpanded(false);
    setIsPerfLogOpen(false);
    setIsOrgansMenuPinned(false);
    setIsOrgansMenuOpen(false);
  };

  const handleSwitchTopLevelGame = (game: TopLevelGameMode) => {
    organsDropdownCollapsedRef.current = false;
    closeAllTopBarDrawers();
    setIsAnatomyExplorerActive(false);
    isAnatomyCutawayVisibleRef.current = false;
    setIsAnatomyCutawayVisible(false);
    setSelectedAnatomySubsystem('overview');
    setCapytorioClipboardMoveMode(false);
    const mgr = managerRef.current;
    if (!mgr) return;
    mgr.exitAnatomyExplorer(true);

    if (game === 'infinite_zoom') {
      if (isGamePausedRef.current) setGamePaused(false);
      mgr.enterInfiniteZoom(undefined, true);
      setUniverseScale(mgr.getUniverseScaleTelemetry());
      syncUrlHash(true);
      AudioService.playCosmicWarp(1.06);
      return;
    }

    if (game === 'forest_games') {
      if (isGamePausedRef.current) setGamePaused(false);
      const targetSub: ForestSubMode = isForestGameMode(activeMode) ? activeMode : 'sanctuary';
      if (!isZoneUnlocked(targetSub)) {
        setAllFeaturesUnlocked(true);
      }
      AudioService.playUiClick('select');
      setActiveMode(targetSub);
      setStats((prev: PlayerStats) => {
        const updated = { ...prev, selectedPlayStyle: targetSub };
        ProgressionService.saveStats(updated);
        return updated;
      });
      mgr.enterForestGames(targetSub, true);
      setUniverseScale(mgr.getUniverseScaleTelemetry());
      syncUrlHash(true);
      return;
    }

    if (!isZoneUnlocked('capytorio')) {
      setAllFeaturesUnlocked(true);
    }
    const curScale = mgr.getUniverseScaleTelemetry();
    AudioService.playUiClick('select');
    setActiveMode('capytorio');
    setStats((prev: PlayerStats) => {
      const updated = { ...prev, selectedPlayStyle: 'capytorio' as PlayStyle };
      ProgressionService.saveStats(updated);
      return updated;
    });
    if (curScale.active) {
      mgr.engageCapytorioLanding({
        rapidFromUniverse: true,
        deployLandingPadOnTouchdown: !curScale.isCapytorioOrbitalFlight,
      });
    } else {
      mgr.enterCapytorio(true);
    }
    setUniverseScale(mgr.getUniverseScaleTelemetry());
    syncUrlHash(true);
  };

  const handleSelectMode = (mode: PlayStyle) => {
    organsDropdownCollapsedRef.current = false;
    setIsOrgansMenuPinned(false);
    setIsOrgansMenuOpen(false);
    setIsAnatomyExplorerActive(false);
    isAnatomyCutawayVisibleRef.current = false;
    setIsAnatomyCutawayVisible(false);
    setSelectedAnatomySubsystem('overview');
    managerRef.current?.exitAnatomyExplorer(true);
    if (!isZoneUnlocked(mode)) {
      setAllFeaturesUnlocked(true);
    }
    if (mode === 'capytorio') {
      handleSwitchTopLevelGame('capytorio');
      showToast(`Transiting to ${ZONE_LOCATIONS.capytorio.title}`);
      return;
    }
    const wasSeamlessActive = Boolean(
      managerRef.current?.getUniverseScaleTelemetry().active
    );
    AudioService.playUiClick('select');
    setActiveMode(mode);
    setStats((prev: PlayerStats) => {
      const updated = { ...prev, selectedPlayStyle: mode };
      ProgressionService.saveStats(updated);
      return updated;
    });
    if (wasSeamlessActive || managerRef.current?.cosmicStage !== 'playing') {
      managerRef.current?.enterForestGames(mode, true);
    } else {
      managerRef.current?.switchMode(
        mode,
        Boolean(managerRef.current?.isSoftwareGl && isMenuOpen)
      );
    }
    if (managerRef.current) {
      setUniverseScale(managerRef.current.getUniverseScaleTelemetry());
    }
    syncUrlHash(true);
    const zone = ZONE_LOCATIONS[mode];
    showToast(`Transiting to ${zone.title}`);
  };

  const handleStartCapytorioStarterAutopilot = (
    tutorialKind: CapytorioAutopilotTutorialKind = 'starter_factory'
  ) => {
    closeAllTopBarDrawers();
    setCapytorioDrawerTab('none');
    setCapytorioClipboardMoveMode(false);
    setGamePaused(false);
    clearHeldInputsRef.current?.();
    setActiveTutorial(null);
    if (!isZoneUnlocked('capytorio')) {
      setAllFeaturesUnlocked(true);
    }
    setActiveMode('capytorio');
    setStats((prev: PlayerStats) => {
      if (prev.selectedPlayStyle === 'capytorio') return prev;
      const updated = { ...prev, selectedPlayStyle: 'capytorio' as PlayStyle };
      ProgressionService.saveStats(updated);
      return updated;
    });

    const mgr = managerRef.current;
    if (!mgr) {
      showToast('Game engine is still loading — please try again in a moment.');
      return;
    }

    const isCoalPower = tutorialKind === 'coal_power';
    const toastByKind: Record<CapytorioAutopilotTutorialKind, string> = {
      starter_factory: 'Starter Factory Autopilot starting...',
      coal_power: 'Coal Power Plant Autopilot starting...',
      science_factory: 'Science & Labs Autopilot starting...',
      red_science: 'Automation (Red) Science & Labs Autopilot starting...',
      green_science: 'Logistic (Green) Science Autopilot starting...',
      military_science: 'Military Science Autopilot starting...',
      blue_science: 'Chemical (Blue) Science & Oil Autopilot starting...',
      purple_science: 'Production (Purple) Science Autopilot starting...',
      yellow_science: 'Utility (Yellow) Science Autopilot starting...',
      space_science: 'Space (White) Science & Rocket Silo Autopilot starting...',
      logistics_network: 'Beeport Logistics Autopilot starting...',
      rail_network: 'Trains & 16-Direction Rail Autopilot starting...',
      nuclear_power: 'Nuclear Power Plant Autopilot starting...',
      circuits_lab: 'Circuits & Combinators Lab Autopilot starting...',
      defense_vehicles: 'Defense, Sausage Dogs & Vehicles Autopilot starting...',
      quality_beacons: 'Quality Upcycling & Beacons Autopilot starting...',
      advanced_rail: 'Advanced Railways & Elevated Overpass Autopilot starting...',
      blueprints_planning: 'Blueprints, Upgrade Planner & Terraforming Autopilot starting...',
      lava_world: 'Lava World Foundry Outpost Autopilot starting...',
      zappy_world: 'Zappy World Lightning Outpost Autopilot starting...',
      swamp_world: 'Swamp World Bio-Factory Autopilot starting...',
      penguin_world: 'Penguin World Cryo-Thermal Outpost Autopilot starting...',
      space_ship: 'Space Platform Transport Ship Autopilot starting...',
      booped_planet: 'Booped Planet Promethium Endgame Autopilot starting...',
      bio_world: 'Living Bio-World Autopilot starting...',
    };
    showToast(toastByKind[tutorialKind] ?? 'Capytorio Autopilot starting...');
    void mgr
      .startCapytorioStarterTutorial(tutorialKind)
      .then((snap) => {
        if (!snap) return;
        if (isCoalPower && snap.status === 'blocked') {
          setStarterTutorialSnap(null);
          showToast(
            snap.blockedReason ??
              'Coal Power Tutorial unavailable on this map: Water and Coal are required.'
          );
          return;
        }
        if (snap.status !== 'idle') {
          setStarterTutorialSnap(snap);
          setUniverseScale(mgr.getUniverseScaleTelemetry());
          syncUrlHash(true);
          if (snap.status === 'blocked') {
            showToast(snap.blockedReason ?? 'Capytorio Autopilot blocked on this map.');
          }
        }
      })
      .catch((err) => {
        console.error('Failed to start Capytorio Autopilot:', err);
        const msg = err instanceof Error ? err.message : String(err);
        const isChunkLoadErr =
          /Failed to fetch dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk/i.test(
            msg
          );
        if (isChunkLoadErr && typeof window !== 'undefined') {
          ProgressionService.flushOnPageLifecycle();
          if (typeof performance !== 'undefined' && performance.now() > 15_000) {
            showToast('New update deployed — refreshing to start Interactive Tutorial...');
            window.location.reload();
            return;
          }
          showToast('New update detected — please reload the page to start the tutorial.');
        } else {
          showToast('Unable to start Interactive Tutorial — please retry.');
        }
      });
  };

  useEffect(() => {
    if (
      starterTutorialSnap?.status !== 'running' &&
      starterTutorialSnap?.status !== 'paused_by_distance'
    ) {
      return;
    }
    const allowTechDrawerDuringScienceGate =
      (starterTutorialSnap?.science?.awaitingMilitaryTech === true ||
        starterTutorialSnap?.systems?.awaitingTech === true ||
        starterTutorialSnap?.planet?.awaitingTech === true ||
        starterTutorialSnap?.spaceShip?.awaitingTech === true) &&
      capytorioDrawerTab === 'tech';
    if (
      (capytorioDrawerTab !== 'none' && !allowTechDrawerDuringScienceGate) ||
      isPediaOpen ||
      isSettingsOpen ||
      isMenuOpen ||
      isGamePaused
    ) {
      managerRef.current?.pauseCapytorioStarterTutorialByInput();
    }
  }, [
    starterTutorialSnap?.status,
    starterTutorialSnap?.tutorialId,
    starterTutorialSnap?.science?.awaitingMilitaryTech,
    starterTutorialSnap?.systems?.awaitingTech,
    starterTutorialSnap?.planet?.awaitingTech,
    starterTutorialSnap?.spaceShip?.awaitingTech,
    capytorioDrawerTab,
    isPediaOpen,
    isSettingsOpen,
    isMenuOpen,
    isGamePaused,
  ]);

  const handleStartTutorial = (tutorial: CapyTutorial) => {
    closeAllTopBarDrawers();
    setCapytorioDrawerTab('none');
    setGamePaused(false);

    if (tutorial.launchTarget === 'capytorio_autopilot') {
      handleStartCapytorioStarterAutopilot('starter_factory');
      return;
    }
    if (tutorial.launchTarget === 'capytorio_science_autopilot') {
      handleStartCapytorioStarterAutopilot('science_factory');
      return;
    }
    if (tutorial.launchTarget === 'capytorio_red_science_autopilot') {
      handleStartCapytorioStarterAutopilot('red_science');
      return;
    }
    if (tutorial.launchTarget === 'capytorio_green_science_autopilot') {
      handleStartCapytorioStarterAutopilot('green_science');
      return;
    }
    if (tutorial.launchTarget === 'capytorio_military_science_autopilot') {
      handleStartCapytorioStarterAutopilot('military_science');
      return;
    }
    if (tutorial.launchTarget === 'capytorio_blue_science_autopilot') {
      handleStartCapytorioStarterAutopilot('blue_science');
      return;
    }
    if (tutorial.launchTarget === 'capytorio_purple_science_autopilot') {
      handleStartCapytorioStarterAutopilot('purple_science');
      return;
    }
    if (tutorial.launchTarget === 'capytorio_yellow_science_autopilot') {
      handleStartCapytorioStarterAutopilot('yellow_science');
      return;
    }
    if (tutorial.launchTarget === 'capytorio_space_science_autopilot') {
      handleStartCapytorioStarterAutopilot('space_science');
      return;
    }
    if (tutorial.launchTarget === 'capytorio_coal_power_autopilot') {
      handleStartCapytorioStarterAutopilot('coal_power');
      return;
    }
    if (tutorial.launchTarget === 'capytorio_logistics_autopilot') {
      handleStartCapytorioStarterAutopilot('logistics_network');
      return;
    }
    if (tutorial.launchTarget === 'capytorio_rail_autopilot') {
      handleStartCapytorioStarterAutopilot('rail_network');
      return;
    }
    if (tutorial.launchTarget === 'capytorio_nuclear_autopilot') {
      handleStartCapytorioStarterAutopilot('nuclear_power');
      return;
    }
    if (tutorial.launchTarget === 'capytorio_circuits_autopilot') {
      handleStartCapytorioStarterAutopilot('circuits_lab');
      return;
    }
    if (tutorial.launchTarget === 'capytorio_defense_vehicles_autopilot') {
      handleStartCapytorioStarterAutopilot('defense_vehicles');
      return;
    }
    if (tutorial.launchTarget === 'capytorio_quality_beacons_autopilot') {
      handleStartCapytorioStarterAutopilot('quality_beacons');
      return;
    }
    if (tutorial.launchTarget === 'capytorio_advanced_rail_autopilot') {
      handleStartCapytorioStarterAutopilot('advanced_rail');
      return;
    }
    if (tutorial.launchTarget === 'capytorio_blueprints_planning_autopilot') {
      handleStartCapytorioStarterAutopilot('blueprints_planning');
      return;
    }
    if (tutorial.launchTarget === 'capytorio_lava_world_autopilot') {
      handleStartCapytorioStarterAutopilot('lava_world');
      return;
    }
    if (tutorial.launchTarget === 'capytorio_zappy_world_autopilot') {
      handleStartCapytorioStarterAutopilot('zappy_world');
      return;
    }
    if (tutorial.launchTarget === 'capytorio_swamp_world_autopilot') {
      handleStartCapytorioStarterAutopilot('swamp_world');
      return;
    }
    if (tutorial.launchTarget === 'capytorio_penguin_world_autopilot') {
      handleStartCapytorioStarterAutopilot('penguin_world');
      return;
    }
    if (tutorial.launchTarget === 'capytorio_space_ship_autopilot') {
      handleStartCapytorioStarterAutopilot('space_ship');
      return;
    }
    if (tutorial.launchTarget === 'capytorio_booped_planet_autopilot') {
      handleStartCapytorioStarterAutopilot('booped_planet');
      return;
    }
    if (tutorial.launchTarget === 'capytorio_bio_world_autopilot') {
      handleStartCapytorioStarterAutopilot('bio_world');
      return;
    }

    managerRef.current?.stopCapytorioStarterTutorial(false);
    setStarterTutorialSnap(null);
    setLatchedTutorialGoals(new Set());

    if (tutorial.launchTarget === 'cosmos') {
      if (managerRef.current) {
        managerRef.current.enterInfiniteZoom(24.0, true);
        setUniverseScale(managerRef.current.getUniverseScaleTelemetry());
      }
      AudioService.playCosmicWarp(1.08);
    } else if (tutorial.launchTarget === 'sanctuary') {
      setActiveMode('sanctuary');
      setStats((prev: PlayerStats) => {
        const updated = { ...prev, selectedPlayStyle: 'sanctuary' as PlayStyle };
        ProgressionService.saveStats(updated);
        return updated;
      });
      if (managerRef.current) {
        managerRef.current.enterForestGames('sanctuary', true);
        setUniverseScale(managerRef.current.getUniverseScaleTelemetry());
      }
      AudioService.playUiClick('select');
    } else if (tutorial.launchTarget === 'capytorio') {
      handleSwitchTopLevelGame('capytorio');
    } else if (tutorial.launchTarget === 'organs_explorer') {
      const mgr = managerRef.current;
      if (mgr && universeScale.active) {
        setActiveMode('sanctuary');
        mgr.enterForestGames('sanctuary', true);
        setUniverseScale(mgr.getUniverseScaleTelemetry());
      }
      organsDropdownCollapsedRef.current = false;
      setIsTopBarVisible(false);
      setIsMenuOpen(false);
      setIsScaleAtlasOpen(false);
      setIsOpticsOpen(false);
      setIsInfographicExpanded(false);
      setIsPerfLogOpen(false);
      setCapytorioDrawerTab('none');
      setSelectedAnatomySubsystem('overview');
      if (mgr && !mgr.isAnatomyExplorerActive()) {
        mgr.focusAnatomySubsystem('overview');
      }
      setIsOrgansMenuPinned(false);
      setIsOrgansMenuOpen(true);
      AudioService.playUiClick('select');
    } else if (tutorial.launchTarget === 'genesis_setup') {
      handleOpenFirstRunSetup();
    }

    setActiveTutorial({ tutorialId: tutorial.id, stepIndex: 0 });
    showToast(`Tutorial started: ${tutorial.title}`);
  };

  // Latch interactive guided-tour goals on discrete UI state transitions (zero per-frame allocs).
  useEffect(() => {
    if (!activeTutorial) return;
    const hit: string[] = [];
    if (capytorioGraphsOpen) hit.push('capytorio_open_graphs');
    if (isCapytorioRemoteViewOpen) hit.push('capytorio_open_remote');
    if (capytorioMapSearchOpen) hit.push('capytorio_open_map_search');
    if (activeMode === 'sanctuary') hit.push('forest_sanctuary');
    if (activeMode === 'spore') hit.push('forest_spore');
    if (activeMode === 'runner') hit.push('forest_runner');
    if (activeMode === 'fallguys') hit.push('forest_fallguys');
    if (universeScale.active) hit.push('zoom_in_cosmos');
    if (isOpticsOpen) hit.push('zoom_open_optics');
    if (isStickerBookOpen) hit.push('zoom_open_stickers');
    if (universeScale.showObjectMarkers || isScaleAtlasOpen) hit.push('zoom_object_finder');
    if (isOrgansMenuOpen || isAnatomyExplorerActive) hit.push('organs_open_menu');
    if (isAnatomyCutawayVisible) hit.push('organs_toggle_cutaway');
    if (selectedAnatomySubsystem && selectedAnatomySubsystem !== 'overview') {
      hit.push('organs_select_subsystem');
    }
    if (hit.length === 0) return;
    setLatchedTutorialGoals((prev) => {
      let changed = false;
      for (let i = 0; i < hit.length; i++) {
        if (!prev.has(hit[i])) {
          changed = true;
          break;
        }
      }
      if (!changed) return prev;
      const next = new Set(prev);
      for (let i = 0; i < hit.length; i++) next.add(hit[i]);
      return next;
    });
  }, [
    activeTutorial,
    capytorioGraphsOpen,
    isCapytorioRemoteViewOpen,
    capytorioMapSearchOpen,
    activeMode,
    universeScale.active,
    universeScale.showObjectMarkers,
    isOpticsOpen,
    isStickerBookOpen,
    isScaleAtlasOpen,
    isOrgansMenuOpen,
    isAnatomyExplorerActive,
    isAnatomyCutawayVisible,
    selectedAnatomySubsystem,
  ]);

  const handleSelectTab = (tab: DockTab) => {
    if (!isTabUnlocked(tab)) {
      setAllFeaturesUnlocked(true);
    }
    setActiveTab(tab);
    setIsDockCollapsed(false);
  };

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    AudioService.setMuted(nextMuted);
    setIsMuted(nextMuted);
    if (!nextMuted) {
      AudioService.playUiClick('toggle_on');
    }
  };

  const handleToggleFullscreen = () => {
    AudioService.playUiClick('tap');
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const rootEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const canvasHostEl = mountRef.current as (HTMLDivElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    }) | null;
    const activeEl = doc.fullscreenElement || doc.webkitFullscreenElement;
    if (activeEl) {
      const exitFn = doc.exitFullscreen || doc.webkitExitFullscreen;
      if (exitFn) {
        Promise.resolve(exitFn.call(doc))
          .then(() => setIsFullscreen(false))
          .catch(() => setIsFullscreen(false));
      } else {
        setIsFullscreen(false);
      }
      return;
    }
    const reqFn = rootEl.requestFullscreen || rootEl.webkitRequestFullscreen;
    const hostReqFn = canvasHostEl?.requestFullscreen || canvasHostEl?.webkitRequestFullscreen;
    if (reqFn) {
      Promise.resolve(reqFn.call(rootEl))
        .then(() => setIsFullscreen(true))
        .catch(() => {
          if (hostReqFn && canvasHostEl) {
            Promise.resolve(hostReqFn.call(canvasHostEl))
              .then(() => setIsFullscreen(true))
              .catch(() => setIsFullscreen((prev) => !prev));
          } else {
            // Graceful immersive toggle when iframe sandbox disallows native fullscreen API
            setIsFullscreen((prev) => !prev);
          }
        });
    } else if (hostReqFn && canvasHostEl) {
      Promise.resolve(hostReqFn.call(canvasHostEl))
        .then(() => setIsFullscreen(true))
        .catch(() => setIsFullscreen((prev) => !prev));
    } else {
      setIsFullscreen((prev) => !prev);
    }
  };

  const handleToggleChaseCamera = () => {
    const nextFollow = !gameSettings.cameraFollowBehind;
    AudioService.playUiClick(nextFollow ? 'toggle_on' : 'toggle_off');
    updateGameSettings({ cameraFollowBehind: nextFollow });
    showToast(nextFollow ? 'Tracking Camera: Active' : 'Fixed Horizon Camera: Active');
  };

  const syncCosmicTelemetryNow = () => {
    if (managerRef.current?.cosmicBuilder) {
      setSimStats(managerRef.current.cosmicBuilder.getSimulationStats());
      setCosmicSimInfo(managerRef.current.cosmicBuilder.getCosmicSimTelemetry());
    }
  };

  const handleOpenJsonEditor = () => {
    AudioService.playUiClick('tap');
    setJsonDraftText(JSON.stringify(proceduralConfigRef.current, null, 2));
    setJsonValidationError(null);
    setJsonValidationWarnings([]);
    setIsScaleAtlasOpen(false);
    setIsOpticsOpen(false);
    setIsInfographicExpanded(false);
    setIsMenuOpen(false);
    setIsJsonEditorOpen(true);
  };

  const handleJsonDraftChange = (nextText: string) => {
    setJsonDraftText(nextText);
    const res = parseAndValidateProceduralConfig(nextText);
    if (res.ok) {
      setJsonValidationError(null);
      setJsonValidationWarnings(res.warnings);
    } else {
      setJsonValidationError(res.error);
      setJsonValidationWarnings([]);
    }
  };

  const applyProceduralConfigCommit = (
    cfg: ProceduralGameConfig,
    regenerate: boolean,
    closeEditor: boolean
  ) => {
    saveProceduralConfig(cfg);
    proceduralConfigRef.current = cfg;
    setProceduralConfig(cfg);
    setJsonDraftText(JSON.stringify(cfg, null, 2));
    setJsonValidationError(null);
    if (cfg.economy.unlockAllSectors || cfg.economy.unlockAllInstruments) {
      setAllFeaturesUnlocked(true);
      managerRef.current?.setAllFeaturesUnlocked(true);
    }
    if (managerRef.current) {
      managerRef.current.applyProceduralConfig(cfg, regenerate);
      setGpuTelemetry(managerRef.current.getGpuEngineTelemetry());
      setUniverseScale(managerRef.current.getUniverseScaleTelemetry());
      setSnakeTelemetry(managerRef.current.getCapySnakeTelemetry());
    }
    AudioService.playUiClick('select');
    showToast(
      regenerate
        ? `Regenerated World: ${cfg.meta.configName} (Seed ${cfg.meta.seed})`
        : `Applied Live Config: ${cfg.meta.configName}`
    );
    if (closeEditor) {
      setIsJsonEditorOpen(false);
    }
  };

  const handleApplyJsonConfig = (regenerate: boolean) => {
    const res = parseAndValidateProceduralConfig(jsonDraftText);
    if (!res.ok) {
      setJsonValidationError(res.error);
      return;
    }
    setJsonValidationWarnings(res.warnings);
    applyProceduralConfigCommit(res.config, regenerate, false);
  };

  const handleSelectProceduralPreset = (presetCfg: ProceduralGameConfig) => {
    const cloned = cloneProceduralConfig(presetCfg);
    setJsonValidationWarnings([]);
    applyProceduralConfigCommit(cloned, true, false);
  };

  const handleRandomizeProceduralSeed = () => {
    const res = parseAndValidateProceduralConfig(jsonDraftText);
    const baseCfg = res.ok
      ? cloneProceduralConfig(res.config)
      : cloneProceduralConfig(proceduralConfigRef.current);
    baseCfg.meta.seed = Math.floor(100000 + Math.random() * 899999);
    setJsonValidationWarnings([]);
    applyProceduralConfigCommit(baseCfg, true, false);
  };

  const handleFormatJsonDraft = () => {
    const res = parseAndValidateProceduralConfig(jsonDraftText);
    if (!res.ok) {
      setJsonValidationError(res.error);
      return;
    }
    setJsonValidationError(null);
    setJsonValidationWarnings(res.warnings);
    setJsonDraftText(JSON.stringify(res.config, null, 2));
  };

  const handleCopyJsonDraft = async () => {
    try {
      await navigator.clipboard.writeText(jsonDraftText);
      if (!isMountedRef.current) return;
      setJsonCopyLabel('Copied!');
      window.setTimeout(() => {
        if (isMountedRef.current) setJsonCopyLabel('Copy JSON');
      }, 1800);
    } catch {
      if (!isMountedRef.current) return;
      setJsonCopyLabel('Unavailable');
      window.setTimeout(() => {
        if (isMountedRef.current) setJsonCopyLabel('Copy JSON');
      }, 1800);
    }
  };

  const handleResetProceduralDefault = () => {
    const resetCfg = resetSavedProceduralConfig();
    setJsonValidationWarnings([]);
    applyProceduralConfigCommit(resetCfg, true, false);
  };

  const applyFirstRunDraftUpdate = (
    updater: (draft: ProceduralGameConfig) => void,
    syncStarterStats: boolean = false
  ) => {
    const next = cloneProceduralConfig(proceduralConfigRef.current);
    updater(next);
    saveProceduralConfig(next);
    proceduralConfigRef.current = next;
    setProceduralConfig(next);
    setJsonDraftText(JSON.stringify(next, null, 2));

    if (syncStarterStats) {
      setStats((prev) => {
        const unlockedCosmetics = prev.unlockedCosmetics.includes(next.player.activeHat)
          ? prev.unlockedCosmetics
          : [...prev.unlockedCosmetics, next.player.activeHat];
        const updated: PlayerStats = {
          ...prev,
          activeSkin: next.player.activeSkin,
          activeHat: next.player.activeHat,
          unlockedCosmetics,
        };
        ProgressionService.saveStats(updated);
        managerRef.current?.updateStats(updated);
        return updated;
      });
    }

    if (managerRef.current) {
      managerRef.current.applyProceduralConfig(next, false);
      setUniverseScale(managerRef.current.getUniverseScaleTelemetry());
      setSnakeTelemetry(managerRef.current.getCapySnakeTelemetry());
    }
  };

  const handleOpenFirstRunSetup = () => {
    AudioService.playUiClick('tap');
    setIsMenuOpen(false);
    setIsScaleAtlasOpen(false);
    setIsOpticsOpen(false);
    setIsInfographicExpanded(false);
    setFirstRunTab('pilot');
    setIsFirstRunSetupOpen(true);
    if (managerRef.current && universeScale.active) {
      managerRef.current.setCruiseVelocity(0);
    }
  };

  const handleCompleteFirstRunSetup = (launchFromBigBang: boolean) => {
    const cfg = cloneProceduralConfig(proceduralConfigRef.current);
    saveProceduralConfig(cfg);
    markFirstRunSetupComplete();
    setIsFirstRunSetupOpen(false);

    if (managerRef.current) {
      managerRef.current.applyProceduralConfig(cfg, false);
      if (launchFromBigBang) {
        managerRef.current.launchIntoCosmos(28.0);
        managerRef.current.setSeamlessLogScale(28.0, true);
        managerRef.current.setVesselMode(cfg.player.startingVesselMode);
        managerRef.current.setCruiseVelocity(0);
      }
      setUniverseScale(managerRef.current.getUniverseScaleTelemetry());
      setSnakeTelemetry(managerRef.current.getCapySnakeTelemetry());
    }
    AudioService.playCosmicWarp(1.2);
    const activeHeroName =
      PLAYABLE_CAPY_HEROES.find((h) => h.id === cfg.player.heroArchetypeId)?.name || 'Captain Yuzu';
    showToast(
      `Chrono-Vessel Launched · ${activeHeroName} · α⁻¹=${cfg.universe.fineStructureInverse.toFixed(1)}`
    );
  };

  const handleOpenDebugReport = () => {
    AudioService.playUiClick('tap');
    const report = managerRef.current
      ? managerRef.current.generatePerformanceDebugReport()
      : 'CapyGame: Engine not initialized';
    setDebugReportTitle('');
    setDebugReportText(report);
    setSelectedSnippet('');
    setIsDebugReportOpen(true);
    setIsReportCopied(false);
  };

  const handleOpenIncidentReport = (entry: PerformanceLogSnapshot['entries'][number]) => {
    AudioService.playUiClick('tap');
    const timeLabel =
      entry.lastElapsedLabel && entry.lastElapsedLabel !== entry.elapsedLabel
        ? `T+${entry.elapsedLabel}-${entry.lastElapsedLabel}`
        : `T+${entry.elapsedLabel}`;
    const fpsLabel =
      entry.minFps !== undefined && entry.maxFps !== undefined && entry.minFps !== entry.maxFps
        ? `${entry.minFps}-${entry.maxFps} FPS`
        : `${entry.fps} FPS`;
    setDebugReportTitle(`ALERT DIAGNOSTIC · ${timeLabel} · ${fpsLabel}`);
    const fallback = [
      '=== CAPYGAME FRAME DROP ALERT DIAGNOSTIC ===',
      `Time: ${timeLabel} | ${fpsLabel} (Spike ${entry.maxFrameMs ?? entry.frameMs}ms) | ${entry.severity.toUpperCase()}`,
      `Stage: ${entry.stageLabel}`,
      `Trigger: ${entry.cause} -> ${entry.mitigation}`,
      ...(entry.hotspotSummary ? [`Primary Culprit: ${entry.hotspotSummary}`] : []),
      '=== END OF ALERT DIAGNOSTIC ===',
    ].join('\n');
    setDebugReportText(entry.diagnosticReport || fallback);
    setSelectedSnippet('');
    setIsDebugReportOpen(true);
    setIsReportCopied(false);
  };

  const handleCopyDebugReport = async (textToCopy?: string) => {
    const text = textToCopy || (selectedSnippet ? selectedSnippet : debugReportText);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const docFocus = readDocumentFocusState();
        if (
          !canRequestProgrammaticFocus({
            hasWindowFocus: isWindowFocusedRef.current,
            documentHasFocus: docFocus.documentHasFocus,
            visibilityState: docFocus.visibilityState,
          })
        ) {
          throw new Error('Window is not focused');
        }
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setIsReportCopied(true);
      AudioService.playUiClick('select');
      const msg = textToCopy
        ? 'Incident log entry copied'
        : selectedSnippet
        ? `Selected snippet copied (${text.length} chars)`
        : 'Full performance log copied';
      showToast(msg);
      window.setTimeout(() => {
        if (isMountedRef.current) setIsReportCopied(false);
      }, 2500);
    } catch {
      showToast('Could not copy automatically. Select text below.');
    }
  };

  const handlePlaceBuilding = (def: BuildingCatalogItem) => {
    if (stats.buildings.length >= 16) {
      showToast('Sector capacity reached (16/16 structures)');
      return;
    }
    const costMult = proceduralConfigRef.current.economy.buildingCostMultiplier;
    const coinCost = ProgressionService.getBuildingCoinCost(def.type, costMult);
    const idx = stats.buildings.length;
    const clearSpot = managerRef.current?.findClearBuildingSpot(idx);
    const angle = (idx * Math.PI * 2) / 10 + 0.4;
    const radius = 8.5 + (idx % 3) * 3.8;
    const bx = clearSpot ? clearSpot.x : Math.cos(angle) * radius;
    const bz = clearSpot ? clearSpot.z : Math.sin(angle) * radius;

    const nextStats = ProgressionService.placeBuilding(
      stats,
      def.type,
      def.name,
      bx,
      bz,
      def.description,
      costMult
    );
    if (!nextStats) {
      showToast(`Requires ${coinCost}c to deploy ${def.name}`);
      return;
    }
    AudioService.playCoin();
    setStats(nextStats);
    managerRef.current?.updateStats(nextStats);
    managerRef.current?.refreshSanctuaryBuildings();
    showToast(`Deployed ${def.name} (-${coinCost}c)`);
  };

  const handleStartBuildingGhost = (def: BuildingCatalogItem) => {
    if (stats.buildings.length >= 16) {
      showToast('Sector capacity reached (16/16 structures)');
      return;
    }
    const costMult = proceduralConfigRef.current.economy.buildingCostMultiplier;
    const coinCost = ProgressionService.getBuildingCoinCost(def.type, costMult);
    if ((stats.coins ?? 0) < coinCost) {
      showToast(`Requires ${coinCost}c to place ${def.name}`);
      return;
    }
    if (activeMode !== 'sanctuary') {
      setActiveMode('sanctuary');
      managerRef.current?.switchMode('sanctuary', true);
    }
    AudioService.playUiClick('select');
    managerRef.current?.startBuildingPlacementGhost(
      def.type,
      def.name,
      def.description
    );
    setIsMenuOpen(false);
  };

  const handleUpgradeBuilding = (buildingId: string) => {
    const costMult = proceduralConfigRef.current.economy.buildingCostMultiplier;
    const target = stats.buildings.find((b) => b.id === buildingId);
    const updated = ProgressionService.upgradeBuilding(stats, buildingId, costMult);
    if (!updated) {
      if (target) {
        const reqCoins = ProgressionService.getBuildingUpgradeCoinCost(
          target.type,
          target.level,
          costMult
        );
        showToast(`Requires ${reqCoins}c to upgrade ${target.name}`);
      }
      return;
    }
    AudioService.playCoin();
    setStats(updated);
    managerRef.current?.updateStats(updated);
    managerRef.current?.refreshSanctuaryBuildings();
    showToast('Structure tier upgraded');
  };

  const handleLevelUpAbility = (upgradeKey: keyof PlayerStats['upgrades']) => {
    const curLevel = stats.upgrades[upgradeKey] || 1;
    const reqDna = ProgressionService.getAbilityUpgradeDnaCost(curLevel);
    const updated = ProgressionService.buyUpgrade(stats, upgradeKey);
    if (!updated) {
      showToast(`Requires ${reqDna} DNA to increment parameter`);
      return;
    }
    AudioService.playSplash();
    setStats(updated);
    managerRef.current?.updateStats(updated);
    showToast(`Parameter upgraded (-${reqDna} DNA)`);
  };

  const handleToggleMutation = (mutationId: MutationId) => {
    const mut = SPORE_MUTATIONS.find((m) => m.id === mutationId);
    const res = ProgressionService.unlockOrToggleMutation(stats, mutationId);
    if (!res) {
      if (mut) {
        showToast(`Requires ${mut.dnaCost} DNA to splice ${mut.name}`);
      }
      return;
    }
    AudioService.playCoin();
    managerRef.current?.updateStats(res.stats);
    setStats(res.stats);
    if (res.action === 'unlocked' && mut) {
      showToast(`Unlocked ${mut.name} (-${mut.dnaCost} DNA)`);
    }
  };

  const handleEquipHat = (hatId: string) => {
    const res = ProgressionService.unlockOrEquipCosmetic(stats, hatId);
    if (!res) {
      const cost = ProgressionService.getCosmeticCoinCost(hatId);
      showToast(`Requires ${cost}c to unlock cosmetic`);
      return;
    }
    AudioService.playCoin();
    managerRef.current?.updateStats(res.stats);
    setStats(res.stats);
    if (res.action === 'unlocked') {
      const cost = ProgressionService.getCosmeticCoinCost(hatId);
      showToast(`Unlocked & equipped headgear (-${cost}c)`);
    }
  };

  const handlePrestigeAscend = () => {
    const reqDna = ProgressionService.getPrestigeDnaCost(stats.prestigeLevel);
    const updated = ProgressionService.prestige(stats);
    if (!updated) {
      showToast(`Requires ${reqDna} DNA for Prestige Ascension`);
      return;
    }
    AudioService.playPrestigeFanfare();
    setStats(updated);
    managerRef.current?.updateStats(updated);
    showToast(`Prestige Tier ${updated.prestigeLevel} Ascended (${updated.prestigeLevel}x Coin Yield)`);
  };

  const applyReloadedLocalSave = useCallback(
    (
      reloaded: {
        stats: PlayerStats;
        settings: CapyGameSettings;
        proceduralConfig: ProceduralGameConfig;
      },
      toastMsg: string,
      options?: { settingsOnly?: boolean }
    ) => {
      setGameSettings(reloaded.settings);
      managerRef.current?.updateSettings(reloaded.settings);
      if (options?.settingsOnly) {
        if (managerRef.current) {
          setGpuTelemetry(managerRef.current.getGpuEngineTelemetry());
        }
        showToast(toastMsg);
        return;
      }
      setStats(reloaded.stats);
      const prevCfg = proceduralConfigRef.current;
      const nextCfg = reloaded.proceduralConfig;
      setProceduralConfig(nextCfg);
      if (
        prevCfg.meta.seed !== nextCfg.meta.seed ||
        prevCfg.meta.configName !== nextCfg.meta.configName
      ) {
        managerRef.current?.applyProceduralConfig(nextCfg, true);
      }
      managerRef.current?.updateStats(reloaded.stats);
      managerRef.current?.refreshSanctuaryBuildings();
      managerRef.current?.hydrateCapytorioFromStats(reloaded.stats, { markDirty: false });
      managerRef.current?.reloadYuzuBestGhostFromStorage();
      if (managerRef.current) {
        setGpuTelemetry(managerRef.current.getGpuEngineTelemetry());
        const snap = managerRef.current.getCapytorioSnapshot();
        if (snap) publishCapytorioSnap(snap);
      }
      showToast(toastMsg);
    },
    []
  );

  useEffect(() => {
    return ProgressionService.subscribeCrossTabSync((event) => {
      if (event.type === 'conflict') {
        setSaveConflict(event.conflict);
      } else if (event.type === 'auto_refreshed') {
        setSaveConflict(null);
        const settingsOnly = event.remoteMeta.kind === 'settings';
        applyReloadedLocalSave(
          {
            stats: event.stats,
            settings: event.settings,
            proceduralConfig: event.proceduralConfig,
          },
          settingsOnly
            ? 'Synced latest settings from another tab'
            : event.remoteMeta.kind === 'reset'
              ? 'Synced reset save from another tab'
              : 'Synced latest save from another tab',
          { settingsOnly }
        );
      } else if (event.type === 'resolved') {
        setSaveConflict(null);
      }
    });
  }, [applyReloadedLocalSave]);

  const handleLoadLatestSaveFromConflict = useCallback(() => {
    const reloaded = ProgressionService.reloadLatestFromStorage();
    setSaveConflict(null);
    applyReloadedLocalSave(reloaded, 'Loaded latest save from another tab');
    AudioService.playUiClick('tap');
  }, [applyReloadedLocalSave]);

  const handleKeepPlayingHereFromConflict = useCallback(() => {
    const liveFactory = managerRef.current?.serializeCapytorioStateIfLoaded();
    const latestStats: PlayerStats = liveFactory
      ? { ...statsRef.current, capytorioFactory: liveFactory }
      : statsRef.current;
    ProgressionService.claimWriteOwnershipAndFlush(latestStats, gameSettingsRef.current);
    setStats(latestStats);
    managerRef.current?.updateStats(latestStats);
    managerRef.current?.clearCapytorioDirtyFlag();
    setSaveConflict(null);
    AudioService.playUiClick('tap');
    showToast('Kept playing here — autosave resumed');
  }, []);

  const handleResetProgress = () => {
    skipWindowStatePersistRef.current = true;
    const fresh = ProgressionService.resetStats();
    setStats(fresh);
    setSaveConflict(null);
    setIsPediaOpen(false);
    setCapytorioPediaEntryId(CAPYPEDIA_ABOUT_ENTRY_ID);
    setCapytorioPediaCategory('all');
    setIsSettingsOpen(false);
    setSettingsInitialTab('gameplay');
    setCapytorioDrawerTab('none');
    setIsMenuOpen(false);
    setIsScaleAtlasOpen(false);
    setIsStickerBookOpen(false);
    setIsOpticsOpen(false);
    setIsInfographicExpanded(false);
    setIsBountiesOpen(false);
    setActiveTutorial(null);
    managerRef.current?.updateStats(fresh);
    managerRef.current?.refreshSanctuaryBuildings();
    managerRef.current?.resetCapytorioToBlankField();
    managerRef.current?.clearCapytorioDirtyFlag();
    AudioService.playSplash();
    showToast('All save data deleted');
    window.setTimeout(() => {
      skipWindowStatePersistRef.current = false;
    }, 0);
  };

  const applyImportedSaveBundle = (rawText: string): boolean => {
    const res = ProgressionService.importSaveBundleJson(rawText);
    if (!res.ok) {
      setSavePortabilityFeedback({ tone: 'error', message: res.error });
      showToast(res.error);
      return false;
    }
    setStats(res.stats);
    setGameSettings(res.settings);
    if (res.proceduralConfig) {
      setProceduralConfig(res.proceduralConfig);
      managerRef.current?.applyProceduralConfig(res.proceduralConfig, true);
    }
    if (res.firstRunSetupComplete === true) {
      setIsFirstRunSetupOpen(false);
    }
    managerRef.current?.updateStats(res.stats);
    managerRef.current?.updateSettings(res.settings);
    managerRef.current?.refreshSanctuaryBuildings();
    managerRef.current?.hydrateCapytorioFromStats(res.stats, { markDirty: false });
    managerRef.current?.reloadYuzuBestGhostFromStorage();
    if (managerRef.current) {
      setGpuTelemetry(managerRef.current.getGpuEngineTelemetry());
    }
    AudioService.playPrestigeFanfare();
    const ghostNote = res.yuzuGhostRun
      ? ` + Parkour PB (${(res.yuzuGhostRun.durationMs / 1000).toFixed(2)}s)`
      : '';
    const seedNote = res.proceduralConfig ? ` + Seed #${res.proceduralConfig.meta.seed}` : '';
    const warnNote = res.warnings.length > 0 ? ` (${res.warnings.length} sanitized)` : '';
    const okMsg = `Restored save (${res.stats.dna} DNA, ${res.stats.coins}c)${seedNote}${ghostNote}${warnNote}.`;
    setSavePortabilityFeedback({ tone: 'ok', message: okMsg });
    setSaveJsonDraft('');
    setIsSaveJsonPasteOpen(false);
    showToast(okMsg);
    return true;
  };

  const applyImportedFactoryExport = async (
    envelope: CapytorioSaveEnvelope,
    options: {
      mode: 'replace_all' | 'merge_surface';
      targetSurfaceId?: string;
      includeSharedPlayerState?: boolean;
    }
  ): Promise<boolean> => {
    const res = await ProgressionService.importCapytorioFactoryExportAsync(envelope, {
      ...options,
      statsOverride: stats,
    });
    if (!res.ok) {
      setSavePortabilityFeedback({ tone: 'error', message: res.error });
      showToast(res.error);
      return false;
    }
    setStats(res.stats);
    managerRef.current?.updateStats(res.stats);
    managerRef.current?.hydrateCapytorioFromStats(res.stats, { markDirty: false });
    AudioService.playPrestigeFanfare();
    const okMsg =
      res.mode === 'merge_surface'
        ? `Merged ${res.targetSurfaceName ?? res.targetSurfaceId ?? 'planet'} (${res.surfaceMachineCount} machines). Other planets and profile stats stayed untouched.`
        : `Restored Capytorio factory (${res.totalMachines} machines). Profile stats and settings stayed untouched.`;
    setSavePortabilityFeedback({ tone: 'ok', message: okMsg });
    setSaveJsonDraft('');
    setIsSaveJsonPasteOpen(false);
    showToast(
      res.mode === 'merge_surface'
        ? `Merged ${res.targetSurfaceName ?? 'Planet'}`
        : 'Restored Capytorio Factory'
    );
    return true;
  };

  const formatSaveExportLabel = (
    scope: SaveExportScope,
    surfaceName?: string
  ): string => {
    if (scope === 'full') return 'full profile';
    if (scope === 'factory') return 'Capytorio factory';
    return surfaceName ?? scope.slice('surface:'.length);
  };

  const handleExportSaveData = async (options: {
    scope: SaveExportScope;
    format: SaveExportFormat;
  }) => {
    try {
      const result = await ProgressionService.exportSaveDataAsync({
        scope: options.scope,
        format: options.format,
        statsOverride: stats,
        settingsOverride: gameSettings,
        proceduralConfigOverride: proceduralConfig,
      });
      try {
        const blob = new Blob([result.text], { type: result.mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = result.fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } catch {
        // Fallback to paste preview if blob downloads are restricted
        setSaveJsonDraft(result.text);
      }
      const label = formatSaveExportLabel(result.scope, result.surfaceName);
      const kbOut = (result.outputBytes / 1024).toFixed(1);
      const kbRaw = (result.rawBytes / 1024).toFixed(1);
      const savedPct =
        result.rawBytes > 0
          ? Math.max(0, Math.round((1 - result.outputBytes / result.rawBytes) * 100))
          : 0;
      const msg = result.compressed
        ? `Exported ${label} (${result.fileName} · ${kbOut} KB vs ${kbRaw} KB raw · ${savedPct}% smaller).`
        : `Exported ${label} (${result.fileName} · ${kbOut} KB).`;
      setSavePortabilityFeedback({ tone: 'ok', message: msg });
      showToast(`Exported ${label} (.${result.format})`);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Failed to export save data.';
      setSavePortabilityFeedback({ tone: 'error', message: errMsg });
      showToast(errMsg);
    }
  };

  const handleCopySaveData = async (options: {
    scope: SaveExportScope;
    format: SaveExportFormat;
  }) => {
    try {
      const result = await ProgressionService.exportSaveDataAsync({
        scope: options.scope,
        format: options.format,
        statsOverride: stats,
        settingsOverride: gameSettings,
        proceduralConfigOverride: proceduralConfig,
      });
      setSaveJsonDraft(result.text);
      setIsSaveJsonPasteOpen(true);
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(result.text);
        }
      } catch {
        // Clipboard may be blocked in non-HTTPS contexts; preview remains open for manual copy
      }
      const label = formatSaveExportLabel(result.scope, result.surfaceName);
      const kbOut = (result.outputBytes / 1024).toFixed(1);
      setSavePortabilityFeedback({
        tone: 'ok',
        message: `Copied ${label} (.${result.format}, ${kbOut} KB) to clipboard and opened preview.`,
      });
      showToast(`Copied ${label} (.${result.format})`);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Failed to copy save export.';
      setSavePortabilityFeedback({ tone: 'error', message: errMsg });
      showToast(errMsg);
    }
  };

  const getHighScoreForMode = (mode: PlayStyle): number => {
    if (mode === 'spore') return stats.highScoreSpore;
    if (mode === 'capytorio') return stats.highScoreCapytorio;
    if (mode === 'runner') return stats.highScoreRunner;
    if (mode === 'fallguys') return stats.highScoreFallGuys;
    return stats.buildings.length;
  };

  const setVirtualInput = (x: number, z: number) => {
    if (!managerRef.current) return;
    managerRef.current.moveInput.x = x;
    managerRef.current.moveInput.z = z;
  };

  const currentModeInfo =
    PLAY_STYLE_LIST.find((m) => m.id === activeMode) ?? PLAY_STYLE_LIST[0];
  const currentZone = ZONE_LOCATIONS[activeMode];
  const activeGame: TopLevelGameMode =
    universeScale.activeGame ??
    resolveTopLevelGameMode(
      universeScale.active,
      activeMode,
      Boolean(universeScale.isCapytorioOrbitalFlight)
    );
  const isPureInfiniteZoom = activeGame === 'infinite_zoom';
  const isForestGames = activeGame === 'forest_games';
  const isCapytorioGame = activeGame === 'capytorio';
  const isCapytorioOrbitalFlight = Boolean(universeScale.isCapytorioOrbitalFlight);

  useEffect(() => {
    syncBackgroundSuspensionRef.current?.();
  }, [activeGame]);

  // Privacy-first anonymous gameplay & performance analytics (strictly off the render loop)
  const analyticsPerfRef = useRef({
    activeGame,
    liveFps: perfLog.liveFps,
    drawCalls: gpuTelemetry.drawCalls,
    gpuPreset: gameSettings.gpuQualityPreset,
  });
  analyticsPerfRef.current.activeGame = activeGame;
  analyticsPerfRef.current.liveFps = perfLog.liveFps;
  analyticsPerfRef.current.drawCalls = gpuTelemetry.drawCalls;
  analyticsPerfRef.current.gpuPreset = gameSettings.gpuQualityPreset;

  const analyticsPrevModeRef = useRef<TopLevelGameMode | null>(null);
  const analyticsPrevTutorialRef = useRef<string | null>(null);
  const analyticsPrevStickersRef = useRef<number>((stats.discoveredForestSpecimens ?? []).length);
  const analyticsPrevZoomBandRef = useRef<string | null>(null);
  const analyticsPrevFreeBuildRef = useRef<boolean>(Boolean(gameSettings.capytorioFreeBuildMode));
  const analyticsPrevMachineCountRef = useRef<number | null>(null);
  const analyticsPrevSanctuaryBuildingsRef = useRef<number>(stats.buildings.length);
  const analyticsPrevMenuRef = useRef({
    settingsOpen: isSettingsOpen,
    settingsTab: settingsInitialTab,
    advancedMode: Boolean(gameSettings.advancedMode),
    pediaOpen: isPediaOpen,
    drawerTab: capytorioDrawerTab,
    forestMenuOpen: isMenuOpen,
    scaleAtlasOpen: isScaleAtlasOpen,
    opticsOpen: isOpticsOpen,
    organsOpen: isOrgansMenuOpen,
    feedbackOpen: isFeedbackOpen,
  });

  useEffect(() => {
    configureGameAnalytics({
      enabled: gameSettings.anonymousAnalyticsEnabled !== false,
      activeMode: analyticsPerfRef.current.activeGame,
    });
    startGameAnalyticsSession(analyticsPerfRef.current.activeGame);
  }, [gameSettings.anonymousAnalyticsEnabled]);

  useEffect(() => {
    setAnalyticsActiveMode(activeGame);
    if (analyticsPrevModeRef.current === null) {
      analyticsPrevModeRef.current = activeGame;
      return;
    }
    if (analyticsPrevModeRef.current !== activeGame) {
      const prev = analyticsPrevModeRef.current;
      analyticsPrevModeRef.current = activeGame;
      trackGameEvent('mode_switch', {
        contextPrimary: activeGame,
        contextSecondary: prev,
      });
    }
  }, [activeGame]);

  useEffect(() => {
    if (!starterTutorialSnap) {
      analyticsPrevTutorialRef.current = null;
      return;
    }
    const kind = starterTutorialSnap.tutorialId || 'starter_factory';
    const key = `${kind}:${starterTutorialSnap.status}`;
    if (analyticsPrevTutorialRef.current === key) return;
    analyticsPrevTutorialRef.current = key;
    if (starterTutorialSnap.status === 'running') {
      trackGameEvent('tutorial_start', { contextPrimary: kind });
    } else if (starterTutorialSnap.status === 'completed') {
      trackGameEvent('tutorial_complete', {
        contextPrimary: kind,
        valuePrimary: starterTutorialSnap.phaseCount ?? 0,
      });
    }
  }, [starterTutorialSnap]);

  useEffect(() => {
    const count = (stats.discoveredForestSpecimens ?? []).length;
    if (count > analyticsPrevStickersRef.current) {
      trackGameEvent('forest_activity', {
        contextPrimary: 'sticker_unlock',
        valuePrimary: count,
      });
    }
    analyticsPrevStickersRef.current = count;
  }, [stats.discoveredForestSpecimens]);

  useEffect(() => {
    if (!isPureInfiniteZoom) return;
    const band = universeScale.bandId || null;
    if (!band || band === analyticsPrevZoomBandRef.current) return;
    analyticsPrevZoomBandRef.current = band;
    trackGameEvent('zoom_milestone', {
      contextPrimary: band,
      valuePrimary: Math.round(universeScale.logScaleMeters),
    });
  }, [isPureInfiniteZoom, universeScale.bandId, universeScale.logScaleMeters]);

  useEffect(() => {
    const next = Boolean(gameSettings.capytorioFreeBuildMode);
    if (next !== analyticsPrevFreeBuildRef.current) {
      analyticsPrevFreeBuildRef.current = next;
      trackGameEvent('capytorio_milestone', {
        contextPrimary: 'free_build_toggle',
        valuePrimary: next ? 1 : 0,
      });
    }
  }, [gameSettings.capytorioFreeBuildMode]);

  useEffect(() => {
    if (activeGame !== 'capytorio') {
      analyticsPrevMachineCountRef.current = null;
      return;
    }
    const handleSnapshot = () => {
      const snap = capytorioUiStore.getSnapshot();
      if (!snap) {
        analyticsPrevMachineCountRef.current = null;
        return;
      }
      const nextCount = snap.machineCount;
      const prevCount = analyticsPrevMachineCountRef.current;
      analyticsPrevMachineCountRef.current = nextCount;
      if (prevCount === null || nextCount === prevCount) return;
      if (starterTutorialSnap?.status === 'running') return;
      const delta = nextCount - prevCount;
      if (nextCount === 0 && prevCount > 10) return;
      if (Math.abs(delta) > 250) return;
      const toolSlug = snap.selectedTool || (delta > 0 ? 'machine' : 'demolish');
      accumulateGameCounter(
        'building_action',
        delta > 0 ? 'capytorio_place' : 'capytorio_demolish',
        toolSlug,
        Math.abs(delta),
        { valuePrimary: nextCount }
      );
    };
    handleSnapshot();
    return capytorioUiStore.subscribe(handleSnapshot);
  }, [activeGame, capytorioUiStore, starterTutorialSnap?.status]);

  useEffect(() => {
    const nextCount = stats.buildings.length;
    const prevCount = analyticsPrevSanctuaryBuildingsRef.current;
    analyticsPrevSanctuaryBuildingsRef.current = nextCount;
    if (nextCount <= prevCount) return;
    const delta = nextCount - prevCount;
    if (delta > 4) return;
    const latest = stats.buildings[nextCount - 1];
    accumulateGameCounter(
      'building_action',
      'sanctuary_place',
      latest?.type || 'sanctuary_building',
      delta,
      { valuePrimary: nextCount }
    );
  }, [stats.buildings]);

  useEffect(() => {
    const prev = analyticsPrevMenuRef.current;
    const nextAdvanced = Boolean(gameSettings.advancedMode);
    if (isSettingsOpen && !prev.settingsOpen) {
      trackGameEvent('menu_action', {
        contextPrimary: 'settings_open',
        contextSecondary: settingsInitialTab,
      });
    } else if (isSettingsOpen && settingsInitialTab !== prev.settingsTab) {
      trackGameEvent('menu_action', {
        contextPrimary: 'settings_tab',
        contextSecondary: settingsInitialTab,
      });
    }
    if (nextAdvanced !== prev.advancedMode) {
      trackGameEvent('menu_action', {
        contextPrimary: 'ui_mode',
        contextSecondary: nextAdvanced ? 'advanced' : 'basic',
      });
    }
    if (isPediaOpen && !prev.pediaOpen) {
      trackGameEvent('menu_action', {
        contextPrimary: 'capypedia',
        contextSecondary: activeGame,
      });
    }
    if (capytorioDrawerTab !== 'none' && capytorioDrawerTab !== prev.drawerTab) {
      trackGameEvent('menu_action', {
        contextPrimary: 'capytorio_drawer',
        contextSecondary: capytorioDrawerTab,
      });
    }
    if (isMenuOpen && !prev.forestMenuOpen) {
      trackGameEvent('menu_action', {
        contextPrimary: 'forest_menu',
        contextSecondary: activeMode,
      });
    }
    if (isScaleAtlasOpen && !prev.scaleAtlasOpen) {
      trackGameEvent('menu_action', {
        contextPrimary: 'scale_atlas',
        contextSecondary: 'open',
      });
    }
    if (isOpticsOpen && !prev.opticsOpen) {
      trackGameEvent('menu_action', {
        contextPrimary: 'cosmic_optics',
        contextSecondary: 'open',
      });
    }
    if (isOrgansMenuOpen && !prev.organsOpen) {
      trackGameEvent('menu_action', {
        contextPrimary: 'anatomy_menu',
        contextSecondary: 'open',
      });
    }
    if (isFeedbackOpen && !prev.feedbackOpen) {
      trackGameEvent('menu_action', {
        contextPrimary: 'feedback_modal',
        contextSecondary: activeGame,
      });
    }
    analyticsPrevMenuRef.current = {
      settingsOpen: isSettingsOpen,
      settingsTab: settingsInitialTab,
      advancedMode: nextAdvanced,
      pediaOpen: isPediaOpen,
      drawerTab: capytorioDrawerTab,
      forestMenuOpen: isMenuOpen,
      scaleAtlasOpen: isScaleAtlasOpen,
      opticsOpen: isOpticsOpen,
      organsOpen: isOrgansMenuOpen,
      feedbackOpen: isFeedbackOpen,
    };
  }, [
    activeGame,
    activeMode,
    capytorioDrawerTab,
    gameSettings.advancedMode,
    isFeedbackOpen,
    isMenuOpen,
    isOpticsOpen,
    isOrgansMenuOpen,
    isPediaOpen,
    isScaleAtlasOpen,
    isSettingsOpen,
    settingsInitialTab,
  ]);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const snap = analyticsPerfRef.current;
      if (snap.liveFps <= 0) return;
      trackGameEvent('perf_health', {
        contextPrimary: snap.activeGame,
        contextSecondary: snap.gpuPreset,
        durationSec: 60,
        valuePrimary: Math.round(snap.liveFps),
        valueSecondary: Math.round(snap.drawCalls),
      });
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const unlockedCount = PROGRESSIVE_UNLOCKS.filter(
    (u) => allFeaturesUnlocked || stats.dna >= u.requiredDna
  ).length;

  const showTouchDpad =
    cosmicStage === 'playing' && gameSettings.touchControlsMode === 'always';

  const activeGalaxy = COSMIC_GALAXIES[selectedGalaxyIdx] || COSMIC_GALAXIES[0];
  const activeStar =
    activeGalaxy.starSystems[selectedStarIdx] || activeGalaxy.starSystems[0];
  const activePlanet =
    activeStar.planets[selectedPlanetIdx] || activeStar.planets[0];
  const defaultFallbackSpot = activePlanet.landingSpots[0] || {
    id: `${activePlanet.id}_probe`,
    name: `${activePlanet.name} Atmospheric Survey`,
    subtitle: 'High-altitude probe reconnaissance',
    lat: 0,
    lon: 0,
    biome: {
      biomeName: `${activePlanet.name} Stratosphere`,
      skyHex: activePlanet.atmosphereHex,
      fogHex: activePlanet.colorHex,
      oceanHex: activePlanet.colorHex,
      islandGrassHex: activePlanet.continentHex,
      beachSandHex: activePlanet.continentHex,
      floraPaletteHexes: [activePlanet.colorHex, activePlanet.continentHex, activePlanet.atmosphereHex],
      gravityMultiplier: 1.0,
    },
  };
  const activeLandingSpot =
    activePlanet.landingSpots[selectedLandingIdx] || defaultFallbackSpot;
  const activeCapyHero =
    PLAYABLE_CAPY_HEROES[selectedCapyHeroIdx] || PLAYABLE_CAPY_HEROES[0];

  const infographicStageTag =
    cosmicStage === 'singularity'
      ? 'T = 0.00s'
      : cosmicStage === 'big_bang'
      ? cosmicSimInfo.epoch === 'inflation'
        ? 'INFLATION'
        : cosmicSimInfo.epoch === 'gravitational_collapse'
        ? 'GRAVITY COLLAPSE'
        : 'FLUID ACCRETION'
      : cosmicStage === 'universe_flight'
      ? 'SCALE 1/4'
      : cosmicStage === 'galaxy_view'
      ? 'SCALE 2/4'
      : cosmicStage === 'star_system_view'
      ? 'SCALE 3/4'
      : cosmicStage === 'planet_orbit'
      ? 'SCALE 4/4'
      : cosmicStage === 'planet_descent'
      ? 'DESCENT'
      : 'SURFACE';

  const infographicTargetTitle =
    cosmicStage === 'singularity'
      ? 'Primordial Singularity'
      : cosmicStage === 'big_bang'
      ? `${cosmicSimInfo.epochLabel} (${cosmicSimInfo.coalescencePercent}%)`
      : cosmicStage === 'universe_flight'
      ? activeGalaxy.name
      : cosmicStage === 'galaxy_view'
      ? activeStar.name
      : cosmicStage === 'star_system_view'
      ? activePlanet.name
      : cosmicStage === 'planet_orbit' || cosmicStage === 'planet_descent'
      ? activeLandingSpot.name
      : `${activeCapyHero.name} · ${activeCapyHero.title}`;

  return (
    <div className="relative w-full h-screen overflow-hidden select-none bg-[#000000] font-sans text-zinc-100">
      {/* Contiguous 3D WebGL World Canvas with Direct Touch, Wheel Zoom & Pointer Steering */}
      <div
        ref={mountRef}
        data-testid="capygame-canvas-container"
        onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUpOrCancel}
        onPointerCancel={handleCanvasPointerUpOrCancel}
        onLostPointerCapture={handleCanvasPointerUpOrCancel}
        onPointerLeave={() => {
          setCapytorioPointerHoverActive(false);
          managerRef.current?.clearCapytorioPointerHover();
        }}
        onContextMenu={(e) => e.preventDefault()}
        style={{ touchAction: 'none' }}
        className="absolute inset-0 w-full h-full cursor-crosshair active:cursor-grabbing"
      />

      {/* WebGL Error Fallback Card */}
      {webglError && (
        <div
          data-testid="capygame-webgl-error"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/95 select-text"
        >
          <div className="max-w-md w-full bg-zinc-900 rounded-xl p-5 shadow-2xl border border-white/15 text-zinc-100 space-y-4">
            <div className="flex items-center gap-3 text-amber-400">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold tracking-wide uppercase text-zinc-100">
                  WebGL 3D Context Unavailable
                </h2>
                <p className="text-[11px] text-zinc-400">
                  Hardware or software 3D rendering could not be initialized
                </p>
              </div>
            </div>
            <pre className="text-xs font-mono text-zinc-300 leading-relaxed bg-zinc-950 p-3 rounded-lg border border-white/10 whitespace-pre-wrap break-words max-h-40 overflow-y-auto select-text cursor-text">
              {webglError}
            </pre>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                data-testid="webgl-error-copy-btn"
                onClick={() => void handleCopyDebugReport(webglError)}
                className="py-2 px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-medium cursor-pointer border border-white/10 select-none"
              >
                Copy Error
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="flex-1 py-2 px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-medium cursor-pointer border border-white/10 select-none"
              >
                Reinitialize Context
              </button>
            </div>
          </div>
        </div>
      )}

      <CapyWebGlContextBanner
        isContextLost={isWebGlContextLost && !webglError}
        onReloadScene={() => window.location.reload()}
      />

      <CapySaveConflictBanner
        conflict={saveConflict}
        onLoadLatestSave={handleLoadLatestSaveFromConflict}
        onKeepPlayingHere={handleKeepPlayingHereFromConflict}
      />

      {/* Subtle HUD Notice when Free Mouselook (M) is Active */}
      {isFreeMouselook && (
        <div
          data-testid="mouselook-active-pill"
          className="fixed bottom-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-zinc-950/90 border border-sky-400/50 text-sky-200 text-[11px] font-mono shadow-xl pointer-events-auto"
        >
          <Crosshair className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span>Free Mouselook Active · Press M or Esc to unlock</span>
          <button
            type="button"
            onClick={() => setFreeMouselookActive(false)}
            className="px-1.5 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-zinc-200 text-[10px] cursor-pointer"
          >
            Unlock
          </button>
        </div>
      )}

      {/* Minimal Vector Reticle when Dragging on Screen */}
      {touchVisual.active && (
        <div
          data-testid="touch-joystick-indicator"
          className="fixed inset-0 pointer-events-none z-10"
        >
          <div
            style={{
              left: `${touchVisual.originX - 36}px`,
              top: `${touchVisual.originY - 36}px`,
            }}
            className="fixed w-[72px] h-[72px] rounded-full border border-white/30 bg-zinc-950/40"
          />
          <div
            style={{
              left: `${touchVisual.currentX - 12}px`,
              top: `${touchVisual.currentY - 12}px`,
            }}
            className="fixed w-[24px] h-[24px] rounded-full bg-sky-400/80 border border-white"
          />
        </div>
      )}

      {/* Touch Long-Press Radial Hold Ring (suppressed for first 140ms and aborted on pinch/pan > 6px) */}
      {touchHoldVisual.active && (
        <div
          data-testid="capytorio-touch-hold-ring"
          style={{
            left: `${touchHoldVisual.x - 24}px`,
            top: `${touchHoldVisual.y - 24}px`,
          }}
          className="fixed z-20 pointer-events-none w-12 h-12 rounded-full border-2 border-[#f4b054] bg-[#16181c]/60 shadow-[0_0_12px_rgba(244,176,84,0.45)] flex items-center justify-center animate-pulse"
        >
          <span className="w-2.5 h-2.5 rounded-full bg-[#f4b054]" />
        </div>
      )}

      {/* Subtle White Flash Overlay on Singularity Ignition */}
      {bigBangFlashOpacity > 0.01 && (
        <div
          data-testid="big-bang-flash-overlay"
          style={{ opacity: bigBangFlashOpacity }}
          className="fixed inset-0 z-20 pointer-events-none bg-white transition-opacity duration-75"
        />
      )}

      {/* =====================================================================
          TOP-DOWN SOLAR SYSTEM CHART OVERLAY
          Always labels all visible planets and their orbital rings when zoomed
          out from planet orbit into the Solar System. Tapping any planet flies
          directly to its orbit (replacing the old bottom-bar planet buttons).
         ===================================================================== */}
      {universeScale.active &&
        universeScale.solarMapActive &&
        ((universeScale.solarPlanets?.length ?? 0) > 0 ||
          (universeScale.solarOrbitLabels?.length ?? 0) > 0) && (
          <div
            data-testid="solar-system-map-overlay"
            aria-label="Solar System Map"
            className="fixed inset-0 z-20 pointer-events-none overflow-hidden select-none"
          >
            {(universeScale.solarOrbitLabels ?? []).map((orb) => (
              <div
                key={orb.id}
                data-testid={`solar-orbit-label-${orb.id}`}
                style={{
                  transform: `translate3d(${orb.screenX}px, ${orb.screenY}px, 0)`,
                }}
                className="absolute top-0 left-0 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap"
              >
                <span
                  style={{
                    color: orb.isOrbitalPlanet || orb.isCapytorioPlanet ? orb.colorCss : '#94a3b8',
                  }}
                  className={`font-mono text-[9.5px] tracking-wide uppercase [text-shadow:0_1px_4px_rgba(0,0,0,0.95)] ${
                    orb.isOrbitalPlanet || orb.isCapytorioPlanet
                      ? 'opacity-85 font-medium'
                      : 'opacity-55'
                  }`}
                >
                  {orb.label} · {orb.auLabel}
                </span>
              </div>
            ))}
            {(universeScale.solarPlanets ?? []).map((p) => {
              const targetOrbitalId = p.orbitalPlanetId ?? p.capytorioPlanetId;
              const canFlyToOrbit = Boolean(targetOrbitalId);
              const isCurrent = Boolean(p.isCurrentPlanet);
              return (
                <div
                  key={p.id}
                  style={{
                    transform: `translate3d(${p.screenX}px, ${p.screenY}px, 0)`,
                  }}
                  className="absolute top-0 left-0"
                >
                  <button
                    type="button"
                    data-testid={`solar-planet-label-${p.id}`}
                    data-orbital-planet={targetOrbitalId ?? ''}
                    data-capytorio-planet={p.capytorioPlanetId ?? ''}
                    data-current-planet={isCurrent ? 'true' : 'false'}
                    disabled={universeScale.ufoFlightPhase === 'orbital_descent'}
                    onClick={() => {
                      if (targetOrbitalId) {
                        managerRef.current?.flyToOrbitalPlanet(targetOrbitalId, {
                          autoLand: false,
                        });
                      } else {
                        AudioService.playCosmicWarp(1.06);
                        managerRef.current?.setSeamlessLogScale(p.targetLogMeters, false);
                      }
                    }}
                    title={
                      canFlyToOrbit
                        ? `Tap to fly to ${p.label} orbit (${p.sublabel})`
                        : `Tap to focus ${p.label} (${p.sublabel})`
                    }
                    aria-label={
                      canFlyToOrbit
                        ? `Fly to ${p.label} orbit (${p.sublabel})`
                        : `Focus ${p.label} (${p.sublabel})`
                    }
                    className="pointer-events-auto group -translate-y-1/2 -translate-x-2 min-h-[40px] pl-1 pr-2 py-1 flex items-center gap-1.5 text-left whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-300 transition-opacity hover:opacity-100"
                  >
                    <span
                      aria-hidden="true"
                      style={{ borderColor: p.colorCss }}
                      className={`w-2.5 h-2.5 rotate-45 border shrink-0 transition-transform group-hover:scale-125 ${
                        isCurrent ? 'bg-white/25 border-2' : 'bg-zinc-950/60'
                      }`}
                    />
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: p.colorCss }}
                      className="w-3 h-px opacity-75 shrink-0"
                    />
                    <span className="flex flex-col leading-tight [text-shadow:0_1px_5px_rgba(0,0,0,0.96)]">
                      <span
                        style={{ color: p.colorCss }}
                        className={`font-mono tracking-tight ${
                          canFlyToOrbit
                            ? 'text-[12px] font-bold group-hover:underline'
                            : 'text-[10.5px] font-semibold opacity-80'
                        }`}
                      >
                        {p.label}
                        {isCurrent && (
                          <span className="ml-1 text-[9.5px] font-normal text-cyan-200 uppercase">
                            · Here
                          </span>
                        )}
                      </span>
                      <span className="font-mono text-[9.5px] tabular-nums text-zinc-300/90">
                        {p.sublabel}
                        {canFlyToOrbit && !isCurrent ? ' · Fly' : ''}
                      </span>
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        )}

      {/* =====================================================================
          UNLOCKABLE 1:1 OBJECT FINDER MARKERS (Screen-Space Reticles & Callouts)
          Projects crisp HUD diamond brackets onto sub-pixel planets, moons,
          stellar cores, and atomic nuclei so tiny 1:1 objects can be located
          and clicked to zoom directly to their physical scale.
         ===================================================================== */}
      {universeScale.active &&
        universeScale.showObjectMarkers &&
        universeScale.markers.length > 0 && (
          <div
            data-testid="object-finder-markers-layer"
            className="fixed inset-0 z-20 pointer-events-none overflow-hidden"
          >
            {universeScale.markers
              .filter((m) => !(universeScale.solarMapActive && m.id.startsWith('marker_planet_')))
              .map((m) => (
                <div
                  key={m.id}
                  style={{
                    transform: `translate3d(${m.screenX}px, ${m.screenY}px, 0)`,
                  }}
                  className="absolute top-0 left-0"
                >
                  <div
                    aria-hidden="true"
                    style={{ borderColor: m.colorCss }}
                    className="w-3.5 h-3.5 -translate-x-1/2 -translate-y-1/2 rotate-45 border bg-zinc-950/30"
                  />
                  <button
                    type="button"
                    data-testid={`object-marker-${m.id}`}
                    onClick={() => {
                      const targetPlanet = resolveOrbitalPlanetFromMarkerId(m.id);
                      if (targetPlanet) {
                        managerRef.current?.flyToOrbitalPlanet(targetPlanet, { autoLand: false });
                      } else {
                        AudioService.playCosmicWarp(1.06);
                        managerRef.current?.setSeamlessLogScale(m.targetLogMeters, false);
                      }
                    }}
                    title={`Focus ${m.label} (${m.sublabel})`}
                    className="pointer-events-auto absolute left-3 -top-2.5 px-1.5 py-0.5 rounded bg-zinc-950/90 hover:bg-zinc-900 border border-white/15 text-left whitespace-nowrap cursor-pointer transition-colors"
                  >
                    <div
                      style={{ color: m.colorCss }}
                      className="text-[10px] font-mono font-semibold leading-tight"
                    >
                      {m.label}
                    </div>
                    <div className="text-[9px] font-mono text-zinc-400 tabular-nums leading-tight">
                      {m.sublabel}
                    </div>
                  </button>
                </div>
              ))}
          </div>
        )}

      {/* =====================================================================
          UNIFIED FLOATING TOP PILL BAR + COMPACT RIGHT-ALIGNED DROPDOWN MENU
          Single consistent dark-glass pill/card style across all 3 modes —
          zero full-width header flip, zero second-row menu strip, zero HUD jump.
         ===================================================================== */}
      <nav
        data-testid="unified-top-bar"
        data-ui-mode={isAdvancedMode ? 'advanced' : 'basic'}
        data-active-game={activeGame}
        aria-label="CapyGame Controls and Menu"
        className="fixed top-0 inset-x-0 z-40 hud-safe-top px-2 flex items-center justify-between gap-1.5 pointer-events-none whitespace-nowrap"
      >
        {/* LEFT FLOATING PILLS: Mode-Specific Quick Controls (empty in Capytorio so Undo stays clean) */}
        <div className="flex items-center gap-1 min-w-0 shrink pointer-events-auto">
          {universeScale.active && (
            <div
              data-testid="universe-scale-hud"
              data-scale-band={universeScale.bandId}
              data-seamless-active={universeScale.active ? 'true' : 'false'}
              className="flex items-center gap-1 min-w-0 shrink"
            >
              {isAdvancedMode && (
                <button
                  type="button"
                  data-testid="scale-zoom-out-btn"
                  onClick={() => managerRef.current?.stepScaleBand(1)}
                  title="Zoom Out 1 Scale Band (Toward Big Bang 10^+30m)"
                  aria-label="Zoom Out Scale"
                  className="hidden sm:flex w-7 h-7 items-center justify-center rounded-md bg-zinc-950/90 hover:bg-zinc-900 text-zinc-200 border border-white/15 shadow-lg cursor-pointer shrink-0 transition-colors"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
              )}

              <button
                type="button"
                data-testid="toggle-scale-atlas-btn"
                aria-expanded={isScaleAtlasOpen}
                onClick={() => {
                  AudioService.playUiClick('tap');
                  setIsTopBarVisible(false);
                  setIsScaleAtlasOpen((prev) => {
                    const next = !prev;
                    if (next) {
                      setIsOpticsOpen(false);
                      setIsInfographicExpanded(false);
                      setIsMenuOpen(false);
                    }
                    return next;
                  });
                }}
                title={
                  isAdvancedMode
                    ? 'Open 65-Orders-of-Magnitude Universe Scale Scrubber'
                    : 'Choose Zoom Level & Sticker Book'
                }
                className={`h-7 px-2 rounded-md border flex items-center gap-1 text-left shadow-lg transition-colors cursor-pointer ${
                  isScaleAtlasOpen
                    ? 'bg-sky-500/20 border-sky-400/60 text-zinc-100'
                    : 'bg-zinc-950/90 hover:bg-zinc-900 border-white/15 text-zinc-100'
                }`}
              >
                {isAdvancedMode ? (
                  <>
                    <span
                      data-testid="compact-scale-exponent"
                      className="text-[10px] font-mono tabular-nums text-sky-400 font-semibold"
                    >
                      {universeScale.scientificLabel}
                    </span>
                    <span className="hidden sm:inline text-zinc-600 text-[10px]">·</span>
                    <span className="hidden sm:inline text-[11px] font-medium text-zinc-200 max-w-[140px] lg:max-w-[185px] truncate">
                      {universeScale.bandId === 'leaf_fur_micro' && universeScale.forestSpecimenLabel
                        ? `Leaf & Fur · ${universeScale.forestSpecimenLabel}`
                        : UNIVERSE_SCALE_BANDS[universeScale.bandIndex]?.shortLabel || 'Scale'}
                    </span>
                  </>
                ) : (
                  <span className="flex items-center gap-1 min-w-0 max-w-[128px] sm:max-w-[230px]">
                    <span className="text-[11px] font-medium text-zinc-100 truncate">
                      {universeScale.bandId === 'leaf_fur_micro' && universeScale.forestSpecimenLabel
                        ? `Glade · ${universeScale.forestSpecimenLabel}`
                        : UNIVERSE_SCALE_BANDS[universeScale.bandIndex]?.shortLabel || 'Zoom'}
                    </span>
                    <span
                      data-testid="basic-top-scale-readout"
                      className="hidden sm:inline text-[10px] font-mono tabular-nums text-sky-300 shrink-0"
                    >
                      · {universeScale.scaleFormatted}
                    </span>
                  </span>
                )}
                <ChevronDown
                  className={`w-3 h-3 text-zinc-400 shrink-0 transition-transform ${
                    isScaleAtlasOpen ? 'rotate-180 text-sky-400' : ''
                  }`}
                />
              </button>

              {isAdvancedMode && (
                <input
                  type="range"
                  min={MIN_UNIVERSE_LOG_METERS}
                  max={MAX_UNIVERSE_LOG_METERS}
                  step={0.05}
                  value={universeScale.targetLogScaleMeters}
                  onChange={(e) => {
                    managerRef.current?.setSeamlessLogScale(parseFloat(e.target.value), false);
                  }}
                  aria-label="Inline Universe Scale Slider"
                  title={`Scale: ${universeScale.scientificLabel} (${universeScale.bandTitle})`}
                  className="hidden xl:block w-24 accent-sky-400 cursor-pointer h-1 bg-zinc-800 rounded-lg mx-0.5"
                />
              )}

              {isAdvancedMode && (
                <button
                  type="button"
                  data-testid="scale-zoom-in-btn"
                  onClick={() => managerRef.current?.stepScaleBand(-1)}
                  title="Zoom In 1 Scale Band (Toward Electron & Photon 10^-35m)"
                  aria-label="Zoom In Scale"
                  className="hidden sm:flex w-7 h-7 items-center justify-center rounded-md bg-zinc-950/90 hover:bg-zinc-900 text-zinc-200 border border-white/15 shadow-lg cursor-pointer shrink-0 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              )}

              {isAdvancedMode && (
                <button
                  type="button"
                  data-testid="toggle-optics-panel-btn"
                  aria-expanded={isOpticsOpen}
                  onClick={() => {
                    AudioService.playUiClick('tap');
                    setIsTopBarVisible(false);
                    setIsOpticsOpen((prev) => {
                      const next = !prev;
                      if (next) {
                        setIsScaleAtlasOpen(false);
                        setIsInfographicExpanded(false);
                        setIsMenuOpen(false);
                      }
                      return next;
                    });
                  }}
                  title="Cosmic Optics: 1:1 Physical Scale, Object Finder Markers & Reality Rescaler"
                  className={`h-7 px-2 rounded-md border flex items-center gap-1 text-[10px] font-mono tabular-nums shadow-lg transition-colors cursor-pointer shrink-0 ${
                    isOpticsOpen || universeScale.showObjectMarkers || universeScale.realityScaleGamma < 0.99
                      ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                      : 'bg-zinc-950/90 hover:bg-zinc-900 border-white/15 text-zinc-200'
                  }`}
                >
                  <Crosshair className="w-3 h-3 text-sky-400 shrink-0" />
                  <span data-testid="compact-scale-ratio-badge">
                    {universeScale.realityScaleGamma >= 0.99
                      ? '1:1'
                      : `γ${universeScale.realityScaleGamma.toFixed(2)}`}
                    {universeScale.showObjectMarkers ? '·M' : ''}
                  </span>
                </button>
              )}
            </div>
          )}

          {isForestGames && (
            <button
              type="button"
              data-testid="toggle-menu-btn"
              onClick={() => {
                AudioService.playUiClick('tap');
                setIsTopBarVisible(false);
                setIsMenuOpen((prev) => {
                  const next = !prev;
                  if (next) {
                    setIsScaleAtlasOpen(false);
                    setIsOpticsOpen(false);
                    setIsInfographicExpanded(false);
                  }
                  return next;
                });
              }}
              aria-expanded={isMenuOpen}
              aria-label={isMenuOpen ? 'Close Island Menu' : 'Open Island Menu'}
              className={`h-7 px-2 rounded-md border flex items-center justify-center gap-1 text-[11px] font-medium shadow-lg transition-colors cursor-pointer shrink-0 ${
                isMenuOpen
                  ? 'bg-sky-500/20 border-sky-400/60 text-zinc-100'
                  : 'bg-zinc-950/90 hover:bg-zinc-900 border-white/15 text-zinc-100'
              }`}
            >
              {isMenuOpen ? (
                <X className="w-3.5 h-3.5 text-sky-400" />
              ) : (
                <Globe className="w-3.5 h-3.5 text-emerald-400" />
              )}
              <span className="truncate max-w-[96px] sm:max-w-none">
                {activeMode === 'sanctuary' ? 'Island' : currentZone.title}
              </span>
            </button>
          )}
        </div>

        {/* CENTER FLOATING PILL: Placement Ghost, Toast, or Desktop Live Status Inspector */}
        <div className="flex-1 min-w-0 overflow-hidden flex items-center justify-center">
          {placementGhost.active ? (
            <div
              data-testid="placement-ghost-banner"
              className="pointer-events-auto flex items-center gap-1.5 bg-zinc-950/95 border border-emerald-400/50 px-2 h-7 rounded-md shadow-lg text-[11px] font-mono min-w-0 max-w-full overflow-hidden"
            >
              <Hammer className="w-3 h-3 text-emerald-400 shrink-0" />
              <span className="text-zinc-100 font-sans font-semibold truncate">
                {placementGhost.name}
              </span>
              {isAdvancedMode && (
                <span className="hidden md:inline text-zinc-400 tabular-nums">
                  ({placementGhost.x.toFixed(1)}, {placementGhost.z.toFixed(1)})
                </span>
              )}
              <span
                data-testid="placement-ghost-validity"
                className={
                  placementGhost.valid
                    ? 'text-emerald-300 font-semibold shrink-0'
                    : 'text-rose-300 font-semibold shrink-0'
                }
              >
                {placementGhost.valid ? (isAdvancedMode ? 'Clear · Tap' : 'Tap to Place') : 'Move Here'}
              </span>
              <button
                type="button"
                data-testid="cancel-placement-ghost-btn"
                onClick={() => managerRef.current?.cancelBuildingPlacementGhost()}
                className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-white/15 font-sans text-[10px] cursor-pointer shrink-0"
              >
                Cancel
              </button>
            </div>
          ) : (
            <div
              data-testid="cosmic-hud"
              data-cosmic-stage={cosmicStage}
              data-expanded={isInfographicExpanded ? 'true' : 'false'}
              className={`pointer-events-auto min-w-0 max-w-full sm:max-w-[360px] lg:max-w-[440px] overflow-hidden items-center justify-center ${
                isCapytorioGame || (!toastText && !isAdvancedMode)
                  ? 'hidden'
                  : !toastText && (universeScale.active || isForestGames)
                    ? 'hidden md:flex'
                    : 'flex'
              }`}
            >
              <button
                type="button"
                data-testid="toggle-infographic-btn"
                aria-expanded={isInfographicExpanded}
                onClick={() => {
                  AudioService.playUiClick('tap');
                  setIsTopBarVisible(false);
                  setIsInfographicExpanded((prev) => {
                    const next = !prev;
                    if (next) {
                      setIsScaleAtlasOpen(false);
                      setIsOpticsOpen(false);
                      setIsMenuOpen(false);
                    }
                    return next;
                  });
                }}
                title={isAdvancedMode ? 'Open Live Simulation, Cosmic & Capybara Inspector' : 'Quick Status'}
                className={`h-7 px-2 text-[11px] rounded-md border flex items-center gap-1.5 min-w-0 max-w-full overflow-hidden whitespace-nowrap shadow-lg transition-colors cursor-pointer ${
                  isInfographicExpanded
                    ? 'bg-sky-500/20 border-sky-400/60 text-zinc-100'
                    : 'bg-zinc-950/90 hover:bg-zinc-900 border-white/15 text-zinc-200'
                }`}
              >
                {toastText ? (
                  <span className="font-mono text-[10px] text-sky-300 truncate min-w-0">{toastText}</span>
                ) : cosmicStage === 'playing' && !universeScale.active && activeMode === 'sanctuary' ? (
                  <span
                    data-testid="capy-snake-hud"
                    className="flex items-center gap-1.5 min-w-0 overflow-hidden font-mono tabular-nums whitespace-nowrap"
                  >
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: snakeTelemetry.headOrangeCss }}
                      className="w-2.5 h-2.5 rounded-xs border border-white/30 shrink-0"
                    />
                    <span
                      data-testid="snake-head-orange-label"
                      className="hidden sm:inline font-sans font-medium text-zinc-100 truncate max-w-[96px]"
                    >
                      {snakeTelemetry.headOrangeName}
                    </span>
                    <span className="sm:hidden sr-only">{snakeTelemetry.headOrangeName}</span>
                    <span
                      data-testid="snake-length-label"
                      className="text-[10px] text-amber-300 font-semibold truncate min-w-0 whitespace-nowrap"
                    >
                      {snakeTelemetry.lengthMeters.toFixed(2)}m · {snakeTelemetry.bodySegments}{' '}
                      {snakeTelemetry.bodySegments === 1 ? 'seg' : 'segs'}
                    </span>
                    <span
                      data-testid="capy-lod-label"
                      className="sr-only lg:not-sr-only lg:inline text-[10px] text-emerald-400 shrink-0 whitespace-nowrap"
                    >
                      {snakeTelemetry.lodLabel}
                    </span>
                  </span>
                ) : cosmicStage === 'playing' && !universeScale.active ? (
                  <TelemetryReadout
                    variant="bar"
                    store={telemetryStore}
                    currentZoneTitle={currentZone.title}
                  />
                ) : (
                  <span className="flex items-center gap-1.5 min-w-0 font-mono text-[10px] tabular-nums">
                    <span className="text-sky-400 shrink-0">
                      {universeScale.active ? universeScale.scaleFormatted : infographicStageTag}
                    </span>
                    <span className="text-zinc-600">·</span>
                    <span className="font-sans font-medium text-zinc-100 truncate">
                      {universeScale.active
                        ? universeScale.bandId === 'leaf_fur_micro' && universeScale.forestSpecimenLabel
                          ? `Leaf & Fur · ${universeScale.forestSpecimenLabel}`
                          : universeScale.bandTitle
                        : infographicTargetTitle}
                    </span>
                  </span>
                )}
                <ChevronDown
                  className={`w-3 h-3 text-zinc-400 shrink-0 transition-transform ${
                    isInfographicExpanded ? 'rotate-180 text-sky-400' : ''
                  }`}
                />
              </button>
            </div>
          )}
        </div>

        {/* CAPYTORIO TOAST: Positioned cleanly below the top-left Undo/Redo/Planet controls */}
        {isCapytorioGame && toastText && (
          <div
            data-testid="capytorio-toast"
            role="status"
            aria-live="polite"
            className={`fixed left-[calc(0.5rem+var(--sal))] z-40 pointer-events-none max-w-[min(320px,calc(100vw-1rem))] ${
              isTopBarVisible ? 'top-[calc(84px+var(--sat))]' : 'top-[calc(44px+var(--sat))]'
            }`}
          >
            <div className="px-2.5 py-1 rounded-md bg-zinc-950/92 backdrop-blur-md border border-white/15 shadow-lg font-mono text-[10px] text-sky-300 truncate">
              {toastText}
            </div>
          </div>
        )}

        {/* RIGHT FLOATING PILL CLUSTER: Always Visible in One Consistent Style */}
        <div
          data-testid="collapsed-top-right-bar"
          className="flex items-center gap-1.5 shrink-0 pointer-events-auto"
        >
          {isCapytorioGame &&
            hasCapytorioSnap &&
            gameSettings.showTechButton !== false &&
            !webglError &&
            !isSettingsOpen &&
            !isPediaOpen &&
            !isPrivacyOpen &&
            !isTermsOpen &&
            !isFeedbackOpen &&
            !isJsonEditorOpen && (
              <CapytorioTechPillButton
                store={capytorioUiStore}
                isOpen={capytorioDrawerTab === 'tech'}
                onClick={() => {
                  AudioService.playCapytorioUiClick('tool');
                  setIsTopBarVisible(false);
                  setCapytorioDrawerTab((prev) => (prev === 'tech' ? 'none' : 'tech'));
                }}
              />
            )}

          {gameSettings.showFpsButton !== false && (
            <button
              type="button"
              data-testid="top-right-fps-btn"
              onClick={() => {
                AudioService.playUiClick('tap');
                setIsTopBarVisible(false);
                setIsPerfLogOpen((prev) => {
                  const next = !prev;
                  if (next) {
                    setIsScaleAtlasOpen(false);
                    setIsOpticsOpen(false);
                    setIsInfographicExpanded(false);
                    setIsMenuOpen(false);
                  }
                  return next;
                });
              }}
              aria-expanded={isPerfLogOpen}
              aria-label="Open 60 FPS Performance Log"
              title="Live 60 FPS Telemetry & Frame-Drop Alert Log"
              className={`h-7 px-2 rounded-md border flex items-center gap-1 text-[10px] font-mono font-semibold tabular-nums shadow-lg transition-colors cursor-pointer shrink-0 ${
                isPerfLogOpen
                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                  : perfLog.liveFps >= 55
                    ? 'bg-zinc-950/90 hover:bg-zinc-900 border-emerald-400/35 text-emerald-300'
                    : perfLog.liveFps >= 40
                      ? 'bg-amber-950/90 hover:bg-amber-900/90 border-amber-400/50 text-amber-200'
                      : 'bg-rose-950/90 hover:bg-rose-900/90 border-rose-500/60 text-rose-200'
              }`}
            >
              <Activity className="hidden sm:block w-3 h-3 shrink-0" />
              <span>
                {perfLog.liveFps}
                <span className="hidden sm:inline"> FPS</span>
              </span>
              {perfLog.simUpsActive && (
                <span
                  data-testid="hud-live-ups"
                  className={`pl-1 border-l border-white/15 ${
                    isGamePaused && isCapytorioGame
                      ? 'text-amber-300'
                      : (perfLog.liveUps ?? 60) >= 55
                        ? 'text-cyan-300'
                        : (perfLog.liveUps ?? 60) >= 35
                          ? 'text-amber-300'
                          : 'text-rose-300'
                  }`}
                >
                  {isGamePaused && isCapytorioGame ? 0 : (perfLog.liveUps ?? 60)}
                  <span className="hidden sm:inline"> UPS</span>
                </span>
              )}
              {perfLog.alertCount > 0 && (
                <span
                  data-testid="fps-alert-count-badge"
                  className="px-1 rounded bg-rose-500/25 border border-rose-400/50 text-rose-200 text-[9px] leading-tight"
                >
                  !{perfLog.alertCount}
                </span>
              )}
            </button>
          )}

          {isCapytorioGame &&
          hasCapytorioSnap &&
          !webglError &&
          !isSettingsOpen &&
          !isPediaOpen &&
          !isPrivacyOpen &&
          !isTermsOpen &&
          !isFeedbackOpen &&
          !isJsonEditorOpen ? (
            <button
              type="button"
              data-testid="capytorio-drawer-pedia-btn"
              title="Capypedia & Help [Alt + Left-Click anything]"
              aria-label="Open Capypedia and Help"
              onClick={() => {
                AudioService.playCapytorioUiClick('tool');
                setIsTopBarVisible(false);
                const liveSnap = capytorioUiStore.getSnapshot();
                const target = resolveContextualHelpPediaTarget({
                  drawerTab: capytorioDrawerTab,
                  activeDrawerPediaEntryId: activeDrawerPediaEntryIdRef.current,
                  inspectedMachine: liveSnap?.inspectedMachine ?? null,
                  inspectedTile: liveSnap?.inspectedTile ?? null,
                  fallbackEntryId: CAPYPEDIA_ABOUT_ENTRY_ID,
                  fallbackContextInfo: null,
                });
                openCapytorioPedia(target.entryId, target.contextInfo);
              }}
              className="h-7 px-2 rounded-md border text-[11px] font-medium flex items-center gap-1 shadow-lg cursor-pointer whitespace-nowrap transition-colors bg-zinc-950/90 hover:bg-zinc-900 border-white/15 text-zinc-100"
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0 text-amber-300" />
              <span>Help</span>
            </button>
          ) : (
            <button
              type="button"
              data-testid="open-about-btn"
              onClick={() => {
                AudioService.playUiClick('tap');
                setIsTopBarVisible(false);
                openCapytorioPedia(CAPYPEDIA_ABOUT_ENTRY_ID, null);
              }}
              title="Capypedia · About CapyGame & Tutorials"
              aria-label="Open Capypedia, About CapyGame and Tutorials"
              className="h-7 px-2 rounded-md bg-zinc-950/90 hover:bg-zinc-900 border border-white/15 text-zinc-100 text-[11px] font-medium flex items-center gap-1 shadow-lg cursor-pointer whitespace-nowrap transition-colors"
            >
              <HelpCircle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>Help</span>
            </button>
          )}

          <button
            type="button"
            data-testid="reveal-top-bar-btn"
            aria-expanded={isTopBarVisible}
            aria-haspopup="menu"
            onClick={() => {
              AudioService.playUiClick(isTopBarVisible ? 'back' : 'tap');
              setIsTopBarVisible((prev) => {
                const next = !prev;
                if (next) {
                  setIsScaleAtlasOpen(false);
                  setIsOpticsOpen(false);
                  setIsInfographicExpanded(false);
                  setIsPerfLogOpen(false);
                  setIsMenuOpen(false);
                }
                return next;
              });
            }}
            title={isTopBarVisible ? 'Close Menu' : 'Open Menu'}
            aria-label={isTopBarVisible ? 'Close Menu' : 'Open Menu'}
            className={`h-7 px-2 rounded-md border text-[11px] font-medium flex items-center gap-1.5 shadow-lg cursor-pointer whitespace-nowrap transition-colors ${
              isTopBarVisible
                ? 'bg-sky-500/20 border-sky-400/55 text-sky-100'
                : 'bg-zinc-950/90 hover:bg-zinc-900 border-white/15 text-zinc-100'
            }`}
          >
            {isTopBarVisible ? (
              <X className="w-3.5 h-3.5 text-sky-300 shrink-0" />
            ) : (
              <Menu className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            )}
            <span>Menu</span>
          </button>

          {isGamePaused && isCapytorioGame && !webglError && (
            <button
              type="button"
              data-testid="capytorio-paused-corner-btn"
              onClick={() => {
                AudioService.playUiClick('tap');
                setGamePaused(false);
              }}
              title="Simulation Paused · Click or press [Shift+Space] to resume"
              aria-label="Simulation paused. Resume simulation"
              aria-pressed={true}
              className="h-7 w-7 rounded-md border border-amber-400/70 bg-amber-500/20 hover:bg-amber-500/35 text-amber-300 shadow-lg flex items-center justify-center shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
            >
              <Pause className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </button>
          )}
        </div>
      </nav>

      {/* COMPACT RIGHT-ALIGNED DROPDOWN MENU (Single Unified Floating Style) */}
      {isTopBarVisible && (
        <>
          <div
            aria-hidden="true"
            onClick={() => {
              AudioService.playUiClick('back');
              setIsTopBarVisible(false);
            }}
            className="fixed inset-0 z-[39] pointer-events-auto"
          />
          <div
            role="menu"
            data-testid="top-menu-dropdown"
            aria-label="CapyGame Menu"
            className="fixed top-[calc(2.65rem+var(--sat))] right-[calc(0.5rem+var(--sar))] z-40 w-[244px] max-w-[calc(100vw-1rem)] rounded-xl bg-zinc-950/95 border border-white/15 shadow-2xl backdrop-blur-md p-2 flex flex-col gap-2 pointer-events-auto"
          >
            {/* Unified Equal-Size Menu Grid: Pause first (top-left), Settings, Sound, Full, Capytorio World/Alt, and FPS/Tech toggles */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-testid="toggle-pause-btn"
                onClick={() => {
                  const willPause = !isGamePausedRef.current;
                  toggleGamePause();
                  if (willPause && isCapytorioGame) {
                    setIsTopBarVisible(false);
                  }
                }}
                title={
                  isGamePaused
                    ? isCapytorioGame
                      ? 'Resume Simulation [Shift+Space]'
                      : 'Resume Simulation [P]'
                    : isCapytorioGame
                      ? 'Pause Factory Simulation [Shift+Space]'
                      : 'Pause & Hibernate Simulation [P]'
                }
                aria-label={isGamePaused ? 'Resume simulation' : 'Pause simulation'}
                aria-pressed={isGamePaused}
                className={`h-8 px-2 rounded-lg border flex items-center justify-center gap-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  isGamePaused
                    ? 'bg-amber-500/25 border-amber-400/60 text-amber-200 hover:bg-amber-500/35'
                    : 'bg-zinc-900/90 hover:bg-zinc-800 text-zinc-200 border-white/10'
                }`}
              >
                {isGamePaused ? (
                  <Play className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                ) : (
                  <Pause className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{isGamePaused ? 'Resume' : 'Pause'}</span>
              </button>

              <button
                type="button"
                data-testid="open-settings-btn"
                onClick={() => {
                  AudioService.playUiClick('tap');
                  setIsTopBarVisible(false);
                  openSettingsModal(isCapytorioGame ? 'capytorio' : 'gameplay');
                }}
                title="Settings"
                aria-label="Open Settings"
                className="h-8 px-2 rounded-lg bg-zinc-900/90 hover:bg-zinc-800 text-zinc-200 border border-white/10 flex items-center justify-center gap-1.5 text-xs font-medium transition-colors cursor-pointer"
              >
                <SettingsIcon className="w-3.5 h-3.5 shrink-0" />
                <span>Settings</span>
              </button>

              <button
                type="button"
                onClick={handleToggleMute}
                title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
                aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
                className="h-8 px-2 rounded-lg bg-zinc-900/90 hover:bg-zinc-800 text-zinc-200 border border-white/10 flex items-center justify-center gap-1.5 text-xs font-medium transition-colors cursor-pointer"
              >
                {isMuted ? (
                  <VolumeX className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{isMuted ? 'Muted' : 'Sound'}</span>
              </button>

              <button
                type="button"
                data-testid="toggle-fullscreen-btn"
                onClick={() => {
                  setIsTopBarVisible(false);
                  handleToggleFullscreen();
                }}
                aria-pressed={isFullscreen}
                title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                className="h-8 px-2 rounded-lg bg-zinc-900/90 hover:bg-zinc-800 text-zinc-200 border border-white/10 flex items-center justify-center gap-1.5 text-xs font-medium transition-colors cursor-pointer"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{isFullscreen ? 'Window' : 'Full'}</span>
              </button>

              {isCapytorioGame && !universeScale.active && hasCapytorioSnap && (
                <>
                  <button
                    type="button"
                    data-testid="capytorio-drawer-worldgen-btn"
                    title="World Generator (Seed, Exchange String, Biomes & 6 Resources)"
                    aria-label="Open World Generator"
                    onClick={() => {
                      AudioService.playCapytorioUiClick('tool');
                      setIsTopBarVisible(false);
                      setCapytorioDrawerTab('worldgen');
                    }}
                    className="h-8 px-2 rounded-lg bg-zinc-900/90 hover:bg-zinc-800 border border-white/10 text-zinc-100 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Globe className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span className="truncate">World Gen</span>
                  </button>

                  <CapytorioAltModeButton
                    store={capytorioUiStore}
                    onToggleAltMode={capytorioHudActions.onToggleAltMode}
                  />
                </>
              )}

              <button
                type="button"
                data-testid="menu-toggle-fps-btn"
                aria-pressed={gameSettings.showFpsButton !== false}
                title={
                  gameSettings.showFpsButton !== false
                    ? 'FPS display ON — Click to hide the top-right FPS readout'
                    : 'FPS display OFF — Click to show the top-right FPS readout'
                }
                aria-label={
                  gameSettings.showFpsButton !== false
                    ? 'Hide top-right FPS display'
                    : 'Show top-right FPS display'
                }
                onClick={() => {
                  AudioService.playUiClick('tap');
                  const next = !(gameSettings.showFpsButton !== false);
                  updateGameSettings({ showFpsButton: next });
                  if (!next) setIsPerfLogOpen(false);
                }}
                className={`h-8 px-2 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  gameSettings.showFpsButton !== false
                    ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                    : 'bg-zinc-900/90 hover:bg-zinc-800 border-white/10 text-zinc-300'
                }`}
              >
                <Activity className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">FPS</span>
              </button>

              {isCapytorioGame && hasCapytorioSnap && (
                <button
                  type="button"
                  data-testid="menu-toggle-tech-btn"
                  aria-pressed={gameSettings.showTechButton !== false}
                  title={
                    gameSettings.showTechButton !== false
                      ? 'Tech display ON — Click to hide the top-right Tech progress badge'
                      : 'Tech display OFF — Click to show the top-right Tech progress badge'
                  }
                  aria-label={
                    gameSettings.showTechButton !== false
                      ? 'Hide top-right Tech display'
                      : 'Show top-right Tech display'
                  }
                  onClick={() => {
                    AudioService.playCapytorioUiClick('tool');
                    const next = !(gameSettings.showTechButton !== false);
                    updateGameSettings({ showTechButton: next });
                  }}
                  className={`h-8 px-2 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    gameSettings.showTechButton !== false
                      ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                      : 'bg-zinc-900/90 hover:bg-zinc-800 border-white/10 text-zinc-300'
                  }`}
                >
                  <FlaskConical className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Tech</span>
                </button>
              )}
            </div>
          </div>
        </>
      )}

      {/* TOP-ANCHORED PERFORMANCE LOG POPOVER (Lazily Loaded) */}
      {isPerfLogOpen && (
        <Suspense fallback={null}>
          <LazyCapyPerfLogPopover
            perfLog={perfLog}
            gpuTelemetry={gpuTelemetry}
            onClose={() => setIsPerfLogOpen(false)}
            onToggleLock60={() => {
              const next = !perfLog.lock60FpsEnabled;
              managerRef.current?.setLock60Fps(next);
              updateGameSettings({ lock60FpsGovernor: next });
              if (managerRef.current) {
                setPerfLog(managerRef.current.getPerformanceLogSnapshot());
              }
            }}
            onOpenDebugReport={handleOpenDebugReport}
            onOpenIncidentReport={handleOpenIncidentReport}
            onClearLog={() => {
              managerRef.current?.clearPerformanceLog();
              if (managerRef.current) {
                setPerfLog(managerRef.current.getPerformanceLogSnapshot());
              }
            }}
            onCopyIncident={(text) => handleCopyDebugReport(text)}
          />
        </Suspense>
      )}

      {/* Copyable Performance Debug Log Modal (Lazily Loaded) */}
      {isDebugReportOpen && (
        <Suspense fallback={null}>
          <LazyCapyDebugReportModal
            reportTitle={debugReportTitle}
            debugReportText={debugReportText}
            selectedSnippet={selectedSnippet}
            isReportCopied={isReportCopied}
            perfLog={perfLog}
            gpuTelemetry={gpuTelemetry}
            onClose={() => setIsDebugReportOpen(false)}
            onCopyDebugReport={handleCopyDebugReport}
            onSelectSnippet={setSelectedSnippet}
            onOpenPerformanceGuide={() => {
              setIsDebugReportOpen(false);
              setIsPerfLogOpen(false);
              openCapytorioPedia(CAPYPEDIA_PERFORMANCE_ENTRY_ID, null);
            }}
          />
        </Suspense>
      )}

      {/* TOP-ANCHORED DROPDOWN 1: 63-ORDER UNIVERSE SCALE ATLAS (Lazily Loaded) */}
      {isScaleAtlasOpen && universeScale.active && (
        <Suspense fallback={null}>
          <LazyCapyScaleAtlasPanel
            isAdvancedMode={isAdvancedMode}
            universeScale={universeScale}
            stats={stats}
            isSpokenScaleCardsEnabled={isSpokenScaleCardsEnabled}
            isStickerBookOpen={isStickerBookOpen}
            liveZoomThumbnails={liveZoomThumbnails}
            onClose={() => setIsScaleAtlasOpen(false)}
            onSetSpokenScaleCardsEnabled={setIsSpokenScaleCardsEnabled}
            onToggleStickerBook={() => setIsStickerBookOpen((prev) => !prev)}
            onCloseStickerBook={() => setIsStickerBookOpen(false)}
            onJumpToScaleBand={(bandId, immediate) =>
              managerRef.current?.jumpToScaleBand(bandId, immediate)
            }
            onRerollForestSpecimen={(specId) => managerRef.current?.rerollForestSpecimen(specId)}
            onSetSeamlessLogScale={(val, immediate) =>
              managerRef.current?.setSeamlessLogScale(val, immediate)
            }
            onToggleAutoZoom={(dir) => managerRef.current?.toggleAutoZoom(dir)}
            onSetQuantumFocusMode={(mode) => managerRef.current?.setQuantumFocusMode(mode)}
            onResumeSurfacePlayFromForest={() =>
              managerRef.current?.resumeSurfacePlayFromForest()
            }
          />
        </Suspense>
      )}

      {/* TOP-ANCHORED DROPDOWN 1B: COSMIC OPTICS (Lazily Loaded) */}
      {isOpticsOpen && universeScale.active && (
        <Suspense fallback={null}>
          <LazyCapyCosmicOpticsPanel
            universeScale={universeScale}
            gameSettings={gameSettings}
            stats={stats}
            isMarkersUnlocked={isMarkersUnlocked}
            isRescalerUnlocked={isRescalerUnlocked}
            onClose={() => setIsOpticsOpen(false)}
            onToggleObjectMarkers={handleToggleObjectMarkers}
            onUnlockCosmicInstrument={handleUnlockCosmicInstrument}
            onSetRealityGamma={handleSetRealityGamma}
            onSetAstrophysicsPalette={handleSetAstrophysicsPalette}
            onSetGalaxyMorphology={(morph) => {
              managerRef.current?.setGalaxyMorphology(morph);
              if (managerRef.current) {
                setUniverseScale(managerRef.current.getUniverseScaleTelemetry());
              }
            }}
            onUnlockAllFeatures={handleUnlockAllFeatures}
          />
        </Suspense>
      )}

      {/* =====================================================================
          TOP-ANCHORED DROPDOWN 2: UNIT SELECTOR ON PLANET SURFACE (`capy_selection`)
         ===================================================================== */}
      {cosmicStage === 'capy_selection' && !isMenuOpen && !isScaleAtlasOpen && !isOpticsOpen && (
        <div
          data-testid="capy-selector-bar"
          data-expanded="true"
          className="fixed top-11 left-2 right-2 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-80 z-40 pointer-events-auto bg-zinc-950/96 border border-white/15 rounded-xl p-3 text-zinc-100 shadow-2xl space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1.5">
            <div className="min-w-0">
              <div className="text-[10px] font-mono uppercase tracking-wider text-sky-400">
                SURFACE · {activeLandingSpot.name}
              </div>
              <h3 className="text-xs font-semibold text-zinc-100 truncate">
                {activeCapyHero.name} · {activeCapyHero.title}
              </h3>
            </div>
            <button
              type="button"
              data-testid="cosmic-back-btn"
              onClick={() => managerRef.current?.stepCosmicBack()}
              className="px-2 py-1 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-mono text-[10px] border border-white/10 cursor-pointer shrink-0"
            >
              ← Orbit
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono bg-zinc-900/90 p-2 rounded-lg border border-white/8">
            <div>
              <span className="text-zinc-500 block">SPECIFICATION</span>
              <span className="text-sky-300 truncate block">{activeCapyHero.perkLabel}</span>
            </div>
            <div>
              <span className="text-zinc-500 block">VELOCITY / LEAP</span>
              <span className="text-zinc-200">
                {activeCapyHero.speedMultiplier.toFixed(2)}x /{' '}
                {activeCapyHero.jumpMultiplier.toFixed(2)}x
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1">
            {PLAYABLE_CAPY_HEROES.map((hero, idx) => {
              const isSelected = idx === selectedCapyHeroIdx;
              return (
                <button
                  key={hero.id}
                  type="button"
                  data-testid={`select-capy-${idx}`}
                  onClick={() => managerRef.current?.selectCapyHero(idx, false)}
                  className={`px-2 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-zinc-800 text-zinc-100 border-sky-400/60'
                      : 'bg-zinc-900/80 text-zinc-400 border-white/10 hover:bg-zinc-800/60'
                  }`}
                >
                  <div className="text-[10px] font-medium truncate">{hero.name}</div>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            data-testid="confirm-capy-btn"
            onClick={() => {
              setIsInfographicExpanded(false);
              managerRef.current?.confirmSelectedCapyHero();
            }}
            className="w-full py-1.5 px-3 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-semibold text-xs transition-colors cursor-pointer"
          >
            Deploy {activeCapyHero.name} →
          </button>
        </div>
      )}

      {/* TOP-ANCHORED DROPDOWN 3: TELEMETRY INSPECTOR (Lazily Loaded) */}
      {isInfographicExpanded && cosmicStage !== 'capy_selection' && (
        <Suspense fallback={null}>
          <LazyCapyInfographicPanel
            isAdvancedMode={isAdvancedMode}
            isForestGames={isForestGames}
            isCapytorioGame={isCapytorioGame}
            isCapytorioOrbitalFlight={isCapytorioOrbitalFlight}
            activeMode={activeMode}
            cosmicStage={cosmicStage}
            universeScale={universeScale}
            currentZone={currentZone}
            snakeTelemetry={snakeTelemetry}
            simStats={simStats}
            cosmicSimInfo={cosmicSimInfo}
            orbitTelemetry={orbitTelemetry}
            selectedTimeScale={selectedTimeScale}
            selectedGalaxyIdx={selectedGalaxyIdx}
            selectedStarIdx={selectedStarIdx}
            selectedPlanetIdx={selectedPlanetIdx}
            selectedLandingIdx={selectedLandingIdx}
            physicsTelemetry={physicsTelemetry}
            gpuTelemetry={gpuTelemetry}
            statusBanner={statusBanner}
            onClose={() => setIsInfographicExpanded(false)}
            onOpenForestMenuTab={(tab) => {
              setIsInfographicExpanded(false);
              setActiveTab(tab);
              setIsMenuOpen(true);
            }}
            onOpenAbout={() => {
              setIsInfographicExpanded(false);
              openCapytorioPedia(CAPYPEDIA_ABOUT_ENTRY_ID, null);
            }}
            onOpenScaleAtlas={() => {
              setIsInfographicExpanded(false);
              setIsScaleAtlasOpen(true);
            }}
            onEngageCapytorioLanding={() => {
              setIsInfographicExpanded(false);
              managerRef.current?.engageCapytorioLanding();
            }}
            onTriggerBigBang={() => {
              managerRef.current?.triggerBigBang();
              syncCosmicTelemetryNow();
            }}
            onPickRandomTrackedStar={() => {
              managerRef.current?.pickRandomTrackedStar();
              syncCosmicTelemetryNow();
            }}
            onSetCosmicStagePlaying={() => {
              managerRef.current?.setCosmicStage('playing');
              setIsInfographicExpanded(false);
            }}
            onAdjustGravityConstant={(delta) => {
              managerRef.current?.adjustGravityConstant(delta);
              syncCosmicTelemetryNow();
            }}
            onToggleFollowTrackedStar={() => {
              managerRef.current?.toggleFollowTrackedStar();
              syncCosmicTelemetryNow();
            }}
            onTriggerSupernovaOnTrackedStar={() => {
              managerRef.current?.triggerSupernovaOnTrackedStar();
              syncCosmicTelemetryNow();
            }}
            onSetStellarColorMode={(mode) => {
              managerRef.current?.setStellarColorMode(mode);
              syncCosmicTelemetryNow();
            }}
            onFollowTrackedStarToPlanet={() => {
              managerRef.current?.followTrackedStarToPlanet();
              syncCosmicTelemetryNow();
            }}
            onSkipToUniverseFlight={() => {
              managerRef.current?.skipToUniverseFlight();
              syncCosmicTelemetryNow();
            }}
            onCycleStellarColorMode={() => {
              managerRef.current?.cycleStellarColorMode();
              syncCosmicTelemetryNow();
            }}
            onSelectGalaxy={(idx) => managerRef.current?.selectGalaxy(idx)}
            onStepCosmicBack={() => managerRef.current?.stepCosmicBack()}
            onSelectStarSystem={(idx) => managerRef.current?.selectStarSystem(idx)}
            onSetOrbitTimeScale={(scaleId) => {
              managerRef.current?.setOrbitTimeScale(scaleId);
              setSelectedTimeScale(scaleId);
            }}
            onSelectAsteroidBelt={() => managerRef.current?.selectAsteroidBelt()}
            onSelectPlanet={(idx) => managerRef.current?.selectPlanet(idx)}
            onSelectLandingSpot={(idx) => managerRef.current?.selectLandingSpot(idx)}
          />
        </Suspense>
      )}

      {/* TOP-ANCHORED DROPDOWN 4: FOREST ISLAND MENU DRAWER (Lazily Loaded) */}
      {isMenuOpen && isForestGames && (
        <Suspense fallback={null}>
          <LazyCapyForestMenuDrawer
            isAdvancedMode={isAdvancedMode}
            activeMode={activeMode}
            activeTab={activeTab}
            isDockCollapsed={isDockCollapsed}
            currentZoneTitle={currentZone.title}
            currentModeCompass={currentModeInfo.compass}
            stats={stats}
            unlockedCount={unlockedCount}
            gameSettings={gameSettings}
            proceduralConfig={proceduralConfig}
            playStyleList={PLAY_STYLE_LIST}
            isTabUnlocked={isTabUnlocked}
            isZoneUnlocked={isZoneUnlocked}
            getHighScoreForMode={getHighScoreForMode}
            onUnlockAllFeatures={handleUnlockAllFeatures}
            onOpenCapySelect={() => {
              AudioService.playUiClick('select');
              managerRef.current?.setCosmicStage('capy_selection');
              setIsMenuOpen(false);
            }}
            onToggleChaseCamera={handleToggleChaseCamera}
            onSelectTab={handleSelectTab}
            onResetSector={() => managerRef.current?.switchMode(activeMode)}
            onToggleDockCollapse={() => setIsDockCollapsed((prev) => !prev)}
            onSelectMode={handleSelectMode}
            onPlaceBuilding={handlePlaceBuilding}
            onStartBuildingGhost={handleStartBuildingGhost}
            onUpgradeBuilding={handleUpgradeBuilding}
            onToggleMutation={handleToggleMutation}
            onLevelUpAbility={handleLevelUpAbility}
            onPrestigeAscend={handlePrestigeAscend}
            onEquipHat={handleEquipHat}
          />
        </Suspense>
      )}

      {/* Compact Hot-Pipe Paw Readout (top-center anatomy pill suppressed whenever top-right Organs dropdown owns display; keeps left-aligned Hot Pipes clear) */}
      {cosmicStage === 'playing' && !universeScale.active && !webglError && (
        <TelemetryReadout
          variant="anatomy"
          store={telemetryStore}
          isAnatomyExplorerActive={isAnatomyExplorerActive}
          suppressAnatomyDetails={isCapytorioGame || isAnatomyCutawayVisible || isOrgansMenuOpen}
          organsMenuOpen={isOrgansMenuOpen}
          onToggleOrgansMenu={handleOpenOrToggleOrgansMenu}
        />
      )}

      {/* Lazy-Loaded Ultra-Compact Top-Right Capybara Organs & Systems Dropdown */}
      {(isAnatomyCutawayVisible || isAnatomyExplorerActive || isOrgansMenuOpen) &&
        cosmicStage === 'playing' &&
        !universeScale.active &&
        !webglError &&
        !isFirstRunSetupOpen &&
        !isTopBarVisible &&
        !isMenuOpen &&
        !isSettingsOpen &&
        !isPediaOpen &&
        !isPrivacyOpen &&
        !isTermsOpen &&
        !isFeedbackOpen &&
        !isJsonEditorOpen &&
        !isDebugReportOpen &&
        !isOpticsOpen &&
        !isScaleAtlasOpen &&
        !(activeMode === 'capytorio' && capytorioDrawerTab !== 'none') && (
          <Suspense fallback={null}>
            <LazyCapyOrgansMenu
              open={isAnatomyCutawayVisible || isAnatomyExplorerActive || isOrgansMenuOpen}
              expanded={isOrgansMenuOpen}
              pinnedExpanded={isOrgansMenuPinned}
              isExplorerActive={isAnatomyExplorerActive}
              selectedSubsystem={selectedAnatomySubsystem}
              dragTool={anatomyDragTool}
              telemetryStore={telemetryStore}
              onToggleByName={handleToggleOrgansDropdownByName}
              onTogglePinnedExpand={handleToggleOrgansDropdownPinnedExpand}
              onSelectSubsystem={handleSelectAnatomySubsystem}
              onChangeDragTool={setAnatomyDragTool}
              onResetView={handleResetAnatomyView}
              onExitExplorer={handleExitAnatomyExplorer}
            />
          </Suspense>
        )}

      {/* Compact Arcade Combo Multiplier HUD (Forest Games Only) */}
      {isForestGames &&
        cosmicStage === 'playing' &&
        !universeScale.active &&
        !isAnatomyCutawayVisible &&
        !isAnatomyExplorerActive &&
        !isOrgansMenuOpen &&
        !webglError && <TelemetryReadout variant="combo" store={telemetryStore} />}

      {/* Collapsible 3-Slot Island Bounties Drawer (Forest Games Only) */}
      {isForestGames &&
        cosmicStage === 'playing' &&
        !universeScale.active &&
        !webglError &&
        !isMenuOpen &&
        !isSettingsOpen &&
        !isPediaOpen &&
        !isPrivacyOpen &&
        !isTermsOpen &&
        !isFeedbackOpen &&
        !isJsonEditorOpen && (() => {
          const activeBounties =
            stats.bounties && stats.bounties.length > 0
              ? stats.bounties
              : createDefaultBounties();
          const lead = activeBounties[0];
          return (
            <aside
              data-testid="bounties-hud-container"
              aria-label="Archipelago Bounties"
              className={`fixed bottom-2.5 left-2.5 hud-safe-bottom-left z-20 pointer-events-auto flex-col items-start gap-1.5 ${
                activeMode === 'capytorio' ? 'hidden' : 'flex'
              }`}
            >
              {isBountiesOpen && (
                <div
                  data-testid="bounties-panel"
                  className="w-64 sm:w-72 rounded-xl bg-zinc-950/95 border border-white/15 shadow-2xl p-2.5 space-y-2 text-zinc-100"
                >
                  <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                      <Trophy className="w-3.5 h-3.5 shrink-0" />
                      <span>Island Bounties</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsBountiesOpen(false)}
                      aria-label="Close Bounties"
                      className="p-0.5 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-400 border border-white/10 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {activeBounties.map((b) => {
                      const pct = Math.min(100, Math.round((b.progress / b.target) * 100));
                      return (
                        <div
                          key={b.id}
                          data-testid={`bounty-slot-${b.id}`}
                          className="p-2 rounded-lg bg-zinc-900/90 border border-white/8 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-medium text-zinc-100 truncate">{b.title}</span>
                            <span className="font-mono tabular-nums text-amber-300 shrink-0">
                              {b.progress}/{b.target}
                            </span>
                          </div>
                          <div className="text-[10px] text-zinc-400 leading-snug">
                            {b.description}
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-0.5">
                            <div className="flex-1 h-1 rounded-full bg-zinc-800 overflow-hidden">
                              <div
                                style={{ width: `${pct}%` }}
                                className="h-full bg-emerald-400"
                              />
                            </div>
                            <span className="text-[9px] font-mono tabular-nums text-emerald-300 shrink-0">
                              +{b.coinReward}c +{b.dnaReward} DNA
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <button
                type="button"
                data-testid="bounties-hud-toggle"
                aria-expanded={isBountiesOpen}
                onClick={() => {
                  AudioService.playUiClick('tap');
                  setIsBountiesOpen((prev) => !prev);
                }}
                className="h-9 px-2.5 rounded-lg bg-zinc-950/95 hover:bg-zinc-900 border border-white/15 shadow-lg flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-zinc-100 cursor-pointer"
              >
                <Trophy className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span className="font-sans font-medium truncate max-w-[140px]">
                  {lead.title}
                </span>
                <span className="text-amber-300">
                  {lead.progress}/{lead.target}
                </span>
              </button>
            </aside>
          );
        })()}

      {/* Kinetic Surface Ability Buttons (Forest Games Only) */}
      {isForestGames &&
        cosmicStage === 'playing' &&
        !universeScale.active &&
        !isAnatomyExplorerActive &&
        !webglError &&
        gameSettings.touchControlsMode !== 'hidden' &&
        !isMenuOpen &&
        !isSettingsOpen &&
        !isPediaOpen &&
        !isPrivacyOpen &&
        !isTermsOpen &&
        !isFeedbackOpen &&
        !isJsonEditorOpen && (
          <TelemetryReadout
            variant="abilities"
            store={telemetryStore}
            activeMode={activeMode}
            showTouchDpad={showTouchDpad}
            onTriggerGroundPound={handleTriggerGroundPound}
            onTriggerDash={handleTriggerDash}
          />
        )}

      {/* Contextual Board UFO / Land UFO Controls (Touching Parked UFO or Local-Air Flight) */}
      {(isCapytorioGame || activeMode === 'sanctuary') &&
        cosmicStage === 'playing' &&
        !universeScale.active &&
        !isFirstRunSetupOpen &&
        !webglError &&
        !isMenuOpen &&
        !isSettingsOpen &&
        !isPediaOpen &&
        !isPrivacyOpen &&
        !isTermsOpen &&
        !isFeedbackOpen &&
        !isJsonEditorOpen && (
          <TelemetryReadout
            variant="ufo_prompt"
            store={telemetryStore}
            activeMode={activeMode}
            onBoardUfo={() => {
              managerRef.current?.boardParkedUfoForAirFlight();
            }}
            onLandUfo={() => {
              managerRef.current?.landAirFlightUfo();
            }}
            onEnterOrbitFromUfo={handleEnterOrbitFromUfo}
          />
        )}

      {/* Unified Bottom-Right Zoom, UFO & Space Control Rail (Anchored identically from Surface to Multiverse) */}
      {!isFirstRunSetupOpen &&
        !webglError &&
        !isJsonEditorOpen &&
        !isSettingsOpen &&
        !isPediaOpen &&
        !isPrivacyOpen &&
        !isTermsOpen &&
        !isFeedbackOpen &&
        !isDebugReportOpen &&
        !isMenuOpen &&
        !isOpticsOpen &&
        !isScaleAtlasOpen &&
        !(
          cosmicStage === 'playing' &&
          !universeScale.active &&
          activeMode === 'capytorio' &&
          capytorioDrawerTab !== 'none'
        ) && (() => {
          const showUfoRailActions =
            cosmicStage === 'playing' &&
            !universeScale.active &&
            !isAnatomyExplorerActive &&
            (isCapytorioGame || activeMode === 'sanctuary');
          const showSpaceRailControls = universeScale.active;
          const activeVel =
            universeScale.autoZoomDir === 0 ? 0 : universeScale.cruiseVelocityLogPerSec;
          const isSpacePaused = universeScale.autoZoomDir === 0 || Math.abs(activeVel) < 0.05;
          const isSpiral =
            (universeScale.flightTrajectory ?? gameSettings.flightTrajectory ?? 'spiral') ===
            'spiral';

          // Keep the bottom-right zoom rail locked at the exact same bottom/right anchor
          // across Capytorio, Sanctuary, and Space so holding/tapping '-' never shifts position.
          const positionClass = showTouchDpad
            ? 'bottom-[calc(104px+var(--sab))] right-[calc(0.5rem+var(--sar))]'
            : 'bottom-[calc(86px+var(--sab))] right-[calc(0.5rem+var(--sar))]';

          return (
            <div
              data-testid="mobile-zoom-controls"
              aria-label={
                showSpaceRailControls
                  ? 'Space Zoom, Flight Path, and Playback Controls'
                  : 'Camera Zoom and UFO Flight Controls'
              }
              className={`fixed z-30 pointer-events-auto flex flex-col gap-0.5 p-0.5 rounded-[3px] bg-[#1f2126]/95 border-2 border-[#3c4049] border-t-[#545966] border-l-[#4c515c] border-b-[#111216] border-r-[#111216] shadow-[0_8px_22px_rgba(0,0,0,0.65)] select-none ${positionClass}`}
            >
              {showUfoRailActions && (
                <TelemetryReadout
                  variant="ufo_rail_actions"
                  store={telemetryStore}
                  compact={true}
                  framed={false}
                  onEnterOrbitFromUfo={handleEnterOrbitFromUfo}
                  onFlyUfoHome={handleFlyUfoHome}
                  onHomeHoldStart={handleHomeHoldStart}
                  onHomeHoldEnd={handleHomeHoldEnd}
                />
              )}

              {showSpaceRailControls && (
                <button
                  key="trajectory"
                  type="button"
                  data-testid="toggle-flight-trajectory-btn"
                  aria-pressed={isSpiral}
                  onClick={() => {
                    const next = isSpiral ? 'straight' : 'spiral';
                    updateGameSettings({
                      flightTrajectory: next,
                      flightTrajectoryUserSelected: true,
                    });
                    managerRef.current?.setFlightTrajectory(next);
                  }}
                  title={
                    isSpiral
                      ? 'Spiral Flight: Curves 360° around each zoom level (tap for Straight)'
                      : 'Straight Flight: Direct path (tap for 360° Spiral curve)'
                  }
                  aria-label={`Flight Path: ${isSpiral ? 'Spiral' : 'Straight'}`}
                  className={`w-8 h-8 rounded-[2px] flex items-center justify-center cursor-pointer transition-colors ${
                    isSpiral
                      ? 'bg-[#2e2046] hover:bg-[#3c2a5c] border border-[#a78bfa]/75 border-b-[#140e21] border-r-[#140e21] text-[#ddd6fe]'
                      : 'bg-[#2b2e35] hover:bg-[#393d46] border border-[#4a4f5b] border-b-[#14161a] border-r-[#14161a] text-[#7dd3fc]'
                  }`}
                >
                  {isSpiral ? (
                    <Orbit className="w-3.5 h-3.5" />
                  ) : (
                    <MoveRight className="w-3.5 h-3.5" />
                  )}
                </button>
              )}

              <button
                key="zoom-in"
                type="button"
                data-testid="mobile-zoom-in-btn"
                aria-label="Zoom In (Hold to zoom straight back to ground)"
                title="Zoom In [+] · Hold to zoom smoothly back to ground level"
                onClick={() => stepMobileZoom(0.28)}
                onPointerDown={(e) => startMobileZoomHold(0.28, e)}
                onPointerUp={stopMobileZoomHold}
                onPointerCancel={stopMobileZoomHold}
                onLostPointerCapture={stopMobileZoomHold}
                className="w-8 h-8 rounded-[2px] bg-[#2b2e35] hover:bg-[#393d46] active:bg-[#e58926] active:text-[#151618] border border-[#4a4f5b] border-b-[#14161a] border-r-[#14161a] text-[#e4e6eb] flex items-center justify-center cursor-pointer touch-none"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>

              {showSpaceRailControls && (
                <button
                  key="space-play-pause"
                  type="button"
                  data-testid="speed-play-pause-btn"
                  onClick={() => managerRef.current?.applyMediaSpeedControl('play_pause')}
                  title={isSpacePaused ? 'Play' : 'Pause'}
                  aria-label={isSpacePaused ? 'Play' : 'Pause'}
                  aria-pressed={!isSpacePaused}
                  className={`w-8 h-8 rounded-[2px] flex items-center justify-center cursor-pointer transition-colors ${
                    !isSpacePaused
                      ? 'bg-[#1a303a] hover:bg-[#22414f] border border-[#38bdf8]/75 border-b-[#0e1b22] border-r-[#0e1b22] text-[#7dd3fc]'
                      : 'bg-[#193524] hover:bg-[#224731] border border-[#4ade80]/70 border-b-[#0d1c13] border-r-[#0d1c13] text-[#86efac]'
                  }`}
                >
                  {isSpacePaused ? (
                    <Play className="w-3.5 h-3.5" />
                  ) : (
                    <Pause className="w-3.5 h-3.5" />
                  )}
                </button>
              )}

              <button
                key="zoom-out"
                type="button"
                data-testid="mobile-zoom-out-btn"
                aria-label="Zoom Out to Multiverse"
                title="Zoom Out [-] · Hold to zoom infinitely all the way to the Multiverse"
                onClick={() => stepMobileZoom(-0.28)}
                onPointerDown={(e) => startMobileZoomHold(-0.28, e)}
                onPointerUp={stopMobileZoomHold}
                onPointerCancel={stopMobileZoomHold}
                onLostPointerCapture={stopMobileZoomHold}
                className="w-8 h-8 rounded-[2px] bg-[#2b2e35] hover:bg-[#393d46] active:bg-[#e58926] active:text-[#151618] border border-[#4a4f5b] border-b-[#14161a] border-r-[#14161a] text-[#e4e6eb] flex items-center justify-center cursor-pointer touch-none"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })()}

      {/* Live World-Anchored Box / Freeform Lasso Cut-Copy-Deconstruct Selection SVG Overlay */}
      {capytorioSelectionOverlay &&
        capytorioSelectionOverlay.active &&
        capytorioSelectionOverlay.points.length >= 2 && (
          <svg
            data-testid="capytorio-selection-overlay"
            className="fixed inset-0 w-full h-full pointer-events-none z-20"
            aria-hidden="true"
          >
            <polygon
              points={capytorioSelectionOverlay.points.map((p) => `${p.x},${p.y}`).join(' ')}
              fill={
                capytorioSelectionOverlay.mode === 'deconstruct'
                  ? capytorioSelectionOverlay.shape === 'box'
                    ? 'rgba(239, 68, 68, 0.18)'
                    : 'rgba(239, 68, 68, 0.16)'
                  : capytorioSelectionOverlay.mode === 'cut'
                    ? capytorioSelectionOverlay.shape === 'box'
                      ? 'rgba(249, 115, 22, 0.16)'
                      : 'rgba(249, 115, 22, 0.14)'
                    : capytorioSelectionOverlay.shape === 'box'
                      ? 'rgba(56, 189, 248, 0.16)'
                      : 'rgba(56, 189, 248, 0.14)'
              }
              stroke={
                capytorioSelectionOverlay.mode === 'deconstruct'
                  ? '#f87171'
                  : capytorioSelectionOverlay.mode === 'cut'
                    ? '#fb923c'
                    : '#38bdf8'
              }
              strokeWidth={capytorioSelectionOverlay.shape === 'box' ? 2 : 2.2}
              strokeLinejoin="round"
              strokeLinecap="round"
              strokeDasharray="6 4"
            />
          </svg>
        )}

      {/* Capytorio 3D Factory HUD (Simplified Factorio Quickbar + Top-Right Info & Menu) */}
      {cosmicStage === 'playing' &&
        !universeScale.active &&
        activeMode === 'capytorio' &&
        !webglError &&
        !isMenuOpen &&
        !isSettingsOpen &&
        !isPediaOpen &&
        !isPrivacyOpen &&
        !isTermsOpen &&
        !isFeedbackOpen &&
        !isJsonEditorOpen &&
        hasCapytorioSnap && (
          <Suspense fallback={null}>
            <LazyCapytorioHud
              capytorioUiStore={capytorioUiStore}
              isTopBarVisible={false}
              telemetryStore={telemetryStore}
              isPaused={isGamePaused}
              onTogglePause={toggleGamePause}
              isAnatomyExplorerActive={isAnatomyExplorerActive}
              isAnatomyCutawayActive={isAnatomyCutawayVisible || isOrgansMenuOpen}
              pointerHoverActive={capytorioPointerHoverActive}
              clipboardMoveMode={capytorioClipboardMoveMode}
              onToggleClipboardMoveMode={handleToggleClipboardMoveMode}
              touchBuildDragEnabled={capytorioTouchBuildDrag}
              onToggleTouchBuildDrag={handleToggleCapytorioTouchBuildDrag}
              pasteConfigModeActive={capytorioPasteConfigMode}
              onTogglePasteConfigMode={handleToggleCapytorioPasteConfigMode}
              onSetInspectorCamOffsetZ={handleSetCapytorioInspectorCamOffsetZ}
              drawerTab={capytorioDrawerTab}
              setDrawerTab={setCapytorioDrawerTab}
              craftGroup={capytorioCraftGroup}
              setCraftGroup={setCapytorioCraftGroup}
              selectedCraftRecipeId={selectedCraftRecipeId}
              setSelectedCraftRecipeId={setSelectedCraftRecipeId}
              luaCatalogInfo={luaCatalogInfo}
              setLuaCatalogInfo={setLuaCatalogInfo}
              searchFocusNonce={capytorioSearchFocusNonce}
              onOpenPedia={openCapytorioPedia}
              onSelectedPediaEntryChange={handleDrawerSelectedPediaEntryChange}
              onDownloadSaveBackup={() => void handleExportSaveData({ scope: 'full', format: 'txt' })}
              activePlanetId={
                universeScale.orbitedPlanetId && universeScale.orbitedPlanetId !== 'earth'
                  ? universeScale.orbitedPlanetId
                  : (managerRef.current?.getActiveCapytorioPlanetId() ?? 'capys_world')
              }
              onFlyToPlanet={handleFlyToPlanet}
              onToggleRemoteView={handleToggleRemoteView}
              onOpenRemoteViewSurface={handleOpenRemoteViewSurface}
              onExitRemoteView={handleExitRemoteView}
              mapSearchOpen={capytorioMapSearchOpen}
              mapSearchPanelMode={capytorioMapSearchPanelMode}
              onMapSearchPanelModeChange={handleMapSearchPanelModeChange}
              mapSearchInitialQuery={capytorioMapSearchQuery}
              mapSearchInitialCategory={capytorioMapSearchCategory}
              mapSearchInitialActiveResultId={capytorioMapSearchActiveResultId}
              mapSearchInitialSelectedGroupKey={capytorioMapSearchSelectedGroupKey}
              onMapSearchStateChange={handleMapSearchStateChange}
              onToggleMapSearch={handleToggleMapSearch}
              onCloseMapSearch={handleCloseMapSearch}
              graphsOpen={capytorioGraphsOpen}
              onToggleGraphs={handleToggleCapytorioGraphs}
              onCloseGraphs={handleCloseCapytorioGraphs}
              getStatsHistorySnapshot={handleGetCapytorioStatsHistorySnapshot}
              listCapytorioSurfaces={handleListCapytorioSurfaces}
              onSearchMap={handleSearchMap}
              onGetMapSearchViewportInfo={handleGetMapSearchViewportInfo}
              onSubscribeMapSearchUpdates={handleSubscribeMapSearchUpdates}
              onFocusMapTile={handleFocusMapTile}
              onRefreshMapPins={handleRefreshMapPins}
              onSetMapSearchHighlights={handleSetMapSearchHighlights}
              onLoadRocketSiloCargo={handleLoadRocketSiloCargo}
              onLaunchRocketSilo={handleLaunchRocketSilo}
              onSetRocketSiloAutoFulfill={handleSetRocketSiloAutoFulfill}
              onSetRocketSiloTargetPlatform={handleSetRocketSiloTargetPlatform}
              onSetOrbitalRequest={handleSetOrbitalRequest}
              onSetSpacePlatformDestination={handleSetSpacePlatformDestination}
              showToast={showToast}
              {...capytorioHudActions}
            />
          </Suspense>
        )}

      {/* Optional On-Screen Steering Pad (Hidden unless explicitly set to 'always' in Settings) */}
      {showTouchDpad && (
        <div
          data-testid="touch-dpad-controls"
          className="fixed bottom-3 right-3 hud-safe-bottom-right z-20 flex flex-col items-center gap-1 pointer-events-auto"
        >
          <button
            type="button"
            onPointerDown={() => setVirtualInput(0, -1)}
            onPointerUp={() => setVirtualInput(0, 0)}
            onPointerLeave={() => setVirtualInput(0, 0)}
            className="w-10 h-10 rounded-lg bg-zinc-950/90 active:bg-zinc-800 border border-white/15 text-zinc-200 text-xs font-mono shadow-lg flex items-center justify-center"
            aria-label="Move Forward"
          >
            N
          </button>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onPointerDown={() => setVirtualInput(-1, 0)}
              onPointerUp={() => setVirtualInput(0, 0)}
              onPointerLeave={() => setVirtualInput(0, 0)}
              className="w-10 h-10 rounded-lg bg-zinc-950/90 active:bg-zinc-800 border border-white/15 text-zinc-200 text-xs font-mono shadow-lg flex items-center justify-center"
              aria-label="Turn Left"
            >
              W
            </button>
            <button
              type="button"
              onPointerDown={() => setVirtualInput(0, 1)}
              onPointerUp={() => setVirtualInput(0, 0)}
              onPointerLeave={() => setVirtualInput(0, 0)}
              className="w-10 h-10 rounded-lg bg-zinc-950/90 active:bg-zinc-800 border border-white/15 text-zinc-200 text-xs font-mono shadow-lg flex items-center justify-center"
              aria-label="Move Backward"
            >
              S
            </button>
            <button
              type="button"
              onPointerDown={() => setVirtualInput(1, 0)}
              onPointerUp={() => setVirtualInput(0, 0)}
              onPointerLeave={() => setVirtualInput(0, 0)}
              className="w-10 h-10 rounded-lg bg-zinc-950/90 active:bg-zinc-800 border border-white/15 text-zinc-200 text-xs font-mono shadow-lg flex items-center justify-center"
              aria-label="Turn Right"
            >
              E
            </button>
          </div>
        </div>
      )}

      {/* UNIFIED CAPYPEDIA ENCYCLOPEDIA, ABOUT & TUTORIALS MODAL (LAZY-LOADED ACROSS ALL 3 MODES) */}
      {isPediaOpen && (
        <div
          onClick={closeCapytorioPedia}
          className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-zinc-950/85"
        >
          <Suspense fallback={null}>
            <CapytorioPediaSnapshotBridge
              store={capytorioUiStore}
              isCapytorioGame={isCapytorioGame}
              entryId={capytorioPediaEntryId}
              initialCategoryFilter={capytorioPediaCategory}
              onCategoryFilterChange={setCapytorioPediaCategory}
              contextInfo={capytorioPediaContextInfo}
              luaCatalogInfo={luaCatalogInfo}
              searchFocusNonce={pediaSearchFocusNonce}
              isCapytorioMode={isCapytorioGame}
              initialSimLabSuiteId={simLabInitialSuiteId}
              onNavigateEntry={(nextId) => {
                setCapytorioPediaEntryId(nextId);
              }}
              onClose={closeCapytorioPedia}
              onSelectTool={isCapytorioGame ? capytorioHudActions.onSelectTool : undefined}
              onCraftRecipe={isCapytorioGame ? capytorioHudActions.onCraftRecipe : undefined}
              onSelectTech={isCapytorioGame ? capytorioHudActions.onSelectTech : undefined}
              onStartTutorial={handleStartTutorial}
              onWatchSimLabTest={handleWatchSimLabTest}
              onPlaySimLabPlaylist={handlePlaySimLabPlaylist}
              onOpenSettings={() => {
                closeCapytorioPedia();
                openSettingsModal('gameplay');
              }}
              onOpenFeedback={() => {
                closeCapytorioPedia();
                setIsFeedbackOpen(true);
              }}
              onOpenPrivacy={() => {
                closeCapytorioPedia();
                setIsPrivacyOpen(true);
              }}
              onOpenTerms={() => {
                closeCapytorioPedia();
                setIsTermsOpen(true);
              }}
            />
          </Suspense>
        </div>
      )}

      {/* SETTINGS MODAL (Lazily Loaded) */}
      {isSettingsOpen && (
        <Suspense fallback={null}>
          <CapytorioSettingsSnapshotBridge
            store={capytorioUiStore}
            stats={stats}
            isAdvancedMode={isAdvancedMode}
            gameSettings={gameSettings}
            isMuted={isMuted}
            snakeTelemetry={snakeTelemetry}
            perfLog={perfLog}
            gpuTelemetry={gpuTelemetry}
            pwaStatus={pwaStatus}
            proceduralConfig={proceduralConfig}
            isSaveJsonPasteOpen={isSaveJsonPasteOpen}
            saveJsonDraft={saveJsonDraft}
            savePortabilityFeedback={savePortabilityFeedback}
            initialTab={settingsInitialTab}
            onTabChange={setSettingsInitialTab}
            onClose={() => setIsSettingsOpen(false)}
            onUpdateGameSettings={updateGameSettings}
            onSwitchToBasicMode={() => {
              updateGameSettings({ advancedMode: false });
              setIsOpticsOpen(false);
              setIsPerfLogOpen(false);
              setIsJsonEditorOpen(false);
              if (activeTab === 'dna' || activeTab === 'upgrades') {
                setActiveTab('modes');
              }
            }}
            onToggleMute={handleToggleMute}
            onSetCapytorioCameraMode={(nextCam) => {
              updateGameSettings({ capytorioCameraMode: nextCam });
              managerRef.current?.setCapytorioCameraMode(nextCam);
            }}
            onSetCapytorioBeltEndSpill={(nextSpill) => {
              updateGameSettings({ capytorioBeltEndSpill: nextSpill });
              managerRef.current?.setCapytorioBeltEndSpill(nextSpill);
            }}
            onSetCapytorioFreeBuildMode={(nextFreeBuild) => {
              updateGameSettings({ capytorioFreeBuildMode: nextFreeBuild });
              managerRef.current?.setCapytorioFreeBuildMode(nextFreeBuild);
              showToast(
                nextFreeBuild
                  ? 'Free Build Mode ON — craft & place any item freely'
                  : 'Free Build Mode OFF — normal crafting & tech rules restored'
              );
            }}
            onSetCapytorioPeacefulSausageDogs={(enabled) => {
              updateGameSettings({ capytorioPeacefulSausageDogs: enabled });
              managerRef.current?.getCapytorioController()?.setPeacefulSausageDogs(enabled);
              showToast(
                enabled
                  ? 'Peaceful Sausage Dogs ON — active pups scamper home to sleep'
                  : 'Peaceful Sausage Dogs OFF — wild Kennels active outside safe zone'
              );
            }}
            onSetCapytorioMaxSausageDogLength={(maxLength) => {
              const clamped = Math.max(2, Math.min(63, Math.round(maxLength)));
              updateGameSettings({ capytorioMaxSausageDogLength: clamped });
              managerRef.current?.getCapytorioController()?.setMaxSausageDogLength(clamped);
            }}
            onSetCapytorioLodSettings={(nextLod) => {
              updateGameSettings({ capytorioLod: nextLod });
              managerRef.current?.setCapytorioLodSettings(nextLod);
            }}
            onSpawnCapytorioTestRaid={() => {
              const count =
                managerRef.current?.getCapytorioController()?.spawnTestSausageDogRaid() ?? 0;
              showToast(
                count > 0
                  ? `Spawned ${count} playful Sausage Dog${count === 1 ? '' : 's'} nearby`
                  : 'Enable Free Build Mode in Capytorio to spawn a test raid'
              );
            }}
            onSetCapytorioAutoCollectChests={(nextAutoCollect) => {
              updateGameSettings({ capytorioAutoCollectChests: nextAutoCollect });
              managerRef.current?.setCapytorioAutoCollectChests(nextAutoCollect);
            }}
            onToggleCapytorioAltMode={capytorioHudActions.onToggleAltMode}
            onOpenCapytorioWorldGen={() => {
              setIsSettingsOpen(false);
              setIsTopBarVisible(false);
              if (activeMode !== 'capytorio') {
                handleSwitchTopLevelGame('capytorio');
              }
              setCapytorioDrawerTab('worldgen');
            }}
            onReturnToCapytorioBeacon={() => {
              managerRef.current?.returnToCapytorioBeacon();
              setIsSettingsOpen(false);
              showToast('Returned to Survey Beacon (0, 0)');
            }}
            onLockMouselook={() => {
              setIsSettingsOpen(false);
              setFreeMouselookActive(true);
            }}
            onToggleFpsButton={(next) => {
              updateGameSettings({ showFpsButton: next });
              if (!next) setIsPerfLogOpen(false);
            }}
            onUnlockAllFeatures={handleUnlockAllFeatures}
            onOpenAbout={() => {
              setIsSettingsOpen(false);
              openCapytorioPedia(CAPYPEDIA_ABOUT_ENTRY_ID, null);
            }}
            onOpenFeedback={() => {
              setIsSettingsOpen(false);
              setIsFeedbackOpen(true);
            }}
            onOpenPrivacy={() => {
              setIsSettingsOpen(false);
              setIsPrivacyOpen(true);
            }}
            onOpenTerms={() => {
              setIsSettingsOpen(false);
              setIsTermsOpen(true);
            }}
            onOpenJsonEditor={handleOpenJsonEditor}
            onResetProgress={handleResetProgress}
            onExportSaveData={handleExportSaveData}
            onCopySaveData={handleCopySaveData}
            onToggleSaveJsonPasteOpen={() => setIsSaveJsonPasteOpen((prev) => !prev)}
            onChangeSaveJsonDraft={setSaveJsonDraft}
            onApplyImportedSaveBundle={applyImportedSaveBundle}
            onApplyImportedFactoryExport={applyImportedFactoryExport}
          />
        </Suspense>
      )}

      {/* EMBEDDED PRIVACY POLICY MODAL (Lazily Loaded) */}
      {isPrivacyOpen && (
        <Suspense fallback={null}>
          <LazyCapyPrivacyModal onClose={() => setIsPrivacyOpen(false)} />
        </Suspense>
      )}

      {/* EMBEDDED TERMS OF SERVICE MODAL (Lazily Loaded) */}
      {isTermsOpen && (
        <Suspense fallback={null}>
          <LazyCapyTermsModal onClose={() => setIsTermsOpen(false)} />
        </Suspense>
      )}

      {/* ANONYMOUS IN-GAME FEEDBACK MODAL (Lazily Loaded) */}
      {isFeedbackOpen && (
        <Suspense fallback={null}>
          <LazyCapyFeedbackModal
            activeMode={
              universeScale.active
                ? isCapytorioOrbitalFlight
                  ? 'capytorio (orbit)'
                  : activeGame === 'forest_games'
                    ? `${activeMode} (orbit)`
                    : 'infinite_zoom'
                : activeMode
            }
            onClose={() => setIsFeedbackOpen(false)}
          />
        </Suspense>
      )}

      {/* FIRST-TIME GENESIS LAUNCH CONFIGURATOR (Lazily Loaded) */}
      {isFirstRunSetupOpen && !webglError && !isJsonEditorOpen && !isSettingsOpen && (
        <Suspense fallback={null}>
          <LazyCapyFirstRunSetupModal
            proceduralConfig={proceduralConfig}
            firstRunTab={firstRunTab}
            universeScaleLogMeters={universeScale.logScaleMeters}
            onSelectTab={setFirstRunTab}
            onApplyDraftUpdate={applyFirstRunDraftUpdate}
            onPreviewScale={(log) => {
              managerRef.current?.setCruiseVelocity(0);
              managerRef.current?.setSeamlessLogScale(log, true);
            }}
            onCompleteSetup={handleCompleteFirstRunSetup}
          />
        </Suspense>
      )}


      {/* =====================================================================
          INFINITE ZOOM BOTTOM STATUS BAR & QUICK GAME-SKIP BUTTONS
          Displays the active zoom level name and scale alongside direct
          Forest and Capytorio skip buttons cleanly across mobile & desktop.
         ===================================================================== */}
      {universeScale.active &&
        !isFirstRunSetupOpen &&
        !webglError &&
        !isJsonEditorOpen &&
        !isSettingsOpen &&
        !isFeedbackOpen &&
        (isAdvancedMode || universeScale.ufoFlightPhase !== 'orbital_descent') && (() => {
          const currentBand = UNIVERSE_SCALE_BANDS[universeScale.bandIndex];
          const shortZoomName =
            universeScale.bandId === 'leaf_fur_micro' && universeScale.forestSpecimenLabel
              ? `Leaf & Fur · ${universeScale.forestSpecimenLabel}`
              : currentBand?.shortLabel || universeScale.bandTitle || 'Infinite Zoom';
          const fullZoomName =
            universeScale.bandId === 'leaf_fur_micro' && universeScale.forestSpecimenLabel
              ? `Leaf & Fur · ${universeScale.forestSpecimenLabel}`
              : universeScale.bandTitle || currentBand?.shortLabel || 'Infinite Zoom';
          const isPlanetaryUfoOrbit = Boolean(
            isCapytorioOrbitalFlight || universeScale.isPlanetaryUfoOrbit
          );
          const orbitedPlanetId: OrbitalPlanetId = universeScale.orbitedPlanetId ?? 'earth';
          const orbitedPlanetSpec = getOrbitalPlanetOrbitSpec(orbitedPlanetId);
          const isTransferActive = Boolean(universeScale.interplanetaryTransferActive);
          const transferFromSpec = getOrbitalPlanetOrbitSpec(
            universeScale.interplanetaryFromPlanetId ?? orbitedPlanetId
          );
          const transferToSpec = getOrbitalPlanetOrbitSpec(
            universeScale.interplanetaryToPlanetId ?? orbitedPlanetId
          );
          const transferPct = Math.round((universeScale.interplanetaryProgress01 ?? 0) * 100);
          const isOrbitingEarth = orbitedPlanetId === 'earth';
          const ufoOrbitPrefix = isTransferActive
            ? `${transferFromSpec.shortLabel} → ${transferToSpec.shortLabel}`
            : `${orbitedPlanetSpec.name} Orbit`;
          const mobileZoomLabel = isPlanetaryUfoOrbit
            ? isTransferActive
              ? `${ufoOrbitPrefix} · ${transferPct}%`
              : `${ufoOrbitPrefix} · ${shortZoomName}`
            : shortZoomName;
          const desktopZoomLabel = isPlanetaryUfoOrbit
            ? isTransferActive
              ? `Interplanetary Transfer · ${transferFromSpec.name} → ${transferToSpec.name} (${transferPct}%)`
              : `${ufoOrbitPrefix} · ${fullZoomName}`
            : fullZoomName;
          const showCapySolPlanetBar =
            isPlanetaryUfoOrbit ||
            Boolean(universeScale.solarMapActive) ||
            universeScale.bandId === 'stellar_systems' ||
            universeScale.bandId === 'planetary_system' ||
            universeScale.bandId === 'planet';
          const isSolarMapSelected = Boolean(universeScale.solarMapActive) && !isTransferActive;

          return (
            <div
              data-testid="chrono-vessel-flight-strip"
              className="fixed bottom-2 hud-safe-bottom left-2 right-2 sm:right-auto sm:w-auto sm:max-w-[calc(100vw-152px)] xl:left-1/2 xl:-translate-x-1/2 xl:max-w-[min(780px,calc(100vw-304px))] z-30 pointer-events-auto bg-zinc-950/95 border border-cyan-400/30 rounded-xl shadow-2xl px-2 sm:px-2.5 py-1.5 text-zinc-100 flex flex-col gap-1.5"
            >
              {showCapySolPlanetBar && (
                <div
                  data-testid="capysol-planet-flight-bar"
                  aria-label="CapySol Orbital Navigation"
                  className="flex items-center gap-1 overflow-x-auto pb-0.5 border-b border-white/10"
                >
                  <button
                    type="button"
                    data-testid="fly-solar-map-btn"
                    disabled={universeScale.ufoFlightPhase === 'orbital_descent'}
                    onClick={() => managerRef.current?.flyToSolarSystemMap()}
                    title="Zoom out to top-down Solar System view"
                    className={`h-6 px-2 rounded-md text-[10.5px] font-mono font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                      isSolarMapSelected
                        ? 'bg-amber-500/25 text-amber-100 border-amber-400/75'
                        : 'bg-zinc-900/90 hover:bg-zinc-800 text-amber-200/90 border-white/10'
                    }`}
                  >
                    <Sun className="w-3 h-3 text-amber-300 shrink-0" />
                    <span>Solar</span>
                  </button>
                  <span aria-hidden="true" className="w-px h-3.5 bg-white/15 shrink-0 mx-0.5" />
                  {ORBITAL_PLANET_IDS.map((pid) => {
                    const pSpec = ORBITAL_PLANET_SPECS[pid];
                    const isSelected = isTransferActive
                      ? universeScale.interplanetaryToPlanetId === pid
                      : !isSolarMapSelected && orbitedPlanetId === pid;
                    return (
                      <button
                        key={pid}
                        type="button"
                        data-testid={`fly-planet-btn-${pid}`}
                        disabled={universeScale.ufoFlightPhase === 'orbital_descent'}
                        onClick={() =>
                          managerRef.current?.flyToOrbitalPlanet(pid, { autoLand: false })
                        }
                        title={`Fly to and orbit ${pSpec.name} (${pSpec.subtitle})`}
                        className={`h-6 px-2 rounded-md text-[10.5px] font-mono font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                          isSelected
                            ? pid === 'earth'
                              ? 'bg-emerald-500/25 text-emerald-100 border-emerald-400/70'
                              : 'bg-cyan-500/25 text-white border-cyan-400/70'
                            : 'bg-zinc-900/90 hover:bg-zinc-800 text-zinc-300 border-white/10'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          style={{ borderColor: pSpec.colorCss }}
                          className={`w-2 h-2 rotate-45 border shrink-0 ${
                            isSelected ? 'bg-white/30' : 'bg-transparent'
                          }`}
                        />
                        <span>{pSpec.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <Rocket className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <div className="min-w-0 flex flex-col leading-tight">
                    <span
                      data-testid="flight-strip-band-name"
                      className="text-xs font-semibold text-zinc-100 truncate"
                      title={desktopZoomLabel}
                    >
                      <span className="sm:hidden">{mobileZoomLabel}</span>
                      <span className="hidden sm:inline">{desktopZoomLabel}</span>
                    </span>
                    <div className="flex items-center gap-1.5 text-[10px] font-mono tabular-nums text-zinc-400 truncate">
                      <span className="text-amber-300/95 shrink-0">
                        {universeScale.scientificLabel}
                      </span>
                      <span className="hidden md:inline text-zinc-500 truncate">
                        ({universeScale.scaleFormatted})
                      </span>
                      {isTransferActive ? (
                        <>
                          <span className="text-zinc-600 shrink-0">·</span>
                          <span
                            data-testid="flight-strip-transfer-progress"
                            className="text-cyan-300 font-semibold shrink-0"
                          >
                            Transfer {transferPct}% · {transferToSpec.semiMajorAu.toFixed(2)} AU
                          </span>
                        </>
                      ) : (universeScale.reentryHeat01 ?? 0) > 0.08 ? (
                        <>
                          <span className="text-zinc-600 shrink-0">·</span>
                          <span
                            data-testid="flight-strip-reentry"
                            className="text-orange-300 font-semibold shrink-0"
                          >
                            Re-entry · M{(universeScale.reentryMach ?? 0).toFixed(1)} ·{' '}
                            {Math.round((universeScale.reentryHeat01 ?? 0) * 100)}%
                          </span>
                        </>
                      ) : isPlanetaryUfoOrbit &&
                        (universeScale.orbitalSpeedKmS ?? 0) >= 0.8 &&
                        universeScale.logScaleMeters >= 5.05 &&
                        universeScale.logScaleMeters <= 7.95 ? (
                        <>
                          <span className="text-zinc-600 shrink-0">·</span>
                          <span
                            data-testid="flight-strip-orbit-speed"
                            className="text-sky-300 shrink-0"
                          >
                            Orbit {(universeScale.orbitalSpeedKmS ?? 0).toFixed(1)} km/s ·{' '}
                            {orbitedPlanetSpec.gravityMps2} m/s²
                          </span>
                        </>
                      ) : null}
                      {isAdvancedMode && !isTransferActive && (
                        <>
                          <span className="text-zinc-600 shrink-0">·</span>
                          <span
                            data-testid="flight-strip-epoch"
                            className="text-cyan-300 shrink-0"
                          >
                            T+{universeScale.cosmicAgeGyr.toFixed(2)} Gyr
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!isPlanetaryUfoOrbit && universeScale.bandId === 'leaf_fur_micro' && (
                    <button
                      type="button"
                      data-testid="shuffle-forest-specimen-btn"
                      onClick={() => {
                        AudioService.playUiClick('select');
                        managerRef.current?.rerollForestSpecimen();
                      }}
                      title="Pick a random Forest Glade specimen"
                      aria-label="Shuffle Forest Glade Specimen"
                      className="h-8 px-2 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 text-amber-200 border border-amber-400/45 text-[11px] font-medium cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <Shuffle className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden sm:inline">
                        {universeScale.forestSpecimenLabel || 'Specimen'}
                      </span>
                    </button>
                  )}

                  {isPlanetaryUfoOrbit ? (
                    <>
                      {isOrbitingEarth ? (
                        <button
                          type="button"
                          data-testid="chrono-land-forest-btn"
                          disabled={
                            universeScale.ufoFlightPhase === 'orbital_descent' || isTransferActive
                          }
                          onClick={() =>
                            managerRef.current?.engageForestLanding({
                              rapidFromUniverse: false,
                            })
                          }
                          className={`h-8 px-2.5 sm:px-3 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                            universeScale.ufoFlightPhase === 'orbital_descent' || isTransferActive
                              ? 'bg-emerald-400/75 text-zinc-950 cursor-default'
                              : 'bg-emerald-400 hover:bg-emerald-300 text-zinc-950 cursor-pointer'
                          }`}
                        >
                          {isTransferActive
                            ? 'In Transit...'
                            : universeScale.ufoFlightPhase === 'orbital_descent'
                              ? 'Descending...'
                              : 'Land on Earth'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          data-testid="chrono-land-capytorio-btn"
                          disabled={
                            universeScale.ufoFlightPhase === 'orbital_descent' || isTransferActive
                          }
                          onClick={() =>
                            managerRef.current?.engageCapytorioLanding({
                              rapidFromUniverse: true,
                              deployLandingPadOnTouchdown: false,
                              planetId: orbitedPlanetId as CapytorioPlanetId,
                            })
                          }
                          className={`h-8 px-2.5 sm:px-3 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                            universeScale.ufoFlightPhase === 'orbital_descent' || isTransferActive
                              ? 'bg-amber-400/65 text-zinc-950 cursor-default'
                              : 'bg-amber-400 hover:bg-amber-300 text-zinc-950 cursor-pointer'
                          }`}
                        >
                          {isTransferActive
                            ? 'In Transit...'
                            : universeScale.ufoFlightPhase === 'orbital_descent'
                              ? 'Descending...'
                              : `Land on ${orbitedPlanetSpec.name}`}
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        data-testid="flight-strip-go-forest-btn"
                        onClick={() => handleSwitchTopLevelGame('forest_games')}
                        title="Skip straight to Forest Games"
                        aria-label="Go to Forest Games"
                        className="h-8 px-2 sm:px-2.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 active:bg-emerald-500/40 text-emerald-100 border border-emerald-400/50 text-[11px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                      >
                        <Trees className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                        <span>Forest</span>
                      </button>
                      <button
                        type="button"
                        data-testid="flight-strip-go-capytorio-btn"
                        onClick={() => handleSwitchTopLevelGame('capytorio')}
                        title="Rapid-zoom through the universe to Capytorio and deploy Landing Pad"
                        aria-label="Go to Capytorio"
                        className="h-8 px-2 sm:px-2.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 active:bg-amber-500/40 text-amber-100 border border-amber-400/50 text-[11px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                      >
                        <Factory className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                        <span>Capytorio</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

      {/* =====================================================================
          BUILT-IN LIVE PROCEDURAL JSON CONFIG EDITOR MODAL (LAZY-LOADED)
         ===================================================================== */}
      {isJsonEditorOpen && (
        <React.Suspense fallback={null}>
          <LazyCapyJsonConfigModal
            proceduralConfig={proceduralConfig}
            jsonDraftText={jsonDraftText}
            jsonValidationError={jsonValidationError}
            jsonValidationWarnings={jsonValidationWarnings}
            jsonCopyLabel={jsonCopyLabel}
            onClose={() => setIsJsonEditorOpen(false)}
            onSelectPreset={handleSelectProceduralPreset}
            onRandomizeSeed={handleRandomizeProceduralSeed}
            onFormatDraft={handleFormatJsonDraft}
            onCopyDraft={handleCopyJsonDraft}
            onResetDefault={handleResetProceduralDefault}
            onDraftChange={handleJsonDraftChange}
            onApplyConfig={handleApplyJsonConfig}
          />
        </React.Suspense>
      )}

      {/* Simulation Paused & Hibernated Overlay (non-Capytorio modes only; Capytorio uses compact corner icon for live inspection & building) */}
      {isGamePaused && !isCapytorioGame && (
        <div
          data-testid="game-paused-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Simulation Paused"
          className="fixed inset-0 z-50 bg-zinc-950/75 backdrop-blur-sm flex items-center justify-center p-4 pointer-events-auto"
        >
          <div className="w-full max-w-sm rounded-2xl bg-zinc-950 border border-white/15 shadow-2xl p-6 text-center space-y-4">
            <div className="mx-auto w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center">
              <Pause className="w-6 h-6 text-amber-300" />
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-zinc-100 tracking-tight">
                Simulation Paused
              </h2>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Render loop, Wasm physics worker, GPU post-processing buffers, and audio are suspended to save CPU and RAM.
              </p>
            </div>
            <button
              type="button"
              data-testid="resume-game-btn"
              onClick={() => setGamePaused(false)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 text-sm font-semibold transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Resume Simulation</span>
              <span className="text-[11px] font-mono opacity-75">[P]</span>
            </button>
          </div>
        </div>
      )}
      {/* NON-BLOCKING ACTIVE TUTORIAL STEP BANNER (Lazily Loaded) */}
      {activeTutorial &&
        !starterTutorialSnap &&
        !isPediaOpen &&
        !isSettingsOpen &&
        !isPrivacyOpen &&
        !isTermsOpen &&
        !isFeedbackOpen &&
        !isJsonEditorOpen &&
        !isDebugReportOpen &&
        !isMenuOpen &&
        (!isScaleAtlasOpen || activeTutorial.tutorialId === 'cosmic_tour') &&
        (!isOpticsOpen || activeTutorial.tutorialId === 'cosmic_tour') &&
        !isInfographicExpanded &&
        !isPerfLogOpen &&
        (!isGamePaused || isCapytorioGame) &&
        !webglError && (
          <Suspense fallback={null}>
            <LazyCapyTutorialBanner
              activeTutorial={activeTutorial}
              isFirstRunSetupOpen={isFirstRunSetupOpen}
              completedGoalIds={latchedTutorialGoals}
              onClose={() => setActiveTutorial(null)}
              onOpenAllTutorials={() =>
                activeMode === 'capytorio'
                  ? openCapytorioPedia(CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID, null)
                  : openCapytorioPedia(CAPYPEDIA_TUTORIALS_ENTRY_ID, null)
              }
              onStartStarterAutopilot={() => handleStartCapytorioStarterAutopilot('starter_factory')}
              onStepChange={(next, finishedTitle) => {
                setActiveTutorial(next);
                if (!next && finishedTitle) {
                  showToast(`Finished: ${finishedTitle}`);
                }
              }}
            />
          </Suspense>
        )}
      {/* INTERACTIVE SMART STARTER-FACTORY AUTOPILOT DIRECTOR BAR (Lazily Loaded) */}
      {starterTutorialSnap &&
        starterTutorialSnap.status !== 'idle' &&
        !isPediaOpen &&
        !isSettingsOpen &&
        !isPrivacyOpen &&
        !isTermsOpen &&
        !isFeedbackOpen &&
        !isJsonEditorOpen &&
        !isDebugReportOpen &&
        !isMenuOpen &&
        !isScaleAtlasOpen &&
        !isOpticsOpen &&
        !isInfographicExpanded &&
        !isPerfLogOpen &&
        !isGamePaused &&
        !webglError && (
          <Suspense fallback={null}>
            <LazyCapytorioTutorialDirectorBar
              snapshot={starterTutorialSnap}
              onPause={() => managerRef.current?.pauseCapytorioStarterTutorial()}
              onResume={() => managerRef.current?.resumeCapytorioStarterTutorial()}
              onSetSpeed={(speed: StarterTutorialSpeed) =>
                managerRef.current?.setCapytorioStarterTutorialSpeed(speed)
              }
              onUndoStep={() => capytorioHudActions.onUndoAction()}
              onRetry={() => {
                handleStartCapytorioStarterAutopilot(
                  starterTutorialSnap.tutorialId ?? 'starter_factory'
                );
              }}
              onOpenWorldGen={() => {
                managerRef.current?.stopCapytorioStarterTutorial(false);
                setStarterTutorialSnap(null);
                setCapytorioDrawerTab('worldgen');
              }}
              onOpenTechDrawer={() => {
                setCapytorioDrawerTab('tech');
              }}
              onQueueMilitaryPrereqs={() => {
                const queued = managerRef.current?.queueCapytorioSciencePrereqs() ?? false;
                if (queued) {
                  const nextReq = (
                    starterTutorialSnap.planet?.pendingPrereqs ??
                    starterTutorialSnap.spaceShip?.pendingPrereqs ??
                    starterTutorialSnap.systems?.pendingPrereqs ??
                    starterTutorialSnap.science?.pendingPrereqs ??
                    starterTutorialSnap.science?.militaryPrereqs ??
                    []
                  ).find((r) => !r.unlocked);
                  showToast(
                    nextReq
                      ? `Queued prereqs: ${nextReq.label}`
                      : 'Queued tutorial prerequisites'
                  );
                } else {
                  setCapytorioDrawerTab('tech');
                }
              }}
              onSkipTransit={() => {
                managerRef.current?.skipCapytorioTutorialTransit();
              }}
              onTakeOver={() => {
                managerRef.current?.stopCapytorioStarterTutorial(
                  starterTutorialSnap.status !== 'completed' &&
                    starterTutorialSnap.status !== 'blocked'
                );
                setStarterTutorialSnap(null);
              }}
              onStartNextTutorial={(nextKind) => {
                handleStartCapytorioStarterAutopilot(nextKind);
              }}
            />
          </Suspense>
        )}

      {/* CAPYTORIO SIM LAB — LIVE 3D UNIT TEST DIRECTOR HUD */}
      {simLabSnap && simLabSnap.active && !isPediaOpen && !webglError && (
        <Suspense fallback={null}>
          <LazySimLabDirectorBar
            snapshot={simLabSnap}
            onTogglePause={() =>
              managerRef.current?.getSimLabPlaybackController()?.togglePaused()
            }
            onStepOnce={() =>
              managerRef.current?.getSimLabPlaybackController()?.stepOnce()
            }
            onSkipToEnd={() =>
              managerRef.current?.getSimLabPlaybackController()?.skipToEnd()
            }
            onRestart={() =>
              managerRef.current?.getSimLabPlaybackController()?.restart()
            }
            onSetSpeed={(speed: SimLabPlaybackSpeed) =>
              managerRef.current?.getSimLabPlaybackController()?.setSpeed(speed)
            }
            onPrevTest={() => {
              void managerRef.current?.getSimLabPlaybackController()?.playPrev();
            }}
            onNextTest={() => {
              void managerRef.current?.getSimLabPlaybackController()?.playNext(false);
            }}
            onToggleTinker={() => {
              const ctrl = managerRef.current?.getSimLabPlaybackController();
              if (ctrl) ctrl.setTinkerMode(!ctrl.isTinkerMode());
            }}
            onFocusTile={(gx, gz) =>
              managerRef.current?.getSimLabPlaybackController()?.focusTile(gx, gz)
            }
            onOpenBrowser={() => {
              setSimLabInitialSuiteId(simLabSnap.suiteId || null);
              setCapytorioPediaEntryId(CAPYPEDIA_SIMLAB_ENTRY_ID);
              setIsPediaOpen(true);
            }}
            onExitSandbox={() => {
              managerRef.current?.exitCapytorioSimLabSandbox();
              setSimLabSnap(null);
            }}
          />
        </Suspense>
      )}
    </div>
  );
};
