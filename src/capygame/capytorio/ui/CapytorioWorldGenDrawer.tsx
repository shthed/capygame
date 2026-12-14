import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Globe,
  Maximize2,
  RefreshCw,
  Rocket,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import {
  CAPYTORIO_MAP_PRESETS,
  FACTORIO_RESOURCE_IDS,
  areCapytorioMapGenConfigsEqual,
  cloneCapytorioMapGenConfig,
  createCapytorioMapPreset,
  decodeFactorioMapExchangeString,
  encodeFactorioMapExchangeString,
  generateRandomCapytorioSeed,
  sanitizeCapytorioMapGenConfig,
  sanitizeSeed,
  type ApplyCapytorioMapGenOptions,
  type CapytorioMapGenConfig,
  type CapytorioMapPresetId,
  type CapytorioMapType,
  type FactorioAutoplaceControl,
  type FactorioResourceId,
} from '../core/CapytorioMapExchangeCodec';
import {
  CAPYTORIO_PLANET_IDS,
  CAPYTORIO_SPACE_PLANET_SPECS,
  type CapytorioPlanetId,
} from '../../engine/OrbitalFlightPhysics';
import {
  getLoadedCapytorioRuntime,
  loadCapytorioRuntime,
} from '../CapytorioModuleLoader';
import {
  CAPYTORIO_BTN_ACTIVE,
  CAPYTORIO_BTN_IDLE,
  CAPYTORIO_HEADER_BAR,
  CAPYTORIO_PANEL_FRAME,
  CAPYTORIO_WELL,
} from './CapytorioTooltip';
import {
  createWorldGenActiveSyncState,
  createWorldGenSliderDebouncer,
  recordWorldGenSelfApply,
  reconcileWorldGenActiveProp,
  type WorldGenSliderDebouncer,
} from './CapytorioWorldGenSync';
import { CapytorioWorldGenPreviewModal } from './CapytorioWorldGenPreviewModal';

type WorldGenSubTab = 'planets' | 'terrain' | 'resources';

interface ResourceDisplayMeta {
  label: string;
  swatch: string;
  tag: string;
}

const RESOURCE_DISPLAY: Readonly<Record<FactorioResourceId, ResourceDisplayMeta>> = {
  iron_ore: { label: 'Iron Ore', swatch: '#7fa8c9', tag: 'Solid' },
  copper_ore: { label: 'Copper Ore', swatch: '#d97a48', tag: 'Solid' },
  coal: { label: 'Coal', swatch: '#3d424b', tag: 'Fuel' },
  stone: { label: 'Stone', swatch: '#b9ad8a', tag: 'Solid' },
  crude_oil: { label: 'Crude Oil', swatch: '#7a2fa6', tag: 'Fluid' },
  uranium_ore: { label: 'Uranium Ore', swatch: '#59db44', tag: 'Nuclear' },
};

function formatPct(mult: number, allowOff = false): string {
  if (allowOff && mult <= 0.001) return 'Off';
  return `${Math.round(mult * 100)}%`;
}

function formatBias(val: number): string {
  const pct = Math.round(val * 100);
  if (pct === 0) return '0%';
  return `${pct > 0 ? '+' : ''}${pct}%`;
}

const configsEqual = areCapytorioMapGenConfigsEqual;

export interface CapytorioWorldGenDrawerProps {
  activeConfig: CapytorioMapGenConfig;
  activePlanetId?: CapytorioPlanetId;
  machineCount: number;
  isTopBarVisible: boolean;
  onApplyMapGen: (
    config: CapytorioMapGenConfig,
    resetFactory: boolean,
    options?: ApplyCapytorioMapGenOptions
  ) => void;
  onFlyToPlanet?: (planetId: CapytorioPlanetId, autoLand?: boolean) => void;
  onDownloadSaveBackup: () => void;
  onClose: () => void;
  showToast: (msg: string) => void;
}

type TerrainSliderField =
  | 'waterScale'
  | 'waterCoverage'
  | 'startingArea'
  | 'moistureScale'
  | 'moistureBias'
  | 'auxScale'
  | 'auxBias'
  | 'treesFrequency'
  | 'treesSize'
  | 'sausageDogKennelFrequency';

export const CapytorioWorldGenDrawer: React.FC<CapytorioWorldGenDrawerProps> = ({
  activeConfig,
  activePlanetId = 'capys_world',
  machineCount,
  isTopBarVisible,
  onApplyMapGen,
  onFlyToPlanet,
  onDownloadSaveBackup,
  onClose,
  showToast,
}) => {
  const [subTab, setSubTab] = useState<WorldGenSubTab>('planets');
  const [previewPlanetId, setPreviewPlanetId] = useState<CapytorioPlanetId>(activePlanetId);
  const planetPreviewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const exchangeDialogRef = useRef<HTMLDialogElement | null>(null);
  const exchangePointerDownOutsideRef = useRef(false);
  const [exchangeModalOpen, setExchangeModalOpen] = useState(false);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [draft, setDraft] = useState<CapytorioMapGenConfig>(() =>
    cloneCapytorioMapGenConfig(activeConfig)
  );
  const [seedInput, setSeedInput] = useState<string>(() => String(activeConfig.seed));
  const [exchangeInput, setExchangeInput] = useState<string>('');
  const [exchangeFeedback, setExchangeFeedback] = useState<{
    tone: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [backupDownloaded, setBackupDownloaded] = useState(false);

  const hasBuiltFactory = machineCount > 0;
  const isDirty = !configsEqual(draft, activeConfig);

  const activeSyncRef = useRef(createWorldGenActiveSyncState(activeConfig));
  const draftRef = useRef<CapytorioMapGenConfig>(draft);
  const hasBuiltFactoryRef = useRef<boolean>(hasBuiltFactory);
  hasBuiltFactoryRef.current = hasBuiltFactory;
  const onApplyMapGenRef = useRef(onApplyMapGen);
  onApplyMapGenRef.current = onApplyMapGen;
  const windowReleaseCleanupRef = useRef<(() => void) | null>(null);

  const detachWindowReleaseListeners = useCallback(() => {
    windowReleaseCleanupRef.current?.();
    windowReleaseCleanupRef.current = null;
  }, []);

  const sliderDebouncerRef = useRef<WorldGenSliderDebouncer | null>(null);
  if (!sliderDebouncerRef.current) {
    sliderDebouncerRef.current = createWorldGenSliderDebouncer({
      onApply: (cfg, options) => {
        detachWindowReleaseListeners();
        if (hasBuiltFactoryRef.current) return;
        if (
          activeSyncRef.current.inFlightSelfApplies.length === 0 &&
          configsEqual(cfg, activeSyncRef.current.lastSyncedActive)
        ) {
          return;
        }
        recordWorldGenSelfApply(activeSyncRef.current, cfg);
        onApplyMapGenRef.current(cfg, true, options);
      },
    });
  }

  const flushPendingSliderApply = useCallback(() => {
    detachWindowReleaseListeners();
    sliderDebouncerRef.current?.flush();
  }, [detachWindowReleaseListeners]);

  const cancelPendingSliderApply = useCallback(() => {
    detachWindowReleaseListeners();
    sliderDebouncerRef.current?.cancel();
  }, [detachWindowReleaseListeners]);

  const attachWindowReleaseListeners = useCallback(() => {
    if (windowReleaseCleanupRef.current !== null || typeof window === 'undefined') return;
    const handleRelease = () => {
      flushPendingSliderApply();
    };
    window.addEventListener('pointerup', handleRelease, true);
    window.addEventListener('pointercancel', handleRelease, true);
    window.addEventListener('touchend', handleRelease, true);
    windowReleaseCleanupRef.current = () => {
      window.removeEventListener('pointerup', handleRelease, true);
      window.removeEventListener('pointercancel', handleRelease, true);
      window.removeEventListener('touchend', handleRelease, true);
    };
  }, [flushPendingSliderApply]);

  const scheduleSliderApply = useCallback(
    (clean: CapytorioMapGenConfig) => {
      sliderDebouncerRef.current?.schedule(clean);
      attachWindowReleaseListeners();
    },
    [attachWindowReleaseListeners]
  );

  // Only re-sync draft when activeConfig genuinely changes by value (not on telemetry object-ref ticks)
  useEffect(() => {
    const syncResult = reconcileWorldGenActiveProp(activeSyncRef.current, activeConfig);
    if (!syncResult.shouldSyncDraft) return;
    cancelPendingSliderApply();
    draftRef.current = syncResult.syncedConfig;
    setDraft(syncResult.syncedConfig);
    setSeedInput(String(syncResult.syncedConfig.seed));
    setConfirmResetOpen(false);
  }, [activeConfig, cancelPendingSliderApply]);

  // Cancel any pending live-preview timer immediately if buildings are placed
  useEffect(() => {
    if (hasBuiltFactory) {
      cancelPendingSliderApply();
    }
  }, [hasBuiltFactory, cancelPendingSliderApply]);

  // Sync native <dialog> top-layer modal open/close state with React state
  useEffect(() => {
    const dlg = exchangeDialogRef.current;
    if (!dlg) return;
    if (exchangeModalOpen) {
      if (!dlg.open) {
        if (typeof dlg.showModal === 'function') {
          dlg.showModal();
        } else {
          dlg.setAttribute('open', '');
        }
      }
    } else if (dlg.open) {
      if (typeof dlg.close === 'function') {
        dlg.close();
      } else {
        dlg.removeAttribute('open');
      }
    }
  }, [exchangeModalOpen]);

  // Guarantee zero leaked timers or window release listeners on unmount
  useEffect(() => {
    return () => {
      cancelPendingSliderApply();
    };
  }, [cancelPendingSliderApply]);

  const applyDiscreteMapGen = (clean: CapytorioMapGenConfig) => {
    recordWorldGenSelfApply(activeSyncRef.current, clean);
    onApplyMapGenRef.current(clean, true);
  };

  const commitOrStage = (next: CapytorioMapGenConfig, forceInstantWhenEmpty = true) => {
    cancelPendingSliderApply();
    const clean = sanitizeCapytorioMapGenConfig(next);
    draftRef.current = clean;
    setDraft(clean);
    setSeedInput(String(clean.seed));
    setConfirmResetOpen(false);
    if (!hasBuiltFactoryRef.current && forceInstantWhenEmpty) {
      applyDiscreteMapGen(clean);
    }
  };

  const handleSelectPreset = (presetId: CapytorioMapPresetId) => {
    const next = createCapytorioMapPreset(presetId, draftRef.current.seed);
    setExchangeFeedback(null);
    commitOrStage(next, true);
  };

  const handleRandomizeSeed = () => {
    const nextSeed = generateRandomCapytorioSeed();
    const next = cloneCapytorioMapGenConfig(draftRef.current);
    next.seed = nextSeed;
    setExchangeFeedback(null);
    commitOrStage(next, true);
  };

  const handleSeedCommit = () => {
    const nextSeed = sanitizeSeed(seedInput, draftRef.current.seed);
    setSeedInput(String(nextSeed));
    if (nextSeed === draftRef.current.seed) return;
    const next = cloneCapytorioMapGenConfig(draftRef.current);
    next.seed = nextSeed;
    commitOrStage(next, true);
  };

  const handleImportExchangeString = async () => {
    setIsBusy(true);
    setExchangeFeedback(null);
    try {
      const res = await decodeFactorioMapExchangeString(exchangeInput);
      if (!res.ok || !res.config) {
        setExchangeFeedback({
          tone: 'err',
          text: res.error ?? 'Could not decode map exchange string.',
        });
        return;
      }
      const label = res.sourceVersion ?? 'Factorio Map';
      commitOrStage(res.config, true);
      setExchangeFeedback({
        tone: 'ok',
        text: hasBuiltFactory
          ? `Decoded ${label} (Seed ${res.config.seed}). Confirm in World Generator to start new world.`
          : `Loaded ${label} (Seed ${res.config.seed}) live in 3D.`,
      });
    } finally {
      setIsBusy(false);
    }
  };

  const handleCopyExchangeString = async () => {
    setIsBusy(true);
    setExchangeFeedback(null);
    try {
      const encoded = await encodeFactorioMapExchangeString(draftRef.current);
      setExchangeInput(encoded);
      let copied = false;
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(encoded);
          copied = true;
        }
      } catch {
        copied = false;
      }
      setExchangeFeedback({
        tone: 'ok',
        text: copied
          ? 'Factorio 2.0 map exchange string copied to clipboard.'
          : 'Generated Factorio 2.0 map exchange string in the box above.',
      });
      showToast(copied ? 'Copied Map Exchange String' : 'Generated Map Exchange String');
    } catch {
      setExchangeFeedback({
        tone: 'err',
        text: 'Unable to encode map exchange string in this browser.',
      });
    } finally {
      setIsBusy(false);
    }
  };

  const handleSelectMapType = (mode: CapytorioMapType) => {
    const next = cloneCapytorioMapGenConfig(draftRef.current);
    next.mapType = mode;
    next.preset = 'custom';
    commitOrStage(next, true);
  };

  const handleTogglePeacefulSausageDogs = () => {
    const next = cloneCapytorioMapGenConfig(draftRef.current);
    next.peacefulSausageDogs = !next.peacefulSausageDogs;
    next.preset = 'custom';
    commitOrStage(next, true);
  };

  const updateTerrainSliderField = (key: TerrainSliderField, value: number) => {
    const next = cloneCapytorioMapGenConfig(draftRef.current);
    next[key] = value;
    next.preset = 'custom';
    const clean = sanitizeCapytorioMapGenConfig(next);
    draftRef.current = clean;
    setDraft(clean);
    setConfirmResetOpen(false);
    if (!hasBuiltFactoryRef.current) {
      scheduleSliderApply(clean);
    }
  };

  const updateResourceField = (
    resId: FactorioResourceId,
    field: keyof FactorioAutoplaceControl,
    value: number
  ) => {
    const next = cloneCapytorioMapGenConfig(draftRef.current);
    next.resources[resId] = {
      ...next.resources[resId],
      [field]: value,
    };
    next.preset = 'custom';
    const clean = sanitizeCapytorioMapGenConfig(next);
    draftRef.current = clean;
    setDraft(clean);
    setConfirmResetOpen(false);
    if (!hasBuiltFactoryRef.current) {
      scheduleSliderApply(clean);
    }
  };

  const handleResetDefaults = () => {
    const next = createCapytorioMapPreset('default', draftRef.current.seed);
    setExchangeFeedback(null);
    commitOrStage(next, true);
  };

  const handleApplyDraftClicked = () => {
    cancelPendingSliderApply();
    const clean = sanitizeCapytorioMapGenConfig(draftRef.current);
    if (!hasBuiltFactoryRef.current) {
      applyDiscreteMapGen(clean);
      return;
    }
    setBackupDownloaded(false);
    setConfirmResetOpen(true);
  };

  const handleConfirmGenerate = () => {
    cancelPendingSliderApply();
    setConfirmResetOpen(false);
    applyDiscreteMapGen(sanitizeCapytorioMapGenConfig(draftRef.current));
  };

  const handleCloseDrawer = () => {
    cancelPendingSliderApply();
    setExchangeModalOpen(false);
    setPreviewModalOpen(false);
    onClose();
  };

  const isPointOutsideDialog = (dlg: HTMLDialogElement, x: number, y: number): boolean => {
    const r = dlg.getBoundingClientRect();
    return x < r.left || x > r.right || y < r.top || y > r.bottom;
  };

  const handleExchangeDialogPointerDown = (e: React.PointerEvent<HTMLDialogElement>) => {
    e.stopPropagation();
    if (typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype) {
      return;
    }
    exchangePointerDownOutsideRef.current =
      e.target === e.currentTarget && isPointOutsideDialog(e.currentTarget, e.clientX, e.clientY);
  };

  const handleExchangeDialogPointerUp = (e: React.PointerEvent<HTMLDialogElement>) => {
    e.stopPropagation();
    if (typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype) {
      return;
    }
    const startedOutside = exchangePointerDownOutsideRef.current;
    exchangePointerDownOutsideRef.current = false;
    if (
      startedOutside &&
      e.target === e.currentTarget &&
      isPointOutsideDialog(e.currentTarget, e.clientX, e.clientY)
    ) {
      setExchangeModalOpen(false);
    }
  };

  useEffect(() => {
    if (subTab !== 'planets') return;
    let cancelled = false;
    const renderPreview = async () => {
      const rt = getLoadedCapytorioRuntime() ?? (await loadCapytorioRuntime());
      if (cancelled || !planetPreviewCanvasRef.current) return;
      const preview = await rt.renderCapytorioPlanetPreviewRgbaAsync(previewPlanetId, draft, 4, 4);
      if (cancelled) return;
      const canvas = planetPreviewCanvasRef.current;
      if (!canvas) return;
      if (canvas.width !== preview.size || canvas.height !== preview.size) {
        canvas.width = preview.size;
        canvas.height = preview.size;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const imgData = ctx.createImageData(preview.size, preview.size);
      imgData.data.set(preview.rgba);
      ctx.putImageData(imgData, 0, 0);
    };
    void renderPreview();
    return () => {
      cancelled = true;
    };
  }, [subTab, previewPlanetId, draft]);

  const activePresetMeta = CAPYTORIO_MAP_PRESETS.find((p) => p.id === draft.preset);
  const previewPlanetSpec = CAPYTORIO_SPACE_PLANET_SPECS[previewPlanetId];

  return (
    <aside
      data-testid="capytorio-drawer-worldgen"
      role="dialog"
      aria-label="Capytorio World Generator"
      onClick={(e) => e.stopPropagation()}
      className={`fixed z-20 pointer-events-auto flex flex-col overflow-hidden text-[#e6e8ec] ${CAPYTORIO_PANEL_FRAME} left-[calc(0.5rem+var(--sal))] right-[calc(0.5rem+var(--sar))] bottom-[calc(126px+var(--sab))] max-h-[54vh] sm:left-auto sm:right-[calc(0.5rem+var(--sar))] ${
        isTopBarVisible
          ? 'sm:top-[calc(48px+var(--sat))]'
          : 'sm:top-[calc(44px+var(--sat))]'
      } sm:bottom-[calc(84px+var(--sab))] sm:max-h-none sm:w-[364px]`}
    >
      {/* Header */}
      <div className={CAPYTORIO_HEADER_BAR}>
        <div className="flex items-center gap-1.5 min-w-0">
          <Globe className="w-3.5 h-3.5 text-[#f4b054] shrink-0" />
          <span className="text-[11px] font-bold tracking-wider uppercase text-[#f4b054] truncate">
            World Generator
          </span>
          <span className="text-[10px] font-mono tabular-nums text-[#9aa0ac] truncate">
            #{draft.seed}
          </span>
        </div>
        <button
          type="button"
          data-testid="capytorio-worldgen-close-btn"
          onClick={handleCloseDrawer}
          aria-label="Close World Generator"
          className={`w-6 h-6 rounded-[2px] flex items-center justify-center cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Mode Banner + Sub-Tabs */}
      <div className="px-2 pt-2 pb-1.5 bg-[#1b1e24] border-b border-[#343844] space-y-1.5 shrink-0">
        <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
          <span className={hasBuiltFactory ? 'text-[#f4b054]' : 'text-[#7ce680]'}>
            {hasBuiltFactory
              ? `${machineCount} building${machineCount === 1 ? '' : 's'} placed · Confirm before reset`
              : 'Live 3D terrain · Changes apply instantly'}
          </span>
          <button
            type="button"
            onClick={handleResetDefaults}
            title="Reset terrain and resources to Default preset (keeps current seed)"
            className={`h-5 px-1.5 rounded-[2px] text-[9.5px] font-mono flex items-center gap-1 cursor-pointer shrink-0 ${CAPYTORIO_BTN_IDLE}`}
          >
            <RotateCcw className="w-2.5 h-2.5" />
            <span>Defaults</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1">
          {(
            [
              { id: 'planets', label: 'Worlds & Seed' },
              { id: 'terrain', label: 'Terrain' },
              { id: 'resources', label: 'Ores (6)' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              data-testid={`capytorio-worldgen-tab-${tab.id}`}
              onClick={() => setSubTab(tab.id)}
              className={`h-6 px-1 rounded-[2px] text-[10px] font-mono font-semibold cursor-pointer truncate ${
                subTab === tab.id ? CAPYTORIO_BTN_ACTIVE : CAPYTORIO_BTN_IDLE
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable Body */}
      <div
        onWheel={(e) => e.stopPropagation()}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-2.5 space-y-2.5"
      >
        {subTab === 'planets' && (
          <>
            {/* Preset + Map Seed on one compact row at top so rolling seeds/presets updates the terrain preview right below */}
            <div className={`${CAPYTORIO_WELL} p-2 space-y-1.5`}>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="capytorio-world-seed-input"
                  className="text-[10px] font-mono uppercase text-[#9aa0ac]"
                >
                  Preset &amp; Seed
                </label>
                <button
                  type="button"
                  data-testid="capytorio-worldgen-open-exchange-modal-btn"
                  onClick={() => {
                    setExchangeFeedback(null);
                    setExchangeModalOpen(true);
                  }}
                  title="Import or export a Factorio Map Exchange String"
                  className={`h-5 px-1.5 rounded-[2px] text-[9.5px] font-mono flex items-center gap-1 cursor-pointer shrink-0 ${CAPYTORIO_BTN_IDLE}`}
                >
                  <Upload className="w-2.5 h-2.5" />
                  <span>Map String...</span>
                </button>
              </div>
              <div
                data-testid="capytorio-worldgen-seed-preset-row"
                className="flex items-center gap-1"
              >
                <select
                  id="capytorio-worldgen-preset-select"
                  data-testid="capytorio-worldgen-preset-select"
                  aria-label="World Preset"
                  title={
                    activePresetMeta
                      ? `${activePresetMeta.label}: ${activePresetMeta.description}`
                      : 'Custom Factorio map generator settings.'
                  }
                  value={draft.preset}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val !== 'custom') {
                      handleSelectPreset(val as CapytorioMapPresetId);
                    }
                  }}
                  className="w-[98px] sm:w-[114px] shrink-0 h-7 px-1.5 rounded-[2px] bg-[#0e1013] border border-[#4a4f5b] focus:border-[#f4b054] focus:outline-none text-[10px] font-mono text-[#e6e8ec] cursor-pointer"
                >
                  {CAPYTORIO_MAP_PRESETS.map((preset) => (
                    <option
                      key={preset.id}
                      value={preset.id}
                      className="bg-[#15181e] text-[#e6e8ec]"
                    >
                      {preset.label}
                    </option>
                  ))}
                  {draft.preset === 'custom' && (
                    <option value="custom" className="bg-[#15181e] text-[#f4b054]">
                      Custom
                    </option>
                  )}
                </select>
                <input
                  id="capytorio-world-seed-input"
                  data-testid="capytorio-worldgen-seed-input"
                  aria-label="Map Seed (uint32)"
                  type="text"
                  inputMode="numeric"
                  value={seedInput}
                  onChange={(e) => setSeedInput(e.target.value.replace(/[^\d]/g, '').slice(0, 10))}
                  onBlur={handleSeedCommit}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSeedCommit();
                    }
                  }}
                  className="flex-1 min-w-[74px] h-7 px-1.5 rounded-[2px] bg-[#0e1013] border border-[#4a4f5b] focus:border-[#f4b054] focus:outline-none text-[11px] font-mono tabular-nums text-[#e6e8ec]"
                />
                <button
                  type="button"
                  data-testid="capytorio-worldgen-apply-seed-btn"
                  onClick={handleSeedCommit}
                  className={`h-7 px-1.5 rounded-[2px] text-[10px] font-mono cursor-pointer shrink-0 ${CAPYTORIO_BTN_IDLE}`}
                >
                  Set
                </button>
                <button
                  type="button"
                  data-testid="capytorio-worldgen-randomize-btn"
                  onClick={handleRandomizeSeed}
                  title="Generate a fresh random seed"
                  className={`h-7 px-1.5 rounded-[2px] text-[10px] font-mono flex items-center gap-1 cursor-pointer shrink-0 ${CAPYTORIO_BTN_IDLE}`}
                >
                  <RefreshCw className="w-3 h-3 shrink-0" />
                  <span>Random</span>
                </button>
              </div>
              <p className="text-[9.5px] leading-snug text-[#8e95a3] truncate">
                {activePresetMeta
                  ? activePresetMeta.description
                  : 'Custom Factorio map generator settings.'}
              </p>
            </div>

            {/* Worlds Selector + Live Tappable Terrain Preview */}
            <div className={`${CAPYTORIO_WELL} p-2 space-y-2`}>
              <div className="flex items-center justify-between text-[10px] font-mono uppercase text-[#9aa0ac]">
                <span>Space Age Planet MapGen</span>
                <span style={{ color: previewPlanetSpec.colorCss }} className="font-semibold">
                  {previewPlanetSpec.name}
                </span>
              </div>

              <div className="grid grid-cols-5 gap-1">
                {CAPYTORIO_PLANET_IDS.map((pid) => {
                  const spec = CAPYTORIO_SPACE_PLANET_SPECS[pid];
                  return (
                    <button
                      key={pid}
                      type="button"
                      data-testid={`worldgen-planet-btn-${pid}`}
                      onClick={() => setPreviewPlanetId(pid)}
                      className={`h-7 px-1 rounded-[2px] text-[9.5px] font-mono font-semibold flex items-center justify-center gap-1 cursor-pointer truncate ${
                        previewPlanetId === pid ? CAPYTORIO_BTN_ACTIVE : CAPYTORIO_BTN_IDLE
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        style={{ backgroundColor: spec.colorCss }}
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                      />
                      <span className="truncate">{spec.shortLabel}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                data-testid="worldgen-planet-preview-expand-btn"
                onClick={() => setPreviewModalOpen(true)}
                title="Tap to open large interactive pan & zoom terrain preview"
                aria-label={`Open large pan and zoom terrain preview for ${previewPlanetSpec.name}`}
                className="group relative block rounded-[2px] overflow-hidden border border-[#3e4350] hover:border-[#f4b054] focus-visible:outline-2 focus-visible:outline-[#f4b054] bg-[#0d0f13] aspect-square w-full max-w-[188px] sm:max-w-[210px] mx-auto cursor-zoom-in transition-colors"
              >
                <canvas
                  ref={planetPreviewCanvasRef}
                  data-testid="worldgen-planet-preview-canvas"
                  width={128}
                  height={128}
                  className="w-full h-full block [image-rendering:pixelated]"
                />
                <span
                  aria-hidden="true"
                  className="absolute top-1 right-1 px-1.5 py-0.5 rounded bg-black/75 group-hover:bg-[#f4b054] text-[9px] font-mono text-zinc-200 group-hover:text-[#151618] flex items-center gap-1 transition-colors"
                >
                  <Maximize2 className="w-2.5 h-2.5 shrink-0" />
                  <span>Zoom</span>
                </span>
                <div className="absolute bottom-1 left-1 right-1 px-1.5 py-0.5 rounded bg-black/75 text-[9.5px] font-mono text-zinc-200 flex items-center justify-between gap-1">
                  <span className="truncate">{previewPlanetSpec.name}</span>
                  <span className="text-zinc-400 shrink-0">
                    {previewPlanetSpec.semiMajorAu.toFixed(2)} AU · #{draft.seed}
                  </span>
                </div>
              </button>

              <p className="text-[10px] leading-snug text-[#b7bcc8]">
                {previewPlanetSpec.subtitle}
              </p>

              <div className="grid grid-cols-3 gap-1 text-[9.5px] font-mono text-center">
                <div className="bg-[#111318] border border-[#2c303a] rounded-[2px] py-1">
                  <div className="text-[#8e95a3]">Gravity</div>
                  <div className="text-[#e6e8ec] font-semibold">
                    {previewPlanetSpec.gravityMps2} m/s²
                  </div>
                </div>
                <div className="bg-[#111318] border border-[#2c303a] rounded-[2px] py-1">
                  <div className="text-[#8e95a3]">Pressure</div>
                  <div className="text-[#e6e8ec] font-semibold">
                    {previewPlanetSpec.pressureHpa} hPa
                  </div>
                </div>
                <div className="bg-[#111318] border border-[#2c303a] rounded-[2px] py-1">
                  <div className="text-[#8e95a3]">Solar</div>
                  <div className="text-[#f4b054] font-semibold">
                    {previewPlanetSpec.solarPowerPct}%
                  </div>
                </div>
              </div>

              {onFlyToPlanet && (
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    data-testid={`worldgen-orbit-planet-btn-${previewPlanetId}`}
                    onClick={() => onFlyToPlanet(previewPlanetId, false)}
                    className={`h-8 px-2 rounded-[2px] text-[10.5px] font-mono font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${CAPYTORIO_BTN_ACTIVE}`}
                  >
                    <Rocket className="w-3.5 h-3.5 shrink-0" />
                    <span>Fly &amp; Orbit</span>
                  </button>
                  <button
                    type="button"
                    data-testid={`worldgen-land-planet-btn-${previewPlanetId}`}
                    onClick={() => onFlyToPlanet(previewPlanetId, true)}
                    className={`h-8 px-2 rounded-[2px] text-[10.5px] font-mono font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                  >
                    <Globe className="w-3.5 h-3.5 shrink-0" />
                    <span>Land on {previewPlanetSpec.shortLabel}</span>
                  </button>
                </div>
              )}
            </div>
          </>
        )}

        {subTab === 'terrain' && (
          <div className={`${CAPYTORIO_WELL} p-2.5 space-y-3`}>
            {/* Map Type */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-mono text-[#9aa0ac]">
                <span>Map Type</span>
                <span className="text-[#f4b054]">
                  {draft.mapType === 'island' ? 'Island' : 'Normal'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1">
                {(['normal', 'island'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    data-testid={`capytorio-worldgen-maptype-${mode}`}
                    onClick={() => handleSelectMapType(mode)}
                    className={`h-7 rounded-[2px] text-[10px] font-mono cursor-pointer ${
                      draft.mapType === mode ? CAPYTORIO_BTN_ACTIVE : CAPYTORIO_BTN_IDLE
                    }`}
                  >
                    {mode === 'island' ? 'Island Archipelago' : 'Normal Continents'}
                  </button>
                ))}
              </div>
            </div>

            <SliderRow
              label="Water Scale"
              valueText={formatPct(draft.waterScale)}
              min={0.25}
              max={3.0}
              step={0.05}
              value={draft.waterScale}
              onChange={(v) => updateTerrainSliderField('waterScale', v)}
              onCommit={flushPendingSliderApply}
            />
            <SliderRow
              label="Water Coverage"
              valueText={formatPct(draft.waterCoverage, true)}
              min={0}
              max={3.0}
              step={0.05}
              value={draft.waterCoverage}
              onChange={(v) => updateTerrainSliderField('waterCoverage', v)}
              onCommit={flushPendingSliderApply}
            />
            <SliderRow
              label="Starting Area"
              valueText={formatPct(draft.startingArea)}
              min={0.5}
              max={3.0}
              step={0.05}
              value={draft.startingArea}
              onChange={(v) => updateTerrainSliderField('startingArea', v)}
              onCommit={flushPendingSliderApply}
            />
            <SliderRow
              label="Moisture Bias"
              valueText={formatBias(draft.moistureBias)}
              hint="Arid Desert <-> Lush Meadow"
              min={-0.5}
              max={0.5}
              step={0.02}
              value={draft.moistureBias}
              onChange={(v) => updateTerrainSliderField('moistureBias', v)}
              onCommit={flushPendingSliderApply}
            />
            <SliderRow
              label="Biome Contrast (Aux)"
              valueText={formatBias(draft.auxBias)}
              hint="Temperate <-> Red Desert"
              min={-0.5}
              max={0.5}
              step={0.02}
              value={draft.auxBias}
              onChange={(v) => updateTerrainSliderField('auxBias', v)}
              onCommit={flushPendingSliderApply}
            />
            <SliderRow
              label="Tree Coverage"
              valueText={formatPct(draft.treesSize, true)}
              min={0}
              max={3.0}
              step={0.05}
              value={draft.treesSize}
              onChange={(v) => updateTerrainSliderField('treesSize', v)}
              onCommit={flushPendingSliderApply}
            />
            <div className="pt-2 border-t border-[#2c303a] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-mono text-[#c4c9d4]">Peaceful Sausage Dogs</div>
                  <div className="text-[9px] font-mono text-[#7c8494]">
                    Dogs sleep peacefully in wild Kennels · Saved in Map Exchange String (peaceful_mode)
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="worldgen-peaceful-dogs-toggle"
                  aria-pressed={Boolean(draft.peacefulSausageDogs)}
                  onClick={handleTogglePeacefulSausageDogs}
                  className={`h-7 px-3 rounded-[2px] text-[10px] font-mono font-semibold cursor-pointer shrink-0 ${
                    draft.peacefulSausageDogs ? CAPYTORIO_BTN_ACTIVE : CAPYTORIO_BTN_IDLE
                  }`}
                >
                  {draft.peacefulSausageDogs ? 'ON' : 'OFF'}
                </button>
              </div>

              <SliderRow
                testId="worldgen-kennel-frequency-slider"
                label="Sausage Dog Kennels"
                valueText={formatPct(draft.sausageDogKennelFrequency ?? 1, true)}
                hint="0% disables wild Kennels (Factorio no-enemies) · Safe 90-tile starter radius"
                min={0}
                max={6}
                step={0.1}
                value={draft.sausageDogKennelFrequency ?? 1}
                onChange={(v) => updateTerrainSliderField('sausageDogKennelFrequency', v)}
                onCommit={flushPendingSliderApply}
              />
            </div>
          </div>
        )}

        {subTab === 'resources' && (
          <div className="space-y-2">
            {FACTORIO_RESOURCE_IDS.map((resId) => {
              const meta = RESOURCE_DISPLAY[resId];
              const ctrl = draft.resources[resId];
              return (
                <div
                  key={resId}
                  data-testid={`capytorio-worldgen-res-${resId}`}
                  className={`${CAPYTORIO_WELL} p-2 space-y-1.5`}
                >
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-[1px] border border-white/25 shrink-0"
                        style={{ backgroundColor: meta.swatch }}
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-[#e6e8ec]">{meta.label}</span>
                    </div>
                    <span className="text-[9px] uppercase text-[#8e95a2]">{meta.tag}</span>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <MiniSlider
                      label="Freq"
                      valueText={formatPct(ctrl.frequency)}
                      min={0.25}
                      max={3.0}
                      step={0.05}
                      value={ctrl.frequency}
                      onChange={(v) => updateResourceField(resId, 'frequency', v)}
                      onCommit={flushPendingSliderApply}
                    />
                    <MiniSlider
                      label="Size"
                      valueText={formatPct(ctrl.size, true)}
                      min={0}
                      max={3.0}
                      step={0.05}
                      value={ctrl.size}
                      onChange={(v) => updateResourceField(resId, 'size', v)}
                      onCommit={flushPendingSliderApply}
                    />
                    <MiniSlider
                      label="Rich"
                      valueText={formatPct(ctrl.richness)}
                      min={0.25}
                      max={3.0}
                      step={0.05}
                      value={ctrl.richness}
                      onChange={(v) => updateResourceField(resId, 'richness', v)}
                      onCommit={flushPendingSliderApply}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer: Protected Apply Confirmation when factory has buildings */}
      {hasBuiltFactory && (
        <div className="p-2 bg-[#1a1d23] border-t border-[#343844] shrink-0 space-y-1.5">
          {confirmResetOpen ? (
            <div
              data-testid="capytorio-worldgen-confirm-box"
              className="p-2 rounded-[2px] bg-[#2a1c12] border border-[#d97706] space-y-2"
            >
              <div className="flex items-start gap-1.5 text-[10px] leading-snug text-[#fde68a]">
                <AlertTriangle className="w-3.5 h-3.5 text-[#f59e0b] shrink-0 mt-0.5" />
                <span>
                  Generating seed <strong className="font-mono">#{draft.seed}</strong> starts a fresh
                  factory and clears your {machineCount} placed building
                  {machineCount === 1 ? '' : 's'}. Forest Games & Infinite Zoom progress stays intact.
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <button
                  type="button"
                  data-testid="capytorio-worldgen-backup-btn"
                  onClick={() => {
                    onDownloadSaveBackup();
                    setBackupDownloaded(true);
                  }}
                  className={`h-7 px-2 rounded-[2px] text-[10px] font-mono flex items-center justify-center gap-1.5 cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                >
                  {backupDownloaded ? (
                    <Check className="w-3 h-3 text-[#7ce680]" />
                  ) : (
                    <Download className="w-3 h-3 text-[#38bdf8]" />
                  )}
                  <span>
                    {backupDownloaded
                      ? 'Backup Downloaded (.json)'
                      : 'Download Save Backup (.json)'}
                  </span>
                </button>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => setConfirmResetOpen(false)}
                    className={`h-7 px-2 rounded-[2px] text-[10px] font-mono cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    data-testid="capytorio-worldgen-confirm-generate-btn"
                    onClick={handleConfirmGenerate}
                    className="h-7 px-2 rounded-[2px] text-[10px] font-mono font-bold cursor-pointer bg-[#b44b1e] hover:bg-[#c85624] border border-[#f59d6d] border-b-[#5a220a] border-r-[#5a220a] text-[#fff3eb]"
                  >
                    Start New World
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <button
              type="button"
              data-testid="capytorio-worldgen-apply-btn"
              disabled={!isDirty}
              onClick={handleApplyDraftClicked}
              className={`w-full h-8 px-2.5 rounded-[2px] text-[11px] font-mono font-bold flex items-center justify-center gap-1.5 ${
                isDirty
                  ? `${CAPYTORIO_BTN_ACTIVE} cursor-pointer`
                  : 'bg-[#202228] border border-[#323640] text-[#6d7380] cursor-not-allowed'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{isDirty ? 'Apply & Start New World...' : 'Current World Active'}</span>
            </button>
          )}
        </div>
      )}

      {/* Separate Popup Modal for Factorio Map Exchange String Import / Export */}
      <dialog
        ref={exchangeDialogRef}
        data-testid="capytorio-worldgen-exchange-modal"
        aria-labelledby="capytorio-worldgen-exchange-modal-title"
        onClose={() => setExchangeModalOpen(false)}
        onPointerDown={handleExchangeDialogPointerDown}
        onPointerUp={handleExchangeDialogPointerUp}
        onWheel={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        {...({ closedby: 'any' } as Record<string, string>)}
        className="capy-native-dialog m-auto w-[min(360px,calc(100vw-1.5rem))] max-w-none p-0 bg-transparent border-0 text-[#e6e8ec] overflow-visible"
      >
        <div className={`flex flex-col overflow-hidden ${CAPYTORIO_PANEL_FRAME}`}>
          <div className={CAPYTORIO_HEADER_BAR}>
            <div className="flex items-center gap-1.5 min-w-0">
              <Upload className="w-3.5 h-3.5 text-[#f4b054] shrink-0" aria-hidden="true" />
              <h3
                id="capytorio-worldgen-exchange-modal-title"
                className="text-[11px] font-bold tracking-wider uppercase text-[#f4b054] truncate"
              >
                Map Exchange String
              </h3>
              <span className="text-[9px] font-mono text-[#7c8494] shrink-0">v1.1 / 2.0 / 2.1</span>
            </div>
            <button
              type="button"
              data-testid="capytorio-worldgen-exchange-close-btn"
              onClick={() => setExchangeModalOpen(false)}
              aria-label="Close Map Exchange String modal"
              className={`w-6 h-6 rounded-[2px] flex items-center justify-center cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="p-2.5 space-y-2 bg-[#1b1e24]">
            <p className="text-[10px] font-mono leading-snug text-[#9aa0ac]">
              Paste a Factorio Map Exchange String or numeric seed to import, or copy your current world settings.
            </p>
            <textarea
              data-testid="capytorio-worldgen-exchange-input"
              aria-label="Factorio Map Exchange String"
              rows={4}
              value={exchangeInput}
              onChange={(e) => setExchangeInput(e.target.value)}
              placeholder="Paste >>>eNp1...<<< from Factorio or a numeric seed..."
              className="w-full p-2 rounded-[2px] bg-[#0e1013] border border-[#4a4f5b] focus:border-[#f4b054] focus:outline-none text-[10px] font-mono text-[#e6e8ec] placeholder:text-[#5c6270] resize-none break-all"
            />
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-testid="capytorio-worldgen-import-btn"
                disabled={isBusy || !exchangeInput.trim()}
                onClick={handleImportExchangeString}
                className={`h-8 px-2 rounded-[2px] text-[10.5px] font-mono font-semibold flex items-center justify-center gap-1.5 ${
                  isBusy || !exchangeInput.trim()
                    ? 'bg-[#202228] border border-[#323640] text-[#5c6270] cursor-not-allowed'
                    : `${CAPYTORIO_BTN_ACTIVE} cursor-pointer`
                }`}
              >
                <Upload className="w-3 h-3" aria-hidden="true" />
                <span>Import String</span>
              </button>
              <button
                type="button"
                data-testid="capytorio-worldgen-export-btn"
                disabled={isBusy}
                onClick={handleCopyExchangeString}
                className={`h-8 px-2 rounded-[2px] text-[10.5px] font-mono font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
              >
                <Copy className="w-3 h-3" aria-hidden="true" />
                <span>Copy String</span>
              </button>
            </div>
            {exchangeFeedback && (
              <div
                data-testid="capytorio-worldgen-exchange-feedback"
                className={`p-1.5 rounded-[2px] text-[10px] font-mono leading-snug border ${
                  exchangeFeedback.tone === 'ok'
                    ? 'bg-[#132617] border-[#2d7a36] text-[#9ff0a4]'
                    : 'bg-[#2b1414] border-[#8b2c2c] text-[#f59c9c]'
                }`}
              >
                {exchangeFeedback.text}
              </div>
            )}
          </div>
        </div>
      </dialog>

      {/* Large Interactive Pan & Zoom Planet Terrain Preview Modal */}
      <CapytorioWorldGenPreviewModal
        open={previewModalOpen}
        planetId={previewPlanetId}
        draft={draft}
        onSelectPlanet={setPreviewPlanetId}
        onSelectPreset={handleSelectPreset}
        onRandomizeSeed={handleRandomizeSeed}
        onClose={() => setPreviewModalOpen(false)}
      />
    </aside>
  );
};

interface SliderRowProps {
  testId?: string;
  label: string;
  valueText: string;
  hint?: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (val: number) => void;
  onCommit?: () => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  testId,
  label,
  valueText,
  hint,
  min,
  max,
  step,
  value,
  onChange,
  onCommit,
}) => (
  <div className="space-y-0.5">
    <div className="flex items-center justify-between text-[10px] font-mono">
      <span className="text-[#c4c9d4]">{label}</span>
      <span className="tabular-nums text-[#f4b054] font-semibold">{valueText}</span>
    </div>
    <input
      type="range"
      data-testid={testId}
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      onPointerUp={onCommit}
      onPointerCancel={onCommit}
      onTouchEnd={onCommit}
      onKeyUp={onCommit}
      onBlur={onCommit}
      className="w-full h-1.5 accent-[#e58926] cursor-pointer"
    />
    {hint && <div className="text-[9px] font-mono text-[#7c8494]">{hint}</div>}
  </div>
);

interface MiniSliderProps {
  label: string;
  valueText: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (val: number) => void;
  onCommit?: () => void;
}

const MiniSlider: React.FC<MiniSliderProps> = ({
  label,
  valueText,
  min,
  max,
  step,
  value,
  onChange,
  onCommit,
}) => (
  <div className="space-y-0.5">
    <div className="flex items-center justify-between text-[9px] font-mono">
      <span className="text-[#9aa0ac]">{label}</span>
      <span className="tabular-nums text-[#e6e8ec]">{valueText}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      onPointerUp={onCommit}
      onPointerCancel={onCommit}
      onTouchEnd={onCommit}
      onKeyUp={onCommit}
      onBlur={onCommit}
      className="w-full h-1 accent-[#e58926] cursor-pointer"
    />
  </div>
);
