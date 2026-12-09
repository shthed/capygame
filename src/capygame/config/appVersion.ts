declare const __CAPYGAME_VERSION__: string | undefined;
declare const __CAPYGAME_BUILD_CODE__: string | undefined;
declare const __CAPYGAME_BUILD_SHA__: string | undefined;
declare const __CAPYGAME_BUILD_TIME__: string | undefined;

export const CAPYGAME_VERSION: string =
  typeof __CAPYGAME_VERSION__ !== 'undefined' && __CAPYGAME_VERSION__.trim().length > 0
    ? __CAPYGAME_VERSION__.trim()
    : '1.109.11';

/** Android/TWA build number (twa-manifest.json appVersionCode); empty outside Vite builds. */
export const CAPYGAME_BUILD_CODE: string =
  typeof __CAPYGAME_BUILD_CODE__ !== 'undefined' ? __CAPYGAME_BUILD_CODE__.trim() : '';

/** Full 40-char commit SHA the bundle was built from; empty when unknown. */
export const CAPYGAME_BUILD_SHA: string =
  typeof __CAPYGAME_BUILD_SHA__ !== 'undefined' ? __CAPYGAME_BUILD_SHA__.trim() : '';

/** ISO timestamp of the production build; empty for dev server and tests. */
export const CAPYGAME_BUILD_TIME: string =
  typeof __CAPYGAME_BUILD_TIME__ !== 'undefined' ? __CAPYGAME_BUILD_TIME__.trim() : '';

export function formatAppVersionLabel(version: string = CAPYGAME_VERSION): string {
  const clean = version.trim().replace(/^v/i, '');
  return `v${clean || '1.109.11'}`;
}

export const CAPYGAME_PUBLIC_REPO_URL = 'https://github.com/capyboop/capygame' as const;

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

const GITHUB_PAGES_HOST_RE = /^([a-z0-9](?:[a-z0-9-]*[a-z0-9])?)\.github\.io$/i;
const RESERVED_PREVIEW_SEGMENTS_RE = /^(?:pull|alpha|pr|beta)$/i;
const GITHUB_REPO_SLUG_RE = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/;

/**
 * Resolves the GitHub repository URL corresponding to the current hosting origin and pathname:
 * - On GitHub Pages (`https://<owner>.github.io/<repo>/...`), derives `https://github.com/<owner>/<repo>`
 *   so PR preview badges link directly to the active repository without hardcoding fork owners.
 * - On custom domains (`capyboop.com`) or localhost, returns the canonical public repository URL.
 */
export function resolveCapyGameRepoUrl(
  pathname: string = typeof window !== 'undefined' ? (window.location?.pathname ?? '/') : '/',
  origin: string = typeof window !== 'undefined' ? (window.location?.origin ?? '') : ''
): string {
  try {
    const parsedOrigin = origin ? new URL(origin) : null;
    const hostname = parsedOrigin?.hostname.toLowerCase() ?? '';
    const ghPagesMatch = GITHUB_PAGES_HOST_RE.exec(hostname);
    if (ghPagesMatch) {
      const owner = ghPagesMatch[1];
      const segments = (pathname || '/').split('/').filter(Boolean);
      const firstSeg = segments[0];
      const repo =
        firstSeg && !RESERVED_PREVIEW_SEGMENTS_RE.test(firstSeg) ? firstSeg : 'capygame';
      return `https://github.com/${owner}/${repo}`;
    }
  } catch {
    // Fall back to canonical public repository URL
  }
  return CAPYGAME_PUBLIC_REPO_URL;
}

/**
 * Resolves the clickable GitHub URL for a release channel badge (`PR #N`, `BETA`, `PREVIEW`),
 * or `null` when no channel badge is active.
 */
export function resolveCapyGameChannelUrl(
  channelInfo: CapyGameReleaseChannelInfo = resolveCapyGameReleaseChannel(),
  pathname: string = typeof window !== 'undefined' ? (window.location?.pathname ?? '/') : '/',
  origin: string = typeof window !== 'undefined' ? (window.location?.origin ?? '') : ''
): string | null {
  if (!channelInfo.badgeLabel) return null;
  const repoUrl = resolveCapyGameRepoUrl(pathname, origin);
  if (channelInfo.channel === 'preview') {
    if (channelInfo.prNumber !== null) {
      return `${repoUrl}/pull/${channelInfo.prNumber}`;
    }
    return `${repoUrl}/pulls`;
  }
  if (channelInfo.channel === 'beta') {
    return `${repoUrl}/tree/beta`;
  }
  return repoUrl;
}

/**
 * Resolves the clickable GitHub blob URL for a repository documentation file (`README.md`, `CHANGELOG.md`, etc.).
 */
export function resolveCapyGameDocGitHubUrl(
  repoRelPath: string,
  channelInfo: CapyGameReleaseChannelInfo = resolveCapyGameReleaseChannel(),
  pathname: string = typeof window !== 'undefined' ? (window.location?.pathname ?? '/') : '/',
  origin: string = typeof window !== 'undefined' ? (window.location?.origin ?? '') : ''
): string {
  const repoUrl = resolveCapyGameRepoUrl(pathname, origin);
  const cleanRel = repoRelPath.replace(/^\.?\//, '');
  const branch = channelInfo.channel === 'beta' ? 'beta' : 'main';
  return `${repoUrl}/blob/${branch}/${cleanRel}`;
}

export interface CapyGameGitHubRepoRef {
  owner: string;
  repo: string;
}

/**
 * Resolves the active GitHub `{ owner, repo }` for a deployed PR preview without hardcoding
 * any private owner handle:
 * - Honors optional `?pr_repo=owner/repo` query override (handy for local dev testing)
 * - Derives `{ owner, repo }` dynamically from `<owner>.github.io/<repo>/...` GitHub Pages hosts
 */
export function resolveCapyGameGitHubRepo(
  pathname: string = typeof window !== 'undefined' ? (window.location?.pathname ?? '/') : '/',
  origin: string = typeof window !== 'undefined' ? (window.location?.origin ?? '') : '',
  search: string = typeof window !== 'undefined' ? (window.location?.search ?? '') : ''
): CapyGameGitHubRepoRef | null {
  if (search) {
    try {
      const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
      const override = (params.get('pr_repo') || '').trim();
      const match = GITHUB_REPO_SLUG_RE.exec(override);
      if (match) {
        return { owner: match[1], repo: match[2] };
      }
    } catch {
      // Ignore malformed query string
    }
  }

  let hostname = '';
  try {
    hostname = origin ? new URL(origin).hostname.toLowerCase() : '';
  } catch {
    hostname = '';
  }

  const hostMatch = GITHUB_PAGES_HOST_RE.exec(hostname);
  if (hostMatch) {
    const owner = hostMatch[1];
    const segments = (pathname || '/')
      .split('/')
      .map((s) => s.trim())
      .filter(Boolean);
    const firstSeg = segments[0];
    if (
      firstSeg &&
      !/^(?:pull|alpha|PR|beta)$/i.test(firstSeg) &&
      /^[A-Za-z0-9_.-]+$/.test(firstSeg)
    ) {
      return { owner, repo: firstSeg };
    }
    return { owner, repo: 'capygame' };
  }

  return null;
}

/**
 * Resolves a clickable GitHub pull request URL for a numeric PR preview build.
 */
export function resolveCapyGamePrUrl(
  prNumber: number | null,
  repoRef: CapyGameGitHubRepoRef | null = resolveCapyGameGitHubRepo()
): string | null {
  if (!Number.isInteger(prNumber) || (prNumber as number) <= 0 || !repoRef) {
    return null;
  }
  return `https://github.com/${repoRef.owner}/${repoRef.repo}/pull/${prNumber}`;
}
