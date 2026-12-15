'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, Eye, EyeOff, Loader2 } from 'lucide-react';
import { signIn, signUp } from '@/lib/auth-client';
import { BrandMark } from '@/components/BrandMark';
import { HeroViewport3D } from '@/components/landing/HeroViewport3D';

function AuthForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialMode = searchParams.get('mode') === 'signup' ? 'signup' : 'signin';

  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const param = searchParams.get('mode');
    if (param === 'signup') setMode('signup');
    if (param === 'signin') setMode('signin');
  }, [searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (mode === 'signup') {
        const res = await signUp.email({
          name: name.trim() || email.split('@')[0],
          email: email.trim(),
          password,
        });
        if (res.error) {
          setError(res.error.message || 'Could not create account.');
          setLoading(false);
          return;
        }
      } else {
        const res = await signIn.email({
          email: email.trim(),
          password,
        });
        if (res.error) {
          setError(res.error.message || 'Invalid email or password.');
          setLoading(false);
          return;
        }
      }

      router.push('/dashboard');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-[380px] flex-col">
      <div className="mb-10 lg:hidden">
        <Link href="/">
          <BrandMark size={26} />
        </Link>
      </div>

      <div>
        <div className="font-mono text-[11px] tracking-[0.16em] text-zinc-500 uppercase">
          {mode === 'signin' ? 'Workspace Access' : 'New Workspace'}
        </div>
        <h1 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-white sm:text-[28px]">
          {mode === 'signin' ? 'Sign in to TESSEL' : 'Create your account'}
        </h1>
        <p className="mt-2 text-sm text-zinc-400">
          {mode === 'signin'
            ? 'Continue working on your cloud projects, Proposals, and BYOK keys.'
            : 'Start modeling in the browser with continuous cloud autosave.'}
        </p>
      </div>

      {error && (
        <div className="mt-6 rounded-md border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-8 space-y-5">
        {mode === 'signup' && (
          <div>
            <label
              htmlFor="auth-name"
              className="mb-1.5 block text-xs font-medium text-zinc-300"
            >
              Full name
            </label>
            <input
              id="auth-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Alex Mercer"
              autoComplete="name"
              required
              className="w-full rounded-md border border-white/[0.12] bg-[#111114] px-3.5 py-2.5 text-sm text-white placeholder-zinc-600 outline-none transition focus:border-zinc-400"
            />
          </div>
        )}

        <div>
          <label
            htmlFor="auth-email"
            className="mb-1.5 block text-xs font-medium text-zinc-300"
          >
            Email address
          </label>
          <input
            id="auth-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@studio.com"
            autoComplete="email"
            required
            className="w-full rounded-md border border-white/[0.12] bg-[#111114] px-3.5 py-2.5 text-sm text-white placeholder-zinc-600 outline-none transition focus:border-zinc-400"
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label
              htmlFor="auth-password"
              className="block text-xs font-medium text-zinc-300"
            >
              Password
            </label>
            {mode === 'signup' && (
              <span className="font-mono text-[10px] text-zinc-500">MIN 8 CHARS</span>
            )}
          </div>
          <div className="relative">
            <input
              id="auth-password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              minLength={8}
              required
              className="w-full rounded-md border border-white/[0.12] bg-[#111114] py-2.5 pr-10 pl-3.5 text-sm text-white placeholder-zinc-600 outline-none transition focus:border-zinc-400"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute top-1/2 right-3 -translate-y-1/2 text-zinc-500 transition hover:text-zinc-300"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="flex w-full items-center justify-center gap-2 rounded-md bg-[#f4f4f5] py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-white disabled:opacity-60"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <>
              {mode === 'signin' ? 'Sign in' : 'Create workspace'}
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>

      <div className="mt-7 border-t border-white/[0.08] pt-6 text-sm text-zinc-400">
        {mode === 'signin' ? (
          <>
            New to TESSEL?{' '}
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              className="font-medium text-white underline underline-offset-4 transition hover:text-[#e8833a]"
            >
              Create an account
            </button>
          </>
        ) : (
          <>
            Already have an account?{' '}
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
              }}
              className="font-medium text-white underline underline-offset-4 transition hover:text-[#e8833a]"
            >
              Sign in
            </button>
          </>
        )}
      </div>

      <div className="mt-6">
        <Link
          href="/store"
          className="font-mono text-[11px] text-zinc-500 transition hover:text-zinc-300"
        >
          Or browse the public Model Store without an account →
        </Link>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="grid min-h-screen bg-[#09090b] text-zinc-100 lg:grid-cols-12">
      {/* Left Architectural 3D Panel (Desktop) */}
      <aside className="relative hidden flex-col justify-between border-r border-white/[0.08] bg-[#09090b] lg:col-span-6 lg:flex">
        <div className="relative z-10 flex items-center justify-between px-8 py-6">
          <Link href="/">
            <BrandMark size={26} />
          </Link>
          <span className="font-mono text-[11px] text-zinc-500">TESSEL STUDIO // WEBGL 2</span>
        </div>

        <div className="relative flex-1">
          <HeroViewport3D compact />
        </div>

        <div className="relative z-10 border-t border-white/[0.08] bg-[#09090b]/95 px-8 py-7 backdrop-blur">
          <p className="max-w-md text-sm leading-relaxed text-zinc-300">
            &ldquo;Your geometry, your AI keys, your Proposals — persisted cleanly in the cloud and
            ready wherever you open a browser.&rdquo;
          </p>
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 font-mono text-[11px] text-zinc-500">
            <span>AES-256-GCM BYOK VAULT</span>
            <span>CONTINUOUS AUTOSAVE</span>
            <span>FREE VIEWER LINKS</span>
          </div>
        </div>
      </aside>

      {/* Right Distraction-Free Auth Column */}
      <main className="flex items-center justify-center px-6 py-12 sm:px-10 lg:col-span-6">
        <Suspense
          fallback={
            <div className="flex items-center gap-2 text-xs text-zinc-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading...
            </div>
          }
        >
          <AuthForm />
        </Suspense>
      </main>
    </div>
  );
}
