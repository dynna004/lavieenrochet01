/**
 * Jenis tusukan (stitch) dasar yang didukung MVP.
 * SL_ST merepresentasikan Slip Stitch ("SL ST" di notasi teks).
 */
export type StitchKind = "SC" | "HDC" | "DC" | "SL_ST";

/**
 * Kontrak dasar semua node pola agar tiap blok/instruksi punya ID stabil.
 * ID ini dipakai oleh Puzzle Editor (drag-and-drop), diagnostik, dan pembaruan node.
 */
export interface BaseNode {
  id: string;
}

/**
 * Discriminated Union untuk semua node instruksi dalam Canonical Pattern Model.
 * Field `type` membedakan bentuk data tiap instruksi (mis. round, magicRing, repeat).
 */
export type PatternNode =
  | (BaseNode & {
      /** Pengerjaan melingkar (in-the-round), umum untuk kepala/badan amigurumi. */
      type: "round";
      number: number;
      children: PatternNode[];
      /** Jumlah stitch akhir yang ditulis di pola, misal angka 12 pada "(12)". */
      declaredCount?: number;
      /** Warna benang khusus untuk round ini (opsional, misal "#7b9e89"). Jika kosong, ikut warna part. */
      color?: string;
    })
  | (BaseNode & {
      /** Pengerjaan bolak-balik/datar (flat), terpisah dari round karena mekanismenya beda. */
      type: "row";
      number: number;
      children: PatternNode[];
      declaredCount?: number;
      /** Warna benang khusus untuk row ini (opsional, misal "#7b9e89"). */
      color?: string;
    })
  | (BaseNode & {
      /** Instruksi Magic Ring ("MR") sebagai titik awal putaran melingkar. */
      type: "magicRing";
    })
  | (BaseNode & {
      /** Tusukan standar seperti "6 SC" atau "2 HDC". */
      type: "stitch";
      kind: StitchKind;
      count: number;
      /** Warna benang khusus untuk blok tusukan ini (opsional, misal "#ffffff"). */
      color?: string;
    })
  | (BaseNode & {
      /** Increase ("INC"): menambah jumlah stitch (default stitch = SC). */
      type: "increase";
      stitch: StitchKind;
      count: number;
      /** Warna benang khusus untuk blok increase ini (opsional). */
      color?: string;
    })
  | (BaseNode & {
      /** Decrease ("DEC"): mengurangi jumlah stitch (default stitch = SC). */
      type: "decrease";
      stitch: StitchKind;
      count: number;
      /** Warna benang khusus untuk blok decrease ini (opsional). */
      color?: string;
    })
  | (BaseNode & {
      /** Chain ("CH"): rantai struktural (default tidak otomatis dihitung ke total round). */
      type: "chain";
      count: number;
    })
  | (BaseNode & {
      /** Pengulangan grup instruksi, misal "(SC, INC) x6" -> times: 6, children: [SC, INC]. */
      type: "repeat";
      times: number;
      children: PatternNode[];
      /** Warna benang khusus untuk seluruh grup pengulangan ini (opsional). */
      color?: string;
    })
  | (BaseNode & {
      /** Instruksi penyambungan eksplisit, misal "JOIN SL_ST". */
      type: "join";
      method: string;
    })
  | (BaseNode & {
      /** Catatan pengguna (baris diawali "#" atau "//") agar tidak hilang saat round-trip. */
      type: "note";
      text: string;
    });

export interface PatternDocumentMetadata {
  notes?: string;
  source?: string;
}

/**
 * Dokumen pola kanonis — satu-satunya sumber kebenaran (Single Source of Truth)
 * yang dipakai bersama oleh Puzzle Editor, Text Editor, Validator, dan 3D Generator.
 */
export interface PatternDocument {
  id: string;
  instructions: PatternNode[];
  metadata?: PatternDocumentMetadata;
}

/** Tingkat keparahan pesan diagnostik: error menghentikan update model, warning bersifat informatif. */
export type DiagnosticSeverity = "error" | "warning";

/** Pesan kesalahan/peringatan terstruktur lengkap dengan posisi baris & kolom di editor teks. */
export interface PatternDiagnostic {
  code: string;
  severity: DiagnosticSeverity;
  message: string;
  line?: number;
  column?: number;
  endColumn?: number;
  nodeId?: string;
}
