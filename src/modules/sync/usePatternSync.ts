/**
 * React hook penghubung antara `syncController` (logika murni) dengan komponen Workspace.
 * Mengelola debounce saat mengetik agar parsing tidak berjalan terlalu sering di setiap tombol,
 * sekaligus menyediakan `flushTextDraft()` saat user berpindah tab/part.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { PatternDocument } from "../pattern-domain";
import {
  applyPuzzleEdit,
  beginTextDraftEdit,
  commitTextDraft,
  createInitialSyncState,
  normalizeDraftToCanonical,
  type PatternSyncState,
} from "./syncController";

export interface UsePatternSyncOptions {
  targetKey: string;
  canonicalDocument: PatternDocument;
  onCommitDocument: (nextDocument: PatternDocument) => void;
  debounceMs?: number;
  /** Naikkan angka ini saat dokumen diubah dari luar editor (mis. Undo/Redo) agar draft disinkronkan ulang. */
  externalResetRevision?: number;
}

export function usePatternSync({
  targetKey,
  canonicalDocument,
  onCommitDocument,
  debounceMs = 180,
  externalResetRevision = 0,
}: UsePatternSyncOptions) {
  const [syncState, setSyncState] = useState<PatternSyncState>(() =>
    createInitialSyncState(targetKey, canonicalDocument),
  );

  // Menyimpan referensi state & callback terbaru agar timer debounce tidak membaca data usang (stale closure)
  const stateRef = useRef(syncState);
  stateRef.current = syncState;

  const lastResetRevisionRef = useRef(externalResetRevision);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCommitRef = useRef(onCommitDocument);
  onCommitRef.current = onCommitDocument;

  const clearPendingTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  // Reset draft cleanly when switching to a different project/part or after Undo/Redo
  useEffect(() => {
    const targetChanged = stateRef.current.targetKey !== targetKey;
    const revisionChanged = lastResetRevisionRef.current !== externalResetRevision;

    if (targetChanged || revisionChanged) {
      lastResetRevisionRef.current = externalResetRevision;
      clearPendingTimer();
      const next = createInitialSyncState(targetKey, canonicalDocument);
      stateRef.current = next;
      setSyncState(next);
    }
  }, [targetKey, canonicalDocument, externalResetRevision, clearPendingTimer]);

  useEffect(() => clearPendingTimer, [clearPendingTimer]);

  const handlePuzzleChange = useCallback(
    (nextDocument: PatternDocument) => {
      clearPendingTimer();
      const result = applyPuzzleEdit(stateRef.current, nextDocument);
      stateRef.current = result.state;
      setSyncState(result.state);
      if (result.committedDocument) {
        onCommitRef.current(result.committedDocument);
      }
    },
    [clearPendingTimer],
  );

  const flushTextDraft = useCallback(
    (overrideText?: string) => {
      clearPendingTimer();
      const result = commitTextDraft(stateRef.current, overrideText);
      stateRef.current = result.state;
      setSyncState(result.state);
      if (result.committedDocument) {
        onCommitRef.current(result.committedDocument);
      }
      return result.state;
    },
    [clearPendingTimer],
  );

  const handleTextChange = useCallback(
    (nextText: string) => {
      clearPendingTimer();
      const pendingState = beginTextDraftEdit(stateRef.current, nextText);
      stateRef.current = pendingState;
      setSyncState(pendingState);

      if (debounceMs <= 0) {
        flushTextDraft(nextText);
        return;
      }

      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setSyncState((prev) => ({ ...prev, syncStatus: "parsing" }));
        flushTextDraft(nextText);
      }, debounceMs);
    },
    [clearPendingTimer, debounceMs, flushTextDraft],
  );

  const handleNormalizeText = useCallback(() => {
    clearPendingTimer();
    const flushed = stateRef.current.syncStatus === "pending" ? flushTextDraft() : stateRef.current;
    const normalized = normalizeDraftToCanonical(flushed);
    stateRef.current = normalized;
    setSyncState(normalized);
  }, [clearPendingTimer, flushTextDraft]);

  return {
    syncState,
    handlePuzzleChange,
    handleTextChange,
    flushTextDraft,
    handleNormalizeText,
  };
}
