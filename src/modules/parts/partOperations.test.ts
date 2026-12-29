import {
  addPart,
  createDefaultPartTransform,
  createPart,
  DEFAULT_PART_ROTATION,
  DEFAULT_PART_Y_STEP,
  duplicatePart,
  isTransformUpsideDown,
  removePart,
  renamePart,
  reorderPart,
  togglePartVisibility,
  toggleTransformUpsideDown,
  updatePartColor,
} from "./partOperations";

describe("partOperations", () => {
  it("adds parts with sequential order without mutating existing parts", () => {
    const initial = [createPart("Head", 0)];
    const { parts, createdPart } = addPart(initial, "Body");

    expect(initial).toHaveLength(1);
    expect(parts).toHaveLength(2);
    expect(parts[0].name).toBe("Head");
    expect(parts[0].order).toBe(0);
    expect(parts[1].id).toBe(createdPart.id);
    expect(parts[1].name).toBe("Body");
    expect(parts[1].order).toBe(1);
    expect(parts[1].pattern.instructions).toEqual([]);
  });

  it("renames only the target part and rejects empty names", () => {
    const head = createPart("Head", 0);
    const arm = createPart("Arm", 1);
    const updated = renamePart([head, arm], arm.id, "Left Arm");

    expect(updated[0].name).toBe("Head");
    expect(updated[1].name).toBe("Left Arm");
    expect(updated[0].pattern).toBe(head.pattern);
    expect(() => renamePart([head, arm], arm.id, "   ")).toThrow("Part name cannot be empty.");
  });

  it("reorders parts up and down and normalizes order values", () => {
    const head = createPart("Head", 0);
    const body = createPart("Body", 1);
    const leg = createPart("Leg", 2);

    const movedUp = reorderPart([head, body, leg], leg.id, "up");
    expect(movedUp.map((p) => [p.name, p.order])).toEqual([
      ["Head", 0],
      ["Leg", 1],
      ["Body", 2],
    ]);

    const movedDown = reorderPart(movedUp, head.id, "down");
    expect(movedDown.map((p) => [p.name, p.order])).toEqual([
      ["Leg", 0],
      ["Head", 1],
      ["Body", 2],
    ]);

    const outOfBounds = reorderPart(movedDown, leg.id, "up");
    expect(outOfBounds.map((p) => p.name)).toEqual(["Leg", "Head", "Body"]);
  });

  it("handles removing active and non-active parts safely", () => {
    const head = createPart("Head", 0);
    const body = createPart("Body", 1);
    const arm = createPart("Arm", 2);

    const removeNonActive = removePart([head, body, arm], arm.id, head.id);
    expect(removeNonActive.parts.map((p) => p.name)).toEqual(["Head", "Body"]);
    expect(removeNonActive.nextActivePartId).toBe(head.id);

    const removeActive = removePart(removeNonActive.parts, head.id, head.id);
    expect(removeActive.parts.map((p) => p.name)).toEqual(["Body"]);
    expect(removeActive.nextActivePartId).toBe(body.id);

    const removeLast = removePart(removeActive.parts, body.id, body.id);
    expect(removeLast.parts).toEqual([]);
    expect(removeLast.nextActivePartId).toBeNull();
  });

  it("updates part color without modifying pattern and toggles visibility cleanly", () => {
    const head = createPart("Head", 0);
    const recolored = updatePartColor([head], head.id, "#7b9e89");

    expect(recolored[0].appearance.color).toBe("#7b9e89");
    expect(recolored[0].pattern).toBe(head.pattern);

    const hidden = togglePartVisibility(recolored, head.id);
    expect(hidden[0].visible).toBe(false);

    const shown = togglePartVisibility(hidden, head.id);
    expect(shown[0].visible).toBe(true);
  });

  it("duplicates a part with fresh node IDs, sequential name, and side-by-side X offset", () => {
    const leg = createPart("Leg", 0, "#7b9e89");
    leg.pattern.instructions = [
      {
        id: "node_orig_r1",
        type: "round",
        number: 1,
        children: [{ id: "node_orig_sc", type: "stitch", kind: "SC", count: 6 }],
      },
    ];
    leg.transform.position = [-0.6, 0, 0];

    const res = duplicatePart([leg], leg.id);
    expect(res).not.toBeNull();
    if (!res) return;

    expect(res.parts).toHaveLength(2);
    expect(res.duplicatedPart.name).toBe("Leg 2");
    expect(res.duplicatedPart.id).not.toBe(leg.id);
    expect(res.duplicatedPart.appearance.color).toBe("#7b9e89");
    // Mirrors non-zero X symmetrically (-0.6 -> +0.6) so left/right legs sit side by side
    expect(res.duplicatedPart.transform.position[0]).toBe(0.6);
    // Cloned pattern nodes receive fresh independent IDs
    expect(res.duplicatedPart.pattern.id).not.toBe(leg.pattern.id);
    expect(res.duplicatedPart.pattern.instructions[0].id).not.toBe("node_orig_r1");
  });

  it("defaults new parts to Y step 1 (Y=1, 2, ...) with MR/Round 1 on top (Rot Z = 180°) and toggles upside down cleanly", () => {
    const head = createPart("Head", 0);
    const { createdPart: body } = addPart([head], "Body");

    expect(DEFAULT_PART_Y_STEP).toBe(1);
    expect(head.transform.position).toEqual([0, 1, 0]);
    expect(body.transform.position).toEqual([0, 2, 0]);
    expect(head.transform.rotation).toEqual(DEFAULT_PART_ROTATION);
    expect(Math.round((head.transform.rotation[2] * 180) / Math.PI)).toBe(180);
    expect(isTransformUpsideDown(head.transform)).toBe(false);

    // Flip upside down -> Rot Z becomes 0° (MR/Round 1 at bottom), keeping position & scale intact
    const flipped = toggleTransformUpsideDown(head.transform);
    expect(flipped.position).toEqual([0, 1, 0]);
    expect(flipped.rotation[2]).toBe(0);
    expect(isTransformUpsideDown(flipped)).toBe(true);

    // Flip back -> restores Rot Z = 180° (MR/Round 1 at top)
    const restored = toggleTransformUpsideDown(flipped);
    expect(Math.round((restored.rotation[2] * 180) / Math.PI)).toBe(180);
    expect(isTransformUpsideDown(restored)).toBe(false);

    // Reset helper matches default transform for any order
    expect(createDefaultPartTransform(1)).toEqual(body.transform);
  });
});
