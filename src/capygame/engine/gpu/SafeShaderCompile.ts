import type * as THREE from 'three';

export interface SafeShaderCompileRenderer {
  compile: (
    scene: THREE.Object3D,
    camera: THREE.Camera,
    targetScene?: THREE.Scene | null
  ) => unknown;
  getContext?: () => WebGLRenderingContext | WebGL2RenderingContext | null;
}

/**
 * Collects one representative renderable per unique Material UUID from the given root(s),
 * skipping objects with missing or invisible materials.
 */
export function collectUniqueMaterialRenderables(
  targets: readonly (THREE.Object3D | null | undefined)[]
): THREE.Object3D[] {
  const seenMatIds = new Set<string>();
  const queue: THREE.Object3D[] = [];

  for (let t = 0; t < targets.length; t++) {
    const root = targets[t];
    if (!root) continue;
    root.traverse((obj) => {
      const rend = obj as THREE.Mesh;
      if (
        !rend.isMesh &&
        !(obj as THREE.Points).isPoints &&
        !(obj as THREE.Line).isLine &&
        !(obj as THREE.Sprite).isSprite
      ) {
        return;
      }
      const mat = rend.material;
      if (!mat) return;
      const mats = Array.isArray(mat) ? mat : [mat];
      let hasNewMat = false;
      for (let i = 0; i < mats.length; i++) {
        const m = mats[i];
        if (m && m.visible !== false && !seenMatIds.has(m.uuid)) {
          seenMatIds.add(m.uuid);
          hasNewMat = true;
        }
      }
      if (hasNewMat) {
        queue.push(obj);
      }
    });
  }

  return queue;
}

/**
 * Safely triggers shader program compilation for a single renderable without calling
 * Three.js r182's `WebGLRenderer.compileAsync`, whose un-cancellable internal
 * `setTimeout(checkMaterialsReady, 10)` timer throws an uncaught
 * `TypeError: Cannot read properties of undefined (reading 'isReady')` whenever a
 * material or renderer is disposed (or loses WebGL context) mid-flight.
 */
export function compileSingleObjectSafe(
  renderer: SafeShaderCompileRenderer | null | undefined,
  object: THREE.Object3D | null | undefined,
  camera: THREE.Camera,
  targetScene: THREE.Scene | null | undefined,
  isDisposed: () => boolean
): boolean {
  if (!renderer || !object || isDisposed()) return false;
  try {
    const gl = typeof renderer.getContext === 'function' ? renderer.getContext() : null;
    if (gl && typeof gl.isContextLost === 'function' && gl.isContextLost()) {
      return false;
    }
    renderer.compile(object, camera, targetScene ?? null);
    return true;
  } catch {
    return false;
  }
}

export function getMaterialShaderSignature(
  material: THREE.Material,
  obj: THREE.Object3D
): string {
  const std = material as THREE.MeshStandardMaterial;
  const shader = material as THREE.ShaderMaterial;
  const customKey =
    typeof material.customProgramCacheKey === 'function'
      ? material.customProgramCacheKey()
      : '';
  const objKind = (obj as THREE.InstancedMesh).isInstancedMesh
    ? 'I'
    : (obj as THREE.Points).isPoints
      ? 'P'
      : (obj as THREE.Line).isLine
        ? 'L'
        : (obj as THREE.Sprite).isSprite
          ? 'S'
          : 'M';
  const shaderKey =
    shader.isShaderMaterial
      ? `${shader.vertexShader.length}:${shader.fragmentShader.length}:${shader.vertexShader.slice(0, 48)}:${shader.fragmentShader.slice(0, 48)}`
      : '';
  const flags =
    (material.transparent ? 1 : 0) |
    (material.vertexColors ? 2 : 0) |
    (std.flatShading ? 4 : 0) |
    (std.wireframe ? 8 : 0) |
    (std.fog === false ? 0 : 16) |
    (std.map ? 32 : 0) |
    (std.normalMap ? 64 : 0) |
    (std.roughnessMap ? 128 : 0) |
    (std.aoMap ? 256 : 0) |
    (std.emissiveMap ? 512 : 0) |
    (std.bumpMap ? 1024 : 0) |
    (std.alphaMap ? 2048 : 0) |
    (std.envMap ? 4096 : 0) |
    (obj.receiveShadow ? 8192 : 0) |
    ((obj as THREE.InstancedMesh).instanceColor ? 16384 : 0);
  return `${objKind}|${material.type}|${material.side}|${flags}|${customKey}|${shaderKey}`;
}

/**
 * Collects one representative renderable per unique compiled WebGL shader program signature,
 * avoiding dozens of redundant `renderer.compile()` stalls across materials that differ only
 * by uniform color/roughness values.
 */
export function collectUniqueProgramRenderables(
  targets: readonly (THREE.Object3D | null | undefined)[]
): THREE.Object3D[] {
  const seenSigs = new Set<string>();
  const queue: THREE.Object3D[] = [];

  for (let t = 0; t < targets.length; t++) {
    const root = targets[t];
    if (!root) continue;
    root.traverse((obj) => {
      const rend = obj as THREE.Mesh;
      if (
        !rend.isMesh &&
        !(obj as THREE.Points).isPoints &&
        !(obj as THREE.Line).isLine &&
        !(obj as THREE.Sprite).isSprite
      ) {
        return;
      }
      const mat = rend.material;
      if (!mat) return;
      const mats = Array.isArray(mat) ? mat : [mat];
      let hasNewProgram = false;
      for (let i = 0; i < mats.length; i++) {
        const m = mats[i];
        if (m && m.visible !== false) {
          const sig = getMaterialShaderSignature(m, obj);
          if (!seenSigs.has(sig)) {
            seenSigs.add(sig);
            hasNewProgram = true;
          }
        }
      }
      if (hasNewProgram) {
        queue.push(obj);
      }
    });
  }

  return queue;
}

export interface SafeAsyncCompileOptions {
  renderer: SafeShaderCompileRenderer | null | undefined;
  targets: readonly (THREE.Object3D | null | undefined)[];
  camera: THREE.Camera;
  targetScene?: THREE.Scene | null;
  isDisposed: () => boolean;
  onComplete?: () => void;
  scheduleFrame?: (cb: () => void) => number;
  cancelFrame?: (id: number) => void;
  dedupeByProgram?: boolean;
  /** Optional minimum delay in ms between compile steps so heavy D3D11/ANGLE compiles do not starve active frames. */
  stepDelayMs?: number;
}

/**
 * Incrementally precompiles unique shader materials across `targets` at 1 unique material
 * per animation frame (optionally paced by `stepDelayMs`) so the main thread never stalls
 * and every pending handle is cleanly cancellable on `dispose()`.
 */
export function scheduleSafeAsyncShaderCompile(
  options: SafeAsyncCompileOptions
): () => void {
  const {
    renderer,
    targets,
    camera,
    targetScene = null,
    isDisposed,
    onComplete,
  } = options;
  const stepDelayMs =
    typeof options.stepDelayMs === 'number' && Number.isFinite(options.stepDelayMs) && options.stepDelayMs > 0
      ? options.stepDelayMs
      : 0;

  let cancelled = false;
  let frameId: number | null = null;
  let delayTimerId: ReturnType<typeof setTimeout> | null = null;
  let finished = false;

  const scheduleFrame =
    options.scheduleFrame ??
    ((cb: () => void) =>
      typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function'
        ? window.requestAnimationFrame(cb)
        : (setTimeout(cb, 16) as unknown as number));

  const cancelFrame =
    options.cancelFrame ??
    ((id: number) => {
      if (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(id);
      } else {
        clearTimeout(id);
      }
    });

  const finish = () => {
    if (finished) return;
    finished = true;
    onComplete?.();
  };

  if (!renderer || isDisposed() || targets.length === 0) {
    finish();
    return () => {
      cancelled = true;
    };
  }

  const queue = options.dedupeByProgram
    ? collectUniqueProgramRenderables(targets)
    : collectUniqueMaterialRenderables(targets);
  if (queue.length === 0) {
    finish();
    return () => {
      cancelled = true;
    };
  }

  let index = 0;

  const scheduleNextStep = () => {
    if (cancelled || isDisposed()) {
      finish();
      return;
    }
    if (stepDelayMs > 0) {
      delayTimerId = setTimeout(() => {
        delayTimerId = null;
        if (cancelled || isDisposed()) {
          finish();
          return;
        }
        frameId = scheduleFrame(step);
      }, stepDelayMs);
      if (typeof (delayTimerId as { unref?: () => void }).unref === 'function') {
        (delayTimerId as { unref: () => void }).unref();
      }
    } else {
      frameId = scheduleFrame(step);
    }
  };

  const step = () => {
    frameId = null;
    if (cancelled || isDisposed()) {
      finish();
      return;
    }
    const obj = queue[index++];
    if (obj) {
      compileSingleObjectSafe(renderer, obj, camera, targetScene, isDisposed);
    }
    if (index < queue.length && !cancelled && !isDisposed()) {
      scheduleNextStep();
    } else {
      finish();
    }
  };

  scheduleNextStep();

  return () => {
    cancelled = true;
    if (delayTimerId !== null) {
      clearTimeout(delayTimerId);
      delayTimerId = null;
    }
    if (frameId !== null) {
      cancelFrame(frameId);
      frameId = null;
    }
    finish();
  };
}
