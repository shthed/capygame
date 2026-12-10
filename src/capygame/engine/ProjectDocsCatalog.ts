export const CAPYPEDIA_DOC_README_ENTRY_ID = 'doc_readme' as const;
export const CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID = 'doc_changelog' as const;
export const CAPYPEDIA_DOC_GAME_ENTRY_ID = 'doc_game' as const;
export const CAPYPEDIA_DOC_CAPYTORIO_ENTRY_ID = 'doc_capytorio' as const;
export const CAPYPEDIA_DOC_TESTING_ENTRY_ID = 'doc_testing' as const;
export const CAPYPEDIA_DOC_CONTRIBUTING_ENTRY_ID = 'doc_contributing' as const;
export const CAPYPEDIA_DOC_SUPPORT_ENTRY_ID = 'doc_support' as const;
export const CAPYPEDIA_DOC_SECURITY_ENTRY_ID = 'doc_security' as const;
export const CAPYPEDIA_DOC_LICENSE_ENTRY_ID = 'doc_license' as const;
export const CAPYPEDIA_DOC_ASSETS_LICENSE_ENTRY_ID = 'doc_assets_license' as const;
export const CAPYPEDIA_DOC_THIRD_PARTY_ENTRY_ID = 'doc_third_party' as const;

export type CapypediaProjectDocId =
  | typeof CAPYPEDIA_DOC_README_ENTRY_ID
  | typeof CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID
  | typeof CAPYPEDIA_DOC_GAME_ENTRY_ID
  | typeof CAPYPEDIA_DOC_CAPYTORIO_ENTRY_ID
  | typeof CAPYPEDIA_DOC_TESTING_ENTRY_ID
  | typeof CAPYPEDIA_DOC_CONTRIBUTING_ENTRY_ID
  | typeof CAPYPEDIA_DOC_SUPPORT_ENTRY_ID
  | typeof CAPYPEDIA_DOC_SECURITY_ENTRY_ID
  | typeof CAPYPEDIA_DOC_LICENSE_ENTRY_ID
  | typeof CAPYPEDIA_DOC_ASSETS_LICENSE_ENTRY_ID
  | typeof CAPYPEDIA_DOC_THIRD_PARTY_ENTRY_ID;

export type CapypediaProjectDocIconKind = 'readme' | 'changelog' | 'guide' | 'legal';

export interface CapypediaProjectDocSpec {
  id: CapypediaProjectDocId;
  repoRelPath: string;
  title: string;
  shortName: string;
  subtitle: string;
  summary: string;
  docKind: CapypediaProjectDocIconKind;
  accentColor: string;
  keywords: string;
}

export const CAPYPEDIA_PROJECT_DOCS: readonly CapypediaProjectDocSpec[] = [
  {
    id: CAPYPEDIA_DOC_README_ENTRY_ID,
    repoRelPath: 'README.md',
    title: 'README (Project Overview)',
    shortName: 'README',
    subtitle: 'Modes, Saves, Credits, License & Quick Start',
    summary:
      'Complete CapyGame overview covering Infinite Zoom, Forest Games, Capytorio, privacy-first saves, Google Drive sync, attribution, dual license, and developer quick-start commands.',
    docKind: 'readme',
    accentColor: '#38bdf8',
    keywords:
      'readme overview modes infinite zoom forest games capytorio saves cloud sync credits attribution wube frank hamand license quick start documentation',
  },
  {
    id: CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID,
    repoRelPath: 'CHANGELOG.md',
    title: 'Changelog (Release History)',
    shortName: 'Changelog',
    subtitle: 'Version History & Player Release Notes',
    summary:
      'Chronological release notes for every CapyGame update, explaining new features, gameplay improvements, fixes, and clickable links to related guides.',
    docKind: 'changelog',
    accentColor: '#f59e0b',
    keywords:
      'changelog release notes version history updates patch minor semver pr commits what is new',
  },
  {
    id: CAPYPEDIA_DOC_GAME_ENTRY_ID,
    repoRelPath: 'GAME.md',
    title: 'Game Architecture (GAME.md)',
    shortName: 'GAME.md',
    subtitle: 'Universe Scales, Forest Island, WebGL2 GPU, Audio & Saves',
    summary:
      'Technical reference for the 27-band Infinite Zoom universe, bridgeless Forest Games island, Rapier3D physics worker, WebGL2 PBR shaders, studio Web Audio synthesizer, and multi-tab save sync.',
    docKind: 'guide',
    accentColor: '#60a5fa',
    keywords:
      'game architecture systems universe scales forest island sanctuary spore lagoon stampede yuzu mountain webgl2 gpu shaders physics rapier3d audio saves cloud sync pwa',
  },
  {
    id: CAPYPEDIA_DOC_CAPYTORIO_ENTRY_ID,
    repoRelPath: 'CAPYTORIO.md',
    title: 'Capytorio Reference (CAPYTORIO.md)',
    shortName: 'CAPYTORIO.md',
    subtitle: 'Factory Engine, Factorio 2.1.26 Catalog, Networks & Tutorials',
    summary:
      'Deep reference for the Capytorio factory subgame: 10-pack Factorio 2.1.26 Lua catalog, Capys World WASM mapgen, electric, fluid, heat, nuclear, circuit, bot, quality, blueprint, and autopilot systems.',
    docKind: 'guide',
    accentColor: '#fb923c',
    keywords:
      'capytorio reference factory automation factorio 2.1 lua catalog capys_world mapgen electric fluid heat nuclear circuits bots quality blueprints autopilot tutorials',
  },
  {
    id: CAPYPEDIA_DOC_TESTING_ENTRY_ID,
    repoRelPath: 'TESTING.md',
    title: 'Testing & QA (TESTING.md)',
    shortName: 'TESTING.md',
    subtitle: 'Unit Suites, Tutorial Soaks, Playwright 3D E2E & Offline PWA',
    summary:
      'Verification guide detailing fast changed-file unit tests, parallel multi-seed tutorial soak runners, headless Playwright 3D E2E checks, offline Service Worker tests, and Play Store preflight.',
    docKind: 'guide',
    accentColor: '#34d399',
    keywords:
      'testing qa verification unit tests soak playwright e2e pwa offline playstore preflight lint build ci',
  },
  {
    id: CAPYPEDIA_DOC_CONTRIBUTING_ENTRY_ID,
    repoRelPath: 'CONTRIBUTING.md',
    title: 'Contributing (CONTRIBUTING.md)',
    shortName: 'Contributing',
    subtitle: 'Bug Reports, Feature Ideas, Pull Requests & Guidelines',
    summary:
      'How to report bugs, propose ideas, run CapyGame locally, and submit clean pull requests.',
    docKind: 'guide',
    accentColor: '#a78bfa',
    keywords: 'contributing contribute pull requests bug reports feature requests workflow guidelines',
  },
  {
    id: CAPYPEDIA_DOC_SUPPORT_ENTRY_ID,
    repoRelPath: 'SUPPORT.md',
    title: 'Support & Help (SUPPORT.md)',
    shortName: 'Support',
    subtitle: 'Troubleshooting, FAQ & Issue Channels',
    summary:
      'Where to get help, troubleshoot WebGL or browser save issues, and report gameplay problems.',
    docKind: 'guide',
    accentColor: '#22d3ee',
    keywords: 'support help troubleshooting faq issues contact feedback',
  },
  {
    id: CAPYPEDIA_DOC_SECURITY_ENTRY_ID,
    repoRelPath: 'SECURITY.md',
    title: 'Security Policy (SECURITY.md)',
    shortName: 'Security',
    subtitle: 'Browser-Only Privacy Model & Vulnerability Reporting',
    summary:
      'CapyGame security policy, local-first browser architecture, OAuth scope guarantees, and responsible disclosure instructions.',
    docKind: 'legal',
    accentColor: '#4ade80',
    keywords: 'security policy vulnerability disclosure privacy oauth drive.file local-first',
  },
  {
    id: CAPYPEDIA_DOC_LICENSE_ENTRY_ID,
    repoRelPath: 'LICENSE',
    title: 'Code License (CapyBoop NC-SA v1.0)',
    shortName: 'LICENSE',
    subtitle: 'CapyBoop Games Noncommercial Share-Alike License v1.0 (Reciprocity)',
    summary:
      'Full text of the CapyBoop Games Noncommercial Share-Alike License v1.0 (Noncommercial + Section 7 Mandatory Share-Alike & Network Disclosure) governing CapyGame source code.',
    docKind: 'legal',
    accentColor: '#94a3b8',
    keywords:
      'license code capyboop games noncommercial share-alike reciprocity network disclosure v1.0 source-available legal',
  },
  {
    id: CAPYPEDIA_DOC_ASSETS_LICENSE_ENTRY_ID,
    repoRelPath: 'ASSETS_LICENSE.md',
    title: 'Assets License (CC BY-NC-SA 4.0)',
    shortName: 'Assets License',
    subtitle: 'Creative Commons Attribution-NonCommercial-ShareAlike 4.0',
    summary:
      'License terms for CapyGame original artwork, 3D visuals, synthesized audio, and creative assets.',
    docKind: 'legal',
    accentColor: '#fbbf24',
    keywords: 'assets license cc by-nc-sa 4.0 creative commons art audio legal',
  },
  {
    id: CAPYPEDIA_DOC_THIRD_PARTY_ENTRY_ID,
    repoRelPath: 'THIRD_PARTY_LICENSES.md',
    title: 'Third-Party Licenses',
    shortName: 'Third-Party',
    subtitle: 'Wube Software, factorio-mapgen & Open-Source Notices',
    summary:
      'Third-party open-source library licenses, Frank Hamand factorio-mapgen MIT attribution, and Wube Software non-affiliation notice.',
    docKind: 'legal',
    accentColor: '#c084fc',
    keywords:
      'third party licenses attributions mit frank hamand factorio-mapgen wube software three.js react rapier3d lucide legal',
  },
] as const;

export const CAPYPEDIA_PROJECT_DOC_BY_ID: ReadonlyMap<string, CapypediaProjectDocSpec> = new Map(
  CAPYPEDIA_PROJECT_DOCS.map((doc) => [doc.id, doc])
);

const DOC_PATH_TO_ENTRY_ID: ReadonlyMap<string, CapypediaProjectDocId> = new Map(
  CAPYPEDIA_PROJECT_DOCS.map((doc) => [doc.repoRelPath.toLowerCase(), doc.id])
);

/**
 * Resolves a relative documentation href (e.g. `./GAME.md`, `CAPYTORIO.md#fluids`, `./LICENSE`)
 * to its corresponding Capypedia project documentation entry ID, or `null` if it is not a bundled doc.
 */
export function resolveProjectDocEntryIdFromHref(href: string): CapypediaProjectDocId | null {
  const trimmed = (href || '').trim();
  if (!trimmed || /^https?:\/\//i.test(trimmed) || /^mailto:/i.test(trimmed)) {
    return null;
  }
  const withoutHash = trimmed.split('#')[0].split('?')[0].trim();
  const normalized = withoutHash.replace(/^\.\/+/, '').replace(/^\/+/, '').toLowerCase();
  return DOC_PATH_TO_ENTRY_ID.get(normalized) ?? null;
}

/**
 * Parses owner/repo from a GitHub repo URL like `https://github.com/capyboop/capygame`.
 */
export function parseGitHubOwnerRepo(repoUrl: string): { owner: string; repo: string } | null {
  const match = /^https:\/\/github\.com\/([a-z0-9-]+)\/([a-z0-9._-]+)\/?$/i.exec(
    (repoUrl || '').trim()
  );
  if (!match) return null;
  return { owner: match[1].toLowerCase(), repo: match[2].toLowerCase() };
}

const CHANGELOG_EFFORT_ESTIMATE_REGEX = /[ \t]*\*?\(Est\.[^)\r\n]*\)\*?[ \t]*(?=$|\r?\n)/gi;

/**
 * Strips internal hand-vs-AI effort-estimate suffixes such as `*(Est. ~2h by hand / ~8m AI)*`
 * from changelog bullet lines so player-facing views stay clean.
 */
export function stripChangelogEffortEstimates(markdown: string): string {
  return String(markdown || '').replace(CHANGELOG_EFFORT_ESTIMATE_REGEX, '');
}

/**
 * Strips dev-only comment blocks, strips internal changelog effort estimates for player views,
 * and prevents cross-owner GitHub PR/commit links from leaking when served under another repo owner.
 */
export function sanitizeProjectDocMarkdown(
  rawMarkdown: string,
  options: {
    repoUrl: string;
    docKind?: CapypediaProjectDocIconKind;
    stripEffortEstimates?: boolean;
  }
): string {
  let out = String(rawMarkdown || '').replace(/\r\n/g, '\n');

  // Always strip dev-only documentation sections referencing excluded internal files
  out = out.replace(
    /\n?<!--\s*[a-z0-9_-]*dev-only:start\s*-->[\s\S]*?<!--\s*[a-z0-9_-]*dev-only:end\s*-->\n?/gi,
    '\n'
  );

  if (options.stripEffortEstimates ?? options.docKind === 'changelog') {
    out = stripChangelogEffortEstimates(out);
  }

  const activeRepo = parseGitHubOwnerRepo(options.repoUrl);
  if (activeRepo) {
    // Neutralize PR or commit links targeting a different GitHub owner for the same repo name
    out = out.replace(
      /\[([^\[\]\r\n]+)\]\(https:\/\/github\.com\/([a-z0-9-]+)\/([a-z0-9._-]+)\/(?:pull|commit|issues)\/[^\s)]+\)/gi,
      (full, label: string, linkOwner: string, linkRepo: string) => {
        if (
          linkRepo.toLowerCase() === activeRepo.repo &&
          linkOwner.toLowerCase() !== activeRepo.owner
        ) {
          return label;
        }
        return full;
      }
    );
  }

  return out.trim();
}

export function slugifyDocHeading(text: string): string {
  const plain = text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[`*_~]/g, '')
    .trim()
    .toLowerCase();
  return (
    plain
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'section'
  );
}

export type DocInlineNode =
  | { kind: 'text'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'strong'; children: DocInlineNode[] }
  | { kind: 'em'; children: DocInlineNode[] }
  | { kind: 'link'; href: string; children: DocInlineNode[] }
  | { kind: 'badge'; label: string; href: string }
  | { kind: 'image'; src: string; alt: string };

export type DocBlockNode =
  | { kind: 'heading'; level: 1 | 2 | 3 | 4; id: string; text: string; inlines: DocInlineNode[] }
  | { kind: 'paragraph'; inlines: DocInlineNode[] }
  | { kind: 'hr' }
  | { kind: 'code'; lang: string; code: string }
  | { kind: 'blockquote'; alertType?: string; lines: DocInlineNode[][] }
  | { kind: 'list'; ordered: boolean; items: Array<{ indent: number; inlines: DocInlineNode[] }> }
  | { kind: 'table'; headers: DocInlineNode[][]; rows: DocInlineNode[][][] }
  | { kind: 'figure'; src: string; alt: string; caption?: string };

export interface ParsedProjectDoc {
  blocks: DocBlockNode[];
  headings: Array<{ level: 1 | 2 | 3 | 4; id: string; text: string }>;
}

function parseImgTagAttributes(tag: string): { src: string; alt: string } | null {
  const srcMatch = /\bsrc=["']([^"']+)["']/i.exec(tag);
  if (!srcMatch) return null;
  const altMatch = /\balt=["']([^"']*)["']/i.exec(tag);
  return { src: srcMatch[1], alt: altMatch ? altMatch[1] : '' };
}

/**
 * Pure zero-dependency inline Markdown parser (links, Shields badges, bold, italic, code, inline <img>, auto-URLs).
 */
export function parseDocInlines(text: string): DocInlineNode[] {
  const nodes: DocInlineNode[] = [];
  let i = 0;
  const len = text.length;

  const pushText = (chunk: string) => {
    if (!chunk) return;
    const prev = nodes[nodes.length - 1];
    if (prev && prev.kind === 'text') {
      prev.text += chunk;
    } else {
      nodes.push({ kind: 'text', text: chunk });
    }
  };

  while (i < len) {
    // 1. Linked badge image: [![Alt](imgUrl)](href)
    if (text[i] === '[' && text[i + 1] === '!' && text[i + 2] === '[') {
      const badgeMatch = /^\[\!\[([^\]]*)\]\(([^)\s]+)\)\]\(([^)\s]+)\)/.exec(text.slice(i));
      if (badgeMatch) {
        nodes.push({
          kind: 'badge',
          label: badgeMatch[1] || 'Link',
          href: badgeMatch[3],
        });
        i += badgeMatch[0].length;
        continue;
      }
    }

    // 2. Standalone markdown image: ![Alt](src)
    if (text[i] === '!' && text[i + 1] === '[') {
      const imgMatch = /^!\[([^\]]*)\]\(([^)\s]+)\)/.exec(text.slice(i));
      if (imgMatch) {
        nodes.push({ kind: 'image', alt: imgMatch[1], src: imgMatch[2] });
        i += imgMatch[0].length;
        continue;
      }
    }

    // 3. Inline HTML <img ... />, <em>...</em>, <strong>...</strong>, <br>
    if (text[i] === '<') {
      const imgHtml = /^<img\b[^>]*>/i.exec(text.slice(i));
      if (imgHtml) {
        const parsed = parseImgTagAttributes(imgHtml[0]);
        if (parsed) {
          nodes.push({ kind: 'image', src: parsed.src, alt: parsed.alt });
        }
        i += imgHtml[0].length;
        continue;
      }
      const emHtml = /^<em>([\s\S]*?)<\/em>/i.exec(text.slice(i));
      if (emHtml) {
        nodes.push({ kind: 'em', children: parseDocInlines(emHtml[1]) });
        i += emHtml[0].length;
        continue;
      }
      const strongHtml = /^<strong>([\s\S]*?)<\/strong>/i.exec(text.slice(i));
      if (strongHtml) {
        nodes.push({ kind: 'strong', children: parseDocInlines(strongHtml[1]) });
        i += strongHtml[0].length;
        continue;
      }
      const brHtml = /^<br\s*\/?>/i.exec(text.slice(i));
      if (brHtml) {
        pushText(' ');
        i += brHtml[0].length;
        continue;
      }
    }

    // 4. Inline code: `code`
    if (text[i] === '`') {
      const endTick = text.indexOf('`', i + 1);
      if (endTick !== -1) {
        nodes.push({ kind: 'code', text: text.slice(i + 1, endTick) });
        i = endTick + 1;
        continue;
      }
    }

    // 5. Markdown link: [label](href)
    if (text[i] === '[') {
      const linkMatch = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(text.slice(i));
      if (linkMatch) {
        nodes.push({
          kind: 'link',
          href: linkMatch[2],
          children: parseDocInlines(linkMatch[1]),
        });
        i += linkMatch[0].length;
        continue;
      }
    }

    // 6. Bold: **text**
    if (text[i] === '*' && text[i + 1] === '*') {
      const endBold = text.indexOf('**', i + 2);
      if (endBold !== -1 && endBold > i + 2) {
        nodes.push({ kind: 'strong', children: parseDocInlines(text.slice(i + 2, endBold)) });
        i = endBold + 2;
        continue;
      }
    }

    // 7. Italic: *text*
    if (text[i] === '*' && text[i + 1] !== '*' && text[i + 1] !== ' ') {
      const endEm = text.indexOf('*', i + 1);
      if (endEm !== -1 && endEm > i + 1 && text[endEm - 1] !== ' ') {
        nodes.push({ kind: 'em', children: parseDocInlines(text.slice(i + 1, endEm)) });
        i = endEm + 1;
        continue;
      }
    }

    // 8. Bare https:// URL
    if (text.startsWith('https://', i) || text.startsWith('http://', i)) {
      const urlMatch = /^https?:\/\/[^\s<>)\]]+/.exec(text.slice(i));
      if (urlMatch) {
        let url = urlMatch[0];
        let trailing = '';
        while (/[.,;:!?]$/.test(url)) {
          trailing = url.slice(-1) + trailing;
          url = url.slice(0, -1);
        }
        nodes.push({ kind: 'link', href: url, children: [{ kind: 'text', text: url }] });
        if (trailing) pushText(trailing);
        i += urlMatch[0].length;
        continue;
      }
    }

    pushText(text[i]);
    i++;
  }

  return nodes;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isTableSeparatorLine(line: string): boolean {
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

/**
 * Pure zero-dependency block Markdown parser tailored for CapyGame's documentation files.
 */
export function parseProjectDocMarkdown(markdown: string): ParsedProjectDoc {
  const lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: DocBlockNode[] = [];
  const headings: Array<{ level: 1 | 2 | 3 | 4; id: string; text: string }> = [];
  const seenHeadingIds = new Map<string, number>();

  let i = 0;
  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // 1. Fenced code block
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push({ kind: 'code', lang, code: codeLines.join('\n') });
      continue;
    }

    // 2. HTML <p align="center"> ... </p> gallery figure block (used in README.md)
    if (/^<p\b[^>]*>/i.test(trimmed)) {
      const htmlChunk: string[] = [trimmed];
      while (i + 1 < lines.length && !htmlChunk.join('\n').includes('</p>')) {
        i++;
        htmlChunk.push(lines[i].trim());
      }
      i++;
      const joined = htmlChunk.join(' ');
      const imgMatch = /<img\b[^>]*>/i.exec(joined);
      const emMatch = /<em>([\s\S]*?)<\/em>/i.exec(joined);
      if (imgMatch) {
        const attrs = parseImgTagAttributes(imgMatch[0]);
        if (attrs) {
          blocks.push({
            kind: 'figure',
            src: attrs.src,
            alt: attrs.alt,
            caption: emMatch ? emMatch[1].trim() : undefined,
          });
          continue;
        }
      }
      const stripped = joined.replace(/<[^>]+>/g, '').trim();
      if (stripped) {
        blocks.push({ kind: 'paragraph', inlines: parseDocInlines(stripped) });
      }
      continue;
    }

    // 3. Heading (# .. ####)
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4;
      const text = headingMatch[2].trim();
      const baseId = slugifyDocHeading(text);
      const count = seenHeadingIds.get(baseId) ?? 0;
      seenHeadingIds.set(baseId, count + 1);
      const id = count === 0 ? baseId : `${baseId}-${count + 1}`;
      headings.push({ level, id, text });
      blocks.push({ kind: 'heading', level, id, text, inlines: parseDocInlines(text) });
      i++;
      continue;
    }

    // 4. Horizontal rule
    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ kind: 'hr' });
      i++;
      continue;
    }

    // 5. Blockquote / GFM alert
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      let alertType: string | undefined;
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        const inner = lines[i].trim().replace(/^>\s?/, '');
        if (quoteLines.length === 0 && !alertType) {
          const alertMatch = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/i.exec(inner);
          if (alertMatch) {
            alertType = alertMatch[1].toUpperCase();
            if (alertMatch[2].trim()) quoteLines.push(alertMatch[2].trim());
            i++;
            continue;
          }
        }
        if (inner) quoteLines.push(inner);
        i++;
      }
      blocks.push({
        kind: 'blockquote',
        alertType,
        lines: quoteLines.map((l) => parseDocInlines(l)),
      });
      continue;
    }

    // 6. GFM Pipe Table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparatorLine(lines[i + 1])
    ) {
      const headers = splitTableRow(trimmed).map((cell) => parseDocInlines(cell));
      i += 2;
      const rows: DocInlineNode[][][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && !lines[i].trim().startsWith('#')) {
        const rowCells = splitTableRow(lines[i]).map((cell) => parseDocInlines(cell));
        rows.push(rowCells);
        i++;
      }
      blocks.push({ kind: 'table', headers, rows });
      continue;
    }

    // 7. Unordered or ordered list
    const ulMatch = /^(\s*)[-*]\s+(.+)$/.exec(rawLine);
    const olMatch = /^(\s*)\d+\.\s+(.+)$/.exec(rawLine);
    if (ulMatch || olMatch) {
      const ordered = Boolean(olMatch);
      const items: Array<{ indent: number; inlines: DocInlineNode[] }> = [];
      while (i < lines.length) {
        const nextUl = /^(\s*)[-*]\s+(.+)$/.exec(lines[i]);
        const nextOl = /^(\s*)\d+\.\s+(.+)$/.exec(lines[i]);
        const m = ordered ? nextOl : nextUl;
        if (!m) break;
        const indent = Math.min(2, Math.floor(m[1].length / 2));
        items.push({ indent, inlines: parseDocInlines(m[2].trim()) });
        i++;
      }
      blocks.push({ kind: 'list', ordered, items });
      continue;
    }

    // 8. Paragraph (join consecutive plain lines until blank or another block starter)
    const paraLines: string[] = [trimmed];
    i++;
    while (i < lines.length) {
      const nextRaw = lines[i];
      const nextTrim = nextRaw.trim();
      if (
        !nextTrim ||
        nextTrim.startsWith('#') ||
        nextTrim.startsWith('```') ||
        nextTrim.startsWith('>') ||
        /^<p\b/i.test(nextTrim) ||
        /^(?:-{3,}|\*{3,}|_{3,})$/.test(nextTrim) ||
        /^\s*[-*]\s+/.test(nextRaw) ||
        /^\s*\d+\.\s+/.test(nextRaw) ||
        (nextTrim.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(nextTrim);
      i++;
    }
    blocks.push({ kind: 'paragraph', inlines: parseDocInlines(paraLines.join(' ')) });
  }

  return { blocks, headings };
}
