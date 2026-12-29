/**
 * Daftar palet warna benang amigurumi preset (hangat & netral) serta operasi murni
 * untuk palet warna kustom tersimpan pengguna (tanpa perlu meramu ulang warna).
 * Dipisah ke file non-komponen agar Fast Refresh Vite/React bekerja optimal.
 */
import { createId } from "../../shared";

export interface YarnColorPreset {
  name: string;
  hex: string;
}

export interface SavedYarnColor {
  id: string;
  name: string;
  hex: string;
}

/** ID `<datalist>` global agar picker warna per-round & per-blok ikut menampilkan palet tersimpan. */
export const YARN_PALETTE_DATALIST_ID = "amigurumi-yarn-palette-list";

export const MAX_SAVED_YARN_COLORS = 60;

export const YARN_COLOR_PRESETS: YarnColorPreset[] = [
  { name: "Terracotta", hex: "#d97757" },
  { name: "Sage", hex: "#7b9e89" },
  { name: "Honey", hex: "#d4a373" },
  { name: "Dusty Blue", hex: "#8e9aaf" },
  { name: "Rose", hex: "#c97b84" },
  { name: "Cream", hex: "#f3e8d2" },
  { name: "Cocoa", hex: "#7f5539" },
  { name: "Mustard", hex: "#e09f3e" },
  { name: "Lavender", hex: "#9d8189" },
  { name: "Charcoal", hex: "#4a4e69" },
];

/** Menormalkan input warna hex (`#rgb` atau `#rrggbb`) menjadi `#rrggbb` huruf kecil, atau `null` jika tidak valid. */
export function normalizeHexColor(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(trimmed)) {
    return trimmed;
  }
  if (/^#[0-9a-f]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return null;
}

export interface SaveYarnColorResult {
  palette: SavedYarnColor[];
  saved?: SavedYarnColor;
  error?: string;
}

/**
 * Menyimpan warna kustom baru beserta namanya ke daftar palet.
 * Jika nama yang sama (case-insensitive) sudah ada, nilai warnanya diperbarui di tempat
 * agar tidak menimbulkan duplikat membingungkan.
 */
export function addSavedYarnColor(
  palette: SavedYarnColor[],
  rawName: string,
  rawHex: string,
): SaveYarnColorResult {
  const name = rawName.trim().replace(/\s+/g, " ");
  if (!name) {
    return { palette, error: "Enter a name for this color." };
  }
  if (name.length > 32) {
    return { palette, error: "Color name must be 32 characters or fewer." };
  }

  const hex = normalizeHexColor(rawHex);
  if (!hex) {
    return { palette, error: "Enter a valid hex color (e.g. #f4b8c5)." };
  }

  const existingIndex = palette.findIndex(
    (entry) => entry.name.toLowerCase() === name.toLowerCase(),
  );
  if (existingIndex >= 0) {
    const updated: SavedYarnColor = {
      ...palette[existingIndex],
      name,
      hex,
    };
    const nextPalette = palette.map((entry, idx) => (idx === existingIndex ? updated : entry));
    return { palette: nextPalette, saved: updated };
  }

  if (palette.length >= MAX_SAVED_YARN_COLORS) {
    return {
      palette,
      error: `Saved palette limit reached (${MAX_SAVED_YARN_COLORS} colors). Remove an unused color first.`,
    };
  }

  const created: SavedYarnColor = {
    id: createId("swatch"),
    name,
    hex,
  };
  return {
    palette: [...palette, created],
    saved: created,
  };
}

/** Menghapus 1 warna tersimpan dari palet berdasarkan `id`. */
export function removeSavedYarnColor(palette: SavedYarnColor[], id: string): SavedYarnColor[] {
  return palette.filter((entry) => entry.id !== id);
}
