import {
  mergeObjects as performUnion,
  subtractObjects as performSubtraction,
  intersectObjects as performIntersection
} from '../geometry/BooleanOperations.js';

const TEX_SLOTS = ['map', 'roughnessMap', 'metalnessMap', 'normalMap', 'aoMap', 'emissiveMap'];

/**
 * Helper to collect resources from a single material or array of materials (including textures).
 */
function collectMaterialResources(material, mats, textures = null) {
  if (!material) return;
  const addOne = m => {
    if (!m) return;
    mats.add(m);
    if (textures) {
      for (const slot of TEX_SLOTS) {
        if (m[slot]) textures.add(m[slot]);
      }
    }
  };
  if (Array.isArray(material)) {
    material.forEach(addOne);
  } else {
    addOne(material);
  }
}

/**
 * Helper to collect all BufferGeometries, Materials, and Textures inside an Object3D subtree.
 */
function collectSubtreeResources(root, geos, mats, textures = null) {
  if (!root) return;
  root.traverse(node => {
    if (node.geometry) geos.add(node.geometry);
    if (node.material) {
      collectMaterialResources(node.material, mats, textures);
    }
  });
}

/**
 * Helper to apply { position, quaternion, scale } onto a Three.js Object3D.
 */
function applyTransformState(obj, state) {
  if (!obj || !state) return;
  obj.position.copy(state.position);
  obj.quaternion.copy(state.quaternion);
  obj.scale.copy(state.scale);
  obj.updateMatrix();
  obj.updateMatrixWorld(true);
}

/**
 * Command: Create a primitive, custom object, or empty group.
 */
export class CreateObjectCommand {
  constructor({ objectManager, selectionManager, type, options = {} }) {
    this.objectManager = objectManager;
    this.selectionManager = selectionManager;
    this.type = type;
    this.options = options;

    this.createdRecord = null;
    this.parentMesh = null;
    this.childIndex = -1;
    this.prevSelection = [];
    this.result = null;
    this.label = `Create ${type === 'group' ? 'Group' : type}`;
  }

  execute() {
    this.prevSelection = this.selectionManager.getSelectedIds();

    try {
      const record = this.objectManager.createObject(this.type, this.options);
      this.createdRecord = record;
      this.parentMesh = record.mesh.parent || this.objectManager.group;
      this.childIndex = this.parentMesh.children.indexOf(record.mesh);
      this.label = `Create ${record.name}`;

      if (this.options.select !== false && !this.objectManager.isObjectLocked(record.id)) {
        this.selectionManager.select(record.id);
      }

      this.result = {
        success: true,
        id: record.id,
        object: this.objectManager.serializeRecord(record),
        message: `Created ${record.name}`
      };
      return true;
    } catch (err) {
      this.result = {
        success: false,
        error: err.message || 'Failed to create object.'
      };
      return false;
    }
  }

  undo() {
    if (!this.createdRecord) return;
    this.objectManager.detachSubtree(this.createdRecord.id);
    this.selectionManager.setSelection(this.prevSelection);
  }

  redo() {
    if (!this.createdRecord) return;
    this.objectManager.restoreSubtree(
      this.createdRecord.mesh,
      this.parentMesh,
      this.childIndex
    );
    if (this.options.select !== false && !this.objectManager.isObjectLocked(this.createdRecord.id)) {
      this.selectionManager.select(this.createdRecord.id);
    } else {
      this.selectionManager.sync();
    }
  }

  collectResources(geos, mats, textures) {
    collectSubtreeResources(this.createdRecord?.mesh, geos, mats, textures);
  }
}

/**
 * Command: Delete one or more unlocked objects (preserving detached subtrees for Undo).
 */
export class DeleteObjectsCommand {
  constructor({ objectManager, selectionManager, targetIds }) {
    this.objectManager = objectManager;
    this.selectionManager = selectionManager;
    this.targetIds = Array.isArray(targetIds) ? [...targetIds] : [];

    this.deletedSubtrees = [];
    this.deletedIds = [];
    this.lockedErrors = [];
    this.prevSelection = [];
    this.result = null;
    this.label = 'Delete';
  }

  execute() {
    this.prevSelection = this.selectionManager.getSelectedIds();

    // Resolve unique valid unlocked root IDs (avoid double-detaching parent + child)
    const validIds = Array.from(new Set(this.targetIds)).filter(id =>
      this.objectManager.has(id)
    );
    const idSet = new Set(validIds);

    const rootIds = validIds.filter(id => {
      let current = this.objectManager.getMesh(id)?.parent;
      while (current && current !== this.objectManager.group) {
        if (current.userData?.id && idSet.has(current.userData.id)) {
          return false;
        }
        current = current.parent;
      }
      return true;
    });

    const unlockedRoots = [];
    for (const id of rootIds) {
      const rec = this.objectManager.getById(id);
      if (!rec) continue;

      if (this.objectManager.isObjectLocked(id)) {
        this.lockedErrors.push(`"${rec.name}" is locked. Unlock it before deleting.`);
        continue;
      }

      let lockedChild = null;
      rec.mesh.traverse(node => {
        if (lockedChild) return;
        const childRec = this.objectManager.findByMesh(node);
        if (childRec && childRec.mesh.userData?.locked) {
          lockedChild = childRec;
        }
      });

      if (lockedChild) {
        this.lockedErrors.push(
          `Child object "${lockedChild.name}" is locked. Unlock it before deleting.`
        );
        continue;
      }

      unlockedRoots.push(rec);
    }

    if (unlockedRoots.length === 0) {
      this.result = {
        success: false,
        error: this.lockedErrors[0] || 'No valid objects selected to delete.'
      };
      return false;
    }

    this.deletedSubtrees = [];
    this.deletedIds = [];
    const deletedNames = [];

    for (const rec of unlockedRoots) {
      rec.mesh.traverse(node => {
        const subRec = this.objectManager.findByMesh(node);
        if (subRec) this.deletedIds.push(subRec.id);
      });
      deletedNames.push(rec.name);

      const detached = this.objectManager.detachSubtree(rec.id);
      if (detached) {
        this.deletedSubtrees.push(detached);
      }
    }

    this.label =
      deletedNames.length === 1
        ? `Delete ${deletedNames[0]}`
        : `Delete ${deletedNames.length} objects`;

    this.selectionManager.pruneInvalid();
    this.result = {
      success: true,
      deletedIds: [...this.deletedIds],
      lockedErrors: [...this.lockedErrors]
    };
    return true;
  }

  undo() {
    // Restore in reverse order so child indices stay exact
    for (let i = this.deletedSubtrees.length - 1; i >= 0; i--) {
      const { mesh, parentMesh, childIndex } = this.deletedSubtrees[i];
      this.objectManager.restoreSubtree(mesh, parentMesh, childIndex);
    }
    this.selectionManager.setSelection(this.prevSelection);
  }

  redo() {
    for (const { id } of this.deletedSubtrees) {
      this.objectManager.detachSubtree(id);
    }
    this.selectionManager.pruneInvalid();
  }

  collectResources(geos, mats, textures) {
    for (const { mesh } of this.deletedSubtrees) {
      collectSubtreeResources(mesh, geos, mats, textures);
    }
  }
}

/**
 * Command: Transform (move / rotate / scale) one or multiple objects.
 */
export class TransformCommand {
  /**
   * @param {object} params
   * @param {import('./ObjectManager.js').ObjectManager} params.objectManager
   * @param {import('./SelectionManager.js').SelectionManager} params.selectionManager
   * @param {string} params.label
   * @param {Array<{ id: string, before: { position, quaternion, scale }, after: { position, quaternion, scale } }>} params.entries
   */
  constructor({ objectManager, selectionManager, label, entries }) {
    this.objectManager = objectManager;
    this.selectionManager = selectionManager;
    this.label = label;
    this.entries = entries;
  }

  execute() {
    for (const entry of this.entries) {
      const obj = this.objectManager.getMesh(entry.id);
      applyTransformState(obj, entry.after);
    }
    this.selectionManager.sync();
    return true;
  }

  undo() {
    for (const entry of this.entries) {
      const obj = this.objectManager.getMesh(entry.id);
      applyTransformState(obj, entry.before);
    }
    this.selectionManager.sync();
  }

  redo() {
    this.execute();
  }
}

/**
 * Command: Rename an object without altering its UUID.
 */
export class RenameObjectCommand {
  constructor({ objectManager, id, oldName, newName }) {
    this.objectManager = objectManager;
    this.id = id;
    this.oldName = oldName;
    this.newName = newName;
    this.label = `Rename ${oldName} → ${newName}`;
    this.result = null;
  }

  execute() {
    this.result = this.objectManager.renameObject(this.id, this.newName);
    return this.result.success;
  }

  undo() {
    this.objectManager.renameObject(this.id, this.oldName);
  }

  redo() {
    this.execute();
  }
}

/**
 * Command: Toggle or set object visibility.
 */
export class VisibilityCommand {
  constructor({ objectManager, selectionManager, id, objectName, oldVisible, newVisible }) {
    this.objectManager = objectManager;
    this.selectionManager = selectionManager;
    this.id = id;
    this.objectName = objectName;
    this.oldVisible = Boolean(oldVisible);
    this.newVisible = Boolean(newVisible);
    this.label = `${this.newVisible ? 'Show' : 'Hide'} ${objectName}`;
    this.result = null;
  }

  execute() {
    this.result = this.objectManager.setVisibility(this.id, this.newVisible);
    if (!this.result.success) return false;
    this.selectionManager.sync();
    return true;
  }

  undo() {
    this.objectManager.setVisibility(this.id, this.oldVisible);
    this.selectionManager.sync();
  }

  redo() {
    this.execute();
  }
}

/**
 * Command: Lock or unlock an object (preserving prior selection when locking).
 */
export class LockCommand {
  constructor({ objectManager, selectionManager, id, objectName, oldLocked, newLocked }) {
    this.objectManager = objectManager;
    this.selectionManager = selectionManager;
    this.id = id;
    this.objectName = objectName;
    this.oldLocked = Boolean(oldLocked);
    this.newLocked = Boolean(newLocked);
    this.prevSelection = [];
    this.label = `${this.newLocked ? 'Lock' : 'Unlock'} ${objectName}`;
    this.result = null;
  }

  execute() {
    this.prevSelection = this.selectionManager.getSelectedIds();
    this.result = this.objectManager.setLocked(this.id, this.newLocked);
    if (!this.result.success) return false;
    this.selectionManager.sync();
    return true;
  }

  undo() {
    this.objectManager.setLocked(this.id, this.oldLocked);
    this.selectionManager.setSelection(this.prevSelection);
  }

  redo() {
    this.objectManager.setLocked(this.id, this.newLocked);
    this.selectionManager.sync();
  }
}

/**
 * Command: Move one or more objects into/out of groups while preserving world-space transforms.
 */
export class ReparentCommand {
  constructor({ objectManager, selectionManager, ids, targetParentId }) {
    this.objectManager = objectManager;
    this.selectionManager = selectionManager;
    this.ids = Array.from(new Set(ids || [])).filter(id => objectManager.has(id));
    this.targetParentId = targetParentId || null;
    this.entries = [];
    this.result = null;
    this.label = 'Move in Hierarchy';
  }

  execute() {
    if (this.ids.length === 0) {
      this.result = { success: false, error: 'No valid objects to move.' };
      return false;
    }

    const moved = [];
    const errors = [];
    this.entries = [];

    for (const id of this.ids) {
      const mesh = this.objectManager.getMesh(id);
      if (!mesh) continue;

      const oldParentMesh = mesh.parent || this.objectManager.group;
      const oldParentId = this.objectManager.getParentId(id);
      const oldChildIndex = oldParentMesh.children.indexOf(mesh);
      const beforeTransform = {
        position: mesh.position.clone(),
        quaternion: mesh.quaternion.clone(),
        scale: mesh.scale.clone()
      };

      const res = this.objectManager.reparentObject(id, this.targetParentId);
      if (res.success) {
        const newParentMesh = mesh.parent || this.objectManager.group;
        const newChildIndex = newParentMesh.children.indexOf(mesh);
        const afterTransform = {
          position: mesh.position.clone(),
          quaternion: mesh.quaternion.clone(),
          scale: mesh.scale.clone()
        };
        this.entries.push({
          id,
          oldParentId,
          oldParentMesh,
          oldChildIndex,
          newParentId: this.targetParentId,
          newParentMesh,
          newChildIndex,
          beforeTransform,
          afterTransform
        });
        moved.push(res.object);
      } else if (res.error) {
        errors.push(res.error);
      }
    }

    if (moved.length === 0) {
      this.result = {
        success: false,
        error: errors[0] || 'Could not move object(s).'
      };
      return false;
    }

    const destLabel = this.targetParentId
      ? this.objectManager.getById(this.targetParentId)?.name || 'Group'
      : 'Scene Root';
    this.label =
      moved.length === 1
        ? `Move ${moved[0].name} → ${destLabel}`
        : `Move ${moved.length} objects → ${destLabel}`;

    this.selectionManager.sync();
    this.result = {
      success: true,
      object: moved[0],
      movedObjects: moved
    };
    return true;
  }

  undo() {
    for (let i = this.entries.length - 1; i >= 0; i--) {
      const entry = this.entries[i];
      const mesh = this.objectManager.getMesh(entry.id);
      if (!mesh) continue;
      this.objectManager.restoreSubtree(mesh, entry.oldParentMesh, entry.oldChildIndex);
      applyTransformState(mesh, entry.beforeTransform);
    }
    this.selectionManager.sync();
  }

  redo() {
    for (const entry of this.entries) {
      const mesh = this.objectManager.getMesh(entry.id);
      if (!mesh) continue;
      this.objectManager.restoreSubtree(mesh, entry.newParentMesh, entry.newChildIndex);
      applyTransformState(mesh, entry.afterTransform);
    }
    this.selectionManager.sync();
  }
}

/**
 * Command: Boolean Union or Boolean Intersection (replaces input meshes with a new mesh).
 */
export class BooleanReplaceCommand {
  constructor({ objectManager, selectionManager, operation, objectIds }) {
    this.objectManager = objectManager;
    this.selectionManager = selectionManager;
    this.operation = operation; // 'union' | 'intersect'
    this.objectIds = Array.isArray(objectIds) ? [...objectIds] : [];

    this.prevSelection = [];
    this.removedSubtrees = [];
    this.resultRecord = null;
    this.resultParentMesh = null;
    this.resultChildIndex = -1;
    this.result = null;
    this.label = operation === 'union' ? 'Boolean Union' : 'Boolean Intersect';
  }

  execute() {
    this.prevSelection = this.selectionManager.getSelectedIds();

    const fn = this.operation === 'union' ? performUnion : performIntersection;
    const res = fn(this.objectManager, this.objectIds, { deferDisposal: true });
    this.result = res;

    if (!res.success) return false;

    this.removedSubtrees = res.removedSubtrees || [];
    this.resultRecord = this.objectManager.getById(res.resultId);
    if (this.resultRecord) {
      this.resultParentMesh = this.resultRecord.mesh.parent || this.objectManager.group;
      this.resultChildIndex = this.resultParentMesh.children.indexOf(
        this.resultRecord.mesh
      );
      this.label =
        this.operation === 'union'
          ? `Boolean Union (${this.resultRecord.name})`
          : `Boolean Intersect (${this.resultRecord.name})`;
    }

    this.selectionManager.setSelection([res.resultId]);
    return true;
  }

  undo() {
    if (!this.resultRecord) return;
    this.objectManager.detachSubtree(this.resultRecord.id);

    for (let i = this.removedSubtrees.length - 1; i >= 0; i--) {
      const { mesh, parentMesh, childIndex } = this.removedSubtrees[i];
      this.objectManager.restoreSubtree(mesh, parentMesh, childIndex);
    }

    this.selectionManager.setSelection(this.prevSelection);
  }

  redo() {
    if (!this.resultRecord) return;
    for (const { id } of this.removedSubtrees) {
      this.objectManager.detachSubtree(id);
    }

    this.objectManager.restoreSubtree(
      this.resultRecord.mesh,
      this.resultParentMesh,
      this.resultChildIndex
    );
    this.selectionManager.setSelection([this.resultRecord.id]);
  }

  collectResources(geos, mats, textures) {
    collectSubtreeResources(this.resultRecord?.mesh, geos, mats, textures);
    for (const { mesh } of this.removedSubtrees) {
      collectSubtreeResources(mesh, geos, mats, textures);
    }
  }
}

/**
 * Command: Boolean Subtraction (updates target geometry/materials & detaches cutters).
 */
export class BooleanSubtractCommand {
  constructor({ objectManager, selectionManager, targetId, cutterIds }) {
    this.objectManager = objectManager;
    this.selectionManager = selectionManager;
    this.targetId = targetId;
    this.cutterIds = Array.isArray(cutterIds) ? [...cutterIds] : [];

    this.prevSelection = [];
    this.beforeState = null;
    this.afterState = null;
    this.removedSubtrees = [];
    this.result = null;
    this.label = 'Boolean Subtract';
  }

  execute() {
    this.prevSelection = this.selectionManager.getSelectedIds();

    const targetName = this.objectManager.getById(this.targetId)?.name || 'Target';
    const res = performSubtraction(this.objectManager, this.targetId, this.cutterIds, {
      deferDisposal: true
    });
    this.result = res;

    if (!res.success) return false;

    this.beforeState = res.previousTargetState;
    const updatedMesh = this.objectManager.getMesh(this.targetId);
    const updatedRec = this.objectManager.getById(this.targetId);
    this.afterState = {
      geometry: updatedMesh.geometry,
      material: updatedMesh.material,
      type: updatedRec.type
    };
    this.removedSubtrees = res.removedSubtrees || [];
    this.label = `Boolean Subtract (${targetName})`;

    this.selectionManager.setSelection([this.targetId]);
    return true;
  }

  undo() {
    if (!this.beforeState) return;
    this.objectManager.replaceObjectGeometry(
      this.targetId,
      this.beforeState,
      false // keep afterState alive for Redo
    );

    for (let i = this.removedSubtrees.length - 1; i >= 0; i--) {
      const { mesh, parentMesh, childIndex } = this.removedSubtrees[i];
      this.objectManager.restoreSubtree(mesh, parentMesh, childIndex);
    }

    this.selectionManager.setSelection(this.prevSelection);
  }

  redo() {
    if (!this.afterState) return;
    for (const { id } of this.removedSubtrees) {
      this.objectManager.detachSubtree(id);
    }

    this.objectManager.replaceObjectGeometry(
      this.targetId,
      this.afterState,
      false // keep beforeState alive for Undo
    );
    this.selectionManager.setSelection([this.targetId]);
  }

  collectResources(geos, mats, textures) {
    if (this.beforeState) {
      if (this.beforeState.geometry) geos.add(this.beforeState.geometry);
      collectMaterialResources(this.beforeState.material, mats, textures);
    }
    if (this.afterState) {
      if (this.afterState.geometry) geos.add(this.afterState.geometry);
      collectMaterialResources(this.afterState.material, mats, textures);
    }
    for (const { mesh } of this.removedSubtrees) {
      collectSubtreeResources(mesh, geos, mats, textures);
    }
  }
}

/**
 * Command: Assigns or replaces material(s) on one or more meshes (supports
 * property edits, type switches, textures, presets, and multi-material slots).
 */
export class MaterialAssignmentCommand {
  /**
   * @param {object} params
   * @param {import('./ObjectManager.js').ObjectManager} params.objectManager
   * @param {string} params.label
   * @param {Array<{ id: string, before: THREE.Material|THREE.Material[], after: THREE.Material|THREE.Material[] }>} params.entries
   */
  constructor({ objectManager, label, entries }) {
    this.objectManager = objectManager;
    this.label = label || 'Edit Material';
    this.entries = entries || [];
  }

  _applyMaterial(id, matOrArr) {
    const mesh = this.objectManager.getMesh(id);
    if (!mesh || !mesh.isMesh) return;
    mesh.material = Array.isArray(matOrArr) ? [...matOrArr] : matOrArr;
  }

  execute() {
    for (const entry of this.entries) {
      this._applyMaterial(entry.id, entry.after);
    }
    return true;
  }

  undo() {
    for (const entry of this.entries) {
      this._applyMaterial(entry.id, entry.before);
    }
  }

  redo() {
    this.execute();
  }

  collectResources(geos, mats, textures) {
    for (const entry of this.entries) {
      collectMaterialResources(entry.before, mats, textures);
      collectMaterialResources(entry.after, mats, textures);
    }
  }
}

/**
 * Command: Mutates shared material instance(s) directly in-place (when Shared Editing is enabled).
 */
export class SharedMaterialPropertyCommand {
  /**
   * @param {object} params
   * @param {import('./MaterialManager.js').MaterialManager} params.materialManager
   * @param {string} params.label
   * @param {Array<{ material: THREE.Material, beforeState: object, beforeTextures: object, afterState: object, afterTextures: object }>} params.entries
   */
  constructor({ materialManager, label, entries }) {
    this.materialManager = materialManager;
    this.label = label || 'Edit Shared Material';
    this.entries = entries || [];
  }

  _restore(entry, state, textures) {
    this.materialManager.applyStateToMaterial(entry.material, state);
    for (const slot of TEX_SLOTS) {
      if (slot in entry.material) {
        this.materialManager.assignTextureToMaterial(
          entry.material,
          slot,
          textures[slot] || null
        );
      }
    }
  }

  execute() {
    for (const entry of this.entries) {
      this._restore(entry, entry.afterState, entry.afterTextures);
    }
    return true;
  }

  undo() {
    for (const entry of this.entries) {
      this._restore(entry, entry.beforeState, entry.beforeTextures);
    }
  }

  redo() {
    this.execute();
  }

  collectResources(geos, mats, textures) {
    for (const entry of this.entries) {
      collectMaterialResources(entry.material, mats, textures);
      if (textures) {
        for (const slot of TEX_SLOTS) {
          if (entry.beforeTextures?.[slot]) textures.add(entry.beforeTextures[slot]);
          if (entry.afterTextures?.[slot]) textures.add(entry.afterTextures[slot]);
        }
      }
    }
  }
}

/**
 * Command: Saves a custom material into the persistent Material Library.
 */
export class SaveLibraryMaterialCommand {
  constructor({ materialManager, name, state }) {
    this.materialManager = materialManager;
    this.name = name;
    this.state = state;
    this.savedEntry = null;
    this.result = null;
    this.label = `Save Material "${name}"`;
  }

  execute() {
    const res = this.materialManager.addCustomMaterial({
      name: this.name,
      state: this.state
    });
    this.result = res;
    if (!res.success) return false;
    this.savedEntry = res.entry;
    this.label = `Save Material "${res.entry.name}"`;
    return true;
  }

  undo() {
    if (!this.savedEntry) return;
    this.materialManager.deleteCustomMaterial(this.savedEntry.id);
  }

  redo() {
    if (!this.savedEntry) return;
    this.materialManager.restoreCustomMaterial(this.savedEntry);
  }
}

/**
 * Command: Deletes a custom material from the persistent Material Library.
 */
export class DeleteLibraryMaterialCommand {
  constructor({ materialManager, id }) {
    this.materialManager = materialManager;
    this.id = id;
    this.removedEntry = null;
    this.removedIndex = -1;
    this.result = null;
    this.label = 'Delete Library Material';
  }

  execute() {
    const res = this.materialManager.deleteCustomMaterial(this.id);
    this.result = res;
    if (!res.success) return false;
    this.removedEntry = res.removed;
    this.removedIndex = res.index;
    this.label = `Delete Material "${res.removed.name}"`;
    return true;
  }

  undo() {
    if (!this.removedEntry) return;
    this.materialManager.restoreCustomMaterial(this.removedEntry, this.removedIndex);
  }

  redo() {
    if (!this.removedEntry) return;
    this.materialManager.deleteCustomMaterial(this.removedEntry.id);
  }
}

/**
 * Command: Creates a scene light via LightingManager.
 */
export class CreateLightCommand {
  constructor({ lightingManager, type, config = {}, onSelectLight = null }) {
    this.lightingManager = lightingManager;
    this.type = type;
    this.config = config;
    this.onSelectLight = onSelectLight;
    this.createdSnapshot = null;
    this.result = null;
    this.label = `Add ${type} Light`;
  }

  execute() {
    try {
      const rec = this.lightingManager.createLight(this.type, this.config);
      this.createdSnapshot = this.lightingManager.serializeLight(rec);
      this.label = `Add ${rec.name}`;
      this.onSelectLight?.(rec.id, false);
      this.result = { success: true, id: rec.id, light: this.createdSnapshot };
      return true;
    } catch (err) {
      this.result = { success: false, error: err.message || 'Failed to add light.' };
      return false;
    }
  }

  undo() {
    if (!this.createdSnapshot) return;
    this.lightingManager.deleteLight(this.createdSnapshot.id);
    this.onSelectLight?.(null, false);
  }

  redo() {
    if (!this.createdSnapshot) return;
    const rec = this.lightingManager.createLight(
      this.createdSnapshot.type,
      this.createdSnapshot
    );
    this.onSelectLight?.(rec.id, false);
  }
}

/**
 * Command: Deletes a scene light via LightingManager.
 */
export class DeleteLightCommand {
  constructor({ lightingManager, id, onSelectLight = null }) {
    this.lightingManager = lightingManager;
    this.id = id;
    this.onSelectLight = onSelectLight;
    this.deletedSnapshot = null;
    this.result = null;
    this.label = 'Delete Light';
  }

  execute() {
    const snap = this.lightingManager.deleteLight(this.id);
    if (!snap) {
      this.result = { success: false, error: `Light "${this.id}" not found.` };
      return false;
    }
    this.deletedSnapshot = snap;
    this.label = `Delete ${snap.name}`;
    this.onSelectLight?.(null, false);
    this.result = { success: true, deletedId: this.id };
    return true;
  }

  undo() {
    if (!this.deletedSnapshot) return;
    const rec = this.lightingManager.createLight(
      this.deletedSnapshot.type,
      this.deletedSnapshot
    );
    this.onSelectLight?.(rec.id, false);
  }

  redo() {
    if (!this.deletedSnapshot) return;
    this.lightingManager.deleteLight(this.deletedSnapshot.id);
    this.onSelectLight?.(null, false);
  }
}

/**
 * Command: Updates a single light's properties, position, target, or shadow config.
 */
export class LightPropertyCommand {
  constructor({ lightingManager, id, label, before, after }) {
    this.lightingManager = lightingManager;
    this.id = id;
    this.label = label || 'Edit Light';
    this.before = before;
    this.after = after;
  }

  execute() {
    return this.lightingManager.updateLightProperties(this.id, this.after);
  }

  undo() {
    this.lightingManager.updateLightProperties(this.id, this.before);
  }

  redo() {
    this.execute();
  }
}

/**
 * Command: Restores a full LightingManager state (used for presets, global shadows,
 * background changes, and environment/HDRI changes).
 */
export class LightingStateCommand {
  constructor({ lightingManager, label, beforeState, afterState, onSync = null }) {
    this.lightingManager = lightingManager;
    this.label = label || 'Update Lighting';
    this.beforeState = beforeState;
    this.afterState = afterState;
    this.onSync = onSync;
  }

  execute() {
    this.lightingManager.deserialize(this.afterState).then(() => this.onSync?.());
    return true;
  }

  undo() {
    this.lightingManager.deserialize(this.beforeState).then(() => this.onSync?.());
  }

  redo() {
    this.lightingManager.deserialize(this.afterState).then(() => this.onSync?.());
  }
}

/**
 * Command: Records a completed sculpting brush stroke as a compact vertex delta
 * (changed vertex indices + before/after positions & normals).
 * One history entry per completed stroke rather than per pointermove event.
 */
export class SculptStrokeCommand {
  constructor({
    objectManager,
    selectionManager,
    sculptManager,
    targetId,
    brushName,
    indices,
    beforePositions,
    afterPositions,
    beforeNormals = null,
    afterNormals = null
  }) {
    this.objectManager = objectManager;
    this.selectionManager = selectionManager;
    this.sculptManager = sculptManager;
    this.targetId = targetId;
    this.indices = indices;
    this.beforePositions = beforePositions;
    this.afterPositions = afterPositions;
    this.beforeNormals = beforeNormals;
    this.afterNormals = afterNormals;

    const rec = this.objectManager.getById(targetId);
    const niceBrush = brushName
      ? brushName.charAt(0).toUpperCase() + brushName.slice(1)
      : 'Brush';
    this.label = `Sculpt ${niceBrush} (${rec?.name || 'Mesh'})`;
  }

  _applyDelta(positions, normals) {
    const rec = this.objectManager.getById(this.targetId);
    const geo = rec?.mesh?.geometry;
    if (!geo?.attributes?.position) return false;

    const posAttr = geo.attributes.position;
    const posArr = posAttr.array;
    const normAttr = geo.attributes.normal;
    const normArr = normAttr?.array;

    const n = this.indices.length;
    for (let k = 0; k < n; k++) {
      const dst = this.indices[k] * 3;
      const src = k * 3;
      if (dst + 2 >= posArr.length) continue;
      posArr[dst] = positions[src];
      posArr[dst + 1] = positions[src + 1];
      posArr[dst + 2] = positions[src + 2];

      if (normArr && normals) {
        normArr[dst] = normals[src];
        normArr[dst + 1] = normals[src + 1];
        normArr[dst + 2] = normals[src + 2];
      }
    }

    posAttr.needsUpdate = true;
    if (normAttr && normals) {
      normAttr.needsUpdate = true;
    } else {
      geo.computeVertexNormals();
    }

    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    geo.boundsTree = null;
    geo.halfEdges = null;
    geo.groupIndices = null;

    if (this.sculptManager?.isActive() && this.sculptManager.getTargetId() === this.targetId) {
      this.sculptManager.refreshGeometryCache(true);
    }
    this.selectionManager?.sync();
    return true;
  }

  execute() {
    return this._applyDelta(this.afterPositions, this.afterNormals);
  }

  undo() {
    this._applyDelta(this.beforePositions, this.beforeNormals);
  }

  redo() {
    this._applyDelta(this.afterPositions, this.afterNormals);
  }
}

/**
 * Command: Subdivides a mesh's BufferGeometry (1-to-4 midpoint subdivision)
 * and retains both before/after geometries for lossless Undo/Redo and safe disposal.
 */
export class SubdivideGeometryCommand {
  constructor({
    objectManager,
    selectionManager,
    sculptManager,
    targetId,
    beforeGeometry,
    afterGeometry,
    label
  }) {
    this.objectManager = objectManager;
    this.selectionManager = selectionManager;
    this.sculptManager = sculptManager;
    this.targetId = targetId;
    this.beforeGeometry = beforeGeometry;
    this.afterGeometry = afterGeometry;

    const rec = this.objectManager.getById(targetId);
    this.label = label || `Subdivide ${rec?.name || 'Mesh'}`;
  }

  _swapGeometry(nextGeo) {
    const rec = this.objectManager.getById(this.targetId);
    if (!rec?.mesh || !nextGeo) return false;

    rec.mesh.geometry = nextGeo;
    nextGeo.computeBoundingBox();
    nextGeo.computeBoundingSphere();
    nextGeo.boundsTree = null;
    nextGeo.halfEdges = null;
    nextGeo.groupIndices = null;

    if (this.sculptManager?.isActive() && this.sculptManager.getTargetId() === this.targetId) {
      this.sculptManager.refreshGeometryCache(true);
    }
    this.selectionManager?.sync();
    return true;
  }

  execute() {
    return this._swapGeometry(this.afterGeometry);
  }

  undo() {
    this._swapGeometry(this.beforeGeometry);
  }

  redo() {
    this._swapGeometry(this.afterGeometry);
  }

  collectResources(geos) {
    if (this.beforeGeometry) geos.add(this.beforeGeometry);
    if (this.afterGeometry) geos.add(this.afterGeometry);
  }
}
