const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./ForestMicroDioramaBuilder-nrEHF25k.js","./capy-shared-core-ZEL4yuip.js","./vendor-three-ChtYrUSH.js"])))=>i.map(i=>d[i]);
var Qa=Object.defineProperty;var Ja=(z,e,o)=>e in z?Qa(z,e,{enumerable:!0,configurable:!0,writable:!0,value:o}):z[e]=o;var M=(z,e,o)=>Ja(z,typeof e!="symbol"?e+"":e,o);import{_ as eo}from"./vendor-react-WoU0HMwQ.js";import{aA as xa,aB as to,aC as bt,aD as $,aE as Sa,aF as Pa,t as Wt,aG as ao,aH as oo,aI as so,aJ as io}from"./capy-shared-core-ZEL4yuip.js";import{i as ht,f as no,g as Ht,h as Ut,H as Xe,j as pt,k as ro,l as lo,S as za,m as _a,F as Na,n as Wa}from"./capy-world-renderer-ClcYjjtP.js";import{e as Ce,X as he,aC as ct,s as Z,u as ke,B as Ha,m as E,l as fe,g as Ca,aD as co,D as Ua,R as Ea,f as Va,L as sa,G as le,O as ue,r as uo,S as ho,h as se,i as B,Z as be,aE as Et,as as Vt,d as ye,M as H,av as Re,au as Te,$ as ze,aF as po,J as dt,q as Ke,v as Mt,j as re,I as Be,F as Qe,o as jt,p as Je,H as qt,y as mo,aq as fo,ar as vo,Q as ja,C as Xt,a as yo,b as go,ag as bo,z as Mo}from"./vendor-three-ChtYrUSH.js";const Ie=`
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
`;function Oe(z,e){const o=Z.clamp(z,2e3,4e4)/100;let a,n,r;return o<=66?(a=255,n=99.4708025861*Math.log(o)-161.1195681661,r=o<=19?0:138.5177312231*Math.log(o-10)-305.0447927307):(a=329.698727446*Math.pow(o-60,-.1332047592),n=288.1221695283*Math.pow(o-60,-.0755148492),r=255),e.setRGB(Z.clamp(a/255,0,1),Z.clamp(n/255,0,1),Z.clamp(r/255,0,1)),e}function De(z={}){const{baseSize:e=16,minPixelSize:o=1.8,maxPixelSize:a=44,diffractionStrength:n=.55,opacity:r=1,additive:i=!0}=z;return new Ce({transparent:!0,depthWrite:!1,blending:i?he:ct,uniforms:{uBaseSize:{value:e},uMinPx:{value:o},uMaxPx:{value:a},uDiffraction:{value:n},uOpacity:{value:r},uTime:{value:0}},vertexShader:`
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
    `})}function wt(z=.92){return new Ce({transparent:!0,depthWrite:!1,blending:he,uniforms:{uOpacity:{value:z}},vertexShader:`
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
    `})}function xt(z){const{seedOffset:e=0,hubblePaletteMix:o=.35,opacity:a=.88,isInnerCore:n=!1}=z;return new Ce({transparent:!0,depthWrite:!1,side:ke,blending:ct,uniforms:{uTime:{value:0},uSeed:{value:e},uHubbleMix:{value:o},uOpacity:{value:a},uInnerCore:{value:n?1:0}},vertexShader:`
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
      ${Ie}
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
    `})}function Aa(z){const{seed:e=1,hubblePaletteMix:o=.45,opacity:a=.96}=z;return new Ce({transparent:!0,depthWrite:!1,side:ke,blending:ct,uniforms:{uTime:{value:0},uSeed:{value:e},uHubbleMix:{value:o},uOpacity:{value:a}},vertexShader:`
      varying vec2 vUv;
      varying vec3 vLocalPos;

      void main() {
        vUv = uv;
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${Ie}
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
    `})}function wo(z){const{arms:e=2,opacity:o=.94,morphology:a="spiral"}=z,n=a==="barred_spiral"?1:a==="elliptical"?2:a==="irregular"?3:0;return new Ce({transparent:!0,depthWrite:!1,side:ke,blending:ct,uniforms:{uArms:{value:e},uOpacity:{value:o},uTime:{value:0},uMorphology:{value:n}},vertexShader:`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${Ie}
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
    `})}function Yt(z=.55){return new Ce({transparent:!0,depthWrite:!1,side:ke,blending:he,uniforms:{uOpacity:{value:z},uTime:{value:0}},vertexShader:`
      varying vec2 vUv;
      varying vec3 vPos;
      void main() {
        vUv = uv;
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${Ie}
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
    `})}function Ga(z=.82){return new Ce({transparent:!0,depthWrite:!1,side:Ha,uniforms:{uOpacity:{value:z},uTime:{value:0}},vertexShader:`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${Ie}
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
    `})}function xo(){return new Ce({transparent:!0,depthWrite:!0,uniforms:{uTime:{value:0},uOpacity:{value:1},uAlphaRatio:{value:1}},vertexShader:`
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
      ${Ie}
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
    `})}let Zt=null;function So(){if(!Zt){const z=new Uint8Array([128,128,128,255]),e=new Ua(z,1,1,Ea);e.colorSpace=Va,e.minFilter=sa,e.magFilter=sa,e.needsUpdate=!0,Zt=e}return Zt}function $t(z,e){const o=((e==null?void 0:e.sanctuaryDir)??new E(.6188,.3827,.6867)).clone().normalize(),a=((e==null?void 0:e.forestDir)??new E(-.6188,.3827,-.6867)).clone().normalize(),n=((e==null?void 0:e.anchorEast)??new E(Math.cos(42*Math.PI/180),0,-Math.sin(42*Math.PI/180))).clone().normalize(),r=((e==null?void 0:e.anchorSouth)??new E().crossVectors(n,o)).clone().normalize(),i=So();return new Ce({transparent:!0,depthWrite:!0,uniforms:{uSunDir:{value:z.clone().normalize()},uTime:{value:0},uOpacity:{value:1},uUseSphereDirAttr:{value:e!=null&&e.useSphereDirAttr?1:0},uDetailScale:{value:0},uSanctuaryDir:{value:o},uForestDir:{value:a},uAnchorEast:{value:n},uAnchorSouth:{value:r},uPlanetTilesPerRad:{value:(e==null?void 0:e.planetTilesPerRad)??11926633e-1},uAnchorTileOffset:{value:new Ca(0,0)},uNauvisMap:{value:i},uNauvisBlend:{value:0},uNauvisContinentalMap:{value:i},uNauvisContinentalSpan:{value:0},uNauvisRegionalMap:{value:i},uNauvisRegionalSpan:{value:0},uNauvisDetailMap:{value:i},uNauvisDetailCenter:{value:new Ca(0,0)},uNauvisDetailSpan:{value:0},uForestKeepStrength:{value:1},uPolarIceStrength:{value:1},uLavaEmissiveStrength:{value:0},uSurfaceHandoffBlend:{value:0},uHazeStrength:{value:0},uHazeColor:{value:new fe(8964594)},uSurfaceDaylightGain:{value:1.08}},toneMapped:!0,vertexShader:`
      ${e!=null&&e.useSphereDirAttr?"attribute vec3 aSphereDir;":""}
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vObjPos = ${e!=null&&e.useSphereDirAttr?"normalize(aSphereDir)":"normalize(position)"};
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,fragmentShader:`
      ${Ie}
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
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
        float surfaceNdl = mix(0.84, 1.04, clamp(dot(baseN, normalize(sDir * 0.75 + L * 0.25)), 0.0, 1.0));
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
    `})}function La(z,e){const o=((e==null?void 0:e.sanctuaryDir)??new E(.6188,.3827,.6867)).clone().normalize();return new Ce({transparent:!0,depthWrite:!1,side:e!=null&&e.doubleSide?ke:co,uniforms:{uSunDir:{value:z.clone().normalize()},uTime:{value:0},uOpacity:{value:.88},uUseSphereDirAttr:{value:e!=null&&e.useSphereDirAttr?1:0},uDetailScale:{value:0},uCloudClear:{value:0},uSanctuaryDir:{value:o},uCloudTint:{value:new fe(1,.99,.97)}},vertexShader:`
      ${e!=null&&e.useSphereDirAttr?"attribute vec3 aSphereDir;":""}
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;

      void main() {
        vObjPos = ${e!=null&&e.useSphereDirAttr?"normalize(aSphereDir)":"normalize(position)"};
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${Ie}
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
    `})}function Ba(z){const{sunDir:e,rayleighColor:o=new fe(.18,.54,1),intensity:a=1.35}=z;return new Ce({transparent:!0,depthWrite:!1,side:Ha,blending:he,uniforms:{uSunDir:{value:e.clone().normalize()},uRayleigh:{value:o},uIntensity:{value:a},uOpacity:{value:1}},vertexShader:`
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,fragmentShader:`
      ${Ie}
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
    `})}function Kt(z){const{sunDir:e,baseColorHex:o=9141876,highlandColorHex:a=13358561}=z;return new Ce({transparent:!0,depthWrite:!0,uniforms:{uSunDir:{value:e.clone().normalize()},uBaseCol:{value:new fe(o)},uHighCol:{value:new fe(a)},uOpacity:{value:1}},vertexShader:`
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;

      void main() {
        vObjPos = normalize(position);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${Ie}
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
    `})}function Po(z){return new Ce({transparent:!0,depthWrite:!0,uniforms:{uSunDir:{value:z.clone().normalize()},uTime:{value:0},uOpacity:{value:1}},vertexShader:`
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;

      void main() {
        vObjPos = normalize(position);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${Ie}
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
    `})}function Qt(z){const{innerRadius:e,outerRadius:o,planetRadius:a,sunDir:n}=z;return new Ce({transparent:!0,depthWrite:!1,side:ke,uniforms:{uInner:{value:e},uOuter:{value:o},uPlanetR:{value:a},uSunDir:{value:n.clone().normalize()},uOpacity:{value:.92}},vertexShader:`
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
      ${Ie}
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
    `})}function Ra(z){const{isHomeUniverse:e=!1,opacity:o=.88}=z;return new Ce({transparent:!0,depthWrite:!1,side:ke,blending:ct,uniforms:{uIsHomeUniverse:{value:e?1:0},uOpacity:{value:o},uTime:{value:0}},vertexShader:`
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
      ${Ie}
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
    `})}function Co(z){const{opacity:e=.82}=z||{};return new Ce({transparent:!0,depthWrite:!1,side:ke,blending:ct,uniforms:{uOpacity:{value:e},uTime:{value:0}},vertexShader:`
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${Ie}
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
    `})}const Ta=12,Jt=16,Oa=7.1,ea=9,Da=9.65,Ia=.04365,ka=5,Fa=.032,D=new ue,S=new fe,lt=new fe,te=new E,et=new E,de=new E,Ue=new E,oe=new E,mt=new E(0,1,0),xe=new E(.82,.28,.5).normalize(),ta=za*(Math.PI/180),St=_a*(Math.PI/180),_e=new E(Math.cos(ta)*Math.sin(St),Math.sin(ta),Math.cos(ta)*Math.cos(St)).normalize(),aa=Na*(Math.PI/180),Pt=Wa*(Math.PI/180),tt=new E(Math.cos(aa)*Math.sin(Pt),Math.sin(aa),Math.cos(aa)*Math.cos(Pt)).normalize(),ia=new E(Math.cos(St),0,-Math.sin(St)).normalize(),qa=new E().crossVectors(ia,_e).normalize(),Xa=new E(Math.cos(Pt),0,-Math.sin(Pt)).normalize(),Ao=new E().crossVectors(Xa,tt).normalize();function Ya(z,e,o){const a=new Mo().set(z.x,z.y,z.z,0,e.x,e.y,e.z,0,o.x,o.y,o.z,0,0,0,0,1);return new ja().setFromRotationMatrix(a)}const Go=new ja,Lo=Ya(ia,_e,qa),Bo=Ya(Xa,tt,Ao),oa={focusBlend:0,navActiveWeight:0};function m(z){const e=Math.sin(z*12.9898+78.233)*43758.5453;return e-Math.floor(e)}function Q(z,e,o){const a=Z.clamp((o-z)/(e-z),0,1);return a*a*(3-2*a)}function ko(z){if(z>=28)return 0;if(z<=23.4)return 13.8;const e=Z.clamp((28-z)/(28-23.4),0,1);return+(13.8*Math.pow(e,1.35)).toFixed(2)}class Fo{constructor(e=!1){M(this,"rootGroup",new le);M(this,"forestGroveGroup",new le);M(this,"celestialBackdropGroup",new le);M(this,"isSoftwareGl");M(this,"layers",[]);M(this,"woodlandCapys",[]);M(this,"markerAnchors",[]);M(this,"projectedMarkerPool",[]);M(this,"activeProjectedMarkers",[]);M(this,"projectedSolarPlanetPool",[]);M(this,"activeSolarPlanets",[]);M(this,"projectedSolarOrbitPool",[]);M(this,"activeSolarOrbitLabels",[]);M(this,"solarPlanetHitMeshes",[]);M(this,"solarMapBlend01",0);M(this,"celestialBackdropMats",[]);M(this,"glowWarmTex",null);M(this,"glowCoolTex",null);M(this,"nextWarmLayerIdx",0);M(this,"elapsed",0);M(this,"lastGammaApplied",-1);M(this,"photonElectricPositions",null);M(this,"photonMagneticPositions",null);M(this,"photonElectricLine",null);M(this,"photonMagneticLine",null);M(this,"photonVectorGroup",null);M(this,"solarPlanets",[]);M(this,"solarPlanetsByCapytorioId",new Map);M(this,"solarPlanetMatsByCapytorioId",new Map);M(this,"focusedCapytorioPlanetId","nauvis");M(this,"interplanetaryFromPlanetId","nauvis");M(this,"interplanetaryToPlanetId","nauvis");M(this,"interplanetarySolarFocusT",1);M(this,"interplanetarySolarFocusActive",!1);M(this,"solarFocusContainer",null);M(this,"solarEclipticGroup",null);M(this,"capyEarthPlanet",null);M(this,"solarSunMesh",null);M(this,"solarCoronaSprite",null);M(this,"sunStarBeacon",null);M(this,"solarBeltPoints",null);M(this,"solarBeltBaseAu",null);M(this,"solarOortPoints",null);M(this,"orbitTimeScaleId","1_orbit_min");M(this,"spacePlatformInstanced",null);M(this,"spacePlatformDummyScratch",new ue);M(this,"multiverseHomeBubbleMesh",null);M(this,"multiverseHomeBubbleMat",null);M(this,"atomicOrbitalsWaveHalo",null);M(this,"singleElectronHalo",null);M(this,"singlePhotonCore",null);M(this,"spiralGalaxyTiltGroup",null);M(this,"spiralGalaxySpinGroup",null);M(this,"spiralGalaxyDiscMesh",null);M(this,"spiralGalaxyBulgeHalo",null);M(this,"spiralGalaxyArmRibbons",[]);M(this,"lastGalaxyFocusBlend",0);M(this,"planetarySystemGroup",null);M(this,"planetaryMoonMesh",null);M(this,"planetaryMoonPivot",null);M(this,"planetaryMinimoonPivot",null);M(this,"planetaryRingMesh",null);M(this,"planetSurfaceAlignGroup",null);M(this,"planetGlobeContainer",null);M(this,"planetSurfaceAnchorGroup",null);M(this,"planetGlobeMesh",null);M(this,"planetGlobeMat",null);M(this,"planetCloudMesh",null);M(this,"planetCloudSphereMat",null);M(this,"planetRayleighMesh",null);M(this,"planetRayleighMat",null);M(this,"planetOrbitalGlint",null);M(this,"planetLod1Mesh",null);M(this,"planetLod2Mesh",null);M(this,"planetLod3Mesh",null);M(this,"planetLodMats",[]);M(this,"planetCloudPatchMeshes",[]);M(this,"planetCloudPatchMats",[]);M(this,"capytorioPlanetBundles",new Map);M(this,"nauvisPlanetTex",null);M(this,"nauvisRegionalTex",null);M(this,"nauvisRegionalSpanTiles",0);M(this,"nauvisContinentalTex",null);M(this,"nauvisContinentalSpanTiles",0);M(this,"nauvisDetailTexRef",null);M(this,"nauvisDetailCenterX",0);M(this,"nauvisDetailCenterZ",0);M(this,"nauvisDetailSpanTiles",0);M(this,"nauvisAnchorTileOffsetX",0);M(this,"nauvisAnchorTileOffsetZ",0);M(this,"nauvisPlanetAvgColorHex",null);M(this,"hasNauvisPlanetMap",!1);M(this,"atomicNuclearClusterGroup",null);M(this,"nucleonMeshes",[]);M(this,"quarkMeshes",[]);M(this,"electronMarkers",[]);M(this,"planckFoamGridGeo",null);M(this,"planckFoamBaseZ",null);M(this,"layersBuilt",!1);M(this,"groveBuilt",!1);M(this,"bigBangSpeedScale",1);M(this,"fineStructureInverse",137.036);M(this,"fineStructureRatio",1);M(this,"atomicCloudPoints",null);M(this,"singleElectronTorus",null);M(this,"solarSunMat",null);M(this,"capyEarthRingMesh",null);M(this,"capyEarthBodyMat",null);M(this,"atmosphereRayleighMat",null);M(this,"atmosphereCloudMats",[]);M(this,"ecosystemMeadowMat",null);M(this,"ecosystemRiverMat",null);M(this,"cellNucleusMesh",null);M(this,"cellNucleusMat",null);M(this,"chromatinBridgeGroup",null);M(this,"chromatinBridgeMats",[]);M(this,"galaxyMorphology","spiral");M(this,"spiralGalaxyDiscMat",null);M(this,"forestDiorama",null);M(this,"activeForestSpecimenId",xa());M(this,"celestialStarPoints",null);M(this,"celestialStarMat",null);M(this,"quantumFieldPoints",null);M(this,"quantumFieldMat",null);M(this,"pendingProceduralBiome",null);M(this,"woodlandElapsed",0);this.isSoftwareGl=e,this.rootGroup.name="SeamlessUniverseSimulatorRoot",this.rootGroup.visible=!1,this.rootGroup.matrixWorldAutoUpdate=!1,this.rootGroup.userData.ignoreCameraFade=!0,ht(this.rootGroup),this.celestialBackdropGroup.name="DeepSkyCelestialBackdrop",this.celestialBackdropGroup.visible=!1,this.celestialBackdropGroup.matrixWorldAutoUpdate=!1,this.celestialBackdropGroup.userData.ignoreCameraFade=!0,ht(this.celestialBackdropGroup),this.forestGroveGroup.name="WoodlandCapybaraForestGrove",this.forestGroveGroup.visible=!1,this.forestGroveGroup.matrixWorldAutoUpdate=!1,this.forestGroveGroup.userData.ignoreCameraFade=!0,ht(this.forestGroveGroup);for(let o=0;o<Ta;o++)this.projectedMarkerPool.push({id:"",label:"",sublabel:"",screenX:0,screenY:0,colorCss:"#38bdf8",targetLogMeters:0,isSubPixel:!1});for(let o=0;o<Jt;o++)this.projectedSolarPlanetPool.push({id:"",label:"",sublabel:"",screenX:0,screenY:0,colorCss:"#38bdf8",targetLogMeters:0,isSubPixel:!1}),this.projectedSolarOrbitPool.push({id:"",label:"",auLabel:"",screenX:0,screenY:0,colorCss:"#94a3b8",isCapytorioPlanet:!1})}getActiveForestSpecimenSpec(){return to(this.activeForestSpecimenId)}rerollForestSpecimen(e){return this.activeForestSpecimenId=e??xa(Math.random,this.activeForestSpecimenId),this.forestDiorama&&this.forestDiorama.setActiveSpecimen(this.activeForestSpecimenId),this.getActiveForestSpecimenSpec()}setGalaxyMorphology(e){var o;if(this.galaxyMorphology=e,this.spiralGalaxyDiscMat&&((o=this.spiralGalaxyDiscMat.uniforms)!=null&&o.uMorphology)){const a=e==="barred_spiral"?1:e==="elliptical"?2:e==="irregular"?3:0;this.spiralGalaxyDiscMat.uniforms.uMorphology.value=a}}getGalaxyMorphology(){return this.galaxyMorphology}getSpiralArmNavigationState(e){const o=this.lastGalaxyFocusBlend,a=Math.cos(Xe)*pt,n=-Math.sin(Xe)*pt,r=this.spiralGalaxySpinGroup?this.spiralGalaxySpinGroup.rotation.y:0,i=Math.cos(r),c=Math.sin(r);return e.set(a*i+n*c,0,-a*c+n*i),this.spiralGalaxyTiltGroup&&e.applyQuaternion(this.spiralGalaxyTiltGroup.quaternion),e.lengthSq()>1e-6?e.normalize():e.set(.35,.25,-.9).normalize(),oa.focusBlend=o,oa.navActiveWeight=Math.sin(Math.PI*Z.clamp(o,0,1)),oa}getSharedSunDir(){return xe}ensureWoodlandGroveBuilt(){this.groveBuilt||(this.groveBuilt=!0,this.buildWoodlandCapybaraGrove())}ensureLayersBuilt(){this.layersBuilt||(this.layersBuilt=!0,this.buildCelestialStarBackdrop(),this.buildAllScaleLayers())}warmNextPendingLayer(){for(this.layersBuilt||this.ensureLayersBuilt();this.nextWarmLayerIdx<this.layers.length;){const e=this.layers[this.nextWarmLayerIdx++];if(!e.populated)return this.populateScaleLayer(e),this.nextWarmLayerIdx<this.layers.length}return!1}createSoftRadialTexture(e,o,a="rgba(0,0,0,0)"){const n=this.isSoftwareGl?64:128,r=document.createElement("canvas");r.width=n,r.height=n;const i=r.getContext("2d");if(i){const d=n*.5,h=i.createRadialGradient(d,d,0,d,d,d);h.addColorStop(0,e),h.addColorStop(.28,o),h.addColorStop(1,a),i.fillStyle=h,i.fillRect(0,0,n,n)}const c=new uo(r);return c.colorSpace=ho,c}createSinglePointGlint(e,o=9,a=.35){const n=new se,r=new Float32Array([0,0,0]);S.setHex(e);const i=new Float32Array([S.r,S.g,S.b]),c=new Float32Array([1]),d=new Float32Array([.92]);n.setAttribute("position",new B(r,3)),n.setAttribute("color",new B(i,3)),n.setAttribute("aScale",new B(c,1)),n.setAttribute("aLuminosity",new B(d,1));const h=De({baseSize:o,minPixelSize:2.6,maxPixelSize:22,diffractionStrength:a,opacity:.95}),s=new be(n,h);return s.frustumCulled=!1,s}createOrbitHairline(e,o,a,n=96){const r=n+1,i=new Float32Array(r*3),c=new Float32Array(r*3),d=Math.sqrt(Math.max(.1,1-o*o));for(let t=0;t<=n;t++){const u=t/n*Math.PI*2,l=Math.cos(u)-o,p=Math.sin(u)*d;i[t*3]=l,i[t*3+1]=0,i[t*3+2]=p,c[t*3]=l*e,c[t*3+1]=0,c[t*3+2]=p*e}const h=new se;h.setAttribute("position",new B(c,3));const s=new Et(h,new Vt({color:a,transparent:!0,opacity:.34,depthWrite:!1}));return s.visible=!1,{line:s,unitCoords:i}}registerMarkerAnchor(e){this.markerAnchors.push(e)}buildCelestialStarBackdrop(){const e=this.isSoftwareGl?900:2800,o=new Float32Array(e*3),a=new Float32Array(e*3),n=new Float32Array(e),r=new Float32Array(e);for(let v=0;v<e;v++){const y=v%20<11,P=m(v*7+1)*Math.PI*2;let x;if(y){const ae=(m(v*7+2)+m(v*7+3)-1)*.24;x=Z.clamp(ae,-.99,.99)}else x=2*m(v*7+2)-1;const b=Math.sqrt(Math.max(0,1-x*x)),L=880+m(v*7+4)*80,R=L*b*Math.cos(P),T=L*x,_=L*b*Math.sin(P),N=1.08;o[v*3]=R,o[v*3+1]=T*Math.cos(N)-_*Math.sin(N),o[v*3+2]=T*Math.sin(N)+_*Math.cos(N);const C=m(v*7+5),A=C<.58?3100+C*3600:C<.88?5400+(C-.58)*12e3:11e3+(C-.88)*14e4;Oe(A,S),a[v*3]=S.r,a[v*3+1]=S.g,a[v*3+2]=S.b;const Y=Math.pow(m(v*7+6),3.2);n[v]=.55+Y*2.6,r[v]=.25+Y*.75}const i=new se;i.setAttribute("position",new B(o,3)),i.setAttribute("color",new B(a,3)),i.setAttribute("aScale",new B(n,1)),i.setAttribute("aLuminosity",new B(r,1));const c=De({baseSize:66,minPixelSize:1.9,maxPixelSize:18,diffractionStrength:.62,opacity:1}),d=new be(i,c);d.frustumCulled=!1,this.celestialStarPoints=d,this.celestialStarMat=c,this.celestialBackdropGroup.add(d);const h=this.isSoftwareGl?90:180,s=new Float32Array(h*3),t=new Float32Array(h*3),u=new Float32Array(h),l=new Float32Array(h);for(let v=0;v<h;v++){const y=460+m(v*5+1)*380,P=Math.acos(2*m(v*5+2)-1),x=m(v*5+3)*Math.PI*2;s[v*3]=y*Math.sin(P)*Math.cos(x),s[v*3+1]=y*Math.cos(P),s[v*3+2]=y*Math.sin(P)*Math.sin(x);const b=m(v*5+4);S.setHSL(b<.45?.54:b<.8?.76:.13,.85,.65),t[v*3]=S.r,t[v*3+1]=S.g,t[v*3+2]=S.b,u[v]=.65+m(v*5+5)*1.45,l[v]=.25+m(v*7+1)*.45}const p=new se;p.setAttribute("position",new B(s,3)),p.setAttribute("color",new B(t,3)),p.setAttribute("aScale",new B(u,1)),p.setAttribute("aLuminosity",new B(l,1));const w=De({baseSize:48,minPixelSize:1.5,maxPixelSize:12,diffractionStrength:0,opacity:.45}),f=new be(p,w);f.frustumCulled=!1,f.visible=!1,this.quantumFieldPoints=f,this.quantumFieldMat=w,this.celestialBackdropGroup.add(f),this.celestialBackdropMats=this.collectLayerMaterials(this.celestialBackdropGroup)}buildAllScaleLayers(){this.glowWarmTex=this.createSoftRadialTexture("rgba(255,252,235,1)","rgba(251,191,36,0.42)"),this.glowWarmTex.userData.sharedAsset=!0,this.glowCoolTex=this.createSoftRadialTexture("rgba(235,248,255,1)","rgba(56,189,248,0.38)"),this.glowCoolTex.userData.sharedAsset=!0;for(let e=0;e<bt.length;e++){const o=bt[e],a=new le;a.name=`ScaleLayer_${o.id}`,a.visible=!1,a.matrixWorldAutoUpdate=!1,a.userData.ignoreCameraFade=!0,ht(a),this.rootGroup.add(a),this.layers.push({index:e,spec:o,group:a,materials:[],populated:!1})}}populateScaleLayer(e){if(e.populated)return;e.populated=!0,this.glowWarmTex||(this.glowWarmTex=this.createSoftRadialTexture("rgba(255,252,235,1)","rgba(251,191,36,0.42)"),this.glowWarmTex.userData.sharedAsset=!0),this.glowCoolTex||(this.glowCoolTex=this.createSoftRadialTexture("rgba(235,248,255,1)","rgba(56,189,248,0.38)"),this.glowCoolTex.userData.sharedAsset=!0);const o=this.glowWarmTex,a=this.glowCoolTex,{spec:n,group:r}=e;let i;switch(n.id){case"multiverse":i=this.populateMultiverseLayer(r,o);break;case"big_bang":i=this.populateBigBangLayer(r,o);break;case"universe":i=this.populateUniverseManifoldLayer(r);break;case"observable":i=this.populateObservableUniverseLayer(r);break;case"cosmic_web":i=this.populateCosmicWebLayer(r);break;case"filament":i=this.populateFilamentLayer(r);break;case"supercluster":i=this.populateSuperclusterLayer(r,o);break;case"cluster":i=this.populateClusterLayer(r,a);break;case"galaxy":i=this.populateGalaxyLayer(r,o);break;case"spiral_arms":i=this.populateSpiralArmsLayer(r,a);break;case"nebulas":i=this.populateNebulaLayer(r,a);break;case"stellar_systems":i=this.populateSolarSystemLayer(r,o);break;case"planetary_system":i=this.populatePlanetarySystemLayer(r);break;case"planet":i=this.populatePlanetGlobeLayer(r);break;case"atmosphere":i=this.populateAtmosphereLayer(r);break;case"land_masses":i=this.populateLandMassesLayer(r);break;case"ecosystems":i=this.populateEcosystemsLayer(r);break;case"capybara_forest":i=this.populateForestCanopyMotesLayer(r,o);break;case"leaf_fur_micro":i=this.populateLeafAndFurMicroLayer(e,r,o);break;case"biological_cells":i=this.populateBiologicalCellsLayer(r);break;case"dna_molecules":i=this.populateDnaHelixLayer(r,a);break;case"atomic_orbitals":i=this.populateAtomicOrbitalsLayer(r,a);break;case"atomic_nucleus":i=this.populateAtomicNucleusLayer(r,o);break;case"quarks_gluons":i=this.populateQuarksGluonsLayer(r,o);break;case"single_electron":i=this.populateSingleElectronLayer(r,a);break;case"single_photon":i=this.populateSinglePhotonLayer(r,o);break;case"planck_quantum_foam":i=this.populatePlanckQuantumFoamLayer(r,a);break}e.materials=this.collectLayerMaterials(r),e.tickFn=i,this.pendingProceduralBiome&&this.applyProceduralConfig(this.pendingProceduralBiome),n.id==="galaxy"&&this.galaxyMorphology!=="spiral"&&this.setGalaxyMorphology(this.galaxyMorphology),n.id==="leaf_fur_micro"&&this.forestDiorama&&this.forestDiorama.setActiveSpecimen(this.activeForestSpecimenId)}collectLayerMaterials(e){const o=[],a=new Set;return e.traverse(n=>{var c,d,h;n.userData.ignoreCameraFade=!0;const r=n;if(!r.material)return;const i=Array.isArray(r.material)?r.material:[r.material];for(let s=0;s<i.length;s++){const t=i[s];if(!t||a.has(t))continue;a.add(t),t.transparent=!0;const u=t,l=(c=u.uniforms)==null?void 0:c.uOpacity,p=(d=u.uniforms)==null?void 0:d.uTime,w=(h=u.uniforms)==null?void 0:h.uHubbleMix,f=l?Number(l.value):t.opacity!==void 0?t.opacity:1;o.push({mat:t,baseOpacity:f,defaultDepthWrite:t.depthWrite,shaderOpacityUniform:l,shaderTimeUniform:p,shaderHubbleUniform:w})}}),o}populateMultiverseLayer(e,o){const a=new ye(9.8,this.isSoftwareGl?32:56,this.isSoftwareGl?24:40),n=Ra({isHomeUniverse:!0,opacity:.94}),r=new H(a,n);this.multiverseHomeBubbleMesh=r,this.multiverseHomeBubbleMat=n,e.add(r);const i=new Re(new Te({map:o,color:12616956,blending:he,depthWrite:!1,opacity:.78}));i.scale.setScalar(24),e.add(i);const c=this.isSoftwareGl?8:16,d=Ra({isHomeUniverse:!1,opacity:.72});for(let f=0;f<c;f++){const v=2.4+m(f*7+1)*4.6,y=18+m(f*7+2)*22,P=Math.acos(2*m(f*7+3)-1),x=m(f*7+4)*Math.PI*2,b=y*Math.sin(P)*Math.cos(x),L=y*Math.cos(P)*.72,R=y*Math.sin(P)*Math.sin(x),T=new H(new ye(v,this.isSoftwareGl?18:28,16),d);T.position.set(b,L,R),e.add(T)}const h=this.isSoftwareGl?400:1200,s=new Float32Array(h*3),t=new Float32Array(h*3),u=new Float32Array(h),l=new Float32Array(h);for(let f=0;f<h;f++){const v=12+Math.pow(m(f*5+1),1.2)*36,y=Math.acos(2*m(f*5+2)-1),P=m(f*5+3)*Math.PI*2;s[f*3]=v*Math.sin(y)*Math.cos(P),s[f*3+1]=v*Math.cos(y)*.65,s[f*3+2]=v*Math.sin(y)*Math.sin(P);const x=m(f*5+4);S.setHSL(.72+x*.35,.85,.65),t[f*3]=S.r,t[f*3+1]=S.g,t[f*3+2]=S.b,u[f]=.6+m(f*5+5)*1.5,l[f]=.4+m(f*7+1)*.6}const p=new se;p.setAttribute("position",new B(s,3)),p.setAttribute("color",new B(t,3)),p.setAttribute("aScale",new B(u,1)),p.setAttribute("aLuminosity",new B(l,1)),e.add(new be(p,De({baseSize:11,diffractionStrength:.45,opacity:.82})));const w=new ue;return e.add(w),this.registerMarkerAnchor({id:"marker_home_pocket_universe",label:"Home Universe Bubble",sublabel:"Nucleating Inflationary Singularity · 10^+28 m",node:w,layerBandId:"multiverse",minLog:28.5,maxLog:30.5,targetLogMeters:28,colorCss:"#a855f7",physicalRadiusWorldAtOneToOne:9.8}),(f,v)=>{e.rotation.y+=f*.02;const y=23.5+Math.sin(v*1.4)*1.2;i.scale.setScalar(y)}}populateBigBangLayer(e,o){for(let t=0;t<2;t++){const u=new H(new ze(28,28),xt({seedOffset:11.4+t*5.3,hubblePaletteMix:.75,opacity:.68,isInnerCore:t===0}));u.rotation.set(t*.72,t*(Math.PI*.45),t*.35),e.add(u)}const a=new Re(new Te({map:o,color:16775149,blending:he,depthWrite:!1,opacity:.85}));a.scale.setScalar(18),e.add(a);const n=this.isSoftwareGl?800:2600,r=new Float32Array(n*3),i=new Float32Array(n*3),c=new Float32Array(n),d=new Float32Array(n);for(let t=0;t<n;t++){const u=Math.pow(m(t*5+1),1.6)*20.5,l=Math.acos(2*m(t*5+2)-1),p=m(t*5+3)*Math.PI*2;r[t*3]=u*Math.sin(l)*Math.cos(p),r[t*3+1]=u*Math.cos(l),r[t*3+2]=u*Math.sin(l)*Math.sin(p);const w=Z.lerp(28e3,3200,Math.min(1,u/19));Oe(w,S),i[t*3]=S.r,i[t*3+1]=S.g,i[t*3+2]=S.b,c[t]=.6+m(t*5+4)*1.8,d[t]=.45+(1-u/21)*.55}const h=new se;h.setAttribute("position",new B(r,3)),h.setAttribute("color",new B(i,3)),h.setAttribute("aScale",new B(c,1)),h.setAttribute("aLuminosity",new B(d,1)),e.add(new be(h,De({baseSize:14,diffractionStrength:.35,opacity:.9})));const s=new ue;return e.add(s),this.registerMarkerAnchor({id:"marker_inflation_singularity",label:"Cosmic Inflation Envelope",sublabel:"Relativistic Quark-Gluon Plasma · 10^+27.2 m",node:s,layerBandId:"big_bang",minLog:27.2,maxLog:29.5,targetLogMeters:27.2,colorCss:"#fef08a",physicalRadiusWorldAtOneToOne:18}),(t,u)=>{e.rotation.y+=t*.06*this.bigBangSpeedScale;const l=17.2+Math.sin(u*1.8*this.bigBangSpeedScale)*1.1;a.scale.setScalar(l)}}populateUniverseManifoldLayer(e){const o=new H(new ze(52,52,this.isSoftwareGl?32:54,this.isSoftwareGl?32:54),Co({opacity:.88}));o.rotation.x=-Math.PI/2.35,e.add(o);const a=new H(new ye(22,this.isSoftwareGl?24:44,this.isSoftwareGl?18:32),Ga(.22));e.add(a);const n=this.isSoftwareGl?500:1600,r=new Float32Array(n*3),i=new Float32Array(n*3),c=new Float32Array(n),d=new Float32Array(n);for(let t=0;t<n;t++){const u=Math.pow(m(t*7+1),.75)*20,l=Math.acos(2*m(t*7+2)-1),p=m(t*7+3)*Math.PI*2;r[t*3]=u*Math.sin(l)*Math.cos(p),r[t*3+1]=u*Math.cos(l)*.45,r[t*3+2]=u*Math.sin(l)*Math.sin(p),Oe(Z.lerp(18e3,3800,u/20),S),i[t*3]=S.r,i[t*3+1]=S.g,i[t*3+2]=S.b,c[t]=.5+m(t*7+4)*1.6,d[t]=.4+m(t*7+5)*.6}const h=new se;h.setAttribute("position",new B(r,3)),h.setAttribute("color",new B(i,3)),h.setAttribute("aScale",new B(c,1)),h.setAttribute("aLuminosity",new B(d,1)),e.add(new be(h,De({baseSize:12,diffractionStrength:.28,opacity:.88})));const s=new ue;return e.add(s),this.registerMarkerAnchor({id:"marker_observable_horizon",label:"Observable Horizon (CMB)",sublabel:"93.0 Gly Particle Horizon · 10^+26.94 m",node:s,layerBandId:"universe",minLog:26.8,maxLog:27.8,targetLogMeters:26.94,colorCss:"#60a5fa",physicalRadiusWorldAtOneToOne:.15}),t=>{e.rotation.y+=t*.024}}populateObservableUniverseLayer(e){const o=new H(new ye(21.5,this.isSoftwareGl?32:56,this.isSoftwareGl?24:40),Ga(.84));e.add(o);const a=this.isSoftwareGl?700:2400,n=new Float32Array(a*3),r=new Float32Array(a*3),i=new Float32Array(a),c=new Float32Array(a);for(let s=0;s<a;s++){const t=19.8*Math.cbrt(m(s*7+1)),u=Math.acos(2*m(s*7+2)-1),l=m(s*7+3)*Math.PI*2;n[s*3]=t*Math.sin(u)*Math.cos(l),n[s*3+1]=t*Math.cos(u),n[s*3+2]=t*Math.sin(u)*Math.sin(l);const p=t/19.8;Oe(Z.lerp(9500,2900,p),S),r[s*3]=S.r,r[s*3+1]=S.g,r[s*3+2]=S.b,i[s]=.7+m(s*7+4)*1.6,c[s]=m(s*7+5)}const d=new se;d.setAttribute("position",new B(n,3)),d.setAttribute("color",new B(r,3)),d.setAttribute("aScale",new B(i,1)),d.setAttribute("aSeed",new B(c,1)),e.add(new be(d,wt(.92)));const h=new ue;return e.add(h),this.registerMarkerAnchor({id:"marker_cosmic_web",label:"Cosmic Web Filaments",sublabel:"Dark Matter Halos & 100 Mly Boötes Voids · 10^+25.2 m",node:h,layerBandId:"observable",minLog:25,maxLog:27.2,targetLogMeters:25.2,colorCss:"#818cf8",physicalRadiusWorldAtOneToOne:.12}),s=>{e.rotation.y+=s*.035}}populateCosmicWebLayer(e){const o=[new E(0,0,0)],a=18;for(let l=1;l<a;l++){const p=Math.acos(2*m(l*13+1)-1),w=m(l*13+2)*Math.PI*2,f=8.5+m(l*13+3)*15;o.push(new E(f*Math.sin(p)*Math.cos(w),f*Math.cos(p)*.65,f*Math.sin(p)*Math.sin(w)))}const n=[],r=Yt(.42);for(let l=0;l<o.length;l++)for(let p=l+1;p<o.length;p++){const w=o[l],f=o[p],v=w.distanceTo(f);if(v<14.5||l===0&&v<18){const y=new E().addVectors(w,f).multiplyScalar(.5),P=l*31+p*17;y.x+=(m(P+1)-.5)*v*.32,y.y+=(m(P+2)-.5)*v*.32,y.z+=(m(P+3)-.5)*v*.32;const x=new po(w,y,f);n.push(x);const b=this.isSoftwareGl?8:14;for(let L=0;L<2;L++){const R=new ze(1,1,1,b),T=R.attributes.position,_=l===0?.95:.65;for(let N=0;N<=b;N++){const C=N/b;x.getPoint(C,te),x.getTangent(C,et),L===0?(de.crossVectors(et,mt),de.lengthSq()<.001&&de.set(1,0,0),de.normalize()):(de.crossVectors(et,mt).normalize(),de.crossVectors(de,et).normalize());const A=_*(1.35-.55*Math.sin(C*Math.PI));T.setXYZ(N*2,te.x-de.x*A,te.y-de.y*A,te.z-de.z*A),T.setXYZ(N*2+1,te.x+de.x*A,te.y+de.y*A,te.z+de.z*A)}e.add(new H(R,r))}}}const i=this.isSoftwareGl?1200:3800,c=new Float32Array(i*3),d=new Float32Array(i*3),h=new Float32Array(i),s=new Float32Array(i);for(let l=0;l<i;l++){const p=n[l%Math.max(1,n.length)],w=m(l*5+1),f=w<.5?.5*Math.pow(w*2,1.5):1-.5*Math.pow((1-w)*2,1.5);p.getPoint(f,te);const v=.32+1.1*Math.sin(f*Math.PI),y=(m(l*5+2)+m(l*5+3)-1)*v*1.8,P=(m(l*5+4)+m(l*7+1)-1)*v*1.8,x=(m(l*7+2)+m(l*7+3)-1)*v*1.8;c[l*3]=te.x+y,c[l*3+1]=te.y+P,c[l*3+2]=te.z+x;const b=1-Math.sin(f*Math.PI);Oe(Z.lerp(9200,4100,b*.85+m(l*3+4)*.15),S),d[l*3]=S.r,d[l*3+1]=S.g,d[l*3+2]=S.b,h[l]=.55+Math.pow(m(l*9+1),2.4)*2.2,s[l]=m(l*9+2)}const t=new se;t.setAttribute("position",new B(c,3)),t.setAttribute("color",new B(d,3)),t.setAttribute("aScale",new B(h,1)),t.setAttribute("aSeed",new B(s,1)),e.add(new be(t,wt(.95)));const u=new ue;return e.add(u),this.registerMarkerAnchor({id:"marker_major_filament",label:"Cosmic Filament Wall",sublabel:"105 Mly · Dark Matter Bridge to Superclusters · 10^+24.0 m",node:u,layerBandId:"cosmic_web",minLog:23.8,maxLog:25.5,targetLogMeters:24,colorCss:"#67e8f9",physicalRadiusWorldAtOneToOne:.14}),l=>{e.rotation.y-=l*.032}}populateFilamentLayer(e){const o=[new E(-18,-4.5,-8),new E(-8,-1.2,-2.5),new E(0,0,0),new E(9.5,2.1,4),new E(20,5.2,9.5)],a=new dt(o),n=Yt(.55),r=this.isSoftwareGl?14:28;for(let l=0;l<3;l++){const p=new ze(1,1,1,r),w=p.attributes.position,f=l*Math.PI/3;for(let v=0;v<=r;v++){const y=v/r;a.getPoint(y,te),a.getTangent(y,et),de.crossVectors(et,mt),de.lengthSq()<.001&&de.set(1,0,0),de.normalize().applyAxisAngle(et,f);const P=2.4*(1.15-.45*Math.sin(y*Math.PI));w.setXYZ(v*2,te.x-de.x*P,te.y-de.y*P,te.z-de.z*P),w.setXYZ(v*2+1,te.x+de.x*P,te.y+de.y*P,te.z+de.z*P)}e.add(new H(p,n))}const i=this.isSoftwareGl?900:2600,c=new Float32Array(i*3),d=new Float32Array(i*3),h=new Float32Array(i),s=new Float32Array(i);for(let l=0;l<i;l++){const p=m(l*7+1);a.getPoint(p,te);const w=Math.pow(m(l*7+2),1.6)*3.4,f=m(l*7+3)*Math.PI*2;c[l*3]=te.x+w*Math.cos(f),c[l*3+1]=te.y+w*Math.sin(f)*.75,c[l*3+2]=te.z+(m(l*7+4)-.5)*1.5,Oe(Z.lerp(8800,4200,m(l*7+5)),S),d[l*3]=S.r,d[l*3+1]=S.g,d[l*3+2]=S.b,h[l]=.6+m(l*7+6)*1.8,s[l]=m(l*7+7)}const t=new se;t.setAttribute("position",new B(c,3)),t.setAttribute("color",new B(d,3)),t.setAttribute("aScale",new B(h,1)),t.setAttribute("aSeed",new B(s,1)),e.add(new be(t,wt(.94)));const u=new ue;return e.add(u),this.registerMarkerAnchor({id:"marker_laniakea_supercluster",label:"Laniakea Supercluster",sublabel:"Gravitational Basin · 100,000 Galaxies Flow to Great Attractor · 10^+23.0 m",node:u,layerBandId:"filament",minLog:22.8,maxLog:24.3,targetLogMeters:23,colorCss:"#fbbf24",physicalRadiusWorldAtOneToOne:.16}),l=>{e.rotation.y+=l*.034}}populateSuperclusterLayer(e,o){const a=this.isSoftwareGl?48:110,n=this.isSoftwareGl?24:46,r=a*n,i=new Float32Array(r*3),c=new Float32Array(r*3),d=new Float32Array(r),h=new Float32Array(r);let s=0;for(let p=0;p<a;p++){const w=Math.acos(2*m(p*11+1)-1),f=m(p*11+2)*Math.PI*2,v=14+m(p*11+3)*9,y=(m(p*11+4)-.5)*1.9,P=(m(p*11+5)-.5)*2.4;for(let x=0;x<n;x++){const b=x/(n-1),L=v*Math.pow(1-b*.96,.85),R=f+y*b,T=(.18+(1-b)*.45)*(m(s*3+1)-.5);i[s*3]=L*Math.sin(w)*Math.cos(R)+T,i[s*3+1]=L*Math.cos(w)*.52+Math.sin(b*4.2+P)*1.1+T,i[s*3+2]=L*Math.sin(w)*Math.sin(R)+T,Oe(Z.lerp(8200,4100,Math.pow(b,.7)),S),c[s*3]=S.r,c[s*3+1]=S.g,c[s*3+2]=S.b,d[s]=.45+Math.pow(b,1.5)*1.65,h[s]=.35+b*.65,s++}}const t=new se;t.setAttribute("position",new B(i,3)),t.setAttribute("color",new B(c,3)),t.setAttribute("aScale",new B(d,1)),t.setAttribute("aLuminosity",new B(h,1)),e.add(new be(t,De({baseSize:12.5,diffractionStrength:.22,opacity:.94})));const u=new Re(new Te({map:o,color:16639626,opacity:.55,blending:he,depthWrite:!1}));u.scale.setScalar(9.5),e.add(u);const l=new ue;return l.position.set(4.2,.8,2.6),e.add(l),this.registerMarkerAnchor({id:"marker_virgo_cluster",label:"Virgo Galaxy Cluster",sublabel:"2,000 Bound Galaxies in Hot X-Ray Plasma · 10^+22.2 m",node:l,layerBandId:"supercluster",minLog:21.8,maxLog:23.4,targetLogMeters:22.2,colorCss:"#f472b6",physicalRadiusWorldAtOneToOne:.25}),p=>{e.rotation.y+=p*.04}}populateClusterLayer(e,o){const a=new H(new ze(36,36),xt({seedOffset:7.8,hubblePaletteMix:.35,opacity:.48,isInnerCore:!0}));a.rotation.x=-Math.PI/2.2,e.add(a);const n=this.isSoftwareGl?700:2200,r=new Float32Array(n*3),i=new Float32Array(n*3),c=new Float32Array(n),d=new Float32Array(n);for(let t=0;t<n;t++){const u=m(t*9+1),l=16.5*(u/Math.sqrt(1+u*14*(u*14))*14),p=Math.acos(2*m(t*9+2)-1),w=m(t*9+3)*Math.PI*2;r[t*3]=l*Math.sin(p)*Math.cos(w),r[t*3+1]=l*Math.cos(p)*.58,r[t*3+2]=l*Math.sin(p)*Math.sin(w);const f=Z.clamp(1-l/12,0,1);Oe(Z.lerp(8600,3900,f*.8+m(t*9+4)*.2),S),i[t*3]=S.r,i[t*3+1]=S.g,i[t*3+2]=S.b,c[t]=.65+f*1.5+m(t*9+5)*1.2,d[t]=.4+f*.6}const h=new se;h.setAttribute("position",new B(r,3)),h.setAttribute("color",new B(i,3)),h.setAttribute("aScale",new B(c,1)),h.setAttribute("aLuminosity",new B(d,1)),e.add(new be(h,wt(.95)));const s=new ue;return s.position.set(-2.8,-.6,3.4),e.add(s),this.registerMarkerAnchor({id:"marker_milky_way_disc",label:"Milky Way Galaxy Disc",sublabel:"105,700 ly Stellar Disc & Central Sgr A* Core · 10^+21.0 m",node:s,layerBandId:"cluster",minLog:20.8,maxLog:22.6,targetLogMeters:21,colorCss:"#60a5fa",physicalRadiusWorldAtOneToOne:.12}),t=>{e.rotation.y-=t*.045}}populateGalaxyLayer(e,o){const a=new le;a.rotation.x=.58,a.rotation.z=-.22,e.add(a),this.spiralGalaxyTiltGroup=a;const n=new le;a.add(n),this.spiralGalaxySpinGroup=n,this.spiralGalaxyDiscMat=wo({arms:2,opacity:.95,morphology:this.galaxyMorphology});const r=new H(new ze(42,42),this.spiralGalaxyDiscMat);r.rotation.x=-Math.PI/2,n.add(r),this.spiralGalaxyDiscMesh=r;const i=new ue;i.position.set(0,0,0),n.add(i);const c=this.createSinglePointGlint(16772565,18,.95);n.add(c),this.registerMarkerAnchor({id:"marker_smbh_sagittarius_a",label:"Sagittarius A* SMBH",sublabel:"4.15M Solar Masses · Galactic Core · 10^+21.0 m",node:i,layerBandId:"galaxy",minLog:19.6,maxLog:22.2,targetLogMeters:21,colorCss:"#fde68a",physicalRadiusWorldAtOneToOne:.002});const d=Math.cos(Xe)*pt,h=-Math.sin(Xe)*pt,s=this.isSoftwareGl?1400:4400,t=new Float32Array(s*3),u=new Float32Array(s*3),l=new Float32Array(s),p=new Float32Array(s);for(let g=0;g<s;g++){const G=g%16===0,W=!G&&g%11===0;if(G){const O=3+Math.pow(m(g*7+1),1.4)*18.5,F=Math.acos(2*m(g*7+2)-1),k=m(g*7+3)*Math.PI*2;t[g*3]=O*Math.sin(F)*Math.cos(k),t[g*3+1]=O*Math.cos(F)*.65,t[g*3+2]=O*Math.sin(F)*Math.sin(k),Oe(4300,S),l[g]=.85,p[g]=.6}else if(W){const O=m(g*7+1)-.5,F=pt+O*4.4,k=Xe+O*.62+(m(g*7+2)-.5)*.16,j=(m(g*7+4)-.5)*.45;t[g*3]=Math.cos(k)*F,t[g*3+1]=j,t[g*3+2]=-Math.sin(k)*F,Oe(11500+m(g*3+1)*14500,S),l[g]=.65+m(g*3+2)*1.05,p[g]=.6+m(g*3+3)*.35}else{const O=Math.max(.02,Math.pow(m(g*7+1),.78)),F=O*19.5,j=g%2*Math.PI+2.4*Math.log(Math.max(.035,O)),q=(.22+O*.52)*(m(g*7+2)+m(g*7+3)-1),U=j+q,Me=(m(g*7+4)-.5)*(1.5/(1+F*.25));t[g*3]=Math.cos(U)*F,t[g*3+1]=Me,t[g*3+2]=-Math.sin(U)*F,F<3.4?(Oe(4400+m(g*3+1)*1200,S),l[g]=.8+m(g*3+2)*1.1,p[g]=.85):g%9===0?(S.setRGB(.98,.24,.46),l[g]=1.25+m(g*3+2)*1.2,p[g]=.92):(Oe(10500+m(g*3+1)*14e3,S),l[g]=.5+m(g*3+2)*1.15,p[g]=.5+m(g*3+3)*.45)}u[g*3]=S.r,u[g*3+1]=S.g,u[g*3+2]=S.b}const w=new se;w.setAttribute("position",new B(t,3)),w.setAttribute("color",new B(u,3)),w.setAttribute("aScale",new B(l,1)),w.setAttribute("aLuminosity",new B(p,1)),n.add(new be(w,De({baseSize:11.5,diffractionStrength:.38,opacity:.95})));const f=Xe+Math.PI*.5-.26,v=Math.cos(f),y=-Math.sin(f),P=Math.cos(Xe),x=-Math.sin(Xe),b=this.isSoftwareGl?750:2600,L=new Float32Array(b*3),R=new Float32Array(b*3),T=new Float32Array(b),_=new Float32Array(b);for(let g=0;g<b;g++){const G=g%3===0,W=G?(m(g*11+1)-.5)*1.15:(m(g*11+1)-.5)*6.4,O=G?(m(g*11+2)+m(g*11+3)-1)*.42:(m(g*11+2)+m(g*11+3)-1)*1.05,F=G?(m(g*11+4)-.5)*.22:(m(g*11+4)-.5)*.46,k=W*W*.055;if(L[g*3]=d+v*W+P*(O-k),L[g*3+1]=F,L[g*3+2]=h+y*W+x*(O-k),g%7===0)S.setRGB(.96,.22,.44),T[g]=G?.95+m(g*7+5)*.95:1.15+m(g*7+5)*1.05,_[g]=.88;else{const j=g%4===0?4800+m(g*7+5)*3200:12e3+m(g*7+5)*18e3;Oe(j,S),T[g]=(G?.55:.45)+m(g*7+6)*1.15,_[g]=.48+m(g*7+7)*.52}R[g*3]=S.r,R[g*3+1]=S.g,R[g*3+2]=S.b}const N=new se;N.setAttribute("position",new B(L,3)),N.setAttribute("color",new B(R,3)),N.setAttribute("aScale",new B(T,1)),N.setAttribute("aLuminosity",new B(_,1)),n.add(new be(N,De({baseSize:10.5,minPixelSize:1.4,maxPixelSize:22,diffractionStrength:.44,opacity:.94}))),this.spiralGalaxyArmRibbons=[];const C=this.isSoftwareGl?3:6;for(let g=0;g<C;g++){const W=(C>1?g/(C-1)-.5:0)*.85,O=(m(g*13+3)-.5)*.24,F=(g-C/2)*.032,k=new H(new ze(.95,.34),xt({seedOffset:12.4+g*3.1,hubblePaletteMix:.22,opacity:.62,isInnerCore:g%2===0}));k.position.set(d+v*W+P*O,F,h+y*W+x*O),k.rotation.y=f+(g%2===0?.25:-.25),k.rotation.x=(g-C/2)*.14,n.add(k),this.spiralGalaxyArmRibbons.push(k)}const A=new Re(new Te({map:o,color:16772565,opacity:.36,blending:he,depthWrite:!1}));A.scale.set(9.5,6.2,1),n.add(A),this.spiralGalaxyBulgeHalo=A;const Y=new ue;Y.position.set(d,0,h),n.add(Y);const ae=this.createSinglePointGlint(3718648,19,.88);ae.position.set(d,0,h),n.add(ae),this.registerMarkerAnchor({id:"marker_orion_capy_spur",label:"CapySol System · Orion Spur",sublabel:"CapyWay Galaxy · 26,000 ly from Core · 10^+19.4 m",node:Y,layerBandId:"galaxy",minLog:18.6,maxLog:23,targetLogMeters:19.4,colorCss:"#60a5fa",physicalRadiusWorldAtOneToOne:.008});const I=new ue;I.position.set(d+v*.035,.004,h+y*.035),n.add(I);const V=this.createSinglePointGlint(16007006,15,.5);return V.position.copy(I.position),n.add(V),this.registerMarkerAnchor({id:"marker_h2_nebula_core",label:"H-II Star-Forming Nebula",sublabel:"Giant Molecular Cloud & Pillars · 10^+17.2 m",node:I,layerBandId:"galaxy",minLog:16.8,maxLog:20,targetLogMeters:17.2,colorCss:"#f43f5e",physicalRadiusWorldAtOneToOne:.024}),g=>{const G=.045*(1-.84*this.lastGalaxyFocusBlend);n.rotation.y+=g*G}}populateSpiralArmsLayer(e,o){return()=>{}}populateNebulaLayer(e,o){const a=[[0,0,0,1.1,!1],[.42,.78,.18,2.7,!1],[-.52,-.68,.35,4.3,!1],[.88,.15,-.44,6.1,!0],[-.22,1.32,.52,8.4,!0]],n=this.isSoftwareGl?3:a.length;for(let y=0;y<n;y++){const[P,x,b,L,R]=a[y],T=R?28:42,_=new H(new ze(T,T),xt({seedOffset:L,hubblePaletteMix:.35,opacity:R?.68:.76,isInnerCore:R}));_.rotation.set(P,x,b),_.renderOrder=y,e.add(_)}const r=[{x:-5.4,y:-1.2,z:-1.4,w:11.5,h:25.5,tiltZ:-.2,seed:1.3},{x:.2,y:.4,z:0,w:12.8,h:28.5,tiltZ:-.1,seed:3.7},{x:5.8,y:-2.8,z:1.5,w:9.8,h:20.5,tiltZ:-.24,seed:6.1}];for(let y=0;y<r.length;y++){const P=r[y],x=new le;x.position.set(P.x,P.y,P.z),x.rotation.z=P.tiltZ;const b=Aa({seed:P.seed,hubblePaletteMix:.5,opacity:.78}),L=new H(new ze(P.w,P.h),b);if(L.renderOrder=2+y*2,x.add(L),!this.isSoftwareGl){const R=Aa({seed:P.seed+.85,hubblePaletteMix:.5,opacity:.56}),T=new H(new ze(P.w*.92,P.h),R);T.rotation.y=Math.PI*.38,T.renderOrder=3+y*2,x.add(T)}e.add(x)}const i=this.isSoftwareGl?180:520,c=new Float32Array(i*3),d=new Float32Array(i*3),h=new Float32Array(i),s=new Float32Array(i);for(let y=0;y<i;y++){const P=y<7,x=P?Math.pow(m(y*5+1),1.2)*2.6:2.2+Math.pow(m(y*5+1),.9)*18,b=Math.acos(2*m(y*5+2)-1),L=m(y*5+3)*Math.PI*2;c[y*3]=x*Math.sin(b)*Math.cos(L),c[y*3+1]=x*Math.cos(b),c[y*3+2]=x*Math.sin(b)*Math.sin(L);const R=P?28e3:4200+m(y*5+4)*2e4;Oe(R,S),d[y*3]=S.r,d[y*3+1]=S.g,d[y*3+2]=S.b,h[y]=P?2.4+(y===0?1.1:0):.55+m(y*5+5)*1.4,s[y]=P?1:.35+m(y*7+1)*.6}const t=new se;t.setAttribute("position",new B(c,3)),t.setAttribute("color",new B(d,3)),t.setAttribute("aScale",new B(h,1)),t.setAttribute("aLuminosity",new B(s,1));const u=new be(t,De({baseSize:16,maxPixelSize:42,diffractionStrength:.72,opacity:.98}));u.renderOrder=10,e.add(u);const l=new le;l.rotation.z=.26;const p=new Re(new Te({map:o,color:3718648,opacity:.65,blending:he,depthWrite:!1}));p.position.set(0,3.2,.5),p.scale.set(1.2,6.8,1);const w=p.clone();w.position.set(0,-3.2,.5),l.add(p,w);const f=this.createSinglePointGlint(16776171,15,.85);l.add(f),e.add(l);const v=new ue;return e.add(v),this.registerMarkerAnchor({id:"marker_nascent_solar_system",label:"G2V Solar System",sublabel:"Protostellar Disk & Heliopause · 10^+12.95 m",node:v,layerBandId:"nebulas",minLog:12.5,maxLog:17.5,targetLogMeters:12.95,colorCss:"#facc15",physicalRadiusWorldAtOneToOne:.005}),y=>{e.rotation.y+=y*.022}}populateSolarSystemLayer(e,o){const a=new le;a.rotation.x=.34,e.add(a),this.solarFocusContainer=a;const n=new le;a.add(n),this.solarEclipticGroup=n,this.capyEarthPlanet=null;const r=new ye(1,this.isSoftwareGl?24:40,24),i=xo();i.uniforms.uAlphaRatio.value=this.fineStructureRatio,this.solarSunMat=i,this.solarSunMesh=new H(r,i),n.add(this.solarSunMesh);const c=this.createSinglePointGlint(16775149,22,.85);this.sunStarBeacon=c,n.add(c),this.solarCoronaSprite=new Re(new Te({map:o,color:16639626,opacity:.85,blending:he,depthWrite:!1})),n.add(this.solarCoronaSprite);const d=new ue;n.add(d),this.registerMarkerAnchor({id:"marker_sun_g2v",label:"CapySol Star (G2V)",sublabel:"1.39M km · Heart of CapySol System",node:d,layerBandId:"stellar_systems",minLog:10.2,maxLog:15.2,targetLogMeters:9.14,colorCss:"#facc15",physicalRadiusWorldAtOneToOne:.0034});const h=[{id:"mercury",name:"Mercury",sub:"0.39 AU · 4,879 km",aAu:.387,rAu:2439.7/1495978707e-1,ecc:.205,incDeg:7,speed:1.65,colorHex:11051678,colorCss:"#d6d3d1",ringed:!1,targetLog:7.85},{id:"vulcanus",capytorioPlanetId:"vulcanus",name:"Vulcanus",sub:$.vulcanus.subtitle,aAu:$.vulcanus.semiMajorAu,rAu:$.vulcanus.radiusKm/1495978707e-1,ecc:$.vulcanus.eccentricity,incDeg:$.vulcanus.inclinationDeg,speed:$.vulcanus.orbitSpeed,initialPhaseRad:$.vulcanus.initialOrbitPhaseRad,colorHex:$.vulcanus.colorHex,colorCss:$.vulcanus.colorCss,ringed:!1,targetLog:7.11},{id:"venus",name:"Venus",sub:"0.72 AU · 12,104 km",aAu:.723,rAu:6051.8/1495978707e-1,ecc:.007,incDeg:3.4,speed:1.15,colorHex:16639626,colorCss:"#fde68a",ringed:!1,targetLog:7.85},{id:"capy_earth",capytorioPlanetId:"nauvis",name:"CapyWorld Planet (Nauvis)",sub:"1.00 AU · 12,742 km · Habitable",aAu:1,rAu:6371/1495978707e-1,ecc:.017,incDeg:0,speed:.85,initialPhaseRad:$.nauvis.initialOrbitPhaseRad,colorHex:3718648,colorCss:"#34d399",ringed:!1,targetLog:7.11},{id:"mars",name:"Mars",sub:"1.52 AU · 6,779 km",aAu:1.524,rAu:3389.5/1495978707e-1,ecc:.093,incDeg:1.85,speed:.58,colorHex:16347926,colorCss:"#fb923c",ringed:!1,targetLog:7.85},{id:"gleba",capytorioPlanetId:"gleba",name:"Gleba",sub:$.gleba.subtitle,aAu:$.gleba.semiMajorAu,rAu:$.gleba.radiusKm/1495978707e-1,ecc:$.gleba.eccentricity,incDeg:$.gleba.inclinationDeg,speed:$.gleba.orbitSpeed,initialPhaseRad:$.gleba.initialOrbitPhaseRad,colorHex:$.gleba.colorHex,colorCss:$.gleba.colorCss,ringed:!1,targetLog:7.11},{id:"fulgora",capytorioPlanetId:"fulgora",name:"Fulgora",sub:$.fulgora.subtitle,aAu:$.fulgora.semiMajorAu,rAu:$.fulgora.radiusKm/1495978707e-1,ecc:$.fulgora.eccentricity,incDeg:$.fulgora.inclinationDeg,speed:$.fulgora.orbitSpeed,initialPhaseRad:$.fulgora.initialOrbitPhaseRad,colorHex:$.fulgora.colorHex,colorCss:$.fulgora.colorCss,ringed:!1,targetLog:7.11},{id:"jupiter",name:"Jovian Giant",sub:"5.20 AU · 142,984 km",aAu:5.203,rAu:71492/1495978707e-1,ecc:.049,incDeg:1.3,speed:.28,colorHex:16096779,colorCss:"#fbbf24",ringed:!1,targetLog:8.93},{id:"aquilo",capytorioPlanetId:"aquilo",name:"Aquilo",sub:$.aquilo.subtitle,aAu:$.aquilo.semiMajorAu,rAu:$.aquilo.radiusKm/1495978707e-1,ecc:$.aquilo.eccentricity,incDeg:$.aquilo.inclinationDeg,speed:$.aquilo.orbitSpeed,initialPhaseRad:$.aquilo.initialOrbitPhaseRad,colorHex:$.aquilo.colorHex,colorCss:$.aquilo.colorCss,ringed:!1,targetLog:7.11},{id:"saturn",name:"Ringed Kronos",sub:"9.54 AU · 120,536 km",aAu:9.537,rAu:60268/1495978707e-1,ecc:.056,incDeg:2.49,speed:.17,colorHex:16707722,colorCss:"#fde047",ringed:!0,targetLog:8.93},{id:"uranus",name:"Uranus (Ice Giant)",sub:"19.2 AU · 51,118 km",aAu:19.19,rAu:25559/1495978707e-1,ecc:.046,incDeg:.77,speed:.095,colorHex:6809849,colorCss:"#67e8f9",ringed:!1,targetLog:8.93},{id:"neptune",name:"Neptune",sub:"30.1 AU · 49,528 km",aAu:30.07,rAu:24764/1495978707e-1,ecc:.009,incDeg:1.77,speed:.062,colorHex:3900150,colorCss:"#60a5fa",ringed:!1,targetLog:8.93}];this.solarPlanets=[],this.solarPlanetHitMeshes.length=0,this.solarPlanetsByCapytorioId.clear(),this.solarPlanetMatsByCapytorioId.clear();const s=new ye(1,10,8),t=new Ke({visible:!1});for(let C=0;C<h.length;C++){const A=h[C],Y=new le;Y.rotation.z=Z.degToRad(A.incDeg),n.add(Y);const ae=A.capytorioPlanetId?A.colorHex:6583435,I=22*(A.aAu/30.07),{line:V,unitCoords:g}=this.createOrbitHairline(I,A.ecc,ae);Y.add(V);const G=new le;G.rotation.y=A.initialPhaseRad??C*.94+.45,Y.add(G);const W=A.capytorioPlanetId?$t(xe,{sanctuaryDir:_e,forestDir:tt}):A.id==="jupiter"||A.id==="saturn"?Po(xe):Kt({sunDir:xe,baseColorHex:A.colorHex,highlandColorHex:14870768}),O=new H(new ye(1,this.isSoftwareGl?18:28,20),W);if(A.capytorioPlanetId){const U=W,Me=$[A.capytorioPlanetId];this.applyPlanetUniformStyleToMaterial(U,Me),this.solarPlanetMatsByCapytorioId.set(A.capytorioPlanetId,U);const Ae=this.capytorioPlanetBundles.get(A.capytorioPlanetId);Ae!=null&&Ae.equirectTex&&(U.uniforms.uNauvisMap.value=Ae.equirectTex,U.uniforms.uNauvisBlend.value=1)}if(A.id==="capy_earth"){this.capyEarthBodyMat=W,this.nauvisPlanetTex&&(this.capyEarthBodyMat.uniforms.uNauvisMap.value=this.nauvisPlanetTex,this.capyEarthBodyMat.uniforms.uNauvisBlend.value=1);const U=new H(new Mt(1.38,2.25,48),Qt({innerRadius:1.38,outerRadius:2.25,planetRadius:1,sunDir:xe}));U.rotation.x=Math.PI*.43,U.visible=!1,O.add(U),this.capyEarthRingMesh=U}else if(A.ringed){const U=new H(new Mt(1.35,2.32,48),Qt({innerRadius:1.35,outerRadius:2.32,planetRadius:1,sunDir:xe}));U.rotation.x=Math.PI*.43,O.add(U)}const F=this.createSinglePointGlint(A.colorHex,A.capytorioPlanetId?8.2:A.aAu>=5?8.5:6.8,A.capytorioPlanetId?.24:.18);O.add(F),G.add(O);const k=new H(s,t);k.userData.solarPlanetId=A.id,k.userData.capytorioPlanetId=A.capytorioPlanetId,k.userData.targetLogMeters=A.targetLog,G.add(k),this.solarPlanetHitMeshes.push(k);const j=A.id==="capy_earth"?"Nauvis":A.id==="uranus"?"Uranus":A.id==="saturn"?"Kronos":A.name,q={id:A.id,capytorioPlanetId:A.capytorioPlanetId,name:A.name,shortName:j,semiMajorAu:A.aAu,radiusAu:A.rAu,eccentricity:A.ecc,inclinationRad:Z.degToRad(A.incDeg),angularSpeed:A.speed,orbitPlane:Y,pivot:G,bodyMesh:O,hitProxyMesh:k,glintPoint:F,orbitLine:V,baseOrbitPoints:g,currentOrbitWorldR:I,targetLogMeters:A.targetLog,colorCss:A.colorCss};this.solarPlanets.push(q),A.capytorioPlanetId&&this.solarPlanetsByCapytorioId.set(A.capytorioPlanetId,q),A.id==="capy_earth"&&(this.capyEarthPlanet=q),this.registerMarkerAnchor({id:`marker_planet_${A.id}`,label:A.name,sublabel:A.sub,node:O,layerBandId:"stellar_systems",minLog:10.6,maxLog:14.5,targetLogMeters:A.targetLog,colorCss:A.colorCss,physicalRadiusWorldAtOneToOne:22*(A.rAu/30.07)})}const u=this.isSoftwareGl?360:1200;this.solarBeltBaseAu=new Float32Array(u*3);const l=new Float32Array(u*3),p=new Float32Array(u*3),w=new Float32Array(u),f=new Float32Array(u);for(let C=0;C<u;C++){const A=C%5<3,Y=A?30.5+Math.pow(m(C*5+1),1.3)*19.5:2.15+m(C*5+1)*1.1,ae=m(C*5+2)*Math.PI*2,I=(m(C*5+3)-.5)*(A?.16:.09);this.solarBeltBaseAu[C*3]=Y,this.solarBeltBaseAu[C*3+1]=ae,this.solarBeltBaseAu[C*3+2]=I,S.setHex(A?12248829:14078929),p[C*3]=S.r,p[C*3+1]=S.g,p[C*3+2]=S.b,w[C]=.45+m(C*5+4)*.65,f[C]=A?.32:.42}const v=new se;v.setAttribute("position",new B(l,3)),v.setAttribute("color",new B(p,3)),v.setAttribute("aScale",new B(w,1)),v.setAttribute("aLuminosity",new B(f,1)),this.solarBeltPoints=new be(v,De({baseSize:6.5,minPixelSize:1.4,maxPixelSize:5.5,diffractionStrength:0,opacity:.55})),n.add(this.solarBeltPoints);const y=new ue;y.position.set(2.8*(22/30.07),0,0),n.add(y),this.registerMarkerAnchor({id:"marker_asteroid_belt",label:"Main Asteroid Belt",sublabel:"2.2–3.2 AU · Ceres & Silicates",node:y,layerBandId:"stellar_systems",minLog:10.4,maxLog:14.2,targetLogMeters:11.65,colorCss:"#d6d3d1",physicalRadiusWorldAtOneToOne:2.8*(22/30.07)});const P=new ue;P.position.set(38*(22/30.07),0,0),n.add(P),this.registerMarkerAnchor({id:"marker_kuiper_belt",label:"Kuiper Belt & Scattered Disk",sublabel:"30–50 AU · Pluto & Icy Bodies",node:P,layerBandId:"stellar_systems",minLog:10.8,maxLog:14.8,targetLogMeters:12.95,colorCss:"#7dd3fc",physicalRadiusWorldAtOneToOne:38*(22/30.07)});const x=this.isSoftwareGl?450:1600,b=new Float32Array(x*3),L=new Float32Array(x*3),R=new Float32Array(x),T=new Float32Array(x);for(let C=0;C<x;C++){const A=60+Math.pow(m(C*7+1),.85)*80,Y=Math.acos(2*m(C*7+2)-1),ae=m(C*7+3)*Math.PI*2;b[C*3]=A*Math.sin(Y)*Math.cos(ae),b[C*3+1]=A*Math.cos(Y),b[C*3+2]=A*Math.sin(Y)*Math.sin(ae);const I=A<90;S.setHex(I?13630206:14742270),L[C*3]=S.r,L[C*3+1]=S.g,L[C*3+2]=S.b,R[C]=.5+m(C*7+4)*.9,T[C]=.35+m(C*7+5)*.45}const _=new se;_.setAttribute("position",new B(b,3)),_.setAttribute("color",new B(L,3)),_.setAttribute("aScale",new B(R,1)),_.setAttribute("aLuminosity",new B(T,1)),this.solarOortPoints=new be(_,De({baseSize:6.8,minPixelSize:1.2,maxPixelSize:4.8,diffractionStrength:0,opacity:.65})),e.add(this.solarOortPoints);const N=new ue;return N.position.set(0,0,85),e.add(N),this.registerMarkerAnchor({id:"marker_oort_cloud",label:"Oort Cometary Cloud",sublabel:"2,000–100,000 AU · Spherical Reservoir",node:N,layerBandId:"stellar_systems",minLog:11.2,maxLog:15.2,targetLogMeters:12.95,colorCss:"#38bdf8",physicalRadiusWorldAtOneToOne:85}),this.applySolarSystemRescaler(1),(C,A,Y,ae)=>{Math.abs(Y-this.lastGammaApplied)>.002&&this.applySolarSystemRescaler(Y);const I=Sa.find(g=>g.id===this.orbitTimeScaleId)||Sa[4];let V=0;this.orbitTimeScaleId!=="paused"&&Number.isFinite(I.earthOrbitDurationSec)&&I.earthOrbitDurationSec>0&&(V=Math.PI*2/I.earthOrbitDurationSec);for(let g=0;g<this.solarPlanets.length;g++){const G=this.solarPlanets[g],W=Math.max(.2,G.semiMajorAu||1),O=V*Math.pow(W,-1.5);G.pivot.rotation.y+=O*C;const F=this.solarMapBlend01>.04;G.orbitLine.visible=ae||Y<.92||F;const k=G.orbitLine.material;if(k&&F){const j=G.capytorioPlanetId===this.focusedCapytorioPlanetId,q=G.capytorioPlanetId?j?.85:.56:.3;k.opacity=Math.max(k.opacity,q*this.solarMapBlend01)}}if(this.solarBeltPoints){const G=V*Math.pow(2.8,-1.5);this.solarBeltPoints.rotation.y+=G*C}if(this.solarOortPoints&&(this.solarOortPoints.rotation.y+=C*.003,this.solarOortPoints.rotation.x+=C*.0015),this.solarCoronaSprite){const g=this.solarCoronaSprite.material;g.opacity=Z.clamp(.72+.14*Z.clamp(this.fineStructureRatio,.55,2.2),.45,.98)}}}applySolarSystemRescaler(e){this.lastGammaApplied=e;const o=22,a=30.07,n=.00465047/a,r=e>=.995?o*n:o*Math.pow(n,e)*.58;this.solarSunMesh&&this.solarSunMesh.scale.setScalar(Math.max(.0034,r)),this.solarCoronaSprite&&this.solarCoronaSprite.scale.setScalar(Math.max(2.6,r*5.2));for(let i=0;i<this.solarPlanets.length;i++){const c=this.solarPlanets[i],d=o*Math.pow(c.semiMajorAu/a,e),h=c.radiusAu/a,s=e>=.995?o*h:o*Math.pow(h,e)*.44;c.currentOrbitWorldR=d,c.bodyMesh.position.set(d*(1-c.eccentricity),0,0),c.bodyMesh.scale.setScalar(Math.max(1e-5,s)),c.hitProxyMesh.position.copy(c.bodyMesh.position);const t=c.orbitLine.geometry.attributes.position,u=t.array,l=c.baseOrbitPoints;for(let p=0;p<u.length;p+=3)u[p]=l[p]*d,u[p+1]=0,u[p+2]=l[p+2]*d;t.needsUpdate=!0}if(this.solarBeltPoints&&this.solarBeltBaseAu){const i=this.solarBeltPoints.geometry.attributes.position,c=i.array,d=this.solarBeltBaseAu.length/3;for(let h=0;h<d;h++){const s=this.solarBeltBaseAu[h*3],t=this.solarBeltBaseAu[h*3+1],u=this.solarBeltBaseAu[h*3+2],l=o*Math.pow(s/a,e);c[h*3]=Math.cos(t)*l,c[h*3+1]=l*u,c[h*3+2]=Math.sin(t)*l}i.needsUpdate=!0}this.solarOortPoints&&this.solarOortPoints.scale.setScalar(Math.pow(1,e))}populatePlanetarySystemLayer(e){const o=new le;o.rotation.x=.41,e.add(o),this.planetarySystemGroup=o;const a=new le;a.rotation.z=Z.degToRad(5.14),o.add(a);const{line:n}=this.createOrbitHairline(Da,.055,9741240);a.add(n);const r=new le;a.add(r),this.planetaryMoonPivot=r;const i=Kt({sunDir:xe,baseColorHex:9741240,highlandColorHex:15857145}),c=new H(new ye(Ia,this.isSoftwareGl?14:22,14),i);c.position.set(Da*(1-.055),0,0),r.add(c),this.planetaryMoonMesh=c;const d=this.createSinglePointGlint(15857145,13.5,.46);c.add(d);const h=new le;h.rotation.y=1.85,o.add(h),this.planetaryMinimoonPivot=h;const{line:s}=this.createOrbitHairline(ka,.02,16436245);o.add(s);const t=new H(new ye(Fa,this.isSoftwareGl?10:16,10),Kt({sunDir:xe,baseColorHex:16436245,highlandColorHex:16707722}));t.position.set(ka,0,0),h.add(t);const u=this.createSinglePointGlint(16436245,10.5,.36);t.add(u);const{line:l}=this.createOrbitHairline(21,0,3718648);o.add(l);const p=n.material,w=s.material,f=l.material,v=new ue;return o.add(v),this.registerMarkerAnchor({id:"marker_capy_earth_globe",label:"Capy-Earth (Habitable)",sublabel:"12,742 km · Primary World",node:v,layerBandId:"planetary_system",minLog:6.8,maxLog:10.5,targetLogMeters:Oa,colorCss:"#34d399",physicalRadiusWorldAtOneToOne:ea*Math.pow(10,Oa-8.85)}),this.registerMarkerAnchor({id:"marker_capy_moon",label:"Capy-Moon",sublabel:"3,474 km · 384,400 km Orbit",node:c,layerBandId:"planetary_system",minLog:7.2,maxLog:10.5,targetLogMeters:7.85,colorCss:"#94a3b8",physicalRadiusWorldAtOneToOne:Ia}),this.registerMarkerAnchor({id:"marker_planetary_ring_plane",label:"Ring Plane & Minimoon Yuzu-1",sublabel:"Ice & Silicate Ring System",node:t,layerBandId:"planetary_system",minLog:7.4,maxLog:10.2,targetLogMeters:8.85,colorCss:"#facc15",physicalRadiusWorldAtOneToOne:Fa}),(y,P,x,b)=>{r.rotation.y+=y*.018,h.rotation.y+=y*.045,n.visible=!0,s.visible=!0,l.visible=b,p&&(p.opacity=b?.56:.28),w&&(w.opacity=b?.52:.24),f&&(f.opacity=.34)}}createCurvedSurfacePatchGeometry(e,o,a,n){const r=n+1,i=r*r,c=new Float32Array(i*3),d=new Float32Array(i*3),h=new Float32Array(i*3),s=new Float32Array(i*2),t=new E(0,1,0).cross(e);t.lengthSq()<1e-6&&t.set(1,0,0).cross(e),t.normalize();const u=new E().crossVectors(e,t).normalize(),l=Math.tan(a),p=new E;let w=0,f=0;for(let P=0;P<r;P++){const x=P/n,b=(x*2-1)*l;for(let L=0;L<r;L++){const R=L/n,T=(R*2-1)*l;p.set(e.x,e.y,e.z).addScaledVector(t,T).addScaledVector(u,b).normalize(),c[w]=(p.x-e.x)*o,c[w+1]=(p.y-e.y)*o,c[w+2]=(p.z-e.z)*o,d[w]=p.x,d[w+1]=p.y,d[w+2]=p.z,h[w]=p.x,h[w+1]=p.y,h[w+2]=p.z,s[f]=R,s[f+1]=x,w+=3,f+=2}}const v=[];for(let P=0;P<n;P++)for(let x=0;x<n;x++){const b=P*r+x,L=b+1,R=b+r,T=R+1;v.push(b,L,R,L,T,R)}const y=new se;return y.setAttribute("position",new B(c,3)),y.setAttribute("normal",new B(d,3)),y.setAttribute("aSphereDir",new B(h,3)),y.setAttribute("uv",new B(s,2)),y.setIndex(v),y.computeBoundingSphere(),y}populatePlanetGlobeLayer(e){var L;const o=new le;e.add(o),this.planetSurfaceAlignGroup=o;const a=new le;o.add(a),this.planetGlobeContainer=a;const n=ea,r=$t(xe,{sanctuaryDir:_e,forestDir:tt,anchorEast:ia,anchorSouth:qa});this.nauvisPlanetTex&&this.syncNauvisPyramidUniformsOnMaterial(r,1),this.planetGlobeMat=r;const i=new H(new ye(n,this.isSoftwareGl?32:96,this.isSoftwareGl?22:64),r);a.add(i),this.planetGlobeMesh=i;const c=La(xe,{sanctuaryDir:_e});this.planetCloudSphereMat=c;const d=new H(new ye(n*1.005,this.isSoftwareGl?28:52,this.isSoftwareGl?18:34),c);a.add(d),this.planetCloudMesh=d;const h=Ba({sunDir:xe,rayleighColor:new fe(.2,.6,1),intensity:1.85});this.planetRayleighMat=h,this.atmosphereRayleighMat=h;const s=new H(new ye(n*1.018,this.isSoftwareGl?28:52,this.isSoftwareGl?18:34),h);a.add(s),this.planetRayleighMesh=s;const t=Qt({innerRadius:n*1.65,outerRadius:n*2.85,planetRadius:n,sunDir:xe}),u=new H(new Mt(n*1.65,n*2.85,this.isSoftwareGl?36:64),t);u.rotation.x=Math.PI*.5,u.visible=((L=this.pendingProceduralBiome)==null?void 0:L.ringSystemEnabled)??!1,a.add(u),this.planetaryRingMesh=u;const l=this.createSinglePointGlint(this.nauvisPlanetAvgColorHex??3718648,17.5,.72);l.visible=!1,a.add(l),this.planetOrbitalGlint=l;const p=new ue;p.position.copy(_e).multiplyScalar(n),a.add(p);const w=this.createSinglePointGlint(16096779,13.5,.42);w.position.copy(_e).multiplyScalar(n*1.002),a.add(w),this.registerMarkerAnchor({id:"marker_capytorio_continent",label:"Capytorio Industrial Continent",sublabel:"Near Hemisphere · 22.5°N 42.0°E",node:p,layerBandId:"planet",minLog:4.8,maxLog:8.2,targetLogMeters:4.9,colorCss:"#f59e0b",physicalRadiusWorldAtOneToOne:.15});const f=new ue;f.position.copy(tt).multiplyScalar(n),a.add(f);const v=this.createSinglePointGlint(3462041,13.5,.42);v.position.copy(tt).multiplyScalar(n*1.002),a.add(v),this.registerMarkerAnchor({id:"marker_sanctuary_landmass",label:"Forest World · Capybara Sanctuary",sublabel:"Far Hemisphere · 22.5°N 138.0°W (Orbit Access)",node:f,layerBandId:"planet",minLog:4.8,maxLog:8.2,targetLogMeters:4.9,colorCss:"#34d399",physicalRadiusWorldAtOneToOne:.15});const y=new le;y.position.copy(_e).multiplyScalar(n),o.add(y),this.planetSurfaceAnchorGroup=y,this.planetLodMats=[];const P=this.isSoftwareGl?36:68,x=(R,T,_,N)=>{const C=$t(xe,{useSphereDirAttr:!0,sanctuaryDir:_e,forestDir:tt});this.nauvisPlanetTex&&(C.uniforms.uNauvisMap.value=this.nauvisPlanetTex,C.uniforms.uNauvisBlend.value=1),C.polygonOffset=!0,C.polygonOffsetFactor=N,C.polygonOffsetUnits=N;const A=this.createCurvedSurfacePatchGeometry(_e,R,T,_),Y=new H(A,C);return Y.visible=!1,y.add(Y),this.planetLodMats.push(C),Y};this.planetLod1Mesh=x(n,.4,P,-1),this.planetLod2Mesh=x(n,.075,P,-2),this.planetLod3Mesh=x(n,.014,this.isSoftwareGl?32:64,-3),this.planetCloudPatchMeshes=[],this.planetCloudPatchMats=[],this.atmosphereCloudMats=[];const b=[1.005,1.01];for(let R=0;R<b.length;R++){const T=La(xe,{useSphereDirAttr:!0,sanctuaryDir:_e,doubleSide:!0}),_=this.createCurvedSurfacePatchGeometry(_e,n*b[R],.42,this.isSoftwareGl?24:44),N=new H(_,T);N.visible=!1,N.renderOrder=3+R,y.add(N),this.planetCloudPatchMeshes.push(N),this.planetCloudPatchMats.push(T),this.atmosphereCloudMats.push(T)}return R=>{u.visible&&(u.rotation.z+=R*.003)}}populateAtmosphereLayer(e){const o=new ue;o.position.set(0,0,0),e.add(o),this.registerMarkerAnchor({id:"marker_sanctuary_archipelago",label:"Capybara Forest Archipelago",sublabel:"Atmospheric Entry · 6.3 m",node:o,layerBandId:"atmosphere",minLog:3.5,maxLog:6.5,targetLogMeters:.8,colorCss:"#34d399",physicalRadiusWorldAtOneToOne:.001});const a=this.isSoftwareGl?14:22,n=4,r=new ye(2.4,12,8),i=new re({color:16777215,emissive:14870768,emissiveIntensity:.28,roughness:.95,transparent:!0,opacity:.58,depthWrite:!1}),c=new Be(r,i,a*n);let d=0;for(let h=0;h<a;h++){const s=h/a*Math.PI*2+m(h*11+3)*.22,t=22+m(h*17+5)*28,u=Math.cos(s)*t,l=Math.sin(s)*t,w=l>12&&Math.abs(u)<16?u>=0?u+16:u-16:u,f=1.8+m(h*13+7)*5.2;for(let v=0;v<n;v++){const y=(v-1.5)*3.2+(m(d*5+1)-.5)*1.8,P=(m(d*9+2)-.5)*3,x=(v===1||v===2?.75:0)+(m(d*3+4)-.5)*.6,b=(v===1||v===2?1.95:1.35)+m(d*7+3)*.65,L=.44+m(d*13+6)*.22;D.position.set(w+y,f+x,l+P),D.scale.set(b,L,b*.85),D.rotation.set(0,s,0),D.updateMatrix(),c.setMatrixAt(d++,D.matrix)}}return c.instanceMatrix.needsUpdate=!0,c.computeBoundingSphere(),e.add(c),h=>{c.rotation.y+=h*.004}}populateLandMassesLayer(e){const o=this.isSoftwareGl?32:48,a=[0,2.8,6.2,10.5,16,22.5,30,39,50,64],n=[],r=[],i=[],c=new fe(4694856),d=new fe(2651190),h=new fe(2054445),s=new fe(5397608),t=new fe(14412542),u=new fe;for(let I=0;I<a.length;I++){const V=a[I];for(let g=0;g<o;g++){const G=g/o*Math.PI*2,W=Math.cos(G)*V,O=Math.sin(G)*V,F=Math.sin(G*5+.6)*.45+Math.cos(G*9-1.2)*.32+Math.sin(G*3+V*.09)*.23,k=Math.exp(-Math.pow((G-.68)*2.4,2));let j=-.8;if(V>9){const q=Math.min(1,(V-9)/38);j+=q*q*11.5*(.55+.55*Math.max(0,F))*(1-k*.72)}if(n.push(W,j,O),V<5.5?u.copy(c).lerp(d,V/5.5):j<3.6?u.copy(d).lerp(h,Math.min(1,(V-5.5)/22)):j<7.2?u.copy(h).lerp(s,Math.min(1,(j-3.6)/3.6)):u.copy(s).lerp(t,Math.min(1,(j-7.2)/3.2)),r.push(u.r,u.g,u.b),I<a.length-1){const q=(g+1)%o,U=I*o+g,Me=I*o+q,Ae=(I+1)*o+g,Ye=(I+1)*o+q;i.push(U,Me,Ae,Me,Ye,Ae)}}}const l=new se;l.setAttribute("position",new Qe(n,3)),l.setAttribute("color",new Qe(r,3)),l.setIndex(i),l.computeVertexNormals();const p=new H(l,new re({vertexColors:!0,roughness:.9,metalness:0,side:ke}));e.add(p);const w=this.isSoftwareGl?64:120,f=new jt(1.15,1),v=new re({color:2520372,roughness:.88}),y=new Be(f,v,w);for(let I=0;I<w;I++){const V=m(I*19+3)*Math.PI*2,g=5.2+Math.pow(m(I*23+7),.82)*20,G=Math.cos(V)*g,W=Math.sin(V)*g,O=g>9?Math.min(1,(g-9)/38):0,F=Math.sin(V*5+.6)*.45+Math.cos(V*9-1.2)*.32+Math.sin(V*3+g*.09)*.23,k=Math.exp(-Math.pow((V-.68)*2.4,2)),j=-.75+O*O*11.5*(.55+.55*Math.max(0,F))*(1-k*.72),q=.85+m(I*7+2)*1.15;D.position.set(G,j+.32*q,W),D.scale.set(q*1.2,q*.52,q*1.2),D.rotation.set(0,V,0),D.updateMatrix(),y.setMatrixAt(I,D.matrix),S.setHex(I%3===0?2984508:I%2===0?2256434:1725994),y.setColorAt(I,S)}y.instanceMatrix.needsUpdate=!0,y.instanceColor&&(y.instanceColor.needsUpdate=!0),y.computeBoundingSphere(),e.add(y);const P=[new E(38,-.58,30),new E(21,-.58,16.5),new E(9.5,-.58,6.8),new E(6.8,-.58,-1.8),new E(12.5,-.58,-14),new E(26,-.58,-32)],x=new dt(P),b=28,L=[],R=[];for(let I=0;I<=b;I++){const V=I/b,g=x.getPoint(V),G=x.getTangent(V),W=-G.z,O=G.x,F=1.65+Math.sin(V*Math.PI)*.85;if(L.push(g.x-W*F,g.y,g.z-O*F),L.push(g.x+W*F,g.y,g.z+O*F),I<b){const k=I*2;R.push(k,k+1,k+2,k+1,k+3,k+2)}}const T=new se;T.setAttribute("position",new Qe(L,3)),T.setIndex(R),T.computeVertexNormals();const _=new H(T,new re({color:3718648,emissive:223649,emissiveIntensity:.14,roughness:.2,metalness:.15,side:ke}));e.add(_);const N=this.isSoftwareGl?10:16,C=3,A=new ye(1.85,12,8),Y=new re({color:16777215,emissive:14870768,emissiveIntensity:.2,roughness:.95,transparent:!0,opacity:.48,depthWrite:!1}),ae=new Be(A,Y,N*C);for(let I=0;I<N;I++){const V=I/N*Math.PI*2+m(I*7+3)*.24,g=38+m(I*11+5)*18,G=12.5+m(I*13+7)*4.5,W=Math.cos(V)*g,O=Math.sin(V)*g;for(let F=0;F<C;F++){const k=I*C+F,j=(F-1)*3.1+(m(k*5+1)-.5)*1.4,q=(m(k*9+2)-.5)*2.2,U=(F===1?.65:0)+(m(k*3+4)-.5)*.5,Me=(F===1?1.85:1.35)+m(k*17+3)*.55,Ae=.52+m(k*13+6)*.22;D.position.set(W+j,G+U,O+q),D.scale.set(Me,Ae,Me*.85),D.rotation.set(0,V,0),D.updateMatrix(),ae.setMatrixAt(k,D.matrix)}}return ae.instanceMatrix.needsUpdate=!0,ae.computeBoundingSphere(),e.add(ae),I=>{ae.rotation.y+=I*.006}}populateEcosystemsLayer(e){this.ecosystemMeadowMat=new re({color:2522425,roughness:.86}),this.ecosystemRiverMat=new re({color:3718648,emissive:223649,emissiveIntensity:.14,roughness:.2,metalness:.16,side:ke});const o=this.isSoftwareGl?28:44,a=[0,3.5,7.5,13,21,32,46,62],n=[],r=[],i=[],c=new fe(5023300),d=new fe(2452530),h=new fe(1789479),s=new fe;for(let G=0;G<a.length;G++){const W=a[G];for(let O=0;O<o;O++){const F=O/o*Math.PI*2,k=Math.cos(F)*W,j=Math.sin(F)*W,q=W>18?(Math.sin(F*4+W*.08)*.5+.5)*Math.min(4.8,(W-18)*.11):0;if(n.push(k,q-.55,j),W<7.5?s.copy(c).lerp(d,W/7.5):s.copy(d).lerp(h,Math.min(1,(W-7.5)/36)),r.push(s.r,s.g,s.b),G<a.length-1){const U=(O+1)%o,Me=G*o+O,Ae=G*o+U,Ye=(G+1)*o+O,ft=(G+1)*o+U;i.push(Me,Ae,Ye,Ae,ft,Ye)}}}const t=new se;t.setAttribute("position",new Qe(n,3)),t.setAttribute("color",new Qe(r,3)),t.setIndex(i),t.computeVertexNormals();const u=new H(t,new re({vertexColors:!0,roughness:.9,side:ke}));e.add(u);const l=[new E(24,-.45,22),new E(12.5,-.45,10.2),new E(6.2,-.45,3.8),new E(8.5,-.45,-5.5),new E(18,-.45,-20)],p=new dt(l),w=22,f=[],v=[];for(let G=0;G<=w;G++){const W=G/w,O=p.getPoint(W),F=p.getTangent(W),k=-F.z,j=F.x,q=1.45;if(f.push(O.x-k*q,O.y,O.z-j*q),f.push(O.x+k*q,O.y,O.z+j*q),G<w){const U=G*2;v.push(U,U+1,U+2,U+1,U+3,U+2)}}const y=new se;y.setAttribute("position",new Qe(f,3)),y.setIndex(v),y.computeVertexNormals(),e.add(new H(y,this.ecosystemRiverMat));const P=[new E(-14,-.46,20),new E(-4.5,-.46,8.2),new E(0,-.45,0),new E(-1.2,-.46,-12),new E(2.5,-.46,-24)],x=new dt(P),b=[],L=[];for(let G=0;G<=20;G++){const W=G/20,O=x.getPoint(W),F=x.getTangent(W),k=-F.z,j=F.x,q=.65;if(b.push(O.x-k*q,O.y,O.z-j*q),b.push(O.x+k*q,O.y,O.z+j*q),G<20){const U=G*2;L.push(U,U+1,U+2,U+1,U+3,U+2)}}const R=new se;R.setAttribute("position",new Qe(b,3)),R.setIndex(L),R.computeVertexNormals(),e.add(new H(R,new re({color:14071932,roughness:.92,side:ke})));const T=new Je(.18,.3,1.5,6),_=new re({color:7029286,roughness:.92}),N=new jt(1.35,1),C=new qt(1.1,2.6,7),A=this.isSoftwareGl?68:140,Y=this.isSoftwareGl?56:110,ae=new Be(T,_,A),I=new Be(N,this.ecosystemMeadowMat,A),V=new Be(T,_,Y),g=new Be(C,this.ecosystemMeadowMat,Y);for(let G=0;G<A;G++){const W=m(G*17+1)*Math.PI*2,O=5.2+Math.pow(m(G*19+3),.85)*32,F=Math.cos(W)*O,k=Math.sin(W)*O,j=F>4.5&&F<16&&k>-4&&k<14?2.8:0,q=F+j,U=.72+m(G*7+5)*.72,Me=-.5+(O>18?Math.min(3,(O-18)*.06):0);D.position.set(q,Me+.7*U,k),D.scale.set(U,U,U),D.rotation.set(0,W,0),D.updateMatrix(),ae.setMatrixAt(G,D.matrix),D.position.set(q,Me+2*U,k),D.scale.set(U*1.15,U*.86,U*1.15),D.updateMatrix(),I.setMatrixAt(G,D.matrix),S.setHex(G%4===0?5023300:G%3===0?3050300:2322226),I.setColorAt(G,S)}for(let G=0;G<Y;G++){const W=m(G*23+11)*Math.PI*2,O=8.5+m(G*29+7)*36,F=Math.cos(W)*O,k=Math.sin(W)*O,j=.8+m(G*13+4)*.75,q=-.5+(O>18?Math.min(3.5,(O-18)*.08):0);D.position.set(F,q+.65*j,k),D.scale.set(j*.9,j,j*.9),D.rotation.set(0,W,0),D.updateMatrix(),V.setMatrixAt(G,D.matrix),D.position.set(F,q+2.2*j,k),D.scale.set(j,j*1.15,j),D.updateMatrix(),g.setMatrixAt(G,D.matrix),S.setHex(G%3===0?1467700:1988145),g.setColorAt(G,S)}return ae.instanceMatrix.needsUpdate=!0,I.instanceMatrix.needsUpdate=!0,V.instanceMatrix.needsUpdate=!0,g.instanceMatrix.needsUpdate=!0,I.instanceColor&&(I.instanceColor.needsUpdate=!0),g.instanceColor&&(g.instanceColor.needsUpdate=!0),ae.computeBoundingSphere(),I.computeBoundingSphere(),V.computeBoundingSphere(),g.computeBoundingSphere(),e.add(ae,I,V,g),()=>{}}populateForestCanopyMotesLayer(e,o){const a=new le;a.position.y=-.82,e.add(a);const n=new H(new mo(21.5,36),new re({color:3897922,roughness:.92,metalness:0}));n.rotation.x=-Math.PI/2,n.position.y=-.02,a.add(n);const r=new H(new Mt(18.5,46,40),new re({color:2383154,roughness:.95,metalness:0}));r.rotation.x=-Math.PI/2,r.position.y=-.05,a.add(r);const i=new Je(.42,.72,1,7),c=new re({color:7029286,roughness:.94}),d=new jt(2.35,1),h=new qt(1.9,4.4,7),s=new re({color:2785079,roughness:.84}),t=this.isSoftwareGl?24:44,u=this.isSoftwareGl?18:34,l=new Be(i,c,t),p=new Be(d,s,t),w=new Be(i,c,u),f=new Be(h,s,u);for(let b=0;b<t;b++){const L=b/t*Math.PI*2+m(b*11+3)*.25,R=16.5+m(b*17+5)*24,T=Math.cos(L)*R,_=Math.sin(L)*R,N=_>2.5&&Math.abs(T)<14.5?T>=0?T+14.5:T-14.5:T,C=.85+m(b*7+2)*.55,A=6.2*C;D.position.set(N,A*.5,_),D.scale.set(C,A,C),D.rotation.set(0,L,0),D.updateMatrix(),l.setMatrixAt(b,D.matrix),D.position.set(N,A+.65*C,_),D.scale.set(C*1.15,C*.78,C*1.15),D.updateMatrix(),p.setMatrixAt(b,D.matrix),S.setHex(b%3===0?3905090:b%2===0?2520372:1924651),p.setColorAt(b,S)}for(let b=0;b<u;b++){const L=b/u*Math.PI*2+m(b*23+7)*.3,R=19+m(b*29+11)*26,T=Math.cos(L)*R,_=Math.sin(L)*R,N=_>2.5&&Math.abs(T)<15.5?T>=0?T+15.5:T-15.5:T,C=.9+m(b*13+4)*.65,A=5.4*C;D.position.set(N,A*.5,_),D.scale.set(C*.85,A,C*.85),D.rotation.set(0,L,0),D.updateMatrix(),w.setMatrixAt(b,D.matrix),D.position.set(N,A+1.4*C,_),D.scale.set(C,C*1.15,C),D.updateMatrix(),f.setMatrixAt(b,D.matrix),S.setHex(b%2===0?1467700:1988145),f.setColorAt(b,S)}l.instanceMatrix.needsUpdate=!0,p.instanceMatrix.needsUpdate=!0,w.instanceMatrix.needsUpdate=!0,f.instanceMatrix.needsUpdate=!0,p.instanceColor&&(p.instanceColor.needsUpdate=!0),f.instanceColor&&(f.instanceColor.needsUpdate=!0),l.computeBoundingSphere(),p.computeBoundingSphere(),w.computeBoundingSphere(),f.computeBoundingSphere(),a.add(l,p,w,f);const v=this.isSoftwareGl?28:64,y=new Float32Array(v*3);for(let b=0;b<v;b++)y[b*3]=(m(b*3+1)-.5)*18,y[b*3+1]=m(b*3+2)*6.5,y[b*3+2]=(m(b*3+3)-.5)*18;const P=new se;P.setAttribute("position",new B(y,3));const x=new be(P,new fo({map:o,color:16707722,size:.32,opacity:.55,blending:he,depthWrite:!1}));return a.add(x),b=>{x.rotation.y+=b*.06}}populateLeafAndFurMicroLayer(e,o,a){let n=!1;return eo(async()=>{const{buildForestMicroDiorama:r}=await import("./ForestMicroDioramaBuilder-nrEHF25k.js");return{buildForestMicroDiorama:r}},__vite__mapDeps([0,1,2]),import.meta.url).then(({buildForestMicroDiorama:r})=>{if(n||!o.parent)return;n=!0;const i=r(o,a,this.isSoftwareGl,this.activeForestSpecimenId);this.forestDiorama=i,e.materials=this.collectLayerMaterials(o),i.setActiveSpecimen(this.activeForestSpecimenId)}),(r,i)=>{var c;(c=this.forestDiorama)==null||c.tick(r,i)}}populateBiologicalCellsLayer(e){const o=new re({color:1096065,emissive:413243,emissiveIntensity:.42,roughness:.32,opacity:.55}),a=5.6,n=[[0,0],[9.9,0],[-9.9,0],[4.95,8.55],[-4.95,8.55],[4.95,-8.55],[-4.95,-8.55]];for(let h=0;h<n.length;h++){const[s,t]=n[h],u=new H(new Je(a,a,3.8,6,1,!0),o);u.position.set(s,0,t),e.add(u)}const r=new re({color:8490232,emissive:4405450,emissiveIntensity:.55,roughness:.28,transparent:!0}),i=new H(new ye(2.2,24,24),r);this.cellNucleusMesh=i,this.cellNucleusMat=r,e.add(i);const c=new le,d=new re({color:2278750,emissive:1332013,emissiveIntensity:.48,roughness:.28});for(let h=0;h<16;h++){const s=h/16*Math.PI*2,t=new H(new ye(.56,14,14),d);t.scale.set(1.55,.58,.95),t.position.set(Math.cos(s)*3.9,Math.sin(s*2)*.45,Math.sin(s)*3.9),t.rotation.y=-s,c.add(t)}return e.add(c),e.rotation.x=.58,this.registerMarkerAnchor({id:"marker_cell_dna_chromatin",label:"Chromatin DNA Helix",sublabel:"3.4 nm Pitch · Inside Nucleus",node:i,layerBandId:"biological_cells",minLog:-8,maxLog:-3.6,targetLogMeters:-8.47,colorCss:"#2dd4bf",physicalRadiusWorldAtOneToOne:.002}),h=>{c.rotation.y+=h*.3}}ensureChromatinBridgeBuilt(){if(this.chromatinBridgeGroup)return;const e=new le;e.name="scale_bridge_chromatin_nucleosome",e.visible=!1,e.matrixWorldAutoUpdate=!1,e.rotation.z=.24,ht(e),this.rootGroup.add(e),this.chromatinBridgeGroup=e,this.chromatinBridgeMats.length=0,this.glowCoolTex||(this.glowCoolTex=this.createSoftRadialTexture("rgba(235,248,255,1)","rgba(56,189,248,0.38)"),this.glowCoolTex.userData.sharedAsset=!0);const o=this.glowCoolTex,a=new Te({map:o,color:3718648,opacity:.42,transparent:!0,blending:he,depthWrite:!1}),n=new Re(a);n.scale.setScalar(24),e.add(n),this.chromatinBridgeMats.push({mat:a,baseOpacity:.42,defaultDepthWrite:!1});const r=this.isSoftwareGl?28:44,i=26,c=5.4,d=4.5,h=new Je(.72,.72,.48,12),s=new re({color:6514417,emissive:3616931,emissiveIntensity:.52,roughness:.28,transparent:!0,opacity:.96}),t=new Be(h,s,r),u=[];for(let v=0;v<r;v++){const y=v/(r-1),P=y*Math.PI*2*d,x=(y-.5)*i,b=c*(.88+.14*Math.sin(y*Math.PI*3)),L=Math.cos(P)*b,R=Math.sin(P)*b;u.push(new E(L,x,R)),D.position.set(L,x,R),D.rotation.set(.35,-P,Math.PI*.5+.22),D.scale.setScalar(.92+.16*Math.sin(v*1.7)),D.updateMatrix(),t.setMatrixAt(v,D.matrix),S.setHex(v%3===0?8490232:v%2===0?3718648:3003583),t.setColorAt(v,S)}t.instanceMatrix.needsUpdate=!0,t.instanceColor&&(t.instanceColor.needsUpdate=!0),t.computeBoundingSphere(),e.add(t),this.chromatinBridgeMats.push({mat:s,baseOpacity:.96,defaultDepthWrite:!0});const l=new dt(u),p=new vo(l,this.isSoftwareGl?64:112,.2,8,!1),w=new re({color:3003583,emissive:889992,emissiveIntensity:.62,roughness:.24,transparent:!0,opacity:.92}),f=new H(p,w);e.add(f),this.chromatinBridgeMats.push({mat:w,baseOpacity:.92,defaultDepthWrite:!0})}populateDnaHelixLayer(e,o){const a=new le;a.rotation.z=.28,e.add(a);const n=new Re(new Te({map:o,color:3003583,opacity:.44,blending:he,depthWrite:!1}));n.scale.setScalar(26),e.add(n);const r=this.isSoftwareGl?28:44,i=38,c=5.4,d=new re({color:3718648,emissive:223649,emissiveIntensity:.45,roughness:.24,transparent:!0}),h=new re({color:16020150,emissive:10295117,emissiveIntensity:.45,roughness:.24,transparent:!0}),t=[3462041,16498468,6333946,16007006].map(p=>new re({color:p,emissive:p,emissiveIntensity:.34,roughness:.32,transparent:!0})),u=new ye(.72,12,12),l=new Je(.22,.22,c*.92,8);for(let p=0;p<r;p++){const f=(p/(r-1)-.5)*i,v=p*(Math.PI*2/10.5),y=v+2.42,P=Math.cos(v)*c,x=Math.sin(v)*c,b=Math.cos(y)*c,L=Math.sin(y)*c,R=new H(u,d);R.position.set(P,f,x);const T=new H(u,h);T.position.set(b,f,L),a.add(R,T),te.set(b-P,0,L-x);const _=te.length();te.normalize();const N=new H(l,t[p%4]);N.position.set(P+te.x*_*.25,f,x+te.z*_*.25),N.quaternion.setFromUnitVectors(mt,te),N.scale.set(1,_*.48/(c*.92),1);const C=new H(l,t[(p+2)%4]);C.position.set(P+te.x*_*.75,f,x+te.z*_*.75),C.quaternion.copy(N.quaternion),C.scale.copy(N.scale),a.add(N,C)}return p=>{a.rotation.y+=p*.42}}populateAtomicOrbitalsLayer(e,o){this.atomicNuclearClusterGroup=new le;const a=new H(new ye(1,16,16),new Ke({color:16478597}));this.atomicNuclearClusterGroup.add(a),e.add(this.atomicNuclearClusterGroup);const n=this.createSinglePointGlint(16007006,11,.45);e.add(n);const r=new ue;e.add(r),this.registerMarkerAnchor({id:"marker_c12_nucleus",label:"Carbon-12 Nucleus",sublabel:"5.4 fm · 1/63,000 of Atom",node:r,layerBandId:"atomic_orbitals",minLog:-13.8,maxLog:-9,targetLogMeters:-14.27,colorCss:"#f43f5e",physicalRadiusWorldAtOneToOne:3e-4});const i=this.isSoftwareGl?1100:3800,c=new Float32Array(i*3),d=new Float32Array(i*3),h=new Float32Array(i),s=new Float32Array(i);for(let l=0;l<i;l++){const p=l%6;let w=0,f=0,v=0;if(p<2){const y=Math.pow(m(l*5+1),.65)*3.8,P=Math.acos(2*m(l*5+2)-1),x=m(l*5+3)*Math.PI*2;w=y*Math.sin(P)*Math.cos(x),f=y*Math.cos(P),v=y*Math.sin(P)*Math.sin(x),S.setRGB(.95,.88,.55)}else{const y=l%3,P=m(l*5+4)<.5?-1:1,x=4.2+Math.pow(m(l*5+1),.75)*14.2,b=(1.2+x*.28)*(m(l*5+2)+m(l*5+3)-1),L=(1.2+x*.28)*(m(l*7+1)+m(l*7+2)-1);y===0?(w=P*x,f=b,v=L,S.setRGB(.22,.74,.98)):y===1?(w=b,f=P*x,v=L,S.setRGB(.5,.55,.98)):(w=b,f=L,v=P*x,S.setRGB(.18,.84,.75))}c[l*3]=w,c[l*3+1]=f,c[l*3+2]=v,d[l*3]=S.r,d[l*3+1]=S.g,d[l*3+2]=S.b,h[l]=.85+m(l*3+3)*1.1,s[l]=.35+m(l*3+4)*.45}const t=new se;t.setAttribute("position",new B(c,3)),t.setAttribute("color",new B(d,3)),t.setAttribute("aScale",new B(h,1)),t.setAttribute("aLuminosity",new B(s,1)),this.atomicCloudPoints=new be(t,De({baseSize:22,maxPixelSize:28,diffractionStrength:0,opacity:.9})),e.add(this.atomicCloudPoints);const u=new Re(new Te({map:o,color:3718648,opacity:.52,blending:he,depthWrite:!1}));return u.scale.setScalar(30),this.atomicOrbitalsWaveHalo=u,e.add(u),this.electronMarkers=[],(l,p,w)=>{const f=Z.clamp(this.fineStructureRatio,.55,2.3),v=Z.clamp(1/f,.45,2.2);if(e.rotation.y+=l*.14*f,this.atomicCloudPoints&&this.atomicCloudPoints.scale.setScalar(v),u.scale.setScalar(26*v),this.atomicNuclearClusterGroup){const y=19*Math.pow(15882343598621413e-21,w);this.atomicNuclearClusterGroup.scale.setScalar(Math.max(3e-4,y))}}}populateAtomicNucleusLayer(e,o){const a=new re({color:16007006,emissive:10424889,emissiveIntensity:.62,roughness:.18,metalness:.12}),n=new re({color:3718648,emissive:481669,emissiveIntensity:.62,roughness:.18,metalness:.12}),r=new ye(2.65,this.isSoftwareGl?18:28,20),i=(1+Math.sqrt(5))/2,c=[[0,1,i],[0,-1,i],[0,1,-i],[0,-1,-i],[1,i,0],[-1,i,0],[1,-i,0],[-1,-i,0],[i,0,1],[-i,0,1],[i,0,-1],[-i,0,-1]];this.nucleonMeshes=[];for(let s=0;s<c.length;s++){const t=new E(c[s][0],c[s][1],c[s][2]).multiplyScalar(2.52),u=new H(r,s%2===0?a:n);u.position.copy(t),e.add(u),this.nucleonMeshes.push({mesh:u,basePos:t,phase:s*.85})}const d=new Re(new Te({map:o,color:16478597,opacity:.45,blending:he,depthWrite:!1}));d.scale.setScalar(20),e.add(d);const h=new ue;return e.add(h),this.registerMarkerAnchor({id:"marker_valence_quarks",label:"u-u-d Valence Quarks",sublabel:"10^-18 m · QCD Confinement",node:h,layerBandId:"atomic_nucleus",minLog:-17.5,maxLog:-13.8,targetLogMeters:-18,colorCss:"#c084fc",physicalRadiusWorldAtOneToOne:.004}),(s,t)=>{e.rotation.y+=s*.32;for(let u=0;u<this.nucleonMeshes.length;u++){const l=this.nucleonMeshes[u],p=1+Math.sin(t*9+l.phase)*.06;l.mesh.position.copy(l.basePos).multiplyScalar(p)}}}populateQuarksGluonsLayer(e,o){const a=this.createSinglePointGlint(12616956,16,.55);e.add(a);const n=new H(new ye(14,32,24),Ba({sunDir:xe,rayleighColor:new fe(.55,.36,.96),intensity:.95}));e.add(n);const r=[{angle:0,hex:16007006},{angle:Math.PI*2/3,hex:2278750},{angle:Math.PI*4/3,hex:3718648}],i=Yt(.85);this.quarkMeshes=[];for(let c=0;c<r.length;c++){const d=r[c],h=new E(Math.cos(d.angle)*7.8,Math.sin(d.angle)*7.8,0),s=new H(new ye(1.15,20,20),new Ke({color:16777215}));s.position.copy(h);const t=new Re(new Te({map:o,color:d.hex,opacity:.92,blending:he,depthWrite:!1}));t.scale.setScalar(8.2),s.add(t),e.add(s);const u=new H(new ze(1.6,1,1,10),i);e.add(u),this.quarkMeshes.push({mesh:s,basePos:h,tube:u,phase:c*2.1})}return(c,d)=>{e.rotation.z+=c*.25,e.rotation.y+=c*.2;for(let h=0;h<this.quarkMeshes.length;h++){const s=this.quarkMeshes[h];s.mesh.position.set(s.basePos.x+Math.sin(d*6+s.phase)*1.1,s.basePos.y+Math.cos(d*5.4+s.phase)*1.1,Math.sin(d*6.8+s.phase)*1.2);const t=s.mesh.position.length();s.tube.position.copy(s.mesh.position).multiplyScalar(.5),te.copy(s.mesh.position).normalize(),s.tube.quaternion.setFromUnitVectors(mt,te),s.tube.scale.set(1+Math.sin(d*12+s.phase)*.2,t,1)}}}populateSingleElectronLayer(e,o){const a=this.createSinglePointGlint(14742270,28,.92);e.add(a);const n=new Re(new Te({map:o,color:2282478,opacity:.52,blending:he,depthWrite:!1}));n.scale.setScalar(13),this.singleElectronHalo=n,e.add(n);const r=this.isSoftwareGl?600:2200,i=new Float32Array(r*3),c=new Float32Array(r*3),d=new Float32Array(r),h=new Float32Array(r);for(let u=0;u<r;u++){const l=u/r*Math.PI*2,p=m(u*5+1)*Math.PI*2,w=2.4*Math.pow(m(u*5+2),.6),f=7.2;i[u*3]=(f+w*Math.cos(p))*Math.cos(l),i[u*3+1]=w*Math.sin(p)*1.4,i[u*3+2]=(f+w*Math.cos(p))*Math.sin(l),S.setHSL(.52+.08*Math.sin(l*2),.92,.68),c[u*3]=S.r,c[u*3+1]=S.g,c[u*3+2]=S.b,d[u]=.75+m(u*5+3)*1.1,h[u]=.55}const s=new se;s.setAttribute("position",new B(i,3)),s.setAttribute("color",new B(c,3)),s.setAttribute("aScale",new B(d,1)),s.setAttribute("aLuminosity",new B(h,1));const t=new be(s,De({baseSize:16,maxPixelSize:24,diffractionStrength:0,opacity:.92}));return t.rotation.x=.35,this.singleElectronTorus=t,e.add(t),(u,l)=>{const p=Z.clamp(this.fineStructureRatio,.55,2.3),w=Z.clamp(1/Math.sqrt(p),.72,1.35);t.scale.setScalar(w),t.rotation.y+=u*1.4*p,n.scale.setScalar((10.5+Math.sin(l*5*p)*.8)*w)}}populateSinglePhotonLayer(e,o){const a=this.isSoftwareGl?64:128;this.photonElectricPositions=new Float32Array(a*3),this.photonMagneticPositions=new Float32Array(a*3);const n=new se;n.setAttribute("position",new B(this.photonElectricPositions,3));const r=new se;r.setAttribute("position",new B(this.photonMagneticPositions,3)),this.photonElectricLine=new Et(n,new Vt({color:16638023,transparent:!0,opacity:.95,blending:he})),this.photonMagneticLine=new Et(r,new Vt({color:3718648,transparent:!0,opacity:.95,blending:he})),e.add(this.photonElectricLine,this.photonMagneticLine),this.photonVectorGroup=new le;const i=28,c=new Je(.08,.08,1,6),d=new Ke({color:16707722,transparent:!0,opacity:.88,blending:he,depthWrite:!1}),h=new Ke({color:3718648,transparent:!0,opacity:.88,blending:he,depthWrite:!1});for(let u=0;u<i;u++){const l=u/(i-1)-.5,p=l*28,w=new H(c,d);w.position.set(p,0,0),w.userData.barNormX=l,w.userData.isElectric=!0;const f=new H(c,h);f.position.set(p,0,0),f.rotation.x=Math.PI/2,f.userData.barNormX=l,f.userData.isElectric=!1,this.photonVectorGroup.add(w,f)}e.add(this.photonVectorGroup);const s=this.createSinglePointGlint(16707722,24,.65);e.add(s);const t=new Re(new Te({map:o,color:16710083,transparent:!0,opacity:.92,blending:he,depthWrite:!1}));return t.scale.setScalar(12),this.singlePhotonCore=t,e.add(t),e.rotation.y=-.35,e.rotation.x=.22,this.updatePhotonWavePacket(0),(u,l)=>{this.updatePhotonWavePacket(l)}}updatePhotonWavePacket(e){if(!this.photonElectricPositions||!this.photonMagneticPositions||!this.photonElectricLine||!this.photonMagneticLine)return;const o=this.photonElectricPositions.length/3,a=Z.clamp(this.fineStructureRatio,.55,2.3),n=26*Z.clamp(.75+.25*a,.65,1.65),r=Z.clamp(.82+.18*a,.7,1.35),i=-e*(8.5*(.8+.2*a));for(let c=0;c<o;c++){const d=c/(o-1)-.5,h=d*30,s=Math.exp(-d*d*14)*7.8*r,t=Math.sin(d*n+i)*s;this.photonElectricPositions[c*3]=h,this.photonElectricPositions[c*3+1]=t,this.photonElectricPositions[c*3+2]=0,this.photonMagneticPositions[c*3]=h,this.photonMagneticPositions[c*3+1]=0,this.photonMagneticPositions[c*3+2]=t}if(this.photonElectricLine.geometry.attributes.position.needsUpdate=!0,this.photonMagneticLine.geometry.attributes.position.needsUpdate=!0,this.photonVectorGroup){const c=this.photonVectorGroup.children;for(let d=0;d<c.length;d++){const h=c[d],s=h.userData.barNormX,t=Math.exp(-s*s*14)*7.8*r,u=Math.sin(s*n+i)*t,l=Math.max(.05,Math.abs(u));h.userData.isElectric?(h.position.y=u*.5,h.scale.set(1,l,1)):(h.position.z=u*.5,h.scale.set(1,l,1))}}}populatePlanckQuantumFoamLayer(e,o){const a=this.isSoftwareGl?20:36,n=new ze(36,36,a,a);n.rotateX(-Math.PI/2),this.planckFoamGridGeo=n;const r=n.attributes.position.count;this.planckFoamBaseZ=new Float32Array(r*2);const i=new Float32Array(r*3);for(let s=0;s<r;s++){const t=n.attributes.position.getX(s),u=n.attributes.position.getZ(s);this.planckFoamBaseZ[s*2]=t,this.planckFoamBaseZ[s*2+1]=u;const l=Math.hypot(t,u),p=1-Q(7,17.5,l);i[s*3]=.52*p,i[s*3+1]=.56*p,i[s*3+2]=1*p}n.setAttribute("color",new B(i,3));const c=new H(n,new Ke({vertexColors:!0,wireframe:!0,transparent:!0,opacity:.52,blending:he,depthWrite:!1}));c.position.y=-2.2,e.add(c);const d=this.createSinglePointGlint(15235577,20,.55);e.add(d);const h=new Re(new Te({map:o,color:14742270,transparent:!0,opacity:.88,blending:he,depthWrite:!1}));return h.scale.setScalar(9.5),e.add(h),(s,t)=>{if(!this.planckFoamGridGeo||!this.planckFoamBaseZ)return;const u=this.planckFoamGridGeo.attributes.position;for(let l=0;l<u.count;l++){const p=this.planckFoamBaseZ[l*2],w=this.planckFoamBaseZ[l*2+1],f=Math.sin(p*.55+t*4.2)*Math.cos(w*.55-t*3.7)*2.4+Math.sin((p+w)*.9+t*6.5)*.95;u.setY(l,f)}u.needsUpdate=!0}}buildWoodlandCapybaraGrove(){const e=new re({color:6044193,roughness:.9}),o=new re({color:1467700,roughness:.8}),a=[],n=18;for(let h=0;h<n;h++){const s=h/n*Math.PI*2+.19;if(Math.abs(Math.sin(s*2))>.84)continue;const t=27.5+h%3*1.9;a.push({x:Math.cos(s)*t,z:Math.sin(s)*t,s:.85+h%3*.22})}const r=new Be(new Je(.28,.42,2.6,7),e,a.length);r.userData.ignoreCameraFade=!0;const i=new Be(new qt(1.65,2.4,8),o,a.length*3);i.userData.ignoreCameraFade=!0;for(let h=0;h<a.length;h++){const s=a[h];D.position.set(s.x,1.3*s.s,s.z),D.rotation.set(0,h*.7,0),D.scale.setScalar(s.s),D.updateMatrix(),r.setMatrixAt(h,D.matrix);for(let t=0;t<3;t++){const u=s.s*(1-t*.22);D.position.set(s.x,(2.3+t*1.35)*s.s,s.z),D.scale.set(u,s.s,u),D.updateMatrix(),i.setMatrixAt(h*3+t,D.matrix)}}r.instanceMatrix.needsUpdate=!0,i.instanceMatrix.needsUpdate=!0,r.computeBoundingSphere(),i.computeBoundingSphere(),this.forestGroveGroup.add(r,i);const c=[{x:4.8,z:4.6,scale:.92,hat:"flower",skin:"classic",radius:1.1,speed:.55},{x:6.1,z:5.5,scale:.58,hat:"yuzu",skin:"golden",radius:.85,speed:.82},{x:-4.6,z:5.8,scale:.88,hat:"yuzu",skin:"cocoa",radius:1,speed:.48},{x:10.2,z:-6.2,scale:.95,hat:"none",skin:"classic",radius:1.25,speed:.52},{x:-6.2,z:-5.4,scale:.64,hat:"flower",skin:"sakura",radius:.9,speed:.74}],d=2;for(let h=0;h<c.length;h++){const s=c[h],t=no.createCapybara(s.hat,s.scale,s.skin,[],d);t.traverse(u=>{u.userData.ignoreCameraFade=!0}),t.position.set(s.x,0,s.z),this.forestGroveGroup.add(t),this.woodlandCapys.push({capy:t,anchorX:s.x,anchorZ:s.z,orbitRadius:s.radius,speed:s.speed,phase:h*1.35})}}tickWoodlandCapys(e){if(!(!Number.isFinite(e)||e<=0)){this.woodlandElapsed+=e;for(let o=0;o<this.woodlandCapys.length;o++){const a=this.woodlandCapys[o],n=this.woodlandElapsed*a.speed+a.phase,r=a.anchorX+Math.cos(n)*a.orbitRadius,i=a.anchorZ+Math.sin(n)*a.orbitRadius,c=r-a.capy.position.x,d=i-a.capy.position.z;a.capy.position.x=r,a.capy.position.z=i,Math.abs(c)+Math.abs(d)>1e-4&&(a.capy.rotation.y=Math.atan2(c,d)),a.capy.position.y=Math.abs(Math.sin(n*3.2))*.04}}}updateForLogScale(e,o,a,n,r,i=1,c=!1,d="natural",h=!1,s=!1,t="capytorio"){var b,L,R,T,_,N,C,A,Y,ae,I,V,g,G,W,O,F,k,j,q,U,Me,Ae,Ye,ft,na,ra,la;this.ensureLayersBuilt(),this.elapsed+=o;const u=Z.clamp(i,.28,1),l=d==="hubble"?.92:.18;this.rootGroup.visible=!0,this.rootGroup.matrixWorldAutoUpdate=!0,this.rootGroup.position.copy(n);const p=Q(3.8,5.8,e)*(1-Q(27.2,29,e)),w=.46*Q(-15.2,-18.2,e);p>.01||w>.01?(this.celestialBackdropGroup.visible=!0,this.celestialBackdropGroup.matrixWorldAutoUpdate=!0,this.celestialBackdropGroup.position.copy(n),this.celestialStarPoints&&this.celestialStarMat&&(this.celestialStarPoints.visible=p>.01,this.celestialStarMat.opacity=p),this.quantumFieldPoints&&this.quantumFieldMat&&(this.quantumFieldPoints.visible=w>.01,this.quantumFieldMat.opacity=w,this.quantumFieldPoints.rotation.y+=o*.035)):(this.celestialBackdropGroup.visible=!1,this.celestialBackdropGroup.matrixWorldAutoUpdate=!1);let f=0,v=this.layers.length-1;for(let Se=0;Se<this.layers.length-1;Se++){const K=this.layers[Se].spec.logMeters,Ne=this.layers[Se+1].spec.logMeters;if(e<=K&&e>=Ne){f=Se,v=Se+1;break}}if(e>this.layers[0].spec.logMeters)r.setHex(this.layers[0].spec.skyHex);else if(e<this.layers[this.layers.length-1].spec.logMeters)r.setHex(this.layers[this.layers.length-1].spec.skyHex);else{const Se=this.layers[f].spec,K=this.layers[v].spec,Ne=Math.max(.001,Se.logMeters-K.logMeters),at=Z.clamp((Se.logMeters-e)/Ne,0,1),Ze=at*at*(3-2*at);S.setHex(Se.skyHex),lt.setHex(K.skyHex),r.copy(S).lerp(lt,Ze)}let y=this.layers[0],P=1/0;for(let Se=0;Se<this.layers.length;Se++){const K=this.layers[Se],Ne=K.spec.logMeters,at=Math.abs(Ne-e);at<P&&(P=at,y=K);let Ze=Ne-e,ca=1;e<=-20&&a!=="auto"&&(a==="electron"&&K.spec.id==="single_electron"?Ze=Z.clamp(Ze,-.35,.35):a==="photon"&&K.spec.id==="single_photon"?Ze=Z.clamp(Ze,-.35,.35):(a==="electron"&&K.spec.id==="single_photon"||a==="photon"&&K.spec.id==="single_electron")&&(ca=.14));const pe=K.spec.id,ua=pe==="multiverse",ha=pe==="big_bang",pa=pe==="universe",da=pe==="observable",Ct=pe==="galaxy",ma=pe==="stellar_systems",Za=pe==="nebulas",fa=pe==="planetary_system",At=pe==="planet",Gt=pe==="atmosphere",Lt=pe==="land_masses",Bt=pe==="ecosystems",Rt=pe==="capybara_forest",vt=pe==="leaf_fur_micro",Tt=pe==="biological_cells",va=pe==="dna_molecules",ya=pe==="atomic_orbitals",Ot=pe==="atomic_nucleus",Dt=pe==="quarks_gluons",It=pe==="single_electron",kt=pe==="single_photon",$a=pe==="planck_quantum_foam";if(s&&(Gt||Lt||Bt||Rt||vt)){K.group.visible&&(K.group.visible=!1),K.group.matrixWorldAutoUpdate=!1;continue}let Fe=Ze*u;if(vt&&e>-2)if(e<=.8){const ee=(.8-e)/2.8;Fe=Z.lerp(-.18,0,ee)}else Fe=-.18-(e-.8)*u;let ie=1.65;ua?ie=2.6:ha?ie=2.2:pa?ie=2.6:da?ie=2.8:Ct?ie=3.55:ma?ie=4.45:Za?ie=2.05:fa?ie=1.65:At?ie=s?6.5:3.35:Gt?ie=s?1.45:.65:Lt?ie=1.15:Bt?ie=1.25:Rt||vt||Tt?ie=2:va?ie=1.6:ya?ie=3.8:Ot?ie=1.65:Dt||It?ie=1.45:kt&&(ie=1.25);let ve=-2.45;if(ha?ve=-3:pa||da?ve=-2.6:ma?ve=-4.6:fa?ve=-2.6:At?ve=-3.45:Gt?ve=s?-1.25:-.75:Lt?ve=-.95:Bt?ve=-1.05:Rt?ve=-1:vt?ve=-2.85:Tt?ve=-1.65:va?ve=-1.75:ya?ve=-2.8:Ot||Dt?ve=-4.8:(It||kt||$a)&&(ve=-5.8),Fe>ie||Fe<ve){K.group.visible&&(K.group.visible=!1),K.group.matrixWorldAutoUpdate=!1;continue}let ce=1;const ga=io(pe,e,u,s,h);if(ga>=0)ce=ga;else if(Ct)Fe<0?ce=Q(ve,-.32,Fe):ce=1-Q(3.15,ie,Fe);else if(Fe<0)ce=Q(ve,-.32,Fe);else{const J=Ot||Dt||It||kt?.22:ie>2.2?ie*.48:.35;ce=1-Q(J,ie,Fe)}if(ce*=ca,ce<=.008){K.group.visible=!1,K.group.matrixWorldAutoUpdate=!1;continue}K.populated||this.populateScaleLayer(K);const Ka=Math.pow(10,Fe);K.group.visible=!0,K.group.matrixWorldAutoUpdate=!0,K.group.scale.setScalar(Ka);const Ft=((b=this.pendingProceduralBiome)==null?void 0:b.cloudDensity)!==void 0?this.pendingProceduralBiome.cloudDensity:1;for(let ee=0;ee<K.materials.length;ee++){const J=K.materials[ee];if(At){J.shaderTimeUniform&&(J.shaderTimeUniform.value=this.elapsed),J.shaderHubbleUniform&&(J.shaderHubbleUniform.value=l);continue}const We=this.atmosphereCloudMats.includes(J.mat),Ge=Math.min(1,J.baseOpacity*ce*(We?Ft:1));J.shaderOpacityUniform?J.shaderOpacityUniform.value=Ge:J.mat.opacity=Ge,J.shaderTimeUniform&&(J.shaderTimeUniform.value=this.elapsed),J.shaderHubbleUniform&&(J.shaderHubbleUniform.value=l),J.mat.depthWrite=ce>.14?J.defaultDepthWrite:!1}if(Tt&&this.cellNucleusMesh&&this.cellNucleusMat){const ee=ce*ao(e);this.cellNucleusMesh.visible=ee>.01,this.cellNucleusMat.opacity=ee,this.cellNucleusMat.depthWrite=ee>.14}if(ua&&this.multiverseHomeBubbleMesh&&this.multiverseHomeBubbleMat){const ee=ce*Q(29.15,29.75,e);this.multiverseHomeBubbleMesh.visible=ee>.01,(L=this.multiverseHomeBubbleMat.uniforms)!=null&&L.uOpacity?this.multiverseHomeBubbleMat.uniforms.uOpacity.value=.94*ee:this.multiverseHomeBubbleMat.opacity=.94*ee}if(K.tickFn&&K.tickFn(o,this.elapsed,u,c),Ct&&this.spiralGalaxySpinGroup){const ee=ro(e);this.lastGalaxyFocusBlend=ee.galaxyFocusBlend;const J=this.spiralGalaxySpinGroup.rotation.y,We=Math.cos(J),Ge=Math.sin(J),Le=ee.armOffsetX*We+ee.armOffsetZ*Ge,ne=-ee.armOffsetX*Ge+ee.armOffsetZ*We;this.spiralGalaxySpinGroup.position.set(Le,ee.armOffsetY,ne);const me=ce*Q(17.95,19.45,e);if(this.spiralGalaxyDiscMesh&&this.spiralGalaxyDiscMat&&(this.spiralGalaxyDiscMesh.visible=me>.01,(R=this.spiralGalaxyDiscMat.uniforms)!=null&&R.uOpacity&&(this.spiralGalaxyDiscMat.uniforms.uOpacity.value=.95*me)),this.spiralGalaxyBulgeHalo){const Pe=this.spiralGalaxyBulgeHalo.material,He=me*Q(18.6,20.2,e);Pe.opacity=.36*He,this.spiralGalaxyBulgeHalo.visible=He>.01}const ot=Z.lerp(.34,1,Q(20.85,19.55,e)),ut=Q(17.7,18.85,e);for(let Pe=0;Pe<this.spiralGalaxyArmRibbons.length;Pe++){const He=this.spiralGalaxyArmRibbons[Pe],je=.62*ce*ot*ut;He.visible=je>.008;const $e=He.material;(T=$e.uniforms)!=null&&T.uOpacity&&($e.uniforms.uOpacity.value=je)}}if(K.spec.id==="stellar_systems"&&this.solarEclipticGroup&&this.capyEarthPlanet){this.solarMapBlend01=Pa(e),this.solarFocusContainer&&(this.solarFocusContainer.rotation.x=.34*(1-this.solarMapBlend01));let ee=0;const J=this.solarPlanetsByCapytorioId.get(this.focusedCapytorioPlanetId)??this.capyEarthPlanet;if(e>=3.2&&e<=14.5){const Le=((_=this.solarFocusContainer)==null?void 0:_.rotation.x)??.34;if(this.interplanetarySolarFocusActive){const ne=this.solarPlanetsByCapytorioId.get(this.interplanetaryFromPlanetId)??J,me=this.solarPlanetsByCapytorioId.get(this.interplanetaryToPlanetId)??J,ot=Math.hypot(ne.bodyMesh.position.x,ne.bodyMesh.position.z),ut=Math.hypot(me.bodyMesh.position.x,me.bodyMesh.position.z),Pe=Ht(e,ot,ne.pivot.rotation.y,Le),He=Pe.eclipticOffsetX,je=Pe.eclipticOffsetY,$e=Pe.eclipticOffsetZ,qe=Pe.sunDirX,yt=Pe.sunDirY,gt=Pe.sunDirZ,st=Pe.focusBlend,Ee=Ht(e,ut,me.pivot.rotation.y,Le),Ve=Z.clamp(this.interplanetarySolarFocusT,0,1);ee=st+(Ee.focusBlend-st)*Ve,this.solarEclipticGroup.position.set(He+(Ee.eclipticOffsetX-He)*Ve,je+(Ee.eclipticOffsetY-je)*Ve,$e+(Ee.eclipticOffsetZ-$e)*Ve),ee>.05&&xe.set(qe+(Ee.sunDirX-qe)*Ve,yt+(Ee.sunDirY-yt)*Ve,gt+(Ee.sunDirZ-gt)*Ve).normalize()}else{const ne=Math.hypot(J.bodyMesh.position.x,J.bodyMesh.position.z),me=Ht(e,ne,J.pivot.rotation.y,Le);ee=me.focusBlend,this.solarEclipticGroup.position.set(me.eclipticOffsetX,me.eclipticOffsetY,me.eclipticOffsetZ),me.focusBlend>.05&&xe.set(me.sunDirX,me.sunDirY,me.sunDirZ).normalize()}}else this.solarEclipticGroup.position.set(0,0,0);const We=ee<.25&&e>=11.2||this.solarMapBlend01>.15;for(let Le=0;Le<this.solarPlanets.length;Le++){const ne=this.solarPlanets[Le];ne.glintPoint.visible=We;const me=Math.max(ne.bodyMesh.scale.x*1.8,ne.currentOrbitWorldR*.095,.22);ne.hitProxyMesh.scale.setScalar(me)}const Ge=(1-Q(1.4,3.6,Fe))*(1-ee*.9);if(this.solarCoronaSprite){const Le=Z.clamp(.72+.14*Z.clamp(this.fineStructureRatio,.55,2.2),.45,.98)*Z.clamp(Ge,0,1)*ce;this.solarCoronaSprite.visible=Le>.015;const ne=this.solarCoronaSprite.material;ne.opacity=Le}this.sunStarBeacon&&(this.sunStarBeacon.visible=Ge>.02)}if(K.spec.id==="planet"&&this.planetGlobeContainer&&this.planetSurfaceAlignGroup){const ee=this.focusedCapytorioPlanetId==="nauvis"&&t==="forest",J=lo(e,ea,ee?Na:za,ee?Wa:_a),We=J.surfaceFocusBlend;this.planetGlobeContainer.position.set(J.planetOffsetX,J.planetOffsetY,J.planetOffsetZ),this.planetSurfaceAnchorGroup&&(this.planetSurfaceAnchorGroup.rotation.y=ee?Math.PI:0,this.planetSurfaceAnchorGroup.position.set(J.surfaceTargetX*(1-We),J.surfaceTargetY*(1-We),J.surfaceTargetZ*(1-We))),this.planetSurfaceAlignGroup.quaternion.slerpQuaternions(Go,ee?Bo:Lo,We);const Ge=Q(6.8,3,e),Le=Q(4.75,3.55,e),ne=s&&e<=5.45,me=this.hasNauvisPlanetMap&&!ee?1:0,ot=s?Q(5.78,4.92,e):0,ut=Q(2.62,4.18,e),Pe=1-Q(4.68,5.36,e),He=1-Q(5.45,6.25,e),je=s?ut*(.32*Pe+.1*(1-Pe))*He:0,$e=Wt(this.focusedCapytorioPlanetId);S.setHex($e.skyHorizonHex),(C=(N=this.capyEarthBodyMat)==null?void 0:N.uniforms)!=null&&C.uNauvisBlend&&(this.capyEarthBodyMat.uniforms.uNauvisBlend.value=this.capytorioPlanetBundles.has("nauvis")?1:0);for(let X=0;X<this.planetLodMats.length;X++){const ge=(A=this.planetLodMats[X])==null?void 0:A.uniforms;ge&&(ge.uNauvisBlend&&(ge.uNauvisBlend.value=me),ge.uSurfaceHandoffBlend&&(ge.uSurfaceHandoffBlend.value=ot),ge.uHazeStrength&&(ge.uHazeStrength.value=je),(ae=(Y=ge.uHazeColor)==null?void 0:Y.value)!=null&&ae.copy&&ge.uHazeColor.value.copy(S))}const qe=this.hasNauvisPlanetMap&&me>.5&&s,yt=qe?4.46:this.isSoftwareGl?3.65:4.7,gt=qe?4.74:this.isSoftwareGl?4.3:5.2,st=ce*Q(yt,gt,e);if(this.planetGlobeMesh&&this.planetGlobeMat){this.planetGlobeMesh.visible=st>.01,this.planetGlobeMesh.renderOrder=ne?-25:0;const X=this.planetGlobeMat.uniforms;X!=null&&X.uOpacity&&(X.uOpacity.value=st),X!=null&&X.uDetailScale&&(X.uDetailScale.value=this.isSoftwareGl?0:Ge),X!=null&&X.uNauvisBlend&&(X.uNauvisBlend.value=me),X!=null&&X.uSurfaceHandoffBlend&&(X.uSurfaceHandoffBlend.value=ot),X!=null&&X.uHazeStrength&&(X.uHazeStrength.value=je),(V=(I=X==null?void 0:X.uHazeColor)==null?void 0:I.value)!=null&&V.copy&&X.uHazeColor.value.copy(S),this.planetGlobeMat.depthWrite=ne?!1:st>.18&&e>1.85}const Ee=this.isSoftwareGl?4.1:4.75,Ve=this.isSoftwareGl?4.75:5.25,ba=Math.min(1,.86*Ft*ce*Q(Ee,Ve,e));this.planetCloudMesh&&this.planetCloudSphereMat&&(this.planetCloudMesh.visible=ba>.01,this.planetCloudMesh.renderOrder=ne?-21:0,(g=this.planetCloudSphereMat.uniforms)!=null&&g.uOpacity&&(this.planetCloudSphereMat.uniforms.uOpacity.value=ba),(G=this.planetCloudSphereMat.uniforms)!=null&&G.uDetailScale&&(this.planetCloudSphereMat.uniforms.uDetailScale.value=this.isSoftwareGl?0:Ge),(W=this.planetCloudSphereMat.uniforms)!=null&&W.uCloudClear&&(this.planetCloudSphereMat.uniforms.uCloudClear.value=Le));const Ma=ce*Q(4.65,5.45,e);if(this.planetRayleighMesh&&this.planetRayleighMat&&(this.planetRayleighMesh.visible=Ma>.01,this.planetRayleighMesh.renderOrder=ne?-18:0,(O=this.planetRayleighMat.uniforms)!=null&&O.uOpacity&&(this.planetRayleighMat.uniforms.uOpacity.value=Ma)),this.planetaryRingMesh){const X=((F=this.pendingProceduralBiome)==null?void 0:F.ringSystemEnabled)??!1,ge=Q(5.4,6.4,e);this.planetaryRingMesh.visible=X&&ge>.01;const we=this.planetaryRingMesh.material;(k=we==null?void 0:we.uniforms)!=null&&k.uOpacity&&(we.uniforms.uOpacity.value=ce*ge)}if(this.planetOrbitalGlint){const X=ce*Q(7.95,8.65,e);this.planetOrbitalGlint.visible=X>.01;const ge=this.planetOrbitalGlint.material;(j=ge==null?void 0:ge.uniforms)!=null&&j.uOpacity&&(ge.uniforms.uOpacity.value=.95*X)}const zt=this.isSoftwareGl||qe?0:s?ce*Q(5.25,4.75,e)*Q(3.85,4.25,e):ce*Q(5.2,4.65,e)*Q(3.85,4.4,e),_t=this.isSoftwareGl||!s||qe?0:ce*Q(4.25,3.85,e)*Q(3.05,3.4,e),Nt=this.isSoftwareGl||!s||qe?0:ce*Q(3.5,3.05,e)*Q(2.15,2.75,e),it=this.planetLodMats[0];this.planetLod1Mesh&&it&&(this.planetLod1Mesh.visible=zt>.01,this.planetLod1Mesh.renderOrder=ne?-24:0,(q=it.uniforms)!=null&&q.uOpacity&&(it.uniforms.uOpacity.value=zt),(U=it.uniforms)!=null&&U.uDetailScale&&(it.uniforms.uDetailScale.value=Ge),it.depthWrite=ne?!1:zt>.18&&e>2.85);const nt=this.planetLodMats[1];this.planetLod2Mesh&&nt&&(this.planetLod2Mesh.visible=_t>.01,this.planetLod2Mesh.renderOrder=ne?-23:0,(Me=nt.uniforms)!=null&&Me.uOpacity&&(nt.uniforms.uOpacity.value=_t),(Ae=nt.uniforms)!=null&&Ae.uDetailScale&&(nt.uniforms.uDetailScale.value=Ge),nt.depthWrite=ne?!1:_t>.18&&e>2.85);const rt=this.planetLodMats[2];this.planetLod3Mesh&&rt&&(this.planetLod3Mesh.visible=Nt>.01,this.planetLod3Mesh.renderOrder=ne?-22:0,(Ye=rt.uniforms)!=null&&Ye.uOpacity&&(rt.uniforms.uOpacity.value=Nt),(ft=rt.uniforms)!=null&&ft.uDetailScale&&(rt.uniforms.uDetailScale.value=Ge),rt.depthWrite=ne?!1:Nt>.18&&e>2.85);const wa=this.isSoftwareGl?0:Math.min(1,.78*Ft*ce*Q(5.05,4.55,e)*Q(3.65,4.2,e));for(let X=0;X<this.planetCloudPatchMeshes.length;X++){const ge=this.planetCloudPatchMeshes[X],we=this.planetCloudPatchMats[X];ge.visible=wa>.01,ge.renderOrder=ne?-20+X:3+X,(na=we==null?void 0:we.uniforms)!=null&&na.uOpacity&&(we.uniforms.uOpacity.value=wa*(X===0?1:.68)),(ra=we==null?void 0:we.uniforms)!=null&&ra.uDetailScale&&(we.uniforms.uDetailScale.value=Ge),(la=we==null?void 0:we.uniforms)!=null&&la.uCloudClear&&(we.uniforms.uCloudClear.value=Le)}}}const x=oo(e,u);if(x>.008){if(this.ensureChromatinBridgeBuilt(),this.chromatinBridgeGroup){const Se=(so-e)*u;this.chromatinBridgeGroup.visible=!0,this.chromatinBridgeGroup.matrixWorldAutoUpdate=!0,this.chromatinBridgeGroup.scale.setScalar(Math.pow(10,Se)),this.chromatinBridgeGroup.rotation.y+=o*.24;for(let K=0;K<this.chromatinBridgeMats.length;K++){const Ne=this.chromatinBridgeMats[K];Ne.mat.opacity=Math.min(1,Ne.baseOpacity*x),Ne.mat.depthWrite=x>.14?Ne.defaultDepthWrite:!1}}}else this.chromatinBridgeGroup&&this.chromatinBridgeGroup.visible&&(this.chromatinBridgeGroup.visible=!1,this.chromatinBridgeGroup.matrixWorldAutoUpdate=!1);return y.spec}projectVisibleMarkers(e,o,a,n,r){if(this.activeProjectedMarkers.length=0,!r||!this.rootGroup.visible||o<=0||a<=0)return this.activeProjectedMarkers;this.rootGroup.updateMatrixWorld(!0),e.updateMatrixWorld();let i=0;for(let c=0;c<this.markerAnchors.length&&i<Ta;c++){const d=this.markerAnchors[c];if(n<d.minLog||n>d.maxLog)continue;let h=!0,s=d.node;for(;s;){if(!s.visible){h=!1;break}s=s.parent}if(!h||(d.node.getWorldPosition(Ue),oe.copy(Ue).project(e),oe.z<-1||oe.z>1||oe.x<-.96||oe.x>.96||oe.y<-.92||oe.y>.86))continue;const t=(oe.x*.5+.5)*o,u=(-oe.y*.5+.5)*a;let l=!1;for(let v=0;v<i;v++){const y=this.projectedMarkerPool[v];if(Math.hypot(y.screenX-t,y.screenY-u)<34){l=!0;break}}if(l)continue;const p=Math.max(.1,e.position.distanceTo(Ue)),w=d.physicalRadiusWorldAtOneToOne/p*a,f=this.projectedMarkerPool[i];f.id=d.id,f.label=d.label,f.sublabel=d.sublabel,f.screenX=Math.round(t),f.screenY=Math.round(u),f.colorCss=d.colorCss,f.targetLogMeters=d.targetLogMeters,f.isSubPixel=w<4,this.activeProjectedMarkers.push(f),i++}return this.activeProjectedMarkers}projectSolarSystemMap(e,o,a,n,r){if(this.activeSolarPlanets.length=0,this.activeSolarOrbitLabels.length=0,Pa(n)<=.12||!this.rootGroup.visible||!this.solarEclipticGroup||o<=0||a<=0)return{planets:this.activeSolarPlanets,orbits:this.activeSolarOrbitLabels};this.rootGroup.updateMatrixWorld(!0),e.updateMatrixWorld();let c=0;for(let t=0;t<2;t++){const u=t===0;for(let l=0;l<this.solarPlanets.length&&c<Jt;l++){const p=this.solarPlanets[l],w=!!p.capytorioPlanetId;if(w!==u||(p.bodyMesh.getWorldPosition(Ue),oe.copy(Ue).project(e),oe.z<-1||oe.z>1||oe.x<-.94||oe.x>.94||oe.y<-.88||oe.y>.84))continue;const f=(oe.x*.5+.5)*o;let v=(-oe.y*.5+.5)*a,y=!1;for(let b=0;b<c;b++){const L=this.projectedSolarPlanetPool[b];if(Math.abs(L.screenX-f)<92&&Math.abs(L.screenY-v)<28)if(w)v=v<=L.screenY?L.screenY-30:L.screenY+30;else{y=!0;break}}if(y)continue;v=Z.clamp(v,56,a-96);const P=p.semiMajorAu>=10?`${p.semiMajorAu.toFixed(1)} AU`:`${p.semiMajorAu.toFixed(2)} AU`,x=this.projectedSolarPlanetPool[c];x.id=p.id,x.label=p.shortName,x.sublabel=P,x.screenX=Math.round(f),x.screenY=Math.round(v),x.colorCss=p.colorCss,x.targetLogMeters=p.targetLogMeters,x.isSubPixel=!1,x.capytorioPlanetId=p.capytorioPlanetId,x.isCurrentPlanet=!!(p.capytorioPlanetId&&p.capytorioPlanetId===r),this.activeSolarPlanets.push(x),c++}}this.solarEclipticGroup.getWorldPosition(Ue),oe.copy(Ue).project(e);const d=(oe.x*.5+.5)*o,h=(-oe.y*.5+.5)*a;let s=0;for(let t=0;t<this.solarPlanets.length&&s<Jt;t++){const u=this.solarPlanets[t],l=u.currentOrbitWorldR;if(l<=0)continue;const p=u.pivot.rotation.y+Math.PI*.65+t%3*.28,w=Math.cos(p),f=Math.sin(p),v=Math.sqrt(Math.max(.05,1-u.eccentricity*u.eccentricity));if(Ue.set((w-u.eccentricity)*l,0,f*v*l),u.orbitPlane.localToWorld(Ue),oe.copy(Ue).project(e),oe.z<-1||oe.z>1||oe.x<-.92||oe.x>.92||oe.y<-.86||oe.y>.82)continue;const y=(oe.x*.5+.5)*o,P=(-oe.y*.5+.5)*a;if(Math.hypot(y-d,P-h)<36)continue;let b=!1;for(let T=0;T<c;T++){const _=this.projectedSolarPlanetPool[T];if(Math.abs(_.screenX-y)<88&&Math.abs(_.screenY-P)<28){b=!0;break}}if(!b)for(let T=0;T<s;T++){const _=this.projectedSolarOrbitPool[T];if(Math.abs(_.screenX-y)<92&&Math.abs(_.screenY-P)<24){b=!0;break}}if(b)continue;const L=u.semiMajorAu>=10?`${u.semiMajorAu.toFixed(1)} AU`:`${u.semiMajorAu.toFixed(2)} AU`,R=this.projectedSolarOrbitPool[s];R.id=`orbit_${u.id}`,R.label=`${u.shortName} Orbit`,R.auLabel=L,R.screenX=Math.round(y),R.screenY=Math.round(P),R.colorCss=u.colorCss,R.isCapytorioPlanet=!!u.capytorioPlanetId,this.activeSolarOrbitLabels.push(R),s++}return{planets:this.activeSolarPlanets,orbits:this.activeSolarOrbitLabels}}raycastSolarSystemPlanet(e){if(!this.rootGroup.visible||this.solarMapBlend01<=.1||this.solarPlanetHitMeshes.length===0)return null;this.rootGroup.updateMatrixWorld(!0);const o=e.intersectObjects(this.solarPlanetHitMeshes,!1);if(o.length===0)return null;const a=o[0].object.userData;return a!=null&&a.solarPlanetId?{id:String(a.solarPlanetId),capytorioPlanetId:a.capytorioPlanetId,targetLogMeters:typeof a.targetLogMeters=="number"?a.targetLogMeters:7.11}:null}hide(){this.rootGroup.visible=!1,this.rootGroup.matrixWorldAutoUpdate=!1,this.celestialBackdropGroup.visible=!1,this.celestialBackdropGroup.matrixWorldAutoUpdate=!1}setOrbitTimeScale(e){this.orbitTimeScaleId=e}getOrbitTimeScale(){return this.orbitTimeScaleId}getBandById(e){return bt.find(o=>o.id===e)||bt[0]}applyProceduralConfig(e){var o,a,n,r,i;if(this.pendingProceduralBiome={...this.pendingProceduralBiome,...e},typeof e.bigBangSpeed=="number"&&(this.bigBangSpeedScale=Math.max(.2,Math.min(4,e.bigBangSpeed))),typeof e.fineStructureInverse=="number"&&Number.isFinite(e.fineStructureInverse)&&(this.fineStructureInverse=Math.max(60,Math.min(220,e.fineStructureInverse)),this.fineStructureRatio=137.036/this.fineStructureInverse,(a=(o=this.solarSunMat)==null?void 0:o.uniforms)!=null&&a.uAlphaRatio&&(this.solarSunMat.uniforms.uAlphaRatio.value=this.fineStructureRatio)),this.capyEarthRingMesh&&typeof e.ringSystemEnabled=="boolean"&&(this.capyEarthRingMesh.visible=e.ringSystemEnabled),this.planetaryRingMesh&&typeof e.ringSystemEnabled=="boolean"&&(this.planetaryRingMesh.visible=e.ringSystemEnabled),this.atmosphereRayleighMat&&typeof e.atmosphereColorHex=="number"){const c=(n=this.atmosphereRayleighMat.uniforms)==null?void 0:n.uRayleighColor;c&&c.value instanceof fe&&c.value.setHex(e.atmosphereColorHex)}for(const c of[this.capyEarthBodyMat,this.planetGlobeMat,...this.planetLodMats])c!=null&&c.uniforms&&(typeof e.oceanColorHex=="number"&&((r=c.uniforms.uOceanColor)==null?void 0:r.value)instanceof fe&&c.uniforms.uOceanColor.value.setHex(e.oceanColorHex),typeof e.landColorHex=="number"&&((i=c.uniforms.uLandColor)==null?void 0:i.value)instanceof fe&&c.uniforms.uLandColor.value.setHex(e.landColorHex));this.ecosystemMeadowMat&&typeof e.grassPrimaryHex=="number"&&this.ecosystemMeadowMat.color.setHex(e.grassPrimaryHex),this.ecosystemRiverMat&&typeof e.waterColorHex=="number"&&this.ecosystemRiverMat.color.setHex(e.waterColorHex)}uploadOrUpdateRgbaDataTexture(e,o,a,n,r){const i=Math.max(1,Math.round(a)),c=Math.max(1,Math.round(n)),d=i*c*4;if(o.byteLength<d)return e;if(!e||e.image.width!==i||e.image.height!==c){e&&e.dispose();const t=new Uint8Array(d);t.set(o.subarray(0,d));const u=new Ua(t,i,c,Ea);return u.colorSpace=Va,u.flipY=!1,u.wrapS=r,u.wrapT=Xt,u.minFilter=yo,u.magFilter=sa,u.generateMipmaps=!0,u.needsUpdate=!0,u}return e.image.data.set(o.subarray(0,d)),e.needsUpdate=!0,e}applyPlanetUniformStyleToMaterial(e,o){e!=null&&e.uniforms&&(e.uniforms.uForestKeepStrength&&(e.uniforms.uForestKeepStrength.value=o.hasForestHemisphere?1:0),e.uniforms.uPolarIceStrength&&(e.uniforms.uPolarIceStrength.value=o.polarIceStrength),e.uniforms.uLavaEmissiveStrength&&(e.uniforms.uLavaEmissiveStrength.value=o.lavaEmissiveStrength))}applyFocusedPlanetAtmosphereAndGlobeStyle(e){var n,r,i,c,d;const o=Wt(e),a=this.capytorioPlanetBundles.get(e)??null;this.nauvisPlanetTex=(a==null?void 0:a.equirectTex)??null,this.nauvisRegionalTex=(a==null?void 0:a.regionalTex)??null,this.nauvisRegionalSpanTiles=(a==null?void 0:a.regionalSpanTiles)??0,this.nauvisContinentalTex=(a==null?void 0:a.continentalTex)??null,this.nauvisContinentalSpanTiles=(a==null?void 0:a.continentalSpanTiles)??0,this.nauvisPlanetAvgColorHex=(a==null?void 0:a.avgColorHex)??o.colorHex,this.hasNauvisPlanetMap=(a==null?void 0:a.equirectTex)!==null&&(a==null?void 0:a.equirectTex)!==void 0;for(const h of[this.planetGlobeMat,...this.planetLodMats])this.applyPlanetUniformStyleToMaterial(h,o),this.syncNauvisPyramidUniformsOnMaterial(h,this.hasNauvisPlanetMap?1:0);(r=(n=this.planetRayleighMat)==null?void 0:n.uniforms)!=null&&r.uRayleigh&&this.planetRayleighMat.uniforms.uRayleigh.value.setRGB(o.atmoRayleighRgb[0],o.atmoRayleighRgb[1],o.atmoRayleighRgb[2]),(c=(i=this.planetCloudSphereMat)==null?void 0:i.uniforms)!=null&&c.uCloudTint&&this.planetCloudSphereMat.uniforms.uCloudTint.value.setRGB(o.cloudSunRgb[0],o.cloudSunRgb[1],o.cloudSunRgb[2]);for(let h=0;h<this.planetCloudPatchMats.length;h++){const s=this.planetCloudPatchMats[h];(d=s==null?void 0:s.uniforms)!=null&&d.uCloudTint&&s.uniforms.uCloudTint.value.setRGB(o.cloudSunRgb[0],o.cloudSunRgb[1],o.cloudSunRgb[2])}if(this.planetOrbitalGlint){S.setHex(this.nauvisPlanetAvgColorHex??o.colorHex),lt.setRGB(o.atmoRayleighRgb[0],o.atmoRayleighRgb[1],o.atmoRayleighRgb[2]),S.lerp(lt,.32);const h=this.planetOrbitalGlint.geometry.getAttribute("color");h&&h.count>0&&(h.setXYZ(0,S.r,S.g,S.b),h.needsUpdate=!0)}}getFocusedCapytorioPlanet(){return this.focusedCapytorioPlanetId}setFocusedCapytorioPlanet(e){this.focusedCapytorioPlanetId=e,this.applyFocusedPlanetAtmosphereAndGlobeStyle(e)}setInterplanetarySolarFocus(e,o,a,n){this.interplanetaryFromPlanetId=e,this.interplanetaryToPlanetId=o,this.interplanetarySolarFocusT=Z.clamp(a,0,1),this.interplanetarySolarFocusActive=n}syncNauvisPyramidUniformsOnMaterial(e,o){e!=null&&e.uniforms&&(this.nauvisPlanetTex&&e.uniforms.uNauvisMap&&(e.uniforms.uNauvisMap.value=this.nauvisPlanetTex),typeof o=="number"&&e.uniforms.uNauvisBlend&&(e.uniforms.uNauvisBlend.value=o),e.uniforms.uNauvisContinentalSpan&&(e.uniforms.uNauvisContinentalSpan.value=this.nauvisContinentalTex?this.nauvisContinentalSpanTiles:0),this.nauvisContinentalTex&&e.uniforms.uNauvisContinentalMap&&(e.uniforms.uNauvisContinentalMap.value=this.nauvisContinentalTex),e.uniforms.uNauvisRegionalSpan&&(e.uniforms.uNauvisRegionalSpan.value=this.nauvisRegionalTex?this.nauvisRegionalSpanTiles:0),this.nauvisRegionalTex&&e.uniforms.uNauvisRegionalMap&&(e.uniforms.uNauvisRegionalMap.value=this.nauvisRegionalTex),this.nauvisDetailTexRef&&e.uniforms.uNauvisDetailMap&&(e.uniforms.uNauvisDetailMap.value=this.nauvisDetailTexRef,e.uniforms.uNauvisDetailCenter&&e.uniforms.uNauvisDetailCenter.value.set(this.nauvisDetailCenterX,this.nauvisDetailCenterZ),e.uniforms.uNauvisDetailSpan&&(e.uniforms.uNauvisDetailSpan.value=this.nauvisDetailSpanTiles)),e.uniforms.uAnchorTileOffset&&e.uniforms.uAnchorTileOffset.value.set(this.nauvisAnchorTileOffsetX,this.nauvisAnchorTileOffsetZ))}setCapytorioPlanetSurfaceMap(e,o,a,n,r,i){const c=Math.max(1,Math.round(o)),d=Math.max(1,Math.round(a)),h=c*d*4;if(e.byteLength<h)return;const s=i??(r==null?void 0:r.planetId)??"nauvis";let t=this.capytorioPlanetBundles.get(s);t||(t={equirectTex:null,regionalTex:null,regionalSpanTiles:0,continentalTex:null,continentalSpanTiles:0,avgColorHex:n},this.capytorioPlanetBundles.set(s,t)),t.equirectTex=this.uploadOrUpdateRgbaDataTexture(t.equirectTex,e,c,d,go),t.avgColorHex=n,r!=null&&r.regionalRgba&&r.regionalSize&&r.regionalSpanTiles&&(t.regionalTex=this.uploadOrUpdateRgbaDataTexture(t.regionalTex,r.regionalRgba,r.regionalSize,r.regionalSize,Xt),t.regionalSpanTiles=r.regionalSpanTiles),r!=null&&r.continentalRgba&&r.continentalSize&&r.continentalSpanTiles&&(t.continentalTex=this.uploadOrUpdateRgbaDataTexture(t.continentalTex,r.continentalRgba,r.continentalSize,r.continentalSize,Xt),t.continentalSpanTiles=r.continentalSpanTiles);const u=this.solarPlanetMatsByCapytorioId.get(s)??(s==="nauvis"?this.capyEarthBodyMat:null);u!=null&&u.uniforms&&(u.uniforms.uNauvisMap&&t.equirectTex&&(u.uniforms.uNauvisMap.value=t.equirectTex),u.uniforms.uNauvisBlend&&(u.uniforms.uNauvisBlend.value=1));const l=Wt(s);S.setHex(n),lt.setRGB(l.atmoRayleighRgb[0],l.atmoRayleighRgb[1],l.atmoRayleighRgb[2]),S.lerp(lt,.35);const p=this.solarPlanetsByCapytorioId.get(s)??(s==="nauvis"?this.capyEarthPlanet:null),w=(p==null?void 0:p.glintPoint)??null;if(w){const f=w.geometry.getAttribute("color");f&&f.count>0&&(f.setXYZ(0,S.r,S.g,S.b),f.needsUpdate=!0)}s===this.focusedCapytorioPlanetId&&this.applyFocusedPlanetAtmosphereAndGlobeStyle(s)}setCapytorioDetailSurfaceTexture(e,o,a,n,r=0,i=0){this.nauvisDetailTexRef=e,this.nauvisDetailCenterX=o,this.nauvisDetailCenterZ=a,this.nauvisDetailSpanTiles=e?Math.max(0,n):0,this.nauvisAnchorTileOffsetX=r,this.nauvisAnchorTileOffsetZ=i,this.planetGlobeMat&&this.syncNauvisPyramidUniformsOnMaterial(this.planetGlobeMat);for(let c=0;c<this.planetLodMats.length;c++)this.syncNauvisPyramidUniformsOnMaterial(this.planetLodMats[c])}getNauvisPlanetSurfaceDebugState(){var e,o,a,n,r,i,c;return{focusedPlanetId:this.focusedCapytorioPlanetId,bakedPlanetCount:this.capytorioPlanetBundles.size,hasMap:this.hasNauvisPlanetMap,width:((o=(e=this.nauvisPlanetTex)==null?void 0:e.image)==null?void 0:o.width)??0,height:((n=(a=this.nauvisPlanetTex)==null?void 0:a.image)==null?void 0:n.height)??0,avgColorHex:this.nauvisPlanetAvgColorHex,globeBlend:((c=(i=(r=this.planetGlobeMat)==null?void 0:r.uniforms)==null?void 0:i.uNauvisBlend)==null?void 0:c.value)??0,hasRegionalPyramid:this.nauvisRegionalTex!==null&&this.nauvisRegionalSpanTiles>0,hasContinentalPyramid:this.nauvisContinentalTex!==null&&this.nauvisContinentalSpanTiles>0,detailSpanTiles:this.nauvisDetailSpanTiles}}syncSpacePlatformMarkers(e,o){if(!this.solarEclipticGroup)return;if(e.length===0){this.spacePlatformInstanced&&(this.spacePlatformInstanced.count=0,this.spacePlatformInstanced.visible=!1);return}if(!this.spacePlatformInstanced){const i=new bo(1,0);i.scale(1.6,.42,1);const c=new Ke({color:3718648});this.spacePlatformInstanced=new Be(i,c,16),this.spacePlatformInstanced.name="CapytorioSpacePlatformMarkers",this.spacePlatformInstanced.frustumCulled=!1,this.spacePlatformInstanced.count=0,this.solarEclipticGroup.add(this.spacePlatformInstanced)}const a=Math.min(16,e.length),n=this.spacePlatformDummyScratch;let r=0;for(let i=0;i<a;i++){const c=e[i],d=this.solarPlanetsByCapytorioId.get(c.locationPlanetId)??this.capyEarthPlanet;if(!d)continue;const h=d.pivot.rotation.y,s=Math.cos(h),t=Math.sin(h),u=d.bodyMesh.position.x*s+d.bodyMesh.position.z*t,l=d.bodyMesh.position.y,p=-d.bodyMesh.position.x*t+d.bodyMesh.position.z*s;let w=u,f=l+.018,v=p,y=o*1.1+i*.9;if(c.inTransit&&c.destinationPlanetId){const x=this.solarPlanetsByCapytorioId.get(c.destinationPlanetId)??d,b=x.pivot.rotation.y,L=Math.cos(b),R=Math.sin(b),T=x.bodyMesh.position.x*L+x.bodyMesh.position.z*R,_=x.bodyMesh.position.y,N=-x.bodyMesh.position.x*R+x.bodyMesh.position.z*L,C=Math.max(0,Math.min(1,c.transitProgress01)),A=T-u,Y=N-p,ae=Math.hypot(A,Y)||1,I=Math.sin(C*Math.PI)*.12*ae,V=-Y/ae,g=A/ae;w=u+A*C+V*I,f=l+(_-l)*C+.03,v=p+Y*C+g*I,y=Math.atan2(A,Y)}else{const x=Math.max(.055,d.bodyMesh.scale.x*2.15+i%4*.014),b=o*.85+(c.orbitPhaseRad??i*1.37);w=u+Math.cos(b)*x,v=p+Math.sin(b)*x,y=-b}const P=Math.max(.025,d.bodyMesh.scale.x*.45);n.position.set(w,f,v),n.rotation.set(0,y,0),n.scale.set(P,P,P),n.updateMatrix(),this.spacePlatformInstanced.setMatrixAt(r++,n.matrix)}this.spacePlatformInstanced.count=r,this.spacePlatformInstanced.visible=r>0,r>0&&(this.spacePlatformInstanced.instanceMatrix.needsUpdate=!0)}dispose(){var e,o,a;this.markerAnchors.length=0,this.activeProjectedMarkers.length=0,this.activeSolarPlanets.length=0,this.activeSolarOrbitLabels.length=0,this.solarPlanetHitMeshes.length=0,this.woodlandCapys.length=0,this.solarPlanets.length=0,this.solarPlanetsByCapytorioId.clear(),this.solarPlanetMatsByCapytorioId.clear(),this.spacePlatformInstanced=null,this.planetLodMats.length=0,this.planetCloudPatchMeshes.length=0,this.planetCloudPatchMats.length=0,this.celestialBackdropMats.length=0,this.chromatinBridgeMats.length=0,this.chromatinBridgeGroup=null,this.cellNucleusMesh=null,this.cellNucleusMat=null,this.layers.length=0,Ut(this.forestGroveGroup),Ut(this.celestialBackdropGroup),Ut(this.rootGroup);for(const n of this.capytorioPlanetBundles.values())(e=n.equirectTex)==null||e.dispose(),(o=n.regionalTex)==null||o.dispose(),(a=n.continentalTex)==null||a.dispose();this.capytorioPlanetBundles.clear(),this.nauvisPlanetTex=null,this.nauvisRegionalTex=null,this.nauvisContinentalTex=null,this.nauvisDetailTexRef=null,this.nauvisRegionalSpanTiles=0,this.nauvisContinentalSpanTiles=0,this.nauvisDetailSpanTiles=0,this.hasNauvisPlanetMap=!1,this.nauvisPlanetAvgColorHex=null,this.glowWarmTex&&(this.glowWarmTex.userData.sharedAsset=!1,this.glowWarmTex.dispose(),this.glowWarmTex=null),this.glowCoolTex&&(this.glowCoolTex.userData.sharedAsset=!1,this.glowCoolTex.dispose(),this.glowCoolTex=null),this.layersBuilt=!1,this.groveBuilt=!1}}export{Fo as S,ko as c};
