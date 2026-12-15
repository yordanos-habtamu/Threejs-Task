import {
  ANIMATION_MODES,
  BACKDROP_PRESETS,
  TONE_MAPPINGS,
  EXPORT_RESOLUTIONS
} from '../core/RenderManager.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Render & Showcase Mode Panel rendered inside the right sidebar's Render tab.
 * Sections: SHOWCASE MODE, ANIMATION, BACKDROP & STAGE, LOOK & POST-FX, EXPORT.
 */
export class RenderPanel {
  /**
   * @param {object} config
   * @param {HTMLElement} config.rootEl
   * @param {function} config.onEnterShowcase
   * @param {function} config.onExitShowcase
   * @param {function} config.onTogglePlay
   * @param {function} config.onFrameModel
   * @param {function} config.onSettingsChange
   * @param {function} config.onRenderImage
   * @param {function} config.onStartRecording
   * @param {function} config.onStopRecording
   */
  constructor({
    rootEl,
    onEnterShowcase,
    onExitShowcase,
    onTogglePlay,
    onFrameModel,
    onSettingsChange,
    onRenderImage,
    onStartRecording,
    onStopRecording
  }) {
    this.rootEl = rootEl;
    this.onEnterShowcase = onEnterShowcase;
    this.onExitShowcase = onExitShowcase;
    this.onTogglePlay = onTogglePlay;
    this.onFrameModel = onFrameModel;
    this.onSettingsChange = onSettingsChange;
    this.onRenderImage = onRenderImage;
    this.onStartRecording = onStartRecording;
    this.onStopRecording = onStopRecording;

    this._buildDOM();
  }

  _buildDOM() {
    const animOpts = ANIMATION_MODES.map(
      m => `<option value="${m.id}">${escapeHtml(m.label)}</option>`
    ).join('');
    const backdropOpts = BACKDROP_PRESETS.map(
      b => `<option value="${b.id}">${escapeHtml(b.label)}</option>`
    ).join('');
    const toneOpts = TONE_MAPPINGS.map(
      t => `<option value="${t.id}">${escapeHtml(t.label)}</option>`
    ).join('');
    const resOpts = EXPORT_RESOLUTIONS.map(
      r => `<option value="${r.id}">${escapeHtml(r.label)}</option>`
    ).join('');

    this.rootEl.innerHTML = `
      <div class="sculpt-section">
        <div class="sculpt-section-title">SHOWCASE MODE</div>
        <div class="sculpt-mode-actions">
          <button type="button" id="enterShowcaseBtn" class="btn-primary-full">Enter Showcase Mode</button>
          <button type="button" id="exitShowcaseBtn" class="btn-secondary-full hidden">Exit Showcase Mode</button>
          <button type="button" id="renderFrameModelBtn" class="btn-secondary-full">Frame Model (Hero Angle)</button>
        </div>
        <div class="hint" style="margin-top:4px">
          Hides grids, gizmos &amp; helpers to present your finished model with studio lighting and animation.
        </div>
      </div>

      <div class="sculpt-section">
        <div class="sculpt-section-title">ANIMATION</div>
        <div class="sculpt-control-row">
          <label for="renderAnimSelect">Motion</label>
          <select id="renderAnimSelect" style="flex:1">${animOpts}</select>
        </div>
        <div class="sculpt-control-row">
          <label for="renderSpeedSlider">Speed</label>
          <input type="range" id="renderSpeedSlider" min="0.05" max="2.0" step="0.05" value="0.45">
          <input type="number" id="renderSpeedNum" min="0.05" max="2.5" step="0.05" value="0.45">
        </div>
        <button type="button" id="renderPlayToggleBtn" class="btn-secondary-full" style="margin-top:4px">
          ▶ Play Animation
        </button>
      </div>

      <div class="sculpt-section">
        <div class="sculpt-section-title">BACKDROP &amp; STAGE</div>
        <div class="sculpt-control-row">
          <label for="renderBackdropSelect">Backdrop</label>
          <select id="renderBackdropSelect" style="flex:1">${backdropOpts}</select>
        </div>
        <div class="sculpt-control-row" style="justify-content:space-between">
          <label for="renderFloorCheck" style="width:auto">Studio Floor</label>
          <input type="checkbox" id="renderFloorCheck" checked>
        </div>
      </div>

      <div class="sculpt-section">
        <div class="sculpt-section-title">LOOK &amp; POST-FX</div>
        <div class="sculpt-control-row">
          <label for="renderToneSelect">Tone Map</label>
          <select id="renderToneSelect" style="flex:1">${toneOpts}</select>
        </div>
        <div class="sculpt-control-row">
          <label for="renderExposureSlider">Exposure</label>
          <input type="range" id="renderExposureSlider" min="0.3" max="2.5" step="0.05" value="1.0">
          <input type="number" id="renderExposureNum" min="0.2" max="3.0" step="0.05" value="1.0">
        </div>
        <div class="sculpt-control-row">
          <label for="renderFovSlider">Lens FOV</label>
          <input type="range" id="renderFovSlider" min="25" max="80" step="1" value="45">
          <input type="number" id="renderFovNum" min="20" max="85" step="1" value="45">
        </div>
        <div class="sculpt-control-row" style="justify-content:space-between; margin-top:4px">
          <label for="renderBloomCheck" style="width:auto">Bloom Glow</label>
          <input type="checkbox" id="renderBloomCheck">
        </div>
        <div class="sculpt-control-row" id="renderBloomStrengthRow">
          <label for="renderBloomSlider">Strength</label>
          <input type="range" id="renderBloomSlider" min="0" max="2.0" step="0.05" value="0.45">
          <input type="number" id="renderBloomNum" min="0" max="2.5" step="0.05" value="0.45">
        </div>
      </div>

      <div class="sculpt-section">
        <div class="sculpt-section-title">EXPORT RENDER</div>
        <div class="sculpt-control-row">
          <label for="renderResSelect">Image Size</label>
          <select id="renderResSelect" style="flex:1">${resOpts}</select>
        </div>
        <button type="button" id="renderPngBtn" class="btn-primary-full" style="margin-top:4px">
          Render Image (PNG)
        </button>

        <div class="sculpt-control-row" style="margin-top:8px">
          <label for="renderDurationSelect">Video Len</label>
          <select id="renderDurationSelect" style="flex:1">
            <option value="4">4 seconds</option>
            <option value="6" selected>6 seconds</option>
            <option value="10">10 seconds</option>
          </select>
        </div>
        <button type="button" id="renderRecordBtn" class="btn-secondary-full" style="margin-top:4px">
          ● Record Video (WebM)
        </button>
        <div id="renderProgressWrap" class="render-progress-wrap hidden">
          <div id="renderProgressBar" class="render-progress-bar"></div>
        </div>
      </div>
    `;

    this._bindEvents();
  }

  _bindEvents() {
    this.rootEl.querySelector('#enterShowcaseBtn').onclick = () => this.onEnterShowcase?.();
    this.rootEl.querySelector('#exitShowcaseBtn').onclick = () => this.onExitShowcase?.();
    this.rootEl.querySelector('#renderFrameModelBtn').onclick = () => this.onFrameModel?.();
    this.rootEl.querySelector('#renderPlayToggleBtn').onclick = () => this.onTogglePlay?.();
    this.rootEl.querySelector('#renderPngBtn').onclick = () => this.onRenderImage?.();
    this.rootEl.querySelector('#renderRecordBtn').onclick = () => {
      if (this._isRecording) this.onStopRecording?.();
      else this.onStartRecording?.();
    };

    const bindRangePair = (sliderId, numId, key) => {
      const slider = this.rootEl.querySelector(`#${sliderId}`);
      const num = this.rootEl.querySelector(`#${numId}`);
      slider.oninput = () => {
        const val = parseFloat(slider.value);
        num.value = val;
        this.onSettingsChange?.({ [key]: val });
      };
      num.onchange = () => {
        const val = parseFloat(num.value);
        if (Number.isFinite(val)) {
          slider.value = val;
          this.onSettingsChange?.({ [key]: val });
        }
      };
    };

    bindRangePair('renderSpeedSlider', 'renderSpeedNum', 'speed');
    bindRangePair('renderExposureSlider', 'renderExposureNum', 'exposure');
    bindRangePair('renderFovSlider', 'renderFovNum', 'fov');
    bindRangePair('renderBloomSlider', 'renderBloomNum', 'bloomStrength');

    this.rootEl.querySelector('#renderAnimSelect').onchange = e =>
      this.onSettingsChange?.({ animationMode: e.target.value });
    this.rootEl.querySelector('#renderBackdropSelect').onchange = e =>
      this.onSettingsChange?.({ backdrop: e.target.value });
    this.rootEl.querySelector('#renderToneSelect').onchange = e =>
      this.onSettingsChange?.({ toneMapping: e.target.value });
    this.rootEl.querySelector('#renderResSelect').onchange = e =>
      this.onSettingsChange?.({ resolution: e.target.value });
    this.rootEl.querySelector('#renderDurationSelect').onchange = e =>
      this.onSettingsChange?.({ videoDuration: Number(e.target.value) });
    this.rootEl.querySelector('#renderFloorCheck').onchange = e =>
      this.onSettingsChange?.({ floorEnabled: e.target.checked });
    this.rootEl.querySelector('#renderBloomCheck').onchange = e =>
      this.onSettingsChange?.({ bloomEnabled: e.target.checked });
  }

  render({ showcaseActive, playing, recording, recordingProgress, settings }) {
    this._isRecording = recording;

    this.rootEl.querySelector('#enterShowcaseBtn').classList.toggle('hidden', showcaseActive);
    this.rootEl.querySelector('#exitShowcaseBtn').classList.toggle('hidden', !showcaseActive);

    const playBtn = this.rootEl.querySelector('#renderPlayToggleBtn');
    playBtn.textContent = playing ? '⏸ Pause Animation' : '▶ Play Animation';

    const sync = (id, val) => {
      const el = this.rootEl.querySelector(`#${id}`);
      if (el && document.activeElement !== el) el.value = val;
    };

    sync('renderAnimSelect', settings.animationMode);
    sync('renderSpeedSlider', settings.speed);
    sync('renderSpeedNum', Number(settings.speed).toFixed(2));
    sync('renderBackdropSelect', settings.backdrop);
    sync('renderToneSelect', settings.toneMapping);
    sync('renderExposureSlider', settings.exposure);
    sync('renderExposureNum', Number(settings.exposure).toFixed(2));
    sync('renderFovSlider', settings.fov);
    sync('renderFovNum', Math.round(settings.fov));
    sync('renderBloomSlider', settings.bloomStrength);
    sync('renderBloomNum', Number(settings.bloomStrength).toFixed(2));
    sync('renderResSelect', settings.resolution);
    sync('renderDurationSelect', String(settings.videoDuration));

    this.rootEl.querySelector('#renderFloorCheck').checked = Boolean(settings.floorEnabled);
    this.rootEl.querySelector('#renderBloomCheck').checked = Boolean(settings.bloomEnabled);
    this.rootEl
      .querySelector('#renderBloomStrengthRow')
      .classList.toggle('hidden', !settings.bloomEnabled);

    const recBtn = this.rootEl.querySelector('#renderRecordBtn');
    const progWrap = this.rootEl.querySelector('#renderProgressWrap');
    const progBar = this.rootEl.querySelector('#renderProgressBar');
    if (recording) {
      recBtn.textContent = `■ Stop Recording (${Math.round(recordingProgress * 100)}%)`;
      progWrap.classList.remove('hidden');
      progBar.style.width = `${Math.round(recordingProgress * 100)}%`;
    } else {
      recBtn.textContent = '● Record Video (WebM)';
      progWrap.classList.add('hidden');
      progBar.style.width = '0%';
    }
  }
}
