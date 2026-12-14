import {
  addPart,
  createPart,
  removePart,
  renamePart,
  reorderPart,
  togglePartVisibility,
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
});
