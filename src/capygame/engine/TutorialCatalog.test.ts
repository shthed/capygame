import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { CAPYGAME_VERSION, formatAppVersionLabel } from '../config/appVersion';
import {
  CAPYPEDIA_ABOUT_ENTRY_ID,
  CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID,
  CAPYPEDIA_TUTORIALS_ENTRY_ID,
  buildCapytorioPediaCatalog,
  getCapytorioPediaEntry,
} from './CapytorioPedia';
import {
  CAPYGAME_BUG_REPORT_URL,
  CAPYGAME_OTHER_TUTORIALS,
  CAPYGAME_OVERVIEW_COPY,
  CAPYGAME_TUTORIALS,
  CAPYTORIO_ATTRIBUTION_COPY,
  CAPYTORIO_TUTORIALS,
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
  const agentsPath = path.join(root, 'AGENTS.md');
  const agents = fs.existsSync(agentsPath) ? fs.readFileSync(agentsPath, 'utf8') : null;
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
  if (agents !== null) {
    assert.ok(
      agents.includes('CHANGELOG.md') && agents.includes('SemVer'),
      'AGENTS.md must document the SemVer + CHANGELOG.md invariant'
    );
  }

  const pediaViewSrc = fs.readFileSync(
    path.join(root, 'src/capygame/components/CapytorioPediaView.tsx'),
    'utf8'
  );

  // Verify unified Capypedia hosts About & Tutorials lazily without static CapytorioPedia imports in CapyGameView
  assert.ok(
    viewSrc.includes('LazyCapytorioPediaView'),
    'CapyGameView must lazy-load CapytorioPediaView'
  );
  assert.equal(
    viewSrc.includes('LazyCapyAboutModal'),
    false,
    'CapyGameView must use unified Capypedia instead of a separate standalone CapyAboutModal'
  );
  assert.ok(
    viewSrc.includes('useState<string>(\n    CAPYPEDIA_ABOUT_ENTRY_ID') ||
      viewSrc.includes('useState<string>(CAPYPEDIA_ABOUT_ENTRY_ID)'),
    'CapyGameView must initialize capytorioPediaEntryId to CAPYPEDIA_ABOUT_ENTRY_ID'
  );
  assert.ok(
    viewSrc.includes('openCapytorioPedia(CAPYPEDIA_TUTORIALS_ENTRY_ID'),
    'CapyGameView must wire All Tutorials directly to the Tutorials Capypedia entry'
  );

  assert.ok(pediaViewSrc.includes('data-testid="capygame-about-modal"'));
  assert.ok(pediaViewSrc.includes('data-testid="capypedia-tutorials-entry"'));
  assert.ok(pediaViewSrc.includes('data-testid="about-open-tutorials-btn"'));
  assert.ok(pediaViewSrc.includes('data-testid="about-open-capytorio-tutorials-btn"'));
  assert.ok(pediaViewSrc.includes('data-testid="tutorials-switch-group-btn"'));
  assert.ok(pediaViewSrc.includes('jumpTo(CAPYPEDIA_TUTORIALS_ENTRY_ID)'));
  assert.ok(pediaViewSrc.includes('jumpTo(CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID)'));
  assert.ok(pediaViewSrc.includes('CAPYGAME_OVERVIEW_COPY.heading'));
  assert.ok(!pediaViewSrc.includes('System Architecture'));
  assert.ok(!pediaViewSrc.includes('Surface Sectors'));
  assert.ok(pediaViewSrc.includes('formatAppVersionLabel'));
  assert.ok(pediaViewSrc.includes('CAPYTORIO_TUTORIALS'));
  assert.ok(pediaViewSrc.includes('CAPYGAME_OTHER_TUTORIALS'));
  assert.ok(
    pediaViewSrc.includes('data-testid={`start-tutorial-${tut.id}`}') &&
      pediaViewSrc.includes('<span>Start Tutorial</span>'),
    'Each tutorial card must render a dedicated Start Tutorial button'
  );
  assert.ok(
    pediaViewSrc.includes('snap?: CapytorioUiSnapshot | null') &&
      pediaViewSrc.includes('snap?.pocketItems'),
    'CapytorioPediaView must accept optional/null snap safely for Infinite Zoom and Forest Games'
  );

  // Verify About entry action buttons live inside the scrollable detail pane (no pinned bottom footer)
  const aboutStart = pediaViewSrc.indexOf('data-testid="capygame-about-modal"');
  const tutorialsStart = pediaViewSrc.indexOf('data-testid="capypedia-tutorials-entry"');
  const aboutSectionSrc = pediaViewSrc.slice(aboutStart, tutorialsStart);
  const scrollBodyIdx = aboutSectionSrc.indexOf('data-testid="about-scroll-body"');
  const tutorialsLinkIdx = aboutSectionSrc.indexOf('data-testid="about-open-tutorials-btn"');
  const capytorioTutorialsLinkIdx = aboutSectionSrc.indexOf(
    'data-testid="about-open-capytorio-tutorials-btn"'
  );
  const footerActionsIdx = aboutSectionSrc.indexOf('data-testid="about-footer-actions"');
  const resumeBtnIdx = aboutSectionSrc.indexOf('data-testid="close-about-btn"');
  const attributionIdx = aboutSectionSrc.indexOf('data-testid="about-wube-attribution"');
  assert.ok(scrollBodyIdx !== -1, 'Capypedia About entry must render data-testid="about-scroll-body"');
  assert.ok(tutorialsLinkIdx !== -1, 'Capypedia About entry must render clickable CapyGame Tutorials card');
  assert.ok(
    capytorioTutorialsLinkIdx !== -1,
    'Capypedia About entry must render clickable Capytorio Tutorials card'
  );
  assert.ok(footerActionsIdx > attributionIdx, 'about-footer-actions must appear after attribution');
  assert.ok(resumeBtnIdx > footerActionsIdx, 'close-about-btn must live inside about-footer-actions');
  assert.ok(
    pediaViewSrc.includes('overflow-y-auto flex-1 min-h-0'),
    'Capypedia detail pane must be the vertical scroll container'
  );
  // After close-about-btn inside About section, no pinned sibling shrink-0 footer exists
  const trailingAfterResume = aboutSectionSrc.slice(resumeBtnIdx);
  assert.equal(
    trailingAfterResume.includes('shrink-0'),
    false,
    'Capypedia About entry must not render a fixed shrink-0 footer after the scrollable actions'
  );

  // Verify About, CapyGame Tutorials, and Capytorio Tutorials are separate first-class Guide entries
  assert.equal(
    CAPYTORIO_TUTORIALS.length + CAPYGAME_OTHER_TUTORIALS.length,
    CAPYGAME_TUTORIALS.length,
    'CAPYTORIO_TUTORIALS and CAPYGAME_OTHER_TUTORIALS must form an exact disjoint partition of CAPYGAME_TUTORIALS'
  );
  assert.ok(CAPYTORIO_TUTORIALS.length >= 3, 'Expected at least 3 Capytorio tutorials');
  assert.ok(CAPYGAME_OTHER_TUTORIALS.length >= 3, 'Expected at least 3 non-Capytorio CapyGame tutorials');

  const catalog = buildCapytorioPediaCatalog();
  assert.equal(catalog[0]?.id, CAPYPEDIA_ABOUT_ENTRY_ID, 'About must be index 0 of Capypedia');
  assert.equal(catalog[0]?.kind, 'about');
  assert.equal(catalog[0]?.category, 'guide');
  assert.equal(catalog[1]?.id, CAPYPEDIA_TUTORIALS_ENTRY_ID, 'CapyGame Tutorials must be index 1 of Capypedia');
  assert.equal(catalog[1]?.kind, 'tutorials');
  assert.equal(catalog[1]?.category, 'guide');
  assert.equal(
    catalog[2]?.id,
    CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID,
    'Capytorio Tutorials must be index 2 of Capypedia'
  );
  assert.equal(catalog[2]?.kind, 'tutorials');
  assert.equal(catalog[2]?.category, 'guide');
  assert.ok(
    catalog[0]?.relatedEntryIds?.some((rel) => rel.id === CAPYPEDIA_TUTORIALS_ENTRY_ID),
    'About entry must link to CapyGame Tutorials via relatedEntryIds'
  );
  assert.ok(
    catalog[0]?.relatedEntryIds?.some((rel) => rel.id === CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID),
    'About entry must link to Capytorio Tutorials via relatedEntryIds'
  );
  assert.ok(
    catalog[0]?.searchText.includes('wube') &&
      catalog[0]?.searchText.includes('factorio') &&
      catalog[0]?.searchText.includes('frank hamand') &&
      catalog[0]?.searchText.includes('privacy'),
    'About searchText must cover overview, attribution, and legal keywords'
  );
  for (const tut of CAPYGAME_OTHER_TUTORIALS) {
    assert.ok(
      catalog[1]?.searchText.includes(tut.title.toLowerCase()),
      `CapyGame Tutorials searchText must match tutorial "${tut.title}"`
    );
  }
  for (const tut of CAPYTORIO_TUTORIALS) {
    assert.ok(
      catalog[2]?.searchText.includes(tut.title.toLowerCase()),
      `Capytorio Tutorials searchText must match tutorial "${tut.title}"`
    );
  }
  assert.equal(getCapytorioPediaEntry('', catalog)?.id, CAPYPEDIA_ABOUT_ENTRY_ID);
  assert.equal(getCapytorioPediaEntry(null, catalog)?.id, CAPYPEDIA_ABOUT_ENTRY_ID);
  assert.equal(getCapytorioPediaEntry(undefined, catalog)?.id, CAPYPEDIA_ABOUT_ENTRY_ID);
  assert.equal(
    getCapytorioPediaEntry('unknown_missing_entry_xyz', catalog)?.id,
    CAPYPEDIA_ABOUT_ENTRY_ID
  );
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
  assert.equal(
    CAPYTORIO_ATTRIBUTION_COPY.mapgenRepoUrl,
    'https://github.com/frankh/factorio-mapgen',
    'CAPYTORIO_ATTRIBUTION_COPY.mapgenRepoUrl must point to frankh/factorio-mapgen'
  );
  assert.equal(CAPYTORIO_ATTRIBUTION_COPY.mapgenRepoLabel, 'frankh/factorio-mapgen');
  assert.ok(
    CAPYTORIO_ATTRIBUTION_COPY.mapgenCredit.includes('Frank Hamand') &&
      CAPYTORIO_ATTRIBUTION_COPY.mapgenCredit.includes('factorio-mapgen') &&
      CAPYTORIO_ATTRIBUTION_COPY.mapgenCredit.includes('MIT'),
    'mapgenCredit must credit Frank Hamand, factorio-mapgen, and MIT license'
  );
  for (const value of Object.values(CAPYTORIO_ATTRIBUTION_COPY)) {
    assert.ok(
      !value.includes('shthed/factorio-data'),
      'Attribution copy must never reference shthed/factorio-data'
    );
    assert.ok(
      !value.includes('shthed/factorio-mapgen'),
      'Attribution copy must never reference shthed/factorio-mapgen'
    );
    assert.ok(
      !value.includes('capyboop/factorio-mapgen'),
      'Attribution copy must never reference capyboop/factorio-mapgen'
    );
  }
  assert.equal(
    CAPYGAME_BUG_REPORT_URL,
    'https://github.com/capyboop/capygame/issues/new/choose',
    'CAPYGAME_BUG_REPORT_URL must point to capyboop/capygame/issues/new/choose'
  );

  // 2. CapytorioPediaView About entry renders Wube & Frank Hamand attribution card and Report a Bug button safely
  const pediaViewSrc = fs.readFileSync(
    path.join(root, 'src/capygame/components/CapytorioPediaView.tsx'),
    'utf8'
  );
  assert.ok(pediaViewSrc.includes('data-testid="about-wube-attribution"'));
  assert.ok(pediaViewSrc.includes('data-testid="about-wube-repo-link"'));
  assert.ok(pediaViewSrc.includes('data-testid="about-frankh-mapgen-link"'));
  assert.ok(pediaViewSrc.includes('data-testid="about-report-bug-btn"'));
  assert.ok(pediaViewSrc.includes('CAPYTORIO_ATTRIBUTION_COPY'));
  assert.ok(pediaViewSrc.includes('CAPYTORIO_ATTRIBUTION_COPY.mapgenRepoUrl'));
  assert.ok(pediaViewSrc.includes('CAPYTORIO_ATTRIBUTION_COPY.mapgenCredit'));
  assert.ok(pediaViewSrc.includes('CAPYGAME_BUG_REPORT_URL'));
  assert.ok(pediaViewSrc.includes('rel="noopener noreferrer"'));

  // 3. CapytorioPediaView displays Capypedia branding and omits the removed Factorio Tribute footer
  assert.ok(pediaViewSrc.includes('Capypedia'), 'CapytorioPediaView must use Capypedia branding');
  assert.equal(
    pediaViewSrc.includes('Capytoriopedia'),
    false,
    'CapytorioPediaView must not display legacy Capytoriopedia branding'
  );
  assert.equal(
    pediaViewSrc.includes('data-testid="capytorio-pedia-attribution-footer"'),
    false,
    'CapytorioPediaView must not render the removed Factorio Tribute footer'
  );
  assert.equal(
    pediaViewSrc.includes('Factorio Tribute:'),
    false,
    'CapytorioPediaView must not display Factorio Tribute copy'
  );

  // 4. CapySettingsModal renders Report a Bug button safely
  const settingsModalSrc = fs.readFileSync(
    path.join(root, 'src/capygame/components/CapySettingsModal.tsx'),
    'utf8'
  );
  assert.ok(settingsModalSrc.includes('data-testid="settings-report-bug-btn"'));
  assert.ok(settingsModalSrc.includes('CAPYGAME_BUG_REPORT_URL'));
  assert.ok(settingsModalSrc.includes('rel="noopener noreferrer"'));

  // 5. README.md documents Wube / Factorio and Frank Hamand / factorio-mapgen credits cleanly
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  assert.ok(readme.includes('## Credits & Attribution'));
  assert.ok(readme.includes('https://github.com/wube/factorio-data'));
  assert.ok(readme.includes('https://github.com/frankh/factorio-mapgen'));
  assert.ok(readme.includes('Frank Hamand'));
  assert.ok(readme.includes('Wube Software'));
  assert.ok(readme.includes('Factorio'));
  assert.ok(readme.toLowerCase().includes('not affiliated'));
  assert.ok(
    !readme.includes('shthed/factorio-data'),
    'README.md must never reference shthed/factorio-data'
  );
  assert.ok(
    !readme.includes('shthed/factorio-mapgen') && !readme.includes('capyboop/factorio-mapgen'),
    'README.md must never misattribute factorio-mapgen to shthed or capyboop'
  );
});

test('Source-available noncommercial dual license, third-party attribution, debug gallery cleanup, and public mirror exclusions', () => {
  const root = process.cwd();

  // 1. Package metadata declares PolyForm-Noncommercial-1.0.0
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as {
    license?: string;
  };
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8')) as {
    packages?: Record<string, { license?: string }>;
  };
  assert.equal(
    pkg.license,
    'PolyForm-Noncommercial-1.0.0',
    'package.json license must be PolyForm-Noncommercial-1.0.0'
  );
  assert.equal(
    lock.packages?.['']?.license,
    'PolyForm-Noncommercial-1.0.0',
    'package-lock.json packages[""].license must be PolyForm-Noncommercial-1.0.0'
  );

  // 2. Canonical PolyForm Noncommercial License 1.0.0 LICENSE exists and legacy LICENSE.md is removed
  const licensePath = path.join(root, 'LICENSE');
  assert.equal(fs.existsSync(licensePath), true, 'Root LICENSE file must exist');
  assert.equal(
    fs.existsSync(path.join(root, 'LICENSE.md')),
    false,
    'Legacy LICENSE.md must be removed'
  );
  const licenseText = fs.readFileSync(licensePath, 'utf8');
  assert.ok(
    licenseText.includes('# PolyForm Noncommercial License 1.0.0'),
    'LICENSE must contain canonical PolyForm Noncommercial License 1.0.0 header'
  );
  assert.ok(
    licenseText.includes('https://polyformproject.org/licenses/noncommercial/1.0.0'),
    'LICENSE must include canonical PolyForm Noncommercial 1.0.0 URL'
  );
  assert.ok(
    licenseText.includes('## Noncommercial Purposes') &&
      licenseText.includes('Required Notice:'),
    'LICENSE must include Noncommercial Purposes section and Required Notice line'
  );

  // 3. ASSETS_LICENSE.md declares CC BY-NC-SA 4.0
  const assetsLicense = fs.readFileSync(path.join(root, 'ASSETS_LICENSE.md'), 'utf8');
  assert.ok(
    assetsLicense.includes('CC BY-NC-SA 4.0'),
    'ASSETS_LICENSE.md must declare CC BY-NC-SA 4.0'
  );
  assert.ok(
    assetsLicense.includes('https://creativecommons.org/licenses/by-nc-sa/4.0/'),
    'ASSETS_LICENSE.md must link to CC BY-NC-SA 4.0 deed'
  );
  assert.ok(
    assetsLicense.includes('PolyForm-Noncommercial-1.0.0'),
    'ASSETS_LICENSE.md scope overview must reference PolyForm-Noncommercial-1.0.0'
  );

  // 4. THIRD_PARTY_LICENSES.md, vendored factorioMapgen headers, CapytorioTerrainGen, and CHANGELOG preserve upstream frankh/factorio-mapgen attribution
  const thirdParty = fs.readFileSync(path.join(root, 'THIRD_PARTY_LICENSES.md'), 'utf8');
  assert.ok(thirdParty.includes('factorioMapgen'), 'THIRD_PARTY_LICENSES.md must mention factorioMapgen');
  assert.ok(thirdParty.includes('Frank Hamand'), 'THIRD_PARTY_LICENSES.md must credit Frank Hamand');
  assert.ok(thirdParty.includes('MIT'), 'THIRD_PARTY_LICENSES.md must state MIT license');
  assert.ok(
    thirdParty.includes('https://github.com/frankh/factorio-mapgen'),
    'THIRD_PARTY_LICENSES.md must link to https://github.com/frankh/factorio-mapgen'
  );
  assert.ok(
    !thirdParty.includes('shthed/factorio-mapgen') && !thirdParty.includes('capyboop/factorio-mapgen'),
    'THIRD_PARTY_LICENSES.md must never misattribute factorio-mapgen to shthed or capyboop'
  );
  assert.ok(thirdParty.includes('Wube Software'), 'THIRD_PARTY_LICENSES.md must credit Wube Software');
  assert.ok(
    thirdParty.includes('https://github.com/wube/factorio-data'),
    'THIRD_PARTY_LICENSES.md must link to https://github.com/wube/factorio-data'
  );

  for (const rel of [
    'src/capygame/engine/capytorio/CapytorioTerrainGen.ts',
    'src/capygame/engine/capytorio/factorioMapgen/README.md',
    'src/capygame/engine/capytorio/factorioMapgen/noise.js',
    'src/capygame/engine/capytorio/factorioMapgen/preview.js',
    'src/capygame/engine/capytorio/factorioMapgen/nauvisNoiseData.js',
  ]) {
    const content = fs.readFileSync(path.join(root, rel), 'utf8');
    assert.ok(
      content.includes('https://github.com/frankh/factorio-mapgen'),
      `${rel} must link to upstream https://github.com/frankh/factorio-mapgen`
    );
    assert.ok(
      !content.includes('shthed/factorio-mapgen') && !content.includes('capyboop/factorio-mapgen'),
      `${rel} must never reference shthed/factorio-mapgen or capyboop/factorio-mapgen`
    );
  }

  const changelog = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
  assert.ok(
    !changelog.includes('shthed/factorio-mapgen') && !changelog.includes('capyboop/factorio-mapgen'),
    'CHANGELOG.md must never reference shthed/factorio-mapgen or capyboop/factorio-mapgen'
  );

  // 5. Community docs and PR template contain zero legacy LICENSE.md, AGPL, or commercial CC BY-SA 4.0 references
  for (const rel of [
    'CONTRIBUTING.md',
    'SUPPORT.md',
    '.github/PULL_REQUEST_TEMPLATE.md',
    'README.md',
    'ASSETS_LICENSE.md',
    'THIRD_PARTY_LICENSES.md',
  ]) {
    const content = fs.readFileSync(path.join(root, rel), 'utf8');
    assert.equal(
      /(?:^|[^A-Za-z0-9_])LICENSE\.md\b/.test(content),
      false,
      `${rel} must not reference legacy LICENSE.md`
    );
    assert.equal(
      /\bAGPL\b/i.test(content),
      false,
      `${rel} must not reference retired AGPL license`
    );
    assert.equal(
      /\bCC\s*BY-SA\b/i.test(content),
      false,
      `${rel} must not reference retired CC BY-SA license`
    );
  }
  const readmeSrc = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  assert.ok(
    readmeSrc.includes('PolyForm-Noncommercial-1.0.0') &&
      readmeSrc.includes('CC BY-NC-SA 4.0') &&
      readmeSrc.includes('source-available'),
    'README.md must describe CapyGame as source-available under PolyForm-Noncommercial-1.0.0 and CC BY-NC-SA 4.0'
  );
  assert.equal(
    /CapyGame is free and open-source/i.test(readmeSrc),
    false,
    'README.md must not mislabel a noncommercial license as open-source software'
  );

  // 6. public/terms.html reflects source-available noncommercial dual license while keeping bug-report link invariant
  const termsHtml = fs.readFileSync(path.join(root, 'public/terms.html'), 'utf8');
  assert.ok(
    termsHtml.includes('PolyForm-Noncommercial-1.0.0'),
    'public/terms.html must reference PolyForm-Noncommercial-1.0.0'
  );
  assert.ok(
    termsHtml.includes('CC BY-NC-SA 4.0'),
    'public/terms.html must reference CC BY-NC-SA 4.0'
  );
  assert.equal(
    /\bAGPL\b/i.test(termsHtml),
    false,
    'public/terms.html must not reference retired AGPL license'
  );
  assert.ok(
    termsHtml.includes('https://github.com/capyboop/capygame/issues/new/choose'),
    'public/terms.html must preserve /issues/new/choose support link'
  );

  // 7. Deleted debug/audit and duplicate cosmic PNGs do not exist under docs/gallery/
  for (const removedImg of [
    'docs/gallery/audit_10e_pos13_7m_326au.png',
    'docs/gallery/audit_10e_pos17_1m_14ly.png',
    'docs/gallery/audit_nebula_hubble_sho.png',
    'docs/gallery/optics_solar_1to1_markers.png',
    'docs/gallery/optics_solar_rescaled_atlas.png',
    'docs/gallery/zoom_levels/zoom_cosmic_fastforward_orbits.png',
    'docs/gallery/zoom_levels/zoom_cosmic_gas_giant_rings.png',
    'docs/gallery/zoom_levels/zoom_cosmic_star_system_unified.png',
  ]) {
    assert.equal(
      fs.existsSync(path.join(root, removedImg)),
      false,
      `Deleted debug/duplicate image ${removedImg} must not exist`
    );
  }

  /* capy-dev-only:start */
  // 8. Public mirror exporter excludes internal checklists when present in dev repo
  const rebrandPath = path.join(root, 'scripts/rebrand-persona.mjs');
  if (fs.existsSync(rebrandPath)) {
    const rebrandSrc = fs.readFileSync(rebrandPath, 'utf8');
    assert.ok(
      rebrandSrc.includes("'AGENTS.md'"),
      'rebrand-persona.mjs DEV_ONLY_RELATIVE_PATHS must exclude AGENTS.md'
    );
    assert.ok(
      rebrandSrc.includes("'TODO.md'"),
      'rebrand-persona.mjs DEV_ONLY_RELATIVE_PATHS must exclude TODO.md'
    );
    assert.ok(
      rebrandSrc.includes("'docs/ANDROID_PLAY_STORE.md'"),
      'rebrand-persona.mjs DEV_ONLY_RELATIVE_PATHS must exclude docs/ANDROID_PLAY_STORE.md'
    );
  }
  /* capy-dev-only:end */
});

test('Capypedia surfaces Official Factorio Wiki and Factoriopedia Online links safely in About, Header, Tutorials, and Entry detail', () => {
  assert.equal(CAPYTORIO_ATTRIBUTION_COPY.wikiUrl, 'https://wiki.factorio.com/');
  assert.equal(CAPYTORIO_ATTRIBUTION_COPY.factoriopediaUrl, 'https://factoriopedia.lukasbach.com/');

  const root = process.cwd();
  const pediaViewSrc = fs.readFileSync(
    path.join(root, 'src/capygame/components/CapytorioPediaView.tsx'),
    'utf8'
  );

  for (const testId of [
    'capypedia-header-wiki-link',
    'capypedia-header-factoriopedia-link',
    'capypedia-header-factorio-data-link',
    'about-wube-repo-link',
    'about-factorio-wiki-link',
    'about-factoriopedia-online-link',
    'capypedia-tutorials-wiki-link',
    'capypedia-tutorials-factoriopedia-link',
    'capypedia-tutorials-factorio-data-link',
    'capypedia-entry-wiki-link',
    'capypedia-entry-factoriopedia-link',
    'capypedia-entry-factorio-data-link',
  ]) {
    assert.ok(
      pediaViewSrc.includes(`data-testid="${testId}"`),
      `CapytorioPediaView.tsx must render ${testId}`
    );
  }
});

test('Capypedia clickable version/PR badges and bundled project documentation (README, Changelog, GAME, CAPYTORIO, licenses)', async () => {
  const {
    CAPYGAME_PUBLIC_REPO_URL,
    resolveCapyGameChannelUrl,
    resolveCapyGameDocGitHubUrl,
    resolveCapyGameReleaseChannel,
    resolveCapyGameRepoUrl,
  } = await import('../config/appVersion');
  const {
    CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID,
    CAPYPEDIA_DOC_GAME_ENTRY_ID,
    CAPYPEDIA_DOC_LICENSE_ENTRY_ID,
    CAPYPEDIA_DOC_README_ENTRY_ID,
    CAPYPEDIA_PROJECT_DOCS,
    parseProjectDocMarkdown,
    resolveProjectDocEntryIdFromHref,
    sanitizeProjectDocMarkdown,
  } = await import('./ProjectDocsCatalog');
  const { filterCapytorioPediaCatalog } = await import('./CapytorioPedia');

  // 1. Dynamic repo, PR, beta, and doc GitHub URL resolution
  assert.equal(
    resolveCapyGameRepoUrl('/capygame/pull/54/', 'https://example-owner.github.io'),
    'https://github.com/example-owner/capygame'
  );
  assert.equal(
    resolveCapyGameRepoUrl('/', 'https://capyboop.com'),
    CAPYGAME_PUBLIC_REPO_URL
  );
  assert.equal(
    resolveCapyGameRepoUrl('/', 'http://localhost:3000'),
    CAPYGAME_PUBLIC_REPO_URL
  );

  const pr54Info = resolveCapyGameReleaseChannel('/capygame/pull/54/', 'https://example-owner.github.io');
  assert.equal(
    resolveCapyGameChannelUrl(pr54Info, '/capygame/pull/54/', 'https://example-owner.github.io'),
    'https://github.com/example-owner/capygame/pull/54'
  );
  const betaInfo = resolveCapyGameReleaseChannel('/capygame/beta/', 'https://example-owner.github.io');
  assert.equal(
    resolveCapyGameChannelUrl(betaInfo, '/capygame/beta/', 'https://example-owner.github.io'),
    'https://github.com/example-owner/capygame/tree/beta'
  );
  const stableInfo = resolveCapyGameReleaseChannel('/', 'https://capyboop.com');
  assert.equal(resolveCapyGameChannelUrl(stableInfo, '/', 'https://capyboop.com'), null);
  assert.equal(
    resolveCapyGameDocGitHubUrl('CHANGELOG.md', stableInfo, '/', 'https://capyboop.com'),
    'https://github.com/capyboop/capygame/blob/main/CHANGELOG.md'
  );
  assert.equal(
    resolveCapyGameDocGitHubUrl('README.md', betaInfo, '/capygame/beta/', 'https://example-owner.github.io'),
    'https://github.com/example-owner/capygame/blob/beta/README.md'
  );

  // 2. Capypedia catalog includes all public project docs under 'docs' category right after Guide
  const root = process.cwd();
  const catalog = buildCapytorioPediaCatalog();
  assert.equal(catalog[0]?.id, CAPYPEDIA_ABOUT_ENTRY_ID);
  assert.equal(catalog[1]?.id, CAPYPEDIA_TUTORIALS_ENTRY_ID);
  assert.equal(catalog[2]?.id, CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID);
  assert.equal(catalog[3]?.id, CAPYPEDIA_DOC_README_ENTRY_ID);
  assert.equal(catalog[4]?.id, CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID);

  const docsOnly = filterCapytorioPediaCatalog(catalog, {
    searchQuery: '',
    categoryFilter: 'docs',
    statusFilter: 'all',
  });
  assert.equal(docsOnly.length, CAPYPEDIA_PROJECT_DOCS.length);

  for (const doc of CAPYPEDIA_PROJECT_DOCS) {
    const absPath = path.join(root, doc.repoRelPath);
    assert.equal(fs.existsSync(absPath), true, `Bundled Capypedia doc must exist on disk: ${doc.repoRelPath}`);
    const rawDiskDoc = fs.readFileSync(absPath, 'utf8');
    const sanitizedDiskDoc = sanitizeProjectDocMarkdown(rawDiskDoc, {
      repoUrl: CAPYGAME_PUBLIC_REPO_URL,
    });
    const parsedDiskDoc = parseProjectDocMarkdown(sanitizedDiskDoc);
    assert.ok(
      parsedDiskDoc.blocks.length > 0,
      `Bundled Capypedia doc must parse into at least one block: ${doc.repoRelPath}`
    );
    const entry = getCapytorioPediaEntry(doc.id, catalog);
    assert.equal(entry?.id, doc.id);
    assert.equal(entry?.kind, 'doc');
    assert.equal(entry?.category, 'docs');
    assert.equal(entry?.externalLinks, undefined, `Doc ${doc.id} should not attach Factorio Wiki links`);
  }

  // Search matching for README & Changelog
  const changelogSearch = filterCapytorioPediaCatalog(catalog, {
    searchQuery: 'changelog',
    categoryFilter: 'buildings',
    statusFilter: 'all',
  });
  assert.ok(
    changelogSearch.some((e) => e.id === CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID),
    'Searching "changelog" across any category must surface the Changelog entry'
  );

  // 3. Relative doc link resolution
  assert.equal(resolveProjectDocEntryIdFromHref('./README.md'), CAPYPEDIA_DOC_README_ENTRY_ID);
  assert.equal(resolveProjectDocEntryIdFromHref('./CHANGELOG.md'), CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID);
  assert.equal(resolveProjectDocEntryIdFromHref('./GAME.md#saves'), CAPYPEDIA_DOC_GAME_ENTRY_ID);
  assert.equal(resolveProjectDocEntryIdFromHref('./LICENSE'), CAPYPEDIA_DOC_LICENSE_ENTRY_ID);
  assert.equal(resolveProjectDocEntryIdFromHref('https://capyboop.com/'), null);

  // 4. Dev-only block stripping & cross-owner PR/commit link sanitization
  const devTag = 'dev-only';
  const sampleRaw = [
    '# Sample',
    `<!-- ${devTag}:start -->`,
    '- Secret internal link',
    `<!-- ${devTag}:end -->`,
    '## [1.49.2] - 2026-12-02 ([#54](https://github.com/other-owner/capygame/pull/54))',
    '- Commit ([`abc1234`](https://github.com/other-owner/capygame/commit/abc1234))',
  ].join('\n');

  const sanitizedForPublic = sanitizeProjectDocMarkdown(sampleRaw, {
    repoUrl: CAPYGAME_PUBLIC_REPO_URL,
  });
  assert.equal(sanitizedForPublic.includes('Secret internal link'), false);
  assert.equal(sanitizedForPublic.includes('other-owner'), false);
  assert.ok(sanitizedForPublic.includes('(#54)'));
  assert.ok(sanitizedForPublic.includes('(`abc1234`)'));

  const sanitizedForOwner = sanitizeProjectDocMarkdown(sampleRaw, {
    repoUrl: 'https://github.com/other-owner/capygame',
  });
  assert.ok(
    sanitizedForOwner.includes('https://github.com/other-owner/capygame/pull/54'),
    'Matching owner PR links must stay clickable'
  );

  // 5. Markdown block/inline parser handles headings, lists, code, tables, and Shields badges
  const parsed = parseProjectDocMarkdown(
    [
      '# CapyGame',
      '[![Code License](https://img.shields.io/badge/Code-PolyForm-0ea5e9)](./LICENSE)',
      '## Modes',
      '- **Capytorio**: See [`CAPYTORIO.md`](./CAPYTORIO.md)',
      '```bash',
      'npm run dev',
      '```',
      '| Col A | Col B |',
      '| --- | --- |',
      '| One | Two |',
    ].join('\n')
  );
  assert.ok(parsed.headings.some((h) => h.level === 2 && h.text === 'Modes'));
  assert.ok(parsed.blocks.some((b) => b.kind === 'list'));
  assert.ok(parsed.blocks.some((b) => b.kind === 'code' && b.code === 'npm run dev'));
  assert.ok(parsed.blocks.some((b) => b.kind === 'table' && b.rows.length === 1));

  // 6. UI contract: clickable about-version-label, clickable about-channel-badge, and clickable error-channel-badge
  const pediaViewSrc = fs.readFileSync(
    path.join(root, 'src/capygame/components/CapytorioPediaView.tsx'),
    'utf8'
  );
  assert.ok(
    pediaViewSrc.includes('data-testid="about-version-label"') &&
      pediaViewSrc.includes('jumpTo(CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID)'),
    'CapytorioPediaView must wire about-version-label button to the Changelog entry'
  );
  assert.ok(
    pediaViewSrc.includes('resolveCapyGameChannelUrl(channelInfo)') &&
      pediaViewSrc.includes('data-testid="about-channel-badge"'),
    'CapytorioPediaView must render about-channel-badge as a clickable GitHub link'
  );
  assert.ok(
    pediaViewSrc.includes('data-testid="about-open-readme-btn"') &&
      pediaViewSrc.includes('data-testid="about-open-changelog-btn"') &&
      pediaViewSrc.includes('CapypediaDocView'),
    'CapytorioPediaView must expose README/Changelog shortcuts and render CapypediaDocView'
  );

  const errorBoundarySrc = fs.readFileSync(
    path.join(root, 'src/components/AppErrorBoundary.tsx'),
    'utf8'
  );
  assert.ok(
    errorBoundarySrc.includes('resolveCapyGameChannelUrl(channelInfo)') &&
      errorBoundarySrc.includes('data-testid="error-channel-badge"'),
    'AppErrorBoundary must render error-channel-badge as a clickable GitHub link'
  );
});


