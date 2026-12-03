/**
 * Pooled, zero-allocation 3D renderer for Capytorio Meadow Sausage Dogs,
 * wild Sausage Dog Kennels, carried fallen oranges, and non-lethal turret tracers.
 *
 * Routed into the lazy `feature-capytorio-dogs` bundle chunk in `vite.config.ts`.
 */
import * as THREE from 'three';
import {
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
} from '../CapytorioData';
import {
  MAX_ACTIVE_SAUSAGE_DOGS,
  MAX_SAUSAGE_DOG_KENNELS,
  SAUSAGE_DOG_KENNEL_SCALE,
  SAUSAGE_DOG_VISUAL_SCALE,
  type CapytorioSausageDogSystem,
} from './CapytorioSausageDogSystem';

const MAX_TORSO_SEGMENTS = MAX_ACTIVE_SAUSAGE_DOGS * 26;
const MAX_CARRIED_ORANGES = MAX_ACTIVE_SAUSAGE_DOGS * 24;
const MAX_TURRET_TRACERS = 24;

interface PooledDogVisual {
  headGroup: THREE.Group;
  earLeft: THREE.Mesh;
  earRight: THREE.Mesh;
  frontLegLeft: THREE.Mesh;
  frontLegRight: THREE.Mesh;
  alertHalo: THREE.Mesh;
  cabooseGroup: THREE.Group;
  rearLegLeft: THREE.Mesh;
  rearLegRight: THREE.Mesh;
  tailPivot: THREE.Group;
}

const _dummy = new THREE.Object3D();

export class CapytorioSausageDogRenderer {
  public readonly root = new THREE.Group();

  private readonly sharedGeos: THREE.BufferGeometry[] = [];
  private readonly sharedMats: THREE.Material[] = [];
  private readonly kennelPool: THREE.Group[] = [];
  private readonly dogPool: PooledDogVisual[] = [];
  private readonly torsoInstanced: THREE.InstancedMesh;
  private readonly carriedOrangeInstanced: THREE.InstancedMesh;
  private readonly carriedLeafInstanced: THREE.InstancedMesh;
  private readonly tracerLine: THREE.LineSegments;
  private readonly tracerPositions: Float32Array;
  private readonly tracerColors: Float32Array;

  constructor() {
    this.root.name = 'CapytorioSausageDogRoot';

    // Shared PBR materials
    const furMat = new THREE.MeshStandardMaterial({
      color: 0xc26d1f,
      roughness: 0.72,
      metalness: 0.04,
    });
    const darkFurMat = new THREE.MeshStandardMaterial({
      color: 0x5c2c0c,
      roughness: 0.78,
      metalness: 0.04,
    });
    const bellyMat = new THREE.MeshStandardMaterial({
      color: 0xe7a258,
      roughness: 0.76,
      metalness: 0.02,
    });
    const noseEyeMat = new THREE.MeshStandardMaterial({
      color: 0x18181b,
      roughness: 0.25,
      metalness: 0.12,
    });
    const collarMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.45,
      metalness: 0.15,
    });
    const alertMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xfb923c,
      emissiveIntensity: 1.3,
      roughness: 0.25,
      metalness: 0.08,
    });
    const orangeMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 0.26,
      roughness: 0.36,
      metalness: 0.06,
    });
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      roughness: 0.6,
      metalness: 0.04,
    });
    const kennelWoodMat = new THREE.MeshStandardMaterial({
      color: 0x8b5a2b,
      roughness: 0.86,
      metalness: 0.04,
    });
    const kennelRoofMat = new THREE.MeshStandardMaterial({
      color: 0xb45309,
      roughness: 0.74,
      metalness: 0.08,
    });
    const kennelDoorMat = new THREE.MeshStandardMaterial({
      color: 0x1c140e,
      roughness: 0.95,
      metalness: 0.02,
    });
    const tracerMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
    });

    this.sharedMats.push(
      furMat,
      darkFurMat,
      bellyMat,
      noseEyeMat,
      collarMat,
      alertMat,
      orangeMat,
      leafMat,
      kennelWoodMat,
      kennelRoofMat,
      kennelDoorMat,
      tracerMat
    );

    // Shared geometries for Sausage Dog heads, limbs, segments, oranges, and Kennels
    const headGeo = new THREE.SphereGeometry(0.28, 10, 8);
    headGeo.scale(0.92, 0.92, 1.12);
    const snoutGeo = new THREE.CylinderGeometry(0.11, 0.16, 0.38, 8);
    snoutGeo.rotateX(Math.PI * 0.5);
    const noseGeo = new THREE.SphereGeometry(0.068, 7, 6);
    const eyeGeo = new THREE.SphereGeometry(0.045, 6, 5);
    const earGeo = new THREE.BoxGeometry(0.09, 0.32, 0.2);
    const collarGeo = new THREE.TorusGeometry(0.24, 0.048, 6, 12);
    const legGeo = new THREE.CapsuleGeometry(0.068, 0.16, 4, 6);
    const chestGeo = new THREE.CapsuleGeometry(0.24, 0.32, 6, 8);
    chestGeo.rotateX(Math.PI * 0.5);
    const alertGeo = new THREE.OctahedronGeometry(0.14, 0);
    const rumpGeo = new THREE.SphereGeometry(0.25, 9, 7);
    rumpGeo.scale(0.96, 0.92, 1.08);
    const tailGeo = new THREE.CapsuleGeometry(0.045, 0.24, 4, 6);

    const torsoGeo = new THREE.CapsuleGeometry(0.245, 0.44, 6, 10);
    torsoGeo.rotateX(Math.PI * 0.5);

    const orangeGeo = new THREE.SphereGeometry(0.22, 8, 6);
    orangeGeo.scale(1.04, 0.92, 1.02);
    const leafGeo = new THREE.BoxGeometry(0.12, 0.04, 0.07);

    // Kennel geometries
    const kBaseGeo = new THREE.BoxGeometry(2.6, 1.45, 2.5);
    const kRoofGeo = new THREE.ConeGeometry(2.25, 1.15, 4);
    kRoofGeo.rotateY(Math.PI * 0.25);
    const kDoorGeo = new THREE.BoxGeometry(1.05, 0.98, 0.22);
    const kCrestGeo = new THREE.SphereGeometry(0.24, 8, 6);

    this.sharedGeos.push(
      headGeo,
      snoutGeo,
      noseGeo,
      eyeGeo,
      earGeo,
      collarGeo,
      legGeo,
      chestGeo,
      alertGeo,
      rumpGeo,
      tailGeo,
      torsoGeo,
      orangeGeo,
      leafGeo,
      kBaseGeo,
      kRoofGeo,
      kDoorGeo,
      kCrestGeo
    );

    // Instanced sausage torso segments
    this.torsoInstanced = new THREE.InstancedMesh(torsoGeo, furMat, MAX_TORSO_SEGMENTS);
    this.torsoInstanced.frustumCulled = false;
    this.torsoInstanced.count = 0;
    this.torsoInstanced.castShadow = true;
    this.torsoInstanced.receiveShadow = true;
    this.torsoInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.torsoInstanced);

    // Instanced carried oranges perched on Sausage Dog backs
    this.carriedOrangeInstanced = new THREE.InstancedMesh(
      orangeGeo,
      orangeMat,
      MAX_CARRIED_ORANGES
    );
    this.carriedOrangeInstanced.frustumCulled = false;
    this.carriedOrangeInstanced.count = 0;
    this.carriedOrangeInstanced.castShadow = true;
    this.carriedOrangeInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.carriedOrangeInstanced);

    this.carriedLeafInstanced = new THREE.InstancedMesh(leafGeo, leafMat, MAX_CARRIED_ORANGES);
    this.carriedLeafInstanced.frustumCulled = false;
    this.carriedLeafInstanced.count = 0;
    this.carriedLeafInstanced.userData.ignoreCameraFade = true;
    this.root.add(this.carriedLeafInstanced);

    // Pool Kennels
    for (let i = 0; i < MAX_SAUSAGE_DOG_KENNELS; i++) {
      const g = new THREE.Group();
      g.visible = false;
      g.userData.ignoreCameraFade = true;

      const body = new THREE.Mesh(kBaseGeo, kennelWoodMat);
      body.position.y = 0.725;
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);

      const roof = new THREE.Mesh(kRoofGeo, kennelRoofMat);
      roof.position.y = 1.92;
      roof.castShadow = true;
      g.add(roof);

      const door = new THREE.Mesh(kDoorGeo, kennelDoorMat);
      door.position.set(0, 0.5, 1.2);
      g.add(door);

      const crest = new THREE.Mesh(kCrestGeo, orangeMat);
      crest.position.set(0, 1.24, 1.28);
      g.add(crest);

      this.root.add(g);
      this.kennelPool.push(g);
    }

    // Pool Sausage Dog heads & cabooses
    for (let i = 0; i < MAX_ACTIVE_SAUSAGE_DOGS; i++) {
      const headGroup = new THREE.Group();
      headGroup.visible = false;
      headGroup.userData.ignoreCameraFade = true;

      const chest = new THREE.Mesh(chestGeo, furMat);
      chest.position.set(0, 0.36, -0.08);
      chest.castShadow = true;
      headGroup.add(chest);

      const collar = new THREE.Mesh(collarGeo, collarMat);
      collar.position.set(0, 0.42, 0.14);
      headGroup.add(collar);

      const skull = new THREE.Mesh(headGeo, furMat);
      skull.position.set(0, 0.56, 0.28);
      skull.castShadow = true;
      headGroup.add(skull);

      const snout = new THREE.Mesh(snoutGeo, bellyMat);
      snout.position.set(0, 0.51, 0.56);
      headGroup.add(snout);

      const nose = new THREE.Mesh(noseGeo, noseEyeMat);
      nose.position.set(0, 0.54, 0.76);
      headGroup.add(nose);

      const eyeL = new THREE.Mesh(eyeGeo, noseEyeMat);
      eyeL.position.set(-0.14, 0.62, 0.48);
      headGroup.add(eyeL);
      const eyeR = new THREE.Mesh(eyeGeo, noseEyeMat);
      eyeR.position.set(0.14, 0.62, 0.48);
      headGroup.add(eyeR);

      const earLeft = new THREE.Mesh(earGeo, darkFurMat);
      earLeft.position.set(-0.24, 0.48, 0.24);
      earLeft.rotation.z = 0.28;
      headGroup.add(earLeft);

      const earRight = new THREE.Mesh(earGeo, darkFurMat);
      earRight.position.set(0.24, 0.48, 0.24);
      earRight.rotation.z = -0.28;
      headGroup.add(earRight);

      const frontLegLeft = new THREE.Mesh(legGeo, darkFurMat);
      frontLegLeft.position.set(-0.17, 0.16, 0.08);
      headGroup.add(frontLegLeft);

      const frontLegRight = new THREE.Mesh(legGeo, darkFurMat);
      frontLegRight.position.set(0.17, 0.16, 0.08);
      headGroup.add(frontLegRight);

      const alertHalo = new THREE.Mesh(alertGeo, alertMat);
      alertHalo.position.set(0, 1.08, 0.35);
      alertHalo.visible = false;
      headGroup.add(alertHalo);

      this.root.add(headGroup);

      // Caboose / rump / rear legs / wagging tail
      const cabooseGroup = new THREE.Group();
      cabooseGroup.visible = false;
      cabooseGroup.userData.ignoreCameraFade = true;

      const rump = new THREE.Mesh(rumpGeo, furMat);
      rump.position.set(0, 0.36, 0);
      rump.castShadow = true;
      cabooseGroup.add(rump);

      const rearLegLeft = new THREE.Mesh(legGeo, darkFurMat);
      rearLegLeft.position.set(-0.17, 0.16, -0.04);
      cabooseGroup.add(rearLegLeft);

      const rearLegRight = new THREE.Mesh(legGeo, darkFurMat);
      rearLegRight.position.set(0.17, 0.16, -0.04);
      cabooseGroup.add(rearLegRight);

      const tailPivot = new THREE.Group();
      tailPivot.position.set(0, 0.44, -0.24);
      const tailMesh = new THREE.Mesh(tailGeo, darkFurMat);
      tailMesh.position.set(0, 0.11, -0.08);
      tailMesh.rotation.x = -0.7;
      tailPivot.add(tailMesh);
      cabooseGroup.add(tailPivot);

      this.root.add(cabooseGroup);

      this.dogPool.push({
        headGroup,
        earLeft,
        earRight,
        frontLegLeft,
        frontLegRight,
        alertHalo,
        cabooseGroup,
        rearLegLeft,
        rearLegRight,
        tailPivot,
      });
    }

    // Non-lethal turret pop beam tracers
    this.tracerPositions = new Float32Array(MAX_TURRET_TRACERS * 2 * 3);
    this.tracerColors = new Float32Array(MAX_TURRET_TRACERS * 2 * 3);
    const tracerGeo = new THREE.BufferGeometry();
    tracerGeo.setAttribute('position', new THREE.BufferAttribute(this.tracerPositions, 3));
    tracerGeo.setAttribute('color', new THREE.BufferAttribute(this.tracerColors, 3));
    tracerGeo.setDrawRange(0, 0);
    this.sharedGeos.push(tracerGeo);
    this.tracerLine = new THREE.LineSegments(tracerGeo, tracerMat);
    this.tracerLine.frustumCulled = false;
    this.root.add(this.tracerLine);
  }

  public sync(
    system: CapytorioSausageDogSystem,
    camX: number,
    camZ: number,
    timeSec: number,
    visible: boolean,
    subPixelShrink: number = 1.0
  ): void {
    this.root.visible = visible;
    if (!visible) return;

    const maxVisDist = 180;
    const camLocalX = camX - CAPYTORIO_WORLD_ORIGIN_X;
    const camLocalZ = camZ - CAPYTORIO_WORLD_ORIGIN_Z;

    const dogScale = SAUSAGE_DOG_VISUAL_SCALE * subPixelShrink;
    const kennelScale = SAUSAGE_DOG_KENNEL_SCALE * subPixelShrink;
    const carriedOrangeScale = 1.15 * subPixelShrink;

    // 1. Sync pooled Kennels
    let kennelVisIdx = 0;
    for (let i = 0; i < system.kennels.length && kennelVisIdx < this.kennelPool.length; i++) {
      const k = system.kennels[i];
      if (
        Math.abs(k.lx - camLocalX) > maxVisDist ||
        Math.abs(k.lz - camLocalZ) > maxVisDist
      ) {
        continue;
      }
      const mesh = this.kennelPool[kennelVisIdx++];
      mesh.visible = true;
      mesh.position.set(
        CAPYTORIO_WORLD_ORIGIN_X + k.lx,
        0,
        CAPYTORIO_WORLD_ORIGIN_Z + k.lz
      );
      mesh.rotation.set(0, k.yaw, 0);
      mesh.scale.setScalar(kennelScale);
    }
    for (let i = kennelVisIdx; i < this.kennelPool.length; i++) {
      this.kennelPool[i].visible = false;
    }

    // 2. Sync pooled Meadow Sausage Dogs + instanced torso segments + carried oranges
    let dogVisIdx = 0;
    let torsoCount = 0;
    let orangeCount = 0;

    for (let i = 0; i < system.dogs.length && dogVisIdx < this.dogPool.length; i++) {
      const dog = system.dogs[i];
      if (
        Math.abs(dog.lx - camLocalX) > maxVisDist ||
        Math.abs(dog.lz - camLocalZ) > maxVisDist
      ) {
        continue;
      }

      const vis = this.dogPool[dogVisIdx++];
      const hopY = dog.hopHeight;
      const stride = Math.sin(dog.gaitPhase) * 0.55;
      const strideOpp = -stride;

      // Head & front legs
      vis.headGroup.visible = true;
      vis.headGroup.position.set(
        CAPYTORIO_WORLD_ORIGIN_X + dog.spineX[0],
        hopY,
        CAPYTORIO_WORLD_ORIGIN_Z + dog.spineZ[0]
      );
      vis.headGroup.rotation.set(
        dog.state === 'nibbling_orange' ? Math.sin(timeSec * 22 + dog.uid) * 0.22 : 0,
        dog.spineYaw[0],
        0
      );
      vis.headGroup.scale.setScalar(dogScale);
      vis.frontLegLeft.rotation.x = stride;
      vis.frontLegRight.rotation.x = strideOpp;

      const earBounce =
        Math.abs(Math.sin(dog.gaitPhase)) * 0.22 + dog.orangeAlert01 * 0.28;
      vis.earLeft.rotation.z = 0.28 + earBounce;
      vis.earRight.rotation.z = -0.28 - earBounce;

      // Alert indicator bobbing brightly when locked onto fallen oranges or rolling orange trees
      if (dog.orangeAlert01 > 0.25) {
        vis.alertHalo.visible = true;
        vis.alertHalo.position.y = 1.04 + Math.sin(timeSec * 9.5 + dog.uid) * 0.08;
        vis.alertHalo.rotation.y = timeSec * 4.5;
        vis.alertHalo.scale.setScalar((0.65 + dog.orangeAlert01 * 0.45) * 0.62);
      } else {
        vis.alertHalo.visible = false;
      }

      // Intermediate sausage torso segments (nodes 1 .. activeSpineNodes - 2)
      const lastNode = dog.activeSpineNodes - 1;
      for (let n = 1; n < lastNode; n++) {
        const sx = CAPYTORIO_WORLD_ORIGIN_X + dog.spineX[n];
        const sz = CAPYTORIO_WORLD_ORIGIN_Z + dog.spineZ[n];
        const syaw = dog.spineYaw[n];
        const segBob = hopY + Math.sin(dog.gaitPhase - n * 0.55) * 0.04;

        if (torsoCount < MAX_TORSO_SEGMENTS) {
          _dummy.position.set(sx, 0.36 * dogScale + segBob, sz);
          _dummy.rotation.set(0, syaw, 0);
          _dummy.scale.setScalar(dogScale);
          _dummy.updateMatrix();
          this.torsoInstanced.setMatrixAt(torsoCount++, _dummy.matrix);
        }

        // Render carried fallen orange visibly perched right on top of this sausage back segment!
        const carriedIdx = n - 1;
        if (carriedIdx < dog.carriedItems.length && orangeCount < MAX_CARRIED_ORANGES) {
          const backTopY = 0.605 * dogScale + segBob;
          _dummy.position.set(sx, backTopY + 0.19 * subPixelShrink, sz);
          _dummy.rotation.set(0, syaw + carriedIdx * 0.7, 0);
          _dummy.scale.setScalar(carriedOrangeScale);
          _dummy.updateMatrix();
          this.carriedOrangeInstanced.setMatrixAt(orangeCount, _dummy.matrix);

          _dummy.position.set(sx, backTopY + 0.42 * subPixelShrink, sz);
          _dummy.rotation.set(0.15, syaw + 0.6, 0.2);
          _dummy.scale.setScalar(carriedOrangeScale);
          _dummy.updateMatrix();
          this.carriedLeafInstanced.setMatrixAt(orangeCount, _dummy.matrix);
          orangeCount++;
        }
      }

      // Caboose / rear legs / wagging tail
      vis.cabooseGroup.visible = true;
      vis.cabooseGroup.position.set(
        CAPYTORIO_WORLD_ORIGIN_X + dog.spineX[lastNode],
        hopY,
        CAPYTORIO_WORLD_ORIGIN_Z + dog.spineZ[lastNode]
      );
      vis.cabooseGroup.rotation.set(0, dog.spineYaw[lastNode], 0);
      vis.cabooseGroup.scale.setScalar(dogScale);
      vis.rearLegLeft.rotation.x = strideOpp;
      vis.rearLegRight.rotation.x = stride;
      const wagSpeed = dog.orangeAlert01 > 0.3 ? 16.0 : 8.5;
      vis.tailPivot.rotation.y = Math.sin(timeSec * wagSpeed + dog.uid * 1.9) * 0.62;
    }

    for (let i = dogVisIdx; i < this.dogPool.length; i++) {
      this.dogPool[i].headGroup.visible = false;
      this.dogPool[i].cabooseGroup.visible = false;
    }

    this.torsoInstanced.count = torsoCount;
    this.torsoInstanced.instanceMatrix.needsUpdate = true;
    this.carriedOrangeInstanced.count = orangeCount;
    this.carriedOrangeInstanced.instanceMatrix.needsUpdate = true;
    this.carriedLeafInstanced.count = orangeCount;
    this.carriedLeafInstanced.instanceMatrix.needsUpdate = true;

    // 3. Sync turret tracer lines
    const shotCount = Math.min(MAX_TURRET_TRACERS, system.turretShots.length);
    for (let i = 0; i < shotCount; i++) {
      const s = system.turretShots[i];
      const base = i * 6;
      this.tracerPositions[base + 0] = CAPYTORIO_WORLD_ORIGIN_X + s.fromLx;
      this.tracerPositions[base + 1] = 1.45;
      this.tracerPositions[base + 2] = CAPYTORIO_WORLD_ORIGIN_Z + s.fromLz;
      this.tracerPositions[base + 3] = CAPYTORIO_WORLD_ORIGIN_X + s.toLx;
      this.tracerPositions[base + 4] = 0.55 * SAUSAGE_DOG_VISUAL_SCALE;
      this.tracerPositions[base + 5] = CAPYTORIO_WORLD_ORIGIN_Z + s.toLz;

      const r = s.kind === 'laser' ? 1.0 : 1.0;
      const g = s.kind === 'laser' ? 0.25 : 0.78;
      const b = s.kind === 'laser' ? 0.3 : 0.24;
      this.tracerColors[base + 0] = r;
      this.tracerColors[base + 1] = g;
      this.tracerColors[base + 2] = b;
      this.tracerColors[base + 3] = r;
      this.tracerColors[base + 4] = g;
      this.tracerColors[base + 5] = b;
    }
    const posAttr = this.tracerLine.geometry.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = this.tracerLine.geometry.getAttribute('color') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    this.tracerLine.geometry.setDrawRange(0, shotCount * 2);
  }

  public dispose(): void {
    for (let i = 0; i < this.sharedGeos.length; i++) {
      this.sharedGeos[i].dispose();
    }
    for (let i = 0; i < this.sharedMats.length; i++) {
      this.sharedMats[i].dispose();
    }
  }
}
