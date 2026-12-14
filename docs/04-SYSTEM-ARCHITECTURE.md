# Amigurumi 3D Studio — System Architecture

## 1. Architecture goals

- Keep pattern data independent from UI components.
- Make both editors operate on one canonical model.
- Separate parsing, validation, geometry generation, rendering, and persistence.
- Allow Rust/WASM integration without coupling the UI to Rust implementation details.
- Keep the MVP simple enough to develop incrementally.

## 2. High-level architecture

```text
React Application
│
├── Project Management UI
│   ├── Dashboard
│   └── Workspace
│
├── Pattern Editing Layer
│   ├── Puzzle Editor
│   ├── Text Editor
│   └── Editor Synchronization Controller
│
├── Domain Layer
│   ├── Canonical Pattern Model
│   ├── Pattern Serializer
│   ├── Pattern Parser
│   ├── Pattern Validator
│   └── Stitch Calculator
│
├── 3D Layer
│   ├── Pattern-to-Shape Mapper
│   ├── Geometry Generator
│   ├── Part Assembly
│   └── Three.js Renderer
│
└── Persistence Layer
    └── IndexedDB Repository

Optional/Planned Processing Boundary:
Rust Pattern Engine → WebAssembly → TypeScript Adapter
```

## 3. Core data flow

### Visual editing
Puzzle UI action → editor command → canonical pattern model → validation → text serialization and 3D update.

### Text editing
Text input → parser → diagnostics → valid canonical model update → puzzle projection and 3D update.

### Persistence
Canonical project state → repository adapter → IndexedDB.

On load:
IndexedDB → schema migration/validation → application state → editors and preview.

## 4. Single source of truth

The canonical pattern model is the authoritative representation of a pattern. Editors are projections and interaction surfaces over this model.

Do not maintain separate independent pattern copies for the puzzle editor and text editor.

Temporary text input may exist while the user is typing. If the text is invalid, preserve it as an editor draft and do not overwrite the last valid canonical model.

## 5. Suggested module boundaries

- `projects`: project lifecycle and project metadata.
- `parts`: part creation, ordering, and assembly settings.
- `pattern-domain`: types and domain operations.
- `pattern-parser`: text-to-model conversion.
- `pattern-serializer`: model-to-text conversion.
- `pattern-validator`: diagnostics and stitch-count checks.
- `puzzle-editor`: visual editor components and commands.
- `text-editor`: Monaco integration.
- `sync`: editor synchronization orchestration.
- `geometry`: pattern-to-geometry approximation.
- `scene`: Three.js scene and controls.
- `storage`: IndexedDB adapter and migrations.
- `shared`: common utilities and application-wide types.

## 6. Rust and WebAssembly boundary

Rust/WASM should be introduced when the pattern grammar and domain behavior are stable enough to justify it.

The boundary should use explicit input and output structures, preferably JSON-compatible data or a carefully versioned serialization format.

Responsibilities suitable for the engine:
- Parsing supported pattern notation.
- Validating instruction structure.
- Calculating stitch counts.
- Producing structured diagnostics.
- Potentially producing normalized pattern instructions for geometry generation.

Responsibilities that remain in TypeScript:
- React UI and editor state.
- Browser storage.
- Three.js rendering.
- User interaction and presentation.

Do not duplicate business rules in both Rust and TypeScript. Decide which layer owns each rule and expose it through a single adapter.

## 7. Error handling

- Parser errors should include location and message.
- Validation should return structured diagnostics.
- Geometry generation should fail gracefully for unsupported patterns.
- Storage failures should be surfaced to the user.
- A failure in preview generation must not destroy editor state.

## 8. Performance considerations

- Debounce expensive parsing while typing.
- Avoid rebuilding the entire 3D scene for unrelated UI changes.
- Cache derived results when safe.
- Keep geometry generation separate from React presentation.
- Consider Web Workers only if profiling demonstrates a need.

## 9. Security and reliability

- Validate imported or persisted data before use.
- Avoid evaluating user pattern text as JavaScript.
- Keep dependencies limited and reviewed.
- Handle malformed local data without crashing the application.
- Do not transmit project content to external services in the MVP.

## 10. Architecture decisions

Record significant changes in an Architecture Decision Record (ADR), for example:
- Why a specific pattern grammar was chosen.
- When Rust/WASM becomes necessary.
- How part transforms are represented.
- How unsupported syntax is handled.

Architecture should evolve through documented decisions, not unexplained rewrites.
