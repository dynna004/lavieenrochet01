/**
 * Kontrak data murni untuk lapisan geometri 3D (independen dari React dan Three.js).
 * Lapisan ini mengubah hasil validasi pola crochet menjadi profil cincin 2D/3D
 * (`CrossSectionRing` dan `lathePoints`) yang nantinya dirender oleh `src/modules/scene/`.
 */
import type { PartTransform, SafetyEyesConfig, StitchMarkerConfig } from "../parts";
import type { StitchKind, StitchLoop } from "../pattern-domain";
import type { StuffingMode } from "../projects";

/** Status kesiapan geometri untuk 1 bagian atau keseluruhan scene. */
export type GeometryStatus = "empty" | "ready" | "partial" | "unsupported" | "error";

/** Klasifikasi perkiraan bentuk dasar dari profil perubahan jumlah stitch antar-round. */
export type ShapeClassification =
  | "empty"
  | "chain"
  | "flat-sheet"
  | "disc"
  | "bowl"
  | "sphere"
  | "oval"
  | "cylinder"
  | "cone"
  | "tapered"
  | "custom"
  | "unsupported";

/** Jenis operasi per stitch yang diekspansi dalam 1 Round untuk sambungan 3D akurat. */
export type ExpandedStitchOpKind = "normal" | "increase" | "decrease" | "chain";

/** Detail operasi stitch individual termasuk jenis stitch (SC/HDC/DC/SL_ST), rasio tinggi, loop, dan warna. */
export interface ExpandedStitchOperation {
  opKind: ExpandedStitchOpKind;
  stitchKind: StitchKind;
  /** Rasio tinggi relatif terhadap SC (SL_ST: 0.4, SC: 1.0, HDC: 1.5, DC: 2.0). */
  heightMultiplier: number;
  /** Warna benang khusus untuk stitch ini (mewarisi blok puzzle -> repeat -> round). */
  color?: string;
  /** Modifier loop ("FLO" / "BLO") untuk stitch ini (mewarisi blok -> repeat -> round). */
  loop?: StitchLoop;
}

/** Satu cincin penampang (cross-section) yang mewakili 1 Round pada sumbu vertikal Y. */
export interface CrossSectionRing {
  roundNumber: number;
  y: number;
  radius: number;
  stitchCount: number;
  sourceType: "round" | "row";
  /** Urutan operasi stitch terurai (mis. ["normal", "increase", ...]) untuk pemetaan 1→2 INC & 2→1 DEC. */
  operations: ExpandedStitchOpKind[];
  /** Detail operasi stitch terurai beserta jenis stitch & rasio tingginya untuk penskalaan 3D akurat. */
  stitchOperations?: ExpandedStitchOperation[];
  /** Rata-rata rasio tinggi stitch di round ini relatif terhadap SC (1.0 untuk SC, 1.5 HDC, 2.0 DC). */
  averageHeightMultiplier?: number;
  /** Tinggi efektif round dalam satuan unit scene (`stitchHeight * averageHeightMultiplier`). */
  effectiveStitchHeight?: number;
  /** Pergeseran pusat cincin [x, z] akibat distribusi INC/DEC tidak merata (asymmetric shaping). */
  centerOffset?: [number, number];
  /** Kemiringan sumbu lokal [leanX, leanZ] yang terbentuk dari ketimpangan INC/DEC. */
  leanSlope?: [number, number];
  /** Skala elips penampang [scaleX, scaleZ] untuk alas oval dari rantai fondasi (CH); default [1, 1]. */
  ovalScaleXZ?: [number, number];
  /** Bernilai true jika round ini hanya berisi untaian rantai (CH) yang digambar linear sepanjang sumbu X. */
  isChainOnly?: boolean;
  /** Warna benang khusus untuk round ini jika diatur pengguna; kosong berarti ikut warna part. */
  color?: string;
  /** Modifier loop dominan untuk ring ini ("BLO" membentuk crease/tekukan tajam, "FLO" membentuk flare keluar). */
  dominantLoop?: StitchLoop;
  /** Sudut mulai stitch ke-1 (Beginning of Round) pada round ini dalam radian (termasuk geser spiral). */
  startAngleRad?: number;
}

/** Parameter opsional untuk menyesuaikan asumsi dimensi benang/tusukan saat membentuk 3D. */
export interface GeometryProfileOptions {
  /** Perkiraan lebar 1 stitch di sepanjang keliling lingkaran (satuan unit scene). */
  stitchWidth?: number;
  /** Perkiraan panjang langkah antar-round (tinggi efektif stitch). */
  stitchHeight?: number;
  /** Jumlah segmen melingkar untuk kehalusan permukaan LatheGeometry. */
  radialSegments?: number;
  /** Sudut mulai stitch ke-1 pada Round 1 dalam derajat (-180°..+180°). */
  startAngleDeg?: number;
  /** Pergeseran titik awal (spiral drift) per round dalam satuan stitch (-0.5..+0.5). */
  spiralDriftStitches?: number;
  /** Mode bentuk pengisian 3D: otomatis ("auto"), selalu isi dakron ("stuffed"), atau terbuka datar ("open"). */
  stuffingMode?: StuffingMode;
}

/** Hasil pemetaan 1 PatternDocument menjadi data profil geometri 3D. */
export interface PartGeometryData {
  status: GeometryStatus;
  shapeClassification: ShapeClassification;
  rings: CrossSectionRing[];
  /** Pasangan titik [radius, y] berurutan dari bawah ke atas untuk THREE.LatheGeometry. */
  lathePoints: [number, number][];
  radialSegments: number;
  height: number;
  maxRadius: number;
  warnings: string[];
  message?: string;
}

/** Satu bagian siap-render di dalam scene 3D (baik dari mode Part-Based maupun Continuous). */
export interface ScenePartRenderItem {
  id: string;
  name: string;
  color: string;
  safetyEyes?: SafetyEyesConfig;
  stitchMarker?: StitchMarkerConfig;
  visible: boolean;
  transform: PartTransform;
  geometry: PartGeometryData;
}

/** Hasil perakitan seluruh scene 3D untuk satu Project. */
export interface SceneAssemblyData {
  status: GeometryStatus;
  parts: ScenePartRenderItem[];
  visiblePartCount: number;
  renderablePartCount: number;
  warnings: string[];
  message?: string;
}
