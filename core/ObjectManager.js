import * as THREE from 'three';

/**
 * Manages all editable 3D objects and groups in the scene.
 *
 * Keeps the underlying THREE.Group intact for Three.js rendering, raycasting,
 * and serialization while adding stable UUID-based identity, hierarchy tracking,
 * visibility/lock states, and GPU resource disposal helpers.
 */
export class ObjectManager {
  /**
   * @param {THREE.Group} group - Root scene group that holds all editable objects.
   */
  constructor(group = new THREE.Group()) {
    this.group = group;
    // Map<id, { id, name, type, mesh }>
    this._registry = new Map();
    // Tracks sequential counters per object type for clean default names
    this._typeCounters = new Map();
    // Default envMapIntensity applied to newly created/loaded meshes
    this.defaultEnvMapIntensity = 1.0;
  }

  /**
   * Creates a primitive geometry based on a shape type.
   * @param {string} type
   * @param {object} [dimensions]
   * @returns {THREE.BufferGeometry}
   */
  createPrimitiveGeometry(type, dimensions = {}) {
    switch (type) {
      case 'box': {
        const w = dimensions.width ?? 1.5;
        const h = dimensions.height ?? 1.5;
        const d = dimensions.depth ?? 1.5;
        return new THREE.BoxGeometry(w, h, d);
      }
      case 'sphere': {
        const r = dimensions.radius ?? 0.9;
        return new THREE.SphereGeometry(r, 32, 24);
      }
      case 'cylinder': {
        const rt = dimensions.radiusTop ?? 0.8;
        const rb = dimensions.radiusBottom ?? 0.8;
        const h = dimensions.height ?? 1.8;
        return new THREE.CylinderGeometry(rt, rb, h, 32);
      }
      case 'cone': {
        const r = dimensions.radius ?? 0.9;
        const h = dimensions.height ?? 1.8;
        return new THREE.ConeGeometry(r, h, 32);
      }
      case 'pyramid': {
        const r = dimensions.radius ?? 1.0;
        const h = dimensions.height ?? 1.6;
        return new THREE.ConeGeometry(r, h, 4);
      }
      case 'torus': {
        const r = dimensions.radius ?? 0.85;
        const tube = dimensions.tube ?? 0.3;
        return new THREE.TorusGeometry(r, tube, 24, 48);
      }
      case 'icosahedron': {
        const r = dimensions.radius ?? 0.95;
        const detail = dimensions.detail ?? 2;
        return new THREE.IcosahedronGeometry(r, detail);
      }
      case 'capsule': {
        const r = dimensions.radius ?? 0.55;
        const len = dimensions.length ?? 1.0;
        return new THREE.CapsuleGeometry(r, len, 12, 24);
      }
      case 'torusKnot': {
        const r = dimensions.radius ?? 0.72;
        const tube = dimensions.tube ?? 0.22;
        return new THREE.TorusKnotGeometry(r, tube, 96, 16);
      }
      default:
        throw new Error(`Unsupported primitive type: "${type}"`);
    }
  }

  /**
   * Formats a human-readable base label for a given object type.
   * @param {string} type
   * @returns {string}
   */
  _getTypeLabel(type) {
    const labels = {
      box: 'Box',
      sphere: 'Sphere',
      cylinder: 'Cylinder',
      cone: 'Cone',
      pyramid: 'Pyramid',
      torus: 'Torus',
      icosahedron: 'Icosphere',
      capsule: 'Capsule',
      torusKnot: 'Torus Knot',
      group: 'Group',
      'boolean-union': 'Union',
      'boolean-subtract': 'Difference',
      'boolean-intersect': 'Intersection'
    };
    return labels[type] || 'Object';
  }

  /**
   * Generates a unique descriptive name for a newly created object.
   * @param {string} type
   * @returns {string}
   */
  generateUniqueName(type) {
    const label = this._getTypeLabel(type);
    const existingNames = new Set(
      Array.from(this._registry.values()).map(record => record.name)
    );

    let index = (this._typeCounters.get(type) ?? 0) + 1;
    let candidate = `${label} ${index}`;
    while (existingNames.has(candidate)) {
      index += 1;
      candidate = `${label} ${index}`;
    }

    this._typeCounters.set(type, index);
    return candidate;
  }

  /**
   * Parses a hex color string (e.g. "#ff6b6b") or numeric color safely.
   * @param {string|number} color
   * @returns {number}
   */
  _parseColor(color) {
    if (typeof color === 'number' && Number.isFinite(color)) return color;
    if (typeof color === 'string') {
      const cleaned = color.startsWith('#') ? color.slice(1) : color;
      const parsed = parseInt(cleaned, 16);
      if (Number.isFinite(parsed)) return parsed;
    }
    return 0xff6b6b;
  }

  /**
   * Applies a Vector3-like value ({x, y, z} or [x, y, z]) onto a THREE.Vector3 or THREE.Euler.
   * @param {THREE.Vector3|THREE.Euler} target
   * @param {object|number[]} value
   */
  _applyVector3(target, value) {
    if (!value) return;
    if (Array.isArray(value)) {
      target.set(
        Number(value[0] ?? target.x),
        Number(value[1] ?? target.y),
        Number(value[2] ?? target.z)
      );
    } else if (typeof value === 'object') {
      target.set(
        Number(value.x ?? target.x),
        Number(value.y ?? target.y),
        Number(value.z ?? target.z)
      );
    }
  }

  /**
   * Creates a new managed 3D object (primitive, custom geometry, or group) and adds it to the scene.
   *
   * @param {string} type - e.g. 'box', 'sphere', 'cylinder', 'group', 'boolean-union', etc.
   * @param {object} [options]
   * @param {string} [options.id] - Optional explicit UUID (generated via crypto.randomUUID if omitted).
   * @param {string} [options.name] - Optional descriptive name.
   * @param {string|null} [options.parentId] - Optional parent object/group ID.
   * @param {string|number} [options.color] - Hex color for primitive materials.
   * @param {THREE.BufferGeometry} [options.geometry] - Custom geometry (used for CSG results).
   * @param {THREE.Material|THREE.Material[]} [options.material] - Custom material(s).
   * @param {{x:number,y:number,z:number}|number[]} [options.position]
   * @param {{x:number,y:number,z:number}|number[]} [options.rotation]
   * @param {{x:number,y:number,z:number}|number[]} [options.scale]
   * @param {object} [options.dimensions] - Optional primitive geometry dimensions.
   * @param {boolean} [options.visible=true]
   * @param {boolean} [options.locked=false]
   * @param {boolean} [options.randomPosition=true] - Spawn randomly if position is omitted.
   * @returns {{ id: string, name: string, type: string, mesh: THREE.Object3D }}
   */
  createObject(type, options = {}) {
    const id = options.id || crypto.randomUUID();
    if (this._registry.has(id)) {
      throw new Error(`Object with ID "${id}" already exists.`);
    }

    let parentObj = this.group;
    if (options.parentId) {
      const parentRecord = this.getById(options.parentId);
      if (!parentRecord) {
        throw new Error(`Parent object "${options.parentId}" not found.`);
      }
      parentObj = parentRecord.mesh;
    }

    let object3D;
    if (type === 'group') {
      object3D = new THREE.Group();
    } else {
      const geometry = options.geometry || this.createPrimitiveGeometry(type, options.dimensions);
      const material =
        options.material ||
        new THREE.MeshStandardMaterial({
          color: this._parseColor(options.color ?? '#ff6b6b')
        });

      object3D = new THREE.Mesh(geometry, material);
      object3D.castShadow = true;
      object3D.receiveShadow = true;
      this._applyEnvIntensityToMesh(object3D);

      if (!options.position && options.randomPosition !== false && !options.geometry) {
        // Preserve existing v1.0 spawn behavior for newly added shapes
        object3D.position.set(
          (Math.random() - 0.5) * 20,
          Math.random() * 8 + 1,
          (Math.random() - 0.5) * 20
        );
      }
    }

    if (options.position) {
      this._applyVector3(object3D.position, options.position);
    }
    if (options.rotation) {
      this._applyVector3(object3D.rotation, options.rotation);
    }
    if (options.scale) {
      this._applyVector3(object3D.scale, options.scale);
    }

    object3D.visible = options.visible !== undefined ? Boolean(options.visible) : true;
    const locked = Boolean(options.locked);

    const name = options.name || this.generateUniqueName(type);
    this._attachMetadata(object3D, { id, name, type, locked });

    parentObj.add(object3D);
    object3D.updateMatrixWorld(true);

    const record = { id, name, type, mesh: object3D };
    this._registry.set(id, record);
    return record;
  }

  /**
   * Stores identity and lock metadata directly on the Three.js Object3D so it
   * persists through serialization (toJSON / ObjectLoader).
   * @param {THREE.Object3D} object3D
   * @param {{ id: string, name: string, type: string, locked?: boolean }} meta
   */
  _attachMetadata(object3D, { id, name, type, locked = false }) {
    object3D.name = name;
    object3D.userData = {
      ...object3D.userData,
      id,
      name,
      type,
      locked: Boolean(locked)
    };
  }

  /**
   * Returns a single managed object record by ID, or null if not found.
   * @param {string} id
   * @returns {{ id: string, name: string, type: string, mesh: THREE.Object3D } | null}
   */
  getById(id) {
    return this._registry.get(id) || null;
  }

  /**
   * Alias for getById.
   */
  findById(id) {
    return this.getById(id);
  }

  /**
   * Checks whether an object ID exists in the manager.
   * @param {string} id
   * @returns {boolean}
   */
  has(id) {
    return this._registry.has(id);
  }

  /**
   * Finds all objects matching a given name.
   * Note: Names are for display; IDs are always the authoritative key.
   * @param {string} name
   * @returns {Array<{ id: string, name: string, type: string, mesh: THREE.Object3D }>}
   */
  findByName(name) {
    const results = [];
    for (const record of this._registry.values()) {
      if (record.name === name) {
        results.push(record);
      }
    }
    return results;
  }

  /**
   * Finds the managed object record corresponding to a Three.js Object3D (e.g. from Raycaster).
   * @param {THREE.Object3D} object3D
   * @returns {{ id: string, name: string, type: string, mesh: THREE.Object3D } | null}
   */
  findByMesh(object3D) {
    if (!object3D) return null;
    if (object3D.userData?.id && this._registry.has(object3D.userData.id)) {
      return this._registry.get(object3D.userData.id);
    }
    for (const record of this._registry.values()) {
      if (record.mesh === object3D) return record;
    }
    return null;
  }

  /**
   * Returns the Three.js Object3D for a given object ID.
   * @param {string} id
   * @returns {THREE.Object3D | null}
   */
  getMesh(id) {
    return this._registry.get(id)?.mesh || null;
  }

  /**
   * Returns the parent object ID if nested inside another managed object, or null if at root.
   * @param {string} id
   * @returns {string | null}
   */
  getParentId(id) {
    const record = this.getById(id);
    if (!record || !record.mesh.parent || record.mesh.parent === this.group) {
      return null;
    }
    return record.mesh.parent.userData?.id || null;
  }

  /**
   * Computes nesting depth inside the SceneObjects root (0 for top-level objects).
   * @param {string} id
   * @returns {number}
   */
  getHierarchyDepth(id) {
    const record = this.getById(id);
    if (!record) return 0;

    let depth = 0;
    let current = record.mesh.parent;
    while (current && current !== this.group) {
      depth += 1;
      current = current.parent;
    }
    return depth;
  }

  /**
   * Checks whether an object is visible (accounting for ancestor visibility).
   * @param {string} id
   * @returns {boolean}
   */
  isObjectVisible(id) {
    const record = this.getById(id);
    if (!record) return false;
    let current = record.mesh;
    while (current && current !== this.group) {
      if (!current.visible) return false;
      current = current.parent;
    }
    return true;
  }

  /**
   * Checks whether an object is locked (accounting for locked ancestor groups).
   * @param {string} id
   * @returns {boolean}
   */
  isObjectLocked(id) {
    const record = this.getById(id);
    if (!record) return false;
    if (record.mesh.userData?.locked) return true;

    let current = record.mesh.parent;
    while (current && current !== this.group) {
      if (current.userData?.locked) return true;
      current = current.parent;
    }
    return false;
  }

  /**
   * Returns true if the object itself has the locked flag set.
   * @param {string} id
   * @returns {boolean}
   */
  isDirectlyLocked(id) {
    return Boolean(this.getById(id)?.mesh?.userData?.locked);
  }

  /**
   * Lists all scene objects in registry order as JSON-serializable descriptors.
   * @returns {Array<object>}
   */
  listObjects() {
    return Array.from(this._registry.values()).map(record => this.serializeRecord(record));
  }

  /**
   * Lists all scene objects in depth-first scene tree order with hierarchy depth,
   * suitable for rendering the Scene Hierarchy panel.
   * @returns {Array<object>}
   */
  listHierarchy() {
    const ordered = [];
    const visit = (parentObj, depth) => {
      for (const child of parentObj.children) {
        const record = this.findByMesh(child);
        if (record) {
          ordered.push({
            ...this.serializeRecord(record),
            depth
          });
          visit(child, depth + 1);
        }
      }
    };
    visit(this.group, 0);
    return ordered;
  }

  /**
   * Formats a record into a clean, JSON-serializable descriptor (safe for UI and future AI/MCP tools).
   * @param {{ id: string, name: string, type: string, mesh: THREE.Object3D }} record
   * @returns {object}
   */
  serializeRecord(record) {
    const { mesh } = record;
    return {
      id: record.id,
      name: record.name,
      type: record.type,
      parentId: this.getParentId(record.id),
      isGroup: !mesh.isMesh,
      visible: Boolean(mesh.visible),
      effectiveVisible: this.isObjectVisible(record.id),
      locked: Boolean(mesh.userData?.locked),
      effectiveLocked: this.isObjectLocked(record.id),
      position: {
        x: mesh.position.x,
        y: mesh.position.y,
        z: mesh.position.z
      },
      rotation: {
        x: mesh.rotation.x,
        y: mesh.rotation.y,
        z: mesh.rotation.z
      },
      scale: {
        x: mesh.scale.x,
        y: mesh.scale.y,
        z: mesh.scale.z
      }
    };
  }

  /**
   * Updates an object's position while preserving its ID and metadata.
   * Respects object lock state unless options.ignoreLock is true.
   * @param {string} id
   * @param {{x:number,y:number,z:number}|number[]} position
   * @param {{ ignoreLock?: boolean }} [options]
   */
  moveObject(id, position, options = {}) {
    const record = this.getById(id);
    if (!record) {
      return { success: false, error: `Object "${id}" not found.` };
    }
    if (!options.ignoreLock && this.isObjectLocked(id)) {
      return { success: false, error: `"${record.name}" is locked. Unlock it before moving.` };
    }
    this._applyVector3(record.mesh.position, position);
    record.mesh.updateMatrixWorld(true);
    return { success: true, object: this.serializeRecord(record) };
  }

  /**
   * Updates an object's rotation (Euler radians) while preserving its ID.
   * @param {string} id
   * @param {{x:number,y:number,z:number}|number[]} rotation
   * @param {{ ignoreLock?: boolean }} [options]
   */
  rotateObject(id, rotation, options = {}) {
    const record = this.getById(id);
    if (!record) {
      return { success: false, error: `Object "${id}" not found.` };
    }
    if (!options.ignoreLock && this.isObjectLocked(id)) {
      return { success: false, error: `"${record.name}" is locked. Unlock it before rotating.` };
    }
    this._applyVector3(record.mesh.rotation, rotation);
    record.mesh.updateMatrixWorld(true);
    return { success: true, object: this.serializeRecord(record) };
  }

  /**
   * Updates an object's scale while preserving its ID.
   * @param {string} id
   * @param {{x:number,y:number,z:number}|number[]} scale
   * @param {{ ignoreLock?: boolean }} [options]
   */
  scaleObject(id, scale, options = {}) {
    const record = this.getById(id);
    if (!record) {
      return { success: false, error: `Object "${id}" not found.` };
    }
    if (!options.ignoreLock && this.isObjectLocked(id)) {
      return { success: false, error: `"${record.name}" is locked. Unlock it before scaling.` };
    }
    this._applyVector3(record.mesh.scale, scale);
    record.mesh.updateMatrixWorld(true);
    return { success: true, object: this.serializeRecord(record) };
  }

  /**
   * Renames an object without changing its unique ID.
   * @param {string} id
   * @param {string} newName
   */
  renameObject(id, newName) {
    const record = this.getById(id);
    if (!record) {
      return { success: false, error: `Object "${id}" not found.` };
    }
    const trimmed = String(newName || '').trim();
    if (!trimmed) {
      return { success: false, error: 'Object name cannot be empty.' };
    }
    record.name = trimmed;
    record.mesh.name = trimmed;
    record.mesh.userData.name = trimmed;
    return { success: true, object: this.serializeRecord(record) };
  }

  /**
   * Sets an object's visibility state.
   * @param {string} id
   * @param {boolean} visible
   */
  setVisibility(id, visible) {
    const record = this.getById(id);
    if (!record) {
      return { success: false, error: `Object "${id}" not found.` };
    }
    record.mesh.visible = Boolean(visible);
    return { success: true, object: this.serializeRecord(record) };
  }

  /**
   * Locks or unlocks an object to prevent or allow editing/deletion.
   * @param {string} id
   * @param {boolean} locked
   */
  setLocked(id, locked) {
    const record = this.getById(id);
    if (!record) {
      return { success: false, error: `Object "${id}" not found.` };
    }
    record.mesh.userData.locked = Boolean(locked);
    return { success: true, object: this.serializeRecord(record) };
  }

  /**
   * Reparents an object under another managed object/group (or root if newParentId is null)
   * while preserving its world transform.
   * @param {string} id
   * @param {string | null} newParentId
   */
  reparentObject(id, newParentId = null) {
    const record = this.getById(id);
    if (!record) {
      return { success: false, error: `Object "${id}" not found.` };
    }

    let targetParent = this.group;
    if (newParentId) {
      if (newParentId === id) {
        return { success: false, error: 'An object cannot be parented to itself.' };
      }
      const parentRec = this.getById(newParentId);
      if (!parentRec) {
        return { success: false, error: `Parent "${newParentId}" not found.` };
      }
      // Prevent circular parenting
      let cursor = parentRec.mesh;
      while (cursor && cursor !== this.group) {
        if (cursor === record.mesh) {
          return { success: false, error: 'Cannot parent an object to its own descendant.' };
        }
        cursor = cursor.parent;
      }
      targetParent = parentRec.mesh;
    }

    record.mesh.updateWorldMatrix(true, false);
    targetParent.updateWorldMatrix(true, false);
    targetParent.attach(record.mesh);
    record.mesh.updateMatrixWorld(true);

    return { success: true, object: this.serializeRecord(record) };
  }

  /**
   * Replaces an existing object's geometry and optionally its material/type/name,
   * while preserving its stable ID, parent hierarchy, and transform properties.
   *
   * @param {string} id
   * @param {object} updates
   * @param {THREE.BufferGeometry} updates.geometry
   * @param {THREE.Material|THREE.Material[]} [updates.material]
   * @param {string} [updates.type]
   * @param {string} [updates.name]
   * @param {boolean} [disposeOld=true]
   */
  replaceObjectGeometry(id, { geometry, material, type, name }, disposeOld = true) {
    const record = this.getById(id);
    if (!record || !record.mesh.isMesh) {
      return { success: false, error: `Mesh "${id}" not found.` };
    }

    const oldGeometry = record.mesh.geometry;
    const oldMaterial = record.mesh.material;

    record.mesh.geometry = geometry;
    if (material) {
      record.mesh.material = material;
    }
    if (type) {
      record.type = type;
      record.mesh.userData.type = type;
    }
    if (name) {
      record.name = name;
      record.mesh.name = name;
      record.mesh.userData.name = name;
    }

    if (disposeOld) {
      if (oldGeometry && oldGeometry !== geometry) {
        oldGeometry.boundsTree = null;
        oldGeometry.halfEdges = null;
        oldGeometry.groupIndices = null;
        oldGeometry.dispose();
      }
      if (material && oldMaterial && oldMaterial !== material) {
        this._disposeMaterial(oldMaterial);
      }
    }

    record.mesh.updateMatrixWorld(true);
    return { success: true, object: this.serializeRecord(record) };
  }

  /**
   * Replaces an object completely with a new mesh while keeping its ID and parent.
   * @param {string} id
   * @param {THREE.Object3D} newMesh
   * @param {object} [options]
   */
  replaceObject(id, newMesh, options = {}) {
    const record = this.getById(id);
    if (!record) {
      return { success: false, error: `Object "${id}" not found.` };
    }

    const nextId = options.newId || id;
    const nextType = options.type || newMesh.userData?.type || record.type;
    const nextName = options.name || newMesh.name || record.name;
    const nextLocked = options.locked ?? Boolean(record.mesh.userData?.locked);
    const parentObj = record.mesh.parent || this.group;

    parentObj.remove(record.mesh);
    if (options.disposeOld !== false) {
      this.disposeMeshResources(record.mesh);
    }
    this._registry.delete(id);

    this._attachMetadata(newMesh, {
      id: nextId,
      name: nextName,
      type: nextType,
      locked: nextLocked
    });
    parentObj.add(newMesh);
    newMesh.updateMatrixWorld(true);

    const updatedRecord = { id: nextId, name: nextName, type: nextType, mesh: newMesh };
    this._registry.set(nextId, updatedRecord);
    return { success: true, object: this.serializeRecord(updatedRecord) };
  }

  /**
   * Removes an object (and any managed descendants) from the scene and registry,
   * optionally disposing its GPU resources.
   *
   * @param {string} id
   * @param {{ dispose?: boolean, force?: boolean }} [options]
   * @returns {{ success: boolean, deletedIds?: string[], error?: string }}
   */
  deleteObject(id, { dispose = true, force = false } = {}) {
    const record = this.getById(id);
    if (!record) {
      return { success: false, error: `Object "${id}" not found.` };
    }

    if (!force && this.isObjectLocked(id)) {
      return {
        success: false,
        error: `"${record.name}" is locked. Unlock it before deleting.`
      };
    }

    // Collect object and all managed descendants (post-order)
    const toRemove = [];
    record.mesh.traverse(node => {
      const rec = this.findByMesh(node);
      if (rec) toRemove.push(rec);
    });

    if (!force) {
      const lockedChild = toRemove.find(rec => rec.mesh.userData?.locked);
      if (lockedChild) {
        return {
          success: false,
          error: `Child object "${lockedChild.name}" is locked. Unlock it before deleting.`
        };
      }
    }

    const deletedIds = toRemove.map(rec => rec.id);
    const parent = record.mesh.parent || this.group;
    parent.remove(record.mesh);

    for (const rec of toRemove) {
      this._registry.delete(rec.id);
      if (dispose) {
        this.disposeMeshResources(rec.mesh);
      }
    }

    return { success: true, deletedIds };
  }

  /**
   * Detaches an object (and its managed descendants) from the scene graph and registry
   * WITHOUT disposing its geometries or materials, returning restoration metadata for Undo/Redo.
   * @param {string} id
   * @returns {{ id: string, mesh: THREE.Object3D, parentMesh: THREE.Object3D, childIndex: number } | null}
   */
  detachSubtree(id) {
    const record = this.getById(id);
    if (!record) return null;

    const mesh = record.mesh;
    const parentMesh = mesh.parent || this.group;
    const childIndex = parentMesh.children.indexOf(mesh);

    parentMesh.remove(mesh);
    mesh.traverse(node => {
      const rec = this.findByMesh(node);
      if (rec) {
        this._registry.delete(rec.id);
      }
    });

    return { id, mesh, parentMesh, childIndex };
  }

  /**
   * Re-attaches a previously detached object (and its managed descendants) into its parent
   * at the specified child index and re-registers all nodes in _registry.
   * @param {THREE.Object3D} mesh
   * @param {THREE.Object3D} [parentMesh=this.group]
   * @param {number} [childIndex=-1]
   */
  restoreSubtree(mesh, parentMesh = this.group, childIndex = -1) {
    if (!mesh) return;
    const targetParent = parentMesh && parentMesh.isObject3D ? parentMesh : this.group;
    targetParent.add(mesh);

    if (childIndex >= 0 && childIndex < targetParent.children.length - 1) {
      const currentIdx = targetParent.children.indexOf(mesh);
      if (currentIdx !== -1 && currentIdx !== childIndex) {
        targetParent.children.splice(currentIdx, 1);
        targetParent.children.splice(childIndex, 0, mesh);
      }
    }

    mesh.traverse(node => {
      const isGroup = node.isGroup || (!node.isMesh && node.children?.length >= 0);
      if (!node.isMesh && !isGroup) return;
      const type = node.userData?.type || (node.isMesh ? 'object' : 'group');
      const id = node.userData?.id || crypto.randomUUID();
      const name = node.userData?.name || node.name || this.generateUniqueName(type);
      const locked = Boolean(node.userData?.locked);
      this._attachMetadata(node, { id, name, type, locked });
      this._registry.set(id, { id, name, type, mesh: node });
    });

    mesh.updateMatrixWorld(true);
  }

  /**
   * Collects all BufferGeometries, Materials, and Textures currently referenced by live objects.
   * @param {Set<THREE.BufferGeometry>} geos
   * @param {Set<THREE.Material>} mats
   * @param {Set<THREE.Texture>} [textures]
   */
  collectLiveResources(geos, mats, textures = null) {
    const texSlots = ['map', 'roughnessMap', 'metalnessMap', 'normalMap', 'aoMap', 'emissiveMap'];
    const addMat = mat => {
      if (!mat) return;
      mats.add(mat);
      if (textures) {
        for (const slot of texSlots) {
          if (mat[slot]) textures.add(mat[slot]);
        }
      }
    };

    this.group.traverse(node => {
      if (node.geometry) {
        geos.add(node.geometry);
      }
      if (node.material) {
        if (Array.isArray(node.material)) {
          node.material.forEach(addMat);
        } else {
          addMat(node.material);
        }
      }
    });
  }

  /**
   * Safely disposes a mesh's geometry and material(s).
   * @param {THREE.Object3D} object3D
   */
  disposeMeshResources(object3D) {
    if (!object3D) return;
    if (object3D.geometry) {
      object3D.geometry.boundsTree = null;
      object3D.geometry.halfEdges = null;
      object3D.geometry.groupIndices = null;
      object3D.geometry.dispose();
    }
    if (object3D.material) {
      this._disposeMaterial(object3D.material);
    }
  }

  /**
   * Disposes a single material or an array of materials.
   * @param {THREE.Material|THREE.Material[]} material
   */
  _disposeMaterial(material) {
    if (Array.isArray(material)) {
      material.forEach(mat => mat?.dispose?.());
    } else {
      material?.dispose?.();
    }
  }

  /**
   * Removes all managed objects from the group and clears the registry.
   * @param {{ dispose?: boolean }} [options]
   */
  clear({ dispose = true } = {}) {
    if (dispose) {
      for (const record of this._registry.values()) {
        this.disposeMeshResources(record.mesh);
      }
    }
    this.group.clear();
    this._registry.clear();
    this._typeCounters.clear();
  }

  /**
   * Rebuilds the object registry by traversing all descendants of this.group.
   * Preserves existing userData.id, name, type, locked, and visible states,
   * and upgrades legacy v1.0 objects missing IDs or names.
   */
  syncFromGroup() {
    this._registry.clear();

    const visit = parentObj => {
      for (const child of parentObj.children) {
        const isGroup = child.isGroup || (!child.isMesh && child.children?.length >= 0);
        const type = child.userData?.type || (child.isMesh ? 'object' : 'group');
        const id = child.userData?.id || crypto.randomUUID();
        const name = child.userData?.name || child.name || this.generateUniqueName(type);
        const locked = Boolean(child.userData?.locked);

        if (child.isMesh || isGroup) {
          if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
            this._applyEnvIntensityToMesh(child);
          }
          this._attachMetadata(child, { id, name, type, locked });
          child.updateMatrixWorld(true);
          this._registry.set(id, { id, name, type, mesh: child });
          visit(child);
        }
      }
    };

    visit(this.group);
  }

  _applyEnvIntensityToMesh(mesh) {
    if (!mesh?.isMesh || !mesh.material) return;
    const applyOne = m => {
      if (m && 'envMapIntensity' in m) {
        m.envMapIntensity = this.defaultEnvMapIntensity;
      }
    };
    if (Array.isArray(mesh.material)) mesh.material.forEach(applyOne);
    else applyOne(mesh.material);
  }

  /**
   * Updates envMapIntensity across all scene meshes (Three.js r160 environment intensity control).
   * @param {number} intensity
   */
  setEnvironmentIntensity(intensity) {
    this.defaultEnvMapIntensity = intensity;
    this.group.traverse(node => {
      if (node.isMesh) this._applyEnvIntensityToMesh(node);
    });
  }

  /**
   * Exports the managed group as a plain Three.js JSON object.
   * @returns {object}
   */
  toJSON() {
    this.group.updateMatrixWorld(true);
    return this.group.toJSON();
  }

  /**
   * Replaces all scene objects from a Three.js JSON snapshot, disposing previous resources.
   * Preserves object IDs, parent hierarchies, visibility, lock state, custom geometries, and materials.
   * @param {object} json
   */
  loadFromJSON(json) {
    const loader = new THREE.ObjectLoader();
    const parsedGroup = loader.parse(json);

    // Dispose existing resources before replacing children
    this.clear({ dispose: true });

    // Move parsed top-level objects into our persistent scene group
    while (parsedGroup.children.length > 0) {
      const child = parsedGroup.children[0];
      parsedGroup.remove(child);
      this.group.add(child);
    }

    this.syncFromGroup();
  }
}
