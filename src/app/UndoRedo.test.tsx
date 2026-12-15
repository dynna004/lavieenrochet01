import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { IDBFactory } from "fake-indexeddb";
import { IndexedDbProjectRepository } from "../modules/storage";
import { App } from "./App";

async function openFreshProject(dbName: string, projectName: string) {
  const factory = new IDBFactory();
  const repo = new IndexedDbProjectRepository({ dbName, indexedDbFactory: factory });
  const view = render(<App repository={repo} />);

  await screen.findByText("No projects yet");

  fireEvent.click(screen.getByRole("button", { name: "Create New Project" }));
  fireEvent.change(screen.getByLabelText("Project Name"), { target: { value: projectName } });
  fireEvent.click(screen.getByRole("button", { name: "Create Project" }));

  await screen.findByRole("heading", { name: projectName });
  await waitFor(() => expect(screen.getByText("Saved")).toBeInTheDocument());

  return { factory, dbName, repo, ...view };
}

describe("Workspace Undo / Redo", () => {
  it("undoes and redoes Puzzle Editor edits across both editors and persists the restored state", async () => {
    const { factory, dbName, unmount } = await openFreshProject("undo-puzzle", "Undo Bear");

    const undoButton = screen.getByRole("button", { name: "Undo" });
    const redoButton = screen.getByRole("button", { name: "Redo" });
    expect(undoButton).toBeDisabled();
    expect(redoButton).toBeDisabled();

    // Add Round 1 and a Magic Ring block
    fireEvent.click(screen.getByRole("button", { name: "+ Add Round" }));
    fireEvent.click(screen.getByRole("button", { name: "+ MR" }));

    expect(screen.getByRole("region", { name: "Round 1" })).toBeInTheDocument();
    expect(undoButton).toBeEnabled();
    expect(redoButton).toBeDisabled();

    // Undo "+ MR" -> Round 1 remains without MR
    fireEvent.click(undoButton);
    expect(screen.getByRole("region", { name: "Round 1" })).toBeInTheDocument();
    expect(redoButton).toBeEnabled();

    // Undo "+ Add Round" -> back to empty pattern
    fireEvent.click(undoButton);
    expect(screen.queryByRole("region", { name: "Round 1" })).not.toBeInTheDocument();
    expect(undoButton).toBeDisabled();

    // Redo both steps -> Round 1 + MR restored in Puzzle & Text Editor
    fireEvent.click(redoButton);
    fireEvent.click(redoButton);
    expect(screen.getByRole("region", { name: "Round 1" })).toBeInTheDocument();
    expect(redoButton).toBeDisabled();

    fireEvent.click(screen.getByRole("tab", { name: "Text Editor" }));
    const textarea = screen.getByLabelText("Crochet pattern text editor") as HTMLTextAreaElement;
    expect(textarea.value).toBe("Round 1: MR");

    // Undo once while in Text Editor -> text draft updates immediately
    fireEvent.click(undoButton);
    expect(textarea.value).toBe("Round 1:");

    await waitFor(() => expect(screen.getByText("Saved")).toBeInTheDocument());

    // Reload from IndexedDB -> undone state is persisted
    unmount();
    const reloadedRepo = new IndexedDbProjectRepository({ dbName, indexedDbFactory: factory });
    render(<App repository={reloadedRepo} />);

    fireEvent.click(await screen.findByRole("button", { name: "Open" }));
    fireEvent.click(screen.getByRole("tab", { name: "Text Editor" }));
    expect(
      (screen.getByLabelText("Crochet pattern text editor") as HTMLTextAreaElement).value,
    ).toBe("Round 1:");
  });

  it("undoes and redoes committed Text Editor edits and syncs back to Puzzle Editor", async () => {
    await openFreshProject("undo-text", "Text Undo Cat");

    fireEvent.click(screen.getByRole("tab", { name: "Text Editor" }));
    const textarea = screen.getByLabelText("Crochet pattern text editor") as HTMLTextAreaElement;

    fireEvent.change(textarea, { target: { value: "Round 1: MR 6 SC (6)" } });
    fireEvent.blur(textarea);
    expect(screen.getByText("Synced")).toBeInTheDocument();

    fireEvent.change(textarea, {
      target: { value: "Round 1: MR 6 SC (6)\nRound 2: INC x6 (12)" },
    });
    fireEvent.blur(textarea);

    // Undo second commit via top bar button
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(textarea.value).toBe("Round 1: MR 6 SC (6)");

    // Switch to Puzzle Editor -> only Round 1 exists
    fireEvent.click(screen.getByRole("tab", { name: "Puzzle Editor" }));
    expect(screen.getByRole("region", { name: "Round 1" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Round 2" })).not.toBeInTheDocument();

    // Redo via top bar button -> Round 2 returns in Puzzle Editor
    fireEvent.click(screen.getByRole("button", { name: "Redo" }));
    expect(screen.getByRole("region", { name: "Round 2" })).toBeInTheDocument();
  });

  it("undoes and redoes part creation, removal, transform, yarn color, and project rename", async () => {
    await openFreshProject("undo-project-ops", "Starter Bunny");

    // Rename project
    fireEvent.click(screen.getByRole("button", { name: "Rename" }));
    const projectNameInput = screen.getByLabelText("Project Name");
    fireEvent.change(projectNameInput, { target: { value: "Cloud Bunny" } });
    fireEvent.submit(projectNameInput.closest("form")!);
    expect(screen.getByRole("heading", { name: "Cloud Bunny" })).toBeInTheDocument();

    // Add a part "Body"
    fireEvent.click(screen.getByRole("button", { name: "Add Part" }));
    fireEvent.click(screen.getByRole("button", { name: "Body" }));
    fireEvent.click(screen.getByRole("button", { name: "Create Part" }));
    expect(screen.getByText("Parts (2)")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Puzzle Editor · Body" })).toBeInTheDocument();

    // Update Body X position
    fireEvent.change(screen.getByLabelText("Body Position X"), { target: { value: "2.4" } });
    expect(screen.getByLabelText("Body Position X")).toHaveValue(2.4);

    // Remove Body
    fireEvent.click(screen.getByRole("button", { name: "Remove Body" }));
    expect(screen.getByText("Parts (1)")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Puzzle Editor · Head" })).toBeInTheDocument();

    const undoButton = screen.getByRole("button", { name: "Undo" });
    const redoButton = screen.getByRole("button", { name: "Redo" });

    // Undo remove -> Body returns with its transform and active selection
    fireEvent.click(undoButton);
    expect(screen.getByText("Parts (2)")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Puzzle Editor · Body" })).toBeInTheDocument();
    expect(screen.getByLabelText("Body Position X")).toHaveValue(2.4);

    // Undo transform -> Body X position returns to 0
    fireEvent.click(undoButton);
    expect(screen.getByLabelText("Body Position X")).toHaveValue(0);

    // Undo add part -> only Head remains
    fireEvent.click(undoButton);
    expect(screen.getByText("Parts (1)")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Puzzle Editor · Head" })).toBeInTheDocument();

    // Undo project rename -> original name returns
    fireEvent.click(undoButton);
    expect(screen.getByRole("heading", { name: "Starter Bunny" })).toBeInTheDocument();

    // Redo project rename -> Cloud Bunny returns
    fireEvent.click(redoButton);
    expect(screen.getByRole("heading", { name: "Cloud Bunny" })).toBeInTheDocument();
  });

  it("supports Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z globally without hijacking focused text inputs", async () => {
    await openFreshProject("undo-shortcuts", "Shortcut Fox");

    fireEvent.click(screen.getByRole("button", { name: "+ Add Round" }));
    expect(screen.getByRole("region", { name: "Round 1" })).toBeInTheDocument();

    // Global Ctrl+Z undoes the round
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(screen.queryByRole("region", { name: "Round 1" })).not.toBeInTheDocument();

    // Global Ctrl+Y redoes the round
    fireEvent.keyDown(window, { key: "y", ctrlKey: true });
    expect(screen.getByRole("region", { name: "Round 1" })).toBeInTheDocument();

    // Global Ctrl+Z then Ctrl+Shift+Z redoes as well
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(screen.queryByRole("region", { name: "Round 1" })).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Z", ctrlKey: true, shiftKey: true });
    expect(screen.getByRole("region", { name: "Round 1" })).toBeInTheDocument();

    // Switch to Text Editor and focus textarea: Ctrl+Z on textarea should NOT trigger workspace Undo
    fireEvent.click(screen.getByRole("tab", { name: "Text Editor" }));
    const textarea = screen.getByLabelText("Crochet pattern text editor") as HTMLTextAreaElement;
    textarea.focus();
    fireEvent.keyDown(textarea, { key: "z", ctrlKey: true });
    expect(textarea.value).toBe("Round 1:");
  });

  it("clears the redo stack on a new edit after undo and resets history when reopening from Dashboard", async () => {
    await openFreshProject("undo-branch-reset", "Branch Frog");

    fireEvent.click(screen.getByRole("button", { name: "+ Add Round" }));
    fireEvent.click(screen.getByRole("button", { name: "+ MR" }));

    const undoButton = screen.getByRole("button", { name: "Undo" });
    const redoButton = screen.getByRole("button", { name: "Redo" });

    fireEvent.click(undoButton);
    expect(redoButton).toBeEnabled();

    // Perform a new edit -> clears redo branch
    fireEvent.click(screen.getByRole("button", { name: "+ SC" }));
    expect(redoButton).toBeDisabled();

    // Navigate back to Dashboard and reopen project -> history starts fresh
    fireEvent.click(screen.getByRole("button", { name: "Dashboard" }));
    fireEvent.click(await screen.findByRole("button", { name: "Open" }));

    expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Redo" })).toBeDisabled();
  });
});
