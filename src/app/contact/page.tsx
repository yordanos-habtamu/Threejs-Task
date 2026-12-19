import type { Metadata } from 'next';
import Link from 'next/link';
import { Navbar } from '@/components/Navbar';

export const metadata: Metadata = {
  title: 'Contact TESSEL',
  description:
    'Get in touch with the TESSEL team for support, enterprise BYOK deployments, bug reports, and community partnerships.',
  alternates: { canonical: '/contact' },
};

export default function ContactPage() {
  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100">
      <Navbar />
      <main className="mx-auto max-w-3xl px-5 py-14 sm:px-8">
        <div className="font-mono text-xs tracking-[0.16em] text-[#e8833a] uppercase">Contact</div>
        <h1 className="mt-3 text-3xl font-semibold tracking-[-0.03em] text-white">
          Contact &amp; Support
        </h1>
        <div className="mt-6 space-y-5 text-sm leading-relaxed text-zinc-400">
          <p>
            Whether you are reporting a bug in the WebGL 3D engine, requesting support for an
            enterprise Bring-Your-Own-Key (BYOK) deployment, or proposing a new Community Model
            Store feature, you can reach the TESSEL engineering team directly through the channels
            below.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-white/[0.08] bg-[#111114] p-5">
              <div className="font-mono text-xs text-zinc-500">GENERAL &amp; SUPPORT</div>
              <div className="mt-2 font-mono text-sm text-white">support@tessel.studio</div>
              <p className="mt-1.5 text-xs text-zinc-400">
                Account questions, BYOK vault setup, and Community Model Store inquiries.
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-[#111114] p-5">
              <div className="font-mono text-xs text-zinc-500">OPEN SOURCE &amp; ISSUES</div>
              <a
                href="https://github.com/yordanos-habtamu/Threejs-Task"
                target="_blank"
                rel="noreferrer"
                className="mt-2 block font-mono text-sm text-[#e8833a] underline"
              >
                github.com/yordanos-habtamu/Threejs-Task
              </a>
              <p className="mt-1.5 text-xs text-zinc-400">
                File bug reports, inspect release history, or review our{' '}
                <Link href="/docs" className="text-zinc-200 underline">
                  API documentation
                </Link>
                .
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
