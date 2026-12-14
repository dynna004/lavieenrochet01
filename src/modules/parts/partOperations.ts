/**
 * Operasi murni (pure & immutable) untuk mengelola daftar bagian amigurumi (`AmigurumiPart`).
 * Dipisah dari React agar logika tambah, rename, urutkan, dan hapus part mudah diuji.
 */
import { createId } from "../../shared";
import { createEmptyPatternDocument } from "../pattern-domain";
import { DEFAULT_PART_COLORS, type AmigurumiPart, type PartTransform } from "./types";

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
    transform: {
      position: [0, order * 1.2, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    },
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
 * Mengubah status visibilitas (`visible`) satu part untuk menampilkan/menyembunyikannya di 3D Preview.
 */
export function togglePartVisibility(parts: AmigurumiPart[], partId: string): AmigurumiPart[] {
  return parts.map((part) => (part.id === partId ? { ...part, visible: !part.visible } : part));
}
