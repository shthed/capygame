import { CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE } from './CapytorioData';
import type { CapytorioTileInspection } from '../sim/CapytorioFactoryEngine';

export function resolvePediaIdFromTileInspection(info: CapytorioTileInspection): string {
  if (info.machine) {
    return (
      info.machine.variantItemId ??
      CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[info.machine.type]
    );
  }
  if (info.spilledItems.length > 0) {
    return info.spilledItems[0].item;
  }
  if (info.tree) {
    return 'world:tree';
  }
  if (info.resource) {
    return info.resource.id;
  }
  if (info.isBeacon) {
    return 'world:beacon';
  }
  if (info.liquidKind === 'lava') return 'lava';
  if (info.liquidKind === 'heavy_oil') return 'heavy_oil';
  if (info.liquidKind === 'ammonia') return 'ammoniacal_solution';
  if (info.liquidKind === 'water' || info.liquidKind === 'marsh') return 'water';
  return 'world:terrain';
}
