export const WINDOW_STATE_STORAGE_KEY = 'capy_game_window_state_v1';

export type PersistedSettingsTabId =
  | 'gameplay'
  | 'capytorio'
  | 'theme'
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

export type PersistedMapSearchMode = 'full' | 'compact' | 'minimized';

export type PersistedMapSearchCategory = 'all' | 'resource' | 'building' | 'recipe';

export type PersistedUfoSiteId = 'capytorio' | 'sanctuary' | 'spore' | 'runner' | 'fallguys';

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
  isCapytorioMapSearchOpen?: boolean;
  capytorioMapSearchMode?: PersistedMapSearchMode;
  capytorioMapSearchQuery?: string;
  capytorioMapSearchCategory?: PersistedMapSearchCategory;
  capytorioMapSearchActiveResultId?: string | null;
  capytorioMapSearchSelectedGroupKey?: string | null;
  isCapytorioRemoteViewOpen?: boolean;
  isCapytorioGraphsOpen?: boolean;
  ufoBoarded?: boolean;
  ufoSiteId?: PersistedUfoSiteId | null;
  ufoAirPosX?: number | null;
  ufoAirPosY?: number | null;
  ufoAirPosZ?: number | null;
  ufoAirYaw?: number | null;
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
}

export interface WindowUiStorageBackend {
  localStorage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  sessionStorage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
}

const VALID_SETTINGS_TABS: ReadonlySet<PersistedSettingsTabId> = new Set([
  'gameplay',
  'capytorio',
  'theme',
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

const VALID_MAP_SEARCH_MODES: ReadonlySet<PersistedMapSearchMode> = new Set([
  'full',
  'compact',
  'minimized',
]);

const VALID_MAP_SEARCH_CATEGORIES: ReadonlySet<PersistedMapSearchCategory> = new Set([
  'all',
  'resource',
  'building',
  'recipe',
]);

const VALID_UFO_SITE_IDS: ReadonlySet<PersistedUfoSiteId> = new Set([
  'capytorio',
  'sanctuary',
  'spore',
  'runner',
  'fallguys',
]);

const SAFE_ID_PATTERN = /^[a-zA-Z0-9_.:-]{1,96}$/;
const MAX_INSPECT_COORD = 100_000;
const MAX_UFO_WORLD_COORD = 500_000;
const MAX_UFO_WORLD_ALT = 150_000;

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

function sanitizeNullableWorldNumber(
  value: unknown,
  min: number,
  max: number
): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (value < min || value > max) return null;
  const rounded = Math.round(value * 1000) / 1000;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function sanitizeSearchQuery(value: unknown): string {
  if (typeof value !== 'string') return '';
  let cleaned = '';
  for (let i = 0; i < value.length && cleaned.length < 96; i++) {
    const code = value.charCodeAt(i);
    if (code >= 32 && code !== 127) {
      cleaned += value[i];
    }
  }
  return cleaned;
}

function sanitizeNullableResultId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 128) return null;
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    if (code < 32 || code === 127) return null;
  }
  return trimmed;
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
    isCapytorioMapSearchOpen: false,
    capytorioMapSearchMode: 'compact',
    capytorioMapSearchQuery: '',
    capytorioMapSearchCategory: 'all',
    capytorioMapSearchActiveResultId: null,
    capytorioMapSearchSelectedGroupKey: null,
    isCapytorioRemoteViewOpen: false,
    isCapytorioGraphsOpen: false,
    ufoBoarded: false,
    ufoSiteId: null,
    ufoAirPosX: null,
    ufoAirPosY: null,
    ufoAirPosZ: null,
    ufoAirYaw: null,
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

  base.isCapytorioMapSearchOpen = asBool(rec.isCapytorioMapSearchOpen);
  base.capytorioMapSearchMode = VALID_MAP_SEARCH_MODES.has(
    rec.capytorioMapSearchMode as PersistedMapSearchMode
  )
    ? (rec.capytorioMapSearchMode as PersistedMapSearchMode)
    : 'compact';
  base.capytorioMapSearchQuery = sanitizeSearchQuery(rec.capytorioMapSearchQuery);
  base.capytorioMapSearchCategory = VALID_MAP_SEARCH_CATEGORIES.has(
    rec.capytorioMapSearchCategory as PersistedMapSearchCategory
  )
    ? (rec.capytorioMapSearchCategory as PersistedMapSearchCategory)
    : 'all';
  base.capytorioMapSearchActiveResultId = sanitizeNullableResultId(
    rec.capytorioMapSearchActiveResultId
  );
  base.capytorioMapSearchSelectedGroupKey = sanitizeNullableResultId(
    rec.capytorioMapSearchSelectedGroupKey
  );
  base.isCapytorioRemoteViewOpen = asBool(rec.isCapytorioRemoteViewOpen);
  base.isCapytorioGraphsOpen = asBool(rec.isCapytorioGraphsOpen);

  const rawUfoBoarded = asBool(rec.ufoBoarded);
  const rawUfoSiteId = VALID_UFO_SITE_IDS.has(rec.ufoSiteId as PersistedUfoSiteId)
    ? (rec.ufoSiteId as PersistedUfoSiteId)
    : null;
  const rawUfoX = sanitizeNullableWorldNumber(
    rec.ufoAirPosX,
    -MAX_UFO_WORLD_COORD,
    MAX_UFO_WORLD_COORD
  );
  const rawUfoY = sanitizeNullableWorldNumber(rec.ufoAirPosY, 0, MAX_UFO_WORLD_ALT);
  const rawUfoZ = sanitizeNullableWorldNumber(
    rec.ufoAirPosZ,
    -MAX_UFO_WORLD_COORD,
    MAX_UFO_WORLD_COORD
  );
  const rawUfoYaw = sanitizeNullableWorldNumber(
    rec.ufoAirYaw,
    -Math.PI * 4,
    Math.PI * 4
  );
  if (
    rawUfoBoarded &&
    rawUfoSiteId !== null &&
    rawUfoX !== null &&
    rawUfoY !== null &&
    rawUfoZ !== null
  ) {
    base.ufoBoarded = true;
    base.ufoSiteId = rawUfoSiteId;
    base.ufoAirPosX = rawUfoX;
    base.ufoAirPosY = rawUfoY;
    base.ufoAirPosZ = rawUfoZ;
    base.ufoAirYaw = rawUfoYaw ?? 0;
  }

  base.dockTab = VALID_DOCK_TABS.has(rec.dockTab as PersistedDockTab)
    ? (rec.dockTab as PersistedDockTab)
    : 'modes';
  base.isDockCollapsed = asBool(rec.isDockCollapsed);
  base.firstRunTab = VALID_FIRST_RUN_TABS.has(rec.firstRunTab as PersistedFirstRunTab)
    ? (rec.firstRunTab as PersistedFirstRunTab)
    : 'pilot';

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

/**
 * Applies explicit startup hash-route drawer overrides (such as `#blueprint`) onto any
 * restored window state so previously persisted modals/overlays never hide or block
 * the requested shortcut drawer on boot.
 */
export function applyStartupHashRouteToWindowState(
  restored: PersistedGameWindowState | null,
  explicitHashRoute: { kind: string; openBlueprintLibrary?: boolean } | null
): PersistedGameWindowState | null {
  if (
    !explicitHashRoute ||
    explicitHashRoute.kind !== 'factory' ||
    !explicitHashRoute.openBlueprintLibrary
  ) {
    return restored;
  }
  const base = restored ? { ...restored } : createDefaultPersistedGameWindowState();
  base.capytorioDrawerTab = 'blueprints';
  base.inspectedTileGx = null;
  base.inspectedTileGz = null;
  base.isPediaOpen = false;
  base.isSettingsOpen = false;
  base.isFirstRunSetupOpen = false;
  base.isPrivacyOpen = false;
  base.isTermsOpen = false;
  base.isFeedbackOpen = false;
  base.isJsonEditorOpen = false;
  base.isDebugReportOpen = false;
  base.isBountiesOpen = false;
  base.isMenuOpen = false;
  base.isScaleAtlasOpen = false;
  base.isStickerBookOpen = false;
  base.isOpticsOpen = false;
  base.isInfographicExpanded = false;
  base.isPerfLogOpen = false;
  base.isCapytorioMapSearchOpen = false;
  base.isCapytorioGraphsOpen = false;
  base.isCapytorioRemoteViewOpen = false;
  return base;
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
