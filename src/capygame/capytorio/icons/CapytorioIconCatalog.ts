import type { CapytorioItemShape, CapytorioMachineType } from '../core/CapytorioData';
import { CAPYTORIO_FLUID_ICON_SVGS } from './CapytorioFluidIconDefs';
import { CAPYTORIO_ITEM_ICON_SVGS } from './CapytorioItemIconDefs';
import { CAPYTORIO_MACHINE_ICON_SVGS } from './CapytorioMachineIconDefs';
import { ICON_INK, svgBelt, svgChest, svgInserter, svgSplitter, svgUndergroundBelt } from './CapytorioIconPrimitives';

export interface CanonicalIconLookupOptions {
  itemId?: string;
  machineType?: CapytorioMachineType | '';
  itemShape?: CapytorioItemShape;
  color: string;
}

export interface CanonicalIconResult {
  viewBox: string;
  innerSvg: string;
  isDedicated: boolean;
}

const INK = ICON_INK;

function normalizeLookupId(raw?: string): string {
  if (!raw) return '';
  const atIdx = raw.indexOf('@');
  const base = atIdx > 0 ? raw.slice(0, atIdx) : raw;
  return base.trim().toLowerCase().replace(/-/g, '_');
}

function buildGenericMachineFallbackSvg(
  machineType: CapytorioMachineType | '',
  color: string
): string {
  switch (machineType) {
    case 'drill':
      return (
        `<rect x="4" y="4" width="16" height="10" rx="1.5" fill="#2c3038" stroke="${INK}" stroke-width="1.4" />` +
        `<rect x="6" y="6" width="12" height="5" fill="${color}" />` +
        `<path d="M9 14H15L13 21H11L9 14Z" fill="#d4d7de" stroke="${INK}" stroke-width="1.2" />`
      );
    case 'belt':
      return svgBelt(color, 1);
    case 'inserter':
      return svgInserter(color, 'standard');
    case 'furnace':
      return (
        `<path d="M5 10C5 6.2 8.1 3.5 12 3.5C15.9 3.5 19 6.2 19 10V20H5V10Z" fill="#464a54" stroke="${INK}" stroke-width="1.4" />` +
        `<rect x="8.5" y="2.5" width="7" height="3" rx="0.8" fill="${color}" stroke="${INK}" stroke-width="1.1" />` +
        `<path d="M12 12.3C13.4 13.7 14 15 14 16.4C14 17.6 13.1 18.6 12 18.6C10.9 18.6 10 17.6 10 16.4C10 15 10.6 13.7 12 12.3Z" fill="#f97316" />`
      );
    case 'assembler':
      return (
        `<rect x="3.5" y="4" width="17" height="16" rx="2" fill="#2c3038" stroke="${INK}" stroke-width="1.4" />` +
        `<rect x="5" y="5.5" width="14" height="3.2" fill="${color}" />` +
        `<circle cx="10" cy="14" r="3.4" stroke="#d4d7de" stroke-width="1.8" stroke-dasharray="2.2 1.2" />` +
        `<circle cx="15.8" cy="12.2" r="2.2" stroke="${color}" stroke-width="1.6" stroke-dasharray="1.8 1" />`
      );
    case 'boiler':
    case 'generator':
      return (
        `<rect x="3.5" y="5.5" width="17" height="13" rx="2" fill="#2c3038" stroke="${INK}" stroke-width="1.4" />` +
        `<rect x="5" y="7" width="3.5" height="10" rx="0.8" fill="${color}" />` +
        `<rect x="15.5" y="7" width="3.5" height="10" rx="0.8" fill="${color}" />` +
        `<path d="M13 6.8L9.6 12.6H12.2L11 17.4L14.8 11.4H12.2L13 6.8Z" fill="#facc15" stroke="${INK}" stroke-width="0.9" stroke-linejoin="round" />`
      );
    case 'lab':
      return (
        `<path d="M5 15C5 9.8 8.1 5.5 12 5.5C15.9 5.5 19 9.8 19 15H5Z" fill="#293242" stroke="${INK}" stroke-width="1.4" />` +
        `<path d="M8.5 15C8.5 11.6 10.1 8.8 12 8.8C13.9 8.8 15.5 11.6 15.5 15H8.5Z" fill="${color}" opacity="0.88" />` +
        `<rect x="4" y="15" width="16" height="4.5" rx="1" fill="#3a3f4a" stroke="${INK}" stroke-width="1.3" />`
      );
    case 'splitter':
      return svgSplitter(color, 1);
    case 'tunnel':
      return svgUndergroundBelt(color, 1);
    case 'chest':
    default:
      return svgChest(color, 'wooden');
  }
}

function buildGenericShapeFallbackSvg(shape: CapytorioItemShape | undefined, color: string): string {
  switch (shape) {
    case 'ore':
    case 'crystal':
    case 'asteroid_chunk':
      return (
        `<polygon points="7,17 4.5,11 9.5,6.5 15,8 17.5,14 13,18.5" fill="${color}" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" />` +
        `<polygon points="12.5,18 11,12.5 16,10.5 19.5,14.5 17,18.5" fill="${color}" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round" />`
      );
    case 'plate':
    case 'steel_beam':
      return (
        `<polygon points="4,14.5 9,7 20,7.5 15.5,16.5" fill="${color}" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" />` +
        `<polygon points="4,14.5 15.5,16.5 15.5,18.8 4,16.8" fill="#1b1d22" opacity="0.55" />`
      );
    case 'gear':
      return CAPYTORIO_ITEM_ICON_SVGS.iron_gear_wheel;
    case 'circuit':
      return (
        `<rect x="4" y="4.5" width="16" height="15" rx="1.5" fill="${color}" stroke="${INK}" stroke-width="1.4" />` +
        `<rect x="8.5" y="8.5" width="7" height="7" rx="0.8" fill="#1b1d22" stroke="#f4b054" stroke-width="1.1" />`
      );
    case 'science':
    case 'flask':
      return (
        `<path d="M9.5 4H14.5V8.5L18.8 17.6C19.3 18.6 18.6 19.8 17.4 19.8H6.6C5.4 19.8 4.7 18.6 5.2 17.6L9.5 8.5V4Z" fill="#20242c" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" />` +
        `<path d="M7.6 13.5H16.4L18.1 17.8C18.3 18.3 17.9 18.9 17.3 18.9H6.7C6.1 18.9 5.7 18.3 5.9 17.8L7.6 13.5Z" fill="${color}" />`
      );
    case 'coil':
    case 'rod':
      return (
        `<circle cx="12" cy="12" r="7.5" stroke="${color}" stroke-width="3.2" />` +
        `<circle cx="12" cy="12" r="4" stroke="${color}" stroke-width="2.2" />`
      );
    case 'fruit':
    case 'seed':
    case 'fish':
    case 'pup':
      return (
        `<circle cx="12" cy="13.2" r="6.8" fill="${color}" stroke="${INK}" stroke-width="1.4" />` +
        `<path d="M12 6.5C12.2 4.4 13.8 3.2 16 3.5C15.5 5.4 14 6.6 12 6.5Z" fill="#45b649" stroke="${INK}" stroke-width="1" />`
      );
    case 'belt_item':
      return svgBelt(color, 1);
    case 'underground_item':
      return svgUndergroundBelt(color, 1);
    case 'splitter_item':
      return svgSplitter(color, 1);
    case 'inserter_item':
      return svgInserter(color, 'standard');
    default:
      return (
        `<rect x="4.5" y="4.5" width="15" height="15" rx="1.6" fill="${color}" stroke="${INK}" stroke-width="1.4" />` +
        `<rect x="7.2" y="7.2" width="9.6" height="9.6" rx="0.8" stroke="${INK}" stroke-width="1.1" opacity="0.5" />`
      );
  }
}

/**
 * Returns true if the given canonical item, machine, or fluid ID has a dedicated
 * hand-crafted icon in the unified Capytorio SVG icon registry.
 */
export function hasDedicatedCapytorioIcon(rawId: string): boolean {
  const id = normalizeLookupId(rawId);
  if (!id) return false;
  return (
    Object.prototype.hasOwnProperty.call(CAPYTORIO_MACHINE_ICON_SVGS, id) ||
    Object.prototype.hasOwnProperty.call(CAPYTORIO_FLUID_ICON_SVGS, id) ||
    Object.prototype.hasOwnProperty.call(CAPYTORIO_ITEM_ICON_SVGS, id)
  );
}

/**
 * Resolves the canonical 24x24 SVG markup for any Capytorio item, machine, or fluid.
 * Priority: exact fluid -> exact machine -> exact item -> generic machine -> generic shape.
 */
export function getCanonicalCapytorioIconSvg(
  opts: CanonicalIconLookupOptions
): CanonicalIconResult {
  const id = normalizeLookupId(opts.itemId);
  if (id) {
    const fluidSvg = CAPYTORIO_FLUID_ICON_SVGS[id];
    if (fluidSvg) {
      return { viewBox: '1.5 1.5 21 21', innerSvg: fluidSvg, isDedicated: true };
    }
    const machineSvg = CAPYTORIO_MACHINE_ICON_SVGS[id];
    if (machineSvg) {
      return { viewBox: '1.5 1.5 21 21', innerSvg: machineSvg, isDedicated: true };
    }
    const itemSvg = CAPYTORIO_ITEM_ICON_SVGS[id];
    if (itemSvg) {
      return { viewBox: '1.5 1.5 21 21', innerSvg: itemSvg, isDedicated: true };
    }
  }
  if (opts.machineType) {
    return {
      viewBox: '1.5 1.5 21 21',
      innerSvg: buildGenericMachineFallbackSvg(opts.machineType, opts.color),
      isDedicated: false,
    };
  }
  return {
    viewBox: '1.5 1.5 21 21',
    innerSvg: buildGenericShapeFallbackSvg(opts.itemShape, opts.color),
    isDedicated: false,
  };
}

/**
 * Wraps the canonical icon inner SVG into a standalone `<svg xmlns=...>` string
 * suitable for browser Image -> Canvas2D rasterization in 3D Alt-Mode medallions.
 */
export function buildStandaloneCapytorioIconSvg(opts: CanonicalIconLookupOptions): string {
  const resolved = getCanonicalCapytorioIconSvg(opts);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="${resolved.viewBox}" fill="none">${resolved.innerSvg}</svg>`;
}
