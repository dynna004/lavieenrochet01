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
import type { PatternDocument } from "../pattern-domain";
import { validatePatternDocument, type RoundValidationMetrics } from "../pattern-validator";
import type {
  CrossSectionRing,
  GeometryProfileOptions,
  PartGeometryData,
  ShapeClassification,
} from "./types";

const DEFAULT_STITCH_WIDTH = 0.18;
const DEFAULT_STITCH_HEIGHT = 0.18;
const DEFAULT_RADIAL_SEGMENTS = 36;
const MIN_VERTICAL_STEP_RATIO = 0.32;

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

  // Hanya melebar atau hanya menyempit secara monoton -> kerucut / meruncing
  if (hasIncrease && !hasDecrease) {
    return rings[0].stitchCount <= 8 ? "cone" : "tapered";
  }
  if (hasDecrease && !hasIncrease) {
    return rings[rings.length - 1].stitchCount <= 8 ? "cone" : "tapered";
  }

  // Melebar lalu menyempit -> bedakan bola (sphere) vs lonjong (oval) dari rasio tinggi/diameter
  const diameter = Math.max(maxRadius * 2, 0.001);
  const aspectRatio = totalHeight / diameter;

  if (aspectRatio >= 0.68 && aspectRatio <= 1.25) {
    return "sphere";
  }

  if (aspectRatio > 1.25) {
    return "oval";
  }

  return "custom";
}

function buildLatheProfile(
  circularRounds: RoundValidationMetrics[],
  stitchWidth: number,
  stitchHeight: number,
): {
  rings: CrossSectionRing[];
  lathePoints: [number, number][];
  height: number;
  maxRadius: number;
} {
  const rawRings: CrossSectionRing[] = [];
  let currentY = 0;

  for (let i = 0; i < circularRounds.length; i += 1) {
    const round = circularRounds[i];
    const radius = (round.calculatedCount * stitchWidth) / (2 * Math.PI);

    if (i > 0) {
      const prevRadius = rawRings[i - 1].radius;
      const dr = Math.abs(radius - prevRadius);
      // Pendekatan panjang benang: perubahan radius besar menghasilkan kenaikan Y lebih landai (melengkung)
      const horizontalComponent = dr * 0.72;
      const verticalSquared = Math.max(
        0,
        stitchHeight * stitchHeight - horizontalComponent * horizontalComponent,
      );
      const dy = Math.max(stitchHeight * MIN_VERTICAL_STEP_RATIO, Math.sqrt(verticalSquared));
      currentY += dy;
    }

    rawRings.push({
      roundNumber: round.number,
      y: currentY,
      radius,
      stitchCount: round.calculatedCount,
      sourceType: "round",
    });
  }

  const rawPoints: [number, number][] = [];
  const firstRound = circularRounds[0];
  const lastRound = circularRounds[circularRounds.length - 1];
  const firstRing = rawRings[0];
  const lastRing = rawRings[rawRings.length - 1];

  // Tutup ujung bawah jika diawali Magic Ring atau lingkaran kecil (<= 8 stitch)
  const shouldCloseBottom = firstRound.startsWithMagicRing || firstRound.calculatedCount <= 8;
  if (shouldCloseBottom) {
    rawPoints.push([0, firstRing.y - stitchHeight * 0.35]);
  }

  // Untuk pola 1 round saja, beri ketebalan minimal agar tetap membentuk cakram yang terlihat
  if (rawRings.length === 1) {
    rawPoints.push([firstRing.radius, firstRing.y]);
    rawPoints.push([firstRing.radius, firstRing.y + stitchHeight * 0.5]);
    if (shouldCloseBottom) {
      rawPoints.push([0, firstRing.y + stitchHeight * 0.5]);
    }
  } else {
    for (const ring of rawRings) {
      rawPoints.push([ring.radius, ring.y]);
    }
  }

  // Tutup ujung atas jika pola menyempit ke jumlah stitch kecil (<= 8) setelah round yang lebih lebar
  const maxRadius = Math.max(...rawRings.map((r) => r.radius), 0);
  const narrowedAtTop =
    rawRings.length >= 2 && lastRound.calculatedCount <= 8 && lastRing.radius < maxRadius - 0.01;
  if (narrowedAtTop) {
    rawPoints.push([0, lastRing.y + stitchHeight * 0.35]);
  }

  // Pusatkan koordinat Y di sekitar 0 agar transform posisi part intuitif
  const minY = Math.min(...rawPoints.map((pt) => pt[1]));
  const maxY = Math.max(...rawPoints.map((pt) => pt[1]));
  const midY = (minY + maxY) / 2;
  const height = Math.max(maxY - minY, 0);

  const centeredRings = rawRings.map((ring) => ({
    ...ring,
    y: Number((ring.y - midY).toFixed(4)),
    radius: Number(ring.radius.toFixed(4)),
  }));

  const centeredPoints: [number, number][] = rawPoints.map(([r, y]) => [
    Number(r.toFixed(4)),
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

  if (circularRounds.length === 0) {
    if (flatRows.length > 0) {
      return {
        status: "unsupported",
        shapeClassification: "unsupported",
        rings: [],
        lathePoints: [],
        radialSegments,
        height: 0,
        maxRadius: 0,
        warnings: [
          "Flat Row-only patterns are not yet supported by the MVP circular 3D generator.",
        ],
        message:
          "Flat Row-only patterns cannot be approximated as circular amigurumi yet. Use Round instructions for 3D preview.",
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
      message: "Add stitches (SC, HDC, DC, INC, DEC) inside a Round to preview a 3D shape.",
    };
  }

  const profile = buildLatheProfile(circularRounds, stitchWidth, stitchHeight);
  const shapeClassification = classifyRingProfile(profile.rings, profile.height, profile.maxRadius);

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
