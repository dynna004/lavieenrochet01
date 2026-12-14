import { parsePatternText } from "../pattern-parser";
import { generateGeometryFromPattern } from "./patternToGeometry";
import { generateStitchInstances, sliceLathePointsByRounds } from "./stitchInstances";

describe("stitchInstances (Revisi 2 — 3D Yarn Stitch Placement)", () => {
  it("generates one 3D stitch instance per stitch across all rounds and respects maxVisibleRounds", () => {
    const parsed = parsePatternText(
      [
        "Round 1: MR 6 SC (6)",
        "Round 2: INC x6 (12)",
        "Round 3: (SC, INC) x6 (18)",
        "Round 4: 18 SC (18)",
      ].join("\n"),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const geom = generateGeometryFromPattern(parsed.document);
    const allStitches = generateStitchInstances(geom);
    // 6 + 12 + 18 + 18 = 54 individual 3D stitches
    expect(allStitches).toHaveLength(54);

    // Every stitch sits on a finite 3D coordinate with valid scale
    for (const inst of allStitches) {
      expect(inst.position.every(Number.isFinite)).toBe(true);
      expect(inst.scale.every((s) => Number.isFinite(s) && s > 0)).toBe(true);
    }

    // Round growth limit (first 2 rounds -> 6 + 12 = 18 stitches)
    const partialStitches = generateStitchInstances(geom, 2);
    expect(partialStitches).toHaveLength(18);
    expect(partialStitches.every((inst) => inst.roundIndex < 2)).toBe(true);

    // Slicing lathe points preserves bottom cap and limits ring count
    const slicedPoints = sliceLathePointsByRounds(geom, 2);
    expect(slicedPoints[0][0]).toBe(0);
    expect(slicedPoints.length).toBeLessThan(geom.lathePoints.length);
  });
});

