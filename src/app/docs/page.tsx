import type { Metadata } from 'next';
import Link from 'next/link';
import { Navbar } from '@/components/Navbar';
import { getSiteUrl } from '@/lib/site';

export const metadata: Metadata = {
  title: 'TESSEL API & Agent Documentation',
  description:
    'REST API reference, OpenAPI 3.1 schema, BYOK authentication model, and AI Agent Handoff export documentation for TESSEL.',
  alternates: { canonical: '/docs' },
};

export default function DocsPage() {
  const siteUrl = getSiteUrl();

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100">
      <Navbar />

      <main className="mx-auto max-w-4xl px-5 py-14 sm:px-8">
        <div className="font-mono text-xs tracking-[0.16em] text-[#e8833a] uppercase">
          Developer &amp; Agent Reference
        </div>
        <h1 className="mt-3 text-3xl font-semibold tracking-[-0.03em] text-white sm:text-4xl">
          TESSEL API Documentation
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-zinc-400">
          TESSEL exposes a public, machine-readable REST API for querying the Community Model Store,
          inspecting service health, and exporting project AI chat + 3D scene handoffs for other
          agents. Machine-readable specs are published at{' '}
          <Link href="/openapi.json" className="font-mono text-[#e8833a] underline">
            /openapi.json
          </Link>
          ,{' '}
          <Link href="/llms.txt" className="font-mono text-[#e8833a] underline">
            /llms.txt
          </Link>
          , and{' '}
          <Link href="/llms-full.txt" className="font-mono text-[#e8833a] underline">
            /llms-full.txt
          </Link>
          .
        </p>

        <section className="mt-10 space-y-6">
          <article className="rounded-xl border border-white/[0.08] bg-[#111114] p-6">
            <div className="font-mono text-xs text-emerald-400">GET /api/store/models</div>
            <h2 className="mt-2 text-lg font-semibold text-white">List &amp; Search Public 3D Models</h2>
            <p className="mt-1 text-sm text-zinc-400">
              Query parameters: <code>q</code>, <code>category</code> (Props, Architecture,
              Characters, Mechanical, Sci-Fi, 3D Print, Other), <code>sort</code> (newest,
              trending, remixes, downloads), and <code>limit</code> (1–60).
            </p>
            <pre className="mt-4 overflow-x-auto rounded-lg border border-white/[0.06] bg-[#09090b] p-3.5 text-xs text-zinc-300">
              {`curl -s "${siteUrl}/api/store/models?category=Props&sort=trending&limit=10"`}
            </pre>
          </article>

          <article className="rounded-xl border border-white/[0.08] bg-[#111114] p-6">
            <div className="font-mono text-xs text-emerald-400">GET /api/store/models/:slug</div>
            <h2 className="mt-2 text-lg font-semibold text-white">Fetch Model Metadata &amp; GLB Hash</h2>
            <p className="mt-1 text-sm text-zinc-400">
              Returns triangle/vertex statistics, CC0/CC-BY license info, author name, and the
              content-addressed <code>glbBlobHash</code> served at <code>/api/blobs/:hash</code>.
            </p>
          </article>

          <article className="rounded-xl border border-white/[0.08] bg-[#111114] p-6">
            <div className="font-mono text-xs text-emerald-400">
              GET /api/projects/:id/chat/export?format=md&amp;share=:token
            </div>
            <h2 className="mt-2 text-lg font-semibold text-white">AI Agent Chat &amp; Scene Handoff</h2>
            <p className="mt-1 text-sm text-zinc-400">
              Exports a project&apos;s persisted AI chat history, latest 3D blueprint, and active
              scene object list as either <code>text/markdown</code> (<code>format=md</code>) or
              structured <code>application/json</code> (<code>format=json</code>) so another AI
              agent can seamlessly continue the 3D design session.
            </p>
          </article>

          <article className="rounded-xl border border-white/[0.08] bg-[#111114] p-6">
            <div className="font-mono text-xs text-emerald-400">GET /api/health</div>
            <h2 className="mt-2 text-lg font-semibold text-white">Service Health &amp; Tool Count</h2>
            <p className="mt-1 text-sm text-zinc-400">
              Verifies API availability and reports the 24 schema-validated 3D geometry tools
              available in TESSEL&apos;s AI Art Director.
            </p>
            <pre className="mt-4 overflow-x-auto rounded-lg border border-white/[0.06] bg-[#09090b] p-3.5 text-xs text-zinc-300">
              {`curl -s "${siteUrl}/api/health"`}
            </pre>
          </article>
        </section>
      </main>
    </div>
  );
}
