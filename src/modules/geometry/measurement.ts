/**
 * Modul perhitungan ukuran fisik (Real-World Height & Size Measurement) murni untuk Amigurumi 3D Studio.
 * Independen dari React dan Three.js agar mudah diuji unit test.
 *
 * Kalibrasi default:
 * - Di lapisan geometri (`patternToGeometry.ts`), tinggi 1 round SC standar = `0.192` unit scene.
 * - Pola referensi anak ayam 20 round (`Round 1: MR 6 SC` .. `Round 20: 6 DEC`) menghasilkan
 *   tinggi 3D `2.7609` unit scene.
 * - Dengan kalibrasi bawaan `DEFAULT_SC_HEIGHT_MM = 2.9208` mm per SC (`1.521243 cm/unit`),
 *   pola anak ayam 20 round terukur tepat **4.2 cm** (sesuai ukuran fisik katun / hakpen 2.0 mm).
 * - Pengguna dapat mengganti preset benang/hakpen atau melakukan kalibrasi langsung dari tinggi
 *   hasil rajutan nyata mereka sendiri.
 */
import type { PartTransform } from "../parts";
import {
  DEFAULT_MEASUREMENT_CONFIG,
  DEFAULT_SC_HEIGHT_MM,
  type MeasurementConfig,
  type MeasurementScope,
  type MeasurementUnit,
} from "../projects/types";
import { sliceLathePointsByRounds } from "./stitchInstances";
import type { PartGeometryData, SceneAssemblyData, ScenePartRenderItem } from "./types";

/** Tinggi 1 round SC standar di ruang koordinat 3D (`DEFAULT_STITCH_HEIGHT` pada patternToGeometry). */
export const SCENE_UNIT_SC_HEIGHT = 0.192;
/** Lebar 1 stitch SC standar di ruang koordinat 3D (`DEFAULT_STITCH_WIDTH` pada patternToGeometry). */
export const SCENE_UNIT_SC_WIDTH = 0.19;

export const MIN_SC_HEIGHT_MM = 1.0;
export const MAX_SC_HEIGHT_MM = 25.0;

/** Preset ketebalan benang & ukuran hakpen umum beserta perkiraan tinggi 1 SC (mm). */
export interface YarnGaugePreset {
  id: string;
  label: string;
  shortLabel: string;
  hookSizeLabel: string;
  scHeightMm: number;
}

export const YARN_GAUGE_PRESETS: readonly YarnGaugePreset[] = [
  {
    id: "lace-1.5",
    label: "Lace / Katun Tipis (1.5 mm)",
    shortLabel: "1.5mm",
    hookSizeLabel: "1.5 mm",
    scHeightMm: 2.2,
  },
  {
    id: "fine-2.0",
    label: "Mini Cotton 2.0mm (Anak Ayam 4.2 cm)",
    shortLabel: "2.0mm",
    hookSizeLabel: "2.0 mm",
    scHeightMm: DEFAULT_SC_HEIGHT_MM,
  },
  {
    id: "sport-2.5",
    label: "Sport / Milk Cotton 4-ply (2.5 mm)",
    shortLabel: "2.5mm",
    hookSizeLabel: "2.5 mm",
    scHeightMm: 3.6,
  },
  {
    id: "dk-3.0",
    label: "DK / Milk Cotton 5-ply (3.0 mm)",
    shortLabel: "3.0mm",
    hookSizeLabel: "3.0 mm",
    scHeightMm: 4.3,
  },
  {
    id: "worsted-4.0",
    label: "Worsted / Acrylic (4.0 mm)",
    shortLabel: "4.0mm",
    hookSizeLabel: "4.0 mm",
    scHeightMm: 5.2,
  },
  {
    id: "chenille-5.0",
    label: "Chenille / Velvet (5.0 mm)",
    shortLabel: "5.0mm",
    hookSizeLabel: "5.0 mm",
    scHeightMm: 7.2,
  },
];

export interface BoundingBox3D {
  min: [number, number, number];
  max: [number, number, number];
}

export interface HeightRulerTick {
  /** Koordinat vertikal Y pada ruang 3D scene. */
  y: number;
  /** Nilai jarak dari dasar dalam satuan aktif (`cm`, `mm`, atau `in`). */
  valueInUnit: number;
  /** True untuk garis skala utama (mis. setiap 1 cm / 5 cm / 1 in). */
  isMajor: boolean;
}

export interface HeightRulerOverlayData {
  /** Posisi X batang penggaris vertikal (sedikit di kanan sisi terluar model). */
  rulerX: number;
  /** Posisi Z batang penggaris vertikal (sejajar pusat kedalaman model). */
  rulerZ: number;
  /** Titik awal X garis bantu horizontal dari sumbu tengah model menuju penggaris. */
  guideStartX: number;
  /** Batas bawah (dasar) pengukuran pada sumbu Y scene. */
  minY: number;
  /** Batas atas (puncak) pengukuran pada sumbu Y scene. */
  maxY: number;
  /** Daftar garis skala terkalibrasi sepanjang batang penggaris. */
  ticks: HeightRulerTick[];
}

export interface SceneMeasurementOptions {
  config?: Partial<MeasurementConfig>;
  activePartId?: string | null;
  maxVisibleRounds?: number;
  /** Batas awal round opsional (inklusif) untuk mengukur sebagian tinggi part aktif/continuous. */
  fromRound?: number;
  /** Batas akhir round opsional (inklusif) untuk mengukur sebagian tinggi part aktif/continuous. */
  toRound?: number;
}

export interface SceneMeasurementResult {
  hasMeasurement: boolean;
  scope: MeasurementScope;
  targetLabel: string;
  unit: MeasurementUnit;
  /** Tinggi vertikal dalam unit scene 3D. */
  heightUnits: number;
  /** Lebar horizontal (sumbu X) dalam unit scene 3D. */
  widthUnits: number;
  /** Kedalaman (sumbu Z) dalam unit scene 3D. */
  depthUnits: number;
  /** Perkiraan tinggi fisik asli dalam sentimeter (cm). */
  heightCm: number;
  /** Perkiraan lebar fisik asli dalam sentimeter (cm). */
  widthCm: number;
  /** Perkiraan kedalaman fisik asli dalam sentimeter (cm). */
  depthCm: number;
  /** Teks tinggi siap-tampil dalam satuan aktif (mis. "4.2 cm", "42.0 mm", "1.65 in"). */
  formattedHeight: string;
  formattedWidth: string;
  formattedDepth: string;
  /** Faktor skala aktif: berapa sentimeter per 1 unit scene 3D. */
  cmPerUnit: number;
  /** Tinggi fisik 1 SC aktif dalam milimeter (mm). */
  scHeightMm: number;
  /** Perkiraan kerapatan baris per 10 cm (rows / 10 cm). */
  rowsPer10Cm: number;
  /** Perkiraan kerapatan tusukan per 10 cm (stitches / 10 cm). */
  stitchesPer10Cm: number;
  /** Label rentang round yang diukur jika pengukuran terbatas pada 1 part (mis. "R1–R20"). */
  roundRangeLabel?: string;
  /** Bounding box dunia 3D hasil pengukuran. */
  worldBounds: BoundingBox3D | null;
  /** Geometri batang penggaris & skala tick untuk dirender di viewport 3D. */
  rulerOverlay: HeightRulerOverlayData | null;
  /** Pengingat bahwa ukuran fisik bersifat aproksimasi tergantung benang, hakpen, tarikan, & dakron. */
  disclaimer: string;
}

const MEASUREMENT_DISCLAIMER =
  "Estimated size based on stitch gauge; actual height varies with yarn, hook size, tension, and stuffing.";

export function clampScHeightMm(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_SC_HEIGHT_MM;
  }
  return Math.min(MAX_SC_HEIGHT_MM, Math.max(MIN_SC_HEIGHT_MM, value));
}

/** Mengonversi tinggi fisik 1 SC (mm) menjadi faktor skala `cm / unit scene`. */
export function scHeightMmToCmPerUnit(scHeightMm: number): number {
  const safeMm = clampScHeightMm(scHeightMm);
  return safeMm / 10 / SCENE_UNIT_SC_HEIGHT;
}

/**
 * Menghitung `scHeightMm` baru berdasarkan tinggi fisik nyata yang diukur pengguna
 * pada model 3D saat ini (kalibrasi langsung dari penggaris fisik).
 */
export function calibrateScHeightMmFromTargetCm(
  measuredSceneHeight: number,
  targetHeightCm: number,
): number | null {
  if (
    !Number.isFinite(measuredSceneHeight) ||
    !Number.isFinite(targetHeightCm) ||
    measuredSceneHeight <= 0.0001 ||
    targetHeightCm <= 0
  ) {
    return null;
  }
  const cmPerUnit = targetHeightCm / measuredSceneHeight;
  const rawScHeightMm = cmPerUnit * SCENE_UNIT_SC_HEIGHT * 10;
  return Number(clampScHeightMm(rawScHeightMm).toFixed(4));
}

export function cmToUnitValue(cm: number, unit: MeasurementUnit): number {
  switch (unit) {
    case "mm":
      return cm * 10;
    case "in":
      return cm / 2.54;
    default:
      return cm;
  }
}

export function unitValueToCm(value: number, unit: MeasurementUnit): number {
  switch (unit) {
    case "mm":
      return value / 10;
    case "in":
      return value * 2.54;
    default:
      return value;
  }
}

export function formatRealLength(cm: number, unit: MeasurementUnit): string {
  const safeCm = Number.isFinite(cm) && cm > 0 ? cm : 0;
  switch (unit) {
    case "mm":
      return `${(safeCm * 10).toFixed(1)} mm`;
    case "in":
      return `${(safeCm / 2.54).toFixed(2)} in`;
    default:
      return safeCm > 0 && safeCm < 1 ? `${safeCm.toFixed(2)} cm` : `${safeCm.toFixed(1)} cm`;
  }
}

export interface PartLocalBoundsOptions {
  maxVisibleRounds?: number;
  fromRound?: number;
  toRound?: number;
}

/**
 * Menghitung bounding box lokal `[min, max]` suatu `PartGeometryData` di ruang lokal part,
 * menghormati `maxVisibleRounds` (Round Growth Slider) serta rentang `fromRound..toRound`.
 */
export function computePartLocalBounds(
  geometry: PartGeometryData,
  options: PartLocalBoundsOptions = {},
): { bounds: BoundingBox3D; startRound: number; endRound: number } | null {
  if (
    (geometry.status !== "ready" && geometry.status !== "partial") ||
    geometry.rings.length === 0
  ) {
    return null;
  }

  const visibleRings =
    options.maxVisibleRounds !== undefined
      ? geometry.rings.slice(0, Math.max(0, options.maxVisibleRounds))
      : geometry.rings;

  if (visibleRings.length === 0) {
    return null;
  }

  const isChain = geometry.shapeClassification === "chain";
  const isFlatSheet = geometry.shapeClassification === "flat-sheet";

  const candidateRings = isChain ? visibleRings : visibleRings.filter((ring) => !ring.isChainOnly);

  if (candidateRings.length === 0) {
    return null;
  }

  const minAvailRound = candidateRings[0].roundNumber;
  const maxAvailRound = candidateRings[candidateRings.length - 1].roundNumber;

  let selectedRings = candidateRings;
  if (options.fromRound !== undefined || options.toRound !== undefined) {
    const rawFrom = options.fromRound ?? minAvailRound;
    const rawTo = options.toRound ?? maxAvailRound;
    const clampedStart = Math.max(minAvailRound, Math.min(rawFrom, rawTo));
    const clampedEnd = Math.min(maxAvailRound, Math.max(rawFrom, rawTo));
    const filtered = candidateRings.filter(
      (ring) => ring.roundNumber >= clampedStart && ring.roundNumber <= clampedEnd,
    );
    if (filtered.length > 0) {
      selectedRings = filtered;
    }
  }

  const firstSelected = selectedRings[0];
  const lastSelected = selectedRings[selectedRings.length - 1];
  const isFullBottom = firstSelected === candidateRings[0];
  const isFullTop = lastSelected === candidateRings[candidateRings.length - 1];

  const firstHalfH =
    (firstSelected.effectiveStitchHeight ??
      (isChain ? SCENE_UNIT_SC_HEIGHT * 0.55 : SCENE_UNIT_SC_HEIGHT)) * 0.5;
  const lastHalfH =
    (lastSelected.effectiveStitchHeight ??
      (isChain ? SCENE_UNIT_SC_HEIGHT * 0.55 : SCENE_UNIT_SC_HEIGHT)) * 0.5;

  let minY: number;
  let maxY: number;
  let minX: number;
  let maxX: number;
  let minZ: number;
  let maxZ: number;

  if (isFlatSheet || isChain) {
    minY = firstSelected.y - firstHalfH;
    maxY = lastSelected.y + lastHalfH;
    const maxHalfW = Math.max(...selectedRings.map((ring) => ring.radius), 0.05);
    const halfDepth = isFlatSheet ? 0.058 : 0.048;
    minX = -maxHalfW;
    maxX = maxHalfW;
    minZ = -halfDepth;
    maxZ = halfDepth;
  } else {
    const slicedLathe = sliceLathePointsByRounds(geometry, options.maxVisibleRounds);
    const latheYs = slicedLathe.map((pt) => pt[1]);
    const fullMinY = latheYs.length >= 2 ? Math.min(...latheYs) : firstSelected.y - firstHalfH;
    const fullMaxY = latheYs.length >= 2 ? Math.max(...latheYs) : lastSelected.y + lastHalfH;

    minY = isFullBottom ? fullMinY : firstSelected.y - firstHalfH;
    maxY = isFullTop ? fullMaxY : lastSelected.y + lastHalfH;

    minX = Infinity;
    maxX = -Infinity;
    minZ = Infinity;
    maxZ = -Infinity;
    for (const ring of selectedRings) {
      const [cx, cz] = ring.centerOffset ?? [0, 0];
      const [sx, sz] = ring.ovalScaleXZ ?? [1, 1];
      const rx = ring.radius * sx;
      const rz = ring.radius * sz;
      minX = Math.min(minX, cx - rx);
      maxX = Math.max(maxX, cx + rx);
      minZ = Math.min(minZ, cz - rz);
      maxZ = Math.max(maxZ, cz + rz);
    }

    if (!Number.isFinite(minX)) {
      minX = -geometry.maxRadius;
      maxX = geometry.maxRadius;
      minZ = -geometry.maxRadius;
      maxZ = geometry.maxRadius;
    }
  }

  if (minY > maxY) {
    const mid = (minY + maxY) / 2;
    minY = mid;
    maxY = mid;
  }

  return {
    bounds: {
      min: [Number(minX.toFixed(4)), Number(minY.toFixed(4)), Number(minZ.toFixed(4))],
      max: [Number(maxX.toFixed(4)), Number(maxY.toFixed(4)), Number(maxZ.toFixed(4))],
    },
    startRound: firstSelected.roundNumber,
    endRound: lastSelected.roundNumber,
  };
}

/**
 * Mentransformasi bounding box lokal part (scale → rotasi Euler XYZ Three.js → translasi)
 * menjadi axis-aligned bounding box (AABB) pada koordinat dunia 3D.
 */
export function transformBoundingBox(
  bounds: BoundingBox3D,
  transform: PartTransform,
): BoundingBox3D {
  const [sx, sy, sz] = transform.scale;
  const [rx, ry, rz] = transform.rotation;
  const [tx, ty, tz] = transform.position;

  // Matriks rotasi Euler orde 'XYZ' persis seperti Three.js Matrix4.makeRotationFromEuler
  const a = Math.cos(rx);
  const b = Math.sin(rx);
  const c = Math.cos(ry);
  const d = Math.sin(ry);
  const e = Math.cos(rz);
  const f = Math.sin(rz);

  const ae = a * e;
  const af = a * f;
  const be = b * e;
  const bf = b * f;

  const m00 = c * e;
  const m01 = -c * f;
  const m02 = d;
  const m10 = af + be * d;
  const m11 = ae - bf * d;
  const m12 = -b * c;
  const m20 = bf - ae * d;
  const m21 = be + af * d;
  const m22 = a * c;

  const xs = [bounds.min[0], bounds.max[0]];
  const ys = [bounds.min[1], bounds.max[1]];
  const zs = [bounds.min[2], bounds.max[2]];

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  for (const lx of xs) {
    for (const ly of ys) {
      for (const lz of zs) {
        const vx = lx * sx;
        const vy = ly * sy;
        const vz = lz * sz;

        const wx = m00 * vx + m01 * vy + m02 * vz + tx;
        const wy = m10 * vx + m11 * vy + m12 * vz + ty;
        const wz = m20 * vx + m21 * vy + m22 * vz + tz;

        if (wx < minX) minX = wx;
        if (wy < minY) minY = wy;
        if (wz < minZ) minZ = wz;
        if (wx > maxX) maxX = wx;
        if (wy > maxY) maxY = wy;
        if (wz > maxZ) maxZ = wz;
      }
    }
  }

  return {
    min: [Number(minX.toFixed(4)), Number(minY.toFixed(4)), Number(minZ.toFixed(4))],
    max: [Number(maxX.toFixed(4)), Number(maxY.toFixed(4)), Number(maxZ.toFixed(4))],
  };
}

function buildRulerOverlay(
  worldBounds: BoundingBox3D,
  cmPerUnit: number,
  unit: MeasurementUnit,
): HeightRulerOverlayData {
  const minY = worldBounds.min[1];
  const maxY = worldBounds.max[1];
  const heightUnits = Math.max(0, maxY - minY);
  const heightCm = heightUnits * cmPerUnit;

  const centerX = (worldBounds.min[0] + worldBounds.max[0]) / 2;
  const centerZ = (worldBounds.min[2] + worldBounds.max[2]) / 2;
  const rulerX = Number((worldBounds.max[0] + 0.34).toFixed(4));

  // Tentukan interval garis skala (minor & major) agar selalu terbaca rapi di 3D
  let minorStepCm: number;
  let majorEvery: number;
  if (unit === "in") {
    const heightIn = heightCm / 2.54;
    if (heightIn <= 6) {
      minorStepCm = 0.25 * 2.54;
      majorEvery = 4;
    } else if (heightIn <= 16) {
      minorStepCm = 0.5 * 2.54;
      majorEvery = 2;
    } else {
      minorStepCm = 1.0 * 2.54;
      majorEvery = 5;
    }
  } else if (heightCm <= 12) {
    minorStepCm = 0.5;
    majorEvery = 2; // major tiap 1 cm
  } else if (heightCm <= 30) {
    minorStepCm = 1.0;
    majorEvery = 5; // major tiap 5 cm
  } else {
    minorStepCm = 2.0;
    majorEvery = 5; // major tiap 10 cm
  }

  const ticks: HeightRulerTick[] = [];
  if (heightCm > 0.001 && cmPerUnit > 0.0001) {
    const totalSteps = Math.min(80, Math.floor(heightCm / minorStepCm));
    for (let step = 0; step <= totalSteps; step += 1) {
      const distCm = step * minorStepCm;
      const y = Number((minY + distCm / cmPerUnit).toFixed(4));
      if (y > maxY + 0.0005) {
        break;
      }
      ticks.push({
        y,
        valueInUnit: Number(cmToUnitValue(distCm, unit).toFixed(2)),
        isMajor: step % majorEvery === 0,
      });
    }
  }

  return {
    rulerX,
    rulerZ: Number(centerZ.toFixed(4)),
    guideStartX: Number(centerX.toFixed(4)),
    minY,
    maxY,
    ticks,
  };
}

function isRenderablePart(part: ScenePartRenderItem): boolean {
  return (
    part.visible &&
    (part.geometry.status === "ready" || part.geometry.status === "partial") &&
    part.geometry.rings.length > 0
  );
}

/**
 * Menghitung ukuran fisik lengkap (tinggi, lebar, kedalaman dalam cm/mm/in) serta data
 * penggaris 3D dari `SceneAssemblyData`.
 */
export function computeSceneMeasurement(
  assembly: SceneAssemblyData,
  options: SceneMeasurementOptions = {},
): SceneMeasurementResult {
  const unit: MeasurementUnit = options.config?.unit ?? DEFAULT_MEASUREMENT_CONFIG.unit;
  const scope: MeasurementScope = options.config?.scope ?? DEFAULT_MEASUREMENT_CONFIG.scope;
  const scHeightMm = clampScHeightMm(
    options.config?.scHeightMm ?? DEFAULT_MEASUREMENT_CONFIG.scHeightMm,
  );
  const cmPerUnit = scHeightMmToCmPerUnit(scHeightMm);

  const scWidthMm = scHeightMm * (SCENE_UNIT_SC_WIDTH / SCENE_UNIT_SC_HEIGHT);
  const rowsPer10Cm = Number((100 / scHeightMm).toFixed(1));
  const stitchesPer10Cm = Number((100 / scWidthMm).toFixed(1));

  const renderableParts = assembly.parts.filter(isRenderablePart);

  // Pilih daftar part target berdasarkan scope ("assembly" vs "active-part")
  const isSingleContinuous = assembly.parts.length === 1 && assembly.parts[0].id === "continuous";

  let targetParts: ScenePartRenderItem[];
  let targetLabel: string;

  if (scope === "active-part" && !isSingleContinuous && options.activePartId) {
    const matched = renderableParts.find((part) => part.id === options.activePartId);
    targetParts = matched ? [matched] : [];
    targetLabel = matched ? matched.name : "Active Part";
  } else {
    targetParts = renderableParts;
    targetLabel =
      renderableParts.length === 1
        ? renderableParts[0].name
        : `All Parts (${renderableParts.length})`;
  }

  if (targetParts.length === 0) {
    return {
      hasMeasurement: false,
      scope,
      targetLabel,
      unit,
      heightUnits: 0,
      widthUnits: 0,
      depthUnits: 0,
      heightCm: 0,
      widthCm: 0,
      depthCm: 0,
      formattedHeight: formatRealLength(0, unit),
      formattedWidth: formatRealLength(0, unit),
      formattedDepth: formatRealLength(0, unit),
      cmPerUnit,
      scHeightMm,
      rowsPer10Cm,
      stitchesPer10Cm,
      worldBounds: null,
      rulerOverlay: null,
      disclaimer: MEASUREMENT_DISCLAIMER,
    };
  }

  // Rentang round hanya berlaku jika mengukur 1 part tunggal (atau mode continuous)
  const applyRoundRange =
    targetParts.length === 1 && (options.fromRound !== undefined || options.toRound !== undefined);

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  let roundRangeLabel: string | undefined;

  for (const part of targetParts) {
    const local = computePartLocalBounds(part.geometry, {
      maxVisibleRounds: options.maxVisibleRounds,
      ...(applyRoundRange ? { fromRound: options.fromRound, toRound: options.toRound } : {}),
    });
    if (!local) {
      continue;
    }

    if (targetParts.length === 1) {
      roundRangeLabel =
        local.startRound === local.endRound
          ? `R${local.startRound}`
          : `R${local.startRound}–R${local.endRound}`;
    }

    const world = transformBoundingBox(local.bounds, part.transform);
    minX = Math.min(minX, world.min[0]);
    minY = Math.min(minY, world.min[1]);
    minZ = Math.min(minZ, world.min[2]);
    maxX = Math.max(maxX, world.max[0]);
    maxY = Math.max(maxY, world.max[1]);
    maxZ = Math.max(maxZ, world.max[2]);
  }

  if (!Number.isFinite(minY)) {
    return {
      hasMeasurement: false,
      scope,
      targetLabel,
      unit,
      heightUnits: 0,
      widthUnits: 0,
      depthUnits: 0,
      heightCm: 0,
      widthCm: 0,
      depthCm: 0,
      formattedHeight: formatRealLength(0, unit),
      formattedWidth: formatRealLength(0, unit),
      formattedDepth: formatRealLength(0, unit),
      cmPerUnit,
      scHeightMm,
      rowsPer10Cm,
      stitchesPer10Cm,
      worldBounds: null,
      rulerOverlay: null,
      disclaimer: MEASUREMENT_DISCLAIMER,
    };
  }

  const worldBounds: BoundingBox3D = {
    min: [Number(minX.toFixed(4)), Number(minY.toFixed(4)), Number(minZ.toFixed(4))],
    max: [Number(maxX.toFixed(4)), Number(maxY.toFixed(4)), Number(maxZ.toFixed(4))],
  };

  const heightUnits = Number(Math.max(0, worldBounds.max[1] - worldBounds.min[1]).toFixed(4));
  const widthUnits = Number(Math.max(0, worldBounds.max[0] - worldBounds.min[0]).toFixed(4));
  const depthUnits = Number(Math.max(0, worldBounds.max[2] - worldBounds.min[2]).toFixed(4));

  const heightCm = Number((heightUnits * cmPerUnit).toFixed(3));
  const widthCm = Number((widthUnits * cmPerUnit).toFixed(3));
  const depthCm = Number((depthUnits * cmPerUnit).toFixed(3));

  const rulerOverlay = buildRulerOverlay(worldBounds, cmPerUnit, unit);

  return {
    hasMeasurement: true,
    scope,
    targetLabel,
    unit,
    heightUnits,
    widthUnits,
    depthUnits,
    heightCm,
    widthCm,
    depthCm,
    formattedHeight: formatRealLength(heightCm, unit),
    formattedWidth: formatRealLength(widthCm, unit),
    formattedDepth: formatRealLength(depthCm, unit),
    cmPerUnit,
    scHeightMm,
    rowsPer10Cm,
    stitchesPer10Cm,
    roundRangeLabel,
    worldBounds,
    rulerOverlay,
    disclaimer: MEASUREMENT_DISCLAIMER,
  };
}
