/**
 * Reusable pure-string 24x24 SVG primitive builders for Capytorio's canonical icon registry.
 * Shared by both React UI (`CapytorioSlotIcon.tsx`) and 3D Alt-Mode badges (`CapytorioAltIconRenderer.ts`).
 * Strictly zero `<text>` tags and high-contrast `#111317` strokes for mobile portrait readability.
 */

export const ICON_INK = '#111317';

export function svgTierPips(tier: 1 | 2 | 3 | 4, fill = '#facc15', y = 18.6): string {
  const gap = 3.1;
  const totalW = (tier - 1) * gap;
  const startX = 12 - totalW * 0.5;
  let out = '';
  for (let i = 0; i < tier; i++) {
    const cx = +(startX + i * gap).toFixed(2);
    out += `<circle cx="${cx}" cy="${y}" r="1.15" fill="${fill}" stroke="${ICON_INK}" stroke-width="0.7" />`;
  }
  return out;
}

export function svgBelt(color: string, tier: 1 | 2 | 3 | 4): string {
  const chevrons =
    tier === 1
      ? `<path d="M9.5 8.8L14.2 12L9.5 15.2" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />`
      : tier === 2
        ? `<path d="M7.2 8.8L11.2 12L7.2 15.2M12.6 8.8L16.6 12L12.6 15.2" stroke="${color}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" />`
        : tier === 3
          ? `<path d="M5.6 9L9 12L5.6 15M10.2 9L13.6 12L10.2 15M14.8 9L18.2 12L14.8 15" stroke="${color}" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" />`
          : `<path d="M4.8 9.2L7.8 12L4.8 14.8M8.7 9.2L11.7 12L8.7 14.8M12.6 9.2L15.6 12L12.6 14.8M16.5 9.2L19.5 12L16.5 14.8" stroke="${color}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" />`;
  const turboTrim =
    tier === 4
      ? `<path d="M3.5 6.8H20.5M3.5 17.2H20.5" stroke="#facc15" stroke-width="0.9" />`
      : '';
  return (
    `<rect x="3" y="4" width="18" height="16" rx="1.6" fill="#222630" stroke="${ICON_INK}" stroke-width="1.4" />` +
    `<rect x="3" y="4" width="18" height="2.7" fill="${color}" stroke="${ICON_INK}" stroke-width="0.8" />` +
    `<rect x="3" y="17.3" width="18" height="2.7" fill="${color}" stroke="${ICON_INK}" stroke-width="0.8" />` +
    turboTrim +
    chevrons
  );
}

export function svgUndergroundBelt(color: string, tier: 1 | 2 | 3 | 4): string {
  return (
    `<path d="M3.8 18.5V9.2C3.8 6.2 7.5 4.4 12 4.4C16.5 4.4 20.2 6.2 20.2 9.2V18.5H3.8Z" fill="#2c313b" stroke="${ICON_INK}" stroke-width="1.4" />` +
    `<path d="M6.4 18.5V11.6C6.4 9.3 8.9 7.8 12 7.8C15.1 7.8 17.6 9.3 17.6 11.6V18.5H6.4Z" fill="#13161c" />` +
    `<rect x="3.8" y="15.8" width="16.4" height="3.2" fill="${color}" stroke="${ICON_INK}" stroke-width="1" />` +
    `<path d="M12 9.2V14.4M9.5 12.2L12 14.7L14.5 12.2" stroke="${color}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />` +
    svgTierPips(tier, '#fef08a', 6.3)
  );
}

export function svgSplitter(color: string, tier: 1 | 2 | 3 | 4): string {
  return (
    `<rect x="3" y="4.5" width="18" height="15" rx="1.6" fill="#252933" stroke="${ICON_INK}" stroke-width="1.4" />` +
    `<rect x="9.2" y="4.5" width="5.6" height="15" fill="${color}" stroke="${ICON_INK}" stroke-width="1.15" />` +
    `<path d="M4.6 12H8.8M15.2 8.4H19.4M15.2 15.6H19.4" stroke="#e5e7eb" stroke-width="1.75" stroke-linecap="round" />` +
    `<path d="M17.3 6.8L19.5 8.4L17.3 10M17.3 14L19.5 15.6L17.3 17.2" stroke="#e5e7eb" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" />` +
    svgTierPips(tier, '#111317', 12)
  );
}

export type InserterIconVariant =
  | 'burner'
  | 'standard'
  | 'long'
  | 'fast'
  | 'bulk'
  | 'stack';

export function svgInserter(color: string, variant: InserterIconVariant): string {
  const base = `<rect x="6.6" y="15.2" width="10.8" height="4.8" rx="1.1" fill="#2e3340" stroke="${ICON_INK}" stroke-width="1.4" />`;
  if (variant === 'burner') {
    return (
      base +
      `<rect x="8.6" y="16.4" width="6.8" height="2.4" rx="0.6" fill="#f97316" />` +
      `<circle cx="12" cy="14.6" r="2.5" fill="${color}" stroke="${ICON_INK}" stroke-width="1.2" />` +
      `<path d="M12 13L7.8 8L14.2 5.2" stroke="${color}" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round" />` +
      `<circle cx="7.8" cy="8" r="1.7" fill="#cbd5e1" stroke="${ICON_INK}" stroke-width="1" />` +
      `<path d="M14.2 5.2L17.8 4M14.2 5.2L17.2 7.8" stroke="#cbd5e1" stroke-width="1.75" stroke-linecap="round" />`
    );
  }
  if (variant === 'long') {
    return (
      base +
      `<circle cx="12" cy="15" r="2.4" fill="${color}" stroke="${ICON_INK}" stroke-width="1.2" />` +
      `<path d="M12 13.4L5.2 9.4L10.8 4.4L16.4 4.4" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />` +
      `<circle cx="5.2" cy="9.4" r="1.5" fill="#e5e7eb" stroke="${ICON_INK}" stroke-width="0.95" />` +
      `<circle cx="10.8" cy="4.4" r="1.4" fill="#e5e7eb" stroke="${ICON_INK}" stroke-width="0.95" />` +
      `<path d="M16.4 4.4L19.6 3.2M16.4 4.4L19.2 6.8" stroke="#e5e7eb" stroke-width="1.7" stroke-linecap="round" />`
    );
  }
  if (variant === 'fast') {
    return (
      base +
      `<circle cx="12" cy="15" r="2.6" fill="${color}" stroke="${ICON_INK}" stroke-width="1.2" />` +
      `<path d="M12 13L7.4 7.6L14.6 4.8" stroke="${color}" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round" />` +
      `<circle cx="7.4" cy="7.6" r="1.7" fill="#e5e7eb" stroke="${ICON_INK}" stroke-width="1" />` +
      `<path d="M14.6 4.8L18.5 3.6M14.6 4.8L17.8 7.8" stroke="#e5e7eb" stroke-width="1.8" stroke-linecap="round" />` +
      `<path d="M17.2 10.6L15 13.6H16.8L15.8 16.4L18.8 13H17L17.2 10.6Z" fill="#facc15" stroke="${ICON_INK}" stroke-width="0.6" />`
    );
  }
  if (variant === 'bulk') {
    return (
      base +
      `<circle cx="12" cy="15" r="2.8" fill="${color}" stroke="${ICON_INK}" stroke-width="1.2" />` +
      `<path d="M12 13L7.2 7.8L14 4.8" stroke="${color}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />` +
      `<circle cx="7.2" cy="7.8" r="1.85" fill="#e5e7eb" stroke="${ICON_INK}" stroke-width="1" />` +
      `<path d="M14 4.8L18.8 3.2M14 4.8L19 6.2M14 4.8L17.4 8.6" stroke="#e5e7eb" stroke-width="1.65" stroke-linecap="round" />` +
      `<rect x="9.5" y="16.5" width="5" height="2" rx="0.5" fill="${color}" />`
    );
  }
  if (variant === 'stack') {
    return (
      base +
      `<rect x="7.8" y="16.4" width="8.4" height="2.2" rx="0.5" fill="#22c55e" />` +
      `<circle cx="12" cy="14.8" r="2.7" fill="${color}" stroke="${ICON_INK}" stroke-width="1.2" />` +
      `<path d="M12 13L7 7.6L13.8 4.6" stroke="${color}" stroke-width="3.0" stroke-linecap="round" stroke-linejoin="round" />` +
      `<circle cx="7" cy="7.6" r="1.75" fill="#38bdf8" stroke="${ICON_INK}" stroke-width="1" />` +
      `<rect x="14.2" y="3.2" width="5" height="2.1" rx="0.5" fill="#facc15" stroke="${ICON_INK}" stroke-width="0.8" />` +
      `<rect x="14.6" y="5.7" width="4.4" height="2.1" rx="0.5" fill="#fb923c" stroke="${ICON_INK}" stroke-width="0.8" />`
    );
  }
  // standard
  return (
    base +
    `<circle cx="12" cy="15" r="2.6" fill="${color}" stroke="${ICON_INK}" stroke-width="1.2" />` +
    `<path d="M12 13L7.5 7.5L14.5 4.8" stroke="${color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />` +
    `<circle cx="7.5" cy="7.5" r="1.8" fill="#e5e7eb" stroke="${ICON_INK}" stroke-width="1" />` +
    `<path d="M14.5 4.8L18.5 3.6M14.5 4.8L17.6 7.8" stroke="#e5e7eb" stroke-width="1.8" stroke-linecap="round" />`
  );
}

export type ChestIconVariant =
  | 'wooden'
  | 'iron'
  | 'steel'
  | 'passive_provider'
  | 'active_provider'
  | 'storage'
  | 'buffer'
  | 'requester';

export function svgChest(color: string, variant: ChestIconVariant): string {
  if (variant === 'wooden') {
    return (
      `<rect x="4" y="5" width="16" height="14.5" rx="1.6" fill="${color}" stroke="${ICON_INK}" stroke-width="1.4" />` +
      `<path d="M4 9.5H20M4 14.5H20M9 9.5V19.5M15 9.5V19.5" stroke="#5c2d0c" stroke-width="1.15" />` +
      `<rect x="10" y="8" width="4" height="3.2" rx="0.6" fill="#f4b054" stroke="${ICON_INK}" stroke-width="1" />`
    );
  }
  if (variant === 'iron') {
    return (
      `<rect x="4" y="5" width="16" height="14.5" rx="1.6" fill="${color}" stroke="${ICON_INK}" stroke-width="1.4" />` +
      `<rect x="4" y="5" width="16" height="4.3" fill="#475569" opacity="0.65" />` +
      `<path d="M4 9.5H20M6.8 11.5V17.5M17.2 11.5V17.5" stroke="${ICON_INK}" stroke-width="1.35" />` +
      `<rect x="10" y="8" width="4" height="3.4" rx="0.6" fill="#e2e8f0" stroke="${ICON_INK}" stroke-width="1" />`
    );
  }
  if (variant === 'steel') {
    return (
      `<rect x="3.8" y="4.8" width="16.4" height="14.8" rx="1.6" fill="${color}" stroke="${ICON_INK}" stroke-width="1.4" />` +
      `<path d="M4 9.6H20M6.5 11.5L17.5 17.5M17.5 11.5L6.5 17.5" stroke="#1e293b" stroke-width="1.3" />` +
      `<rect x="9.8" y="7.8" width="4.4" height="3.6" rx="0.7" fill="#facc15" stroke="${ICON_INK}" stroke-width="1" />`
    );
  }
  const emblem =
    variant === 'passive_provider'
      ? `<path d="M12 16.5V11.2M9.6 13.4L12 11L14.4 13.4" stroke="#fee2e2" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />`
      : variant === 'active_provider'
        ? `<path d="M9.6 16.2L12 13.6L14.4 16.2M9.6 13L12 10.4L14.4 13" stroke="#f3e8ff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />`
        : variant === 'storage'
          ? `<rect x="8.8" y="11.4" width="6.4" height="5.2" rx="0.9" fill="#fef08a" stroke="${ICON_INK}" stroke-width="0.9" />`
          : variant === 'buffer'
            ? `<path d="M8.5 12.6H15.5M13.5 10.8L15.5 12.6L13.5 14.4M15.5 15.6H8.5M10.5 13.8L8.5 15.6L10.5 17.4" stroke="#dcfce7" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />`
            : `<path d="M12 11V16.4M9.6 14.2L12 16.6L14.4 14.2" stroke="#dbeafe" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />`;
  return (
    `<rect x="4" y="7.2" width="16" height="12.2" rx="1.6" fill="#2c323d" stroke="${ICON_INK}" stroke-width="1.4" />` +
    `<rect x="3.5" y="5" width="17" height="4.2" rx="1" fill="${color}" stroke="${ICON_INK}" stroke-width="1.2" />` +
    `<circle cx="16.8" cy="4.2" r="1.45" fill="#38bdf8" stroke="${ICON_INK}" stroke-width="0.9" />` +
    emblem
  );
}

export function svgModule(
  color: string,
  kind: 'speed' | 'efficiency' | 'productivity' | 'quality',
  tier: 1 | 2 | 3
): string {
  const emblem =
    kind === 'speed'
      ? `<path d="M8.2 9L11.2 11.4L8.2 13.8M12.4 9L15.4 11.4L12.4 13.8" stroke="#ffffff" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" />`
      : kind === 'efficiency'
        ? `<path d="M9.2 13.6C9.2 9.8 12.2 8.4 15.2 8.8C15 11.8 13.2 14 9.2 13.6Z" fill="#dcfce7" stroke="${ICON_INK}" stroke-width="0.8" />`
        : kind === 'productivity'
          ? `<rect x="8.4" y="12.2" width="2" height="2.4" fill="#fff7ed" /><rect x="11" y="10.4" width="2" height="4.2" fill="#fff7ed" /><rect x="13.6" y="8.8" width="2" height="5.8" fill="#fef08a" />`
          : `<path d="M12 8.2L13.3 10.6L15.8 11.4L13.3 12.4L12 14.8L10.7 12.4L8.2 11.4L10.7 10.6Z" fill="#fef9c3" stroke="${ICON_INK}" stroke-width="0.7" />`;
  return (
    `<rect x="4.6" y="3.8" width="14.8" height="16.4" rx="1.8" fill="#232730" stroke="${ICON_INK}" stroke-width="1.4" />` +
    `<rect x="6.6" y="6.2" width="10.8" height="9.4" rx="1.2" fill="${color}" stroke="${ICON_INK}" stroke-width="1.1" />` +
    emblem +
    svgTierPips(tier, '#facc15', 17.8)
  );
}

export function svgSciencePack(color: string, emblemSvg = ''): string {
  return (
    `<path d="M9.4 4H14.6V8.4L18.9 17.6C19.4 18.6 18.6 19.8 17.4 19.8H6.6C5.4 19.8 4.6 18.6 5.1 17.6L9.4 8.4V4Z" fill="#202632" stroke="${ICON_INK}" stroke-width="1.4" stroke-linejoin="round" />` +
    `<path d="M7.6 13H16.4L18.1 17.8C18.3 18.4 17.9 19 17.3 19H6.7C6.1 19 5.7 18.4 5.9 17.8L7.6 13Z" fill="${color}" />` +
    `<rect x="8.3" y="2.8" width="7.4" height="2.2" rx="0.6" fill="#d4d7de" stroke="${ICON_INK}" stroke-width="1" />` +
    `<circle cx="9.8" cy="15.8" r="0.95" fill="#ffffff" opacity="0.6" />` +
    emblemSvg
  );
}

export function svgFluidBarrel(
  bandColor: string,
  badgeKind: 'empty' | 'droplet' | 'gas' | 'cold' | 'hot' | 'acid'
): string {
  const badge =
    badgeKind === 'empty'
      ? `<circle cx="12" cy="12" r="2.2" stroke="#1e293b" stroke-width="1.3" />`
      : badgeKind === 'gas'
        ? `<circle cx="10.6" cy="12.6" r="1.4" fill="#ffffff" opacity="0.88" /><circle cx="13.4" cy="12.6" r="1.3" fill="#ffffff" opacity="0.88" /><circle cx="12" cy="11.1" r="1.5" fill="#ffffff" opacity="0.95" />`
        : badgeKind === 'cold'
          ? `<path d="M12 9.8V14.2M9.8 12H14.2M10.5 10.5L13.5 13.5M13.5 10.5L10.5 13.5" stroke="#ffffff" stroke-width="1.1" stroke-linecap="round" />`
          : badgeKind === 'hot'
            ? `<path d="M12 9.6C13.4 10.9 13.7 12.2 13.3 13.3C12.9 14.1 11.1 14.1 10.7 13.3C10.3 12.2 10.6 10.9 12 9.6Z" fill="#fef08a" />`
            : badgeKind === 'acid'
              ? `<polygon points="12,9.7 14.4,13.9 9.6,13.9" fill="#18181b" />`
              : `<path d="M12 9.6C13.4 11.2 13.6 12.5 13.2 13.4C12.8 14.1 11.2 14.1 10.8 13.4C10.4 12.5 10.6 11.2 12 9.6Z" fill="#ffffff" opacity="0.88" />`;
  return (
    `<rect x="5.6" y="4.2" width="12.8" height="15.6" rx="2.1" fill="#94a3b8" stroke="${ICON_INK}" stroke-width="1.4" />` +
    `<rect x="5.6" y="8.8" width="12.8" height="6.4" fill="${bandColor}" stroke="${ICON_INK}" stroke-width="1" />` +
    `<path d="M5.2 8.8H18.8M5.2 15.2H18.8" stroke="#1e293b" stroke-width="1.75" />` +
    `<path d="M7.2 6.4H16.8" stroke="#ffffff" stroke-width="1" opacity="0.45" />` +
    badge
  );
}

export function svgArmor(color: string, tier: 1 | 2 | 3 | 4 | 5 | 6): string {
  const chestCore =
    tier >= 4
      ? `<circle cx="12" cy="11.8" r="2.2" fill="${tier === 6 ? '#f472b6' : tier === 5 ? '#c084fc' : '#38bdf8'}" stroke="${ICON_INK}" stroke-width="0.9" />`
      : tier === 3
        ? `<rect x="9.6" y="9.4" width="4.8" height="4.8" rx="0.8" fill="#1e293b" stroke="#60a5fa" stroke-width="1" />`
        : `<path d="M9.6 8.8H14.4V13.4L12 15.2L9.6 13.4V8.8Z" fill="#1e293b" stroke="#cbd5e1" stroke-width="0.9" />`;
  const shoulders =
    tier >= 5
      ? `<path d="M4.2 6.5L8 4.4M19.8 6.5L16 4.4" stroke="${tier === 6 ? '#facc15' : '#e879f9'}" stroke-width="2" stroke-linecap="round" />`
      : '';
  const jetpack =
    tier === 6
      ? `<rect x="2.8" y="8" width="2.4" height="6" rx="0.8" fill="#38bdf8" stroke="${ICON_INK}" stroke-width="0.9" /><rect x="18.8" y="8" width="2.4" height="6" rx="0.8" fill="#38bdf8" stroke="${ICON_INK}" stroke-width="0.9" />`
      : '';
  return (
    jetpack +
    shoulders +
    `<path d="M6.4 6.4L9.4 4.6H14.6L17.6 6.4L19.6 10L16.8 11.8L16 19.2H8L7.2 11.8L4.4 10L6.4 6.4Z" fill="${color}" stroke="${ICON_INK}" stroke-width="1.4" stroke-linejoin="round" />` +
    chestCore
  );
}
