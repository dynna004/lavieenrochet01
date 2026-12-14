/**
 * Daftar palet warna benang amigurumi preset (hangat & netral) untuk Phase 6.
 * Dipisah ke file non-komponen agar Fast Refresh Vite/React bekerja optimal.
 */
export interface YarnColorPreset {
  name: string;
  hex: string;
}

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
