import {
  CapytorioVisualTheme,
  ForestSubMode,
  MAX_UNIVERSE_LOG_METERS,
  MIN_UNIVERSE_LOG_METERS,
  UNIVERSE_SCALE_BANDS,
  UniverseScaleBandId,
  findNearestScaleBandIndex,
} from '../types';

export interface FactoryUrlHashRoute {
  kind: 'factory';
  gx: number;
  gz: number;
  hasCoords: boolean;
  /** Optional saved oblique camera zoom distance (e.g. `#factory,12,-8,2.45`). */
  zoom?: number;
  /**
   * Visual theme requested by the route prefix:
   * - `#factory` and `#blueprint` -> `'classic'` (Classic Mechanical)
   * - `#capytorio` -> `'bio'` (Living Bio-World)
   */
  visualTheme?: CapytorioVisualTheme;
  /** Optional shortcut flag (e.g. `#blueprint`) to open the Blueprint Library drawer on arrival. */
  openBlueprintLibrary?: boolean;
}

export interface ZoomUrlHashRoute {
  kind: 'zoom';
  bandId: UniverseScaleBandId;
  logMeters: number;
  hasLevel: boolean;
  isExactBand: boolean;
}

export interface ForestUrlHashRoute {
  kind: 'forest';
  subMode: ForestSubMode;
  x: number;
  z: number;
  hasCoords: boolean;
  /** Optional saved camera distance (e.g. `#forest,10,-12,1.65`). */
  zoom?: number;
}

export interface SimLabUrlHashRoute {
  kind: 'simlab';
  suiteId?: string;
  testSlug?: string;
}

export type UrlHashRoute =
  | FactoryUrlHashRoute
  | ZoomUrlHashRoute
  | ForestUrlHashRoute
  | SimLabUrlHashRoute;

const MAX_FACTORY_GRID_COORD = 100_000;
const MAX_FOREST_LOCAL_COORD = 240;
const MIN_FACTORY_URL_ZOOM = 0.01;
const MAX_FACTORY_URL_ZOOM = 50_000;
const MIN_FOREST_URL_ZOOM = 0.01;
const MAX_FOREST_URL_ZOOM = 50;
const ZOOM_EXACT_BAND_TOLERANCE = 0.06;

const FOREST_SUBMODE_ALIASES: Record<string, ForestSubMode> = {
  sanctuary: 'sanctuary',
  glade: 'sanctuary',
  home: 'sanctuary',
  spore: 'spore',
  lagoon: 'spore',
  runner: 'runner',
  stampede: 'runner',
  fallguys: 'fallguys',
  mountain: 'fallguys',
  yuzu: 'fallguys',
};

const ZOOM_BAND_ALIASES: Record<string, UniverseScaleBandId> = {
  earth: 'planet',
  world: 'planet',
  capyworld: 'planet',
  solar: 'stellar_systems',
  solar_system: 'stellar_systems',
  stellar: 'stellar_systems',
  stars: 'stellar_systems',
  sun: 'stellar_systems',
  moon: 'planetary_system',
  orbit: 'planetary_system',
  milky_way: 'galaxy',
  nebula: 'nebulas',
  clouds: 'atmosphere',
  sky: 'atmosphere',
  continents: 'land_masses',
  mountains: 'land_masses',
  woods: 'capybara_forest',
  glade: 'capybara_forest',
  forest_glade: 'capybara_forest',
  micro: 'leaf_fur_micro',
  leaf: 'leaf_fur_micro',
  fur: 'leaf_fur_micro',
  cells: 'biological_cells',
  cell: 'biological_cells',
  plant_cells: 'biological_cells',
  dna: 'dna_molecules',
  molecules: 'dna_molecules',
  molecule: 'dna_molecules',
  atom: 'atomic_orbitals',
  atoms: 'atomic_orbitals',
  atomic: 'atomic_orbitals',
  nucleus: 'atomic_nucleus',
  proton: 'atomic_nucleus',
  protons: 'atomic_nucleus',
  quark: 'quarks_gluons',
  quarks: 'quarks_gluons',
  electron: 'single_electron',
  photon: 'single_photon',
  planck: 'planck_quantum_foam',
  foam: 'planck_quantum_foam',
  quantum_foam: 'planck_quantum_foam',
};

function normalizeZero(n: number): number {
  return Object.is(n, -0) || n === 0 ? 0 : n;
}

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  const clamped = Math.max(min, Math.min(max, Math.round(value)));
  return normalizeZero(clamped);
}

function parseFiniteNumber(token: string | undefined): number | null {
  if (typeof token !== 'string') return null;
  const trimmed = token.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeTokenKey(token: string): string {
  return token
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

export function resolveUniverseBandForLogMeters(logMeters: number): {
  bandId: UniverseScaleBandId;
  bandIndex: number;
  bandLogMeters: number;
  isExactBand: boolean;
} {
  const clamped = Math.max(
    MIN_UNIVERSE_LOG_METERS,
    Math.min(MAX_UNIVERSE_LOG_METERS, Number.isFinite(logMeters) ? logMeters : MAX_UNIVERSE_LOG_METERS)
  );
  const bandIndex = findNearestScaleBandIndex(clamped);
  const band = UNIVERSE_SCALE_BANDS[bandIndex] ?? UNIVERSE_SCALE_BANDS[0];
  return {
    bandId: band.id,
    bandIndex,
    bandLogMeters: band.logMeters,
    isExactBand: Math.abs(clamped - band.logMeters) <= ZOOM_EXACT_BAND_TOLERANCE,
  };
}

function resolveZoomLevelToken(token: string | undefined): {
  bandId: UniverseScaleBandId;
  logMeters: number;
  hasLevel: boolean;
  isExactBand: boolean;
} {
  if (!token || !token.trim()) {
    const first = UNIVERSE_SCALE_BANDS[0];
    return {
      bandId: first.id,
      logMeters: first.logMeters,
      hasLevel: false,
      isExactBand: true,
    };
  }

  const key = normalizeTokenKey(token);

  // 1. Direct match against UNIVERSE_SCALE_BANDS id or normalized shortLabel
  for (let i = 0; i < UNIVERSE_SCALE_BANDS.length; i++) {
    const band = UNIVERSE_SCALE_BANDS[i];
    if (band.id === key || normalizeTokenKey(band.shortLabel) === key) {
      return {
        bandId: band.id,
        logMeters: band.logMeters,
        hasLevel: true,
        isExactBand: true,
      };
    }
  }

  // 2. Friendly alias lookup
  const aliasedId = ZOOM_BAND_ALIASES[key];
  if (aliasedId) {
    const band = UNIVERSE_SCALE_BANDS.find((b) => b.id === aliasedId);
    if (band) {
      return {
        bandId: band.id,
        logMeters: band.logMeters,
        hasLevel: true,
        isExactBand: true,
      };
    }
  }

  // 3. Numeric log10 meters (e.g. #zoom,7.1 or #zoom,-8.5 or #zoom,21)
  const numeric = parseFiniteNumber(token);
  if (numeric !== null) {
    const clamped = Math.max(
      MIN_UNIVERSE_LOG_METERS,
      Math.min(MAX_UNIVERSE_LOG_METERS, numeric)
    );
    const resolved = resolveUniverseBandForLogMeters(clamped);
    return {
      bandId: resolved.bandId,
      logMeters: normalizeZero(Math.round(clamped * 100) / 100),
      hasLevel: true,
      isExactBand: resolved.isExactBand,
    };
  }

  const fallback = UNIVERSE_SCALE_BANDS[0];
  return {
    bandId: fallback.id,
    logMeters: fallback.logMeters,
    hasLevel: false,
    isExactBand: true,
  };
}

function clampZoom(value: number, min: number, max: number): number {
  const clamped = Math.max(min, Math.min(max, value));
  const prec = clamped < 1 ? 1000 : clamped < 100 ? 100 : clamped < 1000 ? 10 : 1;
  return normalizeZero(Math.round(clamped * prec) / prec);
}

function formatZoomToken(value: number, min: number, max: number): string {
  const rounded = clampZoom(value, min, max);
  return `${rounded}`;
}

function isBlueprintShortcutToken(token: string | undefined): boolean {
  if (!token) return false;
  const key = normalizeTokenKey(token);
  return key === 'blueprint' || key === 'blueprints' || key === 'blueprint_library';
}

/**
 * Parses a URL hash fragment into a strongly-typed CapyGame route.
 *
 * Supported formats:
 * - `#factory` / `#factory,0,0` / `#factory,24,-15` / `#factory,24,-15,2.45` (Classic Mechanical theme)
 * - `#blueprint` / `#blueprints` / `#blueprint,24,-15` / `#factory,blueprint` (Classic Mechanical theme + open Blueprint Library)
 * - `#capytorio` / `#capytorio,24,-15,2.45` / `#capytorio,blueprint` (Living Bio-World theme)
 * - `#zoom` / `#zoom,planet` / `#zoom,galaxy` / `#zoom,7.1` / `#zoom,-8.5`
 * - `#forest` / `#forest,10,-12` / `#forest,10,-12,1.6` / `#forest,spore` / `#forest,runner,4,-18,1.8`
 * - Direct forest aliases: `#sanctuary`, `#spore`, `#runner`, `#fallguys`
 */
export function parseUrlHashRoute(rawHash: string | null | undefined): UrlHashRoute | null {
  if (typeof rawHash !== 'string') return null;
  let cleaned = rawHash.trim();
  if (!cleaned) return null;
  if (cleaned.startsWith('#')) {
    cleaned = cleaned.slice(1);
  }
  while (cleaned.startsWith('/')) {
    cleaned = cleaned.slice(1);
  }
  if (!cleaned) return null;

  let decoded = cleaned;
  try {
    decoded = decodeURIComponent(cleaned);
  } catch {
    decoded = cleaned;
  }

  const tokens = decoded
    .split(/[,/]+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

  if (tokens.length === 0) return null;

  const head = normalizeTokenKey(tokens[0]);

  if (head === 'simlab' || head === 'tests' || head === 'sim_lab') {
    const cleanToken = (raw: string | undefined): string | undefined => {
      if (typeof raw !== 'string') return undefined;
      const trimmed = raw.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
      return trimmed.length > 0 ? trimmed.slice(0, 80) : undefined;
    };
    const suiteId = cleanToken(tokens[1]);
    const testSlug = cleanToken(tokens[2]);
    return {
      kind: 'simlab',
      ...(suiteId ? { suiteId } : {}),
      ...(testSlug ? { testSlug } : {}),
    };
  }

  const directBlueprint = isBlueprintShortcutToken(head);
  if (head === 'factory' || head === 'capytorio' || directBlueprint) {
    const subBlueprint = !directBlueprint && isBlueprintShortcutToken(tokens[1]);
    const openBlueprintLibrary = directBlueprint || subBlueprint;
    const visualTheme: CapytorioVisualTheme = head === 'capytorio' ? 'bio' : 'classic';
    const coordOffset = subBlueprint ? 2 : 1;
    const gxNum = parseFiniteNumber(tokens[coordOffset]);
    const gzNum = parseFiniteNumber(tokens[coordOffset + 1]);
    const hasCoords = gxNum !== null && gzNum !== null;
    const zoomNum = hasCoords ? parseFiniteNumber(tokens[coordOffset + 2]) : null;
    const zoom =
      zoomNum !== null && zoomNum > 0
        ? clampZoom(zoomNum, MIN_FACTORY_URL_ZOOM, MAX_FACTORY_URL_ZOOM)
        : undefined;
    return {
      kind: 'factory',
      gx: hasCoords ? clampInt(gxNum, -MAX_FACTORY_GRID_COORD, MAX_FACTORY_GRID_COORD) : 0,
      gz: hasCoords ? clampInt(gzNum, -MAX_FACTORY_GRID_COORD, MAX_FACTORY_GRID_COORD) : 0,
      hasCoords,
      visualTheme,
      ...(zoom !== undefined ? { zoom } : {}),
      ...(openBlueprintLibrary ? { openBlueprintLibrary: true } : {}),
    };
  }

  if (head === 'zoom' || head === 'universe' || head === 'cosmos' || head === 'space') {
    const resolved = resolveZoomLevelToken(tokens[1]);
    return {
      kind: 'zoom',
      bandId: resolved.bandId,
      logMeters: resolved.logMeters,
      hasLevel: resolved.hasLevel,
      isExactBand: resolved.isExactBand,
    };
  }

  if (head === 'forest') {
    const maybeSub = tokens[1] ? FOREST_SUBMODE_ALIASES[normalizeTokenKey(tokens[1])] : undefined;
    if (maybeSub) {
      const xNum = parseFiniteNumber(tokens[2]);
      const zNum = parseFiniteNumber(tokens[3]);
      const hasCoords = xNum !== null && zNum !== null;
      const zoomNum = hasCoords ? parseFiniteNumber(tokens[4]) : null;
      const zoom =
        zoomNum !== null && zoomNum > 0
          ? clampZoom(zoomNum, MIN_FOREST_URL_ZOOM, MAX_FOREST_URL_ZOOM)
          : undefined;
      return {
        kind: 'forest',
        subMode: maybeSub,
        x: hasCoords ? clampInt(xNum, -MAX_FOREST_LOCAL_COORD, MAX_FOREST_LOCAL_COORD) : 0,
        z: hasCoords
          ? clampInt(zNum, -MAX_FOREST_LOCAL_COORD, MAX_FOREST_LOCAL_COORD)
          : maybeSub === 'sanctuary'
            ? 4
            : 0,
        hasCoords,
        ...(zoom !== undefined ? { zoom } : {}),
      };
    }
    const xNum = parseFiniteNumber(tokens[1]);
    const zNum = parseFiniteNumber(tokens[2]);
    const hasCoords = xNum !== null && zNum !== null;
    const zoomNum = hasCoords ? parseFiniteNumber(tokens[3]) : null;
    const zoom =
      zoomNum !== null && zoomNum > 0
        ? clampZoom(zoomNum, MIN_FOREST_URL_ZOOM, MAX_FOREST_URL_ZOOM)
        : undefined;
    return {
      kind: 'forest',
      subMode: 'sanctuary',
      x: hasCoords ? clampInt(xNum, -MAX_FOREST_LOCAL_COORD, MAX_FOREST_LOCAL_COORD) : 0,
      z: hasCoords ? clampInt(zNum, -MAX_FOREST_LOCAL_COORD, MAX_FOREST_LOCAL_COORD) : 4,
      hasCoords,
      ...(zoom !== undefined ? { zoom } : {}),
    };
  }

  const directForestSub = FOREST_SUBMODE_ALIASES[head];
  if (directForestSub) {
    const xNum = parseFiniteNumber(tokens[1]);
    const zNum = parseFiniteNumber(tokens[2]);
    const hasCoords = xNum !== null && zNum !== null;
    const zoomNum = hasCoords ? parseFiniteNumber(tokens[3]) : null;
    const zoom =
      zoomNum !== null && zoomNum > 0
        ? clampZoom(zoomNum, MIN_FOREST_URL_ZOOM, MAX_FOREST_URL_ZOOM)
        : undefined;
    return {
      kind: 'forest',
      subMode: directForestSub,
      x: hasCoords ? clampInt(xNum, -MAX_FOREST_LOCAL_COORD, MAX_FOREST_LOCAL_COORD) : 0,
      z: hasCoords
        ? clampInt(zNum, -MAX_FOREST_LOCAL_COORD, MAX_FOREST_LOCAL_COORD)
        : directForestSub === 'sanctuary'
          ? 4
          : 0,
      hasCoords,
      ...(zoom !== undefined ? { zoom } : {}),
    };
  }

  return null;
}

/**
 * Formats a CapyGame route into a compact, human-readable URL hash fragment.
 */
export function formatUrlHashRoute(route: UrlHashRoute): string {
  if (route.kind === 'simlab') {
    if (route.suiteId && route.testSlug) {
      return `#simlab,${route.suiteId},${route.testSlug}`;
    }
    if (route.suiteId) {
      return `#simlab,${route.suiteId}`;
    }
    return '#simlab';
  }

  if (route.kind === 'factory') {
    const gx = clampInt(route.gx, -MAX_FACTORY_GRID_COORD, MAX_FACTORY_GRID_COORD);
    const gz = clampInt(route.gz, -MAX_FACTORY_GRID_COORD, MAX_FACTORY_GRID_COORD);
    const zoomSuffix =
      typeof route.zoom === 'number' && Number.isFinite(route.zoom) && route.zoom > 0
        ? `,${formatZoomToken(route.zoom, MIN_FACTORY_URL_ZOOM, MAX_FACTORY_URL_ZOOM)}`
        : '';
    if (route.openBlueprintLibrary) {
      const bpPrefix = route.visualTheme === 'bio' ? '#capytorio,blueprint' : '#blueprint';
      return route.hasCoords ? `${bpPrefix},${gx},${gz}${zoomSuffix}` : bpPrefix;
    }
    const prefix = route.visualTheme === 'bio' ? '#capytorio' : '#factory';
    return `${prefix},${gx},${gz}${zoomSuffix}`;
  }

  if (route.kind === 'zoom') {
    const resolved = resolveUniverseBandForLogMeters(route.logMeters);
    if (route.isExactBand || resolved.isExactBand) {
      return `#zoom,${resolved.bandId}`;
    }
    const rounded = normalizeZero(Math.round(route.logMeters * 100) / 100);
    return `#zoom,${rounded}`;
  }

  const x = clampInt(route.x, -MAX_FOREST_LOCAL_COORD, MAX_FOREST_LOCAL_COORD);
  const z = clampInt(route.z, -MAX_FOREST_LOCAL_COORD, MAX_FOREST_LOCAL_COORD);
  const zoomSuffix =
    typeof route.zoom === 'number' && Number.isFinite(route.zoom) && route.zoom > 0
      ? `,${formatZoomToken(route.zoom, MIN_FOREST_URL_ZOOM, MAX_FOREST_URL_ZOOM)}`
      : '';
  if (route.subMode === 'sanctuary') {
    return `#forest,${x},${z}${zoomSuffix}`;
  }
  return `#forest,${route.subMode},${x},${z}${zoomSuffix}`;
}

export const LAST_ROUTE_STORAGE_KEY = 'capy_game_last_route_v1';
export const LAST_ROUTE_COOKIE_NAME = 'capy_last_route';
const LAST_ROUTE_COOKIE_MAX_AGE_SEC = 60 * 60 * 24 * 365;

export interface LocationStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface LocationStorageBackend {
  local?: LocationStorageLike | null;
  session?: LocationStorageLike | null;
  readCookie?: () => string;
  writeCookie?: (cookieString: string) => void;
  isHttps?: boolean;
}

function getDefaultStorageBackend(): LocationStorageBackend {
  let local: LocationStorageLike | null = null;
  let session: LocationStorageLike | null = null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      local = window.localStorage;
    }
  } catch {
    local = null;
  }
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      session = window.sessionStorage;
    }
  } catch {
    session = null;
  }
  const isHttps =
    typeof window !== 'undefined' &&
    typeof window.location?.protocol === 'string' &&
    window.location.protocol === 'https:';
  return {
    local,
    session,
    isHttps,
    readCookie: () => {
      if (typeof document === 'undefined') return '';
      try {
        return document.cookie || '';
      } catch {
        return '';
      }
    },
    writeCookie: (cookieString: string) => {
      if (typeof document === 'undefined') return;
      try {
        document.cookie = cookieString;
      } catch {
        // Ignore cookie write errors in restricted iframes
      }
    },
  };
}

function readCookieValue(rawCookie: string, name: string): string | null {
  if (!rawCookie) return null;
  const parts = rawCookie.split(';');
  const prefix = `${name}=`;
  for (let i = 0; i < parts.length; i++) {
    const trimmed = parts[i].trim();
    if (trimmed.startsWith(prefix)) {
      const encoded = trimmed.slice(prefix.length);
      try {
        return decodeURIComponent(encoded);
      } catch {
        return encoded;
      }
    }
  }
  return null;
}

function buildCookieAttributes(isHttps: boolean | undefined, maxAgeSec: number): string {
  const sameSite = isHttps ? 'SameSite=None; Secure' : 'SameSite=Lax';
  return `path=/; max-age=${maxAgeSec}; ${sameSite}`;
}

export function isSurfaceUrlHashRoute(route: UrlHashRoute | null): boolean {
  return (
    route !== null &&
    (route.kind === 'factory' || route.kind === 'forest' || route.kind === 'simlab')
  );
}

export function readCurrentWindowHashRoute(): UrlHashRoute | null {
  if (typeof window === 'undefined') return null;
  try {
    return parseUrlHashRoute(window.location.hash);
  } catch {
    return null;
  }
}

/**
 * Persists a canonical route string (e.g. `#factory,24,-15`, `#zoom,planet`, `#forest,0,4`)
 * across `localStorage`, `sessionStorage`, and a lightweight fallback cookie so reloads inside
 * cross-origin preview iframes restore the exact last location even when the host resets the URL.
 */
export function persistLocationRoute(
  routeOrHash: UrlHashRoute | string,
  backend?: LocationStorageBackend
): string | null {
  const parsed =
    typeof routeOrHash === 'string' ? parseUrlHashRoute(routeOrHash) : routeOrHash;
  if (!parsed || parsed.kind === 'simlab') return null;
  const routeToPersist: UrlHashRoute =
    parsed.kind === 'factory' && parsed.openBlueprintLibrary
      ? {
          kind: 'factory',
          gx: parsed.gx,
          gz: parsed.gz,
          hasCoords: parsed.hasCoords,
          ...(parsed.zoom !== undefined ? { zoom: parsed.zoom } : {}),
          ...(parsed.visualTheme ? { visualTheme: parsed.visualTheme } : {}),
        }
      : parsed;
  const canonical = formatUrlHashRoute(routeToPersist);
  const store = backend ?? getDefaultStorageBackend();

  if (store.local) {
    try {
      store.local.setItem(LAST_ROUTE_STORAGE_KEY, canonical);
    } catch {
      // Ignore storage quota / third-party frame restrictions
    }
  }
  if (store.session) {
    try {
      store.session.setItem(LAST_ROUTE_STORAGE_KEY, canonical);
    } catch {
      // Ignore sessionStorage restrictions
    }
  }
  if (store.writeCookie) {
    try {
      const attrs = buildCookieAttributes(store.isHttps, LAST_ROUTE_COOKIE_MAX_AGE_SEC);
      store.writeCookie(`${LAST_ROUTE_COOKIE_NAME}=${encodeURIComponent(canonical)}; ${attrs}`);
    } catch {
      // Ignore cookie write errors
    }
  }
  return canonical;
}

/**
 * Reads the last saved location route from `localStorage` -> `sessionStorage` -> cookie,
 * validating it strictly through `parseUrlHashRoute`.
 */
export function readPersistedLocationRoute(
  backend?: LocationStorageBackend
): UrlHashRoute | null {
  const store = backend ?? getDefaultStorageBackend();

  if (store.local) {
    try {
      const raw = store.local.getItem(LAST_ROUTE_STORAGE_KEY);
      const parsed = parseUrlHashRoute(raw);
      if (parsed) return parsed;
    } catch {
      // Fall through to sessionStorage
    }
  }

  if (store.session) {
    try {
      const raw = store.session.getItem(LAST_ROUTE_STORAGE_KEY);
      const parsed = parseUrlHashRoute(raw);
      if (parsed) return parsed;
    } catch {
      // Fall through to cookie
    }
  }

  if (store.readCookie) {
    try {
      const rawCookie = store.readCookie();
      const rawValue = readCookieValue(rawCookie, LAST_ROUTE_COOKIE_NAME);
      const parsed = parseUrlHashRoute(rawValue);
      if (parsed) return parsed;
    } catch {
      // Ignore cookie read errors
    }
  }

  return null;
}

/**
 * Clears the persisted location route across all storage tiers (e.g. when resetting save progress).
 */
export function clearPersistedLocationRoute(backend?: LocationStorageBackend): void {
  const store = backend ?? getDefaultStorageBackend();

  if (store.local) {
    try {
      store.local.removeItem(LAST_ROUTE_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  if (store.session) {
    try {
      store.session.removeItem(LAST_ROUTE_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  if (store.writeCookie) {
    try {
      const attrs = buildCookieAttributes(store.isHttps, 0);
      store.writeCookie(`${LAST_ROUTE_COOKIE_NAME}=; ${attrs}`);
    } catch {
      // Ignore cookie errors
    }
  }
}

/**
 * Resolves the startup route with hybrid precedence:
 * 1. Explicit URL fragment (`window.location.hash`) always wins if valid.
 * 2. Otherwise, restores the persisted route from browser storage (`localStorage` -> `sessionStorage` -> cookie).
 * 3. Otherwise, returns `null` so the app uses its default boot experience.
 */
export function resolveInitialLocationRoute(
  rawHash?: string | null,
  backend?: LocationStorageBackend
): { route: UrlHashRoute | null; source: 'hash' | 'storage' | 'none' } {
  const hashCandidate =
    rawHash !== undefined
      ? rawHash
      : typeof window !== 'undefined'
        ? (() => {
            try {
              return window.location.hash;
            } catch {
              return '';
            }
          })()
        : '';

  const fromHash = parseUrlHashRoute(hashCandidate);
  if (fromHash) {
    return { route: fromHash, source: 'hash' };
  }

  const fromStorage = readPersistedLocationRoute(backend);
  if (fromStorage) {
    return { route: fromStorage, source: 'storage' };
  }

  return { route: null, source: 'none' };
}

/**
 * Reads the initial route for the current window, respecting `?skip_cosmic=1`
 * (an explicit URL hash still overrides everything, while bare `?skip_cosmic=1` skips stored zoom routes).
 */
export function readInitialLocationRoute(
  options?: { ignoreStorageWhenSkipCosmic?: boolean }
): UrlHashRoute | null {
  const fromHash = readCurrentWindowHashRoute();
  if (fromHash) return fromHash;

  if (options?.ignoreStorageWhenSkipCosmic !== false && typeof window !== 'undefined') {
    try {
      if (new URLSearchParams(window.location.search).get('skip_cosmic') === '1') {
        return null;
      }
    } catch {
      // Ignore query parsing errors
    }
  }

  return readPersistedLocationRoute();
}

