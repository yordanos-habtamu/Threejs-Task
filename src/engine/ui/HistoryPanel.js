/**
 * Renders the History panel showing executed and undone (redoable) commands.
 * Supports clicking any entry to step directly to that state.
 */
export class HistoryPanel {
  /**
   * @param {object} params
   * @param {HTMLElement} params.listEl
   * @param {HTMLElement} params.countEl
   * @param {Function} [params.onJumpTo]
   */
  constructor({ listEl, countEl, onJumpTo = null }) {
    this.listEl = listEl;
    this.countEl = countEl;
    this.onJumpTo = onJumpTo;
  }

  /**
   * Re-renders the history list.
   * @param {{ entries: Array<{ index: number, label: string, isCurrent: boolean, isUndone: boolean }>, currentIndex: number }} state
   */
  render({ entries = [], currentIndex = -1 }) {
    if (this.countEl) {
      const activeCount = Math.max(0, currentIndex + 1);
      this.countEl.textContent = `(${activeCount}/${entries.length})`;
    }
    if (!this.listEl) return;

    this.listEl.innerHTML = '';

    // Initial baseline row
    const initRow = document.createElement('div');
    initRow.className = 'history-item history-initial';
    if (currentIndex === -1) {
      initRow.classList.add('is-current');
    }
    initRow.dataset.historyIndex = '-1';
    initRow.title = 'Click to jump to initial state';
    initRow.onclick = () => this.onJumpTo?.(-1);

    const initDot = document.createElement('span');
    initDot.className = 'history-dot';
    const initLabel = document.createElement('span');
    initLabel.className = 'history-label';
    initLabel.textContent = 'Initial State';
    initRow.append(initDot, initLabel);
    this.listEl.appendChild(initRow);

    for (const entry of entries) {
      const row = document.createElement('div');
      row.className = 'history-item';
      row.dataset.historyIndex = String(entry.index);
      if (entry.isCurrent) row.classList.add('is-current');
      if (entry.isUndone) row.classList.add('is-undone');

      row.title = entry.isUndone
        ? `Click to redo up to "${entry.label}"`
        : `Click to revert to "${entry.label}"`;
      row.onclick = () => this.onJumpTo?.(entry.index);

      const dot = document.createElement('span');
      dot.className = 'history-dot';

      const label = document.createElement('span');
      label.className = 'history-label';
      label.textContent = entry.label;

      row.append(dot, label);
      this.listEl.appendChild(row);
    }

    // Keep the current entry visible inside the scrollable list
    const activeEl = this.listEl.querySelector('.history-item.is-current');
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }
}
