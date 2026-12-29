import { useEffect, useState, type KeyboardEvent } from "react";

interface ValidatedNumberInputProps {
  id: string;
  ariaLabel: string;
  value: number;
  min: number;
  max: number;
  onValidChange: (nextValue: number) => void;
  /**
   * `"immediate"` (default): langsung panggil `onValidChange` setiap angka valid diketik.
   * `"blur-or-enter"`: panggil `onValidChange` saat tekan Enter atau keluar fokus (cocok untuk
   * urutan Round/Row agar pengetikan angka 2 digit seperti `12` tidak melompat di tengah ketikan).
   */
  commitMode?: "immediate" | "blur-or-enter";
  title?: string;
  className?: string;
}

export function ValidatedNumberInput({
  id,
  ariaLabel,
  value,
  min,
  max,
  onValidChange,
  commitMode = "immediate",
  title,
  className = "w-14",
}: ValidatedNumberInputProps) {
  const [rawText, setRawText] = useState(String(value));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setRawText(String(value));
    setError(null);
  }, [value]);

  const parseValid = (candidate: string): number | null => {
    if (!/^\d+$/.test(candidate.trim())) {
      setError(`Enter an integer (${min}–${max})`);
      return null;
    }

    const parsed = Number.parseInt(candidate.trim(), 10);
    if (parsed < min || parsed > max) {
      setError(`Must be ${min}–${max}`);
      return null;
    }

    setError(null);
    return parsed;
  };

  const handleChange = (nextRaw: string) => {
    setRawText(nextRaw);
    const parsed = parseValid(nextRaw);
    if (parsed !== null && commitMode === "immediate") {
      onValidChange(parsed);
    }
  };

  const commitIfValid = () => {
    if (commitMode !== "blur-or-enter") {
      return;
    }
    const parsed = parseValid(rawText);
    if (parsed !== null && parsed !== value) {
      onValidChange(parsed);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (commitMode !== "blur-or-enter") {
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      commitIfValid();
      event.currentTarget.blur();
    } else if (event.key === "Escape") {
      event.preventDefault();
      setRawText(String(value));
      setError(null);
      event.currentTarget.blur();
    }
  };

  return (
    <span className="inline-flex flex-col">
      <input
        id={id}
        type="text"
        inputMode="numeric"
        aria-label={ariaLabel}
        aria-invalid={error !== null}
        title={title}
        value={rawText}
        onChange={(event) => handleChange(event.target.value)}
        onBlur={commitIfValid}
        onKeyDown={handleKeyDown}
        className={`rounded border px-1.5 py-0.5 text-center text-xs font-medium ${
          error
            ? "border-red-500 bg-red-50 text-red-900 dark:border-red-500 dark:bg-red-950/50 dark:text-red-200"
            : "border-neutral-300 bg-white text-neutral-900 dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-100"
        } ${className}`}
      />
      {error && (
        <span role="alert" className="mt-0.5 text-[10px] text-red-700 dark:text-red-400">
          {error}
        </span>
      )}
    </span>
  );
}
