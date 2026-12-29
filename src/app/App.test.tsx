import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { IDBFactory } from "fake-indexeddb";
import {
  IndexedDbProjectRepository,
  StorageError,
  type ProjectRepository,
} from "../modules/storage";
import { clearThemePreference } from "../shared";
import { App } from "./App";

function createTestRepo(dbName = "app-test-db") {
  const factory = new IDBFactory();
  return {
    factory,
    dbName,
    repo: new IndexedDbProjectRepository({ dbName, indexedDbFactory: factory }),
  };
}

describe("App Phase 2 — Project management, parts, and local persistence", () => {
  it("supports creating, persisting across reload, renaming, and deleting with confirmation (T-01)", async () => {
    const { factory, dbName, repo } = createTestRepo("t01-lifecycle");
    const { unmount } = render(<App repository={repo} />);

    expect(await screen.findByText("No projects yet")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Create New Project" }));
    fireEvent.change(screen.getByLabelText("Project Name"), {
      target: { value: "Little Bear" },
    });
    fireEvent.change(screen.getByLabelText(/Description/), {
      target: { value: "DK cotton yarn" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Project" }));

    expect(await screen.findByRole("heading", { name: "Little Bear" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("Saved")).toBeInTheDocument());

    // Simulate browser refresh by unmounting and remounting with a fresh repo instance
    unmount();
    const reloadedRepo = new IndexedDbProjectRepository({ dbName, indexedDbFactory: factory });
    render(<App repository={reloadedRepo} />);

    expect(await screen.findByRole("heading", { name: "Little Bear" })).toBeInTheDocument();
    expect(screen.getByText("DK cotton yarn")).toBeInTheDocument();

    // Rename from dashboard
    fireEvent.click(screen.getByRole("button", { name: "Rename Little Bear" }));
    fireEvent.change(screen.getByLabelText("Project Name"), {
      target: { value: "Honey Bear" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Name" }));

    expect(await screen.findByRole("heading", { name: "Honey Bear" })).toBeInTheDocument();

    // Delete requires confirmation: Cancel keeps project, Confirm removes it
    fireEvent.click(screen.getByRole("button", { name: "Delete Honey Bear" }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("heading", { name: "Honey Bear" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Delete Honey Bear" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm Delete" }));

    expect(await screen.findByText("No projects yet")).toBeInTheDocument();
  });

  it("manages parts and switches between part-based and continuous mode without data loss (T-02)", async () => {
    const { repo } = createTestRepo("t02-parts");
    render(<App repository={repo} />);

    await screen.findByText("No projects yet");

    fireEvent.click(screen.getByRole("button", { name: "Create New Project" }));
    fireEvent.change(screen.getByLabelText("Project Name"), { target: { value: "Plush Fox" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Project" }));

    await screen.findByRole("heading", { name: "Plush Fox" });

    // Starter part "Head" exists and is active
    expect(screen.getByRole("heading", { name: "Puzzle Editor · Head" })).toBeInTheDocument();

    // Add a new part "Body"
    fireEvent.click(screen.getByRole("button", { name: "Add Part" }));
    fireEvent.click(screen.getByRole("button", { name: "Body" }));
    fireEvent.click(screen.getByRole("button", { name: "Create Part" }));

    expect(screen.getByRole("heading", { name: "Puzzle Editor · Body" })).toBeInTheDocument();

    // Rename "Body" to "Torso"
    fireEvent.click(screen.getByRole("button", { name: "Rename Body" }));
    fireEvent.change(screen.getByLabelText("Rename Body"), { target: { value: "Torso" } });
    fireEvent.click(screen.getByRole("button", { name: "Save part name" }));

    expect(screen.getByRole("heading", { name: "Puzzle Editor · Torso" })).toBeInTheDocument();

    // Reorder "Torso" up so it comes before "Head"
    fireEvent.click(screen.getByRole("button", { name: "Move Torso up" }));
    const partList = screen.getByRole("list", { name: "Amigurumi parts" });
    const items = within(partList).getAllByRole("listitem");
    expect(within(items[0]).getByText("Torso")).toBeInTheDocument();
    expect(within(items[1]).getByText("Head")).toBeInTheDocument();

    // Switch to Continuous mode and back to Part-Based: parts stay preserved
    fireEvent.click(screen.getByRole("button", { name: "Continuous" }));
    expect(
      screen.getByRole("heading", { name: "Puzzle Editor · Continuous Pattern" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Part-Based" }));
    expect(screen.getByText("Parts (2)")).toBeInTheDocument();

    // Switch editor tab to Text Editor
    fireEvent.click(screen.getByRole("tab", { name: "Text Editor" }));
    expect(screen.getByRole("heading", { name: /Text Editor ·/ })).toBeInTheDocument();

    // Remove active part "Torso" -> falls back to "Head"
    fireEvent.click(screen.getByRole("button", { name: "Remove Torso" }));
    expect(screen.getByText("Parts (1)")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Text Editor · Head" })).toBeInTheDocument();
  });

  it("surfaces storage write errors while preserving in-memory work (T-11)", async () => {
    const failingRepo: ProjectRepository = {
      listProjects: async () => ({ projects: [], issues: [] }),
      getProject: async () => null,
      saveProject: async () => {
        throw new StorageError(
          "WRITE_FAILED",
          "Quota exceeded.",
          "Your changes remain in memory. Retry saving after freeing space.",
        );
      },
      deleteProject: async () => undefined,
    };

    render(<App repository={failingRepo} />);
    await screen.findByText("No projects yet");

    fireEvent.click(screen.getByRole("button", { name: "Create New Project" }));
    fireEvent.change(screen.getByLabelText("Project Name"), { target: { value: "Unsaved Frog" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Project" }));

    expect(await screen.findByRole("heading", { name: "Unsaved Frog" })).toBeInTheDocument();
    expect(await screen.findByText(/Unable to save locally: Quota exceeded\./)).toBeInTheDocument();
    expect(screen.getByText("Save failed — kept in memory")).toBeInTheDocument();

    // User can continue editing in memory without losing work
    fireEvent.click(screen.getByRole("button", { name: "Add Part" }));
    fireEvent.change(screen.getByLabelText("Part Name"), { target: { value: "Leg" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Part" }));

    expect(screen.getByRole("heading", { name: "Puzzle Editor · Leg" })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByText("Save failed — kept in memory")).toBeInTheDocument(),
    );
  });

  it("displays recovery guidance for malformed stored records while loading valid projects (T-12)", async () => {
    const repoWithCorruption: ProjectRepository = {
      listProjects: async () => ({
        projects: [],
        issues: [
          {
            recordId: "bad_1",
            code: "UNSUPPORTED_SCHEMA",
            message: "Project uses schema version 99, which is newer than supported version 1.",
            recoveryHint: "Update Amigurumi 3D Studio to a newer version.",
          },
        ],
      }),
      getProject: async () => null,
      saveProject: async () => undefined,
      deleteProject: async () => undefined,
    };

    render(<App repository={repoWithCorruption} />);

    expect(
      await screen.findByText(/1 stored record could not be loaded safely/),
    ).toBeInTheDocument();
    expect(screen.getByText(/schema version 99/)).toBeInTheDocument();
  });

  it("toggles between light and dark neutral theme across dashboard and workspace and persists preference", async () => {
    clearThemePreference();
    document.documentElement.classList.remove("dark");
    try {
      const { factory, dbName, repo } = createTestRepo("theme-toggle-test");
      const { unmount } = render(<App repository={repo} />);

      expect(await screen.findByText("No projects yet")).toBeInTheDocument();
      expect(document.documentElement.classList.contains("dark")).toBe(false);

      // Toggle dark mode from dashboard
      const toDarkBtn = screen.getByRole("button", { name: "Switch to dark mode" });
      expect(toDarkBtn).toHaveAttribute("aria-pressed", "false");
      fireEvent.click(toDarkBtn);

      expect(document.documentElement.classList.contains("dark")).toBe(true);
      expect(document.documentElement.dataset.theme).toBe("dark");
      expect(screen.getByRole("button", { name: "Switch to light mode" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );

      // Create & open a project — dark mode persists into workspace and can be toggled back to light
      fireEvent.click(screen.getByRole("button", { name: "Create New Project" }));
      fireEvent.change(screen.getByLabelText("Project Name"), {
        target: { value: "Neutral Bear" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Create Project" }));
      expect(await screen.findByRole("heading", { name: "Neutral Bear" })).toBeInTheDocument();

      expect(document.documentElement.classList.contains("dark")).toBe(true);

      // Simulate reload while dark mode is saved
      unmount();
      document.documentElement.classList.remove("dark");
      const reloadedRepo = new IndexedDbProjectRepository({ dbName, indexedDbFactory: factory });
      render(<App repository={reloadedRepo} />);

      expect(await screen.findByRole("heading", { name: "Neutral Bear" })).toBeInTheDocument();
      expect(document.documentElement.classList.contains("dark")).toBe(true);

      // Switch back to light mode
      fireEvent.click(screen.getByRole("button", { name: "Switch to light mode" }));
      expect(document.documentElement.classList.contains("dark")).toBe(false);
      expect(document.documentElement.dataset.theme).toBe("light");
    } finally {
      clearThemePreference();
      document.documentElement.classList.remove("dark");
      delete document.documentElement.dataset.theme;
    }
  });

  it("collapses and reopens left and right workspace panels without losing pattern draft state", async () => {
    const { repo } = createTestRepo("collapsible-panels-test");
    render(<App repository={repo} />);

    await screen.findByText("No projects yet");
    fireEvent.click(screen.getByRole("button", { name: "Create New Project" }));
    fireEvent.change(screen.getByLabelText("Project Name"), { target: { value: "Spacious Cat" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Project" }));
    expect(await screen.findByRole("heading", { name: "Spacious Cat" })).toBeInTheDocument();

    // Both panels are open by default
    expect(screen.getByLabelText("Parts panel")).toBeInTheDocument();
    expect(screen.getByLabelText("Pattern editor")).toBeInTheDocument();

    // Collapse Position & Size card individually inside left panel
    fireEvent.click(screen.getByRole("button", { name: "Collapse Position & Size" }));
    expect(screen.queryByLabelText("Head Position Y")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Expand Position & Size" }));
    expect(screen.getByLabelText("Head Position Y")).toBeInTheDocument();

    // Collapse left panel via inline button -> parts sidebar hides while 3D viewport stays visible
    fireEvent.click(screen.getByRole("button", { name: "Collapse left panel" }));
    expect(screen.queryByLabelText("Parts panel")).not.toBeInTheDocument();
    expect(screen.getByLabelText("3D preview viewport")).toBeInTheDocument();

    // Type an invalid draft in Text Editor, then collapse right panel -> draft must be preserved when reopened
    fireEvent.click(screen.getByRole("tab", { name: "Text Editor" }));
    const textarea = screen.getByLabelText("Crochet pattern text editor");
    fireEvent.change(textarea, { target: { value: "Round 1: MR 6 SC\nRound 2: (INVALID" } });

    fireEvent.click(screen.getByRole("button", { name: "Collapse right panel" }));
    expect(screen.queryByLabelText("Pattern editor")).not.toBeInTheDocument();
    expect(screen.getByLabelText("3D preview viewport")).toBeInTheDocument();

    // Reopen both panels from the top bar toggles
    fireEvent.click(screen.getByRole("button", { name: "Show left panel" }));
    fireEvent.click(screen.getByRole("button", { name: "Show right panel" }));

    expect(screen.getByLabelText("Parts panel")).toBeInTheDocument();
    expect(screen.getByLabelText("Pattern editor")).toBeInTheDocument();
    expect(
      (screen.getByLabelText("Crochet pattern text editor") as HTMLTextAreaElement).value,
    ).toBe("Round 1: MR 6 SC\nRound 2: (INVALID");
  });
});
