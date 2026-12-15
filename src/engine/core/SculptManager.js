import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import {
  ensureEditableBufferGeometry,
  getMeshStats
} from '../geometry/Subdivision.js';

export const SCULPT_BRUSHES = [
  { id: 'draw', label: 'Draw', description: 'Push or pull surface along hit normal' },
  { id: 'grab', label: 'Grab', description: 'Pull mesh region smoothly along drag' },
  { id: 'smooth', label: 'Smooth', description: 'Taubin smoothing with minimal volume loss' },
  { id: 'inflate', label: 'Inflate', description: 'Expand or shrink along vertex normals' },
  { id: 'flatten', label: 'Flatten', description: 'Level vertices toward local surface plane' },
  { id: 'pinch', label: 'Pinch', description: 'Pull nearby vertices toward brush center' }
];

export const FALLOFF_CURVES = [
  { id: 'smooth', label: 'Smooth' },
  { id: 'linear', label: 'Linear' },
  { id: 'sharp', label: 'Sharp' },
  { id: 'constant', label: 'Constant' }
];

/**
 * Computes brush falloff weight in [0, 1] for normalized distance t in [0, 1].
 * @param {number} t
 * @param {string} curve
 * @param {number} power
 * @returns {number}
 */
function evaluateFalloff(t, curve = 'smooth', power = 1.0) {
  if (t >= 1) return 0;
  if (t <= 0) return 1;

  let w;
  switch (curve) {
    case 'linear':
      w = 1 - t;
      break;
    case 'sharp':
      w = (1 - t) * (1 - t);
      break;
    case 'constant':
      w = 1;
      break;
    case 'smooth':
    default: {
      // Smoothstep (3u^2 - 2u^3)
      const u = 1 - t;
      w = u * u * (3 - 2 * u);
      break;
    }
  }

  const p = Math.max(0.2, Math.min(3.0, Number(power) || 1.0));
  return p === 1.0 ? w : Math.pow(Math.max(0, w), p);
}

/**
 * Generates symmetry axis sign combinations based on enabled axes.
 * Always includes { x: 1, y: 1, z: 1 } as the first element.
 * @param {{ x: boolean, y: boolean, z: boolean }} symmetry
 * @returns {Array<{ x: number, y: number, z: number }>}
 */
function getSymmetryMultipliers(symmetry) {
  let list = [{ x: 1, y: 1, z: 1 }];
  if (symmetry.x) {
    list = list.flatMap(m => [m, { x: -m.x, y: m.y, z: m.z }]);
  }
  if (symmetry.y) {
    list = list.flatMap(m => [m, { x: m.x, y: -m.y, z: m.z }]);
  }
  if (symmetry.z) {
    list = list.flatMap(m => [m, { x: m.x, y: m.y, z: -m.z }]);
  }
  return list;
}

/**
 * Manages interactive Sculpt Mode, 3D brush cursor, BVH spatial queries,
 * seam-safe welded vertex deformation, all 6 brushes, and symmetry.
 */
export class SculptManager {
  /**
   * @param {object} deps
   * @param {THREE.Scene} deps.scene
   * @param {THREE.Camera} deps.camera
   * @param {import('./ObjectManager.js').ObjectManager} deps.objectManager
   * @param {function} [deps.onStrokeComplete]
   * @param {function} [deps.onStateChange]
   */
  constructor({ scene, camera, objectManager, onStrokeComplete = null, onStateChange = null }) {
    this.scene = scene;
    this.camera = camera;
    this.objectManager = objectManager;
    this.onStrokeComplete = onStrokeComplete;
    this.onStateChange = onStateChange;

    this.active = false;
    this.targetId = null;
    this.targetMesh = null;

    // Brush configuration
    this.settings = {
      brush: 'draw',
      radius: 0.75,
      strength: 0.35,
      falloff: 'smooth',
      falloffPower: 1.0,
      direction: 1, // +1 add/outward, -1 subtract/inward
      smoothIterations: 2,
      symmetry: { x: false, y: false, z: false }
    };

    // Cached topology & BVH for active mesh
    this._cachedGeometry = null;
    this._weldGroups = []; // groupId -> number[] of vertex indices
    this._vertToGroup = null; // Int32Array: vertIndex -> groupId
    this._weldNeighbors = []; // groupId -> Int32Array of neighbor groupIds

    // Active stroke state
    this._isStroking = false;
    this._strokeStartPos = null;
    this._strokeStartNorm = null;
    this._strokeModified = false;
    this._grabData = null;

    // Raycaster & scratch vectors (reused to avoid GC churn during pointermove)
    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._tmpVecA = new THREE.Vector3();
    this._tmpVecB = new THREE.Vector3();
    this._tmpVecC = new THREE.Vector3();
    this._tmpNormal = new THREE.Vector3();
    this._tmpScale = new THREE.Vector3();
    this._tmpInvMatrix = new THREE.Matrix4();
    this._tmpNormalMatrix = new THREE.Matrix3();
    this._tmpQuat = new THREE.Quaternion();
    this._tmpZAxis = new THREE.Vector3(0, 0, 1);

    // 3D Brush Cursor (kept outside objectManager.group)
    this._cursorGroup = new THREE.Group();
    this._cursorGroup.name = '__SculptCursorGroup';
    this._cursorGroup.visible = false;
    this._cursorGroup.renderOrder = 999;
    this._primaryCursor = this._createCursorVisual(0xe8833a, 1.0);
    this._cursorGroup.add(this._primaryCursor);
    this._mirrorCursors = [];
    for (let i = 0; i < 7; i++) {
      const m = this._createCursorVisual(0xe8833a, 0.45);
      m.visible = false;
      this._mirrorCursors.push(m);
      this._cursorGroup.add(m);
    }
    this.scene.add(this._cursorGroup);
  }

  /**
   * Builds a circular brush ring + center normal tick visual.
   */
  _createCursorVisual(hexColor, opacity) {
    const group = new THREE.Group();
    const segments = 48;
    const ringPts = [];
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      ringPts.push(new THREE.Vector3(Math.cos(a), Math.sin(a), 0));
    }
    const ringGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
    const ringMat = new THREE.LineBasicMaterial({
      color: hexColor,
      transparent: opacity < 1,
      opacity,
      depthTest: false,
      depthWrite: false
    });
    const ring = new THREE.LineLoop(ringGeo, ringMat);
    ring.renderOrder = 999;
    group.add(ring);

    // Small normal tick pointing outward along +Z (aligned to surface normal)
    const tickGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, 0.25)
    ]);
    const tick = new THREE.Line(tickGeo, ringMat);
    tick.renderOrder = 999;
    group.add(tick);

    return group;
  }

  isActive() {
    return this.active && Boolean(this.targetMesh);
  }

  isStroking() {
    return this._isStroking;
  }

  getTargetId() {
    return this.targetId;
  }

  getTargetMesh() {
    return this.targetMesh;
  }

  getSettings() {
    return {
      ...this.settings,
      symmetry: { ...this.settings.symmetry }
    };
  }

  getTargetStats() {
    if (!this.targetMesh?.geometry) {
      return getMeshStats(null);
    }
    return getMeshStats(this.targetMesh.geometry);
  }

  /**
   * Updates brush settings (brush type, radius, strength, falloff, direction, symmetry).
   * @param {Partial<typeof this.settings>} patch
   */
  updateSettings(patch = {}) {
    if (patch.brush && SCULPT_BRUSHES.some(b => b.id === patch.brush)) {
      this.settings.brush = patch.brush;
    }
    if (patch.radius !== undefined) {
      const r = Number(patch.radius);
      if (Number.isFinite(r)) this.settings.radius = Math.max(0.05, Math.min(6.0, r));
    }
    if (patch.strength !== undefined) {
      const s = Number(patch.strength);
      if (Number.isFinite(s)) this.settings.strength = Math.max(0.01, Math.min(1.0, s));
    }
    if (patch.falloff && FALLOFF_CURVES.some(f => f.id === patch.falloff)) {
      this.settings.falloff = patch.falloff;
    }
    if (patch.falloffPower !== undefined) {
      const fp = Number(patch.falloffPower);
      if (Number.isFinite(fp)) this.settings.falloffPower = Math.max(0.2, Math.min(3.0, fp));
    }
    if (patch.direction !== undefined) {
      this.settings.direction = Number(patch.direction) < 0 ? -1 : 1;
    }
    if (patch.smoothIterations !== undefined) {
      const it = Math.round(Number(patch.smoothIterations));
      if (Number.isFinite(it)) this.settings.smoothIterations = Math.max(1, Math.min(6, it));
    }
    if (patch.symmetry && typeof patch.symmetry === 'object') {
      if (patch.symmetry.x !== undefined) this.settings.symmetry.x = Boolean(patch.symmetry.x);
      if (patch.symmetry.y !== undefined) this.settings.symmetry.y = Boolean(patch.symmetry.y);
      if (patch.symmetry.z !== undefined) this.settings.symmetry.z = Boolean(patch.symmetry.z);
    }

    this._primaryCursor.scale.setScalar(this.settings.radius);
    for (const mc of this._mirrorCursors) {
      mc.scale.setScalar(this.settings.radius);
    }
    this.onStateChange?.();
  }

  /**
   * Enters Sculpt Mode for a supported unlocked visible THREE.Mesh.
   * Converts primitive geometries to plain BufferGeometry so vertex edits serialize properly.
   * @param {string} meshId
   * @returns {{ success: boolean, error?: string, stats?: object }}
   */
  enter(meshId) {
    const rec = this.objectManager.getById(meshId);
    if (!rec) {
      return { success: false, error: 'Select a mesh object before entering Sculpt Mode.' };
    }
    if (!rec.mesh?.isMesh || !rec.mesh.geometry) {
      return {
        success: false,
        error: `"${rec.name}" is not a sculptable mesh (groups and lights cannot be sculpted).`
      };
    }
    if (this.objectManager.isObjectLocked(meshId)) {
      return {
        success: false,
        error: `"${rec.name}" is locked. Unlock it before sculpting.`
      };
    }
    if (!this.objectManager.isObjectVisible(meshId)) {
      return {
        success: false,
        error: `"${rec.name}" is hidden. Show it before sculpting.`
      };
    }

    // Ensure geometry is a plain BufferGeometry (so JSON save/load preserves modified vertices)
    const { geometry, converted } = ensureEditableBufferGeometry(rec.mesh.geometry);
    if (converted) {
      const oldGeo = rec.mesh.geometry;
      rec.mesh.geometry = geometry;
      // Only dispose old primitive if not held elsewhere? Safe to leave to GC or dispose if unused
      // We avoid aggressive dispose here in case history holds a reference to oldGeo.
      void oldGeo;
    }

    this.active = true;
    this.targetId = meshId;
    this.targetMesh = rec.mesh;
    this._isStroking = false;
    this._grabData = null;

    this.refreshGeometryCache(true);
    this.hideCursor();
    this.onStateChange?.();

    return {
      success: true,
      id: meshId,
      name: rec.name,
      stats: this.getTargetStats()
    };
  }

  /**
   * Exits Sculpt Mode and hides the brush cursor.
   * @returns {{ success: boolean, previousTargetId: string | null }}
   */
  exit() {
    if (this._isStroking) {
      this.endStroke();
    }
    const prevId = this.targetId;
    this.active = false;
    this.targetId = null;
    this.targetMesh = null;
    this._cachedGeometry = null;
    this._weldGroups = [];
    this._vertToGroup = null;
    this._weldNeighbors = [];
    this._grabData = null;
    this.hideCursor();
    this.onStateChange?.();
    return { success: true, previousTargetId: prevId };
  }

  /**
   * Rebuilds the welded vertex map, neighbor adjacency graph, and MeshBVH
   * for the current target mesh's geometry.
   * Call after subdivision or Undo/Redo of geometry changes.
   * @param {boolean} [force=false]
   */
  refreshGeometryCache(force = false) {
    if (!this.targetMesh?.geometry) return;
    const geo = this.targetMesh.geometry;
    if (!force && this._cachedGeometry === geo && geo.boundsTree) {
      return;
    }

    this._cachedGeometry = geo;
    this._buildTopologyCache(geo);
    this._rebuildBVH(geo);
  }

  /**
   * Builds position-welded vertex groups and neighbor adjacency so Box corners,
   * Cylinder seams, and Sphere UV seams deform and smooth without cracking.
   * @param {THREE.BufferGeometry} geo
   */
  _buildTopologyCache(geo) {
    const posAttr = geo.attributes.position;
    const vCount = posAttr.count;
    const pos = posAttr.array;

    const keyToGroup = new Map();
    const weldGroups = [];
    const vertToGroup = new Int32Array(vCount);

    // Quantize to 1e-4 precision for seam welding
    const Q = 10000;
    for (let i = 0; i < vCount; i++) {
      const x = Math.round(pos[i * 3] * Q);
      const y = Math.round(pos[i * 3 + 1] * Q);
      const z = Math.round(pos[i * 3 + 2] * Q);
      const key = `${x},${y},${z}`;

      let gId = keyToGroup.get(key);
      if (gId === undefined) {
        gId = weldGroups.length;
        keyToGroup.set(key, gId);
        weldGroups.push([i]);
      } else {
        weldGroups[gId].push(i);
      }
      vertToGroup[i] = gId;
    }

    // Build welded neighbor adjacency from triangle connectivity
    const neighborSets = Array.from({ length: weldGroups.length }, () => new Set());
    const idxAttr = geo.index;
    const triCount = Math.floor((idxAttr ? idxAttr.count : vCount) / 3);

    for (let t = 0; t < triCount; t++) {
      const base = t * 3;
      const a = vertToGroup[idxAttr ? idxAttr.getX(base) : base];
      const b = vertToGroup[idxAttr ? idxAttr.getX(base + 1) : base + 1];
      const c = vertToGroup[idxAttr ? idxAttr.getX(base + 2) : base + 2];

      if (a !== b) {
        neighborSets[a].add(b);
        neighborSets[b].add(a);
      }
      if (b !== c) {
        neighborSets[b].add(c);
        neighborSets[c].add(b);
      }
      if (c !== a) {
        neighborSets[c].add(a);
        neighborSets[a].add(c);
      }
    }

    this._weldGroups = weldGroups;
    this._vertToGroup = vertToGroup;
    this._weldNeighbors = neighborSets.map(set => Int32Array.from(set));
  }

  /**
   * Rebuilds MeshBVH and bounding volumes for fast raycasting & brush queries.
   * @param {THREE.BufferGeometry} geo
   */
  _rebuildBVH(geo) {
    if (!geo?.attributes?.position) return;
    geo.boundsTree = new MeshBVH(geo);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
  }

  /**
   * Raycasts the active sculpt mesh using MeshBVH acceleration.
   * Returns world-space hit point and outward unit normal, or null if missed.
   * @param {number} ndcX
   * @param {number} ndcY
   * @returns {{ pointWorld: THREE.Vector3, normalWorld: THREE.Vector3, pointLocal: THREE.Vector3, normalLocal: THREE.Vector3 } | null}
   */
  _raycastTarget(ndcX, ndcY) {
    if (!this.isActive()) return null;
    const mesh = this.targetMesh;
    const geo = mesh.geometry;
    if (!geo.boundsTree) {
      this._rebuildBVH(geo);
    }

    mesh.updateMatrixWorld(true);
    this._ndc.set(ndcX, ndcY);
    this._raycaster.setFromCamera(this._ndc, this.camera);

    // Transform world ray into mesh local space for MeshBVH.raycastFirst
    this._tmpInvMatrix.copy(mesh.matrixWorld).invert();
    const localRay = this._raycaster.ray.clone().applyMatrix4(this._tmpInvMatrix);

    const hit = geo.boundsTree.raycastFirst(localRay, THREE.FrontSide);
    if (!hit) return null;

    const pointLocal = hit.point.clone();
    const normalLocal = hit.face ? hit.face.normal.clone().normalize() : new THREE.Vector3(0, 1, 0);

    const pointWorld = pointLocal.clone().applyMatrix4(mesh.matrixWorld);
    this._tmpNormalMatrix.getNormalMatrix(mesh.matrixWorld);
    const normalWorld = normalLocal.clone().applyMatrix3(this._tmpNormalMatrix).normalize();

    return { pointWorld, normalWorld, pointLocal, normalLocal };
  }

  /**
   * Updates the 3D brush cursor position & orientation on pointer hover.
   * @param {number} ndcX
   * @param {number} ndcY
   * @returns {boolean} true if hovering over the target mesh
   */
  updateHover(ndcX, ndcY) {
    if (!this.isActive()) {
      this.hideCursor();
      return false;
    }

    const hit = this._raycastTarget(ndcX, ndcY);
    if (!hit) {
      this.hideCursor();
      return false;
    }

    this._positionCursor(hit.pointWorld, hit.normalWorld, hit.pointLocal, hit.normalLocal);
    return true;
  }

  _positionCursor(pointWorld, normalWorld, pointLocal, normalLocal) {
    const mesh = this.targetMesh;
    this._cursorGroup.visible = true;

    // Slight offset along normal to avoid z-fighting
    this._primaryCursor.position
      .copy(pointWorld)
      .addScaledVector(normalWorld, 0.01);
    this._tmpQuat.setFromUnitVectors(this._tmpZAxis, normalWorld);
    this._primaryCursor.quaternion.copy(this._tmpQuat);
    this._primaryCursor.scale.setScalar(this.settings.radius);

    // Update mirrored cursors when symmetry is enabled
    const syms = getSymmetryMultipliers(this.settings.symmetry);
    this._tmpNormalMatrix.getNormalMatrix(mesh.matrixWorld);

    for (let i = 0; i < this._mirrorCursors.length; i++) {
      const cursor = this._mirrorCursors[i];
      const sym = syms[i + 1];
      if (!sym) {
        cursor.visible = false;
        continue;
      }

      const mLocalPt = this._tmpVecA.set(
        pointLocal.x * sym.x,
        pointLocal.y * sym.y,
        pointLocal.z * sym.z
      );
      const mLocalNorm = this._tmpVecB
        .set(normalLocal.x * sym.x, normalLocal.y * sym.y, normalLocal.z * sym.z)
        .normalize();

      const mWorldPt = mLocalPt.applyMatrix4(mesh.matrixWorld);
      const mWorldNorm = mLocalNorm.applyMatrix3(this._tmpNormalMatrix).normalize();

      cursor.visible = true;
      cursor.position.copy(mWorldPt).addScaledVector(mWorldNorm, 0.01);
      this._tmpQuat.setFromUnitVectors(this._tmpZAxis, mWorldNorm);
      cursor.quaternion.copy(this._tmpQuat);
      cursor.scale.setScalar(this.settings.radius);
    }
  }

  hideCursor() {
    this._cursorGroup.visible = false;
  }

  /**
   * Begins an interactive brush stroke if the pointer hits the target mesh.
   * Returns true if sculpting started (caller should pause OrbitControls),
   * or false if the pointer missed the mesh (caller lets OrbitControls orbit).
   *
   * @param {number} ndcX
   * @param {number} ndcY
   * @param {{ invert?: boolean }} [options]
   * @returns {boolean}
   */
  beginStroke(ndcX, ndcY, { invert = false } = {}) {
    if (!this.isActive()) return false;
    this.refreshGeometryCache(false);

    const hit = this._raycastTarget(ndcX, ndcY);
    if (!hit) return false;

    const geo = this.targetMesh.geometry;
    const posAttr = geo.attributes.position;
    const normAttr = geo.attributes.normal;

    this._isStroking = true;
    this._strokeModified = false;
    this._strokeStartPos = new Float32Array(posAttr.array);
    this._strokeStartNorm = normAttr ? new Float32Array(normAttr.array) : null;

    this._positionCursor(hit.pointWorld, hit.normalWorld, hit.pointLocal, hit.normalLocal);

    if (this.settings.brush === 'grab') {
      this._initGrabStroke(hit);
    } else {
      this._applyDab(hit.pointLocal, hit.normalLocal, { invert });
    }

    return true;
  }

  /**
   * Continues an active brush stroke as the pointer drags.
   * @param {number} ndcX
   * @param {number} ndcY
   * @param {{ invert?: boolean }} [options]
   */
  continueStroke(ndcX, ndcY, { invert = false } = {}) {
    if (!this._isStroking || !this.isActive()) return;

    if (this.settings.brush === 'grab' && this._grabData) {
      this._continueGrabStroke(ndcX, ndcY);
      return;
    }

    const hit = this._raycastTarget(ndcX, ndcY);
    if (!hit) return;

    this._positionCursor(hit.pointWorld, hit.normalWorld, hit.pointLocal, hit.normalLocal);
    this._applyDab(hit.pointLocal, hit.normalLocal, { invert });
  }

  /**
   * Ends the current stroke, rebuilds MeshBVH & bounding volumes, and emits
   * a compact vertex-delta payload for HistoryManager.
   * @returns {object | null}
   */
  endStroke() {
    if (!this._isStroking) return null;
    this._isStroking = false;
    this._grabData = null;

    const mesh = this.targetMesh;
    const geo = mesh?.geometry;
    const beforePos = this._strokeStartPos;
    const beforeNorm = this._strokeStartNorm;
    const modified = this._strokeModified;

    this._strokeStartPos = null;
    this._strokeStartNorm = null;
    this._strokeModified = false;

    if (!mesh || !geo || !beforePos || !modified) {
      return null;
    }

    // Ensure final smooth normals & fresh BVH / bounding volumes
    this._recomputeWeldedNormals(geo);
    this._rebuildBVH(geo);

    const delta = this._buildCompactDelta(geo, beforePos, beforeNorm);
    if (!delta) return null;

    const payload = {
      targetId: this.targetId,
      brush: this.settings.brush,
      ...delta
    };

    this.onStrokeComplete?.(payload);
    return payload;
  }

  /**
   * Programmatic API to apply a complete brush stroke at a world-space point
   * (useful for testing, scripting, and future AI/MCP tools).
   *
   * @param {THREE.Vector3 | {x:number,y:number,z:number}} worldPoint
   * @param {THREE.Vector3 | {x:number,y:number,z:number}} [worldNormal]
   * @param {{ brush?: string, invert?: boolean, grabDeltaWorld?: THREE.Vector3 | {x:number,y:number,z:number}, steps?: number }} [options]
   * @returns {{ success: boolean, modifiedVertices?: number, error?: string }}
   */
  applyBrushAtWorldPoint(worldPoint, worldNormal = null, options = {}) {
    if (!this.isActive()) {
      return { success: false, error: 'Sculpt Mode is not active.' };
    }
    this.refreshGeometryCache(false);

    const mesh = this.targetMesh;
    const geo = mesh.geometry;
    mesh.updateMatrixWorld(true);

    const ptWorld = new THREE.Vector3(worldPoint.x, worldPoint.y, worldPoint.z);
    this._tmpInvMatrix.copy(mesh.matrixWorld).invert();
    const pointLocal = ptWorld.clone().applyMatrix4(this._tmpInvMatrix);

    let normalLocal;
    if (worldNormal) {
      const nWorld = new THREE.Vector3(worldNormal.x, worldNormal.y, worldNormal.z).normalize();
      const invNormMat = new THREE.Matrix3().getNormalMatrix(this._tmpInvMatrix);
      normalLocal = nWorld.clone().applyMatrix3(invNormMat).normalize();
    } else {
      normalLocal = pointLocal.clone().normalize();
      if (normalLocal.lengthSq() < 1e-6) normalLocal.set(0, 1, 0);
    }

    const prevBrush = this.settings.brush;
    if (options.brush && SCULPT_BRUSHES.some(b => b.id === options.brush)) {
      this.settings.brush = options.brush;
    }

    const beforePos = new Float32Array(geo.attributes.position.array);
    const beforeNorm = geo.attributes.normal
      ? new Float32Array(geo.attributes.normal.array)
      : null;

    this._strokeModified = false;

    if (this.settings.brush === 'grab') {
      const dW = options.grabDeltaWorld
        ? new THREE.Vector3(
            options.grabDeltaWorld.x,
            options.grabDeltaWorld.y,
            options.grabDeltaWorld.z
          )
        : new THREE.Vector3(0, 0.5, 0);
      const localDelta = dW.clone().transformDirection(this._tmpInvMatrix).multiplyScalar(dW.length());
      // Convert vector delta properly via inverse upper 3x3
      localDelta.copy(dW).applyMatrix4(
        new THREE.Matrix4().extractRotation(this._tmpInvMatrix)
      );
      mesh.getWorldScale(this._tmpScale);
      localDelta.set(
        localDelta.x / (this._tmpScale.x || 1),
        localDelta.y / (this._tmpScale.y || 1),
        localDelta.z / (this._tmpScale.z || 1)
      );

      this._applyGrabDeltaDirect(pointLocal, localDelta, beforePos);
    } else {
      const steps = Math.max(1, Math.round(options.steps || 1));
      for (let s = 0; s < steps; s++) {
        this._applyDab(pointLocal, normalLocal, { invert: Boolean(options.invert) });
      }
    }

    this._recomputeWeldedNormals(geo);
    this._rebuildBVH(geo);

    const delta = this._buildCompactDelta(geo, beforePos, beforeNorm);
    const activeBrush = this.settings.brush;
    this.settings.brush = prevBrush;

    if (!delta) {
      return {
        success: false,
        modifiedVertices: 0,
        error: 'No vertices were within the brush radius.'
      };
    }

    const payload = {
      targetId: this.targetId,
      brush: activeBrush,
      ...delta
    };
    this.onStrokeComplete?.(payload);

    return {
      success: true,
      modifiedVertices: delta.indices.length,
      brush: activeBrush
    };
  }

  /**
   * Collects weld-group IDs and their falloff weights inside the world-space brush
   * radius centered at `centerLocal`, using MeshBVH.shapecast for fast culling.
   *
   * @param {THREE.Vector3} centerLocal
   * @returns {Array<{ groupId: number, weight: number, dist: number }>}
   */
  _queryWeldGroupsInRadius(centerLocal) {
    const mesh = this.targetMesh;
    const geo = mesh.geometry;
    const pos = geo.attributes.position.array;
    const radius = this.settings.radius;
    const radiusSq = radius * radius;

    mesh.getWorldScale(this._tmpScale);
    const sx = Math.abs(this._tmpScale.x) || 1;
    const sy = Math.abs(this._tmpScale.y) || 1;
    const sz = Math.abs(this._tmpScale.z) || 1;
    const minScale = Math.min(sx, sy, sz);

    // Local bounding sphere enclosing the world-space brush sphere
    const localQueryRadius = radius / minScale;
    const localSphere = new THREE.Sphere(centerLocal, localQueryRadius);

    const candidateGroups = new Set();
    const idxAttr = geo.index;

    if (geo.boundsTree) {
      geo.boundsTree.shapecast({
        intersectsBounds: box => box.intersectsSphere(localSphere),
        intersectsTriangle: (tri, triIndex) => {
          const base = triIndex * 3;
          const i0 = idxAttr ? idxAttr.getX(base) : base;
          const i1 = idxAttr ? idxAttr.getX(base + 1) : base + 1;
          const i2 = idxAttr ? idxAttr.getX(base + 2) : base + 2;
          candidateGroups.add(this._vertToGroup[i0]);
          candidateGroups.add(this._vertToGroup[i1]);
          candidateGroups.add(this._vertToGroup[i2]);
          return false;
        }
      });
    } else {
      for (let g = 0; g < this._weldGroups.length; g++) {
        candidateGroups.add(g);
      }
    }

    const results = [];
    const { falloff, falloffPower } = this.settings;

    for (const gId of candidateGroups) {
      const vIdx = this._weldGroups[gId][0];
      const dx = (pos[vIdx * 3] - centerLocal.x) * sx;
      const dy = (pos[vIdx * 3 + 1] - centerLocal.y) * sy;
      const dz = (pos[vIdx * 3 + 2] - centerLocal.z) * sz;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq >= radiusSq) continue;

      const dist = Math.sqrt(dSq);
      const weight = evaluateFalloff(dist / radius, falloff, falloffPower);
      if (weight > 1e-5) {
        results.push({ groupId: gId, weight, dist });
      }
    }

    return results;
  }

  /**
   * Initializes Grab brush state: captures affected weld groups + camera-facing drag plane.
   */
  _initGrabStroke(hit) {
    const camDir = new THREE.Vector3();
    this.camera.getWorldDirection(camDir);
    const dragPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(
      camDir.negate(),
      hit.pointWorld
    );

    const syms = getSymmetryMultipliers(this.settings.symmetry);
    const entries = syms.map(sym => {
      const cLocal = new THREE.Vector3(
        hit.pointLocal.x * sym.x,
        hit.pointLocal.y * sym.y,
        hit.pointLocal.z * sym.z
      );
      const affected = this._queryWeldGroupsInRadius(cLocal);
      return { sym, affected };
    });

    this._grabData = {
      dragPlane,
      startWorldPoint: hit.pointWorld.clone(),
      entries
    };
  }

  /**
   * Updates vertex positions smoothly during a Grab brush drag.
   */
  _continueGrabStroke(ndcX, ndcY) {
    const grab = this._grabData;
    const mesh = this.targetMesh;
    const geo = mesh.geometry;
    const posAttr = geo.attributes.position;
    const pos = posAttr.array;

    this._ndc.set(ndcX, ndcY);
    this._raycaster.setFromCamera(this._ndc, this.camera);

    const currentWorldPoint = new THREE.Vector3();
    if (!this._raycaster.ray.intersectPlane(grab.dragPlane, currentWorldPoint)) {
      return;
    }

    const worldDelta = currentWorldPoint.sub(grab.startWorldPoint);
    if (worldDelta.lengthSq() < 1e-10) return;

    // Convert world displacement vector into mesh local space
    mesh.updateMatrixWorld(true);
    this._tmpInvMatrix.copy(mesh.matrixWorld).invert();
    const localDelta = worldDelta
      .clone()
      .applyMatrix4(this._tmpInvMatrix)
      .sub(new THREE.Vector3().applyMatrix4(this._tmpInvMatrix));

    // Reset affected vertices to stroke-start before applying cumulative drag delta
    const strength = this.settings.strength;
    const startPos = this._strokeStartPos;
    const accum = new Map(); // groupId -> [dx, dy, dz]

    for (const { sym, affected } of grab.entries) {
      const ldx = localDelta.x * sym.x * strength;
      const ldy = localDelta.y * sym.y * strength;
      const ldz = localDelta.z * sym.z * strength;

      for (const { groupId, weight } of affected) {
        let vec = accum.get(groupId);
        if (!vec) {
          vec = [0, 0, 0];
          accum.set(groupId, vec);
        }
        vec[0] += ldx * weight;
        vec[1] += ldy * weight;
        vec[2] += ldz * weight;
      }
    }

    if (accum.size === 0) return;

    for (const [groupId, [dx, dy, dz]] of accum.entries()) {
      const verts = this._weldGroups[groupId];
      const baseV = verts[0] * 3;
      const nx = startPos[baseV] + dx;
      const ny = startPos[baseV + 1] + dy;
      const nz = startPos[baseV + 2] + dz;
      for (let i = 0; i < verts.length; i++) {
        const vi = verts[i] * 3;
        pos[vi] = nx;
        pos[vi + 1] = ny;
        pos[vi + 2] = nz;
      }
    }

    posAttr.needsUpdate = true;
    this._strokeModified = true;
    this._recomputeWeldedNormals(geo);

    // Move brush cursor along with grab
    this._primaryCursor.position
      .copy(grab.startWorldPoint)
      .add(worldDelta);
  }

  /**
   * Direct programmatic Grab helper used by `applyBrushAtWorldPoint`.
   */
  _applyGrabDeltaDirect(centerLocal, localDelta, startPos) {
    const geo = this.targetMesh.geometry;
    const posAttr = geo.attributes.position;
    const pos = posAttr.array;
    const strength = this.settings.strength;
    const syms = getSymmetryMultipliers(this.settings.symmetry);

    const accum = new Map();
    for (const sym of syms) {
      const cLocal = new THREE.Vector3(
        centerLocal.x * sym.x,
        centerLocal.y * sym.y,
        centerLocal.z * sym.z
      );
      const affected = this._queryWeldGroupsInRadius(cLocal);
      const ldx = localDelta.x * sym.x * strength;
      const ldy = localDelta.y * sym.y * strength;
      const ldz = localDelta.z * sym.z * strength;

      for (const { groupId, weight } of affected) {
        let vec = accum.get(groupId);
        if (!vec) {
          vec = [0, 0, 0];
          accum.set(groupId, vec);
        }
        vec[0] += ldx * weight;
        vec[1] += ldy * weight;
        vec[2] += ldz * weight;
      }
    }

    if (accum.size === 0) return;

    for (const [groupId, [dx, dy, dz]] of accum.entries()) {
      const verts = this._weldGroups[groupId];
      const baseV = verts[0] * 3;
      const nx = startPos[baseV] + dx;
      const ny = startPos[baseV + 1] + dy;
      const nz = startPos[baseV + 2] + dz;
      for (let i = 0; i < verts.length; i++) {
        const vi = verts[i] * 3;
        pos[vi] = nx;
        pos[vi + 1] = ny;
        pos[vi + 2] = nz;
      }
    }

    posAttr.needsUpdate = true;
    this._strokeModified = true;
  }

  /**
   * Applies a single brush dab (with active symmetry mirrors) for
   * Draw, Smooth, Inflate, Flatten, or Pinch.
   */
  _applyDab(pointLocal, normalLocal, { invert = false } = {}) {
    const syms = getSymmetryMultipliers(this.settings.symmetry);
    const dir = (this.settings.direction >= 0 ? 1 : -1) * (invert ? -1 : 1);
    let anyChanged = false;

    for (const sym of syms) {
      const cLocal = new THREE.Vector3(
        pointLocal.x * sym.x,
        pointLocal.y * sym.y,
        pointLocal.z * sym.z
      );
      const nLocal = new THREE.Vector3(
        normalLocal.x * sym.x,
        normalLocal.y * sym.y,
        normalLocal.z * sym.z
      ).normalize();

      const changed = this._applySingleBrushDab(cLocal, nLocal, dir);
      if (changed) anyChanged = true;
    }

    if (anyChanged) {
      const geo = this.targetMesh.geometry;
      geo.attributes.position.needsUpdate = true;
      this._strokeModified = true;
      this._recomputeWeldedNormals(geo);
    }
  }

  /**
   * Executes the active brush algorithm at one local-space center/normal.
   */
  _applySingleBrushDab(centerLocal, normalLocal, dir) {
    const affected = this._queryWeldGroupsInRadius(centerLocal);
    if (affected.length === 0) return false;

    const geo = this.targetMesh.geometry;
    const pos = geo.attributes.position.array;
    const norm = geo.attributes.normal?.array;

    this.targetMesh.getWorldScale(this._tmpScale);
    const avgScale =
      (Math.abs(this._tmpScale.x) +
        Math.abs(this._tmpScale.y) +
        Math.abs(this._tmpScale.z)) /
        3 || 1;
    const localStepScale = (this.settings.radius / avgScale) * 0.14;
    const strength = this.settings.strength;

    switch (this.settings.brush) {
      case 'draw': {
        const amp = strength * dir * localStepScale;
        for (const { groupId, weight } of affected) {
          const delta = amp * weight;
          const verts = this._weldGroups[groupId];
          const v0 = verts[0] * 3;
          const nx = pos[v0] + normalLocal.x * delta;
          const ny = pos[v0 + 1] + normalLocal.y * delta;
          const nz = pos[v0 + 2] + normalLocal.z * delta;
          for (let i = 0; i < verts.length; i++) {
            const vi = verts[i] * 3;
            pos[vi] = nx;
            pos[vi + 1] = ny;
            pos[vi + 2] = nz;
          }
        }
        return true;
      }

      case 'inflate': {
        if (!norm) return false;
        const amp = strength * dir * localStepScale;
        for (const { groupId, weight } of affected) {
          const verts = this._weldGroups[groupId];
          // Average normal across welded vertices for seam-safe inflation
          let avx = 0;
          let avy = 0;
          let avz = 0;
          for (let i = 0; i < verts.length; i++) {
            const vi = verts[i] * 3;
            avx += norm[vi];
            avy += norm[vi + 1];
            avz += norm[vi + 2];
          }
          const len = Math.hypot(avx, avy, avz) || 1;
          avx /= len;
          avy /= len;
          avz /= len;

          const delta = amp * weight;
          const v0 = verts[0] * 3;
          const nx = pos[v0] + avx * delta;
          const ny = pos[v0 + 1] + avy * delta;
          const nz = pos[v0 + 2] + avz * delta;
          for (let i = 0; i < verts.length; i++) {
            const vi = verts[i] * 3;
            pos[vi] = nx;
            pos[vi + 1] = ny;
            pos[vi + 2] = nz;
          }
        }
        return true;
      }

      case 'smooth': {
        // Taubin smoothing (lambda shrink + mu inflate) to smooth while minimizing volume loss
        const iterations = this.settings.smoothIterations;
        const lambda = 0.5 * strength;
        const mu = -0.53 * strength;

        const doPass = factor => {
          const nextCoords = new Map();
          for (const { groupId, weight } of affected) {
            const neighbors = this._weldNeighbors[groupId];
            if (!neighbors || neighbors.length === 0) continue;

            let ax = 0;
            let ay = 0;
            let az = 0;
            for (let n = 0; n < neighbors.length; n++) {
              const nv = this._weldGroups[neighbors[n]][0] * 3;
              ax += pos[nv];
              ay += pos[nv + 1];
              az += pos[nv + 2];
            }
            const invN = 1 / neighbors.length;
            ax *= invN;
            ay *= invN;
            az *= invN;

            const v0 = this._weldGroups[groupId][0] * 3;
            const blend = factor * weight;
            nextCoords.set(groupId, [
              pos[v0] + (ax - pos[v0]) * blend,
              pos[v0 + 1] + (ay - pos[v0 + 1]) * blend,
              pos[v0 + 2] + (az - pos[v0 + 2]) * blend
            ]);
          }

          for (const [groupId, [nx, ny, nz]] of nextCoords.entries()) {
            const verts = this._weldGroups[groupId];
            for (let i = 0; i < verts.length; i++) {
              const vi = verts[i] * 3;
              pos[vi] = nx;
              pos[vi + 1] = ny;
              pos[vi + 2] = nz;
            }
          }
        };

        for (let iter = 0; iter < iterations; iter++) {
          doPass(lambda);
          doPass(mu);
        }
        return true;
      }

      case 'flatten': {
        // Compute weighted average plane center & normal inside brush
        let cx = 0;
        let cy = 0;
        let cz = 0;
        let pnx = 0;
        let pny = 0;
        let pnz = 0;
        let totalW = 0;

        for (const { groupId, weight } of affected) {
          const v0 = this._weldGroups[groupId][0] * 3;
          cx += pos[v0] * weight;
          cy += pos[v0 + 1] * weight;
          cz += pos[v0 + 2] * weight;
          if (norm) {
            pnx += norm[v0] * weight;
            pny += norm[v0 + 1] * weight;
            pnz += norm[v0 + 2] * weight;
          }
          totalW += weight;
        }
        if (totalW < 1e-6) return false;

        cx /= totalW;
        cy /= totalW;
        cz /= totalW;

        const nLen = Math.hypot(pnx, pny, pnz);
        if (nLen > 1e-5) {
          pnx /= nLen;
          pny /= nLen;
          pnz /= nLen;
        } else {
          pnx = normalLocal.x;
          pny = normalLocal.y;
          pnz = normalLocal.z;
        }

        const factor = strength * 0.55;
        for (const { groupId, weight } of affected) {
          const verts = this._weldGroups[groupId];
          const v0 = verts[0] * 3;
          const vx = pos[v0] - cx;
          const vy = pos[v0 + 1] - cy;
          const vz = pos[v0 + 2] - cz;
          const signedDist = vx * pnx + vy * pny + vz * pnz;
          const move = signedDist * factor * weight;

          const nx = pos[v0] - pnx * move;
          const ny = pos[v0 + 1] - pny * move;
          const nz = pos[v0 + 2] - pnz * move;
          for (let i = 0; i < verts.length; i++) {
            const vi = verts[i] * 3;
            pos[vi] = nx;
            pos[vi + 1] = ny;
            pos[vi + 2] = nz;
          }
        }
        return true;
      }

      case 'pinch': {
        const factor = strength * 0.35;
        for (const { groupId, weight } of affected) {
          const verts = this._weldGroups[groupId];
          const v0 = verts[0] * 3;
          const blend = factor * weight;
          const nx = pos[v0] + (centerLocal.x - pos[v0]) * blend;
          const ny = pos[v0 + 1] + (centerLocal.y - pos[v0 + 1]) * blend;
          const nz = pos[v0 + 2] + (centerLocal.z - pos[v0 + 2]) * blend;
          for (let i = 0; i < verts.length; i++) {
            const vi = verts[i] * 3;
            pos[vi] = nx;
            pos[vi + 1] = ny;
            pos[vi + 2] = nz;
          }
        }
        return true;
      }

      default:
        return false;
    }
  }

  /**
   * Recomputes smooth vertex normals averaged across welded seam groups,
   * keeping sculpted surfaces smooth even along UV/box seams.
   * @param {THREE.BufferGeometry} geo
   */
  _recomputeWeldedNormals(geo) {
    geo.computeVertexNormals();
    const normAttr = geo.attributes.normal;
    if (!normAttr || this._weldGroups.length === 0) return;

    const norm = normAttr.array;
    for (let g = 0; g < this._weldGroups.length; g++) {
      const verts = this._weldGroups[g];
      if (verts.length <= 1) continue;

      let sx = 0;
      let sy = 0;
      let sz = 0;
      for (let i = 0; i < verts.length; i++) {
        const vi = verts[i] * 3;
        sx += norm[vi];
        sy += norm[vi + 1];
        sz += norm[vi + 2];
      }
      const len = Math.hypot(sx, sy, sz);
      if (len > 1e-6) {
        sx /= len;
        sy /= len;
        sz /= len;
        for (let i = 0; i < verts.length; i++) {
          const vi = verts[i] * 3;
          norm[vi] = sx;
          norm[vi + 1] = sy;
          norm[vi + 2] = sz;
        }
      }
    }
    normAttr.needsUpdate = true;
  }

  /**
   * Packs only the vertices that actually changed during a stroke into
   * compact typed arrays for memory-efficient Undo/Redo.
   */
  _buildCompactDelta(geo, beforePos, beforeNorm) {
    const afterPos = geo.attributes.position.array;
    const afterNorm = geo.attributes.normal?.array || null;
    const vCount = geo.attributes.position.count;
    const changed = [];

    for (let i = 0; i < vCount; i++) {
      const o = i * 3;
      const dx = Math.abs(afterPos[o] - beforePos[o]);
      const dy = Math.abs(afterPos[o + 1] - beforePos[o + 1]);
      const dz = Math.abs(afterPos[o + 2] - beforePos[o + 2]);
      if (dx > 1e-7 || dy > 1e-7 || dz > 1e-7) {
        changed.push(i);
      }
    }

    if (changed.length === 0) return null;

    const n = changed.length;
    const indices = new Uint32Array(n);
    const bPos = new Float32Array(n * 3);
    const aPos = new Float32Array(n * 3);
    const hasNorm = Boolean(beforeNorm && afterNorm);
    const bNorm = hasNorm ? new Float32Array(n * 3) : null;
    const aNorm = hasNorm ? new Float32Array(n * 3) : null;

    for (let k = 0; k < n; k++) {
      const vIdx = changed[k];
      indices[k] = vIdx;
      const src = vIdx * 3;
      const dst = k * 3;
      bPos[dst] = beforePos[src];
      bPos[dst + 1] = beforePos[src + 1];
      bPos[dst + 2] = beforePos[src + 2];
      aPos[dst] = afterPos[src];
      aPos[dst + 1] = afterPos[src + 1];
      aPos[dst + 2] = afterPos[src + 2];

      if (hasNorm) {
        bNorm[dst] = beforeNorm[src];
        bNorm[dst + 1] = beforeNorm[src + 1];
        bNorm[dst + 2] = beforeNorm[src + 2];
        aNorm[dst] = afterNorm[src];
        aNorm[dst + 1] = afterNorm[src + 1];
        aNorm[dst + 2] = afterNorm[src + 2];
      }
    }

    return {
      indices,
      beforePositions: bPos,
      afterPositions: aPos,
      beforeNormals: bNorm,
      afterNormals: aNorm
    };
  }
}
