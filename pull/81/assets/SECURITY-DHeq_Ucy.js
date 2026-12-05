const e=`# Security Policy

**Related Guides**: [\`README.md\`](./README.md) | [\`CONTRIBUTING.md\`](./CONTRIBUTING.md) | [\`SUPPORT.md\`](./SUPPORT.md) | [\`GAME.md\`](./GAME.md)

---

## Supported Versions

Security fixes are applied to the latest production release:

- **Production (\`main\` / [\`https://capyboop.com/\`](https://capyboop.com/))**: Supported
- **Older Releases (prior Git tags)**: Not supported

---

## Reporting a Vulnerability

Please **do not** report security vulnerabilities through public GitHub Issues or Pull Requests.

Instead, report vulnerabilities privately using **GitHub Private Vulnerability Reporting**:

- [Open a Private Security Advisory](https://github.com/capyboop/capygame/security/advisories/new)

Please include:

- A clear description of the vulnerability and potential impact.
- Steps to reproduce or a minimal proof of concept.
- Affected subsystem (React HUD, Three.js / WebGL2 renderer, Rapier3D physics worker, Capytorio Lua parser, PWA Service Worker, or Cloudflare Worker anonymous feedback relay).

We will acknowledge receipt, investigate, and coordinate a fix before public disclosure.

---

## Security Architecture Notes

- **100% Local-First Gameplay**: All 3D rendering, physics simulation (\`physics.worker.ts\`), procedural world generation, and Capytorio Lua parsing execute locally in your browser.
- **No Accounts or External Telemetry**: Saves (\`capy_game_save_v3\`, \`capy_game_save_meta_v1\`, optional IndexedDB overflow \`capy_game_factory_idb_v1\`), settings (\`capy_game_settings_v1\`), route & window state (\`capy_game_last_route_v1\`, \`capy_game_window_state_v1\`), and world configs (\`capy_game_procedural_config_v1\`) remain strictly in on-device browser storage. Optional Google Drive OAuth access tokens stay strictly in JavaScript memory.
- **Stateless Anonymous Feedback Relay**: The optional \`POST /api/feedback\` Cloudflare Worker (\`worker/index.ts\`) validates strict payload bounds, enforces per-IP rate limits (\`FEEDBACK_RATE_LIMITER\`), collects no PII or accounts, and keeps its scoped issue-creation token strictly in Cloudflare Worker secrets.
- **Custom Lua Parsing**: Capytorio \`public/data/capytorio/*.lua\` data packs and user Lua imports are parsed by a pure static table parser (\`CapytorioLuaParser.ts\`) without executing arbitrary Lua or JavaScript code.
`;export{e as default};
