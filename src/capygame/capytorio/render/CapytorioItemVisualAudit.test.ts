import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';

import {
  CAPYTORIO_FLUID_SPECS,
  CAPYTORIO_ITEM_CATALOG,
  CAPYTORIO_ITEM_SHAPES,
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  CAPYTORIO_TECHS,
  CAPYTORIO_TILE_SIZE,
  ensureCapytorioCatalogLoaded,
  isCapytorioFluidId,
  resolveCapytorioItemShape,
  type CapytorioItemShape,
} from '../core/CapytorioData';
import {
  buildStandaloneCapytorioIconSvg,
  getCanonicalCapytorioIconSvg,
  hasDedicatedCapytorioIcon,
} from '../icons/CapytorioIconCatalog';
import {
  createItemShapeGeometry,
  createMultiToneHeldItemMaterial,
  createMultiToneInstancedItemMaterial,
  getItemShapePoolCapacity,
} from './CapytorioItemModelBuilder';
import {
  resolveCanonicalAltBadgeIconOptions,
  type CapytorioAltBadgeSpec,
} from './CapytorioAltIconRenderer';
import {
  Capytorio3DRenderer,
  MAX_DYNAMIC_ITEM_SHAPE_CAPACITY,
  populateCapytorioAltBadgeSpec,
} from './CapytorioMeshBuilder';
import {
  CapytorioFactoryEngine,
  capytorioGridToWorldX,
  capytorioGridToWorldZ,
} from '../sim/CapytorioFactoryEngine';

const REPO_ROOT = path.resolve(process.cwd());

test('Capytorio item visual audit: all 318 catalog entries have sculpted multi-color 3D models, curated colors, and unique canonical SVG icons', async () => {
  await ensureCapytorioCatalogLoaded();

  const items = Object.values(CAPYTORIO_ITEM_CATALOG);
  const fluids = Object.values(CAPYTORIO_FLUID_SPECS);
  assert.ok(items.length >= 300, `Expected full Lua item catalog (>=300), got ${items.length}`);
  assert.ok(fluids.length >= 20, `Expected full Lua fluid catalog (>=20), got ${fluids.length}`);

  // 1. Verify all 65 3D item shape geometries exist, are grounded at Y=0, fit belt lanes, and carry multi-tone attributes
  assert.equal(CAPYTORIO_ITEM_SHAPES.length, 65);
  const usedShapes = new Set<CapytorioItemShape>();
  const multiToneCheckShapes: CapytorioItemShape[] = [
    'belt_item',
    'underground_item',
    'splitter_item',
    'inserter_item',
    'science',
    'circuit',
    'bee_bot',
    'barrel',
  ];

  for (const shape of CAPYTORIO_ITEM_SHAPES) {
    const geo = createItemShapeGeometry(shape);
    try {
      assert.ok(geo instanceof THREE.BufferGeometry, `Geometry exists for shape ${shape}`);
      const posAttr = geo.getAttribute('position');
      const normAttr = geo.getAttribute('normal');
      const colorAttr = geo.getAttribute('color');
      const tintAttr = geo.getAttribute('aTintMask');
      assert.ok(posAttr && posAttr.count > 0, `Shape ${shape} has vertices`);
      assert.ok(normAttr && normAttr.count === posAttr.count, `Shape ${shape} has normals`);
      assert.ok(colorAttr && colorAttr.count === posAttr.count, `Shape ${shape} has vertex colors`);
      assert.ok(tintAttr && tintAttr.count === posAttr.count, `Shape ${shape} has aTintMask`);

      geo.computeBoundingBox();
      const bb = geo.boundingBox!;
      assert.ok(
        Math.abs(bb.min.y) < 0.01,
        `Shape ${shape} must be grounded at Y=0 (min.y=${bb.min.y.toFixed(4)})`
      );
      const sizeX = bb.max.x - bb.min.x;
      const sizeZ = bb.max.z - bb.min.z;
      assert.ok(
        sizeX <= 0.78,
        `Shape ${shape} X width must fit belt lane <= 0.78 (got ${sizeX.toFixed(3)})`
      );
      assert.ok(
        sizeZ >= 0.45 && sizeZ <= 0.72,
        `Shape ${shape} Z pitch must be within [0.45, 0.72] (got ${sizeZ.toFixed(3)})`
      );

      if (multiToneCheckShapes.includes(shape)) {
        let hasFixed = false;
        let hasTinted = false;
        for (let i = 0; i < tintAttr.count; i++) {
          const m = tintAttr.getX(i);
          if (m < 0.25) hasFixed = true;
          if (m > 0.75) hasTinted = true;
        }
        assert.ok(
          hasFixed && hasTinted,
          `Multi-tone shape ${shape} must combine fixed (aTintMask=0) and tinted (aTintMask=1) parts`
        );
      }

      const cap = getItemShapePoolCapacity(shape);
      assert.ok(cap >= 256 && cap <= 2048, `Pool capacity for ${shape} in tiered bounds: ${cap}`);
    } finally {
      geo.dispose();
    }
  }

  // Verify material builders compile cleanly
  const instMat = createMultiToneInstancedItemMaterial('belt_item');
  const heldMat = createMultiToneHeldItemMaterial(0xfacc15);
  assert.ok(instMat instanceof THREE.MeshStandardMaterial);
  assert.ok(heldMat instanceof THREE.MeshStandardMaterial);
  instMat.dispose();
  heldMat.dispose();

  // 2. Verify zero catalog items fall back to 'crate', belt/inserter archetypes are exact, and colors are curated
  const crateItems: string[] = [];
  const missingIcons: string[] = [];
  const textTagIcons: string[] = [];
  const svgByItem = new Map<string, string[]>();

  for (const meta of items) {
    const shape = meta.shape ?? resolveCapytorioItemShape(meta.id, meta.category);
    if (shape === 'crate') {
      crateItems.push(meta.id);
    }
    usedShapes.add(shape);

    // Explicitly verify belts, tunnels, splitters, and inserters use their dedicated sculpted 3D silhouettes
    if (meta.id.endsWith('transport_belt')) {
      assert.equal(shape, 'belt_item', `${meta.id} must use belt_item 3D model`);
    } else if (meta.id.endsWith('underground_belt')) {
      assert.equal(shape, 'underground_item', `${meta.id} must use underground_item 3D model`);
    } else if (meta.id.endsWith('splitter')) {
      assert.equal(shape, 'splitter_item', `${meta.id} must use splitter_item 3D model`);
    } else if (meta.id.endsWith('inserter')) {
      assert.equal(shape, 'inserter_item', `${meta.id} must use inserter_item 3D model`);
    }

    // Verify placeable item color matches its machine tintHex
    const placeable = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[meta.id];
    if (placeable?.tintHex !== undefined) {
      assert.equal(
        meta.colorHex,
        placeable.tintHex,
        `Placeable item ${meta.id} colorHex must match machine tintHex`
      );
    }

    // Verify canonical SVG icon coverage, zero <text>, and uniqueness
    if (!hasDedicatedCapytorioIcon(meta.id)) {
      missingIcons.push(meta.id);
    }
    const resolved = getCanonicalCapytorioIconSvg({
      itemId: meta.id,
      machineType: placeable?.baseType,
      itemShape: shape,
      color: meta.cssColor,
    });
    assert.ok(resolved.isDedicated, `Item ${meta.id} must resolve to a dedicated canonical SVG`);
    assert.ok(resolved.innerSvg.length > 20, `Item ${meta.id} SVG must be non-empty`);
    if (/<text\b/i.test(resolved.innerSvg)) {
      textTagIcons.push(meta.id);
    }
    const bucket = svgByItem.get(resolved.innerSvg);
    if (bucket) bucket.push(meta.id);
    else svgByItem.set(resolved.innerSvg, [meta.id]);
  }

  assert.deepEqual(crateItems, [], `Zero catalog items may use 'crate': ${crateItems.join(', ')}`);
  assert.deepEqual(missingIcons, [], `Items missing dedicated SVG icons: ${missingIcons.join(', ')}`);
  assert.deepEqual(textTagIcons, [], `Icons must not use <text> tags: ${textTagIcons.join(', ')}`);

  // Verify zero unused active shapes in CAPYTORIO_ITEM_SHAPES
  const unusedShapes = CAPYTORIO_ITEM_SHAPES.filter((s) => s !== 'crate' && !usedShapes.has(s));
  assert.deepEqual(unusedShapes, [], `Unused non-crate 3D item shapes: ${unusedShapes.join(', ')}`);

  // Verify 100% unique SVG markup across all 318 catalog entries
  const duplicateGroups = [...svgByItem.values()].filter((ids) => ids.length > 1);
  assert.deepEqual(
    duplicateGroups,
    [],
    `Found duplicate SVG icon definitions: ${duplicateGroups.map((g) => g.join(' == ')).join('; ')}`
  );

  // Verify all fluids also have dedicated icons in the canonical registry
  for (const fluid of fluids) {
    assert.ok(isCapytorioFluidId(fluid.id), `Fluid ${fluid.id} recognized as fluid`);
    assert.ok(
      hasDedicatedCapytorioIcon(fluid.id),
      `Fluid ${fluid.id} must have a dedicated canonical SVG icon`
    );
    const standalone = buildStandaloneCapytorioIconSvg({
      itemId: fluid.id,
      color: fluid.cssColor,
    });
    assert.ok(standalone.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
  }

  // Verify every tech has at least one science pack or trigger resolvable to a dedicated icon
  assert.ok(CAPYTORIO_TECHS.length >= 200);
  for (const tech of CAPYTORIO_TECHS) {
    for (const sciId of Object.keys(tech.cost)) {
      assert.ok(
        hasDedicatedCapytorioIcon(sciId),
        `Tech ${tech.id} science pack ${sciId} must have a dedicated icon`
      );
    }
  }
});

test('Capytorio Alt-Mode badge spec preserves variantItemId for non-placeables and routes fluids to canonical icons', async () => {
  await ensureCapytorioCatalogLoaded();
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;

  const spec: CapytorioAltBadgeSpec = {
    key: '',
    iconKind: 'item',
    itemShape: 'crate',
    machineType: '',
    variantItemId: '',
    accentCss: '#ffffff',
    warn: false,
    blacklist: false,
  };

  // Place an assembler crafting iron_gear_wheel (non-placeable)
  const placedAsm = engine.placeMachine('assembling_machine_1', 6, 6, 0);
  assert.ok(placedAsm.ok, `Expected assembler placement ok: ${placedAsm.reason ?? ''}`);
  const asm1 = engine.getMachineAt(6, 6)!;
  engine.setAssemblerRecipeAt(6, 6, 'iron_gear_wheel');
  const populated1 = populateCapytorioAltBadgeSpec(engine, asm1, spec);
  assert.ok(populated1, 'Assembler crafting iron_gear_wheel should produce Alt-Mode badge');
  assert.equal(spec.iconKind, 'item');
  assert.equal(spec.variantItemId, 'iron_gear_wheel', 'Non-placeable recipe must keep variantItemId');
  const opts1 = resolveCanonicalAltBadgeIconOptions(spec);
  assert.ok(opts1);
  assert.equal(opts1!.itemId, 'iron_gear_wheel');

  // Place a pump filtered to crude_oil and verify fluid badge routes to canonical fluid SVG
  const placedPump = engine.placeMachine('pump', 10, 6, 0);
  assert.ok(placedPump.ok, `Expected pump placement ok: ${placedPump.reason ?? ''}`);
  const pump = engine.getMachineAt(10, 6)!;
  pump.pumpFilterFluidId = 'crude_oil';
  const populatedPump = populateCapytorioAltBadgeSpec(engine, pump, spec);
  assert.ok(populatedPump, 'Pump filtered to crude_oil should produce Alt-Mode badge');
  assert.equal(spec.iconKind, 'fluid');
  assert.equal(spec.variantItemId, 'crude_oil');
  const optsPump = resolveCanonicalAltBadgeIconOptions(spec);
  assert.ok(optsPump);
  assert.equal(optsPump!.itemId, 'crude_oil');
});

test('Capytorio UI static guard: every <CapytorioItemIcon> passes itemId and zero placeable-gated variantItemId props remain', () => {
  const uiDir = path.join(REPO_ROOT, 'src/capygame/capytorio/ui');
  const uiFiles = fs.readdirSync(uiDir).filter((f) => f.endsWith('.tsx'));
  assert.ok(uiFiles.length >= 6);

  const missingItemIdSites: string[] = [];
  const gatedVariantSites: string[] = [];

  for (const file of uiFiles) {
    if (file === 'CapytorioSlotIcon.tsx') continue;
    const content = fs.readFileSync(path.join(uiDir, file), 'utf8');

    const itemIconRegex = /<CapytorioItemIcon\b[\s\S]*?\/>/g;
    let match: RegExpExecArray | null;
    while ((match = itemIconRegex.exec(content)) !== null) {
      if (!/\bitemId\s*=/.test(match[0])) {
        const line = content.slice(0, match.index).split('\n').length;
        missingItemIdSites.push(`${file}:${line}`);
      }
    }

    const gatedRegex = /variantItemId\s*=\s*\{[^}]*\?\s*[^:]+:\s*undefined\s*\}/g;
    while ((match = gatedRegex.exec(content)) !== null) {
      const line = content.slice(0, match.index).split('\n').length;
      gatedVariantSites.push(`${file}:${line}`);
    }
  }

  assert.deepEqual(
    missingItemIdSites,
    [],
    `Found <CapytorioItemIcon> call sites omitting itemId: ${missingItemIdSites.join(', ')}`
  );
  assert.deepEqual(
    gatedVariantSites,
    [],
    `Found placeable-gated variantItemId call sites dropping non-placeable IDs: ${gatedVariantSites.join(', ')}`
  );

  // Also ensure AltIconRenderer contains zero text-drawing calls
  const altRendererSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src/capygame/capytorio/render/CapytorioAltIconRenderer.ts'),
    'utf8'
  );
  assert.ok(!altRendererSrc.includes('fillText('), 'CapytorioAltIconRenderer must not call fillText');
  assert.ok(!altRendererSrc.includes('strokeText('), 'CapytorioAltIconRenderer must not call strokeText');
});

test('Capytorio catalog loader self-heals stale crate shapes from older manifests or custom mods', async () => {
  await ensureCapytorioCatalogLoaded();
  const { applyPrecompiledCapytorioCatalog, getCapytorioItemMeta } = await import(
    '../core/CapytorioData'
  );
  const manifestPath = path.join(REPO_ROOT, 'public/data/capytorio/catalog-manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
    schemaVersion: number;
    catalog: Parameters<typeof applyPrecompiledCapytorioCatalog>[0];
  };
  assert.equal(manifest.schemaVersion, 2, 'Precompiled catalog manifest must be schemaVersion 2');

  const poisoned = structuredClone(manifest.catalog);
  poisoned.items.transport_belt.shape = 'crate';
  poisoned.items.inserter.shape = 'crate';
  poisoned.items.fast_transport_belt.shape = 'crate';
  poisoned.items.long_handed_inserter.shape = 'crate';

  try {
    applyPrecompiledCapytorioCatalog(poisoned, 'live_server');
    assert.equal(getCapytorioItemMeta('transport_belt').shape, 'belt_item');
    assert.equal(getCapytorioItemMeta('fast_transport_belt').shape, 'belt_item');
    assert.equal(getCapytorioItemMeta('inserter').shape, 'inserter_item');
    assert.equal(getCapytorioItemMeta('long_handed_inserter').shape, 'inserter_item');
  } finally {
    applyPrecompiledCapytorioCatalog(manifest.catalog, 'bundled');
  }
});

test('Capytorio3DRenderer dynamically grows belt-item InstancedMesh pools past initial capacity and prioritizes near-camera belts', async () => {
  await ensureCapytorioCatalogLoaded();
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;

  // 1. Place 280+ early belts packed with 8 iron_plate items each (> initial 2,048 pool)
  //    in the outer visibility ring (gx in [26..39], gz in [-15..14]) so they precede newer belts in engine.machines.
  let earlyPlates = 0;
  for (let gx = 26; gx < 40 && earlyPlates < 2240; gx++) {
    for (let gz = -15; gz < 15 && earlyPlates < 2240; gz++) {
      const placed = engine.placeMachine('transport_belt', gx, gz, 1);
      if (!placed.ok) continue;
      const m = engine.getMachineAt(gx, gz);
      if (!m) continue;
      for (let slot = 0; slot < 8; slot++) {
        m.beltItems.push({
          uid: 10000 + earlyPlates,
          item: 'iron_plate',
          progress: 0.1 + (slot % 4) * 0.22,
          lane: slot < 4 ? 0 : 1,
        });
        earlyPlates++;
      }
    }
  }
  assert.ok(earlyPlates > 2048, `Expected >2048 early plates, got ${earlyPlates}`);

  // 2. Place a newly built copper_plate belt right next to the camera (last in engine.machines)
  let nearGx = 2;
  let nearGz = 0;
  let nearCopperBelt = null;
  for (let gx = 2; gx <= 8 && !nearCopperBelt; gx++) {
    for (let gz = -4; gz <= 4 && !nearCopperBelt; gz++) {
      const placed = engine.placeMachine('transport_belt', gx, gz, 1);
      if (placed.ok) {
        nearGx = gx;
        nearGz = gz;
        nearCopperBelt = engine.getMachineAt(gx, gz);
      }
    }
  }
  assert.ok(nearCopperBelt, 'Near copper belt should place cleanly');
  for (let slot = 0; slot < 8; slot++) {
    nearCopperBelt!.beltItems.push({
      uid: 90000 + slot,
      item: 'copper_plate',
      progress: 0.12 + (slot % 4) * 0.22,
      lane: slot < 4 ? 0 : 1,
    });
  }

  // 3. Also place 40 belts packed with 8 radar items (320 > 256 low-traffic initial pool)
  //    to verify low-traffic pools grow cleanly as well.
  let lowTrafficItems = 0;
  for (let gx = -12; gx < -2 && lowTrafficItems < 320; gx++) {
    for (let gz = -10; gz < 10 && lowTrafficItems < 320; gz++) {
      const placed = engine.placeMachine('transport_belt', gx, gz, 1);
      if (!placed.ok) continue;
      const m = engine.getMachineAt(gx, gz);
      if (!m) continue;
      for (let slot = 0; slot < 8; slot++) {
        m.beltItems.push({
          uid: 50000 + lowTrafficItems,
          item: 'radar',
          progress: 0.12 + (slot % 4) * 0.22,
          lane: slot < 4 ? 0 : 1,
        });
        lowTrafficItems++;
      }
    }
  }
  assert.equal(lowTrafficItems, 320);

  const renderer = new Capytorio3DRenderer();
  try {
    const camX = capytorioGridToWorldX(0);
    const camZ = capytorioGridToWorldZ(0);
    renderer.sync(engine, camX, camZ, 0.016, 1.0, true, 26);

    const pools = (
      renderer as unknown as {
        itemInstancedByShape: Record<CapytorioItemShape, THREE.InstancedMesh>;
      }
    ).itemInstancedByShape;

    const plateMesh = pools.plate;
    const expectedPlates = earlyPlates + 8;
    assert.equal(
      plateMesh.count,
      expectedPlates,
      'All iron + newly placed copper plates must render once pool grows past 2,048'
    );
    assert.ok(
      plateMesh.instanceMatrix.count >= expectedPlates &&
        plateMesh.instanceMatrix.count <= MAX_DYNAMIC_ITEM_SHAPE_CAPACITY,
      `Plate pool should grow to power-of-2 capacity >= ${expectedPlates}, got ${plateMesh.instanceMatrix.count}`
    );
    assert.equal(plateMesh.visible, true);

    // Verify near-camera copper_plate belt occupies the FIRST 8 slots (prioritized before outer-ring iron belts!)
    const nearWx = capytorioGridToWorldX(nearGx);
    const nearWz = capytorioGridToWorldZ(nearGz);
    const halfTile = CAPYTORIO_TILE_SIZE * 0.55;
    const mat4 = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      plateMesh.getMatrixAt(i, mat4);
      pos.setFromMatrixPosition(mat4);
      assert.ok(
        Math.abs(pos.x - nearWx) <= halfTile && Math.abs(pos.z - nearWz) <= halfTile,
        `Near-camera copper plate slot ${i} should be emitted before outer-ring belts (got x=${pos.x.toFixed(2)}, z=${pos.z.toFixed(2)})`
      );
    }

    // Verify earlier outer-ring iron plates were preserved across the dynamic pool reallocation
    let outerRendered = 0;
    const minOuterWx = capytorioGridToWorldX(26) - halfTile;
    for (let i = 8; i < plateMesh.count; i++) {
      plateMesh.getMatrixAt(i, mat4);
      pos.setFromMatrixPosition(mat4);
      if (pos.x >= minOuterWx) outerRendered++;
    }
    assert.equal(
      outerRendered,
      earlyPlates,
      'All outer-ring plates must remain intact after dynamic pool growth'
    );

    // Verify low-traffic radar shape pool grew past 256 to render all 320 items
    const radarShape = resolveCapytorioItemShape('radar');
    const radarMesh = pools[radarShape];
    assert.equal(radarMesh.count, lowTrafficItems);
    assert.ok(
      radarMesh.instanceMatrix.count >= lowTrafficItems,
      `Low-traffic pool (${radarShape}) should grow past 256 to >= 320, got ${radarMesh.instanceMatrix.count}`
    );
  } finally {
    renderer.dispose();
  }
});

test('Capytorio3DRenderer always draws the entire factory regardless of horizontal distance or adaptive LOD contraction and grows belt pools past 3,072', async () => {
  await ensureCapytorioCatalogLoaded();
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;

  // Place furnaces, belts with items, and pipes at extreme west (-120) and east (+120) coordinates
  // (600 m apart, well beyond the legacy 100–130 m horizontal cutoff).
  const placedFarKeys: string[] = [];
  const farZones = [-120, 120];
  let farBeltsPlaced = 0;
  let farPipesPlaced = 0;
  for (const baseGx of farZones) {
    let placedFurnace = false;
    for (let dx = 0; dx <= 16 && !placedFurnace; dx += 4) {
      for (let dz = -12; dz <= 12 && !placedFurnace; dz += 4) {
        const res = engine.placeMachine('electric_furnace', baseGx + dx, dz, 0);
        if (res.ok) {
          const m = engine.getMachineAt(baseGx + dx, dz)!;
          placedFarKeys.push(`${m.gx},${m.gz}`);
          placedFurnace = true;
        }
      }
    }
    assert.ok(placedFurnace, `Expected far electric_furnace placement near gx=${baseGx}`);

    let placedBelt = false;
    for (let dx = 0; dx <= 16 && !placedBelt; dx++) {
      for (let dz = 16; dz <= 28 && !placedBelt; dz++) {
        const res = engine.placeMachine('transport_belt', baseGx + dx, dz, 1);
        if (res.ok) {
          const m = engine.getMachineAt(baseGx + dx, dz)!;
          m.beltItems.push({
            uid: 800000 + farBeltsPlaced,
            item: 'copper_plate',
            progress: 0.5,
            lane: 0,
          });
          farBeltsPlaced++;
          placedBelt = true;
        }
      }
    }
    assert.ok(placedBelt, `Expected far transport_belt placement near gx=${baseGx}`);

    let placedPipe = false;
    for (let dx = 0; dx <= 16 && !placedPipe; dx++) {
      for (let dz = -28; dz <= -16 && !placedPipe; dz++) {
        const res = engine.placeMachine('pipe', baseGx + dx, dz, 0);
        if (res.ok) {
          farPipesPlaced++;
          placedPipe = true;
        }
      }
    }
    assert.ok(placedPipe, `Expected far pipe placement near gx=${baseGx}`);
  }

  // Also test dynamic straight belt pool growth past initial 3,072 capacity
  let totalStraightBelts = farBeltsPlaced;
  for (let gx = -45; gx <= 45 && totalStraightBelts < 3200; gx++) {
    for (let gz = -45; gz <= 45 && totalStraightBelts < 3200; gz++) {
      const res = engine.placeMachine('transport_belt', gx, gz, 1);
      if (res.ok) {
        totalStraightBelts++;
      }
    }
  }
  assert.ok(
    totalStraightBelts > 3072,
    `Expected >3,072 straight belts placed for dynamic growth test, got ${totalStraightBelts}`
  );

  // Use Classic Mechanical theme to verify classic beltChassisInstanced pool growth and visibility
  // (Living Bio-World intentionally hides classic mechanical belt tracks to show bare-grass Sausage-Dog Belts).
  engine.applyBioWorldSettings({ visualTheme: 'classic' });
  const renderer = new Capytorio3DRenderer();
  try {
    renderer.setVisualTheme('classic');
    // Force adaptive LOD into Max Relief (viewDistanceScale = 0.42) and sync at 175 m altitude
    (
      renderer as unknown as { adaptiveLod: { viewDistanceScale: number } }
    ).adaptiveLod.viewDistanceScale = 0.42;

    const camX = capytorioGridToWorldX(0);
    const camZ = capytorioGridToWorldZ(0);
    renderer.sync(engine, camX, camZ, 0.016, 1.0, true, 175);

    const internal = renderer as unknown as {
      activeMachineGroups: Map<string, THREE.Group>;
      beltChassisInstanced: THREE.InstancedMesh;
      itemInstancedByShape: Record<CapytorioItemShape, THREE.InstancedMesh>;
      fluidPipeRenderer: { hubMesh: THREE.InstancedMesh };
    };

    for (const k of placedFarKeys) {
      assert.ok(
        internal.activeMachineGroups.has(k) || renderer.instancedMachineBatcher.hasMachine(k),
        `Far machine at (${k}) must always render even under Max Relief LOD`
      );
    }
    assert.equal(
      internal.beltChassisInstanced.count,
      totalStraightBelts,
      'All straight belts across the entire factory must render without horizontal culling or 3,072 cap clipping'
    );
    assert.ok(
      internal.beltChassisInstanced.instanceMatrix.count >= totalStraightBelts,
      `beltChassisInstanced pool should dynamically grow >= ${totalStraightBelts}, got ${internal.beltChassisInstanced.instanceMatrix.count}`
    );
    assert.equal(
      internal.beltChassisInstanced.visible,
      true,
      'Grown beltChassisInstanced must stay tracked by autoCullInstancedMeshes and remain visible'
    );
    const renderedBeltItemsOrRibbons =
      internal.itemInstancedByShape.plate.count +
      renderer.gpuBeltItemRenderer.getStats().activeItemCount +
      renderer.getBeltLaneRibbonCount();
    assert.equal(
      renderedBeltItemsOrRibbons,
      farBeltsPlaced,
      'Belt items on far west/east belts must always render (3D CPU/GPU items or wide-zoom lane ribbons)'
    );
    assert.equal(
      internal.fluidPipeRenderer.hubMesh.count,
      farPipesPlaced,
      'Fluid pipes on far west/east wings must always render'
    );
  } finally {
    renderer.dispose();
  }
});
