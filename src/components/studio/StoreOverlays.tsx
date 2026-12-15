'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Box, CheckCircle2, Loader2, Plus, Search, Upload, X } from 'lucide-react';
import {
  captureViewportPng,
  computeSceneMeshStats,
  exportGroupToGLB,
  insertStoreModelIntoEditor,
} from '@/engine/core/ModelExporter';
import { serializeSceneHybrid } from '@/engine/core/SceneSerializer';

interface StoreModelItem {
  id: string;
  slug: string;
  title: string;
  category: string;
  license: string;
  glbBlobHash: string;
  thumbnailHash: string | null;
  authorName: string;
}

export function PublishModelModal({
  open,
  onClose,
  editorRef,
  projectId,
  defaultTitle,
}: {
  open: boolean;
  onClose: () => void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  editorRef: React.MutableRefObject<any>;
  projectId?: string;
  defaultTitle?: string;
}) {
  const [title, setTitle] = useState(defaultTitle || 'My 3D Model');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Props');
  const [license, setLicense] = useState<'CC0' | 'CC-BY'>('CC0');
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [publishedSlug, setPublishedSlug] = useState<string | null>(null);

  if (!open) return null;

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    const editor = editorRef.current;
    if (!editor) return;

    setPublishing(true);
    setError(null);

    try {
      const stats = computeSceneMeshStats(editor.objects);
      if (stats.objectCount === 0) {
        throw new Error('Add at least one 3D mesh to the scene before publishing.');
      }

      // 1. Export clean GLB + upload to content-addressed blob store
      const glbBytes = await exportGroupToGLB(editor.objects);
      const glbResp = await fetch('/api/blobs', {
        method: 'POST',
        headers: {
          'Content-Type': 'model/gltf-binary',
          'x-blob-format': 'glb',
        },
        body: glbBytes.buffer as ArrayBuffer,
      });
      if (!glbResp.ok) throw new Error('Failed to upload 3D GLB package.');
      const { sha256: glbBlobHash } = await glbResp.json();

      // 2. Capture studio viewport PNG thumbnail
      let thumbnailHash: string | null = null;
      const pngBytes = await captureViewportPng(editor.renderer);
      if (pngBytes) {
        const pngResp = await fetch('/api/blobs', {
          method: 'POST',
          headers: { 'Content-Type': 'image/png', 'x-blob-format': 'png' },
          body: pngBytes.buffer as ArrayBuffer,
        });
        if (pngResp.ok) {
          const uploaded = await pngResp.json();
          thumbnailHash = uploaded.sha256 || null;
        }
      }

      // 3. Serialize editable hybrid manifest so community users can Remix cleanly
      const hybrid = await serializeSceneHybrid(editor);
      if (hybrid.blobHashes.length > 0) {
        const checkResp = await fetch('/api/blobs/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ hashes: hybrid.blobHashes }),
        });
        if (checkResp.ok) {
          const { missing } = (await checkResp.json()) as { missing: string[] };
          for (const h of missing) {
            const bytes = hybrid.blobs.get(h);
            if (!bytes) continue;
            await fetch('/api/blobs', {
              method: 'POST',
              headers: {
                'Content-Type': 'model/gltf-binary',
                'x-blob-format': 'glb',
                'x-blob-sha256': h,
              },
              body: bytes.buffer as ArrayBuffer,
            });
          }
        }
      }

      // 4. Publish Store record
      const pubResp = await fetch('/api/store/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          description,
          category,
          license,
          visibility: 'public',
          glbBlobHash,
          thumbnailHash,
          sourceProjectId: projectId || null,
          sceneManifest: hybrid.manifest,
          meshStats: stats,
        }),
      });
      const pubData = await pubResp.json();
      if (!pubResp.ok) throw new Error(pubData.error || 'Publish failed.');

      setPublishedSlug(pubData.model.slug);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish model.');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-[#111114] p-6 text-zinc-100 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <Upload className="h-4 w-4 text-emerald-400" />
            Publish to Community Store
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {publishedSlug ? (
          <div className="mt-6 space-y-4 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
            <div>
              <p className="text-base font-semibold text-white">Published to Model Store!</p>
              <p className="mt-1 text-xs text-zinc-400">
                Anyone can now preview your model in 3D, download GLB, or Remix it in Studio.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2">
              <Link
                href={`/store/${publishedSlug}`}
                className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
              >
                View in Store
              </Link>
              <button
                type="button"
                onClick={() => {
                  setPublishedSlug(null);
                  onClose();
                }}
                className="rounded-lg border border-zinc-800 bg-zinc-900 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
              >
                Back to Studio
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handlePublish} className="mt-4 space-y-4">
            {error && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {error}
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">Model Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">Description</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                placeholder="Describe topology, inspiration, or intended use..."
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white placeholder-zinc-500 outline-none focus:border-emerald-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                >
                  {['Props', 'Architecture', 'Characters', 'Mechanical', 'Sci-Fi', '3D Print', 'Other'].map(
                    (c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">License</label>
                <select
                  value={license}
                  onChange={(e) => setLicense(e.target.value as 'CC0' | 'CC-BY')}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                >
                  <option value="CC0">CC0 (Public Domain)</option>
                  <option value="CC-BY">CC-BY (Attribution)</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={publishing}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-60"
            >
              {publishing && <Loader2 className="h-4 w-4 animate-spin" />}
              {publishing ? 'Packaging GLB & Thumbnail...' : 'Publish Model'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export function StoreInsertDrawer({
  open,
  onClose,
  editorRef,
  onInserted,
}: {
  open: boolean;
  onClose: () => void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  editorRef: React.MutableRefObject<any>;
  onInserted?: () => void;
}) {
  const [q, setQ] = useState('');
  const [models, setModels] = useState<StoreModelItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [insertingId, setInsertingId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    const params = new URLSearchParams({ limit: '24' });
    if (q.trim()) params.set('q', q.trim());
    fetch(`/api/store/models?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : { models: [] }))
      .then((data) => setModels(data.models || []))
      .finally(() => setLoading(false));
  }, [open, q]);

  if (!open) return null;

  const handleInsert = async (m: StoreModelItem) => {
    if (!editorRef.current) return;
    setInsertingId(m.id);
    try {
      await insertStoreModelIntoEditor(
        editorRef.current,
        `/api/blobs/${m.glbBlobHash}`,
        m.title
      );
      onInserted?.();
      onClose();
    } finally {
      setInsertingId(null);
    }
  };

  return (
    <div className="fixed top-[38px] right-0 bottom-[24px] z-[900] flex w-80 flex-col border-l border-zinc-800 bg-[#111114] text-zinc-100 shadow-2xl">
      <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
        <span className="text-xs font-semibold tracking-wider uppercase text-zinc-200">
          Community Store Assets
        </span>
        <button
          type="button"
          onClick={onClose}
          className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="border-b border-zinc-800 p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-zinc-500" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search community models..."
            className="w-full rounded-md border border-zinc-800 bg-zinc-950 py-1.5 pr-2.5 pl-8 text-xs text-white placeholder-zinc-500 outline-none focus:border-emerald-500"
          />
        </div>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
        {loading ? (
          <div className="flex items-center gap-2 p-4 text-xs text-zinc-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Loading assets...
          </div>
        ) : models.length === 0 ? (
          <div className="p-6 text-center text-xs text-zinc-500">
            No published models found. Publish your own from the topbar!
          </div>
        ) : (
          models.map((m) => (
            <div
              key={m.id}
              className="flex items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-950/70 p-2.5"
            >
              <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded bg-zinc-900">
                {m.thumbnailHash ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`/api/blobs/${m.thumbnailHash}`}
                    alt={m.title}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Box className="h-5 w-5 text-zinc-600" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-medium text-white">{m.title}</div>
                <div className="text-[10px] text-zinc-500">
                  {m.category} • {m.license}
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleInsert(m)}
                disabled={insertingId === m.id}
                className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 ring-1 ring-emerald-500/30 hover:bg-emerald-500/25"
              >
                {insertingId === m.id ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Plus className="h-3 w-3" />
                )}
                Insert
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
