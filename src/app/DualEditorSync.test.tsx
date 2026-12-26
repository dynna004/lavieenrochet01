import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

describe("Dual-editor synchronization in Workspace (T-03, T-04, T-05)", () => {
  it("synchronizes puzzle edits into text editor and persists them across reload (T-03)", async () => {
    const { factory, dbName, unmount } = await openFreshProject("t03-puzzle-to-text", "Sync Bear");

    fireEvent.click(screen.getByRole("button", { name: "+ Add Round" }));
    fireEvent.click(screen.getByRole("button", { name: "+ MR" }));
    fireEvent.click(screen.getByRole("button", { name: "+ SC" }));

    const scCountInput = screen.getByLabelText("Stitch count for SC");
    fireEvent.change(scCountInput, { target: { value: "6" } });

    // Switch to Text Editor and verify canonical normalized text
    fireEvent.click(screen.getByRole("tab", { name: "Text Editor" }));
    const textarea = screen.getByLabelText("Crochet pattern text editor") as HTMLTextAreaElement;
    expect(textarea.value).toBe("Round 1: MR 6 SC");

    await waitFor(() => expect(screen.getByText("Saved")).toBeInTheDocument());

    // Reload app from IndexedDB and verify persisted pattern restores into editors
    unmount();
    const reloadedRepo = new IndexedDbProjectRepository({ dbName, indexedDbFactory: factory });
    render(<App repository={reloadedRepo} />);

    fireEvent.click(await screen.findByRole("button", { name: "Open" }));
    fireEvent.click(screen.getByRole("tab", { name: "Text Editor" }));

    const reloadedTextarea = screen.getByLabelText(
      "Crochet pattern text editor",
    ) as HTMLTextAreaElement;
    expect(reloadedTextarea.value).toBe("Round 1: MR 6 SC");
  });

  it("synchronizes valid text edits into puzzle editor even when switching modes immediately (T-04)", async () => {
    await openFreshProject("t04-text-to-puzzle", "Text Cat");

    fireEvent.click(screen.getByRole("tab", { name: "Text Editor" }));
    const textarea = screen.getByLabelText("Crochet pattern text editor");

    fireEvent.change(textarea, {
      target: { value: "R1: mr 6sc (6)\nR2: (SC, INC) x6 (18)" },
    });

    // Switch immediately while debounce is still pending -> flushes and updates Puzzle Editor
    fireEvent.click(screen.getByRole("tab", { name: "Puzzle Editor" }));

    expect(screen.getByRole("region", { name: "Round 1" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Round 2" })).toBeInTheDocument();
    expect(screen.getByText("Repeat")).toBeInTheDocument();
    expect(screen.getByLabelText("Repeat times")).toHaveValue("6");
  });

  it("preserves invalid text draft without overwriting the last valid canonical model (T-05)", async () => {
    await openFreshProject("t05-invalid-draft", "Safe Bunny");

    fireEvent.click(screen.getByRole("tab", { name: "Text Editor" }));
    const textarea = screen.getByLabelText("Crochet pattern text editor") as HTMLTextAreaElement;

    // First commit a valid pattern
    fireEvent.change(textarea, { target: { value: "Round 1: MR 6 SC (6)" } });
    fireEvent.blur(textarea);
    expect(screen.getByText("Synced")).toBeInTheDocument();

    // Now type invalid text
    const invalidDraft = "Round 1: MR 6 SC (6)\nRound 2: (SC, UNKNOWN_STITCH";
    fireEvent.change(textarea, { target: { value: invalidDraft } });
    fireEvent.blur(textarea);

    expect(
      screen.getByText("Invalid pattern — preview uses last valid version"),
    ).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Pattern diagnostics" })).toBeInTheDocument();
    expect(screen.getAllByText(/Line 2/).length).toBeGreaterThanOrEqual(1);
    expect(textarea.value).toBe(invalidDraft);

    // Switch to Puzzle Editor -> still displays the last valid Round 1 (not overwritten/wiped)
    fireEvent.click(screen.getByRole("tab", { name: "Puzzle Editor" }));
    expect(screen.getByRole("region", { name: "Round 1" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Round 2" })).not.toBeInTheDocument();
    expect(screen.getByText(/Text Editor currently has an invalid draft/)).toBeInTheDocument();

    // Switch back to Text Editor -> invalid draft is still preserved visibly
    fireEvent.click(screen.getByRole("tab", { name: "Text Editor" }));
    const restoredTextarea = screen.getByLabelText(
      "Crochet pattern text editor",
    ) as HTMLTextAreaElement;
    expect(restoredTextarea.value).toBe(invalidDraft);
  });

  it("shows validation feedback instead of silently replacing invalid puzzle parameters", async () => {
    await openFreshProject("puzzle-validation", "Param Check");

    fireEvent.click(screen.getByRole("button", { name: "+ Add Round" }));
    fireEvent.click(screen.getByRole("button", { name: "+ SC" }));

    const scInput = screen.getByLabelText("Stitch count for SC") as HTMLInputElement;
    fireEvent.change(scInput, { target: { value: "abc" } });

    expect(scInput.value).toBe("abc");
    expect(scInput).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent(/Enter an integer/);
    await waitFor(() => expect(screen.getByText("Saved")).toBeInTheDocument());
  });

  it("displays live calculated stitch counts and validation diagnostics across both editors (T-07)", async () => {
    await openFreshProject("t07-validation-ui", "Count Check");

    fireEvent.click(screen.getByRole("tab", { name: "Text Editor" }));
    const textarea = screen.getByLabelText("Crochet pattern text editor");

    fireEvent.change(textarea, {
      target: { value: "Round 1: MR 6 SC (6)\nRound 2: INC x6 (10)" },
    });
    fireEvent.blur(textarea);

    // Validator error appears in Text Editor diagnostics and bottom status bar
    expect(
      screen.getByText(/Declared count \(10\) does not match calculated count \(12\)/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Final Stitch Count: 12/)).toBeInTheDocument();
    expect(screen.getByText(/Errors found \(1 error, 0 warnings\)/)).toBeInTheDocument();

    // Switch to Puzzle Editor -> per-round calculated stitch badges and inline error appear
    fireEvent.click(screen.getByRole("tab", { name: "Puzzle Editor" }));
    expect(screen.getByLabelText("Calculated stitch count for Round 1")).toHaveTextContent("6 st");
    expect(screen.getByLabelText("Calculated stitch count for Round 2")).toHaveTextContent("12 st");
    expect(
      screen.getByText(/Declared count \(10\) does not match calculated count \(12\)/),
    ).toBeInTheDocument();

    await waitFor(() => expect(screen.getByText("Saved")).toBeInTheDocument());
  });

  it("duplicates a round and applies per-round yarn color synced to text notation", async () => {
    await openFreshProject("round-dup-color", "Striped Plush");

    fireEvent.click(screen.getByRole("button", { name: "+ Add Round" }));
    fireEvent.click(screen.getByRole("button", { name: "+ SC" }));
    fireEvent.change(screen.getByLabelText("Stitch count for SC"), { target: { value: "12" } });

    // Set Round 1 color to #7b9e89 and duplicate Round 1 -> creates Round 2 with same color & 12 SC
    fireEvent.change(screen.getByLabelText("Color for Round 1"), { target: { value: "#7b9e89" } });
    fireEvent.click(screen.getByRole("button", { name: "Duplicate Round 1" }));

    expect(screen.getByRole("region", { name: "Round 2" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Text Editor" }));
    const textarea = screen.getByLabelText("Crochet pattern text editor") as HTMLTextAreaElement;
    expect(textarea.value).toBe("Round 1 [#7b9e89]: 12 SC\nRound 2 [#7b9e89]: 12 SC");

    await waitFor(() => expect(screen.getByText("Saved")).toBeInTheDocument());
  });

  it("supports per-puzzle-block color changes inside a single round synced to text notation", async () => {
    await openFreshProject("block-color-sync", "Belly Patch");

    fireEvent.click(screen.getByRole("button", { name: "+ Add Round" }));
    const round1Region = screen.getByRole("region", { name: "Round 1" });
    fireEvent.click(within(round1Region).getByRole("button", { name: "+ SC" }));
    fireEvent.change(within(round1Region).getByLabelText("Stitch count for SC"), {
      target: { value: "4" },
    });
    fireEvent.change(within(round1Region).getByLabelText("Color for 4 SC block"), {
      target: { value: "#ffffff" },
    });

    fireEvent.click(within(round1Region).getByRole("button", { name: "+ SC" }));
    const scCountInputs = within(round1Region).getAllByLabelText("Stitch count for SC");
    fireEvent.change(scCountInputs[1], { target: { value: "8" } });

    fireEvent.click(screen.getByRole("tab", { name: "Text Editor" }));
    const textarea = screen.getByLabelText("Crochet pattern text editor") as HTMLTextAreaElement;
    expect(textarea.value).toBe("Round 1: 4 SC [#ffffff], 8 SC");

    await waitFor(() => expect(screen.getByText("Saved")).toBeInTheDocument());
  });

  it("syncs FLO/BLO modifiers bidirectionally between Puzzle Editor and Text Editor including shorthand 6 BLO", async () => {
    await openFreshProject("loop-sync", "Basket Base");

    fireEvent.click(screen.getByRole("button", { name: "+ Add Round" }));
    const round1Region = screen.getByRole("region", { name: "Round 1" });
    fireEvent.change(within(round1Region).getByLabelText("Loop for Round 1"), {
      target: { value: "BLO" },
    });
    fireEvent.click(within(round1Region).getByRole("button", { name: "+ SC" }));
    fireEvent.change(within(round1Region).getByLabelText("Stitch count for SC"), {
      target: { value: "6" },
    });
    fireEvent.change(within(round1Region).getByLabelText("Loop for 6 SC block"), {
      target: { value: "FLO" },
    });
    fireEvent.click(within(round1Region).getByRole("button", { name: "+ Repeat" }));
    fireEvent.change(within(round1Region).getByLabelText("Loop for Repeat x6 block"), {
      target: { value: "BLO" },
    });

    fireEvent.click(screen.getByRole("tab", { name: "Text Editor" }));
    const textarea = screen.getByLabelText("Crochet pattern text editor") as HTMLTextAreaElement;
    expect(textarea.value).toBe("Round 1 [BLO]: 6 FLO SC, BLO (SC, INC) x6");

    // Edit using shorthand "6 BLO" in Text Editor and verify it syncs back into Puzzle Editor
    fireEvent.change(textarea, { target: { value: "Round 1: 6 BLO (6)" } });
    fireEvent.blur(textarea);

    fireEvent.click(screen.getByRole("tab", { name: "Puzzle Editor" }));
    const syncedRound1 = screen.getByRole("region", { name: "Round 1" });
    expect(
      (within(syncedRound1).getByLabelText("Loop for 6 SC block") as HTMLSelectElement).value,
    ).toBe("BLO");

    await waitFor(() => expect(screen.getByText("Saved")).toBeInTheDocument());
  });

  it("auto-inserts Round x+1 on Enter in Text Editor while allowing free editing and deletion", async () => {
    await openFreshProject("auto-round-enter", "Quick Chick");

    fireEvent.click(screen.getByRole("tab", { name: "Text Editor" }));
    const textarea = screen.getByLabelText("Crochet pattern text editor") as HTMLTextAreaElement;

    fireEvent.change(textarea, { target: { value: "Round 1: MR 6 SC" } });
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    fireEvent.keyDown(textarea, { key: "Enter" });

    expect(textarea.value).toBe("Round 1: MR 6 SC\nRound 2: ");

    // User can continue typing stitches on Round 2 and press Enter again -> Round 3:
    fireEvent.change(textarea, { target: { value: "Round 1: MR 6 SC\nRound 2: 6 INC" } });
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(textarea.value).toBe("Round 1: MR 6 SC\nRound 2: 6 INC\nRound 3: ");

    // Pressing Enter on an empty "Round 3: " does NOT spam Round 4:
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(textarea.value).toBe("Round 1: MR 6 SC\nRound 2: 6 INC\nRound 3: ");

    // User can freely delete or edit the auto-inserted "Round 3: "
    fireEvent.change(textarea, { target: { value: "Round 1: MR 6 SC\nRound 2: 6 INC" } });
    fireEvent.blur(textarea);

    fireEvent.click(screen.getByRole("tab", { name: "Puzzle Editor" }));
    expect(screen.getByRole("region", { name: "Round 1" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Round 2" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Round 3" })).not.toBeInTheDocument();
  });

  it("automatically renumbers Puzzle rounds when duplicating, moving, or deleting rounds and syncs to Text Editor", async () => {
    await openFreshProject("puzzle-auto-renumber", "Auto Numbered Bear");

    fireEvent.click(screen.getByRole("tab", { name: "Text Editor" }));
    const textarea = screen.getByLabelText("Crochet pattern text editor") as HTMLTextAreaElement;
    fireEvent.change(textarea, {
      target: { value: "Round 1: MR 6 SC\nRound 2: 6 INC\nRound 3: (SC, INC) x6" },
    });
    fireEvent.blur(textarea);

    fireEvent.click(screen.getByRole("tab", { name: "Puzzle Editor" }));

    // Duplicate Round 1 -> duplicate becomes Round 2, old Round 2 -> Round 3, old Round 3 -> Round 4
    fireEvent.click(screen.getByRole("button", { name: "Duplicate Round 1" }));
    expect(screen.getByRole("region", { name: "Round 4" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Text Editor" }));
    expect(
      (screen.getByLabelText("Crochet pattern text editor") as HTMLTextAreaElement).value,
    ).toBe("Round 1: MR 6 SC\nRound 2: MR 6 SC\nRound 3: 6 INC\nRound 4: (SC, INC) x6");

    // Move Round 4 up -> becomes Round 3, old Round 3 becomes Round 4
    fireEvent.click(screen.getByRole("tab", { name: "Puzzle Editor" }));
    fireEvent.click(screen.getByRole("button", { name: "Move Round 4 up" }));
    // Delete Round 2 -> remaining rounds shift to 1, 2, 3
    fireEvent.click(screen.getByRole("button", { name: "Delete Round 2" }));

    // Edit Round 3 number box directly to "1" and press Enter -> moves to Round 1, shifts others to 2 and 3
    const round3Region = screen.getByRole("region", { name: "Round 3" });
    const round3NumberInput = within(round3Region).getByLabelText("Round number");
    fireEvent.change(round3NumberInput, { target: { value: "1" } });
    fireEvent.keyDown(round3NumberInput, { key: "Enter" });

    fireEvent.click(screen.getByRole("tab", { name: "Text Editor" }));
    expect(
      (screen.getByLabelText("Crochet pattern text editor") as HTMLTextAreaElement).value,
    ).toBe("Round 1: 6 INC\nRound 2: MR 6 SC\nRound 3: (SC, INC) x6");

    await waitFor(() => expect(screen.getByText("Saved")).toBeInTheDocument());
  });

  it("displays live per-round totals in Text Editor and writes (n) counts via Add Totals button", async () => {
    await openFreshProject("text-editor-totals", "Totals Bunny");

    fireEvent.click(screen.getByRole("tab", { name: "Text Editor" }));
    const textarea = screen.getByLabelText("Crochet pattern text editor") as HTMLTextAreaElement;

    fireEvent.change(textarea, {
      target: { value: "Round 1: MR 6 SC\nRound 2: 6 INC\nRound 3: (SC, INC) x6 (15)" },
    });

    // Live per-round totals gutter displays calculated totals (and mismatch indicator) immediately
    const totalsColumn = screen.getByLabelText("Per-round stitch totals");
    expect(totalsColumn).toHaveTextContent("(6)");
    expect(totalsColumn).toHaveTextContent("(12)");
    expect(totalsColumn).toHaveTextContent("→ (18)");

    // Clicking Add Totals writes (n) into each round in the editor text and fixes mismatched count
    const addTotalsButton = screen.getByRole("button", { name: "Add Totals" });
    expect(addTotalsButton).toBeEnabled();
    fireEvent.click(addTotalsButton);

    expect(textarea.value).toBe(
      "Round 1: MR 6 SC (6)\nRound 2: 6 INC (12)\nRound 3: (SC, INC) x6 (18)",
    );
    expect(addTotalsButton).toBeDisabled();

    fireEvent.blur(textarea);
    expect(screen.getByText("Synced")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("Saved")).toBeInTheDocument());
  });
});
