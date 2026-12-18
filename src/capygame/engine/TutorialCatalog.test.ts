import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAPYGAME_VERSION,
  formatAppVersionLabel,
  resolveCapyGameGitHubRepo,
  resolveCapyGamePrUrl,
  resolveCapyGameReleaseChannel,
} from '../config/appVersion';
import {
  CAPYPEDIA_ABOUT_ENTRY_ID,
  CAPYPEDIA_BELT_PLANNER_ENTRY_ID,
  CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID,
  CAPYPEDIA_PERFORMANCE_ENTRY_ID,
  CAPYPEDIA_PR_PREVIEW_ENTRY_ID,
  CAPYPEDIA_TUTORIALS_ENTRY_ID,
  buildCapytorioPediaCatalog,
  getCapytorioPediaEntry,
} from '@capytorio/core/CapytorioPedia';
import {
  clearCheckedPrTestingSteps,
  getCheckedPrTestingSteps,
  loadPrPreviewPayload,
  parsePrInlineMarkdown,
  parsePrPreviewMarkdown,
  resetPrPreviewCacheForTest,
  toggleCheckedPrTestingStep,
} from './PrPreviewService';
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
    path.join(root, 'src/capygame/capytorio/ui/CapytorioPediaView.tsx'),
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
  for (const systemsTarget of [
    'capytorio_logistics_autopilot',
    'capytorio_rail_autopilot',
    'capytorio_nuclear_autopilot',
    'capytorio_lava_world_autopilot',
    'capytorio_zappy_world_autopilot',
    'capytorio_swamp_world_autopilot',
    'capytorio_penguin_world_autopilot',
    'capytorio_space_ship_autopilot',
    'capytorio_booped_planet_autopilot',
    'capytorio_bio_world_autopilot',
  ] as const) {
    const tut = CAPYTORIO_TUTORIALS.find((t) => t.id === systemsTarget);
    assert.ok(tut, `CAPYTORIO_TUTORIALS must include ${systemsTarget}`);
    assert.equal(tut.launchTarget, systemsTarget);
    assert.ok(tut.steps.length >= 2, `${systemsTarget} must include at least 2 player-facing steps`);
    assert.equal(
      CAPYGAME_OTHER_TUTORIALS.some((t) => t.id === systemsTarget),
      false,
      `${systemsTarget} must not appear in CAPYGAME_OTHER_TUTORIALS`
    );
  }
  const orderedCampaignSteps = CAPYTORIO_TUTORIALS.filter(
    (t) => typeof t.campaignOrder === 'number'
  )
    .map((t) => t.campaignOrder!)
    .sort((a, b) => a - b);
  assert.deepEqual(
    orderedCampaignSteps,
    Array.from({ length: 18 }, (_, i) => i + 1),
    'CAPYTORIO_TUTORIALS campaignOrder must form a unique contiguous sequence 1..18'
  );
  // Wave B: #13 Transport Ship precedes #14 Lava, #15 Zappy, #16 Swamp, #17 Penguin, #18 Booped Planet
  assert.equal(
    CAPYTORIO_TUTORIALS.find((t) => t.id === 'capytorio_space_ship_autopilot')?.campaignOrder,
    13
  );
  assert.equal(
    CAPYTORIO_TUTORIALS.find((t) => t.id === 'capytorio_lava_world_autopilot')?.campaignOrder,
    14
  );
  assert.equal(
    CAPYTORIO_TUTORIALS.find((t) => t.id === 'capytorio_zappy_world_autopilot')?.campaignOrder,
    15
  );
  assert.equal(
    CAPYTORIO_TUTORIALS.find((t) => t.id === 'capytorio_swamp_world_autopilot')?.campaignOrder,
    16
  );
  assert.equal(
    CAPYTORIO_TUTORIALS.find((t) => t.id === 'capytorio_penguin_world_autopilot')?.campaignOrder,
    17
  );
  assert.equal(
    CAPYTORIO_TUTORIALS.find((t) => t.id === 'capytorio_booped_planet_autopilot')?.campaignOrder,
    18
  );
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
    path.join(root, 'src/capygame/capytorio/ui/CapytorioPediaView.tsx'),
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

  // 1. Package metadata declares SEE LICENSE IN LICENSE (CapyBoop Games Noncommercial Share-Alike v1.0)
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as {
    license?: string;
  };
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8')) as {
    packages?: Record<string, { license?: string }>;
  };
  assert.equal(
    pkg.license,
    'SEE LICENSE IN LICENSE',
    'package.json license must be SEE LICENSE IN LICENSE'
  );
  assert.equal(
    lock.packages?.['']?.license,
    'SEE LICENSE IN LICENSE',
    'package-lock.json packages[""].license must be SEE LICENSE IN LICENSE'
  );

  // 2. Canonical CapyBoop Games Noncommercial Share-Alike License v1.0 LICENSE exists and legacy LICENSE.md is removed
  const licensePath = path.join(root, 'LICENSE');
  assert.equal(fs.existsSync(licensePath), true, 'Root LICENSE file must exist');
  assert.equal(
    fs.existsSync(path.join(root, 'LICENSE.md')),
    false,
    'Legacy LICENSE.md must be removed'
  );
  const licenseText = fs.readFileSync(licensePath, 'utf8');
  assert.ok(
    licenseText.startsWith('# CapyBoop Games Noncommercial Share-Alike License v1.0\n'),
    'LICENSE must start with canonical CapyBoop Games Noncommercial Share-Alike License v1.0 header'
  );
  assert.equal(
    /polyform|polyformproject\.org/i.test(licenseText),
    false,
    'Modified LICENSE must contain zero mentions of PolyForm or polyformproject.org'
  );
  assert.ok(
    licenseText.includes('complete copy of these terms') &&
      licenseText.includes('## Noncommercial Purposes') &&
      licenseText.includes('## Section 7 — Mandatory Share-Alike and Network Disclosure (Reciprocity)') &&
      licenseText.includes('Source Code Disclosure') &&
      licenseText.includes('## Third-Party Components') &&
      licenseText.includes('## Commercial Licensing') &&
      licenseText.includes('Required Notice: Copyright © 2026 CapyBoop Games (https://capyboop.com)'),
    'LICENSE must require complete copy in Notices and include Noncommercial Purposes, Section 7 Reciprocity, Third-Party Components carve-out, Commercial Licensing, and CapyBoop Games Required Notice'
  );

  // 3. ASSETS_LICENSE.md declares CC BY-NC-SA 4.0 and references CapyBoop Games Noncommercial Share-Alike License v1.0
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
    assetsLicense.includes('CapyBoop Games Noncommercial Share-Alike License v1.0') &&
      assetsLicense.includes('CapyBoop Games'),
    'ASSETS_LICENSE.md scope overview must reference CapyBoop Games Noncommercial Share-Alike License v1.0 and CapyBoop Games'
  );

  // 4. THIRD_PARTY_LICENSES.md, vendored noiseWasm headers, CapytorioTerrainGen, and CHANGELOG preserve upstream frankh/factorio-mapgen attribution
  const thirdParty = fs.readFileSync(path.join(root, 'THIRD_PARTY_LICENSES.md'), 'utf8');
  assert.ok(thirdParty.includes('noiseWasm'), 'THIRD_PARTY_LICENSES.md must mention noiseWasm');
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
    'src/capygame/capytorio/mapgen/CapytorioTerrainGen.ts',
    'src/capygame/capytorio/mapgen/noiseWasm/README.md',
    'src/capygame/capytorio/mapgen/noiseWasm/noise.js',
    'src/capygame/capytorio/mapgen/noiseWasm/preview.js',
    'src/capygame/capytorio/mapgen/noiseWasm/capysWorldNoiseData.js',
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
    readmeSrc.includes('CapyBoop Games Noncommercial Share-Alike License v1.0') &&
      readmeSrc.includes('CC BY-NC-SA 4.0') &&
      readmeSrc.includes('source-available'),
    'README.md must describe CapyGame as source-available under CapyBoop Games Noncommercial Share-Alike License v1.0 and CC BY-NC-SA 4.0'
  );
  assert.equal(
    /CapyGame is free and open-source/i.test(readmeSrc),
    false,
    'README.md must not mislabel a noncommercial license as open-source software'
  );

  // 6. public/terms.html reflects source-available noncommercial share-alike dual license while keeping bug-report link invariant
  const termsHtml = fs.readFileSync(path.join(root, 'public/terms.html'), 'utf8');
  assert.ok(
    termsHtml.includes('CapyBoop Games Noncommercial Share-Alike License v1.0'),
    'public/terms.html must reference CapyBoop Games Noncommercial Share-Alike License v1.0'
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
    path.join(root, 'src/capygame/capytorio/ui/CapytorioPediaView.tsx'),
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
  const { filterCapytorioPediaCatalog } = await import('@capytorio/core/CapytorioPedia');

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

  // 2. Capypedia catalog includes all public project docs (including full CHANGELOG.md) under 'docs' category right after Guide
  const root = process.cwd();
  const catalog = buildCapytorioPediaCatalog();
  assert.equal(catalog[0]?.id, CAPYPEDIA_ABOUT_ENTRY_ID);
  assert.equal(catalog[1]?.id, CAPYPEDIA_TUTORIALS_ENTRY_ID);
  assert.equal(catalog[2]?.id, CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID);
  assert.equal(catalog[3]?.id, CAPYPEDIA_PERFORMANCE_ENTRY_ID);
  assert.equal(catalog[4]?.id, CAPYPEDIA_BELT_PLANNER_ENTRY_ID);
  assert.equal(catalog[5]?.id, 'simlab');
  assert.equal(catalog[6]?.id, CAPYPEDIA_DOC_README_ENTRY_ID);
  assert.equal(catalog[7]?.id, CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID);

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

  // Verify full CHANGELOG.md parses all release headings without truncation and follows player-friendly standards
  const fullChangelogRaw = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
  const changelogNonEmptyLines = fullChangelogRaw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  assert.equal(changelogNonEmptyLines[0], '# Changelog', 'CHANGELOG.md must start with # Changelog');
  assert.match(
    changelogNonEmptyLines[1] ?? '',
    /^## \[\d+\.\d+\.\d+\] - \d{4}-\d{2}-\d{2}/,
    'CHANGELOG.md must jump directly from # Changelog to the latest release heading with no intro explainer paragraph'
  );
  const changelogTechLeak = fullChangelogRaw.match(
    /(?:[A-Za-z0-9_-]+\.(?:tsx?|mjs|cjs|lua|yml|json|html)\b|feature-[a-z0-9-]+|worker-[a-z0-9-]+|THREE\.[A-Za-z0-9_]+|\b[a-z]+[A-Z][a-zA-Z0-9]+\()/
  );
  assert.equal(
    changelogTechLeak,
    null,
    `CHANGELOG.md must stay player-friendly with zero source filenames or internal code jargon (found: ${changelogTechLeak?.[0] ?? ''})`
  );

  const sanitizedChangelogForPedia = sanitizeProjectDocMarkdown(fullChangelogRaw, {
    repoUrl: CAPYGAME_PUBLIC_REPO_URL,
    docKind: 'changelog',
  });
  assert.equal(
    /\(Est\./i.test(sanitizedChangelogForPedia),
    false,
    'In-game Capypedia Changelog must strip internal (Est. ...) effort estimates'
  );
  const changelogDocSpec = CAPYPEDIA_PROJECT_DOCS.find(
    (doc) => doc.id === CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID
  );
  assert.ok(changelogDocSpec, 'Changelog doc spec must exist');
  assert.equal(
    /effort estimate/i.test(`${changelogDocSpec.subtitle} ${changelogDocSpec.summary}`),
    false,
    'Capypedia Changelog subtitle and summary must not mention Effort Estimates'
  );

  const parsedChangelog = parseProjectDocMarkdown(sanitizedChangelogForPedia);
  const rawReleaseHeadings = fullChangelogRaw.match(/^## \[/gm) ?? [];
  const parsedReleaseHeadings = parsedChangelog.headings.filter((h) => h.level === 2);
  assert.ok(rawReleaseHeadings.length >= 20, 'CHANGELOG.md should contain full multi-release history');
  assert.equal(
    parsedReleaseHeadings.length,
    rawReleaseHeadings.length,
    'Capypedia Changelog parser must preserve every release heading from CHANGELOG.md without truncation'
  );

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
      '[![Code License](https://img.shields.io/badge/Code-CapyBoop_NC--SA_v1.0-0ea5e9)](./LICENSE)',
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

  // 6. UI contract: clickable about-version-label -> Changelog, clickable about-channel-badge, and clickable error-channel-badge
  const pediaViewSrc = fs.readFileSync(
    path.join(root, 'src/capygame/capytorio/ui/CapytorioPediaView.tsx'),
    'utf8'
  );
  assert.ok(
    pediaViewSrc.includes('data-testid="about-version-label"') &&
      pediaViewSrc.includes('jumpTo(CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID)'),
    'CapytorioPediaView must wire about-version-label button to the full Changelog entry'
  );
  assert.ok(
    pediaViewSrc.includes('resolveCapyGameChannelUrl(releaseChannel)') &&
      pediaViewSrc.includes('data-testid="about-channel-badge"'),
    'CapytorioPediaView must wire about-channel-badge to PR preview or clickable GitHub channel link'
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

test('PR Preview Capypedia entry: resolves GitHub repo/URL, parses Human Testing markdown, loads snapshot+live updates, and replaces Live from GitHub with GitHub PR link', async () => {
  // 1. Dynamic GitHub repo & PR URL resolution (zero hardcoded owner)
  assert.deepEqual(
    resolveCapyGameGitHubRepo('/capygame/pull/53/', 'https://example-owner.github.io', ''),
    { owner: 'example-owner', repo: 'capygame' }
  );
  assert.deepEqual(
    resolveCapyGameGitHubRepo('/', 'http://localhost:3000', '?capy_channel=preview&pr=53&pr_repo=my-org/my-repo'),
    { owner: 'my-org', repo: 'my-repo' }
  );
  assert.equal(resolveCapyGameGitHubRepo('/', 'https://capyboop.com', ''), null);
  assert.equal(
    resolveCapyGamePrUrl(53, { owner: 'example-owner', repo: 'capygame' }),
    'https://github.com/example-owner/capygame/pull/53'
  );
  assert.equal(resolveCapyGamePrUrl(null, { owner: 'example-owner', repo: 'capygame' }), null);

  // 2. Markdown parsing lifts Human Testing & Summary, strips comments, preserves nested steps, <details> disclosures & safe links
  const sampleBody = [
    '**Live Preview:** [https://example-owner.github.io/capygame/pull/53/](https://example-owner.github.io/capygame/pull/53/)',
    '<!-- internal comment -->',
    '',
    '## Summary',
    '',
    'Adds an **in-game** PR testing guide inside `Capypedia`.',
    '',
    '## Human Testing',
    '',
    '1. Open **Capypedia** and click the `v1.50.0` or `PR #53` badge.',
    '   - Verify the PR entry opens with the Human Testing section at the top.',
    '   - Verify clicking [GitHub](https://github.com/example-owner/capygame/pull/53) and ignoring [Bad](javascript:alert(1)).',
    '2. Check off step 1, close Capypedia, and reopen it to verify session progress persists.',
    '',
    '### PR Readiness Score: 100%',
    '',
    '<details>',
    '<summary>PR Readiness Checklist</summary>',
    '',
    '- **100%** — **Automated Tests**: Verified cleanly.',
    '',
    '</details>',
    '',
    '<details>',
    '<summary>Modified Files</summary>',
    '',
    '- [CapytorioPediaView.tsx](https://github.com/example-owner/capygame/blob/abc/src/CapytorioPediaView.tsx)',
    '',
    '</details>',
    '',
    '## Verification',
    '',
    '- `npm run lint` passed',
  ].join('\n');

  const parsed = parsePrPreviewMarkdown(sampleBody);
  assert.equal(parsed.livePreviewUrl, 'https://example-owner.github.io/capygame/pull/53/');
  assert.ok(parsed.humanTestingSection, 'Must extract ## Human Testing section');
  assert.equal(parsed.humanTestingSection.heading, 'Human Testing');
  assert.ok(parsed.summarySection, 'Must extract ## Summary section');
  const humanDetailsBlocks = parsed.humanTestingSection.blocks.filter((b) => b.kind === 'details');
  assert.equal(
    humanDetailsBlocks.length,
    2,
    'Must parse both PR Readiness Checklist and trailing Modified Files <details> blocks'
  );
  const readinessDetails = humanDetailsBlocks.find((b) => b.summary === 'PR Readiness Checklist');
  assert.ok(readinessDetails, 'Must parse PR Readiness Checklist <details> block cleanly');
  const modifiedFilesDetails = humanDetailsBlocks.find((b) => b.summary === 'Modified Files');
  assert.ok(
    modifiedFilesDetails,
    'Must parse trailing <details><summary>Modified Files</summary>...</details> block cleanly'
  );
  const modifiedFilesList = modifiedFilesDetails.blocks.find((b) => b.kind === 'list');
  assert.ok(
    modifiedFilesList && modifiedFilesList.kind === 'list' && modifiedFilesList.items.length === 1,
    'Modified Files details block must preserve nested file link list'
  );
  assert.equal(
    parsed.humanTestingSection.blocks.some(
      (b) => b.kind === 'paragraph' && /<\/?(?:details|summary)\b/i.test(b.text)
    ),
    false,
    'Raw <details>/<summary> HTML tags must not leak into paragraph blocks'
  );
  assert.equal(parsed.otherSections.length, 1);
  assert.equal(parsed.otherSections[0].heading, 'Verification');
  const testingList = parsed.humanTestingSection.blocks.find((b) => b.kind === 'list');
  assert.ok(testingList && testingList.kind === 'list');
  assert.equal(testingList.ordered, true);
  assert.equal(testingList.items.length, 2);
  assert.equal(testingList.items[0].subItems.length, 2);

  // 2b. Edge-case disclosures: inline-code `<details>`/`</details>`, ## headings inside details,
  // nested <details>, fenced code containing </details>, and unclosed <details> must never loop or corrupt sections
  const edgeBody = [
    '## Summary',
    '',
    'Rejects bare headings outside `<details>` and parses `<details><summary>Modified Files</summary>...</details>` cleanly.',
    '',
    '<details>',
    '<summary>Modified Files</summary>',
    '',
    '## Nested H2 Heading',
    '',
    '- Mentions inline `</details>` and `<details>` safely.',
    '',
    '```html',
    '</details>',
    '```',
    '',
    '<details>',
    '<summary>Inner Details</summary>',
    '',
    '- Nested item inside inner disclosure',
    '',
    '</details>',
    '',
    '</details>',
    '',
    '## Human Testing',
    '',
    '1. Verify inline `<details>` in Summary does not swallow Human Testing.',
    '',
    '<details>',
    '<summary>Unclosed Section</summary>',
    '',
    '- Still parses without looping.',
  ].join('\n');

  const edgeParsed = parsePrPreviewMarkdown(edgeBody);
  assert.ok(edgeParsed.summarySection, 'Edge body must parse ## Summary');
  assert.ok(
    edgeParsed.humanTestingSection,
    'Inline-code `<details>` in Summary must not swallow ## Human Testing'
  );
  const edgeOuterDetails = edgeParsed.summarySection.blocks.find((b) => b.kind === 'details');
  assert.ok(edgeOuterDetails && edgeOuterDetails.kind === 'details');
  assert.equal(edgeOuterDetails.summary, 'Modified Files');
  assert.ok(
    edgeOuterDetails.blocks.some((b) => b.kind === 'heading' && b.text === 'Nested H2 Heading'),
    '## headings inside <details> must parse cleanly without looping'
  );
  assert.ok(
    edgeOuterDetails.blocks.some((b) => b.kind === 'code' && b.code.includes('</details>')),
    'Fenced code containing </details> must not prematurely close outer <details>'
  );
  const edgeInnerDetails = edgeOuterDetails.blocks.find((b) => b.kind === 'details');
  assert.ok(
    edgeInnerDetails && edgeInnerDetails.kind === 'details' && edgeInnerDetails.summary === 'Inner Details',
    'Nested <details> must parse inside outer <details>'
  );
  const unclosedDetails = edgeParsed.humanTestingSection.blocks.find((b) => b.kind === 'details');
  assert.ok(
    unclosedDetails && unclosedDetails.kind === 'details' && unclosedDetails.summary === 'Unclosed Section',
    'Unclosed <details> must terminate cleanly and preserve inner blocks'
  );

  // Safe inline markdown drops javascript: URLs back to plain text
  const inlineTokens = parsePrInlineMarkdown(testingList.items[0].subItems[1].text);
  assert.ok(
    inlineTokens.some(
      (t) => t.kind === 'link' && t.href === 'https://github.com/example-owner/capygame/pull/53'
    )
  );
  assert.equal(
    inlineTokens.some((t) => t.kind === 'link' && t.href.startsWith('javascript:')),
    false,
    'Inline markdown parser must never emit javascript: links'
  );

  // 3. Session checklist toggle & reset
  resetPrPreviewCacheForTest();
  assert.equal(getCheckedPrTestingSteps(53).size, 0);
  toggleCheckedPrTestingStep(53, 'step-1');
  assert.equal(getCheckedPrTestingSteps(53).has('step-1'), true);
  toggleCheckedPrTestingStep(53, 'step-1');
  assert.equal(getCheckedPrTestingSteps(53).has('step-1'), false);
  toggleCheckedPrTestingStep(53, 'step-2');
  clearCheckedPrTestingSteps(53);
  assert.equal(getCheckedPrTestingSteps(53).size, 0);

  // 4. Payload loader: returns null on stable, loads ./pr-preview.json on PR preview, upgrades from GitHub API when newer
  const stableChannel = resolveCapyGameReleaseChannel('/capygame/', 'https://example-owner.github.io');
  assert.equal(await loadPrPreviewPayload(stableChannel), null);

  const prChannel = resolveCapyGameReleaseChannel('/capygame/pull/53/', 'https://example-owner.github.io');
  let apiCalls = 0;
  const mockFetch = (async (url: string | URL | Request) => {
    const href = String(url);
    if (href.includes('pr-preview.json')) {
      return new Response(
        JSON.stringify({
          number: 53,
          title: 'Snapshot PR title',
          body: '## Human Testing\n\n1. Snapshot step.',
          htmlUrl: 'https://github.com/example-owner/capygame/pull/53',
          repoFullName: 'example-owner/capygame',
          headBranch: 'feat/pr-preview',
          baseBranch: 'main',
          headSha: '1234567890abcdef',
          draft: false,
          updatedAt: '2026-12-03T01:00:00Z',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    apiCalls++;
    return new Response(
      JSON.stringify({
        number: 53,
        title: 'Updated live PR title',
        body: '## Human Testing\n\n1. Updated live step.',
        html_url: 'https://github.com/example-owner/capygame/pull/53',
        head: { ref: 'feat/pr-preview', sha: 'fedcba0987654321' },
        base: { ref: 'main' },
        draft: false,
        updated_at: '2026-12-03T02:00:00Z',
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    resetPrPreviewCacheForTest();
    const initial = await loadPrPreviewPayload(prChannel, {
      fetchImpl: mockFetch,
      repoRef: { owner: 'example-owner', repo: 'capygame' },
    });
    assert.ok(initial);
    assert.equal(initial.source, 'build-snapshot');
    assert.equal(initial.title, 'Snapshot PR title');
    assert.equal(apiCalls, 0, 'Initial snapshot hit should not call GitHub API unless checking live updates');

    const refreshed = await loadPrPreviewPayload(prChannel, {
      fetchImpl: mockFetch,
      repoRef: { owner: 'example-owner', repo: 'capygame' },
      checkLiveUpdate: true,
    });
    assert.ok(refreshed);
    assert.equal(refreshed.source, 'github-api');
    assert.equal(refreshed.title, 'Updated live PR title');
    assert.equal(apiCalls, 1);

    // Offline fallback still preserves build-snapshot when GitHub API fails
    resetPrPreviewCacheForTest();
    const offlineFetch = (async (url: string | URL | Request) => {
      if (String(url).includes('pr-preview.json')) {
        return new Response(
          JSON.stringify({
            number: 53,
            title: 'Offline Snapshot PR',
            body: '## Human Testing\n\n1. Offline step.',
            repoFullName: 'example-owner/capygame',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response('rate limited', { status: 403 });
    }) as typeof fetch;
    const offlineRes = await loadPrPreviewPayload(prChannel, {
      fetchImpl: offlineFetch,
      repoRef: { owner: 'example-owner', repo: 'capygame' },
      checkLiveUpdate: true,
    });
    assert.ok(offlineRes);
    assert.equal(offlineRes.source, 'build-snapshot');
    assert.equal(offlineRes.title, 'Offline Snapshot PR');
  } finally {
    resetPrPreviewCacheForTest();
  }

  // 5. Capypedia catalog includes PR entry at index 1 ONLY when prPreview is active (alongside full Docs/Changelog)
  const defaultCatalog = buildCapytorioPediaCatalog();
  assert.equal(
    defaultCatalog.some((e) => e.id === CAPYPEDIA_PR_PREVIEW_ENTRY_ID),
    false,
    'Stable/default Capypedia catalog must omit PR preview entry'
  );
  const prCatalog = buildCapytorioPediaCatalog({
    prPreview: {
      prNumber: 53,
      badgeLabel: 'PR #53',
      branchLabel: 'PR #53 Preview',
      versionLabel: formatAppVersionLabel(),
      title: 'Add in-game PR testing guide',
      body: sampleBody,
      headBranch: 'feat/pr-preview',
    },
  });
  assert.equal(prCatalog[0]?.id, CAPYPEDIA_ABOUT_ENTRY_ID);
  assert.equal(prCatalog[1]?.id, CAPYPEDIA_PR_PREVIEW_ENTRY_ID);
  assert.equal(prCatalog[1]?.kind, 'pr_preview');
  assert.equal(prCatalog[1]?.category, 'guide');
  assert.equal(prCatalog[1]?.title, 'PR #53');
  assert.ok(prCatalog[1]?.searchText.includes('human testing'));
  assert.ok(
    prCatalog[0]?.relatedEntryIds?.some((rel) => rel.id === CAPYPEDIA_PR_PREVIEW_ENTRY_ID),
    'About entry must link to PR preview entry on PR releases'
  );
  assert.equal(
    getCapytorioPediaEntry(CAPYPEDIA_PR_PREVIEW_ENTRY_ID, prCatalog)?.id,
    CAPYPEDIA_PR_PREVIEW_ENTRY_ID
  );

  // 6. UI contract: PR badge opens CAPYPEDIA_PR_PREVIEW_ENTRY_ID, "Live from GitHub" is replaced by clickable GitHub PR link, and Changelog is accessible from PR view
  const root = process.cwd();
  const pediaViewSrc = fs.readFileSync(
    path.join(root, 'src/capygame/capytorio/ui/CapytorioPediaView.tsx'),
    'utf8'
  );
  const prViewSrc = fs.readFileSync(
    path.join(root, 'src/capygame/components/CapypediaPrPreviewView.tsx'),
    'utf8'
  );
  assert.ok(
    pediaViewSrc.includes('jumpTo(CAPYPEDIA_PR_PREVIEW_ENTRY_ID)'),
    'CapytorioPediaView must wire clickable PR badge to jumpTo(CAPYPEDIA_PR_PREVIEW_ENTRY_ID)'
  );
  assert.ok(
    pediaViewSrc.includes('data-testid="about-open-pr-preview-btn"'),
    'CapytorioPediaView About page must expose PR preview testing quick-open card on PR releases'
  );
  assert.equal(
    prViewSrc.includes('Live from GitHub'),
    false,
    'CapypediaPrPreviewView must replace the static "Live from GitHub" badge with a clickable GitHub PR link'
  );
  assert.ok(
    prViewSrc.includes('data-testid="pr-preview-github-link"') &&
      prViewSrc.includes('href={prUrl}'),
    'CapypediaPrPreviewView must render a clickable GitHub PR link'
  );
  assert.ok(
    prViewSrc.includes('data-testid="pr-preview-open-changelog-btn"') &&
      prViewSrc.includes('CAPYPEDIA_DOC_CHANGELOG_ENTRY_ID'),
    'CapypediaPrPreviewView must link version/Changelog controls directly to the full in-app Changelog'
  );
  assert.ok(
    prViewSrc.includes('data-testid="capypedia-pr-preview-entry"') &&
      prViewSrc.includes('data-testid="pr-preview-human-testing-section"') &&
      prViewSrc.includes('data-testid="pr-preview-details-block"') &&
      prViewSrc.includes('data-testid="pr-preview-refresh-btn"'),
    'CapypediaPrPreviewView must render PR entry, Human Testing checklist section, collapsible details blocks, and Refresh control'
  );
});

test('Capytorio Performance Capypedia entry documents graphics/LOD/diagnostic sections and links from Debug Report modal (without Select All helper bar)', () => {
  const catalog = buildCapytorioPediaCatalog();
  const perfEntry = getCapytorioPediaEntry(CAPYPEDIA_PERFORMANCE_ENTRY_ID, catalog);
  assert.ok(perfEntry, 'Capytorio Performance entry must exist in Capypedia catalog');
  assert.equal(perfEntry?.id, CAPYPEDIA_PERFORMANCE_ENTRY_ID);
  assert.equal(perfEntry?.title, 'Capytorio Performance');
  assert.equal(perfEntry?.category, 'guide');
  assert.ok(
    (perfEntry?.guideSections?.length ?? 0) >= 4,
    'Capytorio Performance entry must contain structured guide sections for graphics, LOD, governor, and diagnostics'
  );
  const allTitles = (perfEntry?.guideSections ?? []).map((s) => s.title).join(' | ');
  assert.ok(allTitles.includes('Graphics Settings'));
  assert.ok(allTitles.includes('Zoom-Out Level of Detail'));
  assert.ok(allTitles.includes('Diagnostic Reports'));

  const root = process.cwd();
  const modalSrc = fs.readFileSync(
    path.join(root, 'src/capygame/components/CapyDebugReportModal.tsx'),
    'utf8'
  );
  const viewSrc = fs.readFileSync(
    path.join(root, 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );
  assert.equal(
    modalSrc.includes('select-all-log-btn') || modalSrc.includes('Select any specific line'),
    false,
    'CapyDebugReportModal must not render the redundant Select All / select-any-line helper bar'
  );
  assert.ok(
    modalSrc.includes('data-testid="open-perf-guide-btn"') &&
      modalSrc.includes('onOpenPerformanceGuide'),
    'CapyDebugReportModal must expose a link button to the Capytorio Performance guide'
  );
  assert.ok(
    viewSrc.includes('openCapytorioPedia(CAPYPEDIA_PERFORMANCE_ENTRY_ID'),
    'CapyGameView must open Capytorio Performance entry in Capypedia from the Debug/Alert modal'
  );
});

test('Wave C: TutorialCatalog registers 5 new mastery autopilots, 3D Organs Explorer tour, declarative goalId steps & remains zero-import', () => {
  const catalogSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/capygame/engine/TutorialCatalog.ts'),
    'utf8'
  );
  assert.equal(
    /^\s*import\s/m.test(catalogSrc),
    false,
    'TutorialCatalog.ts must remain 100% zero-import for cold-boot chunk isolation'
  );

  const capIds = new Set(CAPYTORIO_TUTORIALS.map((t) => t.id));
  for (const id of [
    'capytorio_circuits_autopilot',
    'capytorio_defense_vehicles_autopilot',
    'capytorio_quality_beacons_autopilot',
    'capytorio_advanced_rail_autopilot',
    'capytorio_blueprints_planning_autopilot',
  ]) {
    assert.ok(capIds.has(id), `Missing Wave C Capytorio autopilot tutorial: ${id}`);
  }

  const otherIds = new Set(CAPYGAME_OTHER_TUTORIALS.map((t) => t.id));
  assert.ok(otherIds.has('capybara_organs_tour'), 'Missing 3D Capybara Organs Explorer tour');

  for (const tourId of [
    'cosmic_tour',
    'sanctuary_basics',
    'capytorio_basics',
    'capybara_organs_tour',
  ]) {
    const tut = getTutorialById(tourId);
    assert.ok(tut, `Missing interactive tour: ${tourId}`);
    const goalSteps = tut!.steps.filter((s) => Boolean(s.goalId && s.goalLabel));
    assert.ok(
      goalSteps.length >= 3,
      `Expected >= 3 declarative goal-verified steps in ${tourId}, got ${goalSteps.length}`
    );
  }
});



