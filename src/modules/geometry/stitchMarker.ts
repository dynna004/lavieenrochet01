/**
 * Perhitungan penempatan 3D Titik Awal Round (Beginning of Round / Stitch Marker) secara murni
 * (independen dari React dan Three.js).
 *
 * Menentukan koordinat titik stitch ke-1 di setiap round yang terlihat — mengikuti `startAngleRad`,
 * geser spiral per round, pergeseran pusat asimetris (`centerOffset`), dan skala elips (`ovalScaleXZ`)
 * — agar pengguna bisa melihat garis awal round dan pin penanda rajutan (stitch marker) secara akurat.
 */
import { DEFAULT_STITCH_MARKER, type StitchMarkerConfig } from "../parts";
import type { PartGeometryData } from "./types";

export interface StitchMarkerPin {
  roundNumber: number;
  /** Posisi titik stitch ke-1 sedikit di luar permukaan benang agar tidak tenggelam di V-stitch. */
  position: [number, number, number];
  /** Vektor normal menghadap keluar permukaan untuk orientasi pin penanda rajutan. */
  normal: [number, number, number];
  /** Sudut titik awal round dalam radian. */
  angleRad: number;
  /** True untuk round teratas yang sedang tampil (tempat pin peniti penanda rajutan digantung). */
  isActiveTop: boolean;
  color: string;
}

export interface StitchMarkerOverlayData {
  pins: StitchMarkerPin[];
  seamPoints: [number, number, number][];
  color: string;
}

/** Jarak tipis keluar dari permukaan benang agar garis & pin penanda jelas terlihat di mode stitches maupun smooth. */
const SURFACE_CLEARANCE = 0.055;

/**
 * Menghitung daftar titik stitch ke-1 dan garis jahitan awal (BOR seam) untuk 1 part 3D.
 * Mengembalikan `null` jika `showMarker` mati atau pola tidak berbentuk melingkar (`Round`).
 */
export function computeStitchMarkerPlacements(
  geometry: PartGeometryData,
  config: StitchMarkerConfig | undefined,
  maxVisibleRounds?: number,
): StitchMarkerOverlayData | null {
  if (!config?.showMarker) {
    return null;
  }

  if (
    geometry.status === "empty" ||
    geometry.status === "unsupported" ||
    geometry.shapeClassification === "chain" ||
    geometry.shapeClassification === "flat-sheet"
  ) {
    return null;
  }

  const slicedRings =
    maxVisibleRounds !== undefined
      ? geometry.rings.slice(0, Math.max(0, maxVisibleRounds))
      : geometry.rings;
  const shellRings = slicedRings.filter((ring) => !ring.isChainOnly);

  if (shellRings.length === 0) {
    return null;
  }

  const markerColor = config.markerColor || DEFAULT_STITCH_MARKER.markerColor;
  const pins: StitchMarkerPin[] = [];
  const seamPoints: [number, number, number][] = [];

  for (let i = 0; i < shellRings.length; i += 1) {
    const ring = shellRings[i];
    const angleRad = ring.startAngleRad ?? (config.startAngleDeg * Math.PI) / 180;
    const cosA = Math.cos(angleRad);
    const sinA = Math.sin(angleRad);

    const [cx, cz] = ring.centerOffset ?? [0, 0];
    const [ovalScaleX, ovalScaleZ] = ring.ovalScaleXZ ?? [1, 1];

    // Normal horizontal keluar tegak lurus permukaan elips/lingkaran
    const nxRaw = cosA / Math.max(ovalScaleX, 0.05);
    const nzRaw = sinA / Math.max(ovalScaleZ, 0.05);
    const horizLen = Math.hypot(nxRaw, nzRaw) || 1;
    const hnx = nxRaw / horizLen;
    const hnz = nzRaw / horizLen;

    // Perkiraan kemiringan vertikal permukaan dari round tetangga agar pin menghadap tegak lurus permukaan
    const prev = i > 0 ? shellRings[i - 1] : ring;
    const next = i < shellRings.length - 1 ? shellRings[i + 1] : ring;
    const dr = next.radius - prev.radius;
    const dy = next.y - prev.y;
    let nyRaw = 0;
    if (Math.hypot(dr, dy) > 0.001) {
      // Jika dinding melebar ke atas (dr > 0), normal sedikit mengarah ke bawah (-dr); jika menyempit, mengarah ke atas
      nyRaw = (-dr / Math.hypot(dr, dy)) * 0.5;
    }
    const nLen = Math.hypot(hnx, nyRaw, hnz) || 1;
    const normal: [number, number, number] = [
      Number((hnx / nLen).toFixed(4)),
      Number((nyRaw / nLen).toFixed(4)),
      Number((hnz / nLen).toFixed(4)),
    ];

    const px = cx + cosA * ring.radius * ovalScaleX + normal[0] * SURFACE_CLEARANCE;
    const py = ring.y + normal[1] * SURFACE_CLEARANCE;
    const pz = cz + sinA * ring.radius * ovalScaleZ + normal[2] * SURFACE_CLEARANCE;

    const position: [number, number, number] = [
      Number(px.toFixed(4)),
      Number(py.toFixed(4)),
      Number(pz.toFixed(4)),
    ];

    pins.push({
      roundNumber: ring.roundNumber,
      position,
      normal,
      angleRad: Number(angleRad.toFixed(5)),
      isActiveTop: i === shellRings.length - 1,
      color: markerColor,
    });
    seamPoints.push(position);
  }

  return {
    pins,
    seamPoints,
    color: markerColor,
  };
}
