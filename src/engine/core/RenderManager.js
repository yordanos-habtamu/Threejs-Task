import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export const ANIMATION_MODES = [
  { id: 'orbit', label: 'Camera Orbit (360°)' },
  { id: 'turntable', label: 'Object Turntable' },
  { id: 'float', label: 'Hero Float' },
  { id: 'dolly', label: 'Cinematic Dolly' },
  { id: 'none', label: 'Static Camera' }
];

export const BACKDROP_PRESETS = [
  { id: 'current', label: 'Keep World Background' },
  { id: 'studio-dark', label: 'Dark Studio' },
  { id: 'studio-light', label: 'White Cyclorama' },
  { id: 'sunset-sky', label: 'Sunset Gradient' },
  { id: 'transparent', label: 'Transparent (PNG)' }
];

export const TONE_MAPPINGS = [
  { id: 'aces', label: 'ACES Filmic', value: THREE.ACESFilmicToneMapping },
  { id: 'reinhard', label: 'Reinhard', value: THREE.ReinhardToneMapping },
  { id: 'cineon', label: 'Cineon', value: THREE.CineonToneMapping },
  { id: 'linear', label: 'Linear', value: THREE.LinearToneMapping }
];

export const EXPORT_RESOLUTIONS = [
  { id: 'viewport', label: 'Viewport Size', width: 0, height: 0 },
  { id: '1080p', label: '1920 × 1080 (Full HD)', width: 1920, height: 1080 },
  { id: '1440p', label: '2560 × 1440 (2K)', width: 2560, height: 1440 },
  { id: '4k', label: '3840 × 2160 (4K)', width: 3840, height: 2160 }
];

function createGradientTexture(topHex, midHex, bottomHex) {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, topHex);
  grad.addColorStop(0.55, midHex);
  grad.addColorStop(1, bottomHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 4, 512);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Manages Showcase / Render Mode, turntable & camera animations,
 * studio backdrops & floor, post-processing (UnrealBloom), and
 * high-resolution PNG / animated WebM video export.
 */
export class RenderManager {
  /**
   * @param {object} deps
   * @param {THREE.Scene} deps.scene
   * @param {THREE.PerspectiveCamera} deps.camera
   * @param {THREE.WebGLRenderer} deps.renderer
   * @param {import('three/examples/jsm/controls/OrbitControls.js').OrbitControls} deps.orbit
   * @param {THREE.Group} deps.objectsGroup
   * @param {THREE.Object3D} deps.grid
   * @param {THREE.Object3D} deps.axesHelper
   * @param {import('./LightingManager.js').LightingManager} deps.lightingManager
   * @param {function} [deps.onStateChange]
   */
  constructor({
    scene,
    camera,
    renderer,
    orbit,
    objectsGroup,
    grid,
    axesHelper,
    lightingManager,
    onStateChange = null
  }) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.orbit = orbit;
    this.objectsGroup = objectsGroup;
    this.grid = grid;
    this.axesHelper = axesHelper;
    this.lightingManager = lightingManager;
    this.onStateChange = onStateChange;

    this.showcaseActive = false;
    this.playing = false;
    this.recording = false;
    this.recordingProgress = 0;

    this.settings = {
      animationMode: 'orbit',
      speed: 0.45, // radians per second base
      backdrop: 'studio-dark',
      floorEnabled: true,
      bloomEnabled: false,
      bloomStrength: 0.45,
      bloomThreshold: 0.75,
      bloomRadius: 0.4,
      exposure: 1.0,
      toneMapping: 'aces',
      fov: 45,
      resolution: '1080p',
      videoDuration: 6
    };

    // Saved editor state restored on exitShowcaseMode()
    this._savedState = null;
    this._animElapsed = 0;
    this._origObjectsRotY = 0;
    this._origObjectsPosY = 0;
    this._dollyBaseDist = 10;
    this._activeBackdropTex = null;

    // Studio floor stage (kept outside objectsGroup)
    this._stageGroup = new THREE.Group();
    this._stageGroup.name = '__ShowcaseStageGroup';
    this._stageGroup.visible = false;
    const floorGeo = new THREE.CircleGeometry(18, 64);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x111114,
      roughness: 0.45,
      metalness: 0.15
    });
    this._studioFloor = new THREE.Mesh(floorGeo, floorMat);
    this._studioFloor.rotation.x = -Math.PI / 2;
    this._studioFloor.receiveShadow = true;
    this._stageGroup.add(this._studioFloor);
    this.scene.add(this._stageGroup);

    // Post-processing pipeline (created lazily when needed or on init)
    this._composer = null;
    this._bloomPass = null;
    this._initComposer();

    // MediaRecorder state
    this._mediaRecorder = null;
    this._recordChunks = [];
    this._recordTimer = null;
    this._recordInterval = null;
  }

  _initComposer() {
    const size = this.renderer.getSize(new THREE.Vector2());
    const composer = new EffectComposer(this.renderer);
    const renderPass = new RenderPass(this.scene, this.camera);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(size.x || window.innerWidth, size.y || window.innerHeight),
      this.settings.bloomStrength,
      this.settings.bloomRadius,
      this.settings.bloomThreshold
    );
    const outputPass = new OutputPass();

    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);

    this._composer = composer;
    this._bloomPass = bloomPass;
  }

  resize(width, height) {
    if (this._composer) {
      this._composer.setSize(width, height);
    }
    if (this._bloomPass) {
      this._bloomPass.resolution.set(width, height);
    }
  }

  getSettings() {
    return { ...this.settings };
  }

  isShowcaseActive() {
    return this.showcaseActive;
  }

  isPlaying() {
    return this.playing;
  }

  isRecording() {
    return this.recording;
  }

  /**
   * Computes bounding box of all visible scene objects for hero framing & floor placement.
   */
  _computeSceneBounds() {
    const box = new THREE.Box3();
    this.objectsGroup.updateMatrixWorld(true);
    this.objectsGroup.traverse(node => {
      if (node.isMesh && node.visible) {
        box.expandByObject(node);
      }
    });
    if (box.isEmpty()) {
      box.setFromCenterAndSize(new THREE.Vector3(0, 1, 0), new THREE.Vector3(3, 3, 3));
    }
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);
    const radius = Math.max(size.length() * 0.5, 1.2);
    return { box, center, size, radius };
  }

  /**
   * Auto-frames the camera onto the scene objects at a pleasing 3/4 hero angle.
   */
  frameModel() {
    const { box, center, radius } = this._computeSceneBounds();
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const dist = Math.max(radius / Math.sin(fovRad * 0.5) * 1.15, 4.5);

    this.orbit.target.copy(center);
    this.camera.position.set(
      center.x + dist * 0.68,
      center.y + dist * 0.42,
      center.z + dist * 0.68
    );
    this.camera.lookAt(center);
    this.orbit.update();

    this._dollyBaseDist = this.camera.position.distanceTo(center);
    this._studioFloor.position.set(center.x, box.min.y - 0.01, center.z);
  }

  /**
   * Enters Showcase Mode: hides editor helpers, applies backdrop & studio floor,
   * sets hero FOV/exposure, frames the model, and starts animation if enabled.
   */
  enterShowcaseMode() {
    if (this.showcaseActive) return { success: true };

    this._savedState = {
      gridVisible: this.grid ? this.grid.visible : true,
      axesVisible: this.axesHelper ? this.axesHelper.visible : true,
      helpersVisible: this.lightingManager.helpersVisible,
      background: this.scene.background,
      fov: this.camera.fov,
      exposure: this.renderer.toneMappingExposure,
      toneMapping: this.renderer.toneMapping,
      camPos: this.camera.position.clone(),
      orbitTarget: this.orbit.target.clone(),
      objectsRotY: this.objectsGroup.rotation.y,
      objectsPosY: this.objectsGroup.position.y
    };

    this._origObjectsRotY = this.objectsGroup.rotation.y;
    this._origObjectsPosY = this.objectsGroup.position.y;
    this._animElapsed = 0;

    if (this.grid) this.grid.visible = false;
    if (this.axesHelper) this.axesHelper.visible = false;
    this.lightingManager.setHelpersVisible(false);

    this.showcaseActive = true;
    this._applyLookSettings();
    this._applyBackdrop();
    this.frameModel();

    if (this.settings.animationMode !== 'none') {
      this.playing = true;
    }

    this.onStateChange?.();
    return { success: true };
  }

  /**
   * Exits Showcase Mode and restores original editor helpers, background, camera, and transforms.
   */
  exitShowcaseMode() {
    if (!this.showcaseActive) return { success: true };

    if (this.recording) {
      this.stopVideoRecording();
    }

    this.playing = false;
    this.showcaseActive = false;

    // Reset temporary turntable/float offsets
    this.objectsGroup.rotation.y = this._origObjectsRotY;
    this.objectsGroup.position.y = this._origObjectsPosY;
    this._stageGroup.visible = false;
    this._disposeBackdropTexture();

    if (this._savedState) {
      if (this.grid) this.grid.visible = this._savedState.gridVisible;
      if (this.axesHelper) this.axesHelper.visible = this._savedState.axesVisible;
      this.lightingManager.setHelpersVisible(this._savedState.helpersVisible);
      this.scene.background = this._savedState.background;
      this.renderer.setClearAlpha(1);
      this.camera.fov = this._savedState.fov;
      this.camera.updateProjectionMatrix();
      this.camera.position.copy(this._savedState.camPos);
      this.orbit.target.copy(this._savedState.orbitTarget);
      this.orbit.update();
      this.renderer.toneMappingExposure = this._savedState.exposure;
      this.renderer.toneMapping = this._savedState.toneMapping;
      this._savedState = null;
    }

    this.onStateChange?.();
    return { success: true };
  }

  togglePlay() {
    if (!this.showcaseActive) {
      this.enterShowcaseMode();
    }
    this.playing = !this.playing;
    if (!this.playing) {
      // Keep current frame paused cleanly
    }
    this.onStateChange?.();
    return this.playing;
  }

  updateSettings(patch = {}) {
    if (patch.animationMode && ANIMATION_MODES.some(m => m.id === patch.animationMode)) {
      // Reset object transform before switching animation mode
      if (this.showcaseActive) {
        this.objectsGroup.rotation.y = this._origObjectsRotY;
        this.objectsGroup.position.y = this._origObjectsPosY;
      }
      this.settings.animationMode = patch.animationMode;
    }
    if (patch.speed !== undefined) {
      const s = Number(patch.speed);
      if (Number.isFinite(s)) this.settings.speed = Math.max(0.05, Math.min(2.5, s));
    }
    if (patch.backdrop && BACKDROP_PRESETS.some(b => b.id === patch.backdrop)) {
      this.settings.backdrop = patch.backdrop;
      if (this.showcaseActive) this._applyBackdrop();
    }
    if (patch.floorEnabled !== undefined) {
      this.settings.floorEnabled = Boolean(patch.floorEnabled);
      if (this.showcaseActive) this._applyBackdrop();
    }
    if (patch.bloomEnabled !== undefined) {
      this.settings.bloomEnabled = Boolean(patch.bloomEnabled);
    }
    if (patch.bloomStrength !== undefined) {
      const v = Number(patch.bloomStrength);
      if (Number.isFinite(v)) this.settings.bloomStrength = Math.max(0, Math.min(2.5, v));
    }
    if (patch.bloomThreshold !== undefined) {
      const v = Number(patch.bloomThreshold);
      if (Number.isFinite(v)) this.settings.bloomThreshold = Math.max(0, Math.min(1.5, v));
    }
    if (patch.exposure !== undefined) {
      const v = Number(patch.exposure);
      if (Number.isFinite(v)) this.settings.exposure = Math.max(0.2, Math.min(3.0, v));
    }
    if (patch.toneMapping && TONE_MAPPINGS.some(t => t.id === patch.toneMapping)) {
      this.settings.toneMapping = patch.toneMapping;
    }
    if (patch.fov !== undefined) {
      const v = Number(patch.fov);
      if (Number.isFinite(v)) this.settings.fov = Math.max(20, Math.min(85, v));
    }
    if (patch.resolution && EXPORT_RESOLUTIONS.some(r => r.id === patch.resolution)) {
      this.settings.resolution = patch.resolution;
    }
    if (patch.videoDuration !== undefined) {
      const d = Number(patch.videoDuration);
      if (Number.isFinite(d)) this.settings.videoDuration = Math.max(2, Math.min(20, d));
    }

    this._applyLookSettings();
    this.onStateChange?.();
  }

  _applyLookSettings() {
    if (this._bloomPass) {
      this._bloomPass.strength = this.settings.bloomStrength;
      this._bloomPass.threshold = this.settings.bloomThreshold;
      this._bloomPass.radius = this.settings.bloomRadius;
    }

    if (this.showcaseActive) {
      this.renderer.toneMappingExposure = this.settings.exposure;
      const tm = TONE_MAPPINGS.find(t => t.id === this.settings.toneMapping);
      if (tm) this.renderer.toneMapping = tm.value;
      if (Math.abs(this.camera.fov - this.settings.fov) > 0.01) {
        this.camera.fov = this.settings.fov;
        this.camera.updateProjectionMatrix();
      }
    }
  }

  _disposeBackdropTexture() {
    if (this._activeBackdropTex) {
      this._activeBackdropTex.dispose();
      this._activeBackdropTex = null;
    }
  }

  _applyBackdrop() {
    this._disposeBackdropTexture();
    const { box, center } = this._computeSceneBounds();
    this._studioFloor.position.set(center.x, box.min.y - 0.01, center.z);

    const mode = this.settings.backdrop;
    if (mode === 'current') {
      this.scene.background = this._savedState?.background ?? new THREE.Color(0x0a0a0b);
      this.renderer.setClearAlpha(1);
      this._stageGroup.visible = this.settings.floorEnabled;
      this._studioFloor.material.color.set(0x141418);
    } else if (mode === 'studio-dark') {
      this._activeBackdropTex = createGradientTexture('#1c1c22', '#101014', '#070709');
      this.scene.background = this._activeBackdropTex;
      this.renderer.setClearAlpha(1);
      this._stageGroup.visible = this.settings.floorEnabled;
      this._studioFloor.material.color.set(0x121216);
    } else if (mode === 'studio-light') {
      this._activeBackdropTex = createGradientTexture('#f4f4f6', '#e4e4e8', '#d4d4dc');
      this.scene.background = this._activeBackdropTex;
      this.renderer.setClearAlpha(1);
      this._stageGroup.visible = this.settings.floorEnabled;
      this._studioFloor.material.color.set(0xe8e8ec);
    } else if (mode === 'sunset-sky') {
      this._activeBackdropTex = createGradientTexture('#1d2b53', '#8c3b4a', '#f59e56');
      this.scene.background = this._activeBackdropTex;
      this.renderer.setClearAlpha(1);
      this._stageGroup.visible = this.settings.floorEnabled;
      this._studioFloor.material.color.set(0x1a1518);
    } else if (mode === 'transparent') {
      this.scene.background = null;
      this.renderer.setClearAlpha(0);
      this._stageGroup.visible = false;
    }
  }

  /**
   * Advances showcase animation and renders the frame (via EffectComposer if bloom is on).
   * Called each animation frame from main.js.
   * @param {number} dt - delta time in seconds
   */
  renderFrame(dt) {
    if (this.showcaseActive && this.playing && this.settings.animationMode !== 'none') {
      const clampedDt = Math.min(dt, 0.1);
      this._animElapsed += clampedDt;
      const speed = this.settings.speed;
      const target = this.orbit.target;

      if (this.settings.animationMode === 'orbit') {
        const offset = this.camera.position.clone().sub(target);
        offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), speed * clampedDt);
        this.camera.position.copy(target).add(offset);
        this.camera.lookAt(target);
      } else if (this.settings.animationMode === 'turntable') {
        this.objectsGroup.rotation.y += speed * clampedDt;
      } else if (this.settings.animationMode === 'float') {
        this.objectsGroup.rotation.y += speed * 0.7 * clampedDt;
        this.objectsGroup.position.y =
          this._origObjectsPosY + Math.sin(this._animElapsed * 1.8) * 0.25;
      } else if (this.settings.animationMode === 'dolly') {
        const offset = this.camera.position.clone().sub(target);
        offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), speed * 0.45 * clampedDt);
        const factor = 1 + Math.sin(this._animElapsed * 0.8) * 0.16;
        offset.setLength(Math.max(3.5, this._dollyBaseDist * factor));
        this.camera.position.copy(target).add(offset);
        this.camera.lookAt(target);
      }
    }

    if (this.showcaseActive && this.settings.bloomEnabled && this._composer) {
      this._composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  /**
   * Renders a high-resolution PNG snapshot of the current scene and triggers download.
   * Returns { success, dataUrl, width, height }.
   * @param {{ download?: boolean }} [options]
   */
  renderImage({ download = true } = {}) {
    const resSpec =
      EXPORT_RESOLUTIONS.find(r => r.id === this.settings.resolution) ||
      EXPORT_RESOLUTIONS[0];

    const origSize = this.renderer.getSize(new THREE.Vector2());
    const origPixelRatio = this.renderer.getPixelRatio();
    const origAspect = this.camera.aspect;

    const outW = resSpec.width > 0 ? resSpec.width : origSize.x;
    const outH = resSpec.height > 0 ? resSpec.height : origSize.y;

    try {
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(outW, outH, false);
      this.camera.aspect = outW / outH;
      this.camera.updateProjectionMatrix();
      this.resize(outW, outH);

      if (this.showcaseActive && this.settings.bloomEnabled && this._composer) {
        this._composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }

      const dataUrl = this.renderer.domElement.toDataURL('image/png');

      if (download) {
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = `render-${Date.now()}.png`;
        a.click();
      }

      return { success: true, dataUrl, width: outW, height: outH };
    } catch (err) {
      return { success: false, error: err.message || 'PNG render failed.' };
    } finally {
      this.renderer.setPixelRatio(origPixelRatio);
      this.renderer.setSize(origSize.x, origSize.y, false);
      this.camera.aspect = origAspect;
      this.camera.updateProjectionMatrix();
      this.resize(origSize.x, origSize.y);
      this.renderFrame(0);
    }
  }

  /**
   * Records a WebM video of the animated showcase using MediaRecorder + canvas.captureStream.
   * @returns {{ success: boolean, error?: string }}
   */
  startVideoRecording({ onComplete = null } = {}) {
    if (this.recording) {
      return { success: false, error: 'Recording already in progress.' };
    }
    if (typeof MediaRecorder === 'undefined' || !this.renderer.domElement.captureStream) {
      return {
        success: false,
        error: 'Video recording (MediaRecorder / captureStream) is not supported in this browser.'
      };
    }

    if (!this.showcaseActive) {
      this.enterShowcaseMode();
    }
    if (this.settings.animationMode === 'none') {
      this.settings.animationMode = 'orbit';
    }
    this.playing = true;

    const stream = this.renderer.domElement.captureStream(30);
    const mimeCandidates = [
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm'
    ];
    const mimeType = mimeCandidates.find(m => MediaRecorder.isTypeSupported(m)) || '';

    this._recordChunks = [];
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    this._mediaRecorder = recorder;
    this.recording = true;
    this.recordingProgress = 0;

    const durationMs = this.settings.videoDuration * 1000;
    const startTime = performance.now();

    recorder.ondataavailable = e => {
      if (e.data && e.data.size > 0) {
        this._recordChunks.push(e.data);
      }
    };

    recorder.onstop = () => {
      clearInterval(this._recordInterval);
      clearTimeout(this._recordTimer);
      this.recording = false;
      this.recordingProgress = 1;

      const blob = new Blob(this._recordChunks, { type: mimeType || 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `showcase-${Date.now()}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);

      this.onStateChange?.();
      onComplete?.({ success: true, size: blob.size, type: blob.type });
    };

    recorder.start(200);

    this._recordInterval = setInterval(() => {
      this.recordingProgress = Math.min(1, (performance.now() - startTime) / durationMs);
      this.onStateChange?.();
    }, 150);

    this._recordTimer = setTimeout(() => {
      this.stopVideoRecording();
    }, durationMs);

    this.onStateChange?.();
    return { success: true };
  }

  stopVideoRecording() {
    clearInterval(this._recordInterval);
    clearTimeout(this._recordTimer);
    if (this._mediaRecorder && this._mediaRecorder.state !== 'inactive') {
      this._mediaRecorder.stop();
    } else {
      this.recording = false;
      this.onStateChange?.();
    }
  }
}
