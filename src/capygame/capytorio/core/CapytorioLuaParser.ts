import type {
  CapytorioCatalogStatus,
  CapytorioEntityCatalogEntry,
  CapytorioFluidId,
  CapytorioFluidIngredient,
  CapytorioFluidResult,
  CapytorioFluidSpec,
  CapytorioItemId,
  CapytorioItemMeta,
  CapytorioPlanetSpec,
  CapytorioQualitySpec,
  CapytorioRecipeId,
  CapytorioRecipeSpec,
  CapytorioResearchTrigger,
  CapytorioSausageDogSpec,
  CapytorioSolidResult,
  CapytorioTechId,
  CapytorioTechModifier,
  CapytorioTechSpec,
} from './CapytorioData';
import { toNativeCapyId, toNativeCapyPlanetId } from './CapytorioExternalIdCodec';

type LuaTokenType = 'string' | 'number' | 'ident' | 'punct' | 'eof';

interface LuaToken {
  type: LuaTokenType;
  value: string;
}

interface LuaTableValue {
  kind: 'table';
  array: LuaVal[];
  map: Record<string, LuaVal>;
}

type LuaVal = string | number | boolean | null | LuaTableValue;

function isTable(v: LuaVal | undefined): v is LuaTableValue {
  return typeof v === 'object' && v !== null && v.kind === 'table';
}

export function normalizeCapytorioId(rawName: string): string {
  return toNativeCapyId(rawName);
}

export function normalizeCapytorioEntityId(rawName: string): string {
  return toNativeCapyId(rawName);
}

function readLongBracket(src: string, startPos: number): { text: string; nextPos: number } | null {
  if (src[startPos] !== '[') return null;
  let eqCount = 0;
  let p = startPos + 1;
  while (src[p] === '=') {
    eqCount++;
    p++;
  }
  if (src[p] !== '[') return null;
  p++;
  if (src[p] === '\r' && src[p + 1] === '\n') p += 2;
  else if (src[p] === '\n') p += 1;

  const closing = ']' + '='.repeat(eqCount) + ']';
  const closeIdx = src.indexOf(closing, p);
  if (closeIdx === -1) {
    return { text: src.slice(p), nextPos: src.length };
  }
  return { text: src.slice(p, closeIdx), nextPos: closeIdx + closing.length };
}

function tokenizeLua(src: string): LuaToken[] {
  const tokens: LuaToken[] = [];
  const len = src.length;
  let i = 0;

  while (i < len) {
    const ch = src[i];

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      i++;
      continue;
    }

    // Comments: --[[ ... ]] or -- ...
    if (ch === '-' && src[i + 1] === '-') {
      if (src[i + 2] === '[') {
        const block = readLongBracket(src, i + 2);
        if (block) {
          i = block.nextPos;
          continue;
        }
      }
      while (i < len && src[i] !== '\n') {
        i++;
      }
      continue;
    }

    // Long literal bracket strings [[ ... ]]
    if (ch === '[' && (src[i + 1] === '[' || src[i + 1] === '=')) {
      const longStr = readLongBracket(src, i);
      if (longStr) {
        tokens.push({ type: 'string', value: longStr.text });
        i = longStr.nextPos;
        continue;
      }
    }

    // Quoted strings "..." or '...'
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      let out = '';
      while (i < len && src[i] !== quote) {
        if (src[i] === '\\') {
          if (i + 1 < len) {
            const esc = src[i + 1];
            if (esc === 'n') out += '\n';
            else if (esc === 't') out += '\t';
            else if (esc === 'r') out += '\r';
            else out += esc;
            i += 2;
          } else {
            out += '\\';
            i++;
          }
        } else {
          out += src[i];
          i++;
        }
      }
      if (i < len && src[i] === quote) i++;
      tokens.push({ type: 'string', value: out });
      continue;
    }

    // Lua string concatenation operator `..` (must precede `.5` leading-dot number check so `1..2` tokenizes as `1`, `.`, `.`, `2`)
    if (ch === '.' && src[i + 1] === '.') {
      tokens.push({ type: 'punct', value: '.' });
      tokens.push({ type: 'punct', value: '.' });
      i += 2;
      continue;
    }

    // Signed or unsigned numeric literal
    const isNegNum =
      ch === '-' &&
      ((src[i + 1] >= '0' && src[i + 1] <= '9') ||
        (src[i + 1] === '.' && src[i + 2] >= '0' && src[i + 2] <= '9')) &&
      (tokens.length === 0 ||
        (tokens[tokens.length - 1].type === 'punct' &&
          ['=', ',', ';', '{', '(', '['].includes(tokens[tokens.length - 1].value)));
    if (
      isNegNum ||
      (ch >= '0' && ch <= '9') ||
      (ch === '.' && src[i + 1] >= '0' && src[i + 1] <= '9')
    ) {
      const start = i;
      if (ch === '-') i++;
      if (src[i] === '0' && (src[i + 1] === 'x' || src[i + 1] === 'X')) {
        i += 2;
        while (i < len && /[0-9a-fA-F]/.test(src[i])) i++;
      } else {
        let seenDot = false;
        while (i < len) {
          const c = src[i];
          if (c >= '0' && c <= '9') {
            i++;
          } else if (c === '.' && !seenDot && src[i + 1] !== '.') {
            seenDot = true;
            i++;
          } else {
            break;
          }
        }
        if ((src[i] === 'e' || src[i] === 'E') && i + 1 < len) {
          const expSign = src[i + 1] === '+' || src[i + 1] === '-' ? 1 : 0;
          const firstDigitIdx = i + 1 + expSign;
          if (firstDigitIdx < len && src[firstDigitIdx] >= '0' && src[firstDigitIdx] <= '9') {
            i = firstDigitIdx;
            while (i < len && src[i] >= '0' && src[i] <= '9') i++;
          }
        }
      }
      tokens.push({ type: 'number', value: src.slice(start, i) });
      continue;
    }

    // Identifiers
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_') {
      const start = i;
      i++;
      while (
        i < len &&
        ((src[i] >= 'a' && src[i] <= 'z') ||
          (src[i] >= 'A' && src[i] <= 'Z') ||
          (src[i] >= '0' && src[i] <= '9') ||
          src[i] === '_')
      ) {
        i++;
      }
      tokens.push({ type: 'ident', value: src.slice(start, i) });
      continue;
    }

    // Single-char punctuation
    tokens.push({ type: 'punct', value: ch });
    i++;
  }

  tokens.push({ type: 'eof', value: '' });
  return tokens;
}

class LuaDataExtendParser {
  private pos = 0;
  private readonly env = new Map<string, LuaVal>();

  constructor(private readonly tokens: LuaToken[]) {}

  private peek(offset = 0): LuaToken {
    return this.tokens[Math.min(this.tokens.length - 1, this.pos + offset)];
  }

  private consume(): LuaToken {
    const t = this.peek();
    if (t.type !== 'eof') this.pos++;
    return t;
  }

  public extractExtendTables(): LuaTableValue[] {
    const tables: LuaTableValue[] = [];

    while (this.peek().type !== 'eof') {
      const t = this.peek();

      // Match `local name = expr`
      if (t.type === 'ident' && t.value === 'local') {
        this.consume();
        if (this.peek().type === 'ident' && this.peek(1).value === '=') {
          const name = this.consume().value;
          this.consume(); // '='
          const val = this.parseExpression();
          this.env.set(name, val);
          continue;
        }
      }

      // Match `data:extend({ ... })` or `data.extend({ ... })` or `data:extend { ... }`
      if (
        t.type === 'ident' &&
        t.value === 'data' &&
        (this.peek(1).value === ':' || this.peek(1).value === '.') &&
        this.peek(2).type === 'ident' &&
        this.peek(2).value === 'extend'
      ) {
        this.pos += 3;
        const hasParen = this.peek().value === '(';
        if (hasParen) this.consume();
        if (this.peek().value === '{') {
          tables.push(this.parseTable());
        }
        if (hasParen && this.peek().value === ')') {
          this.consume();
        }
        continue;
      }

      // Match bare top-level return { ... } or { ... } list of prototypes
      if (t.type === 'ident' && t.value === 'return' && this.peek(1).value === '{') {
        this.consume();
        tables.push(this.parseTable());
        continue;
      }

      // Match simple global assignment `ident = expr`
      if (t.type === 'ident' && this.peek(1).value === '=') {
        const name = this.consume().value;
        this.consume();
        this.env.set(name, this.parseExpression());
        continue;
      }

      this.consume();
    }

    return tables;
  }

  private parseExpression(): LuaVal {
    let val = this.parsePrimaryExpression();
    // Binary Lua string concatenation `..` works on strings, numbers, identifiers, and member accesses
    while (this.peek().value === '.' && this.peek(1).value === '.') {
      this.pos += 2;
      const rhs = this.parsePrimaryExpression();
      val = `${val ?? ''}${rhs ?? ''}`;
    }
    return val;
  }

  private parsePrimaryExpression(): LuaVal {
    const t = this.peek();
    if (t.type === 'string') {
      this.consume();
      return t.value;
    }
    if (t.type === 'number') {
      this.consume();
      const num = Number(t.value);
      return Number.isFinite(num) ? num : 0;
    }
    if (t.type === 'ident') {
      this.consume();
      if (t.value === 'true') return true;
      if (t.value === 'false') return false;
      if (t.value === 'nil') return null;
      if (t.value === 'not') {
        const inner = this.parsePrimaryExpression();
        return inner === false || inner === null;
      }
      let curVal: LuaVal | undefined = this.env.has(t.value) ? this.env.get(t.value) : undefined;
      let hadPostfix = false;
      while (true) {
        const next = this.peek();
        if (next.value === '.' && this.peek(1).value !== '.') {
          hadPostfix = true;
          this.consume();
          const prop = this.peek().type === 'ident' ? this.consume().value : '';
          curVal = isTable(curVal) && prop ? curVal.map[prop] : undefined;
        } else if (next.value === ':') {
          hadPostfix = true;
          this.consume();
          if (this.peek().type === 'ident') this.consume();
          if (this.peek().value === '(') {
            this.consumeBalanced('(', ')');
          }
          curVal = undefined;
        } else if (next.value === '[') {
          hadPostfix = true;
          this.consume();
          const keyExpr = this.parseExpression();
          if (this.peek().value === ']') this.consume();
          if (isTable(curVal)) {
            if (typeof keyExpr === 'number' && Number.isInteger(keyExpr) && keyExpr >= 1) {
              curVal = curVal.array[keyExpr - 1] ?? curVal.map[String(keyExpr)];
            } else if (keyExpr !== null && typeof keyExpr !== 'object') {
              curVal = curVal.map[String(keyExpr)];
            } else {
              curVal = undefined;
            }
          } else {
            curVal = undefined;
          }
        } else if (next.value === '(') {
          hadPostfix = true;
          this.consumeBalanced('(', ')');
          curVal = undefined;
        } else {
          break;
        }
      }
      if (curVal !== undefined) return curVal;
      return hadPostfix ? null : t.value;
    }
    if (t.value === '{') {
      return this.parseTable();
    }
    if (t.value === '(') {
      this.consume();
      const inner = this.parseExpression();
      if (this.peek().value === ')') this.consume();
      return inner;
    }
    if (t.value === '-') {
      this.consume();
      const inner = this.parsePrimaryExpression();
      return typeof inner === 'number' ? -inner : 0;
    }
    this.consume();
    return null;
  }

  private consumeBalanced(openCh: string, closeCh: string): void {
    if (this.peek().value !== openCh) return;
    let depth = 0;
    while (this.peek().type !== 'eof') {
      const ch = this.consume().value;
      if (ch === openCh) depth++;
      else if (ch === closeCh) {
        depth--;
        if (depth <= 0) break;
      }
    }
  }

  private parseTable(): LuaTableValue {
    const out: LuaTableValue = { kind: 'table', array: [], map: {} };
    if (this.peek().value !== '{') return out;
    this.consume(); // '{'

    while (this.peek().type !== 'eof' && this.peek().value !== '}') {
      const t = this.peek();

      // `[keyExpr] = valueExpr`
      if (t.value === '[') {
        this.consume();
        const keyVal = this.parseExpression();
        if (this.peek().value === ']') this.consume();
        if (this.peek().value === '=') this.consume();
        const val = this.parseExpression();
        if (keyVal !== null && typeof keyVal !== 'object') {
          out.map[String(keyVal)] = val;
        }
      } else if (t.type === 'ident' && this.peek(1).value === '=') {
        // `ident = valueExpr`
        const key = this.consume().value;
        this.consume(); // '='
        out.map[key] = this.parseExpression();
      } else {
        // Positional array entry
        out.array.push(this.parseExpression());
      }

      if (this.peek().value === ',' || this.peek().value === ';') {
        this.consume();
      }
    }

    if (this.peek().value === '}') {
      this.consume();
    }
    return out;
  }
}

function getString(tbl: LuaTableValue, key: string): string | undefined {
  const v = tbl.map[key];
  return typeof v === 'string' ? v : undefined;
}

function getNumber(tbl: LuaTableValue, key: string): number | undefined {
  const v = tbl.map[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

function getBoolean(tbl: LuaTableValue, key: string): boolean | undefined {
  const v = tbl.map[key];
  return typeof v === 'boolean' ? v : undefined;
}

function getTable(tbl: LuaTableValue, key: string): LuaTableValue | undefined {
  const v = tbl.map[key];
  return isTable(v) ? v : undefined;
}

function parseItemAmountEntry(
  entry: LuaVal
): {
  item: CapytorioItemId;
  count: number;
  entryType: 'item' | 'fluid';
  temperature?: number;
  probability?: number;
  sharedProbabilityMin?: number;
  sharedProbabilityMax?: number;
} | null {
  if (!isTable(entry)) return null;
  const rawName = getString(entry, 'name') ?? (typeof entry.array[0] === 'string' ? entry.array[0] : undefined);
  if (!rawName) return null;
  const item = normalizeCapytorioId(rawName);
  if (!item) return null;
  const rawType = getString(entry, 'type')?.trim().toLowerCase();
  const entryType: 'item' | 'fluid' = rawType === 'fluid' ? 'fluid' : 'item';
  const temperature = getNumber(entry, 'temperature');
  const sharedProbTbl = getTable(entry, 'shared_probability');
  const sharedMin = sharedProbTbl ? getNumber(sharedProbTbl, 'min') : undefined;
  const sharedMax = sharedProbTbl ? getNumber(sharedProbTbl, 'max') : undefined;
  const explicitProb =
    getNumber(entry, 'probability') ?? getNumber(entry, 'independent_probability');
  const probability =
    explicitProb !== undefined
      ? explicitProb
      : sharedMin !== undefined && sharedMax !== undefined
        ? Math.max(0, +(sharedMax - sharedMin).toFixed(4))
        : undefined;
  let amt = getNumber(entry, 'amount') ?? (typeof entry.array[1] === 'number' ? entry.array[1] : undefined);
  if (amt === undefined) {
    const minAmt = getNumber(entry, 'amount_min');
    const maxAmt = getNumber(entry, 'amount_max');
    if (minAmt !== undefined && maxAmt !== undefined) {
      amt = Math.max(1, Math.round((minAmt + maxAmt) * 0.5));
    }
  }
  const count = Math.max(1, Math.round(amt ?? 1));
  return {
    item,
    count,
    entryType,
    ...(temperature !== undefined ? { temperature } : {}),
    ...(probability !== undefined ? { probability } : {}),
    ...(sharedMin !== undefined ? { sharedProbabilityMin: sharedMin } : {}),
    ...(sharedMax !== undefined ? { sharedProbabilityMax: sharedMax } : {}),
  };
}

function formatProceduralTitle(id: string): string {
  return id
    .split(/[_-]+/)
    .filter(Boolean)
    .map((part, idx) => (idx === 0 ? part.charAt(0).toUpperCase() + part.slice(1) : part))
    .join(' ');
}

function formatProceduralShortName(id: string): string {
  const cleaned = id
    .replace(/_science_pack$/, ' Sci')
    .replace(/_science$/, ' Sci')
    .replace(/_plate$/, ' Plate')
    .replace(/_ore$/, ' Ore');
  const titled = formatProceduralTitle(cleaned);
  return titled.length <= 12 ? titled : titled.slice(0, 12);
}

function inferProceduralCategory(id: string): CapytorioItemMeta['category'] {
  if (id.includes('science')) return 'science';
  if (id.includes('rocket_part') || id === 'rocket_silo') return 'rocket';
  if (
    id.endsWith('_ore') ||
    id === 'coal' ||
    id === 'stone' ||
    id === 'wood' ||
    id === 'crude_oil' ||
    id === 'yuzu_sap' ||
    id === 'orange'
  ) return 'ore';
  if (id.endsWith('_plate') || id.endsWith('_brick') || id.includes('concrete')) return 'plate';
  if (
    id.includes('belt') ||
    id.includes('splitter') ||
    id.includes('inserter') ||
    id.includes('chest') ||
    id.includes('pole') ||
    id === 'substation' ||
    id === 'rail' ||
    id === 'locomotive' ||
    id === 'cargo_wagon' ||
    id === 'train_stop' ||
    id.includes('robot') ||
    id === 'beeport' ||
    id === 'worker_bee' ||
    id === 'forager_bee' ||
    id === 'pipe' ||
    id === 'pipe_to_ground' ||
    id === 'pump'
  ) {
    return 'logistics';
  }
  if (
    id.includes('drill') ||
    id.includes('furnace') ||
    id.includes('assembling') ||
    id.includes('boiler') ||
    id.includes('steam') ||
    id.includes('solar') ||
    id === 'accumulator' ||
    id === 'nuclear_reactor' ||
    id === 'heat_exchanger' ||
    id === 'heat_pipe' ||
    id === 'lab' ||
    id === 'beacon' ||
    id === 'oil_refinery' ||
    id === 'chemical_plant' ||
    id === 'centrifuge' ||
    id === 'offshore_pump' ||
    id === 'repair_pack' ||
    id.includes('module')
  ) {
    return 'production';
  }
  if (
    id.includes('magazine') ||
    id === 'grenade' ||
    id.includes('turret') ||
    id === 'stone_wall' ||
    id === 'gate' ||
    id === 'radar' ||
    id.includes('armor')
  ) {
    return 'combat';
  }
  return 'intermediate';
}

function hslToRgbHex(hDeg: number, sPct: number, lPct: number): number {
  const h = ((hDeg % 360) + 360) % 360;
  const s = sPct / 100;
  const l = lPct / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const ri = Math.round((r + m) * 255);
  const gi = Math.round((g + m) * 255);
  const bi = Math.round((b + m) * 255);
  return (ri << 16) | (gi << 8) | bi;
}

export type CapytorioItemShape =
  | 'ore'
  | 'plate'
  | 'gear'
  | 'circuit'
  | 'science'
  | 'coil'
  | 'fruit'
  | 'crate'
  | 'battery'
  | 'ammo'
  | 'grenade'
  | 'armor'
  | 'engine'
  | 'barrel'
  | 'brick'
  | 'module';

export const CAPYTORIO_ITEM_SHAPES: readonly CapytorioItemShape[] = [
  'ore',
  'plate',
  'gear',
  'circuit',
  'science',
  'coil',
  'fruit',
  'crate',
  'battery',
  'ammo',
  'grenade',
  'armor',
  'engine',
  'barrel',
  'brick',
  'module',
];

export function resolveCapytorioItemShape(
  id: CapytorioItemId,
  category?: CapytorioItemMeta['category']
): CapytorioItemShape {
  if (id === 'orange' || id === 'yuzu_sap') return 'fruit';
  if (category === 'science' || id.includes('science')) return 'science';
  if (id === 'grenade' || id.includes('grenade')) return 'grenade';
  if (id === 'battery' || id.includes('battery')) return 'battery';
  if (id.includes('magazine') || id.includes('ammo') || id.includes('rounds')) return 'ammo';
  if (id.includes('armor')) return 'armor';
  if (
    id === 'engine_unit' ||
    id === 'electric_engine_unit' ||
    id === 'bee_frame' ||
    id === 'forager_bee' ||
    id === 'worker_bee'
  ) {
    return 'engine';
  }
  if (
    id === 'rocket_fuel' ||
    id === 'solid_fuel' ||
    id === 'explosives' ||
    id.includes('barrel') ||
    id.includes('fuel')
  ) {
    return 'barrel';
  }
  if (
    id === 'stone_brick' ||
    id === 'concrete' ||
    id === 'hazard_concrete' ||
    id === 'stone_wall' ||
    id === 'plastic_bar' ||
    id === 'wood' ||
    id.includes('brick') ||
    id.includes('concrete')
  ) {
    return 'brick';
  }
  if (
    id.includes('module') ||
    id === 'rocket_part' ||
    id === 'repair_pack' ||
    id.includes('equipment') ||
    id.includes('armor')
  ) {
    return 'module';
  }
  if (id === 'iron_gear_wheel' || id.includes('gear')) {
    return 'gear';
  }
  if (
    id === 'electronic_circuit' ||
    id === 'advanced_circuit' ||
    id === 'processing_unit' ||
    id.includes('circuit')
  ) {
    return 'circuit';
  }
  if (id === 'copper_cable' || id === 'iron_stick' || id.includes('cable') || id.includes('wire')) {
    return 'coil';
  }
  if (
    category === 'ore' ||
    id === 'coal' ||
    id === 'stone' ||
    id === 'crude_oil' ||
    id === 'uranium_ore' ||
    id === 'sulfur' ||
    id.endsWith('_ore')
  ) {
    return 'ore';
  }
  if (
    category === 'plate' ||
    id === 'low_density_structure' ||
    id.endsWith('_plate')
  ) {
    return 'plate';
  }
  return 'crate';
}

export function createProceduralItemMeta(id: CapytorioItemId): CapytorioItemMeta {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hue = (hash >>> 0) % 360;
  const colorHex = hslToRgbHex(hue, 72, 58);
  const cssColor = '#' + colorHex.toString(16).padStart(6, '0');
  const category = inferProceduralCategory(id);
  return {
    id,
    name: formatProceduralTitle(id),
    shortName: formatProceduralShortName(id),
    category,
    shape: resolveCapytorioItemShape(id, category),
    colorHex,
    cssColor,
  };
}

export const CURATED_CAPYTORIO_ITEMS: Record<string, CapytorioItemMeta> = {
  // Raw Factorio Resources & Grove Harvest
  iron_ore: { id: 'iron_ore', name: 'Iron ore', shortName: 'Fe Ore', category: 'ore', shape: 'ore', colorHex: 0x60a5fa, cssColor: '#60a5fa' },
  copper_ore: { id: 'copper_ore', name: 'Copper ore', shortName: 'Cu Ore', category: 'ore', shape: 'ore', colorHex: 0xc2410c, cssColor: '#c2410c' },
  coal: { id: 'coal', name: 'Coal', shortName: 'Coal', category: 'ore', shape: 'ore', colorHex: 0x18181b, cssColor: '#3f3f46' },
  stone: { id: 'stone', name: 'Stone', shortName: 'Stone', category: 'ore', shape: 'ore', colorHex: 0xd6d3d1, cssColor: '#d6d3d1' },
  wood: { id: 'wood', name: 'Wood', shortName: 'Wood', category: 'ore', shape: 'brick', colorHex: 0x92400e, cssColor: '#a16207' },
  // 8 Base Factorio 2.1.26 Fluids
  water: { id: 'water', name: 'Water', shortName: 'Water', category: 'ore', shape: 'barrel', isFluid: true, colorHex: 0x0088cc, cssColor: '#0088cc' },
  steam: { id: 'steam', name: 'Steam', shortName: 'Steam', category: 'intermediate', shape: 'barrel', isFluid: true, colorHex: 0xe2e8f0, cssColor: '#e2e8f0' },
  crude_oil: { id: 'crude_oil', name: 'Crude oil', shortName: 'Crude oil', category: 'ore', shape: 'barrel', isFluid: true, colorHex: 0x1e1b24, cssColor: '#4c1d95' },
  heavy_oil: { id: 'heavy_oil', name: 'Heavy oil', shortName: 'Heavy oil', category: 'intermediate', shape: 'barrel', isFluid: true, colorHex: 0xb45309, cssColor: '#b45309' },
  light_oil: { id: 'light_oil', name: 'Light oil', shortName: 'Light oil', category: 'intermediate', shape: 'barrel', isFluid: true, colorHex: 0xd97706, cssColor: '#d97706' },
  petroleum_gas: { id: 'petroleum_gas', name: 'Petroleum gas', shortName: 'Petrol gas', category: 'intermediate', shape: 'barrel', isFluid: true, colorHex: 0x9333ea, cssColor: '#9333ea' },
  lubricant: { id: 'lubricant', name: 'Lubricant', shortName: 'Lubricant', category: 'intermediate', shape: 'barrel', isFluid: true, colorHex: 0x16a34a, cssColor: '#16a34a' },
  sulfuric_acid: { id: 'sulfuric_acid', name: 'Sulfuric acid', shortName: 'Sulf acid', category: 'intermediate', shape: 'barrel', isFluid: true, colorHex: 0xeab308, cssColor: '#eab308' },
  uranium_ore: { id: 'uranium_ore', name: 'Uranium ore', shortName: 'U-Ore', category: 'ore', shape: 'ore', colorHex: 0x4ade80, cssColor: '#4ade80' },
  uranium_235: { id: 'uranium_235', name: 'Uranium-235', shortName: 'U-235', category: 'intermediate', shape: 'ore', colorHex: 0x22c55e, cssColor: '#22c55e' },
  uranium_238: { id: 'uranium_238', name: 'Uranium-238', shortName: 'U-238', category: 'intermediate', shape: 'ore', colorHex: 0x15803d, cssColor: '#15803d' },
  uranium_fuel_cell: { id: 'uranium_fuel_cell', name: 'Uranium fuel cell', shortName: 'U-Cell', category: 'intermediate', shape: 'module', colorHex: 0x84cc16, cssColor: '#84cc16' },
  orange: { id: 'orange', name: 'Fresh orange', shortName: 'Orange', category: 'ore', shape: 'fruit', colorHex: 0xf97316, cssColor: '#fb923c' },
  yuzu_sap: { id: 'yuzu_sap', name: 'Bio-yuzu nutrient', shortName: 'Yuzu sap', category: 'ore', shape: 'fruit', colorHex: 0xfacc15, cssColor: '#facc15' },

  // Plates & Bricks
  iron_plate: { id: 'iron_plate', name: 'Iron plate', shortName: 'Fe Plate', category: 'plate', shape: 'plate', colorHex: 0xe2e8f0, cssColor: '#e2e8f0' },
  copper_plate: { id: 'copper_plate', name: 'Copper plate', shortName: 'Cu Plate', category: 'plate', shape: 'plate', colorHex: 0xfb923c, cssColor: '#fb923c' },
  steel_plate: { id: 'steel_plate', name: 'Steel plate', shortName: 'Steel', category: 'plate', shape: 'plate', colorHex: 0x64748b, cssColor: '#94a3b8' },
  stone_brick: { id: 'stone_brick', name: 'Stone brick', shortName: 'Brick', category: 'plate', shape: 'brick', colorHex: 0xd6d3d1, cssColor: '#d6d3d1' },
  concrete: { id: 'concrete', name: 'Concrete', shortName: 'Concrete', category: 'plate', shape: 'brick', colorHex: 0x9ca3af, cssColor: '#9ca3af' },
  hazard_concrete: { id: 'hazard_concrete', name: 'Hazard concrete', shortName: 'Haz-Conc', category: 'plate', shape: 'brick', colorHex: 0xeab308, cssColor: '#eab308' },

  // Logistics (packaged buildings use 'crate'; robots use 'engine')
  wooden_chest: { id: 'wooden_chest', name: 'Wooden chest', shortName: 'Wood chst', category: 'logistics', shape: 'crate', colorHex: 0xb45309, cssColor: '#b45309' },
  iron_chest: { id: 'iron_chest', name: 'Iron chest', shortName: 'Iron chst', category: 'logistics', shape: 'crate', colorHex: 0x94a3b8, cssColor: '#94a3b8' },
  steel_chest: { id: 'steel_chest', name: 'Steel chest', shortName: 'Steel chst', category: 'logistics', shape: 'crate', colorHex: 0x64748b, cssColor: '#64748b' },
  passive_provider_chest: { id: 'passive_provider_chest', name: 'Passive provider chest', shortName: 'Prov chst', category: 'logistics', shape: 'crate', colorHex: 0xdc2626, cssColor: '#dc2626' },
  requester_chest: { id: 'requester_chest', name: 'Requester chest', shortName: 'Req chst', category: 'logistics', shape: 'crate', colorHex: 0x2563eb, cssColor: '#2563eb' },
  transport_belt: { id: 'transport_belt', name: 'Transport belt', shortName: 'Belt T1', category: 'logistics', shape: 'crate', colorHex: 0xfacc15, cssColor: '#facc15' },
  fast_transport_belt: { id: 'fast_transport_belt', name: 'Fast transport belt', shortName: 'Fast belt', category: 'logistics', shape: 'crate', colorHex: 0xef4444, cssColor: '#ef4444' },
  express_transport_belt: { id: 'express_transport_belt', name: 'Express transport belt', shortName: 'Exp belt', category: 'logistics', shape: 'crate', colorHex: 0x06b6d4, cssColor: '#06b6d4' },
  underground_belt: { id: 'underground_belt', name: 'Underground belt', shortName: 'UG belt', category: 'logistics', shape: 'crate', colorHex: 0xeab308, cssColor: '#eab308' },
  fast_underground_belt: { id: 'fast_underground_belt', name: 'Fast underground belt', shortName: 'Fast UG', category: 'logistics', shape: 'crate', colorHex: 0xef4444, cssColor: '#ef4444' },
  express_underground_belt: { id: 'express_underground_belt', name: 'Express underground belt', shortName: 'Exp UG', category: 'logistics', shape: 'crate', colorHex: 0x06b6d4, cssColor: '#06b6d4' },
  splitter: { id: 'splitter', name: 'Splitter', shortName: 'Splitter', category: 'logistics', shape: 'crate', colorHex: 0xeab308, cssColor: '#eab308' },
  fast_splitter: { id: 'fast_splitter', name: 'Fast splitter', shortName: 'Fast spl', category: 'logistics', shape: 'crate', colorHex: 0xef4444, cssColor: '#ef4444' },
  express_splitter: { id: 'express_splitter', name: 'Express splitter', shortName: 'Exp spl', category: 'logistics', shape: 'crate', colorHex: 0x06b6d4, cssColor: '#06b6d4' },
  burner_inserter: { id: 'burner_inserter', name: 'Burner inserter', shortName: 'Brn ins', category: 'logistics', shape: 'crate', colorHex: 0x78716c, cssColor: '#78716c' },
  inserter: { id: 'inserter', name: 'Inserter', shortName: 'Inserter', category: 'logistics', shape: 'crate', colorHex: 0xf59e0b, cssColor: '#f59e0b' },
  long_handed_inserter: { id: 'long_handed_inserter', name: 'Long-handed inserter', shortName: 'Long ins', category: 'logistics', shape: 'crate', colorHex: 0xdc2626, cssColor: '#dc2626' },
  fast_inserter: { id: 'fast_inserter', name: 'Fast inserter', shortName: 'Fast ins', category: 'logistics', shape: 'crate', colorHex: 0x3b82f6, cssColor: '#3b82f6' },
  bulk_inserter: { id: 'bulk_inserter', name: 'Bulk inserter', shortName: 'Bulk ins', category: 'logistics', shape: 'crate', colorHex: 0x22c55e, cssColor: '#22c55e' },
  small_electric_pole: { id: 'small_electric_pole', name: 'Small electric pole', shortName: 'Sm pole', category: 'logistics', shape: 'crate', colorHex: 0xa16207, cssColor: '#a16207' },
  medium_electric_pole: { id: 'medium_electric_pole', name: 'Medium electric pole', shortName: 'Med pole', category: 'logistics', shape: 'crate', colorHex: 0x64748b, cssColor: '#64748b' },
  big_electric_pole: { id: 'big_electric_pole', name: 'Big electric pole', shortName: 'Big pole', category: 'logistics', shape: 'crate', colorHex: 0x475569, cssColor: '#475569' },
  substation: { id: 'substation', name: 'Substation', shortName: 'Substation', category: 'logistics', shape: 'crate', colorHex: 0x0284c7, cssColor: '#0284c7' },
  pipe: { id: 'pipe', name: 'Pipe', shortName: 'Pipe', category: 'logistics', shape: 'crate', colorHex: 0x94a3b8, cssColor: '#94a3b8' },
  pipe_to_ground: { id: 'pipe_to_ground', name: 'Pipe to ground', shortName: 'UG pipe', category: 'logistics', shape: 'crate', colorHex: 0x64748b, cssColor: '#64748b' },
  pump: { id: 'pump', name: 'Pump', shortName: 'Pump', category: 'logistics', shape: 'crate', colorHex: 0x0ea5e9, cssColor: '#0ea5e9' },
  storage_tank: { id: 'storage_tank', name: 'Storage tank', shortName: 'Tank', category: 'logistics', shape: 'crate', colorHex: 0x0284c7, cssColor: '#0284c7' },
  rail: { id: 'rail', name: 'Rail', shortName: 'Rail', category: 'logistics', shape: 'crate', colorHex: 0x78716c, cssColor: '#78716c' },
  train_stop: { id: 'train_stop', name: 'Train stop', shortName: 'Train stop', category: 'logistics', shape: 'crate', colorHex: 0xef4444, cssColor: '#ef4444' },
  locomotive: { id: 'locomotive', name: 'Locomotive', shortName: 'Locomotive', category: 'logistics', shape: 'crate', colorHex: 0xdc2626, cssColor: '#dc2626' },
  cargo_wagon: { id: 'cargo_wagon', name: 'Cargo wagon', shortName: 'Wagon', category: 'logistics', shape: 'crate', colorHex: 0xf59e0b, cssColor: '#f59e0b' },
  forager_bee: { id: 'forager_bee', name: 'Forager bee', shortName: 'For bee', category: 'logistics', shape: 'engine', colorHex: 0xf59e0b, cssColor: '#f59e0b' },
  worker_bee: { id: 'worker_bee', name: 'Worker bee', shortName: 'Wrk bee', category: 'logistics', shape: 'engine', colorHex: 0xfacc15, cssColor: '#facc15' },
  beeport: { id: 'beeport', name: 'Beeport', shortName: 'Beeport', category: 'logistics', shape: 'crate', colorHex: 0xf59e0b, cssColor: '#f59e0b' },

  // Production & Power
  burner_mining_drill: { id: 'burner_mining_drill', name: 'Burner mining drill', shortName: 'Brn drill', category: 'production', shape: 'crate', colorHex: 0x78716c, cssColor: '#78716c' },
  electric_mining_drill: { id: 'electric_mining_drill', name: 'Electric mining drill', shortName: 'El drill', category: 'production', shape: 'crate', colorHex: 0x0ea5e9, cssColor: '#0ea5e9' },
  pumpjack: { id: 'pumpjack', name: 'Pumpjack', shortName: 'Pumpjack', category: 'production', shape: 'crate', colorHex: 0x334155, cssColor: '#475569' },
  offshore_pump: { id: 'offshore_pump', name: 'Offshore pump', shortName: 'Water pump', category: 'production', shape: 'crate', colorHex: 0x0284c7, cssColor: '#0284c7' },
  stone_furnace: { id: 'stone_furnace', name: 'Stone furnace', shortName: 'Stn furn', category: 'production', shape: 'crate', colorHex: 0xa8a29e, cssColor: '#a8a29e' },
  steel_furnace: { id: 'steel_furnace', name: 'Steel furnace', shortName: 'Stl furn', category: 'production', shape: 'crate', colorHex: 0x64748b, cssColor: '#64748b' },
  electric_furnace: { id: 'electric_furnace', name: 'Electric furnace', shortName: 'El furn', category: 'production', shape: 'crate', colorHex: 0xf97316, cssColor: '#f97316' },
  assembling_machine_1: { id: 'assembling_machine_1', name: 'Assembling machine 1', shortName: 'Asmb 1', category: 'production', shape: 'crate', colorHex: 0x60a5fa, cssColor: '#60a5fa' },
  assembling_machine_2: { id: 'assembling_machine_2', name: 'Assembling machine 2', shortName: 'Asmb 2', category: 'production', shape: 'crate', colorHex: 0x2563eb, cssColor: '#2563eb' },
  assembling_machine_3: { id: 'assembling_machine_3', name: 'Assembling machine 3', shortName: 'Asmb 3', category: 'production', shape: 'crate', colorHex: 0xeab308, cssColor: '#eab308' },
  oil_refinery: { id: 'oil_refinery', name: 'Oil refinery', shortName: 'Refinery', category: 'production', shape: 'crate', colorHex: 0x334155, cssColor: '#334155' },
  chemical_plant: { id: 'chemical_plant', name: 'Chemical plant', shortName: 'Chem plnt', category: 'production', shape: 'crate', colorHex: 0x06b6d4, cssColor: '#06b6d4' },
  centrifuge: { id: 'centrifuge', name: 'Centrifuge', shortName: 'Centrifuge', category: 'production', shape: 'crate', colorHex: 0x22c55e, cssColor: '#22c55e' },
  boiler: { id: 'boiler', name: 'Boiler', shortName: 'Boiler', category: 'production', shape: 'crate', colorHex: 0x64748b, cssColor: '#64748b' },
  steam_engine: { id: 'steam_engine', name: 'Steam engine', shortName: 'Steam eng', category: 'production', shape: 'crate', colorHex: 0xef4444, cssColor: '#ef4444' },
  steam_turbine: { id: 'steam_turbine', name: 'Steam turbine', shortName: 'Turbine', category: 'production', shape: 'crate', colorHex: 0xf59e0b, cssColor: '#f59e0b' },
  solar_panel: { id: 'solar_panel', name: 'Solar panel', shortName: 'Solar', category: 'production', shape: 'crate', colorHex: 0x1d4ed8, cssColor: '#1d4ed8' },
  accumulator: { id: 'accumulator', name: 'Accumulator', shortName: 'Accum', category: 'production', shape: 'crate', colorHex: 0x0ea5e9, cssColor: '#0ea5e9' },
  nuclear_reactor: { id: 'nuclear_reactor', name: 'Nuclear reactor', shortName: 'Reactor', category: 'production', shape: 'crate', colorHex: 0x16a34a, cssColor: '#16a34a' },
  heat_exchanger: { id: 'heat_exchanger', name: 'Heat exchanger', shortName: 'Heat exch', category: 'production', shape: 'crate', colorHex: 0xea580c, cssColor: '#ea580c' },
  heat_pipe: { id: 'heat_pipe', name: 'Heat pipe', shortName: 'Heat pipe', category: 'production', shape: 'crate', colorHex: 0xf97316, cssColor: '#f97316' },
  lab: { id: 'lab', name: 'Lab', shortName: 'Lab', category: 'production', shape: 'crate', colorHex: 0xa855f7, cssColor: '#a855f7' },
  beacon: { id: 'beacon', name: 'Beacon', shortName: 'Beacon', category: 'production', shape: 'crate', colorHex: 0x38bdf8, cssColor: '#38bdf8' },
  rocket_silo: { id: 'rocket_silo', name: 'Rocket silo', shortName: 'Silo', category: 'rocket', shape: 'crate', colorHex: 0xf59e0b, cssColor: '#f59e0b' },
  repair_pack: { id: 'repair_pack', name: 'Repair pack', shortName: 'Repair', category: 'production', shape: 'module', colorHex: 0xeab308, cssColor: '#eab308' },
  speed_module: { id: 'speed_module', name: 'Speed module', shortName: 'Spd mod', category: 'production', shape: 'module', colorHex: 0x3b82f6, cssColor: '#3b82f6' },
  speed_module_2: { id: 'speed_module_2', name: 'Speed module 2', shortName: 'Spd mod 2', category: 'production', shape: 'module', colorHex: 0x1d4ed8, cssColor: '#1d4ed8' },
  efficiency_module: { id: 'efficiency_module', name: 'Efficiency module', shortName: 'Eff mod', category: 'production', shape: 'module', colorHex: 0x22c55e, cssColor: '#22c55e' },
  efficiency_module_2: { id: 'efficiency_module_2', name: 'Efficiency module 2', shortName: 'Eff mod 2', category: 'production', shape: 'module', colorHex: 0x15803d, cssColor: '#15803d' },
  productivity_module: { id: 'productivity_module', name: 'Productivity module', shortName: 'Prd mod', category: 'production', shape: 'module', colorHex: 0xef4444, cssColor: '#ef4444' },
  productivity_module_2: { id: 'productivity_module_2', name: 'Productivity module 2', shortName: 'Prd mod 2', category: 'production', shape: 'module', colorHex: 0xb91c1c, cssColor: '#b91c1c' },

  // Intermediates
  iron_stick: { id: 'iron_stick', name: 'Iron stick', shortName: 'Fe stick', category: 'intermediate', shape: 'coil', colorHex: 0x94a3b8, cssColor: '#94a3b8' },
  iron_gear_wheel: { id: 'iron_gear_wheel', name: 'Iron gear wheel', shortName: 'Gear', category: 'intermediate', shape: 'gear', colorHex: 0xcbd5e1, cssColor: '#cbd5e1' },
  copper_cable: { id: 'copper_cable', name: 'Copper cable', shortName: 'Cable', category: 'intermediate', shape: 'coil', colorHex: 0xf97316, cssColor: '#f97316' },
  electronic_circuit: { id: 'electronic_circuit', name: 'Electronic circuit', shortName: 'G-Circuit', category: 'intermediate', shape: 'circuit', colorHex: 0x22c55e, cssColor: '#22c55e' },
  plastic_bar: { id: 'plastic_bar', name: 'Plastic bar', shortName: 'Plastic', category: 'intermediate', shape: 'brick', colorHex: 0xf8fafc, cssColor: '#f8fafc' },
  sulfur: { id: 'sulfur', name: 'Sulfur', shortName: 'Sulfur', category: 'intermediate', shape: 'ore', colorHex: 0xfde047, cssColor: '#fde047' },
  battery: { id: 'battery', name: 'Battery', shortName: 'Battery', category: 'intermediate', shape: 'battery', colorHex: 0x06b6d4, cssColor: '#06b6d4' },
  explosives: { id: 'explosives', name: 'Explosives', shortName: 'Explosiv', category: 'intermediate', shape: 'barrel', colorHex: 0xef4444, cssColor: '#ef4444' },
  engine_unit: { id: 'engine_unit', name: 'Engine unit', shortName: 'Engine', category: 'intermediate', shape: 'engine', colorHex: 0xf59e0b, cssColor: '#f59e0b' },
  electric_engine_unit: { id: 'electric_engine_unit', name: 'Electric engine unit', shortName: 'El eng', category: 'intermediate', shape: 'engine', colorHex: 0xef4444, cssColor: '#ef4444' },
  bee_frame: { id: 'bee_frame', name: 'Bee frame', shortName: 'Bee frm', category: 'intermediate', shape: 'engine', colorHex: 0xeab308, cssColor: '#eab308' },
  advanced_circuit: { id: 'advanced_circuit', name: 'Advanced circuit', shortName: 'R-Circuit', category: 'intermediate', shape: 'circuit', colorHex: 0xef4444, cssColor: '#ef4444' },
  low_density_structure: { id: 'low_density_structure', name: 'Low density structure', shortName: 'LDS', category: 'intermediate', shape: 'plate', colorHex: 0xfbbf24, cssColor: '#fbbf24' },
  solid_fuel: { id: 'solid_fuel', name: 'Solid fuel', shortName: 'Solid fl', category: 'intermediate', shape: 'barrel', colorHex: 0x334155, cssColor: '#64748b' },
  rocket_fuel: { id: 'rocket_fuel', name: 'Rocket fuel', shortName: 'Rkt fuel', category: 'intermediate', shape: 'barrel', colorHex: 0xf43f5e, cssColor: '#f43f5e' },
  processing_unit: { id: 'processing_unit', name: 'Processing unit', shortName: 'Blue CPU', category: 'intermediate', shape: 'circuit', colorHex: 0x2563eb, cssColor: '#2563eb' },
  rocket_part: { id: 'rocket_part', name: 'Rocket part', shortName: 'Rocket part', category: 'rocket', shape: 'module', colorHex: 0xf59e0b, cssColor: '#f59e0b' },

  // Combat & Defense
  firearm_magazine: { id: 'firearm_magazine', name: 'Firearm magazine', shortName: 'Ammo', category: 'combat', shape: 'ammo', colorHex: 0xeab308, cssColor: '#eab308' },
  piercing_rounds_magazine: { id: 'piercing_rounds_magazine', name: 'Piercing rounds magazine', shortName: 'AP ammo', category: 'combat', shape: 'ammo', colorHex: 0xef4444, cssColor: '#ef4444' },
  grenade: { id: 'grenade', name: 'Grenade', shortName: 'Grenade', category: 'combat', shape: 'grenade', colorHex: 0x4d7c0f, cssColor: '#65a30d' },
  stone_wall: { id: 'stone_wall', name: 'Wall', shortName: 'Wall', category: 'combat', shape: 'brick', colorHex: 0xa8a29e, cssColor: '#a8a29e' },
  gate: { id: 'gate', name: 'Gate', shortName: 'Gate', category: 'combat', shape: 'crate', colorHex: 0x94a3b8, cssColor: '#94a3b8' },
  gun_turret: { id: 'gun_turret', name: 'Gun turret', shortName: 'Gun tur', category: 'combat', shape: 'crate', colorHex: 0xf97316, cssColor: '#f97316' },
  laser_turret: { id: 'laser_turret', name: 'Laser turret', shortName: 'Las tur', category: 'combat', shape: 'crate', colorHex: 0xef4444, cssColor: '#ef4444' },
  radar: { id: 'radar', name: 'Radar', shortName: 'Radar', category: 'combat', shape: 'crate', colorHex: 0x64748b, cssColor: '#64748b' },
  light_armor: { id: 'light_armor', name: 'Light armor', shortName: 'Lt armor', category: 'combat', shape: 'armor', colorHex: 0x94a3b8, cssColor: '#94a3b8' },
  heavy_armor: { id: 'heavy_armor', name: 'Heavy armor', shortName: 'Hv armor', category: 'combat', shape: 'armor', colorHex: 0x475569, cssColor: '#475569' },
  modular_armor: { id: 'modular_armor', name: 'Modular armor', shortName: 'Mod armor', category: 'combat', shape: 'armor', colorHex: 0x3b82f6, cssColor: '#3b82f6' },
  power_armor: { id: 'power_armor', name: 'Power armor', shortName: 'Pwr armor', category: 'combat', shape: 'armor', colorHex: 0xf59e0b, cssColor: '#f59e0b' },

  // Science Packs
  automation_science_pack: { id: 'automation_science_pack', name: 'Automation science pack', shortName: 'Red sci', category: 'science', shape: 'science', colorHex: 0xef4444, cssColor: '#ef4444' },
  logistic_science_pack: { id: 'logistic_science_pack', name: 'Logistic science pack', shortName: 'Green sci', category: 'science', shape: 'science', colorHex: 0x22c55e, cssColor: '#22c55e' },
  military_science_pack: { id: 'military_science_pack', name: 'Military science pack', shortName: 'Gray sci', category: 'science', shape: 'science', colorHex: 0x64748b, cssColor: '#94a3b8' },
  chemical_science_pack: { id: 'chemical_science_pack', name: 'Chemical science pack', shortName: 'Blue sci', category: 'science', shape: 'science', colorHex: 0x38bdf8, cssColor: '#38bdf8' },
  production_science_pack: { id: 'production_science_pack', name: 'Production science pack', shortName: 'Purple sci', category: 'science', shape: 'science', colorHex: 0xa855f7, cssColor: '#a855f7' },
  utility_science_pack: { id: 'utility_science_pack', name: 'Utility science pack', shortName: 'Yellow sci', category: 'science', shape: 'science', colorHex: 0xfacc15, cssColor: '#facc15' },
  space_science_pack: { id: 'space_science_pack', name: 'Space science pack', shortName: 'White sci', category: 'science', shape: 'science', colorHex: 0xf8fafc, cssColor: '#f8fafc' },
  metallurgic_science_pack: { id: 'metallurgic_science_pack', name: 'Metallurgic science pack', shortName: 'Orange sci', category: 'science', shape: 'science', colorHex: 0xf97316, cssColor: '#f97316' },
  agricultural_science_pack: { id: 'agricultural_science_pack', name: 'Agricultural science pack', shortName: 'Lime sci', category: 'science', shape: 'science', colorHex: 0xa3e635, cssColor: '#a3e635' },
  electromagnetic_science_pack: { id: 'electromagnetic_science_pack', name: 'Electromagnetic science pack', shortName: 'Cyan sci', category: 'science', shape: 'science', colorHex: 0xe879f9, cssColor: '#e879f9' },
};

export interface CapytorioRawLuaPacks {
  itemsLua?: string;
  fluidsLua?: string;
  entitiesLua?: string;
  recipesBaseLua?: string;
  recipesSpaceAgeLua?: string;
  technologiesBaseLua?: string;
  technologiesSpaceAgeLua?: string;
  planetsLua?: string;
  qualityLua?: string;
  sausageDogsLua?: string;
}

export interface ParsedCapytorioLuaCatalog {
  /** Active playable recipes (all live non-synthesized recipes, or custom override recipes) */
  recipes: CapytorioRecipeSpec[];
  /** Complete Factorio 2.1.26 + Space Age + synthesized barrel/recycling recipes */
  allRecipes: CapytorioRecipeSpec[];
  /** Dynamically synthesized barrel and recycler recipes */
  synthesizedRecipes: CapytorioRecipeSpec[];
  /** Active playable technologies */
  techs: CapytorioTechSpec[];
  /** Complete Factorio 2.1.26 + Space Age technologies */
  allTechs: CapytorioTechSpec[];
  items: Record<string, CapytorioItemMeta>;
  fluids: Record<string, CapytorioFluidSpec>;
  entities: Record<string, CapytorioEntityCatalogEntry>;
  planets: CapytorioPlanetSpec[];
  qualities: CapytorioQualitySpec[];
  sausageDogs: CapytorioSausageDogSpec[];
}

function normalizeCatalogStatus(raw?: string): CapytorioCatalogStatus {
  return raw?.trim().toLowerCase() === 'upcoming' ? 'upcoming' : 'live';
}

function normalizeItemShapeAlias(raw: string | undefined, id: string, category: CapytorioItemMeta['category']): CapytorioItemShape {
  const s = raw?.trim().toLowerCase();
  if (s && (CAPYTORIO_ITEM_SHAPES as readonly string[]).includes(s)) {
    return s as CapytorioItemShape;
  }
  if (s === 'beam') return 'brick';
  if (s === 'flask') return 'barrel';
  if (s === 'rod' || s === 'wire') return 'coil';
  if (s === 'cell') return 'battery';
  if (s === 'motor' || s === 'drone') return 'engine';
  if (s === 'rocket') return 'module';
  return resolveCapytorioItemShape(id, category);
}

function cssToHexNumber(css: string | undefined, fallback: number): number {
  if (!css || !css.startsWith('#')) return fallback;
  const parsed = Number.parseInt(css.slice(1), 16);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseColorHexFromTable(tbl: LuaTableValue | undefined, fallback: number): number {
  if (!tbl || tbl.array.length < 3) return fallback;
  const rRaw = typeof tbl.array[0] === 'number' ? tbl.array[0] : 0;
  const gRaw = typeof tbl.array[1] === 'number' ? tbl.array[1] : 0;
  const bRaw = typeof tbl.array[2] === 'number' ? tbl.array[2] : 0;
  const maxVal = Math.max(rRaw, gRaw, bRaw);
  const scale = maxVal <= 1.0 ? 255 : 1;
  const r = Math.max(0, Math.min(255, Math.round(rRaw * scale)));
  const g = Math.max(0, Math.min(255, Math.round(gRaw * scale)));
  const b = Math.max(0, Math.min(255, Math.round(bRaw * scale)));
  return (r << 16) | (g << 8) | b;
}

function hexNumToCss(hex: number): string {
  return `#${(hex & 0xffffff).toString(16).padStart(6, '0')}`;
}

function parsePowerKwString(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const m = raw.trim().match(/^([\d.]+)\s*(gw|mw|kw|w)$/i);
  if (!m) return undefined;
  const val = Number.parseFloat(m[1]);
  if (!Number.isFinite(val)) return undefined;
  const unit = m[2].toLowerCase();
  if (unit === 'gw') return val * 1_000_000;
  if (unit === 'mw') return val * 1_000;
  if (unit === 'kw') return val;
  return val / 1_000;
}

function parseStringArray(tbl: LuaTableValue | undefined): string[] {
  if (!tbl) return [];
  const out: string[] = [];
  for (let i = 0; i < tbl.array.length; i++) {
    const v = tbl.array[i];
    if (typeof v === 'string' && v.trim()) {
      out.push(v.trim());
    }
  }
  return out;
}

function parseExtendPrototypes(luaSrc: string | undefined): LuaTableValue[] {
  if (!luaSrc || !luaSrc.trim()) return [];
  const parser = new LuaDataExtendParser(tokenizeLua(luaSrc));
  const tables = parser.extractExtendTables();
  const out: LuaTableValue[] = [];
  for (let i = 0; i < tables.length; i++) {
    const arr = tables[i].array;
    for (let j = 0; j < arr.length; j++) {
      const entry = arr[j];
      if (isTable(entry)) out.push(entry);
    }
  }
  return out;
}

const NON_REVERSIBLE_RECYCLER_CATEGORIES = new Set<string>([
  'smelting',
  'chemistry',
  'oil-processing',
  'centrifuging',
  'crushing',
  'organic',
  'organic-or-hand-crafting',
  'organic-or-chemistry',
  'cryogenics',
  'chemistry-or-cryogenics',
  'metallurgy',
  'recycling',
  'rocket-building',
]);

function synthesizeBarrelPrototypes(
  fluids: Record<string, CapytorioFluidSpec>,
  items: Record<string, CapytorioItemMeta>,
  existingRecipeIds: Set<string>
): CapytorioRecipeSpec[] {
  const out: CapytorioRecipeSpec[] = [];
  for (const fluid of Object.values(fluids)) {
    if (fluid.autoBarrel === false) continue;
    const barrelItemId = `${fluid.id}_barrel`;
    if (!items[barrelItemId]) {
      items[barrelItemId] = {
        id: barrelItemId,
        name: `${fluid.name} barrel`,
        shortName: `${fluid.shortName.slice(0, 7)} brl`,
        category: 'intermediate',
        shape: 'barrel',
        colorHex: fluid.colorHex,
        cssColor: fluid.cssColor,
        stackSize: 10,
        weightGrams: 10000,
        status: 'live',
        synthesizedBarrelFluid: fluid.id,
      };
    }
    const fillId = `fill_${fluid.id}_barrel`;
    if (!existingRecipeIds.has(fillId)) {
      existingRecipeIds.add(fillId);
      out.push({
        id: fillId,
        name: `Fill ${fluid.name.toLowerCase()} barrel`,
        station: 'assembler',
        craftingCategory: 'crafting-with-fluid',
        group: 'intermediate',
        ingredients: [{ item: 'barrel', count: 1 }],
        fluidIngredients: [{ fluid: fluid.id, amount: 50 }],
        result: barrelItemId,
        resultCount: 1,
        craftTimeSec: 0.2,
        unlockedByDefault: false,
        requiredTechId: 'fluid_handling',
        pocketCraftable: false,
        status: 'live',
        synthesizedKind: 'barrel',
        allowProductivity: false,
        autoRecycle: false,
      });
    }
    const emptyId = `empty_${fluid.id}_barrel`;
    if (!existingRecipeIds.has(emptyId)) {
      existingRecipeIds.add(emptyId);
      out.push({
        id: emptyId,
        name: `Empty ${fluid.name.toLowerCase()} barrel`,
        station: 'assembler',
        craftingCategory: 'crafting-with-fluid',
        group: 'intermediate',
        ingredients: [{ item: barrelItemId, count: 1 }],
        result: 'barrel',
        resultCount: 1,
        fluidResults: [{ fluid: fluid.id, amount: 50 }],
        craftTimeSec: 0.2,
        unlockedByDefault: false,
        requiredTechId: 'fluid_handling',
        pocketCraftable: false,
        status: 'live',
        synthesizedKind: 'barrel',
        allowProductivity: false,
        autoRecycle: false,
      });
    }
  }
  return out;
}

function synthesizeRecyclerRecipes(
  items: Record<string, CapytorioItemMeta>,
  explicitRecipes: CapytorioRecipeSpec[],
  existingRecipeIds: Set<string>
): CapytorioRecipeSpec[] {
  const out: CapytorioRecipeSpec[] = [];
  const recipeByPrimaryResult = new Map<string, CapytorioRecipeSpec>();
  for (let i = 0; i < explicitRecipes.length; i++) {
    const rec = explicitRecipes[i];
    if (!recipeByPrimaryResult.has(rec.result) && rec.synthesizedKind !== 'barrel') {
      recipeByPrimaryResult.set(rec.result, rec);
    }
  }

  for (const meta of Object.values(items)) {
    if (meta.isFluid || meta.synthesizedBarrelFluid) continue;
    const recycleId = `${meta.id}_recycling`;
    if (existingRecipeIds.has(recycleId)) continue;

    const sourceRec = recipeByPrimaryResult.get(meta.id);
    if (sourceRec && sourceRec.autoRecycle === false) {
      // Non-reversible recipe (smelting/chemistry/multi-output/explicit exception) recycles into itself at 25%
      existingRecipeIds.add(recycleId);
      out.push({
        id: recycleId,
        name: `${meta.name} recycling`,
        station: 'assembler',
        craftingCategory: 'recycling',
        group: 'intermediate',
        ingredients: [{ item: meta.id, count: 1 }],
        result: meta.id,
        resultCount: 1,
        solidResults: [{ item: meta.id, count: 1, probability: 0.25 }],
        craftTimeSec: 0.03,
        unlockedByDefault: false,
        requiredTechId: 'recycling',
        pocketCraftable: false,
        status: 'upcoming',
        synthesizedKind: 'recycling',
        autoRecycle: false,
      });
      continue;
    }

    const canReverseIngredients =
      sourceRec &&
      sourceRec.ingredients.length > 0 &&
      (!sourceRec.fluidResults || sourceRec.fluidResults.length === 0) &&
      (!sourceRec.solidResults || sourceRec.solidResults.length <= 1) &&
      !NON_REVERSIBLE_RECYCLER_CATEGORIES.has(sourceRec.craftingCategory ?? 'crafting');

    const solidResults: CapytorioSolidResult[] = [];
    if (canReverseIngredients && sourceRec) {
      const divisor = 4 * Math.max(1, sourceRec.resultCount);
      for (let i = 0; i < sourceRec.ingredients.length; i++) {
        const ing = sourceRec.ingredients[i];
        const expected = ing.count / divisor;
        const whole = Math.floor(expected);
        const frac = +(expected - whole).toFixed(4);
        if (whole >= 1) {
          solidResults.push({ item: ing.item, count: whole, probability: 1 });
        }
        if (frac > 0.0001) {
          solidResults.push({ item: ing.item, count: 1, probability: frac });
        }
      }
    }

    if (solidResults.length === 0) {
      solidResults.push({ item: meta.id, count: 1, probability: 0.25 });
    }

    existingRecipeIds.add(recycleId);
    out.push({
      id: recycleId,
      name: `${meta.name} recycling`,
      station: 'assembler',
      craftingCategory: 'recycling',
      group: 'intermediate',
      ingredients: [{ item: meta.id, count: 1 }],
      result: solidResults[0].item,
      resultCount: solidResults[0].count,
      solidResults,
      craftTimeSec: +(Math.max(0.03, (sourceRec?.craftTimeSec ?? 0.5) / 16)).toFixed(2),
      unlockedByDefault: false,
      requiredTechId: 'recycling',
      pocketCraftable: false,
      status: 'upcoming',
      synthesizedKind: 'recycling',
      autoRecycle: false,
    });
  }

  return out;
}

export function parseCapytorioLuaPackBundle(
  packs: CapytorioRawLuaPacks,
  options?: { isCustomOverride?: boolean; synthesizeExtras?: boolean }
): ParsedCapytorioLuaCatalog {
  const isCustomOverride = Boolean(options?.isCustomOverride);
  const synthesizeExtras = options?.synthesizeExtras !== false;

  const items: Record<string, CapytorioItemMeta> = {};
  for (const [k, v] of Object.entries(CURATED_CAPYTORIO_ITEMS)) {
    items[k] = { ...v, status: 'live' };
  }

  const ensureItem = (id: CapytorioItemId, status: CapytorioCatalogStatus = 'live') => {
    if (id && !items[id]) {
      items[id] = { ...createProceduralItemMeta(id), status };
    }
  };

  // 1. Parse fluids.lua
  const fluids: Record<string, CapytorioFluidSpec> = {};
  for (const protoVal of parseExtendPrototypes(packs.fluidsLua)) {
    if (getString(protoVal, 'type') !== 'fluid') continue;
    const rawName = getString(protoVal, 'name');
    if (!rawName) continue;
    const id = normalizeCapytorioId(rawName) as CapytorioFluidId;
    const baseHex = parseColorHexFromTable(getTable(protoVal, 'base_color'), 0x38bdf8);
    const cssColor = getString(protoVal, 'css_color') ?? hexNumToCss(baseHex);
    const colorHex = cssToHexNumber(cssColor, baseHex);
    const status = normalizeCatalogStatus(getString(protoVal, 'capytorio_status'));
    const name = getString(protoVal, 'capytorio_label') ?? formatProceduralTitle(id);
    const shortName = getString(protoVal, 'short_name') ?? formatProceduralShortName(id);
    const spec: CapytorioFluidSpec = {
      id,
      name,
      shortName,
      defaultTemperature: getNumber(protoVal, 'default_temperature') ?? 15,
      maxTemperature: getNumber(protoVal, 'max_temperature') ?? 100,
      heatCapacity: getString(protoVal, 'heat_capacity') ?? '0.2kJ',
      fuelValue: getString(protoVal, 'fuel_value'),
      colorHex,
      cssColor,
      autoBarrel: getBoolean(protoVal, 'auto_barrel') ?? true,
      status,
      description: getString(protoVal, 'description'),
    };
    fluids[id] = spec;
    items[id] = {
      ...(items[id] ?? createProceduralItemMeta(id)),
      id,
      name,
      shortName,
      category: id === 'crude_oil' ? 'ore' : 'intermediate',
      shape: 'barrel',
      isFluid: true,
      colorHex,
      cssColor,
      status,
    };
  }

  // 2. Parse items.lua
  const ITEM_PROTO_TYPES = new Set([
    'item',
    'tool',
    'repair-tool',
    'ammo',
    'armor',
    'gun',
    'capsule',
    'module',
    'rail-planner',
    'item-with-entity-data',
    'space-platform-starter-pack',
  ]);
  for (const protoVal of parseExtendPrototypes(packs.itemsLua)) {
    const pType = getString(protoVal, 'type') ?? '';
    if (!ITEM_PROTO_TYPES.has(pType)) continue;
    const rawName = getString(protoVal, 'name');
    if (!rawName) continue;
    const id = normalizeCapytorioId(rawName);
    if (!id || id === 'rocket_control_unit') continue;
    const existing = items[id];
    const rawCat = getString(protoVal, 'category') as CapytorioItemMeta['category'] | undefined;
    const category = rawCat ?? existing?.category ?? inferProceduralCategory(id);
    const cssColor = getString(protoVal, 'css_color') ?? existing?.cssColor ?? '#94a3b8';
    const colorHex = cssToHexNumber(cssColor, existing?.colorHex ?? 0x94a3b8);
    const status = normalizeCatalogStatus(getString(protoVal, 'capytorio_status'));
    const fuelCategories = parseStringArray(getTable(protoVal, 'fuel_categories'));
    const spoilResultRaw = getString(protoVal, 'spoil_result');
    const burntResultRaw = getString(protoVal, 'burnt_result');
    items[id] = {
      ...(existing ?? createProceduralItemMeta(id)),
      id,
      name: getString(protoVal, 'capytorio_label') ?? existing?.name ?? formatProceduralTitle(id),
      shortName: getString(protoVal, 'short_name') ?? existing?.shortName ?? formatProceduralShortName(id),
      category,
      shape: normalizeItemShapeAlias(getString(protoVal, 'shape'), id, category),
      colorHex,
      cssColor,
      stackSize: getNumber(protoVal, 'stack_size') ?? existing?.stackSize,
      weightGrams: getNumber(protoVal, 'weight') ?? existing?.weightGrams,
      fuelValue: getString(protoVal, 'fuel_value') ?? existing?.fuelValue,
      ...(fuelCategories.length > 0 ? { fuelCategories } : {}),
      ...(burntResultRaw ? { burntResult: normalizeCapytorioId(burntResultRaw) } : {}),
      spoilTicks: getNumber(protoVal, 'spoil_ticks') ?? existing?.spoilTicks,
      ...(spoilResultRaw ? { spoilResult: normalizeCapytorioId(spoilResultRaw) } : {}),
      status,
    };
  }

  // 3. Parse entities.lua
  const entities: Record<string, CapytorioEntityCatalogEntry> = {};
  for (const protoVal of parseExtendPrototypes(packs.entitiesLua)) {
    const entityType = getString(protoVal, 'type');
    const rawName = getString(protoVal, 'name');
    if (!entityType || !rawName) continue;
    const id = normalizeCapytorioId(rawName);
    if (!id) continue;
    const fpTbl = getTable(protoVal, 'footprint');
    const width = fpTbl && typeof fpTbl.array[0] === 'number' ? Math.max(1, Math.round(fpTbl.array[0])) : 1;
    const height = fpTbl && typeof fpTbl.array[1] === 'number' ? Math.max(1, Math.round(fpTbl.array[1])) : 1;
    const status = normalizeCatalogStatus(getString(protoVal, 'capytorio_status'));
    const rawCat = getString(protoVal, 'category') as CapytorioItemMeta['category'] | undefined;
    const category = rawCat ?? items[id]?.category ?? inferProceduralCategory(id);
    const name = getString(protoVal, 'capytorio_label') ?? items[id]?.name ?? formatProceduralTitle(id);
    const heatingStr = getString(protoVal, 'heating_energy');
    const entry: CapytorioEntityCatalogEntry = {
      id,
      entityType,
      name,
      category,
      footprint: { width, height },
      status,
      description: getString(protoVal, 'description') ?? `${name} (${width}×${height}).`,
      energyUsage: getString(protoVal, 'energy_usage'),
      powerSupply: getString(protoVal, 'power_supply'),
      energyCapacity: getString(protoVal, 'energy_capacity'),
      heatingEnergy: heatingStr,
      heatingEnergyKw: parsePowerKwString(heatingStr),
      craftingSpeed: getNumber(protoVal, 'crafting_speed'),
      miningSpeed: getNumber(protoVal, 'mining_speed'),
      beltSpeed: getNumber(protoVal, 'belt_speed'),
      pumpingSpeed: getNumber(protoVal, 'pumping_speed'),
      moduleSlots: getNumber(protoVal, 'module_slots'),
      inventorySize: getNumber(protoVal, 'inventory_size'),
      fuelInventorySize: getNumber(protoVal, 'fuel_inventory_size'),
      burntInventorySize: getNumber(protoVal, 'burnt_inventory_size'),
      fluidCapacity: getNumber(protoVal, 'fluid_capacity'),
      maxDistance: getNumber(protoVal, 'max_distance'),
      supplyArea: getNumber(protoVal, 'supply_area'),
      wireReach: getNumber(protoVal, 'wire_reach'),
      range: getNumber(protoVal, 'range'),
      baseProductivity: getNumber(protoVal, 'base_productivity'),
      sciencePackDrain: getNumber(protoVal, 'science_pack_drain'),
      rocketPartsRequired: getNumber(protoVal, 'rocket_parts_required'),
      payloadWeightKg: getNumber(protoVal, 'payload_weight_kg'),
      craftingCategories: parseStringArray(getTable(protoVal, 'crafting_categories')),
      stackSize: getNumber(protoVal, 'stack_size'),
    };
    entities[id] = entry;
    if (!items[id]) {
      const baseMeta = createProceduralItemMeta(id);
      items[id] = {
        ...baseMeta,
        name,
        category,
        stackSize: entry.stackSize,
        status,
      };
    } else {
      if (items[id].status !== 'live' && status === 'live') {
        items[id].status = 'live';
      }
      if (!items[id].stackSize && entry.stackSize) {
        items[id].stackSize = entry.stackSize;
      }
    }
  }

  // 4. Parse planets.lua
  const planets: CapytorioPlanetSpec[] = [];
  for (const protoVal of parseExtendPrototypes(packs.planetsLua)) {
    const pType = getString(protoVal, 'type');
    if (pType !== 'planet' && pType !== 'space-location') continue;
    const rawName = getString(protoVal, 'name');
    if (!rawName) continue;
    const id = normalizeCapytorioId(rawName);
    const enemyRaw = getString(protoVal, 'enemy_faction');
    const reqTechRaw = getString(protoVal, 'required_tech');
    planets.push({
      id,
      kind: pType === 'planet' ? 'planet' : 'space_location',
      name: getString(protoVal, 'capytorio_label') ?? formatProceduralTitle(id),
      subtitle: getString(protoVal, 'subtitle') ?? 'CapySol Celestial Body',
      status: normalizeCatalogStatus(getString(protoVal, 'capytorio_status')),
      distance: getNumber(protoVal, 'distance') ?? 15,
      orientation: getNumber(protoVal, 'orientation') ?? 0,
      gravity: getNumber(protoVal, 'gravity') ?? 0,
      pressure: getNumber(protoVal, 'pressure') ?? 0,
      magneticField: getNumber(protoVal, 'magnetic_field') ?? 0,
      solarPowerPct: getNumber(protoVal, 'solar_power') ?? 100,
      dayNightCycleSec: getNumber(protoVal, 'day_night_cycle_sec') ?? 0,
      cssColor: getString(protoVal, 'css_color') ?? '#38bdf8',
      resources: parseStringArray(getTable(protoVal, 'resources')).map(normalizeCapytorioId),
      enemyFactionId: enemyRaw ? normalizeCapytorioId(enemyRaw) : null,
      requiredTechId: reqTechRaw ? normalizeCapytorioId(reqTechRaw) : undefined,
      description: getString(protoVal, 'description') ?? '',
    });
  }

  // 5. Parse quality.lua
  const qualities: CapytorioQualitySpec[] = [];
  for (const protoVal of parseExtendPrototypes(packs.qualityLua)) {
    if (getString(protoVal, 'type') !== 'quality') continue;
    const rawName = getString(protoVal, 'name');
    if (!rawName) continue;
    const id = normalizeCapytorioId(rawName);
    const colorHex = parseColorHexFromTable(getTable(protoVal, 'color'), 0xb4b4b4);
    const cssColor = getString(protoVal, 'css_color') ?? hexNumToCss(colorHex);
    const nextRaw = getString(protoVal, 'next');
    const reqTechRaw = getString(protoVal, 'required_tech');
    const level = getNumber(protoVal, 'level') ?? 0;
    qualities.push({
      id,
      name: getString(protoVal, 'capytorio_label') ?? formatProceduralTitle(id),
      status: normalizeCatalogStatus(getString(protoVal, 'capytorio_status')),
      level,
      statMultiplier: getNumber(protoVal, 'stat_multiplier') ?? +(1 + 0.3 * level).toFixed(2),
      colorHex,
      cssColor,
      nextId: nextRaw ? normalizeCapytorioId(nextRaw) : undefined,
      nextProbability: getNumber(protoVal, 'next_probability'),
      chainProbability: getNumber(protoVal, 'chain_probability'),
      beaconPowerUsageMultiplier: getNumber(protoVal, 'beacon_power_usage_multiplier') ?? 1.0,
      miningDrillResourceDrainMultiplier: getNumber(protoVal, 'mining_drill_resource_drain_multiplier') ?? 1.0,
      sciencePackDrainMultiplier: getNumber(protoVal, 'science_pack_drain_multiplier') ?? 1.0,
      requiredTechId: reqTechRaw ? normalizeCapytorioId(reqTechRaw) : undefined,
      description: getString(protoVal, 'description') ?? '',
    });
  }

  // 6. Parse sausage-dogs.lua
  const sausageDogs: CapytorioSausageDogSpec[] = [];
  for (const protoVal of parseExtendPrototypes(packs.sausageDogsLua)) {
    const pType = getString(protoVal, 'type');
    if (pType !== 'sausage-dog' && pType !== 'sausage-dog-kennel') continue;
    const rawName = getString(protoVal, 'name');
    if (!rawName) continue;
    const id = normalizeCapytorioId(rawName);
    const fpTbl = getTable(protoVal, 'footprint');
    const resTbl = getTable(protoVal, 'resistances');
    const resistances: Record<string, number> = {};
    if (resTbl) {
      for (const [rk, rv] of Object.entries(resTbl.map)) {
        if (typeof rv === 'number') resistances[rk] = rv;
      }
    }
    sausageDogs.push({
      id,
      kind: pType === 'sausage-dog-kennel' ? 'kennel' : 'dog',
      name: getString(protoVal, 'capytorio_label') ?? formatProceduralTitle(id),
      status: normalizeCatalogStatus(getString(protoVal, 'capytorio_status')),
      planetId: toNativeCapyPlanetId(getString(protoVal, 'planet') ?? 'capys_world'),
      cssColor: getString(protoVal, 'css_color') ?? '#d97706',
      naturalSegments: getNumber(protoVal, 'natural_segments'),
      maxSegments: getNumber(protoVal, 'max_segments'),
      segmentHp: getNumber(protoVal, 'segment_hp') ?? 35,
      moveSpeed: getNumber(protoVal, 'move_speed'),
      footprint:
        fpTbl && typeof fpTbl.array[0] === 'number' && typeof fpTbl.array[1] === 'number'
          ? { width: Math.round(fpTbl.array[0]), height: Math.round(fpTbl.array[1]) }
          : undefined,
      jamsRegularBelts: getBoolean(protoVal, 'jams_regular_belts') ?? false,
      sucksThroughUndergroundBelts: getBoolean(protoVal, 'sucks_through_underground_belts') ?? false,
      squeezesThroughSplitters: getBoolean(protoVal, 'squeezes_through_splitters') ?? false,
      kennelCooldownSec: getNumber(protoVal, 'kennel_cooldown_sec') ?? 45,
      resistances,
      description: getString(protoVal, 'description') ?? '',
    });
  }

  // 7. Parse technologies (Base + Space Age) so recipe unlock effects link cleanly
  const allTechs: CapytorioTechSpec[] = [];
  const seenTechIds = new Set<string>();
  const recipeUnlockedByTech = new Map<string, CapytorioTechId>();
  const techSources = [packs.technologiesBaseLua, packs.technologiesSpaceAgeLua];

  for (const techSrc of techSources) {
    for (const protoVal of parseExtendPrototypes(techSrc)) {
      if (getString(protoVal, 'type') !== 'technology') continue;
      const rawTechId = getString(protoVal, 'name');
      if (!rawTechId) continue;
      const id = normalizeCapytorioId(rawTechId);
      if (!id || seenTechIds.has(id)) continue;
      seenTechIds.add(id);

      const status: CapytorioCatalogStatus = isCustomOverride
        ? 'live'
        : normalizeCatalogStatus(getString(protoVal, 'capytorio_status'));

      const prerequisites = parseStringArray(getTable(protoVal, 'prerequisites')).map(normalizeCapytorioId);
      const unlockedList: string[] = [];
      const unlocksSpaceLocations: string[] = [];
      const unlocksQualities: string[] = [];
      const modifiers: CapytorioTechModifier[] = [];
      const effectsTbl = getTable(protoVal, 'effects');
      if (effectsTbl) {
        for (const ev of effectsTbl.array) {
          if (!isTable(ev)) continue;
          const evType = getString(ev, 'type');
          if (evType === 'unlock-recipe') {
            const recName = getString(ev, 'recipe');
            if (recName) {
              const normRec = normalizeCapytorioId(recName);
              unlockedList.push(normRec);
              if (!recipeUnlockedByTech.has(normRec)) {
                recipeUnlockedByTech.set(normRec, id);
              }
            }
          } else if (evType === 'unlock-space-location') {
            const loc = getString(ev, 'space_location');
            if (loc) unlocksSpaceLocations.push(normalizeCapytorioId(loc));
          } else if (evType === 'unlock-quality') {
            const q = getString(ev, 'quality');
            if (q) unlocksQualities.push(normalizeCapytorioId(q));
          } else if (evType) {
            const numMod = getNumber(ev, 'modifier') ?? getNumber(ev, 'change');
            const boolMod = getBoolean(ev, 'modifier');
            const modVal =
              typeof numMod === 'number' && Number.isFinite(numMod)
                ? numMod
                : boolMod !== undefined
                  ? boolMod
                    ? 1
                    : 0
                  : undefined;
            if (modVal !== undefined) {
              const modRecipe = getString(ev, 'recipe');
              const modAmmoCat = getString(ev, 'ammo_category');
              const modTurretId = getString(ev, 'turret_id');
              modifiers.push({
                type: evType,
                modifier: modVal,
                ...(modRecipe ? { recipe: normalizeCapytorioId(modRecipe) } : {}),
                ...(modAmmoCat ? { ammoCategory: normalizeCapytorioId(modAmmoCat) } : {}),
                ...(modTurretId ? { turretId: normalizeCapytorioId(modTurretId) } : {}),
              });
            }
          }
        }
      }

      const cost: Partial<Record<CapytorioItemId, number>> = {};
      const unitTbl = getTable(protoVal, 'unit');
      const countFormula = unitTbl ? getString(unitTbl, 'count_formula') : undefined;
      if (unitTbl) {
        const unitCount = Math.max(1, Math.round(getNumber(unitTbl, 'count') ?? 1));
        const unitIngTbl = getTable(unitTbl, 'ingredients');
        if (unitIngTbl) {
          for (const entry of unitIngTbl.array) {
            const parsed = parseItemAmountEntry(entry);
            if (!parsed) continue;
            ensureItem(parsed.item, status);
            cost[parsed.item] = (cost[parsed.item] ?? 0) + parsed.count * unitCount;
          }
        }
      }

      const triggerTbl = getTable(protoVal, 'research_trigger');
      let researchTrigger: CapytorioResearchTrigger | undefined;
      if (triggerTbl) {
        const tType = getString(triggerTbl, 'type');
        if (tType) {
          const tItem = getString(triggerTbl, 'item');
          const tEntity = getString(triggerTbl, 'entity');
          const tFluid = getString(triggerTbl, 'fluid');
          researchTrigger = {
            type: tType,
            ...(tItem ? { item: normalizeCapytorioId(tItem) } : {}),
            ...(tEntity ? { entity: normalizeCapytorioId(tEntity) } : {}),
            ...(tFluid ? { fluid: normalizeCapytorioId(tFluid) } : {}),
            ...(getNumber(triggerTbl, 'count') !== undefined ? { count: getNumber(triggerTbl, 'count') } : {}),
          };
        }
      }

      const rawMaxLevel = protoVal.map['max_level'];
      const maxLevel: number | 'infinite' | undefined =
        rawMaxLevel === 'infinite'
          ? 'infinite'
          : typeof rawMaxLevel === 'number' && Number.isFinite(rawMaxLevel) && rawMaxLevel > 1
            ? Math.floor(rawMaxLevel)
            : undefined;
      const isUpgrade = getBoolean(protoVal, 'upgrade') === true;
      const repeatable =
        maxLevel === 'infinite' || (typeof maxLevel === 'number' && maxLevel > 1);

      const label = getString(protoVal, 'capytorio_label') ?? formatProceduralTitle(id);
      const subtitle =
        getString(protoVal, 'subtitle') ??
        (unlockedList.length > 0
          ? `Unlocks ${unlockedList.map(formatProceduralTitle).join(', ')}`
          : 'Factorio prototype research');
      const effectSummary =
        getString(protoVal, 'effect_summary') ??
        (unlockedList.length > 0
          ? `Unlocks ${unlockedList.map(formatProceduralTitle).join(', ')}`
          : `+${Math.round(getNumber(protoVal, 'reward_dna') ?? 8)} DNA reward`);

      allTechs.push({
        id,
        name: label,
        subtitle,
        cost,
        prerequisites,
        effectSummary,
        repeatable: repeatable || undefined,
        ...(isUpgrade ? { upgrade: true } : {}),
        ...(maxLevel !== undefined ? { maxLevel } : {}),
        rewardDna: Math.max(1, Math.round(getNumber(protoVal, 'reward_dna') ?? (repeatable ? 15 : 4 + allTechs.length))),
        rewardCoins: Math.max(0, Math.round(getNumber(protoVal, 'reward_coins') ?? 0)),
        status,
        ...(researchTrigger ? { researchTrigger } : {}),
        ...(countFormula ? { countFormula } : {}),
        ...(getBoolean(protoVal, 'essential') ? { essential: true } : {}),
        ...(unlocksSpaceLocations.length > 0 ? { unlocksSpaceLocations } : {}),
        ...(unlocksQualities.length > 0 ? { unlocksQualities } : {}),
        ...(modifiers.length > 0 ? { modifiers } : {}),
      });
    }
  }

  // 8. Parse recipes (Base + Space Age)
  const explicitRecipes: CapytorioRecipeSpec[] = [];
  const seenRecipeIds = new Set<string>();
  const recipeSources = [packs.recipesBaseLua, packs.recipesSpaceAgeLua];

  for (const recSrc of recipeSources) {
    for (const protoVal of parseExtendPrototypes(recSrc)) {
      if (getString(protoVal, 'type') !== 'recipe') continue;
      const rawRecName = getString(protoVal, 'name');
      if (!rawRecName) continue;
      const id = normalizeCapytorioId(rawRecName);
      if (!id || id === 'rocket_control_unit' || seenRecipeIds.has(id)) continue;

      const status: CapytorioCatalogStatus = isCustomOverride
        ? 'live'
        : normalizeCatalogStatus(getString(protoVal, 'capytorio_status'));

      const rawCategory = getString(protoVal, 'category');
      const rawCategoriesTbl = getTable(protoVal, 'categories');
      let isCaptiveSpawnerProcess = rawCategory === 'captive-spawner-process';
      if (!isCaptiveSpawnerProcess && rawCategoriesTbl) {
        for (let ci = 0; ci < rawCategoriesTbl.array.length; ci++) {
          const entry = rawCategoriesTbl.array[ci];
          if (typeof entry === 'string' && entry.trim().toLowerCase() === 'captive-spawner-process') {
            isCaptiveSpawnerProcess = true;
            break;
          }
        }
      }
      const normalTbl = getTable(protoVal, 'normal') ?? protoVal;
      const ingTbl = getTable(normalTbl, 'ingredients') ?? getTable(protoVal, 'ingredients');
      if (!ingTbl && !isCaptiveSpawnerProcess) continue;

      const ingredients: Array<{ item: CapytorioItemId; count: number }> = [];
      const fluidIngredients: CapytorioFluidIngredient[] = [];
      for (const ingEntry of ingTbl?.array ?? []) {
        const parsed = parseItemAmountEntry(ingEntry);
        if (!parsed) continue;
        ensureItem(parsed.item, status);
        if (parsed.entryType === 'fluid') {
          fluidIngredients.push({
            fluid: parsed.item as CapytorioFluidId,
            amount: parsed.count,
          });
        } else {
          ingredients.push({ item: parsed.item, count: parsed.count });
        }
      }
      if (
        ingredients.length === 0 &&
        fluidIngredients.length === 0 &&
        !isCaptiveSpawnerProcess
      ) {
        continue;
      }

      let result: CapytorioItemId | undefined;
      let resultCount = 1;
      const solidResults: CapytorioSolidResult[] = [];
      const fluidResults: CapytorioFluidResult[] = [];
      const resultsTbl = getTable(normalTbl, 'results') ?? getTable(protoVal, 'results');
      if (resultsTbl && resultsTbl.array.length > 0) {
        for (const resEntry of resultsTbl.array) {
          const parsedRes = parseItemAmountEntry(resEntry);
          if (!parsedRes) continue;
          ensureItem(parsedRes.item, status);
          if (parsedRes.entryType === 'fluid') {
            fluidResults.push({
              fluid: parsedRes.item as CapytorioFluidId,
              amount: parsedRes.count,
              ...(parsedRes.temperature !== undefined ? { temperature: parsedRes.temperature } : {}),
            });
          } else {
            solidResults.push({
              item: parsedRes.item,
              count: parsedRes.count,
              ...(parsedRes.probability !== undefined ? { probability: parsedRes.probability } : {}),
              ...(parsedRes.sharedProbabilityMin !== undefined
                ? { sharedProbabilityMin: parsedRes.sharedProbabilityMin }
                : {}),
              ...(parsedRes.sharedProbabilityMax !== undefined
                ? { sharedProbabilityMax: parsedRes.sharedProbabilityMax }
                : {}),
            });
            if (!result) {
              result = parsedRes.item;
              resultCount = parsedRes.count;
            }
          }
        }
        if (!result && fluidResults.length > 0) {
          result = fluidResults[0].fluid;
          resultCount = fluidResults[0].amount;
        }
      }
      if (!result) {
        const singleRes = getString(normalTbl, 'result') ?? getString(protoVal, 'result');
        if (singleRes) {
          result = normalizeCapytorioId(singleRes);
          resultCount = Math.max(
            1,
            Math.round(getNumber(normalTbl, 'result_count') ?? getNumber(protoVal, 'result_count') ?? 1)
          );
          solidResults.push({ item: result, count: resultCount });
        }
      }
      if (!result) continue;
      ensureItem(result, status);

      const categoriesTbl = getTable(normalTbl, 'categories') ?? getTable(protoVal, 'categories');
      const categories: string[] = [];
      if (categoriesTbl) {
        for (const cv of categoriesTbl.array) {
          if (typeof cv === 'string' && cv.trim()) {
            categories.push(cv.trim().toLowerCase());
          }
        }
      }
      const legacyCategory = (
        getString(normalTbl, 'category') ?? getString(protoVal, 'category')
      )
        ?.trim()
        .toLowerCase();
      if (categories.length === 0) {
        categories.push(legacyCategory || 'crafting');
      }
      const primaryCategory = categories[0] || 'crafting';
      const isSmelting = categories.includes('smelting');
      const isRocketBuilding = categories.includes('rocket-building');
      const hasFluidIO = fluidIngredients.length > 0 || fluidResults.length > 0;
      const station: 'furnace' | 'assembler' = isSmelting ? 'furnace' : 'assembler';
      const energyRequired = Math.max(
        0.03,
        getNumber(normalTbl, 'energy_required') ?? getNumber(protoVal, 'energy_required') ?? 0.5
      );
      const requiredTechId = recipeUnlockedByTech.get(id);
      const explicitEnabled = getBoolean(normalTbl, 'enabled') ?? getBoolean(protoVal, 'enabled');
      const unlockedByDefault =
        explicitEnabled !== undefined ? explicitEnabled : requiredTechId ? false : true;
      const explicitPocket = getBoolean(protoVal, 'pocket_craftable');
      const pocketCraftable =
        status === 'upcoming' || hasFluidIO
          ? false
          : explicitPocket !== undefined
            ? explicitPocket
            : station === 'assembler' && !isRocketBuilding && id !== 'rocket_part';

      const name =
        getString(protoVal, 'capytorio_label') ??
        items[result]?.name ??
        formatProceduralTitle(id);

      const rawSubgroup = getString(protoVal, 'subgroup');
      const resultMeta = items[result];
      let group: 'logistics' | 'production' | 'intermediate' | 'combat' | 'science' = 'intermediate';
      if (rawSubgroup === 'logistics' || rawSubgroup === 'transport' || rawSubgroup === 'belt' || rawSubgroup === 'inserter' || rawSubgroup === 'energy-pipe-distribution') {
        group = 'logistics';
      } else if (rawSubgroup === 'production' || rawSubgroup === 'extraction-machine' || rawSubgroup === 'smelting-machine' || rawSubgroup === 'energy' || rawSubgroup === 'module') {
        group = 'production';
      } else if (rawSubgroup === 'combat' || rawSubgroup === 'military' || rawSubgroup === 'defensive-structure' || rawSubgroup === 'armor') {
        group = 'combat';
      } else if (rawSubgroup === 'science' || rawSubgroup === 'science-pack' || rawSubgroup === 'rocket' || resultMeta?.category === 'science' || resultMeta?.category === 'rocket') {
        group = 'science';
      } else if (resultMeta?.category === 'logistics') {
        group = 'logistics';
      } else if (resultMeta?.category === 'production') {
        group = 'production';
      } else if (resultMeta?.category === 'combat') {
        group = 'combat';
      }

      const surfCondTbl = getTable(protoVal, 'surface_conditions');
      const surfaceConditions: Array<{ property: string; min?: number; max?: number }> = [];
      if (surfCondTbl) {
        for (const sc of surfCondTbl.array) {
          if (!isTable(sc)) continue;
          const prop = getString(sc, 'property');
          if (!prop) continue;
          surfaceConditions.push({
            property: prop,
            ...(getNumber(sc, 'min') !== undefined ? { min: getNumber(sc, 'min') } : {}),
            ...(getNumber(sc, 'max') !== undefined ? { max: getNumber(sc, 'max') } : {}),
          });
        }
      }

      const allowProductivity = getBoolean(protoVal, 'allow_productivity');
      const allowQuality = getBoolean(protoVal, 'allow_quality');
      const autoRecycle = getBoolean(protoVal, 'auto_recycle');

      seenRecipeIds.add(id);
      explicitRecipes.push({
        id,
        name,
        station,
        craftingCategory: primaryCategory,
        ...(categories.length > 1 ? { craftingCategories: categories } : {}),
        group,
        ingredients,
        ...(fluidIngredients.length > 0 ? { fluidIngredients } : {}),
        result,
        resultCount,
        ...(solidResults.length > 1 || solidResults.some((sr) => sr.probability !== undefined)
          ? { solidResults }
          : {}),
        ...(fluidResults.length > 0 ? { fluidResults } : {}),
        craftTimeSec: +energyRequired.toFixed(2),
        unlockedByDefault,
        requiredTechId,
        pocketCraftable,
        status,
        ...(allowProductivity !== undefined ? { allowProductivity } : {}),
        ...(allowQuality !== undefined ? { allowQuality } : {}),
        ...(autoRecycle !== undefined ? { autoRecycle } : {}),
        ...(surfaceConditions.length > 0 ? { surfaceConditions } : {}),
      });
    }
  }

  // 9. Dynamically synthesize barrel & recycler recipes when full canonical packs are loaded
  const synthesizedRecipes: CapytorioRecipeSpec[] = [];
  if (synthesizeExtras && !isCustomOverride) {
    if (Object.keys(fluids).length > 0) {
      synthesizedRecipes.push(...synthesizeBarrelPrototypes(fluids, items, seenRecipeIds));
    }
    if (explicitRecipes.length > 0 && Object.keys(items).length > 0) {
      synthesizedRecipes.push(...synthesizeRecyclerRecipes(items, explicitRecipes, seenRecipeIds));
    }
  }

  const allRecipes = [...explicitRecipes, ...synthesizedRecipes];
  const liveRecipes = isCustomOverride
    ? explicitRecipes
    : [
        ...explicitRecipes.filter((r) => r.status !== 'upcoming'),
        ...synthesizedRecipes.filter((r) => r.status === 'live'),
      ];
  const liveTechs = isCustomOverride
    ? allTechs
    : allTechs.filter((t) => t.status !== 'upcoming');

  return {
    recipes: liveRecipes,
    allRecipes,
    synthesizedRecipes,
    techs: liveTechs,
    allTechs,
    items,
    fluids,
    entities,
    planets,
    qualities,
    sausageDogs,
  };
}

export function parseCapytorioLuaCatalog(
  recipeLuaSource: string,
  technologyLuaSource: string
): ParsedCapytorioLuaCatalog {
  return parseCapytorioLuaPackBundle(
    {
      recipesBaseLua: recipeLuaSource,
      technologiesBaseLua: technologyLuaSource,
    },
    { isCustomOverride: true, synthesizeExtras: false }
  );
}
