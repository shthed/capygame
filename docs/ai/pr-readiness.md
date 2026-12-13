# AI PR Readiness, Bot Workflows & Auto-Approval Gate (`docs/ai/pr-readiness.md`)

Private specification for AI-authored Pull Requests, `PR Readiness Score`, `PR Readiness Checklist`, and automated `100%` review-gate enforcement on `shthed/capygame`. Excluded wholesale from public `capyboop/capygame` clean-room exports via [`scripts/rebrand-persona.mjs`](../../scripts/rebrand-persona.mjs).

**Related Guides**: [`AGENTS.md`](../../AGENTS.md) | [`TESTING.md`](../../TESTING.md) | [`GAME.md`](../../GAME.md) | [`CAPYTORIO.md`](../../CAPYTORIO.md)

---

## 1. Bot-Authored PRs, Reviews & Merges

All AI-performed GitHub actions (PRs, reviews, merges, and post-merge workflow dispatches) MUST execute strictly as `github-actions[bot]` via `GITHUB_TOKEN` ([`open-pr.yml`](../../.github/workflows/open-pr.yml), [`pr-review-gate.yml`](../../.github/workflows/pr-review-gate.yml))—never run `gh pr create`, `gh pr review`, or `gh pr merge` as `shthed`. `shthed` must ONLY appear on actions performed personally by the human Project Owner.

- **Version-Free PR Titles**: Never include version numbers (such as `(v1.59.3)`) in PR titles; bump SemVer across all 5 version files + `CHANGELOG.md` inside non-doc commits.
- **Session Attribution**: Include `- **Session**: [Session <short-id>](https://antigravity.google.com/remote/<session-uuid>?project=ec566d37-5975-45ad-93ae-80e6e32daaa5)` in every PR body.
- **Cross-Repo Guardrail**: Never write live `https://github.com/capyboop/capygame/issues/N` (or `/pull/N`) URLs or `capyboop/capygame#N` shorthand in private PRs, issues, comments, or commits—write plain text like `` `capyboop/capygame` public issue 3 `` instead.
- **Public Mirror Issue Replies**: Post or edit AI replies on `capyboop/capygame` issues only via `gh workflow run comment-capyboop-issue.yml -R shthed/capygame -f issue_number=<N> -f body="..."` (add `-f comment_id=<id>` to edit in place). It posts as the `capyboop` persona using `CAPYBOOP_SYNC_TOKEN` (requires Issues: Read and write) and rejects bodies containing private-persona identifiers or session links. Never comment there as `shthed`.

---

## 2. Strict `100%` PR Readiness Score & Trailing Collapsible `Modified Files` Spec

Place `### PR Readiness Score: <N>%` after `## Human Testing`, wrapping a variable-length, scope-relevant **PR Readiness Checklist** inside `<details><summary>PR Readiness Checklist</summary>...</details>` (with blank lines after `</summary>` and before `</details>`, and `%` at the start of each bullet), followed by a brief rationale, and place the SHA-pinned **Modified Files** list at the **very end** of the PR description inside `<details><summary>Modified Files</summary>...</details>` (with blank lines after `</summary>` and before `</details>`, and no bare `### Modified Files` heading outside `<details>`):

```markdown
### PR Readiness Score: 100%

<details>
<summary>PR Readiness Checklist</summary>

- **100%** — **Functionality & Edge Cases**: Behavior, saves, and edge-case fallbacks verified.
- **100%** — **Automated Tests**: `npm run lint`, `npm run test:changed` (or `npm run test:unit`), `npm run build:vite`, `npm run verify:playstore`, and `node scripts/rebrand-persona.mjs --dry-run` passed locally.
- **100%** — **Performance & Golden Invariants**: Relative `./assets/`, off-thread Wasm physics, zero per-frame allocations, and lazy cold-boot chunk budgets preserved.
- **100%** — **Perf & Big-O Claims Check**: Every claimed O(1)/spatial/dirty-cache optimization or chunk-size reduction is verified directly in the diff and build output (no hidden linear scans, stale uninvalidated caches, or unmeasured complexity claims).
- **100%** — **SemVer, Changelog & Docs Sync**: Version files, player-friendly `CHANGELOG.md` (covering all important points without source filenames or code jargon), and affected subsystem docs updated cleanly (or confirmed doc-only).
- **100%** — **CI, Mergeability & Preview Verification**: `MERGEABLE` atop base, green `Build & Test`, clickable Live Preview, Session, Test Results, and trailing collapsible SHA-pinned Modified Files links present.

</details>

All scoped requirements, local tests, CI checks, and docs updates are complete with zero open gaps.

<details>
<summary>Modified Files</summary>

- [`path/to/file.ts`](https://github.com/shthed/capygame/blob/<40-char-sha>/path/to/file.ts)

</details>
```

- When `< 100%` (e.g., WIP Draft PRs), state exact gaps and list `- [ ]` subtasks for remaining work; resolve and remove all `- [ ]` items before marking Ready.

---

## 3. Strict `100%` Auto-Approve & Auto-Merge Gate ([`pr-review-gate.yml`](../../.github/workflows/pr-review-gate.yml))

1. After local verification passes and all Draft `- [ ]` items are resolved, update the PR body with the assigned `<pr-number>` Live Preview / Test Results / Session links, `### PR Readiness Score: 100%`, and trailing collapsible `<details><summary>Modified Files</summary>...</details>` at the end, then run `gh pr ready <num>` FIRST.
2. An independent read-only Reviewer (e.g., a `research` subagent) audits the PR diff, tests, guardrails, and any claimed performance/Big-O complexity improvements (verifying hot paths, cache invalidation, and measured build chunk sizes directly against the code), then dispatches the bot verdict:
   `gh workflow run pr-review-gate.yml -f pr_number=<num> -f head_sha=<40_CHAR_HEAD_SHA> -f ai_verdict=APPROVED -f ai_score=100 -f ai_summary="..."`
3. `ai-review` verifies `head_sha === pr.head.sha`, enforces the `capyboop/capygame` cross-repo guardrail, posts `<!-- capy-review: actor=ai-agent verdict=APPROVED sha=<40_CHAR_HEAD_SHA> score=100% -->`, and applies `review:ai-approved`.
4. `review-gate` verifies non-draft status, `## Summary`, `## Human Testing`, `### PR Readiness Score: 100%`, trailing collapsible `Modified Files` (zero bare `Modified Files` headings outside `<details>`, and placed at the end after `PR Readiness Score`), zero `< 100%` checklist items, zero unchecked `- [ ]` tasks, version-free PR title, zero forbidden cross-references, `100%` AI approval on current HEAD, and zero active holds (`CHANGES_REQUESTED`, `HOLD`, `DO NOT MERGE`, `review:changes-requested`).
5. **Do NOT wait for human approval unless explicitly requiring human intervention**:
   - Apply `review:owner-required` ONLY when a change explicitly requires human Project Owner intervention (Major UI redesigns/overhauls, destructive/breaking migrations, secrets/Play Store/Cloudflare console actions, or an explicit Owner hold). When present, `capygame/review-gate` holds at `pending` until the Owner approves (`APPROVED` on HEAD or `review:owner-approved`).
   - All other `100%`-ready PRs targeting `main` (or `beta`) **auto-merge automatically (`--squash`) as `github-actions[bot]`** as soon as `Build & Test` is green, and immediately dispatch post-merge workflows (`deploy-branch.yml`, `deploy-cloudflare.yml`, `publish-capyboop.yml`, and `cleanup-closed-pr.yml`).
   - Never apply `review:owner-approved` or post human `APPROVED`/`LGTM` reviews on the Owner's behalf.

---

## 4. Changelog Writing Standard ([`CHANGELOG.md`](../../CHANGELOG.md))

`CHANGELOG.md` is read directly by players on GitHub (`capyboop/capygame`) and inside in-game **Capypedia**.

- **No intro explainer**: Start the file directly with `# Changelog` followed immediately by the latest `## [X.Y.Z] - YYYY-MM-DD ([#<num>](...))` release heading.
- **Write for players, not engineers**: Explain **what changed, why it was done, and what players should know or try** in clear, everyday English.
- **Scale depth to the size of the release**: Use scannable bullets with `**Bold topic lead-ins:**`. Small fixes may need 1 focused bullet; large feature releases should expand into as many topic bullets as needed to cover every important feature, gameplay change, control/shortcut, and related public doc link—never leave out important points just to save space.
- **Link public docs where helpful**: Use relative Markdown links to public guides when relevant (for example `[Capytorio Reference](./CAPYTORIO.md)`, `[Game Architecture](./GAME.md)`, `[Testing & QA](./TESTING.md)`, `[Code License](./LICENSE)`, `[Third-Party Licenses](./THIRD_PARTY_LICENSES.md)`). Never link dev-only files (`AGENTS.md`, `TODO.md`, `docs/ai/*`, `docs/ANDROID_PLAY_STORE.md`).
- **Zero code jargon**: Never include internal source filenames (`.ts`, `.tsx`, `.mjs`, `.lua`, `.yml`, `.json`), internal class/function/variable names, shader preprocessor flags, or low-level draw-call/buffer internals.
- **Internal, CI & test-only releases**: Keep the version heading contiguous and write a brief plain-English bullet explaining the player-facing reliability, performance, or release-quality benefit (plus any real user-facing bug fix included in the release).
- **Effort estimates (`shthed/capygame` only)**: End each bullet in `shthed/capygame` with `*(Est. ~<N>h|d|w by hand / ~<M>m|h AI)*`. Both [`scripts/rebrand-persona.mjs`](../../scripts/rebrand-persona.mjs) (for `capyboop/capygame`) and `sanitizeProjectDocMarkdown` (for in-game Capypedia) strip effort estimates automatically.
- **Good vs. Avoid**:
  - **Good**: `- **Machine-only recipes in the crafting menu:** Unlocked furnace, chemical, and fluid recipes (such as Steel plate and Plastic bar) now appear when browsing or searching your crafting menu so you can check ingredients and see which machine builds them right away. Non-hand-craftable items stay dimmed and excluded from the **Craftable** filter. *(Est. ~2h by hand / ~8m AI)*`
  - **Avoid**: `- Surfaced smelting recipes in CapytorioHud.tsx and CapytorioInventoryCraftDrawer.tsx via CapytorioInventoryLogic.ts.`

