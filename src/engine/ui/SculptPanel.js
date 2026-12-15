import { SCULPT_BRUSHES, FALLOFF_CURVES } from '../core/SculptManager.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Dedicated Sculpting UI Panel rendered inside the right sidebar's Sculpt tab.
 * Sections: MODE, BRUSHES, BRUSH SETTINGS, SYMMETRY, MESH.
 */
export class SculptPanel {
  /**
   * @param {object} config
   * @param {HTMLElement} config.rootEl
   * @param {function} config.onEnterSculpt
   * @param {function} config.onExitSculpt
   * @param {function} config.onSettingsChange
   * @param {function} config.onSubdivide
   */
  constructor({
    rootEl,
    onEnterSculpt,
    onExitSculpt,
    onSettingsChange,
    onSubdivide
  }) {
    this.rootEl = rootEl;
    this.onEnterSculpt = onEnterSculpt;
    this.onExitSculpt = onExitSculpt;
    this.onSettingsChange = onSettingsChange;
    this.onSubdivide = onSubdivide;

    this._lastState = null;
    this._buildDOM();
  }

  _buildDOM() {
    const brushButtonsHtml = SCULPT_BRUSHES.map(
      b => `
        <button type="button" class="sculpt-brush-btn" data-sculpt-brush="${b.id}" title="${escapeHtml(b.description)}">
          ${escapeHtml(b.label)}
        </button>`
    ).join('');

    const falloffOptionsHtml = FALLOFF_CURVES.map(
      f => `<option value="${f.id}">${escapeHtml(f.label)}</option>`
    ).join('');

    this.rootEl.innerHTML = `
      <div class="sculpt-section">
        <div class="sculpt-section-title">MODE</div>
        <div id="sculptTargetBanner" class="sculpt-target-row">
          <span id="sculptTargetName" class="sculpt-target-name">No mesh selected</span>
          <span id="sculptModeBadge" class="sculpt-badge">OBJECT</span>
        </div>
        <div class="sculpt-mode-actions">
          <button type="button" id="enterSculptBtn" class="btn-primary-full" disabled>Enter Sculpt Mode</button>
          <button type="button" id="exitSculptBtn" class="btn-secondary-full hidden">Exit Sculpt Mode</button>
        </div>
        <div id="sculptModeHint" class="hint" style="margin-top:6px">
          Select a mesh and enter Sculpt Mode. Drag on the mesh to sculpt, drag outside to orbit. Hold Alt to invert direction.
        </div>
      </div>

      <div class="sculpt-section">
        <div class="sculpt-section-title">BRUSHES</div>
        <div class="sculpt-brush-grid" id="sculptBrushGrid">
          ${brushButtonsHtml}
        </div>
        <div id="sculptBrushDesc" class="hint" style="margin-top:6px"></div>
      </div>

      <div class="sculpt-section">
        <div class="sculpt-section-title">BRUSH SETTINGS</div>

        <div class="sculpt-control-row">
          <label for="sculptRadiusSlider">Radius</label>
          <input type="range" id="sculptRadiusSlider" min="0.1" max="4.0" step="0.05" value="0.75">
          <input type="number" id="sculptRadiusNum" class="mat-num-input" min="0.05" max="6.0" step="0.05" value="0.75">
        </div>

        <div class="sculpt-control-row">
          <label for="sculptStrengthSlider">Strength</label>
          <input type="range" id="sculptStrengthSlider" min="0.05" max="1.0" step="0.05" value="0.35">
          <input type="number" id="sculptStrengthNum" class="mat-num-input" min="0.01" max="1.0" step="0.05" value="0.35">
        </div>

        <div class="sculpt-control-row">
          <label for="sculptFalloffSelect">Falloff</label>
          <select id="sculptFalloffSelect" class="mat-select" style="flex:1">
            ${falloffOptionsHtml}
          </select>
        </div>

        <div class="sculpt-control-row">
          <label for="sculptFalloffPowerSlider">Sharpness</label>
          <input type="range" id="sculptFalloffPowerSlider" min="0.2" max="3.0" step="0.1" value="1.0">
          <input type="number" id="sculptFalloffPowerNum" class="mat-num-input" min="0.2" max="3.0" step="0.1" value="1.0">
        </div>

        <div class="sculpt-control-row" id="sculptDirectionRow">
          <label>Direction</label>
          <div class="segmented-group btn-group" style="flex:1">
            <button type="button" data-sculpt-dir="1" class="active-mode">+ Add</button>
            <button type="button" data-sculpt-dir="-1">− Sub</button>
          </div>
        </div>

        <div class="sculpt-control-row hidden" id="sculptIterationsRow">
          <label for="sculptIterationsSlider">Iterations</label>
          <input type="range" id="sculptIterationsSlider" min="1" max="6" step="1" value="2">
          <input type="number" id="sculptIterationsNum" class="mat-num-input" min="1" max="6" step="1" value="2">
        </div>

        <div class="sculpt-control-row" style="margin-top:8px">
          <label>Symmetry</label>
          <div class="sculpt-sym-group">
            <button type="button" class="sculpt-sym-btn" data-sculpt-sym="x" title="Mirror across local X axis">X</button>
            <button type="button" class="sculpt-sym-btn" data-sculpt-sym="y" title="Mirror across local Y axis">Y</button>
            <button type="button" class="sculpt-sym-btn" data-sculpt-sym="z" title="Mirror across local Z axis">Z</button>
          </div>
        </div>
      </div>

      <div class="sculpt-section">
        <div class="sculpt-section-title">MESH</div>
        <div class="sculpt-stats-grid">
          <div class="sculpt-stat-box">
            <span class="sculpt-stat-label">Vertices</span>
            <span id="sculptStatVerts" class="sculpt-stat-val">0</span>
          </div>
          <div class="sculpt-stat-box">
            <span class="sculpt-stat-label">Triangles</span>
            <span id="sculptStatTris" class="sculpt-stat-val">0</span>
          </div>
          <div class="sculpt-stat-box">
            <span class="sculpt-stat-label">Polygons</span>
            <span id="sculptStatPolys" class="sculpt-stat-val">0</span>
          </div>
        </div>

        <div id="sculptLowDensityWarn" class="sculpt-warning hidden">
          Low mesh density detected. Subdivide the mesh for smoother sculpting deformation.
        </div>

        <button type="button" id="sculptSubdivideBtn" class="btn-secondary-full" style="margin-top:8px" disabled>
          Subdivide Mesh (×4 Triangles)
        </button>
      </div>
    `;

    this._bindEvents();
  }

  _bindEvents() {
    this.rootEl.querySelector('#enterSculptBtn').onclick = () => {
      this.onEnterSculpt?.();
    };
    this.rootEl.querySelector('#exitSculptBtn').onclick = () => {
      this.onExitSculpt?.();
    };
    this.rootEl.querySelector('#sculptSubdivideBtn').onclick = () => {
      this.onSubdivide?.();
    };

    this.rootEl.querySelectorAll('[data-sculpt-brush]').forEach(btn => {
      btn.onclick = () => {
        this.onSettingsChange?.({ brush: btn.dataset.sculptBrush });
      };
    });

    const bindRangePair = (sliderId, numId, key, parseFn = parseFloat) => {
      const slider = this.rootEl.querySelector(`#${sliderId}`);
      const num = this.rootEl.querySelector(`#${numId}`);
      slider.oninput = () => {
        const val = parseFn(slider.value);
        num.value = val;
        this.onSettingsChange?.({ [key]: val });
      };
      num.onchange = () => {
        const val = parseFn(num.value);
        if (Number.isFinite(val)) {
          slider.value = val;
          this.onSettingsChange?.({ [key]: val });
        }
      };
    };

    bindRangePair('sculptRadiusSlider', 'sculptRadiusNum', 'radius');
    bindRangePair('sculptStrengthSlider', 'sculptStrengthNum', 'strength');
    bindRangePair('sculptFalloffPowerSlider', 'sculptFalloffPowerNum', 'falloffPower');
    bindRangePair('sculptIterationsSlider', 'sculptIterationsNum', 'smoothIterations', v =>
      parseInt(v, 10)
    );

    this.rootEl.querySelector('#sculptFalloffSelect').onchange = e => {
      this.onSettingsChange?.({ falloff: e.target.value });
    };

    this.rootEl.querySelectorAll('[data-sculpt-dir]').forEach(btn => {
      btn.onclick = () => {
        this.onSettingsChange?.({ direction: Number(btn.dataset.sculptDir) });
      };
    });

    this.rootEl.querySelectorAll('[data-sculpt-sym]').forEach(btn => {
      btn.onclick = () => {
        const axis = btn.dataset.sculptSym;
        const current = Boolean(this._lastState?.settings?.symmetry?.[axis]);
        this.onSettingsChange?.({ symmetry: { [axis]: !current } });
      };
    });
  }

  /**
   * Synchronizes panel UI with current SculptManager and selection state.
   * @param {object} state
   * @param {boolean} state.active
   * @param {object | null} state.targetRecord
   * @param {boolean} state.canEnter
   * @param {object} state.settings
   * @param {{ vertexCount: number, triangleCount: number, polygonCount: number, isLowDensity: boolean }} state.stats
   */
  render(state) {
    this._lastState = state;
    const { active, targetRecord, canEnter, settings, stats } = state;

    const targetNameEl = this.rootEl.querySelector('#sculptTargetName');
    const modeBadgeEl = this.rootEl.querySelector('#sculptModeBadge');
    const enterBtn = this.rootEl.querySelector('#enterSculptBtn');
    const exitBtn = this.rootEl.querySelector('#exitSculptBtn');
    const subdivideBtn = this.rootEl.querySelector('#sculptSubdivideBtn');
    const warnEl = this.rootEl.querySelector('#sculptLowDensityWarn');

    if (targetRecord) {
      targetNameEl.textContent = targetRecord.name;
    } else {
      targetNameEl.textContent = 'No mesh selected';
    }

    modeBadgeEl.textContent = active ? 'SCULPT' : 'OBJECT';
    modeBadgeEl.classList.toggle('sculpt-badge-active', active);

    enterBtn.classList.toggle('hidden', active);
    enterBtn.disabled = !canEnter;
    exitBtn.classList.toggle('hidden', !active);

    // Active brush button & description
    this.rootEl.querySelectorAll('[data-sculpt-brush]').forEach(btn => {
      btn.classList.toggle('active-mode', btn.dataset.sculptBrush === settings.brush);
    });
    const brushMeta = SCULPT_BRUSHES.find(b => b.id === settings.brush);
    this.rootEl.querySelector('#sculptBrushDesc').textContent = brushMeta?.description || '';

    // Sliders & numeric values
    const syncInput = (id, val) => {
      const el = this.rootEl.querySelector(`#${id}`);
      if (el && document.activeElement !== el) {
        el.value = val;
      }
    };
    syncInput('sculptRadiusSlider', settings.radius);
    syncInput('sculptRadiusNum', Number(settings.radius).toFixed(2));
    syncInput('sculptStrengthSlider', settings.strength);
    syncInput('sculptStrengthNum', Number(settings.strength).toFixed(2));
    syncInput('sculptFalloffSelect', settings.falloff);
    syncInput('sculptFalloffPowerSlider', settings.falloffPower);
    syncInput('sculptFalloffPowerNum', Number(settings.falloffPower).toFixed(1));
    syncInput('sculptIterationsSlider', settings.smoothIterations);
    syncInput('sculptIterationsNum', settings.smoothIterations);

    // Contextual brush rows
    const showDirection = settings.brush === 'draw' || settings.brush === 'inflate';
    this.rootEl.querySelector('#sculptDirectionRow').classList.toggle('hidden', !showDirection);
    this.rootEl.querySelectorAll('[data-sculpt-dir]').forEach(btn => {
      btn.classList.toggle('active-mode', Number(btn.dataset.sculptDir) === settings.direction);
    });

    const showIterations = settings.brush === 'smooth';
    this.rootEl
      .querySelector('#sculptIterationsRow')
      .classList.toggle('hidden', !showIterations);

    // Symmetry buttons
    this.rootEl.querySelectorAll('[data-sculpt-sym]').forEach(btn => {
      const axis = btn.dataset.sculptSym;
      btn.classList.toggle('active-mode', Boolean(settings.symmetry?.[axis]));
    });

    // Mesh stats & subdivision
    this.rootEl.querySelector('#sculptStatVerts').textContent = (
      stats?.vertexCount ?? 0
    ).toLocaleString();
    this.rootEl.querySelector('#sculptStatTris').textContent = (
      stats?.triangleCount ?? 0
    ).toLocaleString();
    this.rootEl.querySelector('#sculptStatPolys').textContent = (
      stats?.polygonCount ?? 0
    ).toLocaleString();

    const hasMesh = Boolean(targetRecord?.mesh?.isMesh);
    subdivideBtn.disabled = !hasMesh;
    warnEl.classList.toggle('hidden', !hasMesh || !stats?.isLowDensity);
  }
}
