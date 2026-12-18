import { parsePatternText } from "../pattern-parser";
import { generateGeometryFromPattern } from "./patternToGeometry";
import {
  generateExposedLoopInstances,
  generateStitchInstances,
  sliceLathePointsByRounds,
} from "./stitchInstances";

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

  it("tilts stitches more outward on the clustered INC side than on the opposite SC side", () => {
    const asymmetric = parsePatternText(
      ["Round 1: 30 SC (30)", "Round 2: 4 INC, 26 SC (34)"].join("\n"),
    );
    expect(asymmetric.ok).toBe(true);
    if (!asymmetric.ok) return;

    const geom = generateGeometryFromPattern(asymmetric.document);
    const stitches = generateStitchInstances(geom);
    const round2 = stitches.filter((s) => s.roundIndex === 1);

    // First stitches are the 4 INC cluster (~angle 0..75 deg); opposite stitches sit around index ~20..24 (~angle 215 deg)
    const incStitches = round2.filter((s) => s.opKind === "increase");
    const oppositeScStitches = round2.slice(19, 25);

    const avgIncTilt = incStitches.reduce((sum, s) => sum + s.tiltX, 0) / incStitches.length;
    const avgOppTilt =
      oppositeScStitches.reduce((sum, s) => sum + s.tiltX, 0) / oppositeScStitches.length;

    expect(avgIncTilt).toBeGreaterThan(avgOppTilt + 0.15);
  });

  it("prevents angular gaps when DEC precedes INC in the same round and stretches steep DEC stitches to bridge slopes", () => {
    // Regression 1: DEC before INC in the same round must never cause INC to jump out of slot
    const mixedDecInc = parsePatternText(
      ["Round 1: 18 SC (18)", "Round 2: 3 DEC, 3 SC, 3 INC, 6 SC (18)"].join("\n"),
    );
    expect(mixedDecInc.ok).toBe(true);
    if (!mixedDecInc.ok) return;

    const mixedGeom = generateGeometryFromPattern(mixedDecInc.document);
    const r2Stitches = generateStitchInstances(mixedGeom).filter((s) => s.roundIndex === 1);
    const [cx, cz] = mixedGeom.rings[1].centerOffset ?? [0, 0];

    const angles = r2Stitches
      .map((s) => {
        const a = Math.atan2(s.position[2] - cz, s.position[0] - cx);
        return a < 0 ? a + Math.PI * 2 : a;
      })
      .sort((a, b) => a - b);

    const nominalStep = (Math.PI * 2) / angles.length;
    let maxAngularGap = 0;
    for (let i = 0; i < angles.length; i += 1) {
      const nextAngle = i === angles.length - 1 ? angles[0] + Math.PI * 2 : angles[i + 1];
      maxAngularGap = Math.max(maxAngularGap, nextAngle - angles[i]);
    }
    expect(maxAngularGap).toBeLessThan(nominalStep * 1.55);

    // Regression 2: Clustered DEC stretches taller & wider than opposite SC to bridge the steeper inward slope
    const clusteredDec = parsePatternText(
      ["Round 1: 30 SC (30)", "Round 2: 6 DEC, 18 SC (24)"].join("\n"),
    );
    expect(clusteredDec.ok).toBe(true);
    if (!clusteredDec.ok) return;

    const decGeom = generateGeometryFromPattern(clusteredDec.document);
    const decRound = generateStitchInstances(decGeom).filter((s) => s.roundIndex === 1);
    const decStitches = decRound.filter((s) => s.opKind === "decrease");
    const oppositeSc = decRound.slice(13, 19);

    const avgDecHeight = decStitches.reduce((sum, s) => sum + s.scale[1], 0) / decStitches.length;
    const avgOppHeight = oppositeSc.reduce((sum, s) => sum + s.scale[1], 0) / oppositeSc.length;
    const avgDecWidth = decStitches.reduce((sum, s) => sum + s.scale[0], 0) / decStitches.length;
    const avgOppWidth = oppositeSc.reduce((sum, s) => sum + s.scale[0], 0) / oppositeSc.length;

    expect(avgDecHeight).toBeGreaterThan(avgOppHeight * 1.1);
    expect(avgDecWidth).toBeGreaterThan(avgOppWidth * 1.2);
  });

  it("places standalone CH linearly along X, elongates oval-foundation rounds, and emits in-round CH bridges", () => {
    // 1. Standalone 8 CH cord -> 8 linear chain instances along X
    const cordParsed = parsePatternText("Round 1: 8 CH");
    expect(cordParsed.ok).toBe(true);
    if (!cordParsed.ok) return;
    const cordStitches = generateStitchInstances(generateGeometryFromPattern(cordParsed.document));
    expect(cordStitches).toHaveLength(8);
    expect(cordStitches.every((s) => s.opKind === "chain")).toBe(true);
    expect(cordStitches[7].position[0]).toBeGreaterThan(cordStitches[0].position[0] + 0.5);

    // 2. Foundation chain oval -> working stitches span wider along X than Z
    const ovalParsed = parsePatternText("Round 1: 6 CH\nRound 2: 12 SC (12)");
    expect(ovalParsed.ok).toBe(true);
    if (!ovalParsed.ok) return;
    const ovalStitches = generateStitchInstances(generateGeometryFromPattern(ovalParsed.document));
    const workingStitches = ovalStitches.filter((s) => s.roundIndex === 1);
    const maxAbsX = Math.max(...workingStitches.map((s) => Math.abs(s.position[0])));
    const maxAbsZ = Math.max(...workingStitches.map((s) => Math.abs(s.position[2])));
    expect(maxAbsX).toBeGreaterThan(maxAbsZ * 1.8);

    // 3. In-round chain space (`4 SC, 3 CH, 8 SC`) emits 3 horizontal chain bridge instances
    const bridgeParsed = parsePatternText("Round 1: 12 SC (12)\nRound 2: 4 SC, 3 CH, 8 SC");
    expect(bridgeParsed.ok).toBe(true);
    if (!bridgeParsed.ok) return;
    const bridgeStitches = generateStitchInstances(
      generateGeometryFromPattern(bridgeParsed.document),
    ).filter((s) => s.roundIndex === 1);
    const chainBridge = bridgeStitches.filter((s) => s.opKind === "chain");
    expect(chainBridge).toHaveLength(3);
    expect(chainBridge.every((s) => Math.abs(s.fanZ) > 1.2)).toBe(true);
  });

  it("places flat Row stitches linearly along X with alternating row turns, foundation CH, and in-row CH spaces", () => {
    const flatParsed = parsePatternText(
      ["Row 1: 8 CH, 8 SC (8)", "Row 2: CH, 3 SC, 2 CH, 3 SC", "Row 3: CH, 6 DC (6)"].join("\n"),
    );
    expect(flatParsed.ok).toBe(true);
    if (!flatParsed.ok) return;

    const flatGeom = generateGeometryFromPattern(flatParsed.document);
    expect(flatGeom.shapeClassification).toBe("flat-sheet");

    const stitches = generateStitchInstances(flatGeom);
    // All flat-row stitches sit cleanly on the Z = 0 plane
    expect(stitches.every((s) => s.position[2] === 0)).toBe(true);

    // Ring 0 = 8 foundation CH links
    const foundation = stitches.filter((s) => s.roundIndex === 0);
    expect(foundation).toHaveLength(8);
    expect(foundation.every((s) => s.opKind === "chain")).toBe(true);

    // Ring 1 = Row 1 (even -> left-to-right, rotationY = 0)
    const row1 = stitches.filter((s) => s.roundIndex === 1);
    expect(row1).toHaveLength(8);
    expect(row1[0].rotationY).toBe(0);
    expect(row1[7].position[0]).toBeGreaterThan(row1[0].position[0]);

    // Ring 2 = Row 2 (odd -> right-to-left, rotationY ≈ PI, contains 2 CH bridge stitches)
    const row2 = stitches.filter((s) => s.roundIndex === 2);
    expect(row2).toHaveLength(8);
    expect(row2[0].rotationY).toBeCloseTo(Math.PI, 2);
    expect(row2[7].position[0]).toBeLessThan(row2[0].position[0]);
    expect(row2.filter((s) => s.opKind === "chain")).toHaveLength(2);

    // Ring 3 = Row 3 (6 DC -> ~2x taller than Row 1 SC)
    const row3 = stitches.filter((s) => s.roundIndex === 3);
    expect(row3).toHaveLength(6);
    expect(row3[0].stitchKind).toBe("DC");
    expect(row3[0].scale[1] / row1[0].scale[1]).toBeCloseTo(2.0, 2);
  });

  it("propagates per-puzzle-block and repeat-level colors within a single round (mid-round colorwork)", () => {
    const colorwork = parsePatternText(
      [
        "Round 1 [#d97757]: 4 SC [#ffffff], 8 SC (12)",
        "Round 2 [#d97757]: (SC [#112233], INC) x2 [#7b9e89], 6 SC (12)",
      ].join("\n"),
    );
    expect(colorwork.ok).toBe(true);
    if (!colorwork.ok) return;

    const geom = generateGeometryFromPattern(colorwork.document);
    const stitches = generateStitchInstances(geom);

    // Round 1: first 4 stitches override to #ffffff, remaining 8 inherit round color #d97757
    const r1 = stitches.filter((s) => s.roundIndex === 0);
    expect(r1).toHaveLength(12);
    expect(r1.slice(0, 4).every((s) => s.color === "#ffffff")).toBe(true);
    expect(r1.slice(4).every((s) => s.color === "#d97757")).toBe(true);

    // Round 2: (SC [#112233], INC) x2 [#7b9e89] -> [SC=#112233, INC(x2)=#7b9e89] repeated twice, then 6 SC=#d97757
    const r2 = stitches.filter((s) => s.roundIndex === 1);
    expect(r2).toHaveLength(12);
    expect(r2[0].color).toBe("#112233");
    expect(r2[1].color).toBe("#7b9e89");
    expect(r2[2].color).toBe("#7b9e89");
    expect(r2[3].color).toBe("#112233");
    expect(r2[4].color).toBe("#7b9e89");
    expect(r2[5].color).toBe("#7b9e89");
    expect(r2.slice(6).every((s) => s.color === "#d97757")).toBe(true);
  });

  it("propagates FLO/BLO modifiers into 3D ring crease/flare, stitch loop offsets, and exposed loop ridges", () => {
    const parsed = parsePatternText(
      [
        "Round 1 [#d97757]: MR 6 SC (6)",
        "Round 2 [#d97757]: INC x6 (12)",
        "Round 3 [BLO] [#7b9e89]: 12 SC (12)",
        "Round 4 [#7b9e89]: 12 FLO (12)",
      ].join("\n"),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const geom = generateGeometryFromPattern(parsed.document);
    expect(geom.rings[2].dominantLoop).toBe("BLO");
    expect(geom.rings[3].dominantLoop).toBe("FLO");
    // BLO steps slightly inward while FLO flares outward relative to the BLO wall
    expect(geom.rings[3].radius).toBeGreaterThan(geom.rings[2].radius);

    const stitches = generateStitchInstances(geom);
    const r3Stitches = stitches.filter((s) => s.roundIndex === 2);
    const r4Stitches = stitches.filter((s) => s.roundIndex === 3);
    expect(r3Stitches).toHaveLength(12);
    expect(r3Stitches.every((s) => s.loop === "BLO")).toBe(true);
    expect(r4Stitches).toHaveLength(12);
    expect(r4Stitches.every((s) => s.loop === "FLO")).toBe(true);

    const exposedLoops = generateExposedLoopInstances(geom, undefined, stitches);
    expect(exposedLoops).toHaveLength(24);
    const bloFrontRidges = exposedLoops.filter((e) => e.roundIndex === 2);
    const floBackRidges = exposedLoops.filter((e) => e.roundIndex === 3);
    expect(bloFrontRidges).toHaveLength(12);
    expect(bloFrontRidges.every((e) => e.exposedSide === "front")).toBe(true);
    // Exposed front-loop ridge on Round 3 BLO inherits Round 2 color (#d97757)
    expect(bloFrontRidges.every((e) => e.color === "#d97757")).toBe(true);

    expect(floBackRidges).toHaveLength(12);
    expect(floBackRidges.every((e) => e.exposedSide === "back")).toBe(true);
    expect(floBackRidges.every((e) => e.color === "#7b9e89")).toBe(true);
  });

  it("tucks a BLO round visibly inward and progressively flattens 50% into the BLO fold in stuffed (Dakron) mode", () => {
    const normalParsed = parsePatternText(
      [
        "Round 1: MR 6 SC",
        "Round 2: 6 INC",
        "Round 3: (SC, INC) x6",
        "Round 4: (2 SC, INC) x6",
        "Round 5: (3 SC, INC) x6",
        "Round 6: (4 SC, INC) x6",
        "Round 7: 36 SC",
        "Round 8: 36 SC",
      ].join("\n"),
    );
    const bloParsed = parsePatternText(
      [
        "Round 1: MR 6 SC",
        "Round 2: 6 INC",
        "Round 3: (SC, INC) x6",
        "Round 4: (2 SC, INC) x6",
        "Round 5: (3 SC, INC) x6",
        "Round 6: (4 SC, INC) x6",
        "Round 7 [BLO]: 36 SC",
        "Round 8: 36 SC",
      ].join("\n"),
    );
    expect(normalParsed.ok).toBe(true);
    expect(bloParsed.ok).toBe(true);
    if (!normalParsed.ok || !bloParsed.ok) return;

    const normalGeom = generateGeometryFromPattern(normalParsed.document, {
      stuffingMode: "stuffed",
    });
    const bloGeom = generateGeometryFromPattern(bloParsed.document, { stuffingMode: "stuffed" });

    const r6 = bloGeom.rings[5];
    const r7Blo = bloGeom.rings[6];
    const r8Wall = bloGeom.rings[7];
    // Ring BLO masuk jauh ke dalam terhadap R6 & dinding R8 ikut berdiri dari posisi masuk (tidak melompat keluar)
    expect(r7Blo.dominantLoop).toBe("BLO");
    expect(r6.radius - r7Blo.radius).toBeGreaterThan(0.1);
    expect(r8Wall.radius).toBeLessThan(r6.radius - 0.06);

    // Kenaikan vertikal tepat saat mulai BLO (R6 -> R7) mendatar 50% dibanding round normal,
    // dan alas R1..R6 juga mendatar bertahap menuju lipatan BLO
    const normalR6ToR7Dy = normalGeom.rings[6].y - normalGeom.rings[5].y;
    const bloR6ToR7Dy = r7Blo.y - r6.y;
    expect(bloR6ToR7Dy).toBeCloseTo(normalR6ToR7Dy * 0.5, 2);
    expect(r6.y - bloGeom.rings[0].y).toBeLessThan(
      (normalGeom.rings[5].y - normalGeom.rings[0].y) * 0.8,
    );

    const stitches = generateStitchInstances(bloGeom);
    const r6StitchRadius = Math.hypot(
      stitches.find((s) => s.roundIndex === 5)!.position[0],
      stitches.find((s) => s.roundIndex === 5)!.position[2],
    );
    const r7StitchRadius = Math.hypot(
      stitches.find((s) => s.roundIndex === 6)!.position[0],
      stitches.find((s) => s.roundIndex === 6)!.position[2],
    );
    // Tusukan BLO duduk masuk dalam (~0.14+ unit) di belakang pinggiran R6
    expect(r6StitchRadius - r7StitchRadius).toBeGreaterThan(0.13);
  });
});
