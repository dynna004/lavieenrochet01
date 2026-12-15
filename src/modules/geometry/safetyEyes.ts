/**
 * Perhitungan penempatan 3D murni untuk sepasang Mata Amigurumi (Safety Eyes).
 * Independen dari React dan Three.js agar mudah diuji unit test.
 *
 * Fitur utama:
 * - Otomatis menempel pada permukaan round/row target (mengikuti radius, elips oval,
 *   offset asimetris, maupun kemiringan dinding bola/mangkok).
 * - Menghormati `maxVisibleRounds` (Round Growth Slider) sehingga mata tidak melayang
 *   sebelum round tempat mata terpasang terbentuk.
 */
import type { SafetyEyesConfig } from "../parts";
import type { PartGeometryData } from "./types";

export interface SafetyEyePlacement {
  side: "left" | "right";
  /** Koordinat pusat bola mata [x, y, z] dalam ruang lokal part. */
  position: [number, number, number];
  /** Vektor normal permukaan satuan [nx, ny, nz] mengarah keluar dari permukaan rajutan. */
  normal: [number, number, number];
  /** Radius bola mata dalam satuan unit scene (terkalibrasi dari `sizeMm`). */
  radius: number;
  /** Warna hex dasar bola mata. */
  color: string;
}

/** Mengonversi ukuran diameter safety eyes (mm) ke radius unit scene (10mm ≈ 0.115 unit). */
export function safetyEyeMmToRadius(sizeMm: number): number {
  const clampedMm = Math.min(20, Math.max(4, sizeMm));
  return Number(((clampedMm / 10) * 0.115).toFixed(4));
}

function normalize3(x: number, y: number, z: number): [number, number, number] {
  const len = Math.hypot(x, y, z);
  if (len <= 0.00001) {
    return [0, 0, 1];
  }
  return [Number((x / len).toFixed(4)), Number((y / len).toFixed(4)), Number((z / len).toFixed(4))];
}

interface ResolvedEyeSurfaceRing {
  y: number;
  radius: number;
  stitchCount: number;
  sourceType: "round" | "row";
  centerOffset: [number, number];
  ovalScaleXZ: [number, number];
  /** Normal radial & vertikal satuan di bidang (r, y). */
  nr: number;
  ny: number;
}

/**
 * Menginterpolasi permukaan target secara halus pada `roundNumber` (termasuk nilai pecahan
 * seperti `4.5` untuk posisi tepat di antara Round 4 dan Round 5), sekaligus menghormati `maxVisibleRounds`.
 */
function resolveInterpolatedSurface(
  geometry: PartGeometryData,
  roundNumber: number,
  maxVisibleRounds?: number,
): ResolvedEyeSurfaceRing | null {
  const allShellRings = geometry.rings.filter((ring) => !ring.isChainOnly);
  if (allShellRings.length === 0) {
    return null;
  }

  // Cari pasangan ring bawah (lowerIdx) dan atas (upperIdx) yang mengapit roundNumber
  let lowerIdx = 0;
  let upperIdx = 0;
  let t = 0;

  if (roundNumber <= allShellRings[0].roundNumber) {
    lowerIdx = 0;
    upperIdx = 0;
    t = 0;
  } else if (roundNumber >= allShellRings[allShellRings.length - 1].roundNumber) {
    lowerIdx = allShellRings.length - 1;
    upperIdx = allShellRings.length - 1;
    t = 0;
  } else {
    for (let i = 0; i < allShellRings.length - 1; i += 1) {
      const a = allShellRings[i];
      const b = allShellRings[i + 1];
      if (roundNumber >= a.roundNumber && roundNumber <= b.roundNumber) {
        lowerIdx = i;
        upperIdx = i + 1;
        const span = Math.max(0.0001, b.roundNumber - a.roundNumber);
        t = (roundNumber - a.roundNumber) / span;
        break;
      }
    }
  }

  // Hormati Round Growth Slider: mata baru tampil saat ring atas/utama tempatnya sudah terbentuk
  const requiredRing = t > 0.05 ? allShellRings[upperIdx] : allShellRings[lowerIdx];
  if (maxVisibleRounds !== undefined) {
    const fullIndex = geometry.rings.indexOf(requiredRing);
    if (fullIndex === -1 || fullIndex >= maxVisibleRounds) {
      return null;
    }
  }

  const lower = allShellRings[lowerIdx];
  const upper = allShellRings[upperIdx];
  const lerp = (a: number, b: number) => a + (b - a) * t;

  const [lowerCx, lowerCz] = lower.centerOffset ?? [0, 0];
  const [upperCx, upperCz] = upper.centerOffset ?? [0, 0];
  const [lowerSx, lowerSz] = lower.ovalScaleXZ ?? [1, 1];
  const [upperSx, upperSz] = upper.ovalScaleXZ ?? [1, 1];

  // Hitung kemiringan dinding (dr, dy) di sekitar posisi interpolasi untuk normal keluar yang mulus
  let nr = 1;
  let ny = 0;
  if (allShellRings.length >= 2) {
    const prevIdx = lowerIdx === upperIdx ? Math.max(0, lowerIdx - 1) : lowerIdx;
    const nextIdx =
      lowerIdx === upperIdx ? Math.min(allShellRings.length - 1, upperIdx + 1) : upperIdx;
    const prev = allShellRings[prevIdx];
    const next = allShellRings[nextIdx];
    const dr = next.radius - prev.radius;
    const dy = next.y - prev.y;
    const segLen = Math.hypot(dr, dy);
    if (segLen > 0.0001) {
      nr = dy / segLen;
      ny = -dr / segLen;
    }
  }

  return {
    y: Number(lerp(lower.y, upper.y).toFixed(4)),
    radius: lerp(lower.radius, upper.radius),
    stitchCount: lerp(lower.stitchCount, upper.stitchCount),
    sourceType: lower.sourceType,
    centerOffset: [lerp(lowerCx, upperCx), lerp(lowerCz, upperCz)],
    ovalScaleXZ: [lerp(lowerSx, upperSx), lerp(lowerSz, upperSz)],
    nr,
    ny,
  };
}

/**
 * Menghitung posisi & normal 3D untuk sepasang mata amigurumi pada `PartGeometryData`.
 * Mengembalikan array kosong jika mata nonaktif, bentuk tidak mendukung (kosong/rantai saja),
 * atau round target belum muncul pada Round Growth Slider.
 */
export function computeSafetyEyePlacements(
  geometry: PartGeometryData,
  config?: SafetyEyesConfig,
  maxVisibleRounds?: number,
): SafetyEyePlacement[] {
  if (!config || !config.enabled) {
    return [];
  }

  if (
    geometry.status === "empty" ||
    geometry.status === "unsupported" ||
    geometry.shapeClassification === "chain"
  ) {
    return [];
  }

  const surface = resolveInterpolatedSurface(geometry, config.roundNumber, maxVisibleRounds);
  if (!surface) {
    return [];
  }

  const eyeRadius = safetyEyeMmToRadius(config.sizeMm);
  const color = config.color || "#141414";

  // Kasus 1: Lembaran datar (`Row` / flat-sheet) -> tempel simetris di wajah depan (+Z)
  if (geometry.shapeClassification === "flat-sheet" || surface.sourceType === "row") {
    const stitchWidthApprox = (surface.radius * 2) / Math.max(surface.stitchCount, 1);
    const halfX = Math.min((config.stitchSpacing * stitchWidthApprox) / 2, surface.radius * 0.78);
    const zFront = Number((0.056 + eyeRadius * 0.24).toFixed(4));

    return [
      {
        side: "left",
        position: [Number((-halfX).toFixed(4)), surface.y, zFront],
        normal: [0, 0, 1],
        radius: eyeRadius,
        color,
      },
      {
        side: "right",
        position: [Number(halfX.toFixed(4)), surface.y, zFront],
        normal: [0, 0, 1],
        radius: eyeRadius,
        color,
      },
    ];
  }

  // Kasus 2: Bentuk melingkar (`Round`: bola, oval, mangkok, silinder, asimetris)
  const [centerX, centerZ] = surface.centerOffset;
  const [ovalScaleX, ovalScaleZ] = surface.ovalScaleXZ;
  const { nr, ny } = surface;

  // Arah wajah 0° = menghadap kamera depan (+Z, yaitu sudut +PI/2 pada bidang XZ)
  const facingRad = Math.PI / 2 - (config.facingAngleDeg * Math.PI) / 180;
  const anglePerStitch = (Math.PI * 2) / Math.max(surface.stitchCount, 6);
  const halfSeparation = Math.min((config.stitchSpacing * anglePerStitch) / 2, Math.PI * 0.42);

  // Mata kiri berada di sisi -X kamera (facingRad + halfSep), mata kanan di +X kamera (facingRad - halfSep)
  const eyeSpecs: Array<{ side: "left" | "right"; angle: number }> = [
    { side: "left", angle: facingRad + halfSeparation },
    { side: "right", angle: facingRad - halfSeparation },
  ];

  // Jarak tonjolan dari radius ring agar bagian belakang kubah tertanam pas di antara rajutan
  const surfaceOffset = 0.042 + eyeRadius * 0.22;

  return eyeSpecs.map(({ side, angle }) => {
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    const surfX = centerX + cosA * surface.radius * ovalScaleX;
    const surfZ = centerZ + sinA * surface.radius * ovalScaleZ;
    const surfY = surface.y;

    const rawHx = cosA / Math.max(ovalScaleX, 0.1);
    const rawHz = sinA / Math.max(ovalScaleZ, 0.1);
    const hLen = Math.hypot(rawHx, rawHz) || 1;
    const uhx = rawHx / hLen;
    const uhz = rawHz / hLen;

    const normal = normalize3(uhx * nr, ny, uhz * nr);
    const posX = surfX + normal[0] * surfaceOffset;
    const posY = surfY + normal[1] * surfaceOffset;
    const posZ = surfZ + normal[2] * surfaceOffset;

    return {
      side,
      position: [Number(posX.toFixed(4)), Number(posY.toFixed(4)), Number(posZ.toFixed(4))],
      normal,
      radius: eyeRadius,
      color,
    };
  });
}

/** Memilih nomor round default yang paling proporsional (sekitar tengah-atas bentuk) saat mata pertama kali dinyalakan. */
export function suggestDefaultEyeRound(geometry: PartGeometryData): number {
  const shellRings = geometry.rings.filter((ring) => !ring.isChainOnly);
  if (shellRings.length === 0) {
    return 1;
  }
  // Sekitar 55% dari bawah ke atas — pas di bagian wajah tengah bola/kepala amigurumi
  const suggestedIdx = Math.min(shellRings.length - 1, Math.floor(shellRings.length * 0.55));
  return shellRings[suggestedIdx].roundNumber;
}
