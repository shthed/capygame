import React, { useRef, useState } from 'react';
import { useDialogFocusTrap } from './useDialogFocusTrap';
import {
  AlertTriangle,
  Bug,
  Code2,
  Download,
  ExternalLink,
  Eye,
  Factory,
  FileText,
  Gamepad2,
  Globe,
  HardDrive,
  HelpCircle,
  MessageSquare,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  Settings as SettingsIcon,
  Shield,
  Sun,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  CapyGameSettings,
  CapyLodTier,
  CapySnakeTelemetry,
  CapytorioLodPreset,
  CapytorioLodSettings,
  CapytorioLodTargetFps,
  CapytorioTerrainQuality,
  DEFAULT_CAPYTORIO_LOD_SETTINGS,
  GPU_VISUAL_FILTER_PROFILES,
  GpuAntiAliasingMode,
  GpuEngineTelemetry,
  GpuQualityPreset,
  GpuShadowQualityMode,
  GpuTextureFilterMode,
  GpuToneMappingMode,
  GpuVisualFilterPreset,
  PerformanceLogSnapshot,
  PlayerStats,
  WeatherType,
} from '../types';
import { getPresetPatchForGpuQuality } from '../engine/gpu/GpuEngineTypes';
import type { ProceduralGameConfig } from '../config/ProceduralGameConfig';
import { CAPYGAME_BUG_REPORT_URL } from '../engine/TutorialCatalog';
import { AudioService } from '../services/AudioService';
import { PwaService } from '../../services/PwaService';
import { CapySaveSyncPanel } from './CapySaveSyncPanel';
import { CapyStorageAnalysisPanel } from './CapyStorageAnalysisPanel';
import type { CapytorioSaveEnvelope } from '@capytorio/index';
import type { SaveExportFormat, SaveExportScope } from '../services/ProgressionService';

export type SettingsTabId = 'gameplay' | 'capytorio' | 'theme' | 'graphics' | 'world' | 'audio' | 'saves';

const SETTINGS_TABS: readonly {
  id: SettingsTabId;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'gameplay', label: 'Gameplay', Icon: Gamepad2 },
  { id: 'capytorio', label: 'Capytorio', Icon: Factory },
  { id: 'theme', label: 'Theme', Icon: Palette },
  { id: 'graphics', label: 'Graphics', Icon: Monitor },
  { id: 'world', label: 'World', Icon: Sun },
  { id: 'audio', label: 'Audio', Icon: Volume2 },
  { id: 'saves', label: 'Saves & App', Icon: HardDrive },
];

export interface CapySettingsModalProps {
  stats: PlayerStats;
  isAdvancedMode: boolean;
  gameSettings: CapyGameSettings;
  isMuted: boolean;
  snakeTelemetry: CapySnakeTelemetry;
  perfLog: PerformanceLogSnapshot;
  gpuTelemetry: GpuEngineTelemetry;
  pwaStatus: {
    installable: boolean;
    updateAvailable: boolean;
    standalone: boolean;
  };
  proceduralConfig: ProceduralGameConfig;
  isSaveJsonPasteOpen: boolean;
  saveJsonDraft: string;
  savePortabilityFeedback: { tone: 'ok' | 'error'; message: string } | null;
  initialTab?: SettingsTabId;
  onTabChange?: (tab: SettingsTabId) => void;
  capytorioAltModeEnabled?: boolean;
  capytorioMapPreset?: string;
  capytorioMapSeed?: number;
  onClose: () => void;
  onUpdateGameSettings: (patch: Partial<CapyGameSettings>) => void;
  onSwitchToBasicMode: () => void;
  onToggleMute: () => void;
  onSetCapytorioCameraMode: (mode: 'oblique' | 'chase') => void;
  onSetCapytorioBeltEndSpill: (enabled: boolean) => void;
  onSetCapytorioFreeBuildMode?: (enabled: boolean) => void;
  onSetCapytorioPeacefulSausageDogs?: (enabled: boolean) => void;
  onSetCapytorioMaxSausageDogLength?: (maxLength: number) => void;
  onSetCapytorioLodSettings?: (next: CapytorioLodSettings) => void;
  onSpawnCapytorioTestRaid?: () => void;
  onSetCapytorioAutoCollectChests?: (enabled: boolean) => void;
  onToggleCapytorioAltMode?: () => void;
  onOpenCapytorioWorldGen?: () => void;
  onReturnToCapytorioBeacon: () => void;
  onLockMouselook: () => void;
  onToggleFpsButton: (next: boolean) => void;
  onUnlockAllFeatures: () => void;
  onOpenAbout: () => void;
  onOpenFeedback: () => void;
  onOpenPrivacy: () => void;
  onOpenTerms: () => void;
  onOpenJsonEditor: () => void;
  onResetProgress: () => void;
  onExportSaveData: (options: {
    scope: SaveExportScope;
    format: SaveExportFormat;
  }) => Promise<void> | void;
  onCopySaveData: (options: {
    scope: SaveExportScope;
    format: SaveExportFormat;
  }) => Promise<void> | void;
  onToggleSaveJsonPasteOpen: () => void;
  onChangeSaveJsonDraft: (val: string) => void;
  onApplyImportedSaveBundle: (raw: string) => boolean;
  onApplyImportedFactoryExport: (
    envelope: CapytorioSaveEnvelope,
    options: {
      mode: 'replace_all' | 'merge_surface';
      targetSurfaceId?: string;
      includeSharedPlayerState?: boolean;
    }
  ) => Promise<boolean>;
}

export const CapySettingsModal: React.FC<CapySettingsModalProps> = ({
  stats,
  isAdvancedMode,
  gameSettings,
  isMuted,
  snakeTelemetry,
  perfLog,
  gpuTelemetry,
  pwaStatus,
  proceduralConfig,
  isSaveJsonPasteOpen,
  saveJsonDraft,
  savePortabilityFeedback,
  initialTab = 'gameplay',
  onTabChange,
  capytorioAltModeEnabled = true,
  capytorioMapPreset,
  capytorioMapSeed,
  onClose,
  onUpdateGameSettings,
  onSwitchToBasicMode,
  onToggleMute,
  onSetCapytorioCameraMode,
  onSetCapytorioBeltEndSpill,
  onSetCapytorioFreeBuildMode,
  onSetCapytorioPeacefulSausageDogs,
  onSetCapytorioMaxSausageDogLength,
  onSetCapytorioLodSettings,
  onSpawnCapytorioTestRaid,
  onSetCapytorioAutoCollectChests,
  onToggleCapytorioAltMode,
  onOpenCapytorioWorldGen,
  onReturnToCapytorioBeacon,
  onLockMouselook,
  onToggleFpsButton,
  onUnlockAllFeatures,
  onOpenAbout,
  onOpenFeedback,
  onOpenPrivacy,
  onOpenTerms,
  onOpenJsonEditor,
  onResetProgress,
  onExportSaveData,
  onCopySaveData,
  onToggleSaveJsonPasteOpen,
  onChangeSaveJsonDraft,
  onApplyImportedSaveBundle,
  onApplyImportedFactoryExport,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTabId>(initialTab);
  const [isConfirmDeleteSaveOpen, setIsConfirmDeleteSaveOpen] = useState(false);
  const modalRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const confirmDialogRef = useRef<HTMLDivElement | null>(null);
  const cancelDeleteBtnRef = useRef<HTMLButtonElement | null>(null);
  const tabButtonRefs = useRef<Partial<Record<SettingsTabId, HTMLButtonElement | null>>>({});

  useDialogFocusTrap(modalRef, {
    active: !isConfirmDeleteSaveOpen,
    initialFocusRef: closeBtnRef,
    onEscape: () => {
      AudioService.playUiClick('tap');
      onClose();
    },
  });

  useDialogFocusTrap(confirmDialogRef, {
    active: isConfirmDeleteSaveOpen,
    initialFocusRef: cancelDeleteBtnRef,
    onEscape: () => {
      AudioService.playUiClick('tap');
      setIsConfirmDeleteSaveOpen(false);
    },
  });

  const handleTabSelect = (nextTab: SettingsTabId) => {
    if (nextTab === activeTab) return;
    AudioService.playUiClick('tap');
    setActiveTab(nextTab);
    onTabChange?.(nextTab);
  };

  const handleTabListKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const curIndex = SETTINGS_TABS.findIndex((t) => t.id === activeTab);
    if (curIndex < 0) return;
    let nextIndex = curIndex;
    if (e.key === 'ArrowRight') {
      nextIndex = (curIndex + 1) % SETTINGS_TABS.length;
    } else if (e.key === 'ArrowLeft') {
      nextIndex = (curIndex - 1 + SETTINGS_TABS.length) % SETTINGS_TABS.length;
    } else if (e.key === 'Home') {
      nextIndex = 0;
    } else if (e.key === 'End') {
      nextIndex = SETTINGS_TABS.length - 1;
    } else {
      return;
    }
    e.preventDefault();
    const nextTab = SETTINGS_TABS[nextIndex].id;
    handleTabSelect(nextTab);
    tabButtonRefs.current[nextTab]?.focus();
  };

  const renderGameplayTab = () => (
    <div className="space-y-3">
      <div className="rounded-lg bg-zinc-950/80 border border-white/10 divide-y divide-white/8">
        <div className="flex items-center justify-between gap-4 p-3.5">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-zinc-100">
              {isAdvancedMode ? 'Tracking Chase Camera' : 'Camera Follows Capybara'}
            </div>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              {isAdvancedMode
                ? 'Aligns camera azimuth behind the active unit during surface traversal'
                : 'Keep the camera behind your Capybara as you explore'}
            </p>
          </div>
          <button
            type="button"
            data-testid="settings-toggle-chase-cam"
            onClick={() =>
              onUpdateGameSettings({
                cameraFollowBehind: !gameSettings.cameraFollowBehind,
              })
            }
            className={`min-h-9 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer shrink-0 border whitespace-nowrap transition-colors ${
              gameSettings.cameraFollowBehind
                ? 'bg-sky-500/20 text-sky-200 border-sky-400/45'
                : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
            }`}
          >
            {gameSettings.cameraFollowBehind ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="flex items-center justify-between gap-3 p-3.5">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-zinc-100">
              {isAdvancedMode ? 'On-Screen D-Pad' : 'On-Screen Arrows'}
            </div>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              {isAdvancedMode ? 'Directional pad visibility' : 'Touch buttons on phones'}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {(
              [
                { id: 'auto', label: 'Auto' },
                { id: 'always', label: 'Show' },
                { id: 'hidden', label: 'Hide' },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => onUpdateGameSettings({ touchControlsMode: mode.id })}
                className={`min-h-8 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer border whitespace-nowrap transition-colors ${
                  gameSettings.touchControlsMode === mode.id
                    ? 'bg-sky-500/20 text-sky-200 border-sky-400/45'
                    : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="p-3.5 rounded-lg bg-zinc-950/80 border border-white/10 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-zinc-100">Interface &amp; Readability</div>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              Scale HUD buttons, panels, and text independently without stretching the 3D world
            </p>
          </div>
          <button
            type="button"
            data-testid="settings-reset-ui-text-scale"
            disabled={(gameSettings.uiScale ?? 1.0) === 1.0 && (gameSettings.textScale ?? 1.0) === 1.0}
            onClick={() => onUpdateGameSettings({ uiScale: 1.0, textScale: 1.0 })}
            className={`min-h-8 px-2.5 py-1 rounded-lg text-[11px] font-medium border whitespace-nowrap shrink-0 transition-colors ${
              (gameSettings.uiScale ?? 1.0) !== 1.0 || (gameSettings.textScale ?? 1.0) !== 1.0
                ? 'bg-zinc-900 hover:bg-zinc-800 text-sky-300 border-sky-400/35 cursor-pointer'
                : 'bg-zinc-900/60 text-zinc-500 border-white/8 cursor-not-allowed'
            }`}
          >
            Reset to 100%
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-white/8">
          <label className="block space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-zinc-300">UI Size</span>
              <span className="font-mono text-sky-400 tabular-nums">
                {Math.round((gameSettings.uiScale ?? 1.0) * 100)}%
              </span>
            </div>
            <input
              type="range"
              data-testid="settings-ui-scale"
              min={0.75}
              max={1.35}
              step={0.05}
              value={gameSettings.uiScale ?? 1.0}
              onChange={(e) =>
                onUpdateGameSettings({
                  uiScale: parseFloat(e.target.value),
                })
              }
              className="w-full accent-sky-400 cursor-pointer"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-zinc-300">Text Size</span>
              <span className="font-mono text-sky-400 tabular-nums">
                {Math.round((gameSettings.textScale ?? 1.0) * 100)}%
              </span>
            </div>
            <input
              type="range"
              data-testid="settings-text-scale"
              min={0.8}
              max={1.4}
              step={0.05}
              value={gameSettings.textScale ?? 1.0}
              onChange={(e) =>
                onUpdateGameSettings({
                  textScale: parseFloat(e.target.value),
                })
              }
              className="w-full accent-sky-400 cursor-pointer"
            />
          </label>
        </div>
      </div>

      {isAdvancedMode && (
        <>
          <div className="p-3.5 rounded-lg bg-zinc-950/80 border border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-zinc-100">
                  Mouselook Camera (Drag or M)
                </div>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Drag left/right mouse anywhere to orbit, or press M for free mouselook
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {gameSettings.mouselookEnabled !== false && (
                  <button
                    type="button"
                    data-testid="settings-lock-mouselook-btn"
                    onClick={onLockMouselook}
                    className="min-h-8 px-2.5 py-1 rounded-lg text-[11px] font-mono bg-zinc-900 hover:bg-zinc-800 text-sky-300 border border-sky-400/35 cursor-pointer whitespace-nowrap"
                  >
                    Lock (M)
                  </button>
                )}
                <button
                  type="button"
                  data-testid="settings-toggle-mouselook"
                  onClick={() =>
                    onUpdateGameSettings({
                      mouselookEnabled: gameSettings.mouselookEnabled === false,
                    })
                  }
                  className={`min-h-8 px-3 py-1 rounded-lg text-xs font-mono cursor-pointer border whitespace-nowrap ${
                    gameSettings.mouselookEnabled !== false
                      ? 'bg-sky-500/20 text-sky-300 border-sky-400/40'
                      : 'bg-zinc-900 text-zinc-400 border-white/10'
                  }`}
                >
                  {gameSettings.mouselookEnabled !== false ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>

            {gameSettings.mouselookEnabled !== false && (
              <div className="pt-2.5 border-t border-white/8 space-y-2.5">
                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-zinc-300">Mouselook Sensitivity</span>
                    <span className="font-mono text-sky-400 tabular-nums">
                      {(gameSettings.mouselookSensitivity ?? 1.0).toFixed(2)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    data-testid="settings-mouselook-sensitivity"
                    min={0.2}
                    max={2.5}
                    step={0.05}
                    value={gameSettings.mouselookSensitivity ?? 1.0}
                    onChange={(e) =>
                      onUpdateGameSettings({
                        mouselookSensitivity: parseFloat(e.target.value),
                      })
                    }
                    className="w-full accent-sky-400 cursor-pointer"
                  />
                </label>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] font-medium text-zinc-300">Invert Mouse Y-Axis</span>
                  <button
                    type="button"
                    data-testid="settings-toggle-invert-mouse-y"
                    onClick={() =>
                      onUpdateGameSettings({
                        invertMouseY: !gameSettings.invertMouseY,
                      })
                    }
                    className={`min-h-8 px-2.5 py-1 rounded-lg text-[11px] font-mono cursor-pointer border whitespace-nowrap ${
                      gameSettings.invertMouseY
                        ? 'bg-sky-500/20 text-sky-300 border-sky-400/40'
                        : 'bg-zinc-900 text-zinc-400 border-white/10'
                    }`}
                  >
                    {gameSettings.invertMouseY ? 'Inverted' : 'Standard'}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="p-3.5 rounded-lg bg-zinc-950/80 border border-white/10 space-y-3">
            <div className="text-xs font-semibold text-zinc-100">Camera Tuning</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-zinc-300">Follow Distance</span>
                  <span className="font-mono text-sky-400 tabular-nums">
                    {gameSettings.cameraDistance.toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.45}
                  max={2.2}
                  step={0.05}
                  value={gameSettings.cameraDistance}
                  onChange={(e) =>
                    onUpdateGameSettings({ cameraDistance: parseFloat(e.target.value) })
                  }
                  className="w-full accent-sky-400 cursor-pointer"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-zinc-300">Turn Sensitivity</span>
                  <span className="font-mono text-sky-400 tabular-nums">
                    {gameSettings.turnSensitivity.toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={2.0}
                  step={0.1}
                  value={gameSettings.turnSensitivity}
                  onChange={(e) =>
                    onUpdateGameSettings({ turnSensitivity: parseFloat(e.target.value) })
                  }
                  className="w-full accent-sky-400 cursor-pointer"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-zinc-300">Field of View</span>
                  <span className="font-mono text-sky-400 tabular-nums">{gameSettings.fov}°</span>
                </div>
                <input
                  type="range"
                  min={45}
                  max={75}
                  step={1}
                  value={gameSettings.fov}
                  onChange={(e) => onUpdateGameSettings({ fov: parseInt(e.target.value, 10) })}
                  className="w-full accent-sky-400 cursor-pointer"
                />
              </label>
            </div>
          </div>
        </>
      )}
    </div>
  );

  const renderGraphicsTab = () => {
    if (!isAdvancedMode) {
      return (
        <div className="space-y-3">
          <div className="p-3.5 rounded-lg bg-zinc-950/80 border border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-zinc-100">Graphics Quality</div>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Balance smoothness and visual detail for your device
                </p>
              </div>
              <span className="text-[11px] font-mono text-sky-300 capitalize">
                {gameSettings.gpuQualityPreset}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(['performance', 'balanced', 'high', 'ultra'] as GpuQualityPreset[]).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  data-testid={`settings-gpu-quality-${preset}`}
                  onClick={() => onUpdateGameSettings(getPresetPatchForGpuQuality(preset))}
                  className={`min-h-9 px-2 py-1.5 rounded-lg text-xs font-medium cursor-pointer border capitalize whitespace-nowrap transition-colors ${
                    gameSettings.gpuQualityPreset === preset
                      ? 'bg-sky-500/20 text-sky-200 border-sky-400/45'
                      : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
                  }`}
                >
                  {preset === 'performance' ? 'Perf' : preset}
                </button>
              ))}
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-zinc-950/80 border border-white/10 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-zinc-100">Draw Distance</span>
              <span className="font-mono text-sky-300 tabular-nums">
                {Math.round(gameSettings.drawDistance ?? 650)} m
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { dist: 135, label: 'Short' },
                  { dist: 280, label: 'Medium' },
                  { dist: 650, label: 'Far' },
                  { dist: 1350, label: 'Max' },
                ] as const
              ).map(({ dist, label }) => (
                <button
                  key={dist}
                  type="button"
                  data-testid={`settings-draw-distance-${dist}`}
                  onClick={() => onUpdateGameSettings({ drawDistance: dist })}
                  className={`min-h-9 px-2 py-1.5 rounded-lg text-xs font-medium cursor-pointer border whitespace-nowrap transition-colors ${
                    Math.abs((gameSettings.drawDistance ?? 650) - dist) < 25
                      ? 'bg-sky-500/20 text-sky-200 border-sky-400/45'
                      : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-zinc-950/80 border border-white/10 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-zinc-100">Advanced GPU &amp; FPS Dials</div>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                Unlock HDR tone mapping, shadows, bloom, anisotropy, LOD, and FPS limits
              </p>
            </div>
            <button
              type="button"
              onClick={() => onUpdateGameSettings({ advancedMode: true })}
              className="min-h-9 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/45 cursor-pointer shrink-0 whitespace-nowrap transition-colors"
            >
              Enable Advanced
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-3">
        <div
          data-testid="settings-fps-governor-panel"
          className="p-3.5 rounded-lg bg-zinc-950/90 border border-emerald-400/25 space-y-3"
        >
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-zinc-100">
                Frame Rate Limit &amp; Adaptive FPS Target
              </div>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                Cap FPS to save GPU power, or auto-cut heavy FX to hit target FPS
              </p>
            </div>
            <span className="text-[11px] font-mono text-emerald-300 shrink-0 tabular-nums">
              {perfLog.liveFps} FPS
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/8">
            <div className="min-w-0">
              <span className="text-[11px] text-zinc-200 font-medium block">
                Top-Right FPS Button
              </span>
              <span className="text-[10px] font-mono text-zinc-400">
                Show or hide the live FPS button in the corner
              </span>
            </div>
            <button
              type="button"
              data-testid="settings-toggle-fps-btn"
              onClick={() => onToggleFpsButton(!(gameSettings.showFpsButton !== false))}
              className={`min-h-8 px-3 py-1 rounded-lg text-[11px] font-mono font-semibold cursor-pointer shrink-0 border whitespace-nowrap ${
                gameSettings.showFpsButton !== false
                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/45'
                  : 'bg-zinc-900 text-zinc-400 border-white/10'
              }`}
            >
              {gameSettings.showFpsButton !== false ? 'Shown' : 'Hidden'}
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-zinc-300 font-medium">Max FPS Limit (Power Saver)</span>
              <span className="font-mono text-sky-300 tabular-nums">
                {(gameSettings.maxFpsLimit ?? 60) > 0
                  ? `${gameSettings.maxFpsLimit} FPS Cap`
                  : 'Unlimited (VSync)'}
              </span>
            </div>
            <div className="grid grid-cols-7 gap-1">
              {([0, 30, 45, 60, 90, 120, 144] as const).map((cap) => (
                <button
                  key={cap}
                  type="button"
                  data-testid={`settings-max-fps-${cap}`}
                  onClick={() => onUpdateGameSettings({ maxFpsLimit: cap })}
                  className={`min-h-8 px-1 py-1 rounded-lg text-[10px] font-mono cursor-pointer border text-center tabular-nums ${
                    (gameSettings.maxFpsLimit ?? 60) === cap
                      ? 'bg-sky-500/20 text-sky-200 border-sky-400/45'
                      : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
                  }`}
                >
                  {cap === 0 ? 'Unlim' : cap}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-white/8">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[11px] text-zinc-300 font-medium block">
                  FPS Target (Auto Disable GPU FX)
                </span>
                <span className="text-[10px] font-mono text-zinc-400 tabular-nums">
                  Effective: {perfLog.fpsTarget} FPS
                  {(gameSettings.maxFpsLimit ?? 60) > 0 &&
                    (gameSettings.fpsTarget ?? 60) > (gameSettings.maxFpsLimit ?? 60) &&
                    ` (capped by ${gameSettings.maxFpsLimit})`}
                </span>
              </div>
              <button
                type="button"
                data-testid="settings-toggle-fps-optimizer"
                onClick={() =>
                  onUpdateGameSettings({
                    lock60FpsGovernor: !(gameSettings.lock60FpsGovernor !== false),
                  })
                }
                className={`min-h-8 px-2.5 py-1 rounded-lg text-[10px] font-mono font-semibold cursor-pointer shrink-0 border whitespace-nowrap ${
                  gameSettings.lock60FpsGovernor !== false
                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/45'
                    : 'bg-zinc-900 text-zinc-400 border-white/10'
                }`}
              >
                {gameSettings.lock60FpsGovernor !== false ? 'Auto Opt ON' : 'Manual'}
              </button>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {([30, 45, 60, 90, 120] as const).map((target) => (
                <button
                  key={target}
                  type="button"
                  data-testid={`settings-fps-target-${target}`}
                  onClick={() =>
                    onUpdateGameSettings({
                      fpsTarget: target,
                      lock60FpsGovernor: true,
                    })
                  }
                  className={`min-h-8 px-1.5 py-1 rounded-lg text-[10px] font-mono cursor-pointer border tabular-nums ${
                    (gameSettings.fpsTarget ?? 60) === target
                      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/45'
                      : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
                  }`}
                >
                  {target} FPS
                </button>
              ))}
            </div>
            {gameSettings.lock60FpsGovernor !== false && (
              <div className="text-[10px] font-mono text-zinc-400 pt-1">
                {perfLog.disabledFeatures.length > 0 ? (
                  <span className="text-amber-300">
                    Tier {perfLog.activeGovernorTier} cuts: {perfLog.disabledFeatures.join(' · ')}
                  </span>
                ) : (
                  <span className="text-emerald-300">
                    Holding {perfLog.fpsTarget} FPS · All requested GPU FX active
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        <div
          data-testid="settings-gpu-engine-panel"
          className="p-3.5 rounded-lg bg-zinc-950/90 border border-sky-400/20 space-y-3"
        >
          <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-2.5">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-zinc-100">
                3D Hardware GPU Engine, Lighting &amp; Filters
              </div>
              <p className="text-[11px] text-zinc-400 mt-0.5 tabular-nums truncate">
                {gpuTelemetry.backendLabel} · DPR {gpuTelemetry.effectivePixelRatio}x · Shadow{' '}
                {gpuTelemetry.shadowMapSize || 'OFF'} ({gpuTelemetry.shadowCasterMode.toUpperCase()}
                )
              </p>
            </div>
            <button
              type="button"
              data-testid="settings-toggle-postfx"
              onClick={() =>
                onUpdateGameSettings({
                  gpuPostProcessing: !gameSettings.gpuPostProcessing,
                })
              }
              className={`min-h-8 px-2.5 py-1 rounded-lg text-[11px] font-mono cursor-pointer shrink-0 border whitespace-nowrap ${
                gameSettings.gpuPostProcessing
                  ? 'bg-sky-500/20 text-sky-300 border-sky-400/40'
                  : 'bg-zinc-900 text-zinc-400 border-white/10'
              }`}
            >
              {gameSettings.gpuPostProcessing ? 'Post-FX ON' : 'Direct Pass'}
            </button>
          </div>

          <div
            data-testid="settings-memory-footprint"
            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[10px] font-mono text-zinc-400 pb-2 border-b border-white/8 tabular-nums"
          >
            <span className="truncate max-w-full">
              Adapter: <span className="text-cyan-300">{gpuTelemetry.gpuRenderer}</span>
            </span>
            <span>
              RAM:{' '}
              <span className="text-emerald-300">
                {gpuTelemetry.jsHeapUsedMB !== null ? `${gpuTelemetry.jsHeapUsedMB} MB` : 'N/A'}
              </span>{' '}
              · VRAM:{' '}
              <span className="text-amber-300">~{gpuTelemetry.estimatedTotalVramMB} MB</span>{' '}
              <span className="text-zinc-500">
                (G:{gpuTelemetry.estimatedGeoVramMB} T:{gpuTelemetry.estimatedTexVramMB} F:
                {gpuTelemetry.estimatedRenderTargetVramMB})
              </span>
              {gpuTelemetry.lowMemoryModeActive ? ' · Lean Mem' : ''}
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-zinc-300 font-medium">GPU Quality Preset</span>
              <span className="font-mono text-sky-300 capitalize">
                {gameSettings.gpuQualityPreset}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(['performance', 'balanced', 'high', 'ultra'] as GpuQualityPreset[]).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  data-testid={`settings-gpu-quality-${preset}`}
                  onClick={() => onUpdateGameSettings(getPresetPatchForGpuQuality(preset))}
                  className={`min-h-8 px-2 py-1 rounded-lg text-[11px] font-mono capitalize cursor-pointer border whitespace-nowrap ${
                    gameSettings.gpuQualityPreset === preset
                      ? 'bg-sky-500/20 text-sky-200 border-sky-400/45'
                      : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
                  }`}
                >
                  {preset === 'performance' ? 'Perf' : preset}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-zinc-300 font-medium">Draw Distance</span>
              <span className="font-mono text-sky-300 tabular-nums">
                {Math.round(gameSettings.drawDistance ?? 650)} m
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { dist: 135, label: 'Short' },
                  { dist: 280, label: 'Med' },
                  { dist: 650, label: 'Far' },
                  { dist: 1350, label: 'Max' },
                ] as const
              ).map(({ dist, label }) => (
                <button
                  key={dist}
                  type="button"
                  data-testid={`settings-draw-distance-${dist}`}
                  onClick={() => onUpdateGameSettings({ drawDistance: dist })}
                  className={`min-h-8 px-1.5 py-1 rounded-lg text-[10px] font-mono cursor-pointer border ${
                    Math.abs((gameSettings.drawDistance ?? 650) - dist) < 25
                      ? 'bg-sky-500/20 text-sky-200 border-sky-400/40'
                      : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              type="range"
              data-testid="settings-draw-distance-slider"
              min={90}
              max={1350}
              step={15}
              value={gameSettings.drawDistance ?? 650}
              onChange={(e) =>
                onUpdateGameSettings({ drawDistance: parseInt(e.target.value, 10) })
              }
              className="w-full accent-sky-400 cursor-pointer"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-zinc-300 font-medium">Render Scale</span>
                <span className="font-mono text-sky-300 tabular-nums">
                  {(gameSettings.gpuResolutionScale ?? 1.0).toFixed(2)}x (
                  {gpuTelemetry.effectivePixelRatio} DPR)
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {([0.6, 0.75, 1.0, 1.25] as const).map((scale) => (
                  <button
                    key={scale}
                    type="button"
                    data-testid={`settings-res-scale-${scale}`}
                    onClick={() => onUpdateGameSettings({ gpuResolutionScale: scale })}
                    className={`min-h-8 px-1 py-1 rounded-lg text-[10px] font-mono cursor-pointer border tabular-nums ${
                      Math.abs((gameSettings.gpuResolutionScale ?? 1.0) - scale) < 0.02
                        ? 'bg-sky-500/20 text-sky-200 border-sky-400/40'
                        : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
                    }`}
                  >
                    {scale}x
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-zinc-300 font-medium">Anti-Aliasing</span>
                <span className="font-mono text-sky-300">
                  {gameSettings.gpuAntiAliasing ?? 'msaa_fxaa'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: 'msaa_fxaa', label: 'MSAA+FX' },
                    { id: 'fxaa', label: 'FXAA' },
                    { id: 'none', label: 'Off' },
                  ] as Array<{ id: GpuAntiAliasingMode; label: string }>
                ).map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    data-testid={`settings-aa-${id}`}
                    onClick={() =>
                      onUpdateGameSettings({
                        gpuAntiAliasing: id,
                        gpuPostProcessing: id !== 'none' ? true : gameSettings.gpuPostProcessing,
                      })
                    }
                    className={`min-h-8 px-1 py-1 rounded-lg text-[10px] font-mono cursor-pointer border whitespace-nowrap ${
                      (gameSettings.gpuAntiAliasing ?? 'msaa_fxaa') === id
                        ? 'bg-sky-500/20 text-sky-200 border-sky-400/40'
                        : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-zinc-300 font-medium">Visual Filter &amp; Color Grade</span>
              <span className="font-mono text-amber-300">
                {GPU_VISUAL_FILTER_PROFILES[gameSettings.gpuVisualFilter]?.label}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'natural_pbr', short: 'Natural PBR' },
                  { id: 'cinema_filmic', short: 'Cinema' },
                  { id: 'vibrant_hdr', short: 'Vibrant HDR' },
                  { id: 'golden_hour', short: 'Golden Hour' },
                  { id: 'noir_contrast', short: 'Noir Silver' },
                  { id: 'retro_crt', short: 'Retro CRT' },
                ] as Array<{ id: GpuVisualFilterPreset; short: string }>
              ).map(({ id, short }) => (
                <button
                  key={id}
                  type="button"
                  data-testid={`settings-gpu-filter-${id}`}
                  onClick={() =>
                    onUpdateGameSettings({
                      gpuVisualFilter: id,
                      gpuPostProcessing:
                        id !== 'natural_pbr' ? true : gameSettings.gpuPostProcessing,
                    })
                  }
                  className={`min-h-8 px-2 py-1 rounded-lg text-[10px] font-mono cursor-pointer border truncate ${
                    gameSettings.gpuVisualFilter === id
                      ? 'bg-amber-500/20 text-amber-200 border-amber-400/40'
                      : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
                  }`}
                >
                  {short}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-zinc-300 font-medium">HDR Tone Mapping &amp; Exposure</span>
              <span className="font-mono text-sky-300 tabular-nums">
                {gameSettings.gpuToneMapping.toUpperCase()} · {gameSettings.gpuExposure.toFixed(2)}{' '}
                EV
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(['agx', 'aces', 'neutral', 'reinhard'] as GpuToneMappingMode[]).map((tm) => (
                <button
                  key={tm}
                  type="button"
                  data-testid={`settings-tonemap-${tm}`}
                  onClick={() => onUpdateGameSettings({ gpuToneMapping: tm })}
                  className={`min-h-8 px-2 py-1 rounded-lg text-[10px] font-mono uppercase cursor-pointer border ${
                    gameSettings.gpuToneMapping === tm
                      ? 'bg-sky-500/20 text-sky-200 border-sky-400/40'
                      : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
                  }`}
                >
                  {tm}
                </button>
              ))}
            </div>
            <input
              type="range"
              data-testid="settings-exposure-slider"
              min={0.6}
              max={1.8}
              step={0.04}
              value={gameSettings.gpuExposure}
              onChange={(e) => onUpdateGameSettings({ gpuExposure: parseFloat(e.target.value) })}
              className="w-full accent-sky-400 cursor-pointer"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-zinc-300 font-medium">
                PBR Texture Sampling &amp; Anisotropy
              </span>
              <span className="font-mono text-emerald-300 tabular-nums">
                {gpuTelemetry.activeAnisotropy}x / {gpuTelemetry.maxHardwareAnisotropy}x Max
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'trilinear_aniso', label: 'Trilinear' },
                  { id: 'bilinear', label: 'Bilinear' },
                  { id: 'nearest_retro', label: 'Nearest Crisp' },
                ] as Array<{ id: GpuTextureFilterMode; label: string }>
              ).map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  data-testid={`settings-texfilter-${id}`}
                  onClick={() => onUpdateGameSettings({ gpuTextureFilter: id })}
                  className={`min-h-8 px-2 py-1 rounded-lg text-[10px] font-mono cursor-pointer border whitespace-nowrap ${
                    gameSettings.gpuTextureFilter === id
                      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
                      : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div
              className={`grid grid-cols-4 gap-1.5 ${
                gameSettings.gpuTextureFilter !== 'trilinear_aniso' ? 'opacity-45' : ''
              }`}
            >
              {([1, 4, 8, 16] as Array<1 | 4 | 8 | 16>).map((aniso) => (
                <button
                  key={aniso}
                  type="button"
                  data-testid={`settings-aniso-${aniso}`}
                  onClick={() =>
                    onUpdateGameSettings({
                      gpuAnisotropy: aniso,
                      gpuTextureFilter: 'trilinear_aniso',
                    })
                  }
                  className={`min-h-8 px-2 py-1 rounded-lg text-[10px] font-mono cursor-pointer border tabular-nums ${
                    gameSettings.gpuAnisotropy === aniso
                      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
                      : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
                  }`}
                >
                  {aniso}x AF
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-zinc-300 font-medium">Solar Shadow Cascade</span>
              <span className="font-mono text-zinc-400">{gameSettings.gpuShadowQuality}</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'pcf_soft', label: 'PCF Soft' },
                  { id: 'pcf', label: 'PCF' },
                  { id: 'vsm', label: 'VSM' },
                  { id: 'off', label: 'Off' },
                ] as Array<{ id: GpuShadowQualityMode; label: string }>
              ).map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  data-testid={`settings-shadow-${id}`}
                  onClick={() => onUpdateGameSettings({ gpuShadowQuality: id })}
                  className={`min-h-8 px-2 py-1 rounded-lg text-[10px] font-mono cursor-pointer border whitespace-nowrap ${
                    gameSettings.gpuShadowQuality === id
                      ? 'bg-sky-500/20 text-sky-200 border-sky-400/40'
                      : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              data-testid="settings-toggle-bloom"
              onClick={() =>
                onUpdateGameSettings({
                  gpuBloomEnabled: !gameSettings.gpuBloomEnabled,
                  gpuPostProcessing: true,
                })
              }
              className={`min-h-9 px-3 py-1.5 rounded-lg text-[11px] font-mono cursor-pointer border flex items-center justify-between ${
                gameSettings.gpuBloomEnabled
                  ? 'bg-sky-500/15 text-sky-200 border-sky-400/35'
                  : 'bg-zinc-900 text-zinc-400 border-white/10'
              }`}
            >
              <span>HDR Bloom</span>
              <span>{gameSettings.gpuBloomEnabled ? 'ON' : 'OFF'}</span>
            </button>
            <button
              type="button"
              data-testid="settings-toggle-ssao"
              onClick={() =>
                onUpdateGameSettings({
                  gpuSsaoEnabled: !gameSettings.gpuSsaoEnabled,
                  gpuPostProcessing: true,
                })
              }
              className={`min-h-9 px-3 py-1.5 rounded-lg text-[11px] font-mono cursor-pointer border flex items-center justify-between ${
                gameSettings.gpuSsaoEnabled
                  ? 'bg-sky-500/15 text-sky-200 border-sky-400/35'
                  : 'bg-zinc-900 text-zinc-400 border-white/10'
              }`}
            >
              <span>Depth SSAO</span>
              <span>{gameSettings.gpuSsaoEnabled ? 'ON' : 'OFF'}</span>
            </button>
          </div>

          {gameSettings.gpuBloomEnabled && (
            <label className="block space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-zinc-300 font-medium">HDR Bloom Intensity</span>
                <span className="font-mono text-sky-300 tabular-nums">
                  {Math.round((gameSettings.gpuBloomStrength ?? 0.24) * 100)}%
                </span>
              </div>
              <input
                type="range"
                data-testid="settings-bloom-slider"
                min={0.05}
                max={0.8}
                step={0.02}
                value={gameSettings.gpuBloomStrength ?? 0.24}
                onChange={(e) =>
                  onUpdateGameSettings({
                    gpuBloomStrength: parseFloat(e.target.value),
                    gpuPostProcessing: true,
                  })
                }
                className="w-full accent-sky-400 cursor-pointer"
              />
            </label>
          )}

          <label
            className={`block space-y-1 ${!gameSettings.gpuPostProcessing ? 'opacity-50' : ''}`}
          >
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-zinc-300 font-medium">
                CAS Texture Sharpening {!gameSettings.gpuPostProcessing && '(Needs Post-FX)'}
              </span>
              <span className="font-mono text-sky-300 tabular-nums">
                {Math.round(gameSettings.gpuSharpenAmount * 100)}%
              </span>
            </div>
            <input
              type="range"
              data-testid="settings-sharpen-slider"
              min={0}
              max={1}
              step={0.04}
              value={gameSettings.gpuSharpenAmount}
              onChange={(e) =>
                onUpdateGameSettings({
                  gpuSharpenAmount: parseFloat(e.target.value),
                  gpuPostProcessing: true,
                })
              }
              className="w-full accent-sky-400 cursor-pointer"
            />
          </label>
        </div>

        <div className="p-3.5 rounded-lg bg-zinc-950/80 border border-white/10 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-zinc-100">
                Capybara Mesh Detail (Adaptive LOD)
              </div>
              <p className="text-[11px] text-zinc-400 mt-0.5 tabular-nums truncate">
                Active: {snakeTelemetry.lodLabel} (~
                {snakeTelemetry.trianglesPerCapy.toLocaleString()} tris · {snakeTelemetry.fps} FPS)
              </p>
            </div>
            <button
              type="button"
              data-testid="settings-toggle-auto-lod"
              onClick={() =>
                onUpdateGameSettings({
                  autoCapyLod: !gameSettings.autoCapyLod,
                })
              }
              className={`min-h-8 min-w-[96px] text-center px-2.5 py-1 rounded-lg text-xs font-mono cursor-pointer shrink-0 border whitespace-nowrap ${
                gameSettings.autoCapyLod
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                  : 'bg-zinc-900 text-zinc-400 border-white/10'
              }`}
            >
              {gameSettings.autoCapyLod ? 'Auto LOD' : 'Manual'}
            </button>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {(
              [
                { tier: 0 as CapyLodTier, label: 'Perf' },
                { tier: 1 as CapyLodTier, label: 'Balanced' },
                { tier: 2 as CapyLodTier, label: 'High' },
                { tier: 3 as CapyLodTier, label: 'Ultra' },
              ] as const
            ).map(({ tier, label }) => {
              const activeTier = gameSettings.autoCapyLod
                ? snakeTelemetry.lodTier
                : gameSettings.manualCapyLodTier;
              const isSelected = activeTier === tier;
              return (
                <button
                  key={tier}
                  type="button"
                  data-testid={`settings-lod-tier-${tier}`}
                  onClick={() =>
                    onUpdateGameSettings({
                      autoCapyLod: false,
                      manualCapyLodTier: tier,
                    })
                  }
                  className={`min-h-8 px-2 py-1 rounded-lg text-[11px] font-mono cursor-pointer border whitespace-nowrap ${
                    isSelected
                      ? 'bg-sky-500/20 text-sky-200 border-sky-400/45'
                      : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  const renderWorldTab = () => (
    <div className="space-y-3">
      {!isAdvancedMode ? (
        <div className="p-3.5 rounded-lg bg-zinc-950/80 border border-white/10 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-100">Time of Day</span>
            <span className="text-[11px] text-amber-300 font-medium">
              {gameSettings.dayNightAutoCycle ? 'Auto Day/Night' : snakeTelemetry.dayPhaseLabel}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            <button
              type="button"
              data-testid="settings-toggle-daynight"
              onClick={() => onUpdateGameSettings({ dayNightAutoCycle: true })}
              className={`min-h-9 px-1.5 py-1.5 rounded-lg text-[11px] font-medium cursor-pointer border whitespace-nowrap ${
                gameSettings.dayNightAutoCycle
                  ? 'bg-amber-500/20 text-amber-200 border-amber-400/45'
                  : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
              }`}
            >
              Auto
            </button>
            {(
              [
                { id: 'dawn', label: 'Morning', hour: 6.2 },
                { id: 'noon', label: 'Noon', hour: 12.0 },
                { id: 'dusk', label: 'Sunset', hour: 18.2 },
                { id: 'night', label: 'Night', hour: 23.0 },
              ] as const
            ).map((phase) => (
              <button
                key={phase.id}
                type="button"
                data-testid={`settings-phase-${phase.id}`}
                onClick={() =>
                  onUpdateGameSettings({
                    dayNightAutoCycle: false,
                    timeOfDayHours: phase.hour,
                  })
                }
                className={`min-h-9 px-1.5 py-1.5 rounded-lg text-[11px] font-medium cursor-pointer border whitespace-nowrap ${
                  !gameSettings.dayNightAutoCycle &&
                  Math.abs((gameSettings.timeOfDayHours ?? 9.5) - phase.hour) < 0.8
                    ? 'bg-amber-500/20 text-amber-200 border-amber-400/45'
                    : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
                }`}
              >
                {phase.label}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="p-3.5 rounded-lg bg-zinc-950/80 border border-white/10 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-zinc-100">Day / Night Solar Cycle</div>
              <p className="text-[11px] text-zinc-400 mt-0.5 tabular-nums truncate">
                {snakeTelemetry.dayPhaseLabel} ({snakeTelemetry.timeOfDayHours.toFixed(1)}h / 24h)
              </p>
            </div>
            <button
              type="button"
              data-testid="settings-toggle-daynight"
              onClick={() =>
                onUpdateGameSettings({
                  dayNightAutoCycle: !gameSettings.dayNightAutoCycle,
                })
              }
              className={`min-h-8 min-w-[104px] text-center px-2.5 py-1 rounded-lg text-xs font-mono cursor-pointer shrink-0 border whitespace-nowrap ${
                gameSettings.dayNightAutoCycle
                  ? 'bg-amber-500/20 text-amber-300 border-amber-400/40'
                  : 'bg-zinc-900 text-zinc-400 border-white/10'
              }`}
            >
              {gameSettings.dayNightAutoCycle ? 'Auto Cycle' : 'Manual Hour'}
            </button>
          </div>
          <input
            type="range"
            data-testid="settings-time-slider"
            min={0}
            max={24}
            step={0.25}
            value={
              gameSettings.dayNightAutoCycle
                ? snakeTelemetry.timeOfDayHours
                : gameSettings.timeOfDayHours
            }
            onChange={(e) =>
              onUpdateGameSettings({
                dayNightAutoCycle: false,
                timeOfDayHours: parseFloat(e.target.value),
              })
            }
            className="w-full accent-amber-400 cursor-pointer"
          />
          <div className="grid grid-cols-4 gap-1.5 pt-0.5">
            {(
              [
                { id: 'dawn', label: 'Dawn 6.2h', hour: 6.2 },
                { id: 'noon', label: 'Noon 12h', hour: 12.0 },
                { id: 'dusk', label: 'Dusk 18.2h', hour: 18.2 },
                { id: 'night', label: 'Night 23h', hour: 23.0 },
              ] as const
            ).map((phase) => (
              <button
                key={phase.id}
                type="button"
                data-testid={`settings-phase-${phase.id}`}
                onClick={() =>
                  onUpdateGameSettings({
                    dayNightAutoCycle: false,
                    timeOfDayHours: phase.hour,
                  })
                }
                className={`min-h-8 px-1.5 py-1 rounded-lg text-[10px] font-mono cursor-pointer border flex items-center justify-center gap-1 whitespace-nowrap ${
                  !gameSettings.dayNightAutoCycle &&
                  Math.abs((gameSettings.timeOfDayHours ?? 9.5) - phase.hour) < 0.8
                    ? 'bg-amber-500/20 text-amber-200 border-amber-400/45'
                    : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
                }`}
              >
                {phase.id === 'night' ? (
                  <Moon className="w-3 h-3 shrink-0" />
                ) : (
                  <Sun className="w-3 h-3 shrink-0" />
                )}
                <span>{phase.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="p-3.5 rounded-lg bg-zinc-950/80 border border-white/10 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-zinc-100">
            {isAdvancedMode ? 'Weather System' : 'Weather'}
          </span>
          <span className="text-[11px] text-sky-300 font-medium">
            {snakeTelemetry.weatherLabel}
          </span>
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {(
            [
              { id: 'auto', label: 'Auto' },
              { id: 'clear', label: isAdvancedMode ? 'Clear' : 'Sunny' },
              { id: 'rain', label: isAdvancedMode ? 'Rain' : 'Rainy' },
              { id: 'storm', label: 'Storm' },
              { id: 'snow', label: isAdvancedMode ? 'Snow' : 'Snowy' },
            ] as Array<{ id: 'auto' | WeatherType; label: string }>
          ).map((w) => (
            <button
              key={w.id}
              type="button"
              data-testid={`settings-weather-${w.id}`}
              onClick={() => onUpdateGameSettings({ weatherMode: w.id })}
              className={`min-h-9 px-1.5 py-1.5 rounded-lg text-[11px] font-medium cursor-pointer border whitespace-nowrap transition-colors ${
                gameSettings.weatherMode === w.id
                  ? 'bg-sky-500/20 text-sky-200 border-sky-400/45'
                  : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
              }`}
            >
              {w.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  const renderAudioTab = () => (
    <div
      data-testid="settings-audio-mixer-panel"
      className="p-3.5 rounded-lg bg-zinc-950/80 border border-white/10 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-zinc-100">Sound &amp; Ambience</div>
          <div className="text-[11px] text-zinc-400 mt-0.5">
            Warm organic foley, mode ambience &amp; tactile UI clicks
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="settings-audio-preview-btn"
            disabled={isMuted}
            onClick={() => AudioService.playCoin()}
            className="min-h-9 px-3 py-1.5 rounded-lg text-xs font-semibold border bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border-white/10 disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            Test
          </button>
          <button
            type="button"
            data-testid="settings-basic-mute-btn"
            onClick={onToggleMute}
            className={`min-h-9 px-3.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap ${
              !isMuted
                ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/45'
                : 'bg-zinc-900 text-zinc-400 border-white/10'
            }`}
          >
            {!isMuted ? 'Sound ON' : 'Muted'}
          </button>
        </div>
      </div>

      <div className={`space-y-3 pt-2 border-t border-white/8 ${isMuted ? 'opacity-45 pointer-events-none' : ''}`}>
        <label className="block space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-300">Master Volume</span>
            <span className="font-mono text-zinc-400 tabular-nums">
              {Math.round((gameSettings.masterVolume ?? 0.8) * 100)}%
            </span>
          </div>
          <input
            type="range"
            data-testid="settings-slider-master-volume"
            min={0}
            max={100}
            step={5}
            value={Math.round((gameSettings.masterVolume ?? 0.8) * 100)}
            onChange={(e) => {
              const masterVolume = Number(e.target.value) / 100;
              AudioService.applyMixerSettings({ masterVolume });
              onUpdateGameSettings({ masterVolume });
            }}
            className="w-full accent-emerald-400 h-1.5 bg-zinc-800 rounded-lg cursor-pointer"
          />
        </label>

        <label className="block space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-300">Sound Effects (SFX)</span>
            <span className="font-mono text-zinc-400 tabular-nums">
              {Math.round((gameSettings.sfxVolume ?? 0.75) * 100)}%
            </span>
          </div>
          <input
            type="range"
            data-testid="settings-slider-sfx-volume"
            min={0}
            max={100}
            step={5}
            value={Math.round((gameSettings.sfxVolume ?? 0.75) * 100)}
            onChange={(e) => {
              const sfxVolume = Number(e.target.value) / 100;
              AudioService.applyMixerSettings({ sfxVolume });
              onUpdateGameSettings({ sfxVolume });
            }}
            className="w-full accent-sky-400 h-1.5 bg-zinc-800 rounded-lg cursor-pointer"
          />
        </label>

        <label className="block space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-300">Ambient Soundscape</span>
            <span className="font-mono text-zinc-400 tabular-nums">
              {Math.round((gameSettings.musicVolume ?? 0.45) * 100)}%
            </span>
          </div>
          <input
            type="range"
            data-testid="settings-slider-music-volume"
            min={0}
            max={100}
            step={5}
            value={Math.round((gameSettings.musicVolume ?? 0.45) * 100)}
            onChange={(e) => {
              const musicVolume = Number(e.target.value) / 100;
              AudioService.applyMixerSettings({ musicVolume });
              onUpdateGameSettings({ musicVolume });
            }}
            className="w-full accent-amber-400 h-1.5 bg-zinc-800 rounded-lg cursor-pointer"
          />
        </label>

        <div className="flex items-center justify-between pt-2 border-t border-white/8">
          <span className="text-xs text-zinc-300">Subtle UI Clicks</span>
          <button
            type="button"
            data-testid="settings-toggle-ui-sounds"
            onClick={() => {
              const next = !(gameSettings.uiSoundsEnabled ?? true);
              AudioService.applyMixerSettings({ uiSoundsEnabled: next });
              onUpdateGameSettings({ uiSoundsEnabled: next });
              if (next) AudioService.playUiClick('toggle_on');
            }}
            className={`min-h-8 px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap ${
              (gameSettings.uiSoundsEnabled ?? true)
                ? 'bg-sky-500/20 text-sky-200 border-sky-400/45'
                : 'bg-zinc-900 text-zinc-400 border-white/10'
            }`}
          >
            {(gameSettings.uiSoundsEnabled ?? true) ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>
    </div>
  );

  const renderSavesTab = () => (
    <div className="space-y-3">
      <CapySaveSyncPanel
        stats={stats}
        gameSettings={gameSettings}
        proceduralConfig={proceduralConfig}
        isSaveJsonPasteOpen={isSaveJsonPasteOpen}
        saveJsonDraft={saveJsonDraft}
        savePortabilityFeedback={savePortabilityFeedback}
        onExportSaveData={onExportSaveData}
        onCopySaveData={onCopySaveData}
        onToggleSaveJsonPasteOpen={onToggleSaveJsonPasteOpen}
        onChangeSaveJsonDraft={onChangeSaveJsonDraft}
        onApplyImportedSaveBundle={onApplyImportedSaveBundle}
        onApplyImportedFactoryExport={onApplyImportedFactoryExport}
      />

      <CapyStorageAnalysisPanel
        stats={stats}
        onExportSurfaceTxt={(surfaceId) =>
          void onExportSaveData({ scope: `surface:${surfaceId}`, format: 'txt' })
        }
      />

      {(isAdvancedMode || pwaStatus.installable || pwaStatus.updateAvailable) && (
        <div
          data-testid="settings-pwa-panel"
          className="p-3.5 rounded-lg bg-zinc-950/80 border border-white/10"
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-zinc-100">
                Offline App &amp; Procedural Engine Config
              </div>
              <div className="text-[11px] font-mono text-zinc-400 mt-0.5 tabular-nums">
                {pwaStatus.standalone ? 'Standalone Installed' : 'Web Session'} · Preset:{' '}
                {proceduralConfig.meta.configName} (#{proceduralConfig.meta.seed})
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {pwaStatus.installable && (
                <button
                  type="button"
                  data-testid="pwa-install-btn"
                  onClick={() => PwaService.promptInstall()}
                  className="min-h-8 flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-400/40 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Install App</span>
                </button>
              )}
              {pwaStatus.updateAvailable && (
                <button
                  type="button"
                  data-testid="pwa-update-btn"
                  onClick={() => PwaService.applyUpdate()}
                  className="min-h-8 flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-400/40 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Apply Update</span>
                </button>
              )}
              {isAdvancedMode && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenJsonEditor();
                  }}
                  className="min-h-8 flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-mono bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-400/35 cursor-pointer whitespace-nowrap"
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>Edit JSON</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="p-3.5 rounded-lg bg-zinc-950/80 border border-white/10 space-y-3">
        <div className="text-xs font-semibold text-zinc-100">Help, Legal &amp; Progress</div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onUnlockAllFeatures}
              className="min-h-9 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-semibold border border-white/10 cursor-pointer whitespace-nowrap"
            >
              {isAdvancedMode ? 'Unlock All Sectors' : 'Unlock Everything'}
            </button>
            <button
              type="button"
              data-testid="settings-open-about-btn"
              onClick={() => {
                AudioService.playUiClick('tap');
                onOpenAbout();
              }}
              className="min-h-9 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium border border-white/10 cursor-pointer whitespace-nowrap"
            >
              <HelpCircle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>About &amp; Tutorials</span>
            </button>
            <button
              type="button"
              data-testid="toggle-anonymous-analytics-btn"
              aria-pressed={gameSettings.anonymousAnalyticsEnabled !== false}
              title="Send anonymous gameplay counts and performance health (never personal or ad data; cookieless in EEA/UK/CH) to help improve CapyGame"
              onClick={() => {
                AudioService.playUiClick('tap');
                onUpdateGameSettings({
                  anonymousAnalyticsEnabled: !(gameSettings.anonymousAnalyticsEnabled !== false),
                });
              }}
              className={`min-h-9 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer whitespace-nowrap ${
                gameSettings.anonymousAnalyticsEnabled !== false
                  ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border-emerald-400/40'
                  : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border-white/10'
              }`}
            >
              <Shield className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>
                Anonymous Analytics:{' '}
                {gameSettings.anonymousAnalyticsEnabled !== false ? 'ON' : 'OFF'}
              </span>
            </button>
            <button
              type="button"
              data-testid="open-feedback-btn"
              onClick={() => {
                AudioService.playUiClick('tap');
                onOpenFeedback();
              }}
              className="min-h-9 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium border border-white/10 cursor-pointer whitespace-nowrap"
            >
              <MessageSquare className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>Send Feedback</span>
            </button>
            <button
              type="button"
              data-testid="open-privacy-policy-btn"
              onClick={() => {
                AudioService.playUiClick('tap');
                onOpenPrivacy();
              }}
              className="min-h-9 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium border border-white/10 cursor-pointer whitespace-nowrap"
            >
              <Shield className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Privacy Policy</span>
            </button>
            <button
              type="button"
              data-testid="open-terms-of-service-btn"
              onClick={() => {
                AudioService.playUiClick('tap');
                onOpenTerms();
              }}
              className="min-h-9 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium border border-white/10 cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>Terms of Service</span>
            </button>
            <a
              href={CAPYGAME_BUG_REPORT_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="settings-report-bug-btn"
              onClick={() => AudioService.playUiClick('tap')}
              className="min-h-9 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium border border-white/10 cursor-pointer whitespace-nowrap"
            >
              <Bug className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Report a Bug</span>
              <ExternalLink className="w-3 h-3 text-zinc-400 shrink-0" />
            </a>
          </div>

          <button
            type="button"
            data-testid="settings-delete-save-btn"
            onClick={() => {
              AudioService.playUiClick('tap');
              setIsConfirmDeleteSaveOpen(true);
            }}
            className="min-h-9 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/60 text-rose-300 text-xs font-semibold border border-rose-500/30 cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" />
            <span>Delete all save data</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div
      data-testid="capygame-settings-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="capygame-settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isConfirmDeleteSaveOpen) {
          AudioService.playUiClick('tap');
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-zinc-950/85"
    >
      <div
        ref={modalRef}
        className="relative w-full max-w-2xl max-h-[88vh] flex flex-col bg-zinc-900 rounded-xl shadow-2xl border border-white/15 overflow-hidden text-zinc-100"
      >
        {/* Header with integrated Basic / Advanced complexity switch */}
        <div className="bg-zinc-950 px-4 sm:px-5 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <SettingsIcon className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="capygame-settings-modal-title"
                className="text-sm font-semibold text-zinc-100 truncate"
              >
                {isAdvancedMode ? 'Simulation Settings' : 'Game Settings'}
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                {isAdvancedMode
                  ? 'Camera kinematics, GPU pipeline, world & backups'
                  : 'Controls, graphics, weather, sound & saves'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 ml-auto">
            <div
              data-testid="settings-mode-panel"
              role="group"
              className="flex items-center p-0.5 rounded-lg bg-zinc-900 border border-white/10"
              aria-label="Interface Complexity"
            >
              <button
                type="button"
                data-testid="settings-mode-basic-btn"
                aria-pressed={!isAdvancedMode}
                onClick={onSwitchToBasicMode}
                className={`min-h-9 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                  !isAdvancedMode
                    ? 'bg-sky-500/25 text-sky-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Basic
              </button>
              <button
                type="button"
                data-testid="settings-mode-advanced-btn"
                aria-pressed={isAdvancedMode}
                onClick={() => onUpdateGameSettings({ advancedMode: true })}
                className={`min-h-9 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ${
                  isAdvancedMode
                    ? 'bg-amber-500/25 text-amber-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Advanced
              </button>
            </div>

            <button
              ref={closeBtnRef}
              type="button"
              data-testid="close-settings-btn"
              onClick={onClose}
              className="min-h-11 min-w-11 flex items-center justify-center rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 border border-white/10 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
              aria-label="Close Settings Modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Accessible Single-Row Tab Bar */}
        <div
          role="tablist"
          aria-label="Settings sections"
          data-testid="settings-tablist"
          onKeyDown={handleTabListKeyDown}
          className="bg-zinc-950/75 px-3 sm:px-5 border-b border-white/10 flex items-center gap-1 overflow-x-auto shrink-0"
        >
          {SETTINGS_TABS.map(({ id, label, Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                ref={(el) => {
                  tabButtonRefs.current[id] = el;
                }}
                id={`settings-tab-${id}`}
                role="tab"
                type="button"
                aria-selected={isActive}
                aria-controls={`settings-tabpanel-${id}`}
                tabIndex={isActive ? 0 : -1}
                data-testid={`settings-tab-${id}`}
                onClick={() => handleTabSelect(id)}
                className={`relative min-h-11 px-3 py-2.5 flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                  isActive ? 'text-sky-200' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-sky-400' : 'text-zinc-500'}`} aria-hidden="true" />
                <span>{label}</span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-1.5 bottom-0 h-0.5 rounded-full bg-sky-400"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Active Tab Panel */}
        <div
          id={`settings-tabpanel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`settings-tab-${activeTab}`}
          data-testid={`settings-tabpanel-${activeTab}`}
          className="flex-1 overflow-y-auto p-4 sm:p-5"
        >
          {activeTab === 'gameplay' && renderGameplayTab()}
          {activeTab === 'capytorio' && (
            <div className="space-y-3">
              <div className="rounded-lg bg-zinc-950/80 border border-white/10 divide-y divide-white/8">
                <div className="flex items-center justify-between gap-4 p-3.5">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-zinc-100">
                      {isAdvancedMode ? 'Capytorio Camera Perspective ([V])' : 'Camera View'}
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      {isAdvancedMode
                        ? 'Oblique locks a Factorio-style overhead view with cardinal WASD; Chase uses third-person orbit'
                        : 'Top-down Oblique (Factorio style) or 3D Chase behind your Capybara'}
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="settings-capytorio-camera-mode"
                    onClick={() => {
                      const nextCam =
                        gameSettings.capytorioCameraMode === 'chase' ? 'oblique' : 'chase';
                      onSetCapytorioCameraMode(nextCam);
                    }}
                    className={`min-h-9 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer shrink-0 border whitespace-nowrap transition-colors ${
                      gameSettings.capytorioCameraMode !== 'chase'
                        ? 'bg-amber-500/20 text-amber-200 border-amber-400/45'
                        : 'bg-zinc-900 text-zinc-300 border-white/10 hover:text-zinc-100'
                    }`}
                  >
                    {gameSettings.capytorioCameraMode === 'chase' ? '3D Chase' : 'Oblique'}
                  </button>
                </div>

                {onToggleCapytorioAltMode && (
                  <div className="flex items-center justify-between gap-4 p-3.5">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-zinc-100 flex items-center gap-1.5">
                        <Eye className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>Alt-Mode Overlays ([Alt])</span>
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        Show 3D recipe, resource, and filter icons floating above machines
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="settings-capytorio-alt-mode"
                      aria-pressed={capytorioAltModeEnabled}
                      onClick={onToggleCapytorioAltMode}
                      className={`min-h-9 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer shrink-0 border whitespace-nowrap transition-colors ${
                        capytorioAltModeEnabled
                          ? 'bg-amber-500/20 text-amber-200 border-amber-400/45'
                          : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
                      }`}
                    >
                      {capytorioAltModeEnabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                )}

                {onSetCapytorioAutoCollectChests && (
                  <div className="flex items-center justify-between gap-4 p-3.5">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-zinc-100">
                        Auto-Collect Nearby Chests
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        Automatically pick up items when walking near storage chests (turn OFF for
                        classic Factorio manual chest removal)
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="settings-capytorio-auto-collect-chests"
                      onClick={() =>
                        onSetCapytorioAutoCollectChests(
                          gameSettings.capytorioAutoCollectChests === false
                        )
                      }
                      className={`min-h-9 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer shrink-0 border whitespace-nowrap transition-colors ${
                        gameSettings.capytorioAutoCollectChests !== false
                          ? 'bg-amber-500/20 text-amber-200 border-amber-400/45'
                          : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
                      }`}
                    >
                      {gameSettings.capytorioAutoCollectChests !== false ? 'ON' : 'OFF'}
                    </button>
                  </div>
                )}

                <div className="flex items-center justify-between gap-4 p-3.5">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-zinc-100">Belt End Item Spill</div>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      Allow items to tumble off unconnected belt ends onto the meadow (off by default)
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="settings-capytorio-belt-spill"
                    onClick={() => onSetCapytorioBeltEndSpill(!gameSettings.capytorioBeltEndSpill)}
                    className={`min-h-9 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer shrink-0 border whitespace-nowrap transition-colors ${
                      gameSettings.capytorioBeltEndSpill
                        ? 'bg-amber-500/20 text-amber-200 border-amber-400/45'
                        : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
                    }`}
                  >
                    {gameSettings.capytorioBeltEndSpill ? 'ON' : 'OFF'}
                  </button>
                </div>

                {onSetCapytorioFreeBuildMode && (
                  <div className="flex items-center justify-between gap-4 p-3.5">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-zinc-100 flex items-center gap-1.5">
                        <span>Free Build Mode</span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/45 text-[9px] font-mono font-bold uppercase tracking-wider text-amber-300">
                          Cheat
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        Freely craft and place any building or item without ingredients or tech unlocks for testing factory builds
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="settings-capytorio-free-build"
                      onClick={() =>
                        onSetCapytorioFreeBuildMode(!gameSettings.capytorioFreeBuildMode)
                      }
                      className={`min-h-9 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer shrink-0 border whitespace-nowrap transition-colors ${
                        gameSettings.capytorioFreeBuildMode
                          ? 'bg-amber-500/20 text-amber-200 border-amber-400/45'
                          : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
                      }`}
                    >
                      {gameSettings.capytorioFreeBuildMode ? 'ON' : 'OFF'}
                    </button>
                  </div>
                )}

                {onSetCapytorioPeacefulSausageDogs && (
                  <div className="flex items-center justify-between gap-4 p-3.5">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-zinc-100">
                        Peaceful Sausage Dogs
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        Cozy peaceful mode: wild Sausage Dogs sleep in their Kennels and active raiders immediately scamper home
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="settings-capytorio-peaceful-dogs"
                      aria-pressed={Boolean(gameSettings.capytorioPeacefulSausageDogs)}
                      onClick={() =>
                        onSetCapytorioPeacefulSausageDogs(
                          !gameSettings.capytorioPeacefulSausageDogs
                        )
                      }
                      className={`min-h-9 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer shrink-0 border whitespace-nowrap transition-colors ${
                        gameSettings.capytorioPeacefulSausageDogs
                          ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/45'
                          : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
                      }`}
                    >
                      {gameSettings.capytorioPeacefulSausageDogs ? 'ON' : 'OFF'}
                    </button>
                  </div>
                )}

                {onSetCapytorioMaxSausageDogLength && (
                  <div className="space-y-2 p-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-zinc-100">
                          Max Sausage Dog Length
                        </div>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          Maximum body segments a Sausage Dog can grow to before returning home to
                          stash items in its Kennel chest
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          data-testid="settings-capytorio-max-dog-length-value"
                          className="text-xs font-mono font-semibold text-amber-200 tabular-nums whitespace-nowrap"
                        >
                          {gameSettings.capytorioMaxSausageDogLength ?? 24} segs (
                          {Math.max(1, (gameSettings.capytorioMaxSausageDogLength ?? 24) - 1)}{' '}
                          {(gameSettings.capytorioMaxSausageDogLength ?? 24) - 1 === 1
                            ? 'item'
                            : 'items'}
                          )
                        </span>
                        {(gameSettings.capytorioMaxSausageDogLength ?? 24) !== 24 && (
                          <button
                            type="button"
                            onClick={() => onSetCapytorioMaxSausageDogLength(24)}
                            className="px-2 py-1 rounded text-[10px] font-mono text-zinc-300 hover:text-white bg-zinc-900 border border-white/10 cursor-pointer"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={63}
                      step={1}
                      aria-label="Max Sausage Dog Length"
                      data-testid="settings-capytorio-max-dog-length"
                      value={gameSettings.capytorioMaxSausageDogLength ?? 24}
                      onChange={(e) => {
                        const nextVal = Math.max(2, Math.min(63, Math.round(Number(e.target.value))));
                        if (Number.isFinite(nextVal)) {
                          onSetCapytorioMaxSausageDogLength(nextVal);
                        }
                      }}
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </div>
                )}

                {gameSettings.capytorioFreeBuildMode && onSpawnCapytorioTestRaid && (
                  <div className="flex items-center justify-between gap-4 p-3.5">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-zinc-100 flex items-center gap-1.5">
                        <span>Spawn Sausage Dog Raid</span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/45 text-[9px] font-mono font-bold uppercase tracking-wider text-amber-300">
                          Free Build
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        Summon a playful test pack of Sausage Dogs nearby to test turrets, vehicles, and Boop / Shoo
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="settings-capytorio-spawn-raid-btn"
                      onClick={onSpawnCapytorioTestRaid}
                      className="min-h-9 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer shrink-0 border bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border-amber-400/45 whitespace-nowrap transition-colors"
                    >
                      Spawn Raid
                    </button>
                  </div>
                )}

                {onOpenCapytorioWorldGen && (
                  <div className="flex items-center justify-between gap-4 p-3.5">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-zinc-100 flex items-center gap-1.5">
                        <Globe className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>World Generator (Seed &amp; Biomes)</span>
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        Configure Factorio map preset, seed, exchange string, and resource richness
                        {capytorioMapSeed !== undefined
                          ? ` · ${capytorioMapPreset ? `${capytorioMapPreset} · ` : ''}#${capytorioMapSeed}`
                          : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="settings-capytorio-worldgen-btn"
                      onClick={onOpenCapytorioWorldGen}
                      className="min-h-9 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer shrink-0 border bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border-white/12 whitespace-nowrap transition-colors"
                    >
                      World Setup
                    </button>
                  </div>
                )}

                <div className="flex items-center justify-between gap-4 p-3.5">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-zinc-100">
                      Landing Pad Home ([H])
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      Warp camera and Capybara back to the powered Landing Pad at (0, 0)
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="settings-capytorio-beacon-btn"
                    onClick={onReturnToCapytorioBeacon}
                    className="min-h-9 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer shrink-0 border bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border-white/12 whitespace-nowrap transition-colors"
                  >
                    Return Home
                  </button>
                </div>
              </div>

              {(() => {
                const lodCfg: CapytorioLodSettings =
                  gameSettings.capytorioLod ?? DEFAULT_CAPYTORIO_LOD_SETTINGS;
                const lodLive = snakeTelemetry.capytorioLod;
                const detectedHz = lodLive?.detectedRefreshHz ?? 60;
                const applyLod = (patch: Partial<CapytorioLodSettings>) => {
                  const next: CapytorioLodSettings = { ...lodCfg, ...patch };
                  if (onSetCapytorioLodSettings) {
                    onSetCapytorioLodSettings(next);
                  } else {
                    onUpdateGameSettings({ capytorioLod: next });
                  }
                };
                const presets: Array<{ id: CapytorioLodPreset; label: string; hint: string }> = [
                  { id: 'auto', label: 'Auto (Full)', hint: 'Full 3D until sub-pixel' },
                  { id: 'high', label: 'High', hint: 'Generous macro zoom' },
                  { id: 'balanced', label: 'Balanced', hint: 'Mid-range proxies' },
                  { id: 'classic', label: 'Classic', hint: 'Legacy 260-420 m' },
                ];
                const fpsOptions: Array<{ value: CapytorioLodTargetFps; label: string }> = [
                  { value: 'auto', label: `Auto (${detectedHz}Hz)` },
                  { value: 30, label: '30' },
                  { value: 45, label: '45' },
                  { value: 60, label: '60' },
                  { value: 90, label: '90' },
                  { value: 120, label: '120' },
                  { value: 144, label: '144' },
                ];
                const categorySliders: Array<{
                  key:
                    | 'maxFactoryAltitudeM'
                    | 'maxBeltsItemsAltitudeM'
                    | 'maxSausageDogsAltitudeM'
                    | 'maxTerrainAltitudeM';
                  label: string;
                  min: number;
                  max: number;
                  step: number;
                  testId: string;
                }> = [
                  {
                    key: 'maxFactoryAltitudeM',
                    label: 'Factory Models Max Height',
                    min: 280,
                    max: 4000,
                    step: 40,
                    testId: 'settings-capytorio-lod-factory',
                  },
                  {
                    key: 'maxBeltsItemsAltitudeM',
                    label: 'Belts & Items Max Height',
                    min: 260,
                    max: 3000,
                    step: 40,
                    testId: 'settings-capytorio-lod-belts-items',
                  },
                  {
                    key: 'maxSausageDogsAltitudeM',
                    label: 'Sausage Dogs & Rails Max Height',
                    min: 420,
                    max: 4000,
                    step: 40,
                    testId: 'settings-capytorio-lod-dogs',
                  },
                  {
                    key: 'maxTerrainAltitudeM',
                    label: 'Terrain & Foliage Max Height',
                    min: 300,
                    max: 2500,
                    step: 40,
                    testId: 'settings-capytorio-lod-terrain',
                  },
                ];
                const scalePct = Math.round((lodLive?.viewDistanceScale ?? 1) * 100);
                return (
                  <div className="rounded-lg bg-zinc-950/80 border border-white/10 divide-y divide-white/8">
                    <div className="p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-zinc-100">
                            Zoom-Out Level of Detail
                          </div>
                          <p className="text-[11px] text-zinc-400 mt-0.5">
                            Keep full 3D factory models, belts, items, sausage dogs, and terrain
                            detailed when zooming out until sub-pixel or FPS dips
                          </p>
                        </div>
                        {lodLive && (
                          <span
                            data-testid="settings-capytorio-lod-status"
                            className={`px-2 py-1 rounded-md text-[10px] font-mono font-semibold border whitespace-nowrap ${
                              !lodLive.dynamicFpsScaling
                                ? 'bg-zinc-900 text-zinc-300 border-white/15'
                                : lodLive.qualityTier === 0
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40'
                                  : 'bg-amber-500/15 text-amber-200 border-amber-400/40'
                            }`}
                          >
                            {lodLive.smoothedFps} FPS ·{' '}
                            {!lodLive.dynamicFpsScaling
                              ? 'Dynamic OFF'
                              : lodLive.qualityTier === 0
                                ? `Full (${scalePct}%)`
                                : `T${lodLive.qualityTier} ${lodLive.tierLabel} (${scalePct}%)`}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        {presets.map((p) => {
                          const active = lodCfg.preset === p.id;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              data-testid={`settings-capytorio-lod-preset-${p.id}`}
                              onClick={() =>
                                applyLod({
                                  preset: p.id,
                                  maxFactoryAltitudeM: null,
                                  maxBeltsItemsAltitudeM: null,
                                  maxSausageDogsAltitudeM: null,
                                  maxTerrainAltitudeM: null,
                                })
                              }
                              className={`px-2.5 py-2 rounded-lg text-left border transition-colors cursor-pointer ${
                                active
                                  ? 'bg-amber-500/20 text-amber-200 border-amber-400/45'
                                  : 'bg-zinc-900/90 text-zinc-300 border-white/10 hover:text-zinc-100 hover:bg-zinc-800/80'
                              }`}
                            >
                              <div className="text-[11px] font-semibold leading-tight">
                                {p.label}
                              </div>
                              <div className="text-[10px] text-zinc-400 mt-0.5 leading-tight">
                                {p.hint}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                      {lodCfg.preset === 'custom' && (
                        <div className="text-[10px] text-amber-300 font-mono">
                          Custom per-category ceilings active (select a preset above to reset)
                        </div>
                      )}
                    </div>

                    <div className="p-3.5 space-y-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-zinc-100">
                          Terrain Zoom Sharpness
                        </div>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          Ultra uses 1024px inner clipmap rings for seamless 1:1 macro zoom on
                          capable GPUs; Standard uses lighter 512px rings
                        </p>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: 'auto', label: 'Auto', hint: 'Adapts to GPU/RAM' },
                            { id: 'standard', label: 'Standard (512px)', hint: 'Lower VRAM' },
                            { id: 'ultra', label: 'Ultra (1024px)', hint: 'Seamless 1:1' },
                          ] as Array<{ id: CapytorioTerrainQuality; label: string; hint: string }>
                        ).map((opt) => {
                          const active = (lodCfg.terrainQuality ?? 'auto') === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              data-testid={`settings-capytorio-terrain-quality-${opt.id}`}
                              aria-pressed={active}
                              onClick={() => applyLod({ terrainQuality: opt.id })}
                              className={`px-2.5 py-2 rounded-lg text-left border transition-colors cursor-pointer ${
                                active
                                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/45'
                                  : 'bg-zinc-900/90 text-zinc-300 border-white/10 hover:text-zinc-100 hover:bg-zinc-800/80'
                              }`}
                            >
                              <div className="text-[11px] font-semibold leading-tight">
                                {opt.label}
                              </div>
                              <div className="text-[10px] text-zinc-400 mt-0.5 leading-tight">
                                {opt.hint}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-4 p-3.5">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-zinc-100">
                          Dynamic FPS Scaling
                        </div>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          Automatically step down least-noticeable details when sustained FPS drops
                          below target, and restore full detail when headroom returns
                        </p>
                      </div>
                      <button
                        type="button"
                        data-testid="settings-capytorio-lod-dynamic-fps"
                        aria-pressed={lodCfg.dynamicFpsScaling}
                        onClick={() =>
                          applyLod({ dynamicFpsScaling: !lodCfg.dynamicFpsScaling })
                        }
                        className={`min-h-9 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer shrink-0 border whitespace-nowrap transition-colors ${
                          lodCfg.dynamicFpsScaling
                            ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/45'
                            : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
                        }`}
                      >
                        {lodCfg.dynamicFpsScaling ? 'ON' : 'OFF'}
                      </button>
                    </div>

                    {lodCfg.dynamicFpsScaling && (
                      <div className="p-3.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-xs font-semibold text-zinc-100">
                            Dynamic Target FPS
                          </div>
                          <span className="text-[10px] font-mono text-zinc-400">
                            Display: ~{detectedHz} Hz
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {fpsOptions.map((opt) => {
                            const active = lodCfg.targetFps === opt.value;
                            return (
                              <button
                                key={String(opt.value)}
                                type="button"
                                data-testid={`settings-capytorio-lod-fps-${opt.value}`}
                                onClick={() => applyLod({ targetFps: opt.value })}
                                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-semibold border transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-amber-500/20 text-amber-200 border-amber-400/45'
                                    : 'bg-zinc-900 text-zinc-300 border-white/10 hover:text-zinc-100'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {isAdvancedMode && (
                      <div className="p-3.5 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-xs font-semibold text-zinc-100">
                            Advanced Per-Category Max LOD Height
                          </div>
                          <span className="text-[10px] font-mono text-zinc-400">
                            Auto = Sub-Pixel
                          </span>
                        </div>
                        {categorySliders.map((cat) => {
                          const currentVal = lodCfg[cat.key];
                          const isAuto = currentVal === null;
                          return (
                            <div key={cat.key} className="space-y-1">
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="text-zinc-200 font-medium">{cat.label}</span>
                                <div className="flex items-center gap-1.5">
                                  <span className="font-mono text-amber-200">
                                    {isAuto ? 'Auto' : `${currentVal} m`}
                                  </span>
                                  {!isAuto && (
                                    <button
                                      type="button"
                                      onClick={() => applyLod({ [cat.key]: null })}
                                      className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-[10px] text-zinc-300 border border-white/10 cursor-pointer"
                                    >
                                      Auto
                                    </button>
                                  )}
                                </div>
                              </div>
                              <input
                                type="range"
                                data-testid={cat.testId}
                                min={cat.min}
                                max={cat.max}
                                step={cat.step}
                                value={currentVal ?? cat.max}
                                onChange={(e) =>
                                  applyLod({
                                    preset: 'custom',
                                    [cat.key]: Number(e.target.value),
                                  })
                                }
                                className="w-full accent-amber-400 cursor-pointer"
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}
          {activeTab === 'theme' && (
            <div className="space-y-4">
              <div className="rounded-xl bg-zinc-950/60 border border-white/10 divide-y divide-white/10 overflow-hidden">
                <div className="p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-zinc-100">
                        Visual Theme Pack
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        Switch live with zero reload between Living Bio-World (mycelium mushrooms,
                        dog workbenches &amp; molten-mould smelters, frog inserters, giant snail
                        chests, sausage-dog belts) and the Classic Mechanical Factorio pack
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        data-testid="settings-capytorio-theme-bio"
                        onClick={() => onUpdateGameSettings({ capytorioVisualTheme: 'bio' })}
                        className={`min-h-8 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer border transition-colors ${
                          gameSettings.capytorioVisualTheme !== 'classic'
                            ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/45'
                            : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
                        }`}
                      >
                        Living Bio-World
                      </button>
                      <button
                        type="button"
                        data-testid="settings-capytorio-theme-classic"
                        onClick={() => onUpdateGameSettings({ capytorioVisualTheme: 'classic' })}
                        className={`min-h-8 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer border transition-colors ${
                          gameSettings.capytorioVisualTheme === 'classic'
                            ? 'bg-amber-500/20 text-amber-200 border-amber-400/45'
                            : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
                        }`}
                      >
                        Classic Mechanical
                      </button>
                    </div>
                  </div>
                </div>

                <div className="p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-100">
                      Bio Gameplay Rules (Independent Toggles)
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        data-testid="settings-capytorio-bio-preset-relaxed"
                        onClick={() =>
                          onUpdateGameSettings({
                            capytorioVisualTheme: 'bio',
                            capytorioBioHoneyFuel: true,
                            capytorioBioDogWorkShifts: false,
                            capytorioBioDogLeashMining: true,
                            capytorioBioRippleOrePhysics: true,
                            capytorioBioDeepDigQuality: true,
                            capytorioBioBeeConstruction: true,
                          })
                        }
                        className="px-2 py-1 rounded-md text-[10px] font-semibold bg-sky-500/15 text-sky-200 border border-sky-400/35 hover:bg-sky-500/25 cursor-pointer"
                      >
                        Relaxed Bio
                      </button>
                      <button
                        type="button"
                        data-testid="settings-capytorio-bio-preset-full"
                        onClick={() =>
                          onUpdateGameSettings({
                            capytorioVisualTheme: 'bio',
                            capytorioBioHoneyFuel: true,
                            capytorioBioDogWorkShifts: true,
                            capytorioBioDogLeashMining: true,
                            capytorioBioRippleOrePhysics: true,
                            capytorioBioDeepDigQuality: true,
                            capytorioBioBeeConstruction: true,
                          })
                        }
                        className="px-2 py-1 rounded-md text-[10px] font-semibold bg-emerald-500/15 text-emerald-200 border border-emerald-400/35 hover:bg-emerald-500/25 cursor-pointer"
                      >
                        Full Living Bio
                      </button>
                      <button
                        type="button"
                        data-testid="settings-capytorio-bio-preset-classic"
                        onClick={() =>
                          onUpdateGameSettings({
                            capytorioVisualTheme: 'classic',
                            capytorioBioHoneyFuel: false,
                            capytorioBioDogWorkShifts: false,
                            capytorioBioDogLeashMining: false,
                            capytorioBioRippleOrePhysics: false,
                            capytorioBioDeepDigQuality: false,
                            capytorioBioBeeConstruction: false,
                          })
                        }
                        className="px-2 py-1 rounded-md text-[10px] font-semibold bg-zinc-800 text-zinc-300 border border-white/15 hover:bg-zinc-700 cursor-pointer"
                      >
                        Classic Rules
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2 pt-1">
                    {(
                      [
                        {
                          key: 'capytorioBioDogWorkShifts',
                          testId: 'settings-capytorio-bio-dog-shifts',
                          label: 'Dog Work Shifts, Feeding & Breaks',
                          desc: 'Require putting dogs to work, feeding fruit/treats, and kennel rest breaks. Turn OFF to auto-staff working dogs in every building while testing factories.',
                        },
                        {
                          key: 'capytorioBioHoneyFuel',
                          testId: 'settings-capytorio-bio-honey',
                          label: 'Beeport Honey Fuel & Flower Pollination',
                          desc: 'Bees forage blooming trees for nectar -> honey and pollinate trees to drop ripe fruit',
                        },
                        {
                          key: 'capytorioBioDogLeashMining',
                          testId: 'settings-capytorio-bio-dog-leash',
                          label: 'Leashable Sausage-Dog Miners',
                          desc: 'Tether wild & rested Sausage Dogs to Quality Miner hitch posts to stretch out and munch ore',
                        },
                        {
                          key: 'capytorioBioRippleOrePhysics',
                          testId: 'settings-capytorio-bio-ripple-ore',
                          label: 'Physical Ripple Ore Drops',
                          desc: 'Ore rides dorsal ripples on the dog back; sharp bends shake chunks loose to bounce & get re-eaten',
                        },
                        {
                          key: 'capytorioBioDeepDigQuality',
                          testId: 'settings-capytorio-bio-deep-dig',
                          label: 'Deep-Dig Quality Ore',
                          desc: 'Deeper quarry excavation by Sausage-Dog Miners naturally uncovers up to Legendary ore',
                        },
                        {
                          key: 'capytorioBioBeeConstruction',
                          testId: 'settings-capytorio-bio-bee-build',
                          label: 'Physical Bee Building Assembly',
                          desc: 'All placed buildings spawn ghosts assembled piece-by-piece by Worker & Queen Bees',
                        },
                      ] as const
                    ).map((toggle) => {
                      const enabled =
                        toggle.key === 'capytorioBioDogWorkShifts'
                          ? Boolean(gameSettings.capytorioBioDogWorkShifts)
                          : gameSettings[toggle.key] !== false;
                      return (
                        <div
                          key={toggle.key}
                          className="flex items-center justify-between gap-3 rounded-lg bg-zinc-900/50 border border-white/5 px-2.5 py-2"
                        >
                          <div className="min-w-0">
                            <div className="text-[11px] font-semibold text-zinc-100">
                              {toggle.label}
                            </div>
                            <p className="text-[10px] text-zinc-400 mt-0.5">{toggle.desc}</p>
                          </div>
                          <button
                            type="button"
                            data-testid={toggle.testId}
                            onClick={() => onUpdateGameSettings({ [toggle.key]: !enabled })}
                            className={`min-h-8 px-3 py-1 rounded-lg text-[11px] font-semibold cursor-pointer shrink-0 border whitespace-nowrap transition-colors ${
                              enabled
                                ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/45'
                                : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-zinc-200'
                            }`}
                          >
                            {enabled ? 'ON' : 'OFF'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
          {activeTab === 'graphics' && renderGraphicsTab()}
          {activeTab === 'world' && renderWorldTab()}
          {activeTab === 'audio' && renderAudioTab()}
          {activeTab === 'saves' && renderSavesTab()}
        </div>

        {isConfirmDeleteSaveOpen && (
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-delete-save-title"
            aria-describedby="confirm-delete-save-desc"
            data-testid="confirm-delete-save-dialog"
            className="absolute inset-0 z-20 flex items-center justify-center p-4 bg-zinc-950/85 backdrop-blur-sm"
            onClick={() => {
              AudioService.playUiClick('tap');
              setIsConfirmDeleteSaveOpen(false);
            }}
          >
            <div
              ref={confirmDialogRef}
              className="w-full max-w-sm rounded-xl bg-zinc-900 border border-rose-500/35 shadow-2xl p-4 sm:p-5 space-y-3.5 text-zinc-100"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4.5 h-4.5 text-rose-400" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h3
                    id="confirm-delete-save-title"
                    className="text-sm font-semibold text-zinc-100"
                  >
                    Delete all save data?
                  </h3>
                  <p
                    id="confirm-delete-save-desc"
                    className="text-xs text-zinc-300 mt-1 leading-relaxed"
                  >
                    This permanently clears your local progress, unlocks, Forest sanctuary buildings, and Capytorio factory on this device. Export a backup first if you want to keep a copy.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  ref={cancelDeleteBtnRef}
                  type="button"
                  data-testid="cancel-delete-save-btn"
                  onClick={() => {
                    AudioService.playUiClick('tap');
                    setIsConfirmDeleteSaveOpen(false);
                  }}
                  className="min-h-11 px-3.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium border border-white/10 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="confirm-delete-save-btn"
                  onClick={() => {
                    setIsConfirmDeleteSaveOpen(false);
                    onResetProgress();
                  }}
                  className="min-h-11 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/70"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Delete all save data</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
