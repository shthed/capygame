import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { CAPYGAME_VERSION, formatAppVersionLabel } from '../config/appVersion';
import {
  CAPYGAME_BUG_REPORT_URL,
  CAPYGAME_OVERVIEW_COPY,
  CAPYGAME_TUTORIALS,
  CAPYTORIO_ATTRIBUTION_COPY,
  clampTutorialStepIndex,
  getTutorialById,
  stepTutorialState,
} from './TutorialCatalog';

test('TutorialCatalog: provides valid tutorials, unique IDs, and deterministic step transitions', () => {
  assert.ok(CAPYGAME_OVERVIEW_COPY.heading === 'About CapyGame');
  assert.ok(
    CAPYGAME_OVERVIEW_COPY.summary.includes('CapyGame') &&
      !CAPYGAME_OVERVIEW_COPY.summary.includes('CapyGame 3D'),
    'About overview should use CapyGame branding'
  );
  assert.ok(CAPYGAME_TUTORIALS.length >= 4, 'Expected at least 4 interactive tutorials');

  const seenIds = new Set<string>();
  for (const tutorial of CAPYGAME_TUTORIALS) {
    assert.ok(tutorial.id.length > 0);
    assert.ok(!seenIds.has(tutorial.id), `Duplicate tutorial id: ${tutorial.id}`);
    seenIds.add(tutorial.id);
    assert.ok(tutorial.steps.length >= 2, `Tutorial ${tutorial.id} should have >=2 steps`);
    for (const step of tutorial.steps) {
      assert.ok(step.title.trim().length > 0);
      assert.ok(step.instruction.trim().length > 0);
      assert.ok(step.controlHint.trim().length > 0);
    }
  }

  const capytorio = getTutorialById('capytorio_basics');
  assert.ok(capytorio);
  assert.equal(capytorio.launchTarget, 'capytorio');
  assert.equal(getTutorialById('nonexistent'), null);

  assert.equal(clampTutorialStepIndex(capytorio, -5), 0);
  assert.equal(clampTutorialStepIndex(capytorio, 999), capytorio.steps.length - 1);

  let state = { tutorialId: capytorio.id, stepIndex: 0 };
  // Stepping back at 0 stays at 0
  state = stepTutorialState(state, -1)!;
  assert.equal(state.stepIndex, 0);

  // Advance through all steps and verify completion returns null
  for (let i = 1; i < capytorio.steps.length; i++) {
    const next = stepTutorialState(state, 1);
    assert.ok(next);
    assert.equal(next.stepIndex, i);
    state = next;
  }
  assert.equal(stepTutorialState(state, 1), null);
});

test('About CapyGame version and SemVer sync across package.json, package-lock.json, appVersion.ts, and CHANGELOG.md', () => {
  const root = process.cwd();
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as {
    version: string;
  };
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8')) as {
    version: string;
    packages?: Record<string, { version?: string }>;
  };
  const changelog = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
  const agents = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
  const viewSrc = fs.readFileSync(
    path.join(root, 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );

  assert.match(pkg.version, /^\d+\.\d+\.\d+$/, 'package.json version must follow SemVer');
  assert.equal(lock.version, pkg.version, 'package-lock.json version must match package.json');
  assert.equal(
    lock.packages?.['']?.version,
    pkg.version,
    'package-lock.json packages[""].version must match package.json'
  );
  assert.equal(
    CAPYGAME_VERSION,
    pkg.version,
    'appVersion fallback must match package.json version'
  );
  assert.equal(formatAppVersionLabel(pkg.version), `v${pkg.version}`);

  const topEntryMatch = changelog.match(/^## \[(\d+\.\d+\.\d+)\] - \d{4}-\d{2}-\d{2}/m);
  assert.ok(topEntryMatch, 'CHANGELOG.md must contain a ## [X.Y.Z] - YYYY-MM-DD heading');
  assert.equal(
    topEntryMatch[1],
    pkg.version,
    'Top CHANGELOG.md version must match package.json version'
  );
  assert.ok(
    agents.includes('CHANGELOG.md') && agents.includes('SemVer'),
    'AGENTS.md must document the SemVer + CHANGELOG.md invariant'
  );

  const aboutModalSrc = fs.readFileSync(
    path.join(root, 'src/capygame/components/CapyAboutModal.tsx'),
    'utf8'
  );

  // Verify System Architecture and Surface Sectors were removed from About CapyGame modal
  assert.ok(viewSrc.includes('LazyCapyAboutModal'), 'CapyGameView must lazy-load CapyAboutModal');
  assert.ok(aboutModalSrc.includes('data-testid="capygame-about-modal"'));
  assert.ok(aboutModalSrc.includes('CAPYGAME_OVERVIEW_COPY.heading'));
  assert.ok(!aboutModalSrc.includes('System Architecture'));
  assert.ok(!aboutModalSrc.includes('Surface Sectors'));
  assert.ok(aboutModalSrc.includes('formatAppVersionLabel'));
  assert.ok(aboutModalSrc.includes('CAPYGAME_TUTORIALS'));
});

test('Wube Software / Factorio attribution and CapyGame bug-report links stay synchronized across UI and README.md', () => {
  const root = process.cwd();

  // 1. Catalog constants
  assert.equal(
    CAPYTORIO_ATTRIBUTION_COPY.repoUrl,
    'https://github.com/wube/factorio-data',
    'CAPYTORIO_ATTRIBUTION_COPY.repoUrl must point to wube/factorio-data'
  );
  assert.equal(CAPYTORIO_ATTRIBUTION_COPY.repoLabel, 'wube/factorio-data');
  assert.equal(CAPYTORIO_ATTRIBUTION_COPY.heading, 'Capytorio Inspiration & Attribution');
  assert.ok(
    CAPYTORIO_ATTRIBUTION_COPY.tribute.includes('Wube Software') &&
      CAPYTORIO_ATTRIBUTION_COPY.tribute.includes('Factorio'),
    'tribute must praise Wube Software and Factorio'
  );
  assert.ok(
    CAPYTORIO_ATTRIBUTION_COPY.compactTribute.includes('Wube Software') &&
      CAPYTORIO_ATTRIBUTION_COPY.compactTribute.includes('Factorio') &&
      CAPYTORIO_ATTRIBUTION_COPY.compactTribute.toLowerCase().includes('not affiliated'),
    'compactTribute must praise Wube Software & Factorio and include non-affiliation note'
  );
  assert.ok(
    CAPYTORIO_ATTRIBUTION_COPY.disclaimer.toLowerCase().includes('not affiliated') &&
      CAPYTORIO_ATTRIBUTION_COPY.disclaimer.includes('Wube Software') &&
      CAPYTORIO_ATTRIBUTION_COPY.disclaimer.includes('Factorio'),
    'disclaimer must state non-affiliation with Wube Software and Factorio trademark/copyright'
  );
  for (const value of Object.values(CAPYTORIO_ATTRIBUTION_COPY)) {
    assert.ok(
      !value.includes('shthed/factorio-data'),
      'Attribution copy must never reference shthed/factorio-data'
    );
  }
  assert.equal(
    CAPYGAME_BUG_REPORT_URL,
    'https://github.com/capyboop/capygame/issues/new/choose',
    'CAPYGAME_BUG_REPORT_URL must point to capyboop/capygame/issues/new/choose'
  );

  // 2. CapyAboutModal renders Wube attribution card and Report a Bug button safely
  const aboutModalSrc = fs.readFileSync(
    path.join(root, 'src/capygame/components/CapyAboutModal.tsx'),
    'utf8'
  );
  assert.ok(aboutModalSrc.includes('data-testid="about-wube-attribution"'));
  assert.ok(aboutModalSrc.includes('data-testid="about-wube-repo-link"'));
  assert.ok(aboutModalSrc.includes('data-testid="about-report-bug-btn"'));
  assert.ok(aboutModalSrc.includes('CAPYTORIO_ATTRIBUTION_COPY'));
  assert.ok(aboutModalSrc.includes('CAPYGAME_BUG_REPORT_URL'));
  assert.ok(aboutModalSrc.includes('rel="noopener noreferrer"'));

  // 3. CapytorioPediaView renders compact Wube attribution footer safely
  const pediaViewSrc = fs.readFileSync(
    path.join(root, 'src/capygame/components/CapytorioPediaView.tsx'),
    'utf8'
  );
  assert.ok(pediaViewSrc.includes('data-testid="capytorio-pedia-attribution-footer"'));
  assert.ok(pediaViewSrc.includes('data-testid="capytorio-pedia-wube-link"'));
  assert.ok(pediaViewSrc.includes('CAPYTORIO_ATTRIBUTION_COPY'));
  assert.ok(pediaViewSrc.includes('rel="noopener noreferrer"'));

  // 4. CapySettingsModal renders Report a Bug button safely
  const settingsModalSrc = fs.readFileSync(
    path.join(root, 'src/capygame/components/CapySettingsModal.tsx'),
    'utf8'
  );
  assert.ok(settingsModalSrc.includes('data-testid="settings-report-bug-btn"'));
  assert.ok(settingsModalSrc.includes('CAPYGAME_BUG_REPORT_URL'));
  assert.ok(settingsModalSrc.includes('rel="noopener noreferrer"'));

  // 5. README.md documents Wube / Factorio credits cleanly
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  assert.ok(readme.includes('## Credits & Attribution'));
  assert.ok(readme.includes('https://github.com/wube/factorio-data'));
  assert.ok(readme.includes('Wube Software'));
  assert.ok(readme.includes('Factorio'));
  assert.ok(readme.toLowerCase().includes('not affiliated'));
  assert.ok(
    !readme.includes('shthed/factorio-data'),
    'README.md must never reference shthed/factorio-data'
  );
});
