# Vendored `factorio-mapgen` Multi-Planet Runtime

This directory bundles the Factorio noise-expression compiler, WebAssembly SIMD noise kernel, and chunk tile/entity autoplace engine from [`frankh/factorio-mapgen`](https://github.com/frankh/factorio-mapgen), supporting all 5 Space Age planets (`nauvis`, `vulcanus`, `gleba`, `fulgora`, and `aquilo`).

- **Code License**: MIT License, Copyright (c) 2026 Frank Hamand.
- **Game Data Notice**: `spaceAgeNoiseData.js` (re-exported as `NAUVIS_NOISE_DATA` for backwards compatibility) contains extracted noise-expression and autoplace prototype definitions for Nauvis, Vulcanus, Gleba, Fulgora, and Aquilo from Factorio / Space Age (copyright Wube Software). This project is not affiliated with Wube Software.
- **Chunk Budget**: The WASM runtime (`noise.js`, `preview.js`) is routed into the lazy-loaded `feature-capytorio-mapgen` Vite chunk, while `spaceAgeNoiseData.js` is isolated into `feature-capytorio-mapgen-data` so neither is preloaded on cold boot and both stay well under the 500 KB feature-chunk budget.
