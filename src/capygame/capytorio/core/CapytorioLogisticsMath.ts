// Pure Deterministic Capytorio Grid, Eject Tile, Splitter Port & Power Satisfaction Math
// Zero Three.js dependencies — 100% unit-testable via node:test

export type CapytorioGridDir = 0 | 1 | 2 | 3; // 0: North (-Z), 1: East (+X), 2: South (+Z), 3: West (-X)

export const CAPYTORIO_DIR_DX: readonly [number, number, number, number] = [0, 1, 0, -1];
export const CAPYTORIO_DIR_DZ: readonly [number, number, number, number] = [-1, 0, 1, 0];

export interface MachineFrontEjectCoords {
  targetGx: number;
  targetGz: number;
  edgeGx: number;
  edgeGz: number;
}

export interface SplitterPortCoords {
  leftGx: number;
  leftGz: number;
  rightGx: number;
  rightGz: number;
  leftOutGx: number;
  leftOutGz: number;
  rightOutGx: number;
  rightOutGz: number;
}

export type CapytorioDir8 = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7; // 0=N, 1=NE, 2=E, 3=SE, 4=S, 5=SW, 6=W, 7=NW
export type CapytorioFlipAxis = 'horizontal' | 'vertical';

export interface EntityFlipTransformResult {
  dir: CapytorioGridDir;
  flipped: boolean;
}

export interface InserterDropOffsetCoords {
  dx: number;
  dz: number;
}

/**
 * FFF-442 canonical set of flippable entities:
 * - All 6 inserter tiers (drop-lane flipping)
 * - Pumpjack & Burner mining drill (corner nozzle / side chute)
 * - Asymmetric multi-port fluid machines & fluid-active assembling machines (2/3)
 * Train stops and rail signals remain strictly non-flippable.
 */
const CAPYTORIO_FLIPPABLE_TOOL_IDS: ReadonlySet<string> = new Set([
  // All Inserters
  'burner_inserter',
  'inserter',
  'long_handed_inserter',
  'fast_inserter',
  'bulk_inserter',
  'stack_inserter',
  // Pumpjack & Burner Miner
  'pumpjack',
  'burner_mining_drill',
  // Asymmetric Multi-Port Fluid Machines & Fluid-Active Assemblers
  'oil_refinery',
  'chemical_plant',
  'biochamber',
  'electromagnetic_plant',
  'cryogenic_plant',
  'foundry',
  'thruster',
  'fusion_reactor',
  'fusion_generator',
  'assembling_machine_2',
  'assembling_machine_3',
]);

export function isCapytorioInserterToolId(toolOrVariantId?: string): boolean {
  return (
    toolOrVariantId === 'inserter' ||
    toolOrVariantId === 'burner_inserter' ||
    toolOrVariantId === 'long_handed_inserter' ||
    toolOrVariantId === 'fast_inserter' ||
    toolOrVariantId === 'bulk_inserter' ||
    toolOrVariantId === 'stack_inserter'
  );
}

/**
 * Returns true for centered-port fluid assemblers (`assembling_machine_2` / `assembling_machine_3`),
 * which are left-right symmetric and only flip along their fluid axis (reversing `dir`, never toggling `flipped`).
 */
export function isCapytorioCenteredFluidAssembler(toolOrVariantId?: string): boolean {
  return toolOrVariantId === 'assembling_machine_2' || toolOrVariantId === 'assembling_machine_3';
}

/**
 * Returns true for chiral asymmetric buildings (e.g. `pumpjack`, `burner_mining_drill`, `oil_refinery`,
 * `chemical_plant`, `foundry`, etc.) where any 2D reflection (`[H]` or `[V]`) toggles `flipped`
 * in addition to reversing parallel `dir`, matching blueprint H/V reflection and Three.js `scale.x = -1`.
 */
export function isCapytorioChiralBuilding(toolOrVariantId?: string): boolean {
  if (!toolOrVariantId) return false;
  return (
    CAPYTORIO_FLIPPABLE_TOOL_IDS.has(toolOrVariantId) &&
    !isCapytorioInserterToolId(toolOrVariantId) &&
    !isCapytorioCenteredFluidAssembler(toolOrVariantId)
  );
}

/**
 * Returns true if the given building tool/variant supports FFF-442 `[H]` / `[V]` flipping.
 * Train stops and rail signals strictly return `false`.
 */
export function canCapytorioToolFlip(toolOrVariantId?: string): boolean {
  if (!toolOrVariantId) return false;
  return CAPYTORIO_FLIPPABLE_TOOL_IDS.has(toolOrVariantId);
}

/**
 * Zero-allocation FFF-442 entity flip transform:
 * - Chiral asymmetric buildings (`pumpjack`, `oil_refinery`, `burner_mining_drill`, etc.): true 2D
 *   reflection — reverses `dir` when parallel to the flip axis AND toggles `flipped` on both axes.
 * - Centered-port fluid assemblers (`assembling_machine_2`/`3`): reverses `dir` when flipped along
 *   their fluid axis and keeps `flipped = false` (no double-inversion).
 * - Inserters / default: parallel reverses `dir`, perpendicular toggles `flipped` (drop-lane swap).
 */
export function computeEntityFlipTransformInto(
  dir: CapytorioGridDir,
  flipped: boolean,
  axis: CapytorioFlipAxis,
  out: EntityFlipTransformResult,
  toolOrVariantId?: string
): EntityFlipTransformResult {
  const isParallel =
    (axis === 'vertical' && (dir === 0 || dir === 2)) ||
    (axis === 'horizontal' && (dir === 1 || dir === 3));
  if (isCapytorioCenteredFluidAssembler(toolOrVariantId)) {
    out.dir = isParallel ? (((dir + 2) & 3) as CapytorioGridDir) : dir;
    out.flipped = false;
    return out;
  }
  if (isCapytorioChiralBuilding(toolOrVariantId)) {
    out.dir = isParallel ? (((dir + 2) & 3) as CapytorioGridDir) : dir;
    out.flipped = !flipped;
    return out;
  }
  if (isParallel) {
    out.dir = ((dir + 2) & 3) as CapytorioGridDir;
    out.flipped = flipped;
  } else {
    out.dir = dir;
    out.flipped = !flipped;
  }
  return out;
}

export function computeEntityFlipTransform(
  dir: CapytorioGridDir,
  flipped: boolean,
  axis: CapytorioFlipAxis,
  toolOrVariantId?: string
): EntityFlipTransformResult {
  return computeEntityFlipTransformInto(dir, flipped, axis, { dir, flipped }, toolOrVariantId);
}

/**
 * FFF-442 canonical inserter belt drop-lane rule (`0 = Left`, `1 = Right` relative to belt travel):
 * - Perpendicular belt: default (`!flipped`) drops on the FAR lane; `flipped` drops on the NEAR lane.
 * - Parallel belt (along or against): default (`!flipped`) drops on the RIGHT-HAND lane from
 *   the inserter's facing perspective; `flipped` drops on the LEFT-HAND lane.
 */
export function computeInserterBeltDropLane(
  inserterDir: CapytorioGridDir,
  beltDir: CapytorioGridDir,
  inserterFlipped: boolean = false
): 0 | 1 {
  const iDx = CAPYTORIO_DIR_DX[inserterDir];
  const iDz = CAPYTORIO_DIR_DZ[inserterDir];
  const bDx = CAPYTORIO_DIR_DX[beltDir];
  const bDz = CAPYTORIO_DIR_DZ[beltDir];
  const dot = iDx * bDx + iDz * bDz;
  if (dot === 0) {
    // Perpendicular: belt right vector = (-bDz, bDx)
    const bRightDx = -bDz;
    const bRightDz = bDx;
    const approachesFromBeltLeft = iDx === bRightDx && iDz === bRightDz;
    const farLane: 0 | 1 = approachesFromBeltLeft ? 1 : 0;
    return inserterFlipped ? (farLane === 1 ? 0 : 1) : farLane;
  }
  // Parallel (along or opposing): inserter's right-hand side equals belt's right lane iff same direction
  const sameDir = inserterDir === beltDir;
  const defaultLane: 0 | 1 = sameDir ? 1 : 0;
  return inserterFlipped ? (defaultLane === 1 ? 0 : 1) : defaultLane;
}

/**
 * Zero-allocation world-space drop-lane arrow offset (`±0.22` tile units) from target tile center
 * for inserter Alt-mode chevrons and cursor ghost previews.
 */
export function computeInserterDropOffsetInto(
  inserterDir: CapytorioGridDir,
  targetBeltDir: CapytorioGridDir | null,
  inserterFlipped: boolean,
  tileSize: number,
  out: InserterDropOffsetCoords
): InserterDropOffsetCoords {
  const offsetMag = tileSize * 0.22;
  if (targetBeltDir !== null) {
    const lane = computeInserterBeltDropLane(inserterDir, targetBeltDir, inserterFlipped);
    const bDx = CAPYTORIO_DIR_DX[targetBeltDir];
    const bDz = CAPYTORIO_DIR_DZ[targetBeltDir];
    const bRightDx = -bDz;
    const bRightDz = bDx;
    const sign = lane === 1 ? 1 : -1;
    out.dx = bRightDx * sign * offsetMag;
    out.dz = bRightDz * sign * offsetMag;
    return out;
  }
  // Fallback when no belt is under the drop tile yet: offset laterally along inserter right/left
  const iDx = CAPYTORIO_DIR_DX[inserterDir];
  const iDz = CAPYTORIO_DIR_DZ[inserterDir];
  const iRightDx = -iDz;
  const iRightDz = iDx;
  const sign = inserterFlipped ? -1 : 1;
  out.dx = iRightDx * sign * offsetMag;
  out.dz = iRightDz * sign * offsetMag;
  return out;
}

export type InserterDropLaneBadge = 'Far Lane' | 'Near Lane' | 'Left Lane' | 'Right Lane';

/**
 * Human-readable FFF-442 inserter drop-lane badge for placement and entity-inspector UI.
 * Perpendicular belts report Far/Near lane; parallel belts (or unplaced ghost fallback)
 * report Right/Left lane matching `computeInserterBeltDropLane` and `computeInserterDropOffsetInto`.
 */
export function describeInserterDropLaneBadge(
  inserterDir: CapytorioGridDir,
  targetBeltDir: CapytorioGridDir | null,
  inserterFlipped: boolean
): InserterDropLaneBadge {
  if (targetBeltDir !== null) {
    const isPerpendicular = (inserterDir % 2) !== (targetBeltDir % 2);
    if (isPerpendicular) {
      return inserterFlipped ? 'Near Lane' : 'Far Lane';
    }
    const lane = computeInserterBeltDropLane(inserterDir, targetBeltDir, inserterFlipped);
    return lane === 1 ? 'Right Lane' : 'Left Lane';
  }
  return inserterFlipped ? 'Left Lane' : 'Right Lane';
}

/**
 * Zero-allocation version of `computeMachineFrontEjectTile` that writes directly into `out`.
 *
 * For odd front-edge spans (`1×1`, `3×3`, etc.) the output sits on the exact center tile.
 * For even front-edge spans (`2×2` Burner mining drill) it follows Factorio's 90°-symmetric
 * side chute: Left side of the front edge when `flipped === false` (`vector_to_place_result`
 * `{-0.5, -1.3}` facing North), and Right side of the front edge when `flipped === true`.
 */
export function computeMachineFrontEjectTileInto(
  gx: number,
  gz: number,
  width: number,
  height: number,
  dir: CapytorioGridDir,
  out: MachineFrontEjectCoords,
  flipped: boolean = false
): MachineFrontEjectCoords {
  const lowX = gx + Math.floor((width - 1) * 0.5);
  const highX = gx + Math.ceil((width - 1) * 0.5);
  const lowZ = gz + Math.floor((height - 1) * 0.5);
  const highZ = gz + Math.ceil((height - 1) * 0.5);
  if (dir === 0) {
    // North (-Z): Left = West (lowX), Right = East (highX)
    const x = flipped ? highX : lowX;
    out.targetGx = x;
    out.targetGz = gz - 1;
    out.edgeGx = x;
    out.edgeGz = gz;
    return out;
  }
  if (dir === 1) {
    // East (+X): Left = North (lowZ), Right = South (highZ)
    const z = flipped ? highZ : lowZ;
    out.targetGx = gx + width;
    out.targetGz = z;
    out.edgeGx = gx + width - 1;
    out.edgeGz = z;
    return out;
  }
  if (dir === 2) {
    // South (+Z): Left = East (highX), Right = West (lowX)
    const x = flipped ? lowX : highX;
    out.targetGx = x;
    out.targetGz = gz + height;
    out.edgeGx = x;
    out.edgeGz = gz + height - 1;
    return out;
  }
  // West (-X): Left = South (highZ), Right = North (lowZ)
  const z = flipped ? lowZ : highZ;
  out.targetGx = gx - 1;
  out.targetGz = z;
  out.edgeGx = gx;
  out.edgeGz = z;
  return out;
}

/**
 * Computes the canonical front output/eject tile and edge tile for a rectangular machine footprint.
 */
export function computeMachineFrontEjectTile(
  gx: number,
  gz: number,
  width: number,
  height: number,
  dir: CapytorioGridDir,
  flipped: boolean = false
): MachineFrontEjectCoords {
  return computeMachineFrontEjectTileInto(
    gx,
    gz,
    width,
    height,
    dir,
    {
      targetGx: 0,
      targetGz: 0,
      edgeGx: 0,
      edgeGz: 0,
    },
    flipped
  );
}

/**
 * Zero-allocation version of `computeSplitterPorts` that writes directly into `out`.
 */
export function computeSplitterPortsInto(
  gx: number,
  gz: number,
  dir: CapytorioGridDir,
  out: SplitterPortCoords
): SplitterPortCoords {
  const fwdDx = CAPYTORIO_DIR_DX[dir];
  const fwdDz = CAPYTORIO_DIR_DZ[dir];
  let leftGx = gx;
  let leftGz = gz;
  let rightGx = gx;
  let rightGz = gz;

  if (dir === 0) {
    leftGx = gx;
    leftGz = gz;
    rightGx = gx + 1;
    rightGz = gz;
  } else if (dir === 1) {
    leftGx = gx;
    leftGz = gz;
    rightGx = gx;
    rightGz = gz + 1;
  } else if (dir === 2) {
    leftGx = gx + 1;
    leftGz = gz;
    rightGx = gx;
    rightGz = gz;
  } else {
    leftGx = gx;
    leftGz = gz + 1;
    rightGx = gx;
    rightGz = gz;
  }

  out.leftGx = leftGx;
  out.leftGz = leftGz;
  out.rightGx = rightGx;
  out.rightGz = rightGz;
  out.leftOutGx = leftGx + fwdDx;
  out.leftOutGz = leftGz + fwdDz;
  out.rightOutGx = rightGx + fwdDx;
  out.rightOutGz = rightGz + fwdDz;
  return out;
}

/**
 * Returns the canonical Left (side 0) and Right (side 1) sub-tile coordinates of a 2x1 / 1x2 Splitter
 * relative to its forward direction `dir`, plus their corresponding forward exit tiles.
 */
export function computeSplitterPorts(
  gx: number,
  gz: number,
  dir: CapytorioGridDir
): SplitterPortCoords {
  return computeSplitterPortsInto(gx, gz, dir, {
    leftGx: 0,
    leftGz: 0,
    rightGx: 0,
    rightGz: 0,
    leftOutGx: 0,
    leftOutGz: 0,
    rightOutGx: 0,
    rightOutGz: 0,
  });
}

/**
 * Computes electrical grid satisfaction ratio clamped to [0, 1].
 * When demand is 0, grid is trivially 100% satisfied (1.0) if any power exists, or 1.0 idle.
 */
export function computePowerGridSatisfaction(supplyKw: number, demandKw: number): number {
  const cleanDemand = Math.max(0, Number.isFinite(demandKw) ? demandKw : 0);
  const cleanSupply = Math.max(0, Number.isFinite(supplyKw) ? supplyKw : 0);
  if (cleanDemand <= 0.0001) return 1.0;
  return Math.max(0, Math.min(1, +(cleanSupply / cleanDemand).toFixed(4)));
}

export type SmartBeltDragFlowMode = 'undecided' | 'forward' | 'reverse_pull';

export interface SmartBeltDragStep {
  gx: number;
  gz: number;
  travelDir: CapytorioGridDir;
}

/**
 * Returns true if the given tool/item ID places a Transport Belt tier.
 */
export function isCapytorioBeltToolId(toolOrType: string): boolean {
  return (
    toolOrType === 'belt' ||
    toolOrType === 'transport_belt' ||
    toolOrType === 'fast_transport_belt' ||
    toolOrType === 'express_transport_belt' ||
    toolOrType === 'turbo_transport_belt'
  );
}

/**
 * Returns the opposite cardinal grid direction (180 degrees).
 */
export function oppositeCapytorioDir(dir: CapytorioGridDir): CapytorioGridDir {
  return ((dir + 2) & 3) as CapytorioGridDir;
}

/**
 * Resolves the dominant cardinal direction from one grid tile to another.
 * Returns null if both coordinates are identical.
 */
export function computeOrthogonalDir(
  fromGx: number,
  fromGz: number,
  toGx: number,
  toGz: number
): CapytorioGridDir | null {
  const dx = toGx - fromGx;
  const dz = toGz - fromGz;
  if (dx === 0 && dz === 0) return null;
  if (Math.abs(dx) >= Math.abs(dz)) {
    return dx > 0 ? 1 : 3;
  }
  return dz > 0 ? 2 : 0;
}

/**
 * Generates a gap-free 4-connected orthogonal sequence of grid steps from (fromGx, fromGz)
 * exclusive to (toGx, toGz) inclusive. Preserves the active axis first when `preferredAxisDir`
 * is provided so straight belt runs and 90-degree L-corners stay crisp even on fast pointer sweeps.
 */
export function computeSmartBeltDragSteps(
  fromGx: number,
  fromGz: number,
  toGx: number,
  toGz: number,
  preferredAxisDir: CapytorioGridDir | null = null,
  maxSteps: number = 64
): SmartBeltDragStep[] {
  const dx = toGx - fromGx;
  const dz = toGz - fromGz;
  if (dx === 0 && dz === 0) return [];
  const cap = Math.max(1, Math.floor(maxSteps));
  const steps: SmartBeltDragStep[] = [];

  const stepXFirst =
    preferredAxisDir !== null
      ? preferredAxisDir === 1 || preferredAxisDir === 3
      : Math.abs(dx) >= Math.abs(dz);

  let cx = fromGx;
  let cz = fromGz;

  const walkX = () => {
    const dirX: CapytorioGridDir = dx > 0 ? 1 : 3;
    const stepX = dx > 0 ? 1 : -1;
    while (cx !== toGx && steps.length < cap) {
      cx += stepX;
      steps.push({ gx: cx, gz: cz, travelDir: dirX });
    }
  };

  const walkZ = () => {
    const dirZ: CapytorioGridDir = dz > 0 ? 2 : 0;
    const stepZ = dz > 0 ? 1 : -1;
    while (cz !== toGz && steps.length < cap) {
      cz += stepZ;
      steps.push({ gx: cx, gz: cz, travelDir: dirZ });
    }
  };

  if (stepXFirst) {
    walkX();
    walkZ();
  } else {
    walkZ();
    walkX();
  }

  return steps;
}

/**
 * Determines whether a smart belt drag is flowing forward along the pointer motion ('forward')
 * or pulling a rotated tail belt's reversed direction through an existing belt line ('reverse_pull').
 */
export function resolveSmartBeltDragFlowMode(
  startBeltDir: CapytorioGridDir | null,
  firstStepDir: CapytorioGridDir,
  nextBeltDir: CapytorioGridDir | null
): 'forward' | 'reverse_pull' {
  if (
    startBeltDir !== null &&
    nextBeltDir !== null &&
    firstStepDir === oppositeCapytorioDir(startBeltDir) &&
    nextBeltDir !== startBeltDir
  ) {
    return 'reverse_pull';
  }
  return 'forward';
}

/**
 * Resolves the belt orientation to apply on a drag step given the resolved flow mode and
 * step travel direction.
 */
export function resolveSmartBeltStepTargetDir(
  flowMode: 'forward' | 'reverse_pull',
  travelDir: CapytorioGridDir
): CapytorioGridDir {
  return flowMode === 'reverse_pull' ? oppositeCapytorioDir(travelDir) : travelDir;
}

