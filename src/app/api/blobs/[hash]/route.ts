import { NextResponse } from 'next/server';
import { getStorageAdapter } from '@/lib/storage';

export async function GET(
  _req: Request,
  context: { params: Promise<{ hash: string }> }
) {
  const { hash } = await context.params;
  if (!/^[0-9a-f]{64}$/.test(hash)) {
    return NextResponse.json({ error: 'Invalid blob hash.' }, { status: 400 });
  }

  const adapter = getStorageAdapter();
  const blob = await adapter.getBlob(hash);
  if (!blob) {
    return NextResponse.json({ error: 'Blob not found.' }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(blob.data), {
    status: 200,
    headers: {
      'Content-Type': blob.contentType,
      'Content-Length': String(blob.byteSize),
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}
