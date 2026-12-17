/**
 * Kontrak data utama untuk entitas `Project` yang disimpan di IndexedDB.
 * `CURRENT_SCHEMA_VERSION` dinaikkan setiap kali ada perubahan struktur data tersimpan.
 */
import type { AmigurumiPart, SafetyEyesConfig, StitchMarkerConfig } from "../parts";
import type { PatternDocument } from "../pattern-domain";

export const CURRENT_SCHEMA_VERSION = 1;

/** Mode konstruksi: bagian terpisah (Head, Body, dll.) atau satu pola berkelanjutan. */
export type ConstructionMode = "part-based" | "continuous";

/**
 * Mode pengisian/pembentukan volume 3D:
 * - `"auto"`: otomatis (alas datar jika hanya INC/SC terbuka; bulat dakron jika sudah ada DEC penutup).
 * - `"stuffed"`: selalu membulatkan kubah `MR` seolah terisi dakron (cocok saat mengetik pola amigurumi tahap demi tahap sebelum `DEC`).
 * - `"open"`: selalu beralas datar terbuka seperti mangkok/wadah/keranjang.
 */
export type StuffingMode = "auto" | "stuffed" | "open";

export interface ProjectAppearance {
  defaultColor: string;
  safetyEyes?: SafetyEyesConfig;
  stitchMarker?: StitchMarkerConfig;
  stuffingMode?: StuffingMode;
}

export interface Project {
  id: string;
  name: string;
  description?: string;
  constructionMode: ConstructionMode;
  parts: AmigurumiPart[];
  continuousPattern?: PatternDocument;
  appearance: ProjectAppearance;
  schemaVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateProjectInput {
  name: string;
  description?: string;
  constructionMode: ConstructionMode;
}
