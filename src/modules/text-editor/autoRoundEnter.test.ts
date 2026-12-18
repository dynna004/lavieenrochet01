import { computeAutoRoundEnter, getNextRoundPrefix } from "./autoRoundEnter";

describe("autoRoundEnter", () => {
  it("increments Round, Row, and shorthand R headers with matching style", () => {
    expect(getNextRoundPrefix("Round 1: MR 6 SC")).toBe("Round 2: ");
    expect(getNextRoundPrefix("Round 10: 5 INC, 14 SC, 5 INC")).toBe("Round 11: ");
    expect(getNextRoundPrefix("R1: mr 6sc")).toBe("R2: ");
    expect(getNextRoundPrefix("Row 3: CH, 10 SC")).toBe("Row 4: ");
    expect(getNextRoundPrefix("  Round 4: 24 SC")).toBe("  Round 5: ");
  });

  it("handles color and loop annotations on Round headers without repeating the tag", () => {
    expect(getNextRoundPrefix("Round 5 [#7b9e89]: 24 SC")).toBe("Round 6: ");
    expect(getNextRoundPrefix("Round 2 [BLO]: 12 SC")).toBe("Round 3: ");
    expect(getNextRoundPrefix("Round 7 [#ff0000, FLO]: (2 SC, INC) x6")).toBe("Round 8: ");
  });

  it("returns null on empty round headers, comments, or non-header lines so users are never trapped", () => {
    expect(getNextRoundPrefix("Round 2: ")).toBeNull();
    expect(getNextRoundPrefix("Round 2:")).toBeNull();
    expect(getNextRoundPrefix("R3:   ")).toBeNull();
    expect(getNextRoundPrefix("# Note about head")).toBeNull();
    expect(getNextRoundPrefix("24 SC")).toBeNull();
    expect(getNextRoundPrefix("")).toBeNull();
    expect(getNextRoundPrefix("Round 999: 6 DEC")).toBeNull();
  });

  it("inserts the incremented round line and positions the cursor right after ': '", () => {
    const text = "Round 1: MR 6 SC";
    const result = computeAutoRoundEnter(text, text.length, text.length);

    expect(result).not.toBeNull();
    expect(result!.nextText).toBe("Round 1: MR 6 SC\nRound 2: ");
    expect(result!.nextCursorOffset).toBe("Round 1: MR 6 SC\nRound 2: ".length);
  });

  it("preserves subsequent lines when inserting a new round in the middle of a pattern", () => {
    const text = "Round 1: MR 6 SC\nRound 2: 6 INC\nRound 3: (SC, INC) x6";
    const cursorAtEndOfLine2 = "Round 1: MR 6 SC\nRound 2: 6 INC".length;
    const result = computeAutoRoundEnter(text, cursorAtEndOfLine2, cursorAtEndOfLine2);

    expect(result).not.toBeNull();
    expect(result!.nextText).toBe(
      "Round 1: MR 6 SC\nRound 2: 6 INC\nRound 3: \nRound 3: (SC, INC) x6",
    );
    expect(result!.nextCursorOffset).toBe("Round 1: MR 6 SC\nRound 2: 6 INC\nRound 3: ".length);
  });

  it("respects CRLF line endings when present", () => {
    const text = "Round 1: MR 6 SC\r\nRound 2: 6 INC";
    const result = computeAutoRoundEnter(text, text.length, text.length);

    expect(result).not.toBeNull();
    expect(result!.nextText).toBe("Round 1: MR 6 SC\r\nRound 2: 6 INC\r\nRound 3: ");
  });
});
