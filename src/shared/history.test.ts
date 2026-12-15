import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  replacePresent,
  undoHistory,
} from "./history";

describe("shared history utilities", () => {
  it("pushes, undoes, and redoes snapshots cleanly", () => {
    let history = createHistory("v0");
    expect(canUndo(history)).toBe(false);
    expect(canRedo(history)).toBe(false);

    history = pushHistory(history, "v1");
    history = pushHistory(history, "v2");
    expect(history.present).toBe("v2");
    expect(canUndo(history)).toBe(true);
    expect(canRedo(history)).toBe(false);

    history = undoHistory(history);
    expect(history.present).toBe("v1");
    expect(canUndo(history)).toBe(true);
    expect(canRedo(history)).toBe(true);

    history = undoHistory(history);
    expect(history.present).toBe("v0");
    expect(canUndo(history)).toBe(false);
    expect(canRedo(history)).toBe(true);

    // Extra undo at boundary is a no-op
    expect(undoHistory(history)).toBe(history);

    history = redoHistory(history);
    expect(history.present).toBe("v1");

    history = redoHistory(history);
    expect(history.present).toBe("v2");
    expect(canRedo(history)).toBe(false);

    // Extra redo at boundary is a no-op
    expect(redoHistory(history)).toBe(history);
  });

  it("clears the redo branch when a new snapshot is pushed after undo", () => {
    let history = createHistory("v0");
    history = pushHistory(history, "v1");
    history = pushHistory(history, "v2");
    history = undoHistory(history);
    expect(canRedo(history)).toBe(true);

    history = pushHistory(history, "v1b");
    expect(history.present).toBe("v1b");
    expect(canRedo(history)).toBe(false);
    expect(history.past).toEqual(["v0", "v1"]);
  });

  it("enforces maxEntries by dropping oldest entries", () => {
    let history = createHistory("v0", 2);
    history = pushHistory(history, "v1");
    history = pushHistory(history, "v2");
    history = pushHistory(history, "v3");

    expect(history.present).toBe("v3");
    expect(history.past).toEqual(["v1", "v2"]);
  });

  it("replaces present without creating an undo entry or clearing future", () => {
    let history = createHistory({ value: 1, selected: "a" });
    history = pushHistory(history, { value: 2, selected: "a" });
    history = undoHistory(history);

    history = replacePresent(history, { value: 1, selected: "b" });
    expect(history.present).toEqual({ value: 1, selected: "b" });
    expect(canUndo(history)).toBe(false);
    expect(canRedo(history)).toBe(true);
  });

  it("ignores pushing identical references", () => {
    const obj = { count: 1 };
    const history = createHistory(obj);
    expect(pushHistory(history, obj)).toBe(history);
  });
});
