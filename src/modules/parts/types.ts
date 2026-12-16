import type { PatternDocument } from "../pattern-domain";

export type Vector3Tuple = [number, number, number];

export interface PartTransform {
  position: Vector3Tuple;
  rotation: Vector3Tuple;
  scale: Vector3Tuple;
}

/**
 * Konfigurasi sepasang mata amigurumi (Safety Eyes) yang menempel otomatis di permukaan 3D part.
 * Disimpan di `appearance` agar terpisah dari pola rajutan (`PatternDocument`) dan otomatis
 * tersimpan ke IndexedDB serta ikut mendukung Undo/Redo.
 */
export interface SafetyEyesConfig {
  enabled: boolean;
  /** Nomor round/row tempat mata dipasang (1-based). */
  roundNumber: number;
  /** Jarak antar kedua mata dalam satuan jumlah stitch (mis. 4–8 stitch terpisah). */
  stitchSpacing: number;
  /** Diameter mata safety eyes dalam milimeter (6, 8, 10, 12, 14 mm). */
  sizeMm: number;
  /** Warna dasar bola mata (default hitam mengilap "#141414"). */
  color: string;
  /** Arah menghadap wajah pada sumbu Y dalam derajat (0° = menghadap kamera depan +Z). */
  facingAngleDeg: number;
}

export const DEFAULT_SAFETY_EYES: SafetyEyesConfig = {
  enabled: false,
  roundNumber: 5,
  stitchSpacing: 5,
  sizeMm: 10,
  color: "#141414",
  facingAngleDeg: 0,
};

/**
 * Konfigurasi Titik Awal Round (Beginning of Round / Stitch Marker) dan pergeseran spiral per round.
 * Mengatur sudut mulai stitch ke-1, geser spiral per round (seperti rajutan spiral amigurumi nyata),
 * serta tampilan pin penanda rajutan & garis titik awal di viewport 3D.
 */
export interface StitchMarkerConfig {
  /** Menampilkan pin penanda rajutan (stitch marker) & garis titik awal round di 3D. */
  showMarker: boolean;
  /** Sudut mulai stitch ke-1 pada Round 1 dalam derajat (-180°..+180°; 0° = sumbu +X). */
  startAngleDeg: number;
  /**
   * Pergeseran titik awal (spiral drift) per round dalam satuan jumlah stitch (-0.5..+0.5).
   * `0` = sejajar lurus (joined round), `+0.25` = spiral alami ke kanan, `-0.25` = spiral ke kiri.
   */
  spiralDriftStitches: number;
  /** Warna pin penanda rajutan 3D (default merah cerah "#ef4444"). */
  markerColor: string;
}

export const DEFAULT_STITCH_MARKER: StitchMarkerConfig = {
  showMarker: false,
  startAngleDeg: 0,
  spiralDriftStitches: 0,
  markerColor: "#ef4444",
};

export interface PartAppearance {
  color: string;
  safetyEyes?: SafetyEyesConfig;
  stitchMarker?: StitchMarkerConfig;
}

export interface AmigurumiPart {
  id: string;
  name: string;
  pattern: PatternDocument;
  transform: PartTransform;
  appearance: PartAppearance;
  order: number;
  visible: boolean;
}

export const SUGGESTED_PART_NAMES = ["Head", "Body", "Arm", "Leg", "Ear", "Tail"] as const;

export const DEFAULT_PART_COLORS = [
  "#d97757",
  "#7b9e89",
  "#d4a373",
  "#8e9aaf",
  "#c97b84",
  "#b08968",
] as const;
