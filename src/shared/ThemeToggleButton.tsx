/**
 * Tombol pengalih tema Light / Dark bergaya netral untuk header Dashboard maupun Workspace.
 */
import type { ThemeMode } from "./theme";

interface ThemeToggleButtonProps {
  theme: ThemeMode;
  onToggle: () => void;
  compact?: boolean;
}

export function ThemeToggleButton({ theme, onToggle, compact = false }: ThemeToggleButtonProps) {
  const isDark = theme === "dark";
  const label = isDark ? "Light" : "Dark";
  const ariaLabel = isDark ? "Switch to light mode" : "Switch to dark mode";

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={ariaLabel}
      aria-pressed={isDark}
      title={ariaLabel}
      className={`inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white font-medium text-neutral-700 transition hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700 ${
        compact ? "px-2.5 py-1.5 text-xs" : "px-3 py-2 text-xs"
      }`}
    >
      {isDark ? (
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          className="h-3.5 w-3.5"
        >
          <circle cx="10" cy="10" r="3.5" />
          <path
            strokeLinecap="round"
            d="M10 2.5v2M10 15.5v2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M2.5 10h2M15.5 10h2M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4"
          />
        </svg>
      ) : (
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          className="h-3.5 w-3.5"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M15.8 12.6A6.5 6.5 0 0 1 7.4 4.2a6.5 6.5 0 1 0 8.4 8.4Z"
          />
        </svg>
      )}
      <span>{label}</span>
    </button>
  );
}
