# Source Folder Structure

This directory follows the module boundaries defined in `docs/04-SYSTEM-ARCHITECTURE.md` to keep UI, domain logic, parsing, validation, synchronization, 3D rendering, and persistence cleanly separated.

## Directory Responsibilities

- `src/app/` — Application entry shell, top-level navigation between Dashboard and Workspace.
- `src/modules/projects/` — Project lifecycle UI (Dashboard, Workspace layout shell, project metadata management).
- `src/modules/parts/` — Amigurumi part creation, ordering, active part selection, and assembly transforms.
- `src/modules/pattern-domain/` — Canonical pattern data model types (`PatternDocument`, `PatternNode`, `BaseNode`) and pure domain operations.
- `src/modules/pattern-parser/` — Text-to-canonical-model parser and parse diagnostics.
- `src/modules/pattern-serializer/` — Canonical-model-to-text deterministic serializer.
- `src/modules/pattern-validator/` — Syntax, structural, and stitch-count validation rules and diagnostics.
- `src/modules/puzzle-editor/` — Visual drag-and-drop block editor UI and editor commands.
- `src/modules/text-editor/` — Monaco-based manual crochet text editor integration.
- `src/modules/sync/` — Synchronization controller coordinating Puzzle Editor, Text Editor, and draft preservation without update loops.
- `src/modules/geometry/` — Pattern-to-shape approximation and geometry data generation (independent of React UI).
- `src/modules/scene/` — Three.js / React Three Fiber 3D preview scene, camera controls, and part appearance rendering.
- `src/modules/storage/` — IndexedDB persistence adapter, repository interface, and schema migrations.
- `src/shared/` — Shared UI primitives, common utilities, and application-wide types.
- `src/test/` — Shared Vitest setup and test helpers.

