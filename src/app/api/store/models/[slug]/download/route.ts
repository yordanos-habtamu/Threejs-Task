import { NextResponse } from 'next/server';
import { eq, sql } from 'drizzle-orm';
import { db, storeModels } from '@/db';

export async function POST(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const [updated] = await db
    .update(storeModels)
    .set({ downloadsCount: sql`${storeModels.downloadsCount} + 1` })
    .where(eq(storeModels.slug, slug))
    .returning({
      glbBlobHash: storeModels.glbBlobHash,
      downloadsCount: storeModels.downloadsCount,
      title: storeModels.title,
    });

  if (!updated) {
    return NextResponse.json({ error: 'Model not found.' }, { status: 404 });
  }

  return NextResponse.json({
    blobUrl: `/api/blobs/${updated.glbBlobHash}`,
    downloadsCount: updated.downloadsCount,
    filename: `${updated.title.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'model'}.glb`,
  });
}
