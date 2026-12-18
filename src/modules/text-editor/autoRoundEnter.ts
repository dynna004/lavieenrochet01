/**
 * Helper murni untuk fitur auto-increment Round/Row saat menekan Enter di Text Editor.
 * - Jika baris sebelum kursor berbentuk `Round X: <isi>` (atau `R1: <isi>`, `Row 1: <isi>`,
 *   termasuk tag warna/loop seperti `Round 5 [#ff0000, BLO]: 24 SC`), menekan Enter akan
 *   otomatis menyisipkan baris baru dengan awalan `Round (X+1): ` (sesuai gaya penulisan baris).
 * - Jika baris hanya berisi awalan kosong (`Round 2: `) tanpa isi setelah `:`, Enter dibiarkan
 *   membuat baris kosong biasa agar pengguna mudah menghapus/menghentikan urutan.
 */

const MAX_AUTO_ROUND_NUMBER = 999;

/**
 * Mencocokkan awalan container crochet di sisi kiri kursor:
 * - group 1: indentasi awal (opsional)
 * - group 2: kata kunci (`Round`, `Row`, atau `R`)
 * - group 3: spasi antara kata kunci & nomor (mis. `" "` pada `Round 1` atau `""` pada `R1`)
 * - group 4: nomor round/row saat ini
 * - group 5: isi instruksi setelah titik dua (`:`)
 */
const ROUND_HEADER_REGEX = /^(\s*)(Round|Row|R)(\s*)(\d+)(?:\s*\[[^\]]*\])?:\s*(.*)$/i;

/**
 * Mengembalikan awalan baris berikutnya (mis. `"Round 2: "`, `"R2: "`, `"Row 3: "`)
 * berdasarkan teks baris saat ini sebelum posisi kursor, atau `null` jika tidak perlu auto-prefix.
 */
export function getNextRoundPrefix(lineBeforeCursor: string): string | null {
  const match = ROUND_HEADER_REGEX.exec(lineBeforeCursor);
  if (!match) {
    return null;
  }

  const [, indent, keyword, separator, rawNumber, bodyAfterColon] = match;
  // Jangan terus menambah `Round X+1:` jika baris saat ini masih kosong setelah `:`
  if (bodyAfterColon.trim().length === 0) {
    return null;
  }

  const currentNumber = Number.parseInt(rawNumber, 10);
  if (
    !Number.isFinite(currentNumber) ||
    currentNumber < 1 ||
    currentNumber >= MAX_AUTO_ROUND_NUMBER
  ) {
    return null;
  }

  return `${indent}${keyword}${separator}${currentNumber + 1}: `;
}

export interface AutoRoundEnterResult {
  nextText: string;
  nextCursorOffset: number;
  insertedPrefix: string;
}

/**
 * Menghitung teks baru dan posisi kursor untuk `<textarea>` saat pengguna menekan Enter.
 * Mengembalikan `null` jika perilaku Enter standar harus dipertahankan.
 */
export function computeAutoRoundEnter(
  text: string,
  selectionStart: number,
  selectionEnd: number,
): AutoRoundEnterResult | null {
  const safeStart = Math.max(0, Math.min(selectionStart, text.length));
  const safeEnd = Math.max(safeStart, Math.min(selectionEnd, text.length));

  const lastNewlineIdx = text.lastIndexOf("\n", safeStart - 1);
  const lineStartIdx = lastNewlineIdx === -1 ? 0 : lastNewlineIdx + 1;
  const lineBeforeCursor = text.slice(lineStartIdx, safeStart).replace(/\r$/, "");

  const nextPrefix = getNextRoundPrefix(lineBeforeCursor);
  if (!nextPrefix) {
    return null;
  }

  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const insertion = `${eol}${nextPrefix}`;
  const nextText = text.slice(0, safeStart) + insertion + text.slice(safeEnd);
  const nextCursorOffset = safeStart + insertion.length;

  return {
    nextText,
    nextCursorOffset,
    insertedPrefix: nextPrefix,
  };
}
