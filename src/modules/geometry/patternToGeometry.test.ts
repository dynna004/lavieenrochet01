import { addPart, updatePartTransform } from "../parts";
import { parsePatternText } from "../pattern-parser";
import { createProject } from "../projects";
import { buildSceneAssembly } from "./buildSceneAssembly";
import { generateGeometryFromPattern } from "./patternToGeometry";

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
    // Both bottom pole (MR) and top pole (small decrease ending) close at radius 0
    expect(geom.lathePoints[0][0]).toBe(0);
    expect(geom.lathePoints[geom.lathePoints.length - 1][0]).toBe(0);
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

  it("reports unsupported for flat Row-only patterns and partial for mixed Round + Row patterns", () => {
    const rowOnlyDoc = parseValid("Row 1: 10 CH, 10 SC (10)\nRow 2: CH, 10 SC (10)");
    const rowGeom = generateGeometryFromPattern(rowOnlyDoc);
    expect(rowGeom.status).toBe("unsupported");
    expect(rowGeom.shapeClassification).toBe("unsupported");

    const mixedDoc = parseValid("Round 1: MR 6 SC (6)\nRound 2: INC x6 (12)\nRow 1: 6 SC (6)");
    const mixedGeom = generateGeometryFromPattern(mixedDoc);
    expect(mixedGeom.status).toBe("partial");
    expect(mixedGeom.rings).toHaveLength(2);
    expect(mixedGeom.warnings.some((w) => w.includes("flat Row"))).toBe(true);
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
});
