import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { GpuTextureFilterMode } from './GpuEngineTypes';
import { isMobileEnvironment } from './FramePerformanceGovernor';
import {
  bakePbrSpecialPixels,
  bakePbrSurfacePixels,
  createPlaceholderPbrNormalPixels,
  createPlaceholderPbrSurfacePixels,
  type PbrBakedPixelSet,
  type PbrSpecialTextureKind,
  type PbrSurfaceMaterialKind,
} from './PbrTextureBakeKernel';
import type {
  PbrBakerWorkerInboundMessage,
  PbrBakerWorkerOutboundMessage,
} from './pbrTextureBaker.worker';

export type { PbrSurfaceMaterialKind, PbrSpecialTextureKind };

export interface SynthesizedPbrMaterialMaps {
  albedo: THREE.Texture;
  normal: THREE.DataTexture;
  bump: THREE.Texture;
  /** Shared packed ORM DataTexture (R = AO for Three.js aoMap, G = Roughness for roughnessMap, B = AO). */
  orm: THREE.DataTexture;
  roughness: THREE.DataTexture;
  ao: THREE.DataTexture;
}

/**
 * Maximum unclipped Gaussian pre-blur sigma (in radians) for Three.js `PMREMGenerator.fromScene`
 * at its default 256px base cube face size (`MAX_SAMPLES = 20`, `STANDARD_DEVIATIONS = 3`):
 * `1 + Math.floor(3 * (0.04 / (Math.PI / (2 * 255)))) === 20 <= 20`.
 * Values above ~0.041 (such as `0.06`, which requests 30 samples) clip and emit a console warning.
 */
export const STUDIO_IBL_PMREM_SIGMA_RADIANS = 0.04;

const WORKER_IDLE_SHUTDOWN_MS = 2000;

interface PendingPbrTextureTargets {
  normal: THREE.DataTexture;
  orm: THREE.DataTexture | null;
  albedo: THREE.DataTexture | null;
  generation?: number;
  fallback?:
    | { type: 'surface'; kind: PbrSurfaceMaterialKind; size: number }
    | { type: 'special'; kind: PbrSpecialTextureKind; size: number };
}

/**
 * Synthesizes true Tangent-Space Normal Maps (OpenGL +Y up, RGB in Linear NoColorSpace),
 * Roughness Maps, Cavity Ambient Occlusion (AO) Maps, Water Gerstner Normal Maps,
 * Contact Shadow Decals, and Studio + Sky PMREM IBL Environment Maps on the GPU,
 * offloading CPU heightfield + 3x3 Sobel normal/ORM baking to `pbrTextureBaker.worker.ts`
 * with seamless in-place `DataTexture` upgrades and automatic synchronous fallback in Node tests.
 */
export class PbrTextureSynthesizer {
  private static managedTextures = new Set<THREE.Texture>();
  private static surfaceMapCache = new Map<PbrSurfaceMaterialKind, SynthesizedPbrMaterialMaps>();
  private static waterPrimaryNormal: THREE.DataTexture | null = null;
  private static waterSecondaryNormal: THREE.DataTexture | null = null;
  private static furNormalTex: THREE.DataTexture | null = null;
  private static citrusNormalTex: THREE.DataTexture | null = null;
  private static contactShadowTex: THREE.DataTexture | null = null;

  private static currentFilterMode: GpuTextureFilterMode = 'trilinear_aniso';
  private static currentAnisotropy: number = 8;
  private static lastAppliedFilterKey: string = '';
  private static leanTextureMode: boolean = false;

  // Off-thread PBR Baker Worker state
  private static worker: Worker | null = null;
  private static workerBroken = false;
  private static cacheGeneration = 1;
  private static nextJobId = 1;
  private static pendingJobs = new Map<number, PendingPbrTextureTargets>();
  private static idleShutdownTimer: ReturnType<typeof setTimeout> | null = null;

  public static setLeanTextureMode(lean: boolean): void {
    this.leanTextureMode = lean;
  }

  public static isLeanTextureMode(): boolean {
    return this.leanTextureMode || isMobileEnvironment();
  }

  public static getSurfaceMapResolution(): number {
    // Keep startup CPU synthesis and VRAM fast: 64x64 in lean/mobile mode, 128x128 on desktop
    return this.isLeanTextureMode() ? 64 : 128;
  }

  public static clearSurfaceCache(): void {
    this.cacheGeneration++;
    this.pendingJobs.clear();
    this.surfaceMapCache.clear();
    this.waterPrimaryNormal = null;
    this.waterSecondaryNormal = null;
    this.furNormalTex = null;
    this.citrusNormalTex = null;
    this.shutdownWorkerNow();
  }

  public static getPendingWorkerBakeCount(): number {
    return this.pendingJobs.size;
  }

  public static registerManagedTexture(tex: THREE.Texture): THREE.Texture {
    this.managedTextures.add(tex);
    this.applyFilterStateToTexture(tex);
    return tex;
  }

  public static unregisterManagedTexture(tex: THREE.Texture | null | undefined): void {
    if (!tex) return;
    this.managedTextures.delete(tex);
  }

  public static pruneNonSharedManagedTextures(): void {
    for (const tex of Array.from(this.managedTextures)) {
      if (!tex.userData?.sharedAsset) {
        this.managedTextures.delete(tex);
      }
    }
  }

  public static getRegisteredTextureCount(): number {
    return this.managedTextures.size;
  }

  public static applyGlobalTextureFiltering(
    mode: GpuTextureFilterMode,
    anisotropy: number,
    maxHardwareAniso: number
  ): void {
    const clampedAniso = Math.max(1, Math.min(maxHardwareAniso, anisotropy));
    const effectiveAniso = mode === 'trilinear_aniso' ? clampedAniso : 1;
    const filterKey = `${mode}:${effectiveAniso}`;
    if (filterKey === this.lastAppliedFilterKey) {
      return;
    }
    this.lastAppliedFilterKey = filterKey;
    this.currentFilterMode = mode;
    this.currentAnisotropy = effectiveAniso;

    for (const tex of this.managedTextures) {
      this.applyFilterStateToTexture(tex);
    }
  }

  private static applyFilterStateToTexture(tex: THREE.Texture): void {
    if (tex.userData.__isContactShadow) {
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = 1;
      return;
    }

    if (this.currentFilterMode === 'nearest_retro') {
      tex.generateMipmaps = false;
      tex.minFilter = THREE.NearestFilter;
      tex.magFilter = THREE.NearestFilter;
      tex.anisotropy = 1;
    } else if (this.currentFilterMode === 'bilinear') {
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = 1;
    } else {
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = this.currentAnisotropy;
    }
    tex.needsUpdate = true;
  }

  private static cancelIdleShutdownTimer(): void {
    if (this.idleShutdownTimer !== null) {
      clearTimeout(this.idleShutdownTimer);
      this.idleShutdownTimer = null;
    }
  }

  private static scheduleIdleShutdown(): void {
    this.cancelIdleShutdownTimer();
    if (!this.worker || this.pendingJobs.size > 0) return;
    const handle = setTimeout(() => {
      this.idleShutdownTimer = null;
      if (this.pendingJobs.size === 0) {
        this.shutdownWorkerNow();
      }
    }, WORKER_IDLE_SHUTDOWN_MS);
    if (typeof (handle as { unref?: () => void }).unref === 'function') {
      (handle as { unref: () => void }).unref();
    }
    this.idleShutdownTimer = handle;
  }

  private static shutdownWorkerNow(): void {
    this.cancelIdleShutdownTimer();
    if (this.worker) {
      this.worker.onmessage = null;
      this.worker.onerror = null;
      try {
        this.worker.terminate();
      } catch {
        // ignore termination errors
      }
      this.worker = null;
    }
  }

  private static ensureWorker(): Worker | null {
    if (this.workerBroken || typeof Worker === 'undefined') {
      return null;
    }
    if (this.worker) {
      this.cancelIdleShutdownTimer();
      return this.worker;
    }
    try {
      const worker = new Worker(
        new URL('./pbrTextureBaker.worker.ts', import.meta.url),
        { type: 'module' }
      );
      worker.onmessage = (ev: MessageEvent<PbrBakerWorkerOutboundMessage>) => {
        this.handleWorkerMessage(ev.data);
      };
      worker.onerror = () => {
        this.workerBroken = true;
        const pendingEntries = Array.from(this.pendingJobs.values());
        this.pendingJobs.clear();
        this.shutdownWorkerNow();
        for (let i = 0; i < pendingEntries.length; i++) {
          const entry = pendingEntries[i];
          if (!entry.fallback) continue;
          if (entry.generation !== undefined && entry.generation !== this.cacheGeneration) {
            continue;
          }
          try {
            const baked =
              entry.fallback.type === 'surface'
                ? bakePbrSurfacePixels(entry.fallback.kind, entry.fallback.size)
                : bakePbrSpecialPixels(entry.fallback.kind, entry.fallback.size);
            this.applyBakedPixelsInPlace(entry, baked);
          } catch {
            // Keep placeholder if synchronous fallback fails
          }
        }
      };
      this.worker = worker;
      return worker;
    } catch {
      this.workerBroken = true;
      return null;
    }
  }

  /**
   * Swaps freshly baked pixel data in-place on existing `THREE.DataTexture` handles
   * (zero shader recompile, zero material reference churn).
   */
  public static applyBakedPixelsInPlace(
    targets: PendingPbrTextureTargets,
    baked: PbrBakedPixelSet
  ): void {
    const updateTex = (tex: THREE.DataTexture | null, bytes: Uint8Array | null) => {
      if (!tex || !bytes) return;
      const prevW = tex.image?.width ?? 0;
      const prevH = tex.image?.height ?? 0;
      if (prevW !== baked.size || prevH !== baked.size) {
        // WebGL2 allocates immutable texStorage2D using the initial placeholder size (e.g. 2x2).
        // Disposing releases the 2x2 GPU storage while keeping the DataTexture handle intact so
        // Three.js reallocates full baked.size x baked.size storage without GL_INVALID_VALUE.
        tex.dispose();
      }
      tex.image = { data: bytes, width: baked.size, height: baked.size };
      tex.needsUpdate = true;
    };
    updateTex(targets.normal, baked.normalBytes);
    updateTex(targets.orm, baked.ormBytes);
    updateTex(targets.albedo, baked.albedoBytes);
  }

  private static handleWorkerMessage(msg: PbrBakerWorkerOutboundMessage): void {
    if (!msg || msg.type !== 'baked_ready') return;
    const targets = this.pendingJobs.get(msg.jobId);
    this.pendingJobs.delete(msg.jobId);
    if (targets && msg.generation === this.cacheGeneration) {
      this.applyBakedPixelsInPlace(targets, {
        size: msg.size,
        normalBytes: msg.normalBytes,
        ormBytes: msg.ormBytes,
        albedoBytes: msg.albedoBytes,
      });
    }
    if (this.pendingJobs.size === 0) {
      this.scheduleIdleShutdown();
    }
  }

  private static createDataTexturesFromPixelSet(
    pixels: PbrBakedPixelSet
  ): {
    albedoData: THREE.DataTexture | null;
    normal: THREE.DataTexture;
    orm: THREE.DataTexture | null;
  } {
    const configureLinearDataTex = (bytes: Uint8Array): THREE.DataTexture => {
      const tex = new THREE.DataTexture(bytes, pixels.size, pixels.size, THREE.RGBAFormat);
      tex.colorSpace = THREE.NoColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.userData.sharedAsset = true;
      this.registerManagedTexture(tex);
      return tex;
    };

    let albedoData: THREE.DataTexture | null = null;
    if (pixels.albedoBytes) {
      albedoData = new THREE.DataTexture(
        pixels.albedoBytes,
        pixels.size,
        pixels.size,
        THREE.RGBAFormat
      );
      albedoData.colorSpace = THREE.SRGBColorSpace;
      albedoData.wrapS = THREE.RepeatWrapping;
      albedoData.wrapT = THREE.RepeatWrapping;
      albedoData.userData.sharedAsset = true;
      this.registerManagedTexture(albedoData);
    }

    return {
      albedoData,
      normal: configureLinearDataTex(pixels.normalBytes),
      orm: pixels.ormBytes ? configureLinearDataTex(pixels.ormBytes) : null,
    };
  }

  public static getSurfaceMaps(
    kind: PbrSurfaceMaterialKind,
    existingAlbedo?: THREE.Texture,
    existingBump?: THREE.Texture
  ): SynthesizedPbrMaterialMaps {
    const cached = this.surfaceMapCache.get(kind);
    if (cached) return cached;

    if (existingAlbedo) {
      existingAlbedo.userData.sharedAsset = true;
      this.registerManagedTexture(existingAlbedo);
    }
    if (existingBump) {
      existingBump.userData.sharedAsset = true;
      this.registerManagedTexture(existingBump);
    }

    const mapSize = this.getSurfaceMapResolution();
    const worker = this.ensureWorker();
    let maps: ReturnType<typeof this.createDataTexturesFromPixelSet>;

    if (worker) {
      // Return lightweight 2x2 placeholder DataTextures immediately so Frame 1 never blocks,
      // and upgrade them in-place as soon as the off-thread PBR Worker transfers full-res buffers.
      const seed = createPlaceholderPbrSurfacePixels(kind);
      maps = this.createDataTexturesFromPixelSet(seed);
      const jobId = this.nextJobId++;
      this.pendingJobs.set(jobId, {
        normal: maps.normal,
        orm: maps.orm,
        albedo: maps.albedoData,
        generation: this.cacheGeneration,
        fallback: { type: 'surface', kind, size: mapSize },
      });
      const msg: PbrBakerWorkerInboundMessage = {
        type: 'bake_surface',
        jobId,
        generation: this.cacheGeneration,
        kind,
        size: mapSize,
      };
      worker.postMessage(msg);
    } else {
      // Synchronous fallback (Node.js unit tests & environments without Web Workers)
      const baked = bakePbrSurfacePixels(kind, mapSize);
      maps = this.createDataTexturesFromPixelSet(baked);
    }

    const ormTex = maps.orm!;
    const fallbackAlbedo = maps.albedoData ?? existingAlbedo ?? ormTex;
    const result: SynthesizedPbrMaterialMaps = {
      albedo: existingAlbedo ?? fallbackAlbedo,
      normal: maps.normal,
      bump: existingBump ?? ormTex,
      orm: ormTex,
      roughness: ormTex,
      ao: ormTex,
    };
    this.surfaceMapCache.set(kind, result);
    return result;
  }

  private static createSpecialNormalMap(
    kind: PbrSpecialTextureKind,
    size: number,
    repeatX: number,
    repeatY: number
  ): THREE.DataTexture {
    const worker = this.ensureWorker();
    let normalTex: THREE.DataTexture;
    if (worker) {
      const seed = createPlaceholderPbrNormalPixels();
      normalTex = this.createDataTexturesFromPixelSet(seed).normal;
      const jobId = this.nextJobId++;
      this.pendingJobs.set(jobId, {
        normal: normalTex,
        orm: null,
        albedo: null,
        generation: this.cacheGeneration,
        fallback: { type: 'special', kind, size },
      });
      const msg: PbrBakerWorkerInboundMessage = {
        type: 'bake_special',
        jobId,
        generation: this.cacheGeneration,
        kind,
        size,
      };
      worker.postMessage(msg);
    } else {
      const baked = bakePbrSpecialPixels(kind, size);
      normalTex = this.createDataTexturesFromPixelSet(baked).normal;
    }
    normalTex.repeat.set(repeatX, repeatY);
    return normalTex;
  }

  /**
   * Dual-octave seamless Gerstner + capillary wave Tangent-Space Normal Maps for clearcoat water.
   */
  public static getWaterNormalMaps(): {
    primary: THREE.DataTexture;
    secondary: THREE.DataTexture;
  } {
    const waterSize = this.isLeanTextureMode() ? 64 : 128;
    if (!this.waterPrimaryNormal || !this.waterSecondaryNormal) {
      this.waterPrimaryNormal = this.createSpecialNormalMap('water_primary', waterSize, 18, 18);
      this.waterSecondaryNormal = this.createSpecialNormalMap('water_secondary', waterSize, 31, 31);
    }
    return {
      primary: this.waterPrimaryNormal,
      secondary: this.waterSecondaryNormal,
    };
  }

  /**
   * Fine silky coat Tangent-Space Normal Map for soft plush Capybara fur.
   */
  public static getCapyFurNormalMap(): THREE.DataTexture {
    if (!this.furNormalTex) {
      const size = this.isLeanTextureMode() ? 64 : 128;
      this.furNormalTex = this.createSpecialNormalMap('fur', size, 2, 2);
    }
    return this.furNormalTex;
  }

  /**
   * Hesperidium oil-gland pore Tangent-Space Normal Map for glossy citrus fruits.
   */
  public static getCitrusPeelNormalMap(): THREE.DataTexture {
    if (!this.citrusNormalTex) {
      const size = this.isLeanTextureMode() ? 64 : 128;
      this.citrusNormalTex = this.createSpecialNormalMap('citrus', size, 3, 3);
    }
    return this.citrusNormalTex;
  }

  /**
   * Soft Gaussian radial alpha DataTexture for Hero contact shadow grounding.
   */
  public static getContactShadowTexture(): THREE.DataTexture {
    if (this.contactShadowTex) return this.contactShadowTex;
    const size = 64;
    const bytes = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      const dy = (y / (size - 1)) * 2 - 1;
      for (let x = 0; x < size; x++) {
        const dx = (x / (size - 1)) * 2 - 1;
        const rSq = dx * dx + dy * dy;
        const alpha = rSq >= 1.0 ? 0 : Math.pow(1.0 - rSq, 2.2);
        const p4 = (y * size + x) * 4;
        bytes[p4] = 8;
        bytes[p4 + 1] = 12;
        bytes[p4 + 2] = 20;
        bytes[p4 + 3] = Math.round(alpha * 255);
      }
    }
    const tex = new THREE.DataTexture(bytes, size, size, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.userData.__isContactShadow = true;
    tex.userData.sharedAsset = true;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    this.managedTextures.add(tex);
    this.contactShadowTex = tex;
    return tex;
  }

  /**
   * Generates a rich zero-dependency procedural Sky + Studio IBL environment map on EVERY device:
   * - Hardware GPUs: Full prefiltered mipmapped cubemap via `PMREMGenerator` + `RoomEnvironment` + solar sky dome.
   * - Software WebGL (`isSoftwareGl`): Instant 64x32 `EquirectangularReflectionMapping` Studio+Sky `DataTexture`
   *   synthesized in <0.5ms on CPU so software rasterizers never stall on 36-pass cubemap convolution.
   */
  public static createStudioAndSkyEnvironmentMap(
    renderer: THREE.WebGLRenderer,
    isSoftwareGl: boolean = false
  ): THREE.Texture | null {
    if (isSoftwareGl) {
      const w = 64;
      const h = 32;
      const bytes = new Uint8Array(w * h * 4);
      const sunX = 0.48;
      const sunY = 0.74;
      const sunZ = 0.42;
      const sunLen = Math.hypot(sunX, sunY, sunZ);
      const sx = sunX / sunLen;
      const sy = sunY / sunLen;
      const sz = sunZ / sunLen;

      for (let y = 0; y < h; y++) {
        const v = y / (h - 1);
        const theta = (1 - v) * Math.PI; // 0 at north pole (+Y), PI at south pole (-Y)
        const sinT = Math.sin(theta);
        const dy = Math.cos(theta);
        for (let x = 0; x < w; x++) {
          const u = x / w;
          const phi = u * Math.PI * 2;
          const dx = -sinT * Math.sin(phi);
          const dz = -sinT * Math.cos(phi);

          let r: number;
          let g: number;
          let b: number;
          if (dy >= 0) {
            const t = Math.min(1, dy);
            r = (0.56 * (1 - t) + 0.16 * t) * 255;
            g = (0.68 * (1 - t) + 0.36 * t) * 255;
            b = (0.80 * (1 - t) + 0.68 * t) * 255;
          } else {
            const t = Math.min(1, -dy * 2.2);
            r = (0.34 * (1 - t) + 0.14 * t) * 255;
            g = (0.40 * (1 - t) + 0.20 * t) * 255;
            b = (0.44 * (1 - t) + 0.12 * t) * 255;
          }
          const sunDot = Math.max(0, dx * sx + dy * sy + dz * sz);
          const spec = Math.pow(sunDot, 28) * 110;
          const p4 = (y * w + x) * 4;
          bytes[p4] = Math.min(255, Math.round(r + spec));
          bytes[p4 + 1] = Math.min(255, Math.round(g + spec * 0.9));
          bytes[p4 + 2] = Math.min(255, Math.round(b + spec * 0.72));
          bytes[p4 + 3] = 255;
        }
      }
      const envTex = new THREE.DataTexture(bytes, w, h, THREE.RGBAFormat);
      envTex.mapping = THREE.EquirectangularReflectionMapping;
      envTex.colorSpace = THREE.SRGBColorSpace;
      envTex.minFilter = THREE.LinearFilter;
      envTex.magFilter = THREE.LinearFilter;
      envTex.needsUpdate = true;
      return envTex;
    }

    let pmremGenerator: THREE.PMREMGenerator | null = null;
    let envScene: THREE.Scene | null = null;
    const disposableGeos: THREE.BufferGeometry[] = [];
    const disposableMats: THREE.Material[] = [];

    try {
      pmremGenerator = new THREE.PMREMGenerator(renderer);
      envScene = new RoomEnvironment();

      envScene.traverse((obj) => {
        if ((obj as THREE.PointLight).isPointLight) {
          const pl = obj as THREE.PointLight;
          pl.intensity = Math.min(pl.intensity, 140);
        }
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          const mat = mesh.material as THREE.MeshLambertMaterial | THREE.MeshStandardMaterial;
          if (mat && typeof mat.emissiveIntensity === 'number' && mat.emissiveIntensity > 1.0) {
            mat.emissiveIntensity = Math.min(1.1, 0.45 + mat.emissiveIntensity * 0.0065);
          }
        }
      });

      const skyDomeGeo = new THREE.SphereGeometry(14, 24, 16);
      const skyDomeMat: THREE.Material = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying vec3 vDir;
          void main() {
            float y = vDir.y;
            vec3 sky = mix(vec3(0.44, 0.56, 0.70), vec3(0.12, 0.28, 0.54), clamp(y, 0.0, 1.0));
            vec3 ground = vec3(0.10, 0.14, 0.09);
            vec3 col = y >= 0.0 ? sky : mix(vec3(0.22, 0.27, 0.30), ground, clamp(-y * 2.4, 0.0, 1.0));
            float sunDot = max(0.0, dot(normalize(vDir), normalize(vec3(0.48, 0.74, 0.42))));
            col += vec3(0.36, 0.30, 0.22) * pow(sunDot, 16.0);
            col = min(col, vec3(1.12));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      });
      disposableGeos.push(skyDomeGeo);
      disposableMats.push(skyDomeMat);
      envScene.add(new THREE.Mesh(skyDomeGeo, skyDomeMat));

      const rt = pmremGenerator.fromScene(envScene, STUDIO_IBL_PMREM_SIGMA_RADIANS);
      return rt.texture;
    } catch {
      return null;
    } finally {
      for (const g of disposableGeos) g.dispose();
      for (const m of disposableMats) m.dispose();
      if (envScene) {
        envScene.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.geometry?.dispose();
            if (Array.isArray(mesh.material)) {
              mesh.material.forEach((mm) => mm.dispose());
            } else {
              mesh.material?.dispose();
            }
          }
        });
      }
      pmremGenerator?.dispose();
    }
  }

  /**
   * Ensures a BufferGeometry has `uv1` + `uv2` for `aoMap` and vertex tangents for normal-mapped PBR.
   */
  public static prepareGeometryForPbr(geo: THREE.BufferGeometry): THREE.BufferGeometry {
    const uv = geo.getAttribute('uv');
    if (uv) {
      if (!geo.getAttribute('uv1')) geo.setAttribute('uv1', uv);
      if (!geo.getAttribute('uv2')) geo.setAttribute('uv2', uv);
    }
    if (uv && geo.getAttribute('position') && geo.getAttribute('normal') && geo.index) {
      try {
        geo.computeTangents();
      } catch {
        // Ignore non-indexed or degenerate tangent edge cases
      }
    }
    return geo;
  }
}
