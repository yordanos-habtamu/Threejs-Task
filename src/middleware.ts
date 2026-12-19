import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const KNOWN_PUBLIC_ROUTES = new Set([
  '/',
  '/store',
  '/docs',
  '/about',
  '/contact',
  '/privacy',
  '/login',
  '/dashboard',
  '/studio',
  '/settings/keys',
  '/llms.txt',
  '/llms-full.txt',
  '/openapi.json',
  '/robots.txt',
  '/sitemap.xml',
  '/icon.svg',
  '/opengraph-image',
]);

function wantsMarkdown(req: NextRequest): boolean {
  const accept = (req.headers.get('accept') || '').toLowerCase();
  if (!accept.includes('text/markdown')) return false;
  // Respect explicit browser HTML preference when text/html appears before text/markdown
  const mdIdx = accept.indexOf('text/markdown');
  const htmlIdx = accept.indexOf('text/html');
  return htmlIdx === -1 || mdIdx < htmlIdx;
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Never intercept Next internals or static assets
  if (pathname.startsWith('/_next') || pathname.startsWith('/api/')) {
    return NextResponse.next();
  }

  if (wantsMarkdown(req)) {
    // Serve Markdown directly for homepage & /docs when agents negotiate Accept: text/markdown
    if (pathname === '/' || pathname === '/docs') {
      const target = pathname === '/' ? '/llms.txt' : '/llms-full.txt';
      const url = req.nextUrl.clone();
      url.pathname = target;
      const res = NextResponse.rewrite(url);
      res.headers.set('Vary', 'Accept');
      res.headers.set('Content-Type', 'text/markdown; charset=utf-8');
      return res;
    }

    // Check if path is an unknown non-dynamic route -> return Agent-Friendly Markdown 404
    const isKnownDynamic =
      pathname.startsWith('/store/') || pathname.startsWith('/projects/');
    if (!KNOWN_PUBLIC_ROUTES.has(pathname) && !isKnownDynamic) {
      const origin = req.nextUrl.origin;
      const body = [
        `# 404 — Page Not Found`,
        ``,
        `The requested path \`${pathname}\` does not exist on TESSEL.`,
        ``,
        `## Helpful Resources`,
        `- [Agent Overview (llms.txt)](${origin}/llms.txt)`,
        `- [Full Technical Spec (llms-full.txt)](${origin}/llms-full.txt)`,
        `- [OpenAPI 3.1 Spec](${origin}/openapi.json)`,
        `- [API Documentation](${origin}/docs)`,
        `- [Sitemap](${origin}/sitemap.xml)`,
      ].join('\n');

      return new NextResponse(body, {
        status: 404,
        headers: {
          'Content-Type': 'text/markdown; charset=utf-8',
          Vary: 'Accept',
        },
      });
    }
  }

  // Always advertise Vary: Accept on homepage so caches respect content negotiation
  if (pathname === '/') {
    const res = NextResponse.next();
    res.headers.set('Vary', 'Accept');
    return res;
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
