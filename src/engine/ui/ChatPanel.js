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
    this.attachedImages = [];
    this.pendingConfirmation = null;
    this.loading = false;
    this.abortLoop = false;
    this.enhancePrompt = true;
    this.visualRefine = true;
    this.providerLabel = 'Connecting...';
    this.bridgeConnected = false;
    this.projectContext = null;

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
        <div class="chat-header-actions">
          <button type="button" id="chatEnhanceToggle" class="btn-compact chat-enhance-toggle active" title="Prompt Quality Layer: expands prompts & images into grounded 3D blueprints before tool execution">Enhance: ON</button>
          <button type="button" id="chatRefineToggle" class="btn-compact chat-enhance-toggle active" title="Visual Self-Critique: compares live 3D viewport render against your reference image and auto-refines the model">Refine: ON</button>
          <button type="button" id="chatHandoffBtn" class="btn-compact btn-ghost" title="Copy structured Markdown handoff (chat + 3D blueprint + scene state) to share with another AI agent">Handoff</button>
          <button type="button" id="chatClearBtn" class="btn-compact btn-ghost" title="Clear conversation">Clear</button>
        </div>
      </div>

      <div class="chat-quick-prompts" id="chatQuickPrompts">
        <button type="button" class="chat-chip chat-chip-image" id="chatQuickImageBtn" title="Upload a photo, sketch, or concept art to build in 3D">📷 Build from Image</button>
        <button type="button" class="chat-chip" data-prompt="Create a cube and a sphere">Cube + Sphere</button>
        <button type="button" class="chat-chip" data-prompt="Move the sphere above the cube">Stack</button>
        <button type="button" class="chat-chip" data-prompt="Select both objects and merge them">Merge</button>
        <button type="button" class="chat-chip" data-prompt="Make the result metallic gold">Gold</button>
        <button type="button" class="chat-chip" data-prompt="Add a spotlight above the object">Spotlight</button>
      </div>

      <div id="chatMessages" class="chat-messages" aria-live="polite">
        <div class="chat-empty">
          Ask me to build 3D objects, edit materials, sculpt, light scenes — or <strong>drop / paste / upload an image</strong> to reconstruct it in 3D!
        </div>
      </div>

      <div id="chatDropOverlay" class="chat-drop-overlay hidden">
        <div class="chat-drop-overlay-inner">Drop reference image(s) to build in 3D</div>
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
        <span id="chatLoadingText">Enhancing & planning...</span>
        <button type="button" id="chatStopBtn" class="btn-compact btn-ghost chat-stop-btn" title="Stop autonomous loop">Stop</button>
      </div>

      <div id="chatAttachments" class="chat-attachments hidden"></div>

      <form id="chatForm" class="chat-input-row">
        <input type="file" id="chatImageInput" accept="image/png,image/jpeg,image/webp,image/gif" multiple class="hidden" />
        <button type="button" id="chatImageBtn" class="chat-attach-btn" title="Attach reference image(s) for Image-to-3D (or paste / drag & drop)">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
            <circle cx="8.5" cy="8.5" r="1.5"></circle>
            <polyline points="21 15 16 10 5 21"></polyline>
          </svg>
        </button>
        <textarea id="chatInput" class="chat-input" rows="2" placeholder="Describe a 3D model, or paste/drop an image..."></textarea>
        <button type="submit" id="chatSendBtn" class="chat-send-btn">Send</button>
      </form>
    `;

    this._bindEvents();
  }

  _bindEvents() {
    const form = this.rootEl.querySelector('#chatForm');
    const input = this.rootEl.querySelector('#chatInput');
    const imageInput = this.rootEl.querySelector('#chatImageInput');
    const imageBtn = this.rootEl.querySelector('#chatImageBtn');
    const quickImageBtn = this.rootEl.querySelector('#chatQuickImageBtn');
    const dropOverlay = this.rootEl.querySelector('#chatDropOverlay');
    const handoffBtn = this.rootEl.querySelector('#chatHandoffBtn');

    if (handoffBtn) {
      handoffBtn.onclick = () => this.copyAgentHandoff(handoffBtn);
    }

    form.onsubmit = e => {
      e.preventDefault();
      const text = input.value.trim();
      if ((!text && this.attachedImages.length === 0) || this.loading) return;
      const imagesToSend = [...this.attachedImages];
      input.value = '';
      this.attachedImages = [];
      this._renderAttachments();
      this.sendMessage(text, imagesToSend);
    };

    input.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        form.requestSubmit();
      }
    });

    // Clipboard paste support for screenshots / copied images
    input.addEventListener('paste', e => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const imageFiles = [];
      for (const item of items) {
        if (item.type && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) imageFiles.push(file);
        }
      }
      if (imageFiles.length > 0) {
        e.preventDefault();
        this._addImageFiles(imageFiles);
      }
    });

    const openPicker = () => {
      if (this.loading || !imageInput) return;
      imageInput.value = '';
      imageInput.click();
    };
    if (imageBtn) imageBtn.onclick = openPicker;
    if (quickImageBtn) quickImageBtn.onclick = openPicker;

    if (imageInput) {
      imageInput.onchange = () => {
        if (imageInput.files && imageInput.files.length > 0) {
          this._addImageFiles(Array.from(imageInput.files));
        }
      };
    }

    // Drag & Drop image support over the entire chat panel
    let dragDepth = 0;
    const hasFiles = e => Array.from(e.dataTransfer?.types || []).includes('Files');
    this.rootEl.addEventListener('dragenter', e => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth += 1;
      dropOverlay?.classList.remove('hidden');
    });
    this.rootEl.addEventListener('dragover', e => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    });
    this.rootEl.addEventListener('dragleave', e => {
      if (!hasFiles(e)) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) dropOverlay?.classList.add('hidden');
    });
    this.rootEl.addEventListener('drop', e => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth = 0;
      dropOverlay?.classList.add('hidden');
      const files = Array.from(e.dataTransfer?.files || []).filter(f => f.type.startsWith('image/'));
      if (files.length > 0) {
        this._addImageFiles(files);
      }
    });

    this.rootEl.querySelector('#chatClearBtn').onclick = () => this.clearConversation();

    const stopBtn = this.rootEl.querySelector('#chatStopBtn');
    if (stopBtn) {
      stopBtn.onclick = () => {
        this.abortLoop = true;
        this._setLoading(true, 'Stopping after current step...');
      };
    }

    const enhanceBtn = this.rootEl.querySelector('#chatEnhanceToggle');
    if (enhanceBtn) {
      enhanceBtn.onclick = () => {
        this.enhancePrompt = !this.enhancePrompt;
        enhanceBtn.classList.toggle('active', this.enhancePrompt);
        enhanceBtn.textContent = this.enhancePrompt ? 'Enhance: ON' : 'Enhance: OFF';
      };
    }

    const refineBtn = this.rootEl.querySelector('#chatRefineToggle');
    if (refineBtn) {
      refineBtn.onclick = () => {
        this.visualRefine = !this.visualRefine;
        refineBtn.classList.toggle('active', this.visualRefine);
        refineBtn.textContent = this.visualRefine ? 'Refine: ON' : 'Refine: OFF';
      };
    }

    this.rootEl.querySelectorAll('[data-prompt]').forEach(btn => {
      btn.onclick = () => {
        if (this.loading) return;
        this.sendMessage(btn.dataset.prompt);
      };
    });

    this.rootEl.querySelector('#chatConfirmYes').onclick = () => this.confirmPendingAction();
    this.rootEl.querySelector('#chatConfirmNo').onclick = () => this.cancelPendingAction();
  }

  async _addImageFiles(files) {
    const MAX_IMAGES = 3;
    for (const file of files) {
      if (this.attachedImages.length >= MAX_IMAGES) break;
      try {
        const processed = await this._processImageFile(file);
        if (processed) {
          this.attachedImages.push(processed);
        }
      } catch {
        // Ignore unreadable files
      }
    }
    this._renderAttachments();
    this.rootEl.querySelector('#chatInput')?.focus();
  }

  _processImageFile(file, maxSize = 1024) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image data.'));
        img.onload = () => {
          const w = img.naturalWidth || img.width || 512;
          const h = img.naturalHeight || img.height || 512;
          const scale = Math.min(1, maxSize / Math.max(w, h));
          const outW = Math.max(32, Math.round(w * scale));
          const outH = Math.max(32, Math.round(h * scale));

          const canvas = document.createElement('canvas');
          canvas.width = outW;
          canvas.height = outH;
          const ctx = canvas.getContext('2d');
          const isPng = file.type === 'image/png';
          if (!isPng) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, outW, outH);
          }
          ctx.drawImage(img, 0, 0, outW, outH);

          const outMime = isPng ? 'image/png' : 'image/jpeg';
          const dataUrl = isPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.86);
          const base64 = dataUrl.split(',')[1] || '';
          resolve({
            dataUrl,
            mimeType: outMime,
            base64,
            name: file.name || `reference_${this.attachedImages.length + 1}.${isPng ? 'png' : 'jpg'}`
          });
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  _renderAttachments() {
    const container = this.rootEl.querySelector('#chatAttachments');
    if (!container) return;
    if (this.attachedImages.length === 0) {
      container.classList.add('hidden');
      container.innerHTML = '';
      return;
    }
    container.classList.remove('hidden');
    container.innerHTML = this.attachedImages
      .map(
        (img, idx) => `
          <div class="chat-attachment-thumb" title="${escapeHtml(img.name)}">
            <img src="${img.dataUrl}" alt="${escapeHtml(img.name)}" />
            <span class="chat-attachment-tag">Ref ${idx + 1}</span>
            <button type="button" class="chat-attachment-remove" data-remove-idx="${idx}" title="Remove image">&times;</button>
          </div>
        `
      )
      .join('');

    container.querySelectorAll('[data-remove-idx]').forEach(btn => {
      btn.onclick = () => {
        const idx = Number(btn.dataset.removeIdx);
        if (Number.isInteger(idx)) {
          this.attachedImages.splice(idx, 1);
          this._renderAttachments();
        }
      };
    });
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

  async setProjectContext(ctx) {
    this.projectContext = ctx || null;
    if (!ctx?.projectId) return;
    try {
      const resp = await fetch(`/api/projects/${encodeURIComponent(ctx.projectId)}/chat`);
      if (!resp.ok) return;
      const data = await resp.json();
      if (Array.isArray(data.messages) && data.messages.length > 0) {
        this.messages = data.messages.map(m => ({
          role: m.role === 'user' ? 'user' : 'assistant',
          content: String(m.content || ''),
          actions: Array.isArray(m.actionsSummary)
            ? m.actionsSummary.map(a => ({ tool: a.tool, success: a.success !== false }))
            : [],
          enhancement: m.blueprint ? { blueprint: m.blueprint, repaired: false } : null,
          isError: false
        }));
        this._renderMessages();
      }
    } catch {
      // Non-fatal if offline
    }
  }

  _persistTurn({ role, content, blueprint = null, actions = [], provider = null, model = null, imageCount = 0 }) {
    const projectId = this.projectContext?.projectId;
    if (!projectId || !content) return;
    const actionsSummary = (actions || [])
      .slice(0, 60)
      .map(a => ({ tool: String(a.tool || a.name || 'tool'), success: a.success !== false }));

    fetch(`/api/projects/${encodeURIComponent(projectId)}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role,
        content: String(content).slice(0, 12000),
        blueprint: blueprint ? String(blueprint).slice(0, 12000) : null,
        actionsSummary,
        provider,
        model,
        imageCount: Number(imageCount) || 0
      })
    }).catch(() => {});
  }

  /**
   * Token-optimized sliding context window for multi-hour sessions:
   * - Compresses older turns (> 8) into a single concise session summary + latest blueprint.
   * - Keeps the latest 8 turns crisp with 1-line tool tags (60-80% fewer prompt tokens).
   */
  _buildOptimizedHistory() {
    const all = this.messages.filter(m => !m.isError);
    const WINDOW = 8;
    const history = [];

    if (all.length > WINDOW) {
      const older = all.slice(0, all.length - WINDOW);
      const olderGoals = older
        .filter(m => m.role === 'user')
        .map(m => String(m.content || '').trim().slice(0, 140))
        .filter(Boolean)
        .slice(-6);
      const latestOlderBlueprint = [...older]
        .reverse()
        .find(m => m.enhancement?.blueprint)?.enhancement?.blueprint;

      const summaryParts = [];
      if (olderGoals.length > 0) {
        summaryParts.push(`Earlier user requests in this session:\n- ${olderGoals.join('\n- ')}`);
      }
      if (latestOlderBlueprint) {
        summaryParts.push(`Latest 3D Blueprint:\n${String(latestOlderBlueprint).slice(0, 1200)}`);
      }
      if (summaryParts.length > 0) {
        history.push({
          role: 'assistant',
          content: `[Compressed Earlier Context]\n${summaryParts.join('\n\n')}`
        });
      }
    }

    const recent = all.slice(-WINDOW);
    for (const m of recent) {
      let text = String(m.content || '').trim().slice(0, 1200);
      if (m.role === 'assistant' && Array.isArray(m.actions) && m.actions.length > 0) {
        const toolNames = m.actions.slice(0, 12).map(a => a.tool).join(', ');
        text += `\n[Executed tools: ${toolNames}]`;
      }
      history.push({ role: m.role, content: text });
    }

    return history;
  }

  async copyAgentHandoff(btnEl = null) {
    const summary = this.editorAPI?.getSceneSummary?.()?.data || {};
    const objects = Array.isArray(summary.objects) ? summary.objects : [];
    const latestBlueprint = [...this.messages]
      .reverse()
      .find(m => m.enhancement?.blueprint)?.enhancement?.blueprint;

    const projectName = this.projectContext?.projectName || 'TESSEL Sandbox Scene';
    const projectId = this.projectContext?.projectId || null;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const exportUrl =
      projectId && this.projectContext?.shareMode === 'link_view' && this.projectContext?.shareToken
        ? `${origin}/api/projects/${projectId}/chat/export?format=md&share=${this.projectContext.shareToken}`
        : null;

    const lines = [
      `# TESSEL 3D Project — AI Agent Handoff`,
      ``,
      `- **Project:** ${projectName}`,
      ...(projectId ? [`- **Project ID:** \`${projectId}\``] : []),
      ...(exportUrl ? [`- **Live Agent Export URL:** ${exportUrl}`] : []),
      `- **Objects in Scene:** ${objects.length}`
    ];

    if (objects.length > 0) {
      lines.push(``, `## Current Scene Elements`);
      for (const o of objects.slice(0, 40)) {
        lines.push(`- ${o.name} (\`${o.type}\`) at (${o.position?.x ?? 0}, ${o.position?.y ?? 0}, ${o.position?.z ?? 0})`);
      }
    }

    if (latestBlueprint) {
      lines.push(``, `## Latest 3D Blueprint`, ``, String(latestBlueprint).trim());
    }

    lines.push(``, `## Conversation History (${this.messages.length} turns)`);
    for (const m of this.messages) {
      const label = m.role === 'user' ? 'User' : 'TESSEL AI';
      const tools =
        Array.isArray(m.actions) && m.actions.length > 0
          ? ` _[Tools: ${m.actions.map(a => a.tool).join(', ')}]_`
          : '';
      lines.push(``, `### ${label}${tools}`, String(m.content || '').trim());
    }

    lines.push(
      ``,
      `---`,
      `> Continue assisting the user with this 3D project using the scene state, blueprint, and chat history above.`
    );

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      if (btnEl) {
        const prev = btnEl.textContent;
        btnEl.textContent = 'Copied!';
        setTimeout(() => {
          btnEl.textContent = prev || 'Handoff';
        }, 2000);
      }
    } catch {
      // Fallback: download as markdown file
      const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'tessel-agent-handoff.md';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  clearConversation() {
    this.messages = [];
    this.attachedImages = [];
    this.pendingConfirmation = null;
    this._renderAttachments();
    this._renderConfirmBox();
    this._renderMessages();
    if (this.projectContext?.projectId) {
      fetch(`/api/projects/${encodeURIComponent(this.projectContext.projectId)}/chat`, {
        method: 'DELETE'
      }).catch(() => {});
    }
  }

  _setLoading(isLoading, statusText = null) {
    this.loading = isLoading;
    const loadingEl = this.rootEl.querySelector('#chatLoading');
    const loadingTextEl = this.rootEl.querySelector('#chatLoadingText');
    const sendBtn = this.rootEl.querySelector('#chatSendBtn');
    const input = this.rootEl.querySelector('#chatInput');
    const imgBtn = this.rootEl.querySelector('#chatImageBtn');
    if (loadingTextEl) {
      loadingTextEl.textContent =
        statusText ||
        (this.enhancePrompt ? 'Enhancing & planning...' : 'Thinking & executing...');
    }
    if (loadingEl) loadingEl.classList.toggle('hidden', !isLoading);
    if (sendBtn) sendBtn.disabled = isLoading;
    if (input) input.disabled = isLoading;
    if (imgBtn) imgBtn.disabled = isLoading;
  }

  /**
   * Sends a natural language prompt (and optional reference image(s)) to the AI backend,
   * executes validated tool calls via EditorAPI, loops autonomously across multi-step
   * phases or recoverable execution errors, and optionally runs a Vision Self-Critique
   * pass comparing the live 3D viewport render against the reference image(s).
   * @param {string} text
   * @param {Array<{ dataUrl: string, mimeType: string, base64: string, name: string }>} [images]
   * @returns {Promise<object>}
   */
  async sendMessage(text, images = []) {
    const attached = Array.isArray(images) ? images : [];
    const rawText = String(text || '').trim();
    if (!rawText && attached.length === 0) {
      return { success: false, error: 'Empty message.' };
    }
    const userText =
      rawText ||
      (attached.length > 1
        ? `Build this subject in 3D from the ${attached.length} reference images.`
        : 'Build this image in 3D.');

    const MAX_AGENT_TURNS = 6;
    const MAX_ERROR_RETRIES = 2;

    this.pendingConfirmation = null;
    this.abortLoop = false;
    this._renderConfirmBox();

    this.messages.push({
      role: 'user',
      content: userText,
      images: attached.map(img => ({ dataUrl: img.dataUrl, name: img.name }))
    });
    this._persistTurn({
      role: 'user',
      content: userText,
      imageCount: attached.length
    });
    this._renderMessages();
    this._setLoading(true);

    const historyForServer = this._buildOptimizedHistory();

    const payloadImages = attached.map(img => ({
      mimeType: img.mimeType,
      base64: img.base64,
      name: img.name
    }));

    const allActions = [];
    let activeBlueprint = null;
    let isVisionBuild = attached.length > 0;
    let wasRepaired = false;
    let visualCritique = null;
    let lastPlan = null;
    let lastExecution = null;
    let lastReply = '';
    let continuation = null;
    let errorRetries = 0;

    try {
      for (let turn = 1; turn <= MAX_AGENT_TURNS; turn++) {
        if (this.abortLoop) break;

        if (turn === 1) {
          this._setLoading(
            true,
            isVisionBuild
              ? 'Analyzing image & drafting 3D blueprint...'
              : this.enhancePrompt
                ? 'Enhancing & planning...'
                : 'Thinking & executing...'
          );
        } else if (continuation?.lastError) {
          this._setLoading(true, `Auto-fixing step (pass ${turn}/${MAX_AGENT_TURNS})...`);
        } else {
          this._setLoading(true, `Continuing 3D build (pass ${turn}/${MAX_AGENT_TURNS})...`);
        }

        const sceneSummary = this.editorAPI.getSceneSummary().data;

        const resp = await fetch('/api/ai/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: this.projectContext?.projectId || null,
            message: userText,
            sceneSummary,
            history: historyForServer,
            enhancePrompt: this.enhancePrompt,
            continuation,
            images: payloadImages
          })
        });

        if (!resp.ok) {
          const errData = await resp.json().catch(() => ({}));
          throw new Error(errData.error || `Backend returned HTTP ${resp.status}`);
        }

        const plan = await resp.json();
        lastPlan = plan;
        if (plan.reply) lastReply = plan.reply;
        if (plan.enhancement?.blueprint && !activeBlueprint) {
          activeBlueprint = plan.enhancement.blueprint;
        }
        if (plan.enhancement?.repaired) {
          wasRepaired = true;
        }

        if (plan.provider) {
          this.providerLabel =
            plan.provider === 'local'
              ? 'Local Planner'
              : `${plan.provider.toUpperCase()} · ${plan.model}`;
          this._updateHeader();
        }

        const toolCalls = Array.isArray(plan.toolCalls) ? plan.toolCalls : [];

        if (toolCalls.length === 0) {
          // If the model paused on pass 1 asking "shall I proceed?" without emitting tools, auto-continue once
          if (plan.needsContinuation && turn < MAX_AGENT_TURNS && !this.abortLoop) {
            continuation = {
              turn: turn + 1,
              originalMessage: userText,
              blueprint: activeBlueprint,
              previousResults: allActions.map(a => ({
                tool: a.tool,
                success: a.success,
                message: a.message,
                error: a.error
              })),
              lastError: null
            };
            continue;
          }

          if (allActions.length === 0) {
            const assistantMsg = {
              role: 'assistant',
              content: lastReply || 'Could you clarify what you would like me to do?',
              actions: [],
              enhancement: activeBlueprint
                ? { blueprint: activeBlueprint, repaired: wasRepaired }
                : plan.enhancement || null,
              isError: Boolean(plan.validationErrors?.length)
            };
            if (plan.validationErrors?.length) {
              assistantMsg.content += ` (${plan.validationErrors.join('; ')})`;
            }
            this.messages.push(assistantMsg);
            this._persistTurn({
              role: 'assistant',
              content: assistantMsg.content,
              blueprint: activeBlueprint || plan.enhancement?.blueprint || null,
              actions: [],
              provider: plan.provider || null,
              model: plan.model || null
            });
            this._renderMessages();
            return { success: true, plan, execution: null };
          }
          break;
        }

        const execution = await this.editorAPI.executePlan(toolCalls, {
          confirmed: false,
          rollbackOnError: true
        });
        lastExecution = execution;

        if (execution.requiresConfirmation) {
          this.pendingConfirmation = {
            prompt: execution.confirmationPrompt,
            steps: execution.pendingSteps
          };
          this._renderConfirmBox();
          this.messages.push({
            role: 'assistant',
            content: `Confirmation required: ${execution.confirmationPrompt}`,
            actions: [...allActions, ...execution.results],
            enhancement: activeBlueprint
              ? { blueprint: activeBlueprint, repaired: wasRepaired }
              : plan.enhancement || null
          });
          this._renderMessages();
          return { success: false, requiresConfirmation: true, plan, execution };
        }

        if (!execution.success) {
          errorRetries += 1;
          const canRecover =
            !this.abortLoop &&
            plan.provider !== 'local' &&
            errorRetries <= MAX_ERROR_RETRIES &&
            turn < MAX_AGENT_TURNS;

          if (canRecover) {
            wasRepaired = true;
            continuation = {
              turn: turn + 1,
              originalMessage: userText,
              blueprint: activeBlueprint,
              previousResults: [...allActions, ...execution.results].map(a => ({
                tool: a.tool,
                success: a.success,
                message: a.message,
                error: a.error
              })),
              lastError: {
                failedStep: execution.failedStep,
                error: execution.error,
                rolledBack: execution.rolledBack
              }
            };
            continue;
          }

          const summaryText = this._formatExecutionSummary(lastReply, execution);
          this.messages.push({
            role: 'assistant',
            content: summaryText,
            actions: [...allActions, ...execution.results],
            enhancement: activeBlueprint
              ? { blueprint: activeBlueprint, repaired: wasRepaired }
              : plan.enhancement || null,
            isError: true
          });
          this._renderMessages();
          return { success: false, plan, execution };
        }

        // Batch succeeded
        allActions.push(...execution.results);

        if (plan.needsContinuation && turn < MAX_AGENT_TURNS && !this.abortLoop) {
          continuation = {
            turn: turn + 1,
            originalMessage: userText,
            blueprint: activeBlueprint,
            previousResults: allActions.map(a => ({
              tool: a.tool,
              success: a.success,
              message: a.message,
              error: a.error
            })),
            lastError: null
          };
          continue;
        }

        break;
      }

      // Vision-Guided Self-Critique & Refinement Pass (for Image-to-3D builds)
      if (
        isVisionBuild &&
        this.visualRefine &&
        !this.abortLoop &&
        allActions.length > 0 &&
        lastPlan?.provider !== 'local' &&
        typeof this.editorAPI.captureViewportSnapshot === 'function'
      ) {
        this._setLoading(true, 'Visual critique: comparing 3D build vs reference image...');
        const snapshot = this.editorAPI.captureViewportSnapshot({
          maxSize: 768,
          quality: 0.82,
          frameScene: true
        });

        if (snapshot?.base64) {
          try {
            const sceneSummary = this.editorAPI.getSceneSummary().data;
            const critiqueResp = await fetch('/api/ai/chat', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                message: userText,
                sceneSummary,
                history: historyForServer,
                enhancePrompt: this.enhancePrompt,
                images: [
                  ...payloadImages,
                  {
                    mimeType: snapshot.mimeType,
                    base64: snapshot.base64,
                    name: snapshot.name
                  }
                ],
                critique: {
                  originalMessage: userText,
                  blueprint: activeBlueprint,
                  critiquePass: 1,
                  referenceImageCount: payloadImages.length
                }
              })
            });

            if (critiqueResp.ok) {
              const critiquePlan = await critiqueResp.json();
              const refineCalls = Array.isArray(critiquePlan.toolCalls) ? critiquePlan.toolCalls : [];
              let refinedCount = 0;

              if (refineCalls.length > 0 && !this.abortLoop) {
                this._setLoading(true, `Applying ${refineCalls.length} visual refinement(s)...`);
                const refineExec = await this.editorAPI.executePlan(refineCalls, {
                  confirmed: false,
                  rollbackOnError: true
                });
                if (refineExec.success) {
                  allActions.push(...refineExec.results);
                  refinedCount = refineExec.results.length;
                  // Re-frame camera cleanly after refinements
                  this.editorAPI.captureViewportSnapshot({
                    maxSize: 512,
                    quality: 0.75,
                    frameScene: true
                  });
                }
              }

              visualCritique = {
                snapshotDataUrl: snapshot.dataUrl,
                refinedCount,
                summary: critiquePlan.reply || ''
              };
              if (critiquePlan.reply) {
                lastReply = critiquePlan.reply;
              }
            }
          } catch {
            // Never fail the completed build if the optional critique pass errors
          }
        }
      }

      const finalExec = {
        success: true,
        results: allActions
      };
      const baseText = this.abortLoop
        ? `${this._formatExecutionSummary(lastReply, finalExec)} (Stopped by user.)`
        : this._formatExecutionSummary(lastReply, finalExec);

      this.messages.push({
        role: 'assistant',
        content: baseText,
        actions: allActions,
        enhancement: activeBlueprint
          ? { blueprint: activeBlueprint, repaired: wasRepaired, isVision: isVisionBuild }
          : lastPlan?.enhancement || null,
        visualCritique,
        isError: false
      });
      this._persistTurn({
        role: 'assistant',
        content: baseText,
        blueprint: activeBlueprint || lastPlan?.enhancement?.blueprint || null,
        actions: allActions,
        provider: lastPlan?.provider || null,
        model: lastPlan?.model || null
      });
      this._renderMessages();
      return { success: true, plan: lastPlan, execution: lastExecution };
    } catch (err) {
      const errMsg = err.message || 'Failed to communicate with AI backend.';
      this.messages.push({
        role: 'assistant',
        content: `Error: ${errMsg}`,
        actions: allActions,
        enhancement: activeBlueprint
          ? { blueprint: activeBlueprint, repaired: wasRepaired }
          : null,
        isError: true
      });
      this._renderMessages();
      return { success: false, error: errMsg };
    } finally {
      this.abortLoop = false;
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
          Ask me to build 3D objects, edit materials, sculpt, light scenes — or <strong>drop / paste / upload an image</strong> to reconstruct it in 3D!
        </div>`;
      return;
    }

    listEl.innerHTML = this.messages
      .map(msg => {
        const roleClass = msg.role === 'user' ? 'chat-msg-user' : 'chat-msg-assistant';
        const errClass = msg.isError ? ' chat-msg-error' : '';

        const userImagesHtml =
          Array.isArray(msg.images) && msg.images.length > 0
            ? `<div class="chat-msg-images">${msg.images
                .map(
                  img =>
                    `<img class="chat-msg-thumb" src="${img.dataUrl}" alt="${escapeHtml(img.name || 'Reference image')}" title="${escapeHtml(img.name || 'Reference image')}" />`
                )
                .join('')}</div>`
            : '';

        const actionsHtml =
          Array.isArray(msg.actions) && msg.actions.length > 0
            ? `<div class="chat-action-list">${msg.actions
                .map(
                  a =>
                    `<span class="chat-action-pill ${a.success ? 'ok' : 'fail'}" title="${escapeHtml(a.message || a.error || '')}">${a.success ? '✓' : '✕'} ${escapeHtml(a.tool)}</span>`
                )
                .join('')}</div>`
            : '';

        const bpLabel = msg.enhancement?.isVision ? 'Vision 3D Blueprint' : 'Enhanced 3D Blueprint';
        const blueprintHtml = msg.enhancement?.blueprint
          ? `<details class="chat-blueprint">
              <summary class="chat-blueprint-summary">${bpLabel}${msg.enhancement.repaired ? ' · Auto-Repaired' : ''}</summary>
              <pre class="chat-blueprint-body">${escapeHtml(msg.enhancement.blueprint)}</pre>
            </details>`
          : '';

        const critiqueHtml = msg.visualCritique
          ? `<details class="chat-blueprint chat-critique">
              <summary class="chat-blueprint-summary">Visual Self-Critique · ${
                msg.visualCritique.refinedCount > 0
                  ? `${msg.visualCritique.refinedCount} refinement(s) applied`
                  : 'Verified match'
              }</summary>
              <div class="chat-critique-body">
                ${
                  msg.visualCritique.snapshotDataUrl
                    ? `<img class="chat-critique-img" src="${msg.visualCritique.snapshotDataUrl}" alt="Viewport render before refinement" />`
                    : ''
                }
                ${
                  msg.visualCritique.summary
                    ? `<div class="chat-critique-note">${escapeHtml(msg.visualCritique.summary)}</div>`
                    : ''
                }
              </div>
            </details>`
          : '';

        return `
          <div class="chat-msg ${roleClass}${errClass}">
            ${userImagesHtml}
            ${blueprintHtml}
            ${critiqueHtml}
            <div class="chat-msg-body">${escapeHtml(msg.content)}</div>
            ${actionsHtml}
          </div>
        `;
      })
      .join('');

    listEl.scrollTop = listEl.scrollHeight;
  }
}
