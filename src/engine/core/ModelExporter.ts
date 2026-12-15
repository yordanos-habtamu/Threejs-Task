import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';

export interface SceneMeshStats {
  triangles: number;
  vertices: number;
  objectCount: number;
}

export function computeSceneMeshStats(root: THREE.Object3D): SceneMeshStats {
  let triangles = 0;
  let vertices = 0;
  let objectCount = 0;

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      objectCount += 1;
      const pos = mesh.geometry.attributes?.position;
      if (pos) {
        vertices += pos.count;
        if (mesh.geometry.index) {
          triangles += Math.floor(mesh.geometry.index.count / 3);
        } else {
          triangles += Math.floor(pos.count / 3);
        }
      }
    }
  });

  return { triangles, vertices, objectCount };
}

export function exportGroupToGLB(group: THREE.Object3D): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const exporter = new GLTFExporter();
    exporter.parse(
      group,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(new Uint8Array(result));
        } else {
          resolve(new TextEncoder().encode(JSON.stringify(result)));
        }
      },
      (err) => reject(err),
      { binary: true }
    );
  });
}

export function triggerFileDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadSceneAs(
  group: THREE.Object3D,
  format: 'glb' | 'obj' | 'stl',
  baseName = 'model'
) {
  const slug =
    baseName
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'model';

  if (format === 'glb') {
    const bytes = await exportGroupToGLB(group);
    triggerFileDownload(
      new Blob([bytes.buffer as ArrayBuffer], { type: 'model/gltf-binary' }),
      `${slug}.glb`
    );
    return;
  }

  if (format === 'obj') {
    const exporter = new OBJExporter();
    const text = exporter.parse(group);
    triggerFileDownload(new Blob([text], { type: 'text/plain;charset=utf-8' }), `${slug}.obj`);
    return;
  }

  if (format === 'stl') {
    const exporter = new STLExporter();
    const result = exporter.parse(group, { binary: true });
    const blob =
      result instanceof DataView
        ? new Blob([result.buffer as ArrayBuffer], { type: 'application/octet-stream' })
        : new Blob([result], { type: 'text/plain;charset=utf-8' });
    triggerFileDownload(blob, `${slug}.stl`);
  }
}

export async function captureViewportPng(
  renderer: THREE.WebGLRenderer
): Promise<Uint8Array | null> {
  const canvas = renderer?.domElement;
  if (!canvas) return null;
  const blob: Blob | null = await new Promise((res) =>
    canvas.toBlob((b) => res(b), 'image/png', 0.85)
  );
  if (!blob) return null;
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Fetches a Community Store GLB and inserts its meshes as a grouped asset
 * inside the active ThreeJSEditor's ObjectManager.
 */
export async function insertStoreModelIntoEditor(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  editor: any,
  glbUrl: string,
  modelTitle: string
): Promise<number> {
  const resp = await fetch(glbUrl);
  if (!resp.ok) throw new Error('Failed to fetch 3D model asset.');
  const buf = await resp.arrayBuffer();

  const loader = new GLTFLoader();
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    loader.parse(buf, '', (res) => resolve(res as { scene: THREE.Group }), reject);
  });

  const groupRec = editor.objectManager.createGroup({ name: modelTitle });
  let insertedCount = 0;

  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;

    const clonedGeo = mesh.geometry.clone();
    clonedGeo.applyMatrix4(mesh.matrixWorld);

    const std = mesh.material as THREE.MeshStandardMaterial | undefined;
    const color = std?.color ? `#${std.color.getHexString()}` : '#d4d4d8';

    const rec = editor.objectManager.createObject({
      type: 'box',
      name: mesh.name || `${modelTitle} Part ${insertedCount + 1}`,
      color,
      position: { x: 0, y: 0, z: 0 },
    });

    editor.objectManager.replaceObjectGeometry(rec.id, clonedGeo, {
      preserveCenter: false,
    });
    rec.type = 'imported';
    rec.mesh.userData.type = 'imported';

    if (std && rec.mesh.material) {
      const targetMat = rec.mesh.material as THREE.MeshStandardMaterial;
      if (typeof std.roughness === 'number') targetMat.roughness = std.roughness;
      if (typeof std.metalness === 'number') targetMat.metalness = std.metalness;
      targetMat.needsUpdate = true;
    }

    editor.objectManager.reparentObject(rec.id, groupRec.id);
    insertedCount += 1;
  });

  editor._syncUI();
  editor.setStatus(`Inserted "${modelTitle}" (${insertedCount} mesh part(s)).`, 'success');
  return insertedCount;
}
