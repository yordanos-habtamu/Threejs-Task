import Link from 'next/link';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { BrandMark } from '@/components/BrandMark';
import { HeroViewport3D } from '@/components/landing/HeroViewport3D';
import { getServerSession } from '@/lib/session';
import { getSiteUrl } from '@/lib/site';

const FAQS = [
  {
    q: 'What is TESSEL?',
    a: 'TESSEL is a browser-native 3D modeling, BVH sculpting, CSG Boolean, and PBR/GLSL shader studio with cloud-saved projects, copy-on-write Proposals, a Bring-Your-Own-Key (BYOK) AI Art Director, and a free Community Model Store.',
  },
  {
    q: 'How does Bring Your Own Key (BYOK) AI work?',
    a: 'Connect your own OpenAI, Google Gemini, Anthropic Claude, OpenRouter, or custom OpenAI-compatible API key in Settings. Keys are encrypted at rest with AES-256-GCM on the server, never sent back to the browser, and incur zero token markup from TESSEL.',
  },
  {
    q: 'What 3D formats can I export from TESSEL?',
    a: 'You can export any scene directly in the browser as binary GLB (glTF 2.0), binary STL for 3D printing, OBJ, JSON manifests, and Showcase Mode PNG or WebM turntable renders.',
  },
  {
    q: 'Do collaborators need an account to view my 3D model?',
    a: 'No. Any project can generate a free read-only Viewer link so clients or teammates can orbit and inspect the 3D scene in their browser without signing up.',
  },
];

const SPECS = [
  'BVH SCULPTING',
  'CSG BOOLEANS',
  'PBR + GLSL SHADERS',
  'BYOK MULTIMODAL AI',
  'COPY-ON-WRITE PROPOSALS',
  'GLB / STL / OBJ EXPORT',
];

export default async function HomePage() {
  const session = await getServerSession();
  const primaryHref = session?.user ? '/dashboard' : '/login?mode=signup';
  const siteUrl = getSiteUrl();

  const softwareJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'TESSEL',
    applicationCategory: 'DesignApplication',
    operatingSystem: 'Web Browser',
    url: siteUrl,
    description:
      'Browser-native 3D modeling, BVH sculpting, CSG Booleans, PBR materials, BYOK AI Art Director, cloud Proposals, and Community Model Store.',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
    featureList: [
      'BVH-accelerated 3D mesh sculpting with symmetry',
      'Real-time CSG Union, Subtract, and Intersect Booleans',
      'PBR material editor and custom GLSL shaders',
      'Encrypted AES-256-GCM Bring Your Own Key (BYOK) AI Art Director',
      'Continuous 3-tier cloud autosave and copy-on-write Proposals',
      'GLB, STL, OBJ, PNG, and WebM export',
      'Community Model Store with CC0 and CC-BY licenses',
    ],
  };

  const orgJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'TESSEL',
    url: siteUrl,
    logo: `${siteUrl}/icon.svg`,
    sameAs: ['https://github.com/yordanos-habtamu/Threejs-Task'],
    contactPoint: {
      '@type': 'ContactPoint',
      email: 'support@tessel.studio',
      contactType: 'technical support',
      url: `${siteUrl}/contact`,
    },
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Addis Ababa',
      addressCountry: 'ET',
    },
  };

  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQS.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.a,
      },
    })),
  };

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(softwareJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(orgJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      <Navbar />

      {/* ================================================================= */}
      {/* HERO: Asymmetric Split with Live Interactive WebGL 3D Viewport    */}
      {/* ================================================================= */}
      <section className="border-b border-white/[0.07]">
        <div className="mx-auto grid max-w-7xl lg:grid-cols-12">
          {/* Left Editorial Column */}
          <div className="flex flex-col justify-between px-5 py-14 sm:px-8 lg:col-span-6 lg:border-r lg:border-white/[0.07] lg:py-20 lg:pr-12">
            <div>
              <div className="flex items-center gap-3 font-mono text-[11px] tracking-[0.16em] text-zinc-400 uppercase">
                <span className="h-1.5 w-1.5 rounded-full bg-[#e8833a]" />
                Browser-Native 3D Modeling Platform
              </div>

              <h1 className="mt-7 text-[42px] leading-[1.03] font-semibold tracking-[-0.04em] text-white sm:text-[56px]">
                Sculpt, Boolean, and ship 3D directly in the browser.
              </h1>

              <p className="mt-6 max-w-lg text-[15px] leading-relaxed text-zinc-400 sm:text-base">
                TESSEL is a cloud-backed 3D studio built for real multi-hour modeling sessions.
                Combine mesh sculpting, CSG solid operations, PBR materials, branching Proposals,
                and a Bring-Your-Own-Key AI Art Director — with zero local installs.
              </p>

              <div className="mt-9 flex flex-wrap items-center gap-3">
                <Link
                  href={primaryHref}
                  className="inline-flex items-center gap-2 rounded-md bg-[#f4f4f5] px-5 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-white"
                >
                  {session?.user ? 'Open Workspace' : 'Create Free Workspace'}
                  <ArrowRight className="h-4 w-4" />
                </Link>

                <Link
                  href="/store"
                  className="inline-flex items-center gap-2 rounded-md border border-white/[0.12] bg-white/[0.02] px-5 py-2.5 text-sm font-medium text-zinc-200 transition hover:border-white/25 hover:bg-white/[0.05]"
                >
                  Explore Model Store
                  <ArrowUpRight className="h-4 w-4 text-zinc-400" />
                </Link>
              </div>
            </div>

            <div className="mt-14 grid grid-cols-3 gap-4 border-t border-white/[0.07] pt-6 font-mono">
              <div>
                <div className="text-lg font-semibold text-white">24</div>
                <div className="mt-0.5 text-[11px] text-zinc-500">VALIDATED AI TOOLS</div>
              </div>
              <div>
                <div className="text-lg font-semibold text-white">AES-256</div>
                <div className="mt-0.5 text-[11px] text-zinc-500">BYOK KEY VAULT</div>
              </div>
              <div>
                <div className="text-lg font-semibold text-white">0 B</div>
                <div className="mt-0.5 text-[11px] text-zinc-500">REMIX BLOB OVERHEAD</div>
              </div>
            </div>
          </div>

          {/* Right Live Interactive 3D Canvas */}
          <div className="relative h-[440px] border-t border-white/[0.07] lg:col-span-6 lg:h-auto lg:min-h-[600px] lg:border-t-0">
            <HeroViewport3D />
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* TECHNICAL SPEC STRIP                                              */}
      {/* ================================================================= */}
      <div className="border-b border-white/[0.07] bg-[#0c0c0f]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-3.5 font-mono text-[11px] tracking-[0.14em] text-zinc-500 sm:px-8">
          {SPECS.map((item) => (
            <span key={item} className="inline-flex items-center gap-2">
              <span className="h-1 w-1 rounded-full bg-zinc-700" />
              {item}
            </span>
          ))}
        </div>
      </div>

      {/* ================================================================= */}
      {/* 01 & 02: CORE ARCHITECTURE GRID                                   */}
      {/* ================================================================= */}
      <section className="border-b border-white/[0.07]">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-28">
          <div className="max-w-2xl">
            <div className="font-mono text-xs tracking-[0.16em] text-[#e8833a] uppercase">
              System Architecture
            </div>
            <h2 className="mt-3 text-3xl font-semibold tracking-[-0.03em] text-white sm:text-4xl">
              Engineered for long-lived 3D work, not throwaway demos.
            </h2>
          </div>

          <div className="mt-14 grid border-t border-l border-white/[0.08] md:grid-cols-2">
            {/* Block 01 */}
            <article className="border-r border-b border-white/[0.08] p-7 sm:p-10">
              <div className="font-mono text-xs text-zinc-500">01 // MODELING ENGINE</div>
              <h3 className="mt-4 text-xl font-semibold tracking-tight text-white">
                Sculpt, Boolean, shade, and render at 60 FPS.
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-zinc-400">
                Work across primitives, groups, 6 BVH-accelerated sculpting brushes with symmetry,
                subdivision, real-time CSG Union / Subtract / Intersect, PBR texture slots, custom
                GLSL shaders, and Showcase turntable PNG/WebM capture — every action backed by a
                reversible Command-Pattern Undo/Redo stack.
              </p>
              <div className="mt-6 flex flex-wrap gap-2 font-mono text-[11px] text-zinc-400">
                <span className="rounded border border-white/[0.08] px-2 py-0.5">three-mesh-bvh</span>
                <span className="rounded border border-white/[0.08] px-2 py-0.5">three-bvh-csg</span>
                <span className="rounded border border-white/[0.08] px-2 py-0.5">GLB / STL / OBJ</span>
              </div>
            </article>

            {/* Block 02 */}
            <article className="border-r border-b border-white/[0.08] p-7 sm:p-10">
              <div className="font-mono text-xs text-zinc-500">02 // BYOK AI ART DIRECTOR</div>
              <h3 className="mt-4 text-xl font-semibold tracking-tight text-white">
                Bring your own LLM keys. Zero token markup.
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-zinc-400">
                Plug in your own OpenAI, Google Gemini, Anthropic Claude, OpenRouter, or custom
                OpenAI-compatible endpoint. Keys are encrypted server-side with AES-256-GCM and
                never sent back to the browser. Describe a scene or attach a reference image — the
                two-pass planner drafts a 3D blueprint and executes validated geometry tools.
              </p>
              <div className="mt-6 flex flex-wrap gap-2 font-mono text-[11px] text-zinc-400">
                <span className="rounded border border-white/[0.08] px-2 py-0.5">OpenAI</span>
                <span className="rounded border border-white/[0.08] px-2 py-0.5">Gemini</span>
                <span className="rounded border border-white/[0.08] px-2 py-0.5">Anthropic</span>
                <span className="rounded border border-white/[0.08] px-2 py-0.5">OpenRouter</span>
              </div>
            </article>

            {/* Block 03 */}
            <article className="border-r border-b border-white/[0.08] p-7 sm:p-10">
              <div className="font-mono text-xs text-zinc-500">03 // CLOUD PROJECTS &amp; PROPOSALS</div>
              <h3 className="mt-4 text-xl font-semibold tracking-tight text-white">
                Continuous autosave, branching Proposals, and free Viewer links.
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-zinc-400">
                Spend 1 hour or 40 hours on a project without risking lost work. Unmodified
                primitives serialize parametrically while sculpted and Boolean meshes upload as
                SHA-256 deduplicated binary GLB blobs, backed by instant IndexedDB crash recovery,
                immutable Checkpoints, and copy-on-write Proposals.
              </p>
              <div className="mt-6 flex flex-wrap gap-2 font-mono text-[11px] text-zinc-400">
                <span className="rounded border border-white/[0.08] px-2 py-0.5">IndexedDB Drafts</span>
                <span className="rounded border border-white/[0.08] px-2 py-0.5">SHA-256 Dedup</span>
                <span className="rounded border border-white/[0.08] px-2 py-0.5">Read-Only Share URLs</span>
              </div>
            </article>

            {/* Block 04 */}
            <article className="border-r border-b border-white/[0.08] p-7 sm:p-10">
              <div className="font-mono text-xs text-zinc-500">04 // COMMUNITY MODEL STORE</div>
              <h3 className="mt-4 text-xl font-semibold tracking-tight text-white">
                Publish straight from the viewport. Remix in one click.
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-zinc-400">
                Share models built in TESSEL to the public Model Store with auto-captured studio
                thumbnails, mesh stats, interactive 3D orbit/wireframe previews, and CC0/CC-BY
                downloads. Pull community assets straight into an active scene via the in-editor
                Store Drawer, or fork any model into your own cloud workspace.
              </p>
              <div className="mt-6">
                <Link
                  href="/store"
                  className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-[#e8833a] transition hover:text-[#f4a261]"
                >
                  OPEN MODEL STORE
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* WORKFLOW STRIP                                                    */}
      {/* ================================================================= */}
      <section className="border-b border-white/[0.07] bg-[#0c0c0f]">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-5">
              <div className="font-mono text-xs tracking-[0.16em] text-zinc-500 uppercase">
                From Prompt to Mesh
              </div>
              <h2 className="mt-3 text-2xl font-semibold tracking-[-0.03em] text-white sm:text-3xl">
                Built like a desktop CAD tool. Deployed like a modern web app.
              </h2>
            </div>

            <div className="grid gap-6 sm:grid-cols-3 lg:col-span-7">
              <div className="border-t border-white/[0.12] pt-4">
                <div className="font-mono text-xs text-[#e8833a]">STEP 01</div>
                <div className="mt-2 text-sm font-semibold text-white">Create a Workspace</div>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                  Sign up in seconds and connect your preferred LLM key in the encrypted BYOK Vault.
                </p>
              </div>
              <div className="border-t border-white/[0.12] pt-4">
                <div className="font-mono text-xs text-[#e8833a]">STEP 02</div>
                <div className="mt-2 text-sm font-semibold text-white">Model &amp; Branch</div>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                  Sculpt, run Booleans, iterate with AI, and branch Proposals with automatic cloud sync.
                </p>
              </div>
              <div className="border-t border-white/[0.12] pt-4">
                <div className="font-mono text-xs text-[#e8833a]">STEP 03</div>
                <div className="mt-2 text-sm font-semibold text-white">Export or Publish</div>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                  Download GLB, STL, or OBJ, share a live Viewer link, or publish to the Model Store.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* FAQ (CRAWLABLE + LLM CITATION FRIENDLY)                           */}
      {/* ================================================================= */}
      <section className="border-b border-white/[0.07]">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8">
          <div className="max-w-xl">
            <div className="font-mono text-xs tracking-[0.16em] text-zinc-500 uppercase">
              Questions &amp; Answers
            </div>
            <h2 className="mt-3 text-2xl font-semibold tracking-[-0.03em] text-white sm:text-3xl">
              Technical &amp; workflow FAQ.
            </h2>
          </div>

          <dl className="mt-10 grid gap-8 md:grid-cols-2">
            {FAQS.map((item) => (
              <div key={item.q} className="border-t border-white/[0.08] pt-5">
                <dt className="text-sm font-semibold text-white">{item.q}</dt>
                <dd className="mt-2 text-sm leading-relaxed text-zinc-400">{item.a}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* ================================================================= */}
      {/* CLOSING CTA & EDITORIAL FOOTER                                    */}
      {/* ================================================================= */}
      <section className="mx-auto max-w-7xl px-5 py-20 sm:px-8">
        <div className="flex flex-col justify-between gap-8 rounded-xl border border-white/[0.08] bg-[#111114] p-8 sm:p-12 lg:flex-row lg:items-center">
          <div className="max-w-xl">
            <h2 className="text-2xl font-semibold tracking-[-0.03em] text-white sm:text-3xl">
              Start modeling in your browser today.
            </h2>
            <p className="mt-2 text-sm text-zinc-400">
              Free accounts include unlimited projects, continuous autosave, BYOK AI vaulting, and
              full access to the Community Model Store.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={primaryHref}
              className="inline-flex items-center gap-2 rounded-md bg-[#f4f4f5] px-5 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-white"
            >
              {session?.user ? 'Go to Projects' : 'Create Free Account'}
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/store"
              className="rounded-md border border-white/[0.12] px-5 py-2.5 text-sm font-medium text-zinc-200 transition hover:border-white/25 hover:bg-white/[0.04]"
            >
              Browse Store
            </Link>
          </div>
        </div>

        <footer className="mt-16 flex flex-col items-start justify-between gap-6 border-t border-white/[0.07] pt-8 text-xs text-zinc-500 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4">
            <BrandMark size={20} />
            <span className="font-mono text-[11px] text-zinc-600">
              WEB 3D MODELING &amp; BYOK STUDIO
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <Link href="/dashboard" className="hover:text-zinc-200">
              Projects
            </Link>
            <Link href="/store" className="hover:text-zinc-200">
              Model Store
            </Link>
            <Link href="/docs" className="hover:text-zinc-200">
              API Docs
            </Link>
            <Link href="/about" className="hover:text-zinc-200">
              About
            </Link>
            <Link href="/privacy" className="hover:text-zinc-200">
              Privacy
            </Link>
            <Link href="/contact" className="hover:text-zinc-200">
              Contact
            </Link>
            <Link href="/openapi.json" className="font-mono hover:text-zinc-200">
              openapi.json
            </Link>
            <Link href="/llms.txt" className="font-mono hover:text-zinc-200">
              llms.txt
            </Link>
            <a
              href="https://github.com/yordanos-habtamu/Threejs-Task"
              target="_blank"
              rel="noreferrer"
              className="hover:text-zinc-200"
            >
              GitHub
            </a>
          </div>
        </footer>
      </section>
    </div>
  );
}
