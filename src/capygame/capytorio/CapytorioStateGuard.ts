import type {
  CapytorioRequiredTiersManifest,
  CapytorioSaveEnvelope,
  CapytorioSurfaceSnapshot,
} from './core/CapytorioSaveEnvelope';
import {
  getCapytorioPlanetDisplayName,
  type CapytorioPlanetId,
} from '../engine/OrbitalFlightPhysics';

export { getCapytorioPlanetDisplayName };

export const CAPYTORIO_SAVE_ENVELOPE_FORMAT_CONST = 'capytorio-save-envelope' as const;
export const CAPYTORIO_SAVE_ENVELOPE_VERSION_CONST = 1 as const;

export const CAPYTORIO_WORLD_ORIGIN_X_CONST = 1200;
export const CAPYTORIO_WORLD_ORIGIN_Z_CONST = 0;
export const CAPYTORIO_TILE_SIZE_CONST = 2.5;

const VALID_PLANET_IDS_GUARD = new Set<string>([
  'capys_world',
  'lava_world',
  'swamp_world',
  'zappy_world',
  'penguin_world',
]);
const ALIEN_PLANET_IDS_GUARD = new Set<CapytorioPlanetId>([
  'lava_world',
  'zappy_world',
  'swamp_world',
  'penguin_world',
]);

export function capytorioGridToWorldXLite(gx: number): number {
  return CAPYTORIO_WORLD_ORIGIN_X_CONST + gx * CAPYTORIO_TILE_SIZE_CONST;
}

export function capytorioGridToWorldZLite(gz: number): number {
  return CAPYTORIO_WORLD_ORIGIN_Z_CONST + gz * CAPYTORIO_TILE_SIZE_CONST;
}

export function worldToCapytorioGridXLite(wx: number): number {
  return Math.round((wx - CAPYTORIO_WORLD_ORIGIN_X_CONST) / CAPYTORIO_TILE_SIZE_CONST);
}

export function worldToCapytorioGridZLite(wz: number): number {
  return Math.round((wz - CAPYTORIO_WORLD_ORIGIN_Z_CONST) / CAPYTORIO_TILE_SIZE_CONST);
}

/**
 * Lightweight zero-dependency, zero-clone structural guard for Capytorio saved state during cold boot.
 * Accepts greenfield `CapytorioSaveEnvelope v1` with Capy-native planet IDs and cleanly discards
 * stale or retired payloads while preserving outer `capy_game_save_v3` profile progress.
 * Full machine/recipe/tech validation runs lazily when Capytorio hydrates on mode entry.
 */
export function sanitizeCapytorioStateShallow(
  raw: unknown
): CapytorioSaveEnvelope | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const candidate = raw as Partial<CapytorioSaveEnvelope>;
  if (
    candidate.format !== CAPYTORIO_SAVE_ENVELOPE_FORMAT_CONST ||
    candidate.schemaVersion !== CAPYTORIO_SAVE_ENVELOPE_VERSION_CONST
  ) {
    return undefined;
  }
  const uni = candidate.universe;
  if (
    !uni ||
    typeof uni !== 'object' ||
    typeof uni.activeSurfaceId !== 'string' ||
    uni.activeSurfaceId.trim().length === 0 ||
    typeof uni.physicalSurfaceId !== 'string' ||
    !VALID_PLANET_IDS_GUARD.has(uni.physicalSurfaceId)
  ) {
    return undefined;
  }
  if (
    !uni.activeSurfaceId.startsWith('space_platform') &&
    !VALID_PLANET_IDS_GUARD.has(uni.activeSurfaceId)
  ) {
    return undefined;
  }
  const player = candidate.player;
  if (
    !player ||
    typeof player !== 'object' ||
    !player.pocketItems ||
    typeof player.pocketItems !== 'object' ||
    Array.isArray(player.pocketItems) ||
    !Array.isArray(player.unlockedTechs)
  ) {
    return undefined;
  }
  const surfaces = candidate.surfaces;
  if (!surfaces || typeof surfaces !== 'object' || Array.isArray(surfaces)) {
    return undefined;
  }
  const surfaceKeys = Object.keys(surfaces);
  if (surfaceKeys.length === 0) return undefined;
  let validSurfaceCount = 0;
  for (let i = 0; i < surfaceKeys.length; i++) {
    const sid = surfaceKeys[i];
    if (!sid.startsWith('space_platform') && !VALID_PLANET_IDS_GUARD.has(sid)) {
      return undefined;
    }
    const snap = (surfaces as Record<string, unknown>)[sid] as Partial<CapytorioSurfaceSnapshot> | null;
    if (!snap || typeof snap !== 'object' || Array.isArray(snap)) return undefined;
    if (!Array.isArray(snap.machines)) return undefined;
    if (!sid.startsWith('space_platform') && (!snap.mapGen || typeof snap.mapGen !== 'object')) {
      return undefined;
    }
    validSurfaceCount++;
  }
  if (validSurfaceCount === 0) return undefined;
  if (candidate.spacePlatforms !== undefined && !Array.isArray(candidate.spacePlatforms)) {
    return undefined;
  }
  return candidate as CapytorioSaveEnvelope;
}

/**
 * Counts total machines across all surfaces in a `CapytorioSaveEnvelope v1`, preferring
 * the precomputed `meta.totalMachineCount` manifest when valid.
 */
export function countCapytorioEnvelopeMachines(
  envelope: CapytorioSaveEnvelope | null | undefined
): number {
  if (!envelope || typeof envelope !== 'object') return 0;
  const metaCount = envelope.meta?.totalMachineCount;
  if (typeof metaCount === 'number' && Number.isFinite(metaCount) && metaCount >= 0) {
    return Math.round(metaCount);
  }
  const surfaces = envelope.surfaces;
  if (!surfaces || typeof surfaces !== 'object') return 0;
  let total = 0;
  for (const snap of Object.values(surfaces)) {
    if (snap && Array.isArray(snap.machines)) {
      total += snap.machines.length;
    }
  }
  return total;
}

/**
 * Reads the lazy Capytorio runtime tiers required to hydrate `envelope` in O(1) from
 * `envelope.meta.requiredTiers` (with a safe fallback scan if a synthetic envelope omitted `meta`).
 */
export function extractCapytorioRequiredTiers(
  envelope: CapytorioSaveEnvelope | null | undefined,
  pendingPlanet?: CapytorioPlanetId | null
): CapytorioRequiredTiersManifest {
  const planets = new Set<CapytorioPlanetId>();
  if (pendingPlanet && ALIEN_PLANET_IDS_GUARD.has(pendingPlanet)) {
    planets.add(pendingPlanet);
  }
  if (!envelope) {
    return { rails: false, space: false, planets: Array.from(planets) };
  }
  const metaTiers = envelope.meta?.requiredTiers;
  if (
    metaTiers &&
    typeof metaTiers.rails === 'boolean' &&
    typeof metaTiers.space === 'boolean' &&
    Array.isArray(metaTiers.planets)
  ) {
    for (let i = 0; i < metaTiers.planets.length; i++) {
      const pid = metaTiers.planets[i];
      if (ALIEN_PLANET_IDS_GUARD.has(pid)) planets.add(pid);
    }
    return {
      rails: metaTiers.rails,
      space: metaTiers.space,
      planets: Array.from(planets),
    };
  }
  let rails = false;
  let space = Boolean(
    (envelope.spacePlatforms?.length ?? 0) > 0 ||
      envelope.universe?.activeSurfaceId?.startsWith('space_platform') ||
      envelope.universe?.viewedSurfaceId?.startsWith('space_platform')
  );
  const maybeAdd = (id?: string | null) => {
    if (id && ALIEN_PLANET_IDS_GUARD.has(id as CapytorioPlanetId)) {
      planets.add(id as CapytorioPlanetId);
    }
  };
  maybeAdd(envelope.universe?.activeSurfaceId);
  maybeAdd(envelope.universe?.physicalSurfaceId);
  maybeAdd(envelope.universe?.viewedSurfaceId);
  for (const [sid, snap] of Object.entries(envelope.surfaces ?? {})) {
    maybeAdd(sid);
    if (sid.startsWith('space_platform')) space = true;
    if (!snap) continue;
    if (
      !rails &&
      ((snap.rails &&
        ((snap.rails.segments?.length ?? 0) > 0 ||
          (snap.rails.ramps?.length ?? 0) > 0 ||
          (snap.rails.supports?.length ?? 0) > 0 ||
          (snap.rails.trains?.length ?? 0) > 0 ||
          (snap.rails.trainStops?.length ?? 0) > 0 ||
          (snap.rails.signals?.length ?? 0) > 0 ||
          (snap.rails.ghostRails?.length ?? 0) > 0)) ||
        (snap.vehicles && (snap.vehicles.vehicles?.length ?? 0) > 0))
    ) {
      rails = true;
    }
    if (!space && Array.isArray(snap.machines)) {
      for (let i = 0; i < snap.machines.length; i++) {
        if (snap.machines[i]?.variantItemId === 'rocket_silo') {
          space = true;
          break;
        }
      }
    }
    if (snap.planetExtensions) {
      if (snap.planetExtensions.lavaWorld) planets.add('lava_world');
      if (snap.planetExtensions.zappyWorld) planets.add('zappy_world');
      if (snap.planetExtensions.swampWorld) planets.add('swamp_world');
      if (snap.planetExtensions.penguinWorld) planets.add('penguin_world');
    }
  }
  return { rails, space, planets: Array.from(planets) };
}

export type CapytorioClipboardPointerAction =
  | 'none'
  | 'clipboard_move'
  | 'position_blueprint'
  | 'paste_tap_or_move'
  | 'stamp_blueprint'
  | 'select_box'
  | 'select_lasso';

export interface CapytorioClipboardPointerInput {
  clipState: 'off' | 'select_copy' | 'select_cut' | 'select_deconstruct' | 'paste';
  selectionShape: 'box' | 'lasso';
  button: number;
  clipboardMoveMode: boolean;
  isSpaceHeld: boolean;
  hitInsideBlueprintGhost: boolean;
  pointerType?: string;
  hasLockedPasteAnchor?: boolean;
}

/**
 * Pure interaction router for Capytorio Copy/Cut/Deconstruct/Paste pointer gestures.
 * Allows moving across the factory while carrying a blueprint or copy/cut/deconstruct tool via:
 * - Explicit Move mode toggle in the clipboard bar
 * - Right-click drag or Middle-click drag
 * - Space + Left-drag (hand tool)
 * - Desktop mouse left-click/drag in Paste mode immediately builds the blueprint and smart-tiles
 *   copies when dragged (Factorio style), while mobile touch keeps ghost positioning + Place confirm.
 */
export function resolveCapytorioClipboardPointerAction(
  input: CapytorioClipboardPointerInput
): CapytorioClipboardPointerAction {
  if (input.clipState === 'off') return 'none';

  // Right-drag, Middle-drag, explicit Move mode, or Space-hold always allow moving without cancelling clipboard
  if (
    input.clipboardMoveMode ||
    input.button === 1 ||
    input.button === 2 ||
    (input.isSpaceHeld && input.button === 0)
  ) {
    return 'clipboard_move';
  }

  if (input.clipState === 'paste' && input.button === 0) {
    // Desktop mouse is accurate: left-click builds immediately and dragging smart-tiles copies.
    if (input.pointerType === 'mouse') {
      return 'stamp_blueprint';
    }
    // Mobile touch keeps ghost positioning & adjustment before tapping Place.
    return input.hitInsideBlueprintGhost ? 'position_blueprint' : 'paste_tap_or_move';
  }

  if (
    (input.clipState === 'select_copy' ||
      input.clipState === 'select_cut' ||
      input.clipState === 'select_deconstruct') &&
    input.button === 0
  ) {
    return input.selectionShape === 'lasso' ? 'select_lasso' : 'select_box';
  }

  return 'none';
}

export type CapytorioCanvasPointerMode =
  | 'cancel_rail_preview'
  | 'demolish'
  | 'smart_belt'
  | 'reorient_belt'
  | 'joystick_move'
  | 'mouselook_orbit';

export interface CapytorioCanvasPointerInput {
  pointerType: 'mouse' | 'touch' | 'pen';
  button: number;
  cameraMode: 'oblique' | 'chase';
  selectedTool: string;
  isSmartDragTool: boolean;
  canStartBeltReorient: boolean;
  hasActiveRailPreview: boolean;
  hasDemolishableAtCursor: boolean;
  isUfoAirFlightActive: boolean;
  isDrivingVehicleOrTrain: boolean;
  mouselookEnabled: boolean;
}

/**
 * Pure canvas pointer router for non-clipboard Capytorio gestures across desktop mouse and touch:
 * - Middle-drag (button 1) ALWAYS moves via the floating virtual joystick regardless of active tool or camera.
 * - While flying the UFO or driving a vehicle/train, primary drag moves/drives/flies smoothly like touch.
 * - In Oblique view, left-drag in Hand/Inspect or regular placeable/item tools walks via floating joystick
 *   (quick click still inspects/mines/places), matching mobile touch; smart-drag tools (belts, pipes, poles,
 *   rails) still smart-drag on left-drag while right-drag on empty ground or middle-drag moves freely.
 * - Right-click/drag on a building (or with Demolish tool) demolishes; right-drag on empty ground walks
 *   (and a quick right-click on empty ground clears an active build tool back to Hand/Inspect).
 * - In 3D Chase view, left-drag/middle-drag walks like touch and right-drag orbits the 3D camera.
 */
export function resolveCapytorioCanvasPointerMode(
  input: CapytorioCanvasPointerInput
): CapytorioCanvasPointerMode {
  if (input.button === 1) {
    return 'joystick_move';
  }

  if (input.isUfoAirFlightActive) {
    if (
      input.cameraMode === 'chase' &&
      input.pointerType === 'mouse' &&
      input.button === 2 &&
      input.mouselookEnabled
    ) {
      return 'mouselook_orbit';
    }
    return 'joystick_move';
  }

  if (input.isDrivingVehicleOrTrain) {
    if (
      input.cameraMode === 'chase' &&
      input.pointerType === 'mouse' &&
      input.button === 2 &&
      input.mouselookEnabled
    ) {
      return 'mouselook_orbit';
    }
    if (input.cameraMode === 'oblique' && input.pointerType === 'mouse' && input.button === 2) {
      if (input.hasActiveRailPreview) return 'cancel_rail_preview';
      return input.selectedTool === 'demolish' || input.hasDemolishableAtCursor
        ? 'demolish'
        : 'joystick_move';
    }
    return 'joystick_move';
  }

  if (input.cameraMode === 'chase') {
    if (input.pointerType === 'mouse' && input.button === 2 && input.mouselookEnabled) {
      return 'mouselook_orbit';
    }
    return 'joystick_move';
  }

  // Oblique (default Factorio overhead view)
  if (input.pointerType === 'mouse' && input.button === 2) {
    if (input.hasActiveRailPreview) {
      return 'cancel_rail_preview';
    }
    if (input.selectedTool === 'demolish' || input.hasDemolishableAtCursor) {
      return 'demolish';
    }
    return 'joystick_move';
  }

  if (input.button === 0) {
    if (input.selectedTool === 'demolish') {
      return 'demolish';
    }
    if (input.isSmartDragTool) {
      return 'smart_belt';
    }
    if (
      (input.selectedTool === 'mine' || input.selectedTool === 'inspect') &&
      input.canStartBeltReorient
    ) {
      return 'reorient_belt';
    }
    return 'joystick_move';
  }

  return 'joystick_move';
}

export interface CanvasMouseDragMouselookInput {
  pointerType: 'mouse' | 'touch' | 'pen';
  button: number;
  mouselookEnabled: boolean;
  isCapytorioPlaying: boolean;
  capytorioCameraMode: 'oblique' | 'chase';
}

/**
 * Determines whether dragging on the canvas should orbit the camera via `applyMouseLookDelta`
 * vs driving the floating virtual joystick (`moveInput.x / moveInput.z`).
 * Inside Capytorio Oblique mode, mouselook orbit is disabled so mouse dragging always moves smoothly.
 * Inside Capytorio 3D Chase mode, only right-drag orbits while left-drag and middle-drag move.
 * Outside Capytorio (Forest Games, Cosmic/Infinite Zoom), existing mouse-drag mouselook is unchanged.
 */
export function shouldUseCanvasMouseDragMouselook(
  input: CanvasMouseDragMouselookInput
): boolean {
  if (input.pointerType !== 'mouse' || !input.mouselookEnabled) {
    return false;
  }
  if (!input.isCapytorioPlaying) {
    return true;
  }
  if (input.capytorioCameraMode === 'oblique') {
    return false;
  }
  return input.button === 2;
}

export const CAPYPEDIA_ABOUT_ENTRY_ID = 'about' as const;
export const CAPYPEDIA_PR_PREVIEW_ENTRY_ID = 'pr_preview' as const;
export const CAPYPEDIA_TUTORIALS_ENTRY_ID = 'tutorials' as const;
export const CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID = 'capytorio_tutorials' as const;
export const CAPYPEDIA_PERFORMANCE_ENTRY_ID = 'capytorio_performance' as const;

export interface ContextualHelpTileLike {
  machine?: { type: string; variantItemId?: string } | null;
  spilledItems?: ReadonlyArray<{ item: string }>;
  tree?: unknown | null;
  resource?: { id: string } | null;
  isBeacon?: boolean;
  liquidKind?: string;
}

export interface ContextualHelpPediaInput<
  TTile extends ContextualHelpTileLike = ContextualHelpTileLike,
> {
  drawerTab: string;
  activeDrawerPediaEntryId: string | null;
  inspectedMachine: { type: string; variantItemId?: string } | null;
  inspectedTile: TTile | null;
  fallbackEntryId?: string | null;
  fallbackContextInfo: TTile | null;
}

export function resolveTilePediaEntryId(tile: ContextualHelpTileLike): string {
  if (tile.machine) {
    return tile.machine.variantItemId ?? tile.machine.type;
  }
  if (tile.spilledItems && tile.spilledItems.length > 0) {
    return tile.spilledItems[0].item;
  }
  if (tile.tree) {
    return 'world:tree';
  }
  if (tile.resource) {
    return tile.resource.id;
  }
  if (tile.isBeacon) {
    return 'world:beacon';
  }
  if (tile.liquidKind === 'lava') return 'lava';
  if (tile.liquidKind === 'heavy_oil') return 'heavy_oil';
  if (tile.liquidKind === 'ammonia') return 'ammoniacal_solution';
  if (tile.liquidKind === 'water' || tile.liquidKind === 'marsh') return 'water';
  return 'world:terrain';
}

export function resolveContextualHelpPediaTarget<TTile extends ContextualHelpTileLike>(
  input: ContextualHelpPediaInput<TTile>
): { entryId: string; contextInfo: TTile | null; isContextual: boolean } {
  const trimmedDrawerId =
    typeof input.activeDrawerPediaEntryId === 'string'
      ? input.activeDrawerPediaEntryId.trim()
      : '';
  if (
    (input.drawerTab === 'inventory' || input.drawerTab === 'craft') &&
    trimmedDrawerId.length > 0
  ) {
    return {
      entryId: trimmedDrawerId,
      contextInfo: null,
      isContextual: true,
    };
  }

  if (input.drawerTab === 'inspect') {
    if (input.inspectedMachine) {
      return {
        entryId: input.inspectedMachine.variantItemId ?? input.inspectedMachine.type,
        contextInfo: input.inspectedTile,
        isContextual: true,
      };
    }
    if (input.inspectedTile) {
      return {
        entryId: resolveTilePediaEntryId(input.inspectedTile),
        contextInfo: input.inspectedTile,
        isContextual: true,
      };
    }
  }

  if (input.drawerTab === 'none') {
    if (input.inspectedMachine) {
      return {
        entryId: input.inspectedMachine.variantItemId ?? input.inspectedMachine.type,
        contextInfo: input.inspectedTile,
        isContextual: true,
      };
    }
    if (input.inspectedTile?.machine) {
      return {
        entryId: input.inspectedTile.machine.variantItemId ?? input.inspectedTile.machine.type,
        contextInfo: input.inspectedTile,
        isContextual: true,
      };
    }
  }

  const fallbackId =
    typeof input.fallbackEntryId === 'string' && input.fallbackEntryId.trim().length > 0
      ? input.fallbackEntryId.trim()
      : CAPYPEDIA_ABOUT_ENTRY_ID;

  const isGuideFallback =
    fallbackId === CAPYPEDIA_ABOUT_ENTRY_ID ||
    fallbackId === CAPYPEDIA_PR_PREVIEW_ENTRY_ID ||
    fallbackId === CAPYPEDIA_TUTORIALS_ENTRY_ID ||
    fallbackId === CAPYPEDIA_CAPYTORIO_TUTORIALS_ENTRY_ID;

  return {
    entryId: fallbackId,
    contextInfo: isGuideFallback ? null : input.fallbackContextInfo,
    isContextual: false,
  };
}

export interface CapytorioGridPoint2D {
  gx: number;
  gz: number;
}

export interface CapytorioViewportPoint2D {
  x: number;
  y: number;
}

export interface CapytorioViewportRectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Builds the 4 world-plane ground corners for an axis-aligned Capytorio drag selection box.
 * Preserves the exact world starting anchor `(startFGx, startFGz)` so camera/WASD movement
 * never drags the starting corner along with the screen.
 */
export function buildCapytorioSelectionBoxGridCorners(
  startFGx: number,
  startFGz: number,
  endFGx: number,
  endFGz: number,
  minSpanTiles: number = 0.06
): [CapytorioGridPoint2D, CapytorioGridPoint2D, CapytorioGridPoint2D, CapytorioGridPoint2D] {
  let x0 = startFGx;
  let x1 = endFGx;
  let z0 = startFGz;
  let z1 = endFGz;
  if (Math.abs(x1 - x0) < minSpanTiles) {
    const half = minSpanTiles * 0.5;
    x0 -= half;
    x1 += half;
  }
  if (Math.abs(z1 - z0) < minSpanTiles) {
    const half = minSpanTiles * 0.5;
    z0 -= half;
    z1 += half;
  }
  return [
    { gx: x0, gz: z0 },
    { gx: x1, gz: z0 },
    { gx: x1, gz: z1 },
    { gx: x0, gz: z1 },
  ];
}

interface ClipVertex4 {
  x: number;
  y: number;
  z: number;
  w: number;
}

const _clipInScratch: ClipVertex4[] = [];
const _clipOutScratch: ClipVertex4[] = [];

/**
 * Projects a closed world-ground polygon (expressed in floating Capytorio grid coordinates)
 * into viewport client coordinates using a column-major 4x4 ViewProjection matrix, clipping
 * cleanly against the camera near plane (`cz + cw >= eps`) so edges remain stable even if
 * the starting corner scrolls behind the camera during WASD movement.
 */
export function projectCapytorioGridPolygonToViewport(
  gridPoints: ReadonlyArray<CapytorioGridPoint2D>,
  viewProjElements: ArrayLike<number>,
  worldOriginX: number,
  worldOriginZ: number,
  tileSize: number,
  worldY: number,
  viewport: CapytorioViewportRectLike
): CapytorioViewportPoint2D[] {
  const count = gridPoints.length;
  if (count < 2 || viewport.width <= 0 || viewport.height <= 0) {
    return [];
  }

  const m0 = viewProjElements[0];
  const m1 = viewProjElements[1];
  const m2 = viewProjElements[2];
  const m3 = viewProjElements[3];
  const m4 = viewProjElements[4];
  const m5 = viewProjElements[5];
  const m6 = viewProjElements[6];
  const m7 = viewProjElements[7];
  const m8 = viewProjElements[8];
  const m9 = viewProjElements[9];
  const m10 = viewProjElements[10];
  const m11 = viewProjElements[11];
  const m12 = viewProjElements[12];
  const m13 = viewProjElements[13];
  const m14 = viewProjElements[14];
  const m15 = viewProjElements[15];

  _clipInScratch.length = 0;
  for (let i = 0; i < count; i++) {
    const p = gridPoints[i];
    const wx = worldOriginX + p.gx * tileSize;
    const wz = worldOriginZ + p.gz * tileSize;
    _clipInScratch.push({
      x: m0 * wx + m4 * worldY + m8 * wz + m12,
      y: m1 * wx + m5 * worldY + m9 * wz + m13,
      z: m2 * wx + m6 * worldY + m10 * wz + m14,
      w: m3 * wx + m7 * worldY + m11 * wz + m15,
    });
  }

  // Sutherland-Hodgman clip against near plane: z + w >= NEAR_EPS
  const NEAR_EPS = 0.001;
  _clipOutScratch.length = 0;
  let prev = _clipInScratch[count - 1];
  let prevDist = prev.z + prev.w - NEAR_EPS;
  for (let i = 0; i < count; i++) {
    const curr = _clipInScratch[i];
    const currDist = curr.z + curr.w - NEAR_EPS;
    if (currDist >= 0) {
      if (prevDist < 0) {
        const t = prevDist / (prevDist - currDist);
        _clipOutScratch.push({
          x: prev.x + (curr.x - prev.x) * t,
          y: prev.y + (curr.y - prev.y) * t,
          z: prev.z + (curr.z - prev.z) * t,
          w: prev.w + (curr.w - prev.w) * t,
        });
      }
      _clipOutScratch.push(curr);
    } else if (prevDist >= 0) {
      const t = prevDist / (prevDist - currDist);
      _clipOutScratch.push({
        x: prev.x + (curr.x - prev.x) * t,
        y: prev.y + (curr.y - prev.y) * t,
        z: prev.z + (curr.z - prev.z) * t,
        w: prev.w + (curr.w - prev.w) * t,
      });
    }
    prev = curr;
    prevDist = currDist;
  }

  const out: CapytorioViewportPoint2D[] = [];
  for (let i = 0; i < _clipOutScratch.length; i++) {
    const v = _clipOutScratch[i];
    const invW = 1 / Math.max(1e-4, v.w);
    const ndcX = v.x * invW;
    const ndcY = v.y * invW;
    if (!Number.isFinite(ndcX) || !Number.isFinite(ndcY)) continue;
    out.push({
      x: viewport.left + (ndcX + 1) * 0.5 * viewport.width,
      y: viewport.top + (1 - ndcY) * 0.5 * viewport.height,
    });
  }
  return out;
}
