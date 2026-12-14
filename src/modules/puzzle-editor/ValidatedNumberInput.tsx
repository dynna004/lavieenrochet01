import { useEffect, useState } from "react";

interface ValidatedNumberInputProps {
  id: string;
  ariaLabel: string;
  value: number;
  min: number;
  max: number;
  onValidChange: (nextValue: number) => void;
  className?: string;
}

export function ValidatedNumberInput({
  id,
  ariaLabel,
  value,
  min,
  max,
  onValidChange,
  className = "w-14",
}: ValidatedNumberInputProps) {
  const [rawText, setRawText] = useState(String(value));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setRawText(String(value));
    setError(null);
  }, [value]);

  const handleChange = (nextRaw: string) => {
    setRawText(nextRaw);

    if (!/^\d+$/.test(nextRaw.trim())) {
      setError(`Enter an integer (${min}–${max})`);
      return;
    }

    const parsed = Number.parseInt(nextRaw.trim(), 10);
    if (parsed < min || parsed > max) {
      setError(`Must be ${min}–${max}`);
      return;
    }

    setError(null);
    onValidChange(parsed);
  };

  return (
    <span className="inline-flex flex-col">
      <input
        id={id}
        type="text"
        inputMode="numeric"
        aria-label={ariaLabel}
        aria-invalid={error !== null}
        value={rawText}
        onChange={(event) => handleChange(event.target.value)}
        className={`rounded border px-1.5 py-0.5 text-center text-xs font-medium ${
          error
            ? "border-red-500 bg-red-50 text-red-900"
            : "border-stone-300 bg-white text-stone-900"
        } ${className}`}
      />
      {error && (
        <span role="alert" className="mt-0.5 text-[10px] text-red-700">
          {error}
        </span>
      )}
    </span>
  );
}
