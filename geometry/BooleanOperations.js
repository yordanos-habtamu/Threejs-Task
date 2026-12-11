import * as THREE from 'three';
import {
  Brush,
  Evaluator,
  ADDITION,
  SUBTRACTION,
  INTERSECTION
} from 'three-bvh-csg';

const MIN_DETERMINANT = 1e-10;

/**
 * Computes the effective vertex count of a BufferGeometry accounting for drawRange.
 * three-bvh-csg sets drawRange.count to the active vertex count.
 * @param {THREE.BufferGeometry} geometry
 * @returns {number}
 */
function getEffectiveVertexCount(geometry) {
  const posAttr = geometry?.attributes?.position;
  if (!posAttr || posAttr.count === 0) return 0;

  const drawCount = geometry.drawRange?.count;
  if (drawCount !== undefined && drawCount !== Infinity) {
    return Math.min(drawCount, posAttr.count);
  }
  return posAttr.count;
}

/**
 * Computes the effective triangle count of an indexed or non-indexed BufferGeometry.
 * Used to compare topology counts across indexed primitives and non-indexed CSG outputs.
 * @param {THREE.BufferGeometry} geometry
 * @returns {number}
 */
function getEffectiveTriangleCount(geometry) {
  if (!geometry?.attributes?.position) return 0;

  const drawCount = geometry.drawRange?.count;
  if (drawCount !== undefined && drawCount !== Infinity) {
    const maxCount = geometry.index ? geometry.index.count : geometry.attributes.position.count;
    return Math.floor(Math.min(drawCount, maxCount) / 3);
  }

  const count = geometry.index ? geometry.index.count : geometry.attributes.position.count;
  return Math.floor(count / 3);
}

/**
 * Ensures a cloned geometry has the attributes expected by three-bvh-csg
 * ('position', 'normal', 'uv') and clears stale BVH caches.
 * @param {THREE.BufferGeometry} sourceGeometry
 * @returns {THREE.BufferGeometry}
 */
function prepareClonedGeometry(sourceGeometry) {
  const geo = sourceGeometry.clone();
  geo.boundsTree = null;
  geo.halfEdges = null;
  geo.groupIndices = null;

  const posAttr = geo.attributes.position;
  if (!posAttr) {
    throw new Error('Geometry is missing a position attribute.');
  }

  if (!geo.attributes.normal) {
    geo.computeVertexNormals();
  }

  if (!geo.attributes.uv) {
    const uvs = new Float32Array(posAttr.count * 2);
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }

  return geo;
}

/**
 * Clones a single material or an array of materials and registers them for cleanup.
 * @param {THREE.Material|THREE.Material[]} material
 * @param {Set<THREE.Material>} trackedMaterials
 * @returns {THREE.Material|THREE.Material[]}
 */
function cloneMaterialTracked(material, trackedMaterials) {
  if (Array.isArray(material)) {
    return material.map(m => {
      const cloned = m.clone();
      trackedMaterials.add(cloned);
      return cloned;
    });
  }
  const cloned = material.clone();
  trackedMaterials.add(cloned);
  return cloned;
}

/**
 * Converts a scene THREE.Mesh into a world-space positioned three-bvh-csg Brush.
 * @param {THREE.Mesh} mesh
 * @param {Set<THREE.Material>} trackedMaterials
 * @returns {Brush}
 */
function createBrushFromMesh(mesh, trackedMaterials) {
  mesh.updateWorldMatrix(true, false);
  const det = mesh.matrixWorld.determinant();
  if (!Number.isFinite(det) || Math.abs(det) < MIN_DETERMINANT) {
    throw new Error(`Object "${mesh.name || mesh.userData?.id}" has a degenerate (zero-scale) transform.`);
  }

  const geo = prepareClonedGeometry(mesh.geometry);
  const mat = cloneMaterialTracked(mesh.material, trackedMaterials);

  const brush = new Brush(geo, mat);
  mesh.matrixWorld.decompose(brush.position, brush.quaternion, brush.scale);
  brush.updateMatrixWorld(true);
  return brush;
}

/**
 * Cleans up an intermediate Brush geometry without disposing tracked materials prematurely.
 * @param {Brush} brush
 */
function disposeBrushGeometry(brush) {
  if (!brush) return;
  brush.disposeCacheData?.();
  brush.geometry?.dispose?.();
}

/**
 * Extracts a clean, tightly-packed Three.js BufferGeometry from an evaluated CSG Brush.
 * Returns null if the resulting geometry is empty or invalid.
 *
 * @param {THREE.BufferGeometry} rawGeometry
 * @param {boolean} isMultiMaterial
 * @returns {THREE.BufferGeometry | null}
 */
function finalizeCSGGeometry(rawGeometry, isMultiMaterial) {
  const activeCount = getEffectiveVertexCount(rawGeometry);
  if (activeCount < 3) return null;

  const cleanGeo = new THREE.BufferGeometry();

  for (const attrName of ['position', 'normal', 'uv']) {
    const srcAttr = rawGeometry.attributes[attrName];
    if (!srcAttr) continue;

    const itemSize = srcAttr.itemSize;
    const neededLength = activeCount * itemSize;
    const typedCopy = new Float32Array(neededLength);

    // Copy active range cleanly (also avoids retaining SharedArrayBuffer or oversized capacity)
    typedCopy.set(srcAttr.array.subarray(0, neededLength));
    cleanGeo.setAttribute(
      attrName,
      new THREE.BufferAttribute(typedCopy, itemSize, srcAttr.normalized)
    );
  }

  if (!cleanGeo.attributes.normal) {
    cleanGeo.computeVertexNormals();
  }

  if (isMultiMaterial && Array.isArray(rawGeometry.groups) && rawGeometry.groups.length > 0) {
    for (const grp of rawGeometry.groups) {
      const start = Math.max(0, grp.start);
      const count = Math.min(grp.count, activeCount - start);
      if (count > 0) {
        cleanGeo.addGroup(start, count, grp.materialIndex ?? 0);
      }
    }
  }

  cleanGeo.computeBoundingBox();
  cleanGeo.computeBoundingSphere();

  const box = cleanGeo.boundingBox;
  if (
    !box ||
    box.isEmpty() ||
    !Number.isFinite(box.min.x) ||
    !Number.isFinite(box.max.x)
  ) {
    cleanGeo.dispose();
    return null;
  }

  return cleanGeo;
}

/**
 * Normalizes the final material(s) from an evaluated Brush into independent cloned instances.
 * @param {THREE.Material|THREE.Material[]} brushMaterial
 * @returns {{ material: THREE.Material|THREE.Material[], isMultiMaterial: boolean }}
 */
function finalizeResultMaterial(brushMaterial) {
  if (Array.isArray(brushMaterial)) {
    const valid = brushMaterial.filter(Boolean);
    if (valid.length === 0) {
      return {
        material: new THREE.MeshStandardMaterial({ color: 0xcccccc }),
        isMultiMaterial: false
      };
    }
    if (valid.length === 1) {
      return {
        material: valid[0].clone(),
        isMultiMaterial: false
      };
    }
    return {
      material: valid.map(m => m.clone()),
      isMultiMaterial: true
    };
  }

  return {
    material: brushMaterial ? brushMaterial.clone() : new THREE.MeshStandardMaterial({ color: 0xcccccc }),
    isMultiMaterial: false
  };
}

/**
 * Checks whether two world-space Brushes have overlapping bounding boxes
 * and/or intersecting triangle surfaces.
 * @param {Brush} brushA
 * @param {Brush} brushB
 * @returns {{ boxesOverlap: boolean, surfacesIntersect: boolean }}
 */
function checkBrushOverlap(brushA, brushB) {
  brushA.updateMatrixWorld(true);
  brushB.updateMatrixWorld(true);

  const boxA = new THREE.Box3().setFromObject(brushA);
  const boxB = new THREE.Box3().setFromObject(brushB);

  if (!boxA.intersectsBox(boxB)) {
    return { boxesOverlap: false, surfacesIntersect: false };
  }

  brushA.prepareGeometry();
  brushB.prepareGeometry();

  const bToA = new THREE.Matrix4()
    .copy(brushA.matrixWorld)
    .invert()
    .multiply(brushB.matrixWorld);

  const surfacesIntersect = brushA.geometry.boundsTree.intersectsGeometry(
    brushB.geometry,
    bToA
  );

  return { boxesOverlap: true, surfacesIntersect };
}

/**
 * Validates and resolves an array of unique object IDs into ObjectManager records.
 * @param {import('../core/ObjectManager.js').ObjectManager} objectManager
 * @param {string[]} objectIds
 * @param {number} minCount
 * @returns {{ valid: boolean, records?: Array<object>, ids?: string[], error?: string }}
 */
function resolveObjectRecords(objectManager, objectIds, minCount) {
  if (!Array.isArray(objectIds)) {
    return { valid: false, error: 'Invalid selection list.' };
  }

  const uniqueIds = [];
  const records = [];
  for (const id of objectIds) {
    if (!id || uniqueIds.includes(id)) continue;
    const record = objectManager.getById(id);
    if (!record || !record.mesh || !record.mesh.isMesh) {
      return { valid: false, error: `Object "${record?.name || id}" is not a mesh or was not found.` };
    }
    if (getEffectiveVertexCount(record.mesh.geometry) < 3) {
      return { valid: false, error: `Object "${record.name}" does not have valid geometry.` };
    }
    uniqueIds.push(id);
    records.push(record);
  }

  if (records.length < minCount) {
    return {
      valid: false,
      error: `Select at least ${minCount} objects to perform this operation.`
    };
  }

  return { valid: true, records, ids: uniqueIds };
}

/**
 * Disposes all tracked temporary materials created during CSG evaluation.
 * @param {Set<THREE.Material>} trackedMaterials
 */
function disposeTrackedMaterials(trackedMaterials) {
  for (const mat of trackedMaterials) {
    mat?.dispose?.();
  }
  trackedMaterials.clear();
}

/**
 * Performs a Boolean Union (A ∪ B ∪ ...) on two or more scene objects.
 * Removes original objects only after the combined mesh is successfully built.
 *
 * @param {import('../core/ObjectManager.js').ObjectManager} objectManager
 * @param {string[]} objectIds
 * @returns {{ success: boolean, operation: string, resultId?: string, removedIds?: string[], object?: object, message?: string, error?: string }}
 */
export function mergeObjects(objectManager, objectIds, options = {}) {
  const { deferDisposal = false } = options;
  const resolved = resolveObjectRecords(objectManager, objectIds, 2);
  if (!resolved.valid) {
    return { success: false, operation: 'union', error: resolved.error };
  }

  const { records, ids } = resolved;
  const evaluator = new Evaluator();
  evaluator.useGroups = true;
  evaluator.consolidateGroups = true;

  const trackedMaterials = new Set();
  const brushesToDispose = [];
  let anyOverlap = false;

  try {
    let currentBrush = createBrushFromMesh(records[0].mesh, trackedMaterials);
    brushesToDispose.push(currentBrush);

    for (let i = 1; i < records.length; i++) {
      const nextBrush = createBrushFromMesh(records[i].mesh, trackedMaterials);
      brushesToDispose.push(nextBrush);

      const overlap = checkBrushOverlap(currentBrush, nextBrush);
      if (overlap.boxesOverlap) {
        anyOverlap = true;
      }

      const resultBrush = evaluator.evaluate(currentBrush, nextBrush, ADDITION);
      resultBrush.updateMatrixWorld(true);
      brushesToDispose.push(resultBrush);

      currentBrush = resultBrush;
    }

    const { material, isMultiMaterial } = finalizeResultMaterial(currentBrush.material);
    const finalGeo = finalizeCSGGeometry(currentBrush.geometry, isMultiMaterial);

    if (!finalGeo) {
      if (Array.isArray(material)) material.forEach(m => m.dispose());
      else material.dispose();
      return {
        success: false,
        operation: 'union',
        error: 'Boolean Union failed: Resulting geometry is empty.'
      };
    }

    // Center the resulting world-space geometry around its bounding-box center
    // so TransformControls attaches cleanly to the merged object's center.
    const center = new THREE.Vector3();
    finalGeo.boundingBox.getCenter(center);
    finalGeo.translate(-center.x, -center.y, -center.z);
    finalGeo.computeBoundingBox();
    finalGeo.computeBoundingSphere();

    const created = objectManager.createObject('boolean-union', {
      geometry: finalGeo,
      material,
      position: center
    });

    // Only remove originals AFTER the new mesh is safely created and added
    const removedSubtrees = [];
    for (const id of ids) {
      if (deferDisposal) {
        const detached = objectManager.detachSubtree(id);
        if (detached) removedSubtrees.push(detached);
      } else {
        objectManager.deleteObject(id, { dispose: true, force: true });
      }
    }

    const overlapNote = anyOverlap
      ? ''
      : ' (objects did not intersect; combined into a single mesh)';

    return {
      success: true,
      operation: 'union',
      resultId: created.id,
      removedIds: ids,
      removedSubtrees,
      object: objectManager.serializeRecord(created),
      message: `Union created "${created.name}" from ${records.length} objects${overlapNote}.`
    };
  } catch (err) {
    return {
      success: false,
      operation: 'union',
      error: `Boolean Union failed: ${err.message || 'Unknown geometry error.'}`
    };
  } finally {
    brushesToDispose.forEach(disposeBrushGeometry);
    disposeTrackedMaterials(trackedMaterials);
  }
}

/**
 * Performs a Boolean Subtraction (Target - Cutter1 - Cutter2 - ...).
 * Keeps the target object (preserving its ID and transform) and removes cutters
 * only after successful computation.
 *
 * @param {import('../core/ObjectManager.js').ObjectManager} objectManager
 * @param {string} targetId
 * @param {string[]} cutterIds
 * @returns {{ success: boolean, operation: string, resultId?: string, removedIds?: string[], object?: object, message?: string, error?: string }}
 */
export function subtractObjects(objectManager, targetId, cutterIds, options = {}) {
  const { deferDisposal = false } = options;
  if (!targetId || !objectManager.has(targetId)) {
    return {
      success: false,
      operation: 'subtract',
      error: 'Select a valid target object first.'
    };
  }

  const targetRecord = objectManager.getById(targetId);
  if (!targetRecord.mesh || !targetRecord.mesh.isMesh) {
    return {
      success: false,
      operation: 'subtract',
      error: `Target "${targetRecord.name}" is not a mesh.`
    };
  }
  if (getEffectiveVertexCount(targetRecord.mesh.geometry) < 3) {
    return {
      success: false,
      operation: 'subtract',
      error: `Target object "${targetRecord.name}" does not have valid geometry.`
    };
  }

  const uniqueCutterIds = [];
  const cutterRecords = [];
  for (const cid of cutterIds || []) {
    if (!cid || cid === targetId || uniqueCutterIds.includes(cid)) continue;
    const rec = objectManager.getById(cid);
    if (!rec || !rec.mesh || !rec.mesh.isMesh) {
      return {
        success: false,
        operation: 'subtract',
        error: `Cutter "${rec?.name || cid}" is not a mesh or was not found.`
      };
    }
    if (getEffectiveVertexCount(rec.mesh.geometry) < 3) {
      return {
        success: false,
        operation: 'subtract',
        error: `Cutter "${rec.name}" does not have valid geometry.`
      };
    }
    uniqueCutterIds.push(cid);
    cutterRecords.push(rec);
  }

  if (cutterRecords.length === 0) {
    return {
      success: false,
      operation: 'subtract',
      error: 'Select at least 2 objects (first = target, others = cutters) to subtract.'
    };
  }

  const evaluator = new Evaluator();
  evaluator.useGroups = true;
  evaluator.consolidateGroups = true;

  const trackedMaterials = new Set();
  const brushesToDispose = [];

  try {
    targetRecord.mesh.updateWorldMatrix(true, false);
    const targetDet = targetRecord.mesh.matrixWorld.determinant();
    if (!Number.isFinite(targetDet) || Math.abs(targetDet) < MIN_DETERMINANT) {
      return {
        success: false,
        operation: 'subtract',
        error: `Target "${targetRecord.name}" has a degenerate (zero-scale) transform.`
      };
    }

    let currentBrush = createBrushFromMesh(targetRecord.mesh, trackedMaterials);
    brushesToDispose.push(currentBrush);

    let anyCutterApplied = false;

    for (const cutterRec of cutterRecords) {
      const cutterBrush = createBrushFromMesh(cutterRec.mesh, trackedMaterials);
      brushesToDispose.push(cutterBrush);

      const { boxesOverlap, surfacesIntersect } = checkBrushOverlap(currentBrush, cutterBrush);
      if (!boxesOverlap) {
        continue;
      }

      const prevTriCount = getEffectiveTriangleCount(currentBrush.geometry);
      const resultBrush = evaluator.evaluate(currentBrush, cutterBrush, SUBTRACTION);
      resultBrush.updateMatrixWorld(true);
      brushesToDispose.push(resultBrush);

      const nextVertCount = getEffectiveVertexCount(resultBrush.geometry);
      if (nextVertCount < 3) {
        return {
          success: false,
          operation: 'subtract',
          error: 'Boolean Subtraction failed: Cutter removed the entire target object.'
        };
      }

      const nextTriCount = getEffectiveTriangleCount(resultBrush.geometry);
      // If surfaces intersected OR cutter carved an interior cavity (triangle count changed),
      // the subtraction genuinely modified the target geometry.
      if (surfacesIntersect || nextTriCount !== prevTriCount) {
        anyCutterApplied = true;
        currentBrush = resultBrush;
      }
    }

    if (!anyCutterApplied) {
      return {
        success: false,
        operation: 'subtract',
        error: 'Boolean Subtraction failed: Cutter object(s) do not intersect the target object.'
      };
    }

    const { material, isMultiMaterial } = finalizeResultMaterial(currentBrush.material);
    const finalGeo = finalizeCSGGeometry(currentBrush.geometry, isMultiMaterial);

    if (!finalGeo) {
      if (Array.isArray(material)) material.forEach(m => m.dispose());
      else material.dispose();
      return {
        success: false,
        operation: 'subtract',
        error: 'Boolean Subtraction failed: Resulting geometry is empty.'
      };
    }

    // Transform world-space CSG result back into the target's local coordinate frame
    // so the target object retains its exact position, rotation, scale, and identity.
    const invTargetMatrix = new THREE.Matrix4()
      .copy(targetRecord.mesh.matrixWorld)
      .invert();
    finalGeo.applyMatrix4(invTargetMatrix);
    finalGeo.computeBoundingBox();
    finalGeo.computeBoundingSphere();

    const previousTargetState = {
      geometry: targetRecord.mesh.geometry,
      material: targetRecord.mesh.material,
      type: targetRecord.type
    };

    const updateRes = objectManager.replaceObjectGeometry(
      targetId,
      {
        geometry: finalGeo,
        material,
        type: 'boolean-subtract'
      },
      !deferDisposal
    );

    if (!updateRes.success) {
      finalGeo.dispose();
      if (Array.isArray(material)) material.forEach(m => m.dispose());
      else material.dispose();
      return {
        success: false,
        operation: 'subtract',
        error: updateRes.error
      };
    }

    // Remove cutter objects only after target update succeeds
    const removedSubtrees = [];
    for (const cid of uniqueCutterIds) {
      if (deferDisposal) {
        const detached = objectManager.detachSubtree(cid);
        if (detached) removedSubtrees.push(detached);
      } else {
        objectManager.deleteObject(cid, { dispose: true, force: true });
      }
    }

    return {
      success: true,
      operation: 'subtract',
      resultId: targetId,
      removedIds: uniqueCutterIds,
      removedSubtrees,
      previousTargetState,
      object: updateRes.object,
      message: `Subtracted ${cutterRecords.length} cutter(s) from "${targetRecord.name}".`
    };
  } catch (err) {
    return {
      success: false,
      operation: 'subtract',
      error: `Boolean Subtraction failed: ${err.message || 'Unknown geometry error.'}`
    };
  } finally {
    brushesToDispose.forEach(disposeBrushGeometry);
    disposeTrackedMaterials(trackedMaterials);
  }
}

/**
 * Performs a Boolean Intersection (A ∩ B ∩ ...) keeping only overlapping volume.
 * Handles empty/non-intersecting volumes gracefully without modifying the scene.
 *
 * @param {import('../core/ObjectManager.js').ObjectManager} objectManager
 * @param {string[]} objectIds
 * @returns {{ success: boolean, operation: string, resultId?: string, removedIds?: string[], object?: object, message?: string, error?: string }}
 */
export function intersectObjects(objectManager, objectIds, options = {}) {
  const { deferDisposal = false } = options;
  const resolved = resolveObjectRecords(objectManager, objectIds, 2);
  if (!resolved.valid) {
    return { success: false, operation: 'intersect', error: resolved.error };
  }

  const { records, ids } = resolved;
  const evaluator = new Evaluator();
  evaluator.useGroups = true;
  evaluator.consolidateGroups = true;

  const trackedMaterials = new Set();
  const brushesToDispose = [];

  try {
    let currentBrush = createBrushFromMesh(records[0].mesh, trackedMaterials);
    brushesToDispose.push(currentBrush);

    for (let i = 1; i < records.length; i++) {
      const nextBrush = createBrushFromMesh(records[i].mesh, trackedMaterials);
      brushesToDispose.push(nextBrush);

      const { boxesOverlap } = checkBrushOverlap(currentBrush, nextBrush);
      if (!boxesOverlap) {
        return {
          success: false,
          operation: 'intersect',
          error: 'Boolean Intersection failed: Selected objects do not overlap.'
        };
      }

      const resultBrush = evaluator.evaluate(currentBrush, nextBrush, INTERSECTION);
      resultBrush.updateMatrixWorld(true);
      brushesToDispose.push(resultBrush);

      if (getEffectiveVertexCount(resultBrush.geometry) < 3) {
        return {
          success: false,
          operation: 'intersect',
          error: 'Boolean Intersection failed: Selected objects have no overlapping volume.'
        };
      }

      currentBrush = resultBrush;
    }

    const { material, isMultiMaterial } = finalizeResultMaterial(currentBrush.material);
    const finalGeo = finalizeCSGGeometry(currentBrush.geometry, isMultiMaterial);

    if (!finalGeo) {
      if (Array.isArray(material)) material.forEach(m => m.dispose());
      else material.dispose();
      return {
        success: false,
        operation: 'intersect',
        error: 'Boolean Intersection failed: No overlapping volume found.'
      };
    }

    // Center world-space intersection mesh at its bounding-box center
    const center = new THREE.Vector3();
    finalGeo.boundingBox.getCenter(center);
    finalGeo.translate(-center.x, -center.y, -center.z);
    finalGeo.computeBoundingBox();
    finalGeo.computeBoundingSphere();

    const created = objectManager.createObject('boolean-intersect', {
      geometry: finalGeo,
      material,
      position: center
    });

    const removedSubtrees = [];
    for (const id of ids) {
      if (deferDisposal) {
        const detached = objectManager.detachSubtree(id);
        if (detached) removedSubtrees.push(detached);
      } else {
        objectManager.deleteObject(id, { dispose: true, force: true });
      }
    }

    return {
      success: true,
      operation: 'intersect',
      resultId: created.id,
      removedIds: ids,
      removedSubtrees,
      object: objectManager.serializeRecord(created),
      message: `Intersection created "${created.name}" from ${records.length} objects.`
    };
  } catch (err) {
    return {
      success: false,
      operation: 'intersect',
      error: `Boolean Intersection failed: ${err.message || 'Unknown geometry error.'}`
    };
  } finally {
    brushesToDispose.forEach(disposeBrushGeometry);
    disposeTrackedMaterials(trackedMaterials);
  }
}
