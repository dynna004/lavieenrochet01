/**
 * Generator penempatan tusukan (stitch) 3D per Round secara murni (tanpa Three.js/React).
 *
 * Cara kerja:
 * - Untuk setiap `CrossSectionRing`, menyebarkan `stitchCount` tusukan secara merata
 *   mengelilingi keliling lingkaran, dengan pergeseran spiral setengah-stitch antar-round
 *   agar pola menyerupai rajutan amigurumi spiral asli.
 * - Menghitung kemiringan permukaan (meridian tilt) dari selisih radius & tinggi terhadap
 *   round tetangga sehingga stitch di puncak/dasar bola miring mengikuti kontur lengkungan.
 * - Mendukung `maxVisibleRounds` untuk fitur Round Growth Slider (melihat pola tumbuh per round).
 */
import type { CrossSectionRing, PartGeometryData } from "./types";

export const MAX_STITCH_INSTANCES_PER_PART = 3600;

export interface StitchInstanceData {
  position: [number, number, number];
  /** Rotasi terhadap sumbu Y agar bagian depan "V" menghadap keluar permukaan. */
  rotationY: number;
  /** Kemiringan terhadap permukaan vertikal agar mengikuti kelengkungan bola/kerucut. */
  tiltX: number;
  /** Skala [lebar, tinggi, tebal] menyesuaikan kerapatan stitch di keliling round. */
  scale: [number, number, number];
  /** Indeks round 0-based (dipakai untuk variasi warna tipis antar-round & growth slider). */
  roundIndex: number;
}

/**
 * Menghitung daftar titik 2D [radius, y] terpotong hingga `maxRounds` untuk mode Smooth / Core
 * saat user menggeser Round Growth Slider.
 */
export function sliceLathePointsByRounds(
  geometry: PartGeometryData,
  maxRounds?: number,
): [number, number][] {
  if (
    maxRounds === undefined ||
    maxRounds >= geometry.rings.length ||
    geometry.rings.length === 0
  ) {
    return geometry.lathePoints;
  }

  const clamped = Math.max(1, Math.min(maxRounds, geometry.rings.length));
  const activeRings = geometry.rings.slice(0, clamped);
  const points: [number, number][] = [];

  // Jika geometri asli menutup dasar di radius 0, pertahankan penutup bawah
  if (geometry.lathePoints.length > 0 && geometry.lathePoints[0][0] === 0) {
    points.push(geometry.lathePoints[0]);
  }

  if (activeRings.length === 1) {
    const only = activeRings[0];
    points.push([only.radius, only.y]);
    points.push([only.radius, only.y + 0.09]);
  } else {
    for (const ring of activeRings) {
      points.push([ring.radius, ring.y]);
    }
  }

  return points;
}

/**
 * Menghasilkan daftar `StitchInstanceData` untuk seluruh round aktif dalam `PartGeometryData`.
 */
export function generateStitchInstances(
  geometry: PartGeometryData,
  maxVisibleRounds?: number,
): StitchInstanceData[] {
  const rings: CrossSectionRing[] =
    maxVisibleRounds !== undefined
      ? geometry.rings.slice(0, Math.max(0, maxVisibleRounds))
      : geometry.rings;

  if (rings.length === 0) {
    return [];
  }

  const instances: StitchInstanceData[] = [];

  for (let rIdx = 0; rIdx < rings.length; rIdx += 1) {
    const ring = rings[rIdx];
    const count = Math.max(1, ring.stitchCount);

    // Hitung kemiringan permukaan dari round sebelumnya & berikutnya
    const prevRing = rings[Math.max(0, rIdx - 1)];
    const nextRing = rings[Math.min(rings.length - 1, rIdx + 1)];
    const dr = nextRing.radius - prevRing.radius;
    const dy = nextRing.y - prevRing.y;
    const tiltX = dy > 0.0001 ? Math.atan2(-dr, dy) * 0.72 : 0;

    // Hitung jarak busur per stitch agar tusukan saling bersentuhan rapat tanpa celah besar
    const circumference = Math.max(2 * Math.PI * ring.radius, 0.2);
    const arcPerStitch = circumference / count;
    const stitchWidthScale = Math.min(Math.max(arcPerStitch / 0.16, 0.55), 1.45);

    const verticalStep =
      rIdx > 0
        ? Math.hypot(ring.radius - rings[rIdx - 1].radius, ring.y - rings[rIdx - 1].y)
        : 0.18;
    const stitchHeightScale = Math.min(Math.max(verticalStep / 0.17, 0.7), 1.35);

    // Geser sudut setengah stitch di setiap round ganjil (efek rajutan spiral)
    const spiralOffset = (rIdx % 2) * (Math.PI / count);

    for (let sIdx = 0; sIdx < count; sIdx += 1) {
      if (instances.length >= MAX_STITCH_INSTANCES_PER_PART) {
        return instances;
      }

      const angle = (sIdx / count) * Math.PI * 2 + spiralOffset;
      const x = Math.cos(angle) * ring.radius;
      const z = Math.sin(angle) * ring.radius;

      instances.push({
        position: [Number(x.toFixed(4)), ring.y, Number(z.toFixed(4))],
        rotationY: Number((-angle + Math.PI / 2).toFixed(4)),
        tiltX: Number(tiltX.toFixed(4)),
        scale: [
          Number(stitchWidthScale.toFixed(3)),
          Number(stitchHeightScale.toFixed(3)),
          Number(Math.min(stitchWidthScale, 1.15).toFixed(3)),
        ],
        roundIndex: rIdx,
      });
    }
  }

  return instances;
}

