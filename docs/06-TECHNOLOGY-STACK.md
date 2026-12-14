# Amigurumi 3D Studio — Technology Stack

## 1. Selection principles

Technology choices should support:
- A browser-based application.
- A typed and maintainable frontend.
- Interactive visual editing.
- 3D rendering in the browser.
- A reusable pattern-processing engine.
- Local-first project storage.
- Incremental development.

The stack is proposed, not immutable. Any change should be justified and documented.

## 2. Core stack

| Layer | Technology | Purpose |
|---|---|---|
| Frontend framework | React | Component-based UI |
| Language | TypeScript | Typed application logic |
| Build tooling | Vite | Development server and build |
| Styling | Tailwind CSS | UI styling |
| Visual editor interactions | dnd-kit | Drag, drop, sorting |
| Text editor | Monaco Editor | Pattern text editing |
| 3D engine | Three.js | Browser 3D rendering |
| React integration | React Three Fiber | Three.js scene in React |
| 3D helpers | Drei | Common scene controls and helpers |
| Pattern engine (MVP / reference) | TypeScript | Initial parsing, serialization, validation, stitch calculations, and reference fixtures |
| Pattern engine (Phase 7 / planned) | Rust + WebAssembly | Planned Rust/WASM engine implementation verified against TypeScript fixtures |
| Local persistence | IndexedDB | Save projects locally |
| Version control | Git/GitHub | Source history and collaboration readiness |

## 3. Why these technologies

### React and TypeScript
React supports modular UI development. TypeScript defines the canonical pattern model, reduces accidental data-shape errors, and serves as the primary implementation language for the MVP pattern engine (parser, serializer, validator, and stitch calculation).

### Vite
Provides a fast development workflow and a straightforward build setup for a modern React application.

### Tailwind CSS
Allows consistent styling and quick iteration on the editor workspace.

### dnd-kit
Supports drag-and-drop interactions needed by a visual block editor. The project still needs to implement crochet-specific block behavior and validation.

### Monaco Editor
Provides a capable text-editing experience with extensible language configuration. Crochet pattern syntax highlighting and diagnostics must be configured by the project.

### Three.js and React Three Fiber
Three.js provides browser 3D rendering. React Three Fiber integrates scene components with React. Drei supplies common helpers such as camera controls.

### Rust and WebAssembly (Planned Phase 7)
TypeScript handles pattern parsing, serialization, validation, and stitch calculation first so the grammar, data model, and fixture suite can stabilize cleanly without blocking early MVP milestones. Rust and WebAssembly are then implemented as a planned Phase 7 milestone behind the TypeScript adapter, verified via equivalence tests against the TypeScript reference implementation.

### IndexedDB
Suitable for storing structured local project data in the browser. A repository abstraction should isolate storage details from UI components.

## 4. Dependency policy

- Add only dependencies that solve a defined requirement.
- Prefer maintained packages with clear documentation.
- Review license, maintenance status, and security advisories.
- Avoid adding multiple libraries that solve the same problem.
- Pin and maintain dependency versions through the package manager lockfile.
- Do not install a package solely because an AI-generated suggestion mentions it.

## 5. Development tools

Recommended:
- Node.js LTS.
- npm (unless the project deliberately selects another package manager).
- Rust stable toolchain (needed starting in Phase 7).
- `wasm-pack` or an equivalent documented Rust/WASM build workflow (needed starting in Phase 7, verified via a small integration test).
- Browser developer tools.
- Git and GitHub.

## 6. Testing tools

Potential choices:
- Vitest for unit and component-level tests.
- React Testing Library for UI behavior.
- Playwright for end-to-end browser tests.
- Rust's built-in test framework for engine tests.

Choose and configure these during project setup. Do not add every tool before its use is clear.

## 7. Suggested implementation order

1. React + TypeScript + Vite.
2. Tailwind CSS and application shell.
3. Project management and IndexedDB persistence.
4. Canonical domain model, TypeScript parser, serializer, validator, stitch calculation, and unit tests.
5. Puzzle editor, Monaco integration, and synchronization.
6. Three.js 3D preview and appearance controls.
7. Planned Rust/WASM pattern engine migration in Phase 7 once the TypeScript engine and fixture suite are stable, verified with equivalence tests.

This order delivers a working TypeScript MVP and test fixtures first, then provides a clear, low-risk path to build and learn the Rust/WASM engine in Phase 7.
