# 3D Studio — Cloud 3D Modeling, BYOK AI & Community Model Store (v3.0)

A scalable, Forma-inspired web 3D modeling platform built on **Next.js (App Router)**, **Three.js 0.160.0**, **`three-bvh-csg`**, **Neon Postgres + Drizzle ORM**, and **Better Auth**.

---

## Core Platform Capabilities

### Phase 1 — Dedicated Auth, Workspaces & Encrypted BYOK Vault
- **Authentication & Auto-Workspaces (`src/lib/auth.ts`, `/login`):** Email/Password (+ optional Google/GitHub OAuth) via Better Auth backed by Neon Postgres, automatically provisioning a personal Workspace on sign-up.
- **Enterprise BYOK AI Vault (`src/lib/crypto/byokVault.ts`, `/settings/keys`):** Users bring their own OpenAI, Google Gemini, Anthropic, OpenRouter, or custom OpenAI-compatible API keys. Encrypted server-side with `AES-256-GCM` (`keyVersion` ready for KMS upgrade), live connection testing (`/api/keys/[id]/test`), zero browser key exposure, and token usage logging.
- **Two-Pass Multimodal AI Assistant (`/api/ai/chat`):** Art-Director Blueprint + validated Tool Executor + Visual Self-Critique executing through `EditorAPI`.

### Phase 2 — Long-Lived Projects, Hybrid Binary Persistence & Proposals
- **Projects Hub (`/dashboard`) & Cloud Editor (`/projects/[id]`):** Work across multi-hour/multi-day sessions with 3-tier persistence:
  1. Instant **IndexedDB** crash-recovery drafts
  2. 3.5-second debounced cloud sync to Neon Postgres
  3. Named immutable **Checkpoints** with auto-captured studio PNG thumbnails
- **Hybrid Storage (`SceneSerializer.ts`, `src/lib/storage/index.ts`):** Unmodified primitives serialize as tiny parametric JSON (`0 bytes` of blob storage), while sculpted/CSG meshes export as compact binary `.glb` blobs deduplicated by `SHA-256`.
- **Proposals & Free Read-Only Viewer Links:** Branch design options copy-on-write (`0 extra blob bytes`) and share read-only 3D Viewer links (`/projects/[id]?share=<token>`) with anyone—no account required.

### Phase 3 — Community Model Store & Multi-Format Export
- **Public Community Store (`/store`, `/store/[slug]`):** Search, filter by category, sort (`Newest`, `Most Liked`, `Most Remixed`, `Most Downloaded`), inspect models in an interactive 3D orbit/wireframe viewer (`ModelViewer3D`), download `.glb`, Like, or **Remix in Studio** (copy-on-write into a new editable project).
- **Publish & Insert Right Inside the Editor:** Click **Publish** in the Studio topbar to package `.glb` + studio PNG thumbnail + mesh stats + editable manifest, or open the **Store** drawer to insert community models directly into your active scene.
- **Client-Side Multi-Format Export (`ModelExporter.ts`):** Export scenes as **GLB**, **STL** (3D printing), **OBJ**, or **JSON** with zero backend compute cost.

---

## Quick Start

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env.local` and set:
   - `DATABASE_URL` (Neon Postgres connection string)
   - `BETTER_AUTH_SECRET` (`openssl rand -hex 32`)
   - `BYOK_MASTER_KEY` (`openssl rand -hex 32`)

3. **Push database schema to Neon Postgres:**
   ```bash
   set -a && source .env.local && set +a && npm run db:push
   ```

4. **Run the development server:**
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.
