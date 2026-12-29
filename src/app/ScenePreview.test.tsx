/**
 * Integration tests untuk 3D Preview dan perakitan multi-part (skenario T-08 & T-09).
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { IDBFactory } from "fake-indexeddb";
import { buildSceneAssembly, computeSceneMeasurement } from "../modules/geometry";
import { parsePatternText } from "../modules/pattern-parser";
import { createProject } from "../modules/projects";
import { Fallback2DPreview, SceneErrorBoundary } from "../modules/scene";
import { clearSavedYarnPalette, IndexedDbProjectRepository } from "../modules/storage";
import { App } from "./App";

async function createAndOpenProject(dbName: string, projectName: string) {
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

describe("3D Preview & Part Assembly (T-08, T-09)", () => {
  it("updates 3D preview from Empty to Ready on valid patterns and indicates Unsupported safely (T-08)", async () => {
    await createAndOpenProject("t08-preview-update", "Sphere Plush");

    expect(screen.getByLabelText("3D preview status")).toHaveTextContent("Empty");

    fireEvent.click(screen.getByRole("tab", { name: "Text Editor" }));
    const textarea = screen.getByLabelText("Crochet pattern text editor");

    // Enter a valid sphere pattern
    fireEvent.change(textarea, {
      target: {
        value: [
          "Round 1: MR 6 SC (6)",
          "Round 2: INC x6 (12)",
          "Round 3: (SC, INC) x6 (18)",
          "Round 4: (2 SC, INC) x6 (24)",
          "Round 5: 24 SC (24)",
          "Round 6: (2 SC, DEC) x6 (18)",
          "Round 7: (SC, DEC) x6 (12)",
          "Round 8: DEC x6 (6)",
        ].join("\n"),
      },
    });
    fireEvent.blur(textarea);

    expect(screen.getByLabelText("3D preview status")).toHaveTextContent("Ready");
    expect(screen.getByText(/sphere/)).toBeInTheDocument();

    // Change to flat Row pattern with CH -> renders Ready as a flat-sheet in 3D
    fireEvent.change(textarea, {
      target: { value: "Row 1: 10 CH, 10 SC (10)\nRow 2: CH, 10 SC (10)" },
    });
    fireEvent.blur(textarea);

    expect(screen.getByLabelText("3D preview status")).toHaveTextContent("Ready");
    expect(screen.getByText(/flat-sheet/)).toBeInTheDocument();

    // Change to join-only pattern -> shows Unsupported clearly without crashing editor
    fireEvent.change(textarea, {
      target: { value: "Round 1: JOIN SL_ST" },
    });
    fireEvent.blur(textarea);

    expect(screen.getByLabelText("3D preview status")).toHaveTextContent("Unsupported");
    expect(screen.getByText("Unsupported Pattern for 3D")).toBeInTheDocument();
    // Editor remains fully usable
    expect(screen.getByLabelText("Crochet pattern text editor")).toBeInTheDocument();

    await waitFor(() => expect(screen.getByText("Saved")).toBeInTheDocument());
  });

  it("displays all visible parts at their configured transforms and persists transforms across reload (T-09)", async () => {
    const { factory, dbName, unmount } = await createAndOpenProject(
      "t09-assembly",
      "Multi-Part Bear",
    );

    // Give starter part "Head" a sphere pattern
    fireEvent.click(screen.getByRole("tab", { name: "Text Editor" }));
    fireEvent.change(screen.getByLabelText("Crochet pattern text editor"), {
      target: { value: "Round 1: MR 6 SC (6)\nRound 2: INC x6 (12)\nRound 3: DEC x6 (6)" },
    });
    fireEvent.blur(screen.getByLabelText("Crochet pattern text editor"));

    // Update Head Position Y to 1.8
    fireEvent.change(screen.getByLabelText("Head Position Y"), { target: { value: "1.8" } });

    // Add second part "Body" with a cylinder pattern
    fireEvent.click(screen.getByRole("button", { name: "Add Part" }));
    fireEvent.click(screen.getByRole("button", { name: "Body" }));
    fireEvent.click(screen.getByRole("button", { name: "Create Part" }));

    fireEvent.change(screen.getByLabelText("Crochet pattern text editor"), {
      target: { value: "Round 1: 18 SC (18)\nRound 2: 18 SC (18)\nRound 3: 18 SC (18)" },
    });
    fireEvent.blur(screen.getByLabelText("Crochet pattern text editor"));

    expect(screen.getByText(/2 parts rendered/)).toBeInTheDocument();
    expect(screen.getByText(/pos\(0, 1.8, 0\)/)).toBeInTheDocument();
    expect(screen.getByText(/cylinder/)).toBeInTheDocument();

    await waitFor(() => expect(screen.getByText("Saved")).toBeInTheDocument());

    // Reload from IndexedDB and verify transforms persisted
    unmount();
    const reloadedRepo = new IndexedDbProjectRepository({ dbName, indexedDbFactory: factory });
    render(<App repository={reloadedRepo} />);

    fireEvent.click(await screen.findByRole("button", { name: "Open" }));
    expect(screen.getByText(/2 parts rendered/)).toBeInTheDocument();
    expect(screen.getByText(/pos\(0, 1.8, 0\)/)).toBeInTheDocument();
  });

  it("catches 3D rendering exceptions inside SceneErrorBoundary without crashing host UI", () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    function BrokenCanvas(): never {
      throw new Error("Simulated WebGL context loss");
    }

    try {
      render(
        <div>
          <p>Editor stays alive</p>
          <SceneErrorBoundary>
            <BrokenCanvas />
          </SceneErrorBoundary>
        </div>,
      );

      expect(screen.getByText("Editor stays alive")).toBeInTheDocument();
      expect(screen.getByRole("alert")).toHaveTextContent("Simulated WebGL context loss");
      expect(screen.getByRole("alert")).toHaveTextContent("chrome://restart");
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it("renders the 2D SVG silhouette and height ruler fallback when WebGL2 context creation fails", () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    function BrokenWebGl(): never {
      throw new Error("THREE.WebGLRenderer: Error creating WebGL context.");
    }

    const parsed = parsePatternText(
      [
        "Round 1: MR 6 SC",
        "Round 2: 6 INC",
        "Round 3: (SC, INC) x6",
        "Round 4: 18 SC",
        "Round 5: (SC, DEC) x6",
        "Round 6: 6 DEC",
      ].join("\n"),
    );
    if (!parsed.ok) {
      throw new Error("Expected valid pattern");
    }

    const project = {
      ...createProject({ name: "Fallback Chick", constructionMode: "continuous" }),
      continuousPattern: parsed.document,
    };
    const assembly = buildSceneAssembly(project);
    const measurement = computeSceneMeasurement(assembly);

    try {
      render(
        <SceneErrorBoundary
          fallbackContent={
            <Fallback2DPreview
              parts={assembly.parts}
              activePartId={null}
              measurement={measurement}
              showRuler
            />
          }
        >
          <BrokenWebGl />
        </SceneErrorBoundary>,
      );

      expect(screen.getByRole("alert")).toHaveTextContent("WebGL2 Unavailable");
      expect(screen.getByLabelText("2D fallback silhouette preview")).toBeInTheDocument();
      expect(screen.getByRole("img", { name: "2D amigurumi profile preview" })).toBeInTheDocument();
      expect(screen.getByLabelText("2D height ruler")).toBeInTheDocument();
      expect(screen.getByText(new RegExp(measurement.formattedHeight))).toBeInTheDocument();
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it("persists part yarn color changes across reload without altering pattern and toggles visibility (T-10)", async () => {
    const { factory, dbName, unmount } = await createAndOpenProject("t10-color", "Color Bear");

    // Load sample sphere via 1-click starter action
    fireEvent.click(screen.getByRole("button", { name: "Load Sample Sphere" }));
    expect(screen.getByLabelText("3D preview status")).toHaveTextContent("Ready");
    expect(screen.getByText(/sphere/)).toBeInTheDocument();

    // Change Head color to Sage (#7b9e89)
    fireEvent.click(screen.getByRole("button", { name: "Set Head color to Sage" }));
    expect(screen.getByText("#7b9e89")).toBeInTheDocument();

    // Verify pattern data was NOT modified by color change
    fireEvent.click(screen.getByRole("tab", { name: "Text Editor" }));
    const textarea = screen.getByLabelText("Crochet pattern text editor") as HTMLTextAreaElement;
    expect(textarea.value).toContain("Round 1: MR 6 SC (6)");
    expect(textarea.value).toContain("Round 8: DEC x6 (6)");

    // Hide Head -> preview shows Empty (0 visible parts), then Show Head -> Ready again
    fireEvent.click(screen.getByRole("button", { name: "Hide Head in 3D" }));
    expect(screen.getByLabelText("3D preview status")).toHaveTextContent("Empty");
    expect(screen.getByText("Hidden")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show Head in 3D" }));
    expect(screen.getByLabelText("3D preview status")).toHaveTextContent("Ready");

    await waitFor(() => expect(screen.getByText("Saved")).toBeInTheDocument());

    // Reload from IndexedDB and verify yarn color was restored (T-10)
    unmount();
    const reloadedRepo = new IndexedDbProjectRepository({ dbName, indexedDbFactory: factory });
    render(<App repository={reloadedRepo} />);

    fireEvent.click(await screen.findByRole("button", { name: "Open" }));
    expect(screen.getByText("#7b9e89")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Set Head color to Sage" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("supports switching between Yarn Stitches and Smooth modes and scrubbing Round Growth Slider", async () => {
    await createAndOpenProject("revisi2-hud", "Yarn Studio Bear");

    fireEvent.click(screen.getByRole("button", { name: "Load Sample Sphere" }));

    // Default mode is Yarn Stitches
    const stitchesBtn = screen.getByRole("button", { name: "Yarn Stitches" });
    const smoothBtn = screen.getByRole("button", { name: "Smooth" });
    expect(stitchesBtn).toHaveAttribute("aria-pressed", "true");
    expect(smoothBtn).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText(/mode: stitches/)).toBeInTheDocument();

    // Switch to Smooth mode
    fireEvent.click(smoothBtn);
    expect(smoothBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/mode: smooth/)).toBeInTheDocument();

    // Scrub Round Growth Slider from 8 down to 3 and click All to restore
    const slider = screen.getByLabelText("Round growth preview") as HTMLInputElement;
    expect(screen.getByText("R8 / 8")).toBeInTheDocument();
    fireEvent.change(slider, { target: { value: "3" } });
    expect(screen.getByText("R3 / 8")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(screen.getByText("R8 / 8")).toBeInTheDocument();

    // Duplicate Head (with sample sphere) -> renders 2 parts side-by-side with offset X
    fireEvent.click(screen.getByRole("button", { name: "Duplicate Head" }));
    expect(screen.getByText("Parts (2)")).toBeInTheDocument();
    expect(screen.getByText(/2 parts rendered/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Puzzle Editor · Head 2" })).toBeInTheDocument();
    expect(screen.getByText(/pos\(1.1, 1, 0\)/)).toBeInTheDocument();

    await waitFor(() => expect(screen.getByText("Saved")).toBeInTheDocument());
  });

  it("attaches amigurumi safety eyes to a part, nudges vertical position, updates size, and persists across reload", async () => {
    const { factory, dbName, unmount } = await createAndOpenProject("safety-eyes-db", "Cute Bunny");

    fireEvent.click(screen.getByRole("tab", { name: "Text Editor" }));
    const textarea = screen.getByLabelText("Crochet pattern text editor");
    fireEvent.change(textarea, {
      target: {
        value: ["Round 1: MR 6 SC (6)", "Round 2: INC x6 (12)", "Round 3: 12 SC (12)"].join("\n"),
      },
    });
    fireEvent.blur(textarea);
    expect(screen.getByLabelText("3D preview status")).toHaveTextContent("Ready");

    // Enable safety eyes on Head (default suggested round for 3 rounds is R2)
    const toggleBtn = screen.getByRole("button", { name: "Toggle safety eyes for Head" });
    expect(toggleBtn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/eyes\(10mm @R2\)/)).toBeInTheDocument();

    // Change size to 12mm and nudge vertical position UP by +0.5 round -> R2.5 (between R2 and R3)
    fireEvent.click(screen.getByRole("button", { name: "12" }));
    fireEvent.click(screen.getByRole("button", { name: "Move Head eyes up" }));
    expect(screen.getByText(/eyes\(12mm @R2\.5\)/)).toBeInTheDocument();

    await waitFor(() => expect(screen.getByText("Saved")).toBeInTheDocument());

    // Reload from IndexedDB and verify safety eyes fractional round & size persisted
    unmount();
    const reloadedRepo = new IndexedDbProjectRepository({ dbName, indexedDbFactory: factory });
    render(<App repository={reloadedRepo} />);

    fireEvent.click(await screen.findByRole("button", { name: "Open" }));
    expect(screen.getByText(/eyes\(12mm @R2\.5\)/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Toggle safety eyes for Head" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("toggles stitch marker (BOR), adjusts start angle and spiral drift, and persists across reload", async () => {
    const { factory, dbName, unmount } = await createAndOpenProject(
      "bor-marker-db",
      "Spiral Chick",
    );

    fireEvent.click(screen.getByRole("tab", { name: "Text Editor" }));
    const textarea = screen.getByLabelText("Crochet pattern text editor");
    fireEvent.change(textarea, {
      target: { value: "Round 1: MR 6 SC\nRound 2: 6 INC\nRound 3: 4 INC, 8 SC" },
    });
    fireEvent.blur(textarea);
    expect(screen.getByLabelText("3D preview status")).toHaveTextContent("Ready");

    // Toggle Stitch Marker (BOR) On
    const markerBtn = screen.getByRole("button", { name: "Toggle stitch marker for Head" });
    expect(markerBtn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(markerBtn);
    expect(markerBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/bor\(0°, 0st\/r\)/)).toBeInTheDocument();

    // Select Start Side "Right" (90°) and Spiral Shift "Slight +" (+0.25 st/round)
    fireEvent.click(screen.getByRole("button", { name: "Right" }));
    fireEvent.click(screen.getByRole("button", { name: "Slight +" }));
    expect(screen.getByText(/bor\(90°, 0\.25st\/r\)/)).toBeInTheDocument();

    await waitFor(() => expect(screen.getByText("Saved")).toBeInTheDocument());

    // Reload from IndexedDB and confirm BOR marker, start angle, and spiral drift persisted
    unmount();
    const reloadedRepo = new IndexedDbProjectRepository({ dbName, indexedDbFactory: factory });
    render(<App repository={reloadedRepo} />);

    fireEvent.click(await screen.findByRole("button", { name: "Open" }));
    expect(screen.getByText(/bor\(90°, 0\.25st\/r\)/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Toggle stitch marker for Head" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("switches 3D stuffing mode (Auto / Dakron / Open) and persists selection across reload", async () => {
    const { factory, dbName, unmount } = await createAndOpenProject("stuffing-mode-db", "Head WIP");

    fireEvent.click(screen.getByRole("tab", { name: "Text Editor" }));
    const textarea = screen.getByLabelText("Crochet pattern text editor");
    fireEvent.change(textarea, {
      target: {
        value: [
          "Round 1: MR 6 SC",
          "Round 2: 6 INC",
          "Round 3: (SC, INC) x6",
          "Round 4: (2 SC, INC) x6",
          "Round 5: 24 SC",
          "Round 6: 24 SC",
          "Round 7: 24 SC",
        ].join("\n"),
      },
    });
    fireEvent.blur(textarea);
    expect(screen.getByLabelText("3D preview status")).toHaveTextContent("Ready");

    // Default mode is Auto
    const autoBtn = screen.getByRole("button", { name: "Auto" });
    const dakronBtn = screen.getByRole("button", { name: "Dakron" });
    expect(autoBtn).toHaveAttribute("aria-pressed", "true");
    expect(dakronBtn).toHaveAttribute("aria-pressed", "false");

    // Switch to Dakron (stuffed) so in-progress R1..R7 domes like a stuffed amigurumi head
    fireEvent.click(dakronBtn);
    expect(dakronBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/fill: stuffed/)).toBeInTheDocument();

    await waitFor(() => expect(screen.getByText("Saved")).toBeInTheDocument());

    // Reload from IndexedDB and verify Dakron mode persisted
    unmount();
    const reloadedRepo = new IndexedDbProjectRepository({ dbName, indexedDbFactory: factory });
    render(<App repository={reloadedRepo} />);

    fireEvent.click(await screen.findByRole("button", { name: "Open" }));
    expect(screen.getByText(/fill: stuffed/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dakron" })).toHaveAttribute("aria-pressed", "true");
  });

  it("measures the 20-round chick pattern as 4.2 cm, supports round range, unit switching, custom calibration, and persists across reload", async () => {
    const { factory, dbName, unmount } = await createAndOpenProject("size-ruler-db", "Anak Ayam");

    fireEvent.click(screen.getByRole("tab", { name: "Text Editor" }));
    const textarea = screen.getByLabelText("Crochet pattern text editor");
    fireEvent.change(textarea, {
      target: {
        value: [
          "Round 1: MR 6 SC",
          "Round 2: 6 INC",
          "Round 3: (SC, INC) x6",
          "Round 4: (2 SC, INC) x6",
          "Round 5: 24 SC",
          "Round 6: 24 SC",
          "Round 7: 24 SC",
          "Round 8: 24 SC",
          "Round 9: 24 SC",
          "Round 10: 5 INC, 14 SC, 5 INC",
          "Round 11: INC, 32 SC, INC",
          "Round 12: 36 SC",
          "Round 13: 36 SC",
          "Round 14: 36 SC",
          "Round 15: 36 SC",
          "Round 16: (4 SC, DEC) x6",
          "Round 17: (3 SC, DEC) x6",
          "Round 18: (2 SC, DEC) x6",
          "Round 19: (SC, DEC) x6",
          "Round 20: 6 DEC",
        ].join("\n"),
      },
    });
    fireEvent.blur(textarea);
    expect(screen.getByLabelText("3D preview status")).toHaveTextContent("Ready");

    // Live height badge in 3D HUD immediately reads 4.2 cm for the 20-round chick
    const hudRulerBtn = screen.getByLabelText("Toggle 3D ruler HUD");
    expect(hudRulerBtn).toHaveTextContent("4.2 cm");
    expect(hudRulerBtn).toHaveAttribute("aria-pressed", "false");

    // Toggle 3D height ruler ON
    fireEvent.click(hudRulerBtn);
    expect(hudRulerBtn).toHaveAttribute("aria-pressed", "true");
    const rulerPanel = within(screen.getByLabelText("Size and height ruler controls"));
    expect(rulerPanel.getByLabelText("Estimated real-world height")).toHaveTextContent("4.2 cm");
    expect(screen.getByLabelText("3D height measurement readout")).toHaveTextContent("H 4.2 cm");
    expect(screen.getByText(/ruler\(4\.2 cm\)/)).toBeInTheDocument();

    // Measure head-only range R1..R9 and then reset to Full
    fireEvent.change(rulerPanel.getByLabelText("Measure to round"), { target: { value: "9" } });
    expect(screen.getByLabelText("3D height measurement readout")).toHaveTextContent("R1–R9");
    expect(rulerPanel.getByLabelText("Estimated real-world height")).not.toHaveTextContent(
      "4.2 cm",
    );
    fireEvent.click(rulerPanel.getByRole("button", { name: "Full" }));
    expect(rulerPanel.getByLabelText("Estimated real-world height")).toHaveTextContent("4.2 cm");

    // Switch unit to mm -> 42.0 mm, then back to cm
    fireEvent.click(rulerPanel.getByRole("button", { name: "mm" }));
    expect(rulerPanel.getByLabelText("Estimated real-world height")).toHaveTextContent("42.0 mm");
    fireEvent.click(rulerPanel.getByRole("button", { name: "cm" }));
    expect(rulerPanel.getByLabelText("Estimated real-world height")).toHaveTextContent("4.2 cm");

    // Calibrate current model to 5.0 cm -> updates readout and persists across reload
    fireEvent.change(rulerPanel.getByLabelText("Calibrate actual height"), {
      target: { value: "5.0" },
    });
    fireEvent.click(rulerPanel.getByRole("button", { name: "Apply" }));
    expect(rulerPanel.getByLabelText("Estimated real-world height")).toHaveTextContent("5.0 cm");
    expect(screen.getByText(/ruler\(5\.0 cm\)/)).toBeInTheDocument();

    await waitFor(() => expect(screen.getByText("Saved")).toBeInTheDocument());

    unmount();
    const reloadedRepo = new IndexedDbProjectRepository({ dbName, indexedDbFactory: factory });
    render(<App repository={reloadedRepo} />);

    fireEvent.click(await screen.findByRole("button", { name: "Open" }));
    expect(screen.getByText(/ruler\(5\.0 cm\)/)).toBeInTheDocument();
    expect(screen.getByLabelText("Estimated real-world height")).toHaveTextContent("5.0 cm");
  }, 30000);

  it("saves named custom colors into My Palette, persists across reload, reapplies in one click, and deletes cleanly", async () => {
    clearSavedYarnPalette();
    try {
      const { factory, dbName, unmount } = await createAndOpenProject(
        "saved-palette-db",
        "Pastel Bunny",
      );

      // Mix a custom color, name it "Baby Pink", and save it into My Palette
      fireEvent.change(screen.getByLabelText("Color to save in palette"), {
        target: { value: "#f4b8c5" },
      });
      fireEvent.change(screen.getByLabelText("Saved color name"), {
        target: { value: "Baby Pink" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Save Color" }));

      expect(
        screen.getByRole("button", { name: "Apply saved color Baby Pink" }),
      ).toBeInTheDocument();

      // Switch Head color to a preset first so we can verify 1-click reapply after reload
      fireEvent.click(screen.getByRole("button", { name: "Set Head color to Sage" }));
      expect(screen.getByText("#7b9e89")).toBeInTheDocument();
      await waitFor(() => expect(screen.getByText("Saved")).toBeInTheDocument());

      // Reload app -> "Baby Pink" is restored in My Palette
      unmount();
      const reloadedRepo = new IndexedDbProjectRepository({ dbName, indexedDbFactory: factory });
      render(<App repository={reloadedRepo} />);

      fireEvent.click(await screen.findByRole("button", { name: "Open" }));
      const applySavedBtn = screen.getByRole("button", { name: "Apply saved color Baby Pink" });
      fireEvent.click(applySavedBtn);

      expect(screen.getByText("#f4b8c5")).toBeInTheDocument();
      expect(applySavedBtn).toHaveAttribute("aria-pressed", "true");

      // Delete saved color from My Palette
      fireEvent.click(screen.getByRole("button", { name: "Delete saved color Baby Pink" }));
      expect(
        screen.queryByRole("button", { name: "Apply saved color Baby Pink" }),
      ).not.toBeInTheDocument();
    } finally {
      clearSavedYarnPalette();
    }
  }, 20000);

  it("defaults new parts to Y=1 with MR/Round 1 at top (Rot Z=180°) and toggles Upside Down with persistence", async () => {
    const { factory, dbName, unmount } = await createAndOpenProject("upside-down-db", "Flip Bear");

    // Default transform: Position Y = 1, Rotation Z = 180° (MR/Round 1 at top)
    expect(screen.getByLabelText("Head Position Y")).toHaveValue(1);
    expect(screen.getByLabelText("Head Rotation Z")).toHaveValue(180);

    const upsideDownBtn = screen.getByRole("button", { name: "⇅ Upside Down" });
    expect(upsideDownBtn).toHaveAttribute("aria-pressed", "false");

    // Click Upside Down -> flips Rotation Z to 0° (Round 1 at bottom)
    fireEvent.click(upsideDownBtn);
    expect(upsideDownBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Head Rotation Z")).toHaveValue(0);

    await waitFor(() => expect(screen.getByText("Saved")).toBeInTheDocument());

    // Reload from IndexedDB -> flipped state persists cleanly
    unmount();
    const reloadedRepo = new IndexedDbProjectRepository({ dbName, indexedDbFactory: factory });
    render(<App repository={reloadedRepo} />);

    fireEvent.click(await screen.findByRole("button", { name: "Open" }));
    const reloadedBtn = screen.getByRole("button", { name: "⇅ Upside Down" });
    expect(reloadedBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Head Rotation Z")).toHaveValue(0);

    // Flip back to default -> Rotation Z returns to 180° (MR/Round 1 on top)
    fireEvent.click(reloadedBtn);
    expect(reloadedBtn).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByLabelText("Head Rotation Z")).toHaveValue(180);

    // Adding a second part stacks by Y step = 1 (Y = 2) with MR on top
    fireEvent.click(screen.getByRole("button", { name: "Add Part" }));
    fireEvent.click(screen.getByRole("button", { name: "Body" }));
    fireEvent.click(screen.getByRole("button", { name: "Create Part" }));
    expect(screen.getByLabelText("Body Position Y")).toHaveValue(2);
    expect(screen.getByLabelText("Body Rotation Z")).toHaveValue(180);

    // Friendly part size stepper (+/-) adjusts scale cleanly
    expect(screen.getByLabelText("Body Scale")).toHaveValue(1);
    fireEvent.click(screen.getByRole("button", { name: "Increase Body size" }));
    expect(screen.getByLabelText("Body Scale")).toHaveValue(1.1);
    fireEvent.click(screen.getByRole("button", { name: "Decrease Body size" }));
    expect(screen.getByLabelText("Body Scale")).toHaveValue(1);
  }, 20000);
});
