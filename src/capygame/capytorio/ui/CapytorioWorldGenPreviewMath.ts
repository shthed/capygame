/**
 * Pure pan, zoom, and chunk-alignment math for the interactive World Generator
 * planet terrain preview modal.
 */

export const WORLDGEN_PREVIEW_CHUNK_SIZE = 32;
export const WORLDGEN_PREVIEW_MODAL_CHUNKS_PER_AXIS = 8;
export const WORLDGEN_PREVIEW_SCALES = [1, 2, 4, 8, 16] as const;
export type WorldGenPreviewScale = (typeof WORLDGEN_PREVIEW_SCALES)[number];

export const WORLDGEN_PREVIEW_MIN_TILES_PER_PX = 0.25;
export const WORLDGEN_PREVIEW_MAX_TILES_PER_PX = 20;
export const WORLDGEN_PREVIEW_DEFAULT_SPAN_TILES = 768;

export interface WorldGenPreviewCamera {
  /** World tile X coordinate at the center of the preview viewport. */
  centerTileX: number;
  /** World tile Z coordinate at the center of the preview viewport. */
  centerTileZ: number;
  /** How many world tiles map to 1 CSS pixel (smaller = zoomed in closer). */
  tilesPerCssPx: number;
}

export interface WorldGenRenderedPreviewMeta {
  size: number;
  scale: WorldGenPreviewScale;
  centerChunkX: number;
  centerChunkY: number;
}

export function clampWorldGenTilesPerPx(tilesPerCssPx: number): number {
  if (!Number.isFinite(tilesPerCssPx)) return 2;
  return Math.max(
    WORLDGEN_PREVIEW_MIN_TILES_PER_PX,
    Math.min(WORLDGEN_PREVIEW_MAX_TILES_PER_PX, tilesPerCssPx)
  );
}

export function createDefaultWorldGenPreviewCamera(viewportMinPx: number): WorldGenPreviewCamera {
  const safeMin = Math.max(180, Number.isFinite(viewportMinPx) ? viewportMinPx : 360);
  return {
    centerTileX: 0,
    centerTileZ: 0,
    tilesPerCssPx: clampWorldGenTilesPerPx(WORLDGEN_PREVIEW_DEFAULT_SPAN_TILES / safeMin),
  };
}

/**
 * Picks the finest power-of-two WASM overview scale (`1..16`) whose rendered texture
 * (`chunksPerAxis * 32 * scale` world tiles wide) covers the current viewport with
 * pan headroom while keeping detail crisp.
 */
export function selectWorldGenPreviewScale(
  viewportMaxPx: number,
  tilesPerCssPx: number,
  chunksPerAxis: number = WORLDGEN_PREVIEW_MODAL_CHUNKS_PER_AXIS
): WorldGenPreviewScale {
  const safeMaxPx = Math.max(120, Number.isFinite(viewportMaxPx) ? viewportMaxPx : 360);
  const safeTilesPerPx = clampWorldGenTilesPerPx(tilesPerCssPx);
  const texturePx = Math.max(64, chunksPerAxis * WORLDGEN_PREVIEW_CHUNK_SIZE);
  // Request ~1.22x viewport span so slight pans do not expose blank borders while keeping detail crisp
  const desiredWorldSpan = safeMaxPx * safeTilesPerPx * 1.22;
  const minScale = desiredWorldSpan / texturePx;
  for (const candidate of WORLDGEN_PREVIEW_SCALES) {
    if (candidate >= minScale) {
      return candidate;
    }
  }
  return WORLDGEN_PREVIEW_SCALES[WORLDGEN_PREVIEW_SCALES.length - 1];
}

export function computeWorldGenPreviewTargetChunk(
  camera: WorldGenPreviewCamera,
  scale: WorldGenPreviewScale
): { centerChunkX: number; centerChunkY: number } {
  const chunkWorldSpan = WORLDGEN_PREVIEW_CHUNK_SIZE * scale;
  return {
    centerChunkX: Math.round(camera.centerTileX / chunkWorldSpan),
    centerChunkY: Math.round(camera.centerTileZ / chunkWorldSpan),
  };
}

/**
 * Returns true when the current rendered buffer has drifted far enough from the
 * camera (or is at the wrong scale tier) that we should rebake in the worker.
 */
export function shouldRebakeWorldGenPreview(
  camera: WorldGenPreviewCamera,
  rendered: WorldGenRenderedPreviewMeta | null,
  targetScale: WorldGenPreviewScale,
  targetChunkX: number,
  targetChunkY: number
): boolean {
  if (!rendered) return true;
  if (rendered.scale !== targetScale) return true;
  const chunkWorldSpan = WORLDGEN_PREVIEW_CHUNK_SIZE * targetScale;
  const driftX = Math.abs(camera.centerTileX - rendered.centerChunkX * chunkWorldSpan);
  const driftZ = Math.abs(camera.centerTileZ - rendered.centerChunkY * chunkWorldSpan);
  // Rebake once camera drifts >= 1 overview chunk away from the rendered chunk center
  return (
    (targetChunkX !== rendered.centerChunkX && driftX >= chunkWorldSpan * 0.75) ||
    (targetChunkY !== rendered.centerChunkY && driftZ >= chunkWorldSpan * 0.75)
  );
}

/**
 * Computes exact CSS size and center-relative pixel offset for placing a rendered
 * preview canvas inside the interactive viewport with zero sub-pixel jump across rebakes.
 */
export function computeWorldGenPreviewCanvasTransform(
  camera: WorldGenPreviewCamera,
  rendered: WorldGenRenderedPreviewMeta
): { cssSize: number; offsetX: number; offsetY: number } {
  const safeTilesPerPx = clampWorldGenTilesPerPx(camera.tilesPerCssPx);
  const worldSpan = rendered.size * rendered.scale;
  const renderedCenterTileX = rendered.centerChunkX * WORLDGEN_PREVIEW_CHUNK_SIZE * rendered.scale;
  const renderedCenterTileZ = rendered.centerChunkY * WORLDGEN_PREVIEW_CHUNK_SIZE * rendered.scale;
  return {
    cssSize: worldSpan / safeTilesPerPx,
    offsetX: (renderedCenterTileX - camera.centerTileX) / safeTilesPerPx,
    offsetY: (renderedCenterTileZ - camera.centerTileZ) / safeTilesPerPx,
  };
}

/**
 * Applies a pan delta in CSS pixels to the camera.
 */
export function panWorldGenPreviewCamera(
  camera: WorldGenPreviewCamera,
  deltaCssX: number,
  deltaCssY: number
): WorldGenPreviewCamera {
  return {
    centerTileX: camera.centerTileX - deltaCssX * camera.tilesPerCssPx,
    centerTileZ: camera.centerTileZ - deltaCssY * camera.tilesPerCssPx,
    tilesPerCssPx: camera.tilesPerCssPx,
  };
}

/**
 * Applies a zoom multiplier (`< 1` zooms in closer, `> 1` zooms out farther) around a
 * viewport-local anchor point `(anchorLocalX, anchorLocalY)` so the world tile under
 * the cursor or pinch midpoint remains stationary.
 */
export function zoomWorldGenPreviewCamera(
  camera: WorldGenPreviewCamera,
  tilesPerPxMultiplier: number,
  anchorLocalX: number,
  anchorLocalY: number,
  viewportW: number,
  viewportH: number
): WorldGenPreviewCamera {
  const nextTilesPerPx = clampWorldGenTilesPerPx(camera.tilesPerCssPx * tilesPerPxMultiplier);
  const dxFromCenter = anchorLocalX - viewportW * 0.5;
  const dyFromCenter = anchorLocalY - viewportH * 0.5;
  const anchorWorldX = camera.centerTileX + dxFromCenter * camera.tilesPerCssPx;
  const anchorWorldZ = camera.centerTileZ + dyFromCenter * camera.tilesPerCssPx;
  return {
    centerTileX: anchorWorldX - dxFromCenter * nextTilesPerPx,
    centerTileZ: anchorWorldZ - dyFromCenter * nextTilesPerPx,
    tilesPerCssPx: nextTilesPerPx,
  };
}

/**
 * Converts a world tile position (e.g., spawn `(0, 0)`) into viewport-local CSS coordinates.
 */
export function worldTileToPreviewViewportPx(
  camera: WorldGenPreviewCamera,
  tileX: number,
  tileZ: number,
  viewportW: number,
  viewportH: number
): { x: number; y: number } {
  return {
    x: viewportW * 0.5 + (tileX - camera.centerTileX) / camera.tilesPerCssPx,
    y: viewportH * 0.5 + (tileZ - camera.centerTileZ) / camera.tilesPerCssPx,
  };
}
