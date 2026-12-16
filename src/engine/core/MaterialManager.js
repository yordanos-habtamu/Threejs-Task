import * as THREE from 'three';
import { createCustomShaderMaterial, getShaderPreset } from './CustomShaders.js';

const LIBRARY_STORAGE_KEY = 'threejs_studio_material_library_v1';

export const TEXTURE_SLOTS = [
  { key: 'map', label: 'Color Map', srgb: true },
  { key: 'roughnessMap', label: 'Roughness Map', srgb: false },
  { key: 'metalnessMap', label: 'Metalness Map', srgb: false },
  { key: 'normalMap', label: 'Normal Map', srgb: false },
  { key: 'aoMap', label: 'Ambient Occlusion', srgb: false },
  { key: 'emissiveMap', label: 'Emissive Map', srgb: true }
];

export const MATERIAL_TYPES = [
  'MeshStandardMaterial',
  'MeshPhysicalMaterial',
  'MeshBasicMaterial',
  'ShaderMaterial'
];

/**
 * Starter material presets defined using physically based material parameters.
 */
export const STARTER_PRESETS = [
  {
    id: 'preset-plastic',
    name: 'Plastic',
    builtIn: true,
    state: {
      type: 'MeshPhysicalMaterial',
      color: '#e11d48',
      roughness: 0.22,
      metalness: 0.0,
      opacity: 1.0,
      transparent: false,
      emissive: '#000000',
      emissiveIntensity: 0.0,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
      transmission: 0.0,
      thickness: 0.0,
      ior: 1.49,
      sheen: 0.0,
      sheenRoughness: 0.5
    }
  },
  {
    id: 'preset-rubber',
    name: 'Rubber',
    builtIn: true,
    state: {
      type: 'MeshStandardMaterial',
      color: '#22252a',
      roughness: 0.88,
      metalness: 0.0,
      opacity: 1.0,
      transparent: false,
      emissive: '#000000',
      emissiveIntensity: 0.0
    }
  },
  {
    id: 'preset-gold',
    name: 'Gold',
    builtIn: true,
    state: {
      type: 'MeshStandardMaterial',
      color: '#f5c542',
      roughness: 0.18,
      metalness: 1.0,
      opacity: 1.0,
      transparent: false,
      emissive: '#000000',
      emissiveIntensity: 0.0
    }
  },
  {
    id: 'preset-silver',
    name: 'Silver',
    builtIn: true,
    state: {
      type: 'MeshStandardMaterial',
      color: '#e4e7ec',
      roughness: 0.14,
      metalness: 1.0,
      opacity: 1.0,
      transparent: false,
      emissive: '#000000',
      emissiveIntensity: 0.0
    }
  },
  {
    id: 'preset-copper',
    name: 'Copper',
    builtIn: true,
    state: {
      type: 'MeshStandardMaterial',
      color: '#d97746',
      roughness: 0.24,
      metalness: 1.0,
      opacity: 1.0,
      transparent: false,
      emissive: '#000000',
      emissiveIntensity: 0.0
    }
  },
  {
    id: 'preset-glass',
    name: 'Glass',
    builtIn: true,
    state: {
      type: 'MeshPhysicalMaterial',
      color: '#f0f9ff',
      roughness: 0.04,
      metalness: 0.0,
      opacity: 1.0,
      transparent: true,
      emissive: '#000000',
      emissiveIntensity: 0.0,
      clearcoat: 0.35,
      clearcoatRoughness: 0.05,
      transmission: 0.94,
      thickness: 0.8,
      ior: 1.52,
      sheen: 0.0,
      sheenRoughness: 0.5
    }
  },
  {
    id: 'preset-wood',
    name: 'Wood',
    builtIn: true,
    state: {
      type: 'MeshPhysicalMaterial',
      color: '#8b5a2b',
      roughness: 0.62,
      metalness: 0.0,
      opacity: 1.0,
      transparent: false,
      emissive: '#000000',
      emissiveIntensity: 0.0,
      clearcoat: 0.18,
      clearcoatRoughness: 0.45,
      transmission: 0.0,
      thickness: 0.0,
      ior: 1.5,
      sheen: 0.25,
      sheenRoughness: 0.7
    }
  },
  {
    id: 'preset-concrete',
    name: 'Concrete',
    builtIn: true,
    state: {
      type: 'MeshStandardMaterial',
      color: '#8b8f94',
      roughness: 0.92,
      metalness: 0.02,
      opacity: 1.0,
      transparent: false,
      emissive: '#000000',
      emissiveIntensity: 0.0
    }
  }
];

function colorToHex(color, fallback = '#ffffff') {
  if (!color || typeof color.getHexString !== 'function') return fallback;
  return `#${color.getHexString()}`;
}

function clamp(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * Manages Three.js materials, textures, type conversions, shared-reference isolation,
 * multi-object inspection, and the persistent Material Library.
 */
export class MaterialManager {
  /**
   * @param {import('./ObjectManager.js').ObjectManager} objectManager
   */
  constructor(objectManager) {
    this.objectManager = objectManager;
    this._textureLoader = new THREE.TextureLoader();
    this._customLibrary = this._loadCustomLibrary();
  }

  /**
   * Normalizes a Three.js Material into a plain JSON-serializable state object.
   * @param {THREE.Material} mat
   * @returns {object}
   */
  extractMaterialState(mat) {
    if (!mat) {
      return this.getDefaultState();
    }

    const type = MATERIAL_TYPES.includes(mat.type) ? mat.type : 'MeshStandardMaterial';
    const backup = mat.userData?._pbrBackup || {};
    const texMeta = mat.userData?.textureMeta || {};

    const textures = {};
    for (const slot of TEXTURE_SLOTS) {
      const tex = mat[slot.key];
      if (tex) {
        textures[slot.key] = {
          name: tex.userData?.name || texMeta[slot.key]?.name || 'Texture',
          dataUrl: tex.userData?.dataUrl || texMeta[slot.key]?.dataUrl || null
        };
      } else {
        textures[slot.key] = null;
      }
    }

    // Read UV repeat/offset from first assigned texture or userData fallback
    let uvRepeat = { x: 1, y: 1 };
    let uvOffset = { x: 0, y: 0 };
    if (mat.userData?.uvRepeat) {
      uvRepeat = { x: mat.userData.uvRepeat.x ?? 1, y: mat.userData.uvRepeat.y ?? 1 };
    }
    if (mat.userData?.uvOffset) {
      uvOffset = { x: mat.userData.uvOffset.x ?? 0, y: mat.userData.uvOffset.y ?? 0 };
    }
    for (const slot of TEXTURE_SLOTS) {
      const tex = mat[slot.key];
      if (tex && tex.repeat && tex.offset) {
        uvRepeat = { x: tex.repeat.x, y: tex.repeat.y };
        uvOffset = { x: tex.offset.x, y: tex.offset.y };
        break;
      }
    }

    return {
      type,
      name: mat.name || '',
      color: colorToHex(mat.color, '#d4d4d8'),
      roughness: mat.roughness !== undefined ? mat.roughness : (backup.roughness ?? 0.5),
      metalness: mat.metalness !== undefined ? mat.metalness : (backup.metalness ?? 0.0),
      opacity: mat.opacity !== undefined ? mat.opacity : 1.0,
      transparent: Boolean(mat.transparent),
      emissive: mat.emissive ? colorToHex(mat.emissive, '#000000') : (backup.emissive ?? '#000000'),
      emissiveIntensity:
        mat.emissiveIntensity !== undefined
          ? mat.emissiveIntensity
          : (backup.emissiveIntensity ?? 1.0),
      clearcoat: mat.clearcoat !== undefined ? mat.clearcoat : (backup.clearcoat ?? 0.0),
      clearcoatRoughness:
        mat.clearcoatRoughness !== undefined
          ? mat.clearcoatRoughness
          : (backup.clearcoatRoughness ?? 0.0),
      transmission:
        mat.transmission !== undefined ? mat.transmission : (backup.transmission ?? 0.0),
      thickness: mat.thickness !== undefined ? mat.thickness : (backup.thickness ?? 0.0),
      ior: mat.ior !== undefined ? mat.ior : (backup.ior ?? 1.5),
      sheen: mat.sheen !== undefined ? mat.sheen : (backup.sheen ?? 0.0),
      sheenRoughness:
        mat.sheenRoughness !== undefined ? mat.sheenRoughness : (backup.sheenRoughness ?? 1.0),
      textures,
      uvRepeat,
      uvOffset,
      customShader: mat.userData?.customShader
        ? { ...mat.userData.customShader }
        : null
    };
  }

  getDefaultState() {
    return {
      type: 'MeshStandardMaterial',
      name: '',
      color: '#d4d4d8',
      roughness: 0.5,
      metalness: 0.0,
      opacity: 1.0,
      transparent: false,
      emissive: '#000000',
      emissiveIntensity: 1.0,
      clearcoat: 0.0,
      clearcoatRoughness: 0.0,
      transmission: 0.0,
      thickness: 0.0,
      ior: 1.5,
      sheen: 0.0,
      sheenRoughness: 1.0,
      textures: {
        map: null,
        roughnessMap: null,
        metalnessMap: null,
        normalMap: null,
        aoMap: null,
        emissiveMap: null
      },
      uvRepeat: { x: 1, y: 1 },
      uvOffset: { x: 0, y: 0 }
    };
  }

  /**
   * Instantiates a fresh Three.js material of the specified type and applies state.
   * Restores any embedded DataURL textures asynchronously when present.
   * @param {object} state
   * @param {object} [existingTextures] - Optional live THREE.Texture map by slot key to reuse directly.
   * @returns {THREE.Material}
   */
  createMaterialFromState(state = {}, existingTextures = null) {
    const merged = { ...this.getDefaultState(), ...state };
    const type = MATERIAL_TYPES.includes(merged.type)
      ? merged.type
      : 'MeshStandardMaterial';

    let mat;
    if (type === 'ShaderMaterial') {
      mat = createCustomShaderMaterial(merged.customShader || {});
      mat.name = merged.name || '';
      return mat;
    } else if (type === 'MeshPhysicalMaterial') {
      mat = new THREE.MeshPhysicalMaterial();
    } else if (type === 'MeshBasicMaterial') {
      mat = new THREE.MeshBasicMaterial();
    } else {
      mat = new THREE.MeshStandardMaterial();
    }

    mat.name = merged.name || '';
    mat.userData = {
      ...(mat.userData || {}),
      textureMeta: {},
      uvRepeat: { x: merged.uvRepeat?.x ?? 1, y: merged.uvRepeat?.y ?? 1 },
      uvOffset: { x: merged.uvOffset?.x ?? 0, y: merged.uvOffset?.y ?? 0 },
      _pbrBackup: {
        roughness: merged.roughness,
        metalness: merged.metalness,
        emissive: merged.emissive,
        emissiveIntensity: merged.emissiveIntensity,
        clearcoat: merged.clearcoat,
        clearcoatRoughness: merged.clearcoatRoughness,
        transmission: merged.transmission,
        thickness: merged.thickness,
        ior: merged.ior,
        sheen: merged.sheen,
        sheenRoughness: merged.sheenRoughness
      }
    };

    this.applyStateToMaterial(mat, merged);

    // Attach existing live textures or reload from DataURL metadata
    for (const slot of TEXTURE_SLOTS) {
      if (!(slot.key in mat)) continue;
      if (existingTextures && existingTextures[slot.key]) {
        const tex = existingTextures[slot.key];
        mat[slot.key] = tex;
        mat.userData.textureMeta[slot.key] = {
          name: tex.userData?.name || 'Texture',
          dataUrl: tex.userData?.dataUrl || null
        };
      } else if (merged.textures?.[slot.key]?.dataUrl) {
        const meta = merged.textures[slot.key];
        mat.userData.textureMeta[slot.key] = {
          name: meta.name || 'Texture',
          dataUrl: meta.dataUrl
        };
        this.loadTextureFromDataURL(meta.dataUrl, {
          name: meta.name || 'Texture',
          srgb: slot.srgb,
          uvRepeat: merged.uvRepeat,
          uvOffset: merged.uvOffset
        })
          .then(tex => {
            mat[slot.key] = tex;
            mat.needsUpdate = true;
          })
          .catch(() => {});
      }
    }

    mat.needsUpdate = true;
    return mat;
  }

  /**
   * Applies partial or full property updates to an existing Three.js Material in-place.
   * @param {THREE.Material} mat
   * @param {object} patch
   */
  applyStateToMaterial(mat, patch) {
    if (!mat || !patch) return;

    if (!mat.userData) mat.userData = {};
    if (!mat.userData._pbrBackup) mat.userData._pbrBackup = {};
    const backup = mat.userData._pbrBackup;

    let needsRecompile = false;

    if (mat.isShaderMaterial && patch.customShader) {
      const prev = mat.userData.customShader || getShaderPreset('hologram');
      const next = { ...prev, ...patch.customShader };
      mat.userData.customShader = next;
      if (mat.uniforms?.uColorA && next.colorA) mat.uniforms.uColorA.value.set(next.colorA);
      if (mat.uniforms?.uColorB && next.colorB) mat.uniforms.uColorB.value.set(next.colorB);
      if (mat.uniforms?.uSpeed && next.speed !== undefined) mat.uniforms.uSpeed.value = Number(next.speed);
      if (mat.uniforms?.uScale && next.scale !== undefined) mat.uniforms.uScale.value = Number(next.scale);
      if (next.transparent !== undefined) {
        mat.transparent = Boolean(next.transparent);
        mat.side = mat.transparent ? THREE.DoubleSide : THREE.FrontSide;
      }
      if (next.vertexShader && next.vertexShader !== mat.vertexShader) {
        mat.vertexShader = next.vertexShader;
        needsRecompile = true;
      }
      if (next.fragmentShader && next.fragmentShader !== mat.fragmentShader) {
        mat.fragmentShader = next.fragmentShader;
        needsRecompile = true;
      }
      if (needsRecompile) mat.needsUpdate = true;
      return;
    }

    if (patch.color !== undefined && mat.color) {
      mat.color.set(patch.color);
    }
    if (patch.opacity !== undefined) {
      mat.opacity = clamp(patch.opacity, 0, 1, 1);
      if (mat.opacity < 1 && patch.transparent === undefined && !mat.transparent) {
        mat.transparent = true;
        needsRecompile = true;
      }
    }
    if (patch.transparent !== undefined) {
      const nextTransparent = Boolean(patch.transparent);
      if (mat.transparent !== nextTransparent) {
        mat.transparent = nextTransparent;
        needsRecompile = true;
      }
    }

    if (patch.roughness !== undefined) {
      const r = clamp(patch.roughness, 0, 1, 0.5);
      backup.roughness = r;
      if ('roughness' in mat) mat.roughness = r;
    }
    if (patch.metalness !== undefined) {
      const m = clamp(patch.metalness, 0, 1, 0);
      backup.metalness = m;
      if ('metalness' in mat) mat.metalness = m;
    }
    if (patch.emissive !== undefined) {
      backup.emissive = patch.emissive;
      if (mat.emissive) mat.emissive.set(patch.emissive);
    }
    if (patch.emissiveIntensity !== undefined) {
      const ei = clamp(patch.emissiveIntensity, 0, 5, 1);
      backup.emissiveIntensity = ei;
      if ('emissiveIntensity' in mat) mat.emissiveIntensity = ei;
    }

    // Physical-only properties
    if (patch.clearcoat !== undefined) {
      const v = clamp(patch.clearcoat, 0, 1, 0);
      backup.clearcoat = v;
      if ('clearcoat' in mat) {
        if ((mat.clearcoat > 0) !== (v > 0)) needsRecompile = true;
        mat.clearcoat = v;
      }
    }
    if (patch.clearcoatRoughness !== undefined) {
      const v = clamp(patch.clearcoatRoughness, 0, 1, 0);
      backup.clearcoatRoughness = v;
      if ('clearcoatRoughness' in mat) mat.clearcoatRoughness = v;
    }
    if (patch.transmission !== undefined) {
      const v = clamp(patch.transmission, 0, 1, 0);
      backup.transmission = v;
      if ('transmission' in mat) {
        if ((mat.transmission > 0) !== (v > 0)) needsRecompile = true;
        mat.transmission = v;
      }
    }
    if (patch.thickness !== undefined) {
      const v = clamp(patch.thickness, 0, 10, 0);
      backup.thickness = v;
      if ('thickness' in mat) mat.thickness = v;
    }
    if (patch.ior !== undefined) {
      const v = clamp(patch.ior, 1.0, 2.333, 1.5);
      backup.ior = v;
      if ('ior' in mat) mat.ior = v;
    }
    if (patch.sheen !== undefined) {
      const v = clamp(patch.sheen, 0, 1, 0);
      backup.sheen = v;
      if ('sheen' in mat) {
        if ((mat.sheen > 0) !== (v > 0)) needsRecompile = true;
        mat.sheen = v;
        if (v > 0 && mat.sheenColor && mat.sheenColor.getHex() === 0x000000) {
          mat.sheenColor.setHex(0xffffff);
        }
      }
    }
    if (patch.sheenRoughness !== undefined) {
      const v = clamp(patch.sheenRoughness, 0, 1, 1);
      backup.sheenRoughness = v;
      if ('sheenRoughness' in mat) mat.sheenRoughness = v;
    }

    if (patch.uvRepeat || patch.uvOffset) {
      this.applyUVTransform(mat, patch.uvRepeat, patch.uvOffset);
    }

    if (needsRecompile) {
      mat.needsUpdate = true;
    }
  }

  /**
   * Converts an existing material to another supported Three.js material class
   * while preserving compatible properties and assigned textures.
   * @param {THREE.Material} oldMat
   * @param {string} targetType
   * @returns {THREE.Material}
   */
  convertMaterialType(oldMat, targetType) {
    const state = this.extractMaterialState(oldMat);
    state.type = targetType;

    const existingTextures = {};
    for (const slot of TEXTURE_SLOTS) {
      if (oldMat && oldMat[slot.key]) {
        existingTextures[slot.key] = oldMat[slot.key];
      }
    }

    return this.createMaterialFromState(state, existingTextures);
  }

  /**
   * Clones a material while preserving textureMeta and _pbrBackup metadata.
   * @param {THREE.Material} mat
   * @returns {THREE.Material}
   */
  cloneMaterialClean(mat) {
    const cloned = mat.clone();
    cloned.userData = JSON.parse(JSON.stringify(mat.userData || {}));
    return cloned;
  }

  /**
   * Checks whether a material instance is shared by any mesh other than `excludeMesh`.
   * @param {THREE.Material} material
   * @param {THREE.Mesh} [excludeMesh]
   * @returns {boolean}
   */
  isMaterialShared(material, excludeMesh = null) {
    let count = 0;
    this.objectManager.group.traverse(node => {
      if (!node.isMesh || node === excludeMesh || !node.material) return;
      if (Array.isArray(node.material)) {
        if (node.material.includes(material)) count++;
      } else if (node.material === material) {
        count++;
      }
    });
    return count > 0;
  }

  /**
   * Reads an uploaded File as a persistent base64 Data URL and loads a THREE.Texture.
   * @param {File} file
   * @param {string} slotKey
   * @param {{ uvRepeat?: {x:number,y:number}, uvOffset?: {x:number,y:number} }} [uv]
   * @returns {Promise<THREE.Texture>}
   */
  loadTextureFromFile(file, slotKey, uv = {}) {
    const slotInfo = TEXTURE_SLOTS.find(s => s.key === slotKey);
    if (!slotInfo) {
      return Promise.reject(new Error(`Unsupported texture slot: "${slotKey}"`));
    }
    if (!file || !file.type?.startsWith('image/')) {
      return Promise.reject(new Error('Please select a valid image file (PNG, JPG, WebP, etc.).'));
    }

    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error(`Failed to read file "${file.name}".`));
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        this.loadTextureFromDataURL(dataUrl, {
          name: file.name,
          srgb: slotInfo.srgb,
          uvRepeat: uv.uvRepeat,
          uvOffset: uv.uvOffset
        })
          .then(resolve)
          .catch(reject);
      };
      reader.readAsDataURL(file);
    });
  }

  /**
   * Loads a THREE.Texture from a base64 Data URL with RepeatWrapping and colorSpace configured.
   * @param {string} dataUrl
   * @param {{ name?: string, srgb?: boolean, uvRepeat?: {x:number,y:number}, uvOffset?: {x:number,y:number} }} [options]
   * @returns {Promise<THREE.Texture>}
   */
  loadTextureFromDataURL(dataUrl, options = {}) {
    return new Promise((resolve, reject) => {
      if (!dataUrl || typeof dataUrl !== 'string') {
        reject(new Error('Invalid texture data URL.'));
        return;
      }

      this._textureLoader.load(
        dataUrl,
        texture => {
          texture.wrapS = THREE.RepeatWrapping;
          texture.wrapT = THREE.RepeatWrapping;
          texture.colorSpace = options.srgb
            ? THREE.SRGBColorSpace
            : THREE.NoColorSpace;
          texture.repeat.set(options.uvRepeat?.x ?? 1, options.uvRepeat?.y ?? 1);
          texture.offset.set(options.uvOffset?.x ?? 0, options.uvOffset?.y ?? 0);
          texture.userData = {
            name: options.name || 'Texture',
            dataUrl
          };
          texture.needsUpdate = true;
          resolve(texture);
        },
        undefined,
        () => reject(new Error(`Failed to decode image "${options.name || 'texture'}".`))
      );
    });
  }

  /**
   * Assigns or removes a texture on a material slot and updates metadata.
   * @param {THREE.Material} mat
   * @param {string} slotKey
   * @param {THREE.Texture | null} texture
   */
  assignTextureToMaterial(mat, slotKey, texture) {
    if (!mat || !(slotKey in mat)) return;
    if (!mat.userData) mat.userData = {};
    if (!mat.userData.textureMeta) mat.userData.textureMeta = {};

    if (texture) {
      const rep = mat.userData.uvRepeat || { x: 1, y: 1 };
      const off = mat.userData.uvOffset || { x: 0, y: 0 };
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.repeat.set(rep.x, rep.y);
      texture.offset.set(off.x, off.y);
      texture.needsUpdate = true;

      mat[slotKey] = texture;
      mat.userData.textureMeta[slotKey] = {
        name: texture.userData?.name || 'Texture',
        dataUrl: texture.userData?.dataUrl || null
      };
    } else {
      mat[slotKey] = null;
      delete mat.userData.textureMeta[slotKey];
    }

    mat.needsUpdate = true;
  }

  /**
   * Applies UV repeat & offset across all assigned textures on a material.
   * @param {THREE.Material} mat
   * @param {{x:number,y:number}} [uvRepeat]
   * @param {{x:number,y:number}} [uvOffset]
   */
  applyUVTransform(mat, uvRepeat, uvOffset) {
    if (!mat) return;
    if (!mat.userData) mat.userData = {};

    const nextRepeat = uvRepeat
      ? {
          x: clamp(uvRepeat.x, 0.05, 50, 1),
          y: clamp(uvRepeat.y, 0.05, 50, 1)
        }
      : mat.userData.uvRepeat || { x: 1, y: 1 };

    const nextOffset = uvOffset
      ? {
          x: clamp(uvOffset.x, -10, 10, 0),
          y: clamp(uvOffset.y, -10, 10, 0)
        }
      : mat.userData.uvOffset || { x: 0, y: 0 };

    mat.userData.uvRepeat = nextRepeat;
    mat.userData.uvOffset = nextOffset;

    for (const slot of TEXTURE_SLOTS) {
      const tex = mat[slot.key];
      if (tex) {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(nextRepeat.x, nextRepeat.y);
        tex.offset.set(nextOffset.x, nextOffset.y);
        tex.needsUpdate = true;
      }
    }
  }

  /**
   * Ensures materials loaded from JSON have their embedded DataURL textures,
   * color spaces, and UV settings restored cleanly.
   * @param {THREE.Object3D} rootGroup
   */
  hydrateGroupMaterials(rootGroup) {
    if (!rootGroup) return;
    const hydrateMat = (mat, onReplace) => {
      if (!mat) return;
      if (mat.userData?.customShader) {
        const rebuilt = createCustomShaderMaterial(mat.userData.customShader);
        rebuilt.name = mat.name || '';
        onReplace?.(rebuilt);
        return;
      }
      const meta = mat.userData?.textureMeta || {};
      const uvRepeat = mat.userData?.uvRepeat || { x: 1, y: 1 };
      const uvOffset = mat.userData?.uvOffset || { x: 0, y: 0 };

      for (const slot of TEXTURE_SLOTS) {
        if (!(slot.key in mat)) continue;
        const entry = meta[slot.key];
        const existingTex = mat[slot.key];

        if (existingTex) {
          existingTex.wrapS = THREE.RepeatWrapping;
          existingTex.wrapT = THREE.RepeatWrapping;
          existingTex.colorSpace = slot.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          existingTex.repeat.set(uvRepeat.x, uvRepeat.y);
          existingTex.offset.set(uvOffset.x, uvOffset.y);
          if (entry) {
            existingTex.userData = {
              name: entry.name || 'Texture',
              dataUrl: entry.dataUrl || null
            };
          }
          existingTex.needsUpdate = true;
        } else if (entry?.dataUrl) {
          this.loadTextureFromDataURL(entry.dataUrl, {
            name: entry.name || 'Texture',
            srgb: slot.srgb,
            uvRepeat,
            uvOffset
          })
            .then(tex => {
              mat[slot.key] = tex;
              mat.needsUpdate = true;
            })
            .catch(() => {});
        }
      }
      mat.needsUpdate = true;
    };

    rootGroup.traverse(node => {
      if (!node.isMesh || !node.material) return;
      if (Array.isArray(node.material)) {
        node.material.forEach((m, idx) =>
          hydrateMat(m, rebuilt => {
            node.material[idx] = rebuilt;
          })
        );
      } else {
        hydrateMat(node.material, rebuilt => {
          node.material = rebuilt;
        });
      }
    });
  }

  /**
   * Inspects the materials across selected meshes (and optional slot index) to report
   * common values and which properties differ ("mixed") across multi-selection.
   * @param {Array<THREE.Mesh>} meshes
   * @param {number|'all'} [slotIndex='all']
   */
  inspectMeshes(meshes, slotIndex = 'all') {
    const materials = [];
    for (const mesh of meshes) {
      if (!mesh || !mesh.isMesh || !mesh.material) continue;
      if (Array.isArray(mesh.material)) {
        if (slotIndex === 'all') {
          materials.push(...mesh.material);
        } else if (mesh.material[slotIndex]) {
          materials.push(mesh.material[slotIndex]);
        }
      } else {
        materials.push(mesh.material);
      }
    }

    if (materials.length === 0) {
      return {
        hasMaterials: false,
        state: this.getDefaultState(),
        mixed: {},
        hasAnyMixed: false,
        primaryMaterial: null,
        slotCount: 0
      };
    }

    const states = materials.map(m => this.extractMaterialState(m));
    const base = states[0];
    const mixed = {};
    const scalarKeys = [
      'type',
      'color',
      'roughness',
      'metalness',
      'opacity',
      'transparent',
      'emissive',
      'emissiveIntensity',
      'clearcoat',
      'clearcoatRoughness',
      'transmission',
      'thickness',
      'ior',
      'sheen',
      'sheenRoughness'
    ];

    for (const key of scalarKeys) {
      mixed[key] = states.some(st => {
        if (typeof st[key] === 'number' && typeof base[key] === 'number') {
          return Math.abs(st[key] - base[key]) > 1e-4;
        }
        return st[key] !== base[key];
      });
    }

    const hasAnyMixed = Object.values(mixed).some(Boolean);
    const singleMesh = meshes.length === 1 ? meshes[0] : null;
    const slotCount =
      singleMesh && Array.isArray(singleMesh.material) ? singleMesh.material.length : 1;

    return {
      hasMaterials: true,
      state: base,
      mixed,
      hasAnyMixed,
      primaryMaterial: materials[0],
      slotCount
    };
  }

  // =========================================================================
  // Material Library (Starter Presets + Persistent Custom Materials)
  // =========================================================================

  _loadCustomLibrary() {
    try {
      const raw = localStorage.getItem(LIBRARY_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  _persistCustomLibrary() {
    try {
      localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(this._customLibrary));
      return { success: true };
    } catch (err) {
      return {
        success: false,
        error: 'Could not persist material library (storage quota exceeded).'
      };
    }
  }

  /**
   * Lists all starter presets followed by user-saved custom materials.
   */
  getLibraryEntries() {
    return [...STARTER_PRESETS, ...this._customLibrary];
  }

  getLibraryEntryById(id) {
    return (
      STARTER_PRESETS.find(p => p.id === id) ||
      this._customLibrary.find(c => c.id === id) ||
      null
    );
  }

  /**
   * Adds a custom material entry to the persistent library.
   * @param {{ id?: string, name: string, state: object }} entry
   */
  addCustomMaterial(entry) {
    const trimmedName = String(entry?.name || '').trim();
    if (!trimmedName) {
      return { success: false, error: 'Material name cannot be empty.' };
    }

    const item = {
      id: entry.id || `custom-${crypto.randomUUID()}`,
      name: trimmedName,
      builtIn: false,
      state: JSON.parse(JSON.stringify(entry.state || this.getDefaultState()))
    };

    this._customLibrary.push(item);
    const persisted = this._persistCustomLibrary();
    if (!persisted.success) {
      // Still keep in memory for the session, but report warning
      return { success: true, entry: item, warning: persisted.error };
    }
    return { success: true, entry: item };
  }

  /**
   * Deletes a custom material from the library by ID.
   * Built-in starter presets cannot be deleted.
   * @param {string} id
   */
  deleteCustomMaterial(id) {
    const idx = this._customLibrary.findIndex(item => item.id === id);
    if (idx === -1) {
      return { success: false, error: 'Custom material not found or is a built-in preset.' };
    }
    const [removed] = this._customLibrary.splice(idx, 1);
    this._persistCustomLibrary();
    return { success: true, removed, index: idx };
  }

  /**
   * Restores a previously deleted custom material at its original index (used by Undo).
   * @param {object} entry
   * @param {number} [index=-1]
   */
  restoreCustomMaterial(entry, index = -1) {
    if (!entry || this._customLibrary.some(c => c.id === entry.id)) return;
    if (index >= 0 && index <= this._customLibrary.length) {
      this._customLibrary.splice(index, 0, entry);
    } else {
      this._customLibrary.push(entry);
    }
    this._persistCustomLibrary();
  }
}
