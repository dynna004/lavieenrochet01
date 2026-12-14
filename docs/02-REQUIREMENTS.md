# Amigurumi 3D Studio — Product Requirements

## 1. Purpose

This document defines the functional and non-functional requirements for the MVP. Requirements should be implemented and tested incrementally. A feature is not complete merely because its interface exists; its behavior must work and have appropriate tests.

## 2. User roles

The MVP has one user role: the local project owner. Authentication and multi-user permissions are out of scope.

## 3. Functional requirements

### FR-01 — Project management
- The user can create a project with a name.
- The user can optionally add a description.
- The user can open, rename, save, and delete a project.
- The application displays available projects.
- Deletion requires confirmation.
- Project data persists after the browser is refreshed.

**Acceptance criteria:** A project can be created, edited, closed, reopened, and deleted without corrupting other projects.

### FR-02 — Construction mode
- A project can contain multiple named parts.
- A project can also use one continuous pattern.
- The user can add, rename, reorder, and remove parts.
- Each part has its own pattern and visual settings.
- The application identifies the active editing target.

**Acceptance criteria:** The user can switch between parts and continuous-pattern mode without silently losing data.

### FR-03 — Pattern instruction model
The MVP supports a defined subset of crochet instructions:
- MR: magic ring.
- CH: chain.
- SC: single crochet.
- HDC: half double crochet.
- DC: double crochet.
- SL ST: slip stitch.
- INC: increase.
- DEC: decrease.
- Repeat: repetition group.
- Round: round/row boundary.

The exact grammar and counting semantics must be documented in `05-DATA-MODEL.md`. Unsupported syntax must be reported rather than guessed.

### FR-04 — Visual puzzle editor
- The user can add supported instruction blocks.
- The user can edit block parameters.
- The user can reorder and delete blocks.
- The user can create repeat groups and round boundaries.
- The editor displays relevant parameters and validation status.
- Changes update the shared pattern model.

**Acceptance criteria:** A supported pattern can be built and represented in the canonical model without relying on text-editor state.

### FR-05 — Manual text editor
- The user can enter and edit supported pattern notation.
- The editor provides syntax highlighting where practical.
- The application parses text and reports errors with useful locations.
- Valid text updates the shared pattern model.
- Invalid text does not overwrite the last valid model silently.

**Acceptance criteria:** Supported sample patterns parse into the expected canonical structure. Invalid input produces an understandable error.

### FR-06 — Editor synchronization
- Both editors use one canonical pattern model.
- A valid change in one editor updates the other.
- Updates must not create infinite update loops.
- Invalid text remains visible in the text editor with an error state, while the last valid model is preserved.
- Selection and cursor behavior should not be disrupted unnecessarily.

**Acceptance criteria:** Tests verify round-trip conversion for supported patterns: model → text → model retains equivalent meaning.

### FR-07 — Pattern validation
The validator checks:
- Syntax and supported tokens.
- Required instruction parameters.
- Repeat counts.
- Round structure.
- Expected stitch count for supported operations.
- Consistency between declared and calculated counts when a count is provided.

The validator must distinguish errors from warnings. It must not claim a pattern is physically correct merely because stitch counts pass.

**Acceptance criteria:** Known valid and invalid fixtures produce the expected diagnostics.

### FR-08 — 3D preview
- The application displays a 3D scene.
- The user can rotate and zoom the camera.
- The model updates after valid pattern changes.
- The MVP supports basic shape approximations.
- Loading, empty, unsupported, and error states are presented clearly.

**Acceptance criteria:** Supported sample patterns produce a visible, stable preview and do not crash the editor.

### FR-09 — Part assembly
- Each part can be represented separately in the scene.
- Parts can be positioned using explicit transforms.
- The user can view the assembled object.
- The MVP may use manually assigned/default transforms; automatic anatomical assembly is not required.

**Acceptance criteria:** A multi-part sample project displays all parts and allows basic visual inspection.

### FR-10 — Appearance settings
- The user can choose a color for each part.
- Color settings persist with the project.
- The scene reflects color changes without changing pattern data.

### FR-11 — Local persistence
- Projects are stored in IndexedDB.
- The application handles missing or outdated records safely.
- Storage errors are communicated to the user.
- A schema version is stored to support future migrations.

**Acceptance criteria:** Save/reload tests preserve project, pattern, part, and appearance data.

## 4. Non-functional requirements

### NFR-01 — Usability
The main workspace should make the pattern editor and 3D preview easy to locate. Important actions should have clear labels and feedback.

### NFR-02 — Performance
The editor should remain responsive for normal MVP-sized patterns. Expensive parsing and rendering should not block typing unnecessarily.

### NFR-03 — Reliability
A malformed pattern or failed preview generation must not destroy the saved project or crash the entire application.

### NFR-04 — Maintainability
Use typed interfaces, modular components, clear naming, and automated tests for core logic.

### NFR-05 — Accessibility
Use semantic controls, keyboard-accessible actions, visible focus states, sufficient contrast, and labels for inputs.

### NFR-06 — Browser support
Target current stable desktop versions of Chromium-based browsers initially. Broader browser support can be added after MVP validation.

### NFR-07 — Privacy
MVP project data remains in the user's browser. No project content is transmitted to a server unless a future feature explicitly introduces that behavior.

## 5. Out of scope

- User accounts and cloud sync.
- Multi-user collaboration.
- Marketplace.
- AI-generated patterns.
- Physical yarn physics.
- Exact prediction of physical stitch tension.
- Full stitch-level yarn simulation.
- Professional CAD or manufacturing output.

## 6. Requirement priority

**P0:** project persistence, canonical pattern model, basic editors, synchronization, basic validation.  
**P1:** basic 3D preview, part management, color settings.  
**P2:** richer syntax support, advanced appearance, export, and quality-of-life improvements.

## 7. Definition of Done

A requirement is done only when:
1. Its behavior is implemented.
2. Relevant success and error states exist.
3. Automated tests cover important logic.
4. The feature is manually checked in the application.
5. Documentation is updated if behavior or architecture changed.
6. No unrelated existing feature is knowingly broken.
