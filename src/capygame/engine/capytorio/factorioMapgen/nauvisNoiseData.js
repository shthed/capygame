// Derived from frankh/factorio-mapgen (https://github.com/frankh/factorio-mapgen, MIT License,
// Copyright (c) 2026 Frank Hamand). Underlying Factorio prototype noise expressions are
// Copyright Wube Software (https://github.com/wube/factorio-data); CapyGame is an unofficial fan tribute.
// Re-exports the canonical Space Age noise dataset (which is bit-for-bit identical on Nauvis)
// so Nauvis and Space Age planet consumers share a single zero-duplication lazy data chunk.
import { SPACE_AGE_NOISE_DATA } from './spaceAgeNoiseData.js';

export const NAUVIS_NOISE_DATA = SPACE_AGE_NOISE_DATA;
export default NAUVIS_NOISE_DATA;
