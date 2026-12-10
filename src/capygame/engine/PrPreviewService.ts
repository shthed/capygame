import {
  resolveCapyGameGitHubRepo,
  resolveCapyGamePrUrl,
  type CapyGameGitHubRepoRef,
  type CapyGameReleaseChannelInfo,
} from '../config/appVersion';

export type CapyGamePrPreviewSource = 'build-snapshot' | 'github-api' | 'fallback';

export interface CapyGamePrPreviewPayload {
  number: number | null;
  title: string;
  body: string;
  htmlUrl: string | null;
  repoFullName: string | null;
  headBranch: string | null;
  baseBranch: string | null;
  headSha: string | null;
  draft: boolean;
  updatedAt: string | null;
  previewUrl: string | null;
  source: CapyGamePrPreviewSource;
}

export interface ParsedPrListItem {
  id: string;
  text: string;
  checked?: boolean;
  subItems: ParsedPrListItem[];
}

export type ParsedPrMarkdownBlock =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; ordered: boolean; items: ParsedPrListItem[] }
  | { kind: 'code'; language: string; code: string }
  | { kind: 'quote'; text: string }
  | { kind: 'details'; summary: string; blocks: ParsedPrMarkdownBlock[] };

export interface ParsedPrSection {
  id: string;
  heading: string;
  level: number;
  rawMarkdown: string;
  blocks: ParsedPrMarkdownBlock[];
}

export interface ParsedPrPreviewDocument {
  humanTestingSection: ParsedPrSection | null;
  summarySection: ParsedPrSection | null;
  otherSections: ParsedPrSection[];
  livePreviewUrl: string | null;
}

export type ParsedPrInlineToken =
  | { kind: 'text'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'bold'; text: string }
  | { kind: 'italic'; text: string }
  | { kind: 'link'; label: string; href: string };

const SAFE_HTTP_URL_RE = /^https?:\/\/[^\s<>"]+$/i;
const GITHUB_REPO_SLUG_RE = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/;

const HUMAN_TESTING_HEADING_RE =
  /^(?:human\s+testing|testing\s+instructions|manual\s+testing|how\s+to\s+test|test\s+plan|testing)\b/i;
const SUMMARY_HEADING_RE = /^(?:summary|overview|what\s+changed|description)\b/i;
const LIVE_PREVIEW_LINE_RE =
  /^\*{0,2}live\s+preview:?\*{0,2}\s*(?:\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/\S+))\s*$/i;

function slugifyHeading(heading: string, index: number): string {
  const clean = heading
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean ? `${clean}-${index}` : `section-${index}`;
}

export function sanitizeExternalPrUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!SAFE_HTTP_URL_RE.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Safely tokenizes inline Markdown (`code`, [label](https://...), **bold**, *italic*)
 * into plain React-renderable tokens without ever emitting raw HTML.
 */
export function parsePrInlineMarkdown(input: string): ParsedPrInlineToken[] {
  const text = String(input || '');
  if (!text) return [];
  const tokens: ParsedPrInlineToken[] = [];
  const pattern =
    /(`[^`\n]+`)|(\[([^\]]+)\]\(([^)\s]+)\))|(\*\*([^*\n]+)\*\*)|(\*([^*\n]+)\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ kind: 'text', text: text.slice(lastIndex, match.index) });
    }
    if (match[1]) {
      tokens.push({ kind: 'code', text: match[1].slice(1, -1) });
    } else if (match[2]) {
      const label = match[3] || '';
      const safeHref = sanitizeExternalPrUrl(match[4]);
      if (safeHref) {
        tokens.push({ kind: 'link', label: label.replace(/^`|`$/g, ''), href: safeHref });
      } else {
        tokens.push({ kind: 'text', text: label });
      }
    } else if (match[5]) {
      tokens.push({ kind: 'bold', text: match[6] || '' });
    } else if (match[7]) {
      tokens.push({ kind: 'italic', text: match[8] || '' });
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push({ kind: 'text', text: text.slice(lastIndex) });
  }
  return tokens;
}

function parseListLine(line: string): {
  indent: number;
  ordered: boolean;
  checked?: boolean;
  text: string;
} | null {
  const orderedMatch = /^(\s*)(\d+)\.\s+(.*)$/.exec(line);
  if (orderedMatch) {
    return {
      indent: orderedMatch[1].replace(/\t/g, '  ').length,
      ordered: true,
      text: orderedMatch[3].trim(),
    };
  }
  const unorderedMatch = /^(\s*)[-*+]\s+(.*)$/.exec(line);
  if (unorderedMatch) {
    let body = unorderedMatch[2].trim();
    let checked: boolean | undefined;
    const taskMatch = /^\[([ xX])\]\s+(.*)$/.exec(body);
    if (taskMatch) {
      checked = taskMatch[1].toLowerCase() === 'x';
      body = taskMatch[2].trim();
    }
    return {
      indent: unorderedMatch[1].replace(/\t/g, '  ').length,
      ordered: false,
      checked,
      text: body,
    };
  }
  return null;
}

const DETAILS_OPEN_RE = /^<details(?:\s+[^>]*)?>(.*)$/i;
const SUMMARY_BLOCK_RE = /<summary(?:\s+[^>]*)?>([\s\S]*?)<\/summary>/i;

function stripInlineCode(text: string): string {
  return text.replace(/`[^`\n]*`/g, '');
}

function countTagMatches(line: string, pattern: RegExp): number {
  const matches = stripInlineCode(line).match(pattern);
  return matches ? matches.length : 0;
}

/**
 * Finds the start index of the first `</details>` tag outside inline backtick code spans,
 * returning -1 if none exists.
 */
function findClosingDetailsIndex(text: string): number {
  let inCode = false;
  const lower = text.toLowerCase();
  const needle = '</details>';
  for (let idx = 0; idx < text.length; idx++) {
    if (text[idx] === '`') {
      inCode = !inCode;
      continue;
    }
    if (!inCode && lower.startsWith(needle, idx)) {
      return idx;
    }
  }
  return -1;
}

function parseSectionBlocks(
  rawMarkdown: string,
  sectionId: string,
  depth: number = 0
): ParsedPrMarkdownBlock[] {
  const lines = rawMarkdown.replace(/\r\n?/g, '\n').split('\n');
  const blocks: ParsedPrMarkdownBlock[] = [];
  let i = 0;
  let itemSeq = 0;
  let detailsSeq = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Collapsible <details><summary>...</summary>...</details> disclosure block
    const detailsOpenMatch = DETAILS_OPEN_RE.exec(trimmed);
    if (detailsOpenMatch) {
      if (depth >= 4) {
        i++;
        continue;
      }
      detailsSeq++;
      const remainder = detailsOpenMatch[1] || '';
      const collectedLines: string[] = [];
      let nestedDepth = 1;
      let innerFence = false;

      if (remainder) {
        const closeIdx = findClosingDetailsIndex(remainder);
        if (
          closeIdx !== -1 &&
          countTagMatches(remainder.slice(0, closeIdx), /<details(?:\s+[^>]*)?>/gi) === 0
        ) {
          collectedLines.push(remainder.slice(0, closeIdx));
          nestedDepth = 0;
        } else {
          collectedLines.push(remainder);
          nestedDepth += countTagMatches(remainder, /<details(?:\s+[^>]*)?>/gi);
          nestedDepth -= countTagMatches(remainder, /<\/details>/gi);
        }
      }
      i++;

      while (i < lines.length && nestedDepth > 0) {
        const dLine = lines[i];
        const dTrim = dLine.trim();
        if (/^```/.test(dTrim)) {
          innerFence = !innerFence;
          collectedLines.push(dLine);
          i++;
          continue;
        }
        if (!innerFence) {
          const opens = countTagMatches(dLine, /<details(?:\s+[^>]*)?>/gi);
          const closes = countTagMatches(dLine, /<\/details>/gi);
          if (closes > 0 && nestedDepth + opens - closes <= 0) {
            const closeIdx = findClosingDetailsIndex(dLine);
            const beforeClose = closeIdx !== -1 ? dLine.slice(0, closeIdx) : '';
            if (beforeClose.trim()) {
              collectedLines.push(beforeClose);
            }
            nestedDepth = 0;
            i++;
            break;
          }
          nestedDepth += opens - closes;
        }
        collectedLines.push(dLine);
        i++;
      }

      const rawInner = collectedLines.join('\n').trim();
      let summary = 'Details';
      let contentMarkdown = rawInner;
      const summaryMatch = SUMMARY_BLOCK_RE.exec(rawInner);
      if (summaryMatch) {
        const cleanSummary = summaryMatch[1]
          .replace(/<[^>]+>/g, '')
          .replace(/\s+/g, ' ')
          .trim();
        if (cleanSummary) {
          summary = cleanSummary;
        }
        contentMarkdown = (
          rawInner.slice(0, summaryMatch.index) +
          rawInner.slice(summaryMatch.index + summaryMatch[0].length)
        ).trim();
      }
      const innerBlocks = contentMarkdown
        ? parseSectionBlocks(contentMarkdown, `${sectionId}-details-${detailsSeq}`, depth + 1)
        : [];
      if (innerBlocks.length > 0) {
        blocks.push({ kind: 'details', summary, blocks: innerBlocks });
      }
      continue;
    }

    // Stray closing </details> tag
    if (/^<\/details>\s*$/i.test(trimmed)) {
      i++;
      continue;
    }

    // Fenced code block
    const fenceMatch = /^```([^\s`]*)\s*$/.exec(trimmed);
    if (fenceMatch) {
      const language = fenceMatch[1] || '';
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push({ kind: 'code', language, code: codeLines.join('\n') });
      continue;
    }

    // Heading (# through ######)
    const headingMatch = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (headingMatch) {
      blocks.push({
        kind: 'heading',
        level: headingMatch[1].length,
        text: headingMatch[2].trim(),
      });
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push({ kind: 'quote', text: quoteLines.join(' ').trim() });
      continue;
    }

    // Ordered or unordered list (including indented sub-items)
    const firstList = parseListLine(rawLine);
    if (firstList) {
      const ordered = firstList.ordered;
      const baseIndent = firstList.indent;
      const items: ParsedPrListItem[] = [];
      let currentTopItem: ParsedPrListItem | null = null;

      while (i < lines.length) {
        const curRaw = lines[i];
        const curTrim = curRaw.trim();
        if (!curTrim) {
          // Allow single blank line between list items if next non-empty line continues the list
          let peek = i + 1;
          while (peek < lines.length && !lines[peek].trim()) peek++;
          const nextList = peek < lines.length ? parseListLine(lines[peek]) : null;
          if (
            nextList &&
            (nextList.indent > baseIndent || nextList.ordered === ordered)
          ) {
            i = peek;
            continue;
          }
          break;
        }

        const parsed = parseListLine(curRaw);
        if (parsed) {
          if (parsed.indent > baseIndent && currentTopItem) {
            itemSeq++;
            currentTopItem.subItems.push({
              id: `${sectionId}-item-${itemSeq}`,
              text: parsed.text,
              checked: parsed.checked,
              subItems: [],
            });
            i++;
            continue;
          }
          if (parsed.indent <= baseIndent && parsed.ordered === ordered) {
            itemSeq++;
            currentTopItem = {
              id: `${sectionId}-item-${itemSeq}`,
              text: parsed.text,
              checked: parsed.checked,
              subItems: [],
            };
            items.push(currentTopItem);
            i++;
            continue;
          }
          break;
        }

        // Indented continuation line belonging to the previous list item
        if (currentTopItem && /^\s{2,}\S/.test(curRaw)) {
          const target =
            currentTopItem.subItems.length > 0
              ? currentTopItem.subItems[currentTopItem.subItems.length - 1]
              : currentTopItem;
          target.text = `${target.text} ${curTrim}`.trim();
          i++;
          continue;
        }

        break;
      }

      if (items.length > 0) {
        blocks.push({ kind: 'list', ordered, items });
      }
      continue;
    }

    // Horizontal rule
    if (/^(?:---+|\*\*\*+|___+)$/.test(trimmed)) {
      i++;
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (i < lines.length) {
      const pLine = lines[i];
      const pTrim = pLine.trim();
      if (
        !pTrim ||
        /^```/.test(pTrim) ||
        /^#{1,6}\s+/.test(pTrim) ||
        pTrim.startsWith('>') ||
        DETAILS_OPEN_RE.test(pTrim) ||
        /^<\/details>\s*$/i.test(pTrim) ||
        /^(?:---+|\*\*\*+|___+)$/.test(pTrim) ||
        parseListLine(pLine) !== null
      ) {
        break;
      }
      paraLines.push(pTrim);
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push({ kind: 'paragraph', text: paraLines.join(' ') });
    } else {
      i++;
    }
  }

  return blocks;
}

/**
 * Parses a GitHub PR markdown body into structured sections, lifting `## Human Testing`
 * and `## Summary` to dedicated top-level slots for fast in-game testing reference.
 */
export function parsePrPreviewMarkdown(body: string): ParsedPrPreviewDocument {
  const cleaned = String(body || '')
    .replace(/\r\n?/g, '\n')
    .replace(/<!--[\s\S]*?-->/g, '');

  const lines = cleaned.split('\n');
  let livePreviewUrl: string | null = null;

  interface RawSection {
    heading: string;
    level: number;
    lines: string[];
  }

  const rawSections: RawSection[] = [];
  let current: RawSection | null = null;
  let inFence = false;
  let detailsDepth = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^```/.test(trimmed)) {
      inFence = !inFence;
    }

    if (!inFence && !current && detailsDepth === 0) {
      const previewMatch = LIVE_PREVIEW_LINE_RE.exec(trimmed);
      if (previewMatch) {
        livePreviewUrl = sanitizeExternalPrUrl(previewMatch[2] || previewMatch[3]);
        continue;
      }
    }

    if (!inFence && detailsDepth === 0) {
      const h2Match = /^(#{1,2})\s+(.*)$/.exec(trimmed);
      if (h2Match) {
        current = {
          heading: h2Match[2].trim(),
          level: h2Match[1].length,
          lines: [],
        };
        rawSections.push(current);
        continue;
      }
    }

    if (!inFence) {
      detailsDepth = Math.max(
        0,
        detailsDepth +
          countTagMatches(line, /<details(?:\s+[^>]*)?>/gi) -
          countTagMatches(line, /<\/details>/gi)
      );
    }

    if (!current) {
      if (!trimmed) continue;
      current = { heading: 'Summary', level: 2, lines: [line] };
      rawSections.push(current);
    } else {
      current.lines.push(line);
    }
  }

  let humanTestingSection: ParsedPrSection | null = null;
  let summarySection: ParsedPrSection | null = null;
  const otherSections: ParsedPrSection[] = [];

  rawSections.forEach((raw, idx) => {
    const rawMarkdown = raw.lines.join('\n').trim();
    if (!rawMarkdown) return;
    const id = slugifyHeading(raw.heading, idx);
    const section: ParsedPrSection = {
      id,
      heading: raw.heading,
      level: raw.level,
      rawMarkdown,
      blocks: parseSectionBlocks(rawMarkdown, id),
    };
    if (section.blocks.length === 0) return;

    if (!humanTestingSection && HUMAN_TESTING_HEADING_RE.test(raw.heading)) {
      humanTestingSection = section;
    } else if (!summarySection && SUMMARY_HEADING_RE.test(raw.heading)) {
      summarySection = section;
    } else {
      otherSections.push(section);
    }
  });

  return {
    humanTestingSection,
    summarySection,
    otherSections,
    livePreviewUrl,
  };
}

// In-memory session cache & per-PR testing checklist progress (zero localStorage usage)
const prPayloadCache = new Map<string, CapyGamePrPreviewPayload>();
const prCheckedStepsByNumber = new Map<number, Set<string>>();

function getPrCacheKey(channelInfo: CapyGameReleaseChannelInfo): string {
  return channelInfo.prNumber !== null
    ? `pr:${channelInfo.prNumber}`
    : `preview:${channelInfo.branchLabel}`;
}

export function getCachedPrPreviewPayload(
  channelInfo: CapyGameReleaseChannelInfo
): CapyGamePrPreviewPayload | null {
  if (channelInfo.channel !== 'preview') return null;
  return prPayloadCache.get(getPrCacheKey(channelInfo)) ?? null;
}

export function getCheckedPrTestingSteps(prNumber: number | null): ReadonlySet<string> {
  const key = prNumber ?? 0;
  return prCheckedStepsByNumber.get(key) ?? new Set<string>();
}

export function toggleCheckedPrTestingStep(
  prNumber: number | null,
  stepId: string
): ReadonlySet<string> {
  const key = prNumber ?? 0;
  const next = new Set(prCheckedStepsByNumber.get(key) ?? []);
  if (next.has(stepId)) {
    next.delete(stepId);
  } else {
    next.add(stepId);
  }
  prCheckedStepsByNumber.set(key, next);
  return next;
}

export function clearCheckedPrTestingSteps(prNumber: number | null): void {
  prCheckedStepsByNumber.delete(prNumber ?? 0);
}

export function resetPrPreviewCacheForTest(): void {
  prPayloadCache.clear();
  prCheckedStepsByNumber.clear();
}

function parseRepoFullName(slug: string | null | undefined): CapyGameGitHubRepoRef | null {
  if (!slug) return null;
  const match = GITHUB_REPO_SLUG_RE.exec(slug.trim());
  if (!match) return null;
  return { owner: match[1], repo: match[2] };
}

function normalizeSnapshotJson(
  raw: unknown,
  expectedPrNumber: number | null,
  fallbackRepo: CapyGameGitHubRepoRef | null
): CapyGamePrPreviewPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const num =
    typeof obj.number === 'number' && Number.isInteger(obj.number) && obj.number > 0
      ? obj.number
      : expectedPrNumber;
  if (expectedPrNumber !== null && num !== null && num !== expectedPrNumber) {
    return null;
  }
  const title = typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : '';
  const body = typeof obj.body === 'string' ? obj.body : '';
  if (!title && !body) return null;

  const repoFullName =
    typeof obj.repoFullName === 'string' && GITHUB_REPO_SLUG_RE.test(obj.repoFullName.trim())
      ? obj.repoFullName.trim()
      : fallbackRepo
        ? `${fallbackRepo.owner}/${fallbackRepo.repo}`
        : null;
  const repoRef = parseRepoFullName(repoFullName) ?? fallbackRepo;

  return {
    number: num,
    title: title || (num !== null ? `PR #${num}` : 'PR Preview'),
    body,
    htmlUrl:
      sanitizeExternalPrUrl(obj.htmlUrl) ?? resolveCapyGamePrUrl(num, repoRef),
    repoFullName,
    headBranch: typeof obj.headBranch === 'string' && obj.headBranch.trim() ? obj.headBranch.trim() : null,
    baseBranch: typeof obj.baseBranch === 'string' && obj.baseBranch.trim() ? obj.baseBranch.trim() : null,
    headSha: typeof obj.headSha === 'string' && obj.headSha.trim() ? obj.headSha.trim() : null,
    draft: Boolean(obj.draft),
    updatedAt: typeof obj.updatedAt === 'string' && obj.updatedAt.trim() ? obj.updatedAt.trim() : null,
    previewUrl: sanitizeExternalPrUrl(obj.previewUrl),
    source: 'build-snapshot',
  };
}

function normalizeGitHubApiPull(
  raw: unknown,
  repoRef: CapyGameGitHubRepoRef,
  fallbackPreviewUrl: string | null
): CapyGamePrPreviewPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const num =
    typeof obj.number === 'number' && Number.isInteger(obj.number) && obj.number > 0
      ? obj.number
      : null;
  if (num === null) return null;
  const head = (obj.head && typeof obj.head === 'object' ? obj.head : null) as Record<
    string,
    unknown
  > | null;
  const base = (obj.base && typeof obj.base === 'object' ? obj.base : null) as Record<
    string,
    unknown
  > | null;

  return {
    number: num,
    title:
      typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : `PR #${num}`,
    body: typeof obj.body === 'string' ? obj.body : '',
    htmlUrl:
      sanitizeExternalPrUrl(obj.html_url) ?? resolveCapyGamePrUrl(num, repoRef),
    repoFullName: `${repoRef.owner}/${repoRef.repo}`,
    headBranch: typeof head?.ref === 'string' && head.ref.trim() ? head.ref.trim() : null,
    baseBranch: typeof base?.ref === 'string' && base.ref.trim() ? base.ref.trim() : null,
    headSha: typeof head?.sha === 'string' && head.sha.trim() ? head.sha.trim() : null,
    draft: Boolean(obj.draft),
    updatedAt:
      typeof obj.updated_at === 'string' && obj.updated_at.trim() ? obj.updated_at.trim() : null,
    previewUrl: fallbackPreviewUrl,
    source: 'github-api',
  };
}

async function fetchJsonWithTimeout(
  url: string,
  fetchImpl: typeof fetch,
  init: RequestInit,
  timeoutMs: number
): Promise<unknown | null> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    if (controller && timeoutMs > 0) {
      timer = setTimeout(() => {
        try {
          controller.abort();
        } catch {
          // ignore
        }
      }, timeoutMs);
      (timer as unknown as { unref?: () => void }).unref?.();
    }
    const resp = await fetchImpl(url, {
      ...init,
      signal: controller?.signal,
    });
    if (!resp.ok) return null;
    const contentType = resp.headers?.get?.('content-type') ?? '';
    if (contentType && !contentType.toLowerCase().includes('json')) {
      // Guard against HTML 404/fallback pages returning HTTP 200
      return null;
    }
    return await resp.json();
  } catch {
    return null;
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }
}

function isNewerOrUpdated(
  candidate: CapyGamePrPreviewPayload,
  baseline: CapyGamePrPreviewPayload
): boolean {
  const candMs = candidate.updatedAt ? Date.parse(candidate.updatedAt) : Number.NaN;
  const baseMs = baseline.updatedAt ? Date.parse(baseline.updatedAt) : Number.NaN;
  if (Number.isFinite(candMs) && Number.isFinite(baseMs) && candMs > baseMs) {
    return true;
  }
  return candidate.body !== baseline.body || candidate.title !== baseline.title;
}

export interface LoadPrPreviewOptions {
  forceRefresh?: boolean;
  checkLiveUpdate?: boolean;
  fetchImpl?: typeof fetch;
  repoRef?: CapyGameGitHubRepoRef | null;
  snapshotUrl?: string;
  timeoutMs?: number;
}

/**
 * Loads PR metadata & testing instructions for an active PR preview release:
 * 1. Returns null on stable, beta, or normal local dev builds (zero network activity).
 * 2. Reads same-origin `./pr-preview.json` (generated by deploy-branch.yml) first for instant offline-safe display.
 * 3. Optionally checks GitHub's public REST API when refreshing, when `./pr-preview.json` is absent,
 *    or when `checkLiveUpdate` is enabled so post-deploy PR description edits appear automatically.
 */
export async function loadPrPreviewPayload(
  channelInfo: CapyGameReleaseChannelInfo,
  options: LoadPrPreviewOptions = {}
): Promise<CapyGamePrPreviewPayload | null> {
  if (channelInfo.channel !== 'preview') return null;

  const cacheKey = getPrCacheKey(channelInfo);
  const cached = prPayloadCache.get(cacheKey) ?? null;
  if (cached && !options.forceRefresh && !options.checkLiveUpdate) {
    return cached;
  }

  const fetchImpl = options.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : null);
  const inferredRepo =
    options.repoRef !== undefined ? options.repoRef : resolveCapyGameGitHubRepo();
  const snapshotUrl = options.snapshotUrl ?? './pr-preview.json';
  const timeoutMs = options.timeoutMs ?? 6000;

  let snapshot: CapyGamePrPreviewPayload | null =
    cached && cached.source === 'build-snapshot' ? cached : null;

  if (!snapshot && fetchImpl) {
    const rawSnapshot = await fetchJsonWithTimeout(
      snapshotUrl,
      fetchImpl,
      { cache: 'no-store', headers: { Accept: 'application/json' } },
      timeoutMs
    );
    snapshot = normalizeSnapshotJson(rawSnapshot, channelInfo.prNumber, inferredRepo);
  }

  const activeRepo =
    parseRepoFullName(snapshot?.repoFullName) ??
    parseRepoFullName(cached?.repoFullName) ??
    inferredRepo;

  const shouldQueryGitHub =
    Boolean(fetchImpl) &&
    channelInfo.prNumber !== null &&
    activeRepo !== null &&
    (Boolean(options.forceRefresh) || Boolean(options.checkLiveUpdate) || !snapshot);

  let livePayload: CapyGamePrPreviewPayload | null = null;
  if (shouldQueryGitHub && fetchImpl && channelInfo.prNumber !== null && activeRepo) {
    const apiUrl = `https://api.github.com/repos/${encodeURIComponent(activeRepo.owner)}/${encodeURIComponent(activeRepo.repo)}/pulls/${channelInfo.prNumber}`;
    const rawPull = await fetchJsonWithTimeout(
      apiUrl,
      fetchImpl,
      {
        cache: 'no-store',
        headers: {
          Accept: 'application/vnd.github+json',
        },
      },
      timeoutMs
    );
    livePayload = normalizeGitHubApiPull(
      rawPull,
      activeRepo,
      snapshot?.previewUrl ?? cached?.previewUrl ?? null
    );
  }

  let resolved: CapyGamePrPreviewPayload;
  if (livePayload && (!snapshot || options.forceRefresh || isNewerOrUpdated(livePayload, snapshot))) {
    resolved = livePayload;
  } else if (snapshot) {
    resolved = snapshot;
  } else if (cached) {
    resolved = cached;
  } else {
    resolved = {
      number: channelInfo.prNumber,
      title: channelInfo.branchLabel,
      body: '',
      htmlUrl: resolveCapyGamePrUrl(channelInfo.prNumber, activeRepo),
      repoFullName: activeRepo ? `${activeRepo.owner}/${activeRepo.repo}` : null,
      headBranch: null,
      baseBranch: null,
      headSha: null,
      draft: false,
      updatedAt: null,
      previewUrl: null,
      source: 'fallback',
    };
  }

  prPayloadCache.set(cacheKey, resolved);
  return resolved;
}
