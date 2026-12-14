import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Crosshair, Minus, Plus, RefreshCw, X } from 'lucide-react';
import {
  CAPYTORIO_MAP_PRESETS,
  type CapytorioMapGenConfig,
  type CapytorioMapPresetId,
} from '../core/CapytorioMapExchangeCodec';
import {
  CAPYTORIO_PLANET_IDS,
  CAPYTORIO_SPACE_PLANET_SPECS,
  type CapytorioPlanetId,
} from '../../engine/OrbitalFlightPhysics';
import {
  getLoadedCapytorioRuntime,
  loadCapytorioRuntime,
} from '../CapytorioModuleLoader';
import {
  CAPYTORIO_BTN_ACTIVE,
  CAPYTORIO_BTN_IDLE,
  CAPYTORIO_HEADER_BAR,
  CAPYTORIO_PANEL_FRAME,
} from './CapytorioTooltip';
import {
  WORLDGEN_PREVIEW_MODAL_CHUNKS_PER_AXIS,
  computeWorldGenPreviewCanvasTransform,
  computeWorldGenPreviewTargetChunk,
  createDefaultWorldGenPreviewCamera,
  panWorldGenPreviewCamera,
  selectWorldGenPreviewScale,
  shouldRebakeWorldGenPreview,
  worldTileToPreviewViewportPx,
  zoomWorldGenPreviewCamera,
  type WorldGenPreviewCamera,
  type WorldGenRenderedPreviewMeta,
} from './CapytorioWorldGenPreviewMath';

export interface CapytorioWorldGenPreviewModalProps {
  open: boolean;
  planetId: CapytorioPlanetId;
  draft: CapytorioMapGenConfig;
  onSelectPlanet: (planetId: CapytorioPlanetId) => void;
  onSelectPreset: (presetId: CapytorioMapPresetId) => void;
  onRandomizeSeed: () => void;
  onClose: () => void;
}

export const CapytorioWorldGenPreviewModal: React.FC<CapytorioWorldGenPreviewModalProps> = ({
  open,
  planetId,
  draft,
  onSelectPlanet,
  onSelectPreset,
  onRandomizeSeed,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pointerDownOutsideRef = useRef(false);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const renderSeqRef = useRef(0);
  const rebakeTimerRef = useRef<number | null>(null);

  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({ w: 420, h: 420 });
  const [camera, setCamera] = useState<WorldGenPreviewCamera>(() =>
    createDefaultWorldGenPreviewCamera(420)
  );
  const [renderedMeta, setRenderedMeta] = useState<WorldGenRenderedPreviewMeta | null>(null);
  const [isBaking, setIsBaking] = useState(false);

  const viewportSizeRef = useRef(viewportSize);
  viewportSizeRef.current = viewportSize;
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const renderedMetaRef = useRef<WorldGenRenderedPreviewMeta | null>(renderedMeta);
  renderedMetaRef.current = renderedMeta;
  const lastConfigKeyRef = useRef<string>('');

  // Sync native <dialog> top-layer modal open/close state
  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open) {
      if (!dlg.open) {
        if (typeof dlg.showModal === 'function') {
          dlg.showModal();
        } else {
          dlg.setAttribute('open', '');
        }
      }
    } else if (dlg.open) {
      if (typeof dlg.close === 'function') {
        dlg.close();
      } else {
        dlg.removeAttribute('open');
      }
    }
  }, [open]);

  // Observe viewport dimensions while open
  useEffect(() => {
    if (!open) return;
    const el = viewportRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(180, Math.round(rect.width));
      const h = Math.max(180, Math.round(rect.height));
      setViewportSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [open]);

  // Reset camera to spawn (0, 0) whenever modal opens
  useEffect(() => {
    if (!open) {
      activePointersRef.current.clear();
      if (rebakeTimerRef.current !== null) {
        window.clearTimeout(rebakeTimerRef.current);
        rebakeTimerRef.current = null;
      }
      return;
    }
    const rect = viewportRef.current?.getBoundingClientRect();
    const measuredW = rect && rect.width >= 180 ? Math.round(rect.width) : viewportSizeRef.current.w;
    const measuredH = rect && rect.height >= 180 ? Math.round(rect.height) : viewportSizeRef.current.h;
    viewportSizeRef.current = { w: measuredW, h: measuredH };
    setViewportSize((prev) => (prev.w === measuredW && prev.h === measuredH ? prev : { w: measuredW, h: measuredH }));
    const nextCam = createDefaultWorldGenPreviewCamera(Math.min(measuredW, measuredH));
    cameraRef.current = nextCam;
    setCamera(nextCam);
    renderedMetaRef.current = null;
    setRenderedMeta(null);
  }, [open]);

  // Non-passive wheel listener for smooth zoom-to-cursor without page scroll
  useEffect(() => {
    if (!open) return;
    const el = viewportRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = el.getBoundingClientRect();
      const localX = e.clientX - rect.left;
      const localY = e.clientY - rect.top;
      const clampedDelta = Math.max(-240, Math.min(240, e.deltaY));
      const factor = Math.pow(1.0022, clampedDelta);
      setCamera((prev) => {
        const next = zoomWorldGenPreviewCamera(prev, factor, localX, localY, rect.width, rect.height);
        cameraRef.current = next;
        return next;
      });
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [open]);

  // Off-thread WASM preview rebaking whenever seed/planet/config changes or camera pans/zooms
  useEffect(() => {
    if (!open) return;
    const configKey = `${planetId}:${JSON.stringify(draft)}`;
    const configChanged = lastConfigKeyRef.current !== configKey;
    const maxDim = Math.max(viewportSize.w, viewportSize.h);
    const targetScale = selectWorldGenPreviewScale(
      maxDim,
      camera.tilesPerCssPx,
      WORLDGEN_PREVIEW_MODAL_CHUNKS_PER_AXIS
    );
    const { centerChunkX, centerChunkY } = computeWorldGenPreviewTargetChunk(camera, targetScale);
    const needsBake =
      configChanged ||
      shouldRebakeWorldGenPreview(
        camera,
        renderedMetaRef.current,
        targetScale,
        centerChunkX,
        centerChunkY
      );
    if (!needsBake) return;

    if (rebakeTimerRef.current !== null) {
      window.clearTimeout(rebakeTimerRef.current);
      rebakeTimerRef.current = null;
    }

    const delayMs = configChanged || !renderedMetaRef.current ? 0 : 110;
    const runBake = () => {
      rebakeTimerRef.current = null;
      const seq = ++renderSeqRef.current;
      setIsBaking(true);
      void (async () => {
        try {
          const rt = getLoadedCapytorioRuntime() ?? (await loadCapytorioRuntime());
          if (seq !== renderSeqRef.current) return;
          const preview = await rt.renderCapytorioPlanetPreviewRgbaAsync(
            planetId,
            draft,
            targetScale,
            WORLDGEN_PREVIEW_MODAL_CHUNKS_PER_AXIS,
            centerChunkX,
            centerChunkY
          );
          if (seq !== renderSeqRef.current) return;
          const canvas = canvasRef.current;
          if (!canvas) return;
          if (canvas.width !== preview.size || canvas.height !== preview.size) {
            canvas.width = preview.size;
            canvas.height = preview.size;
          }
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          const imgData = ctx.createImageData(preview.size, preview.size);
          imgData.data.set(preview.rgba);
          ctx.putImageData(imgData, 0, 0);
          lastConfigKeyRef.current = configKey;
          const nextMeta: WorldGenRenderedPreviewMeta = {
            size: preview.size,
            scale: targetScale,
            centerChunkX,
            centerChunkY,
          };
          renderedMetaRef.current = nextMeta;
          setRenderedMeta(nextMeta);
        } finally {
          if (seq === renderSeqRef.current) {
            setIsBaking(false);
          }
        }
      })();
    };

    if (delayMs === 0) {
      runBake();
    } else {
      rebakeTimerRef.current = window.setTimeout(runBake, delayMs);
    }

    return () => {
      if (rebakeTimerRef.current !== null) {
        window.clearTimeout(rebakeTimerRef.current);
        rebakeTimerRef.current = null;
      }
    };
  }, [open, planetId, draft, camera, viewportSize.w, viewportSize.h]);

  const handleResetView = useCallback(() => {
    const minDim = Math.min(viewportSizeRef.current.w, viewportSizeRef.current.h);
    const nextCam = createDefaultWorldGenPreviewCamera(minDim);
    cameraRef.current = nextCam;
    setCamera(nextCam);
  }, []);

  const handleZoomByFactor = useCallback((factor: number) => {
    const { w, h } = viewportSizeRef.current;
    setCamera((prev) => {
      const next = zoomWorldGenPreviewCamera(prev, factor, w * 0.5, h * 0.5, w, h);
      cameraRef.current = next;
      return next;
    });
  }, []);

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const el = viewportRef.current;
    if (!el) return;
    if (typeof el.setPointerCapture === 'function') {
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic pointer events without active capture
      }
    }
    const rect = el.getBoundingClientRect();
    activePointersRef.current.set(e.pointerId, {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pointers = activePointersRef.current;
    const prevPos = pointers.get(e.pointerId);
    if (!prevPos) return;
    const el = viewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const currX = e.clientX - rect.left;
    const currY = e.clientY - rect.top;

    if (pointers.size === 1) {
      const dx = currX - prevPos.x;
      const dy = currY - prevPos.y;
      pointers.set(e.pointerId, { x: currX, y: currY });
      if (dx !== 0 || dy !== 0) {
        setCamera((prev) => {
          const next = panWorldGenPreviewCamera(prev, dx, dy);
          cameraRef.current = next;
          return next;
        });
      }
      return;
    }

    if (pointers.size >= 2) {
      const entries = Array.from(pointers.entries());
      const otherEntry = entries.find(([id]) => id !== e.pointerId);
      if (!otherEntry) return;
      const other = otherEntry[1];
      const prevMidX = (prevPos.x + other.x) * 0.5;
      const prevMidY = (prevPos.y + other.y) * 0.5;
      const currMidX = (currX + other.x) * 0.5;
      const currMidY = (currY + other.y) * 0.5;
      const prevDist = Math.hypot(prevPos.x - other.x, prevPos.y - other.y);
      const currDist = Math.hypot(currX - other.x, currY - other.y);
      pointers.set(e.pointerId, { x: currX, y: currY });

      setCamera((prev) => {
        let next = panWorldGenPreviewCamera(prev, currMidX - prevMidX, currMidY - prevMidY);
        if (prevDist > 8 && currDist > 8) {
          next = zoomWorldGenPreviewCamera(
            next,
            prevDist / currDist,
            currMidX,
            currMidY,
            rect.width,
            rect.height
          );
        }
        cameraRef.current = next;
        return next;
      });
    }
  };

  const handleViewportPointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    const el = viewportRef.current;
    if (el && typeof el.releasePointerCapture === 'function') {
      try {
        if (el.hasPointerCapture?.(e.pointerId)) {
          el.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore if capture was already released
      }
    }
  };

  const handleViewportDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = viewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;
    setCamera((prev) => {
      const next = zoomWorldGenPreviewCamera(prev, 0.6, localX, localY, rect.width, rect.height);
      cameraRef.current = next;
      return next;
    });
  };

  const isPointOutsideDialog = (dlg: HTMLDialogElement, x: number, y: number): boolean => {
    const r = dlg.getBoundingClientRect();
    return x < r.left || x > r.right || y < r.top || y > r.bottom;
  };

  const handleDialogPointerDown = (e: React.PointerEvent<HTMLDialogElement>) => {
    e.stopPropagation();
    if (typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype) {
      return;
    }
    pointerDownOutsideRef.current =
      e.target === e.currentTarget && isPointOutsideDialog(e.currentTarget, e.clientX, e.clientY);
  };

  const handleDialogPointerUp = (e: React.PointerEvent<HTMLDialogElement>) => {
    e.stopPropagation();
    if (typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype) {
      return;
    }
    const startedOutside = pointerDownOutsideRef.current;
    pointerDownOutsideRef.current = false;
    if (
      startedOutside &&
      e.target === e.currentTarget &&
      isPointOutsideDialog(e.currentTarget, e.clientX, e.clientY)
    ) {
      onClose();
    }
  };

  const spec = CAPYTORIO_SPACE_PLANET_SPECS[planetId];
  const canvasTransform = renderedMeta
    ? computeWorldGenPreviewCanvasTransform(camera, renderedMeta)
    : null;
  const spawnPx = worldTileToPreviewViewportPx(camera, 0, 0, viewportSize.w, viewportSize.h);
  const spawnVisible =
    spawnPx.x >= -24 &&
    spawnPx.x <= viewportSize.w + 24 &&
    spawnPx.y >= -24 &&
    spawnPx.y <= viewportSize.h + 24;
  const visibleSpanTiles = Math.round(Math.min(viewportSize.w, viewportSize.h) * camera.tilesPerCssPx);

  return (
    <dialog
      ref={dialogRef}
      data-testid="capytorio-worldgen-preview-modal"
      aria-labelledby="capytorio-worldgen-preview-modal-title"
      onClose={onClose}
      onPointerDown={handleDialogPointerDown}
      onPointerUp={handleDialogPointerUp}
      onWheel={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="capy-native-dialog m-auto w-[min(94vw,760px)] h-[min(86dvh,760px)] max-w-none max-h-none p-0 bg-transparent border-0 text-[#e6e8ec] overflow-visible"
    >
      <div className={`w-full h-full flex flex-col overflow-hidden ${CAPYTORIO_PANEL_FRAME}`}>
        {/* Header */}
        <div className={CAPYTORIO_HEADER_BAR}>
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              aria-hidden="true"
              style={{ backgroundColor: spec.colorCss }}
              className="w-2.5 h-2.5 rounded-full shrink-0"
            />
            <h3
              id="capytorio-worldgen-preview-modal-title"
              className="text-[11px] font-bold tracking-wider uppercase text-[#f4b054] truncate"
            >
              {spec.name} Preview
            </h3>
            <span className="text-[10px] font-mono tabular-nums text-[#9aa0ac] truncate">
              #{draft.seed}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-testid="worldgen-preview-modal-randomize-btn"
              onClick={onRandomizeSeed}
              title="Generate a fresh random seed"
              className={`h-6 px-2 rounded-[2px] text-[10px] font-mono flex items-center gap-1 cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
            >
              <RefreshCw className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Random</span>
            </button>
            <button
              type="button"
              data-testid="capytorio-worldgen-preview-close-btn"
              onClick={onClose}
              aria-label="Close Planet Terrain Preview"
              className={`w-6 h-6 rounded-[2px] flex items-center justify-center cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Planet Switcher + Preset Selector Bar */}
        <div className="px-2 py-1.5 bg-[#1b1e24] border-b border-[#343844] flex items-center gap-1.5 shrink-0">
          <div className="grid grid-cols-5 gap-1 flex-1 min-w-0">
            {CAPYTORIO_PLANET_IDS.map((pid) => {
              const pSpec = CAPYTORIO_SPACE_PLANET_SPECS[pid];
              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => onSelectPlanet(pid)}
                  className={`h-6 px-1 rounded-[2px] text-[9.5px] font-mono font-semibold flex items-center justify-center gap-1 cursor-pointer truncate ${
                    planetId === pid ? CAPYTORIO_BTN_ACTIVE : CAPYTORIO_BTN_IDLE
                  }`}
                >
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: pSpec.colorCss }}
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                  />
                  <span className="truncate">{pSpec.shortLabel}</span>
                </button>
              );
            })}
          </div>
          <select
            aria-label="World Preset"
            value={draft.preset}
            onChange={(e) => {
              const val = e.target.value;
              if (val !== 'custom') {
                onSelectPreset(val as CapytorioMapPresetId);
              }
            }}
            className="w-[96px] sm:w-[116px] shrink-0 h-6 px-1.5 rounded-[2px] bg-[#0e1013] border border-[#4a4f5b] focus:border-[#f4b054] focus:outline-none text-[10px] font-mono text-[#e6e8ec] cursor-pointer"
          >
            {CAPYTORIO_MAP_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id} className="bg-[#15181e] text-[#e6e8ec]">
                {preset.label}
              </option>
            ))}
            {draft.preset === 'custom' && (
              <option value="custom" className="bg-[#15181e] text-[#f4b054]">
                Custom
              </option>
            )}
          </select>
        </div>

        {/* Interactive Pan & Zoom Viewport */}
        <div
          ref={viewportRef}
          data-testid="worldgen-preview-modal-viewport"
          onPointerDown={handleViewportPointerDown}
          onPointerMove={handleViewportPointerMove}
          onPointerUp={handleViewportPointerUpOrCancel}
          onPointerCancel={handleViewportPointerUpOrCancel}
          onDoubleClick={handleViewportDoubleClick}
          className="flex-1 min-h-0 relative overflow-hidden bg-[#0a0c10] select-none touch-none cursor-grab active:cursor-grabbing"
        >
          <canvas
            ref={canvasRef}
            data-testid="worldgen-preview-modal-canvas"
            width={256}
            height={256}
            style={
              canvasTransform
                ? {
                    width: `${canvasTransform.cssSize}px`,
                    height: `${canvasTransform.cssSize}px`,
                    transform: `translate(calc(-50% + ${canvasTransform.offsetX}px), calc(-50% + ${canvasTransform.offsetY}px))`,
                  }
                : { width: '100%', height: '100%', transform: 'translate(-50%, -50%)' }
            }
            className="absolute left-1/2 top-1/2 max-w-none block pointer-events-none [image-rendering:pixelated]"
          />

          {/* Spawn (0, 0) Crosshair Marker */}
          {spawnVisible && (
            <div
              aria-hidden="true"
              style={{ left: `${spawnPx.x}px`, top: `${spawnPx.y}px` }}
              className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center"
            >
              <div className="w-3.5 h-3.5 rounded-full border border-[#f4b054] bg-[#f4b054]/20 shadow-[0_0_0_1px_rgba(0,0,0,0.85)]" />
              <span className="mt-0.5 px-1 rounded bg-black/75 text-[8.5px] font-mono text-[#f4b054] whitespace-nowrap">
                Spawn
              </span>
            </div>
          )}

          {/* Top-Left Hint Pill */}
          <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/70 border border-white/10 text-[9.5px] font-mono text-zinc-300 pointer-events-none">
            Drag to pan · Pinch or scroll to zoom
          </div>

          {/* Bottom-Left Coordinate & Scale HUD */}
          <div className="absolute bottom-2 left-2 px-2 py-1 rounded bg-black/75 border border-white/10 text-[10px] font-mono tabular-nums text-zinc-200 pointer-events-none flex items-center gap-2">
            <span>
              ({Math.round(camera.centerTileX)}, {Math.round(camera.centerTileZ)})
            </span>
            <span className="text-zinc-400">~{visibleSpanTiles}t</span>
            {renderedMeta && <span className="text-[#f4b054]">1:{renderedMeta.scale}</span>}
            {isBaking && <span className="text-sky-300">Baking...</span>}
          </div>

          {/* Bottom-Right Zoom & Reset Controls */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute bottom-2 right-2 flex items-center gap-1"
          >
            <button
              type="button"
              data-testid="worldgen-preview-zoom-in-btn"
              onClick={() => handleZoomByFactor(0.65)}
              title="Zoom In"
              aria-label="Zoom in terrain preview"
              className={`w-7 h-7 rounded-[2px] flex items-center justify-center cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              data-testid="worldgen-preview-zoom-out-btn"
              onClick={() => handleZoomByFactor(1.54)}
              title="Zoom Out"
              aria-label="Zoom out terrain preview"
              className={`w-7 h-7 rounded-[2px] flex items-center justify-center cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
            >
              <Minus className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              data-testid="worldgen-preview-reset-btn"
              onClick={handleResetView}
              title="Reset view to Spawn (0, 0)"
              aria-label="Reset preview to Spawn"
              className={`h-7 px-2 rounded-[2px] text-[10px] font-mono flex items-center gap-1 cursor-pointer ${CAPYTORIO_BTN_IDLE}`}
            >
              <Crosshair className="w-3 h-3" aria-hidden="true" />
              <span>Spawn</span>
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
};
