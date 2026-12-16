'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { signOut, useSession } from '@/lib/auth-client';
import { BrandMark } from '@/components/BrandMark';

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session, isPending } = useSession();

  const handleSignOut = async () => {
    await signOut();
    router.push('/login');
    router.refresh();
  };

  const navLink = (href: string, label: string) => {
    const active = pathname === href || (href !== '/' && pathname.startsWith(href));
    return (
      <Link
        href={href}
        className={`rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors ${
          active
            ? 'bg-white/[0.08] text-white'
            : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100'
        }`}
      >
        {label}
      </Link>
    );
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.07] bg-[#09090b]/85 backdrop-blur-xl">
      <div className="mx-auto flex h-15 max-w-7xl items-center justify-between px-5 sm:px-8">
        <div className="flex items-center gap-8">
          <Link href="/" className="transition-opacity hover:opacity-90">
            <BrandMark size={26} />
          </Link>

          <nav className="hidden items-center gap-1 md:flex">
            {navLink('/dashboard', 'Projects')}
            {navLink('/store', 'Model Store')}
            {navLink('/studio', 'Sandbox')}
            {navLink('/settings/keys', 'BYOK Keys')}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {isPending ? (
            <div className="h-8 w-20 animate-pulse rounded-md bg-zinc-900" />
          ) : session?.user ? (
            <>
              <span className="hidden font-mono text-xs text-zinc-400 lg:inline">
                {session.user.email}
              </span>
              <Link
                href="/dashboard"
                className="rounded-md bg-zinc-100 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-white"
              >
                Open Workspace
              </Link>
              <button
                type="button"
                onClick={handleSignOut}
                title="Sign out"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/[0.08] text-zinc-400 transition hover:border-white/20 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="px-3 py-1.5 text-[13px] font-medium text-zinc-300 transition hover:text-white"
              >
                Sign in
              </Link>
              <Link
                href="/login?mode=signup"
                className="rounded-md bg-[#f4f4f5] px-3.5 py-1.5 text-[13px] font-semibold text-zinc-950 transition hover:bg-white"
              >
                Start building
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
