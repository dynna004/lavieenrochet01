import {
  addChildToContainer,
  addRoundOrRow,
  createEmptyPatternDocument,
  createInlineBlock,
} from "../pattern-domain";
import {
  applyPuzzleEdit,
  beginTextDraftEdit,
  commitTextDraft,
  createInitialSyncState,
  normalizeDraftToCanonical,
} from "./syncController";

describe("syncController", () => {
  it("synchronizes puzzle edits into canonical text (T-03)", () => {
    const initialDoc = createEmptyPatternDocument("pat_1");
    let state = createInitialSyncState("proj_1:part_1", initialDoc);

    const { document: withRound, createdId } = addRoundOrRow(state.canonicalDocument, "round");
    let updatedDoc = addChildToContainer(withRound, createdId, createInlineBlock("magicRing"));
    updatedDoc = addChildToContainer(updatedDoc, createdId, {
      ...createInlineBlock("SC"),
      type: "stitch",
      kind: "SC",
      count: 6,
    });

    const result = applyPuzzleEdit(state, updatedDoc);
    state = result.state;

    expect(state.syncStatus).toBe("synced");
    expect(state.draftText).toBe("Round 1: MR 6 SC");
    expect(result.committedDocument).toBe(updatedDoc);
  });

  it("synchronizes valid text edits into canonical model (T-04) without redundant loops", () => {
    const initialDoc = createEmptyPatternDocument("pat_2");
    let state = createInitialSyncState("proj_1:part_1", initialDoc);

    state = beginTextDraftEdit(state, "R1: mr 6sc (6)\nR2: inc x6 (12)");
    expect(state.syncStatus).toBe("pending");
    expect(state.hasUncommittedDraft).toBe(true);

    const firstCommit = commitTextDraft(state);
    state = firstCommit.state;

    expect(state.syncStatus).toBe("synced");
    expect(state.hasUncommittedDraft).toBe(false);
    expect(firstCommit.committedDocument?.instructions).toHaveLength(2);
    // Preserves user's raw draft while typing so cursor isn't disrupted
    expect(state.draftText).toBe("R1: mr 6sc (6)\nR2: inc x6 (12)");

    // Committing equivalent text again does not trigger a redundant canonical commit
    const secondCommit = commitTextDraft(state, "Round 1: MR 6 SC (6)\nRound 2: INC x6 (12)");
    expect(secondCommit.committedDocument).toBeNull();
    expect(secondCommit.state.syncStatus).toBe("synced");

    // Explicit normalization updates draftText to canonical format
    const normalized = normalizeDraftToCanonical(state);
    expect(normalized.draftText).toBe("Round 1: MR 6 SC (6)\nRound 2: INC x6 (12)");
  });

  it("preserves invalid text draft without overwriting the last valid canonical model (T-05)", () => {
    const initialDoc = createEmptyPatternDocument("pat_3");
    let state = createInitialSyncState("proj_1:part_1", initialDoc);

    const validCommit = commitTextDraft(state, "Round 1: MR 6 SC (6)");
    state = validCommit.state;
    const lastValidDoc = state.canonicalDocument;

    const brokenText = "Round 1: MR 6 SC (6)\nRound 2: (SC, INVALID_TOKEN";
    const invalidCommit = commitTextDraft(state, brokenText);

    expect(invalidCommit.committedDocument).toBeNull();
    expect(invalidCommit.state.syncStatus).toBe("invalid");
    expect(invalidCommit.state.draftText).toBe(brokenText);
    expect(invalidCommit.state.diagnostics.length).toBeGreaterThan(0);
    expect(invalidCommit.state.canonicalDocument).toBe(lastValidDoc);

    // Recovering from invalid text back to valid text updates canonical model cleanly
    const fixedCommit = commitTextDraft(
      invalidCommit.state,
      "Round 1: MR 6 SC (6)\nRound 2: INC x6 (12)",
    );
    expect(fixedCommit.state.syncStatus).toBe("synced");
    expect(fixedCommit.state.diagnostics).toEqual([]);
    expect(fixedCommit.committedDocument?.instructions).toHaveLength(2);
  });
});
