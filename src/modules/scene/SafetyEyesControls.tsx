/**
 * Panel kontrol Mata Amigurumi (Safety Eyes) di sidebar kiri.
 * Memungkinkan pengguna memasang/melepas sepasang mata, mengatur tinggi baris (Round),
 * jarak antar mata (stitch), ukuran diameter (mm), arah pandangan, dan warna mata.
 */
import { DEFAULT_SAFETY_EYES, type SafetyEyesConfig } from "../parts";

const EYE_SIZE_PRESETS_MM = [6, 8, 10, 12, 14] as const;

const EYE_COLOR_PRESETS = [
  { name: "Classic Black", hex: "#141414" },
  { name: "Warm Brown", hex: "#4a2c1d" },
  { name: "Ocean Blue", hex: "#1e3a5f" },
  { name: "Forest Green", hex: "#1f5c43" },
  { name: "Berry", hex: "#6b2140" },
] as const;

interface SafetyEyesControlsProps {
  targetLabel: string;
  config?: SafetyEyesConfig;
  availableRounds: number[];
  suggestedRound: number;
  onChange: (nextConfig: SafetyEyesConfig) => void;
}

function formatFacingLabel(angleDeg: number): string {
  if (angleDeg === 0) return "Front (0°)";
  if (angleDeg === 180 || angleDeg === -180) return "Back (180°)";
  if (angleDeg > 0) return `Right (+${angleDeg}°)`;
  return `Left (${angleDeg}°)`;
}

export function SafetyEyesControls({
  targetLabel,
  config,
  availableRounds,
  suggestedRound,
  onChange,
}: SafetyEyesControlsProps) {
  const activeConfig: SafetyEyesConfig = config ?? {
    ...DEFAULT_SAFETY_EYES,
    roundNumber: suggestedRound,
  };

  const minRound = availableRounds.length > 0 ? Math.min(...availableRounds) : 1;
  const maxRound = availableRounds.length > 0 ? Math.max(...availableRounds) : 20;

  const handleToggle = () => {
    if (!activeConfig.enabled) {
      const roundInRange =
        availableRounds.length > 0 && availableRounds.includes(activeConfig.roundNumber)
          ? activeConfig.roundNumber
          : suggestedRound;
      onChange({
        ...activeConfig,
        enabled: true,
        roundNumber: roundInRange,
      });
    } else {
      onChange({
        ...activeConfig,
        enabled: false,
      });
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
            Safety Eyes
          </h3>
          <p className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
            {activeConfig.enabled
              ? `${activeConfig.sizeMm}mm · Round ${activeConfig.roundNumber} · ${activeConfig.stitchSpacing} st apart`
              : `Add glossy eyes to ${targetLabel}`}
          </p>
        </div>

        <button
          type="button"
          aria-pressed={activeConfig.enabled}
          aria-label={`Toggle safety eyes for ${targetLabel}`}
          onClick={handleToggle}
          className={`h-7 shrink-0 rounded-lg border px-2.5 text-[11px] font-medium transition ${
            activeConfig.enabled
              ? "border-neutral-900 bg-neutral-900 text-white hover:bg-neutral-800 dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white"
              : "border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
          }`}
        >
          {activeConfig.enabled ? "On" : "Add Eyes"}
        </button>
      </div>

      {activeConfig.enabled && (
        <div className="space-y-3 border-t border-neutral-100 pt-2.5 dark:border-neutral-800">
          {/* Posisi Tinggi Mata (naik/turun per round) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-neutral-600 dark:text-neutral-400">
              <span className="font-medium text-neutral-700 dark:text-neutral-300">Eye Height</span>
              <span className="font-mono text-[10px] font-semibold text-neutral-800 dark:text-neutral-200">
                Round {activeConfig.roundNumber}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label={`Move ${targetLabel} eyes down`}
                title="Move eyes lower"
                disabled={activeConfig.roundNumber <= minRound}
                onClick={() =>
                  onChange({
                    ...activeConfig,
                    roundNumber: Math.max(
                      minRound,
                      Number((activeConfig.roundNumber - 0.5).toFixed(2)),
                    ),
                  })
                }
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-neutral-300 bg-white text-xs font-semibold text-neutral-700 transition hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
              >
                ↓
              </button>
              <input
                type="range"
                min={minRound}
                max={Math.max(maxRound, minRound + 1)}
                step={0.25}
                aria-label={`${targetLabel} Eye Vertical Position`}
                value={Math.min(
                  Math.max(activeConfig.roundNumber, minRound),
                  Math.max(maxRound, minRound + 1),
                )}
                onChange={(event) => {
                  const parsed = Number.parseFloat(event.target.value);
                  if (!Number.isFinite(parsed)) return;
                  onChange({ ...activeConfig, roundNumber: Number(parsed.toFixed(2)) });
                }}
                className="flex-1 accent-neutral-900 dark:accent-neutral-200"
              />
              <button
                type="button"
                aria-label={`Move ${targetLabel} eyes up`}
                title="Move eyes higher"
                disabled={activeConfig.roundNumber >= maxRound}
                onClick={() =>
                  onChange({
                    ...activeConfig,
                    roundNumber: Math.min(
                      maxRound,
                      Number((activeConfig.roundNumber + 0.5).toFixed(2)),
                    ),
                  })
                }
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-neutral-300 bg-white text-xs font-semibold text-neutral-700 transition hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
              >
                ↑
              </button>
            </div>
          </div>

          {/* Input Round persis & Jarak antar mata */}
          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1 text-[11px] text-neutral-600 dark:text-neutral-400">
              <span>
                Round ({minRound}–{maxRound})
              </span>
              <input
                type="number"
                min={minRound}
                max={Math.max(maxRound, 1)}
                step={0.5}
                aria-label={`${targetLabel} Eye Round`}
                value={activeConfig.roundNumber}
                onChange={(event) => {
                  const parsed = Number.parseFloat(event.target.value);
                  if (!Number.isFinite(parsed) || parsed < 1) return;
                  onChange({ ...activeConfig, roundNumber: Number(parsed.toFixed(2)) });
                }}
                className="h-7 rounded-md border border-neutral-300 bg-white px-2 text-xs text-neutral-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100"
              />
            </label>

            <label className="flex flex-col gap-1 text-[11px] text-neutral-600 dark:text-neutral-400">
              <span>Gap ({activeConfig.stitchSpacing} st)</span>
              <input
                type="range"
                min={1}
                max={12}
                step={1}
                aria-label={`${targetLabel} Eye Spacing`}
                value={activeConfig.stitchSpacing}
                onChange={(event) =>
                  onChange({
                    ...activeConfig,
                    stitchSpacing: Number.parseInt(event.target.value, 10),
                  })
                }
                className="mt-1.5 accent-neutral-900 dark:accent-neutral-200"
              />
            </label>
          </div>

          {/* Pilihan ukuran diameter mata (mm) */}
          <div className="space-y-1">
            <span className="text-[11px] font-medium text-neutral-700 dark:text-neutral-300">
              Eye Size (mm)
            </span>
            <div
              role="group"
              aria-label={`${targetLabel} Eye Size`}
              className="grid grid-cols-5 gap-1 rounded-lg bg-neutral-100 p-0.5 dark:bg-neutral-800"
            >
              {EYE_SIZE_PRESETS_MM.map((size) => {
                const isSelected = activeConfig.sizeMm === size;
                return (
                  <button
                    key={size}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => onChange({ ...activeConfig, sizeMm: size })}
                    className={`rounded-md py-1 text-[11px] font-medium transition ${
                      isSelected
                        ? "bg-neutral-900 text-white shadow-2xs dark:bg-neutral-100 dark:text-neutral-900"
                        : "text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
                    }`}
                  >
                    {size}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Arah menghadap wajah */}
          <label className="flex flex-col gap-1 text-[11px] text-neutral-600 dark:text-neutral-400">
            <span className="flex items-center justify-between">
              <span className="font-medium text-neutral-700 dark:text-neutral-300">
                Look Direction
              </span>
              <span className="font-mono text-[10px] text-neutral-500 dark:text-neutral-400">
                {formatFacingLabel(activeConfig.facingAngleDeg)}
              </span>
            </span>
            <input
              type="range"
              min={-180}
              max={180}
              step={15}
              aria-label={`${targetLabel} Eye Facing Angle`}
              value={activeConfig.facingAngleDeg}
              onChange={(event) =>
                onChange({
                  ...activeConfig,
                  facingAngleDeg: Number.parseInt(event.target.value, 10),
                })
              }
              className="accent-neutral-900 dark:accent-neutral-200"
            />
          </label>

          {/* Warna bola mata (preset + color picker kustom) */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div
              className="flex items-center gap-1.5"
              role="group"
              aria-label={`${targetLabel} Eye Color Presets`}
            >
              {EYE_COLOR_PRESETS.map((preset) => {
                const isActive = activeConfig.color.toLowerCase() === preset.hex;
                return (
                  <button
                    key={preset.hex}
                    type="button"
                    title={preset.name}
                    aria-label={`${preset.name} eye color`}
                    aria-pressed={isActive}
                    onClick={() => onChange({ ...activeConfig, color: preset.hex })}
                    className={`h-5 w-5 rounded-full border transition ${
                      isActive
                        ? "scale-110 border-neutral-900 ring-2 ring-neutral-500 dark:border-neutral-100 dark:ring-neutral-400"
                        : "border-neutral-300 hover:scale-105 dark:border-neutral-600"
                    }`}
                    style={{ backgroundColor: preset.hex }}
                  />
                );
              })}
            </div>

            <input
              type="color"
              aria-label={`Custom eye color for ${targetLabel}`}
              value={activeConfig.color}
              onChange={(event) =>
                onChange({ ...activeConfig, color: event.target.value.toLowerCase() })
              }
              className="h-6 w-8 cursor-pointer rounded-md border border-neutral-300 bg-white p-0.5 dark:border-neutral-700 dark:bg-neutral-800"
            />
          </div>
        </div>
      )}
    </div>
  );
}
