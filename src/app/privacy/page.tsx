import type { Metadata } from 'next';
import { Navbar } from '@/components/Navbar';

export const metadata: Metadata = {
  title: 'Privacy & BYOK Security',
  description:
    'How TESSEL protects your account data, 3D projects, and Bring-Your-Own-Key (BYOK) AI API credentials using AES-256-GCM encryption.',
  alternates: { canonical: '/privacy' },
};

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100">
      <Navbar />
      <main className="mx-auto max-w-3xl px-5 py-14 sm:px-8">
        <div className="font-mono text-xs tracking-[0.16em] text-[#e8833a] uppercase">
          Privacy &amp; Security
        </div>
        <h1 className="mt-3 text-3xl font-semibold tracking-[-0.03em] text-white">
          Privacy Policy &amp; BYOK Security Model
        </h1>
        <div className="mt-6 space-y-5 text-sm leading-relaxed text-zinc-400">
          <p>
            TESSEL is designed around strict data ownership. Your 3D projects remain private by
            default unless you explicitly enable a read-only Viewer share link or publish a model to
            the public Community Model Store under a CC0 or CC-BY license.
          </p>
          <p>
            <strong className="text-zinc-200">BYOK API Key Encryption:</strong> When you store an
            OpenAI, Google Gemini, Anthropic, OpenRouter, or custom endpoint key in the TESSEL BYOK
            Vault, the plaintext key is encrypted immediately on the server using{' '}
            <code>AES-256-GCM</code> with a unique random 12-byte initialization vector and
            authentication tag before writing to Neon Postgres. Plaintext keys are never returned to
            the browser after saving (only the last 4 characters are displayed) and are decrypted
            strictly in server memory for the duration of a single outbound inference request.
          </p>
          <p>
            <strong className="text-zinc-200">Account &amp; Project Data:</strong> We store only the
            minimum account information required for authentication (name, email, hashed password,
            and session tokens), your saved 3D project manifests, geometry blobs, and optional
            per-project AI chat history. You may clear your chat thread, delete BYOK keys, or delete
            entire projects permanently at any time from your workspace.
          </p>
        </div>
      </main>
    </div>
  );
}
