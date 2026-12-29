import { loadSavedYarnPalette, SAVED_YARN_PALETTE_STORAGE_KEY, saveYarnPalette } from "../storage";
import { addSavedYarnColor, normalizeHexColor, removeSavedYarnColor } from "./yarnColors";

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

describe("saved yarn color palette & local persistence", () => {
  it("normalizes 3-digit and 6-digit hex colors and rejects invalid strings", () => {
    expect(normalizeHexColor("#F4B8C5")).toBe("#f4b8c5");
    expect(normalizeHexColor(" #abc ")).toBe("#aabbcc");
    expect(normalizeHexColor("pink")).toBeNull();
    expect(normalizeHexColor("#12345")).toBeNull();
  });

  it("saves named colors, updates existing name case-insensitively, and deletes by id", () => {
    const first = addSavedYarnColor([], "  Baby   Pink ", "#F4B8C5");
    expect(first.error).toBeUndefined();
    expect(first.palette).toHaveLength(1);
    expect(first.palette[0].name).toBe("Baby Pink");
    expect(first.palette[0].hex).toBe("#f4b8c5");

    // Same name (different case) updates hex in place without creating duplicates
    const updated = addSavedYarnColor(first.palette, "baby pink", "#f7c9d4");
    expect(updated.palette).toHaveLength(1);
    expect(updated.palette[0].id).toBe(first.palette[0].id);
    expect(updated.palette[0].hex).toBe("#f7c9d4");

    const second = addSavedYarnColor(updated.palette, "Putih Pipi", "#f7f7f7");
    expect(second.palette).toHaveLength(2);

    const blankName = addSavedYarnColor(second.palette, "   ", "#ffffff");
    expect(blankName.error).toBeTruthy();
    expect(blankName.palette).toHaveLength(2);

    const removed = removeSavedYarnColor(second.palette, first.palette[0].id);
    expect(removed).toHaveLength(1);
    expect(removed[0].name).toBe("Putih Pipi");
  });

  it("persists saved palette to storage and ignores malformed/corrupted entries safely", () => {
    const storage = createMemoryStorage();
    const { palette } = addSavedYarnColor([], "Kuning Bebek", "#f5c749");
    expect(saveYarnPalette(palette, storage)).toBe(true);

    const loaded = loadSavedYarnPalette(storage);
    expect(loaded).toEqual(palette);

    // Corrupted JSON falls back cleanly to empty array without throwing
    storage.setItem(SAVED_YARN_PALETTE_STORAGE_KEY, "{broken-json");
    expect(loadSavedYarnPalette(storage)).toEqual([]);

    // Mixed valid + invalid entries keeps only valid normalized swatches
    storage.setItem(
      SAVED_YARN_PALETTE_STORAGE_KEY,
      JSON.stringify([
        { id: "s1", name: "Mint", hex: "#98ff98" },
        { id: "s2", name: "", hex: "#ffffff" },
        { id: "s3", name: "BadHex", hex: "not-hex" },
      ]),
    );
    expect(loadSavedYarnPalette(storage)).toEqual([{ id: "s1", name: "Mint", hex: "#98ff98" }]);
  });
});
