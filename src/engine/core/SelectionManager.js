import * as THREE from 'three';

const PRIMARY_COLOR = 0x00ff88;
const SECONDARY_COLOR = 0xffaa00;
const LOCKED_COLOR = 0xff6b6b;

const _tempPos = new THREE.Vector3();
const _tempQuat = new THREE.Quaternion();
const _tempScale = new THREE.Vector3();
const _centroid = new THREE.Vector3();
const _deltaWorld = new THREE.Matrix4();
const _desiredWorld = new THREE.Matrix4();
const _parentWorldInv = new THREE.Matrix4();
const _desiredLocal = new THREE.Matrix4();

/**
 * Checks whether two THREE.Matrix4 values differ beyond floating-point noise.
 * @param {THREE.Matrix4} a
 * @param {THREE.Matrix4} b
 * @returns {boolean}
 */
function matricesDiffer(a, b) {
  if (!a || !b) return false;
  for (let i = 0; i < 16; i++) {
    if (Math.abs(a.elements[i] - b.elements[i]) > 1e-6) {
      return true;
    }
  }
  return false;
}

/**
 * Checks whether an Object3D or any of its descendants is a THREE.Mesh.
 * Empty THREE.Group nodes have empty Box3 bounds, so BoxHelper must not be used on them.
 * @param {THREE.Object3D} obj
 * @returns {boolean}
 */
function hasMeshDescendant(obj) {
  if (!obj) return false;
  if (obj.isMesh) return true;
  for (const child of obj.children || []) {
    if (hasMeshDescendant(child)) return true;
  }
  return false;
}

/**
 * Manages single and multi-object selection, non-destructive visual indicators,
 * and TransformControls attachment (including multi-object pivot transforms
 * across arbitrary parent hierarchies).
 */
export class SelectionManager {
  /**
   * @param {object} params
   * @param {THREE.Scene} params.scene
   * @param {import('./ObjectManager.js').ObjectManager} params.objectManager
   * @param {import('three/examples/jsm/controls/TransformControls.js').TransformControls} params.gizmo
   * @param {Function} [params.onSelectionChange]
   */
  constructor({ scene, objectManager, gizmo, onSelectionChange = null }) {
    this.scene = scene;
    this.objectManager = objectManager;
    this.gizmo = gizmo;
    this.onSelectionChange = onSelectionChange;

    // Ordered list of selected object IDs
    this._selectedIds = [];

    // World-space virtual pivot used when 2+ unlocked objects are transformed together
    this._multiProxy = new THREE.Object3D();
    this._multiProxy.name = '__multi_transform_proxy__';
    this.scene.add(this._multiProxy);

    // Drag tracking state
    this._dragSession = null;

    // Dedicated scene group for selection indicators (never touches mesh.material)
    this.helpersGroup = new THREE.Group();
    this.helpersGroup.name = '__selection_helpers__';
    this.scene.add(this.helpersGroup);

    // Map<id, { boxHelper: THREE.BoxHelper, wireMesh: THREE.Mesh | null }>
    this._visuals = new Map();

    // Shared wireframe materials for selection overlays
    this._primaryWireMat = new THREE.MeshBasicMaterial({
      color: PRIMARY_COLOR,
      wireframe: true,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1
    });

    this._secondaryWireMat = new THREE.MeshBasicMaterial({
      color: SECONDARY_COLOR,
      wireframe: true,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1
    });

    this._lockedWireMat = new THREE.MeshBasicMaterial({
      color: LOCKED_COLOR,
      wireframe: true,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1
    });
  }

  /**
   * Returns a copy of selected object IDs in selection order.
   * @returns {string[]}
   */
  getSelectedIds() {
    return [...this._selectedIds];
  }

  /**
   * Returns the primary (first selected) ID, or null.
   * @returns {string | null}
   */
  getPrimaryId() {
    return this._selectedIds[0] || null;
  }

  /**
   * Returns the Three.js Object3D of the primary selected object, or null.
   * @returns {THREE.Object3D | null}
   */
  getPrimaryMesh() {
    const id = this.getPrimaryId();
    return id ? this.objectManager.getMesh(id) : null;
  }

  /**
   * Returns full object records for all currently selected objects in order.
   * @returns {Array<{ id: string, name: string, type: string, mesh: THREE.Object3D }>}
   */
  getSelectedObjects() {
    return this._selectedIds
      .map(id => this.objectManager.getById(id))
      .filter(Boolean);
  }

  /**
   * Checks whether an object ID is currently selected.
   * @param {string} id
   * @returns {boolean}
   */
  isSelected(id) {
    return this._selectedIds.includes(id);
  }

  /**
   * Returns the effective list of selected records eligible for TransformControls:
   * - Excludes locked and hidden objects.
   * - Excludes descendants whose ancestor is also selected (prevents double-transforming).
   * @returns {Array<{ id: string, name: string, type: string, mesh: THREE.Object3D }>}
   */
  getTransformableTargets() {
    const candidates = this.getSelectedObjects().filter(
      rec =>
        !this.objectManager.isObjectLocked(rec.id) &&
        this.objectManager.isObjectVisible(rec.id)
    );
    const candidateObjs = new Set(candidates.map(rec => rec.mesh));

    return candidates.filter(rec => {
      let parent = rec.mesh.parent;
      while (parent && parent !== this.objectManager.group) {
        if (candidateObjs.has(parent)) {
          return false; // Ancestor is already in the transform set
        }
        parent = parent.parent;
      }
      return true;
    });
  }

  /**
   * Returns true when TransformControls is currently driving 2+ objects via _multiProxy.
   * @returns {boolean}
   */
  isMultiTransformActive() {
    return this.gizmo.object === this._multiProxy;
  }

  /**
   * Checks whether an object exists and is eligible for selection (not locked).
   * @param {string} id
   * @returns {boolean}
   */
  isSelectable(id) {
    return Boolean(id && this.objectManager.has(id) && !this.objectManager.isObjectLocked(id));
  }

  /**
   * Selects a single object (replacing any prior selection).
   * Locked objects are excluded from selection.
   * Passing null/undefined clears the selection.
   * @param {string | null} id
   */
  select(id) {
    if (!id) {
      this.clear();
      return;
    }
    if (!this.isSelectable(id)) return;
    if (this._selectedIds.length === 1 && this._selectedIds[0] === id) {
      this.sync();
      return;
    }

    this._selectedIds = [id];
    this._syncControlsAndVisuals();
    this._notifyChange();
  }

  /**
   * Toggles an object in or out of the multi-selection (Shift + Click behavior).
   * Locked objects cannot be added to selection.
   * @param {string} id
   */
  toggle(id) {
    if (!id || !this.objectManager.has(id)) return;

    const idx = this._selectedIds.indexOf(id);
    if (idx !== -1) {
      this._selectedIds.splice(idx, 1);
    } else {
      if (this.objectManager.isObjectLocked(id)) return;
      this._selectedIds.push(id);
    }

    this._syncControlsAndVisuals();
    this._notifyChange();
  }

  /**
   * Sets the selection to an explicit list of valid, unlocked object IDs.
   * @param {string[]} ids
   */
  setSelection(ids = []) {
    const uniqueValid = [];
    for (const id of ids) {
      if (this.isSelectable(id) && !uniqueValid.includes(id)) {
        uniqueValid.push(id);
      }
    }
    this._selectedIds = uniqueValid;
    this._syncControlsAndVisuals();
    this._notifyChange();
  }

  /**
   * Selects all currently visible, unlocked objects in the scene,
   * preserving deterministic hierarchy order.
   */
  selectAll() {
    const hierarchy = this.objectManager.listHierarchy();
    const selectableMeshes = hierarchy.filter(
      obj => !obj.isGroup && obj.effectiveVisible && !obj.effectiveLocked
    );
    const targets =
      selectableMeshes.length > 0
        ? selectableMeshes
        : hierarchy.filter(obj => obj.effectiveVisible && !obj.effectiveLocked);

    this.setSelection(targets.map(obj => obj.id));
  }

  /**
   * Re-synchronizes gizmo attachment and visual highlights without changing selection IDs
   * (e.g., after lock/unlock, visibility toggle, or reparenting).
   */
  sync() {
    this._syncControlsAndVisuals();
    this._notifyChange();
  }

  /**
   * Removes any IDs that no longer exist in ObjectManager (e.g. after undo/load).
   */
  pruneInvalid() {
    this._selectedIds = this._selectedIds.filter(id => this.objectManager.has(id));
    this._syncControlsAndVisuals();
    this._notifyChange();
  }

  /**
   * Clears the entire selection and detaches TransformControls.
   */
  clear() {
    if (this._selectedIds.length === 0 && this._visuals.size === 0 && !this.gizmo.object) {
      return;
    }
    this._selectedIds = [];
    this._syncControlsAndVisuals();
    this._notifyChange();
  }

  /**
   * Updates TransformControls attachment (single object or multi-object proxy)
   * and rebuilds selection highlight overlays.
   */
  _syncControlsAndVisuals() {
    // Prune deleted or newly locked objects from selection
    this._selectedIds = this._selectedIds.filter(id => this.isSelectable(id));

    const targets = this.getTransformableTargets();
    if (targets.length === 0) {
      this.gizmo.detach();
    } else if (targets.length === 1) {
      const targetObj = targets[0].mesh;
      if (this.gizmo.object !== targetObj) {
        this.gizmo.attach(targetObj);
      }
    } else {
      this._alignMultiProxy(targets);
      if (this.gizmo.object !== this._multiProxy) {
        this.gizmo.attach(this._multiProxy);
      }
    }

    this._rebuildVisuals();
  }

  /**
   * Positions _multiProxy at the world-space centroid of targets and aligns its
   * quaternion to the primary target's world orientation for Local coordinate mode.
   * @param {Array<{ mesh: THREE.Object3D }>} targets
   */
  _alignMultiProxy(targets) {
    _centroid.set(0, 0, 0);
    for (const rec of targets) {
      rec.mesh.updateWorldMatrix(true, false);
      rec.mesh.getWorldPosition(_tempPos);
      _centroid.add(_tempPos);
    }
    _centroid.divideScalar(targets.length);

    this._multiProxy.position.copy(_centroid);
    targets[0].mesh.getWorldQuaternion(this._multiProxy.quaternion);
    this._multiProxy.scale.set(1, 1, 1);
    this._multiProxy.updateMatrixWorld(true);
  }

  /**
   * Starts a TransformControls drag session, recording initial matrices for
   * single or multi-object transformations.
   */
  beginTransformDrag() {
    const targets = this.getTransformableTargets();
    if (targets.length === 0) {
      this._dragSession = null;
      return;
    }

    const isMulti = this.isMultiTransformActive() && targets.length >= 2;
    this._multiProxy.updateMatrixWorld(true);

    const proxyStartInv = isMulti
      ? this._multiProxy.matrixWorld.clone().invert()
      : null;

    const entries = targets.map(rec => {
      rec.mesh.updateMatrix();
      rec.mesh.updateWorldMatrix(true, false);
      return {
        id: rec.id,
        mesh: rec.mesh,
        startLocalMatrix: rec.mesh.matrix.clone(),
        startWorldMatrix: rec.mesh.matrixWorld.clone(),
        before: {
          position: rec.mesh.position.clone(),
          quaternion: rec.mesh.quaternion.clone(),
          scale: rec.mesh.scale.clone()
        }
      };
    });

    this._dragSession = {
      isMulti,
      proxyStartInv,
      entries
    };
  }

  /**
   * Applies incremental delta transforms from _multiProxy to every selected
   * unlocked object in its own parent's local coordinate space.
   */
  applyTransformDelta() {
    if (!this._dragSession) return;

    if (this._dragSession.isMulti) {
      this._multiProxy.updateMatrixWorld(true);
      _deltaWorld.multiplyMatrices(
        this._multiProxy.matrixWorld,
        this._dragSession.proxyStartInv
      );

      for (const entry of this._dragSession.entries) {
        const { mesh, startWorldMatrix } = entry;
        _desiredWorld.multiplyMatrices(_deltaWorld, startWorldMatrix);

        if (mesh.parent) {
          mesh.parent.updateWorldMatrix(true, false);
          const parentDet = mesh.parent.matrixWorld.determinant();
          if (Math.abs(parentDet) < 1e-10) continue;
          _parentWorldInv.copy(mesh.parent.matrixWorld).invert();
          _desiredLocal.multiplyMatrices(_parentWorldInv, _desiredWorld);
        } else {
          _desiredLocal.copy(_desiredWorld);
        }

        _desiredLocal.decompose(_tempPos, _tempQuat, _tempScale);
        mesh.position.copy(_tempPos);
        mesh.quaternion.copy(_tempQuat);
        mesh.scale.copy(_tempScale);
        mesh.updateMatrix();
        mesh.updateMatrixWorld(true);
      }
    }

    this.updateHelpers();
  }

  /**
   * Ends the TransformControls drag session and returns transform before/after entries
   * for Command-based Undo/Redo. Re-centers _multiProxy with identity scale.
   * @returns {{ changed: boolean, entries: Array<{ id: string, before: object, after: object }> }}
   */
  endTransformDrag() {
    if (!this._dragSession) return { changed: false, entries: [] };

    const transformEntries = [];
    for (const entry of this._dragSession.entries) {
      entry.mesh.updateMatrix();
      if (matricesDiffer(entry.startLocalMatrix, entry.mesh.matrix)) {
        transformEntries.push({
          id: entry.id,
          before: entry.before,
          after: {
            position: entry.mesh.position.clone(),
            quaternion: entry.mesh.quaternion.clone(),
            scale: entry.mesh.scale.clone()
          }
        });
      }
    }

    const wasMulti = this._dragSession.isMulti;
    this._dragSession = null;

    if (wasMulti) {
      const targets = this.getTransformableTargets();
      if (targets.length >= 2) {
        this._alignMultiProxy(targets);
      }
    }

    this.updateHelpers();
    return { changed: transformEntries.length > 0, entries: transformEntries };
  }

  /**
   * Rebuilds BoxHelper + wireframe overlays for all visible selected objects.
   */
  _rebuildVisuals() {
    this._clearVisuals();

    this._selectedIds.forEach((id, index) => {
      const record = this.objectManager.getById(id);
      if (!record) return;
      if (!this.objectManager.isObjectVisible(id)) return;

      const { mesh } = record;
      const isPrimary = index === 0;
      const isLocked = this.objectManager.isObjectLocked(id);
      const color = isLocked
        ? LOCKED_COLOR
        : isPrimary
          ? PRIMARY_COLOR
          : SECONDARY_COLOR;

      // Bounding box helper (handles both populated objects/groups and empty groups)
      let boxHelper;
      let isEmptyGroupHelper = false;
      if (hasMeshDescendant(mesh)) {
        boxHelper = new THREE.BoxHelper(mesh, color);
      } else {
        mesh.updateWorldMatrix(true, false);
        mesh.getWorldPosition(_tempPos);
        const box = new THREE.Box3().setFromCenterAndSize(
          _tempPos,
          new THREE.Vector3(1, 1, 1)
        );
        boxHelper = new THREE.Box3Helper(box, color);
        isEmptyGroupHelper = true;
      }
      boxHelper.raycast = () => {};
      this.helpersGroup.add(boxHelper);

      // Subtle wireframe overlay for meshes (shares geometry, synced via matrixWorld)
      let wireMesh = null;
      if (mesh.isMesh && mesh.geometry) {
        const wireMat = isLocked
          ? this._lockedWireMat
          : isPrimary
            ? this._primaryWireMat
            : this._secondaryWireMat;
        wireMesh = new THREE.Mesh(mesh.geometry, wireMat);
        wireMesh.raycast = () => {};
        this._syncWireMeshTransform(wireMesh, mesh);
        this.helpersGroup.add(wireMesh);
      }

      this._visuals.set(id, { boxHelper, wireMesh, isEmptyGroupHelper });
    });
  }

  /**
   * Updates existing selection helpers to match current mesh world transforms/geometries.
   */
  updateHelpers() {
    for (const [id, visual] of this._visuals.entries()) {
      const record = this.objectManager.getById(id);
      if (!record) continue;

      const { mesh } = record;
      mesh.updateWorldMatrix(true, true);

      if (visual.wireMesh) {
        if (visual.wireMesh.geometry !== mesh.geometry) {
          visual.wireMesh.geometry = mesh.geometry;
        }
        this._syncWireMeshTransform(visual.wireMesh, mesh);
      }

      if (visual.isEmptyGroupHelper) {
        mesh.getWorldPosition(_tempPos);
        visual.boxHelper.box.setFromCenterAndSize(
          _tempPos,
          new THREE.Vector3(1, 1, 1)
        );
      } else {
        visual.boxHelper.update();
      }
    }
  }

  /**
   * Copies world-space position, rotation, and slightly inflated scale onto the
   * wireframe overlay so it aligns accurately regardless of parent hierarchy transforms.
   * @param {THREE.Mesh} wireMesh
   * @param {THREE.Object3D} sourceObj
   */
  _syncWireMeshTransform(wireMesh, sourceObj) {
    sourceObj.updateWorldMatrix(true, false);
    sourceObj.matrixWorld.decompose(_tempPos, _tempQuat, _tempScale);
    wireMesh.position.copy(_tempPos);
    wireMesh.quaternion.copy(_tempQuat);
    wireMesh.scale.copy(_tempScale).multiplyScalar(1.002);
    wireMesh.updateMatrixWorld(true);
  }

  /**
   * Removes and disposes helper objects without disposing shared mesh geometries.
   */
  _clearVisuals() {
    for (const { boxHelper } of this._visuals.values()) {
      this.helpersGroup.remove(boxHelper);
      boxHelper.geometry.dispose();
      boxHelper.material.dispose();
    }
    this._visuals.clear();
    this.helpersGroup.clear();
  }

  _notifyChange() {
    if (typeof this.onSelectionChange === 'function') {
      this.onSelectionChange(this.getSelectedObjects());
    }
  }

  /**
   * Releases all internal resources when tearing down the editor.
   */
  dispose() {
    this._clearVisuals();
    this._primaryWireMat.dispose();
    this._secondaryWireMat.dispose();
    this._lockedWireMat.dispose();
    this.scene.remove(this.helpersGroup);
    this.scene.remove(this._multiProxy);
  }
}
