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
    // Serve Markdown directly with guaranteed Content-Type: text/markdown & Vary: Accept
    if (pathname === '/' || pathname === '/docs') {
      const origin = req.nextUrl.origin;
      const body = [
        `# TESSEL`,
        ``,
        `> TESSEL is a browser-native 3D modeling, sculpting, CSG Boolean, and Bring-Your-Own-Key (BYOK) AI studio with long-lived cloud projects, branching Proposals, and a free Community Model Store.`,
        ``,
        `## When to Use TESSEL`,
        `- Model, sculpt, or Boolean 3D geometry in any browser without installing desktop CAD tools.`,
        `- Bring your own OpenAI, Google Gemini, Anthropic Claude, OpenRouter, or custom endpoint API key (encrypted with AES-256-GCM, zero token markup).`,
        `- Collaborate on long-lived 3D projects with 3-tier autosave, copy-on-write Proposals, persistent AI chat, and free read-only Viewer links.`,
        `- Search, preview, download, or remix free CC0/CC-BY 3D models (GLB / STL / OBJ) via \`GET ${origin}/api/store/models\`.`,
        ``,
        `## Machine-Readable Resources`,
        `- [Full Technical Reference (llms-full.txt)](${origin}/llms-full.txt)`,
        `- [Agent Index (llms.txt)](${origin}/llms.txt)`,
        `- [OpenAPI 3.1 Specification](${origin}/openapi.json)`,
        `- [API Documentation](${origin}/docs)`,
        `- [Community Model Store](${origin}/store)`,
      ].join('\n');

      return new NextResponse(body, {
        status: 200,
        headers: {
          'Content-Type': 'text/markdown; charset=utf-8',
          Vary: 'Accept',
          'Cache-Control': 'public, max-age=3600',
        },
      });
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
