import fs from 'node:fs';
import path from 'node:path';
import { parseCapytorioLuaPackBundle } from '../src/capygame/capytorio/core/CapytorioLuaParser.ts';

const DATA_DIR = path.resolve(process.cwd(), 'public/data/capytorio');
const OUT_PATH = path.join(DATA_DIR, 'catalog-manifest.json');

const readPack = (fileName) => fs.readFileSync(path.join(DATA_DIR, fileName), 'utf8');

const packs = {
  itemsLua: readPack('items.lua'),
  fluidsLua: readPack('fluids.lua'),
  entitiesLua: readPack('entities.lua'),
  recipesBaseLua: readPack('recipes-base.lua'),
  recipesSpaceAgeLua: readPack('recipes-space-age.lua'),
  technologiesBaseLua: readPack('technologies-base.lua'),
  technologiesSpaceAgeLua: readPack('technologies-space-age.lua'),
  planetsLua: readPack('planets.lua'),
  qualityLua: readPack('quality.lua'),
  sausageDogsLua: readPack('sausage-dogs.lua'),
};

const catalog = parseCapytorioLuaPackBundle(packs, {
  isCustomOverride: false,
  synthesizeExtras: true,
});

const payload = JSON.stringify({
  schemaVersion: 2,
  catalog,
});

const prev = fs.existsSync(OUT_PATH) ? fs.readFileSync(OUT_PATH, 'utf8') : '';
if (prev !== payload) {
  const tmpPath = `${OUT_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, payload, 'utf8');
  fs.renameSync(tmpPath, OUT_PATH);
}
console.log(
  `[catalog-manifest] Built ${path.relative(process.cwd(), OUT_PATH)} (${(payload.length / 1024).toFixed(1)} KB, ${catalog.recipes.length} recipes, ${catalog.techs.length} techs)`
);
