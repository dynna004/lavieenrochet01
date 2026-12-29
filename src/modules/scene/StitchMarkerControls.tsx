/**
 * Panel kontrol Penanda Awal Round (Round Marker) & Geser Spiral di sidebar kiri.
 * Menggunakan bahasa sehari-hari untuk membantu perajut mengatur sisi awal tusukan pertama
 * (Front / Right / Left / Back) serta arah miring rajutan spiral tanpa istilah teknis berlebih.
 */
import { DEFAULT_STITCH_MARKER, type StitchMarkerConfig } from "../parts";

const START_SIDE_PRESETS = [
  { label: "Front", value: 0, title: "Start at front (0°)" },
  { label: "Right", value: 90, title: "Start at right side (90°)" },
  { label: "Left", value: -90, title: "Start at left side (-90°)" },
  { label: "Back", value: 180, title: "Start at back (180°)" },
] as const;

const SPIRAL_SHIFT_PRESETS = [
  { label: "Straight", value: 0, title: "Straight seam (0 st/round)" },
  { label: "Slight +", value: 0.25, title: "Slight natural spiral (+0.25 st/round)" },
  { label: "Medium +", value: 0.35, title: "Medium spiral slant (+0.35 st/round)" },
  { label: "Reverse −", value: -0.25, title: "Opposite spiral slant (-0.25 st/round)" },
] as const;

const MARKER_COLOR_PRESETS = [
  { name: "Crimson Red", hex: "#ef4444" },
  { name: "Sky Cyan", hex: "#06b6d4" },
  { name: "Lime Green", hex: "#84cc16" },
  { name: "Sunny Yellow", hex: "#eab308" },
  { name: "Hot Pink", hex: "#ec4899" },
] as const;

interface StitchMarkerControlsProps {
  targetLabel: string;
  config?: StitchMarkerConfig;
  onChange: (nextConfig: StitchMarkerConfig) => void;
}

function formatStartSideLabel(angleDeg: number): string {
  if (Math.abs(angleDeg) < 0.5) return "Front (0°)";
  if (Math.abs(angleDeg - 90) < 0.5) return "Right (90°)";
  if (Math.abs(angleDeg + 90) < 0.5) return "Left (-90°)";
  if (Math.abs(Math.abs(angleDeg) - 180) < 0.5) return "Back (180°)";
  return `${angleDeg > 0 ? "+" : ""}${angleDeg}°`;
}

function formatShiftLabel(drift: number): string {
  if (Math.abs(drift) < 0.005) {
    return "Straight";
  }
  const sign = drift > 0 ? "+" : "";
  return `${sign}${drift.toFixed(2)} st/round`;
}

export function StitchMarkerControls({ targetLabel, config, onChange }: StitchMarkerControlsProps) {
  const activeConfig: StitchMarkerConfig = config ?? DEFAULT_STITCH_MARKER;
  const hasCustomOffset =
    Math.abs(activeConfig.startAngleDeg) > 0.1 ||
    Math.abs(activeConfig.spiralDriftStitches) > 0.005;
  const isExpanded = activeConfig.showMarker || hasCustomOffset;

  const handleToggleMarker = () => {
    onChange({
      ...activeConfig,
      showMarker: !activeConfig.showMarker,
    });
  };

  const handleReset = () => {
    onChange({
      ...activeConfig,
      startAngleDeg: DEFAULT_STITCH_MARKER.startAngleDeg,
      spiralDriftStitches: DEFAULT_STITCH_MARKER.spiralDriftStitches,
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
            Round Marker
          </h3>
          <p className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
            {isExpanded
              ? `${formatStartSideLabel(activeConfig.startAngleDeg)} · ${formatShiftLabel(activeConfig.spiralDriftStitches)}`
              : "Mark stitch #1 & spiral slant"}
          </p>
        </div>

        <button
          type="button"
          aria-pressed={activeConfig.showMarker}
          aria-label={`Toggle stitch marker for ${targetLabel}`}
          onClick={handleToggleMarker}
          className={`h-7 shrink-0 rounded-lg border px-2.5 text-[11px] font-medium transition ${
            activeConfig.showMarker
              ? "border-neutral-900 bg-neutral-900 text-white hover:bg-neutral-800 dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white"
              : "border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
          }`}
        >
          {activeConfig.showMarker ? "On" : "Show"}
        </button>
      </div>

      {isExpanded && (
        <div className="space-y-3 border-t border-neutral-100 pt-2.5 dark:border-neutral-800">
          {/* Sisi Mulai Round */}
          <div className="space-y-1.5">
            <label className="flex flex-col gap-1 text-[11px] text-neutral-600 dark:text-neutral-400">
              <span className="flex items-center justify-between">
                <span className="font-medium text-neutral-700 dark:text-neutral-300">
                  Round Start Side
                </span>
                <span className="font-mono text-[10px] font-semibold text-neutral-800 dark:text-neutral-200">
                  {formatStartSideLabel(activeConfig.startAngleDeg)}
                </span>
              </span>
              <input
                type="range"
                min={-180}
                max={180}
                step={15}
                aria-label={`${targetLabel} Round Start Angle`}
                value={activeConfig.startAngleDeg}
                onChange={(event) => {
                  const parsed = Number.parseFloat(event.target.value);
                  if (!Number.isFinite(parsed)) return;
                  onChange({ ...activeConfig, startAngleDeg: parsed });
                }}
                className="accent-neutral-900 dark:accent-neutral-200"
              />
            </label>
            <div
              role="group"
              aria-label={`${targetLabel} Start Angle Presets`}
              className="grid grid-cols-4 gap-1 rounded-lg bg-neutral-100 p-0.5 dark:bg-neutral-800"
            >
              {START_SIDE_PRESETS.map((preset) => {
                const isSelected = Math.abs(activeConfig.startAngleDeg - preset.value) < 0.5;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    title={preset.title}
                    aria-pressed={isSelected}
                    onClick={() => onChange({ ...activeConfig, startAngleDeg: preset.value })}
                    className={`rounded-md py-1 text-[10px] font-medium transition ${
                      isSelected
                        ? "bg-neutral-900 text-white shadow-2xs dark:bg-neutral-100 dark:text-neutral-900"
                        : "text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Kemiringan Spiral per Round */}
          <div className="space-y-1.5">
            <label className="flex flex-col gap-1 text-[11px] text-neutral-600 dark:text-neutral-400">
              <span className="flex items-center justify-between">
                <span className="font-medium text-neutral-700 dark:text-neutral-300">
                  Spiral Shift
                </span>
                <span className="font-mono text-[10px] font-semibold text-neutral-800 dark:text-neutral-200">
                  {formatShiftLabel(activeConfig.spiralDriftStitches)}
                </span>
              </span>
              <input
                type="range"
                min={-0.5}
                max={0.5}
                step={0.05}
                aria-label={`${targetLabel} Spiral Drift`}
                value={activeConfig.spiralDriftStitches}
                onChange={(event) => {
                  const parsed = Number.parseFloat(event.target.value);
                  if (!Number.isFinite(parsed)) return;
                  onChange({ ...activeConfig, spiralDriftStitches: Number(parsed.toFixed(2)) });
                }}
                className="accent-neutral-900 dark:accent-neutral-200"
              />
            </label>
            <div
              role="group"
              aria-label={`${targetLabel} Spiral Drift Presets`}
              className="grid grid-cols-4 gap-1 rounded-lg bg-neutral-100 p-0.5 dark:bg-neutral-800"
            >
              {SPIRAL_SHIFT_PRESETS.map((preset) => {
                const isSelected = Math.abs(activeConfig.spiralDriftStitches - preset.value) < 0.01;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    title={preset.title}
                    aria-pressed={isSelected}
                    onClick={() => onChange({ ...activeConfig, spiralDriftStitches: preset.value })}
                    className={`rounded-md py-1 text-[10px] font-medium transition ${
                      isSelected
                        ? "bg-neutral-900 text-white shadow-2xs dark:bg-neutral-100 dark:text-neutral-900"
                        : "text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Warna Pin Penanda & Tombol Reset */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-1.5">
              {MARKER_COLOR_PRESETS.map((preset) => {
                const isSelected =
                  activeConfig.markerColor.toLowerCase() === preset.hex.toLowerCase();
                return (
                  <button
                    key={preset.hex}
                    type="button"
                    title={preset.name}
                    aria-label={`${targetLabel} marker color ${preset.name}`}
                    aria-pressed={isSelected}
                    onClick={() => onChange({ ...activeConfig, markerColor: preset.hex })}
                    className={`h-5 w-5 rounded-full border transition ${
                      isSelected
                        ? "scale-110 border-neutral-900 ring-2 ring-neutral-500 dark:border-neutral-100 dark:ring-neutral-400"
                        : "border-neutral-300 hover:scale-105 dark:border-neutral-600"
                    }`}
                    style={{ backgroundColor: preset.hex }}
                  />
                );
              })}
              <input
                type="color"
                aria-label={`${targetLabel} custom marker color`}
                value={activeConfig.markerColor}
                onChange={(event) => onChange({ ...activeConfig, markerColor: event.target.value })}
                className="h-5 w-6 cursor-pointer rounded border border-neutral-300 bg-white p-0 dark:border-neutral-700 dark:bg-neutral-800"
              />
            </div>

            {hasCustomOffset && (
              <button
                type="button"
                onClick={handleReset}
                className="h-6 rounded-md border border-neutral-300 bg-white px-2 text-[10px] font-medium text-neutral-700 transition hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
