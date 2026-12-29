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

/** Satuan panjang fisik untuk alat ukur tinggi & dimensi asli amigurumi. */
export type MeasurementUnit = "cm" | "mm" | "in";

/** Cakupan pengukuran 3D: seluruh rakitan part yang tampil atau hanya part aktif. */
export type MeasurementScope = "assembly" | "active-part";

/**
 * Tinggi fisik 1 tusukan SC bawaan (mm) yang terkalibrasi ke referensi anak ayam 20 round = 4.2 cm
 * (tinggi scene 2.7609 unit × 1.521243 cm/unit = 4.20 cm; 0.192 unit/SC × 1.521243 × 10 ≈ 2.9208 mm/SC).
 */
export const DEFAULT_SC_HEIGHT_MM = 2.9208;

export interface MeasurementConfig {
  /** Menampilkan penggaris tinggi 3D (vertical caliper) & panel ringkasan dimensi di viewport. */
  showRuler: boolean;
  /** Satuan tampilan ukuran fisik (default: "cm"). */
  unit: MeasurementUnit;
  /** Tinggi fisik 1 tusukan SC dalam milimeter (mm) untuk kalibrasi gauge benang/hakpen. */
  scHeightMm: number;
  /** Cakupan pengukuran: seluruh rakitan part ("assembly") atau part aktif ("active-part"). */
  scope: MeasurementScope;
}

export const DEFAULT_MEASUREMENT_CONFIG: MeasurementConfig = {
  showRuler: false,
  unit: "cm",
  scHeightMm: DEFAULT_SC_HEIGHT_MM,
  scope: "assembly",
};

export interface ProjectAppearance {
  defaultColor: string;
  safetyEyes?: SafetyEyesConfig;
  stitchMarker?: StitchMarkerConfig;
  stuffingMode?: StuffingMode;
  measurement?: MeasurementConfig;
  /** Jika true, orientasi mode Continuous dibalik (Round 1 di bawah, bukan di atas). */
  continuousUpsideDown?: boolean;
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
