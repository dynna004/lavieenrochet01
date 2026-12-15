/**
 * Generator penempatan tusukan (stitch) 3D per Round dengan topologi sambungan crochet nyata:
 *
 * 1. Arah kemiringan mangkok (`tiltX`):
 *    - `rotationY = -angle + PI/2` mengarahkan sumbu lokal `+Z` keluar (radial outward).
 *    - Dengan aturan tangan kanan di Three.js, `tiltX = +Math.atan2(dr, dy)`:
 *      * Saat melebar (`SC -> INC`, `dr > 0`): `tiltX > 0` -> puncak stitch miring KELUAR
 *        membentuk **mangkok terbuka di atas**.
 *      * Saat lurus (`SC -> SC`, `dr = 0`): `tiltX = 0` -> dinding tegak lurus.
 *      * Saat menyempit (`DEC`, `dr < 0`): `tiltX < 0` -> puncak stitch miring KE DALAM
 *        menutup kubah/bola.
 *
 * 2. Sambungan induk -> anak per operasi stitch:
 *    - `normal` (SC/HDC/DC): 1 stitch induk -> 1 stitch anak lurus (`fanZ = 0`).
 *    - `increase` (INC): 1 stitch induk -> **2 stitch anak** yang berbagi 1 titik pangkal
 *      di bawahnya dan **mekar menyamping (`fanZ = ±0.26 rad`)** membentuk huruf V melebar (`\ /`).
 *    - `decrease` (DEC): 2 stitch induk -> **1 stitch anak** di tengah keduanya dengan pangkal
 *      sedikit lebih lebar untuk menyatukan 2 stitch menjadi 1.
 */
import type { StitchKind } from "../pattern-domain";
import type {
  CrossSectionRing,
  ExpandedStitchOperation,
  ExpandedStitchOpKind,
  PartGeometryData,
} from "./types";

export const MAX_STITCH_INSTANCES_PER_PART = 3600;
const INC_FAN_RADIANS = 0.17;
const DEFAULT_BASE_STITCH_HEIGHT = 0.215;
const BASE_V_STITCH_GEOMETRY_HEIGHT = 0.19;

export interface StitchInstanceData {
  position: [number, number, number];
  /** Rotasi sumbu Y agar wajah "V" menghadap keluar permukaan. */
  rotationY: number;
  /** Kemiringan keluar/dalam terhadap sumbu vertikal (+ = membuka mangkok, - = menutup kubah). */
  tiltX: number;
  /** Sudut mekar menyamping: ±0.17 rad untuk pasangan 2 stitch milik 1 INC, 0 untuk SC/DEC. */
  fanZ: number;
  /** Skala [lebar, tinggi, tebal] menyesuaikan kerapatan & jenis tinggi stitch (SC/HDC/DC/SL_ST). */
  scale: [number, number, number];
  /** Indeks round 0-based (dipakai untuk variasi warna tipis antar-round & growth slider). */
  roundIndex: number;
  /** Jenis operasi asal stitch ini ("normal", "increase", atau "decrease"). */
  opKind: ExpandedStitchOpKind;
  /** Jenis stitch crochet asal ("SC", "HDC", "DC", atau "SL_ST"). */
  stitchKind: StitchKind;
  /** Indeks stitch induk pada round sebelumnya (untuk pelacakan sambungan 1→2 INC & 2→1 DEC). */
  parentIndex: number;
  /** Warna benang khusus untuk round ini (opsional; kosong = pakai warna dasar part). */
  color?: string;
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

  if (geometry.lathePoints.length > 0 && geometry.lathePoints[0][0] === 0) {
    points.push(geometry.lathePoints[0]);
  }

  if (activeRings.length === 1) {
    const only = activeRings[0];
    points.push([only.radius, only.y]);
    points.push([only.radius, only.y + 0.09]);
    return points;
  }

  for (const ring of activeRings) {
    points.push([ring.radius, ring.y]);
  }

  // Haluskan kurva 1 pass Chaikin agar tampilan saat menggeser Growth Slider juga tetap lembut
  if (points.length >= 3) {
    const smoothed: [number, number][] = [points[0]];
    for (let i = 0; i < points.length - 1; i += 1) {
      const [r0, y0] = points[i];
      const [r1, y1] = points[i + 1];
      smoothed.push([r0 * 0.75 + r1 * 0.25, y0 * 0.75 + y1 * 0.25]);
      smoothed.push([r0 * 0.25 + r1 * 0.75, y0 * 0.25 + y1 * 0.75]);
    }
    smoothed.push(points[points.length - 1]);
    return smoothed;
  }

  return points;
}

/**
 * Menghitung sudut kemiringan permukaan (`tiltX`) pada round ke-`rIdx`.
 * Bernilai POSITIF saat round melebar (membuka mangkok ke atas) dan NEGATIF saat menyempit (DEC).
 */
function computeOutwardTiltX(rings: CrossSectionRing[], rIdx: number): number {
  if (rings.length < 2) {
    return 0;
  }

  const current = rings[rIdx];
  // Gunakan segmen masuk (dari round sebelumnya) sebagai penentu utama kemiringan sambungan,
  // lalu haluskan dengan segmen keluar jika bukan round terakhir.
  let dr = 0;
  let dy = 0;

  if (rIdx === 0) {
    dr = rings[1].radius - current.radius;
    dy = rings[1].y - current.y;
  } else if (rIdx === rings.length - 1) {
    dr = current.radius - rings[rIdx - 1].radius;
    dy = current.y - rings[rIdx - 1].y;
  } else {
    dr = rings[rIdx + 1].radius - rings[rIdx - 1].radius;
    dy = rings[rIdx + 1].y - rings[rIdx - 1].y;
  }

  if (dy <= 0.0001) {
    return 0;
  }

  // +dr menghasilkan tiltX > 0:
  // - Pada lingkaran datar (dr besar, dy sangat kecil), tiltX mendekati +PI/2 agar tusukan
  //   terhampar RATA mendatar mengikuti cakram crochet (tidak mencuat seperti kerucut/sisik).
  // - Pada dinding tegak (dr = 0), tiltX = 0 (berdiri tegak).
  // - Pada penurunan DEC (dr < 0), tiltX < 0 (melengkung lembut menutup ke dalam).
  return Math.atan2(dr, dy) * 0.94;
}

/**
 * Menghasilkan daftar `StitchInstanceData` lengkap dengan sambungan `normal`, `increase` (1→2),
 * dan `decrease` (2→1) untuk seluruh round aktif dalam `PartGeometryData`.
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
  let prevStitchAngles: number[] = [];

  for (let rIdx = 0; rIdx < rings.length; rIdx += 1) {
    const ring = rings[rIdx];
    const count = Math.max(1, ring.stitchCount);
    const tiltX = computeOutwardTiltX(rings, rIdx);

    const circumference = Math.max(2 * Math.PI * ring.radius, 0.2);
    const arcPerStitch = circumference / count;
    const stitchWidthScale = Math.min(Math.max(arcPerStitch / 0.16, 0.58), 1.4);

    const ringAvgMultiplier = Math.max(ring.averageHeightMultiplier ?? 1.0, 0.01);
    const currEffectiveHeight = ring.effectiveStitchHeight ?? DEFAULT_BASE_STITCH_HEIGHT;
    let baseStitchLength = currEffectiveHeight;
    if (rIdx > 0) {
      const segmentHypot = Math.hypot(
        ring.radius - rings[rIdx - 1].radius,
        ring.y - rings[rIdx - 1].y,
      );
      const prevEffectiveHeight =
        rings[rIdx - 1].effectiveStitchHeight ?? DEFAULT_BASE_STITCH_HEIGHT;
      const expectedPairStep = 0.5 * (prevEffectiveHeight + currEffectiveHeight);
      const compressionRatio = Math.min(
        Math.max(segmentHypot / Math.max(expectedPairStep, 0.001), 0.72),
        1.2,
      );
      baseStitchLength = currEffectiveHeight * compressionRatio;
    }

    const stitchOperations: ExpandedStitchOperation[] =
      ring.stitchOperations && ring.stitchOperations.length > 0
        ? ring.stitchOperations
        : (ring.operations.length > 0 ? ring.operations : Array(count).fill("normal")).map(
            (opKind): ExpandedStitchOperation => ({
              opKind,
              stitchKind: "SC",
              heightMultiplier: 1.0,
            }),
          );

    // Hitung total stitch yang akan dihasilkan oleh daftar operasi round ini
    const expectedProduced = stitchOperations.reduce(
      (sum, op) => sum + (op.opKind === "increase" ? 2 : 1),
      0,
    );
    const totalOut = Math.max(1, expectedProduced);
    const stepAngle = (Math.PI * 2) / totalOut;
    const spiralOffset = (rIdx % 2) * (stepAngle * 0.35);

    const currentAngles: number[] = [];
    let parentCursor = 0;
    let outCursor = 0;

    for (const op of stitchOperations) {
      const relativeHeight = op.heightMultiplier / ringAvgMultiplier;
      const stitchLength = baseStitchLength * relativeHeight;
      const stitchHeightScale = Math.min(
        Math.max(stitchLength / BASE_V_STITCH_GEOMETRY_HEIGHT, 0.72 * op.heightMultiplier),
        1.35 * op.heightMultiplier,
      );

      // Pada round campuran (mis. SC + HDC + DC), sejajarkan pangkal semua stitch di dasar round
      // agar stitch lebih tinggi (HDC/DC) menjulang ke atas mengikuti arah permukaan.
      const halfDelta = (stitchLength - baseStitchLength) * 0.5;
      const effectiveRadius = Math.max(0, ring.radius + halfDelta * Math.sin(tiltX));
      const effectiveY = Number((ring.y + halfDelta * Math.cos(tiltX)).toFixed(4));

      if (op.opKind === "increase") {
        // 1 stitch induk di bawah -> 2 stitch anak yang mekar ke kiri & kanan membentuk V melebar
        const parentIdx = parentCursor;
        const uniformLeft = (outCursor / totalOut) * Math.PI * 2 + spiralOffset;
        const uniformRight = ((outCursor + 1) / totalOut) * Math.PI * 2 + spiralOffset;

        // Jika ada posisi induk dari round sebelumnya, tarik sedikit pangkal keduanya mendekati induk
        const parentAngle =
          prevStitchAngles.length > 0
            ? prevStitchAngles[parentIdx % prevStitchAngles.length]
            : (uniformLeft + uniformRight) / 2;

        const pairHalfSpread = stepAngle * 0.42;
        const leftAngle = parentAngle - pairHalfSpread;
        const rightAngle = parentAngle + pairHalfSpread;

        // Campurkan sudut induk + distribusi merata agar sekeliling cincin tetap seimbang
        const finalLeftAngle =
          prevStitchAngles.length > 0 ? uniformLeft * 0.65 + leftAngle * 0.35 : uniformLeft;
        const finalRightAngle =
          prevStitchAngles.length > 0 ? uniformRight * 0.65 + rightAngle * 0.35 : uniformRight;

        const pairEntries: Array<{ angle: number; fanZ: number }> = [
          { angle: finalLeftAngle, fanZ: INC_FAN_RADIANS },
          { angle: finalRightAngle, fanZ: -INC_FAN_RADIANS },
        ];

        for (const entry of pairEntries) {
          if (instances.length >= MAX_STITCH_INSTANCES_PER_PART) {
            return instances;
          }

          const x = Math.cos(entry.angle) * effectiveRadius;
          const z = Math.sin(entry.angle) * effectiveRadius;
          currentAngles.push(entry.angle);

          instances.push({
            position: [Number(x.toFixed(4)), effectiveY, Number(z.toFixed(4))],
            rotationY: Number((-entry.angle + Math.PI / 2).toFixed(4)),
            tiltX: Number(tiltX.toFixed(4)),
            fanZ: entry.fanZ,
            scale: [
              Number((stitchWidthScale * 0.94).toFixed(3)),
              Number(stitchHeightScale.toFixed(3)),
              Number(Math.min(stitchWidthScale, 1.12).toFixed(3)),
            ],
            roundIndex: rIdx,
            opKind: "increase",
            stitchKind: op.stitchKind,
            parentIndex: parentIdx,
            color: ring.color,
          });
        }

        parentCursor += 1;
        outCursor += 2;
      } else if (op.opKind === "decrease") {
        // 2 stitch induk di bawah -> menyatu menjadi 1 stitch anak di tengahnya
        if (instances.length >= MAX_STITCH_INSTANCES_PER_PART) {
          return instances;
        }

        const parentIdx = parentCursor;
        const angle = (outCursor / totalOut) * Math.PI * 2 + spiralOffset;
        const x = Math.cos(angle) * effectiveRadius;
        const z = Math.sin(angle) * effectiveRadius;
        currentAngles.push(angle);

        instances.push({
          position: [Number(x.toFixed(4)), effectiveY, Number(z.toFixed(4))],
          rotationY: Number((-angle + Math.PI / 2).toFixed(4)),
          tiltX: Number(tiltX.toFixed(4)),
          fanZ: 0,
          scale: [
            Number((stitchWidthScale * 1.15).toFixed(3)),
            Number(stitchHeightScale.toFixed(3)),
            Number(Math.min(stitchWidthScale * 1.05, 1.18).toFixed(3)),
          ],
          roundIndex: rIdx,
          opKind: "decrease",
          stitchKind: op.stitchKind,
          parentIndex: parentIdx,
          color: ring.color,
        });

        parentCursor += 2;
        outCursor += 1;
      } else {
        // Stitch normal (SC / HDC / DC): 1 induk -> 1 anak lurus dengan tinggi sesuai jenis stitch
        if (instances.length >= MAX_STITCH_INSTANCES_PER_PART) {
          return instances;
        }

        const parentIdx = parentCursor;
        const angle = (outCursor / totalOut) * Math.PI * 2 + spiralOffset;
        const x = Math.cos(angle) * effectiveRadius;
        const z = Math.sin(angle) * effectiveRadius;
        currentAngles.push(angle);

        instances.push({
          position: [Number(x.toFixed(4)), effectiveY, Number(z.toFixed(4))],
          rotationY: Number((-angle + Math.PI / 2).toFixed(4)),
          tiltX: Number(tiltX.toFixed(4)),
          fanZ: 0,
          scale: [
            Number(stitchWidthScale.toFixed(3)),
            Number(stitchHeightScale.toFixed(3)),
            Number(Math.min(stitchWidthScale, 1.15).toFixed(3)),
          ],
          roundIndex: rIdx,
          opKind: "normal",
          stitchKind: op.stitchKind,
          parentIndex: parentIdx,
          color: ring.color,
        });

        parentCursor += 1;
        outCursor += 1;
      }
    }

    prevStitchAngles = currentAngles;
  }

  return instances;
}
