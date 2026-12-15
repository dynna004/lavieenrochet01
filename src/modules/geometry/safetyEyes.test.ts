import { DEFAULT_SAFETY_EYES } from "../parts";
import { parsePatternText } from "../pattern-parser";
import { generateGeometryFromPattern } from "./patternToGeometry";
import {
  computeSafetyEyePlacements,
  safetyEyeMmToRadius,
  suggestDefaultEyeRound,
} from "./safetyEyes";

function parseValid(text: string) {
  const result = parsePatternText(text);
  if (!result.ok) {
    throw new Error(`Unexpected parse error: ${JSON.stringify(result.diagnostics)}`);
  }
  return result.document;
}

const SPHERE_TEXT = [
  "Round 1: MR 6 SC (6)",
  "Round 2: INC x6 (12)",
  "Round 3: (SC, INC) x6 (18)",
  "Round 4: (2 SC, INC) x6 (24)",
  "Round 5: 24 SC (24)",
  "Round 6: (2 SC, DEC) x6 (18)",
  "Round 7: (SC, DEC) x6 (12)",
  "Round 8: DEC x6 (6)",
].join("\n");

describe("safetyEyes (3D surface attachment math)", () => {
  it("returns no eyes when disabled, empty, or chain-only", () => {
    const sphereGeom = generateGeometryFromPattern(parseValid(SPHERE_TEXT));
    expect(
      computeSafetyEyePlacements(sphereGeom, { ...DEFAULT_SAFETY_EYES, enabled: false }),
    ).toEqual([]);

    const emptyGeom = generateGeometryFromPattern(parseValid(""));
    expect(
      computeSafetyEyePlacements(emptyGeom, { ...DEFAULT_SAFETY_EYES, enabled: true }),
    ).toEqual([]);

    const chainGeom = generateGeometryFromPattern(parseValid("Round 1: 8 CH"));
    expect(
      computeSafetyEyePlacements(chainGeom, { ...DEFAULT_SAFETY_EYES, enabled: true }),
    ).toEqual([]);
  });

  it("places a symmetric pair on the front +Z hemisphere, scales with mm/spacing, and respects growth limit", () => {
    const sphereGeom = generateGeometryFromPattern(parseValid(SPHERE_TEXT));
    expect(suggestDefaultEyeRound(sphereGeom)).toBe(5);

    const eyes = computeSafetyEyePlacements(sphereGeom, {
      ...DEFAULT_SAFETY_EYES,
      enabled: true,
      roundNumber: 5,
      stitchSpacing: 5,
      sizeMm: 10,
      color: "#141414",
      facingAngleDeg: 0,
    });

    expect(eyes).toHaveLength(2);
    const [left, right] = eyes;
    expect(left.side).toBe("left");
    expect(right.side).toBe("right");

    // Symmetric left (-X) and right (+X) on front face (+Z)
    expect(left.position[0]).toBeLessThan(0);
    expect(right.position[0]).toBeGreaterThan(0);
    expect(Math.abs(left.position[0] + right.position[0])).toBeLessThan(0.001);
    expect(left.position[2]).toBeGreaterThan(0.4);
    expect(right.position[2]).toBeGreaterThan(0.4);
    expect(left.position[1]).toBeCloseTo(right.position[1], 4);

    // Outward unit normals face forward (+Z)
    for (const eye of eyes) {
      expect(Math.hypot(eye.normal[0], eye.normal[1], eye.normal[2])).toBeCloseTo(1, 3);
      expect(eye.normal[2]).toBeGreaterThan(0.5);
      expect(eye.radius).toBe(safetyEyeMmToRadius(10));
    }

    // Wider stitch spacing pushes eyes farther apart horizontally
    const widerEyes = computeSafetyEyePlacements(sphereGeom, {
      ...DEFAULT_SAFETY_EYES,
      enabled: true,
      roundNumber: 5,
      stitchSpacing: 8,
      sizeMm: 12,
      facingAngleDeg: 0,
    });
    expect(widerEyes[1].position[0]).toBeGreaterThan(right.position[0]);
    expect(widerEyes[0].radius).toBeGreaterThan(left.radius);

    // Round Growth Slider before Round 5 hides eyes so they do not float in midair
    expect(
      computeSafetyEyePlacements(
        sphereGeom,
        { ...DEFAULT_SAFETY_EYES, enabled: true, roundNumber: 5 },
        4,
      ),
    ).toEqual([]);
    expect(
      computeSafetyEyePlacements(
        sphereGeom,
        { ...DEFAULT_SAFETY_EYES, enabled: true, roundNumber: 5 },
        5,
      ),
    ).toHaveLength(2);

    // Fractional round (e.g. 4.5 = between Round 4 and Round 5) smoothly interpolates Y height
    const atR4 = computeSafetyEyePlacements(sphereGeom, {
      ...DEFAULT_SAFETY_EYES,
      enabled: true,
      roundNumber: 4,
    });
    const atR45 = computeSafetyEyePlacements(sphereGeom, {
      ...DEFAULT_SAFETY_EYES,
      enabled: true,
      roundNumber: 4.5,
    });
    expect(atR45[0].position[1]).toBeGreaterThan(atR4[0].position[1]);
    expect(atR45[0].position[1]).toBeLessThan(left.position[1]);
  });

  it("places safety eyes symmetrically on the front face of flat Row sheets", () => {
    const flatGeom = generateGeometryFromPattern(
      parseValid(
        ["Row 1: 10 CH, 10 SC (10)", "Row 2: CH, 10 SC (10)", "Row 3: CH, 10 SC (10)"].join("\n"),
      ),
    );
    const eyes = computeSafetyEyePlacements(flatGeom, {
      ...DEFAULT_SAFETY_EYES,
      enabled: true,
      roundNumber: 2,
      stitchSpacing: 4,
      sizeMm: 8,
    });

    expect(eyes).toHaveLength(2);
    expect(eyes[0].position[0]).toBeLessThan(0);
    expect(eyes[1].position[0]).toBeGreaterThan(0);
    expect(eyes[0].normal).toEqual([0, 0, 1]);
    expect(eyes[1].normal).toEqual([0, 0, 1]);
  });
});
