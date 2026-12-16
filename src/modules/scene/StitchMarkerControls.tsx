/**
 * Panel kontrol Titik Awal Round (Beginning of Round / Stitch Marker) & Geser Spiral di sidebar kiri.
 * Memungkinkan pengguna:
 * - Menampilkan/menyembunyikan pin penanda rajutan 3D & garis titik awal round di viewport 3D.
 * - Mengatur sudut mulai stitch ke-1 (`startAngleDeg`, -180°..+180°) untuk mengarahkan sisi INC/DEC.
 * - Mengatur geser spiral per round (`spiralDriftStitches`, -0.5..+0.5 st/round) untuk meniru
 *   alur rajutan spiral amigurumi nyata (atau 0 untuk jalur lurus seperti joined round).
 */
import { DEFAULT_STITCH_MARKER, type StitchMarkerConfig } from "../parts";

const START_ANGLE_PRESETS = [
  { label: "0°", value: 0 },
  { label: "90°", value: 90 },
  { label: "-90°", value: -90 },
  { label: "180°", value: 180 },
] as const;

const SPIRAL_DRIFT_PRESETS = [
  { label: "Straight", value: 0 },
  { label: "+0.25", value: 0.25 },
  { label: "+0.35", value: 0.35 },
  { label: "-0.25", value: -0.25 },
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

function formatDriftLabel(drift: number): string {
  if (Math.abs(drift) < 0.005) {
    return "0 st/r (Straight)";
  }
  const sign = drift > 0 ? "+" : "";
  return `${sign}${drift.toFixed(2)} st/r`;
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
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold text-stone-900">
            Stitch Marker (BOR) · {targetLabel}
          </h3>
          <p className="text-[11px] text-stone-500">
            {isExpanded
              ? `${activeConfig.startAngleDeg}° · ${formatDriftLabel(activeConfig.spiralDriftStitches)}`
              : "Mark stitch #1 & adjust spiral shift"}
          </p>
        </div>

        <button
          type="button"
          aria-pressed={activeConfig.showMarker}
          aria-label={`Toggle stitch marker for ${targetLabel}`}
          onClick={handleToggleMarker}
          className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
            activeConfig.showMarker
              ? "border-amber-700 bg-amber-700 text-white hover:bg-amber-800"
              : "border-stone-300 bg-white text-stone-800 hover:bg-stone-100"
          }`}
        >
          {activeConfig.showMarker ? "Marker On" : "Show Marker"}
        </button>
      </div>

      {isExpanded && (
        <div className="space-y-2.5 border-t border-stone-100 pt-2.5">
          {/* Pengaturan Sudut Mulai Round (Start Angle) */}
          <div className="space-y-1">
            <label className="flex flex-col text-[11px] text-stone-600">
              <span className="flex items-center justify-between">
                <span>Start Angle (Stitch #1)</span>
                <span className="font-mono text-[10px] font-semibold text-stone-800">
                  {activeConfig.startAngleDeg}°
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
                className="mt-1 accent-amber-700"
              />
            </label>
            <div
              role="group"
              aria-label={`${targetLabel} Start Angle Presets`}
              className="grid grid-cols-4 gap-1"
            >
              {START_ANGLE_PRESETS.map((preset) => {
                const isSelected = Math.abs(activeConfig.startAngleDeg - preset.value) < 0.5;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => onChange({ ...activeConfig, startAngleDeg: preset.value })}
                    className={`rounded border py-0.5 text-[10px] font-medium transition ${
                      isSelected
                        ? "border-amber-700 bg-amber-50 text-amber-900"
                        : "border-stone-200 bg-white text-stone-700 hover:bg-stone-100"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Pengaturan Geser Spiral per Round (Spiral Drift) */}
          <div className="space-y-1">
            <label className="flex flex-col text-[11px] text-stone-600">
              <span className="flex items-center justify-between">
                <span>Spiral Drift / Round</span>
                <span className="font-mono text-[10px] font-semibold text-stone-800">
                  {formatDriftLabel(activeConfig.spiralDriftStitches)}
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
                className="mt-1 accent-amber-700"
              />
            </label>
            <div
              role="group"
              aria-label={`${targetLabel} Spiral Drift Presets`}
              className="grid grid-cols-4 gap-1"
            >
              {SPIRAL_DRIFT_PRESETS.map((preset) => {
                const isSelected = Math.abs(activeConfig.spiralDriftStitches - preset.value) < 0.01;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => onChange({ ...activeConfig, spiralDriftStitches: preset.value })}
                    className={`rounded border py-0.5 text-[10px] font-medium transition ${
                      isSelected
                        ? "border-amber-700 bg-amber-50 text-amber-900"
                        : "border-stone-200 bg-white text-stone-700 hover:bg-stone-100"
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
                        ? "scale-110 border-stone-900 ring-2 ring-amber-400"
                        : "border-stone-300 hover:scale-105"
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
                className="h-5 w-6 cursor-pointer rounded border border-stone-300 bg-white p-0"
              />
            </div>

            {hasCustomOffset && (
              <button
                type="button"
                onClick={handleReset}
                className="rounded border border-stone-200 px-2 py-0.5 text-[10px] font-medium text-stone-600 hover:bg-stone-100"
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
