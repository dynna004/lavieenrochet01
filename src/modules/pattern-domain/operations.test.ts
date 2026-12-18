import { parsePatternText } from "../pattern-parser";
import { serializePattern } from "../pattern-serializer";
import {
  addRoundOrRow,
  duplicateRoundOrRow,
  moveContainerToPosition,
  moveNodeByDirection,
  removeNodeById,
  renumberDocumentContainers,
  reorderTopLevelNodes,
} from "./operations";

function parseValid(text: string) {
  const result = parsePatternText(text);
  if (!result.ok) {
    throw new Error(`Expected valid pattern: ${JSON.stringify(result.diagnostics)}`);
  }
  return result.document;
}

describe("pattern-domain operations auto-renumbering", () => {
  it("duplicating round x assigns x+1 to the duplicate and shifts subsequent rounds to x+2, x+3, ...", () => {
    const doc = parseValid(
      ["Round 1: MR 6 SC", "Round 2: 6 INC", "Round 3: (SC, INC) x6", "Round 4: 18 SC"].join("\n"),
    );

    const round2Id = doc.instructions[1].id;
    const duplicated = duplicateRoundOrRow(doc, round2Id);
    expect(duplicated).not.toBeNull();

    expect(serializePattern(duplicated!.document)).toBe(
      [
        "Round 1: MR 6 SC",
        "Round 2: 6 INC",
        "Round 3: 6 INC",
        "Round 4: (SC, INC) x6",
        "Round 5: 18 SC",
      ].join("\n"),
    );
  });

  it("automatically renumbers rounds when dragging/reordering top-level entries", () => {
    const doc = parseValid(["Round 1: MR 6 SC", "Round 2: 6 INC", "Round 3: 12 SC"].join("\n"));

    const round3Id = doc.instructions[2].id;
    const round1Id = doc.instructions[0].id;
    const reordered = reorderTopLevelNodes(doc, round3Id, round1Id);

    expect(serializePattern(reordered)).toBe(
      ["Round 1: 12 SC", "Round 2: MR 6 SC", "Round 3: 6 INC"].join("\n"),
    );
  });

  it("automatically renumbers rounds when moving a round up or down", () => {
    const doc = parseValid(["Round 1: MR 6 SC", "Round 2: 6 INC", "Round 3: 12 SC"].join("\n"));

    const round3Id = doc.instructions[2].id;
    const movedUp = moveNodeByDirection(doc, null, round3Id, "up");
    expect(serializePattern(movedUp)).toBe(
      ["Round 1: MR 6 SC", "Round 2: 12 SC", "Round 3: 6 INC"].join("\n"),
    );

    const movedDown = moveNodeByDirection(movedUp, null, round3Id, "down");
    expect(serializePattern(movedDown)).toBe(
      ["Round 1: MR 6 SC", "Round 2: 6 INC", "Round 3: 12 SC"].join("\n"),
    );
  });

  it("automatically renumbers remaining rounds when deleting a round, but preserves numbers when deleting an inner block", () => {
    const doc = parseValid(["Round 1: MR 6 SC", "Round 2: 6 INC", "Round 3: 12 SC"].join("\n"));

    const round2Id = doc.instructions[1].id;
    const afterDeleteRound = removeNodeById(doc, round2Id);
    expect(serializePattern(afterDeleteRound)).toBe(
      ["Round 1: MR 6 SC", "Round 2: 12 SC"].join("\n"),
    );

    // Deleting a child block inside a round leaves custom round numbers untouched
    const customDoc = parseValid("Round 5: MR 6 SC\nRound 10: 6 INC");
    const firstRound = customDoc.instructions[0];
    if (firstRound.type !== "round") throw new Error("Expected round");
    const mrId = firstRound.children[0].id;
    const afterDeleteChild = removeNodeById(customDoc, mrId);
    expect(serializePattern(afterDeleteChild)).toBe("Round 5: 6 SC\nRound 10: 6 INC");
  });

  it("renumbers Round and Row sequences independently when mixed and on addRoundOrRow", () => {
    const doc = parseValid(
      ["Round 1: MR 6 SC", "Row 1: 10 SC", "Round 2: 6 INC", "Row 2: 10 SC"].join("\n"),
    );

    const round1Id = doc.instructions[0].id;
    const duplicated = duplicateRoundOrRow(doc, round1Id)!;
    expect(serializePattern(duplicated.document)).toBe(
      [
        "Round 1: MR 6 SC",
        "Round 2: MR 6 SC",
        "Row 1: 10 SC",
        "Round 3: 6 INC",
        "Row 2: 10 SC",
      ].join("\n"),
    );

    const added = addRoundOrRow(duplicated.document, "row");
    expect(added.document.instructions[added.document.instructions.length - 1]).toMatchObject({
      type: "row",
      number: 3,
    });

    const outOfOrder = parseValid("Round 4: MR 6 SC\nRound 9: 6 INC");
    expect(serializePattern(renumberDocumentContainers(outOfOrder))).toBe(
      "Round 1: MR 6 SC\nRound 2: 6 INC",
    );
  });

  it("moves a round to a target position and renumbers all rounds sequentially when changing its number", () => {
    const doc = parseValid(
      ["Round 1: MR 6 SC", "Round 2: 6 INC", "Round 3: (SC, INC) x6", "Round 4: 24 SC"].join("\n"),
    );

    // Move Round 4 -> position 2: Round 4 becomes Round 2, old Round 2 -> 3, old Round 3 -> 4
    const round4Id = doc.instructions[3].id;
    const movedBackward = moveContainerToPosition(doc, round4Id, 2);
    expect(serializePattern(movedBackward)).toBe(
      ["Round 1: MR 6 SC", "Round 2: 24 SC", "Round 3: 6 INC", "Round 4: (SC, INC) x6"].join("\n"),
    );

    // Move Round 1 -> position 4 (last): shifts old 2, 3, 4 up to 1, 2, 3
    const round1Id = movedBackward.instructions[0].id;
    const movedToEnd = moveContainerToPosition(movedBackward, round1Id, 4);
    expect(serializePattern(movedToEnd)).toBe(
      ["Round 1: 24 SC", "Round 2: 6 INC", "Round 3: (SC, INC) x6", "Round 4: MR 6 SC"].join("\n"),
    );

    // Mixed Round + Row moves only among same container type and renumbers cleanly
    const mixed = parseValid(
      ["Round 1: MR 6 SC", "Row 1: 10 SC", "Round 2: 6 INC", "Round 3: 12 SC"].join("\n"),
    );
    const mixedRound3Id = mixed.instructions[3].id;
    const movedMixed = moveContainerToPosition(mixed, mixedRound3Id, 1);
    expect(serializePattern(movedMixed)).toBe(
      ["Round 1: 12 SC", "Round 2: MR 6 SC", "Row 1: 10 SC", "Round 3: 6 INC"].join("\n"),
    );
  });
});
