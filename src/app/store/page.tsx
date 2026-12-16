'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Box, Download, GitFork, Heart, Loader2, Search, Sparkles } from 'lucide-react';
import { Navbar } from '@/components/Navbar';

interface StoreModelCard {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  category: string;
  license: string;
  glbBlobHash: string;
  thumbnailHash: string | null;
  meshStats: { triangles?: number; vertices?: number; objectCount?: number };
  likesCount: number;
  downloadsCount: number;
  remixCount: number;
  authorName: string;
  createdAt: string;
}

const CATEGORIES = [
  'All',
  'Props',
  'Architecture',
  'Characters',
  'Mechanical',
  'Sci-Fi',
  '3D Print',
  'Other',
];

export default function CommunityStorePage() {
  const [models, setModels] = useState<StoreModelCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('All');
  const [sort, setSort] = useState('newest');

  const fetchModels = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (category !== 'All') params.set('category', category);
      params.set('sort', sort);
      const resp = await fetch(`/api/store/models?${params.toString()}`);
      if (resp.ok) {
        const data = await resp.json();
        setModels(data.models || []);
      }
    } finally {
      setLoading(false);
    }
  }, [q, category, sort]);

  useEffect(() => {
    const t = setTimeout(fetchModels, 200);
    return () => clearTimeout(t);
  }, [fetchModels]);

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100">
      <Navbar />

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
              <Sparkles className="h-3 w-3" />
              Community-First 3D Library
            </div>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-white">Model Store</h1>
            <p className="mt-1 text-sm text-zinc-400">
              Explore, preview in 3D, download GLB, or Remix community models directly in 3D Studio.
            </p>
          </div>

          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400"
          >
            Publish from Studio
          </Link>
        </div>

        {/* Search & Filters */}
        <div className="mt-7 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full max-w-md">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-zinc-500" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search 3D models..."
              className="w-full rounded-lg border border-zinc-800 bg-[#111114] py-2 pr-3 pl-9 text-sm text-white placeholder-zinc-500 outline-none focus:border-emerald-500"
            />
          </div>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            aria-label="Sort models"
            className="rounded-lg border border-zinc-800 bg-[#111114] px-3 py-2 text-sm text-zinc-200 outline-none focus:border-emerald-500"
          >
            <option value="newest">Newest</option>
            <option value="trending">Most Liked</option>
            <option value="remixes">Most Remixed</option>
            <option value="downloads">Most Downloaded</option>
          </select>
        </div>

        {/* Category Pills */}
        <div className="mt-4 flex flex-wrap gap-2">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                category === cat
                  ? 'bg-emerald-500 text-zinc-950'
                  : 'border border-zinc-800 bg-[#111114] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Grid */}
        {loading ? (
          <div className="mt-12 flex items-center gap-2 text-sm text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading Community Store...
          </div>
        ) : models.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-dashed border-zinc-800 bg-[#111114]/60 p-14 text-center">
            <Box className="mx-auto h-10 w-10 text-zinc-600" />
            <h2 className="mt-4 text-base font-semibold text-white">No models published yet</h2>
            <p className="mt-1 text-sm text-zinc-400">
              Be the first creator! Open any project in 3D Studio and click{' '}
              <strong className="text-zinc-200">Publish</strong> to share your model here.
            </p>
            <Link
              href="/dashboard"
              className="mt-5 inline-flex rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
            >
              Open Projects Hub
            </Link>
          </div>
        ) : (
          <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {models.map((m) => (
              <Link
                key={m.id}
                href={`/store/${m.slug}`}
                className="group flex flex-col overflow-hidden rounded-2xl border border-zinc-800/90 bg-[#111114] transition hover:border-emerald-500/40"
              >
                <div className="relative flex h-48 items-center justify-center bg-zinc-950">
                  {m.thumbnailHash ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`/api/blobs/${m.thumbnailHash}`}
                      alt={m.title}
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <Box className="h-10 w-10 text-zinc-700" />
                  )}
                  <span className="absolute top-3 left-3 rounded bg-zinc-950/85 px-2 py-0.5 font-mono text-[10px] text-zinc-300 ring-1 ring-zinc-800">
                    {m.category}
                  </span>
                  <span className="absolute top-3 right-3 rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300 ring-1 ring-emerald-500/30">
                    {m.license}
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <h2 className="truncate text-base font-semibold text-white group-hover:text-emerald-400">
                      {m.title}
                    </h2>
                    <p className="mt-0.5 text-xs text-zinc-500">by {m.authorName}</p>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-zinc-800/80 pt-3 text-xs text-zinc-400">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1">
                        <Heart className="h-3.5 w-3.5 text-rose-400" /> {m.likesCount}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <GitFork className="h-3.5 w-3.5 text-emerald-400" /> {m.remixCount}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Download className="h-3.5 w-3.5 text-sky-400" /> {m.downloadsCount}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-zinc-500">
                      {(m.meshStats?.triangles || 0).toLocaleString()} tris
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
