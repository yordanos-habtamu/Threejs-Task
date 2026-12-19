import type { Metadata } from 'next';
import Link from 'next/link';
import { Navbar } from '@/components/Navbar';

export const metadata: Metadata = {
  title: 'About TESSEL',
  description:
    'Learn how TESSEL brings desktop-grade 3D modeling, BVH sculpting, CSG Booleans, BYOK AI, and cloud Proposals to the web browser.',
  alternates: { canonical: '/about' },
};

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100">
      <Navbar />
      <main className="mx-auto max-w-3xl px-5 py-14 sm:px-8">
        <div className="font-mono text-xs tracking-[0.16em] text-[#e8833a] uppercase">About</div>
        <h1 className="mt-3 text-3xl font-semibold tracking-[-0.03em] text-white">
          Desktop-grade 3D authoring, engineered for the open web.
        </h1>
        <div className="mt-6 space-y-4 text-sm leading-relaxed text-zinc-400">
          <p>
            TESSEL was built to eliminate the friction between traditional desktop 3D modeling
            packages and modern cloud collaboration. Named after geometric tessellation—the
            foundation of every 3D mesh, sculpt, and Boolean solid—TESSEL runs a full WebGL 2
            modeling studio directly inside standard browsers with zero local installations.
          </p>
          <p>
            Our architecture combines a Three.js and BVH-accelerated modeling engine with
            cloud-native project persistence on Neon Postgres. Unmodified parametric primitives are
            stored as compact scene manifests while sculpted and CSG Boolean geometries are
            content-addressed as deduplicated binary GLB blobs, enabling instant copy-on-write
            Proposals and multi-hour sessions protected by IndexedDB crash recovery.
          </p>
          <p>
            For AI-assisted modeling, TESSEL uses a transparent Bring Your Own Key (BYOK) model:
            creators and teams connect their own OpenAI, Google Gemini, Anthropic Claude,
            OpenRouter, or custom OpenAI-compatible endpoints without token markups or vendor
            lock-in. Explore our{' '}
            <Link href="/store" className="text-zinc-200 underline">
              Community Model Store
            </Link>{' '}
            or read the{' '}
            <Link href="/docs" className="text-zinc-200 underline">
              API documentation
            </Link>
            .
          </p>
        </div>
      </main>
    </div>
  );
}
