'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Box, FolderKanban, KeyRound, LogOut, Sparkles, Store, User as UserIcon } from 'lucide-react';
import { signOut, useSession } from '@/lib/auth-client';

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session, isPending } = useSession();

  const handleSignOut = async () => {
    await signOut();
    router.push('/login');
    router.refresh();
  };

  const navLink = (href: string, label: string, icon: React.ReactNode) => {
    const active = pathname === href;
    return (
      <Link
        href={href}
        className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
          active
            ? 'bg-zinc-800 text-white'
            : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100'
        }`}
      >
        {icon}
        {label}
      </Link>
    );
  };

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-[#09090b]/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight text-white">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
              <Box className="h-4 w-4" />
            </span>
            <span className="text-sm font-bold tracking-wider">3D STUDIO</span>
            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-400">
              PHASE 3
            </span>
          </Link>

          <nav className="hidden items-center gap-1 sm:flex">
            {navLink('/dashboard', 'Projects', <FolderKanban className="h-3.5 w-3.5" />)}
            {navLink('/store', 'Model Store', <Store className="h-3.5 w-3.5" />)}
            {navLink('/studio', 'Sandbox', <Sparkles className="h-3.5 w-3.5" />)}
            {navLink('/settings/keys', 'BYOK Keys', <KeyRound className="h-3.5 w-3.5" />)}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {isPending ? (
            <div className="h-8 w-24 animate-pulse rounded-md bg-zinc-800" />
          ) : session?.user ? (
            <>
              <div className="hidden items-center gap-2 rounded-md border border-zinc-800 bg-zinc-900/70 px-2.5 py-1 text-xs text-zinc-300 md:flex">
                <UserIcon className="h-3.5 w-3.5 text-zinc-400" />
                <span className="max-w-[160px] truncate">{session.user.email}</span>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-800 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className="rounded-md bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400"
            >
              Sign In
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
