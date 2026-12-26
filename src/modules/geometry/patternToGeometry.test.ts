import { addPart, updatePartTransform } from "../parts";
import { parsePatternText } from "../pattern-parser";
import { createProject } from "../projects";
import { buildSceneAssembly } from "./buildSceneAssembly";
import { generateGeometryFromPattern, interpolateRingCenterOffset } from "./patternToGeometry";

function parseValid(text: string) {
  const result = parsePatternText(text);
  if (!result.ok) {
    throw new Error(`Expected valid pattern, got errors: ${JSON.stringify(result.diagnostics)}`);
  }
  return result.document;
}

describe("patternToGeometry and buildSceneAssembly (Phase 5)", () => {
  it("returns empty status for an empty pattern", () => {
    const doc = parseValid("");
    const geom = generateGeometryFromPattern(doc);

    expect(geom.status).toBe("empty");
    expect(geom.shapeClassification).toBe("empty");
    expect(geom.rings).toEqual([]);
    expect(geom.lathePoints).toEqual([]);
  });

  it("approximates a classic amigurumi sphere pattern with closed poles", () => {
    const sphereDoc = parseValid(
      [
        "Round 1: MR 6 SC (6)",
        "Round 2: INC x6 (12)",
        "Round 3: (SC, INC) x6 (18)",
        "Round 4: (2 SC, INC) x6 (24)",
        "Round 5: 24 SC (24)",
        "Round 6: (2 SC, DEC) x6 (18)",
        "Round 7: (SC, DEC) x6 (12)",
        "Round 8: DEC x6 (6)",
      ].join("\n"),
    );

    const geom = generateGeometryFromPattern(sphereDoc);
    expect(geom.status).toBe("ready");
    expect(geom.shapeClassification).toBe("sphere");
    expect(geom.rings).toHaveLength(8);
    expect(geom.height).toBeGreaterThan(0.5);
    expect(geom.maxRadius).toBeGreaterThan(0.5);
    // Dakron Chaikin smoothing subdivides interior corners so lathe profile has more points than raw rings
    expect(geom.lathePoints.length).toBeGreaterThan(geom.rings.length * 2);
    expect(geom.radialSegments).toBe(48);
    // Both bottom pole (MR) and top pole (small decrease ending) close at radius 0
    expect(geom.lathePoints[0][0]).toBe(0);
    expect(geom.lathePoints[geom.lathePoints.length - 1][0]).toBe(0);

    // Spherical curvature: early polar increase (R1->R2) and final closing crown (R7->R8)
    // rise much more gently than the shoulder (R3->R4) so poles stay rounded (never conical!)
    const polarDy = geom.rings[1].y - geom.rings[0].y;
    const shoulderDy = geom.rings[3].y - geom.rings[2].y;
    const crownDy = geom.rings[7].y - geom.rings[6].y;
    expect(polarDy).toBeLessThan(shoulderDy * 0.5);
    expect(crownDy).toBeLessThan(shoulderDy * 0.45);

    // MR (R1) -> 6 INC (R2) stays tightly connected (~1 stitch length, no wide gap around Magic Ring)
    const mrToIncStep = Math.hypot(
      geom.rings[1].radius - geom.rings[0].radius,
      geom.rings[1].y - geom.rings[0].y,
    );
    expect(mrToIncStep).toBeLessThan(0.24);

    // Both bottom Magic Ring (6 SC) and top closing pole (DEC x6 -> 6) are cinched tight (< 0.12 radius)
    expect(geom.rings[0].radius).toBeLessThan(0.12);
    expect(geom.rings[7].radius).toBeLessThan(0.12);
  });

  it("flattens high-INC rounds and cups progressively more as SC outnumbers INC per round", () => {
    // 100% INC rounds (0 SC) lay flat as a disc
    const allIncDoc = parseValid(
      ["Round 1: MR 6 SC (6)", "Round 2: INC x6 (12)", "Round 3: INC x12 (24)"].join("\n"),
    );
    const allIncGeom = generateGeometryFromPattern(allIncDoc);
    expect(allIncGeom.status).toBe("ready");
    expect(allIncGeom.shapeClassification).toBe("disc");
    expect(allIncGeom.height / (allIncGeom.maxRadius * 2)).toBeLessThan(0.1);

    // As SC increases relative to INC per round (0 SC -> 1 SC -> 2 SC -> 3 SC per INC),
    // each subsequent round cups upward more smoothly into a rounded bowl (not a linear cone!)
    const progressiveDoc = parseValid(
      [
        "Round 1: MR 6 SC (6)",
        "Round 2: INC x6 (12)",
        "Round 3: (SC, INC) x6 (18)",
        "Round 4: (2 SC, INC) x6 (24)",
        "Round 5: (3 SC, INC) x6 (30)",
      ].join("\n"),
    );
    const progressiveGeom = generateGeometryFromPattern(progressiveDoc);
    expect(progressiveGeom.status).toBe("ready");
    expect(progressiveGeom.shapeClassification).toBe("bowl");

    const dyR2 = progressiveGeom.rings[1].y - progressiveGeom.rings[0].y; // 100% INC (flattest)
    const dyR3 = progressiveGeom.rings[2].y - progressiveGeom.rings[1].y; // 50% SC, 50% INC
    const dyR4 = progressiveGeom.rings[3].y - progressiveGeom.rings[2].y; // 67% SC, 33% INC
    const dyR5 = progressiveGeom.rings[4].y - progressiveGeom.rings[3].y; // 75% SC, 25% INC
    expect(dyR2).toBeLessThan(0.03);
    expect(dyR3).toBeGreaterThan(dyR2 * 2);
    expect(dyR4).toBeGreaterThan(dyR3);
    expect(dyR5).toBeGreaterThan(dyR4);

    // Slower +3 SC increases per round still naturally rise into a genuine crochet cone
    const coneDoc = parseValid(
      [
        "Round 1: MR 6 SC (6)",
        "Round 2: (SC, INC) x3 (9)",
        "Round 3: (2 SC, INC) x3 (12)",
        "Round 4: (3 SC, INC) x3 (15)",
      ].join("\n"),
    );
    const coneGeom = generateGeometryFromPattern(coneDoc);
    expect(coneGeom.status).toBe("ready");
    expect(coneGeom.shapeClassification).toBe("cone");
    expect(coneGeom.height / (coneGeom.maxRadius * 2)).toBeGreaterThan(0.45);
  });

  it("forms a flat-bottomed open bowl when steady SC wall rounds follow progressive increases", () => {
    const bowlDoc = parseValid(
      [
        "Round 1: MR 6 SC (6)",
        "Round 2: INC x6 (12)",
        "Round 3: (SC, INC) x6 (18)",
        "Round 4: (2 SC, INC) x6 (24)",
        "Round 5: 24 SC (24)",
        "Round 6: 24 SC (24)",
      ].join("\n"),
    );

    const bowlGeom = generateGeometryFromPattern(bowlDoc);
    expect(bowlGeom.status).toBe("ready");
    const baseRise = bowlGeom.rings[1].y - bowlGeom.rings[0].y;
    const midCupRise = bowlGeom.rings[3].y - bowlGeom.rings[2].y;
    const wallRise = bowlGeom.rings[5].y - bowlGeom.rings[4].y;
    // All-INC base starts flat, SC-heavy INC cups upward, and 100% SC rises straight up
    expect(baseRise).toBeLessThan(midCupRise * 0.25);
    expect(midCupRise).toBeLessThan(wallRise);
  });

  it("approximates an elongated oval pattern when extra steady rounds are added", () => {
    const ovalDoc = parseValid(
      [
        "Round 1: MR 6 SC (6)",
        "Round 2: INC x6 (12)",
        "Round 3: (SC, INC) x6 (18)",
        "Round 4: (2 SC, INC) x6 (24)",
        "Round 5: 24 SC (24)",
        "Round 6: 24 SC (24)",
        "Round 7: 24 SC (24)",
        "Round 8: 24 SC (24)",
        "Round 9: 24 SC (24)",
        "Round 10: 24 SC (24)",
        "Round 11: (2 SC, DEC) x6 (18)",
        "Round 12: (SC, DEC) x6 (12)",
        "Round 13: DEC x6 (6)",
      ].join("\n"),
    );

    const geom = generateGeometryFromPattern(ovalDoc);
    expect(geom.status).toBe("ready");
    expect(geom.shapeClassification).toBe("oval");
    expect(geom.height).toBeGreaterThan(geom.maxRadius * 2.5);
  });

  it("approximates a steady-count tube as a cylinder", () => {
    const cylinderDoc = parseValid(
      [
        "Round 1: 18 SC (18)",
        "Round 2: 18 SC (18)",
        "Round 3: 18 SC (18)",
        "Round 4: 18 SC (18)",
      ].join("\n"),
    );

    const geom = generateGeometryFromPattern(cylinderDoc);
    expect(geom.status).toBe("ready");
    expect(geom.shapeClassification).toBe("cylinder");
    expect(geom.rings.every((ring) => ring.radius === geom.rings[0].radius)).toBe(true);
  });

  it("builds flat-sheet 3D geometry for Row patterns (with CH), partial for mixed Round + Row, and unsupported for join-only patterns", () => {
    const rowOnlyDoc = parseValid("Row 1: 10 CH, 10 SC (10)\nRow 2: CH, 10 SC (10)");
    const rowGeom = generateGeometryFromPattern(rowOnlyDoc);
    expect(rowGeom.status).toBe("ready");
    expect(rowGeom.shapeClassification).toBe("flat-sheet");
    // Foundation 10 CH row + 2 working SC rows
    expect(rowGeom.rings).toHaveLength(3);
    expect(rowGeom.rings[0].isChainOnly).toBe(true);
    expect(rowGeom.rings[0].stitchCount).toBe(10);
    expect(rowGeom.rings[1].sourceType).toBe("row");
    expect(rowGeom.rings[2].sourceType).toBe("row");
    expect(rowGeom.height).toBeGreaterThan(0.35);

    const mixedDoc = parseValid("Round 1: MR 6 SC (6)\nRound 2: INC x6 (12)\nRow 1: 6 SC (6)");
    const mixedGeom = generateGeometryFromPattern(mixedDoc);
    expect(mixedGeom.status).toBe("partial");
    expect(mixedGeom.rings).toHaveLength(2);
    expect(mixedGeom.warnings.some((w) => w.includes("flat Row"))).toBe(true);

    const joinOnlyDoc = parseValid("Round 1: JOIN SL_ST");
    const joinOnlyGeom = generateGeometryFromPattern(joinOnlyDoc);
    expect(joinOnlyGeom.status).toBe("unsupported");
    expect(joinOnlyGeom.shapeClassification).toBe("unsupported");
  });

  it("assembles multi-part projects with explicit transforms (T-09) and supports continuous mode", () => {
    let project = createProject({ name: "Teddy", constructionMode: "part-based" });
    const added = addPart(project.parts, "Body");
    const headId = project.parts[0].id;
    const bodyId = added.createdPart.id;

    let parts = added.parts.map((part) => {
      if (part.id === headId) {
        return {
          ...part,
          pattern: parseValid("Round 1: MR 6 SC (6)\nRound 2: INC x6 (12)\nRound 3: DEC x6 (6)"),
        };
      }
      if (part.id === bodyId) {
        return {
          ...part,
          pattern: parseValid("Round 1: 18 SC (18)\nRound 2: 18 SC (18)\nRound 3: 18 SC (18)"),
        };
      }
      return part;
    });

    parts = updatePartTransform(parts, headId, {
      position: [0, 1.5, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    });

    project = { ...project, parts };

    const assembly = buildSceneAssembly(project);
    expect(assembly.status).toBe("ready");
    expect(assembly.visiblePartCount).toBe(2);
    expect(assembly.renderablePartCount).toBe(2);
    expect(assembly.parts[0].transform.position).toEqual([0, 1.5, 0]);
    expect(assembly.parts[1].geometry.shapeClassification).toBe("cylinder");

    // Continuous mode produces one unified profile mesh without auto-splitting
    const continuousProject = {
      ...createProject({ name: "Continuous Tube", constructionMode: "continuous" }),
      continuousPattern: parseValid("Round 1: MR 6 SC (6)\nRound 2: INC x6 (12)\nRound 3: 12 SC"),
    };
    const continuousAssembly = buildSceneAssembly(continuousProject);
    expect(continuousAssembly.status).toBe("ready");
    expect(continuousAssembly.parts).toHaveLength(1);
    expect(continuousAssembly.parts[0].name).toBe("Continuous Pattern");
  });

  it("scales cylinder height proportionally across SC (1.0x), HDC (1.5x), and DC (2.0x)", () => {
    const scCylinder = generateGeometryFromPattern(
      parseValid(
        "Round 1: 18 SC (18)\nRound 2: 18 SC (18)\nRound 3: 18 SC (18)\nRound 4: 18 SC (18)",
      ),
    );
    const hdcCylinder = generateGeometryFromPattern(
      parseValid(
        "Round 1: 18 HDC (18)\nRound 2: 18 HDC (18)\nRound 3: 18 HDC (18)\nRound 4: 18 HDC (18)",
      ),
    );
    const dcCylinder = generateGeometryFromPattern(
      parseValid(
        "Round 1: 18 DC (18)\nRound 2: 18 DC (18)\nRound 3: 18 DC (18)\nRound 4: 18 DC (18)",
      ),
    );

    expect(scCylinder.shapeClassification).toBe("cylinder");
    expect(hdcCylinder.shapeClassification).toBe("cylinder");
    expect(dcCylinder.shapeClassification).toBe("cylinder");

    expect(scCylinder.rings[0].averageHeightMultiplier).toBe(1);
    expect(hdcCylinder.rings[0].averageHeightMultiplier).toBe(1.5);
    expect(dcCylinder.rings[0].averageHeightMultiplier).toBe(2);

    expect(hdcCylinder.height / scCylinder.height).toBeCloseTo(1.5, 2);
    expect(dcCylinder.height / scCylinder.height).toBeCloseTo(2.0, 2);
  });

  it("models DC flat-circle increases (+12 DC/round flat, while +6 DC/round cups higher than +6 SC)", () => {
    const dcFlatDisc = generateGeometryFromPattern(
      parseValid("Round 1: MR 12 DC (12)\nRound 2: 12 DC INC (24)"),
    );
    expect(dcFlatDisc.status).toBe("ready");
    expect(dcFlatDisc.shapeClassification).toBe("disc");

    const scSixInc = generateGeometryFromPattern(
      parseValid("Round 1: MR 6 SC (6)\nRound 2: 6 SC INC (12)\nRound 3: (SC, SC INC) x6 (18)"),
    );
    const dcSixInc = generateGeometryFromPattern(
      parseValid("Round 1: MR 6 DC (6)\nRound 2: 6 DC INC (12)\nRound 3: (DC, DC INC) x6 (18)"),
    );
    expect(dcSixInc.height).toBeGreaterThan(scSixInc.height * 1.7);
  });

  it("bulges toward clustered INC (4 INC, 26 SC), bends toward opposite DEC, and keeps symmetric patterns centered", () => {
    // Symmetric sphere stays strictly centered (zero centerOffset and leanSlope)
    const symmetric = generateGeometryFromPattern(
      parseValid(
        [
          "Round 1: MR 6 SC (6)",
          "Round 2: INC x6 (12)",
          "Round 3: (SC, INC) x6 (18)",
          "Round 4: 18 SC (18)",
          "Round 5: (SC, DEC) x6 (12)",
        ].join("\n"),
      ),
    );
    for (const ring of symmetric.rings) {
      expect(ring.centerOffset).toEqual([0, 0]);
      expect(ring.leanSlope).toEqual([0, 0]);
    }

    // Clustered 4 INC at start of Round 2 (angles ~0..75 deg -> +X, +Z) shifts center outward toward INC side
    const belly = generateGeometryFromPattern(
      parseValid(
        ["Round 1: 30 SC (30)", "Round 2: 4 INC, 26 SC (34)", "Round 3: 34 SC (34)"].join("\n"),
      ),
    );
    const [r2Cx, r2Cz] = belly.rings[1].centerOffset ?? [0, 0];
    expect(r2Cx).toBeGreaterThan(0.03);
    expect(r2Cz).toBeGreaterThan(0.02);

    // interpolateRingCenterOffset smoothly interpolates midway between Round 1 and Round 2
    const midY = (belly.rings[0].y + belly.rings[1].y) / 2;
    const [midCx, midCz] = interpolateRingCenterOffset(belly.rings, midY);
    expect(midCx).toBeCloseTo(r2Cx / 2, 3);
    expect(midCz).toBeCloseTo(r2Cz / 2, 3);

    // Opposite INC (+X/+Z) and DEC (-X/-Z) bend upper rounds smoothly toward the DEC side
    const bentArm = generateGeometryFromPattern(
      parseValid(
        [
          "Round 1: 12 SC (12)",
          "Round 2: 12 SC (12)",
          "Round 3: 3 INC, 3 SC, 3 DEC, 3 SC (12)",
          "Round 4: 3 INC, 3 SC, 3 DEC, 3 SC (12)",
          "Round 5: 12 SC (12)",
          "Round 6: 12 SC (12)",
          "Round 7: 12 SC (12)",
        ].join("\n"),
      ),
    );
    const [tipCx, tipCz] = bentArm.rings[6].centerOffset ?? [0, 0];
    // Tip leans toward the DEC side (negative X / negative Z)
    expect(tipCx).toBeLessThan(-0.08);
    expect(tipCz).toBeLessThan(-0.08);
  });

  it("pulls lower cylinder rounds smoothly inward below a DEC round to round the shape and close large gaps", () => {
    const cinchedTube = generateGeometryFromPattern(
      parseValid(
        [
          "Round 1: 24 SC (24)",
          "Round 2: 24 SC (24)",
          "Round 3: 24 SC (24)",
          "Round 4: 24 SC (24)",
          "Round 5: DEC x12 (12)",
        ].join("\n"),
      ),
    );

    expect(cinchedTube.status).toBe("ready");
    const [r1, r2, r3, r4, r5] = cinchedTube.rings;
    // Lower rounds below DEC pull progressively inward instead of staying a sharp cylinder corner
    expect(r2.radius).toBeLessThanOrEqual(r1.radius);
    expect(r4.radius).toBeLessThan(r3.radius);
    expect(r3.radius).toBeLessThan(r2.radius);
    expect(r4.radius).toBeGreaterThan(r5.radius);

    // The 3D distance between Round 4 and the steep DEC Round 5 stays close to 1 SC stitch (~0.215)
    const stepR4ToR5 = Math.hypot(r5.radius - r4.radius, r5.y - r4.y);
    expect(stepR4ToR5).toBeLessThan(0.24);
  });

  it("renders standalone CH rounds as a chain cord and foundation CH + working rounds as an oval base", () => {
    const cord = generateGeometryFromPattern(parseValid("Round 1: 8 CH"));
    expect(cord.status).toBe("ready");
    expect(cord.shapeClassification).toBe("chain");
    expect(cord.rings).toHaveLength(1);
    expect(cord.rings[0].isChainOnly).toBe(true);
    expect(cord.rings[0].stitchCount).toBe(8);

    const ovalBase = generateGeometryFromPattern(
      parseValid(
        [
          "Round 1: 6 CH",
          "Round 2: INC, 4 SC, INC, 4 SC (12)",
          "Round 3: 12 SC (12)",
          "Round 4: 12 SC (12)",
        ].join("\n"),
      ),
    );
    expect(ovalBase.status).toBe("ready");
    expect(ovalBase.shapeClassification).toBe("oval");
    // Round 1 is the foundation chain spine; Rounds 2-4 have elongated ovalScaleXZ (sx > 1, sz < 1)
    expect(ovalBase.rings[0].isChainOnly).toBe(true);
    const workingRing = ovalBase.rings[1];
    expect(workingRing.ovalScaleXZ).toBeDefined();
    expect(workingRing.ovalScaleXZ![0]).toBeGreaterThan(1.2);
    expect(workingRing.ovalScaleXZ![1]).toBeLessThan(0.8);
  });

  it("preserves distinct head-to-body flare, asymmetric duck-butt bulge, and plump proportions on the 19-round chick pattern", () => {
    const chickDoc = parseValid(
      [
        "Round 1: MR 6 SC",
        "Round 2: 6 INC",
        "Round 3: (SC, INC) x6",
        "Round 4: (2 SC, INC) x6",
        "Round 5: 24 SC",
        "Round 6: 24 SC",
        "Round 7: 24 SC",
        "Round 8: 24 SC",
        "Round 9: 24 SC",
        "Round 10: 5 INC, 14 SC, 5 INC",
        "Round 11: INC, 32 SC, INC",
        "Round 12: 36 SC",
        "Round 13: 36 SC",
        "Round 14: 36 SC",
        "Round 15: 36 SC",
        "Round 16: (4 SC, DEC) x6",
        "Round 17: (3 SC, DEC) x6",
        "Round 18: (2 SC, DEC) x6",
        "Round 19: (SC, DEC) x6",
      ].join("\n"),
    );

    const chick = generateGeometryFromPattern(chickDoc);
    expect(chick.status).toBe("ready");
    expect(chick.rings).toHaveLength(19);

    const headWall = chick.rings[6]; // Round 7: 24 SC
    const neckBeforeFlare = chick.rings[8]; // Round 9: 24 SC
    const flareRound = chick.rings[9]; // Round 10: 5 INC, 14 SC, 5 INC (34)
    const bodyWall = chick.rings[12]; // Round 13: 36 SC

    // Head (24 SC) stays distinctly narrower than the plump 36 SC body (not inflated into a uniform tube)
    expect(bodyWall.radius / headWall.radius).toBeGreaterThan(1.48);

    // Head dome (MR R1 -> R4) has smooth, gently elongated oval depth (not a flat pancake lid, not overly pointy)
    // and every opening step (R1->R2, R2->R3, R3->R4) stays tightly spaced (~1 stitch) with no R2->R3 gap
    const headDomeHeight = chick.rings[3].y - chick.rings[0].y;
    expect(headDomeHeight).toBeGreaterThan(headWall.radius * 0.5);
    expect(headDomeHeight).toBeLessThan(headWall.radius * 0.56);
    const mrToIncStep = Math.hypot(
      chick.rings[1].radius - chick.rings[0].radius,
      chick.rings[1].y - chick.rings[0].y,
    );
    const r2ToR3Step = Math.hypot(
      chick.rings[2].radius - chick.rings[1].radius,
      chick.rings[2].y - chick.rings[1].y,
    );
    const r3ToR4Step = Math.hypot(
      chick.rings[3].radius - chick.rings[2].radius,
      chick.rings[3].y - chick.rings[2].y,
    );
    expect(mrToIncStep).toBeLessThan(0.24);
    expect(r2ToR3Step).toBeLessThan(0.24);
    expect(r3ToR4Step).toBeLessThan(0.24);

    // Round 9 -> Round 10 (+10 clustered INC) pulls R10 snugly toward R9 so the butt curves smoothly without a flat shelf or gap
    const flareDy = flareRound.y - neckBeforeFlare.y;
    expect(flareDy).toBeGreaterThan(0.08);
    expect(flareDy).toBeLessThan(0.15);
    const buttSideStepR9ToR10 = Math.hypot(
      flareRound.radius +
        (flareRound.centerOffset?.[0] ?? 0) -
        (neckBeforeFlare.radius + (neckBeforeFlare.centerOffset?.[0] ?? 0)),
      flareDy,
    );
    expect(buttSideStepR9ToR10).toBeLessThan(0.27);
    expect(bodyWall.centerOffset?.[0] ?? 0).toBeGreaterThan(0.15);

    // Symmetric closing DEC (R16..R19) pulls back toward center underneath the butt bulge so the butt pops out cleanly
    const closingEnd = chick.rings[18]; // Round 19: (SC, DEC) x6 (12)
    expect(closingEnd.centerOffset?.[0] ?? 0).toBeLessThan((bodyWall.centerOffset?.[0] ?? 0) * 0.5);
    expect(chick.lathePoints[chick.lathePoints.length - 1][0]).toBe(0);

    // Overall chick height stays chubby & compact relative to body diameter (not a tall skinny tube)
    const bodyDiameter = bodyWall.radius * 2;
    expect(chick.height / bodyDiameter).toBeLessThan(1.45);

    // In-progress R1..R7 head (no DEC yet):
    // - "auto" / "open" keeps a flat-bottomed open bowl
    // - "stuffed" (Dakron) matches the exact rounded MR head dome of the full 19-round chick!
    const partialHeadDoc = parseValid(
      [
        "Round 1 [#c80404]: MR 6 SC",
        "Round 2: 6 INC",
        "Round 3: (SC, INC) x6",
        "Round 4: (2 SC, INC) x6",
        "Round 5: 24 SC",
        "Round 6: 24 SC",
        "Round 7: 24 SC",
      ].join("\n"),
    );
    const partialAuto = generateGeometryFromPattern(partialHeadDoc, { stuffingMode: "auto" });
    const partialOpen = generateGeometryFromPattern(partialHeadDoc, { stuffingMode: "open" });
    const partialStuffed = generateGeometryFromPattern(partialHeadDoc, {
      stuffingMode: "stuffed",
    });

    // Open / auto starts flat at MR -> 6 INC, whereas Dakron ("stuffed") domes just like the full chick
    expect(partialAuto.rings[1].y - partialAuto.rings[0].y).toBeLessThan(0.03);
    expect(partialOpen.rings[1].y - partialOpen.rings[0].y).toBeLessThan(0.03);
    expect(partialStuffed.rings[1].y - partialStuffed.rings[0].y).toBeCloseTo(
      chick.rings[1].y - chick.rings[0].y,
      3,
    );
    expect(partialStuffed.rings[3].y - partialStuffed.rings[0].y).toBeCloseTo(headDomeHeight, 3);
    expect(partialStuffed.rings[2].radius).toBeCloseTo(chick.rings[2].radius, 3);
  });

  it("keeps wide 36 SC stuffed domes plump and stable from Round 7 to Round 8 without sudden elongation", () => {
    const base7 = [
      "Round 1: MR 6 SC",
      "Round 2: 6 INC",
      "Round 3: (SC, INC) x6",
      "Round 4: (2 SC, INC) x6",
      "Round 5: (3 SC, INC) x6",
      "Round 6: (4 SC, INC) x6",
      "Round 7: 36 SC",
    ];
    const geom7 = generateGeometryFromPattern(parseValid(base7.join("\n")), {
      stuffingMode: "stuffed",
    });
    const geom8 = generateGeometryFromPattern(parseValid([...base7, "Round 8: 36 SC"].join("\n")), {
      stuffingMode: "stuffed",
    });
    const geom9 = generateGeometryFromPattern(
      parseValid([...base7, "Round 8: 36 SC", "Round 9: 36 SC"].join("\n")),
      { stuffingMode: "stuffed" },
    );

    // Adding Round 8 and Round 9 steady 36 SC walls must NOT abruptly warp or narrow Rounds 1..6
    const domeHeight7 = geom7.rings[5].y - geom7.rings[0].y;
    const domeHeight8 = geom8.rings[5].y - geom8.rings[0].y;
    const domeHeight9 = geom9.rings[5].y - geom9.rings[0].y;
    expect(domeHeight8).toBeCloseTo(domeHeight7, 3);
    expect(domeHeight9).toBeCloseTo(domeHeight7, 3);

    for (let idx = 0; idx < 6; idx += 1) {
      expect(geom8.rings[idx].radius).toBeCloseTo(geom7.rings[idx].radius, 3);
      expect(geom9.rings[idx].radius).toBeCloseTo(geom7.rings[idx].radius, 3);
    }

    // Dome stays round and plump (not squashed into a skinny pointy cone)
    expect(geom8.rings[3].radius).toBeGreaterThan(geom8.rings[7].radius * 0.65);
    expect(domeHeight8 / geom8.rings[7].radius).toBeLessThan(0.66);
  });

  it("keeps wide 48 SC MR domes plump (not elongated) and smooths wall-to-DEC transitions without sharp kinks", () => {
    const pattern48 = parseValid(
      [
        "Round 1: MR 6 SC",
        "Round 2: 6 INC",
        "Round 3: (SC, INC) x6",
        "Round 4: (2 SC, INC) x6",
        "Round 5: (3 SC, INC) x6",
        "Round 6: (4 SC, INC) x6",
        "Round 7: (5 SC, INC) x6",
        "Round 8: (6 SC, INC) x6",
        "Round 9: 14 SC, 5 SC [#f7f7f7], 10 SC, 5 SC [#fafafa], 14 SC",
        "Round 10: 13 SC, 7 SC [#f7f7f7], 8 SC, 7 SC [#fafafa], 13 SC",
        "Round 11: 13 SC, 8 SC [#f7f7f7], 7 SC, 8 SC [#fafafa], 12 SC",
        "Round 12: 13 SC, 8 SC [#f7f7f7], 6 SC, 8 SC [#fafafa], 13 SC",
        "Round 13: 14 SC, 8 SC [#f7f7f7], 5 SC, 8 SC [#fafafa], 13 SC",
        "Round 14: 14 SC, 7 SC [#f7f7f7], 6 SC, 7 SC [#fafafa], 14 SC",
        "Round 15: 48 SC",
        "Round 16: 48 SC",
        "Round 17: 48 SC",
        "Round 18: 4 SC, DEC, 4 SC, DEC, 4 SC, DEC, 4 SC, DEC, 4 SC, DEC, 4 SC, DEC, 4 SC, DEC, 4 SC, DEC",
        "Round 19: (3 SC, DEC) x8",
        "Round 20: (2 SC, DEC) x8",
      ].join("\n"),
    );

    const geom = generateGeometryFromPattern(pattern48);
    expect(geom.status).toBe("ready");
    expect(geom.rings).toHaveLength(20);

    // 1. Wide 48 SC MR dome stays plump and pillowy (not overly elongated like a bullet/egg)
    const mrDomeHeight = geom.rings[7].y - geom.rings[0].y;
    const equatorRadius = geom.rings[12].radius;
    expect(mrDomeHeight / equatorRadius).toBeGreaterThan(0.35);
    expect(mrDomeHeight / equatorRadius).toBeLessThan(0.5);

    // 2. Stuffed barrel fullness: middle cheek rounds (R12-R13) gently puff wider than the shoulders (R8, R17)
    //    so a closed 48 SC head looks round and plump instead of a rigid straight cylinder ("tabung")
    expect(equatorRadius).toBeGreaterThan(geom.rings[7].radius * 1.08);
    expect(equatorRadius).toBeGreaterThan(geom.rings[16].radius * 1.1);

    // 3. Strictly smooth, monotonically convex slope progression from MR all the way through DEC:
    //    no sharp break anywhere (max consecutive slope change < 22 deg) and no reverse wobble
    const slopesDeg: number[] = [];
    for (let i = 1; i < geom.rings.length; i += 1) {
      const dr = geom.rings[i].radius - geom.rings[i - 1].radius;
      const dy = geom.rings[i].y - geom.rings[i - 1].y;
      slopesDeg.push((Math.atan2(dr, dy) * 180) / Math.PI);
    }

    for (let i = 1; i < slopesDeg.length; i += 1) {
      expect(slopesDeg[i]).toBeLessThanOrEqual(slopesDeg[i - 1] + 0.5);
      expect(Math.abs(slopesDeg[i] - slopesDeg[i - 1])).toBeLessThan(22);
    }

    // First DEC step (R17 -> R18) keeps natural vertical rounding (does not collapse into a flat shelf)
    expect(geom.rings[17].y - geom.rings[16].y).toBeGreaterThan(0.13);
  });
});
