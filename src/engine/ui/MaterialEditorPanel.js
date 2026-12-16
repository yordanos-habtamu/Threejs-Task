import { TEXTURE_SLOTS } from '../core/MaterialManager.js';
import { PROCEDURAL_TEXTURES } from '../core/ProceduralTextures.js';
import { SHADER_PRESETS, getShaderPreset } from '../core/CustomShaders.js';
import { MaterialPreview } from './MaterialPreview.js';

/**
 * Controls the Material Editor UI panel:
 * - 3D Material Preview (Sphere / Cube)
 * - Material Type switcher (Standard / Physical / Basic)
 * - Basic & Physical property sliders + numeric inputs (live update + 1 undo step on commit)
 * - Texture upload / replace / remove + UV repeat & offset
 * - Material Library (presets + persistent custom materials)
 */
export class MaterialEditorPanel {
  /**
   * @param {object} params
   * @param {HTMLElement} params.rootEl
   * @param {Function} params.onBeginLiveEdit
   * @param {Function} params.onLivePropertyChange
   * @param {Function} params.onCommitLiveEdit
   * @param {Function} params.onDiscretePropertyChange
   * @param {Function} params.onMaterialTypeChange
   * @param {Function} params.onTextureUpload
   * @param {Function} params.onTextureRemove
   * @param {Function} params.onUVChange
   * @param {Function} params.onSlotChange
   * @param {Function} params.onSharedModeChange
   * @param {Function} params.onSaveToLibrary
   * @param {Function} params.onApplyLibraryEntry
   * @param {Function} params.onDeleteLibraryEntry
   */
  constructor({
    rootEl,
    onBeginLiveEdit,
    onLivePropertyChange,
    onCommitLiveEdit,
    onDiscretePropertyChange,
    onMaterialTypeChange,
    onTextureUpload,
    onTextureRemove,
    onUVChange,
    onSlotChange,
    onSharedModeChange,
    onSaveToLibrary,
    onApplyLibraryEntry,
    onDeleteLibraryEntry,
    onApplyProceduralTexture,
    onUpdateCustomShader
  }) {
    this.rootEl = rootEl;
    this.callbacks = {
      onBeginLiveEdit,
      onLivePropertyChange,
      onCommitLiveEdit,
      onDiscretePropertyChange,
      onMaterialTypeChange,
      onTextureUpload,
      onTextureRemove,
      onUVChange,
      onSlotChange,
      onSharedModeChange,
      onSaveToLibrary,
      onApplyLibraryEntry,
      onDeleteLibraryEntry,
      onApplyProceduralTexture,
      onUpdateCustomShader
    };

    this._activeLiveKey = null;
    this._activeLiveLabel = null;
    this._activeTexSlot = null;
    this._preview = null;

    this._buildDOM();
    this._bindEvents();
  }

  _buildDOM() {
    if (!this.rootEl) return;

    this.rootEl.innerHTML = `
      <div class="mat-header">
        <div class="hierarchy-title">
          <span>Material Editor</span>
          <span id="matMixedBadge" class="mat-mixed-badge" style="display:none">Mixed</span>
        </div>
        <div id="matTargetLabel" class="mat-target-label">No mesh selected</div>
      </div>

      <div id="matSlotRow" class="mat-inline-row" style="display:none">
        <span class="sub-label">Slot</span>
        <select id="matSlotSelect" class="hierarchy-select" aria-label="Material Slot"></select>
      </div>

      <label class="mat-checkbox-row" title="When unchecked, editing clones shared materials so other objects are unaffected">
        <input type="checkbox" id="matSharedToggle">
        <span>Edit shared material across objects</span>
      </label>

      <div class="mat-preview-wrap">
        <div id="matPreviewCanvas" class="mat-preview-canvas"></div>
        <div class="mat-preview-bar">
          <div class="segmented-group btn-group mat-preview-toggle">
            <button type="button" data-preview-shape="sphere" class="active-mode">Sphere</button>
            <button type="button" data-preview-shape="cube">Cube</button>
          </div>
        </div>
      </div>

      <div id="matControlsBody" class="mat-controls-body">
        <div class="mat-group">
          <div class="mat-group-title">Material Type</div>
          <select id="matTypeSelect" aria-label="Material Type">
            <option value="MeshStandardMaterial">MeshStandardMaterial (Default)</option>
            <option value="MeshPhysicalMaterial">MeshPhysicalMaterial</option>
            <option value="MeshBasicMaterial">MeshBasicMaterial</option>
            <option value="ShaderMaterial">Custom Shader (GLSL)</option>
          </select>
        </div>

        <div id="matShaderSection" class="mat-group" style="display:none">
          <div class="mat-group-title">Custom GLSL Shader</div>
          <div class="sculpt-brush-grid" id="matShaderPresetGrid">
            ${SHADER_PRESETS.map(
              p => `<button type="button" class="sculpt-brush-btn" data-shader-preset="${p.id}">${p.name}</button>`
            ).join('')}
          </div>
          <div class="mat-prop-row" style="margin-top:6px">
            <span class="mat-prop-label">Color A</span>
            <input type="color" id="matShaderColorA" value="#38bdf8">
          </div>
          <div class="mat-prop-row">
            <span class="mat-prop-label">Color B</span>
            <input type="color" id="matShaderColorB" value="#0ea5e9">
          </div>
          <div class="mat-prop-row">
            <span class="mat-prop-label">Speed</span>
            <div class="mat-slider-pair">
              <input type="range" id="matShaderSpeed" min="0" max="4" step="0.1" value="1.2">
              <input type="number" id="matShaderSpeedNum" min="0" max="10" step="0.1" value="1.2">
            </div>
          </div>
          <div class="mat-prop-row">
            <span class="mat-prop-label">Scale</span>
            <div class="mat-slider-pair">
              <input type="range" id="matShaderScale" min="0.5" max="20" step="0.5" value="4.0">
              <input type="number" id="matShaderScaleNum" min="0.1" max="50" step="0.5" value="4.0">
            </div>
          </div>
          <div class="mat-group-title" style="margin-top:6px">Fragment GLSL</div>
          <textarea id="matShaderFragCode" class="shader-code-editor" rows="7" spellcheck="false"></textarea>
          <button type="button" id="matShaderCompileBtn" class="btn-primary-full" style="margin-top:4px">Compile &amp; Apply GLSL</button>
        </div>

        <div id="matBasicSection" class="mat-group">
          <div class="mat-group-title">Basic Properties</div>

          <div class="mat-prop-row" data-prop="color">
            <span class="mat-prop-label">Base Color</span>
            <div class="mat-color-control">
              <input type="color" id="matColor" value="#d4d4d8">
              <span id="matColorHex" class="mat-hex">#d4d4d8</span>
            </div>
          </div>

          <div class="mat-prop-row pbr-only" data-prop="roughness">
            <span class="mat-prop-label">Roughness</span>
            <div class="mat-slider-pair">
              <input type="range" id="matRoughness" min="0" max="1" step="0.01" value="0.5">
              <input type="number" id="matRoughnessNum" min="0" max="1" step="0.01" value="0.5">
            </div>
          </div>

          <div class="mat-prop-row pbr-only" data-prop="metalness">
            <span class="mat-prop-label">Metalness</span>
            <div class="mat-slider-pair">
              <input type="range" id="matMetalness" min="0" max="1" step="0.01" value="0">
              <input type="number" id="matMetalnessNum" min="0" max="1" step="0.01" value="0">
            </div>
          </div>

          <div class="mat-prop-row" data-prop="opacity">
            <span class="mat-prop-label">Opacity</span>
            <div class="mat-slider-pair">
              <input type="range" id="matOpacity" min="0" max="1" step="0.01" value="1">
              <input type="number" id="matOpacityNum" min="0" max="1" step="0.01" value="1">
            </div>
          </div>

          <label class="mat-checkbox-row" data-prop="transparent">
            <input type="checkbox" id="matTransparent">
            <span>Transparent</span>
          </label>

          <div class="mat-prop-row pbr-only" data-prop="emissive">
            <span class="mat-prop-label">Emissive</span>
            <div class="mat-color-control">
              <input type="color" id="matEmissive" value="#000000">
              <span id="matEmissiveHex" class="mat-hex">#000000</span>
            </div>
          </div>

          <div class="mat-prop-row pbr-only" data-prop="emissiveIntensity">
            <span class="mat-prop-label">Emissive Int.</span>
            <div class="mat-slider-pair">
              <input type="range" id="matEmissiveIntensity" min="0" max="5" step="0.05" value="1">
              <input type="number" id="matEmissiveIntensityNum" min="0" max="5" step="0.05" value="1">
            </div>
          </div>
        </div>

        <div id="matPhysicalSection" class="mat-group" style="display:none">
          <div class="mat-group-title">Physical Properties</div>

          <div class="mat-prop-row" data-prop="clearcoat">
            <span class="mat-prop-label">Clearcoat</span>
            <div class="mat-slider-pair">
              <input type="range" id="matClearcoat" min="0" max="1" step="0.01" value="0">
              <input type="number" id="matClearcoatNum" min="0" max="1" step="0.01" value="0">
            </div>
          </div>

          <div class="mat-prop-row" data-prop="clearcoatRoughness">
            <span class="mat-prop-label">CC Roughness</span>
            <div class="mat-slider-pair">
              <input type="range" id="matClearcoatRoughness" min="0" max="1" step="0.01" value="0">
              <input type="number" id="matClearcoatRoughnessNum" min="0" max="1" step="0.01" value="0">
            </div>
          </div>

          <div class="mat-prop-row" data-prop="transmission">
            <span class="mat-prop-label">Transmission</span>
            <div class="mat-slider-pair">
              <input type="range" id="matTransmission" min="0" max="1" step="0.01" value="0">
              <input type="number" id="matTransmissionNum" min="0" max="1" step="0.01" value="0">
            </div>
          </div>

          <div class="mat-prop-row" data-prop="thickness">
            <span class="mat-prop-label">Thickness</span>
            <div class="mat-slider-pair">
              <input type="range" id="matThickness" min="0" max="5" step="0.05" value="0">
              <input type="number" id="matThicknessNum" min="0" max="5" step="0.05" value="0">
            </div>
          </div>

          <div class="mat-prop-row" data-prop="ior">
            <span class="mat-prop-label">IOR</span>
            <div class="mat-slider-pair">
              <input type="range" id="matIor" min="1" max="2.33" step="0.01" value="1.5">
              <input type="number" id="matIorNum" min="1" max="2.33" step="0.01" value="1.5">
            </div>
          </div>

          <div class="mat-prop-row" data-prop="sheen">
            <span class="mat-prop-label">Sheen</span>
            <div class="mat-slider-pair">
              <input type="range" id="matSheen" min="0" max="1" step="0.01" value="0">
              <input type="number" id="matSheenNum" min="0" max="1" step="0.01" value="0">
            </div>
          </div>

          <div class="mat-prop-row" data-prop="sheenRoughness">
            <span class="mat-prop-label">Sheen Rough.</span>
            <div class="mat-slider-pair">
              <input type="range" id="matSheenRoughness" min="0" max="1" step="0.01" value="1">
              <input type="number" id="matSheenRoughnessNum" min="0" max="1" step="0.01" value="1">
            </div>
          </div>
        </div>

        <div id="matTexturesSection" class="mat-group">
          <div class="mat-group-title">Textures &amp; UV</div>
          <div class="mat-proc-wrap">
            <div class="mat-inline-row" style="margin-bottom:5px">
              <span class="sub-label">Built-in</span>
              <select id="matProcSlotSelect" class="hierarchy-select" aria-label="Procedural Texture Slot">
                <option value="map">Color Map</option>
                <option value="roughnessMap">Roughness Map</option>
                <option value="metalnessMap">Metalness Map</option>
                <option value="emissiveMap">Emissive Map</option>
              </select>
            </div>
            <div class="sculpt-brush-grid" id="matProcGrid">
              ${PROCEDURAL_TEXTURES.map(
                t => `<button type="button" class="sculpt-brush-btn" data-proc-tex="${t.id}" title="Generate & apply ${t.label} texture">${t.label}</button>`
              ).join('')}
            </div>
          </div>
          <div id="matTexturesList" class="mat-tex-list"></div>
          <input type="file" id="matTextureFileInput" accept="image/*" style="display:none">

          <div class="mat-uv-grid">
            <div class="mat-uv-field">
              <span>Repeat X</span>
              <input type="number" id="matUvRepeatX" step="0.1" min="0.05" max="50" value="1">
            </div>
            <div class="mat-uv-field">
              <span>Repeat Y</span>
              <input type="number" id="matUvRepeatY" step="0.1" min="0.05" max="50" value="1">
            </div>
            <div class="mat-uv-field">
              <span>Offset X</span>
              <input type="number" id="matUvOffsetX" step="0.05" min="-10" max="10" value="0">
            </div>
            <div class="mat-uv-field">
              <span>Offset Y</span>
              <input type="number" id="matUvOffsetY" step="0.05" min="-10" max="10" value="0">
            </div>
          </div>
        </div>
      </div>

      <div class="mat-group">
        <div class="mat-group-title">Material Library</div>
        <div class="mat-save-row">
          <input type="text" id="matSaveNameInput" class="mat-text-input" placeholder="Custom material name...">
          <button type="button" id="matSaveBtn" class="btn-compact btn-primary">Save</button>
        </div>
        <div id="matLibraryGrid" class="mat-library-grid"></div>
      </div>
    `;

    const previewContainer = this.rootEl.querySelector('#matPreviewCanvas');
    this._preview = new MaterialPreview(previewContainer);
  }

  _bindEvents() {
    if (!this.rootEl) return;

    // Preview shape buttons
    this.rootEl.querySelectorAll('[data-preview-shape]').forEach(btn => {
      btn.onclick = () => {
        const shape = btn.dataset.previewShape;
        this._preview?.setShape(shape);
        this.rootEl.querySelectorAll('[data-preview-shape]').forEach(b => {
          b.classList.toggle('active-mode', b.dataset.previewShape === shape);
        });
      };
    });

    // Material slot selector
    const slotSelect = this.rootEl.querySelector('#matSlotSelect');
    if (slotSelect) {
      slotSelect.onchange = () => {
        const val = slotSelect.value === 'all' ? 'all' : Number(slotSelect.value);
        this.callbacks.onSlotChange?.(val);
      };
    }

    // Shared material editing checkbox
    const sharedToggle = this.rootEl.querySelector('#matSharedToggle');
    if (sharedToggle) {
      sharedToggle.onchange = () => {
        this.callbacks.onSharedModeChange?.(sharedToggle.checked);
      };
    }

    // Material type switcher
    const typeSelect = this.rootEl.querySelector('#matTypeSelect');
    if (typeSelect) {
      typeSelect.onchange = () => {
        this.callbacks.onMaterialTypeChange?.(typeSelect.value);
      };
    }

    // Built-in procedural texture buttons
    this.rootEl.querySelectorAll('[data-proc-tex]').forEach(btn => {
      btn.onclick = () => {
        const slot = this.rootEl.querySelector('#matProcSlotSelect')?.value || 'map';
        this.callbacks.onApplyProceduralTexture?.(slot, btn.dataset.procTex);
      };
    });

    // Custom GLSL shader presets & live uniform controls
    this.rootEl.querySelectorAll('[data-shader-preset]').forEach(btn => {
      btn.onclick = () => {
        const preset = getShaderPreset(btn.dataset.shaderPreset);
        this.callbacks.onUpdateCustomShader?.({
          preset: preset.id,
          colorA: preset.colorA,
          colorB: preset.colorB,
          speed: preset.speed,
          scale: preset.scale,
          transparent: preset.transparent,
          vertexShader: preset.vertexShader,
          fragmentShader: preset.fragmentShader
        }, `Shader Preset: ${preset.name}`);
      };
    });

    const emitShaderPatch = (patch, label) => {
      this.callbacks.onUpdateCustomShader?.(patch, label);
    };

    const sColA = this.rootEl.querySelector('#matShaderColorA');
    const sColB = this.rootEl.querySelector('#matShaderColorB');
    if (sColA) sColA.onchange = () => emitShaderPatch({ colorA: sColA.value }, 'Shader Color A');
    if (sColB) sColB.onchange = () => emitShaderPatch({ colorB: sColB.value }, 'Shader Color B');

    const bindShaderRange = (rangeId, numId, key, label) => {
      const r = this.rootEl.querySelector(`#${rangeId}`);
      const n = this.rootEl.querySelector(`#${numId}`);
      if (!r || !n) return;
      r.onchange = () => {
        const val = parseFloat(r.value);
        n.value = val;
        emitShaderPatch({ [key]: val }, label);
      };
      n.onchange = () => {
        const val = parseFloat(n.value);
        if (Number.isFinite(val)) {
          r.value = val;
          emitShaderPatch({ [key]: val }, label);
        }
      };
    };
    bindShaderRange('matShaderSpeed', 'matShaderSpeedNum', 'speed', 'Shader Speed');
    bindShaderRange('matShaderScale', 'matShaderScaleNum', 'scale', 'Shader Scale');

    const compileBtn = this.rootEl.querySelector('#matShaderCompileBtn');
    if (compileBtn) {
      compileBtn.onclick = () => {
        const frag = this.rootEl.querySelector('#matShaderFragCode')?.value || '';
        emitShaderPatch({ fragmentShader: frag }, 'Compile Custom GLSL');
      };
    }

    // Color pickers (live drag + single commit on change)
    this._bindColorControl('#matColor', '#matColorHex', 'color', 'Change Base Color');
    this._bindColorControl('#matEmissive', '#matEmissiveHex', 'emissive', 'Change Emissive Color');

    // Transparent checkbox (discrete)
    const transChk = this.rootEl.querySelector('#matTransparent');
    if (transChk) {
      transChk.onchange = () => {
        this.callbacks.onDiscretePropertyChange?.(
          { transparent: transChk.checked },
          transChk.checked ? 'Enable Transparency' : 'Disable Transparency'
        );
      };
    }

    // Slider + Number pairs
    const sliderBindings = [
      ['#matRoughness', '#matRoughnessNum', 'roughness', 'Change Roughness'],
      ['#matMetalness', '#matMetalnessNum', 'metalness', 'Change Metalness'],
      ['#matOpacity', '#matOpacityNum', 'opacity', 'Change Opacity'],
      ['#matEmissiveIntensity', '#matEmissiveIntensityNum', 'emissiveIntensity', 'Change Emissive Intensity'],
      ['#matClearcoat', '#matClearcoatNum', 'clearcoat', 'Change Clearcoat'],
      ['#matClearcoatRoughness', '#matClearcoatRoughnessNum', 'clearcoatRoughness', 'Change Clearcoat Roughness'],
      ['#matTransmission', '#matTransmissionNum', 'transmission', 'Change Transmission'],
      ['#matThickness', '#matThicknessNum', 'thickness', 'Change Thickness'],
      ['#matIor', '#matIorNum', 'ior', 'Change IOR'],
      ['#matSheen', '#matSheenNum', 'sheen', 'Change Sheen'],
      ['#matSheenRoughness', '#matSheenRoughnessNum', 'sheenRoughness', 'Change Sheen Roughness']
    ];
    for (const [rangeSel, numSel, prop, label] of sliderBindings) {
      this._bindSliderPair(rangeSel, numSel, prop, label);
    }

    // Texture upload input
    const texInput = this.rootEl.querySelector('#matTextureFileInput');
    if (texInput) {
      texInput.onchange = e => {
        const file = e.target.files?.[0];
        const slot = this._activeTexSlot;
        e.target.value = '';
        if (file && slot) {
          this.callbacks.onTextureUpload?.(slot, file);
        }
      };
    }

    // UV repeat/offset controls
    const uvIds = ['#matUvRepeatX', '#matUvRepeatY', '#matUvOffsetX', '#matUvOffsetY'];
    for (const sel of uvIds) {
      const el = this.rootEl.querySelector(sel);
      if (!el) continue;
      el.onchange = () => {
        const uvRepeat = {
          x: Number(this.rootEl.querySelector('#matUvRepeatX').value) || 1,
          y: Number(this.rootEl.querySelector('#matUvRepeatY').value) || 1
        };
        const uvOffset = {
          x: Number(this.rootEl.querySelector('#matUvOffsetX').value) || 0,
          y: Number(this.rootEl.querySelector('#matUvOffsetY').value) || 0
        };
        this.callbacks.onUVChange?.(uvRepeat, uvOffset);
      };
    }

    // Save material to library
    const saveBtn = this.rootEl.querySelector('#matSaveBtn');
    const saveInput = this.rootEl.querySelector('#matSaveNameInput');
    if (saveBtn && saveInput) {
      const triggerSave = () => {
        const name = saveInput.value.trim();
        if (!name) return;
        const ok = this.callbacks.onSaveToLibrary?.(name);
        if (ok) {
          saveInput.value = '';
        }
      };
      saveBtn.onclick = triggerSave;
      saveInput.onkeydown = e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          triggerSave();
        }
      };
    }
  }

  _beginLiveIfNeeded(propKey, label) {
    if (this._activeLiveKey && this._activeLiveKey !== propKey) {
      const prevLabel = this._activeLiveLabel || 'Edit Material';
      this._activeLiveKey = null;
      this._activeLiveLabel = null;
      this.callbacks.onCommitLiveEdit?.(prevLabel);
    }
    if (this._activeLiveKey !== propKey) {
      this._activeLiveKey = propKey;
      this._activeLiveLabel = label;
      this.callbacks.onBeginLiveEdit?.();
    }
  }

  _commitLive(propKey, label) {
    if (this._activeLiveKey === propKey) {
      this._activeLiveKey = null;
      this._activeLiveLabel = null;
      this.callbacks.onCommitLiveEdit?.(label);
      return true;
    }
    return false;
  }

  _updateRangeFill(range) {
    if (!range) return;
    const min = Number(range.min ?? 0);
    const max = Number(range.max ?? 1);
    const val = Number(range.value ?? min);
    const span = max - min;
    const pct = span > 0 ? Math.min(100, Math.max(0, ((val - min) / span) * 100)) : 0;
    range.style.setProperty('--slider-pct', `${pct}%`);
  }

  _bindColorControl(inputSel, hexSel, propKey, label) {
    const input = this.rootEl.querySelector(inputSel);
    const hexEl = this.rootEl.querySelector(hexSel);
    if (!input) return;

    input.oninput = () => {
      this._beginLiveIfNeeded(propKey, label);
      if (hexEl) hexEl.textContent = input.value;
      this.callbacks.onLivePropertyChange?.({ [propKey]: input.value });
    };

    input.onchange = () => {
      if (!this._commitLive(propKey, label)) {
        this.callbacks.onDiscretePropertyChange?.({ [propKey]: input.value }, label);
      }
    };
  }

  _bindSliderPair(rangeSel, numSel, propKey, label) {
    const range = this.rootEl.querySelector(rangeSel);
    const num = this.rootEl.querySelector(numSel);
    if (!range || !num) return;

    this._updateRangeFill(range);

    const clampToRange = val => {
      const min = Number(range.min ?? 0);
      const max = Number(range.max ?? 1);
      return Math.min(max, Math.max(min, val));
    };

    const syncOpacityTransparentUI = val => {
      if (propKey === 'opacity' && val < 1) {
        const transChk = this.rootEl.querySelector('#matTransparent');
        if (transChk) transChk.checked = true;
      }
    };

    range.oninput = () => {
      const val = Number(range.value);
      if (!Number.isFinite(val)) return;
      this._beginLiveIfNeeded(propKey, label);
      num.value = range.value;
      this._updateRangeFill(range);
      syncOpacityTransparentUI(val);
      this.callbacks.onLivePropertyChange?.({ [propKey]: val });
    };

    range.onchange = () => {
      const val = Number(range.value);
      this._updateRangeFill(range);
      if (!this._commitLive(propKey, label) && Number.isFinite(val)) {
        this.callbacks.onDiscretePropertyChange?.({ [propKey]: val }, label);
      }
    };

    num.oninput = () => {
      if (num.value.trim() === '') return;
      const raw = Number(num.value);
      if (!Number.isFinite(raw)) return;
      const clamped = clampToRange(raw);
      this._beginLiveIfNeeded(propKey, label);
      range.value = String(clamped);
      this._updateRangeFill(range);
      syncOpacityTransparentUI(clamped);
      this.callbacks.onLivePropertyChange?.({ [propKey]: clamped });
    };

    num.onchange = () => {
      if (num.value.trim() === '') {
        this._commitLive(propKey, label);
        num.value = range.value;
        return;
      }
      const raw = Number(num.value);
      if (!Number.isFinite(raw)) {
        this._commitLive(propKey, label);
        num.value = range.value;
        return;
      }
      const clamped = clampToRange(raw);
      range.value = String(clamped);
      num.value = String(clamped);
      this._updateRangeFill(range);
      if (!this._commitLive(propKey, label)) {
        this.callbacks.onDiscretePropertyChange?.({ [propKey]: clamped }, label);
      }
    };

    num.onblur = () => {
      this._commitLive(propKey, label);
    };
  }

  /**
   * Resizes the embedded 3D preview canvas (call when Material tab becomes visible).
   */
  resizePreview() {
    this._preview?.resize();
  }

  /**
   * Updates only the 3D preview mesh (fast path during continuous slider dragging).
   * @param {import('three').Material | null} primaryMaterial
   */
  updatePreview(primaryMaterial) {
    this._preview?.syncFromMaterial(primaryMaterial);
  }

  /**
   * Synchronizes all controls, textures, library cards, and preview from current state.
   */
  render({
    selectedRecords = [],
    inspection,
    slotIndex = 'all',
    sharedMode = false,
    libraryEntries = []
  }) {
    if (!this.rootEl) return;

    const meshRecords = selectedRecords.filter(r => r.mesh?.isMesh);
    const hasSelection = meshRecords.length > 0 && inspection?.hasMaterials;

    const targetLabel = this.rootEl.querySelector('#matTargetLabel');
    if (targetLabel) {
      if (meshRecords.length === 0) {
        targetLabel.textContent = 'Select a mesh to edit material';
      } else if (meshRecords.length === 1) {
        targetLabel.textContent = `Editing: ${meshRecords[0].name}`;
      } else {
        targetLabel.textContent = `Editing ${meshRecords.length} meshes`;
      }
    }

    const mixedBadge = this.rootEl.querySelector('#matMixedBadge');
    if (mixedBadge) {
      mixedBadge.style.display = inspection?.hasAnyMixed ? 'inline-block' : 'none';
    }

    // Multi-material slot selector (for Boolean multi-material meshes)
    const slotRow = this.rootEl.querySelector('#matSlotRow');
    const slotSelect = this.rootEl.querySelector('#matSlotSelect');
    if (slotRow && slotSelect) {
      if (meshRecords.length === 1 && inspection.slotCount > 1) {
        slotRow.style.display = 'flex';
        slotSelect.innerHTML = '';
        const allOpt = document.createElement('option');
        allOpt.value = 'all';
        allOpt.textContent = `All Slots (${inspection.slotCount})`;
        slotSelect.appendChild(allOpt);
        for (let i = 0; i < inspection.slotCount; i++) {
          const opt = document.createElement('option');
          opt.value = String(i);
          opt.textContent = `Slot ${i + 1}`;
          slotSelect.appendChild(opt);
        }
        slotSelect.value = slotIndex === 'all' ? 'all' : String(slotIndex);
      } else {
        slotRow.style.display = 'none';
      }
    }

    const sharedToggle = this.rootEl.querySelector('#matSharedToggle');
    if (sharedToggle) {
      sharedToggle.checked = Boolean(sharedMode);
      sharedToggle.disabled = !hasSelection;
    }

    const body = this.rootEl.querySelector('#matControlsBody');
    if (body) {
      body.classList.toggle('is-disabled', !hasSelection);
      body.querySelectorAll('input, select, button').forEach(el => {
        el.disabled = !hasSelection;
      });
    }

    const saveBtn = this.rootEl.querySelector('#matSaveBtn');
    const saveInput = this.rootEl.querySelector('#matSaveNameInput');
    if (saveBtn) saveBtn.disabled = !hasSelection;
    if (saveInput) saveInput.disabled = !hasSelection;

    if (hasSelection) {
      const st = inspection.state;
      const isBasic = st.type === 'MeshBasicMaterial';
      const isPhysical = st.type === 'MeshPhysicalMaterial';

      this._setVal('#matTypeSelect', st.type);
      this._setVal('#matColor', st.color);
      this._setText('#matColorHex', st.color);

      this._setPair('#matRoughness', '#matRoughnessNum', st.roughness);
      this._setPair('#matMetalness', '#matMetalnessNum', st.metalness);
      this._setPair('#matOpacity', '#matOpacityNum', st.opacity);
      const transChk = this.rootEl.querySelector('#matTransparent');
      if (transChk) transChk.checked = Boolean(st.transparent);

      this._setVal('#matEmissive', st.emissive);
      this._setText('#matEmissiveHex', st.emissive);
      this._setPair('#matEmissiveIntensity', '#matEmissiveIntensityNum', st.emissiveIntensity);

      // Show only properties relevant to selected material type
      const isShader = st.type === 'ShaderMaterial';
      const shaderSec = this.rootEl.querySelector('#matShaderSection');
      const basicSec = this.rootEl.querySelector('#matBasicSection');
      const texSec = this.rootEl.querySelector('#matTexturesSection');
      if (shaderSec) shaderSec.style.display = isShader ? '' : 'none';
      if (basicSec) basicSec.style.display = isShader ? 'none' : '';
      if (texSec) texSec.style.display = isShader ? 'none' : '';

      if (isShader) {
        const cs = st.customShader || getShaderPreset('hologram');
        this._setVal('#matShaderColorA', cs.colorA || '#38bdf8');
        this._setVal('#matShaderColorB', cs.colorB || '#0ea5e9');
        this._setPair('#matShaderSpeed', '#matShaderSpeedNum', cs.speed ?? 1.2);
        this._setPair('#matShaderScale', '#matShaderScaleNum', cs.scale ?? 4.0);
        const codeEl = this.rootEl.querySelector('#matShaderFragCode');
        if (codeEl && document.activeElement !== codeEl) {
          codeEl.value = cs.fragmentShader || '';
        }
        this.rootEl.querySelectorAll('[data-shader-preset]').forEach(btn => {
          btn.classList.toggle('active-mode', btn.dataset.shaderPreset === cs.preset);
        });
      }

      this.rootEl.querySelectorAll('.pbr-only').forEach(el => {
        el.style.display = isBasic || isShader ? 'none' : '';
      });

      const physSec = this.rootEl.querySelector('#matPhysicalSection');
      if (physSec) {
        physSec.style.display = isPhysical && !isShader ? '' : 'none';
      }

      if (isPhysical) {
        this._setPair('#matClearcoat', '#matClearcoatNum', st.clearcoat);
        this._setPair('#matClearcoatRoughness', '#matClearcoatRoughnessNum', st.clearcoatRoughness);
        this._setPair('#matTransmission', '#matTransmissionNum', st.transmission);
        this._setPair('#matThickness', '#matThicknessNum', st.thickness);
        this._setPair('#matIor', '#matIorNum', st.ior);
        this._setPair('#matSheen', '#matSheenNum', st.sheen);
        this._setPair('#matSheenRoughness', '#matSheenRoughnessNum', st.sheenRoughness);
      }

      // Highlight mixed rows when multiple objects differ
      this.rootEl.querySelectorAll('[data-prop]').forEach(row => {
        const key = row.dataset.prop;
        row.classList.toggle('is-mixed', Boolean(inspection.mixed?.[key]));
      });

      this._setVal('#matUvRepeatX', st.uvRepeat?.x ?? 1);
      this._setVal('#matUvRepeatY', st.uvRepeat?.y ?? 1);
      this._setVal('#matUvOffsetX', st.uvOffset?.x ?? 0);
      this._setVal('#matUvOffsetY', st.uvOffset?.y ?? 0);

      this._renderTextureSlots(st, isBasic);
      this._preview?.syncFromMaterial(inspection.primaryMaterial);
    } else {
      this._renderTextureSlots(null, false);
      this._preview?.syncFromMaterial(null);
    }

    this._renderLibrary(libraryEntries, hasSelection);
  }

  _renderTextureSlots(state, isBasic) {
    const listEl = this.rootEl.querySelector('#matTexturesList');
    if (!listEl) return;
    listEl.innerHTML = '';

    for (const slot of TEXTURE_SLOTS) {
      if (isBasic && slot.key !== 'map' && slot.key !== 'aoMap') continue;

      const assigned = state?.textures?.[slot.key] || null;
      const row = document.createElement('div');
      row.className = 'mat-tex-row';
      row.dataset.texSlot = slot.key;

      const left = document.createElement('div');
      left.className = 'mat-tex-info';

      if (assigned?.dataUrl) {
        const thumb = document.createElement('img');
        thumb.className = 'mat-tex-thumb';
        thumb.src = assigned.dataUrl;
        thumb.alt = assigned.name || slot.label;
        left.appendChild(thumb);
      }

      const textWrap = document.createElement('div');
      textWrap.className = 'mat-tex-text';

      const lbl = document.createElement('div');
      lbl.className = 'mat-tex-label';
      lbl.textContent = slot.label;

      const fileLbl = document.createElement('div');
      fileLbl.className = 'mat-tex-file';
      fileLbl.textContent = assigned ? assigned.name : 'None';

      textWrap.append(lbl, fileLbl);
      left.appendChild(textWrap);

      const actions = document.createElement('div');
      actions.className = 'mat-tex-actions';

      const uploadBtn = document.createElement('button');
      uploadBtn.type = 'button';
      uploadBtn.className = 'btn-compact btn-ghost';
      uploadBtn.dataset.texAction = 'upload';
      uploadBtn.textContent = assigned ? 'Replace' : 'Upload';
      uploadBtn.disabled = !state;
      uploadBtn.onclick = () => {
        this._activeTexSlot = slot.key;
        this.rootEl.querySelector('#matTextureFileInput')?.click();
      };

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'hierarchy-btn is-danger';
      removeBtn.dataset.texAction = 'remove';
      removeBtn.textContent = '✕';
      removeBtn.title = `Remove ${slot.label}`;
      removeBtn.disabled = !state || !assigned;
      removeBtn.onclick = () => {
        this.callbacks.onTextureRemove?.(slot.key);
      };

      actions.append(uploadBtn, removeBtn);
      row.append(left, actions);
      listEl.appendChild(row);
    }
  }

  _renderLibrary(entries, hasSelection) {
    const grid = this.rootEl.querySelector('#matLibraryGrid');
    if (!grid) return;
    grid.innerHTML = '';

    for (const entry of entries) {
      const card = document.createElement('div');
      card.className = 'mat-lib-item';
      card.dataset.libraryId = entry.id;

      const applyBtn = document.createElement('button');
      applyBtn.type = 'button';
      applyBtn.className = 'mat-lib-apply';
      applyBtn.disabled = !hasSelection;
      applyBtn.title = hasSelection
        ? `Apply "${entry.name}" to selected object(s)`
        : 'Select an object to apply this material';
      applyBtn.onclick = () => this.callbacks.onApplyLibraryEntry?.(entry.id);

      const swatch = document.createElement('span');
      swatch.className = 'mat-lib-swatch';
      swatch.style.background = entry.state?.color || '#d4d4d8';
      if (entry.state?.transmission > 0.3) {
        swatch.style.opacity = '0.55';
        swatch.style.borderStyle = 'dashed';
      }

      const name = document.createElement('span');
      name.className = 'mat-lib-name';
      name.textContent = entry.name;

      applyBtn.append(swatch, name);
      card.appendChild(applyBtn);

      if (!entry.builtIn) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'hierarchy-btn is-danger mat-lib-del';
        delBtn.dataset.libAction = 'delete';
        delBtn.textContent = '✕';
        delBtn.title = `Delete "${entry.name}" from library`;
        delBtn.onclick = e => {
          e.stopPropagation();
          this.callbacks.onDeleteLibraryEntry?.(entry.id);
        };
        card.appendChild(delBtn);
      }

      grid.appendChild(card);
    }
  }

  _setVal(sel, val) {
    const el = this.rootEl.querySelector(sel);
    if (el) el.value = String(val);
  }

  _setText(sel, text) {
    const el = this.rootEl.querySelector(sel);
    if (el) el.textContent = String(text);
  }

  _setPair(rangeSel, numSel, val) {
    const rounded = Number(Number(val ?? 0).toFixed(2));
    this._setVal(rangeSel, rounded);
    this._setVal(numSel, rounded);
    this._updateRangeFill(this.rootEl.querySelector(rangeSel));
  }
}
