import { ICON_INK } from './CapytorioIconPrimitives';

function droplet(fill: string, inner = ''): string {
  return (
    `<path d="M12 3.4C15.8 8.2 18 11.6 17.5 15.2C17 18.6 14.8 20.2 12 20.2C9.2 20.2 7 18.6 6.5 15.2C6 11.6 8.2 8.2 12 3.4Z" fill="${fill}" stroke="${ICON_INK}" stroke-width="1.45" stroke-linejoin="round" />` +
    `<circle cx="9.6" cy="14.2" r="1.5" fill="#ffffff" opacity="0.55" />` +
    inner
  );
}

function gasCloud(fill: string, accent = '#ffffff'): string {
  return (
    `<circle cx="8.6" cy="14.2" r="3.6" fill="${fill}" stroke="${ICON_INK}" stroke-width="1.35" />` +
    `<circle cx="15.4" cy="13.8" r="3.4" fill="${fill}" stroke="${ICON_INK}" stroke-width="1.35" />` +
    `<circle cx="11.9" cy="8.8" r="4.2" fill="${fill}" stroke="${ICON_INK}" stroke-width="1.35" />` +
    `<circle cx="10.8" cy="7.9" r="1.5" fill="${accent}" opacity="0.62" />`
  );
}

function moltenCrucible(fill: string, glow: string): string {
  return (
    `<path d="M4.8 10.5H19.2L17.4 19.2H6.6L4.8 10.5Z" fill="#334155" stroke="${ICON_INK}" stroke-width="1.4" stroke-linejoin="round" />` +
    `<ellipse cx="12" cy="10.5" rx="7.2" ry="2.6" fill="${fill}" stroke="${ICON_INK}" stroke-width="1.2" />` +
    `<ellipse cx="12" cy="10.3" rx="4.2" ry="1.3" fill="${glow}" />` +
    `<path d="M9 6.6C9.6 5.2 10.6 5.2 11 6.6M13.5 5.8C14.1 4.4 15.1 4.4 15.5 5.8" stroke="${glow}" stroke-width="1.5" stroke-linecap="round" />`
  );
}

/**
 * Dedicated canonical 24x24 SVG icons for all 22 Capytorio fluids (8 Base + 14 Space Age).
 */
export const CAPYTORIO_FLUID_ICON_SVGS: Readonly<Record<string, string>> = {
  // 8 Base Game Fluids
  water: droplet('#0ea5e9', `<path d="M9.2 16.5C10.8 15.6 13.2 17.4 14.8 16.5" stroke="#bae6fd" stroke-width="1.3" stroke-linecap="round" />`),
  steam:
    gasCloud('#e2e8f0', '#ffffff') +
    `<path d="M8.8 19.6V17.8M12 19.8V17.8M15.2 19.6V17.8" stroke="#cbd5e1" stroke-width="1.4" stroke-linecap="round" />`,
  crude_oil: droplet('#2e1065', `<path d="M12.6 10.5C14.2 12.2 14.6 14.8 13.8 16.6" stroke="#a855f7" stroke-width="1.5" stroke-linecap="round" />`),
  heavy_oil: droplet('#b45309', `<path d="M8.5 15.5H15.5M9.5 17.8H14.5" stroke="#78350f" stroke-width="1.4" stroke-linecap="round" />`),
  light_oil: droplet('#f59e0b', `<circle cx="13.8" cy="15.8" r="1.4" fill="#fef08a" />`),
  petroleum_gas: gasCloud('#9333ea', '#e9d5ff'),
  lubricant: droplet('#16a34a', `<circle cx="13.2" cy="14.8" r="2.1" stroke="#bbf7d0" stroke-width="1.2" />`),
  sulfuric_acid: droplet('#eab308', `<polygon points="12,11.6 14.6,16.4 9.4,16.4" fill="#18181b" />`),

  // 14 Space Age Fluids
  thruster_fuel: droplet('#dc2626', `<path d="M12 11.4L13.8 15.2H12.4L13 17.6L10.4 14.2H11.8L12 11.4Z" fill="#fef08a" />`),
  thruster_oxidizer: droplet('#1e8ff0', `<circle cx="12" cy="14.6" r="2.4" stroke="#e0f2fe" stroke-width="1.35" />`),
  lava:
    `<path d="M4.2 18.8C5.6 12.4 7.5 8 12 4.2C16.5 8 18.4 12.4 19.8 18.8H4.2Z" fill="#ea580c" stroke="${ICON_INK}" stroke-width="1.4" stroke-linejoin="round" />` +
    `<path d="M8.2 18.8C9 14.6 10.2 11.4 12 9.4C13.8 11.4 15 14.6 15.8 18.8H8.2Z" fill="#facc15" />` +
    `<circle cx="8" cy="6.6" r="1.2" fill="#fb923c" /><circle cx="16.4" cy="7.4" r="1.1" fill="#fde047" />`,
  molten_iron: moltenCrucible('#3b82f6', '#93c5fd'),
  molten_copper: moltenCrucible('#ea580c', '#fdba74'),
  holmium_solution: droplet('#c026d3', `<path d="M12 11.2L14 14.4L12 17.6L10 14.4Z" fill="#f5d0fe" />`),
  electrolyte: droplet('#e11d48', `<path d="M12.6 10.6L10.2 14.6H12.2L11.2 18L14 13.8H12L12.6 10.6Z" fill="#fef08a" />`),
  ammoniacal_solution: droplet('#1d4ed8', `<circle cx="11" cy="14.5" r="1.2" fill="#93c5fd" /><circle cx="13.8" cy="16.2" r="1.1" fill="#e0f2fe" />`),
  ammonia: gasCloud('#3b82f6', '#dbeafe'),
  fluorine: gasCloud('#10b981', '#a7f3d0'),
  fluoroketone_cold: droplet('#14b8a6', `<path d="M12 11.2V17.2M9.2 14.2H14.8M10 12.2L14 16.2M14 12.2L10 16.2" stroke="#ccfbf1" stroke-width="1.15" stroke-linecap="round" />`),
  fluoroketone_hot: droplet('#84cc16', `<path d="M12 11C13.6 12.6 14 14.4 13.4 16C12.8 17.2 11.2 17.2 10.6 16C10 14.4 10.4 12.6 12 11Z" fill="#fef08a" />`),
  lithium_brine: droplet('#cbd5e1', `<path d="M9.4 15.2L11.5 13L13.6 15.2L11.5 17.4Z" fill="#f8fafc" stroke="#475569" stroke-width="0.9" />`),
  fusion_plasma:
    `<circle cx="12" cy="12" r="7.4" fill="#0ea5e9" stroke="${ICON_INK}" stroke-width="1.4" />` +
    `<ellipse cx="12" cy="12" rx="7.2" ry="2.8" transform="rotate(-30 12 12)" stroke="#e0f2fe" stroke-width="1.3" />` +
    `<ellipse cx="12" cy="12" rx="7.2" ry="2.8" transform="rotate(30 12 12)" stroke="#bae6fd" stroke-width="1.3" />` +
    `<circle cx="12" cy="12" r="2.7" fill="#ffffff" />`,
};
