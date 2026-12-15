import { parsePatternText } from "../pattern-parser";
import { generateGeometryFromPattern } from "./patternToGeometry";
import { generateStitchInstances, sliceLathePointsByRounds } from "./stitchInstances";

describe("stitchInstances (3D Yarn Stitch Topology & Open-Bowl Curvature)", () => {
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

    for (const inst of allStitches) {
      expect(inst.position.every(Number.isFinite)).toBe(true);
      expect(inst.scale.every((s) => Number.isFinite(s) && s > 0)).toBe(true);
    }

    // Round growth limit (first 2 rounds -> 6 + 12 = 18 stitches)
    const partialStitches = generateStitchInstances(geom, 2);
    expect(partialStitches).toHaveLength(18);
    expect(partialStitches.every((inst) => inst.roundIndex < 2)).toBe(true);

    const slicedPoints = sliceLathePointsByRounds(geom, 2);
    expect(slicedPoints[0][0]).toBe(0);
    expect(slicedPoints.length).toBeLessThan(geom.lathePoints.length);
  });

  it("opens SC -> INC outward like a bowl (positive tiltX, open top) with 1-to-2 INC V-fanning", () => {
    const bowlParsed = parsePatternText(
      ["Round 1: MR 6 SC (6)", "Round 2: INC x6 (12)", "Round 3: (SC, INC) x6 (18)"].join("\n"),
    );
    expect(bowlParsed.ok).toBe(true);
    if (!bowlParsed.ok) return;

    const bowlGeom = generateGeometryFromPattern(bowlParsed.document);
    // Open bowl: bottom closes at radius 0 (MR), top stays OPEN (last lathe point radius > 0)
    expect(bowlGeom.lathePoints[0][0]).toBe(0);
    expect(bowlGeom.lathePoints[bowlGeom.lathePoints.length - 1][0]).toBeGreaterThan(0.4);

    const stitches = generateStitchInstances(bowlGeom);
    const round2Stitches = stitches.filter((s) => s.roundIndex === 1);
    expect(round2Stitches).toHaveLength(12);

    // Widening rounds tilt OUTWARD (positive tiltX) to form an open bowl
    expect(round2Stitches.every((s) => s.tiltX > 0)).toBe(true);

    // Every INC emits 2 child stitches sharing 1 parentIndex and fanning left (+fanZ) & right (-fanZ)
    for (let pair = 0; pair < 6; pair += 1) {
      const left = round2Stitches[pair * 2];
      const right = round2Stitches[pair * 2 + 1];
      expect(left.opKind).toBe("increase");
      expect(right.opKind).toBe("increase");
      expect(left.parentIndex).toBe(pair);
      expect(right.parentIndex).toBe(pair);
      expect(left.fanZ).toBeGreaterThan(0);
      expect(right.fanZ).toBeLessThan(0);
    }
  });

  it("curves DEC rounds inward (negative tiltX) and maps 2 parent stitches into 1 DEC stitch", () => {
    const domeParsed = parsePatternText(["Round 1: 12 SC (12)", "Round 2: DEC x6 (6)"].join("\n"));
    expect(domeParsed.ok).toBe(true);
    if (!domeParsed.ok) return;

    const domeGeom = generateGeometryFromPattern(domeParsed.document);
    const stitches = generateStitchInstances(domeGeom);
    const round2 = stitches.filter((s) => s.roundIndex === 1);

    expect(round2).toHaveLength(6);
    // Decreasing rounds tilt INWARD (negative tiltX)
    expect(round2.every((s) => s.tiltX < 0)).toBe(true);
    expect(round2.map((s) => s.parentIndex)).toEqual([0, 2, 4, 6, 8, 10]);
    expect(round2.every((s) => s.opKind === "decrease")).toBe(true);
  });

  it("propagates per-round custom colors into rings and 3D stitch instances for stripes", () => {
    const striped = parsePatternText(
      [
        "Round 1: MR 6 SC (6)",
        "Round 2 [#7b9e89]: INC x6 (12)",
        "Round 3 [#f3e8d2]: 12 SC (12)",
      ].join("\n"),
    );
    expect(striped.ok).toBe(true);
    if (!striped.ok) return;

    const geom = generateGeometryFromPattern(striped.document);
    expect(geom.rings[0].color).toBeUndefined();
    expect(geom.rings[1].color).toBe("#7b9e89");
    expect(geom.rings[2].color).toBe("#f3e8d2");

    const stitches = generateStitchInstances(geom);
    expect(stitches.filter((s) => s.roundIndex === 1).every((s) => s.color === "#7b9e89")).toBe(
      true,
    );
    expect(stitches.filter((s) => s.roundIndex === 2).every((s) => s.color === "#f3e8d2")).toBe(
      true,
    );
  });

  it("scales 3D stitch instances by stitch kind across alternating SC/HDC/DC rounds and mixed rounds", () => {
    const alternating = parsePatternText(
      [
        "Round 1: 18 SC (18)",
        "Round 2: 18 HDC (18)",
        "Round 3: 18 DC (18)",
        "Round 4: 6 SC, 6 HDC, 6 DC (18)",
      ].join("\n"),
    );
    expect(alternating.ok).toBe(true);
    if (!alternating.ok) return;

    const geom = generateGeometryFromPattern(alternating.document);
    const stitches = generateStitchInstances(geom);

    const r1Sc = stitches.find((s) => s.roundIndex === 0)!;
    const r2Hdc = stitches.find((s) => s.roundIndex === 1)!;
    const r3Dc = stitches.find((s) => s.roundIndex === 2)!;

    expect(r1Sc.stitchKind).toBe("SC");
    expect(r2Hdc.stitchKind).toBe("HDC");
    expect(r3Dc.stitchKind).toBe("DC");

    // Visual height scales match SC (1.0x) : HDC (1.5x) : DC (2.0x)
    expect(r2Hdc.scale[1] / r1Sc.scale[1]).toBeCloseTo(1.5, 2);
    expect(r3Dc.scale[1] / r1Sc.scale[1]).toBeCloseTo(2.0, 2);

    // Within Round 4 (mixed SC + HDC + DC), taller stitches scale higher and sit higher along Y
    const r4 = stitches.filter((s) => s.roundIndex === 3);
    const mixedSc = r4.find((s) => s.stitchKind === "SC")!;
    const mixedHdc = r4.find((s) => s.stitchKind === "HDC")!;
    const mixedDc = r4.find((s) => s.stitchKind === "DC")!;

    expect(mixedHdc.scale[1] / mixedSc.scale[1]).toBeCloseTo(1.5, 2);
    expect(mixedDc.scale[1] / mixedSc.scale[1]).toBeCloseTo(2.0, 2);
    expect(mixedDc.position[1]).toBeGreaterThan(mixedHdc.position[1]);
    expect(mixedHdc.position[1]).toBeGreaterThan(mixedSc.position[1]);
  });
});
