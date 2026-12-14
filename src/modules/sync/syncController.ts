/**
 * State machine murni untuk sinkronisasi dua arah antara Puzzle Editor dan Text Editor.
 * Menjamin Single Source of Truth:
 * - Edit dari Puzzle -> langsung perbarui canonicalDocument & serialize ke draftText.
 * - Edit dari Text -> masuk ke draftText dulu; canonicalDocument HANYA diperbarui jika parsing valid.
 * - Teks invalid -> draftText tetap ditampilkan bersama diagnostik, canonicalDocument lama aman.
 */
import {
  arePatternDocumentsSemanticallyEqual,
  type PatternDiagnostic,
  type PatternDocument,
} from "../pattern-domain";
import { parsePatternText } from "../pattern-parser";
import { serializePattern } from "../pattern-serializer";

export type SyncStatus = "synced" | "parsing" | "pending" | "invalid";

export interface PatternSyncState {
  /** Kunci unik target aktif (misal "proj_1:part:part_1") untuk mendeteksi perpindahan part/proyek. */
  targetKey: string;
  /** Model valid terakhir yang dipakai oleh Puzzle Editor, penyimpanan, dan 3D Preview. */
  canonicalDocument: PatternDocument;
  /** Teks yang sedang tampil di Text Editor (boleh berisi draft sementara atau teks invalid). */
  draftText: string;
  syncStatus: SyncStatus;
  diagnostics: PatternDiagnostic[];
  hasUncommittedDraft: boolean;
}

export interface SyncTransitionResult {
  state: PatternSyncState;
  committedDocument: PatternDocument | null;
}

export function createInitialSyncState(
  targetKey: string,
  document: PatternDocument,
): PatternSyncState {
  return {
    targetKey,
    canonicalDocument: document,
    draftText: serializePattern(document),
    syncStatus: "synced",
    diagnostics: [],
    hasUncommittedDraft: false,
  };
}

/** Dipanggil saat user mengubah blok di Puzzle Editor: langsung sinkron ke teks kanonis. */
export function applyPuzzleEdit(
  state: PatternSyncState,
  nextDocument: PatternDocument,
): SyncTransitionResult {
  const nextText = serializePattern(nextDocument);
  const changed = !arePatternDocumentsSemanticallyEqual(state.canonicalDocument, nextDocument);

  return {
    state: {
      ...state,
      canonicalDocument: nextDocument,
      draftText: nextText,
      syncStatus: "synced",
      diagnostics: [],
      hasUncommittedDraft: false,
    },
    committedDocument: changed ? nextDocument : nextDocument,
  };
}

/** Dipanggil tiap ketikan di Text Editor: tandai pending tanpa mengganggu canonicalDocument dulu. */
export function beginTextDraftEdit(
  state: PatternSyncState,
  nextDraftText: string,
): PatternSyncState {
  return {
    ...state,
    draftText: nextDraftText,
    syncStatus: "pending",
    hasUncommittedDraft: true,
  };
}

/**
 * Mencoba mem-parse draftText menjadi canonicalDocument.
 * Jika valid & berubah secara semantik, kembalikan `committedDocument` untuk disimpan ke Project.
 * Jika invalid, kembalikan `committedDocument: null` dan pertahankan `draftText` beserta diagnostik.
 */
export function commitTextDraft(
  state: PatternSyncState,
  draftTextOverride?: string,
): SyncTransitionResult {
  const textToParse = draftTextOverride ?? state.draftText;
  const parsed = parsePatternText(textToParse, state.canonicalDocument.id);

  if (!parsed.ok) {
    return {
      state: {
        ...state,
        draftText: textToParse,
        syncStatus: "invalid",
        diagnostics: parsed.diagnostics,
        hasUncommittedDraft: true,
      },
      committedDocument: null,
    };
  }

  const semanticallySame = arePatternDocumentsSemanticallyEqual(
    state.canonicalDocument,
    parsed.document,
  );
  const nextCanonical = semanticallySame ? state.canonicalDocument : parsed.document;

  return {
    state: {
      ...state,
      canonicalDocument: nextCanonical,
      draftText: textToParse,
      syncStatus: "synced",
      diagnostics: parsed.diagnostics,
      hasUncommittedDraft: false,
    },
    committedDocument: semanticallySame ? null : nextCanonical,
  };
}

/** Merapikan teks di editor ke format standar (misal "R1: mr 6sc" -> "Round 1: MR 6 SC"). */
export function normalizeDraftToCanonical(state: PatternSyncState): PatternSyncState {
  if (state.syncStatus === "invalid") {
    return state;
  }

  return {
    ...state,
    draftText: serializePattern(state.canonicalDocument),
    syncStatus: "synced",
    hasUncommittedDraft: false,
  };
}
