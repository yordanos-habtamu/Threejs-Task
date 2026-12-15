import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';

export const LIGHT_TYPES = ['ambient', 'directional', 'point', 'spot', 'hemisphere'];

export const SHADOW_QUALITY_PRESETS = {
  low: { mapSize: 512, bias: -0.0008, normalBias: 0.03 },
  medium: { mapSize: 1024, bias: -0.0005, normalBias: 0.02 },
  high: { mapSize: 2048, bias: -0.0003, normalBias: 0.015 }
};

/**
 * Six multi-light + environment + background presets.
 */
export const LIGHTING_PRESETS = {
  studio: {
    id: 'studio',
    name: 'Studio Lighting',
    shadowsEnabled: true,
    shadowQuality: 'medium',
    background: {
      mode: 'solid',
      visible: true,
      solidColor: '#0a0a0b',
      gradientTop: '#141418',
      gradientBottom: '#08080a'
    },
    environment: {
      source: 'studio',
      intensity: 1.0,
      rotation: 0,
      syncBackground: false
    },
    lights: [
      {
        type: 'ambient',
        name: 'Studio Ambient',
        color: '#ffffff',
        intensity: 0.4
      },
      {
        type: 'directional',
        name: 'Key Light',
        color: '#ffffff',
        intensity: 1.4,
        position: [12, 18, 12],
        target: [0, 0, 0],
        castShadow: true,
        shadowMapSize: 1024,
        shadowBounds: 16,
        shadowBias: -0.0005,
        shadowNormalBias: 0.02
      },
      {
        type: 'directional',
        name: 'Fill Light',
        color: '#dbeafe',
        intensity: 0.45,
        position: [-12, 9, -10],
        target: [0, 0, 0],
        castShadow: false
      }
    ]
  },
  daylight: {
    id: 'daylight',
    name: 'Outdoor Daylight',
    shadowsEnabled: true,
    shadowQuality: 'high',
    background: {
      mode: 'gradient',
      visible: true,
      solidColor: '#87b8e8',
      gradientTop: '#3b82c4',
      gradientBottom: '#d8e8f8'
    },
    environment: {
      source: 'studio',
      intensity: 1.25,
      rotation: 35,
      syncBackground: false
    },
    lights: [
      {
        type: 'hemisphere',
        name: 'Sky Hemisphere',
        color: '#9fd3ff',
        groundColor: '#5c5246',
        intensity: 0.85
      },
      {
        type: 'directional',
        name: 'Sun Light',
        color: '#fff4dc',
        intensity: 2.2,
        position: [18, 26, 10],
        target: [0, 0, 0],
        castShadow: true,
        shadowMapSize: 2048,
        shadowBounds: 20,
        shadowBias: -0.0003,
        shadowNormalBias: 0.02
      }
    ]
  },
  sunset: {
    id: 'sunset',
    name: 'Sunset',
    shadowsEnabled: true,
    shadowQuality: 'medium',
    background: {
      mode: 'gradient',
      visible: true,
      solidColor: '#1f1628',
      gradientTop: '#1b1d3a',
      gradientBottom: '#c25934'
    },
    environment: {
      source: 'studio',
      intensity: 0.85,
      rotation: 120,
      syncBackground: false
    },
    lights: [
      {
        type: 'hemisphere',
        name: 'Twilight Sky',
        color: '#5b67a8',
        groundColor: '#3a221c',
        intensity: 0.65
      },
      {
        type: 'directional',
        name: 'Sunset Sun',
        color: '#ff8a4c',
        intensity: 2.1,
        position: [20, 7, -8],
        target: [0, 0, 0],
        castShadow: true,
        shadowMapSize: 1024,
        shadowBounds: 18,
        shadowBias: -0.0005,
        shadowNormalBias: 0.02
      }
    ]
  },
  night: {
    id: 'night',
    name: 'Night',
    shadowsEnabled: true,
    shadowQuality: 'medium',
    background: {
      mode: 'gradient',
      visible: true,
      solidColor: '#05070e',
      gradientTop: '#04060d',
      gradientBottom: '#11182c'
    },
    environment: {
      source: 'studio',
      intensity: 0.35,
      rotation: 210,
      syncBackground: false
    },
    lights: [
      {
        type: 'ambient',
        name: 'Night Ambient',
        color: '#3b4d7a',
        intensity: 0.25
      },
      {
        type: 'directional',
        name: 'Moonlight',
        color: '#8ab4f8',
        intensity: 0.9,
        position: [-14, 20, -10],
        target: [0, 0, 0],
        castShadow: true,
        shadowMapSize: 1024,
        shadowBounds: 18,
        shadowBias: -0.0005,
        shadowNormalBias: 0.02
      },
      {
        type: 'point',
        name: 'Warm Lamp',
        color: '#ffb86c',
        intensity: 22,
        position: [5, 5, 5],
        distance: 28,
        decay: 2,
        castShadow: false
      }
    ]
  },
  softbox: {
    id: 'softbox',
    name: 'Softbox Lighting',
    shadowsEnabled: true,
    shadowQuality: 'high',
    background: {
      mode: 'solid',
      visible: true,
      solidColor: '#121215',
      gradientTop: '#1a1a1f',
      gradientBottom: '#0d0d10'
    },
    environment: {
      source: 'studio',
      intensity: 1.15,
      rotation: 0,
      syncBackground: false
    },
    lights: [
      {
        type: 'ambient',
        name: 'Soft Fill',
        color: '#ffffff',
        intensity: 0.35
      },
      {
        type: 'directional',
        name: 'Left Softbox',
        color: '#f8fafc',
        intensity: 1.2,
        position: [-14, 12, 10],
        target: [0, 0, 0],
        castShadow: true,
        shadowMapSize: 2048,
        shadowBounds: 16,
        shadowBias: -0.0003,
        shadowNormalBias: 0.02
      },
      {
        type: 'directional',
        name: 'Right Softbox',
        color: '#eef2ff',
        intensity: 0.9,
        position: [14, 10, 8],
        target: [0, 0, 0],
        castShadow: false
      },
      {
        type: 'spot',
        name: 'Top Overhead',
        color: '#ffffff',
        intensity: 35,
        position: [0, 14, 0],
        target: [0, 0, 0],
        angle: Math.PI / 4,
        penumbra: 0.65,
        distance: 35,
        decay: 1.5,
        castShadow: false
      }
    ]
  },
  dramatic: {
    id: 'dramatic',
    name: 'Dramatic Lighting',
    shadowsEnabled: true,
    shadowQuality: 'high',
    background: {
      mode: 'solid',
      visible: true,
      solidColor: '#050506',
      gradientTop: '#0d0d10',
      gradientBottom: '#040405'
    },
    environment: {
      source: 'studio',
      intensity: 0.4,
      rotation: 65,
      syncBackground: false
    },
    lights: [
      {
        type: 'ambient',
        name: 'Deep Shadow Fill',
        color: '#94a3b8',
        intensity: 0.12
      },
      {
        type: 'spot',
        name: 'Hero Spotlight',
        color: '#fff5e4',
        intensity: 95,
        position: [9, 13, 8],
        target: [0, 1, 0],
        angle: Math.PI / 6,
        penumbra: 0.45,
        distance: 40,
        decay: 1.6,
        castShadow: true,
        shadowMapSize: 2048,
        shadowBias: -0.0004,
        shadowNormalBias: 0.02
      },
      {
        type: 'directional',
        name: 'Rim Light',
        color: '#93c5fd',
        intensity: 0.85,
        position: [-12, 8, -14],
        target: [0, 1, 0],
        castShadow: false
      }
    ]
  }
};

function dataUrlToArrayBuffer(dataUrl) {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function clamp(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * Manages all scene lights, light gizmos/helpers, shadow configuration,
 * background modes, HDRI/environment maps, and lighting presets.
 *
 * Completely isolated from ObjectManager.group so light helpers never
 * interfere with geometry selection or CSG Boolean operations.
 */
export class LightingManager {
  /**
   * @param {object} params
   * @param {THREE.Scene} params.scene
   * @param {THREE.WebGLRenderer} params.renderer
   * @param {import('./ObjectManager.js').ObjectManager} params.objectManager
   */
  constructor({ scene, renderer, objectManager }) {
    this.scene = scene;
    this.renderer = renderer;
    this.objectManager = objectManager;

    this._rgbeLoader = new RGBELoader();
    this._textureLoader = new THREE.TextureLoader();

    // Scene groups isolated from ObjectManager.group
    this.lightsGroup = new THREE.Group();
    this.lightsGroup.name = '__lights_group__';
    this.scene.add(this.lightsGroup);

    this.helpersGroup = new THREE.Group();
    this.helpersGroup.name = '__light_helpers__';
    this.scene.add(this.helpersGroup);

    // Subtle ground plane to catch shadows directly on the grid floor
    this._shadowFloorGeo = new THREE.PlaneGeometry(60, 60);
    this._shadowFloorMat = new THREE.ShadowMaterial({ opacity: 0.34 });
    this._shadowFloor = new THREE.Mesh(this._shadowFloorGeo, this._shadowFloorMat);
    this._shadowFloor.rotation.x = -Math.PI / 2;
    this._shadowFloor.position.y = -0.002;
    this._shadowFloor.receiveShadow = true;
    this._shadowFloor.raycast = () => {};
    this.scene.add(this._shadowFloor);

    // Map<id, { id, type, name, light, helper, gizmoMesh, targetGizmo }>
    this._lights = new Map();
    this._typeCounters = new Map();
    this._helpersVisible = true;
    this._selectedLightId = null;
    this._editingTarget = false;

    // Shadow state
    this.shadowsEnabled = true;
    this.shadowQuality = 'medium';

    // Background state
    this.background = {
      mode: 'solid', // 'solid' | 'gradient' | 'image' | 'environment'
      visible: true,
      solidColor: '#0a0a0b',
      gradientTop: '#141418',
      gradientBottom: '#08080a',
      imageDataUrl: null,
      imageName: null
    };
    this._bgTexture = null;

    // Environment / HDRI state
    this.environment = {
      source: 'studio', // 'studio' | 'custom' | 'none'
      dataUrl: null,
      fileName: null,
      isHDR: false,
      intensity: 1.0,
      rotation: 0, // degrees 0..360
      syncBackground: false
    };
    this._envSourceTexture = null;
    this._envRT = null;
    this._activePreset = 'studio';

    // Shared gizmo geometry (small octahedron for light icon, smaller for target)
    this._iconGeo = new THREE.OctahedronGeometry(0.32, 0);
    this._targetGeo = new THREE.OctahedronGeometry(0.18, 0);

    // Configure renderer shadow map
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }

  /**
   * Initializes the default Studio Lighting preset.
   */
  initDefaultLighting() {
    this.applyPreset('studio');
  }

  _getTypeLabel(type) {
    const labels = {
      ambient: 'Ambient Light',
      directional: 'Directional Light',
      point: 'Point Light',
      spot: 'Spot Light',
      hemisphere: 'Hemisphere Light'
    };
    return labels[type] || 'Light';
  }

  _generateUniqueLightName(type) {
    const base = this._getTypeLabel(type);
    const existing = new Set(Array.from(this._lights.values()).map(r => r.name));
    let idx = (this._typeCounters.get(type) ?? 0) + 1;
    let candidate = `${base} ${idx}`;
    while (existing.has(candidate)) {
      idx += 1;
      candidate = `${base} ${idx}`;
    }
    this._typeCounters.set(type, idx);
    return candidate;
  }

  /**
   * Returns sensible default properties for a given light type.
   * @param {string} type
   */
  getDefaultLightConfig(type) {
    switch (type) {
      case 'ambient':
        return { type: 'ambient', color: '#ffffff', intensity: 0.45 };
      case 'directional':
        return {
          type: 'directional',
          color: '#ffffff',
          intensity: 1.5,
          position: [10, 14, 10],
          target: [0, 0, 0],
          castShadow: true,
          shadowMapSize: SHADOW_QUALITY_PRESETS[this.shadowQuality]?.mapSize || 1024,
          shadowBounds: 16,
          shadowBias: -0.0005,
          shadowNormalBias: 0.02
        };
      case 'point':
        return {
          type: 'point',
          color: '#fff4e0',
          intensity: 25,
          position: [4, 6, 4],
          distance: 30,
          decay: 2,
          castShadow: false,
          shadowMapSize: 512,
          shadowBias: -0.0008,
          shadowNormalBias: 0.02
        };
      case 'spot':
        return {
          type: 'spot',
          color: '#ffffff',
          intensity: 50,
          position: [6, 10, 6],
          target: [0, 0, 0],
          angle: Math.PI / 5,
          penumbra: 0.35,
          distance: 35,
          decay: 2,
          castShadow: true,
          shadowMapSize: SHADOW_QUALITY_PRESETS[this.shadowQuality]?.mapSize || 1024,
          shadowBias: -0.0005,
          shadowNormalBias: 0.02
        };
      case 'hemisphere':
        return {
          type: 'hemisphere',
          color: '#b8dcff',
          groundColor: '#3f3830',
          intensity: 0.8
        };
      default:
        throw new Error(`Unsupported light type: "${type}"`);
    }
  }

  /**
   * Creates a new light, adds it and its gizmo/helper to the scene, and returns its record.
   * @param {string} type
   * @param {object} [config]
   */
  createLight(type, config = {}) {
    const defaults = this.getDefaultLightConfig(type);
    const merged = { ...defaults, ...config };
    const id = merged.id || crypto.randomUUID();
    const name = merged.name || this._generateUniqueLightName(type);

    let light;
    if (type === 'ambient') {
      light = new THREE.AmbientLight(merged.color, merged.intensity);
    } else if (type === 'directional') {
      light = new THREE.DirectionalLight(merged.color, merged.intensity);
      light.position.set(...(merged.position || [10, 14, 10]));
      light.target.position.set(...(merged.target || [0, 0, 0]));
      this.lightsGroup.add(light.target);
    } else if (type === 'point') {
      light = new THREE.PointLight(
        merged.color,
        merged.intensity,
        merged.distance ?? 30,
        merged.decay ?? 2
      );
      light.position.set(...(merged.position || [4, 6, 4]));
    } else if (type === 'spot') {
      light = new THREE.SpotLight(
        merged.color,
        merged.intensity,
        merged.distance ?? 35,
        merged.angle ?? Math.PI / 5,
        merged.penumbra ?? 0.35,
        merged.decay ?? 2
      );
      light.position.set(...(merged.position || [6, 10, 6]));
      light.target.position.set(...(merged.target || [0, 0, 0]));
      this.lightsGroup.add(light.target);
    } else if (type === 'hemisphere') {
      light = new THREE.HemisphereLight(
        merged.color,
        merged.groundColor || '#3f3830',
        merged.intensity
      );
    } else {
      throw new Error(`Unsupported light type: "${type}"`);
    }

    light.name = name;
    light.userData = { lightId: id, lightType: type, isManagedLight: true };
    this.lightsGroup.add(light);

    const record = {
      id,
      type,
      name,
      light,
      helper: null,
      gizmoMesh: null,
      targetGizmo: null
    };

    this._applyShadowConfigToLight(record, merged);
    this._createHelperForRecord(record);
    this._lights.set(id, record);
    this.updateHelpers();
    return record;
  }

  _applyShadowConfigToLight(record, cfg) {
    const { light, type } = record;
    if (type !== 'directional' && type !== 'spot' && type !== 'point') return;

    if (cfg.castShadow !== undefined) {
      light.castShadow = Boolean(cfg.castShadow);
    }
    const mapSize = clamp(cfg.shadowMapSize ?? light.shadow.mapSize.x ?? 1024, 256, 4096, 1024);
    if (light.shadow.mapSize.x !== mapSize || light.shadow.mapSize.y !== mapSize) {
      light.shadow.mapSize.set(mapSize, mapSize);
      if (light.shadow.map) {
        light.shadow.map.dispose();
        light.shadow.map = null;
      }
    }

    if (cfg.shadowBias !== undefined) {
      light.shadow.bias = clamp(cfg.shadowBias, -0.05, 0.05, -0.0005);
    }
    if (cfg.shadowNormalBias !== undefined) {
      light.shadow.normalBias = clamp(cfg.shadowNormalBias, 0, 0.2, 0.02);
    }

    if (type === 'directional') {
      const b = clamp(cfg.shadowBounds ?? light.shadow.camera.right ?? 16, 4, 60, 16);
      light.shadow.camera.left = -b;
      light.shadow.camera.right = b;
      light.shadow.camera.top = b;
      light.shadow.camera.bottom = -b;
      light.shadow.camera.near = 0.5;
      light.shadow.camera.far = 80;
      light.shadow.camera.updateProjectionMatrix();
    } else if (type === 'spot' || type === 'point') {
      light.shadow.camera.near = 0.5;
      light.shadow.camera.far = Math.max(20, (light.distance || 35) + 10);
      light.shadow.camera.updateProjectionMatrix();
    }
  }

  _createHelperForRecord(record) {
    const { id, type, light } = record;

    if (type === 'directional' || type === 'point' || type === 'spot') {
      const iconMat = new THREE.MeshBasicMaterial({
        color: light.color.clone(),
        wireframe: true
      });
      const gizmoMesh = new THREE.Mesh(this._iconGeo, iconMat);
      gizmoMesh.position.copy(light.position);
      gizmoMesh.userData = { pickLightId: id, isLightGizmo: true, isTarget: false };
      this.helpersGroup.add(gizmoMesh);
      record.gizmoMesh = gizmoMesh;

      if (type === 'directional') {
        const helper = new THREE.DirectionalLightHelper(light, 1.2);
        helper.traverse(n => { n.raycast = () => {}; });
        this.helpersGroup.add(helper);
        record.helper = helper;
      } else if (type === 'point') {
        const helper = new THREE.PointLightHelper(light, 0.55);
        helper.traverse(n => { n.raycast = () => {}; });
        this.helpersGroup.add(helper);
        record.helper = helper;
      } else if (type === 'spot') {
        const helper = new THREE.SpotLightHelper(light);
        helper.traverse(n => { n.raycast = () => {}; });
        this.helpersGroup.add(helper);
        record.helper = helper;
      }

      if (type === 'directional' || type === 'spot') {
        const targetMat = new THREE.MeshBasicMaterial({
          color: 0xf59e0b,
          wireframe: true
        });
        const targetGizmo = new THREE.Mesh(this._targetGeo, targetMat);
        targetGizmo.position.copy(light.target.position);
        targetGizmo.userData = { pickLightId: id, isLightGizmo: true, isTarget: true };
        this.helpersGroup.add(targetGizmo);
        record.targetGizmo = targetGizmo;
      }
    }

    this.helpersGroup.visible = this._helpersVisible;
  }

  _disposeHelperForRecord(record) {
    if (record.helper) {
      this.helpersGroup.remove(record.helper);
      record.helper.dispose?.();
      record.helper = null;
    }
    if (record.gizmoMesh) {
      this.helpersGroup.remove(record.gizmoMesh);
      record.gizmoMesh.material?.dispose?.();
      record.gizmoMesh = null;
    }
    if (record.targetGizmo) {
      this.helpersGroup.remove(record.targetGizmo);
      record.targetGizmo.material?.dispose?.();
      record.targetGizmo = null;
    }
  }

  /**
   * Returns all pickable light/target gizmo meshes for viewport raycasting.
   * @returns {THREE.Mesh[]}
   */
  getPickableGizmos() {
    if (!this._helpersVisible) return [];
    const list = [];
    for (const rec of this._lights.values()) {
      if (rec.gizmoMesh) list.push(rec.gizmoMesh);
      if (rec.targetGizmo) list.push(rec.targetGizmo);
    }
    return list;
  }

  /**
   * Synchronizes all light helpers and gizmo icon positions/colors with current light state.
   */
  updateHelpers() {
    for (const rec of this._lights.values()) {
      const { light, helper, gizmoMesh, targetGizmo } = rec;
      light.updateMatrixWorld(true);
      if (light.target) light.target.updateMatrixWorld(true);

      if (gizmoMesh) {
        gizmoMesh.position.copy(light.position);
        gizmoMesh.material.color.copy(light.color);
        const isSel = rec.id === this._selectedLightId;
        gizmoMesh.scale.setScalar(isSel ? 1.35 : 1.0);
      }
      if (targetGizmo && light.target) {
        targetGizmo.position.copy(light.target.position);
        const isSelTarget = rec.id === this._selectedLightId && this._editingTarget;
        targetGizmo.scale.setScalar(isSelTarget ? 1.4 : 1.0);
      }
      if (helper && typeof helper.update === 'function') {
        helper.update();
      }
    }
  }

  setHelpersVisible(visible) {
    this._helpersVisible = Boolean(visible);
    this.helpersGroup.visible = this._helpersVisible;
  }

  getHelpersVisible() {
    return this._helpersVisible;
  }

  setSelectedLightId(id, editingTarget = false) {
    this._selectedLightId = id && this._lights.has(id) ? id : null;
    this._editingTarget = Boolean(editingTarget && this._selectedLightId);
    this.updateHelpers();
  }

  getSelectedLightId() {
    return this._selectedLightId;
  }

  isEditingTarget() {
    return this._editingTarget;
  }

  getById(id) {
    return this._lights.get(id) || null;
  }

  listLights() {
    return Array.from(this._lights.values()).map(rec => this.serializeLight(rec));
  }

  /**
   * Serializes a single light record into a plain JSON object.
   */
  serializeLight(rec) {
    const { id, type, name, light } = rec;
    const base = {
      id,
      type,
      name,
      color: `#${light.color.getHexString()}`,
      intensity: light.intensity
    };

    if (type === 'hemisphere') {
      base.groundColor = `#${light.groundColor.getHexString()}`;
    }
    if (type === 'directional' || type === 'point' || type === 'spot') {
      base.position = [light.position.x, light.position.y, light.position.z];
      base.castShadow = Boolean(light.castShadow);
      base.shadowMapSize = light.shadow.mapSize.x;
      base.shadowBias = light.shadow.bias;
      base.shadowNormalBias = light.shadow.normalBias;
    }
    if (type === 'directional' || type === 'spot') {
      base.target = [
        light.target.position.x,
        light.target.position.y,
        light.target.position.z
      ];
    }
    if (type === 'directional') {
      base.shadowBounds = light.shadow.camera.right;
    }
    if (type === 'point' || type === 'spot') {
      base.distance = light.distance;
      base.decay = light.decay;
    }
    if (type === 'spot') {
      base.angle = light.angle;
      base.penumbra = light.penumbra;
    }
    return base;
  }

  /**
   * Updates properties of an existing light in-place.
   * @param {string} id
   * @param {object} patch
   */
  updateLightProperties(id, patch) {
    const rec = this._lights.get(id);
    if (!rec || !patch) return false;
    const { light, type } = rec;

    if (patch.name !== undefined) {
      rec.name = String(patch.name).trim() || rec.name;
      light.name = rec.name;
    }
    if (patch.color !== undefined) {
      light.color.set(patch.color);
    }
    if (patch.intensity !== undefined) {
      light.intensity = clamp(patch.intensity, 0, 500, light.intensity);
    }
    if (type === 'hemisphere' && patch.groundColor !== undefined) {
      light.groundColor.set(patch.groundColor);
    }
    if (patch.position && (type === 'directional' || type === 'point' || type === 'spot')) {
      const p = patch.position;
      if (Array.isArray(p)) light.position.set(Number(p[0]), Number(p[1]), Number(p[2]));
      else light.position.set(Number(p.x), Number(p.y), Number(p.z));
    }
    if (patch.target && (type === 'directional' || type === 'spot')) {
      const t = patch.target;
      if (Array.isArray(t)) light.target.position.set(Number(t[0]), Number(t[1]), Number(t[2]));
      else light.target.position.set(Number(t.x), Number(t.y), Number(t.z));
    }
    if ((type === 'point' || type === 'spot') && patch.distance !== undefined) {
      light.distance = clamp(patch.distance, 0, 200, light.distance);
    }
    if ((type === 'point' || type === 'spot') && patch.decay !== undefined) {
      light.decay = clamp(patch.decay, 0, 5, light.decay);
    }
    if (type === 'spot') {
      if (patch.angle !== undefined) {
        light.angle = clamp(patch.angle, 0.05, Math.PI / 2, light.angle);
      }
      if (patch.penumbra !== undefined) {
        light.penumbra = clamp(patch.penumbra, 0, 1, light.penumbra);
      }
    }

    this._applyShadowConfigToLight(rec, patch);
    this.updateHelpers();
    return true;
  }

  /**
   * Detaches a light (and its target & helper) without destroying its config (for Undo/Redo).
   */
  deleteLight(id) {
    const rec = this._lights.get(id);
    if (!rec) return null;

    const snapshot = this.serializeLight(rec);
    this._disposeHelperForRecord(rec);
    if (rec.light.target) {
      this.lightsGroup.remove(rec.light.target);
    }
    if (rec.light.shadow?.map) {
      rec.light.shadow.map.dispose();
    }
    this.lightsGroup.remove(rec.light);
    rec.light.dispose?.();
    this._lights.delete(id);

    if (this._selectedLightId === id) {
      this._selectedLightId = null;
      this._editingTarget = false;
    }
    return snapshot;
  }

  /**
   * Removes and disposes all lights in the scene.
   */
  clearAllLights() {
    for (const id of Array.from(this._lights.keys())) {
      this.deleteLight(id);
    }
    this._typeCounters.clear();
  }

  // =========================================================================
  // Global Shadow Controls
  // =========================================================================

  setShadowsEnabled(enabled) {
    this.shadowsEnabled = Boolean(enabled);
    this.renderer.shadowMap.enabled = this.shadowsEnabled;
    this.renderer.shadowMap.needsUpdate = true;
    this._shadowFloor.visible = this.shadowsEnabled;
  }

  setShadowQuality(quality) {
    const preset = SHADOW_QUALITY_PRESETS[quality];
    if (!preset) return;
    this.shadowQuality = quality;
    for (const rec of this._lights.values()) {
      this._applyShadowConfigToLight(rec, {
        shadowMapSize: preset.mapSize,
        shadowBias: preset.bias,
        shadowNormalBias: preset.normalBias
      });
    }
    this.renderer.shadowMap.needsUpdate = true;
  }

  // =========================================================================
  // Background Editor (Independent of scene.environment unless mode='environment')
  // =========================================================================

  _disposeBgTexture() {
    if (this._bgTexture) {
      this._bgTexture.dispose();
      this._bgTexture = null;
    }
  }

  _buildGradientTexture(topHex, bottomHex) {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0, topHex);
      grad.addColorStop(1, bottomHex);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 16, 256);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  /**
   * Updates background configuration without modifying scene.environment.
   * @param {object} patch
   */
  updateBackground(patch = {}) {
    this.background = { ...this.background, ...patch };
    if (patch.mode && patch.mode !== 'environment') {
      this.environment.syncBackground = false;
    } else if (patch.mode === 'environment') {
      this.environment.syncBackground = true;
    }
    return this._applyBackground();
  }

  /**
   * Uploads an image file as a persistent base64 Data URL background.
   * @param {File} file
   */
  uploadBackgroundImage(file) {
    if (!file || !file.type?.startsWith('image/')) {
      return Promise.reject(new Error('Please select a valid image file for the background.'));
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read background image file.'));
      reader.onload = async () => {
        try {
          const dataUrl = String(reader.result || '');
          await this.updateBackground({
            mode: 'image',
            visible: true,
            imageDataUrl: dataUrl,
            imageName: file.name
          });
          resolve({ success: true, name: file.name });
        } catch (err) {
          reject(err);
        }
      };
      reader.readAsDataURL(file);
    });
  }

  async _applyBackground() {
    const bg = this.background;

    if (!bg.visible) {
      this._disposeBgTexture();
      const lightTheme = document.body.classList.contains('light');
      this.scene.background = new THREE.Color(lightTheme ? 0xf4f4f5 : 0x0a0a0b);
      return;
    }

    if (bg.mode === 'environment') {
      this._disposeBgTexture();
      if (this._envRT?.texture) {
        this.scene.background = this._envRT.texture;
      } else {
        this.scene.background = new THREE.Color(bg.solidColor || '#0a0a0b');
      }
      return;
    }

    if (bg.mode === 'gradient') {
      this._disposeBgTexture();
      this._bgTexture = this._buildGradientTexture(
        bg.gradientTop || '#141418',
        bg.gradientBottom || '#08080a'
      );
      this.scene.background = this._bgTexture;
      return;
    }

    if (bg.mode === 'image' && bg.imageDataUrl) {
      return new Promise((resolve, reject) => {
        this._textureLoader.load(
          bg.imageDataUrl,
          tex => {
            this._disposeBgTexture();
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.needsUpdate = true;
            this._bgTexture = tex;
            this.scene.background = tex;
            resolve();
          },
          undefined,
          () => reject(new Error('Failed to decode background image.'))
        );
      });
    }

    // Default: solid color
    this._disposeBgTexture();
    this.scene.background = new THREE.Color(bg.solidColor || '#0a0a0b');
  }

  // =========================================================================
  // Environment & HDRI (RGBELoader + PMREMGenerator + Rotation & Intensity)
  // =========================================================================

  _disposeEnvRT() {
    if (this._envRT) {
      this._envRT.dispose();
      this._envRT = null;
    }
  }

  _disposeEnvSourceTexture() {
    if (this._envSourceTexture) {
      this._envSourceTexture.dispose();
      this._envSourceTexture = null;
    }
  }

  /**
   * Rebuilds the PMREM cubemap from either RoomEnvironment or the uploaded HDRI/image
   * applying the current Y-axis rotation (works natively in Three.js r160!).
   */
  _rebuildEnvironmentPMREM() {
    this._disposeEnvRT();

    if (this.environment.source === 'none') {
      this.scene.environment = null;
      if (this.background.mode === 'environment') {
        this._applyBackground();
      }
      return;
    }

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    const rotRad = THREE.MathUtils.degToRad(this.environment.rotation || 0);

    try {
      if (this.environment.source === 'custom' && this._envSourceTexture) {
        // Render equirectangular texture onto a rotated BackSide sphere inside a mini scene
        // so PMREMGenerator produces an accurately rotated cubemap in Three.js r160.
        const envScene = new THREE.Scene();
        const skyGeo = new THREE.SphereGeometry(10, 48, 32);
        const skyMat = new THREE.MeshBasicMaterial({
          map: this._envSourceTexture,
          side: THREE.BackSide
        });
        const skyMesh = new THREE.Mesh(skyGeo, skyMat);
        skyMesh.rotation.y = rotRad;
        envScene.add(skyMesh);

        this._envRT = pmrem.fromScene(envScene, 0.01);
        skyGeo.dispose();
        skyMat.dispose();
      } else {
        const roomEnv = new RoomEnvironment();
        roomEnv.rotation.y = rotRad;
        this._envRT = pmrem.fromScene(roomEnv, 0.04);
        roomEnv.dispose();
      }

      this.scene.environment = this._envRT.texture;
    } finally {
      pmrem.dispose();
    }

    this.objectManager.setEnvironmentIntensity(this.environment.intensity);

    if (this.environment.syncBackground || this.background.mode === 'environment') {
      this.background.mode = 'environment';
      this._applyBackground();
    }
  }

  /**
   * Loads an HDR (.hdr) or standard equirectangular image (.png/.jpg/.webp) from a File.
   * Persists the raw file as a base64 Data URL for Save/Load & Undo/Redo.
   * @param {File} file
   */
  uploadEnvironmentFile(file) {
    if (!file) {
      return Promise.reject(new Error('No environment file selected.'));
    }
    const lowerName = (file.name || '').toLowerCase();
    const isHDR = lowerName.endsWith('.hdr');
    const isImage = file.type?.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(lowerName);

    if (!isHDR && !isImage) {
      return Promise.reject(
        new Error('Unsupported environment format. Upload a .hdr, .png, .jpg, or .webp file.')
      );
    }

    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error(`Failed to read "${file.name}".`));
      reader.onload = async () => {
        try {
          const dataUrl = String(reader.result || '');
          await this.loadEnvironmentFromDataURL(dataUrl, {
            fileName: file.name,
            isHDR
          });
          resolve({ success: true, name: file.name, isHDR });
        } catch (err) {
          reject(err);
        }
      };
      reader.readAsDataURL(file);
    });
  }

  /**
   * Decodes an HDR (.hdr) or image Data URL into an equirectangular texture and rebuilds PMREM.
   * @param {string} dataUrl
   * @param {{ fileName?: string, isHDR?: boolean }} [meta]
   */
  async loadEnvironmentFromDataURL(dataUrl, meta = {}) {
    const isHDR = Boolean(meta.isHDR);
    const fileName = meta.fileName || (isHDR ? 'environment.hdr' : 'environment.png');

    let sourceTex;
    if (isHDR) {
      const buffer = dataUrlToArrayBuffer(dataUrl);
      const parsed = this._rgbeLoader.parse(buffer);
      if (!parsed || !parsed.data) {
        throw new Error(`Invalid HDR file "${fileName}".`);
      }
      sourceTex = new THREE.DataTexture(
        parsed.data,
        parsed.width,
        parsed.height,
        THREE.RGBAFormat,
        parsed.type
      );
      sourceTex.mapping = THREE.EquirectangularReflectionMapping;
      sourceTex.minFilter = THREE.LinearFilter;
      sourceTex.magFilter = THREE.LinearFilter;
      sourceTex.flipY = true;
      sourceTex.needsUpdate = true;
    } else {
      sourceTex = await new Promise((resolve, reject) => {
        this._textureLoader.load(
          dataUrl,
          tex => {
            tex.mapping = THREE.EquirectangularReflectionMapping;
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.needsUpdate = true;
            resolve(tex);
          },
          undefined,
          () => reject(new Error(`Failed to decode environment image "${fileName}".`))
        );
      });
    }

    this._disposeEnvSourceTexture();
    this._envSourceTexture = sourceTex;
    this.environment = {
      ...this.environment,
      source: 'custom',
      dataUrl,
      fileName,
      isHDR
    };
    this._rebuildEnvironmentPMREM();
  }

  /**
   * Updates environment intensity, rotation, source, or syncBackground flag.
   * @param {object} patch
   */
  updateEnvironment(patch = {}) {
    const prevRot = this.environment.rotation;
    const prevSource = this.environment.source;
    this.environment = { ...this.environment, ...patch };

    if (patch.intensity !== undefined) {
      this.environment.intensity = clamp(patch.intensity, 0, 3, 1.0);
      this.objectManager.setEnvironmentIntensity(this.environment.intensity);
    }

    if (patch.source === 'none' || patch.source === 'studio') {
      this._disposeEnvSourceTexture();
      this.environment.dataUrl = null;
      this.environment.fileName = null;
      this.environment.isHDR = false;
    }

    if (
      patch.rotation !== undefined ||
      patch.source !== undefined ||
      prevRot !== this.environment.rotation ||
      prevSource !== this.environment.source
    ) {
      this.environment.rotation = clamp(this.environment.rotation, 0, 360, 0);
      this._rebuildEnvironmentPMREM();
    }

    if (patch.syncBackground !== undefined) {
      if (patch.syncBackground) {
        this.background.mode = 'environment';
        this.background.visible = true;
      } else if (this.background.mode === 'environment') {
        this.background.mode = 'solid';
      }
      this._applyBackground();
    }
  }

  /**
   * Removes the active environment map completely (or resets to studio if resetToStudio=true).
   */
  removeEnvironment(resetToStudio = false) {
    this.updateEnvironment({
      source: resetToStudio ? 'studio' : 'none',
      syncBackground: false
    });
  }

  // =========================================================================
  // Lighting Presets & Full Serialization
  // =========================================================================

  /**
   * Applies one of the built-in lighting presets.
   * @param {string} presetId
   */
  applyPreset(presetId) {
    const preset = LIGHTING_PRESETS[presetId];
    if (!preset) return false;

    this._activePreset = presetId;
    this.clearAllLights();

    for (const lightCfg of preset.lights) {
      this.createLight(lightCfg.type, lightCfg);
    }

    this.setShadowsEnabled(preset.shadowsEnabled);
    this.setShadowQuality(preset.shadowQuality || 'medium');

    this.background = {
      ...this.background,
      ...preset.background,
      imageDataUrl: null,
      imageName: null
    };
    this._disposeEnvSourceTexture();
    this.environment = {
      ...this.environment,
      ...preset.environment,
      dataUrl: null,
      fileName: null,
      isHDR: false
    };

    this._rebuildEnvironmentPMREM();
    this._applyBackground();
    this.updateHelpers();
    return true;
  }

  /**
   * Serializes the entire lighting, shadow, background, and environment state for Save/Load & Undo/Redo.
   */
  serialize() {
    return {
      activePreset: this._activePreset,
      helpersVisible: this._helpersVisible,
      shadowsEnabled: this.shadowsEnabled,
      shadowQuality: this.shadowQuality,
      background: { ...this.background },
      environment: { ...this.environment },
      lights: this.listLights()
    };
  }

  /**
   * Restores the full lighting, shadow, background, and environment state from serialized JSON.
   * @param {object} data
   */
  async deserialize(data) {
    if (!data || typeof data !== 'object') return;

    this._activePreset = data.activePreset || null;
    this.clearAllLights();

    if (Array.isArray(data.lights)) {
      for (const lCfg of data.lights) {
        if (LIGHT_TYPES.includes(lCfg.type)) {
          this.createLight(lCfg.type, lCfg);
        }
      }
    }

    if (data.helpersVisible !== undefined) {
      this.setHelpersVisible(data.helpersVisible);
    }
    if (data.shadowsEnabled !== undefined) {
      this.setShadowsEnabled(data.shadowsEnabled);
    }
    if (data.shadowQuality && SHADOW_QUALITY_PRESETS[data.shadowQuality]) {
      this.shadowQuality = data.shadowQuality;
    }

    if (data.background) {
      this.background = { ...this.background, ...data.background };
    }

    if (data.environment) {
      const env = data.environment;
      this.environment = { ...this.environment, ...env };
      if (env.source === 'custom' && env.dataUrl) {
        try {
          await this.loadEnvironmentFromDataURL(env.dataUrl, {
            fileName: env.fileName,
            isHDR: env.isHDR
          });
        } catch {
          this.environment.source = 'studio';
          this._rebuildEnvironmentPMREM();
        }
      } else {
        this._disposeEnvSourceTexture();
        this._rebuildEnvironmentPMREM();
      }
    }

    await this._applyBackground();
    this.updateHelpers();
  }

  dispose() {
    this.clearAllLights();
    this._disposeBgTexture();
    this._disposeEnvRT();
    this._disposeEnvSourceTexture();
    this._iconGeo.dispose();
    this._targetGeo.dispose();
    this._shadowFloorGeo.dispose();
    this._shadowFloorMat.dispose();
  }
}
