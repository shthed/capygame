import {
  ICON_INK,
  svgArmor,
  svgFluidBarrel,
  svgModule,
  svgSciencePack,
} from './CapytorioIconPrimitives';

const INK = ICON_INK;

function orePile(fill: string, accent = '#ffffff', accentOpacity = '0.32', extra = ''): string {
  return (
    `<polygon points="7,17 4.5,11 9.5,6.5 15,8 17.5,14 13,18.5" fill="${fill}" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" />` +
    `<polygon points="12.5,18 11,12.5 16,10.5 19.5,14.5 17,18.5" fill="${fill}" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round" />` +
    `<polygon points="9.5,6.5 12,11 7.2,11.5" fill="${accent}" opacity="${accentOpacity}" />` +
    extra
  );
}

function crystalCluster(fill: string, hi: string): string {
  return (
    `<polygon points="9.5,19.2 7.2,11.8 11.4,4.2 14.6,10.8 13.4,19.2" fill="${fill}" stroke="${INK}" stroke-width="1.35" stroke-linejoin="round" />` +
    `<polygon points="13.5,19.2 13,12.4 17.4,8 19.2,14.4 16.8,19.2" fill="${fill}" stroke="${INK}" stroke-width="1.25" stroke-linejoin="round" />` +
    `<polygon points="6.2,19.2 4.6,13.6 7.8,9.8 9.8,14.6 9.2,19.2" fill="${hi}" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round" />` +
    `<path d="M11.4 5.5L10.2 12.2" stroke="${hi}" stroke-width="1.2" stroke-linecap="round" />`
  );
}

function asteroidChunk(veinColor: string, rockColor = '#334155'): string {
  return (
    `<polygon points="6.2,18 3.8,11.5 7.5,5.5 14.8,4.6 20,9.5 18.6,16.8 12.5,19.4" fill="${rockColor}" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" />` +
    `<polygon points="8.4,9.2 11.6,7.4 12.4,11 9.2,12.2" fill="${veinColor}" stroke="${INK}" stroke-width="0.8" />` +
    `<polygon points="14.2,12.4 17.2,11.4 16.8,15.2 13.8,15.8" fill="${veinColor}" stroke="${INK}" stroke-width="0.8" />` +
    `<circle cx="9.6" cy="15.4" r="1.4" fill="${veinColor}" />`
  );
}

function plateSlab(fill: string, sheen = '#ffffff', extra = ''): string {
  return (
    `<polygon points="4,14.5 9,7 20,7.5 15.5,16.5" fill="${fill}" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" />` +
    `<polygon points="4,14.5 15.5,16.5 15.5,18.8 4,16.8" fill="#1b1d22" opacity="0.55" />` +
    `<path d="M8.5 9.5L16.5 9.8" stroke="${sheen}" stroke-width="1.4" stroke-linecap="round" opacity="0.55" />` +
    extra
  );
}

function circuitBoard(fill: string, chipColor = '#1b1d22', traceColor = '#fde047', extra = ''): string {
  return (
    `<rect x="4" y="4.5" width="16" height="15" rx="1.6" fill="${fill}" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="8.4" y="8.4" width="7.2" height="7.2" rx="0.9" fill="${chipColor}" stroke="#f4b054" stroke-width="1.1" />` +
    `<path d="M6.2 7H8.4M15.6 7H17.8M6.2 12H8.4M15.6 12H17.8M6.2 17H8.4M15.6 17H17.8" stroke="${traceColor}" stroke-width="1.4" stroke-linecap="round" />` +
    extra
  );
}

function fuelCell(glowColor: string, bodyColor = '#334155', extra = ''): string {
  return (
    `<rect x="6.5" y="4" width="11" height="16" rx="2" fill="${bodyColor}" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="8.8" y="6.8" width="6.4" height="10.4" rx="1" fill="${glowColor}" stroke="${INK}" stroke-width="1" />` +
    `<path d="M6.5 8.5H17.5M6.5 15.5H17.5" stroke="#1e293b" stroke-width="1.5" />` +
    extra
  );
}

function tileBlock(fill: string, accent: string, pattern = ''): string {
  return (
    `<rect x="4" y="4.5" width="16" height="15" rx="1.5" fill="${fill}" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M4 12H20M12 4.5V19.5" stroke="${accent}" stroke-width="1.15" opacity="0.65" />` +
    pattern
  );
}

function wireSpool(color: string): string {
  return (
    `<circle cx="12" cy="12" r="7.4" stroke="${color}" stroke-width="3.2" />` +
    `<circle cx="12" cy="12" r="7.4" stroke="${INK}" stroke-width="1" />` +
    `<circle cx="12" cy="12" r="4" stroke="${color}" stroke-width="2.2" />` +
    `<circle cx="12" cy="12" r="2.2" fill="#181a1f" />`
  );
}

function ammoMagazine(bandColor: string, tipColor = '#facc15'): string {
  return (
    `<path d="M5.5 18.5L7.2 7.5H16.8L18.5 18.5H5.5Z" fill="#334155" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" />` +
    `<path d="M8.5 7.5L9.5 4.2L10.5 7.5M11.5 7.5L12 4L12.5 7.5M13.5 7.5L14.5 4.2L15.5 7.5" stroke="${tipColor}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" />` +
    `<rect x="7.5" y="11" width="9" height="4.2" rx="0.6" fill="${bandColor}" stroke="${INK}" stroke-width="1" />`
  );
}

function seedPod(fill: string, leaf = '#4ade80'): string {
  return (
    `<ellipse cx="12" cy="14" rx="5.2" ry="4.4" fill="${fill}" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M12 9.6C10.2 6.8 7.6 5.6 5.8 6.4C6.6 8.8 8.8 9.8 12 9.6Z" fill="${leaf}" stroke="${INK}" stroke-width="1" />` +
    `<path d="M12 9.6C13.8 6.8 16.4 5.6 18.2 6.4C17.4 8.8 15.2 9.8 12 9.6Z" fill="${leaf}" stroke="${INK}" stroke-width="1" />`
  );
}

/**
 * Dedicated canonical 24x24 SVG icons for all 184 non-placeable Capytorio items.
 */
export const CAPYTORIO_ITEM_ICON_SVGS: Readonly<Record<string, string>> = {
  // =========================================================================
  // 1. RAW RESOURCES, ORES, CRYSTALS, ASTEROIDS, FLORA & FAUNA (34)
  // =========================================================================
  iron_ore: orePile('#60a5fa', '#dbeafe', '0.45'),
  copper_ore: orePile('#fb923c', '#fed7aa', '0.42'),
  coal: orePile('#3f3f46', '#94a3b8', '0.28'),
  stone: orePile('#a8a29e', '#f5f5f4', '0.36'),
  uranium_ore: orePile('#22c55e', '#bbf7d0', '0.55', `<circle cx="11.5" cy="13" r="1.4" fill="#fef08a" />`),
  wood:
    `<rect x="4" y="12" width="16" height="5.5" rx="2.4" fill="#92400e" stroke="${INK}" stroke-width="1.35" />` +
    `<rect x="6" y="7" width="14" height="5.5" rx="2.4" fill="#b45309" stroke="${INK}" stroke-width="1.35" />` +
    `<ellipse cx="6.5" cy="14.7" rx="2" ry="2.5" fill="#d6b07c" stroke="${INK}" stroke-width="1" />` +
    `<ellipse cx="8.2" cy="9.7" rx="1.9" ry="2.4" fill="#d6b07c" stroke="${INK}" stroke-width="1" />`,
  orange:
    `<circle cx="12" cy="13.2" r="6.8" fill="#f97316" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M12 6.4C12.3 4.3 14 3.1 16.4 3.5C15.8 5.5 14.1 6.6 12 6.4Z" fill="#45b649" stroke="${INK}" stroke-width="1" />` +
    `<circle cx="9.5" cy="11" r="1.6" fill="#fed7aa" opacity="0.65" />`,
  yuzu_sap:
    `<path d="M9.6 4.5H14.4V8.5C17 9.6 18.2 12.2 18.2 14.6C18.2 17.6 15.5 19.6 12 19.6C8.5 19.6 5.8 17.6 5.8 14.6C5.8 12.2 7 9.6 9.6 8.5V4.5Z" fill="#facc15" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="8.6" y="3" width="6.8" height="2" rx="0.6" fill="#a16207" stroke="${INK}" stroke-width="1" />` +
    `<circle cx="10" cy="14" r="1.5" fill="#fef9c3" />`,
  raw_fish:
    `<path d="M4.2 12C6.8 7.8 12.5 7 16.8 10.6L20.4 7.8V16.2L16.8 13.4C12.5 17 6.8 16.2 4.2 12Z" fill="#38bdf8" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" />` +
    `<circle cx="8.2" cy="11.2" r="1.2" fill="#0f172a" />` +
    `<path d="M11.6 9.4C12.5 11.2 12.5 12.8 11.6 14.6" stroke="#bae6fd" stroke-width="1.3" stroke-linecap="round" />`,
  calcite: crystalCluster('#f8fafc', '#cbd5e1'),
  tungsten_ore: orePile('#6366f1', '#c7d2fe', '0.45'),
  scrap:
    `<rect x="4.5" y="10.5" width="9" height="8" rx="1.2" fill="#7c3aed" stroke="${INK}" stroke-width="1.3" transform="rotate(-12 9 14.5)" />` +
    `<circle cx="15.2" cy="9.8" r="4.2" stroke="#c084fc" stroke-width="2.2" stroke-dasharray="2.4 1.4" />` +
    `<circle cx="15.2" cy="9.8" r="1.5" fill="#18181b" />` +
    `<path d="M7.5 8.5L13.5 16.5" stroke="#e2e8f0" stroke-width="1.5" stroke-linecap="round" />`,
  holmium_ore: crystalCluster('#e879f9', '#fae8ff'),
  ice: crystalCluster('#7dd3fc', '#f0f9ff'),
  carbon: orePile('#1e293b', '#64748b', '0.42'),
  metallic_asteroid_chunk: asteroidChunk('#cbd5e1', '#334155'),
  carbonic_asteroid_chunk: asteroidChunk('#64748b', '#1e293b'),
  oxide_asteroid_chunk: asteroidChunk('#7dd3fc', '#334155'),
  promethium_asteroid_chunk: asteroidChunk('#fb7185', '#27272a'),
  yuzu_melon:
    `<ellipse cx="12" cy="13.4" rx="7.2" ry="6" fill="#f59e0b" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M8.5 8.2C9.5 11.8 9.5 15 8.5 18.6M15.5 8.2C14.5 11.8 14.5 15 15.5 18.6" stroke="#b45309" stroke-width="1.2" />` +
    `<path d="M12 7.4C12.5 5 14.2 3.8 16.2 4.2" stroke="#45b649" stroke-width="1.8" stroke-linecap="round" />`,
  lotus_nut:
    `<path d="M5 13C5 8.5 8 5.5 12 5.5C16 5.5 19 8.5 19 13C19 16.8 15.8 19.4 12 19.4C8.2 19.4 5 16.8 5 13Z" fill="#84cc16" stroke="${INK}" stroke-width="1.4" />` +
    `<circle cx="9.2" cy="12" r="1.4" fill="#365314" /><circle cx="14.8" cy="12" r="1.4" fill="#365314" /><circle cx="12" cy="15.4" r="1.4" fill="#365314" />`,
  yuzu_melon_seed: seedPod('#d97706', '#facc15'),
  lotus_nut_seed: seedPod('#65a30d', '#a3e635'),
  yuzu_mash:
    `<path d="M4.5 12.5H19.5C19 17 16 19.5 12 19.5C8 19.5 5 17 4.5 12.5Z" fill="#334155" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M5.5 12.5C6.5 9.2 9.5 8.2 12 9C14.5 8.2 17.5 9.2 18.5 12.5H5.5Z" fill="#fbbf24" stroke="${INK}" stroke-width="1.2" />` +
    `<circle cx="10" cy="10.8" r="1.1" fill="#fef08a" /><circle cx="14.2" cy="10.6" r="1" fill="#f59e0b" />`,
  lotus_jelly:
    `<path d="M5.5 18.5C5.5 11.5 8 7.5 12 7.5C16 7.5 18.5 11.5 18.5 18.5H5.5Z" fill="#a3e635" stroke="${INK}" stroke-width="1.4" />` +
    `<ellipse cx="10.2" cy="11.2" rx="1.6" ry="1.1" fill="#ecfccb" opacity="0.85" />` +
    `<path d="M4.5 18.5H19.5" stroke="#365314" stroke-width="1.6" stroke-linecap="round" />`,
  bio_nectar:
    `<path d="M9.6 4.2H14.4V8.4C17 9.6 18.2 12 18.2 14.6C18.2 17.6 15.5 19.6 12 19.6C8.5 19.6 5.8 17.6 5.8 14.6C5.8 12 7 9.6 9.6 8.4V4.2Z" fill="#ec4899" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="8.6" y="2.8" width="6.8" height="2" rx="0.6" fill="#f9a8d4" stroke="${INK}" stroke-width="1" />` +
    `<circle cx="10.2" cy="14.2" r="1.6" fill="#fbcfe8" />`,
  nutrients:
    `<circle cx="9.2" cy="14.2" r="4.2" fill="#22c55e" stroke="${INK}" stroke-width="1.35" />` +
    `<circle cx="15" cy="14.2" r="4.2" fill="#4ade80" stroke="${INK}" stroke-width="1.35" />` +
    `<circle cx="12" cy="9.4" r="4.2" fill="#16a34a" stroke="${INK}" stroke-width="1.35" />` +
    `<circle cx="11.5" cy="8.4" r="1.2" fill="#dcfce7" />`,
  spoilage:
    `<path d="M5 17.8C5 13.5 7.5 11.2 12 11.2C16.5 11.2 19 13.5 19 17.8H5Z" fill="#71717a" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M9 9.5C9 7.8 10.2 7 10.2 5.4M14.5 9.5C14.5 7.8 15.7 7 15.7 5.4" stroke="#a3e635" stroke-width="1.5" stroke-linecap="round" />`,
  iron_bacteria:
    `<ellipse cx="9.2" cy="11" rx="3.4" ry="2.2" transform="rotate(-28 9.2 11)" fill="#60a5fa" stroke="${INK}" stroke-width="1.25" />` +
    `<ellipse cx="14.8" cy="14.2" rx="3.6" ry="2.3" transform="rotate(24 14.8 14.2)" fill="#93c5fd" stroke="${INK}" stroke-width="1.25" />` +
    `<circle cx="14.5" cy="7.6" r="1.7" fill="#bfdbfe" stroke="${INK}" stroke-width="1" />`,
  copper_bacteria:
    `<ellipse cx="9.2" cy="11" rx="3.4" ry="2.2" transform="rotate(-28 9.2 11)" fill="#f97316" stroke="${INK}" stroke-width="1.25" />` +
    `<ellipse cx="14.8" cy="14.2" rx="3.6" ry="2.3" transform="rotate(24 14.8 14.2)" fill="#fdba74" stroke="${INK}" stroke-width="1.25" />` +
    `<circle cx="14.5" cy="7.6" r="1.7" fill="#fed7aa" stroke="${INK}" stroke-width="1" />`,
  swamp_pup:
    `<ellipse cx="12.5" cy="14.5" rx="6.2" ry="3.4" fill="#86efac" stroke="${INK}" stroke-width="1.35" />` +
    `<circle cx="7.4" cy="10.4" r="3.4" fill="#4ade80" stroke="${INK}" stroke-width="1.35" />` +
    `<ellipse cx="9.6" cy="11" rx="1.3" ry="2.2" fill="#166534" stroke="${INK}" stroke-width="0.9" />` +
    `<circle cx="6.2" cy="9.8" r="0.9" fill="#0f172a" />` +
    `<path d="M18.4 13.6L20.5 11.4" stroke="#4ade80" stroke-width="1.8" stroke-linecap="round" />`,
  sausage_pup:
    `<ellipse cx="12.5" cy="14.5" rx="6.4" ry="3.3" fill="#d97706" stroke="${INK}" stroke-width="1.35" />` +
    `<circle cx="7.4" cy="10.4" r="3.4" fill="#f59e0b" stroke="${INK}" stroke-width="1.35" />` +
    `<ellipse cx="9.6" cy="11.2" rx="1.4" ry="2.3" fill="#7c2d12" stroke="${INK}" stroke-width="0.9" />` +
    `<circle cx="6.1" cy="9.8" r="0.9" fill="#0f172a" />` +
    `<path d="M18.6 13.6L20.6 11.2" stroke="#f59e0b" stroke-width="1.8" stroke-linecap="round" />`,
  tree_seed: seedPod('#4ade80', '#16a34a'),

  // =========================================================================
  // 2. PLATES, BEAMS, INTERMEDIATES, FUELS, BARRELS & TILES (46 + 9 barrels)
  // =========================================================================
  iron_plate: plateSlab('#cbd5e1', '#ffffff'),
  copper_plate: plateSlab('#f97316', '#fed7aa'),
  steel_plate:
    `<path d="M4 7.5H20V10.5H14V13.5H20V16.5H4V13.5H10V10.5H4V7.5Z" fill="#94a3b8" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" />` +
    `<path d="M6 9H18" stroke="#e2e8f0" stroke-width="1.2" stroke-linecap="round" />`,
  stone_brick:
    `<polygon points="4,13.5 9.5,7.5 20,7.5 14.5,13.5" fill="#d6d3d1" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round" />` +
    `<polygon points="4,13.5 14.5,13.5 14.5,17.5 4,17.5" fill="#a8a29e" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round" />` +
    `<polygon points="14.5,13.5 20,7.5 20,11.5 14.5,17.5" fill="#78716c" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round" />`,
  iron_gear_wheel:
    `<path d="M10.4 3.5H13.6L14.2 6L16.3 6.9L18.4 5.5L20.5 7.6L19.1 9.7L20 11.8L22.5 12.4V15.6L20 16.2L19.1 18.3L20.5 20.4L18.4 22.5L16.3 21.1L14.2 22L13.6 24.5H10.4L9.8 22L7.7 21.1L5.6 22.5L3.5 20.4L4.9 18.3L4 16.2L1.5 15.6V12.4L4 11.8L4.9 9.7L3.5 7.6L5.6 5.5L7.7 6.9L9.8 6L10.4 3.5Z" transform="translate(0 -1.5) scale(0.95) translate(0.6 0.6)" fill="#cbd5e1" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" />` +
    `<circle cx="12" cy="12" r="3.4" fill="#181a1f" stroke="${INK}" stroke-width="1.3" />`,
  iron_stick:
    `<path d="M5.2 17.5L15.2 5.5" stroke="#94a3b8" stroke-width="3.2" stroke-linecap="round" />` +
    `<path d="M8.8 18.5L18.8 6.5" stroke="#cbd5e1" stroke-width="3.2" stroke-linecap="round" />` +
    `<path d="M9.5 10.5L14.5 13.5" stroke="#334155" stroke-width="2.4" stroke-linecap="round" />`,
  copper_cable: wireSpool('#f97316'),
  electronic_circuit: circuitBoard('#22c55e', '#1b1d22', '#fde047'),
  advanced_circuit: circuitBoard('#ef4444', '#18181b', '#fed7aa', `<circle cx="12" cy="12" r="1.4" fill="#f97316" />`),
  processing_unit: circuitBoard('#2563eb', '#0f172a', '#67e8f9', `<rect x="10.2" y="10.2" width="3.6" height="3.6" fill="#38bdf8" />`),
  plastic_bar:
    `<rect x="4" y="7" width="16" height="4.8" rx="1.4" fill="#f8fafc" stroke="${INK}" stroke-width="1.3" />` +
    `<rect x="4" y="12.6" width="16" height="4.8" rx="1.4" fill="#e2e8f0" stroke="${INK}" stroke-width="1.3" />`,
  sulfur: orePile('#fde047', '#fef9c3', '0.55'),
  battery:
    `<rect x="5.5" y="6.5" width="13" height="13" rx="1.6" fill="#06b6d4" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="7.5" y="4" width="3" height="2.8" rx="0.5" fill="#e2e8f0" stroke="${INK}" stroke-width="1" />` +
    `<rect x="13.5" y="4" width="3" height="2.8" rx="0.5" fill="#f59e0b" stroke="${INK}" stroke-width="1" />` +
    `<path d="M12.5 9.2L10 13.2H12L11.2 16.8L14.2 12.6H12.1L12.5 9.2Z" fill="#fef08a" stroke="${INK}" stroke-width="0.7" />`,
  explosives:
    `<rect x="5" y="7.5" width="4.4" height="11.5" rx="1.2" fill="#dc2626" stroke="${INK}" stroke-width="1.25" />` +
    `<rect x="9.8" y="7.5" width="4.4" height="11.5" rx="1.2" fill="#ef4444" stroke="${INK}" stroke-width="1.25" />` +
    `<rect x="14.6" y="7.5" width="4.4" height="11.5" rx="1.2" fill="#dc2626" stroke="${INK}" stroke-width="1.25" />` +
    `<path d="M5 12H19M5 15.2H19" stroke="#18181b" stroke-width="1.5" />` +
    `<path d="M12 7.5V4.8L15 3.6" stroke="#fde047" stroke-width="1.5" stroke-linecap="round" />`,
  solid_fuel:
    `<polygon points="4.5,10.5 12,6 19.5,10.5 19.5,16.5 12,20 4.5,16.5" fill="#334155" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" />` +
    `<path d="M4.5 10.5L12 14L19.5 10.5M12 14V20" stroke="#64748b" stroke-width="1.2" />` +
    `<circle cx="12" cy="10" r="1.8" fill="#f97316" />`,
  engine_unit:
    `<rect x="5" y="9" width="14" height="9" rx="1.4" fill="#94a3b8" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M7 9L9 5.5H11.5V9M17 9L15 5.5H12.5V9" fill="#64748b" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round" />` +
    `<circle cx="12" cy="13.5" r="2.6" fill="#1e293b" stroke="#e2e8f0" stroke-width="1.1" />`,
  electric_engine_unit:
    `<rect x="5" y="9" width="14" height="9" rx="1.4" fill="#ef4444" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M7 9L9 5.5H11.5V9M17 9L15 5.5H12.5V9" fill="#94a3b8" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round" />` +
    `<path d="M12.6 10.4L10.4 13.6H12L11.2 16.4L13.8 13H12.2L12.6 10.4Z" fill="#fef08a" />`,
  bee_frame:
    `<ellipse cx="12" cy="13" rx="5.4" ry="4" fill="#334155" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M7.5 8L11 10.5M16.5 8L13 10.5" stroke="#facc15" stroke-width="1.6" stroke-linecap="round" />` +
    `<path d="M9.5 10.2V15.8M14.5 10.2V15.8" stroke="#f59e0b" stroke-width="1.3" />` +
    `<circle cx="12" cy="13" r="1.6" fill="#facc15" />`,
  low_density_structure:
    `<polygon points="4.5,17.5 12,5 19.5,17.5" fill="none" stroke="#f59e0b" stroke-width="2.6" stroke-linejoin="round" />` +
    `<polygon points="4.5,17.5 12,5 19.5,17.5" fill="none" stroke="${INK}" stroke-width="0.9" stroke-linejoin="round" />` +
    `<path d="M8.2 11.2H15.8M12 5V17.5" stroke="#fde68a" stroke-width="1.5" />`,
  rocket_fuel:
    `<rect x="5.5" y="5" width="13" height="14.5" rx="2" fill="#facc15" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M12 8.2C14 10.2 14.5 12.2 13.8 14C13.2 15.4 10.8 15.4 10.2 14C9.5 12.2 10 10.2 12 8.2Z" fill="#ef4444" stroke="${INK}" stroke-width="0.9" />` +
    `<circle cx="12" cy="13.2" r="1.2" fill="#fef08a" />`,
  rocket_part:
    `<path d="M12 3.4L16.2 9.4V16.8H7.8V9.4L12 3.4Z" fill="#f97316" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" />` +
    `<path d="M7.8 13.5L4.8 18H7.8M16.2 13.5L19.2 18H16.2" fill="#ef4444" stroke="${INK}" stroke-width="1.1" />` +
    `<circle cx="12" cy="11" r="2.1" fill="#bae6fd" stroke="${INK}" stroke-width="1" />`,
  nuclear_fuel: fuelCell('#4ade80', '#166534', `<circle cx="12" cy="12" r="2" fill="#fef08a" />`),
  uranium_235: crystalCluster('#22c55e', '#bbf7d0'),
  uranium_238: crystalCluster('#15803d', '#86efac'),
  uranium_fuel_cell: fuelCell('#4ade80', '#334155', `<path d="M10.5 8.5V15.5M13.5 8.5V15.5" stroke="#ecfccb" stroke-width="1.2" />`),
  depleted_uranium_fuel_cell: fuelCell('#64748b', '#1e293b', `<path d="M9.5 9.5L14.5 14.5M14.5 9.5L9.5 14.5" stroke="#94a3b8" stroke-width="1.2" />`),
  barrel: svgFluidBarrel('#cbd5e1', 'empty'),
  water_barrel: svgFluidBarrel('#0ea5e9', 'droplet'),
  crude_oil_barrel: svgFluidBarrel('#4c1d95', 'droplet'),
  heavy_oil_barrel: svgFluidBarrel('#b45309', 'droplet'),
  light_oil_barrel: svgFluidBarrel('#f59e0b', 'droplet'),
  petroleum_gas_barrel: svgFluidBarrel('#9333ea', 'gas'),
  lubricant_barrel: svgFluidBarrel('#16a34a', 'droplet'),
  sulfuric_acid_barrel: svgFluidBarrel('#eab308', 'acid'),
  fluoroketone_cold_barrel: svgFluidBarrel('#14b8a6', 'cold'),
  fluoroketone_hot_barrel: svgFluidBarrel('#84cc16', 'hot'),
  concrete: tileBlock('#9ca3af', '#475569'),
  hazard_concrete:
    `<rect x="4" y="4.5" width="16" height="15" rx="1.4" fill="#6b7280" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M4.5 11.5L11.5 4.5H15L4.5 15V11.5ZM10 19.5L19.5 10V13.5L13.5 19.5H10ZM4.5 18L18 4.5H19.5V6.5L6.5 19.5H4.5V18Z" fill="#eab308" />` +
    `<rect x="4" y="4.5" width="16" height="15" rx="1.4" stroke="${INK}" stroke-width="1.4" />`,
  refined_concrete: tileBlock('#6b7280', '#cbd5e1', `<rect x="7.5" y="8" width="9" height="8" rx="0.8" stroke="#e2e8f0" stroke-width="1" />`),
  refined_hazard_concrete:
    `<rect x="4" y="4.5" width="16" height="15" rx="1.4" fill="#374151" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M4.5 11.5L11.5 4.5H15L4.5 15V11.5ZM10 19.5L19.5 10V13.5L13.5 19.5H10ZM4.5 18L18 4.5H19.5V6.5L6.5 19.5H4.5V18Z" fill="#facc15" />` +
    `<rect x="4" y="4.5" width="16" height="15" rx="1.4" stroke="${INK}" stroke-width="1.4" />`,
  landfill:
    `<rect x="4" y="5" width="16" height="14" rx="1.6" fill="#65a30d" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M4 13.5H20" stroke="#78350f" stroke-width="2.6" />` +
    `<circle cx="8.5" cy="9.2" r="1.4" fill="#a8a29e" /><circle cx="15" cy="9.6" r="1.6" fill="#d6d3d1" />`,
  repair_pack:
    `<path d="M7.5 17.5L15.5 9.5M14.5 5.2C16.2 4.6 18 5.2 18.8 6.8C17.4 7.4 16.6 8.2 17.2 9.6C18.6 9 19.2 10.4 18.6 11.8L14.2 7.4C13.8 6.4 14 5.6 14.5 5.2Z" stroke="#38bdf8" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />` +
    `<circle cx="7.2" cy="17.8" r="2.2" fill="#facc15" stroke="${INK}" stroke-width="1.1" />`,
  tungsten_carbide: plateSlab('#475569', '#94a3b8', `<path d="M9.5 12.2H14.5" stroke="#f97316" stroke-width="1.6" stroke-linecap="round" />`),
  tungsten_plate: plateSlab('#334155', '#cbd5e1'),
  holmium_plate: plateSlab('#e879f9', '#fae8ff'),
  superconductor: circuitBoard('#0284c7', '#0f172a', '#67e8f9', `<path d="M7.5 12H16.5" stroke="#e0f2fe" stroke-width="2" stroke-linecap="round" />`),
  supercapacitor:
    `<rect x="5.5" y="6.2" width="13" height="13.2" rx="1.8" fill="#db2777" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="7.5" y="3.8" width="3" height="2.6" rx="0.5" fill="#f5d0fe" stroke="${INK}" stroke-width="1" />` +
    `<rect x="13.5" y="3.8" width="3" height="2.6" rx="0.5" fill="#38bdf8" stroke="${INK}" stroke-width="1" />` +
    `<circle cx="12" cy="12.8" r="3" fill="#fdf2f8" stroke="${INK}" stroke-width="1" />`,
  carbon_fiber:
    `<rect x="4" y="4.5" width="16" height="15" rx="1.6" fill="#1e293b" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M5 9L9 5M5 15L15 5M9 19L19 9M15 19L19 15" stroke="#64748b" stroke-width="1.7" />`,
  lithium: crystalCluster('#e2e8f0', '#ffffff'),
  lithium_plate: plateSlab('#e2e8f0', '#ffffff', `<circle cx="12" cy="11.5" r="1.4" fill="#38bdf8" />`),
  quantum_processor: circuitBoard('#0891b2', '#0f172a', '#a5f3fc', `<circle cx="12" cy="12" r="2.2" fill="#e879f9" />`),
  fusion_power_cell: fuelCell('#38bdf8', '#1e3a8a', `<circle cx="12" cy="12" r="2.3" fill="#ffffff" />`),
  space_platform_foundation: tileBlock('#cbd5e1', '#475569', `<circle cx="7.5" cy="8" r="1" fill="#38bdf8" /><circle cx="16.5" cy="16" r="1" fill="#38bdf8" />`),
  space_platform_starter_pack:
    `<rect x="4" y="5" width="16" height="14" rx="2" fill="#1e3a8a" stroke="${INK}" stroke-width="1.4" />` +
    `<polygon points="12,7 16,12 12,17 8,12" fill="#93c5fd" stroke="${INK}" stroke-width="1.1" />` +
    `<circle cx="12" cy="12" r="1.8" fill="#fef08a" />`,
  ice_platform: tileBlock('#bae6fd', '#38bdf8', `<path d="M7.5 8.5L16.5 15.5M16.5 8.5L7.5 15.5" stroke="#ffffff" stroke-width="1.2" />`),
  foundation: tileBlock('#475569', '#1e293b', `<rect x="6.5" y="7" width="11" height="10" rx="1" stroke="#f59e0b" stroke-width="1.2" />`),
  artificial_yuzu_soil:
    `<rect x="4" y="5" width="16" height="14" rx="1.6" fill="#4a3b2c" stroke="${INK}" stroke-width="1.4" />` +
    `<circle cx="8.5" cy="10" r="2.2" fill="#f59e0b" stroke="${INK}" stroke-width="0.9" />` +
    `<circle cx="15" cy="14" r="2.4" fill="#fbbf24" stroke="${INK}" stroke-width="0.9" />`,
  artificial_lotus_soil:
    `<rect x="4" y="5" width="16" height="14" rx="1.6" fill="#4a3b2c" stroke="${INK}" stroke-width="1.4" />` +
    `<circle cx="8.5" cy="10" r="2.2" fill="#84cc16" stroke="${INK}" stroke-width="0.9" />` +
    `<circle cx="15" cy="14" r="2.4" fill="#a3e635" stroke="${INK}" stroke-width="0.9" />`,
  overgrowth_yuzu_soil:
    `<rect x="4" y="5" width="16" height="14" rx="1.6" fill="#365314" stroke="${INK}" stroke-width="1.4" />` +
    `<circle cx="8.5" cy="10" r="2.2" fill="#f59e0b" stroke="${INK}" stroke-width="0.9" />` +
    `<circle cx="15" cy="14" r="2.4" fill="#fbbf24" stroke="${INK}" stroke-width="0.9" />` +
    `<path d="M7 15.5C9.5 13 13 10.5 17 8.5" stroke="#4ade80" stroke-width="1.6" stroke-linecap="round" />`,
  overgrowth_lotus_soil:
    `<rect x="4" y="5" width="16" height="14" rx="1.6" fill="#365314" stroke="${INK}" stroke-width="1.4" />` +
    `<circle cx="8.5" cy="10" r="2.2" fill="#84cc16" stroke="${INK}" stroke-width="0.9" />` +
    `<circle cx="15" cy="14" r="2.4" fill="#a3e635" stroke="${INK}" stroke-width="0.9" />` +
    `<path d="M7 15.5C9.5 13 13 10.5 17 8.5" stroke="#4ade80" stroke-width="1.6" stroke-linecap="round" />`,

  // =========================================================================
  // 3. MODULES (12 — Speed, Efficiency, Productivity, Quality T1-T3)
  // =========================================================================
  speed_module: svgModule('#38bdf8', 'speed', 1),
  speed_module_2: svgModule('#0284c7', 'speed', 2),
  speed_module_3: svgModule('#0369a1', 'speed', 3),
  efficiency_module: svgModule('#22c55e', 'efficiency', 1),
  efficiency_module_2: svgModule('#16a34a', 'efficiency', 2),
  efficiency_module_3: svgModule('#15803d', 'efficiency', 3),
  productivity_module: svgModule('#f97316', 'productivity', 1),
  productivity_module_2: svgModule('#ea580c', 'productivity', 2),
  productivity_module_3: svgModule('#c2410c', 'productivity', 3),
  quality_module: svgModule('#f59e0b', 'quality', 1),
  quality_module_2: svgModule('#d97706', 'quality', 2),
  quality_module_3: svgModule('#b45309', 'quality', 3),

  // =========================================================================
  // 4. ROBOTS, ARMOR, EQUIPMENT, WEAPONS, AMMO, CAPSULES & PLANNERS (71)
  // =========================================================================
  forager_bee:
    `<ellipse cx="9.2" cy="7.5" rx="3.2" ry="1.9" transform="rotate(-24 9.2 7.5)" fill="#e0f2fe" stroke="${INK}" stroke-width="1" opacity="0.9" />` +
    `<ellipse cx="14.8" cy="7.5" rx="3.2" ry="1.9" transform="rotate(24 14.8 7.5)" fill="#e0f2fe" stroke="${INK}" stroke-width="1" opacity="0.9" />` +
    `<ellipse cx="12" cy="13.2" rx="5.6" ry="4.2" fill="#f59e0b" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M9.6 9.5V16.9M12.4 9.2V17.2M15.1 10.1V16.3" stroke="#18181b" stroke-width="1.4" />` +
    `<circle cx="8" cy="12.6" r="1.4" fill="#fef3c7" stroke="${INK}" stroke-width="0.8" />`,
  worker_bee:
    `<ellipse cx="9.2" cy="7.5" rx="3.2" ry="1.9" transform="rotate(-24 9.2 7.5)" fill="#e0f2fe" stroke="${INK}" stroke-width="1" opacity="0.9" />` +
    `<ellipse cx="14.8" cy="7.5" rx="3.2" ry="1.9" transform="rotate(24 14.8 7.5)" fill="#e0f2fe" stroke="${INK}" stroke-width="1" opacity="0.9" />` +
    `<ellipse cx="12" cy="13.2" rx="5.6" ry="4.2" fill="#facc15" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M9.6 9.5V16.9M12.4 9.2V17.2M15.1 10.1V16.3" stroke="#18181b" stroke-width="1.4" />` +
    `<circle cx="8" cy="12.6" r="1.4" fill="#38bdf8" stroke="${INK}" stroke-width="0.8" />`,
  defender_bee_capsule:
    `<ellipse cx="8.6" cy="7.2" rx="3.1" ry="1.8" transform="rotate(-22 8.6 7.2)" fill="#86efac" stroke="${INK}" stroke-width="1" />` +
    `<ellipse cx="15.4" cy="7.2" rx="3.1" ry="1.8" transform="rotate(22 15.4 7.2)" fill="#86efac" stroke="${INK}" stroke-width="1" />` +
    `<ellipse cx="12" cy="13.4" rx="5.5" ry="4.4" fill="#eab308" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M9.4 9.7V17.1M12.2 9.2V17.6M14.9 10.2V16.6" stroke="${INK}" stroke-width="1.35" />` +
    `<circle cx="12" cy="13.4" r="1.4" fill="#86efac" stroke="${INK}" stroke-width="0.7" />`,
  distractor_bee_capsule:
    `<ellipse cx="8.6" cy="7.2" rx="3.1" ry="1.8" transform="rotate(-22 8.6 7.2)" fill="#fde047" stroke="${INK}" stroke-width="1" />` +
    `<ellipse cx="15.4" cy="7.2" rx="3.1" ry="1.8" transform="rotate(22 15.4 7.2)" fill="#fde047" stroke="${INK}" stroke-width="1" />` +
    `<ellipse cx="12" cy="13.4" rx="5.5" ry="4.4" fill="#22d3ee" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M9.4 9.7V17.1M12.2 9.2V17.6M14.9 10.2V16.6" stroke="${INK}" stroke-width="1.35" />` +
    `<circle cx="12" cy="13.4" r="1.4" fill="#fde047" stroke="${INK}" stroke-width="0.7" />`,
  destroyer_bee_capsule:
    `<ellipse cx="8.6" cy="7.2" rx="3.1" ry="1.8" transform="rotate(-22 8.6 7.2)" fill="#38bdf8" stroke="${INK}" stroke-width="1" />` +
    `<ellipse cx="15.4" cy="7.2" rx="3.1" ry="1.8" transform="rotate(22 15.4 7.2)" fill="#38bdf8" stroke="${INK}" stroke-width="1" />` +
    `<ellipse cx="12" cy="13.4" rx="5.5" ry="4.4" fill="#a855f7" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M9.4 9.7V17.1M12.2 9.2V17.6M14.9 10.2V16.6" stroke="${INK}" stroke-width="1.35" />` +
    `<circle cx="12" cy="13.4" r="1.4" fill="#38bdf8" stroke="${INK}" stroke-width="0.7" />`,

  // Ammo, Shells, Rockets & Grenades
  firearm_magazine: ammoMagazine('#eab308', '#fde047'),
  piercing_rounds_magazine: ammoMagazine('#ef4444', '#fb923c'),
  uranium_rounds_magazine: ammoMagazine('#4ade80', '#bef264'),
  shotgun_shell:
    `<rect x="5" y="7" width="5.5" height="11.5" rx="1" fill="#dc2626" stroke="${INK}" stroke-width="1.3" />` +
    `<rect x="13.5" y="7" width="5.5" height="11.5" rx="1" fill="#dc2626" stroke="${INK}" stroke-width="1.3" />` +
    `<rect x="5" y="15.5" width="5.5" height="3" fill="#facc15" stroke="${INK}" stroke-width="1.1" />` +
    `<rect x="13.5" y="15.5" width="5.5" height="3" fill="#facc15" stroke="${INK}" stroke-width="1.1" />`,
  piercing_shotgun_shell:
    `<rect x="5" y="7" width="5.5" height="11.5" rx="1" fill="#ea580c" stroke="${INK}" stroke-width="1.3" />` +
    `<rect x="13.5" y="7" width="5.5" height="11.5" rx="1" fill="#ea580c" stroke="${INK}" stroke-width="1.3" />` +
    `<rect x="5" y="15.5" width="5.5" height="3" fill="#38bdf8" stroke="${INK}" stroke-width="1.1" />` +
    `<rect x="13.5" y="15.5" width="5.5" height="3" fill="#38bdf8" stroke="${INK}" stroke-width="1.1" />`,
  cannon_shell:
    `<path d="M8.5 19.5V10.5C8.5 7 10.2 4 12 3.5C13.8 4 15.5 7 15.5 10.5V19.5H8.5Z" fill="#94a3b8" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M8.5 13H15.5" stroke="#facc15" stroke-width="2.2" />` +
    `<rect x="8.5" y="16.5" width="7" height="3" fill="#d97706" stroke="${INK}" stroke-width="1.1" />`,
  explosive_cannon_shell:
    `<path d="M8.5 19.5V10.5C8.5 7 10.2 4 12 3.5C13.8 4 15.5 7 15.5 10.5V19.5H8.5Z" fill="#64748b" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M8.5 13H15.5" stroke="#ef4444" stroke-width="2.4" />` +
    `<rect x="8.5" y="16.5" width="7" height="3" fill="#d97706" stroke="${INK}" stroke-width="1.1" />`,
  uranium_cannon_shell:
    `<path d="M8.5 19.5V10.5C8.5 7 10.2 4 12 3.5C13.8 4 15.5 7 15.5 10.5V19.5H8.5Z" fill="#84cc16" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M8.5 13H15.5" stroke="#facc15" stroke-width="2.2" />` +
    `<rect x="8.5" y="16.5" width="7" height="3" fill="#d97706" stroke="${INK}" stroke-width="1.1" />`,
  explosive_uranium_cannon_shell:
    `<path d="M8.5 19.5V10.5C8.5 7 10.2 4 12 3.5C13.8 4 15.5 7 15.5 10.5V19.5H8.5Z" fill="#84cc16" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M8.5 13H15.5" stroke="#ef4444" stroke-width="2.4" />` +
    `<rect x="8.5" y="16.5" width="7" height="3" fill="#d97706" stroke="${INK}" stroke-width="1.1" />`,
  artillery_shell:
    `<path d="M7.5 19.6V10.8C7.5 6.8 9.6 3.5 12 3C14.4 3.5 16.5 6.8 16.5 10.8V19.6H7.5Z" fill="#dc2626" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M7.5 12.2H16.5" stroke="#facc15" stroke-width="2.2" />` +
    `<rect x="7.5" y="16.2" width="9" height="3.4" fill="#b45309" stroke="${INK}" stroke-width="1.1" />`,
  rocket:
    `<path d="M12 3.5C14.6 5.8 15.2 9.2 15.2 13.5L17.6 16.5H14.8L14.4 19H9.6L9.2 16.5H6.4L8.8 13.5C8.8 9.2 9.4 5.8 12 3.5Z" fill="#f97316" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" />` +
    `<rect x="9.6" y="10.2" width="4.8" height="2.4" fill="#e2e8f0" />`,
  explosive_rocket:
    `<path d="M12 3.5C14.8 5.8 15.5 9.2 15.5 13.5L18 16.5H15L14.5 19H9.5L9 16.5H6L8.5 13.5C8.5 9.2 9.2 5.8 12 3.5Z" fill="#ef4444" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" />` +
    `<circle cx="12" cy="11" r="2.2" fill="#fed7aa" stroke="${INK}" stroke-width="1.1" />`,
  atomic_bomb:
    `<path d="M12 3.5C14.8 5.8 15.5 9.2 15.5 13.5L18 16.5H15L14.5 19H9.5L9 16.5H6L8.5 13.5C8.5 9.2 9.2 5.8 12 3.5Z" fill="#22c55e" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" />` +
    `<circle cx="12" cy="11" r="2.4" fill="#fef08a" stroke="${INK}" stroke-width="1.1" />`,
  capture_robot_rocket:
    `<path d="M12 3.5C14.6 5.8 15.2 9.2 15.2 13.5L17.6 16.5H14.8L14.4 19H9.6L9.2 16.5H6.4L8.8 13.5C8.8 9.2 9.4 5.8 12 3.5Z" fill="#10b981" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" />` +
    `<circle cx="12" cy="11" r="2.2" fill="#ecfdf5" stroke="#065f46" stroke-width="1" />`,
  flamethrower_ammo:
    `<rect x="6.2" y="6.2" width="11.6" height="13.2" rx="2.4" fill="#ea580c" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="9.5" y="3.6" width="5" height="2.8" rx="0.6" fill="#cbd5e1" stroke="${INK}" stroke-width="1" />` +
    `<path d="M12 9.4C13.6 11 14 12.6 13.4 14.2C12.8 15.4 11.2 15.4 10.6 14.2C10 12.6 10.4 11 12 9.4Z" fill="#fef08a" />`,
  tesla_ammo:
    `<rect x="6.5" y="5.5" width="11" height="14" rx="2" fill="#0284c7" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M12.8 8.2L9.6 13H12L11 17L14.4 12.2H12L12.8 8.2Z" fill="#e0f2fe" />`,
  railgun_ammo:
    `<rect x="5.5" y="8.5" width="13" height="7" rx="1.6" fill="#1e3a8a" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M4.2 12H19.8" stroke="#22d3ee" stroke-width="2.4" stroke-linecap="round" />` +
    `<polygon points="17.5,9.5 21,12 17.5,14.5" fill="#e0f2fe" stroke="${INK}" stroke-width="0.9" />`,
  grenade:
    `<circle cx="11.5" cy="13.5" r="5.6" fill="#65a30d" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M7.5 11.5H15.5M7.5 15.5H15.5M11.5 8V19" stroke="${INK}" stroke-width="1" opacity="0.5" />` +
    `<rect x="9.8" y="5.5" width="3.4" height="2.6" rx="0.5" fill="#94a3b8" stroke="${INK}" stroke-width="1" />` +
    `<path d="M13.2 6.2H16.5L18 11.5" stroke="#cbd5e1" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />` +
    `<circle cx="8" cy="6.2" r="1.4" stroke="#facc15" stroke-width="1.1" />`,
  cluster_grenade:
    `<circle cx="9" cy="14" r="4.2" fill="#dc2626" stroke="${INK}" stroke-width="1.3" />` +
    `<circle cx="15" cy="14" r="4.2" fill="#ea580c" stroke="${INK}" stroke-width="1.3" />` +
    `<circle cx="12" cy="10.2" r="4.2" fill="#ef4444" stroke="${INK}" stroke-width="1.3" />` +
    `<rect x="10.3" y="4.2" width="3.4" height="2.2" rx="0.5" fill="#cbd5e1" stroke="${INK}" stroke-width="1" />`,
  cliff_explosives:
    `<rect x="6.5" y="7" width="11" height="12.5" rx="2" fill="#dc2626" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M6.5 11H17.5M6.5 15.5H17.5" stroke="#facc15" stroke-width="1.8" />` +
    `<path d="M12 7V4.5L15 3.5" stroke="#fde047" stroke-width="1.5" stroke-linecap="round" />` +
    `<circle cx="16" cy="3.8" r="1.3" fill="#fb923c" />`,
  poison_capsule:
    `<rect x="6.5" y="4.8" width="11" height="14.4" rx="5.5" fill="#84cc16" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M6.5 12H17.5" stroke="${INK}" stroke-width="1.4" />` +
    `<circle cx="12" cy="9" r="2.1" fill="#fef08a" /><circle cx="12" cy="15.2" r="1.6" fill="#ecfccb" />`,
  slowdown_capsule:
    `<rect x="6.5" y="4.8" width="11" height="14.4" rx="5.5" fill="#0284c7" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M6.5 12H17.5" stroke="${INK}" stroke-width="1.4" />` +
    `<circle cx="12" cy="9" r="2.1" fill="#bae6fd" /><circle cx="12" cy="15.2" r="1.6" fill="#e0f2fe" />`,

  // Handheld Weapons (8)
  pistol:
    `<path d="M5.5 8.5H17.5V11.5H11.5L10.2 17.5H7.2L8.4 11.5H5.5V8.5Z" fill="#94a3b8" stroke="${INK}" stroke-width="1.35" stroke-linejoin="round" />` +
    `<rect x="13" y="11.5" width="1.6" height="2.2" rx="0.5" fill="#334155" stroke="${INK}" stroke-width="1" />` +
    `<path d="M7.5 10H16" stroke="#e2e8f0" stroke-width="1.1" stroke-linecap="round" opacity="0.55" />`,
  submachine_gun:
    `<path d="M4 8.5H19V11.5H14.5V14.5H12V11.5H9.5L8.2 17.5H5.5L6.5 11.5H4V8.5Z" fill="#64748b" stroke="${INK}" stroke-width="1.35" stroke-linejoin="round" />` +
    `<rect x="13" y="11.5" width="2.4" height="5.2" rx="0.6" fill="#334155" stroke="${INK}" stroke-width="1" />` +
    `<path d="M7.5 10H16" stroke="#e2e8f0" stroke-width="1.1" stroke-linecap="round" opacity="0.55" />`,
  shotgun:
    `<path d="M3.5 13.5L7 10.5H19.5V12.8H11L9.5 14.2L6 16.8L3.5 13.5Z" fill="#92400e" stroke="${INK}" stroke-width="1.35" stroke-linejoin="round" />` +
    `<rect x="11" y="9" width="8.5" height="2.2" rx="0.6" fill="#94a3b8" stroke="${INK}" stroke-width="1.1" />` +
    `<rect x="12" y="12" width="4.5" height="1.8" rx="0.5" fill="#b45309" stroke="${INK}" stroke-width="1" />`,
  combat_shotgun:
    `<path d="M3.5 13.5L7 10.5H19.5V12.8H11L9.5 14.2L6 16.8L3.5 13.5Z" fill="#475569" stroke="${INK}" stroke-width="1.35" stroke-linejoin="round" />` +
    `<rect x="11" y="9" width="8.5" height="2.2" rx="0.6" fill="#cbd5e1" stroke="${INK}" stroke-width="1.1" />` +
    `<rect x="12" y="12" width="4.5" height="1.8" rx="0.5" fill="#f97316" stroke="${INK}" stroke-width="1" />`,
  flamethrower:
    `<rect x="4" y="9.5" width="12.5" height="4.2" rx="1.2" fill="#b45309" stroke="${INK}" stroke-width="1.35" />` +
    `<rect x="5.5" y="13.5" width="5.5" height="4.5" rx="1.4" fill="#ea580c" stroke="${INK}" stroke-width="1.2" />` +
    `<path d="M16.5 11.6H19.2" stroke="#94a3b8" stroke-width="2.2" stroke-linecap="round" />` +
    `<path d="M19 8.5C20.5 10.2 20.5 12.8 18.8 14.2C18.2 12.6 18.2 10.5 19 8.5Z" fill="#fde047" stroke="#f97316" stroke-width="0.9" />`,
  rocket_launcher:
    `<path d="M4.5 14.5L15 5.5L18.5 9L8 18L4.5 14.5Z" fill="#4d7c0f" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" />` +
    `<path d="M15.5 5L19.5 4.5L19 8.5" fill="#ef4444" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round" />` +
    `<rect x="9.5" y="12.5" width="3" height="4.8" rx="0.7" fill="#334155" stroke="${INK}" stroke-width="1.1" />`,
  teslagun:
    `<path d="M4 10H19.5V13.8H11.5L9.5 17.5H6.5L8 13.8H4V10Z" fill="#0f766e" stroke="${INK}" stroke-width="1.35" stroke-linejoin="round" />` +
    `<path d="M7 11.9H19" stroke="#5eead4" stroke-width="1.7" stroke-linecap="round" />` +
    `<path d="M13.5 7.5L11.5 11.5H14L12.5 15.8" stroke="#fef08a" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" />`,
  railgun:
    `<path d="M4 10H19.5V13.8H11.5L9.5 17.5H6.5L8 13.8H4V10Z" fill="#1e3a8a" stroke="${INK}" stroke-width="1.35" stroke-linejoin="round" />` +
    `<path d="M7 11.9H19" stroke="#93c5fd" stroke-width="1.7" stroke-linecap="round" />` +
    `<path d="M14 7.5V16M17 7.5V16" stroke="#38bdf8" stroke-width="1.3" stroke-linecap="round" />`,

  // Armors (6)
  light_armor: svgArmor('#94a3b8', 1),
  heavy_armor: svgArmor('#64748b', 2),
  modular_armor: svgArmor('#475569', 3),
  power_armor: svgArmor('#3b82f6', 4),
  power_armor_mk2: svgArmor('#9333ea', 5),
  mech_armor: svgArmor('#ec4899', 6),

  // Personal Equipment Grid Modules (16)
  solar_panel_equipment:
    `<rect x="4" y="5" width="16" height="14" rx="1.8" fill="#1e3a8a" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M9.3 5V19M14.7 5V19M4 9.7H20M4 14.3H20" stroke="#93c5fd" stroke-width="1.15" />`,
  fission_reactor_equipment:
    `<rect x="4" y="4.5" width="16" height="15" rx="2" fill="#14532d" stroke="${INK}" stroke-width="1.4" />` +
    `<circle cx="12" cy="12" r="4.4" fill="#22c55e" stroke="${INK}" stroke-width="1.2" />` +
    `<circle cx="12" cy="12" r="1.8" fill="#fef08a" />`,
  fusion_reactor_equipment:
    `<rect x="4" y="4.5" width="16" height="15" rx="2" fill="#0c4a6e" stroke="${INK}" stroke-width="1.4" />` +
    `<circle cx="12" cy="12" r="4.6" fill="#0ea5e9" stroke="#bae6fd" stroke-width="1.3" />` +
    `<circle cx="12" cy="12" r="2" fill="#ffffff" />`,
  battery_equipment:
    `<rect x="6.5" y="5" width="11" height="14.5" rx="1.6" fill="#38bdf8" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="9.5" y="3" width="5" height="2" rx="0.6" fill="#e2e8f0" stroke="${INK}" stroke-width="1.1" />` +
    `<path d="M13 8.5L9.8 13H12.2L11 16.5L14.2 12H11.8L13 8.5Z" fill="#fef08a" />`,
  battery_mk2_equipment:
    `<rect x="6.5" y="5" width="11" height="14.5" rx="1.6" fill="#0284c7" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="9.5" y="3" width="5" height="2" rx="0.6" fill="#facc15" stroke="${INK}" stroke-width="1.1" />` +
    `<path d="M13 8.2L9.8 12.6H12.2L11 16L14.2 11.6H11.8L13 8.2Z" fill="#fef08a" />` +
    `<circle cx="10.4" cy="17.5" r="1" fill="#facc15" /><circle cx="13.6" cy="17.5" r="1" fill="#facc15" />`,
  battery_mk3_equipment:
    `<rect x="6.5" y="5" width="11" height="14.5" rx="1.6" fill="#7c3aed" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="9.5" y="3" width="5" height="2" rx="0.6" fill="#38bdf8" stroke="${INK}" stroke-width="1.1" />` +
    `<path d="M13 8.2L9.8 12.6H12.2L11 16L14.2 11.6H11.8L13 8.2Z" fill="#fef08a" />` +
    `<circle cx="9.2" cy="17.5" r="0.95" fill="#facc15" /><circle cx="12" cy="17.5" r="0.95" fill="#facc15" /><circle cx="14.8" cy="17.5" r="0.95" fill="#facc15" />`,
  exoskeleton_equipment:
    `<path d="M8.5 4.2H15.5V7.5L13.2 12.5L16.5 18.8H13.2L10.8 14L8.5 18.8H5.5L8.8 12.5L8.5 4.2Z" fill="#f59e0b" stroke="${INK}" stroke-width="1.35" stroke-linejoin="round" />` +
    `<circle cx="11.8" cy="12.2" r="1.7" fill="#e2e8f0" stroke="${INK}" stroke-width="0.9" />`,
  personal_beeport_equipment:
    `<rect x="3.5" y="4" width="17" height="16" rx="2.2" fill="#334155" stroke="${INK}" stroke-width="1.4" />` +
    `<polygon points="12,6.5 16.8,9.2 16.8,14.8 12,17.5 7.2,14.8 7.2,9.2" fill="#f59e0b" stroke="${INK}" stroke-width="1.2" />` +
    `<path d="M9.4 11H14.6M9.4 13.4H14.6" stroke="#18181b" stroke-width="1.2" stroke-linecap="round" />`,
  personal_beeport_mk2_equipment:
    `<rect x="3.5" y="4" width="17" height="16" rx="2.2" fill="#78350f" stroke="${INK}" stroke-width="1.4" />` +
    `<polygon points="12,6.5 16.8,9.2 16.8,14.8 12,17.5 7.2,14.8 7.2,9.2" fill="#facc15" stroke="${INK}" stroke-width="1.2" />` +
    `<path d="M9.4 11H14.6M9.4 13.4H14.6" stroke="#18181b" stroke-width="1.2" stroke-linecap="round" />` +
    `<circle cx="10.4" cy="18.2" r="0.9" fill="#38bdf8" /><circle cx="13.6" cy="18.2" r="0.9" fill="#38bdf8" />`,
  night_vision_equipment:
    `<rect x="4" y="8" width="16" height="8" rx="3" fill="#1e293b" stroke="${INK}" stroke-width="1.4" />` +
    `<circle cx="8.6" cy="12" r="2.6" fill="#4ade80" stroke="${INK}" stroke-width="1.1" />` +
    `<circle cx="15.4" cy="12" r="2.6" fill="#4ade80" stroke="${INK}" stroke-width="1.1" />` +
    `<circle cx="8" cy="11.2" r="0.8" fill="#dcfce7" /><circle cx="14.8" cy="11.2" r="0.8" fill="#dcfce7" />`,
  energy_shield_equipment:
    `<path d="M12 3.8L18.5 6.6V12.4C18.5 16 15.6 18.8 12 20.1C8.4 18.8 5.5 16 5.5 12.4V6.6L12 3.8Z" fill="#38bdf8" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M12 6.5L15.8 8.3V12C15.8 14.3 14.1 16.2 12 17.2C9.9 16.2 8.2 14.3 8.2 12V8.3L12 6.5Z" fill="#e0f2fe" />`,
  energy_shield_mk2_equipment:
    `<path d="M12 3.5L19 6.5V12.5C19 16.3 15.8 19.2 12 20.5C8.2 19.2 5 16.3 5 12.5V6.5L12 3.5Z" fill="#2563eb" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M12 6L16.5 8V12.2C16.5 14.8 14.5 16.9 12 17.9C9.5 16.9 7.5 14.8 7.5 12.2V8L12 6Z" fill="#93c5fd" />` +
    `<circle cx="12" cy="11.5" r="1.7" fill="#fef08a" />`,
  belt_immunity_equipment:
    `<rect x="4" y="4.5" width="16" height="15" rx="2" fill="#1e293b" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M7.5 15.5V9.5C7.5 7.6 9.5 6.6 12 6.6C14.5 6.6 16.5 7.6 16.5 9.5V15.5" stroke="#38bdf8" stroke-width="2.4" stroke-linecap="round" />` +
    `<rect x="6.2" y="14.5" width="3" height="2.4" fill="#ef4444" /><rect x="14.8" y="14.5" width="3" height="2.4" fill="#ef4444" />`,
  toolbelt_equipment:
    `<rect x="3.5" y="9" width="17" height="6" rx="1.2" fill="#4d7c0f" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="5" y="8" width="4" height="8" rx="0.8" fill="#a3e635" stroke="${INK}" stroke-width="1.1" />` +
    `<rect x="10" y="8" width="4" height="8" rx="0.8" fill="#d9f99d" stroke="${INK}" stroke-width="1.1" />` +
    `<rect x="15" y="8" width="4" height="8" rx="0.8" fill="#a3e635" stroke="${INK}" stroke-width="1.1" />`,
  personal_laser_defense_equipment:
    `<rect x="5" y="5" width="14" height="14" rx="2.2" fill="#334155" stroke="${INK}" stroke-width="1.4" />` +
    `<circle cx="12" cy="12" r="4.2" fill="#dc2626" stroke="${INK}" stroke-width="1.2" />` +
    `<path d="M12 4.5V8M12 16V19.5M4.5 12H8M16 12H19.5" stroke="#fca5a5" stroke-width="1.6" stroke-linecap="round" />`,
  discharge_defense_equipment:
    `<rect x="4.5" y="4.5" width="15" height="15" rx="2.2" fill="#0f766e" stroke="${INK}" stroke-width="1.4" />` +
    `<circle cx="12" cy="12" r="5" stroke="#67e8f9" stroke-width="1.6" stroke-dasharray="3 2" />` +
    `<path d="M13 7.5L9.8 12.2H12.2L11 16.5L14.2 11.8H11.8L13 7.5Z" fill="#e0f2fe" />`,

  // Planners, Remotes & Shortcut Wires (10)
  blueprint:
    `<rect x="4" y="4" width="16" height="16" rx="1.6" fill="#1d4ed8" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M8.5 8.5H16.5M8.5 12H15M8.5 15.5H13.5" stroke="#bfdbfe" stroke-width="1.4" stroke-linecap="round" />` +
    `<circle cx="16.5" cy="15.5" r="1.4" fill="#93c5fd" />`,
  blueprint_book:
    `<rect x="4" y="4" width="16" height="16" rx="1.6" fill="#1d4ed8" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="4" y="4" width="3.8" height="16" rx="0.8" fill="#1e3a8a" stroke="${INK}" stroke-width="1.1" />` +
    `<path d="M9.5 8.5H17M9.5 12H15.5M9.5 15.5H14" stroke="#bfdbfe" stroke-width="1.4" stroke-linecap="round" />` +
    `<circle cx="16.8" cy="15.5" r="1.3" fill="#93c5fd" />`,
  deconstruction_planner:
    `<rect x="4" y="4" width="16" height="16" rx="1.6" fill="#b91c1c" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M8.5 8.5L15.5 15.5M15.5 8.5L8.5 15.5" stroke="#fee2e2" stroke-width="2.1" stroke-linecap="round" />`,
  upgrade_planner:
    `<rect x="4" y="4" width="16" height="16" rx="1.6" fill="#15803d" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M12 16V8M12 8L8.5 11.5M12 8L15.5 11.5" stroke="#dcfce7" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" />`,
  capytron_remote:
    `<rect x="6" y="6.5" width="12" height="13.5" rx="2.4" fill="#475569" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M12 3V6.5" stroke="#a855f7" stroke-width="1.6" stroke-linecap="round" />` +
    `<circle cx="12" cy="3" r="1.2" fill="#38bdf8" />` +
    `<circle cx="9.8" cy="10.2" r="1.1" fill="#f59e0b" stroke="${INK}" stroke-width="0.8" />` +
    `<circle cx="14.2" cy="10.2" r="1.1" fill="#f59e0b" stroke="${INK}" stroke-width="0.8" />` +
    `<rect x="8.6" y="10.8" width="6.8" height="4.8" rx="2" fill="#d97706" stroke="${INK}" stroke-width="1" />` +
    `<circle cx="10.5" cy="12.6" r="0.7" fill="#38bdf8" /><circle cx="13.5" cy="12.6" r="0.7" fill="#38bdf8" />`,
  discharge_defense_remote:
    `<rect x="6.5" y="5" width="11" height="15" rx="2" fill="#155e75" stroke="${INK}" stroke-width="1.4" />` +
    `<circle cx="12" cy="11" r="3.4" stroke="#67e8f9" stroke-width="1.5" />` +
    `<path d="M12 6.5V8.5M12 13.5V15.5M7.5 11H9.5M14.5 11H16.5" stroke="#cffafe" stroke-width="1.3" stroke-linecap="round" />` +
    `<circle cx="12" cy="17.3" r="1.2" fill="#22d3ee" />`,
  artillery_targeting_remote:
    `<rect x="6.5" y="5" width="11" height="15" rx="2" fill="#7c2d12" stroke="${INK}" stroke-width="1.4" />` +
    `<circle cx="12" cy="11" r="3.4" stroke="#fdba74" stroke-width="1.5" />` +
    `<path d="M12 6.5V8.5M12 13.5V15.5M7.5 11H9.5M14.5 11H16.5" stroke="#fed7aa" stroke-width="1.3" stroke-linecap="round" />` +
    `<circle cx="12" cy="17.3" r="1.2" fill="#f97316" />`,
  red_wire: wireSpool('#ef4444'),
  green_wire: wireSpool('#22c55e'),
  copper_wire: wireSpool('#fb923c'),

  // =========================================================================
  // 5. ALL 12 SCIENCE PACKS (Base 7 + Space Age 5, with thematic emblems)
  // =========================================================================
  automation_science_pack: svgSciencePack('#ef4444', `<circle cx="12.5" cy="16" r="1.6" stroke="#fee2e2" stroke-width="1" stroke-dasharray="1.4 1" />`),
  logistic_science_pack: svgSciencePack('#22c55e', `<path d="M10.8 14.8L13.2 16L10.8 17.2" stroke="#dcfce7" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" />`),
  military_science_pack: svgSciencePack('#64748b', `<path d="M12 14.2V17.8M10.2 16H13.8" stroke="#f8fafc" stroke-width="1.2" stroke-linecap="round" />`),
  chemical_science_pack: svgSciencePack('#38bdf8', `<circle cx="12.8" cy="15.2" r="1.1" fill="#e0f2fe" /><circle cx="11.2" cy="17.2" r="0.9" fill="#e0f2fe" />`),
  production_science_pack: svgSciencePack('#a855f7', `<rect x="10.4" y="14.8" width="3.2" height="2.6" rx="0.5" fill="#f3e8ff" />`),
  utility_science_pack: svgSciencePack('#facc15', `<path d="M12.5 14L10.8 16.2H12.2L11.5 18L13.4 15.8H12L12.5 14Z" fill="#422006" />`),
  space_science_pack: svgSciencePack('#f8fafc', `<path d="M12 14L12.7 15.5L14.2 16L12.7 16.5L12 18L11.3 16.5L9.8 16L11.3 15.5Z" fill="#0284c7" />`),
  metallurgic_science_pack: svgSciencePack('#f97316', `<polygon points="10,17.4 12,14.2 14,17.4" fill="#fef08a" />`),
  agricultural_science_pack: svgSciencePack('#a3e635', `<path d="M10.4 17C10.8 14.8 12.6 14 14.2 14.6C13.8 16.4 12.2 17.4 10.4 17Z" fill="#14532d" />`),
  electromagnetic_science_pack: svgSciencePack('#e879f9', `<ellipse cx="12" cy="16" rx="2.4" ry="1.2" stroke="#fdf4ff" stroke-width="1" />`),
  cryogenic_science_pack: svgSciencePack('#22d3ee', `<path d="M12 14.4V17.6M10.4 16H13.6" stroke="#ecfeff" stroke-width="1.1" stroke-linecap="round" />`),
  promethium_science_pack: svgSciencePack('#f43f5e', `<polygon points="12,14 13.8,16 12,18 10.2,16" fill="#ffe4e6" />`),
};
