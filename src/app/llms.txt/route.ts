import { getSiteUrl } from '@/lib/site';

export const revalidate = 3600;

export async function GET() {
  const siteUrl = getSiteUrl();

  const markdown = `# TESSEL

> TESSEL is a browser-native 3D modeling, sculpting, CSG Boolean, and Bring-Your-Own-Key (BYOK) AI studio with long-lived cloud projects, branching Proposals, and a free Community Model Store.

## Core Capabilities
- **WebGL 2 3D Engine:** Primitives, scene hierarchy groups, 6 BVH-accelerated sculpting brushes with symmetry, mesh subdivision, real-time CSG Booleans (Union, Subtract, Intersect), PBR material editor, custom GLSL shaders, and Showcase turntable PNG/WebM rendering.
- **BYOK AI Art Director:** Bring your own OpenAI, Google Gemini, Anthropic Claude, OpenRouter, or custom OpenAI-compatible API key. Keys are encrypted server-side with AES-256-GCM and never exposed to the browser. Supports two-pass 3D blueprints, vision reference images, and 24 schema-validated geometry tools.
- **Long-Lived Cloud Projects & Proposals:** 3-tier persistence (instant IndexedDB crash recovery, debounced Neon Postgres manifest sync, SHA-256 deduplicated binary GLB blobs), immutable named Checkpoints, copy-on-write Proposals, and free read-only 3D Viewer share links.
- **Community Model Store & Multi-Format Export:** Publish models directly from the viewport with auto-captured thumbnails, interactive 3D orbit/wireframe previews, CC0/CC-BY licenses, one-click Remix into a new project, in-editor Asset Insertion, and client-side GLB, STL, OBJ, and JSON exports.

## Key Pages
- [Home](${siteUrl}/): Platform overview and interactive WebGL 2 hero viewport
- [Community Model Store](${siteUrl}/store): Browse, preview in 3D, download GLB, and remix community models
- [Full Technical Reference](${siteUrl}/llms-full.txt): Detailed architecture, BYOK security model, and complete list of 24 AI geometry tools

## Public Read-Only API
- \`GET ${siteUrl}/api/store/models\`: Search and filter public 3D models (\`q\`, \`category\`, \`sort\`, \`limit\`)
- \`GET ${siteUrl}/api/store/models/{slug}\`: Retrieve model metadata, mesh stats, and license details
- \`GET ${siteUrl}/api/health\`: Service health and tool count
`;

  return new Response(markdown, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=3600',
    },
  });
}
