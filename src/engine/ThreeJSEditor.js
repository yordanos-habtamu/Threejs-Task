import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';

import { ObjectManager } from './core/ObjectManager.js';
import { SelectionManager } from './core/SelectionManager.js';
import { MaterialManager, TEXTURE_SLOTS } from './core/MaterialManager.js';
import { LightingManager, LIGHTING_PRESETS } from './core/LightingManager.js';
import { SculptManager } from './core/SculptManager.js';
import { HistoryManager } from './core/HistoryManager.js';
import {
  CreateObjectCommand,
  DeleteObjectsCommand,
  TransformCommand,
  RenameObjectCommand,
  VisibilityCommand,
  LockCommand,
  ReparentCommand,
  BooleanReplaceCommand,
  BooleanSubtractCommand,
  MaterialAssignmentCommand,
  SharedMaterialPropertyCommand,
  SaveLibraryMaterialCommand,
  DeleteLibraryMaterialCommand,
  CreateLightCommand,
  DeleteLightCommand,
  LightPropertyCommand,
  LightingStateCommand,
  SculptStrokeCommand,
  SubdivideGeometryCommand
} from './core/Commands.js';
import { subdivideGeometry, getMeshStats } from './geometry/Subdivision.js';
import { HierarchyPanel } from './ui/HierarchyPanel.js';
import { HistoryPanel } from './ui/HistoryPanel.js';
import { MaterialEditorPanel } from './ui/MaterialEditorPanel.js';
import { LightingEditorPanel } from './ui/LightingEditorPanel.js';
import { SculptPanel } from './ui/SculptPanel.js';
import { RenderPanel } from './ui/RenderPanel.js';
import { ChatPanel } from './ui/ChatPanel.js';
import { RenderManager } from './core/RenderManager.js';
import { generateProceduralTexture } from './core/ProceduralTextures.js';
import { updateShaderUniforms } from './core/CustomShaders.js';
import { EditorAPI } from './core/EditorAPI.js';
import { EditorBridgeClient } from './core/EditorBridgeClient.js';

/**
 * Escapes HTML special characters for safe rendering inside #info.
 * @param {string} value
 * @returns {string}
 */
function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export class ThreeJSEditor {
  constructor(options = {}) {
    this._container = options.container || null;
    this._disposed = false;
    this._rafId = null;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      60,
      window.innerWidth / window.innerHeight,
      0.1,
      2000
    );
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true
    });
    this._lastFrameTime = performance.now();
    this.objects = new THREE.Group();
    this.objects.name = 'SceneObjects';

    this.objectManager = new ObjectManager(this.objects);
    this.materialManager = new MaterialManager(this.objectManager);
    this.historyManager = new HistoryManager({
      objectManager: this.objectManager,
      maxHistory: 50
    });

    this._pointerDownPos = null;
    this._gizmoClickedOnDown = false;
    this._wasGizmoDragging = false;
    this._activePointers = new Set();
    this._multiSelectMode = false;
    this._materialSlotIndex = 'all';
    this._materialSharedMode = false;
    this._liveMaterialSession = null;
    this._liveLightBefore = null;
    this._liveEnvBefore = null;
    this._lightDragBefore = null;

    this._init();
  }

  _init() {
    this._setupRenderer();
    this._setupCamera();
    this._setupLightsAndHelpers();
    this._setupControls();
    this._setupSelection();
    this._setupHierarchyPanel();
    this._setupHistoryPanel();
    this._setupMaterialPanel();
    this._setupLightingPanel();
    this._setupSculpt();
    this._setupRender();
    this._setupAI();
    this._bindUI();
    this._syncUI();
    this.animate();
  }

  _setupRenderer() {
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.domElement.style.touchAction = 'none';
    (this._container || document.body).appendChild(this.renderer.domElement);
    this.scene.background = new THREE.Color(0x0a0a0b);
  }

  _setupCamera() {
    this.camera.position.set(12, 10, 12);
  }

  _setupLightsAndHelpers() {
    this.lightingManager = new LightingManager({
      scene: this.scene,
      renderer: this.renderer,
      objectManager: this.objectManager
    });
    this.lightingManager.initDefaultLighting();

    this.grid = new THREE.GridHelper(30, 30, 0x2c2c31, 0x18181b);
    this.scene.add(this.grid);
    this.axesHelper = new THREE.AxesHelper(6);
    this.scene.add(this.axesHelper);
    this.scene.add(this.objects);
  }

  _setupControls() {
    this.orbit = new OrbitControls(this.camera, this.renderer.domElement);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.08;
    this.orbit.minDistance = 3;
    this.orbit.maxDistance = 150;

    this.gizmo = new TransformControls(this.camera, this.renderer.domElement);
    this.gizmo.setTranslationSnap(1);
    this.gizmo.setRotationSnap(Math.PI / 12);
    this.gizmo.setScaleSnap(0.25);
    this.gizmo.setSpace('world');
    this.gizmo.setSize(window.innerWidth <= 768 ? 1.2 : 1.0);
    this.scene.add(this.gizmo);

    // Pause camera orbit while dragging a TransformControls handle,
    // drive single/multi-object OR light transforms cleanly, and record 1 command on release.
    this.gizmo.addEventListener('dragging-changed', e => {
      this.orbit.enabled = !e.value;
      const selLightId = this.lightingManager.getSelectedLightId();

      if (e.value) {
        this._wasGizmoDragging = true;
        if (selLightId) {
          const rec = this.lightingManager.getById(selLightId);
          this._lightDragBefore = rec ? this.lightingManager.serializeLight(rec) : null;
        } else {
          this.selectionManager.beginTransformDrag();
        }
      } else {
        if (selLightId && this._lightDragBefore) {
          const rec = this.lightingManager.getById(selLightId);
          const before = this._lightDragBefore;
          this._lightDragBefore = null;
          if (rec) {
            const after = this.lightingManager.serializeLight(rec);
            const changed =
              JSON.stringify(before.position) !== JSON.stringify(after.position) ||
              JSON.stringify(before.target) !== JSON.stringify(after.target);
            if (changed) {
              const verb = this.lightingManager.isEditingTarget() ? 'Aim' : 'Move';
              const cmd = new LightPropertyCommand({
                lightingManager: this.lightingManager,
                id: selLightId,
                label: `${verb} ${rec.name}`,
                before,
                after
              });
              this.historyManager.recordExecuted(cmd);
              this._syncUI();
            }
          }
        } else {
          const { changed, entries } = this.selectionManager.endTransformDrag();
          if (changed && entries.length > 0) {
            const modeLabels = {
              translate: 'Move',
              rotate: 'Rotate',
              scale: 'Scale'
            };
            const actionVerb = modeLabels[this.gizmo.getMode()] || 'Transform';
            const targetDesc =
              entries.length === 1
                ? this.objectManager.getById(entries[0].id)?.name || 'Object'
                : `${entries.length} objects`;

            const cmd = new TransformCommand({
              objectManager: this.objectManager,
              selectionManager: this.selectionManager,
              label: `${actionVerb} ${targetDesc}`,
              entries
            });
            this.historyManager.recordExecuted(cmd);
            this._syncUI();
          }
        }

        // Keep flag set through the current event tick so pointerup doesn't deselect
        setTimeout(() => {
          this._wasGizmoDragging = false;
        }, 0);
      }
    });

    this.gizmo.addEventListener('objectChange', () => {
      if (this.lightingManager.getSelectedLightId()) {
        this.lightingManager.updateHelpers();
      } else {
        this.selectionManager.applyTransformDelta();
        this.updateInfo();
      }
    });
  }

  _setupSelection() {
    this.raycaster = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();

    this.selectionManager = new SelectionManager({
      scene: this.scene,
      objectManager: this.objectManager,
      gizmo: this.gizmo,
      onSelectionChange: () => this._syncUI()
    });

    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', e => this._onPointerDown(e));
    canvas.addEventListener('pointermove', e => this._onPointerMove(e));
    canvas.addEventListener('pointerup', e => this._onPointerUp(e));
    canvas.addEventListener('pointercancel', e => this._onPointerCancel(e));
    canvas.addEventListener('pointerleave', () => this._onPointerLeave());
  }

  _setupHierarchyPanel() {
    this.hierarchyPanel = new HierarchyPanel({
      listEl: document.getElementById('hierarchyList'),
      countEl: document.getElementById('hierarchyCount'),
      rootDropEl: document.getElementById('hierarchyRootDrop'),
      newGroupBtn: document.getElementById('newGroupBtn'),
      selectAllBtn: document.getElementById('selectAllBtn'),
      deselectAllBtn: document.getElementById('deselectAllBtn'),
      parentTargetSelect: document.getElementById('parentTargetSelect'),
      moveToGroupBtn: document.getElementById('moveToGroupBtn'),
      deleteSelectedBtn: document.getElementById('hierarchyDeleteSelectedBtn'),
      onSelect: (id, { shiftKey }) => {
        if (shiftKey || this._multiSelectMode) {
          this.selectionManager.toggle(id);
        } else {
          this.selectionManager.select(id);
        }
      },
      onLockedAttempt: obj => {
        this.setStatus(
          `"${obj.name}" is locked and cannot be selected. Unlock it in Scene Hierarchy.`,
          'info'
        );
      },
      onSelectAll: () => this.selectAll(),
      onDeselectAll: () => this.clearSelection(),
      onCreateGroup: () => this.createGroup(),
      onReparent: (ids, targetParentId) => this.reparentObjects(ids, targetParentId),
      onRename: (id, newName) => this.renameObject(id, newName),
      onToggleVisibility: id => this.toggleObjectVisibility(id),
      onToggleLock: id => this.toggleObjectLock(id),
      onDelete: id => this.deleteObject(id),
      onDeleteSelected: () => this.deleteSelected()
    });
  }

  _setupHistoryPanel() {
    this.historyPanel = new HistoryPanel({
      listEl: document.getElementById('historyList'),
      countEl: document.getElementById('historyCount'),
      onJumpTo: targetIndex => this.jumpToHistory(targetIndex)
    });
  }

  _setupMaterialPanel() {
    this.materialPanel = new MaterialEditorPanel({
      rootEl: document.getElementById('materialPanel'),
      onBeginLiveEdit: () => this.beginLiveMaterialEdit(),
      onLivePropertyChange: patch => this.applyLiveMaterialPatch(patch),
      onCommitLiveEdit: label => this.commitLiveMaterialEdit(label),
      onDiscretePropertyChange: (patch, label) =>
        this.updateSelectedMaterialProperties(patch, label),
      onMaterialTypeChange: type => this.setSelectedMaterialType(type),
      onTextureUpload: (slot, file) => this.uploadSelectedTexture(slot, file),
      onTextureRemove: slot => this.removeSelectedTexture(slot),
      onUVChange: (uvRepeat, uvOffset) => this.setSelectedMaterialUV(uvRepeat, uvOffset),
      onSlotChange: slotIndex => {
        this._materialSlotIndex = slotIndex;
        this._syncUI();
      },
      onSharedModeChange: enabled => {
        this._materialSharedMode = Boolean(enabled);
        this._syncUI();
      },
      onSaveToLibrary: name => this.saveCurrentMaterialToLibrary(name).success,
      onApplyLibraryEntry: id => this.applyLibraryMaterial(id),
      onDeleteLibraryEntry: id => this.deleteLibraryMaterial(id),
      onApplyProceduralTexture: (slot, texId) => this.applyProceduralTexture(slot, texId),
      onUpdateCustomShader: (shaderPatch, label) =>
        this.updateSelectedMaterialProperties({ customShader: shaderPatch }, label || 'Edit Shader')
    });
  }

  _setupLightingPanel() {
    this.lightingPanel = new LightingEditorPanel({
      rootEl: document.getElementById('lightingPanel'),
      onApplyPreset: presetId => this.applyLightingPreset(presetId),
      onAddLight: type => this.addLight(type),
      onSelectLight: (id, editingTarget) => this.selectLight(id, editingTarget),
      onDeleteLight: id => this.deleteLight(id),
      onToggleHelpers: visible => this.setLightHelpersVisible(visible),
      onBeginLightEdit: id => this.beginLiveLightEdit(id),
      onLiveLightChange: (id, patch) => this.applyLiveLightPatch(id, patch),
      onCommitLightEdit: (id, label) => this.commitLiveLightEdit(id, label),
      onDiscreteLightChange: (id, patch, label) =>
        this.updateLightProperties(id, patch, label),
      onToggleShadows: enabled => this.setShadowsEnabled(enabled),
      onShadowQualityChange: quality => this.setShadowQuality(quality),
      onBackgroundChange: (patch, label) => this.updateBackground(patch, label),
      onUploadBackgroundImage: file => this.uploadBackgroundImage(file),
      onRemoveBackgroundImage: () => this.removeBackgroundImage(),
      onBeginEnvEdit: () => this.beginLiveEnvEdit(),
      onLiveEnvChange: patch => this.applyLiveEnvPatch(patch),
      onCommitEnvEdit: label => this.commitLiveEnvEdit(label),
      onDiscreteEnvChange: (patch, label) => this.updateEnvironment(patch, label),
      onUploadEnvironment: file => this.uploadEnvironmentFile(file),
      onRemoveEnvironment: resetToStudio => this.removeEnvironment(resetToStudio)
    });
  }

  _setupSculpt() {
    this.sculptManager = new SculptManager({
      scene: this.scene,
      camera: this.camera,
      objectManager: this.objectManager,
      onStrokeComplete: payload => {
        const cmd = new SculptStrokeCommand({
          objectManager: this.objectManager,
          selectionManager: this.selectionManager,
          sculptManager: this.sculptManager,
          targetId: payload.targetId,
          brushName: payload.brush,
          indices: payload.indices,
          beforePositions: payload.beforePositions,
          afterPositions: payload.afterPositions,
          beforeNormals: payload.beforeNormals,
          afterNormals: payload.afterNormals
        });
        this.historyManager.recordExecuted(cmd);
        this._syncUI();
      },
      onStateChange: () => this._syncUI()
    });

    this.sculptPanel = new SculptPanel({
      rootEl: document.getElementById('sculptPanel'),
      onEnterSculpt: () => this.enterSculptMode(),
      onExitSculpt: () => this.exitSculptMode(),
      onSettingsChange: patch => this.updateSculptSettings(patch),
      onSubdivide: () => this.subdivideObject()
    });
  }

  _setupRender() {
    this.renderManager = new RenderManager({
      scene: this.scene,
      camera: this.camera,
      renderer: this.renderer,
      orbit: this.orbit,
      objectsGroup: this.objects,
      grid: this.grid,
      axesHelper: this.axesHelper,
      lightingManager: this.lightingManager,
      onStateChange: () => this._syncUI()
    });

    const renderRoot = document.getElementById('renderPanel');
    if (renderRoot) {
      this.renderPanel = new RenderPanel({
        rootEl: renderRoot,
        onEnterShowcase: () => this.enterShowcaseMode(),
        onExitShowcase: () => this.exitShowcaseMode(),
        onTogglePlay: () => this.renderManager.togglePlay(),
        onFrameModel: () => this.renderManager.frameModel(),
        onSettingsChange: patch => this.renderManager.updateSettings(patch),
        onRenderImage: () => this.renderShowcaseImage(),
        onStartRecording: () => this.startShowcaseRecording(),
        onStopRecording: () => this.renderManager.stopVideoRecording()
      });
    }
  }

  enterShowcaseMode() {
    if (this.sculptManager?.isActive()) {
      this.exitSculptMode();
    }
    this.lightingManager.setSelectedLightId(null);
    this.gizmo.detach();
    this.selectionManager.clear();

    const res = this.renderManager.enterShowcaseMode();
    this.setRightTab('render');
    this._syncUI();
    this.setStatus('Showcase Mode active. Press Esc or Exit to return to editing.', 'success');
    return res;
  }

  exitShowcaseMode() {
    const res = this.renderManager.exitShowcaseMode();
    this._syncUI();
    this.setStatus('Exited Showcase Mode.', 'info');
    return res;
  }

  renderShowcaseImage(options = {}) {
    const res = this.renderManager.renderImage(options);
    if (res.success) {
      this.setStatus(`Rendered PNG (${res.width}×${res.height}).`, 'success');
    } else {
      this.setStatus(res.error || 'Render failed.', 'error');
    }
    return res;
  }

  startShowcaseRecording() {
    if (this.sculptManager?.isActive()) {
      this.exitSculptMode();
    }
    this.lightingManager.setSelectedLightId(null);
    this.gizmo.detach();
    this.selectionManager.clear();

    const res = this.renderManager.startVideoRecording({
      onComplete: info => {
        if (info?.success) {
          this.setStatus('Saved showcase WebM video.', 'success');
        }
      }
    });
    if (!res.success) {
      this.setStatus(res.error, 'error');
    } else {
      this.setStatus('Recording showcase animation...', 'info');
    }
    return res;
  }

  _setupAI() {
    this.api = new EditorAPI(this);

    const chatRoot = document.getElementById('chatPanel');
    if (chatRoot) {
      this.chatPanel = new ChatPanel({
        rootEl: chatRoot,
        editorAPI: this.api
      });
    }

    this.bridgeClient = new EditorBridgeClient({
      editorAPI: this.api,
      onStatusChange: connected => {
        this.chatPanel?.setBridgeStatus(connected);
      }
    });
    this.bridgeClient.connect();
  }

  _getCanvasNDC(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
      y: -((e.clientY - rect.top) / rect.height) * 2 + 1
    };
  }

  _onPointerDown(e) {
    this._activePointers.add(e.pointerId);

    // Multi-touch gesture (pinch-to-zoom / two-finger pan): never trigger tap or sculpt stroke
    if (this._activePointers.size > 1) {
      this._pointerDownPos = null;
      if (this.sculptManager?.isStroking()) {
        this.sculptManager.endStroke();
        this.orbit.enabled = true;
      }
      return;
    }

    if (this.sculptManager?.isActive()) {
      if (e.button === 0 && e.isPrimary !== false) {
        const ndc = this._getCanvasNDC(e);
        const started = this.sculptManager.beginStroke(ndc.x, ndc.y, {
          invert: e.altKey
        });
        if (started) {
          this.orbit.enabled = false;
          try {
            this.renderer.domElement.setPointerCapture(e.pointerId);
          } catch {
            // Ignore capture errors on synthetic events
          }
        }
      }
      return;
    }

    if (e.button !== 0 || e.isPrimary === false) return;
    this._pointerDownPos = { x: e.clientX, y: e.clientY };
    this._gizmoClickedOnDown = this.gizmo.axis !== null;
  }

  _onPointerMove(e) {
    if (!this.sculptManager?.isActive()) return;
    if (this._activePointers.size > 1) return;
    const ndc = this._getCanvasNDC(e);
    if (this.sculptManager.isStroking()) {
      this.sculptManager.continueStroke(ndc.x, ndc.y, { invert: e.altKey });
    } else if (e.pointerType !== 'touch') {
      this.sculptManager.updateHover(ndc.x, ndc.y);
    }
  }

  _onPointerUp(e) {
    this._activePointers.delete(e.pointerId);

    if (this.sculptManager?.isActive()) {
      if (this.sculptManager.isStroking()) {
        this.sculptManager.endStroke();
        this.orbit.enabled = true;
        try {
          if (this.renderer.domElement.hasPointerCapture?.(e.pointerId)) {
            this.renderer.domElement.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore release errors on synthetic events
        }
      }
      return;
    }

    if (e.button !== 0 || !this._pointerDownPos) return;

    const dx = e.clientX - this._pointerDownPos.x;
    const dy = e.clientY - this._pointerDownPos.y;
    const movedDistance = Math.hypot(dx, dy);
    const tapThreshold = e.pointerType === 'touch' ? 12 : 5;
    this._pointerDownPos = null;

    if (movedDistance > tapThreshold || this._wasGizmoDragging || this._gizmoClickedOnDown) {
      this._gizmoClickedOnDown = false;
      return;
    }

    this._handleCanvasClick(e);
  }

  _onPointerCancel(e) {
    this._activePointers.delete(e.pointerId);
    this._pointerDownPos = null;
    this._gizmoClickedOnDown = false;
    if (this.sculptManager?.isStroking()) {
      this.sculptManager.endStroke();
      this.orbit.enabled = true;
    }
  }

  _onPointerLeave() {
    if (this.sculptManager?.isActive() && !this.sculptManager.isStroking()) {
      this.sculptManager.hideCursor();
    }
  }

  _handleCanvasClick(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.mouse, this.camera);
    const hits = this.raycaster.intersectObjects(this.objects.children, true);

    // Ignore hidden objects; exclude locked objects from selection
    let pickedRecord = null;
    let lockedRecord = null;
    for (const hit of hits) {
      const rec = this.objectManager.findByMesh(hit.object);
      if (!rec || !this.objectManager.isObjectVisible(rec.id)) continue;
      if (this.objectManager.isObjectLocked(rec.id)) {
        if (!lockedRecord) lockedRecord = rec;
        continue;
      }
      pickedRecord = rec;
      break;
    }

    const isAdditive = Boolean(e.shiftKey || this._multiSelectMode);

    if (pickedRecord) {
      if (this.lightingManager.getSelectedLightId()) {
        this.lightingManager.setSelectedLightId(null);
      }
      if (isAdditive) {
        this.selectionManager.toggle(pickedRecord.id);
      } else {
        this.selectionManager.select(pickedRecord.id);
      }
    } else {
      // Check clickable light gizmos only when no geometry was hit
      const lightHits = this.raycaster.intersectObjects(
        this.lightingManager.getPickableGizmos(),
        false
      );
      if (lightHits.length > 0 && !isAdditive) {
        const meta = lightHits[0].object.userData;
        this.selectLight(meta.pickLightId, Boolean(meta.isTarget));
        return;
      }

      if (!isAdditive) {
        this.selectionManager.clear();
        if (this.lightingManager.getSelectedLightId()) {
          this.selectLight(null);
        }
      }
      if (lockedRecord) {
        this.setStatus(
          `"${lockedRecord.name}" is locked and cannot be selected. Unlock it in Scene Hierarchy.`,
          'info'
        );
      }
    }
  }

  // =========================================================================
  // Core Scene & AI-Ready Editing API (Command-Backed & DOM-Independent)
  // =========================================================================

  /**
   * Creates a new 3D object, adds it to the scene, and records a CreateObjectCommand.
   * @param {string} type - 'box' | 'sphere' | 'cylinder' | 'group'
   * @param {object} [options]
   */
  createObject(type, options = {}) {
    const cmd = new CreateObjectCommand({
      objectManager: this.objectManager,
      selectionManager: this.selectionManager,
      type,
      options
    });

    const ok = this.historyManager.execute(cmd);
    if (!ok) {
      const msg = cmd.result?.error || 'Failed to create object.';
      this.setStatus(msg, 'error');
      return cmd.result || { success: false, error: msg };
    }

    this._syncUI();
    this.setStatus(`Added ${cmd.createdRecord.name}.`, 'info');
    return cmd.result;
  }

  /**
   * Convenience method to create an empty group container.
   * @param {object} [options]
   */
  createGroup(options = {}) {
    return this.createObject('group', options);
  }

  /**
   * Preserves v1.0 signature for adding shapes from the UI.
   * @param {string} type
   * @param {string} hex
   */
  addShape(type, hex) {
    return this.createObject(type, { color: hex });
  }

  /**
   * Shared helper for programmatic move/rotate/scale commands.
   */
  _applyProgrammaticTransform(id, verb, applyFn) {
    const rec = this.objectManager.getById(id);
    if (!rec) {
      const err = { success: false, error: `Object "${id}" not found.` };
      this.setStatus(err.error, 'error');
      return err;
    }

    const before = {
      position: rec.mesh.position.clone(),
      quaternion: rec.mesh.quaternion.clone(),
      scale: rec.mesh.scale.clone()
    };

    const res = applyFn();
    if (!res.success) {
      this.setStatus(res.error, 'error');
      return res;
    }

    const after = {
      position: rec.mesh.position.clone(),
      quaternion: rec.mesh.quaternion.clone(),
      scale: rec.mesh.scale.clone()
    };

    const cmd = new TransformCommand({
      objectManager: this.objectManager,
      selectionManager: this.selectionManager,
      label: `${verb} ${rec.name}`,
      entries: [{ id, before, after }]
    });
    this.historyManager.recordExecuted(cmd);
    this.selectionManager.sync();
    this._syncUI();
    return res;
  }

  /**
   * Moves an object by ID and records a TransformCommand.
   * @param {string} id
   * @param {{x:number,y:number,z:number}|number[]} position
   */
  moveObject(id, position) {
    return this._applyProgrammaticTransform(id, 'Move', () =>
      this.objectManager.moveObject(id, position)
    );
  }

  /**
   * Rotates an object by ID (Euler radians) and records a TransformCommand.
   * @param {string} id
   * @param {{x:number,y:number,z:number}|number[]} rotation
   */
  rotateObject(id, rotation) {
    return this._applyProgrammaticTransform(id, 'Rotate', () =>
      this.objectManager.rotateObject(id, rotation)
    );
  }

  /**
   * Scales an object by ID and records a TransformCommand.
   * @param {string} id
   * @param {{x:number,y:number,z:number}|number[]} scale
   */
  scaleObject(id, scale) {
    return this._applyProgrammaticTransform(id, 'Scale', () =>
      this.objectManager.scaleObject(id, scale)
    );
  }

  /**
   * Renames an object by ID without altering its ID, and records a RenameObjectCommand.
   * @param {string} id
   * @param {string} name
   */
  renameObject(id, name) {
    const rec = this.objectManager.getById(id);
    if (!rec) {
      const err = { success: false, error: `Object "${id}" not found.` };
      this.setStatus(err.error, 'error');
      return err;
    }
    const oldName = rec.name;
    const cmd = new RenameObjectCommand({
      objectManager: this.objectManager,
      id,
      oldName,
      newName: name
    });
    if (!this.historyManager.execute(cmd)) {
      this.setStatus(cmd.result.error, 'error');
      return cmd.result;
    }
    this._syncUI();
    this.setStatus(`Renamed to "${cmd.result.object.name}".`, 'info');
    return cmd.result;
  }

  /**
   * Sets object visibility and records a VisibilityCommand.
   * @param {string} id
   * @param {boolean} visible
   */
  setObjectVisibility(id, visible) {
    const rec = this.objectManager.getById(id);
    if (!rec) {
      const err = { success: false, error: `Object "${id}" not found.` };
      this.setStatus(err.error, 'error');
      return err;
    }

    const oldVisible = Boolean(rec.mesh.visible);
    if (oldVisible === Boolean(visible)) {
      return { success: true, object: this.objectManager.serializeRecord(rec) };
    }

    const cmd = new VisibilityCommand({
      objectManager: this.objectManager,
      selectionManager: this.selectionManager,
      id,
      objectName: rec.name,
      oldVisible,
      newVisible: visible
    });
    if (!this.historyManager.execute(cmd)) {
      this.setStatus(cmd.result.error, 'error');
      return cmd.result;
    }

    this._syncUI();
    this.setStatus(
      `${cmd.result.object.visible ? 'Shown' : 'Hidden'} "${cmd.result.object.name}".`,
      'info'
    );
    return cmd.result;
  }

  /**
   * Toggles visibility of an object by ID.
   * @param {string} id
   */
  toggleObjectVisibility(id) {
    const rec = this.objectManager.getById(id);
    if (!rec) return { success: false, error: `Object "${id}" not found.` };
    return this.setObjectVisibility(id, !rec.mesh.visible);
  }

  /**
   * Locks or unlocks an object and records a LockCommand.
   * @param {string} id
   * @param {boolean} locked
   */
  setObjectLocked(id, locked) {
    const rec = this.objectManager.getById(id);
    if (!rec) {
      const err = { success: false, error: `Object "${id}" not found.` };
      this.setStatus(err.error, 'error');
      return err;
    }

    const oldLocked = Boolean(rec.mesh.userData?.locked);
    if (oldLocked === Boolean(locked)) {
      return { success: true, object: this.objectManager.serializeRecord(rec) };
    }

    const cmd = new LockCommand({
      objectManager: this.objectManager,
      selectionManager: this.selectionManager,
      id,
      objectName: rec.name,
      oldLocked,
      newLocked: locked
    });
    if (!this.historyManager.execute(cmd)) {
      this.setStatus(cmd.result.error, 'error');
      return cmd.result;
    }

    this._syncUI();
    this.setStatus(
      `${cmd.result.object.locked ? 'Locked' : 'Unlocked'} "${cmd.result.object.name}".`,
      'info'
    );
    return cmd.result;
  }

  /**
   * Toggles lock state of an object by ID.
   * @param {string} id
   */
  toggleObjectLock(id) {
    const rec = this.objectManager.getById(id);
    if (!rec) return { success: false, error: `Object "${id}" not found.` };
    return this.setObjectLocked(id, !rec.mesh.userData?.locked);
  }

  /**
   * Reparents an object under another managed object/group (or root if null)
   * while preserving its world-space transform.
   * @param {string} id
   * @param {string | null} parentId
   */
  reparentObject(id, parentId = null) {
    return this.reparentObjects([id], parentId);
  }

  /**
   * Moves one or more objects into a target group (or Scene Root if parentId is null)
   * while preserving their world-space transforms in a single ReparentCommand.
   * @param {string[]} ids
   * @param {string | null} parentId
   */
  reparentObjects(ids, parentId = null) {
    const cmd = new ReparentCommand({
      objectManager: this.objectManager,
      selectionManager: this.selectionManager,
      ids,
      targetParentId: parentId
    });

    if (!this.historyManager.execute(cmd)) {
      this.setStatus(cmd.result.error, 'error');
      return cmd.result;
    }

    this._syncUI();
    const destLabel = parentId
      ? this.objectManager.getById(parentId)?.name || 'group'
      : 'Scene Root';
    this.setStatus(
      `Moved ${cmd.result.movedObjects.length} object(s) to ${destLabel}.`,
      'info'
    );
    return cmd.result;
  }

  /**
   * Deletes a single object by ID (if unlocked) via DeleteObjectsCommand.
   * @param {string} id
   */
  deleteObject(id) {
    return this.deleteObjects([id]);
  }

  /**
   * Deletes multiple unlocked objects in a single reversible DeleteObjectsCommand.
   * @param {string[]} ids
   */
  deleteObjects(ids) {
    if (this.sculptManager?.isActive() && ids.includes(this.sculptManager.getTargetId())) {
      this.exitSculptMode();
    }
    const cmd = new DeleteObjectsCommand({
      objectManager: this.objectManager,
      selectionManager: this.selectionManager,
      targetIds: ids
    });

    if (!this.historyManager.execute(cmd)) {
      this.setStatus(cmd.result.error, 'error');
      return cmd.result;
    }

    this._syncUI();
    const count = cmd.result.deletedIds.length;
    if (cmd.result.lockedErrors?.length > 0) {
      this.setStatus(
        `Deleted ${count} object(s); skipped locked object(s).`,
        'info'
      );
    } else {
      this.setStatus(`Deleted ${count} object(s).`, 'info');
    }
    return cmd.result;
  }

  /**
   * Deletes all currently selected unlocked objects.
   */
  deleteSelected() {
    const ids = this.selectionManager.getSelectedIds();
    if (ids.length === 0) return { success: false, error: 'No object selected.' };
    return this.deleteObjects(ids);
  }

  /**
   * Returns descriptors of all objects in the scene.
   */
  getAllObjects() {
    return this.objectManager.listObjects();
  }

  getObjectById(id) {
    const rec = this.objectManager.getById(id);
    return rec ? this.objectManager.serializeRecord(rec) : null;
  }

  getObjectsByName(name) {
    return this.objectManager
      .findByName(name)
      .map(rec => this.objectManager.serializeRecord(rec));
  }

  getSelectedIds() {
    return this.selectionManager.getSelectedIds();
  }

  selectObjectById(id, { additive = false } = {}) {
    if (additive) {
      this.selectionManager.toggle(id);
    } else {
      this.selectionManager.select(id);
    }
  }

  setSelection(ids) {
    this.selectionManager.setSelection(ids);
  }

  selectAll() {
    this.selectionManager.selectAll();
    const count = this.selectionManager.getSelectedIds().length;
    if (count > 0) {
      this.setStatus(`Selected all ${count} visible object(s).`, 'info');
    }
    return this.getSelectedIds();
  }

  clearSelection() {
    this.selectionManager.clear();
  }

  // =========================================================================
  // Boolean Geometry Operations (Command-Backed)
  // =========================================================================

  /**
   * Boolean Union of two or more objects (defaults to current selection).
   * @param {string[]} [objectIds]
   */
  mergeObjects(objectIds = this.selectionManager.getSelectedIds()) {
    if (this.sculptManager?.isActive()) {
      this.exitSculptMode();
    }
    const cmd = new BooleanReplaceCommand({
      objectManager: this.objectManager,
      selectionManager: this.selectionManager,
      operation: 'union',
      objectIds
    });

    if (!this.historyManager.execute(cmd)) {
      this.setStatus(cmd.result.error, 'error');
      return cmd.result;
    }

    this._syncUI();
    this.setStatus(cmd.result.message, 'success');
    return cmd.result;
  }

  /**
   * Boolean Subtraction (targetId minus cutterIds).
   * Defaults to 1st selected object as target and remaining selected objects as cutters.
   * @param {string} [targetId]
   * @param {string[]} [cutterIds]
   */
  subtractObjects(targetId, cutterIds) {
    if (this.sculptManager?.isActive()) {
      this.exitSculptMode();
    }
    const selected = this.selectionManager.getSelectedIds();
    const resolvedTargetId = targetId ?? selected[0];
    const resolvedCutterIds = cutterIds ?? selected.slice(1);

    const cmd = new BooleanSubtractCommand({
      objectManager: this.objectManager,
      selectionManager: this.selectionManager,
      targetId: resolvedTargetId,
      cutterIds: resolvedCutterIds
    });

    if (!this.historyManager.execute(cmd)) {
      this.setStatus(cmd.result.error, 'error');
      return cmd.result;
    }

    this._syncUI();
    this.setStatus(cmd.result.message, 'success');
    return cmd.result;
  }

  /**
   * Boolean Intersection of two or more objects (defaults to current selection).
   * @param {string[]} [objectIds]
   */
  intersectObjects(objectIds = this.selectionManager.getSelectedIds()) {
    if (this.sculptManager?.isActive()) {
      this.exitSculptMode();
    }
    const cmd = new BooleanReplaceCommand({
      objectManager: this.objectManager,
      selectionManager: this.selectionManager,
      operation: 'intersect',
      objectIds
    });

    if (!this.historyManager.execute(cmd)) {
      this.setStatus(cmd.result.error, 'error');
      return cmd.result;
    }

    this._syncUI();
    this.setStatus(cmd.result.message, 'success');
    return cmd.result;
  }

  // =========================================================================
  // Material Editor API (Command-Backed, Multi-Object & Multi-Slot Ready)
  // =========================================================================

  _getSelectedMeshRecords() {
    return this.selectionManager
      .getSelectedObjects()
      .filter(rec => rec.mesh && rec.mesh.isMesh);
  }

  _getTargetSlotIndices(mesh) {
    if (!Array.isArray(mesh.material)) return null;
    if (
      this._materialSlotIndex === 'all' ||
      this._materialSlotIndex >= mesh.material.length
    ) {
      return mesh.material.map((_, i) => i);
    }
    return [this._materialSlotIndex];
  }

  /**
   * Starts a live continuous material edit (e.g. slider or color picker drag),
   * isolating materials per mesh unless shared editing mode is enabled.
   */
  beginLiveMaterialEdit() {
    if (this._liveMaterialSession) {
      this.commitLiveMaterialEdit('Edit Material');
    }
    const records = this._getSelectedMeshRecords();
    if (records.length === 0) {
      this._liveMaterialSession = null;
      return;
    }

    if (this._materialSharedMode) {
      const uniqueMats = new Set();
      for (const rec of records) {
        const mesh = rec.mesh;
        if (Array.isArray(mesh.material)) {
          for (const idx of this._getTargetSlotIndices(mesh)) {
            if (mesh.material[idx]) uniqueMats.add(mesh.material[idx]);
          }
        } else if (mesh.material) {
          uniqueMats.add(mesh.material);
        }
      }

      const sharedEntries = Array.from(uniqueMats).map(mat => {
        const beforeTextures = {};
        for (const slot of TEXTURE_SLOTS) {
          if (slot.key in mat) beforeTextures[slot.key] = mat[slot.key] || null;
        }
        return {
          material: mat,
          beforeState: this.materialManager.extractMaterialState(mat),
          beforeTextures
        };
      });

      this._liveMaterialSession = {
        shared: true,
        entries: sharedEntries,
        targetMaterials: Array.from(uniqueMats)
      };
      return;
    }

    // Default safe isolation: clone target material(s) so other objects sharing
    // the original material are never mutated unexpectedly, and keep `before` immutable for Undo.
    const entries = [];
    const targetMaterials = [];

    for (const rec of records) {
      const mesh = rec.mesh;
      if (Array.isArray(mesh.material)) {
        const beforeArr = [...mesh.material];
        const afterArr = [...mesh.material];
        for (const idx of this._getTargetSlotIndices(mesh)) {
          if (!afterArr[idx]) continue;
          const cloned = this.materialManager.cloneMaterialClean(afterArr[idx]);
          afterArr[idx] = cloned;
          targetMaterials.push(cloned);
        }
        mesh.material = afterArr;
        entries.push({ id: rec.id, before: beforeArr, after: afterArr });
      } else if (mesh.material) {
        const beforeMat = mesh.material;
        const afterMat = this.materialManager.cloneMaterialClean(beforeMat);
        mesh.material = afterMat;
        targetMaterials.push(afterMat);
        entries.push({ id: rec.id, before: beforeMat, after: afterMat });
      }
    }

    this._liveMaterialSession = {
      shared: false,
      entries,
      targetMaterials
    };
  }

  /**
   * Applies a live property patch during slider/color drag without recording history yet.
   * @param {object} patch
   */
  applyLiveMaterialPatch(patch) {
    if (!this._liveMaterialSession) return;
    for (const mat of this._liveMaterialSession.targetMaterials) {
      this.materialManager.applyStateToMaterial(mat, patch);
    }
    const primaryMat = this._liveMaterialSession.targetMaterials[0] || null;
    this.materialPanel?.updatePreview(primaryMat);
  }

  /**
   * Commits an in-progress live material edit as a single Undo/Redo command.
   * @param {string} [label='Edit Material']
   */
  commitLiveMaterialEdit(label = 'Edit Material') {
    const session = this._liveMaterialSession;
    this._liveMaterialSession = null;
    if (!session || session.entries.length === 0) return { success: false };

    let cmd;
    if (session.shared) {
      const sharedEntries = session.entries.map(e => {
        const afterTextures = {};
        for (const slot of TEXTURE_SLOTS) {
          if (slot.key in e.material) afterTextures[slot.key] = e.material[slot.key] || null;
        }
        return {
          material: e.material,
          beforeState: e.beforeState,
          beforeTextures: e.beforeTextures,
          afterState: this.materialManager.extractMaterialState(e.material),
          afterTextures
        };
      });
      cmd = new SharedMaterialPropertyCommand({
        materialManager: this.materialManager,
        label,
        entries: sharedEntries
      });
    } else {
      cmd = new MaterialAssignmentCommand({
        objectManager: this.objectManager,
        label,
        entries: session.entries
      });
    }

    this.historyManager.recordExecuted(cmd);
    this._syncUI();
    return { success: true };
  }

  /**
   * Applies discrete material property updates in one undoable command.
   * @param {object} patch
   * @param {string} [label='Edit Material']
   */
  updateSelectedMaterialProperties(patch, label = 'Edit Material') {
    const records = this._getSelectedMeshRecords();
    if (records.length === 0) {
      return { success: false, error: 'Select a mesh to edit its material.' };
    }
    this.beginLiveMaterialEdit();
    this.applyLiveMaterialPatch(patch);
    return this.commitLiveMaterialEdit(label);
  }

  /**
   * Converts selected mesh(es)' material type (Standard / Physical / Basic)
   * while preserving compatible properties and textures.
   * @param {string} targetType
   */
  setSelectedMaterialType(targetType) {
    const records = this._getSelectedMeshRecords();
    if (records.length === 0) {
      return { success: false, error: 'Select a mesh first.' };
    }

    const entries = [];
    for (const rec of records) {
      const mesh = rec.mesh;
      if (Array.isArray(mesh.material)) {
        const beforeArr = [...mesh.material];
        const afterArr = [...mesh.material];
        for (const idx of this._getTargetSlotIndices(mesh)) {
          if (!afterArr[idx]) continue;
          afterArr[idx] = this.materialManager.convertMaterialType(
            afterArr[idx],
            targetType
          );
        }
        entries.push({ id: rec.id, before: beforeArr, after: afterArr });
      } else if (mesh.material) {
        const beforeMat = mesh.material;
        const afterMat = this.materialManager.convertMaterialType(beforeMat, targetType);
        entries.push({ id: rec.id, before: beforeMat, after: afterMat });
      }
    }

    const shortName = targetType.replace('Mesh', '').replace('Material', '');
    const cmd = new MaterialAssignmentCommand({
      objectManager: this.objectManager,
      label: `Material Type → ${shortName}`,
      entries
    });
    this.historyManager.execute(cmd);
    this._syncUI();
    this.setStatus(`Switched material to ${targetType}.`, 'info');
    return { success: true };
  }

  /**
   * Loads an uploaded image file and assigns it to the specified texture slot.
   * @param {string} slotKey
   * @param {File} file
   */
  async uploadSelectedTexture(slotKey, file) {
    const records = this._getSelectedMeshRecords();
    if (records.length === 0) {
      const err = { success: false, error: 'Select a mesh before uploading a texture.' };
      this.setStatus(err.error, 'error');
      return err;
    }

    const inspection = this.materialManager.inspectMeshes(
      records.map(r => r.mesh),
      this._materialSlotIndex
    );

    try {
      const texture = await this.materialManager.loadTextureFromFile(file, slotKey, {
        uvRepeat: inspection.state.uvRepeat,
        uvOffset: inspection.state.uvOffset
      });
      return this._assignTextureInstance(slotKey, texture, `Assign ${slotKey}`);
    } catch (err) {
      const message = err.message || 'Texture failed to load.';
      this.setStatus(message, 'error');
      return { success: false, error: message };
    }
  }

  /**
   * Loads a texture from a Data URL and assigns it to the specified slot (useful for API/tests).
   * @param {string} slotKey
   * @param {string} dataUrl
   * @param {string} [name='Texture']
   */
  async assignSelectedTextureFromDataURL(slotKey, dataUrl, name = 'Texture') {
    const records = this._getSelectedMeshRecords();
    if (records.length === 0) {
      return { success: false, error: 'Select a mesh first.' };
    }
    const slotInfo = TEXTURE_SLOTS.find(s => s.key === slotKey);
    if (!slotInfo) {
      return { success: false, error: `Unsupported texture slot: "${slotKey}"` };
    }

    const inspection = this.materialManager.inspectMeshes(
      records.map(r => r.mesh),
      this._materialSlotIndex
    );

    try {
      const texture = await this.materialManager.loadTextureFromDataURL(dataUrl, {
        name,
        srgb: slotInfo.srgb,
        uvRepeat: inspection.state.uvRepeat,
        uvOffset: inspection.state.uvOffset
      });
      return this._assignTextureInstance(slotKey, texture, `Assign ${slotInfo.label}`);
    } catch (err) {
      const message = err.message || 'Texture failed to load.';
      this.setStatus(message, 'error');
      return { success: false, error: message };
    }
  }

  _assignTextureInstance(slotKey, texture, label) {
    this.beginLiveMaterialEdit();
    if (!this._liveMaterialSession) {
      return { success: false, error: 'No target material.' };
    }
    for (const mat of this._liveMaterialSession.targetMaterials) {
      this.materialManager.assignTextureToMaterial(mat, slotKey, texture);
    }
    const res = this.commitLiveMaterialEdit(label);
    this.setStatus(
      texture ? `Assigned ${slotKey} (${texture.userData?.name || 'texture'}).` : `Removed ${slotKey}.`,
      'info'
    );
    return res;
  }

  /**
   * Removes an assigned texture from the specified slot on selected meshes.
   * @param {string} slotKey
   */
  removeSelectedTexture(slotKey) {
    const records = this._getSelectedMeshRecords();
    if (records.length === 0) {
      return { success: false, error: 'Select a mesh first.' };
    }
    const slotInfo = TEXTURE_SLOTS.find(s => s.key === slotKey);
    return this._assignTextureInstance(
      slotKey,
      null,
      `Remove ${slotInfo?.label || slotKey}`
    );
  }

  /**
   * Updates UV repeat & offset across selected meshes in one undoable command.
   */
  setSelectedMaterialUV(uvRepeat, uvOffset) {
    return this.updateSelectedMaterialProperties(
      { uvRepeat, uvOffset },
      'Update UV Mapping'
    );
  }

  /**
   * Saves the currently inspected material into the persistent Material Library (undoable).
   * @param {string} name
   */
  saveCurrentMaterialToLibrary(name) {
    const records = this._getSelectedMeshRecords();
    if (records.length === 0) {
      const err = { success: false, error: 'Select a mesh to save its material.' };
      this.setStatus(err.error, 'error');
      return err;
    }

    const inspection = this.materialManager.inspectMeshes(
      records.map(r => r.mesh),
      this._materialSlotIndex
    );
    const cmd = new SaveLibraryMaterialCommand({
      materialManager: this.materialManager,
      name,
      state: inspection.state
    });

    if (!this.historyManager.execute(cmd)) {
      this.setStatus(cmd.result?.error || 'Failed to save material.', 'error');
      return cmd.result || { success: false };
    }

    this._syncUI();
    this.setStatus(`Saved material "${cmd.savedEntry.name}" to library.`, 'success');
    return cmd.result;
  }

  /**
   * Applies a preset or saved library material to all selected meshes (undoable).
   * @param {string} libraryId
   */
  applyLibraryMaterial(libraryId) {
    const entry = this.materialManager.getLibraryEntryById(libraryId);
    if (!entry) {
      return { success: false, error: 'Material library entry not found.' };
    }
    const records = this._getSelectedMeshRecords();
    if (records.length === 0) {
      return { success: false, error: 'Select at least one mesh to apply a material.' };
    }

    const sharedMat = this._materialSharedMode
      ? this.materialManager.createMaterialFromState(entry.state)
      : null;

    const entries = [];
    for (const rec of records) {
      const mesh = rec.mesh;
      if (Array.isArray(mesh.material)) {
        const beforeArr = [...mesh.material];
        const afterArr = [...mesh.material];
        for (const idx of this._getTargetSlotIndices(mesh)) {
          afterArr[idx] =
            sharedMat || this.materialManager.createMaterialFromState(entry.state);
        }
        entries.push({ id: rec.id, before: beforeArr, after: afterArr });
      } else {
        const beforeMat = mesh.material;
        const afterMat =
          sharedMat || this.materialManager.createMaterialFromState(entry.state);
        entries.push({ id: rec.id, before: beforeMat, after: afterMat });
      }
    }

    const cmd = new MaterialAssignmentCommand({
      objectManager: this.objectManager,
      label: `Apply "${entry.name}"`,
      entries
    });
    this.historyManager.execute(cmd);
    this._syncUI();
    this.setStatus(`Applied "${entry.name}" to ${records.length} object(s).`, 'success');
    return { success: true };
  }

  /**
   * Deletes a custom material from the Material Library (undoable).
   * @param {string} libraryId
   */
  deleteLibraryMaterial(libraryId) {
    const cmd = new DeleteLibraryMaterialCommand({
      materialManager: this.materialManager,
      id: libraryId
    });
    if (!this.historyManager.execute(cmd)) {
      this.setStatus(cmd.result?.error || 'Could not delete material.', 'error');
      return cmd.result || { success: false };
    }
    this._syncUI();
    this.setStatus(`Deleted "${cmd.removedEntry.name}" from library.`, 'info');
    return cmd.result;
  }

  /**
   * Generates a built-in procedural texture and assigns it to the specified slot
   * on all selected meshes (with full Undo/Redo & JSON persistence).
   * @param {string} slotKey
   * @param {string} textureId
   */
  async applyProceduralTexture(slotKey, textureId) {
    const records = this._getSelectedMeshRecords();
    if (records.length === 0) {
      return { success: false, error: 'Select a mesh to apply a texture.' };
    }
    const slotMeta = TEXTURE_SLOTS.find(s => s.key === slotKey) || TEXTURE_SLOTS[0];
    try {
      const { name, dataUrl } = generateProceduralTexture(textureId);
      const tex = await this.materialManager.loadTextureFromDataURL(dataUrl, {
        name,
        srgb: slotMeta.srgb
      });

      const entries = [];
      for (const rec of records) {
        const mesh = rec.mesh;
        const beforeMat = Array.isArray(mesh.material) ? [...mesh.material] : mesh.material;
        const afterMat = Array.isArray(mesh.material)
          ? mesh.material.map(m => m.clone())
          : mesh.material.clone();

        const targets = Array.isArray(afterMat) ? afterMat : [afterMat];
        for (const m of targets) {
          if (slotMeta.key in m) {
            m[slotMeta.key] = tex;
            if (!m.userData) m.userData = {};
            if (!m.userData.textureMeta) m.userData.textureMeta = {};
            m.userData.textureMeta[slotMeta.key] = { name, dataUrl };
            m.needsUpdate = true;
          }
        }
        entries.push({ id: rec.id, before: beforeMat, after: afterMat });
      }

      const cmd = new MaterialAssignmentCommand({
        objectManager: this.objectManager,
        label: `Apply ${name} (${slotMeta.label})`,
        entries
      });
      this.historyManager.execute(cmd);
      this._syncUI();
      this.setStatus(`Applied ${name} to ${slotMeta.label}.`, 'success');
      return { success: true, name, slot: slotMeta.key };
    } catch (err) {
      this.setStatus(err.message || 'Failed to apply procedural texture.', 'error');
      return { success: false, error: err.message };
    }
  }

  // =========================================================================
  // Lighting, Shadows, Background & Environment API (Command-Backed)
  // =========================================================================

  addLight(type, config = {}) {
    const cmd = new CreateLightCommand({
      lightingManager: this.lightingManager,
      type,
      config,
      onSelectLight: (id, target) => this.selectLight(id, target)
    });
    if (!this.historyManager.execute(cmd)) {
      this.setStatus(cmd.result?.error || 'Failed to add light.', 'error');
      return cmd.result || { success: false };
    }
    this._syncUI();
    this.setStatus(`Added ${cmd.createdSnapshot.name}.`, 'info');
    return cmd.result;
  }

  selectLight(id, editingTarget = false) {
    if (!id) {
      const wasSelected = this.lightingManager.getSelectedLightId();
      this.lightingManager.setSelectedLightId(null);
      if (wasSelected && this.selectionManager.getSelectedIds().length === 0) {
        this.gizmo.detach();
      }
      this._syncUI();
      return;
    }

    const rec = this.lightingManager.getById(id);
    if (!rec) return;

    // Clear geometry selection so TransformControls cleanly targets the light
    this.selectionManager.clear();
    this.lightingManager.setSelectedLightId(id, editingTarget);

    if (rec.type === 'directional' || rec.type === 'point' || rec.type === 'spot') {
      const attachTarget =
        editingTarget && rec.light.target ? rec.light.target : rec.light;
      this.gizmo.attach(attachTarget);
    } else {
      this.gizmo.detach();
    }

    this._syncUI();
  }

  deleteLight(id) {
    const cmd = new DeleteLightCommand({
      lightingManager: this.lightingManager,
      id,
      onSelectLight: (lid, target) => this.selectLight(lid, target)
    });
    if (!this.historyManager.execute(cmd)) {
      this.setStatus(cmd.result?.error || 'Could not delete light.', 'error');
      return cmd.result || { success: false };
    }
    this._syncUI();
    this.setStatus(`Deleted ${cmd.deletedSnapshot.name}.`, 'info');
    return cmd.result;
  }

  setLightHelpersVisible(visible) {
    this.lightingManager.setHelpersVisible(visible);
    this._syncUI();
  }

  beginLiveLightEdit(id) {
    const rec = this.lightingManager.getById(id);
    this._liveLightBefore = rec ? this.lightingManager.serializeLight(rec) : null;
  }

  applyLiveLightPatch(id, patch) {
    this.lightingManager.updateLightProperties(id, patch);
  }

  commitLiveLightEdit(id, label = 'Edit Light') {
    const before = this._liveLightBefore;
    this._liveLightBefore = null;
    const rec = this.lightingManager.getById(id);
    if (!before || !rec) return { success: false };

    const after = this.lightingManager.serializeLight(rec);
    const cmd = new LightPropertyCommand({
      lightingManager: this.lightingManager,
      id,
      label,
      before,
      after
    });
    this.historyManager.recordExecuted(cmd);
    this._syncUI();
    return { success: true };
  }

  updateLightProperties(id, patch, label = 'Edit Light') {
    const rec = this.lightingManager.getById(id);
    if (!rec) return { success: false, error: `Light "${id}" not found.` };
    const before = this.lightingManager.serializeLight(rec);
    this.lightingManager.updateLightProperties(id, patch);
    const after = this.lightingManager.serializeLight(rec);

    const cmd = new LightPropertyCommand({
      lightingManager: this.lightingManager,
      id,
      label,
      before,
      after
    });
    this.historyManager.recordExecuted(cmd);
    this._syncUI();
    return { success: true };
  }

  _recordLightingStateChange(label, mutateFn) {
    const beforeState = this.lightingManager.serialize();
    mutateFn();
    const afterState = this.lightingManager.serialize();
    const cmd = new LightingStateCommand({
      lightingManager: this.lightingManager,
      label,
      beforeState,
      afterState,
      onSync: () => this._syncUI()
    });
    this.historyManager.recordExecuted(cmd);
    this._syncUI();
    return { success: true };
  }

  setShadowsEnabled(enabled) {
    return this._recordLightingStateChange(
      enabled ? 'Enable Shadows' : 'Disable Shadows',
      () => this.lightingManager.setShadowsEnabled(enabled)
    );
  }

  setShadowQuality(quality) {
    return this._recordLightingStateChange(`Shadow Quality → ${quality}`, () =>
      this.lightingManager.setShadowQuality(quality)
    );
  }

  updateBackground(patch, label = 'Update Background') {
    return this._recordLightingStateChange(label, () => {
      this.lightingManager.updateBackground(patch);
    });
  }

  async uploadBackgroundImage(file) {
    const beforeState = this.lightingManager.serialize();
    try {
      const res = await this.lightingManager.uploadBackgroundImage(file);
      const afterState = this.lightingManager.serialize();
      const cmd = new LightingStateCommand({
        lightingManager: this.lightingManager,
        label: `Background Image (${res.name})`,
        beforeState,
        afterState,
        onSync: () => this._syncUI()
      });
      this.historyManager.recordExecuted(cmd);
      this._syncUI();
      this.setStatus(`Loaded background image "${res.name}".`, 'success');
      return res;
    } catch (err) {
      const message = err.message || 'Failed to load background image.';
      this.setStatus(message, 'error');
      return { success: false, error: message };
    }
  }

  removeBackgroundImage() {
    return this._recordLightingStateChange('Remove Background Image', () => {
      this.lightingManager.updateBackground({
        mode: 'solid',
        imageDataUrl: null,
        imageName: null
      });
    });
  }

  beginLiveEnvEdit() {
    this._liveEnvBefore = this.lightingManager.serialize();
  }

  applyLiveEnvPatch(patch) {
    this.lightingManager.updateEnvironment(patch);
  }

  commitLiveEnvEdit(label = 'Edit Environment') {
    const beforeState = this._liveEnvBefore;
    this._liveEnvBefore = null;
    if (!beforeState) return { success: false };
    const afterState = this.lightingManager.serialize();
    const cmd = new LightingStateCommand({
      lightingManager: this.lightingManager,
      label,
      beforeState,
      afterState,
      onSync: () => this._syncUI()
    });
    this.historyManager.recordExecuted(cmd);
    this._syncUI();
    return { success: true };
  }

  updateEnvironment(patch, label = 'Update Environment') {
    return this._recordLightingStateChange(label, () => {
      this.lightingManager.updateEnvironment(patch);
    });
  }

  async uploadEnvironmentFile(file) {
    const beforeState = this.lightingManager.serialize();
    try {
      const res = await this.lightingManager.uploadEnvironmentFile(file);
      const afterState = this.lightingManager.serialize();
      const cmd = new LightingStateCommand({
        lightingManager: this.lightingManager,
        label: `Load Env (${res.name})`,
        beforeState,
        afterState,
        onSync: () => this._syncUI()
      });
      this.historyManager.recordExecuted(cmd);
      this._syncUI();
      this.setStatus(`Loaded environment "${res.name}".`, 'success');
      return res;
    } catch (err) {
      const message = err.message || 'Failed to load environment file.';
      this.setStatus(message, 'error');
      return { success: false, error: message };
    }
  }

  async loadEnvironmentFromDataURL(dataUrl, meta = {}) {
    const beforeState = this.lightingManager.serialize();
    try {
      await this.lightingManager.loadEnvironmentFromDataURL(dataUrl, meta);
      const afterState = this.lightingManager.serialize();
      const cmd = new LightingStateCommand({
        lightingManager: this.lightingManager,
        label: `Load Env (${meta.fileName || 'Custom'})`,
        beforeState,
        afterState,
        onSync: () => this._syncUI()
      });
      this.historyManager.recordExecuted(cmd);
      this._syncUI();
      return { success: true };
    } catch (err) {
      this.setStatus(err.message || 'Failed to load environment.', 'error');
      return { success: false, error: err.message };
    }
  }

  removeEnvironment(resetToStudio = false) {
    return this._recordLightingStateChange(
      resetToStudio ? 'Reset Studio Environment' : 'Remove Environment',
      () => this.lightingManager.removeEnvironment(resetToStudio)
    );
  }

  applyLightingPreset(presetId) {
    const preset = LIGHTING_PRESETS[presetId];
    if (!preset) return { success: false, error: `Unknown preset "${presetId}".` };

    this.selectLight(null);
    const res = this._recordLightingStateChange(`Preset: ${preset.name}`, () => {
      this.lightingManager.applyPreset(presetId);
    });
    this.setStatus(`Applied "${preset.name}" preset.`, 'success');
    return res;
  }

  // =========================================================================
  // History (Undo / Redo) & Persistence (Save / Load)
  // =========================================================================

  _validateSculptTarget() {
    if (
      this.sculptManager?.isActive() &&
      !this.objectManager.has(this.sculptManager.getTargetId())
    ) {
      this.sculptManager.exit();
      this.orbit.enabled = true;
    }
  }

  undo() {
    const cmd = this.historyManager.undo();
    if (!cmd) return false;

    this._validateSculptTarget();
    this._syncUI();
    this.setStatus(`Undid: ${cmd.label}`, 'info');
    return true;
  }

  redo() {
    const cmd = this.historyManager.redo();
    if (!cmd) return false;

    this._validateSculptTarget();
    this._syncUI();
    this.setStatus(`Redid: ${cmd.label}`, 'info');
    return true;
  }

  /**
   * Steps sequentially to a specific entry in the History panel.
   * @param {number} targetIndex
   */
  jumpToHistory(targetIndex) {
    const ok = this.historyManager.jumpTo(targetIndex);
    if (!ok) return false;
    this._validateSculptTarget();
    this._syncUI();
    if (targetIndex === -1) {
      this.setStatus('Reverted to initial state.', 'info');
    } else {
      const entry = this.historyManager.getEntries()[targetIndex];
      this.setStatus(`Moved history to: ${entry?.label || 'step'}`, 'info');
    }
    return true;
  }

  /**
   * Exports full scene JSON including objects, materials/textures, and lighting/environment.
   */
  exportSceneJSON() {
    const json = this.objectManager.toJSON();
    json.lighting = this.lightingManager.serialize();
    return json;
  }

  saveScene() {
    const data = JSON.stringify(this.exportSceneJSON(), null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'scene.json';
    a.click();
    URL.revokeObjectURL(url);
    this.setStatus('Scene saved to scene.json.', 'success');
  }

  /**
   * Loads a Three.js JSON scene object and clears command history cleanly
   * (disposing any detached history resources without leaks).
   * Restores lighting/environment when present in the saved file.
   * @param {object} json
   */
  loadSceneJSON(json) {
    if (this.sculptManager?.isActive()) {
      this.exitSculptMode();
    }
    this.gizmo.detach();
    this.selectionManager.clear();
    this.lightingManager.setSelectedLightId(null);
    this.objectManager.loadFromJSON(json);
    this.materialManager.hydrateGroupMaterials(this.objects);
    if (json && json.lighting) {
      this.lightingManager.deserialize(json.lighting).then(() => this._syncUI());
    }
    this.historyManager.clear();
    this._syncUI();
    this.setStatus(
      `Loaded ${this.objectManager.listObjects().length} object(s).`,
      'success'
    );
  }

  // =========================================================================
  // Sculpting & Subdivision API (Command-Backed)
  // =========================================================================

  /**
   * Enters Sculpt Mode for the given mesh ID (or primary selected mesh).
   * Disables TransformControls and selection overlays while sculpting.
   * @param {string | null} [meshId=null]
   */
  enterSculptMode(meshId = null) {
    const resolvedId =
      meshId ||
      this.selectionManager
        .getSelectedObjects()
        .find(r => r.mesh?.isMesh)?.id ||
      null;

    if (!resolvedId) {
      const err = { success: false, error: 'Select a mesh object before entering Sculpt Mode.' };
      this.setStatus(err.error, 'error');
      return err;
    }

    this.lightingManager.setSelectedLightId(null);
    this.gizmo.detach();

    const res = this.sculptManager.enter(resolvedId);
    if (!res.success) {
      this.setStatus(res.error, 'error');
      this.selectionManager.sync();
      return res;
    }

    // Hide selection wireframes & gizmo while sculpting
    this.selectionManager.clear();
    this.setRightTab('sculpt');
    this._syncUI();

    if (res.stats?.isLowDensity) {
      this.setStatus(
        `Sculpt Mode active on "${res.name}" (${res.stats.triangleCount} tris — consider Subdividing for smoother results).`,
        'info'
      );
    } else {
      this.setStatus(`Sculpt Mode active on "${res.name}".`, 'success');
    }
    return res;
  }

  /**
   * Exits Sculpt Mode and restores normal object selection and TransformControls.
   */
  exitSculptMode() {
    if (!this.sculptManager?.isActive()) {
      return { success: true, previousTargetId: null };
    }

    const res = this.sculptManager.exit();
    this.orbit.enabled = true;

    if (res.previousTargetId && this.objectManager.has(res.previousTargetId)) {
      this.selectionManager.select(res.previousTargetId);
    }
    this._syncUI();
    this.setStatus('Exited Sculpt Mode.', 'info');
    return res;
  }

  isSculptModeActive() {
    return Boolean(this.sculptManager?.isActive());
  }

  setSculptBrush(brush) {
    this.updateSculptSettings({ brush });
  }

  updateSculptSettings(patch) {
    this.sculptManager.updateSettings(patch);
    this._syncUI();
  }

  /**
   * Programmatic brush stroke helper for testing or future AI/MCP tools.
   */
  applySculptStrokeAtPoint(worldPoint, worldNormal = null, options = {}) {
    return this.sculptManager.applyBrushAtWorldPoint(worldPoint, worldNormal, options);
  }

  /**
   * Subdivides a mesh (1-to-4 midpoint subdivision) as an Undo/Redo command.
   * Defaults to the active sculpt target, or the primary selected mesh.
   * @param {string | null} [targetId=null]
   */
  subdivideObject(targetId = null) {
    const resolvedId =
      targetId ||
      (this.sculptManager?.isActive() ? this.sculptManager.getTargetId() : null) ||
      this.selectionManager
        .getSelectedObjects()
        .find(r => r.mesh?.isMesh)?.id ||
      null;

    if (!resolvedId) {
      const err = { success: false, error: 'Select a mesh object to subdivide.' };
      this.setStatus(err.error, 'error');
      return err;
    }

    const rec = this.objectManager.getById(resolvedId);
    if (!rec?.mesh?.isMesh) {
      const err = { success: false, error: 'Only mesh objects can be subdivided.' };
      this.setStatus(err.error, 'error');
      return err;
    }
    if (this.objectManager.isObjectLocked(resolvedId)) {
      const err = { success: false, error: `"${rec.name}" is locked. Unlock it before subdividing.` };
      this.setStatus(err.error, 'error');
      return err;
    }

    const beforeGeometry = rec.mesh.geometry;
    const subRes = subdivideGeometry(beforeGeometry);
    if (!subRes.success) {
      this.setStatus(subRes.error, 'error');
      return subRes;
    }

    const cmd = new SubdivideGeometryCommand({
      objectManager: this.objectManager,
      selectionManager: this.selectionManager,
      sculptManager: this.sculptManager,
      targetId: resolvedId,
      beforeGeometry,
      afterGeometry: subRes.geometry,
      label: `Subdivide ${rec.name}`
    });

    this.historyManager.execute(cmd);
    this._syncUI();
    this.setStatus(
      `Subdivided "${rec.name}" to ${subRes.afterStats.triangleCount.toLocaleString()} triangles.`,
      'success'
    );
    return {
      success: true,
      id: resolvedId,
      beforeStats: subRes.beforeStats,
      afterStats: subRes.afterStats
    };
  }

  loadScene(file) {
    const reader = new FileReader();
    reader.onload = e => {
      try {
        const parsed = JSON.parse(e.target.result);
        this.loadSceneJSON(parsed);
      } catch (err) {
        this.setStatus(`Failed to load scene: ${err.message}`, 'error');
      }
    };
    reader.readAsText(file);
  }

  // =========================================================================
  // UI & Viewport Controls
  // =========================================================================

  setTransformMode(mode) {
    this.gizmo.setMode(mode);
    document.querySelectorAll('[data-mode]').forEach(btn => {
      btn.classList.toggle('active-mode', btn.dataset.mode === mode);
    });
  }

  /**
   * Switches TransformControls coordinate space ('world' or 'local').
   * @param {'world'|'local'} space
   */
  setTransformSpace(space) {
    const normalized = space === 'local' ? 'local' : 'world';
    this.gizmo.setSpace(normalized);
    document.querySelectorAll('[data-space]').forEach(btn => {
      btn.classList.toggle('active-mode', btn.dataset.space === normalized);
    });
  }

  zoomIn() {
    this.camera.position
      .sub(this.orbit.target)
      .multiplyScalar(0.9)
      .add(this.orbit.target);
  }

  zoomOut() {
    this.camera.position
      .sub(this.orbit.target)
      .multiplyScalar(1.1)
      .add(this.orbit.target);
  }

  toggleTheme() {
    document.body.classList.toggle('light');
    const light = document.body.classList.contains('light');
    if (this.lightingManager.background.mode === 'solid') {
      this.lightingManager.updateBackground({
        solidColor: light ? '#f4f4f5' : '#0a0a0b'
      });
    }
    this.grid.material.color.set(light ? 0xd4d4d8 : 0x2c2c31);
    this._syncUI();
  }

  /**
   * Displays a status or error message in the left control panel.
   * @param {string} message
   * @param {'info'|'success'|'error'} [level='info']
   */
  setStatus(message, level = 'info') {
    const el = document.getElementById('booleanStatus');
    if (!el) return;
    el.textContent = message || '';
    el.className = `status-msg ${level}`;
  }

  setRightTab(tabName) {
    const normalized =
      tabName === 'material'
        ? 'material'
        : tabName === 'lighting'
          ? 'lighting'
          : tabName === 'sculpt'
            ? 'sculpt'
            : tabName === 'render'
              ? 'render'
              : tabName === 'ai'
                ? 'ai'
                : 'scene';
    document.querySelectorAll('[data-right-tab]').forEach(btn => {
      btn.classList.toggle('active-mode', btn.dataset.rightTab === normalized);
    });
    document
      .getElementById('sceneTabPane')
      ?.classList.toggle('tab-pane-hidden', normalized !== 'scene');
    document
      .getElementById('materialTabPane')
      ?.classList.toggle('tab-pane-hidden', normalized !== 'material');
    document
      .getElementById('lightingTabPane')
      ?.classList.toggle('tab-pane-hidden', normalized !== 'lighting');
    document
      .getElementById('sculptTabPane')
      ?.classList.toggle('tab-pane-hidden', normalized !== 'sculpt');
    document
      .getElementById('renderTabPane')
      ?.classList.toggle('tab-pane-hidden', normalized !== 'render');
    document
      .getElementById('aiTabPane')
      ?.classList.toggle('tab-pane-hidden', normalized !== 'ai');

    if (normalized === 'material') {
      requestAnimationFrame(() => this.materialPanel?.resizePreview());
    }
  }

  _syncUI() {
    const selectedIds = this.selectionManager.getSelectedIds();
    const sculptActive = Boolean(this.sculptManager?.isActive());
    const disableBoolean = sculptActive || selectedIds.length < 2;

    const unionBtn = document.getElementById('unionBtn');
    const subtractBtn = document.getElementById('subtractBtn');
    const intersectBtn = document.getElementById('intersectBtn');
    if (unionBtn) unionBtn.disabled = disableBoolean;
    if (subtractBtn) subtractBtn.disabled = disableBoolean;
    if (intersectBtn) intersectBtn.disabled = disableBoolean;

    // Disable conflicting transform buttons while in Sculpt Mode
    document.querySelectorAll('[data-mode]').forEach(btn => {
      btn.disabled = sculptActive;
    });

    const undoBtn = document.getElementById('undoBtn');
    const redoBtn = document.getElementById('redoBtn');
    if (undoBtn) undoBtn.disabled = !this.historyManager.canUndo();
    if (redoBtn) redoBtn.disabled = !this.historyManager.canRedo();

    if (this.hierarchyPanel) {
      this.hierarchyPanel.render({
        objects: this.objectManager.listHierarchy(),
        selectedIds
      });
    }

    if (this.historyPanel) {
      this.historyPanel.render({
        entries: this.historyManager.getEntries(),
        currentIndex: this.historyManager.getInfo().index
      });
    }

    if (this.materialPanel) {
      const selectedRecords = this.selectionManager.getSelectedObjects();
      const meshes = selectedRecords
        .filter(r => r.mesh && r.mesh.isMesh)
        .map(r => r.mesh);

      // Reset slot index if selection changed to a mesh with fewer slots
      if (
        this._materialSlotIndex !== 'all' &&
        (meshes.length !== 1 ||
          !Array.isArray(meshes[0].material) ||
          this._materialSlotIndex >= meshes[0].material.length)
      ) {
        this._materialSlotIndex = 'all';
      }

      const inspection = this.materialManager.inspectMeshes(
        meshes,
        this._materialSlotIndex
      );
      this.materialPanel.render({
        selectedRecords,
        inspection,
        slotIndex: this._materialSlotIndex,
        sharedMode: this._materialSharedMode,
        libraryEntries: this.materialManager.getLibraryEntries()
      });
    }

    if (this.lightingPanel) {
      this.lightingPanel.render({
        state: this.lightingManager.serialize(),
        selectedLightId: this.lightingManager.getSelectedLightId(),
        editingTarget: this.lightingManager.isEditingTarget()
      });
    }

    if (this.sculptPanel && this.sculptManager) {
      const activeTargetRec = sculptActive
        ? this.objectManager.getById(this.sculptManager.getTargetId())
        : null;
      const candidateRec =
        activeTargetRec ||
        this.selectionManager.getSelectedObjects().find(r => r.mesh?.isMesh) ||
        null;

      const canEnter = Boolean(
        !sculptActive &&
          candidateRec?.mesh?.isMesh &&
          !this.objectManager.isObjectLocked(candidateRec.id) &&
          this.objectManager.isObjectVisible(candidateRec.id)
      );

      const stats = candidateRec?.mesh?.geometry
        ? getMeshStats(candidateRec.mesh.geometry)
        : getMeshStats(null);

      const settings = this.sculptManager.getSettings();
      this.sculptPanel.render({
        active: sculptActive,
        targetRecord: candidateRec,
        canEnter,
        settings,
        stats
      });

      const banner = document.getElementById('sculptModeBanner');
      const bannerText = document.getElementById('sculptBannerText');
      if (banner) {
        banner.classList.toggle('hidden', !sculptActive);
      }
      if (bannerText && sculptActive && activeTargetRec) {
        const brushLabel =
          settings.brush.charAt(0).toUpperCase() + settings.brush.slice(1);
        bannerText.textContent = `SCULPT MODE · ${activeTargetRec.name} · ${brushLabel}`;
      }
    }

    if (this.renderPanel && this.renderManager) {
      const showcaseActive = this.renderManager.isShowcaseActive();
      const playing = this.renderManager.isPlaying();
      this.renderPanel.render({
        showcaseActive,
        playing,
        recording: this.renderManager.isRecording(),
        recordingProgress: this.renderManager.recordingProgress,
        settings: this.renderManager.getSettings()
      });

      const scBanner = document.getElementById('showcaseBanner');
      const scPlayBtn = document.getElementById('showcasePlayBtn');
      if (scBanner) scBanner.classList.toggle('hidden', !showcaseActive);
      if (scPlayBtn) scPlayBtn.textContent = playing ? '⏸ Pause' : '▶ Play';
    }

    this.updateInfo();
  }

  updateInfo() {
    const infoEl = document.getElementById('info');
    if (!infoEl) return;

    const selected = this.selectionManager.getSelectedObjects();

    if (selected.length === 0) {
      infoEl.innerHTML =
        'Click an object to select it.<br><span class="hint">Hold Shift + Click to select multiple objects.</span>';
      return;
    }

    if (selected.length === 1) {
      const record = selected[0];
      const { mesh, id, name, type } = record;
      const isLocked = this.objectManager.isObjectLocked(id);
      const isVisible = this.objectManager.isObjectVisible(id);
      const p = mesh.position;
      const s = mesh.scale;
      const g = mesh.geometry?.parameters || {};

      let size = '';
      if (!mesh.isMesh) {
        size = `Children: ${mesh.children.length}`;
      } else if (type === 'box' && g.width != null) {
        size = `Size: ${(g.width * s.x).toFixed(2)}×${(g.height * s.y).toFixed(2)}×${(g.depth * s.z).toFixed(2)}`;
      } else if (type === 'sphere' && g.radius != null) {
        size = `Radius: ${(g.radius * Math.max(s.x, s.y, s.z)).toFixed(2)}`;
      } else if (type === 'cylinder' && g.radiusTop != null) {
        size = `R: ${(g.radiusTop * Math.max(s.x, s.z)).toFixed(2)}, H: ${(g.height * s.y).toFixed(2)}`;
      } else {
        const boxSize = new THREE.Vector3();
        new THREE.Box3().setFromObject(mesh).getSize(boxSize);
        size = `Dimensions: ${boxSize.x.toFixed(2)}×${boxSize.y.toFixed(2)}×${boxSize.z.toFixed(2)}`;
      }

      const statusFlags = [];
      if (isLocked) statusFlags.push('Locked');
      if (!isVisible) statusFlags.push('Hidden');
      const roleNote =
        statusFlags.length > 0
          ? `${statusFlags.join(' · ')} (Transform disabled)`
          : 'Active Transform Target';

      infoEl.innerHTML = `
        <div class="info-item">
          <span class="dot ${isLocked ? 'dot-locked' : 'dot-primary'}"></span>
          <b>${escapeHtml(name)}</b> (${escapeHtml(type.toUpperCase())})
        </div>
        <div class="meta-id">ID: ${escapeHtml(id)}</div>
        <div class="hint" style="margin:6px 0">${escapeHtml(roleNote)}</div>
        Position: X:${p.x.toFixed(2)} Y:${p.y.toFixed(2)} Z:${p.z.toFixed(2)}<br>
        Scale: X:${s.x.toFixed(2)} Y:${s.y.toFixed(2)} Z:${s.z.toFixed(2)}<br>
        ${size}
      `;
      return;
    }

    // Multi-selection view
    const [primary, ...rest] = selected;
    const transformableTargets = this.selectionManager.getTransformableTargets();
    const transformableCount = transformableTargets.length;
    const pivotPos = this.selectionManager.isMultiTransformActive()
      ? this.selectionManager._multiProxy.position
      : null;
    const pivotLine = pivotPos
      ? `<div class="hint" style="margin:2px 0 4px">Pivot: X:${pivotPos.x.toFixed(2)} Y:${pivotPos.y.toFixed(2)} Z:${pivotPos.z.toFixed(2)}</div>`
      : '';

    const cuttersHtml = rest
      .map(obj => {
        const locked = this.objectManager.isObjectLocked(obj.id);
        return `
          <div class="info-item">
            <span class="dot ${locked ? 'dot-locked' : 'dot-secondary'}"></span>
            <span>${escapeHtml(obj.name)} <span class="meta-id">(${escapeHtml(obj.type)}${locked ? ', locked' : ''})</span></span>
          </div>`;
      })
      .join('');

    infoEl.innerHTML = `
      <b>${selected.length} Objects Selected</b>
      <div class="hint" style="margin:4px 0">
        Transforming ${transformableCount} unlocked visible object(s) together (${escapeHtml(this.gizmo.space)} space).
      </div>
      ${pivotLine}
      <div class="info-section">
        <div class="hint" style="margin-bottom:4px">Primary / Subtract Target:</div>
        <div class="info-item">
          <span class="dot ${this.objectManager.isObjectLocked(primary.id) ? 'dot-locked' : 'dot-primary'}"></span>
          <b>${escapeHtml(primary.name)}</b> <span class="meta-id">(${escapeHtml(primary.type)})</span>
        </div>
      </div>
      <div class="info-section">
        <div class="hint" style="margin-bottom:4px">Additional Selection (Cutters for Subtract):</div>
        ${cuttersHtml}
      </div>
    `;
  }

  _bindUI() {
    const addPopover = document.getElementById('addPopover');
    const addMenuTrigger = document.getElementById('addMenuTrigger');
    const closeAddPopover = () => addPopover?.classList.add('hidden');
    const toggleAddPopover = () => addPopover?.classList.toggle('hidden');

    if (addMenuTrigger && addPopover) {
      addMenuTrigger.onclick = e => {
        e.stopPropagation();
        toggleAddPopover();
      };
      document.addEventListener('pointerdown', e => {
        if (
          !addPopover.classList.contains('hidden') &&
          !addPopover.contains(e.target) &&
          e.target !== addMenuTrigger
        ) {
          closeAddPopover();
        }
      });
    }

    document.querySelectorAll('[data-quick-add]').forEach(btn => {
      btn.onclick = () => {
        const type = btn.dataset.quickAdd;
        if (type === 'group') {
          this.createGroup();
        } else {
          const shapeSel = document.getElementById('shapeSelect');
          if (shapeSel) shapeSel.value = type;
          this.addShape(type, document.getElementById('colorPicker').value);
        }
        closeAddPopover();
      };
    });

    document.querySelectorAll('[data-quick-light]').forEach(btn => {
      btn.onclick = () => {
        this.addLight(btn.dataset.quickLight);
        this.setRightTab('lighting');
        closeAddPopover();
      };
    });

    document.getElementById('addBtn').onclick = () =>
      this.addShape(
        document.getElementById('shapeSelect').value,
        document.getElementById('colorPicker').value
      );

    document.querySelectorAll('[data-mode]').forEach(btn => {
      btn.onclick = () => this.setTransformMode(btn.dataset.mode);
    });

    document.querySelectorAll('[data-space]').forEach(btn => {
      btn.onclick = () => this.setTransformSpace(btn.dataset.space);
    });

    document.querySelectorAll('[data-right-tab]').forEach(btn => {
      btn.onclick = () => this.setRightTab(btn.dataset.rightTab);
    });

    document.getElementById('zoomInBtn').onclick = () => this.zoomIn();
    document.getElementById('zoomOutBtn').onclick = () => this.zoomOut();

    document.getElementById('unionBtn').onclick = () => this.mergeObjects();
    document.getElementById('subtractBtn').onclick = () => this.subtractObjects();
    document.getElementById('intersectBtn').onclick = () => this.intersectObjects();

    document.getElementById('deleteBtn').onclick = () => this.deleteSelected();
    document.getElementById('undoBtn').onclick = () => this.undo();
    document.getElementById('redoBtn').onclick = () => this.redo();

    // Mobile responsive controls: Inspector sheet/drawer, AI shortcut, overflow menu, color sync, multi-select
    const rightSidebar = document.getElementById('rightSidebar');
    const mobileInspectorBtn = document.getElementById('mobileInspectorBtn');
    const mobileAiBtn = document.getElementById('mobileAiBtn');
    const mobileSheetCloseBtn = document.getElementById('mobileSheetCloseBtn');
    const mobileSheetExpandBtn = document.getElementById('mobileSheetExpandBtn');
    const mobileSheetBackdrop = document.getElementById('mobileSheetBackdrop');
    const mobileMoreBtn = document.getElementById('mobileMoreBtn');
    const topbarOverflowMenu = document.getElementById('topbarOverflowMenu');
    const multiSelectBtn = document.getElementById('multiSelectBtn');
    const colorPicker = document.getElementById('colorPicker');
    const mobileColorPicker = document.getElementById('mobileColorPicker');

    const isAiTabActive = () =>
      !document.getElementById('aiTabPane')?.classList.contains('tab-pane-hidden');

    const syncMobileHeaderButtons = () => {
      const open = Boolean(rightSidebar?.classList.contains('mobile-open'));
      const aiActive = open && isAiTabActive();
      mobileInspectorBtn?.classList.toggle('active-mode', open && !aiActive);
      mobileInspectorBtn?.setAttribute('aria-expanded', String(open));
      mobileAiBtn?.classList.toggle('active-mode', aiActive);
      mobileAiBtn?.setAttribute('aria-expanded', String(aiActive));
    };

    const closeOverflowMenu = () => {
      topbarOverflowMenu?.classList.remove('open');
      mobileMoreBtn?.setAttribute('aria-expanded', 'false');
    };

    const setMobileInspectorOpen = open => {
      if (!rightSidebar) return;
      rightSidebar.classList.toggle('mobile-open', open);
      if (!open) {
        rightSidebar.classList.remove('mobile-expanded');
        if (mobileSheetExpandBtn) mobileSheetExpandBtn.textContent = '⤢';
      }
      syncMobileHeaderButtons();
      mobileSheetBackdrop?.classList.toggle('hidden', !open);
      if (open) {
        closeAddPopover();
        closeOverflowMenu();
        requestAnimationFrame(() => this.materialPanel?.resizePreview());
      }
    };

    if (mobileInspectorBtn) {
      mobileInspectorBtn.onclick = e => {
        e.stopPropagation();
        const isOpen = rightSidebar?.classList.contains('mobile-open');
        setMobileInspectorOpen(!isOpen);
      };
    }
    if (mobileAiBtn) {
      mobileAiBtn.onclick = e => {
        e.stopPropagation();
        const isOpen = rightSidebar?.classList.contains('mobile-open');
        if (isOpen && isAiTabActive()) {
          setMobileInspectorOpen(false);
        } else {
          this.setRightTab('ai');
          setMobileInspectorOpen(true);
        }
      };
    }
    document.querySelectorAll('[data-right-tab]').forEach(btn => {
      btn.addEventListener('click', () => syncMobileHeaderButtons());
    });
    if (mobileSheetCloseBtn) {
      mobileSheetCloseBtn.onclick = () => setMobileInspectorOpen(false);
    }
    if (mobileSheetBackdrop) {
      mobileSheetBackdrop.onclick = () => setMobileInspectorOpen(false);
    }
    if (mobileSheetExpandBtn && rightSidebar) {
      mobileSheetExpandBtn.onclick = () => {
        const expanded = rightSidebar.classList.toggle('mobile-expanded');
        mobileSheetExpandBtn.textContent = expanded ? '⤡' : '⤢';
        requestAnimationFrame(() => this.materialPanel?.resizePreview());
      };
    }

    if (mobileMoreBtn && topbarOverflowMenu) {
      mobileMoreBtn.onclick = e => {
        e.stopPropagation();
        const willOpen = !topbarOverflowMenu.classList.contains('open');
        closeAddPopover();
        topbarOverflowMenu.classList.toggle('open', willOpen);
        mobileMoreBtn.setAttribute('aria-expanded', String(willOpen));
      };
      document.addEventListener('pointerdown', e => {
        if (
          topbarOverflowMenu.classList.contains('open') &&
          !topbarOverflowMenu.contains(e.target) &&
          e.target !== mobileMoreBtn
        ) {
          closeOverflowMenu();
        }
      });
    }

    if (multiSelectBtn) {
      multiSelectBtn.onclick = () => {
        this._multiSelectMode = !this._multiSelectMode;
        multiSelectBtn.classList.toggle('active-mode', this._multiSelectMode);
        multiSelectBtn.setAttribute('aria-pressed', String(this._multiSelectMode));
        this.setStatus(
          this._multiSelectMode
            ? 'Multi-Select ON: tap objects to add/remove from selection.'
            : 'Multi-Select OFF.',
          'info'
        );
      };
    }

    if (colorPicker && mobileColorPicker) {
      mobileColorPicker.value = colorPicker.value;
      mobileColorPicker.oninput = () => {
        colorPicker.value = mobileColorPicker.value;
      };
      colorPicker.oninput = () => {
        mobileColorPicker.value = colorPicker.value;
      };
    }

    document.getElementById('themeBtn').onclick = () => {
      closeOverflowMenu();
      this.toggleTheme();
    };
    document.getElementById('saveBtn').onclick = () => {
      closeOverflowMenu();
      this.saveScene();
    };
    document.getElementById('loadBtn').onclick = () => {
      closeOverflowMenu();
      document.getElementById('fileInput').click();
    };
    const sculptBannerExitBtn = document.getElementById('sculptBannerExitBtn');
    if (sculptBannerExitBtn) {
      sculptBannerExitBtn.onclick = () => this.exitSculptMode();
    }
    const showcasePlayBtn = document.getElementById('showcasePlayBtn');
    const showcaseSnapBtn = document.getElementById('showcaseSnapBtn');
    const showcaseExitBtn = document.getElementById('showcaseExitBtn');
    if (showcasePlayBtn) showcasePlayBtn.onclick = () => this.renderManager.togglePlay();
    if (showcaseSnapBtn) showcaseSnapBtn.onclick = () => this.renderShowcaseImage();
    if (showcaseExitBtn) showcaseExitBtn.onclick = () => this.exitShowcaseMode();
    document.getElementById('fileInput').onchange = e => {
      const file = e.target.files?.[0];
      if (file) {
        this.loadScene(file);
        e.target.value = '';
      }
    };

    window.addEventListener('keydown', e => {
      const target = e.target;
      const isTextControl =
        target &&
        (target.isContentEditable ||
          ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName));
      if (isTextControl) return;

      const mod = e.ctrlKey || e.metaKey;
      const keyLower = e.key.toLowerCase();
      const sculptActive = this.isSculptModeActive();

      if (mod && keyLower === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          this.redo();
        } else {
          this.undo();
        }
      } else if (mod && keyLower === 'y') {
        e.preventDefault();
        this.redo();
      } else if (e.key === 'Escape') {
        if (addPopover && !addPopover.classList.contains('hidden')) {
          closeAddPopover();
        } else if (topbarOverflowMenu?.classList.contains('open')) {
          closeOverflowMenu();
        } else if (rightSidebar?.classList.contains('mobile-open')) {
          setMobileInspectorOpen(false);
        } else if (this.renderManager?.isShowcaseActive()) {
          this.exitShowcaseMode();
        } else if (sculptActive) {
          this.exitSculptMode();
        } else {
          this.clearSelection();
        }
      } else if (sculptActive) {
        // Sculpt Mode brush radius shortcuts ([ / ])
        if (e.key === '[') {
          this.updateSculptSettings({
            radius: Math.max(0.1, Number((this.sculptManager.settings.radius - 0.1).toFixed(2)))
          });
        } else if (e.key === ']') {
          this.updateSculptSettings({
            radius: Math.min(4.0, Number((this.sculptManager.settings.radius + 0.1).toFixed(2)))
          });
        }
      } else if (mod && keyLower === 'a') {
        e.preventDefault();
        this.selectAll();
      } else if (!mod && e.shiftKey && keyLower === 'a') {
        e.preventDefault();
        toggleAddPopover();
      } else if (!mod && !e.shiftKey && !e.altKey && keyLower === 'g') {
        this.setTransformMode('translate');
      } else if (!mod && !e.shiftKey && !e.altKey && keyLower === 'r') {
        this.setTransformMode('rotate');
      } else if (!mod && !e.shiftKey && !e.altKey && keyLower === 's') {
        this.setTransformMode('scale');
      } else if (!mod && !e.shiftKey && !e.altKey && keyLower === 'x') {
        if (this.selectionManager.getSelectedIds().length > 0) {
          e.preventDefault();
          this.deleteSelected();
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (this.selectionManager.getSelectedIds().length > 0) {
          e.preventDefault();
          this.deleteSelected();
        }
      }
    });

    const handleViewportResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderManager?.resize(w, h);
      this.gizmo?.setSize(w <= 768 ? 1.2 : 1.0);
      if (w > 900 && rightSidebar?.classList.contains('mobile-open')) {
        setMobileInspectorOpen(false);
      }
      if (w > 768 && topbarOverflowMenu?.classList.contains('open')) {
        closeOverflowMenu();
      }
    };

    window.addEventListener('resize', handleViewportResize);
    window.addEventListener('orientationchange', () => {
      setTimeout(handleViewportResize, 120);
    });
  }

  animate() {
    if (this._disposed) return;
    this._rafId = requestAnimationFrame(() => this.animate());
    const now = performance.now();
    const dt = Math.min((now - this._lastFrameTime) / 1000, 0.1);
    this._lastFrameTime = now;
    updateShaderUniforms(this.objects, now * 0.001);
    this.orbit.update();
    if (this.renderManager) {
      this.renderManager.renderFrame(dt);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose() {
    this._disposed = true;
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    try {
      this.bridgeClient?.disconnect?.();
    } catch {}
    try {
      this.orbit?.dispose?.();
      this.gizmo?.dispose?.();
      this.renderer?.dispose?.();
      if (this.renderer?.domElement?.parentNode) {
        this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
      }
    } catch {}
  }
}
