import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildFallbackIssueUrl,
  buildFeedbackCorsHeaders,
  buildGitHubIssuePayload,
  DEFAULT_FEEDBACK_REPO,
  isAllowedFeedbackOrigin,
  MAX_FALLBACK_URL_CHARS,
  MAX_FEEDBACK_BODY_BYTES,
  MAX_TITLE_CHARS,
  resolveFeedbackRepo,
  sanitizeFeedbackText,
  validateFeedbackPayload,
} from '../../../worker/feedbackProtocol';
import workerEntry, { handleFeedbackRequest } from '../../../worker/index';
import {
  buildGitHubIssueFallbackUrl,
  CANONICAL_FEEDBACK_API_URL,
  PUBLIC_ISSUES_URL,
  resolveFeedbackApiUrl,
  sanitizeGitHubIssueUrl,
  submitAnonymousFeedback,
  validateFeedbackDraft,
} from './FeedbackService';

test('FeedbackProtocol: origin allowlist, repo validation, text sanitization, and fallback URLs', () => {
  assert.equal(resolveFeedbackRepo(undefined), DEFAULT_FEEDBACK_REPO);
  assert.equal(resolveFeedbackRepo('capyboop/capygame'), 'capyboop/capygame');
  assert.equal(resolveFeedbackRepo('invalid/../../repo'), DEFAULT_FEEDBACK_REPO);

  assert.equal(isAllowedFeedbackOrigin('https://capyboop.com'), true);
  assert.equal(isAllowedFeedbackOrigin('https://www.capyboop.com'), true);
  assert.equal(isAllowedFeedbackOrigin('https://capyboop.github.io'), true);
  assert.equal(isAllowedFeedbackOrigin('https://evil.example.com'), false);
  assert.equal(isAllowedFeedbackOrigin('http://capyboop.com'), false);
  assert.equal(isAllowedFeedbackOrigin('https://capyboop.com:8443'), false);
  assert.equal(isAllowedFeedbackOrigin('http://localhost:3000', undefined, false), false);
  assert.equal(isAllowedFeedbackOrigin('http://localhost:3000', undefined, true), true);
  assert.equal(
    isAllowedFeedbackOrigin('https://staging.example.org', 'https://staging.example.org'),
    true
  );

  const corsAllowed = buildFeedbackCorsHeaders('https://capyboop.com');
  assert.equal(corsAllowed['Access-Control-Allow-Origin'], 'https://capyboop.com');
  assert.equal(corsAllowed['Access-Control-Allow-Methods'], 'POST, OPTIONS');

  const corsDenied = buildFeedbackCorsHeaders('https://evil.example.com');
  assert.equal(corsDenied['Access-Control-Allow-Origin'], undefined);
  assert.equal(corsDenied.Vary, 'Origin');

  // Markdown fence breakouts (backticks & tildes), HTML comments, bidi overrides & @mentions
  const sanitized = sanitizeFeedbackText(
    'Ping @octocat and @org/team with ```js\nalert(1)\n``` and ~~~md\n<!-- hidden -->\n~~~ \u202Ebidi contact user@example.com',
    true
  );
  assert.ok(!sanitized.includes('```'));
  assert.ok(!sanitized.includes('~~~'));
  assert.ok(!sanitized.includes('<!--'));
  assert.ok(!sanitized.includes('\u202E'));
  assert.ok(sanitized.includes("'''"));
  assert.ok(sanitized.includes('< !--'));
  assert.ok(sanitized.includes('@\u200Boctocat'));
  assert.ok(sanitized.includes('@\u200Borg/team'));
  assert.ok(sanitized.includes('user@example.com'));

  // Max-length 120-char title containing @mention must still pass validation (not falsely 400 from ZWS)
  const mentionPrefix = '@octocat ';
  const maxLenTitle = mentionPrefix + 'a'.repeat(MAX_TITLE_CHARS - mentionPrefix.length);
  assert.equal(maxLenTitle.length, MAX_TITLE_CHARS);
  const maxTitleCheck = validateFeedbackPayload(
    JSON.stringify({
      category: 'bug',
      title: maxLenTitle,
      details: 'Reproducible max-length title check with a mention inside.',
    })
  );
  assert.equal(maxTitleCheck.ok, true);
  if (maxTitleCheck.ok) {
    assert.ok(maxTitleCheck.payload.title.includes('@\u200Boctocat'));
  }

  // Honeypot detection
  const hp = validateFeedbackPayload(
    JSON.stringify({
      category: 'bug',
      title: 'Spam',
      details: 'Spam details that are long enough',
      website: 'https://spam.example',
    })
  );
  assert.equal(hp.ok, false);
  assert.equal('honeypot' in hp && hp.honeypot, true);

  // Oversized UTF-8 body rejection
  const big = validateFeedbackPayload('x'.repeat(MAX_FEEDBACK_BODY_BYTES + 10));
  assert.equal(big.ok, false);
  assert.equal('status' in big && big.status, 413);

  // Valid payload & GitHub issue formatting + YAML Issue Form prefill query params
  const valid = validateFeedbackPayload(
    JSON.stringify({
      category: 'bug',
      title: 'Belt graphics flicker',
      details: 'Conveyor belt corners flicker on mobile Safari when zoomed out.',
      context: {
        appVersion: 'v1.23.0',
        mode: 'capytorio',
        platform: 'Web',
        viewport: '390x844',
      },
    })
  );
  assert.equal(valid.ok, true);
  if (valid.ok) {
    const issue = buildGitHubIssuePayload(valid.payload);
    assert.equal(issue.title, '[Bug]: Belt graphics flicker');
    assert.deepEqual(issue.labels, ['bug']);
    assert.ok(issue.body.includes('- **App Version**: v1.23.0'));
    assert.ok(issue.body.includes('- **Mode**: capytorio'));

    const bugFallback = new URL(buildFallbackIssueUrl(valid.payload));
    assert.equal(bugFallback.pathname, '/capyboop/capygame/issues/new');
    assert.equal(bugFallback.searchParams.get('template'), 'bug_report.yml');
    assert.ok(bugFallback.searchParams.get('summary')?.includes('Conveyor belt corners'));
    assert.equal(bugFallback.searchParams.get('body'), null);
    assert.ok(bugFallback.toString().length <= MAX_FALLBACK_URL_CHARS);
  }

  const featureFallback = new URL(
    buildFallbackIssueUrl({
      category: 'feature',
      title: 'Train overpasses',
      details: 'Add elevated rails over factory belts.',
    })
  );
  assert.equal(featureFallback.searchParams.get('template'), 'feature_request.yml');
  assert.ok(featureFallback.searchParams.get('proposal')?.includes('elevated rails'));
  assert.equal(featureFallback.searchParams.get('body'), null);

  const generalFallback = new URL(
    buildFallbackIssueUrl({
      category: 'general',
      title: 'Love the music',
      details: 'The ambient forest synth sounds super relaxing.',
    })
  );
  assert.equal(generalFallback.searchParams.get('template'), null);
  assert.ok(generalFallback.searchParams.get('body')?.includes('ambient forest synth'));

  assert.equal(buildFallbackIssueUrl({}), `${PUBLIC_ISSUES_URL}/new/choose`);

  // Surrogate-safe truncation in buildGitHubIssuePayload (120-char title with @mentions + trailing 4-byte emoji)
  const hasLoneSurrogate = (text: string): boolean => {
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      if (code >= 0xd800 && code <= 0xdbff) {
        const next = text.charCodeAt(i + 1);
        if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
        i++;
      } else if (code >= 0xdc00 && code <= 0xdfff) {
        return true;
      }
    }
    return false;
  };

  const multiMentionPart = '@a @b @c @d @e @f @g @h @i '; // 9 @mentions -> +9 ZWS chars
  const emoji = '\uD83D\uDE00'; // 2 UTF-16 code units
  const emojiBoundaryTitle =
    multiMentionPart + 'x'.repeat(MAX_TITLE_CHARS - multiMentionPart.length - emoji.length) + emoji;
  assert.equal(emojiBoundaryTitle.length, MAX_TITLE_CHARS);
  const emojiMetaMode = 'm'.repeat(119) + emoji; // straddles MAX_META_CHARS (120) boundary
  const emojiValidated = validateFeedbackPayload(
    JSON.stringify({
      category: 'general',
      title: emojiBoundaryTitle,
      details: 'Verifies UTF-16 surrogate-safe truncation in title and context metadata.',
      context: {
        mode: emojiMetaMode,
      },
    })
  );
  assert.equal(emojiValidated.ok, true);
  if (emojiValidated.ok) {
    assert.ok(emojiValidated.payload.context.mode);
    assert.ok(emojiValidated.payload.context.mode.length <= 120);
    assert.equal(hasLoneSurrogate(emojiValidated.payload.context.mode), false);
    const lastMetaCode = emojiValidated.payload.context.mode.charCodeAt(
      emojiValidated.payload.context.mode.length - 1
    );
    assert.ok(lastMetaCode < 0xd800 || lastMetaCode > 0xdbff);

    const emojiIssue = buildGitHubIssuePayload(emojiValidated.payload);
    assert.ok(emojiIssue.title.length <= 140);
    assert.equal(hasLoneSurrogate(emojiIssue.title), false);
    const lastTitleCode = emojiIssue.title.charCodeAt(emojiIssue.title.length - 1);
    assert.ok(lastTitleCode < 0xd800 || lastTitleCode > 0xdbff);
  }
});

test('Worker handleFeedbackRequest & default.fetch: routing, CORS, rate limits, bounded body, upstream resilience, and GitHub creation', async () => {
  const makeReq = (init: RequestInit & { origin?: string | null }) => {
    const headers = new Headers(init.headers);
    if (init.origin !== null) {
      headers.set('Origin', init.origin ?? 'https://capyboop.com');
    }
    return new Request('https://capyboop.com/api/feedback', {
      ...init,
      headers,
    });
  };

  // 0. Default Worker entry routing (/api/feedback, /api/unknown, and ASSETS passthrough)
  let assetsFetchedPath = '';
  const mockEnv = {
    ASSETS: {
      fetch: async (req: Request) => {
        assetsFetchedPath = new URL(req.url).pathname;
        return new Response('<html>capygame</html>', { status: 200 });
      },
    },
  };
  const unknownApiRes = await workerEntry.fetch(
    new Request('https://capyboop.com/api/unknown', { method: 'GET' }),
    mockEnv
  );
  assert.equal(unknownApiRes.status, 404);
  assert.equal(unknownApiRes.headers.get('X-Frame-Options'), 'DENY');
  assert.equal(unknownApiRes.headers.get('X-Content-Type-Options'), 'nosniff');

  const assetRes = await workerEntry.fetch(
    new Request('https://capyboop.com/index.html', { method: 'GET' }),
    mockEnv
  );
  assert.equal(assetRes.status, 200);
  assert.equal(assetsFetchedPath, '/index.html');

  const routedFeedbackRes = await workerEntry.fetch(
    makeReq({ method: 'OPTIONS' }),
    mockEnv
  );
  assert.equal(routedFeedbackRes.status, 204);

  // 1. Forbidden, missing, and 'null' origins -> 403 without ACAO
  for (const badOrigin of ['https://evil.example.com', null, 'null'] as const) {
    const forbiddenRes = await handleFeedbackRequest(
      makeReq({ method: 'POST', origin: badOrigin }),
      {}
    );
    assert.equal(forbiddenRes.status, 403);
    assert.equal(forbiddenRes.headers.get('Access-Control-Allow-Origin'), null);
    assert.equal(forbiddenRes.headers.get('Vary'), 'Origin');
    assert.equal(forbiddenRes.headers.get('X-Frame-Options'), 'DENY');
  }

  // 2. Preflight OPTIONS -> 204
  const preflightRes = await handleFeedbackRequest(makeReq({ method: 'OPTIONS' }), {});
  assert.equal(preflightRes.status, 204);
  assert.equal(preflightRes.headers.get('Access-Control-Allow-Origin'), 'https://capyboop.com');

  // 3. Wrong method -> 405
  const getRes = await handleFeedbackRequest(makeReq({ method: 'GET' }), {});
  assert.equal(getRes.status, 405);
  assert.equal(getRes.headers.get('Allow'), 'POST, OPTIONS');

  // 4. Rate limiter key extraction & 429 response
  let capturedRateKey = '';
  const rateRes = await handleFeedbackRequest(
    makeReq({
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '1.2.3.4' },
      body: '{}',
    }),
    {
      FEEDBACK_RATE_LIMITER: {
        limit: async ({ key }) => {
          capturedRateKey = key;
          return { success: false };
        },
      },
    }
  );
  assert.equal(capturedRateKey, 'feedback:1.2.3.4');
  assert.equal(rateRes.status, 429);
  assert.equal(rateRes.headers.get('Retry-After'), '60');
  const rateJson = (await rateRes.json()) as {
    ok?: boolean;
    code?: string;
    error?: string;
    fallbackUrl?: string;
  };
  assert.equal(rateJson.ok, false);
  assert.equal(rateJson.code, 'rate_limited');
  assert.equal(rateJson.fallbackUrl, undefined);

  // 4b. Rate limiter exception fails open cleanly (does not crash with 500)
  const rlErrorRes = await handleFeedbackRequest(
    makeReq({
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '5.6.7.8' },
      body: JSON.stringify({
        category: 'general',
        title: 'Rate limit fault check',
        details: 'Ensures transient rate limiter outage does not cause a 500 crash.',
      }),
    }),
    {
      FEEDBACK_RATE_LIMITER: {
        limit: async () => {
          throw new Error('rate limiter unavailable');
        },
      },
    }
  );
  assert.equal(rlErrorRes.status, 503);

  // 5. Wrong Content-Type & parameter-spoofed Content-Type -> 415; application/json; charset=utf-8 -> accepted
  const ctRes = await handleFeedbackRequest(
    makeReq({ method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'hello' }),
    {}
  );
  assert.equal(ctRes.status, 415);

  const spoofedCtRes = await handleFeedbackRequest(
    makeReq({
      method: 'POST',
      headers: { 'Content-Type': 'text/plain; x=application/json' },
      body: JSON.stringify({
        category: 'general',
        title: 'Content type spoof',
        details: 'Ensures parameter-smuggled application/json is rejected with 415.',
      }),
    }),
    {}
  );
  assert.equal(spoofedCtRes.status, 415);

  const validCharsetCtRes = await handleFeedbackRequest(
    makeReq({
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        category: 'general',
        title: 'Charset parameter check',
        details: 'Ensures valid application/json; charset=utf-8 passes Content-Type gate.',
      }),
    }),
    {}
  );
  assert.equal(validCharsetCtRes.status, 503);

  // 6a. Oversized Content-Length fast reject -> 413
  const bigHeaderRes = await handleFeedbackRequest(
    makeReq({
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': String(MAX_FEEDBACK_BODY_BYTES + 100),
      },
      body: '{}',
    }),
    {}
  );
  assert.equal(bigHeaderRes.status, 413);

  // 6b. Spoofed small Content-Length with oversized streamed body -> 413
  const oversizedStream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(MAX_FEEDBACK_BODY_BYTES + 128).fill(65));
      controller.close();
    },
  });
  const bigStreamReq = new Request('https://capyboop.com/api/feedback', {
    method: 'POST',
    headers: {
      Origin: 'https://capyboop.com',
      'Content-Type': 'application/json',
      'Content-Length': '10',
    },
    body: oversizedStream,
    duplex: 'half',
  } as RequestInit);
  const bigRes = await handleFeedbackRequest(bigStreamReq, {});
  assert.equal(bigRes.status, 413);

  // 6c. Aborted/failing request body stream -> 400 (not unhandled 500)
  const brokenStream = new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.error(new Error('Client disconnected mid-stream'));
    },
  });
  const brokenStreamReq = new Request('https://capyboop.com/api/feedback', {
    method: 'POST',
    headers: {
      Origin: 'https://capyboop.com',
      'Content-Type': 'application/json',
    },
    body: brokenStream,
    duplex: 'half',
  } as RequestInit);
  const brokenRes = await handleFeedbackRequest(brokenStreamReq, {});
  assert.equal(brokenRes.status, 400);

  // 7. Honeypot -> 202 accepted silently
  const hpRes = await handleFeedbackRequest(
    makeReq({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'general',
        title: 'Bot test',
        details: 'Bot submission details here.',
        website: 'http://bot.example',
      }),
    }),
    {}
  );
  assert.equal(hpRes.status, 202);

  // 8. Missing CAPYBOOP_FEEDBACK_TOKEN -> 503 with YAML-prefilled fallbackUrl
  const unconfiguredRes = await handleFeedbackRequest(
    makeReq({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'feature',
        title: 'Add capybara hats',
        details: 'It would be awesome to unlock tiny straw hats in Forest Games.',
      }),
    }),
    {}
  );
  assert.equal(unconfiguredRes.status, 503);
  const unconfiguredJson = (await unconfiguredRes.json()) as {
    code?: string;
    fallbackUrl?: string;
  };
  assert.equal(unconfiguredJson.code, 'feedback_unconfigured');
  assert.ok(unconfiguredJson.fallbackUrl?.startsWith(`${PUBLIC_ISSUES_URL}/new?`));
  assert.ok(unconfiguredJson.fallbackUrl?.includes('proposal='));

  // 8b. Upstream GitHub HTTP 500 -> 502 with upstream_error & fallbackUrl
  const upstream500Res = await handleFeedbackRequest(
    makeReq({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'bug',
        title: 'Upstream 500 check',
        details: 'Verifies non-OK GitHub responses return 502 with fallback link.',
      }),
    }),
    { CAPYBOOP_FEEDBACK_TOKEN: 'ghp_test_token_123' },
    (async () => new Response('Internal Server Error', { status: 500 })) as typeof fetch
  );
  assert.equal(upstream500Res.status, 502);
  const upstream500Json = (await upstream500Res.json()) as { code?: string; fallbackUrl?: string };
  assert.equal(upstream500Json.code, 'upstream_error');
  assert.ok(upstream500Json.fallbackUrl?.includes('summary='));

  // 8c. Upstream network exception -> 502 with upstream_error & fallbackUrl
  const upstreamNetRes = await handleFeedbackRequest(
    makeReq({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'bug',
        title: 'Upstream network throw',
        details: 'Verifies fetch exceptions return 502 with fallback link.',
      }),
    }),
    { CAPYBOOP_FEEDBACK_TOKEN: 'ghp_test_token_123' },
    (async () => {
      throw new TypeError('network down');
    }) as typeof fetch
  );
  assert.equal(upstreamNetRes.status, 502);
  const upstreamNetJson = (await upstreamNetRes.json()) as { code?: string; fallbackUrl?: string };
  assert.equal(upstreamNetJson.code, 'upstream_error');
  assert.ok(upstreamNetJson.fallbackUrl?.startsWith(`${PUBLIC_ISSUES_URL}/new?`));

  // 8d. Spoofed / malformed html_url from upstream -> falls back to canonical repo issues URL
  for (const spoofedUrl of [
    'https://evil.com/capyboop/capygame/issues/99',
    'https://github.com/capyboop/capygame/issues-evil/99',
    'https://github.com/capyboop/capygame/issues/../pulls/99',
  ]) {
    const spoofRes = await handleFeedbackRequest(
      makeReq({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: 'general',
          title: 'Spoofed html_url check',
          details: 'Verifies untrusted upstream issue URLs are rejected safely.',
        }),
      }),
      { CAPYBOOP_FEEDBACK_TOKEN: 'ghp_test_token_123' },
      (async () =>
        new Response(JSON.stringify({ number: 99, html_url: spoofedUrl }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        })) as typeof fetch
    );
    assert.equal(spoofRes.status, 201);
    const spoofJson = (await spoofRes.json()) as { issueUrl?: string };
    assert.equal(spoofJson.issueUrl, PUBLIC_ISSUES_URL);
  }

  // 8e. Upstream GitHub 201 Created with malformed non-JSON body -> still returns 201 with canonical repo issues URL (not 502)
  const malformed201Res = await handleFeedbackRequest(
    makeReq({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'bug',
        title: 'Malformed upstream 201 check',
        details: 'Verifies non-JSON body on GitHub 201 still succeeds without triggering duplicate retries.',
      }),
    }),
    { CAPYBOOP_FEEDBACK_TOKEN: 'ghp_test_token_123' },
    (async () =>
      new Response('<html>not json</html>', {
        status: 201,
        headers: { 'Content-Type': 'text/html' },
      })) as typeof fetch
  );
  assert.equal(malformed201Res.status, 201);
  const malformed201Json = (await malformed201Res.json()) as {
    ok?: boolean;
    issueNumber?: number;
    issueUrl?: string;
  };
  assert.equal(malformed201Json.ok, true);
  assert.equal(malformed201Json.issueNumber, undefined);
  assert.equal(malformed201Json.issueUrl, PUBLIC_ISSUES_URL);

  // 9. Successful GitHub issue creation -> 201 with sanitized issueUrl & security headers
  let capturedUrl = '';
  let capturedAuth = '';
  let capturedBody = '';
  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    const hdrs = new Headers(init?.headers);
    capturedAuth = hdrs.get('Authorization') || '';
    capturedBody = String(init?.body || '');
    return new Response(
      JSON.stringify({
        number: 42,
        html_url: 'https://github.com/capyboop/capygame/issues/42',
      }),
      { status: 201, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  const okRes = await handleFeedbackRequest(
    makeReq({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'bug',
        title: 'Audio pops on resume',
        details: 'Sound briefly pops when returning from a backgrounded mobile tab.',
        context: { appVersion: 'v1.23.0', mode: 'sanctuary', platform: 'Android Web' },
      }),
    }),
    { CAPYBOOP_FEEDBACK_TOKEN: 'ghp_test_token_123' },
    mockFetch
  );
  assert.equal(okRes.status, 201);
  assert.equal(capturedUrl, 'https://api.github.com/repos/capyboop/capygame/issues');
  assert.equal(capturedAuth, 'Bearer ghp_test_token_123');
  assert.ok(capturedBody.includes('[Bug]: Audio pops on resume'));
  const okJson = (await okRes.json()) as { ok?: boolean; issueNumber?: number; issueUrl?: string };
  assert.equal(okJson.ok, true);
  assert.equal(okJson.issueNumber, 42);
  assert.equal(okJson.issueUrl, 'https://github.com/capyboop/capygame/issues/42');
  assert.equal(okRes.headers.get('Cache-Control'), 'no-store');
});

test('FeedbackService: endpoint resolution, URL sanitization, validation, YAML fallback, and 429/503 handling', async () => {
  assert.equal(resolveFeedbackApiUrl(undefined, { hostname: 'capyboop.com' }), '/api/feedback');
  assert.equal(
    resolveFeedbackApiUrl(undefined, { hostname: 'www.capyboop.com' }),
    CANONICAL_FEEDBACK_API_URL
  );
  assert.equal(
    resolveFeedbackApiUrl(undefined, { hostname: 'capyboop.github.io' }),
    CANONICAL_FEEDBACK_API_URL
  );
  assert.equal(resolveFeedbackApiUrl(undefined, { hostname: 'localhost' }), '/api/feedback');
  assert.equal(
    resolveFeedbackApiUrl('https://custom.example.com/api/feedback', { hostname: 'capyboop.com' }),
    'https://custom.example.com/api/feedback'
  );
  assert.equal(
    resolveFeedbackApiUrl('javascript:alert(1)', { hostname: 'capyboop.com' }),
    '/api/feedback'
  );

  assert.equal(
    sanitizeGitHubIssueUrl('https://github.com/capyboop/capygame/issues/12'),
    'https://github.com/capyboop/capygame/issues/12'
  );
  assert.equal(sanitizeGitHubIssueUrl('https://evil.com/capyboop/capygame/issues/12'), undefined);
  assert.equal(sanitizeGitHubIssueUrl('javascript:alert(1)'), undefined);

  assert.equal(
    validateFeedbackDraft({ category: 'bug', title: 'Hi', details: '1234567890' }).ok,
    false
  );
  assert.equal(
    validateFeedbackDraft({ category: 'bug', title: 'Valid title', details: 'short' }).ok,
    false
  );
  assert.equal(
    validateFeedbackDraft({
      category: 'general',
      title: 'Great zoom!',
      details: 'Love zooming all the way into the Planck foam scale.',
    }).ok,
    true
  );

  // YAML Issue Form fallback URL prefill params
  const bugFallback = new URL(
    buildGitHubIssueFallbackUrl(
      { category: 'bug', title: 'Camera jitter', details: 'Camera jitters when landing UFO.' },
      { appVersion: 'v1.23.0', mode: 'capytorio (orbit)', platform: 'Web' }
    )
  );
  assert.equal(bugFallback.searchParams.get('template'), 'bug_report.yml');
  assert.ok(bugFallback.searchParams.get('summary')?.includes('Camera jitters'));
  assert.equal(bugFallback.searchParams.get('body'), null);

  const featureFallback = new URL(
    buildGitHubIssueFallbackUrl(
      { category: 'feature', title: 'Photo mode', details: 'Add a quick screenshot button.' },
      { appVersion: 'v1.23.0', mode: 'infinite_zoom', platform: 'Web' }
    )
  );
  assert.equal(featureFallback.searchParams.get('template'), 'feature_request.yml');
  assert.ok(featureFallback.searchParams.get('proposal')?.includes('screenshot button'));
  assert.equal(featureFallback.searchParams.get('body'), null);

  const generalFallback = new URL(
    buildGitHubIssueFallbackUrl({
      category: 'general',
      title: 'Quick hello',
      details: 'Thanks for building CapyGame!',
    })
  );
  assert.equal(generalFallback.searchParams.get('template'), null);
  assert.ok(generalFallback.searchParams.get('body')?.includes('Thanks for building CapyGame!'));

  assert.equal(buildGitHubIssueFallbackUrl({}), `${PUBLIC_ISSUES_URL}/new/choose`);

  // Successful submit
  const okResult = await submitAnonymousFeedback(
    {
      category: 'feature',
      title: 'Photo mode',
      details: 'Add a quick HUD-less screenshot button for cosmic views.',
    },
    {
      apiUrl: '/api/feedback',
      context: { appVersion: 'v1.23.0', mode: 'infinite_zoom', platform: 'Web' },
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            ok: true,
            issueNumber: 9,
            issueUrl: 'https://github.com/capyboop/capygame/issues/9',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } }
        )) as typeof fetch,
    }
  );
  assert.equal(okResult.ok, true);
  if (okResult.ok) {
    assert.equal(okResult.issueNumber, 9);
    assert.equal(okResult.issueUrl, 'https://github.com/capyboop/capygame/issues/9');
  }

  // 429 rate-limited response (end-to-end against real Worker handler; preserves prefilled YAML draft URL)
  const rateLimitedResult = await submitAnonymousFeedback(
    {
      category: 'bug',
      title: 'Rate limit test',
      details: 'Verifies 429 maps to rate_limited with friendly message and preserves draft prefill.',
    },
    {
      apiUrl: 'https://capyboop.com/api/feedback',
      context: { appVersion: 'v1.23.0', mode: 'capytorio', platform: 'Web' },
      fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const headers = new Headers(init?.headers);
        headers.set('Origin', 'https://capyboop.com');
        headers.set('CF-Connecting-IP', '203.0.113.10');
        return handleFeedbackRequest(
          new Request(String(input), { ...init, headers }),
          {
            FEEDBACK_RATE_LIMITER: {
              limit: async () => ({ success: false }),
            },
          }
        );
      }) as typeof fetch,
    }
  );
  assert.equal(rateLimitedResult.ok, false);
  if (!rateLimitedResult.ok) {
    assert.equal(rateLimitedResult.status, 429);
    assert.equal(rateLimitedResult.code, 'rate_limited');
    const parsed429Fallback = new URL(rateLimitedResult.fallbackUrl);
    assert.equal(parsed429Fallback.pathname, '/capyboop/capygame/issues/new');
    assert.equal(parsed429Fallback.searchParams.get('template'), 'bug_report.yml');
    assert.ok(parsed429Fallback.searchParams.get('title')?.includes('Rate limit test'));
    assert.ok(parsed429Fallback.searchParams.get('summary')?.includes('preserves draft prefill'));
  }

  // 503 unconfigured relay response
  const unconfiguredResult = await submitAnonymousFeedback(
    {
      category: 'feature',
      title: 'Relay setup test',
      details: 'Verifies 503 preserves feedback_unconfigured code and server fallbackUrl.',
    },
    {
      apiUrl: '/api/feedback',
      context: { appVersion: 'v1.23.0', mode: 'sanctuary', platform: 'Web' },
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            ok: false,
            code: 'feedback_unconfigured',
            error: 'In-app feedback relay is not configured yet.',
            fallbackUrl: 'https://github.com/capyboop/capygame/issues/new?template=feature_request.yml',
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        )) as typeof fetch,
    }
  );
  assert.equal(unconfiguredResult.ok, false);
  if (!unconfiguredResult.ok) {
    assert.equal(unconfiguredResult.status, 503);
    assert.equal(unconfiguredResult.code, 'feedback_unconfigured');
    assert.equal(
      unconfiguredResult.fallbackUrl,
      'https://github.com/capyboop/capygame/issues/new?template=feature_request.yml'
    );
  }

  // Network offline fallback
  const offlineResult = await submitAnonymousFeedback(
    {
      category: 'bug',
      title: 'Offline test',
      details: 'Testing offline network exception fallback path.',
    },
    {
      apiUrl: '/api/feedback',
      context: { appVersion: 'v1.23.0', mode: 'sanctuary', platform: 'Web' },
      fetchImpl: (async () => {
        throw new Error('Failed to fetch');
      }) as typeof fetch,
    }
  );
  assert.equal(offlineResult.ok, false);
  if (!offlineResult.ok) {
    assert.equal(offlineResult.code, 'network_error');
    assert.ok(offlineResult.fallbackUrl.startsWith(`${PUBLIC_ISSUES_URL}/new?`));
  }
});

test('Feedback Relay Architecture: wrangler isolation, lazy modal chunking, legal disclosures & SW bypass', () => {
  const root = process.cwd();

  const wranglerRaw = fs.readFileSync(path.resolve(root, 'wrangler.jsonc'), 'utf8');
  const wrangler = JSON.parse(wranglerRaw) as {
    main?: string;
    assets?: { run_worker_first?: string[]; binding?: string };
    ratelimits?: Array<{ name?: string; namespace_id?: string }>;
  };
  assert.equal(wrangler.main, 'worker/index.ts');
  assert.equal(wrangler.assets?.binding, 'ASSETS');
  assert.ok(wrangler.assets?.run_worker_first?.includes('/api/*'));
  const feedbackLimiter = wrangler.ratelimits?.find((r) => r.name === 'FEEDBACK_RATE_LIMITER');
  assert.ok(feedbackLimiter, 'wrangler.jsonc must configure FEEDBACK_RATE_LIMITER');
  assert.equal(
    feedbackLimiter?.namespace_id,
    '2001',
    'FEEDBACK_RATE_LIMITER must use isolated namespace_id 2001 (not 1002)'
  );

  const gameViewSource = fs.readFileSync(
    path.resolve(root, 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );
  assert.ok(
    gameViewSource.includes("import('./CapyFeedbackModal')"),
    'CapyGameView.tsx must lazy-load CapyFeedbackModal'
  );
  assert.ok(
    !gameViewSource.includes("from './CapyFeedbackModal'"),
    'CapyGameView.tsx must not statically import CapyFeedbackModal'
  );
  assert.ok(
    !gameViewSource.includes('FeedbackService'),
    'CapyGameView.tsx must not statically import FeedbackService'
  );

  const privacyHtml = fs.readFileSync(path.resolve(root, 'public/privacy.html'), 'utf8');
  assert.ok(privacyHtml.includes('/api/feedback'), 'privacy.html must document /api/feedback');
  assert.ok(privacyHtml.includes('Send Feedback'), 'privacy.html must document Send Feedback');

  const termsHtml = fs.readFileSync(path.resolve(root, 'public/terms.html'), 'utf8');
  assert.ok(termsHtml.includes('Send Feedback'), 'terms.html must document Send Feedback');

  const swSource = fs.readFileSync(path.resolve(root, 'public/sw.js'), 'utf8');
  assert.ok(swSource.includes("url.pathname.startsWith('/api/')"), 'sw.js must bypass /api/ routes');

  const feedbackModalSource = fs.readFileSync(
    path.resolve(root, 'src/capygame/components/CapyFeedbackModal.tsx'),
    'utf8'
  );
  const escapeHandlerStart = feedbackModalSource.indexOf('const handleEscape');
  assert.ok(escapeHandlerStart >= 0, 'CapyFeedbackModal must define handleEscape');
  const escapeHandlerBlock = feedbackModalSource.slice(escapeHandlerStart, escapeHandlerStart + 400);
  const preventIdx = escapeHandlerBlock.indexOf('event.preventDefault()');
  const stopPropIdx = escapeHandlerBlock.indexOf('event.stopPropagation()');
  const stopImmIdx = escapeHandlerBlock.indexOf('event.stopImmediatePropagation()');
  const submittingGuardIdx = escapeHandlerBlock.indexOf('if (submitting) return;');
  assert.ok(preventIdx > 0, 'handleEscape must call event.preventDefault()');
  assert.ok(stopPropIdx > 0, 'handleEscape must call event.stopPropagation()');
  assert.ok(stopImmIdx > 0, 'handleEscape must call event.stopImmediatePropagation()');
  assert.ok(submittingGuardIdx > 0, 'handleEscape must guard on submitting');
  assert.ok(
    preventIdx < submittingGuardIdx &&
      stopPropIdx < submittingGuardIdx &&
      stopImmIdx < submittingGuardIdx,
    'handleEscape must intercept Escape propagation before returning on submitting'
  );
});

test('SEO metadata: robots.txt, sitemap.xml, _headers MIME rules, canonical/OG/Twitter tags, JSON-LD, and noscript fallback', () => {
  const root = process.cwd();

  const robotsTxt = fs.readFileSync(path.resolve(root, 'public/robots.txt'), 'utf8');
  assert.match(robotsTxt, /^User-agent:\s*\*/m, 'robots.txt must declare User-agent: *');
  assert.match(robotsTxt, /^Allow:\s*\/$/m, 'robots.txt must allow root crawling');
  assert.match(robotsTxt, /^Disallow:\s*\/api\/$/m, 'robots.txt must disallow /api/');
  assert.match(
    robotsTxt,
    /^Sitemap:\s*https:\/\/capyboop\.com\/sitemap\.xml$/m,
    'robots.txt must point to https://capyboop.com/sitemap.xml'
  );

  const sitemapXml = fs.readFileSync(path.resolve(root, 'public/sitemap.xml'), 'utf8');
  assert.ok(sitemapXml.includes('<loc>https://capyboop.com/</loc>'), 'sitemap must list home URL');
  assert.ok(
    sitemapXml.includes('<loc>https://capyboop.com/privacy</loc>'),
    'sitemap must list extensionless /privacy URL'
  );
  assert.ok(
    sitemapXml.includes('<loc>https://capyboop.com/terms</loc>'),
    'sitemap must list extensionless /terms URL'
  );
  assert.equal(
    /github\.io|\/pull\/|\/beta\/|\.html<\/loc>/i.test(sitemapXml),
    false,
    'sitemap must not list preview, GitHub Pages, or redirecting .html URLs'
  );

  const headersTxt = fs.readFileSync(path.resolve(root, 'public/_headers'), 'utf8');
  assert.match(
    headersTxt,
    /(?:^|\n)\/robots\.txt\r?\n\s+Content-Type:\s*text\/plain;\s*charset=utf-8/m,
    '_headers must serve /robots.txt as text/plain; charset=utf-8'
  );
  assert.match(
    headersTxt,
    /(?:^|\n)\/sitemap\.xml\r?\n\s+Content-Type:\s*application\/xml;\s*charset=utf-8/m,
    '_headers must serve /sitemap.xml as application/xml; charset=utf-8'
  );

  const indexHtml = fs.readFileSync(path.resolve(root, 'index.html'), 'utf8');
  assert.match(
    indexHtml,
    /<link\s+rel="canonical"\s+href="https:\/\/capyboop\.com\/"\s*\/>/i,
    'index.html must declare canonical https://capyboop.com/'
  );
  assert.match(
    indexHtml,
    /<meta\s+name="robots"\s+content="index,\s*follow"\s*\/>/i,
    'index.html must enable index, follow robots directive'
  );
  assert.match(
    indexHtml,
    /<meta\s+property="og:title"\s+content="Capytorio"\s*\/>/i,
    'index.html must declare og:title Capytorio'
  );
  assert.match(
    indexHtml,
    /<meta\s+property="og:site_name"\s+content="Capytorio"\s*\/>/i,
    'index.html must declare og:site_name Capytorio'
  );
  assert.equal(
    /property="og:image"|name="twitter:image"|feature-graphic-1024x500\.png/i.test(indexHtml),
    false,
    'index.html must not embed the AI-generated feature graphic in OpenGraph/Twitter link previews'
  );
  assert.match(
    indexHtml,
    /<meta\s+name="twitter:card"\s+content="summary"\s*\/>/i,
    'index.html must declare twitter:card summary'
  );
  assert.match(indexHtml, /<noscript>[\s\S]*<h1\b/i, 'index.html must include semantic <noscript> heading');

  const ldMatch = /<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/i.exec(indexHtml);
  assert.ok(ldMatch, 'index.html must embed JSON-LD structured data');
  const ldJson = JSON.parse(ldMatch[1]) as {
    '@context'?: string;
    '@graph'?: Array<{ '@type'?: string | string[] }>;
  };
  assert.equal(ldJson['@context'], 'https://schema.org');
  assert.ok(Array.isArray(ldJson['@graph']));
  const types = (ldJson['@graph'] || []).flatMap((node) =>
    Array.isArray(node['@type']) ? node['@type'] : node['@type'] ? [node['@type']] : []
  );
  for (const requiredType of ['Organization', 'WebSite', 'VideoGame', 'WebApplication']) {
    assert.ok(types.includes(requiredType), `JSON-LD @graph must include ${requiredType}`);
  }

  const privacyHtml = fs.readFileSync(path.resolve(root, 'public/privacy.html'), 'utf8');
  assert.match(
    privacyHtml,
    /<link\s+rel="canonical"\s+href="https:\/\/capyboop\.com\/privacy"\s*\/>/i,
    'privacy.html must declare extensionless canonical https://capyboop.com/privacy'
  );
  const termsHtml = fs.readFileSync(path.resolve(root, 'public/terms.html'), 'utf8');
  assert.match(
    termsHtml,
    /<link\s+rel="canonical"\s+href="https:\/\/capyboop\.com\/terms"\s*\/>/i,
    'terms.html must declare extensionless canonical https://capyboop.com/terms'
  );
  const notFoundHtml = fs.readFileSync(path.resolve(root, 'public/404.html'), 'utf8');
  assert.match(
    notFoundHtml,
    /<meta\s+name="robots"\s+content="noindex,\s*follow"\s*\/>/i,
    '404.html must keep noindex, follow robots directive'
  );
});

