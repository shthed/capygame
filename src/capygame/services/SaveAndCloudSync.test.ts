import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_CAPY_SETTINGS, INITIAL_PLAYER_STATS } from '../types';
import { DEFAULT_PROCEDURAL_GAME_CONFIG, cloneProceduralConfig } from '../config/ProceduralGameConfig';
import {
  ProgressionService,
  SAVE_META_KEY,
  SAVE_SYNC_CHANNEL_NAME,
  type CrossTabSyncEvent,
} from './ProgressionService';
import {
  FACTORY_IDB_DB_NAME,
  closeCachedFactoryIdb,
  measureUtf8ByteLength,
  readFactoryRevisionFromIdb,
  setFactoryIdbAdapterForTest,
  stageFactorySaveOffThread,
  writeFactoryRevisionToIdb,
  type FactoryIdbRevisionRecord,
} from './FactoryIndexedDbStore';
import {
  LAST_ROUTE_COOKIE_NAME,
  LAST_ROUTE_STORAGE_KEY,
} from '../engine/UrlHashRoute';
import {
  buildSaveSnapshotSummary,
  compareSaveSnapshots,
  formatGhostTimeSec,
} from './SaveSyncMath';
import {
  analyzeBrowserSaveStorageAsync,
  compactBrowserSaveStorageAsync,
  formatStorageBytes,
} from './SaveStorageAnalyzer';
import {
  CloudAuthExpiredError,
  CloudSyncService,
  DRIVE_SAVE_FILE_NAME,
  PLAY_GAMES_SNAPSHOT_SLOT,
  SCOPES,
  buildDriveMultipartBody,
  deleteDriveSaveFile,
  downloadDriveSaveFile,
  fetchGoogleUserProfile,
  findDriveSaveFile,
  getConfiguredGoogleClientId,
  isGoogleDriveSyncConfigured,
  isPlayGamesBridgeAvailable,
  loadGoogleIdentityServicesScript,
  parseGisExpiresInSeconds,
  sanitizeHttpsAvatarUrl,
  uploadDriveSaveFile,
} from './CloudSyncService';

test('Save Bundle v2: exports and restores full profile including proceduralConfig, stats, settings, and ghost PB', () => {
  const customStats = structuredClone(INITIAL_PLAYER_STATS);
  customStats.coins = 1234;
  customStats.dna = 567;
  customStats.prestigeLevel = 4;

  const customSettings = { ...DEFAULT_CAPY_SETTINGS, advancedMode: true, fov: 68 };
  const customProcedural = cloneProceduralConfig(DEFAULT_PROCEDURAL_GAME_CONFIG);
  customProcedural.meta.configName = 'Lunar Citrus Lab';
  customProcedural.meta.seed = 424242;

  const ghost = {
    version: 1 as const,
    durationMs: 18450,
    frameCount: 2,
    sampleDtMs: 50,
    recordedAtIso: '2026-11-26T18:00:00.000Z',
    data: [0, 100, 0, 0, 0, 1, 10, 120, -20, 10, 0, 3],
  };

  const json = ProgressionService.exportSaveBundleJson(
    customStats,
    customSettings,
    ghost,
    customProcedural
  );

  const parsedRaw = JSON.parse(json) as Record<string, unknown>;
  assert.equal(parsedRaw.schema, 'capygame-save-bundle-v2');
  assert.equal(typeof parsedRaw.updatedAtMs, 'number');

  const res = ProgressionService.parseAndValidateSaveBundle(json);
  assert.equal(res.ok, true);
  if (!res.ok) return;

  assert.equal(res.schema, 'capygame-save-bundle-v2');
  assert.equal(res.stats.coins, 1234);
  assert.equal(res.stats.dna, 567);
  assert.equal(res.stats.prestigeLevel, 4);
  assert.equal(res.settings.advancedMode, true);
  assert.equal(res.settings.fov, 68);
  assert.equal(res.proceduralConfig?.meta.seed, 424242);
  assert.equal(res.proceduralConfig?.meta.configName, 'Lunar Citrus Lab');
  assert.equal(res.yuzuGhostRun?.durationMs, 18450);
  assert.equal(res.summary.coins, 1234);
  assert.equal(res.summary.worldSeed, 424242);
  assert.equal(res.summary.yuzuBestMs, 18450);
});

test('Save Bundle backward compatibility: parses legacy v1 bundles and rejects malformed payloads', () => {
  const v1Payload = JSON.stringify({
    schema: 'capygame-save-bundle-v1',
    exportedAtIso: '2026-11-20T12:00:00.000Z',
    stats: { dna: 88, coins: 333, prestigeLevel: 2 },
    settings: { fov: 999, gpuQualityPreset: 'high' },
  });

  const res = ProgressionService.parseAndValidateSaveBundle(v1Payload);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.schema, 'capygame-save-bundle-v1');
  assert.equal(res.stats.dna, 88);
  assert.equal(res.stats.coins, 333);
  assert.equal(res.settings.fov, 75); // Clamped to safe max
  assert.equal(res.proceduralConfig, null);

  const badJson = ProgressionService.parseAndValidateSaveBundle('{not valid');
  assert.equal(badJson.ok, false);

  const unrecognized = ProgressionService.parseAndValidateSaveBundle('{"hello":"world"}');
  assert.equal(unrecognized.ok, false);
});

test('SaveSyncMath: compares local and remote snapshots accurately by timestamp and progression', () => {
  const localStats = structuredClone(INITIAL_PLAYER_STATS);
  localStats.coins = 200;
  localStats.dna = 50;

  const remoteStats = structuredClone(INITIAL_PLAYER_STATS);
  remoteStats.coins = 900;
  remoteStats.dna = 250;
  remoteStats.prestigeLevel = 3;

  const localSummary = buildSaveSnapshotSummary({
    stats: localStats,
    updatedAtMs: 1_700_000_000_000,
  });
  const remoteNewer = buildSaveSnapshotSummary({
    stats: remoteStats,
    updatedAtMs: 1_700_000_060_000,
  });

  const cmpRemote = compareSaveSnapshots(localSummary, remoteNewer);
  assert.equal(cmpRemote.recommendation, 'remote');
  assert.equal(cmpRemote.hasMeaningfulDifference, true);

  const cmpSame = compareSaveSnapshots(localSummary, { ...localSummary });
  assert.equal(cmpSame.recommendation, 'equal');
  assert.equal(cmpSame.hasMeaningfulDifference, false);

  assert.equal(formatGhostTimeSec(14250), '14.25s');
  assert.equal(formatGhostTimeSec(null), 'None');
});

test('CloudSyncService: Google Drive v3 REST helpers handle find, download, upload (POST/PATCH), delete, and 401 expiry', async () => {
  assert.equal(getConfiguredGoogleClientId(''), '');
  assert.equal(getConfiguredGoogleClientId('   '), '');
  assert.equal(
    getConfiguredGoogleClientId(' 12345-abc.apps.googleusercontent.com '),
    '12345-abc.apps.googleusercontent.com'
  );
  assert.equal(isGoogleDriveSyncConfigured(''), false);
  assert.equal(isGoogleDriveSyncConfigured('   '), false);
  assert.equal(isGoogleDriveSyncConfigured('12345-abc.apps.googleusercontent.com'), true);
  assert.deepEqual([...SCOPES], [
    'https://www.googleapis.com/auth/drive.file',
    'openid',
    'profile',
    'email',
  ]);
  assert.equal(sanitizeHttpsAvatarUrl('https://lh3.googleusercontent.com/avatar.png'), 'https://lh3.googleusercontent.com/avatar.png');
  assert.equal(sanitizeHttpsAvatarUrl('javascript:alert(1)'), undefined);
  assert.equal(sanitizeHttpsAvatarUrl('http://insecure.example/a.png'), undefined);

  const multipart = buildDriveMultipartBody({ name: DRIVE_SAVE_FILE_NAME }, '{"ok":true}', 'test_boundary');
  assert.ok(multipart.contentType.includes('test_boundary'));
  assert.ok(multipart.body.includes(DRIVE_SAVE_FILE_NAME));
  assert.ok(multipart.body.includes('{"ok":true}'));

  const requests: Array<{ url: string; method: string }> = [];
  const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method || 'GET';
    requests.push({ url, method });

    if (url.includes('/oauth2/v3/userinfo')) {
      return new Response(
        JSON.stringify({
          sub: 'u_123',
          name: 'Capy Explorer',
          email: 'capy@example.com',
          picture: 'https://lh3.googleusercontent.com/u_123.png',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (method === 'GET' && url.includes('alt=media')) {
      return new Response('{"schema":"capygame-save-bundle-v2"}', { status: 200 });
    }

    if (method === 'GET' && url.includes('/drive/v3/files')) {
      return new Response(
        JSON.stringify({
          files: [
            {
              id: 'file_abc',
              name: DRIVE_SAVE_FILE_NAME,
              modifiedTime: '2026-11-26T18:30:00.000Z',
              size: '512',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (method === 'POST' || method === 'PATCH') {
      return new Response(
        JSON.stringify({
          id: method === 'POST' ? 'file_new' : 'file_abc',
          name: DRIVE_SAVE_FILE_NAME,
          modifiedTime: '2026-11-26T18:35:00.000Z',
          size: '600',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (method === 'DELETE') {
      return new Response(null, { status: 204 });
    }

    return new Response('Not Found', { status: 404 });
  }) as typeof fetch;

  const profile = await fetchGoogleUserProfile('tok_123', fakeFetch);
  assert.equal(profile.email, 'capy@example.com');
  assert.equal(profile.provider, 'google_drive');

  const meta = await findDriveSaveFile('tok_123', fakeFetch);
  assert.ok(meta);
  assert.equal(meta?.fileId, 'file_abc');

  const downloaded = await downloadDriveSaveFile('tok_123', meta!, fakeFetch);
  assert.equal(downloaded.jsonText, '{"schema":"capygame-save-bundle-v2"}');

  const created = await uploadDriveSaveFile('tok_123', '{"v":2}', null, fakeFetch);
  assert.equal(created.fileId, 'file_new');
  assert.equal(requests.some((r) => r.method === 'POST'), true);

  const updated = await uploadDriveSaveFile('tok_123', '{"v":2}', 'file_abc', fakeFetch);
  assert.equal(updated.fileId, 'file_abc');
  assert.equal(requests.some((r) => r.method === 'PATCH'), true);

  await deleteDriveSaveFile('tok_123', 'file_abc', fakeFetch);
  assert.equal(requests.some((r) => r.method === 'DELETE'), true);

  // 401 must throw CloudAuthExpiredError
  const expiredFetch = (async () => new Response('Unauthorized', { status: 401 })) as typeof fetch;
  await assert.rejects(() => findDriveSaveFile('expired_tok', expiredFetch), CloudAuthExpiredError);
});

test('CloudSyncService: Android Play Games native bridge integrates sign-in, load, save, and delete', async () => {
  const store = new Map<string, { data: string; updatedAtMs: number; description?: string }>();
  const globalAny = globalThis as unknown as { window?: Record<string, unknown> };
  const prevWindow = globalAny.window;

  try {
    globalAny.window = {
      CapyPlayGamesBridge: {
        signIn: async () => ({
          playerId: 'pgs_player_42',
          displayName: 'CapytainPlay',
          avatarUrl: 'https://lh3.googleusercontent.com/pgs.png',
        }),
        signOut: async () => undefined,
        getCurrentPlayer: async () => ({
          playerId: 'pgs_player_42',
          displayName: 'CapytainPlay',
        }),
        loadSavedGame: async (slotName: string) => store.get(slotName) ?? null,
        saveGame: async (slotName: string, data: string, description: string) => {
          const updatedAtMs = 1_700_123_456_000;
          store.set(slotName, { data, updatedAtMs, description });
          return { updatedAtMs };
        },
        deleteSavedGame: async (slotName: string) => {
          store.delete(slotName);
        },
      },
    };

    assert.equal(isPlayGamesBridgeAvailable(), true);
    const profile = await CloudSyncService.signInWithPlayGames();
    assert.equal(profile.provider, 'play_games');
    assert.equal(profile.displayName, 'CapytainPlay');

    assert.equal(await CloudSyncService.inspectCloudSave('play_games'), null);

    const savedMeta = await CloudSyncService.uploadCloudSave(
      'play_games',
      '{"schema":"capygame-save-bundle-v2"}',
      'Test snapshot'
    );
    assert.equal(savedMeta.fileId, PLAY_GAMES_SNAPSHOT_SLOT);

    const loaded = await CloudSyncService.inspectCloudSave('play_games');
    assert.equal(loaded?.jsonText, '{"schema":"capygame-save-bundle-v2"}');

    await CloudSyncService.deleteCloudSave('play_games', PLAY_GAMES_SNAPSHOT_SLOT);
    assert.equal(await CloudSyncService.inspectCloudSave('play_games'), null);
    await CloudSyncService.signOut('play_games');
  } finally {
    if (prevWindow === undefined) {
      delete globalAny.window;
    } else {
      globalAny.window = prevWindow;
    }
  }
});

test('Regression Guard: Forest Micro-Glade async loader re-registers layer.materials and syncs active specimen', () => {
  const simPath = path.resolve(process.cwd(), 'src/capygame/universe/SeamlessUniverseSimulator.ts');
  const src = fs.readFileSync(simPath, 'utf8');
  const fnIdx = src.indexOf('private populateLeafAndFurMicroLayer(');
  assert.ok(fnIdx !== -1, 'populateLeafAndFurMicroLayer must exist');
  const snippet = src.slice(fnIdx, fnIdx + 850);
  assert.ok(
    snippet.includes('layer.materials = this.collectLayerMaterials(group);'),
    'Async Micro-Glade loader must update layer.materials inside .then(...) so crossfades work smoothly'
  );
  assert.ok(
    snippet.includes('diorama.setActiveSpecimen(this.activeForestSpecimenId);'),
    'Async Micro-Glade loader must re-sync activeForestSpecimenId after diorama builds'
  );
});

interface MockBrowserEnv {
  store: Map<string, string>;
  dispatchWindowEvent: (type: string, event?: Record<string, unknown>) => void;
  dispatchDocumentEvent: (type: string) => void;
  setVisibilityState: (state: 'visible' | 'hidden') => void;
  broadcastFromOtherTab: (payload: unknown) => void;
  postedMessages: unknown[];
  cleanup: () => void;
}

function installMockMultiTabBrowserEnv(): MockBrowserEnv {
  const store = new Map<string, string>();
  const winListeners = new Map<string, Set<(ev: unknown) => void>>();
  const docListeners = new Map<string, Set<() => void>>();
  const channels: Array<{
    name: string;
    onmessage: ((ev: { data: unknown }) => void) | null;
    closed: boolean;
  }> = [];
  const postedMessages: unknown[] = [];
  let visibilityState: 'visible' | 'hidden' = 'visible';

  const mockStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
  };

  class MockBroadcastChannel {
    public name: string;
    public onmessage: ((ev: { data: unknown }) => void) | null = null;
    public closed = false;
    constructor(name: string) {
      this.name = name;
      channels.push(this);
    }
    postMessage(msg: unknown) {
      postedMessages.push({ channel: this.name, msg });
    }
    close() {
      this.closed = true;
    }
  }

  const g = globalThis as unknown as Record<string, unknown>;
  const origWindow = g.window;
  const origDocument = g.document;
  const origLocalStorage = g.localStorage;
  const origBroadcastChannel = g.BroadcastChannel;

  g.window = {
    addEventListener: (type: string, fn: (ev: unknown) => void) => {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: (ev: unknown) => void) => {
      winListeners.get(type)?.delete(fn);
    },
  };
  g.document = {
    get visibilityState() {
      return visibilityState;
    },
    addEventListener: (type: string, fn: () => void) => {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: () => void) => {
      docListeners.get(type)?.delete(fn);
    },
  };
  g.localStorage = mockStorage;
  g.BroadcastChannel = MockBroadcastChannel;

  return {
    store,
    postedMessages,
    dispatchWindowEvent: (type, event = {}) => {
      winListeners.get(type)?.forEach((fn) => fn(event));
    },
    dispatchDocumentEvent: (type) => {
      docListeners.get(type)?.forEach((fn) => fn());
    },
    setVisibilityState: (next) => {
      visibilityState = next;
    },
    broadcastFromOtherTab: (payload) => {
      for (const ch of channels) {
        if (!ch.closed && ch.name === SAVE_SYNC_CHANNEL_NAME && ch.onmessage) {
          ch.onmessage({ data: payload });
        }
      }
    },
    cleanup: () => {
      ProgressionService.resetMultiTabSyncStateForTest();
      if (origWindow === undefined) delete g.window;
      else g.window = origWindow;
      if (origDocument === undefined) delete g.document;
      else g.document = origDocument;
      if (origLocalStorage === undefined) delete g.localStorage;
      else g.localStorage = origLocalStorage;
      if (origBroadcastChannel === undefined) delete g.BroadcastChannel;
      else g.BroadcastChannel = origBroadcastChannel;
    },
  };
}

test('Multi-tab save guard: refuses blind overwrite in flushPendingSave & saveSettings when another tab advances revision', () => {
  const env = installMockMultiTabBrowserEnv();
  try {
    // Tab A seeds revision 1
    ProgressionService.resetMultiTabSyncStateForTest({ tabId: 'tab_A' });
    const tabAStats = { ...structuredClone(INITIAL_PLAYER_STATS), coins: 500, dna: 80 };
    assert.equal(ProgressionService.saveStats(tabAStats), true);
    const meta1 = ProgressionService.readStoredSaveMeta();
    assert.equal(meta1?.rev, 1);
    assert.equal(meta1?.tabId, 'tab_A');

    // Tab B boots and loads revision 1
    ProgressionService.resetMultiTabSyncStateForTest({ tabId: 'tab_B' });
    const eventsB: CrossTabSyncEvent[] = [];
    ProgressionService.subscribeCrossTabSync((ev) => eventsB.push(ev));
    const loadedB = ProgressionService.loadStats(true);
    assert.equal(loadedB.coins, 500);
    assert.equal(ProgressionService.getLastKnownRevision(), 1);

    // Simulate Tab A advancing localStorage directly to rev 2 (without Tab B receiving storage event yet)
    const newerStats = { ...tabAStats, coins: 9999, dna: 450 };
    env.store.set('capy_game_save_v3', JSON.stringify(newerStats));
    env.store.set(
      SAVE_META_KEY,
      JSON.stringify({ rev: 2, tabId: 'tab_A', updatedAtMs: Date.now(), kind: 'save' })
    );

    // Tab B tries to save stale progress -> MUST be refused, preserving Tab A's newer save!
    const staleBStats = { ...loadedB, coins: 510 };
    const wroteStats = ProgressionService.saveStats(staleBStats);
    assert.equal(wroteStats, false, 'Stale tab must refuse blind overwrite in flushPendingSave');
    assert.equal(ProgressionService.isAutosavePaused(), true);
    assert.equal(JSON.parse(env.store.get('capy_game_save_v3')!).coins, 9999);
    assert.ok(eventsB.some((e) => e.type === 'conflict' && e.conflict.reason === 'write_blocked'));

    // Tab B tries to save settings while stale -> MUST also be refused!
    const tabASettings = { ...DEFAULT_CAPY_SETTINGS, fov: 72 };
    env.store.set('capy_game_settings_v1', JSON.stringify(tabASettings));
    const wroteSettings = ProgressionService.saveSettings({ ...DEFAULT_CAPY_SETTINGS, fov: 50 });
    assert.equal(wroteSettings, false, 'Stale tab must refuse blind overwrite in saveSettings');
    assert.equal(JSON.parse(env.store.get('capy_game_settings_v1')!).fov, 72);

    // Action 1: Load Latest Save cleanly reloads Tab A's newer progress & resumes autosave
    const reloaded = ProgressionService.reloadLatestFromStorage();
    assert.equal(reloaded.stats.coins, 9999);
    assert.equal(reloaded.settings.fov, 72);
    assert.equal(ProgressionService.isAutosavePaused(), false);
    assert.equal(ProgressionService.getConflictState(), null);
    assert.equal(ProgressionService.getLastKnownRevision(), 2);

    // Now Tab B can save cleanly at rev 3
    assert.equal(ProgressionService.saveStats({ ...reloaded.stats, coins: 10050 }), true);
    assert.equal(ProgressionService.readStoredSaveMeta()?.rev, 3);
    assert.equal(ProgressionService.readStoredSaveMeta()?.tabId, 'tab_B');
  } finally {
    env.cleanup();
  }
});

test('Multi-tab live sync: pauses background tabs, auto-refreshes clean tabs on focus, and surfaces conflict for dirty tabs', () => {
  const env = installMockMultiTabBrowserEnv();
  try {
    // Seed initial rev 1
    ProgressionService.resetMultiTabSyncStateForTest({ tabId: 'tab_clean' });
    const baseStats = { ...structuredClone(INITIAL_PLAYER_STATS), coins: 100 };
    ProgressionService.saveStats(baseStats);
    const events: CrossTabSyncEvent[] = [];
    ProgressionService.subscribeCrossTabSync((ev) => events.push(ev));

    // Another tab writes rev 2 and fires a storage event while tab_clean has NO unsaved changes
    const updatedStats = { ...baseStats, coins: 2222, dna: 99 };
    const remoteMeta = { rev: 2, tabId: 'tab_other', updatedAtMs: Date.now(), kind: 'save' as const };
    env.store.set('capy_game_save_v3', JSON.stringify(updatedStats));
    env.store.set(SAVE_META_KEY, JSON.stringify(remoteMeta));
    env.dispatchWindowEvent('storage', {
      key: SAVE_META_KEY,
      newValue: JSON.stringify(remoteMeta),
    });

    assert.equal(ProgressionService.isAutosavePaused(), true, 'Background tab pauses autosave immediately');
    assert.equal(ProgressionService.getConflictState(), null, 'Clean tab does not show conflict banner');

    // Focusing the clean tab seamlessly auto-refreshes the latest save
    env.dispatchWindowEvent('focus');
    assert.equal(ProgressionService.isAutosavePaused(), false);
    assert.equal(ProgressionService.loadStats().coins, 2222);
    assert.ok(
      events.some((e) => e.type === 'auto_refreshed' && e.stats.coins === 2222),
      'Clean tab emits auto_refreshed on focus'
    );

    // Now simulate a dirty local tab receiving a BroadcastChannel update from another tab
    ProgressionService.markLocalStateDirty();
    const remoteMeta3 = { rev: 3, tabId: 'tab_other', updatedAtMs: Date.now(), kind: 'save' as const };
    env.store.set('capy_game_save_v3', JSON.stringify({ ...updatedStats, coins: 3333 }));
    env.store.set(SAVE_META_KEY, JSON.stringify(remoteMeta3));
    env.broadcastFromOtherTab({ type: 'save_meta', meta: remoteMeta3 });

    const conflict = ProgressionService.getConflictState();
    assert.ok(conflict?.active, 'Dirty tab immediately surfaces conflict state');
    assert.equal(conflict?.remoteMeta.rev, 3);

    // Action 2: Keep Playing Here claims ownership with bumped rev 4 and overwrites storage
    const localDivergent = { ...updatedStats, coins: 7777 };
    const claimed = ProgressionService.claimWriteOwnershipAndFlush(localDivergent, DEFAULT_CAPY_SETTINGS);
    assert.equal(claimed.rev, 4);
    assert.equal(claimed.tabId, 'tab_clean');
    assert.equal(ProgressionService.isAutosavePaused(), false);
    assert.equal(ProgressionService.getConflictState(), null);
    assert.equal(JSON.parse(env.store.get('capy_game_save_v3')!).coins, 7777);
  } finally {
    env.cleanup();
  }
});

test('Multi-tab reset & import protection: resetStats and importSaveBundleJson bump revision so stale tabs never resurrect deleted data on pagehide', () => {
  const env = installMockMultiTabBrowserEnv();
  try {
    // Tab B starts with rich save at rev 1 and schedules an unflushed local save
    ProgressionService.resetMultiTabSyncStateForTest({ tabId: 'tab_stale' });
    const richStats = { ...structuredClone(INITIAL_PLAYER_STATS), coins: 8888, dna: 777 };
    ProgressionService.saveStats(richStats);
    ProgressionService.scheduleSaveStats({ ...richStats, coins: 8900 }, 60_000);

    // Tab A (simulated in storage) executes Delete all save data (resetStats) -> rev 2, kind: 'reset'
    env.store.set('capy_game_save_v3', JSON.stringify(INITIAL_PLAYER_STATS));
    env.store.set(
      SAVE_META_KEY,
      JSON.stringify({ rev: 2, tabId: 'tab_deleter', updatedAtMs: Date.now(), kind: 'reset' })
    );

    // Even if Tab B missed the storage event and immediately closes (pagehide + visibilitychange hidden),
    // it MUST NOT resurrect the deleted 8900 coins!
    env.setVisibilityState('hidden');
    env.dispatchDocumentEvent('visibilitychange');
    env.dispatchWindowEvent('pagehide');

    const persistedAfterClose = JSON.parse(env.store.get('capy_game_save_v3')!);
    assert.equal(
      persistedAfterClose.coins,
      INITIAL_PLAYER_STATS.coins,
      'Stale tab pagehide/visibilitychange must never resurrect deleted save data'
    );
    assert.equal(ProgressionService.getConflictState()?.reason, 'external_reset');

    // Direct resetStats() call must advance revision with kind: 'reset'
    ProgressionService.resetMultiTabSyncStateForTest({ tabId: 'tab_resetter' });
    ProgressionService.loadStats(true);
    ProgressionService.resetStats();
    const afterResetMeta = ProgressionService.readStoredSaveMeta();
    assert.equal(afterResetMeta?.rev, 3);
    assert.equal(afterResetMeta?.kind, 'reset');
    assert.equal(afterResetMeta?.tabId, 'tab_resetter');

    // Direct importSaveBundleJson() call must advance revision with kind: 'import'
    const bundleJson = ProgressionService.exportSaveBundleJson(
      { ...structuredClone(INITIAL_PLAYER_STATS), coins: 4321, dna: 123 },
      DEFAULT_CAPY_SETTINGS
    );
    const importRes = ProgressionService.importSaveBundleJson(bundleJson);
    assert.equal(importRes.ok, true);
    const afterImportMeta = ProgressionService.readStoredSaveMeta();
    assert.equal(afterImportMeta?.rev, 4);
    assert.equal(afterImportMeta?.kind, 'import');
    assert.equal(JSON.parse(env.store.get('capy_game_save_v3')!).coins, 4321);
  } finally {
    env.cleanup();
  }
});

test('Privacy Policy documents capy_game_save_meta_v1 and route storage keys in Section 2', () => {
  const privacyPath = path.resolve(process.cwd(), 'public/privacy.html');
  const html = fs.readFileSync(privacyPath, 'utf8');
  const sec2Idx = html.indexOf('<h2>2. On-Device Storage</h2>');
  const sec3Idx = html.indexOf('<h2>3.');
  assert.ok(sec2Idx !== -1 && sec3Idx > sec2Idx, 'Section 2 must exist in privacy.html');
  const section2 = html.slice(sec2Idx, sec3Idx);
  assert.ok(
    section2.includes(SAVE_META_KEY),
    `privacy.html Section 2 must document ${SAVE_META_KEY}`
  );
  assert.ok(
    section2.includes(LAST_ROUTE_STORAGE_KEY),
    `privacy.html Section 2 must document ${LAST_ROUTE_STORAGE_KEY}`
  );
  assert.ok(
    section2.includes(LAST_ROUTE_COOKIE_NAME),
    `privacy.html Section 2 must document ${LAST_ROUTE_COOKIE_NAME}`
  );
});

test('Unload save guarantee: beforeunload, pagehide, and visibilitychange synchronously flush live factory state while respecting multi-tab revision guards', () => {
  const env = installMockMultiTabBrowserEnv();
  try {
    ProgressionService.resetMultiTabSyncStateForTest({ tabId: 'tab_reload' });
    const initialStats = { ...structuredClone(INITIAL_PLAYER_STATS), coins: 300 };
    assert.equal(ProgressionService.saveStats(initialStats), true);

    // Simulate a live Capytorio factory whose assembler output buffer filled passively to 20/20
    let liveSimDirty = true;
    let flushCalls = 0;
    const unregister = ProgressionService.registerBeforeUnloadFlush(() => {
      if (!liveSimDirty) return;
      liveSimDirty = false;
      flushCalls++;
      const next = {
        ...ProgressionService.loadStats(),
        capytorioFactory: {
          version: 4,
          machines: [{ type: 'assembler', gx: 2, gz: 2, outputBuffer: { iron_gear_wheel: 20 } }],
        } as unknown as typeof initialStats.capytorioFactory,
      };
      ProgressionService.saveStats(next);
    });

    // Browser reload triggers beforeunload -> must synchronously persist the 20/20 output buffer
    env.dispatchWindowEvent('beforeunload');
    assert.equal(flushCalls, 1, 'beforeunload must invoke registered pre-unload flusher synchronously');
    const persisted = JSON.parse(env.store.get('capy_game_save_v3')!);
    assert.equal(
      persisted.capytorioFactory.machines[0].outputBuffer.iron_gear_wheel,
      20,
      'Filled output buffer must be written to localStorage before browser reload completes'
    );

    // Follow-up pagehide/visibilitychange milliseconds later must be an O(1) no-op once clean
    env.setVisibilityState('hidden');
    env.dispatchDocumentEvent('visibilitychange');
    env.dispatchWindowEvent('pagehide');
    assert.equal(flushCalls, 1, 'Back-to-back unload lifecycle events must not redundantly re-serialize clean state');

    // Now simulate passive progress again, while another tab resets storage (rev bumped)
    liveSimDirty = true;
    const revBeforeReset = ProgressionService.readStoredSaveMeta()?.rev ?? 0;
    env.store.set('capy_game_save_v3', JSON.stringify(INITIAL_PLAYER_STATS));
    env.store.set(
      SAVE_META_KEY,
      JSON.stringify({
        rev: revBeforeReset + 1,
        tabId: 'tab_other_resetter',
        updatedAtMs: Date.now(),
        kind: 'reset',
      })
    );

    // Reloading this stale tab must skip the flusher and never resurrect the wiped factory
    env.dispatchWindowEvent('beforeunload');
    assert.equal(flushCalls, 1, 'Stale tab beforeunload must skip pre-unload flusher when another tab advanced revision');
    assert.equal(
      JSON.parse(env.store.get('capy_game_save_v3')!).capytorioFactory,
      undefined,
      'Stale tab beforeunload must never resurrect deleted factory data'
    );

    unregister();

    // Source contract: PlayStyleManager tracks passive simulation dirty state and CapyGameView flushes synchronously
    const managerSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/capygame/engine/PlayStyleManager.ts'),
      'utf8'
    );
    const viewSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/capygame/components/CapyGameView.tsx'),
      'utf8'
    );
    assert.ok(
      managerSrc.includes('private noteCapytorioSimulationStepped(dt: number): void'),
      'PlayStyleManager must track passive Capytorio simulation stepping for autosave and unload flush'
    );
    assert.ok(
      managerSrc.includes('this.capytorioUniverse.serializeUniverse(') &&
        managerSrc.includes('this.serializeCapytorioUniverse()') &&
        managerSrc.includes('this.callbacks.onCapytorioFactorySaved?.(serialized, true)'),
      'flushCapytorioAutosave must serialize the multi-surface universe and request immediate synchronous persistence'
    );
    assert.ok(
      viewSrc.includes('ProgressionService.registerBeforeUnloadFlush('),
      'CapyGameView must register a synchronous pre-unload flusher with ProgressionService'
    );
    assert.ok(
      viewSrc.includes('if (immediate) {\n            ProgressionService.saveStats(next);'),
      'onCapytorioFactorySaved must call ProgressionService.saveStats(next) synchronously on immediate flushes'
    );
  } finally {
    env.cleanup();
  }
});

test('CloudSyncService: parseGisExpiresInSeconds and GIS script loader remove failed script tags so retries recover cleanly', async () => {
  assert.equal(parseGisExpiresInSeconds(3599), 3599);
  assert.equal(parseGisExpiresInSeconds('1800'), 1800);
  assert.equal(parseGisExpiresInSeconds('  900  '), 900);
  assert.equal(parseGisExpiresInSeconds(0), 3600);
  assert.equal(parseGisExpiresInSeconds(-120), 3600);
  assert.equal(parseGisExpiresInSeconds('not-a-number'), 3600);
  assert.equal(parseGisExpiresInSeconds(undefined), 3600);

  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevDocument = (globalThis as Record<string, unknown>).document;

  interface FakeScript {
    src: string;
    async: boolean;
    defer: boolean;
    dataset: Record<string, string>;
    onload: (() => void) | null;
    onerror: (() => void) | null;
    removed: boolean;
    addEventListener: (type: string, fn: () => void) => void;
    remove: () => void;
  }

  const headChildren: FakeScript[] = [];
  const fakeWin: { google?: { accounts?: { oauth2?: { initTokenClient?: () => unknown } } } } = {};
  const fakeDoc = {
    querySelector: (selector: string) =>
      headChildren.find((el) => selector.includes(el.src)) ?? null,
    createElement: () => {
      const el: FakeScript = {
        src: '',
        async: false,
        defer: false,
        dataset: {},
        onload: null,
        onerror: null,
        removed: false,
        addEventListener: () => undefined,
        remove: () => {
          el.removed = true;
          const idx = headChildren.indexOf(el);
          if (idx >= 0) headChildren.splice(idx, 1);
        },
      };
      return el;
    },
    head: {
      appendChild: (el: FakeScript) => {
        headChildren.push(el);
      },
    },
  };

  try {
    (globalThis as Record<string, unknown>).window = fakeWin;
    (globalThis as Record<string, unknown>).document = fakeDoc;

    // Preload is a safe no-op when unconfigured
    CloudSyncService.preloadGoogleIdentityServices('');
    assert.equal(headChildren.length, 0);

    // First attempt fails (offline) -> must reject AND remove dead <script> tag from <head>
    const firstAttempt = loadGoogleIdentityServicesScript();
    assert.equal(headChildren.length, 1);
    const failedScript = headChildren[0];
    failedScript.onerror?.();
    await assert.rejects(firstAttempt, /Could not load Google Sign-In script/);
    assert.equal(failedScript.removed, true);
    assert.equal(headChildren.length, 0);

    // Second attempt after reconnecting -> creates fresh <script> tag and resolves cleanly
    const secondAttempt = loadGoogleIdentityServicesScript();
    assert.equal(headChildren.length, 1);
    const retryScript = headChildren[0];
    fakeWin.google = { accounts: { oauth2: { initTokenClient: () => ({}) } } };
    retryScript.onload?.();
    await secondAttempt;
    assert.equal(retryScript.removed, false);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
    if (prevDocument === undefined) {
      delete (globalThis as Record<string, unknown>).document;
    } else {
      (globalThis as Record<string, unknown>).document = prevDocument;
    }
  }
});

test('Off-thread Factory Save Worker pipeline: prebaked JSON assembly, IDB overflow commit, pruning & multi-tab guard', async () => {
  // 1. Prebaked factory JSON assembly produces valid JSON identical to direct serialization
  const shellJson = JSON.stringify({ coins: 42, dna: 7 });
  const factoryJson = JSON.stringify({
    format: 'capytorio-save-envelope',
    schemaVersion: 1,
    universe: { activeSurfaceId: 'capys_world', physicalSurfaceId: 'capys_world' },
    player: { pocketItems: {}, unlockedTechs: [], activeTechId: null, techDelivered: {}, rocketLaunches: 0, totalProduced: 0, score: 0 },
    surfaces: { capys_world: { surfaceId: 'capys_world', mapGen: { seed: 1 }, machines: [{ id: 1, type: 'belt' }] } },
  });
  const assembled = ProgressionService.assembleStatsJsonWithPrebakedFactory(shellJson, factoryJson);
  const parsed = JSON.parse(assembled) as {
    coins: number;
    dna: number;
    capytorioFactory: { format: string; schemaVersion: number; surfaces: { capys_world: { machines: unknown[] } } };
  };
  assert.equal(parsed.coins, 42);
  assert.equal(parsed.dna, 7);
  assert.equal(parsed.capytorioFactory.format, 'capytorio-save-envelope');
  assert.equal(parsed.capytorioFactory.schemaVersion, 1);
  assert.equal(parsed.capytorioFactory.surfaces.capys_world.machines.length, 1);

  // Empty shell edge case
  const fromEmpty = ProgressionService.assembleStatsJsonWithPrebakedFactory('{}', factoryJson);
  assert.equal(JSON.parse(fromEmpty).capytorioFactory.schemaVersion, 1);

  // 2. End-to-end off-thread save staging (below threshold inline + above threshold IDB overflow + multi-tab guard)
  const idbRecords = new Map<number, FactoryIdbRevisionRecord>();
  const store = new Map<string, string>();
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevLocalStorage = (globalThis as Record<string, unknown>).localStorage;

  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
  };

  setFactoryIdbAdapterForTest({
    writeRevision: async (rec) => {
      idbRecords.set(rec.rev, rec);
      return true;
    },
    readRevision: async (rev) => idbRecords.get(rev) ?? null,
    pruneExcept: async (keepRev) => {
      for (const k of Array.from(idbRecords.keys())) {
        if (k !== keepRev) idbRecords.delete(k);
      }
    },
    clearAll: async () => {
      idbRecords.clear();
    },
  });

  try {
    (globalThis as Record<string, unknown>).window = {
      addEventListener: () => {},
      removeEventListener: () => {},
      localStorage: mockStorage,
    };
    (globalThis as Record<string, unknown>).localStorage = mockStorage;
    ProgressionService.resetMultiTabSyncStateForTest({ tabId: 'tab_worker_save_test' });
    ProgressionService.setFactoryOverflowThresholdForTest(550);

    // 2a. Small factory stays inline via prebaked assembly (no IDB write)
    const smallFactory = {
      format: 'capytorio-save-envelope',
      schemaVersion: 1,
      meta: { savedAtMs: 1000, totalMachineCount: 0, surfaceIds: ['capys_world'], requiredTiers: { rails: false, space: false, planets: [] } },
      universe: { activeSurfaceId: 'capys_world', physicalSurfaceId: 'capys_world' },
      player: { pocketItems: {}, unlockedTechs: [], activeTechId: null, techDelivered: {}, rocketLaunches: 0, totalProduced: 0, score: 0 },
      surfaces: { capys_world: { surfaceId: 'capys_world', mapGen: { seed: 1 }, machines: [] } },
    } as unknown as NonNullable<typeof INITIAL_PLAYER_STATS.capytorioFactory>;
    const smallStage = await stageFactorySaveOffThread({
      rev: 1,
      tabId: 'tab_worker_save_test',
      updatedAtMs: 1000,
      machineCount: 0,
      overflowThresholdBytes: 550,
      factorySnapshot: smallFactory,
    });
    assert.equal(smallStage.ok, true);
    assert.equal(smallStage.overflowed, false);
    assert.equal(typeof smallStage.factoryJson, 'string');
    assert.equal(idbRecords.size, 0);

    const smallStats = {
      ...structuredClone(INITIAL_PLAYER_STATS),
      coins: 555,
      capytorioFactory: smallFactory,
    };
    const inlineCommitted = await ProgressionService.startOffThreadFactorySave(smallStats, 2000);
    assert.equal(inlineCommitted, true);
    const savedInline = JSON.parse(store.get('capy_game_save_v3')!);
    assert.equal(savedInline.coins, 555);
    assert.equal(savedInline.capytorioFactory.format, 'capytorio-save-envelope');
    assert.equal(savedInline.capytorioFactory.schemaVersion, 1);
    assert.equal(savedInline.capytorioFactoryOverflow, undefined);

    // 2b. Large multi-surface factory overflows to IndexedDB off-thread and writes compact pointer with total multi-surface machineCount
    const bigMachines = Array.from({ length: 10 }, (_, i) => ({
      id: i + 1,
      type: 'belt',
      gx: i,
      gz: 0,
      dir: 0,
    }));
    const vulcanusMachines = [
      { id: 1, type: 'belt', gx: 1, gz: 1, dir: 0 },
      { id: 2, type: 'belt', gx: 2, gz: 1, dir: 0 },
    ];
    const bigFactory = {
      format: 'capytorio-save-envelope',
      schemaVersion: 1,
      meta: { savedAtMs: 3000, totalMachineCount: 12, surfaceIds: ['capys_world', 'lava_world'], requiredTiers: { rails: false, space: false, planets: ['lava_world'] } },
      universe: { activeSurfaceId: 'capys_world', physicalSurfaceId: 'capys_world' },
      player: { pocketItems: { iron_ore: 99 }, unlockedTechs: [], activeTechId: null, techDelivered: {}, rocketLaunches: 0, totalProduced: 0, score: 0 },
      surfaces: {
        capys_world: { surfaceId: 'capys_world', mapGen: { seed: 1 }, machines: bigMachines },
        lava_world: { surfaceId: 'lava_world', mapGen: { seed: 1 }, machines: vulcanusMachines },
      },
    } as unknown as NonNullable<typeof INITIAL_PLAYER_STATS.capytorioFactory>;
    const bigStats = {
      ...structuredClone(INITIAL_PLAYER_STATS),
      coins: 777,
      capytorioFactory: bigFactory,
    };
    const overflowCommitted = await ProgressionService.startOffThreadFactorySave(bigStats, 3000);
    assert.equal(overflowCommitted, true);
    const savedCompact = JSON.parse(store.get('capy_game_save_v3')!);
    assert.equal(savedCompact.coins, 777);
    assert.equal(savedCompact.capytorioFactory, undefined);
    assert.equal(savedCompact.capytorioFactoryOverflow.store, FACTORY_IDB_DB_NAME);
    assert.equal(savedCompact.capytorioFactoryOverflow.machineCount, 12);
    assert.equal(idbRecords.size, 1);

    // 2c. Multi-tab guard: if another tab advances SAVE_META_KEY, off-thread commit aborts without clobbering
    const curMeta = JSON.parse(store.get(SAVE_META_KEY)!);
    store.set(
      SAVE_META_KEY,
      JSON.stringify({
        rev: curMeta.rev + 5,
        tabId: 'tab_other_owner',
        updatedAtMs: 4000,
        kind: 'save',
      })
    );
    const blocked = await ProgressionService.startOffThreadFactorySave(
      { ...bigStats, coins: 9999 },
      5000
    );
    assert.equal(blocked, false, 'Off-thread save must abort when another tab owns a newer revision');
    assert.equal(
      JSON.parse(store.get('capy_game_save_v3')!).coins,
      777,
      'Blocked off-thread save must not overwrite localStorage'
    );
  } finally {
    ProgressionService.setFactoryOverflowThresholdForTest();
    ProgressionService.resetMultiTabSyncStateForTest();
    setFactoryIdbAdapterForTest(null);
    if (prevWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
    if (prevLocalStorage === undefined) {
      delete (globalThis as Record<string, unknown>).localStorage;
    } else {
      (globalThis as Record<string, unknown>).localStorage = prevLocalStorage;
    }
  }
});

test('Regression: non-factory saveStats preserves active capytorioFactory & newer IndexedDB overflow pointer (orbit/mode switch safety)', async () => {
  const idbRecords = new Map<number, FactoryIdbRevisionRecord>();
  const env = installMockMultiTabBrowserEnv();
  setFactoryIdbAdapterForTest({
    writeRevision: async (rec) => {
      idbRecords.set(rec.rev, rec);
      return true;
    },
    readRevision: async (rev) => idbRecords.get(rev) ?? null,
    listAllRevisions: async () => Array.from(idbRecords.values()),
    pruneExcept: async (keepRev) => {
      for (const k of Array.from(idbRecords.keys())) {
        if (k !== keepRev) idbRecords.delete(k);
      }
    },
    clearAll: async () => {
      idbRecords.clear();
    },
  });

  try {
    ProgressionService.resetMultiTabSyncStateForTest({ tabId: 'tab_orbit_safe' });
    ProgressionService.setFactoryOverflowThresholdForTest(120);

    // 1. Overflow a Capytorio megabase snapshot into IndexedDB
    const bigFactory = {
      format: 'capytorio-save-envelope',
      schemaVersion: 1,
      meta: { savedAtMs: 10_000, totalMachineCount: 14, surfaceIds: ['capys_world'], requiredTiers: { rails: false, space: false, planets: [] } },
      universe: { activeSurfaceId: 'capys_world', physicalSurfaceId: 'capys_world' },
      player: { pocketItems: {}, unlockedTechs: [], activeTechId: null, techDelivered: {}, rocketLaunches: 0, totalProduced: 0, score: 0 },
      surfaces: {
        capys_world: {
          surfaceId: 'capys_world',
          mapGen: { seed: 42 },
          machines: Array.from({ length: 14 }, (_, i) => ({
            type: 'belt',
            gx: i,
            gz: 0,
            dir: 1,
          })),
        },
      },
    } as unknown as NonNullable<typeof INITIAL_PLAYER_STATS.capytorioFactory>;

    const baseStats = {
      ...structuredClone(INITIAL_PLAYER_STATS),
      coins: 500,
      capytorioFactory: bigFactory,
    };
    const committed = await ProgressionService.startOffThreadFactorySave(baseStats, 10_000);
    assert.equal(committed, true);
    const storedAfterOverflow = JSON.parse(env.store.get('capy_game_save_v3')!);
    const activeRev = storedAfterOverflow.capytorioFactoryOverflow.rev;
    assert.ok(activeRev >= 1);

    // 2. Simulate a stale React state caller (e.g. orbit/mode switch) saving stats WITHOUT factory/pointer
    const staleOrbitStats = {
      ...structuredClone(INITIAL_PLAYER_STATS),
      coins: 550,
      capytorioFactory: undefined,
      capytorioFactoryOverflow: undefined,
    };
    assert.equal(ProgressionService.saveStats(staleOrbitStats), true);

    // localStorage MUST still retain the newer IndexedDB overflow pointer instead of starting clean!
    const storedAfterOrbit = JSON.parse(env.store.get('capy_game_save_v3')!);
    assert.equal(storedAfterOrbit.coins, 550);
    assert.equal(
      storedAfterOrbit.capytorioFactoryOverflow?.rev,
      activeRev,
      'Non-factory saveStats must preserve the newer IndexedDB overflow pointer'
    );
  } finally {
    ProgressionService.setFactoryOverflowThresholdForTest();
    setFactoryIdbAdapterForTest(null);
    env.cleanup();
  }
});

test('SaveStorageAnalyzer: reports exact byte breakdown by data type & compacts redundant browser storage', async () => {
  const idbRecords = new Map<number, FactoryIdbRevisionRecord>();
  const env = installMockMultiTabBrowserEnv();
  const prevSessionStorage = (globalThis as Record<string, unknown>).sessionStorage;
  const sessionMap = new Map<string, string>();
  const mockSessionStorage = {
    getItem: (k: string) => sessionMap.get(k) ?? null,
    setItem: (k: string, v: string) => {
      sessionMap.set(k, String(v));
    },
    removeItem: (k: string) => {
      sessionMap.delete(k);
    },
    clear: () => {
      sessionMap.clear();
    },
    get length() {
      return sessionMap.size;
    },
    key: (i: number) => Array.from(sessionMap.keys())[i] ?? null,
  };

  setFactoryIdbAdapterForTest({
    writeRevision: async (rec) => {
      idbRecords.set(rec.rev, rec);
      return true;
    },
    readRevision: async (rev) => idbRecords.get(rev) ?? null,
    listAllRevisions: async () => Array.from(idbRecords.values()),
    pruneExcept: async (keepRev) => {
      for (const k of Array.from(idbRecords.keys())) {
        if (k !== keepRev) idbRecords.delete(k);
      }
    },
    clearAll: async () => {
      idbRecords.clear();
    },
  });

  try {
    (globalThis as Record<string, unknown>).sessionStorage = mockSessionStorage;
    ProgressionService.resetMultiTabSyncStateForTest({ tabId: 'tab_storage_analyzer' });

    // Seed verbose multi-surface Capytorio Envelope v1 save, legacy v2 save, pretty-printed procedural config, settings, ghost & stale IDB record
    const verboseFactory = {
      format: 'capytorio-save-envelope',
      schemaVersion: 1,
      meta: { savedAtMs: 1000, totalMachineCount: 13, surfaceIds: ['capys_world', 'lava_world'], requiredTiers: { rails: false, space: false, planets: ['lava_world'] } },
      universe: { activeSurfaceId: 'capys_world', physicalSurfaceId: 'capys_world' },
      player: {
        pocketItems: { iron_plate: 50 },
        unlockedTechs: ['logistics', 'automation'],
        activeTechId: null,
        techDelivered: {},
        completedMilestones: [],
        altModeEnabled: true,
        rocketLaunches: 0,
        totalProduced: 0,
        score: 0,
      },
      surfaces: {
        capys_world: {
          surfaceId: 'capys_world',
          mapGen: { seed: 12345 },
          machines: Array.from({ length: 12 }, (_, i) => ({
            id: i + 1,
            type: 'belt',
            gx: i,
            gz: 0,
            dir: 1,
            inputBuffer: {},
            outputBuffer: {},
            beltItems: [],
          })),
          depletions: [],
          harvestedTrees: [],
        },
        lava_world: {
          surfaceId: 'lava_world',
          mapGen: { seed: 12345 },
          machines: [
            { id: 1, type: 'belt', gx: 1, gz: 1, dir: 1, inputBuffer: {}, outputBuffer: {}, beltItems: [] },
          ],
          depletions: [],
          harvestedTrees: [],
        },
      },
    };

    const statsWithFactory = {
      ...structuredClone(INITIAL_PLAYER_STATS),
      coins: 1200,
      capytorioFactory: verboseFactory,
    };
    env.store.set('capy_game_save_v3', JSON.stringify(statsWithFactory));
    env.store.set('capy_game_save_v2', JSON.stringify({ coins: 50, legacy: true }));
    env.store.set(
      'capy_game_procedural_config_v1',
      JSON.stringify(DEFAULT_PROCEDURAL_GAME_CONFIG, null, 2)
    );
    env.store.set('capy_game_settings_v1', JSON.stringify(DEFAULT_CAPY_SETTINGS));
    env.store.set(
      'capy_game_yuzu_ghost_v1',
      JSON.stringify({ version: 1, durationMs: 12340, frameCount: 2, sampleDtMs: 50, recordedAtIso: '2026-12-05T00:00:00Z', data: [0, 0, 0, 0, 0, 0] })
    );
    sessionMap.set('capy_game_last_route_v1', '#factory,10,10');
    idbRecords.set(99, {
      rev: 99,
      tabId: 'old_tab',
      updatedAtMs: 1000,
      bytes: 200,
      machineCount: 1,
      factoryJson: JSON.stringify({ format: 'capytorio-save-envelope', schemaVersion: 1, stale: 'x'.repeat(160) }),
    });

    const before = await analyzeBrowserSaveStorageAsync();
    assert.ok(before.totalBytes > 0);
    assert.equal(before.capytorioBreakdown.present, true);
    assert.equal(before.capytorioBreakdown.storageMode, 'inline');
    assert.equal(before.capytorioBreakdown.surfaceCount, 2);
    assert.equal(before.capytorioBreakdown.totalMachines, 13);
    assert.ok(before.categories.some((c) => c.id === 'capytorio_factory'));
    assert.ok(before.categories.some((c) => c.id === 'core_profile'));
    assert.ok(before.categories.some((c) => c.id === 'procedural_config'));
    assert.ok(before.categories.some((c) => c.id === 'game_settings'));
    assert.ok(before.categories.some((c) => c.id === 'yuzu_ghost'));
    assert.ok(before.categories.some((c) => c.id === 'reclaimable_legacy'));
    assert.equal(before.optimizationHints.hasLegacySaveKeys, true);
    assert.equal(before.optimizationHints.hasPrettyProceduralConfig, true);
    assert.equal(before.optimizationHints.staleIdbRevisionCount, 1);
    assert.equal(before.optimizationHints.hasCompactableFactoryDefaults, true);
    assert.ok(before.optimizationHints.totalReclaimableBytes > 500);
    assert.equal(formatStorageBytes(1536), '1.5 KB');

    // Run non-destructive storage compaction
    const compacted = await compactBrowserSaveStorageAsync();
    assert.ok(compacted.bytesReclaimed > 500, `Expected >500 B reclaimed, got ${compacted.bytesReclaimed}`);
    assert.equal(env.store.has('capy_game_save_v2'), false, 'Legacy v2 save should be removed when v3 exists');
    assert.equal(idbRecords.size, 0, 'Stale IndexedDB revision should be pruned');
    assert.equal(env.store.get('capy_game_procedural_config_v1')!.includes('\n'), false, 'Procedural config must be minified');

    const after = await analyzeBrowserSaveStorageAsync();
    assert.ok(after.totalBytes < before.totalBytes, 'Total storage bytes must decrease after compaction');
    assert.equal(after.optimizationHints.totalReclaimableBytes, 0);
    assert.equal(after.capytorioBreakdown.totalMachines, 13, 'Compaction must preserve all machines');
  } finally {
    setFactoryIdbAdapterForTest(null);
    if (prevSessionStorage === undefined) {
      delete (globalThis as Record<string, unknown>).sessionStorage;
    } else {
      (globalThis as Record<string, unknown>).sessionStorage = prevSessionStorage;
    }
    env.cleanup();
  }
});

test('Regression: compaction preserves circuit-wired machine IDs (machineIdA/B), altModeEnabled=false, compacts IDB overflow, and updates save meta', async () => {
  const env = installMockMultiTabBrowserEnv();
  const idbRecords = new Map<number, FactoryIdbRevisionRecord>();
  setFactoryIdbAdapterForTest({
    writeRevision: async (rec) => {
      idbRecords.set(rec.rev, rec);
      return true;
    },
    readRevision: async (rev) => idbRecords.get(rev) ?? null,
    listAllRevisions: async () => Array.from(idbRecords.values()),
    pruneExcept: async (keepRev) => {
      for (const rev of Array.from(idbRecords.keys())) {
        if (rev !== keepRev) idbRecords.delete(rev);
      }
    },
    clearAll: async () => {
      idbRecords.clear();
    },
  });

  try {
    ProgressionService.resetMultiTabSyncStateForTest({ tabId: 'tab_compact_regression' });

    // 1. Inline save with circuit wires using canonical machineIdA/machineIdB and altModeEnabled: false
    const inlineFactory = {
      format: 'capytorio-save-envelope',
      schemaVersion: 1,
      meta: { savedAtMs: 1000, totalMachineCount: 3, surfaceIds: ['capys_world'], requiredTiers: { rails: false, space: false, planets: [] } },
      universe: { activeSurfaceId: 'capys_world', physicalSurfaceId: 'capys_world' },
      player: {
        pocketItems: {},
        unlockedTechs: [],
        activeTechId: null,
        techDelivered: {},
        altModeEnabled: false,
        rocketLaunches: 0,
        totalProduced: 0,
        score: 0,
      },
      surfaces: {
        capys_world: {
          surfaceId: 'capys_world',
          mapGen: { seed: 42 },
          machines: [
            { id: 101, type: 'chest', gx: 0, gz: 0, dir: 0, inputBuffer: {}, outputBuffer: {}, beltItems: [] },
            { id: 202, type: 'inserter', gx: 1, gz: 0, dir: 1, inputBuffer: {}, outputBuffer: {}, beltItems: [] },
            { id: 303, type: 'belt', gx: 2, gz: 0, dir: 1, inputBuffer: {}, outputBuffer: {}, beltItems: [] },
          ],
          circuitWires: [{ color: 'red', machineIdA: 101, machineIdB: 202 }],
          depletions: [],
          harvestedTrees: [],
        },
      },
    };

    const statsInline = {
      ...structuredClone(INITIAL_PLAYER_STATS),
      capytorioFactory: inlineFactory,
    };
    env.store.set('capy_game_save_v3', JSON.stringify(statsInline));
    const revBefore = ProgressionService.readStoredSaveMeta()?.rev ?? 0;

    const inlineCompact = await compactBrowserSaveStorageAsync();
    assert.ok(inlineCompact.bytesReclaimed > 0);
    const savedInlineAfter = JSON.parse(env.store.get('capy_game_save_v3')!);
    const machinesAfter = savedInlineAfter.capytorioFactory.surfaces.capys_world.machines as Array<Record<string, unknown>>;
    assert.equal(machinesAfter[0].id, 101, 'Circuit-wired machineIdA must keep its numeric id');
    assert.equal(machinesAfter[1].id, 202, 'Circuit-wired machineIdB must keep its numeric id');
    assert.equal(machinesAfter[2].id, undefined, 'Unwired machine id should be stripped');
    assert.equal(
      savedInlineAfter.capytorioFactory.player.altModeEnabled,
      false,
      'Explicit altModeEnabled=false must never be stripped during compaction'
    );
    const revAfter = ProgressionService.readStoredSaveMeta()?.rev ?? 0;
    assert.ok(revAfter > revBefore, 'Compaction must advance capy_game_save_meta_v1 revision');

    // 2. IndexedDB-overflow megabase compaction compacts IDB payload, counts multi-surface machines, and records exact UTF-8 bytes
    const multiByteTag = '\u6c34'.repeat(24);
    const verboseIdbFactory = {
      format: 'capytorio-save-envelope',
      schemaVersion: 1,
      meta: { savedAtMs: 5000, totalMachineCount: 22, surfaceIds: ['capys_world', 'lava_world'], requiredTiers: { rails: false, space: false, planets: ['lava_world'] } },
      universe: { activeSurfaceId: 'capys_world', physicalSurfaceId: 'capys_world' },
      player: {
        pocketItems: {},
        unlockedTechs: [],
        activeTechId: null,
        techDelivered: {},
        altModeEnabled: true,
        blueprintLibrary: [
          { id: 'bp_utf8', label: multiByteTag, sourceMode: 'copy', createdAt: 1, width: 1, height: 1, entries: [] },
        ],
        rocketLaunches: 0,
        totalProduced: 0,
        score: 0,
      },
      surfaces: {
        capys_world: {
          surfaceId: 'capys_world',
          mapGen: { seed: 42 },
          machines: Array.from({ length: 20 }, (_, i) => ({
            id: i + 1,
            type: 'belt',
            gx: i,
            gz: 2,
            dir: 1,
            inputBuffer: {},
            outputBuffer: {},
            beltItems: [],
          })),
          circuitWires: [{ color: 'green', machineIdA: 3, machineIdB: 4 }],
          depletions: [],
          harvestedTrees: [],
        },
        lava_world: {
          surfaceId: 'lava_world',
          mapGen: { seed: 42 },
          machines: [
            { id: 1, type: 'belt', gx: 0, gz: 0, dir: 1, inputBuffer: {}, outputBuffer: {}, beltItems: [] },
            { id: 2, type: 'belt', gx: 1, gz: 0, dir: 1, inputBuffer: {}, outputBuffer: {}, beltItems: [] },
          ],
          depletions: [],
        },
      },
    };
    const verboseIdbJson = JSON.stringify(verboseIdbFactory);
    const verboseIdbBytes = measureUtf8ByteLength(verboseIdbJson);
    idbRecords.set(5, {
      rev: 5,
      tabId: 'tab_compact_regression',
      updatedAtMs: 5000,
      bytes: verboseIdbBytes,
      machineCount: 22,
      factoryJson: verboseIdbJson,
    });
    const statsOverflow = {
      ...structuredClone(INITIAL_PLAYER_STATS),
      capytorioFactory: undefined,
      capytorioFactoryOverflow: {
        store: FACTORY_IDB_DB_NAME,
        rev: 5,
        bytes: verboseIdbBytes,
        machineCount: 22,
        updatedAtMs: 5000,
      },
    };
    env.store.set('capy_game_save_v3', JSON.stringify(statsOverflow));

    const idbCompact = await compactBrowserSaveStorageAsync();
    assert.ok(idbCompact.bytesReclaimed > 0, 'IndexedDB overflow megabase must reclaim bytes on compact');
    const savedOverflowAfter = JSON.parse(env.store.get('capy_game_save_v3')!);
    const newRev = savedOverflowAfter.capytorioFactoryOverflow.rev as number;
    assert.ok(newRev > 5, 'Compacted IDB save must advance overflow revision pointer');
    assert.equal(idbRecords.size, 1, 'Old IDB revision must be pruned after committing compacted rev');
    const compactedIdbRec = idbRecords.get(newRev)!;
    const expectedUtf8Bytes = measureUtf8ByteLength(compactedIdbRec.factoryJson);
    assert.ok(expectedUtf8Bytes > compactedIdbRec.factoryJson.length, 'Multi-byte UTF-8 JSON exceeds UTF-16 length');
    assert.equal(compactedIdbRec.bytes, expectedUtf8Bytes, 'IDB record bytes must store UTF-8 byte length');
    assert.equal(
      savedOverflowAfter.capytorioFactoryOverflow.bytes,
      expectedUtf8Bytes,
      'Overflow pointer bytes must store UTF-8 byte length'
    );
    assert.equal(
      savedOverflowAfter.capytorioFactoryOverflow.machineCount,
      22,
      'IDB compaction must count machines across all surfaces'
    );
    const compactedIdbObj = JSON.parse(compactedIdbRec.factoryJson);
    assert.equal(compactedIdbObj.player.altModeEnabled, undefined, 'Default altModeEnabled=true should be omitted');
    assert.equal(compactedIdbObj.surfaces.capys_world.machines[2].id, 3, 'IDB compaction preserves machineIdA');
    assert.equal(compactedIdbObj.surfaces.capys_world.machines[3].id, 4, 'IDB compaction preserves machineIdB');
    assert.equal(compactedIdbObj.surfaces.capys_world.machines[0].id, undefined, 'IDB compaction strips unwired machine id');
  } finally {
    setFactoryIdbAdapterForTest(null);
    ProgressionService.resetMultiTabSyncStateForTest();
    env.cleanup();
  }
});

test('Regression: same-tab resetStats invalidates in-flight async IDB save so deleted save is never resurrected', async () => {
  const env = installMockMultiTabBrowserEnv();
  let releaseWrite!: () => void;
  const writeGate = new Promise<void>((resolve) => {
    releaseWrite = resolve;
  });
  const idbRecords = new Map<number, FactoryIdbRevisionRecord>();
  setFactoryIdbAdapterForTest({
    writeRevision: async (rec) => {
      await writeGate;
      idbRecords.set(rec.rev, rec);
      return true;
    },
    readRevision: async (rev) => idbRecords.get(rev) ?? null,
    listAllRevisions: async () => Array.from(idbRecords.values()),
    pruneExcept: async (keepRev) => {
      for (const rev of Array.from(idbRecords.keys())) {
        if (rev !== keepRev) idbRecords.delete(rev);
      }
    },
    clearAll: async () => {
      idbRecords.clear();
    },
  });

  try {
    ProgressionService.resetMultiTabSyncStateForTest({ tabId: 'tab_epoch_guard' });
    ProgressionService.setFactoryOverflowThresholdForTest(256);

    const hugeFactory = {
      format: 'capytorio-save-envelope' as const,
      schemaVersion: 1 as const,
      meta: { savedAtMs: 1000, totalMachineCount: 15, surfaceIds: ['capys_world'], requiredTiers: { rails: false, space: false, planets: [] } },
      universe: { activeSurfaceId: 'capys_world', physicalSurfaceId: 'capys_world' as const },
      player: {
        pocketItems: { iron_plate: 999 },
        unlockedTechs: [],
        activeTechId: null,
        techDelivered: {},
        rocketLaunches: 0,
        totalProduced: 0,
        score: 0,
      },
      surfaces: {
        capys_world: {
          surfaceId: 'capys_world',
          mapGen: { seed: 99 },
          machines: Array.from({ length: 15 }, (_, i) => ({
            id: i + 1,
            type: 'belt' as const,
            gx: i,
            gz: 0,
            dir: 1 as const,
          })),
          depletions: [],
        },
      },
    } as unknown as NonNullable<typeof INITIAL_PLAYER_STATS.capytorioFactory>;

    ProgressionService.saveStats({
      ...structuredClone(INITIAL_PLAYER_STATS),
      coins: 50000,
      capytorioFactory: hugeFactory,
    });

    // While IDB staging is still awaiting writeGate, the user resets all save data
    ProgressionService.resetStats();

    // Now unblock the stale in-flight IDB write and wait for it to settle
    releaseWrite();
    await ProgressionService.waitForPendingFactorySaves();

    const storedAfter = JSON.parse(env.store.get('capy_game_save_v3')!);
    assert.equal(storedAfter.coins, INITIAL_PLAYER_STATS.coins, 'Stale async save must not resurrect coins after resetStats');
    assert.equal(
      storedAfter.capytorioFactoryOverflow,
      undefined,
      'Stale async save must not attach an overflow pointer after resetStats'
    );
  } finally {
    ProgressionService.setFactoryOverflowThresholdForTest();
    setFactoryIdbAdapterForTest(null);
    ProgressionService.resetMultiTabSyncStateForTest();
    env.cleanup();
  }
});

test('Regression: concurrent other-tab IDB save during compaction is never overwritten or pruned', async () => {
  const env = installMockMultiTabBrowserEnv();
  const idbRecords = new Map<number, FactoryIdbRevisionRecord>();
  let simulateOtherTabMidStage = false;

  setFactoryIdbAdapterForTest({
    writeRevision: async (rec) => {
      if (simulateOtherTabMidStage) {
        simulateOtherTabMidStage = false;
        // Tab B concurrently writes authoritative rev 7 to IDB and advances save meta before Tab A commits
        const tabBJson = JSON.stringify({
          format: 'capytorio-save-envelope',
          schemaVersion: 1,
          universe: { activeSurfaceId: 'capys_world', physicalSurfaceId: 'capys_world' },
          player: { pocketItems: {}, unlockedTechs: [], activeTechId: null, techDelivered: {}, rocketLaunches: 0, totalProduced: 0, score: 0 },
          surfaces: { capys_world: { surfaceId: 'capys_world', mapGen: { seed: 7 }, machines: [{ type: 'chest', gx: 9, gz: 9, dir: 0 }] } },
        });
        idbRecords.set(7, {
          rev: 7,
          tabId: 'tab_B_winner',
          updatedAtMs: 9000,
          bytes: measureUtf8ByteLength(tabBJson),
          machineCount: 1,
          factoryJson: tabBJson,
        });
        env.store.set(
          SAVE_META_KEY,
          JSON.stringify({ rev: 7, tabId: 'tab_B_winner', updatedAtMs: 9000, kind: 'save' })
        );
      }
      idbRecords.set(rec.rev, rec);
      return true;
    },
    readRevision: async (rev) => idbRecords.get(rev) ?? null,
    listAllRevisions: async () => Array.from(idbRecords.values()),
    pruneExcept: async (keepRev) => {
      for (const rev of Array.from(idbRecords.keys())) {
        if (rev !== keepRev) idbRecords.delete(rev);
      }
    },
    clearAll: async () => {
      idbRecords.clear();
    },
  });

  try {
    ProgressionService.resetMultiTabSyncStateForTest({ tabId: 'tab_A_compactor' });

    const verboseFactory = {
      format: 'capytorio-save-envelope',
      schemaVersion: 1,
      meta: { savedAtMs: 5000, totalMachineCount: 15, surfaceIds: ['capys_world'], requiredTiers: { rails: false, space: false, planets: [] } },
      universe: { activeSurfaceId: 'capys_world', physicalSurfaceId: 'capys_world' },
      player: {
        pocketItems: {},
        unlockedTechs: [],
        activeTechId: null,
        techDelivered: {},
        rocketLaunches: 0,
        totalProduced: 0,
        score: 0,
      },
      surfaces: {
        capys_world: {
          surfaceId: 'capys_world',
          mapGen: { seed: 7 },
          machines: Array.from({ length: 15 }, (_, i) => ({
            id: i + 1,
            type: 'belt',
            gx: i,
            gz: 0,
            dir: 1,
            inputBuffer: {},
            outputBuffer: {},
            beltItems: [],
          })),
          depletions: [],
        },
      },
    };
    const verboseJson = JSON.stringify(verboseFactory);

    // Case 1: Tab B already advanced meta to rev 6 before Tab A starts compacting rev 5
    idbRecords.set(5, {
      rev: 5,
      tabId: 'tab_A_compactor',
      updatedAtMs: 5000,
      bytes: measureUtf8ByteLength(verboseJson),
      machineCount: 15,
      factoryJson: verboseJson,
    });
    idbRecords.set(6, {
      rev: 6,
      tabId: 'tab_B_winner',
      updatedAtMs: 6000,
      bytes: 120,
      machineCount: 2,
      factoryJson: JSON.stringify({ format: 'capytorio-save-envelope', schemaVersion: 1, tabB: true }),
    });
    env.store.set(
      'capy_game_save_v3',
      JSON.stringify({
        ...structuredClone(INITIAL_PLAYER_STATS),
        capytorioFactoryOverflow: {
          store: FACTORY_IDB_DB_NAME,
          rev: 5,
          bytes: verboseJson.length,
          machineCount: 15,
          updatedAtMs: 5000,
        },
      })
    );
    env.store.set(
      SAVE_META_KEY,
      JSON.stringify({ rev: 6, tabId: 'tab_B_winner', updatedAtMs: 6000, kind: 'save' })
    );

    const resBefore = await compactBrowserSaveStorageAsync();
    assert.equal(resBefore.bytesReclaimed, 0, 'Conflicting tab must not compact or prune IDB');
    assert.ok(idbRecords.has(6), 'Tab B rev 6 must remain untouched in IDB');
    assert.equal(idbRecords.get(6)!.tabId, 'tab_B_winner', 'Tab B rev 6 must not be overwritten');

    // Case 2: Tab A holds ownership at start, then Tab B writes rev 7 mid-staging before Tab A commits
    ProgressionService.resetMultiTabSyncStateForTest({ tabId: 'tab_A_compactor' });
    idbRecords.delete(6);
    env.store.set(
      SAVE_META_KEY,
      JSON.stringify({ rev: 5, tabId: 'tab_A_compactor', updatedAtMs: 5000, kind: 'save' })
    );
    ProgressionService.loadStats(true);
    simulateOtherTabMidStage = true;

    const resMid = await compactBrowserSaveStorageAsync();
    assert.equal(resMid.bytesReclaimed, 0, 'Mid-flight conflict must abort compaction commit');
    assert.ok(idbRecords.has(7), 'Tab B authoritative rev 7 must NEVER be pruned on rollback');
    assert.equal(idbRecords.get(7)!.tabId, 'tab_B_winner');
  } finally {
    setFactoryIdbAdapterForTest(null);
    ProgressionService.resetMultiTabSyncStateForTest();
    env.cleanup();
  }
});

test('Regression (Bug 4): UTF-8 byte-length save overflow threshold & cached IndexedDB connection handle with onversionchange cleanup', async () => {
  // 1. Multi-byte UTF-8 characters must be counted in UTF-8 bytes, not UTF-16 .length
  const ascii = 'capy';
  const multiByte = '\u6c34'.repeat(40); // 40 UTF-16 code units = 120 UTF-8 bytes (3 bytes each)
  assert.equal(measureUtf8ByteLength(ascii), 4);
  assert.equal(multiByte.length, 40);
  assert.equal(measureUtf8ByteLength(multiByte), 120);

  const idbRecords = new Map<number, FactoryIdbRevisionRecord>();
  setFactoryIdbAdapterForTest({
    writeRevision: async (rec) => {
      idbRecords.set(rec.rev, rec);
      return true;
    },
    readRevision: async (rev) => idbRecords.get(rev) ?? null,
    listAllRevisions: async () => Array.from(idbRecords.values()),
    pruneExcept: async (keepRev) => {
      for (const k of Array.from(idbRecords.keys())) {
        if (k !== keepRev) idbRecords.delete(k);
      }
    },
    clearAll: async () => {
      idbRecords.clear();
    },
  });

  try {
    const payload = { version: 7, mapGen: { seed: 1 }, machines: [], note: multiByte };
    const json = JSON.stringify(payload);
    const utf16Len = json.length;
    const utf8Bytes = measureUtf8ByteLength(json);
    assert.ok(utf8Bytes > utf16Len + 40, 'Multi-byte JSON must exceed UTF-16 length by >40 bytes');

    // Threshold sits strictly between UTF-16 length and UTF-8 byte length -> must overflow!
    const threshold = utf16Len + 10;
    const staged = await stageFactorySaveOffThread({
      rev: 1,
      tabId: 'tab_utf8',
      updatedAtMs: 1234,
      machineCount: 0,
      overflowThresholdBytes: threshold,
      factorySnapshot: payload,
    });
    assert.equal(staged.ok, true);
    assert.equal(staged.overflowed, true, 'UTF-8 byte measurement must trigger overflow even when .length < threshold');
    assert.equal(staged.bytes, utf8Bytes);
    assert.equal(idbRecords.get(1)?.bytes, utf8Bytes);
  } finally {
    setFactoryIdbAdapterForTest(null);
  }

  // 2. Real IndexedDB handle caching & onversionchange invalidation
  const prevIndexedDb = (globalThis as Record<string, unknown>).indexedDB;
  let openCalls = 0;
  let closeCalls = 0;
  const mockStore = new Map<number, FactoryIdbRevisionRecord>();
  const openedDbs: Array<{ onversionchange: (() => void) | null; onclose: (() => void) | null }> = [];

  const mockIndexedDb = {
    open: () => {
      openCalls++;
      const req: Record<string, unknown> = {
        result: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      };
      const fakeDb = {
        objectStoreNames: { contains: () => true },
        onversionchange: null as (() => void) | null,
        onclose: null as (() => void) | null,
        close: () => {
          closeCalls++;
        },
        transaction: () => {
          const tx: Record<string, unknown> = {
            oncomplete: null,
            onerror: null,
            onabort: null,
            objectStore: () => ({
              put: (rec: FactoryIdbRevisionRecord) => {
                mockStore.set(rec.rev, rec);
                queueMicrotask(() => {
                  (tx.oncomplete as (() => void) | null)?.();
                });
              },
              get: (rev: number) => {
                const getReq: Record<string, unknown> = {
                  result: mockStore.get(rev),
                  onsuccess: null,
                  onerror: null,
                };
                queueMicrotask(() => {
                  (getReq.onsuccess as (() => void) | null)?.();
                });
                return getReq;
              },
            }),
          };
          return tx;
        },
      };
      openedDbs.push(fakeDb);
      req.result = fakeDb;
      queueMicrotask(() => {
        (req.onsuccess as (() => void) | null)?.();
      });
      return req;
    },
  };

  try {
    closeCachedFactoryIdb();
    (globalThis as Record<string, unknown>).indexedDB = mockIndexedDb;

    const okWrite = await writeFactoryRevisionToIdb({
      rev: 10,
      tabId: 'tab_cache',
      updatedAtMs: 5000,
      bytes: 20,
      machineCount: 1,
      factoryJson: '{"format":"capytorio-save-envelope","schemaVersion":1}',
    });
    assert.equal(okWrite, true);
    const readBack = await readFactoryRevisionFromIdb(10);
    assert.equal(readBack?.factoryJson, '{"format":"capytorio-save-envelope","schemaVersion":1}');
    assert.equal(openCalls, 1, 'Second IDB transaction must reuse cached IDBDatabase handle');
    assert.equal(closeCalls, 0, 'Cached IDBDatabase must stay open across transactions');

    // Simulate another tab upgrading schema -> onversionchange closes & clears cache
    openedDbs[0].onversionchange?.();
    assert.equal(closeCalls, 1, 'onversionchange must close cached IDBDatabase handle');

    const readAfterUpgrade = await readFactoryRevisionFromIdb(10);
    assert.equal(readAfterUpgrade?.factoryJson, '{"format":"capytorio-save-envelope","schemaVersion":1}');
    assert.equal(openCalls, 2, 'Next operation after onversionchange must open a fresh IDBDatabase handle');
  } finally {
    closeCachedFactoryIdb();
    if (prevIndexedDb === undefined) {
      delete (globalThis as Record<string, unknown>).indexedDB;
    } else {
      (globalThis as Record<string, unknown>).indexedDB = prevIndexedDb;
    }
  }
});

test('Phase 2: Non-worker IDB overflow advances SAVE_META_KEY once matching pointer rev, and SaveSyncMath counts multi-surface Envelope v1 machines', async () => {
  const idbRecords = new Map<number, FactoryIdbRevisionRecord>();
  const env = installMockMultiTabBrowserEnv();
  setFactoryIdbAdapterForTest({
    writeRevision: async (rec) => {
      idbRecords.set(rec.rev, rec);
      return true;
    },
    readRevision: async (rev) => idbRecords.get(rev) ?? null,
    listAllRevisions: async () => Array.from(idbRecords.values()),
    pruneExcept: async (keepRev) => {
      for (const k of Array.from(idbRecords.keys())) {
        if (k !== keepRev) idbRecords.delete(k);
      }
    },
    clearAll: async () => {
      idbRecords.clear();
    },
  });

  try {
    ProgressionService.resetMultiTabSyncStateForTest({ tabId: 'tab_single_rev_overflow' });
    ProgressionService.setFactoryOverflowThresholdForTest(200);

    const multiSurfaceEnvelope = {
      format: 'capytorio-save-envelope' as const,
      schemaVersion: 1 as const,
      meta: {
        savedAtMs: 5000,
        totalMachineCount: 15,
        surfaceIds: ['capys_world', 'lava_world'],
        requiredTiers: { rails: false, space: false, planets: ['lava_world' as const] },
      },
      universe: { activeSurfaceId: 'capys_world', physicalSurfaceId: 'capys_world' as const },
      player: {
        pocketItems: { iron_plate: 50 },
        unlockedTechs: ['automation'],
        activeTechId: null,
        techDelivered: {},
        rocketLaunches: 0,
        totalProduced: 0,
        score: 0,
      },
      surfaces: {
        capys_world: {
          surfaceId: 'capys_world',
          mapGen: { seed: 11 },
          machines: Array.from({ length: 10 }, (_, i) => ({
            type: 'belt' as const,
            gx: i,
            gz: 0,
            dir: 1 as const,
          })),
        },
        lava_world: {
          surfaceId: 'lava_world',
          mapGen: { seed: 11 },
          machines: Array.from({ length: 5 }, (_, i) => ({
            type: 'belt' as const,
            gx: i,
            gz: 2,
            dir: 1 as const,
          })),
        },
      },
    } as unknown as NonNullable<typeof INITIAL_PLAYER_STATS.capytorioFactory>;

    // 1. SaveSyncMath counts machines across all surfaces (10 + 5 = 15)
    const summary = buildSaveSnapshotSummary({
      stats: { ...structuredClone(INITIAL_PLAYER_STATS), capytorioFactory: multiSurfaceEnvelope },
    });
    assert.equal(summary.capytorioEntities, 15, 'SaveSyncMath must sum machines across all surfaces');

    // 2. Non-worker overflow commit bumps SAVE_META_KEY exactly once so meta.rev === pointer.rev
    const revBefore = ProgressionService.readStoredSaveMeta()?.rev ?? 0;
    ProgressionService.saveStats({
      ...structuredClone(INITIAL_PLAYER_STATS),
      coins: 999,
      capytorioFactory: multiSurfaceEnvelope,
    });
    await ProgressionService.flushPendingOverflowCommitForTest();

    const metaAfter = ProgressionService.readStoredSaveMeta()!;
    const saved = JSON.parse(env.store.get('capy_game_save_v3')!);
    assert.equal(metaAfter.rev, revBefore + 1, 'Non-worker IDB overflow must advance SAVE_META_KEY exactly once');
    assert.equal(saved.capytorioFactoryOverflow.rev, metaAfter.rev, 'Overflow pointer rev must equal SAVE_META_KEY rev');
    assert.equal(saved.capytorioFactoryOverflow.machineCount, 15, 'Overflow pointer must record multi-surface machineCount');

    // 3. Importing an oversized Envelope v1 bundle commits IDB overflow cleanly with matching kind='import'
    const bundleJson = JSON.stringify({
      schema: 'capygame-save-bundle-v2',
      exportedAtIso: new Date(6000).toISOString(),
      updatedAtMs: 6000,
      stats: {
        ...structuredClone(INITIAL_PLAYER_STATS),
        coins: 2048,
        capytorioFactory: multiSurfaceEnvelope,
      },
      settings: structuredClone(DEFAULT_CAPY_SETTINGS),
    });
    const importRes = ProgressionService.importSaveBundleJson(bundleJson);
    assert.equal(importRes.ok, true);
    await ProgressionService.flushPendingOverflowCommitForTest();

    const importedRaw = JSON.parse(env.store.get('capy_game_save_v3')!);
    const importedMeta = ProgressionService.readStoredSaveMeta()!;
    assert.equal(importedRaw.coins, 2048);
    assert.equal(importedRaw.capytorioFactoryOverflow.rev, importedMeta.rev);
    assert.equal(importedMeta.kind, 'import');
    assert.equal(importedRaw.capytorioFactoryOverflow.machineCount, 15);
  } finally {
    ProgressionService.setFactoryOverflowThresholdForTest();
    setFactoryIdbAdapterForTest(null);
    ProgressionService.resetMultiTabSyncStateForTest();
    env.cleanup();
  }
});

test('CloudSyncService & ProgressionService: distinguish 403/429/503 Drive errors from 401 auth expiry and recover dangling IDB overflow pointers', async () => {
  const env = installMockMultiTabBrowserEnv();
  try {
    ProgressionService.resetMultiTabSyncStateForTest({ tabId: 'tab_cloud_err' });

    // 1. Simulate a dangling capytorioFactoryOverflow pointer whose IDB record was evicted/missing
    setFactoryIdbAdapterForTest({
      writeRevision: async () => true,
      readRevision: async () => null,
      listAllRevisions: async () => [],
      pruneExcept: async () => {},
      clearAll: async () => {},
    });
    const danglingStats = {
      ...structuredClone(INITIAL_PLAYER_STATS),
      coins: 777,
      capytorioFactory: undefined,
      capytorioFactoryOverflow: {
        rev: 42,
        updatedAtMs: 5000,
        bytes: 120_000,
        machineCount: 88,
      },
    };
    env.store.set('capy_game_save_v3', JSON.stringify(danglingStats));
    const hydrated = await ProgressionService.hydrateOverflowFactoryAsync(danglingStats as any);
    assert.equal(hydrated.coins, 777, 'Non-factory stats must remain intact when IDB record is missing');
    assert.equal(
      hydrated.capytorioFactory,
      undefined,
      'Dangling IDB overflow pointer must fail safely without throwing'
    );

    // 2. Drive REST helper distinguishes transient/quota 403/429/503 failures from 401 CloudAuthExpiredError
    const { findDriveSaveFile, CloudAuthExpiredError } = await import('./CloudSyncService');
    for (const statusCode of [403, 429, 503]) {
      const mockFetch = (async () =>
        new Response(JSON.stringify({ error: { message: `Simulated ${statusCode}` } }), {
          status: statusCode,
          headers: { 'Content-Type': 'application/json' },
        })) as typeof fetch;
      await assert.rejects(
        () => findDriveSaveFile('mem-only-token-test', mockFetch),
        (err: unknown) => {
          assert.ok(err instanceof Error);
          assert.equal(
            err instanceof CloudAuthExpiredError,
            false,
            `HTTP ${statusCode} must NOT trigger CloudAuthExpiredError`
          );
          assert.ok(err.message.includes(String(statusCode)));
          return true;
        }
      );
    }
  } finally {
    setFactoryIdbAdapterForTest(null);
    ProgressionService.resetMultiTabSyncStateForTest();
    env.cleanup();
  }
});







