/**
 * Clean-room procedural PBR texture atlas & deterministic tile selector for
 * Capytorio Space Platform Foundation decking (`feature-capytorio-space` chunk).
 *
 * Generates a 4x4 (16-variant, 512x512 -> 128x128 px per cell) industrial aerospace
 * spacecraft hull atlas using pure `Uint8Array` heightfield + Sobel normal baking so it
 * runs identically in WebGL2 browsers and headless Node.js tests with zero DOM dependencies:
 * - Cells (0,0), (1,0), (0,1), (1,1): Coherent 2x2 macro bolted aerospace bulkhead module
 * - Cells (2,0), (3,0): Perforated ventilation grating over dark truss void + copper/steel pipes
 * - Cells (2,1), (3,1): Octagonal/chamfered bolted service access hatches with recessed handles
 * - Cells (0,2), (1,2): Cross-braced X-truss structural deck frames with corner gussets
 * - Cells (2,2), (3,2): Recessed conduit cable-tray plates with clamp brackets & muted amber ticks
 * - Cells (0,3), (1,3): Machined heavy ribbed armor plates with brushed titanium grain
 * - Cells (2,3), (3,3): Corner tie-down cargo lug & circular bolted inspection port plates
 */

import * as THREE from 'three';

export const DECK_ATLAS_GRID = 4;
export const DECK_CELL_PX = 128;
export const DECK_ATLAS_PX = DECK_ATLAS_GRID * DECK_CELL_PX; // 512

export interface SpacePlatformDeckPbrMaps {
  readonly albedoMap: THREE.DataTexture;
  readonly normalMap: THREE.DataTexture;
  readonly roughnessMap: THREE.DataTexture;
  readonly metalnessMap: THREE.DataTexture;
  dispose(): void;
}

export interface SpacePlatformDeckTileSelection {
  col: number;
  row: number;
  cosRot: number;
  sinRot: number;
  /** Subtle per-tile metallic weathering multiplier (0.90..1.06) */
  tintShade: number;
  /** 0 = none, 1 = raised conduit clamp bar, 2 = structural corner tie-down lug */
  accentKind: number;
}

function hash2i(x: number, y: number, salt: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(salt | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 === edge0) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Deterministic spatial selector assigning each foundation grid tile `(gx, gz)` to one of
 * the 16 PBR atlas cells + 90-degree orientation, forming coherent 2x2 macro hull modules
 * interleaved with perforated grating bays, bolted hatches, structural trusses, and utility plates.
 */
export function selectSpacePlatformDeckTile(
  gx: number,
  gz: number,
  out: SpacePlatformDeckTileSelection
): SpacePlatformDeckTileSelection {
  // Check whether this tile belongs to a coherent 2x2 macro hull module
  const bx = Math.floor(gx / 2);
  const bz = Math.floor(gz / 2);
  const macroRoll = hash2i(bx, bz, 17);
  const tileRoll = hash2i(gx, gz, 91);
  const rotRoll = Math.floor(hash2i(gx, gz, 211) * 4) & 3;
  const shadeRoll = hash2i(gx, gz, 337);

  out.tintShade = 0.91 + shadeRoll * 0.14;
  out.accentKind = 0;

  if (macroRoll < 0.44) {
    // Coherent 2x2 macro aerospace hull module (cells [0..1] x [0..1], unrotated so seams join cleanly).
    // DataTexture uses flipY=false (v=0 is row top), while BoxGeometry +Y face has uv.y=1 at North (-Z)
    // and uv.y=0 at South (+Z), so North (lz=0) uses row=1 (hub at v=0) and South (lz=1) uses row=0 (hub at v=1).
    const lx = ((gx % 2) + 2) & 1;
    const lz = ((gz % 2) + 2) & 1;
    out.col = lx;
    out.row = 1 - lz;
    out.cosRot = 1;
    out.sinRot = 0;
    if (lx === 0 && lz === 0 && tileRoll < 0.35) {
      out.accentKind = 2;
    }
    return out;
  }

  // Orthogonal 90-degree rotation for single-tile industrial variants
  if (rotRoll === 0) {
    out.cosRot = 1;
    out.sinRot = 0;
  } else if (rotRoll === 1) {
    out.cosRot = 0;
    out.sinRot = 1;
  } else if (rotRoll === 2) {
    out.cosRot = -1;
    out.sinRot = 0;
  } else {
    out.cosRot = 0;
    out.sinRot = -1;
  }

  // Weighted industrial tile variety matching Factorio Space Platform visual cadence
  if (tileRoll < 0.24) {
    // Heavy ribbed titanium armor plates (cells 0,3 & 1,3)
    out.col = tileRoll < 0.12 ? 0 : 1;
    out.row = 3;
  } else if (tileRoll < 0.46) {
    // Perforated ventilation grating revealing sub-deck trusses & conduits (cells 2,0 & 3,0)
    out.col = tileRoll < 0.35 ? 2 : 3;
    out.row = 0;
  } else if (tileRoll < 0.64) {
    // Bolted maintenance hatches (cells 2,1 & 3,1)
    out.col = tileRoll < 0.55 ? 2 : 3;
    out.row = 1;
    out.accentKind = 2;
  } else if (tileRoll < 0.78) {
    // Cross-braced X-truss structural deck frames (cells 0,2 & 1,2)
    out.col = tileRoll < 0.71 ? 0 : 1;
    out.row = 2;
  } else if (tileRoll < 0.90) {
    // Recessed conduit cable-tray plates (cells 2,2 & 3,2)
    out.col = tileRoll < 0.84 ? 2 : 3;
    out.row = 2;
    out.accentKind = 1;
  } else {
    // Corner tie-down cargo lug & circular inspection port plates (cells 2,3 & 3,3)
    out.col = tileRoll < 0.95 ? 2 : 3;
    out.row = 3;
  }

  return out;
}

/**
 * Evaluates a single pixel `(u, v)` in `[0, 1]` inside atlas cell `(col, row)` and writes
 * surface height, RGB albedo, roughness, and metalness into the provided 6-element float scratch.
 */
function sampleDeckCellPixel(
  col: number,
  row: number,
  u: number,
  v: number,
  px: number,
  py: number,
  out: Float32Array
): void {
  // Fine brushed titanium micro-grain + subtle industrial patina
  const brushA = hash2i(px >> 1, py, col * 19 + row * 37 + 3) - 0.5;
  const brushB = hash2i(px, py >> 1, col * 29 + row * 13 + 7) - 0.5;
  const microGrain = brushA * 0.032 + brushB * 0.016;
  const speck = (hash2i(px, py, col * 53 + row * 71 + 11) - 0.5) * 0.022;

  // Base dark aerospace titanium steel
  let h = 0.76 + microGrain * 0.3;
  let r = 0.255 + microGrain + speck;
  let g = 0.285 + microGrain + speck;
  let b = 0.335 + microGrain + speck;
  let rough = 0.44 + microGrain * 0.6;
  let metal = 0.78;

  const isMacro2x2 = col <= 1 && row <= 1;

  // 1. Tile perimeter expansion trenches & machined chamfer bevels
  const edgeL = u;
  const edgeR = 1.0 - u;
  const edgeT = v;
  const edgeB = 1.0 - v;

  const seamL = isMacro2x2 && col === 1 ? 0.018 : 0.038;
  const seamR = isMacro2x2 && col === 0 ? 0.018 : 0.038;
  const seamT = isMacro2x2 && row === 1 ? 0.018 : 0.038;
  const seamB = isMacro2x2 && row === 0 ? 0.018 : 0.038;

  const inTrench = edgeL < seamL || edgeR < seamR || edgeT < seamT || edgeB < seamB;
  const bevelBand =
    (!inTrench &&
      (edgeL < seamL + 0.032 ||
        edgeR < seamR + 0.032 ||
        edgeT < seamT + 0.032 ||
        edgeB < seamB + 0.032));

  if (inTrench) {
    h = 0.14;
    r = 0.075;
    g = 0.092;
    b = 0.118;
    rough = 0.86;
    metal = 0.32;
  } else if (bevelBand) {
    h = 0.85;
    r += 0.072;
    g += 0.078;
    b += 0.088;
    rough = 0.28;
    metal = 0.88;
  }

  // Helper to stamp a circular hex-bolt socket at `(cx, cy)`
  const stampBolt = (cx: number, cy: number, rad: number) => {
    const d = Math.hypot(u - cx, v - cy);
    if (d < rad * 1.45) {
      if (d < rad * 0.58) {
        // Dark hex drive socket center
        h = 0.54;
        r = 0.11;
        g = 0.13;
        b = 0.16;
        rough = 0.72;
        metal = 0.6;
      } else if (d < rad) {
        // Raised machined bolt flange
        h = 0.94;
        r = 0.42;
        g = 0.46;
        b = 0.52;
        rough = 0.24;
        metal = 0.92;
      } else {
        // Subtle recessed washer ring
        h = 0.62;
        r *= 0.72;
        g *= 0.72;
        b *= 0.74;
        rough = 0.68;
      }
    }
  };

  if (!inTrench) {
    if (isMacro2x2) {
      // --- COHERENT 2x2 MACRO AEROSPACE HULL MODULE ---
      // Inner coordinates relative to the 2x2 center junction
      const cx = col === 0 ? 1.0 - u : u;
      const cz = row === 0 ? 1.0 - v : v;
      const distCenter = Math.hypot(cx, cz);

      // Subtle darker inner hull sub-plate
      if (cx > 0.12 && cx < 0.82 && cz > 0.12 && cz < 0.82) {
        h = 0.72 + microGrain * 0.2;
        r -= 0.028;
        g -= 0.026;
        b -= 0.022;
        rough = 0.48;
      }
      // Diagonal reinforcement seam radiating from 2x2 center
      const diagDiff = Math.abs(cx - cz);
      if (diagDiff < 0.018 && distCenter > 0.26 && distCenter < 0.78) {
        h = 0.46;
        r *= 0.62;
        g *= 0.62;
        b *= 0.65;
        rough = 0.76;
      }
      // Central circular structural hub ring spanning the 4-tile intersection
      if (distCenter < 0.28) {
        if (distCenter > 0.21) {
          h = 0.89;
          r = 0.35;
          g = 0.39;
          b = 0.45;
          rough = 0.28;
          metal = 0.9;
        } else if (distCenter > 0.17) {
          h = 0.38;
          r = 0.11;
          g = 0.13;
          b = 0.16;
          rough = 0.8;
        } else {
          h = 0.80;
          r = 0.28;
          g = 0.31;
          b = 0.36;
          rough = 0.36;
          metal = 0.85;
        }
      }
      // Outer corner structural bolts on each quadrant
      const ox = col === 0 ? 0.13 : 0.87;
      const oz = row === 0 ? 0.13 : 0.87;
      stampBolt(ox, oz, 0.036);
      stampBolt(col === 0 ? 0.86 : 0.14, oz, 0.028);
      stampBolt(ox, row === 0 ? 0.86 : 0.14, 0.028);
    } else if (row === 0 && (col === 2 || col === 3)) {
      // --- PERFORATED VENTILATION GRATING OVER SUB-DECK TRUSSES & CONDUIT PIPES ---
      const inBay = u > 0.13 && u < 0.87 && v > 0.13 && v < 0.87;
      const inBayFrame =
        !inBay && u > 0.09 && u < 0.91 && v > 0.09 && v < 0.91;
      if (inBayFrame) {
        h = 0.88;
        r = 0.34;
        g = 0.38;
        b = 0.44;
        rough = 0.3;
        metal = 0.88;
      } else if (inBay) {
        // Deep dark sub-deck cavity
        h = 0.06;
        r = 0.045;
        g = 0.056;
        b = 0.075;
        rough = 0.92;
        metal = 0.25;

        // Exposed sub-deck structural I-beam & copper/coolant conduit pipes underneath!
        const pipeA = Math.abs(v - 0.34);
        const pipeB = Math.abs(v - 0.66);
        const pipeX = Math.abs(u - 0.50);
        if (col === 2 && pipeA < 0.065) {
          const shade = Math.sqrt(Math.max(0, 1 - (pipeA / 0.065) * (pipeA / 0.065)));
          h = 0.24 + shade * 0.16;
          r = 0.18 + shade * 0.32; // Muted industrial copper conduit
          g = 0.12 + shade * 0.19;
          b = 0.08 + shade * 0.10;
          rough = 0.36;
          metal = 0.84;
        } else if (pipeB < 0.055) {
          const shade = Math.sqrt(Math.max(0, 1 - (pipeB / 0.055) * (pipeB / 0.055)));
          h = 0.22 + shade * 0.14;
          r = 0.12 + shade * 0.14; // Steel-blue pressurized conduit
          g = 0.18 + shade * 0.22;
          b = 0.22 + shade * 0.28;
          rough = 0.38;
          metal = 0.82;
        } else if (col === 3 && pipeX < 0.07) {
          const shade = Math.sqrt(Math.max(0, 1 - (pipeX / 0.07) * (pipeX / 0.07)));
          h = 0.24 + shade * 0.14;
          r = 0.20 + shade * 0.16;
          g = 0.22 + shade * 0.18;
          b = 0.25 + shade * 0.20;
          rough = 0.44;
          metal = 0.8;
        }

        // Crisp dark-steel industrial floor grating bars over the sub-deck pipes
        const slatU = ((u - 0.13) * 9.0) % 1.0;
        const slatV = ((v - 0.13) * (col === 2 ? 4.0 : 9.0)) % 1.0;
        const onBar = slatU < 0.26 || slatV < (col === 2 ? 0.18 : 0.26);
        if (onBar) {
          h = 0.64;
          r = 0.24 + microGrain;
          g = 0.27 + microGrain;
          b = 0.32 + microGrain;
          rough = 0.40;
          metal = 0.85;
        }
      }
      stampBolt(0.08, 0.08, 0.028);
      stampBolt(0.92, 0.08, 0.028);
      stampBolt(0.08, 0.92, 0.028);
      stampBolt(0.92, 0.92, 0.028);
    } else if (row === 1 && (col === 2 || col === 3)) {
      // --- OCTAGONAL / CHAMFERED BOLTED SERVICE ACCESS HATCH ---
      const ax = Math.abs(u - 0.5);
      const ay = Math.abs(v - 0.5);
      const octDist = Math.max(Math.max(ax, ay), (ax + ay) * 0.7071);
      if (octDist < 0.34 && octDist > 0.305) {
        // Deep recessed hatch seal seam
        h = 0.24;
        r = 0.08;
        g = 0.10;
        b = 0.13;
        rough = 0.84;
        metal = 0.38;
      } else if (octDist <= 0.305) {
        h = 0.84 + microGrain * 0.2;
        r = 0.295 + microGrain;
        g = 0.33 + microGrain;
        b = 0.385 + microGrain;
        rough = 0.36;
        metal = 0.84;
        // Recessed pry handle bar across center
        if (ax < 0.14 && ay < 0.036) {
          h = 0.44;
          r = 0.12;
          g = 0.14;
          b = 0.18;
          rough = 0.72;
        } else if (col === 3 && Math.abs(ax - 0.16) < 0.02 && ay < 0.14) {
          // Twin stiffening ribs on variant B
          h = 0.92;
          r += 0.06;
          g += 0.06;
          b += 0.07;
          rough = 0.28;
        }
      }
      // 8 perimeter flange bolts around hatch
      stampBolt(0.24, 0.24, 0.026);
      stampBolt(0.76, 0.24, 0.026);
      stampBolt(0.24, 0.76, 0.026);
      stampBolt(0.76, 0.76, 0.026);
      stampBolt(0.50, 0.14, 0.024);
      stampBolt(0.50, 0.86, 0.024);
      stampBolt(0.14, 0.50, 0.024);
      stampBolt(0.86, 0.50, 0.024);
    } else if (row === 2 && (col === 0 || col === 1)) {
      // --- CROSS-BRACED X-TRUSS STRUCTURAL SPACE-FRAME PLATE ---
      const ax = Math.abs(u - 0.5);
      const ay = Math.abs(v - 0.5);
      const inOuterRim = ax > 0.37 || ay > 0.37;
      const onDiagA = Math.abs(u - v) < 0.085;
      const onDiagB = Math.abs(u + v - 1.0) < 0.085;
      const onCenterHub = Math.hypot(u - 0.5, v - 0.5) < 0.14;
      const onCrossBar = col === 1 && (ax < 0.055 || ay < 0.055);

      if (!inOuterRim && !onDiagA && !onDiagB && !onCenterHub && !onCrossBar) {
        // Recessed triangular truss cutout showing dark structural sub-webbing
        h = 0.22;
        r = 0.095 + microGrain * 0.5;
        g = 0.115 + microGrain * 0.5;
        b = 0.145 + microGrain * 0.5;
        rough = 0.78;
        metal = 0.52;
      } else if (onDiagA || onDiagB || onCenterHub || onCrossBar) {
        h = 0.87;
        r = 0.31 + microGrain;
        g = 0.345 + microGrain;
        b = 0.40 + microGrain;
        rough = 0.33;
        metal = 0.86;
      }
      stampBolt(0.50, 0.50, 0.036);
      stampBolt(0.11, 0.11, 0.026);
      stampBolt(0.89, 0.11, 0.026);
      stampBolt(0.11, 0.89, 0.026);
      stampBolt(0.89, 0.89, 0.026);
    } else if (row === 2 && (col === 2 || col === 3)) {
      // --- RECESSED CONDUIT CABLE-TRAY & INDUSTRIAL UTILITY PLATE ---
      const inChannel = Math.abs(u - 0.5) < 0.16 && v > 0.06 && v < 0.94;
      const onClamp = inChannel && (Math.abs(v - 0.28) < 0.045 || Math.abs(v - 0.72) < 0.045);
      if (inChannel && !onClamp) {
        h = 0.32;
        r = 0.11;
        g = 0.13;
        b = 0.165;
        rough = 0.76;
        metal = 0.55;
        // Twin insulated power cables running inside the recessed channel
        if (Math.abs(u - 0.43) < 0.032) {
          h = 0.52;
          r = 0.38;
          g = 0.25;
          b = 0.14;
          rough = 0.42;
          metal = 0.78;
        } else if (Math.abs(u - 0.57) < 0.032) {
          h = 0.52;
          r = 0.20;
          g = 0.30;
          b = 0.38;
          rough = 0.42;
          metal = 0.78;
        }
      } else if (onClamp) {
        h = 0.90;
        r = 0.36;
        g = 0.40;
        b = 0.46;
        rough = 0.28;
        metal = 0.90;
      }
      // Subtle muted industrial safety-amber alignment ticks flanking the cable tray (variant B)
      if (
        col === 3 &&
        Math.abs(Math.abs(u - 0.5) - 0.21) < 0.022 &&
        ((v * 8.0) % 1.0) < 0.45 &&
        v > 0.14 &&
        v < 0.86
      ) {
        r = 0.54;
        g = 0.42;
        b = 0.19;
        rough = 0.54;
        metal = 0.35;
      }
      stampBolt(0.14, 0.20, 0.028);
      stampBolt(0.86, 0.20, 0.028);
      stampBolt(0.14, 0.80, 0.028);
      stampBolt(0.86, 0.80, 0.028);
    } else if (row === 3 && (col === 0 || col === 1)) {
      // --- MACHINED HEAVY RIBBED ARMOR DECKING ---
      const inRibZone = u > 0.12 && u < 0.88 && v > 0.12 && v < 0.88;
      if (inRibZone) {
        const ribPhase = ((col === 0 ? v : u) - 0.12) * 8.5;
        const ribFrac = ribPhase - Math.floor(ribPhase);
        const ribProfile = smoothstep(0.12, 0.26, ribFrac) * (1.0 - smoothstep(0.74, 0.88, ribFrac));
        h = 0.64 + ribProfile * 0.22;
        const delta = (ribProfile - 0.5) * 0.085;
        r += delta;
        g += delta;
        b += delta * 1.05;
        rough = 0.54 - ribProfile * 0.18;
        metal = 0.74 + ribProfile * 0.14;
        // Center cross-divider groove
        if (Math.abs((col === 0 ? u : v) - 0.5) < 0.026) {
          h = 0.36;
          r = 0.12;
          g = 0.14;
          b = 0.18;
          rough = 0.80;
        }
      }
      stampBolt(0.12, 0.12, 0.028);
      stampBolt(0.88, 0.12, 0.028);
      stampBolt(0.12, 0.88, 0.028);
      stampBolt(0.88, 0.88, 0.028);
    } else {
      // --- REINFORCED TIE-DOWN CARGO LUGS & CIRCULAR INSPECTION PORT ---
      const distC = Math.hypot(u - 0.5, v - 0.5);
      if (distC < 0.24 && distC > 0.20) {
        h = 0.28;
        r = 0.10;
        g = 0.12;
        b = 0.15;
        rough = 0.82;
      } else if (distC <= 0.20) {
        h = 0.84;
        r = 0.30 + microGrain;
        g = 0.34 + microGrain;
        b = 0.39 + microGrain;
        rough = 0.34;
        metal = 0.86;
        if (col === 3 && Math.abs(u - 0.5) < 0.018 && Math.abs(v - 0.5) < 0.12) {
          h = 0.42;
          r = 0.12;
          g = 0.14;
          b = 0.17;
        }
      }
      // Four recessed rectangular corner tie-down anchor pockets
      const ax = Math.abs(u - 0.5);
      const ay = Math.abs(v - 0.5);
      if (ax > 0.26 && ax < 0.41 && ay > 0.26 && ay < 0.41) {
        if (Math.abs(ax - 0.335) < 0.022 && ay > 0.28 && ay < 0.39) {
          // Raised steel tie-down bar across the recessed pocket
          h = 0.88;
          r = 0.40;
          g = 0.44;
          b = 0.50;
          rough = 0.26;
          metal = 0.92;
        } else {
          h = 0.26;
          r = 0.095;
          g = 0.115;
          b = 0.145;
          rough = 0.84;
          metal = 0.42;
        }
      }
      stampBolt(0.50, 0.22, 0.024);
      stampBolt(0.50, 0.78, 0.024);
      stampBolt(0.22, 0.50, 0.024);
      stampBolt(0.78, 0.50, 0.024);
    }
  }

  // Subtle ambient occlusion darkening in lower crevices so depth pops even from orbit zoom
  const ao = 0.55 + 0.45 * clamp01((h - 0.08) / 0.72);
  out[0] = clamp01(h);
  out[1] = clamp01(r * ao);
  out[2] = clamp01(g * ao);
  out[3] = clamp01(b * ao);
  out[4] = clamp01(rough);
  out[5] = clamp01(metal);
}

/**
 * Generates the procedural 4x4 Space Platform Foundation PBR `DataTexture` set
 * (SRGB albedo + Sobel tangent-space normal + linear roughness + linear metalness).
 */
export function createSpacePlatformDeckPbrMaps(): SpacePlatformDeckPbrMaps {
  const size = DECK_ATLAS_PX;
  const totalPx = size * size;
  const heightField = new Float32Array(totalPx);
  const albedoBytes = new Uint8Array(totalPx * 4);
  const normalBytes = new Uint8Array(totalPx * 4);
  const roughBytes = new Uint8Array(totalPx * 4);
  const metalBytes = new Uint8Array(totalPx * 4);
  const sampleScratch = new Float32Array(6);

  // 1. Rasterize all 16 tile archetypes into albedo, height, roughness, and metalness buffers
  for (let row = 0; row < DECK_ATLAS_GRID; row++) {
    for (let col = 0; col < DECK_ATLAS_GRID; col++) {
      const x0 = col * DECK_CELL_PX;
      const y0 = row * DECK_CELL_PX;
      for (let ly = 0; ly < DECK_CELL_PX; ly++) {
        const py = y0 + ly;
        const v = (ly + 0.5) / DECK_CELL_PX;
        for (let lx = 0; lx < DECK_CELL_PX; lx++) {
          const px = x0 + lx;
          const u = (lx + 0.5) / DECK_CELL_PX;
          sampleDeckCellPixel(col, row, u, v, px, py, sampleScratch);
          const idx = py * size + px;
          heightField[idx] = sampleScratch[0];

          const o4 = idx * 4;
          albedoBytes[o4] = Math.round(sampleScratch[1] * 255);
          albedoBytes[o4 + 1] = Math.round(sampleScratch[2] * 255);
          albedoBytes[o4 + 2] = Math.round(sampleScratch[3] * 255);
          albedoBytes[o4 + 3] = 255;

          const rByte = Math.round(sampleScratch[4] * 255);
          roughBytes[o4] = rByte;
          roughBytes[o4 + 1] = rByte;
          roughBytes[o4 + 2] = rByte;
          roughBytes[o4 + 3] = 255;

          const mByte = Math.round(sampleScratch[5] * 255);
          metalBytes[o4] = mByte;
          metalBytes[o4 + 1] = mByte;
          metalBytes[o4 + 2] = mByte;
          metalBytes[o4 + 3] = 255;
        }
      }
    }
  }

  // 2. Bake crisp cell-clamped 3x3 Sobel tangent-space normals (zero cross-cell bleed!)
  const normalStrength = 3.2;
  for (let row = 0; row < DECK_ATLAS_GRID; row++) {
    const yMin = row * DECK_CELL_PX;
    const yMax = yMin + DECK_CELL_PX - 1;
    for (let col = 0; col < DECK_ATLAS_GRID; col++) {
      const xMin = col * DECK_CELL_PX;
      const xMax = xMin + DECK_CELL_PX - 1;
      for (let py = yMin; py <= yMax; py++) {
        const ym = py > yMin ? py - 1 : yMin;
        const yp = py < yMax ? py + 1 : yMax;
        for (let px = xMin; px <= xMax; px++) {
          const xm = px > xMin ? px - 1 : xMin;
          const xp = px < xMax ? px + 1 : xMax;

          const tl = heightField[ym * size + xm];
          const tc = heightField[ym * size + px];
          const tr = heightField[ym * size + xp];
          const ml = heightField[py * size + xm];
          const mr = heightField[py * size + xp];
          const bl = heightField[yp * size + xm];
          const bc = heightField[yp * size + px];
          const br = heightField[yp * size + xp];

          const dx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * normalStrength;
          const dy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * normalStrength;
          const invLen = 1.0 / Math.hypot(dx, dy, 1.0);
          const nx = -dx * invLen;
          const ny = -dy * invLen;
          const nz = invLen;

          const o4 = (py * size + px) * 4;
          normalBytes[o4] = Math.round((nx * 0.5 + 0.5) * 255);
          normalBytes[o4 + 1] = Math.round((ny * 0.5 + 0.5) * 255);
          normalBytes[o4 + 2] = Math.round((nz * 0.5 + 0.5) * 255);
          normalBytes[o4 + 3] = 255;
        }
      }
    }
  }

  const configureTex = (bytes: Uint8Array, isSrgb: boolean): THREE.DataTexture => {
    const tex = new THREE.DataTexture(bytes, size, size, THREE.RGBAFormat);
    tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  };

  const albedoMap = configureTex(albedoBytes, true);
  const normalMap = configureTex(normalBytes, false);
  const roughnessMap = configureTex(roughBytes, false);
  const metalnessMap = configureTex(metalBytes, false);

  return {
    albedoMap,
    normalMap,
    roughnessMap,
    metalnessMap,
    dispose() {
      albedoMap.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
      metalnessMap.dispose();
    },
  };
}
