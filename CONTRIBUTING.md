# Contributing to CapyGame

Thank you for your interest in contributing to **CapyGame** ([`https://github.com/capyboop/capygame`](https://github.com/capyboop/capygame), live at [`https://capyboop.com/`](https://capyboop.com/)).

**Related Guides**: [`README.md`](./README.md) | [`SUPPORT.md`](./SUPPORT.md) | [`SECURITY.md`](./SECURITY.md) | [`GAME.md`](./GAME.md) | [`TESTING.md`](./TESTING.md) | [`LICENSE`](./LICENSE) | [`ASSETS_LICENSE.md`](./ASSETS_LICENSE.md) | [`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md)

---

## Ways to Contribute

- **Report Bugs**: Open a [Bug Report](https://github.com/capyboop/capygame/issues/new/choose) with your browser/device, GPU adapter (WebGL2), and reproduction steps.
- **Suggest Features or Factory / World Ideas**: Use the [Feature Request form](https://github.com/capyboop/capygame/issues/new/choose).
- **Submit Pull Requests**: Fork `https://github.com/capyboop/capygame`, create a focused branch from `main`, and open a Pull Request using [`.github/PULL_REQUEST_TEMPLATE.md`](./.github/PULL_REQUEST_TEMPLATE.md).

---

## Local Development Setup

```bash
npm ci
npm run dev
```

Open `http://localhost:3000` in your browser.

---

## Required Checks Before Opening a Pull Request

Run the verification suite from the repository root:

```bash
npm run lint && npm run test:unit && npm run build && npm run verify:playstore
```

- `npm run lint`: Runs strict TypeScript type-checking (`tsc -p tsconfig.json --noEmit`).
- `npm run test:unit`: Runs the fast deterministic `node:test` unit suite across all `28` unit test suites covering progression, multi-tab save conflict guards, IndexedDB overflow, physics, cloud sync, audio DSP, anonymous feedback relay, privacy-first Cloudflare & region-aware GA4 Consent Mode v2 analytics, biomechanical Capybara skeletal IK & 3D internal biology explorer, universe/GPU math, Capytorio 10-pack Lua schema, electric/fluid/heat/nuclear/quality/circuit/bot networks, felled rolling trees & Meadow Sausage Dogs, modular tutorial planner core & recipe DAG solver, logistics/5-planet Space Age WASM mapgen/tutorials/inventory/long-press/contextual-help, Forest placement/micro-specimens, interplanetary UFO orbital flight, tutorial catalog & Capypedia 2.0 (with lazy Project Docs & PR Preview view), focus guards, and URL hash routing.
- `npm run build`: Builds the production Vite bundle into `dist/` with relative (`./`) asset paths.
- `npm run verify:playstore`: Validates PWA/TWA manifests, SEO crawler files (`robots.txt`/`sitemap.xml`), store assets, `<= 500 KB` per-chunk budgets, and cold-boot lazy-preload hygiene.
- `npm run test:game` / `npm run test:pwa`: Optional Playwright E2E and offline Service Worker checks when changing rendering, controls, factory gameplay, or PWA caching.

---

## Pull Request Guidelines

- Keep changes focused on a single bugfix, feature, or documentation improvement.
- Preserve zero per-frame allocations inside `requestAnimationFrame` loops, physics steps, and GPU/VFX updates.
- Keep relative asset paths (`./assets/...` and `base: './'`) so builds work at both root domains and subpaths.
- Add or update unit tests when changing engine, physics, Capytorio factory, or progression logic.
- Keep relevant documentation in sync (`README.md`, `GAME.md`, `CAPYTORIO.md`, `TESTING.md`) without emojis or ASCII box-drawing art.
- Include and keep updated a brief `## Human Testing` section in every PR description explaining how a human reviewer can actually test the fix or feature in the browser or live preview.
- Never commit secrets, API tokens, or personal data.

---

## License and Contributor Agreement

By submitting a contribution, you agree that your source code contributions are licensed under the **CapyBoop Games Noncommercial Share-Alike License v1.0** (based on PolyForm Noncommercial License 1.0.0 + Mandatory Share-Alike & Network Disclosure; see [`LICENSE`](./LICENSE)), any original art, audio, or creative asset contributions are licensed under **CC BY-NC-SA 4.0** ([`ASSETS_LICENSE.md`](./ASSETS_LICENSE.md)), and you grant **CapyBoop Games** (the CapyGame copyright holder) a perpetual, worldwide, royalty-free license to use, modify, distribute, and relicense your contribution as part of CapyGame.
