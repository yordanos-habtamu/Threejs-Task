import { getSiteUrl } from '@/lib/site';
import { TOOL_DEFINITIONS } from '@/engine/shared/toolSchemas';

export const revalidate = 3600;

export async function GET() {
  const siteUrl = getSiteUrl();

  const toolLines = TOOL_DEFINITIONS.map(
    (t) => `- \`${t.name}\` (${t.category}): ${t.description}`
  ).join('\n');

  const markdown = `# TESSEL — Full Technical & Product Reference

Canonical URL: ${siteUrl}

## 1. What is TESSEL?
TESSEL is a zero-install, browser-native 3D modeling and sculpting platform designed for multi-hour creative and engineering workflows. It combines desktop-style 3D authoring (Blender-inspired viewport, BVH sculpting, CSG Booleans, PBR materials, custom GLSL shaders) with cloud-native project management (Workspaces, branching Proposals, continuous autosave, free read-only Viewer links) and a Bring-Your-Own-Key (BYOK) AI Art Director.

## 2. Supported Export & Geometry Formats
- **GLB (Binary glTF 2.0):** Standard web, game engine, and AR/VR interchange format.
- **STL (Binary):** Ready for 3D printing slicers (Bambu Studio, PrusaSlicer, Cura).
- **OBJ:** Universal mesh interchange format.
- **JSON:** Full scene manifest backup.
- **PNG / WebM:** Studio turntable renders from Showcase Mode.

## 3. Bring Your Own Key (BYOK) AI Architecture
- **Supported Providers:** OpenAI, Google Gemini (including free tier), Anthropic Claude, OpenRouter, and any custom OpenAI-compatible endpoint (Groq, Ollama, vLLM, Azure OpenAI).
- **Zero Vendor Lock-In / Zero Token Markup:** Users pay their chosen provider directly.
- **Security:** API keys are encrypted at rest in Neon Postgres using server-side \`AES-256-GCM\` with per-key random 12-byte IVs and authentication tags. Plaintext keys are decrypted strictly in server memory for a single outbound request and are never returned to the browser (UI only receives \`keyLast4\`).
- **Two-Pass Planning Pipeline:** Pass 1 generates a grounded 3D technical blueprint (supporting multimodal reference images); Pass 2 emits schema-validated tool calls executed safely via \`EditorAPI\` with automatic validation self-repair and full Undo/Redo integration.

## 4. Validated 3D Studio AI Tools (${TOOL_DEFINITIONS.length} Tools)
${toolLines}

## 5. Cloud Persistence & Proposals
- **Hybrid Storage:** Unmodified parametric primitives store as compact JSON in Postgres (0 bytes of blob storage); sculpted and CSG Boolean meshes export as SHA-256 deduplicated binary GLB blobs.
- **3-Tier Autosave:** Instant IndexedDB local crash recovery + 3.5-second debounced cloud sync + named immutable Checkpoints with viewport thumbnails.
- **Proposals:** Copy-on-write branching inside a project so creators can explore multiple design options without duplicating unchanged geometry blobs.
- **Free Read-Only Viewer Links:** Any project can generate a shareable read-only 3D Viewer URL accessible without an account.

## 6. Community Model Store
- **Browse & Preview:** ${siteUrl}/store
- **Interactive 3D Viewer:** Every model page renders an interactive Three.js orbit/turntable/wireframe viewer directly in the browser.
- **Licensing:** Community-first open licenses (\`CC0\` Public Domain and \`CC-BY\` Attribution).
- **Remix in Studio:** One-click copy-on-write fork into a new editable cloud project.
- **Public API:**
  - \`GET ${siteUrl}/api/store/models?q=&category=&sort=newest|trending|remixes|downloads\`
  - \`GET ${siteUrl}/api/store/models/{slug}\`
`;

  return new Response(markdown, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=3600',
    },
  });
}
