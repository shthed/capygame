/**
 * Leaf module holding shared IndexedDB constants, record types, and UTF-8 byte-length
 * measurement shared cleanly between main-thread save services and `factorySave.worker.ts`
 * without introducing circular Worker bundling edges.
 */

export const FACTORY_IDB_DB_NAME = 'capy_game_factory_idb_v1';
export const FACTORY_IDB_MANIFEST_STORE_NAME = 'revision_manifests';
export const FACTORY_IDB_BLOB_STORE_NAME = 'compressed_blobs';
export const FACTORY_IDB_DB_VERSION = 2;

export type FactoryIdbBlobKind = 'player' | 'surface' | 'spacePlatforms';
export type FactoryIdbBlobEncoding = 'gzip-json' | 'utf8-json';

export interface FactoryIdbCompressedBlobRecord {
  hash: string;
  kind: FactoryIdbBlobKind;
  encoding: FactoryIdbBlobEncoding;
  compressedBytes?: Uint8Array;
  jsonText?: string;
  bytes: number;
  rawBytes: number;
  updatedAtMs: number;
}

export interface FactoryIdbManifestRecord {
  rev: number;
  tabId: string;
  updatedAtMs: number;
  machineCount: number;
  /** Total on-disk compressed bytes across referenced blobs plus manifest metadata. */
  bytes: number;
  /** Total uncompressed UTF-8 JSON byte length of the full CapytorioSaveEnvelope. */
  rawBytes: number;
  format: 'capytorio-save-envelope';
  schemaVersion: number;
  meta: unknown;
  universe: unknown;
  playerBlobHash: string;
  surfaceBlobHashes: Record<string, string>;
  spacePlatformsBlobHash?: string;
}

const sharedUtf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

/**
 * Returns the exact UTF-8 byte length of a string (falling back to UTF-8 code-point sizing
 * if TextEncoder is unavailable in a minimal runtime).
 */
export function measureUtf8ByteLength(text: string): number {
  if (!text) return 0;
  if (sharedUtf8Encoder) {
    return sharedUtf8Encoder.encode(text).byteLength;
  }
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i++;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}
