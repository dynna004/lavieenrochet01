# Amigurumi 3D Studio — Testing Plan

## 1. Purpose

This plan defines how the MVP will be tested to protect pattern correctness, editor synchronization, project persistence, and 3D preview stability.

## 2. Testing levels

### Unit tests
Test isolated domain functions:
- Pattern parser.
- Pattern serializer.
- Stitch-count calculator.
- Pattern validator.
- Data migrations.
- Pattern-to-geometry mapping.

### Component tests
Test user-facing components:
- Project creation form.
- Part list.
- Puzzle blocks.
- Text editor integration.
- Validation messages.
- Color controls.

### Integration tests
Test connected modules:
- Puzzle editor → canonical model → text editor.
- Text editor → parser → canonical model → puzzle editor.
- Canonical model → validator.
- Canonical model → geometry generator.
- Project state → IndexedDB → project reload.

### End-to-end tests
Test complete user journeys in a browser:
- Create a project.
- Add parts.
- Enter a supported pattern.
- Switch between editors.
- Inspect 3D preview.
- Change part color.
- Save, reload, and reopen.

## 3. Test data and fixtures

Maintain a fixture collection containing:
- Simple valid single-round patterns.
- Multi-round increase patterns.
- Patterns with repeat groups.
- Patterns with decreases.
- Patterns with rows/chains where supported.
- Invalid syntax.
- Missing parameters.
- Incorrect declared stitch counts.
- Unsupported notation.
- Multi-part sample project.
- Continuous-pattern sample project.

Each fixture should document expected parser output, stitch counts, and diagnostics.

## 4. Critical test scenarios

### T-01 — Project lifecycle
Given a user creates a project, when they save and reload it, then the project and its settings should be restored.

### T-02 — Part management
Given a part-based project, when a user adds, renames, reorders, or removes a part, then the project should reflect the change without altering unrelated patterns.

### T-03 — Puzzle-to-text synchronization
Given a valid pattern is built in the puzzle editor, when the model updates, then the text editor should display an equivalent normalized pattern.

### T-04 — Text-to-puzzle synchronization
Given supported valid text is entered, when parsing succeeds, then the puzzle editor should display an equivalent structure.

### T-05 — Invalid text preservation
Given the user enters invalid text, when parsing fails, then the draft text should remain visible, diagnostics should appear, and the last valid canonical model should not be overwritten.

### T-06 — Round-trip equivalence
Given a supported pattern model, when it is serialized and parsed again, then the resulting model should be semantically equivalent.

### T-07 — Stitch-count validation
Given a pattern fixture with known expected counts, when validation runs, then calculated and declared counts should match the fixture expectation.

### T-08 — 3D preview update
Given a valid supported pattern, when its shape-relevant instructions change, then the preview should update or clearly indicate that the changed syntax is unsupported.

### T-09 — Part assembly
Given a multi-part project, when the preview loads, then all visible parts should appear at their configured transforms.

### T-10 — Appearance persistence
Given a user changes a part color, when the project is saved and reopened, then the color should be restored.

### T-11 — Storage failure
Given IndexedDB is unavailable or a write fails, when the user saves, then the application should show an error and preserve in-memory work.

### T-12 — Malformed persisted data
Given stored data is malformed or has an unsupported schema version, when the project loads, then the application should fail safely and provide recovery guidance.

## 5. Synchronization edge cases

Test:
- Rapid consecutive edits.
- Switching editor modes while parsing is pending.
- Repeated updates from serializer and parser.
- Empty pattern.
- Deleting the active part.
- Invalid text followed by corrected text.
- Undo/redo if implemented.
- Large repeat counts and deeply nested groups, with safe limits.

## 6. 3D testing

Check:
- Empty pattern state.
- Basic sphere-like, oval-like, and cylinder-like output.
- Part visibility.
- Color updates.
- Camera rotation and zoom.
- Invalid or unsupported instructions.
- Geometry generation errors.
- Performance for normal MVP-sized projects.

Visual tests should focus on stable, observable outcomes rather than requiring exact physical crochet accuracy.

## 7. Accessibility checks

- Keyboard navigation.
- Visible focus indicators.
- Input labels.
- Accessible names for icon-only controls.
- Sufficient color contrast.
- Errors communicated with text, not color alone.

## 8. Quality gates

Before merging or considering a milestone complete:
- Type checking passes.
- Linting passes, if configured.
- Unit and component tests pass.
- Relevant integration tests pass.
- Production build succeeds.
- Manual smoke test is completed.
- Known limitations are documented.

## 9. Defect severity

- **Critical:** data loss, project corruption, application unusable.
- **High:** core editing, synchronization, validation, or save/load behavior broken.
- **Medium:** feature works incorrectly in a limited scenario or significant UX issue.
- **Low:** minor visual or convenience issue.

Critical and high-severity defects must be resolved before an MVP milestone is marked complete.

## 10. Test report template

```text
Milestone:
Build/commit reference:
Environment:
Tests executed:
Tests passed:
Tests failed:
Known issues:
Manual checks:
Result: Pass / Pass with limitations / Fail
```
