/**
 * Zero-allocation GPU-instanced renderer for Living Bio-World Workshop & Smelter life:
 * - Wild-identical animated Sausage Dogs sitting directly on the meadow grass at every
 *   Dog-Workbench Assembler and Blacksmith Dog Smelter (exact same sculpted dachshund
 *   proportions, coat colors, floppy dark ears, red collar, snout, eyes, legs, paws, and
 *   wagging tail as `CapytorioSausageDogRenderer` at `SAUSAGE_DOG_VISUAL_SCALE = 1.85`).
 * - Live Input Buffer Stack & Output Buffer Stack pushed directly into the shared 3D item
 *   pool (`CapytorioSharedItemPoolWriter`) so real ore nuggets, gears, circuits, flasks,
 *   and plates physically pile up on the grass beside every machine.
 * - Craft-cycle work animations driven by `m.craftProgress`:
 *   - Assemblers: dog turns to grab an input item, carries it onto the workbench, works on
 *     it with alternating front paws & head bob, then stacks the finished product onto the
 *     output pile.
 *   - Furnaces/Smelters: dog feeds raw ore into the glowing furnace, then the smelter pours
 *     a shimmering stream of liquid molten ore from its iron spout into open-top square
 *     cast-iron moulds where the molten pool rises, cools from glowing orange-gold into a
 *     gleaming metal plate, and gets lifted by the dog onto the output plate stack!
 *
 * Chunk target: `feature-capytorio-bio-3d`.
 */

import * as THREE from 'three';
import {
  ALL_RECIPE_BY_ID,
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
  getCapytorioItemMeta,
  type CapytorioItemId,
  type CapytorioRecipeId,
} from '../../core/CapytorioData';
import type { CapytorioSharedItemPoolWriter } from '../../dogs/CapytorioDogContracts';
import type { CapytorioDogMinerSystem } from '../CapytorioDogMinerSystem';

/** Matches `SAUSAGE_DOG_VISUAL_SCALE` in `CapytorioSausageDogSystem.ts` so workshop dogs are 1:1 identical to wild dogs. */
const WORK_DOG_VISUAL_SCALE = 1.85;
const MAX_WORKSHOP_DOGS = 512;
const MAX_WORKSHOP_EARS = MAX_WORKSHOP_DOGS * 2;
const MAX_WORKSHOP_LEGS = MAX_WORKSHOP_DOGS * 4;
const MAX_POUR_STREAMS = 256;
const MAX_MOULD_INGOTS = 512;
const MAX_STACK_ITEMS_PER_SIDE = 8;

const DEFAULT_WILD_COAT_HEX = 0xd97706;
const MOLTEN_BRIGHT_HEX = 0xff9e2c;
const MOLTEN_CHERRY_HEX = 0xd9381e;

const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _mat4 = new THREE.Matrix4();
const _color = new THREE.Color();
const _coolColorA = new THREE.Color();
const _coolColorB = new THREE.Color();
const _localOut = { x: 0, y: 0, z: 0 };

export interface BioWorkshopMachineLike {
  id: number;
  type: string;
  variantItemId?: string;
  gx: number;
  gz: number;
  dir: 0 | 1 | 2 | 3;
  recipeId?: CapytorioRecipeId;
  craftProgress: number;
  inputBuffer: Partial<Record<CapytorioItemId, number>>;
  outputBuffer: Partial<Record<CapytorioItemId, number>>;
}

export interface BioWorkshopSyncParams {
  machines: Iterable<BioWorkshopMachineLike>;
  dogMinerSystem: CapytorioDogMinerSystem;
  itemPoolWriter: CapytorioSharedItemPoolWriter;
  camX: number;
  camZ: number;
  timeSec: number;
  dogWorkShiftsEnabled: boolean;
  hasNativeKennels: boolean;
  getMachineFootprint: (m: BioWorkshopMachineLike) => { width: number; height: number };
  getTerrainYAtLocal: (lx: number, lz: number) => number;
  maxViewDistMeters?: number;
}

function isBioWorkshopAssembler(variantId: string | undefined): boolean {
  return (
    variantId === 'assembling_machine_1' ||
    variantId === 'assembling_machine_2' ||
    variantId === 'assembling_machine_3'
  );
}

function isBioWorkshopFurnace(variantId: string | undefined): boolean {
  return (
    variantId === 'stone_furnace' ||
    variantId === 'steel_furnace' ||
    variantId === 'electric_furnace'
  );
}

function isFurnaceFuelItem(id: string): boolean {
  return (
    id === 'coal' ||
    id === 'wood' ||
    id === 'solid_fuel' ||
    id === 'rocket_fuel' ||
    id === 'nuclear_fuel'
  );
}

function firstItemInBuffer(
  buf: Partial<Record<CapytorioItemId, number>> | undefined,
  skipFuel = false
): CapytorioItemId | null {
  if (!buf) return null;
  let fallbackFuel: CapytorioItemId | null = null;
  for (const key in buf) {
    const qty = buf[key as CapytorioItemId];
    if (typeof qty === 'number' && qty > 0) {
      if (skipFuel && isFurnaceFuelItem(key)) {
        if (!fallbackFuel) fallbackFuel = key as CapytorioItemId;
        continue;
      }
      return key as CapytorioItemId;
    }
  }
  return fallbackFuel;
}

function inferSmeltOutputFromInput(inputId: CapytorioItemId | null): CapytorioItemId {
  if (inputId === 'copper_ore') return 'copper_plate';
  if (inputId === 'stone') return 'stone_brick';
  if (inputId === 'iron_plate') return 'steel_plate';
  return 'iron_plate';
}

function getCooledPlateColorHex(outputId: CapytorioItemId): number {
  if (outputId === 'copper_plate') return 0xd97706;
  if (outputId === 'iron_plate') return 0x94a3b8;
  if (outputId === 'steel_plate') return 0x64748b;
  if (outputId === 'stone_brick') return 0xc8b89d;
  return getCapytorioItemMeta(outputId).colorHex;
}

function smoothstep01(t: number): number {
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

function toMachineWorld(
  cx: number,
  groundY: number,
  cz: number,
  cosR: number,
  sinR: number,
  lx: number,
  ly: number,
  lz: number,
  out: { x: number; y: number; z: number }
): void {
  out.x = cx + lx * cosR + lz * sinR;
  out.y = groundY + ly;
  out.z = cz - lx * sinR + lz * cosR;
}

export class CapytorioBioWorkshopRenderer {
  public readonly root = new THREE.Group();

  // Exact wild-identical Sausage Dog instanced parts (matching CapytorioSausageDogRenderer)
  private readonly headMesh: THREE.InstancedMesh;
  private readonly snoutMesh: THREE.InstancedMesh;
  private readonly noseMesh: THREE.InstancedMesh;
  private readonly eyeMesh: THREE.InstancedMesh;
  private readonly collarMesh: THREE.InstancedMesh;
  private readonly earMesh: THREE.InstancedMesh;
  private readonly torsoMesh: THREE.InstancedMesh;
  private readonly legMesh: THREE.InstancedMesh;
  private readonly pawMesh: THREE.InstancedMesh;
  private readonly tailMesh: THREE.InstancedMesh;

  // Smelter molten ore pour streams & cooling square plate ingots inside the cast-iron moulds
  private readonly pourStreamMesh: THREE.InstancedMesh;
  private readonly mouldIngotMesh: THREE.InstancedMesh;

  private readonly allInstanced: THREE.InstancedMesh[];
  private readonly allGeos: THREE.BufferGeometry[];
  private readonly allMats: THREE.Material[];
  private disposed = false;

  public lastActiveDogCount = 0;
  public lastActivePourCount = 0;
  public lastActiveMouldIngotCount = 0;

  constructor() {
    this.root.name = 'CapytorioBioWorkshopRenderer';

    // Exact wild Sausage Dog geometries from CapytorioSausageDogRenderer.ts
    const headGeo = new THREE.SphereGeometry(0.275, 12, 10);
    headGeo.scale(0.9, 0.88, 1.1);
    const snoutGeo = new THREE.CylinderGeometry(0.095, 0.148, 0.34, 10);
    snoutGeo.rotateX(Math.PI * 0.5);
    const noseGeo = new THREE.SphereGeometry(0.062, 8, 6);
    const eyeGeo = new THREE.SphereGeometry(0.044, 8, 6);
    const collarGeo = new THREE.TorusGeometry(0.235, 0.046, 8, 14);
    const earGeo = new THREE.CapsuleGeometry(0.065, 0.16, 4, 8);
    earGeo.scale(0.55, 1.15, 1.15);
    const torsoGeo = new THREE.CapsuleGeometry(0.245, 0.56, 8, 12);
    torsoGeo.rotateX(Math.PI * 0.5);
    const legGeo = new THREE.CapsuleGeometry(0.062, 0.2, 4, 8);
    const pawGeo = new THREE.SphereGeometry(0.068, 7, 6);
    pawGeo.scale(1.05, 0.52, 1.38);
    pawGeo.translate(0, 0, 0.028);
    const tailGeo = new THREE.CapsuleGeometry(0.044, 0.24, 4, 8);
    tailGeo.rotateX(Math.PI * 0.5);

    // Molten liquid ore pour stream (thick luminous arc from spout lip into square mould!) + square plate ingot
    const pourGeo = new THREE.CylinderGeometry(0.11, 0.16, 1.0, 10);
    const mouldIngotGeo = new THREE.BoxGeometry(1.0, 1.0, 1.0);

    // Exact wild Sausage Dog materials from CapytorioSausageDogRenderer.ts
    const coatMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.04,
    });
    const darkFurMat = new THREE.MeshStandardMaterial({
      color: 0x451a03,
      roughness: 0.78,
      metalness: 0.04,
    });
    const pawMat = new THREE.MeshStandardMaterial({
      color: 0x3b1a07,
      roughness: 0.84,
      metalness: 0.03,
    });
    const noseEyeMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.22,
      metalness: 0.15,
    });
    const collarMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.45,
      metalness: 0.1,
    });

    // Bright molten ore pour material (self-lit fiery orange-gold!)
    const pourMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.94,
    });
    // Cooling square ingot material (instanceColor interpolates from glowing orange to metallic plate!)
    const mouldIngotMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x3b1200,
      emissiveIntensity: 0.45,
      roughness: 0.34,
      metalness: 0.35,
    });

    this.headMesh = this.makeInstanced(headGeo, coatMat, MAX_WORKSHOP_DOGS, 'BioWorkshopDogHeads', true);
    this.snoutMesh = this.makeInstanced(snoutGeo, coatMat, MAX_WORKSHOP_DOGS, 'BioWorkshopDogSnouts', true);
    this.noseMesh = this.makeInstanced(noseGeo, noseEyeMat, MAX_WORKSHOP_DOGS, 'BioWorkshopDogNoses');
    this.eyeMesh = this.makeInstanced(eyeGeo, noseEyeMat, MAX_WORKSHOP_EARS, 'BioWorkshopDogEyes');
    this.collarMesh = this.makeInstanced(collarGeo, collarMat, MAX_WORKSHOP_DOGS, 'BioWorkshopDogCollars');
    this.earMesh = this.makeInstanced(earGeo, darkFurMat, MAX_WORKSHOP_EARS, 'BioWorkshopDogEars');
    this.torsoMesh = this.makeInstanced(torsoGeo, coatMat, MAX_WORKSHOP_DOGS, 'BioWorkshopDogTorsos', true);
    this.legMesh = this.makeInstanced(legGeo, darkFurMat, MAX_WORKSHOP_LEGS, 'BioWorkshopDogLegs');
    this.pawMesh = this.makeInstanced(pawGeo, pawMat, MAX_WORKSHOP_LEGS, 'BioWorkshopDogPaws');
    this.tailMesh = this.makeInstanced(tailGeo, coatMat, MAX_WORKSHOP_DOGS, 'BioWorkshopDogTails', true);

    this.pourStreamMesh = this.makeInstanced(pourGeo, pourMat, MAX_POUR_STREAMS, 'BioSmelterPourStreams', true);
    this.mouldIngotMesh = this.makeInstanced(mouldIngotGeo, mouldIngotMat, MAX_MOULD_INGOTS, 'BioSmelterMouldIngots', true);

    this.allInstanced = [
      this.headMesh,
      this.snoutMesh,
      this.noseMesh,
      this.eyeMesh,
      this.collarMesh,
      this.earMesh,
      this.torsoMesh,
      this.legMesh,
      this.pawMesh,
      this.tailMesh,
      this.pourStreamMesh,
      this.mouldIngotMesh,
    ];
    this.allGeos = [
      headGeo,
      snoutGeo,
      noseGeo,
      eyeGeo,
      collarGeo,
      earGeo,
      torsoGeo,
      legGeo,
      pawGeo,
      tailGeo,
      pourGeo,
      mouldIngotGeo,
    ];
    this.allMats = [coatMat, darkFurMat, pawMat, noseEyeMat, collarMat, pourMat, mouldIngotMat];
  }

  private makeInstanced(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    capacity: number,
    name: string,
    hasInstanceColor = false
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, capacity);
    mesh.name = name;
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.castShadow = name !== 'BioSmelterPourStreams';
    mesh.receiveShadow = true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (hasInstanceColor) {
      _color.setHex(0xffffff);
      mesh.setColorAt(0, _color);
      mesh.instanceColor?.setUsage(THREE.DynamicDrawUsage);
    }
    this.root.add(mesh);
    return mesh;
  }

  private pushBufferStack(
    buf: Partial<Record<CapytorioItemId, number>>,
    worldBaseX: number,
    groundY: number,
    worldBaseZ: number,
    cosR: number,
    sinR: number,
    rotY: number,
    itemPoolWriter: CapytorioSharedItemPoolWriter,
    isFlatPlateStack: boolean
  ): void {
    let placed = 0;
    const stepX = 0.44;
    const stepZ = 0.44;
    const stepY = isFlatPlateStack ? 0.14 : 0.28;
    for (const key in buf) {
      const qty = buf[key as CapytorioItemId];
      if (typeof qty !== 'number' || qty <= 0) continue;
      // Show 1 visual piece per item up to 4, then compact logarithmically up to 8 pieces
      const visCount = Math.min(
        MAX_STACK_ITEMS_PER_SIDE - placed,
        qty <= 4 ? qty : Math.min(MAX_STACK_ITEMS_PER_SIDE, 4 + Math.ceil(Math.log2(qty - 3)))
      );
      for (let k = 0; k < visCount; k++) {
        const slot = placed;
        const layer = Math.floor(slot / 4);
        const cell = slot % 4;
        const col = cell % 2;
        const row = Math.floor(cell / 2);
        const ox = (col - 0.5) * stepX + (layer % 2) * 0.05;
        const oz = (row - 0.5) * stepZ - (layer % 2) * 0.04;
        const oy = 0.14 + layer * stepY;
        const wx = worldBaseX + ox * cosR + oz * sinR;
        const wz = worldBaseZ - ox * sinR + oz * cosR;
        itemPoolWriter.pushItemInstance(
          key,
          wx,
          groundY + oy,
          wz,
          0,
          rotY + (slot * 0.42),
          0,
          0.92
        );
        placed++;
        if (placed >= MAX_STACK_ITEMS_PER_SIDE) return;
      }
    }
  }

  public sync(params: BioWorkshopSyncParams): void {
    if (this.disposed) return;

    const {
      machines,
      dogMinerSystem,
      itemPoolWriter,
      camX,
      camZ,
      timeSec,
      dogWorkShiftsEnabled,
      hasNativeKennels,
      getMachineFootprint,
      getTerrainYAtLocal,
      maxViewDistMeters = 185,
    } = params;

    const maxDistSq = maxViewDistMeters * maxViewDistMeters;
    const dogScale = WORK_DOG_VISUAL_SCALE;

    let dogCount = 0;
    let eyeCount = 0;
    let earCount = 0;
    let legCount = 0;
    let pourCount = 0;
    let mouldIngotCount = 0;

    for (const m of machines) {
      const isAssembler = m.type === 'assembler' && isBioWorkshopAssembler(m.variantItemId);
      const isFurnace = m.type === 'furnace' && isBioWorkshopFurnace(m.variantItemId);
      if (!isAssembler && !isFurnace) continue;

      const fp = getMachineFootprint(m);
      const localCx = (m.gx + (fp.width - 1) * 0.5) * CAPYTORIO_TILE_SIZE;
      const localCz = (m.gz + (fp.height - 1) * 0.5) * CAPYTORIO_TILE_SIZE;
      const wx = CAPYTORIO_WORLD_ORIGIN_X + localCx;
      const wz = CAPYTORIO_WORLD_ORIGIN_Z + localCz;
      const ddx = wx - camX;
      const ddz = wz - camZ;
      if (ddx * ddx + ddz * ddz > maxDistSq) continue;

      const groundY = getTerrainYAtLocal(localCx, localCz);
      const rotY = -m.dir * (Math.PI * 0.5);
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);

      const p = m.craftProgress;
      const isWorking = p > 0.004;

      // Resolve real input/output item IDs for carried & worked items
      const recipe = m.recipeId ? ALL_RECIPE_BY_ID.get(m.recipeId) : undefined;
      const bufInput = firstItemInBuffer(m.inputBuffer, isFurnace);
      const bufOutput = firstItemInBuffer(m.outputBuffer);
      const activeInputId: CapytorioItemId =
        bufInput ??
        recipe?.ingredients[0]?.item ??
        (isFurnace ? 'iron_ore' : 'iron_plate');
      const activeOutputId: CapytorioItemId =
        recipe?.result ??
        bufOutput ??
        (isFurnace ? inferSmeltOutputFromInput(bufInput) : 'iron_gear_wheel');

      // 1. Live Input Buffer & Output Buffer Stacks sitting directly on the meadow grass!
      let inLx: number;
      let inLz: number;
      let outLx: number;
      let outLz: number;
      let dogLx: number;
      let dogLz: number;
      let dogBaseYawLocal: number;

      if (isAssembler) {
        inLx = -2.42;
        inLz = 0.48;
        outLx = 2.42;
        outLz = 0.48;
        // Dog sits directly on grass in front (+Z) facing -Z toward the workbench at z = -0.55
        dogLx = 0;
        dogLz = 1.32;
        dogBaseYawLocal = Math.PI;
      } else {
        const isElec = m.variantItemId === 'electric_furnace';
        inLx = isElec ? -2.35 : -1.68;
        inLz = isElec ? 1.15 : 0.92;
        outLx = isElec ? 2.35 : 1.72;
        outLz = isElec ? 1.15 : 0.92;
        // Blacksmith dog sits on grass in front of smelter & square moulds facing -Z
        dogLx = isElec ? -0.15 : -0.12;
        dogLz = isElec ? 1.78 : 1.32;
        dogBaseYawLocal = Math.PI;
      }

      toMachineWorld(wx, groundY, wz, cosR, sinR, inLx, 0, inLz, _localOut);
      this.pushBufferStack(
        m.inputBuffer,
        _localOut.x,
        groundY,
        _localOut.z,
        cosR,
        sinR,
        rotY,
        itemPoolWriter,
        false
      );
      toMachineWorld(wx, groundY, wz, cosR, sinR, outLx, 0, outLz, _localOut);
      this.pushBufferStack(
        m.outputBuffer,
        _localOut.x,
        groundY,
        _localOut.z,
        cosR,
        sinR,
        rotY,
        itemPoolWriter,
        isFurnace
      );

      // 2. Smelter Molten Liquid Ore Pouring & Square Mould Cooling Plate Simulation!
      if (isFurnace) {
        const isElec = m.variantItemId === 'electric_furnace';
        const mouldX = isElec ? 0.95 : 0.88;
        const mouldZ1 = isElec ? -0.78 : -0.52;
        const mouldZ2 = isElec ? 0.42 : 0.42;
        const innerSpan = isElec ? 0.78 : 0.62;
        const cooledHex = getCooledPlateColorHex(activeOutputId);

        // Active pour phase: p in [0.26, 0.58] — glowing molten ore pours from spout into Square Mould 1!
        if (isWorking && p >= 0.26 && p <= 0.58 && pourCount < MAX_POUR_STREAMS) {
          const pourU = (p - 0.26) / 0.32;
          const pourPulse = 0.88 + 0.16 * Math.sin(timeSec * 24 + m.id * 1.7);
          const streamH = 0.86;
          toMachineWorld(wx, groundY, wz, cosR, sinR, mouldX - 0.06, 0.12 + streamH * 0.5, mouldZ1, _localOut);
          _pos.set(_localOut.x, _localOut.y, _localOut.z);
          _euler.set(0, rotY, 0.08);
          _quat.setFromEuler(_euler);
          const streamThick = (0.75 + 0.35 * Math.sin(pourU * Math.PI)) * pourPulse;
          _scale.set(streamThick, streamH, streamThick);
          _mat4.compose(_pos, _quat, _scale);
          this.pourStreamMesh.setMatrixAt(pourCount, _mat4);
          _color.setHex(activeOutputId === 'copper_plate' ? 0xff7b29 : MOLTEN_BRIGHT_HEX);
          this.pourStreamMesh.setColorAt(pourCount, _color);
          pourCount++;
        }

        // Square Mould 1: fills with molten ore during [0.26..0.58], cools to solid plate during [0.58..0.85], lifted at [0.85..1.0]
        if (isWorking && p >= 0.26 && p < 0.88 && mouldIngotCount < MAX_MOULD_INGOTS) {
          let fill01 = 1.0;
          let cool01 = 0.0;
          if (p < 0.58) {
            fill01 = 0.2 + 0.8 * smoothstep01((p - 0.26) / 0.32);
            cool01 = 0.0;
          } else {
            fill01 = 1.0;
            cool01 = smoothstep01((p - 0.58) / 0.27);
          }
          const ingotH = 0.16 * fill01;
          toMachineWorld(wx, groundY, wz, cosR, sinR, mouldX, 0.05 + ingotH * 0.5, mouldZ1, _localOut);
          _pos.set(_localOut.x, _localOut.y, _localOut.z);
          _euler.set(0, rotY, 0);
          _quat.setFromEuler(_euler);
          _scale.set(innerSpan, ingotH, innerSpan);
          _mat4.compose(_pos, _quat, _scale);
          this.mouldIngotMesh.setMatrixAt(mouldIngotCount, _mat4);

          if (cool01 < 0.45) {
            _coolColorA.setHex(MOLTEN_BRIGHT_HEX);
            _coolColorB.setHex(MOLTEN_CHERRY_HEX);
            _color.copy(_coolColorA).lerp(_coolColorB, cool01 / 0.45);
          } else {
            _coolColorA.setHex(MOLTEN_CHERRY_HEX);
            _coolColorB.setHex(cooledHex);
            _color.copy(_coolColorA).lerp(_coolColorB, (cool01 - 0.45) / 0.55);
          }
          this.mouldIngotMesh.setColorAt(mouldIngotCount, _color);
          mouldIngotCount++;
        }

        // Square Mould 2: holds a cooling/cooled plate whenever smelter is active or has output buffer plates!
        if ((isWorking || bufOutput !== null) && mouldIngotCount < MAX_MOULD_INGOTS) {
          const cool2 = isWorking ? Math.min(1.0, 0.55 + p * 0.45) : 1.0;
          toMachineWorld(wx, groundY, wz, cosR, sinR, mouldX, 0.13, mouldZ2, _localOut);
          _pos.set(_localOut.x, _localOut.y, _localOut.z);
          _euler.set(0, rotY, 0);
          _quat.setFromEuler(_euler);
          _scale.set(innerSpan, 0.16, innerSpan);
          _mat4.compose(_pos, _quat, _scale);
          this.mouldIngotMesh.setMatrixAt(mouldIngotCount, _mat4);
          _coolColorA.setHex(MOLTEN_CHERRY_HEX);
          _coolColorB.setHex(cooledHex);
          _color.copy(_coolColorA).lerp(_coolColorB, cool2);
          this.mouldIngotMesh.setColorAt(mouldIngotCount, _color);
          mouldIngotCount++;
        }
      }

      // 3. Wild-Identical Working Sausage Dog sitting on the meadow grass & doing the physical work!
      const assignment = dogMinerSystem.getAssignment(m.id);
      const isVacant = dogWorkShiftsEnabled && hasNativeKennels && !assignment;
      if (isVacant || dogCount >= MAX_WORKSHOP_DOGS) continue;

      let headTurnYaw = 0; // local yaw turn relative to dogBaseYawLocal
      let headNodPitch = 0;
      let frontPawLiftL = 0;
      let frontPawLiftR = 0;
      let bodyLeanPitch = 0;
      const tailWag = Math.sin(timeSec * (isWorking ? 11.5 : 4.2) + m.id * 1.9) * (isWorking ? 0.42 : 0.24);

      if (isWorking) {
        if (isAssembler) {
          // Assembler phases: 0..0.22 grab input (-X) -> 0.22..0.78 craft on bench (-Z) -> 0.78..1.00 stack output (+X)
          if (p < 0.22) {
            const u = smoothstep01(p / 0.22);
            const lookInput = Math.sin(u * Math.PI);
            // Facing -Z (yaw = PI): -X requires positive yaw turn
            headTurnYaw = 0.92 * lookInput;
            headNodPitch = 0.28 * Math.sin(u * Math.PI * 2);
            frontPawLiftL = 0.35 * lookInput;
            // Carried real 3D input item arcs from Input Stack -> Workbench center!
            const ix = inLx + (0 - inLx) * u;
            const iz = inLz + (-0.42 - inLz) * u;
            const iy = 0.32 + (1.48 - 0.32) * u + Math.sin(u * Math.PI) * 0.45;
            toMachineWorld(wx, groundY, wz, cosR, sinR, ix, iy, iz, _localOut);
            itemPoolWriter.pushItemInstance(activeInputId, _localOut.x, _localOut.y, _localOut.z, 0, rotY + u * 1.5, 0, 0.96);
          } else if (p < 0.78) {
            const u = (p - 0.22) / 0.56;
            const tap = Math.sin(timeSec * 16 + m.id * 2.3);
            headTurnYaw = Math.sin(u * Math.PI * 4) * 0.14;
            headNodPitch = 0.18 + Math.abs(tap) * 0.16;
            bodyLeanPitch = 0.12;
            frontPawLiftL = Math.max(0, tap) * 0.45 + 0.25;
            frontPawLiftR = Math.max(0, -tap) * 0.45 + 0.25;
            // Active workpiece sits right on the workbench center transforming from input -> output!
            const workItemId = u < 0.55 ? activeInputId : activeOutputId;
            const jiggleY = 1.48 + Math.abs(tap) * 0.06;
            toMachineWorld(wx, groundY, wz, cosR, sinR, 0, jiggleY, -0.42, _localOut);
            itemPoolWriter.pushItemInstance(workItemId, _localOut.x, _localOut.y, _localOut.z, 0, rotY + u * Math.PI * 2, 0, 1.02);
          } else {
            const u = smoothstep01((p - 0.78) / 0.22);
            const lookOutput = Math.sin(u * Math.PI);
            // Facing -Z (yaw = PI): +X requires negative yaw turn
            headTurnYaw = -0.92 * lookOutput;
            headNodPitch = 0.24 * Math.sin(u * Math.PI * 2);
            frontPawLiftR = 0.35 * lookOutput;
            // Carried finished 3D output item arcs from Workbench -> Output Stack!
            const ox = 0 + (outLx - 0) * u;
            const oz = -0.42 + (outLz - -0.42) * u;
            const oy = 1.48 + (0.34 - 1.48) * u + Math.sin(u * Math.PI) * 0.45;
            toMachineWorld(wx, groundY, wz, cosR, sinR, ox, oy, oz, _localOut);
            itemPoolWriter.pushItemInstance(activeOutputId, _localOut.x, _localOut.y, _localOut.z, 0, rotY - u * 1.4, 0, 0.98);
          }
        } else {
          // Furnace phases: 0..0.26 feed ore (-X) into smelter -> 0.26..0.85 tend pour & cooling (+X) -> 0.85..1.00 stack cooled plate (+X)
          const isElec = m.variantItemId === 'electric_furnace';
          const kilnX = isElec ? -1.05 : -0.68;
          const kilnZ = isElec ? -0.78 : -0.58;
          const mouldX = isElec ? 0.95 : 0.88;
          const mouldZ1 = isElec ? -0.78 : -0.52;
          if (p < 0.26) {
            const u = smoothstep01(p / 0.26);
            // Facing -Z (yaw = PI): sin(PI + d) = -sin(d), so -X needs positive d
            headTurnYaw = 0.85 * (1 - u) + 0.32 * u;
            headNodPitch = 0.22 * Math.sin(u * Math.PI);
            frontPawLiftL = 0.35 * Math.sin(u * Math.PI);
            // Ore nugget travels from Input Ore Stack -> Smelter crucible mouth!
            const ix = inLx + (kilnX + 0.1 - inLx) * u;
            const iz = inLz + (kilnZ + 0.72 - inLz) * u;
            const iy = 0.28 + (0.68 - 0.28) * u + Math.sin(u * Math.PI) * 0.42;
            toMachineWorld(wx, groundY, wz, cosR, sinR, ix, iy, iz, _localOut);
            itemPoolWriter.pushItemInstance(activeInputId, _localOut.x, _localOut.y, _localOut.z, 0, rotY + u * 2.0, 0, 0.95);
          } else if (p < 0.85) {
            // Dog eagerly watches the glowing molten pour & cooling square moulds (+X => negative d)
            const watchWave = Math.sin(timeSec * 8.5 + m.id * 1.3);
            headTurnYaw = -0.45 + watchWave * 0.14;
            headNodPitch = 0.14 + Math.abs(watchWave) * 0.1;
            frontPawLiftR = 0.18 * Math.max(0, watchWave);
          } else {
            const u = smoothstep01((p - 0.85) / 0.15);
            headTurnYaw = -0.55 - 0.45 * u;
            headNodPitch = 0.24 * Math.sin(u * Math.PI);
            frontPawLiftR = 0.36 * Math.sin(u * Math.PI);
            // Cooled plate lifts cleanly out of Square Mould 1 -> Output Plate Stack!
            const ox = mouldX + (outLx - mouldX) * u;
            const oz = mouldZ1 + (outLz - mouldZ1) * u;
            const oy = 0.24 + (0.34 - 0.24) * u + Math.sin(u * Math.PI) * 0.55;
            toMachineWorld(wx, groundY, wz, cosR, sinR, ox, oy, oz, _localOut);
            itemPoolWriter.pushItemInstance(activeOutputId, _localOut.x, _localOut.y, _localOut.z, 0, rotY + u * 0.8, 0, 0.98);
          }
        }
      } else {
        // Gentle idle breathing & curious head glance
        headTurnYaw = Math.sin(timeSec * 1.1 + m.id * 2.1) * 0.22;
        headNodPitch = Math.sin(timeSec * 2.4 + m.id) * 0.04;
      }

      // Compute exact world pose of the wild-identical Sausage Dog sitting on the grass
      toMachineWorld(wx, groundY, wz, cosR, sinR, dogLx, 0, dogLz, _localOut);
      const dogWx = _localOut.x;
      const dogWy = groundY;
      const dogWz = _localOut.z;

      const bodyYaw = rotY + dogBaseYawLocal + headTurnYaw * 0.35;
      const headYaw = rotY + dogBaseYawLocal + headTurnYaw;
      const sinB = Math.sin(bodyYaw);
      const cosB = Math.cos(bodyYaw);
      const rightBX = cosB;
      const rightBZ = -sinB;

      const sinH = Math.sin(headYaw);
      const cosH = Math.cos(headYaw);
      const rightHX = cosH;
      const rightHZ = -sinH;

      const breathBob = Math.sin(timeSec * 3.6 + m.id) * 0.015 * dogScale;
      _color.setHex(DEFAULT_WILD_COAT_HEX);

      // 3a. Horizontal dachshund torso sitting comfortably on the meadow grass
      const torsoCenterY = 0.36 * dogScale + breathBob;
      _pos.set(dogWx - sinB * 0.16 * dogScale, dogWy + torsoCenterY, dogWz - cosB * 0.16 * dogScale);
      _euler.set(-bodyLeanPitch, bodyYaw, 0);
      _quat.setFromEuler(_euler);
      _scale.set(dogScale, dogScale, dogScale);
      _mat4.compose(_pos, _quat, _scale);
      this.torsoMesh.setMatrixAt(dogCount, _mat4);
      this.torsoMesh.setColorAt(dogCount, _color);

      // 3b. Red dog collar snugly joining chest and neck (identical to wild dogs)
      const chestX = dogWx + sinB * 0.14 * dogScale;
      const chestZ = dogWz + cosB * 0.14 * dogScale;
      _pos.set(chestX, dogWy + 0.43 * dogScale + breathBob, chestZ);
      _euler.set(0.35 - bodyLeanPitch, bodyYaw, 0);
      _quat.setFromEuler(_euler);
      _scale.set(dogScale, dogScale, dogScale);
      _mat4.compose(_pos, _quat, _scale);
      this.collarMesh.setMatrixAt(dogCount, _mat4);

      // 3c. Rounded organic dachshund head perched forward of the collar
      const headBaseX = dogWx + sinB * 0.28 * dogScale;
      const headBaseY = dogWy + 0.56 * dogScale + breathBob * 1.4;
      const headBaseZ = dogWz + cosB * 0.28 * dogScale;
      _pos.set(headBaseX, headBaseY, headBaseZ);
      _euler.set(headNodPitch, headYaw, 0);
      _quat.setFromEuler(_euler);
      _scale.set(dogScale, dogScale, dogScale);
      _mat4.compose(_pos, _quat, _scale);
      this.headMesh.setMatrixAt(dogCount, _mat4);
      this.headMesh.setColorAt(dogCount, _color);

      // 3d. Tapered warm cylindrical snout
      _pos.set(
        headBaseX + sinH * 0.24 * dogScale,
        headBaseY - 0.06 * dogScale - headNodPitch * 0.16 * dogScale,
        headBaseZ + cosH * 0.24 * dogScale
      );
      _euler.set(headNodPitch, headYaw, 0);
      _quat.setFromEuler(_euler);
      _scale.set(dogScale, dogScale, dogScale);
      _mat4.compose(_pos, _quat, _scale);
      this.snoutMesh.setMatrixAt(dogCount, _mat4);
      this.snoutMesh.setColorAt(dogCount, _color);

      // 3e. Shiny dark button nose at tip of snout
      _pos.set(
        headBaseX + sinH * 0.42 * dogScale,
        headBaseY - 0.04 * dogScale - headNodPitch * 0.26 * dogScale,
        headBaseZ + cosH * 0.42 * dogScale
      );
      _euler.set(headNodPitch, headYaw, 0);
      _quat.setFromEuler(_euler);
      _scale.set(dogScale, dogScale, dogScale);
      _mat4.compose(_pos, _quat, _scale);
      this.noseMesh.setMatrixAt(dogCount, _mat4);

      // 3f. Expressive glossy dark eyes (left & right)
      for (let side = -1; side <= 1; side += 2) {
        if (eyeCount >= MAX_WORKSHOP_EARS) break;
        _pos.set(
          headBaseX + rightHX * side * 0.14 * dogScale + sinH * 0.17 * dogScale,
          headBaseY + 0.06 * dogScale - headNodPitch * 0.08 * dogScale,
          headBaseZ + rightHZ * side * 0.14 * dogScale + cosH * 0.17 * dogScale
        );
        _euler.set(headNodPitch, headYaw, 0);
        _quat.setFromEuler(_euler);
        _scale.set(dogScale, dogScale, dogScale);
        _mat4.compose(_pos, _quat, _scale);
        this.eyeMesh.setMatrixAt(eyeCount, _mat4);
        eyeCount++;
      }

      // 3g. Soft rounded floppy dark dachshund ears (left & right)
      const earBob = isWorking ? Math.sin(timeSec * 12 + m.id) * 0.14 : 0;
      for (let side = -1; side <= 1; side += 2) {
        if (earCount >= MAX_WORKSHOP_EARS) break;
        _pos.set(
          headBaseX + rightHX * side * 0.26 * dogScale - sinH * 0.04 * dogScale,
          headBaseY - 0.06 * dogScale,
          headBaseZ + rightHZ * side * 0.26 * dogScale - cosH * 0.04 * dogScale
        );
        _euler.set(headNodPitch, headYaw, side * (0.28 + earBob));
        _quat.setFromEuler(_euler);
        _scale.set(dogScale, dogScale, dogScale);
        _mat4.compose(_pos, _quat, _scale);
        this.earMesh.setMatrixAt(earCount, _mat4);
        earCount++;
      }

      // 3h. 4 legs + flat-soled paws (2 planted hind legs + 2 animated working front paws!)
      for (let li = 0; li < 4; li++) {
        if (legCount >= MAX_WORKSHOP_LEGS) break;
        const isFront = li < 2;
        const side = li % 2 === 0 ? -1 : 1;
        const lift = isFront ? (side < 0 ? frontPawLiftL : frontPawLiftR) : 0;
        const fwdOff = isFront ? 0.1 + lift * 0.28 : -0.42;
        const legY = (0.18 + lift * 0.42) * dogScale;
        const legPitch = isFront ? -lift * 1.32 : 0.18;

        const lxW = dogWx + rightBX * side * 0.215 * dogScale + sinB * fwdOff * dogScale;
        const lzW = dogWz + rightBZ * side * 0.215 * dogScale + cosB * fwdOff * dogScale;
        _pos.set(lxW, dogWy + legY, lzW);
        _euler.set(legPitch, bodyYaw, 0);
        _quat.setFromEuler(_euler);
        _scale.set(dogScale, dogScale, dogScale);
        _mat4.compose(_pos, _quat, _scale);
        this.legMesh.setMatrixAt(legCount, _mat4);

        // Flat paw at the bottom/tip of the leg
        _pos.set(
          lxW + sinB * (isFront ? lift * 0.14 : 0.04) * dogScale,
          dogWy + Math.max(0.04 * dogScale, legY - 0.14 * dogScale),
          lzW + cosB * (isFront ? lift * 0.14 : 0.04) * dogScale
        );
        _euler.set(0, bodyYaw, 0);
        _quat.setFromEuler(_euler);
        _scale.set(dogScale, dogScale, dogScale);
        _mat4.compose(_pos, _quat, _scale);
        this.pawMesh.setMatrixAt(legCount, _mat4);
        legCount++;
      }

      // 3i. Happily wagging tail at rear rump
      const tailX = dogWx - sinB * 0.62 * dogScale;
      const tailZ = dogWz - cosB * 0.62 * dogScale;
      _pos.set(tailX, dogWy + 0.44 * dogScale, tailZ);
      _euler.set(-0.48, bodyYaw + tailWag, 0);
      _quat.setFromEuler(_euler);
      _scale.set(dogScale, dogScale, dogScale);
      _mat4.compose(_pos, _quat, _scale);
      this.tailMesh.setMatrixAt(dogCount, _mat4);
      this.tailMesh.setColorAt(dogCount, _color);

      dogCount++;
    }

    this.lastActiveDogCount = dogCount;
    this.lastActivePourCount = pourCount;
    this.lastActiveMouldIngotCount = mouldIngotCount;

    this.commitInstanced(this.headMesh, dogCount, true);
    this.commitInstanced(this.snoutMesh, dogCount, true);
    this.commitInstanced(this.noseMesh, dogCount, false);
    this.commitInstanced(this.eyeMesh, eyeCount, false);
    this.commitInstanced(this.collarMesh, dogCount, false);
    this.commitInstanced(this.earMesh, earCount, false);
    this.commitInstanced(this.torsoMesh, dogCount, true);
    this.commitInstanced(this.legMesh, legCount, false);
    this.commitInstanced(this.pawMesh, legCount, false);
    this.commitInstanced(this.tailMesh, dogCount, true);
    this.commitInstanced(this.pourStreamMesh, pourCount, true);
    this.commitInstanced(this.mouldIngotMesh, mouldIngotCount, true);
  }

  private commitInstanced(mesh: THREE.InstancedMesh, count: number, hasColor: boolean): void {
    mesh.count = count;
    mesh.visible = count > 0;
    if (count > 0) {
      mesh.instanceMatrix.needsUpdate = true;
      if (hasColor && mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (let i = 0; i < this.allInstanced.length; i++) {
      this.allInstanced[i].dispose();
    }
    for (let i = 0; i < this.allGeos.length; i++) {
      this.allGeos[i].dispose();
    }
    for (let i = 0; i < this.allMats.length; i++) {
      this.allMats[i].dispose();
    }
  }
}
