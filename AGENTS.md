# Agent Instructions & Operational Playbook -- CapyGame

**CapyGame** is a standalone hardware-accelerated 3D multi-scale universe simulator, sandbox world builder, and multiphysics mini-game archipelago built at the repository root (`src/`, `public/`, `scripts/`, `worker/`).

---

## 1. The Golden Invariants (Non-Negotiable Guardrails)

1. **Never merge without explicit approval**: Never merge a pull request or push directly to `main` without explicit confirmation and approval from the user. Always `git fetch origin main` before branching and verify `gh pr view <num> --json mergeable,mergeStateStatus` after pushing.
2. **Never use root-relative asset URLs**: Never use `/assets/...` URLs in code or CSS. Always use relative `./assets/...` and maintain `base: './'` in [`vite.config.ts`](./vite.config.ts) so bundles resolve cleanly across GitHub Pages root (`/`), `/beta/`, and PR previews (`/pull/<number>/`).
3. **Strict documentation maintenance, zero emojis & no ASCII art**: Never include emojis or ASCII art / box-drawing diagrams in repository markdown files (`.md`). Prefer concise bullet hierarchies, compact tables, GitHub Flavored Markdown alerts, or Mermaid diagrams. Keep [`README.md`](./README.md), [`GAME.md`](./GAME.md), [`CAPYTORIO.md`](./CAPYTORIO.md), [`TESTING.md`](./TESTING.md), [`TODO.md`](./TODO.md), [`CONTRIBUTING.md`](./CONTRIBUTING.md), [`SUPPORT.md`](./SUPPORT.md), [`SECURITY.md`](./SECURITY.md), [`docs/ANDROID_PLAY_STORE.md`](./docs/ANDROID_PLAY_STORE.md), and the private dev roadmap [`docs/ai/roadmap-and-prompts.md`](./docs/ai/roadmap-and-prompts.md) synchronized with code reality.
4. **Off-thread Wasm physics & transferable buffers**: Heavy rigid-body and swept-CCD stepping must execute in [`src/capygame/engine/physics/physics.worker.ts`](./src/capygame/engine/physics/physics.worker.ts) via `SharedArrayBuffer` or zero-allocation transferable `Float32Array` buffers.
5. **Zero per-frame allocations in hot paths**: Never instantiate `THREE.Vector3`, `THREE.Matrix4`, `THREE.Color`, objects, or arrays inside `requestAnimationFrame` loops, `PlayStyleManager.tick()`, or GPU particle/physics substeps. Reuse module-scoped scratch structs and typed arrays (`Float32Array`).
6. **Never leave completed items in `TODO.md`**: Remove completed tasks from [`TODO.md`](./TODO.md) immediately rather than checking them off with `[x]`.
7. **Clear status updates & mobile-friendly formatting**: Give concise live status updates explaining what is being inspected or modified and why (include complexity and ETA for multi-step work). Prefer structured bullet lists over wide multi-column tables in chat and docs so content reads cleanly on mobile screens.
8. **Verify builds, modular unit tests, Play Store preflight & clean-room mirror before finishing**: Add or update unit tests for code changes. During local iteration, run targeted tests (`npm run test:changed`, `npm run test:unit:capytorio`, `npm run test:unit:core`, or `npm run test:unit:universe`). Before opening or updating PRs, run `npm run lint` and `npm run test:changed` (or full `npm run test:unit` for cross-cutting changes) concurrently, followed by `npm run build:vite` (avoids running `tsc` twice), `npm run verify:playstore`, and `node scripts/rebrand-persona.mjs --dry-run` (GitHub Actions CI always runs the complete 30-suite `npm run test:unit`). Keep `package-lock.json` synchronized as the single lockfile (never leave `bun.lock` behind, and never downgrade `version` or drop `"license"`).
9. **Node.js 22 unit-test event-loop hygiene**: Any browser API that keeps Node.js 22's event loop alive when `globalThis.window` is mocked in unit tests (`BroadcastChannel`, `setInterval`, `setTimeout`, `MessageChannel`) MUST call `.unref?.()` and/or be explicitly closed in a `finally` block (e.g., `ProgressionService.resetMultiTabSyncStateForTest()`) so `npm run test:unit` and CI never hang after tests pass.
10. **SemVer & `CHANGELOG.md` synchronization**: For every non-doc code change, bump `package.json`, `package-lock.json`, `src/capygame/config/appVersion.ts`, `vite.config.ts`, and `twa-manifest.json` (`appVersionName` and `appVersionCode`) using SemVer (`patch` for fixes/perf/CI, `minor` for new features, `major` only when explicitly requested) and add a concise `## [X.Y.Z] - YYYY-MM-DD` entry at the top of `CHANGELOG.md` before running verification commands. Keep every changelog bullet to 1--3 short plain-English sentences describing what changed and its benefit for players or maintainers—leave filenames, internal symbols, and implementation details in the PR description. Once the PR number is assigned (or when linking merged PRs), include a clickable PR link on the heading as `## [X.Y.Z] - YYYY-MM-DD ([#<pr-number>](https://github.com/shthed/capygame/pull/<pr-number>))` (`publish-capyboop.yml` and `scripts/rebrand-persona.mjs` automatically remap every PR and commit link in `CHANGELOG.md` to its matching live `capyboop/capygame` commit URL during mirror publish, while offline `--dry-run` safely strips unmapped private URLs back to plain labels).
11. **Cold-boot lazy chunk isolation, multi-tab save safety & cloud/privacy hygiene**:
    - Never allow `dist/index.html` to eagerly preload `vendor-three`, `feature-universe`, `feature-capytorio*`, or `accounts.google.com/gsi/client`. Keep shared non-Three modules in `capy-shared-core`, keep `TutorialCatalog.ts` isolated in `capy-tutorial-catalog`, keep every non-vendor feature chunk `<= 500 KB`, and verify shared modals (`CapySettingsModal`, `CapyFeedbackModal`, `CapyAboutModal`) never statically import `feature-capytorio-*` chunks.
    - Route all local progression/settings writes through `ProgressionService`'s optimistic multi-tab revision guard (`capy_game_save_meta_v1`) and call `ProgressionService.markLocalStateDirty()` on local Capytorio mutations so stale tabs never overwrite newer saves or resurrect deleted saves on `pagehide`/`visibilitychange`.
    - Document every new `localStorage`, `sessionStorage`, or cookie key in Section 2 of `public/privacy.html`.
    - Keep Google Drive OAuth access tokens (`drive.file` scope via `VITE_GOOGLE_CLIENT_ID`, zero Firebase SDK or Google API keys) strictly in JavaScript memory (never `localStorage`/`sessionStorage`), revoke/clear tokens on sign-out or HTTP 401 expiry, and require explicit in-app confirmation before any save overwrite, restore, or deletion.
12. **Clean-room mirror (`capyboop/capygame`), license & attribution hygiene**:
    - CapyGame source code is **source-available for noncommercial use** under **`PolyForm-Noncommercial-1.0.0`** ([`LICENSE`](./LICENSE)) and original creative assets are **`CC BY-NC-SA 4.0`** ([`ASSETS_LICENSE.md`](./ASSETS_LICENSE.md)). Never mislabel CapyGame as "open-source software" in UI or docs, and preserve `frankh/factorio-mapgen` (`MIT`) and Wube Software non-affiliation notices in [`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md).
    - Wrap dev-only docs or test assertions referencing excluded dev workflows (`deploy-cloudflare.yml`, `open-pr.yml`, `cleanup-closed-pr.yml`, `publish-capyboop.yml`) inside `<!-- capy-dev-only:start --> ... <!-- capy-dev-only:end -->` (Markdown) or `/* capy-dev-only:start */ ... /* capy-dev-only:end */` (code) so `rebrand-persona.mjs` exports zero-leak clean builds to `capyboop/capygame`.
13. **Bot-authored PRs, version-free PR titles, top preview links, modified-file links, human testing steps & right-sized execution**:
    - Always open and update AI-authored pull requests as `github-actions[bot]` via `gh workflow run open-pr.yml -f head=<branch> -f base=main -f title="..." -f body="..."` (pass `-f base=<parent-branch>` for stacked PRs; default `-f draft=true` followed by `gh pr ready <number>` once verified so `deploy-branch.yml` CI checks trigger) rather than `gh pr create`, so the human repository owner can review and approve PRs natively on GitHub.
    - Always keep the PR description updated with a clickable **Live Preview** link (`**Live Preview:** [https://shthed.github.io/capygame/pull/<pr-number>/](https://shthed.github.io/capygame/pull/<pr-number>/)`) at the very top of the body (update the PR body via `open-pr.yml` as soon as `<pr-number>` is assigned, and keep the preview link, summary, modified-file links, and testing instructions synchronized on every push).
    - Always include clickable GitHub links (`https://github.com/shthed/capygame/blob/<head-sha>/<path>`) to **all modified files** in the PR summary (e.g., a concise `### Modified Files` list under `## Summary`), refreshing the commit SHA and file list on every follow-up push.
    - Always include (and keep updated on every push) a concise **`## Human Testing`** section in every PR description with a brief, concrete description of how a human tester can actually verify the issue or feature (exact mode/screen, inputs/steps, and expected visual or behavioral result).
    - Never include version numbers (such as `(v1.22.1)`) in PR titles so titles never go stale across rebases or merges, while continuing to bump SemVer across all 5 version files and `CHANGELOG.md` inside the commit per Rule 10.
    - **Task sizing**: Handle focused UI changes, bugfixes, docs, and CI updates directly in a single agent (~4–6 min to verified PR + live preview). Reserve `/teamwork` for large, multi-subsystem architectural refactors (e.g., major new gameplay engines or multi-planet milestones).

---

## 2. Repository Structure

| Subsystem | Location | Scope |
| :--- | :--- | :--- |
| **React Shell, HUD & Unified Capypedia** | `src/App.tsx`, `src/capygame/components/CapyGameView.tsx`, `CapytorioPediaView.tsx`, `CapySettingsModal.tsx`, `CapySaveSyncPanel.tsx`, `hud/CapySaveConflictBanner.tsx`, `CapyFeedbackModal.tsx` | Floating pill top bar, 3-mode switcher (`Infinite Zoom`, `Forest Games`, `Capytorio`), lazy engine & modal loaders, unified **Capypedia 2.0** (About + clickable version/PR badges + Tutorials + lazy Project Docs/Changelog + in-game PR Preview & Human Testing guide + 10-pack Lua catalog), Scale Atlas, Cosmic Optics, Basic/Advanced Settings, Multi-Tab Save Conflict Banner, Save Backup & Cloud Sync |
| **3D World, Universe & Capytorio Engine** | `src/capygame/engine/*.ts`, `src/capygame/engine/capytorio/*.ts`, `src/capygame/components/capytorio/*.ts(x)`, `public/data/capytorio/*.lua` | 3 standalone modes (pure `10^+30 m` to `10^-35 m` Infinite Zoom, unified bridgeless Forest island, Capytorio factory with Factorio 2.1.26 10-pack Lua catalog, 5-planet Space Age WASM mapgen & interplanetary UFO orbital flight, multi-surface spine, Electric/Fluid/Heat/Nuclear/Quality/Circuit/Bot networks, 16-direction & elevated railways, trains & drivable vehicles, persistent felled rolling trees & non-lethal Meadow Sausage Dogs + turrets, Free Build Mode, Move-to-Ghost, Starter & Coal Power Autopilot Tutorials, unified Inventory/Crafting, mobile long-press Capypedia, contextual Help), biomechanical 2-bone Capybara skeletal IK & 3D internal biology explorer, lazy `ForestDistrictBuilders` & `ForestMicroDioramaBuilder`, 4-tier 60 FPS Capybara LOD, GLSL shaders, deep-link URL hash & window-state routing (`UrlHashRoute.ts`, `WindowUiState.ts`) |
| **Hardware WebGL2 GPU & VFX** | `src/capygame/engine/gpu/*.ts` | Standardized WebGL2 renderer, Sobel tangent-space PBR synthesizer, PMREM IBL, texel-snapped shadow cascade, `EffectComposer` Bloom/SSAO/DoF/CAS, SoA `InstancedMesh` VFX |
| **Multiphysics Engine** | `src/capygame/engine/physics/*.ts` | `@dimforge/rapier3d-compat` Wasm worker, `ContiguousWorldTopology` unified Forest island & Capytorio terrain, XPBD soft-body pads, shallow-water buoyancy |
| **Audio, Progression, Multi-Tab Sync & Cloud** | `src/capygame/services/*.ts`, `src/services/*.ts` | 3-bus studio Web Audio synthesizer (`AudioService.ts`, `AudioSynthesisMath.ts`), full-profile `capygame-save-bundle-v2`, `v7` Capytorio saves with two-phase IndexedDB overflow (`FactoryIndexedDbStore.ts`) & optimistic multi-tab `capy_game_save_meta_v1` revision guard (`ProgressionService.ts`, `SaveSyncMath.ts`), privacy-first cookieless gameplay analytics (`AnalyticsService.ts`), lazy-loaded GIS Google Drive sync (`CloudSyncService.ts`), Android Play Games bridge & hardware Back sentinel (`NativeBridge.ts`), offline PWA service worker (`public/sw.js` `v3`) |
| **Cloudflare Worker Feedback & Analytics** | `worker/index.ts`, `worker/feedbackProtocol.ts`, `wrangler.jsonc` | Stateless `POST /api/feedback` relay with isolated `FEEDBACK_RATE_LIMITER` (`namespace_id: "2001"`) creating anonymous issues on `capyboop/capygame`, plus cookieless `POST /api/analytics` Workers Analytics Engine ingestion (`capygame_events`) |
| **E2E, Play Store, CI & Clean Mirror** | `scripts/*.mjs`, `.github/workflows/*.yml`, `twa-manifest.json`, `public/.well-known/assetlinks.json` | Play Store & cold-boot preflight (`verify-playstore-readiness.mjs`), smart changed-file test runner (`test-changed.mjs`), clean-room mirror export (`rebrand-persona.mjs`), headless Playwright 3D E2E (`test-capygame.mjs`), PWA offline test (`test-pwa-offline.mjs`), bot-authored PRs (`open-pr.yml`), Pages `/beta/` & `/pull/<N>/` previews (`deploy-branch.yml`), Cloudflare deploy (`deploy-cloudflare.yml`) |

---

## 3. Build & Verification Commands

From the repository root:

```bash
npm ci                                  # Clean dependency install
npm run lint                            # Strict TypeScript check (tsc -p tsconfig.json --noEmit)
npm run test:changed                    # Fast modular runner: executes only unit suites matching git-changed files
npm run test:unit:core                  # Core services, analytics/worker, biomechanics & physics unit suites (6 suites)
npm run test:unit:universe              # Universe, anatomy explorer, forest, GPU math, routing & tutorial catalog suites (8 suites)
npm run test:unit:capytorio             # Capytorio factory, schema, phase0b, heat/quality, circuits/bots, railways/vehicles, fallen trees/dogs, sausage dogs, logistics, electric/fluid, mapgen, tutorial planner core, inventory & single random-seed tutorials (16 suites; override via CAPY_TUTORIAL_SEED=<N>)
npm run test:unit                       # Full deterministic unit suite (all 30 suites; single random-seed tutorials by default)
npm run test:unit:tutorial:soak         # Opt-in 25-seed + 5-preset starter & coal power tutorial soak (CAPY_TUTORIAL_FULL_SEEDS=1)
npm run test:unit:tutorial:soak:fast    # Fast parallel 100-seed tutorial soak (default preset; 95% one-sided CI >= 97.0%)
npm run test:unit:tutorial:soak300      # Parallel 300-seed tutorial soak (95% one-sided CI >= 99.0%)
npm run test:unit:tutorial:soak1000     # Opt-in full parallel 1,000-seed tutorial soak (95% one-sided CI >= 99.7%)
npm run build:vite                      # Compile production bundle into dist/ without duplicate tsc (after npm run lint)
npm run build                           # Full tsc + vite production build into dist/
npm run verify:playstore                # Validate TWA/PWA manifests, SEO crawler files (robots.txt/sitemap.xml), assets, <=500 KB chunk budgets & cold-boot preload diet
npm run analytics:report                # Query Cloudflare Workers Analytics Engine (capygame_events) SQL summary (--days=7|30|90)
node scripts/rebrand-persona.mjs --dry-run # Verify clean-room public mirror export with zero persona leaks
npm run dev                             # Start Vite dev server on http://localhost:3000
npm run preview                         # Serve dist/ on http://localhost:3000
npm run test:game                       # Run full Playwright 3D E2E test suite
npm run test:pwa                        # Run offline PWA & Service Worker verification
npm run gallery:capture                 # Capture 3D district showcase screenshots
npm run gallery:capture:zoom            # Capture all 27 logarithmic universe scale screenshots
```

---

## 4. Pull Request Workflow

After local verification passes (`npm run lint` + `npm run test:changed` or `npm run test:unit`, `npm run build:vite`, `npm run verify:playstore`, and `node scripts/rebrand-persona.mjs --dry-run`), push your branch and open or update the PR as `github-actions[bot]`:

```bash
gh workflow run open-pr.yml \
  -f head=<branch> \
  -f base=main \
  -f title="<type>: <concise summary without version numbers>" \
  -f body="<markdown summary>" \
  -f draft=true
```

- Pass `-f base=<parent-branch>` for stacked PRs and optional `-f labels="label1,label2"` when needed.
- Because `GITHUB_TOKEN` PR creation does not emit `pull_request: opened`, leave `draft=true` when opening a PR, immediately update the PR description via `open-pr.yml` to place the clickable **Live Preview** link (`https://shthed.github.io/capygame/pull/<pr-number>/`) at the very top once `<pr-number>` is created and include a concise `## Human Testing` section explaining how to manually verify the change, and run `gh pr ready <pr-number>` once verified so `deploy-branch.yml` CI runs automatically and deploys a live preview to `https://shthed.github.io/capygame/pull/<pr-number>/` (and pushes to `beta` deploy to `/capygame/beta/`).
- Wait for `gh pr checks <pr-number>` (`Build & Test` and `Deploy to GitHub Pages`) to pass green, then share both the clickable PR URL and live preview URL when requesting user approval.
- Re-running `open-pr.yml` with the same `head` and `base` updates the existing open PR title, body (preserved if empty), and labels idempotently — always keep the top **Live Preview** link, summary (with clickable links to all modified files), and `## Human Testing` steps current after any follow-up commits.
