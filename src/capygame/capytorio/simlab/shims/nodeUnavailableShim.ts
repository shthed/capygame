/**
 * Browser shim for Node-only built-ins (`node:fs`, `node:path`, `node:zlib`)
 * imported by a small number of source-audit cases inside Capytorio `*.test.ts` files.
 *
 * Pure path string helpers work safely at module evaluation time, while filesystem
 * and synchronous zlib calls throw `SimLabNodeOnlySkipError` so the Sim Lab runner
 * cleanly marks those isolated CI/source-audit cases as skipped in the browser.
 */

export class SimLabNodeOnlySkipError extends Error {
  public readonly isSimLabNodeOnlySkip = true;
  public readonly api: string;

  constructor(api: string, reason?: string) {
    super(reason ?? `Skipped in browser Sim Lab (requires Node.js ${api})`);
    this.name = 'SimLabNodeOnlySkipError';
    this.api = api;
  }
}

export function isSimLabNodeOnlySkipError(err: unknown): err is SimLabNodeOnlySkipError {
  return (
    err instanceof SimLabNodeOnlySkipError ||
    (typeof err === 'object' &&
      err !== null &&
      (err as { isSimLabNodeOnlySkip?: unknown }).isSimLabNodeOnlySkip === true)
  );
}

/**
 * Ensures `globalThis.process` exists safely in browser contexts for tests that
 * read `process.env.CAPY_TUTORIAL_SEED` or `process.cwd()`.
 */
export function ensureBrowserProcessShim(envOverrides?: Record<string, string | undefined>): void {
  const g = globalThis as unknown as {
    process?: {
      env: Record<string, string | undefined>;
      cwd: () => string;
      versions?: Record<string, string>;
      platform?: string;
    };
  };
  if (!g.process) {
    g.process = {
      env: {},
      cwd: () => '/simlab-browser',
      versions: {},
      platform: 'browser',
    };
  } else {
    if (!g.process.env) g.process.env = {};
    if (typeof g.process.cwd !== 'function') {
      g.process.cwd = () => '/simlab-browser';
    }
  }
  if (envOverrides) {
    for (const [k, v] of Object.entries(envOverrides)) {
      if (v === undefined) {
        delete g.process.env[k];
      } else {
        g.process.env[k] = v;
      }
    }
  }

  // Provide a lightweight browser `Buffer` polyfill for Blueprint & MapExchange tests
  const gBuf = globalThis as unknown as { Buffer?: unknown };
  if (typeof gBuf.Buffer === 'undefined') {
    class SimLabBuffer extends Uint8Array {
      override toString(encoding: string = 'utf8'): string {
        const enc = encoding.toLowerCase();
        if (enc === 'base64') {
          let bin = '';
          for (let i = 0; i < this.length; i++) {
            bin += String.fromCharCode(this[i]);
          }
          return typeof btoa === 'function' ? btoa(bin) : bin;
        }
        if (enc === 'hex') {
          let out = '';
          for (let i = 0; i < this.length; i++) {
            out += this[i].toString(16).padStart(2, '0');
          }
          return out;
        }
        return new TextDecoder().decode(this);
      }

      writeUInt16LE(value: number, offset = 0): number {
        const v = value >>> 0;
        this[offset] = v & 0xff;
        this[offset + 1] = (v >>> 8) & 0xff;
        return offset + 2;
      }

      writeUInt32LE(value: number, offset = 0): number {
        const v = value >>> 0;
        this[offset] = v & 0xff;
        this[offset + 1] = (v >>> 8) & 0xff;
        this[offset + 2] = (v >>> 16) & 0xff;
        this[offset + 3] = (v >>> 24) & 0xff;
        return offset + 4;
      }

      readUInt16LE(offset = 0): number {
        return (this[offset] | (this[offset + 1] << 8)) >>> 0;
      }

      readUInt32LE(offset = 0): number {
        return (
          (this[offset] |
            (this[offset + 1] << 8) |
            (this[offset + 2] << 16) |
            (this[offset + 3] << 24)) >>>
          0
        );
      }

      writeUInt8(value: number, offset = 0): number {
        this[offset] = value & 0xff;
        return offset + 1;
      }

      readUInt8(offset = 0): number {
        return this[offset];
      }

      writeInt8(value: number, offset = 0): number {
        new DataView(this.buffer, this.byteOffset, this.byteLength).setInt8(offset, value);
        return offset + 1;
      }

      readInt8(offset = 0): number {
        return new DataView(this.buffer, this.byteOffset, this.byteLength).getInt8(offset);
      }

      writeInt16LE(value: number, offset = 0): number {
        new DataView(this.buffer, this.byteOffset, this.byteLength).setInt16(offset, value, true);
        return offset + 2;
      }

      readInt16LE(offset = 0): number {
        return new DataView(this.buffer, this.byteOffset, this.byteLength).getInt16(offset, true);
      }

      writeInt32LE(value: number, offset = 0): number {
        new DataView(this.buffer, this.byteOffset, this.byteLength).setInt32(offset, value, true);
        return offset + 4;
      }

      readInt32LE(offset = 0): number {
        return new DataView(this.buffer, this.byteOffset, this.byteLength).getInt32(offset, true);
      }

      writeFloatLE(value: number, offset = 0): number {
        new DataView(this.buffer, this.byteOffset, this.byteLength).setFloat32(offset, value, true);
        return offset + 4;
      }

      readFloatLE(offset = 0): number {
        return new DataView(this.buffer, this.byteOffset, this.byteLength).getFloat32(offset, true);
      }

      writeDoubleLE(value: number, offset = 0): number {
        new DataView(this.buffer, this.byteOffset, this.byteLength).setFloat64(offset, value, true);
        return offset + 8;
      }

      readDoubleLE(offset = 0): number {
        return new DataView(this.buffer, this.byteOffset, this.byteLength).getFloat64(offset, true);
      }

      static fromInput(input: unknown, encoding: string = 'utf8'): SimLabBuffer {
        if (typeof input === 'string') {
          const enc = encoding.toLowerCase();
          if (enc === 'base64') {
            const bin = typeof atob === 'function' ? atob(input) : '';
            const out = new SimLabBuffer(bin.length);
            for (let i = 0; i < bin.length; i++) {
              out[i] = bin.charCodeAt(i) & 0xff;
            }
            return out;
          }
          if (enc === 'hex') {
            const clean = input.replace(/[^0-9a-f]/gi, '');
            const out = new SimLabBuffer(Math.floor(clean.length / 2));
            for (let i = 0; i < out.length; i++) {
              out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) & 0xff;
            }
            return out;
          }
          const encoded = new TextEncoder().encode(input);
          const out = new SimLabBuffer(encoded.length);
          out.set(encoded);
          return out;
        }
        if (input instanceof ArrayBuffer) {
          const view = new Uint8Array(input);
          const out = new SimLabBuffer(view.length);
          out.set(view);
          return out;
        }
        if (ArrayBuffer.isView(input)) {
          const view = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
          const out = new SimLabBuffer(view.length);
          out.set(view);
          return out;
        }
        if (Array.isArray(input)) {
          const out = new SimLabBuffer(input.length);
          for (let i = 0; i < input.length; i++) {
            out[i] = Number(input[i]) & 0xff;
          }
          return out;
        }
        return new SimLabBuffer(0);
      }

      static alloc(size: number, fill = 0): SimLabBuffer {
        const out = new SimLabBuffer(Math.max(0, size | 0));
        if (fill) out.fill(fill & 0xff);
        return out;
      }

      static concat(list: readonly Uint8Array[]): SimLabBuffer {
        let total = 0;
        for (let i = 0; i < list.length; i++) total += list[i].length;
        const out = new SimLabBuffer(total);
        let off = 0;
        for (let i = 0; i < list.length; i++) {
          out.set(list[i], off);
          off += list[i].length;
        }
        return out;
      }

      static isBuffer(obj: unknown): boolean {
        return obj instanceof SimLabBuffer;
      }
    }
    const BufferCtor = Object.assign(SimLabBuffer, {
      from: SimLabBuffer.fromInput,
    });
    gBuf.Buffer = BufferCtor;
  }
}

function throwNodeOnly(api: string): never {
  throw new SimLabNodeOnlySkipError(api);
}

// --- Safe string-only `node:path` helpers (never fail at module top level) ---
function normalizeSlashes(p: string): string {
  return p.replace(/\\/g, '/').replace(/\/+/g, '/');
}

export function join(...parts: string[]): string {
  const filtered = parts.filter((p) => typeof p === 'string' && p.length > 0);
  if (filtered.length === 0) return '.';
  return normalizeSlashes(filtered.join('/'));
}

export function resolve(...parts: string[]): string {
  let acc = '';
  for (const raw of parts) {
    if (typeof raw !== 'string' || raw.length === 0) continue;
    const part = normalizeSlashes(raw);
    if (part.startsWith('/')) {
      acc = part;
    } else {
      acc = acc ? `${acc}/${part}` : part;
    }
  }
  if (!acc) return '/simlab-browser';
  const isAbs = acc.startsWith('/');
  const out: string[] = [];
  for (const seg of acc.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      out.pop();
    } else {
      out.push(seg);
    }
  }
  return `${isAbs ? '/' : ''}${out.join('/')}`;
}

export function dirname(p: string): string {
  const norm = normalizeSlashes(p).replace(/\/$/, '');
  const idx = norm.lastIndexOf('/');
  if (idx < 0) return '.';
  return idx === 0 ? '/' : norm.slice(0, idx);
}

export function basename(p: string, ext?: string): string {
  const norm = normalizeSlashes(p).replace(/\/$/, '');
  const idx = norm.lastIndexOf('/');
  const base = idx < 0 ? norm : norm.slice(idx + 1);
  if (ext && base.endsWith(ext)) {
    return base.slice(0, base.length - ext.length);
  }
  return base;
}

export function extname(p: string): string {
  const base = basename(p);
  const idx = base.lastIndexOf('.');
  return idx > 0 ? base.slice(idx) : '';
}

export function relative(from: string, to: string): string {
  return normalizeSlashes(to).replace(normalizeSlashes(from), '').replace(/^\/+/, '');
}

export const sep = '/';
export const posix = { join, resolve, dirname, basename, extname, relative, sep };

// --- `node:fs` stubs (skip cleanly inside isolated CI/source-audit tests) ---
export function readFileSync(_p: unknown, _enc?: unknown): never {
  return throwNodeOnly('node:fs.readFileSync');
}
export function existsSync(_p: unknown): never {
  return throwNodeOnly('node:fs.existsSync');
}
export function readdirSync(_p: unknown): never {
  return throwNodeOnly('node:fs.readdirSync');
}
export function statSync(_p: unknown): never {
  return throwNodeOnly('node:fs.statSync');
}
export function writeFileSync(_p: unknown, _data?: unknown): never {
  return throwNodeOnly('node:fs.writeFileSync');
}
export function mkdirSync(_p: unknown, _opts?: unknown): never {
  return throwNodeOnly('node:fs.mkdirSync');
}
export function rmSync(_p: unknown, _opts?: unknown): never {
  return throwNodeOnly('node:fs.rmSync');
}
export function unlinkSync(_p: unknown): never {
  return throwNodeOnly('node:fs.unlinkSync');
}
export function mkdtempSync(_p: unknown): never {
  return throwNodeOnly('node:fs.mkdtempSync');
}
export const promises = {
  readFile: async () => throwNodeOnly('node:fs.promises.readFile'),
  writeFile: async () => throwNodeOnly('node:fs.promises.writeFile'),
  readdir: async () => throwNodeOnly('node:fs.promises.readdir'),
  stat: async () => throwNodeOnly('node:fs.promises.stat'),
};

// --- `node:zlib` synchronous stubs ---
export function deflateSync(_buf: unknown): never {
  return throwNodeOnly('node:zlib.deflateSync');
}
export function inflateSync(_buf: unknown, _opts?: unknown): never {
  return throwNodeOnly('node:zlib.inflateSync');
}
export function gzipSync(_buf: unknown): never {
  return throwNodeOnly('node:zlib.gzipSync');
}
export function gunzipSync(_buf: unknown): never {
  return throwNodeOnly('node:zlib.gunzipSync');
}

const defaultExport = {
  join,
  resolve,
  dirname,
  basename,
  extname,
  relative,
  sep,
  posix,
  readFileSync,
  existsSync,
  readdirSync,
  statSync,
  writeFileSync,
  mkdirSync,
  rmSync,
  unlinkSync,
  mkdtempSync,
  promises,
  deflateSync,
  inflateSync,
  gzipSync,
  gunzipSync,
};

export default defaultExport;
