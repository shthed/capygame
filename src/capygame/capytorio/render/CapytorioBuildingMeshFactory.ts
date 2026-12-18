/**
 * Procedural 3D building silhouettes, ghost machine groups, planet model registry,
 * and asymmetric fluid-port mirroring extracted from CapytorioMeshBuilder.
 */
import * as THREE from 'three';
import type { CapytorioVisualTheme } from '../../types';
import {
  createBioMachineModel,
  disposeBioModelCaches,
  isCapytorioBioDedicatedMeshKey,
  isCapytorioBioModelVariant,
} from '../bio/render/CapytorioBioModels';
export { disposeBioModelCaches };
import {
  CAPYTORIO_MACHINE_SPECS,
  CAPYTORIO_TILE_SIZE,
  getCapytorioBaseFootprint,
  type CapytorioDirection,
  type CapytorioItemShape,
  type CapytorioMachineType,
} from '../core/CapytorioData';
import type { CapytorioQualityId } from '../networks/CapytorioQualitySystem';
import {
  canCapytorioToolFlip,
  isCapytorioInserterToolId,
  resolveCapytorioPlaceableSpec,
} from '../sim/CapytorioFactoryEngine';
import type { CapytorioPlanetModelRegistry } from '../planets/CapytorioPlanetContracts';
import {
  DEDICATED_CAPYTORIO_VARIANT_MODELS,
  buildDedicatedVariantModel,
  variantSkipsDefaultPlinth,
  type CapytorioVariantMaterials,
} from './CapytorioVariantModels';
import {
  INSERTER_FOREARM_LEN,
  INSERTER_UPPER_ARM_LEN,
  UNDERGROUND_RAMP_DROP_M,
  UNDERGROUND_RAMP_SLOPE_RAD,
  createChamferedBoxGeometry,
  createConveyorDeckStripGeometry,
  createSlopedCheekWallGeometry,
  createSpurGearGeometry,
  dirToRotY,
  mergeSimpleIndexedGeometries,
} from './CapytorioProceduralGeometry';

export const REGISTERED_PLANET_MODEL_REGISTRIES: CapytorioPlanetModelRegistry[] = [];

export const BIO_QUALITY_ORNAMENT_VARIANTS: ReadonlySet<string> = new Set([
  'small_electric_pole',
  'medium_electric_pole',
  'big_electric_pole',
  'substation',
  'beacon',
  'beeport',
]);

export function registerCapytorioPlanetModelRegistry(registry: CapytorioPlanetModelRegistry): void {
  if (!REGISTERED_PLANET_MODEL_REGISTRIES.includes(registry)) {
    REGISTERED_PLANET_MODEL_REGISTRIES.push(registry);
  }
}

function hasRegisteredPlanetModel(variantItemId?: string): boolean {
  if (!variantItemId) return false;
  for (let i = 0; i < REGISTERED_PLANET_MODEL_REGISTRIES.length; i++) {
    if (REGISTERED_PLANET_MODEL_REGISTRIES[i].hasDedicatedModel(variantItemId)) return true;
  }
  return false;
}

export const CLASSIC_VARIANT_MESH_KEYS: ReadonlySet<string> = new Set([
  'assembling_machine_1',
  'assembling_machine_2',
  'assembling_machine_3',
  'burner_inserter',
  'bulk_inserter',
  'wooden_chest',
  'steel_chest',
]);

export function resolveMachineMeshKey(
  type: CapytorioMachineType,
  variantItemId?: string,
  visualTheme: CapytorioVisualTheme = 'bio',
  quality?: CapytorioQualityId
): string {
  if (
    visualTheme === 'bio' &&
    variantItemId &&
    quality &&
    quality !== 'normal' &&
    BIO_QUALITY_ORNAMENT_VARIANTS.has(variantItemId)
  ) {
    return `${variantItemId}@${quality}`;
  }
  if (
    variantItemId &&
    (DEDICATED_CAPYTORIO_VARIANT_MODELS.has(variantItemId) ||
      hasRegisteredPlanetModel(variantItemId) ||
      CLASSIC_VARIANT_MESH_KEYS.has(variantItemId) ||
      (visualTheme === 'bio' && isCapytorioBioDedicatedMeshKey(variantItemId)))
  ) {
    return variantItemId;
  }
  return type;
}

export function resolveMachineVisualScale(
  type: CapytorioMachineType,
  variantItemId: string | undefined,
  width: number,
  height: number,
  out: [number, number, number]
): void {
  if (
    type === 'splitter' ||
    variantItemId === 'burner_mining_drill' ||
    variantItemId === 'pumpjack' ||
    variantItemId === 'boiler' ||
    variantItemId === 'steam_engine' ||
    variantItemId === 'centrifuge' ||
    variantItemId === 'pump' ||
    variantItemId === 'locomotive' ||
    variantItemId === 'cargo_wagon' ||
    variantItemId === 'fluid_wagon' ||
    variantItemId === 'flamethrower_turret' ||
    variantItemId === 'rail_ramp' ||
    variantItemId === 'rail_support' ||
    variantItemId === 'rail_signal' ||
    variantItemId === 'rail_chain_signal' ||
    variantItemId === 'car' ||
    variantItemId === 'tank' ||
    variantItemId === 'capytron' ||
    variantItemId === 'heat_exchanger' ||
    variantItemId === 'heating_tower' ||
    variantItemId === 'nuclear_reactor' ||
    variantItemId === 'recycler' ||
    variantItemId === 'arithmetic_combinator' ||
    variantItemId === 'decider_combinator' ||
    variantItemId === 'constant_combinator' ||
    variantItemId === 'selector_combinator' ||
    variantItemId === 'power_switch' ||
    variantItemId === 'programmable_speaker' ||
    variantItemId === 'display_panel' ||
    variantItemId === 'rocket_silo' ||
    variantItemId === 'cargo_landing_pad' ||
    variantItemId === 'cargo_bay' ||
    variantItemId === 'landing_pad_unloading_bay' ||
    variantItemId === 'space_platform_hub' ||
    variantItemId === 'asteroid_collector' ||
    variantItemId === 'crusher' ||
    variantItemId === 'thruster' ||
    variantItemId === 'foundry' ||
    variantItemId === 'big_mining_drill' ||
    variantItemId === 'turbo_transport_belt' ||
    variantItemId === 'turbo_underground_belt' ||
    variantItemId === 'turbo_splitter' ||
    variantItemId === 'artillery_turret' ||
    variantItemId === 'artillery_wagon' ||
    variantItemId === 'lightning_rod' ||
    variantItemId === 'lightning_collector' ||
    variantItemId === 'electromagnetic_plant' ||
    variantItemId === 'tesla_turret' ||
    variantItemId === 'agricultural_tower' ||
    variantItemId === 'biochamber' ||
    variantItemId === 'stack_inserter' ||
    variantItemId === 'biolab' ||
    variantItemId === 'captive_sausage_dog_kennel' ||
    variantItemId === 'rocket_turret' ||
    variantItemId === 'cryogenic_plant' ||
    variantItemId === 'fusion_reactor' ||
    variantItemId === 'fusion_generator' ||
    variantItemId === 'railgun_turret'
  ) {
    // Constructed natively at exact local tile proportions
    out[0] = 1.0;
    out[1] = 1.0;
    out[2] = 1.0;
    return;
  }
  const baseFp = getCapytorioBaseFootprint(type, variantItemId);
  const bw = baseFp.width;
  const bh = baseFp.height;
  const axisScale = (tiles: number): number =>
    tiles >= 5 ? 4.72 : tiles === 4 ? 3.8 : tiles === 3 ? 2.86 : tiles === 2 ? 1.92 : 1.0;
  if (bw >= 5 || bh >= 5) {
    out[0] = axisScale(bw);
    out[1] = bw >= 5 && bh >= 5 ? 2.35 : 1.78;
    out[2] = axisScale(bh);
    return;
  }
  const span = Math.max(width, height, bw, bh);
  if (span >= 4) {
    out[0] = axisScale(bw);
    out[1] = 2.02;
    out[2] = axisScale(bh);
  } else if (span >= 3) {
    out[0] = axisScale(bw);
    out[1] = 1.72;
    out[2] = axisScale(bh);
  } else if (span === 2) {
    out[0] = axisScale(bw);
    out[1] = 1.44;
    out[2] = axisScale(bh);
  } else {
    out[0] = 1.0;
    out[1] = 1.0;
    out[2] = 1.0;
  }
}

export function shouldMirrorFluidBuildingX(variantItemId?: string): boolean {
  return Boolean(
    variantItemId &&
      variantItemId !== 'burner_mining_drill' &&
      canCapytorioToolFlip(variantItemId) &&
      !isCapytorioInserterToolId(variantItemId)
  );
}

export function syncAsymmetricBuildingFlip(group: THREE.Group, flipped: boolean): void {
  const chute = group.userData.asymmetricChute as THREE.Object3D | undefined;
  if (!chute) return;
  if (group.userData.appliedFlipped === flipped) return;
  group.userData.appliedFlipped = flipped;
  const sideSign = flipped ? 1 : -1;
  const halfTile = CAPYTORIO_TILE_SIZE * 0.5;
  chute.position.x = sideSign * halfTile;
  chute.updateMatrix();
  const mirrorPart = group.userData.asymmetricMirrorPart as THREE.Object3D | undefined;
  if (mirrorPart) {
    mirrorPart.position.x = -sideSign * (halfTile * 0.96);
    mirrorPart.updateMatrix();
  }
  const leftPart = group.userData.asymmetricLeftPart as THREE.Object3D | undefined;
  if (leftPart) {
    leftPart.visible = !flipped;
  }
  const rightPart = group.userData.asymmetricRightPart as THREE.Object3D | undefined;
  if (rightPart) {
    rightPart.visible = flipped;
  }
}


export interface CapytorioBuildingMeshFactoryHost {
  readonly beltChassisGeo: THREE.BufferGeometry;
  readonly beltDeckGeo: THREE.BufferGeometry;
  readonly beltDeckMats: readonly THREE.MeshStandardMaterial[];
  readonly beltHalfSpanX: number;
  readonly beltSideRailGeo: THREE.BufferGeometry;
  readonly curvedChassisLeftGeo: THREE.BufferGeometry;
  readonly curvedChassisRightGeo: THREE.BufferGeometry;
  readonly curvedDeckLeftGeo: THREE.BufferGeometry;
  readonly curvedDeckRightGeo: THREE.BufferGeometry;
  readonly curvedRailLeftGeo: THREE.BufferGeometry;
  readonly curvedRailRightGeo: THREE.BufferGeometry;
  readonly ghostBeltDeckValidMat: THREE.MeshStandardMaterial;
  readonly ghostRoot: THREE.Group;
  readonly ghostValidAccentMat: THREE.MeshStandardMaterial;
  readonly ghostValidPrimaryMat: THREE.MeshStandardMaterial;
  readonly itemGeosByShape: Record<CapytorioItemShape, THREE.BufferGeometry>;
  readonly matBrass: THREE.MeshStandardMaterial;
  readonly matBrick: THREE.MeshStandardMaterial;
  readonly matCeramicWhite: THREE.MeshStandardMaterial;
  readonly matCopper: THREE.MeshStandardMaterial;
  readonly matCyanGlow: THREE.MeshStandardMaterial;
  readonly matDarkVoid: THREE.MeshStandardMaterial;
  readonly matEmeraldGlow: THREE.MeshStandardMaterial;
  readonly matFurnaceHearthIdle: THREE.MeshStandardMaterial;
  readonly matGeneratorFireboxIdle: THREE.MeshStandardMaterial;
  readonly matHazardYellow: THREE.MeshStandardMaterial;
  readonly matLabCoreIdle: THREE.MeshStandardMaterial;
  readonly matLabGlass: THREE.MeshStandardMaterial;
  readonly matRubyGlow: THREE.MeshStandardMaterial;
  readonly matStatusLampIdle: THREE.MeshStandardMaterial;
  readonly matStatusLampOn: THREE.MeshStandardMaterial;
  readonly matSteelDark: THREE.MeshStandardMaterial;
  readonly matSteelLight: THREE.MeshStandardMaterial;
  readonly matTunnelArrowYellow: THREE.MeshStandardMaterial;
  readonly matTunnelPitPunch: THREE.Material;
  readonly matTunnelPitWall: THREE.MeshStandardMaterial;
  readonly variantMats: CapytorioVariantMaterials;
  readonly visualTheme: CapytorioVisualTheme;
  disposeMachineGroupPerInstanceMaterials(group: THREE.Group): void;
  getCachedAccentMat(hexColor: number): THREE.MeshStandardMaterial;
  getCachedHeldItemMat(colorHex: number): THREE.MeshStandardMaterial;
  getCachedMachineGeo(key: string, create: () => THREE.BufferGeometry): THREE.BufferGeometry;
}

export class CapytorioBuildingMeshFactory {
  constructor(private readonly host: CapytorioBuildingMeshFactoryHost) {}

  public createCompositeMachineMesh(
    type: CapytorioMachineType,
    variantItemId?: string,
    quality?: CapytorioQualityId
  ): THREE.Group {
    const g = new THREE.Group();
    const spec = CAPYTORIO_MACHINE_SPECS[type];
    const meshKey = resolveMachineMeshKey(type, variantItemId, this.host.visualTheme, quality);
    const variantSpec = variantItemId ? resolveCapytorioPlaceableSpec(variantItemId) : null;
    const initialTint = variantSpec?.tintHex ?? spec.colorHex;
    const accentMat = this.host.getCachedAccentMat(initialTint);
    const accentMeshes: THREE.Mesh[] = [];
    g.userData.meshKey = meshKey;
    g.userData.machineType = type;
    g.userData.accentMeshes = accentMeshes;
    g.userData.appliedTintHex = initialTint;
    g.userData.__occluderRoot = g;
    g.userData.ignoreCameraFade = true;

    // Living Bio-World default theme pack models (Classic Mechanical theme pack bypasses cleanly!)
    const effectiveBioVariantId =
      variantItemId ??
      (type === 'drill'
        ? 'electric_mining_drill'
        : type === 'lab'
          ? 'lab'
          : type === 'splitter'
            ? 'splitter'
            : type === 'tunnel'
              ? 'underground_belt'
              : type === 'boiler'
                ? 'boiler'
                : type === 'generator'
                  ? 'steam_engine'
                  : undefined);
    if (
      this.host.visualTheme === 'bio' &&
      effectiveBioVariantId &&
      isCapytorioBioModelVariant(effectiveBioVariantId)
    ) {
      const bioGroup = createBioMachineModel(effectiveBioVariantId, quality ?? 'normal');
      if (bioGroup) {
        while (bioGroup.children.length > 0) {
          g.add(bioGroup.children[0]);
        }
        const ud = bioGroup.userData;
        if (ud.gearA) g.userData.gearA = ud.gearA;
        if (ud.gearB) g.userData.gearB = ud.gearB;
        if (ud.pressHead) g.userData.pressHead = ud.pressHead;
        if (ud.spinPart) g.userData.spinPart = ud.spinPart;
        if (ud.spinBaseY !== undefined) g.userData.spinBaseY = ud.spinBaseY;
        if (ud.spinSway) g.userData.spinSway = ud.spinSway;
        if (ud.isOrbitalRing) g.userData.isOrbitalRing = ud.isOrbitalRing;
        if (ud.labRingA) g.userData.labRingA = ud.labRingA;
        if (ud.labRingB) g.userData.labRingB = ud.labRingB;
        if (ud.tunnelInputRoot) g.userData.tunnelInputRoot = ud.tunnelInputRoot;
        if (ud.tunnelOutputRoot) g.userData.tunnelOutputRoot = ud.tunnelOutputRoot;
        if (ud.beltDeckMeshes) g.userData.beltDeckMeshes = ud.beltDeckMeshes;
        if (ud.statusLamp) g.userData.statusLamp = ud.statusLamp;
        if (ud.roboDrones) g.userData.roboDrones = ud.roboDrones;
        if (ud.isRadarDish) g.userData.isRadarDish = ud.isRadarDish;
        if (ud.isBeaconAntennas) g.userData.isBeaconAntennas = ud.isBeaconAntennas;
        if (ud.asymmetricChute) g.userData.asymmetricChute = ud.asymmetricChute;
        if (ud.asymmetricMirrorPart) g.userData.asymmetricMirrorPart = ud.asymmetricMirrorPart;
        if (ud.asymmetricLeftPart) g.userData.asymmetricLeftPart = ud.asymmetricLeftPart;
        if (ud.asymmetricRightPart) g.userData.asymmetricRightPart = ud.asymmetricRightPart;
        if (Array.isArray(ud.accentMeshes)) {
          for (let ai = 0; ai < ud.accentMeshes.length; ai++) {
            accentMeshes.push(ud.accentMeshes[ai] as THREE.Mesh);
          }
        }
        if (ud.hearthMesh) g.userData.hearthMesh = ud.hearthMesh;
        if (ud.fireboxMesh) g.userData.fireboxMesh = ud.fireboxMesh;
        if (ud.flywheel) g.userData.flywheel = ud.flywheel;
        if (ud.flywheelAxisZ) g.userData.flywheelAxisZ = ud.flywheelAxisZ;
        if (ud.isPumpImpeller) g.userData.isPumpImpeller = ud.isPumpImpeller;
        if (ud.isSentryTurret) g.userData.isSentryTurret = ud.isSentryTurret;
        if (ud.isRocketSilo) g.userData.isRocketSilo = ud.isRocketSilo;
        if (ud.siloRocketGroup) g.userData.siloRocketGroup = ud.siloRocketGroup;
        if (ud.solarTiltHeads) g.userData.solarTiltHeads = ud.solarTiltHeads;
        if (ud.accumulatorGlowMat) g.userData.accumulatorGlowMat = ud.accumulatorGlowMat;
        if (ud.gateLeaf) g.userData.gateLeaf = ud.gateLeaf;
        if (ud.nuclearCore) g.userData.nuclearCore = ud.nuclearCore;
        if (ud.heatGlowMat) g.userData.heatGlowMat = ud.heatGlowMat;
        if (ud.lampBulbMat) g.userData.lampBulbMat = ud.lampBulbMat;
        if (ud.powerSwitchLedMat) g.userData.powerSwitchLedMat = ud.powerSwitchLedMat;
        if (ud.switchBlade) g.userData.switchBlade = ud.switchBlade;
        if (ud.speakerBeaconMat) g.userData.speakerBeaconMat = ud.speakerBeaconMat;
        if (ud.labCoreMesh) g.userData.labCoreMesh = ud.labCoreMesh;
        if (ud.isRefinery) g.userData.isRefinery = ud.isRefinery;
        if (ud.isChemPlant) g.userData.isChemPlant = ud.isChemPlant;
        if (ud.isPumpjackBeam) g.userData.isPumpjackBeam = ud.isPumpjackBeam;
        if (ud.turret) g.userData.turret = ud.turret;
        if (ud.shoulderPivot) g.userData.shoulderPivot = ud.shoulderPivot;
        if (ud.elbowPivot) g.userData.elbowPivot = ud.elbowPivot;
        if (ud.wristPivot) g.userData.wristPivot = ud.wristPivot;
        if (ud.jawL) g.userData.jawL = ud.jawL;
        if (ud.jawR) g.userData.jawR = ud.jawR;
        if (ud.heldMount) {
          const heldMount = ud.heldMount as THREE.Object3D;
          g.userData.heldMount = heldMount;
          if (!ud.heldItemMesh) {
            const defaultHeldMat = this.host.getCachedHeldItemMat(0xffffff);
            const heldItemMesh = new THREE.Mesh(this.host.itemGeosByShape.ore, defaultHeldMat);
            heldItemMesh.visible = false;
            heldMount.add(heldItemMesh);
            g.userData.heldItemMesh = heldItemMesh;
            g.userData.lastHeldColorHex = 0xffffff;
          } else {
            g.userData.heldItemMesh = ud.heldItemMesh;
          }
        }
        if (ud.steamPuffs) g.userData.steamPuffs = ud.steamPuffs;
        if (ud.fireflyMotes) g.userData.fireflyMotes = ud.fireflyMotes;
        if (ud.thrusterPlume) g.userData.thrusterPlume = ud.thrusterPlume;
        if (ud.thrusterPlumeAxisZ) g.userData.thrusterPlumeAxisZ = ud.thrusterPlumeAxisZ;
        if (ud.ladleTrolley) g.userData.ladleTrolley = ud.ladleTrolley;
        if (ud.refineryFlare) g.userData.refineryFlare = ud.refineryFlare;
        if (ud.chemVatMatL) g.userData.chemVatMatL = ud.chemVatMatL;
        if (ud.chemVatMatR) g.userData.chemVatMatR = ud.chemVatMatR;
        if (ud.spinSpeed !== undefined) g.userData.spinSpeed = ud.spinSpeed;
        if (ud.spinSway) g.userData.spinSway = ud.spinSway;
        if (ud.gearAxisX) g.userData.gearAxisX = ud.gearAxisX;
        if (ud.labCoreBaseY !== undefined) g.userData.labCoreBaseY = ud.labCoreBaseY;
        return g;
      }
    }

    // Stepped cast-iron plinth with corner anchor bolts sitting flush on y = 0
    let planetSkipsPlinth = false;
    if (variantItemId) {
      for (let pi = 0; pi < REGISTERED_PLANET_MODEL_REGISTRIES.length; pi++) {
        if (REGISTERED_PLANET_MODEL_REGISTRIES[pi].skipsDefaultPlinth(variantItemId)) {
          planetSkipsPlinth = true;
          break;
        }
      }
    }
    if (
      type !== 'tunnel' &&
      type !== 'splitter' &&
      !variantSkipsDefaultPlinth(variantItemId) &&
      !planetSkipsPlinth
    ) {
      const plinth = new THREE.Mesh(
        this.host.getCachedMachineGeo('plinth', () => {
              const parts: THREE.BufferGeometry[] = [];
              const lower = createChamferedBoxGeometry(2.12, 0.15, 2.12, 0.16);
              lower.translate(0, 0.075, 0);
              parts.push(lower);
              const upper = createChamferedBoxGeometry(1.94, 0.1, 1.94, 0.14);
              upper.translate(0, 0.195, 0);
              parts.push(upper);
              const boltOff = 0.88;
              for (const bx of [-boltOff, boltOff]) {
                for (const bz of [-boltOff, boltOff]) {
                  const pad = new THREE.CylinderGeometry(0.11, 0.14, 0.16, 6);
                  pad.translate(bx, 0.12, bz);
                  parts.push(pad);
                }
              }
              return mergeSimpleIndexedGeometries(parts);
            }),
        this.host.matSteelDark
      );
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      g.add(plinth);
    }

    // Dedicated procedural 3D silhouette for distinct placeable building variants (core + lazy planet chunks)
    if (variantItemId) {
      const buildCtx = {
        getCachedGeo: (key: string, builder: () => THREE.BufferGeometry) =>
          this.host.getCachedMachineGeo(key, builder),
        chamferedBox: (w: number, h: number, d: number, bevel = 0.08) =>
          createChamferedBoxGeometry(w, h, d, bevel),
        mergeGeos: (geos: THREE.BufferGeometry[]) => mergeSimpleIndexedGeometries(geos),
        mats: this.host.variantMats,
        accentMat,
        accentMeshes,
      };
      if (
        DEDICATED_CAPYTORIO_VARIANT_MODELS.has(variantItemId) &&
        buildDedicatedVariantModel(variantItemId, g, buildCtx)
      ) {
        g.traverse((node) => {
          node.userData.__occluderRoot = g;
          node.userData.ignoreCameraFade = true;
        });
        return g;
      }
      for (let pi = 0; pi < REGISTERED_PLANET_MODEL_REGISTRIES.length; pi++) {
        const planetGroup = REGISTERED_PLANET_MODEL_REGISTRIES[pi].buildVariantModel(
          variantItemId,
          buildCtx,
          type
        );
        if (planetGroup) {
          while (planetGroup.children.length > 0) {
            g.add(planetGroup.children[0]);
          }
          const pud = planetGroup.userData;
          for (const key in pud) {
            if (Object.prototype.hasOwnProperty.call(pud, key) && key !== 'accentMeshes') {
              g.userData[key] = pud[key];
            }
          }
          g.traverse((node) => {
            node.userData.__occluderRoot = g;
            node.userData.ignoreCameraFade = true;
          });
          return g;
        }
      }
    }

    if (type === 'drill') {
      // Heavy A-frame truss electric mining rig + hydraulic guide pistons + fluted auger + power conduits + hazard chute
      const frame = new THREE.Mesh(
        this.host.getCachedMachineGeo('drill_frame', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-0.74, 0.74]) {
            const legF = new THREE.BoxGeometry(0.18, 1.48, 0.22);
            legF.rotateX(0.14);
            legF.translate(sx, 0.92, -0.34);
            parts.push(legF);

            const legB = new THREE.BoxGeometry(0.18, 1.48, 0.22);
            legB.rotateX(-0.14);
            legB.translate(sx, 0.92, 0.34);
            parts.push(legB);

            const cross = new THREE.BoxGeometry(0.14, 0.14, 0.88);
            cross.translate(sx, 0.78, 0);
            parts.push(cross);

            const piston = new THREE.CylinderGeometry(0.08, 0.08, 1.24, 8);
            piston.translate(sx * 0.72, 0.88, 0);
            parts.push(piston);
          }
          // Floor collar around drill bore
          const boreRing = new THREE.TorusGeometry(0.54, 0.08, 8, 16);
          boreRing.rotateX(Math.PI * 0.5);
          boreRing.translate(0, 0.28, 0);
          parts.push(boreRing);
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.host.matSteelLight
      );
      frame.castShadow = true;
      frame.receiveShadow = true;
      g.add(frame);

      const motor = new THREE.Mesh(
        this.host.getCachedMachineGeo('drill_motor', () => {
          const parts: THREE.BufferGeometry[] = [];
          // Open twin-motor gantry flanking an exposed central drill rotary well
          for (const sx of [-0.66, 0.66]) {
            const pod = createChamferedBoxGeometry(0.56, 0.44, 1.18, 0.1);
            pod.translate(sx, 1.62, 0.04);
            parts.push(pod);
          }
          // Rear bridge deck connecting twin drive pods (leaves center rotary spindle open!)
          const rearBridge = createChamferedBoxGeometry(1.76, 0.34, 0.42, 0.08);
          rearBridge.translate(0, 1.64, 0.52);
          parts.push(rearBridge);
          // Front cross-beam tie
          const frontBeam = createChamferedBoxGeometry(1.72, 0.24, 0.28, 0.06);
          frontBeam.translate(0, 1.62, -0.5);
          parts.push(frontBeam);
          return mergeSimpleIndexedGeometries(parts);
        }),
        accentMat
      );
      motor.castShadow = true;
      motor.receiveShadow = true;
      g.add(motor);
      accentMeshes.push(motor);

      const drillTrim = new THREE.Mesh(
        this.host.getCachedMachineGeo('drill_trim', () => {
          const parts: THREE.BufferGeometry[] = [];
          // Heavy central dark-steel rotary gearbox collar + electric motor cooling vents
          const wellRing = new THREE.TorusGeometry(0.46, 0.085, 8, 16);
          wellRing.rotateX(Math.PI * 0.5);
          wellRing.translate(0, 1.76, 0);
          parts.push(wellRing);
          for (const sx of [-0.68, 0.68]) {
            const vent = new THREE.BoxGeometry(0.32, 0.1, 0.72);
            vent.translate(sx, 1.88, 0.04);
            parts.push(vent);
          }
          // Rear electrical junction box (replaces diesel muffler so electric drill reads unmistakably electric)
          const jbox = createChamferedBoxGeometry(0.72, 0.3, 0.34, 0.05);
          jbox.translate(0, 1.94, 0.56);
          parts.push(jbox);
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.host.matSteelDark
      );
      drillTrim.castShadow = true;
      g.add(drillTrim);

      // Twin copper high-voltage power conduit busbars + ceramic insulator caps
      const drillConduits = new THREE.Mesh(
        this.host.getCachedMachineGeo('drill_conduits', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-0.46, 0.46]) {
            const riser = new THREE.CylinderGeometry(0.06, 0.075, 0.52, 8);
            riser.translate(sx, 2.04, 0.56);
            parts.push(riser);
            const coil = new THREE.TorusGeometry(0.11, 0.03, 6, 12);
            coil.rotateX(Math.PI * 0.5);
            coil.translate(sx, 2.24, 0.56);
            parts.push(coil);
          }
          const bus = new THREE.CylinderGeometry(0.05, 0.05, 0.92, 8);
          bus.rotateZ(Math.PI * 0.5);
          bus.translate(0, 2.28, 0.56);
          parts.push(bus);
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.host.matCopper
      );
      drillConduits.castShadow = true;
      g.add(drillConduits);

      const augerGroup = new THREE.Group();
      augerGroup.position.set(0, 0.88, 0);
      const augerMesh = new THREE.Mesh(
        this.host.getCachedMachineGeo('drill_auger', () => {
          const parts: THREE.BufferGeometry[] = [];
          // Tapered fluted drill bit via LatheGeometry
          const bitPts = [
            new THREE.Vector2(0.01, -0.62),
            new THREE.Vector2(0.18, -0.36),
            new THREE.Vector2(0.32, -0.05),
            new THREE.Vector2(0.44, 0.34),
            new THREE.Vector2(0.24, 0.62),
            new THREE.Vector2(0.2, 1.06),
            new THREE.Vector2(0.01, 1.08),
          ];
          parts.push(new THREE.LatheGeometry(bitPts, 10));
          // Stepped helical cutting flight collars
          const flightSpecs: Array<[number, number, number]> = [
            [-0.24, 0.25, 0.055],
            [0.02, 0.35, 0.065],
            [0.28, 0.44, 0.075],
          ];
          for (let i = 0; i < flightSpecs.length; i++) {
            const [fy, fr, ft] = flightSpecs[i];
            const ring = new THREE.TorusGeometry(fr, ft, 6, 14);
            ring.rotateX(Math.PI * 0.5 + 0.16);
            ring.rotateY(i * 1.1);
            ring.translate(0, fy, 0);
            parts.push(ring);
          }
          // Exposed overhead spinning 8-tooth rotary drive wheel visible from oblique camera!
          const topWheel = createSpurGearGeometry(8, 0.44, 0.33, 0.1, 0.14);
          topWheel.translate(0, 1.02, 0);
          parts.push(topWheel);
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.host.matBrass
      );
      augerMesh.castShadow = true;
      augerGroup.add(augerMesh);
      g.add(augerGroup);
      g.userData.spinPart = augerGroup;

      const chute = new THREE.Mesh(
        this.host.getCachedMachineGeo('drill_chute', () => {
          const hood = createChamferedBoxGeometry(0.68, 0.36, 0.66, 0.08);
          hood.translate(0, 0.4, -0.96);
          return hood;
        }),
        this.host.matHazardYellow
      );
      chute.castShadow = true;
      g.add(chute);

      const mouth = new THREE.Mesh(
        this.host.getCachedMachineGeo('drill_mouth', () => new THREE.BoxGeometry(0.48, 0.22, 0.1)),
        this.host.matDarkVoid
      );
      mouth.position.set(0, 0.36, -1.26);
      g.add(mouth);

      const lamp = new THREE.Mesh(
        this.host.getCachedMachineGeo('machine_status_lamp', () => new THREE.SphereGeometry(0.11, 8, 6)),
        this.host.matStatusLampOn
      );
      lamp.position.set(0, 2.15, -0.26);
      g.add(lamp);
      g.userData.statusLamp = lamp;
    } else if (type === 'inserter') {
      // Articulated Factorio servo inserter with hydraulic rods + paired pneumatic pincer claws
      // Pooled geometry budget strictly <= 22 across all standard furnace+inserter instances
      const isBurnerInserter = variantItemId === 'burner_inserter';
      const isBulkInserter = variantItemId === 'bulk_inserter';
      const ped = new THREE.Mesh(
        this.host.getCachedMachineGeo('ins_ped', () => {
          const lower = new THREE.CylinderGeometry(0.64, 0.76, 0.16, 8);
          lower.translate(0, 0.29, 0);
          const flange = new THREE.CylinderGeometry(0.46, 0.54, 0.14, 8);
          flange.translate(0, 0.4, 0);
          return mergeSimpleIndexedGeometries([lower, flange]);
        }),
        this.host.matSteelLight
      );
      ped.castShadow = true;
      ped.receiveShadow = true;
      g.add(ped);

      const turret = new THREE.Group();
      turret.position.set(0, 0.42, 0);

      const turretCollar = new THREE.Mesh(
        this.host.getCachedMachineGeo(
          isBulkInserter ? 'ins_collar_bulk' : 'ins_collar',
          () => {
            const parts: THREE.BufferGeometry[] = [];
            const core = new THREE.CylinderGeometry(
              isBulkInserter ? 0.44 : 0.38,
              isBulkInserter ? 0.52 : 0.46,
              0.24,
              8
            );
            core.translate(0, 0.1, 0);
            const servoPod = createChamferedBoxGeometry(
              isBulkInserter ? 0.76 : 0.56,
              isBulkInserter ? 0.28 : 0.22,
              isBulkInserter ? 0.52 : 0.42,
              0.06
            );
            servoPod.translate(0, 0.14, 0.18);
            parts.push(core, servoPod);
            if (isBulkInserter) {
              // Twin heavy hydraulic shoulder fairings
              for (const sx of [-0.36, 0.36]) {
                const pod = new THREE.CylinderGeometry(0.11, 0.13, 0.32, 8);
                pod.translate(sx, 0.22, 0.04);
                parts.push(pod);
              }
            }
            return mergeSimpleIndexedGeometries(parts);
          }
        ),
        accentMat
      );
      turret.add(turretCollar);
      accentMeshes.push(turretCollar);

      if (isBurnerInserter) {
        // Mini coal firebox & stubby smokestack mounted on rear of burner_inserter turret
        const firebox = new THREE.Mesh(
          this.host.getCachedMachineGeo('ins_burner_firebox', () => {
            const stove = createChamferedBoxGeometry(0.46, 0.36, 0.38, 0.05);
            stove.translate(0, 0.24, 0.42);
            const chimney = new THREE.CylinderGeometry(0.08, 0.11, 0.44, 8);
            chimney.translate(0.14, 0.58, 0.48);
            const cap = new THREE.CylinderGeometry(0.12, 0.09, 0.07, 8);
            cap.translate(0.14, 0.82, 0.48);
            return mergeSimpleIndexedGeometries([stove, chimney, cap]);
          }),
          this.host.matSteelDark
        );
        firebox.castShadow = true;
        turret.add(firebox);
      }

      const shoulderPivot = new THREE.Group();
      shoulderPivot.position.set(0, 0.22, 0);

      const shoulderPin = new THREE.Mesh(
        this.host.getCachedMachineGeo('ins_pin', () => {
          const axle = new THREE.CylinderGeometry(0.17, 0.17, 0.48, 10);
          axle.rotateZ(Math.PI * 0.5);
          return axle;
        }),
        this.host.matSteelDark
      );
      shoulderPivot.add(shoulderPin);

      // Merged twin upper truss booms + cross-braces (1 shared geo!)
      const upperBoom = new THREE.Mesh(
        this.host.getCachedMachineGeo('ins_upper', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-0.13, 0.13]) {
            const rail = new THREE.BoxGeometry(0.1, INSERTER_UPPER_ARM_LEN, 0.22);
            rail.translate(sx, INSERTER_UPPER_ARM_LEN * 0.5, 0);
            parts.push(rail);
          }
          for (const cy of [0.48, 1.12]) {
            const brace = new THREE.BoxGeometry(0.28, 0.1, 0.16);
            brace.translate(0, cy, 0);
            parts.push(brace);
          }
          return mergeSimpleIndexedGeometries(parts);
        }),
        accentMat
      );
      upperBoom.castShadow = true;
      shoulderPivot.add(upperBoom);
      accentMeshes.push(upperBoom);

      const upperStrut = new THREE.Mesh(
        this.host.getCachedMachineGeo('ins_strut', () => {
          const cyl = new THREE.CylinderGeometry(0.065, 0.065, 1.18, 8);
          cyl.translate(0, 0.72, 0.12);
          const sleeve = new THREE.CylinderGeometry(0.095, 0.095, 0.52, 8);
          sleeve.translate(0, 0.44, 0.12);
          return mergeSimpleIndexedGeometries([cyl, sleeve]);
        }),
        this.host.matSteelLight
      );
      shoulderPivot.add(upperStrut);

      const elbowPivot = new THREE.Group();
      elbowPivot.position.set(0, INSERTER_UPPER_ARM_LEN, 0);

      const elbowDrum = new THREE.Mesh(
        this.host.getCachedMachineGeo('ins_drum', () => {
          const drum = new THREE.CylinderGeometry(0.2, 0.2, 0.38, 12);
          drum.rotateZ(Math.PI * 0.5);
          return drum;
        }),
        this.host.matSteelDark
      );
      elbowPivot.add(elbowDrum);

      const elbowCap = new THREE.Mesh(
        this.host.getCachedMachineGeo('ins_cap', () => {
          const cap = new THREE.CylinderGeometry(0.12, 0.12, 0.44, 10);
          cap.rotateZ(Math.PI * 0.5);
          return cap;
        }),
        this.host.matBrass
      );
      elbowPivot.add(elbowCap);

      const forearm = new THREE.Mesh(
        this.host.getCachedMachineGeo('ins_forearm', () => {
          const boom = new THREE.BoxGeometry(0.16, 0.15, INSERTER_FOREARM_LEN);
          boom.translate(0, 0, -INSERTER_FOREARM_LEN * 0.5);
          const rod = new THREE.CylinderGeometry(0.045, 0.045, INSERTER_FOREARM_LEN * 0.76, 8);
          rod.rotateX(Math.PI * 0.5);
          rod.translate(0, -0.09, -INSERTER_FOREARM_LEN * 0.48);
          return mergeSimpleIndexedGeometries([boom, rod]);
        }),
        this.host.matSteelLight
      );
      forearm.castShadow = true;
      elbowPivot.add(forearm);

      const forearmRib = new THREE.Mesh(
        this.host.getCachedMachineGeo('ins_rib', () => {
          const rib = createChamferedBoxGeometry(0.22, 0.09, 1.24, 0.04);
          rib.translate(0, 0.08, -0.78);
          return rib;
        }),
        accentMat
      );
      elbowPivot.add(forearmRib);
      accentMeshes.push(forearmRib);

      const wristPivot = new THREE.Group();
      wristPivot.position.set(0, 0, -INSERTER_FOREARM_LEN);

      const wristHub = new THREE.Mesh(
        this.host.getCachedMachineGeo(isBulkInserter ? 'ins_wrist_bulk' : 'ins_wrist', () => {
          const hub = createChamferedBoxGeometry(
            isBulkInserter ? 0.5 : 0.36,
            isBulkInserter ? 0.18 : 0.15,
            isBulkInserter ? 0.34 : 0.24,
            0.04
          );
          const collar = new THREE.CylinderGeometry(0.1, 0.1, 0.18, 8);
          collar.rotateX(Math.PI * 0.5);
          collar.translate(0, 0, 0.12);
          return mergeSimpleIndexedGeometries([hub, collar]);
        }),
        this.host.matSteelDark
      );
      wristPivot.add(wristHub);

      // Curved pneumatic pincer claws (wide dual-finger scoop jaws for bulk_inserter)
      const jawGeo = this.host.getCachedMachineGeo(
        isBulkInserter ? 'ins_bulk_jaw' : 'ins_jaw',
        () => {
          if (isBulkInserter) {
            const parts: THREE.BufferGeometry[] = [];
            for (const fz of [-0.11, 0.11]) {
              const upper = new THREE.BoxGeometry(0.08, 0.2, 0.11);
              upper.rotateZ(-0.24);
              upper.translate(-0.03, -0.09, fz);
              const tip = new THREE.BoxGeometry(0.075, 0.18, 0.11);
              tip.rotateZ(0.36);
              tip.translate(0.015, -0.24, fz);
              parts.push(upper, tip);
            }
            const scoopBar = new THREE.BoxGeometry(0.06, 0.08, 0.32);
            scoopBar.translate(0.01, -0.28, 0);
            parts.push(scoopBar);
            return mergeSimpleIndexedGeometries(parts);
          }
          const upperFinger = new THREE.BoxGeometry(0.065, 0.16, 0.14);
          upperFinger.rotateZ(-0.22);
          upperFinger.translate(-0.02, -0.08, 0);
          const lowerTip = new THREE.BoxGeometry(0.055, 0.15, 0.12);
          lowerTip.rotateZ(0.32);
          lowerTip.translate(0.01, -0.21, 0);
          return mergeSimpleIndexedGeometries([upperFinger, lowerTip]);
        }
      );
      const jawL = new THREE.Mesh(jawGeo, this.host.matBrass);
      jawL.position.set(isBulkInserter ? -0.19 : -0.15, -0.05, 0);
      wristPivot.add(jawL);

      const jawR = new THREE.Mesh(jawGeo, this.host.matBrass);
      jawR.scale.x = -1;
      jawR.position.set(isBulkInserter ? 0.19 : 0.15, -0.05, 0);
      wristPivot.add(jawR);

      // Single shared-geometry held item mesh swapping geometry + cached multi-tone material (16x fewer scene nodes!)
      const defaultHeldMat = this.host.getCachedHeldItemMat(0xffffff);
      const heldMount = new THREE.Group();
      heldMount.position.set(0, -0.28, 0);
      const heldItemMesh = new THREE.Mesh(this.host.itemGeosByShape.ore, defaultHeldMat);
      heldItemMesh.visible = false;
      heldMount.add(heldItemMesh);
      wristPivot.add(heldMount);

      elbowPivot.add(wristPivot);
      shoulderPivot.add(elbowPivot);
      turret.add(shoulderPivot);
      g.add(turret);

      g.userData.turret = turret;
      g.userData.shoulderPivot = shoulderPivot;
      g.userData.elbowPivot = elbowPivot;
      g.userData.wristPivot = wristPivot;
      g.userData.jawL = jawL;
      g.userData.jawR = jawR;
      g.userData.heldMount = heldMount;
      g.userData.heldItemMesh = heldItemMesh;
      g.userData.lastHeldColorHex = 0xffffff;
    } else if (type === 'furnace') {
      // Domed stoneware brick kiln + merged ironwork bands & twin flanged chimneys + copper coil
      // Strictly 6 pooled geometries (plinth + kiln + ironwork + copper + hearth + port <= 6!)
      const kiln = new THREE.Mesh(
        this.host.getCachedMachineGeo('furn_kiln', () => {
          const pts = [
            new THREE.Vector2(0.01, 0.22),
            new THREE.Vector2(1.02, 0.22),
            new THREE.Vector2(0.98, 0.72),
            new THREE.Vector2(0.9, 1.24),
            new THREE.Vector2(0.76, 1.56),
            new THREE.Vector2(0.46, 1.78),
            new THREE.Vector2(0.01, 1.82),
          ];
          return new THREE.LatheGeometry(pts, 12);
        }),
        this.host.matBrick
      );
      kiln.castShadow = true;
      kiln.receiveShadow = true;
      g.add(kiln);

      const ironwork = new THREE.Mesh(
        this.host.getCachedMachineGeo('furn_ironwork', () => {
          const parts: THREE.BufferGeometry[] = [];
          // 2 heavy forged-iron kiln tension hoops
          for (const [hy, hr] of [
            [0.54, 1.0],
            [1.18, 0.92],
          ]) {
            const band = new THREE.TorusGeometry(hr, 0.045, 6, 16);
            band.rotateX(Math.PI * 0.5);
            band.translate(0, hy, 0);
            parts.push(band);
          }
          // Twin tall flanged smokestacks
          for (const sx of [-0.46, 0.46]) {
            const stack = new THREE.CylinderGeometry(0.17, 0.22, 1.08, 10);
            stack.translate(sx, 1.92, 0.32);
            parts.push(stack);
            const lip = new THREE.CylinderGeometry(0.24, 0.2, 0.12, 10);
            lip.translate(sx, 2.46, 0.32);
            parts.push(lip);
          }
          // Arched cast-iron firebox surround
          const archFrame = new THREE.TorusGeometry(0.42, 0.075, 6, 12, Math.PI);
          archFrame.translate(0, 0.74, -0.94);
          parts.push(archFrame);
          for (const px of [-0.42, 0.42]) {
            const post = new THREE.BoxGeometry(0.14, 0.46, 0.16);
            post.translate(px, 0.52, -0.94);
            parts.push(post);
          }
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.host.matSteelDark
      );
      ironwork.castShadow = true;
      g.add(ironwork);

      const hearth = new THREE.Mesh(
        this.host.getCachedMachineGeo('furn_hearth', () => {
          const box = new THREE.BoxGeometry(0.74, 0.52, 0.18);
          const dome = new THREE.CylinderGeometry(0.37, 0.37, 0.18, 10, 1, false, 0, Math.PI);
          dome.rotateZ(Math.PI * 0.5);
          dome.rotateY(Math.PI * 0.5);
          dome.translate(0, 0.26, 0);
          return mergeSimpleIndexedGeometries([box, dome]);
        }),
        this.host.matFurnaceHearthIdle
      );
      hearth.position.set(0, 0.54, -0.92);
      g.add(hearth);
      g.userData.hearthMesh = hearth;

      const copperCrown = new THREE.Mesh(
        this.host.getCachedMachineGeo('furn_ring', () => {
          const ring = new THREE.TorusGeometry(0.74, 0.08, 8, 16);
          ring.rotateX(Math.PI * 0.5);
          ring.translate(0, 1.56, 0);
          const cap = new THREE.CylinderGeometry(0.28, 0.36, 0.22, 10);
          cap.translate(0, 1.88, -0.06);
          return mergeSimpleIndexedGeometries([ring, cap]);
        }),
        this.host.matCopper
      );
      g.add(copperCrown);

      const furnaceOutPort = new THREE.Mesh(
        this.host.getCachedMachineGeo('furn_port', () => {
          const apron = createChamferedBoxGeometry(0.72, 0.22, 0.42, 0.06);
          apron.translate(0, 0.28, -1.0);
          return apron;
        }),
        this.host.matHazardYellow
      );
      g.add(furnaceOutPort);
    } else if (type === 'assembler') {
      // Chamfered heavy industrial chassis + gantry + real toothed meshing spur gears + stamping press
      // Tier-specific hardware differentiates AM1 (riveted industrial), AM2 (fluid port), and AM3 (twin pistons + speed fins)
      const isAm2 = variantItemId === 'assembling_machine_2';
      const isAm3 = variantItemId === 'assembling_machine_3';
      const hull = new THREE.Mesh(
        this.host.getCachedMachineGeo(
          isAm3 ? 'asm3_hull' : isAm2 ? 'asm2_hull' : 'asm_hull',
          () => {
            const parts: THREE.BufferGeometry[] = [];
            const body = createChamferedBoxGeometry(1.9, 0.96, 1.9, 0.22);
            body.translate(0, 0.72, 0);
            parts.push(body);
            // Side radiator louvre pods
            for (const sx of [-0.94, 0.94]) {
              const pod = createChamferedBoxGeometry(0.22, 0.62, 1.12, 0.06);
              pod.translate(sx, 0.74, 0);
              parts.push(pod);
            }
            if (isAm3) {
              // 4 sculpted speed-module cooling fins at upper corners
              for (const sx of [-0.88, 0.88]) {
                for (const sz of [-0.72, 0.72]) {
                  const fin = createChamferedBoxGeometry(0.24, 0.48, 0.24, 0.05);
                  fin.translate(sx, 1.38, sz);
                  parts.push(fin);
                }
              }
            }
            return mergeSimpleIndexedGeometries(parts);
          }
        ),
        accentMat
      );
      hull.castShadow = true;
      hull.receiveShadow = true;
      g.add(hull);
      accentMeshes.push(hull);

      const gantry = new THREE.Mesh(
        this.host.getCachedMachineGeo('asm_gantry', () => {
          const parts: THREE.BufferGeometry[] = [];
          // 4 heavy corner stanchions
          for (const cx of [-0.78, 0.78]) {
            for (const cz of [-0.78, 0.78]) {
              const post = new THREE.BoxGeometry(0.24, 1.24, 0.24);
              post.translate(cx, 0.84, cz);
              parts.push(post);
            }
          }
          // Overhead gantry cross-beam for stamping press
          const beam = new THREE.BoxGeometry(1.74, 0.18, 0.28);
          beam.translate(0, 1.88, -0.34);
          parts.push(beam);
          for (const sx of [-0.76, 0.76]) {
            const riser = new THREE.BoxGeometry(0.16, 0.56, 0.22);
            riser.translate(sx, 1.62, -0.34);
            parts.push(riser);
          }
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.host.matSteelDark
      );
      gantry.castShadow = true;
      g.add(gantry);

      const hood = new THREE.Mesh(
        this.host.getCachedMachineGeo(isAm3 ? 'asm3_hood' : 'asm_hood', () => {
          const parts: THREE.BufferGeometry[] = [];
          const deck = createChamferedBoxGeometry(1.5, 0.26, 1.5, 0.16);
          deck.translate(0, 1.34, 0);
          parts.push(deck);
          if (isAm3) {
            for (const px of [-0.34, 0.34]) {
              const housing = new THREE.CylinderGeometry(0.18, 0.22, 0.42, 10);
              housing.translate(px, 1.98, -0.34);
              parts.push(housing);
            }
            const crown = createChamferedBoxGeometry(1.24, 0.14, 0.36, 0.04);
            crown.translate(0, 2.2, -0.34);
            parts.push(crown);
          } else {
            const pressHousing = new THREE.CylinderGeometry(0.2, 0.24, 0.36, 10);
            pressHousing.translate(0, 1.98, -0.34);
            parts.push(pressHousing);
          }
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.host.matSteelLight
      );
      hood.castShadow = true;
      g.add(hood);

      if (isAm2 || isAm3) {
        // Prominent copper fluid-port collar & valve wheel reflecting fluid-recipe support on AM2 & AM3
        const fluidPort = new THREE.Mesh(
          this.host.getCachedMachineGeo(isAm3 ? 'asm3_fluid_port' : 'asm2_fluid_port', () => {
            const parts: THREE.BufferGeometry[] = [];
            const pipe = new THREE.CylinderGeometry(0.16, 0.18, 0.44, 10);
            pipe.rotateX(Math.PI * 0.5);
            pipe.translate(0, 0.62, 1.0);
            const flange = new THREE.CylinderGeometry(0.26, 0.26, 0.1, 10);
            flange.rotateX(Math.PI * 0.5);
            flange.translate(0, 0.62, 1.18);
            const valve = new THREE.TorusGeometry(0.18, 0.035, 6, 12);
            valve.rotateX(Math.PI * 0.5);
            valve.translate(0, 0.94, 0.98);
            parts.push(pipe, flange, valve);
            if (isAm3) {
              // High-speed brass stabilizer rails spanning top deck
              for (const rx of [-0.74, 0.74]) {
                const rail = new THREE.BoxGeometry(0.1, 0.12, 1.48);
                rail.translate(rx, 1.54, 0.08);
                parts.push(rail);
              }
            }
            return mergeSimpleIndexedGeometries(parts);
          }),
          isAm3 ? this.host.matBrass : this.host.matCopper
        );
        fluidPort.castShadow = true;
        g.add(fluidPort);
      }

      // True toothed meshing spur gears (10-tooth brass + 8-tooth steel, center distance = 0.76)
      const gearA = new THREE.Mesh(
        this.host.getCachedMachineGeo('asm_gearA', () => createSpurGearGeometry(10, 0.44, 0.34, 0.1, 0.14)),
        this.host.matBrass
      );
      gearA.position.set(-0.36, 1.56, 0.26);
      gearA.castShadow = true;
      g.add(gearA);

      const gearB = new THREE.Mesh(
        this.host.getCachedMachineGeo('asm_gearB', () => createSpurGearGeometry(8, 0.35, 0.26, 0.08, 0.14)),
        this.host.matSteelLight
      );
      gearB.position.set(0.38, 1.56, 0.26);
      gearB.castShadow = true;
      g.add(gearB);

      // Reciprocating stamping press piston head (twin pistons on AM3!)
      const pressHead = new THREE.Mesh(
        this.host.getCachedMachineGeo(isAm3 ? 'asm3_press' : 'asm_press', () => {
          if (isAm3) {
            const parts: THREE.BufferGeometry[] = [];
            for (const px of [-0.34, 0.34]) {
              const shaft = new THREE.CylinderGeometry(0.085, 0.085, 0.5, 8);
              shaft.translate(px, 0.2, 0);
              parts.push(shaft);
            }
            const ram = createChamferedBoxGeometry(0.96, 0.15, 0.38, 0.05);
            ram.translate(0, -0.06, 0);
            parts.push(ram);
            return mergeSimpleIndexedGeometries(parts);
          }
          const shaft = new THREE.CylinderGeometry(0.09, 0.09, 0.48, 8);
          shaft.translate(0, 0.18, 0);
          const ram = createChamferedBoxGeometry(0.44, 0.14, 0.36, 0.05);
          ram.translate(0, -0.06, 0);
          return mergeSimpleIndexedGeometries([shaft, ram]);
        }),
        this.host.matCopper
      );
      pressHead.position.set(0, 1.62, -0.34);
      g.add(pressHead);

      const portOut = new THREE.Mesh(
        this.host.getCachedMachineGeo('asm_port', () => {
          const apron = createChamferedBoxGeometry(0.76, 0.32, 0.34, 0.06);
          apron.translate(0, 0.44, -0.98);
          return apron;
        }),
        this.host.matHazardYellow
      );
      g.add(portOut);

      const lamp = new THREE.Mesh(
        this.host.getCachedMachineGeo('machine_status_lamp', () => new THREE.SphereGeometry(0.11, 8, 6)),
        this.host.matStatusLampOn
      );
      lamp.position.set(0.68, 1.58, -0.64);
      g.add(lamp);

      g.userData.gearA = gearA;
      g.userData.gearB = gearB;
      g.userData.pressHead = pressHead;
      g.userData.statusLamp = lamp;
    } else if (type === 'boiler' || type === 'generator') {
      // Domed horizontal Lathe boiler + iron saddles & spark-arrestor stack + TubeGeometry copper manifold + spoked brass flywheel
      const boiler = new THREE.Mesh(
        this.host.getCachedMachineGeo('gen_boiler', () => {
          const boilerPts = [
            new THREE.Vector2(0.01, -0.88),
            new THREE.Vector2(0.46, -0.82),
            new THREE.Vector2(0.66, -0.64),
            new THREE.Vector2(0.68, 0.64),
            new THREE.Vector2(0.46, 0.82),
            new THREE.Vector2(0.01, 0.88),
          ];
          const tank = new THREE.LatheGeometry(boilerPts, 14);
          tank.rotateX(Math.PI * 0.5);
          tank.translate(0.06, 1.0, 0);
          const steamDome = new THREE.CylinderGeometry(0.32, 0.38, 0.34, 10);
          steamDome.translate(0.06, 1.72, -0.14);
          return mergeSimpleIndexedGeometries([tank, steamDome]);
        }),
        accentMat
      );
      boiler.castShadow = true;
      boiler.receiveShadow = true;
      g.add(boiler);
      accentMeshes.push(boiler);

      const cradleAndStack = new THREE.Mesh(
        this.host.getCachedMachineGeo('gen_stack', () => {
          const parts: THREE.BufferGeometry[] = [];
          // Twin mounting saddles + riveted boiler bands + end-cap bolted rings
          for (const sz of [-0.46, 0.46]) {
            const saddle = new THREE.BoxGeometry(1.16, 0.44, 0.22);
            saddle.translate(0.06, 0.44, sz);
            parts.push(saddle);
            const band = new THREE.TorusGeometry(0.69, 0.045, 6, 16);
            band.translate(0.06, 1.0, sz);
            parts.push(band);
          }
          const topSpine = new THREE.BoxGeometry(0.18, 0.12, 1.28);
          topSpine.translate(0.06, 1.66, 0.06);
          parts.push(topSpine);
          const rearHatch = new THREE.CylinderGeometry(0.34, 0.38, 0.14, 10);
          rearHatch.rotateX(Math.PI * 0.5);
          rearHatch.translate(0.06, 1.0, 0.86);
          parts.push(rearHatch);
          // Tall flanged exhaust smokestack + spark arrestor crown
          const stack = new THREE.CylinderGeometry(0.22, 0.28, 1.48, 10);
          stack.translate(0.48, 1.92, 0.46);
          parts.push(stack);
          const cap = new THREE.CylinderGeometry(0.32, 0.24, 0.16, 10);
          cap.translate(0.48, 2.68, 0.46);
          parts.push(cap);
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.host.matSteelDark
      );
      cradleAndStack.castShadow = true;
      g.add(cradleAndStack);

      const firebox = new THREE.Mesh(
        this.host.getCachedMachineGeo('gen_firebox', () => new THREE.BoxGeometry(0.68, 0.44, 0.22)),
        this.host.matGeneratorFireboxIdle
      );
      firebox.position.set(0.06, 0.64, -0.84);
      g.add(firebox);
      g.userData.fireboxMesh = firebox;

      // Curved TubeGeometry copper steam manifold running from steam dome to turbine flywheel side + pressure gauge
      const pipe = new THREE.Mesh(
        this.host.getCachedMachineGeo('gen_pipe', () => {
          const curve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(0.06, 1.82, -0.14),
            new THREE.Vector3(-0.36, 1.86, -0.14),
            new THREE.Vector3(-0.68, 1.56, -0.06),
            new THREE.Vector3(-0.74, 1.06, 0.14),
          ]);
          const tube = new THREE.TubeGeometry(curve, 14, 0.095, 8, false);
          const flange = new THREE.CylinderGeometry(0.15, 0.15, 0.12, 8);
          flange.rotateZ(Math.PI * 0.5);
          flange.translate(-0.74, 1.02, 0.14);
          const gaugeCap = new THREE.CylinderGeometry(0.22, 0.26, 0.14, 10);
          gaugeCap.translate(0.06, 1.94, -0.14);
          return mergeSimpleIndexedGeometries([tube, flange, gaugeCap]);
        }),
        this.host.matCopper
      );
      pipe.castShadow = true;
      g.add(pipe);

      // Spoked brass flywheel (rim + 4 radial spokes + hub merged into 1 geo!)
      const flywheel = new THREE.Mesh(
        this.host.getCachedMachineGeo('gen_flywheel', () => {
          const parts: THREE.BufferGeometry[] = [];
          const rim = new THREE.TorusGeometry(0.58, 0.095, 8, 18);
          rim.rotateY(Math.PI * 0.5);
          parts.push(rim);
          for (let i = 0; i < 4; i++) {
            const spoke = new THREE.BoxGeometry(0.08, 1.08, 0.1);
            spoke.rotateX((i * Math.PI) / 4);
            parts.push(spoke);
          }
          const hub = new THREE.CylinderGeometry(0.18, 0.18, 0.22, 10);
          hub.rotateZ(Math.PI * 0.5);
          parts.push(hub);
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.host.matBrass
      );
      flywheel.position.set(-0.88, 1.0, 0.14);
      flywheel.castShadow = true;
      g.add(flywheel);
      g.userData.flywheel = flywheel;

      const hopperLip = new THREE.Mesh(
        this.host.getCachedMachineGeo('gen_lip', () => {
          const lip = createChamferedBoxGeometry(0.76, 0.18, 0.3, 0.05);
          lip.translate(0.06, 0.34, -0.94);
          return lip;
        }),
        this.host.matHazardYellow
      );
      g.add(hopperLip);
    } else if (type === 'lab') {
      // Hexagonal research console + perimeter accent pylons + geodesic brass dome ribs + dual counter-rotating gyro rings
      const consoleBase = new THREE.Mesh(
        this.host.getCachedMachineGeo('lab_base', () => {
          const parts: THREE.BufferGeometry[] = [];
          const lowerHex = new THREE.CylinderGeometry(0.98, 1.08, 0.34, 6);
          lowerHex.translate(0, 0.4, 0);
          parts.push(lowerHex);
          const upperCollar = new THREE.CylinderGeometry(0.9, 0.96, 0.18, 12);
          upperCollar.translate(0, 0.64, 0);
          parts.push(upperCollar);
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.host.matSteelLight
      );
      consoleBase.castShadow = true;
      consoleBase.receiveShadow = true;
      g.add(consoleBase);

      const labPylons = new THREE.Mesh(
        this.host.getCachedMachineGeo('lab_pylons', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (let i = 0; i < 3; i++) {
            const ang = (i * Math.PI * 2) / 3 + Math.PI / 6;
            const tower = new THREE.CylinderGeometry(0.14, 0.22, 0.54, 6);
            tower.translate(Math.cos(ang) * 0.94, 0.64, Math.sin(ang) * 0.94);
            parts.push(tower);
            const emitter = new THREE.CylinderGeometry(0.07, 0.14, 0.2, 6);
            emitter.translate(Math.cos(ang) * 0.94, 1.0, Math.sin(ang) * 0.94);
            parts.push(emitter);
          }
          return mergeSimpleIndexedGeometries(parts);
        }),
        accentMat
      );
      labPylons.castShadow = true;
      g.add(labPylons);
      accentMeshes.push(labPylons);

      // Geodesic brass meridian dome cage (pre-scaled vertically to counteract 2.86x1.72x2.86 dome squash!)
      const domeRibs = new THREE.Mesh(
        this.host.getCachedMachineGeo('lab_ribs', () => {
          const parts: THREE.BufferGeometry[] = [];
          const eqRing = new THREE.TorusGeometry(0.91, 0.042, 6, 20);
          eqRing.rotateX(Math.PI * 0.5);
          eqRing.translate(0, 0.72, 0);
          parts.push(eqRing);
          for (let i = 0; i < 3; i++) {
            const arc = new THREE.TorusGeometry(0.91, 0.034, 6, 16, Math.PI);
            arc.scale(1, 1.48, 1);
            arc.rotateY((i * Math.PI) / 3);
            arc.translate(0, 0.72, 0);
            parts.push(arc);
          }
          const finial = new THREE.CylinderGeometry(0.08, 0.15, 0.24, 8);
          finial.translate(0, 2.12, 0);
          parts.push(finial);
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.host.matBrass
      );
      g.add(domeRibs);

      // Stationary aspect-compensated wrapper keeps tumbling gyro rings & core circular inside dome (0.68 < 0.88)
      const labInnerWrap = new THREE.Group();
      labInnerWrap.position.y = 1.38;
      labInnerWrap.scale.set(1, 1.48, 1);
      g.add(labInnerWrap);

      const core = new THREE.Mesh(
        this.host.getCachedMachineGeo('lab_core', () => new THREE.OctahedronGeometry(0.34, 0)),
        this.host.matLabCoreIdle
      );
      labInnerWrap.add(core);
      g.userData.labCoreMesh = core;
      g.userData.labCoreBaseY = 0;

      const labRingA = new THREE.Mesh(
        this.host.getCachedMachineGeo('lab_ringA', () => new THREE.TorusGeometry(0.54, 0.036, 6, 20)),
        this.host.matBrass
      );
      labInnerWrap.add(labRingA);

      const labRingB = new THREE.Mesh(
        this.host.getCachedMachineGeo('lab_ringB', () => new THREE.TorusGeometry(0.66, 0.032, 6, 20)),
        this.host.matCopper
      );
      labInnerWrap.add(labRingB);

      const dome = new THREE.Mesh(
        this.host.getCachedMachineGeo('lab_dome', () => {
          const sph = new THREE.SphereGeometry(0.88, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.54);
          sph.scale(1, 1.48, 1);
          return sph;
        }),
        this.host.matLabGlass
      );
      dome.position.y = 0.7;
      dome.renderOrder = 3;
      g.add(dome);

      g.userData.spinPart = core;
      g.userData.labRingA = labRingA;
      g.userData.labRingB = labRingB;
    } else if (type === 'splitter') {
      // Sculpted 2x1 Factorio-style mechanical splitter: full-length open intake/exit conveyor belts,
      // raised sorting hood with clear tunnel mouths so items visibly roll inside, hazard lintels, and twin brass capstans
      const halfSpan = CAPYTORIO_TILE_SIZE * 0.5;
      const beltWidth = CAPYTORIO_TILE_SIZE * 0.88;
      const seamlessLen = CAPYTORIO_TILE_SIZE + 0.02;

      const decks = new THREE.Mesh(
        this.host.getCachedMachineGeo('split_lane_chassis_2x1', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-halfSpan, halfSpan]) {
            // Flush steel belt chassis matching transport belts (top y = 0.125)
            const lane = new THREE.BoxGeometry(beltWidth, 0.125, seamlessLen);
            lane.translate(sx, 0.0625, 0);
            parts.push(lane);
          }
          // Low outer conveyor side rails running full tile length
          const outerRailX = halfSpan + beltWidth * 0.5 - 0.055;
          for (const rx of [-outerRailX, outerRailX]) {
            const rail = new THREE.BoxGeometry(0.11, 0.055, seamlessLen);
            rail.translate(rx, 0.145, 0);
            parts.push(rail);
          }
          // Outer side housing walls ONLY along central sorting bridge (leaving intake/exit belts visibly open)
          for (const wx of [-CAPYTORIO_TILE_SIZE + 0.18, CAPYTORIO_TILE_SIZE - 0.18]) {
            const wall = new THREE.BoxGeometry(0.16, 0.78, 1.24);
            wall.translate(wx, 0.45, 0);
            parts.push(wall);
          }
          // Recessed dark gear wells atop sorting bridge
          for (const sx of [-halfSpan, halfSpan]) {
            const well = new THREE.CylinderGeometry(0.46, 0.48, 0.08, 12);
            well.translate(sx, 0.96, -0.06);
            parts.push(well);
          }
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.host.matSteelDark
      );
      decks.receiveShadow = true;
      g.add(decks);

      // Twin animated scrolling conveyor belt decks flush with adjacent belts (y = 0.138)
      const splitBeltDeckGeo = this.host.getCachedMachineGeo('split_anim_decks_2x1', () => {
        const parts: THREE.BufferGeometry[] = [];
        for (const sx of [-halfSpan, halfSpan]) {
          const strip = createConveyorDeckStripGeometry(
            beltWidth - 0.18,
            seamlessLen * 0.5,
            0.138,
            -seamlessLen * 0.5,
            0.138,
            0
          );
          strip.translate(sx, 0, 0);
          parts.push(strip);
        }
        return mergeSimpleIndexedGeometries(parts);
      });
      const splitBeltDeckMesh = new THREE.Mesh(
        splitBeltDeckGeo,
        this.host.beltDeckMats[0] ?? this.host.matSteelDark
      );
      splitBeltDeckMesh.receiveShadow = true;
      g.add(splitBeltDeckMesh);
      g.userData.beltDeckMeshes = [splitBeltDeckMesh];

      // Dark interior sorting-throat shadow inside the central sorting hood (clear mouth opening y = 0.14..0.48)
      const throatVoid = new THREE.Mesh(
        this.host.getCachedMachineGeo('split_throat_void_2x1', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-halfSpan, halfSpan]) {
            const inner = new THREE.BoxGeometry(1.94, 0.34, 0.24);
            inner.translate(sx, 0.31, 0);
            parts.push(inner);
          }
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.host.matDarkVoid
      );
      g.add(throatVoid);

      // Raised sorting bridge hood (bottom clearance y = 0.48 so items glide cleanly under the entrance lip)
      const bridge = new THREE.Mesh(
        this.host.getCachedMachineGeo('split_bridge_2x1', () => {
          const hull = createChamferedBoxGeometry(CAPYTORIO_TILE_SIZE * 2 - 0.24, 0.48, 1.16, 0.12);
          hull.translate(0, 0.72, 0);
          return hull;
        }),
        accentMat
      );
      bridge.castShadow = true;
      bridge.receiveShadow = true;
      g.add(bridge);
      accentMeshes.push(bridge);

      const centerDivider = new THREE.Mesh(
        this.host.getCachedMachineGeo('split_divider_v2', () => {
          const wall = createChamferedBoxGeometry(0.32, 0.86, 1.32, 0.06);
          wall.translate(0, 0.55, 0);
          const bar = new THREE.CylinderGeometry(0.035, 0.035, CAPYTORIO_TILE_SIZE * 1.6, 8);
          bar.rotateZ(Math.PI * 0.5);
          bar.translate(0, 0.96, 0.03);
          return mergeSimpleIndexedGeometries([wall, bar]);
        }),
        this.host.matSteelLight
      );
      centerDivider.castShadow = true;
      g.add(centerDivider);

      const hazardLintels = new THREE.Mesh(
        this.host.getCachedMachineGeo('split_hazard', () => {
          const front = new THREE.BoxGeometry(CAPYTORIO_TILE_SIZE * 2 - 0.34, 0.15, 0.12);
          front.translate(0, 0.88, -0.58);
          const back = new THREE.BoxGeometry(CAPYTORIO_TILE_SIZE * 2 - 0.34, 0.15, 0.12);
          back.translate(0, 0.88, 0.58);
          return mergeSimpleIndexedGeometries([front, back]);
        }),
        this.host.matHazardYellow
      );
      g.add(hazardLintels);

      // Twin animated brass sorting gears/capstans mounted cleanly on the aft half of each lane (clear of bar & arrows)
      const rotorGeo = this.host.getCachedMachineGeo('split_rotor_v3', () =>
        createSpurGearGeometry(6, 0.24, 0.16, 0.06, 0.11)
      );
      const rotorL = new THREE.Mesh(rotorGeo, this.host.matBrass);
      rotorL.position.set(-halfSpan, 1.02, 0.33);
      g.add(rotorL);

      const rotorR = new THREE.Mesh(rotorGeo, this.host.matBrass);
      rotorR.position.set(halfSpan, 1.02, 0.33);
      g.add(rotorR);

      // Twin crisp bright-yellow directional flow arrows atop the forward half of the splitter bridge pointing -Z (output side)
      const splitArrowBacking = new THREE.Mesh(
        this.host.getCachedMachineGeo('split_dir_arrow_backing_v3', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-halfSpan, halfSpan]) {
            const plate = new THREE.BoxGeometry(0.72, 0.04, 0.50);
            plate.translate(sx, 0.98, -0.27);
            parts.push(plate);
          }
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.host.matSteelDark
      );
      g.add(splitArrowBacking);

      const splitDirArrows = new THREE.Mesh(
        this.host.getCachedMachineGeo('split_dir_arrows_v3', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-halfSpan, halfSpan]) {
            const head = new THREE.ConeGeometry(0.27, 0.32, 3);
            head.scale(1.0, 1.0, 0.24);
            head.rotateX(-Math.PI * 0.5);
            head.translate(sx, 1.03, -0.35);
            const shaft = new THREE.BoxGeometry(0.15, 0.06, 0.20);
            shaft.translate(sx, 1.03, -0.12);
            parts.push(head, shaft);
          }
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.host.matTunnelArrowYellow
      );
      g.add(splitDirArrows);

      g.userData.splitRotorL = rotorL;
      g.userData.splitRotorR = rotorR;
    } else if (type === 'tunnel') {
      // Factorio-authentic Underground Belt with distinct Entrance ('input') & Exit ('output') silhouettes:
      // - Compact sloped armored hood covering ONLY the underground ~40% of the tile (z ∈ [-1.22, -0.22] / [+0.22, +1.22])
      // - Exposed open belt half + wide-open subterranean shaft (~60% of tile) with flush low framing for side-loading
      // - Deep 0.96m depth-punched subterranean pit with ribbed concrete walls & sloped animated ramp so items visibly descend & emerge
      const beltWidth = CAPYTORIO_TILE_SIZE * 0.88; // 2.20m
      const deckWidth = beltWidth - 0.18; // 2.02m
      const halfTile = CAPYTORIO_TILE_SIZE * 0.5; // 1.25m
      const hoodRoofSlopeRad = Math.atan2(0.84 - 0.28, 1.0); // ~0.510 rad
      const tunnelDeckMeshes: THREE.Mesh[] = [];

      const buildTunnelRoleGroup = (isOutput: boolean): THREE.Group => {
        const sub = new THREE.Group();
        const roleTag = isOutput ? 'out' : 'in';
        const zMouth = isOutput ? 0.22 : -0.22;
        const zBack = isOutput ? 1.22 : -1.22;
        const zHoodMid = (zMouth + zBack) * 0.5;
        const roofPitch = isOutput ? hoodRoofSlopeRad : -hoodRoofSlopeRad;
        const pitMinZ = isOutput ? -0.65 : -1.18;
        const pitMaxZ = isOutput ? 1.18 : 0.65;
        const pitCenterZ = (pitMinZ + pitMaxZ) * 0.5;
        const pitLenZ = pitMaxZ - pitMinZ;
        const rampBottomY = 0.138 - UNDERGROUND_RAMP_DROP_M; // -0.822m

        // 1. Depth-punch portal quad (renderOrder -4, resets terrain depth inside pit opening without stencil)
        const pitPunch = new THREE.Mesh(
          this.host.getCachedMachineGeo(`tun_pit_punch_${roleTag}`, () => {
            const q = new THREE.PlaneGeometry(2.04, pitLenZ);
            q.rotateX(-Math.PI * 0.5);
            q.translate(0, 0.04, pitCenterZ);
            return q;
          }),
          this.host.matTunnelPitPunch
        );
        pitPunch.renderOrder = -4;
        pitPunch.castShadow = false;
        pitPunch.receiveShadow = false;
        pitPunch.userData.isGhostHidden = true;
        sub.add(pitPunch);

        // 2. Recessed subterranean pit walls + depth-cue horizontal shoring ribs (renderOrder -3)
        const pitWalls = new THREE.Mesh(
          this.host.getCachedMachineGeo(`tun_pit_walls_${roleTag}`, () => {
            const parts: THREE.BufferGeometry[] = [];
            for (const wx of [-1.05, 1.05]) {
              const w = new THREE.BoxGeometry(0.08, 1.16, pitLenZ);
              w.translate(wx, -0.48, pitCenterZ);
              parts.push(w);
              // Horizontal concrete/steel depth shoring ribs inside the shaft so downward depth reads clearly
              for (const ribY of [-0.24, -0.58]) {
                const rib = new THREE.BoxGeometry(0.12, 0.055, pitLenZ - 0.06);
                rib.translate(wx > 0 ? 1.0 : -1.0, ribY, pitCenterZ);
                parts.push(rib);
              }
            }
            const hingeZ = isOutput ? -0.65 : 0.65;
            const hingeWall = new THREE.BoxGeometry(2.14, 1.16, 0.08);
            hingeWall.translate(0, -0.48, hingeZ);
            parts.push(hingeWall);
            return mergeSimpleIndexedGeometries(parts);
          }),
          this.host.matTunnelPitWall
        );
        pitWalls.renderOrder = -3;
        pitWalls.receiveShadow = true;
        pitWalls.userData.isGhostHidden = true;
        sub.add(pitWalls);

        // 3. Deep pitch-black subterranean floor & far tunnel throat cavern (renderOrder -3)
        const pitVoid = new THREE.Mesh(
          this.host.getCachedMachineGeo(`tun_pit_void_${roleTag}`, () => {
            const floor = new THREE.BoxGeometry(2.14, 0.08, pitLenZ + 0.04);
            floor.translate(0, -1.04, pitCenterZ);
            const throatZ = isOutput ? 1.15 : -1.15;
            const backThroat = new THREE.BoxGeometry(2.04, 1.38, 0.08);
            backThroat.translate(0, -0.34, throatZ);
            return mergeSimpleIndexedGeometries([floor, backThroat]);
          }),
          this.host.matDarkVoid
        );
        pitVoid.renderOrder = -3;
        pitVoid.userData.isGhostHidden = true;
        sub.add(pitVoid);

        // 4. Steep sloped underground ramp + animated scrolling belt deck descending/ascending into pit (renderOrder -3)
        const flatLen = halfTile + 0.01 - 0.65; // 0.61m
        const rampLen = Math.hypot(1.6, UNDERGROUND_RAMP_DROP_M);
        const rampDeck = new THREE.Mesh(
          this.host.getCachedMachineGeo(`tun_ramp_deck_${roleTag}`, () =>
            isOutput
              ? createConveyorDeckStripGeometry(deckWidth, 0.95, rampBottomY, -0.65, 0.138, 0)
              : createConveyorDeckStripGeometry(
                  deckWidth,
                  0.65,
                  0.138,
                  -0.95,
                  rampBottomY,
                  flatLen / CAPYTORIO_TILE_SIZE
                )
          ),
          this.host.beltDeckMats[0] ?? this.host.matSteelDark
        );
        rampDeck.renderOrder = -3;
        rampDeck.receiveShadow = true;
        sub.add(rampDeck);
        tunnelDeckMeshes.push(rampDeck);

        const rampChassis = new THREE.Mesh(
          this.host.getCachedMachineGeo(`tun_ramp_chassis_${roleTag}`, () => {
            const slab = new THREE.BoxGeometry(beltWidth - 0.16, 0.1, rampLen);
            slab.rotateX(isOutput ? UNDERGROUND_RAMP_SLOPE_RAD : -UNDERGROUND_RAMP_SLOPE_RAD);
            slab.translate(0, (0.138 + rampBottomY) * 0.5 - 0.065, isOutput ? 0.15 : -0.15);
            return slab;
          }),
          this.host.matSteelDark
        );
        rampChassis.renderOrder = -3;
        rampChassis.receiveShadow = true;
        sub.add(rampChassis);

        // 5. Open surface belt half + flush low pit-rim trim (zero tall walls on open 60% so side-loading & pit view stay unobstructed)
        const flatBeltChassis = new THREE.Mesh(
          this.host.getCachedMachineGeo(`tun_open_chassis_${roleTag}`, () => {
            const parts: THREE.BufferGeometry[] = [];
            const flatCenterZ = isOutput ? -0.955 : 0.955;
            const deckBase = new THREE.BoxGeometry(beltWidth, 0.125, flatLen);
            deckBase.translate(0, 0.0625, flatCenterZ);
            parts.push(deckBase);
            // Very low flush pit-rim steel trim along the open pit sides (0.04m high so it never blocks looking down into the shaft!)
            const curbCenterZ = isOutput ? -0.215 : 0.215;
            for (const cx of [-1.06, 1.06]) {
              const curb = new THREE.BoxGeometry(0.1, 0.045, 0.87);
              curb.translate(cx, 0.0225, curbCenterZ);
              parts.push(curb);
            }
            return mergeSimpleIndexedGeometries(parts);
          }),
          this.host.matSteelDark
        );
        flatBeltChassis.receiveShadow = true;
        sub.add(flatBeltChassis);

        const flatBeltDeck = new THREE.Mesh(
          this.host.getCachedMachineGeo(`tun_flat_deck_${roleTag}`, () =>
            isOutput
              ? createConveyorDeckStripGeometry(
                  deckWidth,
                  -0.65,
                  0.138,
                  -(halfTile + 0.01),
                  0.138,
                  rampLen / CAPYTORIO_TILE_SIZE
                )
              : createConveyorDeckStripGeometry(deckWidth, halfTile + 0.01, 0.138, 0.65, 0.138, 0)
          ),
          this.host.beltDeckMats[0] ?? this.host.matSteelDark
        );
        flatBeltDeck.receiveShadow = true;
        sub.add(flatBeltDeck);
        tunnelDeckMeshes.push(flatBeltDeck);

        // 6. Compact Factorio-shaped sloped armored hood covering ONLY the underground 40% of the tile
        const hoodShell = new THREE.Mesh(
          this.host.getCachedMachineGeo(`tun_hood_shell_${roleTag}`, () => {
            const parts: THREE.BufferGeometry[] = [];
            // Trapezoidal side cheek armor plates ONLY along hood half (open belt half has zero tall walls!)
            parts.push(createSlopedCheekWallGeometry(-1.04, 0.16, zMouth, 0.84, zBack, 0.28));
            parts.push(createSlopedCheekWallGeometry(1.04, 0.16, zMouth, 0.84, zBack, 0.28));
            // Sloped armored canopy roof (hollow underneath so you look right under the lip into the deep pit)
            const roofLen = Math.hypot(1.0, 0.56) + 0.06;
            const roof = new THREE.BoxGeometry(2.26, 0.1, roofLen);
            roof.rotateX(roofPitch);
            roof.translate(0, 0.57, zHoodMid);
            parts.push(roof);
            // Closed rear underground anchor bulkhead
            const backWall = new THREE.BoxGeometry(2.22, 0.32, 0.14);
            backWall.translate(0, 0.16, isOutput ? 1.18 : -1.18);
            parts.push(backWall);
            return mergeSimpleIndexedGeometries(parts);
          }),
          accentMat
        );
        hoodShell.castShadow = true;
        hoodShell.receiveShadow = true;
        sub.add(hoodShell);
        accentMeshes.push(hoodShell);

        // Structural dark steel hood ribs + recessed dark directional badge plate
        const hoodTrim = new THREE.Mesh(
          this.host.getCachedMachineGeo(`tun_hood_trim_${roleTag}`, () => {
            const parts: THREE.BufferGeometry[] = [];
            for (const frac of [0.24, 0.76]) {
              const rz = zMouth + (zBack - zMouth) * frac;
              const ry = 0.84 + (0.28 - 0.84) * frac + 0.035;
              const rib = new THREE.BoxGeometry(2.3, 0.055, 0.1);
              rib.rotateX(roofPitch);
              rib.translate(0, ry, rz);
              parts.push(rib);
            }
            const badge = createChamferedBoxGeometry(0.84, 0.055, 0.72, 0.06);
            badge.rotateX(roofPitch);
            badge.translate(0, 0.635, zHoodMid);
            parts.push(badge);
            return mergeSimpleIndexedGeometries(parts);
          }),
          this.host.matSteelDark
        );
        hoodTrim.castShadow = true;
        sub.add(hoodTrim);

        // Hazard stripe mouth bumper lintel right across the open tunnel mouth lip
        const mouthLintel = new THREE.Mesh(
          this.host.getCachedMachineGeo(`tun_hood_lintel_${roleTag}`, () => {
            const lintel = createChamferedBoxGeometry(2.18, 0.12, 0.12, 0.03);
            lintel.translate(0, 0.84, isOutput ? 0.24 : -0.24);
            return lintel;
          }),
          this.host.matHazardYellow
        );
        sub.add(mouthLintel);

        // Crisp solid bright-yellow directional arrow on top of the sloped hood ALWAYS pointing -Z (flow direction!)
        const dirArrow = new THREE.Mesh(
          this.host.getCachedMachineGeo(`tun_hood_dir_arrow_${roleTag}`, () => {
            const head = new THREE.ConeGeometry(0.40, 0.56, 3);
            head.scale(1.0, 1.0, 0.24);
            head.rotateX(-Math.PI * 0.5);
            head.translate(0, 0, -0.14);
            const shaft = new THREE.BoxGeometry(0.24, 0.065, 0.34);
            shaft.translate(0, 0, 0.20);
            const merged = mergeSimpleIndexedGeometries([head, shaft]);
            merged.rotateX(roofPitch);
            merged.translate(0, 0.72, zHoodMid);
            return merged;
          }),
          this.host.matTunnelArrowYellow
        );
        sub.add(dirArrow);

        return sub;
      };

      const inputRoot = buildTunnelRoleGroup(false);
      const outputRoot = buildTunnelRoleGroup(true);
      outputRoot.visible = false;
      g.add(inputRoot);
      g.add(outputRoot);
      g.userData.tunnelInputRoot = inputRoot;
      g.userData.tunnelOutputRoot = outputRoot;
      g.userData.beltDeckMeshes = tunnelDeckMeshes;
    } else if (type === 'chest') {
      // Chamfered reinforced supply chest: distinct Wooden plank crate, riveted Iron crate, and tall armored Steel vault strongbox
      const isWoodenChest = variantItemId === 'wooden_chest';
      const isSteelChest = variantItemId === 'steel_chest';
      const chestKey = isWoodenChest ? 'chest_wood' : isSteelChest ? 'chest_steel' : 'chest_iron';
      const body = new THREE.Mesh(
        this.host.getCachedMachineGeo(`${chestKey}_body`, () => {
          const parts: THREE.BufferGeometry[] = [];
          const crateH = isSteelChest ? 1.04 : 0.84;
          const crateY = isSteelChest ? 0.74 : 0.64;
          const crate = createChamferedBoxGeometry(1.56, crateH, 1.56, 0.12);
          crate.translate(0, crateY, 0);
          parts.push(crate);
          if (isWoodenChest) {
            // Horizontal plank slat trims along crate sides
            for (const py of [0.42, 0.84]) {
              const slatZ = new THREE.BoxGeometry(1.62, 0.14, 1.62);
              slatZ.translate(0, py, 0);
              parts.push(slatZ);
            }
          } else if (isSteelChest) {
            // Heavy armored waist collar + twin recessed panel ribs for heavy strongbox look
            const waist = createChamferedBoxGeometry(1.66, 0.18, 1.66, 0.04);
            waist.translate(0, 0.74, 0);
            parts.push(waist);
            for (const off of [-0.4, 0, 0.4]) {
              const ribZ = new THREE.BoxGeometry(0.11, 0.92, 1.62);
              ribZ.translate(off, 0.74, 0);
              const ribX = new THREE.BoxGeometry(1.62, 0.92, 0.11);
              ribX.translate(0, 0.74, off);
              parts.push(ribZ, ribX);
            }
          } else {
            // Stamped reinforcement side ribs for iron_chest
            for (const off of [-0.36, 0.36]) {
              const ribZ = new THREE.BoxGeometry(0.12, 0.72, 1.62);
              ribZ.translate(off, 0.64, 0);
              parts.push(ribZ);
              const ribX = new THREE.BoxGeometry(1.62, 0.72, 0.12);
              ribX.translate(0, 0.64, off);
              parts.push(ribX);
            }
          }
          return mergeSimpleIndexedGeometries(parts);
        }),
        isWoodenChest ? this.host.variantMats.timber : isSteelChest ? this.host.matSteelLight : accentMat
      );
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);
      if (!isWoodenChest && !isSteelChest) {
        accentMeshes.push(body);
      }

      const brackets = new THREE.Mesh(
        this.host.getCachedMachineGeo(`${chestKey}_brackets`, () => {
          const parts: THREE.BufferGeometry[] = [];
          const cornerH = isSteelChest ? 1.1 : 0.88;
          const cornerY = isSteelChest ? 0.76 : 0.65;
          const cornerW = isSteelChest ? 0.24 : 0.18;
          for (const cx of [-0.74, 0.74]) {
            for (const cz of [-0.74, 0.74]) {
              const corner = new THREE.BoxGeometry(cornerW, cornerH, cornerW);
              corner.translate(cx, cornerY, cz);
              parts.push(corner);
            }
          }
          const strapY = isSteelChest ? 1.49 : 1.29;
          // Heavy dark-steel lid cross-straps + central lock plate visible from overhead
          const strapX = new THREE.BoxGeometry(1.68, 0.08, 0.22);
          strapX.translate(0, strapY, 0);
          parts.push(strapX);
          const strapZ = new THREE.BoxGeometry(0.22, 0.08, 1.68);
          strapZ.translate(0, strapY, 0);
          parts.push(strapZ);
          const centerPlate = createChamferedBoxGeometry(0.5, 0.11, 0.5, 0.06);
          centerPlate.translate(0, strapY + 0.02, 0);
          parts.push(centerPlate);
          if (isSteelChest) {
            // Twin forged top lifting handles flanking the central vault dial
            for (const hx of [-0.52, 0.52]) {
              const bar = new THREE.CylinderGeometry(0.045, 0.045, 0.44, 7);
              bar.rotateX(Math.PI * 0.5);
              bar.translate(hx, strapY + 0.12, 0);
              const postA = new THREE.BoxGeometry(0.08, 0.14, 0.08);
              postA.translate(hx, strapY + 0.06, -0.18);
              const postB = new THREE.BoxGeometry(0.08, 0.14, 0.08);
              postB.translate(hx, strapY + 0.06, 0.18);
              parts.push(bar, postA, postB);
            }
          }
          return mergeSimpleIndexedGeometries(parts);
        }),
        this.host.matSteelDark
      );
      g.add(brackets);

      const lid = new THREE.Mesh(
        this.host.getCachedMachineGeo(`${chestKey}_lid`, () => {
          const parts: THREE.BufferGeometry[] = [];
          const lidY = isSteelChest ? 1.36 : 1.16;
          const cap = createChamferedBoxGeometry(1.68, 0.24, 1.68, 0.14);
          cap.translate(0, lidY, 0);
          parts.push(cap);
          // Front locking clasp latch (heavy vault dial on steel_chest)
          const clasp = new THREE.BoxGeometry(isSteelChest ? 0.36 : 0.28, isSteelChest ? 0.36 : 0.28, 0.16);
          clasp.translate(0, lidY - 0.12, -0.84);
          parts.push(clasp);
          // Twin rear hinge knuckles
          for (const hx of [-0.46, 0.46]) {
            const hinge = new THREE.CylinderGeometry(0.07, 0.07, 0.22, 8);
            hinge.rotateZ(Math.PI * 0.5);
            hinge.translate(hx, lidY - 0.04, 0.84);
            parts.push(hinge);
          }
          return mergeSimpleIndexedGeometries(parts);
        }),
        isWoodenChest ? this.host.variantMats.timber : isSteelChest ? this.host.matSteelLight : this.host.matBrass
      );
      lid.castShadow = true;
      g.add(lid);
    }

    // Guarantee every sub-mesh is immune to partial camera occlusion fading
    g.traverse((node) => {
      node.userData.__occluderRoot = g;
      node.userData.ignoreCameraFade = true;
    });

    return g;
  }

  public createGhostMachineGroup(
    type: CapytorioMachineType,
    variantItemId?: string
  ): THREE.Group {
    const primaryMeshes: THREE.Mesh[] = [];
    const accentMeshes: THREE.Mesh[] = [];
    const deckMeshes: THREE.Mesh[] = [];

    if (type === 'belt') {
      const g = new THREE.Group();
      g.userData.machineType = 'belt';
      g.userData.meshKey = 'belt';

      const straight = new THREE.Group();
      const sChassis = new THREE.Mesh(this.host.beltChassisGeo, this.host.ghostValidPrimaryMat);
      const sRailL = new THREE.Mesh(this.host.beltSideRailGeo, this.host.ghostValidAccentMat);
      sRailL.position.x = -this.host.beltHalfSpanX;
      const sRailR = new THREE.Mesh(this.host.beltSideRailGeo, this.host.ghostValidAccentMat);
      sRailR.position.x = this.host.beltHalfSpanX;
      const sDeck = new THREE.Mesh(this.host.beltDeckGeo, this.host.ghostBeltDeckValidMat);
      straight.add(sChassis, sRailL, sRailR, sDeck);
      primaryMeshes.push(sChassis);
      accentMeshes.push(sRailL, sRailR);
      deckMeshes.push(sDeck);

      const curveLeft = new THREE.Group();
      const clChassis = new THREE.Mesh(this.host.curvedChassisLeftGeo, this.host.ghostValidPrimaryMat);
      const clRail = new THREE.Mesh(this.host.curvedRailLeftGeo, this.host.ghostValidAccentMat);
      const clDeck = new THREE.Mesh(this.host.curvedDeckLeftGeo, this.host.ghostBeltDeckValidMat);
      curveLeft.add(clChassis, clRail, clDeck);
      curveLeft.visible = false;
      primaryMeshes.push(clChassis);
      accentMeshes.push(clRail);
      deckMeshes.push(clDeck);

      const curveRight = new THREE.Group();
      const crChassis = new THREE.Mesh(this.host.curvedChassisRightGeo, this.host.ghostValidPrimaryMat);
      const crRail = new THREE.Mesh(this.host.curvedRailRightGeo, this.host.ghostValidAccentMat);
      const crDeck = new THREE.Mesh(this.host.curvedDeckRightGeo, this.host.ghostBeltDeckValidMat);
      curveRight.add(crChassis, crRail, crDeck);
      curveRight.visible = false;
      primaryMeshes.push(crChassis);
      accentMeshes.push(crRail);
      deckMeshes.push(crDeck);

      g.add(straight, curveLeft, curveRight);
      g.traverse((node) => {
        node.userData.ignoreCameraFade = true;
        if ((node as THREE.Mesh).isMesh) {
          const mesh = node as THREE.Mesh;
          mesh.castShadow = false;
          mesh.receiveShadow = false;
          mesh.renderOrder = 6;
        }
      });

      g.userData.ghostPrimaryMeshes = primaryMeshes;
      g.userData.ghostAccentMeshes = accentMeshes;
      g.userData.ghostDeckMeshes = deckMeshes;
      g.userData.beltVariants = { straight, curveLeft, curveRight };
      g.userData.ghostValid = true;
      g.visible = false;
      this.host.ghostRoot.add(g);
      return g;
    }

    if (variantItemId === 'pipe') {
      const g = new THREE.Group();
      g.userData.machineType = type;
      g.userData.meshKey = 'pipe';

      const hubGeo = this.host.getCachedMachineGeo('ghost_pipe_hub', () => {
        const geo = new THREE.CylinderGeometry(0.44, 0.48, 0.72, 10);
        geo.translate(0, 0.36, 0);
        return geo;
      });
      const armGeo = this.host.getCachedMachineGeo('ghost_pipe_arm', () => {
        const halfTile = CAPYTORIO_TILE_SIZE * 0.5;
        const armLen = halfTile + 0.04; // 1.29 m -> spans [-1.27, +0.02] matching CapytorioFluidPipeRenderer
        const geo = new THREE.CylinderGeometry(0.32, 0.32, armLen, 10);
        geo.rotateX(Math.PI * 0.5);
        geo.translate(0, 0.54, -halfTile * 0.5);
        return geo;
      });
      const windowGeo = this.host.getCachedMachineGeo('ghost_pipe_window', () => {
        const geo = new THREE.CylinderGeometry(0.28, 0.3, 0.16, 10);
        geo.translate(0, 0.74, 0);
        return geo;
      });

      const hubMesh = new THREE.Mesh(hubGeo, this.host.ghostValidPrimaryMat);
      const windowMesh = new THREE.Mesh(windowGeo, this.host.ghostValidAccentMat);
      g.add(hubMesh, windowMesh);
      primaryMeshes.push(hubMesh);
      accentMeshes.push(windowMesh);

      const pipeGhostArms: THREE.Mesh[] = [];
      for (let d = 0; d < 4; d++) {
        const armMesh = new THREE.Mesh(armGeo, this.host.ghostValidPrimaryMat);
        armMesh.rotation.y = dirToRotY(d as CapytorioDirection);
        armMesh.visible = false;
        g.add(armMesh);
        primaryMeshes.push(armMesh);
        pipeGhostArms.push(armMesh);
      }

      g.traverse((node) => {
        node.userData.ignoreCameraFade = true;
        if ((node as THREE.Mesh).isMesh) {
          const mesh = node as THREE.Mesh;
          mesh.castShadow = false;
          mesh.receiveShadow = false;
          mesh.renderOrder = 6;
        }
      });

      g.userData.ghostPrimaryMeshes = primaryMeshes;
      g.userData.ghostAccentMeshes = accentMeshes;
      g.userData.ghostDeckMeshes = deckMeshes;
      g.userData.pipeGhostArms = pipeGhostArms;
      g.userData.ghostValid = true;
      g.visible = false;
      this.host.ghostRoot.add(g);
      return g;
    }

    const g = this.createCompositeMachineMesh(type, variantItemId);
    const rawAccentMeshes = (g.userData.accentMeshes as THREE.Mesh[] | undefined) ?? [];
    const accentSet = new Set<THREE.Mesh>(rawAccentMeshes);

    // Pose inserter arm leaning forward toward -Z drop direction so ghost orientation is unmistakable
    if (type === 'inserter' && !g.userData.isSentryTurret) {
      const turret = g.userData.turret as THREE.Group | undefined;
      const shoulder = g.userData.shoulderPivot as THREE.Group | undefined;
      const elbow = g.userData.elbowPivot as THREE.Group | undefined;
      const wrist = g.userData.wristPivot as THREE.Group | undefined;
      if (turret) turret.rotation.y = 0;
      if (shoulder) shoulder.rotation.x = -0.45;
      if (elbow) elbow.rotation.x = 0.78;
      if (wrist) wrist.rotation.x = -0.33;
      const heldItemMesh = g.userData.heldItemMesh as THREE.Mesh | undefined;
      if (heldItemMesh) {
        heldItemMesh.visible = false;
        heldItemMesh.userData.isGhostHiddenHeld = true;
      }
    }

    // Hide pooled hovering robo-drones inside transparent blueprint ghosts
    const roboDrones = g.userData.roboDrones as THREE.Object3D[] | undefined;
    if (roboDrones) {
      for (let i = 0; i < roboDrones.length; i++) {
        roboDrones[i].visible = false;
      }
    }

    g.traverse((node) => {
      node.userData.ignoreCameraFade = true;
      if ((node as THREE.Mesh).isMesh) {
        const mesh = node as THREE.Mesh;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.renderOrder = 6;
        if (mesh.userData.isGhostHiddenHeld) return;
        if (mesh.userData.isGhostHidden) {
          mesh.visible = false;
          return;
        }
        const origMat = mesh.material;
        const isAccent =
          accentSet.has(mesh) ||
          origMat === this.host.matHazardYellow ||
          origMat === this.host.matBrass ||
          origMat === this.host.matFurnaceHearthIdle ||
          origMat === this.host.matGeneratorFireboxIdle ||
          origMat === this.host.matLabCoreIdle ||
          origMat === this.host.matStatusLampIdle ||
          origMat === this.host.matStatusLampOn ||
          origMat === this.host.matCyanGlow ||
          origMat === this.host.matEmeraldGlow ||
          origMat === this.host.matRubyGlow ||
          origMat === this.host.matCeramicWhite;
        if (isAccent) {
          mesh.material = this.host.ghostValidAccentMat;
          accentMeshes.push(mesh);
        } else {
          mesh.material = this.host.ghostValidPrimaryMat;
          primaryMeshes.push(mesh);
        }
      }
    });

    // Dispose any per-instance heat/lamp materials replaced by shared ghost materials
    this.host.disposeMachineGroupPerInstanceMaterials(g);

    g.userData.ghostPrimaryMeshes = primaryMeshes;
    g.userData.ghostAccentMeshes = accentMeshes;
    g.userData.ghostDeckMeshes = deckMeshes;
    g.userData.ghostValid = true;
    g.visible = false;
    this.host.ghostRoot.add(g);
    return g;
  }

}
