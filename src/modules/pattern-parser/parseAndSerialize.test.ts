import { arePatternDocumentsSemanticallyEqual } from "../pattern-domain";
import { serializePattern } from "../pattern-serializer";
import { MAX_REPEAT_TIMES, parsePatternText } from "./parsePattern";

describe("pattern-parser and pattern-serializer", () => {
  const canonicalSample = [
    "Round 1: MR 6 SC (6)",
    "Round 2: INC x6 (12)",
    "Round 3: (SC, INC) x6 (18)",
    "Round 4: (2 SC, INC) x6 (24)",
    "Round 5: 24 SC (24)",
  ].join("\n");

  it("parses and round-trips the canonical MVP sample pattern identically (T-06)", () => {
    const parsed = parsePatternText(canonicalSample, "doc_sample");
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.document.instructions).toHaveLength(5);

    const serialized = serializePattern(parsed.document);
    expect(serialized).toBe(canonicalSample);

    const reparsed = parsePatternText(serialized, "doc_sample");
    expect(reparsed.ok).toBe(true);
    if (!reparsed.ok) return;

    expect(arePatternDocumentsSemanticallyEqual(parsed.document, reparsed.document)).toBe(true);
  });

  it("accepts and normalizes common input variants like R1:, 6sc, slst, and Row 1:", () => {
    const variantInput = [
      "# Head starter",
      "R1: mr 6sc (6)",
      "Rnd 2: inc x6 (12)",
      "Row 1: 3 ch, 2 hdc, dc, slst, dec (8)",
    ].join("\n");

    const parsed = parsePatternText(variantInput);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const normalized = serializePattern(parsed.document);
    expect(normalized).toBe(
      [
        "# Head starter",
        "Round 1: MR 6 SC (6)",
        "Round 2: INC x6 (12)",
        "Row 1: 3 CH, 2 HDC, DC, SL ST, DEC (8)",
      ].join("\n"),
    );

    const reparsed = parsePatternText(normalized);
    expect(reparsed.ok).toBe(true);
    if (!reparsed.ok) return;
    expect(arePatternDocumentsSemanticallyEqual(parsed.document, reparsed.document)).toBe(true);
  });

  it("handles empty or whitespace-only text as a valid empty pattern", () => {
    const parsed = parsePatternText("   \n\n  ");
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.instructions).toEqual([]);
    expect(serializePattern(parsed.document)).toBe("");
  });

  it("reports line and column diagnostics for unsupported tokens and syntax errors", () => {
    const invalidInput = [
      "Round 1: MR 6 SC (6)",
      "Round 2: (SC, FOOBAR) x6 (18)",
      "Round 3: (2 SC, INC",
      "Bad line without header",
    ].join("\n");

    const parsed = parsePatternText(invalidInput);
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;

    expect(parsed.diagnostics.length).toBeGreaterThanOrEqual(3);
    expect(parsed.diagnostics.some((d) => d.line === 2 && d.code === "UNSUPPORTED_TOKEN")).toBe(
      true,
    );
    expect(parsed.diagnostics.some((d) => d.line === 3 && d.code === "UNCLOSED_GROUP")).toBe(true);
    expect(parsed.diagnostics.some((d) => d.line === 4 && d.code === "INVALID_LINE_HEADER")).toBe(
      true,
    );
  });

  it("enforces safe limits for large repeat counts and deeply nested repeat groups", () => {
    const hugeRepeat = parsePatternText(`Round 1: INC x${MAX_REPEAT_TIMES + 1}`);
    expect(hugeRepeat.ok).toBe(false);
    if (!hugeRepeat.ok) {
      expect(hugeRepeat.diagnostics[0].code).toBe("INVALID_REPEAT_COUNT");
    }

    const deepNesting = parsePatternText("Round 1: ((((((SC) x2) x2) x2) x2) x2) x2");
    expect(deepNesting.ok).toBe(false);
    if (!deepNesting.ok) {
      expect(deepNesting.diagnostics.some((d) => d.code === "MAX_NESTING_EXCEEDED")).toBe(true);
    }
  });

  it("parses, normalizes, and round-trips optional per-round color tags", () => {
    const input = [
      "Round 1: MR 6 SC (6)",
      "R2 [color: #7B9E89]: inc x6 (12)",
      "Round 3 [#f3e8d2]: (SC, INC) x6 (18)",
    ].join("\n");

    const parsed = parsePatternText(input);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const normalized = serializePattern(parsed.document);
    expect(normalized).toBe(
      [
        "Round 1: MR 6 SC (6)",
        "Round 2 [#7b9e89]: INC x6 (12)",
        "Round 3 [#f3e8d2]: (SC, INC) x6 (18)",
      ].join("\n"),
    );

    const reparsed = parsePatternText(normalized);
    expect(reparsed.ok).toBe(true);
    if (reparsed.ok) {
      expect(arePatternDocumentsSemanticallyEqual(parsed.document, reparsed.document)).toBe(true);
    }
  });

  it("parses, normalizes, and round-trips per-puzzle-block colors inside rounds and repeats", () => {
    const input = [
      "Round 1 [#e6ccb2]: 6 SC [color: #FFFFFF], 6 SC (12)",
      "Round 2: (SC [#ffffff], INC [#7B9E89]) x3, (SC, INC) x3 [#c85a32] (18)",
      "Round 3: INC x6 [#4a6fa5] (12)",
    ].join("\n");

    const parsed = parsePatternText(input);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const normalized = serializePattern(parsed.document);
    expect(normalized).toBe(
      [
        "Round 1 [#e6ccb2]: 6 SC [#ffffff], 6 SC (12)",
        "Round 2: (SC [#ffffff], INC [#7b9e89]) x3, (SC, INC) x3 [#c85a32] (18)",
        "Round 3: INC x6 [#4a6fa5] (12)",
      ].join("\n"),
    );

    const reparsed = parsePatternText(normalized);
    expect(reparsed.ok).toBe(true);
    if (reparsed.ok) {
      expect(arePatternDocumentsSemanticallyEqual(parsed.document, reparsed.document)).toBe(true);
    }
  });

  it("parses, normalizes, and round-trips FLO/BLO modifiers at block, repeat, and round levels including shorthand", () => {
    const input = [
      "Round 1: MR 6 SC (6)",
      "Round 2: 6blo, blo 6, blo inc, flo dec (15)",
      "Round 3 [BLO] [#7B9E89]: 12 SC, 3 SC FLO (15)",
      "R4 FLO: BLO (SC, INC) x3, (2 SC, DEC) x3 [FLO] (18)",
      "Row 1 [BLO]: 4 FLO HDC, 2 BLO SL ST (4)",
    ].join("\n");

    const parsed = parsePatternText(input);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const normalized = serializePattern(parsed.document);
    expect(normalized).toBe(
      [
        "Round 1: MR 6 SC (6)",
        "Round 2: 6 BLO SC, 6 BLO SC, BLO INC, FLO DEC (15)",
        "Round 3 [BLO] [#7b9e89]: 12 SC, 3 FLO SC (15)",
        "Round 4 [FLO]: BLO (SC, INC) x3, FLO (2 SC, DEC) x3 (18)",
        "Row 1 [BLO]: 4 FLO HDC, 2 BLO SL ST (4)",
      ].join("\n"),
    );

    const reparsed = parsePatternText(normalized);
    expect(reparsed.ok).toBe(true);
    if (reparsed.ok) {
      expect(arePatternDocumentsSemanticallyEqual(parsed.document, reparsed.document)).toBe(true);
    }
  });

  it("rejects invalid or duplicate FLO/BLO loop modifiers explicitly", () => {
    const invalidTargets = [
      "Round 1: BLO MR 6 SC (6)",
      "Round 2: 6 BLO CH",
      "Round 3: BLO 6 SC FLO (6)",
    ].join("\n");

    const parsed = parsePatternText(invalidTargets);
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;

    expect(parsed.diagnostics.some((d) => d.line === 1 && d.code === "INVALID_LOOP_TARGET")).toBe(
      true,
    );
    expect(parsed.diagnostics.some((d) => d.line === 2 && d.code === "INVALID_LOOP_TARGET")).toBe(
      true,
    );
    expect(
      parsed.diagnostics.some((d) => d.line === 3 && d.code === "DUPLICATE_LOOP_MODIFIER"),
    ).toBe(true);
  });
});
