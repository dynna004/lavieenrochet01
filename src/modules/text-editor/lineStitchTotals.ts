/**
 * Helper murni untuk menghitung & menyisipkan total stitch per baris (`(12)`) di Text Editor.
 * - Setiap baris `Round` / `Row` yang valid dihitung secara independen sehingga nomor baris
 *   selalu cocok 1-ke-1 meskipun ada baris kosong, komentar `#`, atau baris lain sedang diketik.
 * - Tidak pernah menghapus atau merusak draft baris yang belum selesai / invalid.
 */
import { parsePatternText } from "../pattern-parser";
import { validatePatternDocument } from "../pattern-validator";

export type LineTotalStatus = "missing" | "match" | "mismatch";

export interface LineStitchTotal {
  /** Nomor baris 1-based sesuai posisi di Text Editor. */
  lineNumber: number;
  /** Kolom 1-based di Monaco tempat dekorasi `(N)` disisipkan di akhir baris. */
  endColumn: number;
  /** Total stitch kerja yang dihasilkan oleh baris ini. */
  calculatedCount: number;
  /** Total yang ditulis pengguna di akhir baris `(N)`, jika ada. */
  declaredCount?: number;
  /** Status perbandingan antara hitungan otomatis dan `(N)` tertulis di teks. */
  status: LineTotalStatus;
  /** True jika sebelum `endColumn` sudah ada spasi (mencegah spasi ganda pada hint inline). */
  hasTrailingSpace: boolean;
}

const TRAILING_DECLARED_COUNT_REGEX = /\(\s*\d+\s*\)$/;

/**
 * Menghitung total stitch per baris untuk setiap baris `Round` / `Row` valid pada `text`.
 * Baris kosong, komentar `#`, baris invalid, atau round tanpa stitch kerja (mis. `Round 2: ` atau `8 CH`)
 * dilewati dengan aman.
 */
export function computeLineStitchTotals(text: string): LineStitchTotal[] {
  if (!text) {
    return [];
  }

  const lines = text.split(/\r?\n/);
  const totals: LineStitchTotal[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("//")) {
      continue;
    }

    const parsed = parsePatternText(rawLine);
    if (!parsed.ok || parsed.document.instructions.length !== 1) {
      continue;
    }

    const node = parsed.document.instructions[0];
    if (node.type !== "round" && node.type !== "row") {
      continue;
    }

    const validation = validatePatternDocument(parsed.document);
    const metrics = validation.rounds[0];
    if (!metrics || metrics.calculatedCount <= 0) {
      continue;
    }

    const trimmedEnd = rawLine.trimEnd();
    const endColumn = rawLine.length + 1;
    const hasTrailingSpace = rawLine.length > trimmedEnd.length;

    const declaredCount = node.declaredCount;
    const status: LineTotalStatus =
      declaredCount === undefined
        ? "missing"
        : declaredCount === metrics.calculatedCount
          ? "match"
          : "mismatch";

    totals.push({
      lineNumber: i + 1,
      endColumn,
      calculatedCount: metrics.calculatedCount,
      declaredCount,
      status,
      hasTrailingSpace,
    });
  }

  return totals;
}

/**
 * Mengembalikan true jika ada minimal satu baris `Round` / `Row` yang belum memiliki `(N)`
 * atau memiliki angka `(N)` yang berbeda dari hasil hitungan otomatis.
 */
export function hasMissingOrMismatchedTotals(totals: LineStitchTotal[]): boolean {
  return totals.some((item) => item.status !== "match");
}

/**
 * Menyisipkan atau memperbarui total `(N)` secara langsung ke teks pola untuk setiap baris
 * `Round` / `Row` yang valid (contoh: `Round 2: 6 INC` -> `Round 2: 6 INC (12)`).
 * Gaya penulisan pengguna, baris kosong, komentar `#`, dan baris invalid tetap dipertahankan utuh.
 */
export function applyTotalsToPatternText(text: string): string {
  if (!text) {
    return text;
  }

  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  const totalsByLine = new Map<number, LineStitchTotal>();
  for (const total of computeLineStitchTotals(text)) {
    totalsByLine.set(total.lineNumber, total);
  }

  const updatedLines = lines.map((rawLine, index) => {
    const info = totalsByLine.get(index + 1);
    if (!info || info.status === "match") {
      return rawLine;
    }

    const trimmedEnd = rawLine.trimEnd();
    if (info.status === "mismatch" && TRAILING_DECLARED_COUNT_REGEX.test(trimmedEnd)) {
      return trimmedEnd.replace(TRAILING_DECLARED_COUNT_REGEX, `(${info.calculatedCount})`);
    }

    return `${trimmedEnd} (${info.calculatedCount})`;
  });

  return updatedLines.join(eol);
}
