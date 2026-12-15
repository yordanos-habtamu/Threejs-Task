import Link from 'next/link';
import { ArrowRight, Box, Cpu, KeyRound, Layers, ShieldCheck, Sparkles } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { getServerSession } from '@/lib/session';

export default async function HomePage() {
  const session = await getServerSession();

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100">
      <Navbar />

      <main className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" />
            Cloud 3D Modeling • BYOK AI • Community-First
          </div>

          <h1 className="mt-6 text-4xl font-bold tracking-tight text-white sm:text-5xl">
            Professional 3D modeling on the web, powered by your own AI keys.
          </h1>

          <p className="mt-5 text-base leading-relaxed text-zinc-400 sm:text-lg">
            Sculpt, run CSG Booleans, craft PBR materials and custom GLSL shaders, and build
            complex scenes with a two-pass AI Art Director — backed by dedicated accounts,
            encrypted BYOK credentials, and Neon Postgres.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href={session?.user ? '/dashboard' : '/login'}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400"
            >
              {session?.user ? 'Open Projects Hub' : 'Get Started Free'}
              <ArrowRight className="h-4 w-4" />
            </Link>

            <Link
              href="/store"
              className="inline-flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900 px-5 py-2.5 text-sm font-medium text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-800"
            >
              <Layers className="h-4 w-4 text-sky-400" />
              Browse Model Store
            </Link>

            <Link
              href="/settings/keys"
              className="inline-flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900 px-5 py-2.5 text-sm font-medium text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-800"
            >
              <KeyRound className="h-4 w-4 text-emerald-400" />
              Configure BYOK Keys
            </Link>
          </div>
        </div>

        <section className="mt-20 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400 ring-1 ring-emerald-500/20">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-white">Encrypted BYOK Vault</h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">
              Bring your own OpenAI, Google Gemini, Anthropic, OpenRouter, or custom endpoint
              keys. Encrypted at rest with AES-256-GCM and never exposed to the browser.
            </p>
          </div>

          <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-sky-500/10 text-sky-400 ring-1 ring-sky-500/20">
              <Box className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-white">Full WebGL 3D Engine</h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">
              BVH-accelerated sculpting, CSG Union/Subtract/Intersect, PBR material library,
              custom GLSL shaders, Showcase turntable rendering, and Command-Pattern Undo/Redo.
            </p>
          </div>

          <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-violet-500/10 text-violet-400 ring-1 ring-violet-500/20">
              <Layers className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-white">Built to Scale Like Forma</h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">
              Workspace-ready database schema on Neon Postgres, ready for Phase 2 continuous
              cloud autosave, Proposals, and the Phase 3 Community Model Store.
            </p>
          </div>
        </section>

        <section className="mt-12 rounded-xl border border-zinc-800/80 bg-[#111114] p-6">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
            <Cpu className="h-4 w-4 text-emerald-400" />
            Platform Rollout Status
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4">
              <div className="text-xs font-semibold text-emerald-400">Phase 1 — Complete</div>
              <div className="mt-1 text-sm font-medium text-white">
                Auth, Workspaces, BYOK Vault &amp; Bundled 3D Studio
              </div>
            </div>
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4">
              <div className="text-xs font-semibold text-emerald-400">Phase 2 — Complete</div>
              <div className="mt-1 text-sm font-medium text-white">
                Long-Lived Projects, Binary GLB Autosave, Proposals &amp; Free Viewer Links
              </div>
            </div>
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4">
              <div className="text-xs font-semibold text-emerald-400">Phase 3 — Active</div>
              <div className="mt-1 text-sm font-medium text-white">
                Community Model Store, Interactive 3D Preview, Remix &amp; GLB/STL/OBJ Export
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
