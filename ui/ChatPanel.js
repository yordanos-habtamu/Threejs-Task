function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Integrated AI Chatbot Panel rendered inside the right sidebar's AI tab.
 * Communicates with the backend /api/chat endpoint and executes validated
 * tool calls through EditorAPI (never touching Three.js objects directly).
 */
export class ChatPanel {
  /**
   * @param {object} config
   * @param {HTMLElement} config.rootEl
   * @param {import('../core/EditorAPI.js').EditorAPI} config.editorAPI
   */
  constructor({ rootEl, editorAPI }) {
    this.rootEl = rootEl;
    this.editorAPI = editorAPI;
    this.messages = [];
    this.pendingConfirmation = null;
    this.loading = false;
    this.providerLabel = 'Connecting...';
    this.bridgeConnected = false;

    this._buildDOM();
    this._fetchHealth();
  }

  _buildDOM() {
    this.rootEl.innerHTML = `
      <div class="chat-header">
        <div class="chat-status-wrap">
          <span id="chatBridgeDot" class="chat-dot" title="Editor Bridge Status"></span>
          <span id="chatProviderBadge" class="chat-provider-badge">AI Assistant</span>
        </div>
        <button type="button" id="chatClearBtn" class="btn-compact btn-ghost" title="Clear conversation">Clear</button>
      </div>

      <div class="chat-quick-prompts" id="chatQuickPrompts">
        <button type="button" class="chat-chip" data-prompt="Create a cube and a sphere">Cube + Sphere</button>
        <button type="button" class="chat-chip" data-prompt="Move the sphere above the cube">Stack</button>
        <button type="button" class="chat-chip" data-prompt="Select both objects and merge them">Merge</button>
        <button type="button" class="chat-chip" data-prompt="Make the result metallic gold">Gold</button>
        <button type="button" class="chat-chip" data-prompt="Add a spotlight above the object">Spotlight</button>
      </div>

      <div id="chatMessages" class="chat-messages" aria-live="polite">
        <div class="chat-empty">
          Ask me to create objects, transform them, run Booleans, edit materials, add lights, sculpt, or save your project.
        </div>
      </div>

      <div id="chatConfirmBox" class="chat-confirm-box hidden">
        <div class="chat-confirm-title">Confirm Destructive Action</div>
        <div id="chatConfirmText" class="chat-confirm-text"></div>
        <div class="chat-confirm-actions">
          <button type="button" id="chatConfirmYes" class="btn-compact btn-danger-compact">Confirm</button>
          <button type="button" id="chatConfirmNo" class="btn-compact btn-ghost">Cancel</button>
        </div>
      </div>

      <div id="chatLoading" class="chat-loading hidden">
        <span class="chat-spinner"></span>
        <span>Thinking & executing...</span>
      </div>

      <form id="chatForm" class="chat-input-row">
        <textarea id="chatInput" class="chat-input" rows="2" placeholder="Describe a 3D action... (Enter to send)"></textarea>
        <button type="submit" id="chatSendBtn" class="chat-send-btn">Send</button>
      </form>
    `;

    this._bindEvents();
  }

  _bindEvents() {
    const form = this.rootEl.querySelector('#chatForm');
    const input = this.rootEl.querySelector('#chatInput');

    form.onsubmit = e => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text || this.loading) return;
      input.value = '';
      this.sendMessage(text);
    };

    input.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        form.requestSubmit();
      }
    });

    this.rootEl.querySelector('#chatClearBtn').onclick = () => this.clearConversation();

    this.rootEl.querySelectorAll('[data-prompt]').forEach(btn => {
      btn.onclick = () => {
        if (this.loading) return;
        this.sendMessage(btn.dataset.prompt);
      };
    });

    this.rootEl.querySelector('#chatConfirmYes').onclick = () => this.confirmPendingAction();
    this.rootEl.querySelector('#chatConfirmNo').onclick = () => this.cancelPendingAction();
  }

  async _fetchHealth() {
    try {
      const resp = await fetch('/api/health');
      if (resp.ok) {
        const data = await resp.json();
        const label =
          data.provider === 'local'
            ? 'Local Planner'
            : `${data.provider.toUpperCase()} · ${data.model}`;
        this.providerLabel = label;
        this.setBridgeStatus(Boolean(data.bridgeConnected));
        this._updateHeader();
        return;
      }
    } catch {
      // Backend not running on same origin
    }
    this.providerLabel = 'Offline (Start server.mjs)';
    this._updateHeader();
  }

  setBridgeStatus(connected) {
    this.bridgeConnected = Boolean(connected);
    this._updateHeader();
  }

  _updateHeader() {
    const dot = this.rootEl.querySelector('#chatBridgeDot');
    const badge = this.rootEl.querySelector('#chatProviderBadge');
    if (dot) {
      dot.classList.toggle('connected', this.bridgeConnected);
      dot.title = this.bridgeConnected
        ? 'MCP / Editor Bridge Connected'
        : 'Editor Bridge Disconnected';
    }
    if (badge) {
      badge.textContent = this.providerLabel;
    }
  }

  clearConversation() {
    this.messages = [];
    this.pendingConfirmation = null;
    this._renderConfirmBox();
    this._renderMessages();
  }

  _setLoading(isLoading) {
    this.loading = isLoading;
    const loadingEl = this.rootEl.querySelector('#chatLoading');
    const sendBtn = this.rootEl.querySelector('#chatSendBtn');
    const input = this.rootEl.querySelector('#chatInput');
    if (loadingEl) loadingEl.classList.toggle('hidden', !isLoading);
    if (sendBtn) sendBtn.disabled = isLoading;
    if (input) input.disabled = isLoading;
  }

  /**
   * Sends a natural language prompt to the AI backend, executes validated tool
   * calls via EditorAPI, and records the structured outcome in the chat log.
   * @param {string} text
   * @returns {Promise<object>}
   */
  async sendMessage(text) {
    const userText = String(text || '').trim();
    if (!userText) return { success: false, error: 'Empty message.' };

    this.pendingConfirmation = null;
    this._renderConfirmBox();

    this.messages.push({ role: 'user', content: userText });
    this._renderMessages();
    this._setLoading(true);

    try {
      const sceneSummary = this.editorAPI.getSceneSummary().data;
      const historyForServer = this.messages.slice(-10).map(m => ({
        role: m.role,
        content: m.content
      }));

      const resp = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: userText,
          sceneSummary,
          history: historyForServer
        })
      });

      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        throw new Error(errData.error || `Backend returned HTTP ${resp.status}`);
      }

      const plan = await resp.json();
      if (plan.provider) {
        this.providerLabel =
          plan.provider === 'local'
            ? 'Local Planner'
            : `${plan.provider.toUpperCase()} · ${plan.model}`;
        this._updateHeader();
      }

      const toolCalls = Array.isArray(plan.toolCalls) ? plan.toolCalls : [];

      if (toolCalls.length === 0) {
        const assistantMsg = {
          role: 'assistant',
          content: plan.reply || 'Could you clarify what you would like me to do?',
          actions: [],
          isError: Boolean(plan.validationErrors?.length)
        };
        if (plan.validationErrors?.length) {
          assistantMsg.content += ` (${plan.validationErrors.join('; ')})`;
        }
        this.messages.push(assistantMsg);
        this._renderMessages();
        return { success: true, plan, execution: null };
      }

      const execution = await this.editorAPI.executePlan(toolCalls, {
        confirmed: false,
        rollbackOnError: true
      });

      if (execution.requiresConfirmation) {
        this.pendingConfirmation = {
          prompt: execution.confirmationPrompt,
          steps: execution.pendingSteps
        };
        this._renderConfirmBox();
        this.messages.push({
          role: 'assistant',
          content: `Confirmation required: ${execution.confirmationPrompt}`,
          actions: execution.results
        });
        this._renderMessages();
        return { success: false, requiresConfirmation: true, plan, execution };
      }

      const summaryText = this._formatExecutionSummary(plan.reply, execution);
      this.messages.push({
        role: 'assistant',
        content: summaryText,
        actions: execution.results,
        isError: !execution.success
      });
      this._renderMessages();
      return { success: execution.success, plan, execution };
    } catch (err) {
      const errMsg = err.message || 'Failed to communicate with AI backend.';
      this.messages.push({
        role: 'assistant',
        content: `Error: ${errMsg}`,
        actions: [],
        isError: true
      });
      this._renderMessages();
      return { success: false, error: errMsg };
    } finally {
      this._setLoading(false);
    }
  }

  async confirmPendingAction() {
    if (!this.pendingConfirmation) return { success: false, error: 'No pending action.' };
    const { steps } = this.pendingConfirmation;
    this.pendingConfirmation = null;
    this._renderConfirmBox();
    this._setLoading(true);

    try {
      const execution = await this.editorAPI.executePlan(steps, {
        confirmed: true,
        rollbackOnError: true
      });
      const summaryText = this._formatExecutionSummary('Confirmed action executed.', execution);
      this.messages.push({
        role: 'assistant',
        content: summaryText,
        actions: execution.results,
        isError: !execution.success
      });
      this._renderMessages();
      return { success: execution.success, execution };
    } finally {
      this._setLoading(false);
    }
  }

  cancelPendingAction() {
    if (!this.pendingConfirmation) return;
    this.pendingConfirmation = null;
    this._renderConfirmBox();
    this.messages.push({
      role: 'assistant',
      content: 'Destructive action cancelled. Scene was not modified.',
      actions: []
    });
    this._renderMessages();
  }

  _formatExecutionSummary(baseReply, execution) {
    if (!execution.success) {
      const rollbackNote = execution.rolledBack
        ? ' Earlier steps in this command were rolled back automatically.'
        : '';
      return `Action failed (${execution.failedStep || 'tool'}): ${execution.error}${rollbackNote}`;
    }

    // Special formatting for scene summary query
    const summaryAction = execution.results.find(r => r.tool === 'get_scene_summary' && r.success);
    if (summaryAction?.data) {
      const d = summaryAction.data;
      const names = d.objects.map(o => `${o.name} (${o.type})`).join(', ') || 'none';
      return `Scene has ${d.objectCount} object(s): ${names}. Lights: ${d.lights.length}. Selected: ${d.selectedIds.length}.`;
    }

    const doneMsgs = execution.results
      .filter(r => r.success && r.message)
      .map(r => r.message);

    return doneMsgs.length > 0 ? doneMsgs.join(' ') : baseReply || 'Done.';
  }

  _renderConfirmBox() {
    const box = this.rootEl.querySelector('#chatConfirmBox');
    const txt = this.rootEl.querySelector('#chatConfirmText');
    if (!box || !txt) return;
    if (!this.pendingConfirmation) {
      box.classList.add('hidden');
      txt.textContent = '';
    } else {
      box.classList.remove('hidden');
      txt.textContent = this.pendingConfirmation.prompt;
    }
  }

  _renderMessages() {
    const listEl = this.rootEl.querySelector('#chatMessages');
    if (!listEl) return;

    if (this.messages.length === 0) {
      listEl.innerHTML = `
        <div class="chat-empty">
          Ask me to create objects, transform them, run Booleans, edit materials, add lights, sculpt, or save your project.
        </div>`;
      return;
    }

    listEl.innerHTML = this.messages
      .map(msg => {
        const roleClass = msg.role === 'user' ? 'chat-msg-user' : 'chat-msg-assistant';
        const errClass = msg.isError ? ' chat-msg-error' : '';
        const actionsHtml =
          Array.isArray(msg.actions) && msg.actions.length > 0
            ? `<div class="chat-action-list">${msg.actions
                .map(
                  a =>
                    `<span class="chat-action-pill ${a.success ? 'ok' : 'fail'}" title="${escapeHtml(a.message || a.error || '')}">${a.success ? '✓' : '✕'} ${escapeHtml(a.tool)}</span>`
                )
                .join('')}</div>`
            : '';

        return `
          <div class="chat-msg ${roleClass}${errClass}">
            <div class="chat-msg-body">${escapeHtml(msg.content)}</div>
            ${actionsHtml}
          </div>
        `;
      })
      .join('');

    listEl.scrollTop = listEl.scrollHeight;
  }
}
