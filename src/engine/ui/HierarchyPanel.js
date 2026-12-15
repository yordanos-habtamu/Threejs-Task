/**
 * Renders and manages interactions for the Scene Hierarchy panel.
 * Supports tree display with expand/collapse for groups, click & Shift+Click
 * selection, inline renaming, visibility toggling, locking/unlocking,
 * grouping/reparenting (via Move toolbar or drag-and-drop), and deletion.
 */
export class HierarchyPanel {
  /**
   * @param {object} params
   * @param {HTMLElement} params.listEl
   * @param {HTMLElement} params.countEl
   * @param {HTMLElement} [params.rootDropEl]
   * @param {HTMLButtonElement} [params.newGroupBtn]
   * @param {HTMLButtonElement} [params.selectAllBtn]
   * @param {HTMLButtonElement} [params.deselectAllBtn]
   * @param {HTMLSelectElement} [params.parentTargetSelect]
   * @param {HTMLButtonElement} [params.moveToGroupBtn]
   * @param {HTMLButtonElement} [params.deleteSelectedBtn]
   * @param {Function} params.onSelect
   * @param {Function} [params.onLockedAttempt]
   * @param {Function} [params.onSelectAll]
   * @param {Function} params.onDeselectAll
   * @param {Function} [params.onCreateGroup]
   * @param {Function} [params.onReparent]
   * @param {Function} params.onRename
   * @param {Function} params.onToggleVisibility
   * @param {Function} params.onToggleLock
   * @param {Function} params.onDelete
   * @param {Function} [params.onDeleteSelected]
   */
  constructor({
    listEl,
    countEl,
    rootDropEl,
    newGroupBtn,
    selectAllBtn,
    deselectAllBtn,
    parentTargetSelect,
    moveToGroupBtn,
    deleteSelectedBtn,
    onSelect,
    onLockedAttempt,
    onSelectAll,
    onDeselectAll,
    onCreateGroup,
    onReparent,
    onRename,
    onToggleVisibility,
    onToggleLock,
    onDelete,
    onDeleteSelected
  }) {
    this.listEl = listEl;
    this.countEl = countEl;
    this.rootDropEl = rootDropEl;
    this.newGroupBtn = newGroupBtn;
    this.selectAllBtn = selectAllBtn;
    this.deselectAllBtn = deselectAllBtn;
    this.parentTargetSelect = parentTargetSelect;
    this.moveToGroupBtn = moveToGroupBtn;
    this.deleteSelectedBtn = deleteSelectedBtn;

    this.onSelect = onSelect;
    this.onLockedAttempt = onLockedAttempt;
    this.onSelectAll = onSelectAll;
    this.onDeselectAll = onDeselectAll;
    this.onCreateGroup = onCreateGroup;
    this.onReparent = onReparent;
    this.onRename = onRename;
    this.onToggleVisibility = onToggleVisibility;
    this.onToggleLock = onToggleLock;
    this.onDelete = onDelete;
    this.onDeleteSelected = onDeleteSelected;

    this._editingId = null;
    this._collapsedIds = new Set();
    this._draggedId = null;
    this._latestObjects = [];
    this._latestSelectedIds = [];

    if (this.newGroupBtn) {
      this.newGroupBtn.onclick = () => this.onCreateGroup?.();
    }
    if (this.selectAllBtn) {
      this.selectAllBtn.onclick = () => this.onSelectAll?.();
    }
    if (this.deselectAllBtn) {
      this.deselectAllBtn.onclick = () => this.onDeselectAll?.();
    }
    if (this.moveToGroupBtn) {
      this.moveToGroupBtn.onclick = () => {
        if (this._latestSelectedIds.length === 0) return;
        const targetId = this.parentTargetSelect?.value || null;
        this.onReparent?.(this._latestSelectedIds, targetId);
      };
    }
    if (this.deleteSelectedBtn) {
      this.deleteSelectedBtn.onclick = () => this.onDeleteSelected?.();
    }

    this._bindRootDropTarget();
  }

  _bindRootDropTarget() {
    if (!this.rootDropEl) return;

    this.rootDropEl.ondragover = e => {
      if (!this._draggedId) return;
      e.preventDefault();
      this.rootDropEl.classList.add('drag-over');
    };
    this.rootDropEl.ondragleave = () => {
      this.rootDropEl.classList.remove('drag-over');
    };
    this.rootDropEl.ondrop = e => {
      e.preventDefault();
      this.rootDropEl.classList.remove('drag-over');
      const draggedId = e.dataTransfer?.getData('text/plain') || this._draggedId;
      this._draggedId = null;
      if (draggedId) {
        this.onReparent?.([draggedId], null);
      }
    };
  }

  /**
   * Formats a compact type tag for display inside hierarchy rows.
   * @param {string} type
   * @returns {string}
   */
  _formatTypeBadge(type) {
    const map = {
      box: 'BOX',
      sphere: 'SPH',
      cylinder: 'CYL',
      group: 'GRP',
      'boolean-union': 'UNI',
      'boolean-subtract': 'SUB',
      'boolean-intersect': 'INT'
    };
    return map[type] || 'OBJ';
  }

  /**
   * Toggles expanded/collapsed state for a group/parent node.
   * @param {string} id
   */
  toggleCollapse(id) {
    if (this._collapsedIds.has(id)) {
      this._collapsedIds.delete(id);
    } else {
      this._collapsedIds.add(id);
    }
    this.render({
      objects: this._latestObjects,
      selectedIds: this._latestSelectedIds
    });
  }

  /**
   * Returns whether a group/parent node is currently collapsed.
   * @param {string} id
   * @returns {boolean}
   */
  isCollapsed(id) {
    return this._collapsedIds.has(id);
  }

  /**
   * Enters inline rename mode for a specific object row.
   * @param {string} id
   */
  startRename(id) {
    this._editingId = id;
    this.render({
      objects: this._latestObjects,
      selectedIds: this._latestSelectedIds
    });

    const input = this.listEl?.querySelector(
      `[data-object-id="${CSS.escape(id)}"] .hierarchy-rename-input`
    );
    if (input) {
      input.focus();
      input.select();
    }
  }

  /**
   * Populates the destination group/root selector with all groups (and Scene Root),
   * excluding currently selected objects (to avoid selecting self as destination).
   * @param {Array<object>} objects
   * @param {string[]} selectedIds
   */
  _syncParentSelector(objects, selectedIds) {
    if (!this.parentTargetSelect) return;

    const prevValue = this.parentTargetSelect.value;
    const selectedSet = new Set(selectedIds);
    const groups = objects.filter(obj => obj.isGroup && !selectedSet.has(obj.id));

    this.parentTargetSelect.innerHTML = '';

    const rootOpt = document.createElement('option');
    rootOpt.value = '';
    rootOpt.textContent = 'Scene Root';
    this.parentTargetSelect.appendChild(rootOpt);

    for (const grp of groups) {
      const opt = document.createElement('option');
      opt.value = grp.id;
      const prefix = grp.depth > 0 ? `${'  '.repeat(grp.depth)}↳ ` : '';
      opt.textContent = `${prefix}${grp.name}`;
      this.parentTargetSelect.appendChild(opt);
    }

    // Preserve previous selection if still valid
    const stillValid = Array.from(this.parentTargetSelect.options).some(
      o => o.value === prevValue
    );
    this.parentTargetSelect.value = stillValid ? prevValue : '';

    const hasSelection = selectedIds.length > 0;
    this.parentTargetSelect.disabled = !hasSelection;
    if (this.moveToGroupBtn) {
      this.moveToGroupBtn.disabled = !hasSelection;
    }
  }

  /**
   * Re-renders the hierarchy list from current scene objects and selection state.
   * @param {{ objects: Array<object>, selectedIds: string[] }} state
   */
  render({ objects = [], selectedIds = [] }) {
    this._latestObjects = objects;
    this._latestSelectedIds = selectedIds;

    // Clean stale collapsed IDs
    const existingIds = new Set(objects.map(o => o.id));
    for (const cid of Array.from(this._collapsedIds)) {
      if (!existingIds.has(cid)) {
        this._collapsedIds.delete(cid);
      }
    }

    if (this.countEl) {
      this.countEl.textContent = `(${objects.length})`;
    }
    if (this.selectAllBtn) {
      const hasSelectable = objects.some(
        obj => obj.effectiveVisible && !obj.effectiveLocked
      );
      this.selectAllBtn.disabled = !hasSelectable;
    }
    if (this.deselectAllBtn) {
      this.deselectAllBtn.disabled = selectedIds.length === 0;
    }
    if (this.deleteSelectedBtn) {
      this.deleteSelectedBtn.disabled = selectedIds.length === 0;
    }

    this._syncParentSelector(objects, selectedIds);

    if (!this.listEl) return;
    this.listEl.innerHTML = '';

    if (objects.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'hierarchy-empty';
      empty.textContent = 'No objects in scene.';
      this.listEl.appendChild(empty);
      return;
    }

    // Compute which objects have children so we can show expand/collapse arrows
    const parentIdsWithChildren = new Set();
    const byId = new Map();
    for (const obj of objects) {
      byId.set(obj.id, obj);
      if (obj.parentId) {
        parentIdsWithChildren.add(obj.parentId);
      }
    }

    const isHiddenByCollapsedAncestor = obj => {
      let pid = obj.parentId;
      while (pid) {
        if (this._collapsedIds.has(pid)) return true;
        pid = byId.get(pid)?.parentId || null;
      }
      return false;
    };

    const primaryId = selectedIds[0] || null;
    const selectedSet = new Set(selectedIds);

    for (const obj of objects) {
      if (isHiddenByCollapsedAncestor(obj)) continue;

      const row = document.createElement('div');
      row.className = 'hierarchy-item';
      row.dataset.objectId = obj.id;
      row.style.paddingLeft = `${8 + (obj.depth || 0) * 14}px`;
      row.draggable = true;

      if (obj.id === primaryId) {
        row.classList.add('selected-primary');
      } else if (selectedSet.has(obj.id)) {
        row.classList.add('selected-secondary');
      }
      if (!obj.effectiveVisible) {
        row.classList.add('is-hidden');
      }
      if (obj.effectiveLocked) {
        row.classList.add('is-locked');
      }

      // Drag-and-drop reparenting onto groups
      row.ondragstart = e => {
        this._draggedId = obj.id;
        e.dataTransfer?.setData('text/plain', obj.id);
      };
      row.ondragend = () => {
        this._draggedId = null;
        this.listEl?.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'));
      };
      if (obj.isGroup) {
        row.ondragover = e => {
          if (!this._draggedId || this._draggedId === obj.id) return;
          e.preventDefault();
          row.classList.add('drag-over');
        };
        row.ondragleave = () => {
          row.classList.remove('drag-over');
        };
        row.ondrop = e => {
          e.preventDefault();
          e.stopPropagation();
          row.classList.remove('drag-over');
          const draggedId = e.dataTransfer?.getData('text/plain') || this._draggedId;
          this._draggedId = null;
          if (draggedId && draggedId !== obj.id) {
            this.onReparent?.([draggedId], obj.id);
          }
        };
      }

      row.onclick = e => {
        if (e.target.closest('button') || e.target.closest('input')) return;
        if (obj.effectiveLocked) {
          this.onLockedAttempt?.(obj);
          return;
        }
        this.onSelect?.(obj.id, { shiftKey: e.shiftKey });
      };

      const main = document.createElement('div');
      main.className = 'hierarchy-item-main';

      const canExpand = obj.isGroup || parentIdsWithChildren.has(obj.id);
      if (canExpand) {
        const collapsed = this._collapsedIds.has(obj.id);
        const expandBtn = document.createElement('button');
        expandBtn.type = 'button';
        expandBtn.className = 'hierarchy-expand-btn';
        expandBtn.dataset.action = 'toggle-expand';
        expandBtn.textContent = collapsed ? '▸' : '▾';
        expandBtn.title = collapsed ? 'Expand group' : 'Collapse group';
        expandBtn.setAttribute('aria-label', expandBtn.title);
        expandBtn.onclick = e => {
          e.stopPropagation();
          this.toggleCollapse(obj.id);
        };
        main.appendChild(expandBtn);
      } else {
        const spacer = document.createElement('span');
        spacer.className = 'hierarchy-expand-spacer';
        main.appendChild(spacer);
      }

      const badge = document.createElement('span');
      badge.className = 'hierarchy-type';
      badge.textContent = this._formatTypeBadge(obj.type);
      main.appendChild(badge);

      if (this._editingId === obj.id) {
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'hierarchy-rename-input';
        input.value = obj.name;
        input.setAttribute('aria-label', `Rename ${obj.name}`);

        let cancelled = false;
        let committed = false;
        const commit = () => {
          if (cancelled || committed) return;
          committed = true;
          const nextName = input.value.trim();
          this._editingId = null;
          if (nextName && nextName !== obj.name) {
            this.onRename?.(obj.id, nextName);
          } else {
            this.render({
              objects: this._latestObjects,
              selectedIds: this._latestSelectedIds
            });
          }
        };

        input.onkeydown = e => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            cancelled = true;
            this._editingId = null;
            this.render({
              objects: this._latestObjects,
              selectedIds: this._latestSelectedIds
            });
          }
        };
        input.onblur = () => commit();
        main.appendChild(input);
      } else {
        const nameSpan = document.createElement('span');
        nameSpan.className = 'hierarchy-name';
        nameSpan.textContent = obj.name;
        nameSpan.title = `${obj.name} (${obj.type}) — Double-click to rename`;
        nameSpan.ondblclick = e => {
          e.stopPropagation();
          this.startRename(obj.id);
        };
        main.appendChild(nameSpan);
      }

      const actions = document.createElement('div');
      actions.className = 'hierarchy-actions';

      const renameBtn = this._createActionBtn({
        label: '✎',
        title: 'Rename object',
        action: 'rename',
        onClick: () => this.startRename(obj.id)
      });

      const visBtn = this._createActionBtn({
        label: obj.visible ? '👁' : '🚫',
        title: obj.visible ? 'Hide object' : 'Show object',
        action: 'visibility',
        active: !obj.visible,
        onClick: () => this.onToggleVisibility?.(obj.id)
      });

      const lockBtn = this._createActionBtn({
        label: obj.locked ? '🔒' : '🔓',
        title: obj.locked ? 'Unlock object' : 'Lock object',
        action: 'lock',
        active: obj.locked,
        onClick: () => this.onToggleLock?.(obj.id)
      });

      const delBtn = this._createActionBtn({
        label: '🗑',
        title: obj.effectiveLocked ? 'Unlock object to delete' : 'Delete object',
        action: 'delete',
        danger: true,
        disabled: obj.effectiveLocked,
        onClick: () => this.onDelete?.(obj.id)
      });

      actions.append(renameBtn, visBtn, lockBtn, delBtn);
      row.append(main, actions);
      this.listEl.appendChild(row);
    }
  }

  /**
   * Builds a compact icon button for a hierarchy row.
   */
  _createActionBtn({ label, title, action, active = false, danger = false, disabled = false, onClick }) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hierarchy-btn';
    if (active) btn.classList.add('is-active');
    if (danger) btn.classList.add('is-danger');
    btn.dataset.action = action;
    btn.textContent = label;
    btn.title = title;
    btn.setAttribute('aria-label', title);
    btn.disabled = disabled;
    btn.onclick = e => {
      e.stopPropagation();
      onClick?.();
    };
    return btn;
  }
}
