import { NextResponse } from 'next/server';
import { and, eq, sql } from 'drizzle-orm';
import { db, storeLikes, storeModels } from '@/db';
import { getServerSession } from '@/lib/session';

export async function POST(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { slug } = await context.params;
  const [model] = await db
    .select({ id: storeModels.id, likesCount: storeModels.likesCount })
    .from(storeModels)
    .where(eq(storeModels.slug, slug))
    .limit(1);

  if (!model) {
    return NextResponse.json({ error: 'Model not found.' }, { status: 404 });
  }

  const [existing] = await db
    .select()
    .from(storeLikes)
    .where(
      and(eq(storeLikes.userId, session.user.id), eq(storeLikes.modelId, model.id))
    )
    .limit(1);

  if (existing) {
    await db
      .delete(storeLikes)
      .where(
        and(eq(storeLikes.userId, session.user.id), eq(storeLikes.modelId, model.id))
      );
    const [updated] = await db
      .update(storeModels)
      .set({ likesCount: sql`GREATEST(0, ${storeModels.likesCount} - 1)` })
      .where(eq(storeModels.id, model.id))
      .returning({ likesCount: storeModels.likesCount });

    return NextResponse.json({ liked: false, likesCount: updated?.likesCount ?? 0 });
  }

  await db.insert(storeLikes).values({
    userId: session.user.id,
    modelId: model.id,
  });

  const [updated] = await db
    .update(storeModels)
    .set({ likesCount: sql`${storeModels.likesCount} + 1` })
    .where(eq(storeModels.id, model.id))
    .returning({ likesCount: storeModels.likesCount });

  return NextResponse.json({ liked: true, likesCount: updated?.likesCount ?? 1 });
}
