import {
  CAPYGAME_BUILD_CODE,
  CAPYGAME_BUILD_SHA,
  CAPYGAME_BUILD_TIME,
  CAPYGAME_VERSION,
  formatAppVersionLabel,
  resolveCapyGameReleaseChannel,
} from './appVersion';

/**
 * Environment inputs for the telemetry System Summary block. Every field is optional so callers
 * (and unit tests) can inject values; missing fields fall back to the live browser globals.
 */
export interface SystemSummaryInput {
  version?: string;
  buildCode?: string;
  buildSha?: string;
  buildTime?: string;
  url?: string;
  pathname?: string;
  origin?: string;
  search?: string;
  userAgent?: string;
  platform?: string;
  language?: string;
  cores?: number | null;
  deviceMemoryGb?: number | null;
  viewportWidth?: number;
  viewportHeight?: number;
  devicePixelRatio?: number;
  standalone?: boolean | null;
  nowIso?: string;
  uptimeSec?: number;
  /** Extra caller-specific `Key: Value` lines (GPU, scene, governor) appended after the platform lines. */
  extraLines?: readonly string[];
}

function readBrowserInput(): SystemSummaryInput {
  const out: SystemSummaryInput = {};
  if (typeof window !== 'undefined' && window.location) {
    out.url = window.location.href;
    out.pathname = window.location.pathname;
    out.origin = window.location.origin;
    out.search = window.location.search;
    out.viewportWidth = window.innerWidth;
    out.viewportHeight = window.innerHeight;
    out.devicePixelRatio = window.devicePixelRatio;
    try {
      out.standalone =
        typeof window.matchMedia === 'function'
          ? window.matchMedia('(display-mode: standalone)').matches
          : null;
    } catch {
      out.standalone = null;
    }
  }
  if (typeof navigator !== 'undefined') {
    out.userAgent = navigator.userAgent;
    const uaData = (navigator as unknown as { userAgentData?: { platform?: string } }).userAgentData;
    out.platform = uaData?.platform || navigator.platform || '';
    out.language = navigator.language;
    out.cores = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : null;
    const dm = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
    out.deviceMemoryGb = typeof dm === 'number' && dm > 0 ? dm : null;
  }
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    out.uptimeSec = Math.floor(performance.now() / 1000);
  }
  return out;
}

/**
 * Formats the `SYSTEM SUMMARY` lines shared by every Capygame telemetry report so pasted reports
 * always identify the exact build (version, Android build code, commit), URL/channel, and device.
 */
export function formatSystemSummaryLines(input: SystemSummaryInput = {}): string[] {
  const env = { ...readBrowserInput(), ...input };
  const version = env.version ?? CAPYGAME_VERSION;
  const buildCode = env.buildCode ?? CAPYGAME_BUILD_CODE;
  const buildSha = env.buildSha ?? CAPYGAME_BUILD_SHA;
  const buildTime = env.buildTime ?? CAPYGAME_BUILD_TIME;
  const channel = resolveCapyGameReleaseChannel(
    env.pathname ?? '/',
    env.origin ?? '',
    env.search ?? ''
  );

  const lines: string[] = [];
  const buildParts = [formatAppVersionLabel(version)];
  buildParts.push(`Build ${buildCode || 'n/a'}`);
  buildParts.push(`Commit ${buildSha ? buildSha.slice(0, 12) : 'unknown'}`);
  lines.push(`Build: ${buildParts.join(' | ')}${buildTime ? ` | Built ${buildTime}` : ''}`);
  lines.push(`Channel: ${channel.branchLabel}${env.standalone ? ' (Installed PWA)' : ''}`);
  lines.push(`URL: ${env.url || 'n/a'}`);
  lines.push(
    `Generated: ${env.nowIso ?? new Date().toISOString()}${
      typeof env.uptimeSec === 'number' ? ` | Uptime ${env.uptimeSec}s` : ''
    }`
  );
  lines.push(`User Agent: ${env.userAgent || 'n/a'}`);
  const deviceParts: string[] = [];
  if (env.platform) deviceParts.push(env.platform);
  deviceParts.push(`${env.cores ?? 'n/a'} cores`);
  deviceParts.push(env.deviceMemoryGb ? `~${env.deviceMemoryGb} GB RAM` : 'RAM n/a');
  if (env.language) deviceParts.push(env.language);
  lines.push(`Device: ${deviceParts.join(' | ')}`);
  if (typeof env.viewportWidth === 'number' && typeof env.viewportHeight === 'number') {
    lines.push(
      `Viewport: ${env.viewportWidth}x${env.viewportHeight} @ DPR ${env.devicePixelRatio ?? 1}`
    );
  }
  if (env.extraLines) {
    for (const extra of env.extraLines) lines.push(extra);
  }
  return lines;
}
