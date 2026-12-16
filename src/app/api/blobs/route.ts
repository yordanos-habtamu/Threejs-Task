import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { getServerSession } from '@/lib/session';
import { getStorageAdapter } from '@/lib/storage';

const MAX_BLOB_BYTES = 10 * 1024 * 1024; // 10 MB per geometry/thumbnail blob

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const contentType = req.headers.get('content-type') || 'application/octet-stream';
    const format = req.headers.get('x-blob-format') || 'glb';
    const expectedHash = req.headers.get('x-blob-sha256')?.trim().toLowerCase() || null;

    const arrayBuf = await req.arrayBuffer();
    if (arrayBuf.byteLength === 0) {
      return NextResponse.json({ error: 'Empty blob payload.' }, { status: 400 });
    }
    if (arrayBuf.byteLength > MAX_BLOB_BYTES) {
      return NextResponse.json({ error: 'Blob exceeds 10 MB limit.' }, { status: 413 });
    }

    const buffer = Buffer.from(arrayBuf);
    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

    if (expectedHash && expectedHash !== sha256) {
      return NextResponse.json({ error: 'SHA-256 checksum mismatch.' }, { status: 400 });
    }

    const adapter = getStorageAdapter();
    const stored = await adapter.putBlob({
      sha256,
      data: buffer,
      contentType,
      format,
    });

    return NextResponse.json(stored, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Blob upload failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
