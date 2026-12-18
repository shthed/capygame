import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DEFAULT_LIVE_TELEMETRY,
  TelemetryReadout,
  createLiveTelemetryStore,
} from './TelemetryReadout';
import {
  createCapytorioSliceGetter,
  createCapytorioUiStore,
} from './CapytorioUiStore';
import { CapyOrgansMenu } from './CapyOrgansMenu';
import { ANATOMY_SUBSYSTEM_SPECS } from '../engine/physics/CapyAnatomyExplorerMath';
import { CapytorioVictoryBanner } from '../capytorio/ui/CapytorioVictoryBanner';
import { CapytorioRemoteViewBar } from '../capytorio/ui/CapytorioRemoteViewBar';
import {
  CapytorioVehicleHudBar,
  type CapytorioVehicleHudBarProps,
} from '../capytorio/ui/CapytorioVehicleHudBar';
import { SimLabDirectorBar } from '../capytorio/simlab/ui/SimLabDirectorBar';
import type { SimLabPlaybackSnapshot } from '../capytorio/simlab/SimLabPlaybackController';
import { CapytorioFactoryEngine } from '../capytorio/sim/CapytorioFactoryEngine';
import { CapytorioHud } from '../capytorio/ui/CapytorioHud';
import { CapytorioMachineInspectorModal } from '../capytorio/ui/CapytorioMachineInspectorModal';
import { CapytorioCraftingQueueStrip } from '../capytorio/ui/CapytorioCraftingQueueStrip';
import {
  CAPYTORIO_UPGRADE_PLANNER_PRESETS,
  CapytorioClipboardSubBar,
  isClipboardSliceEqual,
} from '../capytorio/ui/CapytorioClipboardSubBar';
import { CapyTutorialBanner } from './CapyAboutModal';
import { CapytorioPediaView } from '../capytorio/ui/CapytorioPediaView';
import { CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID } from '../capytorio/core/CapytorioPedia';
import {
  CapytorioTutorialDirectorBar,
  type CapytorioTutorialDirectorBarProps,
} from '../capytorio/ui/CapytorioTutorialDirectorBar';
import {
  isAdvancedAutopilotTutorialId,
  isBioWorldAutopilotTutorialId,
  isPlanetAutopilotTutorialId,
  isScienceAutopilotTutorialId,
  isSpaceShipAutopilotTutorialId,
  isSystemsAutopilotTutorialId,
  isValidCapytorioAutopilotTutorialKind,
  type CapytorioAutopilotTutorialKind,
  type StarterTutorialSnapshot,
} from '../capytorio/tutorial/CapytorioTutorialRunnerCore';
import {
  ensureCapytorioCatalogLoaded,
  getCapytorioLuaCatalogInfo,
} from '../capytorio/core/CapytorioData';

await ensureCapytorioCatalogLoaded();

const noop = () => {};

function buildBaseVehicleHudProps(
  overrides: Partial<CapytorioVehicleHudBarProps> = {}
): CapytorioVehicleHudBarProps {
  return {
    isRailToolActive: false,
    isRailTrackTool: false,
    railDir16: 0,
    railElevatedLayer: false,
    railElevatedUnlocked: true,
    railGhostLocked: false,
    railPreviewSegments: 0,
    railPreviewRamps: 0,
    railPreviewSupports: 0,
    railPreviewValid: true,
    railPreviewIsGhost: false,
    railPreviewAffordable: true,
    railPreviewReason: null,
    freeBuildMode: false,
    hasEnterableVehicle: false,
    hasEnterableTrain: false,
    embarkedVehicle: null,
    embarkedFuelPct: 0,
    embarkedTrain: null,
    embarkedTrainFuelPct: 0,
    embarkedTrainCanCouple: false,
    embarkedTrainCanDecouple: false,
    embarkedTrainSteerBias: 0,
    embarkedTrainHasUpcomingJunction: false,
    nearestBoopDog: null,
    onToggleRailElevatedLayer: noop,
    onConfirmRailGhost: noop,
    onRotateRailGhost: noop,
    onCancelRailGhost: noop,
    onEmbarkVehicle: noop,
    onEmbarkTrain: noop,
    onDisembarkTrain: noop,
    onCoupleTrain: noop,
    onDecoupleTrain: noop,
    onRefuelTrain: noop,
    onSetTrainSteerBias: noop,
    onInspectEmbarkedTrain: noop,
    onSetVehicleAutoFire: noop,
    onFireVehicleManual: noop,
    onDisembarkVehicle: noop,
    onClearCapytronWaypoints: noop,
    onBoopShooDog: noop,
    ...overrides,
  };
}

describe('UiMarkupContracts — TelemetryReadout (React 19 renderToStaticMarkup)', () => {
  it('renders immediate Orbit button in ufo_prompt during air_flight, toggles land-ufo-btn by ufoCanLandHere, and omits Boost', () => {
    const storeBlocked = createLiveTelemetryStore({
      ...DEFAULT_LIVE_TELEMETRY,
      mode: 'capytorio',
      ufoFlightPhase: 'air_flight',
      ufoCanLandHere: false,
      ufoCanEnterOrbit: true,
    });
    const blockedNoOrbitHtml = renderToStaticMarkup(
      React.createElement(TelemetryReadout, {
        variant: 'ufo_prompt',
        store: storeBlocked,
        activeMode: 'capytorio',
        onBoardUfo: noop,
        onLandUfo: noop,
      })
    );
    assert.equal(blockedNoOrbitHtml, '', 'ufo_prompt renders nothing when neither land nor orbit callback is available');

    const blockedWithOrbitHtml = renderToStaticMarkup(
      React.createElement(TelemetryReadout, {
        variant: 'ufo_prompt',
        store: storeBlocked,
        activeMode: 'capytorio',
        onBoardUfo: noop,
        onLandUfo: noop,
        onEnterOrbitFromUfo: noop,
      })
    );
    assert.equal(
      blockedWithOrbitHtml,
      '',
      'ufo_prompt must not render duplicate center Orbit button when landing is blocked'
    );

    const storeCanLand = createLiveTelemetryStore({
      ...DEFAULT_LIVE_TELEMETRY,
      mode: 'capytorio',
      ufoFlightPhase: 'air_flight',
      ufoCanLandHere: true,
      ufoCanEnterOrbit: true,
    });
    const landHtml = renderToStaticMarkup(
      React.createElement(TelemetryReadout, {
        variant: 'ufo_prompt',
        store: storeCanLand,
        activeMode: 'capytorio',
        onBoardUfo: noop,
        onLandUfo: noop,
        onEnterOrbitFromUfo: noop,
      })
    );
    assert.equal(landHtml.includes('data-testid="enter-orbit-ufo-prompt-btn"'), false);
    assert.ok(landHtml.includes('data-testid="land-ufo-btn"'));
    assert.equal(landHtml.includes('data-testid="ufo-boost-btn"'), false);
    assert.equal(landHtml.includes('Fly Over Dry Land to Land'), false);
    assert.equal(landHtml.includes('Tap Map to Fast-Travel'), false);
  });

  it('renders ufo_rail_actions with accessible Enter Orbit and Home controls', () => {
    const store = createLiveTelemetryStore({
      ...DEFAULT_LIVE_TELEMETRY,
      mode: 'capytorio',
      ufoFlightPhase: 'air_flight',
      ufoCanEnterOrbit: true,
    });
    const html = renderToStaticMarkup(
      React.createElement(TelemetryReadout, {
        variant: 'ufo_rail_actions',
        store,
        compact: false,
        onEnterOrbitFromUfo: noop,
        onFlyUfoHome: noop,
      })
    );
    assert.ok(html.includes('data-testid="enter-orbit-ufo-btn"'));
    assert.ok(html.includes('aria-label="Enter Orbit"'));
    assert.ok(html.includes('data-testid="ufo-fly-home-btn"'));
    assert.ok(html.includes('aria-label="Home"'));
    assert.equal(html.includes('Home (0,0)'), false);
  });

  it('renders live telemetry bar and active arcade combo HUD cleanly', () => {
    const store = createLiveTelemetryStore({
      ...DEFAULT_LIVE_TELEMETRY,
      primaryLabel: 'Sausage Body',
      primaryValue: '12.4m (6)',
      arcadeCombo: {
        active: true,
        count: 5,
        multiplier: 3,
        feverActive: true,
        timeRemainingSec: 4.5,
        maxWindowSec: 6.0,
        lastActionLabel: 'Yuzu Chomp!',
      },
    });
    const barHtml = renderToStaticMarkup(
      React.createElement(TelemetryReadout, {
        variant: 'bar',
        store,
        currentZoneTitle: 'Sanctuary',
      })
    );
    assert.ok(barHtml.includes('12.4m (6)'));

    const comboHtml = renderToStaticMarkup(
      React.createElement(TelemetryReadout, {
        variant: 'combo',
        store,
      })
    );
    assert.ok(comboHtml.includes('data-testid="arcade-combo-hud"'));
    assert.ok(comboHtml.includes('Yuzu Chomp!'));
  });
});

describe('UiMarkupContracts — CapyOrgansMenu (11 biological subsystems & ARIA)', () => {
  it('returns empty markup when closed, and renders header + all 11 subsystems when expanded', () => {
    const store = createLiveTelemetryStore({
      ...DEFAULT_LIVE_TELEMETRY,
      anatomyHeartBpm: 94,
    });

    const closedHtml = renderToStaticMarkup(
      React.createElement(CapyOrgansMenu, {
        open: false,
        expanded: false,
        pinnedExpanded: false,
        isExplorerActive: false,
        selectedSubsystem: 'overview',
        dragTool: 'orbit',
        telemetryStore: store,
        onToggleByName: noop,
        onTogglePinnedExpand: noop,
        onSelectSubsystem: noop,
        onChangeDragTool: noop,
        onResetView: noop,
        onExitExplorer: noop,
      })
    );
    assert.equal(closedHtml, '');

    const expandedHtml = renderToStaticMarkup(
      React.createElement(CapyOrgansMenu, {
        open: true,
        expanded: true,
        pinnedExpanded: true,
        isExplorerActive: true,
        selectedSubsystem: 'heart',
        dragTool: 'orbit',
        telemetryStore: store,
        onToggleByName: noop,
        onTogglePinnedExpand: noop,
        onSelectSubsystem: noop,
        onChangeDragTool: noop,
        onResetView: noop,
        onExitExplorer: noop,
      })
    );
    assert.ok(expandedHtml.includes('data-testid="capy-organs-menu"'));
    assert.ok(expandedHtml.includes('data-expanded="true"'));
    assert.ok(expandedHtml.includes('data-pinned="true"'));
    assert.ok(expandedHtml.includes('aria-label="Capybara Organs and Systems Dropdown"'));
    assert.ok(expandedHtml.includes('aria-expanded="true"'));
    assert.ok(expandedHtml.includes('aria-pressed="true"'));
    assert.ok(expandedHtml.includes('role="listbox"'));
    assert.ok(expandedHtml.includes('role="group"'));
    assert.ok(expandedHtml.includes('data-testid="organs-dropdown-toggle-btn"'));
    assert.ok(expandedHtml.includes('data-testid="organs-dropdown-chevron-btn"'));
    assert.ok(expandedHtml.includes('data-testid="anatomy-drag-orbit-btn"'));
    assert.ok(expandedHtml.includes('data-testid="anatomy-drag-pan-btn"'));
    assert.ok(expandedHtml.includes('data-testid="anatomy-reset-view-btn"'));
    assert.ok(expandedHtml.includes('data-testid="anatomy-exit-explorer-btn"'));
    assert.equal(
      expandedHtml.includes('grid-cols-2'),
      false,
      'CapyOrgansMenu must render a compact single-column dropdown list instead of a 2-column grid'
    );
    assert.ok(expandedHtml.includes('94'));
    for (const spec of ANATOMY_SUBSYSTEM_SPECS) {
      assert.ok(
        expandedHtml.includes(`organ-subsystem-${spec.id}`),
        `Expanded CapyOrgansMenu must expose testid for subsystem "${spec.id}"`
      );
      assert.ok(
        expandedHtml.includes(spec.shortLabel),
        `Expanded CapyOrgansMenu must render subsystem "${spec.shortLabel}"`
      );
    }
  });
});

describe('UiMarkupContracts — Capytorio Vehicle HUD, Remote View, Victory Banner & Sim Lab Director', () => {
  it('CapytorioVehicleHudBar renders Boop button when a dog is in range and never renders hidden weapon bar', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        CapytorioVehicleHudBar,
        buildBaseVehicleHudProps({
          nearestBoopDog: { dogId: 7, distTiles: 2.4, lx: 3, lz: 4 },
        })
      )
    );
    assert.ok(html.includes('data-testid="capytorio-boop-shoo-btn"'));
    assert.equal(html.includes('data-testid="capytorio-hero-weapon-bar"'), false);

    // Rail tool mode shows Ground/Elevated layer toggle
    const railHtml = renderToStaticMarkup(
      React.createElement(
        CapytorioVehicleHudBar,
        buildBaseVehicleHudProps({
          isRailToolActive: true,
          isRailTrackTool: true,
          railElevatedLayer: true,
          railPreviewSegments: 4,
        })
      )
    );
    assert.ok(railHtml.includes('Elevated'));
  });

  it('CapytorioRemoteViewBar hides legacy Remote View [M] chrome on physical surface and shows banner when remote-viewing', () => {
    const engine = new CapytorioFactoryEngine();
    const baseSnap = engine.getUiSnapshot();

    const physicalHtml = renderToStaticMarkup(
      React.createElement(CapytorioRemoteViewBar, {
        snap: baseSnap,
        onSelectSurface: noop,
        onExitRemoteView: noop,
      })
    );
    assert.equal(physicalHtml.includes('Remote View [M]'), false);
    assert.equal(physicalHtml.includes('data-testid="capytorio-remote-view-search-btn"'), false);

    const remoteSnap = {
      ...baseSnap,
      remoteView: {
        active: true,
        physicalSurfaceId: 'capys_world' as const,
        viewedSurfaceId: 'space_platform_1' as const,
        viewedSurfaceName: 'Capy Transport Ship',
        isViewingSpacePlatform: true,
        visitedPlanets: ['capys_world' as const, 'lava_world' as const],
        isActivelyRemoteViewing: true,
      },
      spacePlatforms: [
        {
          surfaceId: 'space_platform_1',
          name: 'Capy Transport Ship',
          locationPlanetId: 'capys_world' as const,
          destinationPlanetId: 'lava_world' as const,
          inTransit: true,
          transitProgress01: 0.18,
          routeDistanceKm: 15000,
          velocityKmPerSec: 379,
          thrustMn: 60,
          foundationCount: 754,
          solarPowerPct: 300,
          hubMachineId: 1,
          hubSlotCount: 59,
          orbitalRequests: [],
          schedule: [],
          scheduleIndex: 0,
          schedulePaused: false,
          scheduleWaitElapsedSec: 0,
          activeAsteroidCount: 4,
        },
      ],
    };
    const remoteHtml = renderToStaticMarkup(
      React.createElement(CapytorioRemoteViewBar, {
        snap: remoteSnap,
        onSelectSurface: noop,
        onExitRemoteView: noop,
      })
    );
    assert.ok(remoteHtml.length > 0, 'Active remote view must render remote surface banner');
    assert.ok(remoteHtml.includes('Capy Transport Ship'));
    assert.ok(remoteHtml.includes('data-testid="capytorio-remote-view-collapse-btn"'));
    assert.ok(
      remoteHtml.includes('Capys -&gt; Lava 18% (379 km/s)'),
      'Expanded remote menu must show friendly planet labels instead of raw capys_world IDs'
    );
    assert.equal(remoteHtml.includes('capys_world -&gt; lava_world'), false);

    const collapsedHtml = renderToStaticMarkup(
      React.createElement(CapytorioRemoteViewBar, {
        snap: remoteSnap,
        collapsed: true,
        onToggleCollapsed: noop,
        onSelectSurface: noop,
        onExitRemoteView: noop,
      })
    );
    assert.ok(collapsedHtml.includes('data-testid="capytorio-remote-view-pill"'));
    assert.ok(collapsedHtml.includes('data-testid="capytorio-remote-view-expand-btn"'));
    assert.ok(collapsedHtml.includes('data-testid="capytorio-remote-view-exit-btn"'));
    assert.ok(collapsedHtml.includes('Capy Transport Ship'));
    assert.ok(collapsedHtml.includes('18%'));
    assert.equal(collapsedHtml.includes('CapySol Planets'), false);
  });

  it('CapytorioVictoryBanner toggles visibility and exposes Booped Planet continuation CTA', () => {
    const hiddenHtml = renderToStaticMarkup(
      React.createElement(CapytorioVictoryBanner, {
        visible: false,
        onDismiss: noop,
      })
    );
    assert.equal(hiddenHtml, '');

    const visibleHtml = renderToStaticMarkup(
      React.createElement(CapytorioVictoryBanner, {
        visible: true,
        platformName: 'Capy Starhopper',
        shatteredDistanceKm: 120000,
        promethiumChunks: 42,
        onContinueShatteredPlanet: noop,
        onDismiss: noop,
      })
    );
    assert.ok(visibleHtml.includes('Capy Starhopper'));
    assert.ok(visibleHtml.includes('42'));
  });

  it('SimLabDirectorBar renders playback speed controls, live assertion count, and Tinker Mode state', () => {
    const snap: SimLabPlaybackSnapshot = {
      active: true,
      suiteId: 'factory-core',
      testId: 'factory-core::belt-test',
      slug: 'belt-test',
      displayTitle: 'Belt Transport & Insertion',
      rawTestName: 'Belt transport test',
      phase: 'simulating',
      paused: false,
      speed: 4,
      tinkerMode: true,
      playlistActive: true,
      playlistIndex: 1,
      playlistTotal: 5,
      hasPrev: true,
      hasNext: true,
      stepIndex: 12,
      totalSteps: 20,
      buildDone: 6,
      buildTotal: 8,
      simTicksDone: 40,
      simTicksTotal: 60,
      currentCaption: 'Placing electric mining drill at (4, 2)',
      outcome: 'passed',
      assertions: [
        {
          index: 1,
          op: 'equal',
          message: 'Iron plate delivered to chest',
          passed: true,
        },
      ],
      verifiedAssertionCount: 1,
      log: [],
    };
    const html = renderToStaticMarkup(
      React.createElement(SimLabDirectorBar, {
        snapshot: snap,
        onTogglePause: noop,
        onStepOnce: noop,
        onSkipToEnd: noop,
        onRestart: noop,
        onSetSpeed: noop,
        onPrevTest: noop,
        onNextTest: noop,
        onToggleTinker: noop,
        onFocusTile: noop,
        onOpenBrowser: noop,
        onExitSandbox: noop,
      })
    );
    assert.ok(html.includes('Belt Transport &amp; Insertion'));
    assert.ok(html.includes('4x'));
    assert.ok(html.includes('Tinker'));
  });
});

describe('UiMarkupContracts — CapytorioHud Assembling Machine Inspector', () => {
  it('places Factorio-style recipe overview and crafting flow near the top and hides all available recipes behind Change recipe', () => {
    const engine = new CapytorioFactoryEngine();
    engine.freeBuildMode = true;
    const placeRes = engine.placeMachine('assembling_machine_1', 6, 6, 0);
    assert.equal(placeRes.ok, true, 'assembling_machine_1 must place cleanly in Free Build');
    engine.setAssemblerRecipeAt(6, 6, 'transport_belt');
    engine.inspectTileAt(6, 6);
    const snap = engine.getUiSnapshot();
    assert.equal(snap.inspectedMachine?.type, 'assembler');

    const html = renderToStaticMarkup(
      React.createElement(CapytorioMachineInspectorModal, {
        snap,
        drawerTab: 'inspect',
        setDrawerTab: noop,
        luaCatalogInfo: getCapytorioLuaCatalogInfo(),
        inspectTapGuardRef: { current: { armed: false, openedAtMs: 0, hoverSuppressed: false } },
        assemblerSearchInputRef: { current: null },
        showSlotTooltip: noop,
        hideSlotTooltip: noop,
        handlePlaceMoreBuilding: noop,
        handleCraftMoreBuilding: noop,
        onOpenPedia: noop,
        onSelectTool: noop,
        onMineTileAt: noop,
        onMoveMachineAt: noop,
        onCollectAllOutputs: noop,
        onFuelGenerator: noop,
        onInsertInputs: noop,
        onTakeOutputs: noop,
        onRotateMachineAt: noop,
        onSelectAssemblerRecipe: noop,
        onCopyEntitySettings: noop,
        onPasteEntitySettings: noop,
        onSetSplitterConfig: noop,
        onSetInserterConfig: noop,
        onSetChestSlotLimit: noop,
      })
    );

    const overviewIdx = html.indexOf('data-testid="capytorio-assembler-recipe-overview"');
    const changeBtnIdx = html.indexOf('data-testid="capytorio-assembler-change-recipe-btn"');
    const flowIdx = html.indexOf('data-testid="capytorio-assembler-crafting-flow"');
    const integrityIdx = html.indexOf('Integrity:');
    const rotateBtnIdx = html.indexOf('data-testid="capytorio-inspect-rotate-btn"');

    assert.ok(overviewIdx > 0, 'Rendered assembler inspector must include top recipe overview');
    assert.ok(changeBtnIdx > overviewIdx, 'Change recipe button must render inside top overview');
    assert.ok(flowIdx > overviewIdx, 'Factorio crafting flow must render inside top overview');
    assert.ok(html.includes('Transport belt'), 'Active recipe name must appear in the top overview');
    assert.ok(html.includes('Change recipe'), 'Change recipe button label must be visible');
    assert.ok(html.includes('Ingredients'), 'Ingredients section must appear in crafting flow');
    assert.ok(html.includes('Products'), 'Products section must appear in crafting flow');
    assert.ok(
      overviewIdx < integrityIdx && integrityIdx < rotateBtnIdx,
      'Recipe overview must render near the top above Integrity and machine action buttons'
    );
    assert.equal(
      html.includes('data-testid="capytorio-assembler-recipe-picker"'),
      false,
      'Full recipe picker must NOT be visible before pressing Change recipe'
    );
    assert.equal(
      html.includes('data-testid="capytorio-assembler-recipe-transport_belt"'),
      false,
      'Available recipe grid tiles must NOT be visible on the initial assembler info page'
    );
    assert.equal(
      html.includes('data-testid="capytorio-assembler-search"'),
      false,
      'Recipe search input must stay hidden until Change recipe is pressed'
    );
  });

  it('shows No recipe selected instead of Wooden chest when an assembler has no recipeId and renders tutorialRecipeBypass recipes', () => {
    const engine = new CapytorioFactoryEngine();
    engine.freeBuildMode = false;
    engine.addPocketItem('assembling_machine_1', 2);
    const placeRes = engine.placeMachine('assembling_machine_1', 6, 6, 1);
    assert.equal(placeRes.ok, true);
    const asm = engine.getMachineAt(6, 6)!;

    // 1) Unset recipeId must render "No recipe selected" (never falsely show "Wooden chest")
    asm.recipeId = undefined;
    engine.inspectTileAt(6, 6);
    const unsetHtml = renderToStaticMarkup(
      React.createElement(CapytorioMachineInspectorModal, {
        snap: engine.getUiSnapshot(),
        drawerTab: 'inspect',
        setDrawerTab: noop,
        luaCatalogInfo: getCapytorioLuaCatalogInfo(),
        inspectTapGuardRef: { current: { armed: false, openedAtMs: 0, hoverSuppressed: false } },
        assemblerSearchInputRef: { current: null },
        showSlotTooltip: noop,
        hideSlotTooltip: noop,
        handlePlaceMoreBuilding: noop,
        handleCraftMoreBuilding: noop,
        onOpenPedia: noop,
        onSelectTool: noop,
        onMineTileAt: noop,
        onMoveMachineAt: noop,
        onCollectAllOutputs: noop,
        onFuelGenerator: noop,
        onInsertInputs: noop,
        onTakeOutputs: noop,
        onRotateMachineAt: noop,
        onSelectAssemblerRecipe: noop,
        onCopyEntitySettings: noop,
        onPasteEntitySettings: noop,
        onSetSplitterConfig: noop,
        onSetInserterConfig: noop,
        onSetChestSlotLimit: noop,
      })
    );
    assert.ok(
      unsetHtml.includes('No recipe selected'),
      'Assembler with undefined recipeId must render "No recipe selected"'
    );
    assert.equal(
      unsetHtml.includes('Wooden chest'),
      false,
      'Assembler with undefined recipeId must never falsely display "Wooden chest"'
    );

    // 2) Recipe assigned via tutorialRecipeBypass while tech is not unlocked must still display its true recipe
    asm.tutorialRecipeBypass = true;
    asm.recipeId = 'chemical_science_pack';
    const bypassHtml = renderToStaticMarkup(
      React.createElement(CapytorioMachineInspectorModal, {
        snap: engine.getUiSnapshot(),
        drawerTab: 'inspect',
        setDrawerTab: noop,
        luaCatalogInfo: getCapytorioLuaCatalogInfo(),
        inspectTapGuardRef: { current: { armed: false, openedAtMs: 0, hoverSuppressed: false } },
        assemblerSearchInputRef: { current: null },
        showSlotTooltip: noop,
        hideSlotTooltip: noop,
        handlePlaceMoreBuilding: noop,
        handleCraftMoreBuilding: noop,
        onOpenPedia: noop,
        onSelectTool: noop,
        onMineTileAt: noop,
        onMoveMachineAt: noop,
        onCollectAllOutputs: noop,
        onFuelGenerator: noop,
        onInsertInputs: noop,
        onTakeOutputs: noop,
        onRotateMachineAt: noop,
        onSelectAssemblerRecipe: noop,
        onCopyEntitySettings: noop,
        onPasteEntitySettings: noop,
        onSetSplitterConfig: noop,
        onSetInserterConfig: noop,
        onSetChestSlotLimit: noop,
      })
    );
    assert.ok(
      bypassHtml.includes('Chemical science pack'),
      'Assembler with tutorialRecipeBypass recipe must display its actual recipe name'
    );
    assert.equal(
      bypassHtml.includes('Wooden chest'),
      false,
      'Assembler with tutorialRecipeBypass recipe must never fall back to Wooden chest'
    );
  });
});

function buildBaseDirectorSnapshot(
  overrides: Partial<StarterTutorialSnapshot> = {}
): StarterTutorialSnapshot {
  return {
    tutorialId: 'starter_factory',
    status: 'running',
    speed: 1,
    phaseIndex: 0,
    phaseCount: 4,
    phaseTitle: 'Test Phase',
    phaseSummary: 'Verify tutorial markup contracts.',
    phaseTitles: ['Test Phase'],
    actionDetail: 'Building test bay...',
    actionThought: 'Checking accessible markup and live telemetry.',
    progress01: 0.4,
    machinesCrafted: 5,
    machinesFromUfo: 0,
    machinesPlaced: 12,
    oreHandMined: 0,
    production: {
      ironGear: 4,
      transportBelt: 6,
      inserter: 3,
      stoneBrick: 2,
    },
    blockedReason: null,
    targetBeacon: null,
    canUndoStep: false,
    nextUndoStepLabel: null,
    ...overrides,
  };
}

function renderDirectorBar(
  snapshot: StarterTutorialSnapshot,
  extraProps: Partial<CapytorioTutorialDirectorBarProps> = {}
): string {
  return renderToStaticMarkup(
    React.createElement(CapytorioTutorialDirectorBar, {
      snapshot,
      onPause: noop,
      onResume: noop,
      onSetSpeed: noop,
      onTakeOver: noop,
      onOpenTechDrawer: noop,
      onQueueMilitaryPrereqs: noop,
      ...extraProps,
    })
  );
}

describe('UiMarkupContracts — CapytorioTutorialDirectorBar', () => {
  it('classifies all 10 CapytorioAutopilotTutorialKind values and undefined via isScienceAutopilotTutorialId', () => {
    const scienceIds: CapytorioAutopilotTutorialKind[] = [
      'science_factory',
      'red_science',
      'green_science',
      'military_science',
      'blue_science',
      'purple_science',
      'yellow_science',
      'space_science',
    ];
    for (const id of scienceIds) {
      assert.equal(isScienceAutopilotTutorialId(id), true, `${id} must be recognized as a science tutorial`);
    }
    assert.equal(isScienceAutopilotTutorialId('starter_factory'), false);
    assert.equal(isScienceAutopilotTutorialId('coal_power'), false);
    assert.equal(isScienceAutopilotTutorialId('logistics_network'), false);
    assert.equal(isScienceAutopilotTutorialId('rail_network'), false);
    assert.equal(isScienceAutopilotTutorialId('nuclear_power'), false);
    assert.equal(isScienceAutopilotTutorialId('bio_world'), false);
    assert.equal(isScienceAutopilotTutorialId(undefined), false);

    assert.equal(isSystemsAutopilotTutorialId('logistics_network'), true);
    assert.equal(isSystemsAutopilotTutorialId('rail_network'), true);
    assert.equal(isSystemsAutopilotTutorialId('nuclear_power'), true);
    assert.equal(isSystemsAutopilotTutorialId('bio_world'), false);
    assert.equal(isSystemsAutopilotTutorialId('starter_factory'), false);
    assert.equal(isSystemsAutopilotTutorialId('space_science'), false);
    assert.equal(isSystemsAutopilotTutorialId(undefined), false);

    assert.equal(isBioWorldAutopilotTutorialId('bio_world'), true);
    assert.equal(isBioWorldAutopilotTutorialId('starter_factory'), false);
    assert.equal(isBioWorldAutopilotTutorialId('logistics_network'), false);
    assert.equal(isBioWorldAutopilotTutorialId(undefined), false);
  });

  it('Wave B: renders Next #N+1 campaign chaining CTA beside Keep Playing on completed steps 1..17 and omits it on #18 and non-campaign tutorials', () => {
    const html1 = renderDirectorBar(
      buildBaseDirectorSnapshot({ tutorialId: 'starter_factory', status: 'completed' }),
      { onStartNextTutorial: noop }
    );
    assert.ok(html1.includes('data-testid="autopilot-next-campaign-btn"'), 'Completed #1 must render Next CTA');
    assert.ok(html1.includes('Next: #2'), 'Completed #1 must chain to #2 Coal Power');

    const html12 = renderDirectorBar(
      buildBaseDirectorSnapshot({ tutorialId: 'space_science', status: 'completed' }),
      { onStartNextTutorial: noop }
    );
    assert.ok(
      html12.includes('Next: #13 Space Platform Transport Ship'),
      'Completed #12 Space Science must chain to #13 Space Platform Transport Ship'
    );

    const html17 = renderDirectorBar(
      buildBaseDirectorSnapshot({ tutorialId: 'penguin_world', status: 'completed' }),
      { onStartNextTutorial: noop }
    );
    assert.ok(html17.includes('Next: #18'), 'Completed #17 Penguin World must chain to #18 Booped Planet');

    const html18 = renderDirectorBar(
      buildBaseDirectorSnapshot({ tutorialId: 'booped_planet', status: 'completed' }),
      { onStartNextTutorial: noop }
    );
    assert.equal(
      html18.includes('data-testid="autopilot-next-campaign-btn"'),
      false,
      'Completed #18 Booped Planet finale must not render a Next CTA'
    );

    const htmlBio = renderDirectorBar(
      buildBaseDirectorSnapshot({ tutorialId: 'bio_world', status: 'completed' }),
      { onStartNextTutorial: noop }
    );
    assert.equal(
      htmlBio.includes('data-testid="autopilot-next-campaign-btn"'),
      false,
      'Non-campaign bio_world tutorial must not render a Next CTA'
    );
  });

  it('renders autopilot-bio-strip and hides starter output strip for bio_world tutorial', () => {
    const html = renderDirectorBar(
      buildBaseDirectorSnapshot({
        tutorialId: 'bio_world',
        phaseCount: 4,
        phaseTitle: 'Tether Sausage-Dog Miner',
        bioWorld: {
          beeJobsCompleted: 1,
          staffedWorkshops: 1,
          workshopProducedGears: 3,
          hiveHoneyLevel: 44,
          pollinatedFruitCount: 2,
          tetheredMiners: 1,
          beltOreDelivered: 4,
        },
      })
    );
    assert.ok(html.includes('data-testid="autopilot-bio-strip"'));
    assert.ok(html.includes('Bees 1'));
    assert.ok(html.includes('Workshop 3g'));
    assert.ok(html.includes('Honey 44'));
    assert.ok(html.includes('Fruit 2'));
    assert.ok(html.includes('Miner 4 ore'));
    assert.ok(html.includes('aria-label="Living Bio-World Tutorial Autopilot"'));
    assert.ok(html.includes('aria-label="Close Living Bio-World Tutorial"'));
    assert.equal(html.includes('data-testid="autopilot-output-strip"'), false);
  });

  it('renders autopilot-science-strip with all 7 pack badges and hides starter output strip across all 8 science tutorial IDs', () => {
    const scienceIds: CapytorioAutopilotTutorialKind[] = [
      'science_factory',
      'red_science',
      'green_science',
      'military_science',
      'blue_science',
      'purple_science',
      'yellow_science',
      'space_science',
    ];

    for (const tutorialId of scienceIds) {
      const html = renderDirectorBar(
        buildBaseDirectorSnapshot({
          tutorialId,
          science: {
            stage: 'space_science_wing',
            adoptedStarter: true,
            redInLabs: 10,
            greenInLabs: 8,
            militaryInLabs: 4,
            blueInLabs: 6,
            purpleInLabs: 5,
            yellowInLabs: 3,
            spaceInLabs: 2,
            poweredLabs: 4,
            totalLabs: 4,
            awaitingMilitaryTech: false,
            activeTechGateStage: 'none',
            autoQueuePrereqsActive: false,
            militaryPrereqs: [],
            pendingPrereqs: [],
          },
        })
      );

      assert.ok(
        html.includes('data-testid="autopilot-science-strip"'),
        `${tutorialId} must render autopilot-science-strip`
      );
      assert.equal(
        html.includes('data-testid="autopilot-output-strip"'),
        false,
        `${tutorialId} must NOT render starter autopilot-output-strip`
      );
      assert.equal(
        html.includes('aria-label="Smart Starter Factory Tutorial Autopilot"'),
        false,
        `${tutorialId} must not fall back to Starter Factory aria-label`
      );
      for (const expectedText of [
        'Red 10',
        'Green 8',
        'Mil 4',
        'Blue 6',
        'Purple 5',
        'Yellow 3',
        'Space 2',
        'Labs 4/4',
      ]) {
        assert.ok(html.includes(expectedText), `${tutorialId} must render "${expectedText}"`);
      }
      assert.ok(html.includes('text-purple-300'), `${tutorialId} must highlight Purple pack > 0`);
      assert.ok(html.includes('text-yellow-300'), `${tutorialId} must highlight Yellow pack > 0`);
      assert.ok(html.includes('text-zinc-100'), `${tutorialId} must highlight Space pack > 0`);
      assert.equal(
        html.includes('data-testid="autopilot-science-tech-gate"'),
        false,
        `${tutorialId} must hide tech gate when awaitingMilitaryTech is false`
      );
    }
  });

  it('renders Starter imports granted badge in planet telemetry strip only when seededImports is present (T-3)', () => {
    const htmlWithImports = renderDirectorBar(
      buildBaseDirectorSnapshot({
        tutorialId: 'penguin_world',
        planet: {
          planetId: 'penguin_world',
          awaitingTech: false,
          sciencePackLabel: 'Cryogenic',
          sciencePackCount: 0,
          frozenMachineCount: 0,
          fusionOutputMw: 50,
          seededImports: { holmium_plate: 20, lithium_plate: 10 },
        },
      })
    );
    assert.ok(
      htmlWithImports.includes('data-testid="autopilot-planet-seeded-imports-badge"'),
      'Expected seeded imports badge when planet telemetry includes seededImports'
    );
    assert.ok(htmlWithImports.includes('Starter imports granted'));
    assert.ok(htmlWithImports.includes('holmium plate x20'));

    const htmlWithoutImports = renderDirectorBar(
      buildBaseDirectorSnapshot({
        tutorialId: 'lava_world',
        planet: {
          planetId: 'lava_world',
          awaitingTech: false,
          sciencePackLabel: 'Metallurgic',
          sciencePackCount: 1,
          solarPct: 400,
        },
      })
    );
    assert.equal(
      htmlWithoutImports.includes('data-testid="autopilot-planet-seeded-imports-badge"'),
      false,
      'Must not render seeded imports badge when no starter imports were granted'
    );
  });

  it('never renders obsolete tech-gate banners, Crafted 0 readout, or backdrop-blur, and supports expanded/minimised toggle + UFO transit Skip Flight', () => {
    const cases: Array<{
      tutorialId: CapytorioAutopilotTutorialKind;
      stage: 'await_purple_science_tech' | 'await_yellow_science_tech' | 'await_space_science_tech';
      gateStage: 'production_science' | 'utility_science' | 'space_science';
      gateTitle: string;
    }> = [
      {
        tutorialId: 'purple_science',
        stage: 'await_purple_science_tech',
        gateStage: 'production_science',
        gateTitle: 'Production Science',
      },
      {
        tutorialId: 'yellow_science',
        stage: 'await_yellow_science_tech',
        gateStage: 'utility_science',
        gateTitle: 'Utility Science',
      },
      {
        tutorialId: 'space_science',
        stage: 'await_space_science_tech',
        gateStage: 'space_science',
        gateTitle: 'Space Science',
      },
    ];

    for (const tc of cases) {
      const html = renderDirectorBar(
        buildBaseDirectorSnapshot({
          tutorialId: tc.tutorialId,
          science: {
            stage: tc.stage,
            adoptedStarter: true,
            redInLabs: 0,
            greenInLabs: 0,
            militaryInLabs: 0,
            blueInLabs: 0,
            purpleInLabs: 0,
            yellowInLabs: 0,
            spaceInLabs: 0,
            poweredLabs: 4,
            totalLabs: 4,
            awaitingMilitaryTech: true,
            activeTechGateStage: tc.gateStage,
            activeTechGateTitle: tc.gateTitle,
            autoQueuePrereqsActive: false,
            militaryPrereqs: [],
            pendingPrereqs: [],
          },
        })
      );
      assert.equal(html.includes('data-testid="autopilot-science-tech-gate"'), false);
      assert.equal(html.includes('Crafted'), false, 'Crafted 0 readout must not be rendered');
      assert.equal(html.includes('backdrop-blur'), false, 'DirectorBar must use matte surfaces without backdrop-blur');
      assert.ok(html.includes('data-testid="tutorial-minimise-btn"'), 'Expanded DirectorBar must include manual minimise button');
    }

    // Minimised state collapses cleanly to a compact single-row bar with Expand button
    const minHtml = renderDirectorBar(
      buildBaseDirectorSnapshot({
        tutorialId: 'starter_factory',
        progress01: 0.42,
      }),
      { initialMinimised: true }
    );
    assert.ok(minHtml.includes('data-testid="tutorial-director-minimised"'));
    assert.ok(minHtml.includes('data-testid="tutorial-expand-btn"'));
    assert.ok(minHtml.includes('42%'));
    assert.equal(minHtml.includes('data-testid="autopilot-output-strip"'), false);
    assert.equal(minHtml.includes('backdrop-blur'), false);

    // UFO transit snapshot renders Skip Flight button in both expanded and minimised views
    const transitSnap = buildBaseDirectorSnapshot({
      tutorialId: 'lava_world',
      phaseTitle: 'Travel to Lava World',
      actionDetail: 'Flying UFO across interplanetary space to Lava World...',
      transit: {
        stage: 'flying_to_planet',
        targetPlanetId: 'lava_world',
        targetPlanetName: 'Lava World',
      },
    });
    const expandedTransitHtml = renderDirectorBar(transitSnap, { onSkipTransit: noop });
    assert.ok(expandedTransitHtml.includes('data-testid="tutorial-skip-flight-btn"'));
    assert.ok(expandedTransitHtml.includes('UFO Transit'));
    assert.ok(expandedTransitHtml.includes('Travel to Lava World'));

    const minimisedTransitHtml = renderDirectorBar(transitSnap, {
      initialMinimised: true,
      onSkipTransit: noop,
    });
    assert.ok(minimisedTransitHtml.includes('data-testid="tutorial-director-minimised"'));
    assert.ok(minimisedTransitHtml.includes('data-testid="tutorial-skip-flight-btn"'));
  });

  it('preserves starter_factory, coal_power, and idle rendering behavior', () => {
    const starterHtml = renderDirectorBar(buildBaseDirectorSnapshot({ tutorialId: 'starter_factory' }));
    assert.ok(starterHtml.includes('data-testid="autopilot-output-strip"'));
    assert.equal(starterHtml.includes('data-testid="autopilot-science-strip"'), false);
    assert.ok(starterHtml.includes('aria-label="Smart Starter Factory Tutorial Autopilot"'));
    assert.ok(starterHtml.includes('aria-label="Close Starter Factory Tutorial"'));

    const coalHtml = renderDirectorBar(
      buildBaseDirectorSnapshot({
        tutorialId: 'coal_power',
        coalPower: {
          mode: 'build_new',
          waterFlowPerSec: 120,
          steamTempC: 165,
          steamPowerKw: 1800,
          steamCapacityKw: 3600,
          coalDrillsActive: 6,
          coalDrillsTotal: 6,
          gridLinked: true,
          adoptedWaterNetwork: false,
        },
      })
    );
    assert.ok(coalHtml.includes('data-testid="autopilot-coal-power-strip"'));
    assert.equal(coalHtml.includes('data-testid="autopilot-science-strip"'), false);
    assert.ok(coalHtml.includes('aria-label="Coal Power Plant Tutorial Autopilot"'));
    assert.ok(coalHtml.includes('aria-label="Close Coal Power Tutorial"'));

    const idleHtml = renderDirectorBar(buildBaseDirectorSnapshot({ status: 'idle' }));
    assert.equal(idleHtml, '');
  });

  it('renders dedicated systems telemetry without leaking starter output strip or tech gates across logistics_network, rail_network, and nuclear_power', () => {
    const logisticsHtml = renderDirectorBar(
      buildBaseDirectorSnapshot({
        tutorialId: 'logistics_network',
        status: 'completed',
        phaseIndex: 3,
        systems: {
          kind: 'logistics_network',
          awaitingTech: false,
          beeportCount: 1,
          foragerBees: 10,
          workerBees: 5,
          deliveredItems: 20,
        },
      })
    );
    assert.ok(logisticsHtml.includes('aria-label="Beeport Logistics Tutorial Autopilot"'));
    assert.ok(logisticsHtml.includes('aria-label="Close Beeport Logistics Tutorial"'));
    assert.ok(logisticsHtml.includes('data-testid="autopilot-systems-strip"'));
    assert.ok(logisticsHtml.includes('Beeports 1') && logisticsHtml.includes('Delivered 20'));
    assert.equal(logisticsHtml.includes('data-testid="autopilot-output-strip"'), false);

    const railHtml = renderDirectorBar(
      buildBaseDirectorSnapshot({
        tutorialId: 'rail_network',
        status: 'running',
        phaseIndex: 4,
        systems: {
          kind: 'rail_network',
          awaitingTech: false,
          railSegmentCount: 34,
          signalBlockCount: 2,
          trainCount: 1,
          unloadedOre: 24,
        },
      })
    );
    assert.ok(railHtml.includes('aria-label="Trains &amp; Rail Tutorial Autopilot"'));
    assert.ok(railHtml.includes('aria-label="Close Trains &amp; Rail Tutorial"'));
    assert.ok(railHtml.includes('data-testid="autopilot-systems-strip"'));
    assert.equal(railHtml.includes('data-testid="autopilot-systems-tech-gate"'), false);
    assert.ok(railHtml.includes('Rails 34') && railHtml.includes('Blocks 2') && railHtml.includes('Unloaded 24'));
    assert.equal(railHtml.includes('data-testid="autopilot-output-strip"'), false);

    const nuclearHtml = renderDirectorBar(
      buildBaseDirectorSnapshot({
        tutorialId: 'nuclear_power',
        status: 'running',
        phaseIndex: 4,
        systems: {
          kind: 'nuclear_power',
          awaitingTech: false,
          reactorCount: 2,
          maxNeighborBonus: 1,
          reactorTempC: 540,
          turbinePowerMw: 11.6,
        },
      })
    );
    assert.ok(nuclearHtml.includes('aria-label="Nuclear Power Tutorial Autopilot"'));
    assert.ok(nuclearHtml.includes('aria-label="Close Nuclear Power Tutorial"'));
    assert.ok(nuclearHtml.includes('Reactors 2') && nuclearHtml.includes('Bonus +100%') && nuclearHtml.includes('11.6 MW'));
    assert.equal(nuclearHtml.includes('data-testid="autopilot-output-strip"'), false);

    // Blocked systems snapshot must suppress systems telemetry
    const blockedNuclearHtml = renderDirectorBar(
      buildBaseDirectorSnapshot({
        tutorialId: 'nuclear_power',
        status: 'blocked',
        blockedReason: 'No reachable water shoreline',
        systems: {
          kind: 'nuclear_power',
          awaitingTech: false,
          reactorCount: 0,
        },
      })
    );
    assert.equal(blockedNuclearHtml.includes('data-testid="autopilot-systems-strip"'), false);
    assert.equal(blockedNuclearHtml.includes('data-testid="autopilot-systems-tech-gate"'), false);
    assert.ok(blockedNuclearHtml.includes('Paused · Map Issue'));
  });

  it('classifies planet and spaceship tutorial IDs and renders DirectorBar planet/spaceship strips without tech gates', () => {
    const allKinds: CapytorioAutopilotTutorialKind[] = [
      'starter_factory',
      'coal_power',
      'science_factory',
      'red_science',
      'green_science',
      'military_science',
      'blue_science',
      'purple_science',
      'yellow_science',
      'space_science',
      'logistics_network',
      'rail_network',
      'nuclear_power',
      'lava_world',
      'zappy_world',
      'swamp_world',
      'penguin_world',
      'space_ship',
      'booped_planet',
      'bio_world',
    ];
    for (const id of allKinds) {
      assert.equal(isValidCapytorioAutopilotTutorialKind(id), true);
      const expectPlanet =
        id === 'lava_world' || id === 'zappy_world' || id === 'swamp_world' || id === 'penguin_world';
      const expectShip = id === 'space_ship' || id === 'booped_planet';
      assert.equal(isPlanetAutopilotTutorialId(id), expectPlanet, `isPlanet(${id})`);
      assert.equal(isSpaceShipAutopilotTutorialId(id), expectShip, `isSpaceShip(${id})`);
    }
    assert.equal(isPlanetAutopilotTutorialId(undefined), false);
    assert.equal(isSpaceShipAutopilotTutorialId(undefined), false);
    assert.equal(isValidCapytorioAutopilotTutorialKind('capytorio_nonexistent_autopilot'), false);

    // 1. All 4 Planet tutorials render autopilot-planet-strip with planet-specific badges & zero tech-gate or starter-output leak
    const planetCases = [
      {
        tutorialId: 'lava_world' as const,
        aria: 'Lava World Tutorial Autopilot',
        close: 'Close Lava World Tutorial',
        planet: {
          planetId: 'lava_world' as const,
          awaitingTech: false,
          sciencePackLabel: 'Metallurgic',
          sciencePackCount: 12,
          solarPct: 400,
          powerEfficiencyPct: 100,
          foundryCount: 4,
        },
        expectTokens: ['Metallurgic 12', 'Solar 400%', 'Power 100%', 'Foundries 4'],
      },
      {
        tutorialId: 'zappy_world' as const,
        aria: 'Zappy World Tutorial Autopilot',
        close: 'Close Zappy World Tutorial',
        planet: {
          planetId: 'zappy_world' as const,
          awaitingTech: false,
          sciencePackLabel: 'Electromagnetic',
          sciencePackCount: 8,
          solarPct: 20,
          lightningProtectedPct: 100,
          stormActive: true,
        },
        expectTokens: ['Electromagnetic 8', 'Solar 20%', 'Shield 100%', 'Storm'],
      },
      {
        tutorialId: 'swamp_world' as const,
        aria: 'Swamp World Tutorial Autopilot',
        close: 'Close Swamp World Tutorial',
        planet: {
          planetId: 'swamp_world' as const,
          awaitingTech: false,
          sciencePackLabel: 'Agricultural',
          sciencePackCount: 5,
          biochamberCount: 6,
          spoilagePurgedCount: 42,
        },
        expectTokens: ['Agricultural 5', 'Biochambers 6', 'Purged 42'],
      },
      {
        tutorialId: 'penguin_world' as const,
        aria: 'Penguin World Tutorial Autopilot',
        close: 'Close Penguin World Tutorial',
        planet: {
          planetId: 'penguin_world' as const,
          awaitingTech: false,
          sciencePackLabel: 'Cryogenic',
          sciencePackCount: 4,
          solarPct: 1,
          frozenMachineCount: 0,
          fusionOutputMw: 50.0,
        },
        expectTokens: ['Cryogenic 4', 'Solar 1%', 'Frozen 0', 'Fusion 50.0 MW'],
      },
    ];

    for (const c of planetCases) {
      const html = renderDirectorBar(
        buildBaseDirectorSnapshot({
          tutorialId: c.tutorialId,
          status: 'running',
          phaseIndex: 4,
          planet: c.planet,
        })
      );
      assert.ok(html.includes(`aria-label="${c.aria}"`), `Missing aria-label for ${c.tutorialId}`);
      assert.ok(html.includes(`aria-label="${c.close}"`), `Missing close label for ${c.tutorialId}`);
      assert.ok(html.includes('data-testid="autopilot-planet-strip"'), `Missing planet strip for ${c.tutorialId}`);
      assert.equal(html.includes('data-testid="autopilot-planet-tech-gate"'), false);
      assert.equal(html.includes('data-testid="autopilot-output-strip"'), false, `${c.tutorialId} must never leak starter output strip`);
      for (const token of c.expectTokens) {
        assert.ok(html.includes(token), `Expected "${token}" in ${c.tutorialId} DirectorBar HTML`);
      }
    }

    // Blocked planet snapshot suppresses planet strip
    const blockedPlanetHtml = renderDirectorBar(
      buildBaseDirectorSnapshot({
        tutorialId: 'lava_world',
        status: 'blocked',
        blockedReason: 'Wrong surface',
        planet: {
          planetId: 'lava_world',
          awaitingTech: false,
          sciencePackLabel: 'Metallurgic',
          sciencePackCount: 0,
        },
      })
    );
    assert.equal(blockedPlanetHtml.includes('data-testid="autopilot-planet-strip"'), false);
    assert.equal(blockedPlanetHtml.includes('data-testid="autopilot-planet-tech-gate"'), false);
    assert.ok(blockedPlanetHtml.includes('Paused · Map Issue'));

    // 2. Space Ship & Booped Planet Endgame tutorials render autopilot-spaceship-strip (orbiting & in-transit) without tech gate
    const shipTransitHtml = renderDirectorBar(
      buildBaseDirectorSnapshot({
        tutorialId: 'space_ship',
        status: 'running',
        phaseIndex: 4,
        spaceShip: {
          awaitingTech: false,
          platformId: 'space_platform_2',
          platformName: 'Capy Transport Ship',
          foundationCount: 168,
          solarPowerPct: 450,
          thrusterCount: 2,
          turretCount: 4,
          locationLabel: 'Capys World',
          destinationLabel: 'Lava World',
          inTransit: true,
          transitProgressPct: 52,
          velocityKmPerSec: 185,
          scheduleStops: 2,
        },
      })
    );
    assert.ok(shipTransitHtml.includes('aria-label="Space Platform Transport Ship Tutorial Autopilot"'));
    assert.ok(shipTransitHtml.includes('aria-label="Close Space Platform Transport Ship Tutorial"'));
    assert.ok(shipTransitHtml.includes('data-testid="autopilot-spaceship-strip"'));
    assert.equal(shipTransitHtml.includes('data-testid="autopilot-spaceship-tech-gate"'), false);
    assert.ok(shipTransitHtml.includes('Hull 168'));
    assert.ok(shipTransitHtml.includes('Solar 450%'));
    assert.ok(shipTransitHtml.includes('Thrusters 2'));
    assert.ok(shipTransitHtml.includes('Turrets 4'));
    assert.ok(shipTransitHtml.includes('In Transit 52% · 185 km/s'));
    assert.ok(shipTransitHtml.includes('Stops 2'));
    assert.equal(shipTransitHtml.includes('data-testid="autopilot-output-strip"'), false);

    const endgameTransitHtml = renderDirectorBar(
      buildBaseDirectorSnapshot({
        tutorialId: 'booped_planet',
        status: 'running',
        phaseIndex: 3,
        spaceShip: {
          awaitingTech: false,
          platformId: 'space_platform_3',
          platformName: 'Capy Promethium Flagship',
          foundationCount: 380,
          solarPowerPct: 1,
          thrusterCount: 3,
          turretCount: 6,
          locationLabel: 'Solar System Edge',
          destinationLabel: 'Booped Planet',
          inTransit: true,
          transitProgressPct: 8,
          velocityKmPerSec: 450,
          scheduleStops: 4,
        },
      })
    );
    assert.ok(endgameTransitHtml.includes('aria-label="Booped Planet Promethium Endgame Tutorial Autopilot"'));
    assert.ok(endgameTransitHtml.includes('aria-label="Close Booped Planet Promethium Endgame Tutorial"'));
    assert.ok(endgameTransitHtml.includes('data-testid="autopilot-spaceship-strip"'));
    assert.ok(endgameTransitHtml.includes('Thrusters 3'));
    assert.ok(endgameTransitHtml.includes('Turrets 6'));

    const shipOrbitHtml = renderDirectorBar(
      buildBaseDirectorSnapshot({
        tutorialId: 'space_ship',
        status: 'running',
        phaseIndex: 2,
        spaceShip: {
          awaitingTech: false,
          foundationCount: 120,
          solarPowerPct: 300,
          thrusterCount: 2,
          turretCount: 2,
          locationLabel: 'Capys World',
          inTransit: false,
          transitProgressPct: 0,
          velocityKmPerSec: 0,
          scheduleStops: 0,
        },
      })
    );
    assert.ok(shipOrbitHtml.includes('Orbit: Capys World'));
    assert.equal(shipOrbitHtml.includes('data-testid="autopilot-spaceship-tech-gate"'), false);

    const blockedShipHtml = renderDirectorBar(
      buildBaseDirectorSnapshot({
        tutorialId: 'space_ship',
        status: 'blocked',
        blockedReason: 'Space tier unavailable',
        spaceShip: {
          awaitingTech: false,
          foundationCount: 0,
          solarPowerPct: 300,
          thrusterCount: 0,
          turretCount: 0,
          locationLabel: 'Capys World',
          inTransit: false,
          transitProgressPct: 0,
          velocityKmPerSec: 0,
          scheduleStops: 0,
        },
      })
    );
    assert.equal(blockedShipHtml.includes('data-testid="autopilot-spaceship-strip"'), false);
    assert.equal(blockedShipHtml.includes('data-testid="autopilot-spaceship-tech-gate"'), false);
    assert.ok(blockedShipHtml.includes('Paused · Map Issue'));
  });

  it('renders Capypedia Capytorio Tutorials grouped into 5 progression sections with preserved test IDs', () => {
    const html = renderToStaticMarkup(
      React.createElement(CapytorioPediaView, {
        entryId: CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID,
        onNavigateEntry: noop,
        onClose: noop,
        onStartTutorial: noop,
      })
    );
    assert.ok(html.includes('data-testid="about-tutorials-list"'));
    assert.ok(html.includes('data-testid="tutorial-group-foundations"'));
    assert.ok(html.includes('data-testid="tutorial-group-science"'));
    assert.ok(html.includes('data-testid="tutorial-group-systems"'));
    assert.ok(html.includes('data-testid="tutorial-group-planets"'));
    assert.ok(html.includes('data-testid="tutorial-group-bio"'));
    assert.ok(html.includes('data-testid="start-tutorial-capytorio_starter_autopilot"'));
    assert.ok(html.includes('data-testid="start-tutorial-capytorio_lava_world_autopilot"'));
    assert.ok(html.includes('data-testid="start-tutorial-capytorio_booped_planet_autopilot"'));
    assert.ok(html.includes('data-testid="start-tutorial-capytorio_bio_world_autopilot"'));
    assert.ok(html.includes('data-testid="tutorial-campaign-order-1"'));
    assert.ok(html.includes('data-testid="tutorial-campaign-order-18"'));
  });
});

describe('UiMarkupContracts — CapytorioUiStore (U-2)', () => {
  it('short-circuits identical publishes, caches unchanged derived slices, and renders CapytorioHud from store', () => {
    const engine = new CapytorioFactoryEngine();
    engine.resetToBlankStarterField();
    const snapA = engine.getUiSnapshot();
    const store = createCapytorioUiStore(snapA);

    let notifications = 0;
    const unsub = store.subscribe(() => {
      notifications++;
    });

    // Identical reference publish is a no-op
    store.publish(snapA);
    assert.equal(notifications, 0, 'Publishing the exact same snapshot ref must not notify');

    // Derived slice getter preserves referential stability when slice fields stay identical
    const getTechSlice = createCapytorioSliceGetter(
      store,
      (s) => ({
        isTrigger: Boolean(s?.activeTechIsTrigger),
        pct: Math.round((s?.activeTechProgress ?? 0) * 100),
      }),
      (a, b) => a.isTrigger === b.isTrigger && a.pct === b.pct
    );
    const slice1 = getTechSlice();
    const snapB = { ...snapA, machineCount: snapA.machineCount + 1 };
    store.publish(snapB);
    assert.equal(notifications, 1);
    const slice2 = getTechSlice();
    assert.strictEqual(
      slice2,
      slice1,
      'Unchanged slice fields across new snapshot references must preserve referential stability'
    );

    // Changing a watched slice field produces a new slice object
    const snapC = { ...snapB, activeTechProgress: 0.42 };
    store.publish(snapC);
    const slice3 = getTechSlice();
    assert.notStrictEqual(slice3, slice1);
    assert.equal(slice3.pct, 42);
    unsub();

    // Store-backed CapytorioHud renders cleanly without legacy snap prop
    const asyncImportNoop = async () => ({
      ok: false,
      kind: 'blueprint' as const,
      label: '',
      blueprints: [],
      importedEntityCount: 0,
      skippedEntities: [],
      skippedTotalCount: 0,
      addedIds: [],
    });
    const asyncExportNoop = async () => ({
      ok: false,
      label: '',
      encoded: '',
      entityCount: 0,
    });
    const asyncBookExportNoop = async () => ({
      ok: false,
      label: '',
      encoded: '',
      blueprintCount: 0,
      entityCount: 0,
    });
    const storeHtml = renderToStaticMarkup(
      React.createElement(CapytorioHud, {
        capytorioUiStore: store,
        isTopBarVisible: true,
        onToggleTopBar: noop,
        onOpenSettings: noop,
        pointerHoverActive: false,
        drawerTab: 'none',
        setDrawerTab: noop,
        craftGroup: 'logistics',
        setCraftGroup: noop,
        selectedCraftRecipeId: 'transport_belt',
        setSelectedCraftRecipeId: noop,
        luaCatalogInfo: getCapytorioLuaCatalogInfo(),
        setLuaCatalogInfo: noop,
        onOpenPedia: noop,
        onSelectTool: noop,
        onMineTileAt: noop,
        onInspectTileAt: noop,
        onClearInspection: noop,
        onDemolishMachineAt: noop,
        onMoveMachineAt: noop,
        onRotateDir: noop,
        onFlipBlueprintH: noop,
        onFlipBlueprintV: noop,
        onActivateLastBlueprint: noop,
        onSelectBlueprint: noop,
        onDeleteBlueprint: noop,
        onClearBlueprintLibrary: noop,
        onBuildSampleStarterMall: noop,
        onImportFactorioString: asyncImportNoop,
        onExportBlueprintString: asyncExportNoop,
        onExportFactoryString: asyncExportNoop,
        onExportBlueprintBookString: asyncBookExportNoop,
        onSetClipboardMode: noop,
        onClearClipboard: noop,
        onPlaceBlueprint: noop,
        onUndoCut: noop,
        onUndoAction: noop,
        onRedoAction: noop,
        onCollectAllOutputs: noop,
        onFeedScience: noop,
        onLaunchRocket: noop,
        onCraftRecipe: noop,
        onCancelCraftQueueItem: noop,
        onSelectTech: noop,
        onFuelGenerator: noop,
        onInsertInputs: noop,
        onTakeOutputs: noop,
        onRotateMachineAt: noop,
        onSelectAssemblerRecipe: noop,
        onToggleAltMode: noop,
        onCopyEntitySettings: noop,
        onPasteEntitySettings: noop,
        onSetSplitterConfig: noop,
        onSetInserterConfig: noop,
        onSetChestSlotLimit: noop,
        showToast: noop,
      })
    );
    assert.ok(storeHtml.length > 0, 'CapytorioHud must render markup when provided capytorioUiStore');
  });

  it('CapytorioCraftingQueueStrip and CapytorioClipboardSubBar subscribe cleanly via capytorioUiStore slices', () => {
    const engine = new CapytorioFactoryEngine();
    engine.resetToBlankStarterField();
    const baseSnap = engine.getUiSnapshot();
    const store = createCapytorioUiStore({
      ...baseSnap,
      craftingQueue: [
        {
          uid: 7,
          kind: 'recipe',
          resultId: 'transport_belt',
          resultName: 'Transport belt',
          remainingCount: 2,
          batchesRemaining: 1,
          progress: 0.5,
          isIntermediate: false,
        },
      ],
      clipboard: {
        ...baseSnap.clipboard,
        toolState: 'paste',
        count: 4,
        previewCount: 4,
        libraryCount: 2,
      },
    });

    const queueHtml = renderToStaticMarkup(
      React.createElement(CapytorioCraftingQueueStrip, {
        capytorioUiStore: store,
        onCancelCraftQueueItem: noop,
        showSlotTooltip: noop,
        hideSlotTooltip: noop,
      })
    );
    assert.ok(
      queueHtml.includes('data-testid="capytorio-craft-queue"'),
      'CapytorioCraftingQueueStrip must render craft queue bar when queue has items'
    );
    assert.ok(
      queueHtml.includes('data-testid="capytorio-craft-queue-item-transport_belt"'),
      'CapytorioCraftingQueueStrip must render queued item slot from store slice'
    );

    const emptyQueueStore = createCapytorioUiStore({
      ...baseSnap,
      craftingQueue: [],
    });
    const emptyQueueHtml = renderToStaticMarkup(
      React.createElement(CapytorioCraftingQueueStrip, {
        capytorioUiStore: emptyQueueStore,
        onCancelCraftQueueItem: noop,
        showSlotTooltip: noop,
        hideSlotTooltip: noop,
      })
    );
    assert.equal(emptyQueueHtml, '', 'CapytorioCraftingQueueStrip must render empty when queue is empty');

    const clipHtml = renderToStaticMarkup(
      React.createElement(CapytorioClipboardSubBar, {
        capytorioUiStore: store,
        visible: true,
        onSetClipboardMode: noop,
        onClearClipboard: noop,
        onRotateDir: noop,
        onFlipBlueprintH: noop,
        onFlipBlueprintV: noop,
        onPlaceBlueprint: noop,
        onUndoCut: noop,
        onActivateLastBlueprint: noop,
        onOpenBlueprintLibrary: noop,
      })
    );
    assert.ok(
      clipHtml.includes('data-testid="capytorio-clipboard-bar"'),
      'CapytorioClipboardSubBar must render active clipboard bar from store slice'
    );
    assert.ok(
      clipHtml.includes('data-testid="capytorio-blueprint-library-btn"'),
      'CapytorioClipboardSubBar must expose blueprint library button'
    );

    // Value equality for freshly-cloned 10 Hz pasteAnchor / deconstructFilters
    const sliceA = {
      clipboard: {
        ...baseSnap.clipboard,
        toolState: 'paste' as const,
        pasteAnchor: { gx: 10, gz: -4 },
        deconstructFilters: { buildings: true, trees: true, groundItems: false },
      },
      beltPlannerMode: 'off' as const,
    };
    const sliceB = {
      clipboard: {
        ...baseSnap.clipboard,
        toolState: 'paste' as const,
        pasteAnchor: { gx: 10, gz: -4 },
        deconstructFilters: { buildings: true, trees: true, groundItems: false },
      },
      beltPlannerMode: 'off' as const,
    };
    assert.equal(
      isClipboardSliceEqual(sliceA, sliceB),
      true,
      'isClipboardSliceEqual must return true when pasteAnchor and deconstructFilters are freshly cloned with identical values'
    );
    assert.equal(
      isClipboardSliceEqual(sliceA, {
        ...sliceB,
        clipboard: { ...sliceB.clipboard, pasteAnchor: { gx: 11, gz: -4 } },
      }),
      false,
      'isClipboardSliceEqual must detect pasteAnchor coordinate changes'
    );
    assert.equal(
      isClipboardSliceEqual(sliceA, {
        ...sliceB,
        clipboard: {
          ...sliceB.clipboard,
          deconstructFilters: { buildings: false, trees: true, groundItems: false },
        },
      }),
      false,
      'isClipboardSliceEqual must detect deconstructFilters flag changes'
    );

    // Legacy fallbackSnap mode when capytorioUiStore is null
    const fallbackSnap = store.getSnapshot();
    const fallbackQueueHtml = renderToStaticMarkup(
      React.createElement(CapytorioCraftingQueueStrip, {
        capytorioUiStore: null,
        snap: fallbackSnap,
        onCancelCraftQueueItem: noop,
        showSlotTooltip: noop,
        hideSlotTooltip: noop,
      })
    );
    assert.ok(
      fallbackQueueHtml.includes('data-testid="capytorio-craft-queue"'),
      'CapytorioCraftingQueueStrip must render cleanly via fallbackSnap when store is null'
    );
    const fallbackClipHtml = renderToStaticMarkup(
      React.createElement(CapytorioClipboardSubBar, {
        capytorioUiStore: null,
        snap: fallbackSnap,
        visible: true,
        onSetClipboardMode: noop,
        onClearClipboard: noop,
        onRotateDir: noop,
        onFlipBlueprintH: noop,
        onFlipBlueprintV: noop,
        onPlaceBlueprint: noop,
        onUndoCut: noop,
        onActivateLastBlueprint: noop,
        onOpenBlueprintLibrary: noop,
      })
    );
    assert.ok(
      fallbackClipHtml.includes('data-testid="capytorio-clipboard-bar"'),
      'CapytorioClipboardSubBar must render cleanly via fallbackSnap when store is null'
    );
  });

  it('Phase 4 Audit 3: modal dialogs expose ARIA dialog semantics, 44px close targets, tablist roles, and focus trap hooks', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { CapyPrivacyModal, CapyTermsModal } = await import('./CapyAboutModal');
    const { CapyFeedbackModal } = await import('./CapyFeedbackModal');
    const { CapyFirstRunSetupModal } = await import('./CapyFirstRunSetupModal');
    const { DEFAULT_PROCEDURAL_GAME_CONFIG } = await import('../config/ProceduralGameConfig');

    const privacyHtml = renderToStaticMarkup(
      React.createElement(CapyPrivacyModal, { onClose: noop })
    );
    assert.ok(privacyHtml.includes('role="dialog"'), 'CapyPrivacyModal must render role="dialog"');
    assert.ok(privacyHtml.includes('aria-modal="true"'), 'CapyPrivacyModal must render aria-modal="true"');
    assert.ok(privacyHtml.includes('aria-labelledby="privacy-policy-modal-title"'));
    assert.ok(privacyHtml.includes('min-h-11 min-w-11'), 'CapyPrivacyModal close button must meet 44px touch target');

    const termsHtml = renderToStaticMarkup(
      React.createElement(CapyTermsModal, { onClose: noop })
    );
    assert.ok(termsHtml.includes('role="dialog"'), 'CapyTermsModal must render role="dialog"');
    assert.ok(termsHtml.includes('aria-modal="true"'), 'CapyTermsModal must render aria-modal="true"');
    assert.ok(termsHtml.includes('aria-labelledby="terms-of-service-modal-title"'));
    assert.ok(termsHtml.includes('min-h-11 min-w-11'), 'CapyTermsModal close button must meet 44px touch target');

    const feedbackHtml = renderToStaticMarkup(
      React.createElement(CapyFeedbackModal, { activeMode: 'capytorio', onClose: noop })
    );
    assert.ok(feedbackHtml.includes('role="dialog"'), 'CapyFeedbackModal must render role="dialog"');
    assert.ok(feedbackHtml.includes('aria-modal="true"'), 'CapyFeedbackModal must render aria-modal="true"');
    assert.ok(feedbackHtml.includes('min-h-11 min-w-11'), 'CapyFeedbackModal close button must meet 44px touch target');

    const firstRunHtml = renderToStaticMarkup(
      React.createElement(CapyFirstRunSetupModal, {
        proceduralConfig: DEFAULT_PROCEDURAL_GAME_CONFIG,
        firstRunTab: 'pilot',
        universeScaleLogMeters: 0,
        onSelectTab: noop,
        onApplyDraftUpdate: noop,
        onPreviewScale: noop,
        onCompleteSetup: noop,
      })
    );
    assert.ok(firstRunHtml.includes('role="tablist"'), 'CapyFirstRunSetupModal must expose role="tablist"');
    assert.ok(firstRunHtml.includes('role="tab"'), 'CapyFirstRunSetupModal must expose role="tab"');
    assert.ok(firstRunHtml.includes('role="tabpanel"'), 'CapyFirstRunSetupModal must expose role="tabpanel"');
    assert.ok(firstRunHtml.includes('aria-pressed='), 'CapyFirstRunSetupModal hero/fur buttons must expose aria-pressed');
    assert.ok(firstRunHtml.includes('min-h-11 min-w-11'), 'CapyFirstRunSetupModal skip button must meet 44px mobile touch target');

    // Source contracts for interactive focus trapping & Settings tablist DOM focus movement
    const settingsSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/capygame/components/CapySettingsModal.tsx'),
      'utf8'
    );
    assert.ok(settingsSrc.includes('useDialogFocusTrap'), 'CapySettingsModal must wire useDialogFocusTrap');
    assert.ok(settingsSrc.includes('role="dialog"'), 'CapySettingsModal must declare role="dialog"');
    assert.ok(settingsSrc.includes('aria-modal="true"'), 'CapySettingsModal must declare aria-modal="true"');
    assert.ok(
      settingsSrc.includes('tabButtonRefs.current[nextTab]?.focus()'),
      'CapySettingsModal must move DOM focus to newly selected tab on arrow-key navigation'
    );

    const inspectorSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/capygame/capytorio/ui/CapytorioMachineInspectorModal.tsx'),
      'utf8'
    );
    assert.ok(inspectorSrc.includes('useDialogFocusTrap'), 'CapytorioMachineInspectorModal must wire useDialogFocusTrap');
    assert.ok(inspectorSrc.includes('aria-modal="true"'), 'CapytorioMachineInspectorModal must declare aria-modal="true"');
  });

  it('Wave C: renders DirectorBar autopilot-advanced-strip, ClipboardSubBar Upgrade Planner button & CapyTutorialBanner Goal Verified badge', () => {
    const advKinds = [
      'circuits_lab',
      'defense_vehicles',
      'quality_beacons',
      'advanced_rail',
      'blueprints_planning',
    ] as const;
    for (const kind of advKinds) {
      assert.equal(isAdvancedAutopilotTutorialId(kind), true);
      const html = renderDirectorBar(
        buildBaseDirectorSnapshot({
          tutorialId: kind,
          status: 'running',
          advanced: {
            kind,
            badges: [
              { label: 'Demo', value: 'Active', tone: 'emerald' },
              { label: 'Tier', value: 'Wave C', tone: 'sky' },
            ],
          },
        })
      );
      assert.ok(html.includes('data-testid="autopilot-advanced-strip"'), `Missing advanced strip for ${kind}`);
      assert.equal(html.includes('data-testid="autopilot-output-strip"'), false, `${kind} must not leak starter output strip`);
      assert.ok(html.includes('Demo Active'));
    }

    // Upgrade Planner presets & button in CapytorioClipboardSubBar
    assert.ok(CAPYTORIO_UPGRADE_PLANNER_PRESETS.length >= 6);
    assert.ok(CAPYTORIO_UPGRADE_PLANNER_PRESETS.some((p) => p.id === 'belts_turbo'));
    assert.ok(CAPYTORIO_UPGRADE_PLANNER_PRESETS.some((p) => p.id === 'quality_uncommon'));
    const engine = new CapytorioFactoryEngine();
    engine.setClipboardToolMode('select_copy');
    const clipHtml = renderToStaticMarkup(
      React.createElement(CapytorioClipboardSubBar, {
        snap: engine.getUiSnapshot(),
        visible: true,
        onSetClipboardMode: noop,
        onApplyUpgradePlanner: () => 3,
        onClearClipboard: noop,
        onPlaceBlueprint: noop,
        onFlipBlueprintH: noop,
        onFlipBlueprintV: noop,
        onRotateDir: noop,
        onUndoCut: noop,
        onActivateLastBlueprint: noop,
        onOpenBlueprintLibrary: noop,
      })
    );
    assert.ok(
      clipHtml.includes('data-testid="capytorio-upgrade-planner-btn"'),
      'CapytorioClipboardSubBar must render Upgrade Planner trigger button when onApplyUpgradePlanner is wired'
    );

    // CapyTutorialBanner live Goal Verified pill (pending vs verified)
    const pendingBannerHtml = renderToStaticMarkup(
      React.createElement(CapyTutorialBanner, {
        activeTutorial: { tutorialId: 'capybara_organs_tour', stepIndex: 0 },
        isFirstRunSetupOpen: false,
        completedGoalIds: new Set<string>(),
        onClose: noop,
        onOpenAllTutorials: noop,
        onStepChange: noop,
      })
    );
    assert.ok(pendingBannerHtml.includes('data-testid="tutorial-goal-badge"'));
    assert.ok(pendingBannerHtml.includes('data-goal-verified="false"'));
    assert.ok(pendingBannerHtml.includes('Try it:'));

    const verifiedBannerHtml = renderToStaticMarkup(
      React.createElement(CapyTutorialBanner, {
        activeTutorial: { tutorialId: 'capybara_organs_tour', stepIndex: 0 },
        isFirstRunSetupOpen: false,
        completedGoalIds: new Set<string>(['organs_open_menu']),
        onClose: noop,
        onOpenAllTutorials: noop,
        onStepChange: noop,
      })
    );
    assert.ok(verifiedBannerHtml.includes('data-goal-verified="true"'));
    assert.ok(verifiedBannerHtml.includes('Goal Verified:'));
  });
});






