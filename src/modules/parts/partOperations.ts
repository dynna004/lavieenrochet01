/**
 * Operasi murni (pure & immutable) untuk mengelola daftar bagian amigurumi (`AmigurumiPart`).
 * Dipisah dari React agar logika tambah, rename, urutkan, dan hapus part mudah diuji.
 */
import { createId } from "../../shared";
import { createEmptyPatternDocument, type PatternNode } from "../pattern-domain";
import {
  DEFAULT_PART_COLORS,
  type AmigurumiPart,
  type PartTransform,
  type SafetyEyesConfig,
  type StitchMarkerConfig,
  type Vector3Tuple,
} from "./types";

/** Jarak & posisi awal default pada sumbu Y (`order 0 -> Y = 1`, `order 1 -> Y = 2`, dst.). */
export const DEFAULT_PART_Y_STEP = 1;

/**
 * Rotasi default `[0, 0, Math.PI]` (180° sumbu Z) sehingga sisi Magic Ring / Round 1
 * berada di ATAS sambil mempertahankan wajah depan (`+Z`) menghadap kamera.
 */
export const DEFAULT_PART_ROTATION: Vector3Tuple = [0, 0, Number(Math.PI.toFixed(4))];

/** Membuat transformasi 3D bawaan untuk part baru atau saat tombol Reset diklik. */
export function createDefaultPartTransform(order = 0): PartTransform {
  return {
    position: [0, (order + 1) * DEFAULT_PART_Y_STEP, 0],
    rotation: [...DEFAULT_PART_ROTATION],
    scale: [1, 1, 1],
  };
}

/** Menormalkan sudut derajat ke rentang `(-180, 180]`. */
function normalizeDegrees(deg: number): number {
  let wrapped = ((deg % 360) + 360) % 360;
  if (wrapped > 180) {
    wrapped -= 360;
  }
  return wrapped;
}

/**
 * Mengembalikan `true` jika transformasi sedang dalam posisi terbalik (Upside Down)
 * dibanding orientasi default (MR/Round 1 di atas pada Rot Z ≈ 180°).
 */
export function isTransformUpsideDown(transform: PartTransform): boolean {
  const zDeg = normalizeDegrees((transform.rotation[2] * 180) / Math.PI);
  return Math.abs(zDeg) < 90;
}

/**
 * Membalik orientasi part 180° terhadap sumbu Z (MR/Round 1 di atas <-> di bawah)
 * sambil menjaga wajah depan (`+Z`) dan rotasi X/Y lainnya tetap utuh.
 */
export function toggleTransformUpsideDown(transform: PartTransform): PartTransform {
  const currentZDeg = normalizeDegrees((transform.rotation[2] * 180) / Math.PI);
  const nextZDeg = normalizeDegrees(currentZDeg + 180);
  const nextZRad = Math.abs(nextZDeg) < 0.01 ? 0 : Number(((nextZDeg * Math.PI) / 180).toFixed(4));
  return {
    ...transform,
    rotation: [transform.rotation[0], transform.rotation[1], nextZRad],
  };
}

/** Menyalin pohon PatternNode secara rekursif dengan ID baru agar part duplikat independen. */
function clonePatternNodesWithFreshIds(nodes: PatternNode[]): PatternNode[] {
  return nodes.map((node) => {
    const freshId = createId("node");
    if (node.type === "round" || node.type === "row" || node.type === "repeat") {
      return {
        ...node,
        id: freshId,
        children: clonePatternNodesWithFreshIds(node.children),
      };
    }
    return {
      ...node,
      id: freshId,
    };
  });
}

/** Menghasilkan nama salinan yang rapi (mis. "Leg" -> "Leg 2", "Leg 2" -> "Leg 3"). */
function buildDuplicatePartName(baseName: string, existingParts: AmigurumiPart[]): string {
  const existingNames = new Set(existingParts.map((p) => p.name.toLowerCase()));
  const stripped = baseName.replace(/\s+\d+$/, "").trim() || baseName;

  let suffix = 2;
  while (existingNames.has(`${stripped} ${suffix}`.toLowerCase())) {
    suffix += 1;
  }
  return `${stripped} ${suffix}`;
}

/** Merapikan ulang nomor urut (`order`: 0, 1, 2, ...) setelah penambahan, hapus, atau reorder. */
export function normalizePartOrder(parts: AmigurumiPart[]): AmigurumiPart[] {
  return parts.map((part, index) => ({
    ...part,
    order: index,
  }));
}

export function createPart(name: string, order: number, color?: string): AmigurumiPart {
  const trimmedName = name.trim();
  if (!trimmedName) {
    throw new Error("Part name cannot be empty.");
  }

  const defaultColor = DEFAULT_PART_COLORS[order % DEFAULT_PART_COLORS.length];

  return {
    id: createId("part"),
    name: trimmedName,
    pattern: createEmptyPatternDocument(),
    transform: createDefaultPartTransform(order),
    appearance: {
      color: color ?? defaultColor,
    },
    order,
    visible: true,
  };
}

export function addPart(
  parts: AmigurumiPart[],
  name: string,
): { parts: AmigurumiPart[]; createdPart: AmigurumiPart } {
  const createdPart = createPart(name, parts.length);
  return {
    parts: normalizePartOrder([...parts, createdPart]),
    createdPart,
  };
}

export function renamePart(
  parts: AmigurumiPart[],
  partId: string,
  nextName: string,
): AmigurumiPart[] {
  const trimmedName = nextName.trim();
  if (!trimmedName) {
    throw new Error("Part name cannot be empty.");
  }

  return parts.map((part) => (part.id === partId ? { ...part, name: trimmedName } : part));
}

export function reorderPart(
  parts: AmigurumiPart[],
  partId: string,
  direction: "up" | "down",
): AmigurumiPart[] {
  const currentIndex = parts.findIndex((part) => part.id === partId);
  if (currentIndex === -1) {
    return parts;
  }

  const targetIndex = direction === "up" ? currentIndex - 1 : currentIndex + 1;
  if (targetIndex < 0 || targetIndex >= parts.length) {
    return parts;
  }

  const nextParts = [...parts];
  const [moved] = nextParts.splice(currentIndex, 1);
  nextParts.splice(targetIndex, 0, moved);
  return normalizePartOrder(nextParts);
}

/**
 * Menghapus part dan menentukan `nextActivePartId` secara aman:
 * - Jika part yang dihapus bukan part aktif -> part aktif tetap.
 * - Jika part aktif dihapus -> otomatis pindah ke part tetangga, atau `null` bila habis.
 */
export function removePart(
  parts: AmigurumiPart[],
  partId: string,
  activePartId: string | null,
): { parts: AmigurumiPart[]; nextActivePartId: string | null } {
  const removedIndex = parts.findIndex((part) => part.id === partId);
  if (removedIndex === -1) {
    return { parts, nextActivePartId: activePartId };
  }

  const remaining = normalizePartOrder(parts.filter((part) => part.id !== partId));

  if (activePartId !== partId) {
    return { parts: remaining, nextActivePartId: activePartId };
  }

  if (remaining.length === 0) {
    return { parts: remaining, nextActivePartId: null };
  }

  const fallbackIndex = Math.min(removedIndex, remaining.length - 1);
  return {
    parts: remaining,
    nextActivePartId: remaining[fallbackIndex].id,
  };
}

/**
 * Memperbarui transformasi 3D (posisi, rotasi, skala) untuk satu part tertentu
 * secara immutable tanpa mengubah pola crochet-nya.
 */
export function updatePartTransform(
  parts: AmigurumiPart[],
  partId: string,
  transform: PartTransform,
): AmigurumiPart[] {
  return parts.map((part) => (part.id === partId ? { ...part, transform } : part));
}

/**
 * Mengubah warna benang satu part secara immutable tanpa menyentuh `pattern` (FR-10).
 */
export function updatePartColor(
  parts: AmigurumiPart[],
  partId: string,
  color: string,
): AmigurumiPart[] {
  const trimmed = color.trim();
  if (!trimmed) {
    return parts;
  }

  return parts.map((part) =>
    part.id === partId ? { ...part, appearance: { ...part.appearance, color: trimmed } } : part,
  );
}

/**
 * Memperbarui konfigurasi mata amigurumi (Safety Eyes) pada satu part tanpa mengubah polanya.
 */
export function updatePartSafetyEyes(
  parts: AmigurumiPart[],
  partId: string,
  safetyEyes: SafetyEyesConfig,
): AmigurumiPart[] {
  return parts.map((part) =>
    part.id === partId
      ? {
          ...part,
          appearance: {
            ...part.appearance,
            safetyEyes: { ...safetyEyes },
          },
        }
      : part,
  );
}

/**
 * Memperbarui konfigurasi Titik Awal Round (Stitch Marker) & Geser Spiral pada satu part
 * tanpa mengubah isi `PatternDocument`.
 */
export function updatePartStitchMarker(
  parts: AmigurumiPart[],
  partId: string,
  stitchMarker: StitchMarkerConfig,
): AmigurumiPart[] {
  return parts.map((part) =>
    part.id === partId
      ? {
          ...part,
          appearance: {
            ...part.appearance,
            stitchMarker: { ...stitchMarker },
          },
        }
      : part,
  );
}

/**
 * Mengubah status visibilitas (`visible`) satu part untuk menampilkan/menyembunyikannya di 3D Preview.
 */
export function togglePartVisibility(parts: AmigurumiPart[], partId: string): AmigurumiPart[] {
  return parts.map((part) => (part.id === partId ? { ...part, visible: !part.visible } : part));
}

/**
 * Menduplikasi satu part beserta seluruh pola, warna, rotasi, dan skalanya (cocok untuk
 * membuat sepasang kaki, tangan, atau telinga amigurumi).
 * - Seluruh ID node pola dibuat baru agar pengeditan part hasil duplikat tidak mengubah part asli.
 * - Posisi X otomatis digeser sedikit (atau dicerminkan jika posisi X tidak 0) supaya kedua part
 *   langsung terlihat berdampingan di 3D dan mudah disambungkan.
 */
export function duplicatePart(
  parts: AmigurumiPart[],
  partId: string,
): { parts: AmigurumiPart[]; duplicatedPart: AmigurumiPart } | null {
  const sourceIndex = parts.findIndex((part) => part.id === partId);
  if (sourceIndex === -1) {
    return null;
  }

  const source = parts[sourceIndex];
  const [srcX, srcY, srcZ] = source.transform.position;
  // Jika X != 0, cerminkan ke sisi seberang (-X) agar simetris kiri/kanan; jika X == 0, geser +1.1
  const nextX =
    Math.abs(srcX) > 0.05 ? Number((-srcX).toFixed(2)) : Number((srcX + 1.1).toFixed(2));

  const duplicatedPart: AmigurumiPart = {
    id: createId("part"),
    name: buildDuplicatePartName(source.name, parts),
    pattern: {
      id: createId("pattern"),
      instructions: clonePatternNodesWithFreshIds(source.pattern.instructions),
      metadata: source.pattern.metadata ? { ...source.pattern.metadata } : undefined,
    },
    transform: {
      position: [nextX, srcY, srcZ],
      rotation: [...source.transform.rotation],
      scale: [...source.transform.scale],
    },
    appearance: {
      ...source.appearance,
      safetyEyes: source.appearance.safetyEyes ? { ...source.appearance.safetyEyes } : undefined,
      stitchMarker: source.appearance.stitchMarker
        ? { ...source.appearance.stitchMarker }
        : undefined,
    },
    order: sourceIndex + 1,
    visible: source.visible,
  };

  const nextParts = [...parts];
  nextParts.splice(sourceIndex + 1, 0, duplicatedPart);

  return {
    parts: normalizePartOrder(nextParts),
    duplicatedPart,
  };
}
