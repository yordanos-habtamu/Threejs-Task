'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Download,
  GitFork,
  Heart,
  Layers,
  Loader2,
  Scale,
  Triangle,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { ModelViewer3D } from '@/components/store/ModelViewer3D';

interface StoreModelDetail {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  category: string;
  tags: string[];
  license: string;
  glbBlobHash: string;
  meshStats: { triangles?: number; vertices?: number; objectCount?: number };
  likesCount: number;
  downloadsCount: number;
  remixCount: number;
  authorName: string;
  createdAt: string;
}

export default function StoreModelDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = use(params);
  const router = useRouter();
  const [model, setModel] = useState<StoreModelDetail | null>(null);
  const [liked, setLiked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [remixing, setRemixing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/store/models/${encodeURIComponent(slug)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.model) {
          setModel(data.model);
          setLiked(Boolean(data.likedByMe));
        }
      })
      .finally(() => setLoading(false));
  }, [slug]);

  const handleLike = async () => {
    if (!model) return;
    const resp = await fetch(`/api/store/models/${encodeURIComponent(model.slug)}/like`, {
      method: 'POST',
    });
    if (resp.status === 401) {
      router.push('/login');
      return;
    }
    if (resp.ok) {
      const data = await resp.json();
      setLiked(data.liked);
      setModel((prev) => (prev ? { ...prev, likesCount: data.likesCount } : prev));
    }
  };

  const handleRemix = async () => {
    if (!model) return;
    setRemixing(true);
    setStatusMsg(null);
    try {
      const resp = await fetch(`/api/store/models/${encodeURIComponent(model.slug)}/remix`, {
        method: 'POST',
      });
      if (resp.status === 401) {
        router.push('/login');
        return;
      }
      const data = await resp.json();
      if (!resp.ok) {
        setStatusMsg(data.error || 'Remix failed.');
        setRemixing(false);
        return;
      }
      router.push(`/projects/${data.projectId}`);
    } catch {
      setStatusMsg('Could not remix model.');
      setRemixing(false);
    }
  };

  const handleDownload = async () => {
    if (!model) return;
    const resp = await fetch(`/api/store/models/${encodeURIComponent(model.slug)}/download`, {
      method: 'POST',
    });
    if (resp.ok) {
      const data = await resp.json();
      setModel((prev) => (prev ? { ...prev, downloadsCount: data.downloadsCount } : prev));
      const a = document.createElement('a');
      a.href = data.blobUrl;
      a.download = data.filename;
      a.click();
    }
  };

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100">
      <Navbar />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <Link
          href="/store"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Model Store
        </Link>

        {loading ? (
          <div className="mt-12 flex items-center gap-2 text-sm text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading model...
          </div>
        ) : !model ? (
          <div className="mt-12 rounded-2xl border border-zinc-800 bg-[#111114] p-12 text-center text-sm text-zinc-400">
            Model not found.
          </div>
        ) : (
          <div className="mt-5 grid gap-8 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <ModelViewer3D glbUrl={`/api/blobs/${model.glbBlobHash}`} />
            </div>

            <div className="flex flex-col justify-between rounded-2xl border border-zinc-800 bg-[#111114] p-6 lg:col-span-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                    {model.category}
                  </span>
                  <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                    {model.license}
                  </span>
                </div>

                <h1 className="mt-3 text-2xl font-bold text-white">{model.title}</h1>
                <p className="mt-1 text-xs text-zinc-400">Published by {model.authorName}</p>

                {model.description && (
                  <p className="mt-4 text-sm leading-relaxed text-zinc-300">
                    {model.description}
                  </p>
                )}

                <div className="mt-6 grid grid-cols-3 gap-2 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 text-center">
                  <div>
                    <Triangle className="mx-auto h-3.5 w-3.5 text-zinc-500" />
                    <div className="mt-1 font-mono text-xs font-semibold text-white">
                      {(model.meshStats?.triangles || 0).toLocaleString()}
                    </div>
                    <div className="text-[10px] text-zinc-500">Triangles</div>
                  </div>
                  <div>
                    <Layers className="mx-auto h-3.5 w-3.5 text-zinc-500" />
                    <div className="mt-1 font-mono text-xs font-semibold text-white">
                      {model.meshStats?.objectCount || 0}
                    </div>
                    <div className="text-[10px] text-zinc-500">Meshes</div>
                  </div>
                  <div>
                    <Scale className="mx-auto h-3.5 w-3.5 text-zinc-500" />
                    <div className="mt-1 font-mono text-xs font-semibold text-white">
                      {model.license}
                    </div>
                    <div className="text-[10px] text-zinc-500">License</div>
                  </div>
                </div>
              </div>

              <div className="mt-6 space-y-2.5">
                {statusMsg && (
                  <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                    {statusMsg}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleRemix}
                  disabled={remixing}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-60"
                >
                  {remixing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <GitFork className="h-4 w-4" />
                  )}
                  Remix in 3D Studio ({model.remixCount})
                </button>

                <button
                  type="button"
                  onClick={handleDownload}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900 py-2.5 text-sm font-medium text-zinc-200 transition hover:bg-zinc-800"
                >
                  <Download className="h-4 w-4" />
                  Download GLB ({model.downloadsCount})
                </button>

                <button
                  type="button"
                  onClick={handleLike}
                  className={`flex w-full items-center justify-center gap-2 rounded-lg border py-2 text-xs font-semibold transition ${
                    liked
                      ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:bg-zinc-900'
                  }`}
                >
                  <Heart className={`h-3.5 w-3.5 ${liked ? 'fill-current' : ''}`} />
                  {liked ? 'Liked' : 'Like Model'} ({model.likesCount})
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
