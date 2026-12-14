/**
 * Kontrak data murni untuk lapisan geometri 3D (independen dari React dan Three.js).
 * Lapisan ini mengubah hasil validasi pola crochet menjadi profil cincin 2D/3D
 * (`CrossSectionRing` dan `lathePoints`) yang nantinya dirender oleh `src/modules/scene/`.
 */
import type { PartTransform } from "../parts";

/** Status kesiapan geometri untuk 1 bagian atau keseluruhan scene. */
export type GeometryStatus = "empty" | "ready" | "partial" | "unsupported" | "error";

/** Klasifikasi perkiraan bentuk dasar dari profil perubahan jumlah stitch antar-round. */
export type ShapeClassification =
  "empty" | "sphere" | "oval" | "cylinder" | "cone" | "tapered" | "custom" | "unsupported";

/** Satu cincin penampang (cross-section) yang mewakili 1 Round pada sumbu vertikal Y. */
export interface CrossSectionRing {
  roundNumber: number;
  y: number;
  radius: number;
  stitchCount: number;
  sourceType: "round" | "row";
}

/** Parameter opsional untuk menyesuaikan asumsi dimensi benang/tusukan saat membentuk 3D. */
export interface GeometryProfileOptions {
  /** Perkiraan lebar 1 stitch di sepanjang keliling lingkaran (satuan unit scene). */
  stitchWidth?: number;
  /** Perkiraan panjang langkah antar-round (tinggi efektif stitch). */
  stitchHeight?: number;
  /** Jumlah segmen melingkar untuk kehalusan permukaan LatheGeometry. */
  radialSegments?: number;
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
