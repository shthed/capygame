/**
 * Pure IndexedDB v2 per-surface manifest and content-addressed gzip blob helpers shared
 * between `factorySave.worker.ts` and `FactoryIndexedDbStore.ts`.
 *
 * Strictly zero Three.js or `feature-capytorio-*` imports.
 */

import {
  measureUtf8ByteLength,
  type FactoryIdbBlobKind,
  type FactoryIdbCompressedBlobRecord,
  type FactoryIdbManifestRecord,
} from './FactoryIdbConstants';
import {
  compressUtf8Gzip,
  decompressUtf8Gzip,
  hashUtf8Content,
} from './SaveCompressionCodec';

export interface ExtractedEnvelopeParts {
  format: 'capytorio-save-envelope';
  schemaVersion: number;
  meta: unknown;
  universe: unknown;
  player: unknown;
  surfaces: Record<string, unknown>;
  spacePlatforms?: unknown;
}

export interface CachedSurfaceBlobMeta {
  hash: string;
  bytes: number;
  rawBytes: number;
}

export interface StagedManifestPlan {
  manifest: FactoryIdbManifestRecord;
  newBlobs: FactoryIdbCompressedBlobRecord[];
  surfaceBlobs: Record<string, CachedSurfaceBlobMeta>;
}

export function extractEnvelopeParts(snapshot: unknown): ExtractedEnvelopeParts | null {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
    return null;
  }
  const obj = snapshot as Record<string, unknown>;
  if (
    obj.format !== 'capytorio-save-envelope' ||
    typeof obj.schemaVersion !== 'number' ||
    !obj.player ||
    typeof obj.player !== 'object' ||
    !obj.surfaces ||
    typeof obj.surfaces !== 'object' ||
    Array.isArray(obj.surfaces)
  ) {
    return null;
  }
  return {
    format: 'capytorio-save-envelope',
    schemaVersion: obj.schemaVersion,
    meta: obj.meta,
    universe: obj.universe,
    player: obj.player,
    surfaces: obj.surfaces as Record<string, unknown>,
    ...(obj.spacePlatforms !== undefined ? { spacePlatforms: obj.spacePlatforms } : {}),
  };
}

export async function buildCompressedBlobRecord(
  kind: FactoryIdbBlobKind,
  jsonText: string,
  updatedAtMs: number,
  precomputed?: { hash: string; rawBytes: number }
): Promise<FactoryIdbCompressedBlobRecord> {
  const rawBytes = precomputed?.rawBytes ?? measureUtf8ByteLength(jsonText);
  const hash = precomputed?.hash ?? (await hashUtf8Content(jsonText));
  const compressed = await compressUtf8Gzip(jsonText);
  if (compressed && compressed.bytes.byteLength < rawBytes) {
    return {
      hash,
      kind,
      encoding: 'gzip-json',
      compressedBytes: compressed.bytes,
      bytes: compressed.bytes.byteLength,
      rawBytes,
      updatedAtMs,
    };
  }
  return {
    hash,
    kind,
    encoding: 'utf8-json',
    jsonText,
    bytes: rawBytes,
    rawBytes,
    updatedAtMs,
  };
}

export async function decodeBlobRecordToJsonObject(
  blob: FactoryIdbCompressedBlobRecord | null | undefined
): Promise<unknown> {
  if (!blob) return null;
  let jsonText: string | null = null;
  if (blob.encoding === 'gzip-json' && blob.compressedBytes instanceof Uint8Array) {
    jsonText = await decompressUtf8Gzip(blob.compressedBytes);
  } else if (
    blob.encoding === 'gzip-json' &&
    blob.compressedBytes &&
    typeof (blob.compressedBytes as unknown as ArrayBuffer).byteLength === 'number'
  ) {
    jsonText = await decompressUtf8Gzip(
      new Uint8Array(blob.compressedBytes as unknown as ArrayBuffer)
    );
  } else if (typeof blob.jsonText === 'string') {
    jsonText = blob.jsonText;
  }
  if (jsonText === null) return null;
  return JSON.parse(jsonText);
}

export async function buildManifestStagePlan(options: {
  rev: number;
  tabId: string;
  updatedAtMs: number;
  machineCount: number;
  parts: {
    format: 'capytorio-save-envelope';
    schemaVersion: number;
    meta: unknown;
    universe: unknown;
    player: unknown;
    changedSurfaces: Record<string, unknown>;
    unchangedSurfaceIds?: string[];
    spacePlatforms?: unknown;
  };
  cachedSurfaces?: ReadonlyMap<string, CachedSurfaceBlobMeta>;
  hasExistingBlob?: (hash: string) => Promise<boolean>;
  existingBlobMeta?: (hash: string) => Promise<{ bytes: number; rawBytes: number } | null>;
}): Promise<StagedManifestPlan | null> {
  const {
    rev,
    tabId,
    updatedAtMs,
    machineCount,
    parts,
    cachedSurfaces,
    hasExistingBlob,
    existingBlobMeta,
  } = options;

  const newBlobsByHash = new Map<string, FactoryIdbCompressedBlobRecord>();
  const referencedUniqueBlobs = new Map<string, { bytes: number; rawBytes: number }>();

  const stageJsonPart = async (
    kind: FactoryIdbBlobKind,
    value: unknown
  ): Promise<{ hash: string; bytes: number; rawBytes: number }> => {
    const jsonText = JSON.stringify(value);
    const rawBytes = measureUtf8ByteLength(jsonText);
    const hash = await hashUtf8Content(jsonText);

    const alreadyQueued = newBlobsByHash.get(hash);
    if (alreadyQueued) {
      referencedUniqueBlobs.set(hash, {
        bytes: alreadyQueued.bytes,
        rawBytes: alreadyQueued.rawBytes,
      });
      return { hash, bytes: alreadyQueued.bytes, rawBytes: alreadyQueued.rawBytes };
    }

    if (existingBlobMeta) {
      const existing = await existingBlobMeta(hash);
      if (existing) {
        referencedUniqueBlobs.set(hash, existing);
        return { hash, bytes: existing.bytes, rawBytes: existing.rawBytes };
      }
    } else if (hasExistingBlob && (await hasExistingBlob(hash))) {
      // Caller confirmed blob exists but did not provide exact compressed bytes; rebuild
      // metadata only if needed. In practice worker/store pass existingBlobMeta.
    }

    const blob = await buildCompressedBlobRecord(kind, jsonText, updatedAtMs, { hash, rawBytes });
    newBlobsByHash.set(blob.hash, blob);
    referencedUniqueBlobs.set(blob.hash, { bytes: blob.bytes, rawBytes: blob.rawBytes });
    return { hash: blob.hash, bytes: blob.bytes, rawBytes: blob.rawBytes };
  };

  const playerStaged = await stageJsonPart('player', parts.player);

  const surfaceBlobHashes: Record<string, string> = {};
  const surfaceBlobsOut: Record<string, CachedSurfaceBlobMeta> = {};

  if (Array.isArray(parts.unchangedSurfaceIds)) {
    for (let i = 0; i < parts.unchangedSurfaceIds.length; i++) {
      const sid = parts.unchangedSurfaceIds[i];
      const cached = cachedSurfaces?.get(sid);
      if (!cached) {
        return null;
      }
      if (existingBlobMeta) {
        const verified = await existingBlobMeta(cached.hash);
        if (!verified) {
          return null;
        }
        surfaceBlobHashes[sid] = cached.hash;
        surfaceBlobsOut[sid] = {
          hash: cached.hash,
          bytes: verified.bytes,
          rawBytes: verified.rawBytes,
        };
        referencedUniqueBlobs.set(cached.hash, verified);
      } else {
        surfaceBlobHashes[sid] = cached.hash;
        surfaceBlobsOut[sid] = cached;
        referencedUniqueBlobs.set(cached.hash, {
          bytes: cached.bytes,
          rawBytes: cached.rawBytes,
        });
      }
    }
  }

  const changedSurfaceIds = Object.keys(parts.changedSurfaces);
  for (let i = 0; i < changedSurfaceIds.length; i++) {
    const sid = changedSurfaceIds[i];
    const staged = await stageJsonPart('surface', parts.changedSurfaces[sid]);
    surfaceBlobHashes[sid] = staged.hash;
    surfaceBlobsOut[sid] = staged;
  }

  let spacePlatformsBlobHash: string | undefined;
  if (parts.spacePlatforms !== undefined) {
    const stagedPlatforms = await stageJsonPart('spacePlatforms', parts.spacePlatforms);
    spacePlatformsBlobHash = stagedPlatforms.hash;
  }

  const shellOverheadRawBytes = measureUtf8ByteLength(
    JSON.stringify({
      format: parts.format,
      schemaVersion: parts.schemaVersion,
      meta: parts.meta,
      universe: parts.universe,
    })
  );

  let totalCompressedBlobBytes = 0;
  let totalRawBlobBytes = 0;
  for (const entry of referencedUniqueBlobs.values()) {
    totalCompressedBlobBytes += entry.bytes;
    totalRawBlobBytes += entry.rawBytes;
  }

  const manifestDraft: FactoryIdbManifestRecord = {
    rev,
    tabId,
    updatedAtMs,
    machineCount,
    bytes: 0,
    rawBytes: totalRawBlobBytes + shellOverheadRawBytes,
    format: parts.format,
    schemaVersion: parts.schemaVersion,
    meta: parts.meta,
    universe: parts.universe,
    playerBlobHash: playerStaged.hash,
    surfaceBlobHashes,
    ...(spacePlatformsBlobHash ? { spacePlatformsBlobHash } : {}),
  };

  const manifestOverheadBytes = measureUtf8ByteLength(JSON.stringify(manifestDraft));
  manifestDraft.bytes = totalCompressedBlobBytes + manifestOverheadBytes;

  return {
    manifest: manifestDraft,
    newBlobs: Array.from(newBlobsByHash.values()),
    surfaceBlobs: surfaceBlobsOut,
  };
}

export async function assembleEnvelopeFromManifest(
  manifest: FactoryIdbManifestRecord,
  loadBlob: (hash: string) => Promise<FactoryIdbCompressedBlobRecord | null>
): Promise<Record<string, unknown> | null> {
  const surfaceIds = Object.keys(manifest.surfaceBlobHashes ?? {});
  const hashesToFetch = new Set<string>([manifest.playerBlobHash]);
  for (let i = 0; i < surfaceIds.length; i++) {
    hashesToFetch.add(manifest.surfaceBlobHashes[surfaceIds[i]]);
  }
  if (manifest.spacePlatformsBlobHash) {
    hashesToFetch.add(manifest.spacePlatformsBlobHash);
  }

  const hashList = Array.from(hashesToFetch);
  const fetchedBlobs = await Promise.all(hashList.map((h) => loadBlob(h)));
  const decodedByHash = new Map<string, unknown>();

  await Promise.all(
    hashList.map(async (hash, idx) => {
      const rec = fetchedBlobs[idx];
      if (!rec) return;
      try {
        const parsed = await decodeBlobRecordToJsonObject(rec);
        if (parsed !== null && parsed !== undefined) {
          decodedByHash.set(hash, parsed);
        }
      } catch {
        // Leave missing so assembly cleanly rejects corrupted records
      }
    })
  );

  const player = decodedByHash.get(manifest.playerBlobHash);
  if (!player || typeof player !== 'object') {
    return null;
  }

  const surfaces: Record<string, unknown> = {};
  for (let i = 0; i < surfaceIds.length; i++) {
    const sid = surfaceIds[i];
    const hash = manifest.surfaceBlobHashes[sid];
    const surfaceObj = decodedByHash.get(hash);
    if (!surfaceObj || typeof surfaceObj !== 'object') {
      return null;
    }
    surfaces[sid] = surfaceObj;
  }

  let spacePlatforms: unknown;
  if (manifest.spacePlatformsBlobHash) {
    spacePlatforms = decodedByHash.get(manifest.spacePlatformsBlobHash);
    if (spacePlatforms === undefined) {
      return null;
    }
  }

  return {
    format: manifest.format,
    schemaVersion: manifest.schemaVersion,
    meta: manifest.meta,
    universe: manifest.universe,
    player,
    surfaces,
    ...(spacePlatforms !== undefined ? { spacePlatforms } : {}),
  };
}

export function collectManifestBlobHashes(manifest: FactoryIdbManifestRecord): string[] {
  const out: string[] = [];
  if (typeof manifest.playerBlobHash === 'string' && manifest.playerBlobHash) {
    out.push(manifest.playerBlobHash);
  }
  if (manifest.surfaceBlobHashes && typeof manifest.surfaceBlobHashes === 'object') {
    for (const hash of Object.values(manifest.surfaceBlobHashes)) {
      if (typeof hash === 'string' && hash) {
        out.push(hash);
      }
    }
  }
  if (typeof manifest.spacePlatformsBlobHash === 'string' && manifest.spacePlatformsBlobHash) {
    out.push(manifest.spacePlatformsBlobHash);
  }
  return out;
}
