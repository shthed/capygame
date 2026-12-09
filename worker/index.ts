import {
  buildFallbackIssueUrl,
  buildFeedbackCorsHeaders,
  buildGitHubIssuePayload,
  isAllowedFeedbackOrigin,
  MAX_FEEDBACK_BODY_BYTES,
  resolveFeedbackRepo,
  validateFeedbackPayload,
} from './feedbackProtocol';
import {
  buildAnalyticsCorsHeaders,
  buildAnalyticsDataPoints,
  isAllowedAnalyticsOrigin,
  MAX_ANALYTICS_BODY_BYTES,
  validateAnalyticsBatchPayload,
} from './analyticsProtocol';

export interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

export interface RateLimitBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface AnalyticsEngineDataPoint {
  blobs?: Array<string | ArrayBuffer | null>;
  doubles?: number[];
  indexes?: Array<string | ArrayBuffer | null>;
}

export interface AnalyticsEngineDataset {
  writeDataPoint(event?: AnalyticsEngineDataPoint): void;
}

export interface WorkerEnv {
  ASSETS: AssetsBinding;
  FEEDBACK_RATE_LIMITER?: RateLimitBinding;
  ANALYTICS_RATE_LIMITER?: RateLimitBinding;
  GAME_ANALYTICS?: AnalyticsEngineDataset;
  CAPYBOOP_FEEDBACK_TOKEN?: string;
  CAPYBOOP_FEEDBACK_REPO?: string;
  ALLOWED_EXTRA_ORIGINS?: string;
  ALLOW_LOCALHOST_ORIGINS?: string;
}

const API_SECURITY_HEADERS: ReadonlyArray<readonly [string, string]> = [
  ['Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'"],
  ['X-Content-Type-Options', 'nosniff'],
  ['Cache-Control', 'no-store'],
  ['Strict-Transport-Security', 'max-age=31536000; includeSubDomains'],
  ['Referrer-Policy', 'strict-origin-when-cross-origin'],
  ['X-Frame-Options', 'DENY'],
];

function mergeApiSecurityHeaders(extraHeaders?: Record<string, string>): Headers {
  const headers = new Headers(extraHeaders);
  for (const [name, value] of API_SECURITY_HEADERS) {
    headers.set(name, value);
  }
  return headers;
}

function apiJsonResponse(
  body: unknown,
  status: number,
  extraHeaders?: Record<string, string>
): Response {
  return Response.json(body, {
    status,
    headers: mergeApiSecurityHeaders(extraHeaders),
  });
}

function extractClientIp(request: Request): string {
  const raw = (
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0] ||
    ''
  )
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, 64);
  return raw.length > 0 ? raw : 'unknown';
}

async function readBoundedUtf8Body(
  request: Request,
  maxBytes: number
): Promise<
  { ok: true; text: string } | { ok: false; tooLarge: true } | { ok: false; readError: true }
> {
  const rawContentLength = request.headers.get('Content-Length');
  if (rawContentLength !== null) {
    const parsedLength = Number(rawContentLength);
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      return { ok: false, tooLarge: true };
    }
  }

  if (!request.body) {
    try {
      const text = await request.text();
      const bytes = new TextEncoder().encode(text).byteLength;
      if (bytes > maxBytes) {
        return { ok: false, tooLarge: true };
      }
      return { ok: true, text };
    } catch {
      return { ok: false, readError: true };
    }
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false, tooLarge: true };
      }
      chunks.push(value);
    }
  } catch {
    await reader.cancel().catch(() => {});
    return { ok: false, readError: true };
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return { ok: true, text: new TextDecoder().decode(merged) };
}

export async function handleFeedbackRequest(
  request: Request,
  env: Pick<
    WorkerEnv,
    | 'FEEDBACK_RATE_LIMITER'
    | 'CAPYBOOP_FEEDBACK_TOKEN'
    | 'CAPYBOOP_FEEDBACK_REPO'
    | 'ALLOWED_EXTRA_ORIGINS'
    | 'ALLOW_LOCALHOST_ORIGINS'
  >,
  fetchImpl: typeof fetch = fetch
): Promise<Response> {
  const origin = request.headers.get('Origin');
  const allowLocalhost = env.ALLOW_LOCALHOST_ORIGINS === 'true';
  const originAllowed = isAllowedFeedbackOrigin(origin, env.ALLOWED_EXTRA_ORIGINS, allowLocalhost);
  const corsHeaders = buildFeedbackCorsHeaders(origin, env.ALLOWED_EXTRA_ORIGINS, allowLocalhost);

  if (!originAllowed) {
    console.error(
      JSON.stringify({
        event: 'feedback_origin_rejected',
        origin: origin ? origin.slice(0, 200) : null,
      })
    );
    return apiJsonResponse({ ok: false, error: 'Forbidden origin' }, 403, corsHeaders);
  }

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: mergeApiSecurityHeaders(corsHeaders),
    });
  }

  if (request.method !== 'POST') {
    return apiJsonResponse({ ok: false, error: 'Method not allowed' }, 405, {
      ...corsHeaders,
      Allow: 'POST, OPTIONS',
    });
  }

  if (env.FEEDBACK_RATE_LIMITER) {
    const clientIp = extractClientIp(request);
    try {
      const rl = await env.FEEDBACK_RATE_LIMITER.limit({ key: `feedback:${clientIp}` });
      if (!rl.success) {
        return apiJsonResponse(
          { ok: false, code: 'rate_limited', error: 'Too many requests' },
          429,
          {
            ...corsHeaders,
            'Retry-After': '60',
          }
        );
      }
    } catch (rlErr) {
      console.error(
        JSON.stringify({
          event: 'feedback_rate_limiter_error',
          message: rlErr instanceof Error ? rlErr.name : 'unknown',
        })
      );
    }
  }

  const contentType = request.headers.get('Content-Type') || '';
  const primaryContentType = contentType.split(';', 1)[0].trim().toLowerCase();
  if (primaryContentType !== 'application/json') {
    return apiJsonResponse(
      { ok: false, error: 'Content-Type must be application/json.' },
      415,
      corsHeaders
    );
  }

  const bodyRead = await readBoundedUtf8Body(request, MAX_FEEDBACK_BODY_BYTES);
  if (!bodyRead.ok) {
    if ('readError' in bodyRead && bodyRead.readError) {
      return apiJsonResponse(
        { ok: false, error: 'Could not read request body.' },
        400,
        corsHeaders
      );
    }
    return apiJsonResponse(
      {
        ok: false,
        error: `Feedback payload exceeds the ${MAX_FEEDBACK_BODY_BYTES}-byte limit.`,
      },
      413,
      corsHeaders
    );
  }

  const validation = validateFeedbackPayload(bodyRead.text);
  if (!validation.ok) {
    if (validation.honeypot) {
      return apiJsonResponse({ ok: true, accepted: true }, 202, corsHeaders);
    }
    return apiJsonResponse(
      { ok: false, error: validation.error },
      validation.status ?? 400,
      corsHeaders
    );
  }

  const repo = resolveFeedbackRepo(env.CAPYBOOP_FEEDBACK_REPO);
  const fallbackUrl = buildFallbackIssueUrl(validation.payload, repo);
  const token = env.CAPYBOOP_FEEDBACK_TOKEN?.trim();
  if (!token) {
    return apiJsonResponse(
      {
        ok: false,
        code: 'feedback_unconfigured',
        error:
          'In-app feedback relay is not configured yet. You can submit directly on GitHub.',
        fallbackUrl,
      },
      503,
      corsHeaders
    );
  }

  const issuePayload = buildGitHubIssuePayload(validation.payload);
  try {
    const ghRes = await fetchImpl(`https://api.github.com/repos/${repo}/issues`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'CapyGame-Feedback-Relay',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(issuePayload),
      signal:
        typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
          ? AbortSignal.timeout(10_000)
          : undefined,
    });

    if (!ghRes.ok) {
      await ghRes.body?.cancel().catch(() => {});
      console.error(
        JSON.stringify({
          event: 'feedback_github_error',
          status: ghRes.status,
        })
      );
      return apiJsonResponse(
        {
          ok: false,
          code: 'upstream_error',
          error: 'Could not reach GitHub right now. Please try again or use the GitHub link.',
          fallbackUrl,
        },
        502,
        corsHeaders
      );
    }

    let created: { number?: number; html_url?: string } | null = null;
    try {
      created = (await ghRes.json()) as { number?: number; html_url?: string } | null;
    } catch {
      created = null;
    }
    const issueNumber = typeof created?.number === 'number' ? created.number : undefined;
    let issueUrl = `https://github.com/${repo}/issues`;
    if (typeof created?.html_url === 'string') {
      try {
        const parsedIssueUrl = new URL(created.html_url.trim());
        const expectedIssuesPath = `/${repo.toLowerCase()}/issues`;
        const lowerPath = parsedIssueUrl.pathname.toLowerCase();
        const validPath =
          (lowerPath === expectedIssuesPath || lowerPath.startsWith(`${expectedIssuesPath}/`)) &&
          !lowerPath.includes('..');
        if (
          parsedIssueUrl.protocol.toLowerCase() === 'https:' &&
          parsedIssueUrl.hostname.toLowerCase() === 'github.com' &&
          parsedIssueUrl.port === '' &&
          parsedIssueUrl.username === '' &&
          parsedIssueUrl.password === '' &&
          validPath
        ) {
          issueUrl = parsedIssueUrl.toString();
        }
      } catch {
        // Fall back to canonical repo issues URL
      }
    }

    return apiJsonResponse(
      {
        ok: true,
        issueNumber,
        issueUrl,
      },
      201,
      corsHeaders
    );
  } catch (ghErr) {
    console.error(
      JSON.stringify({
        event: 'feedback_github_error',
        status: 'network_exception',
        message: ghErr instanceof Error ? ghErr.name : 'unknown',
      })
    );
    return apiJsonResponse(
      {
        ok: false,
        code: 'upstream_error',
        error: 'Could not reach GitHub right now. Please try again or use the GitHub link.',
        fallbackUrl,
      },
      502,
      corsHeaders
    );
  }
}

async function handleAnalyticsRequest(request: Request, env: WorkerEnv): Promise<Response> {
  const origin = request.headers.get('Origin');
  const originAllowed = isAllowedAnalyticsOrigin(origin, {
    allowedExtraOrigins: env.ALLOWED_EXTRA_ORIGINS,
    allowLocalhostOrigins: env.ALLOW_LOCALHOST_ORIGINS === 'true',
  });
  const corsHeaders = buildAnalyticsCorsHeaders(origin, originAllowed);

  if (!originAllowed) {
    return apiJsonResponse({ ok: false, error: 'Forbidden origin' }, 403, corsHeaders);
  }

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: mergeApiSecurityHeaders(corsHeaders),
    });
  }

  if (request.method !== 'POST') {
    return apiJsonResponse({ ok: false, error: 'Method not allowed' }, 405, {
      ...corsHeaders,
      Allow: 'POST, OPTIONS',
    });
  }

  if (env.ANALYTICS_RATE_LIMITER) {
    const clientIp = extractClientIp(request);
    try {
      const rl = await env.ANALYTICS_RATE_LIMITER.limit({ key: `analytics:${clientIp}` });
      if (!rl.success) {
        return apiJsonResponse({ ok: false, error: 'Too many requests' }, 429, {
          ...corsHeaders,
          'Retry-After': '60',
        });
      }
    } catch (rlErr) {
      console.error(
        JSON.stringify({
          event: 'analytics_rate_limiter_error',
          message: rlErr instanceof Error ? rlErr.name : 'unknown',
        })
      );
    }
  }

  const contentType = (request.headers.get('Content-Type') || '').toLowerCase();
  if (!contentType.includes('application/json') && !contentType.includes('text/plain')) {
    return apiJsonResponse(
      { ok: false, error: 'Expected application/json or text/plain content type.' },
      415,
      corsHeaders
    );
  }

  const bodyResult = await readBoundedUtf8Body(request, MAX_ANALYTICS_BODY_BYTES);
  if (!bodyResult.ok) {
    if ('tooLarge' in bodyResult) {
      return apiJsonResponse(
        {
          ok: false,
          error: `Analytics payload exceeds the ${MAX_ANALYTICS_BODY_BYTES}-byte limit.`,
        },
        413,
        corsHeaders
      );
    }
    return apiJsonResponse({ ok: false, error: 'Could not read request body.' }, 400, corsHeaders);
  }

  const validation = validateAnalyticsBatchPayload(bodyResult.text);
  if (!validation.ok) {
    return apiJsonResponse({ ok: false, error: validation.error }, validation.status, corsHeaders);
  }

  if (env.GAME_ANALYTICS) {
    const cfCountry = (request as Request & { cf?: { country?: string } }).cf?.country;
    const points = buildAnalyticsDataPoints(validation.payload, cfCountry);
    for (const point of points) {
      env.GAME_ANALYTICS.writeDataPoint(point);
    }
  }

  return new Response(null, {
    status: 204,
    headers: mergeApiSecurityHeaders(corsHeaders),
  });
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/feedback') {
      return handleFeedbackRequest(request, env);
    }
    if (url.pathname === '/api/analytics') {
      return handleAnalyticsRequest(request, env);
    }
    if (url.pathname.startsWith('/api/')) {
      return apiJsonResponse({ ok: false, error: 'Not found' }, 404);
    }
    return env.ASSETS.fetch(request);
  },
};
