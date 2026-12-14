/**
 * Kontrak tipe untuk hasil validasi, perhitungan stitch per round/row,
 * serta antarmuka `PatternEngine` yang menjadi batas (boundary) antara UI
 * dan engine pemrosesan pola (TypeScript sekarang, Rust/WASM di Phase 7).
 */
import type { PatternDiagnostic, PatternDocument } from "../pattern-domain";
import type { ParseResult } from "../pattern-parser";

/** Ringkasan perhitungan stitch dan diagnostik untuk 1 Round atau 1 Row. */
export interface RoundValidationMetrics {
  nodeId: string;
  containerType: "round" | "row";
  number: number;
  /** Baris logis (1-based) pada dokumen kanonis untuk keperluan penandaan diagnostik. */
  line: number;
  /** Jumlah stitch yang tersedia dari round/row sebelumnya (`null` jika awal / MR). */
  inputCount: number | null;
  /** Jumlah stitch dari putaran sebelumnya yang dipakai (dikonsumsi) oleh instruksi di round ini. */
  consumedStitches: number;
  /** Jumlah stitch baru yang dihasilkan oleh round/row ini. */
  producedStitches: number;
  /** Jumlah stitch akhir yang ditulis manual oleh pengguna, misal `(12)`. */
  declaredCount?: number;
  /** Jumlah stitch akhir hasil perhitungan engine (= producedStitches). */
  calculatedCount: number;
  startsWithMagicRing: boolean;
  hasChain: boolean;
  hasSlipStitch: boolean;
  diagnostics: PatternDiagnostic[];
}

/** Hasil validasi menyeluruh untuk satu `PatternDocument`. */
export interface PatternValidationResult {
  /** Bernilai `true` jika tidak ada error (warning saja tetap dianggap valid). */
  valid: boolean;
  rounds: RoundValidationMetrics[];
  /** Jumlah stitch aktif pada round/row terakhir (0 jika dokumen kosong). */
  finalStitchCount: number;
  /** Total akumulasi stitch yang dikerjakan di seluruh dokumen. */
  totalStitchesWorked: number;
  diagnostics: PatternDiagnostic[];
  errorCount: number;
  warningCount: number;
}

/**
 * Batas antarmuka PatternEngine versi 1.
 * Baik engine TypeScript (Phase 4) maupun adapter Rust/WASM (Phase 7)
 * harus memenuhi kontrak yang identik agar hasil keduanya bisa diuji kesetaraannya.
 */
export interface PatternEngine {
  readonly engineName: string;
  readonly contractVersion: number;
  parse(text: string, existingDocId?: string): ParseResult;
  serialize(document: PatternDocument): string;
  validate(document: PatternDocument): PatternValidationResult;
}

