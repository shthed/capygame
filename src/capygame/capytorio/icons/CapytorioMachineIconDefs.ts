import {
  ICON_INK,
  svgBelt,
  svgChest,
  svgInserter,
  svgSplitter,
  svgTierPips,
  svgUndergroundBelt,
} from './CapytorioIconPrimitives';

const INK = ICON_INK;

/**
 * Dedicated canonical 24x24 SVG icons for all 112 placeable Capytorio entities.
 * Every entity has a distinct, recognizable silhouette and color identity — zero generic fallbacks.
 */
export const CAPYTORIO_MACHINE_ICON_SVGS: Readonly<Record<string, string>> = {
  // =========================================================================
  // 1. BELTS, UNDERGROUND BELTS & SPLITTERS (12)
  // =========================================================================
  transport_belt: svgBelt('#facc15', 1),
  fast_transport_belt: svgBelt('#ef4444', 2),
  express_transport_belt: svgBelt('#06b6d4', 3),
  turbo_transport_belt: svgBelt('#22c55e', 4),
  underground_belt: svgUndergroundBelt('#eab308', 1),
  fast_underground_belt: svgUndergroundBelt('#ef4444', 2),
  express_underground_belt: svgUndergroundBelt('#06b6d4', 3),
  turbo_underground_belt: svgUndergroundBelt('#22c55e', 4),
  splitter: svgSplitter('#eab308', 1),
  fast_splitter: svgSplitter('#ef4444', 2),
  express_splitter: svgSplitter('#06b6d4', 3),
  turbo_splitter: svgSplitter('#22c55e', 4),

  // =========================================================================
  // 2. INSERTERS (6)
  // =========================================================================
  burner_inserter: svgInserter('#78716c', 'burner'),
  inserter: svgInserter('#f59e0b', 'standard'),
  long_handed_inserter: svgInserter('#ef4444', 'long'),
  fast_inserter: svgInserter('#3b82f6', 'fast'),
  bulk_inserter: svgInserter('#22c55e', 'bulk'),
  stack_inserter: svgInserter('#f8fafc', 'stack'),

  // =========================================================================
  // 3. CHESTS & ROBOTICS (9)
  // =========================================================================
  wooden_chest: svgChest('#b45309', 'wooden'),
  iron_chest: svgChest('#94a3b8', 'iron'),
  steel_chest: svgChest('#475569', 'steel'),
  passive_provider_chest: svgChest('#ef4444', 'passive_provider'),
  active_provider_chest: svgChest('#a855f7', 'active_provider'),
  storage_chest: svgChest('#eab308', 'storage'),
  buffer_chest: svgChest('#22c55e', 'buffer'),
  requester_chest: svgChest('#3b82f6', 'requester'),
  beeport:
    `<polygon points="12,5.5 18.5,9 18.5,16.5 12,20 5.5,16.5 5.5,9" fill="#d97706" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" />` +
    `<polygon points="12,8.4 15.8,10.5 15.8,14.8 12,16.9 8.2,14.8 8.2,10.5" fill="#facc15" stroke="${INK}" stroke-width="1.1" stroke-linejoin="round" />` +
    `<path d="M9.4 11.7H14.6M9.4 13.7H14.6" stroke="#1c1917" stroke-width="1.1" stroke-linecap="round" />` +
    `<path d="M12 2.8V5.8" stroke="#fde047" stroke-width="1.5" stroke-linecap="round" />` +
    `<circle cx="12" cy="2.9" r="1.3" fill="#fef08a" stroke="${INK}" stroke-width="0.8" />` +
    `<ellipse cx="6.2" cy="6.2" rx="1.8" ry="1.2" fill="#facc15" stroke="${INK}" stroke-width="0.9" />` +
    `<ellipse cx="17.8" cy="6.2" rx="1.8" ry="1.2" fill="#f59e0b" stroke="${INK}" stroke-width="0.9" />`,

  // =========================================================================
  // 4. ELECTRIC POLES & POWER DISTRIBUTION (4)
  // =========================================================================
  small_electric_pole:
    `<rect x="10.4" y="4.5" width="3.2" height="16.5" rx="0.8" fill="#8b5a2b" stroke="${INK}" stroke-width="1.3" />` +
    `<rect x="5" y="7" width="14" height="2.4" rx="0.6" fill="#a4713c" stroke="${INK}" stroke-width="1.1" />` +
    `<circle cx="6.8" cy="6.2" r="1.4" fill="#e2e8f0" stroke="${INK}" stroke-width="0.9" />` +
    `<circle cx="17.2" cy="6.2" r="1.4" fill="#e2e8f0" stroke="${INK}" stroke-width="0.9" />` +
    `<path d="M5 18.5H19" stroke="#3a3f4a" stroke-width="1.4" stroke-linecap="round" />`,
  medium_electric_pole:
    `<path d="M9 20.5L10.8 4H13.2L15 20.5H9Z" fill="#64748b" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round" />` +
    `<path d="M9.6 15.5L14.4 11M14.4 15.5L9.6 11" stroke="#cbd5e1" stroke-width="1.1" />` +
    `<rect x="4.5" y="6.2" width="15" height="2.1" rx="0.5" fill="#64748b" stroke="${INK}" stroke-width="1" />` +
    `<rect x="6" y="9.8" width="12" height="1.8" rx="0.5" fill="#94a3b8" stroke="${INK}" stroke-width="0.9" />` +
    `<circle cx="6.2" cy="5.5" r="1.3" fill="#38bdf8" stroke="${INK}" stroke-width="0.9" />` +
    `<circle cx="17.8" cy="5.5" r="1.3" fill="#38bdf8" stroke="${INK}" stroke-width="0.9" />`,
  big_electric_pole:
    `<path d="M7 20.5L10.5 3.5H13.5L17 20.5H14.2L12 13.5L9.8 20.5H7Z" fill="#475569" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round" />` +
    `<path d="M8.5 15H15.5M9.5 10.5H14.5" stroke="#cbd5e1" stroke-width="1.1" />` +
    `<rect x="3" y="6.5" width="18" height="2.2" rx="0.5" fill="#475569" stroke="${INK}" stroke-width="1" />` +
    `<circle cx="4.8" cy="9.6" r="1.3" fill="#e2e8f0" stroke="${INK}" stroke-width="0.9" />` +
    `<circle cx="19.2" cy="9.6" r="1.3" fill="#e2e8f0" stroke="${INK}" stroke-width="0.9" />` +
    `<circle cx="8" cy="5.4" r="1.1" fill="#38bdf8" />` +
    `<circle cx="16" cy="5.4" r="1.1" fill="#38bdf8" />`,
  substation:
    `<rect x="3.5" y="9" width="17" height="11" rx="1.2" fill="#2c323d" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M6.5 11V18M9.5 11V18M14.5 11V18M17.5 11V18" stroke="#64748b" stroke-width="1.4" />` +
    `<rect x="6" y="4.5" width="2.8" height="4.8" rx="0.6" fill="#38bdf8" stroke="${INK}" stroke-width="1" />` +
    `<rect x="10.6" y="4.5" width="2.8" height="4.8" rx="0.6" fill="#38bdf8" stroke="${INK}" stroke-width="1" />` +
    `<rect x="15.2" y="4.5" width="2.8" height="4.8" rx="0.6" fill="#38bdf8" stroke="${INK}" stroke-width="1" />` +
    `<path d="M5.5 6.2H18.5" stroke="#ea580c" stroke-width="1.5" />`,

  // =========================================================================
  // 5. PIPES, PUMPS, TANKS & FLUID LOGISTICS (5)
  // =========================================================================
  pipe:
    `<rect x="8.5" y="3.5" width="7" height="17" rx="1" fill="#64748b" stroke="${INK}" stroke-width="1.3" />` +
    `<rect x="3.5" y="8.5" width="17" height="7" rx="1" fill="#94a3b8" stroke="${INK}" stroke-width="1.3" />` +
    `<circle cx="12" cy="12" r="2.6" fill="#cbd5e1" stroke="${INK}" stroke-width="1" />`,
  pipe_to_ground:
    `<path d="M6.5 18.5V10.5C6.5 7.5 9 5.5 12 5.5H18V11.5H13.5V18.5H6.5Z" fill="#94a3b8" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round" />` +
    `<rect x="4.5" y="16.5" width="11" height="3" rx="0.7" fill="#64748b" stroke="${INK}" stroke-width="1.1" />` +
    `<path d="M12 13V16" stroke="#38bdf8" stroke-width="1.6" stroke-linecap="round" />`,
  pump:
    `<rect x="4" y="7" width="16" height="10" rx="2.5" fill="#334155" stroke="${INK}" stroke-width="1.4" />` +
    `<circle cx="12" cy="12" r="4" fill="#0ea5e9" stroke="${INK}" stroke-width="1.2" />` +
    `<path d="M10.5 10L14 12L10.5 14V10Z" fill="#e2e8f0" />`,
  storage_tank:
    `<rect x="4.5" y="16.5" width="15" height="3.2" rx="0.8" fill="#334155" stroke="${INK}" stroke-width="1.2" />` +
    `<rect x="4.5" y="6.2" width="15" height="10.8" rx="3.2" fill="#94a3b8" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="6.8" y="9" width="10.4" height="5.2" rx="1.2" fill="#0284c7" stroke="${INK}" stroke-width="1" />` +
    `<rect x="9.5" y="3.8" width="5" height="2.6" rx="0.6" fill="#cbd5e1" stroke="${INK}" stroke-width="1" />` +
    `<circle cx="12" cy="11.6" r="1.4" fill="#bae6fd" />`,
  offshore_pump:
    `<path d="M3 17C5.5 15.5 8 18.5 10.5 17C13 15.5 15.5 18.5 21 17V20H3V17Z" fill="#0ea5e9" opacity="0.85" />` +
    `<rect x="6" y="7" width="11" height="9" rx="1.8" fill="#0284c7" stroke="${INK}" stroke-width="1.3" />` +
    `<path d="M12 7V4.2H17.5" stroke="#cbd5e1" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />` +
    `<circle cx="11.5" cy="11.5" r="2.2" fill="#1e293b" stroke="#e2e8f0" stroke-width="1" />`,

  // =========================================================================
  // 6. RAILWAYS, ELEVATED RAILS, SIGNALS, TRAINS & VEHICLES (13)
  // =========================================================================
  rail:
    `<path d="M4.5 6.5H19.5M4.5 10.2H19.5M4.5 13.8H19.5M4.5 17.5H19.5" stroke="#8b5a2b" stroke-width="2.2" stroke-linecap="round" />` +
    `<path d="M7.5 3.5V20.5M16.5 3.5V20.5" stroke="#cbd5e1" stroke-width="2.1" stroke-linecap="round" />`,
  rail_ramp:
    `<path d="M3.5 18.5L20.5 7.5V18.5H3.5Z" fill="#64748b" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round" />` +
    `<path d="M4.5 16.5L19.5 6.8" stroke="#e2e8f0" stroke-width="2.1" stroke-linecap="round" />` +
    `<path d="M11 18.5V13.8M16 18.5V10.5" stroke="#334155" stroke-width="1.4" />`,
  rail_support:
    `<rect x="4" y="4.5" width="16" height="4" rx="0.8" fill="#94a3b8" stroke="${INK}" stroke-width="1.3" />` +
    `<path d="M8.5 8.5H15.5L17 19.5H7L8.5 8.5Z" fill="#64748b" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round" />` +
    `<rect x="5.5" y="18" width="13" height="2.2" rx="0.6" fill="#475569" stroke="${INK}" stroke-width="1.1" />`,
  train_stop:
    `<rect x="4" y="16" width="16" height="4" rx="0.8" fill="#475569" stroke="${INK}" stroke-width="1.3" />` +
    `<rect x="9.5" y="6.5" width="3" height="10" fill="#cbd5e1" stroke="${INK}" stroke-width="1.1" />` +
    `<rect x="7" y="3.5" width="11" height="5" rx="1" fill="#ef4444" stroke="${INK}" stroke-width="1.2" />` +
    `<circle cx="9.8" cy="6" r="1.1" fill="#4ade80" />` +
    `<circle cx="14.2" cy="6" r="1.1" fill="#facc15" />`,
  rail_signal:
    `<rect x="8" y="3.5" width="8" height="14" rx="2" fill="#334155" stroke="${INK}" stroke-width="1.3" />` +
    `<circle cx="12" cy="6.8" r="1.7" fill="#ef4444" />` +
    `<circle cx="12" cy="10.5" r="1.7" fill="#facc15" />` +
    `<circle cx="12" cy="14.2" r="1.7" fill="#22c55e" />` +
    `<rect x="10.5" y="17.5" width="3" height="3" fill="#64748b" />`,
  rail_chain_signal:
    `<rect x="6.5" y="4.5" width="11" height="12.5" rx="2.2" fill="#1e293b" stroke="#38bdf8" stroke-width="1.3" />` +
    `<circle cx="9.8" cy="8.2" r="1.5" fill="#ef4444" />` +
    `<circle cx="14.2" cy="8.2" r="1.5" fill="#38bdf8" />` +
    `<circle cx="9.8" cy="13" r="1.5" fill="#facc15" />` +
    `<circle cx="14.2" cy="13" r="1.5" fill="#22c55e" />` +
    `<rect x="10.5" y="17" width="3" height="3.2" fill="#64748b" />`,
  locomotive:
    `<path d="M3.5 10.5L6.5 7H19.5V16.5H3.5V10.5Z" fill="#dc2626" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" />` +
    `<rect x="6.5" y="9" width="4.2" height="3.2" rx="0.5" fill="#bae6fd" stroke="${INK}" stroke-width="0.9" />` +
    `<rect x="12.5" y="8.8" width="5" height="3.5" rx="0.5" fill="#334155" />` +
    `<circle cx="7.2" cy="17.5" r="2.1" fill="#1e293b" stroke="#cbd5e1" stroke-width="1" />` +
    `<circle cx="16.2" cy="17.5" r="2.1" fill="#1e293b" stroke="#cbd5e1" stroke-width="1" />`,
  cargo_wagon:
    `<rect x="3.5" y="7" width="17" height="9.5" rx="1.2" fill="#f59e0b" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M8.5 7V16.5M15.5 7V16.5M3.5 11.5H20.5" stroke="#1e293b" stroke-width="1.2" />` +
    `<circle cx="7.5" cy="17.5" r="2.1" fill="#1e293b" stroke="#cbd5e1" stroke-width="1" />` +
    `<circle cx="16.5" cy="17.5" r="2.1" fill="#1e293b" stroke="#cbd5e1" stroke-width="1" />`,
  fluid_wagon:
    `<rect x="3.5" y="13.5" width="17" height="3" rx="0.8" fill="#475569" stroke="${INK}" stroke-width="1.2" />` +
    `<circle cx="7.2" cy="10.2" r="3" fill="#0ea5e9" stroke="${INK}" stroke-width="1.2" />` +
    `<circle cx="12" cy="10.2" r="3" fill="#38bdf8" stroke="${INK}" stroke-width="1.2" />` +
    `<circle cx="16.8" cy="10.2" r="3" fill="#0ea5e9" stroke="${INK}" stroke-width="1.2" />` +
    `<circle cx="7.5" cy="17.6" r="2" fill="#1e293b" stroke="#cbd5e1" stroke-width="1" />` +
    `<circle cx="16.5" cy="17.6" r="2" fill="#1e293b" stroke="#cbd5e1" stroke-width="1" />`,
  artillery_wagon:
    `<rect x="3.5" y="12.5" width="17" height="4" rx="0.9" fill="#475569" stroke="${INK}" stroke-width="1.3" />` +
    `<rect x="6" y="8" width="9" height="4.8" rx="1" fill="#dc2626" stroke="${INK}" stroke-width="1.2" />` +
    `<path d="M13.5 9.2L20.5 4.2" stroke="#e2e8f0" stroke-width="2.6" stroke-linecap="round" />` +
    `<circle cx="7.5" cy="17.6" r="2" fill="#1e293b" stroke="#cbd5e1" stroke-width="1" />` +
    `<circle cx="16.5" cy="17.6" r="2" fill="#1e293b" stroke="#cbd5e1" stroke-width="1" />`,
  car:
    `<path d="M4 13L6.5 8H16.5L19.5 12.5V16.5H4V13Z" fill="#eab308" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" />` +
    `<rect x="8.2" y="9.2" width="6.2" height="3" rx="0.6" fill="#bae6fd" stroke="${INK}" stroke-width="0.9" />` +
    `<circle cx="7.5" cy="17" r="2.3" fill="#1e293b" stroke="#cbd5e1" stroke-width="1.1" />` +
    `<circle cx="16.5" cy="17" r="2.3" fill="#1e293b" stroke="#cbd5e1" stroke-width="1.1" />`,
  tank:
    `<rect x="3.5" y="12.5" width="17" height="5.5" rx="2.2" fill="#334155" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="6.5" y="7.5" width="9" height="5.5" rx="1.4" fill="#65a30d" stroke="${INK}" stroke-width="1.3" />` +
    `<path d="M15 9.8H21" stroke="#cbd5e1" stroke-width="2.2" stroke-linecap="round" />` +
    `<circle cx="7" cy="15.3" r="1.3" fill="#94a3b8" />` +
    `<circle cx="12" cy="15.3" r="1.3" fill="#94a3b8" />` +
    `<circle cx="17" cy="15.3" r="1.3" fill="#94a3b8" />`,
  capytron:
    `<path d="M8 10L3.5 6.5M8 12L3 13M8 14L4 18.5M16 10L20.5 6.5M16 12L21 13M16 14L20 18.5" stroke="#94a3b8" stroke-width="1.5" stroke-linecap="round" />` +
    `<circle cx="9.1" cy="7.6" r="1.45" fill="#a855f7" stroke="${INK}" stroke-width="1.1" />` +
    `<circle cx="14.9" cy="7.6" r="1.45" fill="#a855f7" stroke="${INK}" stroke-width="1.1" />` +
    `<rect x="7.4" y="8.2" width="9.2" height="7.6" rx="3.4" fill="#a855f7" stroke="${INK}" stroke-width="1.4" />` +
    `<circle cx="10.2" cy="11.2" r="1.05" fill="#38bdf8" stroke="${INK}" stroke-width="0.7" />` +
    `<circle cx="13.8" cy="11.2" r="1.05" fill="#38bdf8" stroke="${INK}" stroke-width="0.7" />` +
    `<rect x="10.4" y="13.1" width="3.2" height="1.5" rx="0.6" fill="#1e293b" />`,

  // =========================================================================
  // 7. CIRCUIT NETWORK & COMBINATORS (8)
  // =========================================================================
  arithmetic_combinator:
    `<rect x="4" y="4.5" width="16" height="15" rx="1.6" fill="#27313d" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="6.5" y="8.2" width="11" height="8.2" rx="1" fill="#0284c7" stroke="${INK}" stroke-width="1.1" />` +
    `<path d="M9.5 12.3H14.5M12 9.8V14.8" stroke="#f8fafc" stroke-width="1.7" stroke-linecap="round" />` +
    `<circle cx="7" cy="6.2" r="1.1" fill="#ef4444" /><circle cx="17" cy="6.2" r="1.1" fill="#22c55e" />`,
  decider_combinator:
    `<rect x="4" y="4.5" width="16" height="15" rx="1.6" fill="#27313d" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="6.5" y="8.2" width="11" height="8.2" rx="1" fill="#16a34a" stroke="${INK}" stroke-width="1.1" />` +
    `<path d="M9.2 10.2L14.4 12.3L9.2 14.4" stroke="#f8fafc" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />` +
    `<circle cx="7" cy="6.2" r="1.1" fill="#ef4444" /><circle cx="17" cy="6.2" r="1.1" fill="#22c55e" />`,
  constant_combinator:
    `<rect x="4" y="4.5" width="16" height="15" rx="1.6" fill="#27313d" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="6.5" y="8.2" width="11" height="8.2" rx="1" fill="#eab308" stroke="${INK}" stroke-width="1.1" />` +
    `<circle cx="9.6" cy="12.3" r="1.3" fill="#18181b" /><circle cx="14.4" cy="12.3" r="1.3" fill="#18181b" />` +
    `<circle cx="7" cy="6.2" r="1.1" fill="#ef4444" /><circle cx="17" cy="6.2" r="1.1" fill="#22c55e" />`,
  selector_combinator:
    `<rect x="4" y="4.5" width="16" height="15" rx="1.6" fill="#27313d" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="6.5" y="8.2" width="11" height="8.2" rx="1" fill="#9333ea" stroke="${INK}" stroke-width="1.1" />` +
    `<path d="M9.4 14L12 10L14.6 14Z" fill="#f3e8ff" />` +
    `<circle cx="7" cy="6.2" r="1.1" fill="#ef4444" /><circle cx="17" cy="6.2" r="1.1" fill="#22c55e" />`,
  power_switch:
    `<rect x="4" y="5" width="16" height="14" rx="1.8" fill="#2c323d" stroke="${INK}" stroke-width="1.4" />` +
    `<circle cx="7.5" cy="12" r="2.2" fill="#f59e0b" stroke="${INK}" stroke-width="1" />` +
    `<circle cx="16.5" cy="12" r="2.2" fill="#22c55e" stroke="${INK}" stroke-width="1" />` +
    `<path d="M8.5 11.4L15 7.4" stroke="#e2e8f0" stroke-width="2.2" stroke-linecap="round" />`,
  small_lamp:
    `<rect x="10.5" y="12.5" width="3" height="7" rx="0.8" fill="#475569" stroke="${INK}" stroke-width="1.2" />` +
    `<circle cx="12" cy="9.5" r="4.5" fill="#fef08a" stroke="${INK}" stroke-width="1.3" />` +
    `<circle cx="12" cy="9.5" r="2" fill="#ffffff" />`,
  programmable_speaker:
    `<rect x="4" y="14" width="6" height="5.5" rx="1" fill="#334155" stroke="${INK}" stroke-width="1.3" />` +
    `<path d="M7.5 14L14.5 5.2H17.5V16.8H14.5L7.5 14Z" fill="#eab308" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round" />` +
    `<path d="M19.2 8.2C20.5 9.8 20.5 12.2 19.2 13.8" stroke="#38bdf8" stroke-width="1.6" stroke-linecap="round" />`,
  display_panel:
    `<rect x="3.5" y="4.5" width="17" height="12.5" rx="1.8" fill="#1e293b" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="5.5" y="6.5" width="13" height="8.5" rx="1" fill="#10b981" stroke="${INK}" stroke-width="1" />` +
    `<circle cx="12" cy="10.8" r="2.5" fill="#ecfdf5" />` +
    `<rect x="9.5" y="17" width="5" height="2.8" fill="#64748b" stroke="${INK}" stroke-width="1" />`,

  // =========================================================================
  // 8. POWER GENERATION & THERMAL / HEAT NETWORK (13)
  // =========================================================================
  boiler:
    `<rect x="3.5" y="7" width="17" height="11.5" rx="2.2" fill="#475569" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="6" y="3.5" width="3.6" height="4" rx="0.6" fill="#64748b" stroke="${INK}" stroke-width="1.1" />` +
    `<path d="M12 10C13.8 11.6 14.3 13.4 13.7 15C13.1 16.4 10.9 16.4 10.3 15C9.7 13.4 10.2 11.6 12 10Z" fill="#f97316" />` +
    `<circle cx="12" cy="14.2" r="1.2" fill="#fde047" />`,
  steam_engine:
    `<rect x="3" y="6.5" width="18" height="11" rx="2" fill="#2c3038" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="4.8" y="8" width="4" height="8" rx="0.8" fill="#ef4444" stroke="${INK}" stroke-width="0.9" />` +
    `<rect x="15.2" y="8" width="4" height="8" rx="0.8" fill="#ef4444" stroke="${INK}" stroke-width="0.9" />` +
    `<path d="M13 7.4L9.8 12.6H12.2L11 16.8L14.6 11.6H12.2L13 7.4Z" fill="#facc15" stroke="${INK}" stroke-width="0.8" stroke-linejoin="round" />`,
  steam_turbine:
    `<rect x="3" y="7" width="18" height="10" rx="2.5" fill="#475569" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M7.5 7V17M11 7V17M14.5 7V17" stroke="#cbd5e1" stroke-width="1.5" />` +
    `<rect x="16" y="8.5" width="3.5" height="7" rx="0.8" fill="#f59e0b" />` +
    `<rect x="5" y="4.5" width="5" height="2.8" rx="0.6" fill="#ea580c" stroke="${INK}" stroke-width="1" />`,
  solar_panel:
    `<polygon points="4.5,6 19.5,6 21,17.5 3,17.5" fill="#1d4ed8" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" />` +
    `<path d="M8.5 6L7.5 17.5M12 6V17.5M15.5 6L16.5 17.5M4 10H20M3.5 14H20.5" stroke="#93c5fd" stroke-width="1" opacity="0.85" />` +
    `<rect x="9.5" y="17.5" width="5" height="2.8" fill="#475569" stroke="${INK}" stroke-width="1.1" />`,
  accumulator:
    `<rect x="5" y="6" width="14" height="14" rx="2.2" fill="#2b313c" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="7" y="9" width="10" height="2.2" rx="0.8" fill="#38bdf8" />` +
    `<rect x="7" y="13.5" width="10" height="2.2" rx="0.8" fill="#38bdf8" />` +
    `<rect x="7.5" y="3.5" width="2.8" height="3" rx="0.5" fill="#f59e0b" stroke="${INK}" stroke-width="1" />` +
    `<rect x="13.7" y="3.5" width="2.8" height="3" rx="0.5" fill="#f59e0b" stroke="${INK}" stroke-width="1" />`,
  nuclear_reactor:
    `<rect x="3.5" y="4.5" width="17" height="15" rx="2" fill="#374151" stroke="${INK}" stroke-width="1.4" />` +
    `<circle cx="12" cy="12" r="5" fill="#10b981" stroke="${INK}" stroke-width="1.3" />` +
    `<circle cx="12" cy="12" r="2.2" fill="#a7f3d0" />` +
    `<path d="M5 6H7.5M16.5 6H19M5 18H7.5M16.5 18H19" stroke="#facc15" stroke-width="1.6" stroke-linecap="round" />`,
  heat_pipe:
    `<path d="M3 10H21V14H3V10Z" fill="#b45309" stroke="${INK}" stroke-width="1.2" />` +
    `<path d="M10 3H14V21H10V3Z" fill="#b45309" stroke="${INK}" stroke-width="1.2" />` +
    `<rect x="8.5" y="8.5" width="7" height="7" rx="1.2" fill="#f97316" stroke="${INK}" stroke-width="1.1" />`,
  heat_exchanger:
    `<rect x="3" y="6.5" width="18" height="11" rx="2" fill="#475569" stroke="${INK}" stroke-width="1.3" />` +
    `<path d="M6.5 6.5V17.5M10 6.5V17.5M13.5 6.5V17.5M17 6.5V17.5" stroke="#ea580c" stroke-width="1.6" />` +
    `<rect x="7" y="10" width="10" height="4" rx="1" fill="#fb923c" />`,
  heating_tower:
    `<polygon points="6,19.5 8,5 16,5 18,19.5" fill="#374151" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" />` +
    `<circle cx="12" cy="7.5" r="3" fill="#f97316" stroke="${INK}" stroke-width="1.1" />` +
    `<path d="M7.5 12H16.5M7 15.5H17" stroke="#ea580c" stroke-width="1.5" />`,
  lightning_rod:
    `<path d="M8.5 20L10.6 7H13.4L15.5 20H8.5Z" fill="#475569" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round" />` +
    `<path d="M12 2.8V7" stroke="#38bdf8" stroke-width="2" stroke-linecap="round" />` +
    `<circle cx="12" cy="4.2" r="2" fill="#7dd3fc" stroke="${INK}" stroke-width="0.9" />` +
    `<path d="M16.5 4.5L14.5 8H16.2L14.8 11" stroke="#facc15" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />`,
  lightning_collector:
    `<path d="M6.5 20L9.5 6.5H14.5L17.5 20H6.5Z" fill="#334155" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" />` +
    `<ellipse cx="12" cy="6.5" rx="6.2" ry="2.2" fill="#c026d3" stroke="${INK}" stroke-width="1.1" />` +
    `<circle cx="12" cy="5.5" r="2.2" fill="#f5d0fe" stroke="${INK}" stroke-width="0.9" />` +
    `<path d="M8.5 12.5H15.5M7.8 16H16.2" stroke="#38bdf8" stroke-width="1.5" />`,
  fusion_reactor:
    `<rect x="3.2" y="4" width="17.6" height="16" rx="2.4" fill="#1e293b" stroke="${INK}" stroke-width="1.4" />` +
    `<circle cx="12" cy="12" r="5.4" fill="#0ea5e9" stroke="#bae6fd" stroke-width="1.4" />` +
    `<ellipse cx="12" cy="12" rx="5.2" ry="2.2" transform="rotate(-25 12 12)" stroke="#ffffff" stroke-width="1.2" />` +
    `<circle cx="12" cy="12" r="2" fill="#ffffff" />`,
  fusion_generator:
    `<rect x="3" y="6.5" width="18" height="11" rx="2.5" fill="#1e293b" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="5.2" y="8.5" width="8.5" height="7" rx="1.6" fill="#06b6d4" stroke="${INK}" stroke-width="1.1" />` +
    `<path d="M7.5 10.5H11.5M7.5 13.5H11.5" stroke="#e0f2fe" stroke-width="1.4" stroke-linecap="round" />` +
    `<rect x="15" y="8" width="4" height="8" rx="1" fill="#38bdf8" stroke="${INK}" stroke-width="1" />`,

  // =========================================================================
  // 9. EXTRACTION, SMELTING, CRAFTING & PROCESSING (21)
  // =========================================================================
  burner_mining_drill:
    `<rect x="4.5" y="4.5" width="15" height="9.5" rx="1.5" fill="#3f3f46" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="6.8" y="6.4" width="10.4" height="4.8" rx="0.8" fill="#f97316" stroke="${INK}" stroke-width="0.9" />` +
    `<path d="M9.2 14H14.8L12.8 20.5H11.2L9.2 14Z" fill="#d4d7de" stroke="${INK}" stroke-width="1.2" />` +
    `<path d="M10 16.5H14M10.8 18.6H13.2" stroke="#1f2228" stroke-width="1.1" />`,
  electric_mining_drill:
    `<rect x="3.8" y="4" width="16.4" height="10" rx="1.6" fill="#2c3038" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="5.8" y="6" width="12.4" height="5" fill="#0ea5e9" />` +
    `<path d="M8.8 14H15.2L13 21H11L8.8 14Z" fill="#e2e8f0" stroke="${INK}" stroke-width="1.2" />` +
    `<path d="M9.6 16.5H14.4M10.4 18.8H13.6" stroke="#1f2228" stroke-width="1.2" />` +
    `<rect x="2.8" y="11.5" width="3" height="5.2" rx="0.8" fill="#4f5460" />` +
    `<rect x="18.2" y="11.5" width="3" height="5.2" rx="0.8" fill="#4f5460" />`,
  big_mining_drill:
    `<rect x="3" y="3.5" width="18" height="10.5" rx="1.8" fill="#27272a" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="5" y="5.5" width="14" height="5.5" rx="0.8" fill="#f97316" stroke="${INK}" stroke-width="1" />` +
    `<path d="M6.2 14H11.2L9.2 20.6H8.2L6.2 14Z" fill="#e2e8f0" stroke="${INK}" stroke-width="1.1" />` +
    `<path d="M12.8 14H17.8L15.8 20.6H14.8L12.8 14Z" fill="#e2e8f0" stroke="${INK}" stroke-width="1.1" />` +
    `<path d="M7 8.2H17" stroke="#fef08a" stroke-width="1.5" stroke-linecap="round" />`,
  pumpjack:
    `<rect x="3.5" y="16.5" width="17" height="3.2" rx="0.8" fill="#1e293b" stroke="${INK}" stroke-width="1.2" />` +
    `<path d="M9 16.5L12 7.5L15 16.5" stroke="#94a3b8" stroke-width="1.8" stroke-linejoin="round" />` +
    `<path d="M5 9.5L18.5 5.2" stroke="#f59e0b" stroke-width="2.4" stroke-linecap="round" />` +
    `<path d="M5 9.5V16.5" stroke="#cbd5e1" stroke-width="1.5" stroke-linecap="round" />` +
    `<circle cx="18.2" cy="5.4" r="2.1" fill="#475569" stroke="${INK}" stroke-width="1.1" />` +
    `<circle cx="5" cy="17.8" r="1.5" fill="#6d28d9" />`,
  stone_furnace:
    `<path d="M5 10C5 6.2 8.1 3.5 12 3.5C15.9 3.5 19 6.2 19 10V20H5V10Z" fill="#78716c" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="8.5" y="2.5" width="7" height="3" rx="0.8" fill="#a8a29e" stroke="${INK}" stroke-width="1.1" />` +
    `<path d="M8.5 20V14C8.5 12.1 10.1 10.6 12 10.6C13.9 10.6 15.5 12.1 15.5 14V20H8.5Z" fill="#18191d" />` +
    `<path d="M12 12.3C13.4 13.7 14 15 14 16.4C14 17.6 13.1 18.6 12 18.6C10.9 18.6 10 17.6 10 16.4C10 15 10.6 13.7 12 12.3Z" fill="#f97316" />` +
    `<circle cx="12" cy="16.8" r="1.2" fill="#fde047" />`,
  steel_furnace:
    `<rect x="4.5" y="6.5" width="15" height="13.5" rx="1.6" fill="#64748b" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="6.5" y="3" width="3.4" height="3.8" fill="#94a3b8" stroke="${INK}" stroke-width="1" />` +
    `<rect x="14.1" y="3" width="3.4" height="3.8" fill="#94a3b8" stroke="${INK}" stroke-width="1" />` +
    `<rect x="7.8" y="11.5" width="8.4" height="6.8" rx="1.2" fill="#18191d" />` +
    `<path d="M12 12.6C13.5 14 14 15.3 13.5 16.6C13 17.6 11 17.6 10.5 16.6C10 15.3 10.5 14 12 12.6Z" fill="#f97316" />` +
    `<circle cx="12" cy="16" r="1.1" fill="#fde047" />`,
  electric_furnace:
    `<rect x="3.5" y="4.5" width="17" height="15.5" rx="2" fill="#334155" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="5.5" y="6.5" width="13" height="3" rx="0.6" fill="#f97316" />` +
    `<rect x="6.2" y="11.2" width="11.6" height="6.4" rx="1" fill="#18191d" stroke="#f97316" stroke-width="1.1" />` +
    `<path d="M12.6 11.8L10.4 14.8H12L11.2 17L13.8 14H12.2L12.6 11.8Z" fill="#38bdf8" />`,
  assembling_machine_1:
    `<rect x="3.5" y="4" width="17" height="16" rx="2" fill="#2c3038" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="5" y="5.5" width="14" height="3.4" fill="#60a5fa" />` +
    `<circle cx="12" cy="13.8" r="3.6" stroke="#d4d7de" stroke-width="1.8" stroke-dasharray="2.2 1.2" />` +
    `<circle cx="12" cy="13.8" r="1.3" fill="#60a5fa" />` +
    svgTierPips(1, '#facc15', 7.2),
  assembling_machine_2:
    `<rect x="3.5" y="4" width="17" height="16" rx="2" fill="#2c3038" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="5" y="5.5" width="14" height="3.4" fill="#2563eb" />` +
    `<circle cx="9.6" cy="14" r="3.1" stroke="#d4d7de" stroke-width="1.7" stroke-dasharray="2 1.2" />` +
    `<circle cx="15.4" cy="12.6" r="2.2" stroke="#60a5fa" stroke-width="1.5" stroke-dasharray="1.8 1" />` +
    svgTierPips(2, '#facc15', 7.2),
  assembling_machine_3:
    `<rect x="3.5" y="4" width="17" height="16" rx="2" fill="#2c3038" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="5" y="5.5" width="14" height="3.4" fill="#eab308" />` +
    `<circle cx="9.4" cy="14" r="3.1" stroke="#fef08a" stroke-width="1.7" stroke-dasharray="2 1.1" />` +
    `<circle cx="15.4" cy="12.4" r="2.3" stroke="#d4d7de" stroke-width="1.5" stroke-dasharray="1.8 1" />` +
    svgTierPips(3, '#111317', 7.2),
  oil_refinery:
    `<rect x="4" y="14" width="16" height="6" rx="1" fill="#334155" stroke="${INK}" stroke-width="1.3" />` +
    `<rect x="5.5" y="5" width="4.2" height="10" rx="1.2" fill="#94a3b8" stroke="${INK}" stroke-width="1.2" />` +
    `<rect x="11" y="7.5" width="3.8" height="7.5" rx="1" fill="#64748b" stroke="${INK}" stroke-width="1.2" />` +
    `<rect x="16" y="4" width="2.4" height="11" rx="0.6" fill="#475569" stroke="${INK}" stroke-width="1.1" />` +
    `<circle cx="17.2" cy="3.2" r="1.4" fill="#f97316" />`,
  chemical_plant:
    `<rect x="3.5" y="14.5" width="17" height="5.5" rx="1" fill="#334155" stroke="${INK}" stroke-width="1.3" />` +
    `<rect x="5" y="6.5" width="5.5" height="8.5" rx="2" fill="#38bdf8" stroke="${INK}" stroke-width="1.2" />` +
    `<rect x="13.5" y="6.5" width="5.5" height="8.5" rx="2" fill="#06b6d4" stroke="${INK}" stroke-width="1.2" />` +
    `<path d="M10.5 9.5H13.5" stroke="#e2e8f0" stroke-width="1.8" />`,
  centrifuge:
    `<rect x="3.5" y="5" width="17" height="14.5" rx="2" fill="#27313d" stroke="${INK}" stroke-width="1.4" />` +
    `<circle cx="8.5" cy="12.2" r="3.4" fill="#15803d" stroke="${INK}" stroke-width="1.1" />` +
    `<circle cx="15.5" cy="12.2" r="3.4" fill="#15803d" stroke="${INK}" stroke-width="1.1" />` +
    `<circle cx="8.5" cy="12.2" r="1.4" fill="#86efac" />` +
    `<circle cx="15.5" cy="12.2" r="1.4" fill="#86efac" />` +
    `<path d="M5.5 7H18.5" stroke="#4ade80" stroke-width="1.3" stroke-linecap="round" />`,
  recycler:
    `<rect x="3.5" y="5.5" width="17" height="13" rx="1.8" fill="#334155" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M7 9.5L10 7.5L13 9.5M17 14.5L14 16.5L11 14.5" stroke="#facc15" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />` +
    `<circle cx="12" cy="12" r="2.2" fill="#94a3b8" stroke="${INK}" stroke-width="1" />`,
  foundry:
    `<rect x="3.2" y="13.5" width="17.6" height="6.2" rx="1.2" fill="#334155" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M5.5 7H18.5L16.5 14H7.5L5.5 7Z" fill="#475569" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round" />` +
    `<ellipse cx="12" cy="7.2" rx="6.4" ry="2.2" fill="#f97316" stroke="${INK}" stroke-width="1.1" />` +
    `<ellipse cx="12" cy="7.2" rx="3.4" ry="1" fill="#fde047" />` +
    `<path d="M12 10.5V16.8" stroke="#fb923c" stroke-width="2" stroke-linecap="round" />`,
  electromagnetic_plant:
    `<rect x="3.5" y="13" width="17" height="6.8" rx="1.4" fill="#2e1065" stroke="${INK}" stroke-width="1.4" />` +
    `<ellipse cx="12" cy="9.5" rx="6.8" ry="2.8" stroke="#e879f9" stroke-width="1.9" />` +
    `<ellipse cx="12" cy="9.5" rx="3.8" ry="5.2" stroke="#38bdf8" stroke-width="1.4" />` +
    `<circle cx="12" cy="9.5" r="2.2" fill="#f5d0fe" stroke="${INK}" stroke-width="0.9" />`,
  biochamber:
    `<rect x="4" y="14.5" width="16" height="5.2" rx="1.2" fill="#365314" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M5.5 14.5C5.5 8.5 8.2 4.5 12 4.5C15.8 4.5 18.5 8.5 18.5 14.5H5.5Z" fill="#84cc16" stroke="${INK}" stroke-width="1.4" />` +
    `<circle cx="9.8" cy="10.8" r="1.5" fill="#ecfccb" /><circle cx="14.4" cy="9.4" r="1.2" fill="#fef08a" /><circle cx="13.2" cy="12.6" r="1.1" fill="#ecfccb" />`,
  agricultural_tower:
    `<rect x="7" y="14.5" width="10" height="5.2" rx="1.2" fill="#475569" stroke="${INK}" stroke-width="1.3" />` +
    `<rect x="10.2" y="6.5" width="3.6" height="8.2" fill="#65a30d" stroke="${INK}" stroke-width="1.2" />` +
    `<path d="M5.2 8.5L12 5.2L18.8 8.5" stroke="#a3e635" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />` +
    `<circle cx="5.2" cy="10.8" r="1.8" fill="#f59e0b" stroke="${INK}" stroke-width="0.9" />` +
    `<circle cx="18.8" cy="10.8" r="1.8" fill="#84cc16" stroke="${INK}" stroke-width="0.9" />`,
  captive_sausage_dog_kennel:
    `<path d="M4 11L12 4.2L20 11V19.6H4V11Z" fill="#b45309" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" />` +
    `<path d="M3 11.2L12 3.8L21 11.2" stroke="#10b981" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />` +
    `<path d="M9.2 19.6V14.2C9.2 12.6 10.5 11.4 12 11.4C13.5 11.4 14.8 12.6 14.8 14.2V19.6H9.2Z" fill="#181c24" />` +
    `<circle cx="12" cy="8.4" r="1.4" fill="#fef3c7" stroke="${INK}" stroke-width="0.8" />`,
  cryogenic_plant:
    `<rect x="3.5" y="5" width="17" height="14.8" rx="2.2" fill="#164e63" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M12 7V17M7.4 12H16.6M8.8 8.8L15.2 15.2M15.2 8.8L8.8 15.2" stroke="#67e8f9" stroke-width="1.7" stroke-linecap="round" />` +
    `<circle cx="12" cy="12" r="2.1" fill="#ecfeff" stroke="${INK}" stroke-width="0.9" />`,
  crusher:
    `<rect x="5" y="3.5" width="14" height="17" rx="1.6" fill="#334155" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="7.2" y="6.5" width="9.6" height="3.2" rx="1" fill="#94a3b8" stroke="${INK}" stroke-width="1" />` +
    `<rect x="7.2" y="13.8" width="9.6" height="3.2" rx="1" fill="#94a3b8" stroke="${INK}" stroke-width="1" />` +
    `<path d="M8.5 11.7H15.5" stroke="#f59e0b" stroke-width="1.4" stroke-dasharray="2 1.5" />`,

  // =========================================================================
  // 10. RESEARCH, BEACONS, SPACE PLATFORMS & ROCKETS (10)
  // =========================================================================
  lab:
    `<path d="M5 15C5 9.8 8.1 5.5 12 5.5C15.9 5.5 19 9.8 19 15H5Z" fill="#293242" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M8.5 15C8.5 11.6 10.1 8.8 12 8.8C13.9 8.8 15.5 11.6 15.5 15H8.5Z" fill="#a855f7" opacity="0.9" />` +
    `<rect x="4" y="15" width="16" height="4.5" rx="1" fill="#3a3f4a" stroke="${INK}" stroke-width="1.3" />` +
    `<circle cx="12" cy="4.2" r="1.5" fill="#c084fc" />`,
  biolab:
    `<path d="M4.2 15.2C4.2 9 7.8 4.6 12 4.6C16.2 4.6 19.8 9 19.8 15.2H4.2Z" fill="#365314" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M7.5 15.2C7.5 11.2 9.6 8 12 8C14.4 8 16.5 11.2 16.5 15.2H7.5Z" fill="#a3e635" />` +
    `<rect x="3.5" y="15.2" width="17" height="4.4" rx="1.2" fill="#4d7c0f" stroke="${INK}" stroke-width="1.3" />` +
    `<circle cx="12" cy="11.6" r="1.8" fill="#fef08a" stroke="${INK}" stroke-width="0.8" />`,
  beacon:
    `<rect x="4" y="13.5" width="16" height="6.5" rx="1.2" fill="#334155" stroke="${INK}" stroke-width="1.4" />` +
    `<ellipse cx="12" cy="9.5" rx="6.2" ry="2.6" stroke="#38bdf8" stroke-width="1.6" />` +
    `<ellipse cx="12" cy="9.5" rx="3.4" ry="5.2" stroke="#0ea5e9" stroke-width="1.4" />` +
    `<circle cx="12" cy="9.5" r="2.1" fill="#38bdf8" stroke="${INK}" stroke-width="1" />`,
  rocket_silo:
    `<rect x="3" y="4" width="18" height="16" rx="1.6" fill="#475569" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="5" y="6" width="14" height="12" rx="1" fill="#181c24" stroke="#facc15" stroke-width="1.2" />` +
    `<path d="M12 6.8L14.6 11.2V15.5H9.4V11.2L12 6.8Z" fill="#e2e8f0" stroke="${INK}" stroke-width="1" />` +
    `<path d="M9.4 13.5L7.6 16H9.4M14.6 13.5L16.4 16H14.6" fill="#ef4444" stroke="${INK}" stroke-width="0.9" />`,
  cargo_landing_pad:
    `<polygon points="7,3 17,3 21,7 21,17 17,21 7,21 3,17 3,7" fill="#334155" stroke="${INK}" stroke-width="1.4" />` +
    `<circle cx="12" cy="12" r="5" fill="#0f172a" stroke="#38bdf8" stroke-width="1.3" />` +
    `<path d="M12 7V17M7 12H17" stroke="#facc15" stroke-width="1.1" />`,
  cargo_bay:
    `<rect x="3.5" y="4.5" width="17" height="15" rx="1.8" fill="#475569" stroke="${INK}" stroke-width="1.4" />` +
    `<circle cx="8.5" cy="12" r="2.7" fill="#1e293b" stroke="#94a3b8" stroke-width="1.2" />` +
    `<circle cx="15.5" cy="12" r="2.7" fill="#1e293b" stroke="#94a3b8" stroke-width="1.2" />`,
  landing_pad_unloading_bay:
    `<rect x="4" y="6" width="16" height="14" rx="1.6" fill="#334155" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="6.5" y="3" width="11" height="5" rx="1" fill="#0ea5e9" stroke="${INK}" stroke-width="1.1" />` +
    `<path d="M12 10V4.5M9.5 7L12 4.5L14.5 7" stroke="#f8fafc" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />`,
  space_platform_hub:
    `<polygon points="7,3 17,3 21,7 21,17 17,21 7,21 3,17 3,7" fill="#64748b" stroke="${INK}" stroke-width="1.4" />` +
    `<circle cx="12" cy="12" r="4.6" fill="#38bdf8" stroke="#0f172a" stroke-width="1.3" />` +
    `<circle cx="6.5" cy="6.5" r="1.2" fill="#facc15" /><circle cx="17.5" cy="6.5" r="1.2" fill="#facc15" />` +
    `<circle cx="6.5" cy="17.5" r="1.2" fill="#facc15" /><circle cx="17.5" cy="17.5" r="1.2" fill="#facc15" />`,
  asteroid_collector:
    `<rect x="5" y="10" width="14" height="10" rx="1.6" fill="#475569" stroke="${INK}" stroke-width="1.4" />` +
    `<path d="M8 10L6 4.5L9.5 4.5M16 10L18 4.5L14.5 4.5" stroke="#f59e0b" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />` +
    `<circle cx="12" cy="15" r="2.2" fill="#facc15" stroke="${INK}" stroke-width="1" />`,
  thruster:
    `<rect x="4.5" y="3.5" width="5.5" height="9" rx="1.5" fill="#dc3d24" stroke="${INK}" stroke-width="1.2" />` +
    `<rect x="14" y="3.5" width="5.5" height="9" rx="1.5" fill="#1e8ff0" stroke="${INK}" stroke-width="1.2" />` +
    `<path d="M8.5 12.5H15.5L18 20.5H6L8.5 12.5Z" fill="#64748b" stroke="${INK}" stroke-width="1.3" />` +
    `<path d="M9.5 20.5H14.5" stroke="#38bdf8" stroke-width="1.6" stroke-linecap="round" />`,

  // =========================================================================
  // 11. PERIMETER DEFENSE & TURRETS (11)
  // =========================================================================
  stone_wall:
    `<path d="M3.5 9V5.5H7.5V8H10.2V5.5H13.8V8H16.5V5.5H20.5V19.5H3.5V9Z" fill="#7c8594" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" />` +
    `<path d="M3.5 12H20.5M3.5 15.8H20.5M9.5 12V15.8M15 12V15.8M12 15.8V19.5" stroke="#374151" stroke-width="1.2" />`,
  gate:
    `<rect x="3.5" y="4.5" width="4" height="15.5" rx="0.8" fill="#475569" stroke="${INK}" stroke-width="1.3" />` +
    `<rect x="16.5" y="4.5" width="4" height="15.5" rx="0.8" fill="#475569" stroke="${INK}" stroke-width="1.3" />` +
    `<rect x="7.5" y="7" width="9" height="11" fill="#334155" stroke="${INK}" stroke-width="1.2" />` +
    `<path d="M7.5 15.5H16.5" stroke="#facc15" stroke-width="2.2" />` +
    `<path d="M12 7V18" stroke="${INK}" stroke-width="1.3" />`,
  radar:
    `<path d="M6.5 20L10 13H14L17.5 20H6.5Z" fill="#3f4654" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round" />` +
    `<path d="M6 7.5C8.5 4.2 14.5 4.2 18 8.2L12.2 13.5L6 7.5Z" fill="#cbd5e1" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round" />` +
    `<path d="M12 8.2L15.5 4.5" stroke="#f59e0b" stroke-width="1.6" stroke-linecap="round" />` +
    `<circle cx="15.8" cy="4.2" r="1.4" fill="#38bdf8" />`,
  gun_turret:
    `<rect x="5" y="14.5" width="14" height="5.5" rx="1.2" fill="#334155" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="6.5" y="8" width="11" height="7" rx="1.5" fill="#f97316" stroke="${INK}" stroke-width="1.3" />` +
    `<rect x="9.2" y="3.2" width="2.2" height="5.5" rx="0.5" fill="#cbd5e1" stroke="${INK}" stroke-width="1" />` +
    `<rect x="12.6" y="3.2" width="2.2" height="5.5" rx="0.5" fill="#cbd5e1" stroke="${INK}" stroke-width="1" />` +
    `<circle cx="12" cy="11.5" r="1.8" fill="#1e293b" />`,
  laser_turret:
    `<rect x="5.5" y="14.5" width="13" height="5.5" rx="1.2" fill="#2c3038" stroke="${INK}" stroke-width="1.4" />` +
    `<polygon points="8,14.5 12,6.5 16,14.5" fill="#475569" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round" />` +
    `<circle cx="12" cy="7.5" r="3.4" fill="#fb7185" stroke="${INK}" stroke-width="1.2" />` +
    `<circle cx="12" cy="7.5" r="1.4" fill="#fff1f2" />` +
    `<path d="M12 2.2V4.1M7 4.5L8.4 5.6M17 4.5L15.6 5.6" stroke="#f43f5e" stroke-width="1.4" stroke-linecap="round" />`,
  flamethrower_turret:
    `<rect x="4.5" y="14.5" width="15" height="5.2" rx="1.2" fill="#334155" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="6" y="8.5" width="8.5" height="6.2" rx="1.5" fill="#ea580c" stroke="${INK}" stroke-width="1.2" />` +
    `<path d="M14.5 10.6H18.5" stroke="#cbd5e1" stroke-width="2.4" stroke-linecap="round" />` +
    `<path d="M18.8 7.5C20.8 9.2 20.8 12.2 18.6 13.8C17.8 12 17.8 9.5 18.8 7.5Z" fill="#fde047" stroke="#f97316" stroke-width="0.9" />`,
  rocket_turret:
    `<rect x="4.5" y="14.5" width="15" height="5.2" rx="1.2" fill="#334155" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="5.5" y="6.8" width="13" height="8" rx="1.6" fill="#d97706" stroke="${INK}" stroke-width="1.3" />` +
    `<circle cx="8.8" cy="10.8" r="1.7" fill="#181c24" stroke="#fef08a" stroke-width="0.9" />` +
    `<circle cx="15.2" cy="10.8" r="1.7" fill="#181c24" stroke="#fef08a" stroke-width="0.9" />` +
    `<path d="M12 3.2L13.8 6.8H10.2L12 3.2Z" fill="#ef4444" stroke="${INK}" stroke-width="0.9" />`,
  tesla_turret:
    `<rect x="5" y="15" width="14" height="4.8" rx="1.2" fill="#1e293b" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="9.8" y="8.5" width="4.4" height="6.8" fill="#475569" stroke="${INK}" stroke-width="1.1" />` +
    `<ellipse cx="12" cy="8.2" rx="5.2" ry="2.2" fill="#38bdf8" stroke="${INK}" stroke-width="1.2" />` +
    `<path d="M6.2 4.8L8.4 6.8M17.8 4.8L15.6 6.8M12 2.5V5.6" stroke="#7dd3fc" stroke-width="1.5" stroke-linecap="round" />`,
  artillery_turret:
    `<rect x="4" y="14" width="16" height="5.8" rx="1.4" fill="#334155" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="6.2" y="8.5" width="10" height="5.8" rx="1.4" fill="#dc2626" stroke="${INK}" stroke-width="1.3" />` +
    `<path d="M13 9.4L20.4 3.8" stroke="#e2e8f0" stroke-width="2.9" stroke-linecap="round" />` +
    `<circle cx="9.6" cy="11.4" r="1.4" fill="#fef08a" />`,
  railgun_turret:
    `<rect x="4" y="14.2" width="16" height="5.4" rx="1.2" fill="#1e3a8a" stroke="${INK}" stroke-width="1.4" />` +
    `<rect x="6" y="7.5" width="11" height="7" rx="1.4" fill="#22d3ee" stroke="${INK}" stroke-width="1.3" />` +
    `<path d="M9.5 3.2V8.2M14.5 3.2V8.2" stroke="#e0f2fe" stroke-width="2.1" stroke-linecap="round" />` +
    `<path d="M12 4.2V12.5" stroke="#fef08a" stroke-width="1.4" stroke-linecap="round" />`,
  land_mine:
    `<polygon points="8,4.5 16,4.5 20,9.5 20,14.5 16,19.5 8,19.5 4,14.5 4,9.5" fill="#475569" stroke="${INK}" stroke-width="1.4" />` +
    `<circle cx="12" cy="12" r="4.6" fill="#eab308" stroke="${INK}" stroke-width="1.2" />` +
    `<circle cx="12" cy="12" r="1.8" fill="#ef4444" />`,
};
