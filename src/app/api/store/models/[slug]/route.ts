import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db, storeLikes, storeModels, user } from '@/db';
import { getServerSession } from '@/lib/session';

export async function GET(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const session = await getServerSession();

  const [row] = await db
    .select({
      id: storeModels.id,
      slug: storeModels.slug,
      title: storeModels.title,
      description: storeModels.description,
      category: storeModels.category,
      tags: storeModels.tags,
      license: storeModels.license,
      visibility: storeModels.visibility,
      glbBlobHash: storeModels.glbBlobHash,
      thumbnailHash: storeModels.thumbnailHash,
      meshStats: storeModels.meshStats,
      likesCount: storeModels.likesCount,
      downloadsCount: storeModels.downloadsCount,
      remixCount: storeModels.remixCount,
      createdAt: storeModels.createdAt,
      authorId: user.id,
      authorName: user.name,
    })
    .from(storeModels)
    .innerJoin(user, eq(storeModels.authorId, user.id))
    .where(eq(storeModels.slug, slug))
    .limit(1);

  if (!row) {
    return NextResponse.json({ error: 'Model not found.' }, { status: 404 });
  }

  let likedByMe = false;
  if (session?.user) {
    const [like] = await db
      .select()
      .from(storeLikes)
      .where(
        and(eq(storeLikes.userId, session.user.id), eq(storeLikes.modelId, row.id))
      )
      .limit(1);
    likedByMe = Boolean(like);
  }

  return NextResponse.json({ model: row, likedByMe });
}
