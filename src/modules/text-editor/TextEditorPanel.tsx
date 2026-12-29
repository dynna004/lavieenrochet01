/**
 * Panel Text Editor pola crochet.
 * - Di browser nyata: memuat `MonacoCrochetEditor` secara lazy (code-split) agar bundle awal ringan.
 * - Saat loading atau di lingkungan test jsdom: menampilkan textarea monospaced bernomor baris.
 * - Menampilkan badge status sinkronisasi dan daftar diagnostik (baris & kolom).
 */
import {
  lazy,
  Suspense,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import type { ThemeMode } from "../../shared";
import type { PatternDiagnostic } from "../pattern-domain";
import type { SyncStatus } from "../sync";
import { computeAutoRoundEnter } from "./autoRoundEnter";
import {
  applyTotalsToPatternText,
  computeLineStitchTotals,
  hasMissingOrMismatchedTotals,
} from "./lineStitchTotals";

const LazyMonacoCrochetEditor = lazy(async () => {
  const mod = await import("./MonacoCrochetEditor");
  return { default: mod.MonacoCrochetEditor };
});

interface TextEditorPanelProps {
  draftText: string;
  syncStatus: SyncStatus;
  diagnostics: PatternDiagnostic[];
  theme?: ThemeMode;
  onChange: (nextText: string) => void;
  onFormatCanonical: () => void;
  onBlurFlush: () => void;
  usePlainTextarea?: boolean;
}

const SYNC_STATUS_BADGE: Record<SyncStatus, { label: string; style: string }> = {
  synced: {
    label: "Synced",
    style:
      "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300",
  },
  parsing: {
    label: "Parsing...",
    style:
      "border-neutral-300 bg-neutral-100 text-neutral-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300",
  },
  pending: {
    label: "Changes pending",
    style:
      "border-neutral-300 bg-neutral-100 text-neutral-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300",
  },
  invalid: {
    label: "Invalid pattern — preview uses last valid version",
    style:
      "border-red-300 bg-red-50 text-red-800 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300",
  },
};

function isJsdomEnvironment(): boolean {
  return typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent);
}

export function TextEditorPanel({
  draftText,
  syncStatus,
  diagnostics,
  theme = "light",
  onChange,
  onFormatCanonical,
  onBlurFlush,
  usePlainTextarea,
}: TextEditorPanelProps) {
  const [copied, setCopied] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const pendingCursorRef = useRef<number | null>(null);
  const badge = SYNC_STATUS_BADGE[syncStatus];
  const shouldUsePlain = usePlainTextarea ?? isJsdomEnvironment();
  const lineCount = Math.max(draftText.split(/\r?\n/).length, 1);
  const lineTotals = useMemo(() => computeLineStitchTotals(draftText), [draftText]);
  const lineTotalByNumber = useMemo(
    () => new Map(lineTotals.map((item) => [item.lineNumber, item])),
    [lineTotals],
  );
  const canApplyTotals = useMemo(() => hasMissingOrMismatchedTotals(lineTotals), [lineTotals]);

  useLayoutEffect(() => {
    const nextCursor = pendingCursorRef.current;
    if (nextCursor !== null && textareaRef.current) {
      textareaRef.current.setSelectionRange(nextCursor, nextCursor);
      pendingCursorRef.current = null;
    }
  }, [draftText]);

  const handleTextareaKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key !== "Enter" ||
      event.shiftKey ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey ||
      event.nativeEvent.isComposing
    ) {
      return;
    }

    const start = event.currentTarget.selectionStart ?? draftText.length;
    const end = event.currentTarget.selectionEnd ?? start;
    const result = computeAutoRoundEnter(draftText, start, end);
    if (!result) {
      return;
    }

    event.preventDefault();
    pendingCursorRef.current = result.nextCursorOffset;
    onChange(result.nextText);
  };

  const handleCopyText = async () => {
    if (!draftText.trim()) return;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(draftText);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Abaikan jika browser membatasi clipboard API
    }
  };

  const handleApplyTotals = () => {
    const nextText = applyTotalsToPatternText(draftText);
    if (nextText !== draftText) {
      onChange(nextText);
    }
  };

  const plainTextarea = (
    <div className="flex overflow-hidden rounded-lg border border-neutral-300 bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900">
      <div
        aria-hidden="true"
        className="select-none border-r border-neutral-200 bg-neutral-100 px-2.5 py-3 text-right font-mono text-xs leading-5 text-neutral-400 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-500"
      >
        {Array.from({ length: lineCount }, (_, index) => (
          <div key={index + 1}>{index + 1}</div>
        ))}
      </div>
      <textarea
        ref={textareaRef}
        aria-label="Crochet pattern text editor"
        value={draftText}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={handleTextareaKeyDown}
        onBlur={onBlurFlush}
        spellCheck={false}
        rows={12}
        placeholder={"Round 1: MR 6 SC (6)\nRound 2: INC x6 (12)\nRound 3: (SC, INC) x6 (18)"}
        className="min-h-[260px] w-full resize-y bg-transparent p-3 font-mono text-xs leading-5 text-neutral-900 placeholder:text-neutral-400 focus:outline-none dark:text-neutral-100 dark:placeholder:text-neutral-600"
      />
      {lineTotals.length > 0 && (
        <div
          aria-label="Per-round stitch totals"
          className="select-none border-l border-neutral-200 bg-neutral-100/80 px-2 py-3 text-right font-mono text-xs leading-5 dark:border-neutral-800 dark:bg-neutral-950/80"
        >
          {Array.from({ length: lineCount }, (_, index) => {
            const info = lineTotalByNumber.get(index + 1);
            if (!info) {
              return <div key={index + 1}>&nbsp;</div>;
            }
            const textClass =
              info.status === "mismatch"
                ? "font-semibold text-amber-700 dark:text-amber-400"
                : "font-medium text-neutral-500 dark:text-neutral-400";
            return (
              <div key={index + 1} className={textClass}>
                {info.status === "mismatch"
                  ? `→ (${info.calculatedCount})`
                  : `(${info.calculatedCount})`}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          aria-live="polite"
          className={`rounded-full border px-2.5 py-1 text-xs font-medium ${badge.style}`}
        >
          {badge.label}
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!canApplyTotals}
            onClick={handleApplyTotals}
            title="Write calculated stitch totals (n) to each round in the text"
            className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 transition hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
          >
            Add Totals
          </button>
          <button
            type="button"
            disabled={!draftText.trim()}
            onClick={() => void handleCopyText()}
            className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 transition hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
          >
            {copied ? "Copied!" : "Copy Text"}
          </button>
          <button
            type="button"
            disabled={syncStatus === "invalid"}
            onClick={onFormatCanonical}
            className="rounded-lg border border-neutral-300 bg-white px-3 py-1 text-xs font-medium text-neutral-700 transition hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
          >
            Format Canonical
          </button>
        </div>
      </div>

      {shouldUsePlain ? (
        plainTextarea
      ) : (
        <div
          onBlur={onBlurFlush}
          className="overflow-hidden rounded-lg border border-neutral-300 bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900"
        >
          <Suspense fallback={plainTextarea}>
            <LazyMonacoCrochetEditor
              value={draftText}
              diagnostics={diagnostics}
              lineTotals={lineTotals}
              theme={theme}
              onChange={onChange}
            />
          </Suspense>
        </div>
      )}

      {diagnostics.length > 0 && (
        <div
          role="region"
          aria-label="Pattern diagnostics"
          className="space-y-1.5 rounded-lg border border-neutral-200 bg-neutral-50 p-3 dark:border-neutral-800 dark:bg-neutral-800/60"
        >
          <p className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
            Diagnostics ({diagnostics.length})
          </p>
          <ul className="space-y-1 text-xs">
            {diagnostics.map((diag, index) => (
              <li
                key={`${diag.code}-${diag.line ?? 0}-${diag.column ?? 0}-${index}`}
                className={`rounded px-2 py-1 ${
                  diag.severity === "error"
                    ? "border border-red-200 bg-red-50 text-red-900 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200"
                    : "border border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
                }`}
              >
                <span className="font-semibold uppercase">{diag.severity}</span>
                {diag.line !== undefined && (
                  <span className="ml-1.5 font-mono text-[11px]">
                    Line {diag.line}
                    {diag.column !== undefined ? `, Col ${diag.column}` : ""}
                  </span>
                )}
                <span>: {diag.message}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
