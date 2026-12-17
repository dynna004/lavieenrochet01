/**
 * Koleksi test fixtures terstandar sesuai docs/08-TESTING-PLAN.md Bagian 3.
 * Dipakai oleh unit test TypeScript Engine (Phase 4) dan kelak dipakai ulang
 * untuk equivalence tests Rust/WASM vs TypeScript (Phase 7).
 */
export interface PatternFixture {
  id: string;
  title: string;
  input: string;
  expectParseOk: boolean;
  expectedCanonicalText?: string;
  /** Jumlah stitch terhitung (`calculatedCount`) yang diharapkan per Round/Row. */
  expectedRoundCounts?: number[];
  expectedValid?: boolean;
  expectedErrorCodes?: string[];
  expectedWarningCodes?: string[];
}

export const PATTERN_FIXTURES: PatternFixture[] = [
  {
    id: "valid-single-round",
    title: "Simple valid single-round magic ring pattern",
    input: "Round 1: MR 6 SC (6)",
    expectParseOk: true,
    expectedCanonicalText: "Round 1: MR 6 SC (6)",
    expectedRoundCounts: [6],
    expectedValid: true,
    expectedErrorCodes: [],
    expectedWarningCodes: [],
  },
  {
    id: "valid-sphere-increase-decrease",
    title: "Classic sphere with increases, even round, repeat groups, and decreases",
    input: [
      "Round 1: MR 6 SC (6)",
      "Round 2: INC x6 (12)",
      "Round 3: (SC, INC) x6 (18)",
      "Round 4: (2 SC, INC) x6 (24)",
      "Round 5: 24 SC (24)",
      "Round 6: (2 SC, DEC) x6 (18)",
      "Round 7: (SC, DEC) x6 (12)",
      "Round 8: DEC x6 (6)",
    ].join("\n"),
    expectParseOk: true,
    expectedCanonicalText: [
      "Round 1: MR 6 SC (6)",
      "Round 2: INC x6 (12)",
      "Round 3: (SC, INC) x6 (18)",
      "Round 4: (2 SC, INC) x6 (24)",
      "Round 5: 24 SC (24)",
      "Round 6: (2 SC, DEC) x6 (18)",
      "Round 7: (SC, DEC) x6 (12)",
      "Round 8: DEC x6 (6)",
    ].join("\n"),
    expectedRoundCounts: [6, 12, 18, 24, 24, 18, 12, 6],
    expectedValid: true,
    expectedErrorCodes: [],
    expectedWarningCodes: [],
  },
  {
    id: "valid-variant-normalization",
    title: "Accepted variants (R1:, 6sc, Rnd) normalize cleanly and pass validation",
    input: ["R1: mr 6sc (6)", "Rnd 2: inc x6 (12)", "R3: (sc, inc) x6 (18)"].join("\n"),
    expectParseOk: true,
    expectedCanonicalText: [
      "Round 1: MR 6 SC (6)",
      "Round 2: INC x6 (12)",
      "Round 3: (SC, INC) x6 (18)",
    ].join("\n"),
    expectedRoundCounts: [6, 12, 18],
    expectedValid: true,
    expectedErrorCodes: [],
    expectedWarningCodes: [],
  },
  {
    id: "valid-row-and-chain-warning",
    title: "Flat rows with structural CH emit informational warning without failing validation",
    input: ["Row 1: 10 CH, 10 SC (10)", "Row 2: CH, 10 SC (10)"].join("\n"),
    expectParseOk: true,
    expectedCanonicalText: ["Row 1: 10 CH, 10 SC (10)", "Row 2: CH, 10 SC (10)"].join("\n"),
    expectedRoundCounts: [10, 10],
    expectedValid: true,
    expectedErrorCodes: [],
    expectedWarningCodes: ["CH_NOT_COUNTED"],
  },
  {
    id: "valid-joined-round-sl-st",
    title: "Closing SL ST at end of round does not add to stitch count and emits no warning",
    input: ["Round 1: MR 6 SC, SL ST (6)", "Round 2: INC x6, SL ST (12)"].join("\n"),
    expectParseOk: true,
    expectedCanonicalText: ["Round 1: MR 6 SC, SL ST (6)", "Round 2: INC x6, SL ST (12)"].join(
      "\n",
    ),
    expectedRoundCounts: [6, 12],
    expectedValid: true,
    expectedErrorCodes: [],
    expectedWarningCodes: [],
  },
  {
    id: "warning-sl-st-special-context",
    title: "Multiple SL ST or mid-round SL ST emits warning",
    input: ["Round 1: MR 6 SC (6)", "Round 2: 2 SL ST, 6 SC (6)"].join("\n"),
    expectParseOk: true,
    expectedRoundCounts: [6, 6],
    expectedValid: true,
    expectedErrorCodes: [],
    expectedWarningCodes: ["SL_ST_SPECIAL_CONTEXT"],
  },
  {
    id: "invalid-declared-stitch-count",
    title: "Incorrect declared stitch count triggers error (T-07)",
    input: ["Round 1: MR 6 SC (6)", "Round 2: INC x6 (10)"].join("\n"),
    expectParseOk: true,
    expectedRoundCounts: [6, 12],
    expectedValid: false,
    expectedErrorCodes: ["DECLARED_COUNT_MISMATCH"],
  },
  {
    id: "invalid-consumed-stitch-mismatch",
    title: "Consuming more stitches than previous round produced triggers error (T-07)",
    input: ["Round 1: MR 6 SC (6)", "Round 2: INC x8 (16)"].join("\n"),
    expectParseOk: true,
    expectedRoundCounts: [6, 16],
    expectedValid: false,
    expectedErrorCodes: ["CONSUMED_STITCH_MISMATCH"],
  },
  {
    id: "invalid-dec-in-magic-ring",
    title: "Decrease directly inside Magic Ring triggers error",
    input: "Round 1: MR 3 DEC (3)",
    expectParseOk: true,
    expectedValid: false,
    expectedErrorCodes: ["DEC_IN_MAGIC_RING"],
  },
  {
    id: "parse-error-invalid-syntax",
    title: "Unclosed parenthesis fails parsing with syntax diagnostic",
    input: "Round 1: (SC, INC x6 (18)",
    expectParseOk: false,
    expectedErrorCodes: ["UNCLOSED_GROUP"],
  },
  {
    id: "parse-error-missing-parameter",
    title: "Repeat group missing xN multiplier fails parsing",
    input: "Round 1: (SC, INC)",
    expectParseOk: false,
    expectedErrorCodes: ["MISSING_REPEAT_MULTIPLIER"],
  },
  {
    id: "parse-error-unsupported-notation",
    title: "Unsupported crochet token (FPDC) fails parsing explicitly without guessing",
    input: "Round 1: 6 FPDC (6)",
    expectParseOk: false,
    expectedErrorCodes: ["UNSUPPORTED_TOKEN"],
  },
  {
    id: "valid-flo-blo-modifiers",
    title: "Valid FLO/BLO modifiers at block, repeat, and round levels including shorthand 6 BLO",
    input: [
      "Round 1: MR 6 SC (6)",
      "Round 2: BLO INC x6 (12)",
      "Round 3 [BLO]: 6 BLO, 6 FLO SC (12)",
      "Round 4: FLO (SC, INC) x6 (18)",
    ].join("\n"),
    expectParseOk: true,
    expectedCanonicalText: [
      "Round 1: MR 6 SC (6)",
      "Round 2: BLO INC x6 (12)",
      "Round 3 [BLO]: 6 BLO SC, 6 FLO SC (12)",
      "Round 4: FLO (SC, INC) x6 (18)",
    ].join("\n"),
    expectedRoundCounts: [6, 12, 12, 18],
    expectedValid: true,
    expectedErrorCodes: [],
    expectedWarningCodes: [],
  },
  {
    id: "parse-error-invalid-loop-target",
    title: "Applying FLO/BLO to Magic Ring or Chain fails parsing explicitly",
    input: "Round 1: BLO MR 6 SC (6)",
    expectParseOk: false,
    expectedErrorCodes: ["INVALID_LOOP_TARGET"],
  },
];
