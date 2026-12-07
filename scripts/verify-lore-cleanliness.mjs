#!/usr/bin/env node
/**
 * Automated Capytorio Lore-Cleanliness Guard.
 *
 * Scans `src/`, `public/data/capytorio/*.lua`, and `public/data/capytorio/catalog-manifest.json`
 * to ensure retired upstream Wube/Factorio fictional proper nouns never leak outside the
 * quarantined interop/attribution allowlist.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RETIRED_LORE_REGEX =
  /(?<![a-z0-9])(nauvis|nauvian|vulcanus|vulcanian|fulgora|fulgoran|gleba|gleban|aquilo|aquilan|shattered[_ -]planet|kovarex|yumako|jellynut|jellystem|bioflux|spidertron|roboport|biter[_ -]egg|pentapod|demolisher)s?(?![a-z0-9])/gi;

const FULL_FILE_ALLOWLIST = new Set([
  'src/capygame/capytorio/core/CapytorioExternalIdCodec.ts',
  'src/capygame/capytorio/core/CapytorioDataSourceIndex.ts',
]);

const PREFIX_ALLOWLIST = ['src/capygame/capytorio/mapgen/noiseWasm/'];

const ATTRIBUTION_BLOCK_ALLOWLIST = new Set([
  'src/capygame/capytorio/ui/CapytorioPediaView.tsx',
  'src/capygame/engine/TutorialCatalog.ts',
  'src/capygame/components/CapyAboutModal.tsx',
]);

function walkFiles(dir, rootDir, out) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(abs, rootDir, out);
    } else if (entry.isFile()) {
      out.push(path.relative(rootDir, abs).replace(/\\/g, '/'));
    }
  }
}

function stripTaggedBlocks(content, startMarker, endMarker) {
  const lines = content.split('\n');
  let inside = false;
  return lines
    .map((line) => {
      if (line.includes(startMarker)) {
        inside = true;
        return '';
      }
      if (line.includes(endMarker)) {
        inside = false;
        return '';
      }
      return inside ? '' : line;
    })
    .join('\n');
}

export function verifyLoreCleanliness(rootDir = process.cwd()) {
  const violations = [];
  const targets = [];

  walkFiles(path.join(rootDir, 'src'), rootDir, targets);

  const dataDir = path.join(rootDir, 'public/data/capytorio');
  if (fs.existsSync(dataDir)) {
    for (const entry of fs.readdirSync(dataDir)) {
      if (entry.endsWith('.lua') || entry === 'catalog-manifest.json') {
        targets.push(`public/data/capytorio/${entry}`);
      }
    }
  }

  for (const rel of targets) {
    if (FULL_FILE_ALLOWLIST.has(rel)) continue;
    if (PREFIX_ALLOWLIST.some((prefix) => rel.startsWith(prefix))) continue;

    let raw = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    if (ATTRIBUTION_BLOCK_ALLOWLIST.has(rel)) {
      raw = stripTaggedBlocks(
        raw,
        'lore-guard:allow-attribution:start',
        'lore-guard:allow-attribution:end'
      );
    }
    if (rel.endsWith('.test.ts')) {
      raw = stripTaggedBlocks(
        raw,
        'lore-guard:allow-interop-fixture:start',
        'lore-guard:allow-interop-fixture:end'
      );
    }

    const lines = raw.split('\n');
    for (let i = 0; i < lines.length; i++) {
      RETIRED_LORE_REGEX.lastIndex = 0;
      const matches = [];
      let m;
      while ((m = RETIRED_LORE_REGEX.exec(lines[i])) !== null) {
        matches.push(m[0]);
      }
      if (matches.length > 0) {
        violations.push(`${rel}:${i + 1} -> ${Array.from(new Set(matches)).join(', ')}`);
      }
    }
  }

  return violations;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const violations = verifyLoreCleanliness(process.cwd());
  if (violations.length > 0) {
    console.error(`[Lore Cleanliness] FAILED with ${violations.length} violation(s):`);
    for (const v of violations.slice(0, 60)) {
      console.error(`  - ${v}`);
    }
    if (violations.length > 60) {
      console.error(`  ... and ${violations.length - 60} more`);
    }
    process.exit(1);
  }
  console.log('[Lore Cleanliness] PASSED zero retired upstream proper nouns outside allowlist.');
}
