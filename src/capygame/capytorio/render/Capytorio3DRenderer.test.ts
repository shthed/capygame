import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  Capytorio3DRenderer,
  populateCapytorioAltBadgeSpec,
} from './CapytorioMeshBuilder';
import type { CapytorioAltBadgeSpec } from './CapytorioAltIconRenderer';
import { DEDICATED_CAPYTORIO_VARIANT_MODELS } from './CapytorioVariantModels';
import {
  resolveCapytorioCanvasPointerMode,
  resolveCapytorioClipboardPointerAction,
  sanitizeCapytorioStateShallow,
  shouldUseCanvasMouseDragMouselook,
} from '../CapytorioStateGuard';
import {
  CapytorioFactoryEngine,
  MAX_CAPYTORIO_SPILLED_ITEMS,
  capytorioGridToWorldX,
  capytorioGridToWorldZ,
  resolveCapytorioPlaceableSpec,
  sanitizeCapytorioState,
  tileKey,
} from '../sim/CapytorioFactoryEngine';
import {
  CAPYTORIO_ENTITY_CATALOG,
  CAPYTORIO_FUEL_ENERGY_MJ,
  CAPYTORIO_ITEM_CATALOG,
  CAPYTORIO_ITEM_SHAPES,
  CAPYTORIO_LANDING_PAD_STARTER_ITEMS,
  CAPYTORIO_LUA_PACK_FILES,
  CAPYTORIO_MACHINE_SPECS,
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  CAPYTORIO_RECIPES,
  CAPYTORIO_STARTER_POCKET_BUILDINGS,
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  CAPYTORIO_TECHS,
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
  RECIPE_BY_ID,
  TECH_BY_ID,
  applyCapytorioLuaPackBundle,
  applyCapytorioLuaSources,
  getCapytorioFootprint,
  getCapytorioItemMeta,
  getCapytorioLegacyGeneratorFuelDurationSec,
  readAllCanonicalLuaPacksFromNodeDisk,
  type CapytorioMachineType,
} from '../core/CapytorioData';
import { parseCapytorioLuaCatalog } from '../core/CapytorioLuaParser';
import { buildCapytorioPediaCatalog } from '../core/CapytorioPedia';
import {
  buildUnifiedInventory,
  filterCraftCatalog,
} from '../ui/CapytorioInventoryLogic';
import { CAPYGAME_TUTORIALS } from '../../engine/TutorialCatalog';

test('Capytorio3DRenderer: low-profile machines are immune to camera-fade, share pooled geometries, and track topologyRevision', () => {
  const engine = new CapytorioFactoryEngine();

  const rev0 = engine.topologyRevision;
  // Place 3 non-overlapping 3x3 electric furnaces spaced by 3 tiles along Z
  assert.equal(engine.placeMachine('electric_furnace', 0, 0, 1).ok, true);
  assert.equal(engine.placeMachine('electric_furnace', 0, 3, 1).ok, true);
  assert.equal(engine.placeMachine('electric_furnace', 0, 6, 1).ok, true);
  assert.equal(engine.placeMachine('inserter', -1, 0, 1).ok, true);
  assert.equal(engine.placeMachine('inserter', -1, 3, 1).ok, true);
  assert.equal(engine.placeMachine('inserter', 3, 0, 1).ok, true);
  assert.ok(engine.topologyRevision >= rev0 + 6, 'topologyRevision increments on each placement');

  const revBeforeRotate = engine.topologyRevision;
  assert.notEqual(engine.rotateMachineAt(-1, 0), null);
  assert.equal(engine.topologyRevision, revBeforeRotate + 1, 'topologyRevision increments on rotate');

  const renderer3d = new Capytorio3DRenderer();
  try {
    renderer3d.sync(
      engine,
      CAPYTORIO_WORLD_ORIGIN_X,
      CAPYTORIO_WORLD_ORIGIN_Z,
      0.016,
      1.25,
      true,
      26
    );

    // 1. Oblique mode (includeTallLandmark=false) yields zero occluders; chase mode yields ONLY beaconPillarGroup
    const obliqueOccluders: THREE.Object3D[] = [];
    renderer3d.collectOccluderCandidates(obliqueOccluders, false);
    assert.equal(obliqueOccluders.length, 0, 'Oblique top-down camera never fades Capytorio structures');

    const chaseOccluders: THREE.Object3D[] = [];
    renderer3d.collectOccluderCandidates(chaseOccluders, true);
    assert.equal(chaseOccluders.length, 1, '3D chase camera only exposes the tall Drop-Pod Beacon landmark');
    assert.equal(
      chaseOccluders[0].userData.__occluderRoot,
      chaseOccluders[0],
      'Beacon landmark carries self __occluderRoot so sub-parts never vanish independently'
    );

    // 2. Every placed furnace & inserter is GPU-instanced, carries ignoreCameraFade=true, and shares pooled geometries
    assert.equal(
      renderer3d.instancedMachineBatcher.getActiveCount(),
      6,
      'All 6 placed machines synced into instanced batcher'
    );
    const batchedMeshes = renderer3d.instancedMachineBatcher
      .getInstancedMeshes()
      .filter((m) => m.visible && m.count > 0);
    assert.ok(batchedMeshes.length >= 4, 'Batched instanced meshes are active for furnaces and inserters');
    const sharedGeos = new Set<THREE.BufferGeometry>();
    for (const im of batchedMeshes) {
      assert.equal(im.userData.ignoreCameraFade, true, 'Every instanced machine mesh resists partial fade');
      sharedGeos.add(im.geometry);
    }
    assert.ok(
      sharedGeos.size <= 22,
      `Expected <=22 shared pooled geometries across 3 furnaces + 3 inserters, got ${sharedGeos.size}`
    );

    // 3. Ground deck stays opaque at normal factory altitude for clean early-Z and SSAO depth
    const deckMesh = renderer3d.root.children.find(
      (c) => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry
    ) as THREE.Mesh | undefined;
    assert.ok(deckMesh, 'Ground deck mesh exists');
    const deckMat = deckMesh.material as THREE.MeshStandardMaterial;
    assert.equal(deckMat.transparent, false, 'Ground deck renders in opaque pass at normal altitude');
    assert.equal(deckMat.depthWrite, true, 'Ground deck writes to hardware depth buffer');
  } finally {
    renderer3d.dispose();
  }
});

test('Capytorio3DRenderer renders transparent 3D ghost models (and hides arrows) during blueprint paste', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();

  assert.equal(engine.placeMachine('belt', 0, 0, 1).ok, true);
  assert.equal(engine.placeMachine('belt', 1, 0, 2).ok, true);
  assert.equal(engine.placeMachine('inserter', 1, 1, 2).ok, true);
  assert.equal(engine.placeMachine('furnace', 2, 1, 0).ok, true);

  const selection = engine.selectMachinesInBox(0, 0, 2, 1);
  engine.captureBlueprint(selection, 'copy');
  engine.hoveredGx = 6;
  engine.hoveredGz = 6;

  const renderer = new Capytorio3DRenderer();
  renderer.sync(
    engine,
    capytorioGridToWorldX(6),
    capytorioGridToWorldZ(6),
    0.016,
    1.0,
    true,
    28
  );

  const ghostRoot = renderer.root.getObjectByName('CapytorioBlueprintGhostRoot');
  assert.ok(ghostRoot, 'Blueprint ghost root group exists in 3D scene');
  const visibleGhostGroups = ghostRoot.children.filter((c) => c.visible);
  assert.equal(visibleGhostGroups.length, 4, 'All 4 blueprint entries render as visible 3D ghost models');

  // Verify every visible ghost mesh uses transparent, depthWrite=false ghost materials
  let transparentMeshCount = 0;
  for (const group of visibleGhostGroups) {
    group.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (mesh.isMesh && mesh.visible && !mesh.userData.isGhostHiddenHeld) {
        const mat = mesh.material as THREE.Material;
        assert.equal(mat.transparent, true, 'Ghost mesh material must be transparent');
        assert.equal(mat.depthWrite, false, 'Ghost mesh material must disable depthWrite');
        transparentMeshCount++;
      }
    });
  }
  assert.ok(transparentMeshCount >= 10, 'Ghost models contain composite 3D geometry parts');

  // Verify dead arrow-only paste instanced mesh has been removed in favor of 3D ghosts
  const arrowInstanced = (renderer as unknown as { blueprintArrowInstanced?: THREE.InstancedMesh })
    .blueprintArrowInstanced;
  assert.equal(arrowInstanced, undefined, 'Dead arrow-only paste mesh is removed in favor of 3D ghosts');

  // Exiting paste mode hides all pooled 3D ghosts cleanly
  engine.clearClipboard();
  renderer.sync(
    engine,
    capytorioGridToWorldX(6),
    capytorioGridToWorldZ(6),
    0.016,
    1.1,
    true,
    28
  );
  assert.equal(
    ghostRoot.children.filter((c) => c.visible).length,
    0,
    'Pooled 3D ghosts hide cleanly when leaving paste mode'
  );

  // Large blueprint (> 512 entries): ground pad pool grows dynamically beyond 256 while detailed 3D ghosts stay capped <= 512
  const largeEntries = [];
  for (let i = 0; i < 600; i++) {
    largeEntries.push({
      dx: i % 30,
      dz: Math.floor(i / 30),
      toolId: 'transport_belt',
      baseType: 'belt' as const,
      dir: 1 as const,
    });
  }
  engine.clipboard = {
    mode: 'copy',
    label: 'Large 600 Ghost Test',
    canUndoCut: false,
    entries: largeEntries,
  };
  engine.clipboardToolState = 'paste';
  engine.pasteAnchor = { gx: -15, gz: -10 };
  renderer.sync(engine, 0, 0, 0.016, 1.2, true, 48);
  const bpTileInstanced = (
    renderer as unknown as { blueprintTileInstanced: THREE.InstancedMesh }
  ).blueprintTileInstanced;
  assert.equal(
    bpTileInstanced.count,
    600,
    'Dynamic blueprint pad pool must render all 600 footprint tiles beyond the legacy 256 cap'
  );
  const largeVisibleGhosts = ghostRoot.children.filter((c) => c.visible).length;
  assert.ok(
    largeVisibleGhosts > 0 && largeVisibleGhosts <= 512,
    `Detailed 3D ghosts must remain capped <= 512 for large blueprints (got ${largeVisibleGhosts})`
  );
  engine.clearClipboard();
  renderer.dispose();
});

test('Capytorio3DRenderer centers multi-tile models cleanly and syncs Alt-Mode overlay sprites without leaks', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();

  assert.equal(engine.placeMachine('assembling_machine_1', 0, 0, 0, 'iron_gear_wheel').ok, true);
  assert.equal(engine.placeMachine('electric_furnace', 4, 0, 0).ok, true);
  assert.equal(engine.placeMachine('splitter', 0, 4, 0).ok, true);
  engine.setSplitterConfigAt(0, 4, { outputPriority: 'left', filterItem: 'iron_ore' });

  const renderer = new Capytorio3DRenderer();
  try {
    // Alt-Mode defaults to ON
    assert.equal(engine.altModeEnabled, true);
    renderer.sync(engine, CAPYTORIO_WORLD_ORIGIN_X, CAPYTORIO_WORLD_ORIGIN_Z, 0.016, 1.0, true, 28);

    const altRoot = renderer.root.getObjectByName('CapytorioAltModeRoot');
    assert.ok(altRoot, 'Alt-Mode sprite root exists in 3D scene');
    assert.equal(altRoot.visible, true);
    assert.equal(renderer.hasVisibleAltOverlay(), true, 'Reports visible crisp Alt-Mode overlay');
    assert.ok(altRoot.children.length > 0, 'Alt-Mode sprites pooled');
    const firstSprite = altRoot.children[0] as THREE.Sprite;
    assert.equal(firstSprite.layers.mask, 1 << 2, 'Alt-Mode sprite isolated on Layer 2 (post-PP crisp overlay)');
    assert.equal(firstSprite.material.toneMapped, false, 'Alt-Mode sprite bypasses tone mapping');
    assert.equal(firstSprite.material.fog, false, 'Alt-Mode sprite bypasses atmospheric fog');

    // Toggle Alt-Mode OFF -> hides overlay cleanly
    assert.equal(engine.toggleAltMode(), false);
    renderer.sync(engine, CAPYTORIO_WORLD_ORIGIN_X, CAPYTORIO_WORLD_ORIGIN_Z, 0.016, 1.1, true, 28);
    assert.equal(altRoot.visible, false, 'Alt-Mode overlay hides when toggled OFF');
    assert.equal(renderer.hasVisibleAltOverlay(), false, 'Reports hidden Alt-Mode overlay when toggled OFF');

    // Toggle back ON
    assert.equal(engine.toggleAltMode(), true);
    renderer.sync(engine, CAPYTORIO_WORLD_ORIGIN_X, CAPYTORIO_WORLD_ORIGIN_Z, 0.016, 1.2, true, 28);
    assert.equal(altRoot.visible, true);
    assert.equal(renderer.hasVisibleAltOverlay(), true);
  } finally {
    renderer.dispose();
  }
});

test('Capytorio3DRenderer builds all 9 upgraded composite archetypes with live mechanical animations', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();

  // Ensure every archetype starter building has pocket stock available for placement
  const archetypes: CapytorioMachineType[] = [
    'drill',
    'furnace',
    'assembler',
    'generator',
    'lab',
    'splitter',
    'tunnel',
    'chest',
    'inserter',
  ];
  for (const mType of archetypes) {
    engine.addPocketItem(CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[mType], 5);
  }

  // Place all remaining 8 composite machine types on non-overlapping guaranteed dry starter clearing coordinates
  const placements: Array<[string, number, number]> = [
    ['electric_furnace', 1, -2],
    ['assembling_machine_1', 5, -2],
    ['steam_engine', -4, -2],
    ['lab', -8, -2],
    ['splitter', 0, 3],
    ['underground_belt', 3, 3],
    ['iron_chest', 5, 3],
    ['inserter', 7, 3],
  ];
  for (const [toolId, gx, gz] of placements) {
    assert.equal(engine.placeMachine(toolId, gx, gz, 0).ok, true, `Placed ${toolId}`);
  }

  // Locate a nearby ore tile that does not overlap the 8 placed buildings
  let oreGx = 0;
  let oreGz = 0;
  let foundOre = false;
  for (let r = 0; r <= 32 && !foundOre; r++) {
    for (let dx = -r; dx <= r && !foundOre; dx++) {
      for (let dz = -r; dz <= r && !foundOre; dz++) {
        if (
          engine.findFirstOreInFootprint(dx, dz, 3, 3) &&
          engine.placeMachine('electric_mining_drill', dx, dz, 0).ok
        ) {
          oreGx = dx;
          oreGz = dz;
          foundOre = true;
        }
      }
    }
  }
  assert.equal(foundOre, true, `Found ore patch for drill placement at (${oreGx},${oreGz})`);

  // Activate generator, assembler, lab, and inserter hold state so all sub-parts animate
  const gen = engine.machines.get(tileKey(-4, -2))!;
  gen.fuelTimer = 25;
  const asm = engine.machines.get(tileKey(5, -2))!;
  asm.recipeId = 'iron_gear_wheel';
  asm.craftProgress = 0.45;
  const lab = engine.machines.get(tileKey(-8, -2))!;
  lab.craftProgress = 0.5;
  const ins = engine.machines.get(tileKey(7, 3))!;
  ins.holdingItem = 'iron_plate';

  const renderer = new Capytorio3DRenderer();
  try {
    const cx = capytorioGridToWorldX(0);
    const cz = capytorioGridToWorldZ(0);
    renderer.sync(engine, cx, cz, 0.016, 1.0, true, 32);

    const activeGroups = (renderer as unknown as { activeMachineGroups: Map<string, THREE.Group> }).activeMachineGroups;
    const asmKey = tileKey(5, -2);
    const insKey = tileKey(7, 3);
    const asmState0 = renderer.instancedMachineBatcher.getMachineDebugState(asmKey);
    const insState0 = renderer.instancedMachineBatcher.getMachineDebugState(insKey);
    const labGroup = activeGroups.get(tileKey(-8, -2))!;
    const genGroup = activeGroups.get(tileKey(-4, -2))!;
    assert.ok(asmState0 && asmState0.mode === 'assembler', 'Assembler rendered via instanced batcher');
    assert.ok(insState0 && insState0.mode === 'inserter', 'Inserter rendered via instanced batcher');
    assert.ok(labGroup.userData.labRingA && labGroup.userData.labRingB, 'Lab has dual orbital gyro rings');
    assert.ok(genGroup.userData.flywheel, 'Generator has spoked brass flywheel');

    const gearA0 = asmState0.gearARotY ?? 0;
    const ringA0 = (labGroup.userData.labRingA as THREE.Object3D).rotation.x;
    const fw0 = (genGroup.userData.flywheel as THREE.Object3D).rotation.x;
    const jawClampedOffset = insState0.jawOffset ?? 0;

    // Release inserter item and advance time -> animations update cleanly
    ins.holdingItem = null;
    renderer.sync(engine, cx, cz, 0.016, 2.25, true, 32);

    const asmState1 = renderer.instancedMachineBatcher.getMachineDebugState(asmKey)!;
    const insState1 = renderer.instancedMachineBatcher.getMachineDebugState(insKey)!;
    assert.notEqual(asmState1.gearARotY, gearA0, 'Assembler toothed gear rotates');
    assert.notEqual((labGroup.userData.labRingA as THREE.Object3D).rotation.x, ringA0, 'Lab gyro ring rotates');
    assert.notEqual((genGroup.userData.flywheel as THREE.Object3D).rotation.x, fw0, 'Generator spoked flywheel spins');
    assert.ok(
      (insState1.jawOffset ?? 0) > jawClampedOffset,
      'Inserter pincer jaws open wider when empty vs clamped on held item'
    );
  } finally {
    renderer.dispose();
  }
});

test('Capytorio3DRenderer maintains 128x128 tile-exact terrain deck resolution while preserving 320 m world width', () => {
  const renderer = new Capytorio3DRenderer();
  try {
    const groundDeckGeo = (renderer as unknown as { groundDeckGeo: THREE.PlaneGeometry }).groundDeckGeo;
    assert.ok(groundDeckGeo, 'groundDeckGeo exists');
    assert.equal(groundDeckGeo.parameters.widthSegments, 128);
    assert.equal(groundDeckGeo.parameters.heightSegments, 128);
    assert.equal(groundDeckGeo.parameters.width, 320);
    assert.equal(groundDeckGeo.parameters.height, 320);
    assert.equal(groundDeckGeo.attributes.position.count, 129 * 129);
  } finally {
    renderer.dispose();
  }
});

test('Capytorio3DRenderer constructs distinct procedural 3D meshes & ghosts for all 29 dedicated variants and calibrates all 16 item shapes at Y = 0', () => {
  const renderer = new Capytorio3DRenderer();
  try {
    const engine = new CapytorioFactoryEngine();
    const internal = renderer as unknown as {
      createCompositeMachineMesh: (type: string, variantItemId?: string) => THREE.Group;
      createGhostMachineGroup: (type: string, variantItemId?: string) => THREE.Group;
      itemGeosByShape: Record<string, THREE.BufferGeometry>;
    };

    // 1. All 69 dedicated building variants produce distinct meshKey groups & transparent ghosts
    assert.equal(DEDICATED_CAPYTORIO_VARIANT_MODELS.size, 69);
    const seenGeoSignatures = new Set<string>();
    for (const variantId of DEDICATED_CAPYTORIO_VARIANT_MODELS) {
      const mapping = CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[variantId];
      assert.ok(mapping, `Variant ${variantId} exists in CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE`);
      const grp = internal.createCompositeMachineMesh(mapping.baseType, variantId);
      assert.equal(grp.userData.meshKey, variantId);
      if (variantId === 'burner_mining_drill') {
        assert.ok(grp.userData.asymmetricChute, 'burner_mining_drill must expose asymmetricChute for left/right flipping');
        assert.ok(grp.userData.asymmetricMirrorPart, 'burner_mining_drill must expose opposing firebox/smokestack mirror part');
        assert.ok(grp.userData.hearthMesh, 'burner_mining_drill must expose firebox hearthMesh');
      }
      if (variantId === 'gate') {
        assert.ok(grp.userData.gateLeaf, 'gate must expose gateLeaf for automated open/close animation');
      }
      let meshCount = 0;
      const geoUuids: string[] = [];
      grp.traverse((n) => {
        if (n instanceof THREE.Mesh) {
          meshCount++;
          geoUuids.push(n.geometry.uuid);
        }
      });
      assert.ok(
        meshCount >= 2,
        `Variant ${variantId} should compose multiple sub-meshes (got ${meshCount})`
      );
      seenGeoSignatures.add(geoUuids.sort().join(','));

      const ghost = internal.createGhostMachineGroup(mapping.baseType, variantId);
      assert.equal(ghost.userData.meshKey, variantId);
      assert.ok(
        ((ghost.userData.ghostPrimaryMeshes as THREE.Mesh[])?.length ?? 0) +
          ((ghost.userData.ghostAccentMeshes as THREE.Mesh[])?.length ?? 0) >=
          2,
        `Variant ${variantId} ghost converts sub-meshes cleanly`
      );
    }
    assert.equal(
      seenGeoSignatures.size,
      DEDICATED_CAPYTORIO_VARIANT_MODELS.size,
      'Every one of the 29 dedicated variants has a unique procedural geometry signature'
    );

    // 2. Verify live sync() animates beeport hovering drones, radar dish, sentry turret, and steam turbine
    engine.addPocketItem('beeport', 1);
    engine.addPocketItem('forager_bee', 4);
    engine.addPocketItem('radar', 1);
    engine.addPocketItem('laser_turret', 1);
    engine.addPocketItem('steam_turbine', 1);
    const spots: Array<{ id: string; gx: number; gz: number }> = [];
    let sx = 12;
    for (const vid of ['beeport', 'radar', 'laser_turret', 'steam_turbine']) {
      const fp = getCapytorioFootprint(CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[vid].baseType, vid, 0);
      for (let gz = -4; gz <= 20; gz += 4) {
        if (engine.canFootprintFit(sx, gz, fp.width, fp.height)) {
          if (engine.placeMachine(vid, sx, gz, 0).ok) {
            spots.push({ id: vid, gx: sx, gz });
            break;
          }
        }
      }
      sx += 5;
    }
    assert.equal(spots.length, 4);
    renderer.sync(
      engine,
      capytorioGridToWorldX(18),
      capytorioGridToWorldZ(0),
      1 / 60,
      2.5,
      true,
      40
    );
    const activeMap = (renderer as unknown as { activeMachineGroups: Map<string, THREE.Group> })
      .activeMachineGroups;
    const roboSpot = spots.find((s) => s.id === 'beeport')!;
    const roboGroup = activeMap.get(tileKey(roboSpot.gx, roboSpot.gz));
    assert.ok(roboGroup, 'Beeport synced to activeMachineGroups');
    const drones = roboGroup.userData.roboDrones as THREE.Object3D[];
    assert.equal(drones.length, 6);
    assert.equal(drones.filter((d) => d.visible).length, 4, '4 beeport drones visible with 4 pocket bots');
    // Also verify adding 2 more bots activates all 6 pooled drones
    engine.addPocketItem('worker_bee', 2);
    renderer.sync(
      engine,
      capytorioGridToWorldX(18),
      capytorioGridToWorldZ(0),
      1 / 60,
      2.6,
      true,
      40
    );
    assert.equal(drones.filter((d) => d.visible).length, 6, 'All 6 beeport drones visible with 6 bots');

    // 3. Verify all 65 CAPYTORIO_ITEM_SHAPES geometries exist, are grounded at Y = 0, and fit belt slot pitch
    assert.equal(CAPYTORIO_ITEM_SHAPES.length, 65);
    for (const shape of CAPYTORIO_ITEM_SHAPES) {
      const geo = internal.itemGeosByShape[shape];
      assert.ok(geo instanceof THREE.BufferGeometry, `Geometry exists for item shape ${shape}`);
      geo.computeBoundingBox();
      const bb = geo.boundingBox!;
      assert.ok(Math.abs(bb.min.y) < 0.01, `Shape ${shape} grounded at Y = 0 (min.y=${bb.min.y})`);
      const sizeX = bb.max.x - bb.min.x;
      const sizeZ = bb.max.z - bb.min.z;
      assert.ok(sizeX <= 0.78, `Shape ${shape} width fits belt lane (sizeX=${sizeX.toFixed(3)})`);
      assert.ok(
        sizeZ >= 0.45 && sizeZ <= 0.72,
        `Shape ${shape} Z pitch calibrated for belt lanes (sizeZ=${sizeZ.toFixed(3)})`
      );
    }

    // 4. Verify zero catalog items fall back to 'crate' (every item & building has a dedicated sculpted 3D silhouette)
    const crateFallbacks: string[] = [];
    for (const meta of Object.values(CAPYTORIO_ITEM_CATALOG)) {
      if (meta.shape === 'crate') {
        crateFallbacks.push(meta.id);
      }
    }
    assert.deepEqual(
      crateFallbacks,
      [],
      `Catalog items should not fall back to 'crate': ${crateFallbacks.join(', ')}`
    );
  } finally {
    renderer.dispose();
  }
});

test('Curved left and right transport belt decks, chassis, and rails have outward/upward CCW triangle winding', () => {
  const renderer = new Capytorio3DRenderer();
  try {
    const internal = renderer as unknown as {
      curvedDeckLeftGeo: THREE.BufferGeometry;
      curvedDeckRightGeo: THREE.BufferGeometry;
      curvedChassisLeftGeo: THREE.BufferGeometry;
      curvedChassisRightGeo: THREE.BufferGeometry;
      curvedRailLeftGeo: THREE.BufferGeometry;
      curvedRailRightGeo: THREE.BufferGeometry;
    };

    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();
    const vC = new THREE.Vector3();
    const ab = new THREE.Vector3();
    const ac = new THREE.Vector3();
    const faceNormal = new THREE.Vector3();
    const storedNormal = new THREE.Vector3();

    // 1. Both left and right curved decks must have EVERY triangle wound CCW upward (+Y)
    for (const [label, geo] of [
      ['curvedDeckLeftGeo', internal.curvedDeckLeftGeo],
      ['curvedDeckRightGeo', internal.curvedDeckRightGeo],
    ] as const) {
      const pos = geo.getAttribute('position');
      const idx = geo.getIndex()!;
      assert.ok(idx.count >= 28 * 3, `${label} has expected curved deck triangles`);
      for (let i = 0; i < idx.count; i += 3) {
        vA.fromBufferAttribute(pos, idx.getX(i));
        vB.fromBufferAttribute(pos, idx.getX(i + 1));
        vC.fromBufferAttribute(pos, idx.getX(i + 2));
        ab.subVectors(vB, vA);
        ac.subVectors(vC, vA);
        faceNormal.crossVectors(ab, ac);
        assert.ok(
          faceNormal.y > 0,
          `${label} triangle ${i / 3} must face +Y upward (got normal.y=${faceNormal.y})`
        );
      }
    }

    // 2. Curved chassis & rail bands must match their outward vertex normals on every triangle
    for (const [label, geo] of [
      ['curvedChassisLeftGeo', internal.curvedChassisLeftGeo],
      ['curvedChassisRightGeo', internal.curvedChassisRightGeo],
      ['curvedRailLeftGeo', internal.curvedRailLeftGeo],
      ['curvedRailRightGeo', internal.curvedRailRightGeo],
    ] as const) {
      const pos = geo.getAttribute('position');
      const nrm = geo.getAttribute('normal');
      const idx = geo.getIndex()!;
      let signedVolume6 = 0;
      for (let i = 0; i < idx.count; i += 3) {
        const i0 = idx.getX(i);
        const i1 = idx.getX(i + 1);
        const i2 = idx.getX(i + 2);
        vA.fromBufferAttribute(pos, i0);
        vB.fromBufferAttribute(pos, i1);
        vC.fromBufferAttribute(pos, i2);
        ab.subVectors(vB, vA);
        ac.subVectors(vC, vA);
        faceNormal.crossVectors(ab, ac);
        assert.ok(faceNormal.lengthSq() > 1e-10, `${label} triangle ${i / 3} is non-degenerate`);
        faceNormal.normalize();
        storedNormal.fromBufferAttribute(nrm, i0);
        assert.ok(
          faceNormal.dot(storedNormal) > 0.5,
          `${label} triangle ${i / 3} geometric normal must align with outward vertex normal (dot=${faceNormal.dot(storedNormal).toFixed(3)})`
        );
        signedVolume6 += vA.dot(ab.copy(vB).cross(vC));
      }
      assert.ok(
        signedVolume6 > 0,
        `${label} must have strictly positive signed volume (got ${(signedVolume6 / 6).toFixed(4)})`
      );
    }
  } finally {
    renderer.dispose();
  }
});

test('Capytorio3DRenderer.dispose() disposes every InstancedMesh GPU buffer and HUD integrity uses 0..100 scale', () => {
  const renderer = new Capytorio3DRenderer();
  const instancedMeshes: THREE.InstancedMesh[] = [];
  renderer.root.traverse((obj) => {
    if ((obj as THREE.InstancedMesh).isInstancedMesh) {
      instancedMeshes.push(obj as THREE.InstancedMesh);
    }
  });
  assert.ok(instancedMeshes.length >= 20, `Expected >=20 InstancedMesh objects, found ${instancedMeshes.length}`);

  let disposedCount = 0;
  for (const inst of instancedMeshes) {
    const origDispose = inst.dispose.bind(inst);
    inst.dispose = () => {
      disposedCount += 1;
      return origDispose();
    };
  }

  renderer.dispose();
  assert.equal(
    disposedCount,
    instancedMeshes.length,
    'Every InstancedMesh under Capytorio3DRenderer.root must have .dispose() called'
  );
  assert.equal(renderer.root.children.length, 0, 'Capytorio3DRenderer.root cleared after dispose');

  const hudSrc =
    fs.readFileSync(
      path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioHud.tsx'),
      'utf8'
    ) +
    '\n' +
    fs.readFileSync(
      path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioMachineInspectorModal.tsx'),
      'utf8'
    );
  assert.ok(
    hudSrc.includes('{Math.round(inspectedTile.machine.integrity ?? 100)}%'),
    'CapytorioHud renders machine.integrity directly on 0..100 scale'
  );
  assert.ok(
    !hudSrc.includes('(inspectedTile.machine.integrity ?? 1) * 100'),
    'CapytorioHud must not multiply 0..100 integrity by 100'
  );
  assert.ok(
    hudSrc.includes('30s +20% speed overclock'),
    'Repair button tooltip matches 30s overclock duration in useRepairPackAt()'
  );
});

test('Capytorio satin metal PBR calibration and icon-only Alt-Mode badge resolution', () => {
  const renderer = new Capytorio3DRenderer();
  try {
    const pbr = renderer.getPbrCalibrationSummary();
    assert.ok(pbr.steelDarkRoughness >= 0.65, 'Dark steel uses satin-matte industrial roughness');
    assert.ok(pbr.steelLightRoughness >= 0.5, 'Light steel avoids mirror-like sky glare');
    assert.ok(pbr.steelLightEnvMapIntensity <= 0.55, 'Light steel clamps sky IBL reflections');
    assert.ok(pbr.brassRoughness >= 0.44, 'Brass gears use brushed satin roughness');
    assert.ok(pbr.copperRoughness >= 0.44, 'Copper coils use brushed satin roughness');
  } finally {
    renderer.dispose();
  }

  // Verify icon renderer never draws canvas text labels in Alt-Mode badges
  const iconRendererSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/render/CapytorioAltIconRenderer.ts'),
    'utf8'
  );
  assert.equal(iconRendererSrc.includes('fillText('), false, 'Alt-Mode badge renderer draws zero fillText');
  assert.equal(iconRendererSrc.includes('strokeText('), false, 'Alt-Mode badge renderer draws zero strokeText');

  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  // Power the grid so operational machines display crafting/item icons instead of no-power warning
  assert.equal(engine.placeMachine('generator', -6, -6, 0).ok, true);
  const gen = engine.getMachineAt(-6, -6);
  assert.ok(gen);
  gen.fuelTimer = 60;
  engine.step(0.1);

  assert.equal(engine.placeMachine('assembling_machine_1', 0, 0, 0, 'iron_gear_wheel').ok, true);
  assert.equal(engine.placeMachine('assembling_machine_1', 4, 0, 0, 'transport_belt').ok, true);
  assert.equal(engine.placeMachine('electric_furnace', 8, 0, 0).ok, true);
  const furn = engine.getMachineAt(8, 0);
  assert.ok(furn);
  furn.outputBuffer.copper_plate = 2;

  assert.equal(engine.placeMachine('inserter', 0, 4, 0).ok, true);
  engine.setInserterConfigAt(0, 4, { filters: ['iron_plate'], filterMode: 'blacklist' });

  const spec: CapytorioAltBadgeSpec = {
    key: '',
    iconKind: 'item',
    itemShape: 'ore',
    machineType: '',
    variantItemId: '',
    accentCss: '#ffffff',
    warn: false,
    blacklist: false,
  };

  // Assembler crafting intermediate item -> item shape icon ('gear')
  const asmGear = engine.getMachineAt(0, 0)!;
  assert.equal(populateCapytorioAltBadgeSpec(engine, asmGear, spec), true);
  assert.equal(spec.iconKind, 'item');
  assert.equal(spec.itemShape, 'gear');
  assert.equal(spec.warn, false);

  // Assembler crafting placeable building -> machine icon ('belt')
  const asmBelt = engine.getMachineAt(4, 0)!;
  assert.equal(populateCapytorioAltBadgeSpec(engine, asmBelt, spec), true);
  assert.equal(spec.iconKind, 'machine');
  assert.equal(spec.machineType, 'belt');
  assert.equal(spec.variantItemId, 'transport_belt');

  // Furnace smelting copper plates -> item shape icon ('plate')
  assert.equal(populateCapytorioAltBadgeSpec(engine, furn, spec), true);
  assert.equal(spec.iconKind, 'item');
  assert.equal(spec.itemShape, 'plate');

  // Blacklisted filter inserter -> item icon + blacklist flag
  const ins = engine.getMachineAt(0, 4)!;
  assert.equal(populateCapytorioAltBadgeSpec(engine, ins, spec), true);
  assert.equal(spec.iconKind, 'item');
  assert.equal(spec.itemShape, 'plate');
  assert.equal(spec.blacklist, true);

  // Unpowered assembler -> warn_power alert icon
  engine.powerEfficiency = 0;
  assert.equal(populateCapytorioAltBadgeSpec(engine, asmGear, spec), true);
  assert.equal(spec.iconKind, 'warn_power');
  assert.equal(spec.warn, true);
});

test('Factorio 2.1.26 Catalog Integrity: zero banned legacy names, zero duplicates, no rocket_control_unit, exact footprints, v2 rejection, categories parser, UFO furnaces & wood fuel', () => {
  // 1. Zero banned legacy strings across item, machine, recipe, tech, tutorial, and Capypedia catalogs
  const bannedLegacyPatterns: Array<{ label: string; regex: RegExp }> = [
    { label: 'Smart Inserter', regex: /Smart Inserter/i },
    { label: 'Electric Foundry', regex: /Electric Foundry/i },
    { label: 'Coal Steam Generator', regex: /Coal Steam Generator/i },
    { label: 'Science Lab', regex: /Science Lab/i },
    { label: 'Belt Splitter', regex: /Belt Splitter/i },
    { label: 'Underground Tunnel', regex: /Underground Tunnel/i },
    { label: 'Supply Chest', regex: /Supply Chest/i },
    { label: 'standalone Mining Drill', regex: /(?<!Electric |Burner |Big )Mining Drill/i },
    { label: 'Starter Building', regex: /Starter (?:Quickbar )?Building/i },
    { label: 'Base Machine', regex: /\bBase Machine\b/i },
  ];
  const pediaCatalog = buildCapytorioPediaCatalog();
  const textsToCheck: Array<{ source: string; text: string }> = [
    ...Object.entries(CAPYTORIO_ITEM_CATALOG).map(([id, meta]) => ({
      source: `item:${id}`,
      text: `${meta.name} | ${meta.shortName}`,
    })),
    ...Object.entries(CAPYTORIO_MACHINE_SPECS).map(([id, spec]) => ({
      source: `machineSpec:${id}`,
      text: `${spec.name} | ${spec.shortName} | ${spec.description}`,
    })),
    ...CAPYTORIO_RECIPES.map((r) => ({ source: `recipe:${r.id}`, text: r.name })),
    ...CAPYTORIO_TECHS.map((t) => ({
      source: `tech:${t.id}`,
      text: `${t.name} | ${t.subtitle} | ${t.effectSummary}`,
    })),
    ...CAPYGAME_TUTORIALS.map((tut) => ({
      source: `tutorial:${tut.id}`,
      text: `${tut.title} | ${tut.summary} | ${tut.steps.map((s) => `${s.title} ${s.instruction} ${s.controlHint}`).join(' ')}`,
    })),
    ...pediaCatalog.map((e) => ({
      source: `pedia:${e.id}`,
      text: `${e.title} | ${e.subtitle} | ${e.description} | ${e.sourceSummary ?? ''} | ${e.stats.map((s) => `${s.label} ${s.value}`).join(' ')} | ${e.tips.join(' ')}`,
    })),
  ];
  for (const { source, text } of textsToCheck) {
    for (const { label, regex } of bannedLegacyPatterns) {
      assert.equal(
        regex.test(text),
        false,
        `Found banned legacy string "${label}" in ${source}: ${text}`
      );
    }
  }

  // 2. Zero duplicate IDs in buildUnifiedInventory (showAllItems: true) and filterCraftCatalog across all tabs
  const freshEngine = new CapytorioFactoryEngine();
  const invAll = buildUnifiedInventory(freshEngine.getUiSnapshot(), {
    searchQuery: '',
    showAllItems: true,
  });
  const invIds = invAll.entries.map((e) => e.id);
  assert.equal(new Set(invIds).size, invIds.length, 'buildUnifiedInventory must have zero duplicate IDs');

  const craftTabs = ['logistics', 'production', 'intermediate', 'combat', 'science', 'lua'] as const;
  const seenRecipeIdsAcrossTabs = new Set<string>();
  const pocketRecipes = CAPYTORIO_RECIPES.filter((r) => r.pocketCraftable);
  for (const tab of craftTabs) {
    const filtered = filterCraftCatalog(freshEngine.getUiSnapshot().pocketItems, pocketRecipes, {
      craftGroup: tab,
      searchQuery: '',
      showOnlyCraftable: false,
    });
    const tabIds = filtered.recipes.map((r) => r.id);
    assert.equal(new Set(tabIds).size, tabIds.length, `filterCraftCatalog(${tab}) must have zero duplicate IDs`);
    for (const rid of tabIds) {
      assert.equal(
        seenRecipeIdsAcrossTabs.has(rid),
        false,
        `Recipe ${rid} appeared in multiple crafting tabs (duplicate in ${tab})`
      );
      seenRecipeIdsAcrossTabs.add(rid);
    }
  }

  // 3. Zero rocket_control_unit / rocket-control-unit entries anywhere + exact Factorio 2.1.26 rocket_part recipe
  assert.equal(Object.prototype.hasOwnProperty.call(CAPYTORIO_ITEM_CATALOG, 'rocket_control_unit'), false);
  assert.equal(RECIPE_BY_ID.has('rocket_control_unit'), false);
  assert.equal(
    CAPYTORIO_RECIPES.some(
      (r) =>
        r.result === 'rocket_control_unit' ||
        r.ingredients.some((ing) => ing.item === 'rocket_control_unit')
    ),
    false
  );
  for (const packFile of CAPYTORIO_LUA_PACK_FILES) {
    const rawPack = fs.readFileSync(path.resolve(process.cwd(), 'public/data/capytorio', packFile), 'utf8');
    assert.equal(
      /rocket[_-]control[_-]unit/i.test(rawPack),
      false,
      `${packFile} must not contain rocket-control-unit`
    );
  }
  const rocketPart = RECIPE_BY_ID.get('rocket_part');
  assert.ok(rocketPart, 'rocket_part recipe must exist');
  assert.deepEqual(rocketPart.ingredients, [
    { item: 'processing_unit', count: 10 },
    { item: 'low_density_structure', count: 10 },
    { item: 'rocket_fuel', count: 10 },
  ]);

  // 4. Exact footprints for Stage 1 aligned entities
  assert.deepEqual(getCapytorioFootprint('furnace', 'electric_furnace', 0), { width: 3, height: 3 });
  assert.deepEqual(getCapytorioFootprint('furnace', 'stone_furnace', 0), { width: 2, height: 2 });
  assert.deepEqual(getCapytorioFootprint('furnace', 'steel_furnace', 0), { width: 2, height: 2 });
  assert.deepEqual(getCapytorioFootprint('drill', 'electric_mining_drill', 0), { width: 3, height: 3 });
  assert.deepEqual(getCapytorioFootprint('assembler', 'assembling_machine_1', 0), { width: 3, height: 3 });
  assert.deepEqual(getCapytorioFootprint('lab', 'lab', 0), { width: 3, height: 3 });
  assert.deepEqual(getCapytorioFootprint('splitter', 'splitter', 0), { width: 2, height: 1 });
  assert.deepEqual(getCapytorioFootprint('splitter', 'splitter', 1), { width: 1, height: 2 });
  assert.deepEqual(getCapytorioFootprint('chest', 'small_electric_pole', 0), { width: 1, height: 1 });
  assert.deepEqual(getCapytorioFootprint('chest', 'medium_electric_pole', 0), { width: 1, height: 1 });
  assert.deepEqual(getCapytorioFootprint('chest', 'big_electric_pole', 0), { width: 2, height: 2 });
  assert.deepEqual(getCapytorioFootprint('chest', 'substation', 0), { width: 2, height: 2 });

  // 5. Clean rejection of legacy version: 2..7 saves by BOTH shallow & full sanitizers + Envelope v1 acceptance
  const validEnv = freshEngine.serialize();
  assert.equal(validEnv.format, 'capytorio-save-envelope');
  assert.equal(validEnv.schemaVersion, 2);
  assert.equal(
    sanitizeCapytorioStateShallow(validEnv),
    validEnv,
    'Shallow guard accepts Envelope v1 zero-clone (returns same reference)'
  );
  assert.ok(sanitizeCapytorioState(validEnv), 'Full sanitizer accepts Envelope v1');
  const legacyV7 = {
    version: 7,
    mapGen: validEnv.surfaces.capys_world.mapGen,
    machines: [],
    pocketItems: {},
    unlockedTechs: [],
  };
  assert.equal(sanitizeCapytorioStateShallow(legacyV7), undefined, 'Shallow guard rejects legacy version 7');
  assert.equal(sanitizeCapytorioState(legacyV7), undefined, 'Full sanitizer rejects legacy version 7');
  const legacyV6 = { ...legacyV7, version: 6 };
  assert.equal(sanitizeCapytorioStateShallow(legacyV6), undefined, 'Shallow guard rejects legacy version 6');
  assert.equal(sanitizeCapytorioState(legacyV6), undefined, 'Full sanitizer rejects legacy version 6');
  const legacyV5 = { ...legacyV7, version: 5 };
  assert.equal(sanitizeCapytorioStateShallow(legacyV5), undefined, 'Shallow guard rejects legacy version 5');
  assert.equal(sanitizeCapytorioState(legacyV5), undefined, 'Full sanitizer rejects legacy version 5');
  const legacyV4 = { ...legacyV7, version: 4 };
  assert.equal(sanitizeCapytorioStateShallow(legacyV4), undefined, 'Shallow guard rejects legacy version 4');
  assert.equal(sanitizeCapytorioState(legacyV4), undefined, 'Full sanitizer rejects legacy version 4');
  const legacyV3 = { ...legacyV7, version: 3 };
  assert.equal(sanitizeCapytorioStateShallow(legacyV3), undefined, 'Shallow guard rejects legacy version 3');
  assert.equal(sanitizeCapytorioState(legacyV3), undefined, 'Full sanitizer rejects legacy version 3');
  const legacyV2 = { ...legacyV7, version: 2 };
  assert.equal(sanitizeCapytorioStateShallow(legacyV2), undefined, 'Shallow guard rejects legacy version 2');
  assert.equal(sanitizeCapytorioState(legacyV2), undefined, 'Full sanitizer rejects legacy version 2');

  // 5B. Protected recovery items land on dry ground, resist spill eviction, and round-trip in v7 saves
  const recEngine = new CapytorioFactoryEngine();
  recEngine.resetToBlankStarterField();
  recEngine.beltEndSpillEnabled = true;
  assert.equal(recEngine.spawnProtectedRecoveryItem('processing_unit', 0, 0), true);
  assert.equal(recEngine.spilledItems.length, 1);
  assert.equal(recEngine.spilledItems[0].isProtectedRecovery, true);
  const landedGx = Math.round(recEngine.spilledItems[0].lx / CAPYTORIO_TILE_SIZE);
  const landedGz = Math.round(recEngine.spilledItems[0].lz / CAPYTORIO_TILE_SIZE);
  assert.equal(recEngine.isTileWater(landedGx, landedGz), false, 'Protected recovery item must land on dry ground');

  // Saturate spilledItems with settled unprotected items and verify belt spill eviction never drops protected item
  for (let i = 0; i < MAX_CAPYTORIO_SPILLED_ITEMS + 5; i++) {
    recEngine.spilledItems.push({
      uid: 10000 + i,
      item: 'iron_ore',
      lx: 5,
      y: 0,
      lz: 5,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      vrx: 0,
      vrz: 0,
      squish: 0,
      settled: true,
      ageSec: 5,
    });
  }
  recEngine.addPocketItem('transport_belt', 1);
  const spillBelt = recEngine.placeMachine('transport_belt', 6, 0, 1).machine!;
  spillBelt.beltItems.push({ item: 'copper_ore', progress: 0.99, lane: 0, edgeProgress: 0.99 });
  for (let i = 0; i < 15; i++) recEngine.step(0.05);
  assert.ok(
    recEngine.spilledItems.some((s) => s.item === 'processing_unit' && s.isProtectedRecovery === true),
    'Protected recovery item must survive MAX_CAPYTORIO_SPILLED_ITEMS belt spill eviction'
  );
  const v7RoundTrip = new CapytorioFactoryEngine(recEngine.serialize());
  assert.ok(
    v7RoundTrip.spilledItems.some((s) => s.item === 'processing_unit' && s.isProtectedRecovery === true),
    'Protected recovery flag must persist across v7 serialize/hydrate'
  );

  // 5C. Shoreline-edge protected recovery items never bounce or separate onto adjacent water tiles
  const shoreEngine = new CapytorioFactoryEngine();
  let shoreGx = 0;
  let shoreGz = 0;
  let foundShore = false;
  for (let r = 1; r <= 120 && !foundShore; r++) {
    for (let dz = -r; dz <= r && !foundShore; dz++) {
      for (let dx = -r; dx <= r && !foundShore; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        if (!shoreEngine.isTileWater(dx, dz) && shoreEngine.isTileWater(dx + 1, dz)) {
          shoreGx = dx;
          shoreGz = dz;
          foundShore = true;
        }
      }
    }
  }
  assert.equal(foundShore, true, 'Found dry shoreline tile adjacent to water');
  const edgeLx = shoreGx * CAPYTORIO_TILE_SIZE + CAPYTORIO_TILE_SIZE * 0.49;
  const edgeLz = shoreGz * CAPYTORIO_TILE_SIZE;
  for (let i = 0; i < 30; i++) {
    assert.equal(shoreEngine.spawnProtectedRecoveryItem('iron_plate', edgeLx, edgeLz), true);
  }
  for (let step = 0; step < 240; step++) {
    shoreEngine.step(1 / 30);
  }
  const settledOnWater = shoreEngine.spilledItems.filter((sp) =>
    shoreEngine.isTileWater(
      Math.round(sp.lx / CAPYTORIO_TILE_SIZE),
      Math.round(sp.lz / CAPYTORIO_TILE_SIZE)
    )
  ).length;
  assert.equal(
    settledOnWater,
    0,
    `Expected 0 protected recovery items settled on water after shoreline edge pop, got ${settledOnWater}`
  );

  // 6. parseCapytorioLuaCatalog handles Factorio 2.1 categories = {"smelting"} / {"rocket-building"} & 0.5s default energy_required
  const f21Lua = `
    data:extend({
      {
        type = "recipe",
        name = "test-smelt-bar",
        categories = { "smelting" },
        ingredients = { { type = "item", name = "iron-ore", amount = 1 } },
        results = { { type = "item", name = "iron-plate", amount = 1 } }
      },
      {
        type = "recipe",
        name = "test-rocket-stage",
        categories = { "rocket-building" },
        ingredients = { { type = "item", name = "iron-plate", amount = 2 } },
        results = { { type = "item", name = "rocket-part", amount = 1 } }
      }
    })
  `;
  const parsedF21 = parseCapytorioLuaCatalog(f21Lua, 'data:extend({})');
  assert.equal(parsedF21.recipes.length, 2);
  assert.equal(parsedF21.recipes[0].station, 'furnace');
  assert.equal(parsedF21.recipes[0].pocketCraftable, false);
  assert.equal(parsedF21.recipes[0].craftTimeSec, 0.5);
  assert.equal(parsedF21.recipes[1].pocketCraftable, false);
  assert.equal(parsedF21.recipes[1].craftTimeSec, 0.5);

  // 7. UFO Landing Pad electric_furnace stock (16 + 4 starter = 20), tech lock, & wood tree harvest/fuel
  assert.equal(CAPYTORIO_LANDING_PAD_STARTER_ITEMS.electric_furnace, 16);
  assert.equal(CAPYTORIO_STARTER_POCKET_BUILDINGS.electric_furnace, 4);
  assert.equal(
    freshEngine.getLandingPadItemCount('electric_furnace') + freshEngine.getPocketItemCount('electric_furnace'),
    20
  );
  const efRecipe = RECIPE_BY_ID.get('electric_furnace');
  assert.ok(efRecipe);
  assert.equal(efRecipe.unlockedByDefault, false);
  assert.equal(efRecipe.requiredTechId, 'advanced_material_processing_2');
  assert.equal(freshEngine.isRecipeUnlocked('electric_furnace'), false);
  assert.equal(getCapytorioLegacyGeneratorFuelDurationSec('wood'), 5.0);

  let sampleTree: [number, number] | null = null;
  for (let gx = -80; gx <= 80 && !sampleTree; gx++) {
    for (let gz = -80; gz <= 80 && !sampleTree; gz++) {
      if (freshEngine.hasTreeAt(gx, gz)) sampleTree = [gx, gz];
    }
  }
  assert.ok(sampleTree, 'Found tree for wood harvest & steam engine burn verification');
  assert.equal(freshEngine.handMineAt(sampleTree![0], sampleTree![1], 2), 'wood');
  assert.equal(freshEngine.getPocketItemCount('wood'), 3);
  assert.equal(freshEngine.fallenTrees.length, 1);
  assert.ok(freshEngine.getFallenOrangeCount() >= 1);
  assert.equal(freshEngine.placeMachine('steam_engine', 4, 0, 1).ok, true);
  assert.equal(freshEngine.insertPocketFuelToGenerator(4, 0, 3), 3);
  assert.equal(freshEngine.getPocketItemCount('wood'), 0);
  const gen = freshEngine.getMachineAt(4, 0)!;
  assert.ok(gen.fuelTimer > 0 && gen.fuelTimer <= getCapytorioLegacyGeneratorFuelDurationSec('wood') + 0.01);
});

test('Capytorio desktop mouse-only controls: floating joystick movement, right-drag empty ground, middle-drag anywhere, 3D chase split, and keyboardless HUD parity', () => {
  const baseInput = {
    pointerType: 'mouse' as const,
    button: 0,
    cameraMode: 'oblique' as const,
    selectedTool: 'mine',
    isSmartDragTool: false,
    canStartBeltReorient: false,
    hasActiveRailPreview: false,
    hasDemolishableAtCursor: false,
    isUfoAirFlightActive: false,
    isDrivingVehicleOrTrain: false,
    mouselookEnabled: true,
  };

  // 1. Oblique desktop left-drag in Hand/Inspect or regular placeable tools walks via floating joystick (matching mobile touch)
  assert.equal(
    resolveCapytorioCanvasPointerMode(baseInput),
    'joystick_move',
    'Desktop mouse left-drag in Hand/Inspect must walk via floating joystick'
  );
  assert.equal(
    resolveCapytorioCanvasPointerMode({ ...baseInput, selectedTool: 'stone_furnace' }),
    'joystick_move',
    'Desktop mouse left-drag with regular non-smart building walks like mobile touch (click places 1, drag moves)'
  );
  assert.equal(
    resolveCapytorioCanvasPointerMode({
      ...baseInput,
      selectedTool: 'transport_belt',
      isSmartDragTool: true,
    }),
    'smart_belt',
    'Smart-drag linear tools (belts/pipes/poles/rails) still smart-drag on left-drag'
  );
  assert.equal(
    resolveCapytorioCanvasPointerMode({ ...baseInput, canStartBeltReorient: true }),
    'reorient_belt',
    'Dragging from an inspected/rotated belt in Hand/Inspect still reorients belts'
  );
  assert.equal(
    resolveCapytorioCanvasPointerMode({
      ...baseInput,
      pointerType: 'touch',
      selectedTool: 'none',
      canStartBeltReorient: true,
    }),
    'joystick_move',
    'Dragging from a belt in Unselected / Move mode must walk/pan without reorienting belts'
  );
  assert.equal(
    resolveCapytorioCanvasPointerMode({
      ...baseInput,
      pointerType: 'mouse',
      selectedTool: 'none',
      canStartBeltReorient: true,
    }),
    'joystick_move',
    'Mouse left-drag in Unselected / Move mode must walk/pan without reorienting belts'
  );
  assert.equal(
    resolveCapytorioCanvasPointerMode({ ...baseInput, selectedTool: 'demolish' }),
    'demolish',
    'Demolish tool still drag-demolishes on left-drag'
  );

  // 2. Right-drag demolishes on buildings / cancels rail preview, and walks on empty ground even while holding a belt tool
  assert.equal(
    resolveCapytorioCanvasPointerMode({
      ...baseInput,
      button: 2,
      selectedTool: 'transport_belt',
      isSmartDragTool: true,
      hasDemolishableAtCursor: false,
    }),
    'joystick_move',
    'Right-drag on empty ground moves freely without unequipping active belt/build tool'
  );
  assert.equal(
    resolveCapytorioCanvasPointerMode({
      ...baseInput,
      button: 2,
      selectedTool: 'transport_belt',
      isSmartDragTool: true,
      hasDemolishableAtCursor: true,
    }),
    'demolish',
    'Right-click/drag over an existing structure still demolishes'
  );
  assert.equal(
    resolveCapytorioCanvasPointerMode({
      ...baseInput,
      button: 2,
      hasActiveRailPreview: true,
      hasDemolishableAtCursor: true,
    }),
    'cancel_rail_preview',
    'Right-click cancels active rail planner preview first'
  );

  // 3. Middle-drag ALWAYS moves regardless of tool, building under cursor, or camera mode
  assert.equal(
    resolveCapytorioCanvasPointerMode({
      ...baseInput,
      button: 1,
      selectedTool: 'transport_belt',
      isSmartDragTool: true,
      hasDemolishableAtCursor: true,
    }),
    'joystick_move',
    'Middle-drag always moves in Oblique mode with any tool'
  );
  assert.equal(
    resolveCapytorioCanvasPointerMode({
      ...baseInput,
      button: 1,
      cameraMode: 'chase',
    }),
    'joystick_move',
    'Middle-drag always moves in 3D Chase mode'
  );

  // 4. Driving vehicles/trains & flying UFO route left-drag to joystick movement even if a belt tool was selected
  assert.equal(
    resolveCapytorioCanvasPointerMode({
      ...baseInput,
      selectedTool: 'transport_belt',
      isSmartDragTool: true,
      isDrivingVehicleOrTrain: true,
    }),
    'joystick_move',
    'Left-drag while embarked in a vehicle or train always drives/throttles'
  );
  assert.equal(
    resolveCapytorioCanvasPointerMode({
      ...baseInput,
      selectedTool: 'transport_belt',
      isSmartDragTool: true,
      isUfoAirFlightActive: true,
    }),
    'joystick_move',
    'Left-drag while flying UFO in Capytorio always steers flight smoothly'
  );

  // 5. 3D Chase camera splits left-drag = walk and right-drag = orbit so zero keyboard is needed in 3D Chase too
  assert.equal(
    resolveCapytorioCanvasPointerMode({ ...baseInput, cameraMode: 'chase', button: 0 }),
    'joystick_move',
    '3D Chase left-drag walks like mobile touch'
  );
  assert.equal(
    resolveCapytorioCanvasPointerMode({ ...baseInput, cameraMode: 'chase', button: 2 }),
    'mouselook_orbit',
    '3D Chase right-drag orbits the 3D camera'
  );

  // 6. shouldUseCanvasMouseDragMouselook keeps Forest/Universe unchanged while enabling joystick in Capytorio
  assert.equal(
    shouldUseCanvasMouseDragMouselook({
      pointerType: 'mouse',
      button: 0,
      mouselookEnabled: true,
      isCapytorioPlaying: false,
      capytorioCameraMode: 'oblique',
    }),
    true,
    'Outside Capytorio (Forest Games / Infinite Zoom), mouse-drag mouselook remains enabled'
  );
  assert.equal(
    shouldUseCanvasMouseDragMouselook({
      pointerType: 'mouse',
      button: 0,
      mouselookEnabled: true,
      isCapytorioPlaying: true,
      capytorioCameraMode: 'oblique',
    }),
    false,
    'Inside Capytorio Oblique, mouse-drag never routes to no-op mouselook'
  );
  assert.equal(
    shouldUseCanvasMouseDragMouselook({
      pointerType: 'mouse',
      button: 1,
      mouselookEnabled: true,
      isCapytorioPlaying: true,
      capytorioCameraMode: 'chase',
    }),
    false,
    'Inside Capytorio 3D Chase, middle-drag moves instead of orbiting'
  );
  assert.equal(
    shouldUseCanvasMouseDragMouselook({
      pointerType: 'mouse',
      button: 2,
      mouselookEnabled: true,
      isCapytorioPlaying: true,
      capytorioCameraMode: 'chase',
    }),
    true,
    'Inside Capytorio 3D Chase, right-drag orbits the camera'
  );

  // 7. Engine read-only hasDemolishableAt tracks structures accurately
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  assert.equal(engine.hasDemolishableAt(6, 6), false, 'Empty ground tile is not demolishable');
  assert.equal(engine.placeMachine('transport_belt', 6, 6, 1).ok, true);
  assert.equal(engine.hasDemolishableAt(6, 6), true, 'Placed belt tile is demolishable');
  assert.equal(engine.demolishAt(6, 6), 'belt');
  assert.equal(engine.hasDemolishableAt(6, 6), false, 'Demolished tile is no longer demolishable');

  // 8. Verify CapyGameView, Quickbar, VehicleHudBar, and TelemetryReadout keyboardless mouse wiring
  const viewSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );
  assert.match(viewSrc, /resolveCapytorioCanvasPointerMode\(/);
  assert.match(viewSrc, /shouldUseCanvasMouseDragMouselook\(/);
  assert.match(viewSrc, /onMouseDown=\{\(e\) => \{\s*if \(e\.button === 1\)/);
  assert.doesNotMatch(viewSrc, /onUfoBoostChange/);
  assert.match(viewSrc, /variant="ufo_prompt"[\s\S]*?onEnterOrbitFromUfo=\{handleEnterOrbitFromUfo\}/);

  const quickbarSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioQuickbar.tsx'),
    'utf8'
  );
  assert.match(quickbarSrc, /onSelectTool\(selected \? 'none' : toolId, false\)/);
  assert.match(quickbarSrc, /onRotateDir\(true\)/);

  const vehicleBarSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioVehicleHudBar.tsx'),
    'utf8'
  );
  assert.match(vehicleBarSrc, /startVehicleFireHold/);

  const telemetrySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/components/TelemetryReadout.tsx'),
    'utf8'
  );
  assert.doesNotMatch(telemetrySrc, /data-testid="ufo-boost-btn"/);
  assert.doesNotMatch(telemetrySrc, /data-testid="enter-orbit-ufo-prompt-btn"/);
  assert.match(telemetrySrc, /data-testid="enter-orbit-ufo-btn"/);

  const hudSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioHud.tsx'),
    'utf8'
  );
  assert.ok(
    hudSrc.includes('{snap.history.canRedo && (') &&
      hudSrc.includes('data-testid="capytorio-redo-btn"'),
    'CapytorioHud must conditionally render capytorio-redo-btn only when snap.history.canRedo is true'
  );
});

test('Zoomed-out belt lane ribbons activate cleanly at wide altitude without leaking individual 3D belt item instances', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.addPocketItem('transport_belt', 16);
  for (let x = 0; x < 12; x++) {
    assert.equal(engine.placeMachine('transport_belt', x, 0, 1).ok, true);
    const b = engine.getMachineAt(x, 0)!;
    b.beltItems.push(
      { item: 'iron_plate', progress: 0.25, lane: 0 },
      { item: 'iron_plate', progress: 0.75, lane: 0 },
      { item: 'copper_plate', progress: 0.5, lane: 1 }
    );
  }
  engine.step(1 / 60);

  const renderer = new Capytorio3DRenderer();
  try {
    const cx = CAPYTORIO_WORLD_ORIGIN_X + 6 * CAPYTORIO_TILE_SIZE;
    const cz = CAPYTORIO_WORLD_ORIGIN_Z;

    // Close & mid zoom (alt = 30m and 150m): individual 3D items stay active, ribbons off
    renderer.sync(engine, cx, cz, 1 / 60, 1.0, true, 30, undefined, 58, 900);
    assert.equal(renderer.getBeltLaneRibbonCount(), 0, 'Close zoom must render individual 3D items, not ribbons');
    renderer.sync(engine, cx, cz, 1 / 60, 1.05, true, 150, undefined, 58, 900);
    assert.equal(renderer.getBeltLaneRibbonCount(), 0, 'Mid zoom (150m) must keep individual 3D items crisp, not merge into bars');

    // Wide sub-pixel zoom (alt = 320m -> itemScreenPx < 1.8px while renderBeltItems & useDetailedBelts remain active): ribbons ON!
    renderer.sync(engine, cx, cz, 1 / 60, 1.1, true, 320, undefined, 58, 900);
    const ribbonCount = renderer.getBeltLaneRibbonCount();
    const expectedRibbons = engine.getBeltTransportLines().length * 2;
    assert.ok(
      ribbonCount === expectedRibbons && ribbonCount < 12,
      `12-tile dual-lane straight belt (36 items) should coalesce into ${expectedRibbons} slope-aligned lane ribbons (got ${ribbonCount})`
    );
    assert.equal(
      renderer.gpuBeltItemRenderer.getStats().activeItemCount,
      0,
      'GPU individual belt items must hide when zoomed-out ribbons are active'
    );
    const internal = renderer as unknown as {
      itemInstancedByShape: Record<string, THREE.InstancedMesh>;
    };
    let cpuBeltItems = 0;
    for (const mesh of Object.values(internal.itemInstancedByShape)) {
      cpuBeltItems += mesh.count;
    }
    assert.equal(cpuBeltItems, 0, 'CPU individual belt items must not leak when zoomed-out ribbons are active');
  } finally {
    renderer.dispose();
  }
});

test('CapytorioFluidPipeRenderer dirty-caches static pipe matrices on stationary frames and updates when topology or fluid changes', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.addPocketItem('pipe', 8);
  for (let x = 0; x < 4; x++) {
    assert.equal(engine.placeMachine('pipe', x, 0, 0).ok, true);
  }

  const renderer = new Capytorio3DRenderer();
  try {
    const pipeRenderer = renderer.fluidPipeRenderer;
    const internal = pipeRenderer as unknown as {
      hubMesh: THREE.InstancedMesh;
      windowMesh: THREE.InstancedMesh;
    };
    const cx = CAPYTORIO_WORLD_ORIGIN_X;
    const cz = CAPYTORIO_WORLD_ORIGIN_Z;

    pipeRenderer.sync(engine, cx, cz, 200, 1.0);
    const hubVer1 = internal.hubMesh.instanceMatrix.version;
    const winColorVer1 = internal.windowMesh.instanceColor!.version;
    assert.equal(internal.hubMesh.count, 4);

    // Stationary frame with unchanged topology & fluid -> ZERO matrix or color uploads
    pipeRenderer.sync(engine, cx + 1, cz + 1, 200, 1.016);
    assert.equal(
      internal.hubMesh.instanceMatrix.version,
      hubVer1,
      'Stationary frame must skip pipe hub instanceMatrix upload'
    );
    assert.equal(
      internal.windowMesh.instanceColor!.version,
      winColorVer1,
      'Unchanged fluid must skip sight-glass instanceColor upload'
    );

    // Adding a pipe bumps topologyRevision -> static matrices refresh
    assert.equal(engine.placeMachine('pipe', 4, 0, 0).ok, true);
    pipeRenderer.sync(engine, cx + 1, cz + 1, 200, 1.032);
    assert.equal(internal.hubMesh.count, 5);
    assert.ok(
      internal.hubMesh.instanceMatrix.version > hubVer1,
      'Topology change must refresh static pipe hub matrices'
    );
  } finally {
    renderer.dispose();
  }
});

test('Capytorio3DRenderer disposes per-instance powerSwitchLedMat and speakerBeaconMat on teardown (NEW-3)', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;
  assert.equal(engine.placeMachine('power_switch', 2, 0, 0).ok, true);
  assert.equal(engine.placeMachine('programmable_speaker', 5, 0, 0).ok, true);

  const renderer = new Capytorio3DRenderer();
  let switchMatDisposed = false;
  let speakerMatDisposed = false;
  try {
    renderer.sync(engine, CAPYTORIO_WORLD_ORIGIN_X, CAPYTORIO_WORLD_ORIGIN_Z, 0.016, 1.0, true);
    const activeGroups = (
      renderer as unknown as { activeMachineGroups: Map<number, THREE.Group> }
    ).activeMachineGroups;
    for (const grp of activeGroups.values()) {
      const swMat = grp.userData.powerSwitchLedMat as THREE.Material | undefined;
      if (swMat) {
        const orig = swMat.dispose.bind(swMat);
        swMat.dispose = () => {
          switchMatDisposed = true;
          orig();
        };
      }
      const spMat = grp.userData.speakerBeaconMat as THREE.Material | undefined;
      if (spMat) {
        const orig = spMat.dispose.bind(spMat);
        spMat.dispose = () => {
          speakerMatDisposed = true;
          orig();
        };
      }
    }
  } finally {
    renderer.dispose();
  }
  assert.equal(switchMatDisposed, true, 'power_switch per-instance powerSwitchLedMat must be disposed');
  assert.equal(speakerMatDisposed, true, 'programmable_speaker per-instance speakerBeaconMat must be disposed');
});

test('Phase 4 Audit 1: bee construction template disposal, sub-renderer InstancedMesh teardown, and fallen-tree culling', async () => {
  const { CapytorioBeeConstructionAnimator } = await import(
    '../bio/render/CapytorioBeeConstructionAnimator'
  );
  const { CapytorioBeeConstructionSystem } = await import(
    '../bio/CapytorioBeeConstructionSystem'
  );
  const { CapytorioPowerWireRenderer } = await import('./CapytorioPowerWireRenderer');
  const { CapytorioFluidPipeRenderer } = await import('./CapytorioFluidPipeRenderer');
  const { CapytorioBeltOverlayRenderer } = await import('../belt/CapytorioBeltOverlayRenderer');
  const { CapytorioSpacePlatformRenderer } = await import('../space/CapytorioSpacePlatformRenderer');

  // 1. CapytorioBeeConstructionAnimator invokes disposeBuildingTemplate on job removal & dispose
  const animator = new CapytorioBeeConstructionAnimator();
  const beeSys = new CapytorioBeeConstructionSystem();
  const disposedGroups: THREE.Group[] = [];
  const createTemplate = () => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial()));
    return g;
  };
  const job = beeSys.enqueueJob({
    toolId: 'assembling_machine_1',
    gx: 2,
    gz: 2,
    dir: 0,
  });
  assert.ok(job, 'enqueueJob must create a bee construction job');
  animator.sync({
    system: beeSys,
    timeSec: 0.1,
    showStarterBees: false,
    getTerrainYAtLocal: () => 0,
    createBuildingTemplate: createTemplate,
    disposeBuildingTemplate: (g) => {
      disposedGroups.push(g);
    },
  });
  assert.equal(disposedGroups.length, 0);
  // Remove the job -> sync must dispose its template group
  beeSys.removeJobById(job.id);
  animator.sync({
    system: beeSys,
    timeSec: 0.2,
    showStarterBees: false,
    getTerrainYAtLocal: () => 0,
    createBuildingTemplate: createTemplate,
    disposeBuildingTemplate: (g) => {
      disposedGroups.push(g);
    },
  });
  assert.equal(disposedGroups.length, 1, 'Completed/canceled bee job must dispose building template');
  // Enqueue another job and dispose animator -> must also invoke disposeBuildingTemplate
  beeSys.enqueueJob({
    toolId: 'stone_furnace',
    gx: 6,
    gz: 2,
    dir: 0,
  });
  animator.sync({
    system: beeSys,
    timeSec: 0.3,
    showStarterBees: false,
    getTerrainYAtLocal: () => 0,
    createBuildingTemplate: createTemplate,
    disposeBuildingTemplate: (g) => {
      disposedGroups.push(g);
    },
  });
  animator.dispose();
  assert.equal(disposedGroups.length, 2, 'Animator dispose() must dispose active building templates');

  // 2. PowerWireRenderer hides noPowerMesh when zero unpowered machines exist & disposes cleanly
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;
  const powerWire = new CapytorioPowerWireRenderer();
  powerWire.sync(engine, 1.0);
  const pwInternal = powerWire as unknown as { noPowerMesh: THREE.InstancedMesh };
  assert.equal(pwInternal.noPowerMesh.visible, false, 'noPowerMesh must hide when unpowered count is 0');
  powerWire.dispose();

  const pipeRenderer = new CapytorioFluidPipeRenderer();
  pipeRenderer.dispose();
  const beltOverlay = new CapytorioBeltOverlayRenderer();
  beltOverlay.dispose();
  const spacePlatform = new CapytorioSpacePlatformRenderer();
  spacePlatform.dispose();

  // 3. Fallen-tree distance culling hides instanced meshes when all trees are beyond camera range
  const rendererA = new Capytorio3DRenderer();
  const rendererB = new Capytorio3DRenderer();
  try {
    engine.fallenTrees.push({
      uid: 9991,
      originGx: 0,
      originGz: 0,
      lx: 5000,
      y: 0,
      lz: 5000,
      vx: 0,
      vy: 0,
      vz: 0,
      fallYaw: 0,
      tipAngle: Math.PI * 0.5,
      tipVel: 0,
      rollAngle: 0,
      rollVel: 0,
      yawVel: 0,
      style: 1,
      treeScale: 1,
      canopyHex: 0x3b7a3a,
      isDry: false,
      orangesRemaining: 2,
      rollDropAccum: 0,
      hasLanded: true,
      settled: true,
      ageSec: 5,
      nudgeCooldownSec: 0,
    });
    rendererA.sync(engine, CAPYTORIO_WORLD_ORIGIN_X, CAPYTORIO_WORLD_ORIGIN_Z, 0.016, 1.0, true);
    const rInternal = rendererA as unknown as {
      fallenTreeTrunkInstanced: THREE.InstancedMesh;
      fallenTreeCanopyInstanced: THREE.InstancedMesh;
      fallenTreeOrangeInstanced: THREE.InstancedMesh;
    };
    assert.equal(rInternal.fallenTreeTrunkInstanced.count, 0);
    assert.equal(rInternal.fallenTreeTrunkInstanced.visible, false);
    assert.equal(rInternal.fallenTreeCanopyInstanced.visible, false);
    assert.equal(rInternal.fallenTreeOrangeInstanced.visible, false);
  } finally {
    // Double dispose on rendererA must not prematurely drop activeRendererCount below 1
    rendererA.dispose();
    rendererA.dispose();
    rendererB.dispose();
  }
});

test('Capytorio3DRenderer: Auto Ultra 1024px hardware gating, close-range opaque groundDeck & northward oblique bias', () => {
  const engine = new CapytorioFactoryEngine();
  const renderer = new Capytorio3DRenderer();
  try {
    // Desktop-class hardware automatically upgrades Auto mode to Ultra 1024px
    renderer.setTerrainHardwareCaps({
      isSoftwareGl: false,
      maxTextureSize: 8192,
      hardwareConcurrency: 8,
      deviceMemoryGb: 16,
      isMobileDevice: false,
    });
    assert.equal(renderer.planetarySurfaceLayer.getTerrainQualityMode(), 'ultra');

    // Software GL falls back cleanly to Standard 512px
    renderer.setTerrainHardwareCaps({
      isSoftwareGl: true,
      maxTextureSize: 8192,
      hardwareConcurrency: 8,
      deviceMemoryGb: 16,
      isMobileDevice: false,
    });
    assert.equal(renderer.planetarySurfaceLayer.getTerrainQualityMode(), 'standard');

    // Close ground level (26 m): groundDeck must remain opaque with depthWrite enabled
    const focusX = CAPYTORIO_WORLD_ORIGIN_X;
    const focusZ = CAPYTORIO_WORLD_ORIGIN_Z;
    renderer.sync(engine, focusX, focusZ, 0.016, 1.0, true, 26, undefined, 58, 1080, 0.48);
    const rInternals = renderer as unknown as {
      groundDeck: THREE.Mesh;
      waterDeck: THREE.Mesh;
    };
    const deckMat = rInternals.groundDeck.material as THREE.MeshStandardMaterial;
    assert.equal(deckMat.transparent, false, 'Close groundDeck must keep transparent=false to preserve depthWrite');
    assert.equal(deckMat.depthWrite, true, 'Close groundDeck must keep depthWrite=true');

    // Oblique mid-altitude (210 m, portrait mobile aspect): groundDeck biases northward (-Z)
    renderer.sync(engine, focusX, focusZ, 0.016, 1.0, true, 210, undefined, 58, 1080, 0.48);
    assert.ok(
      rInternals.groundDeck.position.z < focusZ - 10,
      `Expected northward groundDeck bias at oblique mid-altitude (got z=${rInternals.groundDeck.position.z}, focusZ=${focusZ})`
    );
    // By 340 m, groundDeck has completed crossfade cleanly into crisp 2.5 m/texel Ring 0
    renderer.sync(engine, focusX, focusZ, 0.016, 1.0, true, 340, undefined, 58, 1080, 0.48);
    assert.equal(rInternals.groundDeck.visible, false, 'groundDeck should finish handing off to Ring 0 by 340 m');

    // Ore plates use polygonOffset to avoid Z-fighting and hide cleanly above groundDeck handoff (~450 m)
    const rProps = renderer as unknown as {
      orePlateInstanced: THREE.InstancedMesh;
      cliffInstanced: THREE.InstancedMesh;
      treeCanopyInstanced: THREE.InstancedMesh;
    };
    const orePlateMat = rProps.orePlateInstanced.material as THREE.MeshStandardMaterial;
    assert.equal(orePlateMat.polygonOffset, true, 'orePlateMat must enable polygonOffset to prevent groundDeck Z-fighting');
    renderer.sync(engine, focusX, focusZ, 0.016, 1.0, true, 450, undefined, 58, 1080, 0.48);
    assert.equal(rProps.orePlateInstanced.visible, false, 'orePlateInstanced must hide by 450 m so Ring 0 renders ores cleanly');

    // Above unified mid-altitude handoff (720 m), 3D cliffs & 3D trees hand off cleanly to directional Ring 0-2
    renderer.sync(engine, focusX, focusZ, 0.016, 1.0, true, 720, undefined, 58, 1080, 0.48);
    assert.equal(rProps.cliffInstanced.visible, false, '3D cliffs hand off to directional Ring 0-2 above 680 m');
    assert.equal(rProps.treeCanopyInstanced.visible, false, '3D trees hand off to Ring 0-2 above 660 m');
  } finally {
    renderer.dispose();
  }
});

test('Capytorio3DRenderer Wave 1 visual fixes: Classic pumpjack/centrifuge/steam_engine, 4-tier Turbo belts, articulated stack_inserter, 2x6 fluid_wagon, distinct rail chain signals & Bio scale/orientation parity', async () => {
  const { CapytorioRailRenderer } = await import('../rail/CapytorioRailRenderer');
  const renderer = new Capytorio3DRenderer();
  const railRenderer = new CapytorioRailRenderer();
  try {
    const internal = renderer as unknown as {
      createCompositeMachineMesh: (type: string, variantItemId?: string, quality?: string) => THREE.Group;
      createGhostMachineGroup: (type: string, variantItemId?: string) => THREE.Group;
      beltDeckInstancedByTier: THREE.InstancedMesh[];
      beltDeckCurveLeftByTier: THREE.InstancedMesh[];
      beltDeckCurveRightByTier: THREE.InstancedMesh[];
    };
    const railInternal = railRenderer as unknown as {
      chainSignalPostInstanced: THREE.InstancedMesh;
      chainSignalLampInstanced: THREE.InstancedMesh;
      signalPostInstanced: THREE.InstancedMesh;
      carTrimInstanced: THREE.InstancedMesh;
    };

    // 1. Classic Mechanical theme checks
    renderer.setVisualTheme('classic');
    railRenderer.setVisualTheme('classic');

    // Tier-4 Turbo belt pools exist (4 tiers: Yellow, Red, Blue, Green Turbo)
    assert.equal(internal.beltDeckInstancedByTier.length, 4, 'Straight belt decks must cover all 4 speed tiers');
    assert.equal(internal.beltDeckCurveLeftByTier.length, 4, 'Left curved belt decks must cover all 4 speed tiers');
    assert.equal(internal.beltDeckCurveRightByTier.length, 4, 'Right curved belt decks must cover all 4 speed tiers');

    // Dedicated Classic archetypes: pumpjack, centrifuge, steam_engine
    const pumpjack = internal.createCompositeMachineMesh('drill', 'pumpjack');
    assert.equal(pumpjack.userData.meshKey, 'pumpjack');
    assert.equal(pumpjack.userData.isPumpjackBeam, true);
    assert.ok(pumpjack.userData.spinPart, 'Classic pumpjack must expose nodding beam spinPart');
    const pjBeam = pumpjack.userData.spinPart as THREE.Object3D;
    pjBeam.updateMatrixWorld(true);
    const pjHorsehead = pjBeam.children[1] as THREE.Mesh;
    const pjHorseBox = new THREE.Box3().setFromObject(pjHorsehead);
    assert.ok(
      pjHorseBox.min.z < -2.2 && pjHorseBox.max.z < -1.1,
      `Classic pumpjack horsehead must curve forward over wellhead (-Z), got z=[${pjHorseBox.min.z.toFixed(2)}, ${pjHorseBox.max.z.toFixed(2)}]`
    );

    const centrifuge = internal.createCompositeMachineMesh('assembler', 'centrifuge');
    assert.equal(centrifuge.userData.meshKey, 'centrifuge');
    assert.ok(centrifuge.userData.gearA && centrifuge.userData.gearB, 'Classic centrifuge must expose twin spinning rotors');

    const steamEngine = internal.createCompositeMachineMesh('generator', 'steam_engine');
    assert.equal(steamEngine.userData.meshKey, 'steam_engine');
    assert.ok(steamEngine.userData.flywheel, 'Classic steam_engine must expose spinning flywheel');
    assert.equal(steamEngine.userData.fireboxMesh, undefined, 'Classic steam_engine must not have a coal firebox');

    // Articulated 2-bone IK stack_inserter (no longer a 4-box static stub)
    const stackIns = internal.createCompositeMachineMesh('inserter', 'stack_inserter');
    assert.ok(stackIns.userData.turret, 'stack_inserter must expose turret');
    assert.ok(stackIns.userData.shoulderPivot, 'stack_inserter must expose shoulderPivot');
    assert.ok(stackIns.userData.elbowPivot, 'stack_inserter must expose elbowPivot');
    assert.ok(stackIns.userData.wristPivot, 'stack_inserter must expose wristPivot');
    assert.ok(stackIns.userData.jawL && stackIns.userData.jawR, 'stack_inserter must expose pincer jaws');
    assert.ok(stackIns.userData.heldMount, 'stack_inserter must expose heldMount');

    // Turbo underground & splitter no longer use the 2-box Lava stub
    const turboTunnel = internal.createCompositeMachineMesh('tunnel', 'turbo_underground_belt');
    assert.ok(turboTunnel.userData.tunnelInputRoot && turboTunnel.userData.tunnelOutputRoot, 'turbo_underground_belt must use animated input/output tunnel hoods');

    // Fluid wagon placement ghost fits native 2x6 footprint (not 1x1 box)
    const fluidGhost = internal.createGhostMachineGroup('chest', 'fluid_wagon');
    fluidGhost.updateMatrixWorld(true);
    const fluidSize = new THREE.Vector3();
    new THREE.Box3().setFromObject(fluidGhost).getSize(fluidSize);
    assert.ok(fluidSize.z > 10 && fluidSize.z < 16, `fluid_wagon ghost must be 6 tiles long (~14m), got ${fluidSize.z.toFixed(2)}`);
    assert.ok(fluidSize.x > 2.5 && fluidSize.x < 5.5, `fluid_wagon ghost must be 2 tiles wide (~4.3m), got ${fluidSize.x.toFixed(2)}`);

    // Distinct rail chain signal pool (separate geometry from regular rail signal)
    assert.notEqual(
      railInternal.chainSignalPostInstanced.geometry,
      railInternal.signalPostInstanced.geometry,
      'Classic rail_chain_signal must use distinct twin-arm gantry geometry from rail_signal'
    );

    // 2. Living Bio-World theme checks
    renderer.setVisualTheme('bio');
    railRenderer.setVisualTheme('bio');
    const bioTrimMat = railInternal.carTrimInstanced.material as THREE.MeshStandardMaterial;
    assert.equal(bioTrimMat.emissive.getHex(), 0x000000, 'Bio rail carTrimInstanced must use non-emissive brass/gold material');
    assert.notEqual(
      railInternal.chainSignalPostInstanced.geometry,
      railInternal.signalPostInstanced.geometry,
      'Bio rail_chain_signal must use distinct twin-toadstool geometry from rail_signal'
    );

    // Decoupled Bio meshKeys preserve tier colors on assemblers, inserters & storage snails
    const bioAm1 = internal.createCompositeMachineMesh('assembler', 'assembling_machine_1');
    const bioAm3 = internal.createCompositeMachineMesh('assembler', 'assembling_machine_3');
    assert.equal(bioAm1.userData.meshKey, 'assembling_machine_1');
    assert.equal(bioAm3.userData.meshKey, 'assembling_machine_3');
    assert.equal((bioAm1.userData.accentMeshes as unknown[] | undefined)?.length ?? 0, 0, 'Bio assembler must not overwrite tier color via accentMeshes');

    const bioFastIns = internal.createCompositeMachineMesh('inserter', 'fast_inserter');
    assert.equal(bioFastIns.userData.meshKey, 'fast_inserter');
    assert.equal((bioFastIns.userData.accentMeshes as unknown[] | undefined)?.length ?? 0, 0, 'Bio inserter must not overwrite frog tier skin via accentMeshes');

    // Bio electric_mining_drill preserves dig-pit Z offset and all augerGroup children in instanced batcher
    const bioDrillEng = new CapytorioFactoryEngine();
    bioDrillEng.freeBuildMode = true;
    bioDrillEng.bioInstantBuildBypass = true;
    assert.equal(bioDrillEng.placeMachine('electric_mining_drill', 8, 0, 0).ok, true);
    renderer.sync(bioDrillEng, capytorioGridToWorldX(8), capytorioGridToWorldZ(0), 0.016, 1.0, true, 30);
    const drillTemplates = (renderer.instancedMachineBatcher as unknown as {
      templates: Map<string, { mode: string; augerPools?: unknown[]; augerLocalPos?: THREE.Vector3 }>;
    }).templates;
    const bioDrillTpl = drillTemplates.get('drill');
    assert.ok(bioDrillTpl && bioDrillTpl.mode === 'drill', 'Bio electric_mining_drill must use drill instanced template');
    assert.ok((bioDrillTpl.augerPools?.length ?? 0) >= 2, 'Bio drill batcher must preserve both swirl ring and dig clod');
    assert.ok(
      (bioDrillTpl.augerLocalPos?.z ?? 0) > 0.7,
      `Bio drill batcher must preserve dig-pit Z offset (~0.79), got ${bioDrillTpl.augerLocalPos?.z}`
    );

    // Bio lab gyro rings sit inside normalized inner group (no elliptical scale shear)
    const bioLab = internal.createCompositeMachineMesh('lab', 'lab');
    const bioLabRingA = bioLab.userData.labRingA as THREE.Object3D;
    assert.ok(bioLabRingA && bioLabRingA.parent !== bioLab, 'Bio labRingA must reside inside normalized inner group to avoid elliptical shear');

    // Bio Legendary beacon gets taller + extra spore crown ornaments without exceeding 3x3 footprint
    const normalBeacon = internal.createCompositeMachineMesh('beacon', 'beacon', 'normal');
    const legBeacon = internal.createCompositeMachineMesh('beacon', 'beacon', 'legendary');
    assert.equal(legBeacon.userData.meshKey, 'beacon@legendary');
    let normalMeshCount = 0;
    let legMeshCount = 0;
    normalBeacon.traverse((n) => { if (n instanceof THREE.Mesh) normalMeshCount++; });
    legBeacon.traverse((n) => { if (n instanceof THREE.Mesh) legMeshCount++; });
    assert.ok(legMeshCount > normalMeshCount, 'Legendary Bio beacon must add crown spore ornaments');

    // Theme round-trip back to classic stays clean
    renderer.setVisualTheme('classic');
    railRenderer.setVisualTheme('classic');
    assert.equal((renderer as unknown as { visualTheme: string }).visualTheme, 'classic');
  } finally {
    railRenderer.dispose();
    renderer.dispose();
  }
});

test('Capytorio3DRenderer Wave 2 visual upgrades: Classic accumulator live glow, tier-distinct assemblers/inserters/chests, hinged power_switch, flanged pipes & rail viaduct parapets', () => {
  const renderer = new Capytorio3DRenderer();
  try {
    renderer.setVisualTheme('classic');
    const internal = renderer as unknown as {
      createCompositeMachineMesh: (type: string, variantItemId?: string) => THREE.Group;
      disposeMachineGroupPerInstanceMaterials: (group: THREE.Group) => void;
    };

    // 1. Classic accumulator exposes per-instance live accumulatorGlowMat and disposes cleanly
    const acc = internal.createCompositeMachineMesh('generator', 'accumulator');
    const accGlowMat = acc.userData.accumulatorGlowMat as THREE.MeshStandardMaterial | undefined;
    assert.ok(accGlowMat && accGlowMat.isMeshStandardMaterial, 'Classic accumulator must expose live accumulatorGlowMat');
    internal.disposeMachineGroupPerInstanceMaterials(acc);
    assert.equal(acc.userData.accumulatorGlowMat, undefined, 'Classic accumulatorGlowMat must dispose cleanly');

    // 2. Classic AM1/AM2/AM3, burner/bulk inserters, and wooden_chest get distinct pooled meshKeys & silhouettes
    const am1 = internal.createCompositeMachineMesh('assembler', 'assembling_machine_1');
    const am2 = internal.createCompositeMachineMesh('assembler', 'assembling_machine_2');
    const am3 = internal.createCompositeMachineMesh('assembler', 'assembling_machine_3');
    assert.equal(am1.userData.meshKey, 'assembling_machine_1');
    assert.equal(am2.userData.meshKey, 'assembling_machine_2');
    assert.equal(am3.userData.meshKey, 'assembling_machine_3');
    assert.ok(am2.children.length > am1.children.length, 'AM2 must include distinct copper fluid port hardware');
    assert.notEqual(
      (am3.userData.pressHead as THREE.Mesh).geometry,
      (am1.userData.pressHead as THREE.Mesh).geometry,
      'AM3 must use distinct twin-piston pressHead geometry'
    );

    const burnerIns = internal.createCompositeMachineMesh('inserter', 'burner_inserter');
    const bulkIns = internal.createCompositeMachineMesh('inserter', 'bulk_inserter');
    assert.equal(burnerIns.userData.meshKey, 'burner_inserter');
    assert.equal(bulkIns.userData.meshKey, 'bulk_inserter');
    assert.notEqual(
      (bulkIns.userData.jawL as THREE.Mesh).geometry,
      (burnerIns.userData.jawL as THREE.Mesh).geometry,
      'bulk_inserter must use wide dual-finger scoop jaws'
    );

    const woodChest = internal.createCompositeMachineMesh('chest', 'wooden_chest');
    assert.equal(woodChest.userData.meshKey, 'wooden_chest');
    assert.equal((woodChest.userData.accentMeshes as unknown[]).length, 0, 'Classic wooden_chest uses matte timber material rather than metallic accent tint');

    // 3. Classic power_switch exposes hinged switchBlade animated open/closed by sync()
    const eng = new CapytorioFactoryEngine();
    eng.freeBuildMode = true;
    eng.bioInstantBuildBypass = true;
    const swRes = eng.placeMachine('power_switch', 6, 0, 0);
    assert.equal(swRes.ok, true);
    const swMachine = eng.getMachineAt(6, 0)!;
    swMachine.powerSwitchClosed = false;
    renderer.sync(eng, capytorioGridToWorldX(6), capytorioGridToWorldZ(0), 0.016, 1.0, true, 30);
    const activeGroups = (renderer as unknown as { activeMachineGroups: Map<string, THREE.Group> }).activeMachineGroups;
    const swGrp = activeGroups.get('6,0');
    const swBlade = swGrp?.userData.switchBlade as THREE.Object3D | undefined;
    assert.ok(swGrp && swBlade, 'Classic power_switch must expose hinged switchBlade');
    assert.equal(swBlade.matrixAutoUpdate, true, 'Classic power_switch switchBlade must remain unfrozen (matrixAutoUpdate=true) for WebGL animation');
    assert.ok(swBlade.rotation.z > 0.5, 'Open power_switch must swing knife blade upward');
    swMachine.powerSwitchClosed = true;
    renderer.sync(eng, capytorioGridToWorldX(6), capytorioGridToWorldZ(0), 0.016, 1.1, true, 30);
    assert.equal(swBlade.rotation.z, 0, 'Closed power_switch must seat knife blade flat');

    // 4. Classic steam_turbine rotor and Classic lab gyro rings are wrapped inside stationary Y-compensated groups (zero wobble/dome clipping)
    const turb = internal.createCompositeMachineMesh('generator', 'steam_turbine');
    const turbRotor = turb.userData.flywheel as THREE.Mesh;
    assert.ok(turbRotor && turbRotor.parent && turbRotor.parent !== turb, 'steam_turbine rotor must sit inside stationary aspect-compensated wrapper');
    assert.ok(turbRotor.parent.scale.y > 1.4, 'steam_turbine rotor wrapper must hold Y aspect scale outside Z rotation');

    const classicLab = internal.createCompositeMachineMesh('lab', 'lab');
    const labRingB = classicLab.userData.labRingB as THREE.Mesh;
    assert.ok(labRingB && labRingB.parent && labRingB.parent !== classicLab, 'Classic lab gyro rings must sit inside stationary aspect-compensated wrapper');
    assert.equal(classicLab.userData.labCoreBaseY, 0, 'Wrapped Classic lab core must oscillate around local y=0 inside its wrapper');

    // 5. Classic pipe renderer uses satin metalness (<= 0.6) and flanged geometry
    const pipeRenderer = (renderer as unknown as {
      fluidPipeRenderer: { hubMat: THREE.MeshStandardMaterial; armMat: THREE.MeshStandardMaterial };
    }).fluidPipeRenderer;
    assert.ok(pipeRenderer.hubMat.metalness <= 0.6, `Classic pipe hub metalness should be satin <= 0.6, got ${pipeRenderer.hubMat.metalness}`);
    assert.ok(pipeRenderer.armMat.metalness <= 0.6, `Classic pipe arm metalness should be satin <= 0.6, got ${pipeRenderer.armMat.metalness}`);
  } finally {
    renderer.dispose();
  }
});

test('Capytorio3DRenderer Wave 3 visual upgrades: Classic Space Age turrets/coils/drums, foundry ladle trolley, boiler steam puffs & thruster plume', () => {
  const eng = new CapytorioFactoryEngine();
  eng.freeBuildMode = true;
  const renderer = new Capytorio3DRenderer();
  renderer.setVisualTheme('classic');
  const internal = renderer as unknown as {
    createCompositeMachineMesh: (type: string, variantItemId?: string) => THREE.Group;
    activeMachineGroups: Map<string, THREE.Group>;
  };

  try {
    // 1. Orbital & Space Age animation contracts
    const crusher = internal.createCompositeMachineMesh('assembler', 'crusher');
    assert.ok(crusher.userData.gearA && crusher.userData.gearB, 'Classic crusher must expose counter-rotating toothed drums');
    assert.equal(crusher.userData.gearAxisX, true, 'Classic crusher drums must rotate around X axis');

    const collector = internal.createCompositeMachineMesh('chest', 'asteroid_collector');
    assert.ok(collector.userData.turret && collector.userData.isSentryTurret, 'Classic asteroid_collector must expose sweeping claw turret');

    const hub = internal.createCompositeMachineMesh('chest', 'space_platform_hub');
    assert.ok(hub.userData.spinPart, 'Classic space_platform_hub must expose spinning glowing orbital core');

    const recycler = internal.createCompositeMachineMesh('furnace', 'recycler');
    assert.ok(recycler.userData.spinPart && recycler.userData.gearB, 'Classic recycler must expose twin counter-rotating shredder drums');

    // 2. Live sync() verifies unfrozen steamPuffs on Classic boiler & pulsing thrusterPlume on Classic thruster
    const bRes = eng.placeMachine('boiler', 0, 0, 0);
    assert.equal(bRes.ok, true);
    bRes.machine!.fuelTimer = 25;
    const tRes = eng.placeMachine('thruster', 10, 0, 0);
    assert.equal(tRes.ok, true);

    renderer.sync(eng, capytorioGridToWorldX(4), capytorioGridToWorldZ(0), 0.016, 1.0, true, 35);
    const bGrp = internal.activeMachineGroups.get('0,0');
    const bPuffs = bGrp?.userData.steamPuffs as THREE.Object3D[] | undefined;
    assert.ok(bPuffs && bPuffs.length === 3, 'Classic boiler must expose 3 rising steamPuffs');
    assert.equal(bPuffs[0].matrixAutoUpdate, true, 'Classic boiler steamPuffs must stay unfrozen');
    assert.equal(bPuffs[0].visible, true, 'Active Classic boiler steamPuffs must be visible');

    const tGrp = internal.activeMachineGroups.get('10,0');
    const plume = tGrp?.userData.thrusterPlume as THREE.Object3D | undefined;
    assert.ok(plume, 'Classic thruster must expose pulsing thrusterPlume');
    assert.equal(plume.matrixAutoUpdate, true, 'Classic thrusterPlume must stay unfrozen');
    const z0 = plume.scale.z;
    renderer.sync(eng, capytorioGridToWorldX(4), capytorioGridToWorldZ(0), 0.15, 1.35, true, 35);
    assert.notEqual(plume.scale.z, z0, 'Classic thrusterPlume must pulse smoothly over time');
  } finally {
    renderer.dispose();
  }
});

test('Capytorio3DRenderer Wave 4 visual bug fixes: thruster taper, splitter clearance, Penguin torus axis, pole wire heights & power-gated EM spin', async () => {
  const { CAPYTORIO_ELECTRIC_POLE_SPECS } = await import('../core/CapytorioData');
  const { createBioMachineModel } = await import('../bio/render/CapytorioBioModels');
  const { registerCapytorioPlanetModelRegistry } = await import('./CapytorioBuildingMeshFactory');
  const { createPenguinWorldModelRegistry } = await import('../planets/penguin/CapytorioPenguinWorldModels');
  const { createZappyWorldModelRegistry } = await import('../planets/zappy/CapytorioZappyWorldModels');
  registerCapytorioPlanetModelRegistry(createPenguinWorldModelRegistry());
  registerCapytorioPlanetModelRegistry(createZappyWorldModelRegistry());

  // 1. Power pole wireAnchorY aligned tightly to insulator tops & substation busbars
  assert.equal(CAPYTORIO_ELECTRIC_POLE_SPECS.small_electric_pole.wireAnchorY, 2.38);
  assert.equal(CAPYTORIO_ELECTRIC_POLE_SPECS.medium_electric_pole.wireAnchorY, 2.85);
  assert.equal(CAPYTORIO_ELECTRIC_POLE_SPECS.big_electric_pole.wireAnchorY, 4.38);
  assert.equal(CAPYTORIO_ELECTRIC_POLE_SPECS.substation.wireAnchorY, 2.32);

  const eng = new CapytorioFactoryEngine();
  eng.freeBuildMode = true;
  const renderer = new Capytorio3DRenderer();
  renderer.setVisualTheme('classic');
  const internal = renderer as unknown as {
    createCompositeMachineMesh: (type: string, variantItemId?: string) => THREE.Group;
    activeMachineGroups: Map<string, THREE.Group>;
  };

  try {
    // 2. Classic splitter brass gears sit aft (z >= 0.25) separated from forward yellow arrows
    const splitter = internal.createCompositeMachineMesh('splitter', 'splitter');
    const rotorL = splitter.userData.splitRotorL as THREE.Object3D | undefined;
    const rotorR = splitter.userData.splitRotorR as THREE.Object3D | undefined;
    assert.ok(rotorL && rotorR, 'Classic splitter must expose twin rotors');
    assert.ok(rotorL.position.z >= 0.25 && rotorR.position.z >= 0.25, 'Splitter gears must sit aft clear of forward arrows');

    // 3. Penguin fusion_reactor plasmaTorus keeps identity mesh rotation so XZ pulse never warps into an oval
    const fusion = internal.createCompositeMachineMesh('chest', 'fusion_reactor');
    const core = fusion.userData.nuclearCore as THREE.Object3D | undefined;
    assert.ok(core, 'Classic Penguin fusion_reactor must expose nuclearCore');
    assert.equal(core.rotation.x, 0, 'fusion_reactor plasmaTorus rotation must be baked into geometry (mesh rx === 0)');

    // 4. Unpowered electromagnetic_plant does not spin when powerSatisfaction01 === 0
    const emRes = eng.placeMachine('electromagnetic_plant', 4, 4, 0);
    assert.equal(emRes.ok, true);
    emRes.machine!.powerSatisfaction01 = 0;
    renderer.sync(eng, capytorioGridToWorldX(4), capytorioGridToWorldZ(4), 0.05, 1.0, true, 35);
    const emGrp = internal.activeMachineGroups.get('4,4');
    const emSpin = emGrp?.userData.spinPart as THREE.Object3D | undefined;
    assert.ok(emSpin, 'Classic electromagnetic_plant must expose spinPart');
    const rotBefore = emSpin.rotation.y;
    renderer.sync(eng, capytorioGridToWorldX(4), capytorioGridToWorldZ(4), 0.25, 1.25, true, 35);
    assert.equal(emSpin.rotation.y, rotBefore, 'Unpowered electromagnetic_plant must not spin');
    emRes.machine!.powerSatisfaction01 = 1;
    renderer.sync(eng, capytorioGridToWorldX(4), capytorioGridToWorldZ(4), 0.25, 1.5, true, 35);
    assert.notEqual(emSpin.rotation.y, rotBefore, 'Powered electromagnetic_plant must spin');

    // 5. Bio fusion_reactor stamenRing has orbiting crystalline stamen nodes (visible rotation)
    const bioFusion = createBioMachineModel('fusion_reactor')!;
    const bioSpin = bioFusion.userData.spinPart as THREE.Object3D | undefined;
    assert.ok(bioSpin && bioSpin.children.length >= 7, 'Bio fusion_reactor stamenRing must include ring + 6 orbiting nodes');
  } finally {
    renderer.dispose();
  }
});

test('Capytorio3DRenderer Wave 5 Classic mechanical upgrades: auto-tiling walls, tall rail gate, native 5x5 nuclear reactor, refinery flare, recipe-tinted chem vats & rotating turrets', async () => {
  const { resolveMachineVisualScale } = await import('./CapytorioBuildingMeshFactory');
  const { buildCarGeometries, buildTrainStopGeometries } = await import('../rail/CapytorioRailVehicleModels');
  const { buildClassicArtilleryWagonGeometries } = await import('../rail/CapytorioRailBioModels');

  // 1. nuclear_reactor runs at native [1,1,1] scale (zero 2:1 squash)
  const scaleOut: [number, number, number] = [0, 0, 0];
  resolveMachineVisualScale('generator', 'nuclear_reactor', 5, 5, scaleOut);
  assert.deepEqual(scaleOut, [1, 1, 1], 'nuclear_reactor must use native [1,1,1] scale');

  // 2. Classic car & artillery_wagon expose dedicated rotating turret geometries + upgraded train_stop canopy
  const carGeos = buildCarGeometries();
  assert.ok(carGeos.turret && carGeos.turret.getAttribute('position').count > 0, 'Classic car must expose rotating turret geometry');
  const artGeos = buildClassicArtilleryWagonGeometries();
  assert.ok(artGeos.turretBody && artGeos.turretDark && artGeos.turretTrim, 'Classic artillery_wagon must expose slewing turret geometries');
  const stopGeos = buildTrainStopGeometries();
  assert.ok(stopGeos.frame.getAttribute('position').count > 100, 'Classic train_stop must include canopy shelter & platform geometry');

  const eng = new CapytorioFactoryEngine();
  eng.freeBuildMode = true;
  const renderer = new Capytorio3DRenderer();
  renderer.setVisualTheme('classic');
  const internal = renderer as unknown as {
    createCompositeMachineMesh: (type: string, variantItemId?: string) => THREE.Group;
    activeMachineGroups: Map<string, THREE.Group>;
    wallConnectorMesh: THREE.InstancedMesh;
  };

  try {
    // 3. Classic gate clears >= 3.9m tall trains
    const gate = internal.createCompositeMachineMesh('chest', 'gate');
    const gateBox = new THREE.Box3().setFromObject(gate);
    assert.ok(gateBox.max.y >= 4.2, `Classic gate gantry must reach >= 4.2m for rail clearance (got ${gateBox.max.y.toFixed(2)})`);

    // 4. Native 5x5 Classic nuclear_reactor fits 12.5m footprint & stands > 5.5m tall
    const nuc = internal.createCompositeMachineMesh('generator', 'nuclear_reactor');
    const nucBox = new THREE.Box3().setFromObject(nuc);
    assert.ok(nucBox.max.y >= 5.5, `Native nuclear_reactor height must be >= 5.5m (got ${nucBox.max.y.toFixed(2)})`);
    assert.ok(nucBox.max.x >= 6.0 && nucBox.max.z >= 6.0, 'Native nuclear_reactor must span full 5x5 heat ports');

    // 5. Classic steel_chest strongbox has dedicated meshKey and is taller than iron_chest
    const { resolveMachineMeshKey } = await import('./CapytorioBuildingMeshFactory');
    assert.equal(resolveMachineMeshKey('chest', 'steel_chest', 'classic'), 'steel_chest');
    assert.equal(resolveMachineMeshKey('chest', 'iron_chest', 'classic'), 'chest');
    const ironChest = internal.createCompositeMachineMesh('chest', 'iron_chest');
    const steelChest = internal.createCompositeMachineMesh('chest', 'steel_chest');
    assert.ok(
      new THREE.Box3().setFromObject(steelChest).max.y > new THREE.Box3().setFromObject(ironChest).max.y + 0.15,
      'steel_chest strongbox must have a taller distinct silhouette than iron_chest'
    );

    // 6. Auto-tiling wallConnectorMesh bridges E-W and N-S walls and pier-aligned gate sides, leaving gate doorway open
    eng.placeMachine('stone_wall', 0, 0, 0);
    eng.placeMachine('stone_wall', 1, 0, 0);
    eng.placeMachine('stone_wall', 0, 1, 0);
    eng.placeMachine('gate', 1, 1, 0); // dir=0 -> piers on -X/+X, open doorway along N-S

    // 7. Live refinery flare, recipe-tinted chemical plant vats, and heating tower smoke puffs
    const refRes = eng.placeMachine('oil_refinery', 6, 0, 0);
    assert.equal(refRes.ok, true);
    refRes.machine!.craftProgress = 0.5;
    const chemRes = eng.placeMachine('chemical_plant', 12, 0, 0);
    assert.equal(chemRes.ok, true);
    chemRes.machine!.recipeId = 'sulfur';
    const htRes = eng.placeMachine('heating_tower', 16, 0, 0);
    assert.equal(htRes.ok, true);
    htRes.machine!.fuelTimer = 20;

    renderer.sync(eng, capytorioGridToWorldX(6), capytorioGridToWorldZ(0), 0.05, 1.0, true, 40);
    // (0,0)-(1,0) E-W wall, (0,0)-(0,1) N-S wall, (0,1)-(1,1) wall-to-gate pier = 3 spans; (1,0)-(1,1) N-S doorway MUST stay open!
    assert.equal(internal.wallConnectorMesh.count, 3, '2x2 wall/gate quad must generate 3 spans and leave the gate N-S doorway open');

    const refGrp = internal.activeMachineGroups.get('6,0');
    assert.ok(refGrp?.userData.refineryFlare, 'Classic oil_refinery must expose animated refineryFlare');
    const chemGrp = internal.activeMachineGroups.get('12,0');
    assert.ok(chemGrp?.userData.chemVatMatL && chemGrp?.userData.chemVatMatR, 'Classic chemical_plant must expose recipe-tinted vat materials');
    const htGrp = internal.activeMachineGroups.get('16,0');
    const htPuffs = htGrp?.userData.steamPuffs as THREE.Object3D[] | undefined;
    assert.ok(htPuffs && htPuffs.length === 3 && htPuffs[0].visible, 'Active Classic heating_tower must emit 3 visible smoke puffs');

    // 8. Beeport hovering drones are multi-part striped winged bee groups
    const bp = internal.createCompositeMachineMesh('chest', 'beeport');
    const drones = bp.userData.roboDrones as THREE.Object3D[] | undefined;
    assert.ok(drones && drones.length === 6 && drones[0].children.length >= 3, 'Classic beeport bees must have body, stripes, and wings');
  } finally {
    renderer.dispose();
  }
});

test('Capytorio3DRenderer Wave 7 cross-cutting polish: PBR bump helpers, external megastructure contact shadows, 3D catenary power & circuit cables, live storage tank sight gauges, dynamic display_panel & train_stop signboards, multi-silhouette ore spires, and shoreline foam', async () => {
  const {
    applyBioMaterialMicroBump,
    disposeProceduralPbrTextures,
    getCachedSignboardTexture,
    getSignboardTextureCacheSizeForTest,
  } = await import('../bio/render/CapytorioProceduralPbrTextures');
  const { CapytorioRailRenderer } = await import('../rail/CapytorioRailRenderer');
  const { CapytorioRailNetwork } = await import('../rail/CapytorioRailNetwork');

  // 1. Headless-safe PBR micro-bump & signboard helpers (no DOM crash in Node, clean disposal)
  const sampleWood = applyBioMaterialMicroBump('oak_timber_frame', { color: 0x8b5a2b, roughness: 0.8 });
  assert.equal(sampleWood.color, 0x8b5a2b);
  assert.equal(getCachedSignboardTexture('IRON SMELTER'), null, 'Headless Node environment safely returns null signboard CanvasTexture');
  assert.equal(getSignboardTextureCacheSizeForTest(), 0);
  disposeProceduralPbrTextures();

  const eng = new CapytorioFactoryEngine();
  eng.freeBuildMode = true;
  const railNet = new CapytorioRailNetwork();
  eng.attachRailModules(railNet, null, null);
  const renderer = new Capytorio3DRenderer();
  const railRenderer = new CapytorioRailRenderer();
  renderer.attachRailRenderer(railRenderer);

  const internal = renderer as unknown as {
    instancedMachineBatcher: { getContactShadowCountForTest: () => number };
    powerWireRenderer: { root: THREE.Group };
    fluidPipeRenderer: { root: THREE.Group };
    circuitRedCableMesh: THREE.InstancedMesh;
    circuitGreenCableMesh: THREE.InstancedMesh;
    displayPanelSignGroup: THREE.Group;
    oreSpireInstanced: THREE.InstancedMesh;
    waterDeckGeo: THREE.PlaneGeometry;
    waterTimeUniform: { value: number };
    waterLavaModeUniform: { value: number };
  };

  try {
    // 2. Non-batched megastructure receives shared contact-shadow AO decal
    const refRes = eng.placeMachine('oil_refinery', 4, 4, 0);
    assert.equal(refRes.ok, true);

    // 3. Connected power poles generate volumetric 3D copper catenary cable segments
    const poleA = eng.placeMachine('small_electric_pole', -4, 0, 0);
    const poleB = eng.placeMachine('small_electric_pole', -1, 0, 0);
    assert.equal(poleA.ok, true);
    assert.equal(poleB.ok, true);

    // 4. Red & green circuit wires generate volumetric 3D sagging catenary cable segments
    const chestA = eng.placeMachine('iron_chest', -4, 4, 0);
    const chestB = eng.placeMachine('iron_chest', -1, 4, 0);
    assert.equal(chestA.ok, true);
    assert.equal(chestB.ok, true);
    eng.circuitNetwork.connectWire(chestA.machine!.id, chestB.machine!.id, 'red');
    eng.circuitNetwork.connectWire(chestA.machine!.id, chestB.machine!.id, 'green');

    // 5. Storage tank emits external sight-glass tube + live 0%..100% fill column
    const tankRes = eng.placeMachine('storage_tank', 10, 4, 0);
    assert.equal(tankRes.ok, true);
    const tankId = tankRes.machine!.id;

    // 6. Display panel emits dynamic signboard overlay with configured label
    const dpRes = eng.placeMachine('display_panel', -4, 8, 0);
    assert.equal(dpRes.ok, true);
    dpRes.machine!.displayPanelConfig = { label: 'COPPER BUS', iconItemId: 'copper_plate' };

    // 7. Train stop emits dynamic twin-sided station nameplate via renderer.sync -> railRenderer.sync
    railNet.placeRail(0, -6, 0, false);
    const stopRes = railNet.placeTrainStop(0, -6, 0, 'North Iron Hub');
    assert.ok(stopRes, 'Train stop placement on rail must succeed');

    // Sync Classic theme
    renderer.setVisualTheme('classic');
    renderer.sync(eng, capytorioGridToWorldX(2), capytorioGridToWorldZ(2), 0.05, 4.25, true, 42);

    assert.ok(
      internal.instancedMachineBatcher.getContactShadowCountForTest() >= 6,
      'Contact shadow AO pool must cover both batched buildings and non-batched megastructures like oil_refinery'
    );

    const powerCableMesh = internal.powerWireRenderer.root.getObjectByName(
      'CapytorioPowerWireCables3D'
    ) as THREE.InstancedMesh | undefined;
    assert.ok(powerCableMesh && powerCableMesh.isInstancedMesh, 'PowerWireRenderer must expose CapytorioPowerWireCables3D');
    assert.ok(powerCableMesh.count >= 6, `Connected poles must emit >= 6 catenary cable segments (got ${powerCableMesh.count})`);
    assert.equal(powerCableMesh.visible, true);

    assert.equal(internal.circuitRedCableMesh.count, 4, 'One red circuit wire must emit 4 catenary cable segments');
    assert.equal(internal.circuitGreenCableMesh.count, 4, 'One green circuit wire must emit 4 catenary cable segments');
    assert.equal(internal.circuitRedCableMesh.visible, true);
    assert.equal(internal.circuitGreenCableMesh.visible, true);
    const circuitSegMat = new THREE.Matrix4();
    const circuitSegPos = new THREE.Vector3();
    internal.circuitRedCableMesh.getMatrixAt(0, circuitSegMat);
    circuitSegPos.setFromMatrixPosition(circuitSegMat);
    const expectedCircuitX = capytorioGridToWorldX(-2.5);
    assert.ok(
      Math.abs(circuitSegPos.x - expectedCircuitX) < 5.0,
      `3D red circuit cable must sit in Capytorio world space near ${expectedCircuitX.toFixed(1)}, got ${circuitSegPos.x.toFixed(1)}`
    );

    const tankGlass = internal.fluidPipeRenderer.root.getObjectByName(
      'CapytorioTankGaugeGlass'
    ) as THREE.InstancedMesh | undefined;
    const tankFill = internal.fluidPipeRenderer.root.getObjectByName(
      'CapytorioTankGaugeFill'
    ) as THREE.InstancedMesh | undefined;
    assert.ok(tankGlass && tankFill, 'FluidPipeRenderer must expose storage tank sight-glass & fill-column pools');
    assert.equal(tankGlass.count, 1);
    assert.equal(tankFill.count, 1);

    // Fill storage tank to 80% water and verify live sight-gauge column grows on stationary sync
    const emptyMat = new THREE.Matrix4();
    const emptyScale = new THREE.Vector3();
    tankFill.getMatrixAt(0, emptyMat);
    emptyScale.setFromMatrixScale(emptyMat);

    const segId = eng.fluidNetwork.getPrimarySegmentIdForMachine(tankId);
    const seg = segId ? eng.fluidNetwork.getSegmentById(segId) : undefined;
    assert.ok(seg, 'Storage tank must have an active fluid segment');
    seg.fluidId = 'water';
    seg.amount = seg.capacity * 0.8;
    assert.ok(
      Math.abs(eng.fluidNetwork.getMachineFluidFillFraction(tankId) - 0.8) < 0.01,
      'getMachineFluidFillFraction must report 0.80 fill'
    );
    renderer.sync(eng, capytorioGridToWorldX(2), capytorioGridToWorldZ(2), 0.05, 4.3, true, 42);
    const fullMat = new THREE.Matrix4();
    const fullScale = new THREE.Vector3();
    tankFill.getMatrixAt(0, fullMat);
    fullScale.setFromMatrixScale(fullMat);
    assert.ok(
      fullScale.y > emptyScale.y + 1.0,
      `Storage tank sight-gauge fill height must grow with fluid level (empty=${emptyScale.y.toFixed(2)}, 80%=${fullScale.y.toFixed(2)})`
    );

    // Dynamic display_panel signboard & train_stop station nameplate
    assert.equal(internal.displayPanelSignGroup.children.length, 1);
    assert.equal(internal.displayPanelSignGroup.children[0].userData.signLabel, 'COPPER BUS');

    const stopSigns = railRenderer.root.getObjectByName('CapytorioTrainStopSigns') as THREE.Group | undefined;
    assert.ok(stopSigns && stopSigns.children.length === 2, 'Train stop must create front and back signboard planes');
    assert.equal(stopSigns.children[0].userData.signLabel, 'North Iron Hub');

    // Live rename via setTrainStopConfig updates 3D nameplate even without topologyRevision bump
    railNet.setTrainStopConfig(stopRes.id, { name: 'South Copper Yard' });
    renderer.sync(eng, capytorioGridToWorldX(2), capytorioGridToWorldZ(2), 0.05, 4.32, true, 42);
    assert.equal(stopSigns.children[0].userData.signLabel, 'South Copper Yard');

    // Shoreline foam attribute & shader uniforms
    const shoreAttr = internal.waterDeckGeo.getAttribute('aShoreMask');
    assert.ok(shoreAttr && shoreAttr.count > 0, 'waterDeckGeo must expose aShoreMask attribute for animated surf foam');
    assert.ok(internal.waterTimeUniform.value > 0, 'waterTimeUniform must advance with simulation time');
    assert.equal(internal.waterLavaModeUniform.value, 0, 'Capys World must use water surf mode (0)');

    // Secondary ore spires pool exists and is properly bounded
    assert.ok(internal.oreSpireInstanced && internal.oreSpireInstanced.isInstancedMesh, 'Renderer must expose oreSpireInstanced multi-silhouette pool');

    // Switch to Bio theme and verify display_panel & train_stop signboards restyle cleanly without leaks
    renderer.setVisualTheme('bio');
    renderer.sync(eng, capytorioGridToWorldX(2), capytorioGridToWorldZ(2), 0.05, 4.35, true, 42);
    assert.equal(internal.displayPanelSignGroup.children.length, 1);
    assert.equal(stopSigns.children.length, 2);
  } finally {
    renderer.dispose();
  }
});





