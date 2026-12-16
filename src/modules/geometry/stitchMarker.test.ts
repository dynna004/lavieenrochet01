import { DEFAULT_STITCH_MARKER } from "../parts";
import { parsePatternText } from "../pattern-parser";
import { generateGeometryFromPattern } from "./patternToGeometry";
import { generateStitchInstances } from "./stitchInstances";
import { computeStitchMarkerPlacements } from "./stitchMarker";

function parseValid(text: string) {
  const result = parsePatternText(text);
  if (!result.ok) {
    throw new Error(`Expected valid pattern, got errors: ${JSON.stringify(result.diagnostics)}`);
  }
  return result.document;
}

describe("stitchMarker (Beginning of Round & Spiral Drift)", () => {
  it("returns null when marker is disabled or pattern is non-circular", () => {
    const sphere = generateGeometryFromPattern(
      parseValid("Round 1: MR 6 SC\nRound 2: 6 INC\nRound 3: 12 SC"),
    );
    expect(
      computeStitchMarkerPlacements(sphere, { ...DEFAULT_STITCH_MARKER, showMarker: false }),
    ).toBeNull();

    const flatRow = generateGeometryFromPattern(parseValid("Row 1: 6 CH, 6 SC\nRow 2: 6 SC"));
    expect(
      computeStitchMarkerPlacements(flatRow, { ...DEFAULT_STITCH_MARKER, showMarker: true }),
    ).toBeNull();
  });

  it("rotates BOR pins, stitch #1 instances, and asymmetric INC bulge direction when startAngleDeg changes", () => {
    const bulgeDoc = parseValid(
      ["Round 1: MR 6 SC", "Round 2: 6 INC", "Round 3: 4 INC, 8 SC", "Round 4: 16 SC"].join("\n"),
    );

    const geom0 = generateGeometryFromPattern(bulgeDoc, { startAngleDeg: 0 });
    const geom90 = generateGeometryFromPattern(bulgeDoc, { startAngleDeg: 90 });

    // Round 3 has clustered INC near the beginning of the round:
    // rotating startAngleDeg by +90° rotates the asymmetric bulge vector by ~90° in XZ
    const [cx0, cz0] = geom0.rings[2].centerOffset ?? [0, 0];
    const [cx90, cz90] = geom90.rings[2].centerOffset ?? [0, 0];
    const angle0 = Math.atan2(cz0, cx0);
    const angle90 = Math.atan2(cz90, cx90);
    const deltaAngle = Math.atan2(Math.sin(angle90 - angle0), Math.cos(angle90 - angle0));
    expect(deltaAngle).toBeCloseTo(Math.PI / 2, 1);

    // BOR pin at Round 1 sits along +X at 0° and along +Z at 90°
    const overlay0 = computeStitchMarkerPlacements(geom0, {
      ...DEFAULT_STITCH_MARKER,
      showMarker: true,
      startAngleDeg: 0,
    });
    const overlay90 = computeStitchMarkerPlacements(geom90, {
      ...DEFAULT_STITCH_MARKER,
      showMarker: true,
      startAngleDeg: 90,
    });
    expect(overlay0).not.toBeNull();
    expect(overlay90).not.toBeNull();
    expect(overlay0!.pins[0].position[0]).toBeGreaterThan(0.1);
    expect(Math.abs(overlay0!.pins[0].position[2])).toBeLessThan(0.01);
    expect(Math.abs(overlay90!.pins[0].position[0])).toBeLessThan(0.01);
    expect(overlay90!.pins[0].position[2]).toBeGreaterThan(0.1);

    // First stitch instance of Round 1 rotates in lockstep with startAngleDeg
    const stitches0 = generateStitchInstances(geom0);
    const stitches90 = generateStitchInstances(geom90);
    expect(stitches0[0].position[0]).toBeGreaterThan(0.05);
    expect(stitches90[0].position[2]).toBeGreaterThan(0.05);
  });

  it("accumulates diagonal spiral drift per round and tracks maxVisibleRounds for the top clasp", () => {
    const tubeDoc = parseValid(
      ["Round 1: 12 SC", "Round 2: 12 SC", "Round 3: 12 SC", "Round 4: 12 SC"].join("\n"),
    );

    const spiralGeom = generateGeometryFromPattern(tubeDoc, {
      startAngleDeg: 0,
      spiralDriftStitches: 0.25,
    });

    // Each 12-SC round drifts by +0.25 * (2π/12) = π/24 rad
    const expectedStepRad = (0.25 * Math.PI * 2) / 12;
    expect(spiralGeom.rings[0].startAngleRad).toBeCloseTo(0, 4);
    expect(spiralGeom.rings[1].startAngleRad).toBeCloseTo(expectedStepRad, 4);
    expect(spiralGeom.rings[2].startAngleRad).toBeCloseTo(expectedStepRad * 2, 4);
    expect(spiralGeom.rings[3].startAngleRad).toBeCloseTo(expectedStepRad * 3, 4);

    // Slicing to 2 visible rounds moves the active top stitch marker clasp to Round 2
    const slicedOverlay = computeStitchMarkerPlacements(
      spiralGeom,
      {
        ...DEFAULT_STITCH_MARKER,
        showMarker: true,
        startAngleDeg: 0,
        spiralDriftStitches: 0.25,
      },
      2,
    );
    expect(slicedOverlay).not.toBeNull();
    expect(slicedOverlay!.pins).toHaveLength(2);
    expect(slicedOverlay!.pins[0].isActiveTop).toBe(false);
    expect(slicedOverlay!.pins[1].isActiveTop).toBe(true);
    expect(slicedOverlay!.pins[1].roundNumber).toBe(2);
  });
});
