import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildAnalyticsDataPoints,
  isAllowedAnalyticsOrigin,
  validateAnalyticsBatchPayload,
} from '../../../worker/analyticsProtocol';
import worker from '../../../worker/index';
import {
  configureGameAnalytics,
  flushGameAnalytics,
  getQueuedAnalyticsEventsForTest,
  isAnalyticsHostEligible,
  resetGameAnalyticsForTest,
  resolveAnalyticsApiUrl,
  shouldEmitAnalytics,
  startGameAnalyticsSession,
  trackClientErrorScope,
  trackGameEvent,
} from './GameAnalyticsService';
import { ProgressionService } from './ProgressionService';

test('analyticsProtocol validates batches, sanitizes dimensions, and maps WAE points', () => {
  const valid = validateAnalyticsBatchPayload(
    JSON.stringify({
      appVersion: '1.50.0',
      platform: 'android_twa',
      sessionNonce: 'abcdef012345',
      viewportBucket: 'desktop',
      events: [
        {
          name: 'perf_health',
          contextPrimary: 'Capytorio',
          contextSecondary: 'High / WebGL2',
          count: 1,
          durationSec: 60,
          valuePrimary: 59.4,
          valueSecondary: 142,
        },
      ],
    })
  );
  assert.equal(valid.ok, true);
  if (!valid.ok) return;
  assert.equal(valid.payload.platform, 'android_twa');
  assert.equal(valid.payload.events[0].contextPrimary, 'capytorio');

  const points = buildAnalyticsDataPoints(valid.payload, 'gb');
  assert.equal(points.length, 1);
  assert.deepEqual(points[0].indexes, ['perf_health']);
  assert.equal(points[0].blobs[0], 'perf_health');
  assert.equal(points[0].blobs[1], '1.50.0');
  assert.equal(points[0].blobs[2], 'android_twa');
  assert.equal(points[0].blobs[5], 'abcdef012345');
  assert.equal(points[0].blobs[6], 'GB');
  assert.equal(points[0].blobs[7], 'desktop');
  assert.deepEqual(points[0].doubles, [1, 60, 59.4, 142]);

  // Rejections: unknown event, >25 events, >8KB body, invalid JSON
  const badEvent = validateAnalyticsBatchPayload(
    JSON.stringify({ events: [{ name: 'not_allowed_event' }] })
  );
  assert.equal(badEvent.ok, false);
  if (!badEvent.ok) assert.equal(badEvent.status, 400);

  const tooMany = validateAnalyticsBatchPayload(
    JSON.stringify({
      events: Array.from({ length: 26 }, () => ({ name: 'session_start' })),
    })
  );
  assert.equal(tooMany.ok, false);
  if (!tooMany.ok) assert.equal(tooMany.status, 400);

  const tooBig = validateAnalyticsBatchPayload(
    JSON.stringify({ events: [{ name: 'session_start', extra: 'a'.repeat(9000) }] })
  );
  assert.equal(tooBig.ok, false);
  if (!tooBig.ok) assert.equal(tooBig.status, 413);

  assert.equal(validateAnalyticsBatchPayload('{broken').ok, false);
  assert.equal(isAllowedAnalyticsOrigin('https://capyboop.com'), true);
  assert.equal(isAllowedAnalyticsOrigin('https://evil.example'), false);
});

test('Worker /api/analytics enforces origin, content-type, rate limit, and writes WAE points', async () => {
  const written: unknown[] = [];
  const baseEnv = {
    ASSETS: { fetch: async () => new Response('ok') },
    GAME_ANALYTICS: {
      writeDataPoint(point: unknown) {
        written.push(point);
      },
    },
    ANALYTICS_RATE_LIMITER: {
      async limit() {
        return { success: true };
      },
    },
  };

  const optRes = await worker.fetch(
    new Request('https://capyboop.com/api/analytics', {
      method: 'OPTIONS',
      headers: { Origin: 'https://capyboop.com' },
    }),
    baseEnv
  );
  assert.equal(optRes.status, 204);
  assert.equal(optRes.headers.get('Access-Control-Allow-Origin'), 'https://capyboop.com');

  const forbiddenRes = await worker.fetch(
    new Request('https://capyboop.com/api/analytics', {
      method: 'POST',
      headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
      body: JSON.stringify({ events: [{ name: 'session_start' }] }),
    }),
    baseEnv
  );
  assert.equal(forbiddenRes.status, 403);

  const badTypeRes = await worker.fetch(
    new Request('https://capyboop.com/api/analytics', {
      method: 'POST',
      headers: { Origin: 'https://capyboop.com', 'Content-Type': 'application/xml' },
      body: '<x/>',
    }),
    baseEnv
  );
  assert.equal(badTypeRes.status, 415);

  const okRes = await worker.fetch(
    new Request('https://capyboop.com/api/analytics', {
      method: 'POST',
      headers: { Origin: 'https://capyboop.com', 'Content-Type': 'text/plain' },
      body: JSON.stringify({
        appVersion: '1.50.0',
        platform: 'web',
        sessionNonce: '123456abcdef',
        viewportBucket: 'desktop',
        events: [
          { name: 'session_start', contextPrimary: 'infinite_zoom' },
          { name: 'mode_switch', contextPrimary: 'capytorio', contextSecondary: 'infinite_zoom' },
        ],
      }),
    }),
    baseEnv
  );
  assert.equal(okRes.status, 204);
  assert.equal(written.length, 2);
  assert.equal(okRes.headers.get('X-Content-Type-Options'), 'nosniff');

  const limitedRes = await worker.fetch(
    new Request('https://capyboop.com/api/analytics', {
      method: 'POST',
      headers: { Origin: 'https://capyboop.com', 'Content-Type': 'application/json' },
      body: JSON.stringify({ events: [{ name: 'session_start' }] }),
    }),
    {
      ...baseEnv,
      ANALYTICS_RATE_LIMITER: {
        async limit() {
          return { success: false };
        },
      },
    }
  );
  assert.equal(limitedRes.status, 429);
});

test('GameAnalyticsService honors opt-out, DNT/GPC, webdriver, host gating, and batch flush', async () => {
  try {
    resetGameAnalyticsForTest();
    assert.equal(isAnalyticsHostEligible({ hostname: 'capyboop.com' }), true);
    assert.equal(isAnalyticsHostEligible({ hostname: 'localhost' }), false);
    assert.equal(isAnalyticsHostEligible({ hostname: 'capyboop.github.io' }), false);
    assert.equal(resolveAnalyticsApiUrl(undefined, { hostname: 'capyboop.com' }), '/api/analytics');
    assert.equal(
      resolveAnalyticsApiUrl(undefined, { hostname: 'appassets.androidplatform.net' }),
      'https://capyboop.com/api/analytics'
    );

    const prodRuntime = {
      location: { hostname: 'capyboop.com' },
      navigator: { webdriver: false, doNotTrack: null, globalPrivacyControl: false, onLine: true },
    };

    assert.equal(
      shouldEmitAnalytics({
        ...prodRuntime,
        navigator: { ...prodRuntime.navigator, webdriver: true },
      }),
      false
    );
    assert.equal(
      shouldEmitAnalytics({
        ...prodRuntime,
        navigator: { ...prodRuntime.navigator, doNotTrack: '1' },
      }),
      false
    );
    assert.equal(
      shouldEmitAnalytics({
        ...prodRuntime,
        navigator: { ...prodRuntime.navigator, globalPrivacyControl: true },
      }),
      false
    );

    configureGameAnalytics({ enabled: true, activeMode: 'capytorio' });
    assert.equal(
      trackGameEvent('mode_switch', { contextPrimary: 'capytorio' }, prodRuntime),
      true
    );
    assert.equal(trackClientErrorScope('WebGLContextLost', prodRuntime), true);
    assert.equal(trackClientErrorScope('WebGLContextLost', prodRuntime), false);
    assert.equal(getQueuedAnalyticsEventsForTest().length, 2);

    const sent: Array<{ url: string; count: number }> = [];
    const ok = await flushGameAnalytics(false, prodRuntime, async (url, init) => {
      const parsed = JSON.parse(String(init?.body || '{}')) as { events: unknown[] };
      sent.push({ url: String(url), count: parsed.events.length });
      return new Response(null, { status: 204 });
    });
    assert.equal(ok, true);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].url, '/api/analytics');
    assert.equal(sent[0].count, 2);

    trackGameEvent('forest_activity', { contextPrimary: 'sticker_unlock' }, prodRuntime);
    assert.equal(getQueuedAnalyticsEventsForTest().length, 1);
    configureGameAnalytics({ enabled: false });
    assert.equal(getQueuedAnalyticsEventsForTest().length, 0);
    assert.equal(trackGameEvent('forest_activity', {}, prodRuntime), false);
  } finally {
    resetGameAnalyticsForTest();
  }
});

test('GameAnalyticsService emits a single session_end across visibilitychange(hidden) + pagehide', () => {
  const prevWin = (globalThis as Record<string, unknown>).window;
  const prevDoc = (globalThis as Record<string, unknown>).document;
  const prevNav = (globalThis as Record<string, unknown>).navigator;
  const prevFetch = globalThis.fetch;
  try {
    resetGameAnalyticsForTest();
    const winListeners = new Map<string, () => void>();
    const docListeners = new Map<string, () => void>();
    let beaconCalls = 0;
    const mockDoc = {
      visibilityState: 'visible',
      referrer: '',
      addEventListener(ev: string, fn: () => void) {
        docListeners.set(ev, fn);
      },
      removeEventListener(ev: string) {
        docListeners.delete(ev);
      },
    };
    const mockWin = {
      location: { hostname: 'capyboop.com' },
      innerWidth: 1280,
      innerHeight: 720,
      addEventListener(ev: string, fn: () => void) {
        winListeners.set(ev, fn);
      },
      removeEventListener(ev: string) {
        winListeners.delete(ev);
      },
    };
    const mockNav = {
      webdriver: false,
      doNotTrack: null,
      globalPrivacyControl: false,
      onLine: true,
      sendBeacon() {
        beaconCalls += 1;
        return true;
      },
    };
    (globalThis as Record<string, unknown>).window = mockWin;
    (globalThis as Record<string, unknown>).document = mockDoc;
    Object.defineProperty(globalThis, 'navigator', {
      value: mockNav,
      configurable: true,
      writable: true,
    });
    globalThis.fetch = (async () => new Response(null, { status: 204 })) as typeof fetch;

    configureGameAnalytics({ enabled: true, activeMode: 'capytorio' });
    startGameAnalyticsSession('capytorio');
    mockDoc.visibilityState = 'hidden';
    docListeners.get('visibilitychange')?.();
    winListeners.get('pagehide')?.();
    assert.equal(beaconCalls, 1, 'visibilitychange(hidden) + pagehide must emit only one session_end');

    mockDoc.visibilityState = 'visible';
    docListeners.get('visibilitychange')?.();
    mockDoc.visibilityState = 'hidden';
    docListeners.get('visibilitychange')?.();
    assert.equal(beaconCalls, 2, 'Returning visible and hiding again should emit a second session_end');
  } finally {
    resetGameAnalyticsForTest();
    globalThis.fetch = prevFetch;
    if (prevWin === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = prevWin;
    if (prevDoc === undefined) delete (globalThis as Record<string, unknown>).document;
    else (globalThis as Record<string, unknown>).document = prevDoc;
    if (prevNav !== undefined) {
      Object.defineProperty(globalThis, 'navigator', {
        value: prevNav,
        configurable: true,
        writable: true,
      });
    }
  }
});

test('ProgressionService sanitizes anonymousAnalyticsEnabled and privacy/wrangler stay in sync', () => {
  const def = ProgressionService.sanitizeGameSettings({});
  assert.equal(def.anonymousAnalyticsEnabled, true);
  const off = ProgressionService.sanitizeGameSettings({ anonymousAnalyticsEnabled: false });
  assert.equal(off.anonymousAnalyticsEnabled, false);

  const root = process.cwd();
  const wrangler = fs.readFileSync(path.join(root, 'wrangler.jsonc'), 'utf8');
  assert.ok(wrangler.includes('"GAME_ANALYTICS"') && wrangler.includes('"capygame_events"'));
  assert.ok(wrangler.includes('"ANALYTICS_RATE_LIMITER"'));

  const privacyHtml = fs.readFileSync(path.join(root, 'public/privacy.html'), 'utf8');
  assert.ok(privacyHtml.includes('/api/analytics'));
  assert.ok(privacyHtml.includes('anonymousAnalyticsEnabled'));
  assert.ok(privacyHtml.includes('Cloudflare Web Analytics'));
  assert.ok(privacyHtml.includes('Google Analytics 4'));
  assert.ok(privacyHtml.includes('Consent Mode v2'));
  assert.ok(privacyHtml.includes('_ga'));
});

test('GameAnalyticsService batches building_action/menu_action counters and forwards region-aware GA4 Consent Mode v2', async () => {
  const prevWin = (globalThis as Record<string, unknown>).window;
  const prevDoc = (globalThis as Record<string, unknown>).document;
  try {
    resetGameAnalyticsForTest();
    const {
      DEFAULT_GA_MEASUREMENT_ID,
      GA4_APP_NAME,
      GA4_COOKIELESS_REGIONS,
      accumulateGameCounter,
      ensureGa4Initialized,
      isGaDebugModeEnabled,
      normalizeGaMeasurementId,
      resolveGaMeasurementId,
    } = await import('./GameAnalyticsService');

    assert.equal(DEFAULT_GA_MEASUREMENT_ID, 'G-PB9QNQCD7Q');
    assert.equal(GA4_APP_NAME, 'capygame');
    assert.equal(GA4_COOKIELESS_REGIONS.length, 32);
    assert.ok(GA4_COOKIELESS_REGIONS.includes('DE') && GA4_COOKIELESS_REGIONS.includes('GB') && GA4_COOKIELESS_REGIONS.includes('CH'));
    assert.ok(!GA4_COOKIELESS_REGIONS.includes('US'));
    assert.equal(resolveGaMeasurementId(), 'G-PB9QNQCD7Q');
    assert.equal(resolveGaMeasurementId('G-TESTCAPY01'), 'G-TESTCAPY01');
    assert.equal(resolveGaMeasurementId('off'), null);
    assert.equal(resolveGaMeasurementId('none'), null);
    assert.equal(normalizeGaMeasurementId('g-abc1234567'), 'G-ABC1234567');
    assert.equal(normalizeGaMeasurementId('UA-12345-1'), null);
    assert.equal(normalizeGaMeasurementId(''), null);
    assert.equal(isGaDebugModeEnabled({ search: '?ga_debug=1' }), true);
    assert.equal(isGaDebugModeEnabled({ search: '?foo=bar&ga_debug=true' }), true);
    assert.equal(isGaDebugModeEnabled({ search: '?ga_debug=0' }), false);
    assert.equal(isGaDebugModeEnabled({ search: '' }), false);

    const appendedScripts: Array<{ src: string; async: boolean; attr: Record<string, string> }> = [];
    const mockWin: Record<string, unknown> = {
      location: { hostname: 'capyboop.com', search: '?ga_debug=1' },
      innerWidth: 1280,
      innerHeight: 720,
      addEventListener() {},
      removeEventListener() {},
    };
    const mockDoc = {
      visibilityState: 'visible',
      referrer: '',
      addEventListener() {},
      removeEventListener() {},
      querySelector() {
        return null;
      },
      createElement() {
        const node = {
          src: '',
          async: false,
          attr: {} as Record<string, string>,
          setAttribute(k: string, v: string) {
            this.attr[k] = v;
          },
        };
        return node;
      },
      head: {
        appendChild(node: { src: string; async: boolean; attr: Record<string, string> }) {
          appendedScripts.push(node);
        },
      },
    };
    (globalThis as Record<string, unknown>).window = mockWin;
    (globalThis as Record<string, unknown>).document = mockDoc;

    const gaRuntime = {
      location: { hostname: 'capyboop.com', search: '?ga_debug=1' },
      navigator: { webdriver: false, doNotTrack: null, globalPrivacyControl: false, onLine: true },
      explicitGaMeasurementId: 'G-TESTCAPY01',
    };

    configureGameAnalytics({ enabled: true, activeMode: 'capytorio' });
    assert.equal(ensureGa4Initialized(gaRuntime), 'G-TESTCAPY01');
    assert.equal(appendedScripts.length, 1);
    assert.equal(
      appendedScripts[0].src,
      'https://www.googletagmanager.com/gtag/js?id=G-TESTCAPY01'
    );
    assert.equal(appendedScripts[0].async, true);

    const dataLayer = mockWin.dataLayer as IArguments[];
    assert.ok(Array.isArray(dataLayer));
    const consentDefaultIndices = dataLayer
      .map((entry, idx) => (entry[0] === 'consent' && entry[1] === 'default' ? idx : -1))
      .filter((idx) => idx >= 0);
    const configIdx = dataLayer.findIndex((entry) => entry[0] === 'config');
    assert.equal(consentDefaultIndices.length, 2, 'Must emit regional + global Consent Mode v2 defaults');
    assert.ok(
      consentDefaultIndices[1] < configIdx,
      'All Consent Mode v2 default calls must run before config'
    );

    const regionConsentCall = dataLayer[consentDefaultIndices[0]];
    const globalConsentCall = dataLayer[consentDefaultIndices[1]];
    assert.equal(
      Object.prototype.toString.call(regionConsentCall),
      '[object Arguments]',
      'gtagProxy must push native Arguments objects for gtag.js compatibility'
    );
    assert.deepEqual(regionConsentCall[2], {
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
      analytics_storage: 'denied',
      region: [...GA4_COOKIELESS_REGIONS],
    });
    assert.deepEqual(globalConsentCall[2], {
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
      analytics_storage: 'granted',
    });

    const configOpts = dataLayer[configIdx][2] as Record<string, unknown>;
    assert.equal(configOpts.allow_google_signals, false);
    assert.equal(configOpts.allow_ad_personalization_signals, false);
    assert.equal(configOpts.send_page_view, true);
    assert.equal(configOpts.app_name, 'capygame');
    assert.equal(configOpts.debug_mode, true);

    // Accumulate multiple building placements of the same type -> collapsed into 1 batched event on flush
    assert.equal(
      accumulateGameCounter('building_action', 'capytorio_place', 'transport-belt', 3, { valuePrimary: 12 }, gaRuntime),
      true
    );
    assert.equal(
      accumulateGameCounter('building_action', 'capytorio_place', 'transport-belt', 4, { valuePrimary: 16 }, gaRuntime),
      true
    );
    assert.equal(
      trackGameEvent('menu_action', { contextPrimary: 'capytorio_drawer', contextSecondary: 'crafting' }, gaRuntime),
      true
    );

    const flushedBatches: Array<{ events: Array<{ name: string; count: number; contextPrimary: string; contextSecondary: string; valuePrimary: number }> }> = [];
    const ok = await flushGameAnalytics(false, gaRuntime, async (_url, init) => {
      flushedBatches.push(JSON.parse(String(init?.body || '{}')));
      return new Response(null, { status: 204 });
    });
    assert.equal(ok, true);
    assert.equal(flushedBatches.length, 1);
    const buildingEv = flushedBatches[0].events.find((e) => e.name === 'building_action');
    assert.ok(buildingEv);
    assert.equal(buildingEv.contextPrimary, 'capytorio_place');
    assert.equal(buildingEv.contextSecondary, 'transport-belt');
    assert.equal(buildingEv.count, 7);
    assert.equal(buildingEv.valuePrimary, 16);

    const menuEv = flushedBatches[0].events.find((e) => e.name === 'menu_action');
    assert.ok(menuEv);
    assert.equal(menuEv.contextPrimary, 'capytorio_drawer');
    assert.equal(menuEv.contextSecondary, 'crafting');

    const gaBuildingCall = dataLayer.find(
      (entry) => entry[0] === 'event' && entry[1] === 'building_action'
    );
    assert.ok(gaBuildingCall, 'Drained building_action counter should forward to GA4');
    const gaBuildingParams = gaBuildingCall[2] as Record<string, unknown>;
    assert.equal(gaBuildingParams.app_name, 'capygame');
    assert.equal(gaBuildingParams.debug_mode, true);

    // Validate building_action and menu_action pass server-side protocol schema
    const protoCheck = validateAnalyticsBatchPayload(
      JSON.stringify({
        appVersion: '1.50.0',
        platform: 'web',
        sessionNonce: 'abcdef123456',
        viewportBucket: 'desktop',
        events: flushedBatches[0].events,
      })
    );
    assert.equal(protoCheck.ok, true);

    // Opt-out disables GA4 via ga-disable-<id>, emits consent update (denied), and clears pending counters
    accumulateGameCounter('building_action', 'sanctuary_place', 'onsen_pool', 1, { valuePrimary: 1 }, gaRuntime);
    configureGameAnalytics({ enabled: false });
    assert.equal(mockWin['ga-disable-G-TESTCAPY01'], true);
    const consentUpdateCall = dataLayer.find(
      (entry) => entry[0] === 'consent' && entry[1] === 'update'
    );
    assert.ok(consentUpdateCall, 'Opt-out must emit gtag consent update to denied');
    assert.deepEqual(consentUpdateCall[2], {
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
      analytics_storage: 'denied',
    });
    assert.equal(getQueuedAnalyticsEventsForTest().length, 0);
  } finally {
    resetGameAnalyticsForTest();
    if (prevWin === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = prevWin;
    if (prevDoc === undefined) delete (globalThis as Record<string, unknown>).document;
    else (globalThis as Record<string, unknown>).document = prevDoc;
  }
});

test('worker/index.ts: handles rate-limiter exceptions (fail-open), missing GAME_ANALYTICS no-op, multi-chunk UTF-8 body splits, and X-Forwarded-For IP extraction', async () => {
  const workerMod = await import('../../../worker/index');

  const payload = JSON.stringify({
    appVersion: '1.109.3',
    platform: 'web',
    sessionNonce: 'utf8nonce12345',
    viewportBucket: 'desktop',
    events: [
      {
        name: 'menu_action',
        count: 1,
        contextPrimary: 'capypedia',
        contextSecondary: 'capy_yuzu_🍊',
      },
    ],
  });

  // Split the UTF-8 payload right across a 4-byte emoji byte boundary to verify TextDecoder merges chunks before decoding
  const encoded = new TextEncoder().encode(payload);
  const emojiByteIdx = encoded.indexOf(0xf0);
  assert.ok(emojiByteIdx > 0, 'Payload must contain multi-byte UTF-8 sequence');
  const chunkA = encoded.subarray(0, emojiByteIdx + 2);
  const chunkB = encoded.subarray(emojiByteIdx + 2);
  const streamedBody = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(chunkA);
      controller.enqueue(chunkB);
      controller.close();
    },
  });

  let observedRateKey = '';
  const throwingLimiter = {
    async limit(opts: { key: string }) {
      observedRateKey = opts.key;
      throw new Error('rate limiter transient outage');
    },
  };

  const req = new Request('https://capyboop.com/api/analytics', {
    method: 'POST',
    headers: {
      Origin: 'https://capyboop.com',
      'Content-Type': 'application/json',
      'X-Forwarded-For': '203.0.113.42\u0007, 198.51.100.1',
    },
    body: streamedBody,
    duplex: 'half',
  } as RequestInit);

  // Missing GAME_ANALYTICS dataset + throwing rate limiter must fail-open and return 204 no-op cleanly
  const res = await workerMod.default.fetch(req, {
    ASSETS: { fetch: async () => new Response('not found', { status: 404 }) },
    ANALYTICS_RATE_LIMITER: throwingLimiter,
    GAME_ANALYTICS: undefined,
  });
  assert.equal(res.status, 204);
  assert.equal(
    observedRateKey,
    'analytics:203.0.113.42',
    'extractClientIp must fall back to first X-Forwarded-For hop and strip control chars'
  );
  assert.equal(res.headers.get('X-Content-Type-Options'), 'nosniff');
});

