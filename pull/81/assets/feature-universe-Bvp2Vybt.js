const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./ForestMicroDioramaBuilder-CVG_Ys2I.js","./capy-shared-core-BJRh6mf7.js","./vendor-three-ChtYrUSH.js"])))=>i.map(i=>d[i]);
var Va=Object.defineProperty;var qa=(z,e,s)=>e in z?Va(z,e,{enumerable:!0,configurable:!0,writable:!0,value:s}):z[e]=s;var b=(z,e,s)=>qa(z,typeof e!="symbol"?e+"":e,s);import{_ as ja}from"./vendor-react-B46pHuAb.js";import{aA as ma,aB as Xa,aC as yt,aD as j,aE as fa,t as va,aF as Za,aG as Ya,aH as Ka,aI as $a}from"./capy-shared-core-BJRh6mf7.js";import{i as ht,f as Qa,g as It,h as Ft,H as qe,j as pt,k as Ja,l as eo,S as Ta,m as Ra,F as Ba,n as Oa}from"./capy-world-renderer-BMN7bNB-.js";import{e as we,X as le,aC as rt,s as V,u as ke,B as Da,m as H,g as ya,l as de,aD as to,D as ka,R as Ia,f as Fa,L as Qt,G as ie,O as re,r as ao,S as oo,h as ae,i as G,Z as ve,aE as zt,as as _t,d as fe,M as N,av as Le,au as Te,$ as ze,aF as so,J as dt,v as gt,j as se,I as Ae,F as Ke,o as Nt,p as $e,H as Wt,y as io,aq as no,ar as ro,q as it,Q as za,C as Ht,a as lo,b as co,ag as uo,z as ho}from"./vendor-three-ChtYrUSH.js";const Oe=`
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
`;function Re(z,e){const s=V.clamp(z,2e3,4e4)/100;let a,n,r;return s<=66?(a=255,n=99.4708025861*Math.log(s)-161.1195681661,r=s<=19?0:138.5177312231*Math.log(s-10)-305.0447927307):(a=329.698727446*Math.pow(s-60,-.1332047592),n=288.1221695283*Math.pow(s-60,-.0755148492),r=255),e.setRGB(V.clamp(a/255,0,1),V.clamp(n/255,0,1),V.clamp(r/255,0,1)),e}function Be(z={}){const{baseSize:e=16,minPixelSize:s=1.8,maxPixelSize:a=44,diffractionStrength:n=.55,opacity:r=1,additive:i=!0}=z;return new we({transparent:!0,depthWrite:!1,blending:i?le:rt,uniforms:{uBaseSize:{value:e},uMinPx:{value:s},uMaxPx:{value:a},uDiffraction:{value:n},uOpacity:{value:r},uTime:{value:0}},vertexShader:`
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
    `})}function bt(z=.92){return new we({transparent:!0,depthWrite:!1,blending:le,uniforms:{uOpacity:{value:z}},vertexShader:`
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
    `})}function Mt(z){const{seedOffset:e=0,hubblePaletteMix:s=.35,opacity:a=.88,isInnerCore:n=!1}=z;return new we({transparent:!0,depthWrite:!1,side:ke,blending:rt,uniforms:{uTime:{value:0},uSeed:{value:e},uHubbleMix:{value:s},uOpacity:{value:a},uInnerCore:{value:n?1:0}},vertexShader:`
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
      ${Oe}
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
    `})}function ga(z){const{seed:e=1,hubblePaletteMix:s=.45,opacity:a=.96}=z;return new we({transparent:!0,depthWrite:!1,side:ke,blending:rt,uniforms:{uTime:{value:0},uSeed:{value:e},uHubbleMix:{value:s},uOpacity:{value:a}},vertexShader:`
      varying vec2 vUv;
      varying vec3 vLocalPos;

      void main() {
        vUv = uv;
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${Oe}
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
    `})}function po(z){const{arms:e=2,opacity:s=.94,morphology:a="spiral"}=z,n=a==="barred_spiral"?1:a==="elliptical"?2:a==="irregular"?3:0;return new we({transparent:!0,depthWrite:!1,side:ke,blending:rt,uniforms:{uArms:{value:e},uOpacity:{value:s},uTime:{value:0},uMorphology:{value:n}},vertexShader:`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${Oe}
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
    `})}function Ut(z=.55){return new we({transparent:!0,depthWrite:!1,side:ke,blending:le,uniforms:{uOpacity:{value:z},uTime:{value:0}},vertexShader:`
      varying vec2 vUv;
      varying vec3 vPos;
      void main() {
        vUv = uv;
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${Oe}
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
    `})}function ba(z=.82){return new we({transparent:!0,depthWrite:!1,side:Da,uniforms:{uOpacity:{value:z},uTime:{value:0}},vertexShader:`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${Oe}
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
    `})}function mo(){return new we({transparent:!0,depthWrite:!0,uniforms:{uTime:{value:0},uOpacity:{value:1},uAlphaRatio:{value:1}},vertexShader:`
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
      ${Oe}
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
    `})}let Et=null;function fo(){if(!Et){const z=new Uint8Array([128,128,128,255]),e=new ka(z,1,1,Ia);e.colorSpace=Fa,e.minFilter=Qt,e.magFilter=Qt,e.needsUpdate=!0,Et=e}return Et}function Vt(z,e){const s=((e==null?void 0:e.sanctuaryDir)??new H(.6188,.3827,.6867)).clone().normalize(),a=((e==null?void 0:e.forestDir)??new H(-.6188,.3827,-.6867)).clone().normalize(),n=((e==null?void 0:e.anchorEast)??new H(Math.cos(42*Math.PI/180),0,-Math.sin(42*Math.PI/180))).clone().normalize(),r=((e==null?void 0:e.anchorSouth)??new H().crossVectors(n,s)).clone().normalize(),i=fo();return new we({transparent:!0,depthWrite:!0,uniforms:{uSunDir:{value:z.clone().normalize()},uTime:{value:0},uOpacity:{value:1},uUseSphereDirAttr:{value:e!=null&&e.useSphereDirAttr?1:0},uDetailScale:{value:0},uSanctuaryDir:{value:s},uForestDir:{value:a},uAnchorEast:{value:n},uAnchorSouth:{value:r},uPlanetTilesPerRad:{value:(e==null?void 0:e.planetTilesPerRad)??11926633e-1},uAnchorTileOffset:{value:new ya(0,0)},uNauvisMap:{value:i},uNauvisBlend:{value:0},uNauvisContinentalMap:{value:i},uNauvisContinentalSpan:{value:0},uNauvisRegionalMap:{value:i},uNauvisRegionalSpan:{value:0},uNauvisDetailMap:{value:i},uNauvisDetailCenter:{value:new ya(0,0)},uNauvisDetailSpan:{value:0},uForestKeepStrength:{value:1},uPolarIceStrength:{value:1},uLavaEmissiveStrength:{value:0}},vertexShader:`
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
      ${Oe}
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

          // Subtle micro-detail grain when viewing full globe from far orbit (zero grain distortion on Ring 5)
          float farOrbitGrain = 0.96 + 0.08 * detail * (1.0 - smoothstep(0.0, 0.12, 0.12 - theta));
          nauvisAlbedo = pyramidCol * farOrbitGrain;
          nauvisLand = pyramidLand;

          // Preserve Forest World Sanctuary continent on Nauvis's far hemisphere (22.5N, 138W) only
          float dForest = length(p - normalize(uForestDir));
          float forestKeep = (1.0 - smoothstep(0.18, 0.42, dForest)) * clamp(uForestKeepStrength, 0.0, 1.0);
          nauvisWeight = clamp(uNauvisBlend, 0.0, 1.0) * (1.0 - forestKeep);
          isLand = mix(isLand, nauvisLand, nauvisWeight);
        }

        // Single-pass hardware derivatives compute crisp terrain normal shading without screen-space sparkle
        float reliefVal = mix(cont + mountain * 0.28, nauvisLand * 0.42 + detail * 0.10, nauvisWeight);
        vec3 dPosX = dFdx(vWorldPos);
        vec3 dPosY = dFdy(vWorldPos);
        vec3 gradSurf = vec3(dFdx(reliefVal), dFdy(reliefVal), 0.0);
        float bumpStrength = mix(10.0, 16.0, detailWeight) * isLand * (1.0 - nauvisWeight * 0.45);
        vec3 baseN = normalize(vWorldNormal);
        vec3 tangPerturb = normalize(dPosX + vec3(1e-6)) * (-gradSurf.x * bumpStrength)
                         + normalize(dPosY + vec3(1e-6)) * (-gradSurf.y * bumpStrength);
        vec3 N = normalize(baseN + clamp(tangPerturb, -0.38, 0.38));
        vec3 L = normalize(uSunDir);
        vec3 V = normalize(cameraPosition - vWorldPos);

        float lat = abs(p.y);
        float polarIce = smoothstep(mix(0.76, 0.90, nauvisWeight) - detail * 0.06, mix(0.86, 0.96, nauvisWeight), lat + mountain * 0.14 * (1.0 - nauvisWeight * 0.6)) * clamp(uPolarIceStrength, 0.0, 1.0);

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
        float twilight = exp(-pow((ndl + 0.01) * 9.5, 2.0)) * 0.35;

        vec3 H = normalize(L + V);
        float fresnel = 0.03 + 0.97 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0);
        float spec = pow(max(0.0, dot(N, H)), 96.0) * (1.0 - isLand) * (1.0 - polarIce) * dayFactor;
        vec3 glint = vec3(1.0, 0.90, 0.72) * spec * (0.65 + 0.85 * fresnel);

        float nightMask = smoothstep(0.02, -0.18, ndl) * isLand * (1.0 - polarIce);
        float coastal = (1.0 - smoothstep(0.0, 0.16, elev));
        float cityClusters = pow(smoothstep(0.60, 0.82, detail), 2.5) * mix(coastal, 0.65, nauvisWeight);
        vec3 nightLights = vec3(1.0, 0.72, 0.32) * cityClusters * nightMask * 0.55 * clamp(uForestKeepStrength, 0.0, 1.0);

        // Volcanic molten lava emissive radiance (Vulcanus glowing calderas visible even on night side)
        float lavaMask = clamp(uLavaEmissiveStrength, 0.0, 1.0) * (1.0 - isLand) * smoothstep(0.22, 0.65, albedo.r);
        vec3 lavaEmissive = albedo * lavaMask * (1.65 + 0.35 * (1.0 - dayFactor));

        vec3 ambientNight = albedo * mix(0.025, 0.10, detailWeight);
        vec3 sunsetTint = vec3(0.92, 0.36, 0.14) * twilight * albedo * 1.4;
        vec3 lit = albedo * (diffuse * 1.35) + sunsetTint + glint + nightLights + lavaEmissive + ambientNight;

        gl_FragColor = vec4(acesToneMap(lit), uOpacity);
      }
    `})}function Ma(z,e){const s=((e==null?void 0:e.sanctuaryDir)??new H(.6188,.3827,.6867)).clone().normalize();return new we({transparent:!0,depthWrite:!1,side:e!=null&&e.doubleSide?ke:to,uniforms:{uSunDir:{value:z.clone().normalize()},uTime:{value:0},uOpacity:{value:.88},uUseSphereDirAttr:{value:e!=null&&e.useSphereDirAttr?1:0},uDetailScale:{value:0},uCloudClear:{value:0},uSanctuaryDir:{value:s},uCloudTint:{value:new de(1,.99,.97)}},vertexShader:`
      ${e!=null&&e.useSphereDirAttr?"attribute vec3 aSphereDir;":""}
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;

      void main() {
        vObjPos = ${e!=null&&e.useSphereDirAttr?"normalize(aSphereDir)":"normalize(position)"};
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${Oe}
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
    `})}function wa(z){const{sunDir:e,rayleighColor:s=new de(.18,.54,1),intensity:a=1.35}=z;return new we({transparent:!0,depthWrite:!1,side:Da,blending:le,uniforms:{uSunDir:{value:e.clone().normalize()},uRayleigh:{value:s},uIntensity:{value:a},uOpacity:{value:1}},vertexShader:`
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,fragmentShader:`
      ${Oe}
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
    `})}function qt(z){const{sunDir:e,baseColorHex:s=9141876,highlandColorHex:a=13358561}=z;return new we({transparent:!0,depthWrite:!0,uniforms:{uSunDir:{value:e.clone().normalize()},uBaseCol:{value:new de(s)},uHighCol:{value:new de(a)},uOpacity:{value:1}},vertexShader:`
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;

      void main() {
        vObjPos = normalize(position);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${Oe}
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
    `})}function vo(z){return new we({transparent:!0,depthWrite:!0,uniforms:{uSunDir:{value:z.clone().normalize()},uTime:{value:0},uOpacity:{value:1}},vertexShader:`
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;

      void main() {
        vObjPos = normalize(position);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${Oe}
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
    `})}function jt(z){const{innerRadius:e,outerRadius:s,planetRadius:a,sunDir:n}=z;return new we({transparent:!0,depthWrite:!1,side:ke,uniforms:{uInner:{value:e},uOuter:{value:s},uPlanetR:{value:a},uSunDir:{value:n.clone().normalize()},uOpacity:{value:.92}},vertexShader:`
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
      ${Oe}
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
    `})}function xa(z){const{isHomeUniverse:e=!1,opacity:s=.88}=z;return new we({transparent:!0,depthWrite:!1,side:ke,blending:rt,uniforms:{uIsHomeUniverse:{value:e?1:0},uOpacity:{value:s},uTime:{value:0}},vertexShader:`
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
      ${Oe}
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
    `})}function yo(z){const{opacity:e=.82}=z||{};return new we({transparent:!0,depthWrite:!1,side:ke,blending:rt,uniforms:{uOpacity:{value:e},uTime:{value:0}},vertexShader:`
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${Oe}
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
    `})}const Sa=12,Ca=7.1,Xt=9,Pa=9.65,Aa=.04365,Ga=5,La=.032,I=new re,x=new de,nt=new de,J=new H,Qe=new H,ue=new H,Zt=new H,Ve=new H,mt=new H(0,1,0),ge=new H(.82,.28,.5).normalize(),Yt=Ta*(Math.PI/180),wt=Ra*(Math.PI/180),_e=new H(Math.cos(Yt)*Math.sin(wt),Math.sin(Yt),Math.cos(Yt)*Math.cos(wt)).normalize(),Kt=Ba*(Math.PI/180),xt=Oa*(Math.PI/180),Je=new H(Math.cos(Kt)*Math.sin(xt),Math.sin(Kt),Math.cos(Kt)*Math.cos(xt)).normalize(),Jt=new H(Math.cos(wt),0,-Math.sin(wt)).normalize(),_a=new H().crossVectors(Jt,_e).normalize(),Na=new H(Math.cos(xt),0,-Math.sin(xt)).normalize(),go=new H().crossVectors(Na,Je).normalize();function Wa(z,e,s){const a=new ho().set(z.x,z.y,z.z,0,e.x,e.y,e.z,0,s.x,s.y,s.z,0,0,0,0,1);return new za().setFromRotationMatrix(a)}const bo=new za,Mo=Wa(Jt,_e,_a),wo=Wa(Na,Je,go),$t={focusBlend:0,navActiveWeight:0};function d(z){const e=Math.sin(z*12.9898+78.233)*43758.5453;return e-Math.floor(e)}function ee(z,e,s){const a=V.clamp((s-z)/(e-z),0,1);return a*a*(3-2*a)}function Go(z){if(z>=28)return 0;if(z<=23.4)return 13.8;const e=V.clamp((28-z)/(28-23.4),0,1);return+(13.8*Math.pow(e,1.35)).toFixed(2)}class Lo{constructor(e=!1){b(this,"rootGroup",new ie);b(this,"forestGroveGroup",new ie);b(this,"celestialBackdropGroup",new ie);b(this,"isSoftwareGl");b(this,"layers",[]);b(this,"woodlandCapys",[]);b(this,"markerAnchors",[]);b(this,"projectedMarkerPool",[]);b(this,"activeProjectedMarkers",[]);b(this,"celestialBackdropMats",[]);b(this,"glowWarmTex",null);b(this,"glowCoolTex",null);b(this,"nextWarmLayerIdx",0);b(this,"elapsed",0);b(this,"lastGammaApplied",-1);b(this,"photonElectricPositions",null);b(this,"photonMagneticPositions",null);b(this,"photonElectricLine",null);b(this,"photonMagneticLine",null);b(this,"photonVectorGroup",null);b(this,"solarPlanets",[]);b(this,"solarPlanetsByCapytorioId",new Map);b(this,"solarPlanetMatsByCapytorioId",new Map);b(this,"focusedCapytorioPlanetId","nauvis");b(this,"interplanetaryFromPlanetId","nauvis");b(this,"interplanetaryToPlanetId","nauvis");b(this,"interplanetarySolarFocusT",1);b(this,"interplanetarySolarFocusActive",!1);b(this,"solarFocusContainer",null);b(this,"solarEclipticGroup",null);b(this,"capyEarthPlanet",null);b(this,"solarSunMesh",null);b(this,"solarCoronaSprite",null);b(this,"sunStarBeacon",null);b(this,"solarBeltPoints",null);b(this,"solarBeltBaseAu",null);b(this,"solarOortPoints",null);b(this,"orbitTimeScaleId","1_orbit_min");b(this,"spacePlatformInstanced",null);b(this,"spacePlatformDummyScratch",new re);b(this,"multiverseHomeBubbleMesh",null);b(this,"multiverseHomeBubbleMat",null);b(this,"atomicOrbitalsWaveHalo",null);b(this,"singleElectronHalo",null);b(this,"singlePhotonCore",null);b(this,"spiralGalaxyTiltGroup",null);b(this,"spiralGalaxySpinGroup",null);b(this,"spiralGalaxyDiscMesh",null);b(this,"spiralGalaxyBulgeHalo",null);b(this,"spiralGalaxyArmRibbons",[]);b(this,"lastGalaxyFocusBlend",0);b(this,"planetarySystemGroup",null);b(this,"planetaryMoonMesh",null);b(this,"planetaryMoonPivot",null);b(this,"planetaryMinimoonPivot",null);b(this,"planetaryRingMesh",null);b(this,"planetSurfaceAlignGroup",null);b(this,"planetGlobeContainer",null);b(this,"planetSurfaceAnchorGroup",null);b(this,"planetGlobeMesh",null);b(this,"planetGlobeMat",null);b(this,"planetCloudMesh",null);b(this,"planetCloudSphereMat",null);b(this,"planetRayleighMesh",null);b(this,"planetRayleighMat",null);b(this,"planetOrbitalGlint",null);b(this,"planetLod1Mesh",null);b(this,"planetLod2Mesh",null);b(this,"planetLod3Mesh",null);b(this,"planetLodMats",[]);b(this,"planetCloudPatchMeshes",[]);b(this,"planetCloudPatchMats",[]);b(this,"capytorioPlanetBundles",new Map);b(this,"nauvisPlanetTex",null);b(this,"nauvisRegionalTex",null);b(this,"nauvisRegionalSpanTiles",0);b(this,"nauvisContinentalTex",null);b(this,"nauvisContinentalSpanTiles",0);b(this,"nauvisDetailTexRef",null);b(this,"nauvisDetailCenterX",0);b(this,"nauvisDetailCenterZ",0);b(this,"nauvisDetailSpanTiles",0);b(this,"nauvisAnchorTileOffsetX",0);b(this,"nauvisAnchorTileOffsetZ",0);b(this,"nauvisPlanetAvgColorHex",null);b(this,"hasNauvisPlanetMap",!1);b(this,"atomicNuclearClusterGroup",null);b(this,"nucleonMeshes",[]);b(this,"quarkMeshes",[]);b(this,"electronMarkers",[]);b(this,"planckFoamGridGeo",null);b(this,"planckFoamBaseZ",null);b(this,"layersBuilt",!1);b(this,"groveBuilt",!1);b(this,"bigBangSpeedScale",1);b(this,"fineStructureInverse",137.036);b(this,"fineStructureRatio",1);b(this,"atomicCloudPoints",null);b(this,"singleElectronTorus",null);b(this,"solarSunMat",null);b(this,"capyEarthRingMesh",null);b(this,"capyEarthBodyMat",null);b(this,"atmosphereRayleighMat",null);b(this,"atmosphereCloudMats",[]);b(this,"ecosystemMeadowMat",null);b(this,"ecosystemRiverMat",null);b(this,"cellNucleusMesh",null);b(this,"cellNucleusMat",null);b(this,"chromatinBridgeGroup",null);b(this,"chromatinBridgeMats",[]);b(this,"galaxyMorphology","spiral");b(this,"spiralGalaxyDiscMat",null);b(this,"forestDiorama",null);b(this,"activeForestSpecimenId",ma());b(this,"celestialStarPoints",null);b(this,"celestialStarMat",null);b(this,"quantumFieldPoints",null);b(this,"quantumFieldMat",null);b(this,"pendingProceduralBiome",null);b(this,"woodlandElapsed",0);this.isSoftwareGl=e,this.rootGroup.name="SeamlessUniverseSimulatorRoot",this.rootGroup.visible=!1,this.rootGroup.matrixWorldAutoUpdate=!1,this.rootGroup.userData.ignoreCameraFade=!0,ht(this.rootGroup),this.celestialBackdropGroup.name="DeepSkyCelestialBackdrop",this.celestialBackdropGroup.visible=!1,this.celestialBackdropGroup.matrixWorldAutoUpdate=!1,this.celestialBackdropGroup.userData.ignoreCameraFade=!0,ht(this.celestialBackdropGroup),this.forestGroveGroup.name="WoodlandCapybaraForestGrove",this.forestGroveGroup.visible=!1,this.forestGroveGroup.matrixWorldAutoUpdate=!1,this.forestGroveGroup.userData.ignoreCameraFade=!0,ht(this.forestGroveGroup);for(let s=0;s<Sa;s++)this.projectedMarkerPool.push({id:"",label:"",sublabel:"",screenX:0,screenY:0,colorCss:"#38bdf8",targetLogMeters:0,isSubPixel:!1})}getActiveForestSpecimenSpec(){return Xa(this.activeForestSpecimenId)}rerollForestSpecimen(e){return this.activeForestSpecimenId=e??ma(Math.random,this.activeForestSpecimenId),this.forestDiorama&&this.forestDiorama.setActiveSpecimen(this.activeForestSpecimenId),this.getActiveForestSpecimenSpec()}setGalaxyMorphology(e){var s;if(this.galaxyMorphology=e,this.spiralGalaxyDiscMat&&((s=this.spiralGalaxyDiscMat.uniforms)!=null&&s.uMorphology)){const a=e==="barred_spiral"?1:e==="elliptical"?2:e==="irregular"?3:0;this.spiralGalaxyDiscMat.uniforms.uMorphology.value=a}}getGalaxyMorphology(){return this.galaxyMorphology}getSpiralArmNavigationState(e){const s=this.lastGalaxyFocusBlend,a=Math.cos(qe)*pt,n=-Math.sin(qe)*pt,r=this.spiralGalaxySpinGroup?this.spiralGalaxySpinGroup.rotation.y:0,i=Math.cos(r),c=Math.sin(r);return e.set(a*i+n*c,0,-a*c+n*i),this.spiralGalaxyTiltGroup&&e.applyQuaternion(this.spiralGalaxyTiltGroup.quaternion),e.lengthSq()>1e-6?e.normalize():e.set(.35,.25,-.9).normalize(),$t.focusBlend=s,$t.navActiveWeight=Math.sin(Math.PI*V.clamp(s,0,1)),$t}getSharedSunDir(){return ge}ensureWoodlandGroveBuilt(){this.groveBuilt||(this.groveBuilt=!0,this.buildWoodlandCapybaraGrove())}ensureLayersBuilt(){this.layersBuilt||(this.layersBuilt=!0,this.buildCelestialStarBackdrop(),this.buildAllScaleLayers())}warmNextPendingLayer(){for(this.layersBuilt||this.ensureLayersBuilt();this.nextWarmLayerIdx<this.layers.length;){const e=this.layers[this.nextWarmLayerIdx++];if(!e.populated)return this.populateScaleLayer(e),this.nextWarmLayerIdx<this.layers.length}return!1}createSoftRadialTexture(e,s,a="rgba(0,0,0,0)"){const n=this.isSoftwareGl?64:128,r=document.createElement("canvas");r.width=n,r.height=n;const i=r.getContext("2d");if(i){const p=n*.5,u=i.createRadialGradient(p,p,0,p,p,p);u.addColorStop(0,e),u.addColorStop(.28,s),u.addColorStop(1,a),i.fillStyle=u,i.fillRect(0,0,n,n)}const c=new ao(r);return c.colorSpace=oo,c}createSinglePointGlint(e,s=9,a=.35){const n=new ae,r=new Float32Array([0,0,0]);x.setHex(e);const i=new Float32Array([x.r,x.g,x.b]),c=new Float32Array([1]),p=new Float32Array([.92]);n.setAttribute("position",new G(r,3)),n.setAttribute("color",new G(i,3)),n.setAttribute("aScale",new G(c,1)),n.setAttribute("aLuminosity",new G(p,1));const u=Be({baseSize:s,minPixelSize:2.6,maxPixelSize:22,diffractionStrength:a,opacity:.95}),o=new ve(n,u);return o.frustumCulled=!1,o}createOrbitHairline(e,s,a,n=96){const r=n+1,i=new Float32Array(r*3),c=new Float32Array(r*3),p=Math.sqrt(Math.max(.1,1-s*s));for(let t=0;t<=n;t++){const h=t/n*Math.PI*2,l=Math.cos(h)-s,m=Math.sin(h)*p;i[t*3]=l,i[t*3+1]=0,i[t*3+2]=m,c[t*3]=l*e,c[t*3+1]=0,c[t*3+2]=m*e}const u=new ae;u.setAttribute("position",new G(c,3));const o=new zt(u,new _t({color:a,transparent:!0,opacity:.34,depthWrite:!1}));return o.visible=!1,{line:o,unitCoords:i}}registerMarkerAnchor(e){this.markerAnchors.push(e)}buildCelestialStarBackdrop(){const e=this.isSoftwareGl?900:2800,s=new Float32Array(e*3),a=new Float32Array(e*3),n=new Float32Array(e),r=new Float32Array(e);for(let g=0;g<e;g++){const v=g%20<11,S=d(g*7+1)*Math.PI*2;let C;if(v){const te=(d(g*7+2)+d(g*7+3)-1)*.24;C=V.clamp(te,-.99,.99)}else C=2*d(g*7+2)-1;const w=Math.sqrt(Math.max(0,1-C*C)),B=880+d(g*7+4)*80,O=B*w*Math.cos(S),k=B*C,A=B*w*Math.sin(S),P=1.08;s[g*3]=O,s[g*3+1]=k*Math.cos(P)-A*Math.sin(P),s[g*3+2]=k*Math.sin(P)+A*Math.cos(P);const T=d(g*7+5),E=T<.58?3100+T*3600:T<.88?5400+(T-.58)*12e3:11e3+(T-.88)*14e4;Re(E,x),a[g*3]=x.r,a[g*3+1]=x.g,a[g*3+2]=x.b;const X=Math.pow(d(g*7+6),3.2);n[g]=.55+X*2.6,r[g]=.25+X*.75}const i=new ae;i.setAttribute("position",new G(s,3)),i.setAttribute("color",new G(a,3)),i.setAttribute("aScale",new G(n,1)),i.setAttribute("aLuminosity",new G(r,1));const c=Be({baseSize:66,minPixelSize:1.9,maxPixelSize:18,diffractionStrength:.62,opacity:1}),p=new ve(i,c);p.frustumCulled=!1,this.celestialStarPoints=p,this.celestialStarMat=c,this.celestialBackdropGroup.add(p);const u=this.isSoftwareGl?90:180,o=new Float32Array(u*3),t=new Float32Array(u*3),h=new Float32Array(u),l=new Float32Array(u);for(let g=0;g<u;g++){const v=460+d(g*5+1)*380,S=Math.acos(2*d(g*5+2)-1),C=d(g*5+3)*Math.PI*2;o[g*3]=v*Math.sin(S)*Math.cos(C),o[g*3+1]=v*Math.cos(S),o[g*3+2]=v*Math.sin(S)*Math.sin(C);const w=d(g*5+4);x.setHSL(w<.45?.54:w<.8?.76:.13,.85,.65),t[g*3]=x.r,t[g*3+1]=x.g,t[g*3+2]=x.b,h[g]=.65+d(g*5+5)*1.45,l[g]=.25+d(g*7+1)*.45}const m=new ae;m.setAttribute("position",new G(o,3)),m.setAttribute("color",new G(t,3)),m.setAttribute("aScale",new G(h,1)),m.setAttribute("aLuminosity",new G(l,1));const M=Be({baseSize:48,minPixelSize:1.5,maxPixelSize:12,diffractionStrength:0,opacity:.45}),f=new ve(m,M);f.frustumCulled=!1,f.visible=!1,this.quantumFieldPoints=f,this.quantumFieldMat=M,this.celestialBackdropGroup.add(f),this.celestialBackdropMats=this.collectLayerMaterials(this.celestialBackdropGroup)}buildAllScaleLayers(){this.glowWarmTex=this.createSoftRadialTexture("rgba(255,252,235,1)","rgba(251,191,36,0.42)"),this.glowWarmTex.userData.sharedAsset=!0,this.glowCoolTex=this.createSoftRadialTexture("rgba(235,248,255,1)","rgba(56,189,248,0.38)"),this.glowCoolTex.userData.sharedAsset=!0;for(let e=0;e<yt.length;e++){const s=yt[e],a=new ie;a.name=`ScaleLayer_${s.id}`,a.visible=!1,a.matrixWorldAutoUpdate=!1,a.userData.ignoreCameraFade=!0,ht(a),this.rootGroup.add(a),this.layers.push({index:e,spec:s,group:a,materials:[],populated:!1})}}populateScaleLayer(e){if(e.populated)return;e.populated=!0,this.glowWarmTex||(this.glowWarmTex=this.createSoftRadialTexture("rgba(255,252,235,1)","rgba(251,191,36,0.42)"),this.glowWarmTex.userData.sharedAsset=!0),this.glowCoolTex||(this.glowCoolTex=this.createSoftRadialTexture("rgba(235,248,255,1)","rgba(56,189,248,0.38)"),this.glowCoolTex.userData.sharedAsset=!0);const s=this.glowWarmTex,a=this.glowCoolTex,{spec:n,group:r}=e;let i;switch(n.id){case"multiverse":i=this.populateMultiverseLayer(r,s);break;case"big_bang":i=this.populateBigBangLayer(r,s);break;case"universe":i=this.populateUniverseManifoldLayer(r);break;case"observable":i=this.populateObservableUniverseLayer(r);break;case"cosmic_web":i=this.populateCosmicWebLayer(r);break;case"filament":i=this.populateFilamentLayer(r);break;case"supercluster":i=this.populateSuperclusterLayer(r,s);break;case"cluster":i=this.populateClusterLayer(r,a);break;case"galaxy":i=this.populateGalaxyLayer(r,s);break;case"spiral_arms":i=this.populateSpiralArmsLayer(r,a);break;case"nebulas":i=this.populateNebulaLayer(r,a);break;case"stellar_systems":i=this.populateSolarSystemLayer(r,s);break;case"planetary_system":i=this.populatePlanetarySystemLayer(r);break;case"planet":i=this.populatePlanetGlobeLayer(r);break;case"atmosphere":i=this.populateAtmosphereLayer(r);break;case"land_masses":i=this.populateLandMassesLayer(r);break;case"ecosystems":i=this.populateEcosystemsLayer(r);break;case"capybara_forest":i=this.populateForestCanopyMotesLayer(r,s);break;case"leaf_fur_micro":i=this.populateLeafAndFurMicroLayer(e,r,s);break;case"biological_cells":i=this.populateBiologicalCellsLayer(r);break;case"dna_molecules":i=this.populateDnaHelixLayer(r,a);break;case"atomic_orbitals":i=this.populateAtomicOrbitalsLayer(r,a);break;case"atomic_nucleus":i=this.populateAtomicNucleusLayer(r,s);break;case"quarks_gluons":i=this.populateQuarksGluonsLayer(r,s);break;case"single_electron":i=this.populateSingleElectronLayer(r,a);break;case"single_photon":i=this.populateSinglePhotonLayer(r,s);break;case"planck_quantum_foam":i=this.populatePlanckQuantumFoamLayer(r,a);break}e.materials=this.collectLayerMaterials(r),e.tickFn=i,this.pendingProceduralBiome&&this.applyProceduralConfig(this.pendingProceduralBiome),n.id==="galaxy"&&this.galaxyMorphology!=="spiral"&&this.setGalaxyMorphology(this.galaxyMorphology),n.id==="leaf_fur_micro"&&this.forestDiorama&&this.forestDiorama.setActiveSpecimen(this.activeForestSpecimenId)}collectLayerMaterials(e){const s=[],a=new Set;return e.traverse(n=>{var c,p,u;n.userData.ignoreCameraFade=!0;const r=n;if(!r.material)return;const i=Array.isArray(r.material)?r.material:[r.material];for(let o=0;o<i.length;o++){const t=i[o];if(!t||a.has(t))continue;a.add(t),t.transparent=!0;const h=t,l=(c=h.uniforms)==null?void 0:c.uOpacity,m=(p=h.uniforms)==null?void 0:p.uTime,M=(u=h.uniforms)==null?void 0:u.uHubbleMix,f=l?Number(l.value):t.opacity!==void 0?t.opacity:1;s.push({mat:t,baseOpacity:f,defaultDepthWrite:t.depthWrite,shaderOpacityUniform:l,shaderTimeUniform:m,shaderHubbleUniform:M})}}),s}populateMultiverseLayer(e,s){const a=new fe(9.8,this.isSoftwareGl?32:56,this.isSoftwareGl?24:40),n=xa({isHomeUniverse:!0,opacity:.94}),r=new N(a,n);this.multiverseHomeBubbleMesh=r,this.multiverseHomeBubbleMat=n,e.add(r);const i=new Le(new Te({map:s,color:12616956,blending:le,depthWrite:!1,opacity:.78}));i.scale.setScalar(24),e.add(i);const c=this.isSoftwareGl?8:16,p=xa({isHomeUniverse:!1,opacity:.72});for(let f=0;f<c;f++){const g=2.4+d(f*7+1)*4.6,v=18+d(f*7+2)*22,S=Math.acos(2*d(f*7+3)-1),C=d(f*7+4)*Math.PI*2,w=v*Math.sin(S)*Math.cos(C),B=v*Math.cos(S)*.72,O=v*Math.sin(S)*Math.sin(C),k=new N(new fe(g,this.isSoftwareGl?18:28,16),p);k.position.set(w,B,O),e.add(k)}const u=this.isSoftwareGl?400:1200,o=new Float32Array(u*3),t=new Float32Array(u*3),h=new Float32Array(u),l=new Float32Array(u);for(let f=0;f<u;f++){const g=12+Math.pow(d(f*5+1),1.2)*36,v=Math.acos(2*d(f*5+2)-1),S=d(f*5+3)*Math.PI*2;o[f*3]=g*Math.sin(v)*Math.cos(S),o[f*3+1]=g*Math.cos(v)*.65,o[f*3+2]=g*Math.sin(v)*Math.sin(S);const C=d(f*5+4);x.setHSL(.72+C*.35,.85,.65),t[f*3]=x.r,t[f*3+1]=x.g,t[f*3+2]=x.b,h[f]=.6+d(f*5+5)*1.5,l[f]=.4+d(f*7+1)*.6}const m=new ae;m.setAttribute("position",new G(o,3)),m.setAttribute("color",new G(t,3)),m.setAttribute("aScale",new G(h,1)),m.setAttribute("aLuminosity",new G(l,1)),e.add(new ve(m,Be({baseSize:11,diffractionStrength:.45,opacity:.82})));const M=new re;return e.add(M),this.registerMarkerAnchor({id:"marker_home_pocket_universe",label:"Home Universe Bubble",sublabel:"Nucleating Inflationary Singularity · 10^+28 m",node:M,layerBandId:"multiverse",minLog:28.5,maxLog:30.5,targetLogMeters:28,colorCss:"#a855f7",physicalRadiusWorldAtOneToOne:9.8}),(f,g)=>{e.rotation.y+=f*.02;const v=23.5+Math.sin(g*1.4)*1.2;i.scale.setScalar(v)}}populateBigBangLayer(e,s){for(let t=0;t<2;t++){const h=new N(new ze(28,28),Mt({seedOffset:11.4+t*5.3,hubblePaletteMix:.75,opacity:.68,isInnerCore:t===0}));h.rotation.set(t*.72,t*(Math.PI*.45),t*.35),e.add(h)}const a=new Le(new Te({map:s,color:16775149,blending:le,depthWrite:!1,opacity:.85}));a.scale.setScalar(18),e.add(a);const n=this.isSoftwareGl?800:2600,r=new Float32Array(n*3),i=new Float32Array(n*3),c=new Float32Array(n),p=new Float32Array(n);for(let t=0;t<n;t++){const h=Math.pow(d(t*5+1),1.6)*20.5,l=Math.acos(2*d(t*5+2)-1),m=d(t*5+3)*Math.PI*2;r[t*3]=h*Math.sin(l)*Math.cos(m),r[t*3+1]=h*Math.cos(l),r[t*3+2]=h*Math.sin(l)*Math.sin(m);const M=V.lerp(28e3,3200,Math.min(1,h/19));Re(M,x),i[t*3]=x.r,i[t*3+1]=x.g,i[t*3+2]=x.b,c[t]=.6+d(t*5+4)*1.8,p[t]=.45+(1-h/21)*.55}const u=new ae;u.setAttribute("position",new G(r,3)),u.setAttribute("color",new G(i,3)),u.setAttribute("aScale",new G(c,1)),u.setAttribute("aLuminosity",new G(p,1)),e.add(new ve(u,Be({baseSize:14,diffractionStrength:.35,opacity:.9})));const o=new re;return e.add(o),this.registerMarkerAnchor({id:"marker_inflation_singularity",label:"Cosmic Inflation Envelope",sublabel:"Relativistic Quark-Gluon Plasma · 10^+27.2 m",node:o,layerBandId:"big_bang",minLog:27.2,maxLog:29.5,targetLogMeters:27.2,colorCss:"#fef08a",physicalRadiusWorldAtOneToOne:18}),(t,h)=>{e.rotation.y+=t*.06*this.bigBangSpeedScale;const l=17.2+Math.sin(h*1.8*this.bigBangSpeedScale)*1.1;a.scale.setScalar(l)}}populateUniverseManifoldLayer(e){const s=new N(new ze(52,52,this.isSoftwareGl?32:54,this.isSoftwareGl?32:54),yo({opacity:.88}));s.rotation.x=-Math.PI/2.35,e.add(s);const a=new N(new fe(22,this.isSoftwareGl?24:44,this.isSoftwareGl?18:32),ba(.22));e.add(a);const n=this.isSoftwareGl?500:1600,r=new Float32Array(n*3),i=new Float32Array(n*3),c=new Float32Array(n),p=new Float32Array(n);for(let t=0;t<n;t++){const h=Math.pow(d(t*7+1),.75)*20,l=Math.acos(2*d(t*7+2)-1),m=d(t*7+3)*Math.PI*2;r[t*3]=h*Math.sin(l)*Math.cos(m),r[t*3+1]=h*Math.cos(l)*.45,r[t*3+2]=h*Math.sin(l)*Math.sin(m),Re(V.lerp(18e3,3800,h/20),x),i[t*3]=x.r,i[t*3+1]=x.g,i[t*3+2]=x.b,c[t]=.5+d(t*7+4)*1.6,p[t]=.4+d(t*7+5)*.6}const u=new ae;u.setAttribute("position",new G(r,3)),u.setAttribute("color",new G(i,3)),u.setAttribute("aScale",new G(c,1)),u.setAttribute("aLuminosity",new G(p,1)),e.add(new ve(u,Be({baseSize:12,diffractionStrength:.28,opacity:.88})));const o=new re;return e.add(o),this.registerMarkerAnchor({id:"marker_observable_horizon",label:"Observable Horizon (CMB)",sublabel:"93.0 Gly Particle Horizon · 10^+26.94 m",node:o,layerBandId:"universe",minLog:26.8,maxLog:27.8,targetLogMeters:26.94,colorCss:"#60a5fa",physicalRadiusWorldAtOneToOne:.15}),t=>{e.rotation.y+=t*.024}}populateObservableUniverseLayer(e){const s=new N(new fe(21.5,this.isSoftwareGl?32:56,this.isSoftwareGl?24:40),ba(.84));e.add(s);const a=this.isSoftwareGl?700:2400,n=new Float32Array(a*3),r=new Float32Array(a*3),i=new Float32Array(a),c=new Float32Array(a);for(let o=0;o<a;o++){const t=19.8*Math.cbrt(d(o*7+1)),h=Math.acos(2*d(o*7+2)-1),l=d(o*7+3)*Math.PI*2;n[o*3]=t*Math.sin(h)*Math.cos(l),n[o*3+1]=t*Math.cos(h),n[o*3+2]=t*Math.sin(h)*Math.sin(l);const m=t/19.8;Re(V.lerp(9500,2900,m),x),r[o*3]=x.r,r[o*3+1]=x.g,r[o*3+2]=x.b,i[o]=.7+d(o*7+4)*1.6,c[o]=d(o*7+5)}const p=new ae;p.setAttribute("position",new G(n,3)),p.setAttribute("color",new G(r,3)),p.setAttribute("aScale",new G(i,1)),p.setAttribute("aSeed",new G(c,1)),e.add(new ve(p,bt(.92)));const u=new re;return e.add(u),this.registerMarkerAnchor({id:"marker_cosmic_web",label:"Cosmic Web Filaments",sublabel:"Dark Matter Halos & 100 Mly Boötes Voids · 10^+25.2 m",node:u,layerBandId:"observable",minLog:25,maxLog:27.2,targetLogMeters:25.2,colorCss:"#818cf8",physicalRadiusWorldAtOneToOne:.12}),o=>{e.rotation.y+=o*.035}}populateCosmicWebLayer(e){const s=[new H(0,0,0)],a=18;for(let l=1;l<a;l++){const m=Math.acos(2*d(l*13+1)-1),M=d(l*13+2)*Math.PI*2,f=8.5+d(l*13+3)*15;s.push(new H(f*Math.sin(m)*Math.cos(M),f*Math.cos(m)*.65,f*Math.sin(m)*Math.sin(M)))}const n=[],r=Ut(.42);for(let l=0;l<s.length;l++)for(let m=l+1;m<s.length;m++){const M=s[l],f=s[m],g=M.distanceTo(f);if(g<14.5||l===0&&g<18){const v=new H().addVectors(M,f).multiplyScalar(.5),S=l*31+m*17;v.x+=(d(S+1)-.5)*g*.32,v.y+=(d(S+2)-.5)*g*.32,v.z+=(d(S+3)-.5)*g*.32;const C=new so(M,v,f);n.push(C);const w=this.isSoftwareGl?8:14;for(let B=0;B<2;B++){const O=new ze(1,1,1,w),k=O.attributes.position,A=l===0?.95:.65;for(let P=0;P<=w;P++){const T=P/w;C.getPoint(T,J),C.getTangent(T,Qe),B===0?(ue.crossVectors(Qe,mt),ue.lengthSq()<.001&&ue.set(1,0,0),ue.normalize()):(ue.crossVectors(Qe,mt).normalize(),ue.crossVectors(ue,Qe).normalize());const E=A*(1.35-.55*Math.sin(T*Math.PI));k.setXYZ(P*2,J.x-ue.x*E,J.y-ue.y*E,J.z-ue.z*E),k.setXYZ(P*2+1,J.x+ue.x*E,J.y+ue.y*E,J.z+ue.z*E)}e.add(new N(O,r))}}}const i=this.isSoftwareGl?1200:3800,c=new Float32Array(i*3),p=new Float32Array(i*3),u=new Float32Array(i),o=new Float32Array(i);for(let l=0;l<i;l++){const m=n[l%Math.max(1,n.length)],M=d(l*5+1),f=M<.5?.5*Math.pow(M*2,1.5):1-.5*Math.pow((1-M)*2,1.5);m.getPoint(f,J);const g=.32+1.1*Math.sin(f*Math.PI),v=(d(l*5+2)+d(l*5+3)-1)*g*1.8,S=(d(l*5+4)+d(l*7+1)-1)*g*1.8,C=(d(l*7+2)+d(l*7+3)-1)*g*1.8;c[l*3]=J.x+v,c[l*3+1]=J.y+S,c[l*3+2]=J.z+C;const w=1-Math.sin(f*Math.PI);Re(V.lerp(9200,4100,w*.85+d(l*3+4)*.15),x),p[l*3]=x.r,p[l*3+1]=x.g,p[l*3+2]=x.b,u[l]=.55+Math.pow(d(l*9+1),2.4)*2.2,o[l]=d(l*9+2)}const t=new ae;t.setAttribute("position",new G(c,3)),t.setAttribute("color",new G(p,3)),t.setAttribute("aScale",new G(u,1)),t.setAttribute("aSeed",new G(o,1)),e.add(new ve(t,bt(.95)));const h=new re;return e.add(h),this.registerMarkerAnchor({id:"marker_major_filament",label:"Cosmic Filament Wall",sublabel:"105 Mly · Dark Matter Bridge to Superclusters · 10^+24.0 m",node:h,layerBandId:"cosmic_web",minLog:23.8,maxLog:25.5,targetLogMeters:24,colorCss:"#67e8f9",physicalRadiusWorldAtOneToOne:.14}),l=>{e.rotation.y-=l*.032}}populateFilamentLayer(e){const s=[new H(-18,-4.5,-8),new H(-8,-1.2,-2.5),new H(0,0,0),new H(9.5,2.1,4),new H(20,5.2,9.5)],a=new dt(s),n=Ut(.55),r=this.isSoftwareGl?14:28;for(let l=0;l<3;l++){const m=new ze(1,1,1,r),M=m.attributes.position,f=l*Math.PI/3;for(let g=0;g<=r;g++){const v=g/r;a.getPoint(v,J),a.getTangent(v,Qe),ue.crossVectors(Qe,mt),ue.lengthSq()<.001&&ue.set(1,0,0),ue.normalize().applyAxisAngle(Qe,f);const S=2.4*(1.15-.45*Math.sin(v*Math.PI));M.setXYZ(g*2,J.x-ue.x*S,J.y-ue.y*S,J.z-ue.z*S),M.setXYZ(g*2+1,J.x+ue.x*S,J.y+ue.y*S,J.z+ue.z*S)}e.add(new N(m,n))}const i=this.isSoftwareGl?900:2600,c=new Float32Array(i*3),p=new Float32Array(i*3),u=new Float32Array(i),o=new Float32Array(i);for(let l=0;l<i;l++){const m=d(l*7+1);a.getPoint(m,J);const M=Math.pow(d(l*7+2),1.6)*3.4,f=d(l*7+3)*Math.PI*2;c[l*3]=J.x+M*Math.cos(f),c[l*3+1]=J.y+M*Math.sin(f)*.75,c[l*3+2]=J.z+(d(l*7+4)-.5)*1.5,Re(V.lerp(8800,4200,d(l*7+5)),x),p[l*3]=x.r,p[l*3+1]=x.g,p[l*3+2]=x.b,u[l]=.6+d(l*7+6)*1.8,o[l]=d(l*7+7)}const t=new ae;t.setAttribute("position",new G(c,3)),t.setAttribute("color",new G(p,3)),t.setAttribute("aScale",new G(u,1)),t.setAttribute("aSeed",new G(o,1)),e.add(new ve(t,bt(.94)));const h=new re;return e.add(h),this.registerMarkerAnchor({id:"marker_laniakea_supercluster",label:"Laniakea Supercluster",sublabel:"Gravitational Basin · 100,000 Galaxies Flow to Great Attractor · 10^+23.0 m",node:h,layerBandId:"filament",minLog:22.8,maxLog:24.3,targetLogMeters:23,colorCss:"#fbbf24",physicalRadiusWorldAtOneToOne:.16}),l=>{e.rotation.y+=l*.034}}populateSuperclusterLayer(e,s){const a=this.isSoftwareGl?48:110,n=this.isSoftwareGl?24:46,r=a*n,i=new Float32Array(r*3),c=new Float32Array(r*3),p=new Float32Array(r),u=new Float32Array(r);let o=0;for(let m=0;m<a;m++){const M=Math.acos(2*d(m*11+1)-1),f=d(m*11+2)*Math.PI*2,g=14+d(m*11+3)*9,v=(d(m*11+4)-.5)*1.9,S=(d(m*11+5)-.5)*2.4;for(let C=0;C<n;C++){const w=C/(n-1),B=g*Math.pow(1-w*.96,.85),O=f+v*w,k=(.18+(1-w)*.45)*(d(o*3+1)-.5);i[o*3]=B*Math.sin(M)*Math.cos(O)+k,i[o*3+1]=B*Math.cos(M)*.52+Math.sin(w*4.2+S)*1.1+k,i[o*3+2]=B*Math.sin(M)*Math.sin(O)+k,Re(V.lerp(8200,4100,Math.pow(w,.7)),x),c[o*3]=x.r,c[o*3+1]=x.g,c[o*3+2]=x.b,p[o]=.45+Math.pow(w,1.5)*1.65,u[o]=.35+w*.65,o++}}const t=new ae;t.setAttribute("position",new G(i,3)),t.setAttribute("color",new G(c,3)),t.setAttribute("aScale",new G(p,1)),t.setAttribute("aLuminosity",new G(u,1)),e.add(new ve(t,Be({baseSize:12.5,diffractionStrength:.22,opacity:.94})));const h=new Le(new Te({map:s,color:16639626,opacity:.55,blending:le,depthWrite:!1}));h.scale.setScalar(9.5),e.add(h);const l=new re;return l.position.set(4.2,.8,2.6),e.add(l),this.registerMarkerAnchor({id:"marker_virgo_cluster",label:"Virgo Galaxy Cluster",sublabel:"2,000 Bound Galaxies in Hot X-Ray Plasma · 10^+22.2 m",node:l,layerBandId:"supercluster",minLog:21.8,maxLog:23.4,targetLogMeters:22.2,colorCss:"#f472b6",physicalRadiusWorldAtOneToOne:.25}),m=>{e.rotation.y+=m*.04}}populateClusterLayer(e,s){const a=new N(new ze(36,36),Mt({seedOffset:7.8,hubblePaletteMix:.35,opacity:.48,isInnerCore:!0}));a.rotation.x=-Math.PI/2.2,e.add(a);const n=this.isSoftwareGl?700:2200,r=new Float32Array(n*3),i=new Float32Array(n*3),c=new Float32Array(n),p=new Float32Array(n);for(let t=0;t<n;t++){const h=d(t*9+1),l=16.5*(h/Math.sqrt(1+h*14*(h*14))*14),m=Math.acos(2*d(t*9+2)-1),M=d(t*9+3)*Math.PI*2;r[t*3]=l*Math.sin(m)*Math.cos(M),r[t*3+1]=l*Math.cos(m)*.58,r[t*3+2]=l*Math.sin(m)*Math.sin(M);const f=V.clamp(1-l/12,0,1);Re(V.lerp(8600,3900,f*.8+d(t*9+4)*.2),x),i[t*3]=x.r,i[t*3+1]=x.g,i[t*3+2]=x.b,c[t]=.65+f*1.5+d(t*9+5)*1.2,p[t]=.4+f*.6}const u=new ae;u.setAttribute("position",new G(r,3)),u.setAttribute("color",new G(i,3)),u.setAttribute("aScale",new G(c,1)),u.setAttribute("aLuminosity",new G(p,1)),e.add(new ve(u,bt(.95)));const o=new re;return o.position.set(-2.8,-.6,3.4),e.add(o),this.registerMarkerAnchor({id:"marker_milky_way_disc",label:"Milky Way Galaxy Disc",sublabel:"105,700 ly Stellar Disc & Central Sgr A* Core · 10^+21.0 m",node:o,layerBandId:"cluster",minLog:20.8,maxLog:22.6,targetLogMeters:21,colorCss:"#60a5fa",physicalRadiusWorldAtOneToOne:.12}),t=>{e.rotation.y-=t*.045}}populateGalaxyLayer(e,s){const a=new ie;a.rotation.x=.58,a.rotation.z=-.22,e.add(a),this.spiralGalaxyTiltGroup=a;const n=new ie;a.add(n),this.spiralGalaxySpinGroup=n,this.spiralGalaxyDiscMat=po({arms:2,opacity:.95,morphology:this.galaxyMorphology});const r=new N(new ze(42,42),this.spiralGalaxyDiscMat);r.rotation.x=-Math.PI/2,n.add(r),this.spiralGalaxyDiscMesh=r;const i=new re;i.position.set(0,0,0),n.add(i);const c=this.createSinglePointGlint(16772565,18,.95);n.add(c),this.registerMarkerAnchor({id:"marker_smbh_sagittarius_a",label:"Sagittarius A* SMBH",sublabel:"4.15M Solar Masses · Galactic Core · 10^+21.0 m",node:i,layerBandId:"galaxy",minLog:19.6,maxLog:22.2,targetLogMeters:21,colorCss:"#fde68a",physicalRadiusWorldAtOneToOne:.002});const p=Math.cos(qe)*pt,u=-Math.sin(qe)*pt,o=this.isSoftwareGl?1400:4400,t=new Float32Array(o*3),h=new Float32Array(o*3),l=new Float32Array(o),m=new Float32Array(o);for(let y=0;y<o;y++){const L=y%16===0,W=!L&&y%11===0;if(L){const R=3+Math.pow(d(y*7+1),1.4)*18.5,_=Math.acos(2*d(y*7+2)-1),F=d(y*7+3)*Math.PI*2;t[y*3]=R*Math.sin(_)*Math.cos(F),t[y*3+1]=R*Math.cos(_)*.65,t[y*3+2]=R*Math.sin(_)*Math.sin(F),Re(4300,x),l[y]=.85,m[y]=.6}else if(W){const R=d(y*7+1)-.5,_=pt+R*4.4,F=qe+R*.62+(d(y*7+2)-.5)*.16,q=(d(y*7+4)-.5)*.45;t[y*3]=Math.cos(F)*_,t[y*3+1]=q,t[y*3+2]=-Math.sin(F)*_,Re(11500+d(y*3+1)*14500,x),l[y]=.65+d(y*3+2)*1.05,m[y]=.6+d(y*3+3)*.35}else{const R=Math.max(.02,Math.pow(d(y*7+1),.78)),_=R*19.5,q=y%2*Math.PI+2.4*Math.log(Math.max(.035,R)),Z=(.22+R*.52)*(d(y*7+2)+d(y*7+3)-1),Y=q+Z,xe=(d(y*7+4)-.5)*(1.5/(1+_*.25));t[y*3]=Math.cos(Y)*_,t[y*3+1]=xe,t[y*3+2]=-Math.sin(Y)*_,_<3.4?(Re(4400+d(y*3+1)*1200,x),l[y]=.8+d(y*3+2)*1.1,m[y]=.85):y%9===0?(x.setRGB(.98,.24,.46),l[y]=1.25+d(y*3+2)*1.2,m[y]=.92):(Re(10500+d(y*3+1)*14e3,x),l[y]=.5+d(y*3+2)*1.15,m[y]=.5+d(y*3+3)*.45)}h[y*3]=x.r,h[y*3+1]=x.g,h[y*3+2]=x.b}const M=new ae;M.setAttribute("position",new G(t,3)),M.setAttribute("color",new G(h,3)),M.setAttribute("aScale",new G(l,1)),M.setAttribute("aLuminosity",new G(m,1)),n.add(new ve(M,Be({baseSize:11.5,diffractionStrength:.38,opacity:.95})));const f=qe+Math.PI*.5-.26,g=Math.cos(f),v=-Math.sin(f),S=Math.cos(qe),C=-Math.sin(qe),w=this.isSoftwareGl?750:2600,B=new Float32Array(w*3),O=new Float32Array(w*3),k=new Float32Array(w),A=new Float32Array(w);for(let y=0;y<w;y++){const L=y%3===0,W=L?(d(y*11+1)-.5)*1.15:(d(y*11+1)-.5)*6.4,R=L?(d(y*11+2)+d(y*11+3)-1)*.42:(d(y*11+2)+d(y*11+3)-1)*1.05,_=L?(d(y*11+4)-.5)*.22:(d(y*11+4)-.5)*.46,F=W*W*.055;if(B[y*3]=p+g*W+S*(R-F),B[y*3+1]=_,B[y*3+2]=u+v*W+C*(R-F),y%7===0)x.setRGB(.96,.22,.44),k[y]=L?.95+d(y*7+5)*.95:1.15+d(y*7+5)*1.05,A[y]=.88;else{const q=y%4===0?4800+d(y*7+5)*3200:12e3+d(y*7+5)*18e3;Re(q,x),k[y]=(L?.55:.45)+d(y*7+6)*1.15,A[y]=.48+d(y*7+7)*.52}O[y*3]=x.r,O[y*3+1]=x.g,O[y*3+2]=x.b}const P=new ae;P.setAttribute("position",new G(B,3)),P.setAttribute("color",new G(O,3)),P.setAttribute("aScale",new G(k,1)),P.setAttribute("aLuminosity",new G(A,1)),n.add(new ve(P,Be({baseSize:10.5,minPixelSize:1.4,maxPixelSize:22,diffractionStrength:.44,opacity:.94}))),this.spiralGalaxyArmRibbons=[];const T=this.isSoftwareGl?3:6;for(let y=0;y<T;y++){const W=(T>1?y/(T-1)-.5:0)*.85,R=(d(y*13+3)-.5)*.24,_=(y-T/2)*.032,F=new N(new ze(.95,.34),Mt({seedOffset:12.4+y*3.1,hubblePaletteMix:.22,opacity:.62,isInnerCore:y%2===0}));F.position.set(p+g*W+S*R,_,u+v*W+C*R),F.rotation.y=f+(y%2===0?.25:-.25),F.rotation.x=(y-T/2)*.14,n.add(F),this.spiralGalaxyArmRibbons.push(F)}const E=new Le(new Te({map:s,color:16772565,opacity:.36,blending:le,depthWrite:!1}));E.scale.set(9.5,6.2,1),n.add(E),this.spiralGalaxyBulgeHalo=E;const X=new re;X.position.set(p,0,u),n.add(X);const te=this.createSinglePointGlint(3718648,19,.88);te.position.set(p,0,u),n.add(te),this.registerMarkerAnchor({id:"marker_orion_capy_spur",label:"CapySol System · Orion Spur",sublabel:"CapyWay Galaxy · 26,000 ly from Core · 10^+19.4 m",node:X,layerBandId:"galaxy",minLog:18.6,maxLog:23,targetLogMeters:19.4,colorCss:"#60a5fa",physicalRadiusWorldAtOneToOne:.008});const D=new re;D.position.set(p+g*.035,.004,u+v*.035),n.add(D);const U=this.createSinglePointGlint(16007006,15,.5);return U.position.copy(D.position),n.add(U),this.registerMarkerAnchor({id:"marker_h2_nebula_core",label:"H-II Star-Forming Nebula",sublabel:"Giant Molecular Cloud & Pillars · 10^+17.2 m",node:D,layerBandId:"galaxy",minLog:16.8,maxLog:20,targetLogMeters:17.2,colorCss:"#f43f5e",physicalRadiusWorldAtOneToOne:.024}),y=>{const L=.045*(1-.84*this.lastGalaxyFocusBlend);n.rotation.y+=y*L}}populateSpiralArmsLayer(e,s){return()=>{}}populateNebulaLayer(e,s){const a=[[0,0,0,1.1,!1],[.42,.78,.18,2.7,!1],[-.52,-.68,.35,4.3,!1],[.88,.15,-.44,6.1,!0],[-.22,1.32,.52,8.4,!0]],n=this.isSoftwareGl?3:a.length;for(let v=0;v<n;v++){const[S,C,w,B,O]=a[v],k=O?28:42,A=new N(new ze(k,k),Mt({seedOffset:B,hubblePaletteMix:.35,opacity:O?.68:.76,isInnerCore:O}));A.rotation.set(S,C,w),A.renderOrder=v,e.add(A)}const r=[{x:-5.4,y:-1.2,z:-1.4,w:11.5,h:25.5,tiltZ:-.2,seed:1.3},{x:.2,y:.4,z:0,w:12.8,h:28.5,tiltZ:-.1,seed:3.7},{x:5.8,y:-2.8,z:1.5,w:9.8,h:20.5,tiltZ:-.24,seed:6.1}];for(let v=0;v<r.length;v++){const S=r[v],C=new ie;C.position.set(S.x,S.y,S.z),C.rotation.z=S.tiltZ;const w=ga({seed:S.seed,hubblePaletteMix:.5,opacity:.78}),B=new N(new ze(S.w,S.h),w);if(B.renderOrder=2+v*2,C.add(B),!this.isSoftwareGl){const O=ga({seed:S.seed+.85,hubblePaletteMix:.5,opacity:.56}),k=new N(new ze(S.w*.92,S.h),O);k.rotation.y=Math.PI*.38,k.renderOrder=3+v*2,C.add(k)}e.add(C)}const i=this.isSoftwareGl?180:520,c=new Float32Array(i*3),p=new Float32Array(i*3),u=new Float32Array(i),o=new Float32Array(i);for(let v=0;v<i;v++){const S=v<7,C=S?Math.pow(d(v*5+1),1.2)*2.6:2.2+Math.pow(d(v*5+1),.9)*18,w=Math.acos(2*d(v*5+2)-1),B=d(v*5+3)*Math.PI*2;c[v*3]=C*Math.sin(w)*Math.cos(B),c[v*3+1]=C*Math.cos(w),c[v*3+2]=C*Math.sin(w)*Math.sin(B);const O=S?28e3:4200+d(v*5+4)*2e4;Re(O,x),p[v*3]=x.r,p[v*3+1]=x.g,p[v*3+2]=x.b,u[v]=S?2.4+(v===0?1.1:0):.55+d(v*5+5)*1.4,o[v]=S?1:.35+d(v*7+1)*.6}const t=new ae;t.setAttribute("position",new G(c,3)),t.setAttribute("color",new G(p,3)),t.setAttribute("aScale",new G(u,1)),t.setAttribute("aLuminosity",new G(o,1));const h=new ve(t,Be({baseSize:16,maxPixelSize:42,diffractionStrength:.72,opacity:.98}));h.renderOrder=10,e.add(h);const l=new ie;l.rotation.z=.26;const m=new Le(new Te({map:s,color:3718648,opacity:.65,blending:le,depthWrite:!1}));m.position.set(0,3.2,.5),m.scale.set(1.2,6.8,1);const M=m.clone();M.position.set(0,-3.2,.5),l.add(m,M);const f=this.createSinglePointGlint(16776171,15,.85);l.add(f),e.add(l);const g=new re;return e.add(g),this.registerMarkerAnchor({id:"marker_nascent_solar_system",label:"G2V Solar System",sublabel:"Protostellar Disk & Heliopause · 10^+12.95 m",node:g,layerBandId:"nebulas",minLog:12.5,maxLog:17.5,targetLogMeters:12.95,colorCss:"#facc15",physicalRadiusWorldAtOneToOne:.005}),v=>{e.rotation.y+=v*.022}}populateSolarSystemLayer(e,s){const a=new ie;a.rotation.x=.34,e.add(a),this.solarFocusContainer=a;const n=new ie;a.add(n),this.solarEclipticGroup=n,this.capyEarthPlanet=null;const r=new fe(1,this.isSoftwareGl?24:40,24),i=mo();i.uniforms.uAlphaRatio.value=this.fineStructureRatio,this.solarSunMat=i,this.solarSunMesh=new N(r,i),n.add(this.solarSunMesh);const c=this.createSinglePointGlint(16775149,22,.85);this.sunStarBeacon=c,n.add(c),this.solarCoronaSprite=new Le(new Te({map:s,color:16639626,opacity:.85,blending:le,depthWrite:!1})),n.add(this.solarCoronaSprite);const p=new re;n.add(p),this.registerMarkerAnchor({id:"marker_sun_g2v",label:"CapySol Star (G2V)",sublabel:"1.39M km · Heart of CapySol System",node:p,layerBandId:"stellar_systems",minLog:10.2,maxLog:15.2,targetLogMeters:9.14,colorCss:"#facc15",physicalRadiusWorldAtOneToOne:.0034});const u=[{id:"mercury",name:"Mercury",sub:"0.39 AU · 4,879 km",aAu:.387,rAu:2439.7/1495978707e-1,ecc:.205,incDeg:7,speed:1.65,colorHex:11051678,colorCss:"#d6d3d1",ringed:!1,targetLog:7.85},{id:"vulcanus",capytorioPlanetId:"vulcanus",name:"Vulcanus",sub:j.vulcanus.subtitle,aAu:j.vulcanus.semiMajorAu,rAu:j.vulcanus.radiusKm/1495978707e-1,ecc:j.vulcanus.eccentricity,incDeg:j.vulcanus.inclinationDeg,speed:j.vulcanus.orbitSpeed,initialPhaseRad:j.vulcanus.initialOrbitPhaseRad,colorHex:j.vulcanus.colorHex,colorCss:j.vulcanus.colorCss,ringed:!1,targetLog:7.11},{id:"venus",name:"Venus",sub:"0.72 AU · 12,104 km",aAu:.723,rAu:6051.8/1495978707e-1,ecc:.007,incDeg:3.4,speed:1.15,colorHex:16639626,colorCss:"#fde68a",ringed:!1,targetLog:7.85},{id:"capy_earth",capytorioPlanetId:"nauvis",name:"CapyWorld Planet (Nauvis)",sub:"1.00 AU · 12,742 km · Habitable",aAu:1,rAu:6371/1495978707e-1,ecc:.017,incDeg:0,speed:.85,initialPhaseRad:j.nauvis.initialOrbitPhaseRad,colorHex:3718648,colorCss:"#34d399",ringed:!1,targetLog:7.11},{id:"mars",name:"Mars",sub:"1.52 AU · 6,779 km",aAu:1.524,rAu:3389.5/1495978707e-1,ecc:.093,incDeg:1.85,speed:.58,colorHex:16347926,colorCss:"#fb923c",ringed:!1,targetLog:7.85},{id:"gleba",capytorioPlanetId:"gleba",name:"Gleba",sub:j.gleba.subtitle,aAu:j.gleba.semiMajorAu,rAu:j.gleba.radiusKm/1495978707e-1,ecc:j.gleba.eccentricity,incDeg:j.gleba.inclinationDeg,speed:j.gleba.orbitSpeed,initialPhaseRad:j.gleba.initialOrbitPhaseRad,colorHex:j.gleba.colorHex,colorCss:j.gleba.colorCss,ringed:!1,targetLog:7.11},{id:"fulgora",capytorioPlanetId:"fulgora",name:"Fulgora",sub:j.fulgora.subtitle,aAu:j.fulgora.semiMajorAu,rAu:j.fulgora.radiusKm/1495978707e-1,ecc:j.fulgora.eccentricity,incDeg:j.fulgora.inclinationDeg,speed:j.fulgora.orbitSpeed,initialPhaseRad:j.fulgora.initialOrbitPhaseRad,colorHex:j.fulgora.colorHex,colorCss:j.fulgora.colorCss,ringed:!1,targetLog:7.11},{id:"jupiter",name:"Jovian Giant",sub:"5.20 AU · 142,984 km",aAu:5.203,rAu:71492/1495978707e-1,ecc:.049,incDeg:1.3,speed:.28,colorHex:16096779,colorCss:"#fbbf24",ringed:!1,targetLog:8.93},{id:"aquilo",capytorioPlanetId:"aquilo",name:"Aquilo",sub:j.aquilo.subtitle,aAu:j.aquilo.semiMajorAu,rAu:j.aquilo.radiusKm/1495978707e-1,ecc:j.aquilo.eccentricity,incDeg:j.aquilo.inclinationDeg,speed:j.aquilo.orbitSpeed,initialPhaseRad:j.aquilo.initialOrbitPhaseRad,colorHex:j.aquilo.colorHex,colorCss:j.aquilo.colorCss,ringed:!1,targetLog:7.11},{id:"saturn",name:"Ringed Kronos",sub:"9.54 AU · 120,536 km",aAu:9.537,rAu:60268/1495978707e-1,ecc:.056,incDeg:2.49,speed:.17,colorHex:16707722,colorCss:"#fde047",ringed:!0,targetLog:8.93},{id:"uranus",name:"Uranus (Ice Giant)",sub:"19.2 AU · 51,118 km",aAu:19.19,rAu:25559/1495978707e-1,ecc:.046,incDeg:.77,speed:.095,colorHex:6809849,colorCss:"#67e8f9",ringed:!1,targetLog:8.93},{id:"neptune",name:"Neptune",sub:"30.1 AU · 49,528 km",aAu:30.07,rAu:24764/1495978707e-1,ecc:.009,incDeg:1.77,speed:.062,colorHex:3900150,colorCss:"#60a5fa",ringed:!1,targetLog:8.93}];this.solarPlanets=[],this.solarPlanetsByCapytorioId.clear(),this.solarPlanetMatsByCapytorioId.clear();for(let A=0;A<u.length;A++){const P=u[A],T=new ie;T.rotation.z=V.degToRad(P.incDeg),n.add(T);const E=P.capytorioPlanetId?P.colorHex:4674921,{line:X,unitCoords:te}=this.createOrbitHairline(22*(P.aAu/30.07),P.ecc,E);T.add(X);const D=new ie;D.rotation.y=P.initialPhaseRad??A*.94+.45,T.add(D);const U=P.capytorioPlanetId?Vt(ge,{sanctuaryDir:_e,forestDir:Je}):P.id==="jupiter"||P.id==="saturn"?vo(ge):qt({sunDir:ge,baseColorHex:P.colorHex,highlandColorHex:14870768}),y=new N(new fe(1,this.isSoftwareGl?18:28,20),U);if(P.capytorioPlanetId){const R=U,_=j[P.capytorioPlanetId];this.applyPlanetUniformStyleToMaterial(R,_),this.solarPlanetMatsByCapytorioId.set(P.capytorioPlanetId,R);const F=this.capytorioPlanetBundles.get(P.capytorioPlanetId);F!=null&&F.equirectTex&&(R.uniforms.uNauvisMap.value=F.equirectTex,R.uniforms.uNauvisBlend.value=1)}if(P.id==="capy_earth"){this.capyEarthBodyMat=U,this.nauvisPlanetTex&&(this.capyEarthBodyMat.uniforms.uNauvisMap.value=this.nauvisPlanetTex,this.capyEarthBodyMat.uniforms.uNauvisBlend.value=1);const R=new N(new gt(1.38,2.25,48),jt({innerRadius:1.38,outerRadius:2.25,planetRadius:1,sunDir:ge}));R.rotation.x=Math.PI*.43,R.visible=!1,y.add(R),this.capyEarthRingMesh=R}else if(P.ringed){const R=new N(new gt(1.35,2.32,48),jt({innerRadius:1.35,outerRadius:2.32,planetRadius:1,sunDir:ge}));R.rotation.x=Math.PI*.43,y.add(R)}const L=this.createSinglePointGlint(P.colorHex,P.capytorioPlanetId?8.2:P.aAu>=5?8.5:6.8,P.capytorioPlanetId?.24:.18);y.add(L),D.add(y);const W={name:P.name,semiMajorAu:P.aAu,radiusAu:P.rAu,eccentricity:P.ecc,inclinationRad:V.degToRad(P.incDeg),angularSpeed:P.speed,pivot:D,bodyMesh:y,glintPoint:L,orbitLine:X,baseOrbitPoints:te,targetLogMeters:P.targetLog,colorCss:P.colorCss};this.solarPlanets.push(W),P.capytorioPlanetId&&this.solarPlanetsByCapytorioId.set(P.capytorioPlanetId,W),P.id==="capy_earth"&&(this.capyEarthPlanet=W),this.registerMarkerAnchor({id:`marker_planet_${P.id}`,label:P.name,sublabel:P.sub,node:y,layerBandId:"stellar_systems",minLog:10.6,maxLog:14.5,targetLogMeters:P.targetLog,colorCss:P.colorCss,physicalRadiusWorldAtOneToOne:22*(P.rAu/30.07)})}const o=this.isSoftwareGl?360:1200;this.solarBeltBaseAu=new Float32Array(o*3);const t=new Float32Array(o*3),h=new Float32Array(o*3),l=new Float32Array(o),m=new Float32Array(o);for(let A=0;A<o;A++){const P=A%5<3,T=P?30.5+Math.pow(d(A*5+1),1.3)*19.5:2.15+d(A*5+1)*1.1,E=d(A*5+2)*Math.PI*2,X=(d(A*5+3)-.5)*(P?.16:.09);this.solarBeltBaseAu[A*3]=T,this.solarBeltBaseAu[A*3+1]=E,this.solarBeltBaseAu[A*3+2]=X,x.setHex(P?12248829:14078929),h[A*3]=x.r,h[A*3+1]=x.g,h[A*3+2]=x.b,l[A]=.45+d(A*5+4)*.65,m[A]=P?.32:.42}const M=new ae;M.setAttribute("position",new G(t,3)),M.setAttribute("color",new G(h,3)),M.setAttribute("aScale",new G(l,1)),M.setAttribute("aLuminosity",new G(m,1)),this.solarBeltPoints=new ve(M,Be({baseSize:6.5,minPixelSize:1.4,maxPixelSize:5.5,diffractionStrength:0,opacity:.55})),n.add(this.solarBeltPoints);const f=new re;f.position.set(2.8*(22/30.07),0,0),n.add(f),this.registerMarkerAnchor({id:"marker_asteroid_belt",label:"Main Asteroid Belt",sublabel:"2.2–3.2 AU · Ceres & Silicates",node:f,layerBandId:"stellar_systems",minLog:10.4,maxLog:14.2,targetLogMeters:11.65,colorCss:"#d6d3d1",physicalRadiusWorldAtOneToOne:2.8*(22/30.07)});const g=new re;g.position.set(38*(22/30.07),0,0),n.add(g),this.registerMarkerAnchor({id:"marker_kuiper_belt",label:"Kuiper Belt & Scattered Disk",sublabel:"30–50 AU · Pluto & Icy Bodies",node:g,layerBandId:"stellar_systems",minLog:10.8,maxLog:14.8,targetLogMeters:12.95,colorCss:"#7dd3fc",physicalRadiusWorldAtOneToOne:38*(22/30.07)});const v=this.isSoftwareGl?450:1600,S=new Float32Array(v*3),C=new Float32Array(v*3),w=new Float32Array(v),B=new Float32Array(v);for(let A=0;A<v;A++){const P=60+Math.pow(d(A*7+1),.85)*80,T=Math.acos(2*d(A*7+2)-1),E=d(A*7+3)*Math.PI*2;S[A*3]=P*Math.sin(T)*Math.cos(E),S[A*3+1]=P*Math.cos(T),S[A*3+2]=P*Math.sin(T)*Math.sin(E);const X=P<90;x.setHex(X?13630206:14742270),C[A*3]=x.r,C[A*3+1]=x.g,C[A*3+2]=x.b,w[A]=.5+d(A*7+4)*.9,B[A]=.35+d(A*7+5)*.45}const O=new ae;O.setAttribute("position",new G(S,3)),O.setAttribute("color",new G(C,3)),O.setAttribute("aScale",new G(w,1)),O.setAttribute("aLuminosity",new G(B,1)),this.solarOortPoints=new ve(O,Be({baseSize:6.8,minPixelSize:1.2,maxPixelSize:4.8,diffractionStrength:0,opacity:.65})),e.add(this.solarOortPoints);const k=new re;return k.position.set(0,0,85),e.add(k),this.registerMarkerAnchor({id:"marker_oort_cloud",label:"Oort Cometary Cloud",sublabel:"2,000–100,000 AU · Spherical Reservoir",node:k,layerBandId:"stellar_systems",minLog:11.2,maxLog:15.2,targetLogMeters:12.95,colorCss:"#38bdf8",physicalRadiusWorldAtOneToOne:85}),this.applySolarSystemRescaler(1),(A,P,T,E)=>{Math.abs(T-this.lastGammaApplied)>.002&&this.applySolarSystemRescaler(T);const X=fa.find(D=>D.id===this.orbitTimeScaleId)||fa[4];let te=0;this.orbitTimeScaleId!=="paused"&&Number.isFinite(X.earthOrbitDurationSec)&&X.earthOrbitDurationSec>0&&(te=Math.PI*2/X.earthOrbitDurationSec);for(let D=0;D<this.solarPlanets.length;D++){const U=this.solarPlanets[D],y=Math.max(.2,U.semiMajorAu||1),L=te*Math.pow(y,-1.5);U.pivot.rotation.y+=L*A,U.orbitLine.visible=E||T<.92}if(this.solarBeltPoints){const U=te*Math.pow(2.8,-1.5);this.solarBeltPoints.rotation.y+=U*A}if(this.solarOortPoints&&(this.solarOortPoints.rotation.y+=A*.003,this.solarOortPoints.rotation.x+=A*.0015),this.solarCoronaSprite){const D=this.solarCoronaSprite.material;D.opacity=V.clamp(.72+.14*V.clamp(this.fineStructureRatio,.55,2.2),.45,.98)}}}applySolarSystemRescaler(e){this.lastGammaApplied=e;const s=22,a=30.07,n=.00465047/a,r=e>=.995?s*n:s*Math.pow(n,e)*.58;this.solarSunMesh&&this.solarSunMesh.scale.setScalar(Math.max(.0034,r)),this.solarCoronaSprite&&this.solarCoronaSprite.scale.setScalar(Math.max(2.6,r*5.2));for(let i=0;i<this.solarPlanets.length;i++){const c=this.solarPlanets[i],p=s*Math.pow(c.semiMajorAu/a,e),u=c.radiusAu/a,o=e>=.995?s*u:s*Math.pow(u,e)*.44;c.bodyMesh.position.set(p*(1-c.eccentricity),0,0),c.bodyMesh.scale.setScalar(Math.max(1e-5,o));const t=c.orbitLine.geometry.attributes.position,h=t.array,l=c.baseOrbitPoints;for(let m=0;m<h.length;m+=3)h[m]=l[m]*p,h[m+1]=0,h[m+2]=l[m+2]*p;t.needsUpdate=!0}if(this.solarBeltPoints&&this.solarBeltBaseAu){const i=this.solarBeltPoints.geometry.attributes.position,c=i.array,p=this.solarBeltBaseAu.length/3;for(let u=0;u<p;u++){const o=this.solarBeltBaseAu[u*3],t=this.solarBeltBaseAu[u*3+1],h=this.solarBeltBaseAu[u*3+2],l=s*Math.pow(o/a,e);c[u*3]=Math.cos(t)*l,c[u*3+1]=l*h,c[u*3+2]=Math.sin(t)*l}i.needsUpdate=!0}this.solarOortPoints&&this.solarOortPoints.scale.setScalar(Math.pow(1,e))}populatePlanetarySystemLayer(e){const s=new ie;s.rotation.x=.41,e.add(s),this.planetarySystemGroup=s;const a=new ie;a.rotation.z=V.degToRad(5.14),s.add(a);const{line:n}=this.createOrbitHairline(Pa,.055,9741240);a.add(n);const r=new ie;a.add(r),this.planetaryMoonPivot=r;const i=qt({sunDir:ge,baseColorHex:9741240,highlandColorHex:15857145}),c=new N(new fe(Aa,this.isSoftwareGl?14:22,14),i);c.position.set(Pa*(1-.055),0,0),r.add(c),this.planetaryMoonMesh=c;const p=this.createSinglePointGlint(15857145,13.5,.46);c.add(p);const u=new ie;u.rotation.y=1.85,s.add(u),this.planetaryMinimoonPivot=u;const{line:o}=this.createOrbitHairline(Ga,.02,16436245);s.add(o);const t=new N(new fe(La,this.isSoftwareGl?10:16,10),qt({sunDir:ge,baseColorHex:16436245,highlandColorHex:16707722}));t.position.set(Ga,0,0),u.add(t);const h=this.createSinglePointGlint(16436245,10.5,.36);t.add(h);const{line:l}=this.createOrbitHairline(21,0,3718648);s.add(l);const m=n.material,M=o.material,f=l.material,g=new re;return s.add(g),this.registerMarkerAnchor({id:"marker_capy_earth_globe",label:"Capy-Earth (Habitable)",sublabel:"12,742 km · Primary World",node:g,layerBandId:"planetary_system",minLog:6.8,maxLog:10.5,targetLogMeters:Ca,colorCss:"#34d399",physicalRadiusWorldAtOneToOne:Xt*Math.pow(10,Ca-8.85)}),this.registerMarkerAnchor({id:"marker_capy_moon",label:"Capy-Moon",sublabel:"3,474 km · 384,400 km Orbit",node:c,layerBandId:"planetary_system",minLog:7.2,maxLog:10.5,targetLogMeters:7.85,colorCss:"#94a3b8",physicalRadiusWorldAtOneToOne:Aa}),this.registerMarkerAnchor({id:"marker_planetary_ring_plane",label:"Ring Plane & Minimoon Yuzu-1",sublabel:"Ice & Silicate Ring System",node:t,layerBandId:"planetary_system",minLog:7.4,maxLog:10.2,targetLogMeters:8.85,colorCss:"#facc15",physicalRadiusWorldAtOneToOne:La}),(v,S,C,w)=>{r.rotation.y+=v*.018,u.rotation.y+=v*.045,n.visible=!0,o.visible=!0,l.visible=w,m&&(m.opacity=w?.56:.28),M&&(M.opacity=w?.52:.24),f&&(f.opacity=.34)}}createCurvedSurfacePatchGeometry(e,s,a,n){const r=n+1,i=r*r,c=new Float32Array(i*3),p=new Float32Array(i*3),u=new Float32Array(i*3),o=new Float32Array(i*2),t=new H(0,1,0).cross(e);t.lengthSq()<1e-6&&t.set(1,0,0).cross(e),t.normalize();const h=new H().crossVectors(e,t).normalize(),l=Math.tan(a),m=new H;let M=0,f=0;for(let S=0;S<r;S++){const C=S/n,w=(C*2-1)*l;for(let B=0;B<r;B++){const O=B/n,k=(O*2-1)*l;m.set(e.x,e.y,e.z).addScaledVector(t,k).addScaledVector(h,w).normalize(),c[M]=(m.x-e.x)*s,c[M+1]=(m.y-e.y)*s,c[M+2]=(m.z-e.z)*s,p[M]=m.x,p[M+1]=m.y,p[M+2]=m.z,u[M]=m.x,u[M+1]=m.y,u[M+2]=m.z,o[f]=O,o[f+1]=C,M+=3,f+=2}}const g=[];for(let S=0;S<n;S++)for(let C=0;C<n;C++){const w=S*r+C,B=w+1,O=w+r,k=O+1;g.push(w,B,O,B,k,O)}const v=new ae;return v.setAttribute("position",new G(c,3)),v.setAttribute("normal",new G(p,3)),v.setAttribute("aSphereDir",new G(u,3)),v.setAttribute("uv",new G(o,2)),v.setIndex(g),v.computeBoundingSphere(),v}populatePlanetGlobeLayer(e){var B;const s=new ie;e.add(s),this.planetSurfaceAlignGroup=s;const a=new ie;s.add(a),this.planetGlobeContainer=a;const n=Xt,r=Vt(ge,{sanctuaryDir:_e,forestDir:Je,anchorEast:Jt,anchorSouth:_a});this.nauvisPlanetTex&&this.syncNauvisPyramidUniformsOnMaterial(r,1),this.planetGlobeMat=r;const i=new N(new fe(n,this.isSoftwareGl?32:96,this.isSoftwareGl?22:64),r);a.add(i),this.planetGlobeMesh=i;const c=Ma(ge,{sanctuaryDir:_e});this.planetCloudSphereMat=c;const p=new N(new fe(n*1.005,this.isSoftwareGl?28:52,this.isSoftwareGl?18:34),c);a.add(p),this.planetCloudMesh=p;const u=wa({sunDir:ge,rayleighColor:new de(.2,.6,1),intensity:1.85});this.planetRayleighMat=u,this.atmosphereRayleighMat=u;const o=new N(new fe(n*1.018,this.isSoftwareGl?28:52,this.isSoftwareGl?18:34),u);a.add(o),this.planetRayleighMesh=o;const t=jt({innerRadius:n*1.65,outerRadius:n*2.85,planetRadius:n,sunDir:ge}),h=new N(new gt(n*1.65,n*2.85,this.isSoftwareGl?36:64),t);h.rotation.x=Math.PI*.5,h.visible=((B=this.pendingProceduralBiome)==null?void 0:B.ringSystemEnabled)??!1,a.add(h),this.planetaryRingMesh=h;const l=this.createSinglePointGlint(this.nauvisPlanetAvgColorHex??3718648,17.5,.72);l.visible=!1,a.add(l),this.planetOrbitalGlint=l;const m=new re;m.position.copy(_e).multiplyScalar(n),a.add(m);const M=this.createSinglePointGlint(16096779,13.5,.42);M.position.copy(_e).multiplyScalar(n*1.002),a.add(M),this.registerMarkerAnchor({id:"marker_capytorio_continent",label:"Capytorio Industrial Continent",sublabel:"Near Hemisphere · 22.5°N 42.0°E",node:m,layerBandId:"planet",minLog:4.8,maxLog:8.2,targetLogMeters:4.9,colorCss:"#f59e0b",physicalRadiusWorldAtOneToOne:.15});const f=new re;f.position.copy(Je).multiplyScalar(n),a.add(f);const g=this.createSinglePointGlint(3462041,13.5,.42);g.position.copy(Je).multiplyScalar(n*1.002),a.add(g),this.registerMarkerAnchor({id:"marker_sanctuary_landmass",label:"Forest World · Capybara Sanctuary",sublabel:"Far Hemisphere · 22.5°N 138.0°W (Orbit Access)",node:f,layerBandId:"planet",minLog:4.8,maxLog:8.2,targetLogMeters:4.9,colorCss:"#34d399",physicalRadiusWorldAtOneToOne:.15});const v=new ie;v.position.copy(_e).multiplyScalar(n),s.add(v),this.planetSurfaceAnchorGroup=v,this.planetLodMats=[];const S=this.isSoftwareGl?36:68,C=(O,k,A,P)=>{const T=Vt(ge,{useSphereDirAttr:!0,sanctuaryDir:_e,forestDir:Je});this.nauvisPlanetTex&&(T.uniforms.uNauvisMap.value=this.nauvisPlanetTex,T.uniforms.uNauvisBlend.value=1),T.polygonOffset=!0,T.polygonOffsetFactor=P,T.polygonOffsetUnits=P;const E=this.createCurvedSurfacePatchGeometry(_e,O,k,A),X=new N(E,T);return X.visible=!1,v.add(X),this.planetLodMats.push(T),X};this.planetLod1Mesh=C(n,.4,S,-1),this.planetLod2Mesh=C(n,.075,S,-2),this.planetLod3Mesh=C(n,.014,this.isSoftwareGl?32:64,-3),this.planetCloudPatchMeshes=[],this.planetCloudPatchMats=[],this.atmosphereCloudMats=[];const w=[1.005,1.01];for(let O=0;O<w.length;O++){const k=Ma(ge,{useSphereDirAttr:!0,sanctuaryDir:_e,doubleSide:!0}),A=this.createCurvedSurfacePatchGeometry(_e,n*w[O],.42,this.isSoftwareGl?24:44),P=new N(A,k);P.visible=!1,P.renderOrder=3+O,v.add(P),this.planetCloudPatchMeshes.push(P),this.planetCloudPatchMats.push(k),this.atmosphereCloudMats.push(k)}return O=>{h.visible&&(h.rotation.z+=O*.003)}}populateAtmosphereLayer(e){const s=new re;s.position.set(0,0,0),e.add(s),this.registerMarkerAnchor({id:"marker_sanctuary_archipelago",label:"Capybara Forest Archipelago",sublabel:"Atmospheric Entry · 6.3 m",node:s,layerBandId:"atmosphere",minLog:3.5,maxLog:6.5,targetLogMeters:.8,colorCss:"#34d399",physicalRadiusWorldAtOneToOne:.001});const a=this.isSoftwareGl?14:22,n=4,r=new fe(2.4,12,8),i=new se({color:16777215,emissive:14870768,emissiveIntensity:.28,roughness:.95,transparent:!0,opacity:.58,depthWrite:!1}),c=new Ae(r,i,a*n);let p=0;for(let u=0;u<a;u++){const o=u/a*Math.PI*2+d(u*11+3)*.22,t=22+d(u*17+5)*28,h=Math.cos(o)*t,l=Math.sin(o)*t,M=l>12&&Math.abs(h)<16?h>=0?h+16:h-16:h,f=1.8+d(u*13+7)*5.2;for(let g=0;g<n;g++){const v=(g-1.5)*3.2+(d(p*5+1)-.5)*1.8,S=(d(p*9+2)-.5)*3,C=(g===1||g===2?.75:0)+(d(p*3+4)-.5)*.6,w=(g===1||g===2?1.95:1.35)+d(p*7+3)*.65,B=.44+d(p*13+6)*.22;I.position.set(M+v,f+C,l+S),I.scale.set(w,B,w*.85),I.rotation.set(0,o,0),I.updateMatrix(),c.setMatrixAt(p++,I.matrix)}}return c.instanceMatrix.needsUpdate=!0,c.computeBoundingSphere(),e.add(c),u=>{c.rotation.y+=u*.004}}populateLandMassesLayer(e){const s=this.isSoftwareGl?32:48,a=[0,2.8,6.2,10.5,16,22.5,30,39,50,64],n=[],r=[],i=[],c=new de(4694856),p=new de(2651190),u=new de(2054445),o=new de(5397608),t=new de(14412542),h=new de;for(let D=0;D<a.length;D++){const U=a[D];for(let y=0;y<s;y++){const L=y/s*Math.PI*2,W=Math.cos(L)*U,R=Math.sin(L)*U,_=Math.sin(L*5+.6)*.45+Math.cos(L*9-1.2)*.32+Math.sin(L*3+U*.09)*.23,F=Math.exp(-Math.pow((L-.68)*2.4,2));let q=-.8;if(U>9){const Z=Math.min(1,(U-9)/38);q+=Z*Z*11.5*(.55+.55*Math.max(0,_))*(1-F*.72)}if(n.push(W,q,R),U<5.5?h.copy(c).lerp(p,U/5.5):q<3.6?h.copy(p).lerp(u,Math.min(1,(U-5.5)/22)):q<7.2?h.copy(u).lerp(o,Math.min(1,(q-3.6)/3.6)):h.copy(o).lerp(t,Math.min(1,(q-7.2)/3.2)),r.push(h.r,h.g,h.b),D<a.length-1){const Z=(y+1)%s,Y=D*s+y,xe=D*s+Z,Ue=(D+1)*s+y,je=(D+1)*s+Z;i.push(Y,xe,Ue,xe,je,Ue)}}}const l=new ae;l.setAttribute("position",new Ke(n,3)),l.setAttribute("color",new Ke(r,3)),l.setIndex(i),l.computeVertexNormals();const m=new N(l,new se({vertexColors:!0,roughness:.9,metalness:0,side:ke}));e.add(m);const M=this.isSoftwareGl?64:120,f=new Nt(1.15,1),g=new se({color:2520372,roughness:.88}),v=new Ae(f,g,M);for(let D=0;D<M;D++){const U=d(D*19+3)*Math.PI*2,y=5.2+Math.pow(d(D*23+7),.82)*20,L=Math.cos(U)*y,W=Math.sin(U)*y,R=y>9?Math.min(1,(y-9)/38):0,_=Math.sin(U*5+.6)*.45+Math.cos(U*9-1.2)*.32+Math.sin(U*3+y*.09)*.23,F=Math.exp(-Math.pow((U-.68)*2.4,2)),q=-.75+R*R*11.5*(.55+.55*Math.max(0,_))*(1-F*.72),Z=.85+d(D*7+2)*1.15;I.position.set(L,q+.32*Z,W),I.scale.set(Z*1.2,Z*.52,Z*1.2),I.rotation.set(0,U,0),I.updateMatrix(),v.setMatrixAt(D,I.matrix),x.setHex(D%3===0?2984508:D%2===0?2256434:1725994),v.setColorAt(D,x)}v.instanceMatrix.needsUpdate=!0,v.instanceColor&&(v.instanceColor.needsUpdate=!0),v.computeBoundingSphere(),e.add(v);const S=[new H(38,-.58,30),new H(21,-.58,16.5),new H(9.5,-.58,6.8),new H(6.8,-.58,-1.8),new H(12.5,-.58,-14),new H(26,-.58,-32)],C=new dt(S),w=28,B=[],O=[];for(let D=0;D<=w;D++){const U=D/w,y=C.getPoint(U),L=C.getTangent(U),W=-L.z,R=L.x,_=1.65+Math.sin(U*Math.PI)*.85;if(B.push(y.x-W*_,y.y,y.z-R*_),B.push(y.x+W*_,y.y,y.z+R*_),D<w){const F=D*2;O.push(F,F+1,F+2,F+1,F+3,F+2)}}const k=new ae;k.setAttribute("position",new Ke(B,3)),k.setIndex(O),k.computeVertexNormals();const A=new N(k,new se({color:3718648,emissive:223649,emissiveIntensity:.14,roughness:.2,metalness:.15,side:ke}));e.add(A);const P=this.isSoftwareGl?10:16,T=3,E=new fe(1.85,12,8),X=new se({color:16777215,emissive:14870768,emissiveIntensity:.2,roughness:.95,transparent:!0,opacity:.48,depthWrite:!1}),te=new Ae(E,X,P*T);for(let D=0;D<P;D++){const U=D/P*Math.PI*2+d(D*7+3)*.24,y=38+d(D*11+5)*18,L=12.5+d(D*13+7)*4.5,W=Math.cos(U)*y,R=Math.sin(U)*y;for(let _=0;_<T;_++){const F=D*T+_,q=(_-1)*3.1+(d(F*5+1)-.5)*1.4,Z=(d(F*9+2)-.5)*2.2,Y=(_===1?.65:0)+(d(F*3+4)-.5)*.5,xe=(_===1?1.85:1.35)+d(F*17+3)*.55,Ue=.52+d(F*13+6)*.22;I.position.set(W+q,L+Y,R+Z),I.scale.set(xe,Ue,xe*.85),I.rotation.set(0,U,0),I.updateMatrix(),te.setMatrixAt(F,I.matrix)}}return te.instanceMatrix.needsUpdate=!0,te.computeBoundingSphere(),e.add(te),D=>{te.rotation.y+=D*.006}}populateEcosystemsLayer(e){this.ecosystemMeadowMat=new se({color:2522425,roughness:.86}),this.ecosystemRiverMat=new se({color:3718648,emissive:223649,emissiveIntensity:.14,roughness:.2,metalness:.16,side:ke});const s=this.isSoftwareGl?28:44,a=[0,3.5,7.5,13,21,32,46,62],n=[],r=[],i=[],c=new de(5023300),p=new de(2452530),u=new de(1789479),o=new de;for(let L=0;L<a.length;L++){const W=a[L];for(let R=0;R<s;R++){const _=R/s*Math.PI*2,F=Math.cos(_)*W,q=Math.sin(_)*W,Z=W>18?(Math.sin(_*4+W*.08)*.5+.5)*Math.min(4.8,(W-18)*.11):0;if(n.push(F,Z-.55,q),W<7.5?o.copy(c).lerp(p,W/7.5):o.copy(p).lerp(u,Math.min(1,(W-7.5)/36)),r.push(o.r,o.g,o.b),L<a.length-1){const Y=(R+1)%s,xe=L*s+R,Ue=L*s+Y,je=(L+1)*s+R,ft=(L+1)*s+Y;i.push(xe,Ue,je,Ue,ft,je)}}}const t=new ae;t.setAttribute("position",new Ke(n,3)),t.setAttribute("color",new Ke(r,3)),t.setIndex(i),t.computeVertexNormals();const h=new N(t,new se({vertexColors:!0,roughness:.9,side:ke}));e.add(h);const l=[new H(24,-.45,22),new H(12.5,-.45,10.2),new H(6.2,-.45,3.8),new H(8.5,-.45,-5.5),new H(18,-.45,-20)],m=new dt(l),M=22,f=[],g=[];for(let L=0;L<=M;L++){const W=L/M,R=m.getPoint(W),_=m.getTangent(W),F=-_.z,q=_.x,Z=1.45;if(f.push(R.x-F*Z,R.y,R.z-q*Z),f.push(R.x+F*Z,R.y,R.z+q*Z),L<M){const Y=L*2;g.push(Y,Y+1,Y+2,Y+1,Y+3,Y+2)}}const v=new ae;v.setAttribute("position",new Ke(f,3)),v.setIndex(g),v.computeVertexNormals(),e.add(new N(v,this.ecosystemRiverMat));const S=[new H(-14,-.46,20),new H(-4.5,-.46,8.2),new H(0,-.45,0),new H(-1.2,-.46,-12),new H(2.5,-.46,-24)],C=new dt(S),w=[],B=[];for(let L=0;L<=20;L++){const W=L/20,R=C.getPoint(W),_=C.getTangent(W),F=-_.z,q=_.x,Z=.65;if(w.push(R.x-F*Z,R.y,R.z-q*Z),w.push(R.x+F*Z,R.y,R.z+q*Z),L<20){const Y=L*2;B.push(Y,Y+1,Y+2,Y+1,Y+3,Y+2)}}const O=new ae;O.setAttribute("position",new Ke(w,3)),O.setIndex(B),O.computeVertexNormals(),e.add(new N(O,new se({color:14071932,roughness:.92,side:ke})));const k=new $e(.18,.3,1.5,6),A=new se({color:7029286,roughness:.92}),P=new Nt(1.35,1),T=new Wt(1.1,2.6,7),E=this.isSoftwareGl?68:140,X=this.isSoftwareGl?56:110,te=new Ae(k,A,E),D=new Ae(P,this.ecosystemMeadowMat,E),U=new Ae(k,A,X),y=new Ae(T,this.ecosystemMeadowMat,X);for(let L=0;L<E;L++){const W=d(L*17+1)*Math.PI*2,R=5.2+Math.pow(d(L*19+3),.85)*32,_=Math.cos(W)*R,F=Math.sin(W)*R,q=_>4.5&&_<16&&F>-4&&F<14?2.8:0,Z=_+q,Y=.72+d(L*7+5)*.72,xe=-.5+(R>18?Math.min(3,(R-18)*.06):0);I.position.set(Z,xe+.7*Y,F),I.scale.set(Y,Y,Y),I.rotation.set(0,W,0),I.updateMatrix(),te.setMatrixAt(L,I.matrix),I.position.set(Z,xe+2*Y,F),I.scale.set(Y*1.15,Y*.86,Y*1.15),I.updateMatrix(),D.setMatrixAt(L,I.matrix),x.setHex(L%4===0?5023300:L%3===0?3050300:2322226),D.setColorAt(L,x)}for(let L=0;L<X;L++){const W=d(L*23+11)*Math.PI*2,R=8.5+d(L*29+7)*36,_=Math.cos(W)*R,F=Math.sin(W)*R,q=.8+d(L*13+4)*.75,Z=-.5+(R>18?Math.min(3.5,(R-18)*.08):0);I.position.set(_,Z+.65*q,F),I.scale.set(q*.9,q,q*.9),I.rotation.set(0,W,0),I.updateMatrix(),U.setMatrixAt(L,I.matrix),I.position.set(_,Z+2.2*q,F),I.scale.set(q,q*1.15,q),I.updateMatrix(),y.setMatrixAt(L,I.matrix),x.setHex(L%3===0?1467700:1988145),y.setColorAt(L,x)}return te.instanceMatrix.needsUpdate=!0,D.instanceMatrix.needsUpdate=!0,U.instanceMatrix.needsUpdate=!0,y.instanceMatrix.needsUpdate=!0,D.instanceColor&&(D.instanceColor.needsUpdate=!0),y.instanceColor&&(y.instanceColor.needsUpdate=!0),te.computeBoundingSphere(),D.computeBoundingSphere(),U.computeBoundingSphere(),y.computeBoundingSphere(),e.add(te,D,U,y),()=>{}}populateForestCanopyMotesLayer(e,s){const a=new ie;a.position.y=-.82,e.add(a);const n=new N(new io(21.5,36),new se({color:3897922,roughness:.92,metalness:0}));n.rotation.x=-Math.PI/2,n.position.y=-.02,a.add(n);const r=new N(new gt(18.5,46,40),new se({color:2383154,roughness:.95,metalness:0}));r.rotation.x=-Math.PI/2,r.position.y=-.05,a.add(r);const i=new $e(.42,.72,1,7),c=new se({color:7029286,roughness:.94}),p=new Nt(2.35,1),u=new Wt(1.9,4.4,7),o=new se({color:2785079,roughness:.84}),t=this.isSoftwareGl?24:44,h=this.isSoftwareGl?18:34,l=new Ae(i,c,t),m=new Ae(p,o,t),M=new Ae(i,c,h),f=new Ae(u,o,h);for(let w=0;w<t;w++){const B=w/t*Math.PI*2+d(w*11+3)*.25,O=16.5+d(w*17+5)*24,k=Math.cos(B)*O,A=Math.sin(B)*O,P=A>2.5&&Math.abs(k)<14.5?k>=0?k+14.5:k-14.5:k,T=.85+d(w*7+2)*.55,E=6.2*T;I.position.set(P,E*.5,A),I.scale.set(T,E,T),I.rotation.set(0,B,0),I.updateMatrix(),l.setMatrixAt(w,I.matrix),I.position.set(P,E+.65*T,A),I.scale.set(T*1.15,T*.78,T*1.15),I.updateMatrix(),m.setMatrixAt(w,I.matrix),x.setHex(w%3===0?3905090:w%2===0?2520372:1924651),m.setColorAt(w,x)}for(let w=0;w<h;w++){const B=w/h*Math.PI*2+d(w*23+7)*.3,O=19+d(w*29+11)*26,k=Math.cos(B)*O,A=Math.sin(B)*O,P=A>2.5&&Math.abs(k)<15.5?k>=0?k+15.5:k-15.5:k,T=.9+d(w*13+4)*.65,E=5.4*T;I.position.set(P,E*.5,A),I.scale.set(T*.85,E,T*.85),I.rotation.set(0,B,0),I.updateMatrix(),M.setMatrixAt(w,I.matrix),I.position.set(P,E+1.4*T,A),I.scale.set(T,T*1.15,T),I.updateMatrix(),f.setMatrixAt(w,I.matrix),x.setHex(w%2===0?1467700:1988145),f.setColorAt(w,x)}l.instanceMatrix.needsUpdate=!0,m.instanceMatrix.needsUpdate=!0,M.instanceMatrix.needsUpdate=!0,f.instanceMatrix.needsUpdate=!0,m.instanceColor&&(m.instanceColor.needsUpdate=!0),f.instanceColor&&(f.instanceColor.needsUpdate=!0),l.computeBoundingSphere(),m.computeBoundingSphere(),M.computeBoundingSphere(),f.computeBoundingSphere(),a.add(l,m,M,f);const g=this.isSoftwareGl?28:64,v=new Float32Array(g*3);for(let w=0;w<g;w++)v[w*3]=(d(w*3+1)-.5)*18,v[w*3+1]=d(w*3+2)*6.5,v[w*3+2]=(d(w*3+3)-.5)*18;const S=new ae;S.setAttribute("position",new G(v,3));const C=new ve(S,new no({map:s,color:16707722,size:.32,opacity:.55,blending:le,depthWrite:!1}));return a.add(C),w=>{C.rotation.y+=w*.06}}populateLeafAndFurMicroLayer(e,s,a){let n=!1;return ja(async()=>{const{buildForestMicroDiorama:r}=await import("./ForestMicroDioramaBuilder-CVG_Ys2I.js");return{buildForestMicroDiorama:r}},__vite__mapDeps([0,1,2]),import.meta.url).then(({buildForestMicroDiorama:r})=>{if(n||!s.parent)return;n=!0;const i=r(s,a,this.isSoftwareGl,this.activeForestSpecimenId);this.forestDiorama=i,e.materials=this.collectLayerMaterials(s),i.setActiveSpecimen(this.activeForestSpecimenId)}),(r,i)=>{var c;(c=this.forestDiorama)==null||c.tick(r,i)}}populateBiologicalCellsLayer(e){const s=new se({color:1096065,emissive:413243,emissiveIntensity:.42,roughness:.32,opacity:.55}),a=5.6,n=[[0,0],[9.9,0],[-9.9,0],[4.95,8.55],[-4.95,8.55],[4.95,-8.55],[-4.95,-8.55]];for(let u=0;u<n.length;u++){const[o,t]=n[u],h=new N(new $e(a,a,3.8,6,1,!0),s);h.position.set(o,0,t),e.add(h)}const r=new se({color:8490232,emissive:4405450,emissiveIntensity:.55,roughness:.28,transparent:!0}),i=new N(new fe(2.2,24,24),r);this.cellNucleusMesh=i,this.cellNucleusMat=r,e.add(i);const c=new ie,p=new se({color:2278750,emissive:1332013,emissiveIntensity:.48,roughness:.28});for(let u=0;u<16;u++){const o=u/16*Math.PI*2,t=new N(new fe(.56,14,14),p);t.scale.set(1.55,.58,.95),t.position.set(Math.cos(o)*3.9,Math.sin(o*2)*.45,Math.sin(o)*3.9),t.rotation.y=-o,c.add(t)}return e.add(c),e.rotation.x=.58,this.registerMarkerAnchor({id:"marker_cell_dna_chromatin",label:"Chromatin DNA Helix",sublabel:"3.4 nm Pitch · Inside Nucleus",node:i,layerBandId:"biological_cells",minLog:-8,maxLog:-3.6,targetLogMeters:-8.47,colorCss:"#2dd4bf",physicalRadiusWorldAtOneToOne:.002}),u=>{c.rotation.y+=u*.3}}ensureChromatinBridgeBuilt(){if(this.chromatinBridgeGroup)return;const e=new ie;e.name="scale_bridge_chromatin_nucleosome",e.visible=!1,e.matrixWorldAutoUpdate=!1,e.rotation.z=.24,ht(e),this.rootGroup.add(e),this.chromatinBridgeGroup=e,this.chromatinBridgeMats.length=0,this.glowCoolTex||(this.glowCoolTex=this.createSoftRadialTexture("rgba(235,248,255,1)","rgba(56,189,248,0.38)"),this.glowCoolTex.userData.sharedAsset=!0);const s=this.glowCoolTex,a=new Te({map:s,color:3718648,opacity:.42,transparent:!0,blending:le,depthWrite:!1}),n=new Le(a);n.scale.setScalar(24),e.add(n),this.chromatinBridgeMats.push({mat:a,baseOpacity:.42,defaultDepthWrite:!1});const r=this.isSoftwareGl?28:44,i=26,c=5.4,p=4.5,u=new $e(.72,.72,.48,12),o=new se({color:6514417,emissive:3616931,emissiveIntensity:.52,roughness:.28,transparent:!0,opacity:.96}),t=new Ae(u,o,r),h=[];for(let g=0;g<r;g++){const v=g/(r-1),S=v*Math.PI*2*p,C=(v-.5)*i,w=c*(.88+.14*Math.sin(v*Math.PI*3)),B=Math.cos(S)*w,O=Math.sin(S)*w;h.push(new H(B,C,O)),I.position.set(B,C,O),I.rotation.set(.35,-S,Math.PI*.5+.22),I.scale.setScalar(.92+.16*Math.sin(g*1.7)),I.updateMatrix(),t.setMatrixAt(g,I.matrix),x.setHex(g%3===0?8490232:g%2===0?3718648:3003583),t.setColorAt(g,x)}t.instanceMatrix.needsUpdate=!0,t.instanceColor&&(t.instanceColor.needsUpdate=!0),t.computeBoundingSphere(),e.add(t),this.chromatinBridgeMats.push({mat:o,baseOpacity:.96,defaultDepthWrite:!0});const l=new dt(h),m=new ro(l,this.isSoftwareGl?64:112,.2,8,!1),M=new se({color:3003583,emissive:889992,emissiveIntensity:.62,roughness:.24,transparent:!0,opacity:.92}),f=new N(m,M);e.add(f),this.chromatinBridgeMats.push({mat:M,baseOpacity:.92,defaultDepthWrite:!0})}populateDnaHelixLayer(e,s){const a=new ie;a.rotation.z=.28,e.add(a);const n=new Le(new Te({map:s,color:3003583,opacity:.44,blending:le,depthWrite:!1}));n.scale.setScalar(26),e.add(n);const r=this.isSoftwareGl?28:44,i=38,c=5.4,p=new se({color:3718648,emissive:223649,emissiveIntensity:.45,roughness:.24,transparent:!0}),u=new se({color:16020150,emissive:10295117,emissiveIntensity:.45,roughness:.24,transparent:!0}),t=[3462041,16498468,6333946,16007006].map(m=>new se({color:m,emissive:m,emissiveIntensity:.34,roughness:.32,transparent:!0})),h=new fe(.72,12,12),l=new $e(.22,.22,c*.92,8);for(let m=0;m<r;m++){const f=(m/(r-1)-.5)*i,g=m*(Math.PI*2/10.5),v=g+2.42,S=Math.cos(g)*c,C=Math.sin(g)*c,w=Math.cos(v)*c,B=Math.sin(v)*c,O=new N(h,p);O.position.set(S,f,C);const k=new N(h,u);k.position.set(w,f,B),a.add(O,k),J.set(w-S,0,B-C);const A=J.length();J.normalize();const P=new N(l,t[m%4]);P.position.set(S+J.x*A*.25,f,C+J.z*A*.25),P.quaternion.setFromUnitVectors(mt,J),P.scale.set(1,A*.48/(c*.92),1);const T=new N(l,t[(m+2)%4]);T.position.set(S+J.x*A*.75,f,C+J.z*A*.75),T.quaternion.copy(P.quaternion),T.scale.copy(P.scale),a.add(P,T)}return m=>{a.rotation.y+=m*.42}}populateAtomicOrbitalsLayer(e,s){this.atomicNuclearClusterGroup=new ie;const a=new N(new fe(1,16,16),new it({color:16478597}));this.atomicNuclearClusterGroup.add(a),e.add(this.atomicNuclearClusterGroup);const n=this.createSinglePointGlint(16007006,11,.45);e.add(n);const r=new re;e.add(r),this.registerMarkerAnchor({id:"marker_c12_nucleus",label:"Carbon-12 Nucleus",sublabel:"5.4 fm · 1/63,000 of Atom",node:r,layerBandId:"atomic_orbitals",minLog:-13.8,maxLog:-9,targetLogMeters:-14.27,colorCss:"#f43f5e",physicalRadiusWorldAtOneToOne:3e-4});const i=this.isSoftwareGl?1100:3800,c=new Float32Array(i*3),p=new Float32Array(i*3),u=new Float32Array(i),o=new Float32Array(i);for(let l=0;l<i;l++){const m=l%6;let M=0,f=0,g=0;if(m<2){const v=Math.pow(d(l*5+1),.65)*3.8,S=Math.acos(2*d(l*5+2)-1),C=d(l*5+3)*Math.PI*2;M=v*Math.sin(S)*Math.cos(C),f=v*Math.cos(S),g=v*Math.sin(S)*Math.sin(C),x.setRGB(.95,.88,.55)}else{const v=l%3,S=d(l*5+4)<.5?-1:1,C=4.2+Math.pow(d(l*5+1),.75)*14.2,w=(1.2+C*.28)*(d(l*5+2)+d(l*5+3)-1),B=(1.2+C*.28)*(d(l*7+1)+d(l*7+2)-1);v===0?(M=S*C,f=w,g=B,x.setRGB(.22,.74,.98)):v===1?(M=w,f=S*C,g=B,x.setRGB(.5,.55,.98)):(M=w,f=B,g=S*C,x.setRGB(.18,.84,.75))}c[l*3]=M,c[l*3+1]=f,c[l*3+2]=g,p[l*3]=x.r,p[l*3+1]=x.g,p[l*3+2]=x.b,u[l]=.85+d(l*3+3)*1.1,o[l]=.35+d(l*3+4)*.45}const t=new ae;t.setAttribute("position",new G(c,3)),t.setAttribute("color",new G(p,3)),t.setAttribute("aScale",new G(u,1)),t.setAttribute("aLuminosity",new G(o,1)),this.atomicCloudPoints=new ve(t,Be({baseSize:22,maxPixelSize:28,diffractionStrength:0,opacity:.9})),e.add(this.atomicCloudPoints);const h=new Le(new Te({map:s,color:3718648,opacity:.52,blending:le,depthWrite:!1}));return h.scale.setScalar(30),this.atomicOrbitalsWaveHalo=h,e.add(h),this.electronMarkers=[],(l,m,M)=>{const f=V.clamp(this.fineStructureRatio,.55,2.3),g=V.clamp(1/f,.45,2.2);if(e.rotation.y+=l*.14*f,this.atomicCloudPoints&&this.atomicCloudPoints.scale.setScalar(g),h.scale.setScalar(26*g),this.atomicNuclearClusterGroup){const v=19*Math.pow(15882343598621413e-21,M);this.atomicNuclearClusterGroup.scale.setScalar(Math.max(3e-4,v))}}}populateAtomicNucleusLayer(e,s){const a=new se({color:16007006,emissive:10424889,emissiveIntensity:.62,roughness:.18,metalness:.12}),n=new se({color:3718648,emissive:481669,emissiveIntensity:.62,roughness:.18,metalness:.12}),r=new fe(2.65,this.isSoftwareGl?18:28,20),i=(1+Math.sqrt(5))/2,c=[[0,1,i],[0,-1,i],[0,1,-i],[0,-1,-i],[1,i,0],[-1,i,0],[1,-i,0],[-1,-i,0],[i,0,1],[-i,0,1],[i,0,-1],[-i,0,-1]];this.nucleonMeshes=[];for(let o=0;o<c.length;o++){const t=new H(c[o][0],c[o][1],c[o][2]).multiplyScalar(2.52),h=new N(r,o%2===0?a:n);h.position.copy(t),e.add(h),this.nucleonMeshes.push({mesh:h,basePos:t,phase:o*.85})}const p=new Le(new Te({map:s,color:16478597,opacity:.45,blending:le,depthWrite:!1}));p.scale.setScalar(20),e.add(p);const u=new re;return e.add(u),this.registerMarkerAnchor({id:"marker_valence_quarks",label:"u-u-d Valence Quarks",sublabel:"10^-18 m · QCD Confinement",node:u,layerBandId:"atomic_nucleus",minLog:-17.5,maxLog:-13.8,targetLogMeters:-18,colorCss:"#c084fc",physicalRadiusWorldAtOneToOne:.004}),(o,t)=>{e.rotation.y+=o*.32;for(let h=0;h<this.nucleonMeshes.length;h++){const l=this.nucleonMeshes[h],m=1+Math.sin(t*9+l.phase)*.06;l.mesh.position.copy(l.basePos).multiplyScalar(m)}}}populateQuarksGluonsLayer(e,s){const a=this.createSinglePointGlint(12616956,16,.55);e.add(a);const n=new N(new fe(14,32,24),wa({sunDir:ge,rayleighColor:new de(.55,.36,.96),intensity:.95}));e.add(n);const r=[{angle:0,hex:16007006},{angle:Math.PI*2/3,hex:2278750},{angle:Math.PI*4/3,hex:3718648}],i=Ut(.85);this.quarkMeshes=[];for(let c=0;c<r.length;c++){const p=r[c],u=new H(Math.cos(p.angle)*7.8,Math.sin(p.angle)*7.8,0),o=new N(new fe(1.15,20,20),new it({color:16777215}));o.position.copy(u);const t=new Le(new Te({map:s,color:p.hex,opacity:.92,blending:le,depthWrite:!1}));t.scale.setScalar(8.2),o.add(t),e.add(o);const h=new N(new ze(1.6,1,1,10),i);e.add(h),this.quarkMeshes.push({mesh:o,basePos:u,tube:h,phase:c*2.1})}return(c,p)=>{e.rotation.z+=c*.25,e.rotation.y+=c*.2;for(let u=0;u<this.quarkMeshes.length;u++){const o=this.quarkMeshes[u];o.mesh.position.set(o.basePos.x+Math.sin(p*6+o.phase)*1.1,o.basePos.y+Math.cos(p*5.4+o.phase)*1.1,Math.sin(p*6.8+o.phase)*1.2);const t=o.mesh.position.length();o.tube.position.copy(o.mesh.position).multiplyScalar(.5),J.copy(o.mesh.position).normalize(),o.tube.quaternion.setFromUnitVectors(mt,J),o.tube.scale.set(1+Math.sin(p*12+o.phase)*.2,t,1)}}}populateSingleElectronLayer(e,s){const a=this.createSinglePointGlint(14742270,28,.92);e.add(a);const n=new Le(new Te({map:s,color:2282478,opacity:.52,blending:le,depthWrite:!1}));n.scale.setScalar(13),this.singleElectronHalo=n,e.add(n);const r=this.isSoftwareGl?600:2200,i=new Float32Array(r*3),c=new Float32Array(r*3),p=new Float32Array(r),u=new Float32Array(r);for(let h=0;h<r;h++){const l=h/r*Math.PI*2,m=d(h*5+1)*Math.PI*2,M=2.4*Math.pow(d(h*5+2),.6),f=7.2;i[h*3]=(f+M*Math.cos(m))*Math.cos(l),i[h*3+1]=M*Math.sin(m)*1.4,i[h*3+2]=(f+M*Math.cos(m))*Math.sin(l),x.setHSL(.52+.08*Math.sin(l*2),.92,.68),c[h*3]=x.r,c[h*3+1]=x.g,c[h*3+2]=x.b,p[h]=.75+d(h*5+3)*1.1,u[h]=.55}const o=new ae;o.setAttribute("position",new G(i,3)),o.setAttribute("color",new G(c,3)),o.setAttribute("aScale",new G(p,1)),o.setAttribute("aLuminosity",new G(u,1));const t=new ve(o,Be({baseSize:16,maxPixelSize:24,diffractionStrength:0,opacity:.92}));return t.rotation.x=.35,this.singleElectronTorus=t,e.add(t),(h,l)=>{const m=V.clamp(this.fineStructureRatio,.55,2.3),M=V.clamp(1/Math.sqrt(m),.72,1.35);t.scale.setScalar(M),t.rotation.y+=h*1.4*m,n.scale.setScalar((10.5+Math.sin(l*5*m)*.8)*M)}}populateSinglePhotonLayer(e,s){const a=this.isSoftwareGl?64:128;this.photonElectricPositions=new Float32Array(a*3),this.photonMagneticPositions=new Float32Array(a*3);const n=new ae;n.setAttribute("position",new G(this.photonElectricPositions,3));const r=new ae;r.setAttribute("position",new G(this.photonMagneticPositions,3)),this.photonElectricLine=new zt(n,new _t({color:16638023,transparent:!0,opacity:.95,blending:le})),this.photonMagneticLine=new zt(r,new _t({color:3718648,transparent:!0,opacity:.95,blending:le})),e.add(this.photonElectricLine,this.photonMagneticLine),this.photonVectorGroup=new ie;const i=28,c=new $e(.08,.08,1,6),p=new it({color:16707722,transparent:!0,opacity:.88,blending:le,depthWrite:!1}),u=new it({color:3718648,transparent:!0,opacity:.88,blending:le,depthWrite:!1});for(let h=0;h<i;h++){const l=h/(i-1)-.5,m=l*28,M=new N(c,p);M.position.set(m,0,0),M.userData.barNormX=l,M.userData.isElectric=!0;const f=new N(c,u);f.position.set(m,0,0),f.rotation.x=Math.PI/2,f.userData.barNormX=l,f.userData.isElectric=!1,this.photonVectorGroup.add(M,f)}e.add(this.photonVectorGroup);const o=this.createSinglePointGlint(16707722,24,.65);e.add(o);const t=new Le(new Te({map:s,color:16710083,transparent:!0,opacity:.92,blending:le,depthWrite:!1}));return t.scale.setScalar(12),this.singlePhotonCore=t,e.add(t),e.rotation.y=-.35,e.rotation.x=.22,this.updatePhotonWavePacket(0),(h,l)=>{this.updatePhotonWavePacket(l)}}updatePhotonWavePacket(e){if(!this.photonElectricPositions||!this.photonMagneticPositions||!this.photonElectricLine||!this.photonMagneticLine)return;const s=this.photonElectricPositions.length/3,a=V.clamp(this.fineStructureRatio,.55,2.3),n=26*V.clamp(.75+.25*a,.65,1.65),r=V.clamp(.82+.18*a,.7,1.35),i=-e*(8.5*(.8+.2*a));for(let c=0;c<s;c++){const p=c/(s-1)-.5,u=p*30,o=Math.exp(-p*p*14)*7.8*r,t=Math.sin(p*n+i)*o;this.photonElectricPositions[c*3]=u,this.photonElectricPositions[c*3+1]=t,this.photonElectricPositions[c*3+2]=0,this.photonMagneticPositions[c*3]=u,this.photonMagneticPositions[c*3+1]=0,this.photonMagneticPositions[c*3+2]=t}if(this.photonElectricLine.geometry.attributes.position.needsUpdate=!0,this.photonMagneticLine.geometry.attributes.position.needsUpdate=!0,this.photonVectorGroup){const c=this.photonVectorGroup.children;for(let p=0;p<c.length;p++){const u=c[p],o=u.userData.barNormX,t=Math.exp(-o*o*14)*7.8*r,h=Math.sin(o*n+i)*t,l=Math.max(.05,Math.abs(h));u.userData.isElectric?(u.position.y=h*.5,u.scale.set(1,l,1)):(u.position.z=h*.5,u.scale.set(1,l,1))}}}populatePlanckQuantumFoamLayer(e,s){const a=this.isSoftwareGl?20:36,n=new ze(36,36,a,a);n.rotateX(-Math.PI/2),this.planckFoamGridGeo=n;const r=n.attributes.position.count;this.planckFoamBaseZ=new Float32Array(r*2);const i=new Float32Array(r*3);for(let o=0;o<r;o++){const t=n.attributes.position.getX(o),h=n.attributes.position.getZ(o);this.planckFoamBaseZ[o*2]=t,this.planckFoamBaseZ[o*2+1]=h;const l=Math.hypot(t,h),m=1-ee(7,17.5,l);i[o*3]=.52*m,i[o*3+1]=.56*m,i[o*3+2]=1*m}n.setAttribute("color",new G(i,3));const c=new N(n,new it({vertexColors:!0,wireframe:!0,transparent:!0,opacity:.52,blending:le,depthWrite:!1}));c.position.y=-2.2,e.add(c);const p=this.createSinglePointGlint(15235577,20,.55);e.add(p);const u=new Le(new Te({map:s,color:14742270,transparent:!0,opacity:.88,blending:le,depthWrite:!1}));return u.scale.setScalar(9.5),e.add(u),(o,t)=>{if(!this.planckFoamGridGeo||!this.planckFoamBaseZ)return;const h=this.planckFoamGridGeo.attributes.position;for(let l=0;l<h.count;l++){const m=this.planckFoamBaseZ[l*2],M=this.planckFoamBaseZ[l*2+1],f=Math.sin(m*.55+t*4.2)*Math.cos(M*.55-t*3.7)*2.4+Math.sin((m+M)*.9+t*6.5)*.95;h.setY(l,f)}h.needsUpdate=!0}}buildWoodlandCapybaraGrove(){const e=new se({color:6044193,roughness:.9}),s=new se({color:1467700,roughness:.8}),a=[],n=18;for(let u=0;u<n;u++){const o=u/n*Math.PI*2+.19;if(Math.abs(Math.sin(o*2))>.84)continue;const t=27.5+u%3*1.9;a.push({x:Math.cos(o)*t,z:Math.sin(o)*t,s:.85+u%3*.22})}const r=new Ae(new $e(.28,.42,2.6,7),e,a.length);r.userData.ignoreCameraFade=!0;const i=new Ae(new Wt(1.65,2.4,8),s,a.length*3);i.userData.ignoreCameraFade=!0;for(let u=0;u<a.length;u++){const o=a[u];I.position.set(o.x,1.3*o.s,o.z),I.rotation.set(0,u*.7,0),I.scale.setScalar(o.s),I.updateMatrix(),r.setMatrixAt(u,I.matrix);for(let t=0;t<3;t++){const h=o.s*(1-t*.22);I.position.set(o.x,(2.3+t*1.35)*o.s,o.z),I.scale.set(h,o.s,h),I.updateMatrix(),i.setMatrixAt(u*3+t,I.matrix)}}r.instanceMatrix.needsUpdate=!0,i.instanceMatrix.needsUpdate=!0,r.computeBoundingSphere(),i.computeBoundingSphere(),this.forestGroveGroup.add(r,i);const c=[{x:4.8,z:4.6,scale:.92,hat:"flower",skin:"classic",radius:1.1,speed:.55},{x:6.1,z:5.5,scale:.58,hat:"yuzu",skin:"golden",radius:.85,speed:.82},{x:-4.6,z:5.8,scale:.88,hat:"yuzu",skin:"cocoa",radius:1,speed:.48},{x:10.2,z:-6.2,scale:.95,hat:"none",skin:"classic",radius:1.25,speed:.52},{x:-6.2,z:-5.4,scale:.64,hat:"flower",skin:"sakura",radius:.9,speed:.74}],p=2;for(let u=0;u<c.length;u++){const o=c[u],t=Qa.createCapybara(o.hat,o.scale,o.skin,[],p);t.traverse(h=>{h.userData.ignoreCameraFade=!0}),t.position.set(o.x,0,o.z),this.forestGroveGroup.add(t),this.woodlandCapys.push({capy:t,anchorX:o.x,anchorZ:o.z,orbitRadius:o.radius,speed:o.speed,phase:u*1.35})}}tickWoodlandCapys(e){if(!(!Number.isFinite(e)||e<=0)){this.woodlandElapsed+=e;for(let s=0;s<this.woodlandCapys.length;s++){const a=this.woodlandCapys[s],n=this.woodlandElapsed*a.speed+a.phase,r=a.anchorX+Math.cos(n)*a.orbitRadius,i=a.anchorZ+Math.sin(n)*a.orbitRadius,c=r-a.capy.position.x,p=i-a.capy.position.z;a.capy.position.x=r,a.capy.position.z=i,Math.abs(c)+Math.abs(p)>1e-4&&(a.capy.rotation.y=Math.atan2(c,p)),a.capy.position.y=Math.abs(Math.sin(n*3.2))*.04}}}updateForLogScale(e,s,a,n,r,i=1,c=!1,p="natural",u=!1,o=!1,t="capytorio"){var w,B,O,k,A,P,T,E,X,te,D,U,y,L,W,R,_,F,q,Z,Y,xe,Ue,je,ft,ea,ta,aa;this.ensureLayersBuilt(),this.elapsed+=s;const h=V.clamp(i,.28,1),l=p==="hubble"?.92:.18;this.rootGroup.visible=!0,this.rootGroup.matrixWorldAutoUpdate=!0,this.rootGroup.position.copy(n);const m=ee(3.8,5.8,e)*(1-ee(27.2,29,e)),M=.46*ee(-15.2,-18.2,e);m>.01||M>.01?(this.celestialBackdropGroup.visible=!0,this.celestialBackdropGroup.matrixWorldAutoUpdate=!0,this.celestialBackdropGroup.position.copy(n),this.celestialStarPoints&&this.celestialStarMat&&(this.celestialStarPoints.visible=m>.01,this.celestialStarMat.opacity=m),this.quantumFieldPoints&&this.quantumFieldMat&&(this.quantumFieldPoints.visible=M>.01,this.quantumFieldMat.opacity=M,this.quantumFieldPoints.rotation.y+=s*.035)):(this.celestialBackdropGroup.visible=!1,this.celestialBackdropGroup.matrixWorldAutoUpdate=!1);let f=0,g=this.layers.length-1;for(let be=0;be<this.layers.length-1;be++){const K=this.layers[be].spec.logMeters,Ne=this.layers[be+1].spec.logMeters;if(e<=K&&e>=Ne){f=be,g=be+1;break}}if(e>this.layers[0].spec.logMeters)r.setHex(this.layers[0].spec.skyHex);else if(e<this.layers[this.layers.length-1].spec.logMeters)r.setHex(this.layers[this.layers.length-1].spec.skyHex);else{const be=this.layers[f].spec,K=this.layers[g].spec,Ne=Math.max(.001,be.logMeters-K.logMeters),et=V.clamp((be.logMeters-e)/Ne,0,1),Xe=et*et*(3-2*et);x.setHex(be.skyHex),nt.setHex(K.skyHex),r.copy(x).lerp(nt,Xe)}let v=this.layers[0],S=1/0;for(let be=0;be<this.layers.length;be++){const K=this.layers[be],Ne=K.spec.logMeters,et=Math.abs(Ne-e);et<S&&(S=et,v=K);let Xe=Ne-e,oa=1;e<=-20&&a!=="auto"&&(a==="electron"&&K.spec.id==="single_electron"?Xe=V.clamp(Xe,-.35,.35):a==="photon"&&K.spec.id==="single_photon"?Xe=V.clamp(Xe,-.35,.35):(a==="electron"&&K.spec.id==="single_photon"||a==="photon"&&K.spec.id==="single_electron")&&(oa=.14));const ce=K.spec.id,sa=ce==="multiverse",ia=ce==="big_bang",na=ce==="universe",ra=ce==="observable",St=ce==="galaxy",la=ce==="stellar_systems",Ha=ce==="nebulas",ca=ce==="planetary_system",Ct=ce==="planet",Pt=ce==="atmosphere",At=ce==="land_masses",Gt=ce==="ecosystems",Lt=ce==="capybara_forest",vt=ce==="leaf_fur_micro",Tt=ce==="biological_cells",ua=ce==="dna_molecules",ha=ce==="atomic_orbitals",Rt=ce==="atomic_nucleus",Bt=ce==="quarks_gluons",Ot=ce==="single_electron",Dt=ce==="single_photon",Ua=ce==="planck_quantum_foam";if(o&&(Pt||At||Gt||Lt||vt)){K.group.visible&&(K.group.visible=!1),K.group.matrixWorldAutoUpdate=!1;continue}let Ie=Xe*h;if(vt&&e>-2)if(e<=.8){const Q=(.8-e)/2.8;Ie=V.lerp(-.18,0,Q)}else Ie=-.18-(e-.8)*h;let oe=1.65;sa?oe=2.6:ia?oe=2.2:na?oe=2.6:ra?oe=2.8:St?oe=3.55:la?oe=4.45:Ha?oe=2.05:ca?oe=1.65:Ct?oe=o?6.5:3.35:Pt?oe=o?1.45:.65:At?oe=1.15:Gt?oe=1.25:Lt||vt||Tt?oe=2:ua?oe=1.6:ha?oe=3.8:Rt?oe=1.65:Bt||Ot?oe=1.45:Dt&&(oe=1.25);let he=-2.45;if(ia?he=-3:na||ra?he=-2.6:la?he=-4.6:ca?he=-2.6:Ct?he=-3.45:Pt?he=o?-1.25:-.75:At?he=-.95:Gt?he=-1.05:Lt?he=-1:vt?he=-2.85:Tt?he=-1.65:ua?he=-1.75:ha?he=-2.8:Rt||Bt?he=-4.8:(Ot||Dt||Ua)&&(he=-5.8),Ie>oe||Ie<he){K.group.visible&&(K.group.visible=!1),K.group.matrixWorldAutoUpdate=!1;continue}let ne=1;const pa=$a(ce,e,h,o,u);if(pa>=0)ne=pa;else if(St)Ie<0?ne=ee(he,-.32,Ie):ne=1-ee(3.15,oe,Ie);else if(Ie<0)ne=ee(he,-.32,Ie);else{const $=Rt||Bt||Ot||Dt?.22:oe>2.2?oe*.48:.35;ne=1-ee($,oe,Ie)}if(ne*=oa,ne<=.008){K.group.visible=!1,K.group.matrixWorldAutoUpdate=!1;continue}K.populated||this.populateScaleLayer(K);const Ea=Math.pow(10,Ie);K.group.visible=!0,K.group.matrixWorldAutoUpdate=!0,K.group.scale.setScalar(Ea);const kt=((w=this.pendingProceduralBiome)==null?void 0:w.cloudDensity)!==void 0?this.pendingProceduralBiome.cloudDensity:1;for(let Q=0;Q<K.materials.length;Q++){const $=K.materials[Q];if(Ct){$.shaderTimeUniform&&($.shaderTimeUniform.value=this.elapsed),$.shaderHubbleUniform&&($.shaderHubbleUniform.value=l);continue}const We=this.atmosphereCloudMats.includes($.mat),Se=Math.min(1,$.baseOpacity*ne*(We?kt:1));$.shaderOpacityUniform?$.shaderOpacityUniform.value=Se:$.mat.opacity=Se,$.shaderTimeUniform&&($.shaderTimeUniform.value=this.elapsed),$.shaderHubbleUniform&&($.shaderHubbleUniform.value=l),$.mat.depthWrite=ne>.14?$.defaultDepthWrite:!1}if(Tt&&this.cellNucleusMesh&&this.cellNucleusMat){const Q=ne*Za(e);this.cellNucleusMesh.visible=Q>.01,this.cellNucleusMat.opacity=Q,this.cellNucleusMat.depthWrite=Q>.14}if(sa&&this.multiverseHomeBubbleMesh&&this.multiverseHomeBubbleMat){const Q=ne*ee(29.15,29.75,e);this.multiverseHomeBubbleMesh.visible=Q>.01,(B=this.multiverseHomeBubbleMat.uniforms)!=null&&B.uOpacity?this.multiverseHomeBubbleMat.uniforms.uOpacity.value=.94*Q:this.multiverseHomeBubbleMat.opacity=.94*Q}if(K.tickFn&&K.tickFn(s,this.elapsed,h,c),St&&this.spiralGalaxySpinGroup){const Q=Ja(e);this.lastGalaxyFocusBlend=Q.galaxyFocusBlend;const $=this.spiralGalaxySpinGroup.rotation.y,We=Math.cos($),Se=Math.sin($),Ce=Q.armOffsetX*We+Q.armOffsetZ*Se,pe=-Q.armOffsetX*Se+Q.armOffsetZ*We;this.spiralGalaxySpinGroup.position.set(Ce,Q.armOffsetY,pe);const me=ne*ee(17.95,19.45,e);if(this.spiralGalaxyDiscMesh&&this.spiralGalaxyDiscMat&&(this.spiralGalaxyDiscMesh.visible=me>.01,(O=this.spiralGalaxyDiscMat.uniforms)!=null&&O.uOpacity&&(this.spiralGalaxyDiscMat.uniforms.uOpacity.value=.95*me)),this.spiralGalaxyBulgeHalo){const Pe=this.spiralGalaxyBulgeHalo.material,Fe=me*ee(18.6,20.2,e);Pe.opacity=.36*Fe,this.spiralGalaxyBulgeHalo.visible=Fe>.01}const Ee=V.lerp(.34,1,ee(20.85,19.55,e)),lt=ee(17.7,18.85,e);for(let Pe=0;Pe<this.spiralGalaxyArmRibbons.length;Pe++){const Fe=this.spiralGalaxyArmRibbons[Pe],Ze=.62*ne*Ee*lt;Fe.visible=Ze>.008;const Ye=Fe.material;(k=Ye.uniforms)!=null&&k.uOpacity&&(Ye.uniforms.uOpacity.value=Ze)}}if(K.spec.id==="stellar_systems"&&this.solarEclipticGroup&&this.capyEarthPlanet){let Q=0;const $=this.solarPlanetsByCapytorioId.get(this.focusedCapytorioPlanetId)??this.capyEarthPlanet;if(e>=3.2&&e<=14.5){const Ce=((A=this.solarFocusContainer)==null?void 0:A.rotation.x)??.34;if(this.interplanetarySolarFocusActive){const pe=this.solarPlanetsByCapytorioId.get(this.interplanetaryFromPlanetId)??$,me=this.solarPlanetsByCapytorioId.get(this.interplanetaryToPlanetId)??$,Ee=Math.hypot(pe.bodyMesh.position.x,pe.bodyMesh.position.z),lt=Math.hypot(me.bodyMesh.position.x,me.bodyMesh.position.z),Pe=It(e,Ee,pe.pivot.rotation.y,Ce),Fe=Pe.eclipticOffsetX,Ze=Pe.eclipticOffsetY,Ye=Pe.eclipticOffsetZ,ct=Pe.sunDirX,ut=Pe.sunDirY,tt=Pe.sunDirZ,at=Pe.focusBlend,He=It(e,lt,me.pivot.rotation.y,Ce),Ge=V.clamp(this.interplanetarySolarFocusT,0,1);Q=at+(He.focusBlend-at)*Ge,this.solarEclipticGroup.position.set(Fe+(He.eclipticOffsetX-Fe)*Ge,Ze+(He.eclipticOffsetY-Ze)*Ge,Ye+(He.eclipticOffsetZ-Ye)*Ge),Q>.05&&ge.set(ct+(He.sunDirX-ct)*Ge,ut+(He.sunDirY-ut)*Ge,tt+(He.sunDirZ-tt)*Ge).normalize()}else{const pe=Math.hypot($.bodyMesh.position.x,$.bodyMesh.position.z),me=It(e,pe,$.pivot.rotation.y,Ce);Q=me.focusBlend,this.solarEclipticGroup.position.set(me.eclipticOffsetX,me.eclipticOffsetY,me.eclipticOffsetZ),me.focusBlend>.05&&ge.set(me.sunDirX,me.sunDirY,me.sunDirZ).normalize()}}else this.solarEclipticGroup.position.set(0,0,0);const We=Q<.25&&e>=11.2;for(let Ce=0;Ce<this.solarPlanets.length;Ce++)this.solarPlanets[Ce].glintPoint.visible=We;const Se=(1-ee(1.4,3.6,Ie))*(1-Q*.9);if(this.solarCoronaSprite){const Ce=V.clamp(.72+.14*V.clamp(this.fineStructureRatio,.55,2.2),.45,.98)*V.clamp(Se,0,1)*ne;this.solarCoronaSprite.visible=Ce>.015;const pe=this.solarCoronaSprite.material;pe.opacity=Ce}this.sunStarBeacon&&(this.sunStarBeacon.visible=Se>.02)}if(K.spec.id==="planet"&&this.planetGlobeContainer&&this.planetSurfaceAlignGroup){const Q=this.focusedCapytorioPlanetId==="nauvis"&&t==="forest",$=eo(e,Xt,Q?Ba:Ta,Q?Oa:Ra),We=$.surfaceFocusBlend;this.planetGlobeContainer.position.set($.planetOffsetX,$.planetOffsetY,$.planetOffsetZ),this.planetSurfaceAnchorGroup&&(this.planetSurfaceAnchorGroup.rotation.y=Q?Math.PI:0,this.planetSurfaceAnchorGroup.position.set($.surfaceTargetX*(1-We),$.surfaceTargetY*(1-We),$.surfaceTargetZ*(1-We))),this.planetSurfaceAlignGroup.quaternion.slerpQuaternions(bo,Q?wo:Mo,We);const Se=ee(6.8,3,e),Ce=ee(4.75,3.55,e),pe=o&&e<=5.45,me=this.hasNauvisPlanetMap&&!Q?1:0;(T=(P=this.capyEarthBodyMat)==null?void 0:P.uniforms)!=null&&T.uNauvisBlend&&(this.capyEarthBodyMat.uniforms.uNauvisBlend.value=this.capytorioPlanetBundles.has("nauvis")?1:0);for(let Me=0;Me<this.planetLodMats.length;Me++){const De=(X=(E=this.planetLodMats[Me])==null?void 0:E.uniforms)==null?void 0:X.uNauvisBlend;De&&(De.value=me)}const Ee=this.hasNauvisPlanetMap&&me>.5&&o,lt=Ee?4.48:this.isSoftwareGl?3.65:4.7,Pe=Ee?4.72:this.isSoftwareGl?4.3:5.2,Fe=ne*ee(lt,Pe,e);this.planetGlobeMesh&&this.planetGlobeMat&&(this.planetGlobeMesh.visible=Fe>.01,this.planetGlobeMesh.renderOrder=pe?-25:0,(te=this.planetGlobeMat.uniforms)!=null&&te.uOpacity&&(this.planetGlobeMat.uniforms.uOpacity.value=Fe),(D=this.planetGlobeMat.uniforms)!=null&&D.uDetailScale&&(this.planetGlobeMat.uniforms.uDetailScale.value=this.isSoftwareGl?0:Se),(U=this.planetGlobeMat.uniforms)!=null&&U.uNauvisBlend&&(this.planetGlobeMat.uniforms.uNauvisBlend.value=me),this.planetGlobeMat.depthWrite=pe?!1:Fe>.18&&e>1.85);const Ze=this.isSoftwareGl?4.1:4.75,Ye=this.isSoftwareGl?4.75:5.25,ct=Math.min(1,.86*kt*ne*ee(Ze,Ye,e));this.planetCloudMesh&&this.planetCloudSphereMat&&(this.planetCloudMesh.visible=ct>.01,this.planetCloudMesh.renderOrder=pe?-21:0,(y=this.planetCloudSphereMat.uniforms)!=null&&y.uOpacity&&(this.planetCloudSphereMat.uniforms.uOpacity.value=ct),(L=this.planetCloudSphereMat.uniforms)!=null&&L.uDetailScale&&(this.planetCloudSphereMat.uniforms.uDetailScale.value=this.isSoftwareGl?0:Se),(W=this.planetCloudSphereMat.uniforms)!=null&&W.uCloudClear&&(this.planetCloudSphereMat.uniforms.uCloudClear.value=Ce));const ut=ne*ee(4.65,5.45,e);if(this.planetRayleighMesh&&this.planetRayleighMat&&(this.planetRayleighMesh.visible=ut>.01,this.planetRayleighMesh.renderOrder=pe?-18:0,(R=this.planetRayleighMat.uniforms)!=null&&R.uOpacity&&(this.planetRayleighMat.uniforms.uOpacity.value=ut)),this.planetaryRingMesh){const Me=((_=this.pendingProceduralBiome)==null?void 0:_.ringSystemEnabled)??!1,De=ee(5.4,6.4,e);this.planetaryRingMesh.visible=Me&&De>.01;const ye=this.planetaryRingMesh.material;(F=ye==null?void 0:ye.uniforms)!=null&&F.uOpacity&&(ye.uniforms.uOpacity.value=ne*De)}if(this.planetOrbitalGlint){const Me=ne*ee(7.95,8.65,e);this.planetOrbitalGlint.visible=Me>.01;const De=this.planetOrbitalGlint.material;(q=De==null?void 0:De.uniforms)!=null&&q.uOpacity&&(De.uniforms.uOpacity.value=.95*Me)}const tt=this.isSoftwareGl||Ee?0:o?ne*ee(5.25,4.75,e)*ee(3.85,4.25,e):ne*ee(5.2,4.65,e)*ee(3.85,4.4,e),at=this.isSoftwareGl||!o||Ee?0:ne*ee(4.25,3.85,e)*ee(3.05,3.4,e),He=this.isSoftwareGl||!o||Ee?0:ne*ee(3.5,3.05,e)*ee(2.15,2.75,e),Ge=this.planetLodMats[0];this.planetLod1Mesh&&Ge&&(this.planetLod1Mesh.visible=tt>.01,this.planetLod1Mesh.renderOrder=pe?-24:0,(Z=Ge.uniforms)!=null&&Z.uOpacity&&(Ge.uniforms.uOpacity.value=tt),(Y=Ge.uniforms)!=null&&Y.uDetailScale&&(Ge.uniforms.uDetailScale.value=Se),Ge.depthWrite=pe?!1:tt>.18&&e>2.85);const ot=this.planetLodMats[1];this.planetLod2Mesh&&ot&&(this.planetLod2Mesh.visible=at>.01,this.planetLod2Mesh.renderOrder=pe?-23:0,(xe=ot.uniforms)!=null&&xe.uOpacity&&(ot.uniforms.uOpacity.value=at),(Ue=ot.uniforms)!=null&&Ue.uDetailScale&&(ot.uniforms.uDetailScale.value=Se),ot.depthWrite=pe?!1:at>.18&&e>2.85);const st=this.planetLodMats[2];this.planetLod3Mesh&&st&&(this.planetLod3Mesh.visible=He>.01,this.planetLod3Mesh.renderOrder=pe?-22:0,(je=st.uniforms)!=null&&je.uOpacity&&(st.uniforms.uOpacity.value=He),(ft=st.uniforms)!=null&&ft.uDetailScale&&(st.uniforms.uDetailScale.value=Se),st.depthWrite=pe?!1:He>.18&&e>2.85);const da=this.isSoftwareGl?0:Math.min(1,.78*kt*ne*ee(5.05,4.55,e)*ee(3.65,4.2,e));for(let Me=0;Me<this.planetCloudPatchMeshes.length;Me++){const De=this.planetCloudPatchMeshes[Me],ye=this.planetCloudPatchMats[Me];De.visible=da>.01,De.renderOrder=pe?-20+Me:3+Me,(ea=ye==null?void 0:ye.uniforms)!=null&&ea.uOpacity&&(ye.uniforms.uOpacity.value=da*(Me===0?1:.68)),(ta=ye==null?void 0:ye.uniforms)!=null&&ta.uDetailScale&&(ye.uniforms.uDetailScale.value=Se),(aa=ye==null?void 0:ye.uniforms)!=null&&aa.uCloudClear&&(ye.uniforms.uCloudClear.value=Ce)}}}const C=Ya(e,h);if(C>.008){if(this.ensureChromatinBridgeBuilt(),this.chromatinBridgeGroup){const be=(Ka-e)*h;this.chromatinBridgeGroup.visible=!0,this.chromatinBridgeGroup.matrixWorldAutoUpdate=!0,this.chromatinBridgeGroup.scale.setScalar(Math.pow(10,be)),this.chromatinBridgeGroup.rotation.y+=s*.24;for(let K=0;K<this.chromatinBridgeMats.length;K++){const Ne=this.chromatinBridgeMats[K];Ne.mat.opacity=Math.min(1,Ne.baseOpacity*C),Ne.mat.depthWrite=C>.14?Ne.defaultDepthWrite:!1}}}else this.chromatinBridgeGroup&&this.chromatinBridgeGroup.visible&&(this.chromatinBridgeGroup.visible=!1,this.chromatinBridgeGroup.matrixWorldAutoUpdate=!1);return v.spec}projectVisibleMarkers(e,s,a,n,r){if(this.activeProjectedMarkers.length=0,!r||!this.rootGroup.visible||s<=0||a<=0)return this.activeProjectedMarkers;this.rootGroup.updateMatrixWorld(!0),e.updateMatrixWorld();let i=0;for(let c=0;c<this.markerAnchors.length&&i<Sa;c++){const p=this.markerAnchors[c];if(n<p.minLog||n>p.maxLog)continue;let u=!0,o=p.node;for(;o;){if(!o.visible){u=!1;break}o=o.parent}if(!u||(p.node.getWorldPosition(Zt),Ve.copy(Zt).project(e),Ve.z<-1||Ve.z>1||Ve.x<-.96||Ve.x>.96||Ve.y<-.92||Ve.y>.86))continue;const t=(Ve.x*.5+.5)*s,h=(-Ve.y*.5+.5)*a;let l=!1;for(let g=0;g<i;g++){const v=this.projectedMarkerPool[g];if(Math.hypot(v.screenX-t,v.screenY-h)<34){l=!0;break}}if(l)continue;const m=Math.max(.1,e.position.distanceTo(Zt)),M=p.physicalRadiusWorldAtOneToOne/m*a,f=this.projectedMarkerPool[i];f.id=p.id,f.label=p.label,f.sublabel=p.sublabel,f.screenX=Math.round(t),f.screenY=Math.round(h),f.colorCss=p.colorCss,f.targetLogMeters=p.targetLogMeters,f.isSubPixel=M<4,this.activeProjectedMarkers.push(f),i++}return this.activeProjectedMarkers}hide(){this.rootGroup.visible=!1,this.rootGroup.matrixWorldAutoUpdate=!1,this.celestialBackdropGroup.visible=!1,this.celestialBackdropGroup.matrixWorldAutoUpdate=!1}setOrbitTimeScale(e){this.orbitTimeScaleId=e}getOrbitTimeScale(){return this.orbitTimeScaleId}getBandById(e){return yt.find(s=>s.id===e)||yt[0]}applyProceduralConfig(e){var s,a,n,r,i;if(this.pendingProceduralBiome={...this.pendingProceduralBiome,...e},typeof e.bigBangSpeed=="number"&&(this.bigBangSpeedScale=Math.max(.2,Math.min(4,e.bigBangSpeed))),typeof e.fineStructureInverse=="number"&&Number.isFinite(e.fineStructureInverse)&&(this.fineStructureInverse=Math.max(60,Math.min(220,e.fineStructureInverse)),this.fineStructureRatio=137.036/this.fineStructureInverse,(a=(s=this.solarSunMat)==null?void 0:s.uniforms)!=null&&a.uAlphaRatio&&(this.solarSunMat.uniforms.uAlphaRatio.value=this.fineStructureRatio)),this.capyEarthRingMesh&&typeof e.ringSystemEnabled=="boolean"&&(this.capyEarthRingMesh.visible=e.ringSystemEnabled),this.planetaryRingMesh&&typeof e.ringSystemEnabled=="boolean"&&(this.planetaryRingMesh.visible=e.ringSystemEnabled),this.atmosphereRayleighMat&&typeof e.atmosphereColorHex=="number"){const c=(n=this.atmosphereRayleighMat.uniforms)==null?void 0:n.uRayleighColor;c&&c.value instanceof de&&c.value.setHex(e.atmosphereColorHex)}for(const c of[this.capyEarthBodyMat,this.planetGlobeMat,...this.planetLodMats])c!=null&&c.uniforms&&(typeof e.oceanColorHex=="number"&&((r=c.uniforms.uOceanColor)==null?void 0:r.value)instanceof de&&c.uniforms.uOceanColor.value.setHex(e.oceanColorHex),typeof e.landColorHex=="number"&&((i=c.uniforms.uLandColor)==null?void 0:i.value)instanceof de&&c.uniforms.uLandColor.value.setHex(e.landColorHex));this.ecosystemMeadowMat&&typeof e.grassPrimaryHex=="number"&&this.ecosystemMeadowMat.color.setHex(e.grassPrimaryHex),this.ecosystemRiverMat&&typeof e.waterColorHex=="number"&&this.ecosystemRiverMat.color.setHex(e.waterColorHex)}uploadOrUpdateRgbaDataTexture(e,s,a,n,r){const i=Math.max(1,Math.round(a)),c=Math.max(1,Math.round(n)),p=i*c*4;if(s.byteLength<p)return e;if(!e||e.image.width!==i||e.image.height!==c){e&&e.dispose();const t=new Uint8Array(p);t.set(s.subarray(0,p));const h=new ka(t,i,c,Ia);return h.colorSpace=Fa,h.flipY=!1,h.wrapS=r,h.wrapT=Ht,h.minFilter=lo,h.magFilter=Qt,h.generateMipmaps=!0,h.needsUpdate=!0,h}return e.image.data.set(s.subarray(0,p)),e.needsUpdate=!0,e}applyPlanetUniformStyleToMaterial(e,s){e!=null&&e.uniforms&&(e.uniforms.uForestKeepStrength&&(e.uniforms.uForestKeepStrength.value=s.hasForestHemisphere?1:0),e.uniforms.uPolarIceStrength&&(e.uniforms.uPolarIceStrength.value=s.polarIceStrength),e.uniforms.uLavaEmissiveStrength&&(e.uniforms.uLavaEmissiveStrength.value=s.lavaEmissiveStrength))}applyFocusedPlanetAtmosphereAndGlobeStyle(e){var n,r,i,c,p;const s=va(e),a=this.capytorioPlanetBundles.get(e)??null;this.nauvisPlanetTex=(a==null?void 0:a.equirectTex)??null,this.nauvisRegionalTex=(a==null?void 0:a.regionalTex)??null,this.nauvisRegionalSpanTiles=(a==null?void 0:a.regionalSpanTiles)??0,this.nauvisContinentalTex=(a==null?void 0:a.continentalTex)??null,this.nauvisContinentalSpanTiles=(a==null?void 0:a.continentalSpanTiles)??0,this.nauvisPlanetAvgColorHex=(a==null?void 0:a.avgColorHex)??s.colorHex,this.hasNauvisPlanetMap=(a==null?void 0:a.equirectTex)!==null&&(a==null?void 0:a.equirectTex)!==void 0;for(const u of[this.planetGlobeMat,...this.planetLodMats])this.applyPlanetUniformStyleToMaterial(u,s),this.syncNauvisPyramidUniformsOnMaterial(u,this.hasNauvisPlanetMap?1:0);(r=(n=this.planetRayleighMat)==null?void 0:n.uniforms)!=null&&r.uRayleigh&&this.planetRayleighMat.uniforms.uRayleigh.value.setRGB(s.atmoRayleighRgb[0],s.atmoRayleighRgb[1],s.atmoRayleighRgb[2]),(c=(i=this.planetCloudSphereMat)==null?void 0:i.uniforms)!=null&&c.uCloudTint&&this.planetCloudSphereMat.uniforms.uCloudTint.value.setRGB(s.cloudSunRgb[0],s.cloudSunRgb[1],s.cloudSunRgb[2]);for(let u=0;u<this.planetCloudPatchMats.length;u++){const o=this.planetCloudPatchMats[u];(p=o==null?void 0:o.uniforms)!=null&&p.uCloudTint&&o.uniforms.uCloudTint.value.setRGB(s.cloudSunRgb[0],s.cloudSunRgb[1],s.cloudSunRgb[2])}if(this.planetOrbitalGlint){x.setHex(this.nauvisPlanetAvgColorHex??s.colorHex),nt.setRGB(s.atmoRayleighRgb[0],s.atmoRayleighRgb[1],s.atmoRayleighRgb[2]),x.lerp(nt,.32);const u=this.planetOrbitalGlint.geometry.getAttribute("color");u&&u.count>0&&(u.setXYZ(0,x.r,x.g,x.b),u.needsUpdate=!0)}}getFocusedCapytorioPlanet(){return this.focusedCapytorioPlanetId}setFocusedCapytorioPlanet(e){this.focusedCapytorioPlanetId=e,this.applyFocusedPlanetAtmosphereAndGlobeStyle(e)}setInterplanetarySolarFocus(e,s,a,n){this.interplanetaryFromPlanetId=e,this.interplanetaryToPlanetId=s,this.interplanetarySolarFocusT=V.clamp(a,0,1),this.interplanetarySolarFocusActive=n}syncNauvisPyramidUniformsOnMaterial(e,s){e!=null&&e.uniforms&&(this.nauvisPlanetTex&&e.uniforms.uNauvisMap&&(e.uniforms.uNauvisMap.value=this.nauvisPlanetTex),typeof s=="number"&&e.uniforms.uNauvisBlend&&(e.uniforms.uNauvisBlend.value=s),e.uniforms.uNauvisContinentalSpan&&(e.uniforms.uNauvisContinentalSpan.value=this.nauvisContinentalTex?this.nauvisContinentalSpanTiles:0),this.nauvisContinentalTex&&e.uniforms.uNauvisContinentalMap&&(e.uniforms.uNauvisContinentalMap.value=this.nauvisContinentalTex),e.uniforms.uNauvisRegionalSpan&&(e.uniforms.uNauvisRegionalSpan.value=this.nauvisRegionalTex?this.nauvisRegionalSpanTiles:0),this.nauvisRegionalTex&&e.uniforms.uNauvisRegionalMap&&(e.uniforms.uNauvisRegionalMap.value=this.nauvisRegionalTex),this.nauvisDetailTexRef&&e.uniforms.uNauvisDetailMap&&(e.uniforms.uNauvisDetailMap.value=this.nauvisDetailTexRef,e.uniforms.uNauvisDetailCenter&&e.uniforms.uNauvisDetailCenter.value.set(this.nauvisDetailCenterX,this.nauvisDetailCenterZ),e.uniforms.uNauvisDetailSpan&&(e.uniforms.uNauvisDetailSpan.value=this.nauvisDetailSpanTiles)),e.uniforms.uAnchorTileOffset&&e.uniforms.uAnchorTileOffset.value.set(this.nauvisAnchorTileOffsetX,this.nauvisAnchorTileOffsetZ))}setCapytorioPlanetSurfaceMap(e,s,a,n,r,i){const c=Math.max(1,Math.round(s)),p=Math.max(1,Math.round(a)),u=c*p*4;if(e.byteLength<u)return;const o=i??(r==null?void 0:r.planetId)??"nauvis";let t=this.capytorioPlanetBundles.get(o);t||(t={equirectTex:null,regionalTex:null,regionalSpanTiles:0,continentalTex:null,continentalSpanTiles:0,avgColorHex:n},this.capytorioPlanetBundles.set(o,t)),t.equirectTex=this.uploadOrUpdateRgbaDataTexture(t.equirectTex,e,c,p,co),t.avgColorHex=n,r!=null&&r.regionalRgba&&r.regionalSize&&r.regionalSpanTiles&&(t.regionalTex=this.uploadOrUpdateRgbaDataTexture(t.regionalTex,r.regionalRgba,r.regionalSize,r.regionalSize,Ht),t.regionalSpanTiles=r.regionalSpanTiles),r!=null&&r.continentalRgba&&r.continentalSize&&r.continentalSpanTiles&&(t.continentalTex=this.uploadOrUpdateRgbaDataTexture(t.continentalTex,r.continentalRgba,r.continentalSize,r.continentalSize,Ht),t.continentalSpanTiles=r.continentalSpanTiles);const h=this.solarPlanetMatsByCapytorioId.get(o)??(o==="nauvis"?this.capyEarthBodyMat:null);h!=null&&h.uniforms&&(h.uniforms.uNauvisMap&&t.equirectTex&&(h.uniforms.uNauvisMap.value=t.equirectTex),h.uniforms.uNauvisBlend&&(h.uniforms.uNauvisBlend.value=1));const l=va(o);x.setHex(n),nt.setRGB(l.atmoRayleighRgb[0],l.atmoRayleighRgb[1],l.atmoRayleighRgb[2]),x.lerp(nt,.35);const m=this.solarPlanetsByCapytorioId.get(o)??(o==="nauvis"?this.capyEarthPlanet:null),M=(m==null?void 0:m.glintPoint)??null;if(M){const f=M.geometry.getAttribute("color");f&&f.count>0&&(f.setXYZ(0,x.r,x.g,x.b),f.needsUpdate=!0)}o===this.focusedCapytorioPlanetId&&this.applyFocusedPlanetAtmosphereAndGlobeStyle(o)}setCapytorioDetailSurfaceTexture(e,s,a,n,r=0,i=0){this.nauvisDetailTexRef=e,this.nauvisDetailCenterX=s,this.nauvisDetailCenterZ=a,this.nauvisDetailSpanTiles=e?Math.max(0,n):0,this.nauvisAnchorTileOffsetX=r,this.nauvisAnchorTileOffsetZ=i,this.planetGlobeMat&&this.syncNauvisPyramidUniformsOnMaterial(this.planetGlobeMat);for(let c=0;c<this.planetLodMats.length;c++)this.syncNauvisPyramidUniformsOnMaterial(this.planetLodMats[c])}getNauvisPlanetSurfaceDebugState(){var e,s,a,n,r,i,c;return{focusedPlanetId:this.focusedCapytorioPlanetId,bakedPlanetCount:this.capytorioPlanetBundles.size,hasMap:this.hasNauvisPlanetMap,width:((s=(e=this.nauvisPlanetTex)==null?void 0:e.image)==null?void 0:s.width)??0,height:((n=(a=this.nauvisPlanetTex)==null?void 0:a.image)==null?void 0:n.height)??0,avgColorHex:this.nauvisPlanetAvgColorHex,globeBlend:((c=(i=(r=this.planetGlobeMat)==null?void 0:r.uniforms)==null?void 0:i.uNauvisBlend)==null?void 0:c.value)??0,hasRegionalPyramid:this.nauvisRegionalTex!==null&&this.nauvisRegionalSpanTiles>0,hasContinentalPyramid:this.nauvisContinentalTex!==null&&this.nauvisContinentalSpanTiles>0,detailSpanTiles:this.nauvisDetailSpanTiles}}syncSpacePlatformMarkers(e,s){if(!this.solarEclipticGroup)return;if(e.length===0){this.spacePlatformInstanced&&(this.spacePlatformInstanced.count=0,this.spacePlatformInstanced.visible=!1);return}if(!this.spacePlatformInstanced){const i=new uo(1,0);i.scale(1.6,.42,1);const c=new it({color:3718648});this.spacePlatformInstanced=new Ae(i,c,16),this.spacePlatformInstanced.name="CapytorioSpacePlatformMarkers",this.spacePlatformInstanced.frustumCulled=!1,this.spacePlatformInstanced.count=0,this.solarEclipticGroup.add(this.spacePlatformInstanced)}const a=Math.min(16,e.length),n=this.spacePlatformDummyScratch;let r=0;for(let i=0;i<a;i++){const c=e[i],p=this.solarPlanetsByCapytorioId.get(c.locationPlanetId)??this.capyEarthPlanet;if(!p)continue;const u=p.pivot.rotation.y,o=Math.cos(u),t=Math.sin(u),h=p.bodyMesh.position.x*o+p.bodyMesh.position.z*t,l=p.bodyMesh.position.y,m=-p.bodyMesh.position.x*t+p.bodyMesh.position.z*o;let M=h,f=l+.018,g=m,v=s*1.1+i*.9;if(c.inTransit&&c.destinationPlanetId){const C=this.solarPlanetsByCapytorioId.get(c.destinationPlanetId)??p,w=C.pivot.rotation.y,B=Math.cos(w),O=Math.sin(w),k=C.bodyMesh.position.x*B+C.bodyMesh.position.z*O,A=C.bodyMesh.position.y,P=-C.bodyMesh.position.x*O+C.bodyMesh.position.z*B,T=Math.max(0,Math.min(1,c.transitProgress01)),E=k-h,X=P-m,te=Math.hypot(E,X)||1,D=Math.sin(T*Math.PI)*.12*te,U=-X/te,y=E/te;M=h+E*T+U*D,f=l+(A-l)*T+.03,g=m+X*T+y*D,v=Math.atan2(E,X)}else{const C=Math.max(.055,p.bodyMesh.scale.x*2.15+i%4*.014),w=s*.85+(c.orbitPhaseRad??i*1.37);M=h+Math.cos(w)*C,g=m+Math.sin(w)*C,v=-w}const S=Math.max(.025,p.bodyMesh.scale.x*.45);n.position.set(M,f,g),n.rotation.set(0,v,0),n.scale.set(S,S,S),n.updateMatrix(),this.spacePlatformInstanced.setMatrixAt(r++,n.matrix)}this.spacePlatformInstanced.count=r,this.spacePlatformInstanced.visible=r>0,r>0&&(this.spacePlatformInstanced.instanceMatrix.needsUpdate=!0)}dispose(){var e,s,a;this.markerAnchors.length=0,this.activeProjectedMarkers.length=0,this.woodlandCapys.length=0,this.solarPlanets.length=0,this.solarPlanetsByCapytorioId.clear(),this.solarPlanetMatsByCapytorioId.clear(),this.spacePlatformInstanced=null,this.planetLodMats.length=0,this.planetCloudPatchMeshes.length=0,this.planetCloudPatchMats.length=0,this.celestialBackdropMats.length=0,this.chromatinBridgeMats.length=0,this.chromatinBridgeGroup=null,this.cellNucleusMesh=null,this.cellNucleusMat=null,this.layers.length=0,Ft(this.forestGroveGroup),Ft(this.celestialBackdropGroup),Ft(this.rootGroup);for(const n of this.capytorioPlanetBundles.values())(e=n.equirectTex)==null||e.dispose(),(s=n.regionalTex)==null||s.dispose(),(a=n.continentalTex)==null||a.dispose();this.capytorioPlanetBundles.clear(),this.nauvisPlanetTex=null,this.nauvisRegionalTex=null,this.nauvisContinentalTex=null,this.nauvisDetailTexRef=null,this.nauvisRegionalSpanTiles=0,this.nauvisContinentalSpanTiles=0,this.nauvisDetailSpanTiles=0,this.hasNauvisPlanetMap=!1,this.nauvisPlanetAvgColorHex=null,this.glowWarmTex&&(this.glowWarmTex.userData.sharedAsset=!1,this.glowWarmTex.dispose(),this.glowWarmTex=null),this.glowCoolTex&&(this.glowCoolTex.userData.sharedAsset=!1,this.glowCoolTex.dispose(),this.glowCoolTex=null),this.layersBuilt=!1,this.groveBuilt=!1}}export{Lo as S,Go as c};
