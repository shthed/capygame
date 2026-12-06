const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./ForestMicroDioramaBuilder-Ce_RWs-S.js","./capy-shared-core-npsz6ht1.js","./vendor-three-B2dMhQ9T.js"])))=>i.map(i=>d[i]);
var ja=Object.defineProperty;var qa=(z,e,a)=>e in z?ja(z,e,{enumerable:!0,configurable:!0,writable:!0,value:a}):z[e]=a;var b=(z,e,a)=>qa(z,typeof e!="symbol"?e+"":e,a);import{_ as Xa}from"./vendor-react-DzjVi1q2.js";import{aD as fa,aE as Ya,aF as Mt,aG as V,aH as qe,aI as Nt,aJ as va,aK as ya,h as ga,t as Za,aL as Ka,aM as $a,aN as Qa,aO as Ja}from"./capy-shared-core-npsz6ht1.js";import{i as ht,f as eo,g as Wt,h as Ht,H as Xe,j as dt,k as to,l as ao,S as Ra,m as Ta,F as oo,n as io}from"./capy-world-renderer-CdsWEX4C.js";import{e as Pe,X as ce,aC as lt,s as Y,u as De,B as Ia,m as E,l as ue,g as ba,aD as so,D as Fa,R as ka,f as Da,L as oa,G as re,O as le,r as no,S as ro,h as ie,i as L,Z as be,aE as Ut,ar as Et,d as ye,M as U,au as Le,at as Oe,$ as _e,aF as lo,J as pt,q as $e,v as wt,j as ne,I as Be,F as Qe,o as Vt,p as Je,H as jt,y as co,aB as uo,aq as ho,Q as za,C as qt,a as po,b as mo,ag as fo,z as vo}from"./vendor-three-B2dMhQ9T.js";const Fe=`
float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

float noise3D(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);

  return mix(
    mix(
      mix(hash13(i + vec3(0.0, 0.0, 0.0)), hash13(i + vec3(1.0, 0.0, 0.0)), f.x),
      mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), f.x),
      f.y
    ),
    mix(
      mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), f.x),
      mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + vec3(1.0, 1.0, 1.0)), f.x),
      f.y
    ),
    f.z
  );
}

float fbm3(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  mat3 rot = mat3(
    0.00,  0.80,  0.60,
   -0.80,  0.36, -0.48,
   -0.60, -0.48,  0.64
  );
  for (int i = 0; i < 3; i++) {
    v += a * noise3D(p);
    p = rot * p * 2.04 + vec3(13.7, 7.3, 5.1);
    a *= 0.5;
  }
  return v;
}

float fbm4(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  mat3 rot = mat3(
    0.00,  0.80,  0.60,
   -0.80,  0.36, -0.48,
   -0.60, -0.48,  0.64
  );
  for (int i = 0; i < 4; i++) {
    v += a * noise3D(p);
    p = rot * p * 2.03 + vec3(13.7, 7.3, 5.1);
    a *= 0.5;
  }
  return v;
}

float fbm5(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  mat3 rot = mat3(
    0.00,  0.80,  0.60,
   -0.80,  0.36, -0.48,
   -0.60, -0.48,  0.64
  );
  for (int i = 0; i < 5; i++) {
    v += a * noise3D(p);
    p = rot * p * 2.05 + vec3(17.1, 9.2, 3.7);
    a *= 0.5;
  }
  return v;
}

float ridgedFbm3(vec3 p) {
  float v = 0.0;
  float a = 0.55;
  float weight = 1.0;
  for (int i = 0; i < 3; i++) {
    float n = 1.0 - abs(noise3D(p) * 2.0 - 1.0);
    n = n * n * weight;
    weight = clamp(n * 1.8, 0.0, 1.0);
    v += n * a;
    p = p * 2.12 + vec3(5.3, 11.9, 8.4);
    a *= 0.48;
  }
  return v;
}

float ridgedFbm4(vec3 p) {
  float v = 0.0;
  float a = 0.55;
  float weight = 1.0;
  for (int i = 0; i < 4; i++) {
    float n = 1.0 - abs(noise3D(p) * 2.0 - 1.0);
    n = n * n * weight;
    weight = clamp(n * 1.8, 0.0, 1.0);
    v += n * a;
    p = p * 2.12 + vec3(5.3, 11.9, 8.4);
    a *= 0.48;
  }
  return v;
}

vec3 acesToneMap(vec3 x) {
  x = max(x, vec3(0.0));
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}
`;function Re(z,e){const a=Y.clamp(z,2e3,4e4)/100;let i,o,r;return a<=66?(i=255,o=99.4708025861*Math.log(a)-161.1195681661,r=a<=19?0:138.5177312231*Math.log(a-10)-305.0447927307):(i=329.698727446*Math.pow(a-60,-.1332047592),o=288.1221695283*Math.pow(a-60,-.0755148492),r=255),e.setRGB(Y.clamp(i/255,0,1),Y.clamp(o/255,0,1),Y.clamp(r/255,0,1)),e}function Te(z={}){const{baseSize:e=16,minPixelSize:a=1.8,maxPixelSize:i=44,diffractionStrength:o=.55,opacity:r=1,additive:n=!0}=z;return new Pe({transparent:!0,depthWrite:!1,blending:n?ce:lt,uniforms:{uBaseSize:{value:e},uMinPx:{value:a},uMaxPx:{value:i},uDiffraction:{value:o},uOpacity:{value:r},uTime:{value:0}},vertexShader:`
      attribute vec3 color;
      attribute float aScale;
      attribute float aLuminosity;
      varying vec3 vStarColor;
      varying float vLum;
      varying float vFluxAtten;
      uniform float uBaseSize;
      uniform float uMinPx;
      uniform float uMaxPx;

      void main() {
        vStarColor = color;
        vLum = aLuminosity;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float dist = max(0.35, -mvPosition.z);
        float rawPx = uBaseSize * aScale * (28.0 / dist);
        // Conserve luminous flux when physical point size falls below uMinPx
        vFluxAtten = clamp(rawPx / uMinPx, 0.18, 1.0);
        gl_PointSize = clamp(rawPx, uMinPx, uMaxPx);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,fragmentShader:`
      varying vec3 vStarColor;
      varying float vLum;
      varying float vFluxAtten;
      uniform float uDiffraction;
      uniform float uOpacity;

      void main() {
        vec2 uv = (gl_PointCoord - 0.5) * 2.0;
        float r = length(uv);
        if (r > 1.0) discard;

        // Sharp Airy core + smooth optical halo falloff (zero square corners)
        float core = exp(-r * r * 22.0);
        float halo = 0.42 * exp(-r * 4.4) * (1.0 - smoothstep(0.68, 1.0, r));

        // Subtle 45-deg rotated HST 4-vane secondary-mirror spider diffraction spikes
        vec2 rotUv = vec2(uv.x * 0.966 - uv.y * 0.259, uv.x * 0.259 + uv.y * 0.966);
        float spikeX = exp(-abs(rotUv.y) * 30.0) * exp(-abs(rotUv.x) * 2.8);
        float spikeY = exp(-abs(rotUv.x) * 30.0) * exp(-abs(rotUv.y) * 2.8);
        float spikes = (spikeX + spikeY) * uDiffraction * smoothstep(0.45, 1.0, vLum) * (1.0 - r);

        float intensity = (core * 1.45 + halo + spikes) * (0.45 + 0.85 * vLum) * vFluxAtten;
        vec3 hdr = mix(vStarColor, vec3(1.0, 0.99, 0.97), clamp(core * 0.78, 0.0, 1.0)) * intensity;
        // Soft highlight compression prevents harsh white square clipping
        vec3 mapped = hdr / (vec3(1.0) + hdr * 0.42);
        float alpha = clamp(intensity * uOpacity, 0.0, 1.0);
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(mapped, alpha);
      }
    `})}function xt(z=.92){return new Pe({transparent:!0,depthWrite:!1,blending:ce,uniforms:{uOpacity:{value:z}},vertexShader:`
      attribute vec3 color;
      attribute float aScale;
      attribute float aSeed;
      varying vec3 vColor;
      varying float vSeed;

      void main() {
        vColor = color;
        vSeed = aSeed;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float dist = max(1.0, -mvPosition.z);
        gl_PointSize = clamp(aScale * (120.0 / dist), 2.2, 26.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,fragmentShader:`
      varying vec3 vColor;
      varying float vSeed;
      uniform float uOpacity;

      void main() {
        vec2 p = (gl_PointCoord - 0.5) * 2.0;
        float angle = vSeed * 6.2831853;
        float ca = cos(angle);
        float sa = sin(angle);
        vec2 q = vec2(ca * p.x - sa * p.y, sa * p.x + ca * p.y);
        // Inclination squash simulates edge-on vs face-on deep-field galaxies
        float incl = 0.32 + 0.68 * fract(vSeed * 7.13);
        q.y /= incl;
        float r = length(q);
        if (r > 1.0) discard;

        float isSpiral = step(0.35, fract(vSeed * 13.7));
        float theta = atan(q.y, q.x);
        float armWave = 0.5 + 0.5 * cos(2.0 * theta - 7.5 * log(max(0.06, r)));
        float bulge = exp(-r * r * 18.0);
        float disk = exp(-r * 3.4) * mix(1.0, 0.45 + 0.75 * armWave, isSpiral * smoothstep(0.1, 0.45, r));
        float edgeFade = 1.0 - smoothstep(0.65, 1.0, r);
        float lum = (bulge * 1.3 + disk * 0.75) * edgeFade;

        vec3 coreCol = vec3(1.0, 0.93, 0.78);
        vec3 col = mix(vColor, coreCol, clamp(bulge * 1.2, 0.0, 1.0)) * lum;
        col = col / (vec3(1.0) + col * 0.5);
        gl_FragColor = vec4(col, clamp(lum * uOpacity, 0.0, 0.95));
      }
    `})}function St(z){const{seedOffset:e=0,hubblePaletteMix:a=.35,opacity:i=.88,isInnerCore:o=!1}=z;return new Pe({transparent:!0,depthWrite:!1,side:De,blending:lt,uniforms:{uTime:{value:0},uSeed:{value:e},uHubbleMix:{value:a},uOpacity:{value:i},uInnerCore:{value:o?1:0}},vertexShader:`
      varying vec2 vUv;
      varying vec3 vLocalPos;
      varying vec3 vViewDir;
      varying vec3 vNormalView;

      void main() {
        vUv = uv;
        vLocalPos = position;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewDir = normalize(-mvPos.xyz);
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,fragmentShader:`
      ${Fe}
      varying vec2 vUv;
      varying vec3 vLocalPos;
      varying vec3 vViewDir;
      varying vec3 vNormalView;
      uniform float uTime;
      uniform float uSeed;
      uniform float uHubbleMix;
      uniform float uOpacity;
      uniform float uInnerCore;

      void main() {
        vec2 centered = (vUv - 0.5) * 2.0;
        float r2d = length(centered);
        // Smooth radial falloff to strict 0 before quad perimeter -> zero polygon edges!
        float radialMask = pow(clamp(1.0 - r2d, 0.0, 1.0), 1.85);
        if (radialMask <= 0.002) discard;

        vec3 sampleCoord = vLocalPos * 0.14 + vec3(uSeed * 3.7, uSeed * 1.9, uTime * 0.012);
        // Fast streamlined turbulent gas filaments (Orion / Carina H-II shock structure)
        vec3 warp = vec3(
          fbm3(sampleCoord * 1.15 + vec3(1.2, 4.5, 2.1)),
          fbm3(sampleCoord * 1.15 + vec3(6.8, 2.3, 8.4)),
          0.5
        );
        float gas = fbm4(sampleCoord * 1.6 + (warp - 0.5) * 2.2);
        float ridges = ridgedFbm3(sampleCoord * 2.1 + (warp - 0.5) * 1.7);
        float dust = fbm3(sampleCoord * 2.6 - warp * 1.3 + vec3(11.0));

        // Central stellar-wind cavity (Trapezium-like blown bubble) + bright ionization wall
        float cavity = smoothstep(0.06, 0.44, r2d + (gas - 0.5) * 0.26);
        float ionWall = exp(-pow((r2d - 0.34 + (ridges - 0.5) * 0.22) * 3.8, 2.0));

        // Natural Broadband (H-alpha crimson-rose + O-III cyan-teal + reflection blue)
        vec3 hAlphaNat = vec3(0.88, 0.16, 0.30);
        vec3 oIII_Nat  = vec3(0.10, 0.68, 0.86);
        vec3 reflBlue  = vec3(0.22, 0.44, 0.95);

        // Hubble SHO Narrowband (S-II ruby-gold, H-alpha warm gold-emerald, O-III deep sapphire-cyan)
        vec3 sII_Sho   = vec3(0.95, 0.46, 0.14);
        vec3 hAlphaSho = vec3(0.86, 0.66, 0.24);
        vec3 oIII_Sho  = vec3(0.08, 0.62, 0.88);

        vec3 colOuter = mix(hAlphaNat, sII_Sho, uHubbleMix);
        vec3 colMid   = mix(reflBlue, hAlphaSho, uHubbleMix);
        vec3 colInner = mix(oIII_Nat, oIII_Sho, uHubbleMix);

        float o3Weight = clamp(ionWall * 0.9 + (1.0 - r2d) * 0.55 + uInnerCore * 0.35, 0.0, 1.0);
        vec3 emission = mix(colOuter, colMid, clamp(ridges, 0.0, 1.0));
        emission = mix(emission, colInner, o3Weight);

        // Bright ionization shock ridges without whiteout
        float shockGlow = pow(clamp(ridges, 0.0, 1.0), 2.4) * 1.35 + ionWall * 0.75;
        vec3 hdr = emission * (0.42 + gas * 1.15 + shockGlow) * mix(0.62, 1.0, cavity);

        // Dark foreground Bok-globule dust lanes absorbing background emission!
        float dustLane = smoothstep(0.54, 0.82, dust) * smoothstep(0.15, 0.75, r2d);
        vec3 dustTint = vec3(0.035, 0.022, 0.028);
        vec3 toneMapped = acesToneMap(hdr * 1.15);
        vec3 finalRgb = mix(toneMapped, dustTint, dustLane * 0.84);

        float density = clamp((gas * 0.72 + ridges * 0.52 + dustLane * 0.45) * radialMask, 0.0, 1.0);
        float alpha = clamp(density * uOpacity, 0.0, 0.88);
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(finalRgb, alpha);
      }
    `})}function Ma(z){const{seed:e=1,hubblePaletteMix:a=.45,opacity:i=.96}=z;return new Pe({transparent:!0,depthWrite:!1,side:De,blending:lt,uniforms:{uTime:{value:0},uSeed:{value:e},uHubbleMix:{value:a},uOpacity:{value:i}},vertexShader:`
      varying vec2 vUv;
      varying vec3 vLocalPos;

      void main() {
        vUv = uv;
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${Fe}
      varying vec2 vUv;
      varying vec3 vLocalPos;
      uniform float uTime;
      uniform float uSeed;
      uniform float uHubbleMix;
      uniform float uOpacity;

      void main() {
        // vUv.y: 0.0 = wide dusty base, 1.0 = photo-evaporating protostellar tip
        float y = vUv.y;
        float x = (vUv.x - 0.5) * 2.0;

        vec3 p = vec3(x * 2.4, y * 4.6, uSeed * 5.3 + uTime * 0.01);
        float billow = fbm3(p * 1.45);
        float crags  = ridgedFbm3(p * 2.6 + vec3(billow * 1.2));

        // Tapering trunk width with organic FBM billowing fingers near top
        float halfWidth = mix(0.62, 0.20, pow(y, 0.82)) + (billow - 0.5) * 0.38;
        // Rounded protostellar head cap around y ~ 0.84, fading to wispy evaporating streamers above
        float capDist = length(vec2(x / max(0.12, halfWidth), max(0.0, (y - 0.82) / 0.16)));
        float bodyField = 1.0 - smoothstep(0.58, 1.02, max(abs(x) / max(0.12, halfWidth), capDist - 0.12));
        // Soft base fade so bottom never shows a flat horizontal cut
        float baseFade = smoothstep(0.0, 0.22, y);
        float silhouette = clamp(bodyField * baseFade * (0.65 + 0.65 * billow), 0.0, 1.0);

        // Outer UV-ionized photo-evaporative halo & crisp rim lighting from OB stars above (+Y)
        float outerHalo = (1.0 - smoothstep(0.75, 1.42, max(abs(x) / max(0.14, halfWidth), capDist - 0.05))) * baseFade;
        float rimBand = clamp(outerHalo - silhouette * 0.82, 0.0, 1.0);
        float topIllum = smoothstep(0.32, 0.92, y + (crags - 0.5) * 0.25);

        // Cold opaque dark dust core vs warm infrared dust folds vs bright ionized rim
        vec3 darkCore = vec3(0.032, 0.020, 0.024);
        vec3 warmFold = mix(vec3(0.34, 0.13, 0.07), vec3(0.42, 0.20, 0.06), uHubbleMix);
        vec3 rimGold  = mix(vec3(0.95, 0.42, 0.24), vec3(1.0, 0.72, 0.26), uHubbleMix);
        vec3 rimCyan  = vec3(0.14, 0.78, 0.96);

        vec3 interior = mix(darkCore, warmFold, clamp(crags * 0.65 * (0.35 + 0.65 * topIllum), 0.0, 0.85));
        vec3 rimHdr = rimGold * (rimBand * (1.6 + 1.8 * topIllum)) + rimCyan * (outerHalo * 0.45 * topIllum);

        // Embedded nascent protostar IR glint right inside the pillar tip
        float tipDist = length(vec2(x * 2.8, (y - 0.80) * 5.5));
        vec3 irStar = vec3(1.0, 0.82, 0.52) * exp(-tipDist * tipDist * 9.0) * 1.4;

        vec3 rgb = acesToneMap(interior + rimHdr + irStar);
        float edgeFadeX = 1.0 - smoothstep(0.68, 0.98, abs(x));
        float edgeFadeY = 1.0 - smoothstep(0.84, 0.99, y);
        float alpha = clamp((silhouette * 0.94 + outerHalo * 0.36 * topIllum) * edgeFadeX * edgeFadeY * uOpacity, 0.0, 0.96);
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(rgb, alpha);
      }
    `})}function yo(z){const{arms:e=2,opacity:a=.94,morphology:i="spiral"}=z,o=i==="barred_spiral"?1:i==="elliptical"?2:i==="irregular"?3:0;return new Pe({transparent:!0,depthWrite:!1,side:De,blending:lt,uniforms:{uArms:{value:e},uOpacity:{value:a},uTime:{value:0},uMorphology:{value:o}},vertexShader:`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${Fe}
      varying vec2 vUv;
      uniform float uArms;
      uniform float uOpacity;
      uniform float uTime;
      uniform float uMorphology;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;

        float theta = atan(p.y, p.x);
        vec3 nCoord = vec3(p * 4.5, uTime * 0.01);
        vec3 mapped = vec3(0.0);
        float alpha = 0.0;

        if (uMorphology < 0.5) {
          // --- 0. GRAND-DESIGN SPIRAL GALAXY ---
          float logR = log(max(0.035, r));
          float spiralPhase = uArms * theta - 4.8 * logR;
          float arm = pow(0.5 + 0.5 * cos(spiralPhase), 2.2);
          float spur = pow(0.5 + 0.5 * cos(spiralPhase * 2.0 + 1.1), 3.5) * 0.45;
          // Orion-Cygnus Spur bridge around Earth's galactic location (~26,000 ly = 0.495 R_gal, theta ~ 1.22)
          vec2 orionLocal = p - vec2(0.495 * cos(1.22), 0.495 * sin(1.22));
          float orionSpur = exp(-dot(orionLocal, orionLocal) * 32.0) * 0.65;

          float turb = fbm3(nCoord + vec3(cos(spiralPhase) * 0.4, sin(spiralPhase) * 0.4, 0.0));
          float dustNoise = ridgedFbm3(nCoord * 1.9 + vec3(3.1));

          float bulge = exp(-pow(r / 0.19, 1.35)) * 2.4 + exp(-r * r * 140.0) * 2.2;
          float discEnv = exp(-r * 3.1) * (1.0 - smoothstep(0.76, 1.0, r));
          float armDensity = discEnv * (0.28 + 1.25 * (arm + spur + orionSpur) * (0.55 + 0.75 * turb));

          float dustPhase = pow(0.5 + 0.5 * cos(spiralPhase + 0.58), 5.0);
          float dustLane = dustPhase * dustNoise * smoothstep(0.08, 0.24, r) * (1.0 - smoothstep(0.68, 0.95, r));
          float hiiKnots = (pow(arm, 4.0) + orionSpur * 0.55) * smoothstep(0.58, 0.85, turb) * smoothstep(0.14, 0.35, r) * discEnv;

          vec3 bulgeCol = vec3(1.0, 0.86, 0.64);
          vec3 armCol   = vec3(0.48, 0.70, 1.0);
          vec3 hiiCol   = vec3(0.96, 0.24, 0.48);
          vec3 dustCol  = vec3(0.035, 0.022, 0.026);

          vec3 hdr = bulgeCol * bulge + armCol * armDensity * 1.35 + hiiCol * hiiKnots * 2.6;
          mapped = acesToneMap(hdr);
          mapped = mix(mapped, dustCol, clamp(dustLane * 1.35, 0.0, 0.88));
          alpha = clamp((bulge * 0.55 + armDensity * 1.15 + dustLane * 0.55), 0.0, 0.95) * uOpacity;
        } else if (uMorphology < 1.5) {
          // --- 1. BARRED SPIRAL GALAXY (SBb) ---
          float barDist = length(vec2(p.x * 0.9, p.y * 3.2));
          float barBody = exp(-pow(barDist / 0.42, 2.0)) * smoothstep(0.48, 0.04, abs(p.y)) * 2.9;
          float barBulge = exp(-pow(r / 0.16, 1.35)) * 3.1 + exp(-r * r * 160.0) * 2.4;

          float logR = log(max(0.18, r));
          float barSpiralPhase = 2.0 * theta - 4.4 * logR + 0.75;
          float barArm = pow(0.5 + 0.5 * cos(barSpiralPhase), 2.8) * smoothstep(0.24, 0.55, r);
          vec2 orionLocal = p - vec2(0.495 * cos(1.22), 0.495 * sin(1.22));
          float orionSpur = exp(-dot(orionLocal, orionLocal) * 30.0) * 0.6;

          float turb = fbm3(nCoord * 1.1 + vec3(0.4, 0.8, 0.0));
          float dustNoise = ridgedFbm3(nCoord * 2.2 + vec3(1.7));
          float discEnv = exp(-r * 2.9) * (1.0 - smoothstep(0.78, 1.0, r));
          float barArmDensity = discEnv * (0.24 + 1.35 * (barArm + orionSpur) * (0.6 + 0.7 * turb));

          // Leading-edge dust lanes along stellar bar and inner spiral arms
          float barDust = smoothstep(0.03, 0.12, abs(p.y)) * smoothstep(0.45, 0.05, abs(p.y)) * smoothstep(0.05, 0.38, abs(p.x)) * dustNoise * 0.85;
          float armDust = pow(0.5 + 0.5 * cos(barSpiralPhase + 0.62), 4.6) * dustNoise * smoothstep(0.22, 0.75, r);
          float totalDust = clamp(barDust + armDust, 0.0, 1.0);

          float hiiKnots = (pow(barArm, 3.5) + orionSpur * 0.5) * smoothstep(0.55, 0.82, turb) * smoothstep(0.25, 0.45, r) * discEnv;

          vec3 bulgeCol = vec3(1.0, 0.88, 0.66);
          vec3 barCol   = vec3(0.95, 0.82, 0.60);
          vec3 armCol   = vec3(0.44, 0.68, 1.0);
          vec3 hiiCol   = vec3(0.98, 0.22, 0.46);
          vec3 dustCol  = vec3(0.03, 0.018, 0.022);

          vec3 hdr = bulgeCol * barBulge + barCol * barBody * 1.2 + armCol * barArmDensity * 1.4 + hiiCol * hiiKnots * 2.8;
          mapped = acesToneMap(hdr);
          mapped = mix(mapped, dustCol, clamp(totalDust * 1.3, 0.0, 0.88));
          alpha = clamp((barBulge * 0.55 + barBody * 0.65 + barArmDensity * 1.1 + totalDust * 0.5), 0.0, 0.95) * uOpacity;
        } else if (uMorphology < 2.5) {
          // --- 2. GIANT ELLIPTICAL GALAXY (E3) ---
          float ellipR = length(vec2(p.x, p.y * 1.35));
          float deVauc = exp(-7.67 * (pow(max(0.001, ellipR / 0.32), 0.25) - 1.0));
          float ellipCore = exp(-pow(ellipR / 0.13, 1.2)) * 3.4;
          float ellipHalo = exp(-ellipR * 2.3) * (1.0 - smoothstep(0.80, 1.0, ellipR));

          float subtleGranulation = fbm3(vec3(p * 2.5, uTime * 0.005)) * 0.12;

          vec3 ellipCenterCol = vec3(1.0, 0.90, 0.72);
          vec3 ellipMidCol    = vec3(0.96, 0.78, 0.54);
          vec3 ellipOuterCol  = vec3(0.85, 0.62, 0.40);
          vec3 col = mix(ellipCenterCol, ellipMidCol, smoothstep(0.05, 0.45, ellipR));
          col = mix(col, ellipOuterCol, smoothstep(0.45, 0.85, ellipR));

          vec3 hdr = col * (deVauc * 1.85 + ellipCore + ellipHalo * 0.9 + subtleGranulation);
          mapped = acesToneMap(hdr);
          alpha = clamp((deVauc * 1.45 + ellipCore * 0.75 + ellipHalo * 0.85), 0.0, 0.95) * uOpacity;
        } else {
          // --- 3. CLUMPY IRREGULAR / STARBURST GALAXY (Irr / LMC) ---
          vec2 irrP = p - vec2(0.12, -0.09);
          float irrR = length(irrP);
          float irrTurb = fbm3(vec3(p * 3.6, uTime * 0.012));
          float irrTurb2 = fbm3(vec3((p + 1.4) * 5.4, uTime * 0.018));
          float dustNoise = ridgedFbm3(vec3(p * 3.2, 0.5));

          float irrCore = exp(-pow(irrR / 0.24, 1.4)) * 2.4;
          float discEnv = exp(-length(p) * 2.2) * (1.0 - smoothstep(0.74, 1.0, length(p)));
          float irrClumps = pow(irrTurb, 2.2) * discEnv * 3.8;
          float hiiStarburst = pow(irrTurb2, 3.2) * smoothstep(0.42, 0.82, irrTurb) * discEnv * 4.2;

          // Asymmetric chaotic dust ribbons
          float irrDust = dustNoise * smoothstep(0.35, 0.75, irrTurb) * smoothstep(0.1, 0.6, length(p));

          vec3 coreCol = vec3(1.0, 0.85, 0.66);
          vec3 clumpCol = vec3(0.45, 0.74, 1.0);
          vec3 hiiCol = vec3(0.98, 0.20, 0.52);
          vec3 dustCol = vec3(0.03, 0.02, 0.025);

          vec3 hdr = coreCol * irrCore + clumpCol * irrClumps * 1.35 + hiiCol * hiiStarburst * 2.5;
          mapped = acesToneMap(hdr);
          mapped = mix(mapped, dustCol, clamp(irrDust * 1.1, 0.0, 0.84));
          alpha = clamp((irrCore * 0.65 + irrClumps * 1.1 + hiiStarburst * 0.85 + irrDust * 0.4), 0.0, 0.95) * uOpacity;
        }

        alpha *= 1.0 - smoothstep(0.82, 1.0, r);
        if (alpha < 0.003) discard;
        gl_FragColor = vec4(mapped, alpha);
      }
    `})}function Xt(z=.55){return new Pe({transparent:!0,depthWrite:!1,side:De,blending:ce,uniforms:{uOpacity:{value:z},uTime:{value:0}},vertexShader:`
      varying vec2 vUv;
      varying vec3 vPos;
      void main() {
        vUv = uv;
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${Fe}
      varying vec2 vUv;
      varying vec3 vPos;
      uniform float uOpacity;
      uniform float uTime;

      void main() {
        // Transverse cross-section fade: 0 at ribbon edges, 1 along central gravitational spine
        float crossProfile = pow(sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265), 2.2);
        float endFade = sin(clamp(vUv.y, 0.0, 1.0) * 3.14159265);
        float n = fbm4(vPos * 0.35 + vec3(0.0, 0.0, uTime * 0.02));
        float density = crossProfile * pow(endFade, 0.55) * (0.45 + 0.85 * n);

        // Warm golden cluster nodes at ends -> cool cobalt-violet WHIM baryon bridge in voids
        float nodeProximity = 1.0 - endFade;
        vec3 whimCol = mix(vec3(0.28, 0.46, 0.92), vec3(0.98, 0.78, 0.42), pow(nodeProximity, 1.6));
        vec3 col = acesToneMap(whimCol * density * 1.35);
        float alpha = clamp(density * uOpacity, 0.0, 0.75);
        if (alpha < 0.003) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `})}function wa(z=.82){return new Pe({transparent:!0,depthWrite:!1,side:Ia,uniforms:{uOpacity:{value:z},uTime:{value:0}},vertexShader:`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${Fe}
      varying vec3 vDir;
      uniform float uOpacity;
      uniform float uTime;

      void main() {
        // Acoustic baryon-photon oscillation peaks (1 deg scale speckles + Sachs-Wolfe quadrupole)
        float largeScale = fbm3(vDir * 2.6);
        float acousticPeak = fbm4(vDir * 14.5 + vec3(largeScale * 0.8));
        float fineScale = noise3D(vDir * 36.0) * 0.22;
        float dt = clamp(0.48 * acousticPeak + 0.34 * largeScale + fineScale, 0.0, 1.0);

        // Authentic Planck Collaboration microkelvin temperature colormap
        vec3 coldDeep = vec3(0.02, 0.08, 0.34);
        vec3 coldCyan = vec3(0.08, 0.48, 0.78);
        vec3 neutral  = vec3(0.88, 0.89, 0.76);
        vec3 warmGold = vec3(0.94, 0.54, 0.14);
        vec3 hotRed   = vec3(0.62, 0.08, 0.05);

        vec3 col;
        if (dt < 0.35) {
          col = mix(coldDeep, coldCyan, dt / 0.35);
        } else if (dt < 0.52) {
          col = mix(coldCyan, neutral, (dt - 0.35) / 0.17);
        } else if (dt < 0.72) {
          col = mix(neutral, warmGold, (dt - 0.52) / 0.20);
        } else {
          col = mix(warmGold, hotRed, (dt - 0.72) / 0.28);
        }

        gl_FragColor = vec4(col * 0.88, uOpacity);
      }
    `})}function go(){return new Pe({transparent:!0,depthWrite:!0,uniforms:{uTime:{value:0},uOpacity:{value:1},uAlphaRatio:{value:1}},vertexShader:`
      varying vec3 vNormalObj;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      void main() {
        vNormalObj = normalize(position);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,fragmentShader:`
      ${Fe}
      varying vec3 vNormalObj;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      uniform float uTime;
      uniform float uOpacity;
      uniform float uAlphaRatio;

      void main() {
        float mu = clamp(dot(vNormalView, vViewDir), 0.0, 1.0);
        // Eddington solar limb darkening law I(mu) = 0.4 + 0.6*mu
        float limb = pow(mu, 0.52);

        vec3 p = vNormalObj * 9.5 + vec3(uTime * 0.08, -uTime * 0.05, uTime * 0.06);
        float gran = fbm5(p * 2.2);
        float superGran = ridgedFbm4(vNormalObj * 5.0 + vec3(uTime * 0.04));
        float spotField = fbm4(vNormalObj * 3.8 + vec3(2.4));
        float sunspot = smoothstep(0.73, 0.81, spotField) * smoothstep(0.55, 0.15, abs(vNormalObj.y));

        vec3 coreWhite = vec3(1.0, 0.97, 0.88);
        vec3 midGold   = vec3(1.0, 0.72, 0.22);
        vec3 limbAmber = vec3(0.88, 0.32, 0.06);
        vec3 umbra     = vec3(0.18, 0.05, 0.01);

        vec3 photo = mix(limbAmber, midGold, smoothstep(0.0, 0.58, limb));
        photo = mix(photo, coreWhite, smoothstep(0.45, 1.0, limb) * (0.55 + 0.45 * gran));
        photo += vec3(0.28, 0.16, 0.04) * superGran * (1.0 - limb * 0.5);
        photo = mix(photo, umbra, sunspot * 0.85);

        float alphaBoost = clamp(uAlphaRatio, 0.55, 2.3);
        vec3 tempTint = mix(vec3(0.86, 0.94, 1.06), vec3(1.10, 0.94, 0.82), smoothstep(0.65, 1.85, alphaBoost));
        photo *= tempTint * (0.78 + 0.22 * alphaBoost);

        gl_FragColor = vec4(acesToneMap(photo * 1.45), uOpacity);
      }
    `})}let Yt=null;function bo(){if(!Yt){const z=new Uint8Array([128,128,128,255]),e=new Fa(z,1,1,ka);e.colorSpace=Da,e.minFilter=oa,e.magFilter=oa,e.needsUpdate=!0,Yt=e}return Yt}function Zt(z,e){const a=((e==null?void 0:e.sanctuaryDir)??new E(.6188,.3827,.6867)).clone().normalize(),i=((e==null?void 0:e.forestDir)??new E(-.6188,.3827,-.6867)).clone().normalize(),o=((e==null?void 0:e.anchorEast)??new E(Math.cos(42*Math.PI/180),0,-Math.sin(42*Math.PI/180))).clone().normalize(),r=((e==null?void 0:e.anchorSouth)??new E().crossVectors(o,a)).clone().normalize(),n=bo();return new Pe({transparent:!0,depthWrite:!0,uniforms:{uSunDir:{value:z.clone().normalize()},uTime:{value:0},uOpacity:{value:1},uUseSphereDirAttr:{value:e!=null&&e.useSphereDirAttr?1:0},uDetailScale:{value:0},uSanctuaryDir:{value:a},uForestDir:{value:i},uAnchorEast:{value:o},uAnchorSouth:{value:r},uPlanetTilesPerRad:{value:(e==null?void 0:e.planetTilesPerRad)??11926633e-1},uAnchorTileOffset:{value:new ba(0,0)},uNauvisMap:{value:n},uNauvisBlend:{value:0},uNauvisContinentalMap:{value:n},uNauvisContinentalSpan:{value:0},uNauvisRegionalMap:{value:n},uNauvisRegionalSpan:{value:0},uNauvisDetailMap:{value:n},uNauvisDetailCenter:{value:new ba(0,0)},uNauvisDetailSpan:{value:0},uForestKeepStrength:{value:1},uPolarIceStrength:{value:1},uLavaEmissiveStrength:{value:0},uFallbackOceanColor:{value:new ue(401472)},uFallbackLandColor:{value:new ue(2779698)},uSurfaceHandoffBlend:{value:0},uHazeStrength:{value:0},uHazeColor:{value:new ue(8964594)},uSurfaceDaylightGain:{value:1.08}},toneMapped:!0,vertexShader:`
      ${e!=null&&e.useSphereDirAttr?"attribute vec3 aSphereDir;":""}
      uniform vec3 uSanctuaryDir;
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vWorldSanctuaryDir;

      void main() {
        vObjPos = ${e!=null&&e.useSphereDirAttr?"normalize(aSphereDir)":"normalize(position)"};
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vWorldSanctuaryDir = normalize(mat3(modelMatrix) * uSanctuaryDir);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,fragmentShader:`
      ${Fe}
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vWorldSanctuaryDir;
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uOpacity;
      uniform float uDetailScale;
      uniform vec3 uSanctuaryDir;
      uniform vec3 uForestDir;
      uniform vec3 uAnchorEast;
      uniform vec3 uAnchorSouth;
      uniform float uPlanetTilesPerRad;
      uniform vec2 uAnchorTileOffset;
      uniform sampler2D uNauvisMap;
      uniform float uNauvisBlend;
      uniform sampler2D uNauvisContinentalMap;
      uniform float uNauvisContinentalSpan;
      uniform sampler2D uNauvisRegionalMap;
      uniform float uNauvisRegionalSpan;
      uniform sampler2D uNauvisDetailMap;
      uniform vec2 uNauvisDetailCenter;
      uniform float uNauvisDetailSpan;
      uniform float uForestKeepStrength;
      uniform float uPolarIceStrength;
      uniform float uLavaEmissiveStrength;
      uniform vec3 uFallbackOceanColor;
      uniform vec3 uFallbackLandColor;
      uniform float uSurfaceHandoffBlend;
      uniform float uHazeStrength;
      uniform vec3 uHazeColor;
      uniform float uSurfaceDaylightGain;

      void main() {
        vec3 p = normalize(vObjPos);
        float detailWeight = clamp(uDetailScale, 0.0, 1.0);

        vec3 warp = vec3(
          noise3D(p * 2.2 + vec3(1.7)) - 0.5,
          noise3D(p * 2.2 + vec3(8.3)) - 0.5,
          noise3D(p * 2.2 + vec3(4.9)) - 0.5
        );
        float cont = fbm3(p * 2.75 + warp * 0.95);
        float ridges = ridgedFbm3(p * 10.5 + warp * 1.3);
        float detail = fbm3(p * 24.0);

        // Anchor the primary Sanctuary continent & archipelago smoothly around uSanctuaryDir (22.5N, 42.0E)
        vec3 sDir = normalize(uSanctuaryDir);
        vec3 relP = p - sDir;
        float dSanc = length(relP);
        float continentPedestal = exp(-pow(dSanc / 0.24, 2.0)) * 0.165;
        float islandArchipelago = exp(-pow(dSanc / 0.042, 2.0)) * 0.075;

        // Multi-scale organic FBM terrain & fjord coastlines (zero radial bullseye rings or high-freq hash aliasing!)
        if (detailWeight > 0.01 && uNauvisBlend < 0.99) {
          float regionalMtn = ridgedFbm3(p * 42.0 + warp * 0.55);
          float coastalFbm = fbm3(p * 145.0) - 0.48;
          float valleyDetail = (fbm3(p * 320.0 + vec3(regionalMtn * 0.6)) - 0.50) * 0.09;
          float valleyCalm = smoothstep(0.014, 0.068, dSanc);
          cont += (coastalFbm * 0.11 + valleyDetail + (regionalMtn - 0.34) * 0.075 * valleyCalm) * detailWeight;
          ridges = mix(ridges, clamp(ridges * 0.48 + regionalMtn * 0.62, 0.0, 1.0), detailWeight * 0.72 * valleyCalm);
          detail = mix(detail, clamp(detail * 0.48 + (coastalFbm + 0.5) * 0.60, 0.0, 1.0), detailWeight * 0.78);
        }
        cont += continentPedestal + islandArchipelago;

        float seaLevel = 0.505;
        float coastFeather = mix(0.012, 0.0038, detailWeight);
        float isLand = smoothstep(seaLevel - coastFeather * 0.7, seaLevel + coastFeather, cont);
        float elev = clamp((cont - seaLevel) / (1.0 - seaLevel), 0.0, 1.0);
        float mountain = pow(ridges, 1.85) * smoothstep(0.04, 0.36, elev);

        // Seed-faithful 4-tier Nauvis orbital terrain pyramid (Equirectangular Globe -> Continental 5,243 km
        // -> Regional 1,311 km -> Live Ring 5 Detail 327.68 km) at exact 1:1 physical tiles/radian scale!
        float nauvisWeight = 0.0;
        vec3 nauvisAlbedo = vec3(0.0);
        float nauvisLand = isLand;
        if (uNauvisBlend > 0.001) {
          float lon = atan(p.x, p.z);
          float latRad = asin(clamp(p.y, -1.0, 1.0));
          vec2 nauvisUv = vec2(
            fract(lon / 6.28318530718 + 0.5),
            clamp(latRad / 3.14159265359 + 0.5, 0.001, 0.999)
          );
          vec4 baseTex = texture2D(uNauvisMap, nauvisUv);
          vec3 pyramidCol = pow(max(baseTex.rgb, vec3(0.0)), vec3(2.2));
          float pyramidLand = baseTex.a;

          // Exact azimuthal equidistant physical tile coordinates around uSanctuaryDir aligned to (+X East, +Z South)
          float dotS = clamp(dot(p, sDir), -1.0, 1.0);
          float theta = acos(dotS);
          float tx = dot(p, uAnchorEast);
          float tz = dot(p, uAnchorSouth);
          float sinTheta = length(vec2(tx, tz));
          vec2 arcRad = sinTheta > 1e-6 ? (vec2(tx, tz) / sinTheta) * theta : vec2(0.0);
          vec2 tilePos = arcRad * uPlanetTilesPerRad + uAnchorTileOffset;

          // Tier 3: Continental 5,243 km tangent map (covers entire visible hemisphere ~ +/-0.88 rad)
          if (uNauvisContinentalSpan > 1.0 && theta < 1.05) {
            vec2 cUv = tilePos / uNauvisContinentalSpan + vec2(0.5);
            float cRad = length((cUv - vec2(0.5)) * 2.0);
            float cMask = 1.0 - smoothstep(0.68, 0.96, cRad);
            if (cMask > 0.001) {
              vec4 cTex = texture2D(uNauvisContinentalMap, clamp(cUv, vec2(0.002), vec2(0.998)));
              vec3 cLin = pow(max(cTex.rgb, vec3(0.0)), vec3(2.2));
              pyramidCol = mix(pyramidCol, cLin, cMask);
              pyramidLand = mix(pyramidLand, cTex.a, cMask);
            }
          }

          // Tier 2: Regional 1,311 km tangent map (smoothly bridges Ring 5 to Continental)
          if (uNauvisRegionalSpan > 1.0 && theta < 0.30) {
            vec2 rUv = tilePos / uNauvisRegionalSpan + vec2(0.5);
            float rRad = length((rUv - vec2(0.5)) * 2.0);
            float rMask = 1.0 - smoothstep(0.68, 0.96, rRad);
            if (rMask > 0.001) {
              vec4 rTex = texture2D(uNauvisRegionalMap, clamp(rUv, vec2(0.002), vec2(0.998)));
              vec3 rLin = pow(max(rTex.rgb, vec3(0.0)), vec3(2.2));
              pyramidCol = mix(pyramidCol, rLin, rMask);
              pyramidLand = mix(pyramidLand, rTex.a, rMask);
            }
          }

          // Tier 1: Live Clipmap Ring 5 (327.68 km, exact 1:1 pixels + live factory footprint!)
          if (uNauvisDetailSpan > 1.0 && theta < 0.14) {
            vec2 dUv = (tilePos - uNauvisDetailCenter) / uNauvisDetailSpan + vec2(0.5);
            float dRad = length((dUv - vec2(0.5)) * 2.0);
            float dMask = 1.0 - smoothstep(0.66, 0.96, dRad);
            if (dMask > 0.001) {
              vec4 dTex = texture2D(uNauvisDetailMap, clamp(dUv, vec2(0.002), vec2(0.998)));
              // Ring 5 DataTexture uses SRGBColorSpace (GPU already decodes linear); alpha=0 means unbaked border
              float validDetail = dMask * clamp(dTex.a, 0.0, 1.0);
              if (validDetail > 0.001) {
                float dIsWater = step(dTex.g * 1.12, dTex.b) * step(dTex.r * 1.65, dTex.b);
                pyramidCol = mix(pyramidCol, dTex.rgb, validDetail);
                pyramidLand = mix(pyramidLand, 1.0 - dIsWater, validDetail);
              }
            }
          }

          // Keep pyramid colors 100% faithful across Detail/Regional/Continental tiers; subtle grain only at far limb
          float farOrbitGrain = 1.0 + (0.04 * (detail - 0.5)) * smoothstep(0.35, 0.85, theta) * (1.0 - clamp(uSurfaceHandoffBlend, 0.0, 1.0));
          nauvisAlbedo = pyramidCol * farOrbitGrain;
          nauvisLand = pyramidLand;

          // Preserve Forest World Sanctuary continent on Nauvis's far hemisphere (22.5N, 138W) only
          float dForest = length(p - normalize(uForestDir));
          float forestKeep = (1.0 - smoothstep(0.18, 0.42, dForest)) * clamp(uForestKeepStrength, 0.0, 1.0);
          nauvisWeight = clamp(uNauvisBlend, 0.0, 1.0) * (1.0 - forestKeep);
          isLand = mix(isLand, nauvisLand, nauvisWeight);
        }

        // Single-pass hardware derivatives compute crisp terrain normal shading without screen-space sparkle
        float reliefVal = mix(cont + mountain * 0.28, nauvisLand * 0.36 + detail * 0.06, nauvisWeight);
        vec3 dPosX = dFdx(vWorldPos);
        vec3 dPosY = dFdy(vWorldPos);
        vec3 gradSurf = vec3(dFdx(reliefVal), dFdy(reliefVal), 0.0);
        float handoffBlend = clamp(uSurfaceHandoffBlend, 0.0, 1.0);
        float bumpStrength = mix(10.0, 15.0, detailWeight) * isLand * (1.0 - nauvisWeight * (0.55 + 0.38 * handoffBlend));
        vec3 baseN = normalize(vWorldNormal);
        vec3 tangPerturb = normalize(dPosX + vec3(1e-6)) * (-gradSurf.x * bumpStrength)
                         + normalize(dPosY + vec3(1e-6)) * (-gradSurf.y * bumpStrength);
        vec3 N = normalize(baseN + clamp(tangPerturb, -0.35, 0.35));
        vec3 L = normalize(uSunDir);
        vec3 V = normalize(cameraPosition - vWorldPos);

        float lat = abs(p.y);
        float polarIce = smoothstep(mix(0.76, 0.90, nauvisWeight) - detail * 0.06, mix(0.86, 0.96, nauvisWeight), lat + mountain * 0.14 * (1.0 - nauvisWeight * 0.6)) * clamp(uPolarIceStrength, 0.0, 1.0) * (1.0 - handoffBlend * 0.85);

        // Bathymetric ocean colors (deep sapphire ocean -> turquoise coral reefs)
        float shelf = smoothstep(seaLevel - 0.085, seaLevel, cont);
        vec3 abyssalOcean = vec3(0.012, 0.055, 0.16);
        vec3 shallowReef  = vec3(0.04, 0.38, 0.52);
        vec3 beachSand    = vec3(0.76, 0.70, 0.54);
        vec3 oceanAlbedo  = mix(abyssalOcean, shallowReef, pow(shelf, 2.0));

        // Lush Sanctuary rainforest + alpine granite peaks + high-elevation snowcaps
        float aridity = smoothstep(0.18, 0.40, lat) * (1.0 - smoothstep(0.40, 0.64, lat)) * smoothstep(0.42, 0.72, detail);
        aridity *= smoothstep(0.03, 0.16, dSanc);

        vec3 lushForest  = vec3(0.068, 0.31, 0.105);
        vec3 brightCanopy = vec3(0.145, 0.44, 0.165);
        vec3 gladeMeadow  = vec3(0.22, 0.54, 0.21);
        vec3 desertSand  = vec3(0.62, 0.50, 0.34);
        vec3 alpineRock  = vec3(0.28, 0.30, 0.33);
        vec3 snowCap     = vec3(0.92, 0.96, 1.0);

        vec3 landAlbedo = mix(lushForest, brightCanopy, smoothstep(0.30, 0.74, detail));
        landAlbedo = mix(landAlbedo, desertSand, aridity * 0.78);
        float rockMask = smoothstep(0.28, 0.58, mountain + elev * 0.36) * smoothstep(0.018, 0.065, dSanc);
        landAlbedo = mix(landAlbedo, alpineRock, rockMask);
        landAlbedo = mix(landAlbedo, snowCap, smoothstep(0.56, 0.80, mountain + elev * 0.30) * smoothstep(0.025, 0.075, dSanc));
        // Coherent sunlit emerald valley & central glade clearing hint around uSanctuaryDir
        float valleyGreen = (1.0 - smoothstep(0.012, 0.055, dSanc)) * detailWeight;
        float centerClearing = (1.0 - smoothstep(0.002, 0.011, dSanc)) * detailWeight;
        landAlbedo = mix(landAlbedo, brightCanopy, valleyGreen * 0.45);
        landAlbedo = mix(landAlbedo, gladeMeadow, centerClearing * 0.65);

        // Slim sandy coral shoreline strictly along coast threshold
        float beachMask = (1.0 - smoothstep(0.0, 0.015, elev)) * isLand * detailWeight;
        landAlbedo = mix(landAlbedo, beachSand, beachMask * 0.65);

        // Non-Nauvis Space Age planets (Vulcanus, Fulgora, Gleba, Aquilo) use their own planet-palette fallback
        // instead of Earth green/blue continents if viewed before the worker equirectangular bake completes.
        float earthFallbackMix = clamp(uForestKeepStrength, 0.0, 1.0);
        vec3 planetOceanFallback = uFallbackOceanColor * (0.72 + 0.52 * pow(shelf, 1.6));
        vec3 planetLandFallback = uFallbackLandColor * (0.68 + 0.58 * detail) + vec3(0.08) * mountain;
        oceanAlbedo = mix(planetOceanFallback, oceanAlbedo, earthFallbackMix);
        landAlbedo = mix(planetLandFallback, landAlbedo, earthFallbackMix);

        vec3 albedo = mix(oceanAlbedo, landAlbedo, isLand);
        if (nauvisWeight > 0.001) {
          albedo = mix(albedo, nauvisAlbedo, nauvisWeight);
        }
        albedo = mix(albedo, snowCap, polarIce);

        // Solar illumination + warm sunset terminator scattering + Fresnel ocean sun-glint
        float ndl = dot(N, L);
        float dayFactor = smoothstep(-0.08, 0.12, ndl);
        float diffuse = max(0.0, ndl);
        float twilight = exp(-pow((ndl + 0.01) * 9.5, 2.0)) * 0.32;

        vec3 H = normalize(L + V);
        float fresnel = 0.03 + 0.97 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0);
        float spec = pow(max(0.0, dot(N, H)), 96.0) * (1.0 - isLand) * (1.0 - polarIce) * dayFactor;
        vec3 glint = vec3(1.0, 0.90, 0.72) * spec * (0.55 + 0.75 * fresnel) * (1.0 - handoffBlend * 0.75);

        float nightMask = smoothstep(0.02, -0.18, ndl) * isLand * (1.0 - polarIce);
        float coastal = (1.0 - smoothstep(0.0, 0.16, elev));
        float cityClusters = pow(smoothstep(0.60, 0.82, detail), 2.5) * mix(coastal, 0.65, nauvisWeight);
        vec3 nightLights = vec3(1.0, 0.72, 0.32) * cityClusters * nightMask * 0.48 * clamp(uForestKeepStrength, 0.0, 1.0) * (1.0 - handoffBlend);

        // Volcanic molten lava emissive radiance (Vulcanus glowing calderas visible even on night side)
        float lavaMask = clamp(uLavaEmissiveStrength, 0.0, 1.0) * (1.0 - isLand) * smoothstep(0.22, 0.65, albedo.r);
        vec3 lavaEmissive = albedo * lavaMask * (1.35 + 0.30 * (1.0 - dayFactor));

        // Linear daylight radiance calibrated for Three.js single-pass tonemapping & sRGB encoding
        vec3 ambientNight = albedo * mix(0.03, 0.14, detailWeight);
        vec3 sunsetTint = vec3(0.92, 0.36, 0.14) * twilight * albedo * 1.15 * (1.0 - handoffBlend * 0.8);
        vec3 orbitalLit = albedo * (diffuse * 1.24 + 0.06 * dayFactor) + sunsetTint + glint + nightLights + lavaEmissive + ambientNight;

        // Near-surface daylight calibration matches CapytorioPlanetarySurfaceLayer's MeshStandardMaterial
        // (same linear albedo, daylight exposure, and Rayleigh atmospheric aerial haze) for an invisible seam!
        vec3 worldSDir = normalize(vWorldSanctuaryDir);
        float surfaceNdl = mix(0.84, 1.04, clamp(dot(baseN, normalize(worldSDir * 0.75 + L * 0.25)), 0.0, 1.0));
        vec3 surfaceLit = albedo * (uSurfaceDaylightGain * surfaceNdl) + lavaEmissive * 0.45;
        float matchWeight = handoffBlend * nauvisWeight;
        vec3 lit = mix(orbitalLit, surfaceLit, matchWeight);

        // Apply matching Rayleigh daylight aerial haze during atmospheric crossfade (linear-space mix)
        float hazeAmt = clamp(uHazeStrength * matchWeight, 0.0, 0.72);
        lit = mix(lit, uHazeColor, hazeAmt);

        gl_FragColor = vec4(max(lit, vec3(0.0)), uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `})}function xa(z,e){const a=((e==null?void 0:e.sanctuaryDir)??new E(.6188,.3827,.6867)).clone().normalize();return new Pe({transparent:!0,depthWrite:!1,side:e!=null&&e.doubleSide?De:so,uniforms:{uSunDir:{value:z.clone().normalize()},uTime:{value:0},uOpacity:{value:.88},uUseSphereDirAttr:{value:e!=null&&e.useSphereDirAttr?1:0},uDetailScale:{value:0},uCloudClear:{value:0},uSanctuaryDir:{value:a},uCloudTint:{value:new ue(1,.99,.97)}},vertexShader:`
      ${e!=null&&e.useSphereDirAttr?"attribute vec3 aSphereDir;":""}
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;

      void main() {
        vObjPos = ${e!=null&&e.useSphereDirAttr?"normalize(aSphereDir)":"normalize(position)"};
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${Fe}
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uOpacity;
      uniform float uDetailScale;
      uniform float uCloudClear;
      uniform vec3 uSanctuaryDir;
      uniform vec3 uCloudTint;

      void main() {
        vec3 dir = normalize(vObjPos);
        vec3 p = dir * 3.4 + vec3(uTime * 0.008, 0.0, -uTime * 0.006);
        // Coriolis zonal trade-wind swirl
        p.x += sin(dir.y * 7.0) * 0.45;
        vec3 warp = vec3(fbm3(p * 1.3), fbm3(p * 1.3 + vec3(5.2)), fbm3(p * 1.3 + vec3(9.1)));
        float n = fbm3(p * 1.85 + (warp - 0.5) * 1.6);

        if (uDetailScale > 0.02) {
          float fineCumulus = noise3D(dir * 48.0 + vec3(uTime * 0.02, 0.0, -uTime * 0.015));
          float billow = noise3D(dir * 16.0 - vec3(uTime * 0.01, 0.0, uTime * 0.012));
          n = mix(
            n,
            clamp(n * 0.45 + billow * 0.35 + fineCumulus * 0.34, 0.0, 1.0),
            clamp(uDetailScale, 0.0, 1.0) * 0.72
          );
        }

        // Smoothly open a sunlit atmospheric descent window over the landing hemisphere
        float dSanc = length(dir - normalize(uSanctuaryDir));
        float approachRing = smoothstep(0.012, 0.048, dSanc) * (1.0 - smoothstep(0.11, 0.24, dSanc));
        n = clamp(n + approachRing * clamp(uDetailScale, 0.0, 1.0) * 0.24, 0.0, 1.0);
        float clearWindow = mix(1.0, smoothstep(0.008, 0.036, dSanc), clamp(uCloudClear, 0.0, 1.0));

        float cloud = smoothstep(0.40, 0.66, n) * clearWindow;
        if (cloud < 0.01) discard;

        float ndl = dot(normalize(vWorldNormal), normalize(uSunDir));
        float day = smoothstep(-0.14, 0.22, ndl);
        float sunset = exp(-pow((ndl + 0.02) * 7.5, 2.0));

        vec3 dayWhite = uCloudTint;
        vec3 duskCoral = mix(vec3(0.98, 0.56, 0.32), uCloudTint, 0.35);
        vec3 nightCloud = uCloudTint * vec3(0.025, 0.04, 0.065);

        vec3 col = mix(nightCloud, dayWhite * (0.48 + 0.62 * max(0.0, ndl)), day);
        col += duskCoral * sunset * 0.35;
        gl_FragColor = vec4(acesToneMap(col), cloud * uOpacity);
      }
    `})}function Sa(z){const{sunDir:e,rayleighColor:a=new ue(.18,.54,1),intensity:i=1.35}=z;return new Pe({transparent:!0,depthWrite:!1,side:Ia,blending:ce,uniforms:{uSunDir:{value:e.clone().normalize()},uRayleigh:{value:a},uIntensity:{value:i},uOpacity:{value:1}},vertexShader:`
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,fragmentShader:`
      ${Fe}
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      uniform vec3 uSunDir;
      uniform vec3 uRayleigh;
      uniform float uIntensity;
      uniform float uOpacity;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        // BackSide normal faces outward from sphere center; grazing limb is where dot(N, -V) -> 0
        float viewGrazing = clamp(1.0 - abs(dot(N, V)), 0.0, 1.0);
        float limbOpticalDepth = pow(viewGrazing, 2.8) * smoothstep(0.0, 0.42, viewGrazing);

        float sunAngle = dot(N, L);
        float dayScatter = smoothstep(-0.28, 0.45, sunAngle);
        float terminatorGlow = exp(-pow((sunAngle + 0.06) * 5.2, 2.0));
        // Forward Mie scattering when looking near the Sun behind the planet limb
        float cosTheta = clamp(dot(-V, L), 0.0, 1.0);
        float mieForward = pow(cosTheta, 6.0) * 0.55;

        vec3 sunsetAmber = vec3(1.0, 0.38, 0.12);
        vec3 scatterCol = mix(uRayleigh, sunsetAmber, clamp(terminatorGlow * 0.72, 0.0, 0.85));
        vec3 hdr = scatterCol * limbOpticalDepth * (dayScatter + terminatorGlow * 0.55 + mieForward) * uIntensity;
        vec3 mapped = acesToneMap(hdr);
        float alpha = clamp(length(mapped) * uOpacity, 0.0, 0.95);
        if (alpha < 0.003) discard;
        gl_FragColor = vec4(mapped, alpha);
      }
    `})}function Kt(z){const{sunDir:e,baseColorHex:a=9141876,highlandColorHex:i=13358561}=z;return new Pe({transparent:!0,depthWrite:!0,uniforms:{uSunDir:{value:e.clone().normalize()},uBaseCol:{value:new ue(a)},uHighCol:{value:new ue(i)},uOpacity:{value:1}},vertexShader:`
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;

      void main() {
        vObjPos = normalize(position);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${Fe}
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      uniform vec3 uSunDir;
      uniform vec3 uBaseCol;
      uniform vec3 uHighCol;
      uniform float uOpacity;

      float craterHeight(vec3 p) {
        float maria = fbm4(p * 2.2);
        float r1 = ridgedFbm4(p * 7.5);
        float r2 = ridgedFbm4(p * 18.0) * 0.45;
        return maria * 0.55 + r1 * 0.32 + r2 * 0.18;
      }

      void main() {
        vec3 p = vObjPos;
        float h = craterHeight(p);
        float eps = 0.01;
        float dx = craterHeight(p + vec3(eps, 0.0, 0.0)) - h;
        float dy = craterHeight(p + vec3(0.0, eps, 0.0)) - h;
        vec3 N = normalize(vWorldNormal + vec3(dx, dy, 0.0) * 6.5);
        vec3 L = normalize(uSunDir);

        // Lommel-Seeliger lunar regolith reflectance (authentic crisp opposition & terminator!)
        float ndl = max(0.0, dot(N, L));
        vec3 albedo = mix(uBaseCol * 0.52, uHighCol, smoothstep(0.38, 0.72, h));
        // Bright ray-crater ejecta streaks
        float rays = pow(clamp(ridgedFbm4(p * 14.0), 0.0, 1.0), 4.0);
        albedo += vec3(0.18) * rays;

        vec3 lit = albedo * (ndl * 1.42 + 0.012);
        gl_FragColor = vec4(acesToneMap(lit), uOpacity);
      }
    `})}function Mo(z){return new Pe({transparent:!0,depthWrite:!0,uniforms:{uSunDir:{value:z.clone().normalize()},uTime:{value:0},uOpacity:{value:1}},vertexShader:`
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;

      void main() {
        vObjPos = normalize(position);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${Fe}
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uOpacity;

      void main() {
        vec3 p = vObjPos;
        float lat = asin(clamp(p.y, -1.0, 1.0));
        float lon = atan(p.z, p.x);

        // Kelvin-Helmholtz shear eddies along alternating zonal ammonia/hydrosulfide cloud belts
        float eddy = fbm5(vec3(p.x * 5.5 + uTime * 0.03, lat * 12.0, p.z * 5.5));
        float fineCurl = fbm4(vec3(p.x * 14.0 - eddy * 2.2, lat * 26.0, p.z * 14.0));
        float warpedLat = lat + (eddy - 0.5) * 0.16 + (fineCurl - 0.5) * 0.06;

        float band1 = sin(warpedLat * 18.0);
        float band2 = cos(warpedLat * 34.0) * 0.45;
        float beltFactor = clamp(0.5 + 0.36 * band1 + 0.22 * band2, 0.0, 1.0);

        // Great Anticyclonic Vortex at southern tropical belt (lat ~ -0.36)
        float dLon = mod(lon - 1.1 + 3.14159, 6.28318) - 3.14159;
        vec2 stormCoord = vec2(dLon * 2.4, (lat + 0.36) * 6.2);
        float stormR = length(stormCoord);
        float stormMask = 1.0 - smoothstep(0.55, 1.05, stormR);
        float stormSwirl = fbm4(vec3(stormCoord * 3.5, stormR * 4.0 - uTime * 0.12));

        vec3 ammoniaCream = vec3(0.93, 0.86, 0.74);
        vec3 ochreBelt    = vec3(0.76, 0.48, 0.28);
        vec3 deepUmber    = vec3(0.42, 0.24, 0.16);
        vec3 polarHaze    = vec3(0.38, 0.44, 0.54);
        vec3 vortexRust   = vec3(0.84, 0.31, 0.16);

        vec3 col = mix(deepUmber, ochreBelt, smoothstep(0.18, 0.52, beltFactor));
        col = mix(col, ammoniaCream, smoothstep(0.52, 0.86, beltFactor));
        col = mix(col, mix(vortexRust, ammoniaCream, stormSwirl * 0.42), stormMask * 0.92);
        col = mix(col, polarHaze, smoothstep(0.72, 0.96, abs(p.y)));

        float ndl = max(0.0, dot(normalize(vWorldNormal), normalize(uSunDir)));
        // Subtle atmospheric limb softening
        vec3 lit = col * (pow(ndl, 0.85) * 1.32 + 0.015);
        gl_FragColor = vec4(acesToneMap(lit), uOpacity);
      }
    `})}function $t(z){const{innerRadius:e,outerRadius:a,planetRadius:i,sunDir:o}=z;return new Pe({transparent:!0,depthWrite:!1,side:De,uniforms:{uInner:{value:e},uOuter:{value:a},uPlanetR:{value:i},uSunDir:{value:o.clone().normalize()},uOpacity:{value:.92}},vertexShader:`
      uniform float uPlanetR;
      varying vec3 vLocalPos;
      varying vec3 vRelWorld;
      varying float vScaledPlanetR;

      void main() {
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vec3 planetCenterWorld = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vRelWorld = wp.xyz - planetCenterWorld;
        float worldScale = length(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0));
        vScaledPlanetR = uPlanetR * worldScale;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,fragmentShader:`
      ${Fe}
      varying vec3 vLocalPos;
      varying vec3 vRelWorld;
      varying float vScaledPlanetR;
      uniform float uInner;
      uniform float uOuter;
      uniform vec3 uSunDir;
      uniform float uOpacity;

      void main() {
        // RingGeometry lies in XY plane before rotation
        float r = length(vLocalPos.xy);
        float u = clamp((r - uInner) / max(0.001, uOuter - uInner), 0.0, 1.0);
        if (u <= 0.001 || u >= 0.999) discard;

        // Multi-frequency radial ringlets + Cassini Division (u ~ 0.61..0.67) + Encke Gap (u ~ 0.88)
        float ringlets = 0.55 + 0.45 * sin(u * 190.0) * cos(u * 73.0);
        float fineRinglets = 0.75 + 0.25 * sin(u * 520.0);
        float cRing = smoothstep(0.0, 0.16, u) * 0.35 + smoothstep(0.16, 0.22, u) * 0.65;
        float cassini = 1.0 - 0.92 * exp(-pow((u - 0.64) * 34.0, 2.0));
        float encke   = 1.0 - 0.78 * exp(-pow((u - 0.88) * 95.0, 2.0));
        float outerFade = 1.0 - smoothstep(0.94, 1.0, u);

        float opticalDepth = clamp(cRing * ringlets * fineRinglets * cassini * encke * outerFade, 0.0, 1.0);

        // Crisp cylindrical shadow cast by the gas giant body onto the anti-solar side of the rings!
        vec3 L = normalize(uSunDir);
        float alongSun = dot(vRelWorld, L);
        float perpDist = length(vRelWorld - L * alongSun);
        float inShadow = alongSun < 0.0
          ? 1.0 - smoothstep(vScaledPlanetR * 0.96, vScaledPlanetR * 1.04, perpDist)
          : 0.0;

        vec3 iceCream = vec3(0.95, 0.89, 0.78);
        vec3 dustyTan = vec3(0.74, 0.62, 0.48);
        vec3 col = mix(dustyTan, iceCream, smoothstep(0.2, 0.6, u) * ringlets);
        col *= mix(1.15, 0.035, inShadow);

        float alpha = opticalDepth * 0.86 * uOpacity;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(acesToneMap(col), alpha);
      }
    `})}function Pa(z){const{isHomeUniverse:e=!1,opacity:a=.88}=z;return new Pe({transparent:!0,depthWrite:!1,side:De,blending:lt,uniforms:{uIsHomeUniverse:{value:e?1:0},uOpacity:{value:a},uTime:{value:0}},vertexShader:`
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;

      void main() {
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewDir = normalize(-mvPos.xyz);
        vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,fragmentShader:`
      ${Fe}
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;
      uniform float uIsHomeUniverse;
      uniform float uOpacity;
      uniform float uTime;

      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(vViewDir);
        float NdotV = abs(dot(N, V));
        float fresnel = pow(1.0 - NdotV, 2.4);

        // Thin-film interference thickness modulated by quantum vacuum ripples
        vec3 p = vWorldPos * 0.12 + vec3(uTime * 0.02, -uTime * 0.015, uTime * 0.01);
        float noise = fbm3(p * 2.2);
        float filmThickness = noise * 1.8 + fresnel * 1.2;

        // Chromatic interference color cycle
        vec3 iridescentCol;
        iridescentCol.r = 0.5 + 0.5 * cos(filmThickness * 6.28318 + 0.0);
        iridescentCol.g = 0.5 + 0.5 * cos(filmThickness * 6.28318 + 2.094);
        iridescentCol.b = 0.5 + 0.5 * cos(filmThickness * 6.28318 + 4.188);

        // Core deep-vacuum interior
        vec3 deepVoid = vec3(0.04, 0.015, 0.08);
        vec3 baseCol = mix(deepVoid, iridescentCol, fresnel * 0.85 + noise * 0.25);

        // Quantum vacuum shimmer glints
        float glint = pow(noise3D(vWorldPos * 1.8 + vec3(uTime * 0.08)), 6.0) * 2.2;
        baseCol += vec3(0.7, 0.85, 1.0) * glint;

        // Home universe entrance corona
        if (uIsHomeUniverse > 0.5) {
          float pulse = 0.85 + 0.15 * sin(uTime * 2.5);
          vec3 coronaCol = vec3(1.0, 0.82, 0.45);
          float rimGlow = pow(1.0 - NdotV, 1.6) * 1.6 * pulse;
          baseCol = mix(baseCol, coronaCol, rimGlow * 0.65) + coronaCol * (rimGlow * 0.5);
        }

        float alpha = clamp((fresnel * 0.82 + noise * 0.18 + (uIsHomeUniverse > 0.5 ? 0.25 : 0.08)), 0.0, 0.95) * uOpacity;
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(acesToneMap(baseCol), alpha);
      }
    `})}function wo(z){const{opacity:e=.82}=z||{};return new Pe({transparent:!0,depthWrite:!1,side:De,blending:lt,uniforms:{uOpacity:{value:e},uTime:{value:0}},vertexShader:`
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${Fe}
      varying vec2 vUv;
      varying vec3 vWorldPos;
      uniform float uOpacity;
      uniform float uTime;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;

        // Metric expansion grid lines (guarded against zero fwidth on grazing angles/software GL)
        vec2 gridFw = max(fwidth(p * 14.0), vec2(0.0001));
        vec2 grid = abs(fract(p * 14.0 - 0.5) - 0.5) / gridFw;
        float line = 1.0 - min(min(grid.x, grid.y), 1.0);

        // Relic Baryon Acoustic Oscillation (BAO) spherical acoustic sound wave ripples
        float baoSpeed = uTime * 0.05;
        float baoWave = sin((r * 22.0 - baoSpeed * 6.28318)) * 0.5 + 0.5;
        float baoShell = pow(baoWave, 3.5) * smoothstep(0.1, 0.8, r);

        // Expanding Hubble horizon glow ring at outer rim
        float horizonRing = smoothstep(0.85, 0.98, r) * (1.0 - smoothstep(0.98, 1.0, r));

        // Central gravitational curvature well
        float centralWell = exp(-r * 4.2) * 2.5;

        vec3 gridCol    = vec3(0.25, 0.50, 0.95);
        vec3 baoCol     = vec3(0.40, 0.85, 1.0);
        vec3 horizonCol = vec3(0.70, 0.40, 1.0);
        vec3 centerCol  = vec3(1.0, 0.90, 0.65);

        vec3 col = gridCol * (line * 0.65)
                 + baoCol * (baoShell * 0.85)
                 + horizonCol * (horizonRing * 2.0)
                 + centerCol * (centralWell * 0.7);

        float alpha = clamp(line * 0.55 + baoShell * 0.45 + horizonRing * 0.85 + centralWell * 0.5, 0.0, 0.95) * uOpacity;
        alpha *= (1.0 - smoothstep(0.92, 1.0, r));
        if (alpha < 0.004) discard;

        gl_FragColor = vec4(acesToneMap(col), alpha);
      }
    `})}const Ca=12,Qt=16,Aa=7.1,Jt=9,Ga=9.65,Ba=.04365,La=5,Oa=.032,I=new le,S=new ue,rt=new ue,ee=new E,et=new E,pe=new E,Ve=new E,oe=new E,mt=new E(0,1,0),xe=new E(.82,.28,.5).normalize(),ea=Ra*(Math.PI/180),Pt=Ta*(Math.PI/180),Ie=new E(Math.cos(ea)*Math.sin(Pt),Math.sin(ea),Math.cos(ea)*Math.cos(Pt)).normalize(),ta=oo*(Math.PI/180),Ct=io*(Math.PI/180),ft=new E(Math.cos(ta)*Math.sin(Ct),Math.sin(ta),Math.cos(ta)*Math.cos(Ct)).normalize(),ia=new E(Math.cos(Pt),0,-Math.sin(Pt)).normalize(),_a=new E().crossVectors(ia,Ie).normalize(),Na=new E(Math.cos(Ct),0,-Math.sin(Ct)).normalize(),xo=new E().crossVectors(Na,ft).normalize();function Wa(z,e,a){const i=new vo().set(z.x,z.y,z.z,0,e.x,e.y,e.z,0,a.x,a.y,a.z,0,0,0,0,1);return new za().setFromRotationMatrix(i)}const So=new za,Po=Wa(ia,Ie,_a);Wa(Na,ft,xo);const aa={focusBlend:0,navActiveWeight:0};function m(z){const e=Math.sin(z*12.9898+78.233)*43758.5453;return e-Math.floor(e)}function te(z,e,a){const i=Y.clamp((a-z)/(e-z),0,1);return i*i*(3-2*i)}function Oo(z){if(z>=28)return 0;if(z<=23.4)return 13.8;const e=Y.clamp((28-z)/(28-23.4),0,1);return+(13.8*Math.pow(e,1.35)).toFixed(2)}class Ro{constructor(e=!1){b(this,"rootGroup",new re);b(this,"forestGroveGroup",new re);b(this,"celestialBackdropGroup",new re);b(this,"isSoftwareGl");b(this,"layers",[]);b(this,"woodlandCapys",[]);b(this,"markerAnchors",[]);b(this,"projectedMarkerPool",[]);b(this,"activeProjectedMarkers",[]);b(this,"projectedSolarPlanetPool",[]);b(this,"activeSolarPlanets",[]);b(this,"projectedSolarOrbitPool",[]);b(this,"activeSolarOrbitLabels",[]);b(this,"solarMapProjectionResult",{planets:this.activeSolarPlanets,orbits:this.activeSolarOrbitLabels});b(this,"solarPlanetHitMeshes",[]);b(this,"solarMapBlend01",0);b(this,"celestialBackdropMats",[]);b(this,"glowWarmTex",null);b(this,"glowCoolTex",null);b(this,"nextWarmLayerIdx",0);b(this,"elapsed",0);b(this,"lastGammaApplied",-1);b(this,"photonElectricPositions",null);b(this,"photonMagneticPositions",null);b(this,"photonElectricLine",null);b(this,"photonMagneticLine",null);b(this,"photonVectorGroup",null);b(this,"solarPlanets",[]);b(this,"solarPlanetsByOrbitalId",new Map);b(this,"solarPlanetsByCapytorioId",new Map);b(this,"solarPlanetMatsByCapytorioId",new Map);b(this,"focusedOrbitalPlanetId","earth");b(this,"interplanetaryFromPlanetId","earth");b(this,"interplanetaryToPlanetId","earth");b(this,"interplanetarySolarFocusT",1);b(this,"interplanetarySolarFocusActive",!1);b(this,"solarFocusContainer",null);b(this,"solarEclipticGroup",null);b(this,"capyEarthPlanet",null);b(this,"solarSunMesh",null);b(this,"solarCoronaSprite",null);b(this,"sunStarBeacon",null);b(this,"solarBeltPoints",null);b(this,"solarBeltBaseAu",null);b(this,"solarOortPoints",null);b(this,"orbitTimeScaleId","1_orbit_min");b(this,"spacePlatformInstanced",null);b(this,"spacePlatformDummyScratch",new le);b(this,"multiverseHomeBubbleMesh",null);b(this,"multiverseHomeBubbleMat",null);b(this,"atomicOrbitalsWaveHalo",null);b(this,"singleElectronHalo",null);b(this,"singlePhotonCore",null);b(this,"spiralGalaxyTiltGroup",null);b(this,"spiralGalaxySpinGroup",null);b(this,"spiralGalaxyDiscMesh",null);b(this,"spiralGalaxyBulgeHalo",null);b(this,"spiralGalaxyArmRibbons",[]);b(this,"lastGalaxyFocusBlend",0);b(this,"planetarySystemGroup",null);b(this,"planetaryMoonMesh",null);b(this,"planetaryMoonPivot",null);b(this,"planetaryMinimoonPivot",null);b(this,"planetaryRingMesh",null);b(this,"planetSurfaceAlignGroup",null);b(this,"planetGlobeContainer",null);b(this,"planetSurfaceAnchorGroup",null);b(this,"planetGlobeMesh",null);b(this,"planetGlobeMat",null);b(this,"planetCloudMesh",null);b(this,"planetCloudSphereMat",null);b(this,"planetRayleighMesh",null);b(this,"planetRayleighMat",null);b(this,"planetOrbitalGlint",null);b(this,"planetCapytorioPoint",null);b(this,"planetCapytorioBeacon",null);b(this,"planetForestPoint",null);b(this,"planetForestBeacon",null);b(this,"planetLod1Mesh",null);b(this,"planetLod2Mesh",null);b(this,"planetLod3Mesh",null);b(this,"planetLodMats",[]);b(this,"planetCloudPatchMeshes",[]);b(this,"planetCloudPatchMats",[]);b(this,"lastPlanetSurfaceFocusBlend",0);b(this,"backdropScaleApplied",1);b(this,"capytorioPlanetBundles",new Map);b(this,"nauvisPlanetTex",null);b(this,"nauvisRegionalTex",null);b(this,"nauvisRegionalSpanTiles",0);b(this,"nauvisContinentalTex",null);b(this,"nauvisContinentalSpanTiles",0);b(this,"nauvisDetailTexRef",null);b(this,"nauvisDetailCenterX",0);b(this,"nauvisDetailCenterZ",0);b(this,"nauvisDetailSpanTiles",0);b(this,"nauvisAnchorTileOffsetX",0);b(this,"nauvisAnchorTileOffsetZ",0);b(this,"nauvisPlanetAvgColorHex",null);b(this,"hasNauvisPlanetMap",!1);b(this,"disposed",!1);b(this,"atomicNuclearClusterGroup",null);b(this,"nucleonMeshes",[]);b(this,"quarkMeshes",[]);b(this,"electronMarkers",[]);b(this,"planckFoamGridGeo",null);b(this,"planckFoamBaseZ",null);b(this,"layersBuilt",!1);b(this,"groveBuilt",!1);b(this,"bigBangSpeedScale",1);b(this,"fineStructureInverse",137.036);b(this,"fineStructureRatio",1);b(this,"atomicCloudPoints",null);b(this,"singleElectronTorus",null);b(this,"solarSunMat",null);b(this,"capyEarthRingMesh",null);b(this,"capyEarthBodyMat",null);b(this,"atmosphereRayleighMat",null);b(this,"atmosphereCloudMats",[]);b(this,"ecosystemMeadowMat",null);b(this,"ecosystemRiverMat",null);b(this,"cellNucleusMesh",null);b(this,"cellNucleusMat",null);b(this,"chromatinBridgeGroup",null);b(this,"chromatinBridgeMats",[]);b(this,"galaxyMorphology","spiral");b(this,"spiralGalaxyDiscMat",null);b(this,"forestDiorama",null);b(this,"activeForestSpecimenId",fa());b(this,"celestialStarPoints",null);b(this,"celestialStarMat",null);b(this,"quantumFieldPoints",null);b(this,"quantumFieldMat",null);b(this,"pendingProceduralBiome",null);b(this,"woodlandElapsed",0);this.isSoftwareGl=e,this.rootGroup.name="SeamlessUniverseSimulatorRoot",this.rootGroup.visible=!1,this.rootGroup.matrixWorldAutoUpdate=!1,this.rootGroup.userData.ignoreCameraFade=!0,ht(this.rootGroup),this.celestialBackdropGroup.name="DeepSkyCelestialBackdrop",this.celestialBackdropGroup.visible=!1,this.celestialBackdropGroup.matrixWorldAutoUpdate=!1,this.celestialBackdropGroup.userData.ignoreCameraFade=!0,ht(this.celestialBackdropGroup),this.forestGroveGroup.name="WoodlandCapybaraForestGrove",this.forestGroveGroup.visible=!1,this.forestGroveGroup.matrixWorldAutoUpdate=!1,this.forestGroveGroup.userData.ignoreCameraFade=!0,ht(this.forestGroveGroup);for(let a=0;a<Ca;a++)this.projectedMarkerPool.push({id:"",label:"",sublabel:"",screenX:0,screenY:0,colorCss:"#38bdf8",targetLogMeters:0,isSubPixel:!1});for(let a=0;a<Qt;a++)this.projectedSolarPlanetPool.push({id:"",label:"",sublabel:"",screenX:0,screenY:0,colorCss:"#38bdf8",targetLogMeters:0,isSubPixel:!1}),this.projectedSolarOrbitPool.push({id:"",label:"",auLabel:"",screenX:0,screenY:0,colorCss:"#94a3b8",isCapytorioPlanet:!1})}getActiveForestSpecimenSpec(){return Ya(this.activeForestSpecimenId)}rerollForestSpecimen(e){return this.activeForestSpecimenId=e??fa(Math.random,this.activeForestSpecimenId),this.forestDiorama&&this.forestDiorama.setActiveSpecimen(this.activeForestSpecimenId),this.getActiveForestSpecimenSpec()}setGalaxyMorphology(e){var a;if(this.galaxyMorphology=e,this.spiralGalaxyDiscMat&&((a=this.spiralGalaxyDiscMat.uniforms)!=null&&a.uMorphology)){const i=e==="barred_spiral"?1:e==="elliptical"?2:e==="irregular"?3:0;this.spiralGalaxyDiscMat.uniforms.uMorphology.value=i}}getGalaxyMorphology(){return this.galaxyMorphology}getSpiralArmNavigationState(e){const a=this.lastGalaxyFocusBlend,i=Math.cos(Xe)*dt,o=-Math.sin(Xe)*dt,r=this.spiralGalaxySpinGroup?this.spiralGalaxySpinGroup.rotation.y:0,n=Math.cos(r),c=Math.sin(r);return e.set(i*n+o*c,0,-i*c+o*n),this.spiralGalaxyTiltGroup&&e.applyQuaternion(this.spiralGalaxyTiltGroup.quaternion),e.lengthSq()>1e-6?e.normalize():e.set(.35,.25,-.9).normalize(),aa.focusBlend=a,aa.navActiveWeight=Math.sin(Math.PI*Y.clamp(a,0,1)),aa}getSharedSunDir(){return xe}ensureWoodlandGroveBuilt(){this.groveBuilt||(this.groveBuilt=!0,this.buildWoodlandCapybaraGrove())}ensureLayersBuilt(){this.layersBuilt||(this.layersBuilt=!0,this.buildCelestialStarBackdrop(),this.buildAllScaleLayers())}warmNextPendingLayer(){for(this.layersBuilt||this.ensureLayersBuilt();this.nextWarmLayerIdx<this.layers.length;){const e=this.layers[this.nextWarmLayerIdx++];if(!e.populated)return this.populateScaleLayer(e),this.nextWarmLayerIdx<this.layers.length}return!1}createSoftRadialTexture(e,a,i="rgba(0,0,0,0)"){const o=this.isSoftwareGl?64:128,r=document.createElement("canvas");r.width=o,r.height=o;const n=r.getContext("2d");if(n){const p=o*.5,h=n.createRadialGradient(p,p,0,p,p,p);h.addColorStop(0,e),h.addColorStop(.28,a),h.addColorStop(1,i),n.fillStyle=h,n.fillRect(0,0,o,o)}const c=new no(r);return c.colorSpace=ro,c}createSinglePointGlint(e,a=9,i=.35){const o=new ie,r=new Float32Array([0,0,0]);S.setHex(e);const n=new Float32Array([S.r,S.g,S.b]),c=new Float32Array([1]),p=new Float32Array([.92]);o.setAttribute("position",new L(r,3)),o.setAttribute("color",new L(n,3)),o.setAttribute("aScale",new L(c,1)),o.setAttribute("aLuminosity",new L(p,1));const h=Te({baseSize:a,minPixelSize:2.6,maxPixelSize:22,diffractionStrength:i,opacity:.95}),s=new be(o,h);return s.frustumCulled=!1,s}createOrbitHairline(e,a,i,o=96){const r=o+1,n=new Float32Array(r*3),c=new Float32Array(r*3),p=Math.sqrt(Math.max(.1,1-a*a));for(let t=0;t<=o;t++){const u=t/o*Math.PI*2,l=Math.cos(u)-a,d=Math.sin(u)*p;n[t*3]=l,n[t*3+1]=0,n[t*3+2]=d,c[t*3]=l*e,c[t*3+1]=0,c[t*3+2]=d*e}const h=new ie;h.setAttribute("position",new L(c,3));const s=new Ut(h,new Et({color:i,transparent:!0,opacity:.34,depthWrite:!1}));return s.visible=!1,{line:s,unitCoords:n}}registerMarkerAnchor(e){this.markerAnchors.push(e)}buildCelestialStarBackdrop(){const e=this.isSoftwareGl?900:2800,a=new Float32Array(e*3),i=new Float32Array(e*3),o=new Float32Array(e),r=new Float32Array(e);for(let v=0;v<e;v++){const y=v%20<11,P=m(v*7+1)*Math.PI*2;let x;if(y){const ae=(m(v*7+2)+m(v*7+3)-1)*.24;x=Y.clamp(ae,-.99,.99)}else x=2*m(v*7+2)-1;const M=Math.sqrt(Math.max(0,1-x*x)),B=880+m(v*7+4)*80,O=B*M*Math.cos(P),R=B*x,_=B*M*Math.sin(P),N=1.08;a[v*3]=O,a[v*3+1]=R*Math.cos(N)-_*Math.sin(N),a[v*3+2]=R*Math.sin(N)+_*Math.cos(N);const C=m(v*7+5),A=C<.58?3100+C*3600:C<.88?5400+(C-.58)*12e3:11e3+(C-.88)*14e4;Re(A,S),i[v*3]=S.r,i[v*3+1]=S.g,i[v*3+2]=S.b;const Z=Math.pow(m(v*7+6),3.2);o[v]=.55+Z*2.6,r[v]=.25+Z*.75}const n=new ie;n.setAttribute("position",new L(a,3)),n.setAttribute("color",new L(i,3)),n.setAttribute("aScale",new L(o,1)),n.setAttribute("aLuminosity",new L(r,1));const c=Te({baseSize:66,minPixelSize:1.9,maxPixelSize:18,diffractionStrength:.62,opacity:1}),p=new be(n,c);p.frustumCulled=!1,p.renderOrder=-40,this.celestialStarPoints=p,this.celestialStarMat=c,this.celestialBackdropGroup.add(p);const h=this.isSoftwareGl?90:180,s=new Float32Array(h*3),t=new Float32Array(h*3),u=new Float32Array(h),l=new Float32Array(h);for(let v=0;v<h;v++){const y=460+m(v*5+1)*380,P=Math.acos(2*m(v*5+2)-1),x=m(v*5+3)*Math.PI*2;s[v*3]=y*Math.sin(P)*Math.cos(x),s[v*3+1]=y*Math.cos(P),s[v*3+2]=y*Math.sin(P)*Math.sin(x);const M=m(v*5+4);S.setHSL(M<.45?.54:M<.8?.76:.13,.85,.65),t[v*3]=S.r,t[v*3+1]=S.g,t[v*3+2]=S.b,u[v]=.65+m(v*5+5)*1.45,l[v]=.25+m(v*7+1)*.45}const d=new ie;d.setAttribute("position",new L(s,3)),d.setAttribute("color",new L(t,3)),d.setAttribute("aScale",new L(u,1)),d.setAttribute("aLuminosity",new L(l,1));const w=Te({baseSize:48,minPixelSize:1.5,maxPixelSize:12,diffractionStrength:0,opacity:.45}),f=new be(d,w);f.frustumCulled=!1,f.renderOrder=-40,f.visible=!1,this.quantumFieldPoints=f,this.quantumFieldMat=w,this.celestialBackdropGroup.add(f),this.celestialBackdropMats=this.collectLayerMaterials(this.celestialBackdropGroup)}buildAllScaleLayers(){this.glowWarmTex=this.createSoftRadialTexture("rgba(255,252,235,1)","rgba(251,191,36,0.42)"),this.glowWarmTex.userData.sharedAsset=!0,this.glowCoolTex=this.createSoftRadialTexture("rgba(235,248,255,1)","rgba(56,189,248,0.38)"),this.glowCoolTex.userData.sharedAsset=!0;for(let e=0;e<Mt.length;e++){const a=Mt[e],i=new re;i.name=`ScaleLayer_${a.id}`,i.visible=!1,i.matrixWorldAutoUpdate=!1,i.userData.ignoreCameraFade=!0,ht(i),this.rootGroup.add(i),this.layers.push({index:e,spec:a,group:i,materials:[],populated:!1})}}populateScaleLayer(e){if(e.populated)return;e.populated=!0,this.glowWarmTex||(this.glowWarmTex=this.createSoftRadialTexture("rgba(255,252,235,1)","rgba(251,191,36,0.42)"),this.glowWarmTex.userData.sharedAsset=!0),this.glowCoolTex||(this.glowCoolTex=this.createSoftRadialTexture("rgba(235,248,255,1)","rgba(56,189,248,0.38)"),this.glowCoolTex.userData.sharedAsset=!0);const a=this.glowWarmTex,i=this.glowCoolTex,{spec:o,group:r}=e;let n;switch(o.id){case"multiverse":n=this.populateMultiverseLayer(r,a);break;case"big_bang":n=this.populateBigBangLayer(r,a);break;case"universe":n=this.populateUniverseManifoldLayer(r);break;case"observable":n=this.populateObservableUniverseLayer(r);break;case"cosmic_web":n=this.populateCosmicWebLayer(r);break;case"filament":n=this.populateFilamentLayer(r);break;case"supercluster":n=this.populateSuperclusterLayer(r,a);break;case"cluster":n=this.populateClusterLayer(r,i);break;case"galaxy":n=this.populateGalaxyLayer(r,a);break;case"spiral_arms":n=this.populateSpiralArmsLayer(r,i);break;case"nebulas":n=this.populateNebulaLayer(r,i);break;case"stellar_systems":n=this.populateSolarSystemLayer(r,a);break;case"planetary_system":n=this.populatePlanetarySystemLayer(r);break;case"planet":n=this.populatePlanetGlobeLayer(r);break;case"atmosphere":n=this.populateAtmosphereLayer(r);break;case"land_masses":n=this.populateLandMassesLayer(r);break;case"ecosystems":n=this.populateEcosystemsLayer(r);break;case"capybara_forest":n=this.populateForestCanopyMotesLayer(r,a);break;case"leaf_fur_micro":n=this.populateLeafAndFurMicroLayer(e,r,a);break;case"biological_cells":n=this.populateBiologicalCellsLayer(r);break;case"dna_molecules":n=this.populateDnaHelixLayer(r,i);break;case"atomic_orbitals":n=this.populateAtomicOrbitalsLayer(r,i);break;case"atomic_nucleus":n=this.populateAtomicNucleusLayer(r,a);break;case"quarks_gluons":n=this.populateQuarksGluonsLayer(r,a);break;case"single_electron":n=this.populateSingleElectronLayer(r,i);break;case"single_photon":n=this.populateSinglePhotonLayer(r,a);break;case"planck_quantum_foam":n=this.populatePlanckQuantumFoamLayer(r,i);break}e.materials=this.collectLayerMaterials(r),e.tickFn=n,this.pendingProceduralBiome&&this.applyProceduralConfig(this.pendingProceduralBiome),o.id==="galaxy"&&this.galaxyMorphology!=="spiral"&&this.setGalaxyMorphology(this.galaxyMorphology),o.id==="leaf_fur_micro"&&this.forestDiorama&&this.forestDiorama.setActiveSpecimen(this.activeForestSpecimenId)}collectLayerMaterials(e){const a=[],i=new Set;return e.traverse(o=>{var c,p,h;o.userData.ignoreCameraFade=!0;const r=o;if(!r.material)return;const n=Array.isArray(r.material)?r.material:[r.material];for(let s=0;s<n.length;s++){const t=n[s];if(!t||i.has(t))continue;i.add(t),t.transparent=!0;const u=t,l=(c=u.uniforms)==null?void 0:c.uOpacity,d=(p=u.uniforms)==null?void 0:p.uTime,w=(h=u.uniforms)==null?void 0:h.uHubbleMix,f=l?Number(l.value):t.opacity!==void 0?t.opacity:1;a.push({mat:t,baseOpacity:f,defaultDepthWrite:t.depthWrite,shaderOpacityUniform:l,shaderTimeUniform:d,shaderHubbleUniform:w})}}),a}populateMultiverseLayer(e,a){const i=new ye(9.8,this.isSoftwareGl?32:56,this.isSoftwareGl?24:40),o=Pa({isHomeUniverse:!0,opacity:.94}),r=new U(i,o);this.multiverseHomeBubbleMesh=r,this.multiverseHomeBubbleMat=o,e.add(r);const n=new Le(new Oe({map:a,color:12616956,blending:ce,depthWrite:!1,opacity:.78}));n.scale.setScalar(24),e.add(n);const c=this.isSoftwareGl?8:16,p=Pa({isHomeUniverse:!1,opacity:.72});for(let f=0;f<c;f++){const v=2.4+m(f*7+1)*4.6,y=18+m(f*7+2)*22,P=Math.acos(2*m(f*7+3)-1),x=m(f*7+4)*Math.PI*2,M=y*Math.sin(P)*Math.cos(x),B=y*Math.cos(P)*.72,O=y*Math.sin(P)*Math.sin(x),R=new U(new ye(v,this.isSoftwareGl?18:28,16),p);R.position.set(M,B,O),e.add(R)}const h=this.isSoftwareGl?400:1200,s=new Float32Array(h*3),t=new Float32Array(h*3),u=new Float32Array(h),l=new Float32Array(h);for(let f=0;f<h;f++){const v=12+Math.pow(m(f*5+1),1.2)*36,y=Math.acos(2*m(f*5+2)-1),P=m(f*5+3)*Math.PI*2;s[f*3]=v*Math.sin(y)*Math.cos(P),s[f*3+1]=v*Math.cos(y)*.65,s[f*3+2]=v*Math.sin(y)*Math.sin(P);const x=m(f*5+4);S.setHSL(.72+x*.35,.85,.65),t[f*3]=S.r,t[f*3+1]=S.g,t[f*3+2]=S.b,u[f]=.6+m(f*5+5)*1.5,l[f]=.4+m(f*7+1)*.6}const d=new ie;d.setAttribute("position",new L(s,3)),d.setAttribute("color",new L(t,3)),d.setAttribute("aScale",new L(u,1)),d.setAttribute("aLuminosity",new L(l,1)),e.add(new be(d,Te({baseSize:11,diffractionStrength:.45,opacity:.82})));const w=new le;return e.add(w),this.registerMarkerAnchor({id:"marker_home_pocket_universe",label:"Home Universe Bubble",sublabel:"Nucleating Inflationary Singularity · 10^+28 m",node:w,layerBandId:"multiverse",minLog:28.5,maxLog:30.5,targetLogMeters:28,colorCss:"#a855f7",physicalRadiusWorldAtOneToOne:9.8}),(f,v)=>{e.rotation.y+=f*.02;const y=23.5+Math.sin(v*1.4)*1.2;n.scale.setScalar(y)}}populateBigBangLayer(e,a){for(let t=0;t<2;t++){const u=new U(new _e(28,28),St({seedOffset:11.4+t*5.3,hubblePaletteMix:.75,opacity:.68,isInnerCore:t===0}));u.rotation.set(t*.72,t*(Math.PI*.45),t*.35),e.add(u)}const i=new Le(new Oe({map:a,color:16775149,blending:ce,depthWrite:!1,opacity:.85}));i.scale.setScalar(18),e.add(i);const o=this.isSoftwareGl?800:2600,r=new Float32Array(o*3),n=new Float32Array(o*3),c=new Float32Array(o),p=new Float32Array(o);for(let t=0;t<o;t++){const u=Math.pow(m(t*5+1),1.6)*20.5,l=Math.acos(2*m(t*5+2)-1),d=m(t*5+3)*Math.PI*2;r[t*3]=u*Math.sin(l)*Math.cos(d),r[t*3+1]=u*Math.cos(l),r[t*3+2]=u*Math.sin(l)*Math.sin(d);const w=Y.lerp(28e3,3200,Math.min(1,u/19));Re(w,S),n[t*3]=S.r,n[t*3+1]=S.g,n[t*3+2]=S.b,c[t]=.6+m(t*5+4)*1.8,p[t]=.45+(1-u/21)*.55}const h=new ie;h.setAttribute("position",new L(r,3)),h.setAttribute("color",new L(n,3)),h.setAttribute("aScale",new L(c,1)),h.setAttribute("aLuminosity",new L(p,1)),e.add(new be(h,Te({baseSize:14,diffractionStrength:.35,opacity:.9})));const s=new le;return e.add(s),this.registerMarkerAnchor({id:"marker_inflation_singularity",label:"Cosmic Inflation Envelope",sublabel:"Relativistic Quark-Gluon Plasma · 10^+27.2 m",node:s,layerBandId:"big_bang",minLog:27.2,maxLog:29.5,targetLogMeters:27.2,colorCss:"#fef08a",physicalRadiusWorldAtOneToOne:18}),(t,u)=>{e.rotation.y+=t*.06*this.bigBangSpeedScale;const l=17.2+Math.sin(u*1.8*this.bigBangSpeedScale)*1.1;i.scale.setScalar(l)}}populateUniverseManifoldLayer(e){const a=new U(new _e(52,52,this.isSoftwareGl?32:54,this.isSoftwareGl?32:54),wo({opacity:.88}));a.rotation.x=-Math.PI/2.35,e.add(a);const i=new U(new ye(22,this.isSoftwareGl?24:44,this.isSoftwareGl?18:32),wa(.22));e.add(i);const o=this.isSoftwareGl?500:1600,r=new Float32Array(o*3),n=new Float32Array(o*3),c=new Float32Array(o),p=new Float32Array(o);for(let t=0;t<o;t++){const u=Math.pow(m(t*7+1),.75)*20,l=Math.acos(2*m(t*7+2)-1),d=m(t*7+3)*Math.PI*2;r[t*3]=u*Math.sin(l)*Math.cos(d),r[t*3+1]=u*Math.cos(l)*.45,r[t*3+2]=u*Math.sin(l)*Math.sin(d),Re(Y.lerp(18e3,3800,u/20),S),n[t*3]=S.r,n[t*3+1]=S.g,n[t*3+2]=S.b,c[t]=.5+m(t*7+4)*1.6,p[t]=.4+m(t*7+5)*.6}const h=new ie;h.setAttribute("position",new L(r,3)),h.setAttribute("color",new L(n,3)),h.setAttribute("aScale",new L(c,1)),h.setAttribute("aLuminosity",new L(p,1)),e.add(new be(h,Te({baseSize:12,diffractionStrength:.28,opacity:.88})));const s=new le;return e.add(s),this.registerMarkerAnchor({id:"marker_observable_horizon",label:"Observable Horizon (CMB)",sublabel:"93.0 Gly Particle Horizon · 10^+26.94 m",node:s,layerBandId:"universe",minLog:26.8,maxLog:27.8,targetLogMeters:26.94,colorCss:"#60a5fa",physicalRadiusWorldAtOneToOne:.15}),t=>{e.rotation.y+=t*.024}}populateObservableUniverseLayer(e){const a=new U(new ye(21.5,this.isSoftwareGl?32:56,this.isSoftwareGl?24:40),wa(.84));e.add(a);const i=this.isSoftwareGl?700:2400,o=new Float32Array(i*3),r=new Float32Array(i*3),n=new Float32Array(i),c=new Float32Array(i);for(let s=0;s<i;s++){const t=19.8*Math.cbrt(m(s*7+1)),u=Math.acos(2*m(s*7+2)-1),l=m(s*7+3)*Math.PI*2;o[s*3]=t*Math.sin(u)*Math.cos(l),o[s*3+1]=t*Math.cos(u),o[s*3+2]=t*Math.sin(u)*Math.sin(l);const d=t/19.8;Re(Y.lerp(9500,2900,d),S),r[s*3]=S.r,r[s*3+1]=S.g,r[s*3+2]=S.b,n[s]=.7+m(s*7+4)*1.6,c[s]=m(s*7+5)}const p=new ie;p.setAttribute("position",new L(o,3)),p.setAttribute("color",new L(r,3)),p.setAttribute("aScale",new L(n,1)),p.setAttribute("aSeed",new L(c,1)),e.add(new be(p,xt(.92)));const h=new le;return e.add(h),this.registerMarkerAnchor({id:"marker_cosmic_web",label:"Cosmic Web Filaments",sublabel:"Dark Matter Halos & 100 Mly Boötes Voids · 10^+25.2 m",node:h,layerBandId:"observable",minLog:25,maxLog:27.2,targetLogMeters:25.2,colorCss:"#818cf8",physicalRadiusWorldAtOneToOne:.12}),s=>{e.rotation.y+=s*.035}}populateCosmicWebLayer(e){const a=[new E(0,0,0)],i=18;for(let l=1;l<i;l++){const d=Math.acos(2*m(l*13+1)-1),w=m(l*13+2)*Math.PI*2,f=8.5+m(l*13+3)*15;a.push(new E(f*Math.sin(d)*Math.cos(w),f*Math.cos(d)*.65,f*Math.sin(d)*Math.sin(w)))}const o=[],r=Xt(.42);for(let l=0;l<a.length;l++)for(let d=l+1;d<a.length;d++){const w=a[l],f=a[d],v=w.distanceTo(f);if(v<14.5||l===0&&v<18){const y=new E().addVectors(w,f).multiplyScalar(.5),P=l*31+d*17;y.x+=(m(P+1)-.5)*v*.32,y.y+=(m(P+2)-.5)*v*.32,y.z+=(m(P+3)-.5)*v*.32;const x=new lo(w,y,f);o.push(x);const M=this.isSoftwareGl?8:14;for(let B=0;B<2;B++){const O=new _e(1,1,1,M),R=O.attributes.position,_=l===0?.95:.65;for(let N=0;N<=M;N++){const C=N/M;x.getPoint(C,ee),x.getTangent(C,et),B===0?(pe.crossVectors(et,mt),pe.lengthSq()<.001&&pe.set(1,0,0),pe.normalize()):(pe.crossVectors(et,mt).normalize(),pe.crossVectors(pe,et).normalize());const A=_*(1.35-.55*Math.sin(C*Math.PI));R.setXYZ(N*2,ee.x-pe.x*A,ee.y-pe.y*A,ee.z-pe.z*A),R.setXYZ(N*2+1,ee.x+pe.x*A,ee.y+pe.y*A,ee.z+pe.z*A)}e.add(new U(O,r))}}}const n=this.isSoftwareGl?1200:3800,c=new Float32Array(n*3),p=new Float32Array(n*3),h=new Float32Array(n),s=new Float32Array(n);for(let l=0;l<n;l++){const d=o[l%Math.max(1,o.length)],w=m(l*5+1),f=w<.5?.5*Math.pow(w*2,1.5):1-.5*Math.pow((1-w)*2,1.5);d.getPoint(f,ee);const v=.32+1.1*Math.sin(f*Math.PI),y=(m(l*5+2)+m(l*5+3)-1)*v*1.8,P=(m(l*5+4)+m(l*7+1)-1)*v*1.8,x=(m(l*7+2)+m(l*7+3)-1)*v*1.8;c[l*3]=ee.x+y,c[l*3+1]=ee.y+P,c[l*3+2]=ee.z+x;const M=1-Math.sin(f*Math.PI);Re(Y.lerp(9200,4100,M*.85+m(l*3+4)*.15),S),p[l*3]=S.r,p[l*3+1]=S.g,p[l*3+2]=S.b,h[l]=.55+Math.pow(m(l*9+1),2.4)*2.2,s[l]=m(l*9+2)}const t=new ie;t.setAttribute("position",new L(c,3)),t.setAttribute("color",new L(p,3)),t.setAttribute("aScale",new L(h,1)),t.setAttribute("aSeed",new L(s,1)),e.add(new be(t,xt(.95)));const u=new le;return e.add(u),this.registerMarkerAnchor({id:"marker_major_filament",label:"Cosmic Filament Wall",sublabel:"105 Mly · Dark Matter Bridge to Superclusters · 10^+24.0 m",node:u,layerBandId:"cosmic_web",minLog:23.8,maxLog:25.5,targetLogMeters:24,colorCss:"#67e8f9",physicalRadiusWorldAtOneToOne:.14}),l=>{e.rotation.y-=l*.032}}populateFilamentLayer(e){const a=[new E(-18,-4.5,-8),new E(-8,-1.2,-2.5),new E(0,0,0),new E(9.5,2.1,4),new E(20,5.2,9.5)],i=new pt(a),o=Xt(.55),r=this.isSoftwareGl?14:28;for(let l=0;l<3;l++){const d=new _e(1,1,1,r),w=d.attributes.position,f=l*Math.PI/3;for(let v=0;v<=r;v++){const y=v/r;i.getPoint(y,ee),i.getTangent(y,et),pe.crossVectors(et,mt),pe.lengthSq()<.001&&pe.set(1,0,0),pe.normalize().applyAxisAngle(et,f);const P=2.4*(1.15-.45*Math.sin(y*Math.PI));w.setXYZ(v*2,ee.x-pe.x*P,ee.y-pe.y*P,ee.z-pe.z*P),w.setXYZ(v*2+1,ee.x+pe.x*P,ee.y+pe.y*P,ee.z+pe.z*P)}e.add(new U(d,o))}const n=this.isSoftwareGl?900:2600,c=new Float32Array(n*3),p=new Float32Array(n*3),h=new Float32Array(n),s=new Float32Array(n);for(let l=0;l<n;l++){const d=m(l*7+1);i.getPoint(d,ee);const w=Math.pow(m(l*7+2),1.6)*3.4,f=m(l*7+3)*Math.PI*2;c[l*3]=ee.x+w*Math.cos(f),c[l*3+1]=ee.y+w*Math.sin(f)*.75,c[l*3+2]=ee.z+(m(l*7+4)-.5)*1.5,Re(Y.lerp(8800,4200,m(l*7+5)),S),p[l*3]=S.r,p[l*3+1]=S.g,p[l*3+2]=S.b,h[l]=.6+m(l*7+6)*1.8,s[l]=m(l*7+7)}const t=new ie;t.setAttribute("position",new L(c,3)),t.setAttribute("color",new L(p,3)),t.setAttribute("aScale",new L(h,1)),t.setAttribute("aSeed",new L(s,1)),e.add(new be(t,xt(.94)));const u=new le;return e.add(u),this.registerMarkerAnchor({id:"marker_laniakea_supercluster",label:"Laniakea Supercluster",sublabel:"Gravitational Basin · 100,000 Galaxies Flow to Great Attractor · 10^+23.0 m",node:u,layerBandId:"filament",minLog:22.8,maxLog:24.3,targetLogMeters:23,colorCss:"#fbbf24",physicalRadiusWorldAtOneToOne:.16}),l=>{e.rotation.y+=l*.034}}populateSuperclusterLayer(e,a){const i=this.isSoftwareGl?48:110,o=this.isSoftwareGl?24:46,r=i*o,n=new Float32Array(r*3),c=new Float32Array(r*3),p=new Float32Array(r),h=new Float32Array(r);let s=0;for(let d=0;d<i;d++){const w=Math.acos(2*m(d*11+1)-1),f=m(d*11+2)*Math.PI*2,v=14+m(d*11+3)*9,y=(m(d*11+4)-.5)*1.9,P=(m(d*11+5)-.5)*2.4;for(let x=0;x<o;x++){const M=x/(o-1),B=v*Math.pow(1-M*.96,.85),O=f+y*M,R=(.18+(1-M)*.45)*(m(s*3+1)-.5);n[s*3]=B*Math.sin(w)*Math.cos(O)+R,n[s*3+1]=B*Math.cos(w)*.52+Math.sin(M*4.2+P)*1.1+R,n[s*3+2]=B*Math.sin(w)*Math.sin(O)+R,Re(Y.lerp(8200,4100,Math.pow(M,.7)),S),c[s*3]=S.r,c[s*3+1]=S.g,c[s*3+2]=S.b,p[s]=.45+Math.pow(M,1.5)*1.65,h[s]=.35+M*.65,s++}}const t=new ie;t.setAttribute("position",new L(n,3)),t.setAttribute("color",new L(c,3)),t.setAttribute("aScale",new L(p,1)),t.setAttribute("aLuminosity",new L(h,1)),e.add(new be(t,Te({baseSize:12.5,diffractionStrength:.22,opacity:.94})));const u=new Le(new Oe({map:a,color:16639626,opacity:.55,blending:ce,depthWrite:!1}));u.scale.setScalar(9.5),e.add(u);const l=new le;return l.position.set(4.2,.8,2.6),e.add(l),this.registerMarkerAnchor({id:"marker_virgo_cluster",label:"Virgo Galaxy Cluster",sublabel:"2,000 Bound Galaxies in Hot X-Ray Plasma · 10^+22.2 m",node:l,layerBandId:"supercluster",minLog:21.8,maxLog:23.4,targetLogMeters:22.2,colorCss:"#f472b6",physicalRadiusWorldAtOneToOne:.25}),d=>{e.rotation.y+=d*.04}}populateClusterLayer(e,a){const i=new U(new _e(36,36),St({seedOffset:7.8,hubblePaletteMix:.35,opacity:.48,isInnerCore:!0}));i.rotation.x=-Math.PI/2.2,e.add(i);const o=this.isSoftwareGl?700:2200,r=new Float32Array(o*3),n=new Float32Array(o*3),c=new Float32Array(o),p=new Float32Array(o);for(let t=0;t<o;t++){const u=m(t*9+1),l=16.5*(u/Math.sqrt(1+u*14*(u*14))*14),d=Math.acos(2*m(t*9+2)-1),w=m(t*9+3)*Math.PI*2;r[t*3]=l*Math.sin(d)*Math.cos(w),r[t*3+1]=l*Math.cos(d)*.58,r[t*3+2]=l*Math.sin(d)*Math.sin(w);const f=Y.clamp(1-l/12,0,1);Re(Y.lerp(8600,3900,f*.8+m(t*9+4)*.2),S),n[t*3]=S.r,n[t*3+1]=S.g,n[t*3+2]=S.b,c[t]=.65+f*1.5+m(t*9+5)*1.2,p[t]=.4+f*.6}const h=new ie;h.setAttribute("position",new L(r,3)),h.setAttribute("color",new L(n,3)),h.setAttribute("aScale",new L(c,1)),h.setAttribute("aLuminosity",new L(p,1)),e.add(new be(h,xt(.95)));const s=new le;return s.position.set(-2.8,-.6,3.4),e.add(s),this.registerMarkerAnchor({id:"marker_milky_way_disc",label:"Milky Way Galaxy Disc",sublabel:"105,700 ly Stellar Disc & Central Sgr A* Core · 10^+21.0 m",node:s,layerBandId:"cluster",minLog:20.8,maxLog:22.6,targetLogMeters:21,colorCss:"#60a5fa",physicalRadiusWorldAtOneToOne:.12}),t=>{e.rotation.y-=t*.045}}populateGalaxyLayer(e,a){const i=new re;i.rotation.x=.58,i.rotation.z=-.22,e.add(i),this.spiralGalaxyTiltGroup=i;const o=new re;i.add(o),this.spiralGalaxySpinGroup=o,this.spiralGalaxyDiscMat=yo({arms:2,opacity:.95,morphology:this.galaxyMorphology});const r=new U(new _e(42,42),this.spiralGalaxyDiscMat);r.rotation.x=-Math.PI/2,o.add(r),this.spiralGalaxyDiscMesh=r;const n=new le;n.position.set(0,0,0),o.add(n);const c=this.createSinglePointGlint(16772565,18,.95);o.add(c),this.registerMarkerAnchor({id:"marker_smbh_sagittarius_a",label:"Sagittarius A* SMBH",sublabel:"4.15M Solar Masses · Galactic Core · 10^+21.0 m",node:n,layerBandId:"galaxy",minLog:19.6,maxLog:22.2,targetLogMeters:21,colorCss:"#fde68a",physicalRadiusWorldAtOneToOne:.002});const p=Math.cos(Xe)*dt,h=-Math.sin(Xe)*dt,s=this.isSoftwareGl?1400:4400,t=new Float32Array(s*3),u=new Float32Array(s*3),l=new Float32Array(s),d=new Float32Array(s);for(let g=0;g<s;g++){const G=g%16===0,W=!G&&g%11===0;if(G){const T=3+Math.pow(m(g*7+1),1.4)*18.5,D=Math.acos(2*m(g*7+2)-1),k=m(g*7+3)*Math.PI*2;t[g*3]=T*Math.sin(D)*Math.cos(k),t[g*3+1]=T*Math.cos(D)*.65,t[g*3+2]=T*Math.sin(D)*Math.sin(k),Re(4300,S),l[g]=.85,d[g]=.6}else if(W){const T=m(g*7+1)-.5,D=dt+T*4.4,k=Xe+T*.62+(m(g*7+2)-.5)*.16,q=(m(g*7+4)-.5)*.45;t[g*3]=Math.cos(k)*D,t[g*3+1]=q,t[g*3+2]=-Math.sin(k)*D,Re(11500+m(g*3+1)*14500,S),l[g]=.65+m(g*3+2)*1.05,d[g]=.6+m(g*3+3)*.35}else{const T=Math.max(.02,Math.pow(m(g*7+1),.78)),D=T*19.5,q=g%2*Math.PI+2.4*Math.log(Math.max(.035,T)),X=(.22+T*.52)*(m(g*7+2)+m(g*7+3)-1),H=q+X,we=(m(g*7+4)-.5)*(1.5/(1+D*.25));t[g*3]=Math.cos(H)*D,t[g*3+1]=we,t[g*3+2]=-Math.sin(H)*D,D<3.4?(Re(4400+m(g*3+1)*1200,S),l[g]=.8+m(g*3+2)*1.1,d[g]=.85):g%9===0?(S.setRGB(.98,.24,.46),l[g]=1.25+m(g*3+2)*1.2,d[g]=.92):(Re(10500+m(g*3+1)*14e3,S),l[g]=.5+m(g*3+2)*1.15,d[g]=.5+m(g*3+3)*.45)}u[g*3]=S.r,u[g*3+1]=S.g,u[g*3+2]=S.b}const w=new ie;w.setAttribute("position",new L(t,3)),w.setAttribute("color",new L(u,3)),w.setAttribute("aScale",new L(l,1)),w.setAttribute("aLuminosity",new L(d,1)),o.add(new be(w,Te({baseSize:11.5,diffractionStrength:.38,opacity:.95})));const f=Xe+Math.PI*.5-.26,v=Math.cos(f),y=-Math.sin(f),P=Math.cos(Xe),x=-Math.sin(Xe),M=this.isSoftwareGl?750:2600,B=new Float32Array(M*3),O=new Float32Array(M*3),R=new Float32Array(M),_=new Float32Array(M);for(let g=0;g<M;g++){const G=g%3===0,W=G?(m(g*11+1)-.5)*1.15:(m(g*11+1)-.5)*6.4,T=G?(m(g*11+2)+m(g*11+3)-1)*.42:(m(g*11+2)+m(g*11+3)-1)*1.05,D=G?(m(g*11+4)-.5)*.22:(m(g*11+4)-.5)*.46,k=W*W*.055;if(B[g*3]=p+v*W+P*(T-k),B[g*3+1]=D,B[g*3+2]=h+y*W+x*(T-k),g%7===0)S.setRGB(.96,.22,.44),R[g]=G?.95+m(g*7+5)*.95:1.15+m(g*7+5)*1.05,_[g]=.88;else{const q=g%4===0?4800+m(g*7+5)*3200:12e3+m(g*7+5)*18e3;Re(q,S),R[g]=(G?.55:.45)+m(g*7+6)*1.15,_[g]=.48+m(g*7+7)*.52}O[g*3]=S.r,O[g*3+1]=S.g,O[g*3+2]=S.b}const N=new ie;N.setAttribute("position",new L(B,3)),N.setAttribute("color",new L(O,3)),N.setAttribute("aScale",new L(R,1)),N.setAttribute("aLuminosity",new L(_,1)),o.add(new be(N,Te({baseSize:10.5,minPixelSize:1.4,maxPixelSize:22,diffractionStrength:.44,opacity:.94}))),this.spiralGalaxyArmRibbons=[];const C=this.isSoftwareGl?3:6;for(let g=0;g<C;g++){const W=(C>1?g/(C-1)-.5:0)*.85,T=(m(g*13+3)-.5)*.24,D=(g-C/2)*.032,k=new U(new _e(.95,.34),St({seedOffset:12.4+g*3.1,hubblePaletteMix:.22,opacity:.62,isInnerCore:g%2===0}));k.position.set(p+v*W+P*T,D,h+y*W+x*T),k.rotation.y=f+(g%2===0?.25:-.25),k.rotation.x=(g-C/2)*.14,o.add(k),this.spiralGalaxyArmRibbons.push(k)}const A=new Le(new Oe({map:a,color:16772565,opacity:.36,blending:ce,depthWrite:!1}));A.scale.set(9.5,6.2,1),o.add(A),this.spiralGalaxyBulgeHalo=A;const Z=new le;Z.position.set(p,0,h),o.add(Z);const ae=this.createSinglePointGlint(3718648,19,.88);ae.position.set(p,0,h),o.add(ae),this.registerMarkerAnchor({id:"marker_orion_capy_spur",label:"CapySol System · Orion Spur",sublabel:"CapyWay Galaxy · 26,000 ly from Core · 10^+19.4 m",node:Z,layerBandId:"galaxy",minLog:18.6,maxLog:23,targetLogMeters:19.4,colorCss:"#60a5fa",physicalRadiusWorldAtOneToOne:.008});const F=new le;F.position.set(p+v*.035,.004,h+y*.035),o.add(F);const j=this.createSinglePointGlint(16007006,15,.5);return j.position.copy(F.position),o.add(j),this.registerMarkerAnchor({id:"marker_h2_nebula_core",label:"H-II Star-Forming Nebula",sublabel:"Giant Molecular Cloud & Pillars · 10^+17.2 m",node:F,layerBandId:"galaxy",minLog:16.8,maxLog:20,targetLogMeters:17.2,colorCss:"#f43f5e",physicalRadiusWorldAtOneToOne:.024}),g=>{const G=.045*(1-.84*this.lastGalaxyFocusBlend);o.rotation.y+=g*G}}populateSpiralArmsLayer(e,a){return()=>{}}populateNebulaLayer(e,a){const i=[[0,0,0,1.1,!1],[.42,.78,.18,2.7,!1],[-.52,-.68,.35,4.3,!1],[.88,.15,-.44,6.1,!0],[-.22,1.32,.52,8.4,!0]],o=this.isSoftwareGl?3:i.length;for(let y=0;y<o;y++){const[P,x,M,B,O]=i[y],R=O?28:42,_=new U(new _e(R,R),St({seedOffset:B,hubblePaletteMix:.35,opacity:O?.68:.76,isInnerCore:O}));_.rotation.set(P,x,M),_.renderOrder=y,e.add(_)}const r=[{x:-5.4,y:-1.2,z:-1.4,w:11.5,h:25.5,tiltZ:-.2,seed:1.3},{x:.2,y:.4,z:0,w:12.8,h:28.5,tiltZ:-.1,seed:3.7},{x:5.8,y:-2.8,z:1.5,w:9.8,h:20.5,tiltZ:-.24,seed:6.1}];for(let y=0;y<r.length;y++){const P=r[y],x=new re;x.position.set(P.x,P.y,P.z),x.rotation.z=P.tiltZ;const M=Ma({seed:P.seed,hubblePaletteMix:.5,opacity:.78}),B=new U(new _e(P.w,P.h),M);if(B.renderOrder=2+y*2,x.add(B),!this.isSoftwareGl){const O=Ma({seed:P.seed+.85,hubblePaletteMix:.5,opacity:.56}),R=new U(new _e(P.w*.92,P.h),O);R.rotation.y=Math.PI*.38,R.renderOrder=3+y*2,x.add(R)}e.add(x)}const n=this.isSoftwareGl?180:520,c=new Float32Array(n*3),p=new Float32Array(n*3),h=new Float32Array(n),s=new Float32Array(n);for(let y=0;y<n;y++){const P=y<7,x=P?Math.pow(m(y*5+1),1.2)*2.6:2.2+Math.pow(m(y*5+1),.9)*18,M=Math.acos(2*m(y*5+2)-1),B=m(y*5+3)*Math.PI*2;c[y*3]=x*Math.sin(M)*Math.cos(B),c[y*3+1]=x*Math.cos(M),c[y*3+2]=x*Math.sin(M)*Math.sin(B);const O=P?28e3:4200+m(y*5+4)*2e4;Re(O,S),p[y*3]=S.r,p[y*3+1]=S.g,p[y*3+2]=S.b,h[y]=P?2.4+(y===0?1.1:0):.55+m(y*5+5)*1.4,s[y]=P?1:.35+m(y*7+1)*.6}const t=new ie;t.setAttribute("position",new L(c,3)),t.setAttribute("color",new L(p,3)),t.setAttribute("aScale",new L(h,1)),t.setAttribute("aLuminosity",new L(s,1));const u=new be(t,Te({baseSize:16,maxPixelSize:42,diffractionStrength:.72,opacity:.98}));u.renderOrder=10,e.add(u);const l=new re;l.rotation.z=.26;const d=new Le(new Oe({map:a,color:3718648,opacity:.65,blending:ce,depthWrite:!1}));d.position.set(0,3.2,.5),d.scale.set(1.2,6.8,1);const w=d.clone();w.position.set(0,-3.2,.5),l.add(d,w);const f=this.createSinglePointGlint(16776171,15,.85);l.add(f),e.add(l);const v=new le;return e.add(v),this.registerMarkerAnchor({id:"marker_nascent_solar_system",label:"G2V Solar System",sublabel:"Protostellar Disk & Heliopause · 10^+12.95 m",node:v,layerBandId:"nebulas",minLog:12.5,maxLog:17.5,targetLogMeters:12.95,colorCss:"#facc15",physicalRadiusWorldAtOneToOne:.005}),y=>{e.rotation.y+=y*.022}}populateSolarSystemLayer(e,a){const i=new re;i.rotation.x=.34,e.add(i),this.solarFocusContainer=i;const o=new re;i.add(o),this.solarEclipticGroup=o,this.capyEarthPlanet=null;const r=new ye(1,this.isSoftwareGl?24:40,24),n=go();n.uniforms.uAlphaRatio.value=this.fineStructureRatio,this.solarSunMat=n,this.solarSunMesh=new U(r,n),o.add(this.solarSunMesh);const c=this.createSinglePointGlint(16775149,22,.85);this.sunStarBeacon=c,o.add(c),this.solarCoronaSprite=new Le(new Oe({map:a,color:16639626,opacity:.85,blending:ce,depthWrite:!1})),o.add(this.solarCoronaSprite);const p=new le;o.add(p),this.registerMarkerAnchor({id:"marker_sun_g2v",label:"CapySol Star (G2V)",sublabel:"1.39M km · Heart of CapySol System",node:p,layerBandId:"stellar_systems",minLog:10.2,maxLog:15.2,targetLogMeters:9.14,colorCss:"#facc15",physicalRadiusWorldAtOneToOne:.0034});const h=[{id:"mercury",name:"Mercury",sub:"0.39 AU · 4,879 km",aAu:.387,rAu:2439.7/1495978707e-1,ecc:.205,incDeg:7,speed:1.65,colorHex:11051678,colorCss:"#d6d3d1",ringed:!1,targetLog:7.85},{id:"vulcanus",orbitalPlanetId:"vulcanus",capytorioPlanetId:"vulcanus",name:"Vulcanus",sub:V.vulcanus.subtitle,aAu:V.vulcanus.semiMajorAu,rAu:V.vulcanus.radiusKm/1495978707e-1,ecc:V.vulcanus.eccentricity,incDeg:V.vulcanus.inclinationDeg,speed:V.vulcanus.orbitSpeed,initialPhaseRad:V.vulcanus.initialOrbitPhaseRad,colorHex:V.vulcanus.colorHex,colorCss:V.vulcanus.colorCss,ringed:!1,targetLog:7.11},{id:"venus",name:"Venus",sub:"0.72 AU · 12,104 km",aAu:.723,rAu:6051.8/1495978707e-1,ecc:.007,incDeg:3.4,speed:1.15,colorHex:16639626,colorCss:"#fde68a",ringed:!1,targetLog:7.85},{id:"earth",orbitalPlanetId:"earth",name:"Earth",sub:qe.subtitle,aAu:qe.semiMajorAu,rAu:qe.radiusKm/1495978707e-1,ecc:qe.eccentricity,incDeg:qe.inclinationDeg,speed:qe.orbitSpeed,initialPhaseRad:qe.initialOrbitPhaseRad,colorHex:qe.colorHex,colorCss:qe.colorCss,ringed:!1,targetLog:7.11},{id:"nauvis",orbitalPlanetId:"nauvis",capytorioPlanetId:"nauvis",name:"Nauvis",sub:V.nauvis.subtitle,aAu:V.nauvis.semiMajorAu,rAu:V.nauvis.radiusKm/1495978707e-1,ecc:V.nauvis.eccentricity,incDeg:V.nauvis.inclinationDeg,speed:V.nauvis.orbitSpeed,initialPhaseRad:V.nauvis.initialOrbitPhaseRad,colorHex:V.nauvis.colorHex,colorCss:V.nauvis.colorCss,ringed:!1,targetLog:7.11},{id:"mars",name:"Mars",sub:"1.52 AU · 6,779 km",aAu:1.524,rAu:3389.5/1495978707e-1,ecc:.093,incDeg:1.85,speed:.58,colorHex:16347926,colorCss:"#fb923c",ringed:!1,targetLog:7.85},{id:"gleba",orbitalPlanetId:"gleba",capytorioPlanetId:"gleba",name:"Gleba",sub:V.gleba.subtitle,aAu:V.gleba.semiMajorAu,rAu:V.gleba.radiusKm/1495978707e-1,ecc:V.gleba.eccentricity,incDeg:V.gleba.inclinationDeg,speed:V.gleba.orbitSpeed,initialPhaseRad:V.gleba.initialOrbitPhaseRad,colorHex:V.gleba.colorHex,colorCss:V.gleba.colorCss,ringed:!1,targetLog:7.11},{id:"fulgora",orbitalPlanetId:"fulgora",capytorioPlanetId:"fulgora",name:"Fulgora",sub:V.fulgora.subtitle,aAu:V.fulgora.semiMajorAu,rAu:V.fulgora.radiusKm/1495978707e-1,ecc:V.fulgora.eccentricity,incDeg:V.fulgora.inclinationDeg,speed:V.fulgora.orbitSpeed,initialPhaseRad:V.fulgora.initialOrbitPhaseRad,colorHex:V.fulgora.colorHex,colorCss:V.fulgora.colorCss,ringed:!1,targetLog:7.11},{id:"jupiter",name:"Jovian Giant",sub:"5.20 AU · 142,984 km",aAu:5.203,rAu:71492/1495978707e-1,ecc:.049,incDeg:1.3,speed:.28,colorHex:16096779,colorCss:"#fbbf24",ringed:!1,targetLog:8.93},{id:"aquilo",orbitalPlanetId:"aquilo",capytorioPlanetId:"aquilo",name:"Aquilo",sub:V.aquilo.subtitle,aAu:V.aquilo.semiMajorAu,rAu:V.aquilo.radiusKm/1495978707e-1,ecc:V.aquilo.eccentricity,incDeg:V.aquilo.inclinationDeg,speed:V.aquilo.orbitSpeed,initialPhaseRad:V.aquilo.initialOrbitPhaseRad,colorHex:V.aquilo.colorHex,colorCss:V.aquilo.colorCss,ringed:!1,targetLog:7.11},{id:"saturn",name:"Ringed Kronos",sub:"9.54 AU · 120,536 km",aAu:9.537,rAu:60268/1495978707e-1,ecc:.056,incDeg:2.49,speed:.17,colorHex:16707722,colorCss:"#fde047",ringed:!0,targetLog:8.93},{id:"uranus",name:"Uranus (Ice Giant)",sub:"19.2 AU · 51,118 km",aAu:19.19,rAu:25559/1495978707e-1,ecc:.046,incDeg:.77,speed:.095,colorHex:6809849,colorCss:"#67e8f9",ringed:!1,targetLog:8.93},{id:"neptune",name:"Neptune",sub:"30.1 AU · 49,528 km",aAu:30.07,rAu:24764/1495978707e-1,ecc:.009,incDeg:1.77,speed:.062,colorHex:3900150,colorCss:"#60a5fa",ringed:!1,targetLog:8.93}];this.solarPlanets=[],this.solarPlanetHitMeshes.length=0,this.solarPlanetsByOrbitalId.clear(),this.solarPlanetsByCapytorioId.clear(),this.solarPlanetMatsByCapytorioId.clear();const s=new ye(1,10,8),t=new $e({visible:!1});for(let C=0;C<h.length;C++){const A=h[C],Z=new re;Z.rotation.z=Y.degToRad(A.incDeg),o.add(Z);const ae=A.orbitalPlanetId?A.colorHex:6583435,F=22*(A.aAu/30.07),{line:j,unitCoords:g}=this.createOrbitHairline(F,A.ecc,ae);Z.add(j);const G=new re;G.rotation.y=A.initialPhaseRad??C*.94+.45,Z.add(G);const W=A.orbitalPlanetId?Zt(xe,{sanctuaryDir:Ie,forestDir:ft}):A.id==="jupiter"||A.id==="saturn"?Mo(xe):Kt({sunDir:xe,baseColorHex:A.colorHex,highlandColorHex:14870768}),T=new U(new ye(1,this.isSoftwareGl?18:28,20),W);if(A.orbitalPlanetId){const H=W,we=Nt(A.orbitalPlanetId);if(this.applyPlanetUniformStyleToMaterial(H,we),A.capytorioPlanetId){this.solarPlanetMatsByCapytorioId.set(A.capytorioPlanetId,H);const Ce=this.capytorioPlanetBundles.get(A.capytorioPlanetId);Ce!=null&&Ce.equirectTex&&(H.uniforms.uNauvisMap.value=Ce.equirectTex,H.uniforms.uNauvisBlend.value=1)}else H.uniforms.uNauvisBlend&&(H.uniforms.uNauvisBlend.value=0)}if(A.id==="earth"){this.capyEarthBodyMat=W;const H=new U(new wt(1.38,2.25,48),$t({innerRadius:1.38,outerRadius:2.25,planetRadius:1,sunDir:xe}));H.rotation.x=Math.PI*.43,H.visible=!1,T.add(H),this.capyEarthRingMesh=H}else if(A.ringed){const H=new U(new wt(1.35,2.32,48),$t({innerRadius:1.35,outerRadius:2.32,planetRadius:1,sunDir:xe}));H.rotation.x=Math.PI*.43,T.add(H)}const D=this.createSinglePointGlint(A.colorHex,A.orbitalPlanetId?8.2:A.aAu>=5?8.5:6.8,A.orbitalPlanetId?.24:.18);T.add(D),G.add(T);const k=new U(s,t);k.userData.solarPlanetId=A.id,k.userData.orbitalPlanetId=A.orbitalPlanetId,k.userData.capytorioPlanetId=A.capytorioPlanetId,k.userData.targetLogMeters=A.targetLog,G.add(k),this.solarPlanetHitMeshes.push(k);const q=A.id==="uranus"?"Uranus":A.id==="saturn"?"Kronos":A.name,X={id:A.id,orbitalPlanetId:A.orbitalPlanetId,capytorioPlanetId:A.capytorioPlanetId,name:A.name,shortName:q,semiMajorAu:A.aAu,radiusAu:A.rAu,eccentricity:A.ecc,inclinationRad:Y.degToRad(A.incDeg),angularSpeed:A.speed,orbitPlane:Z,pivot:G,bodyMesh:T,hitProxyMesh:k,glintPoint:D,orbitLine:j,baseOrbitPoints:g,currentOrbitWorldR:F,targetLogMeters:A.targetLog,colorCss:A.colorCss};this.solarPlanets.push(X),A.orbitalPlanetId&&this.solarPlanetsByOrbitalId.set(A.orbitalPlanetId,X),A.capytorioPlanetId&&this.solarPlanetsByCapytorioId.set(A.capytorioPlanetId,X),A.id==="earth"&&(this.capyEarthPlanet=X),this.registerMarkerAnchor({id:`marker_planet_${A.id}`,label:A.name,sublabel:A.sub,node:T,layerBandId:"stellar_systems",minLog:10.6,maxLog:14.5,targetLogMeters:A.targetLog,colorCss:A.colorCss,physicalRadiusWorldAtOneToOne:22*(A.rAu/30.07)})}const u=this.isSoftwareGl?360:1200;this.solarBeltBaseAu=new Float32Array(u*3);const l=new Float32Array(u*3),d=new Float32Array(u*3),w=new Float32Array(u),f=new Float32Array(u);for(let C=0;C<u;C++){const A=C%5<3,Z=A?30.5+Math.pow(m(C*5+1),1.3)*19.5:2.15+m(C*5+1)*1.1,ae=m(C*5+2)*Math.PI*2,F=(m(C*5+3)-.5)*(A?.16:.09);this.solarBeltBaseAu[C*3]=Z,this.solarBeltBaseAu[C*3+1]=ae,this.solarBeltBaseAu[C*3+2]=F,S.setHex(A?12248829:14078929),d[C*3]=S.r,d[C*3+1]=S.g,d[C*3+2]=S.b,w[C]=.45+m(C*5+4)*.65,f[C]=A?.32:.42}const v=new ie;v.setAttribute("position",new L(l,3)),v.setAttribute("color",new L(d,3)),v.setAttribute("aScale",new L(w,1)),v.setAttribute("aLuminosity",new L(f,1)),this.solarBeltPoints=new be(v,Te({baseSize:6.5,minPixelSize:1.4,maxPixelSize:5.5,diffractionStrength:0,opacity:.55})),o.add(this.solarBeltPoints);const y=new le;y.position.set(2.8*(22/30.07),0,0),o.add(y),this.registerMarkerAnchor({id:"marker_asteroid_belt",label:"Main Asteroid Belt",sublabel:"2.2–3.2 AU · Ceres & Silicates",node:y,layerBandId:"stellar_systems",minLog:10.4,maxLog:14.2,targetLogMeters:11.65,colorCss:"#d6d3d1",physicalRadiusWorldAtOneToOne:2.8*(22/30.07)});const P=new le;P.position.set(38*(22/30.07),0,0),o.add(P),this.registerMarkerAnchor({id:"marker_kuiper_belt",label:"Kuiper Belt & Scattered Disk",sublabel:"30–50 AU · Pluto & Icy Bodies",node:P,layerBandId:"stellar_systems",minLog:10.8,maxLog:14.8,targetLogMeters:12.95,colorCss:"#7dd3fc",physicalRadiusWorldAtOneToOne:38*(22/30.07)});const x=this.isSoftwareGl?450:1600,M=new Float32Array(x*3),B=new Float32Array(x*3),O=new Float32Array(x),R=new Float32Array(x);for(let C=0;C<x;C++){const A=60+Math.pow(m(C*7+1),.85)*80,Z=Math.acos(2*m(C*7+2)-1),ae=m(C*7+3)*Math.PI*2;M[C*3]=A*Math.sin(Z)*Math.cos(ae),M[C*3+1]=A*Math.cos(Z),M[C*3+2]=A*Math.sin(Z)*Math.sin(ae);const F=A<90;S.setHex(F?13630206:14742270),B[C*3]=S.r,B[C*3+1]=S.g,B[C*3+2]=S.b,O[C]=.5+m(C*7+4)*.9,R[C]=.35+m(C*7+5)*.45}const _=new ie;_.setAttribute("position",new L(M,3)),_.setAttribute("color",new L(B,3)),_.setAttribute("aScale",new L(O,1)),_.setAttribute("aLuminosity",new L(R,1)),this.solarOortPoints=new be(_,Te({baseSize:6.8,minPixelSize:1.2,maxPixelSize:4.8,diffractionStrength:0,opacity:.65})),e.add(this.solarOortPoints);const N=new le;return N.position.set(0,0,85),e.add(N),this.registerMarkerAnchor({id:"marker_oort_cloud",label:"Oort Cometary Cloud",sublabel:"2,000–100,000 AU · Spherical Reservoir",node:N,layerBandId:"stellar_systems",minLog:11.2,maxLog:15.2,targetLogMeters:12.95,colorCss:"#38bdf8",physicalRadiusWorldAtOneToOne:85}),this.applySolarSystemRescaler(1),(C,A,Z,ae)=>{Math.abs(Z-this.lastGammaApplied)>.002&&this.applySolarSystemRescaler(Z);const F=va.find(g=>g.id===this.orbitTimeScaleId)||va[4];let j=0;this.orbitTimeScaleId!=="paused"&&Number.isFinite(F.earthOrbitDurationSec)&&F.earthOrbitDurationSec>0&&(j=Math.PI*2/F.earthOrbitDurationSec);for(let g=0;g<this.solarPlanets.length;g++){const G=this.solarPlanets[g],W=Math.max(.2,G.semiMajorAu||1),T=j*Math.pow(W,-1.5);G.pivot.rotation.y+=T*C;const D=this.solarMapBlend01>.04;G.orbitLine.visible=ae||Z<.92||D;const k=G.orbitLine.material;if(k&&D){const q=G.orbitalPlanetId===this.focusedOrbitalPlanetId,X=G.orbitalPlanetId?q?.85:.56:.3;k.opacity=Math.max(k.opacity,X*this.solarMapBlend01)}}if(this.solarBeltPoints){const G=j*Math.pow(2.8,-1.5);this.solarBeltPoints.rotation.y+=G*C}if(this.solarOortPoints&&(this.solarOortPoints.rotation.y+=C*.003,this.solarOortPoints.rotation.x+=C*.0015),this.solarCoronaSprite){const g=this.solarCoronaSprite.material;g.opacity=Y.clamp(.72+.14*Y.clamp(this.fineStructureRatio,.55,2.2),.45,.98)}}}applySolarSystemRescaler(e){this.lastGammaApplied=e;const a=22,i=30.07,o=.00465047/i,r=e>=.995?a*o:a*Math.pow(o,e)*.58;this.solarSunMesh&&this.solarSunMesh.scale.setScalar(Math.max(.0034,r)),this.solarCoronaSprite&&this.solarCoronaSprite.scale.setScalar(Math.max(2.6,r*5.2));for(let n=0;n<this.solarPlanets.length;n++){const c=this.solarPlanets[n],p=a*Math.pow(c.semiMajorAu/i,e),h=c.radiusAu/i,s=e>=.995?a*h:a*Math.pow(h,e)*.44;c.currentOrbitWorldR=p,c.bodyMesh.position.set(p*(1-c.eccentricity),0,0),c.bodyMesh.scale.setScalar(Math.max(1e-5,s)),c.hitProxyMesh.position.copy(c.bodyMesh.position);const t=c.orbitLine.geometry.attributes.position,u=t.array,l=c.baseOrbitPoints;for(let d=0;d<u.length;d+=3)u[d]=l[d]*p,u[d+1]=0,u[d+2]=l[d+2]*p;t.needsUpdate=!0}if(this.solarBeltPoints&&this.solarBeltBaseAu){const n=this.solarBeltPoints.geometry.attributes.position,c=n.array,p=this.solarBeltBaseAu.length/3;for(let h=0;h<p;h++){const s=this.solarBeltBaseAu[h*3],t=this.solarBeltBaseAu[h*3+1],u=this.solarBeltBaseAu[h*3+2],l=a*Math.pow(s/i,e);c[h*3]=Math.cos(t)*l,c[h*3+1]=l*u,c[h*3+2]=Math.sin(t)*l}n.needsUpdate=!0}this.solarOortPoints&&this.solarOortPoints.scale.setScalar(Math.pow(1,e))}populatePlanetarySystemLayer(e){const a=new re;a.rotation.x=.41,e.add(a),this.planetarySystemGroup=a;const i=new re;i.rotation.z=Y.degToRad(5.14),a.add(i);const{line:o}=this.createOrbitHairline(Ga,.055,9741240);i.add(o);const r=new re;i.add(r),this.planetaryMoonPivot=r;const n=Kt({sunDir:xe,baseColorHex:9741240,highlandColorHex:15857145}),c=new U(new ye(Ba,this.isSoftwareGl?14:22,14),n);c.position.set(Ga*(1-.055),0,0),r.add(c),this.planetaryMoonMesh=c;const p=this.createSinglePointGlint(15857145,13.5,.46);c.add(p);const h=new re;h.rotation.y=1.85,a.add(h),this.planetaryMinimoonPivot=h;const{line:s}=this.createOrbitHairline(La,.02,16436245);a.add(s);const t=new U(new ye(Oa,this.isSoftwareGl?10:16,10),Kt({sunDir:xe,baseColorHex:16436245,highlandColorHex:16707722}));t.position.set(La,0,0),h.add(t);const u=this.createSinglePointGlint(16436245,10.5,.36);t.add(u);const{line:l}=this.createOrbitHairline(21,0,3718648);a.add(l);const d=o.material,w=s.material,f=l.material,v=new le;return a.add(v),this.registerMarkerAnchor({id:"marker_capy_earth_globe",label:"Earth (Forest Games)",sublabel:"12,742 km · Blue Marble",node:v,layerBandId:"planetary_system",minLog:6.8,maxLog:10.5,targetLogMeters:Aa,colorCss:"#38bdf8",physicalRadiusWorldAtOneToOne:Jt*Math.pow(10,Aa-8.85)}),this.registerMarkerAnchor({id:"marker_capy_moon",label:"Capy-Moon",sublabel:"3,474 km · 384,400 km Orbit",node:c,layerBandId:"planetary_system",minLog:7.2,maxLog:10.5,targetLogMeters:7.85,colorCss:"#94a3b8",physicalRadiusWorldAtOneToOne:Ba}),this.registerMarkerAnchor({id:"marker_planetary_ring_plane",label:"Ring Plane & Minimoon Yuzu-1",sublabel:"Ice & Silicate Ring System",node:t,layerBandId:"planetary_system",minLog:7.4,maxLog:10.2,targetLogMeters:8.85,colorCss:"#facc15",physicalRadiusWorldAtOneToOne:Oa}),(y,P,x,M)=>{r.rotation.y+=y*.018,h.rotation.y+=y*.045,o.visible=!0,s.visible=!0,l.visible=M,d&&(d.opacity=M?.56:.28),w&&(w.opacity=M?.52:.24),f&&(f.opacity=.34)}}createCurvedSurfacePatchGeometry(e,a,i,o){const r=o+1,n=r*r,c=new Float32Array(n*3),p=new Float32Array(n*3),h=new Float32Array(n*3),s=new Float32Array(n*2),t=new E(0,1,0).cross(e);t.lengthSq()<1e-6&&t.set(1,0,0).cross(e),t.normalize();const u=new E().crossVectors(e,t).normalize(),l=Math.tan(i),d=new E;let w=0,f=0;for(let P=0;P<r;P++){const x=P/o,M=(x*2-1)*l;for(let B=0;B<r;B++){const O=B/o,R=(O*2-1)*l;d.set(e.x,e.y,e.z).addScaledVector(t,R).addScaledVector(u,M).normalize(),c[w]=(d.x-e.x)*a,c[w+1]=(d.y-e.y)*a,c[w+2]=(d.z-e.z)*a,p[w]=d.x,p[w+1]=d.y,p[w+2]=d.z,h[w]=d.x,h[w+1]=d.y,h[w+2]=d.z,s[f]=O,s[f+1]=x,w+=3,f+=2}}const v=[];for(let P=0;P<o;P++)for(let x=0;x<o;x++){const M=P*r+x,B=M+1,O=M+r,R=O+1;v.push(M,B,O,B,R,O)}const y=new ie;return y.setAttribute("position",new L(c,3)),y.setAttribute("normal",new L(p,3)),y.setAttribute("aSphereDir",new L(h,3)),y.setAttribute("uv",new L(s,2)),y.setIndex(v),y.computeBoundingSphere(),y}populatePlanetGlobeLayer(e){var B;const a=new re;e.add(a),this.planetSurfaceAlignGroup=a;const i=new re;a.add(i),this.planetGlobeContainer=i;const o=Jt,r=Zt(xe,{sanctuaryDir:Ie,forestDir:ft,anchorEast:ia,anchorSouth:_a});this.nauvisPlanetTex&&this.syncNauvisPyramidUniformsOnMaterial(r,1),this.planetGlobeMat=r;const n=new U(new ye(o,this.isSoftwareGl?32:96,this.isSoftwareGl?22:64),r);i.add(n),this.planetGlobeMesh=n;const c=xa(xe,{sanctuaryDir:Ie});this.planetCloudSphereMat=c;const p=new U(new ye(o*1.005,this.isSoftwareGl?28:52,this.isSoftwareGl?18:34),c);i.add(p),this.planetCloudMesh=p;const h=Sa({sunDir:xe,rayleighColor:new ue(.2,.6,1),intensity:1.85});this.planetRayleighMat=h,this.atmosphereRayleighMat=h;const s=new U(new ye(o*1.018,this.isSoftwareGl?28:52,this.isSoftwareGl?18:34),h);i.add(s),this.planetRayleighMesh=s;const t=$t({innerRadius:o*1.65,outerRadius:o*2.85,planetRadius:o,sunDir:xe}),u=new U(new wt(o*1.65,o*2.85,this.isSoftwareGl?36:64),t);u.rotation.x=Math.PI*.5,u.visible=((B=this.pendingProceduralBiome)==null?void 0:B.ringSystemEnabled)??!1,i.add(u),this.planetaryRingMesh=u;const l=this.createSinglePointGlint(this.nauvisPlanetAvgColorHex??3718648,17.5,.72);l.visible=!1,i.add(l),this.planetOrbitalGlint=l;const d=new le;d.position.copy(Ie).multiplyScalar(o),i.add(d),this.planetCapytorioPoint=d;const w=this.createSinglePointGlint(16096779,13.5,.42);w.position.copy(Ie).multiplyScalar(o*1.002),i.add(w),this.planetCapytorioBeacon=w,this.registerMarkerAnchor({id:"marker_capytorio_continent",label:"Capytorio Landing Zone",sublabel:"Factory Sector · 22.5°N 42.0°E",node:d,layerBandId:"planet",minLog:4.8,maxLog:8.2,targetLogMeters:4.9,colorCss:"#f59e0b",physicalRadiusWorldAtOneToOne:.15});const f=new le;f.position.copy(Ie).multiplyScalar(o),i.add(f),this.planetForestPoint=f;const v=this.createSinglePointGlint(3462041,13.5,.42);v.position.copy(Ie).multiplyScalar(o*1.002),i.add(v),this.planetForestBeacon=v,this.registerMarkerAnchor({id:"marker_sanctuary_landmass",label:"Earth · Forest Games Sanctuary",sublabel:"Blue Marble · 22.5°N 42.0°E",node:f,layerBandId:"planet",minLog:4.8,maxLog:8.2,targetLogMeters:4.9,colorCss:"#34d399",physicalRadiusWorldAtOneToOne:.15});const y=new re;y.position.copy(Ie).multiplyScalar(o),a.add(y),this.planetSurfaceAnchorGroup=y,this.planetLodMats=[];const P=this.isSoftwareGl?36:68,x=(O,R,_,N)=>{const C=Zt(xe,{useSphereDirAttr:!0,sanctuaryDir:Ie,forestDir:ft});this.focusedOrbitalPlanetId!=="earth"&&this.nauvisPlanetTex&&(C.uniforms.uNauvisMap.value=this.nauvisPlanetTex,C.uniforms.uNauvisBlend.value=1),C.polygonOffset=!0,C.polygonOffsetFactor=N,C.polygonOffsetUnits=N;const A=this.createCurvedSurfacePatchGeometry(Ie,O,R,_),Z=new U(A,C);return Z.visible=!1,y.add(Z),this.planetLodMats.push(C),Z};this.planetLod1Mesh=x(o,.4,P,-1),this.planetLod2Mesh=x(o,.075,P,-2),this.planetLod3Mesh=x(o,.014,this.isSoftwareGl?32:64,-3),this.applyFocusedPlanetAtmosphereAndGlobeStyle(this.focusedOrbitalPlanetId),this.planetCloudPatchMeshes=[],this.planetCloudPatchMats=[],this.atmosphereCloudMats=[];const M=[1.005,1.01];for(let O=0;O<M.length;O++){const R=xa(xe,{useSphereDirAttr:!0,sanctuaryDir:Ie,doubleSide:!0}),_=this.createCurvedSurfacePatchGeometry(Ie,o*M[O],.42,this.isSoftwareGl?24:44),N=new U(_,R);N.visible=!1,N.renderOrder=3+O,y.add(N),this.planetCloudPatchMeshes.push(N),this.planetCloudPatchMats.push(R),this.atmosphereCloudMats.push(R)}return O=>{u.visible&&(u.rotation.z+=O*.003)}}populateAtmosphereLayer(e){const a=new le;a.position.set(0,0,0),e.add(a),this.registerMarkerAnchor({id:"marker_sanctuary_archipelago",label:"Capybara Forest Archipelago",sublabel:"Atmospheric Entry · 6.3 m",node:a,layerBandId:"atmosphere",minLog:3.5,maxLog:6.5,targetLogMeters:.8,colorCss:"#34d399",physicalRadiusWorldAtOneToOne:.001});const i=this.isSoftwareGl?14:22,o=4,r=new ye(2.4,12,8),n=new ne({color:16777215,emissive:14870768,emissiveIntensity:.28,roughness:.95,transparent:!0,opacity:.58,depthWrite:!1}),c=new Be(r,n,i*o);let p=0;for(let h=0;h<i;h++){const s=h/i*Math.PI*2+m(h*11+3)*.22,t=22+m(h*17+5)*28,u=Math.cos(s)*t,l=Math.sin(s)*t,w=l>12&&Math.abs(u)<16?u>=0?u+16:u-16:u,f=1.8+m(h*13+7)*5.2;for(let v=0;v<o;v++){const y=(v-1.5)*3.2+(m(p*5+1)-.5)*1.8,P=(m(p*9+2)-.5)*3,x=(v===1||v===2?.75:0)+(m(p*3+4)-.5)*.6,M=(v===1||v===2?1.95:1.35)+m(p*7+3)*.65,B=.44+m(p*13+6)*.22;I.position.set(w+y,f+x,l+P),I.scale.set(M,B,M*.85),I.rotation.set(0,s,0),I.updateMatrix(),c.setMatrixAt(p++,I.matrix)}}return c.instanceMatrix.needsUpdate=!0,c.computeBoundingSphere(),e.add(c),h=>{c.rotation.y+=h*.004}}populateLandMassesLayer(e){const a=this.isSoftwareGl?32:48,i=[0,2.8,6.2,10.5,16,22.5,30,39,50,64],o=[],r=[],n=[],c=new ue(4694856),p=new ue(2651190),h=new ue(2054445),s=new ue(5397608),t=new ue(14412542),u=new ue;for(let F=0;F<i.length;F++){const j=i[F];for(let g=0;g<a;g++){const G=g/a*Math.PI*2,W=Math.cos(G)*j,T=Math.sin(G)*j,D=Math.sin(G*5+.6)*.45+Math.cos(G*9-1.2)*.32+Math.sin(G*3+j*.09)*.23,k=Math.exp(-Math.pow((G-.68)*2.4,2));let q=-.8;if(j>9){const X=Math.min(1,(j-9)/38);q+=X*X*11.5*(.55+.55*Math.max(0,D))*(1-k*.72)}if(o.push(W,q,T),j<5.5?u.copy(c).lerp(p,j/5.5):q<3.6?u.copy(p).lerp(h,Math.min(1,(j-5.5)/22)):q<7.2?u.copy(h).lerp(s,Math.min(1,(q-3.6)/3.6)):u.copy(s).lerp(t,Math.min(1,(q-7.2)/3.2)),r.push(u.r,u.g,u.b),F<i.length-1){const X=(g+1)%a,H=F*a+g,we=F*a+X,Ce=(F+1)*a+g,Ye=(F+1)*a+X;n.push(H,we,Ce,we,Ye,Ce)}}}const l=new ie;l.setAttribute("position",new Qe(o,3)),l.setAttribute("color",new Qe(r,3)),l.setIndex(n),l.computeVertexNormals();const d=new U(l,new ne({vertexColors:!0,roughness:.9,metalness:0,side:De}));e.add(d);const w=this.isSoftwareGl?64:120,f=new Vt(1.15,1),v=new ne({color:2520372,roughness:.88}),y=new Be(f,v,w);for(let F=0;F<w;F++){const j=m(F*19+3)*Math.PI*2,g=5.2+Math.pow(m(F*23+7),.82)*20,G=Math.cos(j)*g,W=Math.sin(j)*g,T=g>9?Math.min(1,(g-9)/38):0,D=Math.sin(j*5+.6)*.45+Math.cos(j*9-1.2)*.32+Math.sin(j*3+g*.09)*.23,k=Math.exp(-Math.pow((j-.68)*2.4,2)),q=-.75+T*T*11.5*(.55+.55*Math.max(0,D))*(1-k*.72),X=.85+m(F*7+2)*1.15;I.position.set(G,q+.32*X,W),I.scale.set(X*1.2,X*.52,X*1.2),I.rotation.set(0,j,0),I.updateMatrix(),y.setMatrixAt(F,I.matrix),S.setHex(F%3===0?2984508:F%2===0?2256434:1725994),y.setColorAt(F,S)}y.instanceMatrix.needsUpdate=!0,y.instanceColor&&(y.instanceColor.needsUpdate=!0),y.computeBoundingSphere(),e.add(y);const P=[new E(38,-.58,30),new E(21,-.58,16.5),new E(9.5,-.58,6.8),new E(6.8,-.58,-1.8),new E(12.5,-.58,-14),new E(26,-.58,-32)],x=new pt(P),M=28,B=[],O=[];for(let F=0;F<=M;F++){const j=F/M,g=x.getPoint(j),G=x.getTangent(j),W=-G.z,T=G.x,D=1.65+Math.sin(j*Math.PI)*.85;if(B.push(g.x-W*D,g.y,g.z-T*D),B.push(g.x+W*D,g.y,g.z+T*D),F<M){const k=F*2;O.push(k,k+1,k+2,k+1,k+3,k+2)}}const R=new ie;R.setAttribute("position",new Qe(B,3)),R.setIndex(O),R.computeVertexNormals();const _=new U(R,new ne({color:3718648,emissive:223649,emissiveIntensity:.14,roughness:.2,metalness:.15,side:De}));e.add(_);const N=this.isSoftwareGl?10:16,C=3,A=new ye(1.85,12,8),Z=new ne({color:16777215,emissive:14870768,emissiveIntensity:.2,roughness:.95,transparent:!0,opacity:.48,depthWrite:!1}),ae=new Be(A,Z,N*C);for(let F=0;F<N;F++){const j=F/N*Math.PI*2+m(F*7+3)*.24,g=38+m(F*11+5)*18,G=12.5+m(F*13+7)*4.5,W=Math.cos(j)*g,T=Math.sin(j)*g;for(let D=0;D<C;D++){const k=F*C+D,q=(D-1)*3.1+(m(k*5+1)-.5)*1.4,X=(m(k*9+2)-.5)*2.2,H=(D===1?.65:0)+(m(k*3+4)-.5)*.5,we=(D===1?1.85:1.35)+m(k*17+3)*.55,Ce=.52+m(k*13+6)*.22;I.position.set(W+q,G+H,T+X),I.scale.set(we,Ce,we*.85),I.rotation.set(0,j,0),I.updateMatrix(),ae.setMatrixAt(k,I.matrix)}}return ae.instanceMatrix.needsUpdate=!0,ae.computeBoundingSphere(),e.add(ae),F=>{ae.rotation.y+=F*.006}}populateEcosystemsLayer(e){this.ecosystemMeadowMat=new ne({color:2522425,roughness:.86}),this.ecosystemRiverMat=new ne({color:3718648,emissive:223649,emissiveIntensity:.14,roughness:.2,metalness:.16,side:De});const a=this.isSoftwareGl?28:44,i=[0,3.5,7.5,13,21,32,46,62],o=[],r=[],n=[],c=new ue(5023300),p=new ue(2452530),h=new ue(1789479),s=new ue;for(let G=0;G<i.length;G++){const W=i[G];for(let T=0;T<a;T++){const D=T/a*Math.PI*2,k=Math.cos(D)*W,q=Math.sin(D)*W,X=W>18?(Math.sin(D*4+W*.08)*.5+.5)*Math.min(4.8,(W-18)*.11):0;if(o.push(k,X-.55,q),W<7.5?s.copy(c).lerp(p,W/7.5):s.copy(p).lerp(h,Math.min(1,(W-7.5)/36)),r.push(s.r,s.g,s.b),G<i.length-1){const H=(T+1)%a,we=G*a+T,Ce=G*a+H,Ye=(G+1)*a+T,vt=(G+1)*a+H;n.push(we,Ce,Ye,Ce,vt,Ye)}}}const t=new ie;t.setAttribute("position",new Qe(o,3)),t.setAttribute("color",new Qe(r,3)),t.setIndex(n),t.computeVertexNormals();const u=new U(t,new ne({vertexColors:!0,roughness:.9,side:De}));e.add(u);const l=[new E(24,-.45,22),new E(12.5,-.45,10.2),new E(6.2,-.45,3.8),new E(8.5,-.45,-5.5),new E(18,-.45,-20)],d=new pt(l),w=22,f=[],v=[];for(let G=0;G<=w;G++){const W=G/w,T=d.getPoint(W),D=d.getTangent(W),k=-D.z,q=D.x,X=1.45;if(f.push(T.x-k*X,T.y,T.z-q*X),f.push(T.x+k*X,T.y,T.z+q*X),G<w){const H=G*2;v.push(H,H+1,H+2,H+1,H+3,H+2)}}const y=new ie;y.setAttribute("position",new Qe(f,3)),y.setIndex(v),y.computeVertexNormals(),e.add(new U(y,this.ecosystemRiverMat));const P=[new E(-14,-.46,20),new E(-4.5,-.46,8.2),new E(0,-.45,0),new E(-1.2,-.46,-12),new E(2.5,-.46,-24)],x=new pt(P),M=[],B=[];for(let G=0;G<=20;G++){const W=G/20,T=x.getPoint(W),D=x.getTangent(W),k=-D.z,q=D.x,X=.65;if(M.push(T.x-k*X,T.y,T.z-q*X),M.push(T.x+k*X,T.y,T.z+q*X),G<20){const H=G*2;B.push(H,H+1,H+2,H+1,H+3,H+2)}}const O=new ie;O.setAttribute("position",new Qe(M,3)),O.setIndex(B),O.computeVertexNormals(),e.add(new U(O,new ne({color:14071932,roughness:.92,side:De})));const R=new Je(.18,.3,1.5,6),_=new ne({color:7029286,roughness:.92}),N=new Vt(1.35,1),C=new jt(1.1,2.6,7),A=this.isSoftwareGl?68:140,Z=this.isSoftwareGl?56:110,ae=new Be(R,_,A),F=new Be(N,this.ecosystemMeadowMat,A),j=new Be(R,_,Z),g=new Be(C,this.ecosystemMeadowMat,Z);for(let G=0;G<A;G++){const W=m(G*17+1)*Math.PI*2,T=5.2+Math.pow(m(G*19+3),.85)*32,D=Math.cos(W)*T,k=Math.sin(W)*T,q=D>4.5&&D<16&&k>-4&&k<14?2.8:0,X=D+q,H=.72+m(G*7+5)*.72,we=-.5+(T>18?Math.min(3,(T-18)*.06):0);I.position.set(X,we+.7*H,k),I.scale.set(H,H,H),I.rotation.set(0,W,0),I.updateMatrix(),ae.setMatrixAt(G,I.matrix),I.position.set(X,we+2*H,k),I.scale.set(H*1.15,H*.86,H*1.15),I.updateMatrix(),F.setMatrixAt(G,I.matrix),S.setHex(G%4===0?5023300:G%3===0?3050300:2322226),F.setColorAt(G,S)}for(let G=0;G<Z;G++){const W=m(G*23+11)*Math.PI*2,T=8.5+m(G*29+7)*36,D=Math.cos(W)*T,k=Math.sin(W)*T,q=.8+m(G*13+4)*.75,X=-.5+(T>18?Math.min(3.5,(T-18)*.08):0);I.position.set(D,X+.65*q,k),I.scale.set(q*.9,q,q*.9),I.rotation.set(0,W,0),I.updateMatrix(),j.setMatrixAt(G,I.matrix),I.position.set(D,X+2.2*q,k),I.scale.set(q,q*1.15,q),I.updateMatrix(),g.setMatrixAt(G,I.matrix),S.setHex(G%3===0?1467700:1988145),g.setColorAt(G,S)}return ae.instanceMatrix.needsUpdate=!0,F.instanceMatrix.needsUpdate=!0,j.instanceMatrix.needsUpdate=!0,g.instanceMatrix.needsUpdate=!0,F.instanceColor&&(F.instanceColor.needsUpdate=!0),g.instanceColor&&(g.instanceColor.needsUpdate=!0),ae.computeBoundingSphere(),F.computeBoundingSphere(),j.computeBoundingSphere(),g.computeBoundingSphere(),e.add(ae,F,j,g),()=>{}}populateForestCanopyMotesLayer(e,a){const i=new re;i.position.y=-.82,e.add(i);const o=new U(new co(21.5,36),new ne({color:3897922,roughness:.92,metalness:0}));o.rotation.x=-Math.PI/2,o.position.y=-.02,i.add(o);const r=new U(new wt(18.5,46,40),new ne({color:2383154,roughness:.95,metalness:0}));r.rotation.x=-Math.PI/2,r.position.y=-.05,i.add(r);const n=new Je(.42,.72,1,7),c=new ne({color:7029286,roughness:.94}),p=new Vt(2.35,1),h=new jt(1.9,4.4,7),s=new ne({color:2785079,roughness:.84}),t=this.isSoftwareGl?24:44,u=this.isSoftwareGl?18:34,l=new Be(n,c,t),d=new Be(p,s,t),w=new Be(n,c,u),f=new Be(h,s,u);for(let M=0;M<t;M++){const B=M/t*Math.PI*2+m(M*11+3)*.25,O=16.5+m(M*17+5)*24,R=Math.cos(B)*O,_=Math.sin(B)*O,N=_>2.5&&Math.abs(R)<14.5?R>=0?R+14.5:R-14.5:R,C=.85+m(M*7+2)*.55,A=6.2*C;I.position.set(N,A*.5,_),I.scale.set(C,A,C),I.rotation.set(0,B,0),I.updateMatrix(),l.setMatrixAt(M,I.matrix),I.position.set(N,A+.65*C,_),I.scale.set(C*1.15,C*.78,C*1.15),I.updateMatrix(),d.setMatrixAt(M,I.matrix),S.setHex(M%3===0?3905090:M%2===0?2520372:1924651),d.setColorAt(M,S)}for(let M=0;M<u;M++){const B=M/u*Math.PI*2+m(M*23+7)*.3,O=19+m(M*29+11)*26,R=Math.cos(B)*O,_=Math.sin(B)*O,N=_>2.5&&Math.abs(R)<15.5?R>=0?R+15.5:R-15.5:R,C=.9+m(M*13+4)*.65,A=5.4*C;I.position.set(N,A*.5,_),I.scale.set(C*.85,A,C*.85),I.rotation.set(0,B,0),I.updateMatrix(),w.setMatrixAt(M,I.matrix),I.position.set(N,A+1.4*C,_),I.scale.set(C,C*1.15,C),I.updateMatrix(),f.setMatrixAt(M,I.matrix),S.setHex(M%2===0?1467700:1988145),f.setColorAt(M,S)}l.instanceMatrix.needsUpdate=!0,d.instanceMatrix.needsUpdate=!0,w.instanceMatrix.needsUpdate=!0,f.instanceMatrix.needsUpdate=!0,d.instanceColor&&(d.instanceColor.needsUpdate=!0),f.instanceColor&&(f.instanceColor.needsUpdate=!0),l.computeBoundingSphere(),d.computeBoundingSphere(),w.computeBoundingSphere(),f.computeBoundingSphere(),i.add(l,d,w,f);const v=this.isSoftwareGl?28:64,y=new Float32Array(v*3);for(let M=0;M<v;M++)y[M*3]=(m(M*3+1)-.5)*18,y[M*3+1]=m(M*3+2)*6.5,y[M*3+2]=(m(M*3+3)-.5)*18;const P=new ie;P.setAttribute("position",new L(y,3));const x=new be(P,new uo({map:a,color:16707722,size:.32,opacity:.55,blending:ce,depthWrite:!1}));return i.add(x),M=>{x.rotation.y+=M*.06}}populateLeafAndFurMicroLayer(e,a,i){let o=!1;return Xa(async()=>{const{buildForestMicroDiorama:r}=await import("./ForestMicroDioramaBuilder-Ce_RWs-S.js");return{buildForestMicroDiorama:r}},__vite__mapDeps([0,1,2]),import.meta.url).then(({buildForestMicroDiorama:r})=>{if(o||this.disposed||!a.parent)return;o=!0;const n=r(a,i,this.isSoftwareGl,this.activeForestSpecimenId);this.forestDiorama=n,e.materials=this.collectLayerMaterials(a),n.setActiveSpecimen(this.activeForestSpecimenId)}),(r,n)=>{var c;(c=this.forestDiorama)==null||c.tick(r,n)}}populateBiologicalCellsLayer(e){const a=new ne({color:1096065,emissive:413243,emissiveIntensity:.42,roughness:.32,opacity:.55}),i=5.6,o=[[0,0],[9.9,0],[-9.9,0],[4.95,8.55],[-4.95,8.55],[4.95,-8.55],[-4.95,-8.55]];for(let h=0;h<o.length;h++){const[s,t]=o[h],u=new U(new Je(i,i,3.8,6,1,!0),a);u.position.set(s,0,t),e.add(u)}const r=new ne({color:8490232,emissive:4405450,emissiveIntensity:.55,roughness:.28,transparent:!0}),n=new U(new ye(2.2,24,24),r);this.cellNucleusMesh=n,this.cellNucleusMat=r,e.add(n);const c=new re,p=new ne({color:2278750,emissive:1332013,emissiveIntensity:.48,roughness:.28});for(let h=0;h<16;h++){const s=h/16*Math.PI*2,t=new U(new ye(.56,14,14),p);t.scale.set(1.55,.58,.95),t.position.set(Math.cos(s)*3.9,Math.sin(s*2)*.45,Math.sin(s)*3.9),t.rotation.y=-s,c.add(t)}return e.add(c),e.rotation.x=.58,this.registerMarkerAnchor({id:"marker_cell_dna_chromatin",label:"Chromatin DNA Helix",sublabel:"3.4 nm Pitch · Inside Nucleus",node:n,layerBandId:"biological_cells",minLog:-8,maxLog:-3.6,targetLogMeters:-8.47,colorCss:"#2dd4bf",physicalRadiusWorldAtOneToOne:.002}),h=>{c.rotation.y+=h*.3}}ensureChromatinBridgeBuilt(){if(this.chromatinBridgeGroup)return;const e=new re;e.name="scale_bridge_chromatin_nucleosome",e.visible=!1,e.matrixWorldAutoUpdate=!1,e.rotation.z=.24,ht(e),this.rootGroup.add(e),this.chromatinBridgeGroup=e,this.chromatinBridgeMats.length=0,this.glowCoolTex||(this.glowCoolTex=this.createSoftRadialTexture("rgba(235,248,255,1)","rgba(56,189,248,0.38)"),this.glowCoolTex.userData.sharedAsset=!0);const a=this.glowCoolTex,i=new Oe({map:a,color:3718648,opacity:.42,transparent:!0,blending:ce,depthWrite:!1}),o=new Le(i);o.scale.setScalar(24),e.add(o),this.chromatinBridgeMats.push({mat:i,baseOpacity:.42,defaultDepthWrite:!1});const r=this.isSoftwareGl?28:44,n=26,c=5.4,p=4.5,h=new Je(.72,.72,.48,12),s=new ne({color:6514417,emissive:3616931,emissiveIntensity:.52,roughness:.28,transparent:!0,opacity:.96}),t=new Be(h,s,r),u=[];for(let v=0;v<r;v++){const y=v/(r-1),P=y*Math.PI*2*p,x=(y-.5)*n,M=c*(.88+.14*Math.sin(y*Math.PI*3)),B=Math.cos(P)*M,O=Math.sin(P)*M;u.push(new E(B,x,O)),I.position.set(B,x,O),I.rotation.set(.35,-P,Math.PI*.5+.22),I.scale.setScalar(.92+.16*Math.sin(v*1.7)),I.updateMatrix(),t.setMatrixAt(v,I.matrix),S.setHex(v%3===0?8490232:v%2===0?3718648:3003583),t.setColorAt(v,S)}t.instanceMatrix.needsUpdate=!0,t.instanceColor&&(t.instanceColor.needsUpdate=!0),t.computeBoundingSphere(),e.add(t),this.chromatinBridgeMats.push({mat:s,baseOpacity:.96,defaultDepthWrite:!0});const l=new pt(u),d=new ho(l,this.isSoftwareGl?64:112,.2,8,!1),w=new ne({color:3003583,emissive:889992,emissiveIntensity:.62,roughness:.24,transparent:!0,opacity:.92}),f=new U(d,w);e.add(f),this.chromatinBridgeMats.push({mat:w,baseOpacity:.92,defaultDepthWrite:!0})}populateDnaHelixLayer(e,a){const i=new re;i.rotation.z=.28,e.add(i);const o=new Le(new Oe({map:a,color:3003583,opacity:.44,blending:ce,depthWrite:!1}));o.scale.setScalar(26),e.add(o);const r=this.isSoftwareGl?28:44,n=38,c=5.4,p=new ne({color:3718648,emissive:223649,emissiveIntensity:.45,roughness:.24,transparent:!0}),h=new ne({color:16020150,emissive:10295117,emissiveIntensity:.45,roughness:.24,transparent:!0}),t=[3462041,16498468,6333946,16007006].map(d=>new ne({color:d,emissive:d,emissiveIntensity:.34,roughness:.32,transparent:!0})),u=new ye(.72,12,12),l=new Je(.22,.22,c*.92,8);for(let d=0;d<r;d++){const f=(d/(r-1)-.5)*n,v=d*(Math.PI*2/10.5),y=v+2.42,P=Math.cos(v)*c,x=Math.sin(v)*c,M=Math.cos(y)*c,B=Math.sin(y)*c,O=new U(u,p);O.position.set(P,f,x);const R=new U(u,h);R.position.set(M,f,B),i.add(O,R),ee.set(M-P,0,B-x);const _=ee.length();ee.normalize();const N=new U(l,t[d%4]);N.position.set(P+ee.x*_*.25,f,x+ee.z*_*.25),N.quaternion.setFromUnitVectors(mt,ee),N.scale.set(1,_*.48/(c*.92),1);const C=new U(l,t[(d+2)%4]);C.position.set(P+ee.x*_*.75,f,x+ee.z*_*.75),C.quaternion.copy(N.quaternion),C.scale.copy(N.scale),i.add(N,C)}return d=>{i.rotation.y+=d*.42}}populateAtomicOrbitalsLayer(e,a){this.atomicNuclearClusterGroup=new re;const i=new U(new ye(1,16,16),new $e({color:16478597}));this.atomicNuclearClusterGroup.add(i),e.add(this.atomicNuclearClusterGroup);const o=this.createSinglePointGlint(16007006,11,.45);e.add(o);const r=new le;e.add(r),this.registerMarkerAnchor({id:"marker_c12_nucleus",label:"Carbon-12 Nucleus",sublabel:"5.4 fm · 1/63,000 of Atom",node:r,layerBandId:"atomic_orbitals",minLog:-13.8,maxLog:-9,targetLogMeters:-14.27,colorCss:"#f43f5e",physicalRadiusWorldAtOneToOne:3e-4});const n=this.isSoftwareGl?1100:3800,c=new Float32Array(n*3),p=new Float32Array(n*3),h=new Float32Array(n),s=new Float32Array(n);for(let l=0;l<n;l++){const d=l%6;let w=0,f=0,v=0;if(d<2){const y=Math.pow(m(l*5+1),.65)*3.8,P=Math.acos(2*m(l*5+2)-1),x=m(l*5+3)*Math.PI*2;w=y*Math.sin(P)*Math.cos(x),f=y*Math.cos(P),v=y*Math.sin(P)*Math.sin(x),S.setRGB(.95,.88,.55)}else{const y=l%3,P=m(l*5+4)<.5?-1:1,x=4.2+Math.pow(m(l*5+1),.75)*14.2,M=(1.2+x*.28)*(m(l*5+2)+m(l*5+3)-1),B=(1.2+x*.28)*(m(l*7+1)+m(l*7+2)-1);y===0?(w=P*x,f=M,v=B,S.setRGB(.22,.74,.98)):y===1?(w=M,f=P*x,v=B,S.setRGB(.5,.55,.98)):(w=M,f=B,v=P*x,S.setRGB(.18,.84,.75))}c[l*3]=w,c[l*3+1]=f,c[l*3+2]=v,p[l*3]=S.r,p[l*3+1]=S.g,p[l*3+2]=S.b,h[l]=.85+m(l*3+3)*1.1,s[l]=.35+m(l*3+4)*.45}const t=new ie;t.setAttribute("position",new L(c,3)),t.setAttribute("color",new L(p,3)),t.setAttribute("aScale",new L(h,1)),t.setAttribute("aLuminosity",new L(s,1)),this.atomicCloudPoints=new be(t,Te({baseSize:22,maxPixelSize:28,diffractionStrength:0,opacity:.9})),e.add(this.atomicCloudPoints);const u=new Le(new Oe({map:a,color:3718648,opacity:.52,blending:ce,depthWrite:!1}));return u.scale.setScalar(30),this.atomicOrbitalsWaveHalo=u,e.add(u),this.electronMarkers=[],(l,d,w)=>{const f=Y.clamp(this.fineStructureRatio,.55,2.3),v=Y.clamp(1/f,.45,2.2);if(e.rotation.y+=l*.14*f,this.atomicCloudPoints&&this.atomicCloudPoints.scale.setScalar(v),u.scale.setScalar(26*v),this.atomicNuclearClusterGroup){const y=19*Math.pow(15882343598621413e-21,w);this.atomicNuclearClusterGroup.scale.setScalar(Math.max(3e-4,y))}}}populateAtomicNucleusLayer(e,a){const i=new ne({color:16007006,emissive:10424889,emissiveIntensity:.62,roughness:.18,metalness:.12}),o=new ne({color:3718648,emissive:481669,emissiveIntensity:.62,roughness:.18,metalness:.12}),r=new ye(2.65,this.isSoftwareGl?18:28,20),n=(1+Math.sqrt(5))/2,c=[[0,1,n],[0,-1,n],[0,1,-n],[0,-1,-n],[1,n,0],[-1,n,0],[1,-n,0],[-1,-n,0],[n,0,1],[-n,0,1],[n,0,-1],[-n,0,-1]];this.nucleonMeshes=[];for(let s=0;s<c.length;s++){const t=new E(c[s][0],c[s][1],c[s][2]).multiplyScalar(2.52),u=new U(r,s%2===0?i:o);u.position.copy(t),e.add(u),this.nucleonMeshes.push({mesh:u,basePos:t,phase:s*.85})}const p=new Le(new Oe({map:a,color:16478597,opacity:.45,blending:ce,depthWrite:!1}));p.scale.setScalar(20),e.add(p);const h=new le;return e.add(h),this.registerMarkerAnchor({id:"marker_valence_quarks",label:"u-u-d Valence Quarks",sublabel:"10^-18 m · QCD Confinement",node:h,layerBandId:"atomic_nucleus",minLog:-17.5,maxLog:-13.8,targetLogMeters:-18,colorCss:"#c084fc",physicalRadiusWorldAtOneToOne:.004}),(s,t)=>{e.rotation.y+=s*.32;for(let u=0;u<this.nucleonMeshes.length;u++){const l=this.nucleonMeshes[u],d=1+Math.sin(t*9+l.phase)*.06;l.mesh.position.copy(l.basePos).multiplyScalar(d)}}}populateQuarksGluonsLayer(e,a){const i=this.createSinglePointGlint(12616956,16,.55);e.add(i);const o=new U(new ye(14,32,24),Sa({sunDir:xe,rayleighColor:new ue(.55,.36,.96),intensity:.95}));e.add(o);const r=[{angle:0,hex:16007006},{angle:Math.PI*2/3,hex:2278750},{angle:Math.PI*4/3,hex:3718648}],n=Xt(.85);this.quarkMeshes=[];for(let c=0;c<r.length;c++){const p=r[c],h=new E(Math.cos(p.angle)*7.8,Math.sin(p.angle)*7.8,0),s=new U(new ye(1.15,20,20),new $e({color:16777215}));s.position.copy(h);const t=new Le(new Oe({map:a,color:p.hex,opacity:.92,blending:ce,depthWrite:!1}));t.scale.setScalar(8.2),s.add(t),e.add(s);const u=new U(new _e(1.6,1,1,10),n);e.add(u),this.quarkMeshes.push({mesh:s,basePos:h,tube:u,phase:c*2.1})}return(c,p)=>{e.rotation.z+=c*.25,e.rotation.y+=c*.2;for(let h=0;h<this.quarkMeshes.length;h++){const s=this.quarkMeshes[h];s.mesh.position.set(s.basePos.x+Math.sin(p*6+s.phase)*1.1,s.basePos.y+Math.cos(p*5.4+s.phase)*1.1,Math.sin(p*6.8+s.phase)*1.2);const t=s.mesh.position.length();s.tube.position.copy(s.mesh.position).multiplyScalar(.5),ee.copy(s.mesh.position).normalize(),s.tube.quaternion.setFromUnitVectors(mt,ee),s.tube.scale.set(1+Math.sin(p*12+s.phase)*.2,t,1)}}}populateSingleElectronLayer(e,a){const i=this.createSinglePointGlint(14742270,28,.92);e.add(i);const o=new Le(new Oe({map:a,color:2282478,opacity:.52,blending:ce,depthWrite:!1}));o.scale.setScalar(13),this.singleElectronHalo=o,e.add(o);const r=this.isSoftwareGl?600:2200,n=new Float32Array(r*3),c=new Float32Array(r*3),p=new Float32Array(r),h=new Float32Array(r);for(let u=0;u<r;u++){const l=u/r*Math.PI*2,d=m(u*5+1)*Math.PI*2,w=2.4*Math.pow(m(u*5+2),.6),f=7.2;n[u*3]=(f+w*Math.cos(d))*Math.cos(l),n[u*3+1]=w*Math.sin(d)*1.4,n[u*3+2]=(f+w*Math.cos(d))*Math.sin(l),S.setHSL(.52+.08*Math.sin(l*2),.92,.68),c[u*3]=S.r,c[u*3+1]=S.g,c[u*3+2]=S.b,p[u]=.75+m(u*5+3)*1.1,h[u]=.55}const s=new ie;s.setAttribute("position",new L(n,3)),s.setAttribute("color",new L(c,3)),s.setAttribute("aScale",new L(p,1)),s.setAttribute("aLuminosity",new L(h,1));const t=new be(s,Te({baseSize:16,maxPixelSize:24,diffractionStrength:0,opacity:.92}));return t.rotation.x=.35,this.singleElectronTorus=t,e.add(t),(u,l)=>{const d=Y.clamp(this.fineStructureRatio,.55,2.3),w=Y.clamp(1/Math.sqrt(d),.72,1.35);t.scale.setScalar(w),t.rotation.y+=u*1.4*d,o.scale.setScalar((10.5+Math.sin(l*5*d)*.8)*w)}}populateSinglePhotonLayer(e,a){const i=this.isSoftwareGl?64:128;this.photonElectricPositions=new Float32Array(i*3),this.photonMagneticPositions=new Float32Array(i*3);const o=new ie;o.setAttribute("position",new L(this.photonElectricPositions,3));const r=new ie;r.setAttribute("position",new L(this.photonMagneticPositions,3)),this.photonElectricLine=new Ut(o,new Et({color:16638023,transparent:!0,opacity:.95,blending:ce})),this.photonMagneticLine=new Ut(r,new Et({color:3718648,transparent:!0,opacity:.95,blending:ce})),e.add(this.photonElectricLine,this.photonMagneticLine),this.photonVectorGroup=new re;const n=28,c=new Je(.08,.08,1,6),p=new $e({color:16707722,transparent:!0,opacity:.88,blending:ce,depthWrite:!1}),h=new $e({color:3718648,transparent:!0,opacity:.88,blending:ce,depthWrite:!1});for(let u=0;u<n;u++){const l=u/(n-1)-.5,d=l*28,w=new U(c,p);w.position.set(d,0,0),w.userData.barNormX=l,w.userData.isElectric=!0;const f=new U(c,h);f.position.set(d,0,0),f.rotation.x=Math.PI/2,f.userData.barNormX=l,f.userData.isElectric=!1,this.photonVectorGroup.add(w,f)}e.add(this.photonVectorGroup);const s=this.createSinglePointGlint(16707722,24,.65);e.add(s);const t=new Le(new Oe({map:a,color:16710083,transparent:!0,opacity:.92,blending:ce,depthWrite:!1}));return t.scale.setScalar(12),this.singlePhotonCore=t,e.add(t),e.rotation.y=-.35,e.rotation.x=.22,this.updatePhotonWavePacket(0),(u,l)=>{this.updatePhotonWavePacket(l)}}updatePhotonWavePacket(e){if(!this.photonElectricPositions||!this.photonMagneticPositions||!this.photonElectricLine||!this.photonMagneticLine)return;const a=this.photonElectricPositions.length/3,i=Y.clamp(this.fineStructureRatio,.55,2.3),o=26*Y.clamp(.75+.25*i,.65,1.65),r=Y.clamp(.82+.18*i,.7,1.35),n=-e*(8.5*(.8+.2*i));for(let c=0;c<a;c++){const p=c/(a-1)-.5,h=p*30,s=Math.exp(-p*p*14)*7.8*r,t=Math.sin(p*o+n)*s;this.photonElectricPositions[c*3]=h,this.photonElectricPositions[c*3+1]=t,this.photonElectricPositions[c*3+2]=0,this.photonMagneticPositions[c*3]=h,this.photonMagneticPositions[c*3+1]=0,this.photonMagneticPositions[c*3+2]=t}if(this.photonElectricLine.geometry.attributes.position.needsUpdate=!0,this.photonMagneticLine.geometry.attributes.position.needsUpdate=!0,this.photonVectorGroup){const c=this.photonVectorGroup.children;for(let p=0;p<c.length;p++){const h=c[p],s=h.userData.barNormX,t=Math.exp(-s*s*14)*7.8*r,u=Math.sin(s*o+n)*t,l=Math.max(.05,Math.abs(u));h.userData.isElectric?(h.position.y=u*.5,h.scale.set(1,l,1)):(h.position.z=u*.5,h.scale.set(1,l,1))}}}populatePlanckQuantumFoamLayer(e,a){const i=this.isSoftwareGl?20:36,o=new _e(36,36,i,i);o.rotateX(-Math.PI/2),this.planckFoamGridGeo=o;const r=o.attributes.position.count;this.planckFoamBaseZ=new Float32Array(r*2);const n=new Float32Array(r*3);for(let s=0;s<r;s++){const t=o.attributes.position.getX(s),u=o.attributes.position.getZ(s);this.planckFoamBaseZ[s*2]=t,this.planckFoamBaseZ[s*2+1]=u;const l=Math.hypot(t,u),d=1-te(7,17.5,l);n[s*3]=.52*d,n[s*3+1]=.56*d,n[s*3+2]=1*d}o.setAttribute("color",new L(n,3));const c=new U(o,new $e({vertexColors:!0,wireframe:!0,transparent:!0,opacity:.52,blending:ce,depthWrite:!1}));c.position.y=-2.2,e.add(c);const p=this.createSinglePointGlint(15235577,20,.55);e.add(p);const h=new Le(new Oe({map:a,color:14742270,transparent:!0,opacity:.88,blending:ce,depthWrite:!1}));return h.scale.setScalar(9.5),e.add(h),(s,t)=>{if(!this.planckFoamGridGeo||!this.planckFoamBaseZ)return;const u=this.planckFoamGridGeo.attributes.position;for(let l=0;l<u.count;l++){const d=this.planckFoamBaseZ[l*2],w=this.planckFoamBaseZ[l*2+1],f=Math.sin(d*.55+t*4.2)*Math.cos(w*.55-t*3.7)*2.4+Math.sin((d+w)*.9+t*6.5)*.95;u.setY(l,f)}u.needsUpdate=!0}}buildWoodlandCapybaraGrove(){const e=new ne({color:6044193,roughness:.9}),a=new ne({color:1467700,roughness:.8}),i=[],o=18;for(let h=0;h<o;h++){const s=h/o*Math.PI*2+.19;if(Math.abs(Math.sin(s*2))>.84)continue;const t=27.5+h%3*1.9;i.push({x:Math.cos(s)*t,z:Math.sin(s)*t,s:.85+h%3*.22})}const r=new Be(new Je(.28,.42,2.6,7),e,i.length);r.userData.ignoreCameraFade=!0;const n=new Be(new jt(1.65,2.4,8),a,i.length*3);n.userData.ignoreCameraFade=!0;for(let h=0;h<i.length;h++){const s=i[h];I.position.set(s.x,1.3*s.s,s.z),I.rotation.set(0,h*.7,0),I.scale.setScalar(s.s),I.updateMatrix(),r.setMatrixAt(h,I.matrix);for(let t=0;t<3;t++){const u=s.s*(1-t*.22);I.position.set(s.x,(2.3+t*1.35)*s.s,s.z),I.scale.set(u,s.s,u),I.updateMatrix(),n.setMatrixAt(h*3+t,I.matrix)}}r.instanceMatrix.needsUpdate=!0,n.instanceMatrix.needsUpdate=!0,r.computeBoundingSphere(),n.computeBoundingSphere(),this.forestGroveGroup.add(r,n);const c=[{x:4.8,z:4.6,scale:.92,hat:"flower",skin:"classic",radius:1.1,speed:.55},{x:6.1,z:5.5,scale:.58,hat:"yuzu",skin:"golden",radius:.85,speed:.82},{x:-4.6,z:5.8,scale:.88,hat:"yuzu",skin:"cocoa",radius:1,speed:.48},{x:10.2,z:-6.2,scale:.95,hat:"none",skin:"classic",radius:1.25,speed:.52},{x:-6.2,z:-5.4,scale:.64,hat:"flower",skin:"sakura",radius:.9,speed:.74}],p=2;for(let h=0;h<c.length;h++){const s=c[h],t=eo.createCapybara(s.hat,s.scale,s.skin,[],p);t.traverse(u=>{u.userData.ignoreCameraFade=!0}),t.position.set(s.x,0,s.z),this.forestGroveGroup.add(t),this.woodlandCapys.push({capy:t,anchorX:s.x,anchorZ:s.z,orbitRadius:s.radius,speed:s.speed,phase:h*1.35})}}tickWoodlandCapys(e){if(!(!Number.isFinite(e)||e<=0)){this.woodlandElapsed+=e;for(let a=0;a<this.woodlandCapys.length;a++){const i=this.woodlandCapys[a],o=this.woodlandElapsed*i.speed+i.phase,r=i.anchorX+Math.cos(o)*i.orbitRadius,n=i.anchorZ+Math.sin(o)*i.orbitRadius,c=r-i.capy.position.x,p=n-i.capy.position.z;i.capy.position.x=r,i.capy.position.z=n,Math.abs(c)+Math.abs(p)>1e-4&&(i.capy.rotation.y=Math.atan2(c,p)),i.capy.position.y=Math.abs(Math.sin(o*3.2))*.04}}}updateForLogScale(e,a,i,o,r,n=1,c=!1,p="natural",h=!1,s=!1,t="capytorio",u=!1){var O,R,_,N,C,A,Z,ae,F,j,g,G,W,T,D,k,q,X,H,we,Ce,Ye,vt,sa;this.ensureLayersBuilt(),this.elapsed+=a;const l=typeof u=="number"?Y.clamp(u,0,1):u?1:0,d=Y.clamp(n,.28,1),w=p==="hubble"?.92:.18;this.rootGroup.visible=!0,this.rootGroup.matrixWorldAutoUpdate=!0,this.rootGroup.position.copy(o);const f=te(3.8,5.8,e)*(1-te(27.2,29,e)),v=.46*te(-15.2,-18.2,e);f>.01||v>.01?(this.celestialBackdropGroup.visible=!0,this.celestialBackdropGroup.matrixWorldAutoUpdate=!0,this.celestialBackdropGroup.position.copy(o),l<=.001&&this.backdropScaleApplied!==1&&this.resetCelestialBackdropScale(),this.celestialStarPoints&&this.celestialStarMat&&(this.celestialStarPoints.visible=f>.01,this.celestialStarMat.opacity=f),this.quantumFieldPoints&&this.quantumFieldMat&&(this.quantumFieldPoints.visible=v>.01,this.quantumFieldMat.opacity=v,this.quantumFieldPoints.rotation.y+=a*.035)):(this.celestialBackdropGroup.visible=!1,this.celestialBackdropGroup.matrixWorldAutoUpdate=!1);let y=0,P=this.layers.length-1;for(let Se=0;Se<this.layers.length-1;Se++){const K=this.layers[Se].spec.logMeters,Ne=this.layers[Se+1].spec.logMeters;if(e<=K&&e>=Ne){y=Se,P=Se+1;break}}if(e>this.layers[0].spec.logMeters)r.setHex(this.layers[0].spec.skyHex);else if(e<this.layers[this.layers.length-1].spec.logMeters)r.setHex(this.layers[this.layers.length-1].spec.skyHex);else{const Se=this.layers[y].spec,K=this.layers[P].spec,Ne=Math.max(.001,Se.logMeters-K.logMeters),tt=Y.clamp((Se.logMeters-e)/Ne,0,1),Ze=tt*tt*(3-2*tt);S.setHex(Se.skyHex),rt.setHex(K.skyHex),r.copy(S).lerp(rt,Ze)}let x=this.layers[0],M=1/0;for(let Se=0;Se<this.layers.length;Se++){const K=this.layers[Se],Ne=K.spec.logMeters,tt=Math.abs(Ne-e);tt<M&&(M=tt,x=K);let Ze=Ne-e,na=1;e<=-20&&i!=="auto"&&(i==="electron"&&K.spec.id==="single_electron"?Ze=Y.clamp(Ze,-.35,.35):i==="photon"&&K.spec.id==="single_photon"?Ze=Y.clamp(Ze,-.35,.35):(i==="electron"&&K.spec.id==="single_photon"||i==="photon"&&K.spec.id==="single_electron")&&(na=.14));const he=K.spec.id,ra=he==="multiverse",la=he==="big_bang",ca=he==="universe",ua=he==="observable",At=he==="galaxy",ha=he==="stellar_systems",Ha=he==="nebulas",Gt=he==="planetary_system",Bt=he==="planet",Lt=he==="atmosphere",Ot=he==="land_masses",Rt=he==="ecosystems",Tt=he==="capybara_forest",yt=he==="leaf_fur_micro",It=he==="biological_cells",da=he==="dna_molecules",pa=he==="atomic_orbitals",Ft=he==="atomic_nucleus",kt=he==="quarks_gluons",Dt=he==="single_electron",zt=he==="single_photon",Ua=he==="planck_quantum_foam";if(Gt&&this.focusedOrbitalPlanetId!=="earth"){K.group.visible&&(K.group.visible=!1),K.group.matrixWorldAutoUpdate=!1;continue}if(s&&(Lt||Ot||Rt||Tt||yt)){K.group.visible&&(K.group.visible=!1),K.group.matrixWorldAutoUpdate=!1;continue}let ze=Ze*d;if(yt&&e>-2)if(e<=.8){const J=(.8-e)/2.8;ze=Y.lerp(-.18,0,J)}else ze=-.18-(e-.8)*d;let se=1.65;ra?se=2.6:la?se=2.2:ca?se=2.6:ua?se=2.8:At?se=3.55:ha?se=4.45:Ha?se=2.05:Gt?se=1.65:Bt?se=s?6.5:3.35:Lt?se=s?1.45:.65:Ot?se=1.15:Rt?se=1.25:Tt||yt||It?se=2:da?se=1.6:pa?se=3.8:Ft?se=1.65:kt||Dt?se=1.45:zt&&(se=1.25);let fe=-2.45;if(la?fe=-3:ca||ua?fe=-2.6:ha?fe=-4.6:Gt?fe=-2.6:Bt?fe=-3.45:Lt?fe=s?-1.25:-.75:Ot?fe=-.95:Rt?fe=-1.05:Tt?fe=-1:yt?fe=-2.85:It?fe=-1.65:da?fe=-1.75:pa?fe=-2.8:Ft||kt?fe=-4.8:(Dt||zt||Ua)&&(fe=-5.8),ze>se||ze<fe){K.group.visible&&(K.group.visible=!1),K.group.matrixWorldAutoUpdate=!1;continue}let de=1;const ma=Ja(he,e,d,s,h);if(ma>=0)de=ma;else if(At)ze<0?de=te(fe,-.32,ze):de=1-te(3.15,se,ze);else if(ze<0)de=te(fe,-.32,ze);else{const Q=Ft||kt||Dt||zt?.22:se>2.2?se*.48:.35;de=1-te(Q,se,ze)}if(de*=na,de<=.008){K.group.visible=!1,K.group.matrixWorldAutoUpdate=!1;continue}K.populated||this.populateScaleLayer(K);const Ea=Math.pow(10,ze);K.group.visible=!0,K.group.matrixWorldAutoUpdate=!0,K.group.scale.setScalar(Ea);const Va=((O=this.pendingProceduralBiome)==null?void 0:O.cloudDensity)!==void 0?this.pendingProceduralBiome.cloudDensity:1;for(let J=0;J<K.materials.length;J++){const Q=K.materials[J];if(Bt){Q.shaderTimeUniform&&(Q.shaderTimeUniform.value=this.elapsed),Q.shaderHubbleUniform&&(Q.shaderHubbleUniform.value=w);continue}const Ae=this.atmosphereCloudMats.includes(Q.mat),ke=Math.min(1,Q.baseOpacity*de*(Ae?Va:1));Q.shaderOpacityUniform?Q.shaderOpacityUniform.value=ke:Q.mat.opacity=ke,Q.shaderTimeUniform&&(Q.shaderTimeUniform.value=this.elapsed),Q.shaderHubbleUniform&&(Q.shaderHubbleUniform.value=w),Q.mat.depthWrite=de>.14?Q.defaultDepthWrite:!1}if(It&&this.cellNucleusMesh&&this.cellNucleusMat){const J=de*Ka(e);this.cellNucleusMesh.visible=J>.01,this.cellNucleusMat.opacity=J,this.cellNucleusMat.depthWrite=J>.14}if(ra&&this.multiverseHomeBubbleMesh&&this.multiverseHomeBubbleMat){const J=de*te(29.15,29.75,e);this.multiverseHomeBubbleMesh.visible=J>.01,(R=this.multiverseHomeBubbleMat.uniforms)!=null&&R.uOpacity?this.multiverseHomeBubbleMat.uniforms.uOpacity.value=.94*J:this.multiverseHomeBubbleMat.opacity=.94*J}if(K.spec.id==="stellar_systems"&&(this.solarMapBlend01=ya(e)),K.tickFn&&K.tickFn(a,this.elapsed,d,c),At&&this.spiralGalaxySpinGroup){const J=to(e);this.lastGalaxyFocusBlend=J.galaxyFocusBlend;const Q=this.spiralGalaxySpinGroup.rotation.y,Ae=Math.cos(Q),ke=Math.sin(Q),me=J.armOffsetX*Ae+J.armOffsetZ*ke,Me=-J.armOffsetX*ke+J.armOffsetZ*Ae;this.spiralGalaxySpinGroup.position.set(me,J.armOffsetY,Me);const ve=de*te(17.95,19.45,e);if(this.spiralGalaxyDiscMesh&&this.spiralGalaxyDiscMat&&(this.spiralGalaxyDiscMesh.visible=ve>.01,(_=this.spiralGalaxyDiscMat.uniforms)!=null&&_.uOpacity&&(this.spiralGalaxyDiscMat.uniforms.uOpacity.value=.95*ve)),this.spiralGalaxyBulgeHalo){const Ge=this.spiralGalaxyBulgeHalo.material,We=ve*te(18.6,20.2,e);Ge.opacity=.36*We,this.spiralGalaxyBulgeHalo.visible=We>.01}const ct=Y.lerp(.34,1,te(20.85,19.55,e)),at=te(17.7,18.85,e);for(let Ge=0;Ge<this.spiralGalaxyArmRibbons.length;Ge++){const We=this.spiralGalaxyArmRibbons[Ge],Ke=.62*de*ct*at;We.visible=Ke>.008;const He=We.material;(N=He.uniforms)!=null&&N.uOpacity&&(He.uniforms.uOpacity.value=Ke)}}if(K.spec.id==="stellar_systems"&&this.solarEclipticGroup&&this.capyEarthPlanet){this.solarFocusContainer&&(this.solarFocusContainer.rotation.x=.34*(1-this.solarMapBlend01));let J=0;const Q=this.solarPlanetsByOrbitalId.get(this.focusedOrbitalPlanetId)??this.capyEarthPlanet;if(e>=3.2&&e<=14.5){const me=((C=this.solarFocusContainer)==null?void 0:C.rotation.x)??.34;if(this.interplanetarySolarFocusActive){const Me=this.solarPlanetsByOrbitalId.get(this.interplanetaryFromPlanetId)??Q,ve=this.solarPlanetsByOrbitalId.get(this.interplanetaryToPlanetId)??Q,ct=Math.hypot(Me.bodyMesh.position.x,Me.bodyMesh.position.z),at=Math.hypot(ve.bodyMesh.position.x,ve.bodyMesh.position.z),Ge=Wt(e,ct,Me.pivot.rotation.y,me),We=Ge.eclipticOffsetX,Ke=Ge.eclipticOffsetY,He=Ge.eclipticOffsetZ,gt=Ge.sunDirX,bt=Ge.sunDirY,ot=Ge.sunDirZ,ut=Ge.focusBlend,Ue=Wt(e,at,ve.pivot.rotation.y,me),Ee=Y.clamp(this.interplanetarySolarFocusT,0,1);J=ut+(Ue.focusBlend-ut)*Ee,this.solarEclipticGroup.position.set(We+(Ue.eclipticOffsetX-We)*Ee,Ke+(Ue.eclipticOffsetY-Ke)*Ee,He+(Ue.eclipticOffsetZ-He)*Ee),J>.05&&xe.set(gt+(Ue.sunDirX-gt)*Ee,bt+(Ue.sunDirY-bt)*Ee,ot+(Ue.sunDirZ-ot)*Ee).normalize()}else{const Me=Math.hypot(Q.bodyMesh.position.x,Q.bodyMesh.position.z),ve=Wt(e,Me,Q.pivot.rotation.y,me);J=ve.focusBlend,this.solarEclipticGroup.position.set(ve.eclipticOffsetX,ve.eclipticOffsetY,ve.eclipticOffsetZ),ve.focusBlend>.05&&xe.set(ve.sunDirX,ve.sunDirY,ve.sunDirZ).normalize()}}else this.solarEclipticGroup.position.set(0,0,0);const Ae=J<.25&&e>=11.2||this.solarMapBlend01>.15;for(let me=0;me<this.solarPlanets.length;me++){const Me=this.solarPlanets[me];Me.glintPoint.visible=Ae;const ve=Math.max(Me.bodyMesh.scale.x*1.8,Me.currentOrbitWorldR*.095,.22);Me.hitProxyMesh.scale.setScalar(ve)}const ke=(1-te(1.4,3.6,ze))*(1-J*.9);if(this.solarCoronaSprite){const me=Y.clamp(.72+.14*Y.clamp(this.fineStructureRatio,.55,2.2),.45,.98)*Y.clamp(ke,0,1)*de;this.solarCoronaSprite.visible=me>.015;const Me=this.solarCoronaSprite.material;Me.opacity=me}this.sunStarBeacon&&(this.sunStarBeacon.visible=ke>.02)}if(K.spec.id==="planet"&&this.planetGlobeContainer&&this.planetSurfaceAlignGroup){const J=this.focusedOrbitalPlanetId==="earth",Q=ao(e,Jt,Ra,Ta),Ae=Math.max(Q.surfaceFocusBlend,l);this.lastPlanetSurfaceFocusBlend=Ae,this.planetGlobeContainer.position.set(-Q.surfaceTargetX*Ae||0,-Q.surfaceTargetY*Ae||0,-Q.surfaceTargetZ*Ae||0),this.planetSurfaceAnchorGroup&&(this.planetSurfaceAnchorGroup.rotation.y=0,this.planetSurfaceAnchorGroup.position.set(Q.surfaceTargetX*(1-Ae),Q.surfaceTargetY*(1-Ae),Q.surfaceTargetZ*(1-Ae))),this.planetSurfaceAlignGroup.quaternion.slerpQuaternions(So,Po,Ae);const ke=te(6.8,3,e),me=!J&&(l>.5&&e<=5.52||l<=.5&&s&&e<=5.45),Me=!J&&this.hasNauvisPlanetMap?1:0,ve=!J&&s?te(5.78,4.92,e):0,ct=te(2.62,4.18,e),at=1-te(4.68,5.36,e),Ge=1-te(5.45,6.25,e),We=!J&&s?ct*(.18*at+.06*(1-at))*Ge:0,Ke=Nt(this.focusedOrbitalPlanetId);S.setHex(Ke.skyHorizonHex),(Z=(A=this.capyEarthBodyMat)==null?void 0:A.uniforms)!=null&&Z.uNauvisBlend&&(this.capyEarthBodyMat.uniforms.uNauvisBlend.value=0);for(let $=0;$<this.planetLodMats.length;$++){const ge=(ae=this.planetLodMats[$])==null?void 0:ae.uniforms;ge&&(ge.uNauvisBlend&&(ge.uNauvisBlend.value=Me),ge.uSurfaceHandoffBlend&&(ge.uSurfaceHandoffBlend.value=ve),ge.uHazeStrength&&(ge.uHazeStrength.value=We),(j=(F=ge.uHazeColor)==null?void 0:F.value)!=null&&j.copy&&ge.uHazeColor.value.copy(S))}const He=this.hasNauvisPlanetMap&&Me>.5&&s,gt=He?4.46:this.isSoftwareGl?3.65:4.7,bt=He?4.74:this.isSoftwareGl?4.3:5.2,ot=de*te(gt,bt,e);if(this.planetGlobeMesh&&this.planetGlobeMat){this.planetGlobeMesh.visible=ot>.01,this.planetGlobeMesh.renderOrder=me?-25:-10;const $=this.planetGlobeMat.uniforms;$!=null&&$.uOpacity&&($.uOpacity.value=ot),$!=null&&$.uDetailScale&&($.uDetailScale.value=this.isSoftwareGl?0:ke),$!=null&&$.uNauvisBlend&&($.uNauvisBlend.value=Me),$!=null&&$.uSurfaceHandoffBlend&&($.uSurfaceHandoffBlend.value=ve),$!=null&&$.uHazeStrength&&($.uHazeStrength.value=We),(G=(g=$==null?void 0:$.uHazeColor)==null?void 0:g.value)!=null&&G.copy&&$.uHazeColor.value.copy(S),this.planetGlobeMat.depthWrite=me?!1:ot>.18&&e>1.85}this.planetCloudMesh&&this.planetCloudSphereMat&&(this.planetCloudMesh.visible=!1,(W=this.planetCloudSphereMat.uniforms)!=null&&W.uOpacity&&(this.planetCloudSphereMat.uniforms.uOpacity.value=0));const ut=l>.05||s?de*te(5.8,6.45,e):de*te(4.65,5.45,e);if(this.planetRayleighMesh&&this.planetRayleighMat&&(this.planetRayleighMesh.visible=ut>.01,this.planetRayleighMesh.renderOrder=me?-18:-9,(T=this.planetRayleighMat.uniforms)!=null&&T.uOpacity&&(this.planetRayleighMat.uniforms.uOpacity.value=ut)),this.planetaryRingMesh){const $=((D=this.pendingProceduralBiome)==null?void 0:D.ringSystemEnabled)??!1,ge=te(5.4,6.4,e);this.planetaryRingMesh.visible=$&&ge>.01;const je=this.planetaryRingMesh.material;(k=je==null?void 0:je.uniforms)!=null&&k.uOpacity&&(je.uniforms.uOpacity.value=de*ge)}if(this.planetOrbitalGlint){const $=de*te(7.95,8.65,e);this.planetOrbitalGlint.visible=$>.01;const ge=this.planetOrbitalGlint.material;(q=ge==null?void 0:ge.uniforms)!=null&&q.uOpacity&&(ge.uniforms.uOpacity.value=.95*$)}const Ue=this.isSoftwareGl||He?0:s?de*te(5.25,4.75,e)*te(3.85,4.25,e):de*te(5.2,4.65,e)*te(3.85,4.4,e),Ee=this.isSoftwareGl||!s||He?0:de*te(4.25,3.85,e)*te(3.05,3.4,e),_t=this.isSoftwareGl||!s||He?0:de*te(3.5,3.05,e)*te(2.15,2.75,e),it=this.planetLodMats[0];this.planetLod1Mesh&&it&&(this.planetLod1Mesh.visible=Ue>.01,this.planetLod1Mesh.renderOrder=me?-24:0,(X=it.uniforms)!=null&&X.uOpacity&&(it.uniforms.uOpacity.value=Ue),(H=it.uniforms)!=null&&H.uDetailScale&&(it.uniforms.uDetailScale.value=ke),it.depthWrite=me?!1:Ue>.18&&e>2.85);const st=this.planetLodMats[1];this.planetLod2Mesh&&st&&(this.planetLod2Mesh.visible=Ee>.01,this.planetLod2Mesh.renderOrder=me?-23:0,(we=st.uniforms)!=null&&we.uOpacity&&(st.uniforms.uOpacity.value=Ee),(Ce=st.uniforms)!=null&&Ce.uDetailScale&&(st.uniforms.uDetailScale.value=ke),st.depthWrite=me?!1:Ee>.18&&e>2.85);const nt=this.planetLodMats[2];this.planetLod3Mesh&&nt&&(this.planetLod3Mesh.visible=_t>.01,this.planetLod3Mesh.renderOrder=me?-22:0,(Ye=nt.uniforms)!=null&&Ye.uOpacity&&(nt.uniforms.uOpacity.value=_t),(vt=nt.uniforms)!=null&&vt.uDetailScale&&(nt.uniforms.uDetailScale.value=ke),nt.depthWrite=me?!1:_t>.18&&e>2.85);for(let $=0;$<this.planetCloudPatchMeshes.length;$++){const ge=this.planetCloudPatchMeshes[$],je=this.planetCloudPatchMats[$];ge.visible=!1,(sa=je==null?void 0:je.uniforms)!=null&&sa.uOpacity&&(je.uniforms.uOpacity.value=0)}}}const B=$a(e,d);if(B>.008){if(this.ensureChromatinBridgeBuilt(),this.chromatinBridgeGroup){const Se=(Qa-e)*d;this.chromatinBridgeGroup.visible=!0,this.chromatinBridgeGroup.matrixWorldAutoUpdate=!0,this.chromatinBridgeGroup.scale.setScalar(Math.pow(10,Se)),this.chromatinBridgeGroup.rotation.y+=a*.24;for(let K=0;K<this.chromatinBridgeMats.length;K++){const Ne=this.chromatinBridgeMats[K];Ne.mat.opacity=Math.min(1,Ne.baseOpacity*B),Ne.mat.depthWrite=B>.14?Ne.defaultDepthWrite:!1}}}else this.chromatinBridgeGroup&&this.chromatinBridgeGroup.visible&&(this.chromatinBridgeGroup.visible=!1,this.chromatinBridgeGroup.matrixWorldAutoUpdate=!1);return x.spec}projectVisibleMarkers(e,a,i,o,r){if(this.activeProjectedMarkers.length=0,!r||!this.rootGroup.visible||a<=0||i<=0)return this.activeProjectedMarkers;this.rootGroup.updateMatrixWorld(!0),e.updateMatrixWorld();let n=0;for(let c=0;c<this.markerAnchors.length&&n<Ca;c++){const p=this.markerAnchors[c];if(o<p.minLog||o>p.maxLog)continue;let h=!0,s=p.node;for(;s;){if(!s.visible){h=!1;break}s=s.parent}if(!h||(p.node.getWorldPosition(Ve),oe.copy(Ve).project(e),oe.z<-1||oe.z>1||oe.x<-.96||oe.x>.96||oe.y<-.92||oe.y>.86))continue;const t=(oe.x*.5+.5)*a,u=(-oe.y*.5+.5)*i;let l=!1;for(let v=0;v<n;v++){const y=this.projectedMarkerPool[v];if(Math.hypot(y.screenX-t,y.screenY-u)<34){l=!0;break}}if(l)continue;const d=Math.max(.1,e.position.distanceTo(Ve)),w=p.physicalRadiusWorldAtOneToOne/d*i,f=this.projectedMarkerPool[n];f.id=p.id,f.label=p.label,f.sublabel=p.sublabel,f.screenX=Math.round(t),f.screenY=Math.round(u),f.colorCss=p.colorCss,f.targetLogMeters=p.targetLogMeters,f.isSubPixel=w<4,this.activeProjectedMarkers.push(f),n++}return this.activeProjectedMarkers}projectSolarSystemMap(e,a,i,o,r){if(this.activeSolarPlanets.length=0,this.activeSolarOrbitLabels.length=0,ya(o)<=.12||!this.rootGroup.visible||!this.solarEclipticGroup||a<=0||i<=0)return this.solarMapProjectionResult;this.rootGroup.updateMatrixWorld(!0),e.updateMatrixWorld();let c=0;for(let t=0;t<2;t++){const u=t===0;for(let l=0;l<this.solarPlanets.length&&c<Qt;l++){const d=this.solarPlanets[l],w=!!d.orbitalPlanetId;if(w!==u||(d.bodyMesh.getWorldPosition(Ve),oe.copy(Ve).project(e),oe.z<-1||oe.z>1||oe.x<-.94||oe.x>.94||oe.y<-.88||oe.y>.84))continue;const f=(oe.x*.5+.5)*a;let v=(-oe.y*.5+.5)*i,y=!1;for(let M=0;M<c;M++){const B=this.projectedSolarPlanetPool[M];if(Math.abs(B.screenX-f)<92&&Math.abs(B.screenY-v)<28)if(w)v=v<=B.screenY?B.screenY-30:B.screenY+30;else{y=!0;break}}if(y)continue;v=Y.clamp(v,56,i-96);const P=d.semiMajorAu>=10?`${d.semiMajorAu.toFixed(1)} AU`:`${d.semiMajorAu.toFixed(2)} AU`,x=this.projectedSolarPlanetPool[c];x.id=d.id,x.label=d.shortName,x.sublabel=P,x.screenX=Math.round(f),x.screenY=Math.round(v),x.colorCss=d.colorCss,x.targetLogMeters=d.targetLogMeters,x.isSubPixel=!1,x.orbitalPlanetId=d.orbitalPlanetId,x.capytorioPlanetId=d.capytorioPlanetId,x.isCurrentPlanet=!!(d.orbitalPlanetId&&d.orbitalPlanetId===r),this.activeSolarPlanets.push(x),c++}}this.solarEclipticGroup.getWorldPosition(Ve),oe.copy(Ve).project(e);const p=(oe.x*.5+.5)*a,h=(-oe.y*.5+.5)*i;let s=0;for(let t=0;t<this.solarPlanets.length&&s<Qt;t++){const u=this.solarPlanets[t],l=u.currentOrbitWorldR;if(l<=0)continue;const d=u.pivot.rotation.y+Math.PI*.65+t%3*.28,w=Math.cos(d),f=Math.sin(d),v=Math.sqrt(Math.max(.05,1-u.eccentricity*u.eccentricity));if(Ve.set((w-u.eccentricity)*l,0,f*v*l),u.orbitPlane.localToWorld(Ve),oe.copy(Ve).project(e),oe.z<-1||oe.z>1||oe.x<-.92||oe.x>.92||oe.y<-.86||oe.y>.82)continue;const y=(oe.x*.5+.5)*a,P=(-oe.y*.5+.5)*i;if(Math.hypot(y-p,P-h)<36)continue;let M=!1;for(let R=0;R<c;R++){const _=this.projectedSolarPlanetPool[R];if(Math.abs(_.screenX-y)<88&&Math.abs(_.screenY-P)<28){M=!0;break}}if(!M)for(let R=0;R<s;R++){const _=this.projectedSolarOrbitPool[R];if(Math.abs(_.screenX-y)<92&&Math.abs(_.screenY-P)<24){M=!0;break}}if(M)continue;const B=u.semiMajorAu>=10?`${u.semiMajorAu.toFixed(1)} AU`:`${u.semiMajorAu.toFixed(2)} AU`,O=this.projectedSolarOrbitPool[s];O.id=`orbit_${u.id}`,O.label=`${u.shortName} Orbit`,O.auLabel=B,O.screenX=Math.round(y),O.screenY=Math.round(P),O.colorCss=u.colorCss,O.isCapytorioPlanet=!!u.capytorioPlanetId,O.isOrbitalPlanet=!!u.orbitalPlanetId,this.activeSolarOrbitLabels.push(O),s++}return this.solarMapProjectionResult}raycastSolarSystemPlanet(e){if(!this.rootGroup.visible||this.solarMapBlend01<=.1||this.solarPlanetHitMeshes.length===0)return null;this.rootGroup.updateMatrixWorld(!0);const a=e.intersectObjects(this.solarPlanetHitMeshes,!1);if(a.length===0)return null;const i=a[0].object.userData;return i!=null&&i.solarPlanetId?{id:String(i.solarPlanetId),orbitalPlanetId:i.orbitalPlanetId,capytorioPlanetId:i.capytorioPlanetId,targetLogMeters:typeof i.targetLogMeters=="number"?i.targetLogMeters:7.11}:null}resetCelestialBackdropScale(){var e,a;this.backdropScaleApplied=1,this.celestialBackdropGroup.scale.setScalar(1),(a=(e=this.celestialStarMat)==null?void 0:e.uniforms)!=null&&a.uBaseSize&&(this.celestialStarMat.uniforms.uBaseSize.value=66)}setCelestialBackdropTransform(e,a){var o,r;const i=Number.isFinite(e)&&e>0?e:1;this.backdropScaleApplied=i,this.celestialBackdropGroup.position.copy(a),this.celestialBackdropGroup.scale.setScalar(i),(r=(o=this.celestialStarMat)==null?void 0:o.uniforms)!=null&&r.uBaseSize&&(this.celestialStarMat.uniforms.uBaseSize.value=66*i)}hide(){this.rootGroup.visible=!1,this.rootGroup.matrixWorldAutoUpdate=!1,this.celestialBackdropGroup.visible=!1,this.celestialBackdropGroup.matrixWorldAutoUpdate=!1,this.backdropScaleApplied!==1&&this.resetCelestialBackdropScale()}setOrbitTimeScale(e){this.orbitTimeScaleId=e}getOrbitTimeScale(){return this.orbitTimeScaleId}getBandById(e){return Mt.find(a=>a.id===e)||Mt[0]}applyProceduralConfig(e){var a,i,o,r,n;if(this.pendingProceduralBiome={...this.pendingProceduralBiome,...e},typeof e.bigBangSpeed=="number"&&(this.bigBangSpeedScale=Math.max(.2,Math.min(4,e.bigBangSpeed))),typeof e.fineStructureInverse=="number"&&Number.isFinite(e.fineStructureInverse)&&(this.fineStructureInverse=Math.max(60,Math.min(220,e.fineStructureInverse)),this.fineStructureRatio=137.036/this.fineStructureInverse,(i=(a=this.solarSunMat)==null?void 0:a.uniforms)!=null&&i.uAlphaRatio&&(this.solarSunMat.uniforms.uAlphaRatio.value=this.fineStructureRatio)),this.capyEarthRingMesh&&typeof e.ringSystemEnabled=="boolean"&&(this.capyEarthRingMesh.visible=e.ringSystemEnabled),this.planetaryRingMesh&&typeof e.ringSystemEnabled=="boolean"&&(this.planetaryRingMesh.visible=e.ringSystemEnabled),this.atmosphereRayleighMat&&typeof e.atmosphereColorHex=="number"){const c=(o=this.atmosphereRayleighMat.uniforms)==null?void 0:o.uRayleighColor;c&&c.value instanceof ue&&c.value.setHex(e.atmosphereColorHex)}for(const c of[this.capyEarthBodyMat,this.planetGlobeMat,...this.planetLodMats])c!=null&&c.uniforms&&(typeof e.oceanColorHex=="number"&&((r=c.uniforms.uOceanColor)==null?void 0:r.value)instanceof ue&&c.uniforms.uOceanColor.value.setHex(e.oceanColorHex),typeof e.landColorHex=="number"&&((n=c.uniforms.uLandColor)==null?void 0:n.value)instanceof ue&&c.uniforms.uLandColor.value.setHex(e.landColorHex));this.ecosystemMeadowMat&&typeof e.grassPrimaryHex=="number"&&this.ecosystemMeadowMat.color.setHex(e.grassPrimaryHex),this.ecosystemRiverMat&&typeof e.waterColorHex=="number"&&this.ecosystemRiverMat.color.setHex(e.waterColorHex)}uploadOrUpdateRgbaDataTexture(e,a,i,o,r){const n=Math.max(1,Math.round(i)),c=Math.max(1,Math.round(o)),p=n*c*4;if(a.byteLength<p)return e;if(!e||e.image.width!==n||e.image.height!==c){e&&e.dispose();const t=new Uint8Array(p);t.set(a.subarray(0,p));const u=new Fa(t,n,c,ka);return u.colorSpace=Da,u.flipY=!1,u.wrapS=r,u.wrapT=qt,u.minFilter=po,u.magFilter=oa,u.generateMipmaps=!0,u.needsUpdate=!0,u}return e.image.data.set(a.subarray(0,p)),e.needsUpdate=!0,e}applyPlanetUniformStyleToMaterial(e,a){var i,o,r,n;if(e!=null&&e.uniforms){if(e.uniforms.uForestKeepStrength&&(e.uniforms.uForestKeepStrength.value=a.isForestWorld?1:0),e.uniforms.uPolarIceStrength&&(e.uniforms.uPolarIceStrength.value=a.polarIceStrength),e.uniforms.uLavaEmissiveStrength&&(e.uniforms.uLavaEmissiveStrength.value=a.lavaEmissiveStrength),(o=(i=e.uniforms.uFallbackOceanColor)==null?void 0:i.value)!=null&&o.setHex){const c=a.id==="vulcanus"?15223308:a.id==="fulgora"?1970980:a.id==="gleba"?2510404:a.id==="aquilo"?731980:401472;e.uniforms.uFallbackOceanColor.value.setHex(c)}if((n=(r=e.uniforms.uFallbackLandColor)==null?void 0:r.value)!=null&&n.setHex){const c=a.id==="vulcanus"?3877926:a.id==="fulgora"?9129017:a.id==="gleba"?6061102:a.id==="aquilo"?12379125:2779698;e.uniforms.uFallbackLandColor.value.setHex(c)}}}hasCapytorioPlanetSurfaceMap(e){const a=this.capytorioPlanetBundles.get(e);return!!(a!=null&&a.equirectTex)}applyFocusedPlanetAtmosphereAndGlobeStyle(e){var r,n,c,p,h;const a=Nt(e),i=e==="earth",o=!i&&ga(e)?this.capytorioPlanetBundles.get(e)??null:null;this.nauvisPlanetTex=(o==null?void 0:o.equirectTex)??null,this.nauvisRegionalTex=(o==null?void 0:o.regionalTex)??null,this.nauvisRegionalSpanTiles=(o==null?void 0:o.regionalSpanTiles)??0,this.nauvisContinentalTex=(o==null?void 0:o.continentalTex)??null,this.nauvisContinentalSpanTiles=(o==null?void 0:o.continentalSpanTiles)??0,this.nauvisPlanetAvgColorHex=(o==null?void 0:o.avgColorHex)??a.colorHex,this.hasNauvisPlanetMap=!i&&(o==null?void 0:o.equirectTex)!==null&&(o==null?void 0:o.equirectTex)!==void 0,this.planetCapytorioPoint&&(this.planetCapytorioPoint.visible=!i),this.planetCapytorioBeacon&&(this.planetCapytorioBeacon.visible=!i),this.planetForestPoint&&(this.planetForestPoint.visible=i),this.planetForestBeacon&&(this.planetForestBeacon.visible=i);for(const s of[this.planetGlobeMat,...this.planetLodMats])this.applyPlanetUniformStyleToMaterial(s,a),this.syncNauvisPyramidUniformsOnMaterial(s,this.hasNauvisPlanetMap?1:0);(n=(r=this.planetRayleighMat)==null?void 0:r.uniforms)!=null&&n.uRayleigh&&this.planetRayleighMat.uniforms.uRayleigh.value.setRGB(a.atmoRayleighRgb[0],a.atmoRayleighRgb[1],a.atmoRayleighRgb[2]),(p=(c=this.planetCloudSphereMat)==null?void 0:c.uniforms)!=null&&p.uCloudTint&&this.planetCloudSphereMat.uniforms.uCloudTint.value.setRGB(a.cloudSunRgb[0],a.cloudSunRgb[1],a.cloudSunRgb[2]);for(let s=0;s<this.planetCloudPatchMats.length;s++){const t=this.planetCloudPatchMats[s];(h=t==null?void 0:t.uniforms)!=null&&h.uCloudTint&&t.uniforms.uCloudTint.value.setRGB(a.cloudSunRgb[0],a.cloudSunRgb[1],a.cloudSunRgb[2])}if(this.planetOrbitalGlint){S.setHex(this.nauvisPlanetAvgColorHex??a.colorHex),rt.setRGB(a.atmoRayleighRgb[0],a.atmoRayleighRgb[1],a.atmoRayleighRgb[2]),S.lerp(rt,.32);const s=this.planetOrbitalGlint.geometry.getAttribute("color");s&&s.count>0&&(s.setXYZ(0,S.r,S.g,S.b),s.needsUpdate=!0)}}getFocusedOrbitalPlanet(){return this.focusedOrbitalPlanetId}setFocusedOrbitalPlanet(e){this.focusedOrbitalPlanetId=e,this.applyFocusedPlanetAtmosphereAndGlobeStyle(e)}getFocusedCapytorioPlanet(){return ga(this.focusedOrbitalPlanetId)?this.focusedOrbitalPlanetId:"nauvis"}setFocusedCapytorioPlanet(e){this.setFocusedOrbitalPlanet(e)}setInterplanetarySolarFocus(e,a,i,o){this.interplanetaryFromPlanetId=e,this.interplanetaryToPlanetId=a,this.interplanetarySolarFocusT=Y.clamp(i,0,1),this.interplanetarySolarFocusActive=o}syncNauvisPyramidUniformsOnMaterial(e,a){e!=null&&e.uniforms&&(this.nauvisPlanetTex&&e.uniforms.uNauvisMap&&(e.uniforms.uNauvisMap.value=this.nauvisPlanetTex),typeof a=="number"&&e.uniforms.uNauvisBlend&&(e.uniforms.uNauvisBlend.value=a),e.uniforms.uNauvisContinentalSpan&&(e.uniforms.uNauvisContinentalSpan.value=this.nauvisContinentalTex?this.nauvisContinentalSpanTiles:0),this.nauvisContinentalTex&&e.uniforms.uNauvisContinentalMap&&(e.uniforms.uNauvisContinentalMap.value=this.nauvisContinentalTex),e.uniforms.uNauvisRegionalSpan&&(e.uniforms.uNauvisRegionalSpan.value=this.nauvisRegionalTex?this.nauvisRegionalSpanTiles:0),this.nauvisRegionalTex&&e.uniforms.uNauvisRegionalMap&&(e.uniforms.uNauvisRegionalMap.value=this.nauvisRegionalTex),this.nauvisDetailTexRef&&e.uniforms.uNauvisDetailMap&&(e.uniforms.uNauvisDetailMap.value=this.nauvisDetailTexRef,e.uniforms.uNauvisDetailCenter&&e.uniforms.uNauvisDetailCenter.value.set(this.nauvisDetailCenterX,this.nauvisDetailCenterZ),e.uniforms.uNauvisDetailSpan&&(e.uniforms.uNauvisDetailSpan.value=this.nauvisDetailSpanTiles)),e.uniforms.uAnchorTileOffset&&e.uniforms.uAnchorTileOffset.value.set(this.nauvisAnchorTileOffsetX,this.nauvisAnchorTileOffsetZ))}setCapytorioPlanetSurfaceMap(e,a,i,o,r,n){const c=Math.max(1,Math.round(a)),p=Math.max(1,Math.round(i)),h=c*p*4;if(e.byteLength<h)return;const s=n??(r==null?void 0:r.planetId)??"nauvis";let t=this.capytorioPlanetBundles.get(s);t||(t={equirectTex:null,regionalTex:null,regionalSpanTiles:0,continentalTex:null,continentalSpanTiles:0,avgColorHex:o},this.capytorioPlanetBundles.set(s,t)),t.equirectTex=this.uploadOrUpdateRgbaDataTexture(t.equirectTex,e,c,p,mo),t.avgColorHex=o,r!=null&&r.regionalRgba&&r.regionalSize&&r.regionalSpanTiles&&(t.regionalTex=this.uploadOrUpdateRgbaDataTexture(t.regionalTex,r.regionalRgba,r.regionalSize,r.regionalSize,qt),t.regionalSpanTiles=r.regionalSpanTiles),r!=null&&r.continentalRgba&&r.continentalSize&&r.continentalSpanTiles&&(t.continentalTex=this.uploadOrUpdateRgbaDataTexture(t.continentalTex,r.continentalRgba,r.continentalSize,r.continentalSize,qt),t.continentalSpanTiles=r.continentalSpanTiles);const u=this.solarPlanetMatsByCapytorioId.get(s)??null;u!=null&&u.uniforms&&(u.uniforms.uNauvisMap&&t.equirectTex&&(u.uniforms.uNauvisMap.value=t.equirectTex),u.uniforms.uNauvisBlend&&(u.uniforms.uNauvisBlend.value=1));const l=Za(s);S.setHex(o),rt.setRGB(l.atmoRayleighRgb[0],l.atmoRayleighRgb[1],l.atmoRayleighRgb[2]),S.lerp(rt,.35);const d=this.solarPlanetsByCapytorioId.get(s)??null,w=(d==null?void 0:d.glintPoint)??null;if(w){const f=w.geometry.getAttribute("color");f&&f.count>0&&(f.setXYZ(0,S.r,S.g,S.b),f.needsUpdate=!0)}s===this.focusedOrbitalPlanetId&&this.applyFocusedPlanetAtmosphereAndGlobeStyle(s)}setCapytorioDetailSurfaceTexture(e,a,i,o,r=0,n=0){this.nauvisDetailTexRef=e,this.nauvisDetailCenterX=a,this.nauvisDetailCenterZ=i,this.nauvisDetailSpanTiles=e?Math.max(0,o):0,this.nauvisAnchorTileOffsetX=r,this.nauvisAnchorTileOffsetZ=n,this.planetGlobeMat&&this.syncNauvisPyramidUniformsOnMaterial(this.planetGlobeMat);for(let c=0;c<this.planetLodMats.length;c++)this.syncNauvisPyramidUniformsOnMaterial(this.planetLodMats[c])}getNauvisPlanetSurfaceDebugState(){var a,i,o,r,n,c,p,h,s,t;let e=!!((a=this.planetCloudMesh)!=null&&a.visible);for(let u=0;u<this.planetCloudPatchMeshes.length;u++)(i=this.planetCloudPatchMeshes[u])!=null&&i.visible&&(e=!0);return{focusedPlanetId:this.focusedOrbitalPlanetId,bakedPlanetCount:this.capytorioPlanetBundles.size,hasMap:this.hasNauvisPlanetMap,width:((r=(o=this.nauvisPlanetTex)==null?void 0:o.image)==null?void 0:r.width)??0,height:((c=(n=this.nauvisPlanetTex)==null?void 0:n.image)==null?void 0:c.height)??0,avgColorHex:this.nauvisPlanetAvgColorHex,globeBlend:((s=(h=(p=this.planetGlobeMat)==null?void 0:p.uniforms)==null?void 0:h.uNauvisBlend)==null?void 0:s.value)??0,hasRegionalPyramid:this.nauvisRegionalTex!==null&&this.nauvisRegionalSpanTiles>0,hasContinentalPyramid:this.nauvisContinentalTex!==null&&this.nauvisContinentalSpanTiles>0,detailSpanTiles:this.nauvisDetailSpanTiles,planetSurfaceFocusBlend:this.lastPlanetSurfaceFocusBlend,planetCloudsVisible:e,planetRayleighVisible:!!((t=this.planetRayleighMesh)!=null&&t.visible)}}syncSpacePlatformMarkers(e,a){if(!this.solarEclipticGroup)return;if(e.length===0){this.spacePlatformInstanced&&(this.spacePlatformInstanced.count=0,this.spacePlatformInstanced.visible=!1);return}if(!this.spacePlatformInstanced){const n=new fo(1,0);n.scale(1.6,.42,1);const c=new $e({color:3718648});this.spacePlatformInstanced=new Be(n,c,16),this.spacePlatformInstanced.name="CapytorioSpacePlatformMarkers",this.spacePlatformInstanced.frustumCulled=!1,this.spacePlatformInstanced.count=0,this.solarEclipticGroup.add(this.spacePlatformInstanced)}const i=Math.min(16,e.length),o=this.spacePlatformDummyScratch;let r=0;for(let n=0;n<i;n++){const c=e[n],p=this.solarPlanetsByCapytorioId.get(c.locationPlanetId)??this.solarPlanetsByCapytorioId.get("nauvis")??this.capyEarthPlanet;if(!p)continue;const h=p.pivot.rotation.y,s=Math.cos(h),t=Math.sin(h),u=p.bodyMesh.position.x*s+p.bodyMesh.position.z*t,l=p.bodyMesh.position.y,d=-p.bodyMesh.position.x*t+p.bodyMesh.position.z*s;let w=u,f=l+.018,v=d,y=a*1.1+n*.9;if(c.inTransit&&c.destinationPlanetId){const x=this.solarPlanetsByCapytorioId.get(c.destinationPlanetId)??p,M=x.pivot.rotation.y,B=Math.cos(M),O=Math.sin(M),R=x.bodyMesh.position.x*B+x.bodyMesh.position.z*O,_=x.bodyMesh.position.y,N=-x.bodyMesh.position.x*O+x.bodyMesh.position.z*B,C=Math.max(0,Math.min(1,c.transitProgress01)),A=R-u,Z=N-d,ae=Math.hypot(A,Z)||1,F=Math.sin(C*Math.PI)*.12*ae,j=-Z/ae,g=A/ae;w=u+A*C+j*F,f=l+(_-l)*C+.03,v=d+Z*C+g*F,y=Math.atan2(A,Z)}else{const x=Math.max(.055,p.bodyMesh.scale.x*2.15+n%4*.014),M=a*.85+(c.orbitPhaseRad??n*1.37);w=u+Math.cos(M)*x,v=d+Math.sin(M)*x,y=-M}const P=Math.max(.025,p.bodyMesh.scale.x*.45);o.position.set(w,f,v),o.rotation.set(0,y,0),o.scale.set(P,P,P),o.updateMatrix(),this.spacePlatformInstanced.setMatrixAt(r++,o.matrix)}this.spacePlatformInstanced.count=r,this.spacePlatformInstanced.visible=r>0,r>0&&(this.spacePlatformInstanced.instanceMatrix.needsUpdate=!0)}dispose(){var e,a,i;this.disposed=!0,this.forestDiorama=null,this.markerAnchors.length=0,this.activeProjectedMarkers.length=0,this.activeSolarPlanets.length=0,this.activeSolarOrbitLabels.length=0,this.solarPlanetHitMeshes.length=0,this.woodlandCapys.length=0,this.solarPlanets.length=0,this.solarPlanetsByOrbitalId.clear(),this.solarPlanetsByCapytorioId.clear(),this.solarPlanetMatsByCapytorioId.clear(),this.planetCapytorioPoint=null,this.planetCapytorioBeacon=null,this.planetForestPoint=null,this.planetForestBeacon=null,this.spacePlatformInstanced=null,this.planetLodMats.length=0,this.planetCloudPatchMeshes.length=0,this.planetCloudPatchMats.length=0,this.celestialBackdropMats.length=0,this.chromatinBridgeMats.length=0,this.chromatinBridgeGroup=null,this.cellNucleusMesh=null,this.cellNucleusMat=null,this.layers.length=0,Ht(this.forestGroveGroup),Ht(this.celestialBackdropGroup),Ht(this.rootGroup);for(const o of this.capytorioPlanetBundles.values())(e=o.equirectTex)==null||e.dispose(),(a=o.regionalTex)==null||a.dispose(),(i=o.continentalTex)==null||i.dispose();this.capytorioPlanetBundles.clear(),this.nauvisPlanetTex=null,this.nauvisRegionalTex=null,this.nauvisContinentalTex=null,this.nauvisDetailTexRef=null,this.nauvisRegionalSpanTiles=0,this.nauvisContinentalSpanTiles=0,this.nauvisDetailSpanTiles=0,this.hasNauvisPlanetMap=!1,this.nauvisPlanetAvgColorHex=null,this.glowWarmTex&&(this.glowWarmTex.userData.sharedAsset=!1,this.glowWarmTex.dispose(),this.glowWarmTex=null),this.glowCoolTex&&(this.glowCoolTex.userData.sharedAsset=!1,this.glowCoolTex.dispose(),this.glowCoolTex=null),this.layersBuilt=!1,this.groveBuilt=!1}}export{Ro as S,Oo as c};
