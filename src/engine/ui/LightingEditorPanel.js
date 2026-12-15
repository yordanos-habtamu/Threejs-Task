import { LIGHTING_PRESETS } from '../core/LightingManager.js';

/**
 * Flat-black Lighting & Environment Editor UI panel:
 * - 6 Lighting Presets
 * - Light Manager (create, select, delete, show/hide helpers, edit properties & target)
 * - Global Shadows & Quality Presets
 * - Background Editor (Solid / Gradient / Image / Environment + visibility)
 * - Environment & HDRI (upload .hdr/image, intensity, rotation, sync background, remove)
 */
export class LightingEditorPanel {
  constructor({
    rootEl,
    onApplyPreset,
    onAddLight,
    onSelectLight,
    onDeleteLight,
    onToggleHelpers,
    onBeginLightEdit,
    onLiveLightChange,
    onCommitLightEdit,
    onDiscreteLightChange,
    onToggleShadows,
    onShadowQualityChange,
    onBackgroundChange,
    onUploadBackgroundImage,
    onRemoveBackgroundImage,
    onBeginEnvEdit,
    onLiveEnvChange,
    onCommitEnvEdit,
    onDiscreteEnvChange,
    onUploadEnvironment,
    onRemoveEnvironment
  }) {
    this.rootEl = rootEl;
    this.cb = {
      onApplyPreset,
      onAddLight,
      onSelectLight,
      onDeleteLight,
      onToggleHelpers,
      onBeginLightEdit,
      onLiveLightChange,
      onCommitLightEdit,
      onDiscreteLightChange,
      onToggleShadows,
      onShadowQualityChange,
      onBackgroundChange,
      onUploadBackgroundImage,
      onRemoveBackgroundImage,
      onBeginEnvEdit,
      onLiveEnvChange,
      onCommitEnvEdit,
      onDiscreteEnvChange,
      onUploadEnvironment,
      onRemoveEnvironment
    };

    this._activeLightLiveKey = null;
    this._activeEnvLiveKey = null;
    this._selectedLightId = null;

    this._buildDOM();
    this._bindEvents();
  }

  _buildDOM() {
    if (!this.rootEl) return;

    const presetButtonsHtml = Object.values(LIGHTING_PRESETS)
      .map(
        p =>
          `<button type="button" class="btn-compact btn-ghost light-preset-btn" data-light-preset="${p.id}">${p.name.replace(' Lighting', '')}</button>`
      )
      .join('');

    this.rootEl.innerHTML = `
      <div class="mat-header">
        <div class="hierarchy-title">
          <span>Lighting &amp; Environment</span>
        </div>
      </div>

      <div class="mat-group" style="border-top:none; padding-top:0">
        <div class="mat-group-title">Lighting Presets</div>
        <div id="lightPresetsGrid" class="mat-library-grid">
          ${presetButtonsHtml}
        </div>
      </div>

      <div class="mat-group">
        <div class="mat-group-title">Lights</div>
        <div class="synth-row">
          <select id="lightTypeSelect" aria-label="Light Type">
            <option value="directional">Directional</option>
            <option value="point">Point</option>
            <option value="spot">Spot</option>
            <option value="ambient">Ambient</option>
            <option value="hemisphere">Hemisphere</option>
          </select>
          <button type="button" id="addLightBtn" class="btn-compact btn-primary">+ Add</button>
        </div>

        <label class="mat-checkbox-row">
          <input type="checkbox" id="lightHelpersToggle" checked>
          <span>Show light gizmos &amp; helpers</span>
        </label>

        <div id="lightsList" class="lights-list"></div>

        <div id="selectedLightInspector" class="light-inspector" style="display:none"></div>
      </div>

      <div class="mat-group">
        <div class="mat-group-title">Shadows</div>
        <label class="mat-checkbox-row">
          <input type="checkbox" id="globalShadowsToggle" checked>
          <span>Enable shadows</span>
        </label>
        <div class="sub-row">
          <span class="sub-label">Quality</span>
          <div class="segmented-group btn-group">
            <button type="button" data-shadow-quality="low">Low</button>
            <button type="button" data-shadow-quality="medium" class="active-mode">Med</button>
            <button type="button" data-shadow-quality="high">High</button>
          </div>
        </div>
      </div>

      <div class="mat-group">
        <div class="mat-group-title">Background</div>
        <label class="mat-checkbox-row">
          <input type="checkbox" id="bgVisibleToggle" checked>
          <span>Show background</span>
        </label>
        <div class="mat-prop-row">
          <span class="mat-prop-label">Mode</span>
          <select id="bgModeSelect" class="hierarchy-select" aria-label="Background Mode">
            <option value="solid">Solid Color</option>
            <option value="gradient">Gradient</option>
            <option value="image">Image</option>
            <option value="environment">Environment</option>
          </select>
        </div>

        <div id="bgSolidRow" class="mat-prop-row">
          <span class="mat-prop-label">Color</span>
          <div class="mat-color-control">
            <input type="color" id="bgSolidColor" value="#0a0a0b">
            <span id="bgSolidHex" class="mat-hex">#0a0a0b</span>
          </div>
        </div>

        <div id="bgGradientRows" style="display:none; flex-direction:column; gap:6px">
          <div class="mat-prop-row">
            <span class="mat-prop-label">Top Color</span>
            <div class="mat-color-control">
              <input type="color" id="bgGradTop" value="#141418">
              <span id="bgGradTopHex" class="mat-hex">#141418</span>
            </div>
          </div>
          <div class="mat-prop-row">
            <span class="mat-prop-label">Bottom</span>
            <div class="mat-color-control">
              <input type="color" id="bgGradBottom" value="#08080a">
              <span id="bgGradBottomHex" class="mat-hex">#08080a</span>
            </div>
          </div>
        </div>

        <div id="bgImageRow" class="mat-tex-row" style="display:none">
          <div class="mat-tex-text">
            <div class="mat-tex-label">Background Image</div>
            <div id="bgImageName" class="mat-tex-file">None</div>
          </div>
          <div class="mat-tex-actions">
            <button type="button" id="bgImageUploadBtn" class="btn-compact btn-ghost">Upload</button>
            <button type="button" id="bgImageRemoveBtn" class="hierarchy-btn is-danger" disabled title="Remove background image">✕</button>
          </div>
          <input type="file" id="bgImageFileInput" accept="image/*" style="display:none">
        </div>
      </div>

      <div class="mat-group">
        <div class="mat-group-title">Environment &amp; HDRI</div>
        <div class="mat-tex-row">
          <div class="mat-tex-text">
            <div class="mat-tex-label">Environment Map</div>
            <div id="envSourceLabel" class="mat-tex-file">Studio (Built-in)</div>
          </div>
          <div class="mat-tex-actions">
            <button type="button" id="envUploadBtn" class="btn-compact btn-ghost" title="Upload .hdr or equirectangular image">Upload</button>
            <button type="button" id="envStudioBtn" class="btn-compact btn-ghost" title="Reset to built-in Studio environment">Studio</button>
            <button type="button" id="envRemoveBtn" class="hierarchy-btn is-danger" title="Remove environment lighting">✕</button>
          </div>
          <input type="file" id="envFileInput" accept=".hdr,image/*" style="display:none">
        </div>

        <label class="mat-checkbox-row">
          <input type="checkbox" id="envSyncBgToggle">
          <span>Sync visible background with environment</span>
        </label>

        <div class="mat-prop-row">
          <span class="mat-prop-label">Intensity</span>
          <div class="mat-slider-pair">
            <input type="range" id="envIntensity" min="0" max="3" step="0.05" value="1">
            <input type="number" id="envIntensityNum" min="0" max="3" step="0.05" value="1">
          </div>
        </div>

        <div class="mat-prop-row">
          <span class="mat-prop-label">Rotation °</span>
          <div class="mat-slider-pair">
            <input type="range" id="envRotation" min="0" max="360" step="1" value="0">
            <input type="number" id="envRotationNum" min="0" max="360" step="1" value="0">
          </div>
        </div>
      </div>
    `;
  }

  _bindEvents() {
    if (!this.rootEl) return;

    // Presets
    this.rootEl.querySelectorAll('[data-light-preset]').forEach(btn => {
      btn.onclick = () => this.cb.onApplyPreset?.(btn.dataset.lightPreset);
    });

    // Add Light
    this.rootEl.querySelector('#addLightBtn').onclick = () => {
      const type = this.rootEl.querySelector('#lightTypeSelect').value;
      this.cb.onAddLight?.(type);
    };

    // Show/hide helpers
    this.rootEl.querySelector('#lightHelpersToggle').onchange = e => {
      this.cb.onToggleHelpers?.(e.target.checked);
    };

    // Global shadows
    this.rootEl.querySelector('#globalShadowsToggle').onchange = e => {
      this.cb.onToggleShadows?.(e.target.checked);
    };
    this.rootEl.querySelectorAll('[data-shadow-quality]').forEach(btn => {
      btn.onclick = () => this.cb.onShadowQualityChange?.(btn.dataset.shadowQuality);
    });

    // Background controls
    this.rootEl.querySelector('#bgVisibleToggle').onchange = e => {
      this.cb.onBackgroundChange?.(
        { visible: e.target.checked },
        e.target.checked ? 'Show Background' : 'Hide Background'
      );
    };
    this.rootEl.querySelector('#bgModeSelect').onchange = e => {
      this.cb.onBackgroundChange?.(
        { mode: e.target.value },
        `Background → ${e.target.value}`
      );
    };
    this.rootEl.querySelector('#bgSolidColor').onchange = e => {
      this.cb.onBackgroundChange?.({ solidColor: e.target.value }, 'Change Background Color');
    };
    this.rootEl.querySelector('#bgGradTop').onchange = e => {
      this.cb.onBackgroundChange?.({ gradientTop: e.target.value }, 'Change Gradient Top');
    };
    this.rootEl.querySelector('#bgGradBottom').onchange = e => {
      this.cb.onBackgroundChange?.({ gradientBottom: e.target.value }, 'Change Gradient Bottom');
    };
    this.rootEl.querySelector('#bgImageUploadBtn').onclick = () => {
      this.rootEl.querySelector('#bgImageFileInput').click();
    };
    this.rootEl.querySelector('#bgImageFileInput').onchange = e => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (file) this.cb.onUploadBackgroundImage?.(file);
    };
    this.rootEl.querySelector('#bgImageRemoveBtn').onclick = () => {
      this.cb.onRemoveBackgroundImage?.();
    };

    // Environment controls
    this.rootEl.querySelector('#envUploadBtn').onclick = () => {
      this.rootEl.querySelector('#envFileInput').click();
    };
    this.rootEl.querySelector('#envFileInput').onchange = e => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (file) this.cb.onUploadEnvironment?.(file);
    };
    this.rootEl.querySelector('#envStudioBtn').onclick = () => {
      this.cb.onRemoveEnvironment?.(true);
    };
    this.rootEl.querySelector('#envRemoveBtn').onclick = () => {
      this.cb.onRemoveEnvironment?.(false);
    };
    this.rootEl.querySelector('#envSyncBgToggle').onchange = e => {
      this.cb.onDiscreteEnvChange?.(
        { syncBackground: e.target.checked },
        e.target.checked ? 'Sync Background to Env' : 'Unsync Background'
      );
    };

    this._bindEnvSlider('#envIntensity', '#envIntensityNum', 'intensity', 'Change Env Intensity');
    this._bindEnvSlider('#envRotation', '#envRotationNum', 'rotation', 'Rotate Environment');
  }

  _bindEnvSlider(rangeSel, numSel, key, label) {
    const range = this.rootEl.querySelector(rangeSel);
    const num = this.rootEl.querySelector(numSel);
    if (!range || !num) return;

    range.oninput = () => {
      if (this._activeEnvLiveKey !== key) {
        this._activeEnvLiveKey = key;
        this.cb.onBeginEnvEdit?.();
      }
      num.value = range.value;
      this.cb.onLiveEnvChange?.({ [key]: Number(range.value) });
    };
    range.onchange = () => {
      if (this._activeEnvLiveKey === key) {
        this._activeEnvLiveKey = null;
        this.cb.onCommitEnvEdit?.(label);
      } else {
        this.cb.onDiscreteEnvChange?.({ [key]: Number(range.value) }, label);
      }
    };
    num.onchange = () => {
      const val = Number(num.value);
      if (!Number.isFinite(val)) return;
      range.value = String(val);
      this.cb.onDiscreteEnvChange?.({ [key]: val }, label);
    };
  }

  _badgeForLightType(type) {
    const map = {
      ambient: 'AMB',
      directional: 'DIR',
      point: 'PNT',
      spot: 'SPT',
      hemisphere: 'HEM'
    };
    return map[type] || 'LGT';
  }

  /**
   * Re-renders the entire Lighting & Environment panel from LightingManager state.
   */
  render({ state, selectedLightId = null, editingTarget = false }) {
    if (!this.rootEl || !state) return;
    this._selectedLightId = selectedLightId;

    // Active preset highlight
    this.rootEl.querySelectorAll('[data-light-preset]').forEach(btn => {
      btn.classList.toggle('active-mode', btn.dataset.lightPreset === state.activePreset);
    });

    // Helpers toggle
    const helpersToggle = this.rootEl.querySelector('#lightHelpersToggle');
    if (helpersToggle) helpersToggle.checked = Boolean(state.helpersVisible);

    // Shadows
    const shadowsToggle = this.rootEl.querySelector('#globalShadowsToggle');
    if (shadowsToggle) shadowsToggle.checked = Boolean(state.shadowsEnabled);
    this.rootEl.querySelectorAll('[data-shadow-quality]').forEach(btn => {
      btn.classList.toggle('active-mode', btn.dataset.shadowQuality === state.shadowQuality);
    });

    // Background
    const bg = state.background;
    this.rootEl.querySelector('#bgVisibleToggle').checked = Boolean(bg.visible);
    this.rootEl.querySelector('#bgModeSelect').value = bg.mode;
    this.rootEl.querySelector('#bgSolidColor').value = bg.solidColor || '#0a0a0b';
    this.rootEl.querySelector('#bgSolidHex').textContent = bg.solidColor || '#0a0a0b';
    this.rootEl.querySelector('#bgGradTop').value = bg.gradientTop || '#141418';
    this.rootEl.querySelector('#bgGradTopHex').textContent = bg.gradientTop || '#141418';
    this.rootEl.querySelector('#bgGradBottom').value = bg.gradientBottom || '#08080a';
    this.rootEl.querySelector('#bgGradBottomHex').textContent = bg.gradientBottom || '#08080a';

    this.rootEl.querySelector('#bgSolidRow').style.display = bg.mode === 'solid' ? 'flex' : 'none';
    this.rootEl.querySelector('#bgGradientRows').style.display =
      bg.mode === 'gradient' ? 'flex' : 'none';
    this.rootEl.querySelector('#bgImageRow').style.display = bg.mode === 'image' ? 'flex' : 'none';
    this.rootEl.querySelector('#bgImageName').textContent = bg.imageName || 'None';
    this.rootEl.querySelector('#bgImageRemoveBtn').disabled = !bg.imageDataUrl;

    // Environment
    const env = state.environment;
    const envLabel =
      env.source === 'custom'
        ? env.fileName || 'Custom HDRI'
        : env.source === 'studio'
          ? 'Studio (Built-in)'
          : 'None';
    this.rootEl.querySelector('#envSourceLabel').textContent = envLabel;
    this.rootEl.querySelector('#envSyncBgToggle').checked = Boolean(env.syncBackground);
    this.rootEl.querySelector('#envIntensity').value = String(Number(env.intensity ?? 1).toFixed(2));
    this.rootEl.querySelector('#envIntensityNum').value = String(Number(env.intensity ?? 1).toFixed(2));
    this.rootEl.querySelector('#envRotation').value = String(Math.round(env.rotation ?? 0));
    this.rootEl.querySelector('#envRotationNum').value = String(Math.round(env.rotation ?? 0));

    // Lights list
    const listEl = this.rootEl.querySelector('#lightsList');
    listEl.innerHTML = '';

    if (state.lights.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'hierarchy-empty';
      empty.textContent = 'No lights in scene.';
      listEl.appendChild(empty);
    } else {
      for (const light of state.lights) {
        const row = document.createElement('div');
        row.className = 'hierarchy-item';
        row.dataset.lightId = light.id;
        if (light.id === selectedLightId) {
          row.classList.add('selected-primary');
        }
        row.onclick = e => {
          if (e.target.closest('button')) return;
          this.cb.onSelectLight?.(light.id, false);
        };

        const main = document.createElement('div');
        main.className = 'hierarchy-item-main';

        const swatch = document.createElement('span');
        swatch.className = 'dot';
        swatch.style.background = light.color;

        const badge = document.createElement('span');
        badge.className = 'hierarchy-type';
        badge.textContent = this._badgeForLightType(light.type);

        const name = document.createElement('span');
        name.className = 'hierarchy-name';
        name.textContent = light.name;

        main.append(swatch, badge, name);

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'hierarchy-btn is-danger';
        delBtn.dataset.lightAction = 'delete';
        delBtn.textContent = '✕';
        delBtn.title = `Delete ${light.name}`;
        delBtn.onclick = e => {
          e.stopPropagation();
          this.cb.onDeleteLight?.(light.id);
        };

        row.append(main, delBtn);
        listEl.appendChild(row);
      }
    }

    // Selected light inspector
    const selectedLight = state.lights.find(l => l.id === selectedLightId) || null;
    this._renderSelectedLightInspector(selectedLight, editingTarget);
  }

  _renderSelectedLightInspector(light, editingTarget) {
    const el = this.rootEl.querySelector('#selectedLightInspector');
    if (!el) return;

    if (!light) {
      el.style.display = 'none';
      el.innerHTML = '';
      return;
    }

    el.style.display = 'flex';
    const isPos = ['directional', 'point', 'spot'].includes(light.type);
    const hasTarget = light.type === 'directional' || light.type === 'spot';
    const maxIntensity = light.type === 'point' || light.type === 'spot' ? 150 : 5;
    const stepIntensity = light.type === 'point' || light.type === 'spot' ? 1 : 0.05;

    el.innerHTML = `
      <div class="light-inspector-title">
        <span>${light.name}</span>
        ${
          hasTarget
            ? `<div class="segmented-group btn-group" style="width:128px">
                 <button type="button" id="editLightPosBtn" class="${!editingTarget ? 'active-mode' : ''}">Light</button>
                 <button type="button" id="editLightTargetBtn" class="${editingTarget ? 'active-mode' : ''}">Target</button>
               </div>`
            : ''
        }
      </div>

      <div class="mat-prop-row">
        <span class="mat-prop-label">${light.type === 'hemisphere' ? 'Sky Color' : 'Color'}</span>
        <div class="mat-color-control">
          <input type="color" id="selLightColor" value="${light.color}">
          <span class="mat-hex">${light.color}</span>
        </div>
      </div>

      ${
        light.type === 'hemisphere'
          ? `<div class="mat-prop-row">
               <span class="mat-prop-label">Ground</span>
               <div class="mat-color-control">
                 <input type="color" id="selLightGroundColor" value="${light.groundColor || '#3f3830'}">
                 <span class="mat-hex">${light.groundColor || '#3f3830'}</span>
               </div>
             </div>`
          : ''
      }

      <div class="mat-prop-row">
        <span class="mat-prop-label">Intensity</span>
        <div class="mat-slider-pair">
          <input type="range" id="selLightIntensity" min="0" max="${maxIntensity}" step="${stepIntensity}" value="${light.intensity}">
          <input type="number" id="selLightIntensityNum" min="0" max="${maxIntensity * 2}" step="${stepIntensity}" value="${Number(light.intensity).toFixed(2)}">
        </div>
      </div>

      ${
        isPos
          ? `<div class="light-vec-row">
               <span class="sub-label">Pos</span>
               <input type="number" id="selLightPosX" step="0.5" value="${light.position[0].toFixed(1)}" aria-label="Position X">
               <input type="number" id="selLightPosY" step="0.5" value="${light.position[1].toFixed(1)}" aria-label="Position Y">
               <input type="number" id="selLightPosZ" step="0.5" value="${light.position[2].toFixed(1)}" aria-label="Position Z">
             </div>`
          : ''
      }

      ${
        hasTarget
          ? `<div class="light-vec-row">
               <span class="sub-label">Target</span>
               <input type="number" id="selLightTgtX" step="0.5" value="${light.target[0].toFixed(1)}" aria-label="Target X">
               <input type="number" id="selLightTgtY" step="0.5" value="${light.target[1].toFixed(1)}" aria-label="Target Y">
               <input type="number" id="selLightTgtZ" step="0.5" value="${light.target[2].toFixed(1)}" aria-label="Target Z">
             </div>`
          : ''
      }

      ${
        light.type === 'point' || light.type === 'spot'
          ? `<div class="mat-prop-row">
               <span class="mat-prop-label">Distance</span>
               <div class="mat-slider-pair">
                 <input type="range" id="selLightDistance" min="0" max="100" step="1" value="${light.distance ?? 30}">
                 <input type="number" id="selLightDistanceNum" min="0" max="200" step="1" value="${light.distance ?? 30}">
               </div>
             </div>
             <div class="mat-prop-row">
               <span class="mat-prop-label">Decay</span>
               <div class="mat-slider-pair">
                 <input type="range" id="selLightDecay" min="0" max="4" step="0.1" value="${light.decay ?? 2}">
                 <input type="number" id="selLightDecayNum" min="0" max="5" step="0.1" value="${light.decay ?? 2}">
               </div>
             </div>`
          : ''
      }

      ${
        light.type === 'spot'
          ? `<div class="mat-prop-row">
               <span class="mat-prop-label">Angle °</span>
               <div class="mat-slider-pair">
                 <input type="range" id="selLightAngle" min="5" max="85" step="1" value="${Math.round((light.angle * 180) / Math.PI)}">
                 <input type="number" id="selLightAngleNum" min="5" max="85" step="1" value="${Math.round((light.angle * 180) / Math.PI)}">
               </div>
             </div>
             <div class="mat-prop-row">
               <span class="mat-prop-label">Penumbra</span>
               <div class="mat-slider-pair">
                 <input type="range" id="selLightPenumbra" min="0" max="1" step="0.02" value="${light.penumbra ?? 0.35}">
                 <input type="number" id="selLightPenumbraNum" min="0" max="1" step="0.02" value="${light.penumbra ?? 0.35}">
               </div>
             </div>`
          : ''
      }

      ${
        isPos
          ? `<label class="mat-checkbox-row">
               <input type="checkbox" id="selLightCastShadow" ${light.castShadow ? 'checked' : ''}>
               <span>Cast Shadow</span>
             </label>
             <div class="mat-uv-grid">
               <div class="mat-uv-field">
                 <span>Map</span>
                 <select id="selLightMapSize" style="width:62px; padding:2px 4px; font-size:10.5px">
                   <option value="512" ${light.shadowMapSize === 512 ? 'selected' : ''}>512</option>
                   <option value="1024" ${light.shadowMapSize === 1024 ? 'selected' : ''}>1024</option>
                   <option value="2048" ${light.shadowMapSize === 2048 ? 'selected' : ''}>2048</option>
                 </select>
               </div>
               ${
                 light.type === 'directional'
                   ? `<div class="mat-uv-field">
                        <span>Bounds</span>
                        <input type="number" id="selLightBounds" min="4" max="60" step="1" value="${light.shadowBounds ?? 16}">
                      </div>`
                   : ''
               }
               <div class="mat-uv-field">
                 <span>Bias</span>
                 <input type="number" id="selLightBias" min="-0.02" max="0.02" step="0.0002" value="${light.shadowBias ?? -0.0005}">
               </div>
               <div class="mat-uv-field">
                 <span>N.Bias</span>
                 <input type="number" id="selLightNormalBias" min="0" max="0.1" step="0.005" value="${light.shadowNormalBias ?? 0.02}">
               </div>
             </div>`
          : ''
      }
    `;

    this._bindInspectorEvents(el, light);
  }

  _bindInspectorEvents(el, light) {
    const id = light.id;

    el.querySelector('#editLightPosBtn')?.addEventListener('click', () => {
      this.cb.onSelectLight?.(id, false);
    });
    el.querySelector('#editLightTargetBtn')?.addEventListener('click', () => {
      this.cb.onSelectLight?.(id, true);
    });

    const bindColor = (sel, key, label) => {
      const inp = el.querySelector(sel);
      if (!inp) return;
      inp.oninput = () => {
        if (this._activeLightLiveKey !== key) {
          this._activeLightLiveKey = key;
          this.cb.onBeginLightEdit?.(id);
        }
        this.cb.onLiveLightChange?.(id, { [key]: inp.value });
      };
      inp.onchange = () => {
        if (this._activeLightLiveKey === key) {
          this._activeLightLiveKey = null;
          this.cb.onCommitLightEdit?.(id, label);
        } else {
          this.cb.onDiscreteLightChange?.(id, { [key]: inp.value }, label);
        }
      };
    };

    const bindRange = (rSel, nSel, key, label, transform = v => v) => {
      const r = el.querySelector(rSel);
      const n = el.querySelector(nSel);
      if (!r || !n) return;
      r.oninput = () => {
        if (this._activeLightLiveKey !== key) {
          this._activeLightLiveKey = key;
          this.cb.onBeginLightEdit?.(id);
        }
        n.value = r.value;
        this.cb.onLiveLightChange?.(id, { [key]: transform(Number(r.value)) });
      };
      r.onchange = () => {
        if (this._activeLightLiveKey === key) {
          this._activeLightLiveKey = null;
          this.cb.onCommitLightEdit?.(id, label);
        } else {
          this.cb.onDiscreteLightChange?.(id, { [key]: transform(Number(r.value)) }, label);
        }
      };
      n.onchange = () => {
        const val = Number(n.value);
        if (!Number.isFinite(val)) return;
        r.value = String(val);
        this.cb.onDiscreteLightChange?.(id, { [key]: transform(val) }, label);
      };
    };

    bindColor('#selLightColor', 'color', `Color ${light.name}`);
    bindColor('#selLightGroundColor', 'groundColor', `Ground Color ${light.name}`);
    bindRange('#selLightIntensity', '#selLightIntensityNum', 'intensity', `Intensity ${light.name}`);
    bindRange('#selLightDistance', '#selLightDistanceNum', 'distance', `Distance ${light.name}`);
    bindRange('#selLightDecay', '#selLightDecayNum', 'decay', `Decay ${light.name}`);
    bindRange(
      '#selLightAngle',
      '#selLightAngleNum',
      'angle',
      `Angle ${light.name}`,
      deg => (deg * Math.PI) / 180
    );
    bindRange('#selLightPenumbra', '#selLightPenumbraNum', 'penumbra', `Penumbra ${light.name}`);

    const bindVec = (xSel, ySel, zSel, key, label) => {
      const ix = el.querySelector(xSel);
      const iy = el.querySelector(ySel);
      const iz = el.querySelector(zSel);
      if (!ix || !iy || !iz) return;
      const commit = () => {
        this.cb.onDiscreteLightChange?.(
          id,
          { [key]: [Number(ix.value) || 0, Number(iy.value) || 0, Number(iz.value) || 0] },
          label
        );
      };
      ix.onchange = commit;
      iy.onchange = commit;
      iz.onchange = commit;
    };
    bindVec('#selLightPosX', '#selLightPosY', '#selLightPosZ', 'position', `Move ${light.name}`);
    bindVec('#selLightTgtX', '#selLightTgtY', '#selLightTgtZ', 'target', `Aim ${light.name}`);

    el.querySelector('#selLightCastShadow')?.addEventListener('change', e => {
      this.cb.onDiscreteLightChange?.(
        id,
        { castShadow: e.target.checked },
        `${e.target.checked ? 'Enable' : 'Disable'} Shadow (${light.name})`
      );
    });
    el.querySelector('#selLightMapSize')?.addEventListener('change', e => {
      this.cb.onDiscreteLightChange?.(
        id,
        { shadowMapSize: Number(e.target.value) },
        `Shadow Map ${e.target.value}`
      );
    });
    el.querySelector('#selLightBounds')?.addEventListener('change', e => {
      this.cb.onDiscreteLightChange?.(
        id,
        { shadowBounds: Number(e.target.value) },
        `Shadow Bounds (${light.name})`
      );
    });
    el.querySelector('#selLightBias')?.addEventListener('change', e => {
      this.cb.onDiscreteLightChange?.(
        id,
        { shadowBias: Number(e.target.value) },
        `Shadow Bias (${light.name})`
      );
    });
    el.querySelector('#selLightNormalBias')?.addEventListener('change', e => {
      this.cb.onDiscreteLightChange?.(
        id,
        { shadowNormalBias: Number(e.target.value) },
        `Shadow Normal Bias (${light.name})`
      );
    });
  }
}
