/**
 * Utilitas manajemen tema aplikasi (Light / Dark) dengan penyimpanan lokal (localStorage).
 * Otomatis menghormati preferensi tersimpan pengguna, atau fallback ke preferensi sistem OS.
 */

export type ThemeMode = "light" | "dark";

export const THEME_STORAGE_KEY = "amigurumi-3d-studio:theme:v1";

type StorageReader = Pick<Storage, "getItem">;
type StorageWriter = Pick<Storage, "setItem">;
type StorageRemover = Pick<Storage, "removeItem">;

/** Fallback memori saat berjalan di lingkungan tanpa Web Storage (mis. Node/jsdom tertentu). */
let memoryFallbackTheme: ThemeMode | null = null;

function getDefaultStorage(): Storage | null {
  try {
    if (
      typeof window !== "undefined" &&
      window.localStorage &&
      typeof window.localStorage.getItem === "function" &&
      typeof window.localStorage.setItem === "function"
    ) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function isValidThemeMode(value: unknown): value is ThemeMode {
  return value === "light" || value === "dark";
}

export function getInitialTheme(
  storage?: StorageReader | null,
  matchMediaFn?: ((query: string) => { matches: boolean }) | null,
): ThemeMode {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (target) {
    try {
      const saved = target.getItem(THEME_STORAGE_KEY);
      if (isValidThemeMode(saved)) {
        return saved;
      }
    } catch {
      // Abaikan jika browser membatasi akses storage
    }
  } else if (storage === undefined && memoryFallbackTheme !== null) {
    return memoryFallbackTheme;
  }

  const resolvedMatchMedia =
    matchMediaFn !== undefined
      ? matchMediaFn
      : typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia.bind(window)
        : null;

  try {
    if (resolvedMatchMedia?.("(prefers-color-scheme: dark)")?.matches) {
      return "dark";
    }
  } catch {
    // Fallback aman ke mode terang
  }

  return "light";
}

export function saveThemePreference(theme: ThemeMode, storage?: StorageWriter | null): boolean {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) {
    if (storage === undefined) {
      memoryFallbackTheme = theme;
      return true;
    }
    return false;
  }
  try {
    target.setItem(THEME_STORAGE_KEY, theme);
    return true;
  } catch {
    return false;
  }
}

export function clearThemePreference(storage?: StorageRemover | null): void {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (storage === undefined) {
    memoryFallbackTheme = null;
  }
  if (!target) {
    return;
  }
  try {
    if (typeof target.removeItem === "function") {
      target.removeItem(THEME_STORAGE_KEY);
    }
  } catch {
    // Abaikan jika browser membatasi akses storage
  }
}

export function applyThemeToDocument(theme: ThemeMode, rootElement?: HTMLElement | null): void {
  const root =
    rootElement !== undefined
      ? rootElement
      : typeof document !== "undefined"
        ? document.documentElement
        : null;

  if (!root) {
    return;
  }

  root.classList.toggle("dark", theme === "dark");
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
}
