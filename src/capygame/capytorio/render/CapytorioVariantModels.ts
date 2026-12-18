import * as THREE from 'three';
import { CAPYTORIO_TILE_SIZE } from '../core/CapytorioData';

export interface CapytorioVariantMaterials {
  steelDark: THREE.MeshStandardMaterial;
  steelLight: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  hazardYellow: THREE.MeshStandardMaterial;
  brick: THREE.MeshStandardMaterial;
  copper: THREE.MeshStandardMaterial;
  labGlass: THREE.MeshStandardMaterial;
  darkVoid: THREE.MeshStandardMaterial;
  statusLampIdle: THREE.MeshStandardMaterial;
  statusLampOn: THREE.MeshStandardMaterial;
  furnaceHearthIdle: THREE.MeshStandardMaterial;
  timber: THREE.MeshStandardMaterial;
  ceramicWhite: THREE.MeshStandardMaterial;
  solarBlue: THREE.MeshStandardMaterial;
  cyanGlow: THREE.MeshStandardMaterial;
  emeraldGlow: THREE.MeshStandardMaterial;
  rubyGlow: THREE.MeshStandardMaterial;
  purpleGlow?: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
}

export interface CapytorioVariantBuildContext {
  getCachedGeo: (key: string, builder: () => THREE.BufferGeometry) => THREE.BufferGeometry;
  chamferedBox: (w: number, h: number, d: number, bevel?: number) => THREE.BufferGeometry;
  mergeGeos: (geos: THREE.BufferGeometry[]) => THREE.BufferGeometry;
  mats: CapytorioVariantMaterials;
  accentMat: THREE.MeshStandardMaterial;
  accentMeshes: THREE.Mesh[];
}

/**
 * Set of all placeable variant IDs that construct their own dedicated procedural 3D silhouette
 * (instead of inheriting the generic base archetype mesh).
 */
export const DEDICATED_CAPYTORIO_VARIANT_MODELS = new Set<string>([
  // Power distribution
  'small_electric_pole',
  'medium_electric_pole',
  'big_electric_pole',
  'substation',
  // Defenses
  'stone_wall',
  'gate',
  'land_mine',
  'gun_turret',
  'laser_turret',
  'flamethrower_turret',
  // Power generation
  'solar_panel',
  'accumulator',
  'nuclear_reactor',
  'boiler',
  'steam_engine',
  'steam_turbine',
  // Special buildings
  'burner_mining_drill',
  'pumpjack',
  'offshore_pump',
  'beacon',
  'radar',
  'rocket_silo',
  // Furnace tiers
  'stone_furnace',
  'steel_furnace',
  'electric_furnace',
  // Fluids & Chemical
  'pipe',
  'pipe_to_ground',
  'pump',
  'storage_tank',
  'oil_refinery',
  'chemical_plant',
  'centrifuge',
  // Rail & Trains
  'rail',
  'rail_ramp',
  'rail_support',
  'train_stop',
  'rail_signal',
  'rail_chain_signal',
  'locomotive',
  'cargo_wagon',
  'fluid_wagon',
  // Drivable Vehicles
  'car',
  'tank',
  'capytron',
  // Robotics
  'beeport',
  // Heat & Quality (Milestone 1)
  'heat_pipe',
  'heat_exchanger',
  'heating_tower',
  'recycler',
  // Circuits & Logistic Chests (Milestone 1)
  'arithmetic_combinator',
  'decider_combinator',
  'constant_combinator',
  'selector_combinator',
  'power_switch',
  'small_lamp',
  'programmable_speaker',
  'display_panel',
  'active_provider_chest',
  'passive_provider_chest',
  'storage_chest',
  'buffer_chest',
  'requester_chest',
  // Space Platforms & Orbital Logistics (Milestone 3)
  'cargo_landing_pad',
  'cargo_bay',
  'landing_pad_unloading_bay',
  'space_platform_hub',
  'asteroid_collector',
  'crusher',
  'thruster',
]);

/**
 * Returns true if the given variant builds its own full foundation/frame and should skip
 * the default generic cast-iron plinth.
 */
export function variantSkipsDefaultPlinth(variantItemId?: string): boolean {
  if (!variantItemId) return false;
  return (
    variantItemId === 'small_electric_pole' ||
    variantItemId === 'medium_electric_pole' ||
    variantItemId === 'big_electric_pole' ||
    variantItemId === 'stone_wall' ||
    variantItemId === 'gate' ||
    variantItemId === 'land_mine' ||
    variantItemId === 'flamethrower_turret' ||
    variantItemId === 'pipe' ||
    variantItemId === 'pipe_to_ground' ||
    variantItemId === 'pump' ||
    variantItemId === 'pumpjack' ||
    variantItemId === 'boiler' ||
    variantItemId === 'steam_engine' ||
    variantItemId === 'centrifuge' ||
    variantItemId === 'heat_pipe' ||
    variantItemId === 'heat_exchanger' ||
    variantItemId === 'heating_tower' ||
    variantItemId === 'nuclear_reactor' ||
    variantItemId === 'recycler' ||
    variantItemId === 'arithmetic_combinator' ||
    variantItemId === 'decider_combinator' ||
    variantItemId === 'constant_combinator' ||
    variantItemId === 'selector_combinator' ||
    variantItemId === 'power_switch' ||
    variantItemId === 'small_lamp' ||
    variantItemId === 'programmable_speaker' ||
    variantItemId === 'display_panel' ||
    variantItemId === 'rail' ||
    variantItemId === 'rail_ramp' ||
    variantItemId === 'rail_support' ||
    variantItemId === 'train_stop' ||
    variantItemId === 'rail_signal' ||
    variantItemId === 'rail_chain_signal' ||
    variantItemId === 'locomotive' ||
    variantItemId === 'cargo_wagon' ||
    variantItemId === 'fluid_wagon' ||
    variantItemId === 'car' ||
    variantItemId === 'tank' ||
    variantItemId === 'capytron' ||
    variantItemId === 'burner_mining_drill' ||
    variantItemId === 'offshore_pump' ||
    variantItemId === 'rocket_silo' ||
    variantItemId === 'cargo_landing_pad' ||
    variantItemId === 'cargo_bay' ||
    variantItemId === 'landing_pad_unloading_bay' ||
    variantItemId === 'space_platform_hub' ||
    variantItemId === 'asteroid_collector' ||
    variantItemId === 'crusher' ||
    variantItemId === 'thruster'
  );
}

function addCastReceive(mesh: THREE.Mesh, cast = true, receive = true): THREE.Mesh {
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

/**
 * Populates `g` with a clean-room procedural 3D Capytorio model for `variantItemId`.
 * All BufferGeometries are cached via `ctx.getCachedGeo(...)` for zero VRAM leaks.
 * Returns `true` if a dedicated model was built, or `false` to fall back to the base archetype.
 */
export function buildDedicatedVariantModel(
  variantItemId: string,
  g: THREE.Group,
  ctx: CapytorioVariantBuildContext
): boolean {
  const { getCachedGeo, chamferedBox, mergeGeos, mats, accentMat, accentMeshes } = ctx;

  // =========================================================================
  // 1. POWER DISTRIBUTION (small/medium/big electric poles & substation)
  // =========================================================================
  if (variantItemId === 'small_electric_pole') {
    const base = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_sm_pole_base', () => {
          const collar = new THREE.CylinderGeometry(0.24, 0.34, 0.24, 8);
          collar.translate(0, 0.12, 0);
          const bracket = new THREE.BoxGeometry(0.92, 0.1, 0.14);
          bracket.translate(0, 2.08, 0);
          const braceL = new THREE.BoxGeometry(0.06, 0.42, 0.06);
          braceL.rotateZ(-0.68);
          braceL.translate(-0.22, 1.92, 0);
          const braceR = new THREE.BoxGeometry(0.06, 0.42, 0.06);
          braceR.rotateZ(0.68);
          braceR.translate(0.22, 1.92, 0);
          return mergeGeos([collar, bracket, braceL, braceR]);
        }),
        mats.steelDark
      )
    );
    g.add(base);

    const timber = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_sm_pole_timber', () => {
          const post = new THREE.CylinderGeometry(0.14, 0.19, 2.38, 8);
          post.translate(0, 1.19, 0);
          const arm = new THREE.BoxGeometry(1.18, 0.13, 0.16);
          arm.translate(0, 2.16, 0);
          return mergeGeos([post, arm]);
        }),
        mats.timber
      )
    );
    g.add(timber);

    const insulators = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_sm_pole_insulators', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const ix of [-0.46, 0, 0.46]) {
            const bell = new THREE.CylinderGeometry(0.075, 0.095, 0.18, 8);
            bell.translate(ix, 2.32, 0);
            parts.push(bell);
            const cap = new THREE.SphereGeometry(0.068, 7, 5);
            cap.translate(ix, 2.42, 0);
            parts.push(cap);
          }
          return mergeGeos(parts);
        }),
        mats.ceramicWhite
      )
    );
    g.add(insulators);

    const copperBind = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_sm_pole_copper', () => {
          const coil = new THREE.TorusGeometry(0.15, 0.03, 6, 12);
          coil.rotateX(Math.PI * 0.5);
          coil.translate(0, 1.96, 0);
          return coil;
        }),
        mats.copper
      ),
      false,
      false
    );
    g.add(copperBind);
    return true;
  }

  if (variantItemId === 'medium_electric_pole') {
    const mast = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_med_pole_mast', () => {
          const parts: THREE.BufferGeometry[] = [];
          const foot = chamferedBox(0.92, 0.18, 0.92, 0.08);
          foot.translate(0, 0.09, 0);
          parts.push(foot);
          // 4 tapered galvanized lattice corner legs
          for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
              const leg = new THREE.CylinderGeometry(0.045, 0.075, 2.66, 6);
              leg.rotateZ(sx * 0.075);
              leg.rotateX(-sz * 0.075);
              leg.translate(sx * 0.22, 1.44, sz * 0.22);
              parts.push(leg);
            }
          }
          // Lattice cross-rings + diagonal steel X-bracing struts
          for (const ly of [0.68, 1.32, 1.96, 2.52]) {
            const w = 0.64 - (ly / 2.66) * 0.34;
            const ringX1 = new THREE.BoxGeometry(w, 0.055, 0.055);
            ringX1.translate(0, ly, -w * 0.45);
            const ringX2 = new THREE.BoxGeometry(w, 0.055, 0.055);
            ringX2.translate(0, ly, w * 0.45);
            const ringZ1 = new THREE.BoxGeometry(0.055, 0.055, w);
            ringZ1.translate(-w * 0.45, ly, 0);
            const ringZ2 = new THREE.BoxGeometry(0.055, 0.055, w);
            ringZ2.translate(w * 0.45, ly, 0);
            parts.push(ringX1, ringX2, ringZ1, ringZ2);
            if (ly < 2.2) {
              const diagY = ly + 0.32;
              const diagW = 0.64 - (diagY / 2.66) * 0.34;
              const diagLen = Math.hypot(diagW * 0.85, 0.6);
              for (const s of [-1, 1]) {
                const bx = new THREE.BoxGeometry(0.04, diagLen, 0.04);
                bx.rotateZ(s * 0.52);
                bx.translate(0, diagY, s * diagW * 0.43);
                const bz = new THREE.BoxGeometry(0.04, diagLen, 0.04);
                bz.rotateX(s * 0.52);
                bz.translate(s * diagW * 0.43, diagY, 0);
                parts.push(bx, bz);
              }
            }
          }
          // Dual galvanized crossarms
          const lowerArm = new THREE.BoxGeometry(1.48, 0.11, 0.14);
          lowerArm.translate(0, 2.24, 0);
          const upperArm = new THREE.BoxGeometry(1.16, 0.11, 0.14);
          upperArm.translate(0, 2.68, 0);
          parts.push(lowerArm, upperArm);
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    g.add(mast);

    const insulators = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_med_pole_insulators', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const ix of [-0.62, 0.62]) {
            const b1 = new THREE.CylinderGeometry(0.065, 0.09, 0.22, 8);
            b1.translate(ix, 2.38, 0);
            parts.push(b1);
          }
          for (const ix of [-0.48, 0, 0.48]) {
            const b2 = new THREE.CylinderGeometry(0.065, 0.09, 0.22, 8);
            b2.translate(ix, 2.82, 0);
            parts.push(b2);
          }
          return mergeGeos(parts);
        }),
        mats.ceramicWhite
      )
    );
    g.add(insulators);

    const capAccent = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_med_pole_accent', () => {
          const box = new THREE.BoxGeometry(0.36, 0.26, 0.36);
          box.translate(0, 0.34, 0);
          return box;
        }),
        accentMat
      )
    );
    g.add(capAccent);
    accentMeshes.push(capAccent);
    return true;
  }

  if (variantItemId === 'big_electric_pole') {
    const footings = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_big_pole_footings', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-0.66, 0.66]) {
            for (const sz of [-0.66, 0.66]) {
              const pad = chamferedBox(0.38, 0.24, 0.38, 0.05);
              pad.translate(sx, 0.12, sz);
              parts.push(pad);
            }
          }
          return mergeGeos(parts);
        }),
        mats.concrete
      )
    );
    g.add(footings);

    const tower = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_big_pole_tower_v2', () => {
          const parts: THREE.BufferGeometry[] = [];
          // 4 tall angled galvanized truss legs meeting near top spire
          for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
              const leg = new THREE.CylinderGeometry(0.055, 0.1, 3.38, 6);
              leg.rotateZ(sx * 0.145);
              leg.rotateX(-sz * 0.145);
              leg.translate(sx * 0.38, 1.72, sz * 0.38);
              parts.push(leg);
            }
          }
          // Truss cross-girders + crisp open-lattice diagonal X-bracing on all 4 bays
          const levels = [0.42, 1.12, 1.82, 2.52, 3.12];
          for (let li = 0; li < levels.length; li++) {
            const ly = levels[li];
            const w = Math.max(0.32, 1.28 - (ly / 3.4) * 0.94);
            const g1 = new THREE.BoxGeometry(w, 0.065, 0.065);
            g1.translate(0, ly, -w * 0.45);
            const g2 = new THREE.BoxGeometry(w, 0.065, 0.065);
            g2.translate(0, ly, w * 0.45);
            const g3 = new THREE.BoxGeometry(0.065, 0.065, w);
            g3.translate(-w * 0.45, ly, 0);
            const g4 = new THREE.BoxGeometry(0.065, 0.065, w);
            g4.translate(w * 0.45, ly, 0);
            parts.push(g1, g2, g3, g4);
            if (li < levels.length - 1) {
              const midY = (ly + levels[li + 1]) * 0.5;
              const bayH = levels[li + 1] - ly;
              const midW = Math.max(0.32, 1.28 - (midY / 3.4) * 0.94);
              const diagLen = Math.hypot(midW * 0.84, bayH);
              const tilt = Math.atan2(midW * 0.84, bayH);
              for (const side of [-1, 1]) {
                for (const dir of [-1, 1]) {
                  const dx = new THREE.BoxGeometry(0.045, diagLen, 0.045);
                  dx.rotateZ(dir * tilt);
                  dx.translate(0, midY, side * midW * 0.44);
                  const dz = new THREE.BoxGeometry(0.045, diagLen, 0.045);
                  dz.rotateX(dir * tilt);
                  dz.translate(side * midW * 0.44, midY, 0);
                  parts.push(dx, dz);
                }
              }
            }
          }
          // Wide twin transmission truss arms + lightning spire
          const armMain = new THREE.BoxGeometry(2.14, 0.15, 0.18);
          armMain.translate(0, 2.86, 0);
          const armTop = new THREE.BoxGeometry(1.48, 0.12, 0.16);
          armTop.translate(0, 3.24, 0);
          const spire = new THREE.ConeGeometry(0.14, 0.56, 6);
          spire.translate(0, 3.6, 0);
          parts.push(armMain, armTop, spire);
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    g.add(tower);

    const bells = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_big_pole_bells', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const [ix, iy] of [
            [-0.96, 2.66],
            [0.96, 2.66],
            [-0.64, 3.04],
            [0.64, 3.04],
          ]) {
            const bell1 = new THREE.CylinderGeometry(0.06, 0.12, 0.14, 8);
            bell1.translate(ix, iy, 0);
            const bell2 = new THREE.CylinderGeometry(0.06, 0.12, 0.14, 8);
            bell2.translate(ix, iy - 0.13, 0);
            parts.push(bell1, bell2);
          }
          return mergeGeos(parts);
        }),
        mats.ceramicWhite
      )
    );
    g.add(bells);

    // Sleek yellow hazard safety collars on the 4 corner concrete footings (keeps lattice interior completely open!)
    const hazardBand = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_big_pole_hazard_v2', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-0.66, 0.66]) {
            for (const sz of [-0.66, 0.66]) {
              const collar = new THREE.BoxGeometry(0.42, 0.08, 0.42);
              collar.translate(sx, 0.25, sz);
              parts.push(collar);
            }
          }
          return mergeGeos(parts);
        }),
        mats.hazardYellow
      )
    );
    g.add(hazardBand);
    return true;
  }

  if (variantItemId === 'substation') {
    // 2x2 transformer bay (scaled ~1.92x1.44x1.92 by resolveMachineVisualScale)
    const housing = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_substation_housing', () => {
          const parts: THREE.BufferGeometry[] = [];
          // Central transformer core block
          const core = chamferedBox(1.22, 0.92, 1.04, 0.1);
          core.translate(0, 0.72, 0.08);
          parts.push(core);
          // Cooling radiator fins along left/right flanks
          for (const sx of [-0.72, 0.72]) {
            for (const fz of [-0.32, -0.1, 0.12, 0.34]) {
              const fin = new THREE.BoxGeometry(0.24, 0.76, 0.07);
              fin.translate(sx, 0.68, fz + 0.08);
              parts.push(fin);
            }
          }
          // Corner perimeter fence posts
          for (const px of [-0.88, 0.88]) {
            for (const pz of [-0.88, 0.88]) {
              const post = new THREE.CylinderGeometry(0.06, 0.07, 0.82, 6);
              post.translate(px, 0.62, pz);
              parts.push(post);
            }
          }
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(housing);

    const busbars = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_substation_busbars', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const bx of [-0.42, 0.42]) {
            const bar = new THREE.CylinderGeometry(0.055, 0.055, 1.24, 8);
            bar.rotateX(Math.PI * 0.5);
            bar.translate(bx, 1.54, 0.08);
            parts.push(bar);
          }
          const bridge = new THREE.BoxGeometry(0.96, 0.08, 0.14);
          bridge.translate(0, 1.54, 0.08);
          parts.push(bridge);
          return mergeGeos(parts);
        }),
        mats.copper
      )
    );
    g.add(busbars);

    const coils = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_substation_coils', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const cx of [-0.42, 0.42]) {
            for (const cz of [-0.32, 0.48]) {
              const col = new THREE.CylinderGeometry(0.11, 0.15, 0.54, 10);
              col.translate(cx, 1.38, cz);
              parts.push(col);
              const ringA = new THREE.TorusGeometry(0.16, 0.036, 6, 12);
              ringA.rotateX(Math.PI * 0.5);
              ringA.translate(cx, 1.28, cz);
              const ringB = new THREE.TorusGeometry(0.15, 0.036, 6, 12);
              ringB.rotateX(Math.PI * 0.5);
              ringB.translate(cx, 1.46, cz);
              parts.push(ringA, ringB);
            }
          }
          return mergeGeos(parts);
        }),
        mats.cyanGlow
      ),
      false,
      false
    );
    g.add(coils);

    const trim = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_substation_trim', () => {
          const cap = chamferedBox(1.06, 0.14, 0.92, 0.06);
          cap.translate(0, 1.22, 0.08);
          return cap;
        }),
        accentMat
      )
    );
    g.add(trim);
    accentMeshes.push(trim);
    return true;
  }

  // =========================================================================
  // 2. DEFENSES (land_mine, stone_wall, gate, gun_turret, laser_turret)
  // =========================================================================
  if (variantItemId === 'land_mine') {
    // Low-profile 1x1 cushioned octagon boop-pad with glowing amber arming ring
    const baseDisc = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_land_mine_base', () => {
          const parts: THREE.BufferGeometry[] = [];
          const rim = new THREE.CylinderGeometry(0.86, 0.96, 0.16, 8);
          rim.translate(0, 0.08, 0);
          parts.push(rim);
          const dome = new THREE.CylinderGeometry(0.58, 0.74, 0.14, 8);
          dome.translate(0, 0.22, 0);
          parts.push(dome);
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(baseDisc);

    const cushionPad = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_land_mine_pad', () => {
          const pad = new THREE.CylinderGeometry(0.46, 0.52, 0.08, 12);
          pad.translate(0, 0.31, 0);
          return pad;
        }),
        mats.hazardYellow
      )
    );
    g.add(cushionPad);
    accentMeshes.push(cushionPad);

    const armBeacon = new THREE.Mesh(
      getCachedGeo('var_land_mine_beacon', () => {
        const ring = new THREE.CylinderGeometry(0.16, 0.2, 0.06, 12);
        ring.translate(0, 0.37, 0);
        return ring;
      }),
      mats.statusLampOn
    );
    g.add(armBeacon);
    return true;
  }

  if (variantItemId === 'stone_wall') {
    // Symmetric square corner bastion pillar paired with neighbor-aware instanced wall connectors (closes all N-S & E-W gaps!)
    const masonry = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_stone_wall_body_v2', () => {
          const parts: THREE.BufferGeometry[] = [];
          const foot = chamferedBox(1.94, 0.28, 1.94, 0.1);
          foot.translate(0, 0.14, 0);
          parts.push(foot);
          const wall = chamferedBox(1.66, 1.16, 1.66, 0.12);
          wall.translate(0, 0.84, 0);
          parts.push(wall);
          // 4 reinforced corner buttresses + top crenelation merlons
          for (const bx of [-0.72, 0.72]) {
            for (const bz of [-0.72, 0.72]) {
              const butt = chamferedBox(0.38, 1.06, 0.38, 0.06);
              butt.translate(bx, 0.66, bz);
              const merlon = chamferedBox(0.46, 0.28, 0.46, 0.05);
              merlon.translate(bx * 0.86, 1.54, bz * 0.86);
              parts.push(butt, merlon);
            }
          }
          return mergeGeos(parts);
        }),
        mats.concrete
      )
    );
    g.add(masonry);

    const ironCaps = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_stone_wall_caps_v2', () => {
          const rail = new THREE.BoxGeometry(1.52, 0.1, 1.52);
          rail.translate(0, 1.44, 0);
          return rail;
        }),
        mats.steelDark
      )
    );
    g.add(ironCaps);
    return true;
  }

  if (variantItemId === 'gate') {
    // Tall rail-clearance armored security gate (overhead gantry at y = 4.18 m clears ~3.5 m locomotives & wagons!)
    const frame = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_gate_frame_v2', () => {
          const parts: THREE.BufferGeometry[] = [];
          const track = new THREE.BoxGeometry(2.44, 0.14, 1.68);
          track.translate(0, 0.07, 0);
          parts.push(track);
          // Twin tall armored side piers rising to 4.15 m
          for (const px of [-1.02, 1.02]) {
            const lowerPier = chamferedBox(0.44, 1.62, 1.56, 0.08);
            lowerPier.translate(px, 0.88, 0);
            const upperPier = chamferedBox(0.32, 2.52, 0.68, 0.06);
            upperPier.translate(px, 2.86, 0);
            parts.push(lowerPier, upperPier);
          }
          // High rail-clearance overhead gantry arch (bottom clearance y = 4.02 m > 3.5 m trains)
          const header = chamferedBox(2.44, 0.3, 0.86, 0.06);
          header.translate(0, 4.18, 0);
          parts.push(header);
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(frame);

    const blastLeaf = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_gate_leaf', () => {
          const parts: THREE.BufferGeometry[] = [];
          const leaf = chamferedBox(1.52, 1.24, 0.44, 0.06);
          leaf.translate(0, 0.76, 0);
          parts.push(leaf);
          for (const rx of [-0.42, 0, 0.42]) {
            const rib = new THREE.BoxGeometry(0.14, 1.16, 0.56);
            rib.translate(rx, 0.76, 0);
            parts.push(rib);
          }
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    g.add(blastLeaf);
    g.userData.gateLeaf = blastLeaf;

    const hazard = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_gate_hazard_v2', () => {
          const parts: THREE.BufferGeometry[] = [];
          // High gantry clearance warning stripes + lower pier bumpers
          const barF = new THREE.BoxGeometry(1.76, 0.2, 0.12);
          barF.translate(0, 4.08, -0.44);
          const barB = new THREE.BoxGeometry(1.76, 0.2, 0.12);
          barB.translate(0, 4.08, 0.44);
          parts.push(barF, barB);
          for (const px of [-1.02, 1.02]) {
            const band = new THREE.BoxGeometry(0.48, 0.16, 1.6);
            band.translate(px, 1.56, 0);
            parts.push(band);
          }
          return mergeGeos(parts);
        }),
        mats.hazardYellow
      )
    );
    g.add(hazard);
    return true;
  }

  if (variantItemId === 'gun_turret') {
    const pedestal = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_gun_turret_base', () => {
          const parts: THREE.BufferGeometry[] = [];
          const oct = new THREE.CylinderGeometry(0.76, 0.92, 0.52, 8);
          oct.translate(0, 0.48, 0);
          parts.push(oct);
          const collar = new THREE.CylinderGeometry(0.56, 0.68, 0.22, 10);
          collar.translate(0, 0.84, 0);
          parts.push(collar);
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(pedestal);

    const turret = new THREE.Group();
    turret.position.set(0, 0.96, 0);
    g.add(turret);

    const housing = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_gun_turret_head', () => {
          const box = chamferedBox(0.92, 0.58, 1.08, 0.1);
          box.translate(0, 0.34, 0.08);
          const hatch = new THREE.CylinderGeometry(0.28, 0.32, 0.12, 8);
          hatch.translate(0, 0.68, 0.14);
          return mergeGeos([box, hatch]);
        }),
        accentMat
      )
    );
    turret.add(housing);
    accentMeshes.push(housing);

    const barrels = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_gun_turret_barrels', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const bx of [-0.18, 0.18]) {
            const barrel = new THREE.CylinderGeometry(0.068, 0.082, 1.18, 8);
            barrel.rotateX(Math.PI * 0.5);
            barrel.translate(bx, 0.38, -0.86);
            parts.push(barrel);
            const muzzle = new THREE.CylinderGeometry(0.095, 0.085, 0.18, 8);
            muzzle.rotateX(Math.PI * 0.5);
            muzzle.translate(bx, 0.38, -1.42);
            parts.push(muzzle);
          }
          const shroud = new THREE.BoxGeometry(0.52, 0.24, 0.42);
          shroud.translate(0, 0.38, -0.48);
          parts.push(shroud);
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    turret.add(barrels);

    const ammoBox = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_gun_turret_ammo', () => {
          const drum = chamferedBox(0.32, 0.42, 0.52, 0.05);
          drum.translate(0.58, 0.3, 0.12);
          return drum;
        }),
        mats.brass
      )
    );
    turret.add(ammoBox);

    g.userData.turret = turret;
    g.userData.isSentryTurret = true;
    return true;
  }

  if (variantItemId === 'laser_turret') {
    const pedestal = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_laser_turret_base', () => {
          const parts: THREE.BufferGeometry[] = [];
          const hex = new THREE.CylinderGeometry(0.72, 0.9, 0.56, 6);
          hex.translate(0, 0.5, 0);
          parts.push(hex);
          for (let i = 0; i < 6; i++) {
            const ang = (i * Math.PI) / 3;
            const fin = new THREE.BoxGeometry(0.14, 0.48, 0.24);
            fin.rotateY(-ang);
            fin.translate(Math.cos(ang) * 0.78, 0.52, Math.sin(ang) * 0.78);
            parts.push(fin);
          }
          const neck = new THREE.CylinderGeometry(0.36, 0.48, 0.32, 10);
          neck.translate(0, 0.92, 0);
          parts.push(neck);
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(pedestal);

    const turret = new THREE.Group();
    turret.position.set(0, 1.08, 0);
    g.add(turret);

    const gimbal = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_laser_turret_gimbal', () => {
          const parts: THREE.BufferGeometry[] = [];
          const body = chamferedBox(0.78, 0.54, 0.92, 0.12);
          body.translate(0, 0.32, 0.08);
          parts.push(body);
          // 3 focusing optical prongs around crystal emitter
          for (let i = 0; i < 3; i++) {
            const ang = (i * Math.PI * 2) / 3 + Math.PI / 6;
            const prong = new THREE.BoxGeometry(0.1, 0.1, 0.84);
            prong.translate(Math.cos(ang) * 0.26, 0.34 + Math.sin(ang) * 0.24, -0.68);
            parts.push(prong);
          }
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    turret.add(gimbal);

    const emitterTrim = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_laser_turret_trim', () => {
          const cap = chamferedBox(0.84, 0.18, 0.72, 0.06);
          cap.translate(0, 0.62, 0.08);
          return cap;
        }),
        accentMat
      )
    );
    turret.add(emitterTrim);
    accentMeshes.push(emitterTrim);

    const crystal = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_laser_turret_crystal', () => {
          const lens = new THREE.OctahedronGeometry(0.24, 0);
          lens.scale(0.95, 0.95, 1.55);
          lens.translate(0, 0.34, -0.66);
          return lens;
        }),
        mats.rubyGlow
      ),
      false,
      false
    );
    turret.add(crystal);

    g.userData.turret = turret;
    g.userData.isSentryTurret = true;
    return true;
  }

  if (variantItemId === 'flamethrower_turret') {
    // Native 2x3 (5.0m x 7.5m) pressurized oil perimeter turret facing North (-Z)
    const baseFrame = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_flamethrower_turret_base_2x3', () => {
          const parts: THREE.BufferGeometry[] = [];
          const deck = chamferedBox(4.2, 0.42, 6.2, 0.14);
          deck.translate(0, 0.21, 0);
          parts.push(deck);
          // Rear lateral pipe manifolds at rear row (+Z) matching 2x3 fluidbox ports
          const manifold = new THREE.CylinderGeometry(0.32, 0.32, 4.46, 10);
          manifold.rotateZ(Math.PI * 0.5);
          manifold.translate(0, 0.56, 2.35);
          parts.push(manifold);
          // Turret swivel ring at front-center
          const ring = new THREE.CylinderGeometry(1.22, 1.44, 0.58, 12);
          ring.translate(0, 0.7, -0.65);
          parts.push(ring);
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(baseFrame);

    const oilTanks = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_flamethrower_turret_tanks_2x3', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const tx of [-1.05, 1.05]) {
            const tank = new THREE.CylinderGeometry(0.68, 0.68, 1.95, 12);
            tank.rotateX(Math.PI * 0.5);
            tank.translate(tx, 1.12, 1.55);
            parts.push(tank);
          }
          return mergeGeos(parts);
        }),
        mats.hazardYellow
      )
    );
    g.add(oilTanks);

    const turret = new THREE.Group();
    turret.position.set(0, 1.0, -0.65);
    g.add(turret);

    const nozzleHousing = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_flamethrower_turret_head_2x3', () => {
          const hood = chamferedBox(1.64, 0.96, 1.88, 0.16);
          hood.translate(0, 0.48, 0.12);
          return hood;
        }),
        accentMat
      )
    );
    turret.add(nozzleHousing);
    accentMeshes.push(nozzleHousing);

    const projector = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_flamethrower_turret_nozzle_2x3', () => {
          const parts: THREE.BufferGeometry[] = [];
          const tube = new THREE.CylinderGeometry(0.22, 0.28, 2.15, 10);
          tube.rotateX(Math.PI * 0.5);
          tube.translate(0, 0.56, -1.35);
          parts.push(tube);
          const pilot = new THREE.CylinderGeometry(0.11, 0.11, 1.68, 8);
          pilot.rotateX(Math.PI * 0.5);
          pilot.translate(0, 0.26, -1.18);
          parts.push(pilot);
          const bell = new THREE.CylinderGeometry(0.36, 0.24, 0.34, 10);
          bell.rotateX(Math.PI * 0.5);
          bell.translate(0, 0.56, -2.42);
          parts.push(bell);
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    turret.add(projector);

    g.userData.turret = turret;
    g.userData.isSentryTurret = true;
    return true;
  }

  // =========================================================================
  // 3. POWER GENERATION (solar_panel, accumulator, nuclear_reactor, steam_turbine)
  // =========================================================================
  if (variantItemId === 'solar_panel') {
    const truss = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_solar_truss', () => {
          const parts: THREE.BufferGeometry[] = [];
          // Front low legs & rear tall legs supporting angled PV deck
          for (const sx of [-0.72, 0.72]) {
            const legF = new THREE.CylinderGeometry(0.06, 0.08, 0.36, 6);
            legF.translate(sx, 0.36, -0.68);
            const legB = new THREE.CylinderGeometry(0.06, 0.08, 0.88, 6);
            legB.translate(sx, 0.62, 0.66);
            parts.push(legF, legB);
          }
          // Tilted frame surround
          const frame = chamferedBox(1.94, 0.12, 1.88, 0.05);
          frame.rotateX(0.32);
          frame.translate(0, 0.82, 0);
          parts.push(frame);
          // Rear inverter junction box
          const jbox = chamferedBox(0.56, 0.36, 0.36, 0.05);
          jbox.translate(0, 0.44, 0.56);
          parts.push(jbox);
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(truss);

    const pvCells = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_solar_cells', () => {
          const slab = new THREE.BoxGeometry(1.78, 0.06, 1.72);
          slab.rotateX(0.32);
          slab.translate(0, 0.89, -0.02);
          return slab;
        }),
        mats.solarBlue
      )
    );
    g.add(pvCells);

    const silverGrid = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_solar_grid', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const gx of [-0.56, 0, 0.56]) {
            const bar = new THREE.BoxGeometry(0.036, 0.03, 1.72);
            bar.translate(gx, 0.055, 0);
            parts.push(bar);
          }
          for (const gz of [-0.54, 0, 0.54]) {
            const bar = new THREE.BoxGeometry(1.78, 0.03, 0.036);
            bar.translate(0, 0.055, gz);
            parts.push(bar);
          }
          const merged = mergeGeos(parts);
          merged.rotateX(0.32);
          merged.translate(0, 0.89, -0.02);
          return merged;
        }),
        mats.steelLight
      ),
      false,
      false
    );
    g.add(silverGrid);
    return true;
  }

  if (variantItemId === 'accumulator') {
    const bank = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_accum_bank', () => {
          const parts: THREE.BufferGeometry[] = [];
          const core = new THREE.CylinderGeometry(0.76, 0.82, 1.24, 8);
          core.translate(0, 0.86, 0);
          parts.push(core);
          // 4 heavy vertical clamping ribs
          for (let i = 0; i < 4; i++) {
            const ang = (i * Math.PI) / 2 + Math.PI / 4;
            const rib = new THREE.BoxGeometry(0.18, 1.32, 0.24);
            rib.rotateY(-ang);
            rib.translate(Math.cos(ang) * 0.78, 0.86, Math.sin(ang) * 0.78);
            parts.push(rib);
          }
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(bank);

    const upperCap = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_accum_cap', () => {
          const cap = new THREE.CylinderGeometry(0.7, 0.8, 0.22, 8);
          cap.translate(0, 1.58, 0);
          const collar = new THREE.TorusGeometry(0.56, 0.045, 6, 16);
          collar.rotateX(Math.PI * 0.5);
          collar.translate(0, 1.7, 0);
          return mergeGeos([cap, collar]);
        }),
        mats.steelLight
      )
    );
    g.add(upperCap);

    // Per-instance live-animated charge glow material synced from m.accumulatorEnergyMj
    const accumulatorGlowMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.75,
      roughness: 0.22,
      metalness: 0.12,
    });
    const chargeRings = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_accum_rings', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const ry of [0.56, 0.88, 1.2]) {
            const ring = new THREE.TorusGeometry(0.81, 0.072, 8, 16);
            ring.rotateX(Math.PI * 0.5);
            ring.translate(0, ry, 0);
            parts.push(ring);
          }
          const topOrb = new THREE.SphereGeometry(0.26, 10, 8);
          topOrb.scale(1, 1.25, 1);
          topOrb.translate(0, 1.76, 0);
          parts.push(topOrb);
          return mergeGeos(parts);
        }),
        accumulatorGlowMat
      ),
      false,
      false
    );
    g.add(chargeRings);
    g.userData.accumulatorGlowMat = accumulatorGlowMat;

    const terminals = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_accum_terminals', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const tx of [-0.42, 0.42]) {
            const post = new THREE.CylinderGeometry(0.1, 0.13, 0.44, 8);
            post.translate(tx, 1.84, 0);
            const cap = new THREE.CylinderGeometry(0.16, 0.16, 0.09, 8);
            cap.translate(tx, 2.08, 0);
            parts.push(post, cap);
          }
          return mergeGeos(parts);
        }),
        mats.copper
      )
    );
    g.add(terminals);
    return true;
  }

  if (variantItemId === 'nuclear_reactor') {
    // True native 5x5 (12.5m x 12.5m) nuclear reactor: octagonal concrete containment, 4 radiation buttresses,
    // louvered radiator skirt, overhead fuel-rod loading gantry, pulsing Cherenkov core & 12 ground copper heat ports
    const containment = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_nuclear_pad_5x5', () => {
          const parts: THREE.BufferGeometry[] = [];
          const octPad = new THREE.CylinderGeometry(4.95, 5.35, 0.96, 8);
          octPad.translate(0, 0.48, 0);
          parts.push(octPad);
          // 4 massive concrete shielding corner buttresses
          for (let i = 0; i < 4; i++) {
            const ang = (i * Math.PI) / 2 + Math.PI / 4;
            const shield = chamferedBox(2.05, 3.35, 2.05, 0.16);
            shield.rotateY(-ang);
            shield.translate(Math.cos(ang) * 3.72, 1.98, Math.sin(ang) * 3.72);
            parts.push(shield);
          }
          return mergeGeos(parts);
        }),
        mats.concrete
      )
    );
    g.add(containment);

    const shroud = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_nuclear_shroud_5x5', () => {
          const parts: THREE.BufferGeometry[] = [];
          const lowerRing = new THREE.CylinderGeometry(3.55, 3.95, 1.05, 16);
          lowerRing.translate(0, 1.48, 0);
          // 8 heavy cooling radiator louver ribs around lower pressure skirt
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2;
            const louver = chamferedBox(0.45, 2.25, 0.95, 0.05);
            louver.rotateY(-a);
            louver.translate(Math.cos(a) * 3.45, 2.45, Math.sin(a) * 3.45);
            parts.push(louver);
          }
          const upperDome = new THREE.CylinderGeometry(2.65, 3.65, 1.15, 16);
          upperDome.translate(0, 4.18, 0);
          const crown = new THREE.CylinderGeometry(1.55, 2.05, 0.85, 12);
          crown.translate(0, 5.15, 0);
          // Overhead steel fuel-rod loading gantry bridge spanning across the containment crown
          const gantryL = chamferedBox(0.56, 4.95, 0.65, 0.06);
          gantryL.translate(-4.05, 3.35, 0);
          const gantryR = chamferedBox(0.56, 4.95, 0.65, 0.06);
          gantryR.translate(4.05, 3.35, 0);
          const gantryBeam = chamferedBox(8.75, 0.52, 0.92, 0.06);
          gantryBeam.translate(0, 5.82, 0);
          const hoistHead = chamferedBox(1.45, 0.72, 1.15, 0.06);
          hoistHead.translate(0, 5.42, 0);
          parts.push(lowerRing, upperDome, crown, gantryL, gantryR, gantryBeam, hoistHead);
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(shroud);

    const coreGlow = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_nuclear_core_5x5', () => {
          const core = new THREE.CylinderGeometry(2.85, 2.85, 1.95, 16);
          core.translate(0, 2.92, 0);
          const halo = new THREE.TorusGeometry(2.15, 0.22, 8, 22);
          halo.rotateX(Math.PI * 0.5);
          halo.translate(0, 4.86, 0);
          return mergeGeos([core, halo]);
        }),
        mats.emeraldGlow
      ),
      false,
      false
    );
    g.add(coreGlow);
    g.userData.nuclearCore = coreGlow;

    const heatPipes = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_nuclear_pipes_5x5', () => {
          const parts: THREE.BufferGeometry[] = [];
          // Native 5x5 (12.5m x 12.5m): ground heat pipe y = 0.085m, h = 0.17m, w = 0.82m;
          // corner tile center = ±5.0m (±2 tiles); outer 5x5 boundary = ±6.25m (flange at ±6.16m)
          const portY = 0.085;
          const portH = 0.17;
          const portW = 0.82;
          const cornerPos = 5.0;
          const edgePos = 6.16;

          // 4 mid-edge ground-level copper heat channels + coupling flanges (N/E/S/W)
          for (let i = 0; i < 4; i++) {
            const ang = (i * Math.PI) / 2;
            const c = Math.cos(ang);
            const s = Math.sin(ang);
            const channel = new THREE.BoxGeometry(2.18, portH, portW);
            channel.rotateY(-ang);
            channel.translate(c * 5.1, portY, s * 5.1);
            parts.push(channel);
            const flange = new THREE.BoxGeometry(0.28, portH * 1.18, portW * 1.2);
            flange.rotateY(-ang);
            flange.translate(c * edgePos, portY + 0.01, s * edgePos);
            parts.push(flange);
          }

          // 4 corner ground-level heat-pipe manifolds (each corner exposes 2 orthogonal edge ports = 8 corner ports)
          for (let sx = -1; sx <= 1; sx += 2) {
            for (let sz = -1; sz <= 1; sz += 2) {
              const pad = new THREE.BoxGeometry(1.12, portH * 1.08, 1.12);
              pad.translate(sx * cornerPos, portY + 0.005, sz * cornerPos);
              parts.push(pad);

              const diag = new THREE.BoxGeometry(2.55, portH * 0.92, portW * 0.85);
              const diagAng = Math.atan2(sz, sx);
              diag.rotateY(-diagAng);
              diag.translate(sx * 4.1, portY - 0.004, sz * 4.1);
              parts.push(diag);

              const stubX = new THREE.BoxGeometry(1.14, portH, portW);
              stubX.translate(sx * 5.62, portY, sz * cornerPos);
              parts.push(stubX);
              const flangeX = new THREE.BoxGeometry(0.26, portH * 1.18, portW * 1.2);
              flangeX.translate(sx * edgePos, portY + 0.01, sz * cornerPos);
              parts.push(flangeX);

              const stubZ = new THREE.BoxGeometry(portW, portH, 1.14);
              stubZ.translate(sx * cornerPos, portY, sz * 5.62);
              parts.push(stubZ);
              const flangeZ = new THREE.BoxGeometry(portW * 1.2, portH * 1.18, 0.26);
              flangeZ.translate(sx * cornerPos, portY + 0.01, sz * edgePos);
              parts.push(flangeZ);
            }
          }
          return mergeGeos(parts);
        }),
        mats.copper
      )
    );
    g.add(heatPipes);
    return true;
  }

  if (variantItemId === 'boiler') {
    // Native 3x2 tile boiler (7.5m wide X by 5.0m deep Z) with contrasting steelLight riveted steam drum,
    // side water inlet/passthrough manifolds, rear steam outlet nozzle, brass relief valves & overhead ember slit.
    const hull = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_boiler_hull', () => {
          const parts: THREE.BufferGeometry[] = [];
          const base = chamferedBox(6.8, 0.36, 4.3, 0.12);
          base.translate(0, 0.18, 0);
          parts.push(base);
          const firebox = chamferedBox(5.2, 1.55, 3.1, 0.14);
          firebox.translate(0, 1.05, 0.18);
          parts.push(firebox);
          // Side water passthrough pipe collars aligned to exact row 1 (z = +1.25) & PIPE_CENTER_Y (0.54)
          for (const sx of [-3.32, 3.32]) {
            const collar = new THREE.CylinderGeometry(0.42, 0.42, 0.62, 10);
            collar.rotateZ(Math.PI * 0.5);
            collar.translate(sx, 0.54, 1.25);
            parts.push(collar);
          }
          // North (-Z) steam exhaust outlet collar aligned to PIPE_CENTER_Y (0.54)
          const steamOut = new THREE.CylinderGeometry(0.42, 0.42, 0.72, 10);
          steamOut.rotateX(Math.PI * 0.5);
          steamOut.translate(0, 0.54, -2.14);
          parts.push(steamOut);
          // Twin cast-iron chimneys with flared spark arrestors
          for (const cx of [-1.45, 1.45]) {
            const stack = new THREE.CylinderGeometry(0.32, 0.42, 1.85, 10);
            stack.translate(cx, 3.35, 0.35);
            parts.push(stack);
            const lip = new THREE.CylinderGeometry(0.42, 0.34, 0.18, 10);
            lip.translate(cx, 4.3, 0.35);
            parts.push(lip);
          }
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(hull);

    const steamDrum = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_boiler_drum', () => {
          const parts: THREE.BufferGeometry[] = [];
          const drum = new THREE.CylinderGeometry(1.06, 1.06, 6.24, 14);
          drum.rotateZ(Math.PI * 0.5);
          drum.translate(0, 2.05, -0.1);
          parts.push(drum);
          // Hemispherical bolted end domes
          for (const ex of [-3.12, 3.12]) {
            const endCap = new THREE.SphereGeometry(1.04, 12, 8);
            endCap.scale(0.38, 1, 1);
            endCap.translate(ex, 2.05, -0.1);
            parts.push(endCap);
          }
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    g.add(steamDrum);

    const trim = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_boiler_trim', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const rx of [-2.2, 0, 2.2]) {
            const band = new THREE.TorusGeometry(1.09, 0.08, 6, 16);
            band.rotateY(Math.PI * 0.5);
            band.translate(rx, 2.05, -0.1);
            parts.push(band);
          }
          const gaugePipe = new THREE.CylinderGeometry(0.14, 0.14, 1.9, 8);
          gaugePipe.rotateX(Math.PI * 0.5);
          gaugePipe.translate(0, 1.55, -1.35);
          parts.push(gaugePipe);
          // Twin brass safety relief valves + pressure dome on top of drum
          for (const vx of [-0.62, 0.62]) {
            const valve = new THREE.CylinderGeometry(0.16, 0.22, 0.44, 8);
            valve.translate(vx, 3.24, -0.16);
            parts.push(valve);
            const wheel = new THREE.TorusGeometry(0.2, 0.04, 6, 12);
            wheel.rotateX(Math.PI * 0.5);
            wheel.translate(vx, 3.48, -0.16);
            parts.push(wheel);
          }
          return mergeGeos(parts);
        }),
        mats.copper
      )
    );
    g.add(trim);

    const hearth = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_boiler_hearth', () => {
          const grate = new THREE.BoxGeometry(2.6, 0.76, 0.24);
          grate.translate(0, 0.96, 1.72);
          // Overhead glowing ember vent slit visible from oblique/top-down camera!
          const topVent = new THREE.BoxGeometry(2.4, 0.14, 0.46);
          topVent.translate(0, 1.84, 1.24);
          return mergeGeos([grate, topVent]);
        }),
        mats.furnaceHearthIdle
      ),
      false,
      false
    );
    g.add(hearth);
    g.userData.hearthMesh = hearth;
    // Rising steam puffs emerging from twin cast-iron chimneys (animated zero-allocation in MeshBuilder)
    const puffGeo = getCachedGeo('var_boiler_steam_puff', () => new THREE.SphereGeometry(0.32, 7, 6));
    const steamPuffs: THREE.Mesh[] = [];
    for (let pi = 0; pi < 3; pi++) {
      const puff = new THREE.Mesh(puffGeo, mats.labGlass);
      const sx = pi % 2 === 0 ? -1.45 : 1.45;
      puff.position.set(sx, 4.45, 0.35);
      puff.userData.puffBaseX = sx;
      puff.userData.puffBaseY = 4.45;
      puff.userData.puffBaseZ = 0.35;
      g.add(puff);
      steamPuffs.push(puff);
    }
    g.userData.steamPuffs = steamPuffs;
    return true;
  }

  if (variantItemId === 'steam_turbine') {
    // 3x5 scaled [2.86, 1.78, 4.72] -> horizontal cylinders & rotor pre-scaled vertically (~1.5x) so drums read round!
    const drumYScale = 1.52;
    const baseSaddles = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_turbine_saddles', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sz of [-0.56, 0.0, 0.52]) {
            const saddle = new THREE.BoxGeometry(1.42, 0.54, 0.2);
            saddle.translate(0, 0.48, sz);
            parts.push(saddle);
          }
          // Heavy horizontal bolted split-flange rails flanking stepped turbine casing
          for (const sx of [-0.66, 0.66]) {
            const rail = new THREE.BoxGeometry(0.14, 0.16, 1.48);
            rail.translate(sx, 1.14, -0.02);
            parts.push(rail);
          }
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(baseSaddles);

    const casing = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_turbine_casing', () => {
          const parts: THREE.BufferGeometry[] = [];
          // Multi-stage stepped horizontal steelLight turbine drums along Z (pre-scaled Y to stay circular!)
          const hp = new THREE.CylinderGeometry(0.44, 0.48, 0.44, 14);
          hp.rotateX(Math.PI * 0.5);
          hp.scale(1, drumYScale, 1);
          hp.translate(0, 1.12, -0.58);
          const mp = new THREE.CylinderGeometry(0.56, 0.58, 0.48, 14);
          mp.rotateX(Math.PI * 0.5);
          mp.scale(1, drumYScale, 1);
          mp.translate(0, 1.18, -0.06);
          const lp = new THREE.CylinderGeometry(0.68, 0.68, 0.54, 14);
          lp.rotateX(Math.PI * 0.5);
          lp.scale(1, drumYScale, 1);
          lp.translate(0, 1.24, 0.5);
          parts.push(hp, mp, lp);
          // Cooling ribs around stages
          for (const rz of [-0.66, -0.48, -0.18, 0.06, 0.36, 0.64]) {
            const rad = rz < -0.3 ? 0.5 : rz < 0.2 ? 0.61 : 0.72;
            const rib = new THREE.TorusGeometry(rad, 0.04, 6, 16);
            rib.scale(1, drumYScale, 1);
            rib.translate(0, 1.18, rz);
            parts.push(rib);
          }
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    g.add(casing);

    const generatorBox = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_turbine_genbox', () => {
          const box = chamferedBox(1.14, 1.18, 0.52, 0.08);
          box.translate(0, 1.06, 0.76);
          return box;
        }),
        accentMat
      )
    );
    g.add(generatorBox);
    accentMeshes.push(generatorBox);

    const manifold = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_turbine_manifold', () => {
          const parts: THREE.BufferGeometry[] = [];
          const exhaust = new THREE.CylinderGeometry(0.24, 0.3, 0.76, 10);
          exhaust.translate(0, 2.28, -0.06);
          parts.push(exhaust);
          for (const sx of [-0.68, 0.68]) {
            const pipe = new THREE.CylinderGeometry(0.11, 0.11, 1.44, 8);
            pipe.rotateX(Math.PI * 0.5);
            pipe.scale(1, drumYScale, 1);
            pipe.translate(sx, 1.14, -0.04);
            parts.push(pipe);
          }
          // Windowed brass front rotor shroud collar
          const shroud = new THREE.TorusGeometry(0.45, 0.055, 6, 16);
          shroud.scale(1, drumYScale, 1);
          shroud.translate(0, 1.12, -0.84);
          parts.push(shroud);
          return mergeGeos(parts);
        }),
        mats.copper
      )
    );
    g.add(manifold);

    // Keep spinning rotor geometry circular inside a stationary Y-compensated wrapper so it never wobbles or clips shroud!
    const rotorWrap = new THREE.Group();
    rotorWrap.position.set(0, 1.12, -0.9);
    rotorWrap.scale.set(1, drumYScale, 1);
    g.add(rotorWrap);

    const rotor = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_turbine_rotor', () => {
          const parts: THREE.BufferGeometry[] = [];
          const hub = new THREE.CylinderGeometry(0.18, 0.18, 0.22, 10);
          hub.rotateX(Math.PI * 0.5);
          parts.push(hub);
          for (let i = 0; i < 6; i++) {
            const blade = new THREE.BoxGeometry(0.1, 0.74, 0.06);
            blade.rotateZ((i * Math.PI) / 3);
            parts.push(blade);
          }
          const rim = new THREE.TorusGeometry(0.38, 0.045, 6, 16);
          parts.push(rim);
          return mergeGeos(parts);
        }),
        mats.brass
      )
    );
    rotorWrap.add(rotor);
    g.userData.flywheel = rotor;
    g.userData.flywheelAxisZ = true;
    return true;
  }

  // =========================================================================
  // 4. SPECIAL BUILDINGS (offshore_pump, beacon, radar, rocket_silo)
  // =========================================================================
  if (variantItemId === 'offshore_pump') {
    const housing = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_offshore_pump_body', () => {
          const parts: THREE.BufferGeometry[] = [];
          // Floating/shoreline mounting deck
          const deck = chamferedBox(1.56, 0.22, 1.62, 0.08);
          deck.translate(0, 0.14, 0);
          parts.push(deck);
          // Intake suction pipe plunging down into water
          const intake = new THREE.CylinderGeometry(0.28, 0.34, 0.88, 10);
          intake.translate(0, -0.18, 0.32);
          parts.push(intake);
          // Centrifugal volute snail housing
          const volute = new THREE.CylinderGeometry(0.48, 0.52, 0.44, 12);
          volute.translate(0, 0.48, 0.12);
          parts.push(volute);
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(housing);

    const motor = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_offshore_pump_motor', () => {
          const cyl = new THREE.CylinderGeometry(0.34, 0.38, 0.56, 10);
          cyl.translate(0, 0.82, 0.12);
          return cyl;
        }),
        accentMat
      )
    );
    g.add(motor);
    accentMeshes.push(motor);

    const elbow = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_offshore_pump_elbow_v2', () => {
          const curve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(0, 0.52, -0.14),
            new THREE.Vector3(0, 0.62, -0.62),
            new THREE.Vector3(0, 0.54, -1.14),
          ]);
          const tube = new THREE.TubeGeometry(curve, 10, 0.19, 8, false);
          const flange = new THREE.CylinderGeometry(0.32, 0.32, 0.12, 10);
          flange.rotateX(Math.PI * 0.5);
          flange.translate(0, 0.54, -1.19);
          // Perforated brass underwater intake strainer basket + side pressure dial
          const strainer = new THREE.CylinderGeometry(0.36, 0.38, 0.34, 10);
          strainer.translate(0, -0.58, 0.32);
          const strainerRim = new THREE.TorusGeometry(0.37, 0.05, 6, 12);
          strainerRim.rotateX(Math.PI * 0.5);
          strainerRim.translate(0, -0.44, 0.32);
          const dial = new THREE.CylinderGeometry(0.14, 0.14, 0.08, 10);
          dial.rotateZ(Math.PI * 0.5);
          dial.translate(0.52, 0.58, 0.12);
          return mergeGeos([tube, flange, strainer, strainerRim, dial]);
        }),
        mats.copper
      )
    );
    g.add(elbow);

    const impeller = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_offshore_pump_impeller', () => {
          const parts: THREE.BufferGeometry[] = [];
          const cap = new THREE.CylinderGeometry(0.14, 0.14, 0.14, 8);
          parts.push(cap);
          for (let i = 0; i < 4; i++) {
            const blade = new THREE.BoxGeometry(0.58, 0.08, 0.09);
            blade.rotateY((i * Math.PI) / 4);
            parts.push(blade);
          }
          return mergeGeos(parts);
        }),
        mats.brass
      )
    );
    impeller.position.set(0, 1.18, 0.12);
    g.add(impeller);
    g.userData.spinPart = impeller;
    g.userData.isPumpImpeller = true;
    return true;
  }

  if (variantItemId === 'beacon') {
    const base = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_beacon_base', () => {
          const parts: THREE.BufferGeometry[] = [];
          const tier1 = new THREE.CylinderGeometry(0.92, 1.04, 0.44, 8);
          tier1.translate(0, 0.44, 0);
          const spire = new THREE.CylinderGeometry(0.12, 0.24, 1.48, 8);
          spire.translate(0, 1.74, 0);
          parts.push(tier1, spire);
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(base);

    const upperCollar = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_beacon_collar', () => {
          const tier2 = new THREE.CylinderGeometry(0.68, 0.86, 0.5, 8);
          tier2.translate(0, 0.92, 0);
          return tier2;
        }),
        mats.steelLight
      )
    );
    g.add(upperCollar);

    const bayAccent = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_beacon_bays', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (let i = 0; i < 4; i++) {
            const ang = (i * Math.PI) / 2;
            const bay = chamferedBox(0.46, 0.4, 0.24, 0.04);
            bay.rotateY(-ang);
            bay.translate(Math.cos(ang) * 0.82, 0.58, Math.sin(ang) * 0.82);
            parts.push(bay);
          }
          return mergeGeos(parts);
        }),
        accentMat
      )
    );
    g.add(bayAccent);
    accentMeshes.push(bayAccent);

    const emitter = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_beacon_emitter', () => {
          const orb = new THREE.OctahedronGeometry(0.28, 1);
          orb.scale(1, 1.52, 1);
          orb.translate(0, 2.52, 0);
          return orb;
        }),
        mats.cyanGlow
      ),
      false,
      false
    );
    g.add(emitter);

    const ringWrap = new THREE.Group();
    ringWrap.position.set(0, 2.04, 0);
    ringWrap.scale.set(1, 1.48, 1);
    g.add(ringWrap);

    const ringA = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_beacon_ring_a', () => new THREE.TorusGeometry(0.64, 0.048, 8, 18)),
        mats.steelLight
      )
    );
    ringA.position.set(0, -0.08, 0);
    ringWrap.add(ringA);

    const ringB = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_beacon_ring_b', () => new THREE.TorusGeometry(0.48, 0.044, 8, 18)),
        mats.cyanGlow
      ),
      false,
      false
    );
    ringB.position.set(0, 0.12, 0);
    ringWrap.add(ringB);

    g.userData.spinPart = emitter;
    g.userData.labRingA = ringA;
    g.userData.labRingB = ringB;
    g.userData.isBeaconAntennas = true;
    return true;
  }

  if (variantItemId === 'radar') {
    const tripod = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_radar_tripod', () => {
          const parts: THREE.BufferGeometry[] = [];
          const cabinet = chamferedBox(0.92, 0.56, 0.82, 0.06);
          cabinet.translate(0, 0.5, 0);
          parts.push(cabinet);
          for (let i = 0; i < 3; i++) {
            const ang = (i * Math.PI * 2) / 3 + Math.PI / 6;
            const leg = new THREE.CylinderGeometry(0.08, 0.13, 1.36, 6);
            leg.rotateZ(Math.cos(ang) * 0.24);
            leg.rotateX(-Math.sin(ang) * 0.24);
            leg.translate(Math.cos(ang) * 0.52, 0.88, Math.sin(ang) * 0.52);
            parts.push(leg);
          }
          const hub = new THREE.CylinderGeometry(0.28, 0.36, 0.36, 10);
          hub.translate(0, 1.5, 0);
          parts.push(hub);
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(tripod);

    const dishGroup = new THREE.Group();
    dishGroup.position.set(0, 1.78, 0);
    g.add(dishGroup);

    const dish = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_radar_dish_v2', () => {
          const pts = [
            new THREE.Vector2(0.01, 0.0),
            new THREE.Vector2(0.32, 0.06),
            new THREE.Vector2(0.64, 0.2),
            new THREE.Vector2(0.88, 0.42),
            new THREE.Vector2(0.82, 0.44),
            new THREE.Vector2(0.58, 0.24),
            new THREE.Vector2(0.28, 0.1),
            new THREE.Vector2(0.01, 0.06),
          ];
          const bowl = new THREE.LatheGeometry(pts, 14);
          bowl.rotateX(-Math.PI * 0.36);
          bowl.scale(1, 1.38, 1);
          bowl.translate(0, 0.34, 0.12);
          const feedRod = new THREE.CylinderGeometry(0.04, 0.05, 0.78, 6);
          feedRod.rotateX(-Math.PI * 0.36);
          feedRod.translate(0, 0.57, -0.23);
          const feedHead = new THREE.SphereGeometry(0.11, 8, 6);
          feedHead.scale(1, 1.25, 1);
          feedHead.translate(0, 0.78, -0.56);
          return mergeGeos([bowl, feedRod, feedHead]);
        }),
        mats.steelLight
      )
    );
    dishGroup.add(dish);

    const dishRim = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_radar_rim_v2', () => {
          const rim = new THREE.TorusGeometry(0.85, 0.048, 6, 16);
          rim.rotateX(Math.PI * 0.14);
          rim.scale(1, 1.38, 1);
          rim.translate(0, 0.59, -0.27);
          return rim;
        }),
        accentMat
      )
    );
    dishGroup.add(dishRim);
    accentMeshes.push(dishRim);

    g.userData.spinPart = dishGroup;
    g.userData.isRadarDish = true;
    return true;
  }

  if (variantItemId === 'rocket_silo') {
    // Authentic native 9x9 (22.5 m x 22.5 m) recessed concrete launch bay, blast doors, lattice gantries, warning strobes & orbital rocket with engine bells
    const bay = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_silo_9x9_bay', () => {
          const parts: THREE.BufferGeometry[] = [];
          const baseSlab = chamferedBox(21.2, 0.72, 21.2, 0.24);
          baseSlab.translate(0, 0.36, 0);
          const wallN = chamferedBox(21.0, 2.8, 3.4, 0.2);
          wallN.translate(0, 1.9, -8.8);
          const wallS = chamferedBox(21.0, 2.8, 3.4, 0.2);
          wallS.translate(0, 1.9, 8.8);
          const wallW = chamferedBox(3.4, 2.8, 14.4, 0.2);
          wallW.translate(-8.8, 1.9, 0);
          const wallE = chamferedBox(3.4, 2.8, 14.4, 0.2);
          wallE.translate(8.8, 1.9, 0);
          parts.push(baseSlab, wallN, wallS, wallW, wallE);
          return mergeGeos(parts);
        }),
        mats.concrete
      )
    );
    g.add(bay);

    const pitVoid = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_silo_9x9_pit', () => {
          const floor = new THREE.BoxGeometry(13.8, 0.24, 13.8);
          floor.translate(0, 0.84, 0);
          return floor;
        }),
        mats.darkVoid
      ),
      false,
      false
    );
    g.add(pitVoid);

    // Retracted heavy blast-door leaves along north/south walls + flame deflector louver grates
    const blastDoors = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_silo_9x9_blastdoors', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sz of [-8.3, 8.3]) {
            const leaf = chamferedBox(12.2, 0.42, 2.4, 0.08);
            leaf.translate(0, 3.55, sz);
            parts.push(leaf);
          }
          for (const sx of [-8.5, 8.5]) {
            for (const sz of [-4.2, 0, 4.2]) {
              const vent = chamferedBox(1.8, 0.36, 2.4, 0.06);
              vent.translate(sx, 3.48, sz);
              parts.push(vent);
            }
          }
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    g.add(blastDoors);

    const hazardRim = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_silo_9x9_hazard', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sz of [-7.35, 7.35]) {
            const strip = new THREE.BoxGeometry(16.2, 0.18, 0.85);
            strip.translate(0, 3.36, sz);
            parts.push(strip);
          }
          for (const sx of [-7.35, 7.35]) {
            const strip = new THREE.BoxGeometry(0.85, 0.18, 13.9);
            strip.translate(sx, 3.36, 0);
            parts.push(strip);
          }
          return mergeGeos(parts);
        }),
        mats.hazardYellow
      )
    );
    g.add(hazardRim);

    // 4 Lattice-braced launch gantry towers + service arms
    const gantries = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_silo_9x9_gantries', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (let i = 0; i < 4; i++) {
            const ang = (i * Math.PI) / 2 + Math.PI / 4;
            const cx = Math.cos(ang) * 8.4;
            const cz = Math.sin(ang) * 8.4;
            const tower = new THREE.BoxGeometry(1.4, 7.2, 1.4);
            tower.translate(cx, 5.8, cz);
            parts.push(tower);
            // Cross-brace struts & mid-platform collar
            const brace = new THREE.BoxGeometry(1.85, 0.35, 1.85);
            brace.translate(cx, 5.2, cz);
            parts.push(brace);
            const arm = new THREE.BoxGeometry(4.2, 0.62, 0.68);
            arm.rotateY(-ang);
            arm.translate(Math.cos(ang) * 5.6, 8.2, Math.sin(ang) * 5.6);
            parts.push(arm);
            const strut = new THREE.BoxGeometry(3.4, 0.28, 0.28);
            strut.rotateZ(0.45);
            strut.rotateY(-ang);
            strut.translate(Math.cos(ang) * 6.5, 7.1, Math.sin(ang) * 6.5);
            parts.push(strut);
          }
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(gantries);

    // 4 Emissive launch warning strobes crowning gantry towers
    const strobes = new THREE.Mesh(
      getCachedGeo('var_silo_9x9_strobes', () => {
        const parts: THREE.BufferGeometry[] = [];
        for (let i = 0; i < 4; i++) {
          const ang = (i * Math.PI) / 2 + Math.PI / 4;
          const orb = new THREE.SphereGeometry(0.42, 8, 6);
          orb.translate(Math.cos(ang) * 8.4, 9.7, Math.sin(ang) * 8.4);
          parts.push(orb);
        }
        return mergeGeos(parts);
      }),
      mats.cyanGlow
    );
    g.add(strobes);

    const rocketGroup = new THREE.Group();
    const rocketBody = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_silo_9x9_rocket_white', () => {
          const stage = new THREE.CylinderGeometry(2.3, 2.75, 7.6, 16);
          stage.translate(0, 4.9, 0);
          return stage;
        }),
        mats.ceramicWhite
      )
    );
    rocketGroup.add(rocketBody);

    // 4 Dark steel rocket engine bells clustered under first stage
    const engineBells = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_silo_9x9_rocket_bells', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (let i = 0; i < 4; i++) {
            const ang = (i * Math.PI) / 2 + Math.PI / 4;
            const bell = new THREE.CylinderGeometry(0.52, 0.92, 1.35, 10);
            bell.translate(Math.cos(ang) * 1.25, 0.72, Math.sin(ang) * 1.25);
            parts.push(bell);
          }
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    rocketGroup.add(engineBells);

    const nosecone = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_silo_9x9_rocket_nose', () => {
          const pts = [
            new THREE.Vector2(2.3, 8.6),
            new THREE.Vector2(2.0, 10.6),
            new THREE.Vector2(1.1, 12.6),
            new THREE.Vector2(0.06, 14.4),
          ];
          const cone = new THREE.LatheGeometry(pts, 16);
          const parts: THREE.BufferGeometry[] = [cone];
          for (let i = 0; i < 4; i++) {
            const ang = (i * Math.PI) / 2;
            const fin = new THREE.BoxGeometry(1.7, 3.2, 0.38);
            fin.rotateY(ang);
            fin.translate(Math.cos(ang) * 3.1, 3.2, Math.sin(ang) * 3.1);
            parts.push(fin);
          }
          return mergeGeos(parts);
        }),
        accentMat
      )
    );
    rocketGroup.add(nosecone);
    g.add(rocketGroup);
    accentMeshes.push(nosecone);
    g.userData.isRocketSilo = true;
    g.userData.siloRocketGroup = rocketGroup;
    return true;
  }

  // =========================================================================
  // 4b. SPACE PLATFORMS & ORBITAL LOGISTICS (Milestone 3)
  // =========================================================================
  if (variantItemId === 'cargo_landing_pad') {
    // 8x8 (20.0 m x 20.0 m) reinforced orbital receiving hub with hazard chevrons, blast louvers & cyan corner beacons
    const padDeck = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_cargo_landing_pad_deck', () => {
          const parts: THREE.BufferGeometry[] = [];
          const base = chamferedBox(18.8, 0.9, 18.8, 0.26);
          base.translate(0, 0.45, 0);
          const apronN = chamferedBox(17.2, 1.3, 2.2, 0.16);
          apronN.translate(0, 1.35, -7.8);
          const apronS = chamferedBox(17.2, 1.3, 2.2, 0.16);
          apronS.translate(0, 1.35, 7.8);
          const apronW = chamferedBox(2.2, 1.3, 13.4, 0.16);
          apronW.translate(-7.8, 1.35, 0);
          const apronE = chamferedBox(2.2, 1.3, 13.4, 0.16);
          apronE.translate(7.8, 1.35, 0);
          parts.push(base, apronN, apronS, apronW, apronE);
          return mergeGeos(parts);
        }),
        mats.concrete
      )
    );
    g.add(padDeck);

    const dropWell = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_cargo_landing_pad_well', () => {
          const parts: THREE.BufferGeometry[] = [];
          const ring = new THREE.CylinderGeometry(5.6, 6.2, 0.52, 8);
          ring.rotateY(Math.PI / 8);
          ring.translate(0, 1.15, 0);
          const doorL = chamferedBox(4.2, 0.44, 7.4, 0.12);
          doorL.translate(-2.4, 1.48, 0);
          const doorR = chamferedBox(4.2, 0.44, 7.4, 0.12);
          doorR.translate(2.4, 1.48, 0);
          // Blast louver grates along aprons
          for (const sz of [-7.8, 7.8]) {
            for (const sx of [-4.2, 0, 4.2]) {
              const louver = new THREE.BoxGeometry(2.4, 0.2, 1.2);
              louver.translate(sx, 2.06, sz);
              parts.push(louver);
            }
          }
          parts.push(ring, doorL, doorR);
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(dropWell);

    // Bold hazard-yellow landing target chevrons & octagonal landing halo
    const chevrons = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_cargo_landing_pad_chevrons', () => {
          const parts: THREE.BufferGeometry[] = [];
          const halo = new THREE.TorusGeometry(6.15, 0.24, 6, 8);
          halo.rotateX(Math.PI * 0.5);
          halo.rotateY(Math.PI / 8);
          halo.translate(0, 1.05, 0);
          parts.push(halo);
          // Bold H-target stripes on blast doors
          const barL = new THREE.BoxGeometry(0.55, 0.12, 4.8);
          barL.translate(-2.2, 1.74, 0);
          const barR = new THREE.BoxGeometry(0.55, 0.12, 4.8);
          barR.translate(2.2, 1.74, 0);
          const barCross = new THREE.BoxGeometry(4.4, 0.12, 0.6);
          barCross.translate(0, 1.74, 0);
          parts.push(barL, barR, barCross);
          return mergeGeos(parts);
        }),
        mats.hazardYellow
      )
    );
    g.add(chevrons);

    const beaconMasts = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_cargo_landing_pad_masts', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-7.6, 7.6]) {
            for (const sz of [-7.6, 7.6]) {
              const mast = new THREE.CylinderGeometry(0.42, 0.56, 3.6, 8);
              mast.translate(sx, 2.7, sz);
              parts.push(mast);
            }
          }
          return mergeGeos(parts);
        }),
        accentMat
      )
    );
    g.add(beaconMasts);
    accentMeshes.push(beaconMasts);

    const beaconLamps = new THREE.Mesh(
      getCachedGeo('var_cargo_landing_pad_lamps', () => {
        const parts: THREE.BufferGeometry[] = [];
        for (const sx of [-7.6, 7.6]) {
          for (const sz of [-7.6, 7.6]) {
            const lamp = new THREE.SphereGeometry(0.58, 10, 8);
            lamp.translate(sx, 4.65, sz);
            parts.push(lamp);
          }
        }
        return mergeGeos(parts);
      }),
      mats.cyanGlow
    );
    g.add(beaconLamps);
    return true;
  }

  if (variantItemId === 'cargo_bay') {
    // 4x4 (10.0 m x 10.0 m) pressurized cargo vault with recessed hatches, hazard couplers, roof ribs, copper latches & cyan lock LEDs
    const hull = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_cargo_bay_hull', () => {
          const parts: THREE.BufferGeometry[] = [];
          const base = chamferedBox(9.2, 2.15, 9.2, 0.22);
          base.translate(0, 1.08, 0);
          // Structural roof stiffening ribs
          for (const sz of [-3.4, 3.4]) {
            const rib = chamferedBox(8.6, 0.26, 0.52, 0.05);
            rib.translate(0, 2.25, sz);
            parts.push(rib);
          }
          const centerSpine = chamferedBox(0.58, 0.26, 7.4, 0.05);
          centerSpine.translate(0, 2.25, 0);
          parts.push(centerSpine);
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    g.add(hull);

    // Hazard-yellow side docking collar flanges
    const couplers = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_cargo_bay_couplers', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const side of [-1, 1]) {
            const flangeX = chamferedBox(0.54, 1.35, 4.6, 0.06);
            flangeX.translate(side * 4.5, 1.08, 0);
            const flangeZ = chamferedBox(4.6, 1.35, 0.54, 0.06);
            flangeZ.translate(0, 1.08, side * 4.5);
            parts.push(flangeX, flangeZ);
          }
          return mergeGeos(parts);
        }),
        mats.hazardYellow
      )
    );
    g.add(couplers);

    // Twin recessed dark drop-pod hatch wells + outer frames
    const hatchWells = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_cargo_bay_wells', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-2.25, 2.25]) {
            const rim = new THREE.TorusGeometry(1.75, 0.22, 8, 16);
            rim.rotateX(Math.PI * 0.5);
            rim.translate(sx, 2.24, 0);
            const recess = new THREE.CylinderGeometry(1.52, 1.52, 0.14, 12);
            recess.translate(sx, 2.18, 0);
            parts.push(rim, recess);
          }
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(hatchWells);

    // Accent hatch covers + copper locking latches
    const hatches = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_cargo_bay_hatches', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-2.25, 2.25]) {
            const lid = new THREE.CylinderGeometry(1.25, 1.35, 0.24, 10);
            lid.translate(sx, 2.34, 0);
            parts.push(lid);
          }
          return mergeGeos(parts);
        }),
        accentMat
      )
    );
    g.add(hatches);
    accentMeshes.push(hatches);

    const latches = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_cargo_bay_latches', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-2.25, 2.25]) {
            for (const sz of [-1.82, 1.82]) {
              const clamp = chamferedBox(0.68, 0.26, 0.34, 0.04);
              clamp.translate(sx, 2.32, sz);
              parts.push(clamp);
            }
          }
          return mergeGeos(parts);
        }),
        mats.copper
      )
    );
    g.add(latches);

    // 4 Cyan pressurization lock LEDs at roof corners
    const lockLeds = new THREE.Mesh(
      getCachedGeo('var_cargo_bay_leds', () => {
        const parts: THREE.BufferGeometry[] = [];
        for (const sx of [-3.7, 3.7]) {
          for (const sz of [-3.7, 3.7]) {
            const led = new THREE.SphereGeometry(0.24, 8, 6);
            led.translate(sx, 2.32, sz);
            parts.push(led);
          }
        }
        return mergeGeos(parts);
      }),
      mats.cyanGlow
    );
    g.add(lockLeds);
    return true;
  }

  if (variantItemId === 'landing_pad_unloading_bay') {
    // 4x5 (10.0 m x 12.5 m) directional unloading bay with 3 recessed chute mouths, hazard lintels, rollers & steelLight housing ribs
    const body = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_unloading_bay_body', () => {
          const parts: THREE.BufferGeometry[] = [];
          const vault = chamferedBox(9.2, 2.3, 8.6, 0.22);
          vault.translate(0, 1.15, 1.45);
          const chuteDeck = chamferedBox(8.6, 0.52, 3.4, 0.12);
          chuteDeck.translate(0, 0.26, -4.1);
          // 4 chute dividing piers creating 3 recessed conveyor mouths
          for (const sx of [-3.7, -1.24, 1.24, 3.7]) {
            const pier = chamferedBox(0.56, 1.65, 3.2, 0.06);
            pier.translate(sx, 1.18, -4.1);
            parts.push(pier);
          }
          parts.push(vault, chuteDeck);
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(body);

    // Steel-light housing ribs + conveyor roller cylinders inside each chute mouth
    const rollersAndRibs = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_unloading_bay_rollers', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-2.46, 0, 2.46]) {
            for (const sz of [-3.1, -3.95, -4.8]) {
              const roller = new THREE.CylinderGeometry(0.2, 0.2, 1.85, 8);
              roller.rotateZ(Math.PI * 0.5);
              roller.translate(sx, 0.65, sz);
              parts.push(roller);
            }
          }
          // Vertical armor stiffening ribs along roof & sides of vault
          for (const sx of [-3.2, 0, 3.2]) {
            const rib = chamferedBox(0.5, 0.28, 7.6, 0.05);
            rib.translate(sx, 2.4, 1.45);
            parts.push(rib);
          }
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    g.add(rollersAndRibs);

    // Hazard-yellow overhead chute lintel bar framing all 3 mouths
    const lintel = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_unloading_bay_lintel', () => {
          const beam = chamferedBox(8.2, 0.36, 0.85, 0.06);
          beam.translate(0, 2.02, -5.25);
          return beam;
        }),
        mats.hazardYellow
      )
    );
    g.add(lintel);

    const conveyorChutes = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_unloading_bay_chutes', () => {
          const parts: THREE.BufferGeometry[] = [];
          const roofStripe = chamferedBox(7.8, 0.28, 1.8, 0.05);
          roofStripe.translate(0, 2.44, 1.45);
          parts.push(roofStripe);
          for (const sx of [-2.46, 0, 2.46]) {
            const hood = chamferedBox(1.85, 0.24, 2.2, 0.04);
            hood.translate(sx, 1.98, -3.9);
            parts.push(hood);
          }
          return mergeGeos(parts);
        }),
        accentMat
      )
    );
    g.add(conveyorChutes);
    accentMeshes.push(conveyorChutes);
    return true;
  }

  if (variantItemId === 'space_platform_hub') {
    // 8x8 (20.0 m x 20.0 m) orbital command hub with translucent labGlass dome, spinning cyan orbital core, gold radiator fins, hazard docking rims & cyan corner beacons
    const core = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_space_hub_core', () => {
          const parts: THREE.BufferGeometry[] = [];
          const deck = chamferedBox(19.0, 1.6, 19.0, 0.3);
          deck.translate(0, 0.8, 0);
          const citadel = new THREE.CylinderGeometry(6.8, 8.2, 2.6, 8);
          citadel.rotateY(Math.PI / 8);
          citadel.translate(0, 2.8, 0);
          parts.push(deck, citadel);
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    g.add(core);

    // Hazard-yellow cardinal docking collars + copper dome collar
    const dockingRims = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_space_hub_dockrims', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const side of [-1, 1]) {
            const rimX = chamferedBox(0.75, 0.85, 5.4, 0.08);
            rimX.translate(side * 9.3, 1.15, 0);
            const rimZ = chamferedBox(5.4, 0.85, 0.75, 0.08);
            rimZ.translate(0, 1.15, side * 9.3);
            parts.push(rimX, rimZ);
          }
          return mergeGeos(parts);
        }),
        mats.hazardYellow
      )
    );
    g.add(dockingRims);

    // Gold/brass thermal radiator fins radiating from the octagonal citadel
    const radiators = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_space_hub_radiators', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (let i = 0; i < 4; i++) {
            const ang = (i * Math.PI) / 2;
            const fin = chamferedBox(3.4, 0.16, 2.8, 0.04);
            fin.rotateY(ang);
            fin.translate(Math.cos(ang) * 7.6, 2.85, Math.sin(ang) * 7.6);
            parts.push(fin);
          }
          const collar = new THREE.TorusGeometry(4.35, 0.28, 8, 22);
          collar.rotateX(Math.PI * 0.5);
          collar.translate(0, 4.12, 0);
          parts.push(collar);
          return mergeGeos(parts);
        }),
        mats.brass
      )
    );
    g.add(radiators);

    const pylons = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_space_hub_pylons', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (let i = 0; i < 4; i++) {
            const ang = (i * Math.PI) / 2 + Math.PI / 4;
            const pylon = new THREE.BoxGeometry(1.5, 5.2, 1.5);
            pylon.translate(Math.cos(ang) * 7.8, 3.4, Math.sin(ang) * 7.8);
            const dish = new THREE.CylinderGeometry(1.4, 0.5, 0.6, 10);
            dish.translate(Math.cos(ang) * 7.8, 6.2, Math.sin(ang) * 7.8);
            parts.push(pylon, dish);
          }
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(pylons);

    // 4 Glowing cyan corner navigation beacons crowning the antenna pylons
    const cornerBeacons = new THREE.Mesh(
      getCachedGeo('var_space_hub_beacons', () => {
        const parts: THREE.BufferGeometry[] = [];
        for (let i = 0; i < 4; i++) {
          const ang = (i * Math.PI) / 2 + Math.PI / 4;
          const orb = new THREE.SphereGeometry(0.52, 10, 8);
          orb.translate(Math.cos(ang) * 7.8, 6.9, Math.sin(ang) * 7.8);
          parts.push(orb);
        }
        return mergeGeos(parts);
      }),
      mats.cyanGlow
    );
    g.add(cornerBeacons);

    // Spinning glowing cyan orbital core inside translucent command dome
    const orbitalCore = new THREE.Group();
    orbitalCore.position.set(0, 5.25, 0);
    const coreCrystal = new THREE.Mesh(
      getCachedGeo('var_space_hub_orbital_core', () => new THREE.OctahedronGeometry(1.65, 1)),
      mats.cyanGlow
    );
    orbitalCore.add(coreCrystal);
    const coreRing = new THREE.Mesh(
      getCachedGeo('var_space_hub_orbital_ring', () => {
        const r = new THREE.TorusGeometry(2.55, 0.18, 8, 22);
        r.rotateX(0.45);
        return r;
      }),
      mats.copper
    );
    orbitalCore.add(coreRing);
    g.add(orbitalCore);
    g.userData.spinPart = orbitalCore;
    g.userData.spinSpeed = 1.6;

    // Translucent labGlass command dome enclosing the glowing orbital core
    const sensorDome = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_space_hub_dome', () => {
          const dome = new THREE.SphereGeometry(4.2, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55);
          dome.translate(0, 4.05, 0);
          return dome;
        }),
        mats.labGlass
      )
    );
    g.add(sensorDome);

    // Accent command crest collar so factory tinting applies cleanly
    const crestRing = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_space_hub_crest', () => {
          const ring = new THREE.CylinderGeometry(7.2, 7.6, 0.45, 8);
          ring.rotateY(Math.PI / 8);
          ring.translate(0, 1.72, 0);
          return ring;
        }),
        accentMat
      )
    );
    g.add(crestRing);
    accentMeshes.push(crestRing);
    return true;
  }

  if (variantItemId === 'asteroid_collector') {
    // 3x3 (7.5 m x 7.5 m) armored orbital grappler with recessed intake bay, cyan optical sensor & sweeping twin claw turret
    const chassis = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_asteroid_collector_chassis', () => {
          const parts: THREE.BufferGeometry[] = [];
          const base = chamferedBox(6.8, 1.15, 6.8, 0.18);
          base.translate(0, 0.58, 0);
          const turretBase = new THREE.CylinderGeometry(2.15, 2.55, 0.95, 12);
          turretBase.translate(0, 1.55, 0.35);
          parts.push(base, turretBase);
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(chassis);

    // Steel-light side armor cowlings & recessed dark ore intake hopper bay
    const armor = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_asteroid_collector_armor', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-2.45, 2.45]) {
            const guard = chamferedBox(1.35, 1.25, 5.4, 0.12);
            guard.translate(sx, 1.48, 0.25);
            parts.push(guard);
          }
          const hopperBack = chamferedBox(3.6, 1.15, 1.4, 0.1);
          hopperBack.translate(0, 1.45, 2.25);
          parts.push(hopperBack);
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    g.add(armor);
    const intakePit = new THREE.Mesh(
      getCachedGeo('var_asteroid_collector_pit', () => {
        const pit = new THREE.BoxGeometry(3.2, 0.18, 2.5);
        pit.translate(0, 1.22, -1.65);
        return pit;
      }),
      mats.darkVoid
    );
    g.add(intakePit);

    // Sweeping articulated twin claw turret (animated via isSentryTurret)
    const turret = new THREE.Group();
    turret.position.set(0, 2.05, 0.35);
    const turretCap = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_asteroid_collector_cap', () => {
          const cap = new THREE.CylinderGeometry(1.72, 1.95, 0.92, 12);
          cap.translate(0, 0.45, 0);
          return cap;
        }),
        mats.steelLight
      )
    );
    turret.add(turretCap);
    // Glowing cyan optical targeting eye
    const eye = new THREE.Mesh(
      getCachedGeo('var_asteroid_collector_eye', () => new THREE.SphereGeometry(0.45, 10, 8)),
      mats.cyanGlow
    );
    eye.position.set(0, 0.58, -1.55);
    turret.add(eye);

    const arms = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_asteroid_collector_arms', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const side of [-1, 1]) {
            const shoulder = new THREE.CylinderGeometry(0.36, 0.36, 0.72, 8);
            shoulder.rotateZ(Math.PI * 0.5);
            shoulder.translate(side * 1.85, 0.52, -0.35);
            const upperBoom = chamferedBox(0.56, 0.56, 2.35, 0.06);
            upperBoom.rotateY(side * -0.14);
            upperBoom.translate(side * 2.02, 0.58, -1.48);
            const knuckle = new THREE.CylinderGeometry(0.3, 0.3, 0.62, 8);
            knuckle.translate(side * 2.18, 0.55, -2.55);
            const pincer = chamferedBox(0.95, 0.42, 0.92, 0.05);
            pincer.rotateY(side * 0.38);
            pincer.translate(side * 1.65, 0.52, -3.12);
            parts.push(shoulder, upperBoom, knuckle, pincer);
          }
          return mergeGeos(parts);
        }),
        accentMat
      )
    );
    turret.add(arms);
    accentMeshes.push(arms);
    g.add(turret);
    g.userData.turret = turret;
    g.userData.isSentryTurret = true;
    return true;
  }

  if (variantItemId === 'crusher') {
    // 2x3 (5.0 m x 7.5 m) industrial orbital jaw crusher with hazard chute rim, copper gearbox & counter-rotating toothed drums
    const frame = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_crusher_frame', () => {
          const parts: THREE.BufferGeometry[] = [];
          const plinth = chamferedBox(4.5, 1.35, 6.8, 0.16);
          plinth.translate(0, 0.68, 0);
          const sideL = chamferedBox(0.78, 2.35, 6.0, 0.1);
          sideL.translate(-1.82, 2.25, 0);
          const sideR = chamferedBox(0.78, 2.35, 6.0, 0.1);
          sideR.translate(1.82, 2.25, 0);
          const endN = chamferedBox(3.1, 1.75, 0.68, 0.08);
          endN.translate(0, 2.0, -2.75);
          const endS = chamferedBox(3.1, 1.75, 0.68, 0.08);
          endS.translate(0, 2.0, 2.75);
          parts.push(plinth, sideL, sideR, endN, endS);
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(frame);

    // Recessed dark crushing pit + hazard-yellow chute rim + side copper drive gearbox
    const pit = new THREE.Mesh(
      getCachedGeo('var_crusher_pit', () => {
        const p = new THREE.BoxGeometry(2.85, 0.16, 4.7);
        p.translate(0, 1.4, 0);
        return p;
      }),
      mats.darkVoid
    );
    g.add(pit);
    const hazardChute = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_crusher_hazard', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-1.82, 1.82]) {
            const bar = chamferedBox(0.45, 0.24, 5.8, 0.04);
            bar.translate(sx, 3.52, 0);
            parts.push(bar);
          }
          for (const sz of [-2.75, 2.75]) {
            const bar = chamferedBox(3.4, 0.24, 0.45, 0.04);
            bar.translate(0, 3.0, sz);
            parts.push(bar);
          }
          return mergeGeos(parts);
        }),
        mats.hazardYellow
      )
    );
    g.add(hazardChute);
    const gearbox = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_crusher_gearbox', () => {
          const box = chamferedBox(0.55, 1.45, 2.8, 0.06);
          box.translate(2.18, 2.2, 0);
          return box;
        }),
        mats.copper
      )
    );
    g.add(gearbox);

    // Twin fluted/toothed counter-rotating crusher drums (rotated around X via gearA/gearB + gearAxisX)
    const toothedDrumGeo = getCachedGeo('var_crusher_toothed_drum', () => {
      const parts: THREE.BufferGeometry[] = [];
      const core = new THREE.CylinderGeometry(0.76, 0.76, 2.75, 12);
      core.rotateZ(Math.PI * 0.5);
      parts.push(core);
      for (let t = 0; t < 6; t++) {
        const a = (t * Math.PI) / 3;
        const bar = new THREE.BoxGeometry(2.68, 0.28, 0.28);
        bar.rotateX(a);
        bar.translate(0, Math.cos(a) * 0.82, Math.sin(a) * 0.82);
        parts.push(bar);
      }
      return mergeGeos(parts);
    });
    const drumA = addCastReceive(new THREE.Mesh(toothedDrumGeo, accentMat));
    drumA.position.set(0, 2.38, -1.12);
    g.add(drumA);
    const drumB = addCastReceive(new THREE.Mesh(toothedDrumGeo, accentMat));
    drumB.position.set(0, 2.38, 1.12);
    drumB.rotation.x = Math.PI / 6;
    g.add(drumB);
    accentMeshes.push(drumA, drumB);
    g.userData.gearA = drumA;
    g.userData.gearB = drumB;
    g.userData.gearAxisX = true;
    return true;
  }

  if (variantItemId === 'thruster') {
    // 4x5 (10.0 m x 12.5 m) dual-propellant aft space thruster: crimson fuel tank (L), azure oxidizer tank (R), dark ribbed bell & pulsing plasma exhaust plume
    const manifold = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_thruster_manifold', () => {
          const parts: THREE.BufferGeometry[] = [];
          const deck = chamferedBox(9.0, 1.45, 7.2, 0.2);
          deck.translate(0, 0.725, -2.15);
          const injector = chamferedBox(4.4, 2.1, 2.4, 0.14);
          injector.translate(0, 1.95, 0.65);
          parts.push(deck, injector);
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    g.add(manifold);

    // Left tank: Crimson thruster fuel (`accentMat`, tintHex = 0xef4444)
    const fuelTankL = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_thruster_tank_l', () => {
          const tank = new THREE.CylinderGeometry(1.55, 1.55, 6.0, 14);
          tank.rotateX(Math.PI / 2);
          tank.translate(-2.45, 2.48, -2.25);
          return tank;
        }),
        accentMat
      )
    );
    g.add(fuelTankL);
    accentMeshes.push(fuelTankL);

    // Right tank: Azure thruster oxidizer (`mats.solarBlue`)
    const oxTankR = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_thruster_tank_r', () => {
          const tank = new THREE.CylinderGeometry(1.55, 1.55, 6.0, 14);
          tank.rotateX(Math.PI / 2);
          tank.translate(2.45, 2.48, -2.25);
          return tank;
        }),
        mats.solarBlue
      )
    );
    g.add(oxTankR);

    // Copper propellant feed pipes & nozzle cooling rings
    const feedPipes = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_thruster_pipes', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-2.45, 2.45]) {
            const bandA = new THREE.TorusGeometry(1.62, 0.12, 6, 16);
            bandA.translate(sx, 2.48, -3.9);
            const bandB = new THREE.TorusGeometry(1.62, 0.12, 6, 16);
            bandB.translate(sx, 2.48, -0.6);
            parts.push(bandA, bandB);
          }
          for (const sz of [2.4, 3.4, 4.4]) {
            const r = 1.68 + (sz - 1.5) * 0.361;
            const ring = new THREE.TorusGeometry(r, 0.14, 7, 18);
            ring.translate(0, 1.88, sz);
            parts.push(ring);
          }
          return mergeGeos(parts);
        }),
        mats.copper
      )
    );
    g.add(feedPipes);

    // Dark heat-shielded ribbed titanium nozzle bell (narrow 1.65 m throat at +1.5 m -> wide 2.95 m exhaust at +5.1 m)
    const nozzle = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_thruster_nozzle_v2', () => {
          const bell = new THREE.CylinderGeometry(2.95, 1.65, 3.6, 16, 1, false);
          bell.rotateX(Math.PI / 2);
          bell.translate(0, 1.88, 3.3);
          return bell;
        }),
        mats.steelDark
      )
    );
    g.add(nozzle);

    // Glowing plasma throat + pulsing aft exhaust plume (kept strictly inside 5-tile Z footprint!)
    const plume = new THREE.Mesh(
      getCachedGeo('var_thruster_plume', () => {
        const cone = new THREE.ConeGeometry(2.15, 2.0, 14);
        cone.rotateX(Math.PI * 0.5);
        cone.translate(0, 0, 1.0);
        return cone;
      }),
      mats.cyanGlow
    );
    plume.position.set(0, 1.88, 4.15);
    g.add(plume);
    g.userData.thrusterPlume = plume;
    g.userData.thrusterPlumeAxisZ = true;
    return true;
  }

  // =========================================================================
  // 5. DISTINCT FURNACE TIERS (stone_furnace, steel_furnace, electric_furnace)
  // =========================================================================
  if (variantItemId === 'stone_furnace') {
    const kiln = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_stone_furn_kiln', () => {
          const pts = [
            new THREE.Vector2(0.01, 0.22),
            new THREE.Vector2(0.98, 0.22),
            new THREE.Vector2(0.92, 0.78),
            new THREE.Vector2(0.76, 1.28),
            new THREE.Vector2(0.44, 1.66),
            new THREE.Vector2(0.36, 2.18),
            new THREE.Vector2(0.42, 2.28),
            new THREE.Vector2(0.01, 2.28),
          ];
          return new THREE.LatheGeometry(pts, 8);
        }),
        mats.brick
      )
    );
    g.add(kiln);

    const bands = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_stone_furn_bands', () => {
          const b1 = new THREE.TorusGeometry(0.93, 0.048, 6, 12);
          b1.rotateX(Math.PI * 0.5);
          b1.translate(0, 0.62, 0);
          const b2 = new THREE.TorusGeometry(0.76, 0.04, 6, 12);
          b2.rotateX(Math.PI * 0.5);
          b2.translate(0, 1.24, 0);
          const arch = new THREE.TorusGeometry(0.38, 0.07, 6, 10, Math.PI);
          arch.translate(0, 0.66, -0.88);
          // Chimney grate bars spanning top opening
          const grateA = new THREE.BoxGeometry(0.56, 0.06, 0.06);
          grateA.translate(0, 2.31, 0);
          const grateB = new THREE.BoxGeometry(0.06, 0.06, 0.56);
          grateB.translate(0, 2.31, 0);
          return mergeGeos([b1, b2, arch, grateA, grateB]);
        }),
        mats.steelDark
      )
    );
    g.add(bands);

    const hearth = new THREE.Mesh(
      getCachedGeo('var_furn_hearth', () => {
        const front = new THREE.BoxGeometry(0.68, 0.52, 0.18);
        front.translate(0, 0.5, -0.86);
        // Glowing chimney ember vent disc visible from top-down camera!
        const topGlow = new THREE.CylinderGeometry(0.3, 0.3, 0.08, 8);
        topGlow.translate(0, 2.27, 0);
        return mergeGeos([front, topGlow]);
      }),
      mats.furnaceHearthIdle
    );
    g.add(hearth);
    g.userData.hearthMesh = hearth;
    return true;
  }

  if (variantItemId === 'steel_furnace') {
    const baseAndStacks = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_steel_furn_base', () => {
          const parts: THREE.BufferGeometry[] = [];
          const body = chamferedBox(1.78, 0.88, 1.7, 0.14);
          body.translate(0, 0.68, 0);
          parts.push(body);
          // Dual angled exhaust cowls with flared caps
          for (const sx of [-0.46, 0.46]) {
            const stack = new THREE.CylinderGeometry(0.18, 0.24, 1.02, 8);
            stack.translate(sx, 2.02, 0.26);
            parts.push(stack);
            const lip = new THREE.CylinderGeometry(0.24, 0.19, 0.12, 8);
            lip.translate(sx, 2.54, 0.26);
            parts.push(lip);
          }
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(baseAndStacks);

    const plating = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_steel_furn_plating', () => {
          // Bright steelLight upper sloped hood + front visor + side ducts for crisp industrial contrast
          const slopedTop = chamferedBox(1.48, 0.52, 1.42, 0.16);
          slopedTop.translate(0, 1.38, 0.02);
          const visor = chamferedBox(1.26, 0.24, 0.26, 0.04);
          visor.translate(0, 1.14, -0.86);
          const ductL = new THREE.BoxGeometry(0.18, 0.88, 0.98);
          ductL.translate(-0.94, 0.74, 0);
          const ductR = new THREE.BoxGeometry(0.18, 0.88, 0.98);
          ductR.translate(0.94, 0.74, 0);
          return mergeGeos([slopedTop, visor, ductL, ductR]);
        }),
        mats.steelLight
      )
    );
    g.add(plating);

    const copperBaffles = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_steel_furn_brass', () => {
          const parts: THREE.BufferGeometry[] = [];
          const cap = new THREE.CylinderGeometry(0.28, 0.34, 0.2, 8);
          cap.translate(0, 1.74, -0.2);
          parts.push(cap);
          // Side copper heat-exchanger baffles
          for (const sx of [-0.98, 0.98]) {
            for (const fz of [-0.28, 0, 0.28]) {
              const baffle = new THREE.BoxGeometry(0.12, 0.62, 0.1);
              baffle.translate(sx, 0.76, fz);
              parts.push(baffle);
            }
          }
          return mergeGeos(parts);
        }),
        mats.copper
      )
    );
    g.add(copperBaffles);

    const hearth = new THREE.Mesh(
      getCachedGeo('var_steel_furn_hearth', () => {
        const front = new THREE.BoxGeometry(0.96, 0.56, 0.16);
        front.translate(0, 0.62, -0.86);
        // Overhead glowing ember slit visible from top-down camera!
        const topSlit = new THREE.BoxGeometry(0.84, 0.1, 0.24);
        topSlit.translate(0, 1.66, -0.46);
        return mergeGeos([front, topSlit]);
      }),
      mats.furnaceHearthIdle
    );
    g.add(hearth);
    g.userData.hearthMesh = hearth;
    return true;
  }

  if (variantItemId === 'electric_furnace') {
    const chassis = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_elec_furn_chassis', () => {
          const parts: THREE.BufferGeometry[] = [];
          const hull = chamferedBox(1.88, 0.96, 1.8, 0.12);
          hull.translate(0, 0.72, 0);
          parts.push(hull);
          // Side radiator fins
          for (const sx of [-0.96, 0.96]) {
            for (const fz of [-0.48, 0, 0.48]) {
              const fin = new THREE.BoxGeometry(0.14, 0.72, 0.16);
              fin.translate(sx, 0.74, fz);
              parts.push(fin);
            }
          }
          // Front output chute apron indicating eject direction (-Z)
          const chuteDeck = new THREE.BoxGeometry(0.96, 0.14, 0.34);
          chuteDeck.translate(0, 0.36, -1.04);
          parts.push(chuteDeck);
          for (const sx of [-0.44, 0.44]) {
            const lip = new THREE.BoxGeometry(0.1, 0.24, 0.3);
            lip.translate(sx, 0.44, -1.02);
            parts.push(lip);
          }
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    g.add(chassis);

    const coils = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_elec_furn_coils', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-0.52, 0.52]) {
            const col = new THREE.CylinderGeometry(0.24, 0.28, 0.56, 10);
            col.translate(sx, 1.44, 0.12);
            parts.push(col);
            const ring = new THREE.TorusGeometry(0.32, 0.055, 6, 14);
            ring.rotateX(Math.PI * 0.5);
            ring.translate(sx, 1.38, 0.12);
            parts.push(ring);
          }
          // Overhead copper induction busbar linking twin coils
          const bus = new THREE.CylinderGeometry(0.06, 0.06, 1.06, 8);
          bus.rotateZ(Math.PI * 0.5);
          bus.translate(0, 1.62, 0.12);
          parts.push(bus);
          return mergeGeos(parts);
        }),
        mats.copper
      )
    );
    g.add(coils);

    const inductionGlow = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_elec_furn_glow', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-0.52, 0.52]) {
            const lowerRing = new THREE.TorusGeometry(0.31, 0.05, 6, 14);
            lowerRing.rotateX(Math.PI * 0.5);
            lowerRing.translate(sx, 1.5, 0.12);
            const topRing = new THREE.TorusGeometry(0.28, 0.055, 6, 14);
            topRing.rotateX(Math.PI * 0.5);
            topRing.translate(sx, 1.72, 0.12);
            parts.push(lowerRing, topRing);
          }
          // Glowing central top crucible induction window
          const windowDisc = new THREE.CylinderGeometry(0.24, 0.24, 0.08, 12);
          windowDisc.translate(0, 1.24, -0.34);
          parts.push(windowDisc);
          return mergeGeos(parts);
        }),
        mats.cyanGlow
      ),
      false,
      false
    );
    g.add(inductionGlow);

    const hearth = new THREE.Mesh(
      getCachedGeo('var_elec_furn_hearth', () => new THREE.BoxGeometry(0.92, 0.44, 0.16)),
      mats.furnaceHearthIdle
    );
    hearth.position.set(0, 0.68, -0.92);
    g.add(hearth);
    g.userData.hearthMesh = hearth;
    return true;
  }

  // =========================================================================
  // 6. FLUIDS & CHEMICAL PROCESSING (pipe, pipe_to_ground, pump, oil_refinery, chemical_plant)
  // =========================================================================
  if (variantItemId === 'pipe') {
    const conduit = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_pipe_body', () => {
          const parts: THREE.BufferGeometry[] = [];
          const tube = new THREE.CylinderGeometry(0.34, 0.34, CAPYTORIO_TILE_SIZE + 0.04, 12);
          tube.rotateX(Math.PI * 0.5);
          tube.translate(0, 0.54, 0);
          parts.push(tube);
          // Center and end bolted flanges
          for (const fz of [-1.08, 0, 1.08]) {
            const flange = new THREE.CylinderGeometry(0.46, 0.46, 0.14, 12);
            flange.rotateX(Math.PI * 0.5);
            flange.translate(0, 0.54, fz);
            parts.push(flange);
          }
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    g.add(conduit);

    const cradle = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_pipe_cradle', () => {
          const foot = chamferedBox(1.06, 0.24, 0.56, 0.04);
          foot.translate(0, 0.12, 0);
          return foot;
        }),
        mats.steelDark
      )
    );
    g.add(cradle);

    const copperBand = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_pipe_band', () => {
          const band = new THREE.TorusGeometry(0.38, 0.048, 6, 14);
          band.translate(0, 0.54, 0);
          return band;
        }),
        mats.copper
      )
    );
    g.add(copperBand);
    return true;
  }

  if (variantItemId === 'pipe_to_ground') {
    const collar = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_ug_pipe_collar', () => {
          const pad = new THREE.CylinderGeometry(0.68, 0.78, 0.22, 12);
          pad.translate(0, 0.11, -0.24);
          return pad;
        }),
        mats.steelDark
      )
    );
    g.add(collar);

    const elbow = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_ug_pipe_elbow', () => {
          const curve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(0, 0.08, -0.24),
            new THREE.Vector3(0, 0.52, -0.22),
            new THREE.Vector3(0, 0.54, 0.32),
            new THREE.Vector3(0, 0.54, 0.85),
            new THREE.Vector3(0, 0.54, 1.27),
          ]);
          const tube = new THREE.TubeGeometry(curve, 16, 0.32, 10, false);
          const endFlange = new THREE.CylinderGeometry(0.45, 0.45, 0.14, 12);
          endFlange.rotateX(Math.PI * 0.5);
          endFlange.translate(0, 0.54, 1.18);
          return mergeGeos([tube, endFlange]);
        }),
        mats.steelLight
      )
    );
    g.add(elbow);

    const hazardRing = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_ug_pipe_hazard_v2', () => {
          const ring = new THREE.TorusGeometry(0.54, 0.06, 6, 14);
          ring.rotateX(Math.PI * 0.5);
          ring.translate(0, 0.24, -0.24);
          // Raised directional flow chevron atop elbow showing above-ground connection direction (+Z)
          const head = new THREE.ConeGeometry(0.2, 0.34, 3);
          head.scale(1.0, 1.0, 0.25);
          head.rotateX(Math.PI * 0.5);
          head.translate(0, 0.89, 0.58);
          const shaft = new THREE.BoxGeometry(0.11, 0.05, 0.28);
          shaft.translate(0, 0.89, 0.28);
          return mergeGeos([ring, head, shaft]);
        }),
        mats.hazardYellow
      )
    );
    g.add(hazardRing);
    return true;
  }

  if (variantItemId === 'pump') {
    // Native 1x2 tile inline directional pump (2.5m wide X by 5.0m long Z) with enclosed volute collar & flow chevron
    const body = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_inline_pump_body_1x2_v2', () => {
          const parts: THREE.BufferGeometry[] = [];
          const foot = chamferedBox(1.75, 0.22, 4.45, 0.08);
          foot.translate(0, 0.11, 0);
          const motor = new THREE.CylinderGeometry(0.58, 0.58, 2.8, 12);
          motor.rotateX(Math.PI * 0.5);
          motor.translate(0, 0.68, 0);
          // Enclosed cast-iron centrifugal volute scroll housing around mid-body
          const volute = new THREE.CylinderGeometry(0.74, 0.78, 0.92, 14);
          volute.translate(0, 0.72, 0.2);
          const endA = new THREE.CylinderGeometry(0.46, 0.46, 0.22, 12);
          endA.rotateX(Math.PI * 0.5);
          endA.translate(0, 0.54, -2.38);
          const endB = new THREE.CylinderGeometry(0.46, 0.46, 0.22, 12);
          endB.rotateX(Math.PI * 0.5);
          endB.translate(0, 0.54, 2.38);
          const pipeCore = new THREE.CylinderGeometry(0.34, 0.34, CAPYTORIO_TILE_SIZE * 2, 10);
          pipeCore.rotateX(Math.PI * 0.5);
          pipeCore.translate(0, 0.54, 0);
          parts.push(foot, motor, volute, endA, endB, pipeCore);
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(body);

    const flowBand = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_inline_pump_flow_1x2', () => {
          const band = new THREE.CylinderGeometry(0.62, 0.62, 0.52, 12);
          band.rotateX(Math.PI * 0.5);
          band.translate(0, 0.68, -0.55);
          return band;
        }),
        mats.cyanGlow
      ),
      false,
      false
    );
    g.add(flowBand);

    const dirChevron = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_inline_pump_chevron', () => {
          const head = new THREE.ConeGeometry(0.28, 0.44, 3);
          head.scale(1.0, 1.0, 0.25);
          head.rotateX(-Math.PI * 0.5);
          head.translate(0, 1.29, -0.96);
          const shaft = new THREE.BoxGeometry(0.14, 0.06, 0.38);
          shaft.translate(0, 1.29, -0.58);
          return mergeGeos([head, shaft]);
        }),
        mats.hazardYellow
      )
    );
    g.add(dirChevron);

    const impeller = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_inline_pump_rotor', () => {
          const cap = new THREE.CylinderGeometry(0.16, 0.16, 0.2, 8);
          const vaneA = new THREE.BoxGeometry(0.68, 0.09, 0.11);
          const vaneB = new THREE.BoxGeometry(0.11, 0.09, 0.68);
          return mergeGeos([cap, vaneA, vaneB]);
        }),
        mats.brass
      )
    );
    impeller.position.set(0, 1.32, 0.35);
    g.add(impeller);
    g.userData.spinPart = impeller;
    g.userData.isPumpImpeller = true;
    return true;
  }

  if (variantItemId === 'storage_tank') {
    // 3x3 cylindrical pressurized storage tank (scaled by 2.86x1.72x2.86)
    const tankBody = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_storage_tank_body', () => {
          const parts: THREE.BufferGeometry[] = [];
          const drum = new THREE.CylinderGeometry(0.84, 0.88, 1.08, 16);
          drum.translate(0, 0.72, 0);
          const dome = new THREE.SphereGeometry(0.84, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
          dome.scale(1, 0.42, 1);
          dome.translate(0, 1.24, 0);
          parts.push(drum, dome);
          // Horizontal corner feeder manifolds at real NW (-2.5,-2.5) & SE (+2.5,+2.5) fluid ports (y = 0.54 -> 0.314 local)
          const tankPipeY = 0.54 / 1.72;
          const tankPortPos = 2.5 / 2.86;
          for (const sign of [-1, 1]) {
            const p = sign * tankPortPos;
            const elbowX = new THREE.CylinderGeometry(0.105, 0.105, 0.36, 8);
            elbowX.rotateZ(Math.PI * 0.5);
            elbowX.scale(1, 2.86 / 1.72, 1);
            elbowX.translate(sign * 0.72, tankPipeY, p);
            const elbowZ = new THREE.CylinderGeometry(0.105, 0.105, 0.36, 8);
            elbowZ.rotateX(Math.PI * 0.5);
            elbowZ.scale(1, 2.86 / 1.72, 1);
            elbowZ.translate(p, tankPipeY, sign * 0.72);
            const cornerHub = new THREE.CylinderGeometry(0.135, 0.145, 0.44, 8);
            cornerHub.translate(p, tankPipeY * 0.78, p);
            parts.push(elbowX, elbowZ, cornerHub);
          }
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    g.add(tankBody);

    const bands = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_storage_tank_bands', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const by of [0.36, 0.78, 1.16]) {
            const ring = new THREE.TorusGeometry(0.87, 0.045, 6, 18);
            ring.rotateX(Math.PI * 0.5);
            ring.translate(0, by, 0);
            parts.push(ring);
          }
          // Vertical side catwalk ladder + top safety railing ring
          for (const lx of [-0.14, 0.14]) {
            const rail = new THREE.BoxGeometry(0.035, 1.12, 0.04);
            rail.translate(lx, 0.86, -0.9);
            parts.push(rail);
          }
          for (const ry of [0.46, 0.72, 0.98, 1.24]) {
            const rung = new THREE.BoxGeometry(0.28, 0.03, 0.04);
            rung.translate(0, ry, -0.9);
            parts.push(rung);
          }
          const guardRing = new THREE.TorusGeometry(0.68, 0.028, 6, 16);
          guardRing.rotateX(Math.PI * 0.5);
          guardRing.translate(0, 1.56, 0);
          parts.push(guardRing);
          for (let i = 0; i < 6; i++) {
            const ang = (i * Math.PI) / 3;
            const post = new THREE.CylinderGeometry(0.022, 0.022, 0.24, 6);
            post.translate(Math.cos(ang) * 0.68, 1.44, Math.sin(ang) * 0.68);
            parts.push(post);
          }
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(bands);

    // Top fluid sight-gauge glass dome + brass shutoff wheel valve
    const sightGauge = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_storage_tank_sight', () => {
          const dome = new THREE.CylinderGeometry(0.32, 0.34, 0.22, 12);
          dome.translate(0, 1.58, 0);
          return dome;
        }),
        mats.cyanGlow
      ),
      false,
      false
    );
    g.add(sightGauge);

    const trimCap = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_storage_tank_trim', () => {
          const collar = new THREE.TorusGeometry(0.35, 0.048, 6, 14);
          collar.rotateX(Math.PI * 0.5);
          collar.translate(0, 1.5, 0);
          // Brass top shutoff handwheel offset from sight gauge
          const stem = new THREE.CylinderGeometry(0.04, 0.045, 0.26, 8);
          stem.translate(0.46, 1.56, 0.22);
          const wheel = new THREE.TorusGeometry(0.14, 0.028, 6, 12);
          wheel.rotateX(Math.PI * 0.5);
          wheel.translate(0.46, 1.7, 0.22);
          return mergeGeos([collar, stem, wheel]);
        }),
        mats.brass
      )
    );
    g.add(trimCap);
    accentMeshes.push(trimCap);
    return true;
  }

  if (variantItemId === 'oil_refinery') {
    // 5x5 twin steelLight distillation towers, dark structural truss frame, horizontal reboiler,
    // exact 5-port grounded copper manifold (3 North outputs at x = -5,0,+5m; 2 South inputs at x = -2.5,+2.5m; y = 0.54m) & flare stack
    const refPipeY = 0.54 / 2.35; // exact PIPE_CENTER_Y under [4.72, 2.35, 4.72] scale
    const refYComp = 4.72 / 2.35; // pre-scale horizontal cylinder Y so pipes stay 100% circular!
    const refOutX = 5.0 / 4.72; // 1.0593 -> exact ±5.00m outer output ports
    const refInX = 2.5 / 4.72; // 0.5297 -> exact ±2.50m input ports
    const refPortZ = 5.0 / 4.72; // 1.0593 -> exact ±5.00m port tile centers

    const towers = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_refinery_towers', () => {
          const parts: THREE.BufferGeometry[] = [];
          // Main tall fractionator tower (bright steelLight for silhouette readability)
          const towerA = new THREE.CylinderGeometry(0.34, 0.42, 2.24, 12);
          towerA.translate(-0.44, 1.36, -0.18);
          const domeA = new THREE.SphereGeometry(0.34, 10, 8);
          domeA.scale(1, 1.35, 1);
          domeA.translate(-0.44, 2.48, -0.18);
          // Secondary catalytic cracker tower
          const towerB = new THREE.CylinderGeometry(0.28, 0.34, 1.82, 12);
          towerB.translate(0.46, 1.14, -0.24);
          const domeB = new THREE.SphereGeometry(0.28, 10, 8);
          domeB.scale(1, 1.35, 1);
          domeB.translate(0.46, 2.04, -0.24);
          // Horizontal reboiler drum at rear (pre-scaled Y to stay round under 5x5 [4.72, 2.35, 4.72])
          const drum = new THREE.CylinderGeometry(0.3, 0.3, 1.44, 12);
          drum.rotateZ(Math.PI * 0.5);
          drum.scale(1, 1.45, 1);
          drum.translate(0, 0.74, 0.54);
          parts.push(towerA, domeA, towerB, domeB, drum);
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    g.add(towers);

    const catwalks = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_refinery_catwalks_v2', () => {
          const parts: THREE.BufferGeometry[] = [];
          // Structural dark-steel corner gantry truss + tower rings + flare stack + grounded pipe-rack sleepers
          for (const cy of [1.14, 1.78]) {
            const ring = new THREE.TorusGeometry(0.48, 0.045, 6, 14);
            ring.rotateX(Math.PI * 0.5);
            ring.translate(-0.44, cy, -0.18);
            parts.push(ring);
          }
          const ringB = new THREE.TorusGeometry(0.4, 0.04, 6, 14);
          ringB.rotateX(Math.PI * 0.5);
          ringB.translate(0.46, 1.48, -0.24);
          parts.push(ringB);
          const bridge = new THREE.BoxGeometry(0.96, 0.09, 0.3);
          bridge.translate(0.02, 1.48, -0.22);
          parts.push(bridge);
          // Corner frame columns bracing the distillation deck
          for (const fx of [-0.88, 0.88]) {
            for (const fz of [-0.72, 0.72]) {
              const col = new THREE.BoxGeometry(0.08, 1.48, 0.08);
              col.translate(fx, 0.96, fz);
              parts.push(col);
            }
          }
          // Grounded steel pipe-rack sleepers cradling North (-5,0,+5m) & South (-2.5,+2.5m) manifolds flush to floor
          const northRack = chamferedBox(refOutX * 2 + 0.24, 0.14, 0.22, 0.03);
          northRack.translate(0, 0.07, -refPortZ);
          parts.push(northRack);
          const southRack = chamferedBox(refInX * 2 + 0.24, 0.14, 0.22, 0.03);
          southRack.translate(0, 0.07, refPortZ);
          parts.push(southRack);
          // Flare stack
          const flare = new THREE.CylinderGeometry(0.08, 0.14, 2.6, 8);
          flare.translate(0.76, 1.54, 0.56);
          parts.push(flare);
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(catwalks);

    const manifold = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_refinery_manifold_v2', () => {
          const parts: THREE.BufferGeometry[] = [];
          const bridgePipe = new THREE.CylinderGeometry(0.07, 0.07, 1.06, 8);
          bridgePipe.rotateZ(Math.PI * 0.5);
          bridgePipe.scale(1, refYComp * 0.75, 1);
          bridgePipe.translate(0.02, 1.72, -0.2);
          parts.push(bridgePipe);

          // North (-Z) output collector header spanning full x = -5.0..+5.0m at exact PIPE_CENTER_Y (0.54m)
          const northHdr = new THREE.CylinderGeometry(0.066, 0.066, refOutX * 2 + 0.1, 10);
          northHdr.rotateZ(Math.PI * 0.5);
          northHdr.scale(1, refYComp, 1);
          northHdr.translate(0, refPipeY, -refPortZ);
          parts.push(northHdr);
          // 3 vertical/angled riser feeds from North header directly into the distillation towers
          for (const px of [-refOutX, 0, refOutX]) {
            const hub = new THREE.CylinderGeometry(0.088, 0.095, 0.28, 8);
            hub.translate(px, refPipeY * 0.9, -refPortZ);
            parts.push(hub);
            const targetX = px < -0.2 ? -0.44 : px > 0.2 ? 0.46 : -0.18;
            const targetZ = px > 0.2 ? -0.44 : -0.42;
            const curve = new THREE.CatmullRomCurve3([
              new THREE.Vector3(px, refPipeY, -refPortZ),
              new THREE.Vector3((px + targetX) * 0.5, refPipeY + 0.14, (-refPortZ + targetZ) * 0.5),
              new THREE.Vector3(targetX, refPipeY + 0.28, targetZ),
            ]);
            const riser = new THREE.TubeGeometry(curve, 7, 0.056, 8, false);
            parts.push(riser);
          }

          // South (+Z) input collector header spanning full x = -2.5..+2.5m at exact PIPE_CENTER_Y (0.54m)
          const southHdr = new THREE.CylinderGeometry(0.066, 0.066, refInX * 2 + 0.1, 10);
          southHdr.rotateZ(Math.PI * 0.5);
          southHdr.scale(1, refYComp, 1);
          southHdr.translate(0, refPipeY, refPortZ);
          parts.push(southHdr);
          // 2 feeder branches rising from South header cleanly into the horizontal reboiler drum
          for (const px of [-refInX, refInX]) {
            const hub = new THREE.CylinderGeometry(0.088, 0.095, 0.28, 8);
            hub.translate(px, refPipeY * 0.9, refPortZ);
            parts.push(hub);
            const curve = new THREE.CatmullRomCurve3([
              new THREE.Vector3(px, refPipeY, refPortZ),
              new THREE.Vector3(px * 0.85, refPipeY + 0.16, 0.82),
              new THREE.Vector3(px * 0.72, 0.56, 0.58),
            ]);
            const riser = new THREE.TubeGeometry(curve, 7, 0.056, 8, false);
            parts.push(riser);
          }
          return mergeGeos(parts);
        }),
        mats.copper
      )
    );
    g.add(manifold);

    const flareTip = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_refinery_flare_tip_v2', () => {
          const outer = new THREE.ConeGeometry(0.18, 0.56, 8);
          outer.translate(0, 0.28, 0);
          const crown = new THREE.SphereGeometry(0.14, 8, 6);
          crown.scale(1, 1.4, 1);
          crown.translate(0, 0.12, 0);
          return mergeGeos([outer, crown]);
        }),
        mats.rubyGlow
      ),
      false,
      false
    );
    flareTip.position.set(0.76, 2.84, 0.56);
    g.add(flareTip);
    g.userData.refineryFlare = flareTip;
    g.userData.isRefinery = true;
    return true;
  }

  if (variantItemId === 'chemical_plant') {
    const frame = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_chem_frame', () => {
          const parts: THREE.BufferGeometry[] = [];
          const deck = chamferedBox(1.88, 0.34, 1.78, 0.08);
          deck.translate(0, 0.4, 0);
          // Rear reactor control housing + twin angled vent stacks
          const rearBox = chamferedBox(1.66, 0.92, 0.54, 0.08);
          rearBox.translate(0, 0.96, 0.56);
          for (const sx of [-0.46, 0.46]) {
            const stack = new THREE.CylinderGeometry(0.13, 0.18, 0.92, 8);
            stack.translate(sx, 1.82, 0.62);
            parts.push(stack);
          }
          parts.push(deck, rearBox);
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(frame);

    // Rear circular brass-rimmed pressure gauge dials on control console
    const rearGauges = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_chem_rear_gauges', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const gx of [-0.36, 0.36]) {
            const dial = new THREE.CylinderGeometry(0.16, 0.16, 0.08, 12);
            dial.rotateX(Math.PI * 0.5);
            dial.translate(gx, 1.06, 0.85);
            parts.push(dial);
          }
          return mergeGeos(parts);
        }),
        mats.ceramicWhite
      )
    );
    g.add(rearGauges);

    const vatGlass = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_chem_glass', () => {
          const vL = new THREE.CylinderGeometry(0.36, 0.36, 0.86, 12);
          vL.translate(-0.44, 1.0, -0.26);
          const vR = new THREE.CylinderGeometry(0.36, 0.36, 0.86, 12);
          vR.translate(0.44, 1.0, -0.26);
          return mergeGeos([vL, vR]);
        }),
        mats.labGlass
      ),
      false,
      false
    );
    vatGlass.renderOrder = 3;
    g.add(vatGlass);

    const chemVatMatL = mats.cyanGlow.clone();
    chemVatMatL.userData.sharedAsset = false;
    const liquidL = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_chem_liq_l', () => {
          const core = new THREE.CylinderGeometry(0.28, 0.28, 0.62, 10);
          core.translate(-0.44, 0.9, -0.26);
          return core;
        }),
        chemVatMatL
      ),
      false,
      false
    );
    g.add(liquidL);

    const chemVatMatR = mats.emeraldGlow.clone();
    chemVatMatR.userData.sharedAsset = false;
    const liquidR = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_chem_liq_r', () => {
          const core = new THREE.CylinderGeometry(0.28, 0.28, 0.62, 10);
          core.translate(0.44, 0.9, -0.26);
          return core;
        }),
        chemVatMatR
      ),
      false,
      false
    );
    g.add(liquidR);
    g.userData.chemVatMatL = chemVatMatL;
    g.userData.chemVatMatR = chemVatMatR;

    const coils = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_chem_coils_v2', () => {
          const parts: THREE.BufferGeometry[] = [];
          const arch = new THREE.TorusGeometry(0.44, 0.065, 8, 16, Math.PI);
          arch.translate(0, 1.44, -0.26);
          const capL = new THREE.CylinderGeometry(0.38, 0.38, 0.1, 10);
          capL.translate(-0.44, 1.44, -0.26);
          const capR = new THREE.CylinderGeometry(0.38, 0.38, 0.1, 10);
          capR.translate(0.44, 1.44, -0.26);
          parts.push(arch, capL, capR);
          // Grounded copper cross-manifolds routing all 4 corner fluid ports (x = ±2.5m, z = ±2.5m, y = 0.54m) into the vats & rear housing
          const chemPipeY = 0.54 / 1.72;
          const chemPort = 2.5 / 2.86;
          for (const sz of [-1, 1]) {
            const hdr = new THREE.CylinderGeometry(0.085, 0.085, chemPort * 2 + 0.1, 8);
            hdr.rotateZ(Math.PI * 0.5);
            hdr.scale(1, 2.86 / 1.72, 1);
            hdr.translate(0, chemPipeY, sz * chemPort);
            parts.push(hdr);
            for (const sx of [-1, 1]) {
              const hub = new THREE.CylinderGeometry(0.11, 0.12, 0.32, 8);
              hub.translate(sx * chemPort, chemPipeY * 0.85, sz * chemPort);
              const curve = new THREE.CatmullRomCurve3([
                new THREE.Vector3(sx * chemPort, chemPipeY, sz * chemPort),
                new THREE.Vector3(sx * 0.66, chemPipeY + 0.18, sz * 0.62),
                new THREE.Vector3(sx * 0.44, 0.62, sz < 0 ? -0.32 : 0.46),
              ]);
              const feed = new THREE.TubeGeometry(curve, 6, 0.068, 8, false);
              parts.push(hub, feed);
            }
          }
          return mergeGeos(parts);
        }),
        mats.copper
      )
    );
    g.add(coils);
    g.userData.isChemPlant = true;
    return true;
  }

  // =========================================================================
  // 7. RAIL & TRAINS (rail, train_stop, locomotive 2x1, cargo_wagon 2x1)
  // =========================================================================
  if (variantItemId === 'rail') {
    const ballast = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_rail_ballast', () => {
          const bed = new THREE.BoxGeometry(2.26, 0.08, CAPYTORIO_TILE_SIZE + 0.02);
          bed.translate(0, 0.04, 0);
          return bed;
        }),
        mats.concrete
      ),
      false,
      true
    );
    g.add(ballast);

    const sleepers = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_rail_sleepers', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sz of [-0.94, -0.32, 0.32, 0.94]) {
            const tie = new THREE.BoxGeometry(2.04, 0.1, 0.24);
            tie.translate(0, 0.12, sz);
            parts.push(tie);
          }
          return mergeGeos(parts);
        }),
        mats.timber
      )
    );
    g.add(sleepers);

    const rails = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_rail_steel', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const rx of [-0.68, 0.68]) {
            const rail = new THREE.BoxGeometry(0.14, 0.16, CAPYTORIO_TILE_SIZE + 0.04);
            rail.translate(rx, 0.22, 0);
            parts.push(rail);
          }
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    g.add(rails);
    return true;
  }

  if (variantItemId === 'train_stop') {
    const platform = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_train_stop_platform', () => {
          const pad = chamferedBox(1.88, 0.24, 1.88, 0.06);
          pad.translate(0, 0.12, 0);
          const mast = new THREE.CylinderGeometry(0.11, 0.15, 2.38, 8);
          mast.translate(0.56, 1.32, 0);
          const arm = new THREE.BoxGeometry(1.12, 0.12, 0.12);
          arm.translate(0.06, 2.28, 0);
          return mergeGeos([pad, mast, arm]);
        }),
        mats.steelDark
      )
    );
    g.add(platform);

    const signBoard = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_train_stop_sign', () => {
          const board = chamferedBox(1.06, 0.52, 0.14, 0.04);
          board.translate(-0.18, 2.28, -0.06);
          return board;
        }),
        mats.hazardYellow
      )
    );
    g.add(signBoard);

    const signalLamp = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_train_stop_lamp', () => {
          const hood = new THREE.CylinderGeometry(0.18, 0.18, 0.22, 10);
          hood.rotateX(Math.PI * 0.5);
          hood.translate(0.56, 1.92, -0.18);
          return hood;
        }),
        mats.rubyGlow
      ),
      false,
      false
    );
    g.add(signalLamp);
    return true;
  }

  if (variantItemId === 'rail_signal') {
    // Native 1x1 (2.5m x 2.5m) regular rail block signal
    const mast = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_rail_signal_mast', () => {
          const parts: THREE.BufferGeometry[] = [];
          const plinth = chamferedBox(1.26, 0.22, 1.26, 0.06);
          plinth.translate(0, 0.11, 0);
          parts.push(plinth);
          const pole = new THREE.CylinderGeometry(0.13, 0.17, 1.65, 8);
          pole.translate(0, 0.96, 0.08);
          parts.push(pole);
          const hood = chamferedBox(0.56, 0.96, 0.44, 0.06);
          hood.translate(0, 1.64, -0.06);
          parts.push(hood);
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(mast);

    const lampFace = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_rail_signal_lamps', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const ly of [1.34, 1.64, 1.94]) {
            const lens = new THREE.CylinderGeometry(0.12, 0.12, 0.1, 10);
            lens.rotateX(Math.PI * 0.5);
            lens.translate(0, ly, -0.29);
            parts.push(lens);
          }
          return mergeGeos(parts);
        }),
        accentMat
      ),
      false,
      false
    );
    g.add(lampFace);
    accentMeshes.push(lampFace);
    return true;
  }

  if (variantItemId === 'rail_chain_signal') {
    // Native 1x1 (2.5m x 2.5m) chain signal with distinct double-beacon gantry + blue dome
    const gantry = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_rail_chain_signal_gantry', () => {
          const parts: THREE.BufferGeometry[] = [];
          const octBase = new THREE.CylinderGeometry(0.72, 0.82, 0.26, 8);
          octBase.translate(0, 0.13, 0);
          parts.push(octBase);
          const relay = chamferedBox(0.52, 0.56, 0.54, 0.06);
          relay.translate(-0.26, 0.52, 0.18);
          parts.push(relay);
          const stem = new THREE.BoxGeometry(0.22, 1.54, 0.22);
          stem.translate(0.18, 0.98, 0);
          parts.push(stem);
          const crossbar = chamferedBox(0.96, 0.24, 0.42, 0.05);
          crossbar.translate(0.02, 1.72, -0.08);
          parts.push(crossbar);
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(gantry);

    const chainDome = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_rail_chain_signal_dome', () => {
          const parts: THREE.BufferGeometry[] = [];
          const orb = new THREE.OctahedronGeometry(0.28, 1);
          orb.translate(0.02, 2.04, -0.08);
          parts.push(orb);
          for (const lx of [-0.28, 0.32]) {
            const lens = new THREE.CylinderGeometry(0.11, 0.11, 0.12, 8);
            lens.rotateX(Math.PI * 0.5);
            lens.translate(lx, 1.72, -0.32);
            parts.push(lens);
          }
          return mergeGeos(parts);
        }),
        accentMat
      ),
      false,
      false
    );
    g.add(chainDome);
    accentMeshes.push(chainDome);
    return true;
  }

  if (variantItemId === 'rail_support') {
    // Native 3x3 (7.5m x 7.5m) canonical Factorio 2.1.26 elevated rail pier
    const foundation = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_rail_support_pier_3x3', () => {
          const parts: THREE.BufferGeometry[] = [];
          const pad = chamferedBox(6.3, 0.52, 6.3, 0.2);
          pad.translate(0, 0.26, 0);
          parts.push(pad);
          // Twin flared reinforced concrete columns
          for (const px of [-1.75, 1.75]) {
            const col = chamferedBox(1.55, 3.35, 2.35, 0.18);
            col.translate(px, 2.12, 0);
            parts.push(col);
          }
          const web = new THREE.BoxGeometry(2.1, 2.45, 0.85);
          web.translate(0, 1.85, 0);
          parts.push(web);
          return mergeGeos(parts);
        }),
        mats.concrete
      )
    );
    g.add(foundation);

    const capGirder = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_rail_support_cap_3x3', () => {
          const parts: THREE.BufferGeometry[] = [];
          const beam = chamferedBox(6.65, 0.58, 2.85, 0.12);
          beam.translate(0, 3.92, 0);
          parts.push(beam);
          for (const sx of [-2.85, 2.85]) {
            const bumper = new THREE.BoxGeometry(0.38, 0.44, 2.95);
            bumper.translate(sx, 4.18, 0);
            parts.push(bumper);
          }
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(capGirder);

    const hazardTrim = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_rail_support_hazard_3x3', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sz of [-1.46, 1.46]) {
            const stripe = new THREE.BoxGeometry(5.6, 0.18, 0.08);
            stripe.translate(0, 3.88, sz);
            parts.push(stripe);
          }
          return mergeGeos(parts);
        }),
        mats.hazardYellow
      )
    );
    g.add(hazardTrim);
    return true;
  }

  if (variantItemId === 'rail_ramp') {
    // Native 4x16 (10.0m x 40.0m) sloped viaduct ramp rising from ground (+Z) to elevated y=4.2m (-Z)
    const abutments = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_rail_ramp_abutments_4x16', () => {
          const parts: THREE.BufferGeometry[] = [];
          // 8 stepped concrete support bays along the 38.4m ramp span
          const totalLen = 38.4;
          const bayCount = 8;
          const bayLen = totalLen / bayCount;
          for (let i = 0; i < bayCount; i++) {
            const t = (i + 0.5) / bayCount; // 0 = ground (+Z), 1 = elevated (-Z)
            const h = Math.max(0.28, t * 4.05);
            const zCenter = totalLen * 0.5 - (i + 0.5) * bayLen;
            const bay = chamferedBox(8.2, h, bayLen - 0.18, 0.12);
            bay.translate(0, h * 0.5, zCenter);
            parts.push(bay);
          }
          return mergeGeos(parts);
        }),
        mats.concrete
      )
    );
    g.add(abutments);

    const slopedRails = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_rail_ramp_tracks_4x16', () => {
          const parts: THREE.BufferGeometry[] = [];
          const slopeLen = Math.hypot(38.4, 4.05);
          const slopePitch = Math.atan2(4.05, 38.4);
          // Deck parapet rails + twin steel track rails
          for (const rx of [-3.95, 3.95]) {
            const wall = new THREE.BoxGeometry(0.45, 0.65, slopeLen);
            wall.rotateX(slopePitch);
            wall.translate(rx, 2.38, 0);
            parts.push(wall);
          }
          for (const tx of [-1.35, 1.35]) {
            const rail = new THREE.BoxGeometry(0.22, 0.24, slopeLen);
            rail.rotateX(slopePitch);
            rail.translate(tx, 2.24, 0);
            parts.push(rail);
          }
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    g.add(slopedRails);

    const rampHazard = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_rail_ramp_hazard_4x16', () => {
          const parts: THREE.BufferGeometry[] = [];
          const entryBar = new THREE.BoxGeometry(8.2, 0.22, 0.45);
          entryBar.translate(0, 0.24, 19.0);
          parts.push(entryBar);
          const topBar = new THREE.BoxGeometry(8.2, 0.28, 0.55);
          topBar.translate(0, 4.12, -19.0);
          parts.push(topBar);
          return mergeGeos(parts);
        }),
        mats.hazardYellow
      )
    );
    g.add(rampHazard);
    return true;
  }

  if (variantItemId === 'locomotive') {
    // Native 2x6 (5.0m x 15.0m) proportions aligned along Z-axis (nose facing North -Z)
    const underframe = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_loco_chassis_2x6', () => {
          const parts: THREE.BufferGeometry[] = [];
          const deck = chamferedBox(13.4, 0.46, 3.9, 0.14);
          deck.translate(0, 0.72, 0);
          parts.push(deck);
          // 6 pairs of heavy steel bogie wheels
          for (const wx of [-4.6, -3.1, -1.6, 1.6, 3.1, 4.6]) {
            for (const wz of [-1.52, 1.52]) {
              const wheel = new THREE.CylinderGeometry(0.48, 0.48, 0.26, 12);
              wheel.rotateX(Math.PI * 0.5);
              wheel.translate(wx, 0.48, wz);
              parts.push(wheel);
            }
          }
          // Front wedge cowcatcher plow (-X -> -Z after rotateY(-PI/2))
          const plow = new THREE.ConeGeometry(1.75, 1.28, 4);
          plow.rotateZ(Math.PI * 0.5);
          plow.rotateX(Math.PI * 0.25);
          plow.scale(1, 0.58, 1);
          plow.translate(-6.75, 0.56, 0);
          parts.push(plow);
          const merged = mergeGeos(parts);
          merged.rotateY(-Math.PI * 0.5);
          return merged;
        }),
        mats.steelDark
      )
    );
    g.add(underframe);

    const body = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_loco_body_2x6', () => {
          const parts: THREE.BufferGeometry[] = [];
          // Streamlined Capy-orange / crimson diesel body
          const engineHood = chamferedBox(8.2, 2.05, 3.42, 0.22);
          engineHood.translate(1.55, 1.92, 0);
          // Elevated forward engineer cab
          const cab = chamferedBox(3.4, 2.48, 3.68, 0.22);
          cab.translate(-3.45, 2.16, 0);
          // Sloped aerodynamic nose
          const nose = chamferedBox(1.85, 1.56, 3.22, 0.24);
          nose.translate(-5.55, 1.68, 0);
          parts.push(engineHood, cab, nose);
          const merged = mergeGeos(parts);
          merged.rotateY(-Math.PI * 0.5);
          return merged;
        }),
        accentMat
      )
    );
    g.add(body);
    accentMeshes.push(body);

    const windshield = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_loco_glass_2x6', () => {
          const glass = new THREE.BoxGeometry(0.28, 0.82, 3.05);
          glass.translate(-5.18, 2.68, 0);
          glass.rotateY(-Math.PI * 0.5);
          return glass;
        }),
        mats.labGlass
      ),
      false,
      false
    );
    g.add(windshield);

    const trim = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_loco_trim_2x6', () => {
          const stripeL = new THREE.BoxGeometry(11.4, 0.28, 0.14);
          stripeL.translate(-0.2, 1.48, -1.78);
          const stripeR = new THREE.BoxGeometry(11.4, 0.28, 0.14);
          stripeR.translate(-0.2, 1.48, 1.78);
          const lamp = new THREE.CylinderGeometry(0.32, 0.36, 0.26, 12);
          lamp.rotateZ(Math.PI * 0.5);
          lamp.translate(-6.52, 1.84, 0);
          const merged = mergeGeos([stripeL, stripeR, lamp]);
          merged.rotateY(-Math.PI * 0.5);
          return merged;
        }),
        mats.hazardYellow
      )
    );
    g.add(trim);

    // Twin roof radiator fans aligned along Z hood (reuses gearA/gearB rotation hooks cleanly!)
    const fanGeo = getCachedGeo('var_loco_fan', () => {
      const b1 = new THREE.BoxGeometry(1.52, 0.1, 0.26);
      const b2 = new THREE.BoxGeometry(0.26, 0.1, 1.52);
      const hub = new THREE.CylinderGeometry(0.22, 0.22, 0.18, 8);
      return mergeGeos([b1, b2, hub]);
    });
    const fanA = new THREE.Mesh(fanGeo, mats.steelLight);
    fanA.position.set(0, 3.04, 0.85);
    g.add(fanA);
    const fanB = new THREE.Mesh(fanGeo, mats.steelLight);
    fanB.position.set(0, 3.04, 3.45);
    g.add(fanB);
    g.userData.gearA = fanA;
    g.userData.gearB = fanB;
    return true;
  }

  if (variantItemId === 'cargo_wagon') {
    // Native 2x6 (5.0m x 15.0m) proportions aligned along Z-axis
    const underframe = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_wagon_chassis_2x6', () => {
          const parts: THREE.BufferGeometry[] = [];
          const deck = chamferedBox(13.2, 0.42, 3.85, 0.14);
          deck.translate(0, 0.68, 0);
          parts.push(deck);
          for (const wx of [-4.5, -2.8, 2.8, 4.5]) {
            for (const wz of [-1.52, 1.52]) {
              const wheel = new THREE.CylinderGeometry(0.46, 0.46, 0.26, 12);
              wheel.rotateX(Math.PI * 0.5);
              wheel.translate(wx, 0.46, wz);
              parts.push(wheel);
            }
          }
          // End couplers
          for (const cx of [-6.82, 6.82]) {
            const coupler = new THREE.BoxGeometry(0.48, 0.34, 0.88);
            coupler.translate(cx, 0.68, 0);
            parts.push(coupler);
          }
          const merged = mergeGeos(parts);
          merged.rotateY(-Math.PI * 0.5);
          return merged;
        }),
        mats.steelDark
      )
    );
    g.add(underframe);

    const cargoBox = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_wagon_box_2x6', () => {
          const parts: THREE.BufferGeometry[] = [];
          const hull = chamferedBox(11.8, 1.72, 3.48, 0.18);
          hull.translate(0, 1.75, 0);
          parts.push(hull);
          // External vertical structural ribs
          for (const rx of [-4.4, -2.2, 0, 2.2, 4.4]) {
            const rib = new THREE.BoxGeometry(0.28, 1.62, 3.72);
            rib.translate(rx, 1.75, 0);
            parts.push(rib);
          }
          const merged = mergeGeos(parts);
          merged.rotateY(-Math.PI * 0.5);
          return merged;
        }),
        accentMat
      )
    );
    g.add(cargoBox);
    accentMeshes.push(cargoBox);

    const hatches = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_wagon_hatches_2x6', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const hx of [-3.4, 0, 3.4]) {
            const hatch = chamferedBox(2.65, 0.24, 2.88, 0.08);
            hatch.translate(hx, 2.68, 0);
            parts.push(hatch);
          }
          const merged = mergeGeos(parts);
          merged.rotateY(-Math.PI * 0.5);
          return merged;
        }),
        mats.steelLight
      )
    );
    g.add(hatches);
    return true;
  }

  if (variantItemId === 'fluid_wagon') {
    // Native 2x6 (5.0m x 15.0m) fluid tank wagon ghost matching live buildFluidWagonGeometries()
    const frame = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_fluid_wagon_frame_2x6', () => {
          const parts: THREE.BufferGeometry[] = [];
          const chassis = chamferedBox(3.56, 0.36, 13.4, 0.06);
          chassis.translate(0, 0.68, 0);
          parts.push(chassis);
          for (const bz of [-4.2, 4.2]) {
            const bogie = chamferedBox(2.96, 0.42, 2.7, 0.05);
            bogie.translate(0, 0.28, bz);
            parts.push(bogie);
          }
          for (const sz of [-4.0, 0, 4.0]) {
            const saddle = chamferedBox(2.85, 0.44, 0.72, 0.05);
            saddle.translate(0, 1.06, sz);
            parts.push(saddle);
          }
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(frame);

    const tanks = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_fluid_wagon_tanks_2x6', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const tz of [-4.0, 0, 4.0]) {
            const cyl = new THREE.CylinderGeometry(1.38, 1.38, 2.55, 14);
            cyl.rotateX(Math.PI * 0.5);
            cyl.translate(0, 2.15, tz);
            parts.push(cyl);
            const capA = new THREE.SphereGeometry(1.38, 12, 8);
            capA.scale(1, 1, 0.55);
            capA.translate(0, 2.15, tz - 1.25);
            parts.push(capA);
            const capB = new THREE.SphereGeometry(1.38, 12, 8);
            capB.scale(1, 1, 0.55);
            capB.translate(0, 2.15, tz + 1.25);
            parts.push(capB);
          }
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    g.add(tanks);

    const manifold = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_fluid_wagon_manifold_2x6', () => {
          const parts: THREE.BufferGeometry[] = [];
          const pipe = new THREE.CylinderGeometry(0.18, 0.18, 8.8, 10);
          pipe.rotateX(Math.PI * 0.5);
          pipe.translate(0, 3.68, 0);
          parts.push(pipe);
          for (const tz of [-4.0, 0, 4.0]) {
            const dome = new THREE.CylinderGeometry(0.42, 0.48, 0.34, 10);
            dome.translate(0, 3.55, tz);
            parts.push(dome);
          }
          return mergeGeos(parts);
        }),
        accentMat
      )
    );
    g.add(manifold);
    accentMeshes.push(manifold);
    return true;
  }

  if (variantItemId === 'car') {
    const hull = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_car_hull_2x2', () => {
          const parts: THREE.BufferGeometry[] = [];
          const body = chamferedBox(2.8, 0.78, 3.95, 0.12);
          body.translate(0, 0.76, 0);
          parts.push(body);
          const hood = chamferedBox(2.2, 0.45, 1.5, 0.08);
          hood.translate(0, 1.25, -0.35);
          parts.push(hood);
          return mergeGeos(parts);
        }),
        accentMat
      )
    );
    g.add(hull);
    accentMeshes.push(hull);

    const wheels = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_car_wheels_2x2', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const wx of [-1.46, 1.46]) {
            for (const wz of [-1.25, 1.25]) {
              const wheel = new THREE.CylinderGeometry(0.46, 0.46, 0.34, 10);
              wheel.rotateZ(Math.PI * 0.5);
              wheel.translate(wx, 0.46, wz);
              parts.push(wheel);
            }
          }
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(wheels);
    return true;
  }

  if (variantItemId === 'tank') {
    const tracks = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_tank_tracks_2x3', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const tx of [-1.62, 1.62]) {
            const tread = chamferedBox(0.84, 0.92, 5.8, 0.16);
            tread.translate(tx, 0.48, 0);
            parts.push(tread);
          }
          const barrel = new THREE.CylinderGeometry(0.14, 0.18, 2.75, 10);
          barrel.rotateX(Math.PI * 0.5);
          barrel.translate(0, 1.78, -2.05);
          parts.push(barrel);
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(tracks);

    const armor = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_tank_armor_2x3', () => {
          const parts: THREE.BufferGeometry[] = [];
          const hull = chamferedBox(2.9, 0.98, 5.1, 0.16);
          hull.translate(0, 0.88, 0.1);
          parts.push(hull);
          const turret = chamferedBox(2.05, 0.72, 2.35, 0.14);
          turret.translate(0, 1.72, -0.1);
          parts.push(turret);
          return mergeGeos(parts);
        }),
        accentMat
      )
    );
    g.add(armor);
    accentMeshes.push(armor);
    return true;
  }

  if (variantItemId === 'capytron') {
    const legs = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_capytron_legs_3x3', () => {
          const parts: THREE.BufferGeometry[] = [];
          const angles = [-0.55, -1.15, -1.95, -2.55, 0.55, 1.15, 1.95, 2.55];
          for (const a of angles) {
            const femur = new THREE.BoxGeometry(0.24, 0.24, 2.05);
            femur.translate(0, 0, -1.02);
            femur.rotateX(0.32);
            femur.rotateY(a);
            femur.translate(0, 1.65, 0);
            parts.push(femur);

            const tipX = Math.sin(a) * 3.05;
            const tipZ = -Math.cos(a) * 3.05;
            const foot = new THREE.CylinderGeometry(0.12, 0.22, 1.85, 6);
            foot.translate(tipX, 0.92, tipZ);
            parts.push(foot);
          }
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(legs);

    const dome = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_capytron_dome_3x3', () => {
          const parts: THREE.BufferGeometry[] = [];
          const body = new THREE.SphereGeometry(1.48, 14, 10);
          body.scale(1.0, 0.72, 1.05);
          body.translate(0, 1.84, 0.08);
          parts.push(body);
          // Boxy Capybara snoot profile facing forward (-Z)
          const snoot = chamferedBox(1.18, 0.78, 1.12, 0.14);
          snoot.translate(0, 1.84, -1.06);
          parts.push(snoot);
          // Cute rounded Capybara ears perched on top-sides of the turret dome
          for (const sx of [-0.66, 0.66]) {
            const ear = new THREE.SphereGeometry(0.28, 10, 8);
            ear.scale(0.85, 1.05, 0.62);
            ear.translate(sx, 2.68, -0.18);
            parts.push(ear);
          }
          return mergeGeos(parts);
        }),
        accentMat
      )
    );
    g.add(dome);
    accentMeshes.push(dome);

    const visor = new THREE.Mesh(
      getCachedGeo('var_capytron_visor_3x3', () => {
        const parts: THREE.BufferGeometry[] = [];
        // Glowing twin visor strip + rounded Capybara nose pad
        const eyeL = new THREE.SphereGeometry(0.18, 8, 6);
        eyeL.translate(-0.36, 2.02, -1.56);
        const eyeR = new THREE.SphereGeometry(0.18, 8, 6);
        eyeR.translate(0.36, 2.02, -1.56);
        const nose = chamferedBox(0.46, 0.24, 0.14, 0.05);
        nose.translate(0, 1.72, -1.64);
        parts.push(eyeL, eyeR, nose);
        return mergeGeos(parts);
      }),
      mats.cyanGlow
    );
    g.add(visor);
    return true;
  }

  // =========================================================================
  // 8. BEEHIVE LOGISTICS (golden hexagonal Beeport 4x4 + hovering buzzing mini-bees!)
  // =========================================================================
  if (variantItemId === 'beeport') {
    const hangar = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_beeport_hangar', () => {
          const parts: THREE.BufferGeometry[] = [];
          // Hexagonal dark structural foundation frame
          const plinth = new THREE.CylinderGeometry(1.12, 1.24, 0.34, 6);
          plinth.translate(0, 0.26, 0);
          parts.push(plinth);
          // Lower & upper hexagonal beehive tiers
          const lowerHive = new THREE.CylinderGeometry(1.02, 1.1, 0.56, 6);
          lowerHive.translate(0, 0.72, 0);
          const upperPad = new THREE.CylinderGeometry(0.86, 0.96, 0.24, 6);
          upperPad.translate(0, 1.12, 0);
          parts.push(lowerHive, upperPad);
          // 4 hexagonal charging corner pylons
          for (const px of [-0.84, 0.84]) {
            for (const pz of [-0.84, 0.84]) {
              const pylon = new THREE.CylinderGeometry(0.09, 0.13, 0.72, 6);
              pylon.translate(px, 1.38, pz);
              parts.push(pylon);
            }
          }
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(hangar);

    const bayAccent = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_beeport_accent', () => {
          const parts: THREE.BufferGeometry[] = [];
          // Warm golden hexagonal beehive ribs + entrance arches
          const goldBand1 = new THREE.CylinderGeometry(1.08, 1.12, 0.18, 6);
          goldBand1.translate(0, 0.54, 0);
          const goldBand2 = new THREE.CylinderGeometry(1.04, 1.08, 0.18, 6);
          goldBand2.translate(0, 0.86, 0);
          const cupola = new THREE.CylinderGeometry(0.46, 0.68, 0.34, 6);
          cupola.translate(0, 1.38, 0);
          parts.push(goldBand1, goldBand2, cupola);
          return mergeGeos(parts);
        }),
        mats.brass
      )
    );
    g.add(bayAccent);
    accentMeshes.push(bayAccent);

    const beacons = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_beeport_beacons', () => {
          const parts: THREE.BufferGeometry[] = [];
          // Glowing golden-honey honeycomb landing ring
          const ring = new THREE.TorusGeometry(0.72, 0.055, 6, 6);
          ring.rotateX(Math.PI * 0.5);
          ring.translate(0, 1.28, 0);
          parts.push(ring);
          return mergeGeos(parts);
        }),
        mats.hazardYellow
      ),
      false,
      false
    );
    g.add(beacons);

    // Emissive spherical corner charge globes (pre-scaled vertically to counteract 4x4 [3.8, 2.02, 3.8] squash!)
    const chargeGlobes = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_beeport_charge_globes', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const px of [-0.84, 0.84]) {
            for (const pz of [-0.84, 0.84]) {
              const tip = new THREE.SphereGeometry(0.11, 8, 6);
              tip.scale(1, 1.82, 1);
              tip.translate(px, 1.82, pz);
              parts.push(tip);
            }
          }
          return mergeGeos(parts);
        }),
        mats.cyanGlow
      ),
      false,
      false
    );
    g.add(chargeGlobes);

    // Wireless golden beehive charge antenna mast spinning smoothly
    const mastSpin = new THREE.Mesh(
      getCachedGeo('var_beeport_radar', () => {
        const rod = new THREE.CylinderGeometry(0.05, 0.06, 0.52, 6);
        const crown = new THREE.TorusGeometry(0.24, 0.045, 6, 6);
        crown.rotateX(Math.PI * 0.5);
        crown.translate(0, 0.24, 0);
        return mergeGeos([rod, crown]);
      }),
      mats.brass
    );
    mastSpin.position.set(0, 1.82, 0);
    g.add(mastSpin);
    g.userData.spinPart = mastSpin;
    g.userData.isRadarDish = true;

    // 6 pooled hovering striped & winged mini-bees (pre-scaled vertically to stay plump under 4x4 [3.8, 2.02, 3.8]!)
    // Animated in sync() with zero per-frame allocations!
    const droneBodyGeo = getCachedGeo('var_beeport_drone_body_v2', () => {
      const abdomen = new THREE.SphereGeometry(0.15, 8, 6);
      abdomen.scale(0.95, 1.62, 1.48);
      return abdomen;
    });
    const droneStripeGeo = getCachedGeo('var_beeport_drone_stripes', () => {
      const parts: THREE.BufferGeometry[] = [];
      for (const sz of [-0.08, 0.06]) {
        const band = new THREE.TorusGeometry(0.145, 0.032, 5, 10);
        band.scale(0.95, 1.62, 1.0);
        band.translate(0, 0, sz);
        parts.push(band);
      }
      const head = new THREE.SphereGeometry(0.09, 6, 5);
      head.scale(0.95, 1.5, 1.0);
      head.translate(0, 0.02, -0.2);
      parts.push(head);
      return mergeGeos(parts);
    });
    const droneWingGeo = getCachedGeo('var_beeport_drone_wings', () => {
      const wingL = new THREE.SphereGeometry(0.16, 6, 4);
      wingL.scale(1.15, 0.16, 0.52);
      wingL.rotateZ(0.32);
      wingL.translate(-0.2, 0.22, 0.02);
      const wingR = new THREE.SphereGeometry(0.16, 6, 4);
      wingR.scale(1.15, 0.16, 0.52);
      wingR.rotateZ(-0.32);
      wingR.translate(0.2, 0.22, 0.02);
      return mergeGeos([wingL, wingR]);
    });
    const roboDrones: THREE.Object3D[] = [];
    for (let d = 0; d < 6; d++) {
      const beeGroup = new THREE.Group();
      const body = new THREE.Mesh(droneBodyGeo, d % 2 === 0 ? mats.hazardYellow : mats.brass);
      body.castShadow = false;
      const stripes = new THREE.Mesh(droneStripeGeo, mats.steelDark);
      stripes.castShadow = false;
      const wings = new THREE.Mesh(droneWingGeo, mats.labGlass);
      wings.castShadow = false;
      beeGroup.add(body, stripes, wings);
      beeGroup.position.set(0, 1.9 + d * 0.2, 0);
      g.add(beeGroup);
      roboDrones.push(beeGroup);
    }
    g.userData.roboDrones = roboDrones;
    return true;
  }

  // --------------------------------------------------------------------------
  // 9. THERMAL HEAT NETWORK & QUALITY RECYCLER (Milestone 1)
  // --------------------------------------------------------------------------
  if (variantItemId === 'heat_pipe') {
    const base = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_heat_pipe_base', () => {
          const hub = chamferedBox(1.16, 0.16, 1.16, 0.03);
          hub.translate(0, 0.08, 0);
          const armX = chamferedBox(CAPYTORIO_TILE_SIZE + 0.04, 0.16, 0.82, 0.025);
          armX.translate(0, 0.08, 0);
          return mergeGeos([hub, armX]);
        }),
        mats.copper
      )
    );
    g.add(base);
    const heatGlowMat = mats.furnaceHearthIdle.clone();
    const core = new THREE.Mesh(
      getCachedGeo('var_heat_pipe_core', () => {
        const c = new THREE.BoxGeometry(0.64, 0.05, 0.64);
        c.translate(0, 0.175, 0);
        return c;
      }),
      heatGlowMat
    );
    g.add(core);
    g.userData.heatGlowMat = heatGlowMat;
    return true;
  }

  if (variantItemId === 'heat_exchanger') {
    const body = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_heat_exchanger_body', () => {
          const hull = chamferedBox(CAPYTORIO_TILE_SIZE * 2.75, 1.32, CAPYTORIO_TILE_SIZE * 1.7, 0.1);
          hull.translate(0, 0.72, 0);
          const drum = new THREE.CylinderGeometry(0.68, 0.68, CAPYTORIO_TILE_SIZE * 2.55, 16);
          drum.rotateZ(Math.PI * 0.5);
          drum.translate(0, 1.52, 0);
          return mergeGeos([hull, drum]);
        }),
        mats.steelLight
      )
    );
    g.add(body);
    const coils = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_heat_exchanger_coils_v2', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (let i = -2; i <= 2; i++) {
            const ring = new THREE.TorusGeometry(0.74, 0.075, 8, 16);
            ring.rotateY(Math.PI * 0.5);
            ring.translate(i * 0.95, 1.52, 0);
            parts.push(ring);
          }
          // Twin brass pressure-relief valves + side pressure gauge atop steam drum
          for (const vx of [-1.45, 1.45]) {
            const valve = new THREE.CylinderGeometry(0.11, 0.14, 0.36, 8);
            valve.translate(vx, 2.34, 0);
            const wheel = new THREE.TorusGeometry(0.16, 0.035, 6, 10);
            wheel.rotateX(Math.PI * 0.5);
            wheel.translate(vx, 2.52, 0);
            parts.push(valve, wheel);
          }
          // Ground-level flat copper heat-pipe coupling port on South (+Z) center face (y = 0.08m)
          const heatNozzle = new THREE.BoxGeometry(0.84, 0.18, 0.62);
          heatNozzle.translate(0, 0.09, CAPYTORIO_TILE_SIZE * 0.87);
          parts.push(heatNozzle);
          const heatFlange = new THREE.BoxGeometry(1.0, 0.22, 0.14);
          heatFlange.translate(0, 0.11, CAPYTORIO_TILE_SIZE * 0.97);
          parts.push(heatFlange);
          return mergeGeos(parts);
        }),
        mats.copper
      )
    );
    g.add(coils);
    const heatGlowMat = mats.furnaceHearthIdle.clone();
    const core = new THREE.Mesh(
      getCachedGeo('var_heat_exchanger_core', () => {
        const c = new THREE.BoxGeometry(CAPYTORIO_TILE_SIZE * 2.2, 0.28, 0.52);
        c.translate(0, 0.76, CAPYTORIO_TILE_SIZE * 0.78);
        return c;
      }),
      heatGlowMat
    );
    g.add(core);
    g.userData.heatGlowMat = heatGlowMat;
    // Rising high-pressure steam vents above heat exchanger manifold
    const puffGeo = getCachedGeo('var_boiler_steam_puff', () => new THREE.SphereGeometry(0.32, 7, 6));
    const steamPuffs: THREE.Mesh[] = [];
    for (let pi = 0; pi < 3; pi++) {
      const puff = new THREE.Mesh(puffGeo, mats.labGlass);
      const sx = (pi - 1) * 1.1;
      puff.position.set(sx, 2.35, -0.15);
      puff.userData.puffBaseX = sx;
      puff.userData.puffBaseY = 2.35;
      puff.userData.puffBaseZ = -0.15;
      g.add(puff);
      steamPuffs.push(puff);
    }
    g.userData.steamPuffs = steamPuffs;
    return true;
  }

  if (variantItemId === 'heating_tower') {
    const tower = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_heating_tower_body', () => {
          const base = chamferedBox(CAPYTORIO_TILE_SIZE * 2.65, 1.15, CAPYTORIO_TILE_SIZE * 2.65, 0.12);
          base.translate(0, 0.58, 0);
          const stack = new THREE.CylinderGeometry(1.15, 1.52, 2.35, 8);
          stack.translate(0, 2.2, 0);
          const cap = new THREE.CylinderGeometry(1.38, 1.2, 0.36, 8);
          cap.translate(0, 3.45, 0);
          return mergeGeos([base, stack, cap]);
        }),
        mats.steelDark
      )
    );
    g.add(tower);
    const copperTrim = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_heating_tower_copper', () => {
          const parts: THREE.BufferGeometry[] = [];
          const r1 = new THREE.TorusGeometry(1.42, 0.11, 8, 16);
          r1.rotateX(Math.PI * 0.5);
          r1.translate(0, 1.45, 0);
          const r2 = new THREE.TorusGeometry(1.24, 0.1, 8, 16);
          r2.rotateX(Math.PI * 0.5);
          r2.translate(0, 2.65, 0);
          parts.push(r1, r2);
          // 4 ground-level flat copper heat ports on N/E/S/W center edges (y = 0.08m)
          for (let i = 0; i < 4; i++) {
            const ang = (i * Math.PI) / 2;
            const c = Math.cos(ang);
            const s = Math.sin(ang);
            const stub = new THREE.BoxGeometry(0.55, 0.18, 0.84);
            stub.rotateY(-ang);
            stub.translate(c * (CAPYTORIO_TILE_SIZE * 1.36), 0.09, s * (CAPYTORIO_TILE_SIZE * 1.36));
            parts.push(stub);
            const flange = new THREE.BoxGeometry(0.14, 0.22, 1.0);
            flange.rotateY(-ang);
            flange.translate(c * (CAPYTORIO_TILE_SIZE * 1.47), 0.11, s * (CAPYTORIO_TILE_SIZE * 1.47));
            parts.push(flange);
          }
          return mergeGeos(parts);
        }),
        mats.copper
      )
    );
    g.add(copperTrim);
    const heatGlowMat = mats.furnaceHearthIdle.clone();
    const ember = new THREE.Mesh(
      getCachedGeo('var_heating_tower_ember_v2', () => {
        const crownGlow = new THREE.CylinderGeometry(0.92, 0.92, 0.4, 8);
        crownGlow.translate(0, 3.62, 0);
        // Glowing front & rear stoker firebox grate windows on the octagonal base
        const grateF = new THREE.BoxGeometry(1.65, 0.52, 0.18);
        grateF.translate(0, 0.62, -CAPYTORIO_TILE_SIZE * 1.32);
        const grateB = new THREE.BoxGeometry(1.65, 0.52, 0.18);
        grateB.translate(0, 0.62, CAPYTORIO_TILE_SIZE * 1.32);
        return mergeGeos([crownGlow, grateF, grateB]);
      }),
      heatGlowMat
    );
    g.add(ember);
    g.userData.heatGlowMat = heatGlowMat;
    // Rising thermal smoke puffs above the heating tower chimney crown
    const htPuffGeo = getCachedGeo('var_boiler_steam_puff', () => new THREE.SphereGeometry(0.32, 7, 6));
    const htPuffs: THREE.Mesh[] = [];
    for (let pi = 0; pi < 3; pi++) {
      const puff = new THREE.Mesh(htPuffGeo, mats.labGlass);
      puff.position.set(0, 3.92, 0);
      puff.userData.puffBaseX = 0;
      puff.userData.puffBaseY = 3.92;
      puff.userData.puffBaseZ = 0;
      g.add(puff);
      htPuffs.push(puff);
    }
    g.userData.steamPuffs = htPuffs;
    return true;
  }

  if (variantItemId === 'recycler') {
    // 2x4 Recycler: open recessed intake hopper, hazard rim, twin counter-rotating toothed shredder drums, copper gearbox & rear belt apron
    const frame = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_recycler_frame', () => {
          const parts: THREE.BufferGeometry[] = [];
          const base = chamferedBox(CAPYTORIO_TILE_SIZE * 1.78, 1.02, CAPYTORIO_TILE_SIZE * 3.6, 0.1);
          base.translate(0, 0.51, 0);
          // Open intake hopper walls flanking central shredder pit
          for (const sx of [-1.62, 1.62]) {
            const wall = chamferedBox(0.54, 1.38, CAPYTORIO_TILE_SIZE * 2.15, 0.08);
            wall.translate(sx, 1.56, 0.55);
            parts.push(wall);
          }
          const backWall = chamferedBox(CAPYTORIO_TILE_SIZE * 1.55, 1.48, 0.58, 0.08);
          backWall.translate(0, 1.62, 3.0);
          const frontHousing = chamferedBox(CAPYTORIO_TILE_SIZE * 1.5, 1.18, 1.65, 0.08);
          frontHousing.translate(0, 1.45, -2.55);
          // Rear output discharge chute apron extending toward -Z
          const apron = chamferedBox(CAPYTORIO_TILE_SIZE * 1.15, 0.42, 1.4, 0.05);
          apron.translate(0, 0.85, -3.72);
          parts.push(base, backWall, frontHousing, apron);
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(frame);

    // Recessed dark shredder pit floor + hazard intake collar + steelLight discharge apron rollers
    const pit = new THREE.Mesh(
      getCachedGeo('var_recycler_pit', () => {
        const floor = new THREE.BoxGeometry(2.65, 0.16, 4.4);
        floor.translate(0, 1.05, 0.55);
        return floor;
      }),
      mats.darkVoid
    );
    g.add(pit);
    const hazardRim = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_recycler_hazard', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-1.62, 1.62]) {
            const bar = chamferedBox(0.38, 0.2, CAPYTORIO_TILE_SIZE * 2.1, 0.04);
            bar.translate(sx, 2.34, 0.55);
            parts.push(bar);
          }
          const rearLip = chamferedBox(CAPYTORIO_TILE_SIZE * 1.5, 0.2, 0.42, 0.04);
          rearLip.translate(0, 2.44, 3.0);
          parts.push(rearLip);
          return mergeGeos(parts);
        }),
        mats.hazardYellow
      )
    );
    g.add(hazardRim);

    // Side copper drive gearbox + rear conveyor output rollers
    const gearbox = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_recycler_gearbox', () => {
          const box = chamferedBox(0.55, 1.25, 2.55, 0.06);
          box.translate(2.02, 1.45, 0.45);
          return box;
        }),
        mats.copper
      )
    );
    g.add(gearbox);
    const outRollers = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_recycler_outrollers', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sz of [-3.35, -3.78, -4.2]) {
            const r = new THREE.CylinderGeometry(0.16, 0.16, 2.15, 8);
            r.rotateZ(Math.PI * 0.5);
            r.translate(0, 1.12, sz);
            parts.push(r);
          }
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    g.add(outRollers);

    // Twin counter-rotating toothed shredder drums (`spinPart` + `gearB` animated in MeshBuilder furnace branch)
    const shredderDrumGeo = getCachedGeo('var_recycler_roller', () => {
      const parts: THREE.BufferGeometry[] = [];
      const cyl = new THREE.CylinderGeometry(0.46, 0.46, CAPYTORIO_TILE_SIZE * 1.15, 12);
      cyl.rotateZ(Math.PI * 0.5);
      parts.push(cyl);
      for (let t = 0; t < 6; t++) {
        const a = (t * Math.PI) / 3;
        const tooth = new THREE.BoxGeometry(CAPYTORIO_TILE_SIZE * 1.08, 0.18, 0.22);
        tooth.rotateX(a);
        tooth.translate(0, Math.cos(a) * 0.52, Math.sin(a) * 0.52);
        parts.push(tooth);
      }
      return mergeGeos(parts);
    });
    const rollerA = addCastReceive(new THREE.Mesh(shredderDrumGeo, mats.hazardYellow));
    rollerA.position.set(0, 1.56, -0.35);
    g.add(rollerA);
    const rollerB = addCastReceive(new THREE.Mesh(shredderDrumGeo, accentMat));
    rollerB.position.set(0, 1.56, 1.15);
    rollerB.rotation.x = Math.PI / 6;
    g.add(rollerB);
    accentMeshes.push(rollerB);
    g.userData.spinPart = rollerA;
    g.userData.gearB = rollerB;
    return true;
  }

  // --------------------------------------------------------------------------
  // 10. CIRCUIT COMBINATORS, SMALL LAMP & LOGISTIC CHESTS (Milestone 1)
  // --------------------------------------------------------------------------
  if (
    variantItemId === 'arithmetic_combinator' ||
    variantItemId === 'decider_combinator' ||
    variantItemId === 'constant_combinator' ||
    variantItemId === 'selector_combinator'
  ) {
    const isConstant = variantItemId === 'constant_combinator';
    const isArith = variantItemId === 'arithmetic_combinator';
    const isDecider = variantItemId === 'decider_combinator';
    const isSelector = variantItemId === 'selector_combinator';
    const w = CAPYTORIO_TILE_SIZE * 0.82;
    const d = isConstant ? CAPYTORIO_TILE_SIZE * 0.82 : CAPYTORIO_TILE_SIZE * 1.68;

    const board = addCastReceive(
      new THREE.Mesh(
        getCachedGeo(`var_${variantItemId}_body`, () => {
          const parts: THREE.BufferGeometry[] = [];
          const chassis = chamferedBox(w, 0.56, d, 0.06);
          chassis.translate(0, 0.34, 0);
          parts.push(chassis);
          if (isConstant) {
            const hood = chamferedBox(w * 0.86, 0.24, d * 0.82, 0.05);
            hood.rotateX(-0.18);
            hood.translate(0, 0.66, 0.02);
            parts.push(hood);
          } else {
            // Input (+Z) & Output (-Z) wire binding blocks
            const terminalA = new THREE.BoxGeometry(w * 0.76, 0.2, 0.24);
            terminalA.translate(0, 0.68, -d * 0.36);
            const terminalB = new THREE.BoxGeometry(w * 0.76, 0.2, 0.24);
            terminalB.translate(0, 0.68, d * 0.36);
            parts.push(terminalA, terminalB);
          }
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(board);

    // Contrasting steelLight bezel frame + directional I/O flow chevron on 1x2 combinators
    const bezel = addCastReceive(
      new THREE.Mesh(
        getCachedGeo(`var_${variantItemId}_bezel`, () => {
          const parts: THREE.BufferGeometry[] = [];
          if (isConstant) {
            const plate = chamferedBox(w * 0.74, 0.08, d * 0.68, 0.03);
            plate.rotateX(-0.18);
            plate.translate(0, 0.79, 0.02);
            parts.push(plate);
          } else {
            const frame = chamferedBox(w * 0.76, 0.16, d * 0.48, 0.04);
            frame.rotateX(isArith ? -0.22 : -0.14);
            frame.translate(0, 0.68, 0);
            parts.push(frame);
            // Output arrow pointing toward -Z
            const arrow = new THREE.ConeGeometry(0.2, 0.34, 3);
            arrow.scale(1, 1, 0.25);
            arrow.rotateX(-Math.PI * 0.5);
            arrow.translate(0, 0.8, -d * 0.36);
            parts.push(arrow);
            if (isSelector) {
              const mast = new THREE.CylinderGeometry(0.035, 0.05, 0.68, 8);
              mast.translate(w * 0.28, 1.02, d * 0.32);
              parts.push(mast);
            }
          }
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    g.add(bezel);

    // Distinct copper/brass hardware per combinator role
    const hardware = addCastReceive(
      new THREE.Mesh(
        getCachedGeo(`var_${variantItemId}_hw`, () => {
          const parts: THREE.BufferGeometry[] = [];
          if (isConstant) {
            // 4 raised brass rotary selector dials
            for (const dx of [-0.36, 0.36]) {
              for (const dz of [-0.28, 0.22]) {
                const dial = new THREE.CylinderGeometry(0.16, 0.19, 0.18, 10);
                dial.translate(dx, 0.88, dz);
                parts.push(dial);
              }
            }
          } else if (isArith) {
            // Twin copper calculator bus lugs + rotary arithmetic drum
            for (const lx of [-0.52, 0.52]) {
              const lug = new THREE.CylinderGeometry(0.08, 0.1, 0.34, 8);
              lug.translate(lx, 0.78, d * 0.28);
              parts.push(lug);
            }
            const drum = new THREE.CylinderGeometry(0.12, 0.12, w * 0.54, 10);
            drum.rotateZ(Math.PI * 0.5);
            drum.translate(0, 0.84, 0.38);
            parts.push(drum);
          } else if (isDecider) {
            // Raised brass comparator relay bar separating dual LED banks
            const bar = new THREE.BoxGeometry(w * 0.66, 0.12, 0.14);
            bar.translate(0, 0.82, 0);
            const relay = new THREE.CylinderGeometry(0.12, 0.12, 0.22, 8);
            relay.translate(0, 0.88, 0);
            parts.push(bar, relay);
          } else {
            // Stepped selector rotary index dial
            const baseDial = new THREE.CylinderGeometry(0.32, 0.36, 0.16, 10);
            baseDial.translate(-0.1, 0.82, 0.12);
            const knob = new THREE.CylinderGeometry(0.18, 0.22, 0.2, 8);
            knob.translate(-0.1, 0.96, 0.12);
            parts.push(baseDial, knob);
          }
          return mergeGeos(parts);
        }),
        isArith ? mats.copper : mats.brass
      )
    );
    g.add(hardware);

    const ledMat = isArith
      ? mats.cyanGlow
      : isDecider
        ? mats.emeraldGlow
        : isSelector
          ? mats.rubyGlow
          : mats.hazardYellow;
    const display = new THREE.Mesh(
      getCachedGeo(`var_${variantItemId}_led`, () => {
        if (isConstant) {
          const bar = new THREE.BoxGeometry(w * 0.56, 0.08, 0.22);
          bar.translate(0, 0.82, -0.58);
          return bar;
        }
        if (isDecider) {
          // Dual split comparison LED windows
          const left = new THREE.BoxGeometry(w * 0.54, 0.09, d * 0.14);
          left.translate(0, 0.78, -0.44);
          const right = new THREE.BoxGeometry(w * 0.54, 0.09, d * 0.14);
          right.translate(0, 0.78, 0.44);
          return mergeGeos([left, right]);
        }
        if (isSelector) {
          const visor = new THREE.BoxGeometry(w * 0.54, 0.09, d * 0.18);
          visor.translate(0, 0.78, -0.52);
          const tip = new THREE.SphereGeometry(0.11, 8, 6);
          tip.translate(w * 0.28, 1.38, d * 0.32);
          return mergeGeos([visor, tip]);
        }
        const screen = new THREE.BoxGeometry(w * 0.58, 0.09, d * 0.32);
        screen.rotateX(-0.22);
        screen.translate(0, 0.78, -0.06);
        return screen;
      }),
      ledMat
    );
    g.add(display);
    return true;
  }

  if (variantItemId === 'small_lamp') {
    const post = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_small_lamp_post', () => {
          const parts: THREE.BufferGeometry[] = [];
          const foot = new THREE.CylinderGeometry(0.46, 0.56, 0.28, 8);
          foot.translate(0, 0.14, 0);
          const stem = new THREE.CylinderGeometry(0.14, 0.18, 1.18, 8);
          stem.translate(0, 0.82, 0);
          const collar = new THREE.CylinderGeometry(0.36, 0.24, 0.14, 8);
          collar.translate(0, 1.34, 0);
          parts.push(foot, stem, collar);
          // 4 slim protective lantern ribs framing the translucent glass dome without blocking top-down RGB glow!
          for (let i = 0; i < 4; i++) {
            const ang = (i * Math.PI) / 2 + Math.PI / 4;
            const rib = new THREE.BoxGeometry(0.045, 0.52, 0.045);
            rib.translate(Math.cos(ang) * 0.36, 1.62, Math.sin(ang) * 0.36);
            parts.push(rib);
          }
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(post);

    const finial = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_small_lamp_finial', () => {
          const ring = new THREE.TorusGeometry(0.35, 0.032, 6, 14);
          ring.rotateX(Math.PI * 0.5);
          ring.translate(0, 1.4, 0);
          const cap = new THREE.CylinderGeometry(0.05, 0.14, 0.16, 8);
          cap.translate(0, 2.02, 0);
          return mergeGeos([ring, cap]);
        }),
        mats.brass
      )
    );
    g.add(finial);

    const lampBulbMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xfef08a,
      emissiveIntensity: 1.5,
      roughness: 0.2,
      metalness: 0.05,
    });
    const bulb = new THREE.Mesh(
      getCachedGeo('var_small_lamp_bulb', () => {
        const sph = new THREE.SphereGeometry(0.28, 12, 10);
        sph.translate(0, 1.64, 0);
        return sph;
      }),
      lampBulbMat
    );
    g.add(bulb);
    g.userData.lampBulbMat = lampBulbMat;

    // Translucent glass lantern dome so RGB light shines brightly upward!
    const glassDome = new THREE.Mesh(
      getCachedGeo('var_small_lamp_glass', () => {
        const dome = new THREE.SphereGeometry(0.4, 12, 10);
        dome.scale(1, 1.12, 1);
        dome.translate(0, 1.66, 0);
        return dome;
      }),
      mats.labGlass
    );
    glassDome.renderOrder = 3;
    g.add(glassDome);
    return true;
  }

  if (variantItemId === 'power_switch') {
    const body = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_power_switch_body', () => {
          const base = chamferedBox(4.36, 0.42, 4.36, 0.12);
          base.translate(0, 0.21, 0);
          const housing = chamferedBox(3.4, 0.92, 2.8, 0.14);
          housing.translate(0, 0.84, 0);
          return mergeGeos([base, housing]);
        }),
        mats.steelDark
      )
    );
    g.add(body);

    // Ribbed high-voltage porcelain ceramic insulators on left & right terminals
    const insulators = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_power_switch_insulators', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const ix of [-1.35, 1.35]) {
            const core = new THREE.CylinderGeometry(0.24, 0.3, 1.32, 10);
            core.translate(ix, 1.16, 0);
            parts.push(core);
            for (const ry of [0.84, 1.14, 1.44]) {
              const skirt = new THREE.TorusGeometry(0.34, 0.075, 6, 14);
              skirt.rotateX(Math.PI * 0.5);
              skirt.translate(ix, ry, 0);
              parts.push(skirt);
            }
          }
          return mergeGeos(parts);
        }),
        mats.ceramicWhite
      )
    );
    g.add(insulators);

    const terminalCaps = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_power_switch_caps', () => {
          const leftCap = new THREE.CylinderGeometry(0.24, 0.24, 0.28, 10);
          leftCap.translate(-1.35, 1.9, 0);
          const rightCap = new THREE.CylinderGeometry(0.24, 0.24, 0.28, 10);
          rightCap.translate(1.35, 1.9, 0);
          // Forked right receiver clip
          const clipF = new THREE.BoxGeometry(0.22, 0.28, 0.08);
          clipF.translate(1.35, 2.02, -0.14);
          const clipB = new THREE.BoxGeometry(0.22, 0.28, 0.08);
          clipB.translate(1.35, 2.02, 0.14);
          return mergeGeos([leftCap, rightCap, clipF, clipB]);
        }),
        mats.copper
      )
    );
    g.add(terminalCaps);

    // Hinged copper knife blade pivoted at left terminal (swings up cleanly when open!)
    const bladePivot = new THREE.Group();
    bladePivot.position.set(-1.35, 1.94, 0);
    const bladeMesh = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_power_switch_blade', () => {
          const bar = new THREE.BoxGeometry(2.74, 0.18, 0.2);
          bar.translate(1.35, 0, 0);
          const grip = new THREE.CylinderGeometry(0.11, 0.11, 0.44, 8);
          grip.rotateX(Math.PI * 0.5);
          grip.translate(2.58, 0.14, 0);
          return mergeGeos([bar, grip]);
        }),
        mats.copper
      )
    );
    bladePivot.add(bladeMesh);
    g.add(bladePivot);
    g.userData.switchBlade = bladePivot;

    const ledMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x22c55e,
      emissiveIntensity: 1.4,
      roughness: 0.25,
      metalness: 0.1,
    });
    const led = new THREE.Mesh(
      getCachedGeo('var_power_switch_led', () => {
        // Raised top-deck status bar clearly visible from top-down camera + front bevel
        const topBar = new THREE.BoxGeometry(0.92, 0.16, 0.42);
        topBar.translate(0, 1.36, 0.92);
        return topBar;
      }),
      ledMat
    );
    g.add(led);
    g.userData.powerSwitchLedMat = ledMat;
    return true;
  }

  if (variantItemId === 'programmable_speaker') {
    const tower = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_speaker_tower', () => {
          const base = chamferedBox(1.88, 0.42, 1.88, 0.08);
          base.translate(0, 0.21, 0);
          const amp = chamferedBox(1.32, 0.88, 1.32, 0.08);
          amp.translate(0, 0.84, 0);
          const mast = new THREE.CylinderGeometry(0.16, 0.2, 0.78, 8);
          mast.translate(0, 1.62, 0);
          return mergeGeos([base, amp, mast]);
        }),
        mats.steelDark
      )
    );
    g.add(tower);

    // Front acoustic speaker grille + recessed dark horn throat so megaphone reads hollow!
    const throatAndGrille = new THREE.Mesh(
      getCachedGeo('var_speaker_throat', () => {
        const parts: THREE.BufferGeometry[] = [];
        const inner = new THREE.ConeGeometry(0.46, 0.72, 12);
        inner.rotateX(-Math.PI * 0.5);
        inner.translate(0, 2.04, 0.36);
        parts.push(inner);
        for (const gy of [0.64, 0.84, 1.04]) {
          const slot = new THREE.BoxGeometry(0.96, 0.08, 0.08);
          slot.translate(0, gy, 0.66);
          parts.push(slot);
        }
        return mergeGeos(parts);
      }),
      mats.darkVoid
    );
    g.add(throatAndGrille);

    const horn = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_speaker_horn', () => {
          const cone = new THREE.ConeGeometry(0.58, 1.08, 12);
          cone.rotateX(-Math.PI * 0.5);
          cone.translate(0, 2.04, 0.16);
          const lip = new THREE.TorusGeometry(0.57, 0.055, 6, 16);
          lip.translate(0, 2.04, 0.68);
          return mergeGeos([cone, lip]);
        }),
        mats.brass
      )
    );
    g.add(horn);

    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.1,
    });
    const beacon = new THREE.Mesh(
      getCachedGeo('var_speaker_beacon', () => {
        const sph = new THREE.SphereGeometry(0.22, 10, 8);
        sph.translate(0, 2.46, -0.18);
        return sph;
      }),
      beaconMat
    );
    g.add(beacon);
    g.userData.speakerBeaconMat = beaconMat;
    return true;
  }

  if (variantItemId === 'display_panel') {
    const tiltRad = -0.55;
    const frame = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_display_panel_frame', () => {
          const parts: THREE.BufferGeometry[] = [];
          const base = chamferedBox(1.92, 0.32, 1.92, 0.08);
          base.translate(0, 0.16, 0);
          const stand = chamferedBox(1.38, 0.58, 0.72, 0.06);
          stand.translate(0, 0.56, -0.22);
          parts.push(base, stand);
          // Rear cooling louvers on support pedestal
          for (const ly of [0.46, 0.64]) {
            const louver = new THREE.BoxGeometry(1.06, 0.08, 0.12);
            louver.translate(0, ly, -0.58);
            parts.push(louver);
          }
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(frame);

    const bezel = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_display_panel_bezel', () => {
          const shell = chamferedBox(1.86, 1.32, 0.24, 0.06);
          shell.rotateX(tiltRad);
          shell.translate(0, 1.18, 0.08);
          return shell;
        }),
        mats.steelLight
      )
    );
    g.add(bezel);

    const screen = new THREE.Mesh(
      getCachedGeo('var_display_panel_screen', () => {
        const scr = new THREE.BoxGeometry(1.52, 0.98, 0.08);
        scr.rotateX(tiltRad);
        scr.translate(0, 1.24, 0.16);
        return scr;
      }),
      mats.cyanGlow
    );
    g.add(screen);
    return true;
  }

  if (
    variantItemId === 'active_provider_chest' ||
    variantItemId === 'passive_provider_chest' ||
    variantItemId === 'storage_chest' ||
    variantItemId === 'buffer_chest' ||
    variantItemId === 'requester_chest'
  ) {
    const antennaH =
      variantItemId === 'active_provider_chest'
        ? 0.72
        : variantItemId === 'passive_provider_chest'
          ? 0.62
          : variantItemId === 'requester_chest'
            ? 0.56
            : variantItemId === 'buffer_chest'
              ? 0.48
              : 0.4;
    const crate = addCastReceive(
      new THREE.Mesh(
        getCachedGeo(`var_${variantItemId}_crate`, () => {
          const parts: THREE.BufferGeometry[] = [];
          const box = chamferedBox(1.54, 1.02, 1.54, 0.09);
          box.translate(0, 0.58, 0);
          parts.push(box);
          // Corner vertical reinforcement brackets
          for (const cx of [-0.72, 0.72]) {
            for (const cz of [-0.72, 0.72]) {
              const post = new THREE.BoxGeometry(0.18, 1.06, 0.18);
              post.translate(cx, 0.6, cz);
              parts.push(post);
            }
          }
          // Stamped side ribs
          for (const off of [-0.34, 0.34]) {
            const ribZ = new THREE.BoxGeometry(0.1, 0.76, 1.6);
            ribZ.translate(off, 0.58, 0);
            const ribX = new THREE.BoxGeometry(1.6, 0.76, 0.1);
            ribX.translate(0, 0.58, off);
            parts.push(ribZ, ribX);
          }
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(crate);

    const lid = addCastReceive(
      new THREE.Mesh(
        getCachedGeo(`var_${variantItemId}_lid`, () => {
          const top = chamferedBox(1.62, 0.24, 1.62, 0.06);
          top.translate(0, 1.18, 0);
          const band = new THREE.BoxGeometry(1.62, 0.14, 1.62);
          band.translate(0, 0.62, 0);
          return mergeGeos([top, band]);
        }),
        accentMat
      )
    );
    g.add(lid);
    accentMeshes.push(lid);

    const mast = addCastReceive(
      new THREE.Mesh(
        getCachedGeo(`var_${variantItemId}_mast`, () => {
          const pole = new THREE.CylinderGeometry(0.055, 0.085, antennaH, 8);
          pole.translate(0.48, 1.24 + antennaH * 0.5, -0.48);
          const collar = new THREE.TorusGeometry(0.12, 0.03, 6, 12);
          collar.rotateX(Math.PI * 0.5);
          collar.translate(0.48, 1.32, -0.48);
          return mergeGeos([pole, collar]);
        }),
        mats.steelLight
      )
    );
    g.add(mast);

    const orbMat =
      variantItemId === 'requester_chest'
        ? mats.cyanGlow
        : variantItemId === 'buffer_chest'
          ? mats.emeraldGlow
          : variantItemId === 'active_provider_chest'
            ? (mats.purpleGlow ?? mats.rubyGlow)
            : variantItemId === 'passive_provider_chest'
              ? mats.rubyGlow
              : mats.hazardYellow;
    const beaconOrb = new THREE.Mesh(
      getCachedGeo(`var_${variantItemId}_orb`, () => {
        const orb = new THREE.SphereGeometry(0.14, 8, 6);
        orb.translate(0.48, 1.26 + antennaH, -0.48);
        return orb;
      }),
      orbMat
    );
    g.add(beaconOrb);
    return true;
  }

  if (variantItemId === 'burner_mining_drill') {
    // Native 2x2 tile proportions (4.8m x 4.8m; tile centers at x = ±1.2, z = ±1.2; front edge z = -2.4)
    const halfTile = CAPYTORIO_TILE_SIZE * 0.5;
    const span = CAPYTORIO_TILE_SIZE * 2;

    // 1. Stepped cast-iron 2x2 base plinth + central drill bore collar
    const plinth = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_burner_drill_plinth', () => {
          const parts: THREE.BufferGeometry[] = [];
          const lower = chamferedBox(span - 0.36, 0.22, span - 0.36, 0.16);
          lower.translate(0, 0.11, 0);
          parts.push(lower);
          const upper = chamferedBox(span - 0.68, 0.14, span - 0.68, 0.14);
          upper.translate(0, 0.28, 0);
          parts.push(upper);
          const boltOff = span * 0.41;
          for (const bx of [-boltOff, boltOff]) {
            for (const bz of [-boltOff, boltOff]) {
              const bolt = new THREE.CylinderGeometry(0.14, 0.18, 0.22, 6);
              bolt.translate(bx, 0.16, bz);
              parts.push(bolt);
            }
          }
          const boreRing = new THREE.TorusGeometry(0.86, 0.13, 8, 16);
          boreRing.rotateX(Math.PI * 0.5);
          boreRing.translate(0, 0.4, 0.22);
          parts.push(boreRing);
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(plinth);

    // 2. Heavy riveted A-frame mining gantry & rear gear housing
    const frame = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_burner_drill_frame', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-1.42, 1.42]) {
            const legF = new THREE.BoxGeometry(0.28, 1.96, 0.34);
            legF.rotateX(0.14);
            legF.translate(sx, 1.24, -0.44);
            parts.push(legF);

            const legB = new THREE.BoxGeometry(0.28, 1.96, 0.34);
            legB.rotateX(-0.14);
            legB.translate(sx, 1.24, 0.88);
            parts.push(legB);

            const rail = new THREE.BoxGeometry(0.24, 0.22, 1.56);
            rail.translate(sx, 1.06, 0.22);
            parts.push(rail);
          }
          const frontTie = chamferedBox(3.2, 0.34, 0.42, 0.08);
          frontTie.translate(0, 2.16, -0.58);
          parts.push(frontTie);
          const rearBridge = chamferedBox(3.24, 0.48, 0.68, 0.1);
          rearBridge.translate(0, 2.2, 1.06);
          parts.push(rearBridge);
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    g.add(frame);

    // 3. Accent coal-iron top drive pods flanking the open central auger rotary pit
    const housing = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_burner_drill_housing', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-1.24, 1.24]) {
            const pod = chamferedBox(0.84, 0.56, 1.66, 0.12);
            pod.translate(sx, 2.22, 0.24);
            parts.push(pod);
          }
          const wellCollar = new THREE.TorusGeometry(0.76, 0.13, 8, 16);
          wellCollar.rotateX(Math.PI * 0.5);
          wellCollar.translate(0, 2.38, 0.22);
          parts.push(wellCollar);
          return mergeGeos(parts);
        }),
        accentMat
      )
    );
    g.add(housing);
    accentMeshes.push(housing);

    // 4. Spinning central helical auger + overhead rotary gear flywheel
    const augerGroup = new THREE.Group();
    augerGroup.position.set(0, 1.38, 0.22);
    const augerMesh = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_burner_drill_auger', () => {
          const parts: THREE.BufferGeometry[] = [];
          const shaft = new THREE.CylinderGeometry(0.22, 0.12, 1.92, 10);
          parts.push(shaft);
          const flightHeights = [-0.48, -0.08, 0.34];
          const flightRadii = [0.42, 0.56, 0.68];
          for (let i = 0; i < flightHeights.length; i++) {
            const ring = new THREE.TorusGeometry(flightRadii[i], 0.095, 6, 14);
            ring.rotateX(Math.PI * 0.5 + 0.18);
            ring.rotateY(i * 1.15);
            ring.translate(0, flightHeights[i], 0);
            parts.push(ring);
          }
          const flywheel = new THREE.TorusGeometry(0.62, 0.11, 8, 14);
          flywheel.rotateX(Math.PI * 0.5);
          flywheel.translate(0, 1.06, 0);
          parts.push(flywheel);
          for (let ti = 0; ti < 4; ti++) {
            const spoke = new THREE.BoxGeometry(1.18, 0.12, 0.16);
            spoke.rotateY((ti * Math.PI) / 4);
            spoke.translate(0, 1.06, 0);
            parts.push(spoke);
          }
          return mergeGeos(parts);
        }),
        mats.brass
      )
    );
    augerGroup.add(augerMesh);
    g.add(augerGroup);
    g.userData.spinPart = augerGroup;
    g.userData.spinBaseY = 1.38;

    // 5. Asymmetric ONE-SIDED ore output chute (centered squarely over Left tile x = -1.2; flips to +1.2)
    const chuteGroup = new THREE.Group();
    chuteGroup.position.set(-halfTile, 0, 0);

    const chuteHood = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_burner_drill_chute_hood', () => {
          const hood = chamferedBox(1.42, 0.64, 1.36, 0.1);
          hood.translate(0, 0.68, -1.68);
          return hood;
        }),
        mats.hazardYellow
      )
    );
    chuteGroup.add(chuteHood);

    const chuteFrame = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_burner_drill_chute_frame', () => {
          const parts: THREE.BufferGeometry[] = [];
          const deck = chamferedBox(1.56, 0.2, 1.48, 0.06);
          deck.translate(0, 0.34, -1.72);
          parts.push(deck);
          for (const sx of [-0.74, 0.74]) {
            const sideRail = new THREE.BoxGeometry(0.14, 0.44, 1.42);
            sideRail.translate(sx, 0.54, -1.72);
            parts.push(sideRail);
          }
          const lip = new THREE.BoxGeometry(1.24, 0.12, 0.24);
          lip.translate(0, 0.36, -2.42);
          parts.push(lip);
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    chuteGroup.add(chuteFrame);

    const chuteMouth = new THREE.Mesh(
      getCachedGeo('var_burner_drill_chute_mouth', () => new THREE.BoxGeometry(1.02, 0.42, 0.16)),
      mats.darkVoid
    );
    chuteMouth.position.set(0, 0.62, -2.36);
    chuteGroup.add(chuteMouth);

    g.add(chuteGroup);
    g.userData.asymmetricChute = chuteGroup;

    // Diagonal transfer ducts connecting center bore to whichever side chute is active
    const ductLeft = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_burner_drill_duct_left', () => {
          const duct = chamferedBox(0.92, 0.48, 1.42, 0.08);
          duct.rotateY(0.54);
          duct.translate(-0.62, 0.78, -0.74);
          return duct;
        }),
        mats.steelDark
      )
    );
    g.add(ductLeft);
    g.userData.asymmetricLeftPart = ductLeft;

    const ductRight = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_burner_drill_duct_right', () => {
          const duct = chamferedBox(0.92, 0.48, 1.42, 0.08);
          duct.rotateY(-0.54);
          duct.translate(0.62, 0.78, -0.74);
          return duct;
        }),
        mats.steelDark
      )
    );
    ductRight.visible = false;
    g.add(ductRight);
    g.userData.asymmetricRightPart = ductRight;

    // 6. Opposite-side coal burner firebox, ember grate & cast-iron exhaust smokestack (x = +1.15; flips to -1.15)
    const burnerSideGroup = new THREE.Group();
    burnerSideGroup.position.set(halfTile * 0.96, 0, 0);

    const firebox = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_burner_drill_firebox', () => {
          const parts: THREE.BufferGeometry[] = [];
          const box = chamferedBox(1.38, 1.18, 1.24, 0.1);
          box.translate(0, 0.92, -1.24);
          parts.push(box);
          const stack = new THREE.CylinderGeometry(0.24, 0.3, 1.56, 8);
          stack.translate(0.14, 2.28, -1.04);
          parts.push(stack);
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    burnerSideGroup.add(firebox);

    const stackCap = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_burner_drill_stack_cap', () => {
          const collar = new THREE.CylinderGeometry(0.32, 0.28, 0.2, 8);
          collar.translate(0.14, 3.06, -1.04);
          return collar;
        }),
        mats.brass
      )
    );
    burnerSideGroup.add(stackCap);

    const hearth = new THREE.Mesh(
      getCachedGeo('var_burner_drill_hearth', () => new THREE.BoxGeometry(0.84, 0.48, 0.14)),
      mats.furnaceHearthIdle
    );
    hearth.position.set(0, 0.76, -1.86);
    burnerSideGroup.add(hearth);
    g.userData.hearthMesh = hearth;

    g.add(burnerSideGroup);
    g.userData.asymmetricMirrorPart = burnerSideGroup;

    const lamp = new THREE.Mesh(
      getCachedGeo('var_burner_drill_lamp', () => new THREE.SphereGeometry(0.15, 8, 6)),
      mats.statusLampIdle
    );
    lamp.position.set(0, 2.52, -0.58);
    g.add(lamp);
    g.userData.statusLamp = lamp;
    return true;
  }

  if (variantItemId === 'pumpjack') {
    // Native 3x3 (7.5m x 7.5m) Classic mechanical nodding horsehead oil pumpjack
    const base = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_pumpjack_base_3x3', () => {
          const parts: THREE.BufferGeometry[] = [];
          const pad = chamferedBox(6.4, 0.36, 6.4, 0.14);
          pad.translate(0, 0.18, 0);
          parts.push(pad);
          const wellRing = new THREE.CylinderGeometry(1.05, 1.22, 0.34, 12);
          wellRing.translate(0, 0.44, -1.75);
          parts.push(wellRing);
          const motorBox = chamferedBox(2.2, 1.35, 1.85, 0.08);
          motorBox.translate(0, 1.02, 1.95);
          parts.push(motorBox);
          // Twin counterweight crank discs flanking rear gearbox
          for (const sx of [-1.26, 1.26]) {
            const crank = new THREE.CylinderGeometry(0.88, 0.88, 0.22, 12);
            crank.rotateZ(Math.PI * 0.5);
            crank.translate(sx, 1.15, 1.95);
            parts.push(crank);
          }
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(base);

    const frame = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_pumpjack_frame_3x3', () => {
          const parts: THREE.BufferGeometry[] = [];
          // A-frame Samson post legs converging at saddle pivot (y=3.55, z=0)
          for (const sx of [-1.25, 1.25]) {
            const frontLeg = new THREE.CylinderGeometry(0.18, 0.26, 3.55, 8);
            frontLeg.rotateX(0.32);
            frontLeg.rotateZ(sx > 0 ? 0.18 : -0.18);
            frontLeg.translate(sx * 0.78, 1.92, -0.58);
            parts.push(frontLeg);

            const rearLeg = new THREE.CylinderGeometry(0.18, 0.26, 3.55, 8);
            rearLeg.rotateX(-0.32);
            rearLeg.rotateZ(sx > 0 ? 0.18 : -0.18);
            rearLeg.translate(sx * 0.78, 1.92, 0.58);
            parts.push(rearLeg);
          }
          const saddle = chamferedBox(1.5, 0.36, 0.86, 0.06);
          saddle.translate(0, 3.45, 0);
          parts.push(saddle);
          // Wellhead Christmas-tree valve casing
          const wellHead = new THREE.CylinderGeometry(0.42, 0.56, 1.25, 10);
          wellHead.translate(0, 0.92, -1.75);
          parts.push(wellHead);
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    g.add(frame);

    const crudePipe = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_pumpjack_pipe_3x3', () => {
          const parts: THREE.BufferGeometry[] = [];
          const riser = new THREE.CylinderGeometry(0.24, 0.24, 1.4, 10);
          riser.translate(1.85, 0.85, -1.75);
          parts.push(riser);
          const feed = new THREE.CylinderGeometry(0.22, 0.22, 2.0, 10);
          feed.rotateZ(Math.PI * 0.5);
          feed.translate(0.95, 1.25, -1.75);
          parts.push(feed);
          const outRun = new THREE.CylinderGeometry(0.24, 0.24, 4.4, 10);
          outRun.rotateX(Math.PI * 0.5);
          outRun.translate(1.85, 0.62, 0.45);
          parts.push(outRun);
          const flange = new THREE.CylinderGeometry(0.42, 0.42, 0.22, 10);
          flange.rotateX(Math.PI * 0.5);
          flange.translate(1.85, 0.62, 2.72);
          parts.push(flange);
          return mergeGeos(parts);
        }),
        mats.copper
      )
    );
    g.add(crudePipe);

    const trim = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_pumpjack_trim_3x3', () => {
          const parts: THREE.BufferGeometry[] = [];
          const apron = chamferedBox(2.8, 0.16, 0.72, 0.04);
          apron.translate(0, 0.42, -2.92);
          parts.push(apron);
          const oilPool = new THREE.CylinderGeometry(0.84, 0.84, 0.08, 12);
          oilPool.translate(0, 0.62, -1.75);
          parts.push(oilPool);
          return mergeGeos(parts);
        }),
        mats.hazardYellow
      )
    );
    g.add(trim);

    // Animated nodding walking beam & iconic curved horsehead
    const beamGroup = new THREE.Group();
    beamGroup.position.set(0, 3.65, 0);

    const beamMetal = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_pumpjack_beam_3x3', () => {
          const parts: THREE.BufferGeometry[] = [];
          const girder = chamferedBox(0.62, 0.44, 4.35, 0.05);
          girder.translate(0, 0.16, -0.05);
          parts.push(girder);
          // Vertical sucker rod hanging from horsehead into wellhead
          const rod = new THREE.CylinderGeometry(0.08, 0.08, 2.35, 8);
          rod.translate(0, -1.25, -1.75);
          parts.push(rod);
          // Rear counterweight hammer
          const weight = chamferedBox(1.35, 0.72, 0.92, 0.08);
          weight.translate(0, 0.06, 1.98);
          parts.push(weight);
          // Twin pitman connecting arms down toward rear crank
          for (const sx of [-0.62, 0.62]) {
            const pitman = new THREE.CylinderGeometry(0.09, 0.09, 2.1, 8);
            pitman.translate(sx, -1.05, 1.92);
            parts.push(pitman);
          }
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    beamGroup.add(beamMetal);

    const horsehead = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_pumpjack_horsehead_3x3', () => {
          const parts: THREE.BufferGeometry[] = [];
          // Iconic curved pumpjack horsehead arc curving forward (-Z) over the wellhead
          const arc = new THREE.CylinderGeometry(
            1.12,
            1.12,
            0.76,
            12,
            1,
            false,
            Math.PI - Math.PI * 0.36,
            Math.PI * 0.72
          );
          arc.rotateZ(Math.PI * 0.5);
          arc.translate(0, 0.02, -1.3);
          parts.push(arc);
          const cap = chamferedBox(0.86, 0.24, 0.85, 0.05);
          cap.translate(0, 0.48, -1.98);
          parts.push(cap);
          return mergeGeos(parts);
        }),
        mats.hazardYellow
      )
    );
    beamGroup.add(horsehead);

    g.add(beamGroup);
    g.userData.spinPart = beamGroup;
    g.userData.spinBaseY = 3.65;
    g.userData.isPumpjackBeam = true;

    const lamp = new THREE.Mesh(
      getCachedGeo('var_pumpjack_lamp_3x3', () => new THREE.SphereGeometry(0.24, 8, 6)),
      mats.statusLampIdle
    );
    lamp.position.set(0, 4.25, 0);
    g.add(lamp);
    g.userData.statusLamp = lamp;
    return true;
  }

  if (variantItemId === 'centrifuge') {
    // Native 3x3 (7.5m x 7.5m) Classic Uranium Centrifuge: twin glowing spinning glass-shrouded rotor drums
    const base = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_centrifuge_base_3x3', () => {
          const parts: THREE.BufferGeometry[] = [];
          const slab = chamferedBox(6.7, 0.44, 6.7, 0.14);
          slab.translate(0, 0.22, 0);
          parts.push(slab);
          for (const sx of [-1.62, 1.62]) {
            const lowFlange = new THREE.CylinderGeometry(1.48, 1.56, 0.36, 14);
            lowFlange.translate(sx, 0.6, 0.15);
            parts.push(lowFlange);
            const topFlange = new THREE.CylinderGeometry(1.42, 1.48, 0.24, 14);
            topFlange.translate(sx, 3.05, 0.15);
            parts.push(topFlange);
          }
          const consoleRear = chamferedBox(5.6, 1.65, 1.35, 0.1);
          consoleRear.translate(0, 1.22, -2.25);
          parts.push(consoleRear);
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(base);

    const frame = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_centrifuge_frame_3x3', () => {
          const parts: THREE.BufferGeometry[] = [];
          // Structural cage struts around both drums
          for (const sx of [-1.62, 1.62]) {
            for (let i = 0; i < 4; i++) {
              const ang = (i * Math.PI) / 2 + Math.PI / 4;
              const strut = new THREE.CylinderGeometry(0.11, 0.11, 2.42, 6);
              strut.translate(sx + Math.cos(ang) * 1.38, 1.85, 0.15 + Math.sin(ang) * 1.38);
              parts.push(strut);
            }
          }
          const bridge = chamferedBox(4.1, 0.34, 1.15, 0.06);
          bridge.translate(0, 3.16, 0.15);
          parts.push(bridge);
          const consoleTop = chamferedBox(4.8, 0.45, 0.95, 0.06);
          consoleTop.translate(0, 2.24, -2.22);
          parts.push(consoleTop);
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    g.add(frame);

    const piping = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_centrifuge_pipes_3x3', () => {
          const parts: THREE.BufferGeometry[] = [];
          const cross = new THREE.CylinderGeometry(0.22, 0.22, 3.3, 10);
          cross.rotateZ(Math.PI * 0.5);
          cross.translate(0, 3.55, 0.15);
          parts.push(cross);
          for (const sx of [-1.62, 1.62]) {
            const riser = new THREE.CylinderGeometry(0.2, 0.2, 0.55, 8);
            riser.translate(sx, 3.35, 0.15);
            parts.push(riser);
            const feed = new THREE.CylinderGeometry(0.16, 0.16, 1.55, 8);
            feed.rotateX(Math.PI * 0.5);
            feed.translate(sx, 2.35, -1.15);
            parts.push(feed);
          }
          return mergeGeos(parts);
        }),
        mats.copper
      )
    );
    g.add(piping);

    const hazard = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_centrifuge_hazard_3x3', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-2.85, 2.85]) {
            for (const sz of [-2.85, 2.85]) {
              const bumper = chamferedBox(0.75, 0.52, 0.75, 0.06);
              bumper.translate(sx, 0.48, sz);
              parts.push(bumper);
            }
          }
          const apron = chamferedBox(3.4, 0.18, 0.65, 0.04);
          apron.translate(0, 0.48, 2.95);
          parts.push(apron);
          return mergeGeos(parts);
        }),
        mats.hazardYellow
      )
    );
    g.add(hazard);

    // Translucent glass shrouds surrounding both spinning uranium drums
    const glass = new THREE.Mesh(
      getCachedGeo('var_centrifuge_glass_3x3', () => {
        const parts: THREE.BufferGeometry[] = [];
        for (const sx of [-1.62, 1.62]) {
          const cyl = new THREE.CylinderGeometry(1.26, 1.26, 2.24, 14);
          cyl.translate(sx, 1.84, 0.15);
          parts.push(cyl);
        }
        return mergeGeos(parts);
      }),
      mats.labGlass
    );
    g.add(glass);

    // Twin high-speed counter-rotating glowing uranium rotor drums (animated via gearA / gearB)
    const rotorGeo = getCachedGeo('var_centrifuge_rotor_3x3', () => {
      const parts: THREE.BufferGeometry[] = [];
      const core = new THREE.CylinderGeometry(0.74, 0.74, 2.1, 10);
      parts.push(core);
      for (let i = 0; i < 6; i++) {
        const ang = (i * Math.PI) / 3;
        const fin = new THREE.BoxGeometry(0.18, 1.92, 0.42);
        fin.rotateY(ang);
        fin.translate(Math.sin(ang) * 0.82, 0, Math.cos(ang) * 0.82);
        parts.push(fin);
      }
      const capRing = new THREE.TorusGeometry(0.88, 0.14, 7, 14);
      capRing.rotateX(Math.PI * 0.5);
      capRing.translate(0, 1.05, 0);
      parts.push(capRing);
      return mergeGeos(parts);
    });
    const rotorL = new THREE.Mesh(rotorGeo, mats.emeraldGlow);
    rotorL.position.set(-1.62, 1.84, 0.15);
    g.add(rotorL);
    const rotorR = new THREE.Mesh(rotorGeo, mats.emeraldGlow);
    rotorR.position.set(1.62, 1.84, 0.15);
    g.add(rotorR);
    g.userData.gearA = rotorL;
    g.userData.gearB = rotorR;

    const lamp = new THREE.Mesh(
      getCachedGeo('var_centrifuge_lamp_3x3', () => new THREE.SphereGeometry(0.24, 8, 6)),
      mats.statusLampIdle
    );
    lamp.position.set(0, 3.85, 0.15);
    g.add(lamp);
    g.userData.statusLamp = lamp;
    return true;
  }

  if (variantItemId === 'steam_engine') {
    // Native 3x5 (7.5m x 12.5m) Classic horizontal reciprocating Steam Engine + un-squashed flywheel + dynamo
    const skid = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_steam_eng_skid_3x5', () => {
          const parts: THREE.BufferGeometry[] = [];
          const deck = chamferedBox(6.1, 0.44, 11.4, 0.14);
          deck.translate(0, 0.22, 0);
          parts.push(deck);
          // Front & rear steam-chamber saddles and crankcase
          for (const sz of [-4.2, -1.6, 1.6, 4.1]) {
            const saddle = chamferedBox(5.2, 0.65, 0.72, 0.06);
            saddle.translate(0, 0.72, sz);
            parts.push(saddle);
          }
          // Twin exposed piston guide rails between cylinders and flywheel
          for (const sx of [-1.45, 1.45]) {
            const rail = chamferedBox(0.42, 0.34, 3.4, 0.04);
            rail.translate(sx, 1.55, 0.55);
            parts.push(rail);
          }
          return mergeGeos(parts);
        }),
        mats.steelDark
      )
    );
    g.add(skid);

    // Painted horizontal dual-piston steam expansion chest (no coal firebox, no smokestack!)
    const chest = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_steam_eng_chest_3x5', () => {
          const parts: THREE.BufferGeometry[] = [];
          for (const sx of [-1.35, 1.35]) {
            const cyl = new THREE.CylinderGeometry(1.15, 1.15, 4.15, 14);
            cyl.rotateX(Math.PI * 0.5);
            cyl.translate(sx, 1.85, -2.85);
            parts.push(cyl);
            const cap = new THREE.SphereGeometry(1.15, 12, 8);
            cap.scale(1, 1, 0.42);
            cap.translate(sx, 1.85, -4.92);
            parts.push(cap);
          }
          const topChest = chamferedBox(3.4, 0.72, 3.2, 0.08);
          topChest.translate(0, 2.88, -2.85);
          parts.push(topChest);
          return mergeGeos(parts);
        }),
        accentMat
      )
    );
    g.add(chest);
    accentMeshes.push(chest);

    // Bright steelLight dynamo housing, crank bridge & end steam flanges
    const dynamo = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_steam_eng_dynamo_3x5', () => {
          const parts: THREE.BufferGeometry[] = [];
          const housing = new THREE.CylinderGeometry(1.55, 1.62, 3.25, 14);
          housing.rotateX(Math.PI * 0.5);
          housing.translate(-0.25, 1.95, 3.45);
          parts.push(housing);
          // Crank axle housing & bearing caps
          const axleBox = chamferedBox(4.4, 1.05, 1.25, 0.08);
          axleBox.translate(0, 1.65, 1.55);
          parts.push(axleBox);
          // Front & rear cooling ribs on steam cylinders
          for (const sz of [-4.2, -2.85, -1.5]) {
            const band = chamferedBox(5.15, 0.24, 0.34, 0.04);
            band.translate(0, 1.85, sz);
            parts.push(band);
          }
          return mergeGeos(parts);
        }),
        mats.steelLight
      )
    );
    g.add(dynamo);

    // Copper steam inlet/outlet pipe ports (exact 3x5 +/-Z ends) & dynamo stator coils
    const copperParts = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_steam_eng_copper_3x5', () => {
          const parts: THREE.BufferGeometry[] = [];
          // Front (-Z) & rear (+Z) steam passthrough pipe flanges
          for (const sz of [-5.72, 5.72]) {
            const stub = new THREE.CylinderGeometry(0.46, 0.46, 0.72, 10);
            stub.rotateX(Math.PI * 0.5);
            stub.translate(0, 0.85, sz);
            parts.push(stub);
            const collar = new THREE.CylinderGeometry(0.64, 0.64, 0.22, 10);
            collar.rotateX(Math.PI * 0.5);
            collar.translate(0, 0.85, sz + (sz < 0 ? -0.22 : 0.22));
            parts.push(collar);
          }
          // Overhead copper steam header pipes & pressure dome
          const header = new THREE.CylinderGeometry(0.28, 0.28, 4.4, 10);
          header.rotateX(Math.PI * 0.5);
          header.translate(0, 3.42, -2.65);
          parts.push(header);
          const valveDome = new THREE.CylinderGeometry(0.54, 0.64, 0.52, 10);
          valveDome.translate(0, 3.55, -2.85);
          parts.push(valveDome);
          // Exposed copper dynamo winding bands
          for (const sz of [2.55, 3.45, 4.35]) {
            const coil = new THREE.TorusGeometry(1.62, 0.14, 7, 16);
            coil.translate(-0.25, 1.95, sz);
            parts.push(coil);
          }
          // Exposed reciprocating connecting rods
          for (const sx of [-1.35, 1.35]) {
            const rod = new THREE.CylinderGeometry(0.16, 0.16, 2.35, 8);
            rod.rotateX(Math.PI * 0.5);
            rod.translate(sx, 1.85, 0.25);
            parts.push(rod);
          }
          return mergeGeos(parts);
        }),
        mats.copper
      )
    );
    g.add(copperParts);

    // True circular un-squashed spoked brass flywheel spinning cleanly around X
    const flywheel = addCastReceive(
      new THREE.Mesh(
        getCachedGeo('var_steam_eng_flywheel_3x5', () => {
          const parts: THREE.BufferGeometry[] = [];
          const rim = new THREE.TorusGeometry(1.68, 0.2, 9, 20);
          rim.rotateY(Math.PI * 0.5);
          parts.push(rim);
          const hub = new THREE.CylinderGeometry(0.46, 0.46, 0.52, 10);
          hub.rotateZ(Math.PI * 0.5);
          parts.push(hub);
          for (let s = 0; s < 6; s++) {
            const spoke = new THREE.CylinderGeometry(0.11, 0.11, 3.16, 6);
            spoke.rotateX((s * Math.PI) / 6);
            parts.push(spoke);
          }
          return mergeGeos(parts);
        }),
        mats.brass
      )
    );
    flywheel.position.set(2.38, 2.02, 1.55);
    g.add(flywheel);
    g.userData.flywheel = flywheel;
    return true;
  }

  return false;
}
