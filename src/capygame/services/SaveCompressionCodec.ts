/**
 * Zero-dependency browser-native gzip compression, decompression, content hashing,
 * and chunked base64 codec for CapyGame browser storage, Cloud Sync, and `.json.gz` exports.
 *
 * Strictly zero Three.js, React, or `feature-capytorio-*` imports so cold-boot chunks
 * and `factorySave.worker.ts` stay lightweight and isolated.
 */

export const DEFAULT_MAX_DECOMPRESSED_SAVE_BYTES = 128 * 1024 * 1024; // 128 MiB zip-bomb safety cap

const sharedUtf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
const sharedUtf8Decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;

export function isGzipBytes(bytes: Uint8Array | null | undefined): boolean {
  return Boolean(bytes && bytes.byteLength >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b);
}

export function encodeUtf8Bytes(text: string): Uint8Array {
  if (sharedUtf8Encoder) {
    return sharedUtf8Encoder.encode(text);
  }
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(text, 'utf8');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const out: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let code = text.charCodeAt(i);
    if (code < 0x80) {
      out.push(code);
    } else if (code < 0x800) {
      out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        const cp = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        out.push(
          0xf0 | (cp >> 18),
          0x80 | ((cp >> 12) & 0x3f),
          0x80 | ((cp >> 6) & 0x3f),
          0x80 | (cp & 0x3f)
        );
        i++;
      } else {
        out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
      }
    } else {
      out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return new Uint8Array(out);
}

export function decodeUtf8Bytes(bytes: Uint8Array): string {
  if (sharedUtf8Decoder) {
    return sharedUtf8Decoder.decode(bytes);
  }
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('utf8');
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

async function runWebCompressionStream(
  input: Uint8Array,
  stream: CompressionStream | DecompressionStream,
  maxOutputBytes?: number
): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();

  // Write and read concurrently so large payloads never deadlock on stream backpressure.
  const writePromise = (async () => {
    try {
      await writer.write(input as unknown as BufferSource);
      await writer.close();
    } catch {
      // Errors surface via the readable side or are handled when awaiting writePromise.
    }
  })();

  const chunks: Uint8Array[] = [];
  let totalLen = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        totalLen += value.byteLength;
        if (typeof maxOutputBytes === 'number' && totalLen > maxOutputBytes) {
          try {
            await reader.cancel();
          } catch {
            // Ignore cancel errors
          }
          try {
            await writer.abort();
          } catch {
            // Ignore abort errors
          }
          throw new Error(
            `Decompressed save payload exceeds safety limit (${maxOutputBytes} bytes).`
          );
        }
        chunks.push(value);
      }
    }
  } finally {
    await writePromise;
  }

  if (chunks.length === 1) {
    return chunks[0];
  }
  const merged = new Uint8Array(totalLen);
  let offset = 0;
  for (let i = 0; i < chunks.length; i++) {
    merged.set(chunks[i], offset);
    offset += chunks[i].byteLength;
  }
  return merged;
}

function isNodeRuntime(): boolean {
  return (
    typeof process !== 'undefined' &&
    typeof process.versions === 'object' &&
    typeof process.versions.node === 'string'
  );
}

export async function compressUtf8Gzip(
  text: string
): Promise<{ bytes: Uint8Array; rawBytes: number } | null> {
  const utf8 = encodeUtf8Bytes(text);
  const rawBytes = utf8.byteLength;

  if (typeof CompressionStream !== 'undefined') {
    try {
      const compressed = await runWebCompressionStream(utf8, new CompressionStream('gzip'));
      return { bytes: compressed, rawBytes };
    } catch {
      // Fall through to Node fallback or uncompressed fallback
    }
  }

  if (isNodeRuntime()) {
    try {
      const zlibModName = 'node:' + 'zlib';
      const zlib = (await import(/* @vite-ignore */ zlibModName)) as {
        gzipSync: (buf: Uint8Array) => Uint8Array;
      };
      const out = zlib.gzipSync(utf8);
      return {
        bytes: new Uint8Array(out.buffer, out.byteOffset, out.byteLength),
        rawBytes,
      };
    } catch {
      return null;
    }
  }

  return null;
}

export async function decompressUtf8Gzip(
  bytes: Uint8Array,
  maxOutputBytes: number = DEFAULT_MAX_DECOMPRESSED_SAVE_BYTES
): Promise<string> {
  if (!isGzipBytes(bytes)) {
    throw new Error('Payload is not valid gzip data.');
  }

  if (typeof DecompressionStream !== 'undefined') {
    const inflated = await runWebCompressionStream(
      bytes,
      new DecompressionStream('gzip'),
      maxOutputBytes
    );
    return decodeUtf8Bytes(inflated);
  }

  if (isNodeRuntime()) {
    const zlibModName = 'node:' + 'zlib';
    const zlib = (await import(/* @vite-ignore */ zlibModName)) as {
      gunzipSync: (buf: Uint8Array, opts?: { maxOutputLength?: number }) => Uint8Array;
    };
    const out = zlib.gunzipSync(bytes, { maxOutputLength: maxOutputBytes });
    return decodeUtf8Bytes(new Uint8Array(out.buffer, out.byteOffset, out.byteLength));
  }

  throw new Error('Gzip decompression (DecompressionStream) is unavailable in this environment.');
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function computeFnv128FallbackHash(utf8: Uint8Array): string {
  // Deterministic 128-bit 4-lane non-cryptographic digest used only when WebCrypto
  // `crypto.subtle` is unavailable (e.g. insecure LAN HTTP origin).
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  let h3 = 0x85ebca6b;
  let h4 = 0xc2b2ae35;
  for (let i = 0; i < utf8.byteLength; i++) {
    const b = utf8[i];
    h1 = Math.imul(h1 ^ b, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (b + (i & 0xff)), 0x85ebca6b) >>> 0;
    h3 = Math.imul(h3 ^ (b ^ ((i >>> 8) & 0xff)), 0xc2b2ae35) >>> 0;
    h4 = Math.imul(h4 ^ ((b << 3) ^ (i & 0x7f)), 0x27d4eb2f) >>> 0;
  }
  return `fnv128:${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}${h3.toString(16).padStart(8, '0')}${h4.toString(16).padStart(8, '0')}:${utf8.byteLength}`;
}

export async function hashUtf8Bytes(utf8: Uint8Array): Promise<string> {
  try {
    const subtle = typeof globalThis !== 'undefined' ? globalThis.crypto?.subtle : undefined;
    if (subtle && typeof subtle.digest === 'function') {
      const digest = await subtle.digest('SHA-256', utf8 as unknown as BufferSource);
      return `sha256:${bytesToHex(new Uint8Array(digest))}`;
    }
  } catch {
    // Fall back to deterministic non-cryptographic hash
  }
  return computeFnv128FallbackHash(utf8);
}

export async function hashUtf8Content(text: string): Promise<string> {
  return hashUtf8Bytes(encodeUtf8Bytes(text));
}

const BASE64_CHUNK_SIZE = 0x8000;

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  const parts: string[] = [];
  for (let offset = 0; offset < bytes.byteLength; offset += BASE64_CHUNK_SIZE) {
    const end = Math.min(offset + BASE64_CHUNK_SIZE, bytes.byteLength);
    let chunk = '';
    for (let i = offset; i < end; i++) {
      chunk += String.fromCharCode(bytes[i]);
    }
    parts.push(chunk);
  }
  return btoa(parts.join(''));
}

export function base64ToBytes(b64: string): Uint8Array {
  const cleaned = b64.replace(/\s+/g, '');
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(cleaned, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binary = atob(cleaned);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}
