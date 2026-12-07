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

/**
 * Returns true if the given building tool/variant supports horizontal flipping to switch
 * its asymmetric side output (Factorio 2.1 Burner mining drill left/right output chute).
 */
export function canCapytorioToolFlip(toolOrVariantId?: string): boolean {
  return toolOrVariantId === 'burner_mining_drill';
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

