# Amigurumi 3D Studio — UI/UX Design Specification

## 1. Design goals

- Make pattern creation the central workflow.
- Keep the visual editor, text editor, and 3D preview easy to access.
- Avoid overwhelming beginners with too many controls.
- Provide clear feedback for parsing and validation.
- Keep the workspace usable on common desktop screen sizes.

## 2. Main application areas

### 2.1 Dashboard
Purpose: view and manage projects.

Elements:
- Application name and navigation.
- Create New Project action.
- Project cards or list.
- Project name and last-modified information.
- Open, rename, and delete actions.
- Empty state with a clear create-project action.

### 2.2 Project workspace
The workspace is the primary authoring environment.

Suggested desktop layout:
- **Top bar:** project name, save status, undo/redo (when implemented), settings.
- **Left panel:** part list and construction mode controls.
- **Center panel (largest viewport):** 3D preview stage, part transform, and appearance controls.
- **Right panel:** pattern editor area with Puzzle and Text modes.
- **Bottom/status area:** validation messages, stitch count, and processing status.

Panels should be resizable or collapsible if practical, but this is not required for the first UI prototype.

## 3. Navigation and user flows

### Flow A — Create a project
1. User opens dashboard.
2. User selects Create New Project.
3. User enters project name and optional description.
4. User chooses Part-Based or Continuous Pattern.
5. Application creates and opens the project workspace.

### Flow B — Create a part
1. User selects Add Part.
2. User enters a part name or chooses a suggested name.
3. Application creates an empty pattern for that part.
4. User edits the part in either editor.

### Flow C — Edit with puzzle editor
1. User selects Puzzle mode.
2. User adds instruction blocks.
3. User configures each block.
4. Shared pattern model updates.
5. Text representation and preview update when valid.

### Flow D — Edit with text editor
1. User selects Text mode.
2. User writes or edits supported notation.
3. Parser provides diagnostics.
4. Valid input updates the shared pattern model.
5. Puzzle representation and preview update.

### Flow E — Inspect 3D
1. User views the preview.
2. User rotates or zooms the camera.
3. User changes a part color.
4. Preview updates without modifying the pattern.

### Flow F — Save and reopen
1. Application indicates saved/unsaved status.
2. User saves or autosave runs.
3. User returns to dashboard.
4. User reopens the project.
5. Project, pattern, parts, and appearance settings are restored.

## 4. Puzzle editor UX

- Use visually distinct blocks for instruction categories.
- Show block names and parameters clearly.
- Make drag targets and insertion positions visible.
- Provide keyboard-accessible alternatives where possible.
- Display calculated stitch count near the relevant round.
- Do not allow an invalid block parameter to silently become a valid default.
- Keep the palette limited to supported MVP instructions.

## 5. Text editor UX

- Use a monospaced font.
- Provide line numbers.
- Highlight supported tokens and structural elements where practical.
- Show diagnostics with line and column information.
- Distinguish errors from warnings.
- Do not replace invalid user text with an older valid version.
- Show synchronization status clearly.

## 6. Synchronization UX

Show a subtle status such as:
- Synced.
- Parsing.
- Changes pending.
- Invalid pattern — preview uses last valid version.

The UI should make it clear when the text being edited is not yet represented by the current valid model.

## 7. 3D preview UX

Controls:
- Orbit/rotate.
- Zoom.
- Reset camera.
- Toggle part visibility if feasible.
- Select a part to edit its color.

States:
- Empty: explain that a supported pattern is needed.
- Processing: show progress or a lightweight loading indicator.
- Ready: display model.
- Partial: show supported parts and explain unsupported portions.
- Error: show a useful message and keep the editor usable.

## 8. Visual direction

Suggested direction:
- Warm, calm, craft-oriented visual identity.
- Neutral backgrounds with a restrained accent palette.
- Clear typography and generous spacing.
- Avoid excessive skeuomorphic yarn decoration in the MVP.
- Prioritize editor readability over decorative elements.

The final color palette and typography should be selected during visual prototyping, not hard-coded prematurely.

## 9. Responsive behavior

Desktop is the primary MVP target. On narrower screens:
- Panels may stack or become tabs.
- 3D preview should remain accessible.
- Editing controls should not become unusably narrow.
- The application should communicate when a desktop-sized workspace is recommended.

## 10. UX acceptance checklist

- A new user can identify how to create a project.
- The active part or continuous pattern is obvious.
- Switching editor modes does not lose valid work.
- Invalid text is preserved and explained.
- The preview's validity state is clear.
- Save status is visible.
- Important actions are keyboard accessible.
