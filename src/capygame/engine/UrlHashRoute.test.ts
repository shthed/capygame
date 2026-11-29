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
  it('parses and formats factory routes including /#factory,0,0 and signed grid coordinates', () => {
    const home = parseUrlHashRoute('#factory,0,0');
    assert.deepEqual(home, { kind: 'factory', gx: 0, gz: 0, hasCoords: true });
    assert.equal(formatUrlHashRoute(home!), '#factory,0,0');
    assert.equal(isSurfaceUrlHashRoute(home), true);

    const slashPrefixed = parseUrlHashRoute('#/factory,24,-15');
    assert.deepEqual(slashPrefixed, { kind: 'factory', gx: 24, gz: -15, hasCoords: true });
    assert.equal(formatUrlHashRoute(slashPrefixed!), '#factory,24,-15');

    const bare = parseUrlHashRoute('#factory');
    assert.deepEqual(bare, { kind: 'factory', gx: 0, gz: 0, hasCoords: false });
    assert.equal(formatUrlHashRoute(bare!), '#factory,0,0');

    const alias = parseUrlHashRoute('#capytorio,-120,45');
    assert.deepEqual(alias, { kind: 'factory', gx: -120, gz: 45, hasCoords: true });
    assert.equal(formatUrlHashRoute(alias!), '#factory,-120,45');

    const slashSep = parseUrlHashRoute('#factory/8/-3');
    assert.deepEqual(slashSep, { kind: 'factory', gx: 8, gz: -3, hasCoords: true });

    const clamped = parseUrlHashRoute('#factory,999999,-999999');
    assert.deepEqual(clamped, { kind: 'factory', gx: 100000, gz: -100000, hasCoords: true });

    const negZero = parseUrlHashRoute('#factory,-0,-0.2');
    assert.deepEqual(negZero, { kind: 'factory', gx: 0, gz: 0, hasCoords: true });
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
    assert.deepEqual(fromReload.route, { kind: 'factory', gx: 32, gz: -18, hasCoords: true });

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
    assert.match(viteSrc, /\/src\/capygame\/engine\/UrlHashRoute\.ts/);
  });
});
