# Third-Party Licenses & Notices

CapyGame's own source code is licensed under the **CapyBoop Games Noncommercial Share-Alike License v1.0** (based on PolyForm Noncommercial License 1.0.0 with Section 7 Mandatory Share-Alike & Network Disclosure; see [`LICENSE`](./LICENSE)) and its original creative assets under **CC BY-NC-SA 4.0** ([`ASSETS_LICENSE.md`](./ASSETS_LICENSE.md)). This file documents vendored third-party code, game-data reference notices, and open-source libraries used to build and run CapyGame.

---

## 1. Vendored Third-Party Code

### `factorio-mapgen` (`src/capygame/capytorio/mapgen/noiseWasm/`)

- **Component**: Multi-planet Space Age (`nauvis`, `vulcanus`, `gleba`, `fulgora`, `aquilo`) noise-expression compiler, WebAssembly SIMD noise kernel, and chunk tile/entity autoplace engine (`noise.js`, `preview.js`, `index.ts`, and TypeScript declarations).
- **Upstream Repository**: [frankh/factorio-mapgen](https://github.com/frankh/factorio-mapgen)
- **License**: `MIT`
- **Copyright**: Copyright (c) 2026 Frank Hamand

```text
MIT License

Copyright (c) 2026 Frank Hamand

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Factorio Map Exchange String Codec (`src/capygame/capytorio/core/CapytorioMapExchangeCodec.ts`)

- **Component**: Factorio 1.1 / 2.0 / 2.1 Map Exchange String (`>>>...<<<`) binary codec and world-generation presets.
- **License**: `MIT`

---

## 2. Factorio & Wube Software Data Notice

- **Files**: `src/capygame/capytorio/mapgen/noiseWasm/spaceAgeNoiseData.js`, `src/capygame/capytorio/mapgen/noiseWasm/capysWorldNoiseData.js` (and Lua prototype reference data used to inspire Capytorio recipes and technologies).
- **Notice**: `spaceAgeNoiseData.js` contains extracted Base + Space Age (`nauvis`, `vulcanus`, `gleba`, `fulgora`, `aquilo`) noise-expression and autoplace prototype reference definitions from **Factorio** (**Copyright Wube Software**; public reference repository: [wube/factorio-data](https://github.com/wube/factorio-data)).
- **Non-Affiliation**: CapyGame and Capytorio are unofficial fan tributes and are not affiliated with or endorsed by Wube Software. Factorio is a trademark and copyright of Wube Software.

---

## 3. Runtime Dependencies

- **`@dimforge/rapier3d-compat`**: `Apache-2.0` -- Dimforge (Rapier) ([rapier.rs](https://rapier.rs))
- **`lucide-react`**: `ISC` -- Copyright (c) 2026 Lucide Icons and Contributors ([lucide.dev](https://lucide.dev))
- **`react` & `react-dom`**: `MIT` -- Copyright (c) Meta Platforms, Inc. and affiliates ([react.dev](https://react.dev/))
- **`three`**: `MIT` -- Copyright (c) 2010-2025 three.js authors ([threejs.org](https://threejs.org/))

---

## 4. Build, Type-Checking & Test Tooling

- **`vite`**: `MIT` -- Evan You & Vite Contributors
- **`@vitejs/plugin-react`**: `MIT` -- Evan You & Vite Contributors
- **`tailwindcss` & `@tailwindcss/vite`**: `MIT` -- Tailwind Labs
- **`typescript`**: `Apache-2.0` -- Microsoft Corporation
- **`tsx`**: `MIT` -- Hiroki Osame
- **`playwright`**: `Apache-2.0` -- Microsoft Corporation
- **`@types/node`, `@types/react`, `@types/react-dom`, `@types/three`**: `MIT` -- DefinitelyTyped Contributors
