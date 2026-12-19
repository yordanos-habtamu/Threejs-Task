import type { MetadataRoute } from 'next';
import { desc, eq } from 'drizzle-orm';
import { db, storeModels } from '@/db';
import { getSiteUrl } from '@/lib/site';

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getSiteUrl();
  const now = new Date();

  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: `${siteUrl}/`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 1.0,
    },
    {
      url: `${siteUrl}/store`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: `${siteUrl}/docs`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.85,
    },
    {
      url: `${siteUrl}/about`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.6,
    },
    {
      url: `${siteUrl}/privacy`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    {
      url: `${siteUrl}/contact`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    {
      url: `${siteUrl}/llms.txt`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.6,
    },
    {
      url: `${siteUrl}/openapi.json`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.6,
    },
  ];

  try {
    const publicModels = await db
      .select({
        slug: storeModels.slug,
        updatedAt: storeModels.updatedAt,
      })
      .from(storeModels)
      .where(eq(storeModels.visibility, 'public'))
      .orderBy(desc(storeModels.updatedAt))
      .limit(1000);

    const modelEntries: MetadataRoute.Sitemap = publicModels.map((m) => ({
      url: `${siteUrl}/store/${m.slug}`,
      lastModified: m.updatedAt || now,
      changeFrequency: 'weekly',
      priority: 0.8,
    }));

    return [...staticEntries, ...modelEntries];
  } catch {
    // Never fail build or sitemap generation if DB is temporarily unreachable
    return staticEntries;
  }
}
