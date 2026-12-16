import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { and, eq } from 'drizzle-orm';
import { db, storeLikes, storeModels, user } from '@/db';
import { getServerSession } from '@/lib/session';
import { getSiteUrl } from '@/lib/site';
import {
  StoreModelDetailClient,
  type StoreModelDetail,
} from '@/components/store/StoreModelDetailClient';

async function fetchModelBySlug(slug: string): Promise<StoreModelDetail | null> {
  const [row] = await db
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
      authorName: user.name,
    })
    .from(storeModels)
    .innerJoin(user, eq(storeModels.authorId, user.id))
    .where(eq(storeModels.slug, slug))
    .limit(1);

  if (!row) return null;

  return {
    ...row,
    meshStats: (row.meshStats || {}) as StoreModelDetail['meshStats'],
    createdAt: row.createdAt.toISOString(),
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const siteUrl = getSiteUrl();

  try {
    const model = await fetchModelBySlug(slug);
    if (!model) {
      return { title: 'Model Not Found' };
    }

    const tris = (model.meshStats?.triangles || 0).toLocaleString();
    const desc =
      model.description?.trim() ||
      `Free ${model.license} 3D model (${tris} triangles, GLB) by ${model.authorName}. Preview in 3D, download, or Remix in TESSEL Studio.`;
    const ogImage = model.thumbnailHash
      ? `${siteUrl}/api/blobs/${model.thumbnailHash}`
      : `${siteUrl}/opengraph-image`;

    return {
      title: `${model.title} — Free ${model.category} 3D Model`,
      description: desc,
      alternates: {
        canonical: `/store/${model.slug}`,
      },
      openGraph: {
        title: `${model.title} | TESSEL Model Store`,
        description: desc,
        url: `${siteUrl}/store/${model.slug}`,
        images: [{ url: ogImage, alt: model.title }],
      },
      twitter: {
        card: 'summary_large_image',
        title: `${model.title} — 3D Model on TESSEL`,
        description: desc,
        images: [ogImage],
      },
    };
  } catch {
    return { title: '3D Model' };
  }
}

export default async function StoreModelDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const model = await fetchModelBySlug(slug);
  if (!model) {
    notFound();
  }

  const session = await getServerSession();
  let likedByMe = false;
  if (session?.user) {
    const [like] = await db
      .select()
      .from(storeLikes)
      .where(and(eq(storeLikes.userId, session.user.id), eq(storeLikes.modelId, model.id)))
      .limit(1);
    likedByMe = Boolean(like);
  }

  const siteUrl = getSiteUrl();
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': '3DModel',
    name: model.title,
    description:
      model.description || `${model.category} 3D model created in TESSEL Studio.`,
    url: `${siteUrl}/store/${model.slug}`,
    encodingFormat: 'model/gltf-binary',
    contentUrl: `${siteUrl}/api/blobs/${model.glbBlobHash}`,
    image: model.thumbnailHash ? `${siteUrl}/api/blobs/${model.thumbnailHash}` : undefined,
    license:
      model.license === 'CC0'
        ? 'https://creativecommons.org/publicdomain/zero/1.0/'
        : 'https://creativecommons.org/licenses/by/4.0/',
    author: {
      '@type': 'Person',
      name: model.authorName,
    },
    datePublished: model.createdAt,
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <StoreModelDetailClient initialModel={model} initialLiked={likedByMe} />
    </>
  );
}
