import { describe, expect, it } from "vitest";
import {
  applyThemeToDocument,
  clearThemePreference,
  getInitialTheme,
  saveThemePreference,
  THEME_STORAGE_KEY,
} from "./theme";

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

describe("theme utilities", () => {
  it("reads persisted dark or light preference from storage", () => {
    const darkStorage = createMemoryStorage({ [THEME_STORAGE_KEY]: "dark" });
    const lightStorage = createMemoryStorage({ [THEME_STORAGE_KEY]: "light" });

    expect(getInitialTheme(darkStorage, () => ({ matches: false }))).toBe("dark");
    expect(getInitialTheme(lightStorage, () => ({ matches: true }))).toBe("light");
  });

  it("falls back to prefers-color-scheme when storage is empty or malformed", () => {
    const emptyStorage = createMemoryStorage();
    const invalidStorage = createMemoryStorage({ [THEME_STORAGE_KEY]: "sepia" });

    expect(getInitialTheme(emptyStorage, () => ({ matches: true }))).toBe("dark");
    expect(getInitialTheme(emptyStorage, () => ({ matches: false }))).toBe("light");
    expect(getInitialTheme(invalidStorage, () => ({ matches: true }))).toBe("dark");
    expect(getInitialTheme(null, null)).toBe("light");
  });

  it("persists and clears theme preference safely", () => {
    const storage = createMemoryStorage();

    expect(saveThemePreference("dark", storage)).toBe(true);
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe("dark");

    clearThemePreference(storage);
    expect(storage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(saveThemePreference("dark", null)).toBe(false);
  });

  it("applies dark class, data-theme, and color-scheme to the document root", () => {
    const root = document.createElement("html");

    applyThemeToDocument("dark", root);
    expect(root.classList.contains("dark")).toBe(true);
    expect(root.dataset.theme).toBe("dark");
    expect(root.style.colorScheme).toBe("dark");

    applyThemeToDocument("light", root);
    expect(root.classList.contains("dark")).toBe(false);
    expect(root.dataset.theme).toBe("light");
    expect(root.style.colorScheme).toBe("light");
  });
});
