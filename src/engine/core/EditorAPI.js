import * as THREE from 'three';
import { validateToolArgs, TOOL_DEFINITIONS } from '../shared/toolSchemas.js';
import { TransformCommand } from './Commands.js';
import { getMeshStats } from '../geometry/Subdivision.js';

function round3(n) {
  return Math.round((Number(n) || 0) * 1000) / 1000;
}

function vec3ToPlain(v) {
  return { x: round3(v.x), y: round3(v.y), z: round3(v.z) };
}

function summarizeMaterial(material) {
  if (!material) return null;
  const one = m => ({
    type: m.type || 'Material',
    color: m.color ? `#${m.color.getHexString()}` : null,
    roughness: m.roughness !== undefined ? round3(m.roughness) : null,
    metalness: m.metalness !== undefined ? round3(m.metalness) : null,
    opacity: m.opacity !== undefined ? round3(m.opacity) : 1,
    transparent: Boolean(m.transparent)
  });
  return Array.isArray(material) ? material.map(one) : one(material);
}

/**
 * Centralized, validated Editor API facade over ThreeJSEditor.
 *
 * Security & Architecture Rules:
 * - Never exposes raw Three.js objects (THREE.Mesh, THREE.Scene, THREE.Material).
 * - Never evaluates arbitrary JavaScript strings.
 * - Validates all inputs against shared/toolSchemas.js.
 * - Integrates all mutations with HistoryManager (Undo/Redo).
 * - Enforces confirmation prompts for bulk/destructive deletions.
 * - Supports transactional rollback for multi-step plans.
 */
export class EditorAPI {
  /**
   * @param {import('../main.js').ThreeJSEditor} editor
   */
  constructor(editor) {
    this._editor = editor;
  }

  getToolDefinitions() {
    return TOOL_DEFINITIONS;
  }

  // =========================================================================
  // Internal Safe Resolvers
  // =========================================================================

  _resolveObjectId(idOrRef) {
    if (!idOrRef || typeof idOrRef !== 'string') return null;
    const trimmed = idOrRef.trim();
    const om = this._editor.objectManager;

    if (trimmed === '$selected') {
      return this._editor.selectionManager.getSelectedIds()[0] || null;
    }
    if (trimmed === '$last') {
      const all = om.listObjects();
      return all.length > 0 ? all[all.length - 1].id : null;
    }

    if (om.has(trimmed)) return trimmed;

    // Exact case-insensitive name match
    const lower = trimmed.toLowerCase();
    const all = om.listObjects();
    const exact = all.find(o => o.name.toLowerCase() === lower);
    if (exact) return exact.id;

    // Normalized type alias (e.g. "cube" -> "box", "donut" -> "torus")
    const typeAliases = {
      cube: 'box',
      donut: 'torus',
      icosphere: 'icosahedron',
      knot: 'torusKnot',
      torusknot: 'torusKnot'
    };
    const typeAlias = typeAliases[lower] || lower;
    const byType = all.filter(o => o.type.toLowerCase() === typeAlias.toLowerCase());
    if (byType.length > 0) {
      return byType[byType.length - 1].id;
    }

    // Partial name match
    const partial = all.find(o => o.name.toLowerCase().includes(lower));
    return partial ? partial.id : null;
  }

  _resolveObjectIds(idsOrRefs) {
    if (!Array.isArray(idsOrRefs)) return [];
    const resolved = [];
    for (const ref of idsOrRefs) {
      if (ref === '$selected') {
        resolved.push(...this._editor.selectionManager.getSelectedIds());
      } else {
        const id = this._resolveObjectId(ref);
        if (id && !resolved.includes(id)) resolved.push(id);
      }
    }
    return resolved;
  }

  _resolveLightId(idOrRef) {
    if (!idOrRef || typeof idOrRef !== 'string') return null;
    const lm = this._editor.lightingManager;
    const trimmed = idOrRef.trim();
    if (lm.getById(trimmed)) return trimmed;

    const lights = lm.listLights();
    if (trimmed === '$last') {
      return lights.length > 0 ? lights[lights.length - 1].id : null;
    }

    // Fallback if a lighting preset earlier in the same plan replaced this UUID
    const staleMeta = this._replacedLightMap?.get(trimmed);
    if (staleMeta) {
      const byExactName = lights.find(l => l.name.toLowerCase() === staleMeta.name.toLowerCase());
      if (byExactName) return byExactName.id;
      const bySameType = lights.find(l => l.type.toLowerCase() === staleMeta.type.toLowerCase());
      if (bySameType) return bySameType.id;
    }

    const lower = trimmed.toLowerCase();
    const exact = lights.find(l => l.name.toLowerCase() === lower);
    if (exact) return exact.id;

    const typeAlias = lower === 'spotlight' ? 'spot' : lower;
    const byType = lights.filter(l => l.type.toLowerCase() === typeAlias);
    if (byType.length > 0) return byType[byType.length - 1].id;

    const partial = lights.find(l => l.name.toLowerCase().includes(lower));
    return partial ? partial.id : null;
  }

  _getWorldBounds(mesh) {
    mesh.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(mesh);
    if (box.isEmpty()) {
      return {
        min: vec3ToPlain(mesh.position),
        max: vec3ToPlain(mesh.position),
        size: { x: 0, y: 0, z: 0 },
        center: vec3ToPlain(mesh.position)
      };
    }
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    return {
      min: vec3ToPlain(box.min),
      max: vec3ToPlain(box.max),
      size: vec3ToPlain(size),
      center: vec3ToPlain(center)
    };
  }

  // =========================================================================
  // Object Operations
  // =========================================================================

  createObject(args = {}) {
    const check = validateToolArgs('create_object', args);
    if (!check.valid) {
      return { success: false, code: 'INVALID_ARGS', error: check.errors.join(' ') };
    }

    const opts = {
      name: args.name,
      color: args.color,
      position: args.position,
      rotation: args.rotation,
      scale: args.scale,
      randomPosition: !args.position
    };

    const res = this._editor.createObject(args.type, opts);
    if (!res.success) {
      return { success: false, code: 'CREATE_FAILED', error: res.error };
    }

    return {
      success: true,
      undoable: true,
      data: res.object,
      message: `Created ${res.object.name} (${res.object.type}).`
    };
  }

  deleteObject(args = {}, { confirmed = false } = {}) {
    const check = validateToolArgs('delete_object', args);
    if (!check.valid) {
      return { success: false, code: 'INVALID_ARGS', error: check.errors.join(' ') };
    }

    let targetIds = [];
    if (args.all) {
      targetIds = this._editor.objectManager
        .listObjects()
        .filter(o => !o.parentId)
        .map(o => o.id);
    } else if (Array.isArray(args.ids) && args.ids.length > 0) {
      targetIds = this._resolveObjectIds(args.ids);
    } else if (args.id) {
      const resolved = this._resolveObjectId(args.id);
      if (resolved) targetIds = [resolved];
    } else {
      targetIds = this._editor.selectionManager.getSelectedIds();
    }

    if (targetIds.length === 0) {
      return {
        success: false,
        code: 'NOT_FOUND',
        error: 'No matching objects found to delete.'
      };
    }

    // Safety safeguard: require confirmation for bulk deletions (>= 2 objects, delete all, or non-empty groups)
    let totalAffected = 0;
    const names = [];
    for (const id of targetIds) {
      const rec = this._editor.objectManager.getById(id);
      if (!rec) continue;
      names.push(rec.name);
      rec.mesh.traverse(node => {
        if (node.userData?.id) totalAffected += 1;
      });
    }

    const isBulkOrGroup = Boolean(args.all) || targetIds.length >= 2 || totalAffected >= 2;
    if (isBulkOrGroup && !confirmed) {
      return {
        success: false,
        requiresConfirmation: true,
        code: 'CONFIRMATION_REQUIRED',
        confirmationPrompt: `Delete ${totalAffected} object(s): ${names.join(', ')}?`,
        pendingAction: {
          tool: 'delete_object',
          args: { ids: targetIds, all: Boolean(args.all) }
        },
        error: `Confirmation required before deleting ${totalAffected} object(s).`
      };
    }

    const res = this._editor.deleteObjects(targetIds);
    if (!res.success) {
      return { success: false, code: 'DELETE_FAILED', error: res.error };
    }

    return {
      success: true,
      undoable: true,
      data: { deletedIds: res.deletedIds, count: res.deletedIds.length },
      message: `Deleted ${res.deletedIds.length} object(s).`
    };
  }

  duplicateObject(args = {}) {
    const check = validateToolArgs('duplicate_object', args);
    if (!check.valid) {
      return { success: false, code: 'INVALID_ARGS', error: check.errors.join(' ') };
    }

    const id = this._resolveObjectId(args.id);
    if (!id) {
      return { success: false, code: 'NOT_FOUND', error: `Object "${args.id}" not found.` };
    }

    const src = this._editor.objectManager.getById(id);
    if (!src?.mesh) {
      return { success: false, code: 'NOT_FOUND', error: `Object "${args.id}" not found.` };
    }

    const offset = args.offset || { x: 1.5, y: 0, z: 0 };
    const pos = {
      x: src.mesh.position.x + (offset.x ?? 0),
      y: src.mesh.position.y + (offset.y ?? 0),
      z: src.mesh.position.z + (offset.z ?? 0)
    };
    const rot = {
      x: src.mesh.rotation.x,
      y: src.mesh.rotation.y,
      z: src.mesh.rotation.z
    };
    const scl = {
      x: src.mesh.scale.x,
      y: src.mesh.scale.y,
      z: src.mesh.scale.z
    };

    const options = {
      name: args.name || `${src.name} Copy`,
      parentId: src.parentId || null,
      position: pos,
      rotation: rot,
      scale: scl,
      randomPosition: false
    };

    if (src.mesh.isMesh) {
      options.geometry = src.mesh.geometry.clone();
      options.geometry.boundsTree = null;
      options.material = Array.isArray(src.mesh.material)
        ? src.mesh.material.map(m => m.clone())
        : src.mesh.material.clone();
    }

    const res = this._editor.createObject(src.type, options);
    if (!res.success) {
      return { success: false, code: 'DUPLICATE_FAILED', error: res.error };
    }

    return {
      success: true,
      undoable: true,
      data: res.object,
      message: `Duplicated "${src.name}" as "${res.object.name}".`
    };
  }

  renameObject(args = {}) {
    const check = validateToolArgs('rename_object', args);
    if (!check.valid) {
      return { success: false, code: 'INVALID_ARGS', error: check.errors.join(' ') };
    }

    const id = this._resolveObjectId(args.id);
    if (!id) {
      return { success: false, code: 'NOT_FOUND', error: `Object "${args.id}" not found.` };
    }

    const res = this._editor.renameObject(id, args.name);
    if (!res.success) {
      return { success: false, code: 'RENAME_FAILED', error: res.error };
    }
    return {
      success: true,
      undoable: true,
      data: res.object,
      message: `Renamed object to "${res.object.name}".`
    };
  }

  selectObjects(args = {}) {
    const check = validateToolArgs('select_objects', args);
    if (!check.valid) {
      return { success: false, code: 'INVALID_ARGS', error: check.errors.join(' ') };
    }

    if (args.clear) {
      this._editor.clearSelection();
      return { success: true, undoable: false, data: { selectedIds: [] }, message: 'Cleared selection.' };
    }

    if (args.all) {
      const ids = this._editor.selectAll();
      return {
        success: true,
        undoable: false,
        data: { selectedIds: ids },
        message: `Selected all ${ids.length} visible unlocked object(s).`
      };
    }

    const resolved = this._resolveObjectIds(args.ids || []);
    if (resolved.length === 0) {
      return {
        success: false,
        code: 'NOT_FOUND',
        error: 'No valid selectable objects matched the selection request.'
      };
    }

    this._editor.setSelection(resolved);
    const actual = this._editor.getSelectedIds();
    return {
      success: true,
      undoable: false,
      data: { selectedIds: actual },
      message: `Selected ${actual.length} object(s).`
    };
  }

  transformObject(args = {}) {
    const check = validateToolArgs('transform_object', args);
    if (!check.valid) {
      return { success: false, code: 'INVALID_ARGS', error: check.errors.join(' ') };
    }

    const id = this._resolveObjectId(args.id);
    if (!id) {
      return { success: false, code: 'NOT_FOUND', error: `Object "${args.id}" not found.` };
    }
    if (this._editor.objectManager.isObjectLocked(id)) {
      return { success: false, code: 'LOCKED', error: `Object "${args.id}" is locked.` };
    }

    const rec = this._editor.objectManager.getById(id);
    const mesh = rec.mesh;

    const before = {
      position: mesh.position.clone(),
      quaternion: mesh.quaternion.clone(),
      scale: mesh.scale.clone()
    };

    const relative = Boolean(args.relative);

    if (args.position) {
      if (relative) {
        mesh.position.x += args.position.x ?? 0;
        mesh.position.y += args.position.y ?? 0;
        mesh.position.z += args.position.z ?? 0;
      } else {
        mesh.position.set(
          args.position.x ?? mesh.position.x,
          args.position.y ?? mesh.position.y,
          args.position.z ?? mesh.position.z
        );
      }
    }

    if (args.rotationDegrees) {
      const degToRad = Math.PI / 180;
      if (relative) {
        mesh.rotation.x += (args.rotationDegrees.x ?? 0) * degToRad;
        mesh.rotation.y += (args.rotationDegrees.y ?? 0) * degToRad;
        mesh.rotation.z += (args.rotationDegrees.z ?? 0) * degToRad;
      } else {
        mesh.rotation.set(
          args.rotationDegrees.x !== undefined ? args.rotationDegrees.x * degToRad : mesh.rotation.x,
          args.rotationDegrees.y !== undefined ? args.rotationDegrees.y * degToRad : mesh.rotation.y,
          args.rotationDegrees.z !== undefined ? args.rotationDegrees.z * degToRad : mesh.rotation.z
        );
      }
    } else if (args.rotation) {
      if (relative) {
        mesh.rotation.x += args.rotation.x ?? 0;
        mesh.rotation.y += args.rotation.y ?? 0;
        mesh.rotation.z += args.rotation.z ?? 0;
      } else {
        mesh.rotation.set(
          args.rotation.x ?? mesh.rotation.x,
          args.rotation.y ?? mesh.rotation.y,
          args.rotation.z ?? mesh.rotation.z
        );
      }
    }

    if (args.scale) {
      if (relative) {
        mesh.scale.set(
          Math.max(0.01, mesh.scale.x * (args.scale.x ?? 1)),
          Math.max(0.01, mesh.scale.y * (args.scale.y ?? 1)),
          Math.max(0.01, mesh.scale.z * (args.scale.z ?? 1))
        );
      } else {
        mesh.scale.set(
          Math.max(0.01, args.scale.x ?? mesh.scale.x),
          Math.max(0.01, args.scale.y ?? mesh.scale.y),
          Math.max(0.01, args.scale.z ?? mesh.scale.z)
        );
      }
    }

    mesh.updateMatrix();
    mesh.updateMatrixWorld(true);

    const after = {
      position: mesh.position.clone(),
      quaternion: mesh.quaternion.clone(),
      scale: mesh.scale.clone()
    };

    const cmd = new TransformCommand({
      objectManager: this._editor.objectManager,
      selectionManager: this._editor.selectionManager,
      label: `Transform ${rec.name}`,
      entries: [{ id, before, after }]
    });
    this._editor.historyManager.recordExecuted(cmd);
    this._editor.selectionManager.sync();
    this._editor._syncUI();

    return {
      success: true,
      undoable: true,
      data: this._editor.objectManager.serializeRecord(rec),
      message: `Transformed "${rec.name}".`
    };
  }

  groupObjects(args = {}) {
    const check = validateToolArgs('group_objects', args);
    if (!check.valid) {
      return { success: false, code: 'INVALID_ARGS', error: check.errors.join(' ') };
    }

    const ids = this._resolveObjectIds(args.ids);
    if (ids.length === 0) {
      return { success: false, code: 'NOT_FOUND', error: 'No valid objects found to group.' };
    }

    const grp = this._editor.createGroup({ name: args.name, select: false });
    if (!grp.success) {
      return { success: false, code: 'GROUP_FAILED', error: grp.error };
    }

    const rep = this._editor.reparentObjects(ids, grp.id);
    if (!rep.success) {
      return { success: false, code: 'REPARENT_FAILED', error: rep.error };
    }

    this._editor.selectObjectById(grp.id);
    return {
      success: true,
      undoable: true,
      data: { group: grp.object, memberIds: ids },
      message: `Grouped ${ids.length} object(s) into "${grp.object.name}".`
    };
  }

  // =========================================================================
  // Geometry Operations (Boolean & Subdivision)
  // =========================================================================

  booleanOperation(operation, args = {}) {
    if (operation === 'union') {
      const check = validateToolArgs('boolean_union', args);
      if (!check.valid) return { success: false, code: 'INVALID_ARGS', error: check.errors.join(' ') };
      const ids = args.ids ? this._resolveObjectIds(args.ids) : this._editor.getSelectedIds();
      const res = this._editor.mergeObjects(ids);
      if (!res.success) return { success: false, code: 'BOOLEAN_FAILED', error: res.error };
      return {
        success: true,
        undoable: true,
        data: { id: res.resultId, object: this._editor.getObjectById(res.resultId) },
        message: res.message
      };
    }

    if (operation === 'subtract') {
      const check = validateToolArgs('boolean_subtract', args);
      if (!check.valid) return { success: false, code: 'INVALID_ARGS', error: check.errors.join(' ') };
      const targetId = this._resolveObjectId(args.targetId);
      const cutterIds = this._resolveObjectIds(args.cutterIds);
      if (!targetId || cutterIds.length === 0) {
        return {
          success: false,
          code: 'NOT_FOUND',
          error: 'Could not resolve target and cutter objects for Boolean Subtraction.'
        };
      }
      const res = this._editor.subtractObjects(targetId, cutterIds);
      if (!res.success) return { success: false, code: 'BOOLEAN_FAILED', error: res.error };
      return {
        success: true,
        undoable: true,
        data: { id: res.resultId || targetId, object: this._editor.getObjectById(res.resultId || targetId) },
        message: res.message
      };
    }

    if (operation === 'intersect') {
      const check = validateToolArgs('boolean_intersect', args);
      if (!check.valid) return { success: false, code: 'INVALID_ARGS', error: check.errors.join(' ') };
      const ids = args.ids ? this._resolveObjectIds(args.ids) : this._editor.getSelectedIds();
      const res = this._editor.intersectObjects(ids);
      if (!res.success) return { success: false, code: 'BOOLEAN_FAILED', error: res.error };
      return {
        success: true,
        undoable: true,
        data: { id: res.resultId, object: this._editor.getObjectById(res.resultId) },
        message: res.message
      };
    }

    return { success: false, code: 'INVALID_OPERATION', error: `Unsupported boolean operation "${operation}".` };
  }

  subdivideObject(args = {}) {
    const check = validateToolArgs('subdivide_object', args);
    if (!check.valid) {
      return { success: false, code: 'INVALID_ARGS', error: check.errors.join(' ') };
    }

    const id = args.id
      ? this._resolveObjectId(args.id)
      : this._editor.isSculptModeActive()
        ? this._editor.sculptManager.getTargetId()
        : this._editor.getSelectedIds()[0] || null;

    if (!id) {
      return { success: false, code: 'NOT_FOUND', error: 'No target mesh found to subdivide.' };
    }

    const res = this._editor.subdivideObject(id);
    if (!res.success) {
      return { success: false, code: 'SUBDIVIDE_FAILED', error: res.error };
    }

    return {
      success: true,
      undoable: true,
      data: res,
      message: `Subdivided mesh (${res.beforeStats.triangleCount} → ${res.afterStats.triangleCount} triangles).`
    };
  }

  // =========================================================================
  // Material Operations
  // =========================================================================

  _ensureMaterialTargetSelection(args) {
    let targetIds = [];
    if (Array.isArray(args.ids) && args.ids.length > 0) {
      targetIds = this._resolveObjectIds(args.ids);
    } else if (args.id) {
      const id = this._resolveObjectId(args.id);
      if (id) targetIds = [id];
    } else {
      targetIds = this._editor.getSelectedIds();
    }

    if (targetIds.length === 0) return null;
    this._editor.setSelection(targetIds);
    return targetIds;
  }

  applyMaterial(args = {}) {
    // Normalize common material synonyms (e.g. "Metal" -> "Silver") before schema validation
    const normalizedArgs = { ...args };
    if (typeof normalizedArgs.preset === 'string') {
      const synonymMap = {
        metal: 'Silver',
        metallic: 'Silver',
        steel: 'Silver',
        chrome: 'Silver',
        iron: 'Silver',
        aluminum: 'Silver',
        aluminium: 'Silver',
        bronze: 'Copper',
        brass: 'Copper',
        crystal: 'Glass',
        stone: 'Concrete',
        rock: 'Concrete',
        oak: 'Wood',
        timber: 'Wood',
        matte: 'Rubber'
      };
      const low = normalizedArgs.preset.trim().toLowerCase();
      if (synonymMap[low]) {
        normalizedArgs.preset = synonymMap[low];
      } else {
        // Case-insensitive match against built-in presets
        const entries = this._editor.materialManager.getLibraryEntries();
        const found = entries.find(
          e => e.name.toLowerCase() === low || e.id.toLowerCase() === low
        );
        if (found) normalizedArgs.preset = found.name;
      }
    }

    const check = validateToolArgs('apply_material', normalizedArgs);
    if (!check.valid) {
      return { success: false, code: 'INVALID_ARGS', error: check.errors.join(' ') };
    }

    const targetIds = this._ensureMaterialTargetSelection(normalizedArgs);
    if (!targetIds) {
      return { success: false, code: 'NOT_FOUND', error: 'No target object selected or specified for material.' };
    }

    const query = normalizedArgs.preset.trim().toLowerCase();
    const entries = this._editor.materialManager.getLibraryEntries();
    const match =
      entries.find(e => e.id.toLowerCase() === query || e.name.toLowerCase() === query) ||
      entries.find(e => e.name.toLowerCase().includes(query) || e.id.toLowerCase().includes(query));

    if (!match) {
      return {
        success: false,
        code: 'PRESET_NOT_FOUND',
        error: `Material preset "${args.preset}" not found. Available: ${entries.map(e => e.name).join(', ')}.`
      };
    }

    const res = this._editor.applyLibraryMaterial(match.id);
    if (!res.success) {
      return { success: false, code: 'MATERIAL_FAILED', error: res.error };
    }

    return {
      success: true,
      undoable: true,
      data: { preset: match.name, targetIds },
      message: `Applied "${match.name}" material to ${targetIds.length} object(s).`
    };
  }

  updateMaterial(args = {}) {
    const check = validateToolArgs('update_material', args);
    if (!check.valid) {
      return { success: false, code: 'INVALID_ARGS', error: check.errors.join(' ') };
    }

    const targetIds = this._ensureMaterialTargetSelection(args);
    if (!targetIds) {
      return { success: false, code: 'NOT_FOUND', error: 'No target object selected or specified.' };
    }

    if (args.materialType) {
      const typeRes = this._editor.setSelectedMaterialType(args.materialType);
      if (!typeRes.success) {
        return { success: false, code: 'MATERIAL_FAILED', error: typeRes.error };
      }
    }

    const patch = {};
    for (const key of [
      'color',
      'roughness',
      'metalness',
      'opacity',
      'transparent',
      'emissive',
      'emissiveIntensity',
      'clearcoat',
      'transmission',
      'ior'
    ]) {
      if (args[key] !== undefined) patch[key] = args[key];
    }

    if (Object.keys(patch).length > 0) {
      const res = this._editor.updateSelectedMaterialProperties(patch, 'AI Update Material');
      if (!res.success) {
        return { success: false, code: 'MATERIAL_FAILED', error: res.error };
      }
    }

    return {
      success: true,
      undoable: true,
      data: { targetIds, updated: patch, materialType: args.materialType || null },
      message: `Updated material on ${targetIds.length} object(s).`
    };
  }

  changeObjectColor(args = {}) {
    const check = validateToolArgs('change_object_color', args);
    if (!check.valid) {
      return { success: false, code: 'INVALID_ARGS', error: check.errors.join(' ') };
    }
    return this.updateMaterial({ id: args.id, ids: args.ids, color: args.color });
  }

  // =========================================================================
  // Lighting & Environment Operations
  // =========================================================================

  createLight(args = {}) {
    const check = validateToolArgs('create_light', args);
    if (!check.valid) {
      return { success: false, code: 'INVALID_ARGS', error: check.errors.join(' ') };
    }

    const toArr = v => (v ? [v.x ?? 0, v.y ?? 0, v.z ?? 0] : undefined);

    const res = this._editor.addLight(args.type, {
      name: args.name,
      color: args.color,
      groundColor: args.groundColor,
      intensity: args.intensity,
      position: toArr(args.position),
      target: toArr(args.target),
      castShadow: args.castShadow
    });

    if (!res.success) {
      return { success: false, code: 'LIGHT_FAILED', error: res.error };
    }

    return {
      success: true,
      undoable: true,
      data: res.light,
      message: `Created ${res.light.name} (${res.light.type}).`
    };
  }

  updateLight(args = {}) {
    const check = validateToolArgs('update_light', args);
    if (!check.valid) {
      return { success: false, code: 'INVALID_ARGS', error: check.errors.join(' ') };
    }

    const id = this._resolveLightId(args.id);
    if (!id) {
      return { success: false, code: 'NOT_FOUND', error: `Light "${args.id}" not found.` };
    }

    const toArr = v => (v ? [v.x ?? 0, v.y ?? 0, v.z ?? 0] : undefined);
    const patch = {};
    for (const k of [
      'color',
      'groundColor',
      'intensity',
      'castShadow',
      'distance',
      'decay',
      'angle',
      'penumbra'
    ]) {
      if (args[k] !== undefined) patch[k] = args[k];
    }
    if (args.position !== undefined) patch.position = toArr(args.position);
    if (args.target !== undefined) patch.target = toArr(args.target);

    const res = this._editor.updateLightProperties(id, patch, 'AI Update Light');
    if (!res.success) {
      return { success: false, code: 'LIGHT_FAILED', error: res.error };
    }

    return {
      success: true,
      undoable: true,
      data: this._editor.lightingManager.serializeLight(this._editor.lightingManager.getById(id)),
      message: `Updated light "${id}".`
    };
  }

  deleteLight(args = {}) {
    const check = validateToolArgs('delete_light', args);
    if (!check.valid) {
      return { success: false, code: 'INVALID_ARGS', error: check.errors.join(' ') };
    }

    const id = this._resolveLightId(args.id);
    if (!id) {
      return { success: false, code: 'NOT_FOUND', error: `Light "${args.id}" not found.` };
    }

    const res = this._editor.deleteLight(id);
    if (!res.success) {
      return { success: false, code: 'LIGHT_FAILED', error: res.error };
    }
    return { success: true, undoable: true, data: { deletedId: id }, message: `Deleted light.` };
  }

  setEnvironment(args = {}) {
    const check = validateToolArgs('set_environment', args);
    if (!check.valid) {
      return { success: false, code: 'INVALID_ARGS', error: check.errors.join(' ') };
    }

    const actions = [];
    if (args.preset) {
      // Snapshot current light IDs before preset replaces them so same-batch update_light calls can remap safely
      if (this._replacedLightMap) {
        for (const l of this._editor.lightingManager.listLights()) {
          this._replacedLightMap.set(l.id, { type: l.type, name: l.name });
        }
      }
      const res = this._editor.applyLightingPreset(args.preset);
      if (!res.success) return { success: false, code: 'ENV_FAILED', error: res.error };
      actions.push(`preset "${args.preset}"`);
    }
    if (args.backgroundColor) {
      this._editor.updateBackground(
        { mode: 'solid', solidColor: args.backgroundColor },
        'AI Background Color'
      );
      actions.push(`background ${args.backgroundColor}`);
    }
    if (args.environmentIntensity !== undefined || args.environmentRotation !== undefined) {
      const envPatch = {};
      if (args.environmentIntensity !== undefined) envPatch.intensity = args.environmentIntensity;
      if (args.environmentRotation !== undefined) envPatch.rotation = args.environmentRotation;
      this._editor.updateEnvironment(envPatch, 'AI Environment');
      actions.push('environment settings');
    }
    if (args.shadowsEnabled !== undefined) {
      this._editor.setShadowsEnabled(args.shadowsEnabled);
      actions.push(`shadows ${args.shadowsEnabled ? 'on' : 'off'}`);
    }
    if (args.shadowQuality) {
      this._editor.setShadowQuality(args.shadowQuality);
      actions.push(`shadow quality ${args.shadowQuality}`);
    }

    return {
      success: true,
      undoable: true,
      data: this._editor.lightingManager.serialize().environment,
      message: `Updated ${actions.join(', ') || 'environment'}.`
    };
  }

  // =========================================================================
  // Sculpting Operations
  // =========================================================================

  setSculptBrush(args = {}) {
    const check = validateToolArgs('set_sculpt_brush', args);
    if (!check.valid) {
      return { success: false, code: 'INVALID_ARGS', error: check.errors.join(' ') };
    }

    const patch = {};
    if (args.brush) patch.brush = args.brush;
    if (args.radius !== undefined) patch.radius = args.radius;
    if (args.strength !== undefined) patch.strength = args.strength;
    if (args.falloff) patch.falloff = args.falloff;
    if (args.direction !== undefined) patch.direction = args.direction;
    if (args.smoothIterations !== undefined) patch.smoothIterations = args.smoothIterations;
    if (
      args.symmetryX !== undefined ||
      args.symmetryY !== undefined ||
      args.symmetryZ !== undefined
    ) {
      patch.symmetry = {};
      if (args.symmetryX !== undefined) patch.symmetry.x = args.symmetryX;
      if (args.symmetryY !== undefined) patch.symmetry.y = args.symmetryY;
      if (args.symmetryZ !== undefined) patch.symmetry.z = args.symmetryZ;
    }

    this._editor.updateSculptSettings(patch);
    return {
      success: true,
      undoable: false,
      data: this._editor.sculptManager.getSettings(),
      message: `Updated sculpt brush settings.`
    };
  }

  sculptObject(args = {}) {
    const check = validateToolArgs('sculpt_object', args);
    if (!check.valid) {
      return { success: false, code: 'INVALID_ARGS', error: check.errors.join(' ') };
    }

    const id = this._resolveObjectId(args.id);
    if (!id) {
      return { success: false, code: 'NOT_FOUND', error: `Mesh "${args.id}" not found.` };
    }

    const rec = this._editor.objectManager.getById(id);
    if (!rec?.mesh?.isMesh) {
      return { success: false, code: 'INVALID_TARGET', error: `"${rec?.name || args.id}" is not a sculptable mesh.` };
    }

    const wasActive = this._editor.isSculptModeActive();
    const prevTarget = this._editor.sculptManager.getTargetId();
    const prevTab =
      document.querySelector('[data-right-tab].active-mode')?.dataset?.rightTab || null;

    if (!wasActive || prevTarget !== id) {
      const enterRes = this._editor.enterSculptMode(id);
      if (!enterRes.success) {
        return { success: false, code: 'SCULPT_ENTER_FAILED', error: enterRes.error };
      }
    }

    // Apply optional brush overrides
    const brushPatch = {};
    if (args.brush) brushPatch.brush = args.brush;
    if (args.radius !== undefined) brushPatch.radius = args.radius;
    if (args.strength !== undefined) brushPatch.strength = args.strength;
    if (args.direction !== undefined) brushPatch.direction = args.direction;
    if (args.symmetryX !== undefined) brushPatch.symmetry = { x: args.symmetryX };
    if (Object.keys(brushPatch).length > 0) {
      this._editor.updateSculptSettings(brushPatch);
    }

    // Determine world hit point & normal from explicit point OR surface side
    const bounds = this._getWorldBounds(rec.mesh);
    let point = args.point;
    let normal = args.normal;

    if (!point) {
      const surface = args.surface || 'top';
      const c = bounds.center;
      switch (surface) {
        case 'bottom':
          point = { x: c.x, y: bounds.min.y, z: c.z };
          normal = normal || { x: 0, y: -1, z: 0 };
          break;
        case 'front':
          point = { x: c.x, y: c.y, z: bounds.max.z };
          normal = normal || { x: 0, y: 0, z: 1 };
          break;
        case 'back':
          point = { x: c.x, y: c.y, z: bounds.min.z };
          normal = normal || { x: 0, y: 0, z: -1 };
          break;
        case 'right':
          point = { x: bounds.max.x, y: c.y, z: c.z };
          normal = normal || { x: 1, y: 0, z: 0 };
          break;
        case 'left':
          point = { x: bounds.min.x, y: c.y, z: c.z };
          normal = normal || { x: -1, y: 0, z: 0 };
          break;
        case 'top':
        default:
          point = { x: c.x, y: bounds.max.y, z: c.z };
          normal = normal || { x: 0, y: 1, z: 0 };
          break;
      }
    }

    const strokeRes = this._editor.applySculptStrokeAtPoint(point, normal, {
      brush: args.brush,
      grabDeltaWorld: args.grabDelta,
      steps: args.steps || 2
    });

    if (!wasActive) {
      this._editor.exitSculptMode();
      if (prevTab) {
        this._editor.setRightTab(prevTab);
      }
    }

    if (!strokeRes.success) {
      return { success: false, code: 'SCULPT_FAILED', error: strokeRes.error };
    }

    return {
      success: true,
      undoable: true,
      data: {
        id,
        brush: strokeRes.brush,
        modifiedVertices: strokeRes.modifiedVertices
      },
      message: `Sculpted "${rec.name}" with ${strokeRes.brush} brush (${strokeRes.modifiedVertices} vertices modified).`
    };
  }

  // =========================================================================
  // Project & Scene Summary Operations
  // =========================================================================

  async saveProject(args = {}) {
    const check = validateToolArgs('save_project', args);
    if (!check.valid) {
      return { success: false, code: 'INVALID_ARGS', error: check.errors.join(' ') };
    }

    const projectName = (args.name || 'Untitled Project').trim();
    const sceneData = this._editor.exportSceneJSON();
    sceneData.projectName = projectName;
    sceneData.savedAt = new Date().toISOString();

    // Persist to backend /api/projects when available, with localStorage fallback
    try {
      const resp = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: projectName, data: sceneData })
      });
      if (resp.ok) {
        const saved = await resp.json();
        this._editor.setStatus(`Saved project "${projectName}" to server.`, 'success');
        return {
          success: true,
          undoable: false,
          data: { name: projectName, fileName: saved.fileName, storage: 'server' },
          message: `Saved project "${projectName}" (${saved.fileName}).`
        };
      }
    } catch {
      // Fall back to browser localStorage when backend is offline
    }

    try {
      const key = `threejs_project_${projectName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
      localStorage.setItem(key, JSON.stringify(sceneData));
      this._editor.setStatus(`Saved project "${projectName}" locally.`, 'success');
      return {
        success: true,
        undoable: false,
        data: { name: projectName, storageKey: key, storage: 'localStorage' },
        message: `Saved project "${projectName}" locally.`
      };
    } catch (err) {
      return { success: false, code: 'SAVE_FAILED', error: err.message };
    }
  }

  loadProject(sceneData) {
    if (!sceneData || typeof sceneData !== 'object') {
      return { success: false, code: 'INVALID_ARGS', error: 'Invalid project JSON payload.' };
    }
    try {
      this._editor.loadSceneJSON(sceneData);
      return {
        success: true,
        undoable: false,
        data: { objectCount: this._editor.objectManager.listObjects().length },
        message: `Loaded project successfully.`
      };
    } catch (err) {
      return { success: false, code: 'LOAD_FAILED', error: err.message };
    }
  }

  /**
   * Produces a compact, LLM-friendly scene summary WITHOUT raw geometry buffers.
   */
  getSceneSummary() {
    const om = this._editor.objectManager;
    const objects = om.listObjects().map(rec => {
      const mesh = om.getMesh(rec.id);
      const bounds = mesh ? this._getWorldBounds(mesh) : null;
      return {
        id: rec.id,
        name: rec.name,
        type: rec.type,
        parentId: rec.parentId,
        visible: rec.visible,
        locked: rec.locked,
        position: mesh ? vec3ToPlain(mesh.position) : rec.position,
        rotationDegrees: mesh
          ? {
              x: round3((mesh.rotation.x * 180) / Math.PI),
              y: round3((mesh.rotation.y * 180) / Math.PI),
              z: round3((mesh.rotation.z * 180) / Math.PI)
            }
          : { x: 0, y: 0, z: 0 },
        scale: mesh ? vec3ToPlain(mesh.scale) : rec.scale,
        bounds,
        material: mesh?.isMesh ? summarizeMaterial(mesh.material) : null
      };
    });

    const lightingState = this._editor.lightingManager.serialize();
    const lights = (lightingState.lights || []).map(l => ({
      id: l.id,
      name: l.name,
      type: l.type,
      color: l.color,
      intensity: l.intensity,
      position: l.position || null,
      target: l.target || null,
      castShadow: Boolean(l.castShadow)
    }));

    return {
      success: true,
      data: {
        objectCount: objects.length,
        objects,
        selectedIds: this._editor.getSelectedIds(),
        lights,
        environment: {
          preset: lightingState.activePreset || null,
          backgroundMode: lightingState.background?.mode || 'solid',
          backgroundColor: lightingState.background?.solidColor || '#0a0a0b',
          environmentIntensity: lightingState.environment?.intensity ?? 1,
          shadowsEnabled: Boolean(lightingState.shadows?.enabled)
        },
        sculptMode: {
          active: this._editor.isSculptModeActive(),
          targetId: this._editor.sculptManager.getTargetId(),
          brush: this._editor.sculptManager.getSettings().brush
        },
        history: this._editor.historyManager.getInfo()
      }
    };
  }

  getObjectDetails(args = {}) {
    const check = validateToolArgs('get_object_details', args);
    if (!check.valid) {
      return { success: false, code: 'INVALID_ARGS', error: check.errors.join(' ') };
    }

    const id = this._resolveObjectId(args.id);
    if (!id) {
      return { success: false, code: 'NOT_FOUND', error: `Object "${args.id}" not found.` };
    }

    const rec = this._editor.objectManager.getById(id);
    const mesh = rec.mesh;
    const stats = mesh.isMesh ? getMeshStats(mesh.geometry) : null;

    return {
      success: true,
      data: {
        id: rec.id,
        name: rec.name,
        type: rec.type,
        parentId: rec.parentId,
        visible: rec.visible,
        locked: rec.locked,
        position: vec3ToPlain(mesh.position),
        rotationDegrees: {
          x: round3((mesh.rotation.x * 180) / Math.PI),
          y: round3((mesh.rotation.y * 180) / Math.PI),
          z: round3((mesh.rotation.z * 180) / Math.PI)
        },
        scale: vec3ToPlain(mesh.scale),
        bounds: this._getWorldBounds(mesh),
        geometryStats: stats,
        material: mesh.isMesh ? summarizeMaterial(mesh.material) : null
      }
    };
  }

  // =========================================================================
  // Unified Tool Dispatcher & Transactional Multi-Step Executor
  // =========================================================================

  /**
   * Executes a single named tool with strict schema validation and safety guards.
   * @param {string} toolName
   * @param {object} [args={}]
   * @param {{ confirmed?: boolean }} [options={}]
   */
  async executeTool(toolName, args = {}, options = {}) {
    const check = validateToolArgs(toolName, args);
    if (!check.valid) {
      return {
        success: false,
        code: 'INVALID_ARGS',
        tool: toolName,
        error: check.errors.join(' ')
      };
    }

    switch (toolName) {
      case 'create_object':
        return this.createObject(args);
      case 'delete_object':
        return this.deleteObject(args, options);
      case 'duplicate_object':
        return this.duplicateObject(args);
      case 'rename_object':
        return this.renameObject(args);
      case 'select_objects':
        return this.selectObjects(args);
      case 'transform_object':
        return this.transformObject(args);
      case 'group_objects':
        return this.groupObjects(args);
      case 'boolean_union':
        return this.booleanOperation('union', args);
      case 'boolean_subtract':
        return this.booleanOperation('subtract', args);
      case 'boolean_intersect':
        return this.booleanOperation('intersect', args);
      case 'subdivide_object':
      case 'subdivide_geometry':
        return this.subdivideObject(args);
      case 'apply_material':
        return this.applyMaterial(args);
      case 'update_material':
        return this.updateMaterial(args);
      case 'change_object_color':
        return this.changeObjectColor(args);
      case 'create_light':
        return this.createLight(args);
      case 'update_light':
        return this.updateLight(args);
      case 'delete_light':
        return this.deleteLight(args);
      case 'set_environment':
        return this.setEnvironment(args);
      case 'sculpt_object':
        return this.sculptObject(args);
      case 'set_sculpt_brush':
        return this.setSculptBrush(args);
      case 'save_project':
        return await this.saveProject(args);
      case 'get_scene_summary':
        return this.getSceneSummary();
      case 'get_object_details':
        return this.getObjectDetails(args);
      default:
        return {
          success: false,
          code: 'UNKNOWN_TOOL',
          error: `Tool "${toolName}" is not available.`
        };
    }
  }

  /**
   * Executes a sequence of tool calls transactionally.
   * If a step fails (not confirmation-gated), rolls back any undoable commands
   * created during this plan so the scene is not left partially modified.
   *
   * @param {Array<{ name: string, args?: object }>} steps
   * @param {{ confirmed?: boolean, rollbackOnError?: boolean }} [options]
   */
  async executePlan(steps, { confirmed = false, rollbackOnError = true } = {}) {
    if (!Array.isArray(steps) || steps.length === 0) {
      return { success: true, results: [], rolledBack: false };
    }

    const startHistoryIndex = this._editor.historyManager.getInfo().index;
    const results = [];
    this._replacedLightMap = new Map();

    try {
      for (let i = 0; i < steps.length; i++) {
        const step = steps[i];
        const res = await this.executeTool(step.name, step.args || {}, { confirmed });
        results.push({ tool: step.name, args: step.args || {}, ...res });

        if (res.requiresConfirmation) {
          return {
            success: false,
            requiresConfirmation: true,
            confirmationPrompt: res.confirmationPrompt,
            pendingSteps: steps.slice(i),
            results,
            rolledBack: false
          };
        }

        if (!res.success) {
          let rolledBack = false;
          if (rollbackOnError && i > 0) {
            const currentIndex = this._editor.historyManager.getInfo().index;
            if (currentIndex > startHistoryIndex) {
              this._editor.historyManager.jumpTo(startHistoryIndex);
              this._editor._syncUI();
              rolledBack = true;
            }
          }
          return {
            success: false,
            error: res.error,
            failedStep: step.name,
            results,
            rolledBack
          };
        }
      }

      return { success: true, results, rolledBack: false };
    } finally {
      this._replacedLightMap = null;
    }
  }

  /**
   * Captures a compressed JPEG snapshot of the live 3D viewport for
   * Vision-Guided Self-Critique (Image-to-3D refinement).
   * Optionally frames all scene objects from a clean 3/4 hero angle.
   *
   * @param {{ maxSize?: number, quality?: number, frameScene?: boolean }} [options]
   * @returns {{ dataUrl: string, mimeType: string, base64: string } | null}
   */
  captureViewportSnapshot({ maxSize = 768, quality = 0.82, frameScene = true } = {}) {
    const editor = this._editor;
    if (!editor?.renderer || !editor?.scene || !editor?.camera) return null;

    if (frameScene && editor.objects && editor.objects.children.length > 0) {
      editor.objects.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(editor.objects);
      if (!box.isEmpty()) {
        const center = new THREE.Vector3();
        const sphere = new THREE.Sphere();
        box.getCenter(center);
        box.getBoundingSphere(sphere);
        const radius = Math.max(sphere.radius, 0.8);
        const fovRad = THREE.MathUtils.degToRad(editor.camera.fov || 60);
        const dist = (radius / Math.sin(fovRad / 2)) * 1.15;

        // Clean 3/4 front-right hero angle (+Z front, +X right, +Y slightly above)
        const dir = new THREE.Vector3(0.55, 0.36, 0.75).normalize();
        editor.camera.position.copy(center).addScaledVector(dir, dist);
        editor.camera.lookAt(center);
        if (editor.orbit) {
          editor.orbit.target.copy(center);
          editor.orbit.update();
        }
      }
    }

    const gizmo = editor.gizmo;
    const prevGizmoVis = gizmo ? gizmo.visible : false;
    if (gizmo) gizmo.visible = false;

    try {
      editor.renderer.render(editor.scene, editor.camera);
      const srcCanvas = editor.renderer.domElement;
      const srcW = srcCanvas.width || srcCanvas.clientWidth || 512;
      const srcH = srcCanvas.height || srcCanvas.clientHeight || 512;
      const scale = Math.min(1, maxSize / Math.max(srcW, srcH));
      const outW = Math.max(64, Math.round(srcW * scale));
      const outH = Math.max(64, Math.round(srcH * scale));

      const offscreen = document.createElement('canvas');
      offscreen.width = outW;
      offscreen.height = outH;
      const ctx = offscreen.getContext('2d');
      ctx.fillStyle = '#18181b';
      ctx.fillRect(0, 0, outW, outH);
      ctx.drawImage(srcCanvas, 0, 0, outW, outH);

      const dataUrl = offscreen.toDataURL('image/jpeg', quality);
      const base64 = dataUrl.split(',')[1] || '';
      return {
        dataUrl,
        mimeType: 'image/jpeg',
        base64,
        name: 'viewport_render.jpg'
      };
    } catch {
      return null;
    } finally {
      if (gizmo) gizmo.visible = prevGizmoVis;
    }
  }
}
