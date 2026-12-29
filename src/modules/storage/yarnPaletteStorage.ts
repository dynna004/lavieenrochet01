/**
 * Adapter penyimpanan lokal (localStorage) untuk Palet Warna Benang Tersimpan pengguna.
 * Tersimpan lintas-proyek di browser lokal agar warna kustom yang sudah diramu & diberi nama
 * dapat dipakai ulang kapan saja di part maupun proyek lain tanpa meramu ulang.
 */
import { MAX_SAVED_YARN_COLORS, normalizeHexColor, type SavedYarnColor } from "../scene/yarnColors";

export const SAVED_YARN_PALETTE_STORAGE_KEY = "amigurumi-3d-studio:yarn-palette:v1";

type StorageReader = Pick<Storage, "getItem">;
type StorageWriter = Pick<Storage, "setItem">;
type StorageRemover = Pick<Storage, "removeItem">;

/** Fallback memori saat berjalan di lingkungan tanpa Web Storage (mis. Node/jsdom tertentu). */
let memoryFallbackRaw: string | null = null;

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

/** Membaca daftar warna palet tersimpan secara aman (mengabaikan entri rusak tanpa melempar error). */
export function loadSavedYarnPalette(storage?: StorageReader | null): SavedYarnColor[] {
  const target = storage === undefined ? getDefaultStorage() : storage;

  try {
    const raw =
      target !== null
        ? target.getItem(SAVED_YARN_PALETTE_STORAGE_KEY)
        : storage === undefined
          ? memoryFallbackRaw
          : null;
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }

    const result: SavedYarnColor[] = [];
    const seenIds = new Set<string>();
    for (const item of parsed) {
      if (result.length >= MAX_SAVED_YARN_COLORS) {
        break;
      }
      if (typeof item !== "object" || item === null || Array.isArray(item)) {
        continue;
      }
      const record = item as Record<string, unknown>;
      const id = typeof record.id === "string" ? record.id.trim() : "";
      const name = typeof record.name === "string" ? record.name.trim() : "";
      const hex = typeof record.hex === "string" ? normalizeHexColor(record.hex) : null;
      if (!id || !name || !hex || seenIds.has(id)) {
        continue;
      }
      seenIds.add(id);
      result.push({ id, name: name.slice(0, 32), hex });
    }
    return result;
  } catch {
    return [];
  }
}

/** Menyimpan daftar palet warna kustom ke localStorage secara aman. */
export function saveYarnPalette(
  palette: SavedYarnColor[],
  storage?: StorageWriter | null,
): boolean {
  const serialized = JSON.stringify(palette);
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) {
    if (storage === undefined) {
      memoryFallbackRaw = serialized;
      return true;
    }
    return false;
  }

  try {
    target.setItem(SAVED_YARN_PALETTE_STORAGE_KEY, serialized);
    return true;
  } catch {
    return false;
  }
}

/** Menghapus seluruh palet warna tersimpan (berguna untuk reset/pengujian). */
export function clearSavedYarnPalette(storage?: StorageRemover | null): void {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (storage === undefined) {
    memoryFallbackRaw = null;
  }
  if (!target) {
    return;
  }
  try {
    if (typeof target.removeItem === "function") {
      target.removeItem(SAVED_YARN_PALETTE_STORAGE_KEY);
    }
  } catch {
    // Abaikan jika browser membatasi akses storage
  }
}
