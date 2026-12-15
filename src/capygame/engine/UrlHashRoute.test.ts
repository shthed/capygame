import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  MAX_UNIVERSE_LOG_METERS,
  MIN_UNIVERSE_LOG_METERS,
  UNIVERSE_SCALE_BANDS,
} from '../types';
import {
  LAST_ROUTE_COOKIE_NAME,
  LAST_ROUTE_STORAGE_KEY,
  clearPersistedLocationRoute,
  formatUrlHashRoute,
  isSurfaceUrlHashRoute,
  parseUrlHashRoute,
  persistLocationRoute,
  readPersistedLocationRoute,
  resolveInitialLocationRoute,
  resolveUniverseBandForLogMeters,
  type LocationStorageBackend,
  type LocationStorageLike,
} from './UrlHashRoute';
import { NativeBridge } from '../../services/NativeBridge';

function createMemoryStorage(): LocationStorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => (map.has(key) ? map.get(key)! : null),
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

function createThrowingStorage(): LocationStorageLike {
  return {
    getItem: () => {
      throw new Error('SecurityError: storage blocked');
    },
    setItem: () => {
      throw new Error('SecurityError: storage blocked');
    },
    removeItem: () => {
      throw new Error('SecurityError: storage blocked');
    },
  };
}

describe('UrlHashRoute', () => {
  it('parses and formats factory routes including /#factory,0,0, #capytorio bio theme, and signed grid coordinates', () => {
    const home = parseUrlHashRoute('#factory,0,0');
    assert.deepEqual(home, {
      kind: 'factory',
      gx: 0,
      gz: 0,
      hasCoords: true,
      visualTheme: 'classic',
    });
    assert.equal(formatUrlHashRoute(home!), '#factory,0,0');
    assert.equal(isSurfaceUrlHashRoute(home), true);

    const slashPrefixed = parseUrlHashRoute('#/factory,24,-15');
    assert.deepEqual(slashPrefixed, {
      kind: 'factory',
      gx: 24,
      gz: -15,
      hasCoords: true,
      visualTheme: 'classic',
    });
    assert.equal(formatUrlHashRoute(slashPrefixed!), '#factory,24,-15');

    const bare = parseUrlHashRoute('#factory');
    assert.deepEqual(bare, {
      kind: 'factory',
      gx: 0,
      gz: 0,
      hasCoords: false,
      visualTheme: 'classic',
    });
    assert.equal(formatUrlHashRoute(bare!), '#factory,0,0');

    const capytorioBio = parseUrlHashRoute('#capytorio,-120,45');
    assert.deepEqual(capytorioBio, {
      kind: 'factory',
      gx: -120,
      gz: 45,
      hasCoords: true,
      visualTheme: 'bio',
    });
    assert.equal(formatUrlHashRoute(capytorioBio!), '#capytorio,-120,45');

    const bareCapytorio = parseUrlHashRoute('#capytorio');
    assert.deepEqual(bareCapytorio, {
      kind: 'factory',
      gx: 0,
      gz: 0,
      hasCoords: false,
      visualTheme: 'bio',
    });
    assert.equal(formatUrlHashRoute(bareCapytorio!), '#capytorio,0,0');

    const slashSep = parseUrlHashRoute('#factory/8/-3');
    assert.deepEqual(slashSep, {
      kind: 'factory',
      gx: 8,
      gz: -3,
      hasCoords: true,
      visualTheme: 'classic',
    });

    const clamped = parseUrlHashRoute('#factory,999999,-999999');
    assert.deepEqual(clamped, {
      kind: 'factory',
      gx: 100000,
      gz: -100000,
      hasCoords: true,
      visualTheme: 'classic',
    });

    const negZero = parseUrlHashRoute('#factory,-0,-0.2');
    assert.deepEqual(negZero, {
      kind: 'factory',
      gx: 0,
      gz: 0,
      hasCoords: true,
      visualTheme: 'classic',
    });
    assert.equal(Object.is(negZero!.gx, -0), false);
    assert.equal(Object.is(negZero!.gz, -0), false);
  });

  it('parses and formats infinite zoom routes by band id, friendly alias, and numeric log10 meters', () => {
    const planet = parseUrlHashRoute('#zoom,planet');
    assert.ok(planet && planet.kind === 'zoom');
    assert.equal(planet.bandId, 'planet');
    assert.equal(planet.logMeters, 7.1);
    assert.equal(planet.hasLevel, true);
    assert.equal(formatUrlHashRoute(planet), '#zoom,planet');
    assert.equal(isSurfaceUrlHashRoute(planet), false);

    const galaxy = parseUrlHashRoute('#zoom,galaxy');
    assert.ok(galaxy && galaxy.kind === 'zoom');
    assert.equal(galaxy.bandId, 'galaxy');
    assert.equal(galaxy.logMeters, 21.0);
    assert.equal(formatUrlHashRoute(galaxy), '#zoom,galaxy');

    const hyphenBand = parseUrlHashRoute('#zoom,cosmic-web');
    assert.ok(hyphenBand && hyphenBand.kind === 'zoom');
    assert.equal(hyphenBand.bandId, 'cosmic_web');
    assert.equal(formatUrlHashRoute(hyphenBand), '#zoom,cosmic_web');

    const aliasDna = parseUrlHashRoute('#zoom,dna');
    assert.ok(aliasDna && aliasDna.kind === 'zoom');
    assert.equal(aliasDna.bandId, 'dna_molecules');
    assert.equal(formatUrlHashRoute(aliasDna), '#zoom,dna_molecules');

    const aliasPlanck = parseUrlHashRoute('#zoom,planck');
    assert.ok(aliasPlanck && aliasPlanck.kind === 'zoom');
    assert.equal(aliasPlanck.bandId, 'planck_quantum_foam');
    assert.equal(aliasPlanck.logMeters, MIN_UNIVERSE_LOG_METERS);

    const numericExact = parseUrlHashRoute('#zoom,7.1');
    assert.ok(numericExact && numericExact.kind === 'zoom');
    assert.equal(numericExact.bandId, 'planet');
    assert.equal(formatUrlHashRoute(numericExact), '#zoom,planet');

    const numericBetweenBands = parseUrlHashRoute('#zoom,15.2');
    assert.ok(numericBetweenBands && numericBetweenBands.kind === 'zoom');
    assert.equal(numericBetweenBands.logMeters, 15.2);
    assert.equal(numericBetweenBands.isExactBand, false);
    assert.equal(formatUrlHashRoute(numericBetweenBands), '#zoom,15.2');

    const bareZoom = parseUrlHashRoute('#zoom');
    assert.ok(bareZoom && bareZoom.kind === 'zoom');
    assert.equal(bareZoom.bandId, 'multiverse');
    assert.equal(bareZoom.logMeters, MAX_UNIVERSE_LOG_METERS);
    assert.equal(bareZoom.hasLevel, false);

    const clampedHigh = parseUrlHashRoute('#zoom,999');
    assert.ok(clampedHigh && clampedHigh.kind === 'zoom');
    assert.equal(clampedHigh.logMeters, MAX_UNIVERSE_LOG_METERS);

    const clampedLow = parseUrlHashRoute('#zoom,-999');
    assert.ok(clampedLow && clampedLow.kind === 'zoom');
    assert.equal(clampedLow.logMeters, MIN_UNIVERSE_LOG_METERS);
  });

  it('round-trips every UNIVERSE_SCALE_BANDS id cleanly', () => {
    for (const band of UNIVERSE_SCALE_BANDS) {
      const parsed = parseUrlHashRoute(`#zoom,${band.id}`);
      assert.ok(parsed && parsed.kind === 'zoom', `Expected zoom route for ${band.id}`);
      assert.equal(parsed.bandId, band.id);
      assert.equal(parsed.logMeters, band.logMeters);
      assert.equal(formatUrlHashRoute(parsed), `#zoom,${band.id}`);
      const resolved = resolveUniverseBandForLogMeters(band.logMeters);
      assert.equal(resolved.bandId, band.id);
      assert.equal(resolved.isExactBand, true);
    }
  });

  it('parses and formats forest routes including sub-modes, coordinates, and direct aliases', () => {
    const bareForest = parseUrlHashRoute('#forest');
    assert.deepEqual(bareForest, {
      kind: 'forest',
      subMode: 'sanctuary',
      x: 0,
      z: 4,
      hasCoords: false,
    });
    assert.equal(formatUrlHashRoute(bareForest!), '#forest,0,4');
    assert.equal(isSurfaceUrlHashRoute(bareForest), true);

    const forestCoords = parseUrlHashRoute('#forest,18,-22');
    assert.deepEqual(forestCoords, {
      kind: 'forest',
      subMode: 'sanctuary',
      x: 18,
      z: -22,
      hasCoords: true,
    });
    assert.equal(formatUrlHashRoute(forestCoords!), '#forest,18,-22');

    const spore = parseUrlHashRoute('#forest,spore');
    assert.deepEqual(spore, {
      kind: 'forest',
      subMode: 'spore',
      x: 0,
      z: 0,
      hasCoords: false,
    });
    assert.equal(formatUrlHashRoute(spore!), '#forest,spore,0,0');

    const runnerCoords = parseUrlHashRoute('#forest,runner,6,-14');
    assert.deepEqual(runnerCoords, {
      kind: 'forest',
      subMode: 'runner',
      x: 6,
      z: -14,
      hasCoords: true,
    });
    assert.equal(formatUrlHashRoute(runnerCoords!), '#forest,runner,6,-14');

    const directAlias = parseUrlHashRoute('#fallguys,-4,12');
    assert.deepEqual(directAlias, {
      kind: 'forest',
      subMode: 'fallguys',
      x: -4,
      z: 12,
      hasCoords: true,
    });
    assert.equal(formatUrlHashRoute(directAlias!), '#forest,fallguys,-4,12');

    const clampedForest = parseUrlHashRoute('#forest,999,-999');
    assert.deepEqual(clampedForest, {
      kind: 'forest',
      subMode: 'sanctuary',
      x: 240,
      z: -240,
      hasCoords: true,
    });
  });

  it('returns null for empty, whitespace, or unrecognized hash fragments', () => {
    assert.equal(parseUrlHashRoute(''), null);
    assert.equal(parseUrlHashRoute('#'), null);
    assert.equal(parseUrlHashRoute('#/'), null);
    assert.equal(parseUrlHashRoute(null), null);
    assert.equal(parseUrlHashRoute(undefined), null);
    assert.equal(parseUrlHashRoute('#unknown_route,1,2'), null);
  });

  it('enforces hybrid precedence: explicit URL hash overrides persisted storage, empty hash restores storage', () => {
    const local = createMemoryStorage();
    const session = createMemoryStorage();
    let cookieJar = '';
    const backend: LocationStorageBackend = {
      local,
      session,
      isHttps: true,
      readCookie: () => cookieJar,
      writeCookie: (val) => {
        cookieJar = val;
      },
    };

    const saved = persistLocationRoute('#factory,32,-18', backend);
    assert.equal(saved, '#factory,32,-18');
    assert.equal(local.getItem(LAST_ROUTE_STORAGE_KEY), '#factory,32,-18');
    assert.equal(session.getItem(LAST_ROUTE_STORAGE_KEY), '#factory,32,-18');
    assert.match(cookieJar, new RegExp(`^${LAST_ROUTE_COOKIE_NAME}=`));
    assert.match(cookieJar, /SameSite=None; Secure/);

    // Empty hash (e.g. AI Studio preview iframe reload) restores persisted Factory location
    const fromReload = resolveInitialLocationRoute('', backend);
    assert.equal(fromReload.source, 'storage');
    assert.deepEqual(fromReload.route, {
      kind: 'factory',
      gx: 32,
      gz: -18,
      hasCoords: true,
      visualTheme: 'classic',
    });

    // Explicit URL hash always overrides persisted storage
    const fromExplicitHash = resolveInitialLocationRoute('#zoom,galaxy', backend);
    assert.equal(fromExplicitHash.source, 'hash');
    assert.ok(fromExplicitHash.route && fromExplicitHash.route.kind === 'zoom');
    assert.equal(fromExplicitHash.route.bandId, 'galaxy');

    // Clearing removes persisted route across all tiers
    clearPersistedLocationRoute(backend);
    assert.equal(local.getItem(LAST_ROUTE_STORAGE_KEY), null);
    assert.equal(session.getItem(LAST_ROUTE_STORAGE_KEY), null);
    assert.match(cookieJar, /max-age=0/);
    cookieJar = '';
    assert.deepEqual(resolveInitialLocationRoute('', backend), { route: null, source: 'none' });
  });

  it('cascades cleanly from localStorage to sessionStorage to cookie when restricted or corrupted', () => {
    const session = createMemoryStorage();
    let cookieJar = '';

    // localStorage throws, sessionStorage works
    const sessionFallbackBackend: LocationStorageBackend = {
      local: createThrowingStorage(),
      session,
      isHttps: false,
      readCookie: () => cookieJar,
      writeCookie: (val) => {
        cookieJar = val;
      },
    };
    persistLocationRoute('#forest,spore,14,-6', sessionFallbackBackend);
    const fromSession = readPersistedLocationRoute(sessionFallbackBackend);
    assert.deepEqual(fromSession, {
      kind: 'forest',
      subMode: 'spore',
      x: 14,
      z: -6,
      hasCoords: true,
    });
    assert.match(cookieJar, /SameSite=Lax/);

    // Both localStorage and sessionStorage throw -> falls back to cookie
    const cookieOnlyBackend: LocationStorageBackend = {
      local: createThrowingStorage(),
      session: createThrowingStorage(),
      isHttps: true,
      readCookie: () => `${LAST_ROUTE_COOKIE_NAME}=${encodeURIComponent('#zoom,15.2')}`,
      writeCookie: (val) => {
        cookieJar = val;
      },
    };
    const fromCookie = readPersistedLocationRoute(cookieOnlyBackend);
    assert.ok(fromCookie && fromCookie.kind === 'zoom');
    assert.equal(fromCookie.logMeters, 15.2);

    // Corrupted values in localStorage fall through safely to valid sessionStorage
    const corruptedLocal = createMemoryStorage();
    corruptedLocal.setItem(LAST_ROUTE_STORAGE_KEY, 'not-a-valid-route');
    const recoveryBackend: LocationStorageBackend = {
      local: corruptedLocal,
      session,
      readCookie: () => '',
    };
    assert.deepEqual(readPersistedLocationRoute(recoveryBackend), {
      kind: 'forest',
      subMode: 'spore',
      x: 14,
      z: -6,
      hasCoords: true,
    });
  });

  it('wires URL fragment direct boot, browser storage persistence, and chunk hygiene cleanly', () => {
    const viewSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/capygame/components/CapyGameView.tsx'),
      'utf8'
    );
    const managerSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/capygame/engine/PlayStyleManager.ts'),
      'utf8'
    );
    const progressionSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/capygame/services/ProgressionService.ts'),
      'utf8'
    );
    const viteSrc = fs.readFileSync(path.resolve(process.cwd(), 'vite.config.ts'), 'utf8');

    assert.match(viewSrc, /readInitialLocationRoute\(/);
    assert.match(viewSrc, /persistLocationRoute\(/);
    assert.match(viewSrc, /window\.history\.replaceState\(window\.history\.state,\s*'',\s*nextUrl\)/);
    assert.match(viewSrc, /addEventListener\('hashchange',\s*handleHashChange\)/);
    assert.match(viewSrc, /addEventListener\('pagehide',\s*handlePageLeaveFlushHash\)/);
    assert.match(viewSrc, /removeEventListener\('hashchange',\s*handleHashChange\)/);
    assert.match(managerSrc, /readInitialLocationRoute\(/);
    assert.match(managerSrc, /public applyUrlHashRoute\(/);
    assert.match(managerSrc, /public getCurrentUrlHashRoute\(/);
    assert.match(managerSrc, /public setCapytorioLocation\(/);
    assert.match(progressionSrc, /clearPersistedLocationRoute\(\)/);
    assert.match(progressionSrc, /clearPersistedGameWindowState\(\)/);
    assert.match(viteSrc, /\/src\/capygame\/engine\/UrlHashRoute\.ts/);
    assert.match(viteSrc, /\/src\/capygame\/engine\/WindowUiState\.ts/);
  });
});

describe('WindowUiState (Exact Game Window & Menu Persistence)', () => {
  it('persists and restores open Capypedia, Settings tab, Capytorio drawers, and tutorial state with sessionStorage fallback', async () => {
    const {
      WINDOW_STATE_STORAGE_KEY,
      clearPersistedGameWindowState,
      createDefaultPersistedGameWindowState,
      persistGameWindowState,
      readPersistedGameWindowState,
      sanitizePersistedGameWindowState,
      shouldSkipPersistedWindowRestore,
    } = await import('./WindowUiState');

    const localMap = new Map<string, string>();
    const sessionMap = new Map<string, string>();
    const backend = {
      localStorage: {
        getItem: (k: string) => localMap.get(k) ?? null,
        setItem: (k: string, v: string) => {
          localMap.set(k, v);
        },
        removeItem: (k: string) => {
          localMap.delete(k);
        },
      },
      sessionStorage: {
        getItem: (k: string) => sessionMap.get(k) ?? null,
        setItem: (k: string, v: string) => {
          sessionMap.set(k, v);
        },
        removeItem: (k: string) => {
          sessionMap.delete(k);
        },
      },
    };

    // 1. Open Capypedia on a specific entry & category filter
    const pediaState = {
      ...createDefaultPersistedGameWindowState(123456),
      isPediaOpen: true,
      pediaEntryId: 'capytorio_tutorials',
      pediaCategory: 'guide' as const,
      isTopBarVisible: true,
    };
    assert.equal(persistGameWindowState(pediaState, backend), true);
    assert.ok(localMap.has(WINDOW_STATE_STORAGE_KEY));
    assert.ok(sessionMap.has(WINDOW_STATE_STORAGE_KEY));

    const restoredPedia = readPersistedGameWindowState(backend);
    assert.equal(restoredPedia?.isPediaOpen, true);
    assert.equal(restoredPedia?.pediaEntryId, 'capytorio_tutorials');
    assert.equal(restoredPedia?.pediaCategory, 'guide');
    assert.equal(restoredPedia?.isTopBarVisible, true);

    // 2. Fallback to sessionStorage if localStorage is cleared
    localMap.clear();
    const fromSession = readPersistedGameWindowState(backend);
    assert.equal(fromSession?.isPediaOpen, true);
    assert.equal(fromSession?.pediaEntryId, 'capytorio_tutorials');

    // 3. Open Capytorio Inspect drawer preserves exact inspected tile coordinates
    const inspectState = {
      ...createDefaultPersistedGameWindowState(222222),
      capytorioDrawerTab: 'inspect' as const,
      inspectedTileGx: 17,
      inspectedTileGz: -42,
      capytorioCraftGroup: 'production',
      selectedCraftRecipeId: 'boiler',
      activeTutorialId: 'capytorio_controls_basics',
      activeTutorialStepIndex: 2,
    };
    persistGameWindowState(inspectState, backend);
    const restoredInspect = readPersistedGameWindowState(backend);
    assert.equal(restoredInspect?.capytorioDrawerTab, 'inspect');
    assert.equal(restoredInspect?.inspectedTileGx, 17);
    assert.equal(restoredInspect?.inspectedTileGz, -42);
    assert.equal(restoredInspect?.selectedCraftRecipeId, 'boiler');
    assert.equal(restoredInspect?.activeTutorialId, 'capytorio_controls_basics');
    assert.equal(restoredInspect?.activeTutorialStepIndex, 2);

    // 4. Mutual-exclusion & corrupt input sanitization
    const sanitizedConflict = sanitizePersistedGameWindowState({
      version: 1,
      isPediaOpen: true,
      isSettingsOpen: true,
      isMenuOpen: true,
      capytorioDrawerTab: 'inventory',
      pediaEntryId: '<script>bad</script>',
      settingsTab: 'invalid_tab',
    });
    assert.equal(sanitizedConflict?.isPediaOpen, true);
    assert.equal(sanitizedConflict?.isSettingsOpen, false);
    assert.equal(sanitizedConflict?.isMenuOpen, false);
    assert.equal(sanitizedConflict?.capytorioDrawerTab, 'none');
    assert.equal(sanitizedConflict?.pediaEntryId, 'about');
    assert.equal(sanitizedConflict?.settingsTab, 'gameplay');

    // Inspect drawer without coordinates downgrades cleanly to 'none'
    const missingCoords = sanitizePersistedGameWindowState({
      version: 1,
      capytorioDrawerTab: 'inspect',
      inspectedTileGx: null,
      inspectedTileGz: null,
    });
    assert.equal(missingCoords?.capytorioDrawerTab, 'none');

    // 3b. Map Search actions (default compact mode), Remote View, Graphs, and boarded UFO flight state persist cleanly
    const defaultWin = createDefaultPersistedGameWindowState(300000);
    assert.equal(defaultWin.capytorioMapSearchMode, 'compact');
    assert.equal(defaultWin.ufoBoarded, false);

    const searchAndUfoState = {
      ...createDefaultPersistedGameWindowState(333333),
      isCapytorioMapSearchOpen: true,
      capytorioMapSearchMode: 'minimized' as const,
      capytorioMapSearchQuery: 'Crude oil',
      capytorioMapSearchCategory: 'resource' as const,
      capytorioMapSearchActiveResultId: 'res:crude_oil:120,-84',
      capytorioMapSearchSelectedGroupKey: 'bld:assembling_machine_1',
      isCapytorioRemoteViewOpen: true,
      isCapytorioGraphsOpen: true,
      ufoBoarded: true,
      ufoSiteId: 'capytorio' as const,
      ufoAirPosX: 1450.25,
      ufoAirPosY: 620.5,
      ufoAirPosZ: -310.75,
      ufoAirYaw: 1.25,
    };
    persistGameWindowState(searchAndUfoState, backend);
    const restoredSearchUfo = readPersistedGameWindowState(backend);
    assert.equal(restoredSearchUfo?.isCapytorioMapSearchOpen, true);
    assert.equal(restoredSearchUfo?.capytorioMapSearchMode, 'minimized');
    assert.equal(restoredSearchUfo?.capytorioMapSearchQuery, 'Crude oil');
    assert.equal(restoredSearchUfo?.capytorioMapSearchCategory, 'resource');
    assert.equal(restoredSearchUfo?.capytorioMapSearchActiveResultId, 'res:crude_oil:120,-84');
    assert.equal(restoredSearchUfo?.capytorioMapSearchSelectedGroupKey, 'bld:assembling_machine_1');
    assert.equal(restoredSearchUfo?.isCapytorioRemoteViewOpen, true);
    assert.equal(restoredSearchUfo?.isCapytorioGraphsOpen, true);
    assert.equal(restoredSearchUfo?.ufoBoarded, true);
    assert.equal(restoredSearchUfo?.ufoSiteId, 'capytorio');
    assert.equal(restoredSearchUfo?.ufoAirPosX, 1450.25);
    assert.equal(restoredSearchUfo?.ufoAirPosY, 620.5);
    assert.equal(restoredSearchUfo?.ufoAirPosZ, -310.75);
    assert.equal(restoredSearchUfo?.ufoAirYaw, 1.25);

    // Corrupt or incomplete UFO state sanitizes cleanly back to unboarded
    const corruptUfo = sanitizePersistedGameWindowState({
      version: 1,
      ufoBoarded: true,
      ufoSiteId: 'capytorio',
      ufoAirPosX: Number.NaN,
      ufoAirPosY: 500,
      ufoAirPosZ: 0,
      capytorioMapSearchMode: 'bogus',
    });
    assert.equal(corruptUfo?.ufoBoarded, false);
    assert.equal(corruptUfo?.ufoSiteId, null);
    assert.equal(corruptUfo?.capytorioMapSearchMode, 'compact');

    // Error-simulation query flags skip persisted window restore
    assert.equal(shouldSkipPersistedWindowRestore('?simulate_error=1'), true);
    assert.equal(shouldSkipPersistedWindowRestore('?simulate_webgl_error=1'), true);
    assert.equal(shouldSkipPersistedWindowRestore('?mode=factory'), false);

    // Clear removes both stores
    clearPersistedGameWindowState(backend);
    assert.equal(readPersistedGameWindowState(backend), null);

    // Privacy policy Section 2 documents capy_game_window_state_v1
    const privacyHtml = fs.readFileSync(
      path.resolve(process.cwd(), 'public/privacy.html'),
      'utf8'
    );
    assert.ok(
      privacyHtml.includes('capy_game_window_state_v1'),
      'public/privacy.html Section 2 must document capy_game_window_state_v1'
    );
  });

  it('NativeBridge clears silent sentinel hashchange window when hash is unchanged and preserves it when hash changed', () => {
    const prevWindow = (globalThis as Record<string, unknown>).window;
    const historyStack: Array<{ state: unknown; hash: string }> = [
      { state: null, hash: '#forest' },
      { state: null, hash: '#capytorio' },
    ];
    let stackIdx = 1;

    const mockLocation = {
      get hash(): string {
        return historyStack[stackIdx].hash;
      },
      set hash(val: string) {
        historyStack[stackIdx].hash = val;
      },
      get href(): string {
        return `https://capyboop.com/${historyStack[stackIdx].hash}`;
      },
    };

    const mockWindow = {
      top: null as unknown,
      self: null as unknown,
      location: mockLocation,
      history: {
        get state(): unknown {
          return historyStack[stackIdx].state;
        },
        pushState(state: unknown, _title: string, url?: string | URL | null) {
          const hashMatch = typeof url === 'string' && url.includes('#') ? url.slice(url.indexOf('#')) : mockLocation.hash;
          historyStack.splice(stackIdx + 1, historyStack.length - stackIdx - 1, {
            state,
            hash: hashMatch,
          });
          stackIdx = historyStack.length - 1;
        },
        replaceState(state: unknown, _title: string, url?: string | URL | null) {
          const hashMatch = typeof url === 'string' && url.includes('#') ? url.slice(url.indexOf('#')) : mockLocation.hash;
          historyStack[stackIdx] = { state, hash: hashMatch };
        },
        back() {
          if (stackIdx > 0) {
            stackIdx--;
            NativeBridge.dispatchPopStateForTest();
          }
        },
      },
    };
    mockWindow.top = mockWindow;
    mockWindow.self = mockWindow;

    (globalThis as Record<string, unknown>).window = mockWindow;
    NativeBridge.resetForTest();
    try {
      // Case A: Modal opens & closes on #capytorio without changing hash -> popstate sees unchanged hash
      // and clears silent window immediately so an immediate real browser Back (#capytorio -> #forest) is NOT swallowed.
      NativeBridge.setBackModalOpen(true, () => {});
      assert.equal(NativeBridge.hasActiveBackSentinel(), true);
      NativeBridge.setBackModalOpen(false);
      assert.equal(NativeBridge.hasActiveBackSentinel(), false);
      assert.equal(mockLocation.hash, '#capytorio');

      // Immediate real browser Back within 300ms (#capytorio -> #forest)
      mockWindow.history.back();
      assert.equal(mockLocation.hash, '#forest');
      assert.equal(
        NativeBridge.consumeSilentSentinelHashchange(),
        false,
        'Real browser Back after hash-unchanged modal close must NOT be swallowed by stale 300ms sentinel window'
      );

      // Case B: Modal opens on #zoom,30.0, user switches mode to #forest (replaceState), then modal closes ->
      // history.back() pops sentinel to #zoom,30.0 (!== #forest), so consumeSilentSentinelHashchange() returns true once.
      historyStack.length = 0;
      historyStack.push({ state: null, hash: '#zoom,30.0' });
      stackIdx = 0;
      NativeBridge.setBackModalOpen(true, () => {});
      assert.equal(NativeBridge.hasActiveBackSentinel(), true);
      mockWindow.history.replaceState(mockWindow.history.state, '', 'https://capyboop.com/#forest');
      assert.equal(mockLocation.hash, '#forest');

      NativeBridge.setBackModalOpen(false);
      assert.equal(mockLocation.hash, '#zoom,30.0');
      assert.equal(
        NativeBridge.consumeSilentSentinelHashchange(),
        true,
        'Synthetic hashchange caused by popping sentinel after an in-modal mode switch MUST be absorbed once'
      );
      assert.equal(
        NativeBridge.consumeSilentSentinelHashchange(),
        false,
        'Silent sentinel flag must clear after being consumed once'
      );
    } finally {
      NativeBridge.resetForTest();
      if (prevWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = prevWindow;
      }
    }
  });

  it('parses, formats, treats as surface, and never persists transient #simlab deep-link routes', () => {
    assert.deepEqual(parseUrlHashRoute('#simlab'), { kind: 'simlab' });
    assert.deepEqual(parseUrlHashRoute('#simlab,fluid'), {
      kind: 'simlab',
      suiteId: 'fluid',
    });
    assert.deepEqual(parseUrlHashRoute('#simlab,railways-vehicles,elevated-rail-span'), {
      kind: 'simlab',
      suiteId: 'railways-vehicles',
      testSlug: 'elevated-rail-span',
    });
    assert.equal(formatUrlHashRoute({ kind: 'simlab' }), '#simlab');
    assert.equal(formatUrlHashRoute({ kind: 'simlab', suiteId: 'electric' }), '#simlab,electric');
    assert.equal(
      formatUrlHashRoute({ kind: 'simlab', suiteId: 'electric', testSlug: 'brownout' }),
      '#simlab,electric,brownout'
    );
    assert.equal(isSurfaceUrlHashRoute({ kind: 'simlab' }), true);

    const store = createMemoryStorage();
    const persisted = persistLocationRoute(
      { kind: 'simlab', suiteId: 'electric', testSlug: 'brownout' },
      { local: store, session: store }
    );
    assert.equal(persisted, null);
    assert.equal(store.getItem(LAST_ROUTE_STORAGE_KEY), null);
  });

  it('persists and round-trips view height (zoom) in #factory, #capytorio, #forest, and #zoom URLs while staying backward-compatible', () => {
    const factoryZoom = parseUrlHashRoute('#factory,186,-364,29.9');
    assert.deepEqual(factoryZoom, {
      kind: 'factory',
      gx: 186,
      gz: -364,
      hasCoords: true,
      visualTheme: 'classic',
      zoom: 29.9,
    });
    assert.equal(formatUrlHashRoute(factoryZoom!), '#factory,186,-364,29.9');

    const factoryClose = parseUrlHashRoute('#factory,-12,8,0.85');
    assert.deepEqual(factoryClose, {
      kind: 'factory',
      gx: -12,
      gz: 8,
      hasCoords: true,
      visualTheme: 'classic',
      zoom: 0.85,
    });
    assert.equal(formatUrlHashRoute(factoryClose!), '#factory,-12,8,0.85');

    const capytorioZoom = parseUrlHashRoute('#capytorio,-12,8,1.75');
    assert.deepEqual(capytorioZoom, {
      kind: 'factory',
      gx: -12,
      gz: 8,
      hasCoords: true,
      visualTheme: 'bio',
      zoom: 1.75,
    });
    assert.equal(formatUrlHashRoute(capytorioZoom!), '#capytorio,-12,8,1.75');

    const forestZoom = parseUrlHashRoute('#forest,14,-6,1.85');
    assert.deepEqual(forestZoom, {
      kind: 'forest',
      subMode: 'sanctuary',
      x: 14,
      z: -6,
      hasCoords: true,
      zoom: 1.85,
    });
    assert.equal(formatUrlHashRoute(forestZoom!), '#forest,14,-6,1.85');

    const forestSubZoom = parseUrlHashRoute('#forest,spore,14,-6,2.1');
    assert.deepEqual(forestSubZoom, {
      kind: 'forest',
      subMode: 'spore',
      x: 14,
      z: -6,
      hasCoords: true,
      zoom: 2.1,
    });
    assert.equal(formatUrlHashRoute(forestSubZoom!), '#forest,spore,14,-6,2.1');

    // Out-of-range zoom values clamp safely rather than failing to parse
    const clampedHigh = parseUrlHashRoute('#factory,0,0,9999999');
    assert.ok(clampedHigh && clampedHigh.kind === 'factory' && typeof clampedHigh.zoom === 'number');
    assert.ok(clampedHigh.zoom! <= 120000);

    // Exact #zoom precision keeps numeric logMeters instead of snapping aggressively to a nearby band
    const midZoom = parseUrlHashRoute('#zoom,1.25');
    assert.ok(midZoom && midZoom.kind === 'zoom');
    assert.equal(formatUrlHashRoute(midZoom!), '#zoom,1.25');

    // Persisting and reloading via storage preserves exact factory zoom and theme
    const store = createMemoryStorage();
    persistLocationRoute(factoryZoom!, { local: store, session: store });
    const reloaded = resolveInitialLocationRoute('', { local: store, session: store });
    assert.equal(reloaded.source, 'storage');
    assert.deepEqual(reloaded.route, factoryZoom);

    persistLocationRoute(capytorioZoom!, { local: store, session: store });
    const reloadedBio = resolveInitialLocationRoute('', { local: store, session: store });
    assert.equal(reloadedBio.source, 'storage');
    assert.deepEqual(reloadedBio.route, capytorioZoom);
  });

  it('parses, formats, persists, and wires #blueprint (classic mechanical) and #capytorio (bio) shortcuts', async () => {
    const bp = parseUrlHashRoute('#blueprint');
    assert.deepEqual(bp, {
      kind: 'factory',
      gx: 0,
      gz: 0,
      hasCoords: false,
      visualTheme: 'classic',
      openBlueprintLibrary: true,
    });
    assert.equal(formatUrlHashRoute(bp!), '#blueprint');
    assert.equal(isSurfaceUrlHashRoute(bp), true);

    assert.deepEqual(parseUrlHashRoute('#blueprints'), bp);
    assert.deepEqual(parseUrlHashRoute('#blueprint-library'), bp);
    assert.deepEqual(parseUrlHashRoute('#/blueprint'), bp);
    assert.deepEqual(parseUrlHashRoute('#factory,blueprint'), bp);

    const bpWithCoords = parseUrlHashRoute('#blueprint,24,-15,2.45');
    assert.deepEqual(bpWithCoords, {
      kind: 'factory',
      gx: 24,
      gz: -15,
      hasCoords: true,
      visualTheme: 'classic',
      zoom: 2.45,
      openBlueprintLibrary: true,
    });
    assert.equal(formatUrlHashRoute(bpWithCoords!), '#blueprint,24,-15,2.45');

    const bioBp = parseUrlHashRoute('#capytorio,blueprint');
    assert.deepEqual(bioBp, {
      kind: 'factory',
      gx: 0,
      gz: 0,
      hasCoords: false,
      visualTheme: 'bio',
      openBlueprintLibrary: true,
    });
    assert.equal(formatUrlHashRoute(bioBp!), '#capytorio,blueprint');

    const bioBpCoords = parseUrlHashRoute('#capytorio,blueprint,12,-8,1.5');
    assert.deepEqual(bioBpCoords, {
      kind: 'factory',
      gx: 12,
      gz: -8,
      hasCoords: true,
      visualTheme: 'bio',
      zoom: 1.5,
      openBlueprintLibrary: true,
    });
    assert.equal(formatUrlHashRoute(bioBpCoords!), '#capytorio,blueprint,12,-8,1.5');

    // Persisting a #blueprint launch strips transient openBlueprintLibrary while keeping theme & coords
    const store = createMemoryStorage();
    assert.equal(persistLocationRoute(bp!, { local: store, session: store }), '#factory,0,0');
    assert.equal(store.getItem(LAST_ROUTE_STORAGE_KEY), '#factory,0,0');

    assert.equal(
      persistLocationRoute(bioBpCoords!, { local: store, session: store }),
      '#capytorio,12,-8,1.5'
    );
    assert.equal(store.getItem(LAST_ROUTE_STORAGE_KEY), '#capytorio,12,-8,1.5');

    // Startup window-state helper opens blueprints drawer and clears conflicting persisted modals
    const {
      applyStartupHashRouteToWindowState,
      createDefaultPersistedGameWindowState,
    } = await import('./WindowUiState');
    const conflictingSaved = {
      ...createDefaultPersistedGameWindowState(1234),
      isSettingsOpen: true,
      isPediaOpen: true,
      isMenuOpen: true,
      isPerfLogOpen: true,
      isCapytorioMapSearchOpen: true,
      isCapytorioGraphsOpen: true,
      isCapytorioRemoteViewOpen: true,
      capytorioDrawerTab: 'inventory' as const,
    };
    const overridden = applyStartupHashRouteToWindowState(conflictingSaved, bp);
    assert.ok(overridden);
    assert.equal(overridden!.capytorioDrawerTab, 'blueprints');
    assert.equal(overridden!.isSettingsOpen, false);
    assert.equal(overridden!.isPediaOpen, false);
    assert.equal(overridden!.isMenuOpen, false);
    assert.equal(overridden!.isPerfLogOpen, false);
    assert.equal(overridden!.isCapytorioMapSearchOpen, false);
    assert.equal(overridden!.isCapytorioGraphsOpen, false);
    assert.equal(overridden!.isCapytorioRemoteViewOpen, false);

    // Cold boot with null restored state still opens blueprints drawer cleanly
    const freshOverride = applyStartupHashRouteToWindowState(null, bp);
    assert.ok(freshOverride);
    assert.equal(freshOverride!.capytorioDrawerTab, 'blueprints');

    // Non-blueprint routes leave restored window state untouched
    assert.equal(
      applyStartupHashRouteToWindowState(conflictingSaved, parseUrlHashRoute('#factory')),
      conflictingSaved
    );

    // Wiring guardrails across CapyGameView, PlayStyleManager, and CapytorioPlayController
    const viewSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/capygame/components/CapyGameView.tsx'),
      'utf8'
    );
    const managerSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/capygame/engine/PlayStyleManager.ts'),
      'utf8'
    );
    const ctrlSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/capygame/capytorio/sim/CapytorioPlayController.ts'),
      'utf8'
    );
    assert.match(viewSrc, /applyStartupHashRouteToWindowState\(/);
    assert.match(viewSrc, /if \(parsed\.openBlueprintLibrary\)/);
    assert.match(viewSrc, /setCapytorioMapSearchOpen\(false\)/);
    assert.match(viewSrc, /setCapytorioDrawerTab\('blueprints'\)/);
    assert.match(viewSrc, /capytorioVisualTheme:\s*parsed\.visualTheme/);
    assert.match(managerSrc, /if \(route\.visualTheme && this\.settings\.capytorioVisualTheme !== route\.visualTheme\)/);
    assert.match(ctrlSrc, /renderer\.setVisualTheme\(/);
  });
});



