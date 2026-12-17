import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_CAPY_SETTINGS, INITIAL_PLAYER_STATS } from '../types';
import { DEFAULT_PROCEDURAL_GAME_CONFIG, cloneProceduralConfig } from '../config/ProceduralGameConfig';
import {
  CAPYGAME_SAVE_BUNDLE_GZIP_SCHEMA,
  CAPYTORIO_FACTORY_EXPORT_GZIP_SCHEMA,
  FACTORY_IDB_OVERFLOW_BYTES,
  ProgressionService,
  SAVE_META_KEY,
  SAVE_SYNC_CHANNEL_NAME,
  type CrossTabSyncEvent,
} from './ProgressionService';
import {
  FACTORY_IDB_DB_NAME,
  closeCachedFactoryIdb,
  createInMemoryFactoryIdbAdapter,
  measureUtf8ByteLength,
  pruneFactoryRevisionsInIdb,
  readFactoryEnvelopeFromIdb,
  readFactoryManifestFromIdb,
  setFactoryIdbAdapterForTest,
  stageFactorySaveOffThread,
  writeFactoryManifestAndBlobsToIdb,
  type FactoryIdbCompressedBlobRecord,
  type FactoryIdbManifestRecord,
} from './FactoryIndexedDbStore';
import {
  base64ToBytes,
  bytesToBase64,
  compressUtf8Gzip,
  decompressUtf8Gzip,
  hashUtf8Content,
  isGzipBytes,
} from './SaveCompressionCodec';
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

test('Save Bundle validation: clamps v2 bundles cleanly and rejects retired v1 or malformed payloads', () => {
  const v2Payload = JSON.stringify({
    schema: 'capygame-save-bundle-v2',
    exportedAtIso: '2026-11-20T12:00:00.000Z',
    stats: { dna: 88, coins: 333, prestigeLevel: 2 },
    settings: { fov: 999, gpuQualityPreset: 'high' },
  });

  const res = ProgressionService.parseAndValidateSaveBundle(v2Payload);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.schema, 'capygame-save-bundle-v2');
  assert.equal(res.stats.dna, 88);
  assert.equal(res.stats.coins, 333);
  assert.equal(res.settings.fov, 75); // Clamped to safe max
  assert.equal(res.proceduralConfig, null);

  const retiredV1 = ProgressionService.parseAndValidateSaveBundle(
    JSON.stringify({ schema: 'capygame-save-bundle-v1', stats: { dna: 1 } })
  );
  assert.equal(retiredV1.ok, false);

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
    schemaVersion: 2,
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
  assert.equal(parsed.capytorioFactory.schemaVersion, 2);
  assert.equal(parsed.capytorioFactory.surfaces.capys_world.machines.length, 1);

  // Empty shell edge case
  const fromEmpty = ProgressionService.assembleStatsJsonWithPrebakedFactory('{}', factoryJson);
  assert.equal(JSON.parse(fromEmpty).capytorioFactory.schemaVersion, 2);

  // 2. End-to-end off-thread save staging (below threshold inline + above threshold IDB overflow + multi-tab guard)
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

  const idb = createInMemoryFactoryIdbAdapter();
  setFactoryIdbAdapterForTest(idb.adapter);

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
      schemaVersion: 2,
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
    assert.equal(idb.manifests.size, 0);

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
    assert.equal(savedInline.capytorioFactory.schemaVersion, 2);
    assert.equal(savedInline.capytorioFactoryOverflow, undefined);

    // 2b. Large multi-surface factory overflows to IndexedDB v2 gzipped per-surface store and writes compact pointer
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
      schemaVersion: 2,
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
    assert.equal(idb.manifests.size, 1);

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
  const idb = createInMemoryFactoryIdbAdapter();
  const env = installMockMultiTabBrowserEnv();
  setFactoryIdbAdapterForTest(idb.adapter);

  try {
    ProgressionService.resetMultiTabSyncStateForTest({ tabId: 'tab_orbit_safe' });
    ProgressionService.setFactoryOverflowThresholdForTest(120);

    // 1. Overflow a Capytorio megabase snapshot into IndexedDB v2
    const bigFactory = {
      format: 'capytorio-save-envelope',
      schemaVersion: 2,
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
  const idb = createInMemoryFactoryIdbAdapter();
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

  setFactoryIdbAdapterForTest(idb.adapter);

  try {
    (globalThis as Record<string, unknown>).sessionStorage = mockSessionStorage;
    ProgressionService.resetMultiTabSyncStateForTest({ tabId: 'tab_storage_analyzer' });

    const verboseFactory = {
      format: 'capytorio-save-envelope',
      schemaVersion: 2,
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
    // Seed a stale IDB v2 manifest + orphan blob
    idb.blobs.set('stale_blob_hash', {
      hash: 'stale_blob_hash',
      kind: 'player',
      encoding: 'utf8-json',
      jsonText: '{"stale":"' + 'x'.repeat(200) + '"}',
      bytes: 220,
      rawBytes: 220,
      updatedAtMs: 1000,
    });
    idb.manifests.set(99, {
      rev: 99,
      tabId: 'old_tab',
      updatedAtMs: 1000,
      bytes: 300,
      rawBytes: 300,
      machineCount: 1,
      format: 'capytorio-save-envelope',
      schemaVersion: 2,
      meta: {},
      universe: { activeSurfaceId: 'capys_world', physicalSurfaceId: 'capys_world' },
      playerBlobHash: 'stale_blob_hash',
      surfaceBlobHashes: {},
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
    assert.equal(idb.manifests.size, 0, 'Stale IndexedDB manifest should be pruned');
    assert.equal(idb.blobs.size, 0, 'Orphan IndexedDB blob should be pruned');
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

test('Regression: compaction preserves circuit-wired & spoilage-referenced IDs, altModeEnabled=false, compacts IDB v2 overflow, and updates save meta', async () => {
  const env = installMockMultiTabBrowserEnv();
  const idb = createInMemoryFactoryIdbAdapter();
  setFactoryIdbAdapterForTest(idb.adapter);

  try {
    ProgressionService.resetMultiTabSyncStateForTest({ tabId: 'tab_compact_regression' });

    // 1. Inline save with circuit wires, spoilageState ID refs, and altModeEnabled: false
    const inlineFactory = {
      format: 'capytorio-save-envelope',
      schemaVersion: 2,
      meta: { savedAtMs: 1000, totalMachineCount: 4, surfaceIds: ['capys_world'], requiredTiers: { rails: false, space: false, planets: [] } },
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
            { id: 404, type: 'chest', gx: 3, gz: 0, dir: 0, inputBuffer: {}, outputBuffer: {}, beltItems: [] },
          ],
          circuitWires: [{ color: 'red', machineIdA: 101, machineIdB: 202 }],
          spoilageState: { slotStacks: [['c:404:yuzu_mash', 5, 0.75]] },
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
    assert.equal(machinesAfter[2].id, undefined, 'Unwired & unreferenced machine id should be stripped');
    assert.equal(machinesAfter[3].id, 404, 'Spoilage-referenced chest id must be preserved');
    assert.equal(
      savedInlineAfter.capytorioFactory.player.altModeEnabled,
      false,
      'Explicit altModeEnabled=false must never be stripped during compaction'
    );
    const revAfter = ProgressionService.readStoredSaveMeta()?.rev ?? 0;
    assert.ok(revAfter > revBefore, 'Compaction must advance capy_game_save_meta_v1 revision');

    // 2. IndexedDB v2 gzipped megabase compaction compacts IDB payload, preserves wired IDs, and updates manifest
    const multiByteTag = '\u6c34'.repeat(24);
    const verboseIdbFactory = {
      format: 'capytorio-save-envelope',
      schemaVersion: 2,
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
    const stagedInitial = await stageFactorySaveOffThread({
      rev: 5,
      tabId: 'tab_compact_regression',
      updatedAtMs: 5000,
      machineCount: 22,
      overflowThresholdBytes: 100,
      factorySnapshot: verboseIdbFactory,
      forceIdb: true,
    });
    assert.equal(stagedInitial.ok, true);
    const statsOverflow = {
      ...structuredClone(INITIAL_PLAYER_STATS),
      capytorioFactory: undefined,
      capytorioFactoryOverflow: {
        store: FACTORY_IDB_DB_NAME,
        rev: 5,
        bytes: stagedInitial.bytes,
        rawBytes: stagedInitial.rawBytes,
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
    assert.equal(idb.manifests.size, 1, 'Old IDB manifest must be pruned after committing compacted rev');
    assert.equal(
      savedOverflowAfter.capytorioFactoryOverflow.machineCount,
      22,
      'IDB compaction must count machines across all surfaces'
    );
    const compactedIdbObj = (await readFactoryEnvelopeFromIdb(newRev)) as any;
    assert.ok(compactedIdbObj);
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
  const idb = createInMemoryFactoryIdbAdapter();
  setFactoryIdbAdapterForTest({
    ...idb.adapter,
    writeManifestAndBlobs: async (manifest, blobs) => {
      await writeGate;
      return idb.adapter.writeManifestAndBlobs(manifest, blobs);
    },
  });

  try {
    ProgressionService.resetMultiTabSyncStateForTest({ tabId: 'tab_epoch_guard' });
    ProgressionService.setFactoryOverflowThresholdForTest(256);

    const hugeFactory = {
      format: 'capytorio-save-envelope' as const,
      schemaVersion: 2 as const,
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
  const idb = createInMemoryFactoryIdbAdapter();
  let simulateOtherTabMidStage = false;

  setFactoryIdbAdapterForTest({
    ...idb.adapter,
    writeManifestAndBlobs: async (manifest, blobs) => {
      if (simulateOtherTabMidStage) {
        simulateOtherTabMidStage = false;
        // Tab B concurrently writes authoritative rev 7 to IDB and advances save meta before Tab A commits
        idb.blobs.set('tab_b_blob', {
          hash: 'tab_b_blob',
          kind: 'player',
          encoding: 'utf8-json',
          jsonText: '{}',
          bytes: 2,
          rawBytes: 2,
          updatedAtMs: 9000,
        });
        idb.manifests.set(7, {
          rev: 7,
          tabId: 'tab_B_winner',
          updatedAtMs: 9000,
          bytes: 80,
          rawBytes: 80,
          machineCount: 1,
          format: 'capytorio-save-envelope',
          schemaVersion: 2,
          meta: {},
          universe: { activeSurfaceId: 'capys_world', physicalSurfaceId: 'capys_world' },
          playerBlobHash: 'tab_b_blob',
          surfaceBlobHashes: {},
        });
        env.store.set(
          SAVE_META_KEY,
          JSON.stringify({ rev: 7, tabId: 'tab_B_winner', updatedAtMs: 9000, kind: 'save' })
        );
      }
      return idb.adapter.writeManifestAndBlobs(manifest, blobs);
    },
  });

  try {
    ProgressionService.resetMultiTabSyncStateForTest({ tabId: 'tab_A_compactor' });

    const verboseFactory = {
      format: 'capytorio-save-envelope',
      schemaVersion: 2,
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
    const staged5 = await stageFactorySaveOffThread({
      rev: 5,
      tabId: 'tab_A_compactor',
      updatedAtMs: 5000,
      machineCount: 15,
      overflowThresholdBytes: 100,
      factorySnapshot: verboseFactory,
      forceIdb: true,
    });
    assert.equal(staged5.ok, true);

    // Case 1: Tab B already advanced meta to rev 6 before Tab A starts compacting rev 5
    idb.manifests.set(6, {
      rev: 6,
      tabId: 'tab_B_winner',
      updatedAtMs: 6000,
      bytes: 120,
      rawBytes: 120,
      machineCount: 2,
      format: 'capytorio-save-envelope',
      schemaVersion: 2,
      meta: {},
      universe: { activeSurfaceId: 'capys_world', physicalSurfaceId: 'capys_world' },
      playerBlobHash: 'tab_b_6',
      surfaceBlobHashes: {},
    });
    env.store.set(
      'capy_game_save_v3',
      JSON.stringify({
        ...structuredClone(INITIAL_PLAYER_STATS),
        capytorioFactoryOverflow: {
          store: FACTORY_IDB_DB_NAME,
          rev: 5,
          bytes: staged5.bytes,
          rawBytes: staged5.rawBytes,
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
    assert.ok(idb.manifests.has(6), 'Tab B rev 6 must remain untouched in IDB');
    assert.equal(idb.manifests.get(6)!.tabId, 'tab_B_winner', 'Tab B rev 6 must not be overwritten');

    // Case 2: Tab A holds ownership at start, then Tab B writes rev 7 mid-staging before Tab A commits
    ProgressionService.resetMultiTabSyncStateForTest({ tabId: 'tab_A_compactor' });
    idb.manifests.delete(6);
    env.store.set(
      SAVE_META_KEY,
      JSON.stringify({ rev: 5, tabId: 'tab_A_compactor', updatedAtMs: 5000, kind: 'save' })
    );
    ProgressionService.loadStats(true);
    simulateOtherTabMidStage = true;

    const resMid = await compactBrowserSaveStorageAsync();
    assert.equal(resMid.bytesReclaimed, 0, 'Mid-flight conflict must abort compaction commit');
    assert.ok(idb.manifests.has(7), 'Tab B authoritative rev 7 must NEVER be pruned on rollback');
    assert.equal(idb.manifests.get(7)!.tabId, 'tab_B_winner');
  } finally {
    setFactoryIdbAdapterForTest(null);
    ProgressionService.resetMultiTabSyncStateForTest();
    env.cleanup();
  }
});

test('Regression (Bug 4): UTF-8 byte-length save overflow threshold & cached IndexedDB v2 handle with onversionchange cleanup', async () => {
  // 1. Multi-byte UTF-8 characters must be counted in UTF-8 bytes, not UTF-16 .length
  const ascii = 'capy';
  const multiByte = '\u6c34'.repeat(40); // 40 UTF-16 code units = 120 UTF-8 bytes (3 bytes each)
  assert.equal(measureUtf8ByteLength(ascii), 4);
  assert.equal(multiByte.length, 40);
  assert.equal(measureUtf8ByteLength(multiByte), 120);

  const idb = createInMemoryFactoryIdbAdapter();
  setFactoryIdbAdapterForTest(idb.adapter);

  try {
    const payload = {
      format: 'capytorio-save-envelope',
      schemaVersion: 2,
      meta: { savedAtMs: 1234, totalMachineCount: 0, surfaceIds: ['capys_world'], requiredTiers: { rails: false, space: false, planets: [] } },
      universe: { activeSurfaceId: 'capys_world', physicalSurfaceId: 'capys_world' },
      player: { pocketItems: {}, unlockedTechs: [], activeTechId: null, techDelivered: {}, note: multiByte, rocketLaunches: 0, totalProduced: 0, score: 0 },
      surfaces: { capys_world: { surfaceId: 'capys_world', mapGen: { seed: 1 }, machines: [] } },
    };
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
    assert.ok(staged.rawBytes && staged.rawBytes > threshold);
    assert.ok(idb.manifests.has(1));
  } finally {
    setFactoryIdbAdapterForTest(null);
  }

  // 2. Real IndexedDB v2 handle caching & onversionchange invalidation
  const prevIndexedDb = (globalThis as Record<string, unknown>).indexedDB;
  let openCalls = 0;
  let closeCalls = 0;
  const mockManifests = new Map<number, FactoryIdbManifestRecord>();
  const mockBlobs = new Map<string, FactoryIdbCompressedBlobRecord>();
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
            objectStore: (storeName: string) => ({
              put: (rec: FactoryIdbManifestRecord | FactoryIdbCompressedBlobRecord) => {
                if (storeName === 'revision_manifests') {
                  mockManifests.set((rec as FactoryIdbManifestRecord).rev, rec as FactoryIdbManifestRecord);
                } else {
                  mockBlobs.set((rec as FactoryIdbCompressedBlobRecord).hash, rec as FactoryIdbCompressedBlobRecord);
                }
                queueMicrotask(() => {
                  (tx.oncomplete as (() => void) | null)?.();
                });
              },
              get: (key: number | string) => {
                const getReq: Record<string, unknown> = {
                  result:
                    storeName === 'revision_manifests'
                      ? mockManifests.get(key as number)
                      : mockBlobs.get(key as string),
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

    const sampleManifest: FactoryIdbManifestRecord = {
      rev: 10,
      tabId: 'tab_cache',
      updatedAtMs: 5000,
      bytes: 120,
      rawBytes: 240,
      machineCount: 1,
      format: 'capytorio-save-envelope',
      schemaVersion: 2,
      meta: {},
      universe: { activeSurfaceId: 'capys_world', physicalSurfaceId: 'capys_world' },
      playerBlobHash: 'hash_p1',
      surfaceBlobHashes: {},
    };
    const okWrite = await writeFactoryManifestAndBlobsToIdb(sampleManifest, [
      {
        hash: 'hash_p1',
        kind: 'player',
        encoding: 'utf8-json',
        jsonText: '{"pocketItems":{}}',
        bytes: 18,
        rawBytes: 18,
        updatedAtMs: 5000,
      },
    ]);
    assert.equal(okWrite, true);
    const readBack = await readFactoryManifestFromIdb(10);
    assert.equal(readBack?.playerBlobHash, 'hash_p1');
    assert.equal(openCalls, 1, 'Second IDB transaction must reuse cached IDBDatabase handle');
    assert.equal(closeCalls, 0, 'Cached IDBDatabase must stay open across transactions');

    // Simulate another tab upgrading schema -> onversionchange closes & clears cache
    openedDbs[0].onversionchange?.();
    assert.equal(closeCalls, 1, 'onversionchange must close cached IDBDatabase handle');

    const readAfterUpgrade = await readFactoryManifestFromIdb(10);
    assert.equal(readAfterUpgrade?.playerBlobHash, 'hash_p1');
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

test('Phase 2: Non-worker IDB overflow advances SAVE_META_KEY once matching pointer rev, and SaveSyncMath counts multi-surface Envelope machines', async () => {
  const idb = createInMemoryFactoryIdbAdapter();
  const env = installMockMultiTabBrowserEnv();
  setFactoryIdbAdapterForTest(idb.adapter);

  try {
    ProgressionService.resetMultiTabSyncStateForTest({ tabId: 'tab_single_rev_overflow' });
    ProgressionService.setFactoryOverflowThresholdForTest(200);

    const multiSurfaceEnvelope = {
      format: 'capytorio-save-envelope' as const,
      schemaVersion: 2 as const,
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

    // 3. Importing an oversized bundle commits IDB overflow cleanly with matching kind='import'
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
    const emptyIdb = createInMemoryFactoryIdbAdapter();
    setFactoryIdbAdapterForTest(emptyIdb.adapter);
    const danglingStats = {
      ...structuredClone(INITIAL_PLAYER_STATS),
      coins: 777,
      capytorioFactory: undefined,
      capytorioFactoryOverflow: {
        store: FACTORY_IDB_DB_NAME,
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

test('SaveCompressionCodec: gzip round-trip, magic sniffing, zip-bomb cap, chunked base64, and content hashing', async () => {
  const sample = JSON.stringify({
    machines: Array.from({ length: 400 }, (_, i) => ({
      type: 'belt',
      gx: i,
      gz: i % 10,
      dir: 1,
      beltItems: [{ item: 'iron_plate', progress: 0.5 }],
    })),
  });
  const compressed = await compressUtf8Gzip(sample);
  assert.ok(compressed, 'compressUtf8Gzip must succeed in Node/browser');
  assert.equal(isGzipBytes(compressed.bytes), true, 'Output must start with gzip magic header');
  assert.ok(
    compressed.bytes.byteLength < compressed.rawBytes * 0.25,
    `Expected >75% gzip compression on repetitive factory JSON (got ${compressed.bytes.byteLength} vs ${compressed.rawBytes})`
  );

  const decompressed = await decompressUtf8Gzip(compressed.bytes);
  assert.equal(decompressed, sample);

  // Zip-bomb safety cap rejects payloads whose decompressed size exceeds maxOutputBytes
  await assert.rejects(() => decompressUtf8Gzip(compressed.bytes, 128));

  // Chunked base64 round-trip on > 128 KB binary buffer
  const bigBin = new Uint8Array(150_000);
  for (let i = 0; i < bigBin.length; i++) bigBin[i] = i & 0xff;
  const b64 = bytesToBase64(bigBin);
  const decodedBin = base64ToBytes(b64);
  assert.equal(decodedBin.byteLength, bigBin.byteLength);
  assert.equal(decodedBin[0], 0);
  assert.equal(decodedBin[149_999], 149_999 & 0xff);

  // Deterministic content hash distinguishes payloads
  const h1 = await hashUtf8Content(sample);
  const h2 = await hashUtf8Content(sample);
  const h3 = await hashUtf8Content(sample + ' ');
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
});

test('IDB v2 Per-Surface Gzip, Blob Deduplication, Multi-Tab rev < keepRev Atomic GC, and 64 KB Offload', async () => {
  assert.equal(FACTORY_IDB_OVERFLOW_BYTES, 64_000, 'Default IDB offload threshold must be 64 KB');

  const env = installMockMultiTabBrowserEnv();
  const idb = createInMemoryFactoryIdbAdapter();
  setFactoryIdbAdapterForTest(idb.adapter);

  try {
    ProgressionService.resetMultiTabSyncStateForTest({ tabId: 'tab_idb_v2_gzip' });

    const makePlanetMachines = (count: number, offsetZ: number) =>
      Array.from({ length: count }, (_, i) => ({
        type: 'belt' as const,
        gx: i % 100,
        gz: Math.floor(i / 100) + offsetZ,
        dir: 1 as const,
        beltItems: [
          { item: 'iron_plate', progress: 0.25 },
          { item: 'copper_plate', progress: 0.75, lane: 1 as const },
        ],
      }));

    // Build a realistic > 100 KB multi-planet factory (triggers 64 KB default threshold automatically)
    const multiPlanetFactory = {
      format: 'capytorio-save-envelope' as const,
      schemaVersion: 2 as const,
      meta: {
        savedAtMs: 1000,
        totalMachineCount: 1200,
        surfaceIds: ['capys_world', 'lava_world', 'swamp_world'],
        requiredTiers: { rails: false, space: false, planets: ['lava_world', 'swamp_world'] },
      },
      universe: { activeSurfaceId: 'capys_world', physicalSurfaceId: 'capys_world' as const },
      player: {
        pocketItems: { iron_plate: 500, belt: 200 },
        unlockedTechs: ['automation', 'logistics'],
        activeTechId: null,
        techDelivered: {},
        rocketLaunches: 2,
        totalProduced: 50000,
        score: 9000,
      },
      surfaces: {
        capys_world: {
          surfaceId: 'capys_world',
          mapGen: { seed: 42 },
          machines: makePlanetMachines(600, 0),
        },
        lava_world: {
          surfaceId: 'lava_world',
          mapGen: { seed: 42 },
          machines: makePlanetMachines(300, 10),
        },
        swamp_world: {
          surfaceId: 'swamp_world',
          mapGen: { seed: 42 },
          machines: makePlanetMachines(300, 20),
        },
      },
    } as unknown as NonNullable<typeof INITIAL_PLAYER_STATS.capytorioFactory>;

    const baseStats = {
      ...structuredClone(INITIAL_PLAYER_STATS),
      coins: 5000,
      capytorioFactory: multiPlanetFactory,
    };
    const ok1 = await ProgressionService.startOffThreadFactorySave(baseStats, 10_000);
    assert.equal(ok1, true);

    const savedV3 = JSON.parse(env.store.get('capy_game_save_v3')!);
    assert.equal(savedV3.capytorioFactory, undefined, 'Factory >= 64 KB must offload from localStorage');
    const ptr1 = savedV3.capytorioFactoryOverflow;
    assert.ok(ptr1 && ptr1.rawBytes > 64_000, 'Overflow pointer must record rawBytes > 64 KB');
    assert.ok(
      ptr1.bytes < ptr1.rawBytes * 0.25,
      `IDB v2 gzipped storage must achieve >75% reduction (got ${ptr1.bytes} vs ${ptr1.rawBytes})`
    );

    const manifest1 = idb.manifests.get(ptr1.rev)!;
    const lavaHash1 = manifest1.surfaceBlobHashes.lava_world;
    const swampHash1 = manifest1.surfaceBlobHashes.swamp_world;
    const capysHash1 = manifest1.surfaceBlobHashes.capys_world;

    // 2. Edit ONLY capys_world and save rev 2 -> lava_world and swamp_world blobs must reuse exact hashes
    const editedFactory = structuredClone(multiPlanetFactory);
    (editedFactory.surfaces.capys_world.machines as unknown[]).push({
      type: 'belt',
      gx: 999,
      gz: 999,
      dir: 2,
    });
    const ok2 = await ProgressionService.startOffThreadFactorySave(
      { ...baseStats, capytorioFactory: editedFactory },
      11_000
    );
    assert.equal(ok2, true);
    const savedV3After = JSON.parse(env.store.get('capy_game_save_v3')!);
    const ptr2 = savedV3After.capytorioFactoryOverflow;
    const manifest2 = idb.manifests.get(ptr2.rev)!;
    assert.equal(manifest2.surfaceBlobHashes.lava_world, lavaHash1, 'Untouched lava_world blob hash must be reused');
    assert.equal(manifest2.surfaceBlobHashes.swamp_world, swampHash1, 'Untouched swamp_world blob hash must be reused');
    assert.notEqual(manifest2.surfaceBlobHashes.capys_world, capysHash1, 'Edited capys_world must write a new blob hash');
    assert.equal(idb.blobs.has(capysHash1), false, 'Superseded capys_world blob must be garbage-collected');

    // 3. Round-trip hydration restores every surface accurately
    const hydrated = await ProgressionService.hydrateOverflowFactoryAsync({
      ...structuredClone(INITIAL_PLAYER_STATS),
      capytorioFactoryOverflow: ptr2,
    });
    assert.equal(hydrated.capytorioFactory?.surfaces.capys_world.machines.length, 601);
    assert.equal(hydrated.capytorioFactory?.surfaces.lava_world.machines.length, 300);
    assert.equal(hydrated.capytorioFactory?.surfaces.swamp_world.machines.length, 300);

    // 4. Multi-tab safety: pruneFactoryRevisionsInIdb(keepRev) must NEVER delete a newer tab's rev > keepRev or its blobs
    const newerRev = ptr2.rev + 2;
    idb.blobs.set('newer_tab_blob', {
      hash: 'newer_tab_blob',
      kind: 'player',
      encoding: 'utf8-json',
      jsonText: '{"winner":true}',
      bytes: 15,
      rawBytes: 15,
      updatedAtMs: 12_000,
    });
    idb.manifests.set(newerRev, {
      rev: newerRev,
      tabId: 'tab_newer_winner',
      updatedAtMs: 12_000,
      bytes: 90,
      rawBytes: 90,
      machineCount: 1,
      format: 'capytorio-save-envelope',
      schemaVersion: 2,
      meta: {},
      universe: { activeSurfaceId: 'capys_world', physicalSurfaceId: 'capys_world' },
      playerBlobHash: 'newer_tab_blob',
      surfaceBlobHashes: {},
    });
    await pruneFactoryRevisionsInIdb(ptr2.rev);
    assert.equal(idb.manifests.has(newerRev), true, 'Prune must NEVER delete rev > keepRev');
    assert.equal(idb.blobs.has('newer_tab_blob'), true, 'Prune must retain blobs referenced by rev > keepRev');

    // 5. Storage Analyzer reports compression savings accurately
    idb.manifests.delete(newerRev);
    await pruneFactoryRevisionsInIdb(ptr2.rev);
    const analysis = await analyzeBrowserSaveStorageAsync();
    assert.equal(analysis.capytorioBreakdown.storageMode, 'indexeddb');
    assert.equal(analysis.capytorioBreakdown.compressed, true);
    assert.ok(
      analysis.capytorioBreakdown.compressionSavingsPct >= 70,
      `Expected >=70% compression savings reported, got ${analysis.capytorioBreakdown.compressionSavingsPct}%`
    );
    assert.ok(analysis.localStorageBytes < 10_000, 'localStorage must stay tiny (< 10 KB) after IDB offload');
  } finally {
    setFactoryIdbAdapterForTest(null);
    ProgressionService.resetMultiTabSyncStateForTest();
    env.cleanup();
  }
});

test('Cloud Sync v3-gz & .json.gz Manual Export/Import: compresses megabases well below 3 MB and round-trips losslessly', async () => {
  const env = installMockMultiTabBrowserEnv();
  const idb = createInMemoryFactoryIdbAdapter();
  setFactoryIdbAdapterForTest(idb.adapter);

  try {
    ProgressionService.resetMultiTabSyncStateForTest({ tabId: 'tab_cloud_gz' });

    const megabaseFactory = {
      format: 'capytorio-save-envelope' as const,
      schemaVersion: 2 as const,
      meta: {
        savedAtMs: 2000,
        totalMachineCount: 3000,
        surfaceIds: ['capys_world'],
        requiredTiers: { rails: false, space: false, planets: [] },
      },
      universe: { activeSurfaceId: 'capys_world', physicalSurfaceId: 'capys_world' as const },
      player: {
        pocketItems: { iron_plate: 420 },
        unlockedTechs: ['automation'],
        activeTechId: null,
        techDelivered: {},
        rocketLaunches: 3,
        totalProduced: 100_000,
        score: 12_345,
      },
      surfaces: {
        capys_world: {
          surfaceId: 'capys_world',
          mapGen: { seed: 777 },
          machines: Array.from({ length: 3000 }, (_, i) => ({
            type: 'belt' as const,
            gx: i % 150,
            gz: Math.floor(i / 150),
            dir: 1 as const,
            beltItems: [{ item: 'electronic_circuit', progress: 0.5 }],
          })),
        },
      },
    } as unknown as NonNullable<typeof INITIAL_PLAYER_STATS.capytorioFactory>;

    const stats = {
      ...structuredClone(INITIAL_PLAYER_STATS),
      coins: 8888,
      dna: 4321,
      capytorioFactory: megabaseFactory,
    };

    // 1. Cloud export wraps > 256 KB save in capygame-save-bundle-v3-gz with readable summary
    const cloudJson = await ProgressionService.exportCloudSaveBundleJsonAsync(stats, DEFAULT_CAPY_SETTINGS);
    const cloudObj = JSON.parse(cloudJson) as Record<string, unknown>;
    assert.equal(cloudObj.schema, CAPYGAME_SAVE_BUNDLE_GZIP_SCHEMA);
    assert.equal(cloudObj.encoding, 'gzip-base64');
    assert.ok(typeof cloudObj.rawBytes === 'number' && cloudObj.rawBytes > 256_000);
    assert.ok(
      measureUtf8ByteLength(cloudJson) < (cloudObj.rawBytes as number) * 0.25,
      'Cloud v3-gz payload must be dramatically smaller than raw JSON'
    );
    assert.equal((cloudObj.summary as { coins: number }).coins, 8888);

    // Sync parser refuses v3-gz cleanly; async parser decompresses & validates losslessly
    assert.equal(ProgressionService.parseAndValidateSaveBundle(cloudJson).ok, false);
    const parsedCloud = await ProgressionService.parseAndValidateSaveBundleAsync(cloudJson);
    assert.equal(parsedCloud.ok, true);
    if (parsedCloud.ok) {
      assert.equal(parsedCloud.schema, CAPYGAME_SAVE_BUNDLE_GZIP_SCHEMA);
      assert.equal(parsedCloud.stats.coins, 8888);
      assert.equal(parsedCloud.stats.capytorioFactory?.surfaces.capys_world.machines.length, 3000);
    }

    // 2. Binary .json.gz export & auto-detect Uint8Array import
    const gzExport = await ProgressionService.exportSaveBundleGzipBytesAsync(stats, DEFAULT_CAPY_SETTINGS);
    assert.equal(gzExport.gzipped, true);
    assert.equal(isGzipBytes(gzExport.bytes), true);
    assert.ok(gzExport.bytes.byteLength < gzExport.rawBytes * 0.2);

    const importedGz = await ProgressionService.importSaveBundleAsync(gzExport.bytes);
    assert.equal(importedGz.ok, true);
    await ProgressionService.flushPendingOverflowCommitForTest();
    const afterImportRaw = JSON.parse(env.store.get('capy_game_save_v3')!);
    assert.equal(afterImportRaw.coins, 8888);
    assert.equal(afterImportRaw.capytorioFactoryOverflow.machineCount, 3000);
  } finally {
    setFactoryIdbAdapterForTest(null);
    ProgressionService.resetMultiTabSyncStateForTest();
    env.cleanup();
  }
});

test('Lifecycle durability: visibilitychange (hidden) triggers async IDB flush while pagehide preserves pointer synchronously', async () => {
  const env = installMockMultiTabBrowserEnv();
  const idb = createInMemoryFactoryIdbAdapter();
  setFactoryIdbAdapterForTest(idb.adapter);

  try {
    ProgressionService.resetMultiTabSyncStateForTest({ tabId: 'tab_vis_flush' });
    ProgressionService.setFactoryOverflowThresholdForTest(200);

    const factory = {
      format: 'capytorio-save-envelope' as const,
      schemaVersion: 2 as const,
      meta: { savedAtMs: 1000, totalMachineCount: 12, surfaceIds: ['capys_world'], requiredTiers: { rails: false, space: false, planets: [] } },
      universe: { activeSurfaceId: 'capys_world', physicalSurfaceId: 'capys_world' as const },
      player: { pocketItems: {}, unlockedTechs: [], activeTechId: null, techDelivered: {}, rocketLaunches: 0, totalProduced: 0, score: 0 },
      surfaces: {
        capys_world: {
          surfaceId: 'capys_world',
          mapGen: { seed: 5 },
          machines: Array.from({ length: 12 }, (_, i) => ({ type: 'belt' as const, gx: i, gz: 0, dir: 1 as const })),
        },
      },
    } as unknown as NonNullable<typeof INITIAL_PLAYER_STATS.capytorioFactory>;

    let coinsValue = 4321;
    const unreg = ProgressionService.registerBeforeUnloadFlush(() => {
      // Matches production CapyGameView -> PlayStyleManager.flushCapytorioAutosave() -> ProgressionService.saveStats()
      ProgressionService.saveStats({
        ...structuredClone(INITIAL_PLAYER_STATS),
        coins: coinsValue,
        capytorioFactory: factory,
      });
    });

    try {
      // 1. Tab hide (isHardTeardown = false) must defer re-entrant saveStats() and trigger async IDB v2 commit
      ProgressionService.flushOnPageLifecycle(false);
      await ProgressionService.flushPendingOverflowCommitForTest();

      const storedAfterHide = JSON.parse(env.store.get('capy_game_save_v3')!);
      const metaAfterHide = JSON.parse(env.store.get('capy_game_save_meta_v1')!);
      assert.equal(storedAfterHide.coins, 4321);
      assert.ok(
        storedAfterHide.capytorioFactoryOverflow?.rev >= 1,
        'visibilitychange flush must commit IDB v2 pointer'
      );
      assert.equal(idb.manifests.size, 1, 'visibilitychange flush must write IDB v2 manifest');

      // 2. Hard teardown (pagehide / beforeunload, isHardTeardown = true) with re-entrant saveStats()
      //    must synchronously write compact localStorage + save meta rev without starting a doomed async IDB write
      coinsValue = 9876;
      const manifestsBeforeTeardown = idb.manifests.size;
      ProgressionService.flushOnPageLifecycle(true);

      const storedAfterTeardown = JSON.parse(env.store.get('capy_game_save_v3')!);
      const metaAfterTeardown = JSON.parse(env.store.get('capy_game_save_meta_v1')!);
      assert.equal(storedAfterTeardown.coins, 9876, 'hard teardown must flush latest coins synchronously');
      assert.equal(
        storedAfterTeardown.capytorioFactoryOverflow?.rev,
        storedAfterHide.capytorioFactoryOverflow.rev,
        'hard teardown must preserve existing IDB overflow pointer'
      );
      assert.ok(
        metaAfterTeardown.rev > metaAfterHide.rev,
        'hard teardown must synchronously bump save meta rev instead of deferring'
      );
      assert.equal(
        idb.manifests.size,
        manifestsBeforeTeardown,
        'hard teardown must not kick off a new async IDB manifest write'
      );
    } finally {
      unreg();
    }
  } finally {
    ProgressionService.setFactoryOverflowThresholdForTest();
    setFactoryIdbAdapterForTest(null);
    ProgressionService.resetMultiTabSyncStateForTest();
    env.cleanup();
  }
});

test('Unified exportSaveDataAsync (.txt gzip+base64 and .json) supports full profile, factory-only, single planet, and space platform exports', async () => {
  const env = installMockMultiTabBrowserEnv();
  const idb = createInMemoryFactoryIdbAdapter();
  setFactoryIdbAdapterForTest(idb.adapter);

  try {
    ProgressionService.resetMultiTabSyncStateForTest({ tabId: 'tab_export_scopes' });
    ProgressionService.setFactoryOverflowThresholdForTest(200);

    const multiPlanetFactory = {
      format: 'capytorio-save-envelope' as const,
      schemaVersion: 2 as const,
      meta: {
        savedAtMs: 5000,
        totalMachineCount: 85,
        surfaceIds: ['capys_world', 'lava_world', 'space_platform_1'],
        requiredTiers: { rails: false, space: true, planets: ['lava_world'] },
      },
      universe: {
        activeSurfaceId: 'capys_world',
        physicalSurfaceId: 'capys_world' as const,
        visitedPlanets: ['capys_world', 'lava_world'],
      },
      player: {
        pocketItems: { iron_plate: 42 },
        unlockedTechs: ['automation', 'foundry'],
        activeTechId: null,
        techDelivered: {},
        completedMilestones: [],
        altModeEnabled: true,
        blueprintLibrary: [],
        recentTools: [],
        rocketLaunches: 3,
        totalProduced: 900,
        score: 1200,
      },
      surfaces: {
        capys_world: {
          surfaceId: 'capys_world',
          mapGen: { seed: 101 },
          machines: Array.from({ length: 60 }, (_, i) => ({
            id: i + 1,
            type: 'belt' as const,
            gx: i % 15,
            gz: Math.floor(i / 15),
            dir: 1 as const,
            inputBuffer: {},
            outputBuffer: {},
            beltItems: [],
          })),
        },
        lava_world: {
          surfaceId: 'lava_world',
          mapGen: { seed: 202 },
          machines: Array.from({ length: 20 }, (_, i) => ({
            id: 100 + i,
            type: 'smelter' as const,
            variantItemId: 'foundry' as const,
            gx: i,
            gz: 2,
            dir: 0 as const,
            inputBuffer: {},
            outputBuffer: {},
          })),
        },
        space_platform_1: {
          surfaceId: 'space_platform_1',
          machines: Array.from({ length: 5 }, (_, i) => ({
            id: 200 + i,
            type: 'belt' as const,
            gx: i,
            gz: 0,
            dir: 1 as const,
          })),
        },
      },
      spacePlatforms: [
        {
          surfaceId: 'space_platform_1',
          name: 'Capy Express',
          locationPlanetId: 'capys_world',
          destinationPlanetId: null,
          inTransit: false,
          transitProgress01: 0,
          routeDistanceKm: 0,
          velocityKmPerSec: 0,
          solarPowerPct: 300,
          foundationTiles: [
            [0, 0],
            [1, 0],
          ],
        },
      ],
    } as unknown as NonNullable<typeof INITIAL_PLAYER_STATS.capytorioFactory>;

    const stats = {
      ...structuredClone(INITIAL_PLAYER_STATS),
      coins: 5555,
      dna: 333,
      capytorioFactory: multiPlanetFactory,
    };

    // Offload to IDB so surface listing & export prove IDB hydration works transparently
    ProgressionService.saveStats(stats);
    await ProgressionService.flushPendingOverflowCommitForTest();
    const persistedCompact = ProgressionService.loadStats(true);
    assert.ok(persistedCompact.capytorioFactoryOverflow, 'Factory should be offloaded to IDB');

    // 1. Surface listing hydrates IDB and sorts planets before orbital platforms
    const listed = await ProgressionService.listSavedCapytorioSurfacesAsync(persistedCompact);
    assert.deepEqual(
      listed.map((s) => s.surfaceId),
      ['capys_world', 'lava_world', 'space_platform_1']
    );
    assert.equal(listed[0].displayName, 'Capys World');
    assert.equal(listed[0].machineCount, 60);
    assert.equal(listed[1].displayName, 'Lava World');
    assert.equal(listed[1].machineCount, 20);
    assert.equal(listed[2].displayName, 'Capy Express');
    assert.equal(listed[2].isSpacePlatform, true);

    // 2. Full profile Compact .txt export (gzip+base64)
    const fullTxt = await ProgressionService.exportSaveDataAsync({
      scope: 'full',
      format: 'txt',
      statsOverride: persistedCompact,
      settingsOverride: DEFAULT_CAPY_SETTINGS,
    });
    assert.equal(fullTxt.compressed, true);
    assert.match(fullTxt.fileName, /^capygame-save-\d{4}-\d{2}-\d{2}\.txt$/);
    assert.equal(fullTxt.mimeType, 'text/plain;charset=utf-8');
    assert.ok(fullTxt.outputBytes < fullTxt.rawBytes, 'Full .txt export should shrink payload');
    const parsedFull = await ProgressionService.parseAndValidateSaveBundleAsync(fullTxt.text);
    assert.equal(parsedFull.ok, true);
    if (parsedFull.ok) {
      assert.equal(parsedFull.schema, CAPYGAME_SAVE_BUNDLE_GZIP_SCHEMA);
      assert.equal(parsedFull.importKind, 'full_bundle');
      assert.equal(parsedFull.stats.coins, 5555);
      assert.equal(parsedFull.stats.capytorioFactory?.surfaces.lava_world.machines.length, 20);
      // Redundant default fields were compacted before gzip
      assert.equal('inputBuffer' in (parsedFull.stats.capytorioFactory?.surfaces.capys_world.machines[0] ?? {}), false);
    }

    // 3. Single-planet Compact .txt export (lava_world) is standalone and dramatically smaller
    const lavaTxt = await ProgressionService.exportSaveDataAsync({
      scope: 'surface:lava_world',
      format: 'txt',
      statsOverride: persistedCompact,
    });
    assert.equal(lavaTxt.compressed, true);
    assert.match(lavaTxt.fileName, /^capytorio-lava_world-\d{4}-\d{2}-\d{2}\.txt$/);
    assert.equal(lavaTxt.surfaceId, 'lava_world');
    assert.equal(lavaTxt.surfaceName, 'Lava World');
    assert.equal(lavaTxt.machineCount, 20);
    const lavaWrapper = JSON.parse(lavaTxt.text) as Record<string, unknown>;
    assert.equal(lavaWrapper.schema, CAPYTORIO_FACTORY_EXPORT_GZIP_SCHEMA);
    assert.equal(lavaWrapper.scope, 'surface');
    assert.equal(lavaWrapper.surfaceId, 'lava_world');
    assert.deepEqual(lavaWrapper.surfaceIds, ['lava_world']);

    const parsedLava = await ProgressionService.parseAndValidateSaveBundleAsync(lavaTxt.text);
    assert.equal(parsedLava.ok, true);
    if (parsedLava.ok) {
      assert.equal(parsedLava.importKind, 'factory_surface');
      assert.equal(parsedLava.targetSurfaceId, 'lava_world');
      assert.equal(parsedLava.incomingSurfaceMachineCount, 20);
      assert.deepEqual(Object.keys(parsedLava.incomingFactoryEnvelope!.surfaces), ['lava_world']);
      assert.equal(parsedLava.incomingFactoryEnvelope!.spacePlatforms, undefined);
      assert.deepEqual(parsedLava.incomingFactoryEnvelope!.player.unlockedTechs, ['automation', 'foundry']);
    }

    // 4. Single space-platform Plain .json export includes matching spacePlatforms deck only
    const platJson = await ProgressionService.exportSaveDataAsync({
      scope: 'surface:space_platform_1',
      format: 'json',
      statsOverride: persistedCompact,
    });
    assert.equal(platJson.compressed, false);
    assert.match(platJson.fileName, /^capytorio-space_platform_1-\d{4}-\d{2}-\d{2}\.json$/);
    const parsedPlat = await ProgressionService.parseAndValidateSaveBundleAsync(platJson.text);
    assert.equal(parsedPlat.ok, true);
    if (parsedPlat.ok) {
      assert.equal(parsedPlat.schema, 'capytorio-save-envelope');
      assert.equal(parsedPlat.importKind, 'factory_surface');
      assert.equal(parsedPlat.targetSurfaceId, 'space_platform_1');
      assert.equal(parsedPlat.targetSurfaceName, 'Capy Express');
      assert.equal(parsedPlat.incomingFactoryEnvelope?.spacePlatforms?.length, 1);
      assert.equal(parsedPlat.incomingFactoryEnvelope?.spacePlatforms?.[0]?.name, 'Capy Express');
    }

    // 5. All-factory Compact .txt export marks scope='factory' -> importKind='factory_all'
    const factoryAllTxt = await ProgressionService.exportSaveDataAsync({
      scope: 'factory',
      format: 'txt',
      statsOverride: persistedCompact,
    });
    assert.match(factoryAllTxt.fileName, /^capytorio-factory-\d{4}-\d{2}-\d{2}\.txt$/);
    const parsedFactoryAll = await ProgressionService.parseAndValidateSaveBundleAsync(factoryAllTxt.text);
    assert.equal(parsedFactoryAll.ok, true);
    if (parsedFactoryAll.ok) {
      assert.equal(parsedFactoryAll.importKind, 'factory_all');
      assert.deepEqual(parsedFactoryAll.incomingSurfaceIds, [
        'capys_world',
        'lava_world',
        'space_platform_1',
      ]);
    }
  } finally {
    ProgressionService.setFactoryOverflowThresholdForTest();
    setFactoryIdbAdapterForTest(null);
    ProgressionService.resetMultiTabSyncStateForTest();
    env.cleanup();
  }
});

test('Single-planet merge import updates only that planet in an IDB-offloaded universe and preserves other planets, stats, and player state by default', async () => {
  const env = installMockMultiTabBrowserEnv();
  const idb = createInMemoryFactoryIdbAdapter();
  setFactoryIdbAdapterForTest(idb.adapter);

  try {
    ProgressionService.resetMultiTabSyncStateForTest({ tabId: 'tab_planet_merge' });
    ProgressionService.setFactoryOverflowThresholdForTest(200);

    const existingFactory = {
      format: 'capytorio-save-envelope' as const,
      schemaVersion: 2 as const,
      meta: {
        savedAtMs: 1000,
        totalMachineCount: 15,
        surfaceIds: ['capys_world', 'lava_world'],
        requiredTiers: { rails: false, space: false, planets: ['lava_world'] },
      },
      universe: {
        activeSurfaceId: 'capys_world',
        physicalSurfaceId: 'capys_world' as const,
        visitedPlanets: ['capys_world', 'lava_world'],
      },
      player: {
        pocketItems: { iron_plate: 100 },
        unlockedTechs: ['automation', 'logistics'],
        activeTechId: null,
        techDelivered: {},
        rocketLaunches: 2,
        totalProduced: 500,
        score: 700,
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
          mapGen: { seed: 22 },
          machines: Array.from({ length: 5 }, (_, i) => ({
            type: 'belt' as const,
            gx: i,
            gz: 1,
            dir: 1 as const,
          })),
        },
      },
    } as unknown as NonNullable<typeof INITIAL_PLAYER_STATS.capytorioFactory>;

    const baseStats = {
      ...structuredClone(INITIAL_PLAYER_STATS),
      coins: 7777,
      dna: 444,
      capytorioFactory: existingFactory,
    };
    ProgressionService.saveStats(baseStats);
    await ProgressionService.flushPendingOverflowCommitForTest();
    const compactOnDisk = ProgressionService.loadStats(true);
    assert.ok(compactOnDisk.capytorioFactoryOverflow, 'Base factory must be offloaded to IDB');

    // Construct an edited Lava World standalone export with 32 machines and different player techs
    const incomingLava = {
      format: 'capytorio-save-envelope' as const,
      schemaVersion: 2 as const,
      meta: {
        savedAtMs: 2000,
        totalMachineCount: 32,
        surfaceIds: ['lava_world'],
        requiredTiers: { rails: false, space: false, planets: ['lava_world'] },
      },
      universe: {
        activeSurfaceId: 'lava_world',
        physicalSurfaceId: 'lava_world' as const,
        visitedPlanets: ['lava_world'],
      },
      player: {
        pocketItems: { tungsten_plate: 99 },
        unlockedTechs: ['automation', 'foundry', 'metallurgic_science_pack'],
        activeTechId: null,
        techDelivered: {},
        rocketLaunches: 9,
        totalProduced: 9999,
        score: 9999,
      },
      surfaces: {
        lava_world: {
          surfaceId: 'lava_world',
          mapGen: { seed: 22 },
          machines: Array.from({ length: 32 }, (_, i) => ({
            type: 'smelter' as const,
            gx: i,
            gz: 3,
            dir: 0 as const,
          })),
        },
      },
    } as unknown as NonNullable<typeof INITIAL_PLAYER_STATS.capytorioFactory>;

    // 1. Default merge (includeSharedPlayerState: false) updates ONLY lava_world
    const merged = await ProgressionService.importCapytorioFactoryExportAsync(incomingLava, {
      mode: 'merge_surface',
      targetSurfaceId: 'lava_world',
      includeSharedPlayerState: false,
      statsOverride: compactOnDisk,
    });
    assert.equal(merged.ok, true);
    if (merged.ok) {
      assert.equal(merged.mode, 'merge_surface');
      assert.equal(merged.targetSurfaceId, 'lava_world');
      assert.equal(merged.surfaceMachineCount, 32);
      assert.equal(merged.totalMachines, 42);
      assert.equal(merged.stats.coins, 7777, 'Profile coins must stay untouched');
      assert.equal(merged.stats.dna, 444, 'Profile DNA must stay untouched');
      assert.equal(
        merged.stats.capytorioFactory?.surfaces.capys_world.machines.length,
        10,
        'Untouched planet from IDB must remain intact'
      );
      assert.equal(merged.stats.capytorioFactory?.surfaces.lava_world.machines.length, 32);
      assert.deepEqual(
        merged.stats.capytorioFactory?.player.unlockedTechs,
        ['automation', 'logistics'],
        'Local shared player state must be preserved by default'
      );
    }
    await ProgressionService.flushPendingOverflowCommitForTest();

    // 2. Opt-in includeSharedPlayerState: true updates shared player state while still preserving capys_world
    const mergedWithPlayer = await ProgressionService.importCapytorioFactoryExportAsync(
      incomingLava,
      {
        mode: 'merge_surface',
        targetSurfaceId: 'lava_world',
        includeSharedPlayerState: true,
      }
    );
    assert.equal(mergedWithPlayer.ok, true);
    if (mergedWithPlayer.ok) {
      assert.equal(mergedWithPlayer.stats.capytorioFactory?.surfaces.capys_world.machines.length, 10);
      assert.deepEqual(mergedWithPlayer.stats.capytorioFactory?.player.unlockedTechs, [
        'automation',
        'foundry',
        'metallurgic_science_pack',
      ]);
    }
    await ProgressionService.flushPendingOverflowCommitForTest();

    // 3. Importing a single-planet export into a blank profile with no existing factory initializes cleanly
    const blankStats = {
      ...structuredClone(INITIAL_PLAYER_STATS),
      coins: 123,
      capytorioFactory: undefined,
      capytorioFactoryOverflow: undefined,
    };
    const freshImport = await ProgressionService.importCapytorioFactoryExportAsync(incomingLava, {
      mode: 'merge_surface',
      targetSurfaceId: 'lava_world',
      statsOverride: blankStats,
    });
    assert.equal(freshImport.ok, true);
    if (freshImport.ok) {
      assert.equal(freshImport.stats.coins, 123);
      assert.deepEqual(Object.keys(freshImport.stats.capytorioFactory?.surfaces ?? {}), ['lava_world']);
      assert.equal(freshImport.stats.capytorioFactory?.surfaces.lava_world.machines.length, 32);
    }
    await ProgressionService.flushPendingOverflowCommitForTest();
  } finally {
    ProgressionService.setFactoryOverflowThresholdForTest();
    setFactoryIdbAdapterForTest(null);
    ProgressionService.resetMultiTabSyncStateForTest();
    env.cleanup();
  }
});








