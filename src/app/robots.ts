import type { MetadataRoute } from 'next';
import { getSiteUrl } from '@/lib/site';

const PRIVATE_PATHS = [
  '/dashboard',
  '/studio',
  '/projects/',
  '/settings/',
  '/login',
  '/api/auth/',
  '/api/keys/',
  '/api/ai/',
  '/api/projects/',
];

export default function robots(): MetadataRoute.Robots {
  const siteUrl = getSiteUrl();

  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/',
          '/store',
          '/store/',
          '/docs',
          '/about',
          '/privacy',
          '/contact',
          '/openapi.json',
          '/llms.txt',
          '/llms-full.txt',
        ],
        disallow: PRIVATE_PATHS,
      },
      // Explicitly welcome major AI Search & LLM crawlers on public pages
      {
        userAgent: [
          'GPTBot',
          'OAI-SearchBot',
          'ChatGPT-User',
          'ClaudeBot',
          'Claude-SearchBot',
          'PerplexityBot',
          'Google-Extended',
          'Applebot-Extended',
        ],
        allow: [
          '/',
          '/store',
          '/store/',
          '/docs',
          '/about',
          '/privacy',
          '/contact',
          '/openapi.json',
          '/llms.txt',
          '/llms-full.txt',
          '/api/store/models',
        ],
        disallow: PRIVATE_PATHS,
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}
