/**
 * Pemeta Pola ke Geometri 3D (Pattern-to-Shape Mapper — Phase 5).
 *
 * Asumsi aproksimasi bentuk dasar yang digunakan pada MVP:
 * 1. Setiap `Round` melingkar dipetakan menjadi 1 cincin (cross-section) dengan keliling
 *    proporsional terhadap jumlah stitch: `radius = (stitchCount * stitchWidth) / (2 * PI)`.
 * 2. Jarak vertikal antar-round (`dy`) memperhitungkan perubahan radius (`dr`) memakai
 *    pendekatan Pythagoras agar bagian increase cepat (seperti puncak Magic Ring) melengkung
 *    halus menyerupai bola/oval, sedangkan round konstan menumpuk lurus menjadi silinder.
 * 3. Jika round pertama diawali `MR` (atau jumlah stitch kecil), dasar bentuk ditutup di radius 0.
 *    Jika round terakhir mengecil sampai <= 8 stitch setelah penurunan, puncak juga ditutup.
 * 4. `Row` (pengerjaan datar/bolak-balik) belum dipetakan menjadi mesh datar di MVP ini:
 *    - Jika pola hanya berisi `Row`, status dikembalikan sebagai `"unsupported"` secara eksplisit.
 *    - Jika pola mencampur `Round` dan `Row`, `Round` tetap dirender dengan status `"partial"`
 *      disertai peringatan bahwa bagian `Row` dilewati.
 */
import type { PatternDocument, PatternNode, StitchKind, StitchLoop } from "../pattern-domain";
import { validatePatternDocument, type RoundValidationMetrics } from "../pattern-validator";
import type { StuffingMode } from "../projects";
import type {
  CrossSectionRing,
  ExpandedStitchOperation,
  ExpandedStitchOpKind,
  GeometryProfileOptions,
  PartGeometryData,
  ShapeClassification,
} from "./types";

const DEFAULT_STITCH_WIDTH = 0.19;
const DEFAULT_STITCH_HEIGHT = 0.192;
const DEFAULT_RADIAL_SEGMENTS = 48;
/**
 * Faktor tarikan rapat (cinch) pada kutub Magic Ring (`MR`) dan kutub penutup akhir (`DEC` hingga <= 8 stitch):
 * dalam amigurumi nyata, pangkal 6 stitch pada MR & penutup akhir ditarik rapat menyatu di pusat (r = 0),
 * sehingga titik tengah stitch berada di ~0.56× radius keliling biasa (r ≈ 0.096 untuk 6 SC, bukan 0.172).
 */
const POLE_CINCH_FACTOR = 0.6;
/** Ambang noise vektor asimetri agar pola simetris seperti `(SC, INC) x6` selalu tepat 0. */
const ASYMMETRY_EPSILON = 0.05;
/** Batas kemiringan sumbu kumulatif agar tekukan tetap halus dan tidak terlipat menembus diri sendiri. */
const MAX_CUMULATIVE_LEAN_SLOPE = 0.9;

/**
 * Rasio tinggi tiap jenis stitch crochet (US terms) relatif terhadap Single Crochet (`SC = 1.0`):
 * - `SL_ST` (Slip Stitch): ~0.4× — sangat pendek (biasanya untuk penyambungan/tepian rapat)
 * - `SC` (Single Crochet): 1.0× — patokan dasar amigurumi
 * - `HDC` (Half Double Crochet): 1.5× — sekitar 1,5× tinggi SC
 * - `DC` (Double Crochet): 2.0× — sekitar 2× tinggi SC
 */
export const STITCH_HEIGHT_MULTIPLIER: Record<StitchKind, number> = {
  SL_ST: 0.4,
  SC: 1.0,
  HDC: 1.5,
  DC: 2.0,
};

export function getStitchHeightMultiplier(kind: StitchKind): number {
  return STITCH_HEIGHT_MULTIPLIER[kind] ?? 1.0;
}
/**
 * Rasio ketinggian minimal saat `+6 SC` (atau lebih) per round pada lingkaran datar murni:
 * dalam rajutan amigurumi nyata, menambah +6 SC per round (`dr ≈ 6 * w / (2*PI)`)
 * menghasilkan cakram datar (flat circle), BUKAN langsung naik miring menjadi kerucut.
 */
const FLAT_CIRCLE_MIN_VERTICAL_RATIO = 0.06;

/**
 * Penghalusan kurva Chaikin (corner-cutting subdivision) agar sudut patah antar-round
 * membulat organik & empuk seperti amigurumi yang sudah diisi dakron (fiberfill).
 * Titik ujung pertama & terakhir, serta titik crease tajam (`sharpIndices`, mis. transisi BLO),
 * dipertahankan agar kutub MR, bukaan mangkok, dan tekukan BLO tetap akurat.
 */
function smoothProfileChaikin(
  points: [number, number][],
  passes = 2,
  sharpIndices?: Set<number>,
): [number, number][] {
  if (points.length < 3) {
    return points;
  }

  let current: Array<{ pt: [number, number]; sharp: boolean }> = points.map((pt, idx) => ({
    pt,
    sharp: Boolean(sharpIndices?.has(idx)),
  }));

  for (let pass = 0; pass < passes; pass += 1) {
    const next: Array<{ pt: [number, number]; sharp: boolean }> = [current[0]];
    for (let i = 0; i < current.length - 1; i += 1) {
      const a = current[i];
      const b = current[i + 1];
      if (i > 0 && a.sharp) {
        next.push(a);
      }
      const [r0, y0] = a.pt;
      const [r1, y1] = b.pt;
      next.push({ pt: [r0 * 0.75 + r1 * 0.25, y0 * 0.75 + y1 * 0.25], sharp: false });
      next.push({ pt: [r0 * 0.25 + r1 * 0.75, y0 * 0.25 + y1 * 0.75], sharp: false });
    }
    next.push(current[current.length - 1]);
    current = next;
  }

  return current.map((item) => item.pt);
}

/**
 * Menentukan modifier loop dominan (`BLO` / `FLO`) dalam 1 round/row berdasarkan
 * mayoritas (>= 50%) stitch kerja hasil, untuk membentuk efek crease BLO atau flare FLO di profil 3D.
 */
function computeDominantLoop(
  ops: ExpandedStitchOperation[],
  fallbackLoop?: StitchLoop,
): StitchLoop | undefined {
  let bloWeight = 0;
  let floWeight = 0;
  let totalWeight = 0;

  for (const op of ops) {
    if (op.opKind === "chain") {
      continue;
    }
    const weight = op.opKind === "increase" ? 2 : 1;
    totalWeight += weight;
    if (op.loop === "BLO") {
      bloWeight += weight;
    } else if (op.loop === "FLO") {
      floWeight += weight;
    }
  }

  if (totalWeight === 0) {
    return fallbackLoop;
  }
  if (bloWeight >= totalWeight * 0.5 && bloWeight > floWeight) {
    return "BLO";
  }
  if (floWeight >= totalWeight * 0.5 && floWeight > bloWeight) {
    return "FLO";
  }
  return undefined;
}

/**
 * Menguraikan isi 1 Round (termasuk blok Repeat) menjadi urutan operasi stitch individual
 * lengkap dengan jenis stitch (`SC`, `HDC`, `DC`, `SL_ST`), rasio tingginya, loop (`FLO`/`BLO`),
 * warna, serta chain space (`CH`).
 */
function expandRoundStitchOperations(
  nodes: PatternNode[],
  depth = 0,
  skipLeadingChain = false,
  inheritedColor?: string,
  inheritedLoop?: StitchLoop,
): ExpandedStitchOperation[] {
  if (depth > 6) {
    return [];
  }

  const ops: ExpandedStitchOperation[] = [];
  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    switch (node.type) {
      case "stitch":
        if (node.kind !== "SL_ST") {
          const heightMultiplier = getStitchHeightMultiplier(node.kind);
          const color = node.color ?? inheritedColor;
          const loop = node.loop ?? inheritedLoop;
          for (let c = 0; c < node.count; c += 1) {
            ops.push({
              opKind: "normal",
              stitchKind: node.kind,
              heightMultiplier,
              ...(color ? { color } : {}),
              ...(loop ? { loop } : {}),
            });
          }
        }
        break;
      case "increase": {
        const heightMultiplier = getStitchHeightMultiplier(node.stitch);
        const color = node.color ?? inheritedColor;
        const loop = node.loop ?? inheritedLoop;
        for (let c = 0; c < node.count; c += 1) {
          ops.push({
            opKind: "increase",
            stitchKind: node.stitch,
            heightMultiplier,
            ...(color ? { color } : {}),
            ...(loop ? { loop } : {}),
          });
        }
        break;
      }
      case "decrease": {
        const heightMultiplier = getStitchHeightMultiplier(node.stitch);
        const color = node.color ?? inheritedColor;
        const loop = node.loop ?? inheritedLoop;
        for (let c = 0; c < node.count; c += 1) {
          ops.push({
            opKind: "decrease",
            stitchKind: node.stitch,
            heightMultiplier,
            ...(color ? { color } : {}),
            ...(loop ? { loop } : {}),
          });
        }
        break;
      }
      case "chain": {
        // Lewati CH awal jika itu adalah rantai fondasi (oval base) atau 1 turning chain di awal round kerja
        const isLeadingChain = depth === 0 && i === 0;
        if (isLeadingChain && (skipLeadingChain || node.count === 1)) {
          break;
        }
        for (let c = 0; c < node.count; c += 1) {
          ops.push({
            opKind: "chain",
            stitchKind: "SC",
            heightMultiplier: 0.55,
            ...(inheritedColor ? { color: inheritedColor } : {}),
          });
        }
        break;
      }
      case "repeat": {
        const repeatColor = node.color ?? inheritedColor;
        const repeatLoop = node.loop ?? inheritedLoop;
        const inner = expandRoundStitchOperations(
          node.children,
          depth + 1,
          false,
          repeatColor,
          repeatLoop,
        );
        for (let t = 0; t < node.times; t += 1) {
          ops.push(...inner);
        }
        break;
      }
      default:
        break;
    }
  }
  return ops;
}

/** Menghitung total rantai (`CH`) di dalam suatu round (termasuk yang di dalam repeat). */
function countRoundChains(nodes: PatternNode[], depth = 0): number {
  if (depth > 6) {
    return 0;
  }
  let total = 0;
  for (const node of nodes) {
    if (node.type === "chain") {
      total += node.count;
    } else if (node.type === "repeat") {
      total += countRoundChains(node.children, depth + 1) * node.times;
    }
  }
  return total;
}

/**
 * Menghitung rata-rata rasio tinggi stitch di dalam satu round berdasarkan jumlah stitch kerja hasil
 * (`increase` menghasilkan 2 stitch, sedangkan `normal` dan `decrease` menghasilkan 1 stitch;
 * `chain` jembatan diabaikan jika ada stitch kerja agar tinggi round tetap sesuai SC/HDC/DC).
 */
function computeRoundAverageHeightMultiplier(ops: ExpandedStitchOperation[]): number {
  if (ops.length === 0) {
    return 1.0;
  }

  let weightedSum = 0;
  let totalProduced = 0;
  for (const op of ops) {
    if (op.opKind === "chain") {
      continue;
    }
    const weight = op.opKind === "increase" ? 2 : 1;
    weightedSum += op.heightMultiplier * weight;
    totalProduced += weight;
  }

  return totalProduced > 0 ? weightedSum / totalProduced : 1.0;
}

interface RoundAsymmetryVector {
  /** Vektor resultan gabungan: `+` mengarah ke sisi INC (lebih panjang/menggembung), `-` ke sisi DEC (lebih pendek/tertarik). */
  netX: number;
  netZ: number;
  netMagnitude: number;
  /** Vektor khusus INC (mendorong tonjolan/pergeseran ke arah sisi INC). */
  incX: number;
  incZ: number;
  /** Vektor khusus DEC (mendorong tarikan ke dalam pada sisi DEC). */
  decX: number;
  decZ: number;
  totalProduced: number;
}

/**
 * Menghitung ketimpangan distribusi sudut `INC` dan `DEC` di dalam satu round.
 * - Pola simetris (mis. `(SC, INC) x6`, `24 SC`, `DEC x6`) menghasilkan `netMagnitude = 0`.
 * - Pola menumpuk di satu sisi (mis. `4 INC, 26 SC` atau `3 INC, 3 SC, 3 DEC, 3 SC`)
 *   menghasilkan vektor arah yang jelas untuk tonjolan lokal & kemiringan sumbu.
 */
function computeRoundAsymmetryVector(
  ops: ExpandedStitchOperation[],
  startAngleRad = 0,
): RoundAsymmetryVector {
  if (ops.length === 0) {
    return {
      netX: 0,
      netZ: 0,
      netMagnitude: 0,
      incX: 0,
      incZ: 0,
      decX: 0,
      decZ: 0,
      totalProduced: 0,
    };
  }

  const totalProduced = ops.reduce((sum, op) => sum + (op.opKind === "increase" ? 2 : 1), 0);
  if (totalProduced <= 0) {
    return {
      netX: 0,
      netZ: 0,
      netMagnitude: 0,
      incX: 0,
      incZ: 0,
      decX: 0,
      decZ: 0,
      totalProduced: 0,
    };
  }

  let incX = 0;
  let incZ = 0;
  let decX = 0;
  let decZ = 0;
  let outCursor = 0;

  for (const op of ops) {
    if (op.opKind === "increase") {
      const midAngle = startAngleRad + ((outCursor + 0.5) / totalProduced) * Math.PI * 2;
      incX += Math.cos(midAngle);
      incZ += Math.sin(midAngle);
      outCursor += 2;
    } else if (op.opKind === "decrease") {
      const angle = startAngleRad + (outCursor / totalProduced) * Math.PI * 2;
      decX += Math.cos(angle);
      decZ += Math.sin(angle);
      outCursor += 1;
    } else {
      outCursor += 1;
    }
  }

  if (Math.hypot(incX, incZ) < ASYMMETRY_EPSILON) {
    incX = 0;
    incZ = 0;
  }
  if (Math.hypot(decX, decZ) < ASYMMETRY_EPSILON) {
    decX = 0;
    decZ = 0;
  }

  let netX = incX - decX;
  let netZ = incZ - decZ;
  let netMagnitude = Math.hypot(netX, netZ);
  if (netMagnitude < ASYMMETRY_EPSILON) {
    netX = 0;
    netZ = 0;
    netMagnitude = 0;
  }

  return {
    netX,
    netZ,
    netMagnitude,
    incX,
    incZ,
    decX,
    decZ,
    totalProduced,
  };
}

/**
 * Menginterpolasi pergeseran pusat `[x, z]` pada ketinggian `y` tertentu di antara cincin-cincin round.
 * Dipakai oleh lapisan 3D (`ThreeAmigurumiCanvas`) untuk membengkokkan/menggembungkan mesh secara halus.
 */
export function interpolateRingCenterOffset(
  rings: CrossSectionRing[],
  y: number,
): [number, number] {
  const shellRings = rings.filter((ring) => !ring.isChainOnly);
  if (shellRings.length === 0) {
    return [0, 0];
  }

  const first = shellRings[0];
  if (shellRings.length === 1 || y <= first.y) {
    return first.centerOffset ?? [0, 0];
  }

  const last = shellRings[shellRings.length - 1];
  if (y >= last.y) {
    return last.centerOffset ?? [0, 0];
  }

  for (let i = 0; i < shellRings.length - 1; i += 1) {
    const a = shellRings[i];
    const b = shellRings[i + 1];
    if (y >= a.y && y <= b.y) {
      const span = b.y - a.y;
      const t = span > 0.0001 ? (y - a.y) / span : 0;
      const [ax, az] = a.centerOffset ?? [0, 0];
      const [bx, bz] = b.centerOffset ?? [0, 0];
      return [ax + (bx - ax) * t, az + (bz - az) * t];
    }
  }

  return last.centerOffset ?? [0, 0];
}

/**
 * Menginterpolasi skala elips `[scaleX, scaleZ]` pada ketinggian `y` untuk bentuk alas oval
 * yang berawal dari rantai fondasi (`CH`). Mengembalikan `[1, 1]` untuk bentuk melingkar biasa.
 */
export function interpolateRingOvalScale(rings: CrossSectionRing[], y: number): [number, number] {
  const shellRings = rings.filter((ring) => !ring.isChainOnly);
  if (shellRings.length === 0) {
    return [1, 1];
  }

  const first = shellRings[0];
  if (shellRings.length === 1 || y <= first.y) {
    return first.ovalScaleXZ ?? [1, 1];
  }

  const last = shellRings[shellRings.length - 1];
  if (y >= last.y) {
    return last.ovalScaleXZ ?? [1, 1];
  }

  for (let i = 0; i < shellRings.length - 1; i += 1) {
    const a = shellRings[i];
    const b = shellRings[i + 1];
    if (y >= a.y && y <= b.y) {
      const span = b.y - a.y;
      const t = span > 0.0001 ? (y - a.y) / span : 0;
      const [ax, az] = a.ovalScaleXZ ?? [1, 1];
      const [bx, bz] = b.ovalScaleXZ ?? [1, 1];
      return [ax + (bx - ax) * t, az + (bz - az) * t];
    }
  }

  return last.ovalScaleXZ ?? [1, 1];
}

/**
 * Mengklasifikasikan profil cincin menjadi bentuk geometris dasar (sphere, oval, cylinder, dll.)
 * berdasarkan pola naik-turun radius serta rasio tinggi terhadap diameter maksimum.
 */
export function classifyRingProfile(
  rings: CrossSectionRing[],
  totalHeight: number,
  maxRadius: number,
): ShapeClassification {
  if (rings.length === 0) {
    return "empty";
  }

  if (rings.length === 1) {
    return "custom";
  }

  const radii = rings.map((ring) => ring.radius);
  const minR = Math.min(...radii);
  const maxR = Math.max(...radii);
  const radiusRange = maxR - minR;

  // Jika semua round memiliki radius hampir sama -> silinder
  if (radiusRange <= 0.02) {
    return "cylinder";
  }

  let hasIncrease = false;
  let hasDecrease = false;
  for (let i = 1; i < radii.length; i += 1) {
    const diff = radii[i] - radii[i - 1];
    if (diff > 0.01) hasIncrease = true;
    if (diff < -0.01) hasDecrease = true;
  }

  const diameter = Math.max(maxRadius * 2, 0.001);
  const aspectRatio = totalHeight / diameter;

  // Hanya melebar atau hanya menyempit secara monoton:
  // - Sangat rendah (< 0.12)  -> cakram datar ("disc", mis. MR 6 -> 6 INC -> 12 INC)
  // - Rendah-sedang (< 0.42)  -> mangkok membulat ("bowl", mis. MR 6 -> 12 -> 18 -> 24 -> 30)
  // - Tinggi (>= 0.42)        -> kerucut ("cone", mis. penambahan lambat +3 SC/round)
  if (hasIncrease && !hasDecrease) {
    if (aspectRatio < 0.12) {
      return "disc";
    }
    if (aspectRatio < 0.42) {
      return "bowl";
    }
    return rings[0].stitchCount <= 8 ? "cone" : "tapered";
  }
  if (hasDecrease && !hasIncrease) {
    if (aspectRatio < 0.12) {
      return "disc";
    }
    if (aspectRatio < 0.42) {
      return "bowl";
    }
    return rings[rings.length - 1].stitchCount <= 8 ? "cone" : "tapered";
  }

  // Melebar lalu menyempit -> bedakan bola (sphere) vs lonjong (oval) dari rasio tinggi/diameter
  if (aspectRatio >= 0.6 && aspectRatio <= 1.25) {
    return "sphere";
  }

  if (aspectRatio > 1.25) {
    return "oval";
  }

  return "custom";
}

/**
 * Menghitung proporsi stitch pengubah ukuran (`INC` saat melebar, `DEC` saat menyempit)
 * terhadap total operasi di dalam satu round.
 *
 * Semakin banyak `INC` dibanding `SC` (changeShare mendekati 1) -> round semakin MENDATAR:
 * - `6 INC` (0 SC)           -> changeShare = 1.00 -> rata/datar
 * - `(SC, INC) x6`           -> changeShare = 0.50 -> mulai melengkung lembut
 * - `(2 SC, INC) x6`         -> changeShare = 0.33 -> mulai memangkok
 * - `(3 SC, INC) x6`         -> changeShare = 0.25 -> semakin memangkok
 * - `24 SC` (0 INC)          -> changeShare = 0.00 -> dinding tegak lurus
 */
function computeRoundChangeShare(
  ops: ExpandedStitchOpKind[],
  prevCount: number,
  currCount: number,
): number {
  const isExpanding = currCount > prevCount;
  const isShrinking = currCount < prevCount;
  if (!isExpanding && !isShrinking) {
    return 0;
  }

  if (ops.length > 0) {
    const targetOp: ExpandedStitchOpKind = isExpanding ? "increase" : "decrease";
    let changeOps = 0;
    for (const op of ops) {
      if (op === targetOp) {
        changeOps += 1;
      }
    }
    if (changeOps > 0) {
      return Math.min(1, changeOps / ops.length);
    }
  }

  // Fallback jika pengguna menulis jumlah SC langsung tanpa kata kunci INC/DEC
  const delta = Math.abs(currCount - prevCount);
  const denom = isExpanding ? Math.max(prevCount, 1) : Math.max(currCount, 1);
  return Math.min(1, delta / denom);
}

interface FoundationChainSpec {
  count: number;
  roundNumber?: number;
  color?: string;
}

function buildLatheProfile(
  circularRounds: RoundValidationMetrics[],
  stitchOpsByNodeId: Map<string, ExpandedStitchOperation[]>,
  colorByNodeId: Map<string, string>,
  stitchWidth: number,
  stitchHeight: number,
  foundationChain?: FoundationChainSpec,
  startAngleDeg = 0,
  spiralDriftStitches = 0,
  stuffingMode: StuffingMode = "auto",
): {
  rings: CrossSectionRing[];
  lathePoints: [number, number][];
  height: number;
  maxRadius: number;
} {
  const uncinchedRadii = circularRounds.map(
    (round) => (round.calculatedCount * stitchWidth) / (2 * Math.PI),
  );
  const rawRadii = circularRounds.map((round, idx) => {
    const baseR = uncinchedRadii[idx];
    const isMagicRingPole = idx === 0 && round.startsWithMagicRing;
    const isClosingTopPole =
      idx === circularRounds.length - 1 &&
      circularRounds.length >= 2 &&
      round.calculatedCount <= 8 &&
      round.calculatedCount < circularRounds[idx - 1].calculatedCount;

    if (isMagicRingPole || isClosingTopPole) {
      return baseR * POLE_CINCH_FACTOR;
    }
    return baseR;
  });
  const maxRawRadius = Math.max(...uncinchedRadii, 0.001);
  const flatCircleDr = (6 * stitchWidth) / (2 * Math.PI);

  let hasIncrease = false;
  let hasDecrease = false;
  for (let i = 1; i < uncinchedRadii.length; i += 1) {
    const diff = uncinchedRadii[i] - uncinchedRadii[i - 1];
    if (diff > 0.01) hasIncrease = true;
    else if (diff < -0.01) hasDecrease = true;
  }

  // Mode pengisian dakron:
  // - "auto": aktif saat pola punya pelebaran & penyempitan (hasIncrease && hasDecrease).
  // - "stuffed": selalu aktifkan kubah isi dakron saat ada pelebaran (mis. R1-R7 kepala sebelum DEC).
  // - "open": selalu jaga alas datar terbuka seperti mangkok/keranjang.
  const isClosedOrClosing =
    stuffingMode === "stuffed"
      ? hasIncrease
      : stuffingMode === "open"
        ? false
        : hasIncrease && hasDecrease;
  const isUniformCylinder =
    rawRadii.length >= 2 && Math.max(...rawRadii) - Math.min(...rawRadii) <= 0.02;

  // Hitung batas radius puncak lokal untuk kubah awal (mis. kepala 24 SC) dan kubah akhir (mis. badan 36 SC)
  // agar pola kontinu multi-bagian (kepala + badan) tidak menggelembungkan kepala ke ukuran badan!
  let firstPlateauRadius = maxRawRadius;
  for (let idx = 1; idx < uncinchedRadii.length; idx += 1) {
    const stepDiff = uncinchedRadii[idx] - uncinchedRadii[idx - 1];
    if (stepDiff <= 0.01 && uncinchedRadii[idx - 1] > uncinchedRadii[0] + 0.01) {
      firstPlateauRadius = stepDiff < -0.01 ? uncinchedRadii[idx - 1] : uncinchedRadii[idx];
      break;
    }
  }
  let lastPlateauRadius = maxRawRadius;
  for (let idx = uncinchedRadii.length - 2; idx >= 0; idx -= 1) {
    const stepDiff = uncinchedRadii[idx + 1] - uncinchedRadii[idx];
    if (
      stepDiff >= -0.01 &&
      uncinchedRadii[idx] > uncinchedRadii[uncinchedRadii.length - 1] + 0.01
    ) {
      lastPlateauRadius = uncinchedRadii[idx];
      break;
    }
  }
  const firstPlateauEndIdx = uncinchedRadii.findIndex(
    (r, idx) => idx > 0 && Math.abs(r - firstPlateauRadius) <= 0.015,
  );
  // Hitung panjang dinding kepala/bagian pembuka (mis. R4..R9 = 6 round 24 SC pada pola bebek)
  let firstPlateauRunLength = 0;
  if (firstPlateauEndIdx > 0) {
    for (let idx = firstPlateauEndIdx; idx < uncinchedRadii.length; idx += 1) {
      if (Math.abs(uncinchedRadii[idx] - firstPlateauRadius) <= 0.015) {
        firstPlateauRunLength += 1;
      } else {
        break;
      }
    }
  }
  // Pembulatan lonjong-telur khusus untuk kepala kompak (<= 24 SC / <= 3 langkah increase dari MR)
  // yang berdinding lurus panjang (mis. kepala bebek 24 SC R4..R9), dengan transisi halus [0..1]
  // alih-alih lonjakan biner. Untuk kubah lebar (>= 30 SC seperti 36 SC R1..R6), kubah sudah
  // membulat penuh secara alami sehingga tidak boleh dipersempit menjadi lonjong saat R7 -> R8!
  const isCompactHeadCap = firstPlateauEndIdx > 0 && firstPlateauEndIdx <= 3;
  const elongatedHeadBlend =
    isClosedOrClosing && isCompactHeadCap && firstPlateauRunLength > 2
      ? Math.min(1, (firstPlateauRunLength - 2) / 2)
      : 0;
  // Kubah MR lebar (>= 30 SC / >= 4 langkah increase seperti 36 SC, 42 SC, 48 SC):
  // secara fisik rajutan +6 SC/round adalah lingkaran datar yang didorong lembut dakron menjadi
  // kubah bulat-empuk (oblate dome), bukan memanjang lonjong seperti peluru/telur tinggi.
  const openingCapSteps =
    firstPlateauEndIdx > 0 ? firstPlateauEndIdx : !hasDecrease ? circularRounds.length - 1 : 0;
  const wideCapT =
    elongatedHeadBlend > 0 ? 0 : Math.min(1, Math.max(0, (openingCapSteps - 3) / 3));
  let lastPlateauStartIdx = -1;
  if (hasDecrease) {
    for (let idx = uncinchedRadii.length - 2; idx >= 0; idx -= 1) {
      if (Math.abs(uncinchedRadii[idx] - lastPlateauRadius) <= 0.015) {
        lastPlateauStartIdx = idx;
        break;
      }
    }
  }
  const hasClosingCap = hasDecrease && lastPlateauStartIdx >= 0;

  const roundHeightMultipliers = circularRounds.map((round) =>
    computeRoundAverageHeightMultiplier(stitchOpsByNodeId.get(round.nodeId) ?? []),
  );
  const roundDominantLoops = circularRounds.map((round) =>
    computeDominantLoop(stitchOpsByNodeId.get(round.nodeId) ?? []),
  );
  const firstBloIdx = roundDominantLoops.findIndex((loop) => loop === "BLO");
  const hasOpeningBloFold =
    firstBloIdx >= 1 &&
    (firstPlateauEndIdx > 0 ? firstBloIdx <= firstPlateauEndIdx + 1 : firstBloIdx <= 2);

  const rawRings: CrossSectionRing[] = [];
  let currentY = 0;
  let currentCenterX = 0;
  let currentCenterZ = 0;
  let cumulativeLeanX = 0;
  let cumulativeLeanZ = 0;
  // Sudut titik awal (Beginning of Round) pada Round 1, lalu terakumulasi oleh spiralDriftStitches
  let currentStartAngleRad = (startAngleDeg * Math.PI) / 180;

  for (let i = 0; i < circularRounds.length; i += 1) {
    const round = circularRounds[i];
    const radius = rawRadii[i];
    const uncinchedRadius = uncinchedRadii[i];
    const roundStitchOps = stitchOpsByNodeId.get(round.nodeId) ?? [];
    const roundOps: ExpandedStitchOpKind[] = roundStitchOps.map((item) => item.opKind);
    const roundHeightMultiplier = roundHeightMultipliers[i];
    const roundStitchHeight = stitchHeight * roundHeightMultiplier;
    if (i > 0 && Math.abs(spiralDriftStitches) > 0.0001) {
      currentStartAngleRad +=
        spiralDriftStitches * ((Math.PI * 2) / Math.max(round.calculatedCount, 1));
    }
    const asymmetry = computeRoundAsymmetryVector(roundStitchOps, currentStartAngleRad);

    if (i > 0) {
      const prevRound = circularRounds[i - 1];
      const prevUncinchedRadius = uncinchedRadii[i - 1];
      const prevHeightMultiplier = roundHeightMultipliers[i - 1];
      // Gunakan perubahan radius berdasarkan jumlah stitch (uncinched) untuk menghitung kelengkungan dy
      // agar penarikan rapat kutub MR / DEC akhir tetap menghasilkan kubah membulat (tidak mengerucut).
      const dr = Math.abs(uncinchedRadius - prevUncinchedRadius);

      // Jarak pusat-ke-pusat antar round mempertimbangkan setengah tinggi round sebelumnya + setengah tinggi round ini
      // sehingga transisi antar jenis stitch (mis. SC -> DC -> SC) menempel rapat tanpa celah atau tumpang tindih.
      const segmentHeightMultiplier = 0.5 * (prevHeightMultiplier + roundHeightMultiplier);
      const segmentStitchHeight = stitchHeight * segmentHeightMultiplier;

      let dy: number;
      if (dr <= 0.01) {
        // Round tetap tanpa INC/DEC: dinding naik tegak lurus penuh sesuai tinggi efektif stitch
        dy = segmentStitchHeight;
      } else {
        // 1. Komponen perubahan keliling (`dr` vs laju cakram datar):
        //    SC (~1.0x) mendatar di +6 st/round, HDC (~1.5x) di +9 st/round, DC (~2.0x) di +12 st/round.
        const roundFlatCircleDr = flatCircleDr * roundHeightMultiplier;
        const drRatio = Math.min(1, dr / Math.max(roundFlatCircleDr, 0.001));
        const baseVertical = Math.sqrt(Math.max(0, 1 - drRatio * drRatio));

        // 2. Rasio stitch normal vs INC/DEC di dalam round ini:
        //    - Banyak INC (mis. 6 INC, 0 SC -> scShare = 0)            -> MENDATAR (flat)
        //    - Seimbang (mis. (SC, INC) x6 -> scShare = 0.50)          -> mulai melengkung halus
        //    - Lebih banyak stitch normal (mis. (2 SC, INC))           -> semakin MEMANGKOK!
        const changeShare = computeRoundChangeShare(
          roundOps,
          prevRound.calculatedCount,
          round.calculatedCount,
        );
        const scShare = Math.max(0, 1 - changeShare);
        const scCuppingFactor = Math.pow(scShare, 1.65) * 0.92;

        // Jika lonjakan pelebaran dalam 1 round melebihi aturan lingkaran datar (+6 SC/round,
        // mis. +10 INC seperti `5 INC, 14 SC, 5 INC`), hampir seluruh panjang benang dipakai
        // melebar secara horizontal membentuk undakan/pantat gembul — JANGAN dipaksa naik tinggi!
        const isSuddenLargeFlare =
          uncinchedRadius > prevUncinchedRadius + 0.01 && dr > roundFlatCircleDr * 1.08;

        const localVerticalFactor = isSuddenLargeFlare
          ? Math.max(
            FLAT_CIRCLE_MIN_VERTICAL_RATIO,
            Math.min(0.68, Math.max(0.54, scCuppingFactor)),
          )
          : Math.max(FLAT_CIRCLE_MIN_VERTICAL_RATIO, baseVertical, scCuppingFactor);
        const dyLocal = segmentStitchHeight * localVerticalFactor;

        if (isClosedOrClosing && !isSuddenLargeFlare) {
          // Gunakan radius puncak bagian lokal (kubah kepala vs kubah badan) agar pola kontinu
          // multi-bagian punya kubah kepala bulat proporsional & badan gembul terpisah rapi.
          const isInOpeningCap = firstPlateauEndIdx > 0 ? i <= firstPlateauEndIdx : !hasDecrease;
          const isInClosingCap = hasClosingCap && i > lastPlateauStartIdx;
          const localSphereR = isInOpeningCap
            ? Math.max(firstPlateauRadius, uncinchedRadius, prevUncinchedRadius)
            : isInClosingCap
              ? Math.max(lastPlateauRadius, uncinchedRadius, prevUncinchedRadius)
              : maxRawRadius;

          const hPrev = Math.sqrt(
            Math.max(
              0,
              localSphereR * localSphereR - Math.min(prevUncinchedRadius, localSphereR) ** 2,
            ),
          );
          const hCurr = Math.sqrt(
            Math.max(0, localSphereR * localSphereR - Math.min(uncinchedRadius, localSphereR) ** 2),
          );
          // Kubah pembuka MR:
          // - Kepala kompak berdinding panjang (elongatedHeadBlend > 0): kubah telur halus (~1.24..1.50).
          // - Kubah kompak standar (24 SC, wideCapT = 0): bulat penuh (~1.12).
          // - Kubah lebar (30..48+ SC, wideCapT -> 1): bulat empuk oblate (~0.62..0.95) yang mematuhi
          //   batas panjang fisik 1 stitch rajutan agar sisi MR tidak memanjang lonjong.
          const openingDomeFactor =
            elongatedHeadBlend > 0
              ? 1.24 + (1.5 - 1.24) * elongatedHeadBlend
              : 1.12 - 0.5 * wideCapT;
          const eggDomeFactor = isInOpeningCap ? openingDomeFactor : 1.08;
          const dyCapFactor = isInOpeningCap
            ? elongatedHeadBlend > 0
              ? 0.99 + (1.02 - 0.99) * elongatedHeadBlend
              : 0.99 - 0.11 * wideCapT
            : 0.99;
          let dySphere = Math.min(
            segmentStitchHeight * dyCapFactor,
            Math.abs(hPrev - hCurr) * eggDomeFactor,
          );
          if (isInOpeningCap && wideCapT > 0) {
            const maxYarnStep = segmentStitchHeight * (1.2 - 0.06 * wideCapT);
            const effectiveDr =
              firstPlateauEndIdx > 0 && i === firstPlateauEndIdx ? dr * 0.65 : dr * 0.88;
            const physicalMaxDy =
              effectiveDr < maxYarnStep * 0.96
                ? Math.sqrt(Math.max(0, maxYarnStep * maxYarnStep - effectiveDr * effectiveDr))
                : segmentStitchHeight * 0.45;
            const blendedCap =
              dySphere * (1 - wideCapT) + Math.min(dySphere, physicalMaxDy) * wideCapT;
            dySphere = Math.min(dySphere, blendedCap);
          }
          const openingPolarBase =
            elongatedHeadBlend > 0
              ? 0.72 + (0.86 - 0.72) * elongatedHeadBlend
              : 0.72 + 0.14 * wideCapT;
          const polarFlatWeight = isInOpeningCap
            ? openingPolarBase + (1 - openingPolarBase) * Math.min(1, scShare / 0.5)
            : 0.55 + 0.45 * Math.min(1, scShare / 0.5);
          const sphereBlend = 0.96 * polarFlatWeight;
          const blendedDy = dyLocal * (1 - sphereBlend) + dySphere * sphereBlend;
          dy =
            isInOpeningCap && wideCapT > 0
              ? Math.max(segmentStitchHeight * FLAT_CIRCLE_MIN_VERTICAL_RATIO, blendedDy)
              : Math.max(dyLocal, blendedDy);
        } else {
          dy = dyLocal;
        }
      }

      // Saat BLO memulai lipatan masuk (mis. alas datar R1..R6 lalu R7 [BLO]),
      // datarkan kenaikan vertikal secara bertahap hingga 50% pas di awal BLO agar
      // permukaan benar-benar makin mendatar ke dalam mengikuti tekukan loop belakang.
      if (hasOpeningBloFold && i <= firstBloIdx) {
        const bloProgress = i / firstBloIdx;
        dy *= 1 - 0.5 * bloProgress;
      } else if (roundDominantLoops[i] === "BLO") {
        dy *= 0.5;
      }

      currentY += dy;

      // 1. Terapkan kemiringan sumbu yang sudah terakumulasi dari round sebelumnya
      currentCenterX += cumulativeLeanX * dy;
      currentCenterZ += cumulativeLeanZ * dy;

      // Saat round menyusut secara simetris (DEC merata di sekeliling, mis. R16-R19 penutup perut),
      // tarikan benang menarik pusat cincin kembali mendekati sumbu tengah sehingga sisi yang menonjol
      // (pantat bebek) menukik masuk curam di bawah gundukan pantatnya — persis seperti amigurumi asli!
      if (
        asymmetry.netMagnitude === 0 &&
        uncinchedRadius < prevUncinchedRadius - 0.01 &&
        Math.hypot(currentCenterX, currentCenterZ) > 0.005
      ) {
        const shrinkRatio = Math.min(1, dr / Math.max(prevUncinchedRadius, 0.05));
        const recenterFactor = Math.min(0.42, 0.14 + shrinkRatio * 0.45);
        currentCenterX *= 1 - recenterFactor;
        currentCenterZ *= 1 - recenterFactor;
        cumulativeLeanX *= 0.6;
        cumulativeLeanZ *= 0.6;
      }

      // 2. Jika round ini punya INC/DEC tidak merata:
      //    - Untuk ekspansi INC murni di satu sisi (mis. `5 INC, 14 SC, 5 INC` pantat bebek/perut):
      //      hampir seluruh pelebaran `dr` diarahkan keluar ke sisi INC sehingga sisi SC tetap lurus rapi,
      //      dan sumbu tidak dimiringkan balik agar tonjolan gembul tidak hilang di round berikutnya.
      //    - Untuk tekukan seimbang (INC + DEC berseberangan): prioritaskan kemiringan sumbu melengkung.
      if (asymmetry.netMagnitude > 0) {
        const prevRadius = rawRadii[i - 1];
        const incMag = Math.hypot(asymmetry.incX, asymmetry.incZ);
        const decMag = Math.hypot(asymmetry.decX, asymmetry.decZ);
        const hasBalancedBend = incMag > 0 && decMag > 0;
        const isPureIncFlare = incMag > 0 && decMag === 0 && uncinchedRadius > prevUncinchedRadius;

        const bulgeMultiplier = isPureIncFlare ? 1.08 : 0.95;
        const rawBulgeScale = (stitchWidth / (2 * Math.PI)) * bulgeMultiplier;
        let bulgeX = asymmetry.netX * rawBulgeScale;
        let bulgeZ = asymmetry.netZ * rawBulgeScale;

        // Untuk pure INC flare, batasi pergeseran ~0.69 * dr agar pantat bulat rapi & tidak terlalu lonjong
        const maxLocalShift = isPureIncFlare
          ? Math.min(Math.max(radius, prevRadius) * 0.32, dr * 0.69 + segmentStitchHeight * 0.25)
          : Math.min(Math.max(radius, prevRadius) * 0.36, dr * 0.92 + segmentStitchHeight * 0.48);
        const bulgeMag = Math.hypot(bulgeX, bulgeZ);
        if (bulgeMag > maxLocalShift && bulgeMag > 0.0001) {
          const clampScale = maxLocalShift / bulgeMag;
          bulgeX *= clampScale;
          bulgeZ *= clampScale;
        }

        const bulgeWeight = hasBalancedBend ? 0.35 : 1.0;

        currentCenterX += bulgeX * bulgeWeight;
        currentCenterZ += bulgeZ * bulgeWeight;

        const asymmetryRatio = Math.min(
          1,
          asymmetry.netMagnitude / Math.max(asymmetry.totalProduced, 1),
        );
        const dirX = asymmetry.netX / asymmetry.netMagnitude;
        const dirZ = asymmetry.netZ / asymmetry.netMagnitude;
        // Pure INC flare membentuk undakan/perut menonjol tanpa membelokkan badan balik ke arah berlawanan
        const bendStrength = hasBalancedBend ? 0.78 : isPureIncFlare ? 0.04 : 0.35;

        cumulativeLeanX -= dirX * asymmetryRatio * bendStrength;
        cumulativeLeanZ -= dirZ * asymmetryRatio * bendStrength;

        const leanMag = Math.hypot(cumulativeLeanX, cumulativeLeanZ);
        if (leanMag > MAX_CUMULATIVE_LEAN_SLOPE) {
          const leanClamp = MAX_CUMULATIVE_LEAN_SLOPE / leanMag;
          cumulativeLeanX *= leanClamp;
          cumulativeLeanZ *= leanClamp;
        }
      }
    } else if (asymmetry.netMagnitude > 0) {
      // Round 1 tetap berjangkar di pusat (0, 0), tetapi ketimpangannya mulai memberi kemiringan ke round atas
      const asymmetryRatio = Math.min(
        1,
        asymmetry.netMagnitude / Math.max(asymmetry.totalProduced, 1),
      );
      const dirX = asymmetry.netX / asymmetry.netMagnitude;
      const dirZ = asymmetry.netZ / asymmetry.netMagnitude;
      cumulativeLeanX -= dirX * asymmetryRatio * 0.35;
      cumulativeLeanZ -= dirZ * asymmetryRatio * 0.35;
    }

    const dominantLoop = roundDominantLoops[i];

    rawRings.push({
      roundNumber: round.number,
      y: currentY,
      radius,
      stitchCount: round.calculatedCount,
      sourceType: "round",
      operations: roundOps,
      stitchOperations: roundStitchOps,
      averageHeightMultiplier: Number(roundHeightMultiplier.toFixed(4)),
      effectiveStitchHeight: Number(roundStitchHeight.toFixed(4)),
      centerOffset: [Number(currentCenterX.toFixed(4)), Number(currentCenterZ.toFixed(4))],
      leanSlope: [Number(cumulativeLeanX.toFixed(4)), Number(cumulativeLeanZ.toFixed(4))],
      color: colorByNodeId.get(round.nodeId),
      ...(dominantLoop ? { dominantLoop } : {}),
      startAngleRad: Number(currentStartAngleRad.toFixed(5)),
    });
  }

  // Relaksasi tarik-elastis benang untuk lompatan DEC curam:
  // Hanya aktif saat jarak penyusutan melampaui langkah 1 stitch normal (`excessGap > 0`),
  // sehingga kubah bola bertahap (24 -> 18 -> 12 -> 6) tetap gembung membulat (tidak mengerucut),
  // sementara tabung lurus yang langsung diikuti DEC curam tetap menarik round bawahnya membulat halus.
  const elasticRadii = rawRings.map((ring) => ring.radius);
  const elasticCenterX = rawRings.map((ring) => ring.centerOffset?.[0] ?? 0);
  const elasticCenterZ = rawRings.map((ring) => ring.centerOffset?.[1] ?? 0);
  const pulledFlags = rawRings.map(() => false);

  for (let pass = 0; pass < 4; pass += 1) {
    const deltaR = new Array<number>(rawRings.length).fill(0);
    const deltaCx = new Array<number>(rawRings.length).fill(0);
    const deltaCz = new Array<number>(rawRings.length).fill(0);

    for (let k = 0; k < rawRings.length - 1; k += 1) {
      const upperR = elasticRadii[k + 1];
      const currR = elasticRadii[k];
      // Untuk kutub penutup akhir yang ditarik rapat (POLE_CINCH_FACTOR), ukur selisih pemicu dari
      // radius sebelum cinch agar penutup bola normal (12 -> 6) tidak mengempiskan kubah bola.
      const effectiveUpperForTrigger =
        k + 1 === rawRings.length - 1 && rawRadii[k + 1] < uncinchedRadii[k + 1]
          ? uncinchedRadii[k + 1]
          : upperR;
      if (effectiveUpperForTrigger < currR - 0.01) {
        const triggerRadialGap = currR - effectiveUpperForTrigger;
        const radialGap = currR - upperR;
        const centerGap = Math.hypot(
          elasticCenterX[k + 1] - elasticCenterX[k],
          elasticCenterZ[k + 1] - elasticCenterZ[k],
        );
        const totalGap = triggerRadialGap + centerGap * 0.7;
        const refHeight = rawRings[k + 1].effectiveStitchHeight ?? stitchHeight;
        // Untuk DEC bertahap simetris dengan banyak SC (mis. `(4 SC, DEC) x8` pada 48 SC -> 40 SC),
        // beri ruang regangan alami sedikit lebih lega agar transisi dinding -> DEC melengkung mulus
        // (bukan ditarik mendadak menjadi sudut patah), sedangkan cinch ekstrem (mis. `DEC x12`)
        // dan penutup asimetris tetap menjaga tarikan rapat.
        const upperChangeShare = computeRoundChangeShare(
          rawRings[k + 1].operations,
          circularRounds[k].calculatedCount,
          circularRounds[k + 1].calculatedCount,
        );
        const upperScShare = Math.max(0, 1 - upperChangeShare);
        const isSymmetricGradualDec = centerGap < 0.01 && upperScShare >= 0.5;
        const comfortableStep =
          refHeight * (isSymmetricGradualDec ? 0.96 + 0.22 * upperScShare : 0.96);
        const excessGap = Math.max(0, totalGap - comfortableStep);

        if (excessGap > 0.005) {
          const basePull = Math.min(0.36, 0.08 + (excessGap / Math.max(refHeight, 0.05)) * 0.28);
          const baseAnchorFactor = k === 0 && rawRings.length >= 3 ? 0.35 : 1.0;
          const pull = basePull * baseAnchorFactor;

          deltaR[k] -= radialGap * pull;
          if (k > 0) {
            deltaCx[k] += (elasticCenterX[k + 1] - elasticCenterX[k]) * (pull * 0.65);
            deltaCz[k] += (elasticCenterZ[k + 1] - elasticCenterZ[k]) * (pull * 0.65);
          }
          pulledFlags[k] = true;
        }
      } else if (upperR > currR + 0.01 && k > 0 && isClosedOrClosing) {
        // Relaksasi tarikan benang elastis untuk lonjakan INC besar (mis. `R9 24 SC -> R10 5 INC, 14 SC, 5 INC`):
        // menarik R10 masuk merapat ke R9 (akumulatif agar tidak tertimpa iterasi R10->R11) sehingga jaraknya
        // rapat alami ~1 stitch dan lengkungan pantat membulat mulus (tidak rata seperti rak!).
        const radialGap = upperR - currR;
        const dCx = elasticCenterX[k + 1] - elasticCenterX[k];
        const dCz = elasticCenterZ[k + 1] - elasticCenterZ[k];
        const centerGap = Math.hypot(dCx, dCz);
        const worstSideGap = radialGap + centerGap;
        const refHeight = rawRings[k + 1].effectiveStitchHeight ?? stitchHeight;
        const incComfortableStep = refHeight * 0.92;
        const excessIncGap = Math.max(0, worstSideGap - incComfortableStep);

        if (excessIncGap > 0.01) {
          const smoothPull = Math.min(
            0.44,
            0.12 + (excessIncGap / Math.max(refHeight * 1.5, 0.1)) * 0.32,
          );
          // Tarik R10 (k+1) masuk kuat mendekati R9 (k), sementara R9 tertarik lembut keluar
          deltaR[k] += radialGap * (smoothPull * 0.24);
          deltaR[k + 1] -= radialGap * (smoothPull * 0.56);

          deltaCx[k] += dCx * (smoothPull * 0.26);
          deltaCz[k] += dCz * (smoothPull * 0.26);
          deltaCx[k + 1] -= dCx * (smoothPull * 0.56);
          deltaCz[k + 1] -= dCz * (smoothPull * 0.56);
        }
      }
    }

    for (let k = 0; k < rawRings.length; k += 1) {
      elasticRadii[k] = Math.max(0.02, elasticRadii[k] + deltaR[k]);
      elasticCenterX[k] += deltaCx[k];
      elasticCenterZ[k] += deltaCz[k];
    }
  }

  // Sesuaikan jarak vertikal (y) hanya untuk MERAPATKAN segmen yang terlalu renggang setelah tarikan DEC;
  // JANGAN pernah menaikkan dy pada puncak penutup datar agar kubah tidak pernah menjadi runcing/kerucut!
  const elasticY = rawRings.map((ring) => ring.y);
  if (pulledFlags.some(Boolean)) {
    elasticY[0] = rawRings[0].y;
    for (let k = 1; k < rawRings.length; k += 1) {
      const rawDy = rawRings[k].y - rawRings[k - 1].y;
      if (pulledFlags[k - 1] || pulledFlags[k]) {
        const prevH = rawRings[k - 1].effectiveStitchHeight ?? stitchHeight;
        const currH = rawRings[k].effectiveStitchHeight ?? stitchHeight;
        const segLen = 0.5 * (prevH + currH);
        const relaxedDr = Math.abs(elasticRadii[k] - elasticRadii[k - 1]);
        const relaxedCenterShift = Math.hypot(
          elasticCenterX[k] - elasticCenterX[k - 1],
          elasticCenterZ[k] - elasticCenterZ[k - 1],
        );
        const stepChangeShare = computeRoundChangeShare(
          rawRings[k].operations,
          circularRounds[k - 1].calculatedCount,
          circularRounds[k].calculatedCount,
        );
        const stepScShare = Math.max(0, 1 - stepChangeShare);
        const isSymmetricGradualStep =
          relaxedCenterShift < 0.01 &&
          circularRounds[k].calculatedCount <= circularRounds[k - 1].calculatedCount &&
          stepScShare >= 0.5;
        // Untuk penurunan bertahap simetris dengan banyak SC (mis. `(4 SC, DEC) x8`), tunda
        // penyesuaian dy hingga setelah penghalusan radius bahu DEC agar dy tidak tertekan patah.
        if (isSymmetricGradualStep) {
          elasticY[k] = elasticY[k - 1] + rawDy;
        } else {
          const current3DSpan = Math.hypot(relaxedDr + relaxedCenterShift * 0.5, rawDy);
          if (current3DSpan > segLen * 1.06) {
            const effectiveSpan = Math.min(relaxedDr + relaxedCenterShift * 0.5, segLen * 0.94);
            const maxSnugDy = Math.sqrt(
              Math.max(0, segLen * segLen - effectiveSpan * effectiveSpan),
            );
            const minDy = segLen * FLAT_CIRCLE_MIN_VERTICAL_RATIO;
            elasticY[k] = elasticY[k - 1] + Math.min(rawDy, Math.max(minDy, maxSnugDy));
          } else {
            elasticY[k] = elasticY[k - 1] + rawDy;
          }
        }
      } else {
        elasticY[k] = elasticY[k - 1] + rawDy;
      }
    }
  }

  const tensionRings: CrossSectionRing[] = rawRings.map((ring, idx) => ({
    ...ring,
    y: elasticY[idx],
    radius: elasticRadii[idx],
    centerOffset: [Number(elasticCenterX[idx].toFixed(4)), Number(elasticCenterZ[idx].toFixed(4))],
  }));

  // Pembulatan cembung (convex spherical rounding) KHUSUS pada cincin kubah pembuka & penutup
  // terhadap radius puncak bagian lokalnya (mis. kepala 24 SC tetap 24 SC, badan 36 SC tetap 36 SC)
  // sehingga dinding kepala tidak ikut menggelembung menjadi tabung menyatu dengan badan,
  // sekaligus memberi sedikit efek gembul dakron pada bagian perut terlebar di bentuk tertutup.
  const firstBaseDy = tensionRings.length >= 2 ? tensionRings[1].y - tensionRings[0].y : 0;
  const startsFromClosedSmallBase =
    circularRounds[0].startsWithMagicRing || circularRounds[0].calculatedCount <= 8;
  const isSteepConeLike = !isClosedOrClosing && firstBaseDy > stitchHeight * 0.35;
  const totalRoughHeight =
    tensionRings.length >= 2 ? tensionRings[tensionRings.length - 1].y - tensionRings[0].y : 0;
  const isFlatDiscOnly =
    !isClosedOrClosing && totalRoughHeight / Math.max(maxRawRadius * 2, 0.001) < 0.12;
  const convexRoundStrength =
    !isUniformCylinder &&
      hasIncrease &&
      startsFromClosedSmallBase &&
      !isSteepConeLike &&
      !isFlatDiscOnly
      ? isClosedOrClosing
        ? 0.18
        : 0.16
      : 0;

  // Pembulatan gembul dakron (stuffed barrel fullness) pada dinding lurus di antara kubah pembuka
  // dan kubah penutup DEC (mis. kepala/badan bola 36 SC atau 48 SC dengan beberapa round lurus):
  // dalam amigurumi nyata yang diisi dakron, dinding lurus di tengah ikut membulat cembung lembut
  // (pipi gembul di ekuator, melengkung mulus ke bahu atas & bawah) alih-alih berdiri kaku seperti tabung!
  const wallStartIdx = firstPlateauEndIdx;
  const wallEndIdx = lastPlateauStartIdx;
  const wallSpan = wallEndIdx - wallStartIdx;
  const isSingleVolumePlateau =
    isClosedOrClosing &&
    hasClosingCap &&
    !isUniformCylinder &&
    elongatedHeadBlend === 0 &&
    wallStartIdx > 0 &&
    wallSpan >= 3 &&
    Math.abs(firstPlateauRadius - lastPlateauRadius) <= 0.025;
  const hasBarrelWallObstacle =
    isSingleVolumePlateau &&
    tensionRings
      .slice(Math.max(0, wallStartIdx - 1), Math.min(tensionRings.length, wallEndIdx + 2))
      .some(
        (r) =>
          r.dominantLoop === "BLO" ||
          r.dominantLoop === "FLO" ||
          Math.hypot(r.centerOffset?.[0] ?? 0, r.centerOffset?.[1] ?? 0) > 0.01,
      );
  const wallHeightEst = wallSpan * stitchHeight;
  const wallDiameterEst = Math.max(firstPlateauRadius * 2, 0.1);
  const wallAspect = wallHeightEst / wallDiameterEst;
  // Penuh untuk kepala/bola bulat (wallAspect <= 0.72), mereda halus untuk bentuk lonjong/lengan panjang
  const barrelAspectWeight = Math.min(1, Math.max(0, (1.15 - wallAspect) / 0.43));
  const stuffedBarrelStrength =
    isSingleVolumePlateau && !hasBarrelWallObstacle ? barrelAspectWeight : 0;

  const convexRings: CrossSectionRing[] = tensionRings.map((ring, idx) => {
    if (idx === 0 || idx === tensionRings.length - 1) {
      return ring;
    }

    const prevCount = circularRounds[idx - 1].calculatedCount;
    const currCount = circularRounds[idx].calculatedCount;
    const nextCount = circularRounds[idx + 1].calculatedCount;
    const isSteadyWall = currCount === prevCount && currCount === nextCount;

    // Pada volume tunggal tertutup berisi dakron (mis. kepala 48 SC R8..R17), bentuk lengkung pipi
    // cembung (barrel arch) mulus di sepanjang dinding agar tidak tampak kaku seperti tabung silinder.
    if (stuffedBarrelStrength > 0 && idx >= wallStartIdx && idx <= wallEndIdx) {
      const t = (idx - wallStartIdx) / wallSpan;
      const arch = Math.pow(Math.sin(t * Math.PI), 0.85);
      const shoulderTaper = 0.045 * stuffedBarrelStrength;
      const equatorPuff = 0.075 * stuffedBarrelStrength;
      const barrelMultiplier = 1 - shoulderTaper + (shoulderTaper + equatorPuff) * arch;
      return {
        ...ring,
        radius: firstPlateauRadius * barrelMultiplier,
      };
    }

    // Pelunakan sisi atas kepala kompak (R5 & R6) agar kepala tidak terasa tabung melainkan melengkung luwes seperti telur
    // dengan jarak antar-round yang seragam (~1 panjang stitch) dari R1 hingga dinding penuh kepala.
    if (isSteadyWall) {
      if (elongatedHeadBlend > 0 && idx === firstPlateauEndIdx + 1) {
        return {
          ...ring,
          radius: ring.radius * (1 - 0.045 * elongatedHeadBlend),
        };
      }
      if (elongatedHeadBlend > 0 && idx === firstPlateauEndIdx + 2) {
        return {
          ...ring,
          radius: ring.radius * (1 - 0.01 * elongatedHeadBlend),
        };
      }
      return ring;
    }

    if (convexRoundStrength <= 0) {
      return ring;
    }

    // Hanya bulatkan kubah pembuka terhadap `firstPlateauRadius` dan kubah penutup terhadap `lastPlateauRadius`
    const isOpeningCapRing = firstPlateauEndIdx > 0 ? idx <= firstPlateauEndIdx : !hasDecrease;
    const isClosingCapRing = hasClosingCap && idx >= lastPlateauStartIdx;
    if (!isOpeningCapRing && !isClosingCapRing && isClosedOrClosing) {
      return ring;
    }

    // Ring bahu tepat di ujung kubah (mis. R4 pada kepala 24 SC) dibulatkan progresif
    // agar transisi kubah -> dinding melengkung halus tanpa sudut patah.
    // Kecuali jika round berikutnya memakai BLO: biarkan pinggir bawah BLO tetap penuh agar lekukan BLO
    // benar-benar masuk ke dalam terhadap round di bawahnya!
    const nextRingIsBlo = tensionRings[idx + 1]?.dominantLoop === "BLO";
    if (
      isClosedOrClosing &&
      idx === firstPlateauEndIdx &&
      currCount === nextCount &&
      !nextRingIsBlo
    ) {
      const shoulderFactor =
        elongatedHeadBlend > 0
          ? 0.935 - 0.06 * elongatedHeadBlend
          : 0.935 + 0.033 * wideCapT;
      return {
        ...ring,
        radius: ring.radius * shoulderFactor,
      };
    }
    if (
      isClosedOrClosing &&
      hasClosingCap &&
      idx === lastPlateauStartIdx &&
      currCount === prevCount &&
      !pulledFlags[idx]
    ) {
      return {
        ...ring,
        radius: ring.radius * 0.96,
      };
    }

    const refPeakR = isOpeningCapRing
      ? firstPlateauRadius
      : isClosingCapRing
        ? lastPlateauRadius
        : maxRawRadius;
    const u = Math.min(1, Math.max(0, ring.radius / Math.max(refPeakR, 0.001)));
    if (u >= 0.99 || u <= 0.05) {
      return ring;
    }
    // Pada kepala kompak memanjang, jaga R2-R3 tetap ramping membulat progresif sehingga tidak terjadi
    // lompatan lebar antara R2 (yang ditahan dekat MR) dan R3.
    const localConvexStrength = isOpeningCapRing
      ? convexRoundStrength * 0.65 * (1 - elongatedHeadBlend)
      : convexRoundStrength;
    const roundedU =
      u * (1 - localConvexStrength) + Math.sin((u * Math.PI) / 2) * localConvexStrength;
    let nextRadius =
      refPeakR * roundedU * (isOpeningCapRing ? 1.0 - 0.135 * elongatedHeadBlend : 1.0);

    // Pastikan jarak radial dari kutub MR (`idx === 1`) tidak pernah melar terlalu jauh dari `R1`
    // agar sambungan `MR -> 6 INC` selalu rapat (~1 panjang stitch) tanpa celah kosong!
    if (idx === 1 && circularRounds[0].startsWithMagicRing) {
      const maxFromPole = tensionRings[0].radius + stitchWidth * (1.08 - 0.11 * elongatedHeadBlend);
      nextRadius = Math.min(nextRadius, maxFromPole);
    }

    return {
      ...ring,
      radius: nextRadius,
    };
  });

  // Relaksasi Laplacian halus (1 pass) pada radius & pergeseran pusat ring interior non-silinder:
  // - JANGAN mengempiskan puncak pelebaran INC agar definisi INC yang melebar tetap tegas & gembul.
  // - Pertahankan sudut tajam pada transisi `BLO` dengan lekukan masuk yang dalam dan bertahap,
  //   serta meneruskan sebagian offset ke dinding normal di atasnya agar tidak melompat keluar lagi.
  let carriedBloInset = 0;
  const relaxedRings: CrossSectionRing[] = convexRings.map((ring, idx) => {
    const isInterior = convexRings.length >= 3 && idx > 0 && idx < convexRings.length - 1;
    let baseSmoothR = ring.radius;
    let smoothCenter: [number, number] | undefined = ring.centerOffset;

    if (isInterior) {
      const prevRing = convexRings[idx - 1];
      const nextRing = convexRings[idx + 1];
      const isBloCreaseBoundary =
        ring.dominantLoop === "BLO" ||
        nextRing.dominantLoop === "BLO" ||
        prevRing.dominantLoop === "BLO";
      const isFloFlare = ring.dominantLoop === "FLO";
      const isOutwardFlareShoulder = ring.radius > prevRing.radius + 0.02;
      const rawSmoothR = prevRing.radius * 0.1 + ring.radius * 0.8 + nextRing.radius * 0.1;
      baseSmoothR =
        isUniformCylinder || isBloCreaseBoundary
          ? ring.radius
          : isOutwardFlareShoulder || isFloFlare
            ? Math.max(ring.radius, rawSmoothR)
            : rawSmoothR;

      const [px, pz] = prevRing.centerOffset ?? [0, 0];
      const [cx, cz] = ring.centerOffset ?? [0, 0];
      const [nx, nz] = nextRing.centerOffset ?? [0, 0];
      smoothCenter = [
        Number((px * 0.18 + cx * 0.64 + nx * 0.18).toFixed(4)),
        Number((pz * 0.18 + cz * 0.64 + nz * 0.18).toFixed(4)),
      ];
    }

    let loopRadialOffset = 0;
    if (ring.dominantLoop === "BLO") {
      const firstStepInset = Math.min(stitchWidth * 0.62, baseSmoothR * 0.24);
      const consecutiveStepInset = Math.min(stitchWidth * 0.34, baseSmoothR * 0.12);
      const maxTotalInset = baseSmoothR * 0.38;
      carriedBloInset =
        carriedBloInset > 0
          ? Math.min(maxTotalInset, carriedBloInset + consecutiveStepInset)
          : firstStepInset;
      loopRadialOffset = -carriedBloInset;
    } else if (ring.dominantLoop === "FLO") {
      carriedBloInset = 0;
      loopRadialOffset = stitchWidth * 0.14;
    } else if (carriedBloInset > 0.005) {
      // Dinding normal di atas round BLO tetap berdiri dari posisi masuk BLO (melonggar perlahan)
      carriedBloInset *= 0.75;
      loopRadialOffset = -carriedBloInset;
    } else {
      carriedBloInset = 0;
    }

    const smoothR = Math.max(0.02, baseSmoothR + loopRadialOffset);
    return {
      ...ring,
      radius: smoothR,
      ...(smoothCenter ? { centerOffset: smoothCenter } : {}),
    };
  });

  // Penghalusan transisi bahu penutup (wall -> DEC) tambahan 2 pass pada zona transisi DEC non-BLO/FLO
  // saat ada dinding lurus (>= 2 round) sebelum DEC, diikuti penyelarasan jarak vertikal `dy` pasca-smoothing:
  // menghilangkan sudut patah antara dinding lurus (mis. 48 SC) dan round penurunan (mis. `(4 SC, DEC) x8`)
  // tanpa menyentuh kubah pembuka MR, ekuator bola mini, crease BLO, flare FLO, atau tonjolan asimetris.
  const hasStraightWallBeforeDec =
    hasClosingCap &&
    (firstPlateauEndIdx < 0
      ? lastPlateauStartIdx >= 2
      : lastPlateauStartIdx - firstPlateauEndIdx >= 2);
  if (hasStraightWallBeforeDec && !isUniformCylinder && relaxedRings.length >= 4) {
    const closingSmoothStart = Math.max(1, lastPlateauStartIdx - 2);
    const hasBloInClosingZone = relaxedRings
      .slice(Math.max(0, closingSmoothStart - 1))
      .some((r) => r.dominantLoop === "BLO" || r.dominantLoop === "FLO");
    const hasAsymmetryInClosingZone = relaxedRings
      .slice(closingSmoothStart)
      .some((r) => Math.hypot(r.centerOffset?.[0] ?? 0, r.centerOffset?.[1] ?? 0) > 0.01);

    if (!hasBloInClosingZone && !hasAsymmetryInClosingZone) {
      for (let pass = 0; pass < 2; pass += 1) {
        const prevRadii = relaxedRings.map((r) => r.radius);
        for (let k = closingSmoothStart; k < relaxedRings.length - 1; k += 1) {
          // Hanya haluskan segmen dinding menuju/dalam penutup DEC (jangan meratakan bahu pelebaran INC)
          if (k > firstPlateauEndIdx && prevRadii[k] >= prevRadii[k + 1] - 0.01) {
            const smoothedR = prevRadii[k - 1] * 0.18 + prevRadii[k] * 0.64 + prevRadii[k + 1] * 0.18;
            relaxedRings[k] = {
              ...relaxedRings[k],
              radius: Math.max(0.02, smoothedR),
            };
          }
        }
      }

      // Penyelarasan tinggi vertikal (`dy`) pada dinding barrel berisi dakron pasca-smoothing:
      // saat tusukan melengkung keluar/masuk dan memuai lembut secara horizontal oleh dakron (efek Poisson rajutan),
      // tinggi vertikal tiap round sedikit memadat proporsional sehingga siluet makin bulat gembul (bukan tabung tinggi).
      if (stuffedBarrelStrength > 0 && relaxedRings.length > wallEndIdx) {
        let barrelYShift = 0;
        for (let k = 1; k < relaxedRings.length; k += 1) {
          const prevRing = relaxedRings[k - 1];
          const currRing = relaxedRings[k];
          const origDy = currRing.y + barrelYShift - prevRing.y;

          if (k > wallStartIdx && k <= wallEndIdx) {
            const prevH = prevRing.effectiveStitchHeight ?? stitchHeight;
            const currH = currRing.effectiveStitchHeight ?? stitchHeight;
            const segLen = 0.5 * (prevH + currH);
            const dr = Math.abs(currRing.radius - prevRing.radius);
            const poissonScale = 1 - 0.055 * stuffedBarrelStrength;
            const effectiveLen = segLen * poissonScale;
            const projectedDy =
              dr < effectiveLen * 0.92
                ? Math.sqrt(Math.max(0, effectiveLen * effectiveLen - dr * dr))
                : effectiveLen * 0.4;
            const targetDy = Math.min(origDy, projectedDy);
            barrelYShift += targetDy - origDy;
          }

          if (Math.abs(barrelYShift) > 0.00001) {
            relaxedRings[k] = {
              ...currRing,
              y: currRing.y + barrelYShift,
            };
          }
        }
      }

      // Selaraskan `dy` di zona DEC setelah radius bahu dihaluskan agar panjang langkah 3D & sudut
      // transisi dari dinding lurus ke DEC melengkung kontinu tanpa lonjakan patah.
      let decYShift = 0;
      for (let k = closingSmoothStart; k < relaxedRings.length; k += 1) {
        const prevRing = relaxedRings[k - 1];
        const currRing = relaxedRings[k];
        const origDy = currRing.y + decYShift - prevRing.y;
        const dr = Math.abs(currRing.radius - prevRing.radius);

        if (currRing.radius < prevRing.radius - 0.02) {
          const prevH = prevRing.effectiveStitchHeight ?? stitchHeight;
          const currH = currRing.effectiveStitchHeight ?? stitchHeight;
          const segLen = 0.5 * (prevH + currH);
          const stepChangeShare = computeRoundChangeShare(
            currRing.operations,
            circularRounds[k - 1].calculatedCount,
            circularRounds[k].calculatedCount,
          );
          const stepScShare = Math.max(0, 1 - stepChangeShare);
          // Hanya rapatkan dy secara halus untuk langkah DEC yang dr-nya cukup besar (mis. -8 SC/round)
          if (stepScShare >= 0.45 && dr > segLen * 0.65) {
            const maxArc = segLen * (1.16 + 0.06 * stepScShare);
            const effectiveDr = Math.min(dr, maxArc * 0.88);
            const smoothMaxDy = Math.sqrt(
              Math.max(0, maxArc * maxArc - effectiveDr * effectiveDr),
            );
            const minDy = segLen * (0.36 + 0.12 * stepScShare);
            const targetDy = Math.min(origDy, Math.max(minDy, smoothMaxDy));
            decYShift += targetDy - origDy;
          }
        }

        if (Math.abs(decYShift) > 0.00001) {
          relaxedRings[k] = {
            ...currRing,
            y: currRing.y + decYShift,
          };
        }
      }
    }
  }

  // Penjagaan panjang benang fisik pada kubah kepala kompak memanjang (R1 -> R2 -> R3 -> R4):
  // setelah radius kubah dirampingkan menjadi kurva telur, pastikan panjang langkah 3D tiap round
  // (`hypot(dr, dy)`) tetap seragam rapat (~1,18× tinggi 1 stitch) agar tidak ada celah renggang di R2 -> R3!
  if (
    elongatedHeadBlend > 0 &&
    firstPlateauEndIdx > 0 &&
    relaxedRings.length > firstPlateauEndIdx
  ) {
    let accumulatedYShift = 0;
    for (let k = 1; k < relaxedRings.length; k += 1) {
      const prevRing = relaxedRings[k - 1];
      const currRing = relaxedRings[k];
      const originalDy = currRing.y + accumulatedYShift - prevRing.y;

      if (k <= firstPlateauEndIdx) {
        const prevH = prevRing.effectiveStitchHeight ?? stitchHeight;
        const currH = currRing.effectiveStitchHeight ?? stitchHeight;
        const segLen = 0.5 * (prevH + currH);
        const maxCapStep = segLen * 1.17;
        const dr = Math.abs(currRing.radius - prevRing.radius);
        const currentSpan = Math.hypot(dr, originalDy);
        if (currentSpan > maxCapStep && dr < maxCapStep * 0.96) {
          const snugDy = Math.sqrt(Math.max(0, maxCapStep * maxCapStep - dr * dr));
          const minDy = segLen * FLAT_CIRCLE_MIN_VERTICAL_RATIO;
          const clampedDy = Math.max(minDy, Math.min(originalDy, snugDy));
          const blendedDy = originalDy + (clampedDy - originalDy) * elongatedHeadBlend;
          accumulatedYShift += blendedDy - originalDy;
        }
      }

      if (Math.abs(accumulatedYShift) > 0.00001) {
        relaxedRings[k] = {
          ...currRing,
          y: currRing.y + accumulatedYShift,
        };
      }
    }
  }

  const rawPoints: [number, number][] = [];
  const firstRound = circularRounds[0];
  const lastRound = circularRounds[circularRounds.length - 1];
  const firstRing = relaxedRings[0];
  const lastRing = relaxedRings[relaxedRings.length - 1];

  // Tutup ujung bawah (Magic Ring atau rantai fondasi oval) secara RATA tangen horizontal agar pusat tidak runcing!
  const hasFoundationChain = Boolean(foundationChain && foundationChain.count >= 2);
  const foundationSpineHalfLen = hasFoundationChain
    ? ((foundationChain!.count - 1) * stitchWidth * 0.82) / 2
    : 0;

  const firstStitchHeight = firstRing.effectiveStitchHeight ?? stitchHeight;
  const lastStitchHeight = lastRing.effectiveStitchHeight ?? stitchHeight;
  const shouldCloseBottom =
    firstRound.startsWithMagicRing || firstRound.calculatedCount <= 8 || hasFoundationChain;
  let bottomCapY = firstRing.y;
  if (shouldCloseBottom) {
    // Kubah tutup MR lembut membulat lonjong dengan bahu tangen horizontal lebar
    // sehingga pucuk kepala membulat halus alami tanpa lancip & tanpa kaku!
    const bottomDrop = isClosedOrClosing
      ? firstStitchHeight *
      (elongatedHeadBlend > 0 ? 0.13 + 0.03 * elongatedHeadBlend : 0.13 - 0.06 * wideCapT)
      : firstStitchHeight * 0.03;
    bottomCapY = firstRing.y - bottomDrop;
    rawPoints.push([0, bottomCapY]);
    rawPoints.push([firstRing.radius * 0.7, bottomCapY]);
  }

  const sharpPointIndices = new Set<number>();

  // Untuk pola 1 round saja, beri ketebalan empuk minimal agar terlihat seperti cakram rajutan
  if (relaxedRings.length === 1) {
    rawPoints.push([firstRing.radius, firstRing.y]);
    rawPoints.push([firstRing.radius, firstRing.y + firstStitchHeight * 0.35]);
    if (shouldCloseBottom) {
      rawPoints.push([firstRing.radius * 0.8, firstRing.y + firstStitchHeight * 0.4]);
      rawPoints.push([0, firstRing.y + firstStitchHeight * 0.4]);
    }
  } else {
    for (let idx = 0; idx < relaxedRings.length; idx += 1) {
      const ring = relaxedRings[idx];
      const nextRing = relaxedRings[idx + 1];
      const ptIdx = rawPoints.length;
      rawPoints.push([ring.radius, ring.y]);
      // Tandai sudut tajam (crease) pada ring BLO & batas ring tepat di bawahnya agar lipatan siku tetap tegas
      if (ring.dominantLoop === "BLO" || nextRing?.dominantLoop === "BLO") {
        sharpPointIndices.add(ptIdx);
      }
    }
  }

  // Tutup ujung atas secara bulat datar jika menyempit (DEC); jika masih terbuka:
  // - Untuk cakram datar (flat circle): teruskan tepi datar membulat (tanpa bibir mencuat ke atas)
  // - Untuk mangkok/tabung tegak: tambahkan bibir gulung halus (rolled rim)
  const maxRadius = Math.max(...relaxedRings.map((r) => r.radius), 0);
  const narrowedAtTop =
    relaxedRings.length >= 2 &&
    ((lastRound.calculatedCount <= 8 && lastRing.radius < maxRadius - 0.01) ||
      (isClosedOrClosing && lastRound.calculatedCount <= 12 && lastRing.radius < maxRadius * 0.55));
  if (narrowedAtTop) {
    const topRise = isClosedOrClosing ? lastStitchHeight * 0.09 : lastStitchHeight * 0.03;
    const topY = lastRing.y + topRise;
    rawPoints.push([lastRing.radius * 0.72, topY]);
    rawPoints.push([0, topY]);
  } else if (relaxedRings.length >= 2) {
    const prevRing = relaxedRings[relaxedRings.length - 2];
    const lastDr = lastRing.radius - prevRing.radius;
    const lastDy = lastRing.y - prevRing.y;

    if (lastDr > 0.02) {
      // Cakram datar atau mangkok yang masih melebar: teruskan tepi halus searah tangen
      const segLen = Math.max(0.001, Math.hypot(lastDr, lastDy));
      rawPoints.push([
        lastRing.radius + (lastDr / segLen) * (stitchWidth * 0.16),
        lastRing.y + (lastDy / segLen) * (lastStitchHeight * 0.12),
      ]);
    } else if (lastDr < -0.02) {
      // Ujung atas terbuka yang berhenti di tengah DEC (mis. berakhir di 24 SC):
      // teruskan bibir lembut mengikuti arah lengkung masuk agar ujungnya tidak mencuat ke atas.
      const segLen = Math.max(0.001, Math.hypot(lastDr, lastDy));
      rawPoints.push([
        Math.max(0.02, lastRing.radius + (lastDr / segLen) * (stitchWidth * 0.16)),
        lastRing.y + (lastDy / segLen) * (lastStitchHeight * 0.14),
      ]);
    } else {
      // Mangkok / silinder berdinding tegak: bibir gulung tumpul membulat
      rawPoints.push([lastRing.radius * 0.97, lastRing.y + lastStitchHeight * 0.14]);
      rawPoints.push([lastRing.radius * 0.91, lastRing.y + lastStitchHeight * 0.16]);
    }
  }

  // 3 pass Chaikin subdivision agar seluruh sudut patah berubah menjadi kurva dakron super halus
  // (sementara sudut crease BLO tetap tajam terdefinisi)
  const smoothedPoints = smoothProfileChaikin(
    rawPoints,
    3,
    sharpPointIndices.size > 0 ? sharpPointIndices : undefined,
  );

  // Pusatkan koordinat Y di sekitar 0 agar transform posisi part intuitif
  const minY = Math.min(...smoothedPoints.map((pt) => pt[1]));
  const maxY = Math.max(...smoothedPoints.map((pt) => pt[1]));
  const midY = (minY + maxY) / 2;
  const height = Math.max(maxY - minY, 0);

  const centeredRings: CrossSectionRing[] = relaxedRings.map((ring) => {
    const safeR = Math.max(ring.radius, 0.001);
    let ovalScaleXZ: [number, number] | undefined;
    if (hasFoundationChain && foundationSpineHalfLen > 0.01) {
      // Bentuk penampang oval/stadium mengelilingi sumbu rantai fondasi sepanjang sumbu X
      const stretch = Math.min(foundationSpineHalfLen, safeR * 0.58);
      const rx = safeR + stretch;
      const rz = Math.max(safeR * 0.36, safeR - stretch * 0.85);
      ovalScaleXZ = [Number((rx / safeR).toFixed(4)), Number((rz / safeR).toFixed(4))];
    }

    return {
      ...ring,
      y: Number((ring.y - midY).toFixed(4)),
      radius: Number(ring.radius.toFixed(4)),
      ovalScaleXZ,
    };
  });

  // Jika pola diawali oleh round rantai fondasi (mis. `Round 1: 6 CH` lalu `Round 2: ...`),
  // sisipkan cincin rantai linearnya di garis tengah dasar oval agar tampil utuh di 3D & growth slider.
  if (hasFoundationChain && foundationChain) {
    const chainCount = foundationChain.count;
    const clampedSpineHalf = Math.min(
      foundationSpineHalfLen,
      Math.max(firstRing.radius * 0.85, 0.12),
    );
    const chainOps: ExpandedStitchOperation[] = Array.from({ length: chainCount }, () => ({
      opKind: "chain",
      stitchKind: "SC",
      heightMultiplier: 0.55,
    }));
    const foundationRing: CrossSectionRing = {
      roundNumber: foundationChain.roundNumber ?? 1,
      y: Number((bottomCapY - midY).toFixed(4)),
      radius: Number(clampedSpineHalf.toFixed(4)),
      stitchCount: chainCount,
      sourceType: "round",
      operations: Array(chainCount).fill("chain"),
      stitchOperations: chainOps,
      averageHeightMultiplier: 0.55,
      effectiveStitchHeight: Number((stitchHeight * 0.55).toFixed(4)),
      isChainOnly: true,
      color: foundationChain.color,
    };
    centeredRings.unshift(foundationRing);
  }

  const centeredPoints: [number, number][] = smoothedPoints.map(([r, y]) => [
    Number(Math.max(0, r).toFixed(4)),
    Number((y - midY).toFixed(4)),
  ]);

  return {
    rings: centeredRings,
    lathePoints: centeredPoints,
    height: Number(height.toFixed(4)),
    maxRadius: Number(maxRadius.toFixed(4)),
  };
}

/**
 * Membangun profil lembaran datar 3D untuk pola pengerjaan bolak-balik (`Row`),
 * termasuk dukungan rantai fondasi (`CH`), tinggi stitch (`SC`/`HDC`/`DC`), warna per-row,
 * serta pelebaran/penyempitan lebar tiap baris (persegi panjang, segitiga, daun, dll.).
 */
function buildFlatSheetProfile(
  workingRows: RoundValidationMetrics[],
  stitchOpsByNodeId: Map<string, ExpandedStitchOperation[]>,
  colorByNodeId: Map<string, string>,
  stitchWidth: number,
  stitchHeight: number,
  foundationChain?: FoundationChainSpec,
): {
  rings: CrossSectionRing[];
  lathePoints: [number, number][];
  height: number;
  maxRadius: number;
} {
  const rowHeightMultipliers = workingRows.map((row) =>
    computeRoundAverageHeightMultiplier(stitchOpsByNodeId.get(row.nodeId) ?? []),
  );

  const rawRows: CrossSectionRing[] = [];
  let currentY = 0;

  for (let i = 0; i < workingRows.length; i += 1) {
    const row = workingRows[i];
    const rowStitchOps = stitchOpsByNodeId.get(row.nodeId) ?? [];
    const rowOps: ExpandedStitchOpKind[] = rowStitchOps.map((item) => item.opKind);
    const heightMult = rowHeightMultipliers[i];
    const rowStitchHeight = stitchHeight * heightMult;

    if (i > 0) {
      const prevMult = rowHeightMultipliers[i - 1];
      currentY += stitchHeight * 0.5 * (prevMult + heightMult);
    }

    // Jumlah kolom efektif: stitch kerja + chain space di tengah baris
    const chainSpaceCount = rowStitchOps.filter((op) => op.opKind === "chain").length;
    const totalColumns = Math.max(1, row.calculatedCount + chainSpaceCount);
    const halfWidth = (totalColumns * stitchWidth) / 2;

    const dominantLoop = computeDominantLoop(rowStitchOps);

    rawRows.push({
      roundNumber: row.number,
      y: currentY,
      radius: halfWidth,
      stitchCount: totalColumns,
      sourceType: "row",
      operations: rowOps,
      stitchOperations: rowStitchOps,
      averageHeightMultiplier: Number(heightMult.toFixed(4)),
      effectiveStitchHeight: Number(rowStitchHeight.toFixed(4)),
      color: colorByNodeId.get(row.nodeId),
      ...(dominantLoop ? { dominantLoop } : {}),
    });
  }

  const firstRow = rawRows[0];
  const lastRow = rawRows[rawRows.length - 1];
  const firstHalfH = (firstRow.effectiveStitchHeight ?? stitchHeight) * 0.5;
  const lastHalfH = (lastRow.effectiveStitchHeight ?? stitchHeight) * 0.5;

  const hasFoundationChain = Boolean(foundationChain && foundationChain.count >= 2);
  const bottomEdgeY = firstRow.y - firstHalfH;
  const topEdgeY = lastRow.y + lastHalfH;
  const midY = (bottomEdgeY + topEdgeY) / 2;
  const totalHeight = Math.max(topEdgeY - bottomEdgeY, stitchHeight * 0.5);
  const maxHalfWidth = Math.max(...rawRows.map((r) => r.radius), stitchWidth * 0.5);

  const centeredRows: CrossSectionRing[] = rawRows.map((row) => ({
    ...row,
    y: Number((row.y - midY).toFixed(4)),
    radius: Number(row.radius.toFixed(4)),
  }));

  if (hasFoundationChain && foundationChain) {
    const chainCount = foundationChain.count;
    const chainHalfWidth = Math.max(
      stitchWidth * 0.45,
      ((chainCount - 1) * stitchWidth * 0.86) / 2,
    );
    const chainOps: ExpandedStitchOperation[] = Array.from({ length: chainCount }, () => ({
      opKind: "chain",
      stitchKind: "SC",
      heightMultiplier: 0.55,
    }));
    centeredRows.unshift({
      roundNumber: foundationChain.roundNumber ?? 1,
      y: Number((bottomEdgeY - midY - stitchHeight * 0.14).toFixed(4)),
      radius: Number(Math.min(chainHalfWidth, firstRow.radius).toFixed(4)),
      stitchCount: chainCount,
      sourceType: "row",
      operations: Array(chainCount).fill("chain"),
      stitchOperations: chainOps,
      averageHeightMultiplier: 0.55,
      effectiveStitchHeight: Number((stitchHeight * 0.55).toFixed(4)),
      isChainOnly: true,
      color: foundationChain.color,
    });
  }

  // Simpan profil lebar-vs-Y untuk referensi bounding & fallback
  const profilePoints: [number, number][] = centeredRows
    .filter((r) => !r.isChainOnly)
    .map((r) => [r.radius, r.y]);
  if (profilePoints.length === 1) {
    const only = profilePoints[0];
    profilePoints[0] = [only[0], Number((only[1] - firstHalfH).toFixed(4))];
    profilePoints.push([only[0], Number((only[1] + lastHalfH).toFixed(4))]);
  }

  return {
    rings: centeredRows,
    lathePoints: profilePoints,
    height: Number(totalHeight.toFixed(4)),
    maxRadius: Number(maxHalfWidth.toFixed(4)),
  };
}

/**
 * Mengonversi satu `PatternDocument` menjadi `PartGeometryData` siap-render.
 * Tidak pernah melempar exception untuk pola kosong atau belum didukung; semua status dilaporkan eksplisit.
 */
export function generateGeometryFromPattern(
  document: PatternDocument,
  options: GeometryProfileOptions = {},
): PartGeometryData {
  const stitchWidth = options.stitchWidth ?? DEFAULT_STITCH_WIDTH;
  const stitchHeight = options.stitchHeight ?? DEFAULT_STITCH_HEIGHT;
  const radialSegments = options.radialSegments ?? DEFAULT_RADIAL_SEGMENTS;
  const startAngleDeg = options.startAngleDeg ?? 0;
  const spiralDriftStitches = options.spiralDriftStitches ?? 0;
  const stuffingMode: StuffingMode = options.stuffingMode ?? "auto";

  if (document.instructions.length === 0) {
    return {
      status: "empty",
      shapeClassification: "empty",
      rings: [],
      lathePoints: [],
      radialSegments,
      height: 0,
      maxRadius: 0,
      warnings: [],
      message: "Pattern is empty. Add supported crochet rounds to generate a 3D preview.",
    };
  }

  const validation = validatePatternDocument(document);
  const circularRounds = validation.rounds.filter(
    (round) => round.containerType === "round" && round.calculatedCount > 0,
  );
  const flatRows = validation.rounds.filter((round) => round.containerType === "row");
  const workingFlatRows = flatRows.filter((row) => row.calculatedCount > 0);

  // Kumpulkan metadata rantai (`CH`) & warna untuk setiap node Round dan Row
  const roundNodes = document.instructions.filter(
    (node): node is Extract<PatternNode, { type: "round" }> => node.type === "round",
  );
  const rowNodes = document.instructions.filter(
    (node): node is Extract<PatternNode, { type: "row" }> => node.type === "row",
  );
  const chainCountByNodeId = new Map<string, number>();
  const colorByNodeId = new Map<string, string>();
  const loopByNodeId = new Map<string, StitchLoop>();
  for (const node of [...roundNodes, ...rowNodes]) {
    chainCountByNodeId.set(node.id, countRoundChains(node.children));
    if (node.color) {
      colorByNodeId.set(node.id, node.color);
    }
    if (node.loop) {
      loopByNodeId.set(node.id, node.loop);
    }
  }

  const chainOnlyRoundNodes = roundNodes.filter((node) => {
    const chainCount = chainCountByNodeId.get(node.id) ?? 0;
    const metrics = validation.rounds.find((r) => r.nodeId === node.id);
    return chainCount > 0 && (metrics?.calculatedCount ?? 0) === 0;
  });
  const chainOnlyRowNodes = rowNodes.filter((node) => {
    const chainCount = chainCountByNodeId.get(node.id) ?? 0;
    const metrics = validation.rounds.find((r) => r.nodeId === node.id);
    return chainCount > 0 && (metrics?.calculatedCount ?? 0) === 0;
  });

  if (circularRounds.length === 0) {
    // 1) Pola datar (`Row`) dengan stitch kerja (mis. `Row 1: 10 CH, 10 SC`, `Row 2: CH, 10 SC`)
    if (workingFlatRows.length > 0 && chainOnlyRoundNodes.length === 0) {
      let rowFoundationChain: FoundationChainSpec | undefined;
      let skipLeadingChainRowId: string | null = null;
      const firstRowNode = rowNodes[0];
      if (firstRowNode) {
        const firstChainCount = chainCountByNodeId.get(firstRowNode.id) ?? 0;
        const isFirstRowChainOnly = chainOnlyRowNodes.some((n) => n.id === firstRowNode.id);
        if (isFirstRowChainOnly && firstChainCount >= 2) {
          rowFoundationChain = {
            count: firstChainCount,
            roundNumber: firstRowNode.number,
            color: colorByNodeId.get(firstRowNode.id),
          };
        } else if (
          firstRowNode.id === workingFlatRows[0].nodeId &&
          firstRowNode.children[0]?.type === "chain" &&
          firstRowNode.children[0].count >= 2
        ) {
          rowFoundationChain = {
            count: firstRowNode.children[0].count,
            roundNumber: firstRowNode.number,
            color: colorByNodeId.get(firstRowNode.id),
          };
          skipLeadingChainRowId = firstRowNode.id;
        }
      }

      const rowStitchOpsByNodeId = new Map<string, ExpandedStitchOperation[]>();
      for (const node of rowNodes) {
        rowStitchOpsByNodeId.set(
          node.id,
          expandRoundStitchOperations(
            node.children,
            0,
            node.id === skipLeadingChainRowId,
            colorByNodeId.get(node.id),
            loopByNodeId.get(node.id),
          ),
        );
      }

      const flatProfile = buildFlatSheetProfile(
        workingFlatRows,
        rowStitchOpsByNodeId,
        colorByNodeId,
        stitchWidth,
        stitchHeight,
        rowFoundationChain,
      );

      const warnings: string[] = [];
      if (validation.errorCount > 0) {
        warnings.push(
          `Pattern has ${validation.errorCount} validation ${validation.errorCount === 1 ? "error" : "errors"}; 3D shape is a best-effort approximation.`,
        );
      }

      return {
        status: "ready",
        shapeClassification: "flat-sheet",
        rings: flatProfile.rings,
        lathePoints: flatProfile.lathePoints,
        radialSegments,
        height: flatProfile.height,
        maxRadius: flatProfile.maxRadius,
        warnings,
      };
    }

    // 2) Untaian rantai berdiri sendiri (`Round 1: 8 CH` atau `Row 1: 8 CH`)
    const standaloneChainNodes =
      chainOnlyRoundNodes.length > 0 ? chainOnlyRoundNodes : chainOnlyRowNodes;
    if (standaloneChainNodes.length > 0) {
      const linkStep = stitchWidth * 0.86;
      const rings: CrossSectionRing[] = standaloneChainNodes.map((node, idx) => {
        const count = chainCountByNodeId.get(node.id) ?? 1;
        const halfSpan = Math.max(stitchWidth * 0.45, ((count - 1) * linkStep) / 2);
        const yPos = (idx - (standaloneChainNodes.length - 1) / 2) * (stitchHeight * 0.6);
        const ops: ExpandedStitchOperation[] = Array.from({ length: count }, () => ({
          opKind: "chain",
          stitchKind: "SC",
          heightMultiplier: 0.55,
        }));
        return {
          roundNumber: node.number,
          y: Number(yPos.toFixed(4)),
          radius: Number(halfSpan.toFixed(4)),
          stitchCount: count,
          sourceType: node.type,
          operations: Array(count).fill("chain"),
          stitchOperations: ops,
          averageHeightMultiplier: 0.55,
          effectiveStitchHeight: Number((stitchHeight * 0.55).toFixed(4)),
          isChainOnly: true,
          color: colorByNodeId.get(node.id),
        };
      });

      const maxHalfSpan = Math.max(...rings.map((r) => r.radius), stitchWidth * 0.5);
      const totalHeight = Number((stitchHeight * 0.55 * rings.length).toFixed(4));
      const warnings: string[] = [];
      if (chainOnlyRoundNodes.length > 0 && flatRows.length > 0) {
        warnings.push(
          `${flatRows.length} flat Row ${flatRows.length === 1 ? "entry was" : "entries were"} omitted from circular 3D approximation.`,
        );
      }

      return {
        status: chainOnlyRoundNodes.length > 0 && flatRows.length > 0 ? "partial" : "ready",
        shapeClassification: "chain",
        rings,
        lathePoints: [
          [0.036, Number((-totalHeight / 2).toFixed(4))],
          [0.036, Number((totalHeight / 2).toFixed(4))],
        ],
        radialSegments,
        height: totalHeight,
        maxRadius: Number(maxHalfSpan.toFixed(4)),
        warnings,
      };
    }

    // 3) Instruksi non-kosong tanpa stitch kerja maupun CH (mis. hanya JOIN / SL ST / MR saja)
    const hasUnsupportedOnlyInstructions = [...roundNodes, ...rowNodes].some((container) =>
      container.children.some(
        (child) => child.type === "join" || (child.type === "stitch" && child.kind === "SL_ST"),
      ),
    );
    if (hasUnsupportedOnlyInstructions) {
      return {
        status: "unsupported",
        shapeClassification: "unsupported",
        rings: [],
        lathePoints: [],
        radialSegments,
        height: 0,
        maxRadius: 0,
        warnings: ["Join-only or slip-stitch-only patterns do not have standalone 3D volume yet."],
        message:
          "Join-only or slip-stitch-only instructions cannot generate a standalone 3D shape yet. Add working stitches (CH, SC, HDC, DC, INC, DEC).",
      };
    }

    return {
      status: "empty",
      shapeClassification: "empty",
      rings: [],
      lathePoints: [],
      radialSegments,
      height: 0,
      maxRadius: 0,
      warnings: [],
      message:
        "Add stitches (CH, SC, HDC, DC, INC, DEC) inside a Round or Row to preview a 3D shape.",
    };
  }

  // Deteksi rantai fondasi (foundation chain) untuk alas oval:
  // 1) Round pertama hanya berisi CH (>= 2 CH) sebelum round kerja pertama, ATAU
  // 2) Round kerja pertama diawali CH (>= 2 CH) tanpa Magic Ring (mis. `Round 1: 6 CH, 12 SC`).
  let foundationChain: FoundationChainSpec | undefined;
  let skipLeadingChainNodeId: string | null = null;
  const firstRoundNode = roundNodes[0];
  if (firstRoundNode) {
    const firstChainCount = chainCountByNodeId.get(firstRoundNode.id) ?? 0;
    const isFirstChainOnly = chainOnlyRoundNodes.some((n) => n.id === firstRoundNode.id);
    if (isFirstChainOnly && firstChainCount >= 2) {
      foundationChain = {
        count: firstChainCount,
        roundNumber: firstRoundNode.number,
        color: colorByNodeId.get(firstRoundNode.id),
      };
    } else if (
      firstRoundNode.id === circularRounds[0].nodeId &&
      !circularRounds[0].startsWithMagicRing &&
      firstRoundNode.children[0]?.type === "chain" &&
      firstRoundNode.children[0].count >= 2
    ) {
      foundationChain = {
        count: firstRoundNode.children[0].count,
        roundNumber: firstRoundNode.number,
        color: colorByNodeId.get(firstRoundNode.id),
      };
      skipLeadingChainNodeId = firstRoundNode.id;
    }
  }

  const stitchOpsByNodeId = new Map<string, ExpandedStitchOperation[]>();
  for (const node of roundNodes) {
    stitchOpsByNodeId.set(
      node.id,
      expandRoundStitchOperations(
        node.children,
        0,
        node.id === skipLeadingChainNodeId,
        colorByNodeId.get(node.id),
        loopByNodeId.get(node.id),
      ),
    );
  }

  const profile = buildLatheProfile(
    circularRounds,
    stitchOpsByNodeId,
    colorByNodeId,
    stitchWidth,
    stitchHeight,
    foundationChain,
    startAngleDeg,
    spiralDriftStitches,
    stuffingMode,
  );
  const shellRings = profile.rings.filter((r) => !r.isChainOnly);
  const rawClassification = classifyRingProfile(shellRings, profile.height, profile.maxRadius);
  const shapeClassification =
    foundationChain && rawClassification === "cylinder" ? "oval" : rawClassification;

  const warnings: string[] = [];
  if (flatRows.length > 0) {
    warnings.push(
      `${flatRows.length} flat Row ${flatRows.length === 1 ? "entry was" : "entries were"} omitted from circular 3D approximation.`,
    );
  }

  if (validation.errorCount > 0) {
    warnings.push(
      `Pattern has ${validation.errorCount} validation ${validation.errorCount === 1 ? "error" : "errors"}; 3D shape is a best-effort approximation.`,
    );
  }

  return {
    status: flatRows.length > 0 ? "partial" : "ready",
    shapeClassification,
    rings: profile.rings,
    lathePoints: profile.lathePoints,
    radialSegments,
    height: profile.height,
    maxRadius: profile.maxRadius,
    warnings,
  };
}
