import { arePatternDocumentsSemanticallyEqual } from "../pattern-domain";
import { typeScriptPatternEngine } from "./engine";
import { PATTERN_FIXTURES } from "./fixtures";

describe("TypeScript Pattern Engine & Validation Fixtures (T-06, T-07)", () => {
  for (const fixture of PATTERN_FIXTURES) {
    it(`[${fixture.id}] ${fixture.title}`, () => {
      const parsed = typeScriptPatternEngine.parse(fixture.input, `doc_${fixture.id}`);
      expect(parsed.ok).toBe(fixture.expectParseOk);

      if (!parsed.ok) {
        if (fixture.expectedErrorCodes) {
          const actualCodes = parsed.diagnostics
            .filter((d) => d.severity === "error")
            .map((d) => d.code);
          for (const expectedCode of fixture.expectedErrorCodes) {
            expect(actualCodes).toContain(expectedCode);
          }
        }
        return;
      }

      const serialized = typeScriptPatternEngine.serialize(parsed.document);
      if (fixture.expectedCanonicalText !== undefined) {
        expect(serialized).toBe(fixture.expectedCanonicalText);
      }

      // Verify round-trip semantic equivalence for every valid-syntax fixture
      const reparsed = typeScriptPatternEngine.parse(serialized, parsed.document.id);
      expect(reparsed.ok).toBe(true);
      if (reparsed.ok) {
        expect(arePatternDocumentsSemanticallyEqual(parsed.document, reparsed.document)).toBe(true);
      }

      const validation = typeScriptPatternEngine.validate(parsed.document);

      if (fixture.expectedRoundCounts !== undefined) {
        expect(validation.rounds.map((r) => r.calculatedCount)).toEqual(
          fixture.expectedRoundCounts,
        );
      }

      if (fixture.expectedValid !== undefined) {
        expect(validation.valid).toBe(fixture.expectedValid);
      }

      if (fixture.expectedErrorCodes !== undefined) {
        const errorCodes = validation.diagnostics
          .filter((d) => d.severity === "error")
          .map((d) => d.code);
        for (const expectedCode of fixture.expectedErrorCodes) {
          expect(errorCodes).toContain(expectedCode);
        }
        if (fixture.expectedErrorCodes.length === 0) {
          expect(errorCodes).toEqual([]);
        }
      }

      if (fixture.expectedWarningCodes !== undefined) {
        const warningCodes = validation.diagnostics
          .filter((d) => d.severity === "warning")
          .map((d) => d.code);
        for (const expectedCode of fixture.expectedWarningCodes) {
          expect(warningCodes).toContain(expectedCode);
        }
        if (fixture.expectedWarningCodes.length === 0) {
          expect(warningCodes).toEqual([]);
        }
      }
    });
  }

  it("tracks inputCount, consumedStitches, producedStitches, and totalStitchesWorked accurately", () => {
    const parsed = typeScriptPatternEngine.parse(
      ["Round 1: MR 6 SC (6)", "Round 2: INC x6 (12)", "Round 3: (SC, DEC) x4 (8)"].join("\n"),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const result = typeScriptPatternEngine.validate(parsed.document);
    expect(result.valid).toBe(true);
    expect(result.finalStitchCount).toBe(8);
    expect(result.totalStitchesWorked).toBe(26);

    expect(result.rounds[0]).toMatchObject({
      inputCount: null,
      consumedStitches: 0,
      producedStitches: 6,
      calculatedCount: 6,
      declaredCount: 6,
    });
    expect(result.rounds[1]).toMatchObject({
      inputCount: 6,
      consumedStitches: 6,
      producedStitches: 12,
      calculatedCount: 12,
      declaredCount: 12,
    });
    expect(result.rounds[2]).toMatchObject({
      inputCount: 12,
      consumedStitches: 12,
      producedStitches: 8,
      calculatedCount: 8,
      declaredCount: 8,
    });
  });

  it("warns on non-sequential round numbers and mixed Round/Row documents without crashing", () => {
    const parsed = typeScriptPatternEngine.parse(
      ["Round 1: MR 6 SC (6)", "Round 3: 6 SC (6)", "Row 1: 6 SC (6)"].join("\n"),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const result = typeScriptPatternEngine.validate(parsed.document);
    expect(result.valid).toBe(true);
    const warningCodes = result.diagnostics
      .filter((d) => d.severity === "warning")
      .map((d) => d.code);
    expect(warningCodes).toContain("NON_SEQUENTIAL_NUMBER");
    expect(warningCodes).toContain("MIXED_ROUND_AND_ROW");
  });

  it("warns when FLO/BLO is used directly inside a Magic Ring round without breaking stitch counts", () => {
    const parsed = typeScriptPatternEngine.parse(
      ["Round 1: MR 6 BLO (6)", "Round 2 [BLO]: INC x6 (12)", "Round 3: 12 FLO (12)"].join("\n"),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const result = typeScriptPatternEngine.validate(parsed.document);
    expect(result.valid).toBe(true);
    expect(result.rounds.map((r) => r.calculatedCount)).toEqual([6, 12, 12]);
    expect(result.rounds[0].diagnostics.some((d) => d.code === "LOOP_IN_MAGIC_RING")).toBe(true);
    expect(result.rounds[1].diagnostics).toEqual([]);
    expect(result.rounds[2].diagnostics).toEqual([]);
  });
});
