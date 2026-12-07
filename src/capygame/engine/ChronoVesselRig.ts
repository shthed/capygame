import * as THREE from 'three';
import type { ChronoVesselViewMode } from '../types';
import { PbrTextureSynthesizer } from './gpu/PbrTextureSynthesizer';

export interface ChronoVesselConfigOptions {
  vesselScale?: number;
  vesselCherenkovHex?: number;
  vesselBrassHex?: number;
  vesselCanopyHex?: number;
  furPrimaryHex?: number;
  furSecondaryHex?: number;
  pilotHat?: string;
  pilotOrangeHex?: number;
}

export class ChronoVesselRig {
  public readonly root = new THREE.Group();
  public readonly craftGroup = new THREE.Group();
  private readonly saucerHullMesh: THREE.Mesh;
  private readonly brassAstrolabe: THREE.Mesh;
  private readonly canopyMesh: THREE.Mesh;
  private readonly consoleReticle: THREE.Mesh;
  private readonly ventralHoverRing: THREE.Mesh;
  private readonly plumeLeft: THREE.Mesh;
  private readonly plumeRight: THREE.Mesh;
  private readonly dorsalBeaconMat: THREE.MeshStandardMaterial;
  private readonly brassMat: THREE.MeshPhysicalMaterial;
  private readonly cherenkovMat: THREE.MeshStandardMaterial;
  private readonly canopyMat: THREE.MeshPhysicalMaterial;
  private readonly pilotGroup: THREE.Group;
  private readonly furMat: THREE.MeshStandardMaterial;
  private readonly snoutMat: THREE.MeshStandardMaterial;
  private readonly visorMat: THREE.MeshStandardMaterial;
  private readonly headYuzuMat: THREE.MeshStandardMaterial;
  private readonly hatCrownGroup: THREE.Group;
  private readonly hatFlowerGroup: THREE.Group;
  private readonly hatWizardGroup: THREE.Group;
  private readonly hatHaloMesh: THREE.Mesh;
  private readonly hatPartyGroup: THREE.Group;

  public readonly hitMesh: THREE.Mesh;
  private readonly landingStrutsGroup = new THREE.Group();
  private readonly landingStrutPivots: THREE.Group[] = [];
  private readonly contactShadowMesh: THREE.Mesh;
  private readonly contactShadowMat: THREE.MeshBasicMaterial;
  private readonly reentryBowShockMesh: THREE.Mesh;
  private readonly reentryBowShockMat: THREE.ShaderMaterial;
  private readonly reentryWakeMesh: THREE.Mesh;
  private readonly reentryWakeMat: THREE.ShaderMaterial;

  private mode: ChronoVesselViewMode = 'chase_pod';
  private hullOpacity = 1.0;
  private simTime = 0;
  private bankRoll = 0;
  private bankPitch = 0;
  private baseVesselScale = 1.0;
  private landingGearDeploy01 = 0;
  private groundedIdle = false;
  private thrusterPowerOverride: number | null = null;
  private reentryHeat01 = 0;
  private reentryMach = 0;
  private reentryBuffet01 = 0;

  private readonly geometriesToDispose: THREE.BufferGeometry[] = [];
  private readonly materialsToDispose: THREE.Material[] = [];

  constructor() {
    this.root.name = 'ChronoVesselRoot';
    this.craftGroup.name = 'ChronoVesselCraft';
    this.root.add(this.craftGroup);

    // 1. Classic Flying Saucer Base Dish (compact ~0.46m radius lathe silhouette)
    const titaniumMat = new THREE.MeshPhysicalMaterial({
      color: 0xcbd5e1,
      metalness: 0.86,
      roughness: 0.30,
      clearcoat: 0.0,
      envMapIntensity: 0.58,
    });
    const saucerPoints: THREE.Vector2[] = [
      new THREE.Vector2(0.0, -0.14),
      new THREE.Vector2(0.18, -0.125),
      new THREE.Vector2(0.36, -0.075),
      new THREE.Vector2(0.47, -0.015),
      new THREE.Vector2(0.465, 0.025),
      new THREE.Vector2(0.35, 0.07),
      new THREE.Vector2(0.24, 0.09),
      new THREE.Vector2(0.22, 0.03),
      new THREE.Vector2(0.0, 0.015),
    ];
    const saucerGeo = new THREE.LatheGeometry(saucerPoints, 32);
    PbrTextureSynthesizer.prepareGeometryForPbr(saucerGeo);
    this.saucerHullMesh = new THREE.Mesh(saucerGeo, titaniumMat);
    this.saucerHullMesh.castShadow = true;
    this.saucerHullMesh.receiveShadow = true;
    this.craftGroup.add(this.saucerHullMesh);

    // 2. Grogu Hover-Pram Hooded Back Cradle & Cushion Interior
    const pramShellMat = new THREE.MeshPhysicalMaterial({
      color: 0x334155,
      metalness: 0.45,
      roughness: 0.44,
      clearcoat: 0.0,
      envMapIntensity: 0.48,
      side: THREE.DoubleSide,
    });
    // Rear wraparound Grogu-pram cradle (phi in [0.12*PI, 0.88*PI] puts shell on +Z rear/sides, open toward -Z front)
    const hoodGeo = new THREE.SphereGeometry(
      0.26,
      24,
      14,
      Math.PI * 0.12,
      Math.PI * 0.76,
      Math.PI * 0.24,
      Math.PI * 0.38
    );
    const pramHood = new THREE.Mesh(hoodGeo, pramShellMat);
    pramHood.position.set(0, 0.045, 0.02);
    this.craftGroup.add(pramHood);

    // Cushioned interior basin rim
    const cushionMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.85,
      metalness: 0.1,
    });
    const cushionRimGeo = new THREE.TorusGeometry(0.225, 0.036, 10, 24);
    const cushionRim = new THREE.Mesh(cushionRimGeo, cushionMat);
    cushionRim.rotation.x = Math.PI * 0.5;
    cushionRim.position.set(0, 0.08, 0.01);
    this.craftGroup.add(cushionRim);

    // 3. Sleek Brass / Alloy Equatorial Saucer Trim & Pram Collar Arch
    this.brassMat = new THREE.MeshPhysicalMaterial({
      color: 0xeab308,
      metalness: 0.85,
      roughness: 0.28,
      clearcoat: 0.0,
      envMapIntensity: 0.62,
    });
    const astrolabeGeo = new THREE.TorusGeometry(0.495, 0.018, 10, 40);
    this.brassAstrolabe = new THREE.Mesh(astrolabeGeo, this.brassMat);
    this.brassAstrolabe.rotation.set(Math.PI * 0.5, 0.0, 0.06);
    this.craftGroup.add(this.brassAstrolabe);

    const pramArchGeo = new THREE.TorusGeometry(0.262, 0.015, 8, 24, Math.PI);
    const pramArch = new THREE.Mesh(pramArchGeo, this.brassMat);
    pramArch.position.set(0, 0.08, 0.02);
    pramArch.rotation.x = 0.42; // Tilted slightly back to frame the open-top pram collar
    this.craftGroup.add(pramArch);

    // 4. Translucent Open-Top Forward Windscreen Shield (phi in [1.15*PI, 1.85*PI] -> -Z front arc)
    this.canopyMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      metalness: 0.05,
      roughness: 0.24,
      clearcoat: 0.0,
      specularIntensity: 0.32,
      envMapIntensity: 0.50,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const canopyGeo = new THREE.SphereGeometry(
      0.29,
      24,
      12,
      Math.PI * 1.15,
      Math.PI * 0.7,
      Math.PI * 0.16,
      Math.PI * 0.34
    );
    this.canopyMesh = new THREE.Mesh(canopyGeo, this.canopyMat);
    this.canopyMesh.position.set(0, 0.055, 0.01);
    this.canopyMesh.renderOrder = 22;
    this.craftGroup.add(this.canopyMesh);

    // 5. Cherenkov Glow Materials + UFO Perimeter Porthole Lights + Ventral Anti-Gravity Ring
    this.cherenkovMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.45,
      roughness: 0.15,
      metalness: 0.1,
      transparent: true,
      opacity: 0.9,
    });
    this.visorMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.55,
      roughness: 0.1,
      metalness: 0.25,
      transparent: true,
      opacity: 0.9,
    });

    const nodeOrbGeo = new THREE.SphereGeometry(0.024, 8, 8);
    const nodeCount = 10;
    for (let i = 0; i < nodeCount; i++) {
      const a = (i / nodeCount) * Math.PI * 2;
      const orb = new THREE.Mesh(nodeOrbGeo, this.cherenkovMat);
      orb.position.set(Math.cos(a) * 0.44, 0.005, Math.sin(a) * 0.44);
      orb.renderOrder = 21;
      this.craftGroup.add(orb);
    }

    const ventralRingGeo = new THREE.TorusGeometry(0.24, 0.018, 8, 28);
    this.ventralHoverRing = new THREE.Mesh(ventralRingGeo, this.cherenkovMat);
    this.ventralHoverRing.rotation.x = Math.PI * 0.5;
    this.ventralHoverRing.position.set(0, -0.11, 0);
    this.ventralHoverRing.renderOrder = 21;
    this.craftGroup.add(this.ventralHoverRing);

    const ventralCoreGeo = new THREE.SphereGeometry(0.075, 12, 8);
    ventralCoreGeo.scale(1.0, 0.35, 1.0);
    const ventralCore = new THREE.Mesh(ventralCoreGeo, this.cherenkovMat);
    ventralCore.position.set(0, -0.135, 0);
    ventralCore.renderOrder = 21;
    this.craftGroup.add(ventralCore);

    // 6. Adorable Future Capybara Pilot Sitting in the Grogu Hover-Pram
    this.pilotGroup = new THREE.Group();
    this.pilotGroup.position.set(0, 0.055, 0.015);
    this.craftGroup.add(this.pilotGroup);

    this.furMat = new THREE.MeshStandardMaterial({
      color: 0xb47442,
      roughness: 0.85,
      metalness: 0.04,
    });
    this.snoutMat = new THREE.MeshStandardMaterial({
      color: 0x6d3f1d,
      roughness: 0.82,
      metalness: 0.06,
    });

    // Plump seated torso tucked inside the pram cushion
    const pilotTorsoGeo = new THREE.CapsuleGeometry(0.105, 0.1, 6, 12);
    const pilotTorso = new THREE.Mesh(pilotTorsoGeo, this.furMat);
    pilotTorso.position.set(0, 0.07, 0.025);
    pilotTorso.rotation.x = 0.16;
    this.pilotGroup.add(pilotTorso);

    // Tiny paws resting forward on the pram lip (classic Grogu pose)
    const pawGeo = new THREE.SphereGeometry(0.032, 8, 8);
    const pawL = new THREE.Mesh(pawGeo, this.snoutMat);
    pawL.position.set(-0.095, 0.055, -0.145);
    const pawR = new THREE.Mesh(pawGeo, this.snoutMat);
    pawR.position.set(0.095, 0.055, -0.145);
    this.pilotGroup.add(pawL, pawR);

    // Capybara head & blocky gentle snout peeking cleanly above the pram rim
    const pilotHeadGeo = new THREE.SphereGeometry(0.102, 14, 12);
    const pilotHead = new THREE.Mesh(pilotHeadGeo, this.furMat);
    pilotHead.position.set(0, 0.215, -0.015);
    pilotHead.scale.set(0.95, 0.92, 1.18);
    this.pilotGroup.add(pilotHead);

    const pilotSnoutGeo = new THREE.BoxGeometry(0.098, 0.072, 0.1);
    const pilotSnout = new THREE.Mesh(pilotSnoutGeo, this.snoutMat);
    pilotSnout.position.set(0, 0.198, -0.105);
    this.pilotGroup.add(pilotSnout);

    const earGeo = new THREE.SphereGeometry(0.028, 8, 8);
    const earL = new THREE.Mesh(earGeo, this.snoutMat);
    earL.position.set(-0.07, 0.285, 0.02);
    const earR = new THREE.Mesh(earGeo, this.snoutMat);
    earR.position.set(0.07, 0.285, 0.02);
    this.pilotGroup.add(earL, earR);

    const visorGeo = new THREE.BoxGeometry(0.155, 0.04, 0.055);
    const pilotVisor = new THREE.Mesh(visorGeo, this.visorMat);
    pilotVisor.position.set(0, 0.228, -0.082);
    pilotVisor.renderOrder = 21;
    this.pilotGroup.add(pilotVisor);

    const headYuzuGeo = new THREE.SphereGeometry(0.044, 10, 10);
    this.headYuzuMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.26,
      metalness: 0.04,
    });
    const headYuzu = new THREE.Mesh(headYuzuGeo, this.headYuzuMat);
    headYuzu.position.set(0, 0.325, 0.005);
    this.pilotGroup.add(headYuzu);

    // Pre-built pilot headgear accessories toggled via .visible (zero runtime allocations)
    this.hatCrownGroup = new THREE.Group();
    const pilotCrownGeo = new THREE.CylinderGeometry(0.068, 0.058, 0.042, 8, 1, true);
    const pilotCrownMat = new THREE.MeshStandardMaterial({
      color: 0xffd700,
      metalness: 0.86,
      roughness: 0.28,
      envMapIntensity: 0.62,
      side: THREE.DoubleSide,
    });
    const pilotCrownMesh = new THREE.Mesh(pilotCrownGeo, pilotCrownMat);
    pilotCrownMesh.position.set(0, 0.315, 0.005);
    this.hatCrownGroup.add(pilotCrownMesh);
    this.hatCrownGroup.visible = false;
    this.pilotGroup.add(this.hatCrownGroup);

    this.hatFlowerGroup = new THREE.Group();
    const petalGeo = new THREE.SphereGeometry(0.026, 8, 8);
    petalGeo.scale(1.2, 0.4, 0.65);
    const petalMat = new THREE.MeshStandardMaterial({ color: 0xff69b4, roughness: 0.4 });
    for (let i = 0; i < 5; i++) {
      const p = new THREE.Mesh(petalGeo, petalMat);
      p.position.set(-0.052, 0.31, 0.015);
      p.rotation.y = (i * Math.PI * 2) / 5;
      p.translateX(0.02);
      this.hatFlowerGroup.add(p);
    }
    this.hatFlowerGroup.visible = false;
    this.pilotGroup.add(this.hatFlowerGroup);

    this.hatWizardGroup = new THREE.Group();
    const wizMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.42 });
    const wizBrimGeo = new THREE.RingGeometry(0.052, 0.105, 16);
    const wizBrim = new THREE.Mesh(wizBrimGeo, wizMat);
    wizBrim.rotation.x = Math.PI * 0.5;
    wizBrim.position.set(0, 0.295, 0.005);
    const wizConeGeo = new THREE.ConeGeometry(0.058, 0.115, 12);
    const wizCone = new THREE.Mesh(wizConeGeo, wizMat);
    wizCone.position.set(0, 0.355, 0.005);
    this.hatWizardGroup.add(wizBrim, wizCone);
    this.hatWizardGroup.visible = false;
    this.pilotGroup.add(this.hatWizardGroup);

    const haloGeo = new THREE.TorusGeometry(0.08, 0.012, 10, 22);
    const haloMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 0.75,
      roughness: 0.12,
    });
    this.hatHaloMesh = new THREE.Mesh(haloGeo, haloMat);
    this.hatHaloMesh.rotation.x = Math.PI * 0.5;
    this.hatHaloMesh.position.set(0, 0.39, 0.005);
    this.hatHaloMesh.visible = false;
    this.pilotGroup.add(this.hatHaloMesh);

    this.hatPartyGroup = new THREE.Group();
    const partyConeGeo = new THREE.ConeGeometry(0.04, 0.095, 12);
    const partyConeMat = new THREE.MeshStandardMaterial({ color: 0xa855f7, roughness: 0.32 });
    const partyCone = new THREE.Mesh(partyConeGeo, partyConeMat);
    partyCone.position.set(-0.05, 0.355, -0.005);
    partyCone.rotation.z = 0.35;
    const partyPomGeo = new THREE.SphereGeometry(0.016, 8, 8);
    const partyPomMat = new THREE.MeshStandardMaterial({ color: 0xfacc15 });
    const partyPom = new THREE.Mesh(partyPomGeo, partyPomMat);
    partyPom.position.set(-0.08, 0.4, -0.005);
    this.hatPartyGroup.add(partyCone, partyPom);
    this.hatPartyGroup.visible = false;
    this.pilotGroup.add(this.hatPartyGroup);

    // 7. Compact Micro-Reticle & Subtle Rear Thruster Glow Vents on Saucer Aft Rim
    const reticleGeo = new THREE.RingGeometry(0.11, 0.126, 24);
    this.consoleReticle = new THREE.Mesh(reticleGeo, this.cherenkovMat);
    this.consoleReticle.position.set(0, 0.145, -0.245);
    this.consoleReticle.rotation.x = -0.55;
    this.consoleReticle.renderOrder = 21;
    this.craftGroup.add(this.consoleReticle);

    const plumeGeo = new THREE.ConeGeometry(0.036, 0.22, 10);
    plumeGeo.rotateX(Math.PI * 0.5);
    this.plumeLeft = new THREE.Mesh(plumeGeo, this.cherenkovMat);
    this.plumeLeft.position.set(-0.2, -0.02, 0.52);
    this.plumeLeft.renderOrder = 21;
    this.plumeRight = new THREE.Mesh(plumeGeo, this.cherenkovMat);
    this.plumeRight.position.set(0.2, -0.02, 0.52);
    this.plumeRight.renderOrder = 21;
    this.craftGroup.add(this.plumeLeft, this.plumeRight);

    // 8. Low-Profile Dorsal Micro-Beacon behind Pram Hood
    const spireGeo = new THREE.ConeGeometry(0.025, 0.09, 6);
    const spire = new THREE.Mesh(spireGeo, this.brassMat);
    spire.position.set(0, 0.11, 0.35);
    this.craftGroup.add(spire);

    this.dorsalBeaconMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    const beaconOrbGeo = new THREE.OctahedronGeometry(0.03, 0);
    const beaconOrb = new THREE.Mesh(beaconOrbGeo, this.dorsalBeaconMat);
    beaconOrb.position.set(0, 0.175, 0.35);
    this.craftGroup.add(beaconOrb);

    // 9. Retractable Tripod Landing Struts (tuck into hull in space; deploy to y = -0.26 on touchdown)
    this.landingStrutsGroup.name = 'ChronoVesselLandingStruts';
    const strutLegGeo = new THREE.CylinderGeometry(0.017, 0.013, 0.19, 8);
    const strutFootGeo = new THREE.CylinderGeometry(0.052, 0.062, 0.024, 12);
    const strutMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      metalness: 0.78,
      roughness: 0.32,
    });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
      const pivot = new THREE.Group();
      pivot.position.set(Math.cos(a) * 0.25, -0.09, Math.sin(a) * 0.25);
      pivot.rotation.y = -a;

      const leg = new THREE.Mesh(strutLegGeo, strutMat);
      leg.position.set(0.055, -0.075, 0);
      leg.rotation.z = 0.42;
      leg.castShadow = true;

      const foot = new THREE.Mesh(strutFootGeo, this.brassMat);
      foot.position.set(0.095, -0.158, 0);
      foot.castShadow = true;
      foot.receiveShadow = true;

      pivot.add(leg, foot);
      this.landingStrutPivots.push(pivot);
      this.landingStrutsGroup.add(pivot);
    }
    this.landingStrutsGroup.visible = false;
    this.craftGroup.add(this.landingStrutsGroup);

    // 10. Grounded Contact Shadow Disc (polygonOffset prevents Z-fighting on landing pads)
    const shadowDiscGeo = new THREE.CircleGeometry(0.56, 28);
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      color: 0x050b14,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.contactShadowMesh = new THREE.Mesh(shadowDiscGeo, this.contactShadowMat);
    this.contactShadowMesh.rotation.x = -Math.PI * 0.5;
    this.contactShadowMesh.position.set(0, -0.252, 0);
    this.contactShadowMesh.visible = false;
    this.craftGroup.add(this.contactShadowMesh);

    // 11. Lightweight Click/Tap Hit Proxy for boarding parked UFO in 3D
    const hitGeo = new THREE.CylinderGeometry(0.54, 0.54, 0.48, 12);
    const hitMat = new THREE.MeshBasicMaterial({
      visible: false,
    });
    this.hitMesh = new THREE.Mesh(hitGeo, hitMat);
    this.hitMesh.position.set(0, 0.04, 0);
    this.hitMesh.userData.parkedUfo = true;
    this.craftGroup.add(this.hitMesh);

    // 12. Supersonic Atmospheric Re-entry Plasma Bow-Shock Shield & Ionized Wake Cone
    const bowShockGeo = new THREE.SphereGeometry(
      0.56,
      28,
      14,
      0,
      Math.PI * 2,
      Math.PI * 0.42,
      Math.PI * 0.58
    );
    bowShockGeo.scale(1.06, 0.44, 1.06);
    this.reentryBowShockMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uHeat: { value: 0 },
        uMach: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vLocalPos;
        void main() {
          vUv = uv;
          vLocalPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vLocalPos;
        uniform float uTime;
        uniform float uHeat;
        uniform float uMach;

        float hash21(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }

        float vNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          if (uHeat <= 0.004) discard;
          // Stagnation core at bottom (vUv.y = 0) streaming radially up to rim (vUv.y = 1)
          float radial = clamp(length(vLocalPos.xz) / 0.58, 0.0, 1.0);
          float angle = atan(vLocalPos.z, vLocalPos.x);
          float flow = uTime * (4.5 + min(uMach, 25.0) * 0.25);
          float streakA = vNoise(vec2(angle * 4.5, radial * 5.0 - flow));
          float streakB = vNoise(vec2(angle * 9.0 + 1.7, radial * 9.5 - flow * 1.45));
          float turbulence = 0.62 + 0.38 * (streakA * 0.65 + streakB * 0.35);

          float rimEnvelope = smoothstep(1.0, 0.28, radial);
          float coreHot = smoothstep(0.75, 0.08, radial);
          float intensity = uHeat * turbulence * (0.45 + 0.75 * rimEnvelope);

          vec3 emberCol = vec3(1.0, 0.26, 0.05);
          vec3 plasmaOrange = vec3(1.0, 0.62, 0.14);
          vec3 solarCore = vec3(1.0, 0.96, 0.86);
          vec3 ionRim = vec3(0.72, 0.38, 1.0);

          vec3 col = mix(emberCol, plasmaOrange, smoothstep(0.15, 0.65, uHeat * turbulence));
          col = mix(col, solarCore, smoothstep(0.55, 0.98, uHeat * coreHot * turbulence));
          col += ionRim * smoothstep(0.55, 0.98, radial) * smoothstep(0.45, 0.95, uHeat) * 0.45;

          float alpha = clamp(intensity * smoothstep(1.02, 0.62, radial) * 0.88, 0.0, 0.92);
          gl_FragColor = vec4(col * (0.95 + 0.85 * uHeat), alpha);
        }
      `,
    });
    this.reentryBowShockMesh = new THREE.Mesh(bowShockGeo, this.reentryBowShockMat);
    this.reentryBowShockMesh.position.set(0, -0.045, 0);
    this.reentryBowShockMesh.renderOrder = 23;
    this.reentryBowShockMesh.visible = false;
    this.craftGroup.add(this.reentryBowShockMesh);

    const wakeGeo = new THREE.CylinderGeometry(0.74, 0.48, 1.25, 24, 1, true);
    this.reentryWakeMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uHeat: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform float uTime;
        uniform float uHeat;
        void main() {
          if (uHeat <= 0.008) discard;
          float angle = vUv.x * 6.2831853;
          float heightFade = (1.0 - smoothstep(0.0, 0.98, vUv.y)) * smoothstep(0.0, 0.14, vUv.y);
          float ribbons = 0.55 + 0.45 * sin(angle * 7.0 + uTime * 8.0 - vUv.y * 10.0)
                        * cos(angle * 4.0 - uTime * 6.0 - vUv.y * 7.0);
          vec3 col = mix(vec3(1.0, 0.34, 0.08), vec3(1.0, 0.78, 0.35), (1.0 - vUv.y) * uHeat);
          col = mix(col, vec3(0.66, 0.38, 1.0), smoothstep(0.45, 0.95, vUv.y) * 0.35);
          float alpha = heightFade * ribbons * uHeat * 0.42;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    this.reentryWakeMesh = new THREE.Mesh(wakeGeo, this.reentryWakeMat);
    this.reentryWakeMesh.position.set(0, 0.56, 0);
    this.reentryWakeMesh.renderOrder = 23;
    this.reentryWakeMesh.visible = false;
    this.craftGroup.add(this.reentryWakeMesh);

    this.geometriesToDispose.push(
      saucerGeo,
      hoodGeo,
      cushionRimGeo,
      astrolabeGeo,
      pramArchGeo,
      canopyGeo,
      nodeOrbGeo,
      ventralRingGeo,
      ventralCoreGeo,
      pilotTorsoGeo,
      pawGeo,
      pilotHeadGeo,
      pilotSnoutGeo,
      earGeo,
      visorGeo,
      headYuzuGeo,
      pilotCrownGeo,
      petalGeo,
      wizBrimGeo,
      wizConeGeo,
      haloGeo,
      partyConeGeo,
      partyPomGeo,
      reticleGeo,
      plumeGeo,
      spireGeo,
      beaconOrbGeo,
      strutLegGeo,
      strutFootGeo,
      shadowDiscGeo,
      hitGeo,
      bowShockGeo,
      wakeGeo
    );
    this.materialsToDispose.push(
      titaniumMat,
      pramShellMat,
      cushionMat,
      this.brassMat,
      this.canopyMat,
      this.furMat,
      this.snoutMat,
      this.cherenkovMat,
      this.visorMat,
      this.headYuzuMat,
      pilotCrownMat,
      petalMat,
      wizMat,
      haloMat,
      partyConeMat,
      partyPomMat,
      this.dorsalBeaconMat,
      strutMat,
      this.contactShadowMat,
      hitMat,
      this.reentryBowShockMat,
      this.reentryWakeMat
    );
  }

  public applyConfig(opts: ChronoVesselConfigOptions): void {
    if (typeof opts.vesselScale === 'number' && Number.isFinite(opts.vesselScale)) {
      this.baseVesselScale = Math.max(0.5, Math.min(2.0, opts.vesselScale));
      this.craftGroup.scale.setScalar(this.baseVesselScale);
    }
    if (typeof opts.vesselCherenkovHex === 'number') {
      this.cherenkovMat.color.setHex(opts.vesselCherenkovHex);
      this.cherenkovMat.emissive.setHex(opts.vesselCherenkovHex);
      this.visorMat.color.setHex(opts.vesselCherenkovHex);
      this.visorMat.emissive.setHex(opts.vesselCherenkovHex);
      this.dorsalBeaconMat.color.setHex(opts.vesselCherenkovHex);
      this.dorsalBeaconMat.emissive.setHex(opts.vesselCherenkovHex);
    }
    if (typeof opts.vesselBrassHex === 'number') {
      this.brassMat.color.setHex(opts.vesselBrassHex);
    }
    if (typeof opts.vesselCanopyHex === 'number') {
      this.canopyMat.color.setHex(opts.vesselCanopyHex);
    }
    if (typeof opts.furPrimaryHex === 'number') {
      this.furMat.color.setHex(opts.furPrimaryHex);
    }
    if (typeof opts.furSecondaryHex === 'number') {
      this.snoutMat.color.setHex(opts.furSecondaryHex);
    }
    if (typeof opts.pilotOrangeHex === 'number') {
      this.headYuzuMat.color.setHex(opts.pilotOrangeHex);
    }
    if (typeof opts.pilotHat === 'string') {
      this.hatCrownGroup.visible = opts.pilotHat === 'crown';
      this.hatFlowerGroup.visible = opts.pilotHat === 'flower';
      this.hatWizardGroup.visible = opts.pilotHat === 'wizard';
      this.hatHaloMesh.visible = opts.pilotHat === 'halo';
      this.hatPartyGroup.visible = opts.pilotHat === 'party';
    }
  }

  public setMode(mode: ChronoVesselViewMode): void {
    this.mode = mode;
  }

  public getMode(): ChronoVesselViewMode {
    return this.mode;
  }

  public setPilotVisible(visible: boolean): void {
    this.pilotGroup.visible = visible;
  }

  public isPilotVisible(): boolean {
    return this.pilotGroup.visible;
  }

  public setLandingGear(deploy01: number): void {
    const clamped = deploy01 <= 0 ? 0 : deploy01 >= 1 ? 1 : deploy01;
    this.landingGearDeploy01 = clamped;
    const showGear = clamped > 0.02;
    this.landingStrutsGroup.visible = showGear;
    if (showGear) {
      // Smooth vertical deploy from tucked underside (-0.01) to fully planted (y = -0.26 foot bottom)
      this.landingStrutsGroup.position.y = (1 - clamped) * 0.135;
      for (let i = 0; i < this.landingStrutPivots.length; i++) {
        this.landingStrutPivots[i].scale.set(0.65 + 0.35 * clamped, 0.35 + 0.65 * clamped, 0.65 + 0.35 * clamped);
      }
    }
    const showShadow = clamped > 0.25 && this.groundedIdle;
    this.contactShadowMesh.visible = showShadow;
    this.contactShadowMat.opacity = showShadow ? Math.min(0.42, (clamped - 0.25) * 0.56) : 0.0;
  }

  public setGroundedState(groundedIdle: boolean, thrusterPowerOverride: number | null = null): void {
    this.groundedIdle = groundedIdle;
    this.thrusterPowerOverride = thrusterPowerOverride;
    const showShadow = this.landingGearDeploy01 > 0.25 && groundedIdle;
    this.contactShadowMesh.visible = showShadow;
    this.contactShadowMat.opacity = showShadow ? Math.min(0.42, (this.landingGearDeploy01 - 0.25) * 0.56) : 0.0;
  }

  /**
   * Drives the supersonic atmospheric re-entry plasma bow-shock shield, ionized wake,
   * and aerodynamic micro-buffet in-place with zero heap allocations.
   */
  public setReentryHeat(heat01: number, machNumber: number = 0, buffet01: number = heat01): void {
    this.reentryHeat01 = Number.isFinite(heat01) ? Math.max(0, Math.min(1, heat01)) : 0;
    this.reentryMach = Number.isFinite(machNumber) ? Math.max(0, machNumber) : 0;
    this.reentryBuffet01 = Number.isFinite(buffet01) ? Math.max(0, Math.min(1, buffet01)) : 0;
  }

  public update(
    dt: number,
    scaleVelocity: number,
    steerInput: number,
    pitchInput: number
  ): void {
    this.simTime += dt;

    // Gentle equatorial saucer gyro precession; settles calmly when parked on the ground
    const gyroSpinRate = this.groundedIdle ? 0.14 : 0.65 + Math.abs(scaleVelocity) * 0.45;
    this.brassAstrolabe.rotation.z += dt * gyroSpinRate;
    this.brassAstrolabe.rotation.y = this.groundedIdle ? 0 : Math.sin(this.simTime * 1.2) * 0.08;
    this.consoleReticle.rotation.z -= dt * (this.groundedIdle ? 0.3 : 1.1);

    const targetRoll = this.groundedIdle
      ? 0
      : THREE.MathUtils.clamp(-steerInput * 0.36, -0.45, 0.45);
    const targetPitch = this.groundedIdle
      ? 0
      : THREE.MathUtils.clamp(pitchInput * 0.25 - scaleVelocity * 0.032, -0.38, 0.38);
    this.bankRoll = THREE.MathUtils.damp(this.bankRoll, targetRoll, 7.0, dt);
    this.bankPitch = THREE.MathUtils.damp(this.bankPitch, targetPitch, 7.0, dt);

    // Subtle high-frequency aerodynamic micro-buffet during hypersonic atmospheric re-entry
    const buffet = this.groundedIdle ? 0 : this.reentryBuffet01;
    const buffetRoll = buffet > 0.01 ? Math.sin(this.simTime * 39.0) * 0.022 * buffet : 0;
    const buffetPitch = buffet > 0.01 ? Math.cos(this.simTime * 31.0) * 0.018 * buffet : 0;
    const buffetY = buffet > 0.01 ? Math.sin(this.simTime * 47.0) * 0.011 * buffet : 0;

    this.craftGroup.rotation.z = this.bankRoll + buffetRoll;
    this.craftGroup.rotation.x = this.bankPitch + buffetPitch;
    // Planted firmly on landing struts when grounded; gentle hover pram bob when flying
    this.craftGroup.position.y = this.groundedIdle
      ? 0
      : Math.sin(this.simTime * 2.3) * 0.032 + buffetY;

    // Supersonic atmospheric re-entry plasma bow-shock shield & ionized wake
    const effectiveHeat = this.groundedIdle ? 0 : this.reentryHeat01 * this.hullOpacity;
    const showReentry = effectiveHeat > 0.006;
    this.reentryBowShockMesh.visible = showReentry;
    this.reentryWakeMesh.visible = showReentry && effectiveHeat > 0.04;
    if (showReentry) {
      this.reentryBowShockMat.uniforms.uTime.value = this.simTime;
      this.reentryBowShockMat.uniforms.uHeat.value = effectiveHeat;
      this.reentryBowShockMat.uniforms.uMach.value = this.reentryMach;
      const shockPulse = 1.0 + Math.sin(this.simTime * 26.0) * 0.024 * effectiveHeat;
      this.reentryBowShockMesh.scale.set(shockPulse, shockPulse, shockPulse);

      if (this.reentryWakeMesh.visible) {
        this.reentryWakeMat.uniforms.uTime.value = this.simTime;
        this.reentryWakeMat.uniforms.uHeat.value = effectiveHeat;
        const wakeLen = 0.65 + effectiveHeat * 0.85;
        this.reentryWakeMesh.scale.set(0.92 + effectiveHeat * 0.14, wakeLen, 0.92 + effectiveHeat * 0.14);
      }
    }

    // Reactive Cherenkov thruster vents & ventral anti-gravity pulse
    const thrustNorm =
      this.thrusterPowerOverride !== null
        ? THREE.MathUtils.clamp(this.thrusterPowerOverride, 0.0, 2.0)
        : this.groundedIdle
          ? 0.04
          : THREE.MathUtils.clamp(Math.abs(scaleVelocity) / 4.2, 0.12, 1.85);
    const flicker = 1.0 + Math.sin(this.simTime * 34.0) * 0.08;
    const showPlumes = thrustNorm > 0.08;
    this.plumeLeft.visible = showPlumes;
    this.plumeRight.visible = showPlumes;
    if (showPlumes) {
      const plumeZ = (0.28 + thrustNorm * 0.88) * flicker;
      this.plumeLeft.scale.set(0.75 + thrustNorm * 0.22, 0.75 + thrustNorm * 0.22, plumeZ);
      this.plumeRight.scale.set(0.75 + thrustNorm * 0.22, 0.75 + thrustNorm * 0.22, plumeZ);
    }
    const hoverPulse = this.groundedIdle
      ? 0.98 + Math.sin(this.simTime * 2.2) * 0.02
      : 0.96 + Math.sin(this.simTime * 6.0) * 0.05;
    this.ventralHoverRing.scale.setScalar(hoverPulse);
    this.cherenkovMat.emissiveIntensity = this.groundedIdle
      ? 0.42 + Math.sin(this.simTime * 2.4) * 0.12 + thrustNorm * 1.1
      : 1.1 + thrustNorm * 1.35 + effectiveHeat * 0.9;
    this.dorsalBeaconMat.emissiveIntensity = this.groundedIdle
      ? 0.85 + Math.sin(this.simTime * 3.1) * 0.55
      : 1.45;

    // Smoothly fade craft hull in Telescope view so central astronomical optics stay clear
    const targetOpacity = this.mode === 'telescope_first_person' ? 0.0 : 1.0;
    this.hullOpacity = THREE.MathUtils.damp(this.hullOpacity, targetOpacity, 10.0, dt);
    this.root.visible = this.hullOpacity > 0.02;
    this.canopyMat.opacity = 0.3 * this.hullOpacity;
  }

  public dispose(): void {
    for (let i = 0; i < this.geometriesToDispose.length; i++) {
      this.geometriesToDispose[i].dispose();
    }
    for (let i = 0; i < this.materialsToDispose.length; i++) {
      this.materialsToDispose[i].dispose();
    }
  }
}

export interface EmissiveLightHandle {
  color: THREE.Color;
  intensity: number;
  visible: boolean;
}

export interface SanctuaryChronoPadSystem {
  group: THREE.Group;
  ringMat: THREE.MeshStandardMaterial;
  beaconLight: EmissiveLightHandle;
  wx: number;
  wz: number;
  radius: number;
  update: (dt: number, docked: boolean, cherenkovHex?: number) => void;
  dispose: () => void;
}

/**
 * Grounded basalt-and-brass landing pad in Sanctuary with bottom-center pivot (y = 0)
 * and polygonOffset rings so coplanar surfaces never Z-fight.
 */
export function createSanctuaryChronoPad(
  wx: number,
  wz: number
): SanctuaryChronoPadSystem {
  const group = new THREE.Group();
  group.name = 'SanctuaryChronoPad';
  group.position.set(wx, 0, wz);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const plinthGeo = new THREE.CylinderGeometry(2.35, 2.65, 0.22, 24);
  const plinthMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.45,
    roughness: 0.58,
  });
  const plinth = new THREE.Mesh(plinthGeo, plinthMat);
  plinth.position.y = 0.11;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  group.add(plinth);

  const brassRimGeo = new THREE.TorusGeometry(2.2, 0.07, 10, 36);
  const brassRimMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    metalness: 0.86,
    roughness: 0.28,
    envMapIntensity: 0.62,
  });
  const brassRim = new THREE.Mesh(brassRimGeo, brassRimMat);
  brassRim.rotation.x = Math.PI * 0.5;
  brassRim.position.y = 0.22;
  group.add(brassRim);

  const glyphGeo = new THREE.RingGeometry(1.15, 1.48, 32);
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0x06b6d4,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.15,
    roughness: 0.25,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    side: THREE.DoubleSide,
  });
  const glyphRing = new THREE.Mesh(glyphGeo, ringMat);
  glyphRing.rotation.x = -Math.PI * 0.5;
  glyphRing.position.y = 0.225;
  group.add(glyphRing);

  const postGeo = new THREE.CylinderGeometry(0.06, 0.08, 0.55, 8);
  const bulbGeo = new THREE.SphereGeometry(0.09, 10, 8);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const px = Math.cos(a) * 2.15;
    const pz = Math.sin(a) * 2.15;
    const post = new THREE.Mesh(postGeo, brassRimMat);
    post.position.set(px, 0.28, pz);
    const bulb = new THREE.Mesh(bulbGeo, ringMat);
    bulb.position.set(px, 0.58, pz);
    group.add(post, bulb);
  }

  // Zero-light-cost additive beacon glow disc + halo sphere (replaces THREE.PointLight so entering
  // Forest Games never flips NUM_POINT_LIGHTS and triggers a full-scene shader recompile storm)
  const glowDiscGeo = new THREE.CircleGeometry(3.4, 24);
  const glowDiscMat = new THREE.MeshBasicMaterial({
    color: 0x06b6d4,
    transparent: true,
    opacity: 0.22,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  const glowDisc = new THREE.Mesh(glowDiscGeo, glowDiscMat);
  glowDisc.rotation.x = -Math.PI * 0.5;
  glowDisc.position.y = 0.24;
  glowDisc.matrixAutoUpdate = false;
  glowDisc.updateMatrix();
  group.add(glowDisc);

  const haloGeo = new THREE.SphereGeometry(0.46, 12, 10);
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0x06b6d4,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  haloMesh.position.set(0, 0.85, 0);
  haloMesh.matrixAutoUpdate = false;
  haloMesh.updateMatrix();
  group.add(haloMesh);

  let beaconIntensity = 0.75;
  let beaconVisible = true;
  const beaconColor = new THREE.Color(0x06b6d4);
  const syncBeaconGlow = () => {
    const clamped = Math.max(0, Math.min(2.0, beaconIntensity));
    const show = beaconVisible && clamped > 0.005;
    glowDisc.visible = show;
    haloMesh.visible = show;
    if (show) {
      glowDiscMat.color.copy(beaconColor);
      haloMat.color.copy(beaconColor);
      glowDiscMat.opacity = Math.min(0.42, clamped * 0.22);
      haloMat.opacity = Math.min(0.48, clamped * 0.28);
    }
  };
  const beaconLight: EmissiveLightHandle = {
    color: beaconColor,
    get intensity() {
      return beaconIntensity;
    },
    set intensity(v: number) {
      beaconIntensity = v;
      syncBeaconGlow();
    },
    get visible() {
      return beaconVisible;
    },
    set visible(v: boolean) {
      beaconVisible = v;
      syncBeaconGlow();
    },
  };

  geos.push(plinthGeo, brassRimGeo, glyphGeo, postGeo, bulbGeo, glowDiscGeo, haloGeo);
  mats.push(plinthMat, brassRimMat, ringMat, glowDiscMat, haloMat);

  // SanctuaryChronoPad geometry is completely stationary (update() only modulates emissive/opacity).
  group.updateMatrixWorld(true);
  group.traverse((node) => {
    node.updateMatrix();
    node.matrixAutoUpdate = false;
  });

  let phase = 0;
  return {
    group,
    ringMat,
    beaconLight,
    wx,
    wz,
    radius: 2.65,
    update(dt: number, docked: boolean, cherenkovHex?: number) {
      phase += dt * (docked ? 1.8 : 4.2);
      if (typeof cherenkovHex === 'number') {
        ringMat.color.setHex(cherenkovHex);
        ringMat.emissive.setHex(cherenkovHex);
        beaconColor.setHex(cherenkovHex);
      }
      const pulse = 0.85 + Math.sin(phase) * 0.28;
      ringMat.emissiveIntensity = (docked ? 0.95 : 1.55) * pulse;
      beaconLight.intensity = (docked ? 0.65 : 1.25) * pulse;
    },
    dispose() {
      for (let i = 0; i < geos.length; i++) geos[i].dispose();
      for (let i = 0; i < mats.length; i++) mats[i].dispose();
    },
  };
}
