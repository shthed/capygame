# AI Agent Operational Playbook — CapyGame

**CapyGame** is a standalone hardware-accelerated 3D multi-scale universe simulator, sandbox world builder, and multiphysics mini-game archipelago at the repo root (`src/`, `public/`, `scripts/`, `worker/`), hosted at [github.com/shthed/capygame](https://github.com/shthed/capygame) (production at [capyboop.com](https://capyboop.com/), previews at [shthed.github.io/capygame](https://shthed.github.io/capygame/)). This file is auto-loaded every AI turn—keep it concise (`< 16 KB`) so zero rules are ever truncated.

- **Private AI Specs**: [`docs/ai/pr-readiness.md`](./docs/ai/pr-readiness.md) | [`docs/ai/test-design.md`](./docs/ai/test-design.md) | [`docs/ai/capytorio-factory-planning.md`](./docs/ai/capytorio-factory-planning.md) | [`docs/ai/roadmap-and-prompts.md`](./docs/ai/roadmap-and-prompts.md).

---

## 1. AI Golden Invariants (Non-Negotiable Agent Guardrails)

1. **Bot-only GitHub actions & strict `100%` AI auto-approve / auto-merge**:
   - Execute all AI PRs, reviews, merges, and post-merge dispatches strictly as `github-actions[bot]` via `GITHUB_TOKEN` ([`open-pr.yml`](./.github/workflows/open-pr.yml), [`pr-review-gate.yml`](./.github/workflows/pr-review-gate.yml))—never run `gh pr create`, `gh pr review`, or `gh pr merge` as `shthed` (`shthed` is human Owner-only).
   - **Auto-approve & auto-merge at `100%`**: Do NOT wait for human approval on `100%`-ready PRs unless human intervention is required (Major UI overhauls, breaking migrations, secrets/Play Store/Cloudflare console actions, or explicit Owner hold—apply `review:owner-required`). All other PRs squash-merge via `pr-review-gate.yml` once `### PR Readiness Score: 100%`, `review:ai-approved` on HEAD, green `Build & Test`, and zero holds pass.
   - Never push to `main`; always `git fetch --all --prune` before branching off `origin/main` (or parent branch) and verify `MERGEABLE` via `gh pr view <num> --json mergeable,mergeStateStatus`.
2. **Never use root-relative asset URLs**: Never use `/assets/...` in code or CSS. Always use relative `./assets/...` and keep `base: './'` in [`vite.config.ts`](./vite.config.ts) so bundles work across GitHub Pages root (`/`), `/beta/`, and PR previews (`/pull/<number>/`).
3. **Doc hygiene, living docs & `TODO.md` discipline**:
   - Zero emojis and zero box-drawing ASCII art in `.md` files; verify symbol/file names before documenting (avoid unpinned `#L...` line numbers).
   - Remove completed tasks from [`TODO.md`](./TODO.md) immediately instead of checking `[x]`.
   - Whenever the Owner sets a rule or we make a process/design decision, update living docs (`AGENTS.md`, `docs/ai/*`, or subsystem guides) immediately.
   - Sync [`README.md`](./README.md), [`GAME.md`](./GAME.md), [`CAPYTORIO.md`](./CAPYTORIO.md), [`TESTING.md`](./TESTING.md), [`TODO.md`](./TODO.md), [`CONTRIBUTING.md`](./CONTRIBUTING.md), [`SUPPORT.md`](./SUPPORT.md), [`SECURITY.md`](./SECURITY.md), [`docs/ANDROID_PLAY_STORE.md`](./docs/ANDROID_PLAY_STORE.md), and [`docs/ai/roadmap-and-prompts.md`](./docs/ai/roadmap-and-prompts.md) whenever behavior or architecture changes.
4. **Off-thread Wasm physics & zero per-frame allocations**:
   - Run heavy rigid-body and swept-CCD stepping in [`src/capygame/engine/physics/physics.worker.ts`](./src/capygame/engine/physics/physics.worker.ts) via `SharedArrayBuffer` or zero-allocation transferable `Float32Array` buffers.
   - Never allocate `THREE.Vector3`, `THREE.Matrix4`, `THREE.Color`, objects, or arrays inside `requestAnimationFrame`, `PlayStyleManager.tick()`, or GPU/physics substeps; reuse module-scoped scratch structs and `Float32Array`.
5. **Visible status updates, early screenshots, `100%` PR Readiness Score & mobile-first formatting**:
   - Give concise present-participle updates ("Inspecting...", "Verifying...", "Updating...") stating what changed and why. Use compact bullet lists (`<= 2`-column narrow tables only).
   - **Fast visual feedback**: For visual/UI/3D changes on hardware-GPU PCs, capture a quick local screenshot, inspect it (`view_file`), and share early.
   - Place `### PR Readiness Score: <N>%` after `## Human Testing` with `<details><summary>PR Readiness Checklist</summary>...</details>` (blank lines inside tags, `- **100%** — **<Criterion>**: <summary>`), brief rationale (`- [ ]` only when `< 100%`), and trailing `<details><summary>Modified Files</summary>...</details>`. Spec: [`docs/ai/pr-readiness.md`](./docs/ai/pr-readiness.md).
6. **Sync live GitHub state (and whiteboard in studio mode) & closing summary**:
   - Check live GitHub (`gh pr list --state open`, `gh run list`, active PR checks/comments) at task start and before handoffs/releases. If `~/.gemini/WHITEBOARD.md` exists, read it and update only your role section with a UTC timestamp (skip in isolated cloud VMs).
   - Close reports/handoffs/reviews with **Needs Your Testing / Approval** listing clickable pending items (or confirming nothing is blocked). Use `/grill-me` (`ask_question`, recommended first) for design questions and repeat open questions at the end.
7. **Clickable links everywhere, zero cross-repo `capyboop/capygame` leaks & session attribution**:
   - Format all web URLs/domains as `[Label](https://...)` (never backticked).
   - **Committed `.md` files**: use relative links (`./FILE.md`) except `CHANGELOG.md` PR headings remapped by `rebrand-persona.mjs`.
   - **GitHub PRs, Issues, comments & chat**: ALWAYS use full `https://github.com/shthed/capygame/...` URLs (SHA-pinned `blob/<sha>/...` for files, `[#NNN — PR Title](https://github.com/shthed/capygame/pull/NNN)`)—never relative `./` or `../../` links.
   - **Critical persona guardrail**: Inside `shthed/capygame` PRs, issues, comments, and commits, NEVER write live `https://github.com/capyboop/capygame/issues/N` (`/pull/N`) URLs or `capyboop/capygame#N` shorthand—write plain text like `` `capyboop/capygame` public issue 3 ``.
   - **Agent/session links**: Locally link agents as `` `[<Agent>](conversation://<id>)` ``. On GitHub PRs, Issues, and comments, ALWAYS link the session as `[Session <short-id>](https://antigravity.google.com/remote/<session-uuid>?project=ec566d37-5975-45ad-93ae-80e6e32daaa5)`. Keep committed docs free of ephemeral session UUIDs.
8. **Verify builds, modular tests, event-loop hygiene, Play Store preflight & mirror**:
   - Add/update unit tests (`test:changed`, `test:unit:fast`, `test:unit:capytorio`, `test:unit:core`, `test:unit:universe`). Run `npm run lint` + `npm run test:changed` (or `test:unit`), `npm run build:vite`, `npm run verify:playstore`, and `node scripts/rebrand-persona.mjs --dry-run` before PRs; CI runs fast `npm run test:ci`. Keep `package-lock.json` as the single lockfile (never leave `bun.lock`, downgrade `version`, or drop `"license"`).
   - **Hardware-GPU live browser tests only**: Run full WebGL E2E/gallery sweeps (`npm run test:game`, gallery captures) only on local hardware-GPU PCs—skip slow CPU SwiftShader sweeps in GPU-less cloud VMs.
   - **Node.js 22 event-loop hygiene**: Any mocked-browser API keeping Node 22 alive (`BroadcastChannel`, `setInterval`, `setTimeout`, `MessageChannel`) MUST call `.unref?.()` and/or close in `finally` (e.g., `ProgressionService.resetMultiTabSyncStateForTest()`).
9. **SemVer & player-friendly `CHANGELOG.md` sync**:
   - On every non-doc change, bump `package.json`, `package-lock.json`, `src/capygame/config/appVersion.ts`, `vite.config.ts`, and `twa-manifest.json` (`appVersionName`/`appVersionCode`) via SemVer (`patch` fixes/perf/CI, `minor` features, `major` only if requested).
   - Add `## [X.Y.Z] - YYYY-MM-DD ([#<num>](https://github.com/shthed/capygame/pull/<num>))` directly under `# Changelog` (no intro). Write player-focused bullets with `**Bold topic lead-ins:**` explaining what changed, why, and what players should know—expand large releases with relative links to public docs (`./CAPYTORIO.md`, `./GAME.md`, etc.), omit source filenames/code jargon, keep internal/CI/test notes brief, and end bullets with `*(Est. ~... by hand / ~... AI)*` (auto-stripped on `capyboop/capygame` & Capypedia; spec: [`docs/ai/pr-readiness.md`](./docs/ai/pr-readiness.md)).
10. **Cold-boot lazy chunk isolation, multi-tab save safety & cloud/privacy hygiene**:
    - Never eagerly preload `vendor-three`, `feature-universe`, `feature-capytorio*`, or `accounts.google.com/gsi/client` in `dist/index.html`. Keep shared non-Three code in `capy-shared-core`, isolate `TutorialCatalog.ts` in `capy-tutorial-catalog`, keep non-vendor chunks `<= 500 KB`, and keep shared modals (`CapySettingsModal`, `CapyFeedbackModal`, `CapyAboutModal`) free of static `feature-capytorio-*` imports.
    - Route local progression/settings writes through `ProgressionService`'s multi-tab guard (`capy_game_save_meta_v1`) and call `ProgressionService.markLocalStateDirty()` on Capytorio mutations. Document new `localStorage`/`sessionStorage`/cookie keys in Section 2 of `public/privacy.html`.
    - Keep Google Drive OAuth tokens (`drive.file` via `VITE_GOOGLE_CLIENT_ID`, zero Firebase SDK/API keys) strictly in JS memory, clear on sign-out/401, and require explicit in-app confirmation before save overwrite/restore/deletion.
    - Serve unhashed `public/data/*` network-first in `public/sw.js` and cache-bust manifest fetches with `?v=` + `schemaVersion`.
11. **Clean-room mirror (`capyboop/capygame`), license & attribution hygiene**:
    - Code is **source-available noncommercial share-alike** (`CapyBoop Games Noncommercial Share-Alike License v1.0`, `SEE LICENSE IN LICENSE`, [`LICENSE`](./LICENSE)); creative assets are `CC BY-NC-SA 4.0` ([`ASSETS_LICENSE.md`](./ASSETS_LICENSE.md)). Never mislabel as "open-source software", and preserve `frankh/factorio-mapgen` (`MIT`) and Wube non-affiliation notices in [`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md).
    - Wrap dev-only docs/tests referencing excluded workflows (`deploy-cloudflare.yml`, `open-pr.yml`, `pr-review-gate.yml`, `cleanup-closed-pr.yml`, `publish-capyboop.yml`, `comment-capyboop-issue.yml`) inside `<!-- capy-dev-only:start --> ... <!-- capy-dev-only:end -->` or `/* capy-dev-only:start */ ... /* capy-dev-only:end */`.

---

## 2. Token Efficiency & Context Discipline

- **On-Demand Loading**: Load only the subsystem guide (`GAME.md`, `CAPYTORIO.md`, `TESTING.md`, `docs/ANDROID_PLAY_STORE.md`) needed—never all upfront.
- **Search Before Sliced Reads**: Run `rg` first, then `view_file` narrow ranges (`<= 150` lines). Batch independent reads/edits in parallel.
- **Subagent Sizing**: Delegate 5+-file surveys and independent PR reviews to `research` subagents (`Model: 'inherit'`, `Workspace: 'inherit'`); do 1--3 lookups directly. Reserve `/teamwork` for large multi-subsystem refactors.

---

## 3. Repository Structure

- **Shell, HUD & Capypedia** (`src/App.tsx`, `src/capygame/components/*`): 3-mode switcher (`Infinite Zoom`, `Forest Games`, `Capytorio`), lazy loaders, Capypedia 2.0 (About, Tutorials, lazy Docs/Changelog, PR Preview, 10-pack Lua catalog), Scale Atlas, Settings, Multi-Tab Banner, Cloud Sync.
- **3D World, Universe, Forest & Capytorio** (`src/capygame/engine/*`, `universe/*`, `forest/*`, `capytorio/*`, `public/data/capytorio/*.lua`): `10^+30 m` to `10^-35 m` Infinite Zoom, Forest island, Capytorio (Factorio 2.1.26 Lua catalog, 5-planet WASM mapgen, UFO flight, multi-surface spine, Electric/Fluid/Heat/Nuclear/Quality/Circuit/Bot networks, 16-dir/elevated rails & vehicles, rolling trees, Sausage Dogs, Living Bio-World, Autopilot Tutorials), 2-bone IK & anatomy, 4-tier LOD, URL/window state (`UrlHashRoute.ts`, `WindowUiState.ts`).
- **WebGL2 GPU & Physics** (`src/capygame/engine/gpu/*`, `physics/*`): WebGL2 renderer, Sobel PBR, PMREM IBL, texel-snapped shadows, Bloom/SSAO/DoF/CAS, SoA `InstancedMesh` VFX, `@dimforge/rapier3d-compat` Wasm worker, `ContiguousWorldTopology`, XPBD pads, buoyancy.
- **Audio, Saves & Cloud** (`src/capygame/services/*`, `src/services/*`): 3-bus Web Audio synth, `capygame-save-bundle-v2`, `CapytorioSaveEnvelope v2` + IndexedDB (`FactoryIndexedDbStore.ts`) + multi-tab guard (`ProgressionService.ts`), privacy-first analytics (`AnalyticsService.ts`, `GameAnalyticsService.ts`), memory-only GIS Drive sync (`CloudSyncService.ts`), Play Games bridge (`NativeBridge.ts`), offline SW (`public/sw.js`).
- **Worker, E2E & CI** (`worker/*`, `wrangler.jsonc`, `scripts/*.mjs`, `.github/workflows/*.yml`, `twa-manifest.json`): `/api/feedback` & `/api/analytics`, Play Store preflight (`verify-playstore-readiness.mjs`), `run-unit-tests.mjs` + `test-changed.mjs`, mirror (`rebrand-persona.mjs`), Playwright E2E/PWA, bot PRs (`open-pr.yml`), review gate (`pr-review-gate.yml`), Pages (`deploy-branch.yml`), Cloudflare (`deploy-cloudflare.yml`).

---

## 4. Build & Verification Commands

- **Build / Lint**: `npm ci` | `npm run lint` | `npm run build:vite` | `npm run build` | `npm run dev` | `npm run preview`.
- **Unit Tests**: `npm run test:ci` | `npm run test:changed` | `npm run test:unit:fast` | `npm run test:unit:core` | `npm run test:unit:universe` | `npm run test:unit:capytorio` (`CAPY_TUTORIAL_SEED=<N>`) | `npm run test:unit`.
- **Soaks**: `npm run test:unit:tutorial:soak` | `npm run test:unit:tutorial:soak:fast` | `npm run test:unit:tutorial:soak300` | `npm run test:unit:tutorial:soak1000`.
- **Preflight / Mirror / Analytics**: `npm run verify:playstore` | `node scripts/rebrand-persona.mjs --dry-run` | `npm run analytics:report` (`--days=7|30|90`).
- **E2E / Gallery**: `npm run test:game` | `npm run test:pwa` | `npm run gallery:capture` | `npm run gallery:capture:capytorio` (`--only=<id>`) | `npm run gallery:capture:zoom`.

---

## 5. Pull Request Workflow & Auto-Merge Gate

Full checklist & gate spec: [`docs/ai/pr-readiness.md`](./docs/ai/pr-readiness.md). Push your branch and open/update via `github-actions[bot]`:

```bash
gh workflow run open-pr.yml -f head=<branch> -f base=main -f title="<type>: <summary without version numbers>" -f body="<markdown>" -f draft=true
```

- **Titles & Labels**: Never include version numbers (e.g. `(v1.22.1)`) in PR titles (bump SemVer + `CHANGELOG.md` per Rule 9). Pass `-f base=<parent>` for stacked PRs and `-f labels="review:owner-required"` *only* when human intervention is needed.
- **Required PR Body (synced every push)**: Top `**Live Preview:** [https://shthed.github.io/capygame/pull/<num>/](https://shthed.github.io/capygame/pull/<num>/)`, `## Summary` with `- **Session**: [Session <short-id>](https://antigravity.google.com/remote/<session-uuid>?project=ec566d37-5975-45ad-93ae-80e6e32daaa5)`, **Test Results** link, `## Human Testing`, `### PR Readiness Score: 100%`, and `<details><summary>Modified Files</summary>...</details>` (SHA-pinned `blob/<sha>/...`) at the end. Bookmark actionable PRs as `PR_<num>.url.json` (`UserFacing: true`).
- **Ready, Review & Auto-Merge**: Open `draft=true`, update `<num>` links, then run `gh pr ready <num>` FIRST to trigger `Build & Test`. An independent read-only Reviewer dispatches `gh workflow run pr-review-gate.yml -f pr_number=<num> -f head_sha=<40_CHAR_SHA> -f ai_verdict=APPROVED -f ai_score=100 -f ai_summary="..."`. Once `Build & Test` passes with zero holds/`review:owner-required`, `pr-review-gate.yml` squash-merges as `github-actions[bot]` and dispatches `deploy-branch.yml`, `deploy-cloudflare.yml`, `publish-capyboop.yml`, and `cleanup-closed-pr.yml`.
