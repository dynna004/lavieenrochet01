# Amigurumi 3D Studio — Development Roadmap

## 1. Working method

Development is divided into small milestones. Each milestone must leave the repository in a runnable state where practical. Do not implement the entire product in one large task.

For every task:
1. Read the relevant planning documents.
2. Inspect the current repository and existing code.
3. State the intended changes briefly.
4. Implement only the agreed scope.
5. Run relevant checks and tests.
6. Report changed files, results, limitations, and next recommended task.
7. Leave Git commit and push actions to the repository owner.

## 2. Phase 0 — Planning and preparation

Tasks:
- Finalize project plan and requirements.
- Finalize initial UX layout.
- Define canonical pattern model.
- Define supported MVP notation.
- Review technology and skill references.
- Create agent instructions.

Exit criteria:
- Planning documents agree with each other.
- MVP boundaries are clear.
- No unresolved decision blocks the first implementation milestone.

## 3. Phase 1 — Application foundation

Tasks:
- Initialize React, TypeScript, and Vite.
- Configure Tailwind CSS.
- Establish linting and formatting.
- Establish source folder structure.
- Create application shell and navigation.
- Add basic test setup.

Deliverable:
- Application runs locally with a basic dashboard/workspace shell.

Exit criteria:
- Development and production builds work.
- Basic quality checks pass.
- Folder responsibilities are documented.

## 4. Phase 2 — Project management and storage

Tasks:
- Define project and part types.
- Build dashboard.
- Create, rename, open, and delete projects.
- Build part list and active-part selection.
- Add IndexedDB repository.
- Add schema version and initial migration strategy.

Deliverable:
- User can create and persist a project with parts.

Exit criteria:
- Reloading the browser preserves saved projects.
- Storage errors are handled.
- Project operations have tests.

## 5. Phase 3 — Pattern model and editors

Tasks:
- Implement canonical pattern model.
- Define MVP notation grammar.
- Implement model-to-text serializer.
- Implement text parser and diagnostics.
- Build Monaco text editor integration.
- Build puzzle editor for supported nodes.
- Implement synchronization controller.
- Add round-trip tests.

Deliverable:
- Both editors can represent and edit the same supported pattern.

Exit criteria:
- Valid edits synchronize in both directions.
- Invalid text is preserved as a draft.
- No update loop or silent data loss occurs.

## 6. Phase 4 — TypeScript Pattern Engine and Validation

Tasks:
- Finalize TypeScript parser for canonical and accepted variant notation.
- Finalize TypeScript serializer with deterministic canonical output.
- Implement syntax and structural validation.
- Implement parameter validation.
- Implement repeat expansion or equivalent calculation.
- Implement stitch-count calculation for documented contexts (including baseline `CH` and `SL ST` rules).
- Add warnings for unsupported or ambiguous patterns.
- Add comprehensive round-trip and fixture tests in TypeScript.
- Display diagnostics in the workspace.

Deliverable:
- Complete TypeScript pattern engine providing parsing, serialization, stitch calculation, and validation feedback for supported patterns.

Exit criteria:
- Valid and invalid test fixtures pass.
- Round-trip tests confirm semantic equivalence (`model → text → model`).
- Counting rules and limitations are documented.

## 7. Phase 5 — Basic 3D generation

Tasks:
- Build Three.js scene.
- Add camera and orbit controls.
- Define pattern-to-shape mapping assumptions.
- Generate basic geometry for supported patterns.
- Add per-part geometry.
- Add part transforms and assembly.
- Connect valid pattern updates to preview updates.

Deliverable:
- Supported patterns produce a basic 3D approximation.

Exit criteria:
- Preview is stable.
- Unsupported patterns show a clear state.
- Editor remains usable if geometry generation fails.

## 8. Phase 6 — Appearance and usability

Tasks:
- Add per-part color controls.
- Add visibility controls if useful.
- Improve empty, loading, warning, and error states.
- Improve layout and keyboard usability.
- Profile and optimize common interactions.

Deliverable:
- A usable MVP workspace with configurable part appearance.

## 9. Phase 7 — Rust/WASM Pattern Engine Integration (Planned)

This phase is a planned milestone undertaken after the TypeScript pattern engine, grammar, and fixture suite from Phase 4–6 are stable. Building the TypeScript engine first provides clear reference behavior and test fixtures so the Rust/WASM implementation can be developed and learned cleanly without blocking early MVP progress.

Tasks:
- Confirm engine responsibilities and migration scope for the Rust/WASM module.
- Define a versioned TypeScript/Rust interface.
- Implement the Rust parser, serializer, validator, and stitch calculation module.
- Add Rust unit tests (`cargo test`).
- Compile to WebAssembly.
- Add TypeScript adapter behind the existing engine boundary.
- Run equivalence tests comparing Rust/WASM outputs and diagnostics against the TypeScript implementation across the shared fixture suite.

Deliverable:
- Rust/WASM pattern engine integrated reliably behind the TypeScript adapter.

Exit criteria:
- Rust/WASM outputs and diagnostics match the TypeScript reference implementation across all equivalence fixtures.
- Errors cross the boundary safely.
- Build and setup instructions for Rust/WASM are documented.

## 10. Phase 8 — Integration and MVP release

Tasks:
- Run functional and end-to-end tests.
- Test save/reopen.
- Test both editing modes.
- Test multi-part projects.
- Test 3D preview and appearance.
- Fix critical defects.
- Write basic user documentation.
- Prepare release notes.

Deliverable:
- Stable MVP suitable for user evaluation.

## 11. Future phases

Possible future work:
- More crochet stitches and notation variants.
- Better shape inference.
- Yarn texture and stitch-level surface detail.
- Yarn, hook, and tension parameters.
- PDF and 3D export.
- Cloud sync and accounts.
- Sharing and collaboration.
- AI-assisted pattern authoring.

## 12. Milestone tracking template

For each milestone, record:
- Goal.
- Scope.
- Files/modules affected.
- Dependencies.
- Acceptance criteria.
- Tests performed.
- Known limitations.
- Status: Planned / In Progress / Blocked / Done.

Do not mark a milestone Done until its acceptance criteria are met.
