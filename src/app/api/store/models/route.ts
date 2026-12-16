import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { and, desc, eq, ilike, or } from 'drizzle-orm';
import { z } from 'zod';
import { db, storeModels, user } from '@/db';
import { getServerSession } from '@/lib/session';

const publishModelSchema = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).optional(),
  category: z
    .enum(['Props', 'Architecture', 'Characters', 'Mechanical', 'Sci-Fi', '3D Print', 'Other'])
    .default('Props'),
  tags: z.array(z.string().trim().min(1).max(32)).max(10).default([]),
  license: z.enum(['CC0', 'CC-BY']).default('CC0'),
  visibility: z.enum(['public', 'unlisted']).default('public'),
  glbBlobHash: z.string().regex(/^[0-9a-f]{64}$/),
  thumbnailHash: z.string().regex(/^[0-9a-f]{64}$/).nullable().optional(),
  sourceProjectId: z.string().uuid().nullable().optional(),
  sceneManifest: z.record(z.unknown()).optional(),
  meshStats: z
    .object({
      triangles: z.number().int().min(0).default(0),
      vertices: z.number().int().min(0).default(0),
      objectCount: z.number().int().min(0).default(0),
    })
    .default({ triangles: 0, vertices: 0, objectCount: 0 }),
});

function makeSlug(title: string): string {
  const base =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'model';
  return `${base}-${crypto.randomBytes(3).toString('hex')}`;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = url.searchParams.get('q')?.trim() || '';
  const category = url.searchParams.get('category')?.trim() || '';
  const sort = url.searchParams.get('sort') || 'newest';
  const limit = Math.min(Number(url.searchParams.get('limit') || 36), 60);

  const conditions = [eq(storeModels.visibility, 'public')];
  if (category && category !== 'All') {
    conditions.push(eq(storeModels.category, category));
  }
  if (q) {
    const pattern = `%${q}%`;
    const searchCond = or(
      ilike(storeModels.title, pattern),
      ilike(storeModels.description, pattern)
    );
    if (searchCond) conditions.push(searchCond);
  }

  const orderBy =
    sort === 'trending'
      ? [desc(storeModels.likesCount), desc(storeModels.downloadsCount)]
      : sort === 'remixes'
        ? [desc(storeModels.remixCount), desc(storeModels.createdAt)]
        : sort === 'downloads'
          ? [desc(storeModels.downloadsCount), desc(storeModels.createdAt)]
          : [desc(storeModels.createdAt)];

  const rows = await db
    .select({
      id: storeModels.id,
      slug: storeModels.slug,
      title: storeModels.title,
      description: storeModels.description,
      category: storeModels.category,
      tags: storeModels.tags,
      license: storeModels.license,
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
    .where(and(...conditions))
    .orderBy(...orderBy)
    .limit(limit);

  return NextResponse.json({ models: rows });
}

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const raw = await req.json();
    const parsed = publishModelSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid publish payload.' },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const slug = makeSlug(d.title);

    const [created] = await db
      .insert(storeModels)
      .values({
        authorId: session.user.id,
        sourceProjectId: d.sourceProjectId ?? null,
        slug,
        title: d.title,
        description: d.description || '',
        category: d.category,
        tags: d.tags,
        license: d.license,
        visibility: d.visibility,
        glbBlobHash: d.glbBlobHash,
        thumbnailHash: d.thumbnailHash ?? null,
        sceneManifest: d.sceneManifest ?? null,
        meshStats: d.meshStats,
      })
      .returning();

    return NextResponse.json({ model: created }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to publish model.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
