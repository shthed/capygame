#!/usr/bin/env node
/**
 * Clean-room public persona exporter for `capyboop/capygame`.
 *
 * Exports a clean, standalone copy of the repository where `capyboop` is the sole
 * author and owner with zero trace of `shthed`, dev-only mirror/cleanup workflows,
 * AI Studio scratch artifacts, or rebrand scripts anywhere in the exported tree.
 *
 * Usage:
 *   node scripts/rebrand-persona.mjs --stage-dir /tmp/capyboop-stage
 *   node scripts/rebrand-persona.mjs --dry-run
 *   node scripts/rebrand-persona.mjs --verify-clean /tmp/capyboop-stage
 *   git log -1 --format=%s | node scripts/rebrand-persona.mjs --sanitize-message
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

export const DEV_ONLY_RELATIVE_PATHS = new Set([
  'AGENTS.md',
  'TODO.md',
  'docs/ANDROID_PLAY_STORE.md',
  'metadata.json',
  'firebase-applet-config.json',
  'favicon.ico',
  'public/assets/aistudio',
  'src/assets/images/capygame_feature_graphic_1794867675350.jpg',
  'docs/gallery/capygame_breakout.png',
  'scripts/rebrand-persona.mjs',
  '.github/workflows/publish-capyboop.yml',
  '.github/workflows/deploy-cloudflare.yml',
  '.github/workflows/cleanup-branches.yml',
  '.github/workflows/cleanup-closed-pr.yml',
  '.github/workflows/open-pr.yml',
  '.github/workflows/pr-review-gate.yml',
  '.github/workflows/comment-capyboop-issue.yml',
  '.github/scripts',
  'docs/ai',
  'docs/sync',
]);

export const SKIP_COPY_DIR_NAMES = new Set([
  '.git',
  '.agents',
  '.kotlin',
  '.artifacts',
  '.idea',
  '.vscode',
  'inspect',
  'project',
  'node_modules',
  'dist',
  '.wrangler',
  '.gradle',
  'build',
]);

const TEXT_EXTENSIONS = new Set([
  '.md',
  '.html',
  '.ts',
  '.tsx',
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '.jsonc',
  '.yml',
  '.yaml',
  '.css',
  '.svg',
  '.txt',
  '.webmanifest',
  '.lua',
]);

const TEXT_FILENAMES = new Set([
  '.gitignore',
  'LICENSE',
  '_redirects',
  '_headers',
]);

export const FORBIDDEN_PERSONA_REGEX =
  /shthed|hairy[\s_-]*dog[\s_-]*trumpet|381055\+|CAPYBOOP_SYNC_TOKEN|capyboop@gmail\.com|rebrand-persona|publish-capyboop|comment-capyboop-issue|persona:capyboop|capy-dev-only|\/\.aistudio\/artifacts|open-pr\.yml|pr-review-gate\.yml/i;

export const CHANGELOG_EFFORT_ESTIMATE_REGEX =
  /[ \t]*\*?\(Est\.[^)\r\n]*\)\*?[ \t]*(?=$|\r?\n)/gi;

export function stripChangelogEffortEstimates(content) {
  return String(content || '').replace(CHANGELOG_EFFORT_ESTIMATE_REGEX, '');
}

export function stripDevOnlyBlocks(content) {
  return content
    .replace(/\n?<!-- capy-dev-only:start -->[\s\S]*?<!-- capy-dev-only:end -->\n?/g, '\n')
    .replace(/\n?\/\* capy-dev-only:start \*\/[\s\S]*?\/\* capy-dev-only:end \*\/\n?/g, '\n');
}

export function transformPersonaContent(content) {
  return stripDevOnlyBlocks(content)
    .replace(/^- \*\*Contributor & Operational Playbook\*\*: \[`?AGENTS\.md`?\]\(\.\/AGENTS\.md\)\r?\n?/gm, '')
    .replace(/\s*\(AGENTS\.md[^)]*\)/g, '')
    .replace(/Audit `metadata\.json` \(`capabilities` and `requestFramePermissions`\) and /g, 'Audit ')
    .replace(/\s*\|\s*\[`?(?:AGENTS|CAPYBOOP)\.md`?\]\(\.\/(?:AGENTS|CAPYBOOP)\.md(?:#[^)\s]*)?\)/g, '')
    .replace(/\[`?(?:AGENTS|CAPYBOOP)\.md`?\]\(\.\/(?:AGENTS|CAPYBOOP)\.md(?:#[^)\s]*)?\)\s*\|\s*/g, '')
    .replace(/\[([^\[\]\r\n]+)\]\(\.\/(?:AGENTS|CAPYBOOP)\.md(?:#[^)\s]*)?\)/g, '$1')
    .replace(
      /\[([^\[\]\r\n]+)\]\(https:\/\/github\.com\/(?:shthed|capyboop)\/capygame\/(?:pull|issues|milestone)\/\d+(?:[/?#][^\s)]*)?\)/gi,
      '$1'
    )
    .replace(
      /\[([^\[\]\r\n]+)\]\(https:\/\/github\.com\/shthed\/capygame\/commit\/[0-9a-f]{7,40}(?:[/?#][^\s)]*)?\)/gi,
      '$1'
    )
    .replace(
      /https:\/\/(?:shthed|capyboop)\.github\.io\/capygame\/(?:PR|pull)\/\d+\/?/g,
      'https://capyboop.com/'
    )
    .replace(
      /const ARTIFACT_DIR = ['"]\/\.aistudio\/artifacts\/[^'"]+['"];/g,
      "const ARTIFACT_DIR = process.env.CAPTURE_ARTIFACT_DIR || '';"
    )
    .replace(
      /fs\.mkdirSync\(ARTIFACT_DIR, \{ recursive: true \}\);/g,
      'if (ARTIFACT_DIR) fs.mkdirSync(ARTIFACT_DIR, { recursive: true });'
    )
    .replace(
      /fs\.writeFileSync\(path\.join\(ARTIFACT_DIR, filename\), buffer\);/g,
      'if (ARTIFACT_DIR) fs.writeFileSync(path.join(ARTIFACT_DIR, filename), buffer);'
    )
    .replace(/381055\+shthed@users\.noreply\.github\.com/gi, '354866242+capyboop@users.noreply.github.com')
    .replace(/shthed@gmail\.com/gi, '354866242+capyboop@users.noreply.github.com')
    .replaceAll('https://shthed.github.io/capygame/', 'https://capyboop.com/')
    .replaceAll('https://shthed.github.io/capygame', 'https://capyboop.com')
    .replaceAll('https://github.com/shthed/capygame', 'https://github.com/capyboop/capygame')
    .replaceAll('github.com/shthed/capygame', 'github.com/capyboop/capygame')
    .replaceAll('github.com/shthed', 'github.com/capyboop')
    .replace(/shthed\.github\.io\/capygame/gi, 'capyboop.com')
    .replaceAll('shthed.github.io', 'capyboop.github.io')
    .replaceAll('shthed/capygame', 'capyboop/capygame')
    .replace(/hairy[\s_-]*dog[\s_-]*trumpet/gi, 'capyboop')
    .replace(/shthed/gi, (match) =>
      match === match.toUpperCase()
        ? 'CAPYBOOP'
        : match[0] === match[0].toUpperCase()
          ? 'Capyboop'
          : 'capyboop'
    );
}

export function sanitizeCommitMessage(rawMessage) {
  const firstLine =
    String(rawMessage || '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.length > 0) || 'Update CapyGame';

  const withoutPrSuffix = firstLine.replace(/\s*\(#\d+\)\s*$/, '').trim();
  const sanitized = transformPersonaContent(withoutPrSuffix)
    .replace(/from\s+capyboop\/antigravity\//gi, 'from capyboop/')
    .replace(/cleanup-branches|codex/gi, 'branch-maintenance')
    .replace(/\s+/g, ' ')
    .trim();
  const result = sanitized.length > 0 ? sanitized : 'Update CapyGame';

  if (FORBIDDEN_PERSONA_REGEX.test(result)) {
    throw new Error(`Sanitized commit message still contains forbidden persona identifier: ${result}`);
  }
  return result;
}

export function sanitizeHistoricalCommitMessage(rawMessage, origSha = '') {
  const scrub = (m) =>
    String(m || '')
      .replace(/publish-capyboop/gi, 'publish-mirror')
      .replace(/rebrand-persona/gi, 'persona-export')
      .replace(/persona:capyboop/gi, 'persona:mirror')
      .replace(/capy-dev-only/gi, 'dev-only')
      .replace(/CAPYBOOP_SYNC_TOKEN/gi, 'SYNC_TOKEN');
  const trimmed = String(rawMessage || '').trim();
  const fallback = origSha ? `Update CapyGame (${String(origSha).slice(0, 7)})` : 'Update CapyGame';
  try {
    return sanitizeCommitMessage(trimmed) || fallback;
  } catch {
    try {
      return sanitizeCommitMessage(scrub(trimmed)) || fallback;
    } catch {
      return fallback;
    }
  }
}

export function extractPrNumberFromSubject(subject) {
  const firstLine = String(subject || '').split(/\r?\n/)[0].trim();
  const suffixMatch = firstLine.match(/\(#(\d+)\)\s*$/);
  if (suffixMatch) return Number(suffixMatch[1]);
  const mergeMatch = firstLine.match(/^Merge pull request #(\d+)\b/i);
  if (mergeMatch) return Number(mergeMatch[1]);
  return null;
}

function readGitCommitsChronological(repoDir, ref = 'HEAD') {
  const raw = execFileSync(
    'git',
    ['-C', repoDir, 'log', '--topo-order', '--reverse', '--format=%H%x1f%s', ref],
    { encoding: 'utf8' }
  ).trim();
  if (!raw) return [];
  return raw
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [sha, ...rest] = line.split('\x1f');
      return { sha: sha.trim(), subject: rest.join('\x1f').trim() };
    });
}

export function buildMirrorCommitMaps({
  sourceRepoDir,
  mirrorRepoDir = null,
  mirrorRef = 'FETCH_HEAD',
  replayCleanMap = null,
  sourceRef = 'HEAD',
}) {
  const sourceCommits = readGitCommitsChronological(sourceRepoDir, sourceRef);
  const origShaToMirrorSha = new Map();
  const prToMirrorSha = new Map();

  const registerMapping = (origSha, mirrorSha, origSubject) => {
    if (!origSha || !mirrorSha) return;
    const origLower = origSha.toLowerCase();
    const mirrorLower = mirrorSha.toLowerCase();
    origShaToMirrorSha.set(origLower, mirrorLower);
    origShaToMirrorSha.set(origLower.slice(0, 7), mirrorLower);
    const prNum = extractPrNumberFromSubject(origSubject);
    if (prNum !== null) {
      prToMirrorSha.set(prNum, mirrorLower);
    }
  };

  let headParentMirrorSha = null;
  const headCommit = sourceCommits.length > 0 ? sourceCommits[sourceCommits.length - 1] : null;
  const headOrigSha = headCommit ? headCommit.sha.toLowerCase() : null;
  const headPrNumber = headCommit ? extractPrNumberFromSubject(headCommit.subject) : null;

  if (replayCleanMap) {
    for (const commit of sourceCommits) {
      const mapped = replayCleanMap.get(commit.sha);
      if (mapped) {
        registerMapping(commit.sha, mapped, commit.subject);
      }
    }
    if (sourceCommits.length >= 2) {
      const prevMapped = replayCleanMap.get(sourceCommits[sourceCommits.length - 2].sha);
      if (prevMapped) headParentMirrorSha = prevMapped.toLowerCase();
    }
  } else if (mirrorRepoDir) {
    const mirrorCommits = readGitCommitsChronological(mirrorRepoDir, mirrorRef);
    if (mirrorCommits.length > 0) {
      headParentMirrorSha = mirrorCommits[mirrorCommits.length - 1].sha.toLowerCase();
    }
    const mirrorQueueBySubject = new Map();
    for (const mc of mirrorCommits) {
      if (!mirrorQueueBySubject.has(mc.subject)) {
        mirrorQueueBySubject.set(mc.subject, []);
      }
      mirrorQueueBySubject.get(mc.subject).push(mc.sha);
    }
    for (const sc of sourceCommits) {
      const expected = sanitizeHistoricalCommitMessage(sc.subject, sc.sha);
      const queue = mirrorQueueBySubject.get(expected);
      if (queue && queue.length > 0) {
        const mirrorSha = queue.shift();
        registerMapping(sc.sha, mirrorSha, sc.subject);
      }
    }
  }

  return {
    origShaToMirrorSha,
    prToMirrorSha,
    headOrigSha,
    headPrNumber,
    headParentMirrorSha,
  };
}

export function rewriteChangelogLinksForMirror(content, options = {}) {
  const {
    prToMirrorSha = new Map(),
    origShaToMirrorSha = new Map(),
    headPrNumber = null,
    headParentMirrorSha = null,
    headVersionTag = null,
  } = options;

  const lookupMirrorSha7 = (origSha) => {
    const key = String(origSha || '').toLowerCase();
    const mapped = origShaToMirrorSha.get(key) || origShaToMirrorSha.get(key.slice(0, 7));
    return mapped ? mapped.slice(0, 7) : null;
  };

  let rewrittenPrLinks = 0;
  let rewrittenCommitLinks = 0;

  const rewritten = String(content || '')
    .split('\n')
    .map((line) => {
      const lineCommitShas = new Set();

      let nextLine = line.replace(
        /\[(`?)([0-9a-f]{7,40})\1\]\(https:\/\/github\.com\/shthed\/capygame\/commit\/([0-9a-f]{7,40})(?:[/?#][^\s)]*)?\)/gi,
        (full, tick, _labelSha, urlSha) => {
          const mirrorSha7 = lookupMirrorSha7(urlSha);
          if (!mirrorSha7) return full;
          lineCommitShas.add(mirrorSha7);
          rewrittenCommitLinks++;
          return `[${tick}${mirrorSha7}${tick}](https://github.com/capyboop/capygame/commit/${mirrorSha7})`;
        }
      );

      nextLine = nextLine.replace(
        /\[#(\d+)\]\(https:\/\/github\.com\/shthed\/capygame\/pull\/(\d+)(?:[/?#][^\s)]*)?\)/gi,
        (full, labelNum, urlNum) => {
          const prNum = Number(urlNum);
          const mirrorFull = prToMirrorSha.get(prNum);
          if (mirrorFull) {
            const mirrorSha7 = mirrorFull.slice(0, 7);
            rewrittenPrLinks++;
            if (lineCommitShas.has(mirrorSha7)) {
              return `[#${labelNum}](https://github.com/capyboop/capygame/commit/${mirrorSha7})`;
            }
            return `[\`${mirrorSha7}\`](https://github.com/capyboop/capygame/commit/${mirrorSha7})`;
          }
          if (
            headPrNumber !== null &&
            prNum === headPrNumber &&
            headParentMirrorSha &&
            headVersionTag
          ) {
            const parent7 = String(headParentMirrorSha).slice(0, 7);
            rewrittenPrLinks++;
            return `[\`${headVersionTag}\`](https://github.com/capyboop/capygame/compare/${parent7}...${headVersionTag})`;
          }
          return full;
        }
      );

      return nextLine;
    })
    .join('\n');

  const cleaned = stripChangelogEffortEstimates(rewritten);
  return { content: cleaned, rewrittenPrLinks, rewrittenCommitLinks };
}

function isTextFile(filePath) {
  const base = path.basename(filePath);
  if (TEXT_FILENAMES.has(base)) return true;
  return TEXT_EXTENSIONS.has(path.extname(base).toLowerCase());
}

export function assertZeroSourcePersonaLeak(stageDir) {
  if (!stageDir) {
    throw new Error('assertZeroSourcePersonaLeak requires a target stageDir');
  }
  const resolvedStage = path.resolve(stageDir);
  if (!fs.existsSync(resolvedStage)) {
    throw new Error(`Stage directory does not exist: ${resolvedStage}`);
  }
  if (!fs.statSync(resolvedStage).isDirectory()) {
    throw new Error(`Stage path is not a directory: ${resolvedStage}`);
  }

  for (const devOnlyRel of DEV_ONLY_RELATIVE_PATHS) {
    const devOnlyAbs = path.join(resolvedStage, devOnlyRel);
    if (fs.existsSync(devOnlyAbs)) {
      throw new Error(`Dev-only path must not exist in clean public export: ${devOnlyRel}`);
    }
  }

  let scannedFiles = 0;
  function walk(currentDir) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (SKIP_COPY_DIR_NAMES.has(entry.name)) continue;
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
        continue;
      }
      if (!entry.isFile()) continue;

      scannedFiles++;
      const rawBytes = fs.readFileSync(fullPath);
      const latin1 = rawBytes.toString('latin1');
      const rel = path.relative(resolvedStage, fullPath).replace(/\\/g, '/');
      const match = latin1.match(FORBIDDEN_PERSONA_REGEX);
      if (match) {
        throw new Error(`Forbidden persona token "${match[0]}" leaked in ${rel}`);
      }
      if (rel === 'CHANGELOG.md') {
        const estLeak = rawBytes.toString('utf8').match(CHANGELOG_EFFORT_ESTIMATE_REGEX);
        if (estLeak) {
          throw new Error(`Effort estimate "${estLeak[0].trim()}" leaked in clean public CHANGELOG.md`);
        }
      }
    }
  }

  walk(resolvedStage);
  return scannedFiles;
}

export function exportCleanPersonaStage({
  repoRoot = REPO_ROOT,
  stageDir,
  mirrorCommitMaps = null,
}) {
  if (!stageDir) {
    throw new Error('exportCleanPersonaStage requires a target stageDir');
  }
  const resolvedRoot = path.resolve(repoRoot);
  const resolvedStage = path.resolve(stageDir);
  if (resolvedStage === resolvedRoot || resolvedStage.startsWith(`${resolvedRoot}${path.sep}`)) {
    throw new Error('stageDir must be outside repoRoot');
  }
  const forbiddenStageRoots = new Set([
    path.parse(resolvedStage).root,
    path.resolve(os.tmpdir()),
    path.resolve(os.homedir()),
  ]);
  if (forbiddenStageRoots.has(resolvedStage) || resolvedRoot.startsWith(`${resolvedStage}${path.sep}`)) {
    throw new Error(`Refusing destructive stageDir target: ${resolvedStage}`);
  }

  fs.rmSync(resolvedStage, { recursive: true, force: true });
  fs.mkdirSync(resolvedStage, { recursive: true });

  let filesCopied = 0;
  let filesTransformed = 0;

  function copyWalk(srcDir, dstDir) {
    fs.mkdirSync(dstDir, { recursive: true });
    const entries = fs.readdirSync(srcDir, { withFileTypes: true });
    for (const entry of entries) {
      if (SKIP_COPY_DIR_NAMES.has(entry.name)) continue;
      const srcPath = path.join(srcDir, entry.name);
      const relPath = path.relative(resolvedRoot, srcPath).replace(/\\/g, '/');
      if (DEV_ONLY_RELATIVE_PATHS.has(relPath)) continue;

      const dstPath = path.join(dstDir, entry.name);
      if (entry.isDirectory()) {
        copyWalk(srcPath, dstPath);
        continue;
      }
      if (!entry.isFile()) continue;

      filesCopied++;
      if (relPath === 'package.json') {
        const beforePkg = fs.readFileSync(srcPath, 'utf8');
        const pkg = JSON.parse(beforePkg);
        if (pkg.scripts && 'persona:capyboop' in pkg.scripts) {
          delete pkg.scripts['persona:capyboop'];
        }
        const serialized = transformPersonaContent(`${JSON.stringify(pkg, null, 2)}\n`);
        fs.writeFileSync(dstPath, serialized, { encoding: 'utf8', mode: fs.statSync(srcPath).mode });
        if (serialized !== beforePkg) filesTransformed++;
        continue;
      }

      if (isTextFile(srcPath)) {
        const before = fs.readFileSync(srcPath, 'utf8');
        let preTransformed = before;
        if (relPath === 'CHANGELOG.md') {
          preTransformed = mirrorCommitMaps
            ? rewriteChangelogLinksForMirror(before, mirrorCommitMaps).content
            : stripChangelogEffortEstimates(before);
        }
        const after = transformPersonaContent(preTransformed);
        fs.writeFileSync(dstPath, after, { encoding: 'utf8', mode: fs.statSync(srcPath).mode });
        if (after !== before) filesTransformed++;
      } else {
        fs.copyFileSync(srcPath, dstPath);
      }
    }
  }

  copyWalk(resolvedRoot, resolvedStage);
  const verifiedFiles = assertZeroSourcePersonaLeak(resolvedStage);
  return { filesCopied, filesTransformed, verifiedFiles };
}

export function parseCliArgs(argv) {
  let mode = null;
  let dir = null;
  let sourceRepo = null;
  let mirrorRepo = null;
  let mirrorRef = 'FETCH_HEAD';
  let headVersionTag = null;
  let sourceChangelog = null;

  function setMode(nextMode, flagName) {
    if (mode !== null) {
      throw new Error(`Conflicting or duplicate mode flag: ${flagName} (already set to --${mode})`);
    }
    mode = nextMode;
  }

  function readFlagValue(flagName, currentArg, idx) {
    if (currentArg.includes('=')) {
      const value = currentArg.slice(currentArg.indexOf('=') + 1);
      if (!value) throw new Error(`${flagName} requires a non-empty value`);
      return { value, nextIdx: idx };
    }
    const nextArg = argv[idx + 1];
    if (!nextArg || nextArg.startsWith('-')) {
      throw new Error(`${flagName} requires a value`);
    }
    return { value: nextArg, nextIdx: idx + 1 };
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      setMode('help', arg);
    } else if (arg === '--dry-run') {
      setMode('dry-run', arg);
    } else if (arg === '--sanitize-message') {
      setMode('sanitize-message', arg);
    } else if (
      arg === '--verify-clean' ||
      arg === '--stage-dir' ||
      arg === '--rewrite-changelog' ||
      arg.startsWith('--verify-clean=') ||
      arg.startsWith('--stage-dir=') ||
      arg.startsWith('--rewrite-changelog=')
    ) {
      const flagName = arg.includes('=') ? arg.slice(0, arg.indexOf('=')) : arg;
      setMode(flagName.slice(2), flagName);
      const { value, nextIdx } = readFlagValue(flagName, arg, i);
      dir = value;
      i = nextIdx;
    } else if (arg === '--source-repo' || arg.startsWith('--source-repo=')) {
      const { value, nextIdx } = readFlagValue('--source-repo', arg, i);
      sourceRepo = value;
      i = nextIdx;
    } else if (arg === '--mirror-repo' || arg.startsWith('--mirror-repo=')) {
      const { value, nextIdx } = readFlagValue('--mirror-repo', arg, i);
      mirrorRepo = value;
      i = nextIdx;
    } else if (arg === '--mirror-ref' || arg.startsWith('--mirror-ref=')) {
      const { value, nextIdx } = readFlagValue('--mirror-ref', arg, i);
      mirrorRef = value;
      i = nextIdx;
    } else if (arg === '--head-version-tag' || arg.startsWith('--head-version-tag=')) {
      const { value, nextIdx } = readFlagValue('--head-version-tag', arg, i);
      headVersionTag = value;
      i = nextIdx;
    } else if (arg === '--source-changelog' || arg.startsWith('--source-changelog=')) {
      const { value, nextIdx } = readFlagValue('--source-changelog', arg, i);
      sourceChangelog = value;
      i = nextIdx;
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown flag: ${arg}`);
    } else {
      throw new Error(`Unexpected positional argument: ${arg}`);
    }
  }

  return {
    mode: mode ?? 'dry-run',
    dir,
    sourceRepo,
    mirrorRepo,
    mirrorRef,
    headVersionTag,
    sourceChangelog,
  };
}

function printUsage() {
  console.log(`Usage: node scripts/rebrand-persona.mjs [MODE]

Modes:
  --dry-run                         Run clean-room export to a temporary directory and verify zero leaks (default)
  --stage-dir <dir>                 Export clean-room repository to <dir> and verify zero leaks (also supports --stage-dir=<dir>)
  --verify-clean <dir>              Verify existing directory <dir> has zero source-persona leaks (also supports --verify-clean=<dir>)
  --rewrite-changelog <file>        Rewrite CHANGELOG.md PR & commit links to capyboop/capygame commits (requires --source-repo and --mirror-repo)
  --sanitize-message                Read commit message from stdin and output sanitized single-line message
  -h, --help                        Show this help message`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let parsed;
  try {
    parsed = parseCliArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    printUsage();
    process.exit(1);
  }

  try {
    if (parsed.mode === 'help') {
      printUsage();
      process.exit(0);
    }

    if (parsed.mode === 'sanitize-message') {
      const stdinText = fs.readFileSync(0, 'utf8');
      process.stdout.write(`${sanitizeCommitMessage(stdinText)}\n`);
      process.exit(0);
    }

    if (parsed.mode === 'verify-clean') {
      const count = assertZeroSourcePersonaLeak(path.resolve(parsed.dir));
      console.log(`Verified ${count} clean files with zero source-persona leaks.`);
      process.exit(0);
    }

    if (parsed.mode === 'rewrite-changelog') {
      if (!parsed.sourceRepo || !parsed.mirrorRepo) {
        throw new Error('--rewrite-changelog requires --source-repo <dir> and --mirror-repo <dir>');
      }
      const sourceRepoDir = path.resolve(parsed.sourceRepo);
      const mirrorRepoDir = path.resolve(parsed.mirrorRepo);
      const targetChangelog = path.resolve(parsed.dir);
      const sourceChangelog = parsed.sourceChangelog
        ? path.resolve(parsed.sourceChangelog)
        : path.join(sourceRepoDir, 'CHANGELOG.md');
      const maps = buildMirrorCommitMaps({
        sourceRepoDir,
        mirrorRepoDir,
        mirrorRef: parsed.mirrorRef,
      });
      const raw = fs.readFileSync(sourceChangelog, 'utf8');
      const rewritten = rewriteChangelogLinksForMirror(raw, {
        ...maps,
        headVersionTag: parsed.headVersionTag,
      });
      const sanitized = transformPersonaContent(rewritten.content);
      const leak = sanitized.match(FORBIDDEN_PERSONA_REGEX);
      if (leak) {
        throw new Error(`Forbidden persona token "${leak[0]}" leaked in rewritten CHANGELOG.md`);
      }
      fs.writeFileSync(targetChangelog, sanitized, 'utf8');
      console.log(
        `Rewrote ${targetChangelog} for capyboop/capygame (${rewritten.rewrittenPrLinks} PR links, ${rewritten.rewrittenCommitLinks} commit links mapped).`
      );
      process.exit(0);
    }

    if (parsed.mode === 'stage-dir') {
      const targetDir = path.resolve(parsed.dir);
      const stats = exportCleanPersonaStage({ stageDir: targetDir });
      console.log(
        `Exported clean capyboop repository to ${targetDir} (${stats.filesCopied} files copied, ${stats.filesTransformed} transformed, ${stats.verifiedFiles} verified zero-leak).`
      );
      process.exit(0);
    }

    const tmpStage = fs.mkdtempSync(path.join(os.tmpdir(), 'capyboop-dryrun-'));
    try {
      const stats = exportCleanPersonaStage({ stageDir: tmpStage });
      console.log(
        `[dry-run] Clean capyboop export verified (${stats.filesCopied} files copied, ${stats.filesTransformed} transformed, ${stats.verifiedFiles} verified zero-leak).`
      );
    } finally {
      fs.rmSync(tmpStage, { recursive: true, force: true });
    }
  } catch (error) {
    console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
