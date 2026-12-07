import type { CapytorioSerializedState } from './sim/CapytorioFactoryEngine';

export const CAPYTORIO_WORLD_ORIGIN_X_CONST = 1200;
export const CAPYTORIO_WORLD_ORIGIN_Z_CONST = 0;
export const CAPYTORIO_TILE_SIZE_CONST = 2.5;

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
 * Lightweight zero-dependency structural guard for Capytorio saved state during cold boot.
 * Full machine/recipe/tech validation runs lazily when CapytorioFactoryEngine hydrates on mode entry,
 * keeping CapytorioFactoryEngine, FactorioBlueprintCodec, and Lua catalogs out of the boot bundle.
 */
export function sanitizeCapytorioStateShallow(
  raw: unknown
): CapytorioSerializedState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const candidate = raw as Partial<CapytorioSerializedState>;
  if (candidate.version !== 7) return undefined;
  if (!candidate.mapGen || typeof candidate.mapGen !== 'object') return undefined;
  if (!Array.isArray(candidate.machines)) return undefined;
  try {
    return structuredClone(candidate) as CapytorioSerializedState;
  } catch {
    return candidate as CapytorioSerializedState;
  }
}

export type CapytorioClipboardPointerAction =
  | 'none'
  | 'clipboard_move'
  | 'position_blueprint'
  | 'paste_tap_or_move'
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
 * - Dragging on desktop while the paste ghost is unlocked (click locks; drag walks)
 * - Dragging outside the blueprint footprint in Paste mode (quick tap snaps the ghost; drag walks)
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
    // On mouse, an unlocked ghost tracks hover continuously; left-click locks it and left-drag walks.
    if (input.pointerType === 'mouse' && input.hasLockedPasteAnchor === false) {
      return 'paste_tap_or_move';
    }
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


