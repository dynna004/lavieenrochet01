import {
  applyTotalsToPatternText,
  computeLineStitchTotals,
  hasMissingOrMismatchedTotals,
} from "./lineStitchTotals";

describe("lineStitchTotals (per-round totals in Text Editor)", () => {
  it("computes live stitch totals per line including repeats, colorwork, comments, and blank lines", () => {
    const text = [
      "# Head pattern",
      "Round 1: MR 6 SC",
      "",
      "Round 2: 6 INC",
      "Round 3: (SC, INC) x6 (18)",
      "Round 4: (2 SC, INC) x6 (20)",
      "Round 5: 14 SC, 5 SC [#f7f7f7], 5 SC",
      "Round 6: ",
    ].join("\n");

    const totals = computeLineStitchTotals(text);
    expect(totals).toEqual([
      {
        lineNumber: 2,
        endColumn: 17,
        calculatedCount: 6,
        declaredCount: undefined,
        status: "missing",
        hasTrailingSpace: false,
      },
      {
        lineNumber: 4,
        endColumn: 15,
        calculatedCount: 12,
        declaredCount: undefined,
        status: "missing",
        hasTrailingSpace: false,
      },
      {
        lineNumber: 5,
        endColumn: 27,
        calculatedCount: 18,
        declaredCount: 18,
        status: "match",
        hasTrailingSpace: false,
      },
      {
        lineNumber: 6,
        endColumn: 29,
        calculatedCount: 24,
        declaredCount: 20,
        status: "mismatch",
        hasTrailingSpace: false,
      },
      {
        lineNumber: 7,
        endColumn: 37,
        calculatedCount: 24,
        declaredCount: undefined,
        status: "missing",
        hasTrailingSpace: false,
      },
    ]);

    expect(hasMissingOrMismatchedTotals(totals)).toBe(true);
  });

  it("applies calculated totals (n) to missing and mismatched lines while preserving comments, blank lines, and invalid drafts", () => {
    const text = [
      "# Chick body",
      "Round 1: MR 6 SC",
      "Round 2: 6 INC",
      "Round 3: (SC, INC) x6 (18)",
      "Round 4: (2 SC, INC) x6 (20)",
      "Round 5: (3 SC, UNKNOWN",
      "Row 1: 10 CH, 10 SC",
      "Round 6: 8 CH",
    ].join("\n");

    const updated = applyTotalsToPatternText(text);
    expect(updated).toBe(
      [
        "# Chick body",
        "Round 1: MR 6 SC (6)",
        "Round 2: 6 INC (12)",
        "Round 3: (SC, INC) x6 (18)",
        "Round 4: (2 SC, INC) x6 (24)",
        "Round 5: (3 SC, UNKNOWN",
        "Row 1: 10 CH, 10 SC (10)",
        "Round 6: 8 CH",
      ].join("\n"),
    );

    const updatedTotals = computeLineStitchTotals(updated);
    expect(hasMissingOrMismatchedTotals(updatedTotals)).toBe(false);
  });
});
