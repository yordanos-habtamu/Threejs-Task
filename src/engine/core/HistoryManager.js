/**
 * Command-Pattern Undo / Redo manager for the 3D editor.
 *
 * Maintains a bounded stack of reversible Command instances and safely disposes
 * Three.js geometries and materials only once they are no longer referenced by
 * either the live scene graph or any remaining command in history.
 */
export class HistoryManager {
  /**
   * @param {object} params
   * @param {import('./ObjectManager.js').ObjectManager} params.objectManager
   * @param {number} [params.maxHistory=50]
   * @param {Function} [params.onChange]
   */
  constructor({ objectManager, maxHistory = 50, onChange = null }) {
    this.objectManager = objectManager;
    this.maxHistory = Math.max(2, maxHistory);
    this.onChange = onChange;

    // Array of executed/undone Command objects
    this._commands = [];
    // Points to the most recently active (executed) command; -1 means initial state
    this._index = -1;
  }

  /**
   * Executes a command and, if successful, appends it to the history stack.
   * Truncates any undone redo branch and enforces maxHistory bounds.
   * @param {object} command
   * @returns {boolean}
   */
  execute(command) {
    if (!command || typeof command.execute !== 'function') return false;
    const ok = command.execute();
    if (ok === false) return false;

    this._pushAndPrune(command);
    return true;
  }

  /**
   * Records a command whose effect was already applied interactively
   * (such as a completed TransformControls drag).
   * @param {object} command
   */
  recordExecuted(command) {
    if (!command) return;
    this._pushAndPrune(command);
  }

  /**
   * Truncates redo tail, appends command, enforces maxHistory, and disposes
   * unreferenced GPU resources from evicted/truncated commands.
   * @param {object} command
   */
  _pushAndPrune(command) {
    const evicted = [];

    if (this._index < this._commands.length - 1) {
      evicted.push(...this._commands.slice(this._index + 1));
      this._commands = this._commands.slice(0, this._index + 1);
    }

    this._commands.push(command);

    if (this._commands.length > this.maxHistory) {
      const overflow = this._commands.length - this.maxHistory;
      evicted.push(...this._commands.splice(0, overflow));
    }

    this._index = this._commands.length - 1;
    this._disposeUnusedResources(evicted);
    this._notifyChange();
  }

  /**
   * @returns {boolean}
   */
  canUndo() {
    return this._index >= 0;
  }

  /**
   * @returns {boolean}
   */
  canRedo() {
    return this._index < this._commands.length - 1;
  }

  /**
   * Undoes the most recent active command.
   * @returns {object | null} The undone command, or null if nothing to undo.
   */
  undo() {
    if (!this.canUndo()) return null;
    const command = this._commands[this._index];
    command.undo();
    this._index -= 1;
    this._notifyChange();
    return command;
  }

  /**
   * Redoes the next undone command.
   * @returns {object | null} The redone command, or null if nothing to redo.
   */
  redo() {
    if (!this.canRedo()) return null;
    this._index += 1;
    const command = this._commands[this._index];
    command.redo();
    this._notifyChange();
    return command;
  }

  /**
   * Steps sequentially to a target command index (-1 = initial state).
   * @param {number} targetIndex
   * @returns {boolean}
   */
  jumpTo(targetIndex) {
    if (targetIndex < -1 || targetIndex >= this._commands.length) return false;
    if (targetIndex === this._index) return false;

    while (this._index > targetIndex) {
      const cmd = this._commands[this._index];
      cmd.undo();
      this._index -= 1;
    }
    while (this._index < targetIndex) {
      this._index += 1;
      const cmd = this._commands[this._index];
      cmd.redo();
    }

    this._notifyChange();
    return true;
  }

  /**
   * Clears all history commands (used when loading a new scene) and disposes
   * any detached GPU resources no longer referenced by the live scene.
   */
  clear() {
    const evicted = this._commands;
    this._commands = [];
    this._index = -1;
    this._disposeUnusedResources(evicted);
    this._notifyChange();
  }

  /**
   * Disposes BufferGeometries, Materials, and Textures from evicted commands ONLY when they
   * are no longer referenced by the live scene OR any remaining history command.
   * @param {Array<object>} evictedCommands
   */
  _disposeUnusedResources(evictedCommands) {
    if (!evictedCommands || evictedCommands.length === 0) return;

    const candidateGeos = new Set();
    const candidateMats = new Set();
    const candidateTextures = new Set();
    for (const cmd of evictedCommands) {
      cmd.collectResources?.(candidateGeos, candidateMats, candidateTextures);
    }
    if (
      candidateGeos.size === 0 &&
      candidateMats.size === 0 &&
      candidateTextures.size === 0
    ) {
      return;
    }

    const liveGeos = new Set();
    const liveMats = new Set();
    const liveTextures = new Set();
    this.objectManager?.collectLiveResources?.(liveGeos, liveMats, liveTextures);
    for (const cmd of this._commands) {
      cmd.collectResources?.(liveGeos, liveMats, liveTextures);
    }

    for (const geo of candidateGeos) {
      if (!liveGeos.has(geo)) {
        geo.boundsTree = null;
        geo.halfEdges = null;
        geo.groupIndices = null;
        geo.dispose?.();
      }
    }

    for (const mat of candidateMats) {
      if (!liveMats.has(mat)) {
        mat.dispose?.();
      }
    }

    for (const tex of candidateTextures) {
      if (!liveTextures.has(tex)) {
        tex.dispose?.();
      }
    }
  }

  /**
   * Returns an ordered list of history entries for UI rendering.
   * @returns {Array<{ index: number, label: string, isCurrent: boolean, isUndone: boolean }>}
   */
  getEntries() {
    return this._commands.map((cmd, idx) => ({
      index: idx,
      label: cmd.label || 'Action',
      isCurrent: idx === this._index,
      isUndone: idx > this._index
    }));
  }

  /**
   * Returns diagnostic status about the history stack.
   * @returns {{ index: number, length: number, canUndo: boolean, canRedo: boolean }}
   */
  getInfo() {
    return {
      index: this._index,
      length: this._commands.length,
      canUndo: this.canUndo(),
      canRedo: this.canRedo()
    };
  }

  _notifyChange() {
    if (typeof this.onChange === 'function') {
      this.onChange(this.getInfo());
    }
  }
}
