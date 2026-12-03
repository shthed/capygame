export const WINDOW_STATE_STORAGE_KEY = 'capy_game_window_state_v1';

export type PersistedSettingsTabId =
  | 'gameplay'
  | 'capytorio'
  | 'graphics'
  | 'world'
  | 'audio'
  | 'saves';

export type PersistedCapytorioDrawerTab =
  | 'none'
  | 'inventory'
  | 'craft'
  | 'tech'
  | 'inspect'
  | 'blueprints'
  | 'worldgen';

export type PersistedDockTab = 'modes' | 'build' | 'dna' | 'upgrades' | 'wardrobe';

export type PersistedPediaCategory =
  | 'all'
  | 'guide'
  | 'docs'
  | 'buildings'
  | 'logistics'
  | 'fluids'
  | 'resources'
  | 'intermediates'
  | 'science'
  | 'tech'
  | 'planets'
  | 'quality'
  | 'factions'
  | 'world';

export type PersistedFirstRunTab = 'pilot' | 'vessel' | 'universe';

export type PersistedDebugReportMode = 'summary' | 'analysis' | 'detail';

export interface PersistedGameWindowState {
  version: 1;
  updatedAtMs: number;
  isTopBarVisible: boolean;
  isPediaOpen: boolean;
  pediaEntryId: string;
  pediaCategory: PersistedPediaCategory;
  isSettingsOpen: boolean;
  settingsTab: PersistedSettingsTabId;
  capytorioDrawerTab: PersistedCapytorioDrawerTab;
  capytorioCraftGroup: string;
  selectedCraftRecipeId: string;
  inspectedTileGx: number | null;
  inspectedTileGz: number | null;
  isMenuOpen: boolean;
  dockTab: PersistedDockTab;
  isDockCollapsed: boolean;
  isScaleAtlasOpen: boolean;
  isStickerBookOpen: boolean;
  isOpticsOpen: boolean;
  isInfographicExpanded: boolean;
  isBountiesOpen: boolean;
  isFirstRunSetupOpen: boolean;
  firstRunTab: PersistedFirstRunTab;
  activeTutorialId: string | null;
  activeTutorialStepIndex: number;
  isPrivacyOpen: boolean;
  isTermsOpen: boolean;
  isFeedbackOpen: boolean;
  isJsonEditorOpen: boolean;
  isPerfLogOpen: boolean;
  isDebugReportOpen: boolean;
  debugReportMode: PersistedDebugReportMode;
}

export interface WindowUiStorageBackend {
  localStorage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  sessionStorage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
}

const VALID_SETTINGS_TABS: ReadonlySet<PersistedSettingsTabId> = new Set([
  'gameplay',
  'capytorio',
  'graphics',
  'world',
  'audio',
  'saves',
]);

const VALID_CAPYTORIO_DRAWER_TABS: ReadonlySet<PersistedCapytorioDrawerTab> = new Set([
  'none',
  'inventory',
  'craft',
  'tech',
  'inspect',
  'blueprints',
  'worldgen',
]);

const VALID_DOCK_TABS: ReadonlySet<PersistedDockTab> = new Set([
  'modes',
  'build',
  'dna',
  'upgrades',
  'wardrobe',
]);

const VALID_PEDIA_CATEGORIES: ReadonlySet<PersistedPediaCategory> = new Set([
  'all',
  'guide',
  'docs',
  'buildings',
  'logistics',
  'fluids',
  'resources',
  'intermediates',
  'science',
  'tech',
  'planets',
  'quality',
  'factions',
  'world',
]);

const VALID_FIRST_RUN_TABS: ReadonlySet<PersistedFirstRunTab> = new Set([
  'pilot',
  'vessel',
  'universe',
]);

const VALID_DEBUG_REPORT_MODES: ReadonlySet<PersistedDebugReportMode> = new Set([
  'summary',
  'analysis',
  'detail',
]);

const SAFE_ID_PATTERN = /^[a-zA-Z0-9_.:-]{1,96}$/;
const MAX_INSPECT_COORD = 100_000;

function sanitizeSafeId(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return SAFE_ID_PATTERN.test(trimmed) ? trimmed : fallback;
}

function sanitizeNullableCoord(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  if (Math.abs(rounded) > MAX_INSPECT_COORD) return null;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function asBool(value: unknown): boolean {
  return value === true;
}

function resolveDefaultBackend(backend?: WindowUiStorageBackend): WindowUiStorageBackend {
  if (backend) return backend;
  const result: WindowUiStorageBackend = {};
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      result.localStorage = window.localStorage;
    }
  } catch {
    // Ignore storage restrictions
  }
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      result.sessionStorage = window.sessionStorage;
    }
  } catch {
    // Ignore storage restrictions
  }
  return result;
}

export function createDefaultPersistedGameWindowState(
  nowMs: number = Date.now()
): PersistedGameWindowState {
  return {
    version: 1,
    updatedAtMs: Number.isFinite(nowMs) ? Math.max(0, Math.round(nowMs)) : 0,
    isTopBarVisible: false,
    isPediaOpen: false,
    pediaEntryId: 'about',
    pediaCategory: 'all',
    isSettingsOpen: false,
    settingsTab: 'gameplay',
    capytorioDrawerTab: 'none',
    capytorioCraftGroup: 'logistics',
    selectedCraftRecipeId: 'iron_gear_wheel',
    inspectedTileGx: null,
    inspectedTileGz: null,
    isMenuOpen: false,
    dockTab: 'modes',
    isDockCollapsed: false,
    isScaleAtlasOpen: false,
    isStickerBookOpen: false,
    isOpticsOpen: false,
    isInfographicExpanded: false,
    isBountiesOpen: false,
    isFirstRunSetupOpen: false,
    firstRunTab: 'pilot',
    activeTutorialId: null,
    activeTutorialStepIndex: 0,
    isPrivacyOpen: false,
    isTermsOpen: false,
    isFeedbackOpen: false,
    isJsonEditorOpen: false,
    isPerfLogOpen: false,
    isDebugReportOpen: false,
    debugReportMode: 'summary',
  };
}

/**
 * Validates and normalizes an untrusted persisted window-state object.
 * Enforces mutual exclusivity across full-screen modals so corrupted storage
 * can never stack overlapping overlays.
 */
export function sanitizePersistedGameWindowState(raw: unknown): PersistedGameWindowState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  if (rec.version !== 1) return null;

  const base = createDefaultPersistedGameWindowState(
    typeof rec.updatedAtMs === 'number' && Number.isFinite(rec.updatedAtMs)
      ? rec.updatedAtMs
      : 0
  );

  base.isTopBarVisible = asBool(rec.isTopBarVisible);
  base.pediaEntryId = sanitizeSafeId(rec.pediaEntryId, 'about');
  base.pediaCategory = VALID_PEDIA_CATEGORIES.has(rec.pediaCategory as PersistedPediaCategory)
    ? (rec.pediaCategory as PersistedPediaCategory)
    : 'all';
  base.settingsTab = VALID_SETTINGS_TABS.has(rec.settingsTab as PersistedSettingsTabId)
    ? (rec.settingsTab as PersistedSettingsTabId)
    : 'gameplay';
  base.capytorioDrawerTab = VALID_CAPYTORIO_DRAWER_TABS.has(
    rec.capytorioDrawerTab as PersistedCapytorioDrawerTab
  )
    ? (rec.capytorioDrawerTab as PersistedCapytorioDrawerTab)
    : 'none';
  base.capytorioCraftGroup = sanitizeSafeId(rec.capytorioCraftGroup, 'logistics');
  base.selectedCraftRecipeId = sanitizeSafeId(rec.selectedCraftRecipeId, 'iron_gear_wheel');
  base.inspectedTileGx = sanitizeNullableCoord(rec.inspectedTileGx);
  base.inspectedTileGz = sanitizeNullableCoord(rec.inspectedTileGz);
  if (
    base.capytorioDrawerTab === 'inspect' &&
    (base.inspectedTileGx === null || base.inspectedTileGz === null)
  ) {
    base.capytorioDrawerTab = 'none';
    base.inspectedTileGx = null;
    base.inspectedTileGz = null;
  }

  base.dockTab = VALID_DOCK_TABS.has(rec.dockTab as PersistedDockTab)
    ? (rec.dockTab as PersistedDockTab)
    : 'modes';
  base.isDockCollapsed = asBool(rec.isDockCollapsed);
  base.firstRunTab = VALID_FIRST_RUN_TABS.has(rec.firstRunTab as PersistedFirstRunTab)
    ? (rec.firstRunTab as PersistedFirstRunTab)
    : 'pilot';
  base.debugReportMode = VALID_DEBUG_REPORT_MODES.has(
    rec.debugReportMode as PersistedDebugReportMode
  )
    ? (rec.debugReportMode as PersistedDebugReportMode)
    : 'summary';

  const rawTutorialId =
    typeof rec.activeTutorialId === 'string' ? rec.activeTutorialId.trim() : '';
  base.activeTutorialId =
    rawTutorialId && SAFE_ID_PATTERN.test(rawTutorialId) ? rawTutorialId : null;
  base.activeTutorialStepIndex =
    typeof rec.activeTutorialStepIndex === 'number' &&
    Number.isFinite(rec.activeTutorialStepIndex)
      ? Math.max(0, Math.min(99, Math.floor(rec.activeTutorialStepIndex)))
      : 0;
  if (!base.activeTutorialId) {
    base.activeTutorialStepIndex = 0;
  }

  // Enforce strict mutual exclusivity across full-screen modal surfaces
  if (asBool(rec.isPediaOpen)) {
    base.isPediaOpen = true;
  } else if (asBool(rec.isSettingsOpen)) {
    base.isSettingsOpen = true;
  } else if (asBool(rec.isFirstRunSetupOpen)) {
    base.isFirstRunSetupOpen = true;
  } else if (asBool(rec.isPrivacyOpen)) {
    base.isPrivacyOpen = true;
  } else if (asBool(rec.isTermsOpen)) {
    base.isTermsOpen = true;
  } else if (asBool(rec.isFeedbackOpen)) {
    base.isFeedbackOpen = true;
  } else if (asBool(rec.isJsonEditorOpen)) {
    base.isJsonEditorOpen = true;
  } else if (asBool(rec.isDebugReportOpen)) {
    base.isDebugReportOpen = true;
  } else if (asBool(rec.isBountiesOpen)) {
    base.isBountiesOpen = true;
  } else if (asBool(rec.isMenuOpen)) {
    base.isMenuOpen = true;
  }

  const hasFullModal =
    base.isPediaOpen ||
    base.isSettingsOpen ||
    base.isFirstRunSetupOpen ||
    base.isPrivacyOpen ||
    base.isTermsOpen ||
    base.isFeedbackOpen ||
    base.isJsonEditorOpen ||
    base.isDebugReportOpen ||
    base.isBountiesOpen ||
    base.isMenuOpen;

  if (hasFullModal) {
    base.capytorioDrawerTab = 'none';
  } else {
    if (asBool(rec.isScaleAtlasOpen)) {
      base.isScaleAtlasOpen = true;
      base.isStickerBookOpen = asBool(rec.isStickerBookOpen);
    } else if (asBool(rec.isOpticsOpen)) {
      base.isOpticsOpen = true;
    } else {
      base.isInfographicExpanded = asBool(rec.isInfographicExpanded);
    }
  }

  base.isPerfLogOpen = asBool(rec.isPerfLogOpen);
  return base;
}

export function shouldSkipPersistedWindowRestore(search: string): boolean {
  if (typeof search !== 'string' || search.length === 0) return false;
  try {
    const params = new URLSearchParams(search);
    return (
      params.has('simulate_error') ||
      params.has('simulate_webgl_error')
    );
  } catch {
    return false;
  }
}

export function persistGameWindowState(
  state: PersistedGameWindowState,
  backend?: WindowUiStorageBackend
): boolean {
  const sanitized = sanitizePersistedGameWindowState(state);
  if (!sanitized) return false;
  const serialized = JSON.stringify(sanitized);
  const target = resolveDefaultBackend(backend);
  let persistedAny = false;

  try {
    if (target.localStorage) {
      target.localStorage.setItem(WINDOW_STATE_STORAGE_KEY, serialized);
      persistedAny = true;
    }
  } catch {
    // Ignore quota or privacy-mode storage errors
  }

  try {
    if (target.sessionStorage) {
      target.sessionStorage.setItem(WINDOW_STATE_STORAGE_KEY, serialized);
      persistedAny = true;
    }
  } catch {
    // Ignore storage errors
  }

  return persistedAny;
}

export function readPersistedGameWindowState(
  backend?: WindowUiStorageBackend
): PersistedGameWindowState | null {
  const target = resolveDefaultBackend(backend);

  const tryRead = (
    storage?: Pick<Storage, 'getItem'> | null
  ): PersistedGameWindowState | null => {
    if (!storage) return null;
    try {
      const raw = storage.getItem(WINDOW_STATE_STORAGE_KEY);
      if (!raw) return null;
      return sanitizePersistedGameWindowState(JSON.parse(raw));
    } catch {
      return null;
    }
  };

  return tryRead(target.localStorage) ?? tryRead(target.sessionStorage);
}

export function clearPersistedGameWindowState(backend?: WindowUiStorageBackend): void {
  const target = resolveDefaultBackend(backend);
  try {
    target.localStorage?.removeItem(WINDOW_STATE_STORAGE_KEY);
  } catch {
    // Ignore
  }
  try {
    target.sessionStorage?.removeItem(WINDOW_STATE_STORAGE_KEY);
  } catch {
    // Ignore
  }
}
