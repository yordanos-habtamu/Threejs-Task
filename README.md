# Three.js 3D Playground – Version 2.0

A modular, vanilla JavaScript 3D modeling editor built on **Three.js 0.160.0** and **`three-bvh-csg` 0.0.17** (`three-mesh-bvh` 0.7.8), evolving the Version 1.0 playground with stable object identity, multi-object selection, real CSG Boolean geometry operations, reliable snapshot-based Undo/Redo, and an AI/MCP-ready API foundation.

---

## Project Structure

```text
Threejs-Task/
├── index.html                   # UI layout and ES module import map
├── style.css                    # Dark/Light theme styling and panel layout
├── main.js                      # ThreeJSEditor orchestration & DOM bindings
├── core/
│   ├── ObjectManager.js         # UUID object registry, CRUD, and GPU resource disposal
│   ├── SelectionManager.js      # Ordered multi-selection, non-destructive highlights, gizmo sync
│   ├── Commands.js              # Reversible Command classes (Create, Delete, Transform, Boolean, etc.)
│   └── HistoryManager.js        # Command-pattern Undo/Redo stack & reference-safe resource GC
├── ui/
│   ├── HierarchyPanel.js        # Tree hierarchy panel with grouping, rename, hide, lock, delete
│   └── HistoryPanel.js          # Interactive History panel displaying executed and undone commands
└── geometry/
    └── BooleanOperations.js     # CSG Union, Subtraction, and Intersection via three-bvh-csg
```

---

## How to Run

Because the application uses native ES modules (`<script type="module">`) and an import map, serve the folder over HTTP (opening via `file://` is blocked by browser CORS policies):

```bash
# Option 1: Python built-in HTTP server
python3 -m http.server 8080

# Option 2: Node.js static server
npx serve .
```

Then open `http://localhost:8080` in a modern browser (Chrome, Firefox, Edge).

### Dependencies (Import Map)

No `npm install` or bundler is required; dependencies are loaded via `<script type="importmap">` in `index.html`:
- `three@0.160.0`
- `three-mesh-bvh@0.7.8`
- `three-bvh-csg@0.0.17`

*(Requires internet access on first load to fetch modules from `unpkg.com`.)*

---

## Version 2.0 Features

- **Object Manager & Scene Hierarchy (`core/ObjectManager.js`, `ui/HierarchyPanel.js`)**:
  - Every mesh and group receives a stable `crypto.randomUUID()` ID, unique default name (`Box 1`, `Sphere 1`, `Group 1`, `Union 1`, etc.), and type stored in `mesh.userData`.
  - Tree hierarchy panel with expand/collapse (`▾` / `▸`) for groups and nested groups, double-click inline renaming (`Enter` confirms, `Escape` cancels), visibility toggles (`👁` / `🚫`), lock toggles (`🔒` / `🔓`), `+ Group` creation, drag-and-drop / `Move` reparenting preserving world transforms, and single/multi-object deletion (`🗑`, `Del`, `Delete Selected`).
  - Locked objects stay visible, are excluded from selection and transforms, and remain usable in Boolean operations via API.
  - Reusable CRUD helpers (`createObject`, `createGroup`, `reparentObject`, `getById`, `findByName`, `listObjects`, `moveObject`, `rotateObject`, `scaleObject`, `renameObject`, `replaceObjectGeometry`, `deleteObject`) with GPU geometry/material disposal.
- **Multi-Object Selection (`core/SelectionManager.js`)**:
  - Click selects a single object; **Shift + Click** adds/removes objects in order; **Ctrl+A** (or **Select All**) selects all visible objects; **Escape**, **Clear**, or clicking empty space clears selection.
  - Non-destructive visual highlights (`THREE.BoxHelper` + subtle wireframe overlay) distinguish the primary TransformControls target (green) from secondary selections (amber) without ever modifying `mesh.material`.
  - Selecting 2+ unlocked visible objects attaches `TransformControls` to a shared world-space pivot for synchronized Move, Rotate, and Scale (in both `World` and `Local` coordinate modes) without altering parent hierarchies.
- **Boolean Geometry Operations (`geometry/BooleanOperations.js`)**:
  - **Union (`mergeObjects`)**: Combines 2+ selected objects in world space into a new centered mesh with a new ID and descriptive name.
  - **Subtract (`subtractObjects`)**: Carves subsequent selected objects (cutters) out of the first selected object (target), preserving target identity and transforms.
  - **Intersect (`intersectObjects`)**: Keeps only the overlapping volume of 2+ selected objects; handles non-intersecting or empty intersections gracefully.
- **Command-Pattern Undo / Redo & History Panel (`core/HistoryManager.js`, `core/Commands.js`, `ui/HistoryPanel.js`)**:
  - Every mutating action (create, delete, move/rotate/scale single or multi-object, Union/Subtract/Intersect, rename, hide/show, lock/unlock, group creation, reparenting) executes as a reversible Command with `execute()`, `undo()`, and `redo()`.
  - `HISTORY` panel lists recent actions (highlighting current step and dimming undone steps) and supports jumping to any step, alongside `Ctrl+Z` (Undo) and `Ctrl+Y` / `Ctrl+Shift+Z` (Redo).
  - Reference-safe GPU resource GC retains detached geometries and materials while commands remain in history and disposes them only when truncated, evicted, or cleared.
- **Future AI / MCP Compatibility**:
  - `ThreeJSEditor` exposes DOM-independent programmatic methods (`createObject`, `moveObject`, `rotateObject`, `scaleObject`, `deleteObject`, `mergeObjects`, `subtractObjects`, `intersectObjects`, `getAllObjects`, etc.) returning structured `{ success, ... }` results.
