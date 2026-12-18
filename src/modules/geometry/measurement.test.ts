import { addPart, updatePartTransform } from "../parts";
import { parsePatternText } from "../pattern-parser";
import { createProject, DEFAULT_MEASUREMENT_CONFIG } from "../projects";
import { buildSceneAssembly } from "./buildSceneAssembly";
import {
  calibrateScHeightMmFromTargetCm,
  computeSceneMeasurement,
  formatRealLength,
  transformBoundingBox,
  YARN_GAUGE_PRESETS,
} from "./measurement";

const CHICK_20_ROUND_PATTERN = [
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
  "Round 20: 6 DEC",
].join("\n");

function parseValid(text: string) {
  const result = parsePatternText(text);
  if (!result.ok) {
    throw new Error(`Expected valid pattern, got errors: ${JSON.stringify(result.diagnostics)}`);
  }
  return result.document;
}

describe("Real-world height & size measurement tool", () => {
  it("calibrates the 20-round reference chick pattern to 4.2 cm by default", () => {
    const project = {
      ...createProject({ name: "Anak Ayam", constructionMode: "continuous" }),
      continuousPattern: parseValid(CHICK_20_ROUND_PATTERN),
    };

    const assembly = buildSceneAssembly(project);
    const result = computeSceneMeasurement(assembly, { config: DEFAULT_MEASUREMENT_CONFIG });

    expect(result.hasMeasurement).toBe(true);
    expect(result.heightCm).toBeCloseTo(4.2, 2);
    expect(result.formattedHeight).toBe("4.2 cm");
    expect(result.widthCm).toBeGreaterThan(3.0);
    expect(result.widthCm).toBeLessThan(3.6);
    expect(result.depthCm).toBeGreaterThan(3.0);
    expect(result.depthCm).toBeLessThan(3.6);
    expect(result.roundRangeLabel).toBe("R1–R20");
    expect(result.rulerOverlay).not.toBeNull();
    expect(result.rulerOverlay!.ticks.length).toBeGreaterThanOrEqual(8);
    expect(result.rulerOverlay!.rulerX).toBeGreaterThan(result.worldBounds!.max[0]);
  });

  it("formats lengths cleanly in cm, mm, and inches", () => {
    expect(formatRealLength(4.2, "cm")).toBe("4.2 cm");
    expect(formatRealLength(0.29, "cm")).toBe("0.29 cm");
    expect(formatRealLength(4.2, "mm")).toBe("42.0 mm");
    expect(formatRealLength(4.2, "in")).toBe("1.65 in");
  });

  it("measures round-to-round ranges and respects Round Growth Slider slicing", () => {
    const project = {
      ...createProject({ name: "Anak Ayam", constructionMode: "continuous" }),
      continuousPattern: parseValid(CHICK_20_ROUND_PATTERN),
    };
    const assembly = buildSceneAssembly(project);

    const full = computeSceneMeasurement(assembly);
    const headOnly = computeSceneMeasurement(assembly, { fromRound: 1, toRound: 9 });
    const bodyOnly = computeSceneMeasurement(assembly, { fromRound: 10, toRound: 20 });
    const singleRound = computeSceneMeasurement(assembly, { fromRound: 5, toRound: 5 });
    const growthSliced = computeSceneMeasurement(assembly, { maxVisibleRounds: 9 });

    expect(headOnly.hasMeasurement).toBe(true);
    expect(headOnly.roundRangeLabel).toBe("R1–R9");
    expect(bodyOnly.roundRangeLabel).toBe("R10–R20");
    expect(singleRound.roundRangeLabel).toBe("R5");

    // Head (R1..R9) + Body (R10..R20) are each shorter than total and add up close to 4.2 cm
    expect(headOnly.heightCm).toBeGreaterThan(1.4);
    expect(headOnly.heightCm).toBeLessThan(2.4);
    expect(bodyOnly.heightCm).toBeGreaterThan(1.8);
    expect(headOnly.heightCm + bodyOnly.heightCm).toBeCloseTo(full.heightCm, 0);

    // Single SC wall round measures ~1 SC height (~0.29 cm)
    expect(singleRound.heightCm).toBeCloseTo(0.29, 2);

    // Round Growth Slider slicing to 9 rounds yields a shorter height than the full 20 rounds
    expect(growthSliced.heightCm).toBeLessThan(full.heightCm * 0.6);
    expect(growthSliced.roundRangeLabel).toBe("R1–R9");
  });

  it("scales height across yarn gauge presets and calibrates accurately to a user-measured height", () => {
    const project = {
      ...createProject({ name: "Anak Ayam", constructionMode: "continuous" }),
      continuousPattern: parseValid(CHICK_20_ROUND_PATTERN),
    };
    const assembly = buildSceneAssembly(project);

    const lace = YARN_GAUGE_PRESETS.find((p) => p.id === "lace-1.5")!;
    const fine = YARN_GAUGE_PRESETS.find((p) => p.id === "fine-2.0")!;
    const chenille = YARN_GAUGE_PRESETS.find((p) => p.id === "chenille-5.0")!;

    const laceResult = computeSceneMeasurement(assembly, {
      config: { scHeightMm: lace.scHeightMm },
    });
    const fineResult = computeSceneMeasurement(assembly, {
      config: { scHeightMm: fine.scHeightMm },
    });
    const chenilleResult = computeSceneMeasurement(assembly, {
      config: { scHeightMm: chenille.scHeightMm },
    });

    expect(laceResult.heightCm).toBeLessThan(fineResult.heightCm);
    expect(chenilleResult.heightCm).toBeGreaterThan(fineResult.heightCm * 2);

    // Calibrate current 20-round chick to a user-measured physical height of 6.5 cm
    const calibratedScMm = calibrateScHeightMmFromTargetCm(fineResult.heightUnits, 6.5);
    expect(calibratedScMm).not.toBeNull();
    const calibratedResult = computeSceneMeasurement(assembly, {
      config: { scHeightMm: calibratedScMm! },
    });
    expect(calibratedResult.heightCm).toBeCloseTo(6.5, 2);
    expect(calibratedResult.formattedHeight).toBe("6.5 cm");
  });

  it("combines transformed multi-part assemblies and supports switching to active-part scope", () => {
    let project = createProject({ name: "Stacked Doll", constructionMode: "part-based" });
    const headId = project.parts[0].id;
    const added = addPart(project.parts, "Body");
    const bodyId = added.createdPart.id;

    let parts = added.parts.map((part) => ({
      ...part,
      pattern: parseValid(
        [
          "Round 1: 18 SC (18)",
          "Round 2: 18 SC (18)",
          "Round 3: 18 SC (18)",
          "Round 4: 18 SC (18)",
        ].join("\n"),
      ),
    }));

    // Stack Head above Body at Y = 1.5
    parts = updatePartTransform(parts, headId, {
      position: [0, 1.5, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    });
    parts = updatePartTransform(parts, bodyId, {
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    });
    project = { ...project, parts };

    const assembly = buildSceneAssembly(project);
    const fullAssembly = computeSceneMeasurement(assembly, {
      config: { scope: "assembly" },
      activePartId: headId,
    });
    const headOnly = computeSceneMeasurement(assembly, {
      config: { scope: "active-part" },
      activePartId: headId,
    });

    expect(fullAssembly.hasMeasurement).toBe(true);
    expect(headOnly.hasMeasurement).toBe(true);
    expect(fullAssembly.targetLabel).toBe("All Parts (2)");
    expect(headOnly.targetLabel).toBe("Head");
    expect(fullAssembly.heightUnits).toBeCloseTo(headOnly.heightUnits + 1.5, 2);

    // 90-degree Z rotation swaps local height (Y) and width (X) accurately
    const rotated = transformBoundingBox(
      { min: [-0.5, -1, -0.5], max: [0.5, 1, 0.5] },
      { position: [0, 0, 0], rotation: [0, 0, Math.PI / 2], scale: [1, 1, 1] },
    );
    expect(rotated.max[0] - rotated.min[0]).toBeCloseTo(2, 3);
    expect(rotated.max[1] - rotated.min[1]).toBeCloseTo(1, 3);
  });

  it("handles flat-sheet, chain, empty, and unsupported patterns gracefully", () => {
    const emptyAssembly = buildSceneAssembly(
      createProject({ name: "Empty", constructionMode: "continuous" }),
    );
    const emptyResult = computeSceneMeasurement(emptyAssembly);
    expect(emptyResult.hasMeasurement).toBe(false);
    expect(emptyResult.rulerOverlay).toBeNull();

    const flatProject = {
      ...createProject({ name: "Swatch", constructionMode: "continuous" }),
      continuousPattern: parseValid("Row 1: 10 CH, 10 SC\nRow 2: CH, 10 SC\nRow 3: CH, 10 SC"),
    };
    const flatResult = computeSceneMeasurement(buildSceneAssembly(flatProject));
    expect(flatResult.hasMeasurement).toBe(true);
    expect(flatResult.heightCm).toBeCloseTo(0.88, 1);

    const chainProject = {
      ...createProject({ name: "Cord", constructionMode: "continuous" }),
      continuousPattern: parseValid("Round 1: 10 CH"),
    };
    const chainResult = computeSceneMeasurement(buildSceneAssembly(chainProject));
    expect(chainResult.hasMeasurement).toBe(true);
    expect(chainResult.widthCm).toBeGreaterThan(chainResult.heightCm);
  });
});
