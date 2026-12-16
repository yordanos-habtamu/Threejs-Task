'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Box,
  Clock,
  ExternalLink,
  FolderPlus,
  Globe,
  Layers,
  Loader2,
  Lock,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { useSession } from '@/lib/auth-client';

interface ProjectCard {
  id: string;
  name: string;
  description: string | null;
  thumbnailHash: string | null;
  shareMode: 'private' | 'link_view';
  shareToken: string | null;
  objectCount: number;
  updatedAt: string;
  createdAt: string;
}

export default function DashboardPage() {
  const router = useRouter();
  const { data: session, isPending } = useSession();
  const [projects, setProjects] = useState<ProjectCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadProjects = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await fetch('/api/projects');
      if (resp.ok) {
        const data = await resp.json();
        setProjects(data.projects || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (session?.user) {
      loadProjects();
    } else if (!isPending) {
      setLoading(false);
    }
  }, [session, isPending, loadProjects]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newName.trim() || `Untitled Project ${projects.length + 1}`;
    setCreating(true);
    setError(null);

    try {
      const resp = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: title }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data.error || 'Could not create project.');
        setCreating(false);
        return;
      }
      router.push(`/projects/${data.project.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create project.');
      setCreating(false);
    }
  };

  const handleCopyViewerLink = async (project: ProjectCard) => {
    if (!project.shareToken) return;
    const url = `${window.location.origin}/projects/${project.id}?share=${project.shareToken}`;
    await navigator.clipboard?.writeText(url).catch(() => {});
  };

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Delete project "${name}" and all its proposals?`)) return;
    const resp = await fetch(`/api/projects/${id}`, { method: 'DELETE' });
    if (resp.ok) {
      setProjects((prev) => prev.filter((p) => p.id !== id));
    }
  };

  const filtered = projects.filter((p) =>
    p.name.toLowerCase().includes(search.trim().toLowerCase())
  );

  if (!isPending && !session?.user) {
    return (
      <div className="min-h-screen bg-[#09090b] text-zinc-100">
        <Navbar />
        <main className="mx-auto max-w-xl px-4 py-24 text-center">
          <FolderPlus className="mx-auto h-10 w-10 text-emerald-400" />
          <h1 className="mt-4 text-2xl font-bold text-white">Sign in to access your Projects</h1>
          <p className="mt-2 text-sm text-zinc-400">
            Create long-lived 3D projects with automatic cloud saving, branching Proposals, and
            shareable Viewer links.
          </p>
          <Link
            href="/login"
            className="mt-6 inline-flex rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-emerald-400"
          >
            Sign In / Create Account
          </Link>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100">
      <Navbar />

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">Projects Hub</h1>
            <p className="mt-1 text-sm text-zinc-400">
              Every project autosaves continuously to Neon Postgres with deduplicated binary GLB
              storage and branching Proposals.
            </p>
          </div>

          <form onSubmit={handleCreate} className="flex w-full gap-2 sm:w-auto">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New project name..."
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white placeholder-zinc-500 outline-none focus:border-emerald-500 sm:w-56"
            />
            <button
              type="submit"
              disabled={creating}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-60"
            >
              {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              New Project
            </button>
          </form>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
            {error}
          </div>
        )}

        {/* Search & Filter Bar */}
        <div className="mt-7 flex items-center justify-between gap-4">
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-zinc-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search projects..."
              className="w-full rounded-lg border border-zinc-800 bg-[#111114] py-2 pr-3 pl-9 text-sm text-white placeholder-zinc-500 outline-none focus:border-zinc-700"
            />
          </div>
          <span className="text-xs text-zinc-500">
            {filtered.length} {filtered.length === 1 ? 'project' : 'projects'}
          </span>
        </div>

        {/* Project Grid */}
        {loading ? (
          <div className="mt-10 flex items-center gap-2 text-sm text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading your workspace...
          </div>
        ) : filtered.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-dashed border-zinc-800 bg-[#111114]/60 p-12 text-center">
            <Box className="mx-auto h-10 w-10 text-zinc-600" />
            <h2 className="mt-4 text-base font-semibold text-white">No projects yet</h2>
            <p className="mt-1 text-sm text-zinc-400">
              Create your first cloud 3D project above to start modeling with continuous autosave
              and Proposals.
            </p>
          </div>
        ) : (
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((project) => (
              <div
                key={project.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-zinc-800/90 bg-[#111114] transition hover:border-zinc-700"
              >
                <Link
                  href={`/projects/${project.id}`}
                  className="relative flex h-40 items-center justify-center bg-zinc-950"
                >
                  {project.thumbnailHash ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`/api/blobs/${project.thumbnailHash}`}
                      alt={project.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-2 text-zinc-600">
                      <Box className="h-9 w-9 transition group-hover:scale-105 group-hover:text-emerald-400" />
                      <span className="font-mono text-[11px]">3D WORKSPACE</span>
                    </div>
                  )}

                  <span className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950/85 px-2 py-0.5 text-[10px] font-medium text-zinc-300 backdrop-blur">
                    {project.shareMode === 'link_view' ? (
                      <>
                        <Globe className="h-3 w-3 text-emerald-400" /> Shared Viewer
                      </>
                    ) : (
                      <>
                        <Lock className="h-3 w-3 text-zinc-500" /> Private
                      </>
                    )}
                  </span>
                </Link>

                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <Link
                      href={`/projects/${project.id}`}
                      className="block truncate text-base font-semibold text-white hover:text-emerald-400"
                    >
                      {project.name}
                    </Link>
                    <div className="mt-2 flex items-center gap-4 text-xs text-zinc-400">
                      <span className="inline-flex items-center gap-1">
                        <Layers className="h-3.5 w-3.5 text-zinc-500" />
                        {project.objectCount} objects
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-zinc-500" />
                        {new Date(project.updatedAt).toLocaleDateString()}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-zinc-800/80 pt-3">
                    <Link
                      href={`/projects/${project.id}`}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 hover:text-emerald-300"
                    >
                      Open Studio
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>

                    <div className="flex items-center gap-2">
                      {project.shareMode === 'link_view' && project.shareToken && (
                        <button
                          type="button"
                          onClick={() => handleCopyViewerLink(project)}
                          className="rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] font-medium text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
                        >
                          Copy Viewer Link
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDelete(project.id, project.name)}
                        title="Delete project"
                        className="rounded-md p-1.5 text-zinc-500 transition hover:bg-red-500/10 hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
