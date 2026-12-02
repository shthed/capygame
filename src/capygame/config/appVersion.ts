declare const __CAPYGAME_VERSION__: string | undefined;

export const CAPYGAME_VERSION: string =
  typeof __CAPYGAME_VERSION__ !== 'undefined' && __CAPYGAME_VERSION__.trim().length > 0
    ? __CAPYGAME_VERSION__.trim()
    : '1.41.0';

export function formatAppVersionLabel(version: string = CAPYGAME_VERSION): string {
  const clean = version.trim().replace(/^v/i, '');
  return `v${clean || '1.41.0'}`;
}

export type CapyGameReleaseChannel = 'stable' | 'beta' | 'preview' | 'dev';

export interface CapyGameReleaseChannelInfo {
  channel: CapyGameReleaseChannel;
  isBetaOrPreview: boolean;
  badgeLabel: string | null;
  prNumber: number | null;
  branchLabel: string;
}

const PREVIEW_PATH_RE = /\/(?:pull|alpha|PR)\/([^/]+)(?:\/|$)/i;
const BETA_PATH_RE = /\/beta(?:\/|$)/i;

/**
 * Returns true when the given pathname is hosted under a GitHub Pages beta branch (`/beta/`)
 * or PR/branch preview subpath (`/pull/<id>/`, `/alpha/<id>/`, `/PR/<id>/`).
 */
export function isPreviewOrBetaPathname(
  pathname: string = typeof window !== 'undefined' ? (window.location?.pathname ?? '/') : '/'
): boolean {
  const p = pathname || '/';
  return PREVIEW_PATH_RE.test(p) || BETA_PATH_RE.test(p);
}

/**
 * Resolves the active CapyGame deployment channel from URL pathname, origin, and optional query override:
 * - `/pull/<num>/` (or `/alpha/<num>/`, `/PR/<num>/`) -> `channel: 'preview'`, `badgeLabel: 'PR #<num>'`
 * - `/beta/` -> `channel: 'beta'`, `badgeLabel: 'BETA'`
 * - `localhost` / `127.0.0.1` -> `channel: 'dev'`
 * - Production root `/` or `/capygame/` -> `channel: 'stable'`
 */
export function resolveCapyGameReleaseChannel(
  pathname: string = typeof window !== 'undefined' ? (window.location?.pathname ?? '/') : '/',
  origin: string = typeof window !== 'undefined' ? (window.location?.origin ?? '') : '',
  search: string = typeof window !== 'undefined' ? (window.location?.search ?? '') : ''
): CapyGameReleaseChannelInfo {
  if (search) {
    try {
      const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
      const forced = (params.get('capy_channel') || '').trim().toLowerCase();
      const forcedPrRaw = params.get('pr');
      const forcedPr =
        forcedPrRaw && /^\d+$/.test(forcedPrRaw.trim()) ? Number(forcedPrRaw.trim()) : null;
      if (forced === 'beta') {
        return {
          channel: 'beta',
          isBetaOrPreview: true,
          badgeLabel: 'BETA',
          prNumber: null,
          branchLabel: 'Beta Branch',
        };
      }
      if (forced === 'preview' || forced === 'alpha' || forced === 'pr') {
        return {
          channel: 'preview',
          isBetaOrPreview: true,
          badgeLabel: forcedPr ? `PR #${forcedPr}` : 'PREVIEW',
          prNumber: forcedPr,
          branchLabel: forcedPr ? `PR #${forcedPr} Preview` : 'Preview Branch',
        };
      }
      if (forced === 'stable') {
        return {
          channel: 'stable',
          isBetaOrPreview: false,
          badgeLabel: null,
          prNumber: null,
          branchLabel: 'Stable',
        };
      }
    } catch {
      // Ignore malformed query string
    }
  }

  const safePath = pathname || '/';
  const previewMatch = PREVIEW_PATH_RE.exec(safePath);
  if (previewMatch) {
    const rawId = previewMatch[1].trim();
    const prNumber = /^\d+$/.test(rawId) ? Number(rawId) : null;
    return {
      channel: 'preview',
      isBetaOrPreview: true,
      badgeLabel: prNumber ? `PR #${prNumber}` : 'PREVIEW',
      prNumber,
      branchLabel: prNumber ? `PR #${prNumber} Preview` : `Preview (${rawId})`,
    };
  }

  if (BETA_PATH_RE.test(safePath)) {
    return {
      channel: 'beta',
      isBetaOrPreview: true,
      badgeLabel: 'BETA',
      prNumber: null,
      branchLabel: 'Beta Branch',
    };
  }

  let hostname = '';
  try {
    hostname = origin ? new URL(origin).hostname.toLowerCase() : '';
  } catch {
    hostname = '';
  }
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]') {
    return {
      channel: 'dev',
      isBetaOrPreview: false,
      badgeLabel: null,
      prNumber: null,
      branchLabel: 'Local Dev',
    };
  }

  return {
    channel: 'stable',
    isBetaOrPreview: false,
    badgeLabel: null,
    prNumber: null,
    branchLabel: 'Stable',
  };
}

export const MERGED_PREVIEW_QUERY_PARAM = 'merged_preview';

const PREVIEW_PREFIX_RE = /^(.*)\/(pull|alpha|PR)\/([^/]+)(?:\/.*)?$/i;

/**
 * Given a PR/branch preview URL (e.g. `https://example.github.io/capygame/pull/28/#factory,17,50`),
 * resolves the corresponding main release URL while preserving `#hash` routes and optionally attaching
 * `?merged_preview=<id>` so main can show a friendly redirect notice. Returns `null` if not on a preview URL.
 */
export function resolveMainReleaseUrlFromPreview(
  href: string = typeof window !== 'undefined' ? (window.location?.href ?? '') : '',
  includeNoticeParam: boolean = true
): string | null {
  if (!href) return null;
  try {
    const url = new URL(href);
    const match = PREVIEW_PREFIX_RE.exec(url.pathname || '');
    if (!match) return null;
    const prefix = match[1] || '';
    const rawId = match[3] ? match[3].trim() : '';
    url.pathname = `${prefix}/`;
    url.searchParams.delete('_cb');
    url.searchParams.delete('simulate_error');
    url.searchParams.delete('simulate_webgl_error');
    if (includeNoticeParam && rawId) {
      url.searchParams.set(MERGED_PREVIEW_QUERY_PARAM, rawId);
    } else {
      url.searchParams.delete(MERGED_PREVIEW_QUERY_PARAM);
    }
    return url.toString();
  } catch {
    return null;
  }
}

let pendingMergedPreviewNotice: string | null = null;

export function formatMergedPreviewNotice(rawId: string): string {
  const clean = rawId.trim();
  if (/^\d+$/.test(clean)) {
    return `PR #${clean} preview ended (merged or closed) — redirected to Main release.`;
  }
  if (clean) {
    return `Preview (${clean}) ended — redirected to Main release.`;
  }
  return 'Preview ended — redirected to Main release.';
}

export function setPendingMergedPreviewNotice(rawId: string): void {
  pendingMergedPreviewNotice = formatMergedPreviewNotice(rawId);
}

export function consumePendingMergedPreviewNotice(): string | null {
  const next = pendingMergedPreviewNotice;
  pendingMergedPreviewNotice = null;
  return next;
}


