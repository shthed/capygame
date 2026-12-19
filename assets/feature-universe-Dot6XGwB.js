const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./ForestMicroDioramaBuilder-CrVRMhwz.js","./capy-shared-core-D8zaG78N.js","./rolldown-runtime-BLXQ4ufn.js","./vendor-three-Dt5Axj9O.js"])))=>i.map(i=>d[i]);
import{Di as e,Ei as t,Ji as n,Ka as r,Oi as i,Pa as a,Qi as o,Ra as s,_i as c,gi as l,qa as u,ya as d,za as f}from"./capy-shared-core-D8zaG78N.js";import{A as p,E as m,H as h,M as g,P as _,Q as v,U as y,W as b,j as x,k as S,v as C}from"./capy-world-renderer-DNWYzMCL.js";import{_ as w,a as T,c as E,d as D,f as O,g as k,h as A,l as ee,m as te,n as ne,o as re,p as ie,r as ae,s as oe,t as se,u as ce}from"./SpacePlatformBackdropMath-dumo_MEr.js";import{$ as le,At as ue,Bt as j,C as de,Ct as fe,D as pe,E as me,F as he,Ft as ge,G as _e,H as M,J as ve,L as N,S as ye,St as be,T as xe,Tt as P,W as Se,Z as F,_ as I,dt as Ce,et as L,gt as we,ht as Te,it as R,j as Ee,jt as z,kt as B,mt as De,ot as V,pt as H,q as Oe,st as ke,tt as Ae,v as U,vt as je,w as W,x as Me,xt as Ne,y as Pe,zt as Fe}from"./vendor-three-Dt5Axj9O.js";import{En as Ie}from"./vendor-react-D7rdovNU.js";var G=`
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
`;function Le(e,t){let n=F.clamp(e,2e3,4e4)/100,r,i,a;return n<=66?(r=255,i=99.4708025861*Math.log(n)-161.1195681661,a=n<=19?0:138.5177312231*Math.log(n-10)-305.0447927307):(r=329.698727446*(n-60)**-.1332047592,i=288.1221695283*(n-60)**-.0755148492,a=255),t.setRGB(F.clamp(r/255,0,1),F.clamp(i/255,0,1),F.clamp(a/255,0,1)),t}function Re(e={}){let{baseSize:t=16,minPixelSize:n=1.8,maxPixelSize:r=44,diffractionStrength:i=.55,opacity:a=1,additive:o=!0}=e;return new P({transparent:!0,depthWrite:!1,blending:o?2:1,uniforms:{uBaseSize:{value:t},uMinPx:{value:n},uMaxPx:{value:r},uDiffraction:{value:i},uOpacity:{value:a},uTime:{value:0}},vertexShader:`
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
    `})}function ze(e=.92){return new P({transparent:!0,depthWrite:!1,blending:2,uniforms:{uOpacity:{value:e}},vertexShader:`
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
    `})}function Be(e){let{seedOffset:t=0,hubblePaletteMix:n=.35,opacity:r=.88,isInnerCore:i=!1}=e;return new P({transparent:!0,depthWrite:!1,side:2,blending:1,uniforms:{uTime:{value:0},uSeed:{value:t},uHubbleMix:{value:n},uOpacity:{value:r},uInnerCore:{value:+!!i}},vertexShader:`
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
      ${G}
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
    `})}function Ve(e){let{seed:t=1,hubblePaletteMix:n=.45,opacity:r=.96}=e;return new P({transparent:!0,depthWrite:!1,side:2,blending:1,uniforms:{uTime:{value:0},uSeed:{value:t},uHubbleMix:{value:n},uOpacity:{value:r}},vertexShader:`
      varying vec2 vUv;
      varying vec3 vLocalPos;

      void main() {
        vUv = uv;
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${G}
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
    `})}function He(e){let{arms:t=2,opacity:n=.94,morphology:r=`spiral`}=e;return new P({transparent:!0,depthWrite:!1,side:2,blending:1,uniforms:{uArms:{value:t},uOpacity:{value:n},uTime:{value:0},uMorphology:{value:r===`barred_spiral`?1:r===`elliptical`?2:r===`irregular`?3:0}},vertexShader:`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${G}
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
    `})}function Ue(e=.55){return new P({transparent:!0,depthWrite:!1,side:2,blending:2,uniforms:{uOpacity:{value:e},uTime:{value:0}},vertexShader:`
      varying vec2 vUv;
      varying vec3 vPos;
      void main() {
        vUv = uv;
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${G}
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
    `})}function We(e=.82){return new P({transparent:!0,depthWrite:!1,side:1,uniforms:{uOpacity:{value:e},uTime:{value:0}},vertexShader:`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${G}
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
    `})}function Ge(){return new P({transparent:!0,depthWrite:!0,uniforms:{uTime:{value:0},uOpacity:{value:1},uAlphaRatio:{value:1}},vertexShader:`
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
      ${G}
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
    `})}var Ke=null;function qe(){if(!Ke){let e=new Uint8Array([128,128,128,255]),t=new pe(e,1,1,je);t.colorSpace=``,t.minFilter=Oe,t.magFilter=Oe,t.needsUpdate=!0,Ke=t}return Ke}function Je(e,t){let n=(t?.sanctuaryDir??new j(.6188,.3827,.6867)).clone().normalize(),r=(t?.forestDir??new j(-.6188,.3827,-.6867)).clone().normalize(),i=(t?.anchorEast??new j(Math.cos(42*Math.PI/180),0,-Math.sin(42*Math.PI/180))).clone().normalize(),a=(t?.anchorSouth??new j().crossVectors(i,n)).clone().normalize(),o=qe();return new P({transparent:!0,depthWrite:!0,uniforms:{uSunDir:{value:e.clone().normalize()},uTime:{value:0},uOpacity:{value:1},uUseSphereDirAttr:{value:+!!t?.useSphereDirAttr},uDetailScale:{value:0},uSanctuaryDir:{value:n},uForestDir:{value:r},uAnchorEast:{value:i},uAnchorSouth:{value:a},uPlanetTilesPerRad:{value:t?.planetTilesPerRad??1192663.3},uAnchorTileOffset:{value:new Fe(0,0)},uCapysWorldMap:{value:o},uCapysWorldBlend:{value:0},uCapysWorldContinentalMap:{value:o},uCapysWorldContinentalSpan:{value:0},uCapysWorldContinentalFade:{value:1},uCapysWorldRegionalMap:{value:o},uCapysWorldRegionalSpan:{value:0},uCapysWorldRegionalFade:{value:1},uCapysWorldDetailMap:{value:o},uCapysWorldDetailCenter:{value:new Fe(0,0)},uCapysWorldDetailSpan:{value:0},uCapysWorldDetailFade:{value:1},uForestKeepStrength:{value:1},uPolarIceStrength:{value:1},uLavaEmissiveStrength:{value:0},uFallbackOceanColor:{value:new W(401472)},uFallbackLandColor:{value:new W(2779698)},uSurfaceHandoffBlend:{value:0},uHazeStrength:{value:0},uHazeColor:{value:new W(8964594)},uSurfaceDaylightGain:{value:1.08}},toneMapped:!0,vertexShader:`
      ${t?.useSphereDirAttr?`attribute vec3 aSphereDir;`:``}
      uniform vec3 uSanctuaryDir;
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vWorldSanctuaryDir;

      void main() {
        vObjPos = ${t?.useSphereDirAttr?`normalize(aSphereDir)`:`normalize(position)`};
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vWorldSanctuaryDir = normalize(mat3(modelMatrix) * uSanctuaryDir);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,fragmentShader:`
      ${G}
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
      uniform sampler2D uCapysWorldMap;
      uniform float uCapysWorldBlend;
      uniform sampler2D uCapysWorldContinentalMap;
      uniform float uCapysWorldContinentalSpan;
      uniform float uCapysWorldContinentalFade;
      uniform sampler2D uCapysWorldRegionalMap;
      uniform float uCapysWorldRegionalSpan;
      uniform float uCapysWorldRegionalFade;
      uniform sampler2D uCapysWorldDetailMap;
      uniform vec2 uCapysWorldDetailCenter;
      uniform float uCapysWorldDetailSpan;
      uniform float uCapysWorldDetailFade;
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
        if (detailWeight > 0.01 && uCapysWorldBlend < 0.99) {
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

        // Seed-faithful 4-tier Capys World orbital terrain pyramid (1024x512 Equirectangular Globe ->
        // Macro-coherent Continental 5,243 km -> 4-tap Regional 1,311 km -> Live Ring 9 Detail)
        // with altitude-gated fade-outs and fBm-warped organic masks (zero concentric bullseye rings!).
        float nauvisWeight = 0.0;
        vec3 nauvisAlbedo = vec3(0.0);
        float nauvisLand = isLand;
        if (uCapysWorldBlend > 0.001) {
          float lon = atan(p.x, p.z);
          float latRad = asin(clamp(p.y, -1.0, 1.0));
          vec2 nauvisUv = vec2(
            fract(lon / 6.28318530718 + 0.5),
            clamp(latRad / 3.14159265359 + 0.5, 0.001, 0.999)
          );
          vec4 baseTex = texture2D(uCapysWorldMap, nauvisUv);
          vec3 pyramidCol = pow(max(baseTex.rgb, vec3(0.0)), vec3(2.2));
          float pyramidLand = baseTex.a;

          // Exact azimuthal equidistant coordinates around uSanctuaryDir aligned to (+X East, +Z South)
          float dotS = clamp(dot(p, sDir), -1.0, 1.0);
          float theta = acos(dotS);
          float tx = dot(p, uAnchorEast);
          float tz = dot(p, uAnchorSouth);
          float sinTheta = length(vec2(tx, tz));
          vec2 arcRad = sinTheta > 1e-6 ? (vec2(tx, tz) / sinTheta) * theta : vec2(0.0);
          vec2 planetTilePos = arcRad * uPlanetTilesPerRad;
          vec2 localTilePos = planetTilePos + uAnchorTileOffset;

          // Smooth 3D sphere-space organic radial perturbation breaks up any geometric circle contour
          float organicEdge = (detail - 0.5) * 0.24 + (cont - 0.5) * 0.16;

          // Tier 3: Continental 5,243 km tangent map (planet-anchored & macro-coherent with uCapysWorldMap)
          float cFade = clamp(uCapysWorldContinentalFade, 0.0, 1.0);
          if (uCapysWorldContinentalSpan > 1.0 && cFade > 0.001 && theta < 1.05) {
            vec2 cUv = planetTilePos / uCapysWorldContinentalSpan + vec2(0.5);
            float cRad = length((cUv - vec2(0.5)) * 2.0);
            float cMask = (1.0 - smoothstep(0.42, 0.96, cRad + organicEdge * 0.65)) * cFade;
            if (cMask > 0.001) {
              vec4 cTex = texture2D(uCapysWorldContinentalMap, clamp(cUv, vec2(0.002), vec2(0.998)));
              vec3 cLin = pow(max(cTex.rgb, vec3(0.0)), vec3(2.2));
              pyramidCol = mix(pyramidCol, cLin, cMask);
              pyramidLand = mix(pyramidLand, cTex.a, cMask);
            }
          }

          // Tier 2: Regional 1,311 km tangent map (4-tap area-averaged 1:1 terrain, fades out smoothly by 1,850 km)
          float rFade = clamp(uCapysWorldRegionalFade, 0.0, 1.0);
          if (uCapysWorldRegionalSpan > 1.0 && rFade > 0.001 && theta < 0.32) {
            vec2 rUv = localTilePos / uCapysWorldRegionalSpan + vec2(0.5);
            float rRad = length((rUv - vec2(0.5)) * 2.0);
            float rMask = (1.0 - smoothstep(0.36, 0.95, rRad + organicEdge * 0.75)) * rFade;
            if (rMask > 0.001) {
              vec4 rTex = texture2D(uCapysWorldRegionalMap, clamp(rUv, vec2(0.002), vec2(0.998)));
              vec3 rLin = pow(max(rTex.rgb, vec3(0.0)), vec3(2.2));
              pyramidCol = mix(pyramidCol, rLin, rMask);
              pyramidLand = mix(pyramidLand, rTex.a, rMask);
            }
          }

          // Tier 1: Live Clipmap Ring 9 Detail (exact 1:1 pixels + live factory footprint; fades cleanly before 760 km)
          float dFade = clamp(uCapysWorldDetailFade, 0.0, 1.0);
          if (uCapysWorldDetailSpan > 1.0 && dFade > 0.001 && theta < 0.22) {
            vec2 dUv = (localTilePos - uCapysWorldDetailCenter) / uCapysWorldDetailSpan + vec2(0.5);
            float dRad = length((dUv - vec2(0.5)) * 2.0);
            float dMask = (1.0 - smoothstep(0.40, 0.94, dRad + organicEdge * 0.60)) * dFade;
            if (dMask > 0.001) {
              vec4 dTex = texture2D(uCapysWorldDetailMap, clamp(dUv, vec2(0.002), vec2(0.998)));
              // Ring 9 DataTexture uses SRGBColorSpace (GPU already decodes linear); alpha=0 means unbaked border
              float validDetail = dMask * clamp(dTex.a, 0.0, 1.0);
              if (validDetail > 0.001) {
                float blueExcess = dTex.b - max(dTex.g * 1.06, dTex.r * 1.45);
                float dIsWater = smoothstep(-0.02, 0.08, blueExcess);
                pyramidCol = mix(pyramidCol, dTex.rgb, validDetail);
                pyramidLand = mix(pyramidLand, 1.0 - dIsWater, validDetail);
              }
            }
          }

          // Subtle organic 3D highland micro-grain on land from mid/high orbit (zero square texel artifacts!)
          float handoff = clamp(uSurfaceHandoffBlend, 0.0, 1.0);
          float orbitGrain = 1.0 + (0.065 * (detail - 0.5) + 0.04 * (ridges - 0.45)) * smoothstep(0.20, 0.80, pyramidLand) * (1.0 - handoff);
          nauvisAlbedo = pyramidCol * orbitGrain;
          nauvisLand = pyramidLand;

          // Preserve Forest World Sanctuary continent on Capys World's far hemisphere (22.5N, 138W) only
          float dForest = length(p - normalize(uForestDir));
          float forestKeep = (1.0 - smoothstep(0.18, 0.42, dForest)) * clamp(uForestKeepStrength, 0.0, 1.0);
          nauvisWeight = clamp(uCapysWorldBlend, 0.0, 1.0) * (1.0 - forestKeep);
          isLand = mix(isLand, nauvisLand, nauvisWeight);
        }

        // Smooth continuous 3D sphere-space terrain relief shading: NEVER differentiate 2D texture
        // nauvisLand inside dFdx/dFdy (product-rule coastline derivatives carve 1-texel stair steps
        // along the grazing sunset terminator!). Mask bumpStrength onto dry land AFTER dFdx/dFdy.
        float nauvisSmoothRelief = cont * 0.28 + mountain * 0.22 + detail * 0.12;
        float reliefVal = mix(cont + mountain * 0.28, nauvisSmoothRelief, nauvisWeight);
        vec3 dPosX = dFdx(vWorldPos);
        vec3 dPosY = dFdy(vWorldPos);
        vec3 gradSurf = vec3(dFdx(reliefVal), dFdy(reliefVal), 0.0);
        float handoffBlend = clamp(uSurfaceHandoffBlend, 0.0, 1.0);
        float landBumpMask = smoothstep(0.18, 0.82, isLand);
        float bumpStrength = mix(10.0, 15.0, detailWeight) * landBumpMask * (1.0 - nauvisWeight * (0.72 + 0.26 * handoffBlend));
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

        // Non-Capys World Space Age planets (Lava World, Zappy World, Swamp World, Penguin World) use their own planet-palette fallback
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

        // Volcanic molten lava emissive radiance (Lava World glowing calderas visible even on night side)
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
    `})}function Ye(e,t){let n=(t?.sanctuaryDir??new j(.6188,.3827,.6867)).clone().normalize();return new P({transparent:!0,depthWrite:!1,side:t?.doubleSide?2:0,uniforms:{uSunDir:{value:e.clone().normalize()},uTime:{value:0},uOpacity:{value:.88},uUseSphereDirAttr:{value:+!!t?.useSphereDirAttr},uDetailScale:{value:0},uCloudClear:{value:0},uSanctuaryDir:{value:n},uCloudTint:{value:new W(1,.99,.97)}},vertexShader:`
      ${t?.useSphereDirAttr?`attribute vec3 aSphereDir;`:``}
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;

      void main() {
        vObjPos = ${t?.useSphereDirAttr?`normalize(aSphereDir)`:`normalize(position)`};
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${G}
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
    `})}function Xe(e){let{sunDir:t,rayleighColor:n=new W(.18,.54,1),intensity:r=1.35}=e;return new P({transparent:!0,depthWrite:!1,side:1,blending:2,uniforms:{uSunDir:{value:t.clone().normalize()},uRayleigh:{value:n},uIntensity:{value:r},uOpacity:{value:1}},vertexShader:`
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,fragmentShader:`
      ${G}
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
    `})}function Ze(e){let{sunDir:t,baseColorHex:n=9141876,highlandColorHex:r=0xcbd5e1}=e;return new P({transparent:!0,depthWrite:!0,uniforms:{uSunDir:{value:t.clone().normalize()},uBaseCol:{value:new W(n)},uHighCol:{value:new W(r)},uOpacity:{value:1}},vertexShader:`
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;

      void main() {
        vObjPos = normalize(position);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${G}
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
    `})}function Qe(e){return new P({transparent:!0,depthWrite:!0,uniforms:{uSunDir:{value:e.clone().normalize()},uTime:{value:0},uOpacity:{value:1}},vertexShader:`
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;

      void main() {
        vObjPos = normalize(position);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${G}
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
    `})}function $e(e){let{innerRadius:t,outerRadius:n,planetRadius:r,sunDir:i}=e;return new P({transparent:!0,depthWrite:!1,side:2,uniforms:{uInner:{value:t},uOuter:{value:n},uPlanetR:{value:r},uSunDir:{value:i.clone().normalize()},uOpacity:{value:.92}},vertexShader:`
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
      ${G}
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
    `})}function et(e){let{isHomeUniverse:t=!1,opacity:n=.88}=e;return new P({transparent:!0,depthWrite:!1,side:2,blending:1,uniforms:{uIsHomeUniverse:{value:+!!t},uOpacity:{value:n},uTime:{value:0}},vertexShader:`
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
      ${G}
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
    `})}function tt(e){let{opacity:t=.82}=e||{};return new P({transparent:!0,depthWrite:!1,side:2,blending:1,uniforms:{uOpacity:{value:t},uTime:{value:0}},vertexShader:`
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      ${G}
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
    `})}var nt=o.map(e=>e.logMeters),rt=te(),it=k(),at=A(),ot=12,st=16,ct=7.1,lt=9,ut=9.65,dt=.04365,ft=5,pt=.032;function mt(e,t=1){return 9*10**((ct-e)*t)}var K=new V,q=new W,ht=new W,J=new j,gt=new j,Y=new j,_t=new j,X=new j,vt=new j(0,1,0),Z=new j(.82,.28,.5).normalize(),yt=Math.PI/180*_,bt=Math.PI/180*42,xt=new j(Math.cos(yt)*Math.sin(bt),Math.sin(yt),Math.cos(yt)*Math.cos(bt)).normalize(),St=Math.PI/180*S,Ct=Math.PI/180*p,wt=new j(Math.cos(St)*Math.sin(Ct),Math.sin(St),Math.cos(St)*Math.cos(Ct)).normalize(),Tt=new j(Math.cos(bt),0,-Math.sin(bt)).normalize(),Et=new j().crossVectors(Tt,xt).normalize(),Dt=new j(Math.cos(Ct),0,-Math.sin(Ct)).normalize(),Ot=new j().crossVectors(Dt,wt).normalize();function kt(e,t,n){let r=new le().set(e.x,e.y,e.z,0,t.x,t.y,t.z,0,n.x,n.y,n.z,0,0,0,0,1);return new we().setFromRotationMatrix(r)}var At=new we,jt=kt(Tt,xt,Et);kt(Dt,wt,Ot);var Mt={focusBlend:0,navActiveWeight:0};function Q(e){let t=Math.sin(e*12.9898+78.233)*43758.5453;return t-Math.floor(t)}function $(e,t,n){let r=F.clamp((n-e)/(t-e),0,1);return r*r*(3-2*r)}function Nt(e){return e>=28?0:e<=23.4?13.8:+(13.8*F.clamp((28-e)/(28-23.4),0,1)**1.35).toFixed(2)}var Pt=class{rootGroup=new N;forestGroveGroup=new N;celestialBackdropGroup=new N;isSoftwareGl;layers=[];woodlandCapys=[];markerAnchors=[];projectedMarkerPool=[];activeProjectedMarkers=[];projectedSolarPlanetPool=[];activeSolarPlanets=[];projectedSolarOrbitPool=[];activeSolarOrbitLabels=[];solarMapProjectionResult={planets:this.activeSolarPlanets,orbits:this.activeSolarOrbitLabels};solarPlanetHitMeshes=[];solarMapBlend01=0;celestialBackdropMats=[];glowWarmTex=null;glowCoolTex=null;nextWarmLayerIdx=0;elapsed=0;lastGammaApplied=-1;photonElectricPositions=null;photonMagneticPositions=null;photonElectricLine=null;photonMagneticLine=null;photonVectorGroup=null;solarPlanets=[];solarPlanetsByOrbitalId=new Map;solarPlanetsByCapytorioId=new Map;solarPlanetMatsByCapytorioId=new Map;focusedOrbitalPlanetId=`earth`;interplanetaryFromPlanetId=`earth`;interplanetaryToPlanetId=`earth`;interplanetarySolarFocusT=1;interplanetarySolarFocusActive=!1;solarFocusContainer=null;solarEclipticGroup=null;capyEarthPlanet=null;solarSunMesh=null;solarCoronaSprite=null;sunStarBeacon=null;solarBeltPoints=null;solarBeltBaseAu=null;solarOortPoints=null;orbitTimeScaleId=`1_orbit_min`;spacePlatformInstanced=null;spacePlatformDummyScratch=new V;multiverseHomeBubbleMesh=null;multiverseHomeBubbleMat=null;atomicOrbitalsWaveHalo=null;singleElectronHalo=null;singlePhotonCore=null;spiralGalaxyTiltGroup=null;spiralGalaxySpinGroup=null;spiralGalaxyDiscMesh=null;spiralGalaxyBulgeHalo=null;spiralGalaxyArmRibbons=[];lastGalaxyFocusBlend=0;planetarySystemGroup=null;planetaryMoonMesh=null;planetaryMoonPivot=null;planetaryMinimoonPivot=null;planetaryRingMesh=null;planetSurfaceAlignGroup=null;planetGlobeContainer=null;planetSurfaceAnchorGroup=null;planetGlobeMesh=null;planetGlobeMat=null;planetCloudMesh=null;planetCloudSphereMat=null;planetRayleighMesh=null;planetRayleighMat=null;planetOrbitalGlint=null;planetCapytorioPoint=null;planetCapytorioBeacon=null;planetForestPoint=null;planetForestBeacon=null;planetLod1Mesh=null;planetLod2Mesh=null;planetLod3Mesh=null;planetLodMats=[];planetCloudPatchMeshes=[];planetCloudPatchMats=[];lastPlanetSurfaceFocusBlend=0;backdropScaleApplied=1;spacePlatformModeActive=!1;spacePlatformWeightsScratch=ee();spacePlatformSolarPoseScratch=E();spacePlatformLimbPlaceScratch=re();spacePlatformSolarPlaceScratch=oe();spacePlatformOriginScratch={x:0,z:0};spacePlatformDestScratch={x:0,z:0};spacePlatformArcPtScratch={x:0,z:0};spacePlatformSunDirScratch=new j(.45,.72,.52).normalize();spacePlatformTransitArcLine=null;spacePlatformEdgeMarker=null;spacePlatformBoopedMarker=null;boopedPlanetGroup=null;boopedPlanetShardsGroup=null;boopedPlanetMat=null;capytorioPlanetBundles=new Map;capysWorldPlanetTex=null;nauvisRegionalTex=null;nauvisRegionalSpanTiles=0;nauvisContinentalTex=null;nauvisContinentalSpanTiles=0;nauvisDetailTexRef=null;nauvisDetailCenterX=0;nauvisDetailCenterZ=0;nauvisDetailSpanTiles=0;nauvisAnchorTileOffsetX=0;nauvisAnchorTileOffsetZ=0;capysWorldPlanetAvgColorHex=null;hasCapysWorldPlanetMap=!1;disposed=!1;atomicNuclearClusterGroup=null;nucleonMeshes=[];quarkMeshes=[];electronMarkers=[];planckFoamGridGeo=null;planckFoamBaseZ=null;layersBuilt=!1;groveBuilt=!1;bigBangSpeedScale=1;fineStructureInverse=137.036;fineStructureRatio=1;atomicCloudPoints=null;singleElectronTorus=null;solarSunMat=null;capyEarthRingMesh=null;capyEarthBodyMat=null;atmosphereRayleighMat=null;atmosphereCloudMats=[];ecosystemMeadowMat=null;ecosystemRiverMat=null;cellNucleusMesh=null;cellNucleusMat=null;chromatinBridgeGroup=null;chromatinBridgeMats=[];galaxyMorphology=`spiral`;spiralGalaxyDiscMat=null;forestDiorama=null;activeForestSpecimenId=u();celestialStarPoints=null;celestialStarMat=null;quantumFieldPoints=null;quantumFieldMat=null;pendingProceduralBiome=null;getActiveForestSpecimenSpec(){return r(this.activeForestSpecimenId)}rerollForestSpecimen(e){return this.activeForestSpecimenId=e??u(Math.random,this.activeForestSpecimenId),this.forestDiorama&&this.forestDiorama.setActiveSpecimen(this.activeForestSpecimenId),this.getActiveForestSpecimenSpec()}setGalaxyMorphology(e){if(this.galaxyMorphology=e,this.spiralGalaxyDiscMat&&this.spiralGalaxyDiscMat.uniforms?.uMorphology){let t=e===`barred_spiral`?1:e===`elliptical`?2:e===`irregular`?3:0;this.spiralGalaxyDiscMat.uniforms.uMorphology.value=t}}getGalaxyMorphology(){return this.galaxyMorphology}getSpiralArmNavigationState(e){let t=this.lastGalaxyFocusBlend,n=Math.cos(g)*x,r=-Math.sin(g)*x,i=this.spiralGalaxySpinGroup?this.spiralGalaxySpinGroup.rotation.y:0,a=Math.cos(i),o=Math.sin(i);return e.set(n*a+r*o,0,-n*o+r*a),this.spiralGalaxyTiltGroup&&e.applyQuaternion(this.spiralGalaxyTiltGroup.quaternion),e.lengthSq()>1e-6?e.normalize():e.set(.35,.25,-.9).normalize(),Mt.focusBlend=t,Mt.navActiveWeight=Math.sin(Math.PI*F.clamp(t,0,1)),Mt}constructor(e=!1){this.isSoftwareGl=e,this.rootGroup.name=`SeamlessUniverseSimulatorRoot`,this.rootGroup.visible=!1,this.rootGroup.matrixWorldAutoUpdate=!1,this.rootGroup.userData.ignoreCameraFade=!0,v(this.rootGroup),this.celestialBackdropGroup.name=`DeepSkyCelestialBackdrop`,this.celestialBackdropGroup.visible=!1,this.celestialBackdropGroup.matrixWorldAutoUpdate=!1,this.celestialBackdropGroup.userData.ignoreCameraFade=!0,v(this.celestialBackdropGroup),this.forestGroveGroup.name=`WoodlandCapybaraForestGrove`,this.forestGroveGroup.visible=!1,this.forestGroveGroup.matrixWorldAutoUpdate=!1,this.forestGroveGroup.userData.ignoreCameraFade=!0,v(this.forestGroveGroup);for(let e=0;e<ot;e++)this.projectedMarkerPool.push({id:``,label:``,sublabel:``,screenX:0,screenY:0,colorCss:`#38bdf8`,targetLogMeters:0,isSubPixel:!1});for(let e=0;e<st;e++)this.projectedSolarPlanetPool.push({id:``,label:``,sublabel:``,screenX:0,screenY:0,colorCss:`#38bdf8`,targetLogMeters:0,isSubPixel:!1}),this.projectedSolarOrbitPool.push({id:``,label:``,auLabel:``,screenX:0,screenY:0,colorCss:`#94a3b8`,isCapytorioPlanet:!1})}getSharedSunDir(){return Z}ensureWoodlandGroveBuilt(){this.groveBuilt||(this.groveBuilt=!0,this.buildWoodlandCapybaraGrove())}ensureLayersBuilt(){this.layersBuilt||(this.layersBuilt=!0,this.buildCelestialStarBackdrop(),this.buildAllScaleLayers())}warmNextPendingLayer(){for(this.layersBuilt||this.ensureLayersBuilt();this.nextWarmLayerIdx<this.layers.length;){let e=this.layers[this.nextWarmLayerIdx++];if(!e.populated)return this.populateScaleLayer(e),this.nextWarmLayerIdx<this.layers.length}return!1}createSoftRadialTexture(e,t,n=`rgba(0,0,0,0)`){let r=this.isSoftwareGl?64:128,i=document.createElement(`canvas`);i.width=r,i.height=r;let a=i.getContext(`2d`);if(a){let i=r*.5,o=a.createRadialGradient(i,i,0,i,i,i);o.addColorStop(0,e),o.addColorStop(.28,t),o.addColorStop(1,n),a.fillStyle=o,a.fillRect(0,0,r,r)}let o=new Pe(i);return o.colorSpace=fe,o}createSinglePointGlint(e,t=9,n=.35){let r=new U,i=new Float32Array([0,0,0]);q.setHex(e);let a=new Float32Array([q.r,q.g,q.b]),o=new Float32Array([1]),s=new Float32Array([.92]);r.setAttribute(`position`,new I(i,3)),r.setAttribute(`color`,new I(a,3)),r.setAttribute(`aScale`,new I(o,1)),r.setAttribute(`aLuminosity`,new I(s,1));let c=Re({baseSize:t,minPixelSize:2.6,maxPixelSize:22,diffractionStrength:n,opacity:.95}),l=new H(r,c);return l.frustumCulled=!1,l}createOrbitHairline(e,t,n,r=96){let i=r+1,a=new Float32Array(i*3),o=new Float32Array(i*3),s=Math.sqrt(Math.max(.1,1-t*t));for(let n=0;n<=r;n++){let i=n/r*Math.PI*2,c=Math.cos(i)-t,l=Math.sin(i)*s;a[n*3]=c,a[n*3+1]=0,a[n*3+2]=l,o[n*3]=c*e,o[n*3+1]=0,o[n*3+2]=l*e}let c=new U;c.setAttribute(`position`,new I(o,3));let l=new Se(c,new _e({color:n,transparent:!0,opacity:.34,depthWrite:!1}));return l.visible=!1,{line:l,unitCoords:a}}registerMarkerAnchor(e){this.markerAnchors.push(e)}buildCelestialStarBackdrop(){let e=this.isSoftwareGl?900:2800,t=new Float32Array(e*3),n=new Float32Array(e*3),r=new Float32Array(e),i=new Float32Array(e);for(let a=0;a<e;a++){let e=a%20<11,o=Q(a*7+1)*Math.PI*2,s;if(e){let e=(Q(a*7+2)+Q(a*7+3)-1)*.24;s=F.clamp(e,-.99,.99)}else s=2*Q(a*7+2)-1;let c=Math.sqrt(Math.max(0,1-s*s)),l=880+Q(a*7+4)*80,u=l*c*Math.cos(o),d=l*s,f=l*c*Math.sin(o),p=1.08;t[a*3]=u,t[a*3+1]=d*Math.cos(p)-f*Math.sin(p),t[a*3+2]=d*Math.sin(p)+f*Math.cos(p);let m=Q(a*7+5);Le(m<.58?3100+m*3600:m<.88?5400+(m-.58)*12e3:11e3+(m-.88)*14e4,q),n[a*3]=q.r,n[a*3+1]=q.g,n[a*3+2]=q.b;let h=Q(a*7+6)**3.2;r[a]=.55+h*2.6,i[a]=.25+h*.75}let a=new U;a.setAttribute(`position`,new I(t,3)),a.setAttribute(`color`,new I(n,3)),a.setAttribute(`aScale`,new I(r,1)),a.setAttribute(`aLuminosity`,new I(i,1));let o=Re({baseSize:66,minPixelSize:1.9,maxPixelSize:18,diffractionStrength:.62,opacity:1}),s=new H(a,o);s.frustumCulled=!1,s.renderOrder=-40,this.celestialStarPoints=s,this.celestialStarMat=o,this.celestialBackdropGroup.add(s);let c=this.isSoftwareGl?90:180,l=new Float32Array(c*3),u=new Float32Array(c*3),d=new Float32Array(c),f=new Float32Array(c);for(let e=0;e<c;e++){let t=460+Q(e*5+1)*380,n=Math.acos(2*Q(e*5+2)-1),r=Q(e*5+3)*Math.PI*2;l[e*3]=t*Math.sin(n)*Math.cos(r),l[e*3+1]=t*Math.cos(n),l[e*3+2]=t*Math.sin(n)*Math.sin(r);let i=Q(e*5+4);q.setHSL(i<.45?.54:i<.8?.76:.13,.85,.65),u[e*3]=q.r,u[e*3+1]=q.g,u[e*3+2]=q.b,d[e]=.65+Q(e*5+5)*1.45,f[e]=.25+Q(e*7+1)*.45}let p=new U;p.setAttribute(`position`,new I(l,3)),p.setAttribute(`color`,new I(u,3)),p.setAttribute(`aScale`,new I(d,1)),p.setAttribute(`aLuminosity`,new I(f,1));let m=Re({baseSize:48,minPixelSize:1.5,maxPixelSize:12,diffractionStrength:0,opacity:.45}),h=new H(p,m);h.frustumCulled=!1,h.renderOrder=-40,h.visible=!1,this.quantumFieldPoints=h,this.quantumFieldMat=m,this.celestialBackdropGroup.add(h),this.celestialBackdropMats=this.collectLayerMaterials(this.celestialBackdropGroup)}buildAllScaleLayers(){this.glowWarmTex=this.createSoftRadialTexture(`rgba(255,252,235,1)`,`rgba(251,191,36,0.42)`),this.glowWarmTex.userData.sharedAsset=!0,this.glowCoolTex=this.createSoftRadialTexture(`rgba(235,248,255,1)`,`rgba(56,189,248,0.38)`),this.glowCoolTex.userData.sharedAsset=!0;for(let e=0;e<o.length;e++){let t=o[e],n=new N;n.name=`ScaleLayer_${t.id}`,n.visible=!1,n.matrixWorldAutoUpdate=!1,n.userData.ignoreCameraFade=!0,v(n),this.rootGroup.add(n),this.layers.push({index:e,spec:t,group:n,materials:[],populated:!1})}}populateScaleLayer(e){if(e.populated)return;e.populated=!0,this.glowWarmTex||(this.glowWarmTex=this.createSoftRadialTexture(`rgba(255,252,235,1)`,`rgba(251,191,36,0.42)`),this.glowWarmTex.userData.sharedAsset=!0),this.glowCoolTex||(this.glowCoolTex=this.createSoftRadialTexture(`rgba(235,248,255,1)`,`rgba(56,189,248,0.38)`),this.glowCoolTex.userData.sharedAsset=!0);let t=this.glowWarmTex,n=this.glowCoolTex,{spec:r,group:i}=e,a;switch(r.id){case`multiverse`:a=this.populateMultiverseLayer(i,t);break;case`big_bang`:a=this.populateBigBangLayer(i,t);break;case`universe`:a=this.populateUniverseManifoldLayer(i);break;case`observable`:a=this.populateObservableUniverseLayer(i);break;case`cosmic_web`:a=this.populateCosmicWebLayer(i);break;case`filament`:a=this.populateFilamentLayer(i);break;case`supercluster`:a=this.populateSuperclusterLayer(i,t);break;case`cluster`:a=this.populateClusterLayer(i,n);break;case`galaxy`:a=this.populateGalaxyLayer(i,t);break;case`spiral_arms`:a=this.populateSpiralArmsLayer(i,n);break;case`nebulas`:a=this.populateNebulaLayer(i,n);break;case`stellar_systems`:a=this.populateSolarSystemLayer(i,t);break;case`planetary_system`:a=this.populatePlanetarySystemLayer(i);break;case`planet`:a=this.populatePlanetGlobeLayer(i);break;case`atmosphere`:a=this.populateAtmosphereLayer(i);break;case`land_masses`:a=this.populateLandMassesLayer(i);break;case`ecosystems`:a=this.populateEcosystemsLayer(i);break;case`capybara_forest`:a=this.populateForestCanopyMotesLayer(i,t);break;case`leaf_fur_micro`:a=this.populateLeafAndFurMicroLayer(e,i,t);break;case`biological_cells`:a=this.populateBiologicalCellsLayer(i);break;case`dna_molecules`:a=this.populateDnaHelixLayer(i,n);break;case`atomic_orbitals`:a=this.populateAtomicOrbitalsLayer(i,n);break;case`atomic_nucleus`:a=this.populateAtomicNucleusLayer(i,t);break;case`quarks_gluons`:a=this.populateQuarksGluonsLayer(i,t);break;case`single_electron`:a=this.populateSingleElectronLayer(i,n);break;case`single_photon`:a=this.populateSinglePhotonLayer(i,t);break;case`planck_quantum_foam`:a=this.populatePlanckQuantumFoamLayer(i,n)}e.materials=this.collectLayerMaterials(i),e.tickFn=a,this.pendingProceduralBiome&&this.applyProceduralConfig(this.pendingProceduralBiome),r.id===`galaxy`&&this.galaxyMorphology!==`spiral`&&this.setGalaxyMorphology(this.galaxyMorphology),r.id===`leaf_fur_micro`&&this.forestDiorama&&this.forestDiorama.setActiveSpecimen(this.activeForestSpecimenId)}collectLayerMaterials(e){let t=[],n=new Set;return e.traverse(e=>{e.userData.ignoreCameraFade=!0;let r=e;if(!r.material)return;let i=Array.isArray(r.material)?r.material:[r.material];for(let e=0;e<i.length;e++){let r=i[e];if(!r||n.has(r))continue;n.add(r),r.transparent=!0;let a=r,o=a.uniforms?.uOpacity,s=a.uniforms?.uTime,c=a.uniforms?.uHubbleMix,l=o?Number(o.value):r.opacity===void 0?1:r.opacity;t.push({mat:r,baseOpacity:l,defaultDepthWrite:r.depthWrite,shaderOpacityUniform:o,shaderTimeUniform:s,shaderHubbleUniform:c})}}),t}populateMultiverseLayer(e,t){let n=new B(9.8,this.isSoftwareGl?32:56,this.isSoftwareGl?24:40),r=et({isHomeUniverse:!0,opacity:.94}),i=new L(n,r);this.multiverseHomeBubbleMesh=i,this.multiverseHomeBubbleMat=r,e.add(i);let a=new ue(new z({map:t,color:0xc084fc,blending:2,depthWrite:!1,opacity:.78}));a.scale.setScalar(24),e.add(a);let o=this.isSoftwareGl?8:16,s=et({isHomeUniverse:!1,opacity:.72});for(let t=0;t<o;t++){let n=2.4+Q(t*7+1)*4.6,r=18+Q(t*7+2)*22,i=Math.acos(2*Q(t*7+3)-1),a=Q(t*7+4)*Math.PI*2,o=r*Math.sin(i)*Math.cos(a),c=r*Math.cos(i)*.72,l=r*Math.sin(i)*Math.sin(a),u=new L(new B(n,this.isSoftwareGl?18:28,16),s);u.position.set(o,c,l),e.add(u)}let c=this.isSoftwareGl?400:1200,l=new Float32Array(c*3),u=new Float32Array(c*3),d=new Float32Array(c),f=new Float32Array(c);for(let e=0;e<c;e++){let t=12+Q(e*5+1)**1.2*36,n=Math.acos(2*Q(e*5+2)-1),r=Q(e*5+3)*Math.PI*2;l[e*3]=t*Math.sin(n)*Math.cos(r),l[e*3+1]=t*Math.cos(n)*.65,l[e*3+2]=t*Math.sin(n)*Math.sin(r);let i=Q(e*5+4);q.setHSL(.72+i*.35,.85,.65),u[e*3]=q.r,u[e*3+1]=q.g,u[e*3+2]=q.b,d[e]=.6+Q(e*5+5)*1.5,f[e]=.4+Q(e*7+1)*.6}let p=new U;p.setAttribute(`position`,new I(l,3)),p.setAttribute(`color`,new I(u,3)),p.setAttribute(`aScale`,new I(d,1)),p.setAttribute(`aLuminosity`,new I(f,1)),e.add(new H(p,Re({baseSize:11,diffractionStrength:.45,opacity:.82})));let m=new V;return e.add(m),this.registerMarkerAnchor({id:`marker_home_pocket_universe`,label:`Home Universe Bubble`,sublabel:`Nucleating Inflationary Singularity · 10^+28 m`,node:m,layerBandId:`multiverse`,minLog:28.5,maxLog:30.5,targetLogMeters:28,colorCss:`#a855f7`,physicalRadiusWorldAtOneToOne:9.8}),(t,n)=>{e.rotation.y+=t*.02;let r=23.5+Math.sin(n*1.4)*1.2;a.scale.setScalar(r)}}populateBigBangLayer(e,t){for(let t=0;t<2;t++){let n=new L(new Ce(28,28),Be({seedOffset:11.4+t*5.3,hubblePaletteMix:.75,opacity:.68,isInnerCore:t===0}));n.rotation.set(t*.72,Math.PI*.45*t,t*.35),e.add(n)}let n=new ue(new z({map:t,color:0xfff7ed,blending:2,depthWrite:!1,opacity:.85}));n.scale.setScalar(18),e.add(n);let r=this.isSoftwareGl?800:2600,i=new Float32Array(r*3),a=new Float32Array(r*3),o=new Float32Array(r),s=new Float32Array(r);for(let e=0;e<r;e++){let t=Q(e*5+1)**1.6*20.5,n=Math.acos(2*Q(e*5+2)-1),r=Q(e*5+3)*Math.PI*2;i[e*3]=t*Math.sin(n)*Math.cos(r),i[e*3+1]=t*Math.cos(n),i[e*3+2]=t*Math.sin(n)*Math.sin(r),Le(F.lerp(28e3,3200,Math.min(1,t/19)),q),a[e*3]=q.r,a[e*3+1]=q.g,a[e*3+2]=q.b,o[e]=.6+Q(e*5+4)*1.8,s[e]=.45+(1-t/21)*.55}let c=new U;c.setAttribute(`position`,new I(i,3)),c.setAttribute(`color`,new I(a,3)),c.setAttribute(`aScale`,new I(o,1)),c.setAttribute(`aLuminosity`,new I(s,1)),e.add(new H(c,Re({baseSize:14,diffractionStrength:.35,opacity:.9})));let l=new V;return e.add(l),this.registerMarkerAnchor({id:`marker_inflation_singularity`,label:`Cosmic Inflation Envelope`,sublabel:`Relativistic Quark-Gluon Plasma · 10^+27.2 m`,node:l,layerBandId:`big_bang`,minLog:27.2,maxLog:29.5,targetLogMeters:27.2,colorCss:`#fef08a`,physicalRadiusWorldAtOneToOne:18}),(t,r)=>{e.rotation.y+=t*.06*this.bigBangSpeedScale;let i=17.2+Math.sin(r*1.8*this.bigBangSpeedScale)*1.1;n.scale.setScalar(i)}}populateUniverseManifoldLayer(e){let t=new L(new Ce(52,52,this.isSoftwareGl?32:54,this.isSoftwareGl?32:54),tt({opacity:.88}));t.rotation.x=-Math.PI/2.35,e.add(t);let n=new L(new B(22,this.isSoftwareGl?24:44,this.isSoftwareGl?18:32),We(.22));e.add(n);let r=this.isSoftwareGl?500:1600,i=new Float32Array(r*3),a=new Float32Array(r*3),o=new Float32Array(r),s=new Float32Array(r);for(let e=0;e<r;e++){let t=Q(e*7+1)**.75*20,n=Math.acos(2*Q(e*7+2)-1),r=Q(e*7+3)*Math.PI*2;i[e*3]=t*Math.sin(n)*Math.cos(r),i[e*3+1]=t*Math.cos(n)*.45,i[e*3+2]=t*Math.sin(n)*Math.sin(r),Le(F.lerp(18e3,3800,t/20),q),a[e*3]=q.r,a[e*3+1]=q.g,a[e*3+2]=q.b,o[e]=.5+Q(e*7+4)*1.6,s[e]=.4+Q(e*7+5)*.6}let c=new U;c.setAttribute(`position`,new I(i,3)),c.setAttribute(`color`,new I(a,3)),c.setAttribute(`aScale`,new I(o,1)),c.setAttribute(`aLuminosity`,new I(s,1)),e.add(new H(c,Re({baseSize:12,diffractionStrength:.28,opacity:.88})));let l=new V;return e.add(l),this.registerMarkerAnchor({id:`marker_observable_horizon`,label:`Observable Horizon (CMB)`,sublabel:`93.0 Gly Particle Horizon · 10^+26.94 m`,node:l,layerBandId:`universe`,minLog:26.8,maxLog:27.8,targetLogMeters:26.94,colorCss:`#60a5fa`,physicalRadiusWorldAtOneToOne:.15}),t=>{e.rotation.y+=t*.024}}populateObservableUniverseLayer(e){let t=new L(new B(21.5,this.isSoftwareGl?32:56,this.isSoftwareGl?24:40),We(.84));e.add(t);let n=this.isSoftwareGl?700:2400,r=new Float32Array(n*3),i=new Float32Array(n*3),a=new Float32Array(n),o=new Float32Array(n);for(let e=0;e<n;e++){let t=19.8*Math.cbrt(Q(e*7+1)),n=Math.acos(2*Q(e*7+2)-1),s=Q(e*7+3)*Math.PI*2;r[e*3]=t*Math.sin(n)*Math.cos(s),r[e*3+1]=t*Math.cos(n),r[e*3+2]=t*Math.sin(n)*Math.sin(s);let c=t/19.8;Le(F.lerp(9500,2900,c),q),i[e*3]=q.r,i[e*3+1]=q.g,i[e*3+2]=q.b,a[e]=.7+Q(e*7+4)*1.6,o[e]=Q(e*7+5)}let s=new U;s.setAttribute(`position`,new I(r,3)),s.setAttribute(`color`,new I(i,3)),s.setAttribute(`aScale`,new I(a,1)),s.setAttribute(`aSeed`,new I(o,1)),e.add(new H(s,ze(.92)));let c=new V;return e.add(c),this.registerMarkerAnchor({id:`marker_cosmic_web`,label:`Cosmic Web Filaments`,sublabel:`Dark Matter Halos & 100 Mly Boötes Voids · 10^+25.2 m`,node:c,layerBandId:`observable`,minLog:25,maxLog:27.2,targetLogMeters:25.2,colorCss:`#818cf8`,physicalRadiusWorldAtOneToOne:.12}),t=>{e.rotation.y+=t*.035}}populateCosmicWebLayer(e){let t=[new j(0,0,0)];for(let e=1;e<18;e++){let n=Math.acos(2*Q(e*13+1)-1),r=Q(e*13+2)*Math.PI*2,i=8.5+Q(e*13+3)*15;t.push(new j(i*Math.sin(n)*Math.cos(r),i*Math.cos(n)*.65,i*Math.sin(n)*Math.sin(r)))}let n=[],r=Ue(.42);for(let i=0;i<t.length;i++)for(let a=i+1;a<t.length;a++){let o=t[i],s=t[a],c=o.distanceTo(s);if(c<14.5||i===0&&c<18){let t=new j().addVectors(o,s).multiplyScalar(.5),l=i*31+a*17;t.x+=(Q(l+1)-.5)*c*.32,t.y+=(Q(l+2)-.5)*c*.32,t.z+=(Q(l+3)-.5)*c*.32;let u=new Te(o,t,s);n.push(u);let d=this.isSoftwareGl?8:14;for(let t=0;t<2;t++){let n=new Ce(1,1,1,d),a=n.attributes.position,o=i===0?.95:.65;for(let e=0;e<=d;e++){let n=e/d;u.getPoint(n,J),u.getTangent(n,gt),t===0?(Y.crossVectors(gt,vt),Y.lengthSq()<.001&&Y.set(1,0,0),Y.normalize()):(Y.crossVectors(gt,vt).normalize(),Y.crossVectors(Y,gt).normalize());let r=o*(1.35-.55*Math.sin(n*Math.PI));a.setXYZ(e*2,J.x-Y.x*r,J.y-Y.y*r,J.z-Y.z*r),a.setXYZ(e*2+1,J.x+Y.x*r,J.y+Y.y*r,J.z+Y.z*r)}e.add(new L(n,r))}}}let i=this.isSoftwareGl?1200:3800,a=new Float32Array(i*3),o=new Float32Array(i*3),s=new Float32Array(i),c=new Float32Array(i);for(let e=0;e<i;e++){let t=n[e%Math.max(1,n.length)],r=Q(e*5+1),i=r<.5?.5*(r*2)**1.5:1-.5*((1-r)*2)**1.5;t.getPoint(i,J);let l=.32+1.1*Math.sin(i*Math.PI),u=(Q(e*5+2)+Q(e*5+3)-1)*l*1.8,d=(Q(e*5+4)+Q(e*7+1)-1)*l*1.8,f=(Q(e*7+2)+Q(e*7+3)-1)*l*1.8;a[e*3]=J.x+u,a[e*3+1]=J.y+d,a[e*3+2]=J.z+f;let p=1-Math.sin(i*Math.PI);Le(F.lerp(9200,4100,p*.85+Q(e*3+4)*.15),q),o[e*3]=q.r,o[e*3+1]=q.g,o[e*3+2]=q.b,s[e]=.55+Q(e*9+1)**2.4*2.2,c[e]=Q(e*9+2)}let l=new U;l.setAttribute(`position`,new I(a,3)),l.setAttribute(`color`,new I(o,3)),l.setAttribute(`aScale`,new I(s,1)),l.setAttribute(`aSeed`,new I(c,1)),e.add(new H(l,ze(.95)));let u=new V;return e.add(u),this.registerMarkerAnchor({id:`marker_major_filament`,label:`Cosmic Filament Wall`,sublabel:`105 Mly · Dark Matter Bridge to Superclusters · 10^+24.0 m`,node:u,layerBandId:`cosmic_web`,minLog:23.8,maxLog:25.5,targetLogMeters:24,colorCss:`#67e8f9`,physicalRadiusWorldAtOneToOne:.14}),t=>{e.rotation.y-=t*.032}}populateFilamentLayer(e){let t=[new j(-18,-4.5,-8),new j(-8,-1.2,-2.5),new j(0,0,0),new j(9.5,2.1,4),new j(20,5.2,9.5)],n=new Me(t),r=Ue(.55),i=this.isSoftwareGl?14:28;for(let t=0;t<3;t++){let a=new Ce(1,1,1,i),o=a.attributes.position,s=t*Math.PI/3;for(let e=0;e<=i;e++){let t=e/i;n.getPoint(t,J),n.getTangent(t,gt),Y.crossVectors(gt,vt),Y.lengthSq()<.001&&Y.set(1,0,0),Y.normalize().applyAxisAngle(gt,s);let r=2.4*(1.15-.45*Math.sin(t*Math.PI));o.setXYZ(e*2,J.x-Y.x*r,J.y-Y.y*r,J.z-Y.z*r),o.setXYZ(e*2+1,J.x+Y.x*r,J.y+Y.y*r,J.z+Y.z*r)}e.add(new L(a,r))}let a=this.isSoftwareGl?900:2600,o=new Float32Array(a*3),s=new Float32Array(a*3),c=new Float32Array(a),l=new Float32Array(a);for(let e=0;e<a;e++){let t=Q(e*7+1);n.getPoint(t,J);let r=Q(e*7+2)**1.6*3.4,i=Q(e*7+3)*Math.PI*2;o[e*3]=J.x+r*Math.cos(i),o[e*3+1]=J.y+r*Math.sin(i)*.75,o[e*3+2]=J.z+(Q(e*7+4)-.5)*1.5,Le(F.lerp(8800,4200,Q(e*7+5)),q),s[e*3]=q.r,s[e*3+1]=q.g,s[e*3+2]=q.b,c[e]=.6+Q(e*7+6)*1.8,l[e]=Q(e*7+7)}let u=new U;u.setAttribute(`position`,new I(o,3)),u.setAttribute(`color`,new I(s,3)),u.setAttribute(`aScale`,new I(c,1)),u.setAttribute(`aSeed`,new I(l,1)),e.add(new H(u,ze(.94)));let d=new V;return e.add(d),this.registerMarkerAnchor({id:`marker_laniakea_supercluster`,label:`Laniakea Supercluster`,sublabel:`Gravitational Basin · 100,000 Galaxies Flow to Great Attractor · 10^+23.0 m`,node:d,layerBandId:`filament`,minLog:22.8,maxLog:24.3,targetLogMeters:23,colorCss:`#fbbf24`,physicalRadiusWorldAtOneToOne:.16}),t=>{e.rotation.y+=t*.034}}populateSuperclusterLayer(e,t){let n=this.isSoftwareGl?48:110,r=this.isSoftwareGl?24:46,i=n*r,a=new Float32Array(i*3),o=new Float32Array(i*3),s=new Float32Array(i),c=new Float32Array(i),l=0;for(let e=0;e<n;e++){let t=Math.acos(2*Q(e*11+1)-1),n=Q(e*11+2)*Math.PI*2,i=14+Q(e*11+3)*9,u=(Q(e*11+4)-.5)*1.9,d=(Q(e*11+5)-.5)*2.4;for(let e=0;e<r;e++){let f=e/(r-1),p=i*(1-f*.96)**.85,m=n+u*f,h=(.18+(1-f)*.45)*(Q(l*3+1)-.5);a[l*3]=p*Math.sin(t)*Math.cos(m)+h,a[l*3+1]=p*Math.cos(t)*.52+Math.sin(f*4.2+d)*1.1+h,a[l*3+2]=p*Math.sin(t)*Math.sin(m)+h,Le(F.lerp(8200,4100,f**.7),q),o[l*3]=q.r,o[l*3+1]=q.g,o[l*3+2]=q.b,s[l]=.45+f**1.5*1.65,c[l]=.35+f*.65,l++}}let u=new U;u.setAttribute(`position`,new I(a,3)),u.setAttribute(`color`,new I(o,3)),u.setAttribute(`aScale`,new I(s,1)),u.setAttribute(`aLuminosity`,new I(c,1)),e.add(new H(u,Re({baseSize:12.5,diffractionStrength:.22,opacity:.94})));let d=new ue(new z({map:t,color:0xfde68a,opacity:.55,blending:2,depthWrite:!1}));d.scale.setScalar(9.5),e.add(d);let f=new V;return f.position.set(4.2,.8,2.6),e.add(f),this.registerMarkerAnchor({id:`marker_virgo_cluster`,label:`Virgo Galaxy Cluster`,sublabel:`2,000 Bound Galaxies in Hot X-Ray Plasma · 10^+22.2 m`,node:f,layerBandId:`supercluster`,minLog:21.8,maxLog:23.4,targetLogMeters:22.2,colorCss:`#f472b6`,physicalRadiusWorldAtOneToOne:.25}),t=>{e.rotation.y+=t*.04}}populateClusterLayer(e,t){let n=new L(new Ce(36,36),Be({seedOffset:7.8,hubblePaletteMix:.35,opacity:.48,isInnerCore:!0}));n.rotation.x=-Math.PI/2.2,e.add(n);let r=this.isSoftwareGl?700:2200,i=new Float32Array(r*3),a=new Float32Array(r*3),o=new Float32Array(r),s=new Float32Array(r);for(let e=0;e<r;e++){let t=Q(e*9+1),n=16.5*(t/Math.sqrt(1+t*14*(t*14))*14),r=Math.acos(2*Q(e*9+2)-1),c=Q(e*9+3)*Math.PI*2;i[e*3]=n*Math.sin(r)*Math.cos(c),i[e*3+1]=n*Math.cos(r)*.58,i[e*3+2]=n*Math.sin(r)*Math.sin(c);let l=F.clamp(1-n/12,0,1);Le(F.lerp(8600,3900,l*.8+Q(e*9+4)*.2),q),a[e*3]=q.r,a[e*3+1]=q.g,a[e*3+2]=q.b,o[e]=.65+l*1.5+Q(e*9+5)*1.2,s[e]=.4+l*.6}let c=new U;c.setAttribute(`position`,new I(i,3)),c.setAttribute(`color`,new I(a,3)),c.setAttribute(`aScale`,new I(o,1)),c.setAttribute(`aLuminosity`,new I(s,1)),e.add(new H(c,ze(.95)));let l=new V;return l.position.set(-2.8,-.6,3.4),e.add(l),this.registerMarkerAnchor({id:`marker_milky_way_disc`,label:`Milky Way Galaxy Disc`,sublabel:`105,700 ly Stellar Disc & Central Sgr A* Core · 10^+21.0 m`,node:l,layerBandId:`cluster`,minLog:20.8,maxLog:22.6,targetLogMeters:21,colorCss:`#60a5fa`,physicalRadiusWorldAtOneToOne:.12}),t=>{e.rotation.y-=t*.045}}populateGalaxyLayer(e,t){let n=new N;n.rotation.x=.58,n.rotation.z=-.22,e.add(n),this.spiralGalaxyTiltGroup=n;let r=new N;n.add(r),this.spiralGalaxySpinGroup=r,this.spiralGalaxyDiscMat=He({arms:2,opacity:.95,morphology:this.galaxyMorphology});let i=new L(new Ce(42,42),this.spiralGalaxyDiscMat);i.rotation.x=-Math.PI/2,r.add(i),this.spiralGalaxyDiscMesh=i;let a=new V;a.position.set(0,0,0),r.add(a);let o=this.createSinglePointGlint(0xffedd5,18,.95);r.add(o),this.registerMarkerAnchor({id:`marker_smbh_sagittarius_a`,label:`Sagittarius A* SMBH`,sublabel:`4.15M Solar Masses · Galactic Core · 10^+21.0 m`,node:a,layerBandId:`galaxy`,minLog:19.6,maxLog:22.2,targetLogMeters:21,colorCss:`#fde68a`,physicalRadiusWorldAtOneToOne:.002});let s=Math.cos(g)*x,c=-Math.sin(g)*x,l=this.isSoftwareGl?1400:4400,u=new Float32Array(l*3),d=new Float32Array(l*3),f=new Float32Array(l),p=new Float32Array(l);for(let e=0;e<l;e++){let t=e%16==0,n=!t&&e%11==0;if(t){let t=3+Q(e*7+1)**1.4*18.5,n=Math.acos(2*Q(e*7+2)-1),r=Q(e*7+3)*Math.PI*2;u[e*3]=t*Math.sin(n)*Math.cos(r),u[e*3+1]=t*Math.cos(n)*.65,u[e*3+2]=t*Math.sin(n)*Math.sin(r),Le(4300,q),f[e]=.85,p[e]=.6}else if(n){let t=Q(e*7+1)-.5,n=x+t*4.4,r=g+t*.62+(Q(e*7+2)-.5)*.16,i=(Q(e*7+4)-.5)*.45;u[e*3]=Math.cos(r)*n,u[e*3+1]=i,u[e*3+2]=-Math.sin(r)*n,Le(11500+Q(e*3+1)*14500,q),f[e]=.65+Q(e*3+2)*1.05,p[e]=.6+Q(e*3+3)*.35}else{let t=Math.max(.02,Q(e*7+1)**.78),n=t*19.5,r=e%2*Math.PI+2.4*Math.log(Math.max(.035,t))+(.22+t*.52)*(Q(e*7+2)+Q(e*7+3)-1),i=(Q(e*7+4)-.5)*(1.5/(1+n*.25));u[e*3]=Math.cos(r)*n,u[e*3+1]=i,u[e*3+2]=-Math.sin(r)*n,n<3.4?(Le(4400+Q(e*3+1)*1200,q),f[e]=.8+Q(e*3+2)*1.1,p[e]=.85):e%9==0?(q.setRGB(.98,.24,.46),f[e]=1.25+Q(e*3+2)*1.2,p[e]=.92):(Le(10500+Q(e*3+1)*14e3,q),f[e]=.5+Q(e*3+2)*1.15,p[e]=.5+Q(e*3+3)*.45)}d[e*3]=q.r,d[e*3+1]=q.g,d[e*3+2]=q.b}let m=new U;m.setAttribute(`position`,new I(u,3)),m.setAttribute(`color`,new I(d,3)),m.setAttribute(`aScale`,new I(f,1)),m.setAttribute(`aLuminosity`,new I(p,1)),r.add(new H(m,Re({baseSize:11.5,diffractionStrength:.38,opacity:.95})));let h=g+Math.PI*.5-.26,_=Math.cos(h),v=-Math.sin(h),y=Math.cos(g),b=-Math.sin(g),S=this.isSoftwareGl?750:2600,C=new Float32Array(S*3),w=new Float32Array(S*3),T=new Float32Array(S),E=new Float32Array(S);for(let e=0;e<S;e++){let t=e%3==0,n=t?(Q(e*11+1)-.5)*1.15:(Q(e*11+1)-.5)*6.4,r=t?(Q(e*11+2)+Q(e*11+3)-1)*.42:(Q(e*11+2)+Q(e*11+3)-1)*1.05,i=t?(Q(e*11+4)-.5)*.22:(Q(e*11+4)-.5)*.46,a=n*n*.055;C[e*3]=s+_*n+y*(r-a),C[e*3+1]=i,C[e*3+2]=c+v*n+b*(r-a),e%7==0?(q.setRGB(.96,.22,.44),T[e]=t?.95+Q(e*7+5)*.95:1.15+Q(e*7+5)*1.05,E[e]=.88):(Le(e%4==0?4800+Q(e*7+5)*3200:12e3+Q(e*7+5)*18e3,q),T[e]=(t?.55:.45)+Q(e*7+6)*1.15,E[e]=.48+Q(e*7+7)*.52),w[e*3]=q.r,w[e*3+1]=q.g,w[e*3+2]=q.b}let D=new U;D.setAttribute(`position`,new I(C,3)),D.setAttribute(`color`,new I(w,3)),D.setAttribute(`aScale`,new I(T,1)),D.setAttribute(`aLuminosity`,new I(E,1)),r.add(new H(D,Re({baseSize:10.5,minPixelSize:1.4,maxPixelSize:22,diffractionStrength:.44,opacity:.94}))),this.spiralGalaxyArmRibbons=[];let O=this.isSoftwareGl?3:6;for(let e=0;e<O;e++){let t=(O>1?e/(O-1)-.5:0)*.85,n=(Q(e*13+3)-.5)*.24,i=(e-O/2)*.032,a=new L(new Ce(.95,.34),Be({seedOffset:12.4+e*3.1,hubblePaletteMix:.22,opacity:.62,isInnerCore:e%2==0}));a.position.set(s+_*t+y*n,i,c+v*t+b*n),a.rotation.y=h+(e%2==0?.25:-.25),a.rotation.x=(e-O/2)*.14,r.add(a),this.spiralGalaxyArmRibbons.push(a)}let k=new ue(new z({map:t,color:0xffedd5,opacity:.36,blending:2,depthWrite:!1}));k.scale.set(9.5,6.2,1),r.add(k),this.spiralGalaxyBulgeHalo=k;let A=new V;A.position.set(s,0,c),r.add(A);let ee=this.createSinglePointGlint(3718648,19,.88);ee.position.set(s,0,c),r.add(ee),this.registerMarkerAnchor({id:`marker_orion_capy_spur`,label:`CapySol System · Orion Spur`,sublabel:`CapyWay Galaxy · 26,000 ly from Core · 10^+19.4 m`,node:A,layerBandId:`galaxy`,minLog:18.6,maxLog:23,targetLogMeters:19.4,colorCss:`#60a5fa`,physicalRadiusWorldAtOneToOne:.008});let te=new V;te.position.set(s+_*.035,.004,c+v*.035),r.add(te);let ne=this.createSinglePointGlint(0xf43f5e,15,.5);return ne.position.copy(te.position),r.add(ne),this.registerMarkerAnchor({id:`marker_h2_nebula_core`,label:`H-II Star-Forming Nebula`,sublabel:`Giant Molecular Cloud & Pillars · 10^+17.2 m`,node:te,layerBandId:`galaxy`,minLog:16.8,maxLog:20,targetLogMeters:17.2,colorCss:`#f43f5e`,physicalRadiusWorldAtOneToOne:.024}),e=>{let t=.045*(1-.84*this.lastGalaxyFocusBlend);r.rotation.y+=e*t}}populateSpiralArmsLayer(e,t){return()=>{}}populateNebulaLayer(e,t){let n=[[0,0,0,1.1,!1],[.42,.78,.18,2.7,!1],[-.52,-.68,.35,4.3,!1],[.88,.15,-.44,6.1,!0],[-.22,1.32,.52,8.4,!0]],r=this.isSoftwareGl?3:n.length;for(let t=0;t<r;t++){let[r,i,a,o,s]=n[t],c=s?28:42,l=new L(new Ce(c,c),Be({seedOffset:o,hubblePaletteMix:.35,opacity:s?.68:.76,isInnerCore:s}));l.rotation.set(r,i,a),l.renderOrder=t,e.add(l)}let i=[{x:-5.4,y:-1.2,z:-1.4,w:11.5,h:25.5,tiltZ:-.2,seed:1.3},{x:.2,y:.4,z:0,w:12.8,h:28.5,tiltZ:-.1,seed:3.7},{x:5.8,y:-2.8,z:1.5,w:9.8,h:20.5,tiltZ:-.24,seed:6.1}];for(let t=0;t<i.length;t++){let n=i[t],r=new N;r.position.set(n.x,n.y,n.z),r.rotation.z=n.tiltZ;let a=Ve({seed:n.seed,hubblePaletteMix:.5,opacity:.78}),o=new L(new Ce(n.w,n.h),a);if(o.renderOrder=2+t*2,r.add(o),!this.isSoftwareGl){let e=Ve({seed:n.seed+.85,hubblePaletteMix:.5,opacity:.56}),i=new L(new Ce(n.w*.92,n.h),e);i.rotation.y=Math.PI*.38,i.renderOrder=3+t*2,r.add(i)}e.add(r)}let a=this.isSoftwareGl?180:520,o=new Float32Array(a*3),s=new Float32Array(a*3),c=new Float32Array(a),l=new Float32Array(a);for(let e=0;e<a;e++){let t=e<7,n=t?Q(e*5+1)**1.2*2.6:2.2+Q(e*5+1)**.9*18,r=Math.acos(2*Q(e*5+2)-1),i=Q(e*5+3)*Math.PI*2;o[e*3]=n*Math.sin(r)*Math.cos(i),o[e*3+1]=n*Math.cos(r),o[e*3+2]=n*Math.sin(r)*Math.sin(i),Le(t?28e3:4200+Q(e*5+4)*2e4,q),s[e*3]=q.r,s[e*3+1]=q.g,s[e*3+2]=q.b,c[e]=t?2.4+(e===0?1.1:0):.55+Q(e*5+5)*1.4,l[e]=t?1:.35+Q(e*7+1)*.6}let u=new U;u.setAttribute(`position`,new I(o,3)),u.setAttribute(`color`,new I(s,3)),u.setAttribute(`aScale`,new I(c,1)),u.setAttribute(`aLuminosity`,new I(l,1));let d=new H(u,Re({baseSize:16,maxPixelSize:42,diffractionStrength:.72,opacity:.98}));d.renderOrder=10,e.add(d);let f=new N;f.rotation.z=.26;let p=new ue(new z({map:t,color:3718648,opacity:.65,blending:2,depthWrite:!1}));p.position.set(0,3.2,.5),p.scale.set(1.2,6.8,1);let m=p.clone();m.position.set(0,-3.2,.5),f.add(p,m);let h=this.createSinglePointGlint(0xfffbeb,15,.85);f.add(h),e.add(f);let g=new V;return e.add(g),this.registerMarkerAnchor({id:`marker_nascent_solar_system`,label:`G2V Solar System`,sublabel:`Protostellar Disk & Heliopause · 10^+12.95 m`,node:g,layerBandId:`nebulas`,minLog:12.5,maxLog:17.5,targetLogMeters:12.95,colorCss:`#facc15`,physicalRadiusWorldAtOneToOne:.005}),t=>{e.rotation.y+=t*.022}}populateSolarSystemLayer(t,r){let i=new N;i.rotation.x=.34,t.add(i),this.solarFocusContainer=i;let a=new N;i.add(a),this.solarEclipticGroup=a,this.capyEarthPlanet=null;let o=new B(1,this.isSoftwareGl?24:40,24),s=Ge();s.uniforms.uAlphaRatio.value=this.fineStructureRatio,this.solarSunMat=s,this.solarSunMesh=new L(o,s),a.add(this.solarSunMesh);let u=this.createSinglePointGlint(0xfff7ed,22,.85);this.sunStarBeacon=u,a.add(u),this.solarCoronaSprite=new ue(new z({map:r,color:0xfde68a,opacity:.85,blending:2,depthWrite:!1})),a.add(this.solarCoronaSprite);let d=new V;a.add(d),this.registerMarkerAnchor({id:`marker_sun_g2v`,label:`CapySol Star (G2V)`,sublabel:`1.39M km · Heart of CapySol System`,node:d,layerBandId:`stellar_systems`,minLog:10.2,maxLog:15.2,targetLogMeters:9.14,colorCss:`#facc15`,physicalRadiusWorldAtOneToOne:.0034});let f=[{id:`mercury`,name:`Mercury`,sub:`0.39 AU · 4,879 km`,aAu:.387,rAu:2439.7/149597870.7,ecc:.205,incDeg:7,speed:1.65,colorHex:0xa8a29e,colorCss:`#d6d3d1`,ringed:!1,targetLog:7.85},{id:`lava_world`,orbitalPlanetId:`lava_world`,capytorioPlanetId:`lava_world`,name:`Lava World`,sub:l.lava_world.subtitle,aAu:l.lava_world.semiMajorAu,rAu:l.lava_world.radiusKm/149597870.7,ecc:l.lava_world.eccentricity,incDeg:l.lava_world.inclinationDeg,speed:l.lava_world.orbitSpeed,initialPhaseRad:l.lava_world.initialOrbitPhaseRad,colorHex:l.lava_world.colorHex,colorCss:l.lava_world.colorCss,ringed:!1,targetLog:7.11},{id:`venus`,name:`Venus`,sub:`0.72 AU · 12,104 km`,aAu:.723,rAu:6051.8/149597870.7,ecc:.007,incDeg:3.4,speed:1.15,colorHex:0xfde68a,colorCss:`#fde68a`,ringed:!1,targetLog:7.85},{id:`earth`,orbitalPlanetId:`earth`,name:`Earth`,sub:c.subtitle,aAu:c.semiMajorAu,rAu:c.radiusKm/149597870.7,ecc:c.eccentricity,incDeg:c.inclinationDeg,speed:c.orbitSpeed,initialPhaseRad:c.initialOrbitPhaseRad,colorHex:c.colorHex,colorCss:c.colorCss,ringed:!1,targetLog:7.11},{id:`capys_world`,orbitalPlanetId:`capys_world`,capytorioPlanetId:`capys_world`,name:`Capys World`,sub:l.capys_world.subtitle,aAu:l.capys_world.semiMajorAu,rAu:l.capys_world.radiusKm/149597870.7,ecc:l.capys_world.eccentricity,incDeg:l.capys_world.inclinationDeg,speed:l.capys_world.orbitSpeed,initialPhaseRad:l.capys_world.initialOrbitPhaseRad,colorHex:l.capys_world.colorHex,colorCss:l.capys_world.colorCss,ringed:!1,targetLog:7.11},{id:`mars`,name:`Mars`,sub:`1.52 AU · 6,779 km`,aAu:1.524,rAu:3389.5/149597870.7,ecc:.093,incDeg:1.85,speed:.58,colorHex:0xf97316,colorCss:`#fb923c`,ringed:!1,targetLog:7.85},{id:`swamp_world`,orbitalPlanetId:`swamp_world`,capytorioPlanetId:`swamp_world`,name:`Swamp World`,sub:l.swamp_world.subtitle,aAu:l.swamp_world.semiMajorAu,rAu:l.swamp_world.radiusKm/149597870.7,ecc:l.swamp_world.eccentricity,incDeg:l.swamp_world.inclinationDeg,speed:l.swamp_world.orbitSpeed,initialPhaseRad:l.swamp_world.initialOrbitPhaseRad,colorHex:l.swamp_world.colorHex,colorCss:l.swamp_world.colorCss,ringed:!1,targetLog:7.11},{id:`zappy_world`,orbitalPlanetId:`zappy_world`,capytorioPlanetId:`zappy_world`,name:`Zappy World`,sub:l.zappy_world.subtitle,aAu:l.zappy_world.semiMajorAu,rAu:l.zappy_world.radiusKm/149597870.7,ecc:l.zappy_world.eccentricity,incDeg:l.zappy_world.inclinationDeg,speed:l.zappy_world.orbitSpeed,initialPhaseRad:l.zappy_world.initialOrbitPhaseRad,colorHex:l.zappy_world.colorHex,colorCss:l.zappy_world.colorCss,ringed:!1,targetLog:7.11},{id:`jupiter`,name:`Jovian Giant`,sub:`5.20 AU · 142,984 km`,aAu:5.203,rAu:71492/149597870.7,ecc:.049,incDeg:1.3,speed:.28,colorHex:0xf59e0b,colorCss:`#fbbf24`,ringed:!1,targetLog:8.93},{id:`penguin_world`,orbitalPlanetId:`penguin_world`,capytorioPlanetId:`penguin_world`,name:`Penguin World`,sub:l.penguin_world.subtitle,aAu:l.penguin_world.semiMajorAu,rAu:l.penguin_world.radiusKm/149597870.7,ecc:l.penguin_world.eccentricity,incDeg:l.penguin_world.inclinationDeg,speed:l.penguin_world.orbitSpeed,initialPhaseRad:l.penguin_world.initialOrbitPhaseRad,colorHex:l.penguin_world.colorHex,colorCss:l.penguin_world.colorCss,ringed:!1,targetLog:7.11},{id:`saturn`,name:`Ringed Kronos`,sub:`9.54 AU · 120,536 km`,aAu:9.537,rAu:60268/149597870.7,ecc:.056,incDeg:2.49,speed:.17,colorHex:0xfef08a,colorCss:`#fde047`,ringed:!0,targetLog:8.93},{id:`uranus`,name:`Uranus (Ice Giant)`,sub:`19.2 AU · 51,118 km`,aAu:19.19,rAu:25559/149597870.7,ecc:.046,incDeg:.77,speed:.095,colorHex:6809849,colorCss:`#67e8f9`,ringed:!1,targetLog:8.93},{id:`neptune`,name:`Neptune`,sub:`30.1 AU · 49,528 km`,aAu:30.07,rAu:24764/149597870.7,ecc:.009,incDeg:1.77,speed:.062,colorHex:3900150,colorCss:`#60a5fa`,ringed:!1,targetLog:8.93}];this.solarPlanets=[],this.solarPlanetHitMeshes.length=0,this.solarPlanetsByOrbitalId.clear(),this.solarPlanetsByCapytorioId.clear(),this.solarPlanetMatsByCapytorioId.clear();let p=new B(1,10,8),m=new Ae({visible:!1});for(let t=0;t<f.length;t++){let n=f[t],r=new N;r.rotation.z=F.degToRad(n.incDeg),a.add(r);let i=n.orbitalPlanetId?n.colorHex:6583435,o=22*(n.aAu/30.07),{line:s,unitCoords:c}=this.createOrbitHairline(o,n.ecc,i);r.add(s);let l=new N;l.rotation.y=n.initialPhaseRad??t*.94+.45,r.add(l);let u=n.orbitalPlanetId?Je(Z,{sanctuaryDir:xt,forestDir:wt}):n.id===`jupiter`||n.id===`saturn`?Qe(Z):Ze({sunDir:Z,baseColorHex:n.colorHex,highlandColorHex:0xe2e8f0}),d=new L(new B(1,this.isSoftwareGl?18:28,20),u);if(n.orbitalPlanetId){let t=u,r=e(n.orbitalPlanetId);if(this.applyPlanetUniformStyleToMaterial(t,r),n.capytorioPlanetId){this.solarPlanetMatsByCapytorioId.set(n.capytorioPlanetId,t);let e=this.capytorioPlanetBundles.get(n.capytorioPlanetId);e?.equirectTex&&(t.uniforms.uCapysWorldMap.value=e.equirectTex,t.uniforms.uCapysWorldBlend.value=1)}else t.uniforms.uCapysWorldBlend&&(t.uniforms.uCapysWorldBlend.value=0)}if(n.id===`earth`){this.capyEarthBodyMat=u;let e=new L(new be(1.38,2.25,48),$e({innerRadius:1.38,outerRadius:2.25,planetRadius:1,sunDir:Z}));e.rotation.x=Math.PI*.43,e.visible=!1,d.add(e),this.capyEarthRingMesh=e}else if(n.ringed){let e=new L(new be(1.35,2.32,48),$e({innerRadius:1.35,outerRadius:2.32,planetRadius:1,sunDir:Z}));e.rotation.x=Math.PI*.43,d.add(e)}let h=this.createSinglePointGlint(n.colorHex,n.orbitalPlanetId?8.2:n.aAu>=5?8.5:6.8,n.orbitalPlanetId?.24:.18);d.add(h),l.add(d);let g=new L(p,m);g.userData.solarPlanetId=n.id,g.userData.orbitalPlanetId=n.orbitalPlanetId,g.userData.capytorioPlanetId=n.capytorioPlanetId,g.userData.targetLogMeters=n.targetLog,l.add(g),this.solarPlanetHitMeshes.push(g);let _=n.id===`uranus`?`Uranus`:n.id===`saturn`?`Kronos`:n.name,v={id:n.id,orbitalPlanetId:n.orbitalPlanetId,capytorioPlanetId:n.capytorioPlanetId,name:n.name,shortName:_,semiMajorAu:n.aAu,radiusAu:n.rAu,eccentricity:n.ecc,inclinationRad:F.degToRad(n.incDeg),angularSpeed:n.speed,orbitPlane:r,pivot:l,bodyMesh:d,hitProxyMesh:g,glintPoint:h,orbitLine:s,baseOrbitPoints:c,currentOrbitWorldR:o,targetLogMeters:n.targetLog,colorCss:n.colorCss};this.solarPlanets.push(v),n.orbitalPlanetId&&this.solarPlanetsByOrbitalId.set(n.orbitalPlanetId,v),n.capytorioPlanetId&&this.solarPlanetsByCapytorioId.set(n.capytorioPlanetId,v),n.id===`earth`&&(this.capyEarthPlanet=v),this.registerMarkerAnchor({id:`marker_planet_${n.id}`,label:n.name,sublabel:n.sub,node:d,layerBandId:`stellar_systems`,minLog:10.6,maxLog:14.5,targetLogMeters:n.targetLog,colorCss:n.colorCss,physicalRadiusWorldAtOneToOne:22*(n.rAu/30.07)})}let h=this.isSoftwareGl?360:1200;this.solarBeltBaseAu=new Float32Array(h*3);let g=new Float32Array(h*3),_=new Float32Array(h*3),v=new Float32Array(h),y=new Float32Array(h);for(let e=0;e<h;e++){let t=e%5<3,n=t?30.5+Q(e*5+1)**1.3*19.5:2.15+Q(e*5+1)*1.1,r=Q(e*5+2)*Math.PI*2,i=(Q(e*5+3)-.5)*(t?.16:.09);this.solarBeltBaseAu[e*3]=n,this.solarBeltBaseAu[e*3+1]=r,this.solarBeltBaseAu[e*3+2]=i,q.setHex(t?0xbae6fd:0xd6d3d1),_[e*3]=q.r,_[e*3+1]=q.g,_[e*3+2]=q.b,v[e]=.45+Q(e*5+4)*.65,y[e]=t?.32:.42}let b=new U;b.setAttribute(`position`,new I(g,3)),b.setAttribute(`color`,new I(_,3)),b.setAttribute(`aScale`,new I(v,1)),b.setAttribute(`aLuminosity`,new I(y,1)),this.solarBeltPoints=new H(b,Re({baseSize:6.5,minPixelSize:1.4,maxPixelSize:5.5,diffractionStrength:0,opacity:.55})),a.add(this.solarBeltPoints);let x=new V;x.position.set(22/30.07*2.8,0,0),a.add(x),this.registerMarkerAnchor({id:`marker_asteroid_belt`,label:`Main Asteroid Belt`,sublabel:`2.2–3.2 AU · Ceres & Silicates`,node:x,layerBandId:`stellar_systems`,minLog:10.4,maxLog:14.2,targetLogMeters:11.65,colorCss:`#d6d3d1`,physicalRadiusWorldAtOneToOne:22/30.07*2.8});let S=new V;S.position.set(22/30.07*38,0,0),a.add(S),this.registerMarkerAnchor({id:`marker_kuiper_belt`,label:`Kuiper Belt & Scattered Disk`,sublabel:`30–50 AU · Pluto & Icy Bodies`,node:S,layerBandId:`stellar_systems`,minLog:10.8,maxLog:14.8,targetLogMeters:12.95,colorCss:`#7dd3fc`,physicalRadiusWorldAtOneToOne:22/30.07*38});let C=this.isSoftwareGl?450:1600,w=new Float32Array(C*3),T=new Float32Array(C*3),E=new Float32Array(C),D=new Float32Array(C);for(let e=0;e<C;e++){let t=60+Q(e*7+1)**.85*80,n=Math.acos(2*Q(e*7+2)-1),r=Q(e*7+3)*Math.PI*2;w[e*3]=t*Math.sin(n)*Math.cos(r),w[e*3+1]=t*Math.cos(n),w[e*3+2]=t*Math.sin(n)*Math.sin(r);let i=t<90;q.setHex(i?0xcffafe:0xe0f2fe),T[e*3]=q.r,T[e*3+1]=q.g,T[e*3+2]=q.b,E[e]=.5+Q(e*7+4)*.9,D[e]=.35+Q(e*7+5)*.45}let O=new U;O.setAttribute(`position`,new I(w,3)),O.setAttribute(`color`,new I(T,3)),O.setAttribute(`aScale`,new I(E,1)),O.setAttribute(`aLuminosity`,new I(D,1)),this.solarOortPoints=new H(O,Re({baseSize:6.8,minPixelSize:1.2,maxPixelSize:4.8,diffractionStrength:0,opacity:.65})),t.add(this.solarOortPoints);let k=new V;return k.position.set(0,0,85),t.add(k),this.registerMarkerAnchor({id:`marker_oort_cloud`,label:`Oort Cometary Cloud`,sublabel:`2,000–100,000 AU · Spherical Reservoir`,node:k,layerBandId:`stellar_systems`,minLog:11.2,maxLog:15.2,targetLogMeters:12.95,colorCss:`#38bdf8`,physicalRadiusWorldAtOneToOne:85}),this.applySolarSystemRescaler(1),(e,t,r,i)=>{Math.abs(r-this.lastGammaApplied)>.002&&this.applySolarSystemRescaler(r);let a=n.find(e=>e.id===this.orbitTimeScaleId)||n[4],o=0;this.orbitTimeScaleId!==`paused`&&Number.isFinite(a.earthOrbitDurationSec)&&a.earthOrbitDurationSec>0&&(o=Math.PI*2/a.earthOrbitDurationSec);for(let t=0;t<this.solarPlanets.length;t++){let n=this.solarPlanets[t],a=Math.max(.2,n.semiMajorAu||1),s=o*a**-1.5;n.pivot.rotation.y+=s*e;let c=this.solarMapBlend01>.04;n.orbitLine.visible=i||r<.92||c;let l=n.orbitLine.material;if(l&&c){let e=n.orbitalPlanetId===this.focusedOrbitalPlanetId,t=n.orbitalPlanetId?e?.85:.56:.3;l.opacity=Math.max(l.opacity,t*this.solarMapBlend01)}}if(this.solarBeltPoints){let t=o*2.8**-1.5;this.solarBeltPoints.rotation.y+=t*e}if(this.solarOortPoints&&(this.solarOortPoints.rotation.y+=e*.003,this.solarOortPoints.rotation.x+=e*.0015),this.solarCoronaSprite){let e=this.solarCoronaSprite.material;e.opacity=F.clamp(.72+.14*F.clamp(this.fineStructureRatio,.55,2.2),.45,.98)}}}applySolarSystemRescaler(e){this.lastGammaApplied=e;let t=30.07,n=.00465047/t;22*n**(e*.92+.08);let r=e>=.995?22*n:22*n**e*.58;this.solarSunMesh&&this.solarSunMesh.scale.setScalar(Math.max(.0034,r)),this.solarCoronaSprite&&this.solarCoronaSprite.scale.setScalar(Math.max(2.6,r*5.2));for(let n=0;n<this.solarPlanets.length;n++){let r=this.solarPlanets[n],i=22*(r.semiMajorAu/t)**e,a=r.radiusAu/t,o=e>=.995?22*a:22*a**+e*.44;r.currentOrbitWorldR=i,r.bodyMesh.position.set(i*(1-r.eccentricity),0,0),r.bodyMesh.scale.setScalar(Math.max(1e-5,o)),r.hitProxyMesh.position.copy(r.bodyMesh.position);let s=r.orbitLine.geometry.attributes.position,c=s.array,l=r.baseOrbitPoints;for(let e=0;e<c.length;e+=3)c[e]=l[e]*i,c[e+1]=0,c[e+2]=l[e+2]*i;s.needsUpdate=!0}if(this.solarBeltPoints&&this.solarBeltBaseAu){let n=this.solarBeltPoints.geometry.attributes.position,r=n.array,i=this.solarBeltBaseAu.length/3;for(let n=0;n<i;n++){let i=this.solarBeltBaseAu[n*3],a=this.solarBeltBaseAu[n*3+1],o=this.solarBeltBaseAu[n*3+2],s=22*(i/t)**e;r[n*3]=Math.cos(a)*s,r[n*3+1]=s*o,r[n*3+2]=Math.sin(a)*s}n.needsUpdate=!0}this.solarOortPoints&&this.solarOortPoints.scale.setScalar(1**e)}populatePlanetarySystemLayer(e){let t=new N;t.rotation.x=.41,e.add(t),this.planetarySystemGroup=t;let n=new N;n.rotation.z=F.degToRad(5.14),t.add(n);let{line:r}=this.createOrbitHairline(ut,.055,9741240);n.add(r);let i=new N;n.add(i),this.planetaryMoonPivot=i;let a=Ze({sunDir:Z,baseColorHex:9741240,highlandColorHex:0xf1f5f9}),o=new L(new B(dt,this.isSoftwareGl?14:22,14),a);o.position.set(ut*.945,0,0),i.add(o),this.planetaryMoonMesh=o;let s=this.createSinglePointGlint(0xf1f5f9,13.5,.46);o.add(s);let c=new N;c.rotation.y=1.85,t.add(c),this.planetaryMinimoonPivot=c;let{line:l}=this.createOrbitHairline(5,.02,0xfacc15);t.add(l);let u=new L(new B(pt,this.isSoftwareGl?10:16,10),Ze({sunDir:Z,baseColorHex:0xfacc15,highlandColorHex:0xfef08a}));u.position.set(5,0,0),c.add(u);let d=this.createSinglePointGlint(0xfacc15,10.5,.36);u.add(d);let{line:f}=this.createOrbitHairline(21,0,3718648);t.add(f);let p=r.material,m=l.material,h=f.material,g=new V;return t.add(g),this.registerMarkerAnchor({id:`marker_capy_earth_globe`,label:`Earth (Forest Games)`,sublabel:`12,742 km · Blue Marble`,node:g,layerBandId:`planetary_system`,minLog:6.8,maxLog:10.5,targetLogMeters:ct,colorCss:`#38bdf8`,physicalRadiusWorldAtOneToOne:9*10**-1.75}),this.registerMarkerAnchor({id:`marker_capy_moon`,label:`Capy-Moon`,sublabel:`3,474 km · 384,400 km Orbit`,node:o,layerBandId:`planetary_system`,minLog:7.2,maxLog:10.5,targetLogMeters:7.85,colorCss:`#94a3b8`,physicalRadiusWorldAtOneToOne:dt}),this.registerMarkerAnchor({id:`marker_planetary_ring_plane`,label:`Ring Plane & Minimoon Yuzu-1`,sublabel:`Ice & Silicate Ring System`,node:u,layerBandId:`planetary_system`,minLog:7.4,maxLog:10.2,targetLogMeters:8.85,colorCss:`#facc15`,physicalRadiusWorldAtOneToOne:pt}),(e,t,n,a)=>{i.rotation.y+=e*.018,c.rotation.y+=e*.045,r.visible=!0,l.visible=!0,f.visible=a,p&&(p.opacity=a?.56:.28),m&&(m.opacity=a?.52:.24),h&&(h.opacity=.34)}}createCurvedSurfacePatchGeometry(e,t,n,r){let i=r+1,a=i*i,o=new Float32Array(a*3),s=new Float32Array(a*3),c=new Float32Array(a*3),l=new Float32Array(a*2),u=new j(0,1,0).cross(e);u.lengthSq()<1e-6&&u.set(1,0,0).cross(e),u.normalize();let d=new j().crossVectors(e,u).normalize(),f=Math.tan(n),p=new j,m=0,h=0;for(let n=0;n<i;n++){let a=n/r,g=(a*2-1)*f;for(let n=0;n<i;n++){let i=n/r,_=(i*2-1)*f;p.set(e.x,e.y,e.z).addScaledVector(u,_).addScaledVector(d,g).normalize(),o[m]=(p.x-e.x)*t,o[m+1]=(p.y-e.y)*t,o[m+2]=(p.z-e.z)*t,s[m]=p.x,s[m+1]=p.y,s[m+2]=p.z,c[m]=p.x,c[m+1]=p.y,c[m+2]=p.z,l[h]=i,l[h+1]=a,m+=3,h+=2}}let g=[];for(let e=0;e<r;e++)for(let t=0;t<r;t++){let n=e*i+t,r=n+1,a=n+i,o=a+1;g.push(n,r,a,r,o,a)}let _=new U;return _.setAttribute(`position`,new I(o,3)),_.setAttribute(`normal`,new I(s,3)),_.setAttribute(`aSphereDir`,new I(c,3)),_.setAttribute(`uv`,new I(l,2)),_.setIndex(g),_.computeBoundingSphere(),_}populatePlanetGlobeLayer(e){let t=new N;e.add(t),this.planetSurfaceAlignGroup=t;let n=new N;t.add(n),this.planetGlobeContainer=n;let r=Je(Z,{sanctuaryDir:xt,forestDir:wt,anchorEast:Tt,anchorSouth:Et});this.capysWorldPlanetTex&&this.syncNauvisPyramidUniformsOnMaterial(r,1),this.planetGlobeMat=r;let i=new L(new B(9,this.isSoftwareGl?32:96,this.isSoftwareGl?22:64),r);n.add(i),this.planetGlobeMesh=i;let a=Ye(Z,{sanctuaryDir:xt});this.planetCloudSphereMat=a;let o=new L(new B(9*1.005,this.isSoftwareGl?28:52,this.isSoftwareGl?18:34),a);n.add(o),this.planetCloudMesh=o;let s=Xe({sunDir:Z,rayleighColor:new W(.2,.6,1),intensity:1.85});s.polygonOffset=!0,s.polygonOffsetFactor=-2,s.polygonOffsetUnits=-2,this.planetRayleighMat=s,this.atmosphereRayleighMat=s;let c=new L(new B(9.162,this.isSoftwareGl?28:52,this.isSoftwareGl?18:34),s);n.add(c),this.planetRayleighMesh=c;let l=$e({innerRadius:14.85,outerRadius:9*2.85,planetRadius:9,sunDir:Z}),u=new L(new be(14.85,9*2.85,this.isSoftwareGl?36:64),l);u.rotation.x=Math.PI*.5,u.visible=this.pendingProceduralBiome?.ringSystemEnabled??!1,n.add(u),this.planetaryRingMesh=u;let d=this.createSinglePointGlint(this.capysWorldPlanetAvgColorHex??3718648,17.5,.72);d.visible=!1,n.add(d),this.planetOrbitalGlint=d;let f=new V;f.position.copy(xt).multiplyScalar(9),n.add(f),this.planetCapytorioPoint=f;let p=this.createSinglePointGlint(0xf59e0b,13.5,.42);p.position.copy(xt).multiplyScalar(9.018),n.add(p),this.planetCapytorioBeacon=p,this.registerMarkerAnchor({id:`marker_capytorio_continent`,label:`Capytorio Landing Zone`,sublabel:`Factory Sector · 22.5°N 42.0°E`,node:f,layerBandId:`planet`,minLog:4.8,maxLog:8.2,targetLogMeters:4.9,colorCss:`#f59e0b`,physicalRadiusWorldAtOneToOne:.15});let m=new V;m.position.copy(xt).multiplyScalar(9),n.add(m),this.planetForestPoint=m;let h=this.createSinglePointGlint(3462041,13.5,.42);h.position.copy(xt).multiplyScalar(9.018),n.add(h),this.planetForestBeacon=h,this.registerMarkerAnchor({id:`marker_sanctuary_landmass`,label:`Earth · Forest Games Sanctuary`,sublabel:`Blue Marble · 22.5°N 42.0°E`,node:m,layerBandId:`planet`,minLog:4.8,maxLog:8.2,targetLogMeters:4.9,colorCss:`#34d399`,physicalRadiusWorldAtOneToOne:.15});let g=new N;g.position.copy(xt).multiplyScalar(9),t.add(g),this.planetSurfaceAnchorGroup=g,this.planetLodMats=[];let _=this.isSoftwareGl?36:68,v=(e,t,n,r)=>{let i=Je(Z,{useSphereDirAttr:!0,sanctuaryDir:xt,forestDir:wt});this.focusedOrbitalPlanetId!==`earth`&&this.capysWorldPlanetTex&&(i.uniforms.uCapysWorldMap.value=this.capysWorldPlanetTex,i.uniforms.uCapysWorldBlend.value=1),i.polygonOffset=!0,i.polygonOffsetFactor=r,i.polygonOffsetUnits=r;let a=this.createCurvedSurfacePatchGeometry(xt,e,t,n),o=new L(a,i);return o.visible=!1,g.add(o),this.planetLodMats.push(i),o};this.planetLod1Mesh=v(9,.4,_,-1),this.planetLod2Mesh=v(9,.075,_,-2),this.planetLod3Mesh=v(9,.014,this.isSoftwareGl?32:64,-3),this.applyFocusedPlanetAtmosphereAndGlobeStyle(this.focusedOrbitalPlanetId),this.planetCloudPatchMeshes=[],this.planetCloudPatchMats=[],this.atmosphereCloudMats=[];let y=[1.005,1.01];for(let e=0;e<y.length;e++){let t=Ye(Z,{useSphereDirAttr:!0,sanctuaryDir:xt,doubleSide:!0}),n=this.createCurvedSurfacePatchGeometry(xt,9*y[e],.42,this.isSoftwareGl?24:44),r=new L(n,t);r.visible=!1,r.renderOrder=3+e,g.add(r),this.planetCloudPatchMeshes.push(r),this.planetCloudPatchMats.push(t),this.atmosphereCloudMats.push(t)}return e=>{u.visible&&(u.rotation.z+=e*.003)}}populateAtmosphereLayer(e){let t=new V;t.position.set(0,0,0),e.add(t),this.registerMarkerAnchor({id:`marker_sanctuary_archipelago`,label:`Capybara Forest Archipelago`,sublabel:`Atmospheric Entry · 6.3 m`,node:t,layerBandId:`atmosphere`,minLog:3.5,maxLog:6.5,targetLogMeters:.8,colorCss:`#34d399`,physicalRadiusWorldAtOneToOne:.001});let n=this.isSoftwareGl?14:22,r=new B(2.4,12,8),i=new R({color:0xffffff,emissive:0xe2e8f0,emissiveIntensity:.28,roughness:.95,transparent:!0,opacity:.58,depthWrite:!1}),a=new M(r,i,n*4),o=0;for(let e=0;e<n;e++){let t=e/n*Math.PI*2+Q(e*11+3)*.22,r=22+Q(e*17+5)*28,i=Math.cos(t)*r,s=Math.sin(t)*r,c=s>12&&Math.abs(i)<16?i>=0?i+16:i-16:i,l=1.8+Q(e*13+7)*5.2;for(let e=0;e<4;e++){let n=(e-1.5)*3.2+(Q(o*5+1)-.5)*1.8,r=(Q(o*9+2)-.5)*3,i=(e===1||e===2?.75:0)+(Q(o*3+4)-.5)*.6,u=(e===1||e===2?1.95:1.35)+Q(o*7+3)*.65,d=.44+Q(o*13+6)*.22;K.position.set(c+n,l+i,s+r),K.scale.set(u,d,u*.85),K.rotation.set(0,t,0),K.updateMatrix(),a.setMatrixAt(o++,K.matrix)}}return a.instanceMatrix.needsUpdate=!0,a.computeBoundingSphere(),e.add(a),e=>{a.rotation.y+=e*.004}}populateLandMassesLayer(e){let t=this.isSoftwareGl?32:48,n=[0,2.8,6.2,10.5,16,22.5,30,39,50,64],r=[],i=[],a=[],o=new W(4694856),s=new W(2651190),c=new W(2054445),l=new W(5397608),u=new W(0xdbeafe),d=new W;for(let e=0;e<n.length;e++){let f=n[e];for(let p=0;p<t;p++){let m=p/t*Math.PI*2,h=Math.cos(m)*f,g=Math.sin(m)*f,_=Math.sin(m*5+.6)*.45+Math.cos(m*9-1.2)*.32+Math.sin(m*3+f*.09)*.23,v=Math.exp(-(((m-.68)*2.4)**2)),y=-.8;if(f>9){let e=Math.min(1,(f-9)/38);y+=e*e*11.5*(.55+.55*Math.max(0,_))*(1-v*.72)}if(r.push(h,y,g),f<5.5?d.copy(o).lerp(s,f/5.5):y<3.6?d.copy(s).lerp(c,Math.min(1,(f-5.5)/22)):y<7.2?d.copy(c).lerp(l,Math.min(1,(y-3.6)/3.6)):d.copy(l).lerp(u,Math.min(1,(y-7.2)/3.2)),i.push(d.r,d.g,d.b),e<n.length-1){let n=(p+1)%t,r=e*t+p,i=e*t+n,o=(e+1)*t+p,s=(e+1)*t+n;a.push(r,i,o,i,s,o)}}}let f=new U;f.setAttribute(`position`,new he(r,3)),f.setAttribute(`color`,new he(i,3)),f.setIndex(a),f.computeVertexNormals();let p=new L(f,new R({vertexColors:!0,roughness:.9,metalness:0,side:2}));e.add(p);let m=this.isSoftwareGl?64:120,h=new Ee(1.15,1),g=new R({color:2520372,roughness:.88}),_=new M(h,g,m);for(let e=0;e<m;e++){let t=Q(e*19+3)*Math.PI*2,n=5.2+Q(e*23+7)**.82*20,r=Math.cos(t)*n,i=Math.sin(t)*n,a=n>9?Math.min(1,(n-9)/38):0,o=Math.sin(t*5+.6)*.45+Math.cos(t*9-1.2)*.32+Math.sin(t*3+n*.09)*.23,s=Math.exp(-(((t-.68)*2.4)**2)),c=-.75+a*a*11.5*(.55+.55*Math.max(0,o))*(1-s*.72),l=.85+Q(e*7+2)*1.15;K.position.set(r,c+.32*l,i),K.scale.set(l*1.2,l*.52,l*1.2),K.rotation.set(0,t,0),K.updateMatrix(),_.setMatrixAt(e,K.matrix),q.setHex(e%3==0?2984508:e%2==0?2256434:1725994),_.setColorAt(e,q)}_.instanceMatrix.needsUpdate=!0,_.instanceColor&&(_.instanceColor.needsUpdate=!0),_.computeBoundingSphere(),e.add(_);let v=[new j(38,-.58,30),new j(21,-.58,16.5),new j(9.5,-.58,6.8),new j(6.8,-.58,-1.8),new j(12.5,-.58,-14),new j(26,-.58,-32)],y=new Me(v),b=[],x=[];for(let e=0;e<=28;e++){let t=e/28,n=y.getPoint(t),r=y.getTangent(t),i=-r.z,a=r.x,o=1.65+Math.sin(t*Math.PI)*.85;if(b.push(n.x-i*o,n.y,n.z-a*o),b.push(n.x+i*o,n.y,n.z+a*o),e<28){let t=e*2;x.push(t,t+1,t+2,t+1,t+3,t+2)}}let S=new U;S.setAttribute(`position`,new he(b,3)),S.setIndex(x),S.computeVertexNormals();let C=new L(S,new R({color:3718648,emissive:223649,emissiveIntensity:.14,roughness:.2,metalness:.15,side:2}));e.add(C);let w=this.isSoftwareGl?10:16,T=new B(1.85,12,8),E=new R({color:0xffffff,emissive:0xe2e8f0,emissiveIntensity:.2,roughness:.95,transparent:!0,opacity:.48,depthWrite:!1}),D=new M(T,E,w*3);for(let e=0;e<w;e++){let t=e/w*Math.PI*2+Q(e*7+3)*.24,n=38+Q(e*11+5)*18,r=12.5+Q(e*13+7)*4.5,i=Math.cos(t)*n,a=Math.sin(t)*n;for(let n=0;n<3;n++){let o=e*3+n,s=(n-1)*3.1+(Q(o*5+1)-.5)*1.4,c=(Q(o*9+2)-.5)*2.2,l=(n===1?.65:0)+(Q(o*3+4)-.5)*.5,u=(n===1?1.85:1.35)+Q(o*17+3)*.55,d=.52+Q(o*13+6)*.22;K.position.set(i+s,r+l,a+c),K.scale.set(u,d,u*.85),K.rotation.set(0,t,0),K.updateMatrix(),D.setMatrixAt(o,K.matrix)}}return D.instanceMatrix.needsUpdate=!0,D.computeBoundingSphere(),e.add(D),e=>{D.rotation.y+=e*.006}}populateEcosystemsLayer(e){this.ecosystemMeadowMat=new R({color:2522425,roughness:.86}),this.ecosystemRiverMat=new R({color:3718648,emissive:223649,emissiveIntensity:.14,roughness:.2,metalness:.16,side:2});let t=this.isSoftwareGl?28:44,n=[0,3.5,7.5,13,21,32,46,62],r=[],i=[],a=[],o=new W(5023300),s=new W(2452530),c=new W(1789479),l=new W;for(let e=0;e<n.length;e++){let u=n[e];for(let d=0;d<t;d++){let f=d/t*Math.PI*2,p=Math.cos(f)*u,m=Math.sin(f)*u,h=u>18?(Math.sin(f*4+u*.08)*.5+.5)*Math.min(4.8,(u-18)*.11):0;if(r.push(p,h-.55,m),u<7.5?l.copy(o).lerp(s,u/7.5):l.copy(s).lerp(c,Math.min(1,(u-7.5)/36)),i.push(l.r,l.g,l.b),e<n.length-1){let n=(d+1)%t,r=e*t+d,i=e*t+n,o=(e+1)*t+d,s=(e+1)*t+n;a.push(r,i,o,i,s,o)}}}let u=new U;u.setAttribute(`position`,new he(r,3)),u.setAttribute(`color`,new he(i,3)),u.setIndex(a),u.computeVertexNormals();let d=new L(u,new R({vertexColors:!0,roughness:.9,side:2}));e.add(d);let f=[new j(24,-.45,22),new j(12.5,-.45,10.2),new j(6.2,-.45,3.8),new j(8.5,-.45,-5.5),new j(18,-.45,-20)],p=new Me(f),m=[],h=[];for(let e=0;e<=22;e++){let t=e/22,n=p.getPoint(t),r=p.getTangent(t),i=-r.z,a=r.x,o=1.45;if(m.push(n.x-i*o,n.y,n.z-a*o),m.push(n.x+i*o,n.y,n.z+a*o),e<22){let t=e*2;h.push(t,t+1,t+2,t+1,t+3,t+2)}}let g=new U;g.setAttribute(`position`,new he(m,3)),g.setIndex(h),g.computeVertexNormals(),e.add(new L(g,this.ecosystemRiverMat));let _=[new j(-14,-.46,20),new j(-4.5,-.46,8.2),new j(0,-.45,0),new j(-1.2,-.46,-12),new j(2.5,-.46,-24)],v=new Me(_),y=[],b=[];for(let e=0;e<=20;e++){let t=e/20,n=v.getPoint(t),r=v.getTangent(t),i=-r.z,a=r.x,o=.65;if(y.push(n.x-i*o,n.y,n.z-a*o),y.push(n.x+i*o,n.y,n.z+a*o),e<20){let t=e*2;b.push(t,t+1,t+2,t+1,t+3,t+2)}}let x=new U;x.setAttribute(`position`,new he(y,3)),x.setIndex(b),x.computeVertexNormals(),e.add(new L(x,new R({color:0xd6b87c,roughness:.92,side:2})));let S=new me(.18,.3,1.5,6),C=new R({color:7029286,roughness:.92}),w=new Ee(1.35,1),T=new xe(1.1,2.6,7),E=this.isSoftwareGl?68:140,D=this.isSoftwareGl?56:110,O=new M(S,C,E),k=new M(w,this.ecosystemMeadowMat,E),A=new M(S,C,D),ee=new M(T,this.ecosystemMeadowMat,D);for(let e=0;e<E;e++){let t=Q(e*17+1)*Math.PI*2,n=5.2+Q(e*19+3)**.85*32,r=Math.cos(t)*n,i=Math.sin(t)*n,a=r+(r>4.5&&r<16&&i>-4&&i<14?2.8:0),o=.72+Q(e*7+5)*.72,s=-.5+(n>18?Math.min(3,(n-18)*.06):0);K.position.set(a,s+.7*o,i),K.scale.set(o,o,o),K.rotation.set(0,t,0),K.updateMatrix(),O.setMatrixAt(e,K.matrix),K.position.set(a,s+2*o,i),K.scale.set(o*1.15,o*.86,o*1.15),K.updateMatrix(),k.setMatrixAt(e,K.matrix),q.setHex(e%4==0?5023300:e%3==0?3050300:2322226),k.setColorAt(e,q)}for(let e=0;e<D;e++){let t=Q(e*23+11)*Math.PI*2,n=8.5+Q(e*29+7)*36,r=Math.cos(t)*n,i=Math.sin(t)*n,a=.8+Q(e*13+4)*.75,o=-.5+(n>18?Math.min(3.5,(n-18)*.08):0);K.position.set(r,o+.65*a,i),K.scale.set(a*.9,a,a*.9),K.rotation.set(0,t,0),K.updateMatrix(),A.setMatrixAt(e,K.matrix),K.position.set(r,o+2.2*a,i),K.scale.set(a,a*1.15,a),K.updateMatrix(),ee.setMatrixAt(e,K.matrix),q.setHex(e%3==0?1467700:1988145),ee.setColorAt(e,q)}return O.instanceMatrix.needsUpdate=!0,k.instanceMatrix.needsUpdate=!0,A.instanceMatrix.needsUpdate=!0,ee.instanceMatrix.needsUpdate=!0,k.instanceColor&&(k.instanceColor.needsUpdate=!0),ee.instanceColor&&(ee.instanceColor.needsUpdate=!0),O.computeBoundingSphere(),k.computeBoundingSphere(),A.computeBoundingSphere(),ee.computeBoundingSphere(),e.add(O,k,A,ee),()=>{}}populateForestCanopyMotesLayer(e,t){let n=new N;n.position.y=-.82,e.add(n);let r=new L(new ye(21.5,36),new R({color:3897922,roughness:.92,metalness:0}));r.rotation.x=-Math.PI/2,r.position.y=-.02,n.add(r);let i=new L(new be(18.5,46,40),new R({color:2383154,roughness:.95,metalness:0}));i.rotation.x=-Math.PI/2,i.position.y=-.05,n.add(i);let a=new me(.42,.72,1,7),o=new R({color:7029286,roughness:.94}),s=new Ee(2.35,1),c=new xe(1.9,4.4,7),l=new R({color:2785079,roughness:.84}),u=this.isSoftwareGl?24:44,d=this.isSoftwareGl?18:34,f=new M(a,o,u),p=new M(s,l,u),m=new M(a,o,d),h=new M(c,l,d);for(let e=0;e<u;e++){let t=e/u*Math.PI*2+Q(e*11+3)*.25,n=16.5+Q(e*17+5)*24,r=Math.cos(t)*n,i=Math.sin(t)*n,a=i>2.5&&Math.abs(r)<14.5?r>=0?r+14.5:r-14.5:r,o=.85+Q(e*7+2)*.55,s=6.2*o;K.position.set(a,s*.5,i),K.scale.set(o,s,o),K.rotation.set(0,t,0),K.updateMatrix(),f.setMatrixAt(e,K.matrix),K.position.set(a,s+.65*o,i),K.scale.set(o*1.15,o*.78,o*1.15),K.updateMatrix(),p.setMatrixAt(e,K.matrix),q.setHex(e%3==0?3905090:e%2==0?2520372:1924651),p.setColorAt(e,q)}for(let e=0;e<d;e++){let t=e/d*Math.PI*2+Q(e*23+7)*.3,n=19+Q(e*29+11)*26,r=Math.cos(t)*n,i=Math.sin(t)*n,a=i>2.5&&Math.abs(r)<15.5?r>=0?r+15.5:r-15.5:r,o=.9+Q(e*13+4)*.65,s=5.4*o;K.position.set(a,s*.5,i),K.scale.set(o*.85,s,o*.85),K.rotation.set(0,t,0),K.updateMatrix(),m.setMatrixAt(e,K.matrix),K.position.set(a,s+1.4*o,i),K.scale.set(o,o*1.15,o),K.updateMatrix(),h.setMatrixAt(e,K.matrix),q.setHex(e%2==0?1467700:1988145),h.setColorAt(e,q)}f.instanceMatrix.needsUpdate=!0,p.instanceMatrix.needsUpdate=!0,m.instanceMatrix.needsUpdate=!0,h.instanceMatrix.needsUpdate=!0,p.instanceColor&&(p.instanceColor.needsUpdate=!0),h.instanceColor&&(h.instanceColor.needsUpdate=!0),f.computeBoundingSphere(),p.computeBoundingSphere(),m.computeBoundingSphere(),h.computeBoundingSphere(),n.add(f,p,m,h);let g=this.isSoftwareGl?28:64,_=new Float32Array(g*3);for(let e=0;e<g;e++)_[e*3]=(Q(e*3+1)-.5)*18,_[e*3+1]=Q(e*3+2)*6.5,_[e*3+2]=(Q(e*3+3)-.5)*18;let v=new U;v.setAttribute(`position`,new I(_,3));let y=new H(v,new De({map:t,color:0xfef08a,size:.32,opacity:.55,blending:2,depthWrite:!1}));return n.add(y),e=>{y.rotation.y+=e*.06}}populateLeafAndFurMicroLayer(e,t,n){let r=!1;return Ie(async()=>{let{buildForestMicroDiorama:e}=await import(`./ForestMicroDioramaBuilder-CrVRMhwz.js`);return{buildForestMicroDiorama:e}},__vite__mapDeps([0,1,2,3]),import.meta.url).then(({buildForestMicroDiorama:i})=>{if(r||this.disposed||!t.parent)return;r=!0;let a=i(t,n,this.isSoftwareGl,this.activeForestSpecimenId);this.forestDiorama=a,e.materials=this.collectLayerMaterials(t),a.setActiveSpecimen(this.activeForestSpecimenId)}).catch(()=>{}),(e,t)=>{this.forestDiorama?.tick(e,t)}}populateBiologicalCellsLayer(e){let t=new R({color:1096065,emissive:413243,emissiveIntensity:.42,roughness:.32,opacity:.55}),n=5.6,r=[[0,0],[9.9,0],[-9.9,0],[4.95,8.55],[-4.95,8.55],[4.95,-8.55],[-4.95,-8.55]];for(let i=0;i<r.length;i++){let[a,o]=r[i],s=new L(new me(n,n,3.8,6,1,!0),t);s.position.set(a,0,o),e.add(s)}let i=new R({color:8490232,emissive:4405450,emissiveIntensity:.55,roughness:.28,transparent:!0}),a=new L(new B(2.2,24,24),i);this.cellNucleusMesh=a,this.cellNucleusMat=i,e.add(a);let o=new N,s=new R({color:2278750,emissive:1332013,emissiveIntensity:.48,roughness:.28});for(let e=0;e<16;e++){let t=e/16*Math.PI*2,n=new L(new B(.56,14,14),s);n.scale.set(1.55,.58,.95),n.position.set(Math.cos(t)*3.9,Math.sin(t*2)*.45,Math.sin(t)*3.9),n.rotation.y=-t,o.add(n)}return e.add(o),e.rotation.x=.58,this.registerMarkerAnchor({id:`marker_cell_dna_chromatin`,label:`Chromatin DNA Helix`,sublabel:`3.4 nm Pitch · Inside Nucleus`,node:a,layerBandId:`biological_cells`,minLog:-8,maxLog:-3.6,targetLogMeters:-8.47,colorCss:`#2dd4bf`,physicalRadiusWorldAtOneToOne:.002}),e=>{o.rotation.y+=e*.3}}ensureChromatinBridgeBuilt(){if(this.chromatinBridgeGroup)return;let e=new N;e.name=`scale_bridge_chromatin_nucleosome`,e.visible=!1,e.matrixWorldAutoUpdate=!1,e.rotation.z=.24,v(e),this.rootGroup.add(e),this.chromatinBridgeGroup=e,this.chromatinBridgeMats.length=0,this.glowCoolTex||(this.glowCoolTex=this.createSoftRadialTexture(`rgba(235,248,255,1)`,`rgba(56,189,248,0.38)`),this.glowCoolTex.userData.sharedAsset=!0);let t=this.glowCoolTex,n=new z({map:t,color:3718648,opacity:.42,transparent:!0,blending:2,depthWrite:!1}),r=new ue(n);r.scale.setScalar(24),e.add(r),this.chromatinBridgeMats.push({mat:n,baseOpacity:.42,defaultDepthWrite:!1});let i=this.isSoftwareGl?28:44,a=new me(.72,.72,.48,12),o=new R({color:6514417,emissive:3616931,emissiveIntensity:.52,roughness:.28,transparent:!0,opacity:.96}),s=new M(a,o,i),c=[];for(let e=0;e<i;e++){let t=e/(i-1),n=t*Math.PI*2*4.5,r=(t-.5)*26,a=5.4*(.88+.14*Math.sin(t*Math.PI*3)),o=Math.cos(n)*a,l=Math.sin(n)*a;c.push(new j(o,r,l)),K.position.set(o,r,l),K.rotation.set(.35,-n,Math.PI*.5+.22),K.scale.setScalar(.92+.16*Math.sin(e*1.7)),K.updateMatrix(),s.setMatrixAt(e,K.matrix),q.setHex(e%3==0?8490232:e%2==0?3718648:3003583),s.setColorAt(e,q)}s.instanceMatrix.needsUpdate=!0,s.instanceColor&&(s.instanceColor.needsUpdate=!0),s.computeBoundingSphere(),e.add(s),this.chromatinBridgeMats.push({mat:o,baseOpacity:.96,defaultDepthWrite:!0});let l=new Me(c),u=new ge(l,this.isSoftwareGl?64:112,.2,8,!1),d=new R({color:3003583,emissive:889992,emissiveIntensity:.62,roughness:.24,transparent:!0,opacity:.92}),f=new L(u,d);e.add(f),this.chromatinBridgeMats.push({mat:d,baseOpacity:.92,defaultDepthWrite:!0})}populateDnaHelixLayer(e,t){let n=new N;n.rotation.z=.28,e.add(n);let r=new ue(new z({map:t,color:3003583,opacity:.44,blending:2,depthWrite:!1}));r.scale.setScalar(26),e.add(r);let i=this.isSoftwareGl?28:44,a=5.4,o=new R({color:3718648,emissive:223649,emissiveIntensity:.45,roughness:.24,transparent:!0}),s=new R({color:0xf472b6,emissive:0x9d174d,emissiveIntensity:.45,roughness:.24,transparent:!0}),c=[3462041,0xfbbf24,6333946,0xf43f5e].map(e=>new R({color:e,emissive:e,emissiveIntensity:.34,roughness:.32,transparent:!0})),l=new B(.72,12,12),u=new me(.22,.22,a*.92,8);for(let e=0;e<i;e++){let t=(e/(i-1)-.5)*38,r=Math.PI*2/10.5*e,d=r+2.42,f=Math.cos(r)*a,p=Math.sin(r)*a,m=Math.cos(d)*a,h=Math.sin(d)*a,g=new L(l,o);g.position.set(f,t,p);let _=new L(l,s);_.position.set(m,t,h),n.add(g,_),J.set(m-f,0,h-p);let v=J.length();J.normalize();let y=new L(u,c[e%4]);y.position.set(f+J.x*v*.25,t,p+J.z*v*.25),y.quaternion.setFromUnitVectors(vt,J),y.scale.set(1,v*.48/(a*.92),1);let b=new L(u,c[(e+2)%4]);b.position.set(f+J.x*v*.75,t,p+J.z*v*.75),b.quaternion.copy(y.quaternion),b.scale.copy(y.scale),n.add(y,b)}return e=>{n.rotation.y+=e*.42}}populateAtomicOrbitalsLayer(e,t){this.atomicNuclearClusterGroup=new N;let n=new L(new B(1,16,16),new Ae({color:0xfb7185}));this.atomicNuclearClusterGroup.add(n),e.add(this.atomicNuclearClusterGroup);let r=this.createSinglePointGlint(0xf43f5e,11,.45);e.add(r);let i=new V;e.add(i),this.registerMarkerAnchor({id:`marker_c12_nucleus`,label:`Carbon-12 Nucleus`,sublabel:`5.4 fm · 1/63,000 of Atom`,node:i,layerBandId:`atomic_orbitals`,minLog:-13.8,maxLog:-9,targetLogMeters:-14.27,colorCss:`#f43f5e`,physicalRadiusWorldAtOneToOne:3e-4});let a=this.isSoftwareGl?1100:3800,o=new Float32Array(a*3),s=new Float32Array(a*3),c=new Float32Array(a),l=new Float32Array(a);for(let e=0;e<a;e++){let t=e%6,n=0,r=0,i=0;if(t<2){let t=Q(e*5+1)**.65*3.8,a=Math.acos(2*Q(e*5+2)-1),o=Q(e*5+3)*Math.PI*2;n=t*Math.sin(a)*Math.cos(o),r=t*Math.cos(a),i=t*Math.sin(a)*Math.sin(o),q.setRGB(.95,.88,.55)}else{let t=e%3,a=Q(e*5+4)<.5?-1:1,o=4.2+Q(e*5+1)**.75*14.2,s=(1.2+o*.28)*(Q(e*5+2)+Q(e*5+3)-1),c=(1.2+o*.28)*(Q(e*7+1)+Q(e*7+2)-1);t===0?(n=a*o,r=s,i=c,q.setRGB(.22,.74,.98)):t===1?(n=s,r=a*o,i=c,q.setRGB(.5,.55,.98)):(n=s,r=c,i=a*o,q.setRGB(.18,.84,.75))}o[e*3]=n,o[e*3+1]=r,o[e*3+2]=i,s[e*3]=q.r,s[e*3+1]=q.g,s[e*3+2]=q.b,c[e]=.85+Q(e*3+3)*1.1,l[e]=.35+Q(e*3+4)*.45}let u=new U;u.setAttribute(`position`,new I(o,3)),u.setAttribute(`color`,new I(s,3)),u.setAttribute(`aScale`,new I(c,1)),u.setAttribute(`aLuminosity`,new I(l,1)),this.atomicCloudPoints=new H(u,Re({baseSize:22,maxPixelSize:28,diffractionStrength:0,opacity:.9})),e.add(this.atomicCloudPoints);let d=new ue(new z({map:t,color:3718648,opacity:.52,blending:2,depthWrite:!1}));return d.scale.setScalar(30),this.atomicOrbitalsWaveHalo=d,e.add(d),this.electronMarkers=[],(t,n,r)=>{let i=F.clamp(this.fineStructureRatio,.55,2.3),a=F.clamp(1/i,.45,2.2);if(e.rotation.y+=t*.14*i,this.atomicCloudPoints&&this.atomicCloudPoints.scale.setScalar(a),d.scale.setScalar(26*a),this.atomicNuclearClusterGroup){let e=19*(1/62963)**r;this.atomicNuclearClusterGroup.scale.setScalar(Math.max(3e-4,e))}}}populateAtomicNucleusLayer(e,t){let n=new R({color:0xf43f5e,emissive:0x9f1239,emissiveIntensity:.62,roughness:.18,metalness:.12}),r=new R({color:3718648,emissive:481669,emissiveIntensity:.62,roughness:.18,metalness:.12}),i=new B(2.65,this.isSoftwareGl?18:28,20),a=(1+Math.sqrt(5))/2,o=[[0,1,a],[0,-1,a],[0,1,-a],[0,-1,-a],[1,a,0],[-1,a,0],[1,-a,0],[-1,-a,0],[a,0,1],[-a,0,1],[a,0,-1],[-a,0,-1]];this.nucleonMeshes=[];for(let t=0;t<o.length;t++){let a=new j(o[t][0],o[t][1],o[t][2]).multiplyScalar(2.52),s=new L(i,t%2==0?n:r);s.position.copy(a),e.add(s),this.nucleonMeshes.push({mesh:s,basePos:a,phase:t*.85})}let s=new ue(new z({map:t,color:0xfb7185,opacity:.45,blending:2,depthWrite:!1}));s.scale.setScalar(20),e.add(s);let c=new V;return e.add(c),this.registerMarkerAnchor({id:`marker_valence_quarks`,label:`u-u-d Valence Quarks`,sublabel:`10^-18 m · QCD Confinement`,node:c,layerBandId:`atomic_nucleus`,minLog:-17.5,maxLog:-13.8,targetLogMeters:-18,colorCss:`#c084fc`,physicalRadiusWorldAtOneToOne:.004}),(t,n)=>{e.rotation.y+=t*.32;for(let e=0;e<this.nucleonMeshes.length;e++){let t=this.nucleonMeshes[e],r=1+Math.sin(n*9+t.phase)*.06;t.mesh.position.copy(t.basePos).multiplyScalar(r)}}}populateQuarksGluonsLayer(e,t){let n=this.createSinglePointGlint(0xc084fc,16,.55);e.add(n);let r=new L(new B(14,32,24),Xe({sunDir:Z,rayleighColor:new W(.55,.36,.96),intensity:.95}));e.add(r);let i=[{angle:0,hex:0xf43f5e},{angle:Math.PI*2/3,hex:2278750},{angle:Math.PI*4/3,hex:3718648}],a=Ue(.85);this.quarkMeshes=[];for(let n=0;n<i.length;n++){let r=i[n],o=new j(Math.cos(r.angle)*7.8,Math.sin(r.angle)*7.8,0),s=new L(new B(1.15,20,20),new Ae({color:0xffffff}));s.position.copy(o);let c=new ue(new z({map:t,color:r.hex,opacity:.92,blending:2,depthWrite:!1}));c.scale.setScalar(8.2),s.add(c),e.add(s);let l=new L(new Ce(1.6,1,1,10),a);e.add(l),this.quarkMeshes.push({mesh:s,basePos:o,tube:l,phase:n*2.1})}return(t,n)=>{e.rotation.z+=t*.25,e.rotation.y+=t*.2;for(let e=0;e<this.quarkMeshes.length;e++){let t=this.quarkMeshes[e];t.mesh.position.set(t.basePos.x+Math.sin(n*6+t.phase)*1.1,t.basePos.y+Math.cos(n*5.4+t.phase)*1.1,Math.sin(n*6.8+t.phase)*1.2);let r=t.mesh.position.length();t.tube.position.copy(t.mesh.position).multiplyScalar(.5),J.copy(t.mesh.position).normalize(),t.tube.quaternion.setFromUnitVectors(vt,J),t.tube.scale.set(1+Math.sin(n*12+t.phase)*.2,r,1)}}}populateSingleElectronLayer(e,t){let n=this.createSinglePointGlint(0xe0f2fe,28,.92);e.add(n);let r=new ue(new z({map:t,color:2282478,opacity:.52,blending:2,depthWrite:!1}));r.scale.setScalar(13),this.singleElectronHalo=r,e.add(r);let i=this.isSoftwareGl?600:2200,a=new Float32Array(i*3),o=new Float32Array(i*3),s=new Float32Array(i),c=new Float32Array(i);for(let e=0;e<i;e++){let t=e/i*Math.PI*2,n=Q(e*5+1)*Math.PI*2,r=2.4*Q(e*5+2)**.6,l=7.2;a[e*3]=(l+r*Math.cos(n))*Math.cos(t),a[e*3+1]=r*Math.sin(n)*1.4,a[e*3+2]=(l+r*Math.cos(n))*Math.sin(t),q.setHSL(.52+.08*Math.sin(t*2),.92,.68),o[e*3]=q.r,o[e*3+1]=q.g,o[e*3+2]=q.b,s[e]=.75+Q(e*5+3)*1.1,c[e]=.55}let l=new U;l.setAttribute(`position`,new I(a,3)),l.setAttribute(`color`,new I(o,3)),l.setAttribute(`aScale`,new I(s,1)),l.setAttribute(`aLuminosity`,new I(c,1));let u=new H(l,Re({baseSize:16,maxPixelSize:24,diffractionStrength:0,opacity:.92}));return u.rotation.x=.35,this.singleElectronTorus=u,e.add(u),(e,t)=>{let n=F.clamp(this.fineStructureRatio,.55,2.3),i=F.clamp(1/Math.sqrt(n),.72,1.35);u.scale.setScalar(i),u.rotation.y+=e*1.4*n,r.scale.setScalar((10.5+Math.sin(t*5*n)*.8)*i)}}populateSinglePhotonLayer(e,t){let n=this.isSoftwareGl?64:128;this.photonElectricPositions=new Float32Array(n*3),this.photonMagneticPositions=new Float32Array(n*3);let r=new U;r.setAttribute(`position`,new I(this.photonElectricPositions,3));let i=new U;i.setAttribute(`position`,new I(this.photonMagneticPositions,3)),this.photonElectricLine=new Se(r,new _e({color:0xfde047,transparent:!0,opacity:.95,blending:2})),this.photonMagneticLine=new Se(i,new _e({color:3718648,transparent:!0,opacity:.95,blending:2})),e.add(this.photonElectricLine,this.photonMagneticLine),this.photonVectorGroup=new N;let a=new me(.08,.08,1,6),o=new Ae({color:0xfef08a,transparent:!0,opacity:.88,blending:2,depthWrite:!1}),s=new Ae({color:3718648,transparent:!0,opacity:.88,blending:2,depthWrite:!1});for(let e=0;e<28;e++){let t=e/27-.5,n=t*28,r=new L(a,o);r.position.set(n,0,0),r.userData.barNormX=t,r.userData.isElectric=!0;let i=new L(a,s);i.position.set(n,0,0),i.rotation.x=Math.PI/2,i.userData.barNormX=t,i.userData.isElectric=!1,this.photonVectorGroup.add(r,i)}e.add(this.photonVectorGroup);let c=this.createSinglePointGlint(0xfef08a,24,.65);e.add(c);let l=new ue(new z({map:t,color:0xfef9c3,transparent:!0,opacity:.92,blending:2,depthWrite:!1}));return l.scale.setScalar(12),this.singlePhotonCore=l,e.add(l),e.rotation.y=-.35,e.rotation.x=.22,this.updatePhotonWavePacket(0),(e,t)=>{this.updatePhotonWavePacket(t)}}updatePhotonWavePacket(e){if(!this.photonElectricPositions||!this.photonMagneticPositions||!this.photonElectricLine||!this.photonMagneticLine)return;let t=this.photonElectricPositions.length/3,n=F.clamp(this.fineStructureRatio,.55,2.3),r=26*F.clamp(.75+.25*n,.65,1.65),i=F.clamp(.82+.18*n,.7,1.35),a=-e*(8.5*(.8+.2*n));for(let e=0;e<t;e++){let n=e/(t-1)-.5,o=n*30,s=Math.exp(-n*n*14)*7.8*i,c=Math.sin(n*r+a)*s;this.photonElectricPositions[e*3]=o,this.photonElectricPositions[e*3+1]=c,this.photonElectricPositions[e*3+2]=0,this.photonMagneticPositions[e*3]=o,this.photonMagneticPositions[e*3+1]=0,this.photonMagneticPositions[e*3+2]=c}if(this.photonElectricLine.geometry.attributes.position.needsUpdate=!0,this.photonMagneticLine.geometry.attributes.position.needsUpdate=!0,this.photonVectorGroup){let e=this.photonVectorGroup.children;for(let t=0;t<e.length;t++){let n=e[t],o=n.userData.barNormX,s=Math.exp(-o*o*14)*7.8*i,c=Math.sin(o*r+a)*s,l=Math.max(.05,Math.abs(c));n.userData.isElectric?(n.position.y=c*.5,n.scale.set(1,l,1)):(n.position.z=c*.5,n.scale.set(1,l,1))}}}populatePlanckQuantumFoamLayer(e,t){let n=this.isSoftwareGl?20:36,r=new Ce(36,36,n,n);r.rotateX(-Math.PI/2),this.planckFoamGridGeo=r;let i=r.attributes.position.count;this.planckFoamBaseZ=new Float32Array(i*2);let a=new Float32Array(i*3);for(let e=0;e<i;e++){let t=r.attributes.position.getX(e),n=r.attributes.position.getZ(e);this.planckFoamBaseZ[e*2]=t,this.planckFoamBaseZ[e*2+1]=n;let i=1-$(7,17.5,Math.hypot(t,n));a[e*3]=.52*i,a[e*3+1]=.56*i,a[e*3+2]=+i}r.setAttribute(`color`,new I(a,3));let o=new L(r,new Ae({vertexColors:!0,wireframe:!0,transparent:!0,opacity:.52,blending:2,depthWrite:!1}));o.position.y=-2.2,e.add(o);let s=this.createSinglePointGlint(0xe879f9,20,.55);e.add(s);let c=new ue(new z({map:t,color:0xe0f2fe,transparent:!0,opacity:.88,blending:2,depthWrite:!1}));return c.scale.setScalar(9.5),e.add(c),(e,t)=>{if(!this.planckFoamGridGeo||!this.planckFoamBaseZ)return;let n=this.planckFoamGridGeo.attributes.position;for(let e=0;e<n.count;e++){let r=this.planckFoamBaseZ[e*2],i=this.planckFoamBaseZ[e*2+1],a=Math.sin(r*.55+t*4.2)*Math.cos(i*.55-t*3.7)*2.4+Math.sin((r+i)*.9+t*6.5)*.95;n.setY(e,a)}n.needsUpdate=!0}}buildWoodlandCapybaraGrove(){let e=new R({color:6044193,roughness:.9}),t=new R({color:1467700,roughness:.8}),n=[];for(let e=0;e<18;e++){let t=e/18*Math.PI*2+.19;if(Math.abs(Math.sin(t*2))>.84)continue;let r=27.5+e%3*1.9;n.push({x:Math.cos(t)*r,z:Math.sin(t)*r,s:.85+e%3*.22})}let r=new M(new me(.28,.42,2.6,7),e,n.length);r.userData.ignoreCameraFade=!0;let i=new M(new xe(1.65,2.4,8),t,n.length*3);i.userData.ignoreCameraFade=!0;for(let e=0;e<n.length;e++){let t=n[e];K.position.set(t.x,1.3*t.s,t.z),K.rotation.set(0,e*.7,0),K.scale.setScalar(t.s),K.updateMatrix(),r.setMatrixAt(e,K.matrix);for(let n=0;n<3;n++){let r=t.s*(1-n*.22);K.position.set(t.x,(2.3+n*1.35)*t.s,t.z),K.scale.set(r,t.s,r),K.updateMatrix(),i.setMatrixAt(e*3+n,K.matrix)}}r.instanceMatrix.needsUpdate=!0,i.instanceMatrix.needsUpdate=!0,r.computeBoundingSphere(),i.computeBoundingSphere(),this.forestGroveGroup.add(r,i);let a=[{x:4.8,z:4.6,scale:.92,hat:`flower`,skin:`classic`,radius:1.1,speed:.55},{x:6.1,z:5.5,scale:.58,hat:`yuzu`,skin:`golden`,radius:.85,speed:.82},{x:-4.6,z:5.8,scale:.88,hat:`yuzu`,skin:`cocoa`,radius:1,speed:.48},{x:10.2,z:-6.2,scale:.95,hat:`none`,skin:`classic`,radius:1.25,speed:.52},{x:-6.2,z:-5.4,scale:.64,hat:`flower`,skin:`sakura`,radius:.9,speed:.74}];for(let e=0;e<a.length;e++){let t=a[e],n=C.createCapybara(t.hat,t.scale,t.skin,[],0);n.traverse(e=>{e.userData.ignoreCameraFade=!0}),n.position.set(t.x,0,t.z),this.forestGroveGroup.add(n),this.woodlandCapys.push({capy:n,anchorX:t.x,anchorZ:t.z,orbitRadius:t.radius,speed:t.speed,phase:e*1.35})}}woodlandElapsed=0;tickWoodlandCapys(e){if(!(!Number.isFinite(e)||e<=0)){this.woodlandElapsed+=e;for(let e=0;e<this.woodlandCapys.length;e++){let t=this.woodlandCapys[e],n=this.woodlandElapsed*t.speed+t.phase,r=t.anchorX+Math.cos(n)*t.orbitRadius,i=t.anchorZ+Math.sin(n)*t.orbitRadius,a=r-t.capy.position.x,o=i-t.capy.position.z;t.capy.position.x=r,t.capy.position.z=i,Math.abs(a)+Math.abs(o)>1e-4&&(t.capy.rotation.y=Math.atan2(a,o)),t.capy.position.y=Math.abs(Math.sin(n*3.2))*.04}}}updateForLogScale(t,n,r,i,o,c=1,l=!1,u=`natural`,p=!1,m=!1,g=`capytorio`,v=!1){this.ensureLayersBuilt(),this.spacePlatformModeActive&&this.resetSpacePlatformModeOverrides(),this.elapsed+=n;let x=typeof v==`number`?F.clamp(v,0,1):+!!v,S=F.clamp(c,.28,1),C=u===`hubble`?.92:.18;this.rootGroup.visible=!0,this.rootGroup.matrixWorldAutoUpdate=!0,this.rootGroup.position.copy(i);let T=O(rt,t),E=T.starSkyAlpha,D=T.quantumFieldAlpha;T.backdropVisible?(this.celestialBackdropGroup.visible=!0,this.celestialBackdropGroup.matrixWorldAutoUpdate=!0,this.celestialBackdropGroup.position.copy(i),x<=.001&&this.backdropScaleApplied!==1&&this.resetCelestialBackdropScale(),this.celestialStarPoints&&this.celestialStarMat&&(this.celestialStarPoints.visible=E>.01,this.celestialStarMat.opacity=E),this.quantumFieldPoints&&this.quantumFieldMat&&(this.quantumFieldPoints.visible=D>.01,this.quantumFieldMat.opacity=D,this.quantumFieldPoints.rotation.y+=n*.035)):(this.celestialBackdropGroup.visible=!1,this.celestialBackdropGroup.matrixWorldAutoUpdate=!1);let k=ie(it,t,nt);if(k.mode===`above`)o.setHex(this.layers[0].spec.skyHex);else if(k.mode===`below`)o.setHex(this.layers[this.layers.length-1].spec.skyHex);else{let e=this.layers[k.upperIdx].spec,t=this.layers[k.lowerIdx].spec;q.setHex(e.skyHex),ht.setHex(t.skyHex),o.copy(q).lerp(ht,k.smoothFrac)}let A=this.layers[0],ee=1/0;for(let i=0;i<this.layers.length;i++){let o=this.layers[i],c=o.spec.logMeters,u=Math.abs(c-t);u<ee&&(ee=u,A=o);let d=o.spec.id,f=d===`multiverse`,g=d===`galaxy`,v=d===`planet`,T=d===`biological_cells`,E=w(at,d,c,t,S,r,this.focusedOrbitalPlanetId,m,p);if(!E.visible){o.group.visible&&(o.group.visible=!1),o.group.matrixWorldAutoUpdate=!1;continue}let D=E.scaledDelta,O=E.alpha;o.populated||this.populateScaleLayer(o),o.group.visible=!0,o.group.matrixWorldAutoUpdate=!0,o.group.scale.setScalar(E.visualScale);let k=this.pendingProceduralBiome?.cloudDensity===void 0?1:this.pendingProceduralBiome.cloudDensity;for(let e=0;e<o.materials.length;e++){let t=o.materials[e];if(v){t.shaderTimeUniform&&(t.shaderTimeUniform.value=this.elapsed),t.shaderHubbleUniform&&(t.shaderHubbleUniform.value=C);continue}let n=this.atmosphereCloudMats.includes(t.mat),r=Math.min(1,t.baseOpacity*O*(n?k:1));t.shaderOpacityUniform?t.shaderOpacityUniform.value=r:t.mat.opacity=r,t.shaderTimeUniform&&(t.shaderTimeUniform.value=this.elapsed),t.shaderHubbleUniform&&(t.shaderHubbleUniform.value=C),t.mat.depthWrite=O>.14&&t.defaultDepthWrite}if(T&&this.cellNucleusMesh&&this.cellNucleusMat){let e=O*s(t);this.cellNucleusMesh.visible=e>.01,this.cellNucleusMat.opacity=e,this.cellNucleusMat.depthWrite=e>.14}if(f&&this.multiverseHomeBubbleMesh&&this.multiverseHomeBubbleMat){let e=O*$(29.15,29.75,t);this.multiverseHomeBubbleMesh.visible=e>.01,this.multiverseHomeBubbleMat.uniforms?.uOpacity?this.multiverseHomeBubbleMat.uniforms.uOpacity.value=.94*e:this.multiverseHomeBubbleMat.opacity=.94*e}if(o.spec.id===`stellar_systems`&&(this.solarMapBlend01=a(t)),o.tickFn&&o.tickFn(n,this.elapsed,S,l),g&&this.spiralGalaxySpinGroup){let e=b(t);this.lastGalaxyFocusBlend=e.galaxyFocusBlend;let n=this.spiralGalaxySpinGroup.rotation.y,r=Math.cos(n),i=Math.sin(n),a=e.armOffsetX*r+e.armOffsetZ*i,o=-e.armOffsetX*i+e.armOffsetZ*r;this.spiralGalaxySpinGroup.position.set(a,e.armOffsetY,o);let s=O*$(17.95,19.45,t);if(this.spiralGalaxyDiscMesh&&this.spiralGalaxyDiscMat&&(this.spiralGalaxyDiscMesh.visible=s>.01,this.spiralGalaxyDiscMat.uniforms?.uOpacity&&(this.spiralGalaxyDiscMat.uniforms.uOpacity.value=.95*s)),this.spiralGalaxyBulgeHalo){let e=this.spiralGalaxyBulgeHalo.material,n=s*$(18.6,20.2,t);e.opacity=.36*n,this.spiralGalaxyBulgeHalo.visible=n>.01}let c=F.lerp(.34,1,$(20.85,19.55,t)),l=$(17.7,18.85,t);for(let e=0;e<this.spiralGalaxyArmRibbons.length;e++){let t=this.spiralGalaxyArmRibbons[e],n=.62*O*c*l;t.visible=n>.008;let r=t.material;r.uniforms?.uOpacity&&(r.uniforms.uOpacity.value=n)}}if(o.spec.id===`stellar_systems`&&this.solarEclipticGroup&&this.capyEarthPlanet){this.solarFocusContainer&&(this.solarFocusContainer.rotation.x=.34*(1-this.solarMapBlend01));let e=0,n=this.solarPlanetsByOrbitalId.get(this.focusedOrbitalPlanetId)??this.capyEarthPlanet;if(t>=3.2&&t<=14.5){let r=this.solarFocusContainer?.rotation.x??.34;if(this.interplanetarySolarFocusActive){let i=this.solarPlanetsByOrbitalId.get(this.interplanetaryFromPlanetId)??n,a=this.solarPlanetsByOrbitalId.get(this.interplanetaryToPlanetId)??n,o=Math.hypot(i.bodyMesh.position.x,i.bodyMesh.position.z),s=Math.hypot(a.bodyMesh.position.x,a.bodyMesh.position.z),c=y(t,o,i.pivot.rotation.y,r),l=c.eclipticOffsetX,u=c.eclipticOffsetY,d=c.eclipticOffsetZ,f=c.sunDirX,p=c.sunDirY,m=c.sunDirZ,h=c.focusBlend,g=y(t,s,a.pivot.rotation.y,r),_=F.clamp(this.interplanetarySolarFocusT,0,1);e=h+(g.focusBlend-h)*_,this.solarEclipticGroup.position.set(l+(g.eclipticOffsetX-l)*_,u+(g.eclipticOffsetY-u)*_,d+(g.eclipticOffsetZ-d)*_),e>.05&&Z.set(f+(g.sunDirX-f)*_,p+(g.sunDirY-p)*_,m+(g.sunDirZ-m)*_).normalize()}else{let i=Math.hypot(n.bodyMesh.position.x,n.bodyMesh.position.z),a=y(t,i,n.pivot.rotation.y,r);e=a.focusBlend,this.solarEclipticGroup.position.set(a.eclipticOffsetX,a.eclipticOffsetY,a.eclipticOffsetZ),a.focusBlend>.05&&Z.set(a.sunDirX,a.sunDirY,a.sunDirZ).normalize()}}else this.solarEclipticGroup.position.set(0,0,0);let r=e<.25&&t>=11.2||this.solarMapBlend01>.15;for(let e=0;e<this.solarPlanets.length;e++){let t=this.solarPlanets[e];t.glintPoint.visible=r;let n=Math.max(t.bodyMesh.scale.x*1.8,t.currentOrbitWorldR*.095,.22);t.hitProxyMesh.scale.setScalar(n)}let i=(1-$(1.4,3.6,D))*(1-e*.9);if(this.solarCoronaSprite){let e=F.clamp(.72+.14*F.clamp(this.fineStructureRatio,.55,2.2),.45,.98)*F.clamp(i,0,1)*O;this.solarCoronaSprite.visible=e>.015;let t=this.solarCoronaSprite.material;t.opacity=e}this.sunStarBeacon&&(this.sunStarBeacon.visible=i>.02)}if(o.spec.id===`planet`&&this.planetGlobeContainer&&this.planetSurfaceAlignGroup){let n=this.focusedOrbitalPlanetId===`earth`,r=h(t,9,_,42),i=Math.max(r.surfaceFocusBlend,x);this.lastPlanetSurfaceFocusBlend=i,this.planetGlobeContainer.position.set(-r.surfaceTargetX*i||0,-r.surfaceTargetY*i||0,-r.surfaceTargetZ*i||0),this.planetSurfaceAnchorGroup&&(this.planetSurfaceAnchorGroup.rotation.y=0,this.planetSurfaceAnchorGroup.position.set(r.surfaceTargetX*(1-i),r.surfaceTargetY*(1-i),r.surfaceTargetZ*(1-i))),this.planetSurfaceAlignGroup.quaternion.slerpQuaternions(At,jt,i);let a=$(6.8,3,t);$(4.75,3.55,t);let o=!n&&(x>.5&&t<=5.52||x<=.5&&m&&t<=5.45),s=!n&&this.hasCapysWorldPlanetMap?1:0,c=1-$(5.38,5.86,t),l=1-$(5.78,6.26,t),u=1-$(6.24,6.62,t),d=!n&&m?$(5.78,4.92,t):0,f=$(2.62,4.18,t),p=1-$(4.68,5.36,t),g=1-$(5.45,6.25,t),v=!n&&m?f*(.18*p+.06*(1-p))*g:0,y=e(this.focusedOrbitalPlanetId);q.setHex(y.skyHorizonHex),this.capyEarthBodyMat?.uniforms?.uCapysWorldBlend&&(this.capyEarthBodyMat.uniforms.uCapysWorldBlend.value=0);for(let e=0;e<this.planetLodMats.length;e++){let t=this.planetLodMats[e]?.uniforms;t&&(t.uCapysWorldBlend&&(t.uCapysWorldBlend.value=s),t.uCapysWorldDetailFade&&(t.uCapysWorldDetailFade.value=c),t.uCapysWorldRegionalFade&&(t.uCapysWorldRegionalFade.value=l),t.uCapysWorldContinentalFade&&(t.uCapysWorldContinentalFade.value=u),t.uSurfaceHandoffBlend&&(t.uSurfaceHandoffBlend.value=d),t.uHazeStrength&&(t.uHazeStrength.value=v),t.uHazeColor?.value?.copy&&t.uHazeColor.value.copy(q))}let b=this.hasCapysWorldPlanetMap&&s>.5&&m,S=O*$(b?4.46:this.isSoftwareGl?3.65:4.7,b?4.74:this.isSoftwareGl?4.3:5.2,t);if(this.planetGlobeMesh&&this.planetGlobeMat){this.planetGlobeMesh.visible=S>.01,this.planetGlobeMesh.renderOrder=o?-25:-10;let e=this.planetGlobeMat.uniforms;e?.uOpacity&&(e.uOpacity.value=S),e?.uDetailScale&&(e.uDetailScale.value=this.isSoftwareGl?0:a),e?.uCapysWorldBlend&&(e.uCapysWorldBlend.value=s),e?.uCapysWorldDetailFade&&(e.uCapysWorldDetailFade.value=c),e?.uCapysWorldRegionalFade&&(e.uCapysWorldRegionalFade.value=l),e?.uCapysWorldContinentalFade&&(e.uCapysWorldContinentalFade.value=u),e?.uSurfaceHandoffBlend&&(e.uSurfaceHandoffBlend.value=d),e?.uHazeStrength&&(e.uHazeStrength.value=v),e?.uHazeColor?.value?.copy&&e.uHazeColor.value.copy(q),this.planetGlobeMat.depthWrite=!o&&S>.18&&t>1.85}this.planetCloudMesh&&this.planetCloudSphereMat&&(this.planetCloudMesh.visible=!1,this.planetCloudSphereMat.uniforms?.uOpacity&&(this.planetCloudSphereMat.uniforms.uOpacity.value=0));let C=x>.05||m?O*$(5.8,6.45,t):O*$(4.65,5.45,t);if(this.planetRayleighMesh&&this.planetRayleighMat&&(this.planetRayleighMesh.visible=C>.01,this.planetRayleighMesh.renderOrder=o?-18:-9,this.planetRayleighMat.uniforms?.uOpacity&&(this.planetRayleighMat.uniforms.uOpacity.value=C)),this.planetaryRingMesh){let e=this.pendingProceduralBiome?.ringSystemEnabled??!1,n=$(5.4,6.4,t);this.planetaryRingMesh.visible=e&&n>.01;let r=this.planetaryRingMesh.material;r?.uniforms?.uOpacity&&(r.uniforms.uOpacity.value=O*n)}if(this.planetOrbitalGlint){let e=O*$(7.95,8.65,t);this.planetOrbitalGlint.visible=e>.01;let n=this.planetOrbitalGlint.material;n?.uniforms?.uOpacity&&(n.uniforms.uOpacity.value=.95*e)}let w=this.isSoftwareGl||b?0:m?O*$(5.25,4.75,t)*$(3.85,4.25,t):O*$(5.2,4.65,t)*$(3.85,4.4,t),T=this.isSoftwareGl||!m||b?0:O*$(4.25,3.85,t)*$(3.05,3.4,t),E=this.isSoftwareGl||!m||b?0:O*$(3.5,3.05,t)*$(2.15,2.75,t),D=this.planetLodMats[0];this.planetLod1Mesh&&D&&(this.planetLod1Mesh.visible=w>.01,this.planetLod1Mesh.renderOrder=o?-24:0,D.uniforms?.uOpacity&&(D.uniforms.uOpacity.value=w),D.uniforms?.uDetailScale&&(D.uniforms.uDetailScale.value=a),D.depthWrite=!o&&w>.18&&t>2.85);let k=this.planetLodMats[1];this.planetLod2Mesh&&k&&(this.planetLod2Mesh.visible=T>.01,this.planetLod2Mesh.renderOrder=o?-23:0,k.uniforms?.uOpacity&&(k.uniforms.uOpacity.value=T),k.uniforms?.uDetailScale&&(k.uniforms.uDetailScale.value=a),k.depthWrite=!o&&T>.18&&t>2.85);let A=this.planetLodMats[2];this.planetLod3Mesh&&A&&(this.planetLod3Mesh.visible=E>.01,this.planetLod3Mesh.renderOrder=o?-22:0,A.uniforms?.uOpacity&&(A.uniforms.uOpacity.value=E),A.uniforms?.uDetailScale&&(A.uniforms.uDetailScale.value=a),A.depthWrite=!o&&E>.18&&t>2.85);for(let e=0;e<this.planetCloudPatchMeshes.length;e++){let t=this.planetCloudPatchMeshes[e],n=this.planetCloudPatchMats[e];t.visible=!1,n?.uniforms?.uOpacity&&(n.uniforms.uOpacity.value=0)}}}let te=f(t,S);if(te>.008){if(this.ensureChromatinBridgeBuilt(),this.chromatinBridgeGroup){let e=(d-t)*S;this.chromatinBridgeGroup.visible=!0,this.chromatinBridgeGroup.matrixWorldAutoUpdate=!0,this.chromatinBridgeGroup.scale.setScalar(10**e),this.chromatinBridgeGroup.rotation.y+=n*.24;for(let e=0;e<this.chromatinBridgeMats.length;e++){let t=this.chromatinBridgeMats[e];t.mat.opacity=Math.min(1,t.baseOpacity*te),t.mat.depthWrite=te>.14&&t.defaultDepthWrite}}}else this.chromatinBridgeGroup&&this.chromatinBridgeGroup.visible&&(this.chromatinBridgeGroup.visible=!1,this.chromatinBridgeGroup.matrixWorldAutoUpdate=!1);return A.spec}projectVisibleMarkers(e,t,n,r,i){if(this.activeProjectedMarkers.length=0,!i||!this.rootGroup.visible||t<=0||n<=0)return this.activeProjectedMarkers;this.rootGroup.updateMatrixWorld(!0),e.updateMatrixWorld();let a=0;for(let i=0;i<this.markerAnchors.length&&a<ot;i++){let o=this.markerAnchors[i];if(r<o.minLog||r>o.maxLog)continue;let s=!0,c=o.node;for(;c;){if(!c.visible){s=!1;break}c=c.parent}if(!s||(o.node.getWorldPosition(_t),X.copy(_t).project(e),X.z<-1||X.z>1||X.x<-.96||X.x>.96||X.y<-.92||X.y>.86))continue;let l=(X.x*.5+.5)*t,u=(-X.y*.5+.5)*n,d=!1;for(let e=0;e<a;e++){let t=this.projectedMarkerPool[e];if(Math.hypot(t.screenX-l,t.screenY-u)<34){d=!0;break}}if(d)continue;let f=Math.max(.1,e.position.distanceTo(_t)),p=o.physicalRadiusWorldAtOneToOne/f*n,m=this.projectedMarkerPool[a];m.id=o.id,m.label=o.label,m.sublabel=o.sublabel,m.screenX=Math.round(l),m.screenY=Math.round(u),m.colorCss=o.colorCss,m.targetLogMeters=o.targetLogMeters,m.isSubPixel=p<4,this.activeProjectedMarkers.push(m),a++}return this.activeProjectedMarkers}projectSolarSystemMap(e,t,n,r,i){if(this.activeSolarPlanets.length=0,this.activeSolarOrbitLabels.length=0,a(r)<=.12||!this.rootGroup.visible||!this.solarEclipticGroup||t<=0||n<=0)return this.solarMapProjectionResult;this.rootGroup.updateMatrixWorld(!0),e.updateMatrixWorld();let o=0;for(let r=0;r<2;r++){let a=r===0;for(let r=0;r<this.solarPlanets.length&&o<st;r++){let s=this.solarPlanets[r],c=!!s.orbitalPlanetId;if(c!==a||(s.bodyMesh.getWorldPosition(_t),X.copy(_t).project(e),X.z<-1||X.z>1||X.x<-.94||X.x>.94||X.y<-.88||X.y>.84))continue;let l=(X.x*.5+.5)*t,u=(-X.y*.5+.5)*n,d=!1;for(let e=0;e<o;e++){let t=this.projectedSolarPlanetPool[e];if(Math.abs(t.screenX-l)<92&&Math.abs(t.screenY-u)<28){if(c)u=u<=t.screenY?t.screenY-30:t.screenY+30;else{d=!0;break}}}if(d)continue;u=F.clamp(u,56,n-96);let f=s.semiMajorAu>=10?`${s.semiMajorAu.toFixed(1)} AU`:`${s.semiMajorAu.toFixed(2)} AU`,p=this.projectedSolarPlanetPool[o];p.id=s.id,p.label=s.shortName,p.sublabel=f,p.screenX=Math.round(l),p.screenY=Math.round(u),p.colorCss=s.colorCss,p.targetLogMeters=s.targetLogMeters,p.isSubPixel=!1,p.orbitalPlanetId=s.orbitalPlanetId,p.capytorioPlanetId=s.capytorioPlanetId,p.isCurrentPlanet=!!(s.orbitalPlanetId&&s.orbitalPlanetId===i),this.activeSolarPlanets.push(p),o++}}this.solarEclipticGroup.getWorldPosition(_t),X.copy(_t).project(e);let s=(X.x*.5+.5)*t,c=(-X.y*.5+.5)*n,l=0;for(let r=0;r<this.solarPlanets.length&&l<st;r++){let i=this.solarPlanets[r],a=i.currentOrbitWorldR;if(a<=0)continue;let u=i.pivot.rotation.y+Math.PI*.65+r%3*.28,d=Math.cos(u),f=Math.sin(u),p=Math.sqrt(Math.max(.05,1-i.eccentricity*i.eccentricity));if(_t.set((d-i.eccentricity)*a,0,f*p*a),i.orbitPlane.localToWorld(_t),X.copy(_t).project(e),X.z<-1||X.z>1||X.x<-.92||X.x>.92||X.y<-.86||X.y>.82)continue;let m=(X.x*.5+.5)*t,h=(-X.y*.5+.5)*n;if(Math.hypot(m-s,h-c)<36)continue;let g=!1;for(let e=0;e<o;e++){let t=this.projectedSolarPlanetPool[e];if(Math.abs(t.screenX-m)<88&&Math.abs(t.screenY-h)<28){g=!0;break}}if(!g)for(let e=0;e<l;e++){let t=this.projectedSolarOrbitPool[e];if(Math.abs(t.screenX-m)<92&&Math.abs(t.screenY-h)<24){g=!0;break}}if(g)continue;let _=i.semiMajorAu>=10?`${i.semiMajorAu.toFixed(1)} AU`:`${i.semiMajorAu.toFixed(2)} AU`,v=this.projectedSolarOrbitPool[l];v.id=`orbit_${i.id}`,v.label=`${i.shortName} Orbit`,v.auLabel=_,v.screenX=Math.round(m),v.screenY=Math.round(h),v.colorCss=i.colorCss,v.isCapytorioPlanet=!!i.capytorioPlanetId,v.isOrbitalPlanet=!!i.orbitalPlanetId,this.activeSolarOrbitLabels.push(v),l++}return this.solarMapProjectionResult}raycastSolarSystemPlanet(e){if(!this.rootGroup.visible||this.solarMapBlend01<=.1||this.solarPlanetHitMeshes.length===0)return null;this.rootGroup.updateMatrixWorld(!0);let t=e.intersectObjects(this.solarPlanetHitMeshes,!1);if(t.length===0)return null;let n=t[0].object.userData;return n?.solarPlanetId?{id:String(n.solarPlanetId),orbitalPlanetId:n.orbitalPlanetId,capytorioPlanetId:n.capytorioPlanetId,targetLogMeters:typeof n.targetLogMeters==`number`?n.targetLogMeters:7.11}:null}resetCelestialBackdropScale(){this.backdropScaleApplied=1,this.celestialBackdropGroup.scale.setScalar(1),this.celestialStarMat?.uniforms?.uBaseSize&&(this.celestialStarMat.uniforms.uBaseSize.value=66)}setCelestialBackdropTransform(e,t){let n=Number.isFinite(e)&&e>0?e:1;this.backdropScaleApplied=n,this.celestialBackdropGroup.position.copy(t),this.celestialBackdropGroup.scale.setScalar(n),this.celestialStarMat?.uniforms?.uBaseSize&&(this.celestialStarMat.uniforms.uBaseSize.value=66*n)}hide(){this.spacePlatformModeActive&&this.resetSpacePlatformModeOverrides(),this.rootGroup.visible=!1,this.rootGroup.matrixWorldAutoUpdate=!1,this.celestialBackdropGroup.visible=!1,this.celestialBackdropGroup.matrixWorldAutoUpdate=!1,this.backdropScaleApplied!==1&&this.resetCelestialBackdropScale()}setOrbitTimeScale(e){this.orbitTimeScaleId=e}getOrbitTimeScale(){return this.orbitTimeScaleId}getBandById(e){return o.find(t=>t.id===e)||o[0]}applyProceduralConfig(e){if(this.pendingProceduralBiome={...this.pendingProceduralBiome,...e},typeof e.bigBangSpeed==`number`&&(this.bigBangSpeedScale=Math.max(.2,Math.min(4,e.bigBangSpeed))),typeof e.fineStructureInverse==`number`&&Number.isFinite(e.fineStructureInverse)&&(this.fineStructureInverse=Math.max(60,Math.min(220,e.fineStructureInverse)),this.fineStructureRatio=137.036/this.fineStructureInverse,this.solarSunMat?.uniforms?.uAlphaRatio&&(this.solarSunMat.uniforms.uAlphaRatio.value=this.fineStructureRatio)),this.capyEarthRingMesh&&typeof e.ringSystemEnabled==`boolean`&&(this.capyEarthRingMesh.visible=e.ringSystemEnabled),this.planetaryRingMesh&&typeof e.ringSystemEnabled==`boolean`&&(this.planetaryRingMesh.visible=e.ringSystemEnabled),this.atmosphereRayleighMat&&typeof e.atmosphereColorHex==`number`){let t=this.atmosphereRayleighMat.uniforms?.uRayleighColor;t&&t.value instanceof W&&t.value.setHex(e.atmosphereColorHex)}for(let t of[this.capyEarthBodyMat,this.planetGlobeMat,...this.planetLodMats])t?.uniforms&&(typeof e.oceanColorHex==`number`&&t.uniforms.uOceanColor?.value instanceof W&&t.uniforms.uOceanColor.value.setHex(e.oceanColorHex),typeof e.landColorHex==`number`&&t.uniforms.uLandColor?.value instanceof W&&t.uniforms.uLandColor.value.setHex(e.landColorHex));this.ecosystemMeadowMat&&typeof e.grassPrimaryHex==`number`&&this.ecosystemMeadowMat.color.setHex(e.grassPrimaryHex),this.ecosystemRiverMat&&typeof e.waterColorHex==`number`&&this.ecosystemRiverMat.color.setHex(e.waterColorHex)}uploadOrUpdateRgbaDataTexture(e,t,n,r,i){let a=Math.max(1,Math.round(n)),o=Math.max(1,Math.round(r)),s=a*o*4;if(t.byteLength<s)return e;if(!e||e.image.width!==a||e.image.height!==o){e&&e.dispose();let n=new Uint8Array(s);n.set(t.subarray(0,s));let r=new pe(n,a,o,je);return r.colorSpace=``,r.flipY=!1,r.wrapS=i,r.wrapT=de,r.minFilter=ve,r.magFilter=Oe,r.generateMipmaps=!0,r.needsUpdate=!0,r}return e.image.data.set(t.subarray(0,s)),e.needsUpdate=!0,e}applyPlanetUniformStyleToMaterial(e,t){if(e?.uniforms){if(e.uniforms.uForestKeepStrength&&(e.uniforms.uForestKeepStrength.value=+!!t.isForestWorld),e.uniforms.uPolarIceStrength&&(e.uniforms.uPolarIceStrength.value=t.polarIceStrength),e.uniforms.uLavaEmissiveStrength&&(e.uniforms.uLavaEmissiveStrength.value=t.lavaEmissiveStrength),e.uniforms.uFallbackOceanColor?.value?.setHex){let n=t.id===`lava_world`?0xe84a0c:t.id===`zappy_world`?1970980:t.id===`swamp_world`?2510404:t.id===`penguin_world`?731980:401472;e.uniforms.uFallbackOceanColor.value.setHex(n)}if(e.uniforms.uFallbackLandColor?.value?.setHex){let n=t.id===`lava_world`?3877926:t.id===`zappy_world`?9129017:t.id===`swamp_world`?6061102:t.id===`penguin_world`?0xbce3f5:2779698;e.uniforms.uFallbackLandColor.value.setHex(n)}}}hasCapytorioPlanetSurfaceMap(e){return!!this.capytorioPlanetBundles.get(e)?.equirectTex}applyFocusedPlanetAtmosphereAndGlobeStyle(t){let n=e(t),r=t===`earth`,a=!r&&i(t)?this.capytorioPlanetBundles.get(t)??null:null;this.capysWorldPlanetTex=a?.equirectTex??null,this.nauvisRegionalTex=a?.regionalTex??null,this.nauvisRegionalSpanTiles=a?.regionalSpanTiles??0,this.nauvisContinentalTex=a?.continentalTex??null,this.nauvisContinentalSpanTiles=a?.continentalSpanTiles??0,this.capysWorldPlanetAvgColorHex=a?.avgColorHex??n.colorHex,this.hasCapysWorldPlanetMap=!r&&a?.equirectTex!==null&&a?.equirectTex!==void 0,this.planetCapytorioPoint&&(this.planetCapytorioPoint.visible=!r),this.planetCapytorioBeacon&&(this.planetCapytorioBeacon.visible=!r),this.planetForestPoint&&(this.planetForestPoint.visible=r),this.planetForestBeacon&&(this.planetForestBeacon.visible=r);for(let e of[this.planetGlobeMat,...this.planetLodMats])this.applyPlanetUniformStyleToMaterial(e,n),this.syncNauvisPyramidUniformsOnMaterial(e,+!!this.hasCapysWorldPlanetMap);this.planetRayleighMat?.uniforms?.uRayleigh&&this.planetRayleighMat.uniforms.uRayleigh.value.setRGB(n.atmoRayleighRgb[0],n.atmoRayleighRgb[1],n.atmoRayleighRgb[2]),this.planetCloudSphereMat?.uniforms?.uCloudTint&&this.planetCloudSphereMat.uniforms.uCloudTint.value.setRGB(n.cloudSunRgb[0],n.cloudSunRgb[1],n.cloudSunRgb[2]);for(let e=0;e<this.planetCloudPatchMats.length;e++){let t=this.planetCloudPatchMats[e];t?.uniforms?.uCloudTint&&t.uniforms.uCloudTint.value.setRGB(n.cloudSunRgb[0],n.cloudSunRgb[1],n.cloudSunRgb[2])}if(this.planetOrbitalGlint){q.setHex(this.capysWorldPlanetAvgColorHex??n.colorHex),ht.setRGB(n.atmoRayleighRgb[0],n.atmoRayleighRgb[1],n.atmoRayleighRgb[2]),q.lerp(ht,.32);let e=this.planetOrbitalGlint.geometry.getAttribute(`color`);e&&e.count>0&&(e.setXYZ(0,q.r,q.g,q.b),e.needsUpdate=!0)}}getFocusedOrbitalPlanet(){return this.focusedOrbitalPlanetId}setFocusedOrbitalPlanet(e){this.focusedOrbitalPlanetId=e,this.applyFocusedPlanetAtmosphereAndGlobeStyle(e)}getFocusedCapytorioPlanet(){return i(this.focusedOrbitalPlanetId)?this.focusedOrbitalPlanetId:`capys_world`}setFocusedCapytorioPlanet(e){this.setFocusedOrbitalPlanet(e)}setInterplanetarySolarFocus(e,t,n,r){this.interplanetaryFromPlanetId=e,this.interplanetaryToPlanetId=t,this.interplanetarySolarFocusT=F.clamp(n,0,1),this.interplanetarySolarFocusActive=r}syncNauvisPyramidUniformsOnMaterial(e,t){e?.uniforms&&(this.capysWorldPlanetTex&&e.uniforms.uCapysWorldMap&&(e.uniforms.uCapysWorldMap.value=this.capysWorldPlanetTex),typeof t==`number`&&e.uniforms.uCapysWorldBlend&&(e.uniforms.uCapysWorldBlend.value=t),e.uniforms.uCapysWorldContinentalSpan&&(e.uniforms.uCapysWorldContinentalSpan.value=this.nauvisContinentalTex?this.nauvisContinentalSpanTiles:0),this.nauvisContinentalTex&&e.uniforms.uCapysWorldContinentalMap&&(e.uniforms.uCapysWorldContinentalMap.value=this.nauvisContinentalTex),e.uniforms.uCapysWorldRegionalSpan&&(e.uniforms.uCapysWorldRegionalSpan.value=this.nauvisRegionalTex?this.nauvisRegionalSpanTiles:0),this.nauvisRegionalTex&&e.uniforms.uCapysWorldRegionalMap&&(e.uniforms.uCapysWorldRegionalMap.value=this.nauvisRegionalTex),this.nauvisDetailTexRef&&e.uniforms.uCapysWorldDetailMap&&(e.uniforms.uCapysWorldDetailMap.value=this.nauvisDetailTexRef,e.uniforms.uCapysWorldDetailCenter&&e.uniforms.uCapysWorldDetailCenter.value.set(this.nauvisDetailCenterX,this.nauvisDetailCenterZ),e.uniforms.uCapysWorldDetailSpan&&(e.uniforms.uCapysWorldDetailSpan.value=this.nauvisDetailSpanTiles)),e.uniforms.uAnchorTileOffset&&e.uniforms.uAnchorTileOffset.value.set(this.nauvisAnchorTileOffsetX,this.nauvisAnchorTileOffsetZ))}setCapytorioPlanetSurfaceMap(e,n,r,i,a,o){let s=Math.max(1,Math.round(n)),c=Math.max(1,Math.round(r)),l=s*c*4;if(e.byteLength<l)return;let u=o??a?.planetId??`capys_world`,d=this.capytorioPlanetBundles.get(u);d||(d={equirectTex:null,regionalTex:null,regionalSpanTiles:0,continentalTex:null,continentalSpanTiles:0,avgColorHex:i},this.capytorioPlanetBundles.set(u,d)),d.equirectTex=this.uploadOrUpdateRgbaDataTexture(d.equirectTex,e,s,c,Ne),d.avgColorHex=i,a?.regionalRgba&&a.regionalSize&&a.regionalSpanTiles&&(d.regionalTex=this.uploadOrUpdateRgbaDataTexture(d.regionalTex,a.regionalRgba,a.regionalSize,a.regionalSize,de),d.regionalSpanTiles=a.regionalSpanTiles),a?.continentalRgba&&a.continentalSize&&a.continentalSpanTiles&&(d.continentalTex=this.uploadOrUpdateRgbaDataTexture(d.continentalTex,a.continentalRgba,a.continentalSize,a.continentalSize,de),d.continentalSpanTiles=a.continentalSpanTiles);let f=this.solarPlanetMatsByCapytorioId.get(u)??null;f?.uniforms&&(f.uniforms.uCapysWorldMap&&d.equirectTex&&(f.uniforms.uCapysWorldMap.value=d.equirectTex),f.uniforms.uCapysWorldBlend&&(f.uniforms.uCapysWorldBlend.value=1));let p=t(u);q.setHex(i),ht.setRGB(p.atmoRayleighRgb[0],p.atmoRayleighRgb[1],p.atmoRayleighRgb[2]),q.lerp(ht,.35);let m=(this.solarPlanetsByCapytorioId.get(u)??null)?.glintPoint??null;if(m){let e=m.geometry.getAttribute(`color`);e&&e.count>0&&(e.setXYZ(0,q.r,q.g,q.b),e.needsUpdate=!0)}u===this.focusedOrbitalPlanetId&&this.applyFocusedPlanetAtmosphereAndGlobeStyle(u)}setCapytorioDetailSurfaceTexture(e,t,n,r,i=0,a=0){this.nauvisDetailTexRef=e,this.nauvisDetailCenterX=t,this.nauvisDetailCenterZ=n,this.nauvisDetailSpanTiles=e?Math.max(0,r):0,this.nauvisAnchorTileOffsetX=i,this.nauvisAnchorTileOffsetZ=a,this.planetGlobeMat&&this.syncNauvisPyramidUniformsOnMaterial(this.planetGlobeMat);for(let e=0;e<this.planetLodMats.length;e++)this.syncNauvisPyramidUniformsOnMaterial(this.planetLodMats[e])}getCapysWorldPlanetSurfaceDebugState(){let e=!!this.planetCloudMesh?.visible;for(let t=0;t<this.planetCloudPatchMeshes.length;t++)this.planetCloudPatchMeshes[t]?.visible&&(e=!0);return{focusedPlanetId:this.focusedOrbitalPlanetId,bakedPlanetCount:this.capytorioPlanetBundles.size,hasMap:this.hasCapysWorldPlanetMap,width:this.capysWorldPlanetTex?.image?.width??0,height:this.capysWorldPlanetTex?.image?.height??0,avgColorHex:this.capysWorldPlanetAvgColorHex,globeBlend:this.planetGlobeMat?.uniforms?.uCapysWorldBlend?.value??0,hasRegionalPyramid:this.nauvisRegionalTex!==null&&this.nauvisRegionalSpanTiles>0,hasContinentalPyramid:this.nauvisContinentalTex!==null&&this.nauvisContinentalSpanTiles>0,detailSpanTiles:this.nauvisDetailSpanTiles,detailTierFade:this.planetGlobeMat?.uniforms?.uCapysWorldDetailFade?.value??1,regionalTierFade:this.planetGlobeMat?.uniforms?.uCapysWorldRegionalFade?.value??1,continentalTierFade:this.planetGlobeMat?.uniforms?.uCapysWorldContinentalFade?.value??1,planetSurfaceFocusBlend:this.lastPlanetSurfaceFocusBlend,planetCloudsVisible:e,planetRayleighVisible:!!this.planetRayleighMesh?.visible}}syncSpacePlatformMarkers(e,t){if(!this.solarEclipticGroup)return;if(e.length===0){this.spacePlatformInstanced&&(this.spacePlatformInstanced.count=0,this.spacePlatformInstanced.visible=!1);return}if(!this.spacePlatformInstanced){let e=new ke(1,0);e.scale(1.6,.42,1);let t=new Ae({color:3718648});this.spacePlatformInstanced=new M(e,t,16),this.spacePlatformInstanced.name=`CapytorioSpacePlatformMarkers`,this.spacePlatformInstanced.frustumCulled=!1,this.spacePlatformInstanced.count=0,this.solarEclipticGroup.add(this.spacePlatformInstanced)}let n=Math.min(16,e.length),r=this.spacePlatformDummyScratch,i=0;for(let a=0;a<n;a++){let n=e[a],o=this.solarPlanetsByCapytorioId.get(n.locationPlanetId)??this.solarPlanetsByCapytorioId.get(`capys_world`)??this.capyEarthPlanet;if(!o)continue;let s=o.pivot.rotation.y,c=Math.cos(s),l=Math.sin(s),u=o.bodyMesh.position.x*c+o.bodyMesh.position.z*l,d=o.bodyMesh.position.y,f=-o.bodyMesh.position.x*l+o.bodyMesh.position.z*c,p=u,m=d+.018,h=f,g=t*1.1+a*.9;if(n.inTransit&&n.destinationPlanetId){let e=this.solarPlanetsByCapytorioId.get(n.destinationPlanetId)??o,t=e.pivot.rotation.y,r=Math.cos(t),i=Math.sin(t),a=e.bodyMesh.position.x*r+e.bodyMesh.position.z*i,s=e.bodyMesh.position.y,c=-e.bodyMesh.position.x*i+e.bodyMesh.position.z*r,l=Math.max(0,Math.min(1,n.transitProgress01)),_=a-u,v=c-f,y=Math.hypot(_,v)||1,b=Math.sin(l*Math.PI)*.12*y,x=-v/y,S=_/y;p=u+_*l+x*b,m=d+(s-d)*l+.03,h=f+v*l+S*b,g=Math.atan2(_,v)}else{let e=Math.max(.055,o.bodyMesh.scale.x*2.15+a%4*.014),r=t*.85+(n.orbitPhaseRad??a*1.37);p=u+Math.cos(r)*e,h=f+Math.sin(r)*e,g=-r}let _=Math.max(.025,o.bodyMesh.scale.x*.45);r.position.set(p,m,h),r.rotation.set(0,g,0),r.scale.set(_,_,_),r.updateMatrix(),this.spacePlatformInstanced.setMatrixAt(i++,r.matrix)}this.spacePlatformInstanced.count=i,this.spacePlatformInstanced.visible=i>0,i>0&&(this.spacePlatformInstanced.instanceMatrix.needsUpdate=!0)}getSpacePlatformSunDir(e){return e.copy(this.spacePlatformSunDirScratch)}resolveSpaceLocationSolarPos(e,t){if(i(e)){let n=this.solarPlanetsByCapytorioId.get(e)??this.solarPlanetsByCapytorioId.get(`capys_world`)??this.capyEarthPlanet;if(n){let e=n.pivot.rotation.y,r=Math.cos(e),i=Math.sin(e);return t.x=n.bodyMesh.position.x*r+n.bodyMesh.position.z*i,t.z=-n.bodyMesh.position.x*i+n.bodyMesh.position.z*r,t}}let n=this.solarPlanetsByCapytorioId.get(`penguin_world`)??this.solarPlanetsByCapytorioId.get(`capys_world`)??this.capyEarthPlanet,r=n?Math.max(8.5,n.currentOrbitWorldR):13,a=n?n.pivot.rotation.y:.18,o=e===`booped_planet`,s=r*(o?1.92:1.44),c=a+(o?.42:.24);return t.x=Math.cos(c)*s,t.z=-Math.sin(c)*s,t}ensureSpacePlatformTransitVisuals(){if(this.solarEclipticGroup){if(!this.spacePlatformTransitArcLine){let e=new Float32Array(147),t=new Float32Array(147),n=new U;n.setAttribute(`position`,new I(e,3)),n.setAttribute(`color`,new I(t,3));let r=new _e({vertexColors:!0,transparent:!0,opacity:.9,depthWrite:!1}),i=new Se(n,r);i.name=`SpacePlatformTransitArc`,i.frustumCulled=!1,i.visible=!1,i.renderOrder=-14,this.solarEclipticGroup.add(i),this.spacePlatformTransitArcLine=i}if(!this.spacePlatformEdgeMarker){let e=new be(.55,.78,36);e.rotateX(-Math.PI/2);let t=new Ae({color:6809849,transparent:!0,opacity:.78,side:2,blending:2,depthWrite:!1}),n=new L(e,t);n.name=`SpacePlatformSolarEdgeMarker`,n.frustumCulled=!1,n.visible=!1,n.renderOrder=-13,this.solarEclipticGroup.add(n),this.spacePlatformEdgeMarker=n}if(!this.spacePlatformBoopedMarker){let e=new ke(.38,1),t=new Ae({color:0xf43f5e,transparent:!0,opacity:.9,blending:2,depthWrite:!1}),n=new L(e,t);n.name=`SpacePlatformBoopedMarker`,n.frustumCulled=!1,n.visible=!1,n.renderOrder=-13,this.solarEclipticGroup.add(n),this.spacePlatformBoopedMarker=n}}}ensureBoopedPlanetGroup(){if(this.boopedPlanetGroup)return this.boopedPlanetGroup;let e=new N;e.name=`BoopedPlanetFracturedOrbitalLimb`,e.visible=!1,e.matrixWorldAutoUpdate=!1;let t=new P({transparent:!0,depthWrite:!0,uniforms:{uSunDir:{value:Z},uTime:{value:0},uOpacity:{value:1}},vertexShader:`
        varying vec3 vNormalW;
        varying vec3 vLocalPos;
        varying vec3 vViewDir;
        void main() {
          vLocalPos = normalize(position);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vNormalW = normalize(mat3(modelMatrix) * normal);
          vViewDir = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,fragmentShader:`
        varying vec3 vNormalW;
        varying vec3 vLocalPos;
        varying vec3 vViewDir;
        uniform vec3 uSunDir;
        uniform float uTime;
        uniform float uOpacity;

        float hash3(vec3 p) {
          return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453123);
        }
        float vnoise(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float n000 = hash3(i);
          float n100 = hash3(i + vec3(1.0, 0.0, 0.0));
          float n010 = hash3(i + vec3(0.0, 1.0, 0.0));
          float n110 = hash3(i + vec3(1.0, 1.0, 0.0));
          float n001 = hash3(i + vec3(0.0, 0.0, 1.0));
          float n101 = hash3(i + vec3(1.0, 0.0, 1.0));
          float n011 = hash3(i + vec3(0.0, 1.0, 1.0));
          float n111 = hash3(i + vec3(1.0, 1.0, 1.0));
          return mix(
            mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
            mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
            f.z
          );
        }

        void main() {
          vec3 n = normalize(vNormalW);
          vec3 l = normalize(uSunDir);
          vec3 v = normalize(vViewDir);
          float ndl = max(0.0, dot(n, l));
          float rim = pow(1.0 - max(0.0, dot(n, v)), 2.8);

          // Ridged crustal fracture pattern with glowing promethium-crimson magma veins
          float n1 = vnoise(vLocalPos * 5.2);
          float n2 = vnoise(vLocalPos * 12.5 + vec3(3.1, 1.7, 4.9));
          float ridge = 1.0 - abs(n1 * 2.0 - 1.0);
          float crack = smoothstep(0.84, 0.97, ridge * 0.72 + (1.0 - abs(n2 * 2.0 - 1.0)) * 0.34);
          float pulse = 0.85 + 0.15 * sin(uTime * 1.9 + n1 * 9.0);

          vec3 crustBase = mix(vec3(0.08, 0.06, 0.11), vec3(0.22, 0.16, 0.25), n2);
          vec3 litCrust = crustBase * (0.14 + ndl * 0.92);
          vec3 fissureGlow = mix(vec3(0.95, 0.16, 0.38), vec3(1.0, 0.65, 0.28), crack) * crack * 1.95 * pulse;
          vec3 rimGlow = vec3(0.92, 0.24, 0.56) * rim * (0.55 + ndl * 0.75);

          gl_FragColor = vec4(litCrust + fissureGlow + rimGlow, uOpacity);
        }
      `});this.boopedPlanetMat=t;let n=new L(new B(9,this.isSoftwareGl?24:48,this.isSoftwareGl?18:36),t);n.renderOrder=-22,e.add(n);let r=new N,i=new Ee(.55,0),a=new R({color:3875903,emissive:0xbe123c,emissiveIntensity:.45,roughness:.78,metalness:.3}),o=this.isSoftwareGl?14:26,s=new M(i,a,o),c=this.spacePlatformDummyScratch;for(let e=0;e<o;e++){let t=e/o*Math.PI*2+e%3*.14,n=9*(1.14+e*37%100/360),r=(e*53%100/100-.5)*9*.46,i=.65+e*29%100/75;c.position.set(Math.cos(t)*n,r,Math.sin(t)*n),c.rotation.set(e*.7,e*1.1,e*.4),c.scale.set(i*1.35,i*.72,i),c.updateMatrix(),s.setMatrixAt(e,c.matrix)}return s.instanceMatrix.needsUpdate=!0,s.renderOrder=-20,r.add(s),e.add(r),this.boopedPlanetShardsGroup=r,this.rootGroup.add(e),this.boopedPlanetGroup=e,e}resetSpacePlatformModeOverrides(){this.spacePlatformModeActive=!1,this.spacePlatformTransitArcLine&&(this.spacePlatformTransitArcLine.visible=!1),this.spacePlatformEdgeMarker&&(this.spacePlatformEdgeMarker.visible=!1),this.spacePlatformBoopedMarker&&(this.spacePlatformBoopedMarker.visible=!1),this.boopedPlanetGroup&&(this.boopedPlanetGroup.visible=!1,this.boopedPlanetGroup.matrixWorldAutoUpdate=!1),this.planetGlobeContainer&&(this.planetGlobeContainer.position.set(0,0,0),this.planetGlobeContainer.scale.setScalar(1)),this.planetSurfaceAlignGroup&&this.planetSurfaceAlignGroup.quaternion.identity(),this.solarFocusContainer&&(this.solarFocusContainer.position.set(0,0,0),this.solarFocusContainer.rotation.set(.34,0,0),this.solarFocusContainer.scale.setScalar(1)),this.solarEclipticGroup&&(this.solarEclipticGroup.position.set(0,0,0),this.solarEclipticGroup.rotation.set(0,0,0),this.solarEclipticGroup.scale.setScalar(1));for(let e=0;e<this.layers.length;e++){let t=this.layers[e];(t.spec.id===`planet`||t.spec.id===`stellar_systems`)&&(t.group.position.set(0,0,0),t.group.rotation.set(0,0,0),t.group.scale.setScalar(1))}this.rootGroup.position.set(0,0,0),this.rootGroup.scale.setScalar(1),this.lastGammaApplied=-1}updateForSpacePlatformView(e,n,r,a,o,s,c){this.ensureLayersBuilt(),this.elapsed+=e,this.spacePlatformModeActive=!0;let l=c?.locationPlanetId??`capys_world`,u=c?.destinationPlanetId??null,d=!!(c?.inTransit&&u),f=c?.transitProgress01??0,p=null,m=null;for(let e=0;e<this.layers.length;e++){let t=this.layers[e];t.spec.id===`stellar_systems`?p=t:t.spec.id===`planet`?m=t:(t.group.visible=!1,t.group.matrixWorldAutoUpdate=!1)}p&&!p.populated&&this.populateScaleLayer(p),m&&!m.populated&&this.populateScaleLayer(m),this.rootGroup.visible=!0,this.rootGroup.matrixWorldAutoUpdate=!0,this.rootGroup.position.set(0,0,0),this.rootGroup.scale.setScalar(1),this.forestGroveGroup.visible=!1,this.forestGroveGroup.matrixWorldAutoUpdate=!1,this.celestialBackdropGroup.visible=!0,this.celestialBackdropGroup.matrixWorldAutoUpdate=!0,this.celestialStarPoints&&this.celestialStarMat&&(this.celestialStarPoints.visible=!0,this.celestialStarMat.opacity=1),this.quantumFieldPoints&&(this.quantumFieldPoints.visible=!1);let h=Math.max(1,Math.min(30,(Number.isFinite(s)&&s>1e3?s:28e3)*.44/840));this.setCelestialBackdropTransform(h,o),Math.abs(this.lastGammaApplied-.38)>1e-4&&this.applySolarSystemRescaler(se);let g=e*.065;for(let t=0;t<this.solarPlanets.length;t++){let n=this.solarPlanets[t];n.pivot.rotation.y+=n.angularSpeed*g,n.bodyMesh.rotation.y+=e*.14,n.orbitLine.visible=!0}this.solarSunMat?.uniforms?.uTime&&(this.solarSunMat.uniforms.uTime.value=this.elapsed);let _=this.resolveSpaceLocationSolarPos(l,this.spacePlatformOriginScratch),v=u?this.resolveSpaceLocationSolarPos(u,this.spacePlatformDestScratch):_,y=T(l,u,d,f,a,this.spacePlatformWeightsScratch),b=ce(_.x,_.z,v.x,v.z,d,f,this.spacePlatformSolarPoseScratch);this.spacePlatformSunDirScratch.set(b.sunDirX,b.sunDirY,b.sunDirZ).normalize(),Z.copy(this.spacePlatformSunDirScratch);let x=y.boopedLimbWeight>.01,S=!x&&y.activeLimbWeight>.01&&i(y.activeLimbId);if(x){let t=this.ensureBoopedPlanetGroup(),i=ne(a,y.boopedLimbWeight,y.activeLimbPhase,this.spacePlatformLimbPlaceScratch);t.visible=!0,t.matrixWorldAutoUpdate=!0,t.position.set(n+i.offsetX,i.offsetY,r+i.offsetZ),t.scale.setScalar(i.sphereRadius/9),t.rotation.y+=e*.024,this.boopedPlanetShardsGroup&&(this.boopedPlanetShardsGroup.rotation.y-=e*.048),this.boopedPlanetMat&&(this.boopedPlanetMat.uniforms.uTime.value=this.elapsed,this.boopedPlanetMat.uniforms.uOpacity.value=y.boopedLimbWeight,this.boopedPlanetMat.depthWrite=y.boopedLimbWeight>.25)}else this.boopedPlanetGroup&&(this.boopedPlanetGroup.visible=!1,this.boopedPlanetGroup.matrixWorldAutoUpdate=!1);if(m&&S&&i(y.activeLimbId)){this.focusedOrbitalPlanetId!==y.activeLimbId&&this.setFocusedOrbitalPlanet(y.activeLimbId);let i=ne(a,y.activeLimbWeight,y.activeLimbPhase,this.spacePlatformLimbPlaceScratch);m.group.visible=!0,m.group.matrixWorldAutoUpdate=!0,m.group.position.set(n+i.offsetX,i.offsetY,r+i.offsetZ),m.group.rotation.set(0,0,0),m.group.scale.setScalar(i.sphereRadius/9),this.planetSurfaceAlignGroup&&this.planetSurfaceAlignGroup.quaternion.identity(),this.planetGlobeContainer&&(this.planetGlobeContainer.position.set(0,0,0),this.planetGlobeContainer.scale.setScalar(1),this.planetGlobeContainer.rotation.y+=e*.018);let o=y.activeLimbWeight,s=t(y.activeLimbId);if(this.planetGlobeMesh&&this.planetGlobeMat){this.planetGlobeMesh.visible=!0,this.planetGlobeMesh.renderOrder=-24;let e=this.planetGlobeMat.uniforms;e?.uOpacity&&(e.uOpacity.value=o),e?.uTime&&(e.uTime.value=this.elapsed),e?.uDetailScale&&(e.uDetailScale.value=0),e?.uCapysWorldDetailFade&&(e.uCapysWorldDetailFade.value=0),e?.uCapysWorldRegionalFade&&(e.uCapysWorldRegionalFade.value=0),e?.uCapysWorldContinentalFade&&(e.uCapysWorldContinentalFade.value=0),e?.uSurfaceHandoffBlend&&(e.uSurfaceHandoffBlend.value=0),e?.uHazeStrength&&(e.uHazeStrength.value=0),this.planetGlobeMat.depthWrite=o>.25}if(this.planetCloudMesh&&this.planetCloudSphereMat){let t=Math.min(.68,Math.max(.18,s.cloudDensity*.92))*o;this.planetCloudMesh.visible=t>.015,this.planetCloudMesh.renderOrder=-21,this.planetCloudMesh.rotation.y+=e*.008,this.planetCloudSphereMat.uniforms?.uOpacity&&(this.planetCloudSphereMat.uniforms.uOpacity.value=t),this.planetCloudSphereMat.uniforms?.uTime&&(this.planetCloudSphereMat.uniforms.uTime.value=this.elapsed)}this.planetRayleighMesh&&this.planetRayleighMat&&(this.planetRayleighMesh.visible=o>.015,this.planetRayleighMesh.renderOrder=-19,this.planetRayleighMat.uniforms?.uOpacity&&(this.planetRayleighMat.uniforms.uOpacity.value=o*.95)),this.planetLod1Mesh&&(this.planetLod1Mesh.visible=!1),this.planetLod2Mesh&&(this.planetLod2Mesh.visible=!1),this.planetLod3Mesh&&(this.planetLod3Mesh.visible=!1);for(let e=0;e<this.planetCloudPatchMeshes.length;e++)this.planetCloudPatchMeshes[e].visible=!1;this.planetOrbitalGlint&&(this.planetOrbitalGlint.visible=!1),this.planetaryRingMesh&&(this.planetaryRingMesh.visible=!1),this.planetCapytorioBeacon&&(this.planetCapytorioBeacon.visible=!1),this.planetForestBeacon&&(this.planetForestBeacon.visible=!1)}else m&&(m.group.visible=!1,m.group.matrixWorldAutoUpdate=!1);if(p&&this.solarFocusContainer&&this.solarEclipticGroup){let e=y.solarEclipticWeight;if(e>.015){this.ensureSpacePlatformTransitVisuals();let t=ae(a,n,r,b,!d&&l===`solar_system_edge`,this.spacePlatformSolarPlaceScratch);p.group.visible=!0,p.group.matrixWorldAutoUpdate=!0,p.group.position.set(0,0,0),p.group.rotation.set(0,0,0),p.group.scale.setScalar(1),this.solarFocusContainer.position.set(t.posX,-t.depthY,t.posZ),this.solarFocusContainer.rotation.set(0,b.eclipticRotY,0),this.solarFocusContainer.scale.setScalar(t.solarScale),this.solarEclipticGroup.position.set(0,0,0),this.solarEclipticGroup.rotation.set(0,0,0),this.solarEclipticGroup.scale.setScalar(1);for(let t=0;t<p.materials.length;t++){let n=p.materials[t],r=Math.min(1,n.baseOpacity*e);n.shaderOpacityUniform?n.shaderOpacityUniform.value=r:n.mat.opacity=r,n.shaderTimeUniform&&(n.shaderTimeUniform.value=this.elapsed),n.mat.depthWrite=e>.25&&n.defaultDepthWrite}this.solarCoronaSprite&&(this.solarCoronaSprite.visible=!0,this.solarCoronaSprite.material.opacity=.85*e),this.sunStarBeacon&&(this.sunStarBeacon.visible=!0);for(let e=0;e<this.solarPlanets.length;e++)this.solarPlanets[e].glintPoint.visible=!0;if(this.spacePlatformTransitArcLine){if(d&&u){this.spacePlatformTransitArcLine.visible=!0;let t=this.spacePlatformTransitArcLine.geometry.attributes.position,n=this.spacePlatformTransitArcLine.geometry.attributes.color,r=t.array,i=n.array,a=t.count-1,o=this.spacePlatformArcPtScratch;for(let e=0;e<=a;e++){let t=e/a;D(_.x,_.z,v.x,v.z,t,o),r[e*3]=o.x,r[e*3+1]=.04,r[e*3+2]=o.z,Math.abs(t-f)<.05?(i[e*3]=.92,i[e*3+1]=.98,i[e*3+2]=1):t<f?(i[e*3]=.22,i[e*3+1]=.74,i[e*3+2]=.97):(i[e*3]=.98,i[e*3+1]=.68,i[e*3+2]=.16)}t.needsUpdate=!0,n.needsUpdate=!0,this.spacePlatformTransitArcLine.material.opacity=.92*e}else this.spacePlatformTransitArcLine.visible=!1}let i=l===`solar_system_edge`||u===`solar_system_edge`;if(this.spacePlatformEdgeMarker){if(i){let t=this.resolveSpaceLocationSolarPos(`solar_system_edge`,this.spacePlatformArcPtScratch);this.spacePlatformEdgeMarker.visible=!0,this.spacePlatformEdgeMarker.position.set(t.x,.03,t.z),this.spacePlatformEdgeMarker.material.opacity=.78*e}else this.spacePlatformEdgeMarker.visible=!1}let o=l===`booped_planet`||u===`booped_planet`;if(this.spacePlatformBoopedMarker){if(o){let t=this.resolveSpaceLocationSolarPos(`booped_planet`,this.spacePlatformArcPtScratch);this.spacePlatformBoopedMarker.visible=!0,this.spacePlatformBoopedMarker.position.set(t.x,.05,t.z),this.spacePlatformBoopedMarker.rotation.y=this.elapsed*.9,this.spacePlatformBoopedMarker.material.opacity=.9*e}else this.spacePlatformBoopedMarker.visible=!1}}else p.group.visible=!1,p.group.matrixWorldAutoUpdate=!1}return y}dispose(){this.disposed=!0,this.forestDiorama=null,this.markerAnchors.length=0,this.activeProjectedMarkers.length=0,this.activeSolarPlanets.length=0,this.activeSolarOrbitLabels.length=0,this.solarPlanetHitMeshes.length=0,this.woodlandCapys.length=0,this.solarPlanets.length=0,this.solarPlanetsByOrbitalId.clear(),this.solarPlanetsByCapytorioId.clear(),this.solarPlanetMatsByCapytorioId.clear(),this.planetCapytorioPoint=null,this.planetCapytorioBeacon=null,this.planetForestPoint=null,this.planetForestBeacon=null,this.spacePlatformInstanced=null,this.spacePlatformTransitArcLine=null,this.spacePlatformEdgeMarker=null,this.spacePlatformBoopedMarker=null,this.boopedPlanetGroup=null,this.boopedPlanetShardsGroup=null,this.boopedPlanetMat=null,this.planetLodMats.length=0,this.planetCloudPatchMeshes.length=0,this.planetCloudPatchMats.length=0,this.celestialBackdropMats.length=0,this.chromatinBridgeMats.length=0,this.chromatinBridgeGroup=null,this.cellNucleusMesh=null,this.cellNucleusMat=null,this.layers.length=0,m(this.forestGroveGroup),m(this.celestialBackdropGroup),m(this.rootGroup);for(let e of this.capytorioPlanetBundles.values())e.equirectTex?.dispose(),e.regionalTex?.dispose(),e.continentalTex?.dispose();this.capytorioPlanetBundles.clear(),this.capysWorldPlanetTex=null,this.nauvisRegionalTex=null,this.nauvisContinentalTex=null,this.nauvisDetailTexRef=null,this.nauvisRegionalSpanTiles=0,this.nauvisContinentalSpanTiles=0,this.nauvisDetailSpanTiles=0,this.hasCapysWorldPlanetMap=!1,this.capysWorldPlanetAvgColorHex=null,this.glowWarmTex&&=(this.glowWarmTex.userData.sharedAsset=!1,this.glowWarmTex.dispose(),null),this.glowCoolTex&&=(this.glowCoolTex.userData.sharedAsset=!1,this.glowCoolTex.dispose(),null),this.layersBuilt=!1,this.groveBuilt=!1}};export{ft as MINIMOON_ORBIT_RADIUS_AT_8_85,pt as MINIMOON_RADIUS_AT_8_85,ut as MOON_ORBIT_RADIUS_AT_8_85,dt as MOON_RADIUS_AT_8_85,lt as PLANET_BASE_RADIUS,ct as PLANET_CANON_LOG,Pt as SeamlessUniverseSimulator,kt as buildSurfaceAnchorUpQuaternion,Nt as computeCosmicAgeGyr,mt as computeSinglePlanetWorldRadius};