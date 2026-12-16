'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { deserializeSceneHybrid } from '@/engine/core/SceneSerializer';
import { AutosaveManager, type SaveStatus } from '@/engine/core/AutosaveManager';
import { downloadSceneAs } from '@/engine/core/ModelExporter';
import { PublishModelModal, StoreInsertDrawer } from './StoreOverlays';

export interface ProjectContextProps {
  projectId: string;
  projectName: string;
  role: 'owner' | 'editor' | 'viewer';
  shareMode: 'private' | 'link_view';
  shareToken: string | null;
  proposals: Array<{ id: string; name: string; headRevisionId: string | null }>;
  activeProposalId: string | null;
  initialManifest: unknown;
  revisions: Array<{
    id: string;
    versionNumber: number;
    label: string | null;
    isCheckpoint: boolean;
    createdAt: string;
  }>;
}

export function StudioCanvas({
  userEmail,
  projectContext,
}: {
  userEmail: string;
  projectContext?: ProjectContextProps;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const editorRef = useRef<any>(null);
  const autosaveRef = useRef<AutosaveManager | null>(null);

  const isReadOnly = projectContext?.role === 'viewer';
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [saveDetail, setSaveDetail] = useState<string>(
    projectContext ? (isReadOnly ? 'Read-Only Viewer' : 'Cloud Ready') : 'Local Sandbox'
  );
  const [proposals, setProposals] = useState(projectContext?.proposals || []);
  const [activeProposalId, setActiveProposalId] = useState(
    projectContext?.activeProposalId || ''
  );
  const [shareMode, setShareMode] = useState<'private' | 'link_view'>(
    projectContext?.shareMode || 'private'
  );
  const [shareToken, setShareToken] = useState<string | null>(
    projectContext?.shareToken || null
  );
  const [shareCopied, setShareCopied] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [storeDrawerOpen, setStoreDrawerOpen] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let editorInstance: any = null;
    let cancelled = false;

    import('@/engine/ThreeJSEditor').then(async ({ ThreeJSEditor }) => {
      if (cancelled) return;
      editorInstance = new ThreeJSEditor({ container: containerRef.current });
      editorRef.current = editorInstance;
      (window as unknown as Record<string, unknown>).editor = editorInstance;
      (window as unknown as Record<string, unknown>).editorAPI = editorInstance.api;

      // Hydrate initial cloud scene if inside a project
      if (projectContext?.initialManifest) {
        try {
          await deserializeSceneHybrid(editorInstance, projectContext.initialManifest);
        } catch (err) {
          console.error('Failed to hydrate project scene:', err);
        }
      }

      // Wire persistent per-project AI chat history & agent handoff context
      if (projectContext && editorInstance.chatPanel?.setProjectContext) {
        editorInstance.chatPanel.setProjectContext({
          projectId: projectContext.projectId,
          projectName: projectContext.projectName,
          shareMode: projectContext.shareMode,
          shareToken: projectContext.shareToken,
        });
      }

      // Wire continuous 3-tier AutosaveManager for editable cloud projects
      if (projectContext && projectContext.activeProposalId && !isReadOnly) {
        const autosave = new AutosaveManager({
          projectId: projectContext.projectId,
          proposalId: projectContext.activeProposalId,
          editor: editorInstance,
          readOnly: false,
          onStatus: (status, detail) => {
            setSaveStatus(status);
            if (detail) setSaveDetail(detail);
          },
        });
        autosaveRef.current = autosave;

        // Hook every command execution/undo/redo into debounced autosave
        const prevOnChange = editorInstance.historyManager.onChange;
        editorInstance.historyManager.onChange = (info: { total?: number }) => {
          if (typeof prevOnChange === 'function') prevOnChange(info);
          if (info && (info.total || 0) > 0) {
            autosave.markDirty();
          }
        };
      }
    });

    return () => {
      cancelled = true;
      autosaveRef.current?.dispose();
      autosaveRef.current = null;
      editorInstance?.dispose();
      editorRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectContext?.projectId]);

  const handleSaveCheckpoint = async () => {
    if (!autosaveRef.current) return;
    const label = prompt('Checkpoint name (optional):', `Milestone`);
    if (label === null) return;
    await autosaveRef.current.flush({ isCheckpoint: true, label: label.trim() || undefined });
  };

  const handleSwitchProposal = async (nextProposalId: string) => {
    if (!projectContext || !editorRef.current || nextProposalId === activeProposalId) return;

    // Flush current proposal before switching
    if (autosaveRef.current && !isReadOnly) {
      await autosaveRef.current.flush({ isCheckpoint: false });
    }

    setSaveDetail('Switching proposal...');
    const resp = await fetch(
      `/api/projects/${projectContext.projectId}?proposalId=${encodeURIComponent(nextProposalId)}`
    );
    if (resp.ok) {
      const data = await resp.json();
      setActiveProposalId(nextProposalId);
      autosaveRef.current?.setProposalId(nextProposalId);
      if (data.activeRevision?.sceneManifest) {
        await deserializeSceneHybrid(editorRef.current, data.activeRevision.sceneManifest);
      }
      await fetch(`/api/projects/${projectContext.projectId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activeProposalId: nextProposalId }),
      });
      setSaveDetail('Proposal loaded');
    }
  };

  const handleCreateProposal = async () => {
    if (!projectContext || isReadOnly) return;
    const name = prompt('New Proposal name (branches from current scene):', 'Concept B');
    if (!name || !name.trim()) return;

    if (autosaveRef.current) {
      await autosaveRef.current.flush({ isCheckpoint: false });
    }

    const resp = await fetch(`/api/projects/${projectContext.projectId}/proposals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name.trim(),
        sourceProposalId: activeProposalId || undefined,
      }),
    });

    if (resp.ok) {
      const data = await resp.json();
      setProposals((prev) => [...prev, data.proposal]);
      setActiveProposalId(data.proposal.id);
      autosaveRef.current?.setProposalId(data.proposal.id);
      setSaveDetail(`Branched "${data.proposal.name}"`);
    }
  };

  const handleToggleShare = async () => {
    if (!projectContext || isReadOnly) return;
    const nextMode = shareMode === 'link_view' ? 'private' : 'link_view';
    const resp = await fetch(`/api/projects/${projectContext.projectId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shareMode: nextMode }),
    });
    if (resp.ok) {
      const data = await resp.json();
      setShareMode(data.project.shareMode);
      setShareToken(data.project.shareToken);
      if (editorRef.current?.chatPanel?.projectContext) {
        editorRef.current.chatPanel.projectContext.shareMode = data.project.shareMode;
        editorRef.current.chatPanel.projectContext.shareToken = data.project.shareToken;
      }
      if (data.project.shareMode === 'link_view' && data.project.shareToken) {
        const shareUrl = `${window.location.origin}/projects/${projectContext.projectId}?share=${data.project.shareToken}`;
        await navigator.clipboard?.writeText(shareUrl).catch(() => {});
        setShareCopied(true);
        setTimeout(() => setShareCopied(false), 3000);
      }
    }
  };

  const handleCopyShareLink = async () => {
    if (!projectContext || !shareToken) return;
    const shareUrl = `${window.location.origin}/projects/${projectContext.projectId}?share=${shareToken}`;
    await navigator.clipboard?.writeText(shareUrl).catch(() => {});
    setShareCopied(true);
    setTimeout(() => setShareCopied(false), 2500);
  };

  return (
    <div ref={containerRef} className="studio-root relative h-screen w-screen overflow-hidden">
      {/* Blender-Style Top Header Bar */}
      <header id="topBar" aria-label="Editor Header">
        <div className="topbar-left">
          <Link
            href={projectContext ? '/dashboard' : '/'}
            className="brand-title"
            style={{ textDecoration: 'none' }}
          >
            {projectContext ? '← TESSEL' : 'TESSEL'}
          </Link>
          <span className="brand-divider" />

          {projectContext && (
            <>
              <span
                style={{
                  fontSize: '12px',
                  fontWeight: 600,
                  color: '#f4f4f5',
                  maxWidth: '150px',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={projectContext.projectName}
              >
                {projectContext.projectName}
              </span>

              {proposals.length > 0 && (
                <select
                  aria-label="Active Proposal"
                  value={activeProposalId}
                  onChange={(e) => handleSwitchProposal(e.target.value)}
                  className="topbar-btn"
                  style={{ maxWidth: '130px', paddingRight: '6px' }}
                >
                  {proposals.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              )}

              {!isReadOnly && (
                <button
                  type="button"
                  onClick={handleCreateProposal}
                  className="topbar-btn"
                  title="Branch a new design Proposal (copy-on-write)"
                >
                  + Proposal
                </button>
              )}

              <span className="brand-divider" />
            </>
          )}

          {!isReadOnly && (
            <>
              <button
                type="button"
                id="addMenuTrigger"
                className="topbar-btn"
                title="Add Object or Light (Shift+A)"
              >
                + Add ▾
              </button>

              <div className="topbar-segment segmented-group btn-group" title="Transform Coordinate Space">
                <button type="button" data-space="world" className="active-mode">
                  World
                </button>
                <button type="button" data-space="local">
                  Local
                </button>
              </div>

              <div className="topbar-actions">
                <button
                  type="button"
                  id="undoBtn"
                  className="topbar-btn"
                  disabled
                  title="Undo (Ctrl+Z)"
                  aria-label="Undo"
                >
                  ↶<span className="topbar-btn-label"> Undo</span>
                </button>
                <button
                  type="button"
                  id="redoBtn"
                  className="topbar-btn"
                  disabled
                  title="Redo (Ctrl+Y / Ctrl+Shift+Z)"
                  aria-label="Redo"
                >
                  ↷<span className="topbar-btn-label"> Redo</span>
                </button>
              </div>
            </>
          )}
        </div>

        <div className="topbar-right">
          {projectContext && (
            <span
              style={{
                fontSize: '11px',
                padding: '3px 8px',
                borderRadius: '5px',
                background:
                  saveStatus === 'error'
                    ? 'rgba(239,68,68,0.15)'
                    : saveStatus === 'saving'
                      ? 'rgba(245,158,11,0.15)'
                      : 'rgba(16,185,129,0.12)',
                color:
                  saveStatus === 'error'
                    ? '#fca5a5'
                    : saveStatus === 'saving'
                      ? '#fcd34d'
                      : '#6ee7b7',
                border: '1px solid rgba(255,255,255,0.08)',
              }}
            >
              {saveDetail}
            </span>
          )}

          {projectContext && !isReadOnly && (
            <>
              <button
                type="button"
                onClick={handleSaveCheckpoint}
                className="topbar-btn"
                title="Save immutable Checkpoint & Thumbnail"
              >
                Checkpoint
              </button>

              {shareMode === 'link_view' && shareToken ? (
                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className="topbar-btn"
                  style={{ color: '#34d399', borderColor: 'rgba(52,211,153,0.4)' }}
                  title="Copy Free Read-Only Viewer Link"
                >
                  {shareCopied ? 'Link Copied!' : 'Copy Viewer Link'}
                </button>
              ) : null}

              <button
                type="button"
                onClick={handleToggleShare}
                className="topbar-btn"
                title="Toggle Public Read-Only Viewer Link"
              >
                {shareMode === 'link_view' ? 'Make Private' : 'Share'}
              </button>
            </>
          )}

          {!isReadOnly && (
            <>
              <button
                type="button"
                onClick={() => setStoreDrawerOpen((v) => !v)}
                className="topbar-btn"
                title="Insert Community Store Models into Scene"
              >
                Store
              </button>
              <button
                type="button"
                onClick={() => setPublishOpen(true)}
                className="topbar-btn"
                style={{ color: '#34d399', borderColor: 'rgba(52,211,153,0.35)' }}
                title="Publish Model to Community Store"
              >
                Publish
              </button>
              <Link
                href="/settings/keys"
                className="topbar-btn"
                title={`BYOK Keys (${userEmail})`}
                style={{ textDecoration: 'none' }}
              >
                Keys
              </Link>
            </>
          )}

          <div
            id="topbarOverflowMenu"
            className="topbar-overflow-menu"
            role="menu"
            aria-label="File and Appearance"
          >
            <button
              type="button"
              onClick={() =>
                editorRef.current &&
                downloadSceneAs(
                  editorRef.current.objects,
                  'glb',
                  projectContext?.projectName || 'model'
                )
              }
              className="topbar-btn"
              title="Export binary GLB (glTF 2.0)"
            >
              GLB
            </button>
            <button
              type="button"
              onClick={() =>
                editorRef.current &&
                downloadSceneAs(
                  editorRef.current.objects,
                  'stl',
                  projectContext?.projectName || 'model'
                )
              }
              className="topbar-btn"
              title="Export STL (3D Printing)"
            >
              STL
            </button>
            <button
              type="button"
              onClick={() =>
                editorRef.current &&
                downloadSceneAs(
                  editorRef.current.objects,
                  'obj',
                  projectContext?.projectName || 'model'
                )
              }
              className="topbar-btn"
              title="Export OBJ"
            >
              OBJ
            </button>
            <button type="button" id="saveBtn" className="topbar-btn" title="Export Scene JSON">
              JSON
            </button>
            {!isReadOnly && (
              <button type="button" id="loadBtn" className="topbar-btn" title="Import Scene JSON">
                Import
              </button>
            )}
            <button type="button" id="themeBtn" className="topbar-btn" title="Toggle Dark / Light Theme">
              Theme
            </button>
          </div>
          <button
            type="button"
            id="mobileMoreBtn"
            className="topbar-btn mobile-only-btn"
            aria-label="More actions"
            aria-expanded="false"
            title="More"
          >
            ⋯
          </button>
          {!isReadOnly && (
            <>
              <button
                type="button"
                id="mobileAiBtn"
                className="topbar-btn mobile-only-btn"
                aria-label="Toggle AI Assistant"
                aria-expanded="false"
                title="AI Assistant"
              >
                ✦ AI
              </button>
              <button
                type="button"
                id="mobileInspectorBtn"
                className="topbar-btn mobile-only-btn"
                aria-label="Toggle Inspector"
                aria-expanded="false"
                title="Toggle Inspector Panel"
              >
                ☰<span className="mobile-inspector-label"> Panels</span>
              </button>
            </>
          )}
          <input type="file" id="fileInput" style={{ display: 'none' }} accept=".json" />
        </div>
      </header>

      {/* Sculpt Mode Banner */}
      <div id="sculptModeBanner" className="sculpt-mode-banner hidden" role="status" aria-live="polite">
        <span className="sculpt-banner-dot" />
        <span id="sculptBannerText">SCULPT MODE</span>
        <button type="button" id="sculptBannerExitBtn" className="btn-compact btn-ghost">
          Exit Sculpt
        </button>
      </div>

      {/* Showcase Mode Banner */}
      <div id="showcaseBanner" className="sculpt-mode-banner hidden" role="status" aria-live="polite">
        <span className="sculpt-banner-dot" style={{ background: 'var(--success)' }} />
        <span id="showcaseBannerText">SHOWCASE MODE</span>
        <button type="button" id="showcasePlayBtn" className="btn-compact btn-ghost">
          ⏸ Pause
        </button>
        <button type="button" id="showcaseSnapBtn" className="btn-compact btn-ghost">
          PNG
        </button>
        <button type="button" id="showcaseExitBtn" className="btn-compact btn-ghost">
          Exit
        </button>
      </div>

      {/* Shift+A Floating Add Popover */}
      <div id="addPopover" className="add-popover hidden" role="menu" aria-label="Add Menu">
        <div className="popover-color-row">
          <span className="popover-color-label">New Object Color</span>
          <div className="pad-color-wrap" title="New Object Color">
            <input type="color" id="mobileColorPicker" defaultValue="#d4d4d8" aria-label="New Object Color" />
          </div>
        </div>
        <div className="popover-section">
          <div className="popover-title">Mesh</div>
          <button type="button" className="popover-item" data-quick-add="box">▢ Cube / Box</button>
          <button type="button" className="popover-item" data-quick-add="sphere">○ UV Sphere</button>
          <button type="button" className="popover-item" data-quick-add="cylinder">⌭ Cylinder</button>
          <button type="button" className="popover-item" data-quick-add="cone">△ Cone</button>
          <button type="button" className="popover-item" data-quick-add="pyramid">▲ Pyramid</button>
          <button type="button" className="popover-item" data-quick-add="torus">◎ Torus</button>
          <button type="button" className="popover-item" data-quick-add="icosahedron">⬡ Icosphere</button>
          <button type="button" className="popover-item" data-quick-add="capsule">⬭ Capsule</button>
          <button type="button" className="popover-item" data-quick-add="torusKnot">∞ Torus Knot</button>
        </div>
        <div className="popover-divider" />
        <div className="popover-section">
          <div className="popover-title">Collection</div>
          <button type="button" className="popover-item" data-quick-add="group">⊞ Empty Group</button>
        </div>
        <div className="popover-divider" />
        <div className="popover-section">
          <div className="popover-title">Light</div>
          <button type="button" className="popover-item" data-quick-light="directional">☀ Directional</button>
          <button type="button" className="popover-item" data-quick-light="point">✦ Point</button>
          <button type="button" className="popover-item" data-quick-light="spot">▽ Spot</button>
          <button type="button" className="popover-item" data-quick-light="ambient">◎ Ambient</button>
          <button type="button" className="popover-item" data-quick-light="hemisphere">◐ Hemisphere</button>
        </div>
      </div>

      {/* Left Vertical Tool Shelf (hidden in Read-Only Viewer) */}
      <aside
        id="panel"
        className="tool-shelf"
        aria-label="Tool Shelf"
        style={isReadOnly ? { display: 'none' } : undefined}
      >
        <div className="shelf-group">
          <div className="shelf-label">Edit</div>
          <button type="button" data-mode="translate" className="shelf-btn active-mode" title="Move (G)">
            <span className="shelf-icon">✥</span>
            <span className="shelf-text">Move</span>
          </button>
          <button type="button" data-mode="rotate" className="shelf-btn" title="Rotate (R)">
            <span className="shelf-icon">↻</span>
            <span className="shelf-text">Rotate</span>
          </button>
          <button type="button" data-mode="scale" className="shelf-btn" title="Scale (S)">
            <span className="shelf-icon">⤢</span>
            <span className="shelf-text">Scale</span>
          </button>
          <button type="button" id="multiSelectBtn" className="shelf-btn mobile-only-flex" title="Toggle Multi-Select Mode" aria-pressed="false">
            <span className="shelf-icon">☑</span>
            <span className="shelf-text">Multi</span>
          </button>
        </div>

        <div className="shelf-divider" />

        <div className="shelf-group">
          <div className="shelf-label">CSG</div>
          <button type="button" id="unionBtn" className="shelf-btn" disabled title="Boolean Union">
            <span className="shelf-icon">∪</span>
            <span className="shelf-text">Union</span>
          </button>
          <button type="button" id="subtractBtn" className="shelf-btn" disabled title="Boolean Subtract">
            <span className="shelf-icon">−</span>
            <span className="shelf-text">Sub</span>
          </button>
          <button type="button" id="intersectBtn" className="shelf-btn" disabled title="Boolean Intersect">
            <span className="shelf-icon">∩</span>
            <span className="shelf-text">Inter</span>
          </button>
        </div>

        <div className="shelf-divider" />

        <div className="shelf-group">
          <div className="shelf-label">View</div>
          <button type="button" id="zoomInBtn" className="shelf-btn" title="Zoom In">
            <span className="shelf-icon">+</span>
            <span className="shelf-text">In</span>
          </button>
          <button type="button" id="zoomOutBtn" className="shelf-btn" title="Zoom Out">
            <span className="shelf-icon">−</span>
            <span className="shelf-text">Out</span>
          </button>
          <button type="button" id="deleteBtn" className="shelf-btn shelf-btn-danger" title="Delete Selected (X / Del)">
            <span className="shelf-icon">✕</span>
            <span className="shelf-text">Del</span>
          </button>
        </div>
      </aside>

      {/* Bottom Quick-Add Pad (hidden in Read-Only Viewer) */}
      <div id="bottomDock" style={isReadOnly ? { display: 'none' } : undefined}>
        <div id="booleanStatus" className="status-toast status-msg" aria-live="polite" />

        <div id="quickAddPad" className="quick-add-pad" aria-label="Quick Add Objects">
          <span className="pad-label">ADD</span>
          <button type="button" className="pad-btn" data-quick-add="box" title="Add Box">▢ Box</button>
          <button type="button" className="pad-btn" data-quick-add="sphere" title="Add Sphere">○ Sphere</button>
          <button type="button" className="pad-btn" data-quick-add="cylinder" title="Add Cylinder">⌭ Cyl</button>
          <button type="button" className="pad-btn" data-quick-add="cone" title="Add Cone">△ Cone</button>
          <button type="button" className="pad-btn" data-quick-add="torus" title="Add Torus">◎ Torus</button>
          <button type="button" className="pad-btn" data-quick-add="capsule" title="Add Capsule">⬭ Capsule</button>
          <button type="button" className="pad-btn" data-quick-add="torusKnot" title="Add Torus Knot">∞ Knot</button>
          <span className="pad-sep" />
          <div className="pad-color-wrap" title="New Object Color">
            <input type="color" id="colorPicker" defaultValue="#d4d4d8" aria-label="Color" />
          </div>
          <select id="shapeSelect" className="sr-only-select" aria-label="Shape Type" defaultValue="box">
            <option value="box">Box</option>
            <option value="sphere">Sphere</option>
            <option value="cylinder">Cylinder</option>
            <option value="cone">Cone</option>
            <option value="pyramid">Pyramid</option>
            <option value="torus">Torus</option>
            <option value="icosahedron">Icosphere</option>
            <option value="capsule">Capsule</option>
            <option value="torusKnot">Torus Knot</option>
          </select>
          <button type="button" id="addBtn" className="pad-btn pad-btn-primary" title="Add selected primitive">
            + Add
          </button>
        </div>
      </div>

      {/* Mobile Backdrop */}
      <div id="mobileSheetBackdrop" className="mobile-sheet-backdrop hidden" aria-hidden="true" />

      {/* Right Outliner & Properties Sidebar (hidden in Read-Only Viewer) */}
      <aside id="rightSidebar" style={isReadOnly ? { display: 'none' } : undefined}>
        <div className="mobile-sheet-header">
          <span className="mobile-sheet-handle" aria-hidden="true" />
          <span className="mobile-sheet-title">Inspector</span>
          <div className="mobile-sheet-actions">
            <button type="button" id="mobileSheetExpandBtn" className="btn-compact btn-ghost" aria-label="Expand Panel">
              ⤢
            </button>
            <button type="button" id="mobileSheetCloseBtn" className="btn-compact btn-ghost" aria-label="Close Inspector">
              ✕
            </button>
          </div>
        </div>
        <div className="sidebar-tabs">
          <div className="segmented-group btn-group">
            <button type="button" data-right-tab="scene" className="active-mode">Outliner</button>
            <button type="button" data-right-tab="material">Material</button>
            <button type="button" data-right-tab="lighting">World</button>
            <button type="button" data-right-tab="sculpt">Sculpt</button>
            <button type="button" data-right-tab="render">Render</button>
            <button type="button" data-right-tab="ai">AI</button>
          </div>
        </div>

        <div id="sceneTabPane" className="tab-pane">
          <div id="hierarchyPanel" className="dock-section">
            <div className="hierarchy-header" id="hierarchyRootDrop">
              <div className="hierarchy-title">
                <span>Scene Collection</span>
                <span id="hierarchyCount" className="hierarchy-count">(0)</span>
              </div>
              <div className="hierarchy-header-actions">
                <button type="button" id="newGroupBtn" className="btn-compact btn-ghost">+ Group</button>
                <button type="button" id="selectAllBtn" className="btn-compact btn-ghost" disabled>All</button>
                <button type="button" id="deselectAllBtn" className="btn-compact btn-ghost" disabled>Clear</button>
              </div>
            </div>
            <div className="hierarchy-toolbar">
              <select id="parentTargetSelect" className="hierarchy-select" aria-label="Destination group" disabled>
                <option value="">Scene Root</option>
              </select>
              <button type="button" id="moveToGroupBtn" className="btn-compact btn-ghost" disabled>Move</button>
              <button type="button" id="hierarchyDeleteSelectedBtn" className="btn-compact btn-danger-compact" disabled>
                Del
              </button>
            </div>
            <div id="hierarchyList" className="hierarchy-list" />
          </div>

          <div id="info" className="dock-section">Click an object to select it</div>

          <div id="historyPanel" className="dock-section">
            <div className="hierarchy-header">
              <div className="hierarchy-title">
                <span>History</span>
                <span id="historyCount" className="hierarchy-count">(0/0)</span>
              </div>
            </div>
            <div id="historyList" className="history-list" />
          </div>
        </div>

        <div id="materialTabPane" className="tab-pane tab-pane-hidden">
          <div id="materialPanel" className="dock-section" />
        </div>

        <div id="lightingTabPane" className="tab-pane tab-pane-hidden">
          <div id="lightingPanel" className="dock-section" />
        </div>

        <div id="sculptTabPane" className="tab-pane tab-pane-hidden">
          <div id="sculptPanel" className="dock-section" />
        </div>

        <div id="renderTabPane" className="tab-pane tab-pane-hidden">
          <div id="renderPanel" className="dock-section" />
        </div>

        <div id="aiTabPane" className="tab-pane tab-pane-hidden">
          <div id="chatPanel" className="dock-section" />
        </div>
      </aside>

      {/* Bottom Status Bar */}
      <footer id="statusBar" aria-label="Shortcut Hints">
        {isReadOnly ? (
          <>
            <span>Read-Only 3D Viewer</span>
            <span>Drag to Orbit • Scroll to Zoom • Right-Drag to Pan</span>
          </>
        ) : (
          <>
            <span><kbd>Shift+A</kbd> Add</span>
            <span><kbd>G</kbd> Move</span>
            <span><kbd>R</kbd> Rotate</span>
            <span><kbd>S</kbd> Scale</span>
            <span><kbd>X</kbd> Delete</span>
            <span><kbd>Shift+Click</kbd> Multi-Select</span>
            <span><kbd>Ctrl+Z</kbd> Undo</span>
            <span><kbd>Esc</kbd> Deselect</span>
          </>
        )}
      </footer>

      {!isReadOnly && (
        <>
          <PublishModelModal
            open={publishOpen}
            onClose={() => setPublishOpen(false)}
            editorRef={editorRef}
            projectId={projectContext?.projectId}
            defaultTitle={projectContext?.projectName}
          />
          <StoreInsertDrawer
            open={storeDrawerOpen}
            onClose={() => setStoreDrawerOpen(false)}
            editorRef={editorRef}
            onInserted={() => autosaveRef.current?.markDirty()}
          />
        </>
      )}
    </div>
  );
}
