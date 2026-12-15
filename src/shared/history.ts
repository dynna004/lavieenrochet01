/**
 * Utilitas riwayat (Undo/Redo) murni dan generik berbasis snapshot immutable.
 * Dipisahkan dari React agar mudah diuji dan digunakan ulang tanpa efek samping.
 */

export const DEFAULT_HISTORY_LIMIT = 100;

export interface HistoryState<T> {
  past: T[];
  present: T;
  future: T[];
  maxEntries: number;
}

export function createHistory<T>(
  initialPresent: T,
  maxEntries = DEFAULT_HISTORY_LIMIT,
): HistoryState<T> {
  const safeLimit = Math.max(1, Math.floor(maxEntries));
  return {
    past: [],
    present: initialPresent,
    future: [],
    maxEntries: safeLimit,
  };
}

export function canUndo<T>(history: HistoryState<T> | null | undefined): boolean {
  return Boolean(history && history.past.length > 0);
}

export function canRedo<T>(history: HistoryState<T> | null | undefined): boolean {
  return Boolean(history && history.future.length > 0);
}

/**
 * Mendorong state baru sebagai `present`:
 * - `present` lama dipindahkan ke ujung `past` (dipotong dari awal jika melebihi `maxEntries`).
 * - `future` dikosongkan karena cabang riwayat baru dimulai.
 */
export function pushHistory<T>(history: HistoryState<T>, nextPresent: T): HistoryState<T> {
  if (Object.is(history.present, nextPresent)) {
    return history;
  }

  const nextPast = [...history.past, history.present];
  const trimmedPast =
    nextPast.length > history.maxEntries
      ? nextPast.slice(nextPast.length - history.maxEntries)
      : nextPast;

  return {
    past: trimmedPast,
    present: nextPresent,
    future: [],
    maxEntries: history.maxEntries,
  };
}

/**
 * Mengganti `present` tanpa menambah entri undo/redo baru
 * (misalnya untuk perubahan navigasi seperti memilih part aktif).
 */
export function replacePresent<T>(history: HistoryState<T>, nextPresent: T): HistoryState<T> {
  if (Object.is(history.present, nextPresent)) {
    return history;
  }

  return {
    ...history,
    present: nextPresent,
  };
}

export function undoHistory<T>(history: HistoryState<T>): HistoryState<T> {
  if (history.past.length === 0) {
    return history;
  }

  const previous = history.past[history.past.length - 1];
  const nextPast = history.past.slice(0, -1);

  return {
    past: nextPast,
    present: previous,
    future: [history.present, ...history.future],
    maxEntries: history.maxEntries,
  };
}

export function redoHistory<T>(history: HistoryState<T>): HistoryState<T> {
  if (history.future.length === 0) {
    return history;
  }

  const [next, ...restFuture] = history.future;

  return {
    past: [...history.past, history.present],
    present: next,
    future: restFuture,
    maxEntries: history.maxEntries,
  };
}
