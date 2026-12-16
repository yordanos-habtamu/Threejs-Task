import { eq, inArray } from 'drizzle-orm';
import { db, geometryBlobs } from '@/db';

export interface StoredBlob {
  sha256: string;
  contentType: string;
  byteSize: number;
  data: Buffer;
}

export interface StorageAdapter {
  putBlob(params: {
    sha256: string;
    data: Buffer;
    contentType: string;
    format?: string;
  }): Promise<{ sha256: string; byteSize: number; storageKey: string }>;
  getBlob(sha256: string): Promise<StoredBlob | null>;
  hasBlobs(hashes: string[]): Promise<Set<string>>;
}

/**
 * Zero-config Neon Postgres Blob Adapter (default for $0 free-tier launch).
 * Stores content-addressed, SHA-256 deduplicated binary GLB/thumbnail blobs
 * in Neon Postgres so projects and proposals work immediately with zero
 * external storage accounts. Swap STORAGE_PROVIDER=s3_compatible later for
 * Neon Object Storage / R2 / S3 without changing any route handler.
 */
class NeonPostgresBlobAdapter implements StorageAdapter {
  async putBlob({
    sha256,
    data,
    contentType,
    format = 'glb',
  }: {
    sha256: string;
    data: Buffer;
    contentType: string;
    format?: string;
  }) {
    const storageKey = `blobs/${sha256}.${format === 'png' ? 'png' : 'glb'}`;
    const base64Data = data.toString('base64');

    await db
      .insert(geometryBlobs)
      .values({
        sha256,
        storageKey,
        contentType,
        format,
        byteSize: data.byteLength,
        dataBase64: base64Data,
      })
      .onConflictDoNothing({ target: geometryBlobs.sha256 });

    return { sha256, byteSize: data.byteLength, storageKey };
  }

  async getBlob(sha256: string): Promise<StoredBlob | null> {
    const [row] = await db
      .select()
      .from(geometryBlobs)
      .where(eq(geometryBlobs.sha256, sha256))
      .limit(1);

    if (!row || !row.dataBase64) return null;

    return {
      sha256: row.sha256,
      contentType: row.contentType,
      byteSize: row.byteSize,
      data: Buffer.from(row.dataBase64, 'base64'),
    };
  }

  async hasBlobs(hashes: string[]): Promise<Set<string>> {
    const found = new Set<string>();
    if (hashes.length === 0) return found;

    const rows = await db
      .select({ sha256: geometryBlobs.sha256 })
      .from(geometryBlobs)
      .where(inArray(geometryBlobs.sha256, hashes));

    for (const row of rows) {
      found.add(row.sha256);
    }
    return found;
  }
}

let cachedAdapter: StorageAdapter | null = null;

export function getStorageAdapter(): StorageAdapter {
  if (!cachedAdapter) {
    // Future: inspect process.env.STORAGE_PROVIDER ('s3_compatible' | 'vercel_blob' | 'neon_db')
    cachedAdapter = new NeonPostgresBlobAdapter();
  }
  return cachedAdapter;
}
