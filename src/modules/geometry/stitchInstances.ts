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
import type { StitchKind, StitchLoop } from "../pattern-domain";
import type {
  CrossSectionRing,
  ExpandedStitchOperation,
  ExpandedStitchOpKind,
  PartGeometryData,
} from "./types";

export const MAX_STITCH_INSTANCES_PER_PART = 3600;
const INC_FAN_RADIANS = 0.2;
const INC_RADIAL_PUFF = 0.022;
const BLO_RADIAL_INSET = -0.032;
const BLO_PARTIAL_RADIAL_INSET = -0.072;
const FLO_RADIAL_FLARE = 0.024;
const BLO_TILT_BIAS = -0.26;
const FLO_TILT_BIAS = 0.15;
const ROW_LOOP_Z_OFFSET = 0.036;
const DEFAULT_BASE_STITCH_HEIGHT = 0.192;
const BASE_V_STITCH_GEOMETRY_HEIGHT = 0.18;

function getLoopRadialOffset(loop?: StitchLoop, ringDominantLoop?: StitchLoop): number {
  if (loop === "BLO") {
    return ringDominantLoop === "BLO" ? BLO_RADIAL_INSET : BLO_PARTIAL_RADIAL_INSET;
  }
  if (loop === "FLO") return FLO_RADIAL_FLARE;
  return 0;
}

function getLoopTiltBias(loop?: StitchLoop): number {
  if (loop === "BLO") return BLO_TILT_BIAS;
  if (loop === "FLO") return FLO_TILT_BIAS;
  return 0;
}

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
  /** Modifier loop ("FLO" / "BLO") jika stitch ini dikerjakan hanya di 1 loop. */
  loop?: StitchLoop;
}

/**
 * Representasi visual garis loop tersisa (exposed ridge) dari round/row di bawahnya:
 * - Saat stitch dikerjakan `BLO`, **front loop** round sebelumnya tampak menonjol di sisi luar.
 * - Saat stitch dikerjakan `FLO`, **back loop** round sebelumnya tertinggal di sisi dalam/belakang.
 */
export interface ExposedLoopInstanceData {
  position: [number, number, number];
  rotationY: number;
  tiltX: number;
  scale: [number, number, number];
  roundIndex: number;
  /** "front" (sisa front loop akibat BLO) atau "back" (sisa back loop akibat FLO). */
  exposedSide: "front" | "back";
  /** Warna benang mengikuti round/row sebelumnya (tempat asal loop yang tertinggal). */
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
  if (geometry.shapeClassification === "chain" || geometry.shapeClassification === "flat-sheet") {
    return geometry.lathePoints;
  }

  if (
    maxRounds === undefined ||
    maxRounds >= geometry.rings.length ||
    geometry.rings.length === 0
  ) {
    return geometry.lathePoints;
  }

  const clamped = Math.max(1, Math.min(maxRounds, geometry.rings.length));
  const activeRings = geometry.rings.slice(0, clamped).filter((ring) => !ring.isChainOnly);
  if (activeRings.length === 0) {
    return [];
  }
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
 * Menghitung delta lokal (radius, y, dan pergeseran pusat X/Z) di sekitar round ke-`rIdx`.
 */
function computeRingSegmentDeltas(
  rings: CrossSectionRing[],
  rIdx: number,
): { dr: number; dy: number; dcx: number; dcz: number } {
  if (rings.length < 2) {
    return { dr: 0, dy: 0, dcx: 0, dcz: 0 };
  }

  const current = rings[rIdx];
  const [currCx, currCz] = current.centerOffset ?? [0, 0];

  if (rIdx === 0) {
    const next = rings[1];
    const [nextCx, nextCz] = next.centerOffset ?? [0, 0];
    return {
      dr: next.radius - current.radius,
      dy: next.y - current.y,
      dcx: nextCx - currCx,
      dcz: nextCz - currCz,
    };
  }

  if (rIdx === rings.length - 1) {
    const prev = rings[rIdx - 1];
    const [prevCx, prevCz] = prev.centerOffset ?? [0, 0];
    return {
      dr: current.radius - prev.radius,
      dy: current.y - prev.y,
      dcx: currCx - prevCx,
      dcz: currCz - prevCz,
    };
  }

  const prev = rings[rIdx - 1];
  const next = rings[rIdx + 1];
  const [prevCx, prevCz] = prev.centerOffset ?? [0, 0];
  const [nextCx, nextCz] = next.centerOffset ?? [0, 0];
  return {
    dr: next.radius - prev.radius,
    dy: next.y - prev.y,
    dcx: nextCx - prevCx,
    dcz: nextCz - prevCz,
  };
}

/**
 * Menghitung jarak sudut terpendek bertanda dalam rentang `[-PI, +PI]` dari `from` menuju `to`.
 * Mencegah lonjakan 180°/360° saat sudut melintasi batas `0 / 2*PI`.
 */
function shortestAngleDelta(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

/**
 * Menghitung jarak 3D lokal antara posisi permukaan di round sebelumnya (`prevRing`)
 * dan round sekarang (`ring`) pada sudut `angle` yang sama, sehingga sisi yang melengkung
 * tajam (seperti sisi DEC atau sisi luar tekukan) menjembatani celah tanpa ruang kosong.
 */
function computeLocalSurfaceStep(
  prevRing: CrossSectionRing | undefined,
  ring: CrossSectionRing,
  angle: number,
  fallbackStep: number,
): { step3D: number; localDr: number } {
  if (!prevRing) {
    return { step3D: fallbackStep, localDr: 0 };
  }

  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const [prevCx, prevCz] = prevRing.centerOffset ?? [0, 0];
  const [currCx, currCz] = ring.centerOffset ?? [0, 0];

  const dx = currCx - prevCx + (ring.radius - prevRing.radius) * cosA;
  const dy = ring.y - prevRing.y;
  const dz = currCz - prevCz + (ring.radius - prevRing.radius) * sinA;
  const localDr =
    ring.radius - prevRing.radius + (currCx - prevCx) * cosA + (currCz - prevCz) * sinA;

  return {
    step3D: Math.hypot(dx, dy, dz),
    localDr,
  };
}

/**
 * Menghitung kemiringan lokal permukaan (`tiltX` radial dan `leanFanZ` tangensial) pada sudut `angle`.
 * Pada pola simetris (`dcx = dcz = 0`), hasilnya seragam di seluruh keliling.
 * Pada pola asimetris (mis. `4 INC, 26 SC`), sisi INC lebih membuka keluar sedangkan sisi SC tetap lebih tegak.
 */
function computeDirectionalTilt(
  deltas: { dr: number; dy: number; dcx: number; dcz: number },
  angle: number,
): { tiltX: number; leanFanZ: number } {
  if (deltas.dy <= 0.0001) {
    return { tiltX: 0, leanFanZ: 0 };
  }

  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const localDr = deltas.dr + deltas.dcx * cosA + deltas.dcz * sinA;
  const localDt = -deltas.dcx * sinA + deltas.dcz * cosA;

  return {
    tiltX: Math.atan2(localDr, deltas.dy) * 0.94,
    leanFanZ: Math.atan2(localDt, deltas.dy) * 0.72,
  };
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
  const shellRings = rings.filter((r) => !r.isChainOnly);
  const shellIndexByRing = new Map<CrossSectionRing, number>();
  shellRings.forEach((shellRing, idx) => shellIndexByRing.set(shellRing, idx));
  let prevStitchAngles: number[] = [];

  for (let rIdx = 0; rIdx < rings.length; rIdx += 1) {
    const ring = rings[rIdx];
    const count = Math.max(1, ring.stitchCount);

    // Round khusus untaian rantai (CH cord / foundation chain): susun linear mendatar sepanjang sumbu X
    if (ring.isChainOnly) {
      const [centerX, centerZ] = ring.centerOffset ?? [0, 0];
      const halfSpan = ring.radius;
      const stepX = count > 1 ? (halfSpan * 2) / (count - 1) : 0;
      const chainScaleLen = Math.min(Math.max(stepX / 0.16, 0.72), 1.15);

      for (let c = 0; c < count; c += 1) {
        if (instances.length >= MAX_STITCH_INSTANCES_PER_PART) {
          return instances;
        }
        const x = count > 1 ? centerX - halfSpan + c * stepX : centerX;
        instances.push({
          position: [Number(x.toFixed(4)), ring.y, Number(centerZ.toFixed(4))],
          rotationY: 0,
          tiltX: 0,
          fanZ: Number((Math.PI / 2).toFixed(4)),
          scale: [0.74, Number(chainScaleLen.toFixed(3)), 0.72],
          roundIndex: rIdx,
          opKind: "chain",
          stitchKind: "SC",
          parentIndex: c,
          color: ring.color,
        });
      }
      prevStitchAngles = [];
      continue;
    }

    // Baris datar (Row): tata stitch secara linear bolak-balik di sumbu X (Z = 0)
    if (ring.sourceType === "row") {
      const rowIdx = shellIndexByRing.get(ring) ?? 0;
      const isRightToLeft = rowIdx % 2 === 1;
      const halfWidth = ring.radius;
      const ringAvgMultiplier = Math.max(ring.averageHeightMultiplier ?? 1.0, 0.01);
      const currEffectiveHeight = ring.effectiveStitchHeight ?? DEFAULT_BASE_STITCH_HEIGHT;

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

      const expectedProduced = stitchOperations.reduce(
        (sum, op) => sum + (op.opKind === "increase" ? 2 : 1),
        0,
      );
      const totalOut = Math.max(1, expectedProduced);
      const slotWidth = (halfWidth * 2) / totalOut;
      const rowWidthScale = Math.min(Math.max(slotWidth / 0.16, 0.68), 1.35);
      const facingRotY = isRightToLeft ? Number(Math.PI.toFixed(4)) : 0;

      const slotX = (cursor: number): number => {
        const t = (cursor + 0.5) / totalOut;
        const x = isRightToLeft ? halfWidth - t * halfWidth * 2 : -halfWidth + t * halfWidth * 2;
        return Number(x.toFixed(4));
      };

      let parentCursor = 0;
      let outCursor = 0;

      for (const op of stitchOperations) {
        const relativeHeight = op.heightMultiplier / ringAvgMultiplier;
        const stitchLength = currEffectiveHeight * relativeHeight;
        const heightScale = Math.min(
          Math.max(stitchLength / BASE_V_STITCH_GEOMETRY_HEIGHT, 0.72 * op.heightMultiplier),
          1.55 * op.heightMultiplier,
        );
        const halfDelta = (stitchLength - currEffectiveHeight) * 0.5;
        const effectiveY = Number((ring.y + halfDelta).toFixed(4));
        const facingSign = isRightToLeft ? -1 : 1;
        const rowLoopZ =
          op.loop === "BLO"
            ? Number((-ROW_LOOP_Z_OFFSET * facingSign).toFixed(4))
            : op.loop === "FLO"
              ? Number((ROW_LOOP_Z_OFFSET * facingSign).toFixed(4))
              : 0;

        if (op.opKind === "increase") {
          const fanDir = isRightToLeft ? -1 : 1;
          const entries = [
            { cursor: outCursor, fanZ: INC_FAN_RADIANS * fanDir },
            { cursor: outCursor + 1, fanZ: -INC_FAN_RADIANS * fanDir },
          ];
          for (const entry of entries) {
            if (instances.length >= MAX_STITCH_INSTANCES_PER_PART) {
              return instances;
            }
            instances.push({
              position: [slotX(entry.cursor), effectiveY, rowLoopZ],
              rotationY: facingRotY,
              tiltX: Number(getLoopTiltBias(op.loop).toFixed(4)),
              fanZ: Number(entry.fanZ.toFixed(4)),
              scale: [
                Number((rowWidthScale * 0.94).toFixed(3)),
                Number(heightScale.toFixed(3)),
                1.12,
              ],
              roundIndex: rIdx,
              opKind: "increase",
              stitchKind: op.stitchKind,
              parentIndex: parentCursor,
              color: op.color ?? ring.color,
              ...(op.loop ? { loop: op.loop } : {}),
            });
          }
          parentCursor += 1;
          outCursor += 2;
        } else if (op.opKind === "decrease") {
          if (instances.length >= MAX_STITCH_INSTANCES_PER_PART) {
            return instances;
          }
          instances.push({
            position: [slotX(outCursor), effectiveY, rowLoopZ],
            rotationY: facingRotY,
            tiltX: Number(getLoopTiltBias(op.loop).toFixed(4)),
            fanZ: 0,
            scale: [
              Number((rowWidthScale * 1.18).toFixed(3)),
              Number(heightScale.toFixed(3)),
              1.18,
            ],
            roundIndex: rIdx,
            opKind: "decrease",
            stitchKind: op.stitchKind,
            parentIndex: parentCursor,
            color: op.color ?? ring.color,
            ...(op.loop ? { loop: op.loop } : {}),
          });
          parentCursor += 2;
          outCursor += 1;
        } else if (op.opKind === "chain") {
          if (instances.length >= MAX_STITCH_INSTANCES_PER_PART) {
            return instances;
          }
          instances.push({
            position: [slotX(outCursor), Number((ring.y + 0.02).toFixed(4)), 0],
            rotationY: facingRotY,
            tiltX: 0,
            fanZ: Number((Math.PI / 2).toFixed(4)),
            scale: [
              0.72,
              Number(Math.min(Math.max(rowWidthScale * 0.96, 0.72), 1.25).toFixed(3)),
              0.72,
            ],
            roundIndex: rIdx,
            opKind: "chain",
            stitchKind: "SC",
            parentIndex: parentCursor,
            color: op.color ?? ring.color,
          });
          outCursor += 1;
        } else {
          if (instances.length >= MAX_STITCH_INSTANCES_PER_PART) {
            return instances;
          }
          instances.push({
            position: [slotX(outCursor), effectiveY, rowLoopZ],
            rotationY: facingRotY,
            tiltX: Number(getLoopTiltBias(op.loop).toFixed(4)),
            fanZ: 0,
            scale: [Number(rowWidthScale.toFixed(3)), Number(heightScale.toFixed(3)), 1.12],
            roundIndex: rIdx,
            opKind: "normal",
            stitchKind: op.stitchKind,
            parentIndex: parentCursor,
            color: op.color ?? ring.color,
            ...(op.loop ? { loop: op.loop } : {}),
          });
          parentCursor += 1;
          outCursor += 1;
        }
      }

      prevStitchAngles = [];
      continue;
    }

    const shellIdx = shellIndexByRing.get(ring) ?? 0;
    const prevRing = shellIdx > 0 ? shellRings[shellIdx - 1] : undefined;
    const segmentDeltas = computeRingSegmentDeltas(shellRings, shellIdx);
    const [centerX, centerZ] = ring.centerOffset ?? [0, 0];
    const [ovalScaleX, ovalScaleZ] = ring.ovalScaleXZ ?? [1, 1];

    const rx = ring.radius * ovalScaleX;
    const rz = ring.radius * ovalScaleZ;
    const circumference = Math.max(Math.PI * (rx + rz), 0.2);
    const arcPerStitch = circumference / count;
    const stitchWidthScale = Math.min(Math.max(arcPerStitch / 0.16, 0.58), 1.4);

    const ringAvgMultiplier = Math.max(ring.averageHeightMultiplier ?? 1.0, 0.01);
    const currEffectiveHeight = ring.effectiveStitchHeight ?? DEFAULT_BASE_STITCH_HEIGHT;
    const prevEffectiveHeight = prevRing?.effectiveStitchHeight ?? DEFAULT_BASE_STITCH_HEIGHT;
    const expectedPairStep = 0.5 * (prevEffectiveHeight + currEffectiveHeight);
    let baseStitchLength = currEffectiveHeight;
    if (prevRing) {
      const [prevCx, prevCz] = prevRing.centerOffset ?? [0, 0];
      const segmentHypot = Math.hypot(
        ring.radius - prevRing.radius,
        ring.y - prevRing.y,
        centerX - prevCx,
        centerZ - prevCz,
      );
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
    // Ikuti sudut awal round (`startAngleRad` dari pengaturan Stitch Marker & Geser Spiral).
    // Jika geser spiral aktif (berbeda dari round sebelumnya), gunakan alur spiral murni tanpa zigzag artifisial.
    const baseStartAngle = ring.startAngleRad ?? 0;
    const hasExplicitSpiralDrift =
      prevRing !== undefined && Math.abs(baseStartAngle - (prevRing.startAngleRad ?? 0)) > 0.0001;
    const spiralOffset =
      baseStartAngle + (hasExplicitSpiralDrift ? 0 : (rIdx % 2) * (stepAngle * 0.35));

    const computeEllipsePlacement = (angle: number, effectiveRadius: number) => {
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const x = centerX + cosA * effectiveRadius * ovalScaleX;
      const z = centerZ + sinA * effectiveRadius * ovalScaleZ;
      const normalAngle =
        ovalScaleX === ovalScaleZ
          ? angle
          : Math.atan2(sinA / Math.max(ovalScaleZ, 0.05), cosA / Math.max(ovalScaleX, 0.05));
      return {
        x: Number(x.toFixed(4)),
        z: Number(z.toFixed(4)),
        rotationY: Number((-normalAngle + Math.PI / 2).toFixed(4)),
      };
    };

    const currentAngles: number[] = [];
    let parentCursor = 0;
    let outCursor = 0;

    for (const op of stitchOperations) {
      const relativeHeight = op.heightMultiplier / ringAvgMultiplier;
      const nominalStitchLength = baseStitchLength * relativeHeight;

      const computeStitchHeightScale = (
        angle: number,
      ): {
        heightScale: number;
        stitchLength: number;
        localDr: number;
      } => {
        const { step3D, localDr } = computeLocalSurfaceStep(
          prevRing,
          ring,
          angle,
          nominalStitchLength,
        );
        // Jika jarak permukaan 3D lokal lebih besar dari rata-rata round (mis. di sisi DEC curam
        // atau sisi luar tekukan), panjangkan stitch agar tetap menjembatani round bawah tanpa celah kosong.
        const localBridgeLength =
          prevRing && step3D > expectedPairStep * 1.05
            ? currEffectiveHeight * (step3D / Math.max(expectedPairStep, 0.001)) * relativeHeight
            : nominalStitchLength;
        const effectiveLength = Math.max(nominalStitchLength, localBridgeLength);
        const heightScale = Math.min(
          Math.max(effectiveLength / BASE_V_STITCH_GEOMETRY_HEIGHT, 0.72 * op.heightMultiplier),
          1.85 * op.heightMultiplier,
        );
        return { heightScale, stitchLength: effectiveLength, localDr };
      };

      if (op.opKind === "increase") {
        // 1 stitch induk di bawah -> 2 stitch anak yang mekar ke kiri & kanan membentuk V melebar
        const parentIdx = parentCursor;
        const uniformLeft = (outCursor / totalOut) * Math.PI * 2 + spiralOffset;
        const uniformRight = ((outCursor + 1) / totalOut) * Math.PI * 2 + spiralOffset;
        const uniformMid = (uniformLeft + uniformRight) / 2;

        // Tarik tipis ke arah induk dengan selisih sudut terpendek yang dibatasi (±0.22 slot)
        // agar INC yang muncul setelah DEC tidak melompat keluar slot dan meninggalkan ruang kosong.
        let shiftedMid = uniformMid;
        if (prevStitchAngles.length > 0) {
          const parentAngle = prevStitchAngles[parentIdx % prevStitchAngles.length];
          const rawDelta = shortestAngleDelta(uniformMid, parentAngle);
          const maxShift = stepAngle * 0.22;
          const clampedDelta = Math.min(Math.max(rawDelta * 0.35, -maxShift), maxShift);
          shiftedMid = uniformMid + clampedDelta;
        }

        const pairHalfSpread = stepAngle * 0.44;
        const pairEntries: Array<{ angle: number; fanZ: number }> = [
          { angle: shiftedMid - pairHalfSpread, fanZ: INC_FAN_RADIANS },
          { angle: shiftedMid + pairHalfSpread, fanZ: -INC_FAN_RADIANS },
        ];

        for (const entry of pairEntries) {
          if (instances.length >= MAX_STITCH_INSTANCES_PER_PART) {
            return instances;
          }

          const { heightScale, stitchLength } = computeStitchHeightScale(entry.angle);
          const halfDelta = (stitchLength - baseStitchLength) * 0.5;
          const { tiltX: rawTiltX, leanFanZ } = computeDirectionalTilt(segmentDeltas, entry.angle);
          const tiltX = rawTiltX + getLoopTiltBias(op.loop);
          // Pasangan 2 stitch dalam 1 lubang INC sedikit menonjol keluar (radial puff) agar efek melebar & gembulnya nyata
          const effectiveRadius = Math.max(
            0,
            ring.radius +
              INC_RADIAL_PUFF +
              getLoopRadialOffset(op.loop, ring.dominantLoop) +
              halfDelta * Math.sin(tiltX),
          );
          const effectiveY = Number((ring.y + halfDelta * Math.cos(tiltX)).toFixed(4));
          const placed = computeEllipsePlacement(entry.angle, effectiveRadius);
          currentAngles.push(entry.angle);

          instances.push({
            position: [placed.x, effectiveY, placed.z],
            rotationY: placed.rotationY,
            tiltX: Number(tiltX.toFixed(4)),
            fanZ: Number((entry.fanZ + leanFanZ).toFixed(4)),
            scale: [
              Number((stitchWidthScale * 1.02).toFixed(3)),
              Number(heightScale.toFixed(3)),
              Number(Math.min(stitchWidthScale * 1.05, 1.18).toFixed(3)),
            ],
            roundIndex: rIdx,
            opKind: "increase",
            stitchKind: op.stitchKind,
            parentIndex: parentIdx,
            color: op.color ?? ring.color,
            ...(op.loop ? { loop: op.loop } : {}),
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
        const { heightScale, stitchLength, localDr } = computeStitchHeightScale(angle);
        const halfDelta = (stitchLength - baseStitchLength) * 0.5;
        const { tiltX: rawTiltX, leanFanZ } = computeDirectionalTilt(segmentDeltas, angle);
        const tiltX = rawTiltX + getLoopTiltBias(op.loop);
        // Saat DEC menarik dinding masuk cukup curam, lebarkan sedikit pangkal DEC & geser lembut
        // menjembatani antara round bawah dan round ini agar tidak tampak celah kosong di sisi DEC.
        const steepInwardFactor = localDr < -0.05 ? Math.min(1, (-localDr - 0.05) / 0.25) : 0;
        const decWidthFactor = 1.16 + steepInwardFactor * 0.24;
        const bridgeOutwardShift = steepInwardFactor * 0.035;
        const effectiveRadius = Math.max(
          0,
          ring.radius +
            getLoopRadialOffset(op.loop, ring.dominantLoop) +
            halfDelta * Math.sin(tiltX) +
            bridgeOutwardShift,
        );
        const effectiveY = Number((ring.y + halfDelta * Math.cos(tiltX)).toFixed(4));
        const placed = computeEllipsePlacement(angle, effectiveRadius);
        currentAngles.push(angle);

        instances.push({
          position: [placed.x, effectiveY, placed.z],
          rotationY: placed.rotationY,
          tiltX: Number(tiltX.toFixed(4)),
          fanZ: Number(leanFanZ.toFixed(4)),
          scale: [
            Number((stitchWidthScale * decWidthFactor).toFixed(3)),
            Number(heightScale.toFixed(3)),
            Number(Math.min(stitchWidthScale * (1.06 + steepInwardFactor * 0.14), 1.32).toFixed(3)),
          ],
          roundIndex: rIdx,
          opKind: "decrease",
          stitchKind: op.stitchKind,
          parentIndex: parentIdx,
          color: op.color ?? ring.color,
          ...(op.loop ? { loop: op.loop } : {}),
        });

        parentCursor += 2;
        outCursor += 1;
      } else if (op.opKind === "chain") {
        // Chain space / jembatan rantai di tengah round: diputar mendatar mengikuti keliling
        if (instances.length >= MAX_STITCH_INSTANCES_PER_PART) {
          return instances;
        }

        const parentIdx = parentCursor;
        const angle = (outCursor / totalOut) * Math.PI * 2 + spiralOffset;
        const { tiltX, leanFanZ } = computeDirectionalTilt(segmentDeltas, angle);
        const placed = computeEllipsePlacement(angle, ring.radius);
        currentAngles.push(angle);

        instances.push({
          position: [placed.x, Number((ring.y + 0.025).toFixed(4)), placed.z],
          rotationY: placed.rotationY,
          tiltX: Number(tiltX.toFixed(4)),
          fanZ: Number((Math.PI / 2 + leanFanZ).toFixed(4)),
          scale: [
            0.7,
            Number(Math.min(Math.max(stitchWidthScale * 0.96, 0.72), 1.25).toFixed(3)),
            0.68,
          ],
          roundIndex: rIdx,
          opKind: "chain",
          stitchKind: "SC",
          parentIndex: parentIdx,
          color: op.color ?? ring.color,
        });

        outCursor += 1;
      } else {
        // Stitch normal (SC / HDC / DC): 1 induk -> 1 anak lurus dengan tinggi sesuai jenis stitch
        if (instances.length >= MAX_STITCH_INSTANCES_PER_PART) {
          return instances;
        }

        const parentIdx = parentCursor;
        const angle = (outCursor / totalOut) * Math.PI * 2 + spiralOffset;
        const { heightScale, stitchLength } = computeStitchHeightScale(angle);
        const halfDelta = (stitchLength - baseStitchLength) * 0.5;
        const { tiltX: rawTiltX, leanFanZ } = computeDirectionalTilt(segmentDeltas, angle);
        const tiltX = rawTiltX + getLoopTiltBias(op.loop);
        const effectiveRadius = Math.max(
          0,
          ring.radius +
            getLoopRadialOffset(op.loop, ring.dominantLoop) +
            halfDelta * Math.sin(tiltX),
        );
        const effectiveY = Number((ring.y + halfDelta * Math.cos(tiltX)).toFixed(4));
        const placed = computeEllipsePlacement(angle, effectiveRadius);
        currentAngles.push(angle);

        instances.push({
          position: [placed.x, effectiveY, placed.z],
          rotationY: placed.rotationY,
          tiltX: Number(tiltX.toFixed(4)),
          fanZ: Number(leanFanZ.toFixed(4)),
          scale: [
            Number(stitchWidthScale.toFixed(3)),
            Number(heightScale.toFixed(3)),
            Number(Math.min(stitchWidthScale, 1.15).toFixed(3)),
          ],
          roundIndex: rIdx,
          opKind: "normal",
          stitchKind: op.stitchKind,
          parentIndex: parentIdx,
          color: op.color ?? ring.color,
          ...(op.loop ? { loop: op.loop } : {}),
        });

        parentCursor += 1;
        outCursor += 1;
      }
    }

    prevStitchAngles = currentAngles;
  }

  return instances;
}

/**
 * Menghasilkan daftar garis benang loop tersisa (exposed front-loop untuk `BLO`,
 * exposed back-loop untuk `FLO`) tepat di bawah tiap stitch yang memakai modifier loop.
 * Warna loop tersisa mewarisi round/row sebelumnya (tempat loop tersebut berasal).
 */
export function generateExposedLoopInstances(
  geometry: PartGeometryData,
  maxVisibleRounds?: number,
  precomputedStitches?: StitchInstanceData[],
): ExposedLoopInstanceData[] {
  const rings: CrossSectionRing[] =
    maxVisibleRounds !== undefined
      ? geometry.rings.slice(0, Math.max(0, maxVisibleRounds))
      : geometry.rings;

  if (rings.length === 0) {
    return [];
  }

  const stitches = precomputedStitches ?? generateStitchInstances(geometry, maxVisibleRounds);
  const exposed: ExposedLoopInstanceData[] = [];

  for (const inst of stitches) {
    if (!inst.loop) {
      continue;
    }

    const currentRing = rings[inst.roundIndex];
    const prevRing = inst.roundIndex > 0 ? rings[inst.roundIndex - 1] : undefined;
    const isBlo = inst.loop === "BLO";
    // Vektor normal keluar permukaan di bidang XZ berdasarkan rotasi Y stitch
    const nx = Math.sin(inst.rotationY);
    const nz = Math.cos(inst.rotationY);
    // Pada BLO, front-loop ridge berasal dari pinggir luar round sebelumnya (prevRing)
    // sehingga offset menyesuaikan seberapa dalam stitch BLO masuk ke belakangnya.
    let normalOffset = isBlo ? (currentRing?.dominantLoop === "BLO" ? 0.125 : 0.072) : -0.068;

    if (
      isBlo &&
      prevRing &&
      !prevRing.isChainOnly &&
      currentRing?.sourceType === "round" &&
      prevRing.sourceType === "round"
    ) {
      const [cx, cz] = currentRing.centerOffset ?? [0, 0];
      const currentStitchRadius = Math.hypot(inst.position[0] - cx, inst.position[2] - cz);
      const radialGap = prevRing.radius - currentStitchRadius;
      normalOffset = Math.max(0.068, Math.min(0.175, radialGap + 0.014));
    }

    const ridgeY =
      prevRing !== undefined && !prevRing.isChainOnly
        ? inst.position[1] -
          Math.min(0.085, Math.max(0.038, (inst.position[1] - prevRing.y) * 0.45))
        : inst.position[1] - 0.065;

    const widthScale = Number(
      (inst.scale[0] * (inst.opKind === "increase" ? 0.85 : 1.05)).toFixed(3),
    );

    exposed.push({
      position: [
        Number((inst.position[0] + nx * normalOffset).toFixed(4)),
        Number(ridgeY.toFixed(4)),
        Number((inst.position[2] + nz * normalOffset).toFixed(4)),
      ],
      rotationY: inst.rotationY,
      tiltX: 0,
      scale: [widthScale, 1.05, 1.05],
      roundIndex: inst.roundIndex,
      exposedSide: isBlo ? "front" : "back",
      color: prevRing?.color ?? inst.color,
    });
  }

  return exposed;
}
