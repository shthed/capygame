import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CapytorioPollutionGrid,
  POLLUTION_CHUNK_SIZE_TILES,
  POLLUTION_MIN_TO_DIFFUSE,
  type CapytorioPollutionTerrainSampler,
} from './CapytorioPollutionGrid';

const FORESTED_MEADOW_SAMPLER: CapytorioPollutionTerrainSampler = {
  isTileWater: () => false,
  // ~3.1% tree density (~32 trees/chunk, matching real Capys World mapgen's ~34 trees/chunk)
  hasTreeAt: (gx, gz) => (((gx * 73856093) ^ (gz * 19349663)) & 31) === 0,
};

const BARREN_GRASS_SAMPLER: CapytorioPollutionTerrainSampler = {
  isTileWater: () => false,
  hasTreeAt: () => false,
};

test('CapytorioPollutionGrid: starter burner setup (2 drills + 2 furnaces) is absorbed by meadow/trees and never reaches outer kennels at 150 tiles', () => {
  const grid = new CapytorioPollutionGrid();
  // 2 burner drills (0.2/s each) + 2 stone furnaces (0.035/s each) = 0.47/s (~28.2/min)
  const starterEmitPerSec = 2 * 0.2 + 2 * 0.035;

  // Simulate 15 full minutes (900 seconds) of early burner mining & smelting
  for (let sec = 0; sec < 900; sec++) {
    grid.emitAtTile(4, 4, starterEmitPerSec);
    grid.step(1.0, FORESTED_MEADOW_SAMPLER);
  }

  // Pollution stays local to starter chunks; outer kennel at 150 tiles sees ZERO pollution
  assert.equal(grid.sampleAtTile(150, 0), 0, 'outer kennel at 150 tiles must see 0 pollution from starter burner setup');
  assert.equal(grid.sampleAtTile(0, 150), 0);
  assert.ok(
    grid.getEffectiveRadiusTiles() < 110,
    `starter burner cloud radius should stay small (<110 tiles), got ${grid.getEffectiveRadiusTiles()}`
  );
});

test('CapytorioPollutionGrid: real mid-sized steam & smelting factory diffuses past 145 tiles over sustained Factorio-like duration (not in 1 minute)', () => {
  const grid = new CapytorioPollutionGrid();
  // 2 boilers (1.0/s) + 10 electric drills (1.67/s) + 16 furnaces (1.07/s) + 8 assemblers (0.54/s) = 4.28/s (~257/min)
  const factoryEmitPerSec = 4.28;

  // After 2 minutes (120s), cloud must NOT have reached 145-tile frontier kennels yet
  for (let sec = 0; sec < 120; sec++) {
    grid.emitAtTile(0, 0, factoryEmitPerSec * 0.5);
    grid.emitAtTile(24, 0, factoryEmitPerSec * 0.5);
    grid.step(1.0, FORESTED_MEADOW_SAMPLER);
  }
  assert.equal(
    grid.sampleAtTile(150, 0),
    0,
    'after only 2 minutes, chunk pollution must not have teleported 150 tiles out'
  );

  // Continue running the active factory for another ~18 minutes (total 20 min = 1200s)
  let firstArrivalSec = -1;
  let kennelAbsorbed = 0;
  let waveReadySec = -1;
  for (let sec = 120; sec < 1400; sec++) {
    grid.emitAtTile(0, 0, factoryEmitPerSec * 0.5);
    grid.emitAtTile(24, 0, factoryEmitPerSec * 0.5);
    grid.step(1.0, FORESTED_MEADOW_SAMPLER);
    const atKennel = grid.sampleAtTile(150, 0);
    if (firstArrivalSec < 0 && atKennel > 0.1) {
      firstArrivalSec = sec;
    }
    kennelAbsorbed += grid.consumeAtTile(150, 0, 1.2);
    if (waveReadySec < 0 && kennelAbsorbed >= 50) {
      waveReadySec = sec;
    }
  }

  assert.ok(
    firstArrivalSec >= 120,
    `expected pollution to arrive at 150-tile kennel gradually after >= 120s, got ${firstArrivalSec}s`
  );
  assert.ok(
    waveReadySec > firstArrivalSec,
    `expected kennel absorption warmup before wave launch (arrival=${firstArrivalSec}s, wave=${waveReadySec}s)`
  );
});

test('CapytorioPollutionGrid: diffusion respects min_to_diffuse=15 and tree chopping reduces chunk absorption', () => {
  const grid = new CapytorioPollutionGrid();
  // Below 15 units -> never diffuses into adjacent chunk
  grid.emitAtTile(5, 5, POLLUTION_MIN_TO_DIFFUSE - 2);
  grid.step(1.0, BARREN_GRASS_SAMPLER);
  assert.equal(grid.sampleAtTile(5 + POLLUTION_CHUNK_SIZE_TILES, 5), 0);

  // Above min_to_diffuse -> diffuses 4.5% of delta into each cardinal neighbor
  grid.reset();
  grid.emitAtTile(5, 5, 100);
  grid.step(1.0, BARREN_GRASS_SAMPLER);
  const east = grid.sampleAtTile(5 + POLLUTION_CHUNK_SIZE_TILES, 5);
  assert.ok(east > 4.3 && east < 4.6, `expected ~4.5% diffusion into east chunk, got ${east}`);

  // Tree harvesting invalidates cached absorption and lowers absorption rate
  let treesPresent = true;
  const dynamicSampler: CapytorioPollutionTerrainSampler = {
    isTileWater: () => false,
    hasTreeAt: () => treesPresent,
  };
  grid.reset();
  grid.emitAtTile(0, 0, 10);
  grid.step(1.0, dynamicSampler);
  const afterForestAbsorb = grid.sampleAtTile(0, 0);

  treesPresent = false;
  grid.invalidateAbsorptionAtTile(0, 0);
  grid.reset();
  grid.emitAtTile(0, 0, 10);
  grid.step(1.0, dynamicSampler);
  const afterClearcutAbsorb = grid.sampleAtTile(0, 0);
  assert.ok(
    afterClearcutAbsorb > afterForestAbsorb + 0.2,
    `chopping forest should reduce chunk absorption (forest=${afterForestAbsorb}, clearcut=${afterClearcutAbsorb})`
  );
});

test('CapytorioPollutionGrid: sparse serialize/hydrate round-trip preserves chunk concentrations cleanly', () => {
  const grid = new CapytorioPollutionGrid();
  grid.emitAtTile(10, 10, 82.5);
  grid.emitAtTile(70, -40, 24.3);
  grid.emitAtTile(-100, 100, 0.2); // below 0.5 threshold -> pruned

  const saved = grid.serialize();
  assert.equal(saved.length, 6, 'expected 2 non-trivial chunks * 3 numbers');

  const restored = new CapytorioPollutionGrid();
  restored.hydrate(saved);
  assert.ok(Math.abs(restored.sampleAtTile(10, 10) - 82.5) < 0.2);
  assert.ok(Math.abs(restored.sampleAtTile(70, -40) - 24.3) < 0.2);
  assert.ok(restored.getTotalPollutionUnits() > 100);
  assert.ok(restored.getEffectiveRadiusTiles() > 64);
});
