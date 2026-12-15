import * as THREE from 'three';

/**
 * Maximum allowed triangles after a single subdivision step to prevent
 * accidental browser out-of-memory freezes on repeated clicks.
 */
export const MAX_SUBDIVIDE_TRIANGLES = 120000;

/**
 * Threshold below which a mesh is considered low-density for vertex sculpting.
 */
export const LOW_DENSITY_TRIANGLE_THRESHOLD = 300;

/**
 * Converts a Three.js primitive BufferGeometry subclass (BoxGeometry,
 * SphereGeometry, CylinderGeometry, etc.) into a plain THREE.BufferGeometry
 * containing explicit position, normal, uv, index, and groups data.
 *
 * Why this is critical:
 * Three.js primitive subclasses override `toJSON()` to export only constructor
 * parameters (width, height, radius, etc.) and discard modified vertex arrays.
 * Converting to a plain `THREE.BufferGeometry` ensures sculpted and subdivided
 * vertex data is serialized and reloaded faithfully.
 *
 * @param {THREE.BufferGeometry} sourceGeometry
 * @returns {{ geometry: THREE.BufferGeometry, converted: boolean }}
 */
export function ensureEditableBufferGeometry(sourceGeometry) {
  if (!sourceGeometry) {
    throw new Error('Cannot prepare editable geometry: geometry is missing.');
  }

  const isPlain = sourceGeometry.constructor === THREE.BufferGeometry;
  if (isPlain) {
    if (!sourceGeometry.attributes.normal) {
      sourceGeometry.computeVertexNormals();
    }
    return { geometry: sourceGeometry, converted: false };
  }

  const plain = new THREE.BufferGeometry();

  // Copy all attributes (position, normal, uv, etc.)
  for (const [name, attr] of Object.entries(sourceGeometry.attributes)) {
    plain.setAttribute(name, attr.clone());
  }

  if (sourceGeometry.index) {
    plain.setIndex(sourceGeometry.index.clone());
  }

  if (Array.isArray(sourceGeometry.groups) && sourceGeometry.groups.length > 0) {
    for (const g of sourceGeometry.groups) {
      plain.addGroup(g.start, g.count, g.materialIndex);
    }
  }

  if (!plain.attributes.normal) {
    plain.computeVertexNormals();
  }

  plain.computeBoundingBox();
  plain.computeBoundingSphere();

  return { geometry: plain, converted: true };
}

/**
 * Computes geometry density metrics for UI display and low-density warnings.
 *
 * @param {THREE.BufferGeometry | null} geometry
 * @returns {{ vertexCount: number, triangleCount: number, polygonCount: number, isLowDensity: boolean }}
 */
export function getMeshStats(geometry) {
  if (!geometry?.attributes?.position) {
    return {
      vertexCount: 0,
      triangleCount: 0,
      polygonCount: 0,
      isLowDensity: true
    };
  }

  const posAttr = geometry.attributes.position;
  const vertexCount = posAttr.count;

  const indexCount = geometry.index ? geometry.index.count : vertexCount;
  const drawCount = geometry.drawRange?.count;
  const effectiveCount =
    drawCount !== undefined && drawCount !== Infinity
      ? Math.min(drawCount, indexCount)
      : indexCount;

  const triangleCount = Math.floor(effectiveCount / 3);
  // Three.js BufferGeometry is triangle-based, so polygons === triangles
  const polygonCount = triangleCount;

  return {
    vertexCount,
    triangleCount,
    polygonCount,
    isLowDensity: triangleCount < LOW_DENSITY_TRIANGLE_THRESHOLD
  };
}

/**
 * Performs 1-to-4 midpoint triangle subdivision on a BufferGeometry.
 *
 * Every triangle (a, b, c) is split into 4 sub-triangles by inserting midpoints
 * on edges (a,b), (b,c), and (c,a). Shared edges reuse the same midpoint vertex
 * index via an edge map, preserving watertightness, UVs, and multi-material groups.
 *
 * Always returns a plain `THREE.BufferGeometry` so JSON serialization preserves
 * all vertex buffers.
 *
 * @param {THREE.BufferGeometry} sourceGeometry
 * @param {{ maxTriangles?: number }} [options]
 * @returns {{ success: boolean, geometry?: THREE.BufferGeometry, beforeStats?: object, afterStats?: object, error?: string }}
 */
export function subdivideGeometry(sourceGeometry, options = {}) {
  const maxTriangles = options.maxTriangles ?? MAX_SUBDIVIDE_TRIANGLES;

  if (!sourceGeometry?.attributes?.position) {
    return { success: false, error: 'Selected mesh has no valid geometry.' };
  }

  const beforeStats = getMeshStats(sourceGeometry);
  if (beforeStats.triangleCount === 0) {
    return { success: false, error: 'Selected mesh has no triangles to subdivide.' };
  }

  const projectedTriangles = beforeStats.triangleCount * 4;
  if (projectedTriangles > maxTriangles) {
    return {
      success: false,
      error: `Subdivision aborted: ${projectedTriangles.toLocaleString()} triangles exceeds the safety limit (${maxTriangles.toLocaleString()}).`
    };
  }

  const posAttr = sourceGeometry.attributes.position;
  const uvAttr = sourceGeometry.attributes.uv || null;
  const srcIndex = sourceGeometry.index;

  const srcVertexCount = posAttr.count;
  const srcTriCount = beforeStats.triangleCount;

  // Dynamic arrays for output vertices (initial copy of source vertices + new edge midpoints)
  const outPositions = [];
  const outUVs = uvAttr ? [] : null;

  for (let i = 0; i < srcVertexCount; i++) {
    outPositions.push(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i));
    if (outUVs) {
      outUVs.push(uvAttr.getX(i), uvAttr.getY(i));
    }
  }

  const edgeMidpointMap = new Map();
  let nextVertexIndex = srcVertexCount;

  /**
   * Returns (or creates) the midpoint vertex index for undirected edge (i0, i1).
   */
  const getEdgeMidpoint = (i0, i1) => {
    const lo = i0 < i1 ? i0 : i1;
    const hi = i0 < i1 ? i1 : i0;
    const key = `${lo}_${hi}`;
    const existing = edgeMidpointMap.get(key);
    if (existing !== undefined) return existing;

    const p0 = lo * 3;
    const p1 = hi * 3;
    outPositions.push(
      (outPositions[p0] + outPositions[p1]) * 0.5,
      (outPositions[p0 + 1] + outPositions[p1 + 1]) * 0.5,
      (outPositions[p0 + 2] + outPositions[p1 + 2]) * 0.5
    );

    if (outUVs) {
      const u0 = lo * 2;
      const u1 = hi * 2;
      outUVs.push(
        (outUVs[u0] + outUVs[u1]) * 0.5,
        (outUVs[u0 + 1] + outUVs[u1 + 1]) * 0.5
      );
    }

    const idx = nextVertexIndex++;
    edgeMidpointMap.set(key, idx);
    return idx;
  };

  const outIndices = new Uint32Array(srcTriCount * 12);
  let writeOffset = 0;

  for (let t = 0; t < srcTriCount; t++) {
    const base = t * 3;
    const a = srcIndex ? srcIndex.getX(base) : base;
    const b = srcIndex ? srcIndex.getX(base + 1) : base + 1;
    const c = srcIndex ? srcIndex.getX(base + 2) : base + 2;

    const ab = getEdgeMidpoint(a, b);
    const bc = getEdgeMidpoint(b, c);
    const ca = getEdgeMidpoint(c, a);

    // 4 sub-triangles preserving CCW winding order
    outIndices[writeOffset++] = a;
    outIndices[writeOffset++] = ab;
    outIndices[writeOffset++] = ca;

    outIndices[writeOffset++] = ab;
    outIndices[writeOffset++] = b;
    outIndices[writeOffset++] = bc;

    outIndices[writeOffset++] = ca;
    outIndices[writeOffset++] = bc;
    outIndices[writeOffset++] = c;

    outIndices[writeOffset++] = ab;
    outIndices[writeOffset++] = bc;
    outIndices[writeOffset++] = ca;
  }

  const nextGeo = new THREE.BufferGeometry();
  nextGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array(outPositions), 3)
  );

  if (outUVs) {
    nextGeo.setAttribute(
      'uv',
      new THREE.BufferAttribute(new Float32Array(outUVs), 2)
    );
  }

  // Use Uint16Array when vertex count fits for smaller GPU footprint
  if (nextVertexIndex < 65535) {
    nextGeo.setIndex(new THREE.BufferAttribute(new Uint16Array(outIndices), 1));
  } else {
    nextGeo.setIndex(new THREE.BufferAttribute(outIndices, 1));
  }

  // Preserve multi-material groups (each original index range expands 4x)
  if (Array.isArray(sourceGeometry.groups) && sourceGeometry.groups.length > 0) {
    for (const g of sourceGeometry.groups) {
      nextGeo.addGroup(g.start * 4, g.count * 4, g.materialIndex);
    }
  }

  nextGeo.computeVertexNormals();
  nextGeo.computeBoundingBox();
  nextGeo.computeBoundingSphere();

  // Ensure stale BVH / CSG caches are cleared
  nextGeo.boundsTree = null;
  nextGeo.halfEdges = null;
  nextGeo.groupIndices = null;

  const afterStats = getMeshStats(nextGeo);
  return {
    success: true,
    geometry: nextGeo,
    beforeStats,
    afterStats
  };
}
