import { serializeSceneHybrid } from './SceneSerializer';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'offline' | 'error';

const IDB_NAME = 'forma_3d_studio_recovery';
const IDB_STORE = 'project_drafts';

function openRecoveryDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function writeLocalDraft(
  projectId: string,
  proposalId: string,
  manifest: unknown
): Promise<void> {
  try {
    const db = await openRecoveryDB();
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put({
      key: `${projectId}:${proposalId}`,
      manifest,
      updatedAt: Date.now(),
    });
  } catch {
    // IndexedDB unavailable in private browsing; ignore gracefully
  }
}

export async function clearLocalDraft(projectId: string, proposalId: string): Promise<void> {
  try {
    const db = await openRecoveryDB();
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).delete(`${projectId}:${proposalId}`);
  } catch {}
}

export class AutosaveManager {
  private projectId: string;
  private proposalId: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private editor: any;
  private readOnly: boolean;
  private onStatus: (status: SaveStatus, detail?: string) => void;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private saving = false;
  private pending = false;

  constructor(params: {
    projectId: string;
    proposalId: string;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    editor: any;
    readOnly: boolean;
    onStatus: (status: SaveStatus, detail?: string) => void;
  }) {
    this.projectId = params.projectId;
    this.proposalId = params.proposalId;
    this.editor = params.editor;
    this.readOnly = params.readOnly;
    this.onStatus = params.onStatus;
  }

  setProposalId(proposalId: string) {
    this.proposalId = proposalId;
  }

  markDirty() {
    if (this.readOnly) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.flush({ isCheckpoint: false });
    }, 3500);
  }

  async flush(options: { isCheckpoint?: boolean; label?: string } = {}) {
    if (this.readOnly) return;
    if (this.saving) {
      this.pending = true;
      return;
    }

    this.saving = true;
    this.onStatus('saving', options.isCheckpoint ? 'Saving checkpoint...' : 'Saving...');

    try {
      const serialized = await serializeSceneHybrid(this.editor);

      // Tier 1: Instant local IndexedDB crash-recovery draft
      await writeLocalDraft(this.projectId, this.proposalId, serialized.manifest);

      // Tier 2: Check which binary GLB blobs are missing on server (SHA-256 dedup)
      if (serialized.blobHashes.length > 0) {
        const checkResp = await fetch('/api/blobs/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ hashes: serialized.blobHashes }),
        });

        if (checkResp.ok) {
          const { missing } = (await checkResp.json()) as { missing: string[] };
          for (const hash of missing) {
            const bytes = serialized.blobs.get(hash);
            if (!bytes) continue;
            await fetch('/api/blobs', {
              method: 'POST',
              headers: {
                'Content-Type': 'model/gltf-binary',
                'x-blob-format': 'glb',
                'x-blob-sha256': hash,
              },
              body: bytes.buffer as ArrayBuffer,
            });
          }
        }
      }

      // Capture lightweight thumbnail PNG on checkpoints or first save
      let thumbnailHash: string | null = null;
      if (options.isCheckpoint && this.editor?.renderer?.domElement) {
        try {
          const canvas = this.editor.renderer.domElement as HTMLCanvasElement;
          const pngBlob: Blob | null = await new Promise((res) =>
            canvas.toBlob((b) => res(b), 'image/png', 0.8)
          );
          if (pngBlob && pngBlob.size > 0 && pngBlob.size < 2 * 1024 * 1024) {
            const uploadResp = await fetch('/api/blobs', {
              method: 'POST',
              headers: {
                'Content-Type': 'image/png',
                'x-blob-format': 'png',
              },
              body: await pngBlob.arrayBuffer(),
            });
            if (uploadResp.ok) {
              const uploaded = await uploadResp.json();
              thumbnailHash = uploaded.sha256 || null;
            }
          }
        } catch {
          // Non-fatal thumbnail skip
        }
      }

      // Tier 3: Save compact manifest to Neon Postgres
      const resp = await fetch(
        `/api/projects/${this.projectId}/proposals/${this.proposalId}/autosave`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sceneManifest: serialized.manifest,
            blobHashes: serialized.blobHashes,
            objectCount: serialized.objectCount,
            thumbnailHash,
            isCheckpoint: Boolean(options.isCheckpoint),
            label: options.label,
          }),
        }
      );

      if (!resp.ok) {
        throw new Error(`Autosave failed (${resp.status})`);
      }

      await clearLocalDraft(this.projectId, this.proposalId);
      const timeStr = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      this.onStatus(
        'saved',
        options.isCheckpoint ? `Checkpoint saved (${timeStr})` : `Saved ${timeStr}`
      );
    } catch (err) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        this.onStatus('offline', 'Offline — cached locally');
      } else {
        this.onStatus(
          'error',
          err instanceof Error ? err.message : 'Save failed (cached locally)'
        );
      }
    } finally {
      this.saving = false;
      if (this.pending) {
        this.pending = false;
        this.markDirty();
      }
    }
  }

  dispose() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
