/**
 * Lightweight browser-to-backend SSE Bridge Client.
 * Enables the backend AI service and standalone MCP server to invoke
 * validated EditorAPI tools against the active browser session without
 * direct access to browser memory or Three.js internals.
 */
export class EditorBridgeClient {
  /**
   * @param {object} config
   * @param {import('./EditorAPI.js').EditorAPI} config.editorAPI
   * @param {function} [config.onStatusChange]
   */
  constructor({ editorAPI, onStatusChange = null }) {
    this.editorAPI = editorAPI;
    this.onStatusChange = onStatusChange;
    this.sessionId = crypto.randomUUID();
    this.connected = false;
    this._es = null;
    this._reconnectTimer = null;
    this._stopped = false;
  }

  connect() {
    this._stopped = false;
    if (this._es) {
      this._es.close();
      this._es = null;
    }

    try {
      const url = `/api/bridge/events?sessionId=${encodeURIComponent(this.sessionId)}`;
      const es = new EventSource(url);
      this._es = es;

      es.addEventListener('open', () => {
        this.connected = true;
        this.onStatusChange?.(true);
      });

      es.addEventListener('tool_request', async ev => {
        let req;
        try {
          req = JSON.parse(ev.data);
        } catch {
          return;
        }
        const { requestId, tool, args, confirmed } = req;
        let result;
        try {
          result = await this.editorAPI.executeTool(tool, args || {}, {
            confirmed: Boolean(confirmed)
          });
        } catch (err) {
          result = {
            success: false,
            code: 'BRIDGE_EXEC_ERROR',
            error: err.message || 'Tool execution failed.'
          };
        }

        try {
          await fetch('/api/bridge/result', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ requestId, result })
          });
        } catch {
          // Backend unreachable
        }
      });

      es.addEventListener('error', () => {
        if (this.connected) {
          this.connected = false;
          this.onStatusChange?.(false);
        }
        es.close();
        this._es = null;
        if (!this._stopped) {
          clearTimeout(this._reconnectTimer);
          this._reconnectTimer = setTimeout(() => this.connect(), 4000);
        }
      });
    } catch {
      this.connected = false;
      this.onStatusChange?.(false);
    }
  }

  disconnect() {
    this._stopped = true;
    clearTimeout(this._reconnectTimer);
    if (this._es) {
      this._es.close();
      this._es = null;
    }
    this.connected = false;
    this.onStatusChange?.(false);
  }
}
