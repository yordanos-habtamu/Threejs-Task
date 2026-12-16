import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const PARAMETRIC_TYPES = new Set([
  'box',
  'sphere',
  'cylinder',
  'cone',
  'pyramid',
  'torus',
  'icosahedron',
  'capsule',
  'torusKnot',
]);

async function sha256Hex(uint8: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', uint8.buffer as ArrayBuffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function exportGeometryToGLB(geometry: THREE.BufferGeometry): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const exporter = new GLTFExporter();
    const tempMesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({ color: 0xffffff })
    );
    exporter.parse(
      tempMesh,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(new Uint8Array(result));
        } else {
          const encoded = new TextEncoder().encode(JSON.stringify(result));
          resolve(encoded);
        }
      },
      (err) => reject(err),
      { binary: true }
    );
  });
}

function loadGeometryFromGLB(arrayBuffer: ArrayBuffer): Promise<THREE.BufferGeometry> {
  return new Promise((resolve, reject) => {
    const loader = new GLTFLoader();
    loader.parse(
      arrayBuffer,
      '',
      (gltf) => {
        let found: THREE.BufferGeometry | null = null;
        gltf.scene.traverse((child) => {
          if (!found && (child as THREE.Mesh).isMesh) {
            found = (child as THREE.Mesh).geometry.clone();
          }
        });
        if (found) {
          resolve(found);
        } else {
          reject(new Error('No mesh geometry found in GLB blob.'));
        }
      },
      (err) => reject(err)
    );
  });
}

function serializeMaterialBasic(mat: THREE.Material | THREE.Material[] | undefined) {
  const one = (m: THREE.Material) => {
    const std = m as THREE.MeshStandardMaterial;
    return {
      type: m.type || 'MeshStandardMaterial',
      color: std.color ? `#${std.color.getHexString()}` : '#d4d4d8',
      roughness: std.roughness !== undefined ? Number(std.roughness) : 0.45,
      metalness: std.metalness !== undefined ? Number(std.metalness) : 0.08,
      opacity: std.opacity !== undefined ? Number(std.opacity) : 1,
      transparent: Boolean(std.transparent),
      emissive: std.emissive ? `#${std.emissive.getHexString()}` : '#000000',
      emissiveIntensity: std.emissiveIntensity !== undefined ? Number(std.emissiveIntensity) : 0,
      wireframe: Boolean(std.wireframe),
      shaderPreset: m.userData?.shaderPreset || null,
    };
  };
  if (!mat) return one(new THREE.MeshStandardMaterial());
  return Array.isArray(mat) ? mat.map(one) : one(mat);
}

function isCustomBufferGeometry(mesh: THREE.Object3D, type: string): boolean {
  const m = mesh as THREE.Mesh;
  if (!m.isMesh || !m.geometry) return false;
  if (!PARAMETRIC_TYPES.has(type)) return true;
  // Sculpted, subdivided, or CSG-modified geometries become plain BufferGeometry
  return m.geometry.type === 'BufferGeometry';
}

export interface HybridSerializationResult {
  manifest: {
    schemaVersion: 2;
    objects: Array<Record<string, unknown>>;
    lighting: unknown;
  };
  blobs: Map<string, Uint8Array>;
  blobHashes: string[];
  objectCount: number;
}

/**
 * Hybrid Scene Serializer:
 * - Unmodified primitives & groups serialize as tiny parametric JSON (0 bytes of blob storage).
 * - Sculpted / CSG Boolean meshes export as compact binary GLB blobs addressed by SHA-256.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function serializeSceneHybrid(editor: any): Promise<HybridSerializationResult> {
  const om = editor.objectManager;
  const records = om.listObjects();
  const blobs = new Map<string, Uint8Array>();
  const objects: Array<Record<string, unknown>> = [];

  for (const rec of records) {
    const obj = om.getById(rec.id)?.mesh as THREE.Object3D | undefined;
    if (!obj) continue;

    const parentId =
      obj.parent && obj.parent !== om.group ? obj.parent.userData?.id || null : null;

    const entry: Record<string, unknown> = {
      id: rec.id,
      name: rec.name,
      type: rec.type,
      parentId,
      visible: obj.visible,
      locked: Boolean(obj.userData?.locked),
      position: [obj.position.x, obj.position.y, obj.position.z],
      rotation: [obj.rotation.x, obj.rotation.y, obj.rotation.z],
      scale: [obj.scale.x, obj.scale.y, obj.scale.z],
      material: (obj as THREE.Mesh).isMesh
        ? serializeMaterialBasic((obj as THREE.Mesh).material)
        : null,
    };

    if (isCustomBufferGeometry(obj, rec.type)) {
      const glbBytes = await exportGeometryToGLB((obj as THREE.Mesh).geometry);
      const hash = await sha256Hex(glbBytes);
      blobs.set(hash, glbBytes);
      entry.geometryBlobHash = hash;
    }

    objects.push(entry);
  }

  return {
    manifest: {
      schemaVersion: 2,
      objects,
      lighting: editor.lightingManager ? editor.lightingManager.serialize() : null,
    },
    blobs,
    blobHashes: Array.from(blobs.keys()),
    objectCount: objects.length,
  };
}

/**
 * Deserializes a hybrid schemaVersion=2 manifest (or falls back to legacy Three.js JSON).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function deserializeSceneHybrid(editor: any, manifest: any): Promise<void> {
  if (!manifest) return;

  // Legacy Three.js Object3D.toJSON() fallback
  if (manifest.schemaVersion !== 2) {
    editor.loadSceneJSON(manifest);
    return;
  }

  if (editor.sculptManager?.isActive()) {
    editor.exitSculptMode();
  }
  editor.gizmo.detach();
  editor.selectionManager.clear();
  editor.lightingManager.setSelectedLightId(null);

  // Clear existing scene objects cleanly
  const existing = editor.objectManager.listObjects();
  for (const item of existing) {
    if (editor.objectManager.has(item.id)) {
      editor.objectManager.deleteObject(item.id);
    }
  }

  const items: Array<Record<string, unknown>> = Array.isArray(manifest.objects)
    ? manifest.objects
    : [];

  // Pre-fetch all required unique GLB blobs in parallel
  const neededHashes = Array.from(
    new Set(
      items
        .map((it) => it.geometryBlobHash)
        .filter((h): h is string => typeof h === 'string' && h.length === 64)
    )
  );

  const geometryCache = new Map<string, THREE.BufferGeometry>();
  await Promise.all(
    neededHashes.map(async (hash) => {
      const resp = await fetch(`/api/blobs/${hash}`);
      if (!resp.ok) throw new Error(`Failed to load geometry blob ${hash.slice(0, 8)}`);
      const buf = await resp.arrayBuffer();
      const geo = await loadGeometryFromGLB(buf);
      geometryCache.set(hash, geo);
    })
  );

  // Pass 1: Create all objects & groups
  for (const item of items) {
    const id = String(item.id || crypto.randomUUID());
    const name = String(item.name || 'Object');
    const type = String(item.type || 'box');
    const pos = Array.isArray(item.position) ? item.position : [0, 1, 0];
    const rot = Array.isArray(item.rotation) ? item.rotation : [0, 0, 0];
    const scl = Array.isArray(item.scale) ? item.scale : [1, 1, 1];

    if (type === 'group') {
      const rec = editor.objectManager.createGroup({ id, name });
      rec.mesh.position.set(Number(pos[0]), Number(pos[1]), Number(pos[2]));
      rec.mesh.rotation.set(Number(rot[0]), Number(rot[1]), Number(rot[2]));
      rec.mesh.scale.set(Number(scl[0]), Number(scl[1]), Number(scl[2]));
      rec.mesh.visible = item.visible !== false;
      rec.mesh.userData.locked = Boolean(item.locked);
      continue;
    }

    const matData = (Array.isArray(item.material) ? item.material[0] : item.material) as
      | Record<string, unknown>
      | null;

    const customGeo =
      typeof item.geometryBlobHash === 'string'
        ? geometryCache.get(item.geometryBlobHash)?.clone()
        : null;

    const rec = editor.objectManager.createObject({
      id,
      name,
      type: PARAMETRIC_TYPES.has(type) ? type : 'box',
      color: typeof matData?.color === 'string' ? matData.color : '#d4d4d8',
      position: { x: Number(pos[0]), y: Number(pos[1]), z: Number(pos[2]) },
      rotation: { x: Number(rot[0]), y: Number(rot[1]), z: Number(rot[2]) },
      scale: { x: Number(scl[0]), y: Number(scl[1]), z: Number(scl[2]) },
    });

    if (customGeo) {
      editor.objectManager.replaceObjectGeometry(rec.id, customGeo, {
        preserveCenter: false,
      });
      rec.type = type;
      rec.mesh.userData.type = type;
    }

    if (matData && rec.mesh.material) {
      const m = rec.mesh.material as THREE.MeshStandardMaterial;
      if (typeof matData.roughness === 'number') m.roughness = matData.roughness;
      if (typeof matData.metalness === 'number') m.metalness = matData.metalness;
      if (typeof matData.opacity === 'number') m.opacity = matData.opacity;
      if (typeof matData.transparent === 'boolean') m.transparent = matData.transparent;
      if (typeof matData.wireframe === 'boolean') m.wireframe = matData.wireframe;
      if (typeof matData.emissive === 'string' && m.emissive) {
        m.emissive.set(matData.emissive);
      }
      if (typeof matData.emissiveIntensity === 'number') {
        m.emissiveIntensity = matData.emissiveIntensity;
      }
      m.needsUpdate = true;
    }

    rec.mesh.visible = item.visible !== false;
    rec.mesh.userData.locked = Boolean(item.locked);
  }

  // Pass 2: Restore parent-child hierarchy
  for (const item of items) {
    if (typeof item.parentId === 'string' && item.parentId) {
      try {
        editor.objectManager.reparentObject(String(item.id), item.parentId);
      } catch {
        // Ignore orphaned parent
      }
    }
  }

  editor.materialManager.hydrateGroupMaterials(editor.objects);

  if (manifest.lighting && editor.lightingManager) {
    await editor.lightingManager.deserialize(manifest.lighting);
  }

  editor.historyManager.clear();
  editor._syncUI();
}
