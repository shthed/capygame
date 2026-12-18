/**
 * Shared headless-safe procedural PBR micro-bump textures and cached dynamic
 * canvas signboard textures for Capytorio (Classic mechanical, Living Bio-World,
 * and Railway/Signage renderers).
 *
 * Pure Three.js leaf module so all Capytorio 3D chunks can share cached textures
 * without creating circular chunk dependencies.
 */
import * as THREE from 'three';

let _barkBumpTex: THREE.CanvasTexture | null = null;
let _mossBumpTex: THREE.CanvasTexture | null = null;
let _metalBumpTex: THREE.CanvasTexture | null = null;

const SIGNBOARD_CACHE_LIMIT = 256;
const _signboardTexCache = new Map<string, THREE.CanvasTexture>();

export interface SignboardTextureOptions {
  readonly bgHex?: string;
  readonly borderHex?: string;
  readonly textHex?: string;
  readonly accentHex?: string;
  readonly subtitle?: string;
}

function makeCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return { canvas, ctx };
}

/**
 * Procedural fibrous woodgrain & bark ridge bump map (128x128 repeating).
 */
export function getBioBarkBumpTexture(): THREE.CanvasTexture | null {
  if (_barkBumpTex) return _barkBumpTex;
  const pair = makeCanvas(128, 128);
  if (!pair) return null;
  const { canvas, ctx } = pair;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);

  // Vertical bark/woodgrain striations with gentle wavy ridges
  for (let x = 0; x < 128; x += 2) {
    const ridge = Math.sin((x / 128) * Math.PI * 12) * 28 + Math.cos((x / 128) * Math.PI * 26) * 14;
    const base = Math.max(36, Math.min(220, Math.round(128 + ridge)));
    ctx.fillStyle = `rgb(${base},${base},${base})`;
    ctx.fillRect(x, 0, 2, 128);
  }

  // Fibrous streaks & knots
  for (let i = 0; i < 420; i++) {
    const x = (i * 37) % 128;
    const y = (i * 73) % 128;
    const len = 8 + (i % 18);
    const v = i % 3 === 0 ? 58 : i % 3 === 1 ? 186 : 104;
    ctx.fillStyle = `rgba(${v},${v},${v},0.42)`;
    ctx.fillRect(x, y, 1 + (i % 2), len);
  }
  for (let k = 0; k < 5; k++) {
    const kx = (23 + k * 27) % 128;
    const ky = (19 + k * 31) % 128;
    ctx.strokeStyle = 'rgba(54,54,54,0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(kx, ky, 4 + (k % 3), 8 + (k % 4), 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.needsUpdate = true;
  _barkBumpTex = tex;
  return tex;
}

/**
 * Procedural mottled stone, cobblestone, moss, and foliage micro-relief bump map.
 */
export function getBioMossBumpTexture(): THREE.CanvasTexture | null {
  if (_mossBumpTex) return _mossBumpTex;
  const pair = makeCanvas(128, 128);
  if (!pair) return null;
  const { canvas, ctx } = pair;

  ctx.fillStyle = '#7c7c7c';
  ctx.fillRect(0, 0, 128, 128);

  // Soft organic bumps (moss tufts / masonry undulations)
  for (let i = 0; i < 110; i++) {
    const x = (i * 53) % 128;
    const y = (i * 89) % 128;
    const r = 4 + (i % 9);
    const v = i % 2 === 0 ? 172 : 84;
    ctx.fillStyle = `rgba(${v},${v},${v},0.34)`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine granular mineral / moss speckles
  for (let i = 0; i < 900; i++) {
    const x = (i * 67) % 128;
    const y = (i * 101) % 128;
    const v = 72 + ((i * 29) % 120);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.needsUpdate = true;
  _mossBumpTex = tex;
  return tex;
}

/**
 * Procedural brushed weathered industrial steel & subtle panel seam bump map.
 */
export function getWeatheredMetalBumpTexture(): THREE.CanvasTexture | null {
  if (_metalBumpTex) return _metalBumpTex;
  const pair = makeCanvas(128, 128);
  if (!pair) return null;
  const { canvas, ctx } = pair;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);

  // Subtle panel bevel & cross-seam
  ctx.strokeStyle = '#525252';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, 124, 124);
  ctx.strokeStyle = '#646464';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 64);
  ctx.lineTo(128, 64);
  ctx.moveTo(64, 0);
  ctx.lineTo(64, 128);
  ctx.stroke();

  // Brushed anisotropic metal grain
  for (let i = 0; i < 360; i++) {
    const x = (i * 29) % 128;
    const y = (i * 47) % 128;
    const v = 106 + ((i * 19) % 44);
    ctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    ctx.fillRect(x, y, 8 + (i % 14), 1);
  }

  // Corner rivets
  const rivets = [10, 56, 72, 118];
  for (let rx = 0; rx < rivets.length; rx++) {
    for (let ry = 0; ry < rivets.length; ry++) {
      ctx.fillStyle = '#b4b4b4';
      ctx.beginPath();
      ctx.arc(rivets[rx], rivets[ry], 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.5, 1.5);
  tex.needsUpdate = true;
  _metalBumpTex = tex;
  return tex;
}

const BIO_BARK_KEY_RE =
  /wood|bark|oak|birch|timber|trunk|log|plank|root|bamboo|twig|hitch|branch|beam|frame|post|handle|crate|barrel/i;
const BIO_MOSS_KEY_RE =
  /moss|stone|cobble|rock|cliff|hedge|briar|leaf|leaves|foliage|canopy|gourd|cap|shroom|mushroom|peat|turf|soil|mud|terracotta|clay|shell|carapace|chitin|fur/i;
const BIO_METAL_KEY_RE =
  /brass|copper|iron|steel|metal|rivet|bronze|gear|anvil|band|hoop|chimney|pipe|boiler|plate|valve/i;

/**
 * Enriches a Bio-World MeshStandardMaterial parameter set with the matching
 * cached procedural bump map when no explicit bump map is already assigned.
 */
export function applyBioMaterialMicroBump(
  key: string,
  params: THREE.MeshStandardMaterialParameters
): THREE.MeshStandardMaterialParameters {
  if (params.bumpMap !== undefined || params.transparent) return params;

  let bumpTex: THREE.CanvasTexture | null = null;
  let bumpScale = 0.028;
  if (BIO_BARK_KEY_RE.test(key)) {
    bumpTex = getBioBarkBumpTexture();
    bumpScale = 0.036;
  } else if (BIO_MOSS_KEY_RE.test(key)) {
    bumpTex = getBioMossBumpTexture();
    bumpScale = 0.032;
  } else if (BIO_METAL_KEY_RE.test(key)) {
    bumpTex = getWeatheredMetalBumpTexture();
    bumpScale = 0.022;
  }

  if (!bumpTex) return params;
  return {
    ...params,
    bumpMap: bumpTex,
    bumpScale: params.bumpScale ?? bumpScale,
  };
}

/**
 * Returns a cached crisp 2D canvas signboard texture (bounded to 64 entries)
 * for `display_panel` circuit readouts and `train_stop` station nameplates.
 */
export function getCachedSignboardTexture(
  text: string,
  opts: SignboardTextureOptions = {}
): THREE.CanvasTexture | null {
  const cleanText = (text || 'SIGNAL').trim().slice(0, 22) || 'SIGNAL';
  const subtitle = (opts.subtitle ?? '').trim().slice(0, 24);
  const bgHex = opts.bgHex ?? '#0f172a';
  const borderHex = opts.borderHex ?? '#38bdf8';
  const textHex = opts.textHex ?? '#f8fafc';
  const accentHex = opts.accentHex ?? '#38bdf8';
  const cacheKey = `${cleanText}|${subtitle}|${bgHex}|${borderHex}|${textHex}|${accentHex}`;

  const existing = _signboardTexCache.get(cacheKey);
  if (existing) {
    // Touch LRU order
    _signboardTexCache.delete(cacheKey);
    _signboardTexCache.set(cacheKey, existing);
    return existing;
  }

  const pair = makeCanvas(256, 96);
  if (!pair) return null;
  const { canvas, ctx } = pair;

  // Rounded dark/timber backing board
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 256, 96);

  // Subtle scanline / grain texture
  ctx.fillStyle = 'rgba(255,255,255,0.04)';
  for (let y = 4; y < 96; y += 6) {
    ctx.fillRect(4, y, 248, 2);
  }

  // Border frame + left status stripe
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 5;
  ctx.strokeRect(4, 4, 248, 88);
  ctx.fillStyle = accentHex;
  ctx.fillRect(10, 12, 8, 72);

  // Primary label (auto-scaled to fit width)
  ctx.fillStyle = textHex;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const fontSize = cleanText.length > 14 ? 22 : cleanText.length > 9 ? 28 : 34;
  ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(cleanText, 134, subtitle ? 37 : 49, 218);

  if (subtitle) {
    ctx.fillStyle = accentHex;
    ctx.font = '600 18px system-ui, -apple-system, sans-serif';
    ctx.fillText(subtitle, 134, 70, 218);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;

  if (_signboardTexCache.size >= SIGNBOARD_CACHE_LIMIT) {
    const oldestKey = _signboardTexCache.keys().next().value;
    if (oldestKey !== undefined) {
      const oldestTex = _signboardTexCache.get(oldestKey);
      oldestTex?.dispose();
      _signboardTexCache.delete(oldestKey);
    }
  }
  _signboardTexCache.set(cacheKey, tex);
  return tex;
}

export function getSignboardTextureCacheSizeForTest(): number {
  return _signboardTexCache.size;
}

export function disposeProceduralPbrTextures(): void {
  if (_barkBumpTex) {
    _barkBumpTex.dispose();
    _barkBumpTex = null;
  }
  if (_mossBumpTex) {
    _mossBumpTex.dispose();
    _mossBumpTex = null;
  }
  if (_metalBumpTex) {
    _metalBumpTex.dispose();
    _metalBumpTex = null;
  }
  for (const tex of _signboardTexCache.values()) {
    tex.dispose();
  }
  _signboardTexCache.clear();
}
