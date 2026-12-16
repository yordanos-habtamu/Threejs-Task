import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * Self-contained 3D Material Preview viewport with Sphere/Cube toggle,
 * OrbitControls, RoomEnvironment PBR lighting, and on-demand rendering.
 * Keeps all WebGL resources completely isolated from the main editing scene.
 */
export class MaterialPreview {
  /**
   * @param {HTMLElement} containerEl
   */
  constructor(containerEl) {
    this.containerEl = containerEl;
    this.shape = 'sphere';
    this._renderPending = false;
    this._previewMaterial = null;
    this._disposed = false;

    this._init();
  }

  _init() {
    if (!this.containerEl) return;

    const width = Math.max(180, this.containerEl.clientWidth || 280);
    const height = Math.max(140, this.containerEl.clientHeight || 160);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x121214);

    this.camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    this.camera.position.set(0, 0.35, 3.1);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.containerEl.innerHTML = '';
    this.containerEl.appendChild(this.renderer.domElement);

    // Studio environment lighting for realistic metals, clearcoat, and glass transmission
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new RoomEnvironment();
    this._envRT = pmrem.fromScene(envScene, 0.04);
    this.scene.environment = this._envRT.texture;
    envScene.dispose();
    pmrem.dispose();

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.2);
    keyLight.position.set(4, 5, 4);
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xffffff, 0.4);
    fillLight.position.set(-4, -2, -3);
    this.scene.add(fillLight);

    // Subtle background plane behind the object so transmission/opacity are clearly visible
    this._backdrop = this._createBackdrop();
    this.scene.add(this._backdrop);

    // Preview geometries
    this._sphereGeo = new THREE.SphereGeometry(0.95, 48, 36);
    this._cubeGeo = new THREE.BoxGeometry(1.35, 1.35, 1.35);

    this._previewMaterial = new THREE.MeshStandardMaterial({
      color: 0xd4d4d8,
      roughness: 0.5,
      metalness: 0.0
    });

    this.mesh = new THREE.Mesh(this._sphereGeo, this._previewMaterial);
    this.scene.add(this.mesh);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enablePan = false;
    this.controls.enableDamping = false;
    this.controls.minDistance = 1.8;
    this.controls.maxDistance = 6;
    this.controls.addEventListener('change', () => this.requestRender());

    this.requestRender();
  }

  /**
   * Builds a subtle matte checkered backdrop behind the preview mesh so
   * glass transmission and alpha transparency read clearly.
   */
  _createBackdrop() {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#141417';
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = '#1f1f24';
      ctx.fillRect(0, 0, size / 2, size / 2);
      ctx.fillRect(size / 2, size / 2, size / 2, size / 2);
    }
    this._backdropTex = new THREE.CanvasTexture(canvas);
    this._backdropTex.wrapS = THREE.RepeatWrapping;
    this._backdropTex.wrapT = THREE.RepeatWrapping;
    this._backdropTex.repeat.set(8, 8);

    this._backdropGeo = new THREE.PlaneGeometry(14, 14);
    this._backdropMat = new THREE.MeshBasicMaterial({
      map: this._backdropTex,
      depthWrite: true
    });
    const plane = new THREE.Mesh(this._backdropGeo, this._backdropMat);
    plane.position.set(0, 0, -2.6);
    return plane;
  }

  /**
   * Switches between 'sphere' and 'cube' preview meshes.
   * @param {'sphere'|'cube'} shape
   */
  setShape(shape) {
    if (!this.mesh) return;
    this.shape = shape === 'cube' ? 'cube' : 'sphere';
    this.mesh.geometry = this.shape === 'cube' ? this._cubeGeo : this._sphereGeo;
    this.requestRender();
  }

  /**
   * Updates the preview material from a source Three.js material.
   * Updates properties in-place when the material type matches to avoid
   * cloning/disposing and shader recompilation during continuous slider drags.
   * @param {THREE.Material | null} sourceMaterial
   */
  syncFromMaterial(sourceMaterial) {
    if (!this.mesh || this._disposed) return;

    if (
      sourceMaterial &&
      this._previewMaterial &&
      this._previewMaterial.type === sourceMaterial.type
    ) {
      const dst = this._previewMaterial;
      let needsRecompile = false;

      if (dst.color && sourceMaterial.color) dst.color.copy(sourceMaterial.color);
      if ('opacity' in dst && 'opacity' in sourceMaterial) dst.opacity = sourceMaterial.opacity;
      if (dst.transparent !== sourceMaterial.transparent) {
        dst.transparent = sourceMaterial.transparent;
        needsRecompile = true;
      }

      if ('roughness' in dst && 'roughness' in sourceMaterial) {
        dst.roughness = sourceMaterial.roughness;
      }
      if ('metalness' in dst && 'metalness' in sourceMaterial) {
        dst.metalness = sourceMaterial.metalness;
      }
      if (dst.emissive && sourceMaterial.emissive) {
        dst.emissive.copy(sourceMaterial.emissive);
      }
      if ('emissiveIntensity' in dst && 'emissiveIntensity' in sourceMaterial) {
        dst.emissiveIntensity = sourceMaterial.emissiveIntensity;
      }

      if ('clearcoat' in dst && 'clearcoat' in sourceMaterial) {
        if ((dst.clearcoat > 0) !== (sourceMaterial.clearcoat > 0)) needsRecompile = true;
        dst.clearcoat = sourceMaterial.clearcoat;
      }
      if ('clearcoatRoughness' in dst && 'clearcoatRoughness' in sourceMaterial) {
        dst.clearcoatRoughness = sourceMaterial.clearcoatRoughness;
      }
      if ('transmission' in dst && 'transmission' in sourceMaterial) {
        if ((dst.transmission > 0) !== (sourceMaterial.transmission > 0)) needsRecompile = true;
        dst.transmission = sourceMaterial.transmission;
      }
      if ('thickness' in dst && 'thickness' in sourceMaterial) {
        dst.thickness = sourceMaterial.thickness;
      }
      if ('ior' in dst && 'ior' in sourceMaterial) {
        dst.ior = sourceMaterial.ior;
      }
      if ('sheen' in dst && 'sheen' in sourceMaterial) {
        if ((dst.sheen > 0) !== (sourceMaterial.sheen > 0)) needsRecompile = true;
        dst.sheen = sourceMaterial.sheen;
      }
      if (dst.sheenColor && sourceMaterial.sheenColor) {
        dst.sheenColor.copy(sourceMaterial.sheenColor);
      }
      if ('sheenRoughness' in dst && 'sheenRoughness' in sourceMaterial) {
        dst.sheenRoughness = sourceMaterial.sheenRoughness;
      }

      const mapSlots = ['map', 'roughnessMap', 'metalnessMap', 'normalMap', 'aoMap', 'emissiveMap'];
      for (const slot of mapSlots) {
        if (slot in dst && slot in sourceMaterial && dst[slot] !== sourceMaterial[slot]) {
          dst[slot] = sourceMaterial[slot];
          needsRecompile = true;
        }
      }

      if (needsRecompile) {
        dst.needsUpdate = true;
      }

      this.requestRender();
      return;
    }

    const oldPreviewMat = this._previewMaterial;
    if (sourceMaterial) {
      this._previewMaterial = sourceMaterial.clone();
    } else {
      this._previewMaterial = new THREE.MeshStandardMaterial({
        color: 0x3f3f46,
        roughness: 0.6,
        metalness: 0.0
      });
    }

    this.mesh.material = this._previewMaterial;
    if (oldPreviewMat && oldPreviewMat !== this._previewMaterial) {
      oldPreviewMat.dispose();
    }

    this.requestRender();
  }

  /**
   * Updates preview canvas dimensions when the Material tab becomes visible or resizes.
   */
  resize() {
    if (!this.containerEl || !this.renderer || this._disposed) return;
    const width = this.containerEl.clientWidth;
    const height = this.containerEl.clientHeight;
    if (width <= 0 || height <= 0) return;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.requestRender();
  }

  /**
   * Schedules a single coalesced frame render (zero idle animation loop overhead).
   */
  requestRender() {
    if (this._renderPending || this._disposed || !this.renderer) return;
    this._renderPending = true;
    requestAnimationFrame(() => {
      this._renderPending = false;
      if (this._disposed || !this.renderer) return;
      this.controls?.update();
      this.renderer.render(this.scene, this.camera);
    });
  }

  dispose() {
    this._disposed = true;
    this.controls?.dispose();
    this._sphereGeo?.dispose();
    this._cubeGeo?.dispose();
    this._previewMaterial?.dispose();
    this._backdropGeo?.dispose();
    this._backdropMat?.dispose();
    this._backdropTex?.dispose();
    this._envRT?.dispose();
    this.renderer?.dispose();
  }
}
