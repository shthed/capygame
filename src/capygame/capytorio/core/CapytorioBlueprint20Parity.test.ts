import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE,
  resolveCapytorioEntityAlias,
} from './CapytorioData';
import {
  CapytorioFactoryEngine,
  resolveCapytorioPlaceableSpec,
  type CapytorioBlueprintEntry,
} from '../sim/CapytorioFactoryEngine';
import {
  FACTORIO_EXPORT_VERSION,
  applyBlueprintParameters,
  decodeFactorioBlueprintString,
  encodeFactorioBlueprintBookString,
  encodeFactorioBlueprintString,
  mapCapytorioEntryToFactorioEntityName,
  mapFactorioEntityToCapytorioTool,
} from './CapytorioBlueprintCodec';
import { CapytorioRailNetwork } from '../rail/CapytorioRailNetwork';

test('All 112 live Capytorio placeables map bidirectionally with zero fallbacks and captive-biter-spawner alias works', async () => {
  assert.ok(
    FACTORIO_EXPORT_VERSION >= 562949953421312,
    `Expected Factorio 2.0/2.1 export version >= 2*2^48, got ${FACTORIO_EXPORT_VERSION}`
  );

  assert.equal(resolveCapytorioEntityAlias('captive-biter-spawner'), 'captive_sausage_dog_kennel');
  assert.equal(resolveCapytorioEntityAlias('captive_sausage_dog_kennel'), 'captive_sausage_dog_kennel');
  const resolvedKennel = resolveCapytorioPlaceableSpec('captive-biter-spawner');
  assert.ok(resolvedKennel);
  assert.equal(resolvedKennel.id, 'captive_sausage_dog_kennel');

  const allPlaceableIds = Object.keys(CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE);
  assert.equal(allPlaceableIds.length, 112, 'Expected 112 live Capytorio placeables');

  const entries: CapytorioBlueprintEntry[] = allPlaceableIds.map((toolId, idx) => ({
    dx: idx * 12,
    dz: 0,
    toolId,
    baseType: CAPYTORIO_PLACEABLE_ITEM_TO_MACHINE[toolId].baseType,
    dir: 0,
  }));

  for (const e of entries) {
    const fName = mapCapytorioEntryToFactorioEntityName(e);
    const reverse = mapFactorioEntityToCapytorioTool(fName);
    assert.ok(reverse, `Factorio name "${fName}" for "${e.toolId}" should reverse-map`);
    assert.equal(reverse.toolId, e.toolId, `Round-trip entity mapping mismatch for ${e.toolId} via ${fName}`);
  }

  // Canonical Space Age name for captive_sausage_dog_kennel must export as captive-biter-spawner
  const kennelEntry = entries.find((e) => e.toolId === 'captive_sausage_dog_kennel')!;
  assert.equal(mapCapytorioEntryToFactorioEntityName(kennelEntry), 'captive-biter-spawner');

  const encoded = await encodeFactorioBlueprintString({
    label: 'All 112 Live Entities',
    entries,
  });
  assert.ok(encoded.startsWith('0e'));
  const decoded = await decodeFactorioBlueprintString(encoded);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.skippedTotalCount, 0, `Unexpected skipped entities: ${JSON.stringify(decoded.skippedEntities)}`);
  assert.equal(decoded.blueprints[0].entries.length, 112);
  assert.deepEqual(
    decoded.blueprints[0].entries.map((e) => e.toolId).sort(),
    [...allPlaceableIds].sort()
  );
});

test('Underground belt reach supports 5/7/9/11 spans per tier and preserves explicit input/output roles', async () => {
  const entries: CapytorioBlueprintEntry[] = [
    // fast-underground-belt at span 7 (previously broken by dist <= 6 hardcode)
    { dx: 0, dz: 0, toolId: 'fast_underground_belt', baseType: 'tunnel', dir: 1 },
    { dx: 7, dz: 0, toolId: 'fast_underground_belt', baseType: 'tunnel', dir: 1 },
    // express-underground-belt at span 9
    { dx: 0, dz: 2, toolId: 'express_underground_belt', baseType: 'tunnel', dir: 1 },
    { dx: 9, dz: 2, toolId: 'express_underground_belt', baseType: 'tunnel', dir: 1 },
    // turbo-underground-belt at span 11
    { dx: 0, dz: 4, toolId: 'turbo_underground_belt', baseType: 'tunnel', dir: 1 },
    { dx: 11, dz: 4, toolId: 'turbo_underground_belt', baseType: 'tunnel', dir: 1 },
    // Explicit unpaired output hood
    { dx: 0, dz: 6, toolId: 'underground_belt', baseType: 'tunnel', dir: 2, tunnelType: 'output' },
  ];

  const encoded = await encodeFactorioBlueprintString({ label: 'Underground Tiers', entries });
  const decoded = await decodeFactorioBlueprintString(encoded);
  assert.equal(decoded.ok, true);
  const out = decoded.blueprints[0].entries;
  assert.equal(out.length, 7);

  const byCoord = new Map(out.map((e) => [`${e.dx},${e.dz}`, e]));
  assert.equal(byCoord.get('0,0')?.tunnelType, 'input');
  assert.equal(byCoord.get('7,0')?.tunnelType, 'output');
  assert.equal(byCoord.get('0,2')?.tunnelType, 'input');
  assert.equal(byCoord.get('9,2')?.tunnelType, 'output');
  assert.equal(byCoord.get('0,4')?.tunnelType, 'input');
  assert.equal(byCoord.get('11,4')?.tunnelType, 'output');
  assert.equal(byCoord.get('0,6')?.tunnelType, 'output');
});

test('Factorio 2.0 16-direction & elevated rails round-trip losslessly and paste into CapytorioRailNetwork ghosts', async () => {
  const railJson = JSON.stringify({
    blueprint: {
      item: 'blueprint',
      label: 'Elevated 16-Way Junction',
      version: FACTORIO_EXPORT_VERSION,
      entities: [
        { entity_number: 1, name: 'straight-rail', position: { x: 1, y: 1 }, direction: 2 },
        { entity_number: 2, name: 'half-diagonal-rail', position: { x: 5, y: 1 }, direction: 3 },
        { entity_number: 3, name: 'curved-rail-a', position: { x: 9, y: 1 }, direction: 5 },
        { entity_number: 4, name: 'curved-rail-b', position: { x: 13, y: 1 }, direction: 7 },
        { entity_number: 5, name: 'elevated-straight-rail', position: { x: 1, y: 7 }, direction: 4 },
        { entity_number: 6, name: 'elevated-half-diagonal-rail', position: { x: 5, y: 7 }, direction: 11 },
        { entity_number: 7, name: 'elevated-curved-rail-a', position: { x: 9, y: 7 }, direction: 13 },
        { entity_number: 8, name: 'elevated-curved-rail-b', position: { x: 13, y: 7 }, direction: 15 },
        { entity_number: 9, name: 'rail-ramp', position: { x: 20, y: 8 }, direction: 0 },
        { entity_number: 10, name: 'rail-support', position: { x: 26.5, y: 7.5 }, direction: 4 },
      ],
    },
  });

  const decoded = await decodeFactorioBlueprintString(railJson);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.skippedTotalCount, 0);
  assert.equal(decoded.importedEntityCount, 10);
  const bp = decoded.blueprints[0];
  assert.equal(bp.rails?.length, 10);
  assert.equal(bp.rails?.[1].dir16, 3);
  assert.equal(bp.rails?.[5].elevated, true);
  assert.equal(bp.rails?.[5].dir16, 11);
  assert.equal(bp.rails?.[7].factorioName, 'elevated-curved-rail-b');
  assert.equal(bp.rails?.[7].dir16, 15);

  // Round-trip encode -> decode must preserve all 10 rail entries with zero duplicates
  const reencoded = await encodeFactorioBlueprintString(bp);
  const roundTripped = await decodeFactorioBlueprintString(reencoded);
  assert.equal(roundTripped.ok, true);
  assert.equal(roundTripped.blueprints[0].rails?.length, 10);
  assert.deepEqual(
    roundTripped.blueprints[0].rails?.map((r) => [r.factorioName, r.dir16, Boolean(r.elevated)]),
    bp.rails?.map((r) => [r.factorioName, r.dir16, Boolean(r.elevated)])
  );

  // Paste into live engine with CapytorioRailNetwork attached -> commits ghostRails/ghostRamps/ghostSupports
  const engine = new CapytorioFactoryEngine();
  const railNet = new CapytorioRailNetwork();
  engine.attachRailModules(railNet, null, null);
  const imp = await engine.importFactorioBlueprintString(reencoded);
  assert.equal(imp.ok, true);
  const pasted = engine.pasteBlueprintAt(10, 10);
  assert.ok(pasted.placedCount >= 10, `Expected >= 10 rail ghosts placed, got ${pasted.placedCount}`);
  assert.equal(railNet.getAllGhostRails().length, 8);
  assert.equal(railNet.getAllGhostRamps().length, 1);
  assert.equal(railNet.getAllGhostSupports().length, 1);
});

test('Quality, Factorio 2.0 module insert plans, control_behavior, and combinator/copper wires (1..6) round-trip and simulate accurately', async () => {
  const complexJson = JSON.stringify({
    blueprint: {
      item: 'blueprint',
      label: 'Quality Foundry & Combinator Clock',
      version: FACTORIO_EXPORT_VERSION,
      entities: [
        {
          entity_number: 1,
          name: 'foundry',
          position: { x: 2.5, y: 2.5 },
          direction: 4,
          quality: 'legendary',
          recipe: 'casting-iron',
          recipe_quality: 'epic',
          items: [
            {
              id: { name: 'productivity-module-3', quality: 'rare' },
              items: { in_inventory: [{ inventory: 4, stack: 0, count: 2 }] },
            },
            {
              id: { name: 'quality-module-3', quality: 'legendary' },
              items: { in_inventory: [{ inventory: 4, stack: 2, count: 1 }] },
            },
          ],
        },
        {
          entity_number: 2,
          name: 'constant-combinator',
          position: { x: 6.5, y: 0.5 },
          control_behavior: {
            is_on: true,
            sections: {
              sections: [
                {
                  index: 1,
                  group: 'ClockSeed',
                  active: true,
                  filters: [{ index: 1, name: 'signal-A', type: 'virtual', count: 5 }],
                },
              ],
            },
          },
        },
        {
          entity_number: 3,
          name: 'arithmetic-combinator',
          position: { x: 8.5, y: 0.5 },
          control_behavior: {
            arithmetic_conditions: {
              first_signal: { type: 'virtual', name: 'signal-T' },
              operation: '+',
              second_constant: 1,
              output_signal: { type: 'virtual', name: 'signal-T' },
            },
          },
        },
        {
          entity_number: 4,
          name: 'decider-combinator',
          position: { x: 10.5, y: 0.5 },
          control_behavior: {
            decider_conditions: {
              conditions: [
                { first_signal: { type: 'virtual', name: 'signal-A' }, comparator: '>', constant: 2 },
                { first_signal: { type: 'virtual', name: 'signal-T' }, comparator: '>=', constant: 1, compare_type: 'and' },
              ],
              outputs: [{ signal: { type: 'virtual', name: 'signal-green' }, copy_count_from_input: false }],
            },
          },
        },
        {
          entity_number: 5,
          name: 'selector-combinator',
          position: { x: 12.5, y: 0.5 },
          control_behavior: {
            operation: 'quality-filter',
            quality_filter: { name: 'epic' },
          },
        },
        {
          entity_number: 6,
          name: 'small-lamp',
          position: { x: 14.5, y: 0.5 },
          control_behavior: {
            use_colors: true,
            color_mode: 1,
            circuit_enabled: true,
            circuit_condition: { first_signal: { type: 'virtual', name: 'signal-green' }, comparator: '>', constant: 0 },
          },
        },
        {
          entity_number: 7,
          name: 'programmable-speaker',
          position: { x: 15.5, y: 0.5 },
          control_behavior: {
            circuit_enabled: true,
            circuit_condition: { first_signal: { type: 'virtual', name: 'signal-T' }, comparator: '>', constant: 3 },
            circuit_parameters: { signal_value_is_pitch: false, instrument_id: 0, note_id: 21 },
          },
          parameters: { playback_globally: true, playback_volume: 1 },
          alert_parameters: { show_alert: true, alert_message: 'Clock reached 4!' },
        },
        {
          entity_number: 8,
          name: 'display-panel',
          position: { x: 16.5, y: 0.5 },
          icon: { type: 'item', name: 'iron-plate' },
          text: 'Foundry Ready',
          always_show: true,
          control_behavior: {
            parameters: [
              {
                condition: { first_signal: { type: 'virtual', name: 'signal-green' }, comparator: '=', constant: 1 },
                icon: { type: 'item', name: 'steel-plate' },
                text: 'Active',
              },
            ],
          },
        },
        {
          entity_number: 9,
          name: 'requester-chest',
          position: { x: 6.5, y: 3.5 },
          request_filters: {
            request_from_buffers: true,
            sections: [
              {
                index: 1,
                group: 'MallInputs',
                active: true,
                filters: [{ index: 1, name: 'iron-plate', quality: 'uncommon', count: 200 }],
              },
            ],
          },
        },
        {
          entity_number: 10,
          name: 'small-electric-pole',
          position: { x: 6.5, y: 6.5 },
        },
        {
          entity_number: 11,
          name: 'power-switch',
          position: { x: 10, y: 7 },
          switch_state: false,
        },
        {
          entity_number: 12,
          name: 'small-electric-pole',
          position: { x: 14.5, y: 6.5 },
        },
      ],
      wires: [
        // Self-loop 1-tick clock on arithmetic combinator #3 (output 3 -> input 1)
        [3, 3, 3, 1],
        // Constant combinator #2 -> Decider #4 input (red 1 -> 1)
        [2, 1, 4, 1],
        // Arithmetic #3 output (red 3) -> Decider #4 input (red 1)
        [3, 3, 4, 1],
        // Decider #4 output (green 4) -> Lamp #6 input (green 2)
        [4, 4, 6, 2],
        // Copper power-switch topology: pole #10 (5) -> switch #11 left (5), switch #11 right (6) -> pole #12 (5)
        [10, 5, 11, 5],
        [11, 6, 12, 5],
      ],
    },
  });

  const decoded = await decodeFactorioBlueprintString(complexJson);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.skippedTotalCount, 0);
  const bp = decoded.blueprints[0];
  assert.equal(bp.entries.length, 12);
  assert.equal(bp.wires?.length, 6);

  const foundry = bp.entries[0];
  assert.equal(foundry.quality, 'legendary');
  assert.equal(foundry.recipeQuality, 'epic');
  assert.deepEqual(foundry.modules, ['productivity_module_3', 'productivity_module_3', 'quality_module_3']);
  assert.deepEqual(foundry.moduleQualities, ['rare', 'rare', 'legendary']);

  assert.equal(bp.entries[1].logisticSectionsMeta?.[0].group, 'ClockSeed');
  assert.equal(bp.entries[3].deciderConfig?.conditions.length, 2);
  assert.equal(bp.entries[4].selectorConfig?.mode, 'quality_filter');
  assert.equal(bp.entries[4].selectorConfig?.qualityFilter, 'epic');
  assert.equal(bp.entries[5].lampColorMode, 1);
  assert.equal(bp.entries[6].speakerConfig?.noteMidi, 69);
  assert.equal(bp.entries[6].speakerConfig?.alertMessage, 'Clock reached 4!');
  assert.equal(bp.entries[7].displayPanelConfig?.rules?.length, 1);
  assert.equal(bp.entries[8].logisticConfig?.requestFromBuffers, true);
  assert.equal(bp.entries[8].logisticConfig?.requests?.[0].quality, 'uncommon');
  assert.equal(bp.entries[8].logisticSectionsMeta?.[0].group, 'MallInputs');
  assert.equal(bp.entries[10].powerSwitchClosed, false);

  // Lossless re-encode -> decode round-trip
  const reencoded = await encodeFactorioBlueprintString(bp);
  const rt = await decodeFactorioBlueprintString(reencoded);
  assert.equal(rt.ok, true);
  assert.equal(rt.blueprints[0].wires?.length, 6);
  assert.equal(rt.blueprints[0].entries[0].quality, 'legendary');
  assert.equal(rt.blueprints[0].entries[1].logisticSectionsMeta?.[0].group, 'ClockSeed');
  assert.equal(rt.blueprints[0].entries[8].logisticSectionsMeta?.[0].group, 'MallInputs');

  // Live paste + simulate combinator 1-tick self-clock & explicit copper power-switch isolation
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  await engine.importFactorioBlueprintString(reencoded);
  const pasteRes = engine.pasteBlueprintAt(12, 12);
  assert.equal(pasteRes.placedCount, 12);

  // Power the combinators via a medium electric pole north of the row (clear of poleA/poleB at gz=18)
  assert.equal(engine.placeMachine('medium_electric_pole', 21, 9, 0).ok, true);
  assert.equal(engine.placeMachine('solar_panel', 20, 6, 0).ok, true);
  engine.step(0.1); // rebuild electric

  const arith = engine.getMachineAt(12 + bp.entries[2].dx, 12 + bp.entries[2].dz)!;
  const decider = engine.getMachineAt(12 + bp.entries[3].dx, 12 + bp.entries[3].dz)!;
  const lamp = engine.getMachineAt(12 + bp.entries[5].dx, 12 + bp.entries[5].dz)!;
  const poleA = engine.getMachineAt(12 + bp.entries[9].dx, 12 + bp.entries[9].dz)!;
  const pSwitch = engine.getMachineAt(12 + bp.entries[10].dx, 12 + bp.entries[10].dz)!;
  const poleB = engine.getMachineAt(12 + bp.entries[11].dx, 12 + bp.entries[11].dz)!;
  assert.ok(arith && decider && lamp && poleA && pSwitch && poleB);

  // Step 4 circuit ticks: self-loop arithmetic clock T = T + 1 should climb 1 -> 2 -> 3 -> 4,
  // decider should emit signal_green = 1 on its green output (4) -> lamp input (2) without feeding back to input!
  for (let t = 0; t < 4; t++) {
    engine.circuitNetwork.stepTick(Array.from(engine.machines.values()));
  }
  const tVal = engine.circuitNetwork.getSignalValueForMachine(arith.id, 'signal_T');
  assert.ok(tVal >= 2, `Expected 1-tick self-clock signal_T >= 2 after 4 ticks, got ${tVal}`);
  assert.equal(lamp.circuitEnabled, true, 'Lamp should enable via decider green output wire (4 -> 2)');

  // Open power switch (switch_state: false) isolates poleA from poleB via explicit copper connectors 5/6
  assert.notEqual(poleA.powerNetworkId, poleB.powerNetworkId, 'Open power-switch must isolate poleA and poleB');
  engine.setMachineCircuitConfigAt(pSwitch.gx, pSwitch.gz, { powerSwitchClosed: true });
  engine.step(0.05);
  assert.equal(poleA.powerNetworkId, poleB.powerNetworkId, 'Closed power-switch must bridge poleA and poleB via copper wires');

  // Live factory export preserves wires, quality, modules, combinators, speaker, and display panel
  const liveExport = await engine.exportFactoryToFactorioString('Live Export Test');
  assert.equal(liveExport.ok, true);
  const liveDecoded = await decodeFactorioBlueprintString(liveExport.encoded);
  assert.equal(liveDecoded.ok, true);
  assert.ok((liveDecoded.blueprints[0].wires?.length ?? 0) >= 6, 'Live factory export must include circuit & copper wires');
});

test('Train schedules, groups, interrupts, tiles, snap-to-grid, nested blueprint_book, parameters, and v7 save round-trip', async () => {
  const nestedBookJson = JSON.stringify({
    blueprint_book: {
      item: 'blueprint-book',
      label: 'Space Age Master Book',
      active_index: 0,
      version: FACTORIO_EXPORT_VERSION,
      blueprints: [
        {
          index: 0,
          blueprint_book: {
            item: 'blueprint-book',
            label: 'Trains',
            active_index: 0,
            version: FACTORIO_EXPORT_VERSION,
            blueprints: [
              {
                index: 0,
                blueprint: {
                  item: 'blueprint',
                  label: 'Parameterized Ore Hauler',
                  version: FACTORIO_EXPORT_VERSION,
                  'snap-to-grid': { x: 4, y: 4 },
                  'absolute-snapping': true,
                  'position-relative-to-grid': { x: 2, y: 2 },
                  parameters: [
                    { type: 'id', name: 'Ore Type', id: 'parameter-0' },
                    { type: 'number', name: 'Stack Limit', number: '4' },
                  ],
                  entities: [
                    {
                      entity_number: 1,
                      name: 'train-stop',
                      position: { x: 1, y: 1 },
                      direction: 0,
                      station: '[parameter-0] Pickup',
                      manual_trains_limit: 2,
                      color: { r: 0.9, g: 0.4, b: 0.1, a: 1 },
                    },
                    {
                      entity_number: 2,
                      name: 'locomotive',
                      position: { x: 5, y: 3 },
                      direction: 0,
                      color: { r: 0.2, g: 0.6, b: 1, a: 1 },
                    },
                    {
                      entity_number: 3,
                      name: 'assembling-machine-2',
                      position: { x: 9.5, y: 1.5 },
                      recipe: 'parameter-0',
                    },
                  ],
                  tiles: [
                    { position: { x: 0, y: 0 }, name: 'space-platform-foundation' },
                    { position: { x: 1, y: 0 }, name: 'refined-concrete' },
                  ],
                  schedules: [
                    {
                      locomotives: [2],
                      schedule: {
                        group: '[parameter-0] Fleet',
                        records: [
                          {
                            station: '[parameter-0] Pickup',
                            wait_conditions: [{ type: 'full', compare_type: 'and' }],
                          },
                          {
                            station: 'Smelter Drop',
                            wait_conditions: [
                              { type: 'empty', compare_type: 'and' },
                              { type: 'inactivity', compare_type: 'or', ticks: 300 },
                            ],
                          },
                        ],
                        interrupts: [
                          {
                            name: 'Refuel',
                            conditions: [{ type: 'fuel_item_count_all', condition: { comparator: '<', constant: 5 } }],
                            targets: [
                              {
                                station: 'Fuel Depot',
                                wait_conditions: [{ type: 'inactivity', ticks: 180 }],
                              },
                            ],
                          },
                        ],
                      },
                    },
                  ],
                },
              },
            ],
          },
        },
      ],
    },
  });

  const decoded = await decodeFactorioBlueprintString(nestedBookJson);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.kind, 'blueprint_book');
  assert.equal(decoded.bookLabel, 'Space Age Master Book');
  assert.ok(decoded.bookTree);
  assert.equal(decoded.bookTree.children[0].book?.label, 'Trains');
  assert.equal(decoded.blueprints.length, 1);

  const bp = decoded.blueprints[0];
  assert.deepEqual(bp.bookPath, ['Trains']);
  assert.deepEqual(bp.snapToGrid, { x: 4, y: 4, absolute: true, offsetX: 2, offsetY: 2 });
  assert.equal(bp.tiles?.length, 2);
  assert.equal(bp.parameters?.length, 2);
  assert.equal(bp.schedules?.length, 1);
  assert.equal(bp.schedules?.[0].groupName, '[parameter-0] Fleet');
  assert.equal(bp.schedules?.[0].schedule.stops.length, 2);
  assert.equal(bp.schedules?.[0].schedule.interrupts.length, 1);
  assert.equal(bp.schedules?.[0].schedule.interrupts[0].triggerType, 'fuel_low');

  // Re-export as nested blueprint book and verify nested sub-book hierarchy survives round-trip!
  const reencodedBook = await encodeFactorioBlueprintBookString([bp], 'Space Age Master Book');
  const rtBook = await decodeFactorioBlueprintString(reencodedBook);
  assert.equal(rtBook.ok, true);
  assert.equal(rtBook.kind, 'blueprint_book');
  assert.equal(rtBook.bookTree?.children[0].book?.label, 'Trains');
  assert.deepEqual(rtBook.blueprints[0].bookPath, ['Trains']);
  assert.equal(rtBook.blueprints[0].tiles?.length, 2);
  assert.equal(rtBook.blueprints[0].schedules?.[0].schedule.interrupts[0].name, 'Refuel');

  // Parameter substitution replaces recipe, station names, schedule group, AND numeric parameters (stationLimit 2 -> 6)
  const numericBp = {
    ...bp,
    parameters: [
      { id: 'parameter-0', name: 'Ore Type', type: 'id' as const },
      { id: '2', name: 'Train Limit', type: 'number' as const, number: '2' },
    ],
  };
  const instantiated = applyBlueprintParameters(numericBp, { 'parameter-0': 'iron-gear-wheel', '2': '6' });
  assert.equal(instantiated.entries[0].stationName, 'iron-gear-wheel Pickup');
  assert.equal(instantiated.entries[0].stationLimit, 6, 'Numeric parameter must substitute stationLimit 2 -> 6');
  assert.equal(instantiated.entries[2].recipeId, 'iron_gear_wheel');
  assert.equal(instantiated.schedules?.[0].groupName, 'iron-gear-wheel Fleet');
  assert.equal(instantiated.schedules?.[0].schedule.stops[0].stationName, 'iron-gear-wheel Pickup');

  // Output-only combinator (explicit connector 3 -> lamp 1, zero input wires) still evaluates and emits signal
  const outOnlyEngine = new CapytorioFactoryEngine();
  outOnlyEngine.freeBuildMode = true;
  assert.equal(outOnlyEngine.placeMachine('medium_electric_pole', 2, 2, 0).ok, true);
  assert.equal(outOnlyEngine.placeMachine('solar_panel', 4, 2, 0).ok, true);
  const cArith = outOnlyEngine.placeMachine('arithmetic_combinator', 0, 2, 0).machine!;
  const cLamp = outOnlyEngine.placeMachine('small_lamp', 1, 2, 0).machine!;
  outOnlyEngine.setMachineCircuitConfigAt(cArith.gx, cArith.gz, {
    arithmeticConfig: { leftConstant: 5, operation: '+', rightConstant: 3, outputSignal: 'signal_A' },
  });
  outOnlyEngine.setMachineCircuitConfigAt(cLamp.gx, cLamp.gz, {
    circuitBehavior: {
      enableDisable: true,
      condition: { leftSignal: 'signal_A', comparator: '=', rightConstant: 8 },
    },
  });
  assert.equal(outOnlyEngine.connectCircuitWireAt(cArith.gx, cArith.gz, cLamp.gx, cLamp.gz, 'red', 3, 1), true);
  outOnlyEngine.step(0.05);
  for (let t = 0; t < 3; t++) {
    outOnlyEngine.circuitNetwork.stepTick(Array.from(outOnlyEngine.machines.values()));
  }
  assert.equal(outOnlyEngine.circuitNetwork.getSignalValueForMachine(cLamp.id, 'signal_A'), 8);
  assert.equal(cLamp.circuitEnabled, true, 'Output-only combinator must evaluate and enable downstream lamp');

  // v7 save round-trip preserves Factorio 2.0 blueprints & connector-tagged wires
  const engine = new CapytorioFactoryEngine();
  await engine.importFactorioBlueprintString(reencodedBook);
  assert.equal(engine.getUiSnapshot().clipboard.pendingParameters?.length, 2);
  assert.equal(engine.applyClipboardBlueprintParameters({ 'parameter-0': 'iron-gear-wheel' }), true);
  assert.equal(engine.getUiSnapshot().clipboard.pendingParameters, undefined);

  const saved = engine.serialize();
  assert.equal(saved.format, 'capytorio-save-envelope');
  assert.equal(saved.schemaVersion, 2);
  const restored = new CapytorioFactoryEngine();
  restored.hydrate(saved);
  assert.equal(restored.blueprintLibrary.length, 1);
  assert.deepEqual(restored.blueprintLibrary[0].bookPath, ['Trains']);
  assert.equal(restored.blueprintLibrary[0].tiles?.length, 2);
  assert.equal(restored.blueprintLibrary[0].schedules?.length, 1);
  assert.deepEqual(restored.blueprintLibrary[0].snapToGrid, { x: 4, y: 4, absolute: true, offsetX: 2, offsetY: 2 });
  assert.equal(restored.blueprintLibrary[0].parameters?.length, 2);
});

// lore-guard:allow-interop-fixture:start
test('CapytorioExternalIdCodec: Factorio 2.0 blueprint interop, Lua mod hydration, Wube external links, strict v1 save rejection & planet display names', async () => {
  const { deflateSync } = await import('node:zlib');
  const { parseCapytorioLuaPackBundle } = await import('./CapytorioLuaParser');
  const { resolveCapytorioExternalLinks } = await import('./CapytorioPedia');
  const { isCapytorioSaveEnvelope } = await import('./CapytorioSaveEnvelope');
  const { sanitizeCapytorioStateShallow, getCapytorioPlanetDisplayName } = await import('../CapytorioStateGuard');

  // 1. Raw upstream Factorio 2.0 blueprint string with retired prototype names decodes to Capy-native IDs & re-exports cleanly!
  const rawUpstreamBp = {
    blueprint: {
      item: 'blueprint',
      label: 'Upstream Factorio Interop Test',
      version: FACTORIO_EXPORT_VERSION,
      entities: [
        { entity_number: 1, name: 'roboport', position: { x: 0, y: 0 } },
        { entity_number: 2, name: 'spidertron', position: { x: 6, y: 0 } },
        {
          entity_number: 3,
          name: 'centrifuge',
          position: { x: 12, y: 0 },
          recipe: 'kovarex-enrichment-process',
        },
        {
          entity_number: 4,
          name: 'requester-chest',
          position: { x: 18, y: 0 },
          request_filters: {
            sections: [
              {
                index: 1,
                filters: [
                  { index: 1, name: 'yumako-mash', count: 20 },
                  { index: 2, name: 'jellynut', count: 15 },
                  { index: 3, name: 'bioflux', count: 10 },
                  { index: 4, name: 'biter-egg', count: 5 },
                  { index: 5, name: 'pentapod-egg', count: 4 },
                ],
              },
            ],
          },
        },
      ],
      tiles: [
        { position: { x: 0, y: 4 }, name: 'artificial-yumako-soil' },
        { position: { x: 1, y: 4 }, name: 'overgrowth-jellynut-soil' },
      ],
    },
  };
  const encodedUpstream = '0' + deflateSync(Buffer.from(JSON.stringify(rawUpstreamBp), 'utf8')).toString('base64');
  const decoded = await decodeFactorioBlueprintString(encodedUpstream);
  assert.equal(decoded.ok, true, `Upstream blueprint failed to decode: ${decoded.error}`);
  const bp = decoded.blueprints[0];
  assert.equal(bp.entries[0].toolId, 'beeport');
  assert.equal(bp.entries[1].toolId, 'capytron');
  assert.equal(bp.entries[2].recipeId, 'cascade_enrichment_process');
  const reqFilters = bp.entries[3].logisticConfig?.requests ?? [];
  assert.deepEqual(
    reqFilters.map((r) => r.item),
    ['yuzu_mash', 'lotus_nut', 'bio_nectar', 'sausage_pup', 'swamp_pup']
  );
  assert.deepEqual(
    bp.tiles?.map((t) => t.name),
    ['artificial_yuzu_soil', 'overgrowth_lotus_soil']
  );

  // Re-export back to canonical hyphenated Factorio 2.0 names!
  assert.equal(mapCapytorioEntryToFactorioEntityName(bp.entries[0]), 'roboport');
  assert.equal(mapCapytorioEntryToFactorioEntityName(bp.entries[1]), 'spidertron');
  const reencoded = await encodeFactorioBlueprintString(bp);
  const { inflateSync } = await import('node:zlib');
  const roundTripJson = JSON.parse(
    inflateSync(Buffer.from(reencoded.slice(1), 'base64')).toString('utf8')
  );
  assert.equal(roundTripJson.blueprint.entities[0].name, 'roboport');
  assert.equal(roundTripJson.blueprint.entities[1].name, 'spidertron');
  assert.equal(roundTripJson.blueprint.entities[2].recipe, 'kovarex-enrichment-process');
  assert.deepEqual(
    roundTripJson.blueprint.tiles.map((t: { name: string }) => t.name),
    ['artificial-yumako-soil', 'overgrowth-jellynut-soil']
  );

  // 2. Pasted upstream Lua mod snippet hydrates seamlessly to Capy-native IDs
  const parsedMod = parseCapytorioLuaPackBundle(
    {
      recipesBaseLua: `data:extend({{ type = "recipe", name = "kovarex-enrichment-process", ingredients = {{ type = "item", name = "yumako-mash", amount = 2 }}, results = {{ type = "item", name = "biter-egg", amount = 1 }} }})`,
    },
    { isCustomOverride: true, synthesizeExtras: false }
  );
  assert.equal(parsedMod.recipes[0]?.id, 'cascade_enrichment_process');
  assert.equal(parsedMod.recipes[0]?.ingredients.find((x) => x.item === 'yuzu_mash')?.count, 2);
  assert.equal(parsedMod.recipes[0]?.result, 'sausage_pup');

  // 3. Capypedia outbound links stay valid for renamed Capy-native entries
  const beeportLinks = resolveCapytorioExternalLinks({ id: 'beeport', kind: 'machine', title: 'Beeport' });
  assert.ok(beeportLinks?.wikiUrl?.endsWith('/Roboport'), `Unexpected wikiUrl: ${beeportLinks?.wikiUrl}`);
  assert.ok(beeportLinks?.factoriopediaUrl?.includes('/roboport'), `Unexpected factoriopediaUrl: ${beeportLinks?.factoriopediaUrl}`);
  assert.ok(beeportLinks?.factorioDataUrl?.includes('github.com/wube/factorio-data'), 'wube/factorio-data link must remain live');

  const lavaLinks = resolveCapytorioExternalLinks({ id: 'planet:lava_world', kind: 'planet', title: 'Lava World' });
  assert.ok(lavaLinks?.wikiUrl?.endsWith('/Vulcanus'), `Unexpected planet wikiUrl: ${lavaLinks?.wikiUrl}`);
  assert.ok(lavaLinks?.factoriopediaUrl?.includes('/vulcanus'), `Unexpected planet factoriopediaUrl: ${lavaLinks?.factoriopediaUrl}`);

  const remoteLinks = resolveCapytorioExternalLinks({ id: 'capytron_remote', kind: 'item', title: 'Capytron remote' });
  assert.ok(remoteLinks?.factoriopediaUrl?.endsWith('/selection-tool/spidertron-remote'), `Unexpected capytron_remote url: ${remoteLinks?.factoriopediaUrl}`);
  const mashLinks = resolveCapytorioExternalLinks({ id: 'yuzu_mash', kind: 'item', title: 'Yuzu mash' });
  assert.ok(mashLinks?.factoriopediaUrl?.endsWith('/capsule/yumako-mash'), `Unexpected yuzu_mash url: ${mashLinks?.factoriopediaUrl}`);
  const jellyLinks = resolveCapytorioExternalLinks({ id: 'lotus_jelly', kind: 'item', title: 'Lotus jelly' });
  assert.ok(jellyLinks?.factoriopediaUrl?.endsWith('/capsule/jelly'), `Unexpected lotus_jelly url: ${jellyLinks?.factoriopediaUrl}`);
  const defenderLinks = resolveCapytorioExternalLinks({ id: 'defender_bee_capsule', kind: 'item', title: 'Defender bee capsule' });
  assert.ok(defenderLinks?.factoriopediaUrl?.endsWith('/capsule/defender-capsule'), `Unexpected defender_bee_capsule url: ${defenderLinks?.factoriopediaUrl}`);

  // 4. Strict clean-room CapytorioSaveEnvelope v1 rejects stale envelopes with retired planet keys
  const staleLegacyEnvelope = {
    format: 'capytorio-save-envelope',
    schemaVersion: 1,
    universe: { activeSurfaceId: 'nauvis', physicalSurfaceId: 'nauvis', visitedPlanets: ['nauvis'] },
    player: { pocketItems: {}, unlockedTechs: [], activeTechId: null, techDelivered: {} },
    surfaces: { nauvis: { surfaceId: 'nauvis', machines: [], mapGen: { seed: 1 } } },
  };
  assert.equal(isCapytorioSaveEnvelope(staleLegacyEnvelope), false);
  assert.equal(sanitizeCapytorioStateShallow(staleLegacyEnvelope), undefined);

  // 5. Planet display name helper (including intentional apostrophe-free "Capys World")
  assert.equal(getCapytorioPlanetDisplayName('capys_world', false), 'Capys World');
  assert.equal(getCapytorioPlanetDisplayName('capys_world', true), 'Capys');
  assert.equal(getCapytorioPlanetDisplayName('lava_world', false), 'Lava World');
  assert.equal(getCapytorioPlanetDisplayName('lava_world', true), 'Lava');
  assert.equal(getCapytorioPlanetDisplayName('swamp_world', false), 'Swamp World');
  assert.equal(getCapytorioPlanetDisplayName('swamp_world', true), 'Swamp');
  assert.equal(getCapytorioPlanetDisplayName('zappy_world', false), 'Zappy World');
  assert.equal(getCapytorioPlanetDisplayName('zappy_world', true), 'Zappy');
  assert.equal(getCapytorioPlanetDisplayName('penguin_world', false), 'Penguin World');
  assert.equal(getCapytorioPlanetDisplayName('penguin_world', true), 'Penguin');
  assert.equal(getCapytorioPlanetDisplayName('booped_planet', false), 'Booped Planet');
  assert.equal(getCapytorioPlanetDisplayName('booped_planet', true), 'Booped');
});
// lore-guard:allow-interop-fixture:end

test('PR 2 (FFF-442): Blueprint round-trip & H/V flip parity for pumpjack, refinery, chem plant, inserter spoil_priority, pump filter, 8-way flamethrower turret & pipe circuits', async () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;

  // Place entities covering all PR 2 blueprint fields (pumpjack tested directly as a blueprint entry since (0,0) is grass)
  const ref = engine.placeMachine('oil_refinery', 4, 0, 0, 'advanced_oil_processing').machine!;
  const chem = engine.placeMachine('chemical_plant', 10, 0, 0, 'heavy_oil_cracking').machine!;
  const ins = engine.placeMachine('fast_inserter', 14, 0, 1).machine!;
  const pump = engine.placeMachine('pump', 16, 0, 0).machine!;
  const ft = engine.placeMachine('flamethrower_turret', 18, 0, 0, undefined, undefined, undefined, 5).machine!;
  const pipe = engine.placeMachine('pipe', 22, 0, 0).machine!;
  const lamp = engine.placeMachine('small_lamp', 22, 1, 0).machine!;
  assert.ok(ref && chem && ins && pump && ft && pipe && lamp);

  // Flip oil_refinery, chemical_plant, and inserter
  assert.equal(engine.flipMachineAt(4, 0, 'horizontal'), true);
  assert.equal(engine.flipMachineAt(10, 0, 'horizontal'), true);
  assert.equal(engine.flipMachineAt(14, 0, 'vertical'), true);
  assert.equal(engine.setInserterConfigAt(14, 0, { spoilPriority: 'spoiled_first' }), true);
  assert.equal(engine.setPumpFilterAt(16, 0, 'light_oil'), true);
  assert.equal(engine.connectCircuitWireAt(22, 0, 22, 1, 'red'), true);

  // Copy all into blueprint clipboard, add flipped pumpjack entry, and round-trip through Factorio 2.0 blueprint string codec
  const captured = engine.captureBlueprint(engine.selectMachinesInBox(4, 0, 22, 5), 'copy');
  assert.ok(captured.count >= 7);
  const bp = engine.clipboard!;
  bp.entries.push({
    dx: -4,
    dz: 0,
    toolId: 'pumpjack',
    baseType: 'drill',
    dir: 0,
    flipped: true,
  });
  assert.ok(bp && bp.entries.length >= 8);

  const encoded = await encodeFactorioBlueprintString({
    label: 'FFF-442 Parity Test',
    entries: bp.entries,
    wires: bp.wires,
  });
  const decoded = await decodeFactorioBlueprintString(encoded);
  assert.equal(decoded.ok, true, `FFF-442 blueprint decode failed: ${decoded.error}`);
  const rt = decoded.blueprints[0];

  const rtPj = rt.entries.find((e) => e.toolId === 'pumpjack')!;
  const rtRef = rt.entries.find((e) => e.toolId === 'oil_refinery')!;
  const rtChem = rt.entries.find((e) => e.toolId === 'chemical_plant')!;
  const rtIns = rt.entries.find((e) => e.toolId === 'fast_inserter')!;
  const rtPump = rt.entries.find((e) => e.toolId === 'pump')!;
  const rtFt = rt.entries.find((e) => e.toolId === 'flamethrower_turret')!;
  const rtPipeIdx = rt.entries.findIndex((e) => e.toolId === 'pipe');
  const rtLampIdx = rt.entries.findIndex((e) => e.toolId === 'small_lamp');

  assert.equal(rtPj.flipped, true, 'pumpjack flipped flag must round-trip in blueprint string');
  assert.equal(rtRef.flipped, true, 'oil_refinery flipped flag must round-trip in blueprint string');
  assert.equal(rtChem.flipped, true, 'chemical_plant flipped flag must round-trip in blueprint string');
  assert.equal(rtIns.flipped, true, 'inserter flipped flag must round-trip in blueprint string');
  assert.equal(rtIns.inserterSpoilPriority, 'spoiled_first', 'inserter spoil_priority must round-trip');
  assert.equal(rtPump.pumpFilterFluidId, 'light_oil', 'pump filter must round-trip');
  assert.equal(rtFt.turretDir8, 5, '8-way diagonal flamethrower_turret direction (SW=5) must round-trip');
  assert.ok(
    rt.wires?.some(
      (w) =>
        w.fromConnector === 1 &&
        ((w.fromIndex === rtPipeIdx && w.toIndex === rtLampIdx) ||
          (w.fromIndex === rtLampIdx && w.toIndex === rtPipeIdx))
    ),
    'Direct pipe -> lamp red circuit wire must round-trip in blueprint string'
  );

  // Flip blueprint horizontally & vertically and verify flipped flags & 8-way turret mirror cleanly
  engine.clipboard = {
    mode: 'copy',
    canUndoCut: false,
    entries: rt.entries,
    wires: rt.wires,
  };
  assert.equal(engine.flipBlueprintHorizontal(), true);
  const clipH = engine.clipboard!;
  const hPj = clipH.entries.find((e) => e.toolId === 'pumpjack')!;
  const hRef = clipH.entries.find((e) => e.toolId === 'oil_refinery')!;
  const hFt = clipH.entries.find((e) => e.toolId === 'flamethrower_turret')!;
  assert.equal(Boolean(hPj.flipped), false, 'Horizontal blueprint flip must toggle North pumpjack flipped true -> false');
  assert.equal(Boolean(hRef.flipped), false, 'Horizontal blueprint flip must toggle North oil_refinery flipped true -> false');
  assert.equal(hFt.turretDir8, 3, 'Horizontal blueprint flip must mirror SW(5) flamethrower_turret -> SE(3)');

  assert.equal(engine.flipBlueprintVertical(), true);
  const clipV = engine.clipboard!;
  const vFt = clipV.entries.find((e) => e.toolId === 'flamethrower_turret')!;
  assert.equal(vFt.turretDir8, 1, 'Vertical blueprint flip must mirror SE(3) flamethrower_turret -> NE(1)');

  // Verify centered-port assembling_machine_2 never double-inverts on blueprint H/V flip
  engine.clipboard = {
    mode: 'copy',
    canUndoCut: false,
    entries: [
      {
        dx: 0,
        dz: 0,
        toolId: 'assembling_machine_2',
        baseType: 'assembler',
        dir: 0,
        recipeId: 'electric_engine_unit',
      },
    ],
  };
  assert.equal(engine.flipBlueprintHorizontal(), true);
  assert.equal(engine.clipboard.entries[0].dir, 0, 'Horizontal flip of North AM2 keeps North fluid port');
  assert.equal(Boolean(engine.clipboard.entries[0].flipped), false, 'Horizontal flip of North AM2 must not invert flipped flag');
  assert.equal(engine.flipBlueprintVertical(), true);
  assert.equal(engine.clipboard.entries[0].dir, 2, 'Vertical flip of North AM2 reverses dir 0 -> 2');
  assert.equal(Boolean(engine.clipboard.entries[0].flipped), false, 'Vertical flip of North AM2 must not double-invert via flipped flag');
});

test('Wave 5.5: Programmable speaker signal_value_is_pitch and instrument_id round-trip in Factorio 2.0 blueprints', async () => {
  const bpStr = await encodeFactorioBlueprintString({
    label: 'Wave 5 Speaker Pitch',
    entries: [
      {
        dx: 0,
        dz: 0,
        toolId: 'programmable_speaker',
        baseType: 'chest',
        dir: 0,
        speakerConfig: {
          enabled: true,
          noteMidi: 69,
          signalValueIsPitch: true,
          instrumentId: 'drumkit',
          globalPlayback: true,
          showAlert: true,
          alertMessage: 'Beat drop',
        },
      },
      {
        dx: 2,
        dz: 0,
        toolId: 'programmable_speaker',
        baseType: 'chest',
        dir: 0,
        speakerConfig: {
          enabled: true,
          noteMidi: 60,
          signalValueIsPitch: false,
          instrumentId: 'piano',
          globalPlayback: false,
          showAlert: false,
        },
      },
    ],
  });

  const dec = await decodeFactorioBlueprintString(bpStr);
  assert.equal(dec.ok, true);
  const [e0, e1] = dec.blueprints[0].entries;
  assert.equal(e0.speakerConfig?.signalValueIsPitch, true);
  assert.equal(e0.speakerConfig?.instrumentId, 'drumkit');
  assert.equal(e0.speakerConfig?.noteMidi, 69);
  assert.equal(e0.speakerConfig?.alertMessage, 'Beat drop');
  assert.equal(e1.speakerConfig?.signalValueIsPitch, false);
  assert.equal(e1.speakerConfig?.instrumentId, 'piano');
  assert.equal(e1.speakerConfig?.noteMidi, 60);
});

test('PR 1.4: Blueprint tunnelType, shuffled legacy pairing, quality filters, book/JSON limits, and versionless 2.0 detection (L-3, L-8, L-13, L-18)', async () => {
  // L-3: Shuffled unlabelled legacy tunnel entries [A_out, A_in, B_in, B_out] pair spatially upstream-first without cross-pairing
  const shuffledEncoded = await encodeFactorioBlueprintString({
    label: 'Shuffled Tunnels',
    entries: [
      { dx: 4, dz: 0, toolId: 'underground_belt', baseType: 'tunnel', dir: 1 }, // A_out
      { dx: 1, dz: 0, toolId: 'underground_belt', baseType: 'tunnel', dir: 1 }, // A_in
      { dx: 6, dz: 0, toolId: 'underground_belt', baseType: 'tunnel', dir: 1 }, // B_in
      { dx: 9, dz: 0, toolId: 'underground_belt', baseType: 'tunnel', dir: 1 }, // B_out
    ],
  });
  const shuffledDec = await decodeFactorioBlueprintString(shuffledEncoded);
  assert.equal(shuffledDec.ok, true);
  const sortedTunnels = [...shuffledDec.blueprints[0].entries].sort((a, b) => a.dx - b.dx);
  assert.deepEqual(
    sortedTunnels.map((e) => e.tunnelType),
    ['input', 'output', 'input', 'output'],
    'Shuffled legacy tunnel entries must pair spatially upstream-first without cross-pairing'
  );

  // L-3 + L-8: Live captureBlueprint + paste + Save Envelope v2 + runtime quality filter matching
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;

  // Paste Factorio 2.0 JSON with rare splitter filter and epic inserter filter
  const qualityFilterJson = JSON.stringify({
    blueprint: {
      item: 'blueprint',
      label: 'Quality Filters',
      version: FACTORIO_EXPORT_VERSION,
      entities: [
        {
          entity_number: 1,
          name: 'splitter',
          position: { x: 0.5, y: 0 },
          direction: 4,
          output_priority: 'right',
          filter: { name: 'iron-plate', quality: 'rare' },
        },
        {
          entity_number: 2,
          name: 'fast-inserter',
          position: { x: 3, y: 0 },
          direction: 4,
          filter_mode: 'whitelist',
          filters: [{ index: 1, name: 'copper-plate', quality: 'epic' }],
        },
        {
          entity_number: 3,
          name: 'underground-belt',
          position: { x: 5, y: 0 },
          direction: 4,
          type: 'input',
        },
        {
          entity_number: 4,
          name: 'underground-belt',
          position: { x: 8, y: 0 },
          direction: 4,
          type: 'output',
        },
      ],
    },
  });
  const imp = await engine.importFactorioBlueprintString(qualityFilterJson);
  assert.equal(imp.ok, true);
  const pasted = engine.pasteBlueprintAt(10, 10);
  assert.equal(pasted.placedCount, 4);

  const sp = Array.from(engine.machines.values()).find((m) => m.type === 'splitter')!;
  const ins = Array.from(engine.machines.values()).find((m) => m.type === 'inserter')!;
  assert.equal(sp.splitterFilterItem, 'iron_plate');
  assert.equal(sp.splitterFilterQuality, 'rare', 'Splitter filterQuality must persist onto CapytorioMachine');
  assert.deepEqual(ins.inserterFilters, ['copper_plate']);
  assert.deepEqual(ins.inserterFilterQualities, ['epic'], 'Inserter filterQualities must persist onto CapytorioMachine');

  // Runtime inserter quality matching (L-8)
  assert.equal(engine.doesInserterAllowItem(ins, 'copper_plate@epic'), true, 'Epic copper_plate matches epic filter');
  assert.equal(engine.doesInserterAllowItem(ins, 'copper_plate'), false, 'Normal copper_plate rejected by epic filter');
  assert.equal(engine.doesInserterAllowItem(ins, 'copper_plate@rare'), false, 'Rare copper_plate rejected by epic filter');

  // Save Envelope v2 round-trip preserves quality filters
  const reloaded = new CapytorioFactoryEngine(engine.serialize());
  const sp2 = Array.from(reloaded.machines.values()).find((m) => m.type === 'splitter')!;
  const ins2 = Array.from(reloaded.machines.values()).find((m) => m.type === 'inserter')!;
  assert.equal(sp2.splitterFilterQuality, 'rare');
  assert.deepEqual(ins2.inserterFilterQualities, ['epic']);

  // captureBlueprint preserves explicit tunnelType + quality filters
  reloaded.captureBlueprint(Array.from(reloaded.machines.values()), 'copy');
  const captured = reloaded.clipboard!.entries;
  assert.equal(captured.find((e) => e.baseType === 'splitter')?.filterQuality, 'rare');
  assert.deepEqual(captured.find((e) => e.baseType === 'inserter')?.inserterFilterQualities, ['epic']);
  const capturedTunnels = captured.filter((e) => e.baseType === 'tunnel');
  assert.equal(capturedTunnels.length, 2);
  assert.ok(capturedTunnels.some((e) => e.tunnelType === 'input') && capturedTunnels.some((e) => e.tunnelType === 'output'));

  // L-13: Deeply nested blueprint book (> 16 levels) & oversized raw JSON (> 4 MB) fail cleanly without throwing
  let deepBook: Record<string, unknown> = { item: 'blueprint-book', label: 'Leaf', blueprints: [] };
  for (let d = 0; d < 20; d++) {
    deepBook = { item: 'blueprint-book', label: `L${d}`, blueprints: [{ index: 0, blueprint_book: deepBook }] };
  }
  const deepRes = await decodeFactorioBlueprintString(JSON.stringify({ blueprint_book: deepBook }));
  assert.equal(deepRes.ok, false, 'Exceeding max book recursion depth must return ok: false cleanly');
  assert.ok(deepRes.error && deepRes.error.includes('depth'));

  const hugeJson = `{"blueprint":{"label":"${'A'.repeat(4 * 1024 * 1024 + 64)}"}}`;
  const hugeRes = await decodeFactorioBlueprintString(hugeJson);
  assert.equal(hugeRes.ok, false, 'Oversized raw JSON (> 4 MB) must return ok: false cleanly');

  // L-18: Versionless Factorio 2.0 JSON with only North (0) and East (4) entities + 2.0 marker decodes dir=4 as East (1), not 1.1 South (2)
  const versionlessV2 = JSON.stringify({
    blueprint: {
      item: 'blueprint',
      label: 'Versionless 2.0',
      entities: [
        { entity_number: 1, name: 'foundry', position: { x: 0, y: 0 }, direction: 4 },
        { entity_number: 2, name: 'transport-belt', position: { x: 4, y: 0 }, direction: 4 },
      ],
    },
  });
  const v2Res = await decodeFactorioBlueprintString(versionlessV2);
  assert.equal(v2Res.ok, true);
  assert.equal(
    v2Res.blueprints[0].entries.find((e) => e.toolId === 'transport_belt')?.dir,
    1,
    'Versionless Factorio 2.0 blueprint must decode direction=4 as East (1), not 1.1 South (2)'
  );
});

test('Copied tileable pole slices auto-wire to pre-existing live factory poles when pasted adjacent to an existing grid', () => {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  // Build a powered 2-pole slice connected to the Landing Pad hub (network 1)
  const p1 = engine.placeMachine('small_electric_pole', 4, 0, 0).machine!;
  const p2 = engine.placeMachine('small_electric_pole', 4, 5, 0).machine!;
  engine.step(0.1);
  assert.equal(p1.powerNetworkId, 1);
  assert.equal(p2.powerNetworkId, 1);

  // Copy the 2-pole slice (captures explicit internal copper wire p1 <-> p2) and paste 5 tiles East (within 7.5 reach)
  engine.captureBlueprint([p1, p2], 'copy');
  assert.ok((engine.clipboard?.wires?.length ?? 0) >= 1, 'Copied 2-pole slice should record internal copper wire');
  const pasteRes = engine.pasteBlueprintAt(9, 0);
  assert.equal(pasteRes.placedCount, 2);
  engine.step(0.1);

  const pastedPoles = Array.from(engine.machines.values()).filter(
    (m) => m.id !== p1.id && m.id !== p2.id && m.variantItemId === 'small_electric_pole'
  );
  assert.equal(pastedPoles.length, 2, 'Expected 2 newly pasted electric poles');
  assert.equal(
    pastedPoles[0].powerNetworkId,
    1,
    'Pasted tileable pole slice without power_switch must auto-wire to pre-existing external live poles'
  );
  assert.equal(pastedPoles[1].powerNetworkId, 1, 'Second pole in pasted slice must share main power network 1');
});

// lore-guard:allow-interop-fixture:start
test('Factorio 1.1 blueprint detection, legacy entity/item/recipe auto-migration, neighbours, circuit_enable_disable, dual beeport mode, and unset removed recipes', async () => {
  const factorio11Payload = JSON.stringify({
    blueprint: {
      item: 'blueprint',
      label: 'Legacy 1.1 MegaMall Slice',
      version: 281479278886912, // Factorio 1.1.110.0
      entities: [
        // Presence of 1.1 `stack-inserter` MUST NOT trigger Factorio 2.0 16-way compass decoding
        { entity_number: 1, name: 'stack-inserter', position: { x: 0.5, y: 0.5 }, direction: 6 },
        { entity_number: 2, name: 'filter-inserter', position: { x: 1.5, y: 0.5 }, direction: 4, filters: [{ index: 1, name: 'effectivity-module' }], override_stack_size: 4 },
        { entity_number: 3, name: 'stack-filter-inserter', position: { x: 2.5, y: 0.5 }, direction: 2, filters: [{ index: 1, name: 'empty-barrel' }] },
        // All 5 legacy 1.1 logistic chest names + bar + 1.1 request_filters array
        { entity_number: 4, name: 'logistic-chest-passive-provider', position: { x: 0.5, y: 2.5 }, bar: 10 },
        { entity_number: 5, name: 'logistic-chest-active-provider', position: { x: 1.5, y: 2.5 }, bar: 5 },
        { entity_number: 6, name: 'logistic-chest-storage', position: { x: 2.5, y: 2.5 }, filter: 'effectivity-module-2' },
        { entity_number: 7, name: 'logistic-chest-buffer', position: { x: 3.5, y: 2.5 }, bar: 4, request_filters: [{ index: 1, name: 'logistic-chest-passive-provider', count: 50 }] },
        { entity_number: 8, name: 'logistic-chest-requester', position: { x: 4.5, y: 2.5 }, request_filters: [{ index: 1, name: 'used-up-uranium-fuel-cell', count: 20 }] },
        // West-facing (dir=6 -> 1x2) & South-facing (dir=4 -> 2x1) splitters adjacent to belts (zero collisions)
        { entity_number: 9, name: 'splitter', position: { x: 6.5, y: 1.0 }, direction: 6 },
        { entity_number: 10, name: 'transport-belt', position: { x: 7.5, y: 0.5 }, direction: 6 },
        { entity_number: 11, name: 'splitter', position: { x: 10.0, y: 0.5 }, direction: 4 },
        { entity_number: 12, name: 'transport-belt', position: { x: 9.5, y: 1.5 }, direction: 4, control_behavior: { circuit_enable_disable: false, circuit_read_hand_contents: true, circuit_contents_read_mode: 1, circuit_condition: { first_signal: { type: 'item', name: 'iron-plate' }, comparator: '>', constant: 10 } } },
        // Legacy renamed recipes + removed 2.0 recipes (`red-wire`, `green-wire`, `rocket-control-unit`)
        { entity_number: 13, name: 'assembling-machine-3', position: { x: 1.5, y: 6.5 }, recipe: 'effectivity-module' },
        { entity_number: 14, name: 'assembling-machine-3', position: { x: 4.5, y: 6.5 }, recipe: 'empty-barrel' },
        { entity_number: 15, name: 'assembling-machine-3', position: { x: 7.5, y: 6.5 }, recipe: 'logistic-chest-passive-provider' },
        { entity_number: 16, name: 'assembling-machine-3', position: { x: 10.5, y: 6.5 }, recipe: 'red-wire' },
        { entity_number: 17, name: 'assembling-machine-3', position: { x: 13.5, y: 6.5 }, recipe: 'rocket-control-unit' },
        // Factorio 1.1 pole copper `neighbours` + dual roboport read flags (`read_logistics` + `read_robot_stats`)
        { entity_number: 18, name: 'medium-electric-pole', position: { x: 0.5, y: 9.5 }, neighbours: [19] },
        { entity_number: 19, name: 'medium-electric-pole', position: { x: 6.5, y: 9.5 }, neighbours: [18] },
        { entity_number: 20, name: 'roboport', position: { x: 12.0, y: 11.0 }, control_behavior: { read_logistics: true, read_robot_stats: true } },
        // Factorio 1.1 arithmetic + decider combinators referencing `stack-inserter` -> `bulk_inserter`
        {
          entity_number: 21,
          name: 'arithmetic-combinator',
          position: { x: 0.5, y: 12.0 },
          direction: 0,
          control_behavior: {
            arithmetic_conditions: {
              first_signal: { type: 'item', name: 'stack-inserter' },
              second_constant: 2,
              operation: '*',
              output_signal: { type: 'item', name: 'stack-inserter' },
            },
          },
        },
        {
          entity_number: 22,
          name: 'decider-combinator',
          position: { x: 2.5, y: 12.0 },
          direction: 0,
          control_behavior: {
            decider_conditions: {
              first_signal: { type: 'item', name: 'stack-inserter' },
              comparator: '>',
              constant: 5,
              output_signal: { type: 'item', name: 'stack-inserter' },
              copy_count_from_input: true,
            },
          },
        },
      ],
    },
  });

  const decoded = await decodeFactorioBlueprintString(factorio11Payload);
  assert.equal(decoded.ok, true, `Factorio 1.1 decode failed: ${decoded.error}`);
  assert.equal(decoded.skippedTotalCount, 0, 'All 22 Factorio 1.1 entities must decode without skips');
  assert.equal(decoded.importedEntityCount, 22);
  assert.equal(decoded.migratedLegacyCount, 8, '1.1 stack-inserter + 2 filter inserters + 5 legacy logistic chests must report as migrated');
  assert.equal(decoded.unmappedRecipeTotalCount, 2, 'red-wire and rocket-control-unit must report as unmapped recipes');
  assert.deepEqual(
    decoded.unmappedRecipes?.map((r) => r.name),
    ['red-wire', 'rocket-control-unit']
  );

  const bp = decoded.blueprints[0];
  const byPos = (dx: number, dz: number) => bp.entries.find((e) => e.dx === dx && e.dz === dz)!;

  // Verify 1.1 stack-inserter -> bulk_inserter, filter-inserter -> fast_inserter, stack-filter-inserter -> bulk_inserter
  // and 180-degree inserter direction translation (Factorio dir=6 West pickup -> Capytorio dir=1 East drop)
  const ins1 = byPos(0, 0);
  assert.equal(ins1.toolId, 'bulk_inserter');
  assert.equal(ins1.dir, 1, 'Factorio 1.1 dir=6 (West pickup) must translate to Capytorio dir=1 (East drop)');
  const ins2 = byPos(1, 0);
  assert.equal(ins2.toolId, 'fast_inserter');
  assert.equal(ins2.dir, 0, 'Factorio 1.1 dir=4 (South pickup) must translate to Capytorio dir=0 (North drop)');
  assert.deepEqual(ins2.inserterFilters, ['efficiency_module']);
  assert.equal(ins2.inserterStackLimit, 4);
  const ins3 = byPos(2, 0);
  assert.equal(ins3.toolId, 'bulk_inserter');
  assert.equal(ins3.dir, 3, 'Factorio 1.1 dir=2 (East pickup) must translate to Capytorio dir=3 (West drop)');
  assert.deepEqual(ins3.inserterFilters, ['barrel']);

  // Verify legacy chests, bar, storage filter, and 1.1 request_filters migration
  assert.equal(byPos(0, 2).toolId, 'passive_provider_chest');
  assert.equal(byPos(0, 2).chestSlotLimit, 10);
  assert.equal(byPos(1, 2).toolId, 'active_provider_chest');
  assert.equal(byPos(2, 2).toolId, 'storage_chest');
  assert.equal(byPos(2, 2).logisticConfig?.storageFilter, 'efficiency_module_2');
  assert.equal(byPos(3, 2).toolId, 'buffer_chest');
  assert.equal(byPos(3, 2).logisticConfig?.requests?.[0]?.item, 'passive_provider_chest');
  assert.equal(byPos(4, 2).toolId, 'requester_chest');
  assert.equal(byPos(4, 2).logisticConfig?.requests?.[0]?.item, 'depleted_uranium_fuel_cell');

  // Verify West (dir=6 -> 3) and South (dir=4 -> 2) splitters decoded without colliding with adjacent belts
  const westSplitter = byPos(6, 0);
  assert.equal(westSplitter.toolId, 'splitter');
  assert.equal(westSplitter.dir, 3);
  const southSplitter = byPos(9, 0);
  assert.equal(southSplitter.toolId, 'splitter');
  assert.equal(southSplitter.dir, 2);

  // Verify 1.1 circuit_enable_disable: false honored even with a circuit_condition present
  const belt12 = byPos(9, 1);
  assert.equal(belt12.dir, 2);
  assert.equal(belt12.circuitBehavior?.enableDisable, false);
  assert.equal(belt12.circuitBehavior?.readContents, true);

  // Verify 1.1 arithmetic & decider combinator signals migrate stack-inserter -> bulk_inserter
  const arith = bp.entries.find((e) => e.toolId === 'arithmetic_combinator')!;
  assert.equal(arith.arithmeticConfig?.leftSignal, 'bulk_inserter');
  assert.equal(arith.arithmeticConfig?.outputSignal, 'bulk_inserter');
  const decider = bp.entries.find((e) => e.toolId === 'decider_combinator')!;
  assert.equal(decider.deciderConfig?.conditions?.[0]?.leftSignal, 'bulk_inserter');
  assert.equal(decider.deciderConfig?.outputs?.[0]?.signal, 'bulk_inserter');

  // Verify 1.1 pole neighbours decoded as connector-5 copper wire
  assert.ok(
    bp.wires?.some((w) => w.fromConnector === 5 && w.toConnector === 5),
    'Factorio 1.1 pole neighbours must decode as connector-5 copper wires'
  );

  // Verify dual roboport read flags (`read_logistics` + `read_robot_stats`) decode as `both` and round-trip
  const beeport = bp.entries.find((e) => e.toolId === 'beeport')!;
  assert.equal(beeport.circuitBehavior?.beeportReadMode, 'both');
  const reEncoded = await encodeFactorioBlueprintString(bp);
  const reDecoded = await decodeFactorioBlueprintString(reEncoded);
  assert.equal(
    reDecoded.blueprints[0].entries.find((e) => e.toolId === 'beeport')?.circuitBehavior?.beeportReadMode,
    'both'
  );

  // Paste into live engine with a non-empty selectedRecipeId and verify removed 1.1 recipes stay unset
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;
  engine.selectedRecipeId = 'iron_gear_wheel';
  await engine.importFactorioBlueprintString(factorio11Payload);
  const paste = engine.pasteBlueprintAt(0, 0);
  assert.equal(paste.placedCount, 22, 'All 22 entities must place with zero splitter overlaps');
  assert.equal(paste.skippedCount, 0);
  assert.equal(engine.getMachineAt(0, 5)?.recipeId, 'efficiency_module');
  assert.equal(engine.getMachineAt(3, 5)?.recipeId, 'barrel');
  assert.equal(engine.getMachineAt(6, 5)?.recipeId, 'passive_provider_chest');
  assert.equal(engine.getMachineAt(9, 5)?.recipeId, undefined, 'Removed 1.1 red-wire recipe must remain unset on paste');
  assert.equal(engine.getMachineAt(12, 5)?.recipeId, undefined, 'Removed 1.1 rocket-control-unit recipe must remain unset on paste');
});

test('Factorio orientation parity for inserters, pipe-to-ground, and chemical-plant works functionally in live simulation and round-trips losslessly', async () => {
  const payload = JSON.stringify({
    blueprint: {
      item: 'blueprint',
      label: 'Orientation Parity Test',
      version: 281479278886912, // Factorio 1.1.110.0
      entities: [
        // 1. Inserter: Factorio dir=6 (West pickup -> East drop): picks from chest at (0.5, 0.5) and drops into chest at (2.5, 0.5)
        { entity_number: 1, name: 'iron-chest', position: { x: 0.5, y: 0.5 } },
        { entity_number: 2, name: 'fast-inserter', position: { x: 1.5, y: 0.5 }, direction: 6 },
        { entity_number: 3, name: 'iron-chest', position: { x: 2.5, y: 0.5 } },
        // 2. Pipe-to-ground pair: West mouth at (0.5, 4.5) dir=6 <-> East mouth at (4.5, 4.5) dir=2, with outer pipes
        { entity_number: 4, name: 'pipe', position: { x: -0.5, y: 4.5 } },
        { entity_number: 5, name: 'pipe-to-ground', position: { x: 0.5, y: 4.5 }, direction: 6 },
        { entity_number: 6, name: 'pipe-to-ground', position: { x: 4.5, y: 4.5 }, direction: 2 },
        { entity_number: 7, name: 'pipe', position: { x: 5.5, y: 4.5 } },
        // 3. Two facing chemical plants (`light-oil-cracking`) with shared interleaved water/light-oil inputs between them
        //    and petroleum gas output on outer sides (copied directly from real Factorio cracking layout)
        { entity_number: 8, name: 'chemical-plant', position: { x: 1.5, y: 9.5 }, direction: 2, recipe: 'light-oil-cracking' },
        { entity_number: 9, name: 'pipe', position: { x: 3.5, y: 8.5 } }, // East-top (water)
        { entity_number: 10, name: 'pipe', position: { x: 4.5, y: 8.5 } }, // Connects to West-bottom of plant 11 (water!)
        { entity_number: 11, name: 'chemical-plant', position: { x: 6.5, y: 7.5 }, direction: 6, recipe: 'light-oil-cracking' },
        { entity_number: 12, name: 'pipe', position: { x: 4.5, y: 6.5 } }, // West-top of plant 11 (light-oil)
        { entity_number: 13, name: 'pipe', position: { x: 8.5, y: 6.5 } }, // East output of plant 11 (petroleum-gas)
        { entity_number: 14, name: 'substation', position: { x: 2.0, y: 2.0 } },
        { entity_number: 15, name: 'solar-panel', position: { x: 6.5, y: 2.5 } },
      ],
    },
  });

  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;
  const imp = await engine.importFactorioBlueprintString(payload);
  assert.equal(imp.ok, true);
  const paste = engine.pasteBlueprintAt(0, 0);
  assert.equal(paste.placedCount, 15, 'All 15 entities including facing light-oil-cracking chemical plants must place with zero fluid-mixing errors');
  assert.equal(paste.skippedCount, 0);

  // Verify live inserter actually moves iron_plate from West chest (dx=1, dz=0) -> East chest (dx=3, dz=0)
  const srcChest = engine.getMachineAt(1, 0)!;
  const dstChest = engine.getMachineAt(3, 0)!;
  srcChest.outputBuffer.iron_plate = 5;
  for (let i = 0; i < 60; i++) engine.step(0.05);
  assert.ok(
    (dstChest.outputBuffer.iron_plate ?? 0) > 0,
    `Imported Factorio inserter (dir=6 West) must transfer items West -> East (got dst=${dstChest.outputBuffer.iron_plate ?? 0})`
  );

  // Verify underground pipe pair linked underground AND connected to outer surface pipes
  const ptgWest = engine.getMachineAt(1, 4)!;
  const ptgEast = engine.getMachineAt(5, 4)!;
  const link = engine.fluidNetwork.getUndergroundLinkForMachine(ptgWest.id);
  assert.ok(link, 'Factorio pipe-to-ground pair must link underground after 180-degree codec translation');
  assert.equal(
    link.machineIdA === ptgEast.id || link.machineIdB === ptgEast.id,
    true,
    'West pipe-to-ground must pair with East pipe-to-ground'
  );
  const pipeOuterWest = engine.getMachineAt(0, 4)!;
  assert.equal(
    engine.fluidNetwork.getPrimarySegmentIdForMachine(pipeOuterWest.id),
    engine.fluidNetwork.getPrimarySegmentIdForMachine(ptgEast.id),
    'Outer West surface pipe must share fluid segment through paired underground pipes'
  );

  // Verify facing light-oil-cracking chemical plants align water/light_oil/petroleum_gas ports with zero mixing warnings
  assert.equal(
    engine.fluidNetwork.segments.some((s) => s.hasMixingWarning),
    false,
    'Facing light-oil-cracking chemical plants must produce zero fluid-mixing warnings'
  );
  const pipeWaterA = engine.getMachineAt(4, 8)!; // entity 9
  const pipeWaterB = engine.getMachineAt(5, 8)!; // entity 10
  const pipeLightOil = engine.getMachineAt(5, 6)!; // entity 12
  const pipePetGas = engine.getMachineAt(9, 6)!; // entity 13
  const waterSegA = engine.fluidNetwork.getPrimarySegmentIdForMachine(pipeWaterA.id)!;
  const waterSegB = engine.fluidNetwork.getPrimarySegmentIdForMachine(pipeWaterB.id)!;
  const lightOilSeg = engine.fluidNetwork.getPrimarySegmentIdForMachine(pipeLightOil.id)!;
  const petGasSeg = engine.fluidNetwork.getPrimarySegmentIdForMachine(pipePetGas.id)!;
  assert.equal(waterSegA, waterSegB, 'Shared water bridge pipes between facing chemical plants must share one fluid segment');
  assert.equal(engine.fluidNetwork.getSegmentById(waterSegA)?.filterFluidId, 'water');
  assert.equal(engine.fluidNetwork.getSegmentById(lightOilSeg)?.filterFluidId, 'light_oil');
  assert.notEqual(waterSegA, lightOilSeg);
  // Seed water + light_oil into plant 11's aligned input pipes and confirm live crafting outputs petroleum_gas into pipe 13
  engine.fluidNetwork.pushFluidToSegment(waterSegA, 'water', 100, 15);
  engine.fluidNetwork.pushFluidToSegment(lightOilSeg, 'light_oil', 100, 25);
  for (let i = 0; i < 60; i++) engine.step(0.05);
  const petGasRuntime = engine.fluidNetwork.getSegmentById(petGasSeg);
  assert.equal(
    petGasRuntime?.fluidId,
    'petroleum_gas',
    'Imported Factorio chemical-plant (light-oil-cracking) must output petroleum_gas into East output pipe'
  );
  assert.ok(
    (petGasRuntime?.amount ?? 0) > 0,
    `Expected petroleum_gas volume > 0 in output pipe (got ${petGasRuntime?.amount ?? 0})`
  );

  // Verify lossless round-trip export -> re-decode back to exact Capytorio orientations & mirror flags
  const saved = engine.blueprintLibrary[0]!;
  const exported = await encodeFactorioBlueprintString(saved);
  const redecoded = await decodeFactorioBlueprintString(exported);
  assert.equal(redecoded.ok, true);
  assert.equal(redecoded.blueprints[0].entries.length, saved.entries.length);
  for (let i = 0; i < saved.entries.length; i++) {
    assert.equal(redecoded.blueprints[0].entries[i].dir, saved.entries[i].dir, `Entry ${i} (${saved.entries[i].toolId}) dir must round-trip losslessly`);
    assert.equal(
      Boolean(redecoded.blueprints[0].entries[i].flipped),
      Boolean(saved.entries[i].flipped),
      `Entry ${i} (${saved.entries[i].toolId}) flipped flag must round-trip losslessly`
    );
  }
});

test('Batched pasteBlueprintAt stamps 1,200+ mixed entities quickly with full power & fluid topology sync', async () => {
  const entities: Array<Record<string, unknown>> = [];
  let n = 1;
  // Build a 60x20 mixed grid (1,200 entities: belts, inserters, pipes, poles, chests)
  for (let z = 0; z < 20; z++) {
    for (let x = 0; x < 60; x++) {
      const name =
        z % 5 === 0
          ? x % 6 === 0
            ? 'medium-electric-pole'
            : 'pipe'
          : z % 5 === 1
            ? 'fast-inserter'
            : z % 5 === 2
              ? 'iron-chest'
              : 'transport-belt';
      entities.push({
        entity_number: n++,
        name,
        position: { x: x + 0.5, y: z + 0.5 },
        direction: 4,
      });
    }
  }
  const raw = JSON.stringify({
    blueprint: { item: 'blueprint', label: 'Batch 1200', version: 562949958139904, entities },
  });
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;
  const imp = await engine.importFactorioBlueprintString(raw);
  assert.equal(imp.ok, true);
  const t0 = performance.now();
  const res = engine.pasteBlueprintAt(-30, -10);
  const elapsedMs = performance.now() - t0;
  assert.equal(res.placedCount, 1200);
  assert.equal(res.skippedCount, 0);
  assert.ok(
    elapsedMs < 2000,
    `Batched 1,200-entity paste should complete well under 2,000 ms (took ${elapsedMs.toFixed(1)} ms)`
  );
  // Ensure fluid & electric topologies were flushed cleanly by endBlueprintPasteBatch
  assert.ok(engine.fluidNetwork.segments.length > 0, 'Fluid segments must be synced after batched paste');
  assert.ok(
    (engine.getElectricNetworkSnapshot(1)?.poleCount ?? 0) > 0,
    'Electric networks must be synced after batched paste'
  );
});
// lore-guard:allow-interop-fixture:end



